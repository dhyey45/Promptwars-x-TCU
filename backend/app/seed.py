"""Deterministic realistic simulated healthcare data seeder for MEDISYNC AI.

NOTE: All facilities, medicines, batches, consumption logs, and shipments generated
by this module are SIMULATED DEMONSTRATION DATA for supply chain intelligence testing.
"""

from __future__ import annotations

import math
import random
from datetime import date, timedelta

from sqlalchemy.orm import Session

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

FACILITIES_DATA = [
    {
        "code": "FAC-MGH",
        "name": "Metro General Trauma Center",
        "facility_type": "Tertiary Trauma Center",
        "city": "Chicago",
        "region": "Metro North",
        "bed_capacity": 620,
        "latitude": 41.8947,
        "longitude": -87.6211,
        "safety_reserve_days_default": 7,
        "contact_email": "pharmacy.ops@metrogeneral.demo",
    },
    {
        "code": "FAC-SJR",
        "name": "St. Jude Regional Medical Center",
        "facility_type": "Regional Medical Center",
        "city": "Aurora",
        "region": "West Corridor",
        "bed_capacity": 380,
        "latitude": 41.7606,
        "longitude": -88.3201,
        "safety_reserve_days_default": 7,
        "contact_email": "supply.chain@stjuderegional.demo",
    },
    {
        "code": "FAC-NVC",
        "name": "North Valley Community Hospital",
        "facility_type": "General Hospital",
        "city": "Rockford",
        "region": "North Valley",
        "bed_capacity": 240,
        "latitude": 42.2711,
        "longitude": -89.0940,
        "safety_reserve_days_default": 7,
        "contact_email": "rx.inventory@northvalley.demo",
    },
    {
        "code": "FAC-PCH",
        "name": "Prairie Children's Specialty Hospital",
        "facility_type": "Specialty & Pediatric",
        "city": "Naperville",
        "region": "West Corridor",
        "bed_capacity": 175,
        "latitude": 41.7508,
        "longitude": -88.1535,
        "safety_reserve_days_default": 8,
        "contact_email": "pharmacy@prairiechildrens.demo",
    },
    {
        "code": "FAC-LRH",
        "name": "Lakeside Rural Health Hub",
        "facility_type": "Rural Health Hub",
        "city": "Joliet",
        "region": "South Plains",
        "bed_capacity": 95,
        "latitude": 41.5250,
        "longitude": -88.0817,
        "safety_reserve_days_default": 9,
        "contact_email": "dispensary@lakesiderural.demo",
    },
    {
        "code": "FAC-CRC",
        "name": "Cedar Ridge Clinical Center",
        "facility_type": "Community Hospital",
        "city": "Elgin",
        "region": "Fox River",
        "bed_capacity": 150,
        "latitude": 42.0354,
        "longitude": -88.2826,
        "safety_reserve_days_default": 7,
        "contact_email": "medsupply@cedarridge.demo",
    },
]

