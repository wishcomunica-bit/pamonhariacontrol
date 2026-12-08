import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Edit2,
  Lock,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { Client, FIELD_LIMITS, Transaction, TransactionType } from '../types/domain';
import {
  calculateLineTotalCents,
  centsToInputString,
  formatCentsBRL,
  formatClosingPeriodLabel,
  formatDateBR,
  formatSignedCentsBRL,
  getClientProductPriceCents,
  getClosingDateRange,
  getCurrentMonthYearSaoPaulo,
  getTodaySaoPauloISO,
  isDateLockedByClosing,
  parseCurrencyToCents,
  parseDateParts,
} from '../utils/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface ClientTransactionsPanelProps {
  client: Client;
  openNewSignal?: number;
  onSwitchToPrices: () => void;
}

interface DraftLineItem {
  tempId: string;
  productId: string;
  productName: string;
  unit: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
  notes: string;
}

export function ClientTransactionsPanel({
  client,
  openNewSignal = 0,
  onSwitchToPrices,
}: ClientTransactionsPanelProps) {
  const {
    products,
    clientPrices,
    transactions,
    monthlyClosings,
    addTransactionsBatch,
    editTransaction,
    removeTransaction,
    notify,
  } = useApp();

  const { month: curMonth, year: curYear } = useMemo(() => getCurrentMonthYearSaoPaulo(), []);
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);

  // Inline composer state (strictly bound to `client.id`)
  const [formOpen, setFormOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('sale');
  const [date, setDate] = useState(() => getTodaySaoPauloISO());
  const [productId, setProductId] = useState('');
  const [quantityStr, setQuantityStr] = useState('1');
  const [priceOverrideStr, setPriceOverrideStr] = useState('');
  const [notes, setNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftLineItem[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit modal state
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editQty, setEditQty] = useState('1');
  const [editPrice, setEditPrice] = useState('');
  const [editType, setEditType] = useState<TransactionType>('sale');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Delete confirmation
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<Transaction | null>(null);

  // Filters
  const [periodMode, setPeriodMode] = useState<'month' | 'all' | 'range'>('month');
  const [rangeStart, setRangeStart] = useState(() => getTodaySaoPauloISO());
  const [rangeEnd, setRangeEnd] = useState(() => getTodaySaoPauloISO());
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (openNewSignal > 0) {
      setFormOpen(true);
      setDate(getTodaySaoPauloISO());
      setDraftLines([]);
      setFormError(null);
    }
  }, [openNewSignal]);

  // Reset form drafts if client changes
  useEffect(() => {
    setDraftLines([]);
    setProductId('');
    setQuantityStr('1');
    setPriceOverrideStr('');
    setNotes('');
    setFormError(null);
  }, [client.id]);

  // Auto-populate unit price from this client's price table
  const configuredPriceCents = useMemo(() => {
    if (!productId) return null;
    return getClientProductPriceCents(clientPrices, client.id, productId);
  }, [clientPrices, client.id, productId]);

  useEffect(() => {
    if (configuredPriceCents !== null) {
      setPriceOverrideStr(centsToInputString(configuredPriceCents));
    } else {
      setPriceOverrideStr('');
    }
  }, [configuredPriceCents, client.id, productId]);

  // Date-level lock check against finalized closings for this client
  const lockedClosing = useMemo(() => {
    if (!date) return null;
    return isDateLockedByClosing(monthlyClosings, client.id, date);
  }, [client.id, date, monthlyClosings]);

  const parsedQty = Number.parseInt(quantityStr, 10);
  const parsedPriceCents = parseCurrencyToCents(priceOverrideStr);
  const previewLineTotal =
    Number.isInteger(parsedQty) && parsedQty >= 1 && parsedPriceCents !== null
      ? parsedQty * parsedPriceCents
      : null;

  const draftBatchTotal = useMemo(() => {
    const base = draftLines.reduce((acc, item) => acc + item.totalCents, 0);
    return base + (previewLineTotal ?? 0);
  }, [draftLines, previewLineTotal]);

  const buildCurrentLine = (): DraftLineItem | null => {
    if (lockedClosing) {
      const range = getClosingDateRange(lockedClosing);
      setFormError(
        `A data ${formatDateBR(date)} pertence ao fechamento finalizado (${formatClosingPeriodLabel(range.startDate, range.endDate)}). Reabra o fechamento para alterar.`,
      );
      return null;
    }
    if (!productId) {
      setFormError('Selecione um produto.');
      return null;
    }
    const product = products.find((p) => p.id === productId);
    if (!product) {
      setFormError('Produto selecionado não encontrado.');
      return null;
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setFormError('Informe uma quantidade inteira maior que zero.');
      return null;
    }
    if (parsedPriceCents === null) {
      setFormError(
        'Este produto ainda não possui preço na tabela deste cliente. Informe o valor unitário ou configure na tabela de preços.',
      );
      return null;
    }

    const totalCents = calculateLineTotalCents(parsedQty, parsedPriceCents);
    return {
      tempId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      quantity: parsedQty,
      unitPriceCents: parsedPriceCents,
      totalCents,
      notes: notes.trim(),
    };
  };

  const handleAddDraftItem = () => {
    setFormError(null);
    const line = buildCurrentLine();
    if (!line) return;
    setDraftLines((prev) => [...prev, line]);
    setProductId('');
    setQuantityStr('1');
    setPriceOverrideStr('');
    setNotes('');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (lockedClosing) {
      setFormError('Esta data está bloqueada por um fechamento finalizado.');
      return;
    }

    let itemsToSave = [...draftLines];
    if (productId) {
      const currentLine = buildCurrentLine();
      if (!currentLine) return;
      itemsToSave = [...itemsToSave, currentLine];
    }

    if (itemsToSave.length === 0) {
      setFormError('Selecione pelo menos um produto e quantidade para registrar.');
      return;
    }

    setBusy(true);
    try {
      await addTransactionsBatch(
        itemsToSave.map((item) => ({
          clientId: client.id,
          productId: item.productId,
          productNameSnapshot: item.productName,
          unitSnapshot: item.unit,
          date,
          quantity: item.quantity,
          unitPriceCents: item.unitPriceCents,
          type: txType,
          notes: item.notes,
        })),
      );
      setDraftLines([]);
      setProductId('');
      setQuantityStr('1');
      setPriceOverrideStr('');
      setNotes('');
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (tx: Transaction) => {
    const locked = isDateLockedByClosing(monthlyClosings, client.id, tx.date);
    if (locked) {
      const range = getClosingDateRange(locked);
      notify(
        'error',
        `O fechamento de ${formatClosingPeriodLabel(range.startDate, range.endDate)} está FINALIZADO. Reabra o período para editar.`,
      );
      return;
    }
    setEditingTx(tx);
    setEditDate(tx.date);
    setEditQty(String(tx.quantity));
    setEditPrice(centsToInputString(tx.unitPriceCents));
    setEditType(tx.type);
    setEditNotes(tx.notes);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;
    setEditError(null);

    const qty = Number.parseInt(editQty, 10);
    const priceCents = parseCurrencyToCents(editPrice);
    if (!Number.isInteger(qty) || qty < 1) {
      setEditError('Informe uma quantidade inteira maior que zero.');
      return;
    }
    if (priceCents === null) {
      setEditError('Informe um preço unitário válido.');
      return;
    }
    try {
      parseDateParts(editDate);
      const targetLocked = isDateLockedByClosing(monthlyClosings, client.id, editDate);
      if (targetLocked) {
        setEditError('A data informada pertence a um fechamento já finalizado.');
        return;
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Data inválida.');
      return;
    }

    setBusy(true);
    try {
      await editTransaction(editingTx.id, {
        productId: editingTx.productId,
        productNameSnapshot: editingTx.productNameSnapshot,
        unitSnapshot: editingTx.unitSnapshot,
        date: editDate,
        quantity: qty,
        unitPriceCents: priceCents,
        type: editType,
        notes: editNotes.trim(),
      });
      setEditingTx(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar lançamento.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTx) return;
    const locked = isDateLockedByClosing(monthlyClosings, client.id, confirmDeleteTx.date);
    if (locked) {
      notify('error', 'Não é possível excluir lançamentos de um período finalizado.');
      setConfirmDeleteTx(null);
      return;
    }
    setBusy(true);
    try {
      await removeTransaction(confirmDeleteTx);
      setConfirmDeleteTx(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    } finally {
      setBusy(false);
    }
  };

  const clientTransactions = useMemo(
    () =>
      transactions
        .filter((tx) => tx.clientId === client.id)
        .sort((a, b) =>
          a.date !== b.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt,
        ),
    [transactions, client.id],
  );

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientTransactions.filter((tx) => {
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (periodMode === 'month' && (tx.month !== curMonth || tx.year !== curYear)) return false;
      if (periodMode === 'range') {
        if (rangeStart && tx.date < rangeStart) return false;
        if (rangeEnd && tx.date > rangeEnd) return false;
      }
      if (!q) return true;
      return (
        tx.productNameSnapshot.toLowerCase().includes(q) ||
        tx.notes.toLowerCase().includes(q) ||
        formatDateBR(tx.date).includes(q)
      );
    });
  }, [clientTransactions, filterType, periodMode, curMonth, curYear, rangeStart, rangeEnd, search]);

  const filteredTotals = useMemo(() => {
    let sales = 0;
    let exchanges = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'sale') sales += tx.totalCents;
      else exchanges += tx.totalCents;
    }
    return { sales, exchanges, net: sales - exchanges };
  }, [filteredTransactions]);

  return (
    <div className="space-y-4">
      {/* Inline Composer */}
      {formOpen && (
        <section
          aria-label={`Novo lançamento para ${client.name}`}
          className="rounded-2xl bg-white border border-brand-700/25 p-5 sm:p-6 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Novo lançamento — {client.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Os preços unitários são puxados automaticamente da tabela deste cliente.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start">
              <button
                type="button"
                onClick={() => setTxType('sale')}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  txType === 'sale'
                    ? 'bg-brand-800 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Venda (+)
              </button>
              <button
                type="button"
                onClick={() => setTxType('exchange')}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  txType === 'exchange'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Troca (-)
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveEntry} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
              <div className="sm:col-span-3">
                <label htmlFor="cli-tx-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Data *
                </label>
                <input
                  id="cli-tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div className="sm:col-span-4">
                <label htmlFor="cli-tx-product" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Produto *
                </label>
                <select
                  id="cli-tx-product"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                >
                  <option value="">Selecione um produto</option>
                  {activeProducts.map((p) => {
                    const price = getClientProductPriceCents(clientPrices, client.id, p.id);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.unit})
                        {price !== null ? ` — ${formatCentsBRL(price)}` : ' — sem preço'}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="cli-tx-qty" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Qtd. *
                </label>
                <input
                  id="cli-tx-qty"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={quantityStr}
                  onChange={(e) => setQuantityStr(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="cli-tx-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Unitário (R$) *
                </label>
                <input
                  id="cli-tx-price"
                  type="text"
                  inputMode="decimal"
                  value={priceOverrideStr}
                  onChange={(e) => setPriceOverrideStr(e.target.value)}
                  placeholder="0,00"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
            </div>

            {lockedClosing && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  A data <strong>{formatDateBR(date)}</strong> já pertence a um fechamento{' '}
                  <strong>FINALIZADO</strong> ({formatClosingPeriodLabel(getClosingDateRange(lockedClosing).startDate, getClosingDateRange(lockedClosing).endDate)}).
                  Reabra o fechamento se precisar lançar nessa data.
                </span>
              </div>
            )}

            {productId && configuredPriceCents === null && (
              <p className="text-xs text-amber-700">
                Este produto ainda não tem preço fixado para {client.name}. Informe o valor acima ou{' '}
                <button
                  type="button"
                  onClick={onSwitchToPrices}
                  className="underline font-semibold text-brand-800"
                >
                  configure na tabela de preços
                </button>
                .
              </p>
            )}

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <label htmlFor="cli-tx-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Observação (opcional)
                </label>
                <input
                  id="cli-tx-notes"
                  type="text"
                  maxLength={FIELD_LIMITS.txNotesMax}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={txType === 'exchange' ? 'Ex.: Devolução / avaria' : 'Ex.: Entrega da manhã'}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <button
                type="button"
                disabled={!productId || Boolean(lockedClosing)}
                onClick={handleAddDraftItem}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-brand-700/30 bg-emerald-50/70 text-xs font-semibold text-brand-900 hover:bg-emerald-100/70 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                + Adicionar outro item
              </button>
            </div>

            {draftLines.length > 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Itens na fila para {formatDateBR(date)} ({draftLines.length})
                </p>
                <div className="divide-y divide-slate-200/70">
                  {draftLines.map((line) => (
                    <div key={line.tempId} className="py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{line.productName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {line.quantity} {line.unit} × {formatCentsBRL(line.unitPriceCents)}
                          {line.notes ? ` · ${line.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`font-bold tabular-nums ${txType === 'exchange' ? 'text-red-600' : 'text-brand-800'}`}>
                          {formatSignedCentsBRL(line.totalCents, txType)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDraftLines((prev) => prev.filter((x) => x.tempId !== line.tempId))}
                          aria-label={`Remover ${line.productName} da lista`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {formError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                {formError}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">
                  {txType === 'exchange' ? 'Total descontado (troca)' : 'Total do lançamento'}
                </p>
                <p className={`text-xl font-bold tabular-nums ${txType === 'exchange' ? 'text-red-600' : 'text-brand-800'}`}>
                  {txType === 'exchange' && draftBatchTotal > 0 ? '- ' : ''}
                  {formatCentsBRL(draftBatchTotal)}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy || Boolean(lockedClosing)}
                  className={`min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                    txType === 'exchange'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-brand-800 hover:bg-brand-900'
                  }`}
                >
                  {busy ? 'Salvando...' : txType === 'exchange' ? 'Salvar troca' : 'Salvar venda'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Filter & Summary Bar */}
      <section className="rounded-2xl bg-white border border-slate-200/75 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              {(
                [
                  { id: 'month', label: 'Mês atual' },
                  { id: 'all', label: 'Todos' },
                  { id: 'range', label: 'Por datas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodMode(opt.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    periodMode === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'sale', label: 'Vendas' },
                  { id: 'exchange', label: 'Trocas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterType(opt.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    filterType === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {!formOpen && (
            <button
              type="button"
              onClick={() => {
                setFormOpen(true);
                setFormError(null);
              }}
              className="min-h-[40px] px-4 py-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Lançar venda / troca
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
          <div className={`relative ${periodMode === 'range' ? 'sm:col-span-6' : 'sm:col-span-12'}`}>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Pesquisar lançamentos deste cliente"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por produto, data ou observação..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
            />
          </div>

          {periodMode === 'range' && (
            <>
              <div className="sm:col-span-3">
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="date"
                  aria-label="Data final"
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-slate-100 text-xs tabular-nums">
          <span className="text-slate-500">
            Vendas: <strong className="text-brand-800">{formatCentsBRL(filteredTotals.sales)}</strong>
          </span>
          <span className="text-slate-500">
            Trocas: <strong className="text-red-600">- {formatCentsBRL(filteredTotals.exchanges)}</strong>
          </span>
          <span className="text-slate-700 font-semibold">
            Líquido: <strong className="text-slate-900">{formatCentsBRL(filteredTotals.net)}</strong>
          </span>
        </div>
      </section>

      {/* Transactions List */}
      <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Nenhum lançamento encontrado neste recorte
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Registre vendas ou trocas diretamente para {client.name} usando o botão acima.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => {
              const isExchange = tx.type === 'exchange';
              const locked = Boolean(isDateLockedByClosing(monthlyClosings, client.id, tx.date));

              return (
                <div
                  key={tx.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        isExchange ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-brand-700'
                      }`}
                    >
                      {isExchange ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {tx.productNameSnapshot}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5">
                        <span className={isExchange ? 'text-red-600 font-semibold' : 'text-brand-800 font-semibold'}>
                          {isExchange ? 'Troca' : 'Venda'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {tx.quantity} {tx.unitSnapshot} × {formatCentsBRL(tx.unitPriceCents)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{formatDateBR(tx.date)}</span>
                        {locked && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                              <Lock className="h-3 w-3" /> Fechado
                            </span>
                          </>
                        )}
                      </p>
                      {tx.notes && <p className="mt-0.5 text-xs text-slate-400">{tx.notes}</p>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <p
                      className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                        isExchange ? 'text-red-600' : 'text-brand-700'
                      }`}
                    >
                      {formatSignedCentsBRL(tx.totalCents, tx.type)}
                    </p>

                    {!locked && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(tx)}
                          aria-label={`Editar lançamento de ${tx.productNameSnapshot}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTx(tx)}
                          aria-label={`Excluir lançamento de ${tx.productNameSnapshot}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Modal */}
      {editingTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-client-tx-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="edit-client-tx-title" className="text-base font-bold text-slate-900">
                Editar lançamento
              </h2>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                aria-label="Fechar edição"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <p className="text-xs text-slate-500">
                {client.name} · <strong className="text-slate-800">{editingTx.productNameSnapshot}</strong>
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-cli-tx-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo
                  </label>
                  <select
                    id="edit-cli-tx-type"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as TransactionType)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm"
                  >
                    <option value="sale">Venda (+)</option>
                    <option value="exchange">Troca (-)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-cli-tx-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Data
                  </label>
                  <input
                    id="edit-cli-tx-date"
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-cli-tx-qty" className="block text-xs font-medium text-slate-700 mb-1">
                    Quantidade
                  </label>
                  <input
                    id="edit-cli-tx-qty"
                    type="number"
                    min={1}
                    required
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-cli-tx-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Unitário (R$)
                  </label>
                  <input
                    id="edit-cli-tx-price"
                    type="text"
                    inputMode="decimal"
                    required
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-right tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="edit-cli-tx-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Observação
                </label>
                <input
                  id="edit-cli-tx-notes"
                  type="text"
                  maxLength={FIELD_LIMITS.txNotesMax}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm"
                />
              </div>

              {editError && (
                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {editError}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                >
                  {busy ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteTx)}
        title="Excluir lançamento?"
        description={
          confirmDeleteTx
            ? `Tem certeza que deseja excluir ${confirmDeleteTx.type === 'exchange' ? 'a troca' : 'a venda'} de ${confirmDeleteTx.quantity} ${confirmDeleteTx.unitSnapshot} de ${confirmDeleteTx.productNameSnapshot} (${formatCentsBRL(confirmDeleteTx.totalCents)}) em ${formatDateBR(confirmDeleteTx.date)}?`
            : ''
        }
        confirmLabel="Excluir"
        tone="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteTx(null)}
      />
    </div>
  );
}
