import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarRange,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Lock,
  Plus,
  Share2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  AdjustmentType,
  ClosingAdjustment,
  FIELD_LIMITS,
  MONTH_NAMES_PT,
  MonthlyClosing,
} from '../types/domain';
import {
  buildPeriodClosingCode,
  buildPeriodClosingId,
  centsToInputString,
  consolidateClosingByPeriod,
  formatCentsBRL,
  formatClosingPeriodLabel,
  formatDateBR,
  formatDateTimeBR,
  getClientProductPriceCents,
  getCurrentMonthYearSaoPaulo,
  getMonthDateRangeISO,
  getTodaySaoPauloISO,
  groupTransactionsByDate,
  isFullMonthRange,
  parseCurrencyToCents,
  parseDateParts,
} from '../utils/finance';
import { generateClosingPdf } from '../utils/pdfGenerator';
import { ConfirmDialog } from './ConfirmDialog';

interface MonthlyClosingViewProps {
  initialClientId?: string | null;
  initialStartDate?: string | null;
  initialEndDate?: string | null;
}

type PeriodMode = 'custom' | 'month';

function shiftIsoDateDays(isoDate: string, deltaDays: number): string {
  const { year, month, day } = parseDateParts(isoDate);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function MonthlyClosingView({
  initialClientId = null,
  initialStartDate = null,
  initialEndDate = null,
}: MonthlyClosingViewProps) {
  const {
    user,
    settings,
    clients,
    products,
    clientPrices,
    transactions,
    closingAdjustments,
    monthlyClosings,
    addClosingAdjustment,
    removeClosingAdjustment,
    finalizeClosing,
    reopenClosing,
    notify,
  } = useApp();

  const { month: curMonth, year: curYear } = useMemo(() => getCurrentMonthYearSaoPaulo(), []);
  const defaultRange = useMemo(() => getMonthDateRangeISO(curYear, curMonth), [curYear, curMonth]);

  const [selectedClientId, setSelectedClientId] = useState<string>(initialClientId ?? '');
  const [periodMode, setPeriodMode] = useState<PeriodMode>(() => {
    if (initialStartDate && initialEndDate) {
      return isFullMonthRange(initialStartDate, initialEndDate) ? 'month' : 'custom';
    }
    return 'custom';
  });
  const [startDate, setStartDate] = useState<string>(initialStartDate ?? defaultRange.startDate);
  const [endDate, setEndDate] = useState<string>(initialEndDate ?? defaultRange.endDate);
  const [month, setMonth] = useState<number>(() => {
    if (initialEndDate) {
      try {
        return parseDateParts(initialEndDate).month;
      } catch {
        return curMonth;
      }
    }
    return curMonth;
  });
  const [year, setYear] = useState<number>(() => {
    if (initialEndDate) {
      try {
        return parseDateParts(initialEndDate).year;
      } catch {
        return curYear;
      }
    }
    return curYear;
  });

  // Manual addition modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addType, setAddType] = useState<AdjustmentType>('product_addition');
  const [addProductId, setAddProductId] = useState('');
  const [addQtyStr, setAddQtyStr] = useState('1');
  const [addPriceStr, setAddPriceStr] = useState('');
  const [addDescription, setAddDescription] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Conference / Finalize review modal
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmReopenOpen, setConfirmReopenOpen] = useState(false);
  const [confirmDeleteAdj, setConfirmDeleteAdj] = useState<ClosingAdjustment | null>(null);
  const [busy, setBusy] = useState(false);

  // In-app PDF preview modal (never window.open)
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewFilename, setPdfPreviewFilename] = useState<string>('fechamento.pdf');

  useEffect(() => {
    if (initialClientId) setSelectedClientId(initialClientId);
    if (initialStartDate && initialEndDate) {
      setStartDate(initialStartDate);
      setEndDate(initialEndDate);
      try {
        const endParts = parseDateParts(initialEndDate);
        setMonth(endParts.month);
        setYear(endParts.year);
      } catch {
        // Ignore malformed date
      }
      setPeriodMode(isFullMonthRange(initialStartDate, initialEndDate) ? 'month' : 'custom');
    }
  }, [initialClientId, initialStartDate, initialEndDate]);

  useEffect(() => {
    if (!selectedClientId && clients.length > 0) {
      setSelectedClientId(clients[0].id);
    }
  }, [clients, selectedClientId]);

  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
    };
  }, [pdfPreviewUrl]);

  // Auto-fill unit price for manual product addition
  useEffect(() => {
    if (addType === 'product_addition' && selectedClientId && addProductId) {
      const price = getClientProductPriceCents(clientPrices, selectedClientId, addProductId);
      setAddPriceStr(price !== null ? centsToInputString(price) : '');
    } else if (addType === 'financial_adjustment') {
      setAddQtyStr('1');
    }
  }, [addType, selectedClientId, addProductId, clientPrices]);

  const handleSwitchMode = (mode: PeriodMode) => {
    setPeriodMode(mode);
    if (mode === 'month') {
      const range = getMonthDateRangeISO(year, month);
      setStartDate(range.startDate);
      setEndDate(range.endDate);
    }
  };

  const handleSelectMonthYear = (nextMonth: number, nextYear: number) => {
    setMonth(nextMonth);
    setYear(nextYear);
    const range = getMonthDateRangeISO(nextYear, nextMonth);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
  };

  const applyQuickPreset = (preset: 'month' | 'first_half' | 'second_half' | 'last_7') => {
    setPeriodMode('custom');
    if (preset === 'last_7') {
      const today = getTodaySaoPauloISO();
      const start = shiftIsoDateDays(today, -6);
      setStartDate(start);
      setEndDate(today);
      const endParts = parseDateParts(today);
      setMonth(endParts.month);
      setYear(endParts.year);
      return;
    }

    const baseYear = curYear;
    const baseMonth = curMonth;
    const mm = String(baseMonth).padStart(2, '0');
    const full = getMonthDateRangeISO(baseYear, baseMonth);

    setMonth(baseMonth);
    setYear(baseYear);

    if (preset === 'month') {
      setStartDate(full.startDate);
      setEndDate(full.endDate);
    } else if (preset === 'first_half') {
      setStartDate(`${baseYear}-${mm}-01`);
      setEndDate(`${baseYear}-${mm}-15`);
    } else {
      setStartDate(`${baseYear}-${mm}-16`);
      setEndDate(full.endDate);
    }
  };

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  );

  const isDateRangeValid = useMemo(() => {
    if (!startDate || !endDate) return false;
    if (startDate > endDate) return false;
    try {
      parseDateParts(startDate);
      parseDateParts(endDate);
      return true;
    } catch {
      return false;
    }
  }, [startDate, endDate]);

  const endDateParts = useMemo(() => {
    if (!isDateRangeValid) return { year: curYear, month: curMonth, day: 1 };
    return parseDateParts(endDate);
  }, [isDateRangeValid, endDate, curYear, curMonth]);

  const closingId = useMemo(
    () =>
      selectedClientId && isDateRangeValid
        ? buildPeriodClosingId(selectedClientId, startDate, endDate)
        : '',
    [selectedClientId, isDateRangeValid, startDate, endDate],
  );

  const periodLabel = useMemo(
    () => (isDateRangeValid ? formatClosingPeriodLabel(startDate, endDate) : 'Período inválido'),
    [isDateRangeValid, startDate, endDate],
  );

  const existingClosing = useMemo(
    () => (closingId ? monthlyClosings.find((c) => c.id === closingId) ?? null : null),
    [monthlyClosings, closingId],
  );

  const isFinalized = existingClosing?.status === 'finalized';

  const liveConsolidated = useMemo(() => {
    if (!selectedClientId || !isDateRangeValid) return null;
    return consolidateClosingByPeriod({
      clientId: selectedClientId,
      startDate,
      endDate,
      transactions,
      adjustments: closingAdjustments,
    });
  }, [selectedClientId, isDateRangeValid, startDate, endDate, transactions, closingAdjustments]);

  const periodAdjustments = useMemo(() => {
    if (!selectedClientId || !closingId) return [];
    return closingAdjustments.filter(
      (a) => a.clientId === selectedClientId && a.closingId === closingId,
    );
  }, [closingAdjustments, selectedClientId, closingId]);

  // When finalized, strictly preserve the frozen historical snapshot stored in Firestore
  const activeClosingView: MonthlyClosing | null = useMemo(() => {
    if (!selectedClient || !isDateRangeValid) return null;
    if (isFinalized && existingClosing) {
      return existingClosing;
    }
    if (!liveConsolidated) return null;
    return {
      id: closingId,
      ownerId: user?.uid ?? '',
      closingCode:
        existingClosing?.closingCode ??
        buildPeriodClosingCode(startDate, endDate, selectedClient.id),
      clientId: selectedClient.id,
      clientNameSnapshot: selectedClient.name,
      month: endDateParts.month,
      year: endDateParts.year,
      startDate,
      endDate,
      status: 'open',
      grossSalesCents: liveConsolidated.grossSalesCents,
      additionsCents: liveConsolidated.additionsCents,
      exchangesCents: liveConsolidated.exchangesCents,
      netTotalCents: liveConsolidated.netTotalCents,
      totalSoldQuantity: liveConsolidated.totalSoldQuantity,
      totalExchangedQuantity: liveConsolidated.totalExchangedQuantity,
      salesSummary: liveConsolidated.salesSummary,
      exchangesSummary: liveConsolidated.exchangesSummary,
      dailyTransactionsSnapshot: liveConsolidated.dailyTransactionsSnapshot,
      additionsSnapshot: liveConsolidated.additionsSnapshot,
      finalizedAt: null,
      finalizedByUid: '',
      finalizedByEmail: '',
      reopenedCount: existingClosing?.reopenedCount ?? 0,
      createdAt: existingClosing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
  }, [
    selectedClient,
    isDateRangeValid,
    isFinalized,
    existingClosing,
    liveConsolidated,
    closingId,
    user?.uid,
    startDate,
    endDate,
    endDateParts.month,
    endDateParts.year,
  ]);

  const dailyGroups = useMemo(() => {
    if (!activeClosingView) return [];
    return groupTransactionsByDate(activeClosingView.dailyTransactionsSnapshot);
  }, [activeClosingView]);

  const availableYears = useMemo(() => {
    const set = new Set<number>([curYear, curYear - 1, curYear + 1]);
    for (const tx of transactions) set.add(tx.year);
    for (const c of monthlyClosings) set.add(c.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [curYear, transactions, monthlyClosings]);

  const handleSubmitAddition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient || !isDateRangeValid || isFinalized) return;
    setAddError(null);

    const qty = addType === 'financial_adjustment' ? 1 : Number.parseInt(addQtyStr, 10);
    const priceCents = parseCurrencyToCents(addPriceStr);
    const desc = addDescription.trim();

    if (!desc) {
      setAddError('Informe a descrição da adição ou ajuste.');
      return;
    }
    if (!Number.isInteger(qty) || qty < 1) {
      setAddError('Informe uma quantidade inteira maior que zero.');
      return;
    }
    if (priceCents === null || priceCents <= 0) {
      setAddError('Informe um valor unitário maior que R$ 0,00.');
      return;
    }

    let prodName = '';
    if (addType === 'product_addition') {
      const prod = products.find((p) => p.id === addProductId);
      if (!prod) {
        setAddError('Selecione um produto cadastrado.');
        return;
      }
      prodName = prod.name;
    }

    setBusy(true);
    try {
      await addClosingAdjustment({
        closingId,
        clientId: selectedClient.id,
        month: endDateParts.month,
        year: endDateParts.year,
        type: addType,
        productId: addType === 'product_addition' ? addProductId : '',
        productName: prodName,
        description: desc,
        quantity: qty,
        unitPriceCents: priceCents,
      });
      setAddModalOpen(false);
      setAddProductId('');
      setAddQtyStr('1');
      setAddPriceStr('');
      setAddDescription('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Erro ao salvar adição.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmFinalize = async () => {
    if (!selectedClient || !liveConsolidated) return;
    setBusy(true);
    try {
      await finalizeClosing({
        clientName: selectedClient.name,
        consolidated: liveConsolidated,
        existingClosing,
      });
      setReviewOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao finalizar fechamento.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReopen = async () => {
    if (!existingClosing) return;
    setBusy(true);
    try {
      await reopenClosing(existingClosing);
      setConfirmReopenOpen(false);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao reabrir fechamento.');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfAction = async (mode: 'download' | 'preview' | 'share') => {
    if (!activeClosingView) return;
    setBusy(true);
    try {
      const { doc, blob, filename } = await generateClosingPdf({
        companyName: settings.companyName,
        companyCnpj: settings.cnpj,
        companyAddress: settings.address,
        companyPixKey: settings.pixKey,
        closing: activeClosingView,
      });

      if (mode === 'download') {
        doc.save(filename);
        notify('success', 'PDF do fechamento baixado com sucesso.');
      } else if (mode === 'preview') {
        if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
        const url = URL.createObjectURL(blob);
        setPdfPreviewUrl(url);
        setPdfPreviewFilename(filename);
      } else if (mode === 'share') {
        const file = new File([blob], filename, { type: 'application/pdf' });
        const summaryLines = [
          `Fechamento - ${activeClosingView.clientNameSnapshot}`,
          `Período: ${periodLabel}`,
          `Vendas: ${formatCentsBRL(activeClosingView.grossSalesCents)}`,
        ];
        if (activeClosingView.additionsCents > 0) {
          summaryLines.push(`Adições: + ${formatCentsBRL(activeClosingView.additionsCents)}`);
        }
        if (activeClosingView.exchangesCents > 0) {
          summaryLines.push(`Trocas: - ${formatCentsBRL(activeClosingView.exchangesCents)}`);
        }
        summaryLines.push(`TOTAL A PAGAR: ${formatCentsBRL(activeClosingView.netTotalCents)}`);
        const summaryText = summaryLines.join('\n');

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Fechamento ${activeClosingView.clientNameSnapshot}`,
            text: summaryText,
            files: [file],
          });
          notify('success', 'PDF pronto para compartilhamento.');
        } else {
          doc.save(filename);
          if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(summaryText);
            notify(
              'info',
              'PDF baixado e resumo copiado para a área de transferência (pronto para colar no WhatsApp).',
            );
          } else {
            notify('success', 'PDF baixado para envio manual pelo WhatsApp.');
          }
        }
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Não foi possível gerar o PDF.');
    } finally {
      setBusy(false);
    }
  };

  const parsedAddQty = addType === 'financial_adjustment' ? 1 : Number.parseInt(addQtyStr, 10);
  const parsedAddPrice = parseCurrencyToCents(addPriceStr);
  const previewAddTotal =
    Number.isInteger(parsedAddQty) && parsedAddQty >= 1 && parsedAddPrice !== null
      ? parsedAddQty * parsedAddPrice
      : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Fechamento</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Selecione o cliente e o período desejado (datas personalizadas ou mês inteiro) para consolidar e gerar o PDF.
          </p>
        </div>

        {activeClosingView && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePdfAction('download')}
              className="min-h-[44px] px-4 py-2.5 inline-flex items-center gap-2 rounded-xl bg-brand-800 text-xs sm:text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Baixar PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePdfAction('preview')}
              aria-label="Visualizar PDF"
              className="min-h-[44px] px-3.5 py-2.5 inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Eye className="h-4 w-4" />
              Visualizar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePdfAction('share')}
              aria-label="Compartilhar PDF"
              className="min-h-[44px] px-3.5 py-2.5 inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Share2 className="h-4 w-4" />
              Compartilhar
            </button>
          </div>
        )}
      </div>

      {/* Period & Client Selectors */}
      <section className="rounded-2xl bg-white border border-slate-200/75 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start">
            <button
              type="button"
              onClick={() => handleSwitchMode('custom')}
              className={`min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                periodMode === 'custom'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" />
              Período personalizado
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('month')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                periodMode === 'month'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mês inteiro
            </button>
          </div>

          {periodMode === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400 mr-1 hidden sm:inline">Atalhos:</span>
              <button
                type="button"
                onClick={() => applyQuickPreset('month')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 text-slate-700 font-medium hover:bg-emerald-50 hover:border-brand-700/30 hover:text-brand-900 transition-colors"
              >
                Mês atual
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('first_half')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 text-slate-700 font-medium hover:bg-emerald-50 hover:border-brand-700/30 hover:text-brand-900 transition-colors"
              >
                1ª quinzena (01–15)
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('second_half')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 text-slate-700 font-medium hover:bg-emerald-50 hover:border-brand-700/30 hover:text-brand-900 transition-colors"
              >
                2ª quinzena (16–fim)
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset('last_7')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/80 text-slate-700 font-medium hover:bg-emerald-50 hover:border-brand-700/30 hover:text-brand-900 transition-colors"
              >
                Últimos 7 dias
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
          <div className="sm:col-span-6">
            <label htmlFor="closing-client" className="block text-xs font-semibold text-slate-600 mb-1.5">
              Cliente
            </label>
            <select
              id="closing-client"
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
            >
              <option value="">Selecione um cliente</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {periodMode === 'custom' ? (
            <>
              <div className="sm:col-span-3">
                <label htmlFor="closing-start-date" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Data inicial
                </label>
                <input
                  id="closing-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none tabular-nums"
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="closing-end-date" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Data final
                </label>
                <input
                  id="closing-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const nextEnd = e.target.value;
                    setEndDate(nextEnd);
                    try {
                      const parts = parseDateParts(nextEnd);
                      setMonth(parts.month);
                      setYear(parts.year);
                    } catch {
                      // Ignore incomplete date typing
                    }
                  }}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none tabular-nums"
                />
              </div>
            </>
          ) : (
            <>
              <div className="sm:col-span-3">
                <label htmlFor="closing-month" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Mês
                </label>
                <select
                  id="closing-month"
                  value={month}
                  onChange={(e) => handleSelectMonthYear(Number(e.target.value), year)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                >
                  {MONTH_NAMES_PT.map((label, idx) => (
                    <option key={label} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="closing-year" className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Ano
                </label>
                <select
                  id="closing-year"
                  value={year}
                  onChange={(e) => handleSelectMonthYear(month, Number(e.target.value))}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                >
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>

        {!isDateRangeValid && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-center gap-2"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>
              Período inválido: a data inicial não pode ser maior que a data final.
            </span>
          </div>
        )}
      </section>

      {!selectedClient ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <p className="text-base font-bold text-slate-900">Selecione um cliente para gerar o fechamento</p>
          <p className="mt-1 text-sm text-slate-500">
            Cadastre pelo menos um cliente para visualizar o demonstrativo financeiro do período.
          </p>
        </div>
      ) : !isDateRangeValid || !activeClosingView ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <p className="text-base font-bold text-slate-900">Ajuste as datas do período</p>
          <p className="mt-1 text-sm text-slate-500">
            Escolha uma data inicial anterior ou igual à data final para consolidar os lançamentos.
          </p>
        </div>
      ) : (
        <>
          {/* Status Banner & Primary Financial Hero Summary */}
          <section className="balance-card-gradient rounded-3xl p-6 text-white shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-emerald-100/90 flex flex-wrap items-center gap-x-2">
                  <span className="font-semibold text-white">
                    {isFinalized ? 'FINALIZADO' : 'EM ABERTO'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{periodLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>Código {activeClosingView.closingCode}</span>
                </p>
                <h2 className="mt-1 text-xl sm:text-2xl font-bold">
                  {activeClosingView.clientNameSnapshot}
                </h2>
                {isFinalized && activeClosingView.finalizedAt && (
                  <p className="mt-1 text-xs text-emerald-100/80">
                    Fechado em {formatDateTimeBR(activeClosingView.finalizedAt)} por{' '}
                    {activeClosingView.finalizedByEmail}
                  </p>
                )}
              </div>

              <div className="sm:text-right">
                <p className="text-xs font-medium text-emerald-100/90">Valor líquido final</p>
                <p className="mt-0.5 text-3xl sm:text-4xl font-bold tabular-nums tracking-tight">
                  {formatCentsBRL(activeClosingView.netTotalCents)}
                </p>
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-3 gap-4 text-left sm:text-center">
              <div>
                <p className="text-xs text-emerald-100/80">Vendas brutas</p>
                <p className="mt-0.5 text-base sm:text-lg font-bold tabular-nums">
                  {formatCentsBRL(activeClosingView.grossSalesCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-emerald-100/80">Adições (+)</p>
                <p className="mt-0.5 text-base sm:text-lg font-bold tabular-nums">
                  + {formatCentsBRL(activeClosingView.additionsCents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-emerald-100/80">Trocas (-)</p>
                <p className="mt-0.5 text-base sm:text-lg font-bold tabular-nums text-red-100">
                  - {formatCentsBRL(activeClosingView.exchangesCents)}
                </p>
              </div>
            </div>
          </section>

          {/* Action Bar: Add Products to Closing / Finalize / Reopen */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {!isFinalized ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAddType('product_addition');
                    setAddError(null);
                    setAddModalOpen(true);
                  }}
                  className="min-h-[46px] px-4 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl bg-white border border-brand-700/35 text-sm font-semibold text-brand-900 hover:bg-emerald-50 transition-colors"
                >
                  <Plus className="h-4 w-4" />
                  Adicionar produtos ao fechamento
                </button>

                <button
                  type="button"
                  onClick={() => setReviewOpen(true)}
                  className="min-h-[46px] px-5 py-2.5 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 transition-colors"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Conferir e finalizar fechamento
                </button>
              </>
            ) : (
              <div className="w-full rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs sm:text-sm text-brand-950">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-brand-800" />
                  <span>
                    Período <strong>FINALIZADO</strong> e protegido contra alterações acidentais. Os
                    valores e preços históricos deste fechamento estão congelados.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmReopenOpen(true)}
                  className="min-h-[42px] px-4 py-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Reabrir período
                </button>
              </div>
            )}
          </div>

          {/* 1. CONSOLIDAÇÃO DAS VENDAS */}
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">1. Consolidação das vendas</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Agrupamento por produto e preço unitário histórico aplicado no período
                </p>
              </div>
              <p className="text-sm font-bold text-brand-800 tabular-nums">
                {formatCentsBRL(activeClosingView.grossSalesCents)}
              </p>
            </div>

            {activeClosingView.salesSummary.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                Nenhuma venda registrada entre {formatDateBR(startDate)} e {formatDateBR(endDate)}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 border-b border-slate-100 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 px-5 font-semibold">Produto</th>
                      <th className="py-3 px-4 font-semibold text-right">Quantidade</th>
                      <th className="py-3 px-4 font-semibold text-right">Unitário</th>
                      <th className="py-3 px-5 font-semibold text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeClosingView.salesSummary.map((row, idx) => (
                      <tr key={`${row.productId}_${row.unitPriceCents}_${idx}`}>
                        <td className="py-3.5 px-5 font-medium text-slate-900">{row.productName}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                          {row.quantity} {row.unit}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                          {formatCentsBRL(row.unitPriceCents)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-semibold tabular-nums text-slate-900">
                          {formatCentsBRL(row.totalCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-emerald-50/50 border-t border-slate-200/80">
                    <tr>
                      <td className="py-3 px-5 font-bold text-slate-900">Total bruto das vendas</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-slate-700">
                        {activeClosingView.totalSoldQuantity} itens
                      </td>
                      <td />
                      <td className="py-3 px-5 text-right font-bold tabular-nums text-brand-800">
                        {formatCentsBRL(activeClosingView.grossSalesCents)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* 2. CONSOLIDAÇÃO DAS TROCAS */}
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">2. Consolidação das trocas</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Devoluções descontadas separadamente do total bruto
                </p>
              </div>
              <p className="text-sm font-bold text-red-600 tabular-nums">
                - {formatCentsBRL(activeClosingView.exchangesCents)}
              </p>
            </div>

            {activeClosingView.exchangesSummary.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                Nenhuma troca registrada neste período.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 border-b border-slate-100 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 px-5 font-semibold">Produto</th>
                      <th className="py-3 px-4 font-semibold text-right">Qtd. trocada</th>
                      <th className="py-3 px-4 font-semibold text-right">Unitário</th>
                      <th className="py-3 px-5 font-semibold text-right">Desconto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeClosingView.exchangesSummary.map((row, idx) => (
                      <tr key={`${row.productId}_${row.unitPriceCents}_${idx}`}>
                        <td className="py-3.5 px-5 font-medium text-slate-900">{row.productName}</td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                          {row.quantity} {row.unit}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums text-slate-700">
                          {formatCentsBRL(row.unitPriceCents)}
                        </td>
                        <td className="py-3.5 px-5 text-right font-semibold tabular-nums text-red-600">
                          - {formatCentsBRL(row.totalCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-red-50/50 border-t border-slate-200/80">
                    <tr>
                      <td className="py-3 px-5 font-bold text-red-800">Total de trocas</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-red-700">
                        {activeClosingView.totalExchangedQuantity} itens
                      </td>
                      <td />
                      <td className="py-3 px-5 text-right font-bold tabular-nums text-red-700">
                        - {formatCentsBRL(activeClosingView.exchangesCents)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>

          {/* 3. ADIÇÕES MANUAIS AO FECHAMENTO */}
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  3. Adições manuais ao fechamento
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Quantidades extras e ajustes financeiros somados separadamente ao fechamento
                </p>
              </div>
              <p className="text-sm font-bold text-brand-800 tabular-nums">
                + {formatCentsBRL(activeClosingView.additionsCents)}
              </p>
            </div>

            {activeClosingView.additionsSnapshot.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                Nenhuma adição manual neste fechamento.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeClosingView.additionsSnapshot.map((add) => {
                  const liveAdj = periodAdjustments.find((a) => a.id === add.id);
                  return (
                    <div
                      key={add.id}
                      className="p-4 sm:px-5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {add.type === 'product_addition'
                            ? add.productName
                            : 'Ajuste financeiro manual'}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {add.description}
                          {' · '}
                          <span className="tabular-nums">
                            {add.quantity} × {formatCentsBRL(add.unitPriceCents)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold text-brand-800 tabular-nums">
                          + {formatCentsBRL(add.totalCents)}
                        </span>
                        {!isFinalized && liveAdj && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAdj(liveAdj)}
                            aria-label={`Remover adição ${add.description}`}
                            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. RESUMO POR DATA */}
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">4. Resumo por data</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Conferência cronológica dos lançamentos incluídos em {periodLabel}
              </p>
            </div>

            {dailyGroups.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                Sem movimentações diárias neste período.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {dailyGroups.map((group) => (
                  <div key={group.date} className="p-4 sm:px-5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatDateBR(group.date)}
                      </p>
                      <p className="text-xs font-semibold text-slate-600 tabular-nums">
                        Resultado do dia:{' '}
                        <strong className="text-slate-900">{formatCentsBRL(group.netCents)}</strong>
                      </p>
                    </div>
                    <div className="space-y-1 pl-2 border-l border-slate-200">
                      {group.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 text-xs sm:text-sm"
                        >
                          <span className="text-slate-600 truncate">
                            <strong
                              className={
                                item.type === 'exchange' ? 'text-red-600' : 'text-brand-800'
                              }
                            >
                              {item.type === 'exchange' ? 'Troca' : 'Venda'}
                            </strong>{' '}
                            · {item.productName} ({item.quantity} {item.unit} ×{' '}
                            {formatCentsBRL(item.unitPriceCents)})
                          </span>
                          <span
                            className={`font-semibold tabular-nums whitespace-nowrap ${
                              item.type === 'exchange' ? 'text-red-600' : 'text-slate-900'
                            }`}
                          >
                            {item.type === 'exchange' ? '- ' : '+ '}
                            {formatCentsBRL(item.totalCents)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 5. RESUMO FINANCEIRO FINAL */}
          <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">5. Resumo financeiro final</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Valor bruto das vendas</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatCentsBRL(activeClosingView.grossSalesCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">(+) Adições ao fechamento</span>
                <span className="font-semibold tabular-nums text-brand-800">
                  + {formatCentsBRL(activeClosingView.additionsCents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">(-) Total das trocas</span>
                <span className="font-semibold tabular-nums text-red-600">
                  - {formatCentsBRL(activeClosingView.exchangesCents)}
                </span>
              </div>
              <div className="pt-3 mt-3 border-t border-slate-200 flex items-center justify-between">
                <span className="text-base font-bold text-slate-900">TOTAL LÍQUIDO FINAL</span>
                <span className="text-2xl font-bold tabular-nums text-brand-800">
                  {formatCentsBRL(activeClosingView.netTotalCents)}
                </span>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Modal: Adicionar produtos / ajuste financeiro ao fechamento */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-closing-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="add-closing-title" className="text-lg font-bold text-slate-900">
                Adicionar ao fechamento
              </h2>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Fechar modal de adição"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAddition} className="mt-4 space-y-4">
              <div className="inline-flex w-full p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setAddType('product_addition')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    addType === 'product_addition'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Produto extra
                </button>
                <button
                  type="button"
                  onClick={() => setAddType('financial_adjustment')}
                  className={`flex-1 min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                    addType === 'financial_adjustment'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Ajuste financeiro manual
                </button>
              </div>

              {addType === 'product_addition' && (
                <div>
                  <label htmlFor="add-prod" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Produto *
                  </label>
                  <select
                    id="add-prod"
                    required
                    value={addProductId}
                    onChange={(e) => setAddProductId(e.target.value)}
                    className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Selecione um produto</option>
                    {products.map((p) => {
                      const price = selectedClientId
                        ? getClientProductPriceCents(clientPrices, selectedClientId, p.id)
                        : null;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {price !== null ? ` — ${formatCentsBRL(price)}` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3.5">
                {addType === 'product_addition' && (
                  <div>
                    <label htmlFor="add-qty" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Quantidade *
                    </label>
                    <input
                      id="add-qty"
                      type="number"
                      min={1}
                      required
                      value={addQtyStr}
                      onChange={(e) => setAddQtyStr(e.target.value)}
                      className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-semibold tabular-nums"
                    />
                  </div>
                )}

                <div className={addType === 'financial_adjustment' ? 'col-span-2' : ''}>
                  <label htmlFor="add-price" className="block text-sm font-medium text-slate-700 mb-1.5">
                    {addType === 'product_addition' ? 'Valor unitário (R$) *' : 'Valor do ajuste (R$) *'}
                  </label>
                  <input
                    id="add-price"
                    type="text"
                    inputMode="decimal"
                    required
                    value={addPriceStr}
                    onChange={(e) => setAddPriceStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-semibold text-right tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="add-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Descrição obrigatória *
                </label>
                <input
                  id="add-desc"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.adjustmentDescriptionMax}
                  value={addDescription}
                  onChange={(e) => setAddDescription(e.target.value)}
                  placeholder={
                    addType === 'product_addition'
                      ? 'Ex.: Adição referente ao período'
                      : 'Ex.: Ajuste financeiro de entrega especial'
                  }
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm"
                />
              </div>

              {previewAddTotal !== null && (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 px-4 py-3 flex items-center justify-between text-sm">
                  <span className="text-brand-900 font-medium">Valor a ser somado</span>
                  <span className="font-bold text-brand-800 tabular-nums">
                    + {formatCentsBRL(previewAddTotal)}
                  </span>
                </div>
              )}

              {addError && (
                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                  {addError}
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                >
                  {busy ? 'Salvando...' : 'Adicionar ao fechamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tela de Conferência Antes de Concluir o Fechamento */}
      {reviewOpen && activeClosingView && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-closing-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 id="review-closing-title" className="text-lg font-bold text-slate-900">
                  Conferência do fechamento
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeClosingView.clientNameSnapshot} · {periodLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewOpen(false)}
                aria-label="Fechar conferência"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Produtos vendidos ({activeClosingView.totalSoldQuantity} un)
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatCentsBRL(activeClosingView.grossSalesCents)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Adições manuais ({activeClosingView.additionsSnapshot.length})
                  </span>
                  <span className="font-semibold tabular-nums text-brand-800">
                    + {formatCentsBRL(activeClosingView.additionsCents)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    Trocas descontadas ({activeClosingView.totalExchangedQuantity} un)
                  </span>
                  <span className="font-semibold tabular-nums text-red-600">
                    - {formatCentsBRL(activeClosingView.exchangesCents)}
                  </span>
                </div>
                <div className="pt-2.5 mt-2.5 border-t border-slate-200 flex justify-between items-center">
                  <span className="font-bold text-slate-900">Valor líquido final</span>
                  <span className="text-xl font-bold tabular-nums text-brand-800">
                    {formatCentsBRL(activeClosingView.netTotalCents)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                Ao confirmar, o fechamento do período <strong>{periodLabel}</strong> será salvo com
                status <strong>FINALIZADO</strong>, preservando os valores e preços históricos e
                bloqueando alterações acidentais nestas datas.
              </p>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setReviewOpen(false)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Voltar e revisar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleConfirmFinalize}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                >
                  {busy ? 'Finalizando...' : 'Confirmar e finalizar fechamento'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* In-App PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-3 sm:p-6"
        >
          <div className="w-full max-w-4xl h-[88vh] rounded-2xl bg-white shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-brand-800 shrink-0" />
                <h2 id="pdf-preview-title" className="text-sm font-bold text-slate-900 truncate">
                  {pdfPreviewFilename}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={pdfPreviewUrl}
                  download={pdfPreviewFilename}
                  className="min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar PDF
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  aria-label="Fechar pré-visualização"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            <iframe
              title="Pré-visualização do fechamento em PDF"
              src={pdfPreviewUrl}
              className="flex-1 w-full bg-slate-100"
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmReopenOpen}
        title="Reabrir fechamento finalizado?"
        description="A reabertura desbloqueará o período para correções e será registrada no histórico de auditoria. O fechamento anterior não será apagado."
        confirmLabel="Confirmar reabertura"
        tone="primary"
        busy={busy}
        onConfirm={handleConfirmReopen}
        onCancel={() => setConfirmReopenOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(confirmDeleteAdj)}
        title="Remover adição do fechamento?"
        description={
          confirmDeleteAdj
            ? `Deseja remover "${confirmDeleteAdj.description}" (+ ${formatCentsBRL(confirmDeleteAdj.totalCents)}) deste fechamento?`
            : ''
        }
        confirmLabel="Remover"
        tone="danger"
        busy={busy}
        onConfirm={async () => {
          if (!confirmDeleteAdj) return;
          setBusy(true);
          try {
            await removeClosingAdjustment(confirmDeleteAdj);
            setConfirmDeleteAdj(null);
          } finally {
            setBusy(false);
          }
        }}
        onCancel={() => setConfirmDeleteAdj(null)}
      />
    </div>
  );
}
