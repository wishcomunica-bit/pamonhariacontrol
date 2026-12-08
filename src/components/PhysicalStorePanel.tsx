import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Edit2,
  Package,
  Plus,
  Search,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { EntityStatus, FIELD_LIMITS, StoreDailyEntry, StoreProduct } from '../types/domain';
import {
  calculateStoreEntryTotalCents,
  centsToInputString,
  computeStoreMetrics,
  formatCentsBRL,
  formatDateBR,
  getCurrentMonthYearSaoPaulo,
  getMonthDateRangeISO,
  getTodaySaoPauloISO,
  parseCurrencyToCents,
} from '../utils/finance';
import { ConfirmDialog } from './ConfirmDialog';

type StoreSubSection = 'daily' | 'products';

interface DraftStoreLine {
  tempId: string;
  storeProductId: string;
  productName: string;
  unit: string;
  soldQuantity: number;
  leftoverQuantity: number;
  unitPriceCents: number;
  totalSalesCents: number;
  notes: string;
}

const UNIT_SUGGESTIONS = ['un', 'pct', 'cx', 'kg', 'bandeja', 'dúzia', 'litro'];

export function PhysicalStorePanel() {
  const {
    storeProducts,
    storeDailyEntries,
    saveStoreProduct,
    addStoreDailyEntriesBatch,
    editStoreDailyEntry,
    removeStoreDailyEntry,
    notify,
  } = useApp();

  const { month: curMonth, year: curYear } = useMemo(() => getCurrentMonthYearSaoPaulo(), []);
  const curMonthRange = useMemo(() => getMonthDateRangeISO(curYear, curMonth), [curYear, curMonth]);
  const activeStoreProducts = useMemo(
    () => storeProducts.filter((p) => p.status === 'active'),
    [storeProducts],
  );

  const [subSection, setSubSection] = useState<StoreSubSection>('daily');
  const [busy, setBusy] = useState(false);

  // =========================================================================
  // Daily entry composer state
  // =========================================================================
  const [composerOpen, setComposerOpen] = useState(false);
  const [entryDate, setEntryDate] = useState(() => getTodaySaoPauloISO());
  const [selectedProductId, setSelectedProductId] = useState('');
  const [soldQtyStr, setSoldQtyStr] = useState('0');
  const [leftoverQtyStr, setLeftoverQtyStr] = useState('0');
  const [unitPriceStr, setUnitPriceStr] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [draftLines, setDraftLines] = useState<DraftStoreLine[]>([]);
  const [entryError, setEntryError] = useState<string | null>(null);

  // History period filter
  const [periodFilter, setPeriodFilter] = useState<'month' | 'today' | 'all' | 'custom'>('month');
  const [filterStart, setFilterStart] = useState(curMonthRange.startDate);
  const [filterEnd, setFilterEnd] = useState(curMonthRange.endDate);
  const [entrySearch, setEntrySearch] = useState('');

  // Edit daily entry modal
  const [editingEntry, setEditingEntry] = useState<StoreDailyEntry | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editSoldStr, setEditSoldStr] = useState('0');
  const [editLeftoverStr, setEditLeftoverStr] = useState('0');
  const [editPriceStr, setEditPriceStr] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<StoreDailyEntry | null>(null);

  // =========================================================================
  // Store product modal state
  // =========================================================================
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<StoreProduct | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodUnit, setProdUnit] = useState('un');
  const [prodPriceStr, setProdPriceStr] = useState('');
  const [prodStatus, setProdStatus] = useState<EntityStatus>('active');
  const [prodError, setProdError] = useState<string | null>(null);

  // Auto-fill retail unit price when selecting a store product
  useEffect(() => {
    const prod = storeProducts.find((p) => p.id === selectedProductId);
    if (prod) {
      setUnitPriceStr(centsToInputString(prod.unitPriceCents));
    } else {
      setUnitPriceStr('');
    }
  }, [selectedProductId, storeProducts]);

  const parsedSold = Number.parseInt(soldQtyStr || '0', 10);
  const parsedLeftover = Number.parseInt(leftoverQtyStr || '0', 10);
  const parsedUnitPrice = parseCurrencyToCents(unitPriceStr);
  const previewLineTotal =
    Number.isInteger(parsedSold) && parsedSold >= 0 && parsedUnitPrice !== null
      ? parsedSold * parsedUnitPrice
      : 0;

  const draftTotals = useMemo(() => {
    const baseSales = draftLines.reduce((acc, item) => acc + item.totalSalesCents, 0);
    const baseSold = draftLines.reduce((acc, item) => acc + item.soldQuantity, 0);
    const baseLeftover = draftLines.reduce((acc, item) => acc + item.leftoverQuantity, 0);
    const hasCurrent = Boolean(selectedProductId);
    return {
      salesCents: baseSales + (hasCurrent ? previewLineTotal : 0),
      soldQty: baseSold + (hasCurrent && Number.isInteger(parsedSold) && parsedSold > 0 ? parsedSold : 0),
      leftoverQty:
        baseLeftover +
        (hasCurrent && Number.isInteger(parsedLeftover) && parsedLeftover > 0 ? parsedLeftover : 0),
    };
  }, [draftLines, selectedProductId, previewLineTotal, parsedSold, parsedLeftover]);

  const buildCurrentStoreLine = (): DraftStoreLine | null => {
    if (!selectedProductId) {
      setEntryError('Selecione um produto cadastrado na loja física.');
      return null;
    }
    const prod = storeProducts.find((p) => p.id === selectedProductId);
    if (!prod) {
      setEntryError('Produto não encontrado.');
      return null;
    }
    if (!Number.isInteger(parsedSold) || parsedSold < 0) {
      setEntryError('A quantidade vendida deve ser zero ou maior.');
      return null;
    }
    if (!Number.isInteger(parsedLeftover) || parsedLeftover < 0) {
      setEntryError('A quantidade de sobras deve ser zero ou maior.');
      return null;
    }
    if (parsedSold + parsedLeftover < 1) {
      setEntryError('Informe pelo menos 1 unidade vendida ou 1 sobra.');
      return null;
    }
    if (parsedUnitPrice === null) {
      setEntryError('Informe um valor unitário válido (ex.: 10,00).');
      return null;
    }

    const totalSalesCents = calculateStoreEntryTotalCents(parsedSold, parsedLeftover, parsedUnitPrice);
    return {
      tempId: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      storeProductId: prod.id,
      productName: prod.name,
      unit: prod.unit,
      soldQuantity: parsedSold,
      leftoverQuantity: parsedLeftover,
      unitPriceCents: parsedUnitPrice,
      totalSalesCents,
      notes: entryNotes.trim(),
    };
  };

  const handleQueueStoreItem = () => {
    setEntryError(null);
    const line = buildCurrentStoreLine();
    if (!line) return;
    setDraftLines((prev) => [...prev, line]);
    setSelectedProductId('');
    setSoldQtyStr('0');
    setLeftoverQtyStr('0');
    setUnitPriceStr('');
    setEntryNotes('');
  };

  const handleSaveDailyEntries = async (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);

    let items = [...draftLines];
    if (selectedProductId) {
      const current = buildCurrentStoreLine();
      if (!current) return;
      items = [...items, current];
    }

    if (items.length === 0) {
      setEntryError('Selecione pelo menos um produto com vendas ou sobras para salvar.');
      return;
    }

    setBusy(true);
    try {
      await addStoreDailyEntriesBatch(
        items.map((item) => ({
          storeProductId: item.storeProductId,
          productNameSnapshot: item.productName,
          unitSnapshot: item.unit,
          date: entryDate,
          soldQuantity: item.soldQuantity,
          leftoverQuantity: item.leftoverQuantity,
          unitPriceCents: item.unitPriceCents,
          notes: item.notes,
        })),
      );
      setDraftLines([]);
      setSelectedProductId('');
      setSoldQtyStr('0');
      setLeftoverQtyStr('0');
      setUnitPriceStr('');
      setEntryNotes('');
      setComposerOpen(false);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
    } finally {
      setBusy(false);
    }
  };

  const openEditEntry = (entry: StoreDailyEntry) => {
    setEditingEntry(entry);
    setEditDate(entry.date);
    setEditSoldStr(String(entry.soldQuantity));
    setEditLeftoverStr(String(entry.leftoverQuantity));
    setEditPriceStr(centsToInputString(entry.unitPriceCents));
    setEditNotes(entry.notes);
    setEditError(null);
  };

  const handleSaveEditEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setEditError(null);

    const sold = Number.parseInt(editSoldStr || '0', 10);
    const leftover = Number.parseInt(editLeftoverStr || '0', 10);
    const priceCents = parseCurrencyToCents(editPriceStr);

    if (!Number.isInteger(sold) || sold < 0 || !Number.isInteger(leftover) || leftover < 0) {
      setEditError('Informe quantidades inteiras maiores ou iguais a zero.');
      return;
    }
    if (sold + leftover < 1) {
      setEditError('Informe pelo menos 1 unidade vendida ou 1 sobra.');
      return;
    }
    if (priceCents === null) {
      setEditError('Informe um preço unitário válido.');
      return;
    }

    setBusy(true);
    try {
      await editStoreDailyEntry(editingEntry.id, {
        storeProductId: editingEntry.storeProductId,
        productNameSnapshot: editingEntry.productNameSnapshot,
        unitSnapshot: editingEntry.unitSnapshot,
        date: editDate,
        soldQuantity: sold,
        leftoverQuantity: leftover,
        unitPriceCents: priceCents,
        notes: editNotes.trim(),
      });
      setEditingEntry(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Erro ao atualizar lançamento.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteEntry = async () => {
    if (!confirmDeleteEntry) return;
    setBusy(true);
    try {
      await removeStoreDailyEntry(confirmDeleteEntry);
      setConfirmDeleteEntry(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
    } finally {
      setBusy(false);
    }
  };

  // Store Products CRUD
  const openNewProductModal = () => {
    setEditingProd(null);
    setProdName('');
    setProdUnit('un');
    setProdPriceStr('');
    setProdStatus('active');
    setProdError(null);
    setProdModalOpen(true);
  };

  const openEditProductModal = (prod: StoreProduct) => {
    setEditingProd(prod);
    setProdName(prod.name);
    setProdUnit(prod.unit);
    setProdPriceStr(centsToInputString(prod.unitPriceCents));
    setProdStatus(prod.status);
    setProdError(null);
    setProdModalOpen(true);
  };

  const handleSaveStoreProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProdError(null);

    if (!prodName.trim()) {
      setProdError('Informe o nome do produto.');
      return;
    }
    const priceCents = parseCurrencyToCents(prodPriceStr);
    if (priceCents === null) {
      setProdError('Informe um preço unitário válido (ex.: 10,00).');
      return;
    }

    setBusy(true);
    try {
      await saveStoreProduct({
        id: editingProd?.id,
        name: prodName.trim(),
        unit: prodUnit.trim() || 'un',
        unitPriceCents: priceCents,
        status: prodStatus,
      });
      setProdModalOpen(false);
    } catch (err) {
      setProdError(err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProductStatus = async (prod: StoreProduct) => {
    setBusy(true);
    try {
      await saveStoreProduct({
        id: prod.id,
        name: prod.name,
        unit: prod.unit,
        unitPriceCents: prod.unitPriceCents,
        status: prod.status === 'active' ? 'inactive' : 'active',
      });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao alterar status.');
    } finally {
      setBusy(false);
    }
  };

  // Filtered store entries & metrics
  const effectiveRange = useMemo(() => {
    const today = getTodaySaoPauloISO();
    if (periodFilter === 'today') return { start: today, end: today };
    if (periodFilter === 'month') return { start: curMonthRange.startDate, end: curMonthRange.endDate };
    if (periodFilter === 'custom') return { start: filterStart, end: filterEnd };
    return { start: undefined, end: undefined };
  }, [periodFilter, curMonthRange, filterStart, filterEnd]);

  const searchedEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    if (!q) return storeDailyEntries;
    return storeDailyEntries.filter(
      (e) =>
        e.productNameSnapshot.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        formatDateBR(e.date).includes(q),
    );
  }, [storeDailyEntries, entrySearch]);

  const metrics = useMemo(
    () => computeStoreMetrics(searchedEntries, effectiveRange.start, effectiveRange.end),
    [searchedEntries, effectiveRange],
  );

  return (
    <div className="space-y-5">
      {/* Sub-navigation & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start">
          <button
            type="button"
            onClick={() => setSubSection('daily')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subSection === 'daily'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vendas e sobras do dia
          </button>
          <button
            type="button"
            onClick={() => setSubSection('products')}
            className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subSection === 'products'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Produtos da loja ({storeProducts.length})
          </button>
        </div>

        {subSection === 'daily' ? (
          <button
            type="button"
            onClick={() => {
              if (activeStoreProducts.length === 0) {
                setSubSection('products');
                openNewProductModal();
                return;
              }
              setComposerOpen((v) => !v);
              setEntryError(null);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            {composerOpen ? 'Fechar lançamento' : 'Lançar dia da loja'}
          </button>
        ) : (
          <button
            type="button"
            onClick={openNewProductModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Novo produto da loja
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* SUB-VIEW 1: VENDAS E SOBRAS DO DIA                                */}
      {/* ================================================================= */}
      {subSection === 'daily' && (
        <div className="space-y-5">
          {/* KPI Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200/75 p-4">
              <p className="text-xs text-slate-500">Total vendido</p>
              <p className="mt-1.5 text-xl font-bold text-brand-800 tabular-nums">
                {formatCentsBRL(metrics.totalSalesCents)}
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200/75 p-4">
              <p className="text-xs text-slate-500">Qtd. vendida</p>
              <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
                {metrics.totalSoldQuantity} un
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200/75 p-4">
              <p className="text-xs text-slate-500">Qtd. sobras</p>
              <p className="mt-1.5 text-xl font-bold text-amber-700 tabular-nums">
                {metrics.totalLeftoverQuantity} un
              </p>
            </div>
            <div className="rounded-2xl bg-white border border-slate-200/75 p-4">
              <p className="text-xs text-slate-500">Aproveitamento</p>
              <p className="mt-1.5 text-xl font-bold text-slate-900 tabular-nums">
                {metrics.sellThroughPercent}%
              </p>
            </div>
          </section>

          {/* Daily Entry Composer */}
          {composerOpen && (
            <section
              aria-label="Lançar vendas e sobras da loja física"
              className="rounded-2xl bg-white border border-brand-700/25 p-5 sm:p-6 shadow-sm"
            >
              <div className="pb-4 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900">
                  Lançamento diário — Loja Física
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Informe os produtos do dia, quantidade vendida, sobras e valor unitário.
                </p>
              </div>

              <form onSubmit={handleSaveDailyEntries} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
                  <div className="sm:col-span-3">
                    <label htmlFor="store-date" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Data *
                    </label>
                    <input
                      id="store-date"
                      type="date"
                      required
                      value={entryDate}
                      onChange={(e) => setEntryDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor="store-product" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Produto da loja *
                    </label>
                    <select
                      id="store-product"
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                    >
                      <option value="">Selecione um produto</option>
                      {activeStoreProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.unit}) — {formatCentsBRL(p.unitPriceCents)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="store-sold" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Vendas (qtd)
                    </label>
                    <input
                      id="store-sold"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={soldQtyStr}
                      onChange={(e) => setSoldQtyStr(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label htmlFor="store-leftover" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Sobras (qtd)
                    </label>
                    <input
                      id="store-leftover"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={leftoverQtyStr}
                      onChange={(e) => setLeftoverQtyStr(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-semibold tabular-nums text-amber-800 focus:border-brand-700 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
                  <div className="sm:col-span-3">
                    <label htmlFor="store-unit-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Valor unitário (R$) *
                    </label>
                    <input
                      id="store-unit-price"
                      type="text"
                      inputMode="decimal"
                      value={unitPriceStr}
                      onChange={(e) => setUnitPriceStr(e.target.value)}
                      placeholder="0,00"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-6">
                    <label htmlFor="store-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Observação (opcional)
                    </label>
                    <input
                      id="store-notes"
                      type="text"
                      maxLength={FIELD_LIMITS.txNotesMax}
                      value={entryNotes}
                      onChange={(e) => setEntryNotes(e.target.value)}
                      placeholder="Ex.: Dia de chuva, fornada extra..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={!selectedProductId}
                      onClick={handleQueueStoreItem}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-brand-700/30 bg-emerald-50/70 text-xs font-semibold text-brand-900 hover:bg-emerald-100/70 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      + Adicionar produto
                    </button>
                  </div>
                </div>

                {draftLines.length > 0 && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      Produtos adicionados para {formatDateBR(entryDate)} ({draftLines.length})
                    </p>
                    <div className="divide-y divide-slate-200/70">
                      {draftLines.map((line) => (
                        <div key={line.tempId} className="py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{line.productName}</p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              Vendas: <strong className="text-brand-800">{line.soldQuantity}</strong> · Sobras:{' '}
                              <strong className="text-amber-700">{line.leftoverQuantity}</strong> · Unit.:{' '}
                              {formatCentsBRL(line.unitPriceCents)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-brand-800 tabular-nums">
                              {formatCentsBRL(line.totalSalesCents)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDraftLines((prev) => prev.filter((x) => x.tempId !== line.tempId))}
                              aria-label={`Remover ${line.productName}`}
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

                {entryError && (
                  <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                    {entryError}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <div>
                      <p className="text-xs text-slate-500">Valor em vendas</p>
                      <p className="text-xl font-bold text-brand-800 tabular-nums">
                        {formatCentsBRL(draftTotals.salesCents)}
                      </p>
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      <p>Vendidos: <strong className="text-slate-900">{draftTotals.soldQty}</strong></p>
                      <p>Sobras: <strong className="text-amber-700">{draftTotals.leftoverQty}</strong></p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setComposerOpen(false)}
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                    >
                      {busy ? 'Salvando...' : 'Salvar lançamento do dia'}
                    </button>
                  </div>
                </div>
              </form>
            </section>
          )}

          {/* Filter Bar */}
          <section className="rounded-2xl bg-white border border-slate-200/75 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start overflow-x-auto max-w-full">
                {(
                  [
                    { id: 'month', label: 'Mês atual' },
                    { id: 'today', label: 'Hoje' },
                    { id: 'custom', label: 'Período' },
                    { id: 'all', label: 'Todos' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodFilter(opt.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      periodFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Pesquisar lançamentos da loja física"
                  value={entrySearch}
                  onChange={(e) => setEntrySearch(e.target.value)}
                  placeholder="Buscar produto ou data..."
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {periodFilter === 'custom' && (
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label htmlFor="store-filter-start" className="block text-[11px] font-medium text-slate-500 mb-1">
                    Data inicial
                  </label>
                  <input
                    id="store-filter-start"
                    type="date"
                    value={filterStart}
                    onChange={(e) => setFilterStart(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="store-filter-end" className="block text-[11px] font-medium text-slate-500 mb-1">
                    Data final
                  </label>
                  <input
                    id="store-filter-end"
                    type="date"
                    value={filterEnd}
                    onChange={(e) => setFilterEnd(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}
          </section>

          {/* Daily Grouped History */}
          {storeProducts.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-brand-700 mb-3">
                <Store className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Cadastre os produtos da loja física
              </h2>
              <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
                Primeiro cadastre os produtos vendidos no balcão da loja física com seus preços
                unitários para registrar vendas e sobras diárias.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubSection('products');
                  openNewProductModal();
                }}
                className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Cadastrar primeiro produto da loja
              </button>
            </div>
          ) : metrics.dailyGroups.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
              <p className="text-base font-bold text-slate-900">
                Nenhum lançamento da loja física neste período
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Clique em <strong>Lançar dia da loja</strong> para registrar vendas e sobras.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {metrics.dailyGroups.map((group) => (
                <section
                  key={group.date}
                  className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden"
                >
                  <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-brand-700" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatDateBR(group.date)}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs tabular-nums">
                      <span className="text-slate-600">
                        Vendidos: <strong className="text-slate-900">{group.totalSoldQuantity}</strong>
                      </span>
                      <span className="text-slate-600">
                        Sobras: <strong className="text-amber-700">{group.totalLeftoverQuantity}</strong>
                      </span>
                      <span className="font-bold text-brand-800">
                        {formatCentsBRL(group.totalSalesCents)}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {group.entries.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {entry.productNameSnapshot}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                            <span>
                              Vendas: <strong className="text-brand-800">{entry.soldQuantity} {entry.unitSnapshot}</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Sobras: <strong className="text-amber-700">{entry.leftoverQuantity} {entry.unitSnapshot}</strong>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>Unit.: {formatCentsBRL(entry.unitPriceCents)}</span>
                          </p>
                          {entry.notes && (
                            <p className="mt-0.5 text-xs text-slate-400">{entry.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <p className="text-sm font-bold text-brand-800 tabular-nums whitespace-nowrap">
                            {formatCentsBRL(entry.totalSalesCents)}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditEntry(entry)}
                              aria-label={`Editar ${entry.productNameSnapshot}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEntry(entry)}
                              aria-label={`Excluir ${entry.productNameSnapshot}`}
                              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-VIEW 2: PRODUTOS DA LOJA FÍSICA                               */}
      {/* ================================================================= */}
      {subSection === 'products' && (
        <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
          <div className="p-5 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">Produtos da loja física</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Catálogo exclusivo do balcão da loja física, com preço de venda varejo separado dos clientes.
            </p>
          </div>

          {storeProducts.length === 0 ? (
            <div className="p-10 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-brand-700 mb-3">
                <Package className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-slate-900">Nenhum produto cadastrado na loja</p>
              <p className="mt-1 text-xs text-slate-500">
                Cadastre os itens vendidos na loja física (ex.: Pamonha doce, Pamonha salgada, Curau).
              </p>
              <button
                type="button"
                onClick={openNewProductModal}
                className="mt-4 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900"
              >
                <Plus className="h-4 w-4" />
                Cadastrar produto
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {storeProducts.map((prod) => (
                <div
                  key={prod.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">
                      {prod.name}
                      {prod.status === 'inactive' && (
                        <span className="ml-2 text-xs font-normal text-slate-400">(Inativo)</span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      Unidade: {prod.unit} · Preço na loja:{' '}
                      <strong className="text-brand-800">{formatCentsBRL(prod.unitPriceCents)}</strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleProductStatus(prod)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      {prod.status === 'active' ? 'Desativar' : 'Ativar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditProductModal(prod)}
                      aria-label={`Editar ${prod.name}`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Modal: Create/Edit Store Product */}
      {prodModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="store-prod-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="store-prod-modal-title" className="text-base font-bold text-slate-900">
                {editingProd ? 'Editar produto da loja' : 'Novo produto da loja física'}
              </h2>
              <button
                type="button"
                onClick={() => setProdModalOpen(false)}
                aria-label="Fechar janela"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStoreProduct} className="mt-4 space-y-4">
              <div>
                <label htmlFor="sp-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nome do produto *
                </label>
                <input
                  id="sp-name"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.productNameMax}
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Ex.: Pamonha de Sal com Queijo"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sp-unit" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Unidade *
                  </label>
                  <input
                    id="sp-unit"
                    type="text"
                    required
                    list="store-unit-options"
                    maxLength={FIELD_LIMITS.unitMax}
                    value={prodUnit}
                    onChange={(e) => setProdUnit(e.target.value)}
                    placeholder="un"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                  <datalist id="store-unit-options">
                    {UNIT_SUGGESTIONS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label htmlFor="sp-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Preço na loja (R$) *
                  </label>
                  <input
                    id="sp-price"
                    type="text"
                    inputMode="decimal"
                    required
                    value={prodPriceStr}
                    onChange={(e) => setProdPriceStr(e.target.value)}
                    placeholder="10,00"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sp-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Status
                </label>
                <select
                  id="sp-status"
                  value={prodStatus}
                  onChange={(e) => setProdStatus(e.target.value as EntityStatus)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900"
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>

              {prodError && (
                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {prodError}
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProdModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-50"
                >
                  {busy ? 'Salvando...' : 'Salvar produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Daily Entry */}
      {editingEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-store-entry-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 id="edit-store-entry-title" className="text-base font-bold text-slate-900">
                Editar lançamento da loja
              </h2>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                aria-label="Fechar edição"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditEntry} className="mt-4 space-y-4">
              <p className="text-xs text-slate-500">
                Produto: <strong className="text-slate-900">{editingEntry.productNameSnapshot}</strong>
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="es-date" className="block text-xs font-medium text-slate-700 mb-1">
                    Data
                  </label>
                  <input
                    id="es-date"
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="es-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Unitário (R$)
                  </label>
                  <input
                    id="es-price"
                    type="text"
                    inputMode="decimal"
                    required
                    value={editPriceStr}
                    onChange={(e) => setEditPriceStr(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm text-right tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="es-sold" className="block text-xs font-medium text-slate-700 mb-1">
                    Qtd. vendida
                  </label>
                  <input
                    id="es-sold"
                    type="number"
                    min={0}
                    required
                    value={editSoldStr}
                    onChange={(e) => setEditSoldStr(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="es-leftover" className="block text-xs font-medium text-slate-700 mb-1">
                    Qtd. sobras
                  </label>
                  <input
                    id="es-leftover"
                    type="number"
                    min={0}
                    required
                    value={editLeftoverStr}
                    onChange={(e) => setEditLeftoverStr(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="es-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Observação
                </label>
                <input
                  id="es-notes"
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
                  onClick={() => setEditingEntry(null)}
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
        open={Boolean(confirmDeleteEntry)}
        title="Excluir lançamento da loja?"
        description={
          confirmDeleteEntry
            ? `Tem certeza que deseja excluir o lançamento de ${confirmDeleteEntry.productNameSnapshot} em ${formatDateBR(confirmDeleteEntry.date)} (${confirmDeleteEntry.soldQuantity} vendidos, ${confirmDeleteEntry.leftoverQuantity} sobras)?`
            : ''
        }
        confirmLabel="Excluir"
        tone="danger"
        busy={busy}
        onConfirm={handleConfirmDeleteEntry}
        onCancel={() => setConfirmDeleteEntry(null)}
      />
    </div>
  );
}
