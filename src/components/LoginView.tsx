import { useState } from 'react';
import { useApp } from '../contexts/AppContext';
import { BrandLogo } from './BrandLogo';

export function LoginView() {
  const { loginWithGoogle } = useApp();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao entrar com Google.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col items-center justify-center p-5 sm:p-8">
      <div className="w-full max-w-[380px] flex flex-col items-center">
        <div className="flex flex-col items-center text-center mb-7">
          <BrandLogo size="xl" className="mb-5" />
          <p className="text-sm text-slate-600 leading-relaxed">
            Entre para gerenciar vendas, trocas e fechamentos
          </p>
        </div>

        <div className="w-full rounded-3xl bg-white p-6 border border-slate-200/80 shadow-sm space-y-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleLogin}
            className="w-full min-h-[50px] flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-300 active:scale-[0.99] transition-all disabled:opacity-60"
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {busy ? 'Entrando...' : 'Continuar com Google'}
          </button>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs sm:text-sm text-red-700 leading-relaxed text-center"
            >
              {errorMsg}
            </div>
          )}
        </div>

        <p className="mt-5 text-xs text-slate-400 text-center">
          Somente usuários autorizados têm acesso.
        </p>
      </div>
    </div>
  );
}
