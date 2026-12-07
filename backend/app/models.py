"""SQLAlchemy ORM models for MEDISYNC AI."""

from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Facility(Base):
    """Simulated healthcare facility participating in the supply network."""

    __tablename__ = "facilities"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(24), unique=True, nullable=False, index=True)
    name = Column(String(160), nullable=False)
    facility_type = Column(String(80), nullable=False)
    city = Column(String(80), nullable=False)
    region = Column(String(80), nullable=False)
    bed_capacity = Column(Integer, nullable=False, default=100)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    safety_reserve_days_default = Column(Integer, nullable=False, default=7)
    contact_email = Column(String(120), nullable=False)
    is_simulated = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    batches = relationship("InventoryBatch", back_populates="facility", cascade="all, delete-orphan")
    consumptions = relationship("ConsumptionRecord", back_populates="facility", cascade="all, delete-orphan")
    incoming_shipments = relationship("IncomingShipment", back_populates="facility", cascade="all, delete-orphan")
    policies = relationship("FacilityMedicinePolicy", back_populates="facility", cascade="all, delete-orphan")


class Medicine(Base):
    """Essential medicine catalog item with procurement and storage parameters."""

    __tablename__ = "medicines"

    id = Column(Integer, primary_key=True, index=True)
    sku = Column(String(32), unique=True, nullable=False, index=True)
    name = Column(String(160), nullable=False, index=True)
    generic_name = Column(String(160), nullable=False)
    category = Column(String(80), nullable=False, index=True)
    dosage_form = Column(String(80), nullable=False)
    unit = Column(String(32), nullable=False)
    unit_cost_usd = Column(Float, nullable=False)
    storage_requirement = Column(String(80), nullable=False, default="Ambient (15-25°C)")
    is_critical = Column(Boolean, nullable=False, default=False)
    supplier_name = Column(String(140), nullable=False)
    procurement_lead_time_days = Column(Integer, nullable=False, default=7)
    min_order_qty = Column(Integer, nullable=False, default=50)
    shelf_life_days = Column(Integer, nullable=False, default=365)

    batches = relationship("InventoryBatch", back_populates="medicine", cascade="all, delete-orphan")
    consumptions = relationship("ConsumptionRecord", back_populates="medicine", cascade="all, delete-orphan")
    incoming_shipments = relationship("IncomingShipment", back_populates="medicine", cascade="all, delete-orphan")
    policies = relationship("FacilityMedicinePolicy", back_populates="medicine", cascade="all, delete-orphan")


class FacilityMedicinePolicy(Base):
    """Per-facility safety stock policy for a specific medicine."""

    __tablename__ = "facility_medicine_policies"
    __table_args__ = (UniqueConstraint("facility_id", "medicine_id", name="uq_facility_medicine_policy"),)

    id = Column(Integer, primary_key=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    safety_reserve_days = Column(Integer, nullable=False, default=7)
    min_reserve_units = Column(Integer, nullable=False, default=20)

    facility = relationship("Facility", back_populates="policies")
    medicine = relationship("Medicine", back_populates="policies")


class InventoryBatch(Base):
    """Batch-level medicine inventory tracked for FEFO and expiry management."""

    __tablename__ = "inventory_batches"

    id = Column(Integer, primary_key=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_number = Column(String(64), nullable=False, index=True)
    quantity = Column(Integer, nullable=False)
    expiry_date = Column(Date, nullable=False, index=True)
    received_date = Column(Date, nullable=False)
    unit_cost_usd = Column(Float, nullable=False)
    status = Column(String(32), nullable=False, default="ACTIVE")  # ACTIVE, QUARANTINED, DEPLETED
    notes = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    facility = relationship("Facility", back_populates="batches")
    medicine = relationship("Medicine", back_populates="batches")


class ConsumptionRecord(Base):
    """Historical daily consumption log for transparent demand calculations."""

    __tablename__ = "consumption_records"
    __table_args__ = (UniqueConstraint("facility_id", "medicine_id", "record_date", name="uq_daily_consumption"),)

    id = Column(Integer, primary_key=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    record_date = Column(Date, nullable=False, index=True)
    units_consumed = Column(Integer, nullable=False)

    facility = relationship("Facility", back_populates="consumptions")
    medicine = relationship("Medicine", back_populates="consumptions")


class IncomingShipment(Base):
    """Scheduled replenishment or approved inbound stock shipments."""

    __tablename__ = "incoming_shipments"

    id = Column(Integer, primary_key=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    supplier_name = Column(String(140), nullable=False)
    quantity = Column(Integer, nullable=False)
    expected_arrival_date = Column(Date, nullable=False, index=True)
    reference_number = Column(String(64), nullable=False)
    status = Column(String(32), nullable=False, default="IN_TRANSIT")  # IN_TRANSIT, RECEIVED, CANCELLED

    facility = relationship("Facility", back_populates="incoming_shipments")
    medicine = relationship("Medicine", back_populates="incoming_shipments")


class TransferProposal(Base):
    """Human-in-the-loop inter-facility redistribution proposal."""

    __tablename__ = "transfer_proposals"

    id = Column(Integer, primary_key=True, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    source_batch_id = Column(Integer, ForeignKey("inventory_batches.id", ondelete="SET NULL"), nullable=True)
    donor_facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    receiver_facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    quantity = Column(Integer, nullable=False)
    transport_lead_time_days = Column(Integer, nullable=False, default=1)
    status = Column(String(32), nullable=False, default="PENDING", index=True)  # PENDING, APPROVED, REJECTED
    priority = Column(String(24), nullable=False, default="HIGH")  # CRITICAL, HIGH, MODERATE
    recommendation_reason = Column(Text, nullable=False)
    calculation_evidence = Column(Text, nullable=False)
    donor_days_before = Column(Float, nullable=False)
    donor_days_after = Column(Float, nullable=False)
    receiver_days_before = Column(Float, nullable=False)
    receiver_days_after = Column(Float, nullable=False)
    estimated_wastage_saved_usd = Column(Float, nullable=False, default=0.0)
    is_auto_generated = Column(Boolean, nullable=False, default=True)
    reviewed_by = Column(String(100), nullable=True)
    review_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    medicine = relationship("Medicine")
    donor_facility = relationship("Facility", foreign_keys=[donor_facility_id])
    receiver_facility = relationship("Facility", foreign_keys=[receiver_facility_id])
    source_batch = relationship("InventoryBatch")


class ProcurementDraftOrder(Base):
    """Proposed procurement order awaiting human sign-off (never auto-dispatched)."""

    __tablename__ = "procurement_draft_orders"

    id = Column(Integer, primary_key=True, index=True)
    facility_id = Column(Integer, ForeignKey("facilities.id", ondelete="CASCADE"), nullable=False, index=True)
    medicine_id = Column(Integer, ForeignKey("medicines.id", ondelete="CASCADE"), nullable=False, index=True)
    recommended_quantity = Column(Integer, nullable=False)
    estimated_cost_usd = Column(Float, nullable=False)
    supplier_name = Column(String(140), nullable=False)
    lead_time_days = Column(Integer, nullable=False)
    rationale = Column(Text, nullable=False)
    status = Column(String(32), nullable=False, default="PENDING_APPROVAL")  # PENDING_APPROVAL, APPROVED, DISMISSED
    created_by = Column(String(100), nullable=False, default="Supply Coordinator (Demo)")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    facility = relationship("Facility")
    medicine = relationship("Medicine")
