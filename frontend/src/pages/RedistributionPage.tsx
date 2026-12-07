import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { Facility, Medicine, TransferProposal } from '../types';

export const RedistributionPage: React.FC<{ refreshKey: number; onMutated: () => void }> = ({
  refreshKey,
  onMutated,
}) => {
  const [proposals, setProposals] = useState<TransferProposal[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const [manualForm, setManualForm] = useState({
    medicine_id: 1,
    donor_facility_id: 2,
    receiver_facility_id: 1,
    quantity: 20,
    reason: 'Manual coordinator proposal to balance safety coverage',
  });
  const [manualErr, setManualErr] = useState<string | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [props, facs, meds] = await Promise.all([
        api.listProposals(statusFilter !== 'ALL' ? statusFilter : undefined),
        api.listFacilities(),
        api.listMedicines(),
      ]);
      setProposals(props);
      setFacilities(facs);
      setMedicines(meds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load redistribution proposals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, statusFilter]);

  const showToast = (text: string, tone: 'success' | 'error' = 'success') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 5000);
  };

  const handleRegenerate = async () => {
    try {
      setRegenerating(true);
      const res = await api.regenerateProposals();
      showToast(res.message, 'success');
      onMutated();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to regenerate proposals', 'error');
    } finally {
      setRegenerating(false);
    }
  };

  const handleApprove = async (p: TransferProposal) => {
    try {
      setBusyId(p.id);
      const res = await api.approveProposal(
        p.id,
        'Pharmacy Operations Lead (Demo)',
        `Approved transfer of ${p.quantity} ${p.unit}s from ${p.donor_code} to ${p.receiver_code}`
      );
      showToast(res.message, 'success');
      onMutated();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval blocked by safety validation', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (p: TransferProposal) => {
    try {
      setBusyId(p.id);
      const res = await api.rejectProposal(
        p.id,
        'Pharmacy Operations Lead (Demo)',
        'Declined by human reviewer'
      );
      showToast(res.message, 'success');
      onMutated();
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reject proposal', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualErr(null);
    if (manualForm.donor_facility_id === manualForm.receiver_facility_id) {
      setManualErr('Donor and Receiver facilities must be different.');
      return;
    }
    try {
      const res = await api.createManualProposal({
        ...manualForm,
        medicine_id: Number(manualForm.medicine_id),
        donor_facility_id: Number(manualForm.donor_facility_id),
        receiver_facility_id: Number(manualForm.receiver_facility_id),
        quantity: Number(manualForm.quantity),
      });
      setManualOpen(false);
      showToast(res.message, 'success');
      onMutated();
      await load();
    } catch (err) {
      setManualErr(err instanceof Error ? err.message : 'Transfer validation failed');
    }
  };

  const summary = useMemo(() => {
    const pending = proposals.filter((p) => p.status === 'PENDING');
    const approved = proposals.filter((p) => p.status === 'APPROVED');
    const unitsToMove = pending.reduce((acc, p) => acc + p.quantity, 0);
    const wastageSaved = pending.reduce((acc, p) => acc + p.estimated_wastage_saved_usd, 0);
    return {
      pendingCount: pending.length,
      approvedCount: approved.length,
      unitsToMove,
      wastageSaved,
    };
  }, [proposals]);

  if (loading && proposals.length === 0) return <LoadingPanel label="Analyzing safe surplus-to-shortage transfers..." />;
  if (error) return <ErrorPanel message={error} onRetry={load} />;

  return (
    <div className="space-y-5 animate-fade-in">
      {toast && (
        <div
          className={`skeuo-card px-4 py-3 text-xs font-semibold animate-fade-in ${
            toast.tone === 'success'
              ? 'border-teal-300 bg-gradient-to-b from-teal-50 to-white text-teal-900'
              : 'border-rose-300 bg-gradient-to-b from-rose-50 to-white text-rose-900'
          }`}
        >
          {toast.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-navy-900 tracking-tight">Smart Redistribution Center</h2>
          <p className="text-xs text-slate-500">
            Proposals strictly protect donor safety reserves and require explicit human approval before stock moves
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setManualErr(null);
              setManualOpen(true);
            }}
            className="skeuo-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5 text-teal-700" /> Propose Manual Transfer
          </button>
          <button
            onClick={handleRegenerate}
            disabled={regenerating}
            className="skeuo-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
            {regenerating ? 'Recalculating...' : 'Recalculate Proposals'}
          </button>
        </div>
      </div>

      {/* Redistribution Impact Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="skeuo-pill border border-amber-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-amber-800">Pending Sign-off</span>
          <span className="text-sm font-extrabold text-amber-800 tabular-nums">{summary.pendingCount}</span>
        </div>
        <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">Units to Rebalance</span>
          <span className="text-sm font-extrabold text-navy-900 tabular-nums">
            {summary.unitsToMove.toLocaleString()}
          </span>
        </div>
        <div className="skeuo-pill border border-teal-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-teal-800">Expiry Rescued</span>
          <span className="text-sm font-extrabold text-teal-700 tabular-nums">
            ${Math.round(summary.wastageSaved).toLocaleString()}
          </span>
        </div>
        <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">Approved Transfers</span>
          <span className="text-sm font-extrabold text-navy-900 tabular-nums">{summary.approvedCount}</span>
        </div>
      </div>

      {/* White Skeuomorphic Safety Reserve Invariant Plaque */}
      <div className="skeuo-card p-4 flex flex-wrap items-center justify-between gap-3 border-teal-300/80">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="skeuo-btn-primary p-2.5 rounded-xl shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <p className="text-xs leading-relaxed text-slate-700">
            <span className="font-bold text-navy-900">Safety Reserve Invariant Active:</span> No proposal can move stock
            that pushes a donor below its safety reserve. Approving a proposal re-validates live stock, deducts donor
            FEFO batches, and dispatches an in-transit shipment.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="skeuo-input px-3 py-1.5 rounded-xl text-xs font-semibold text-navy-900"
        >
          <option value="ALL">All Statuses</option>
          <option value="PENDING">Pending Approval</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {proposals.length === 0 ? (
        <EmptyPanel
          title="No transfer proposals in this filter"
          description="Click 'Recalculate Proposals' to match current facility shortages with safe surplus stock."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {proposals.map((p) => {
            const receiverBeforePct = Math.min(100, Math.round((p.receiver_days_before / 21) * 100));
            const receiverAfterPct = Math.min(100, Math.round((p.receiver_days_after / 21) * 100));
            return (
              <div key={p.id} className="skeuo-card p-5 flex flex-col justify-between gap-4 relative overflow-hidden">
                <div
                  className={`absolute top-0 inset-x-0 h-1 ${
                    p.status === 'APPROVED'
                      ? 'bg-teal-500'
                      : p.status === 'REJECTED'
                        ? 'bg-slate-300'
                        : p.priority === 'CRITICAL'
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                  }`}
                />
                <div className="space-y-3 pt-0.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="skeuo-inset px-2 py-0.5 rounded-md text-[11px] font-mono font-bold text-slate-600">
                          PROP-#{p.id}
                        </span>
                        <StatusBadge value={p.priority} />
                        <StatusBadge value={p.status} />
                      </div>
                      <h3 className="text-base font-bold text-navy-900 mt-2">
                        {p.medicine_name}{' '}
                        <span className="text-teal-700 tabular-nums">
                          — {p.quantity.toLocaleString()} {p.unit}s
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Source Batch: <span className="font-mono font-semibold text-navy-900">{p.source_batch_number}</span>{' '}
                        · Transit: {p.transport_lead_time_days} day(s)
                      </p>
                    </div>
                    {p.estimated_wastage_saved_usd > 0 && (
                      <div className="skeuo-inset border-teal-200 rounded-xl px-3 py-1.5 text-right shrink-0">
                        <span className="text-[10px] font-bold uppercase text-teal-700 block">Wastage Rescued</span>
                        <span className="text-sm font-extrabold text-teal-800 tabular-nums">
                          ${p.estimated_wastage_saved_usd.toLocaleString()}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Donor -> Receiver Visual Transfer Ticket */}
                  <div className="skeuo-inset rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-7 items-center gap-2.5">
                    <div className="sm:col-span-3 skeuo-pill border border-slate-200 rounded-xl p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-slate-400">Donor (Surplus)</span>
                        <span className="text-[10px] font-mono font-bold text-slate-500">{p.donor_code}</span>
                      </div>
                      <p className="text-xs font-bold text-navy-900 mt-0.5 truncate">{p.donor_name}</p>
                      <p className="text-[11px] text-teal-700 font-semibold mt-1 tabular-nums">
                        {p.donor_days_before}d &rarr; {p.donor_days_after}d
                      </p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div className="h-full rounded-full bg-teal-500" style={{ width: '75%' }} />
                      </div>
                    </div>
                    <div className="sm:col-span-1 flex justify-center">
                      <div className="skeuo-btn-primary p-2 rounded-full">
                        <ArrowRight className="w-4 h-4 text-white" />
                      </div>
                    </div>
                    <div className="sm:col-span-3 skeuo-pill border border-slate-200 rounded-xl p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-slate-400">Receiver (Need)</span>
                        <span className="text-[10px] font-mono font-bold text-slate-500">{p.receiver_code}</span>
                      </div>
                      <p className="text-xs font-bold text-navy-900 mt-0.5 truncate">{p.receiver_name}</p>
                      <p className="text-[11px] font-semibold mt-1 tabular-nums">
                        <span className="text-rose-600">{p.receiver_days_before}d</span> &rarr;{' '}
                        <span className="text-teal-700 font-bold">{p.receiver_days_after}d</span>
                      </p>
                      <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden relative">
                        <div
                          className="h-full rounded-full bg-teal-500 transition-all duration-300"
                          style={{ width: `${Math.max(10, receiverAfterPct)}%` }}
                        />
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-rose-500"
                          style={{ width: `${Math.max(6, receiverBeforePct)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed">{p.recommendation_reason}</p>
                  <p className="skeuo-inset rounded-lg px-3 py-2 text-[11px] font-mono text-slate-600">
                    {p.calculation_evidence}
                  </p>
                </div>

                {p.status === 'PENDING' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200/80">
                    <span className="text-[11px] text-amber-700 font-semibold flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5" /> Pending human sign-off
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        disabled={busyId === p.id}
                        onClick={() => handleReject(p)}
                        className="skeuo-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5 text-rose-600" /> Reject
                      </button>
                      <button
                        disabled={busyId === p.id}
                        onClick={() => handleApprove(p)}
                        className="skeuo-btn-primary inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {busyId === p.id ? 'Processing...' : 'Approve Transfer'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-center justify-between gap-2">
                    <span>Reviewed by: {p.reviewed_by || 'System'}</span>
                    <span className="truncate">{p.review_note}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Manual Proposal Modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Propose Manual Redistribution Transfer"
        subtitle="Validated against donor live safety reserve constraints"
      >
        <form onSubmit={handleManualSubmit} className="space-y-3">
          {manualErr && (
            <p className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200">{manualErr}</p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine</label>
            <select
              value={manualForm.medicine_id}
              onChange={(e) => setManualForm({ ...manualForm, medicine_id: Number(e.target.value) })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            >
              {medicines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.unit}s)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Donor Facility</label>
              <select
                value={manualForm.donor_facility_id}
                onChange={(e) => setManualForm({ ...manualForm, donor_facility_id: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Receiver Facility</label>
              <select
                value={manualForm.receiver_facility_id}
                onChange={(e) => setManualForm({ ...manualForm, receiver_facility_id: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              >
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.code} — {f.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity</label>
            <input
              type="number"
              min={1}
              required
              value={manualForm.quantity}
              onChange={(e) => setManualForm({ ...manualForm, quantity: Number(e.target.value) })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Operational Rationale</label>
            <textarea
              rows={2}
              required
              value={manualForm.reason}
              onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button type="submit" className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
              Create Proposal
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
