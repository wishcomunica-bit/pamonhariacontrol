import { useMemo, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, Search, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { MONTH_NAMES_PT, MonthlyClosing } from '../types/domain';
import {
  formatCentsBRL,
  formatClosingPeriodLabel,
  formatDateTimeBR,
  getClosingDateRange,
} from '../utils/finance';
import { generateClosingPdf } from '../utils/pdfGenerator';
import { ConfirmDialog } from './ConfirmDialog';

interface HistoryViewProps {
  onOpenClosing: (clientId: string, startDate: string, endDate: string) => void;
}

export function HistoryView({ onOpenClosing }: HistoryViewProps) {
  const { settings, monthlyClosings, removeClosing, notify } = useApp();

  const [search, setSearch] = useState('');
  const [filterMonth, setFilterMonth] = useState<number>(0);
  const [filterYear, setFilterYear] = useState<number>(0);
  const [confirmDelete, setConfirmDelete] = useState<MonthlyClosing | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const availableYears = useMemo(() => {
    const set = new Set<number>();
    for (const c of monthlyClosings) set.add(c.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [monthlyClosings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthlyClosings.filter((c) => {
      if (filterMonth > 0 && c.month !== filterMonth) return false;
      if (filterYear > 0 && c.year !== filterYear) return false;
      if (!q) return true;
      return (
        c.clientNameSnapshot.toLowerCase().includes(q) ||
        c.closingCode.toLowerCase().includes(q)
      );
    });
  }, [monthlyClosings, search, filterMonth, filterYear]);

  const handleDownloadPdf = async (closing: MonthlyClosing) => {
    setBusyId(closing.id);
    try {
      const { doc, filename } = await generateClosingPdf({
        companyName: settings.companyName,
        companyCnpj: settings.cnpj,
        companyAddress: settings.address,
        companyPixKey: settings.pixKey,
        closing,
      });
      doc.save(filename);
      notify('success', 'PDF baixado novamente.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Histórico de fechamentos</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Consulte fechamentos por período ou mensais e baixe novamente os demonstrativos em PDF.
        </p>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="relative sm:col-span-6">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Pesquisar fechamentos por cliente"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar por cliente ou código..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 focus:border-brand-700 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filtrar histórico por mês"
          value={filterMonth}
          onChange={(e) => setFilterMonth(Number(e.target.value))}
          className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:outline-none"
        >
          <option value={0}>Todos os meses</option>
          {MONTH_NAMES_PT.map((label, idx) => (
            <option key={label} value={idx + 1}>
              {label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrar histórico por ano"
          value={filterYear}
          onChange={(e) => setFilterYear(Number(e.target.value))}
          className="sm:col-span-3 min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:outline-none"
        >
          <option value={0}>Todos os anos</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-brand-700 mb-3">
            <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            {monthlyClosings.length === 0
              ? 'Nenhum fechamento salvo no histórico'
              : 'Nenhum fechamento encontrado'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {monthlyClosings.length === 0
              ? 'Os fechamentos finalizados ficam armazenados permanentemente aqui para consulta e reemissão de PDF.'
              : 'Tente alterar os filtros de busca, mês ou ano.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((closing) => {
            const finalized = closing.status === 'finalized';
            const range = getClosingDateRange(closing);
            const periodLabel = formatClosingPeriodLabel(range.startDate, range.endDate);
            return (
              <article
                key={closing.id}
                className="rounded-2xl bg-white border border-slate-200/75 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {closing.clientNameSnapshot}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                      <span className="font-semibold text-slate-700">{periodLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className={finalized ? 'text-brand-800 font-semibold' : 'text-amber-700 font-semibold'}>
                        {finalized ? 'FINALIZADO' : 'REABERTO'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{closing.closingCode}</span>
                      {closing.finalizedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Fechado em {formatDateTimeBR(closing.finalizedAt)}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <p className="text-xs text-slate-500">Valor líquido</p>
                    <p className="text-xl font-bold text-brand-800 tabular-nums">
                      {formatCentsBRL(closing.netTotalCents)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
                  <div>
                    <p className="text-slate-500">Valor bruto</p>
                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                      {formatCentsBRL(closing.grossSalesCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Adições</p>
                    <p className="mt-0.5 font-semibold text-brand-800 tabular-nums">
                      + {formatCentsBRL(closing.additionsCents)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Trocas</p>
                    <p className="mt-0.5 font-semibold text-red-600 tabular-nums">
                      - {formatCentsBRL(closing.exchangesCents)}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenClosing(closing.clientId, range.startDate, range.endDate)}
                    className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Consultar detalhes
                  </button>
                  <button
                    type="button"
                    disabled={busyId === closing.id}
                    onClick={() => void handleDownloadPdf(closing)}
                    className="min-h-[40px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {busyId === closing.id ? 'Gerando...' : 'Baixar PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(closing)}
                    aria-label={`Excluir fechamento ${closing.closingCode}`}
                    className="flex h-[40px] w-[40px] items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Excluir fechamento do histórico?"
        description={
          confirmDelete
            ? (() => {
                const range = getClosingDateRange(confirmDelete);
                return `Esta ação excluirá o registro de fechamento ${confirmDelete.closingCode} (${confirmDelete.clientNameSnapshot} — ${formatClosingPeriodLabel(range.startDate, range.endDate)}). Os lançamentos diários continuarão preservados.`;
              })()
            : ''
        }
        confirmLabel="Excluir fechamento"
        tone="danger"
        onConfirm={async () => {
          if (!confirmDelete) return;
          await removeClosing(confirmDelete);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
