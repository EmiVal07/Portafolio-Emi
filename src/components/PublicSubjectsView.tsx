import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { CURRICULUM_PDF_URL } from '../data/samplePortfolio';
import { Subject } from '../types/portfolio';
import { CompactSortMenu } from './CompactSortMenu';
import { InlineStarRating } from './InlineStarRating';
import { PdfCanvasViewer } from './PdfCanvasViewer';
import { ResilientImage } from './ResilientImage';
import {
  computeScheduleCourseOverview,
  SubjectCoursePhase,
} from '../lib/scheduleStatus';
import { formatShortDate } from '../lib/dateUtils';

interface PublicSubjectsViewProps {
  onSelectSubject: (subject: Subject) => void;
}

const ACCENT_BAR: Record<Subject['accentTone'], string> = {
  vibrant: 'bg-orange-500',
  amber: 'bg-amber-400',
  burnt: 'bg-orange-700',
};

const ACCENT_CODE: Record<Subject['accentTone'], string> = {
  vibrant: 'text-orange-600 dark:text-orange-400',
  amber: 'text-amber-600 dark:text-amber-400',
  burnt: 'text-orange-700 dark:text-orange-500',
};

const FIELD_LEGEND: { tone: Subject['accentTone']; label: string; dotClass: string }[] = [
  { tone: 'amber', label: 'Formación General', dotClass: 'bg-amber-400' },
  { tone: 'vibrant', label: 'Formación Específica', dotClass: 'bg-orange-500' },
  { tone: 'burnt', label: 'Práctica Profesional', dotClass: 'bg-orange-700' },
];

type SemesterFilter = 'todos' | '1°' | '2°' | '3°';
type FieldFilter = 'todos' | Subject['accentTone'];
type CoursePhaseFilter = 'todos' | SubjectCoursePhase;
type SubjectSortOption = 'order' | 'name-asc' | 'rating-desc' | 'projects-desc';

