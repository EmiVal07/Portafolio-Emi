import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Route,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  AcademicMilestone,
  MilestoneEventType,
  MilestoneSource,
  ScheduleSemesterKey,
  Subject,
} from '../types/portfolio';
import { formatLongDate, todayIso } from '../lib/dateUtils';
import {
  buildEventDedupeKeys,
  getScheduleSemesterLabel,
  getScheduleSourceLabel,
  resolveSubjectIdForEvent,
} from '../lib/scheduleStatus';

interface PublicCalendarSectionProps {
  onSelectSubject: (subject: Subject) => void;
  standalone?: boolean;
}

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const SHORT_MONTHS = [
  'ENE',
  'FEB',
  'MAR',
  'ABR',
  'MAY',
  'JUN',
  'JUL',
  'AGO',
  'SEP',
  'OCT',
  'NOV',
  'DIC',
];

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const EVENT_TYPE_LABELS: Record<MilestoneEventType, string> = {
  clase: 'Clase',
  entrega: 'Entrega',
  evaluacion: 'Evaluación',
  encuentro: 'Encuentro',
  feriado: 'Feriado / receso',
  hito: 'Hito',
};

const SCHEDULE_KEY_ORDER: ScheduleSemesterKey[] = [
  'semestre_1',
  'semestre_2',
  'semestre_3',
  'general',
];