MEDICINES_DATA = [
    ("MED-CEF-1G", "Ceftriaxone 1g IV", "Ceftriaxone Sodium", "Antibiotics", "IV Vial", "vial", 8.40, "Ambient (15-25°C)", True, "Apex BioPharma Supply", 6, 100, 730),
    ("MED-VAN-1G", "Vancomycin 1g IV", "Vancomycin Hydrochloride", "Antibiotics", "IV Vial", "vial", 14.20, "Ambient (15-25°C)", True, "Apex BioPharma Supply", 7, 80, 540),
    ("MED-PIP-45", "Piperacillin-Tazobactam 4.5g", "Piperacillin / Tazobactam", "Antibiotics", "IV Vial", "vial", 11.75, "Ambient (15-25°C)", True, "MedCore Logistics", 6, 120, 730),
    ("MED-AZI-500", "Azithromycin 500mg IV", "Azithromycin", "Antibiotics", "IV Vial", "vial", 9.10, "Ambient (15-25°C)", False, "MedCore Logistics", 5, 100, 730),
    ("MED-EPI-1M", "Epinephrine 1mg/mL", "Epinephrine", "Critical Care", "Ampoule", "ampoule", 6.50, "Protected from Light", True, "VitalStat Pharma", 4, 60, 540),
    ("MED-NOR-4M", "Norepinephrine 4mg/4mL", "Norepinephrine Bitartrate", "Critical Care", "IV Vial", "vial", 18.90, "Ambient (15-25°C)", True, "VitalStat Pharma", 5, 50, 365),
    ("MED-PRO-10", "Propofol 10mg/mL (20mL)", "Propofol", "Critical Care", "IV Emulsion Vial", "vial", 12.40, "Controlled (15-25°C)", True, "VitalStat Pharma", 6, 80, 540),
    ("MED-DOP-200", "Dopamine 200mg/5mL", "Dopamine Hydrochloride", "Critical Care", "IV Vial", "vial", 7.80, "Ambient (15-25°C)", True, "CardioMed Partners", 7, 60, 730),
    ("MED-HEP-5K", "Heparin Sodium 5000U/mL", "Heparin Sodium", "Anticoagulants", "Multi-dose Vial", "vial", 9.60, "Ambient (15-25°C)", True, "CardioMed Partners", 5, 100, 730),
    ("MED-ENO-40", "Enoxaparin 40mg/0.4mL", "Enoxaparin Sodium", "Anticoagulants", "Pre-filled Syringe", "syringe", 15.30, "Ambient (15-25°C)", True, "CardioMed Partners", 6, 80, 540),
    ("MED-AMI-150", "Amiodarone 150mg/3mL", "Amiodarone Hydrochloride", "Cardiovascular", "IV Ampoule", "ampoule", 11.10, "Protected from Light", True, "CardioMed Partners", 7, 50, 540),
    ("MED-MET-5M", "Metoprolol Tartrate 5mg IV", "Metoprolol Tartrate", "Cardiovascular", "IV Vial", "vial", 6.20, "Ambient (15-25°C)", False, "HeartLine Generics", 5, 80, 730),
    ("MED-INS-REG", "Insulin Regular 100U/mL", "Human Insulin Regular", "Endocrine", "10mL Vial", "vial", 28.50, "Cold Chain (2-8°C)", True, "NordicCold Biologics", 6, 40, 365),
    ("MED-INS-GLA", "Insulin Glargine 100U/mL", "Insulin Glargine", "Endocrine", "3mL Pen", "pen", 34.00, "Cold Chain (2-8°C)", True, "NordicCold Biologics", 7, 40, 365),
    ("MED-ALB-25", "Albuterol Nebulizer 2.5mg", "Albuterol Sulfate", "Respiratory", "Unit-Dose Vial", "vial", 2.40, "Ambient (15-25°C)", False, "PulmoCare Supply", 4, 200, 730),
    ("MED-BUD-05", "Budesonide 0.5mg/2mL", "Budesonide", "Respiratory", "Nebulizer Ampoule", "ampoule", 5.80, "Protected from Light", False, "PulmoCare Supply", 6, 120, 540),
    ("MED-ACE-1G", "Acetaminophen 1000mg IV", "Acetaminophen", "Analgesics", "100mL IV Bag", "bag", 7.30, "Ambient (15-25°C)", False, "MedCore Logistics", 5, 120, 730),
    ("MED-MOR-10", "Morphine Sulfate 10mg/mL", "Morphine Sulfate", "Analgesics", "IV Vial", "vial", 13.50, "Controlled Vault", True, "VitalStat Pharma", 8, 50, 730),
    ("MED-OND-4M", "Ondansetron 4mg/2mL IV", "Ondansetron", "Antiemetics", "IV Vial", "vial", 3.90, "Ambient (15-25°C)", False, "HeartLine Generics", 4, 150, 730),
    ("MED-SAL-1L", "Normal Saline 0.9% 1000mL", "Sodium Chloride 0.9%", "IV Fluids", "1000mL IV Bag", "bag", 3.10, "Ambient (15-25°C)", True, "BaxterLine Fluids", 4, 300, 730),
    ("MED-LAC-1L", "Lactated Ringer's 1000mL", "Lactated Ringer's", "IV Fluids", "1000mL IV Bag", "bag", 3.45, "Ambient (15-25°C)", True, "BaxterLine Fluids", 4, 250, 730),
    ("MED-TXA-1G", "Tranexamic Acid 1000mg IV", "Tranexamic Acid", "Hematology", "10mL Ampoule", "ampoule", 16.40, "Ambient (15-25°C)", True, "Apex BioPharma Supply", 7, 50, 540),
]

