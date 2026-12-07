import React, { useEffect, useState } from 'react';
import { Check, ClipboardList, DollarSign, ShoppingCart, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { Facility, ProcurementDraftOrder, ProcurementRecommendation } from '../types';

const formatCompactCurrency = (val: number) => {
  if (val >= 1000) return `$${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `$${val}`;
};

const SpendTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ value: number; payload: { code: string; name: string } }>;
}> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0];
  return (
    <div className="skeuo-card px-3.5 py-2.5 text-xs shadow-lg border-slate-300/90">
      <p className="font-bold text-navy-900">
        {row.payload.code} · {row.payload.name}
      </p>
      <p className="text-teal-700 font-extrabold tabular-nums mt-0.5">${row.value.toLocaleString()}</p>
    </div>
  );
};

export const ProcurementPage: React.FC<{ refreshKey: number; onMutated: () => void }> = ({
  refreshKey,
  onMutated,
}) => {
  const [recs, setRecs] = useState<ProcurementRecommendation[]>([]);
  const [drafts, setDrafts] = useState<ProcurementDraftOrder[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [facilityFilter, setFacilityFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [subTab, setSubTab] = useState<'recommendations' | 'drafts'>('recommendations');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [facs, procRecs, procDrafts] = await Promise.all([
        api.listFacilities(),
        api.getProcurementRecommendations({
          facility_id: facilityFilter !== 'ALL' ? Number(facilityFilter) : undefined,
          priority: priorityFilter !== 'ALL' ? priorityFilter : undefined,
        }),
        api.listProcurementDrafts(),
      ]);
      setFacilities(facs);
      setRecs(procRecs);
      setDrafts(procDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load procurement intelligence');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, facilityFilter, priorityFilter]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleCreateDraft = async (r: ProcurementRecommendation) => {
    const key = `${r.facility_id}-${r.medicine_id}`;
    try {
      setBusyKey(key);
      const res = await api.createProcurementDraft({
        facility_id: r.facility_id,
        medicine_id: r.medicine_id,
        recommended_quantity: r.recommended_order_qty,
        rationale: r.explanation,
      });
      showToast(res.message);
      onMutated();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create draft PO');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDraftStatus = async (id: number, status: 'APPROVED' | 'DISMISSED') => {
    try {
      setBusyKey(`draft-${id}`);
      const res = await api.updateProcurementDraftStatus(id, status);
      showToast(res.message);
      onMutated();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update draft PO');
    } finally {
      setBusyKey(null);
    }
  };

  if (loading && recs.length === 0) return <LoadingPanel label="Computing lead-time procurement schedules..." />;
  if (error) return <ErrorPanel message={error} onRetry={load} />;

  const actionable = recs.filter((r) => r.recommended_order_qty > 0);
  const spendByFacility = facilities.map((f) => ({
    code: f.code,
    name: f.name,
    spend: Math.round(
      actionable
        .filter((r) => r.facility_id === f.id && (r.priority === 'Urgent' || r.priority === 'High'))
        .reduce((acc, r) => acc + r.estimated_order_cost_usd, 0)
    ),
  }));
  const totalUrgentSpend = spendByFacility.reduce((acc, s) => acc + s.spend, 0);
  const pendingDraftCount = drafts.filter((d) => d.status === 'PENDING_APPROVAL').length;

  return (
    <div className="space-y-6 animate-fade-in">
      {toast && (
        <div className="skeuo-card border-teal-300 bg-gradient-to-b from-teal-50 to-white text-teal-900 px-4 py-3 text-xs font-semibold animate-fade-in">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-navy-900 tracking-tight">Procurement Planning Center</h2>
          <p className="text-xs text-slate-500">
            Horizon = Supplier Lead Time + Safety Reserve + 14d Replenishment Cycle, adjusted for Supplier MOQ
          </p>
        </div>
        <div className="skeuo-inset p-1 rounded-xl flex items-center gap-1">
          <button
            onClick={() => setSubTab('recommendations')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              subTab === 'recommendations' ? 'skeuo-card text-navy-900' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            Recommendations ({actionable.length} Needed)
          </button>
          <button
            onClick={() => setSubTab('drafts')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
              subTab === 'drafts' ? 'skeuo-card text-navy-900' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 text-teal-700" />
            Draft PO Queue ({drafts.length})
            {pendingDraftCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                {pendingDraftCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {subTab === 'recommendations' ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 skeuo-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                    <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                      <DollarSign className="w-4 h-4" />
                    </span>
                    Urgent &amp; High-Priority Procurement Spend by Facility
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">Estimated USD required to close lead-time shortfalls</p>
                </div>
                <span className="skeuo-pill border border-teal-200 px-3 py-1 rounded-full text-xs font-bold text-teal-800 tabular-nums">
                  ${totalUrgentSpend.toLocaleString()} total urgent
                </span>
              </div>
              <div className="skeuo-inset rounded-xl p-3 pt-4 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={spendByFacility} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE4EE" />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={formatCompactCurrency}
                    />
                    <Tooltip content={<SpendTooltip />} />
                    <Bar dataKey="spend" name="Estimated Cost ($)" fill="#0D9488" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="skeuo-card p-5 flex flex-col justify-between">
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-navy-900">Filter Procurement Plan</h3>
                <select
                  value={facilityFilter}
                  onChange={(e) => setFacilityFilter(e.target.value)}
                  className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  <option value="ALL">All Facilities</option>
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.code} — {f.name}
                    </option>
                  ))}
                </select>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="Urgent">Urgent</option>
                  <option value="High">High</option>
                  <option value="Standard">Standard</option>
                  <option value="Optimal">Optimal (No Order)</option>
                </select>
              </div>
              <div className="mt-4 skeuo-inset rounded-xl p-3.5 text-xs text-slate-600 leading-relaxed">
                All purchase orders created here enter <span className="font-bold text-navy-900">Draft Pending Approval</span>{' '}
                status and are never automatically transmitted to external suppliers.
              </div>
            </div>
          </div>

          {recs.length === 0 ? (
            <EmptyPanel title="No procurement items match filter" description="Adjust facility or priority filters." />
          ) : (
            <div className="skeuo-card overflow-hidden">
              <div className="overflow-x-auto max-h-[640px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-3 px-4">Facility / Medicine</th>
                      <th className="py-3 px-4">Supplier &amp; Lead</th>
                      <th className="py-3 px-4 text-right">Stock + In</th>
                      <th className="py-3 px-4 text-right">Horizon Demand</th>
                      <th className="py-3 px-4 text-right">Rec. Order (MOQ)</th>
                      <th className="py-3 px-4 text-right">Est. Cost</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 text-xs">
                    {recs.slice(0, 60).map((r) => {
                      const key = `${r.facility_id}-${r.medicine_id}`;
                      return (
                        <tr key={key} className="hover:bg-teal-50/35 transition-colors">
                          <td className="py-3 px-4">
                            <p className="font-bold text-navy-900">{r.medicine_name}</p>
                            <p className="text-[11px] text-slate-500">
                              <span className="font-mono font-semibold text-slate-700">{r.facility_code}</span> ·{' '}
                              {r.facility_name} ({r.adc_effective}/d)
                            </p>
                            <p className="text-[11px] text-slate-400 mt-1 max-w-md line-clamp-2">{r.explanation}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-700">{r.supplier_name}</p>
                            <p className="text-[11px] text-slate-500">{r.procurement_lead_time_days}d lead time</p>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {r.current_usable_stock.toLocaleString()} +{' '}
                            <span className="text-teal-700 font-semibold">{r.incoming_stock}</span>
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            {r.gross_demand_units.toLocaleString()} ({r.planning_horizon_days}d)
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-navy-900 tabular-nums whitespace-nowrap">
                            {r.recommended_order_qty > 0 ? `${r.recommended_order_qty.toLocaleString()} ${r.unit}s` : '0'}
                            <span className="block text-[10px] font-normal text-slate-400">MOQ {r.min_order_qty}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                            ${r.estimated_order_cost_usd.toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge value={r.priority} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            {r.recommended_order_qty > 0 ? (
                              <button
                                disabled={busyKey === key}
                                onClick={() => handleCreateDraft(r)}
                                className="skeuo-btn-navy inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                              >
                                <ShoppingCart className="w-3 h-3 text-teal-300" />
                                {busyKey === key ? 'Creating...' : 'Draft PO'}
                              </button>
                            ) : (
                              <span className="text-slate-400">Adequate</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : drafts.length === 0 ? (
        <EmptyPanel title="No draft purchase orders" description="Generate a draft PO from the Recommendations tab." />
      ) : (
        <div className="skeuo-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">PO Draft #</th>
                  <th className="py-3 px-4">Facility &amp; Medicine</th>
                  <th className="py-3 px-4">Supplier</th>
                  <th className="py-3 px-4 text-right">Quantity</th>
                  <th className="py-3 px-4 text-right">Est. Cost</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 text-xs">
                {drafts.map((d) => (
                  <tr key={d.id} className="hover:bg-teal-50/35 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-navy-900">PO-DRAFT-{d.id}</td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-navy-900">{d.medicine_name}</p>
                      <p className="text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-slate-700">{d.facility_code}</span> · {d.facility_name}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {d.supplier_name} ({d.lead_time_days}d)
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">
                      {d.recommended_quantity.toLocaleString()} {d.unit}s
                    </td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">
                      ${d.estimated_cost_usd.toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={d.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {d.status === 'PENDING_APPROVAL' ? (
                        <div className="inline-flex gap-1.5">
                          <button
                            disabled={busyKey === `draft-${d.id}`}
                            onClick={() => handleDraftStatus(d.id, 'APPROVED')}
                            className="skeuo-btn-secondary p-1.5 rounded-lg text-teal-700 hover:bg-teal-50 disabled:opacity-50"
                            title="Approve Draft PO"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            disabled={busyKey === `draft-${d.id}`}
                            onClick={() => handleDraftStatus(d.id, 'DISMISSED')}
                            className="skeuo-btn-secondary p-1.5 rounded-lg text-slate-600 hover:text-rose-700 disabled:opacity-50"
                            title="Dismiss Draft PO"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
