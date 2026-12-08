import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronRight,
  Download,
  Edit2,
  FileSpreadsheet,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { Client, EntityStatus, FIELD_LIMITS, MonthlyClosing } from '../types/domain';
import {
  centsToInputString,
  computeClientSummary,
  formatCentsBRL,
  formatDateBR,
  formatDateTimeBR,
  formatMonthYearPT,
  formatSignedCentsBRL,
  getCurrentMonthYearSaoPaulo,
  parseCurrencyToCents,
} from '../utils/finance';
import { generateClosingPdf } from '../utils/pdfGenerator';

interface ClientsViewProps {
  openNewSignal?: number;
  selectedClientId: string | null;
  onSelectClient: (clientId: string | null) => void;
  onQuickTransaction: (clientId: string) => void;
  onGoToClosing: (clientId: string, month?: number, year?: number) => void;
}

type ClientDetailTab = 'prices' | 'month' | 'history' | 'closings';

export function ClientsView({
  openNewSignal = 0,
  selectedClientId,
  onSelectClient,
  onQuickTransaction,
  onGoToClosing,
}: ClientsViewProps) {
  const {
    settings,
    clients,
    products,
    clientPrices,
    transactions,
    closingAdjustments,
    monthlyClosings,
    saveClient,
    saveClientPrice,
    removeClientPrice,
    notify,
  } = useApp();

  const { month: curMonth, year: curYear } = useMemo(() => getCurrentMonthYearSaoPaulo(), []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [busy, setBusy] = useState(false);

  // Client form fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<EntityStatus>('active');
  const [formError, setFormError] = useState<string | null>(null);

  // Detail area state
  const [detailTab, setDetailTab] = useState<ClientDetailTab>('prices');
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);

  useEffect(() => {
    if (openNewSignal > 0) {
      openCreateModal();
    }
  }, [openNewSignal]);

  const selectedClient = useMemo(
    () => clients.find((c) => c.id === selectedClientId) ?? null,
    [clients, selectedClientId],
  );

  // Sync price drafts when opening a client
  useEffect(() => {
    if (!selectedClient) return;
    const nextDrafts: Record<string, string> = {};
    for (const p of products) {
      const found = clientPrices.find(
        (cp) => cp.clientId === selectedClient.id && cp.productId === p.id,
      );
      nextDrafts[p.id] = found ? centsToInputString(found.unitPriceCents) : '';
    }
    setPriceDrafts(nextDrafts);
  }, [selectedClient?.id, products, clientPrices]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setDocumentId('');
    setAddress('');
    setNotes('');
    setStatus('active');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (client: Client) => {
    setEditing(client);
    setName(client.name);
    setPhone(client.phone);
    setDocumentId(client.document);
    setAddress(client.address);
    setNotes(client.notes);
    setStatus(client.status);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Informe o nome do cliente.');
      return;
    }

    setBusy(true);
    try {
      const savedId = await saveClient({
        id: editing?.id,
        name: name.trim(),
        phone: phone.trim(),
        document: documentId.trim(),
        address: address.trim(),
        notes: notes.trim(),
        status,
      });
      setModalOpen(false);
      if (!editing) {
        onSelectClient(savedId);
        setDetailTab('prices');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cliente.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSinglePrice = async (productId: string) => {
    if (!selectedClient) return;
    const raw = priceDrafts[productId] ?? '';
    const cents = parseCurrencyToCents(raw);
    if (cents === null) {
      notify('error', 'Informe um preço válido maior ou igual a R$ 0,00 (ex.: 3,50).');
      return;
    }

    setSavingPriceId(productId);
    try {
      await saveClientPrice(selectedClient.id, productId, cents);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Não foi possível salvar o preço.');
    } finally {
      setSavingPriceId(null);
    }
  };

  const handleDownloadClosingPdf = async (closing: MonthlyClosing) => {
    try {
      const { doc, filename } = await generateClosingPdf({
        companyName: settings.companyName,
        closing,
      });
      doc.save(filename);
      notify('success', 'PDF do fechamento baixado.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    }
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.document.toLowerCase().includes(q)
      );
    });
  }, [clients, search, statusFilter]);

  const clientSummary = useMemo(() => {
    if (!selectedClient) return null;
    return computeClientSummary({
      clientId: selectedClient.id,
      transactions,
      adjustments: closingAdjustments,
      closings: monthlyClosings,
      month: curMonth,
      year: curYear,
    });
  }, [selectedClient, transactions, closingAdjustments, monthlyClosings, curMonth, curYear]);

  // =========================================================================
  // ÁREA INDIVIDUAL DO CLIENTE (SEÇÃO 8.1)
  // =========================================================================
  if (selectedClient && clientSummary) {
    const configuredCount = products.filter((p) =>
      clientPrices.some((cp) => cp.clientId === selectedClient.id && cp.productId === p.id),
    ).length;

    return (
      <div className="space-y-5">
        {/* Top Back & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onSelectClient(null)}
              aria-label="Voltar para lista de clientes"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
                {selectedClient.name}
              </h1>
              <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                <span className={selectedClient.status === 'active' ? 'text-brand-800 font-medium' : 'text-slate-500'}>
                  {selectedClient.status === 'active' ? 'Cliente ativo' : 'Cliente inativo'}
                </span>
                {selectedClient.document && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{selectedClient.document}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{configuredCount} preços definidos</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(selectedClient)}
              className="min-h-[42px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Edit2 className="h-3.5 w-3.5" />
              Editar cadastro
            </button>
            <button
              type="button"
              onClick={() => onGoToClosing(selectedClient.id, curMonth, curYear)}
              className="min-h-[42px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl bg-white border border-brand-700/30 text-xs font-semibold text-brand-800 hover:bg-emerald-50 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Fechamento mensal
            </button>
            <button
              type="button"
              onClick={() => onQuickTransaction(selectedClient.id)}
              className="min-h-[42px] px-4 py-2 inline-flex items-center gap-1.5 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Novo lançamento
            </button>
          </div>
        </div>

        {/* Client Contact Details + Isolated Financial Totals */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 grid grid-cols-3 divide-x divide-slate-200/80 rounded-2xl bg-white border border-slate-200/75 py-5 px-2 sm:px-4">
            <div className="px-2 sm:px-4">
              <p className="text-xs text-slate-500">Vendas ({formatMonthYearPT(curMonth, curYear)})</p>
              <p className="mt-1.5 text-base sm:text-xl font-bold text-slate-900 tabular-nums">
                {formatCentsBRL(clientSummary.monthSalesCents)}
              </p>
            </div>
            <div className="px-2 sm:px-4">
              <p className="text-xs text-slate-500">Trocas do mês</p>
              <p className="mt-1.5 text-base sm:text-xl font-bold text-red-600 tabular-nums">
                {clientSummary.monthExchangesCents > 0
                  ? `- ${formatCentsBRL(clientSummary.monthExchangesCents)}`
                  : formatCentsBRL(0)}
              </p>
            </div>
            <div className="px-2 sm:px-4">
              <p className="text-xs text-slate-500">Líquido do mês</p>
              <p className="mt-1.5 text-base sm:text-xl font-bold text-brand-800 tabular-nums">
                {formatCentsBRL(clientSummary.monthNetCents)}
              </p>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/75 p-4 text-xs text-slate-600 space-y-1.5">
            <p className="font-semibold text-slate-900 text-sm mb-1">Informações cadastrais</p>
            <p className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>{selectedClient.phone || 'Telefone não informado'}</span>
            </p>
            <p className="flex items-start gap-2">
              <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>{selectedClient.address || 'Endereço não informado'}</span>
            </p>
            {selectedClient.notes && (
              <p className="pt-1 text-slate-500 border-t border-slate-100">{selectedClient.notes}</p>
            )}
          </div>
        </div>

        {/* Client Detail Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 overflow-x-auto">
          {(
            [
              { id: 'prices', label: 'Tabela de preços' },
              { id: 'month', label: `Lançamentos do mês (${clientSummary.monthTransactions.length})` },
              { id: 'history', label: `Histórico completo (${clientSummary.allTransactions.length})` },
              { id: 'closings', label: `Fechamentos (${clientSummary.clientClosings.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDetailTab(tab.id)}
              className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                detailTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB 1: TABELA DE PREÇOS INDIVIDUAL DO CLIENTE */}
        {detailTab === 'prices' && (
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                Tabela de preços de {selectedClient.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Estes valores são exclusivos deste cliente. Alterar um preço aqui afeta apenas novos
                lançamentos — registros anteriores mantêm o preço histórico.
              </p>
            </div>

            {products.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Cadastre produtos na aba <strong>Produtos</strong> para definir os preços deste cliente.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {products.map((product) => {
                  const savedPrice = clientPrices.find(
                    (cp) => cp.clientId === selectedClient.id && cp.productId === product.id,
                  );
                  const draft = priceDrafts[product.id] ?? '';
                  const parsedDraft = parseCurrencyToCents(draft);
                  const isDirty =
                    savedPrice ? parsedDraft !== savedPrice.unitPriceCents : draft.trim().length > 0;
                  const isSaving = savingPriceId === product.id;

                  return (
                    <div
                      key={product.id}
                      className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {product.name}
                          {product.status === 'inactive' && (
                            <span className="ml-2 text-xs font-normal text-slate-400">(Inativo)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Unidade: {product.unit}
                          {savedPrice && (
                            <>
                              {' · '}Atual: <strong className="text-brand-800 tabular-nums">{formatCentsBRL(savedPrice.unitPriceCents)}</strong>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <div className="relative w-32 sm:w-36">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                            R$
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Preço de ${product.name} para ${selectedClient.name}`}
                            value={draft}
                            onChange={(e) =>
                              setPriceDrafts((prev) => ({ ...prev, [product.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSaveSinglePrice(product.id);
                              }
                            }}
                            placeholder="0,00"
                            className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 py-2 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={isSaving || !isDirty}
                          onClick={() => void handleSaveSinglePrice(product.id)}
                          aria-label={`Salvar preço de ${product.name}`}
                          className="min-h-[42px] px-3.5 py-2 inline-flex items-center gap-1.5 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900 disabled:opacity-40 transition-colors whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {isSaving ? 'Salvando' : 'Salvar'}
                        </button>

                        {savedPrice && (
                          <button
                            type="button"
                            onClick={() => void removeClientPrice(savedPrice.id)}
                            aria-label={`Remover preço de ${product.name}`}
                            className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50/60 transition-colors"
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
        )}

        {/* TAB 2 & 3: LANÇAMENTOS DO MÊS / HISTÓRICO COMPLETO */}
        {(detailTab === 'month' || detailTab === 'history') && (
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {detailTab === 'month'
                    ? `Lançamentos de ${formatMonthYearPT(curMonth, curYear)}`
                    : 'Histórico completo do cliente'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Apenas movimentações pertencentes a {selectedClient.name}.
                </p>
              </div>
              {detailTab === 'history' && (
                <div className="text-right">
                  <p className="text-xs text-slate-500">Líquido total</p>
                  <p className="text-sm font-bold text-brand-800 tabular-nums">
                    {formatCentsBRL(clientSummary.allTimeNetCents)}
                  </p>
                </div>
              )}
            </div>

            {(detailTab === 'month'
              ? clientSummary.monthTransactions
              : clientSummary.allTransactions
            ).length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhuma movimentação registrada neste recorte.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {(detailTab === 'month'
                  ? clientSummary.monthTransactions
                  : clientSummary.allTransactions
                ).map((tx) => {
                  const isExchange = tx.type === 'exchange';
                  return (
                    <div
                      key={tx.id}
                      className="p-4 sm:px-5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                            isExchange
                              ? 'bg-red-50 text-red-600'
                              : 'bg-emerald-50 text-brand-700'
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
                          <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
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
                          {tx.notes && (
                            <p className="text-xs text-slate-400 mt-0.5 truncate">{tx.notes}</p>
                          )}
                        </div>
                      </div>
                      <p
                        className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                          isExchange ? 'text-red-600' : 'text-brand-700'
                        }`}
                      >
                        {formatSignedCentsBRL(tx.totalCents, tx.type)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: FECHAMENTOS ANTERIORES DO CLIENTE */}
        {detailTab === 'closings' && (
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">Fechamentos anteriores</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Histórico de fechamentos mensais exclusivos de {selectedClient.name}.
              </p>
            </div>
            {clientSummary.clientClosings.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhum fechamento mensal salvo para este cliente ainda.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {clientSummary.clientClosings.map((closing) => (
                  <div
                    key={closing.id}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {formatMonthYearPT(closing.month, closing.year)}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span className={closing.status === 'finalized' ? 'text-brand-800 font-semibold' : 'text-amber-700 font-semibold'}>
                          {closing.status === 'finalized' ? 'FINALIZADO' : 'REABERTO'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Código {closing.closingCode}</span>
                        {closing.finalizedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTimeBR(closing.finalizedAt)}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3">
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Valor líquido</p>
                        <p className="text-sm font-bold text-brand-800 tabular-nums">
                          {formatCentsBRL(closing.netTotalCents)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDownloadClosingPdf(closing)}
                        className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => onGoToClosing(selectedClient.id, closing.month, closing.year)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-brand-800 text-xs font-semibold text-white hover:bg-brand-900"
                      >
                        Abrir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Reuse Client Edit Modal */}
        {renderClientModal()}
      </div>
    );
  }

  function renderClientModal() {
    if (!modalOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-modal-title"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
      >
        <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80 max-h-[92vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <h2 id="client-modal-title" className="text-lg font-bold text-slate-900">
              {editing ? 'Editar cliente' : 'Cadastrar cliente'}
            </h2>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              aria-label="Fechar janela de cliente"
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <form onSubmit={handleSubmitClient} className="mt-5 space-y-4">
            <div>
              <label htmlFor="cli-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                Nome do cliente *
              </label>
              <input
                id="cli-name"
                type="text"
                required
                maxLength={FIELD_LIMITS.clientNameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex.: Mercado Central"
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="cli-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Telefone (opcional)
                </label>
                <input
                  id="cli-phone"
                  type="tel"
                  maxLength={FIELD_LIMITS.phoneMax}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
              <div>
                <label htmlFor="cli-doc" className="block text-sm font-medium text-slate-700 mb-1.5">
                  CPF / CNPJ (opcional)
                </label>
                <input
                  id="cli-doc"
                  type="text"
                  maxLength={FIELD_LIMITS.documentMax}
                  value={documentId}
                  onChange={(e) => setDocumentId(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cli-address" className="block text-sm font-medium text-slate-700 mb-1.5">
                Endereço (opcional)
              </label>
              <input
                id="cli-address"
                type="text"
                maxLength={FIELD_LIMITS.addressMax}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número, bairro, cidade"
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            <div>
              <label htmlFor="cli-notes" className="block text-sm font-medium text-slate-700 mb-1.5">
                Observações (opcional)
              </label>
              <textarea
                id="cli-notes"
                rows={2}
                maxLength={FIELD_LIMITS.clientNotesMax}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Condições de entrega, dia de acerto, preferências..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            <div>
              <label htmlFor="cli-status" className="block text-sm font-medium text-slate-700 mb-1.5">
                Status
              </label>
              <select
                id="cli-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EntityStatus)}
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              >
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </div>

            {formError && (
              <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700">
                {formError}
              </div>
            )}

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-60"
              >
                {busy ? 'Salvando...' : editing ? 'Salvar alterações' : 'Salvar e configurar preços'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // LISTA DE CLIENTES
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Clientes</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Cada cliente possui tabela de preços individual, lançamentos e fechamentos isolados.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Novo cliente
        </button>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Pesquisar clientes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar cliente por nome, telefone ou CPF/CNPJ..."
            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-600/15"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto">
          {(['all', 'active', 'inactive'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                statusFilter === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {key === 'all' ? 'Todos' : key === 'active' ? 'Ativos' : 'Inativos'}
            </button>
          ))}
        </div>
      </div>

      {filteredClients.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-brand-700 mb-3">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            {clients.length === 0 ? 'Nenhum cliente cadastrado' : 'Nenhum cliente encontrado'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {clients.length === 0
              ? 'Cadastre seus clientes para definir a tabela de preços personalizada de cada um e acompanhar vendas diárias.'
              : 'Ajuste sua pesquisa ou filtro de status.'}
          </p>
          {clients.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Cadastrar cliente
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200/75 divide-y divide-slate-100 overflow-hidden">
          {filteredClients.map((client) => {
            const pricesCount = clientPrices.filter((cp) => cp.clientId === client.id).length;
            const summary = computeClientSummary({
              clientId: client.id,
              transactions,
              adjustments: closingAdjustments,
              closings: monthlyClosings,
              month: curMonth,
              year: curYear,
            });

            return (
              <button
                key={client.id}
                type="button"
                onClick={() => {
                  onSelectClient(client.id);
                  setDetailTab('prices');
                }}
                className="w-full p-4 sm:px-5 text-left flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                    {client.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={client.status === 'active' ? 'text-brand-800 font-medium' : 'text-slate-500'}>
                      {client.status === 'active' ? 'Ativo' : 'Inativo'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{pricesCount} {pricesCount === 1 ? 'preço' : 'preços'}</span>
                    {client.phone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{client.phone}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Líquido do mês</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {formatCentsBRL(summary.monthNetCents)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {renderClientModal()}
    </div>
  );
}
