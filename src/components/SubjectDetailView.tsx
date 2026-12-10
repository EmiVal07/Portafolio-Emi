import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Images,
  MessageSquare,
  RotateCcw,
  Route,
  Search,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  compareProjectsByOrder,
  PedagogicalProject,
  PORTFOLIO_CATEGORIES,
  PortfolioCategory,
  Subject,
} from '../types/portfolio';
import { formatLongDate, formatShortDate } from '../lib/dateUtils';
import { downloadImageAsset, formatBytes } from '../lib/fileUtils';
import { parseEmbeddableVideoUrl } from '../lib/videoUtils';
import {
  buildUnifiedShowcaseImages,
  buildUnifiedShowcaseReflections,
} from '../lib/portfolioShowcase';
import { CompactSortMenu } from './CompactSortMenu';
import { InlineStarRating } from './InlineStarRating';
import { ResilientImage } from './ResilientImage';
import {
  computeScheduleCourseOverview,
  SubjectCoursePhase,
} from '../lib/scheduleStatus';

interface SubjectDetailViewProps {
  subject: Subject;
  onBack: () => void;
  onSelectProject: (project: PedagogicalProject) => void;
}

interface SubjectLightboxItem {
  id: string;
  title: string;
  caption: string;
  date: string;
  imageDataUrl: string;
  subjectName?: string;
  projectId: string;
  projectCode?: string;
  projectTitle?: string;
  sourceLabel: string;
}

type SubjectTab = 'trabajos' | 'hoja_de_ruta' | 'galeria' | 'reflexiones' | 'descripcion';
type ProjectSortOption =
  | 'custom'
  | 'code-asc'
  | 'date-desc'
  | 'date-asc'
  | 'rating-desc'
  | 'title-asc'
  | 'comments-desc';
type ProjectResourceFilter =
  | 'all'
  | 'pdf'
  | 'word'
  | 'video'
  | 'reflection'
  | 'images'
  | 'comments';

