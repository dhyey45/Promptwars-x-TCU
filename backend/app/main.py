"""FastAPI entry point and REST API endpoints for MEDISYNC AI."""

from __future__ import annotations

import os
from collections import defaultdict
from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Any
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from .database import Base, SessionLocal, engine, get_db
from .intelligence import (
    approve_transfer_proposal,
    build_ai_command_briefing,
    compute_expiry_intelligence,
    compute_procurement_recommendations,
    compute_stockout_predictions,
    estimate_transport_lead_time_days,
    generate_redistribution_proposals,
    reject_transfer_proposal,
    _load_context,
)
from .models import (
    ConsumptionRecord,
    Facility,
    FacilityMedicinePolicy,
    IncomingShipment,
    InventoryBatch,
    Medicine,
    ProcurementDraftOrder,
    TransferProposal,
)
from .schemas import (
    AICommandQueryRequest,
    ConsumptionCreate,
    FacilityCreate,
    FacilityOut,
    FacilityUpdate,
    GenericMessageResponse,
    IncomingShipmentCreate,
    InventoryBatchCreate,
    InventoryBatchUpdate,
    ManualTransferCreate,
    MedicineCreate,
    MedicineOut,
    ProcurementDraftCreate,
    ProcurementDraftStatusUpdate,
    TransferActionRequest,
)
from .seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, force_reset=False)
    finally:
        db.close()
    yield


app = FastAPI(
    title="MEDISYNC AI — Medicine Supply Intelligence Platform",
    description=(
        "Enterprise-grade, transparent supply intelligence API for healthcare inventory, "
        "stockout prediction, FEFO expiry monitoring, safe redistribution, and procurement planning. "
        "Operates on simulated demonstration data; all recommendations require human approval."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_env = os.getenv("MEDISYNC_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
cors_origins = []
for configured_origin in cors_origins_env.split(","):
    origin = configured_origin.strip()
    if not origin:
        continue
    parsed_origin = urlsplit(origin)
    if (
        origin == "*"
        or parsed_origin.scheme not in {"http", "https"}
        or not parsed_origin.netloc
        or parsed_origin.path not in {"", "/"}
        or parsed_origin.query
        or parsed_origin.fragment
        or parsed_origin.username
        or parsed_origin.password
    ):
        raise ValueError(
            "MEDISYNC_CORS_ORIGINS must contain explicit HTTP(S) origins; "
            "wildcard origins are not allowed."
        )
    cors_origins.append(f"{parsed_origin.scheme}://{parsed_origin.netloc}")

if not cors_origins:
    raise ValueError(
        "MEDISYNC_CORS_ORIGINS must contain explicit HTTP(S) origins; "
        "wildcard origins are not allowed."
    )


@app.middleware("http")
async def add_security_headers(request: Request, call_next) -> Response:
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)) -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "MEDISYNC AI",
        "simulated_data_mode": True,
        "facilities_count": db.query(Facility).count(),
        "medicines_count": db.query(Medicine).count(),
        "batches_count": db.query(InventoryBatch).count(),
    }


@app.post("/api/system/reset-demo", response_model=GenericMessageResponse)
def reset_demo_data(db: Session = Depends(get_db)) -> GenericMessageResponse:
    summary = seed_database(db, force_reset=True)
    return GenericMessageResponse(
        status="success",
        message="Simulated demonstration dataset has been restored to its initial state.",
        details=summary,
    )


