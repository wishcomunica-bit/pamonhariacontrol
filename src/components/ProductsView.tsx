import React, { useEffect, useMemo, useState } from 'react';
import { Edit2, Package, Plus, Power, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { EntityStatus, FIELD_LIMITS, Product } from '../types/domain';
import { formatDateTimeBR } from '../utils/finance';
import { ConfirmDialog } from './ConfirmDialog';

interface ProductsViewProps {
  openNewSignal?: number;
}

const COMMON_UNITS = ['un', 'kg', 'cx', 'pct', 'fatia', 'bandeja'];

export function ProductsView({ openNewSignal = 0 }: ProductsViewProps) {
  const { products, saveProduct, notify } = useApp();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EntityStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('un');
  const [status, setStatus] = useState<EntityStatus>('active');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (openNewSignal > 0) {
      openCreateModal();
    }
  }, [openNewSignal]);

  const openCreateModal = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setUnit('un');
    setStatus('active');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditing(product);
    setName(product.name);
    setDescription(product.description);
    setUnit(product.unit);
    setStatus(product.status);
    setFormError(null);
    setModalOpen(true);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q)
      );
    });
  }, [products, search, statusFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Informe o nome do produto.');
      return;
    }
    if (!unit.trim()) {
      setFormError('Informe a unidade de medida.');
      return;
    }

    setBusy(true);
    try {
      await saveProduct({
        id: editing?.id,
        name: name.trim(),
        description: description.trim(),
        unit: unit.trim(),
        status,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar produto.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmToggle) return;
    setBusy(true);
    try {
      const nextStatus: EntityStatus = confirmToggle.status === 'active' ? 'inactive' : 'active';
      await saveProduct({
        id: confirmToggle.id,
        name: confirmToggle.name,
        description: confirmToggle.description,
        unit: confirmToggle.unit,
        status: nextStatus,
      });
      setConfirmToggle(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Não foi possível alterar o status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Produtos</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Cadastre o catálogo geral. Os preços são definidos individualmente na tabela de cada cliente.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Novo produto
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
            aria-label="Pesquisar produtos"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar produto por nome ou unidade..."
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

      {/* Product List */}
      {filteredProducts.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200/75 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-brand-700 mb-3">
            <Package className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            {products.length === 0 ? 'Nenhum produto cadastrado' : 'Nenhum produto encontrado'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
            {products.length === 0
              ? 'Adicione seus produtos (ex.: Pamonha quente, Pamonha fria, Bolo assado, Pedaço de bolo). O preço será configurado em cada cliente.'
              : 'Tente outro termo de pesquisa ou limpe o filtro de status.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-brand-800 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Cadastrar produto
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-slate-200/75 divide-y divide-slate-100 overflow-hidden">
          {filteredProducts.map((product) => {
            const isActive = product.status === 'active';
            return (
              <div
                key={product.id}
                className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                      {product.name}
                    </h3>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span>Unidade: {product.unit}</span>
                    <span aria-hidden="true">·</span>
                    <span className={isActive ? 'text-brand-800 font-medium' : 'text-slate-500 font-medium'}>
                      {isActive ? 'Ativo' : 'Inativo'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Cadastrado em {formatDateTimeBR(product.createdAt)}</span>
                  </div>
                  {product.description && (
                    <p className="mt-1 text-xs text-slate-500 line-clamp-2">{product.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => openEditModal(product)}
                    aria-label={`Editar ${product.name}`}
                    className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmToggle(product)}
                    aria-label={isActive ? `Desativar ${product.name}` : `Reativar ${product.name}`}
                    className={`min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      isActive
                        ? 'border-slate-200 text-slate-600 hover:border-red-200 hover:text-red-700 hover:bg-red-50/60'
                        : 'border-emerald-200 text-brand-800 bg-emerald-50/50 hover:bg-emerald-50'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    {isActive ? 'Desativar' : 'Reativar'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-[2px] p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-slate-200/80 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <h2 id="product-modal-title" className="text-lg font-bold text-slate-900">
                {editing ? 'Editar produto' : 'Cadastrar produto'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Fechar janela de produto"
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="prod-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Nome do produto *
                </label>
                <input
                  id="prod-name"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.productNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Pamonha quente"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div>
                <label htmlFor="prod-unit" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Unidade de medida *
                </label>
                <input
                  id="prod-unit"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.unitMax}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="un, kg, cx, fatia..."
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {COMMON_UNITS.map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setUnit(u)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                        unit === u
                          ? 'border-brand-700 bg-emerald-50 text-brand-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="prod-desc" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Descrição (opcional)
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  maxLength={FIELD_LIMITS.productDescriptionMax}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detalhes adicionais sobre o produto..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div>
                <label htmlFor="prod-status" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Status
                </label>
                <select
                  id="prod-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EntityStatus)}
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                >
                  <option value="active">Ativo</option>
                  <option value="inactive">Inativo</option>
                </select>
              </div>

              <p className="text-xs text-slate-500 leading-relaxed">
                O preço unitário não é fixado aqui — você poderá definir um valor personalizado para
                este produto dentro do cadastro de cada cliente.
              </p>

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
                  {busy ? 'Salvando...' : editing ? 'Salvar alterações' : 'Cadastrar produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={
          confirmToggle?.status === 'active'
            ? `Desativar "${confirmToggle.name}"?`
            : `Reativar "${confirmToggle?.name}"?`
        }
        description={
          confirmToggle?.status === 'active'
            ? 'Produtos inativos não aparecerão nos novos lançamentos, mas todos os registros históricos serão preservados.'
            : 'O produto voltará a ficar disponível para a tabela de preços dos clientes e novos lançamentos.'
        }
        confirmLabel={confirmToggle?.status === 'active' ? 'Desativar' : 'Reativar'}
        tone={confirmToggle?.status === 'active' ? 'danger' : 'primary'}
        busy={busy}
        onConfirm={handleConfirmToggle}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
