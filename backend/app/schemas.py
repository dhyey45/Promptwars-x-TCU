"""Pydantic schemas for request validation and typed API responses."""

from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class FacilityBase(BaseModel):
    code: str = Field(..., min_length=2, max_length=24)
    name: str = Field(..., min_length=2, max_length=160)
    facility_type: str = Field(..., min_length=2, max_length=80)
    city: str = Field(..., min_length=2, max_length=80)
    region: str = Field(..., min_length=2, max_length=80)
    bed_capacity: int = Field(..., ge=1, le=10000)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    safety_reserve_days_default: int = Field(default=7, ge=1, le=90)
    contact_email: str = Field(..., min_length=5, max_length=120)


class FacilityCreate(FacilityBase):
    pass


class FacilityUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    facility_type: str | None = Field(default=None, min_length=2, max_length=80)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    region: str | None = Field(default=None, min_length=2, max_length=80)
    bed_capacity: int | None = Field(default=None, ge=1, le=10000)
    safety_reserve_days_default: int | None = Field(default=None, ge=1, le=90)
    contact_email: str | None = Field(default=None, min_length=5, max_length=120)


class FacilityOut(FacilityBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    is_simulated: bool
    created_at: datetime


class MedicineBase(BaseModel):
    sku: str = Field(..., min_length=2, max_length=32)
    name: str = Field(..., min_length=2, max_length=160)
    generic_name: str = Field(..., min_length=2, max_length=160)
    category: str = Field(..., min_length=2, max_length=80)
    dosage_form: str = Field(..., min_length=2, max_length=80)
    unit: str = Field(..., min_length=1, max_length=32)
    unit_cost_usd: float = Field(..., gt=0)
    storage_requirement: str = Field(default="Ambient (15-25°C)", max_length=80)
    is_critical: bool = False
    supplier_name: str = Field(..., min_length=2, max_length=140)
    procurement_lead_time_days: int = Field(default=7, ge=1, le=90)
    min_order_qty: int = Field(default=50, ge=1, le=100000)
    shelf_life_days: int = Field(default=365, ge=30, le=3650)


class MedicineCreate(MedicineBase):
    pass


class MedicineOut(MedicineBase):
    model_config = ConfigDict(from_attributes=True)

    id: int


class InventoryBatchCreate(BaseModel):
    facility_id: int = Field(..., ge=1)
    medicine_id: int = Field(..., ge=1)
    batch_number: str = Field(..., min_length=3, max_length=64)
    quantity: int = Field(..., ge=0, le=1000000)
    expiry_date: date
    received_date: date | None = None
    unit_cost_usd: float | None = Field(default=None, gt=0)
    status: Literal["ACTIVE", "QUARANTINED", "DEPLETED"] = "ACTIVE"
    notes: str | None = Field(default=None, max_length=500)


class InventoryBatchUpdate(BaseModel):
    quantity: int | None = Field(default=None, ge=0, le=1000000)
    expiry_date: date | None = None
    status: Literal["ACTIVE", "QUARANTINED", "DEPLETED"] | None = None
    notes: str | None = Field(default=None, max_length=500)


class ConsumptionCreate(BaseModel):
    facility_id: int = Field(..., ge=1)
    medicine_id: int = Field(..., ge=1)
    record_date: date
    units_consumed: int = Field(..., ge=0, le=500000)


class IncomingShipmentCreate(BaseModel):
    facility_id: int = Field(..., ge=1)
    medicine_id: int = Field(..., ge=1)
    supplier_name: str = Field(..., min_length=2, max_length=140)
    quantity: int = Field(..., ge=1, le=1000000)
    expected_arrival_date: date
    reference_number: str = Field(..., min_length=3, max_length=64)


class TransferActionRequest(BaseModel):
    reviewed_by: str = Field(default="Pharmacy Lead (Demo)", min_length=2, max_length=100)
    review_note: str | None = Field(default=None, max_length=500)


class ManualTransferCreate(BaseModel):
    medicine_id: int = Field(..., ge=1)
    donor_facility_id: int = Field(..., ge=1)
    receiver_facility_id: int = Field(..., ge=1)
    quantity: int = Field(..., ge=1, le=500000)
    source_batch_id: int | None = Field(default=None, ge=1)
    reason: str = Field(default="Manual coordinator transfer proposal", min_length=5, max_length=500)

    @field_validator("receiver_facility_id")
    @classmethod
    def check_different_facilities(cls, v: int, info):
        if "donor_facility_id" in info.data and v == info.data["donor_facility_id"]:
            raise ValueError("Donor and receiver facilities must be different.")
        return v


class ProcurementDraftCreate(BaseModel):
    facility_id: int = Field(..., ge=1)
    medicine_id: int = Field(..., ge=1)
    recommended_quantity: int = Field(..., ge=1, le=1000000)
    rationale: str = Field(..., min_length=5, max_length=1000)
    created_by: str = Field(default="Supply Coordinator (Demo)", min_length=2, max_length=100)


class ProcurementDraftStatusUpdate(BaseModel):
    status: Literal["PENDING_APPROVAL", "APPROVED", "DISMISSED"]


class AICommandQueryRequest(BaseModel):
    query: str = Field(default="", max_length=600)
    demand_surge_pct: float = Field(default=0.0, ge=-30.0, le=100.0)
    facility_id: int | None = Field(default=None, ge=1)
    medicine_id: int | None = Field(default=None, ge=1)


class GenericMessageResponse(BaseModel):
    status: str
    message: str
    details: dict[str, Any] | None = None
