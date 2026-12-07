export interface Facility {
  id: number;
  code: string;
  name: string;
  facility_type: string;
  city: string;
  region: string;
  bed_capacity: number;
  latitude: number;
  longitude: number;
  safety_reserve_days_default: number;
  contact_email: string;
  is_simulated: boolean;
  active_batches_count?: number;
  total_usable_units?: number;
  inventory_value_usd?: number;
  critical_alerts?: number;
  high_alerts?: number;
  expiring_30d_batches?: number;
  health_score?: number;
}

export interface Medicine {
  id: number;
  sku: string;
  name: string;
  generic_name: string;
  category: string;
  dosage_form: string;
  unit: string;
  unit_cost_usd: number;
  storage_requirement: string;
  is_critical: boolean;
  supplier_name: string;
  procurement_lead_time_days: number;
  min_order_qty: number;
  shelf_life_days: number;
}

export interface InventoryBatch {
  id: number;
  batch_number: string;
  facility_id: number;
  facility_code: string;
  facility_name: string;
  medicine_id: number;
  medicine_sku: string;
  medicine_name: string;
  category: string;
  unit: string;
  quantity: number;
  unit_cost_usd: number;
  total_value_usd: number;
  expiry_date: string;
  received_date: string;
  days_to_expiry: number;
  status: 'ACTIVE' | 'QUARANTINED' | 'DEPLETED';
  notes: string | null;
}

export interface IncomingShipment {
  id: number;
  facility_id: number;
  facility_code: string;
  facility_name: string;
  medicine_id: number;
  medicine_name: string;
  unit: string;
  supplier_name: string;
  quantity: number;
  expected_arrival_date: string;
  eta_days: number;
  reference_number: string;
  status: 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';
}

export interface StockoutPrediction {
  facility_id: number;
  facility_code: string;
  facility_name: string;
  facility_city: string;
  medicine_id: number;
  medicine_sku: string;
  medicine_name: string;
  category: string;
  unit: string;
  unit_cost_usd: number;
  is_critical_medicine: boolean;
  current_usable_stock: number;
  incoming_stock: number;
  earliest_incoming_eta_days: number | null;
  adc_30d: number;
  adc_7d: number;
  adc_effective: number;
  demand_trend_pct: number;
  safety_reserve_days: number;
  safety_reserve_units: number;
  days_until_stockout_current: number;
  projected_days_until_stockout: number;
  estimated_stockout_date: string | null;
  risk_level: 'Critical' | 'High' | 'Moderate' | 'Safe';
  reason: string;
  calculation_breakdown: {
    formula: string;
    adc_30d: number;
    adc_7d: number;
    demand_surge_pct: number;
    usable_stock: number;
    incoming_stock: number;
    safety_reserve_units: number;
    surplus_above_reserve: number;
  };
}

export interface ExpiryBatchReport {
  batch_id: number;
  batch_number: string;
  facility_id: number;
  facility_code: string;
  facility_name: string;
  medicine_id: number;
  medicine_sku: string;
  medicine_name: string;
  category: string;
  unit: string;
  quantity: number;
  expiry_date: string;
  days_to_expiry: number;
  fefo_rank: number;
  expiry_tier: 'Expired' | 'Critical Expiry' | 'Warning' | 'Watch' | 'Healthy';
  status: string;
  adc_effective: number;
  projected_consumable_units: number;
  potential_wastage_units: number;
  potential_wastage_usd: number;
  batch_value_usd: number;
  recommended_action: string;
}

export interface ExpiryAnalysis {
  summary: {
    tiers: Record<string, { batches: number; units: number; value_usd: number }>;
    total_batches_evaluated: number;
    total_potential_wastage_units: number;
    total_potential_wastage_usd: number;
  };
  batches: ExpiryBatchReport[];
}

export interface TransferProposal {
  id: number;
  medicine_id: number;
  medicine_sku: string;
  medicine_name: string;
  unit: string;
  source_batch_id: number | null;
  source_batch_number: string;
  donor_facility_id: number;
  donor_code: string;
  donor_name: string;
  receiver_facility_id: number;
  receiver_code: string;
  receiver_name: string;
  quantity: number;
  transport_lead_time_days: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  priority: 'CRITICAL' | 'HIGH' | 'MODERATE';
  recommendation_reason: string;
  calculation_evidence: string;
  donor_days_before: number;
  donor_days_after: number;
  receiver_days_before: number;
  receiver_days_after: number;
  estimated_wastage_saved_usd: number;
  is_auto_generated: boolean;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ProcurementRecommendation {
  facility_id: number;
  facility_code: string;
  facility_name: string;
  medicine_id: number;
  medicine_sku: string;
  medicine_name: string;
  category: string;
  unit: string;
  unit_cost_usd: number;
  supplier_name: string;
  procurement_lead_time_days: number;
  min_order_qty: number;
  adc_effective: number;
  planning_horizon_days: number;
  gross_demand_units: number;
  current_usable_stock: number;
  incoming_stock: number;
  net_shortfall_units: number;
  recommended_order_qty: number;
  estimated_order_cost_usd: number;
  projected_days_until_stockout: number;
  priority: 'Urgent' | 'High' | 'Standard' | 'Optimal';
  explanation: string;
}

export interface ProcurementDraftOrder {
  id: number;
  facility_id: number;
  facility_code: string;
  facility_name: string;
  medicine_id: number;
  medicine_name: string;
  unit: string;
  recommended_quantity: number;
  estimated_cost_usd: number;
  supplier_name: string;
  lead_time_days: number;
  rationale: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'DISMISSED';
  created_by: string;
  created_at: string;
}

export interface AICommandBriefing {
  methodology_disclosure: {
    engine_type: string;
    ml_disclaimer: string;
    clinical_disclaimer: string;
    data_source: string;
  };
  network_health_score: number;
  demand_surge_pct: number;
  risk_counts: Record<string, number>;
  surge_delta: {
    baseline_critical_and_high: number;
    simulated_critical_and_high: number;
    additional_at_risk: number;
  };
  affected_facilities: string[];
  pending_redistribution_count: number;
  potential_wastage_usd: number;
  urgent_procurement_spend_usd: number;
  executive_summary: string;
  decision_cards: {
    id: string;
    severity: string;
    title: string;
    why_predicted: string;
    recommended_actions: string[];
    evidence: {
      usable_stock: number;
      incoming_stock: number;
      adc_effective: number;
      projected_days: number;
      stockout_date: string | null;
      safety_reserve_units: number;
    };
  }[];
}

export interface DashboardOverview {
  disclaimer: string;
  kpis: {
    total_facilities: number;
    total_medicines: number;
    total_usable_units: number;
    total_inventory_value_usd: number;
    critical_stockouts: number;
    high_risk_stockouts: number;
    expiring_within_30d_batches: number;
    potential_wastage_usd: number;
    pending_transfer_proposals: number;
    urgent_procurement_spend_usd: number;
    network_health_score: number;
  };
  risk_distribution: { name: string; value: number }[];
  consumption_trend: { date: string; label: string; units_consumed: number }[];
  category_breakdown: {
    category: string;
    stock_value_usd: number;
    wastage_risk_usd: number;
    critical_items: number;
  }[];
  facility_summary: {
    id: number;
    code: string;
    name: string;
    city: string;
    critical_count: number;
    high_count: number;
    inventory_value_usd: number;
  }[];
  top_stockout_alerts: StockoutPrediction[];
  top_pending_proposals: {
    id: number;
    medicine_name: string;
    unit: string;
    donor_name: string;
    receiver_name: string;
    quantity: number;
    priority: string;
    estimated_wastage_saved_usd: number;
  }[];
}
