import React from 'react';
import { ArrowUpRight, LucideIcon } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  tone?: 'navy' | 'teal' | 'rose' | 'amber' | 'emerald';
  badge?: string;
  progress?: number;
  onClick?: () => void;
}

const TONE_ICON_STYLES: Record<NonNullable<KpiCardProps['tone']>, string> = {
  navy: 'text-navy-900 bg-slate-100/80 border-slate-200/80',
  teal: 'text-teal-700 bg-teal-50/80 border-teal-200/70',
  rose: 'text-rose-600 bg-rose-50/80 border-rose-200/70',
  amber: 'text-amber-600 bg-amber-50/80 border-amber-200/70',
  emerald: 'text-emerald-600 bg-emerald-50/80 border-emerald-200/70',
};

const TONE_ACCENT_BAR: Record<NonNullable<KpiCardProps['tone']>, string> = {
  navy: 'from-navy-700 to-navy-900',
  teal: 'from-teal-400 to-teal-600',
  rose: 'from-rose-400 to-rose-600',
  amber: 'from-amber-400 to-amber-500',
  emerald: 'from-emerald-400 to-teal-600',
};

const TONE_PROGRESS: Record<NonNullable<KpiCardProps['tone']>, string> = {
  navy: 'bg-navy-800',
  teal: 'bg-teal-500',
  rose: 'bg-rose-500',
  amber: 'bg-amber-500',
  emerald: 'bg-emerald-500',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  sublabel,
  icon: Icon,
  tone = 'teal',
  badge,
  progress,
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={`relative overflow-hidden p-5 flex flex-col justify-between ${
        onClick ? 'skeuo-card-interactive cursor-pointer group' : 'skeuo-card'
      }`}
    >
      {/* Top tactile accent rib */}
      <div className={`absolute top-0 inset-x-0 h-1 bg-gradient-to-r ${TONE_ACCENT_BAR[tone]} opacity-90`} />

      <div className="flex items-start justify-between gap-3 pt-0.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">{label}</p>
            {badge && (
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200/80 shrink-0">
                {badge}
              </span>
            )}
          </div>
          <p className="text-2xl font-extrabold text-navy-900 mt-1.5 tabular-nums tracking-tight leading-tight">
            {value}
          </p>
        </div>
        <div className={`p-2.5 rounded-xl border shrink-0 shadow-xs transition-transform duration-200 group-hover:scale-105 ${TONE_ICON_STYLES[tone]}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>

      {progress !== undefined && (
        <div className="mt-3 skeuo-inset h-1.5 rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${TONE_PROGRESS[tone]}`}
            style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
          />
        </div>
      )}

      {sublabel && (
        <div className="mt-2.5 pt-2.5 border-t border-slate-200/60 flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate">{sublabel}</span>
          {onClick && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-teal-700 opacity-75 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0">
              View <ArrowUpRight className="w-3.5 h-3.5" />
            </span>
          )}
        </div>
      )}
    </div>
  );
};