# Carefully crafted supply scenarios keyed by (facility_code, medicine_sku)
# Scenario format: (base_daily_demand, recent_surge_mult, days_of_stock_target, expiry_offset_days_list, incoming_qty, incoming_eta_days)
SCENARIO_OVERRIDES: dict[tuple[str, str], tuple[int, float, float, list[int], int, int]] = {
    # Critical shortages at Metro General with nearby surplus
    ("FAC-MGH", "MED-CEF-1G"): (28, 1.20, 1.8, [45, 110], 0, 0),
    ("FAC-SJR", "MED-CEF-1G"): (10, 1.00, 32.0, [26, 160], 0, 0),   # Surplus + short-dated batch!
    ("FAC-NVC", "MED-CEF-1G"): (8, 1.00, 26.0, [85, 190], 0, 0),

    ("FAC-MGH", "MED-NOR-4M"): (16, 1.15, 2.1, [38], 0, 0),
    ("FAC-SJR", "MED-NOR-4M"): (5, 1.00, 29.0, [22, 140], 0, 0),    # Surplus + expiring batch!
    ("FAC-PCH", "MED-NOR-4M"): (4, 1.00, 22.0, [95], 0, 0),

    # Lakeside Rural critical on Insulin Regular & Epinephrine
    ("FAC-LRH", "MED-INS-REG"): (7, 1.10, 2.0, [42], 0, 0),
    ("FAC-PCH", "MED-INS-REG"): (6, 1.00, 28.0, [24, 130], 0, 0),   # Surplus + cold chain near expiry
    ("FAC-SJR", "MED-INS-REG"): (9, 1.00, 21.0, [75, 150], 0, 0),

    ("FAC-LRH", "MED-EPI-1M"): (6, 1.05, 2.5, [55], 0, 0),
    ("FAC-NVC", "MED-EPI-1M"): (7, 1.00, 27.0, [19, 175], 0, 0),   # Surplus + urgent expiry

    # Cedar Ridge high/critical on Vancomycin & Tranexamic Acid
    ("FAC-CRC", "MED-VAN-1G"): (12, 1.15, 3.2, [60], 80, 6),       # Incoming arrives AFTER stockout!
    ("FAC-NVC", "MED-VAN-1G"): (7, 1.00, 25.0, [29, 145], 0, 0),    # Surplus + 29d expiry

    ("FAC-CRC", "MED-TXA-1G"): (8, 1.00, 4.5, [90], 0, 0),
    ("FAC-MGH", "MED-TXA-1G"): (14, 1.00, 24.0, [14, 165], 0, 0),   # Critical expiry batch at Metro!

    # Critical expiry scenarios even without shortage elsewhere (requires FEFO / urgent action)
    ("FAC-SJR", "MED-PRO-10"): (9, 1.00, 19.0, [11, 140], 0, 0),
    ("FAC-PCH", "MED-ENO-40"): (8, 1.00, 18.0, [-3, 18, 135], 0, 0),  # Includes 1 expired batch!
    ("FAC-MGH", "MED-SAL-1L"): (85, 1.10, 5.2, [120, 240], 400, 3),   # Incoming saves it before stockout? Wait: 5.2d > 3d ETA -> Safe/Moderate with incoming!
    ("FAC-LRH", "MED-SAL-1L"): (26, 1.05, 4.8, [70, 190], 0, 0),      # High risk, no incoming!
    ("FAC-NVC", "MED-HEP-5K"): (12, 1.00, 6.0, [13, 120], 0, 0),
}


def _facility_scale(bed_capacity: int) -> float:
    return max(0.35, min(2.2, bed_capacity / 250.0))


