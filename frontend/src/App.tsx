import React, { useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  BrainCircuit,
  Building2,
  Clock,
  FlaskConical,
  LayoutDashboard,
  Menu,
  Package,
  RotateCcw,
  ShieldAlert,
  ShoppingCart,
  TrendingDown,
  X,
} from 'lucide-react';
import { api } from './api';
import { Modal } from './components/Modal';
import { AICommandPage } from './pages/AICommandPage';
import { DashboardPage, type NavTab } from './pages/DashboardPage';
import { ExpiryPage } from './pages/ExpiryPage';
import { FacilitiesPage } from './pages/FacilitiesPage';
import { InventoryPage } from './pages/InventoryPage';
import { ProcurementPage } from './pages/ProcurementPage';
import { RedistributionPage } from './pages/RedistributionPage';
import { StockoutPage } from './pages/StockoutPage';

const NAV_GROUPS: {
  group: string;
  items: { id: NavTab; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    group: 'Intelligence',
    items: [
      { id: 'dashboard', label: 'Executive Dashboard', subtitle: 'Network KPIs & risk pulse', icon: LayoutDashboard },
      { id: 'ai-command', label: 'AI Decision Command', subtitle: 'Surge sim & live Q&A', icon: BrainCircuit },
    ],
  },
  {
    group: 'Operations & Risk',
    items: [
      { id: 'facilities', label: 'Hospital Facilities', subtitle: 'Sites, reserves & health', icon: Building2 },
      { id: 'inventory', label: 'Medicine Inventory', subtitle: 'FEFO batches & shipments', icon: Package },
      { id: 'stockouts', label: 'Stockout Predictions', subtitle: 'Runway & demand math', icon: TrendingDown },
      { id: 'expiry', label: 'Expiry Monitoring', subtitle: 'Wastage & FEFO tiers', icon: Clock },
    ],
  },
  {
    group: 'Action Workflows',
    items: [
      { id: 'redistribution', label: 'Smart Redistribution', subtitle: 'Human-approved transfers', icon: ArrowLeftRight },
      { id: 'procurement', label: 'Procurement Planning', subtitle: 'MOQ orders & draft POs', icon: ShoppingCart },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  const triggerRefresh = () => setRefreshKey((k) => k + 1);

  const handleResetDemo = async () => {
    try {
      setResetting(true);
      const res = await api.resetDemo();
      setResetModalOpen(false);
      setGlobalNotice(res.message);
      setTimeout(() => setGlobalNotice(null), 4500);
      triggerRefresh();
    } catch (err) {
      setGlobalNotice(err instanceof Error ? err.message : 'Failed to reset demo data');
    } finally {
      setResetting(false);
    }
  };

  const renderPage = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActiveTab} refreshKey={refreshKey} />;
      case 'facilities':
        return <FacilitiesPage refreshKey={refreshKey} onMutated={triggerRefresh} />;
      case 'inventory':
        return <InventoryPage refreshKey={refreshKey} onMutated={triggerRefresh} />;
      case 'stockouts':
        return <StockoutPage refreshKey={refreshKey} />;
      case 'expiry':
        return <ExpiryPage refreshKey={refreshKey} onMutated={triggerRefresh} />;
      case 'redistribution':
        return <RedistributionPage refreshKey={refreshKey} onMutated={triggerRefresh} />;
      case 'procurement':
        return <ProcurementPage refreshKey={refreshKey} onMutated={triggerRefresh} />;
      case 'ai-command':
        return <AICommandPage refreshKey={refreshKey} />;
    }
  };

  const activeNavItem = ALL_NAV_ITEMS.find((i) => i.id === activeTab);

  return (
    <div className="min-h-screen flex text-navy-900">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/35 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* White Skeuomorphic Porcelain Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[272px] skeuo-sidebar flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Instrument Plaque */}
        <div className="px-5 py-4 border-b border-slate-200/90 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl skeuo-btn-primary flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-navy-900">MEDISYNC AI</h1>
              <p className="text-[10px] font-semibold text-teal-700 uppercase tracking-wider">
                Supply Intelligence
              </p>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden skeuo-btn-secondary p-1.5 rounded-lg text-slate-500"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Keys */}
        <nav className="flex-1 px-3.5 py-4 space-y-5 overflow-y-auto">
          {NAV_GROUPS.map((section) => (
            <div key={section.group} className="space-y-1">
              <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                {section.group}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-all duration-150 ${
                      active
                        ? 'skeuo-card border-teal-400/80 bg-white'
                        : 'border border-transparent hover:bg-white/75 hover:border-slate-200/80'
                    }`}
                  >
                    <div
                      className={`p-2 rounded-lg shrink-0 transition-all duration-150 ${
                        active ? 'skeuo-btn-primary' : 'skeuo-inset text-slate-500'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-teal-700'}`} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span
                        className={`block text-xs truncate ${
                          active ? 'font-bold text-navy-900' : 'font-semibold text-slate-700'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="block text-[10px] text-slate-400 truncate">{item.subtitle}</span>
                    </div>
                    {active && (
                      <span className="w-2 h-2 rounded-full bg-teal-500 shadow-[0_0_8px_rgba(20,184,166,0.75)] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Recessed Compliance Plaque & Reset Switch */}
        <div className="p-4 border-t border-slate-200/90 space-y-3">
          <div className="skeuo-inset rounded-xl p-3 text-[11px] text-slate-600 leading-relaxed">
            <p className="font-bold text-navy-900 flex items-center gap-1.5 mb-1">
              <FlaskConical className="w-3.5 h-3.5 text-teal-700" /> Simulated Dataset
            </p>
            All hospitals, batches, and forecasts are synthetic demo data. Human approval is required.
          </div>
          <button
            onClick={() => setResetModalOpen(true)}
            className="w-full skeuo-btn-secondary inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-navy-900"
          >
            <RotateCcw className="w-3.5 h-3.5 text-teal-700" /> Reset Demo Data
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Frosted Porcelain Header */}
        <header className="sticky top-0 z-20 skeuo-header backdrop-blur-md px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden skeuo-btn-secondary p-2 rounded-xl text-navy-900"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h2 className="text-sm font-bold text-navy-900 tracking-tight">{activeNavItem?.label}</h2>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                {activeNavItem?.subtitle} · Transparent SQLite Operations Engine
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="skeuo-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-amber-300/90 text-amber-800 text-[11px] font-bold">
              <span className="w-2 h-2 rounded-full bg-amber-500 shadow-[0_0_6px_rgba(245,158,11,0.6)]" />
              DEMO / SIMULATED DATA
            </span>
            <span className="hidden md:inline-flex skeuo-pill items-center gap-1.5 px-3 py-1 rounded-full border border-slate-300 text-slate-700 text-[11px] font-semibold">
              <ShieldAlert className="w-3.5 h-3.5 text-teal-700" /> Advisory Only · Human Approval Required
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {globalNotice && (
            <div className="mb-4 skeuo-card border-teal-300 bg-gradient-to-b from-teal-50 to-white text-teal-900 px-4 py-3 text-xs font-semibold animate-fade-in">
              {globalNotice}
            </div>
          )}
          <div key={activeTab} className="animate-fade-in">
            {renderPage()}
          </div>
        </main>
      </div>

      {/* Reset Demo Confirmation Modal */}
      <Modal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset Simulated Demo Data"
        subtitle="Restores the SQLite database to the original 6 facilities, 22 medicines, batches, and proposals"
      >
        <p className="text-xs text-slate-600 leading-relaxed mb-5">
          Any manual batch edits, approved transfers, or draft orders created during your session will be replaced with
          the clean simulated hospital dataset.
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={() => setResetModalOpen(false)}
            className="skeuo-btn-secondary px-4 py-2 rounded-xl text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            disabled={resetting}
            onClick={handleResetDemo}
            className="px-4 py-2 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 border border-rose-700 text-white text-xs font-semibold shadow-sm hover:from-rose-600 hover:to-rose-700 disabled:opacity-50"
          >
            {resetting ? 'Resetting...' : 'Confirm Reset'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