@app.get("/api/dashboard/overview")
def get_dashboard_overview(db: Session = Depends(get_db)) -> dict[str, Any]:
    today = date.today()
    context = _load_context(db)
    facilities = context["facilities"]
    medicines = context["medicines"]
    batches = context["batches"]

    predictions = compute_stockout_predictions(db, _ctx=context)
    expiry = compute_expiry_intelligence(db, _ctx=context)
    procurement = compute_procurement_recommendations(db, _ctx=context, _predictions=predictions)
    pending_proposals = (
        db.query(TransferProposal)
        .options(
            joinedload(TransferProposal.medicine),
            joinedload(TransferProposal.donor_facility),
            joinedload(TransferProposal.receiver_facility),
        )
        .filter(TransferProposal.status == "PENDING")
        .all()
    )

    total_usable_units = sum(
        b.quantity for b in batches if b.status == "ACTIVE" and b.quantity > 0 and b.expiry_date > today
    )
    total_inventory_value = round(
        sum(
            b.quantity * b.unit_cost_usd
            for b in batches
            if b.status == "ACTIVE" and b.quantity > 0 and b.expiry_date > today
        ),
        2,
    )

    risk_counts = {"Critical": 0, "High": 0, "Moderate": 0, "Safe": 0}
    for p in predictions:
        risk_counts[p["risk_level"]] = risk_counts.get(p["risk_level"], 0) + 1

    # 14-day consumption trend across network
    cutoff_14 = today - timedelta(days=13)
    trend_rows = (
        db.query(
            ConsumptionRecord.record_date,
            func.sum(ConsumptionRecord.units_consumed).label("total_units"),
        )
        .filter(ConsumptionRecord.record_date >= cutoff_14)
        .group_by(ConsumptionRecord.record_date)
        .order_by(ConsumptionRecord.record_date.asc())
        .all()
    )
    consumption_trend = [
        {"date": r.record_date.isoformat(), "label": r.record_date.strftime("%b %d"), "units_consumed": int(r.total_units)}
        for r in trend_rows
    ]

    # Category summary: inventory value & potential expiry wastage
    cat_stats: dict[str, dict[str, Any]] = defaultdict(lambda: {"category": "", "stock_value_usd": 0.0, "wastage_risk_usd": 0.0, "critical_items": 0})
    for b in batches:
        if b.quantity > 0 and b.status == "ACTIVE" and b.expiry_date > today:
            cat = b.medicine.category
            cat_stats[cat]["category"] = cat
            cat_stats[cat]["stock_value_usd"] = round(cat_stats[cat]["stock_value_usd"] + b.quantity * b.unit_cost_usd, 2)
    for eb in expiry["batches"]:
        cat = eb["category"]
        cat_stats[cat]["category"] = cat
        cat_stats[cat]["wastage_risk_usd"] = round(cat_stats[cat]["wastage_risk_usd"] + eb["potential_wastage_usd"], 2)
    for p in predictions:
        if p["risk_level"] in ("Critical", "High"):
            cat = p["category"]
            cat_stats[cat]["category"] = cat
            cat_stats[cat]["critical_items"] += 1

    category_breakdown = sorted(cat_stats.values(), key=lambda x: -x["stock_value_usd"])

    # Facility health snapshot
    facility_summary = []
    for f in facilities:
        f_preds = [p for p in predictions if p["facility_id"] == f.id]
        f_crit = sum(1 for p in f_preds if p["risk_level"] == "Critical")
        f_high = sum(1 for p in f_preds if p["risk_level"] == "High")
        f_val = round(
            sum(
                b.quantity * b.unit_cost_usd
                for b in batches
                if b.facility_id == f.id and b.status == "ACTIVE" and b.quantity > 0 and b.expiry_date > today
            ),
            2,
        )
        facility_summary.append(
            {
                "id": f.id,
                "code": f.code,
                "name": f.name,
                "city": f.city,
                "critical_count": f_crit,
                "high_count": f_high,
                "inventory_value_usd": f_val,
            }
        )

    urgent_proc = [p for p in procurement if p["priority"] in ("Urgent", "High")]
    ai_brief = build_ai_command_briefing(
        db,
        _ctx=context,
        _predictions=predictions,
        _expiry=expiry,
        _procurement=procurement,
    )

    return {
        "disclaimer": "DEMO / SIMULATED HOSPITAL DATA — Advisory intelligence only. Not medical advice or authorized transfer orders.",
        "kpis": {
            "total_facilities": len(facilities),
            "total_medicines": len(medicines),
            "total_usable_units": total_usable_units,
            "total_inventory_value_usd": total_inventory_value,
            "critical_stockouts": risk_counts["Critical"],
            "high_risk_stockouts": risk_counts["High"],
            "expiring_within_30d_batches": (
                expiry["summary"]["tiers"]["Critical Expiry"]["batches"]
                + expiry["summary"]["tiers"]["Warning"]["batches"]
            ),
            "potential_wastage_usd": expiry["summary"]["total_potential_wastage_usd"],
            "pending_transfer_proposals": len(pending_proposals),
            "urgent_procurement_spend_usd": round(sum(p["estimated_order_cost_usd"] for p in urgent_proc), 2),
            "network_health_score": ai_brief["network_health_score"],
        },
        "risk_distribution": [
            {"name": k, "value": v} for k, v in risk_counts.items()
        ],
        "consumption_trend": consumption_trend,
        "category_breakdown": category_breakdown,
        "facility_summary": facility_summary,
        "top_stockout_alerts": predictions[:6],
        "top_pending_proposals": [
            {
                "id": pr.id,
                "medicine_name": pr.medicine.name,
                "unit": pr.medicine.unit,
                "donor_name": pr.donor_facility.name,
                "receiver_name": pr.receiver_facility.name,
                "quantity": pr.quantity,
                "priority": pr.priority,
                "estimated_wastage_saved_usd": pr.estimated_wastage_saved_usd,
            }
            for pr in pending_proposals[:4]
        ],
    }


