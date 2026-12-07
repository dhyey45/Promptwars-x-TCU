import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { api } from '../api';
import { Modal } from '../components/Modal';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '../components/StatePanels';
import { StatusBadge } from '../components/StatusBadge';
import type { Facility, IncomingShipment, InventoryBatch, Medicine } from '../types';

type SortField = 'days_to_expiry' | 'quantity' | 'total_value_usd' | 'batch_number';

export const InventoryPage: React.FC<{ refreshKey: number; onMutated: () => void }> = ({
  refreshKey,
  onMutated,
}) => {
  const [batches, setBatches] = useState<InventoryBatch[]>([]);
  const [shipments, setShipments] = useState<IncomingShipment[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'batches' | 'shipments'>('batches');

  const [search, setSearch] = useState('');
  const [facilityFilter, setFacilityFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortField, setSortField] = useState<SortField>('days_to_expiry');
  const [sortAsc, setSortAsc] = useState(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Add / Edit Batch modal
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<InventoryBatch | null>(null);
  const [batchForm, setBatchForm] = useState({
    facility_id: 1,
    medicine_id: 1,
    batch_number: '',
    quantity: 100,
    expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    status: 'ACTIVE',
    notes: '',
  });
  const [formErr, setFormErr] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<InventoryBatch | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Log Consumption Modal
  const [consumptionOpen, setConsumptionOpen] = useState(false);
  const [consForm, setConsForm] = useState({
    facility_id: 1,
    medicine_id: 1,
    record_date: new Date().toISOString().slice(0, 10),
    units_consumed: 20,
  });

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [facs, meds, inv, ships] = await Promise.all([
        api.listFacilities(),
        api.listMedicines(),
        api.listInventory({
          facility_id: facilityFilter !== 'ALL' ? Number(facilityFilter) : undefined,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
          search: search || undefined,
        }),
        api.listShipments(),
      ]);
      setFacilities(facs);
      setMedicines(meds);
      setBatches(inv);
      setShipments(ships);
      if (facs.length && meds.length && !editingBatch) {
        setBatchForm((f) => ({
          ...f,
          facility_id: f.facility_id || facs[0].id,
          medicine_id: f.medicine_id || meds[0].id,
        }));
        setConsForm((f) => ({
          ...f,
          facility_id: f.facility_id || facs[0].id,
          medicine_id: f.medicine_id || meds[0].id,
        }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey, facilityFilter, statusFilter]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((prev) => !prev);
    } else {
      setSortField(field);
      setSortAsc(field === 'days_to_expiry' || field === 'batch_number');
    }
  };

  const openCreateModal = () => {
    setEditingBatch(null);
    setFormErr(null);
    setBatchForm({
      facility_id: facilities[0]?.id || 1,
      medicine_id: medicines[0]?.id || 1,
      batch_number: `BT-SIM-${Math.floor(1000 + Math.random() * 9000)}`,
      quantity: 120,
      expiry_date: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
      status: 'ACTIVE',
      notes: 'Manual inventory entry',
    });
    setBatchModalOpen(true);
  };

  const openEditModal = (b: InventoryBatch) => {
    setEditingBatch(b);
    setFormErr(null);
    setBatchForm({
      facility_id: b.facility_id,
      medicine_id: b.medicine_id,
      batch_number: b.batch_number,
      quantity: b.quantity,
      expiry_date: b.expiry_date,
      status: b.status,
      notes: b.notes || '',
    });
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    try {
      if (editingBatch) {
        await api.updateBatch(editingBatch.id, {
          quantity: Number(batchForm.quantity),
          expiry_date: batchForm.expiry_date,
          status: batchForm.status,
          notes: batchForm.notes,
        });
        showToast(`Updated batch ${editingBatch.batch_number}`);
      } else {
        await api.createBatch({
          facility_id: Number(batchForm.facility_id),
          medicine_id: Number(batchForm.medicine_id),
          batch_number: batchForm.batch_number,
          quantity: Number(batchForm.quantity),
          expiry_date: batchForm.expiry_date,
          status: batchForm.status,
          notes: batchForm.notes,
        });
        showToast(`Added batch ${batchForm.batch_number}`);
      }
      setBatchModalOpen(false);
      onMutated();
      await load();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to save batch');
    }
  };

  const confirmDeleteBatch = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await api.deleteBatch(deleteTarget.id);
      showToast(`Deleted batch ${deleteTarget.batch_number}`);
      setDeleteTarget(null);
      onMutated();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete batch');
    } finally {
      setDeleting(false);
    }
  };

  const handleReceiveShipment = async (s: IncomingShipment) => {
    try {
      const res = await api.receiveShipment(s.id);
      showToast(res.message);
      onMutated();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to receive shipment');
    }
  };

  const handleLogConsumption = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.logConsumption({
        facility_id: Number(consForm.facility_id),
        medicine_id: Number(consForm.medicine_id),
        record_date: consForm.record_date,
        units_consumed: Number(consForm.units_consumed),
      });
      setConsumptionOpen(false);
      showToast(res.message);
      onMutated();
      await load();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to log consumption');
    }
  };

  const filteredBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = batches.filter((b) => {
      if (!q) return true;
      return (
        b.batch_number.toLowerCase().includes(q) ||
        b.medicine_name.toLowerCase().includes(q) ||
        b.medicine_sku.toLowerCase().includes(q) ||
        b.facility_name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      if (sortField === 'batch_number') return a.batch_number.localeCompare(b.batch_number) * dir;
      return (a[sortField] - b[sortField]) * dir;
    });
  }, [batches, search, sortField, sortAsc]);

  const ledgerStats = useMemo(() => {
    const totalUnits = filteredBatches.reduce((acc, b) => acc + b.quantity, 0);
    const totalValue = filteredBatches.reduce((acc, b) => acc + b.total_value_usd, 0);
    const expiringSoon = filteredBatches.filter((b) => b.status === 'ACTIVE' && b.days_to_expiry <= 30).length;
    return { totalUnits, totalValue, expiringSoon };
  }, [filteredBatches]);

  if (loading && batches.length === 0) return <LoadingPanel label="Loading batch inventory ledger..." />;
  if (error) return <ErrorPanel message={error} onRetry={load} />;

  return (
    <div className="space-y-5 animate-fade-in">
      {toast && (
        <div className="skeuo-card border-teal-300 bg-gradient-to-b from-teal-50 to-white text-teal-900 px-4 py-3 text-xs font-semibold animate-fade-in">
          {toast}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-navy-900 tracking-tight">Medicine Inventory &amp; Batch Ledger (FEFO)</h2>
          <p className="text-xs text-slate-500">
            Full CRUD batch control, incoming shipments, and daily consumption logging
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              setFormErr(null);
              setConsumptionOpen(true);
            }}
            className="skeuo-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5 text-teal-700" /> Log Daily Usage
          </button>
          <button
            onClick={openCreateModal}
            className="skeuo-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
          >
            <PackagePlus className="w-4 h-4" /> Add Inventory Batch
          </button>
        </div>
      </div>

      {/* Sub-navigation & Filters */}
      <div className="skeuo-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="skeuo-inset p-1 rounded-xl flex items-center gap-1">
          <button
            onClick={() => setActiveSubTab('batches')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeSubTab === 'batches' ? 'skeuo-card text-navy-900 shadow-xs' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            Inventory Batches ({filteredBatches.length})
          </button>
          <button
            onClick={() => setActiveSubTab('shipments')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
              activeSubTab === 'shipments' ? 'skeuo-card text-navy-900 shadow-xs' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-teal-700" /> Incoming Shipments ({shipments.length})
          </button>
        </div>

        {activeSubTab === 'batches' && (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search batch, SKU, medicine..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="skeuo-input pl-8 pr-7 py-1.5 rounded-xl text-xs w-56"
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
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="skeuo-input px-3 py-1.5 rounded-xl text-xs"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="QUARANTINED">QUARANTINED</option>
              <option value="DEPLETED">DEPLETED</option>
            </select>
          </div>
        )}
      </div>

      {/* Live Ledger Summary Strip */}
      {activeSubTab === 'batches' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Visible Batches</span>
            <span className="text-sm font-extrabold text-navy-900 tabular-nums">{filteredBatches.length}</span>
          </div>
          <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Total Units</span>
            <span className="text-sm font-extrabold text-navy-900 tabular-nums">
              {ledgerStats.totalUnits.toLocaleString()}
            </span>
          </div>
          <div className="skeuo-pill border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-500">Ledger Value</span>
            <span className="text-sm font-extrabold text-teal-800 tabular-nums">
              ${Math.round(ledgerStats.totalValue).toLocaleString()}
            </span>
          </div>
          <div className="skeuo-pill border border-amber-200/90 rounded-xl px-4 py-2.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-amber-800">Expiring &le;30d</span>
            <span className="text-sm font-extrabold text-amber-700 tabular-nums">{ledgerStats.expiringSoon}</span>
          </div>
        </div>
      )}

      {activeSubTab === 'batches' ? (
        filteredBatches.length === 0 ? (
          <EmptyPanel
            title="No matching inventory batches"
            description="Adjust your search query or facility filters, or add a new simulated inventory batch."
          />
        ) : (
          <div className="skeuo-card overflow-hidden">
            <div className="overflow-x-auto max-h-[640px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-4">
                      <button
                        onClick={() => toggleSort('batch_number')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        Batch # <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Medicine</th>
                    <th className="py-3 px-4">Facility</th>
                    <th className="py-3 px-4 text-right">
                      <button
                        onClick={() => toggleSort('quantity')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        Quantity <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">
                      <button
                        onClick={() => toggleSort('total_value_usd')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        Value <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">
                      <button
                        onClick={() => toggleSort('days_to_expiry')}
                        className="inline-flex items-center gap-1 hover:text-navy-900"
                      >
                        Expiry Date <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 text-xs">
                  {filteredBatches.map((b) => {
                    const expiryBadgeTone =
                      b.days_to_expiry <= 0
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : b.days_to_expiry <= 15
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : b.days_to_expiry <= 30
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200';
                    return (
                      <tr key={b.id} className="hover:bg-teal-50/35 transition-colors">
                        <td className="py-2.5 px-4 font-mono font-semibold text-navy-900 whitespace-nowrap">
                          {b.batch_number}
                        </td>
                        <td className="py-2.5 px-4">
                          <p className="font-semibold text-navy-900">{b.medicine_name}</p>
                          <p className="text-[11px] text-slate-400 font-mono">
                            {b.medicine_sku} <span className="font-sans">· {b.category}</span>
                          </p>
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          <span className="skeuo-inset px-1.5 py-0.5 rounded font-mono font-semibold text-[11px] mr-1.5">
                            {b.facility_code}
                          </span>
                          <span>{b.facility_name}</span>
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold tabular-nums text-navy-900 whitespace-nowrap">
                          {b.quantity.toLocaleString()} {b.unit}s
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums text-slate-600 font-medium whitespace-nowrap">
                          ${b.total_value_usd.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 tabular-nums whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-navy-900">{b.expiry_date}</span>
                            <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${expiryBadgeTone}`}>
                              {b.days_to_expiry <= 0 ? 'Expired' : `${b.days_to_expiry}d`}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusBadge value={b.status} />
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => openEditModal(b)}
                              className="skeuo-btn-secondary p-1.5 rounded-lg text-slate-600 hover:text-teal-700"
                              title="Edit batch"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setDeleteTarget(b)}
                              className="skeuo-btn-secondary p-1.5 rounded-lg text-slate-600 hover:text-rose-700"
                              title="Delete batch"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="skeuo-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gradient-to-b from-slate-100 to-slate-200/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-3 px-4">Ref #</th>
                  <th className="py-3 px-4">Destination Facility</th>
                  <th className="py-3 px-4">Medicine</th>
                  <th className="py-3 px-4">Supplier / Origin</th>
                  <th className="py-3 px-4 text-right">Quantity</th>
                  <th className="py-3 px-4">ETA</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 text-xs">
                {shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-teal-50/35 transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-navy-900">{s.reference_number}</td>
                    <td className="py-3 px-4">
                      <span className="skeuo-inset px-1.5 py-0.5 rounded font-mono font-semibold text-[11px] mr-1.5">
                        {s.facility_code}
                      </span>
                      {s.facility_name}
                    </td>
                    <td className="py-3 px-4 font-semibold text-navy-900">{s.medicine_name}</td>
                    <td className="py-3 px-4 text-slate-600">{s.supplier_name}</td>
                    <td className="py-3 px-4 text-right font-bold tabular-nums">
                      {s.quantity.toLocaleString()} {s.unit}s
                    </td>
                    <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                      <span className="font-medium text-navy-900">{s.expected_arrival_date}</span>
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-[10px] font-bold text-teal-700">
                        {s.eta_days <= 0 ? 'Due' : `${s.eta_days}d`}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge value={s.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {s.status === 'IN_TRANSIT' ? (
                        <button
                          onClick={() => handleReceiveShipment(s)}
                          className="skeuo-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold"
                        >
                          Mark Received
                        </button>
                      ) : (
                        <span className="text-slate-400">Logged</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Batch Add/Edit Modal */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title={editingBatch ? `Edit Batch ${editingBatch.batch_number}` : 'Add Simulated Inventory Batch'}
      >
        <form onSubmit={handleSaveBatch} className="space-y-3">
          {formErr && (
            <p className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200">{formErr}</p>
          )}
          {!editingBatch && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Facility</label>
                <select
                  value={batchForm.facility_id}
                  onChange={(e) => setBatchForm({ ...batchForm, facility_id: Number(e.target.value) })}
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine</label>
                <select
                  value={batchForm.medicine_id}
                  onChange={(e) => setBatchForm({ ...batchForm, medicine_id: Number(e.target.value) })}
                  className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.sku})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Number</label>
                <input
                  required
                  value={batchForm.batch_number}
                  onChange={(e) => setBatchForm({ ...batchForm, batch_number: e.target.value })}
                  className="skeuo-input w-full px-3 py-2 rounded-xl text-xs font-mono"
                />
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Quantity</label>
              <input
                type="number"
                min={0}
                required
                value={batchForm.quantity}
                onChange={(e) => setBatchForm({ ...batchForm, quantity: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date</label>
              <input
                type="date"
                required
                value={batchForm.expiry_date}
                onChange={(e) => setBatchForm({ ...batchForm, expiry_date: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch Status</label>
            <select
              value={batchForm.status}
              onChange={(e) => setBatchForm({ ...batchForm, status: e.target.value })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="QUARANTINED">QUARANTINED</option>
              <option value="DEPLETED">DEPLETED</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input
              value={batchForm.notes}
              onChange={(e) => setBatchForm({ ...batchForm, notes: e.target.value })}
              className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBatchModalOpen(false)}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button type="submit" className="skeuo-btn-primary px-4 py-2 rounded-xl text-xs font-semibold">
              Save Batch
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Batch Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Inventory Batch"
        subtitle={deleteTarget ? `${deleteTarget.batch_number} · ${deleteTarget.medicine_name}` : undefined}
      >
        <p className="text-xs text-slate-600 leading-relaxed mb-5">
          Are you sure you want to remove batch <strong className="font-mono text-navy-900">{deleteTarget?.batch_number}</strong>{' '}
          ({deleteTarget?.quantity.toLocaleString()} {deleteTarget?.unit}s) from{' '}
          <strong className="text-navy-900">{deleteTarget?.facility_name}</strong>? Stockout and expiry metrics will
          recalculate immediately.
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={confirmDeleteBatch}
            className="px-4 py-2 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 border border-rose-700 text-white text-xs font-semibold shadow-sm hover:from-rose-600 hover:to-rose-700 disabled:opacity-50"
          >
            {deleting ? 'Deleting...' : 'Delete Batch'}
          </button>
        </div>
      </Modal>

      {/* Log Consumption Modal */}
      <Modal
        open={consumptionOpen}
        onClose={() => setConsumptionOpen(false)}
        title="Log Daily Medicine Consumption"
        subtitle="Updates historical usage records and dynamically recalculates predictions"
      >
        <form onSubmit={handleLogConsumption} className="space-y-3">
          {formErr && (
            <p className="text-xs text-rose-700 bg-rose-50 p-2.5 rounded-xl border border-rose-200">{formErr}</p>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Facility</label>
            <select
              value={consForm.facility_id}
              onChange={(e) => setConsForm({ ...consForm, facility_id: Number(e.target.value) })}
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
            <label className="block text-xs font-semibold text-slate-700 mb-1">Medicine</label>
            <select
              value={consForm.medicine_id}
              onChange={(e) => setConsForm({ ...consForm, medicine_id: Number(e.target.value) })}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={consForm.record_date}
                onChange={(e) => setConsForm({ ...consForm, record_date: e.target.value })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Units Consumed</label>
              <input
                type="number"
                min={0}
                required
                value={consForm.units_consumed}
                onChange={(e) => setConsForm({ ...consForm, units_consumed: Number(e.target.value) })}
                className="skeuo-input w-full px-3 py-2 rounded-xl text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConsumptionOpen(false)}
              className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Cancel
            </button>
            <button type="submit" className="skeuo-btn-navy px-4 py-2 rounded-xl text-xs font-semibold">
              Save Consumption
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
