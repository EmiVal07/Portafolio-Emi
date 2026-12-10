import React, { useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, Upload } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const QuotaRecoveryNotice: React.FC<{ className?: string }> = ({ className = '' }) => {
  const {
    quotaExceeded,
    usingSampleFallback,
    isSyncingCloud,
    refreshFromCloud,
    importPortfolioBackupJson,
    pushToast,
  } = usePortfolio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  if (!quotaExceeded || !usingSampleFallback) {
    return null;
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImporting(true);
    try {
      const text = await file.text();
      await importPortfolioBackupJson(text);
    } catch (error) {
      pushToast({
        title: 'No se pudo cargar el respaldo',
        description:
          error instanceof Error
            ? error.message
            : 'Verifica que el archivo sea un respaldo .json del portafolio.',
        tone: 'error',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <section
      role="status"
      aria-live="polite"
      className={`bg-white dark:bg-[#141418] border border-amber-500/55 rounded-2xl p-5 sm:p-6 shadow-xs ${className}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Tus datos están seguros en la nube (no se borraron)
            </p>
            <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white leading-snug">
              Límite diario de lectura alcanzado temporalmente
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-3xl">
              Todas tus materias, trabajos prácticos y documentos siguen guardados en Firestore, pero la base alcanzó su cuota diaria gratuita de lecturas y muestra temporalmente la vista base. Se restablece automáticamente alrededor de las 05:00 hs (Argentina). Si tenés un archivo de respaldo <span className="font-mono text-xs">.json</span> o ya lo abriste antes en el navegador habitual, podés restaurarlo al instante para tu presentación.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isSyncingCloud}
            onClick={() => void refreshFromCloud(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
            <span>{isSyncingCloud ? 'Reintentando...' : 'Reintentar nube'}</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={isImporting}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-zinc-100 dark:bg-[#1D1D24] hover:bg-zinc-200 dark:hover:bg-[#272731] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5 text-orange-500" />
            <span>{isImporting ? 'Cargando...' : 'Cargar respaldo (.json)'}</span>
          </button>
        </div>
      </div>
    </section>
  );
};
