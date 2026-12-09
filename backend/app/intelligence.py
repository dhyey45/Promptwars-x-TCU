"""Transparent, explainable supply intelligence engines for MEDISYNC AI.

All algorithms are deterministic operations-research and statistical calculations
derived directly from the SQLite database. No external paid APIs or fabricated ML
claims are used. All recommendations are advisory and require human approval.
"""

from __future__ import annotations

import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session, joinedload

from .models import (
    ConsumptionRecord,
    Facility,
    FacilityMedicinePolicy,
    IncomingShipment,
    InventoryBatch,
    Medicine,
    TransferProposal,
)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two facilities."""
    radius_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * radius_km * math.asin(math.sqrt(a)), 1)


def estimate_transport_lead_time_days(f1: Facility, f2: Facility) -> tuple[int, float]:
    """Estimate inter-facility transport lead time (days) from geographic distance."""
    dist_km = haversine_km(f1.latitude, f1.longitude, f2.latitude, f2.longitude)
    if dist_km <= 50:
        return 1, dist_km
    if dist_km <= 140:
        return 2, dist_km
    return 3, dist_km


def _risk_level_from_days(days: float) -> str:
    if days <= 3.0:
        return "Critical"
    if days <= 7.0:
        return "High"
    if days <= 14.0:
        return "Moderate"
    return "Safe"


def _simulate_days_until_stockout(
    initial_stock: int,
    daily_consumption: float,
    incoming_shipments: list[tuple[int, int]],  # list of (arrival_day_offset, qty)
    horizon_days: int = 90,
) -> tuple[float, date | None]:
    """Simulate day-by-day inventory depletion including scheduled incoming stock.

    Returns (projected_days_until_stockout, estimated_stockout_date_or_None).
    """
    today = date.today()
    if daily_consumption <= 0:
        return float(horizon_days), None

    arrivals_by_day: dict[int, int] = defaultdict(int)
    for day_offset, qty in incoming_shipments:
        if 0 <= day_offset <= horizon_days:
            arrivals_by_day[day_offset] += qty

    stock = float(initial_stock)
    stock += arrivals_by_day.get(0, 0)

    if stock <= 0:
        return 0.0, today

    for day in range(1, horizon_days + 1):
        if stock <= daily_consumption:
            fraction = stock / daily_consumption
            exact_days = round((day - 1) + fraction, 1)
            return exact_days, today + timedelta(days=int(math.floor(exact_days)))
        stock -= daily_consumption
        stock += arrivals_by_day.get(day, 0)

    return float(horizon_days), None


def _load_context(db: Session) -> dict[str, Any]:
    """Load core inventory, consumption, policy, and shipment tables efficiently."""
    today = date.today()
    facilities = db.query(Facility).order_by(Facility.id).all()
    medicines = db.query(Medicine).order_by(Medicine.id).all()
    batches = (
        db.query(InventoryBatch)
        .options(joinedload(InventoryBatch.facility), joinedload(InventoryBatch.medicine))
        .all()
    )
    policies = db.query(FacilityMedicinePolicy).all()
    shipments = (
        db.query(IncomingShipment)
        .filter(IncomingShipment.status == "IN_TRANSIT")
        .all()
    )
    cutoff_30 = today - timedelta(days=30)
    consumptions = (
        db.query(ConsumptionRecord)
        .filter(ConsumptionRecord.record_date >= cutoff_30)
        .all()
    )

    policy_map: dict[tuple[int, int], FacilityMedicinePolicy] = {
        (p.facility_id, p.medicine_id): p for p in policies
    }
    batches_by_pair: dict[tuple[int, int], list[InventoryBatch]] = defaultdict(list)
    for b in batches:
        batches_by_pair[(b.facility_id, b.medicine_id)].append(b)

    shipments_by_pair: dict[tuple[int, int], list[IncomingShipment]] = defaultdict(list)
    for s in shipments:
        shipments_by_pair[(s.facility_id, s.medicine_id)].append(s)

    consumptions_by_pair: dict[tuple[int, int], list[ConsumptionRecord]] = defaultdict(list)
    for c in consumptions:
        consumptions_by_pair[(c.facility_id, c.medicine_id)].append(c)

    return {
        "today": today,
        "facilities": facilities,
        "medicines": medicines,
        "batches": batches,
        "policy_map": policy_map,
        "batches_by_pair": batches_by_pair,
        "shipments_by_pair": shipments_by_pair,
        "consumptions_by_pair": consumptions_by_pair,
    }


def _compute_adc(records: list[ConsumptionRecord], today: date, demand_surge_pct: float = 0.0) -> dict[str, float]:
    """Compute transparent 30-day, 7-day, and weighted effective daily consumption."""
    if not records:
        return {"adc_30d": 0.0, "adc_7d": 0.0, "adc_effective": 0.0, "trend_pct": 0.0}

    cutoff_7 = today - timedelta(days=7)
    total_30 = sum(r.units_consumed for r in records)
    distinct_days_30 = max(1, len({r.record_date for r in records}))
    adc_30 = total_30 / distinct_days_30

    recent_7 = [r for r in records if r.record_date >= cutoff_7]
    if recent_7:
        distinct_days_7 = max(1, len({r.record_date for r in recent_7}))
        adc_7 = sum(r.units_consumed for r in recent_7) / distinct_days_7
    else:
        adc_7 = adc_30

    base_effective = 0.6 * adc_30 + 0.4 * adc_7
    multiplier = 1.0 + (demand_surge_pct / 100.0)
    adc_effective = max(0.0, base_effective * multiplier)
    trend_pct = ((adc_7 - adc_30) / adc_30 * 100.0) if adc_30 > 0 else 0.0

    return {
        "adc_30d": round(adc_30, 2),
        "adc_7d": round(adc_7, 2),
        "adc_effective": round(adc_effective, 2),
        "trend_pct": round(trend_pct, 1),
    }


def compute_stockout_predictions(
    db: Session,
    facility_id: int | None = None,
    risk_level: str | None = None,
    category: str | None = None,
    demand_surge_pct: float = 0.0,
    _ctx: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Engine A: Transparent Stockout Prediction across facility-medicine pairs."""
    ctx = _ctx or _load_context(db)
    today: date = ctx["today"]
    results: list[dict[str, Any]] = []

    for fac in ctx["facilities"]:
        if facility_id and fac.id != facility_id:
            continue
        for med in ctx["medicines"]:
            if category and med.category.lower() != category.lower():
                continue

            pair = (fac.id, med.id)
            batches = ctx["batches_by_pair"].get(pair, [])
            consumptions = ctx["consumptions_by_pair"].get(pair, [])
            shipments = ctx["shipments_by_pair"].get(pair, [])
            policy = ctx["policy_map"].get(pair)

            # Only count active, non-expired batches as usable stock
            usable_batches = [
                b for b in batches if b.status == "ACTIVE" and b.quantity > 0 and b.expiry_date > today
            ]
            current_stock = sum(b.quantity for b in usable_batches)
            expired_or_quarantined = sum(
                b.quantity for b in batches if b.quantity > 0 and (b.expiry_date <= today or b.status == "QUARANTINED")
            )

            if not batches and not consumptions and not shipments:
                continue

            demand_stats = _compute_adc(consumptions, today, demand_surge_pct=demand_surge_pct)
            adc = demand_stats["adc_effective"]

            safety_reserve_days = policy.safety_reserve_days if policy else fac.safety_reserve_days_default
            min_reserve_units = policy.min_reserve_units if policy else max(10, int(round(adc * 3)))
            safety_reserve_units = max(min_reserve_units, int(math.ceil(adc * safety_reserve_days)))

            incoming_tuples: list[tuple[int, int]] = []
            incoming_total = 0
            earliest_eta_days: int | None = None
            for s in shipments:
                eta_days = max(0, (s.expected_arrival_date - today).days)
                incoming_tuples.append((eta_days, s.quantity))
                incoming_total += s.quantity
                if earliest_eta_days is None or eta_days < earliest_eta_days:
                    earliest_eta_days = eta_days

            days_current = round(current_stock / adc, 1) if adc > 0 else 90.0
            days_current = min(90.0, days_current)

            proj_days, est_stockout_date = _simulate_days_until_stockout(
                initial_stock=current_stock,
                daily_consumption=adc,
                incoming_shipments=incoming_tuples,
                horizon_days=90,
            )

            computed_risk = _risk_level_from_days(proj_days)
            if risk_level and computed_risk.lower() != risk_level.lower():
                continue

            # Build transparent human-readable reason
            reasons: list[str] = []
            if current_stock == 0:
                reasons.append(f"Zero usable stock on hand (demand {adc:.1f} {med.unit}/day).")
            else:
                reasons.append(
                    f"{current_stock} usable {med.unit}s on hand covers {days_current:.1f} days at {adc:.1f} {med.unit}/day."
                )

            if demand_stats["trend_pct"] >= 8.0:
                reasons.append(
                    f"7-day consumption ({demand_stats['adc_7d']:.1f}/day) is {demand_stats['trend_pct']:.1f}% above the 30-day average ({demand_stats['adc_30d']:.1f}/day)."
                )

            if incoming_total > 0 and earliest_eta_days is not None:
                if days_current < earliest_eta_days:
                    reasons.append(
                        f"Incoming shipment of {incoming_total} {med.unit}s arrives in {earliest_eta_days}d — AFTER projected depletion ({days_current:.1f}d)."
                    )
                else:
                    reasons.append(
                        f"Incoming shipment of {incoming_total} {med.unit}s (ETA {earliest_eta_days}d) extends coverage to {proj_days:.1f} days."
                    )
            elif computed_risk in ("Critical", "High"):
                reasons.append("No incoming replenishment shipments are currently in transit.")

            if expired_or_quarantined > 0:
                reasons.append(f"Note: {expired_or_quarantined} additional {med.unit}s are expired/quarantined and excluded.")

            results.append(
                {
                    "facility_id": fac.id,
                    "facility_code": fac.code,
                    "facility_name": fac.name,
                    "facility_city": fac.city,
                    "medicine_id": med.id,
                    "medicine_sku": med.sku,
                    "medicine_name": med.name,
                    "category": med.category,
                    "unit": med.unit,
                    "unit_cost_usd": med.unit_cost_usd,
                    "is_critical_medicine": med.is_critical,
                    "current_usable_stock": current_stock,
                    "incoming_stock": incoming_total,
                    "earliest_incoming_eta_days": earliest_eta_days,
                    "adc_30d": demand_stats["adc_30d"],
                    "adc_7d": demand_stats["adc_7d"],
                    "adc_effective": adc,
                    "demand_trend_pct": demand_stats["trend_pct"],
                    "safety_reserve_days": safety_reserve_days,
                    "safety_reserve_units": safety_reserve_units,
                    "days_until_stockout_current": days_current,
                    "projected_days_until_stockout": proj_days,
                    "estimated_stockout_date": est_stockout_date.isoformat() if est_stockout_date else None,
                    "risk_level": computed_risk,
                    "reason": " ".join(reasons),
                    "calculation_breakdown": {
                        "formula": "ADC_effective = (0.60 * ADC_30d + 0.40 * ADC_7d) * (1 + surge_pct/100); Projected Days = day-by-day simulation with incoming shipments",
                        "adc_30d": demand_stats["adc_30d"],
                        "adc_7d": demand_stats["adc_7d"],
                        "demand_surge_pct": demand_surge_pct,
                        "usable_stock": current_stock,
                        "incoming_stock": incoming_total,
                        "safety_reserve_units": safety_reserve_units,
                        "surplus_above_reserve": max(0, current_stock - safety_reserve_units),
                    },
                }
            )

    risk_order = {"Critical": 0, "High": 1, "Moderate": 2, "Safe": 3}
    results.sort(key=lambda r: (risk_order.get(r["risk_level"], 9), r["projected_days_until_stockout"], -r["adc_effective"]))
    return results


