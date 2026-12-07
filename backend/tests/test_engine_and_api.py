"""Automated backend tests for MEDISYNC AI intelligence engines and REST API."""

from __future__ import annotations

from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.database import Base, SessionLocal, engine
from app.main import app
from app.seed import seed_database


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, force_reset=True)
    finally:
        db.close()

    with TestClient(app) as test_client:
        yield test_client


def test_health_and_seeded_scale(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["simulated_data_mode"] is True
    assert data["facilities_count"] >= 5
    assert data["medicines_count"] >= 20
    assert data["batches_count"] >= 100


def test_dashboard_overview_has_live_metrics(client: TestClient):
    res = client.get("/api/dashboard/overview")
    assert res.status_code == 200
    data = res.json()
    assert "SIMULATED" in data["disclaimer"]
    kpis = data["kpis"]
    assert kpis["total_facilities"] >= 5
    assert kpis["total_medicines"] >= 20
    assert kpis["total_usable_units"] > 0
    assert kpis["critical_stockouts"] >= 1
    assert len(data["consumption_trend"]) >= 10
    assert len(data["risk_distribution"]) == 4


def test_stockout_predictions_and_surge_simulation(client: TestClient):
    base_res = client.get("/api/predictions/stockouts")
    assert base_res.status_code == 200
    preds = base_res.json()
    assert len(preds) > 50
    sample = preds[0]
    assert "calculation_breakdown" in sample
    assert "reason" in sample
    assert sample["risk_level"] in ("Critical", "High", "Moderate", "Safe")

    surge_res = client.get("/api/predictions/stockouts?demand_surge_pct=50")
    assert surge_res.status_code == 200
    surge_preds = surge_res.json()
    base_crit = sum(1 for p in preds if p["risk_level"] in ("Critical", "High"))
    surge_crit = sum(1 for p in surge_preds if p["risk_level"] in ("Critical", "High"))
    assert surge_crit >= base_crit


def test_expiry_fefo_intelligence(client: TestClient):
    res = client.get("/api/expiry/analysis")
    assert res.status_code == 200
    data = res.json()
    assert data["summary"]["total_batches_evaluated"] > 0
    assert data["summary"]["total_potential_wastage_units"] > 0
    assert any(b["expiry_tier"] == "Expired" for b in data["batches"])
    assert any(b["expiry_tier"] == "Critical Expiry" for b in data["batches"])


def test_redistribution_safety_reserve_and_approval_flow(client: TestClient):
    props_res = client.get("/api/redistribution/proposals?status=PENDING")
    assert props_res.status_code == 200
    proposals = props_res.json()
    assert len(proposals) >= 1

    # Verify safety reserve invariant on all generated proposals
    preds = client.get("/api/predictions/stockouts").json()
    pred_map = {(p["facility_id"], p["medicine_id"]): p for p in preds}
    for prop in proposals:
        donor_pred = pred_map[(prop["donor_facility_id"], prop["medicine_id"])]
        assert prop["donor_days_after"] >= donor_pred["safety_reserve_days"] - 0.5

    # Approve first proposal and verify donor inventory drops & in-transit shipment appears
    first = proposals[0]
    donor_before_stock = pred_map[(first["donor_facility_id"], first["medicine_id"])]["current_usable_stock"]

    approve_res = client.post(
        f"/api/redistribution/proposals/{first['id']}/approve",
        json={"reviewed_by": "Test Reviewer", "review_note": "Approved in pytest"},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "success"

    # Re-approving same proposal must fail
    dup_res = client.post(
        f"/api/redistribution/proposals/{first['id']}/approve",
        json={"reviewed_by": "Test Reviewer"},
    )
    assert dup_res.status_code == 400

    # Check donor stock decreased by exact quantity
    preds_after = client.get("/api/predictions/stockouts").json()
    donor_after_stock = next(
        p["current_usable_stock"]
        for p in preds_after
        if p["facility_id"] == first["donor_facility_id"] and p["medicine_id"] == first["medicine_id"]
    )
    assert donor_after_stock == donor_before_stock - first["quantity"]

    # Reject second proposal if available
    if len(proposals) > 1:
        second = proposals[1]
        rej_res = client.post(
            f"/api/redistribution/proposals/{second['id']}/reject",
            json={"reviewed_by": "Test Reviewer", "review_note": "Testing rejection"},
        )
        assert rej_res.status_code == 200


def test_manual_transfer_blocks_safety_reserve_violation(client: TestClient):
    preds = client.get("/api/predictions/stockouts").json()
    sample = preds[0]
    other_fac = 1 if sample["facility_id"] != 1 else 2

    bad_res = client.post(
        "/api/redistribution/proposals",
        json={
            "medicine_id": sample["medicine_id"],
            "donor_facility_id": sample["facility_id"],
            "receiver_facility_id": other_fac,
            "quantity": sample["current_usable_stock"] + 500,
            "reason": "Testing safety reserve rejection",
        },
    )
    assert bad_res.status_code == 400
    assert "Safety reserve violation" in bad_res.json()["detail"]


def test_inventory_crud_and_demo_reset(client: TestClient):
    facilities = client.get("/api/facilities").json()
    medicines = client.get("/api/medicines").json()
    fac_id = facilities[0]["id"]
    med_id = medicines[0]["id"]

    create_res = client.post(
        "/api/inventory",
        json={
            "facility_id": fac_id,
            "medicine_id": med_id,
            "batch_number": "BT-TEST-9999",
            "quantity": 120,
            "expiry_date": (date.today() + timedelta(days=180)).isoformat(),
            "notes": "Pytest CRUD batch",
        },
    )
    assert create_res.status_code == 201
    batch_id = create_res.json()["id"]

    upd_res = client.put(f"/api/inventory/{batch_id}", json={"quantity": 95})
    assert upd_res.status_code == 200
    assert upd_res.json()["quantity"] == 95

    del_res = client.delete(f"/api/inventory/{batch_id}")
    assert del_res.status_code == 200

    # Reset demo restores clean state
    reset_res = client.post("/api/system/reset-demo")
    assert reset_res.status_code == 200
    assert reset_res.json()["details"]["seeded"] == 1


def test_procurement_and_ai_command_center(client: TestClient):
    proc_res = client.get("/api/procurement/recommendations")
    assert proc_res.status_code == 200
    recs = proc_res.json()
    assert len(recs) > 0
    assert any(r["recommended_order_qty"] > 0 for r in recs)

    ai_res = client.post(
        "/api/ai-command/analyze",
        json={"query": "Which hospitals have expiring batches?", "demand_surge_pct": 15},
    )
    assert ai_res.status_code == 200
    ai_data = ai_res.json()
    assert "no black-box" in ai_data["methodology_disclosure"]["ml_disclaimer"].lower()
    assert "SIMULATED" in ai_data["methodology_disclosure"]["data_source"]
    assert len(ai_data["decision_cards"]) > 0
