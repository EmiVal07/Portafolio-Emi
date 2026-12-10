import React, { useEffect, useState } from 'react';
import { FileDown, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PedagogicalProject } from '../types/portfolio';
import { exportDossierToPdf } from '../lib/pdfExport';

interface ExportDossierModalProps {
  filteredProjects?: PedagogicalProject[] | null;
  filterScopeLabel?: string;
  onClose: () => void;
}

export const ExportDossierModal: React.FC<ExportDossierModalProps> = ({
  filteredProjects,
  filterScopeLabel,
  onClose,
}) => {
  const { site, subjects, projects, attachments, reflections, milestones, pushToast } =
    usePortfolio();

  const publicProjects = projects.filter((p) => p.published);
  const publicReflections = reflections.filter((r) => r.published);
  const publicMilestones = milestones.filter((m) => m.published);

  const hasCustomSelection =
    Boolean(filteredProjects) &&
    filteredProjects!.length > 0 &&
    filteredProjects!.length < publicProjects.length;

  const [scope, setScope] = useState<'all' | 'filtered'>(
    hasCustomSelection ? 'filtered' : 'all'
  );
  const [includeReflections, setIncludeReflections] = useState(true);
  const [includeMilestones, setIncludeMilestones] = useState(site.showMilestones);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const targetProjects =
    scope === 'filtered' && filteredProjects ? filteredProjects : publicProjects;

  const handleExport = () => {
    setIsExporting(true);
    try {
      exportDossierToPdf({
        site,
        subjects: subjects.filter((s) => s.published),
        projects: targetProjects,
        attachments: attachments.filter((a) => a.published),
        reflections: publicReflections,
        milestones: publicMilestones,
        scopeLabel:
          scope === 'filtered' && filterScopeLabel
            ? filterScopeLabel
            : 'Portafolio Completo',
        includeReflections,
        includeMilestones,
      });
      pushToast({
        title: 'Dossier PDF descargado',
        description: `${targetProjects.length} evidencia(s) incluidas.`,
        tone: 'success',
      });
      onClose();
    } catch (error) {
      pushToast({
        title: 'Error al generar el PDF',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-dossier-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-zinc-50 dark:bg-[#1B1B21] border-b border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              Entrega para Supervisores
            </p>
            <h2
              id="export-dossier-title"
              className="font-display text-xl font-bold text-zinc-950 dark:text-white"
            >
              Exportar Dossier en PDF
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar exportación"
            className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Genera un documento PDF paginado con portada docente, índice de materias y trabajos, descripción de proceso, reflexión personal y documentos adjuntos.
          </p>

          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Alcance del dossier
            </span>
            <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B21] cursor-pointer">
              <input
                type="radio"
                name="dossier-scope"
                checked={scope === 'all'}
                onChange={() => setScope('all')}
                className="mt-0.5 accent-orange-600"
              />
              <div className="text-xs">
                <p className="font-semibold text-zinc-950 dark:text-white">
                  Portafolio completo ({publicProjects.length} trabajos)
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Incluye todas las evidencias publicadas en el sitio.
                </p>
              </div>
            </label>

            {hasCustomSelection && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-orange-500/40 bg-zinc-50 dark:bg-[#1B1B21] cursor-pointer">
                <input
                  type="radio"
                  name="dossier-scope"
                  checked={scope === 'filtered'}
                  onChange={() => setScope('filtered')}
                  className="mt-0.5 accent-orange-600"
                />
                <div className="text-xs">
                  <p className="font-semibold text-orange-600 dark:text-orange-400">
                    Solo selección actual ({filteredProjects!.length} trabajos)
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {filterScopeLabel || 'Filtros activos'}
                  </p>
                </div>
              </label>
            )}
          </div>

          <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-[#27272F]">
            <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Secciones complementarias
            </span>
            <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeReflections}
                onChange={(e) => setIncludeReflections(e.target.checked)}
                className="accent-orange-600"
              />
              <span>Incluir reflexiones docentes ({publicReflections.length})</span>
            </label>
            <label className="flex items-center gap-2.5 text-xs text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMilestones}
                onChange={(e) => setIncludeMilestones(e.target.checked)}
                className="accent-orange-600"
              />
              <span>Incluir cronograma de hitos ({publicMilestones.length})</span>
            </label>
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExport}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileDown className="w-4 h-4" />
              <span>{isExporting ? 'Generando...' : 'Descargar Dossier PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
