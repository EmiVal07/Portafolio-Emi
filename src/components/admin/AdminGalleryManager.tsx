import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { FIELD_LIMITS, GalleryImage } from '../../types/portfolio';
import { compressImageToDataUrl, downloadImageAsset } from '../../lib/fileUtils';
import { formatShortDate, todayIso } from '../../lib/dateUtils';
import { CompactSortMenu } from '../CompactSortMenu';
import { ResilientImage } from '../ResilientImage';

interface AdminGalleryManagerProps {
  initialSubjectFilter?: string;
}

type AdminGallerySort = 'date-desc' | 'date-asc' | 'title-asc';
type AdminGalleryScopeFilter = 'todas' | 'con_actividad' | 'sin_actividad';
type AdminGalleryVisibility = 'todas' | 'publicas' | 'ocultas';

const ADMIN_GALLERY_SORT_OPTIONS = [
  { id: 'date-desc', label: 'Más recientes' },
  { id: 'date-asc', label: 'Más antiguas' },
  { id: 'title-asc', label: 'Título A–Z' },
] as const;

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const AdminGalleryManager: React.FC<AdminGalleryManagerProps> = ({
  initialSubjectFilter = 'todas',
}) => {
  const {
    subjects,
    projects,
    gallery,
    saveGalleryImage,
    toggleGalleryPublished,
    deleteGalleryImage,
    pushToast,
  } = usePortfolio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<AdminGalleryScopeFilter>('todas');
  const [visibilityFilter, setVisibilityFilter] =
    useState<AdminGalleryVisibility>('todas');
  const [sortBy, setSortBy] = useState<AdminGallerySort>('date-desc');
  const [editing, setEditing] = useState<GalleryImage | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [subjectId, setSubjectId] = useState(
    initialSubjectFilter !== 'todas' ? initialSubjectFilter : ''
  );
  const [projectId, setProjectId] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [date, setDate] = useState(todayIso());
  const [published, setPublished] = useState(true);

  const availableProjectsForSubject = useMemo(() => {
    if (!subjectId) return projects;
    return projects.filter((p) => p.subjectId === subjectId);
  }, [projects, subjectId]);

  useEffect(() => {
    setSubjectFilter(initialSubjectFilter);
    if (initialSubjectFilter !== 'todas' && !editing) {
      setSubjectId(initialSubjectFilter);
    }
  }, [initialSubjectFilter, editing]);

  const resetForm = (defaultSubj = subjectFilter !== 'todas' ? subjectFilter : '') => {
    setEditing(null);
    setTitle('');
    setCaption('');
    setSubjectId(defaultSubj);
    setProjectId('');
    setImageDataUrl('');
    setDate(todayIso());
    setPublished(true);
  };

  const openEdit = (item: GalleryImage) => {
    setEditing(item);
    setTitle(item.title);
    setCaption(item.caption);
    setSubjectId(item.subjectId || '');
    setProjectId(item.projectId || '');
    setImageDataUrl(item.imageDataUrl);
    setDate(item.date || todayIso());
    setPublished(item.published);
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      pushToast({
        title: 'Formato no compatible',
        description: 'Selecciona una imagen JPG, PNG o WebP.',
        tone: 'warning',
      });
      e.target.value = '';
      return;
    }

    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.84);
      setImageDataUrl(compressed);
      if (!title.trim()) {
        const base = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
        setTitle(base.charAt(0).toUpperCase() + base.slice(1));
      }
    } catch {
      pushToast({
        title: 'No se pudo procesar la imagen',
        description: 'Prueba con otro archivo de imagen.',
        tone: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !imageDataUrl) {
      pushToast({
        title: 'Falta imagen o título',
        description: 'Sube una imagen y escribe un título breve.',
        tone: 'warning',
      });
      return;
    }

    setIsSaving(true);
    try {
      await saveGalleryImage(
        {
          subjectId,
          projectId,
          title: title.trim(),
          caption: caption.trim(),
          imageDataUrl,
          date,
          published,
        },
        editing?.id
      );
      resetForm();
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar la imagen',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = gallery.filter((g) => {
      const linkedProj = g.projectId
        ? projects.find((p) => p.id === g.projectId)
        : undefined;
      const resolvedSubjectId = g.subjectId || linkedProj?.subjectId || '';
      const subj = resolvedSubjectId
        ? subjects.find((s) => s.id === resolvedSubjectId)
        : undefined;

      if (subjectFilter === 'general' && resolvedSubjectId !== '') return false;
      if (
        subjectFilter !== 'todas' &&
        subjectFilter !== 'general' &&
        resolvedSubjectId !== subjectFilter
      ) {
        return false;
      }
      if (scopeFilter === 'con_actividad' && !g.projectId) return false;
      if (scopeFilter === 'sin_actividad' && Boolean(g.projectId)) return false;
      if (visibilityFilter === 'publicas' && !g.published) return false;
      if (visibilityFilter === 'ocultas' && g.published) return false;

      if (q) {
        const hay = normalizeSearchText(
          [
            g.title,
            g.caption,
            subj?.name || '',
            subj?.code || '',
            linkedProj?.code || '',
            linkedProj?.title || '',
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matches];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'date-asc':
          return a.date.localeCompare(b.date);
        case 'title-asc':
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        case 'date-desc':
        default:
          return b.date.localeCompare(a.date);
      }
    });
    return sorted;
  }, [
    gallery,
    projects,
    subjects,
    subjectFilter,
    searchQuery,
    scopeFilter,
    visibilityFilter,
    sortBy,
  ]);

  const hasActiveFilters =
    subjectFilter !== 'todas' ||
    searchQuery.trim().length > 0 ||
    scopeFilter !== 'todas' ||
    visibilityFilter !== 'todas' ||
    sortBy !== 'date-desc';

  const resetFilters = () => {
    setSubjectFilter('todas');
    setSearchQuery('');
    setScopeFilter('todas');
    setVisibilityFilter('todas');
    setSortBy('date-desc');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
          Organizadores Gráficos, Infografías e Imágenes Ilustrativas
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
          Galería de imágenes
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
          Sube organizadores gráficos, infografías o imágenes ilustrativas referidas a cada trabajo y vincúlalas a su materia.
        </p>
      </div>

      {/* Upload & Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-4 pb-4 mb-5 border-b border-zinc-200 dark:border-[#27272F]">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
            {editing ? 'Editar imagen de galería' : 'Subir nueva imagen'}
          </h3>
          {editing && (
            <button
              type="button"
              onClick={() => resetForm()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancelar edición</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Image Drop / Preview */}
          <div className="lg:col-span-5 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="hidden"
            />
            {imageDataUrl ? (
              <div className="relative rounded-xl overflow-hidden border border-zinc-200 dark:border-[#27272F] bg-zinc-100 dark:bg-[#1B1B21]">
                <ResilientImage
                  src={imageDataUrl}
                  alt={title || 'Vista previa'}
                  fallbackTitle={title || 'Vista previa'}
                  className="w-full aspect-[4/3] object-cover"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-3 right-3 px-3 py-1.5 text-xs font-semibold bg-black/80 hover:bg-orange-600 text-white rounded-lg transition-colors cursor-pointer"
                >
                  Cambiar imagen
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full aspect-[4/3] rounded-xl border-2 border-dashed border-zinc-300 dark:border-[#2F2F3B] bg-zinc-50 dark:bg-[#1B1B21] hover:border-orange-500/70 flex flex-col items-center justify-center gap-2.5 p-6 text-center transition-colors cursor-pointer"
              >
                <ImagePlus className="w-8 h-8 text-orange-500" />
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Seleccionar organizador gráfico, infografía o imagen
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    JPG, PNG o WebP · Alta nitidez para diagramas y textos
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* Fields */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block sm:col-span-2">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Título de la imagen *
                </span>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.gallery.title}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej: Infografía o mapa conceptual sobre planificación didáctica"
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Materia
                </span>
                <select
                  value={subjectId}
                  onChange={(e) => {
                    const nextSubj = e.target.value;
                    setSubjectId(nextSubj);
                    if (
                      projectId &&
                      nextSubj &&
                      projects.find((p) => p.id === projectId)?.subjectId !== nextSubj
                    ) {
                      setProjectId('');
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                >
                  <option value="">Galería general del portafolio</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Fecha
                </span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500 tabular-nums"
                />
              </label>

              <label className="block sm:col-span-2">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Trabajo práctico vinculado (opcional — aparecerá en el lateral derecho al abrir el trabajo)
                </span>
                <select
                  value={projectId}
                  onChange={(e) => {
                    const nextProjId = e.target.value;
                    setProjectId(nextProjId);
                    if (nextProjId && !subjectId) {
                      const matched = projects.find((p) => p.id === nextProjId);
                      if (matched?.subjectId) setSubjectId(matched.subjectId);
                    }
                  }}
                  className="w-full px-3 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                >
                  <option value="">Sin trabajo práctico específico</option>
                  {availableProjectsForSubject.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.title}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Descripción / pie de foto
              </span>
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.gallery.caption}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Explica el contexto pedagógico de esta imagen..."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              />
            </label>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="accent-orange-600 w-4 h-4"
                />
                <span>Visible en la página pública</span>
              </label>

              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? 'Guardando...'
                  : editing
                  ? 'Guardar cambios'
                  : 'Subir a la galería'}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Compact Search, Filter & Sort Controls */}
      <section
        aria-label="Buscar, filtrar y ordenar galería de imágenes"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar imagen por título, actividad o materia..."
              aria-label="Buscar imágenes"
              className="w-full pl-8 pr-8 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-orange-500 min-h-[36px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filtrar galería por materia"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 min-h-[36px] max-w-[220px] cursor-pointer"
          >
            <option value="todas">Todas las materias ({gallery.length})</option>
            <option value="general">Galería general</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>

          <CompactSortMenu
            value={sortBy}
            defaultValue="date-desc"
            options={ADMIN_GALLERY_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar imágenes"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">{filtered.length}</strong> de{' '}
              {gallery.length}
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

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div
            role="group"
            aria-label="Filtrar por vínculo con actividad"
            className="flex flex-wrap items-center gap-1"
          >
            {(
              [
                { id: 'todas', label: 'Todas' },
                { id: 'con_actividad', label: 'Con actividad' },
                { id: 'sin_actividad', label: 'Sin actividad' },
              ] as const
            ).map((opt) => {
              const active = scopeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScopeFilter(opt.id)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-3.5 w-px bg-zinc-200 dark:bg-[#27272F]"
          />

          <div
            role="group"
            aria-label="Filtrar por visibilidad"
            className="flex flex-wrap items-center gap-1"
          >
            {(
              [
                { id: 'publicas', label: 'Públicas' },
                { id: 'ocultas', label: 'Ocultas' },
              ] as const
            ).map((vis) => {
              const active = visibilityFilter === vis.id;
              return (
                <button
                  key={vis.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVisibilityFilter(active ? 'todas' : vis.id)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                  }`}
                >
                  {vis.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Gallery Grid */}
      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-[#141418] border border-dashed border-zinc-300 dark:border-[#2E2E38] rounded-2xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
            No hay imágenes en esta vista
          </p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {hasActiveFilters
              ? 'Probá cambiando la búsqueda o limpiando los filtros.'
              : 'Sube fotografías desde el panel superior para enriquecer tu portafolio visual.'}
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item) => {
            const linkedProj = projects.find((p) => p.id === item.projectId);
            const resolvedSubjectId = item.subjectId || linkedProj?.subjectId || '';
            const subj = subjects.find((s) => s.id === resolvedSubjectId);
            return (
              <article
                key={item.id}
                className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden flex flex-col"
              >
                <div className="relative">
                  <ResilientImage
                    src={item.imageDataUrl}
                    alt={item.title}
                    fallbackTitle={item.title}
                    className="w-full aspect-[4/3] object-cover"
                  />
                  <span
                    className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 text-[11px] font-semibold rounded-md ${
                      item.published
                        ? 'bg-black/75 text-emerald-400'
                        : 'bg-black/75 text-zinc-300'
                    }`}
                  >
                    {item.published ? 'Pública' : 'Oculta'}
                  </span>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="font-semibold text-orange-600 dark:text-orange-400 truncate">
                        {subj ? subj.name : 'Galería general'}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(item.date)}
                      </span>
                    </div>
                    <h4 className="font-display text-base font-bold text-zinc-950 dark:text-white line-clamp-1">
                      {item.title}
                    </h4>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {linkedProj
                        ? `Actividad: ${linkedProj.code} · ${linkedProj.title}`
                        : 'Sin actividad vinculada'}
                    </p>
                    {item.caption && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {item.caption}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void downloadImageAsset(item.imageDataUrl, item.title)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleGalleryPublished(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        {item.published ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ocultar</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Publicar</span>
                          </>
                        )}
                      </button>
                    </div>

                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteGalleryImage(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs text-zinc-500 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label="Eliminar imagen"
                        className="p-1 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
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
