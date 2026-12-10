import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  MessageSquare,
  RotateCcw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { AdminSection, COMMENT_ROLES, ProjectRating } from '../../types/portfolio';
import { CompactSortMenu } from '../CompactSortMenu';

interface AdminFeedbackManagerProps {
  initialSubjectId?: string;
  onJumpToSectionWithSubject?: (section: AdminSection, subjectId: string) => void;
}

type FeedbackTab = 'todos' | 'comentarios' | 'calificaciones_trabajos' | 'calificaciones_materias';
type FeedbackSort = 'recent' | 'oldest' | 'rating-desc' | 'rating-asc';

const FEEDBACK_SORT_OPTIONS = [
  { id: 'recent', label: 'Más recientes / más votos' },
  { id: 'oldest', label: 'Más antiguos' },
  { id: 'rating-desc', label: 'Mejor calificación' },
  { id: 'rating-asc', label: 'Menor calificación' },
] as const;

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

function formatCommentTimestamp(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return 'Sin fecha registrada';
  const parsed = new Date(ms);
  if (Number.isNaN(parsed.getTime())) return 'Sin fecha registrada';
  const date = parsed.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = parsed.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${date} · ${time} hs`;
}

interface RatedItemSummary {
  id: string;
  kind: 'project' | 'subject';
  code: string;
  title: string;
  subjectId: string;
  subjectName: string;
  average: number;
  count: number;
  distribution: [number, number, number, number, number]; // index 0 = 5★ ... index 4 = 1★
  ratings: ProjectRating[];
}

export const AdminFeedbackManager: React.FC<AdminFeedbackManagerProps> = ({
  initialSubjectId = '',
  onJumpToSectionWithSubject,
}) => {
  const {
    subjects,
    projects,
    comments,
    ratings,
    deleteProjectComment,
    deleteRating,
  } = usePortfolio();

  const [activeView, setActiveView] = useState<FeedbackTab>('todos');
  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId);

  useEffect(() => {
    setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [sortBy, setSortBy] = useState<FeedbackSort>('recent');
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [confirmDeleteRatingId, setConfirmDeleteRatingId] = useState<string | null>(null);
  const [expandedRatingGroupId, setExpandedRatingGroupId] = useState<string | null>(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const enrichedComments = useMemo(() => {
    return comments.map((c) => {
      const proj = projectMap.get(c.projectId);
      const subj = proj?.subjectId ? subjectMap.get(proj.subjectId) : undefined;
      return {
        comment: c,
        project: proj || null,
        subject: subj || null,
        subjectId: proj?.subjectId || '',
        subjectName: subj?.name || 'Sin materia',
        projectLabel: proj ? `${proj.code} · ${proj.title}` : 'Trabajo no encontrado',
      };
    });
  }, [comments, projectMap, subjectMap]);

  const { projectRatingGroups, subjectRatingGroups, projectAvg, subjectAvg } = useMemo(() => {
    const validRatings = ratings.filter((r) => r.stars >= 1 && r.stars <= 5);
    const byTarget = new Map<string, ProjectRating[]>();
    for (const r of validRatings) {
      const list = byTarget.get(r.projectId) || [];
      list.push(r);
      byTarget.set(r.projectId, list);
    }

    const projGroups: RatedItemSummary[] = [];
    const subjGroups: RatedItemSummary[] = [];

    let projSum = 0;
    let projVotes = 0;
    let subjSum = 0;
    let subjVotes = 0;

    for (const [targetId, list] of byTarget.entries()) {
      const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
      let sum = 0;
      for (const item of list) {
        sum += item.stars;
        const idx = Math.max(0, Math.min(4, 5 - Math.round(item.stars)));
        dist[idx] += 1;
      }
      const average = Math.round((sum / list.length) * 10) / 10;

      const proj = projectMap.get(targetId);
      if (proj) {
        projSum += sum;
        projVotes += list.length;
        const subj = proj.subjectId ? subjectMap.get(proj.subjectId) : undefined;
        projGroups.push({
          id: proj.id,
          kind: 'project',
          code: proj.code,
          title: proj.title,
          subjectId: proj.subjectId,
          subjectName: subj?.name || 'Sin materia',
          average,
          count: list.length,
          distribution: dist,
          ratings: list,
        });
        continue;
      }

      const subj = subjectMap.get(targetId);
      if (subj) {
        subjSum += sum;
        subjVotes += list.length;
        subjGroups.push({
          id: subj.id,
          kind: 'subject',
          code: subj.code,
          title: subj.name,
          subjectId: subj.id,
          subjectName: subj.name,
          average,
          count: list.length,
          distribution: dist,
          ratings: list,
        });
      }
    }

    return {
      projectRatingGroups: projGroups,
      subjectRatingGroups: subjGroups,
      projectAvg: projVotes > 0 ? Math.round((projSum / projVotes) * 10) / 10 : 0,
      subjectAvg: subjVotes > 0 ? Math.round((subjSum / subjVotes) * 10) / 10 : 0,
    };
  }, [ratings, projectMap, subjectMap]);

  const roleOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of comments) {
      const role = (c.authorRole || '').trim() || 'Sin rol';
      counts.set(role, (counts.get(role) || 0) + 1);
    }
    const known: string[] = [...COMMENT_ROLES];
    const extra = [...counts.keys()].filter((r) => !known.includes(r)).sort((a, b) => a.localeCompare(b, 'es'));
    return [...known, ...extra].map((role) => ({ role, count: counts.get(role) || 0 }));
  }, [comments]);

  const filteredComments = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = enrichedComments.filter((entry) => {
      if (subjectFilter && entry.subjectId !== subjectFilter) return false;
      if (roleFilter && ((entry.comment.authorRole || '').trim() || 'Sin rol') !== roleFilter) return false;
      if (q) {
        const hay = normalizeSearchText(
          [
            entry.comment.firstName,
            entry.comment.lastName,
            entry.comment.authorRole,
            entry.comment.content,
            entry.projectLabel,
            entry.subjectName,
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...matches];
    sorted.sort((a, b) => {
      const timeA = a.comment.createdAtMs || 0;
      const timeB = b.comment.createdAtMs || 0;
      if (sortBy === 'oldest') return timeA - timeB;
      return timeB - timeA;
    });
    return sorted;
  }, [enrichedComments, subjectFilter, roleFilter, searchQuery, sortBy]);

  const sortRatingGroups = (groups: RatedItemSummary[]) => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = groups.filter((g) => {
      if (subjectFilter && g.subjectId !== subjectFilter) return false;
      if (q) {
        const hay = normalizeSearchText([g.code, g.title, g.subjectName].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...matches];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'rating-asc':
          return a.average - b.average || b.count - a.count;
        case 'rating-desc':
          return b.average - a.average || b.count - a.count;
        case 'oldest':
          return a.code.localeCompare(b.code, 'es', { numeric: true });
        case 'recent':
        default:
          return b.count - a.count || b.average - a.average;
      }
    });
    return sorted;
  };

  const filteredProjectRatings = useMemo(
    () => sortRatingGroups(projectRatingGroups),
    [projectRatingGroups, subjectFilter, searchQuery, sortBy]
  );

  const filteredSubjectRatings = useMemo(
    () => sortRatingGroups(subjectRatingGroups),
    [subjectRatingGroups, subjectFilter, searchQuery, sortBy]
  );

  const hasActiveFilters =
    Boolean(subjectFilter) ||
    Boolean(roleFilter) ||
    searchQuery.trim().length > 0 ||
    activeView !== 'todos' ||
    sortBy !== 'recent';

  const resetFilters = () => {
    setSubjectFilter('');
    setRoleFilter('');
    setSearchQuery('');
    setActiveView('todos');
    setSortBy('recent');
  };

  const renderRatingGroupCard = (group: RatedItemSummary) => {
    const expanded = expandedRatingGroupId === group.id;
    return (
      <div
        key={`${group.kind}-${group.id}`}
        className="p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                {group.code}
              </span>
              <span className="text-zinc-400 dark:text-zinc-600">·</span>
              <span className="text-zinc-500 dark:text-zinc-400">
                {group.kind === 'project' ? `Trabajo · ${group.subjectName}` : 'Materia del curso'}
              </span>
            </div>
            <h4 className="font-display text-base font-bold text-zinc-950 dark:text-white leading-snug">
              {group.title}
            </h4>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="inline-flex items-center gap-1.5">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span className="font-display text-lg font-bold text-zinc-950 dark:text-white tabular-nums">
                  {group.average.toFixed(1)}
                </span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">/ 5</span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                {group.count} {group.count === 1 ? 'voto' : 'votos'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setExpandedRatingGroupId(expanded ? null : group.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-[#2D2D37] text-zinc-700 dark:text-zinc-300 hover:border-orange-500/60 cursor-pointer"
            >
              <span>Detalle</span>
              {expanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Compact Star Distribution Strip */}
        <div className="grid grid-cols-5 gap-2 pt-1">
          {[5, 4, 3, 2, 1].map((starNum, idx) => {
            const countForStar = group.distribution[idx];
            const pct = group.count > 0 ? Math.round((countForStar / group.count) * 100) : 0;
            return (
              <div key={starNum} className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                  <span>{starNum}★</span>
                  <span>{countForStar}</span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-[#23232D] overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Individual Votes Moderation Drawer */}
        {expanded && (
          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>Votos individuales registrados ({group.ratings.length})</span>
              {onJumpToSectionWithSubject && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToSectionWithSubject(
                      group.kind === 'project' ? 'trabajos' : 'materias',
                      group.subjectId
                    )
                  }
                  className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  <span>Ir a {group.kind === 'project' ? 'Trabajos' : 'Materias'}</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[...group.ratings]
                .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
                .map((vote) => {
                const changedLater =
                  vote.createdAtMs !== undefined &&
                  vote.updatedAtMs !== undefined &&
                  vote.updatedAtMs - vote.createdAtMs > 60_000;
                return (
                <div
                  key={vote.id}
                  className="px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#27272F] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-amber-500 tabular-nums shrink-0">
                      {'★'.repeat(vote.stars)}
                      <span className="text-zinc-300 dark:text-zinc-700">
                        {'★'.repeat(5 - vote.stars)}
                      </span>
                    </span>
                    <span
                      className="text-zinc-500 dark:text-zinc-400 truncate font-mono text-[11px] tabular-nums"
                      title={
                        changedLater
                          ? `Cambiado el ${formatCommentTimestamp(vote.updatedAtMs)}`
                          : undefined
                      }
                    >
                      {formatCommentTimestamp(vote.createdAtMs)}
                      {changedLater && ' · editado'}
                    </span>
                  </div>

                  {confirmDeleteRatingId === vote.id ? (
                    <div className="inline-flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteRating(vote.id);
                          setConfirmDeleteRatingId(null);
                        }}
                        className="font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                      >
                        Borrar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRatingId(null)}
                        className="text-zinc-500 cursor-pointer"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRatingId(vote.id)}
                      aria-label="Eliminar calificación"
                      className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const showCommentsSection = activeView === 'todos' || activeView === 'comentarios';
  const showProjectRatingsSection =
    activeView === 'todos' || activeView === 'calificaciones_trabajos';
  const showSubjectRatingsSection =
    activeView === 'todos' || activeView === 'calificaciones_materias';

  return (
    <div className="space-y-6">
      <div className="pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
          Interacción y Devoluciones Públicas
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
          Comentarios y calificaciones
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
          Recibe y modera en tiempo real todos los comentarios de visitantes y las calificaciones con estrellas en trabajos prácticos y materias.
        </p>
      </div>

      {/* Live KPI Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Comentarios recibidos</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums">
            {comments.length}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
            Con nombre y apellido verificado
          </p>
        </div>

        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Total calificaciones</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-orange-600 dark:text-orange-400 mt-1 tabular-nums">
            {ratings.length}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
            {projectRatingGroups.length} trabajos · {subjectRatingGroups.length} materias
          </p>
        </div>

        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Promedio en trabajos</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums inline-flex items-center gap-1.5">
            <span>{projectAvg > 0 ? projectAvg.toFixed(1) : '—'}</span>
            {projectAvg > 0 && <Star className="w-5 h-5 fill-amber-400 text-amber-400" />}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
            Escala de 1 a 5 estrellas
          </p>
        </div>

        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-4">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Promedio en materias</p>
          <p className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums inline-flex items-center gap-1.5">
            <span>{subjectAvg > 0 ? subjectAvg.toFixed(1) : '—'}</span>
            {subjectAvg > 0 && <Star className="w-5 h-5 fill-amber-400 text-amber-400" />}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
            Valoración por espacio curricular
          </p>
        </div>
      </section>

      {/* Compact Expanded Search + Icon Sort + Subtle View Buttons */}
      <section
        aria-label="Buscar, filtrar y ordenar comentarios y calificaciones"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, comentario, trabajo práctico o materia..."
              aria-label="Buscar comentarios y calificaciones"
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
            aria-label="Filtrar por materia"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 min-h-[36px] max-w-[220px] cursor-pointer"
          >
            <option value="">Todas las materias</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filtrar comentarios por rol"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 min-h-[36px] max-w-[220px] cursor-pointer"
          >
            <option value="">Todos los roles</option>
            {roleOptions.map(({ role, count }) => (
              <option key={role} value={role}>
                {role} ({count})
              </option>
            ))}
          </select>

          <CompactSortMenu
            value={sortBy}
            defaultValue="recent"
            options={FEEDBACK_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar comentarios y calificaciones"
          />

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

        <div
          role="group"
          aria-label="Filtrar por tipo de devolución"
          className="flex flex-wrap items-center gap-1"
        >
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
            Ver:
          </span>
          {(
            [
              {
                id: 'todos',
                label: 'Todo',
                count: comments.length + ratings.length,
              },
              {
                id: 'comentarios',
                label: 'Comentarios',
                count: filteredComments.length,
              },
              {
                id: 'calificaciones_trabajos',
                label: 'Calif. de trabajos',
                count: filteredProjectRatings.length,
              },
              {
                id: 'calificaciones_materias',
                label: 'Calif. de materias',
                count: filteredSubjectRatings.length,
              },
            ] as const
          ).map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveView(tab.id)}
                className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                  active
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
                }`}
              >
                {tab.label}
                {tab.count > 0 && <span className="ml-1 opacity-70">{tab.count}</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* Comments Inbox */}
      {showCommentsSection && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white inline-flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-orange-500" />
              <span>Bandeja de comentarios ({filteredComments.length})</span>
            </h3>
          </div>

          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
            {filteredComments.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                  {comments.length === 0
                    ? 'Todavía no recibiste comentarios'
                    : 'No hay comentarios que coincidan con el filtro'}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                  Cuando docentes, colegas o visitantes comenten tus trabajos prácticos, aparecerán aquí en vivo.
                </p>
              </div>
            ) : (
              filteredComments.map(({ comment, project, subject, subjectName, projectLabel }) => (
                <article key={comment.id} className="p-5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-zinc-950 dark:text-white">
                          {comment.firstName} {comment.lastName}
                        </span>
                        <span className="text-zinc-400 dark:text-zinc-600">·</span>
                        <button
                          type="button"
                          onClick={() => setRoleFilter((comment.authorRole || '').trim() || 'Sin rol')}
                          title="Filtrar por este rol"
                          className={`px-1.5 py-0.5 rounded-md font-medium cursor-pointer ${
                            comment.authorRole
                              ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400'
                              : 'bg-zinc-200/70 dark:bg-[#23232D] text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {comment.authorRole || 'Sin rol'}
                        </button>
                        <span className="text-zinc-400 dark:text-zinc-600">·</span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatCommentTimestamp(comment.createdAtMs)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{subjectName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          {projectLabel}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {project && onJumpToSectionWithSubject && (
                        <button
                          type="button"
                          onClick={() =>
                            onJumpToSectionWithSubject('trabajos', subject?.id || project.subjectId)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                        >
                          <span>Ver trabajo</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {confirmDeleteCommentId === comment.id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteProjectComment(comment.id);
                              setConfirmDeleteCommentId(null);
                            }}
                            className="text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            Sí, eliminar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCommentId(null)}
                            className="text-xs text-zinc-500 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCommentId(comment.id)}
                          aria-label="Eliminar comentario"
                          className="p-1 text-zinc-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200/80 dark:border-[#27272F] rounded-xl p-3.5">
                    {comment.content}
                  </p>
                </article>
              ))
            )}
          </div>
        </section>
      )}

      {/* Project Ratings Breakdown */}
      {showProjectRatingsSection && (
        <section className="space-y-3">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white inline-flex items-center gap-2">
            <FileText className="w-4 h-4 text-orange-500" />
            <span>Calificaciones en trabajos prácticos ({filteredProjectRatings.length})</span>
          </h3>

          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
            {filteredProjectRatings.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Aún no hay trabajos prácticos calificados para esta vista.
                </p>
              </div>
            ) : (
              filteredProjectRatings.map(renderRatingGroupCard)
            )}
          </div>
        </section>
      )}

      {/* Subject Ratings Breakdown */}
      {showSubjectRatingsSection && (
        <section className="space-y-3">
          <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white inline-flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-orange-500" />
            <span>Calificaciones en materias ({filteredSubjectRatings.length})</span>
          </h3>

          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
            {filteredSubjectRatings.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Aún no hay materias calificadas para esta vista.
                </p>
              </div>
            ) : (
              filteredSubjectRatings.map(renderRatingGroupCard)
            )}
          </div>
        </section>
      )}
    </div>
  );
};
