import { useMemo } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  FileSpreadsheet,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ClientsSubTab, NavSection } from '../types/domain';
import {
  computeDashboardMetrics,
  formatCentsBRL,
  formatDateBR,
  formatMonthYearPT,
  formatSignedCentsBRL,
  getCurrentMonthYearSaoPaulo,
} from '../utils/finance';
import { BrandLogo } from './BrandLogo';

interface DashboardViewProps {
  onNavigate: (
    section: NavSection,
    options?: { openNewModal?: boolean; clientId?: string; subTab?: ClientsSubTab },
  ) => void;
}

export function DashboardView({ onNavigate }: DashboardViewProps) {
  const { settings, clients, products, transactions, closingAdjustments } = useApp();
  const { month, year } = useMemo(() => getCurrentMonthYearSaoPaulo(), []);

  const metrics = useMemo(
    () =>
      computeDashboardMetrics({
        clients,
        products,
        transactions,
        adjustments: closingAdjustments,
        month,
        year,
      }),
    [clients, products, transactions, closingAdjustments, month, year],
  );

  const clientNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.name);
    return map;
  }, [clients]);

  const recentTransactions = useMemo(() => transactions.slice(0, 8), [transactions]);
  const periodLabel = formatMonthYearPT(month, year);

  return (
    <div className="space-y-6">
      {/* Main Grid: Hero Balance Card + Quick Actions on Desktop, Stacked on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Signature Emerald Balance Card */}
          <section
            aria-label="Resumo financeiro principal"
            className="balance-card-gradient rounded-3xl p-6 sm:p-7 text-white relative overflow-hidden shadow-sm"
          >
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -bottom-6 h-40 w-40 text-white/[0.08]"
              viewBox="0 0 120 120"
              fill="currentColor"
            >
              <path d="M60 12L12 36v8h96v-8L60 12zm-36 40v36h14V52H24zm29 0v36h14V52H53zm29 0v36h14V52H82zM12 96v10h96V96H12z" />
            </svg>

            <div className="relative z-10 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-100/90">
                  {settings.companyName}
                </p>
                <p className="mt-0.5 text-sm text-emerald-50/80">{periodLabel}</p>
              </div>
              <div className="rounded-xl bg-white/95 p-1.5 shadow-sm flex items-center justify-center">
                <BrandLogo size="xs" />
              </div>
            </div>

            <div className="relative z-10 mt-7 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-100/90">Valor líquido acumulado</p>
                <p className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
                  {formatCentsBRL(metrics.accumulatedNetCents)}
                </p>
              </div>

              <div className="sm:text-right">
                <p className="text-xs text-emerald-100/80">Líquido do mês atual</p>
                <p className="mt-0.5 text-lg font-semibold tabular-nums text-white">
                  {formatCentsBRL(metrics.monthNetCents)}
                </p>
              </div>
            </div>
          </section>

          {/* 3-Column Financial Strip */}
          <section
            aria-label="Indicadores do mês"
            className="grid grid-cols-3 divide-x divide-slate-200/80 rounded-2xl bg-white border border-slate-200/75 py-4 px-2 sm:px-4"
          >
            <div className="px-2 sm:px-3 text-center">
              <p className="text-sm sm:text-lg font-bold text-slate-900 tabular-nums truncate">
                {formatCentsBRL(metrics.monthSalesCents)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Vendas do mês</p>
            </div>
            <div className="px-2 sm:px-3 text-center">
              <p className="text-sm sm:text-lg font-bold text-red-600 tabular-nums truncate">
                {metrics.monthExchangesCents > 0
                  ? `- ${formatCentsBRL(metrics.monthExchangesCents)}`
                  : formatCentsBRL(0)}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Trocas do mês</p>
            </div>
            <div className="px-2 sm:px-3 text-center">
              <p className="text-sm sm:text-lg font-bold text-brand-800 tabular-nums truncate">
                {metrics.monthTransactionCount}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Lançamentos</p>
            </div>
          </section>

          {/* 4 Circular Quick Action Buttons */}
          <section aria-label="Atalhos rápidos" className="grid grid-cols-4 gap-2 sm:gap-4 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('clients', { subTab: 'clients' })}
              className="group flex flex-col items-center gap-2 focus-visible:outline-none"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm shadow-brand-600/25 group-hover:bg-brand-700 group-active:scale-95 transition-all">
                <Users className="h-6 w-6" />
              </span>
              <span className="text-xs font-medium text-slate-800 text-center leading-tight">
                Clientes
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('clients', { subTab: 'store' })}
              className="group flex flex-col items-center gap-2 focus-visible:outline-none"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 group-hover:border-brand-500 group-hover:text-brand-800 group-active:scale-95 transition-all">
                <Store className="h-5 w-5" />
              </span>
              <span className="text-xs font-medium text-slate-700 text-center leading-tight">
                Loja Física
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('clients', { openNewModal: true, subTab: 'clients' })}
              className="group flex flex-col items-center gap-2 focus-visible:outline-none"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 group-hover:border-brand-500 group-hover:text-brand-800 group-active:scale-95 transition-all">
                <UserPlus className="h-5 w-5" />
              </span>
              <span className="text-xs font-medium text-slate-700 text-center leading-tight">
                Novo cliente
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('closing')}
              className="group flex flex-col items-center gap-2 focus-visible:outline-none"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 group-hover:border-brand-500 group-hover:text-brand-800 group-active:scale-95 transition-all">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <span className="text-xs font-medium text-slate-700 text-center leading-tight">
                Fechamento
              </span>
            </button>
          </section>
        </div>

        {/* Right column on Desktop: Operational Counters + Client Quick Summary */}
        <div className="lg:col-span-5 space-y-5">
          <section
            aria-label="Cadastros do sistema"
            className="grid grid-cols-2 gap-3.5"
          >
            <button
              type="button"
              onClick={() => onNavigate('clients', { subTab: 'clients' })}
              className="text-left rounded-2xl bg-white border border-slate-200/75 p-5 hover:border-brand-500/60 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Clientes cadastrados</p>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {metrics.totalClients}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {metrics.activeClients} ativos
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-left rounded-2xl bg-white border border-slate-200/75 p-5 hover:border-brand-500/60 transition-colors"
            >
              <p className="text-xs font-medium text-slate-500">Produtos cadastrados</p>
              <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                {metrics.totalProducts}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {metrics.activeProducts} ativos
              </p>
            </button>

            <div className="rounded-2xl bg-white border border-slate-200/75 p-5">
              <p className="text-xs font-medium text-slate-500">Adições no mês</p>
              <p className="mt-2 text-xl font-bold text-brand-800 tabular-nums">
                {formatCentsBRL(metrics.monthAdditionsCents)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Somadas ao fechamento</p>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200/75 p-5">
              <p className="text-xs font-medium text-slate-500">Total de registros</p>
              <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">
                {metrics.totalTransactionCount}
              </p>
              <p className="mt-1 text-xs text-slate-500">Vendas e trocas</p>
            </div>
          </section>

          {/* Clients quick access when populated */}
          {clients.length > 0 && (
            <section className="rounded-2xl bg-white border border-slate-200/75 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">Acesso rápido a clientes</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('clients', { subTab: 'clients' })}
                  className="text-xs font-semibold text-brand-800 hover:text-brand-900 transition-colors"
                >
                  Ver todos
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {clients.slice(0, 4).map((client) => (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => onNavigate('clients', { clientId: client.id })}
                    className="w-full min-h-[44px] py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 -mx-2 px-2 rounded-xl transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">{client.name}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {client.phone || 'Abrir lançamentos e tabela de preços'}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Movimentações Recentes */}
      <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Movimentações recentes</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Toque em um cliente para abrir e registrar novas vendas ou trocas
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('clients', { subTab: 'clients' })}
            className="text-xs font-semibold text-brand-800 hover:text-brand-900 transition-colors whitespace-nowrap min-h-[40px] flex items-center gap-1"
          >
            Ver clientes
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Nenhuma movimentação registrada ainda
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              Cadastre seus produtos e abra um cliente para configurar preços e lançar vendas e
              trocas diárias.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {products.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('products', { openNewModal: true })}
                  className="min-h-[44px] rounded-xl bg-brand-800 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-900 transition-colors"
                >
                  Cadastrar primeiro produto
                </button>
              ) : clients.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('clients', { openNewModal: true })}
                  className="min-h-[44px] rounded-xl bg-brand-800 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-900 transition-colors"
                >
                  Cadastrar primeiro cliente
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onNavigate('clients', { subTab: 'clients' })}
                  className="min-h-[44px] rounded-xl bg-brand-800 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-900 transition-colors"
                >
                  Abrir clientes para lançar
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentTransactions.map((tx) => {
              const isExchange = tx.type === 'exchange';
              const clientName = clientNameById.get(tx.clientId) ?? 'Cliente';
              return (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => onNavigate('clients', { clientId: tx.clientId })}
                  className="w-full py-3.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                        isExchange
                          ? 'bg-red-50 text-red-600'
                          : 'bg-emerald-50 text-brand-700'
                      }`}
                    >
                      {isExchange ? (
                        <ArrowDownLeft className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {clientName} · {tx.productNameSnapshot}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span className={isExchange ? 'text-red-600 font-medium' : 'text-brand-800 font-medium'}>
                          {isExchange ? 'Troca' : 'Venda'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {tx.quantity} {tx.unitSnapshot} × {formatCentsBRL(tx.unitPriceCents)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDateBR(tx.date)}</span>
                      </p>
                    </div>
                  </div>

                  <p
                    className={`text-sm font-bold tabular-nums whitespace-nowrap shrink-0 ${
                      isExchange ? 'text-red-600' : 'text-brand-700'
                    }`}
                  >
                    {formatSignedCentsBRL(tx.totalCents, tx.type)}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
