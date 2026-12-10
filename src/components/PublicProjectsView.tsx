import React, { useMemo, useState } from 'react';
import {
  FileDown,
  FileText,
  Search,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  PedagogicalProject,
  PORTFOLIO_CATEGORIES,
  PortfolioCategory,
} from '../types/portfolio';
import { formatShortDate } from '../lib/dateUtils';
import { exportProjectToPdf } from '../lib/pdfExport';
import { parseEmbeddableVideoUrl } from '../lib/videoUtils';
import { ResilientImage } from './ResilientImage';

interface PublicProjectsViewProps {
  onSelectProject: (project: PedagogicalProject) => void;
  onExportFilteredDossier: (filtered: PedagogicalProject[], label: string) => void;
}

export const PublicProjectsView: React.FC<PublicProjectsViewProps> = ({
  onSelectProject,
  onExportFilteredDossier,
}) => {
  const { site, subjects, projects, attachments, pushToast } = usePortfolio();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('todas');
  const [selectedCategory, setSelectedCategory] = useState<PortfolioCategory | 'Todas'>('Todas');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const publicSubjects = useMemo(() => subjects.filter((s) => s.published), [subjects]);
  const publicProjects = useMemo(() => projects.filter((p) => p.published), [projects]);

  const allTags = useMemo(() => {
    const map = new Map<string, number>();
    publicProjects.forEach((p) => {
      p.tags.forEach((t) => map.set(t, (map.get(t) || 0) + 1));
    });
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag]) => tag);
  }, [publicProjects]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicProjects.filter((p) => {
      if (selectedSubjectId !== 'todas' && p.subjectId !== selectedSubjectId) return false;
      if (selectedCategory !== 'Todas' && p.category !== selectedCategory) return false;
      if (selectedTags.length > 0) {
        const lowerTags = p.tags.map((t) => t.toLowerCase());
        if (!selectedTags.every((st) => lowerTags.includes(st.toLowerCase()))) return false;
      }
      if (q) {
        const subj = publicSubjects.find((s) => s.id === p.subjectId);
        const hay = [
          p.code,
          p.title,
          p.category,
          subj?.name || '',
          p.summary,
          p.processDescription,
          p.learningObtained,
          ...p.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    publicProjects,
    publicSubjects,
    selectedSubjectId,
    selectedCategory,
    selectedTags,
    searchQuery,
  ]);

  const hasFilters =
    selectedSubjectId !== 'todas' ||
    selectedCategory !== 'Todas' ||
    selectedTags.length > 0 ||
    searchQuery.trim().length > 0;

  const clearAll = () => {
    setSelectedSubjectId('todas');
    setSelectedCategory('Todas');
    setSelectedTags([]);
    setSearchQuery('');
  };

  const buildScopeLabel = () => {
    const parts: string[] = [];
    if (selectedSubjectId !== 'todas') {
      const s = publicSubjects.find((item) => item.id === selectedSubjectId);
      if (s) parts.push(`Materia: ${s.name}`);
    }
    if (selectedCategory !== 'Todas') parts.push(`Categoría: ${selectedCategory}`);
    if (selectedTags.length > 0) parts.push(`Etiquetas: ${selectedTags.join(', ')}`);
    return parts.length > 0 ? parts.join(' · ') : 'Portafolio Completo';
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Archivo de Evidencias
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-1">
            Trabajos y actividades publicadas
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
            Filtra por materia, tipo de producción o etiquetas temáticas y descarga fichas o dossiers en formato PDF.
          </p>
        </div>

        {filteredProjects.length > 0 && (
          <button
            type="button"
            onClick={() => onExportFilteredDossier(filteredProjects, buildScopeLabel())}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
          >
            <FileDown className="w-4 h-4 text-orange-500" />
            <span>
              {hasFilters
                ? `Exportar selección (${filteredProjects.length})`
                : 'Exportar catálogo PDF'}
            </span>
          </button>
        )}
      </header>

      {/* Filter Bar */}
      <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <select
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              aria-label="Filtrar por materia"
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 min-h-[42px]"
            >
              <option value="todas">Todas las materias</option>
              {publicSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-8 relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, proceso, aprendizaje o etiqueta..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-orange-500 min-h-[42px]"
            />
          </div>
        </div>

        {/* Interactive Category Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Filtrar por categoría"
          className="flex items-center gap-1 p-1 bg-zinc-100 dark:bg-[#1B1B21] rounded-xl overflow-x-auto"
        >
          {(['Todas', ...PORTFOLIO_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-orange-600 text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {allTags.length > 0 && (
          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Etiquetas:</span>
            </span>
            {allTags.map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    setSelectedTags((prev) =>
                      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                    )
                  }
                  className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-zinc-50 dark:bg-[#1B1B21] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500/60'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
            {hasFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="inline-flex items-center gap-1 ml-auto text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Results Grid */}
      {filteredProjects.length === 0 ? (
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-12 text-center">
          <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
            No se encontraron trabajos con esos criterios
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer"
            >
              Mostrar todos los trabajos
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProjects.map((project) => {
            const subj = publicSubjects.find((s) => s.id === project.subjectId);
            const projFiles = attachments.filter(
              (a) => a.projectId === project.id && a.published
            );
            const parsedVideo = parseEmbeddableVideoUrl(project.videoUrl);
            return (
              <article
                key={project.id}
                onClick={() => onSelectProject(project)}
                className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer"
              >
                {project.coverImage ? (
                  <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                    <ResilientImage
                      src={project.coverImage}
                      alt={project.title}
                      fallbackTitle={project.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                ) : (
                  <div className="h-1.5 bg-orange-600" />
                )}

                <div className="p-6 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                      {project.code}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{project.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatShortDate(project.date)}</span>
                  </div>

                  {subj && (
                    <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mt-1.5 truncate">
                      {subj.name}
                    </p>
                  )}

                  <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 mt-2 leading-snug transition-colors">
                    {project.title}
                  </h2>

                  <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-3 line-clamp-3 leading-relaxed flex-1">
                    {project.summary || project.processDescription}
                  </p>

                  {project.tags.length > 0 && (
                    <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {project.tags.join(' · ')}
                    </p>
                  )}

                  <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-zinc-500 dark:text-zinc-400 truncate">
                      {parsedVideo.valid ? (
                        <Video className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      )}
                      <span className="truncate">
                        {parsedVideo.valid && projFiles.length > 0
                          ? `Video · ${projFiles.length} documento(s)`
                          : parsedVideo.valid
                            ? `Video (${parsedVideo.providerLabel})`
                            : projFiles.length > 0
                              ? `${projFiles.length} documento(s) Word/PDF`
                              : project.category}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        exportProjectToPdf(project, site, attachments, subjects);
                        pushToast({
                          title: `Ficha ${project.code} exportada en PDF`,
                          tone: 'success',
                        });
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
