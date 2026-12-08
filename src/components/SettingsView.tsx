import React, { useEffect, useState } from 'react';
import { Building2, Check, Database, History, LogOut, ShieldCheck, Upload } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  activeFirebaseProjectId,
  activeFirestoreDatabaseId,
  isUsingCustomEnvFirebase,
} from '../lib/firebase';
import { FIELD_LIMITS } from '../types/domain';
import { formatDateTimeBR } from '../utils/finance';
import { BrandLogo, getCustomLogoDataUrl, setCustomLogoDataUrl } from './BrandLogo';
import { ConfirmDialog } from './ConfirmDialog';

export function SettingsView() {
  const { user, settings, auditLogs, saveCompanyName, logout, notify } = useApp();

  const [companyName, setCompanyName] = useState(settings.companyName);
  const [hasCustomLogo, setHasCustomLogo] = useState(() => Boolean(getCustomLogoDataUrl()));
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  useEffect(() => {
    setCompanyName(settings.companyName);
  }, [settings.companyName]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!companyName.trim()) {
      setErrorMsg('Informe o nome da empresa.');
      return;
    }
    setSaving(true);
    try {
      await saveCompanyName(companyName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('error', 'Selecione um arquivo de imagem PNG ou JPG.');
      return;
    }
    if (file.size > 1_500_000) {
      notify('error', 'A imagem da logo deve ter no máximo 1,5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      setCustomLogoDataUrl(dataUrl);
      setHasCustomLogo(true);
      notify('success', 'Logo atualizada no sistema e nos PDFs.');
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Configurações</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          Personalize o nome da empresa exibido no sistema e nos PDFs e acompanhe a auditoria.
        </p>
      </div>

      {/* Identidade da Empresa */}
      <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6">
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-brand-800">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Identidade da empresa</h2>
            <p className="text-xs text-slate-500">
              O nome e a logo abaixo aparecem automaticamente no cabeçalho e em todos os PDFs gerados.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col sm:flex-row items-start gap-5">
          <div className="flex flex-col items-center gap-2.5">
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 min-w-[112px] flex items-center justify-center">
              <BrandLogo size="md" />
            </div>
            <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800 hover:text-brand-900">
              <Upload className="h-3.5 w-3.5" />
              <span>Enviar PNG da logo</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoFileChange}
                className="sr-only"
              />
            </label>
            {hasCustomLogo && (
              <button
                type="button"
                onClick={() => {
                  setCustomLogoDataUrl(null);
                  setHasCustomLogo(false);
                  notify('info', 'Logo restaurada para o link original.');
                }}
                className="text-[11px] text-slate-400 hover:text-slate-600"
              >
                Restaurar link original
              </button>
            )}
          </div>
          <form onSubmit={handleSave} className="flex-1 w-full space-y-3">
            <div>
              <label htmlFor="settings-company" className="block text-sm font-medium text-slate-700 mb-1.5">
                Nome da empresa
              </label>
              <input
                id="settings-company"
                type="text"
                required
                maxLength={FIELD_LIMITS.companyNameMax}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-brand-700 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600/15"
              />
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-red-600">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || companyName.trim() === settings.companyName}
              className="min-h-[44px] px-5 py-2.5 inline-flex items-center gap-2 rounded-xl bg-brand-800 text-sm font-semibold text-white hover:bg-brand-900 disabled:opacity-45 transition-colors"
            >
              <Check className="h-4 w-4" />
              {saving ? 'Salvando...' : 'Salvar nome da empresa'}
            </button>
          </form>
        </div>
      </section>

      {/* Conta e Banco de Dados */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-brand-800">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Sessão do administrador</h2>
              <p className="text-xs text-slate-500">Acesso protegido por Firebase Authentication</p>
            </div>
          </div>

          <div className="space-y-2 text-sm text-slate-600 pt-2 border-t border-slate-100">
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

          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="min-h-[44px] px-4 py-2.5 inline-flex items-center gap-2 rounded-xl border border-red-200 text-sm font-semibold text-red-700 hover:bg-red-50 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Encerrar sessão
          </button>
        </section>

        <section className="rounded-2xl bg-white border border-slate-200/75 p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-brand-800">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Firebase & Deploy na Vercel</h2>
              <p className="text-xs text-slate-500">
                Configuração isolada pronta para variáveis de ambiente
              </p>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-slate-600 pt-2 border-t border-slate-100">
            <p>
              Projeto ativo: <strong className="font-mono text-slate-900">{activeFirebaseProjectId}</strong>
            </p>
            <p>
              Banco Firestore:{' '}
              <strong className="font-mono text-slate-900">{activeFirestoreDatabaseId}</strong>
            </p>
            <p>
              Origem da configuração:{' '}
              <strong className="text-slate-900">
                {isUsingCustomEnvFirebase
                  ? 'Variáveis de ambiente (VITE_FIREBASE_*)'
                  : 'Projeto Firebase dedicado (controlepamonharia)'}
              </strong>
            </p>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            O login e o armazenamento estão direcionados ao projeto{' '}
            <strong className="font-mono text-slate-800">controlepamonharia</strong>. Para usar
            variáveis de ambiente na Vercel, configure os campos de{' '}
            <span className="font-mono">.env.example</span>, mantenha Google e E-mail/Senha ativos
            em Authentication e publique <span className="font-mono">firestore.rules</span> no
            Console do Firebase.
          </p>
        </section>
      </div>

      {/* Registro de Auditoria */}
      <section className="rounded-2xl bg-white border border-slate-200/75 overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center gap-3">
          <History className="h-5 w-5 text-brand-800" />
          <div>
            <h2 className="text-base font-bold text-slate-900">Registro de alterações (Auditoria)</h2>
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
              <div key={log.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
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
    </div>
  );
}