const PROJECT_SORT_OPTIONS = [
  { id: 'custom', label: 'Orden de la materia' },
  { id: 'code-asc', label: 'Código (TP-01…)' },
  { id: 'date-desc', label: 'Más recientes' },
  { id: 'date-asc', label: 'Más antiguos' },
  { id: 'rating-desc', label: 'Mejor calificación' },
  { id: 'title-asc', label: 'Título A–Z' },
  { id: 'comments-desc', label: 'Más comentados' },
] as const;

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const SubjectDetailView: React.FC<SubjectDetailViewProps> = ({
  subject,
  onBack,
  onSelectProject,
}) => {
  const {
    subjects,
    subjectRoadmaps,
    scheduleDocument,
    scheduleDocuments,
    projects,
    attachments,
    reflections,
    gallery,
    milestones,
    getSubjectRoadmap,
    downloadSubjectRoadmapFile,
    getProjectRatingSummary,
    rateProject,
    getSubjectRatingSummary,
    rateSubject,
    getProjectComments,
    pushToast,
  } = usePortfolio();
  const [activeSubTab, setActiveSubTab] = useState<SubjectTab>('trabajos');
  const [lightboxImage, setLightboxImage] = useState<SubjectLightboxItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PortfolioCategory | 'Todas'>('Todas');
  const [resourceFilter, setResourceFilter] = useState<ProjectResourceFilter>('all');
  const [sortBy, setSortBy] = useState<ProjectSortOption>('custom');

  const rawRoadmap = getSubjectRoadmap(subject.id);
  const subjectRoadmap = rawRoadmap && rawRoadmap.published ? rawRoadmap : null;

  const subjectCourseStatus = useMemo(() => {
    const overview = computeScheduleCourseOverview({
      subjects: subjects.filter((s) => s.published),
      milestones,
      scheduleDocument,
      scheduleDocuments,
      subjectRoadmaps,
      onlyPublished: true,
    });
    return overview.statusBySubject.get(subject.id) || null;
  }, [subjects, milestones, scheduleDocument, scheduleDocuments, subjectRoadmaps, subject.id]);

  const subjectPhase: SubjectCoursePhase = subjectCourseStatus?.phase || 'proxima';
  const subjectBadgeConfig =
    subjectPhase === 'cursando'
      ? {
          label: 'Cursando actualmente',
          borderClass: 'border-emerald-400/50',
          iconClass: 'text-emerald-400',
          Icon: BookOpen,
          tooltip: subjectCourseStatus?.nextEvent
            ? `Cursando actualmente · Próxima fecha: ${formatShortDate(subjectCourseStatus.nextEvent.dueDate)}`
            : 'Materia actualmente en curso según el cronograma',
        }
      : subjectPhase === 'cursada'
      ? {
          label: 'Materia cursada',
          borderClass: 'border-sky-400/50',
          iconClass: 'text-sky-400',
          Icon: CheckCircle2,
          tooltip: subjectCourseStatus?.lastDate
            ? `Materia cursada · Finalizó el ${formatShortDate(subjectCourseStatus.lastDate)}`
            : 'Materia ya cursada según el cronograma',
        }
      : {
          label: 'Próximamente a cursar',
          borderClass: 'border-amber-400/45',
          iconClass: 'text-amber-300',
          Icon: CalendarClock,
          tooltip:
            subjectCourseStatus?.hasScheduleDates && subjectCourseStatus.firstDate
              ? `Próximamente a cursar · Inicia el ${formatShortDate(subjectCourseStatus.firstDate)}`
              : 'Próximamente a cursar',
        };
  const SubjectBadgeIcon = subjectBadgeConfig.Icon;

  const roadmapDates = useMemo(
    () =>
      milestones
        .filter(
          (m) =>
            m.published &&
            m.subjectId === subject.id &&
            m.source === 'subject_roadmap'
        )
        .sort(
          (a, b) =>
            a.dueDate.localeCompare(b.dueDate) ||
            (a.dueTime || '').localeCompare(b.dueTime || '')
        ),
    [milestones, subject.id]
  );

  useEffect(() => {
    setSearchQuery('');
    setCategoryFilter('Todas');
    setResourceFilter('all');
    setSortBy('custom');
  }, [subject.id]);

  useEffect(() => {
    if (activeSubTab === 'hoja_de_ruta' && !subjectRoadmap) {
      setActiveSubTab('trabajos');
    }
  }, [activeSubTab, subjectRoadmap]);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const handleImageDownload = async (imageUrl: string, imageTitle: string) => {
    try {
      await downloadImageAsset(imageUrl, imageTitle);
    } catch (error) {
      pushToast({
        title: 'No se pudo descargar la imagen',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    }
  };

  const subjectProjects = useMemo(
    () =>
      projects
        .filter((p) => p.published && p.subjectId === subject.id)
        .sort(compareProjectsByOrder),
    [projects, subject.id]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: subjectProjects.length };
    for (const cat of PORTFOLIO_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const proj of subjectProjects) {
      counts[proj.category] = (counts[proj.category] || 0) + 1;
    }
    return counts;
  }, [subjectProjects]);

  const projectHasResource = (
    project: PedagogicalProject,
    res: Exclude<ProjectResourceFilter, 'all'>
  ): boolean => {
    const projFiles = attachments.filter(
      (a) => a.projectId === project.id && a.published
    );
    switch (res) {
      case 'pdf':
        return projFiles.some((f) => f.fileKind === 'pdf');
      case 'word':
        return projFiles.some((f) => f.fileKind === 'word');
      case 'video':
        return (
          parseEmbeddableVideoUrl(project.videoUrl).valid ||
          project.category === 'Videos'
        );
      case 'reflection':
        return (
          Boolean(project.learningImage?.trim() || project.learningObtained.trim()) ||
          project.category === 'Reflexiones' ||
          reflections.some((r) => r.published && r.projectId === project.id)
        );
      case 'images':
        return (
          project.category === 'Imágenes' ||
          Boolean(project.learningImage?.trim()) ||
          gallery.some(
            (g) => g.published && g.projectId === project.id && Boolean(g.imageDataUrl?.trim())
          ) ||
          reflections.some(
            (r) => r.published && r.projectId === project.id && Boolean(r.imageDataUrl?.trim())
          )
        );
      case 'comments':
        return getProjectComments(project.id).length > 0;
    }
  };

  const resourceCounts = useMemo(() => {
    const keys: Exclude<ProjectResourceFilter, 'all'>[] = [
      'pdf',
      'word',
      'video',
      'reflection',
      'images',
      'comments',
    ];
    const counts: Record<Exclude<ProjectResourceFilter, 'all'>, number> = {
      pdf: 0,
      word: 0,
      video: 0,
      reflection: 0,
      images: 0,
      comments: 0,
    };
    for (const proj of subjectProjects) {
      for (const k of keys) {
        if (projectHasResource(proj, k)) counts[k] += 1;
      }
    }
    return counts;
  }, [subjectProjects, attachments, reflections, gallery, getProjectComments]);

  const filteredAndSortedProjects = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery.trim());

    const matches = subjectProjects.filter((project) => {
      if (categoryFilter !== 'Todas' && project.category !== categoryFilter) {
        return false;
      }

      const projFiles = attachments.filter(
        (a) => a.projectId === project.id && a.published
      );

      if (resourceFilter !== 'all' && !projectHasResource(project, resourceFilter)) {
        return false;
      }

      if (normalizedQuery) {
        const haystack = normalizeSearchText(
          [
            project.code,
            project.title,
            project.summary,
            project.processDescription,
            project.competencies,
            project.category,
            project.date,
            ...project.tags,
            ...projFiles.map((f) => f.fileName),
          ].join(' ')
        );
        if (!haystack.includes(normalizedQuery)) {
          return false;
        }
      }

      return true;
    });

    const sorted = [...matches];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return (
            b.date.localeCompare(a.date) ||
            a.code.localeCompare(b.code, 'es', { numeric: true, sensitivity: 'base' })
          );
        case 'date-asc':
          return (
            a.date.localeCompare(b.date) ||
            a.code.localeCompare(b.code, 'es', { numeric: true, sensitivity: 'base' })
          );
        case 'rating-desc': {
          const ra = getProjectRatingSummary(a.id);
          const rb = getProjectRatingSummary(b.id);
          if (rb.average !== ra.average) return rb.average - ra.average;
          if (rb.count !== ra.count) return rb.count - ra.count;
          return a.code.localeCompare(b.code, 'es', { numeric: true, sensitivity: 'base' });
        }
        case 'title-asc':
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        case 'comments-desc': {
          const ca = getProjectComments(a.id).length;
          const cb = getProjectComments(b.id).length;
          if (cb !== ca) return cb - ca;
          return b.date.localeCompare(a.date);
        }
        case 'code-asc':
          return (
            a.code.localeCompare(b.code, 'es', { numeric: true, sensitivity: 'base' }) ||
            a.date.localeCompare(b.date)
          );
        case 'custom':
        default:
          return compareProjectsByOrder(a, b);
      }
    });

    return sorted;
  }, [
    subjectProjects,
    searchQuery,
    categoryFilter,
    resourceFilter,
    sortBy,
    attachments,
    reflections,
    gallery,
    getProjectRatingSummary,
    getProjectComments,
  ]);

  const hasActiveProjectFilters =
    searchQuery.trim().length > 0 ||
    categoryFilter !== 'Todas' ||
    resourceFilter !== 'all' ||
    sortBy !== 'custom';

  const resetProjectFilters = () => {
    setSearchQuery('');
    setCategoryFilter('Todas');
    setResourceFilter('all');
    setSortBy('custom');
  };

  const subjectReflections = useMemo(
    () => buildUnifiedShowcaseReflections(projects, reflections, subjects, subject.id),
    [projects, reflections, subjects, subject.id]
  );

  const subjectGallery = useMemo(
    () => buildUnifiedShowcaseImages(projects, gallery, subjects, subject.id),
    [projects, gallery, subjects, subject.id]
  );

  const hasAnyContent =
    subjectProjects.length > 0 ||
    subjectGallery.length > 0 ||
    subjectReflections.length > 0 ||
    Boolean(subjectRoadmap);

  const subjectRating = getSubjectRatingSummary(subject.id);

  const openLinkedProject = (projectId: string) => {
    const matched = projects.find((p) => p.id === projectId && p.published);
    if (matched) {
      setLightboxImage(null);
      onSelectProject(matched);
    }
  };

  return (
    <div className="space-y-8">
      {/* Back Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Volver a materias</span>
        </button>
      </div>

      {/* Subject Hero Header */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                {subject.code}
              </span>
              {subject.term && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{subject.term}</span>
                </>
              )}
              {subject.professor && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{subject.professor}</span>
                </>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-3 leading-tight">
              {subject.name}
            </h1>

            <p className="text-sm sm:text-[15px] text-zinc-600 dark:text-zinc-300 mt-4 leading-relaxed">
              {subject.shortDescription || subject.fullDescription}
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <span>
                <strong className="text-zinc-950 dark:text-white">{subjectProjects.length}</strong>{' '}
                trabajos prácticos
              </span>
              <span>
                <strong className="text-zinc-950 dark:text-white">{subjectGallery.length}</strong>{' '}
                imágenes
              </span>
              <span>
                <strong className="text-zinc-950 dark:text-white">{subjectReflections.length}</strong>{' '}
                reflexiones
              </span>
              {subjectRoadmap && (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('hoja_de_ruta')}
                  className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>Hoja de ruta</span>
                </button>
              )}
            </div>

            <InlineStarRating
              summary={subjectRating}
              onRate={(stars) => rateSubject(subject.id, stars)}
              ariaLabel={`Calificar la materia ${subject.name}`}
              size="sm"
              showHelperText
            />
          </div>
        </div>

        <div className="relative lg:col-span-5 min-h-[240px] lg:min-h-0 bg-zinc-100 dark:bg-[#1B1B21]">
          <ResilientImage
            src={subject.coverImage}
            alt={subject.name}
            fallbackTitle={subject.name}
            className="w-full h-full object-cover"
          />
          <span
            title={subjectBadgeConfig.tooltip}
            className={`absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-950/80 text-white backdrop-blur-sm border ${subjectBadgeConfig.borderClass} text-xs font-semibold tracking-tight shadow-sm`}
          >
            <SubjectBadgeIcon
              className={`w-3.5 h-3.5 shrink-0 ${subjectBadgeConfig.iconClass}`}
              aria-hidden="true"
            />
            <span>{subjectBadgeConfig.label}</span>
          </span>
        </div>
      </section>

      {/* Clear Empty Subject Notice when nothing is uploaded yet */}
      {!hasAnyContent && activeSubTab !== 'descripcion' && (
        <div className="bg-white dark:bg-[#141418] border border-dashed border-zinc-300 dark:border-[#2F2F3B] rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-center text-orange-600 dark:text-orange-400">
            <FolderOpen className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
            No hay archivos cargados en esta materia
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-lg mx-auto leading-relaxed">
            Todavía no hay trabajos prácticos, imágenes ni reflexiones publicadas para este espacio curricular.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => setActiveSubTab('descripcion')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              Ver descripción y enfoque de la materia
            </button>
          </div>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Contenido de la materia"
        className="flex flex-wrap items-center gap-1 p-1 bg-zinc-200/70 dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl w-fit max-w-full"
      >
        {(
          [
            { id: 'trabajos', label: `Trabajos prácticos (${subjectProjects.length})` },
            ...(subjectRoadmap
              ? [{ id: 'hoja_de_ruta' as const, label: 'Hoja de ruta' }]
              : []),
            { id: 'galeria', label: `Imágenes (${subjectGallery.length})` },
            { id: 'reflexiones', label: `Reflexiones (${subjectReflections.length})` },
            { id: 'descripcion', label: 'Descripción' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeSubTab === tab.id}
            onClick={() => setActiveSubTab(tab.id)}
            className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-orange-600 text-white'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Hoja de Ruta (read-only structured view of the uploaded document; never modifies trabajos prácticos) */}
      {activeSubTab === 'hoja_de_ruta' && subjectRoadmap && (
        <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-zinc-200 dark:border-[#27272F] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
                <Route className="w-3.5 h-3.5" />
                <span>HOJA DE RUTA · {subject.code}</span>
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white leading-tight">
                {subjectRoadmap.title}
              </h2>
              {subjectRoadmap.fileName && (
                <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                  {subjectRoadmap.fileKind === 'pdf' ? 'PDF' : 'Word'} · {subjectRoadmap.fileName}
                  {subjectRoadmap.sizeBytes > 0 ? ` · ${formatBytes(subjectRoadmap.sizeBytes)}` : ''}
                </p>
              )}
            </div>

            {subjectRoadmap.chunkCount > 0 && (
              <button
                type="button"
                onClick={() => void downloadSubjectRoadmapFile(subjectRoadmap)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  Descargar {subjectRoadmap.fileKind === 'pdf' ? 'PDF' : 'Word'} original
                </span>
              </button>
            )}
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {subjectRoadmap.summary && (
              <div className="space-y-2">
                <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  Resumen de la cursada
                </h3>
                <p className="text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] max-w-prose whitespace-pre-line">
                  {subjectRoadmap.summary}
                </p>
              </div>
            )}

            {(subjectRoadmap.objectives || subjectRoadmap.evaluationCriteria) && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-zinc-200 dark:border-[#27272F]">
                {subjectRoadmap.objectives && (
                  <div className="space-y-2">
                    <h3 className="font-display text-base font-bold text-orange-600 dark:text-orange-400">
                      Propósitos y objetivos
                    </h3>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                      {subjectRoadmap.objectives}
                    </p>
                  </div>
                )}

                {subjectRoadmap.evaluationCriteria && (
                  <div className="space-y-2">
                    <h3 className="font-display text-base font-bold text-orange-600 dark:text-orange-400">
                      Criterios de evaluación y acreditación
                    </h3>
                    <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                      {subjectRoadmap.evaluationCriteria}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="pt-6 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-500" />
                <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  Fechas claves{roadmapDates.length > 0 ? ` (${roadmapDates.length})` : ''}
                </h3>
              </div>
              {roadmapDates.length > 0 ? (
                <div className="divide-y divide-zinc-200 dark:divide-[#27272F] border border-zinc-200 dark:border-[#27272F] rounded-xl">
                  {roadmapDates.map((ev) => (
                    <div
                      key={ev.id}
                      className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                          {ev.title}
                        </p>
                        {ev.notes && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                            {ev.notes}
                          </p>
                        )}
                      </div>
                      <p className="font-mono text-xs text-orange-600 dark:text-orange-400 shrink-0 tabular-nums">
                        {formatLongDate(ev.dueDate)}
                        {ev.endDate && ev.endDate !== ev.dueDate
                          ? ` → ${formatLongDate(ev.endDate)}`
                          : ''}
                        {ev.dueTime ? ` · ${ev.dueTime}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  No hay fechas claves registradas en esta hoja de ruta por el momento.
                </p>
              )}
            </div>

            {subjectRoadmap.scheduleNotes && (
              <div className="pt-6 border-t border-zinc-200 dark:border-[#27272F] space-y-2">
                <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                  Modalidad y notas de cursado
                </h3>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-prose whitespace-pre-line">
                  {subjectRoadmap.scheduleNotes}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 1: Trabajos Prácticos — Cover image prominently on the LEFT, text & actions on the RIGHT */}
      {activeSubTab === 'trabajos' && hasAnyContent && (
        subjectProjects.length === 0 ? (
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              No hay trabajos prácticos cargados en esta materia
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Las producciones y trabajos prácticos de este espacio curricular estarán disponibles aquí próximamente.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Compact Search, Filter & Sort Controls (Subtle Buttons, Zero Scrollbars) */}
            <section
              aria-label="Buscar, filtrar y ordenar trabajos prácticos"
              className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
            >
              {/* Row 1: Expanded Search + Compact Sort Icon + Result Counter */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar trabajo práctico, código, contenido o archivo..."
                    aria-label="Buscar trabajos prácticos en esta materia"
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

                <CompactSortMenu
                  value={sortBy}
                  defaultValue="code-asc"
                  options={PROJECT_SORT_OPTIONS}
                  onChange={setSortBy}
                  ariaLabel="Ordenar trabajos prácticos"
                />

                <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                  <span>
                    <strong className="text-zinc-900 dark:text-white">
                      {filteredAndSortedProjects.length}
                    </strong>{' '}
                    de {subjectProjects.length}
                  </span>
                  {hasActiveProjectFilters && (
                    <button
                      type="button"
                      onClick={resetProjectFilters}
                      className="inline-flex items-center gap-1 text-xs font-medium text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Limpiar</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Row 2: Subtle Category & Content Toggle Buttons (flex-wrap, no scrollbars) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <div
                  role="group"
                  aria-label="Filtrar por categoría"
                  className="flex flex-wrap items-center gap-1"
                >
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
                    Categoría:
                  </span>
                  {(['Todas', ...PORTFOLIO_CATEGORIES] as const).map((cat) => {
                    const count = categoryCounts[cat] || 0;
                    const active = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                          active
                            ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                            : count === 0
                            ? 'text-zinc-400 dark:text-zinc-600 hover:text-zinc-700 dark:hover:text-zinc-300'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                        }`}
                      >
                        {cat}
                        {count > 0 && (
                          <span className="ml-1 opacity-70">{count}</span>
                        )}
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
                  aria-label="Filtrar por recurso incluido"
                  className="flex flex-wrap items-center gap-1"
                >
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
                    Con:
                  </span>
                  {(
                    [
                      { id: 'pdf', label: 'PDF' },
                      { id: 'word', label: 'Word' },
                      { id: 'video', label: 'Video' },
                      { id: 'reflection', label: 'Reflexión' },
                      { id: 'images', label: 'Imágenes' },
                      { id: 'comments', label: 'Comentarios' },
                    ] as const
                  ).map((res) => {
                    const active = resourceFilter === res.id;
                    const count = resourceCounts[res.id];
                    return (
                      <button
                        key={res.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setResourceFilter(active ? 'all' : res.id)
                        }
                        className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                          active
                            ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                            : count === 0
                            ? 'text-zinc-400 dark:text-zinc-600 hover:text-zinc-700 dark:hover:text-zinc-300'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                        }`}
                      >
                        {res.label}
                        {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {filteredAndSortedProjects.length === 0 ? (
              <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center space-y-3">
                <p className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
                  No se encontraron trabajos con esos criterios
                </p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                  Probá cambiando las palabras de búsqueda o limpiando los filtros de categoría y contenido.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={resetProjectFilters}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer min-h-[40px]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restablecer filtros</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredAndSortedProjects.map((project, index) => {
                  const projFiles = attachments.filter(
                    (a) => a.projectId === project.id && a.published
                  );
                  const projImagesCount = gallery.filter(
                    (g) => g.published && g.projectId === project.id
                  ).length;
                  const projReflectionsCount =
                    reflections.filter((r) => r.published && r.projectId === project.id).length +
                    (project.learningImage || project.learningObtained.trim() ? 1 : 0);
                  const projCommentsCount = getProjectComments(project.id).length;
                  const rating = getProjectRatingSummary(project.id);
                  const parsedVideo = parseEmbeddableVideoUrl(project.videoUrl);

              return (
                <article
                  key={project.id}
                  onClick={() => onSelectProject(project)}
                  className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden cursor-pointer transition-colors"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
                    {/* LEFT PROTAGONIST COVER IMAGE */}
                    <div className="md:col-span-5 relative aspect-[4/3] md:aspect-auto md:min-h-[260px] bg-zinc-100 dark:bg-[#1B1B21] overflow-hidden border-b md:border-b-0 md:border-r border-zinc-200 dark:border-[#27272F]">
                      <ResilientImage
                        src={project.coverImage}
                        alt={project.title}
                        fallbackTitle={`${project.code} · ${project.title}`}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-black/70 backdrop-blur-xs font-mono text-[11px] font-semibold text-white tabular-nums">
                        {String(index + 1).padStart(2, '0')} · {project.code}
                      </span>
                    </div>

                    {/* RIGHT TEXT, FILES, RATING & ACTION */}
                    <div className="md:col-span-7 p-5 sm:p-6 lg:p-7 flex flex-col justify-between gap-5">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="font-semibold text-orange-600 dark:text-orange-400">
                            {project.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatShortDate(project.date)}
                          </span>
                          {(project.learningImage || project.learningObtained.trim()) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-300">
                                <Sparkles className="w-3 h-3 text-orange-500" />
                                <span>Con reflexión</span>
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="font-display text-xl sm:text-2xl font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 leading-snug transition-colors">
                          {project.title}
                        </h3>

                        <p className="text-sm text-zinc-600 dark:text-zinc-400 line-clamp-3 leading-relaxed">
                          {project.summary || project.processDescription}
                        </p>

                        {/* Organized Files & Video Inside This Production */}
                        <div className="pt-2 space-y-2">
                          {parsedVideo.valid && (
                            <div className="inline-flex items-center gap-2 text-xs font-medium text-orange-600 dark:text-orange-400">
                              <Video className="w-3.5 h-3.5 shrink-0" />
                              <span>Video reproducible · {parsedVideo.providerLabel}</span>
                            </div>
                          )}

                          {projFiles.length > 0 ? (
                            <div className="bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F] rounded-xl px-3.5 py-2.5 space-y-1.5">
                              <p className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                                Archivos dentro de este trabajo ({projFiles.length})
                              </p>
                              <ul className="space-y-1">
                                {projFiles.slice(0, 3).map((file) => (
                                  <li
                                    key={file.id}
                                    className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                                    <span className="font-mono text-[11px] uppercase text-orange-600 dark:text-orange-400 shrink-0">
                                      {file.fileKind === 'pdf' ? 'PDF' : 'Word'}
                                    </span>
                                    <span className="truncate">{file.fileName}</span>
                                  </li>
                                ))}
                                {projFiles.length > 3 && (
                                  <li className="text-[11px] text-zinc-500 dark:text-zinc-400 pl-5">
                                    +{projFiles.length - 3} archivo(s) más
                                  </li>
                                )}
                              </ul>
                            </div>
                          ) : !parsedVideo.valid ? (
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">
                              Sin documentos PDF o Word adjuntos
                            </p>
                          ) : null}

                          {(projImagesCount > 0 || projReflectionsCount > 0 || projCommentsCount > 0) && (
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                              {projImagesCount > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Images className="w-3.5 h-3.5 text-orange-500" />
                                  <span>{projImagesCount} imagen(es) en lateral</span>
                                </span>
                              )}
                              {projReflectionsCount > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <BookOpen className="w-3.5 h-3.5 text-orange-500" />
                                  <span>{projReflectionsCount} reflexión(es)</span>
                                </span>
                              )}
                              {projCommentsCount > 0 && (
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <MessageSquare className="w-3.5 h-3.5 text-orange-500" />
                                  <span>
                                    {projCommentsCount}{' '}
                                    {projCommentsCount === 1 ? 'comentario' : 'comentarios'}
                                  </span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Footer Bar: Interactive Rating + Open Button */}
                      <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-3">
                        <InlineStarRating
                          summary={rating}
                          onRate={(stars) => rateProject(project.id, stars)}
                          ariaLabel={`Calificar ${project.title}`}
                          size="sm"
                          showHelperText
                        />

                        <span className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 group-hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap">
                          <span>Abrir trabajo</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
                  );
                })}
              </div>
            )}
          </div>
        )
      )}

      {/* Tab 2: Imágenes / Galería (Unified across gallery + work images + learning visuals) */}
      {activeSubTab === 'galeria' && hasAnyContent && (
        subjectGallery.length === 0 ? (
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              No hay imágenes cargadas en esta materia
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {subjectGallery.map((img) => (
              <figure
                key={img.id}
                onClick={() => setLightboxImage(img)}
                className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden cursor-pointer transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                  <ResilientImage
                    src={img.imageDataUrl}
                    alt={img.title}
                    fallbackTitle={img.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <figcaption className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="font-semibold text-orange-600 dark:text-orange-400 truncate">
                        {img.subjectName || subject.name}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatShortDate(img.date)}
                      </span>
                    </div>
                    <p className="font-display text-base font-semibold text-zinc-950 dark:text-white line-clamp-1">
                      {img.title}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {img.projectTitle
                        ? `Actividad: ${img.projectCode ? `${img.projectCode} · ` : ''}${img.projectTitle}`
                        : 'Galería general de la materia'}
                    </p>
                    {img.caption && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {img.caption}
                      </p>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleImageDownload(img.imageDataUrl, img.title);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar</span>
                    </button>

                    {img.projectId ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLinkedProject(img.projectId);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0 cursor-pointer"
                      >
                        <span>Ver trabajo</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
                        Ampliar
                      </span>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        )
      )}

      {/* Tab 3: Reflexiones (Unified image-first grid with direct work access) */}
      {activeSubTab === 'reflexiones' && hasAnyContent && (
        subjectReflections.length === 0 ? (
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              No hay reflexiones cargadas en esta materia
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {subjectReflections.map((ref) =>
              ref.imageDataUrl ? (
                <figure
                  key={ref.id}
                  onClick={() =>
                    setLightboxImage({
                      id: ref.id,
                      title: ref.title,
                      caption: ref.content,
                      date: ref.date,
                      imageDataUrl: ref.imageDataUrl,
                      subjectName: ref.subjectName || subject.name,
                      projectId: ref.projectId,
                      projectCode: ref.projectCode,
                      projectTitle: ref.projectTitle,
                      sourceLabel: 'Reflexión',
                    })
                  }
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
                  <figcaption className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold text-orange-600 dark:text-orange-400 truncate">
                          {ref.subjectName || subject.name}
                        </span>
                        <span className="font-mono tabular-nums shrink-0">
                          {formatShortDate(ref.date)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-white line-clamp-2 leading-snug">
                        {ref.title}
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {ref.projectTitle
                          ? `Actividad: ${ref.projectCode ? `${ref.projectCode} · ` : ''}${ref.projectTitle}`
                          : 'Reflexión de la materia'}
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

                      {ref.projectId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openLinkedProject(ref.projectId);
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline shrink-0 cursor-pointer"
                        >
                          <span>Abrir trabajo</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-orange-600 dark:text-orange-400">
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
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-medium text-orange-600 dark:text-orange-400">
                        Reflexión
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatLongDate(ref.date)}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                      {ref.title}
                    </h3>
                    {ref.content && (
                      <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                        {ref.content}
                      </p>
                    )}
                  </div>

                  {(ref.projectId || ref.tags.length > 0) && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="truncate">
                        {ref.tags.length > 0
                          ? ref.tags.join(' · ')
                          : `${ref.projectCode} · ${ref.projectTitle}`}
                      </span>
                      {ref.projectId && (
                        <button
                          type="button"
                          onClick={() => openLinkedProject(ref.projectId)}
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
        )
      )}

      {/* Tab 4: Descripción */}
      {activeSubTab === 'descripcion' && (
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-10 space-y-6">
          <div>
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
              Descripción de la materia
            </h2>
            <p className="mt-3 text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] max-w-prose whitespace-pre-line">
              {subject.fullDescription || subject.shortDescription || 'Sin descripción registrada.'}
            </p>
          </div>

          {subject.pedagogicalFocus && (
            <div className="pt-6 border-t border-zinc-200 dark:border-[#27272F]">
              <h3 className="font-display text-lg font-bold text-orange-600 dark:text-orange-400">
                Enfoque pedagógico y ejes clave
              </h3>
              <p className="mt-2.5 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed max-w-prose whitespace-pre-line">
                {subject.pedagogicalFocus}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl w-full bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-base font-semibold text-zinc-950 dark:text-white truncate">
                  {lightboxImage.title}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  Materia: {lightboxImage.subjectName || subject.name}
                  {lightboxImage.projectTitle
                    ? ` · Actividad: ${lightboxImage.projectCode ? `${lightboxImage.projectCode} · ` : ''}${lightboxImage.projectTitle}`
                    : ''}
                  {' · '}
                  <span className="font-mono tabular-nums">
                    {formatShortDate(lightboxImage.date)}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    void handleImageDownload(lightboxImage.imageDataUrl, lightboxImage.title)
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-zinc-100 dark:bg-[#1E1E26] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </button>
                {lightboxImage.projectId && (
                  <button
                    type="button"
                    onClick={() => openLinkedProject(lightboxImage.projectId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer"
                  >
                    <span>Abrir trabajo</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Cerrar imagen"
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[70vh]">
              <ResilientImage
                src={lightboxImage.imageDataUrl}
                alt={lightboxImage.title}
                fallbackTitle={lightboxImage.title}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            {lightboxImage.caption && (
              <p className="px-5 py-4 text-sm text-zinc-600 dark:text-zinc-300">
                {lightboxImage.caption}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
