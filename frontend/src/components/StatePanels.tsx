import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';

export const LoadingPanel: React.FC<{ label?: string }> = ({ label = 'Loading live supply intelligence...' }) => (
  <div className="skeuo-card p-10 flex flex-col items-center justify-center text-slate-500 animate-fade-in">
    <div className="skeuo-inset p-3.5 rounded-2xl mb-3">
      <RefreshCw className="w-6 h-6 text-teal-600 animate-spin" />
    </div>
    <p className="text-sm font-bold text-navy-900">{label}</p>
    <p className="text-xs text-slate-400 mt-1">Computing live metrics directly from SQLite database</p>
    <div className="w-full max-w-md mt-6 space-y-2.5">
      <div className="h-2.5 rounded-full bg-slate-200/70 animate-pulse" />
      <div className="h-2.5 rounded-full bg-slate-200/50 w-4/5 mx-auto animate-pulse" />
    </div>
  </div>
);

export const ErrorPanel: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="skeuo-card border-rose-200 bg-gradient-to-b from-rose-50/80 to-white p-6 flex flex-wrap items-center justify-between gap-4 animate-fade-in">
    <div className="flex items-start gap-3">
      <div className="skeuo-inset p-2.5 rounded-xl text-rose-600 shrink-0">
        <AlertCircle className="w-5 h-5" />
      </div>
      <div>
        <h4 className="text-sm font-bold text-rose-950">Unable to load module data</h4>
        <p className="text-xs text-rose-700 mt-1">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button onClick={onRetry} className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold text-rose-700">
        Retry Connection
      </button>
    )}
  </div>
);

export const EmptyPanel: React.FC<{ title: string; description: string }> = ({ title, description }) => (
  <div className="skeuo-inset rounded-2xl p-10 text-center animate-fade-in">
    <div className="skeuo-card w-12 h-12 mx-auto mb-3 flex items-center justify-center text-slate-400">
      <Inbox className="w-6 h-6" />
    </div>
    <p className="text-sm font-bold text-navy-900">{title}</p>
    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
  </div>
);
