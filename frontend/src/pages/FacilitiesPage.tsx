import React, { useEffect, useMemo, useState } from 'react';
import { Building2, MapPin, Plus, Search, Shield, Users, X } from 'lucide-react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import { ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { Facility, StockoutPrediction } from '../types';

export const FacilitiesPage: React.FC<{ refreshKey: number; onMutated: () => void }> = ({
  refreshKey,
  onMutated,
}) => {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detailPreds, setDetailPreds] = useState<StockoutPrediction[]>([]);
  const [matrixSearch, setMatrixSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    facility_type: 'Community Hospital',
    city: '',
    region: 'Metro Corridor',
    bed_capacity: 150,
    latitude: 41.88,
    longitude: -87.63,
    safety_reserve_days_default: 7,
    contact_email: '',
  });

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const list = await api.listFacilities();
      setFacilities(list);
      if (list.length > 0) {
        const target = selectedId && list.some((f) => f.id === selectedId) ? selectedId : list[0].id;
        setSelectedId(target);
        const detail = await api.getFacilityDetail(target);
        setDetailPreds(detail.predictions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load facilities');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const handleSelectFacility = async (id: number) => {
    setSelectedId(id);
    try {
      const detail = await api.getFacilityDetail(id);
      setDetailPreds(detail.predictions);
    } catch {
      // ignore transient
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    try {
      await api.createFacility({
        ...form,
        bed_capacity: Number(form.bed_capacity),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        safety_reserve_days_default: Number(form.safety_reserve_days_default),
      });
      setModalOpen(false);
      setForm({
        code: '',
        name: '',
        facility_type: 'Community Hospital',
        city: '',
        region: 'Metro Corridor',
        bed_capacity: 150,
        latitude: 41.88,
        longitude: -87.63,
        safety_reserve_days_default: 7,
        contact_email: '',
      });
      onMutated();
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create facility');
    } finally {
      setSubmitting(false);
    }
  };

  const networkTotals = useMemo(() => {
    const beds = facilities.reduce((acc, f) => acc + f.bed_capacity, 0);
    const value = facilities.reduce((acc, f) => acc + (f.inventory_value_usd ?? 0), 0);
    const avgHealth =
      facilities.length > 0
        ? Math.round(facilities.reduce((acc, f) => acc + (f.health_score ?? 90), 0) / facilities.length)
        : 0;
    return { beds, value, avgHealth };
  }, [facilities]);

  const filteredPreds = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) return detailPreds;
    return detailPreds.filter(
      (p) => p.medicine_name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
  }, [detailPreds, matrixSearch]);

  if (loading) return <LoadingPanel label="Loading hospital network directory..." />;
  if (error) return <ErrorPanel message={error} onRetry={load} />;

  const selectedFacility = facilities.find((f) => f.id === selectedId) || null;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-navy-900 tracking-tight">Hospital &amp; Healthcare Facilities Network</h2>
          <p className="text-xs text-slate-500">
            Simulated regional facilities, safety reserve policies, and live supply health scores
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="skeuo-btn-navy inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold"
        >
          <Plus className="w-4 h-4 text-teal-300" /> Add Simulated Facility
        </button>
      </div>

      {/* Network Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">Active Facilities</span>
          <span className="text-sm font-extrabold text-navy-900 tabular-nums">{facilities.length}</span>
        </div>
        <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">Total Beds</span>
          <span className="text-sm font-extrabold text-navy-900 tabular-nums">
            {networkTotals.beds.toLocaleString()}
          </span>
        </div>
        <div className="skeuo-pill border border-teal-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-teal-800">Avg Health Score</span>
          <span className="text-sm font-extrabold text-teal-700 tabular-nums">{networkTotals.avgHealth}%</span>
        </div>
        <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-500">Network Stock</span>
          <span className="text-sm font-extrabold text-navy-900 tabular-nums">
            ${Math.round(networkTotals.value).toLocaleString()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {facilities.map((fac) => {
          const isSelected = fac.id === selectedId;
          const score = fac.health_score ?? 90;
          return (
            <div
              key={fac.id}
              onClick={() => handleSelectFacility(fac.id)}
              className={`skeuo-card-interactive p-5 cursor-pointer relative overflow-hidden ${
                isSelected ? 'border-teal-500 ring-2 ring-teal-500/20' : ''
              }`}
            >
              {isSelected && (
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-teal-400 to-teal-600" />
              )}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="skeuo-inset text-[11px] font-mono font-bold tracking-wider text-teal-800 px-2.5 py-0.5 rounded-md">
                    {fac.code}
                  </span>
                  <h3 className="text-sm font-bold text-navy-900 mt-2">{fac.name}</h3>
                  <p className="text-xs text-slate-500">{fac.facility_type}</p>
                </div>
                <div className="skeuo-inset rounded-xl px-3 py-1.5 text-center shrink-0">
                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Health</span>
                  <p className="text-base font-extrabold text-navy-900 tabular-nums">{score}%</p>
                </div>
              </div>

              {/* Recessed Health Gauge Bar */}
              <div className="mt-3 skeuo-inset h-2 rounded-full overflow-hidden p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    score >= 80 ? 'bg-teal-500' : score >= 60 ? 'bg-amber-500' : 'bg-rose-500'
                  }`}
                  style={{ width: `${score}%` }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-slate-200/70 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Location</span>
                  <span className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5 truncate">
                    <MapPin className="w-3 h-3 text-teal-600 shrink-0" /> {fac.city}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Capacity</span>
                  <span className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                    <Users className="w-3 h-3 text-teal-600 shrink-0" /> {fac.bed_capacity} beds
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Reserve</span>
                  <span className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                    <Shield className="w-3 h-3 text-teal-600 shrink-0" /> {fac.safety_reserve_days_default} days
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between mt-3 pt-3 border-t border-slate-200/70 text-xs">
                <span className="font-bold text-navy-900 tabular-nums">
                  ${(fac.inventory_value_usd ?? 0).toLocaleString()} stock
                </span>
                <div className="flex items-center gap-1.5">
                  {(fac.critical_alerts ?? 0) > 0 && <StatusBadge value={`${fac.critical_alerts} Crit`} tone="rose" />}
                  {(fac.high_alerts ?? 0) > 0 && <StatusBadge value={`${fac.high_alerts} High`} tone="amber" />}
                  {(fac.critical_alerts ?? 0) === 0 && (fac.high_alerts ?? 0) === 0 && (
                    <StatusBadge value="Safe" tone="teal" />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {selectedFacility && (
        <div className="skeuo-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="skeuo-btn-navy p-2.5 rounded-xl">
                <Building2 className="w-4 h-4 text-teal-300" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-navy-900">
                  {selectedFacility.name} — Medicine Coverage Matrix
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedFacility.contact_email} · Coordinates ({selectedFacility.latitude.toFixed(2)},{' '}
                  {selectedFacility.longitude.toFixed(2)})
                </p>
              </div>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Filter medicine or category..."
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                className="skeuo-input w-full pl-8 pr-7 py-1.5 rounded-xl text-xs"
              />
              {matrixSearch && (
                <button
                  onClick={() => setMatrixSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-navy-900"
                  aria-label="Clear filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredPreds.length === 0 ? (
            <div className="skeuo-inset rounded-xl py-8 text-center text-xs text-slate-500">
              No medicine batches or consumption history match your filter for this facility.
            </div>
          ) : (
            <div className="skeuo-inset rounded-xl overflow-hidden">
              <div className="overflow-x-auto bg-white/85 max-h-[460px]">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-3 px-4">Medicine</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Usable Stock</th>
                      <th className="py-3 px-4 text-right">Incoming</th>
                      <th className="py-3 px-4 text-right">Daily Usage</th>
                      <th className="py-3 px-4 text-right">Projected Days</th>
                      <th className="py-3 px-4">Risk</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 text-xs">
                    {filteredPreds.map((p) => (
                      <tr key={p.medicine_id} className="hover:bg-teal-50/40 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-navy-900">{p.medicine_name}</td>
                        <td className="py-2.5 px-4 text-slate-600">{p.category}</td>
                        <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                          {p.current_usable_stock.toLocaleString()} {p.unit}s
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-teal-700 font-semibold">
                          {p.incoming_stock > 0 ? `+${p.incoming_stock} (${p.earliest_incoming_eta_days}d)` : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums">{p.adc_effective}/d</td>
                        <td className="py-2.5 px-4 text-right font-bold tabular-nums text-navy-900">
                          {p.projected_days_until_stockout}d
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusBadge value={p.risk_level} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Simulated Facility"
        subtitle="Creates a new simulated hospital in the supply intelligence network"
      >
        <form onSubmit={handleCreate} className="space-y-3">
          {formError && (
            <p className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200">{formError}</p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Facility Code</label>
              <input
                required
                placeholder="FAC-NEW"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Facility Type</label>
              <input
                required
                value={form.facility_type}
                onChange={(e) => setForm({ ...form, facility_type: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Facility Name</label>
            <input
              required
              placeholder="Westside General Medical Center"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
              <input
                required
                placeholder="Evanston"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Region</label>
              <input
                required
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bed Capacity</label>
              <input
                type="number"
                min={10}
                required
                value={form.bed_capacity}
                onChange={(e) => setForm({ ...form, bed_capacity: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Safety Reserve (Days)</label>
              <input
                type="number"
                min={1}
                max={60}
                required
                value={form.safety_reserve_days_default}
                onChange={(e) => setForm({ ...form, safety_reserve_days_default: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Demo Contact Email</label>
            <input
              type="email"
              required
              placeholder="pharmacy@facility.demo"
              value={form.contact_email}
              onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Create Facility'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
