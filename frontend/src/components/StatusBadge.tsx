import React from 'react';

export type BadgeTone = 'rose' | 'amber' | 'sky' | 'teal' | 'slate';

const TONE_STYLES: Record<BadgeTone, { pill: string; dot: string }> = {
  rose: {
    pill: 'bg-gradient-to-b from-rose-50 to-rose-100/85 text-rose-800 border-rose-300/80',
    dot: 'bg-rose-600 shadow-[0_0_6px_rgba(225,29,72,0.55)]',
  },
  amber: {
    pill: 'bg-gradient-to-b from-amber-50 to-amber-100/85 text-amber-800 border-amber-300/80',
    dot: 'bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.5)]',
  },
  sky: {
    pill: 'bg-gradient-to-b from-sky-50 to-sky-100/85 text-sky-800 border-sky-300/80',
    dot: 'bg-sky-500',
  },
  teal: {
    pill: 'bg-gradient-to-b from-emerald-50 to-teal-100/75 text-teal-800 border-teal-300/80',
    dot: 'bg-teal-500 shadow-[0_0_5px_rgba(20,184,166,0.5)]',
  },
  slate: {
    pill: 'bg-gradient-to-b from-slate-100 to-slate-200/70 text-slate-600 border-slate-300',
    dot: 'bg-slate-400',
  },
};

function resolveTone(value: string): BadgeTone {
  const v = value.toLowerCase();
  if (
    v.includes('critical') ||
    v.includes('crit') ||
    v.includes('expired') ||
    v.includes('urgent') ||
    v.includes('quarantined')
  ) {
    return 'rose';
  }
  if (v.includes('high') || v.includes('warning') || v.includes('pending')) {
    return 'amber';
  }
  if (v.includes('moderate') || v.includes('watch') || v.includes('standard')) {
    return 'sky';
  }
  if (
    v.includes('safe') ||
    v.includes('healthy') ||
    v.includes('optimal') ||
    v.includes('active') ||
    v.includes('approved') ||
    v.includes('received') ||
    v.includes('in_transit') ||
    v.includes('in transit')
  ) {
    return 'teal';
  }
  return 'slate';
}

export const StatusBadge: React.FC<{ value: string; tone?: BadgeTone; className?: string }> = ({
  value,
  tone,
  className = '',
}) => {
  const resolved = tone ?? resolveTone(value);
  const style = TONE_STYLES[resolved];
  const isPulsing =
    resolved === 'rose' &&
    (value.toLowerCase().includes('critical') || value.toLowerCase().includes('urgent'));

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_1px_2px_rgba(15,23,42,0.05)] transition-colors ${style.pill} ${className}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot} ${isPulsing ? 'animate-pulse' : ''}`}
      />
      {value.replace(/_/g, ' ')}
    </span>
  );
};
