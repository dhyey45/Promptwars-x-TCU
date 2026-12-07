import React, { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, Clock, DollarSign, Search, ShieldAlert, X } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';
import { KpiCard } from '../components/KpiCard';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { ExpiryAnalysis, Facility } from '../types';

const TIER_COLORS: Record<string, string> = {
  Expired: '#9F1239',
  'Critical Expiry': '#E11D48',
  Warning: '#F59E0B',
  Watch: '#0284C7',
  Healthy: '#0D9488',
};

const formatCompactCurrency = (val: number) => {
  if (val >= 1000) return `$${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `$${val}`;
};

const ExpiryChartTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ payload: { tier: string; batches: number; value_usd: number } }>;
}> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="skeuo-card px-3.5 py-2.5 text-xs shadow-lg border-slate-300/90 space-y-1">
      <p className="font-bold text-navy-900">{row.tier}</p>
      <p className="text-slate-600 tabular-nums">{row.batches} batches</p>
      <p className="font-extrabold text-teal-700 tabular-nums">${row.value_usd.toLocaleString()} value</p>
    </div>
  );
};

export const ExpiryPage: React.FC<{ refreshKey: number; onMutated: () => void }> = ({
  refreshKey,
  onMutated,
}) => {
  const [data, setData] = useState<ExpiryAnalysis | null>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [facilityFilter, setFacilityFilter] = useState('ALL');
  const [tierFilter, setTierFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [quarantiningId, setQuarantiningId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [facs, analysis] = await Promise.all([
        api.listFacilities(),
        api.getExpiryAnalysis({
          facility_id: facilityFilter !== 'ALL' ? Number(facilityFilter) : undefined,
          tier: tierFilter !== 'ALL' ? tierFilter : undefined,
        }),
      ]);
      setFacilities(facs);
      setData(analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load expiry intelligence');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, facilityFilter, tierFilter]);

  const handleQuarantine = async (batchId: number, batchNumber: string) => {
    try {
      setQuarantiningId(batchId);
      await api.updateBatch(batchId, { status: 'QUARANTINED', notes: 'Quarantined from Expiry Monitoring Center' });
      setToast(`Batch ${batchNumber} moved to QUARANTINED status.`);
      setTimeout(() => setToast(null), 4000);
      onMutated();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to quarantine batch');
    } finally {
      setQuarantiningId(null);
    }
  };

  const filteredBatches = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.batches;
    return data.batches.filter(
      (b) =>
        b.batch_number.toLowerCase().includes(q) ||
        b.medicine_name.toLowerCase().includes(q) ||
        b.facility_name.toLowerCase().includes(q) ||
        b.facility_code.toLowerCase().includes(q)
    );
  }, [data, search]);

  if (loading && !data) return <LoadingPanel label="Running FEFO expiry simulation..." />;
  if (error || !data) return <ErrorPanel message={error || 'No expiry data'} onRetry={load} />;

  const { summary } = data;
  const chartData = Object.entries(summary.tiers).map(([tierName, stats]) => ({
    tier: tierName === 'Critical Expiry' ? 'Critical (1-15d)' : tierName,
    rawTier: tierName,
    batches: stats.batches,
    value_usd: stats.value_usd,
  }));

  return (
    <div className="space-y-6 animate-fade-in">
      {toast && (
        <div className="skeuo-card border-amber-300 bg-gradient-to-b from-amber-50 to-white text-amber-900 px-4 py-3 text-xs font-semibold animate-fade-in">
          {toast}
        </div>
      )}

      <div>
        <h2 className="text-lg font-bold text-navy-900 tracking-tight">Expiry Monitoring Center (FEFO Logic)</h2>
        <p className="text-xs text-slate-500">
          Simulates First-Expiry-First-Out consumption per facility-medicine to quantify real wastage risk
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Expired / Quarantined"
          value={`${summary.tiers['Expired']?.batches ?? 0} Batches`}
          sublabel={`${summary.tiers['Expired']?.units ?? 0} units requiring disposal`}
          icon={AlertOctagon}
          tone="rose"
          onClick={() => setTierFilter(tierFilter === 'Expired' ? 'ALL' : 'Expired')}
        />
        <KpiCard
          label="Critical Expiry (1-15d)"
          value={`${summary.tiers['Critical Expiry']?.batches ?? 0} Batches`}
          sublabel={`$${(summary.tiers['Critical Expiry']?.value_usd ?? 0).toLocaleString()} stock value`}
          icon={ShieldAlert}
          tone="rose"
          onClick={() => setTierFilter(tierFilter === 'Critical Expiry' ? 'ALL' : 'Critical Expiry')}
        />
        <KpiCard
          label="Warning Window (16-30d)"
          value={`${summary.tiers['Warning']?.batches ?? 0} Batches`}
          sublabel={`$${(summary.tiers['Warning']?.value_usd ?? 0).toLocaleString()} stock value`}
          icon={Clock}
          tone="amber"
          onClick={() => setTierFilter(tierFilter === 'Warning' ? 'ALL' : 'Warning')}
        />
        <KpiCard
          label="Projected FEFO Wastage"
          value={`$${summary.total_potential_wastage_usd.toLocaleString()}`}
          sublabel={`${summary.total_potential_wastage_units.toLocaleString()} units unconsumed before expiry`}
          icon={DollarSign}
          tone="navy"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="skeuo-card p-5">
          <h3 className="text-sm font-bold text-navy-900 mb-1">Batch Value by Expiry Window</h3>
          <p className="text-xs text-slate-500 mb-3">USD value segmented by remaining shelf life</p>
          <div className="skeuo-inset rounded-xl p-3 pt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 8, left: -8, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE4EE" />
                <XAxis
                  dataKey="tier"
                  interval={0}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  angle={-15}
                  textAnchor="end"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactCurrency}
                />
                <Tooltip content={<ExpiryChartTooltip />} />
                <Bar dataKey="value_usd" name="Batch Value ($)" radius={[6, 6, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.rawTier} fill={TIER_COLORS[entry.rawTier] || '#0D9488'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-2 skeuo-card p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-navy-900">Filter Expiry Queue</h3>
            <p className="text-xs text-slate-500 mb-4">
              Inspect batches sorted by earliest expiry date and highest financial wastage risk
            </p>
            <div className="flex flex-wrap gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search batch, medicine, facility..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="skeuo-input w-full pl-8 pr-7 py-2 rounded-xl text-xs"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy-900"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select
                value={facilityFilter}
                onChange={(e) => setFacilityFilter(e.target.value)}
                className="skeuo-input px-3 py-2 rounded-xl text-xs min-w-[200px]"
              >
                <option value="ALL">All Facilities</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                className="skeuo-input px-3 py-2 rounded-xl text-xs min-w-[180px]"
              >
                <option value="ALL">All Expiry Tiers</option>
                <option value="Expired">Expired</option>
                <option value="Critical Expiry">Critical Expiry (1-15d)</option>
                <option value="Warning">Warning (16-30d)</option>
                <option value="Watch">Watch (31-60d)</option>
                <option value="Healthy">Healthy (&gt;60d)</option>
              </select>
            </div>
          </div>

          <div className="mt-5 skeuo-inset rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
            <span className="font-bold text-navy-900">How FEFO Wastage is Calculated:</span> Active batches for each
            facility-medicine pair are ranked from earliest expiry date to latest. Daily consumption (effective ADC)
            depletes rank #1 first; any units still remaining when a batch&apos;s expiry date arrives are flagged as{' '}
            <span className="font-bold text-rose-700">Potential Wastage</span> and prioritized for redistribution.
          </div>
        </div>
      </div>

      {filteredBatches.length === 0 ? (
        <EmptyPanel title="No batches in this expiry tier" description="Try switching to All Expiry Tiers or clearing your search." />
      ) : (
        <div className="skeuo-card overflow-hidden">
          <div className="overflow-x-auto max-h-[640px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">Batch / FEFO</th>
                  <th className="py-3 px-4">Medicine &amp; Facility</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4">Expiry</th>
                  <th className="py-3 px-4 text-right">Potential Wastage</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4">Recommended FEFO Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 text-xs">
                {filteredBatches.slice(0, 80).map((b) => {
                  const wastagePct = b.quantity > 0 ? Math.min(100, Math.round((b.potential_wastage_units / b.quantity) * 100)) : 0;
                  return (
                    <tr key={b.batch_id} className="hover:bg-teal-50/35 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-navy-900">{b.batch_number}</p>
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            b.fefo_rank === 1
                              ? 'bg-teal-50 border border-teal-200 text-teal-800'
                              : 'skeuo-inset text-slate-600'
                          }`}
                        >
                          FEFO Rank #{b.fefo_rank}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-navy-900">{b.medicine_name}</p>
                        <p className="text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-slate-700">{b.facility_code}</span> ·{' '}
                          {b.facility_name} ({b.adc_effective}/d)
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                        {b.quantity.toLocaleString()} {b.unit}s
                      </td>
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-navy-900">{b.expiry_date}</p>
                        <p className="text-[11px] text-slate-500">
                          {b.days_to_expiry <= 0 ? 'Expired' : `${b.days_to_expiry} days left`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums min-w-[130px]">
                        {b.potential_wastage_units > 0 ? (
                          <div className="space-y-1">
                            <span className="font-bold text-rose-700 block">
                              {b.potential_wastage_units.toLocaleString()} {b.unit}s
                            </span>
                            <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-rose-500"
                                style={{ width: `${Math.max(8, wastagePct)}%` }}
                              />
                            </div>
                            <p className="text-[10px] font-semibold text-rose-600">
                              ${b.potential_wastage_usd.toLocaleString()} ({wastagePct}%)
                            </p>
                          </div>
                        ) : (
                          <span className="text-teal-700 font-semibold">0 units</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge value={b.expiry_tier} />
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="text-slate-700 leading-snug">{b.recommended_action}</p>
                        {b.expiry_tier === 'Expired' && b.status === 'ACTIVE' && (
                          <button
                            disabled={quarantiningId === b.batch_id}
                            onClick={() => handleQuarantine(b.batch_id, b.batch_number)}
                            className="mt-2 px-3 py-1 rounded-lg bg-gradient-to-b from-rose-500 to-rose-600 border border-rose-700 text-white text-[11px] font-semibold shadow-xs hover:from-rose-600 hover:to-rose-700 disabled:opacity-50"
                          >
                            {quarantiningId === b.batch_id ? 'Quarantining...' : 'Quarantine Batch'}
                          </button>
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
    </div>
  );
};
