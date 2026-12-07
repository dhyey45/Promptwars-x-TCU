import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BrainCircuit,
  Building2,
  Clock,
  DollarSign,
  Package,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api';
import { KpiCard } from '../components/KpiCard';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { DashboardOverview } from '../types';

export type NavTab =
  | 'dashboard'
  | 'facilities'
  | 'inventory'
  | 'stockouts'
  | 'expiry'
  | 'redistribution'
  | 'procurement'
  | 'ai-command';

const RISK_COLORS: Record<string, string> = {
  Critical: '#E11D48',
  High: '#F59E0B',
  Moderate: '#0284C7',
  Safe: '#0D9488',
};

const formatCompactCurrency = (val: number) => {
  if (val >= 1000) return `$${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `$${val}`;
};

const formatCompactUnits = (val: number) => {
  if (val >= 1000) return `${(val / 1000).toFixed(1)}k`;
  return `${val}`;
};

const ConsumptionTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{ value: number; payload: { label: string; date: string } }>;
  avgDaily: number;
}> = ({ active, payload, avgDaily }) => {
  if (!active || !payload?.length) return null;
  const point = payload[0];
  const diffPct = avgDaily > 0 ? Math.round(((point.value - avgDaily) / avgDaily) * 100) : 0;
  return (
    <div className="skeuo-card px-3.5 py-2.5 text-xs shadow-lg border-slate-300/90">
      <p className="font-bold text-navy-900">{point.payload.label}</p>
      <p className="text-teal-700 font-extrabold tabular-nums mt-0.5">
        {point.value.toLocaleString()} units
      </p>
      <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
        {diffPct >= 0 ? `+${diffPct}%` : `${diffPct}%`} vs 14d avg ({avgDaily.toLocaleString()})
      </p>
    </div>
  );
};

const CategoryTooltip: React.FC<{
  active?: boolean;
  payload?: Array<{
    name: string;
    value: number;
    color: string;
    payload: { category: string; stock_value_usd: number; wastage_risk_usd: number; critical_items: number };
  }>;
}> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const riskPct =
    row.stock_value_usd > 0 ? ((row.wastage_risk_usd / row.stock_value_usd) * 100).toFixed(1) : '0.0';
  return (
    <div className="skeuo-card px-3.5 py-2.5 text-xs shadow-lg border-slate-300/90 space-y-1">
      <p className="font-bold text-navy-900">{row.category}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600">Usable Stock:</span>
        <span className="font-bold text-navy-900 tabular-nums">${row.stock_value_usd.toLocaleString()}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-amber-700">Expiry Risk:</span>
        <span className="font-bold text-amber-700 tabular-nums">
          ${row.wastage_risk_usd.toLocaleString()} ({riskPct}%)
        </span>
      </div>
      {row.critical_items > 0 && (
        <p className="text-[11px] font-semibold text-rose-600 pt-0.5">
          {row.critical_items} critical stockout item(s)
        </p>
      )}
    </div>
  );
};

export const DashboardPage: React.FC<{ onNavigate: (tab: NavTab) => void; refreshKey: number }> = ({
  onNavigate,
  refreshKey,
}) => {
  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.getDashboardOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  if (loading) return <LoadingPanel label="Synthesizing network supply overview..." />;
  if (error || !data) return <ErrorPanel message={error || 'No data returned'} onRetry={load} />;

  const { kpis } = data;
  const totalRiskPairs = data.risk_distribution.reduce((acc, r) => acc + r.value, 0);
  const safeCount = data.risk_distribution.find((r) => r.name === 'Safe')?.value ?? 0;
  const safePct = totalRiskPairs > 0 ? Math.round((safeCount / totalRiskPairs) * 100) : 0;

  const avgDailyConsumption =
    data.consumption_trend.length > 0
      ? Math.round(
          data.consumption_trend.reduce((acc, d) => acc + d.units_consumed, 0) / data.consumption_trend.length
        )
      : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Executive Operational Pulse Banner */}
      {(kpis.critical_stockouts > 0 || kpis.pending_transfer_proposals > 0) && (
        <div className="skeuo-card px-5 py-3.5 border-teal-300/80 bg-gradient-to-r from-white via-teal-50/40 to-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="skeuo-btn-primary p-2 rounded-xl shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-navy-900">
                Live Operations Pulse:{' '}
                <span className="text-rose-700">{kpis.critical_stockouts} critical stockouts</span> and{' '}
                <span className="text-teal-700">{kpis.pending_transfer_proposals} safe redistribution proposals</span>{' '}
                awaiting review
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                Network total: {kpis.total_usable_units.toLocaleString()} usable units valued at $
                {kpis.total_inventory_value_usd.toLocaleString()} across {kpis.total_facilities} hospitals
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate('redistribution')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold text-navy-900 inline-flex items-center gap-1.5"
            >
              Review Transfers <ArrowRight className="w-3.5 h-3.5 text-teal-700" />
            </button>
            <button
              onClick={() => onNavigate('ai-command')}
              className="skeuo-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <BrainCircuit className="w-3.5 h-3.5" /> AI Briefing
            </button>
          </div>
        </div>
      )}

      {/* Tier 1: Executive KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Network Health Score"
          value={`${kpis.network_health_score}/100`}
          badge={kpis.network_health_score >= 80 ? 'Healthy' : 'Monitor'}
          progress={kpis.network_health_score}
          sublabel={`${kpis.total_facilities} facilities · ${kpis.total_medicines} medicines`}
          icon={ShieldCheck}
          tone="teal"
          onClick={() => onNavigate('ai-command')}
        />
        <KpiCard
          label="Critical Stockouts"
          value={kpis.critical_stockouts}
          badge={`${kpis.high_risk_stockouts} High Risk`}
          sublabel="Projected depletion ≤ 7 days"
          icon={AlertTriangle}
          tone="rose"
          onClick={() => onNavigate('stockouts')}
        />
        <KpiCard
          label="Expiry Wastage Exposure"
          value={`$${kpis.potential_wastage_usd.toLocaleString()}`}
          badge={`${kpis.expiring_within_30d_batches} ≤30d`}
          sublabel="FEFO unconsumed risk exposure"
          icon={Clock}
          tone="amber"
          onClick={() => onNavigate('expiry')}
        />
        <KpiCard
          label="Pending Redistrib. / POs"
          value={`${kpis.pending_transfer_proposals} Transfers`}
          badge="Sign-off"
          sublabel={`$${kpis.urgent_procurement_spend_usd.toLocaleString()} urgent PO need`}
          icon={DollarSign}
          tone="navy"
          onClick={() => onNavigate('redistribution')}
        />
      </div>

      {/* Tier 2: Charts Row 1 — Consumption Trend & Risk Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 skeuo-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                  <TrendingUp className="w-4 h-4" />
                </span>
                14-Day Network Daily Consumption Trend
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Aggregated dispensed units across all simulated hospitals · Avg {avgDailyConsumption.toLocaleString()}/day
              </p>
            </div>
            <span className="skeuo-pill border border-teal-200 text-xs font-semibold text-teal-800 px-3 py-1 rounded-full tabular-nums">
              {kpis.total_usable_units.toLocaleString()} usable units
            </span>
          </div>

          <div className="skeuo-inset rounded-xl p-3 pt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.consumption_trend} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="tealSkeuoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0D9488" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#0D9488" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE4EE" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactUnits}
                />
                <Tooltip content={<ConsumptionTooltip avgDaily={avgDailyConsumption} />} />
                <Area
                  type="monotone"
                  dataKey="units_consumed"
                  stroke="#0D9488"
                  strokeWidth={2.5}
                  activeDot={{ r: 5, fill: '#0D9488', stroke: '#FFFFFF', strokeWidth: 2 }}
                  fill="url(#tealSkeuoGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="skeuo-card p-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                  <Activity className="w-4 h-4" />
                </span>
                Stockout Risk Distribution
              </h3>
              <p className="text-xs text-slate-500 mt-1">{totalRiskPairs} facility-medicine pairs</p>
            </div>
            <span className="skeuo-pill border border-slate-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold text-teal-700 tabular-nums">
              {safePct}% Safe
            </span>
          </div>

          <div className="relative h-52 mt-3 skeuo-inset rounded-xl">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.risk_distribution}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                >
                  {data.risk_distribution.map((entry) => (
                    <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#94A3B8'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #CBD5E1',
                    backgroundColor: '#FFFFFF',
                    boxShadow: '0 10px 24px -8px rgba(15, 23, 42, 0.16)',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xl font-extrabold text-navy-900 tabular-nums">{totalRiskPairs}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pairs</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-3">
            {data.risk_distribution.map((item) => {
              const pct = totalRiskPairs > 0 ? Math.round((item.value / totalRiskPairs) * 100) : 0;
              return (
                <div
                  key={item.name}
                  className="skeuo-pill border border-slate-200/90 flex items-center justify-between px-3 py-1.5 rounded-xl"
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: RISK_COLORS[item.name] || '#94A3B8' }}
                    />
                    {item.name}
                  </span>
                  <span className="text-xs font-bold text-navy-900 tabular-nums">
                    {item.value} <span className="text-[10px] font-medium text-slate-400">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tier 2b: Category Inventory Value & Facility Risk */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="skeuo-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                  <Package className="w-4 h-4" />
                </span>
                Inventory Value vs Expiry Wastage Exposure
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Total usable stock value: ${kpis.total_inventory_value_usd.toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-navy-800" /> Usable Stock
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Expiry Risk
              </span>
            </div>
          </div>
          <div className="skeuo-inset rounded-xl p-3 pt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.category_breakdown.slice(0, 7)} margin={{ top: 8, right: 12, left: -4, bottom: 18 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#DCE4EE" />
                <XAxis
                  dataKey="category"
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
                <Tooltip content={<CategoryTooltip />} />
                <Bar dataKey="stock_value_usd" name="Usable Stock ($)" fill="#1B314F" radius={[5, 5, 0, 0]} />
                <Bar dataKey="wastage_risk_usd" name="Expiry Risk ($)" fill="#F59E0B" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="skeuo-card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                <span className="skeuo-inset p-1.5 rounded-lg text-teal-700">
                  <Building2 className="w-4 h-4" />
                </span>
                Facility Alert Snapshot
              </h3>
              <p className="text-xs text-slate-500 mt-1">Select to inspect hospital safety &amp; batch matrices</p>
            </div>
            <button
              onClick={() => onNavigate('facilities')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 flex items-center gap-1"
            >
              Manage <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {data.facility_summary.map((fac) => (
              <div
                key={fac.id}
                onClick={() => onNavigate('facilities')}
                className="skeuo-pill border border-slate-200/90 hover:border-teal-400 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 hover:-translate-y-0.5 group"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="skeuo-inset text-[11px] font-mono font-bold text-navy-900 px-2 py-0.5 rounded-md">
                      {fac.code}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-navy-900 truncate group-hover:text-teal-800 transition-colors">
                      {fac.name}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {fac.city} · ${fac.inventory_value_usd.toLocaleString()} usable stock
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {fac.critical_count > 0 && <StatusBadge value={`${fac.critical_count} Critical`} tone="rose" />}
                  {fac.high_count > 0 && <StatusBadge value={`${fac.high_count} High`} tone="amber" />}
                  {fac.critical_count === 0 && fac.high_count === 0 && <StatusBadge value="Safe" tone="teal" />}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tier 3: Action Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="skeuo-card p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Immediate Stockout Alerts</h3>
              <p className="text-[11px] text-slate-500">Lowest projected runway across network</p>
            </div>
            <button
              onClick={() => onNavigate('stockouts')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 flex items-center gap-1"
            >
              Prediction Center <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {data.top_stockout_alerts.map((item) => {
              const runwayPct = Math.min(100, Math.round((item.projected_days_until_stockout / 14) * 100));
              return (
                <div
                  key={`${item.facility_id}-${item.medicine_id}`}
                  onClick={() => onNavigate('stockouts')}
                  className="skeuo-inset rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-teal-300 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-xs sm:text-sm font-bold text-navy-900 truncate">{item.medicine_name}</p>
                      {item.incoming_stock > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-[10px] font-semibold text-teal-700 shrink-0 tabular-nums">
                          +{item.incoming_stock} in {item.earliest_incoming_eta_days}d
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5 tabular-nums">
                      {item.facility_name} · {item.current_usable_stock} {item.unit}s ({item.adc_effective}/day)
                    </p>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200/90 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          item.risk_level === 'Critical' ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${Math.max(8, runwayPct)}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusBadge value={item.risk_level} />
                    <p className="text-xs font-extrabold text-navy-900 mt-1 tabular-nums">
                      {item.projected_days_until_stockout}d left
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="skeuo-card p-5">
          <div className="flex items-center justify-between mb-3.5">
            <div>
              <h3 className="text-sm font-bold text-navy-900">Transfer Proposals Awaiting Approval</h3>
              <p className="text-[11px] text-slate-500">Donor-safe surplus rebalancing queue</p>
            </div>
            <button
              onClick={() => onNavigate('redistribution')}
              className="skeuo-btn-secondary px-3 py-1.5 rounded-xl text-xs font-semibold text-teal-700 flex items-center gap-1"
            >
              Review Proposals <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-2.5">
            {data.top_pending_proposals.length === 0 ? (
              <div className="skeuo-inset rounded-xl p-6 text-center text-xs text-slate-500">
                No pending transfer proposals right now.
              </div>
            ) : (
              data.top_pending_proposals.map((prop) => (
                <div
                  key={prop.id}
                  onClick={() => onNavigate('redistribution')}
                  className="skeuo-pill border border-slate-200/90 hover:border-teal-400 rounded-xl p-3 flex items-center justify-between gap-3 cursor-pointer transition-all duration-150 hover:-translate-y-0.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-navy-900 truncate">
                      {prop.medicine_name}{' '}
                      <span className="text-teal-700 font-semibold tabular-nums">
                        · {prop.quantity} {prop.unit}s
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {prop.donor_name} &rarr; {prop.receiver_name}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <StatusBadge value={prop.priority} />
                    {prop.estimated_wastage_saved_usd > 0 && (
                      <p className="text-[11px] font-semibold text-teal-700 mt-1 tabular-nums">
                        Saves ${prop.estimated_wastage_saved_usd.toFixed(0)} expiry
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
