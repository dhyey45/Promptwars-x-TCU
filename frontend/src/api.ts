import type {
  AICommandBriefing,
  DashboardOverview,
  ExpiryAnalysis,
  Facility,
  IncomingShipment,
  InventoryBatch,
  Medicine,
  ProcurementDraftOrder,
  ProcurementRecommendation,
  StockoutPrediction,
  TransferProposal,
} from './types';


const API_BASE = `${
  (import.meta.env.VITE_API_URL as string | undefined || '')
    .replace(/\/+$/, '')
}/api`;

async function request<T>(
  path: string,
  options?: RequestInit
): Promise<T> {
  const endpoint = path.startsWith('/') ? path : `/${path}`;

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;

    try {
      const errBody = await res.json();

      if (typeof errBody?.detail === 'string') {
        detail = errBody.detail;
      } else if (Array.isArray(errBody?.detail)) {
        detail = errBody.detail
          .map((e: { msg?: string }) => e.msg || '')
          .join('; ');
      }
    } catch {
      // Ignore JSON parsing errors
    }

    throw new Error(detail);
  }

  return await res.json() as T;
}





export const api = {
  getHealth: () => request<{ status: string; facilities_count: number; medicines_count: number }>('/health'),
  resetDemo: () => request<{ status: string; message: string }>('/system/reset-demo', { method: 'POST' }),

  getDashboardOverview: () => request<DashboardOverview>('/dashboard/overview'),

  listFacilities: () => request<Facility[]>('/facilities'),
  createFacility: (data: Omit<Facility, 'id' | 'is_simulated'>) =>
    request<Facility>('/facilities', { method: 'POST', body: JSON.stringify(data) }),
  getFacilityDetail: (id: number) =>
    request<{
      facility: Facility;
      predictions: StockoutPrediction[];
      expiry_summary: ExpiryAnalysis['summary'];
    }>(`/facilities/${id}`),
  updateFacility: (id: number, data: Partial<Facility>) =>
    request<Facility>(`/facilities/${id}`, { method: 'PUT', body: JSON.stringify(data) }),

  listMedicines: (params?: { category?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<Medicine[]>(`/medicines${qs ? `?${qs}` : ''}`);
  },

  listInventory: (params?: {
    facility_id?: number;
    medicine_id?: number;
    status?: string;
    expiry_window_days?: number;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (params?.facility_id) q.set('facility_id', String(params.facility_id));
    if (params?.medicine_id) q.set('medicine_id', String(params.medicine_id));
    if (params?.status) q.set('status', params.status);
    if (params?.expiry_window_days !== undefined) q.set('expiry_window_days', String(params.expiry_window_days));
    if (params?.search) q.set('search', params.search);
    const qs = q.toString();
    return request<InventoryBatch[]>(`/inventory${qs ? `?${qs}` : ''}`);
  },
  createBatch: (data: {
    facility_id: number;
    medicine_id: number;
    batch_number: string;
    quantity: number;
    expiry_date: string;
    status?: string;
    notes?: string;
  }) => request<{ id: number }>('/inventory', { method: 'POST', body: JSON.stringify(data) }),
  updateBatch: (id: number, data: { quantity?: number; expiry_date?: string; status?: string; notes?: string }) =>
    request<{ id: number }>(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteBatch: (id: number) => request<{ status: string; message: string }>(`/inventory/${id}`, { method: 'DELETE' }),

  listShipments: () => request<IncomingShipment[]>('/shipments'),
  createShipment: (data: {
    facility_id: number;
    medicine_id: number;
    supplier_name: string;
    quantity: number;
    expected_arrival_date: string;
    reference_number: string;
  }) => request<{ id: number }>('/shipments', { method: 'POST', body: JSON.stringify(data) }),
  receiveShipment: (id: number) =>
    request<{ status: string; message: string }>(`/shipments/${id}/receive`, { method: 'POST' }),
  logConsumption: (data: { facility_id: number; medicine_id: number; record_date: string; units_consumed: number }) =>
    request<{ status: string; message: string }>('/consumption', { method: 'POST', body: JSON.stringify(data) }),

  getStockoutPredictions: (params?: {
    facility_id?: number;
    risk_level?: string;
    category?: string;
    demand_surge_pct?: number;
  }) => {
    const q = new URLSearchParams();
    if (params?.facility_id) q.set('facility_id', String(params.facility_id));
    if (params?.risk_level) q.set('risk_level', params.risk_level);
    if (params?.category) q.set('category', params.category);
    if (params?.demand_surge_pct !== undefined) q.set('demand_surge_pct', String(params.demand_surge_pct));
    const qs = q.toString();
    return request<StockoutPrediction[]>(`/predictions/stockouts${qs ? `?${qs}` : ''}`);
  },

  getExpiryAnalysis: (params?: { facility_id?: number; tier?: string }) => {
    const q = new URLSearchParams();
    if (params?.facility_id) q.set('facility_id', String(params.facility_id));
    if (params?.tier) q.set('tier', params.tier);
    const qs = q.toString();
    return request<ExpiryAnalysis>(`/expiry/analysis${qs ? `?${qs}` : ''}`);
  },

  listProposals: (statusFilter?: string) => {
    const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    return request<TransferProposal[]>(`/redistribution/proposals${qs}`);
  },
  regenerateProposals: () =>
    request<{ status: string; generated_count: number; message: string }>('/redistribution/generate', { method: 'POST' }),
  createManualProposal: (data: {
    medicine_id: number;
    donor_facility_id: number;
    receiver_facility_id: number;
    quantity: number;
    reason: string;
  }) => request<{ id: number; message: string }>('/redistribution/proposals', { method: 'POST', body: JSON.stringify(data) }),
  approveProposal: (id: number, reviewed_by: string, review_note?: string) =>
    request<{ status: string; message: string }>(`/redistribution/proposals/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ reviewed_by, review_note }),
    }),
  rejectProposal: (id: number, reviewed_by: string, review_note?: string) =>
    request<{ status: string; message: string }>(`/redistribution/proposals/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reviewed_by, review_note }),
    }),

  getProcurementRecommendations: (params?: { facility_id?: number; priority?: string }) => {
    const q = new URLSearchParams();
    if (params?.facility_id) q.set('facility_id', String(params.facility_id));
    if (params?.priority) q.set('priority', params.priority);
    const qs = q.toString();
    return request<ProcurementRecommendation[]>(`/procurement/recommendations${qs ? `?${qs}` : ''}`);
  },
  listProcurementDrafts: () => request<ProcurementDraftOrder[]>('/procurement/draft-orders'),
  createProcurementDraft: (data: {
    facility_id: number;
    medicine_id: number;
    recommended_quantity: number;
    rationale: string;
  }) => request<{ id: number; message: string }>('/procurement/draft-orders', { method: 'POST', body: JSON.stringify(data) }),
  updateProcurementDraftStatus: (id: number, status: 'PENDING_APPROVAL' | 'APPROVED' | 'DISMISSED') =>
    request<{ status: string; message: string }>(`/procurement/draft-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  analyzeAICommand: (data: { query: string; demand_surge_pct: number; facility_id?: number }) =>
    request<AICommandBriefing>('/ai-command/analyze', { method: 'POST', body: JSON.stringify(data) }),
};

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || ''
).replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const endpoint = path.startsWith('/')
    ? path
    : `/${path}`;

  return `${API_BASE_URL}${endpoint}`;
}