# -------------------- FACILITIES --------------------

@app.get("/api/facilities")
def list_facilities(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    today = date.today()
    facilities = db.query(Facility).order_by(Facility.id).all()
    batches = db.query(InventoryBatch).all()
    predictions = compute_stockout_predictions(db)

    out = []
    for f in facilities:
        f_batches = [b for b in batches if b.facility_id == f.id and b.quantity > 0 and b.status != "DEPLETED"]
        usable_units = sum(b.quantity for b in f_batches if b.status == "ACTIVE" and b.expiry_date > today)
        usable_value = round(
            sum(b.quantity * b.unit_cost_usd for b in f_batches if b.status == "ACTIVE" and b.expiry_date > today),
            2,
        )
        f_preds = [p for p in predictions if p["facility_id"] == f.id]
        crit = sum(1 for p in f_preds if p["risk_level"] == "Critical")
        high = sum(1 for p in f_preds if p["risk_level"] == "High")
        expiring_30 = sum(1 for b in f_batches if 0 < (b.expiry_date - today).days <= 30)
        health_score = max(25, min(99, 98 - crit * 14 - high * 6 - expiring_30 * 3))

        out.append(
            {
                "id": f.id,
                "code": f.code,
                "name": f.name,
                "facility_type": f.facility_type,
                "city": f.city,
                "region": f.region,
                "bed_capacity": f.bed_capacity,
                "latitude": f.latitude,
                "longitude": f.longitude,
                "safety_reserve_days_default": f.safety_reserve_days_default,
                "contact_email": f.contact_email,
                "is_simulated": f.is_simulated,
                "active_batches_count": len(f_batches),
                "total_usable_units": usable_units,
                "inventory_value_usd": usable_value,
                "critical_alerts": crit,
                "high_alerts": high,
                "expiring_30d_batches": expiring_30,
                "health_score": health_score,
            }
        )
    return out


@app.post("/api/facilities", response_model=FacilityOut, status_code=status.HTTP_201_CREATED)
def create_facility(payload: FacilityCreate, db: Session = Depends(get_db)) -> Facility:
    existing = db.query(Facility).filter(Facility.code == payload.code.strip().upper()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Facility code '{payload.code}' already exists.")
    fac = Facility(**payload.model_dump(), is_simulated=True)
    fac.code = fac.code.strip().upper()
    db.add(fac)
    db.commit()
    db.refresh(fac)
    return fac


@app.get("/api/facilities/{facility_id}")
def get_facility_detail(facility_id: int, db: Session = Depends(get_db)) -> dict[str, Any]:
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found.")
    predictions = compute_stockout_predictions(db, facility_id=facility_id)
    expiry = compute_expiry_intelligence(db, facility_id=facility_id)
    return {
        "facility": FacilityOut.model_validate(fac),
        "predictions": predictions,
        "expiry_summary": expiry["summary"],
        "batches": expiry["batches"],
    }


@app.put("/api/facilities/{facility_id}", response_model=FacilityOut)
def update_facility(facility_id: int, payload: FacilityUpdate, db: Session = Depends(get_db)) -> Facility:
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found.")
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(fac, field, val)
    db.commit()
    db.refresh(fac)
    return fac


@app.delete("/api/facilities/{facility_id}", response_model=GenericMessageResponse)
def delete_facility(facility_id: int, db: Session = Depends(get_db)) -> GenericMessageResponse:
    fac = db.query(Facility).filter(Facility.id == facility_id).first()
    if not fac:
        raise HTTPException(status_code=404, detail="Facility not found.")
    if db.query(Facility).count() <= 2:
        raise HTTPException(status_code=400, detail="Cannot delete facility: at least 2 network facilities must remain.")
    db.delete(fac)
    db.commit()
    return GenericMessageResponse(status="success", message=f"Facility '{fac.name}' deleted.")


# -------------------- MEDICINES --------------------

@app.get("/api/medicines", response_model=list[MedicineOut])
def list_medicines(
    category: str | None = None,
    search: str | None = None,
    db: Session = Depends(get_db),
) -> list[Medicine]:
    query = db.query(Medicine)
    if category and category != "ALL":
        query = query.filter(Medicine.category == category)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (Medicine.name.ilike(term)) | (Medicine.generic_name.ilike(term)) | (Medicine.sku.ilike(term))
        )
    return query.order_by(Medicine.name.asc()).all()


@app.post("/api/medicines", response_model=MedicineOut, status_code=status.HTTP_201_CREATED)
def create_medicine(payload: MedicineCreate, db: Session = Depends(get_db)) -> Medicine:
    existing = db.query(Medicine).filter(Medicine.sku == payload.sku.strip().upper()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Medicine SKU '{payload.sku}' already exists.")
    med = Medicine(**payload.model_dump())
    med.sku = med.sku.strip().upper()
    db.add(med)
    db.commit()
    db.refresh(med)
    return med


# -------------------- INVENTORY BATCHES & SHIPMENTS --------------------

@app.get("/api/inventory")
def list_inventory_batches(
    facility_id: int | None = None,
    medicine_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    expiry_window_days: int | None = Query(default=None, ge=0, le=3650),
    search: str | None = None,
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    today = date.today()
    query = db.query(InventoryBatch).options(
        joinedload(InventoryBatch.facility),
        joinedload(InventoryBatch.medicine),
    )
    if facility_id:
        query = query.filter(InventoryBatch.facility_id == facility_id)
    if medicine_id:
        query = query.filter(InventoryBatch.medicine_id == medicine_id)
    if status_filter and status_filter != "ALL":
        query = query.filter(InventoryBatch.status == status_filter)
    if expiry_window_days is not None:
        cutoff = today + timedelta(days=expiry_window_days)
        query = query.filter(InventoryBatch.expiry_date <= cutoff)

    batches = query.order_by(InventoryBatch.expiry_date.asc(), InventoryBatch.id.asc()).all()
    out = []
    search_lower = search.strip().lower() if search else ""
    for b in batches:
        if search_lower:
            haystack = f"{b.batch_number} {b.medicine.name} {b.medicine.sku} {b.facility.name} {b.facility.code}".lower()
            if search_lower not in haystack:
                continue
        days_left = (b.expiry_date - today).days
        out.append(
            {
                "id": b.id,
                "batch_number": b.batch_number,
                "facility_id": b.facility_id,
                "facility_code": b.facility.code,
                "facility_name": b.facility.name,
                "medicine_id": b.medicine_id,
                "medicine_sku": b.medicine.sku,
                "medicine_name": b.medicine.name,
                "category": b.medicine.category,
                "unit": b.medicine.unit,
                "quantity": b.quantity,
                "unit_cost_usd": b.unit_cost_usd,
                "total_value_usd": round(b.quantity * b.unit_cost_usd, 2),
                "expiry_date": b.expiry_date.isoformat(),
                "received_date": b.received_date.isoformat(),
                "days_to_expiry": days_left,
                "status": b.status,
                "notes": b.notes,
            }
        )
    return out


@app.post("/api/inventory", status_code=status.HTTP_201_CREATED)
def create_inventory_batch(payload: InventoryBatchCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == payload.medicine_id).first()
    if not fac or not med:
        raise HTTPException(status_code=404, detail="Facility or Medicine not found.")

    batch = InventoryBatch(
        facility_id=payload.facility_id,
        medicine_id=payload.medicine_id,
        batch_number=payload.batch_number.strip().upper(),
        quantity=payload.quantity,
        expiry_date=payload.expiry_date,
        received_date=payload.received_date or date.today(),
        unit_cost_usd=payload.unit_cost_usd if payload.unit_cost_usd is not None else med.unit_cost_usd,
        status="DEPLETED" if payload.quantity == 0 else payload.status,
        notes=payload.notes,
    )
    db.add(batch)

    # Ensure policy exists
    policy = (
        db.query(FacilityMedicinePolicy)
        .filter(FacilityMedicinePolicy.facility_id == fac.id, FacilityMedicinePolicy.medicine_id == med.id)
        .first()
    )
    if not policy:
        db.add(
            FacilityMedicinePolicy(
                facility_id=fac.id,
                medicine_id=med.id,
                safety_reserve_days=fac.safety_reserve_days_default,
                min_reserve_units=15,
            )
        )

    db.commit()
    db.refresh(batch)
    return {
        "id": batch.id,
        "batch_number": batch.batch_number,
        "facility_id": batch.facility_id,
        "medicine_id": batch.medicine_id,
        "quantity": batch.quantity,
        "expiry_date": batch.expiry_date.isoformat(),
        "status": batch.status,
    }


@app.put("/api/inventory/{batch_id}")
def update_inventory_batch(batch_id: int, payload: InventoryBatchUpdate, db: Session = Depends(get_db)) -> dict[str, Any]:
    batch = db.query(InventoryBatch).filter(InventoryBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Inventory batch not found.")

    data = payload.model_dump(exclude_unset=True)
    for field, val in data.items():
        setattr(batch, field, val)
    if batch.quantity == 0 and batch.status == "ACTIVE":
        batch.status = "DEPLETED"
    elif batch.quantity > 0 and batch.status == "DEPLETED" and "status" not in data:
        batch.status = "ACTIVE"

    db.commit()
    db.refresh(batch)
    return {
        "id": batch.id,
        "batch_number": batch.batch_number,
        "quantity": batch.quantity,
        "expiry_date": batch.expiry_date.isoformat(),
        "status": batch.status,
        "notes": batch.notes,
    }


@app.delete("/api/inventory/{batch_id}", response_model=GenericMessageResponse)
def delete_inventory_batch(batch_id: int, db: Session = Depends(get_db)) -> GenericMessageResponse:
    batch = db.query(InventoryBatch).filter(InventoryBatch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Inventory batch not found.")
    db.delete(batch)
    db.commit()
    return GenericMessageResponse(status="success", message=f"Batch '{batch.batch_number}' deleted.")


@app.get("/api/shipments")
def list_incoming_shipments(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    shipments = (
        db.query(IncomingShipment)
        .options(joinedload(IncomingShipment.facility), joinedload(IncomingShipment.medicine))
        .order_by(IncomingShipment.expected_arrival_date.asc())
        .all()
    )
    today = date.today()
    return [
        {
            "id": s.id,
            "facility_id": s.facility_id,
            "facility_code": s.facility.code,
            "facility_name": s.facility.name,
            "medicine_id": s.medicine_id,
            "medicine_name": s.medicine.name,
            "unit": s.medicine.unit,
            "supplier_name": s.supplier_name,
            "quantity": s.quantity,
            "expected_arrival_date": s.expected_arrival_date.isoformat(),
            "eta_days": (s.expected_arrival_date - today).days,
            "reference_number": s.reference_number,
            "status": s.status,
        }
        for s in shipments
    ]


@app.post("/api/shipments", status_code=status.HTTP_201_CREATED)
def create_incoming_shipment(payload: IncomingShipmentCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == payload.medicine_id).first()
    if not fac or not med:
        raise HTTPException(status_code=404, detail="Facility or Medicine not found.")
    shipment = IncomingShipment(**payload.model_dump(), status="IN_TRANSIT")
    db.add(shipment)
    db.commit()
    db.refresh(shipment)
    return {"id": shipment.id, "reference_number": shipment.reference_number, "status": shipment.status}


@app.post("/api/shipments/{shipment_id}/receive", response_model=GenericMessageResponse)
def mark_shipment_received(shipment_id: int, db: Session = Depends(get_db)) -> GenericMessageResponse:
    shipment = (
        db.query(IncomingShipment)
        .options(joinedload(IncomingShipment.medicine))
        .filter(IncomingShipment.id == shipment_id)
        .first()
    )
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found.")
    if shipment.status != "IN_TRANSIT":
        raise HTTPException(status_code=400, detail=f"Shipment is already {shipment.status}.")

    today = date.today()
    batch = InventoryBatch(
        facility_id=shipment.facility_id,
        medicine_id=shipment.medicine_id,
        batch_number=f"RCV-{shipment.reference_number}-{shipment.id}",
        quantity=shipment.quantity,
        expiry_date=today + timedelta(days=min(365, shipment.medicine.shelf_life_days)),
        received_date=today,
        unit_cost_usd=shipment.medicine.unit_cost_usd,
        status="ACTIVE",
        notes=f"Received from {shipment.supplier_name}",
    )
    shipment.status = "RECEIVED"
    db.add(batch)
    db.commit()
    return GenericMessageResponse(
        status="success",
        message=f"Shipment {shipment.reference_number} received into batch {batch.batch_number}.",
    )


@app.post("/api/consumption", response_model=GenericMessageResponse)
def log_daily_consumption(payload: ConsumptionCreate, db: Session = Depends(get_db)) -> GenericMessageResponse:
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == payload.medicine_id).first()
    if not fac or not med:
        raise HTTPException(status_code=404, detail="Facility or Medicine not found.")

    existing = (
        db.query(ConsumptionRecord)
        .filter(
            ConsumptionRecord.facility_id == payload.facility_id,
            ConsumptionRecord.medicine_id == payload.medicine_id,
            ConsumptionRecord.record_date == payload.record_date,
        )
        .first()
    )
    if existing:
        existing.units_consumed = payload.units_consumed
    else:
        db.add(ConsumptionRecord(**payload.model_dump()))
    db.commit()
    return GenericMessageResponse(
        status="success",
        message=f"Recorded {payload.units_consumed} {med.unit}s consumed at {fac.code} on {payload.record_date.isoformat()}.",
    )


# -------------------- INTELLIGENCE MODULES --------------------

@app.get("/api/predictions/stockouts")
def get_stockout_predictions(
    facility_id: int | None = None,
    risk_level: str | None = None,
    category: str | None = None,
    demand_surge_pct: float = Query(default=0.0, ge=-30.0, le=100.0),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return compute_stockout_predictions(
        db,
        facility_id=facility_id,
        risk_level=risk_level if risk_level != "ALL" else None,
        category=category if category != "ALL" else None,
        demand_surge_pct=demand_surge_pct,
    )


@app.get("/api/expiry/analysis")
def get_expiry_analysis(
    facility_id: int | None = None,
    tier: str | None = None,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return compute_expiry_intelligence(
        db,
        facility_id=facility_id,
        tier=tier if tier != "ALL" else None,
    )


@app.get("/api/redistribution/proposals")
def list_redistribution_proposals(
    status_filter: str | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    query = db.query(TransferProposal).options(
        joinedload(TransferProposal.medicine),
        joinedload(TransferProposal.donor_facility),
        joinedload(TransferProposal.receiver_facility),
        joinedload(TransferProposal.source_batch),
    )
    if status_filter and status_filter != "ALL":
        query = query.filter(TransferProposal.status == status_filter)

    proposals = query.order_by(
        TransferProposal.status.asc(),
        TransferProposal.created_at.desc(),
        TransferProposal.id.desc(),
    ).all()

    return [
        {
            "id": p.id,
            "medicine_id": p.medicine_id,
            "medicine_sku": p.medicine.sku,
            "medicine_name": p.medicine.name,
            "unit": p.medicine.unit,
            "source_batch_id": p.source_batch_id,
            "source_batch_number": p.source_batch.batch_number if p.source_batch else "FEFO-Pool",
            "donor_facility_id": p.donor_facility_id,
            "donor_code": p.donor_facility.code,
            "donor_name": p.donor_facility.name,
            "receiver_facility_id": p.receiver_facility_id,
            "receiver_code": p.receiver_facility.code,
            "receiver_name": p.receiver_facility.name,
            "quantity": p.quantity,
            "transport_lead_time_days": p.transport_lead_time_days,
            "status": p.status,
            "priority": p.priority,
            "recommendation_reason": p.recommendation_reason,
            "calculation_evidence": p.calculation_evidence,
            "donor_days_before": p.donor_days_before,
            "donor_days_after": p.donor_days_after,
            "receiver_days_before": p.receiver_days_before,
            "receiver_days_after": p.receiver_days_after,
            "estimated_wastage_saved_usd": p.estimated_wastage_saved_usd,
            "is_auto_generated": p.is_auto_generated,
            "reviewed_by": p.reviewed_by,
            "review_note": p.review_note,
            "created_at": p.created_at.isoformat(),
            "reviewed_at": p.reviewed_at.isoformat() if p.reviewed_at else None,
        }
        for p in proposals
    ]


@app.post("/api/redistribution/generate")
def regenerate_redistribution_proposals(db: Session = Depends(get_db)) -> dict[str, Any]:
    created = generate_redistribution_proposals(db, clear_existing_pending=True)
    return {
        "status": "success",
        "generated_count": len(created),
        "message": f"Generated {len(created)} safety-validated transfer proposals awaiting human approval.",
    }


@app.post("/api/redistribution/proposals", status_code=status.HTTP_201_CREATED)
def create_manual_transfer_proposal(payload: ManualTransferCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    donor = db.query(Facility).filter(Facility.id == payload.donor_facility_id).first()
    receiver = db.query(Facility).filter(Facility.id == payload.receiver_facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == payload.medicine_id).first()
    if not donor or not receiver or not med:
        raise HTTPException(status_code=404, detail="Donor, receiver, or medicine not found.")

    preds = compute_stockout_predictions(db)
    don_pred = next((p for p in preds if p["facility_id"] == donor.id and p["medicine_id"] == med.id), None)
    rec_pred = next((p for p in preds if p["facility_id"] == receiver.id and p["medicine_id"] == med.id), None)

    don_stock = don_pred["current_usable_stock"] if don_pred else 0
    don_reserve = don_pred["safety_reserve_units"] if don_pred else 15
    if don_stock - payload.quantity < don_reserve:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Safety reserve violation: {donor.name} has {don_stock} usable {med.unit}s and requires "
                f"at least {don_reserve} in safety reserve. Maximum safe transfer is {max(0, don_stock - don_reserve)}."
            ),
        )

    lead_days, dist_km = estimate_transport_lead_time_days(donor, receiver)
    don_adc = max(0.1, don_pred["adc_effective"]) if don_pred else 1.0
    rec_adc = max(0.1, rec_pred["adc_effective"]) if rec_pred else 1.0
    rec_stock = rec_pred["current_usable_stock"] if rec_pred else 0

    don_before = round(don_stock / don_adc, 1)
    don_after = round((don_stock - payload.quantity) / don_adc, 1)
    rec_before = rec_pred["projected_days_until_stockout"] if rec_pred else 0.0
    rec_after = round((rec_stock + payload.quantity) / rec_adc, 1)

    proposal = TransferProposal(
        medicine_id=med.id,
        source_batch_id=payload.source_batch_id,
        donor_facility_id=donor.id,
        receiver_facility_id=receiver.id,
        quantity=payload.quantity,
        transport_lead_time_days=lead_days,
        status="PENDING",
        priority="HIGH",
        recommendation_reason=payload.reason,
        calculation_evidence=(
            f"Manual proposal | Distance: {dist_km} km ({lead_days}d transit) | "
            f"Donor stock {don_stock} -> {don_stock - payload.quantity} (Safety min: {don_reserve})"
        ),
        donor_days_before=don_before,
        donor_days_after=don_after,
        receiver_days_before=rec_before,
        receiver_days_after=rec_after,
        estimated_wastage_saved_usd=0.0,
        is_auto_generated=False,
    )
    db.add(proposal)
    db.commit()
    db.refresh(proposal)
    return {"id": proposal.id, "status": proposal.status, "message": "Manual transfer proposal created for approval."}


@app.post("/api/redistribution/proposals/{proposal_id}/approve", response_model=GenericMessageResponse)
def approve_proposal_endpoint(
    proposal_id: int,
    payload: TransferActionRequest,
    db: Session = Depends(get_db),
) -> GenericMessageResponse:
    try:
        prop = approve_transfer_proposal(db, proposal_id, payload.reviewed_by, payload.review_note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return GenericMessageResponse(
        status="success",
        message=f"Proposal #{prop.id} approved. In-transit shipment TRF-{prop.id:04d} created.",
        details={"proposal_id": prop.id, "status": prop.status},
    )


@app.post("/api/redistribution/proposals/{proposal_id}/reject", response_model=GenericMessageResponse)
def reject_proposal_endpoint(
    proposal_id: int,
    payload: TransferActionRequest,
    db: Session = Depends(get_db),
) -> GenericMessageResponse:
    try:
        prop = reject_transfer_proposal(db, proposal_id, payload.reviewed_by, payload.review_note)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return GenericMessageResponse(
        status="success",
        message=f"Proposal #{prop.id} rejected. Inventory unchanged.",
        details={"proposal_id": prop.id, "status": prop.status},
    )


# -------------------- PROCUREMENT --------------------

@app.get("/api/procurement/recommendations")
def get_procurement_recommendations(
    facility_id: int | None = None,
    priority: str | None = None,
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    return compute_procurement_recommendations(
        db,
        facility_id=facility_id,
        priority=priority if priority != "ALL" else None,
    )


@app.get("/api/procurement/draft-orders")
def list_procurement_drafts(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    drafts = (
        db.query(ProcurementDraftOrder)
        .options(joinedload(ProcurementDraftOrder.facility), joinedload(ProcurementDraftOrder.medicine))
        .order_by(ProcurementDraftOrder.created_at.desc())
        .all()
    )
    return [
        {
            "id": d.id,
            "facility_id": d.facility_id,
            "facility_code": d.facility.code,
            "facility_name": d.facility.name,
            "medicine_id": d.medicine_id,
            "medicine_name": d.medicine.name,
            "unit": d.medicine.unit,
            "recommended_quantity": d.recommended_quantity,
            "estimated_cost_usd": d.estimated_cost_usd,
            "supplier_name": d.supplier_name,
            "lead_time_days": d.lead_time_days,
            "rationale": d.rationale,
            "status": d.status,
            "created_by": d.created_by,
            "created_at": d.created_at.isoformat(),
        }
        for d in drafts
    ]


@app.post("/api/procurement/draft-orders", status_code=status.HTTP_201_CREATED)
def create_procurement_draft(payload: ProcurementDraftCreate, db: Session = Depends(get_db)) -> dict[str, Any]:
    fac = db.query(Facility).filter(Facility.id == payload.facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == payload.medicine_id).first()
    if not fac or not med:
        raise HTTPException(status_code=404, detail="Facility or Medicine not found.")

    draft = ProcurementDraftOrder(
        facility_id=fac.id,
        medicine_id=med.id,
        recommended_quantity=payload.recommended_quantity,
        estimated_cost_usd=round(payload.recommended_quantity * med.unit_cost_usd, 2),
        supplier_name=med.supplier_name,
        lead_time_days=med.procurement_lead_time_days,
        rationale=payload.rationale,
        status="PENDING_APPROVAL",
        created_by=payload.created_by,
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)
    return {"id": draft.id, "status": draft.status, "message": "Draft procurement order created for approval."}


@app.patch("/api/procurement/draft-orders/{draft_id}", response_model=GenericMessageResponse)
def update_procurement_draft_status(
    draft_id: int,
    payload: ProcurementDraftStatusUpdate,
    db: Session = Depends(get_db),
) -> GenericMessageResponse:
    draft = db.query(ProcurementDraftOrder).filter(ProcurementDraftOrder.id == draft_id).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft order not found.")
    draft.status = payload.status
    db.commit()
    return GenericMessageResponse(status="success", message=f"Draft order #{draft.id} updated to {draft.status}.")


# -------------------- AI DECISION COMMAND CENTER --------------------

@app.get("/api/ai-command/briefing")
def get_ai_briefing(
    demand_surge_pct: float = Query(default=0.0, ge=-30.0, le=100.0),
    facility_id: int | None = None,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return build_ai_command_briefing(db, demand_surge_pct=demand_surge_pct, facility_id=facility_id)


@app.post("/api/ai-command/analyze")
def run_ai_command_analysis(payload: AICommandQueryRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    return build_ai_command_briefing(
        db,
        query=payload.query,
        demand_surge_pct=payload.demand_surge_pct,
        facility_id=payload.facility_id,
        medicine_id=payload.medicine_id,
    )
