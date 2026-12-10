import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Database, DownloadCloud, FileUp, RefreshCw, Upload } from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { auth } from '../../lib/firebase';
import {
  fetchDatabaseStats,
  importBackupToNetlify,
  migrateFromFirestore,
  restoreFilesToNetlify,
} from '../../lib/migration';

const LABELS: Record<string, string> = {
  portfolio: 'Perfil',
  subjects: 'Materias',
  projects: 'Trabajos',
  attachments: 'Archivos',
  'attachments/chunks': 'Partes de archivos',
  reflections: 'Reflexiones',
  gallery: 'Galería',
  milestones: 'Hitos',
  subjectRoadmaps: 'Hojas de ruta',
  'subjectRoadmaps/chunks': 'Partes de hojas de ruta',
  scheduleDocuments: 'Cronogramas',
  'scheduleDocuments/chunks': 'Partes de cronogramas',
  ratings: 'Calificaciones',
  comments: 'Comentarios',
};

/**
 * Admin panel to move the portfolio into the Netlify database: load a backup
 * JSON, or copy everything (including uploaded files) from the old Firestore.
 */
export const DatabaseMigrationPanel: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { refreshFromCloud, pushToast } = usePortfolio();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return;
    setCounts(await fetchDatabaseStats(`Bearer ${await user.getIdToken()}`));
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const finish = async (title: string, description: string) => {
    await loadStats();
    await refreshFromCloud(true);
    pushToast({ title, description, tone: 'success' });
  };

  const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy('Cargando respaldo en Netlify…');
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      const result = await importBackupToNetlify(parsed);
      await finish('Respaldo cargado en Netlify', `${result.documents} documentos guardados.`);
    } catch (error) {
      pushToast({
        title: 'No se pudo cargar el respaldo',
        description: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setBusy(`Subiendo ${files.length} archivo(s) a Netlify…`);
    try {
      const result = await restoreFilesToNetlify(files);
      await finish(
        `${result.restored.length} archivo(s) restaurado(s)`,
        result.unmatched.length
          ? `Sin coincidencia por nombre: ${result.unmatched.join(', ')}`
          : 'Todos los archivos quedaron guardados en Netlify.'
      );
    } catch (error) {
      pushToast({
        title: 'No se pudieron restaurar los archivos',
        description: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleFirestoreMigration = async () => {
    setBusy('Copiando desde Firebase…');
    try {
      const result = await migrateFromFirestore((message) => setBusy(message));
      await finish(
        'Datos copiados desde Firebase',
        `${result.documents} documentos y ${result.chunks} partes de archivos guardados en Netlify.`
      );
    } catch (error) {
      pushToast({
        title: 'No se pudo copiar desde Firebase',
        description: error instanceof Error ? error.message : String(error),
        tone: 'error',
      });
    } finally {
      setBusy(null);
    }
  };

  const total = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : 0;
  const buttonClass =
    'inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50';

  return (
    <section
      className={`bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 shadow-xs ${className}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-orange-500/12 border border-orange-500/30 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0 mt-0.5">
            <Database className="w-5 h-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white leading-snug">
              Base de datos en Netlify
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-3xl">
              {counts === null
                ? 'Consultando…'
                : total === 0
                  ? 'Todavía está vacía. Cargá tu respaldo .json o copiá todo desde Firebase.'
                  : Object.entries(counts)
                      .map(([k, n]) => `${LABELS[k] || k}: ${n}`)
                      .join(' · ')}
            </p>
            {busy && <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">{busy}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => fileInputRef.current?.click()}
            className={`${buttonClass} bg-orange-600 hover:bg-orange-500 text-white`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Cargar respaldo (.json)</span>
          </button>
          <input
            ref={filesInputRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx"
            onChange={handleRestoreFiles}
            className="hidden"
          />
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => filesInputRef.current?.click()}
            className={`${buttonClass} bg-zinc-100 dark:bg-[#1D1D24] hover:bg-zinc-200 dark:hover:bg-[#272731] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100`}
          >
            <FileUp className="w-3.5 h-3.5 text-orange-500" />
            <span>Restaurar archivos</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void handleFirestoreMigration()}
            className={`${buttonClass} bg-zinc-100 dark:bg-[#1D1D24] hover:bg-zinc-200 dark:hover:bg-[#272731] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100`}
          >
            <DownloadCloud className="w-3.5 h-3.5 text-orange-500" />
            <span>Copiar todo desde Firebase</span>
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => void loadStats()}
            aria-label="Actualizar conteo"
            className={`${buttonClass} text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};
