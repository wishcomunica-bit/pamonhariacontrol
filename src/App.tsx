import { useCallback, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  History,
  Home,
  LogOut,
  Menu,
  Package,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AppProvider, useApp } from './contexts/AppContext';
import { NavSection } from './types/domain';
import { BrandLogo } from './components/BrandLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { ClientsView } from './components/ClientsView';
import { ProductsView } from './components/ProductsView';
import { TransactionsView } from './components/TransactionsView';
import { MonthlyClosingView } from './components/MonthlyClosingView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: { id: NavSection; label: string; shortLabel: string; icon: typeof Home }[] = [
  { id: 'dashboard', label: 'Início', shortLabel: 'Início', icon: Home },
  { id: 'transactions', label: 'Lançamentos', shortLabel: 'Lançar', icon: ClipboardList },
  { id: 'clients', label: 'Clientes', shortLabel: 'Clientes', icon: Users },
  { id: 'products', label: 'Produtos', shortLabel: 'Produtos', icon: Package },
  { id: 'closing', label: 'Fechamento mensal', shortLabel: 'Fechar', icon: FileSpreadsheet },
  { id: 'history', label: 'Histórico', shortLabel: 'Histórico', icon: History },
  { id: 'settings', label: 'Configurações', shortLabel: 'Ajustes', icon: Settings },
];

const MOBILE_PRIMARY_TABS: NavSection[] = ['dashboard', 'transactions', 'clients', 'closing'];

