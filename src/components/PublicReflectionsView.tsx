import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Download, RotateCcw, Search, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PedagogicalProject } from '../types/portfolio';
import { formatLongDate, formatShortDate } from '../lib/dateUtils';
import { downloadImageAsset } from '../lib/fileUtils';
import {
  buildUnifiedShowcaseReflections,
  ShowcaseReflectionItem,
} from '../lib/portfolioShowcase';
import { CompactSortMenu } from './CompactSortMenu';
import { ResilientImage } from './ResilientImage';

interface PublicReflectionsViewProps {
  onSelectProject?: (project: PedagogicalProject) => void;
}

type ReflectionTypeFilter = 'todas' | 'imagenes' | 'texto' | 'con_trabajo' | 'destacadas';
type ReflectionSortOption = 'featured' | 'date-desc' | 'date-asc' | 'title-asc';

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const REFLECTION_SORT_OPTIONS = [
  { id: 'featured', label: 'Destacadas primero' },
  { id: 'date-desc', label: 'Más recientes' },
  { id: 'date-asc', label: 'Más antiguas' },
  { id: 'title-asc', label: 'Título A–Z' },
] as const;

export const PublicReflectionsView: React.FC<PublicReflectionsViewProps> = ({
  onSelectProject,
}) => {
  const { subjects, projects, reflections, pushToast } = usePortfolio();
  const [typeFilter, setTypeFilter] = useState<ReflectionTypeFilter>('todas');
  const [subjectFilter, setSubjectFilter] = useState<string>('todas');
  const [sortBy, setSortBy] = useState<ReflectionSortOption>('featured');
  const [search, setSearch] = useState('');
  const [lightboxReflection, setLightboxReflection] =
    useState<ShowcaseReflectionItem | null>(null);

  useEffect(() => {
    if (!lightboxReflection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxReflection(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxReflection]);

  const unifiedReflections = useMemo(
    () => buildUnifiedShowcaseReflections(projects, reflections, subjects),
    [projects, reflections, subjects]
  );

  const availableSubjects = useMemo(() => {
    const ids = new Set(unifiedReflections.map((r) => r.subjectId).filter(Boolean));
    return subjects.filter((s) => s.published && ids.has(s.id));
  }, [unifiedReflections, subjects]);

  const subjectScoped = useMemo(() => {
    if (subjectFilter === 'todas') return unifiedReflections;
    return unifiedReflections.filter((r) => r.subjectId === subjectFilter);
  }, [unifiedReflections, subjectFilter]);

  const typeCounts = useMemo(() => {
    return {
      todas: subjectScoped.length,
      imagenes: subjectScoped.filter(
        (r) => Boolean(r.imageDataUrl?.trim()) || r.category === 'Imágenes'
      ).length,
      texto: subjectScoped.filter((r) => !r.imageDataUrl?.trim()).length,
      con_trabajo: subjectScoped.filter((r) => Boolean(r.projectId)).length,
      destacadas: subjectScoped.filter((r) => r.pinned).length,
    };
  }, [subjectScoped]);

  const visible = useMemo(() => {
    const q = normalizeSearchText(search.trim());
    const matches = subjectScoped.filter((r) => {
      if (
        typeFilter === 'imagenes' &&
        !r.imageDataUrl?.trim() &&
        r.category !== 'Imágenes'
      ) {
        return false;
      }
      if (typeFilter === 'texto' && Boolean(r.imageDataUrl?.trim())) {
        return false;
      }
      if (typeFilter === 'con_trabajo' && !r.projectId) {
        return false;
      }
      if (typeFilter === 'destacadas' && !r.pinned) {
        return false;
      }
      if (q) {
        const hay = normalizeSearchText(
          [
            r.title,
            r.content,
            r.category,
            r.subjectName,
            r.projectCode,
            r.projectTitle,
            ...r.tags,
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matches];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return b.date.localeCompare(a.date);
        case 'date-asc':
          return a.date.localeCompare(b.date);
        case 'title-asc':
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        case 'featured':
        default:
          return Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date);
      }
    });
    return sorted;
  }, [subjectScoped, typeFilter, search, sortBy]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    typeFilter !== 'todas' ||
    subjectFilter !== 'todas' ||
    sortBy !== 'featured';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('todas');
    setSubjectFilter('todas');
    setSortBy('featured');
  };

  const handleOpenProject = (projectId: string) => {
    if (!onSelectProject) return;
    const matched = projects.find((p) => p.id === projectId && p.published);
    if (matched) {
      setLightboxReflection(null);
      onSelectProject(matched);
    }
  };

  const handleImageDownload = async (imageUrl: string, title: string) => {
    try {
      await downloadImageAsset(imageUrl, title);
    } catch (error) {
      pushToast({
        title: 'No se pudo descargar la imagen',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    }
  };

  return (
    <div className="space-y-8">
      <header className="pb-6 border-b border-zinc-200 dark:border-[#27272F]">
        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
          Portafolio Pedagógico
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-1">
          Reflexiones
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
          Reflexiones construidas a lo largo de la formación y vinculadas a cada trabajo, con vista ampliada, descarga y acceso directo a la producción.
        </p>
      </header>

      {/* Compact Expanded Search + Icon Sort + Subtle Filter Buttons (Zero Scrollbars) */}
      <section
        aria-label="Buscar, filtrar y ordenar reflexiones"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar reflexiones por título, materia o actividad..."
              aria-label="Buscar reflexiones"
              className="w-full pl-8 pr-8 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-orange-500 min-h-[36px]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {availableSubjects.length > 1 && (
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filtrar reflexiones por materia"
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 min-h-[36px] max-w-[220px] cursor-pointer"
            >
              <option value="todas">Todas las materias</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}

          <CompactSortMenu
            value={sortBy}
            defaultValue="featured"
            options={REFLECTION_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar reflexiones"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">{visible.length}</strong> de{' '}
              {unifiedReflections.length}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>

        <div
          role="group"
          aria-label="Filtrar reflexiones por tipo"
          className="flex flex-wrap items-center gap-1"
        >
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
            Mostrar:
          </span>
          {(
            [
              { id: 'todas', label: 'Todas' },
              { id: 'imagenes', label: 'Imágenes' },
              { id: 'texto', label: 'Solo texto' },
              { id: 'con_trabajo', label: 'Con actividad' },
              { id: 'destacadas', label: 'Destacadas' },
            ] as const
          ).map((opt) => {
            const active = typeFilter === opt.id;
            const count = typeCounts[opt.id];
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(opt.id)}
                className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  active
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                    : count === 0
                    ? 'text-zinc-400 dark:text-zinc-600 hover:text-zinc-700 dark:hover:text-zinc-300'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                }`}
              >
                {opt.label}
                {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
              </button>
            );
          })}
        </div>
      </section>

      {visible.length === 0 ? (
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
            No hay reflexiones publicadas para esta búsqueda
          </p>
          {hasActiveFilters && (
            <div>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer filtros</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visible.map((ref) =>
            ref.imageDataUrl ? (
              <figure
                key={ref.id}
                onClick={() => setLightboxReflection(ref)}
                className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden cursor-pointer transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                  <ResilientImage
                    src={ref.imageDataUrl}
                    alt={ref.title}
                    fallbackTitle={ref.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <figcaption className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="truncate font-semibold text-orange-600 dark:text-orange-400">
                        {ref.subjectName || 'Portafolio general'}
                        {ref.pinned ? ' · Destacada' : ''}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(ref.date)}
                      </span>
                    </div>
                    <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 leading-snug line-clamp-2 transition-colors">
                      {ref.title}
                    </h2>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {ref.projectTitle
                        ? `Actividad: ${ref.projectCode ? `${ref.projectCode} · ` : ''}${ref.projectTitle}`
                        : 'Reflexión general de la materia'}
                    </p>
                    {ref.content && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3 pt-1">
                        {ref.content}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleImageDownload(ref.imageDataUrl, ref.title);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar</span>
                    </button>

                    {ref.projectId && onSelectProject ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenProject(ref.projectId);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0 cursor-pointer"
                      >
                        <span>Abrir trabajo</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        Ampliar
                      </span>
                    )}
                  </div>
                </figcaption>
              </figure>
            ) : (
              <article
                key={ref.id}
                className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 flex flex-col justify-between space-y-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-orange-600 dark:text-orange-400">
                      {ref.subjectName || 'Reflexión'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatLongDate(ref.date)}</span>
                    {ref.pinned && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          Destacada
                        </span>
                      </>
                    )}
                  </div>

                  <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-2.5 leading-snug">
                    {ref.title}
                  </h2>

                  {ref.content && (
                    <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-300 leading-[1.7] whitespace-pre-line line-clamp-6">
                      {ref.content}
                    </p>
                  )}
                </div>

                {(ref.projectId || ref.tags.length > 0) && (
                  <div className="pt-3.5 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="truncate">
                      {ref.projectTitle
                        ? `Actividad: ${ref.projectCode} · ${ref.projectTitle}`
                        : ref.tags.join(' · ')}
                    </span>

                    {ref.projectId && onSelectProject && (
                      <button
                        type="button"
                        onClick={() => handleOpenProject(ref.projectId)}
                        className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0 cursor-pointer"
                      >
                        <span>Abrir trabajo</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </article>
            )
          )}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxReflection && lightboxReflection.imageDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxReflection(null)}
        >
          <div
            className="max-w-4xl w-full bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-zinc-950 dark:text-white truncate">
                  {lightboxReflection.title}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {lightboxReflection.subjectName
                    ? `Materia: ${lightboxReflection.subjectName}`
                    : 'Portafolio general'}
                  {lightboxReflection.projectTitle
                    ? ` · Actividad: ${lightboxReflection.projectCode ? `${lightboxReflection.projectCode} · ` : ''}${lightboxReflection.projectTitle}`
                    : ''}
                  {' · '}
                  <span className="font-mono tabular-nums">
                    {formatShortDate(lightboxReflection.date)}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void handleImageDownload(
                      lightboxReflection.imageDataUrl,
                      lightboxReflection.title
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-100 dark:bg-[#1E1E26] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </button>
                {lightboxReflection.projectId && onSelectProject && (
                  <button
                    type="button"
                    onClick={() => handleOpenProject(lightboxReflection.projectId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer"
                  >
                    <span>Abrir trabajo</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxReflection(null)}
                  aria-label="Cerrar imagen"
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[72vh] overflow-hidden">
              <ResilientImage
                src={lightboxReflection.imageDataUrl}
                alt={lightboxReflection.title}
                fallbackTitle={lightboxReflection.title}
                className="max-h-[72vh] w-auto object-contain"
              />
            </div>
            {lightboxReflection.content && (
              <p className="px-5 py-4 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                {lightboxReflection.content}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
