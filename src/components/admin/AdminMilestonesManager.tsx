import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellOff,
  BellRing,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import {
  AcademicMilestone,
  FIELD_LIMITS,
  MilestoneEventType,
  MilestonePriority,
  MilestoneSource,
  PORTFOLIO_CATEGORIES,
  PortfolioCategory,
  SCHEDULE_SEMESTERS,
  ScheduleSemesterKey,
} from '../../types/portfolio';
import {
  formatLongDate,
  formatShortDate,
  getMilestoneTiming,
  isAlertWorthyMilestone,
  isDismissedAlertMilestone,
  sortMilestonesByUrgency,
  todayIso,
} from '../../lib/dateUtils';
import { formatBytes, validateAttachmentFile } from '../../lib/fileUtils';
import { analyzeGeneralScheduleDocument } from '../../lib/projectAiClient';
import {
  computeScheduleCourseOverview,
  computeSemesterScheduleCoverage,
  findDuplicateGeneralScheduleMilestoneIds,
  getScheduleSemesterLabel,
  getScheduleSourceLabel,
} from '../../lib/scheduleStatus';

function formatReadableUploadError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error || '');
  if (!raw) return 'Verifica el archivo PDF o Word e intenta nuevamente.';
  try {
    const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.includes('permission') || parsed.error.includes('PERMISSION_DENIED')) {
        return 'Permiso denegado al guardar en la base de datos. Verifica tu sesión de administrador e intenta de nuevo.';
      }
      return parsed.error;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

interface AdminMilestonesManagerProps {
  initialSubjectFilter?: string;
}

function defaultTitleForSemester(key: ScheduleSemesterKey): string {
  if (key === 'general') return 'Cronograma académico general';
  return `Cronograma · ${getScheduleSemesterLabel(key)}`;
}

const EVENT_TYPE_LABELS: Record<MilestoneEventType, string> = {
  clase: 'Clase / encuentro',
  entrega: 'Entrega',
  evaluacion: 'Evaluación / parcial',
  encuentro: 'Taller / encuentro',
  feriado: 'Feriado / receso',
  hito: 'Hito académico',
};

