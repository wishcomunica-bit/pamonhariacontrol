import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  FileText,
  History,
  LogOut,
  QrCode,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { FIELD_LIMITS } from '../types/domain';
import { formatDateTimeBR } from '../utils/finance';
import { ConfirmDialog } from './ConfirmDialog';

type SettingsTab = 'general' | 'company';

export function SettingsView() {
  const {
    user,
    settings,
    clients,
    products,
    clientPrices,
    transactions,
    monthlyClosings,
    closingAdjustments,
    storeProducts,
    storeDailyEntries,
    auditLogs,
    saveCompanySettings,
    resetAllOperationalData,
    logout,
    notify,
  } = useApp();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [companyName, setCompanyName] = useState(settings.companyName);
  const [cnpj, setCnpj] = useState(settings.cnpj);
  const [address, setAddress] = useState(settings.address);
  const [pixKey, setPixKey] = useState(settings.pixKey);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const totalOperationalRecords =
    clients.length +
    products.length +
    clientPrices.length +
    transactions.length +
    monthlyClosings.length +
    closingAdjustments.length +
    storeProducts.length +
    storeDailyEntries.length;

  useEffect(() => {
    setCompanyName(settings.companyName);
    setCnpj(settings.cnpj);
    setAddress(settings.address);
    setPixKey(settings.pixKey);
  }, [settings.companyName, settings.cnpj, settings.address, settings.pixKey]);

  const hasChanges =
    companyName.trim() !== settings.companyName ||
    cnpj.trim() !== settings.cnpj ||
    address.trim() !== settings.address ||
    pixKey.trim() !== settings.pixKey;

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!companyName.trim()) {
      setErrorMsg('Informe o nome da empresa.');
      return;
    }
    setSaving(true);
    try {
      await saveCompanySettings({
        companyName,
        cnpj,
        address,
        pixKey,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar informações da empresa.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Configurações</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Gerencie a sessão do administrador, acompanhe o registro de alterações e configure os dados da empresa exibidos no PDF.
        </p>
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Abas de configurações"
        className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/75"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'general'}
          onClick={() => setActiveTab('general')}
          className={`min-h-[40px] px-4 py-2 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'general'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          Sessão e alterações
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'company'}
          onClick={() => setActiveTab('company')}
          className={`min-h-[40px] px-4 py-2 inline-flex items-center gap-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
            activeTab === 'company'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Building2 className="h-4 w-4" aria-hidden="true" />
          Dados da empresa
        </button>
      </div>

      {activeTab === 'general' ? (
        <div className="space-y-5">
          {/* Sessão do Administrador */}
          <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-brand-800">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Sessão do administrador</h2>
                <p className="text-xs text-slate-500">
                  Conta autenticada com acesso autorizado ao sistema
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm text-slate-600 pt-3 border-t border-slate-100">
              <p>
                <span className="text-slate-400">Usuário:</span>{' '}
                <strong className="text-slate-900">{user?.displayName || 'Administrador'}</strong>
              </p>
              <p>
                <span className="text-slate-400">E-mail:</span>{' '}
                <strong className="text-slate-900">{user?.email}</strong>
              </p>
              <p>
                <span className="text-slate-400">Fuso horário / Moeda:</span>{' '}
                <strong className="text-slate-900">America/Sao_Paulo · BRL (R$)</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className="min-h-[44px] px-4 py-2.5 inline-flex items-center gap-2 rounded-xl border border-red-200 text-sm font-semibold text-red-700 hover:bg-red-50 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                Encerrar sessão
              </button>

              <button
                type="button"
                disabled={resetting || totalOperationalRecords === 0}
                onClick={() => setConfirmReset(true)}
                className="min-h-[44px] px-4 py-2.5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-45 transition-colors"
              >
                <Trash2 className="h-4 w-4" />
                {resetting
                  ? 'Zerando dados...'
                  : totalOperationalRecords === 0
                    ? 'Plataforma zerada (0 registros)'
                    : `Zerar dados cadastrados (${totalOperationalRecords})`}
              </button>
            </div>
          </section>

          {/* Registro de alterações */}
          <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center gap-3">
              <History className="h-5 w-5 text-brand-800" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Registro de alterações (Auditoria)
                </h2>
                <p className="text-xs text-slate-500">
                  Histórico imutável das ações administrativas realizadas no sistema
                </p>
              </div>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-6 text-sm text-slate-500 text-center">
                As ações importantes (fechamentos, reaberturas, alterações) serão registradas aqui.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {auditLogs.slice(0, 30).map((log) => (
                  <div
                    key={log.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-slate-800">{log.summary}</p>
                      <p className="text-xs text-slate-400">
                        {log.actorEmail} · {log.action}
                      </p>
                    </div>
                    <span className="text-xs text-slate-500 tabular-nums shrink-0">
                      {formatDateTimeBR(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Aba: Dados da Empresa */
        <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-brand-800">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Informações da empresa</h2>
              <p className="text-xs text-slate-500">
                Os dados cadastrados abaixo aparecem automaticamente no PDF gerado de fechamento.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveCompany} className="mt-5 space-y-4 max-w-2xl">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="settings-company"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Nome da empresa *
                </label>
                <input
                  id="settings-company"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.companyNameMax}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex.: Sabores da Roça Pamonharia"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-cnpj"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  CNPJ
                </label>
                <input
                  id="settings-cnpj"
                  type="text"
                  maxLength={FIELD_LIMITS.cnpjMax}
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 tabular-nums focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="settings-address"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Endereço
              </label>
              <input
                id="settings-address"
                type="text"
                maxLength={FIELD_LIMITS.addressMax}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, número, bairro, cidade - UF"
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            <div>
              <label
                htmlFor="settings-pix"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Chave PIX para pagamento
              </label>
              <div className="relative">
                <QrCode
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-brand-700"
                  aria-hidden="true"
                />
                <input
                  id="settings-pix"
                  type="text"
                  maxLength={FIELD_LIMITS.pixKeyMax}
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="CNPJ, telefone, e-mail ou chave aleatória"
                  className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 pl-10 pr-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
                />
              </div>
            </div>

            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3 flex items-start gap-2.5 text-xs text-brand-950">
              <FileText className="h-4 w-4 text-brand-800 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Nome da empresa, CNPJ e endereço são exibidos no cabeçalho do PDF de fechamento, e
                a chave PIX aparece logo abaixo do valor total.
              </span>
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-red-600">
                {errorMsg}
              </p>
            )}

            <div className="pt-1">
              <button
                type="submit"
                disabled={saving || !hasChanges}
                className="min-h-[44px] px-5 py-2.5 inline-flex items-center gap-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-45 transition-colors"
              >
                <Check className="h-4 w-4" />
                {saving ? 'Salvando...' : 'Salvar informações da empresa'}
              </button>
            </div>
          </form>
        </section>
      )}

      <ConfirmDialog
        open={confirmLogout}
        title="Encerrar sessão?"
        description="Você precisará fazer login novamente para acessar os dados de clientes, lançamentos e fechamentos."
        confirmLabel="Sair"
        tone="danger"
        onConfirm={async () => {
          setConfirmLogout(false);
          await logout();
        }}
        onCancel={() => setConfirmLogout(false)}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Zerar todos os dados cadastrados?"
        description="Esta ação apaga permanentemente todos os clientes, produtos, tabelas de preços, lançamentos, registros da loja física e fechamentos salvos. As informações da sua empresa (nome, CNPJ, endereço e PIX) serão mantidas."
        confirmLabel={resetting ? 'Apagando...' : 'Zerar plataforma'}
        tone="danger"
        busy={resetting}
        onConfirm={async () => {
          setResetting(true);
          try {
            await resetAllOperationalData();
            setConfirmReset(false);
          } catch (err) {
            notify('error', err instanceof Error ? err.message : 'Erro ao zerar dados.');
          } finally {
            setResetting(false);
          }
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