def compute_expiry_intelligence(
    db: Session,
    facility_id: int | None = None,
    tier: str | None = None,
    _ctx: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Engine B: FEFO Batch Expiry Intelligence & Wastage Projection."""
    ctx = _ctx or _load_context(db)
    today: date = ctx["today"]

    batch_reports: list[dict[str, Any]] = []
    tier_summary: dict[str, dict[str, Any]] = {
        "Expired": {"batches": 0, "units": 0, "value_usd": 0.0},
        "Critical Expiry": {"batches": 0, "units": 0, "value_usd": 0.0},
        "Warning": {"batches": 0, "units": 0, "value_usd": 0.0},
        "Watch": {"batches": 0, "units": 0, "value_usd": 0.0},
        "Healthy": {"batches": 0, "units": 0, "value_usd": 0.0},
    }

    fac_map = {f.id: f for f in ctx["facilities"]}
    med_map = {m.id: m for m in ctx["medicines"]}

    for pair, pair_batches in ctx["batches_by_pair"].items():
        fac_id, med_id = pair
        if facility_id and fac_id != facility_id:
            continue
        fac = fac_map.get(fac_id)
        med = med_map.get(med_id)
        if not fac or not med:
            continue

        consumptions = ctx["consumptions_by_pair"].get(pair, [])
        adc = _compute_adc(consumptions, today)["adc_effective"]

        # Sort batches in strict FEFO order (earliest expiry first)
        active_batches = sorted(
            [b for b in pair_batches if b.quantity > 0 and b.status != "DEPLETED"],
            key=lambda b: (b.expiry_date, b.id),
        )

        # Simulate FEFO consumption timeline starting from today
        cumulative_consumption_day = 0.0
        for fefo_rank, b in enumerate(active_batches, start=1):
            days_to_expiry = (b.expiry_date - today).days
            if days_to_expiry <= 0 or b.status == "QUARANTINED":
                expiry_tier = "Expired"
                consumable_units = 0
                wasted_units = b.quantity
            else:
                if days_to_expiry <= 15:
                    expiry_tier = "Critical Expiry"
                elif days_to_expiry <= 30:
                    expiry_tier = "Warning"
                elif days_to_expiry <= 60:
                    expiry_tier = "Watch"
                else:
                    expiry_tier = "Healthy"

                if adc > 0:
                    days_remaining_after_prior = max(0.0, days_to_expiry - cumulative_consumption_day)
                    max_consumable = int(math.floor(days_remaining_after_prior * adc))
                    consumable_units = min(b.quantity, max_consumable)
                    wasted_units = max(0, b.quantity - consumable_units)
                    days_used_by_this_batch = consumable_units / adc
                    cumulative_consumption_day += days_used_by_this_batch
                else:
                    consumable_units = 0
                    wasted_units = b.quantity if days_to_expiry <= 60 else 0

            wastage_usd = round(wasted_units * b.unit_cost_usd, 2)
            batch_value_usd = round(b.quantity * b.unit_cost_usd, 2)

            tier_summary[expiry_tier]["batches"] += 1
            tier_summary[expiry_tier]["units"] += b.quantity
            tier_summary[expiry_tier]["value_usd"] = round(tier_summary[expiry_tier]["value_usd"] + batch_value_usd, 2)

            if expiry_tier == "Expired":
                action = "Quarantine batch immediately and log pharmaceutical disposal per protocol."
            elif wasted_units > 0:
                action = (
                    f"FEFO priority #{fefo_rank}: At {adc:.1f} {med.unit}/day, {wasted_units} {med.unit}s "
                    f"(${wastage_usd:,.2f}) risk expiring unused. Propose inter-facility transfer if safe surplus exists."
                )
            elif expiry_tier in ("Critical Expiry", "Warning"):
                action = (
                    f"FEFO priority #{fefo_rank}: Dispense this batch first; projected to be consumed within "
                    f"{days_to_expiry} days at current rate ({adc:.1f} {med.unit}/day)."
                )
            else:
                action = f"Standard FEFO rotation (rank #{fefo_rank})."

            if tier and expiry_tier.lower() != tier.lower():
                continue

            batch_reports.append(
                {
                    "batch_id": b.id,
                    "batch_number": b.batch_number,
                    "facility_id": fac.id,
                    "facility_code": fac.code,
                    "facility_name": fac.name,
                    "medicine_id": med.id,
                    "medicine_sku": med.sku,
                    "medicine_name": med.name,
                    "category": med.category,
                    "unit": med.unit,
                    "quantity": b.quantity,
                    "expiry_date": b.expiry_date.isoformat(),
                    "days_to_expiry": days_to_expiry,
                    "fefo_rank": fefo_rank,
                    "expiry_tier": expiry_tier,
                    "status": b.status,
                    "adc_effective": adc,
                    "projected_consumable_units": consumable_units,
                    "potential_wastage_units": wasted_units,
                    "potential_wastage_usd": wastage_usd,
                    "batch_value_usd": batch_value_usd,
                    "recommended_action": action,
                }
            )

    batch_reports.sort(key=lambda x: (x["days_to_expiry"], -x["potential_wastage_usd"]))
    total_potential_wastage_units = sum(b["potential_wastage_units"] for b in batch_reports)
    total_potential_wastage_usd = round(sum(b["potential_wastage_usd"] for b in batch_reports), 2)

    return {
        "summary": {
            "tiers": tier_summary,
            "total_batches_evaluated": len(batch_reports),
            "total_potential_wastage_units": total_potential_wastage_units,
            "total_potential_wastage_usd": total_potential_wastage_usd,
        },
        "batches": batch_reports,
    }


def generate_redistribution_proposals(
    db: Session,
    clear_existing_pending: bool = True,
) -> list[TransferProposal]:
    """Engine C: Safe Surplus-to-Shortage Redistribution Generator.

    Enforces hard safety invariant:
    - Donor post-transfer usable stock MUST remain >= donor safety reserve units.
    - Respects transport lead time and batch shelf life.
    - Generates proposals in PENDING status requiring human approval.
    """
    if clear_existing_pending:
        db.query(TransferProposal).filter(
            TransferProposal.status == "PENDING",
            TransferProposal.is_auto_generated.is_(True),
        ).delete()
        db.flush()

    ctx = _load_context(db)
    today: date = ctx["today"]
    predictions = compute_stockout_predictions(db, _ctx=ctx)
    expiry_data = compute_expiry_intelligence(db, _ctx=ctx)

    fac_map = {f.id: f for f in ctx["facilities"]}
    med_map = {m.id: m for m in ctx["medicines"]}

    # Index wastage risk by batch_id so we can quantify rescued wastage
    wastage_by_batch = {b["batch_id"]: b for b in expiry_data["batches"]}

    # Account for existing non-auto pending proposals so we don't double-commit donor stock
    existing_pending = db.query(TransferProposal).filter(TransferProposal.status == "PENDING").all()
    reserved_donor_qty: dict[tuple[int, int], int] = defaultdict(int)
    covered_receiver_qty: dict[tuple[int, int], int] = defaultdict(int)
    for p in existing_pending:
        reserved_donor_qty[(p.donor_facility_id, p.medicine_id)] += p.quantity
        covered_receiver_qty[(p.receiver_facility_id, p.medicine_id)] += p.quantity

    preds_by_med: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for pred in predictions:
        preds_by_med[pred["medicine_id"]].append(pred)

    created_proposals: list[TransferProposal] = []

    for med_id, med_preds in preds_by_med.items():
        med = med_map[med_id]
        # Receivers: Critical or High risk, or below safety reserve days
        receivers = [
            p for p in med_preds
            if p["risk_level"] in ("Critical", "High")
            or p["projected_days_until_stockout"] < p["safety_reserve_days"]
        ]
        # Sort receivers by urgency
        receivers.sort(key=lambda p: (p["projected_days_until_stockout"], -p["adc_effective"]))

        # Donors: Safe surplus strictly above safety reserve
        donors = [
            p for p in med_preds
            if (p["current_usable_stock"] - p["safety_reserve_units"] - reserved_donor_qty[(p["facility_id"], med_id)]) >= 5
            and p["projected_days_until_stockout"] >= max(14.0, p["safety_reserve_days"] + 5.0)
        ]

        if not receivers or not donors:
            continue

        # Track remaining safe surplus per donor during matching
        donor_available: dict[int, int] = {
            d["facility_id"]: max(
                0,
                d["current_usable_stock"] - d["safety_reserve_units"] - reserved_donor_qty[(d["facility_id"], med_id)],
            )
            for d in donors
        }

        for rec in receivers:
            rec_id = rec["facility_id"]
            rec_fac = fac_map[rec_id]
            rec_adc = max(0.5, rec["adc_effective"])

            # Target bringing receiver up to safety_reserve_days + 5 days buffer (or 12 days)
            target_days = max(12.0, float(rec["safety_reserve_days"] + 4))
            already_covered = covered_receiver_qty[(rec_id, med_id)]
            desired_units = max(
                0,
                int(math.ceil(target_days * rec_adc)) - (rec["current_usable_stock"] + rec["incoming_stock"] + already_covered),
            )
            if desired_units < 5:
                continue

            # Score donors: prefer shorter lead time and batches with imminent wastage risk
            candidate_list: list[tuple[float, dict[str, Any], int, float, InventoryBatch | None]] = []
            for don in donors:
                don_id = don["facility_id"]
                if don_id == rec_id or donor_available.get(don_id, 0) < 5:
                    continue
                don_fac = fac_map[don_id]
                lead_days, dist_km = estimate_transport_lead_time_days(don_fac, rec_fac)

                # Choose best FEFO donor batch with sufficient shelf life after transit
                don_batches = sorted(
                    [
                        b
                        for b in ctx["batches_by_pair"].get((don_id, med_id), [])
                        if b.status == "ACTIVE"
                        and b.quantity > 0
                        and (b.expiry_date - today).days > (lead_days + 7)
                    ],
                    key=lambda b: b.expiry_date,
                )
                if not don_batches:
                    continue

                best_batch = don_batches[0]
                batch_wastage_info = wastage_by_batch.get(best_batch.id, {})
                batch_wastage_units = batch_wastage_info.get("potential_wastage_units", 0)

                # Score: higher is better (short lead time + rescues expiring stock + large safe surplus)
                score = (100.0 / lead_days) + (batch_wastage_units * 2.5) + min(40.0, donor_available[don_id] * 0.2)
                candidate_list.append((score, don, lead_days, dist_km, best_batch))

            candidate_list.sort(key=lambda item: -item[0])

            for _score, don, lead_days, dist_km, best_batch in candidate_list:
                if desired_units < 5:
                    break
                don_id = don["facility_id"]
                avail_surplus = donor_available.get(don_id, 0)
                if avail_surplus < 5 or best_batch is None:
                    continue

                # Transfer cannot exceed donor safe surplus OR selected batch quantity
                transfer_qty = min(desired_units, avail_surplus, best_batch.quantity)
                if transfer_qty < 5:
                    continue

                # Double-check hard safety invariant
                don_adc = max(0.1, don["adc_effective"])
                don_post_stock = don["current_usable_stock"] - reserved_donor_qty[(don_id, med_id)] - transfer_qty
                if don_post_stock < don["safety_reserve_units"]:
                    continue

                donor_days_before = round(
                    (don["current_usable_stock"] - reserved_donor_qty[(don_id, med_id)]) / don_adc, 1
                )
                donor_days_after = round(don_post_stock / don_adc, 1)

                rec_days_before = rec["projected_days_until_stockout"]
                rec_days_after = round(
                    (rec["current_usable_stock"] + rec["incoming_stock"] + already_covered + transfer_qty) / rec_adc,
                    1,
                )

                batch_info = wastage_by_batch.get(best_batch.id, {})
                rescued_units = min(transfer_qty, batch_info.get("potential_wastage_units", 0))
                wastage_saved_usd = round(rescued_units * med.unit_cost_usd, 2)
                days_to_exp = (best_batch.expiry_date - today).days

                priority = "CRITICAL" if rec["risk_level"] == "Critical" else "HIGH"
                reason = (
                    f"{rec['facility_name']} has {rec['risk_level']} shortage risk "
                    f"({rec_days_before:.1f}d supply remaining). {don['facility_name']} holds "
                    f"safe surplus above its {don['safety_reserve_days']}-day reserve ({don['safety_reserve_units']} {med.unit}s). "
                    f"Transferring {transfer_qty} {med.unit}s from batch {best_batch.batch_number} (expiring in {days_to_exp}d) "
                    f"boosts receiver coverage to {rec_days_after:.1f}d while keeping donor at {donor_days_after:.1f}d."
                )
                if wastage_saved_usd > 0:
                    reason += f" Rescues ~{rescued_units} {med.unit}s (${wastage_saved_usd:,.2f}) from expiry wastage."

                evidence = (
                    f"Distance: {dist_km} km ({lead_days}d transit) | "
                    f"Donor stock {don['current_usable_stock']} -> {don_post_stock} (Safety min: {don['safety_reserve_units']}) | "
                    f"Receiver coverage {rec_days_before:.1f}d -> {rec_days_after:.1f}d"
                )

                proposal = TransferProposal(
                    medicine_id=med_id,
                    source_batch_id=best_batch.id,
                    donor_facility_id=don_id,
                    receiver_facility_id=rec_id,
                    quantity=transfer_qty,
                    transport_lead_time_days=lead_days,
                    status="PENDING",
                    priority=priority,
                    recommendation_reason=reason,
                    calculation_evidence=evidence,
                    donor_days_before=donor_days_before,
                    donor_days_after=donor_days_after,
                    receiver_days_before=rec_days_before,
                    receiver_days_after=rec_days_after,
                    estimated_wastage_saved_usd=wastage_saved_usd,
                    is_auto_generated=True,
                )
                db.add(proposal)
                created_proposals.append(proposal)

                donor_available[don_id] -= transfer_qty
                reserved_donor_qty[(don_id, med_id)] += transfer_qty
                covered_receiver_qty[(rec_id, med_id)] += transfer_qty
                already_covered += transfer_qty
                desired_units -= transfer_qty

    db.commit()
    for p in created_proposals:
        db.refresh(p)
    return created_proposals


def approve_transfer_proposal(
    db: Session,
    proposal_id: int,
    reviewed_by: str,
    review_note: str | None = None,
) -> TransferProposal:
    """Validate safety constraints against live DB and approve a transfer proposal."""
    proposal = db.query(TransferProposal).filter(TransferProposal.id == proposal_id).first()
    if not proposal:
        raise ValueError("Transfer proposal not found.")
    if proposal.status != "PENDING":
        raise ValueError(f"Proposal is already {proposal.status} and cannot be approved again.")

    today = date.today()
    donor_fac = db.query(Facility).filter(Facility.id == proposal.donor_facility_id).first()
    receiver_fac = db.query(Facility).filter(Facility.id == proposal.receiver_facility_id).first()
    med = db.query(Medicine).filter(Medicine.id == proposal.medicine_id).first()
    if not donor_fac or not receiver_fac or not med:
        raise ValueError("Associated facility or medicine record no longer exists.")

    # Compute live donor usable stock and safety reserve
    donor_batches = (
        db.query(InventoryBatch)
        .filter(
            InventoryBatch.facility_id == donor_fac.id,
            InventoryBatch.medicine_id == med.id,
            InventoryBatch.status == "ACTIVE",
            InventoryBatch.quantity > 0,
            InventoryBatch.expiry_date > today,
        )
        .order_by(InventoryBatch.expiry_date.asc(), InventoryBatch.id.asc())
        .all()
    )
    usable_stock = sum(b.quantity for b in donor_batches)

    policy = (
        db.query(FacilityMedicinePolicy)
        .filter(
            FacilityMedicinePolicy.facility_id == donor_fac.id,
            FacilityMedicinePolicy.medicine_id == med.id,
        )
        .first()
    )
    consumptions = (
        db.query(ConsumptionRecord)
        .filter(
            ConsumptionRecord.facility_id == donor_fac.id,
            ConsumptionRecord.medicine_id == med.id,
            ConsumptionRecord.record_date >= today - timedelta(days=30),
        )
        .all()
    )
    adc = _compute_adc(consumptions, today)["adc_effective"]
    reserve_days = policy.safety_reserve_days if policy else donor_fac.safety_reserve_days_default
    min_units = policy.min_reserve_units if policy else max(10, int(round(adc * 3)))
    safety_reserve_units = max(min_units, int(math.ceil(adc * reserve_days)))

    if usable_stock < proposal.quantity:
        raise ValueError(
            f"Insufficient live stock at {donor_fac.name}: {usable_stock} {med.unit}s available, "
            f"cannot transfer {proposal.quantity}."
        )
    if (usable_stock - proposal.quantity) < safety_reserve_units:
        raise ValueError(
            f"Safety Reserve Violation: Transferring {proposal.quantity} {med.unit}s would leave "
            f"{donor_fac.name} with {usable_stock - proposal.quantity} units, below its safety reserve of {safety_reserve_units}."
        )

    # Deduct from source batch first if valid, then FEFO remaining batches
    remaining_to_deduct = proposal.quantity
    ordered_batches = list(donor_batches)
    if proposal.source_batch_id:
        preferred = [b for b in ordered_batches if b.id == proposal.source_batch_id]
        others = [b for b in ordered_batches if b.id != proposal.source_batch_id]
        ordered_batches = preferred + others

    for batch in ordered_batches:
        if remaining_to_deduct <= 0:
            break
        take = min(batch.quantity, remaining_to_deduct)
        batch.quantity -= take
        if batch.quantity == 0:
            batch.status = "DEPLETED"
        remaining_to_deduct -= take

    # Create tracked in-transit shipment for receiver facility
    shipment = IncomingShipment(
        facility_id=receiver_fac.id,
        medicine_id=med.id,
        supplier_name=f"Transfer from {donor_fac.name} ({donor_fac.code})",
        quantity=proposal.quantity,
        expected_arrival_date=today + timedelta(days=proposal.transport_lead_time_days),
        reference_number=f"TRF-{proposal.id:04d}",
        status="IN_TRANSIT",
    )
    db.add(shipment)

    proposal.status = "APPROVED"
    proposal.reviewed_by = reviewed_by
    proposal.review_note = review_note or "Approved by human supply coordinator."
    proposal.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(proposal)
    return proposal


def reject_transfer_proposal(
    db: Session,
    proposal_id: int,
    reviewed_by: str,
    review_note: str | None = None,
) -> TransferProposal:
    """Reject a pending transfer proposal without altering inventory."""
    proposal = db.query(TransferProposal).filter(TransferProposal.id == proposal_id).first()
    if not proposal:
        raise ValueError("Transfer proposal not found.")
    if proposal.status != "PENDING":
        raise ValueError(f"Proposal is already {proposal.status} and cannot be rejected.")

    proposal.status = "REJECTED"
    proposal.reviewed_by = reviewed_by
    proposal.review_note = review_note or "Declined by human reviewer."
    proposal.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(proposal)
    return proposal


def compute_procurement_recommendations(
    db: Session,
    facility_id: int | None = None,
    priority: str | None = None,
    _ctx: dict[str, Any] | None = None,
    _predictions: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Engine D: Lead-time & safety-stock-aware Procurement Intelligence."""
    ctx = _ctx or _load_context(db)
    predictions = _predictions
    if predictions is None:
        predictions = compute_stockout_predictions(db, facility_id=facility_id, _ctx=ctx)
    med_map = {m.id: m for m in ctx["medicines"]}

    replenishment_cycle_days = 14
    recommendations: list[dict[str, Any]] = []

    for pred in predictions:
        med = med_map[pred["medicine_id"]]
        adc = pred["adc_effective"]
        lead_time = med.procurement_lead_time_days
        safety_days = pred["safety_reserve_days"]
        horizon_days = lead_time + safety_days + replenishment_cycle_days

        gross_demand = int(math.ceil(adc * horizon_days))
        available_supply = pred["current_usable_stock"] + pred["incoming_stock"]
        net_shortfall = max(0, gross_demand - available_supply)

        if net_shortfall > 0:
            rounded_qty = int(math.ceil(net_shortfall / 10.0) * 10)
            recommended_qty = max(med.min_order_qty, rounded_qty)
        else:
            recommended_qty = 0

        est_cost = round(recommended_qty * med.unit_cost_usd, 2)

        if recommended_qty == 0:
            prio = "Optimal"
        elif pred["projected_days_until_stockout"] <= lead_time:
            prio = "Urgent"
        elif pred["projected_days_until_stockout"] <= lead_time + 5:
            prio = "High"
        else:
            prio = "Standard"

        if priority and prio.lower() != priority.lower():
            continue

        if recommended_qty > 0:
            explanation = (
                f"Planning horizon of {horizon_days} days ({lead_time}d supplier lead time + {safety_days}d safety reserve + "
                f"{replenishment_cycle_days}d cycle) requires {gross_demand} {med.unit}s at {adc:.1f}/day. "
                f"With {pred['current_usable_stock']} usable + {pred['incoming_stock']} incoming ({available_supply} total), "
                f"net shortfall is {net_shortfall} {med.unit}s. Adjusted for MOQ ({med.min_order_qty}), recommend ordering {recommended_qty} {med.unit}s."
            )
        else:
            explanation = (
                f"Available supply ({available_supply} {med.unit}s) covers the {horizon_days}-day planning demand "
                f"({gross_demand} {med.unit}s). No immediate purchase required."
            )

        recommendations.append(
            {
                "facility_id": pred["facility_id"],
                "facility_code": pred["facility_code"],
                "facility_name": pred["facility_name"],
                "medicine_id": med.id,
                "medicine_sku": med.sku,
                "medicine_name": med.name,
                "category": med.category,
                "unit": med.unit,
                "unit_cost_usd": med.unit_cost_usd,
                "supplier_name": med.supplier_name,
                "procurement_lead_time_days": lead_time,
                "min_order_qty": med.min_order_qty,
                "adc_effective": adc,
                "planning_horizon_days": horizon_days,
                "gross_demand_units": gross_demand,
                "current_usable_stock": pred["current_usable_stock"],
                "incoming_stock": pred["incoming_stock"],
                "net_shortfall_units": net_shortfall,
                "recommended_order_qty": recommended_qty,
                "estimated_order_cost_usd": est_cost,
                "projected_days_until_stockout": pred["projected_days_until_stockout"],
                "priority": prio,
                "explanation": explanation,
            }
        )

    prio_order = {"Urgent": 0, "High": 1, "Standard": 2, "Optimal": 3}
    recommendations.sort(key=lambda r: (prio_order.get(r["priority"], 9), -r["net_shortfall_units"]))
    return recommendations


def build_ai_command_briefing(
    db: Session,
    query: str = "",
    demand_surge_pct: float = 0.0,
    facility_id: int | None = None,
    medicine_id: int | None = None,
    _ctx: dict[str, Any] | None = None,
    _predictions: list[dict[str, Any]] | None = None,
    _expiry: dict[str, Any] | None = None,
    _procurement: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Engine E: Central AI Decision Intelligence Briefing & Dynamic Query Responder."""
    ctx = _ctx or _load_context(db)
    baseline_preds = _predictions
    if baseline_preds is None:
        baseline_preds = compute_stockout_predictions(db, facility_id=facility_id, demand_surge_pct=0.0, _ctx=ctx)
    simulated_preds = (
        baseline_preds
        if demand_surge_pct == 0.0
        else compute_stockout_predictions(db, facility_id=facility_id, demand_surge_pct=demand_surge_pct, _ctx=ctx)
    )
    if medicine_id:
        simulated_preds = [p for p in simulated_preds if p["medicine_id"] == medicine_id]
        baseline_preds = [p for p in baseline_preds if p["medicine_id"] == medicine_id]

    expiry = _expiry
    if expiry is None:
        expiry = compute_expiry_intelligence(db, facility_id=facility_id, _ctx=ctx)
    procurement = _procurement
    if procurement is None:
        procurement = compute_procurement_recommendations(
            db, facility_id=facility_id, _ctx=ctx, _predictions=baseline_preds
        )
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

    critical_items = [p for p in simulated_preds if p["risk_level"] == "Critical"]
    high_items = [p for p in simulated_preds if p["risk_level"] == "High"]
    moderate_items = [p for p in simulated_preds if p["risk_level"] == "Moderate"]
    safe_items = [p for p in simulated_preds if p["risk_level"] == "Safe"]

    baseline_critical = len([p for p in baseline_preds if p["risk_level"] == "Critical"])
    baseline_high = len([p for p in baseline_preds if p["risk_level"] == "High"])

    affected_facility_names = sorted({p["facility_name"] for p in critical_items + high_items})
    urgent_procurements = [p for p in procurement if p["priority"] in ("Urgent", "High")]
    total_urgent_spend = round(sum(p["estimated_order_cost_usd"] for p in urgent_procurements), 2)

    total_pairs = max(1, len(simulated_preds))
    health_penalty = (len(critical_items) * 6.5 + len(high_items) * 2.5 + len(moderate_items) * 0.7) / total_pairs * 10
    network_health_score = max(18, min(99, int(round(100 - health_penalty))))

    # Build structured decision cards with full calculation evidence
    decision_cards: list[dict[str, Any]] = []
    for item in (critical_items + high_items)[:6]:
        matching_proposals = [
            pr for pr in pending_proposals
            if pr.receiver_facility_id == item["facility_id"] and pr.medicine_id == item["medicine_id"]
        ]
        matching_proc = next(
            (pr for pr in procurement if pr["facility_id"] == item["facility_id"] and pr["medicine_id"] == item["medicine_id"]),
            None,
        )

        actions_summary = []
        if matching_proposals:
            total_trf = sum(pr.quantity for pr in matching_proposals)
            donors_str = ", ".join(f"{pr.donor_facility.name} ({pr.quantity} {item['unit']}s)" for pr in matching_proposals)
            actions_summary.append(f"Pending Transfer Proposal(s): +{total_trf} {item['unit']}s from {donors_str}.")
        if matching_proc and matching_proc["recommended_order_qty"] > 0:
            actions_summary.append(
                f"Procurement Advisory: Order {matching_proc['recommended_order_qty']} {item['unit']}s "
                f"(${matching_proc['estimated_order_cost_usd']:,.2f}, {matching_proc['procurement_lead_time_days']}d lead time)."
            )
        if not actions_summary:
            actions_summary.append("Review local consumption logs and expedite supplier replenishment.")

        decision_cards.append(
            {
                "id": f"DEC-{item['facility_id']}-{item['medicine_id']}",
                "severity": item["risk_level"],
                "title": f"{item['medicine_name']} at {item['facility_name']}",
                "why_predicted": item["reason"],
                "recommended_actions": actions_summary,
                "evidence": {
                    "usable_stock": item["current_usable_stock"],
                    "incoming_stock": item["incoming_stock"],
                    "adc_effective": item["adc_effective"],
                    "projected_days": item["projected_days_until_stockout"],
                    "stockout_date": item["estimated_stockout_date"],
                    "safety_reserve_units": item["safety_reserve_units"],
                },
            }
        )

    # Dynamic natural-language query answering using live DB metrics
    q = (query or "").strip().lower()
    if q:
        if any(k in q for k in ("expir", "wastage", "fefo", "spoil")):
            at_risk_batches = [b for b in expiry["batches"] if b["potential_wastage_units"] > 0 or b["days_to_expiry"] <= 30][:5]
            query_answer = (
                f"Expiry Intelligence identified {expiry['summary']['total_potential_wastage_units']} units "
                f"(${expiry['summary']['total_potential_wastage_usd']:,.2f}) at risk of wastage under FEFO consumption. "
                f"Top affected batches: "
                + "; ".join(
                    f"{b['batch_number']} ({b['medicine_name']} at {b['facility_code']}, {b['days_to_expiry']}d left, {b['potential_wastage_units']} units at risk)"
                    for b in at_risk_batches
                )
                if at_risk_batches
                else "No batches are currently projected to expire unused under active FEFO consumption rates."
            )
        elif any(k in q for k in ("transfer", "redistribut", "donor", "surplus", "move")):
            query_answer = (
                f"There are currently {len(pending_proposals)} pending redistribution proposals awaiting human approval, "
                f"covering {sum(p.quantity for p in pending_proposals)} total units and rescuing "
                f"${sum(p.estimated_wastage_saved_usd for p in pending_proposals):,.2f} in expiry value. "
                + (
                    "Key proposals: "
                    + "; ".join(
                        f"{p.donor_facility.code} -> {p.receiver_facility.code}: {p.quantity} {p.medicine.unit}s of {p.medicine.name} "
                        f"(donor remains at {p.donor_days_after}d >= safety reserve)"
                        for p in pending_proposals[:4]
                    )
                    if pending_proposals
                    else "No pending proposals currently match surplus-to-shortage constraints."
                )
            )
        elif any(k in q for k in ("procure", "buy", "order", "purchase", "budget", "cost", "supplier")):
            query_answer = (
                f"Procurement Intelligence flags {len(urgent_procurements)} urgent/high-priority replenishment items "
                f"with an estimated total cost of ${total_urgent_spend:,.2f}. "
                + (
                    "Highest priority orders: "
                    + "; ".join(
                        f"{p['medicine_name']} for {p['facility_code']}: {p['recommended_order_qty']} {p['unit']}s "
                        f"(${p['estimated_order_cost_usd']:,.2f}, {p['procurement_lead_time_days']}d lead)"
                        for p in urgent_procurements[:4]
                    )
                    if urgent_procurements
                    else "All facility-medicine pairs have adequate stock for the planning horizon."
                )
            )
        else:
            # Default: shortage & network risk query (including matched facility/medicine names)
            matched = [
                p for p in simulated_preds
                if any(tok in (p["facility_name"] + " " + p["medicine_name"] + " " + p["facility_code"]).lower() for tok in q.split() if len(tok) > 2)
            ]
            focus = matched[:4] if matched else (critical_items + high_items)[:4]
            if focus:
                query_answer = (
                    f"Based on live inventory and 30d/7d weighted consumption (demand surge: {demand_surge_pct:+.0f}%): "
                    f"{len(critical_items)} Critical and {len(high_items)} High-risk stockouts exist across {len(affected_facility_names)} facilities. "
                    + "Key findings: "
                    + " | ".join(
                        f"{p['medicine_name']} at {p['facility_code']}: {p['risk_level']} ({p['projected_days_until_stockout']}d left; {p['reason']})"
                        for p in focus
                    )
                )
            else:
                query_answer = "All evaluated hospital-medicine pairs are currently in Moderate or Safe coverage."
    else:
        query_answer = (
            f"Network Health Score is {network_health_score}/100. Across {len(ctx['facilities'])} simulated facilities "
            f"and {len(ctx['medicines'])} medicines, {len(critical_items)} items are Critical (<=3d) and {len(high_items)} are High risk (<=7d). "
            f"{len(pending_proposals)} redistribution proposals await human sign-off, and {len(urgent_procurements)} urgent/high procurement "
            f"recommendations total ${total_urgent_spend:,.2f}."
        )

    return {
        "methodology_disclosure": {
            "engine_type": "Transparent Operations Research & Statistical Demand Intelligence",
            "ml_disclaimer": "Deterministic mathematical models only — no black-box or untruthful trained-ML claims.",
            "clinical_disclaimer": "Advisory operational intelligence only. Not medical advice or authorized transfer orders; human approval is mandatory.",
            "data_source": "SIMULATED / DEMO HOSPITAL DATASET",
        },
        "network_health_score": network_health_score,
        "demand_surge_pct": demand_surge_pct,
        "risk_counts": {
            "Critical": len(critical_items),
            "High": len(high_items),
            "Moderate": len(moderate_items),
            "Safe": len(safe_items),
        },
        "surge_delta": {
            "baseline_critical_and_high": baseline_critical + baseline_high,
            "simulated_critical_and_high": len(critical_items) + len(high_items),
            "additional_at_risk": (len(critical_items) + len(high_items)) - (baseline_critical + baseline_high),
        },
        "affected_facilities": affected_facility_names,
        "pending_redistribution_count": len(pending_proposals),
        "potential_wastage_usd": expiry["summary"]["total_potential_wastage_usd"],
        "urgent_procurement_spend_usd": total_urgent_spend,
        "executive_summary": query_answer,
        "decision_cards": decision_cards,
    }