export const AdminMilestonesManager: React.FC<AdminMilestonesManagerProps> = ({
  initialSubjectFilter = 'todas',
}) => {
  const {
    site,
    subjects,
    subjectRoadmaps,
    scheduleDocument,
    scheduleDocuments,
    getScheduleDocument,
    projects,
    milestones,
    saveMilestone,
    toggleMilestoneCompleted,
    toggleMilestonePublished,
    markMilestoneNotificationRead,
    markAllNotificationsRead,
    dismissMilestoneAlert,
    restoreMilestoneAlert,
    dismissAllUrgentAlerts,
    deleteMilestone,
    saveGeneralSchedule,
    deduplicateGeneralScheduleEvents,
    deleteGeneralSchedule,
    downloadGeneralScheduleFile,
    unreadAlertsCount,
    browserNotificationsSupported,
    browserNotificationsEnabled,
    requestBrowserNotifications,
    pushToast,
  } = usePortfolio();

  const [showDismissedAlerts, setShowDismissedAlerts] = useState(false);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [isDismissingAllAlerts, setIsDismissingAllAlerts] = useState(false);

  // Per-semester schedule selector (defaults to 1° Semestre)
  const [selectedSemesterKey, setSelectedSemesterKey] =
    useState<ScheduleSemesterKey>('semestre_1');

  const hasLegacyGeneralSchedule = useMemo(
    () =>
      Boolean(getScheduleDocument('general')) ||
      milestones.some(
        (m) => m.source === 'general_schedule' && (m.sourceDocId || 'general') === 'general'
      ),
    [getScheduleDocument, milestones]
  );

  const semesterTabs = useMemo(() => {
    const base: Array<{ key: ScheduleSemesterKey; label: string }> =
      SCHEDULE_SEMESTERS.map((s) => ({
        key: s.key,
        label: s.label,
      }));
    if (hasLegacyGeneralSchedule) {
      base.push({
        key: 'general',
        label: 'General',
      });
    }
    return base;
  }, [hasLegacyGeneralSchedule]);

  const activeScheduleDoc = getScheduleDocument(selectedSemesterKey);
  const selectedSemesterLabel = getScheduleSemesterLabel(selectedSemesterKey);

  // Schedule document metadata form state (scoped to selectedSemesterKey)
  const [schedTitle, setSchedTitle] = useState(
    activeScheduleDoc?.title || defaultTitleForSemester('semestre_1')
  );
  const [schedTerm, setSchedTerm] = useState(
    activeScheduleDoc?.academicTerm || site.academicTerm || ''
  );
  const [schedSummary, setSchedSummary] = useState(activeScheduleDoc?.summary || '');
  const [schedPublished, setSchedPublished] = useState(activeScheduleDoc?.published ?? true);
  const [isAnalyzingSchedule, setIsAnalyzingSchedule] = useState(false);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [isDeletingSchedule, setIsDeletingSchedule] = useState(false);
  const [isDeduplicating, setIsDeduplicating] = useState(false);
  const [confirmDeleteSchedule, setConfirmDeleteSchedule] = useState(false);
  const uploadModeRef = useRef<'merge' | 'replace'>('merge');

  const scheduleFileInputRef = useRef<HTMLInputElement>(null);

  // Event filters & form
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<AcademicMilestone | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'todos' | 'pendientes' | 'completados'>('todos');
  const [sourceFilter, setSourceFilter] = useState<'todos' | MilestoneSource>('todos');
  const [semesterListFilter, setSemesterListFilter] = useState<'todos' | ScheduleSemesterKey>('todos');
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubjectFilter || 'todas');
  const [isSaving, setIsSaving] = useState(false);

  // Form fields
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(todayIso());
  const [endDate, setEndDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [category, setCategory] = useState<PortfolioCategory>('Trabajos prácticos');
  const [priority, setPriority] = useState<MilestonePriority>('alta');
  const [source, setSource] = useState<MilestoneSource>('manual');
  const [scheduleDocKeyForEvent, setScheduleDocKeyForEvent] =
    useState<ScheduleSemesterKey>('semestre_1');
  const [eventType, setEventType] = useState<MilestoneEventType>('hito');
  const [notes, setNotes] = useState('');
  const [published, setPublished] = useState(true);

  useEffect(() => {
    if (initialSubjectFilter) {
      setSubjectFilter(initialSubjectFilter);
    }
  }, [initialSubjectFilter]);

  useEffect(() => {
    setConfirmDeleteSchedule(false);
    if (activeScheduleDoc) {
      setSchedTitle(activeScheduleDoc.title);
      setSchedTerm(activeScheduleDoc.academicTerm);
      setSchedSummary(activeScheduleDoc.summary);
      setSchedPublished(activeScheduleDoc.published);
    } else {
      setSchedTitle(defaultTitleForSemester(selectedSemesterKey));
      setSchedTerm(
        selectedSemesterKey === 'general'
          ? site.academicTerm || ''
          : `${selectedSemesterLabel}${site.academicTerm ? ` · ${site.academicTerm}` : ''}`
      );
      setSchedSummary('');
      setSchedPublished(true);
    }
  }, [activeScheduleDoc, selectedSemesterKey, selectedSemesterLabel, site.academicTerm]);

  const resetForm = () => {
    setEditing(null);
    setTitle('');
    setDueDate(todayIso());
    setEndDate('');
    setDueTime('');
    setSubjectId(subjectFilter !== 'todas' && subjectFilter !== 'general' ? subjectFilter : '');
    setProjectId('');
    setCategory('Trabajos prácticos');
    setPriority('alta');
    setSource('manual');
    setScheduleDocKeyForEvent(selectedSemesterKey);
    setEventType('hito');
    setNotes('');
    setPublished(true);
  };

  const openEdit = (item: AcademicMilestone) => {
    setEditing(item);
    setShowForm(true);
    setTitle(item.title);
    setDueDate(item.dueDate || todayIso());
    setEndDate(item.endDate || '');
    setDueTime(item.dueTime || '');
    setSubjectId(item.subjectId || '');
    setProjectId(item.projectId || '');
    setCategory(item.category);
    setPriority(item.priority);
    setSource(item.source || 'manual');
    setScheduleDocKeyForEvent(
      ((item.source === 'general_schedule' && item.sourceDocId) ||
        selectedSemesterKey) as ScheduleSemesterKey
    );
    setEventType(item.eventType || 'hito');
    setNotes(item.notes || '');
    setPublished(item.published);
  };

  const triggerScheduleUpload = (mode: 'merge' | 'replace') => {
    uploadModeRef.current = mode;
    scheduleFileInputRef.current?.click();
  };

  const selectedSemesterEventsCount = useMemo(
    () =>
      milestones.filter(
        (m) =>
          m.source === 'general_schedule' &&
          (m.sourceDocId || 'general') === selectedSemesterKey
      ).length,
    [milestones, selectedSemesterKey]
  );

  const handleUploadGeneralSchedule = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateAttachmentFile(file);
    if (!validation.valid || !validation.kind) {
      pushToast({
        title: 'Formato no admitido',
        description: validation.error || 'Sube un documento PDF (.pdf) o Word (.doc, .docx).',
        tone: 'error',
      });
      if (scheduleFileInputRef.current) scheduleFileInputRef.current.value = '';
      return;
    }

    const hasExistingForSemester =
      Boolean(activeScheduleDoc) || selectedSemesterEventsCount > 0;
    const syncMode: 'merge' | 'replace' =
      hasExistingForSemester && uploadModeRef.current === 'merge' ? 'merge' : 'replace';

    setIsAnalyzingSchedule(true);
    try {
      const analysis = await analyzeGeneralScheduleDocument({
        file,
        subjects: subjects.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          term: s.term,
        })),
        semesterKey: selectedSemesterKey,
        semesterLabel: selectedSemesterLabel,
      });

      const mergedTitle =
        syncMode === 'merge' && activeScheduleDoc?.title
          ? activeScheduleDoc.title
          : analysis.title || defaultTitleForSemester(selectedSemesterKey);

      const mergedTerm =
        analysis.academicTerm ||
        activeScheduleDoc?.academicTerm ||
        (selectedSemesterKey === 'general'
          ? site.academicTerm || ''
          : `${selectedSemesterLabel}${site.academicTerm ? ` · ${site.academicTerm}` : ''}`);

      const mergedSummary = analysis.summary || activeScheduleDoc?.summary || '';

      await saveGeneralSchedule(
        {
          title: mergedTitle,
          academicTerm: mergedTerm,
          summary: mergedSummary,
          fileName: file.name,
          fileKind: validation.kind,
          mimeType:
            file.type ||
            (validation.kind === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
          sizeBytes: file.size,
          chunkCount: activeScheduleDoc?.chunkCount || 0,
          eventCount: analysis.events.length,
          published: activeScheduleDoc ? activeScheduleDoc.published : true,
          semesterKey: selectedSemesterKey,
        },
        {
          docId: selectedSemesterKey,
          file,
          syncedEvents: analysis.events,
          syncMode,
        }
      );
    } catch (error) {
      pushToast({
        title: `No se pudo procesar el cronograma (${selectedSemesterLabel})`,
        description: formatReadableUploadError(error),
        tone: 'error',
      });
    } finally {
      setIsAnalyzingSchedule(false);
      if (scheduleFileInputRef.current) scheduleFileInputRef.current.value = '';
    }
  };

  const handleDeduplicateExisting = async () => {
    setIsDeduplicating(true);
    try {
      await deduplicateGeneralScheduleEvents(selectedSemesterKey);
    } catch (error) {
      pushToast({
        title: 'No se pudieron unificar las fechas',
        description: formatReadableUploadError(error),
        tone: 'error',
      });
    } finally {
      setIsDeduplicating(false);
    }
  };

  const handleSaveScheduleMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim()) return;
    setIsSavingSchedule(true);
    try {
      await saveGeneralSchedule(
        {
          title: schedTitle.trim(),
          academicTerm: schedTerm.trim(),
          summary: schedSummary.trim(),
          fileName: activeScheduleDoc?.fileName || '',
          fileKind: activeScheduleDoc?.fileKind || 'none',
          mimeType: activeScheduleDoc?.mimeType || '',
          sizeBytes: activeScheduleDoc?.sizeBytes || 0,
          chunkCount: activeScheduleDoc?.chunkCount || 0,
          eventCount: selectedSemesterEventsCount,
          published: schedPublished,
          semesterKey: selectedSemesterKey,
        },
        { docId: selectedSemesterKey, replaceSyncedEvents: false }
      );
    } catch (error) {
      pushToast({
        title: 'No se pudo actualizar el cronograma',
        description: formatReadableUploadError(error),
        tone: 'error',
      });
    } finally {
      setIsSavingSchedule(false);
    }
  };

  const handleDeleteGeneralSchedule = async () => {
    setIsDeletingSchedule(true);
    try {
      await deleteGeneralSchedule(true, selectedSemesterKey);
      setConfirmDeleteSchedule(false);
    } finally {
      setIsDeletingSchedule(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate) {
      pushToast({
        title: 'Datos incompletos',
        description: 'Ingresa un título y la fecha del evento.',
        tone: 'warning',
      });
      return;
    }

    setIsSaving(true);
    try {
      const normalizedSource: MilestoneSource = source || 'manual';
      const normalizedSourceDocId =
        normalizedSource === 'general_schedule'
          ? scheduleDocKeyForEvent || selectedSemesterKey
          : normalizedSource === 'subject_roadmap'
          ? subjectId
          : '';

      await saveMilestone(
        {
          subjectId,
          projectId,
          title: title.trim(),
          dueDate,
          endDate: endDate && endDate >= dueDate ? endDate : '',
          dueTime,
          category,
          notes: notes.trim(),
          priority,
          completed: editing ? editing.completed : false,
          notificationRead: editing ? editing.notificationRead : false,
          alertDismissed: editing ? Boolean(editing.alertDismissed) : false,
          published,
          source: normalizedSource,
          sourceDocId: normalizedSourceDocId,
          eventType,
        },
        editing?.id
      );
      resetForm();
      setShowForm(false);
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar el evento',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const sortedMilestones = useMemo(() => sortMilestonesByUrgency(milestones), [milestones]);

  const urgentAlerts = useMemo(
    () => sortedMilestones.filter(isAlertWorthyMilestone),
    [sortedMilestones]
  );

  const dismissedAlerts = useMemo(
    () => sortedMilestones.filter(isDismissedAlertMilestone),
    [sortedMilestones]
  );

  const sourceCounts = useMemo(
    () => ({
      todos: milestones.length,
      general_schedule: milestones.filter((m) => m.source === 'general_schedule').length,
      subject_roadmap: milestones.filter((m) => m.source === 'subject_roadmap').length,
      manual: milestones.filter((m) => !m.source || m.source === 'manual').length,
    }),
    [milestones]
  );

  const eventCountBySemesterKey = useMemo(() => {
    const counts: Record<ScheduleSemesterKey, number> = {
      semestre_1: 0,
      semestre_2: 0,
      semestre_3: 0,
      general: 0,
    };
    for (const m of milestones) {
      if (m.source === 'general_schedule') {
        const key = (m.sourceDocId || 'general') as ScheduleSemesterKey;
        if (key in counts) {
          counts[key] += 1;
        } else {
          counts.general += 1;
        }
      }
    }
    return counts;
  }, [milestones]);

  const activeSemesterCoverage = useMemo(
    () => computeSemesterScheduleCoverage(milestones, selectedSemesterKey),
    [milestones, selectedSemesterKey]
  );

  const courseOverview = useMemo(
    () =>
      computeScheduleCourseOverview({
        subjects,
        milestones,
        scheduleDocument,
        scheduleDocuments,
        subjectRoadmaps,
        onlyPublished: false,
      }),
    [subjects, milestones, scheduleDocument, scheduleDocuments, subjectRoadmaps]
  );

  const inCourseSubjectsList = useMemo(
    () => subjects.filter((s) => courseOverview.inCourseSubjectIds.has(s.id)),
    [subjects, courseOverview.inCourseSubjectIds]
  );

  const completedSubjectsList = useMemo(
    () => subjects.filter((s) => courseOverview.completedSubjectIds.has(s.id)),
    [subjects, courseOverview.completedSubjectIds]
  );

  const upcomingSubjectsCount = courseOverview.upcomingSubjectIds.size;

  const duplicateSemesterIds = useMemo(
    () => findDuplicateGeneralScheduleMilestoneIds(milestones, subjects, selectedSemesterKey),
    [milestones, subjects, selectedSemesterKey]
  );

  const filteredList = useMemo(() => {
    return sortedMilestones.filter((m) => {
      if (statusFilter === 'pendientes' && m.completed) return false;
      if (statusFilter === 'completados' && !m.completed) return false;
      const itemSource: MilestoneSource = m.source || 'manual';
      if (sourceFilter !== 'todos' && itemSource !== sourceFilter) return false;
      if (semesterListFilter !== 'todos') {
        if (itemSource !== 'general_schedule') return false;
        const itemKey = (m.sourceDocId || 'general') as ScheduleSemesterKey;
        if (itemKey !== semesterListFilter) return false;
      }
      if (subjectFilter === 'general' && m.subjectId) return false;
      if (subjectFilter !== 'todas' && subjectFilter !== 'general' && m.subjectId !== subjectFilter) {
        return false;
      }
      return true;
    });
  }, [sortedMilestones, statusFilter, sourceFilter, semesterListFilter, subjectFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Agenda Académica Sincronizada
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Cronograma y Calendario
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl">
            Carga y actualiza los cronogramas por semestre en PDF o Word, combínalos automáticamente con las hojas de ruta de cada materia ({subjectRoadmaps.length} cargada{subjectRoadmaps.length === 1 ? '' : 's'}) y edita cualquier fecha. El sistema clasifica cada materia en Cursada, Cursando o Próximamente a cursar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">

          {browserNotificationsSupported && (
            <button
              type="button"
              onClick={requestBrowserNotifications}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] text-zinc-800 dark:text-zinc-200 hover:border-orange-500/60 cursor-pointer"
            >
              {browserNotificationsEnabled ? (
                <>
                  <BellRing className="w-3.5 h-3.5 text-orange-500" />
                  <span>Avisos activos</span>
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Activar avisos</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (showForm && editing) {
                resetForm();
              } else {
                resetForm();
                setShowForm((prev) => !prev);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
          >
            {showForm && !editing ? (
              <>
                <X className="w-4 h-4" />
                <span>Cerrar formulario</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>Agregar evento</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Per-Semester Schedule PDF/Word Upload & Configuration Card */}
      <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden">
        <div className="px-5 sm:px-6 py-4 bg-zinc-50 dark:bg-[#1B1B21] border-b border-zinc-200 dark:border-[#27272F] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-orange-500 shrink-0" />
              <div>
                <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                  Cronogramas por semestre (PDF o Word)
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Selecciona un semestre para cargar, actualizar o continuar su cronograma sin afectar los demás semestres ni duplicar fechas.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={scheduleFileInputRef}
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={handleUploadGeneralSchedule}
                className="hidden"
              />

              {activeScheduleDoc && activeScheduleDoc.chunkCount > 0 && (
                <button
                  type="button"
                  disabled={isAnalyzingSchedule}
                  onClick={() => downloadGeneralScheduleFile(activeScheduleDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500/60 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar archivo</span>
                </button>
              )}

              {activeScheduleDoc || selectedSemesterEventsCount > 0 ? (
                <>
                  <button
                    type="button"
                    disabled={isAnalyzingSchedule}
                    onClick={() => triggerScheduleUpload('merge')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isAnalyzingSchedule ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Leyendo y sincronizando...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" />
                        <span>Actualizar / sumar fechas</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isAnalyzingSchedule}
                    onClick={() => triggerScheduleUpload('replace')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500/60 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                    <span>Reemplazar {selectedSemesterLabel}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isAnalyzingSchedule}
                  onClick={() => triggerScheduleUpload('replace')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isAnalyzingSchedule ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Leyendo y sincronizando...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Subir cronograma · {selectedSemesterLabel}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Semester Tabs Selector */}
          <div
            role="tablist"
            aria-label="Seleccionar semestre del cronograma"
            className="flex flex-wrap items-center gap-1.5"
          >
            {semesterTabs.map((tab) => {
              const active = selectedSemesterKey === tab.key;
              const docForTab = getScheduleDocument(tab.key);
              const countForTab = eventCountBySemesterKey[tab.key] || 0;
              const hasData = Boolean(docForTab) || countForTab > 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedSemesterKey(tab.key)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500/60'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-[11px] ${
                      active
                        ? 'text-orange-100'
                        : hasData
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {countForTab > 0 ? `${countForTab} fechas` : docForTab ? 'Cargado' : 'Sin cargar'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Semester Coverage + Global 3-State Subject Classification Strip */}
        <div className="px-5 sm:px-6 py-3.5 bg-zinc-50/70 dark:bg-[#111116] border-b border-zinc-200 dark:border-[#27272F] space-y-3">
          {(activeSemesterCoverage.isExpired || activeSemesterCoverage.isEndingSoon) &&
            activeSemesterCoverage.lastDate && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    {activeSemesterCoverage.isExpired ? (
                      <>
                        El cronograma de <strong>{selectedSemesterLabel}</strong> cubría hasta el{' '}
                        <strong className="font-mono tabular-nums">
                          {formatLongDate(activeSemesterCoverage.lastDate)}
                        </strong>
                        . Puedes sumar fechas faltantes en este semestre o cargar el siguiente semestre desde las pestañas superiores.
                      </>
                    ) : (
                      <>
                        El cronograma de <strong>{selectedSemesterLabel}</strong> finaliza el{' '}
                        <strong className="font-mono tabular-nums">
                          {formatLongDate(activeSemesterCoverage.lastDate)}
                        </strong>
                        . Puedes continuar sumando fechas aquí o preparar el siguiente semestre.
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isAnalyzingSchedule}
                  onClick={() => triggerScheduleUpload('merge')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shrink-0 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Sumar fechas</span>
                </button>
              </div>
            )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-zinc-600 dark:text-zinc-400">
              {activeSemesterCoverage.firstDate && activeSemesterCoverage.lastDate && (
                <span className="font-mono text-[11px] tabular-nums">
                  {selectedSemesterLabel}:{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">
                    {formatShortDate(activeSemesterCoverage.firstDate)} →{' '}
                    {formatShortDate(activeSemesterCoverage.lastDate)}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span>
                  Cursadas:{' '}
                  <strong className="font-mono text-sky-700 dark:text-sky-300">
                    {completedSubjectsList.length}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Cursando:{' '}
                  <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                    {inCourseSubjectsList.length}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Próximamente a cursar:{' '}
                  <strong className="font-mono text-amber-700 dark:text-amber-300">
                    {upcomingSubjectsCount}
                  </strong>
                </span>
              </span>
            </div>

            {duplicateSemesterIds.length > 0 && (
              <button
                type="button"
                disabled={isDeduplicating}
                onClick={handleDeduplicateExisting}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orange-700 dark:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/30 rounded-md transition-colors cursor-pointer disabled:opacity-60"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>
                  {isDeduplicating
                    ? 'Unificando...'
                    : `Unificar ${duplicateSemesterIds.length} duplicada(s)`}
                </span>
              </button>
            )}
          </div>

          {(inCourseSubjectsList.length > 0 || completedSubjectsList.length > 0) && (
            <div className="space-y-1 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {inCourseSubjectsList.length > 0 && (
                <p>
                  <strong className="text-emerald-700 dark:text-emerald-400">Cursando ahora:</strong>{' '}
                  <span className="text-zinc-900 dark:text-zinc-200 font-medium">
                    {inCourseSubjectsList.map((s) => s.name).join(' · ')}
                  </span>
                </p>
              )}
              {completedSubjectsList.length > 0 && (
                <p>
                  <strong className="text-sky-700 dark:text-sky-400">Ya cursadas:</strong>{' '}
                  <span className="text-zinc-900 dark:text-zinc-200 font-medium">
                    {completedSubjectsList.map((s) => s.name).join(' · ')}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        <div className="p-5 sm:p-6">
          {!activeScheduleDoc && !isAnalyzingSchedule ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-zinc-600 dark:text-zinc-400">
              <p className="leading-relaxed max-w-2xl">
                Aún no cargaste un cronograma para{' '}
                <strong className="text-zinc-900 dark:text-zinc-200">{selectedSemesterLabel}</strong>. Al subir un archivo{' '}
                <strong className="text-zinc-900 dark:text-zinc-200">.pdf, .docx o .doc</strong>, el sistema extraerá sus fechas, clasificará automáticamente las materias en Cursadas, Cursando o Próximamente a cursar y unificará duplicados.
              </p>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                {sourceCounts.subject_roadmap} fecha(s) de hojas de ruta
              </span>
            </div>
          ) : (
            <form onSubmit={handleSaveScheduleMeta} className="space-y-4">
              {activeScheduleDoc?.fileName && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
                  <span className="font-mono text-[11px] tabular-nums">
                    Archivo ({selectedSemesterLabel}):{' '}
                    <strong className="text-zinc-900 dark:text-zinc-100">
                      {activeScheduleDoc.fileName}
                    </strong>{' '}
                    · {activeScheduleDoc.fileKind === 'pdf' ? 'PDF' : 'Word'} ·{' '}
                    {formatBytes(activeScheduleDoc.sizeBytes)} ·{' '}
                    {selectedSemesterEventsCount} evento(s) sincronizado(s)
                  </span>

                  {confirmDeleteSchedule ? (
                    <div className="inline-flex items-center gap-2">
                      <span className="text-red-600 dark:text-red-400 font-medium">
                        ¿Eliminar {selectedSemesterLabel} y sus fechas?
                      </span>
                      <button
                        type="button"
                        disabled={isDeletingSchedule}
                        onClick={handleDeleteGeneralSchedule}
                        className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded cursor-pointer disabled:opacity-50"
                      >
                        {isDeletingSchedule ? 'Eliminando...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSchedule(false)}
                        className="text-xs text-zinc-500 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSchedule(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar {selectedSemesterLabel}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Título del cronograma ({selectedSemesterLabel})
                  </span>
                  <input
                    type="text"
                    required
                    value={schedTitle}
                    onChange={(e) => setSchedTitle(e.target.value)}
                    maxLength={FIELD_LIMITS.scheduleDoc.title}
                    className="w-full px-3.5 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Período / cohorte
                  </span>
                  <input
                    type="text"
                    value={schedTerm}
                    onChange={(e) => setSchedTerm(e.target.value)}
                    maxLength={FIELD_LIMITS.scheduleDoc.academicTerm}
                    placeholder="Ej. 1° Semestre · Ciclo 2026"
                    className="w-full px-3.5 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Resumen visible en la pestaña Calendario
                </span>
                <textarea
                  rows={2}
                  value={schedSummary}
                  onChange={(e) => setSchedSummary(e.target.value)}
                  maxLength={FIELD_LIMITS.scheduleDoc.summary}
                  placeholder="Síntesis de semanas clave, instancias de evaluación o notas del semestre..."
                  className="w-full px-3.5 py-2 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={schedPublished}
                    onChange={(e) => setSchedPublished(e.target.checked)}
                    className="accent-orange-600 w-4 h-4"
                  />
                  <span>
                    Publicar {selectedSemesterLabel} y su archivo descargable en el Calendario público
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={isSavingSchedule}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isSavingSchedule ? 'Guardando...' : `Guardar ${selectedSemesterLabel}`}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Urgent Delivery Alerts Tray */}
      {(urgentAlerts.length > 0 || dismissedAlerts.length > 0) && (
        <section
          className={`bg-white dark:bg-[#141418] rounded-2xl overflow-hidden border ${
            urgentAlerts.length > 0
              ? 'border-orange-500/40'
              : 'border-zinc-200 dark:border-[#27272F]'
          }`}
        >
          <div
            className={`px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 ${
              urgentAlerts.length > 0
                ? 'bg-orange-500/10 border-orange-500/20'
                : 'bg-zinc-50 dark:bg-[#18181E] border-zinc-200 dark:border-[#27272F]'
            }`}
          >
            <div className="flex items-center gap-2">
              {urgentAlerts.length > 0 ? (
                <AlertCircle className="w-4 h-4 text-orange-600 dark:text-orange-400" />
              ) : (
                <BellOff className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
              )}
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                {urgentAlerts.length > 0
                  ? `Bandeja de fechas próximas (${urgentAlerts.length})`
                  : `Sin alertas próximas activas (${dismissedAlerts.length} omitida${
                      dismissedAlerts.length === 1 ? '' : 's'
                    })`}
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {unreadAlertsCount > 0 && (
                <button
                  type="button"
                  onClick={markAllNotificationsRead}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Marcar todas como leídas</span>
                </button>
              )}
              {urgentAlerts.length > 1 && (
                <button
                  type="button"
                  disabled={isDismissingAllAlerts}
                  onClick={async () => {
                    setIsDismissingAllAlerts(true);
                    try {
                      await dismissAllUrgentAlerts();
                    } finally {
                      setIsDismissingAllAlerts(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer disabled:opacity-50"
                >
                  <BellOff className="w-3.5 h-3.5" />
                  <span>Omitir todas</span>
                </button>
              )}
              {dismissedAlerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDismissedAlerts((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {showDismissedAlerts
                      ? 'Ocultar omitidas'
                      : `Ver omitidas (${dismissedAlerts.length})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {urgentAlerts.length > 0 && (
            <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
              {urgentAlerts.map((ms) => {
                const timing = getMilestoneTiming(ms);
                const subj = subjects.find((s) => s.id === ms.subjectId);
                const isBusy = busyAlertId === ms.id || isDismissingAllAlerts;
                return (
                  <div
                    key={ms.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className={`font-semibold ${
                            timing.urgency === 'overdue'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-orange-600 dark:text-orange-400'
                          }`}
                        >
                          {timing.label}
                        </span>
                        <span className="text-zinc-400 dark:text-zinc-600">·</span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatLongDate(ms.dueDate)}
                          {ms.dueTime ? ` · ${ms.dueTime}` : ''}
                        </span>
                        <span className="text-zinc-400 dark:text-zinc-600">·</span>
                        <span className="text-zinc-500 dark:text-zinc-400">
                          {getScheduleSourceLabel(ms.source || 'manual', ms.sourceDocId)}
                        </span>
                        {subj && (
                          <>
                            <span className="text-zinc-400 dark:text-zinc-600">·</span>
                            <span className="text-zinc-600 dark:text-zinc-300 font-medium">
                              {subj.code}
                            </span>
                          </>
                        )}
                        {!ms.notificationRead && (
                          <>
                            <span className="text-zinc-400 dark:text-zinc-600">·</span>
                            <span className="text-orange-600 dark:text-orange-400 font-semibold">
                              Nueva alerta
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-zinc-950 dark:text-white mt-0.5">
                        {ms.title}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {!ms.notificationRead && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => markMilestoneNotificationRead(ms)}
                          className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          Marcar leída
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyAlertId(ms.id);
                          try {
                            await toggleMilestoneCompleted(ms);
                          } finally {
                            setBusyAlertId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Ya entregado</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyAlertId(ms.id);
                          try {
                            await dismissMilestoneAlert(ms);
                          } finally {
                            setBusyAlertId(null);
                          }
                        }}
                        title="Omitir esta alerta sin borrar la fecha del calendario"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2E2E38] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1E1E26] hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <BellOff className="w-3.5 h-3.5" />
                        <span>Omitir</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {showDismissedAlerts && dismissedAlerts.length > 0 && (
            <div className="border-t border-zinc-200 dark:border-[#27272F] bg-zinc-50/70 dark:bg-[#101014] divide-y divide-zinc-200 dark:divide-[#27272F]">
              <div className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Alertas omitidas ({dismissedAlerts.length})
              </div>
              {dismissedAlerts.map((ms) => {
                const timing = getMilestoneTiming(ms);
                const subj = subjects.find((s) => s.id === ms.subjectId);
                const isBusy = busyAlertId === ms.id;
                return (
                  <div
                    key={ms.id}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>{timing.label}</span>
                        <span>·</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatLongDate(ms.dueDate)}
                          {ms.dueTime ? ` · ${ms.dueTime}` : ''}
                        </span>
                        {subj && (
                          <>
                            <span>·</span>
                            <span>{subj.code}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300 mt-0.5">
                        {ms.title}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyAlertId(ms.id);
                          try {
                            await toggleMilestoneCompleted(ms);
                          } finally {
                            setBusyAlertId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Ya entregado</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={async () => {
                          setBusyAlertId(ms.id);
                          try {
                            await restoreMilestoneAlert(ms);
                          } finally {
                            setBusyAlertId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2E2E38] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/50 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restaurar alerta</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Event Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              {editing ? 'Editar evento del calendario' : 'Nuevo evento o fecha en el calendario'}
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="text-xs font-semibold text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <label className="block sm:col-span-2">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Título del evento / actividad *
              </span>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.milestone.title}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Entrega final de secuencia didáctica"
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Fecha inicio *
              </span>
              <input
                type="date"
                required
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500 tabular-nums"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Fecha fin (opcional)
              </span>
              <input
                type="date"
                value={endDate}
                min={dueDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500 tabular-nums"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Hora (opcional)
              </span>
              <input
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500 tabular-nums"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Origen en el calendario
              </span>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as MilestoneSource)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                <option value="manual">Manual</option>
                <option value="general_schedule">Cronograma por semestre</option>
                <option value="subject_roadmap">Hoja de ruta de materia</option>
              </select>
            </label>

            {source === 'general_schedule' && (
              <label className="block">
                <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                  Semestre del cronograma
                </span>
                <select
                  value={scheduleDocKeyForEvent}
                  onChange={(e) =>
                    setScheduleDocKeyForEvent(e.target.value as ScheduleSemesterKey)
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                >
                  {SCHEDULE_SEMESTERS.map((sem) => (
                    <option key={sem.key} value={sem.key}>
                      {sem.label}
                    </option>
                  ))}
                  <option value="general">Cronograma general</option>
                </select>
              </label>
            )}

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Tipo de evento
              </span>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as MilestoneEventType)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                {(Object.keys(EVENT_TYPE_LABELS) as MilestoneEventType[]).map((k) => (
                  <option key={k} value={k}>
                    {EVENT_TYPE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Materia
              </span>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                <option value="">General (todo el trayecto)</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Trabajo asociado
              </span>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                <option value="">Ninguno</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Categoría
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as PortfolioCategory)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                {PORTFOLIO_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                Prioridad
              </span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as MilestonePriority)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
              >
                <option value="alta">Alta</option>
                <option value="media">Media</option>
                <option value="baja">Baja</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
              Notas o detalle de la fecha
            </span>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.milestone.notes}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Unidad, modalidad, aula o requisitos de entrega..."
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
            />
          </label>

          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-orange-600 w-4 h-4"
              />
              <span>Visible en el calendario público de la página de Inicio</span>
            </label>

            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Guardando...' : editing ? 'Actualizar evento' : 'Guardar evento'}
            </button>
          </div>
        </form>
      )}

      {/* Combined Filters Bar: Origin + Subject + Status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-200/70 dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl">
            {(
              [
                { id: 'todos', label: `Todos (${sourceCounts.todos})` },
                {
                  id: 'general_schedule',
                  label: `Cronogramas (${sourceCounts.general_schedule})`,
                },
                {
                  id: 'subject_roadmap',
                  label: `Hojas de ruta (${sourceCounts.subject_roadmap})`,
                },
                { id: 'manual', label: `Manuales (${sourceCounts.manual})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSourceFilter(tab.id);
                  if (tab.id !== 'general_schedule' && tab.id !== 'todos') {
                    setSemesterListFilter('todos');
                  }
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                  sourceFilter === tab.id
                    ? 'bg-orange-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sourceCounts.general_schedule > 0 &&
            (sourceFilter === 'todos' || sourceFilter === 'general_schedule') && (
              <select
                value={semesterListFilter}
                onChange={(e) =>
                  setSemesterListFilter(e.target.value as 'todos' | ScheduleSemesterKey)
                }
                aria-label="Filtrar eventos por semestre del cronograma"
                className="px-3 py-2 text-xs font-medium bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl text-zinc-800 dark:text-zinc-200 focus:border-orange-500"
              >
                <option value="todos">Todos los semestres</option>
                {semesterTabs.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label} ({eventCountBySemesterKey[t.key] || 0})
                  </option>
                ))}
              </select>
            )}

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filtrar eventos por materia"
            className="px-3 py-2 text-xs font-medium bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl text-zinc-800 dark:text-zinc-200 focus:border-orange-500"
          >
            <option value="todas">Todas las materias</option>
            <option value="general">Generales (sin materia)</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-zinc-200/70 dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'pendientes', label: 'Pendientes' },
              { id: 'completados', label: 'Completados' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unified Events List */}
      <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
        {filteredList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <CalendarDays className="w-7 h-7 text-zinc-400 mx-auto" />
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              Sin eventos en esta vista
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
              Sube el cronograma general arriba, carga la hoja de ruta dentro de alguna materia o agrega una fecha manualmente.
            </p>
          </div>
        ) : (
          filteredList.map((ms) => {
            const timing = getMilestoneTiming(ms);
            const subj = subjects.find((s) => s.id === ms.subjectId);
            const itemSource: MilestoneSource = ms.source || 'manual';

            return (
              <div
                key={ms.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleMilestoneCompleted(ms)}
                    aria-label={ms.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                    className={`mt-0.5 shrink-0 cursor-pointer transition-colors ${
                      ms.completed
                        ? 'text-emerald-500'
                        : timing.urgency === 'overdue'
                        ? 'text-red-500'
                        : 'text-zinc-400 hover:text-orange-500'
                    }`}
                  >
                    {ms.completed ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <Clock className="w-5 h-5" />
                    )}
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          itemSource === 'general_schedule'
                            ? 'text-orange-600 dark:text-orange-400'
                            : itemSource === 'subject_roadmap'
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {itemSource === 'subject_roadmap' && <Route className="w-3 h-3" />}
                        {getScheduleSourceLabel(itemSource, ms.sourceDocId)}
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span
                        className={`font-semibold ${
                          ms.completed
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : timing.urgency === 'overdue'
                            ? 'text-red-600 dark:text-red-400'
                            : timing.urgency === 'urgent' || timing.urgency === 'soon'
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {timing.label}
                      </span>
                      {ms.eventType && (
                        <>
                          <span className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="text-zinc-600 dark:text-zinc-300">
                            {EVENT_TYPE_LABELS[ms.eventType]}
                          </span>
                        </>
                      )}
                      {subj && (
                        <>
                          <span className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="font-medium text-zinc-700 dark:text-zinc-200">
                            {subj.code} · {subj.name}
                          </span>
                        </>
                      )}
                      <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span
                        className={
                          ms.published
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }
                      >
                        {ms.published ? 'Público' : 'Privado'}
                      </span>
                      {!ms.completed && ms.alertDismissed && (
                        <>
                          <span className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                            <BellOff className="w-3 h-3" />
                            <span>Alerta omitida</span>
                          </span>
                        </>
                      )}
                    </div>

                    <p
                      className={`font-display text-base font-bold mt-1 ${
                        ms.completed
                          ? 'line-through text-zinc-500 dark:text-zinc-500'
                          : 'text-zinc-950 dark:text-white'
                      }`}
                    >
                      {ms.title}
                    </p>
                    <p className="font-mono text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                      {formatLongDate(ms.dueDate)}
                      {ms.endDate && ms.endDate !== ms.dueDate
                        ? ` → ${formatLongDate(ms.endDate)}`
                        : ''}
                      {ms.dueTime ? ` · ${ms.dueTime}` : ''}
                    </p>
                    {ms.notes && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5 leading-relaxed">
                        {ms.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0 pl-8 sm:pl-0">
                  {!ms.completed && ms.alertDismissed && (
                    <button
                      type="button"
                      onClick={() => restoreMilestoneAlert(ms)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restaurar alerta</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(ms)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleMilestonePublished(ms)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    {ms.published ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Privado</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Público</span>
                      </>
                    )}
                  </button>

                  {confirmDeleteId === ms.id ? (
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteMilestone(ms.id);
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
                      onClick={() => setConfirmDeleteId(ms.id)}
                      aria-label="Eliminar evento"
                      className="p-1 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