const SUBJECT_SORT_OPTIONS = [
  { id: 'order', label: 'Orden curricular' },
  { id: 'name-asc', label: 'Nombre A–Z' },
  { id: 'rating-desc', label: 'Mejor calificación' },
  { id: 'projects-desc', label: 'Más trabajos' },
] as const;

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const PublicSubjectsView: React.FC<PublicSubjectsViewProps> = ({
  onSelectSubject,
}) => {
  const {
    subjects,
    subjectRoadmaps,
    scheduleDocument,
    scheduleDocuments,
    projects,
    reflections,
    gallery,
    milestones,
    getSubjectRatingSummary,
    rateSubject,
  } = usePortfolio();
  const [searchQuery, setSearchQuery] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<SemesterFilter>('todos');
  const [fieldFilter, setFieldFilter] = useState<FieldFilter>('todos');
  const [onlyWithProjects, setOnlyWithProjects] = useState(false);
  const [coursePhaseFilter, setCoursePhaseFilter] = useState<CoursePhaseFilter>('todos');
  const [sortBy, setSortBy] = useState<SubjectSortOption>('order');
  const [showCurriculumPdf, setShowCurriculumPdf] = useState(false);

  const publicSubjects = useMemo(
    () => subjects.filter((s) => s.published),
    [subjects]
  );

  const courseOverview = useMemo(
    () =>
      computeScheduleCourseOverview({
        subjects: publicSubjects,
        milestones,
        scheduleDocument,
        scheduleDocuments,
        subjectRoadmaps,
        onlyPublished: true,
      }),
    [publicSubjects, milestones, scheduleDocument, scheduleDocuments, subjectRoadmaps]
  );

  const inCourseCount = courseOverview.inCourseSubjectIds.size;
  const completedCount = courseOverview.completedSubjectIds.size;
  const upcomingCount = courseOverview.upcomingSubjectIds.size;

  const semesterCounts = useMemo(() => {
    return {
      todos: publicSubjects.length,
      '1°': publicSubjects.filter((s) => s.term.includes('1°')).length,
      '2°': publicSubjects.filter((s) => s.term.includes('2°')).length,
      '3°': publicSubjects.filter((s) => s.term.includes('3°')).length,
    };
  }, [publicSubjects]);

  const projectCountBySubject = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      if (p.published && p.subjectId) {
        map.set(p.subjectId, (map.get(p.subjectId) || 0) + 1);
      }
    }
    return map;
  }, [projects]);

  const filteredSubjects = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = publicSubjects.filter((s) => {
      if (semesterFilter !== 'todos' && !s.term.includes(semesterFilter)) return false;
      if (fieldFilter !== 'todos' && s.accentTone !== fieldFilter) return false;
      if (coursePhaseFilter !== 'todos') {
        const phase = courseOverview.statusBySubject.get(s.id)?.phase || 'proxima';
        if (phase !== coursePhaseFilter) return false;
      }
      if (onlyWithProjects && (projectCountBySubject.get(s.id) || 0) === 0) return false;
      if (q) {
        const hay = normalizeSearchText(
          [
            s.code,
            s.name,
            s.professor,
            s.term,
            s.shortDescription,
            s.fullDescription,
            s.pedagogicalFocus,
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matches];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'name-asc':
          return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
        case 'rating-desc': {
          const ra = getSubjectRatingSummary(a.id);
          const rb = getSubjectRatingSummary(b.id);
          if (rb.average !== ra.average) return rb.average - ra.average;
          if (rb.count !== ra.count) return rb.count - ra.count;
          return a.order - b.order;
        }
        case 'projects-desc': {
          const pa = projectCountBySubject.get(a.id) || 0;
          const pb = projectCountBySubject.get(b.id) || 0;
          if (pb !== pa) return pb - pa;
          return a.order - b.order;
        }
        case 'order':
        default:
          return a.order - b.order || a.code.localeCompare(b.code, 'es', { numeric: true });
      }
    });
    return sorted;
  }, [
    publicSubjects,
    searchQuery,
    semesterFilter,
    fieldFilter,
    coursePhaseFilter,
    onlyWithProjects,
    sortBy,
    courseOverview.statusBySubject,
    projectCountBySubject,
    getSubjectRatingSummary,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    semesterFilter !== 'todos' ||
    fieldFilter !== 'todos' ||
    coursePhaseFilter !== 'todos' ||
    onlyWithProjects ||
    sortBy !== 'order';

  const resetFilters = () => {
    setSearchQuery('');
    setSemesterFilter('todos');
    setFieldFilter('todos');
    setCoursePhaseFilter('todos');
    setOnlyWithProjects(false);
    setSortBy('order');
  };

  const groupedBySemester = useMemo(() => {
    const groups: {
      key: string;
      eyebrow: string;
      title: string;
      hoursNote: string;
      items: Subject[];
    }[] = [
      {
        key: '1°',
        eyebrow: 'Certificación de Formación Pedagógica para el Nivel Secundario',
        title: '1° Semestre',
        hoursNote: '260 horas reloj',
        items: filteredSubjects.filter((s) => s.term.includes('1°')),
      },
      {
        key: '2°',
        eyebrow: 'Certificación de Formación Pedagógica para el Nivel Secundario',
        title: '2° Semestre',
        hoursNote: '300 horas reloj · Total Secundario: 560 hs',
        items: filteredSubjects.filter((s) => s.term.includes('2°')),
      },
      {
        key: '3°',
        eyebrow: 'Certificación de Formación Pedagógica para el Nivel Superior',
        title: '3° Semestre',
        hoursNote: '210 horas reloj · Total General: 770 hs',
        items: filteredSubjects.filter((s) => s.term.includes('3°')),
      },
      {
        key: 'otros',
        eyebrow: 'Espacios Curriculares Adicionales',
        title: 'Otras materias',
        hoursNote: '',
        items: filteredSubjects.filter(
          (s) => !s.term.includes('1°') && !s.term.includes('2°') && !s.term.includes('3°')
        ),
      },
    ];
    return groups.filter((g) => g.items.length > 0);
  }, [filteredSubjects]);

  const renderCard = (subject: Subject) => {
    const pCount = projectCountBySubject.get(subject.id) || 0;
    const rCount = reflections.filter(
      (r) => r.published && r.subjectId === subject.id
    ).length;
    const gCount = gallery.filter(
      (g) => g.published && g.subjectId === subject.id
    ).length;
    const hasRoadmap = subjectRoadmaps.some(
      (r) => r.subjectId === subject.id && r.published
    );
    const courseStatus = courseOverview.statusBySubject.get(subject.id);
    const phase: SubjectCoursePhase = courseStatus?.phase || 'proxima';
    const badgeConfig =
      phase === 'cursando'
        ? {
            label: 'Cursando',
            borderClass: 'border-emerald-400/50',
            iconClass: 'text-emerald-400',
            Icon: BookOpen,
            tooltip: courseStatus?.nextEvent
              ? `Cursando actualmente · Próxima fecha: ${formatShortDate(courseStatus.nextEvent.dueDate)}`
              : 'Materia actualmente en curso según el cronograma',
          }
        : phase === 'cursada'
        ? {
            label: 'Cursada',
            borderClass: 'border-sky-400/50',
            iconClass: 'text-sky-400',
            Icon: CheckCircle2,
            tooltip: courseStatus?.lastDate
              ? `Materia cursada · Finalizó el ${formatShortDate(courseStatus.lastDate)}`
              : 'Materia ya cursada según el cronograma',
          }
        : {
            label: 'Próximamente a cursar',
            borderClass: 'border-amber-400/45',
            iconClass: 'text-amber-300',
            Icon: CalendarClock,
            tooltip:
              courseStatus?.hasScheduleDates && courseStatus.firstDate
                ? `Próximamente a cursar · Inicia el ${formatShortDate(courseStatus.firstDate)}`
                : 'Próximamente a cursar',
          };
    const BadgeIcon = badgeConfig.Icon;
    const rating = getSubjectRatingSummary(subject.id);

    return (
      <article
        key={subject.id}
        onClick={() => onSelectSubject(subject)}
        className={`group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-colors ${
          phase === 'cursando' ? 'current-subject-card' : ''
        }`}
      >
        <div className="relative aspect-[16/10] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
          <ResilientImage
            src={subject.coverImage}
            alt={subject.name}
            fallbackTitle={subject.name}
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />
          <span
            title={badgeConfig.tooltip}
            className={`absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-zinc-950/80 text-white backdrop-blur-sm border ${badgeConfig.borderClass} text-[11px] font-semibold tracking-tight shadow-sm ${phase === 'cursando' ? 'current-subject-badge' : ''}`}
          >
            <BadgeIcon className={`w-3.5 h-3.5 shrink-0 ${badgeConfig.iconClass}`} aria-hidden="true" />
            <span>{badgeConfig.label}</span>
          </span>
          <div
            className={`absolute bottom-0 inset-x-0 h-1 ${ACCENT_BAR[subject.accentTone]}`}
          />
        </div>

        <div className="p-5 sm:p-6 flex-1 flex flex-col">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className={`font-mono font-semibold ${ACCENT_CODE[subject.accentTone]}`}>
              {subject.code}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{subject.term}</span>
          </div>

          <h3 className="font-display text-lg sm:text-xl font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 mt-2 leading-snug transition-colors">
            {subject.name}
          </h3>

          {subject.professor && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              {subject.professor}
            </p>
          )}

          <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-3 leading-relaxed line-clamp-3 flex-1">
            {subject.shortDescription || subject.fullDescription}
          </p>

          <div className="mt-4 pt-3 border-t border-zinc-200 dark:border-[#27272F] space-y-2.5">
            <InlineStarRating
              summary={rating}
              onRate={(stars) => rateSubject(subject.id, stars)}
              ariaLabel={`Calificar ${subject.name}`}
              size="sm"
              showHelperText
            />

            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                {pCount + rCount + gCount === 0 && !hasRoadmap
                  ? 'Sin materiales publicados aún'
                  : [
                      hasRoadmap ? 'Hoja de ruta' : '',
                      pCount > 0 ? `${pCount} trabajos` : '',
                      rCount > 0 ? `${rCount} reflexiones` : '',
                      gCount > 0 ? `${gCount} fotos` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                <span>Explorar</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8">
      <header className="pb-6 border-b border-zinc-200 dark:border-[#27272F] flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Malla Curricular Oficial · 2 Trayectos · 3 Semestres
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white mt-1">
            Materias de la formación pedagógica
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2 max-w-2xl">
            Certificación Nivel Secundario (560 hs reloj) y Certificación Nivel Superior (210 hs reloj) · Total 770 horas reloj. Abre cualquier materia para ver sus actividades, archivos Word/PDF, reflexiones y galería.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCurriculumPdf(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] text-zinc-800 dark:text-zinc-200 hover:border-orange-500/60 transition-colors cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-orange-500" />
            <span>Ver malla curricular (PDF)</span>
          </button>
          <a
            href={CURRICULUM_PDF_URL}
            download="Malla_Curricular_Formacion_Pedagogica.pdf"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-zinc-100 dark:bg-[#1B1B21] text-zinc-700 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Descargar</span>
          </a>
        </div>
      </header>

      {/* Compact Search, Filter & Sort Controls (Subtle Buttons, Zero Scrollbars) */}
      <section
        aria-label="Buscar, filtrar y ordenar materias"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar materia, código, docente o enfoque pedagógico..."
              aria-label="Buscar materias"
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
            defaultValue="order"
            options={SUBJECT_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar materias"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">
                {filteredSubjects.length}
              </strong>{' '}
              de {publicSubjects.length}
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
            aria-label="Filtrar por semestre"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
              Semestre:
            </span>
            {(
              [
                { id: 'todos', label: 'Todos' },
                { id: '1°', label: '1° Semestre' },
                { id: '2°', label: '2° Semestre' },
                { id: '3°', label: '3° Semestre' },
              ] as const
            ).map((tab) => {
              const active = semesterFilter === tab.id;
              const count = semesterCounts[tab.id];
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSemesterFilter(tab.id)}
                  className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    active
                      ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                  }`}
                >
                  {tab.label}
                  {count > 0 && <span className="ml-1 opacity-70">{count}</span>}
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
            aria-label="Filtrar por estado de cursado"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
              Estado:
            </span>
            <button
              type="button"
              aria-pressed={coursePhaseFilter === 'todos'}
              onClick={() => setCoursePhaseFilter('todos')}
              className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                coursePhaseFilter === 'todos'
                  ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              Todos
            </button>
            <button
              type="button"
              aria-pressed={coursePhaseFilter === 'cursando'}
              onClick={() =>
                setCoursePhaseFilter((prev) => (prev === 'cursando' ? 'todos' : 'cursando'))
              }
              className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                coursePhaseFilter === 'cursando'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Cursando</span>
              <span className="opacity-75">{inCourseCount}</span>
            </button>
            <button
              type="button"
              aria-pressed={coursePhaseFilter === 'cursada'}
              onClick={() =>
                setCoursePhaseFilter((prev) => (prev === 'cursada' ? 'todos' : 'cursada'))
              }
              className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                coursePhaseFilter === 'cursada'
                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>Cursadas</span>
              <span className="opacity-75">{completedCount}</span>
            </button>
            <button
              type="button"
              aria-pressed={coursePhaseFilter === 'proxima'}
              onClick={() =>
                setCoursePhaseFilter((prev) => (prev === 'proxima' ? 'todos' : 'proxima'))
              }
              className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                coursePhaseFilter === 'proxima'
                  ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Próximamente</span>
              <span className="opacity-75">{upcomingCount}</span>
            </button>
          </div>

          <span
            aria-hidden="true"
            className="hidden sm:inline-block h-3.5 w-px bg-zinc-200 dark:bg-[#27272F]"
          />

          <div
            role="group"
            aria-label="Filtrar por campo de formación"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
              Campo:
            </span>
            {FIELD_LEGEND.map((f) => {
              const active = fieldFilter === f.tone;
              return (
                <button
                  key={f.tone}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setFieldFilter((prev) => (prev === f.tone ? 'todos' : f.tone))
                  }
                  className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-xs ${f.dotClass}`} />
                  <span>{f.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={onlyWithProjects}
              onClick={() => setOnlyWithProjects((prev) => !prev)}
              className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                onlyWithProjects
                  ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              Con trabajos
            </button>
          </div>
        </div>
      </section>

      {/* Curriculum Sections (grouped by semester on default curricular order, flat grid on custom sort) */}
      {filteredSubjects.length === 0 ? (
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
            No hay materias que coincidan con esos criterios
          </p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Probá otra búsqueda o limpiá los filtros activos.
          </p>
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
        </div>
      ) : sortBy !== 'order' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredSubjects.map(renderCard)}
        </div>
      ) : (
        <div className="space-y-12">
          {groupedBySemester.map((group) => (
            <section key={group.key} className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
                <div>
                  <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                    {group.eyebrow}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-0.5">
                    {group.title}
                  </h2>
                </div>
                {group.hoursNote && (
                  <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {group.hoursNote}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {group.items.map(renderCard)}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Official Curriculum PDF Continuous Canvas Viewer Modal */}
      {showCurriculumPdf && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Malla curricular oficial en PDF"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setShowCurriculumPdf(false)}
        >
          <div
            className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 bg-zinc-50 dark:bg-[#1B1B21] border-b border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-4">
              <span className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                Malla Curricular · Formación Pedagógica (770 horas reloj)
              </span>
              <button
                type="button"
                onClick={() => setShowCurriculumPdf(false)}
                aria-label="Cerrar visor"
                className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <PdfCanvasViewer
              pdfUrl={CURRICULUM_PDF_URL}
              fileName="Malla_Curricular_Formacion_Pedagogica.pdf"
              hideExpandToggle
              containerClassName="border-0 rounded-none flex-1 min-h-0"
              scrollAreaClassName="flex-1 min-h-[60vh] max-h-[76vh]"
            />
          </div>
        </div>
      )}
    </div>
  );
};
