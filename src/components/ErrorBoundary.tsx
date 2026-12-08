import React from 'react';
import { BrandLogo } from './BrandLogo';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Erro inesperado na aplicação.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.includes('permission-denied') || friendly.includes('Missing or insufficient permissions')) {
        friendly =
          'Permissão insuficiente no Firestore. Confirme que seu e-mail está verificado e que sua sessão está ativa.';
      }
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F8F7] p-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 border border-slate-200 shadow-sm text-center">
            <div className="flex justify-center mb-5">
              <BrandLogo className="h-12 w-auto" />
            </div>
            <h1 className="text-lg font-bold text-slate-900">Algo impediu o carregamento</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 w-full min-h-[44px] rounded-xl bg-brand-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-900 transition-colors"
            >
              Recarregar aplicativo
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