def seed_database(db: Session, force_reset: bool = False) -> dict[str, int]:
    """Populate SQLite database with simulated healthcare supply data.

    If data already exists and force_reset is False, leaves existing data untouched.
    """
    existing_facilities = db.query(Facility).count()
    if existing_facilities > 0 and not force_reset:
        return {"seeded": 0, "existing_facilities": existing_facilities}

    if force_reset:
        db.query(ProcurementDraftOrder).delete()
        db.query(TransferProposal).delete()
        db.query(IncomingShipment).delete()
        db.query(ConsumptionRecord).delete()
        db.query(InventoryBatch).delete()
        db.query(FacilityMedicinePolicy).delete()
        db.query(Medicine).delete()
        db.query(Facility).delete()
        db.flush()

    today = date.today()
    rng = random.Random(20261205)

    facilities: list[Facility] = []
    for f_data in FACILITIES_DATA:
        fac = Facility(**f_data, is_simulated=True)
        db.add(fac)
        facilities.append(fac)

    medicines: list[Medicine] = []
    for (
        sku,
        name,
        generic_name,
        category,
        dosage_form,
        unit,
        cost,
        storage,
        is_critical,
        supplier,
        lead_time,
        moq,
        shelf_life,
    ) in MEDICINES_DATA:
        med = Medicine(
            sku=sku,
            name=name,
            generic_name=generic_name,
            category=category,
            dosage_form=dosage_form,
            unit=unit,
            unit_cost_usd=cost,
            storage_requirement=storage,
            is_critical=is_critical,
            supplier_name=supplier,
            procurement_lead_time_days=lead_time,
            min_order_qty=moq,
            shelf_life_days=shelf_life,
        )
        db.add(med)
        medicines.append(med)

    db.flush()

    batch_counter = 1000
    batches_created = 0
    consumption_created = 0
    shipments_created = 0

    for fac in facilities:
        scale = _facility_scale(fac.bed_capacity)
        for med_idx, med in enumerate(medicines):
            key = (fac.code, med.sku)
            if key in SCENARIO_OVERRIDES:
                base_daily, surge_mult, target_days, expiry_offsets, inc_qty, inc_eta = SCENARIO_OVERRIDES[key]
            else:
                # Deterministic realistic baseline per facility & medicine
                base_raw = (6 + (med_idx * 3) % 14) * scale
                if "Fluids" in med.category:
                    base_raw *= 2.4
                elif "Respiratory" in med.category:
                    base_raw *= 1.4
                base_daily = max(3, int(round(base_raw)))
                surge_mult = 1.0
                # Mix of moderate (10-13d), safe (16-24d), and occasional high (5-7d)
                selector = (fac.id + med_idx) % 7
                if selector == 0:
                    target_days = 5.5
                    expiry_offsets = [95, 210]
                elif selector == 1:
                    target_days = 11.5
                    expiry_offsets = [27, 160]
                elif selector == 2:
                    target_days = 23.0
                    expiry_offsets = [52, 185]
                else:
                    target_days = 17.5
                    expiry_offsets = [110, 260]
                inc_qty = 0
                inc_eta = 0
                if selector == 0 and (fac.id + med_idx) % 2 == 0:
                    inc_qty = med.min_order_qty
                    inc_eta = med.procurement_lead_time_days - 1

            # Safety policy
            reserve_days = fac.safety_reserve_days_default
            min_units = max(10, int(round(base_daily * 3)))
            db.add(
                FacilityMedicinePolicy(
                    facility_id=fac.id,
                    medicine_id=med.id,
                    safety_reserve_days=reserve_days,
                    min_reserve_units=min_units,
                )
            )

            # 30 days historical consumption
            for day_offset in range(30, 0, -1):
                rec_date = today - timedelta(days=day_offset)
                weekday_factor = 0.86 if rec_date.weekday() >= 5 else 1.06
                noise = rng.uniform(0.88, 1.12)
                recent_boost = surge_mult if day_offset <= 7 else 1.0
                units = max(1, int(round(base_daily * weekday_factor * noise * recent_boost)))
                db.add(
                    ConsumptionRecord(
                        facility_id=fac.id,
                        medicine_id=med.id,
                        record_date=rec_date,
                        units_consumed=units,
                    )
                )
                consumption_created += 1

            # Create batches summing to target_days * effective daily demand
            effective_daily = base_daily * (0.77 + 0.23 * surge_mult)
            total_units = max(0, int(round(effective_daily * target_days)))

            num_batches = len(expiry_offsets)
            # Allocate larger share to later batch unless testing critical expiry wastage
            for b_i, exp_days in enumerate(expiry_offsets):
                batch_counter += 1
                if exp_days <= 0:
                    qty = max(6, int(round(base_daily * 1.2)))
                elif b_i == 0 and num_batches > 1:
                    if exp_days <= 30:
                        # Put enough units in near-expiry batch to highlight FEFO / redistribution opportunity
                        qty = max(10, min(total_units, int(round(total_units * 0.42))))
                    else:
                        qty = max(5, int(round(total_units * 0.35)))
                else:
                    allocated = sum(
                        max(5, int(round(total_units * (0.42 if expiry_offsets[j] <= 30 else 0.35))))
                        for j in range(b_i)
                        if expiry_offsets[j] > 0
                    )
                    qty = max(4, total_units - allocated)

                received_days_ago = max(15, min(180, med.shelf_life_days - max(exp_days, 10)))
                batch = InventoryBatch(
                    facility_id=fac.id,
                    medicine_id=med.id,
                    batch_number=f"BT-{fac.code[-3:]}-{med.sku[-4:]}-{batch_counter}",
                    quantity=qty,
                    expiry_date=today + timedelta(days=exp_days),
                    received_date=today - timedelta(days=received_days_ago),
                    unit_cost_usd=med.unit_cost_usd,
                    status="ACTIVE",
                    notes="Simulated initial batch" if exp_days > 0 else "Simulated expired batch awaiting quarantine",
                )
                db.add(batch)
                batches_created += 1

            if inc_qty > 0 and inc_eta > 0:
                db.add(
                    IncomingShipment(
                        facility_id=fac.id,
                        medicine_id=med.id,
                        supplier_name=med.supplier_name,
                        quantity=inc_qty,
                        expected_arrival_date=today + timedelta(days=inc_eta),
                        reference_number=f"PO-SIM-{fac.code[-3:]}-{med.id:02d}",
                        status="IN_TRANSIT",
                    )
                )
                shipments_created += 1

    db.commit()

    # Generate initial pending redistribution proposals using the real engine
    from .intelligence import generate_redistribution_proposals

    proposals_created = generate_redistribution_proposals(db, clear_existing_pending=True)

    # Seed 2 sample procurement draft orders pending approval
    mgh = next(f for f in facilities if f.code == "FAC-MGH")
    lrh = next(f for f in facilities if f.code == "FAC-LRH")
    cef = next(m for m in medicines if m.sku == "MED-CEF-1G")
    sal = next(m for m in medicines if m.sku == "MED-SAL-1L")

    db.add(
        ProcurementDraftOrder(
            facility_id=mgh.id,
            medicine_id=cef.id,
            recommended_quantity=700,
            estimated_cost_usd=round(700 * cef.unit_cost_usd, 2),
            supplier_name=cef.supplier_name,
            lead_time_days=cef.procurement_lead_time_days,
            rationale="Simulated draft PO queued for pharmacy director approval due to elevated trauma antibiotic demand.",
            status="PENDING_APPROVAL",
            created_by="Supply Coordinator (Demo)",
        )
    )
    db.add(
        ProcurementDraftOrder(
            facility_id=lrh.id,
            medicine_id=sal.id,
            recommended_quantity=600,
            estimated_cost_usd=round(600 * sal.unit_cost_usd, 2),
            supplier_name=sal.supplier_name,
            lead_time_days=sal.procurement_lead_time_days,
            rationale="Simulated draft replenishment order for rural hub IV fluid reserve.",
            status="PENDING_APPROVAL",
            created_by="Supply Coordinator (Demo)",
        )
    )
    db.commit()

    return {
        "seeded": 1,
        "facilities": len(facilities),
        "medicines": len(medicines),
        "batches": batches_created,
        "consumption_records": consumption_created,
        "incoming_shipments": shipments_created,
        "initial_proposals": len(proposals_created),
    }


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))
