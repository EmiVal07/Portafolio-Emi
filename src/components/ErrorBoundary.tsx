import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    let readable = 'Ocurrió un inconveniente inesperado al cargar los datos del portafolio.';
    const rawMsg = error.message || '';
    const isQuotaString = (text: string) => {
      const lower = text.toLowerCase();
      return (
        lower.includes('quota') ||
        lower.includes('resource-exhausted') ||
        lower.includes('resource_exhausted')
      );
    };

    try {
      const parsed = JSON.parse(rawMsg);
      if (parsed?.error) {
        const errText = String(parsed.error);
        if (isQuotaString(errText)) {
          readable =
            'Se alcanzó temporalmente el límite diario de lectura de Firestore. La cuota se restablece al día siguiente (00:00 hora del Pacífico).';
        } else if (errText.includes('Missing or insufficient permissions')) {
          readable =
            'No cuentas con permisos suficientes para esta operación. Si estás editando en /admin, verifica que iniciaste sesión con tu cuenta administradora de Google.';
        } else {
          readable = errText;
        }
      }
    } catch {
      if (isQuotaString(rawMsg)) {
        readable =
          'Se alcanzó temporalmente el límite diario de lectura de Firestore. La cuota se restablece al día siguiente (00:00 hora del Pacífico).';
      } else if (rawMsg) {
        readable = rawMsg;
      }
    }
    return { hasError: true, errorMessage: readable };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Portfolio ErrorBoundary caught:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0B0D] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-8">
            <div className="flex items-center gap-2.5 text-orange-600 dark:text-orange-400 mb-4">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold">Aviso de conexión</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-zinc-950 dark:text-zinc-50 mb-3">
              No se pudo completar la operación
            </h1>
            <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reintentar</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
