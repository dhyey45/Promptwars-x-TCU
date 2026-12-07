import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Calculator, ChevronDown, ChevronUp, Info, Search, TrendingUp, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { Facility, StockoutPrediction } from '../types';

const RISK_BAR_COLORS: Record<string, string> = {
  Critical: '#E11D48',
  High: '#F59E0B',
  Moderate: '#0284C7',
  Safe: '#0D9488',
};

const RunwayTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{
    payload: {
      label: string;
      medicine: string;
      facility: string;
      days: number;
      risk: string;
      adc: number;
    };
  }>;
}> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="skeuo-card px-3.5 py-2.5 text-xs shadow-lg border-slate-300/90 space-y-1">
      <p className="font-bold text-navy-900">{item.medicine}</p>
      <p className="text-[11px] text-slate-500">{item.facility}</p>
      <div className="flex items-center justify-between gap-4 pt-1">
        <span className="text-slate-600">Projected Runway:</span>
        <span className="font-extrabold text-navy-900 tabular-nums">{item.days} days</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600">Effective ADC:</span>
        <span className="font-semibold text-teal-700 tabular-nums">{item.adc}/day</span>
      </div>
    </div>
  );
};

export const StockoutPage: React.FC<{ refreshKey: number }> = ({ refreshKey }) => {
  const [predictions, setPredictions] = useState<StockoutPrediction[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [facilityFilter, setFacilityFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [facs, preds] = await Promise.all([
        api.listFacilities(),
        api.getStockoutPredictions({
          facility_id: facilityFilter !== 'ALL' ? Number(facilityFilter) : undefined,
          risk_level: riskFilter !== 'ALL' ? riskFilter : undefined,
        }),
      ]);
      setFacilities(facs);
      setPredictions(preds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load stockout predictions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, facilityFilter, riskFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return predictions.filter((p) => {
      if (!q) return true;
      return (
        p.medicine_name.toLowerCase().includes(q) ||
        p.facility_name.toLowerCase().includes(q) ||
        p.facility_code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [predictions, search]);

  const runwayChartData = useMemo(() => {
    return [...filtered]
      .sort((a, b) => a.projected_days_until_stockout - b.projected_days_until_stockout)
      .slice(0, 10)
      .map((p) => ({
        label: `${p.facility_code} · ${p.medicine_name.split(' ')[0]}`,
        medicine: p.medicine_name,
        facility: p.facility_name,
        days: p.projected_days_until_stockout,
        risk: p.risk_level,
        adc: p.adc_effective,
      }));
  }, [filtered]);

  if (loading && predictions.length === 0) return <LoadingPanel label="Calculating stockout projections..." />;
  if (error) return <ErrorPanel message={error} onRetry={load} />;

  const counts = {
    Critical: filtered.filter((p) => p.risk_level === 'Critical').length,
    High: filtered.filter((p) => p.risk_level === 'High').length,
    Moderate: filtered.filter((p) => p.risk_level === 'Moderate').length,
    Safe: filtered.filter((p) => p.risk_level === 'Safe').length,
  };

  return (
    <div className="space-y-5 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-navy-900 tracking-tight">Stockout Prediction Center</h2>
          <p className="text-xs text-slate-500">
            Transparent weighted 30d/7d demand projection factoring usable batches and incoming transit ETAs
          </p>
        </div>
        <div className="skeuo-pill border border-teal-200 px-3.5 py-1.5 rounded-xl text-xs font-medium text-teal-800 flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-teal-600" />
          <span>Critical &le; 3d · High &le; 7d · Moderate &le; 14d · Safe &gt; 14d</span>
        </div>
      </div>

      {/* Lowest Runway Visualization */}
      {runwayChartData.length > 0 && (
        <div className="skeuo-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                  <BarChart3 className="w-4 h-4" />
                </span>
                Shortest Projected Stockout Runways (Top 10)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Days of supply remaining vs 7-day High-Risk safety threshold
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600" /> Critical (&le;3d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> High (&le;7d)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Moderate
              </span>
            </div>
          </div>
          <div className="skeuo-inset rounded-xl p-3 pt-4 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={runwayChartData} margin={{ top: 8, right: 12, left: -12, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE4EE" />
                <XAxis
                  dataKey="label"
                  interval={0}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  angle={-15}
                  textAnchor="end"
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} unit="d" />
                <Tooltip content={<RunwayTooltip />} />
                <ReferenceLine
                  y={7}
                  stroke="#F59E0B"
                  strokeDasharray="4 4"
                  label={{ value: '7d Threshold', position: 'insideTopRight', fill: '#B45309', fontSize: 10 }}
                />
                <Bar dataKey="days" name="Runway (Days)" radius={[6, 6, 0, 0]}>
                  {runwayChartData.map((entry, idx) => (
                    <Cell key={idx} fill={RISK_BAR_COLORS[entry.risk] || '#0D9488'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Quick Risk Filter Strip + Search */}
      <div className="skeuo-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="skeuo-inset p-1 rounded-xl flex flex-wrap items-center gap-1">
            {(['ALL', 'Critical', 'High', 'Moderate', 'Safe'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setRiskFilter(lvl)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  riskFilter === lvl ? 'skeuo-card text-navy-900' : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {lvl === 'ALL' ? `All (${predictions.length})` : `${lvl} (${counts[lvl]})`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-end min-w-[260px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter medicine, facility, category..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="skeuo-input w-full pl-8 pr-7 py-1.5 rounded-xl text-xs"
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
              className="skeuo-input px-3 py-1.5 rounded-xl text-xs"
            >
              <option value="ALL">All Facilities</option>
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.code} — {f.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyPanel title="No predictions match your filter" description="Try clearing the risk level or search query." />
      ) : (
        <div className="skeuo-card overflow-hidden">
          <div className="overflow-x-auto max-h-[640px]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">Facility / Medicine</th>
                  <th className="py-3 px-3 text-right">Stock</th>
                  <th className="py-3 px-3 text-right">Incoming</th>
                  <th className="py-3 px-3 text-right">ADC</th>
                  <th className="py-3 px-3">Runway</th>
                  <th className="py-3 px-3 hidden xl:table-cell">Est. Stockout</th>
                  <th className="py-3 px-3">Risk</th>
                  <th className="py-3 px-4 text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 text-xs">
                {filtered.map((p) => {
                  const rowKey = `${p.facility_id}-${p.medicine_id}`;
                  const expanded = expandedKey === rowKey;
                  const runwayPct = Math.min(100, Math.round((p.projected_days_until_stockout / 21) * 100));
                  return (
                    <React.Fragment key={rowKey}>
                      <tr className="hover:bg-teal-50/35 transition-colors">
                        <td className="py-3 px-4">
                          <p className="font-bold text-navy-900">{p.medicine_name}</p>
                          <p className="text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-700">{p.facility_code}</span> ·{' '}
                            {p.facility_name}
                          </p>
                        </td>
                        <td className="py-3 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                          {p.current_usable_stock.toLocaleString()} {p.unit}s
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-teal-700 font-semibold whitespace-nowrap">
                          {p.incoming_stock > 0 ? `+${p.incoming_stock} (${p.earliest_incoming_eta_days}d)` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{p.adc_effective}/d</span>
                            {p.demand_trend_pct >= 8 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700">
                                <TrendingUp className="w-2.5 h-2.5" />+{p.demand_trend_pct}%
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[120px]">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-extrabold text-navy-900 tabular-nums">
                              {p.projected_days_until_stockout}d
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              Res {p.safety_reserve_days}d
                            </span>
                          </div>
                          <div className="skeuo-inset h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                p.risk_level === 'Critical'
                                  ? 'bg-rose-500'
                                  : p.risk_level === 'High'
                                    ? 'bg-amber-500'
                                    : p.risk_level === 'Moderate'
                                      ? 'bg-sky-500'
                                      : 'bg-teal-500'
                              }`}
                              style={{ width: `${Math.max(6, runwayPct)}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3 tabular-nums text-slate-600 hidden xl:table-cell whitespace-nowrap">
                          {p.estimated_stockout_date || '> 90 days'}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge value={p.risk_level} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => setExpandedKey(expanded ? null : rowKey)}
                            className="skeuo-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-navy-900"
                          >
                            <Calculator className="w-3 h-3 text-teal-700" />
                            Explain
                            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="bg-slate-100/70">
                          <td colSpan={8} className="px-5 py-4">
                            <div className="skeuo-card p-4 space-y-3 animate-fade-in">
                              <div>
                                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 mb-1">
                                  Prediction Rationale
                                </p>
                                <p className="text-xs text-slate-700 leading-relaxed">{p.reason}</p>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                                <div className="skeuo-inset rounded-xl p-2.5">
                                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">30-Day Avg</span>
                                  <span className="text-xs font-bold text-navy-900 tabular-nums">
                                    {p.adc_30d} {p.unit}/d
                                  </span>
                                </div>
                                <div className="skeuo-inset rounded-xl p-2.5">
                                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">7-Day Avg</span>
                                  <span className="text-xs font-bold text-navy-900 tabular-nums">
                                    {p.adc_7d} {p.unit}/d
                                  </span>
                                </div>
                                <div className="skeuo-inset rounded-xl p-2.5">
                                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Safety Reserve</span>
                                  <span className="text-xs font-bold text-navy-900 tabular-nums">
                                    {p.safety_reserve_units} {p.unit}s ({p.safety_reserve_days}d)
                                  </span>
                                </div>
                                <div className="skeuo-inset rounded-xl p-2.5">
                                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Current Only</span>
                                  <span className="text-xs font-bold text-navy-900 tabular-nums">
                                    {p.days_until_stockout_current}d
                                  </span>
                                </div>
                                <div className="skeuo-inset rounded-xl p-2.5">
                                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Safe Surplus</span>
                                  <span className="text-xs font-bold text-teal-700 tabular-nums">
                                    {p.calculation_breakdown.surplus_above_reserve} {p.unit}s
                                  </span>
                                </div>
                              </div>
                              <p className="skeuo-inset rounded-lg px-3 py-2 text-[11px] font-mono text-slate-600">
                                Formula: {p.calculation_breakdown.formula}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
