import React, { useEffect, useState } from 'react';
import { BrainCircuit, CheckCircle2, Send, ShieldAlert, Sliders, Sparkles } from 'lucide-react';
import { api } from '../api';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { AICommandBriefing } from '../types';

const PRESET_QUERIES = [
  'Which hospitals face critical shortages and why?',
  'Which expiring batches risk wastage under FEFO?',
  'Summarize safe redistribution transfers awaiting approval',
  'What is our urgent procurement spend and supplier priority?',
];

const SURGE_PRESETS = [
  { label: 'Baseline', value: 0 },
  { label: '+15% Flu', value: 15 },
  { label: '+30% Surge', value: 30 },
  { label: '+50% Crisis', value: 50 },
];

export const AICommandPage: React.FC<{ refreshKey: number }> = ({ refreshKey }) => {
  const [briefing, setBriefing] = useState<AICommandBriefing | null>(null);
  const [query, setQuery] = useState('');
  const [surgePct, setSurgePct] = useState(0);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = async (q: string, surge: number, initial = false) => {
    try {
      if (initial) setLoading(true);
      else setAnalyzing(true);
      setError(null);
      const res = await api.analyzeAICommand({ query: q, demand_surge_pct: surge });
      setBriefing(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run AI command analysis');
    } finally {
      setLoading(false);
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    runAnalysis(query, surgePct, true);
  }, [refreshKey]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runAnalysis(query, surgePct, false);
  };

  if (loading && !briefing) return <LoadingPanel label="Initializing Central Decision Command Engine..." />;
  if (error || !briefing)
    return <ErrorPanel message={error || 'Unavailable'} onRetry={() => runAnalysis(query, surgePct, true)} />;

  const healthColor =
    briefing.network_health_score >= 80
      ? 'text-teal-700'
      : briefing.network_health_score >= 60
        ? 'text-amber-600'
        : 'text-rose-600';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* White Skeuomorphic Command Console */}
      <div className="skeuo-card p-6 relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-teal-400 via-teal-600 to-navy-800" />
        <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
          <div className="space-y-2 max-w-3xl">
            <div className="skeuo-pill inline-flex items-center gap-2 px-3 py-1 rounded-full border border-teal-300 text-teal-800 text-[11px] font-bold">
              <BrainCircuit className="w-3.5 h-3.5 text-teal-600" />
              {briefing.methodology_disclosure.engine_type}
            </div>
            <h2 className="text-xl font-bold tracking-tight text-navy-900">AI Decision Command Center</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {briefing.methodology_disclosure.ml_disclaimer}{' '}
              <span className="text-teal-700 font-semibold">{briefing.methodology_disclosure.clinical_disclaimer}</span>
            </p>
          </div>
          <div className="skeuo-inset rounded-2xl px-6 py-3 text-center shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Network Health</span>
            <div className="flex items-baseline justify-center gap-0.5 mt-0.5">
              <span className={`text-3xl font-extrabold tabular-nums ${healthColor}`}>
                {briefing.network_health_score}
              </span>
              <span className="text-xs text-slate-500 font-semibold">/100</span>
            </div>
          </div>
        </div>

        {/* Interactive Query Bay + What-If Surge Simulator Dial */}
        <div className="mt-5 pt-5 border-t border-slate-200/80 grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSubmit} className="lg:col-span-2 space-y-3">
            <label className="block text-xs font-bold text-navy-900">
              Ask the Live Decision Engine (Queries Real SQLite Inventory &amp; Demand Math)
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2.5">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g., Explain Metro General shortages, expiring batches, or transfer proposals..."
                className="skeuo-input flex-1 px-4 py-2.5 rounded-xl text-xs text-navy-900 placeholder-slate-400"
              />
              <button
                type="submit"
                disabled={analyzing}
                className="skeuo-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> {analyzing ? 'Analyzing...' : 'Analyze'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESET_QUERIES.map((pq) => (
                <button
                  key={pq}
                  type="button"
                  onClick={() => {
                    setQuery(pq);
                    runAnalysis(pq, surgePct, false);
                  }}
                  className={`text-[11px] font-medium px-3 py-1.5 rounded-xl transition-all ${
                    query === pq
                      ? 'skeuo-card border-teal-400 text-teal-800 font-semibold'
                      : 'skeuo-btn-secondary text-slate-700'
                  }`}
                >
                  {pq}
                </button>
              ))}
            </div>
          </form>

          <div className="skeuo-inset rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-navy-900 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-teal-700" /> What-If Demand Surge
              </span>
              <span className="skeuo-pill border border-slate-300 px-2.5 py-0.5 rounded-lg text-xs font-extrabold text-teal-800 tabular-nums">
                {surgePct >= 0 ? `+${surgePct}%` : `${surgePct}%`}
              </span>
            </div>
            <input
              type="range"
              min={-20}
              max={60}
              step={5}
              value={surgePct}
              onChange={(e) => {
                const val = Number(e.target.value);
                setSurgePct(val);
                runAnalysis(query, val, false);
              }}
              className="w-full accent-teal-600 cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5">
              {SURGE_PRESETS.map((sp) => (
                <button
                  key={sp.value}
                  type="button"
                  onClick={() => {
                    setSurgePct(sp.value);
                    runAnalysis(query, sp.value, false);
                  }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
                    surgePct === sp.value
                      ? 'bg-teal-600 text-white shadow-xs'
                      : 'bg-white/80 text-slate-600 border border-slate-200 hover:border-teal-300'
                  }`}
                >
                  {sp.label}
                </button>
              ))}
            </div>
            <div className="pt-1 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-600">
              <span>
                Crit + High:{' '}
                <strong className="text-navy-900 tabular-nums">
                  {briefing.surge_delta.simulated_critical_and_high}
                </strong>
              </span>
              {briefing.surge_delta.additional_at_risk !== 0 ? (
                <span className="font-bold text-amber-700 tabular-nums">
                  {briefing.surge_delta.additional_at_risk > 0 ? '+' : ''}
                  {briefing.surge_delta.additional_at_risk} vs baseline ({briefing.surge_delta.baseline_critical_and_high})
                </span>
              ) : (
                <span className="text-slate-400">Baseline ({briefing.surge_delta.baseline_critical_and_high})</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Executive Synthesis Box */}
      <div className="skeuo-card border-teal-300/80 p-5">
        <div className="flex items-start gap-3.5">
          <div className="skeuo-btn-primary p-2.5 rounded-xl shrink-0">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-navy-900">Live Engine Synthesis &amp; Query Response</h3>
              {analyzing && (
                <span className="text-[11px] font-semibold text-teal-700 animate-pulse">Recalculating...</span>
              )}
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">{briefing.executive_summary}</p>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-500">
              <span>
                Affected Facilities:{' '}
                <strong className="text-navy-900">{briefing.affected_facilities.join(', ') || 'None'}</strong>
              </span>
              <span>·</span>
              <span>
                Pending Transfers:{' '}
                <strong className="text-navy-900 tabular-nums">{briefing.pending_redistribution_count}</strong>
              </span>
              <span>·</span>
              <span>
                Urgent Procurement:{' '}
                <strong className="text-navy-900 tabular-nums">
                  ${briefing.urgent_procurement_spend_usd.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Decision Evidence Cards */}
      <div>
        <h3 className="text-sm font-bold text-navy-900 mb-3 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-600" />
          Priority Decision Cards (Calculations &amp; Evidence)
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {briefing.decision_cards.map((card) => {
            const isCrit = card.severity.toLowerCase().includes('crit');
            return (
              <div key={card.id} className="skeuo-card p-5 space-y-3 relative overflow-hidden">
                <div
                  className={`absolute top-0 inset-x-0 h-1 ${
                    isCrit ? 'bg-rose-500' : 'bg-amber-500'
                  }`}
                />
                <div className="flex items-start justify-between gap-2 pt-0.5">
                  <div>
                    <span className="skeuo-inset px-2 py-0.5 rounded text-[10px] font-mono font-bold text-slate-500">
                      {card.id}
                    </span>
                    <h4 className="text-sm font-bold text-navy-900 mt-1.5">{card.title}</h4>
                  </div>
                  <StatusBadge value={card.severity} />
                </div>

                <div className="skeuo-inset rounded-xl p-3">
                  <p className="text-[10px] font-bold text-slate-500 uppercase mb-1">Why Predicted</p>
                  <p className="text-xs text-slate-700 leading-relaxed">{card.why_predicted}</p>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                  <div className="skeuo-pill border border-slate-200 rounded-xl p-2">
                    <span className="text-slate-400 block text-[10px]">Usable</span>
                    <span className="font-bold text-navy-900 tabular-nums">{card.evidence.usable_stock}</span>
                  </div>
                  <div className="skeuo-pill border border-slate-200 rounded-xl p-2">
                    <span className="text-slate-400 block text-[10px]">Incoming</span>
                    <span className="font-bold text-teal-700 tabular-nums">+{card.evidence.incoming_stock}</span>
                  </div>
                  <div className="skeuo-pill border border-slate-200 rounded-xl p-2">
                    <span className="text-slate-400 block text-[10px]">Daily Use</span>
                    <span className="font-bold text-navy-900 tabular-nums">{card.evidence.adc_effective}/d</span>
                  </div>
                  <div className="skeuo-pill border border-slate-200 rounded-xl p-2">
                    <span className="text-slate-400 block text-[10px]">Runway</span>
                    <span className="font-extrabold text-rose-700 tabular-nums">{card.evidence.projected_days}d</span>
                  </div>
                </div>

                <div className="space-y-1.5 pt-1">
                  <p className="text-[10px] font-bold text-slate-500 uppercase">Recommended Actions (Advisory)</p>
                  {card.recommended_actions.map((act, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs text-navy-900">
                      <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 mt-0.5 shrink-0" />
                      <span>{act}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
