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
import { FIELD_LIMITS, MONTH_NAMES_PT, Transaction, TransactionType } from '../types/domain';
import {
  calculateLineTotalCents,
  centsToInputString,
  formatCentsBRL,
  formatDateBR,
  formatSignedCentsBRL,
  getClientProductPriceCents,
  getCurrentMonthYearSaoPaulo,
  getTodaySaoPauloISO,
  isPeriodLockedByClosing,
  parseCurrencyToCents,
  parseDateParts,
} from '../utils/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface TransactionsViewProps {
  openNewSignal?: number;
  initialClientId?: string | null;
  onGoToClientPrices: (clientId: string) => void;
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

export function TransactionsView({
  openNewSignal = 0,
  initialClientId = null,
  onGoToClientPrices,
}: TransactionsViewProps) {
  const {
    clients,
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
  const activeClients = useMemo(() => clients.filter((c) => c.status === 'active'), [clients]);
  const activeProducts = useMemo(() => products.filter((p) => p.status === 'active'), [products]);

  // Entry form state
  const [formOpen, setFormOpen] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('sale');
  const [clientId, setClientId] = useState('');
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

  // List filters
  const [filterClientId, setFilterClientId] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [filterMonth, setFilterMonth] = useState<number>(curMonth);
  const [filterYear, setFilterYear] = useState<number>(curYear);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (openNewSignal > 0) {
      setFormOpen(true);
      setDate(getTodaySaoPauloISO());
      setDraftLines([]);
      setFormError(null);
      if (initialClientId) {
        setClientId(initialClientId);
      } else if (!clientId && activeClients.length > 0) {
        setClientId(activeClients[0].id);
      }
    }
  }, [openNewSignal, initialClientId]);

  useEffect(() => {
    if (initialClientId) {
      setClientId(initialClientId);
      setFilterClientId(initialClientId);
    }
  }, [initialClientId]);

  // Auto-populate unit price whenever client or product changes
  const configuredPriceCents = useMemo(() => {
    if (!clientId || !productId) return null;
    return getClientProductPriceCents(clientPrices, clientId, productId);
  }, [clientPrices, clientId, productId]);

  useEffect(() => {
    if (configuredPriceCents !== null) {
      setPriceOverrideStr(centsToInputString(configuredPriceCents));
    } else {
      setPriceOverrideStr('');
    }
  }, [configuredPriceCents, clientId, productId]);

  // Check if selected date falls inside a finalized closing
  const lockedClosing = useMemo(() => {
    if (!clientId || !date) return null;
    try {
      const { year, month } = parseDateParts(date);
      return isPeriodLockedByClosing(monthlyClosings, clientId, year, month);
    } catch {
      return null;
    }
  }, [clientId, date, monthlyClosings]);

  const parsedQty = Number.parseInt(quantityStr, 10);
  const parsedPriceCents = parseCurrencyToCents(priceOverrideStr);
  const previewLineTotal =
    Number.isInteger(parsedQty) && parsedQty >= 1 && parsedPriceCents !== null
      ? parsedQty * parsedPriceCents
      : null;

  const clientNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clients) map.set(c.id, c.name);
    return map;
  }, [clients]);

  const buildCurrentLine = (): DraftLineItem | null => {
    if (!clientId) {
      setFormError('Selecione um cliente antes de lançar.');
      return null;
    }
    if (lockedClosing) {
      setFormError(
        `O período ${String(lockedClosing.month).padStart(2, '0')}/${lockedClosing.year} deste cliente já está FINALIZADO. Reabra o fechamento se precisar alterar.`,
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
        'Este produto ainda não possui preço na tabela deste cliente. Informe o valor unitário ou configure na tabela do cliente.',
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

    if (!clientId) {
      setFormError('Selecione um cliente.');
      return;
    }
    if (lockedClosing) {
      setFormError('Este período está finalizado e bloqueado contra novos lançamentos.');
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
          clientId,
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
    const locked = isPeriodLockedByClosing(monthlyClosings, tx.clientId, tx.year, tx.month);
    if (locked) {
      notify(
        'error',
        `O fechamento de ${String(tx.month).padStart(2, '0')}/${tx.year} está FINALIZADO. Reabra o período para editar este lançamento.`,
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
      const { year, month } = parseDateParts(editDate);
      const targetLocked = isPeriodLockedByClosing(monthlyClosings, editingTx.clientId, year, month);
      if (targetLocked) {
        setEditError('A data informada pertence a um período já finalizado.');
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
    const locked = isPeriodLockedByClosing(
      monthlyClosings,
      confirmDeleteTx.clientId,
      confirmDeleteTx.year,
      confirmDeleteTx.month,
    );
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

  const availableYears = useMemo(() => {
    const set = new Set<number>([curYear, curYear - 1, curYear + 1]);
    for (const tx of transactions) set.add(tx.year);
    return Array.from(set).sort((a, b) => b - a);
  }, [transactions, curYear]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filterClientId !== 'all' && tx.clientId !== filterClientId) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (filterMonth > 0 && tx.month !== filterMonth) return false;
      if (filterYear > 0 && tx.year !== filterYear) return false;
      if (!q) return true;
      const clientName = (clientNameMap.get(tx.clientId) ?? '').toLowerCase();
      return (
        clientName.includes(q) ||
        tx.productNameSnapshot.toLowerCase().includes(q) ||
        tx.notes.toLowerCase().includes(q)
      );
    });
  }, [transactions, filterClientId, filterType, filterMonth, filterYear, search, clientNameMap]);

  const filteredTotals = useMemo(() => {
    let sales = 0;
    let exchanges = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'sale') sales += tx.totalCents;
      else exchanges += tx.totalCents;
    }
    return { sales, exchanges, net: sales - exchanges };
  }, [filteredTransactions]);

  const draftBatchTotal = useMemo(() => {
    const base = draftLines.reduce((acc, item) => acc + item.totalCents, 0);
    return base + (previewLineTotal ?? 0);
  }, [draftLines, previewLineTotal]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Lançamentos diários</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Registre vendas e trocas com cálculo automático pelo preço individual do cliente.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormOpen((v) => !v);
            setFormError(null);
            if (!clientId && activeClients.length > 0) setClientId(activeClients[0].id);
          }}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {formOpen ? 'Fechar formulário' : 'Novo lançamento'}
        </button>
      </div>

      {/* Inline Entry Composer */}
      {formOpen && (
        <section
          aria-label="Formulário de novo lançamento"
          className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Registrar movimentação</h2>

            {/* Segmented Venda / Troca selector */}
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="tx-client" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Cliente *
                </label>
                <select
                  id="tx-client"
                  required
                  value={clientId}
                  onChange={(e) => {
                    setClientId(e.target.value);
                    setDraftLines([]);
                    setFormError(null);
                  }}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                >
                  <option value="">Selecione um cliente</option>
                  {activeClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="tx-date" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Data da movimentação *
                </label>
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 tabular-nums focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
            </div>

            {lockedClosing && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900">
                <Lock className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  O fechamento de{' '}
                  <strong>
                    {String(lockedClosing.month).padStart(2, '0')}/{lockedClosing.year}
                  </strong>{' '}
                  para este cliente já está <strong>FINALIZADO</strong>. Para inserir novos
                  lançamentos nesse mês, reabra o fechamento na seção Fechamento Mensal.
                </span>
              </div>
            )}

            {/* Product + Quantity + Unit Price */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
              <div className="sm:col-span-5">
                <label htmlFor="tx-product" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Produto *
                </label>
                <select
                  id="tx-product"
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                >
                  <option value="">Selecione um produto</option>
                  {activeProducts.map((p) => {
                    const price = clientId ? getClientProductPriceCents(clientPrices, clientId, p.id) : null;
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.unit})
                        {price !== null ? ` — ${formatCentsBRL(price)}` : ' — sem preço na tabela'}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="tx-qty" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Quantidade *
                </label>
                <input
                  id="tx-qty"
                  type="number"
                  min={1}
                  step={1}
                  inputMode="numeric"
                  value={quantityStr}
                  onChange={(e) => setQuantityStr(e.target.value)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-semibold tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div className="sm:col-span-3">
                <label htmlFor="tx-price" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Unitário (R$) *
                </label>
                <input
                  id="tx-price"
                  type="text"
                  inputMode="decimal"
                  value={priceOverrideStr}
                  onChange={(e) => setPriceOverrideStr(e.target.value)}
                  placeholder="0,00"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  disabled={!productId || Boolean(lockedClosing)}
                  onClick={handleAddDraftItem}
                  className="w-full min-h-[46px] rounded-xl border border-brand-700/30 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-brand-900 hover:bg-emerald-100/70 disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  + Adicionar item
                </button>
              </div>
            </div>

            {clientId && productId && configuredPriceCents === null && (
              <p className="text-xs text-amber-700">
                Este produto ainda não tem preço fixado na tabela deste cliente. Você pode digitar o
                valor acima ou{' '}
                <button
                  type="button"
                  onClick={() => onGoToClientPrices(clientId)}
                  className="underline font-semibold text-brand-800"
                >
                  configurar a tabela de preços do cliente
                </button>
                .
              </p>
            )}

            <div>
              <label htmlFor="tx-notes" className="block text-sm font-medium text-slate-700 mb-1.5">
                Observação (opcional)
              </label>
              <input
                id="tx-notes"
                type="text"
                maxLength={FIELD_LIMITS.txNotesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={
                  txType === 'exchange'
                    ? 'Ex.: Produto devolvido / avaria'
                    : 'Ex.: Entrega da manhã'
                }
                className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            {/* Queued Multiple Items for Same Day */}
            {draftLines.length > 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Itens adicionados para {formatDateBR(date)} ({draftLines.length})
                </p>
                <div className="divide-y divide-slate-200/70">
                  {draftLines.map((line) => (
                    <div
                      key={line.tempId}
                      className="py-2 flex items-center justify-between gap-3 text-xs sm:text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{line.productName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {line.quantity} {line.unit} × {formatCentsBRL(line.unitPriceCents)}
                          {line.notes ? ` · ${line.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-bold tabular-nums ${
                            txType === 'exchange' ? 'text-red-600' : 'text-brand-800'
                          }`}
                        >
                          {formatSignedCentsBRL(line.totalCents, txType)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftLines((prev) => prev.filter((x) => x.tempId !== line.tempId))
                          }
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
                <p
                  className={`text-xl font-bold tabular-nums ${
                    txType === 'exchange' ? 'text-red-600' : 'text-brand-800'
                  }`}
                >
                  {txType === 'exchange' && draftBatchTotal > 0 ? '- ' : ''}
                  {formatCentsBRL(draftBatchTotal)}
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy || Boolean(lockedClosing)}
                  className={`min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
                    txType === 'exchange'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-brand-800 hover:bg-brand-900'
                  }`}
                >
                  {busy
                    ? 'Salvando...'
                    : txType === 'exchange'
                      ? 'Salvar troca'
                      : 'Salvar lançamento'}
                </button>
              </div>
            </div>
          </form>
        </section>
      )}

      {/* Filter Bar */}
      <section className="rounded-2xl bg-white border border-slate-200/75 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Pesquisar lançamentos"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, produto ou observação..."
              className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por cliente"
            value={filterClientId}
            onChange={(e) => setFilterClientId(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
          >
            <option value="all">Todos os clientes</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por mês"
            value={filterMonth}
            onChange={(e) => setFilterMonth(Number(e.target.value))}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
          >
            <option value={0}>Todos os meses</option>
            {MONTH_NAMES_PT.map((label, idx) => (
              <option key={label} value={idx + 1}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por ano"
            value={filterYear}
            onChange={(e) => setFilterYear(Number(e.target.value))}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
          >
            <option value={0}>Todos os anos</option>
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start">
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
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  filterType === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
            <span className="text-slate-500">
              Vendas: <strong className="text-brand-800">{formatCentsBRL(filteredTotals.sales)}</strong>
            </span>
            <span className="text-slate-500">
              Trocas: <strong className="text-red-600">- {formatCentsBRL(filteredTotals.exchanges)}</strong>
            </span>
            <span className="text-slate-700 font-semibold">
              Resultado: <strong className="text-slate-900">{formatCentsBRL(filteredTotals.net)}</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Transactions List */}
      {filteredTransactions.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <p className="text-base font-bold text-slate-900">Nenhum lançamento encontrado</p>
          <p className="mt-1 text-sm text-slate-500">
            Ajuste os filtros acima ou registre uma nova venda ou troca diária.
          </p>
          <button
            type="button"
            onClick={() => setFormOpen(true)}
            className="mt-4 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900"
          >
            <Plus className="h-4 w-4" />
            Adicionar lançamento
          </button>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200/75 divide-y divide-slate-100 overflow-hidden">
          {filteredTransactions.map((tx) => {
            const isExchange = tx.type === 'exchange';
            const locked = Boolean(
              isPeriodLockedByClosing(monthlyClosings, tx.clientId, tx.year, tx.month),
            );
            const cName = clientNameMap.get(tx.clientId) ?? 'Cliente';

            return (
              <div
                key={tx.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                      isExchange
                        ? 'bg-red-50 text-red-600'
                        : 'bg-emerald-50 text-brand-700'
                    }`}
                  >
                    {isExchange ? (
                      <ArrowDownLeft className="h-5 w-5" />
                    ) : (
                      <ArrowUpRight className="h-5 w-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {cName} · {tx.productNameSnapshot}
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
                    {tx.notes && (
                      <p className="mt-1 text-xs text-slate-500">{tx.notes}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <p
                    className={`text-sm sm:text-base font-bold tabular-nums whitespace-nowrap ${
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

      {/* Edit Transaction Modal */}
      {editingTx && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-tx-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="edit-tx-title" className="text-base font-bold text-slate-900">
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
                {clientNameMap.get(editingTx.clientId)} ·{' '}
                <strong className="text-slate-800">{editingTx.productNameSnapshot}</strong>
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="edit-tx-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo
                  </label>
                  <select
                    id="edit-tx-type"
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as TransactionType)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm"
                  >
                    <option value="sale">Venda (+)</option>
                    <option value="exchange">Troca (-)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-tx-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Data
                  </label>
                  <input
                    id="edit-tx-date"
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
                  <label htmlFor="edit-tx-qty" className="block text-xs font-medium text-slate-700 mb-1">
                    Quantidade
                  </label>
                  <input
                    id="edit-tx-qty"
                    type="number"
                    min={1}
                    required
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="edit-tx-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Unitário histórico (R$)
                  </label>
                  <input
                    id="edit-tx-price"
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
                <label htmlFor="edit-tx-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Observação
                </label>
                <input
                  id="edit-tx-notes"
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