function parseIsoDateParts(iso: string): { year: number; month: number; day: number } | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function toIsoDate(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${String(monthZeroBased + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function eventOccursOnDate(event: AcademicMilestone, isoDate: string): boolean {
  if (!event.dueDate) return false;
  if (event.endDate && event.endDate >= event.dueDate) {
    return isoDate >= event.dueDate && isoDate <= event.endDate;
  }
  return event.dueDate === isoDate;
}

function eventOccursInMonth(
  event: AcademicMilestone,
  year: number,
  monthZeroBased: number
): boolean {
  if (!event.dueDate) return false;
  const monthStart = toIsoDate(year, monthZeroBased, 1);
  const lastDay = new Date(year, monthZeroBased + 1, 0).getDate();
  const monthEnd = toIsoDate(year, monthZeroBased, lastDay);
  const end = event.endDate && event.endDate >= event.dueDate ? event.endDate : event.dueDate;
  return event.dueDate <= monthEnd && end >= monthStart;
}

export const PublicCalendarSection: React.FC<PublicCalendarSectionProps> = ({
  onSelectSubject,
  standalone = false,
}) => {
  const {
    site,
    subjects,
    milestones,
    scheduleDocument,
    scheduleDocuments,
    downloadGeneralScheduleFile,
  } = usePortfolio();

  const today = useMemo(() => todayIso(), []);
  const todayParts = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, []);

  const publicSubjectsMap = useMemo(() => {
    const map = new Map<string, Subject>();
    for (const s of subjects) {
      if (s.published) map.set(s.id, s);
    }
    return map;
  }, [subjects]);

  const publicSubjectsList = useMemo(
    () => subjects.filter((s) => s.published),
    [subjects]
  );

  const publicEvents = useMemo(() => {
    const publishedOnly = milestones
      .filter((m) => m.published && Boolean(m.dueDate))
      .map((m) => ({
        ...m,
        subjectId: m.subjectId || resolveSubjectIdForEvent(m, publicSubjectsList),
      }))
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) ||
          (a.dueTime || '23:59').localeCompare(b.dueTime || '23:59')
      );

    // Ensure visitors never see duplicate dated entries even if a legacy upload stored duplicates
    const seen = new Set<string>();
    const unique: AcademicMilestone[] = [];
    for (const ev of publishedOnly) {
      const keys = buildEventDedupeKeys(ev, ev.subjectId);
      if (keys.some((k) => seen.has(k))) continue;
      keys.forEach((k) => seen.add(k));
      unique.push(ev);
    }
    return unique;
  }, [milestones, publicSubjectsList]);

  const visibleScheduleDocs = useMemo(() => {
    const published = scheduleDocuments.filter((doc) => doc.published);
    if (published.length > 0) return published;
    return scheduleDocument && scheduleDocument.published ? [scheduleDocument] : [];
  }, [scheduleDocuments, scheduleDocument]);

  const downloadableScheduleDocs = useMemo(
    () => visibleScheduleDocs.filter((doc) => doc.chunkCount > 0),
    [visibleScheduleDocs]
  );

  const primaryScheduleDoc = visibleScheduleDocs[0] || null;

  const [viewYear, setViewYear] = useState(todayParts.year);
  const [viewMonth, setViewMonth] = useState(todayParts.month);
  const [hasInitializedMonth, setHasInitializedMonth] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [originFilter, setOriginFilter] = useState<'todos' | 'general_schedule' | 'subject_roadmap'>(
    'todos'
  );
  const [semesterScheduleFilter, setSemesterScheduleFilter] = useState<'todos' | ScheduleSemesterKey>(
    'todos'
  );
  const [subjectFilter, setSubjectFilter] = useState<string>('todas');
  const [agendaScope, setAgendaScope] = useState<'mes' | 'todos'>('mes');

  // Automatically focus the nearest upcoming event's month if current month has none
  useEffect(() => {
    if (hasInitializedMonth || publicEvents.length === 0) return;
    const hasCurrentMonth = publicEvents.some((ev) =>
      eventOccursInMonth(ev, todayParts.year, todayParts.month)
    );
    if (!hasCurrentMonth) {
      const nextUpcoming =
        publicEvents.find((ev) => (ev.endDate || ev.dueDate) >= today) ||
        publicEvents[publicEvents.length - 1];
      const parts = nextUpcoming ? parseIsoDateParts(nextUpcoming.dueDate) : null;
      if (parts) {
        setViewYear(parts.year);
        setViewMonth(parts.month);
      }
    }
    setHasInitializedMonth(true);
  }, [hasInitializedMonth, publicEvents, today, todayParts.year, todayParts.month]);

  const subjectsWithEvents = useMemo(() => {
    const ids = new Set<string>();
    for (const ev of publicEvents) {
      if (ev.subjectId && publicSubjectsMap.has(ev.subjectId)) {
        ids.add(ev.subjectId);
      }
    }
    return subjects
      .filter((s) => s.published && ids.has(s.id))
      .sort((a, b) => a.order - b.order);
  }, [publicEvents, publicSubjectsMap, subjects]);

  const activeScheduleKeys = useMemo(() => {
    const found = new Set<ScheduleSemesterKey>();
    for (const ev of publicEvents) {
      if (ev.source === 'general_schedule') {
        const key = (ev.sourceDocId || 'general') as ScheduleSemesterKey;
        found.add(key);
      }
    }
    return SCHEDULE_KEY_ORDER.filter((k) => found.has(k));
  }, [publicEvents]);

  const filteredEvents = useMemo(() => {
    return publicEvents.filter((ev) => {
      const src: MilestoneSource = ev.source || 'manual';
      if (originFilter === 'general_schedule' && src !== 'general_schedule') return false;
      if (originFilter === 'subject_roadmap' && src !== 'subject_roadmap') return false;
      if (semesterScheduleFilter !== 'todos') {
        if (src !== 'general_schedule') return false;
        const evDocKey = (ev.sourceDocId || 'general') as ScheduleSemesterKey;
        if (evDocKey !== semesterScheduleFilter) return false;
      }
      if (subjectFilter === 'general' && ev.subjectId) return false;
      if (subjectFilter !== 'todas' && subjectFilter !== 'general' && ev.subjectId !== subjectFilter) {
        return false;
      }
      return true;
    });
  }, [publicEvents, originFilter, semesterScheduleFilter, subjectFilter]);

  const originCounts = useMemo(
    () => ({
      todos: publicEvents.length,
      general_schedule: publicEvents.filter((e) => e.source === 'general_schedule').length,
      subject_roadmap: publicEvents.filter((e) => e.source === 'subject_roadmap').length,
    }),
    [publicEvents]
  );

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    const prevMonthLastDay = new Date(viewYear, viewMonth, 0).getDate();
    const prevMonthYear = viewMonth === 0 ? viewYear - 1 : viewYear;
    const prevMonthIdx = viewMonth === 0 ? 11 : viewMonth - 1;

    for (let i = startWeekday - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      cells.push({
        iso: toIsoDate(prevMonthYear, prevMonthIdx, day),
        day,
        inMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, d),
        day: d,
        inMonth: true,
      });
    }

    const nextMonthYear = viewMonth === 11 ? viewYear + 1 : viewYear;
    const nextMonthIdx = viewMonth === 11 ? 0 : viewMonth + 1;
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      cells.push({
        iso: toIsoDate(nextMonthYear, nextMonthIdx, nextDay),
        day: nextDay,
        inMonth: false,
      });
      nextDay += 1;
    }

    return cells;
  }, [viewYear, viewMonth]);

  const agendaEvents = useMemo(() => {
    if (selectedDay) {
      return filteredEvents.filter((ev) => eventOccursOnDate(ev, selectedDay));
    }
    if (agendaScope === 'mes') {
      return filteredEvents.filter((ev) => eventOccursInMonth(ev, viewYear, viewMonth));
    }
    return filteredEvents;
  }, [filteredEvents, selectedDay, agendaScope, viewYear, viewMonth]);

  // Hide cleanly on embedded views if disabled or empty; in standalone tab always render the calendar view
  if (!standalone && !site.showMilestones) {
    return null;
  }
  if (!standalone && publicEvents.length === 0 && visibleScheduleDocs.length === 0) {
    return null;
  }

  const goPrevMonth = () => {
    setSelectedDay(null);
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setSelectedDay(null);
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    setViewYear(todayParts.year);
    setViewMonth(todayParts.month);
    setSelectedDay(null);
  };

  const HeadingTag = standalone ? 'h1' : 'h2';

  return (
    <section aria-label="Calendario y cronograma académico" className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Calendario y Cronograma
            {visibleScheduleDocs.length > 1
              ? ` · ${visibleScheduleDocs
                  .map((d) => getScheduleSemesterLabel(d.semesterKey || d.id))
                  .join(' · ')}`
              : primaryScheduleDoc?.academicTerm
              ? ` · ${primaryScheduleDoc.academicTerm}`
              : ''}
          </p>
          <HeadingTag
            className={`font-display font-bold text-zinc-950 dark:text-white text-balance ${
              standalone ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
            }`}
          >
            {visibleScheduleDocs.length === 1 && primaryScheduleDoc?.title
              ? primaryScheduleDoc.title
              : 'Calendario y cronograma académico'}
          </HeadingTag>
          {visibleScheduleDocs.length === 1 && primaryScheduleDoc?.summary ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed pt-0.5">
              {primaryScheduleDoc.summary}
            </p>
          ) : standalone ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl leading-relaxed pt-0.5">
              Fechas de los cronogramas por semestre y de las hojas de ruta de cada materia organizadas por mes, origen y espacio curricular.
            </p>
          ) : null}
        </div>

        {downloadableScheduleDocs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            {downloadableScheduleDocs.map((docItem) => {
              const semKey = docItem.semesterKey || (docItem.id as ScheduleSemesterKey);
              const label =
                downloadableScheduleDocs.length > 1 || semKey !== 'general'
                  ? `Descargar ${getScheduleSemesterLabel(semKey)} (${docItem.fileKind === 'pdf' ? 'PDF' : 'Word'})`
                  : `Descargar cronograma (${docItem.fileKind === 'pdf' ? 'PDF' : 'Word'})`;
              return (
                <button
                  key={docItem.id}
                  type="button"
                  onClick={() => void downloadGeneralScheduleFile(docItem)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
                >
                  <Download className="w-3.5 h-3.5 text-orange-500" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(publicEvents.length > 0 || standalone) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Monthly Interactive Calendar */}
          <div className="lg:col-span-5 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-500 shrink-0" />
                <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white tabular-nums">
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </h3>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={goToday}
                  className="px-2.5 py-1 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 rounded-md transition-colors cursor-pointer"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Mes anterior"
                  className="p-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1E1E26] rounded-lg transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Mes siguiente"
                  className="p-1.5 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1E1E26] rounded-lg transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-zinc-400 dark:text-zinc-500">
              {WEEKDAYS.map((wd) => (
                <span key={wd} className="py-1">
                  {wd}
                </span>
              ))}
            </div>

            {/* Days Grid */}
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                const dayEvents = filteredEvents.filter((ev) =>
                  eventOccursOnDate(ev, cell.iso)
                );
                const hasGeneral = dayEvents.some((e) => e.source === 'general_schedule');
                const hasRoadmap = dayEvents.some((e) => e.source === 'subject_roadmap');
                const hasManual = dayEvents.some((e) => !e.source || e.source === 'manual');
                const isToday = cell.iso === today;
                const isSelected = cell.iso === selectedDay;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => {
                      if (!cell.inMonth) {
                        const parts = parseIsoDateParts(cell.iso);
                        if (parts) {
                          setViewYear(parts.year);
                          setViewMonth(parts.month);
                        }
                      }
                      setSelectedDay((prev) => (prev === cell.iso ? null : cell.iso));
                    }}
                    aria-label={`${formatLongDate(cell.iso)}${dayEvents.length > 0 ? `, ${dayEvents.length} actividad(es)` : ''}`}
                    className={`relative h-11 rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-mono tabular-nums transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-orange-600 text-white font-bold'
                        : isToday
                        ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 font-bold ring-1 ring-inset ring-orange-500/50'
                        : cell.inMonth
                        ? dayEvents.length > 0
                          ? 'bg-zinc-100/90 dark:bg-[#1C1C23] text-zinc-950 dark:text-white font-semibold hover:bg-zinc-200/80 dark:hover:bg-[#25252F]'
                          : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1B1B22]'
                        : 'text-zinc-400/60 dark:text-zinc-600 hover:bg-zinc-100/60 dark:hover:bg-[#18181E]'
                    }`}
                  >
                    <span>{cell.day}</span>
                    {dayEvents.length > 0 && (
                      <span className="flex items-center gap-0.5">
                        {hasGeneral && (
                          <span
                            className={`w-1.5 h-1.5 rounded-xs ${
                              isSelected ? 'bg-white' : 'bg-orange-500'
                            }`}
                          />
                        )}
                        {hasRoadmap && (
                          <span
                            className={`w-1.5 h-1.5 rounded-xs ${
                              isSelected ? 'bg-orange-100' : 'bg-sky-500'
                            }`}
                          />
                        )}
                        {hasManual && !hasGeneral && !hasRoadmap && (
                          <span
                            className={`w-1.5 h-1.5 rounded-xs ${
                              isSelected ? 'bg-white' : 'bg-zinc-500 dark:bg-zinc-400'
                            }`}
                          />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Clean Origin Legend */}
            <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-orange-500 shrink-0" />
                <span>Cronograma por semestre</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-sky-500 shrink-0" />
                <span>Hoja de ruta de materia</span>
              </span>
            </div>
          </div>

          {/* RIGHT: Differentiated Cronograma List */}
          <div className="lg:col-span-7 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden flex flex-col">
            {/* Filters Header */}
            <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-[#27272F] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div
                  role="group"
                  aria-label="Filtrar calendario por origen"
                  className="flex flex-wrap items-center gap-1"
                >
                  {(
                    [
                      { id: 'todos', label: 'Todo', count: originCounts.todos },
                      {
                        id: 'general_schedule',
                        label: 'Cronograma',
                        count: originCounts.general_schedule,
                      },
                      {
                        id: 'subject_roadmap',
                        label: 'Hojas de ruta',
                        count: originCounts.subject_roadmap,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = originFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setOriginFilter(tab.id);
                          if (tab.id === 'subject_roadmap') {
                            setSemesterScheduleFilter('todos');
                          }
                        }}
                        className={`px-2.5 py-1.5 text-xs rounded-lg transition-colors cursor-pointer tabular-nums ${
                          active
                            ? 'bg-orange-600 text-white font-semibold'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1D1D24]'
                        }`}
                      >
                        {tab.label}
                        <span className="ml-1 opacity-75">{tab.count}</span>
                      </button>
                    );
                  })}
                </div>

                {!selectedDay && (
                  <div className="flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setAgendaScope('mes')}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        agendaScope === 'mes'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      {MONTH_NAMES[viewMonth]}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgendaScope('todos')}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        agendaScope === 'todos'
                          ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-semibold'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                      }`}
                    >
                      Completo
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  {activeScheduleKeys.length > 1 && originFilter !== 'subject_roadmap' && (
                    <select
                      value={semesterScheduleFilter}
                      onChange={(e) =>
                        setSemesterScheduleFilter(e.target.value as 'todos' | ScheduleSemesterKey)
                      }
                      aria-label="Filtrar cronograma por semestre"
                      className="px-3 py-1.5 text-xs bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 max-w-full"
                    >
                      <option value="todos">Todos los semestres</option>
                      {activeScheduleKeys.map((key) => (
                        <option key={key} value={key}>
                          {getScheduleSemesterLabel(key)}
                        </option>
                      ))}
                    </select>
                  )}

                  {subjectsWithEvents.length > 0 && (
                    <select
                      value={subjectFilter}
                      onChange={(e) => setSubjectFilter(e.target.value)}
                      aria-label="Filtrar cronograma por materia"
                      className="px-3 py-1.5 text-xs bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 max-w-full"
                    >
                      <option value="todas">Todas las materias</option>
                      <option value="general">Eventos generales del cursado</option>
                      {subjectsWithEvents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} · {s.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {selectedDay && (
                  <div className="inline-flex items-center gap-2 text-xs text-orange-600 dark:text-orange-400 font-semibold">
                    <span>Día: {formatLongDate(selectedDay)}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedDay(null)}
                      aria-label="Quitar filtro de día"
                      className="inline-flex items-center gap-0.5 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Ver mes</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Agenda Items */}
            {agendaEvents.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="font-display text-base font-semibold text-zinc-900 dark:text-white">
                  {publicEvents.length === 0
                    ? 'Aún no hay actividades publicadas en el cronograma'
                    : selectedDay
                    ? `Sin actividades registradas para el ${formatLongDate(selectedDay)}`
                    : `Sin actividades en ${MONTH_NAMES[viewMonth]} ${viewYear}`}
                </p>
                {publicEvents.length === 0 ? (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto leading-relaxed">
                    Cuando se publiquen fechas del cronograma general o de las hojas de ruta de las materias, aparecerán organizadas en este calendario.
                  </p>
                ) : (
                  <div className="flex items-center justify-center gap-4 text-xs pt-1">
                    {selectedDay && (
                      <button
                        type="button"
                        onClick={() => setSelectedDay(null)}
                        className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        Ver todo {MONTH_NAMES[viewMonth]}
                      </button>
                    )}
                    {agendaScope === 'mes' && !selectedDay && (
                      <button
                        type="button"
                        onClick={() => setAgendaScope('todos')}
                        className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        Ver cronograma completo ({filteredEvents.length})
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-zinc-200 dark:divide-[#27272F] max-h-[460px] overflow-y-auto">
                {agendaEvents.map((ev) => {
                  const parts = parseIsoDateParts(ev.dueDate);
                  const linkedSubject = ev.subjectId
                    ? publicSubjectsMap.get(ev.subjectId) || null
                    : null;
                  const src: MilestoneSource = ev.source || 'manual';

                  return (
                    <article
                      key={ev.id}
                      className={`px-4 sm:px-5 py-4 flex items-start gap-4 transition-colors ${
                        ev.completed ? 'opacity-65' : ''
                      }`}
                    >
                      {/* Compact Date Column */}
                      <div className="w-12 shrink-0 text-center pt-0.5">
                        <p className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 tracking-wider">
                          {parts ? SHORT_MONTHS[parts.month] : '—'}
                        </p>
                        <p className="font-mono text-xl font-bold text-zinc-950 dark:text-white leading-tight tabular-nums">
                          {parts ? String(parts.day).padStart(2, '0') : '—'}
                        </p>
                      </div>

                      {/* Event Body */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              src === 'general_schedule'
                                ? 'text-orange-600 dark:text-orange-400'
                                : src === 'subject_roadmap'
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-zinc-600 dark:text-zinc-400'
                            }`}
                          >
                            {src === 'subject_roadmap' && <Route className="w-3 h-3" />}
                            <span>{getScheduleSourceLabel(src, ev.sourceDocId)}</span>
                          </span>
                          {ev.eventType && (
                            <>
                              <span className="text-zinc-300 dark:text-zinc-700">·</span>
                              <span className="text-zinc-600 dark:text-zinc-300">
                                {EVENT_TYPE_LABELS[ev.eventType]}
                              </span>
                            </>
                          )}
                          {ev.dueTime && (
                            <>
                              <span className="text-zinc-300 dark:text-zinc-700">·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                <Clock className="w-3 h-3" />
                                <span>{ev.dueTime}</span>
                              </span>
                            </>
                          )}
                          {ev.endDate && ev.endDate !== ev.dueDate && (
                            <>
                              <span className="text-zinc-300 dark:text-zinc-700">·</span>
                              <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                                hasta {formatLongDate(ev.endDate)}
                              </span>
                            </>
                          )}
                        </div>

                        <h4
                          className={`font-display text-sm sm:text-base font-bold leading-snug ${
                            ev.completed
                              ? 'line-through text-zinc-500 dark:text-zinc-400'
                              : 'text-zinc-950 dark:text-white'
                          }`}
                        >
                          {ev.title}
                        </h4>

                        {ev.notes && (
                          <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                            {ev.notes}
                          </p>
                        )}

                        {linkedSubject && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => onSelectSubject(linkedSubject)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                            >
                              <span>
                                {linkedSubject.code} · {linkedSubject.name}
                              </span>
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