function AppShell() {
  const {
    authReady,
    user,
    needsEmailVerification,
    dataLoading,
    firestoreError,
    settings,
    toasts,
    dismissToast,
    logout,
  } = useApp();

  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Cross-view navigation context
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [openNewClientSignal, setOpenNewClientSignal] = useState(0);
  const [openNewProductSignal, setOpenNewProductSignal] = useState(0);
  const [openNewTxSignal, setOpenNewTxSignal] = useState(0);
  const [txInitialClientId, setTxInitialClientId] = useState<string | null>(null);
  const [closingTarget, setClosingTarget] = useState<{
    clientId: string | null;
    month: number | null;
    year: number | null;
  }>({ clientId: null, month: null, year: null });

  const handleNavigate = useCallback(
    (target: NavSection, options?: { openNewModal?: boolean; clientId?: string }) => {
      setSection(target);
      setMobileMenuOpen(false);

      if (target === 'clients') {
        if (options?.clientId) {
          setSelectedClientId(options.clientId);
        } else if (options?.openNewModal) {
          setSelectedClientId(null);
          setOpenNewClientSignal((n) => n + 1);
        }
      } else if (target === 'products' && options?.openNewModal) {
        setOpenNewProductSignal((n) => n + 1);
      } else if (target === 'transactions') {
        if (options?.clientId) setTxInitialClientId(options.clientId);
        if (options?.openNewModal) setOpenNewTxSignal((n) => n + 1);
      }

      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleGoToClosing = useCallback((clientId: string, month?: number, year?: number) => {
    setClosingTarget({
      clientId,
      month: month ?? null,
      year: year ?? null,
    });
    setSection('closing');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Splash Loading Screen (with original Padronharia Logo)
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex flex-col items-center justify-center p-6">
        <BrandLogo className="h-16 w-auto mb-5" />
        <div className="h-1.5 w-36 overflow-hidden rounded-full bg-emerald-100">
          <div className="h-full w-1/2 rounded-full bg-brand-700 animate-pulse" />
        </div>
        <p className="mt-3 text-xs font-medium text-slate-500">Carregando sistema...</p>
      </div>
    );
  }

  // Strictly block unauthenticated or unverified users from accessing internal views
  if (!user || needsEmailVerification) {
    return <LoginView />;
  }

  const currentNavItem = NAV_ITEMS.find((i) => i.id === section) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#0F1F17] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/80 z-30">
        <div className="min-h-[68px] px-4 py-3 flex items-center gap-2.5 border-b border-slate-100">
          <BrandLogo size="sm" />
          <span className="text-[13.5px] leading-tight font-bold tracking-tight text-slate-900 line-clamp-2">
            {settings.companyName}
          </span>
        </div>

        <nav aria-label="Navegação principal" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[44px] px-3.5 py-2.5 flex items-center gap-3 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-brand-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand-700' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{user.displayName}</p>
              <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sair da conta"
              title="Encerrar sessão"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Mobile Top Bar (56px compact sticky header) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 min-w-0"
          >
            <BrandLogo size="xs" />
            <span className="text-sm font-bold text-slate-900 truncate">
              {section === 'dashboard' ? settings.companyName : currentNavItem.label}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu completo"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-slate-100 transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:py-8">
          {firestoreError && (
            <div
              role="alert"
              className="mb-5 rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 flex items-start gap-3 text-sm text-red-800"
            >
              <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-red-600" />
              <div className="min-w-0">
                <p className="font-semibold">Atenção na comunicação com o Firebase</p>
                <p className="mt-0.5 text-xs break-words opacity-90">{firestoreError}</p>
              </div>
            </div>
          )}

          {dataLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-center">
              <BrandLogo className="h-12 w-auto mb-4 opacity-90" />
              <p className="text-sm font-medium text-slate-600">Sincronizando dados...</p>
            </div>
          ) : (
            <>
              {section === 'dashboard' && <DashboardView onNavigate={handleNavigate} />}

              {section === 'clients' && (
                <ClientsView
                  openNewSignal={openNewClientSignal}
                  selectedClientId={selectedClientId}
                  onSelectClient={setSelectedClientId}
                  onQuickTransaction={(cid) => {
                    setTxInitialClientId(cid);
                    setOpenNewTxSignal((n) => n + 1);
                    setSection('transactions');
                  }}
                  onGoToClosing={handleGoToClosing}
                />
              )}

              {section === 'products' && <ProductsView openNewSignal={openNewProductSignal} />}

              {section === 'transactions' && (
                <TransactionsView
                  openNewSignal={openNewTxSignal}
                  initialClientId={txInitialClientId}
                  onGoToClientPrices={(cid) => {
                    setSelectedClientId(cid);
                    setSection('clients');
                  }}
                />
              )}

              {section === 'closing' && (
                <MonthlyClosingView
                  initialClientId={closingTarget.clientId}
                  initialMonth={closingTarget.month}
                  initialYear={closingTarget.year}
                />
              )}

              {section === 'history' && <HistoryView onOpenClosing={handleGoToClosing} />}

              {section === 'settings' && <SettingsView />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (64px height; total sticky = 120px < 15% of 844px) */}
      <nav
        aria-label="Navegação mobile"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 px-1">
          {MOBILE_PRIMARY_TABS.map((tabId) => {
            const item = NAV_ITEMS.find((n) => n.id === tabId)!;
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  active ? 'text-brand-700' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                <span className="mt-1 text-[10px] font-semibold tracking-tight leading-none">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`flex flex-col items-center justify-center min-h-[48px] transition-colors ${
              section === 'products' || section === 'history' || section === 'settings'
                ? 'text-brand-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            <Menu className="h-[22px] w-[22px]" strokeWidth={2} />
            <span className="mt-1 text-[10px] font-semibold tracking-tight leading-none">Mais</span>
          </button>
        </div>
      </nav>

      {/* Mobile "Mais" Action Sheet Drawer */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu de seções"
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/45 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <BrandLogo className="h-8 w-auto" />
                <span className="text-sm font-bold text-slate-900">{settings.companyName}</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fechar menu"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full min-h-[48px] px-4 py-3 flex items-center gap-3 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-emerald-50 text-brand-900 font-semibold'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${active ? 'text-brand-700' : 'text-slate-400'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notifications (top-right so financial table amounts stay unobstructed) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-16 lg:top-5 right-4 left-4 sm:left-auto sm:w-88 z-50 space-y-2 pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto rounded-2xl px-4 py-3 shadow-lg border flex items-center justify-between gap-3 text-sm ${
                toast.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : toast.tone === 'success'
                    ? 'bg-brand-900 border-brand-800 text-white'
                    : 'bg-slate-900 border-slate-800 text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {toast.tone === 'error' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
                <span className="leading-snug">{toast.text}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Fechar aviso"
                className="shrink-0 opacity-75 hover:opacity-100 p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
