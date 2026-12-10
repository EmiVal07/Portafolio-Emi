import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Pencil,
  Plus,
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
  Subject,
} from '../../types/portfolio';
import { formatBytes, validateAttachmentFile } from '../../lib/fileUtils';
import { analyzeSubjectRoadmapDocument } from '../../lib/projectAiClient';
import { formatLongDate, todayIso } from '../../lib/dateUtils';

interface SubjectRoadmapEditorPanelProps {
  subject: Subject;
  onClose: () => void;
  onOpenCalendarSection: () => void;
}

const EVENT_TYPE_LABELS: Record<MilestoneEventType, string> = {
  clase: 'Clase / encuentro',
  entrega: 'Entrega',
  evaluacion: 'Evaluación / parcial',
  encuentro: 'Taller / encuentro',
  feriado: 'Feriado / receso',
  hito: 'Hito académico',
};

export const SubjectRoadmapEditorPanel: React.FC<SubjectRoadmapEditorPanelProps> = ({
  subject,
  onClose,
  onOpenCalendarSection,
}) => {
  const {
    site,
    milestones,
    getSubjectRoadmap,
    saveSubjectRoadmap,
    deleteSubjectRoadmap,
    downloadSubjectRoadmapFile,
    saveMilestone,
    toggleMilestoneCompleted,
    toggleMilestonePublished,
    deleteMilestone,
    saveSiteConfig,
    pushToast,
  } = usePortfolio();

  const existing = getSubjectRoadmap(subject.id);

  const [title, setTitle] = useState(existing?.title || `Hoja de ruta · ${subject.name}`);
  const [summary, setSummary] = useState(existing?.summary || '');
  const [objectives, setObjectives] = useState(existing?.objectives || '');
  const [structuredContent, setStructuredContent] = useState(existing?.structuredContent || '');
  const [evaluationCriteria, setEvaluationCriteria] = useState(existing?.evaluationCriteria || '');
  const [scheduleNotes, setScheduleNotes] = useState(existing?.scheduleNotes || '');
  const [published, setPublished] = useState(existing?.published ?? true);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDeleteRoadmap, setConfirmDeleteRoadmap] = useState(false);

  // Quick event editor for this subject's synced dates
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEvent, setEditingEvent] = useState<AcademicMilestone | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evDate, setEvDate] = useState(todayIso());
  const [evEndDate, setEvEndDate] = useState('');
  const [evTime, setEvTime] = useState('');
  const [evType, setEvType] = useState<MilestoneEventType>('entrega');
  const [evPriority, setEvPriority] = useState<MilestonePriority>('alta');
  const [evNotes, setEvNotes] = useState('');
  const [evPublished, setEvPublished] = useState(true);
  const [isSavingEvent, setIsSavingEvent] = useState(false);
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (existing) {
      setTitle(existing.title);
      setSummary(existing.summary);
      setObjectives(existing.objectives);
      setStructuredContent(existing.structuredContent);
      setEvaluationCriteria(existing.evaluationCriteria);
      setScheduleNotes(existing.scheduleNotes);
      setPublished(existing.published);
    } else {
      setTitle(`Hoja de ruta · ${subject.name}`);
      setSummary('');
      setObjectives('');
      setStructuredContent('');
      setEvaluationCriteria('');
      setScheduleNotes('');
      setPublished(true);
    }
    setConfirmDeleteRoadmap(false);
  }, [existing, subject.id, subject.name]);

  const syncedEvents = useMemo(
    () =>
      milestones
        .filter((m) => m.subjectId === subject.id && m.source === 'subject_roadmap')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '').localeCompare(b.dueTime || '')),
    [milestones, subject.id]
  );

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateAttachmentFile(file);
    if (!validation.valid || !validation.kind) {
      pushToast({
        title: 'Archivo no admitido',
        description: validation.error || 'Sube un documento PDF (.pdf) o Word (.doc, .docx).',
        tone: 'error',
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsAnalyzing(true);
    try {
      const analysis = await analyzeSubjectRoadmapDocument({
        file,
        subjectName: subject.name,
        subjectCode: subject.code,
        subjectTerm: subject.term,
      });

      const nextPublished = existing ? existing.published : true;
      await saveSubjectRoadmap(
        subject.id,
        {
          title: analysis.title || `Hoja de ruta · ${subject.name}`,
          summary: analysis.summary || '',
          objectives: analysis.objectives || '',
          structuredContent: analysis.structuredContent || '',
          evaluationCriteria: analysis.evaluationCriteria || '',
          scheduleNotes: analysis.scheduleNotes || '',
          fileName: file.name,
          fileKind: validation.kind,
          mimeType:
            file.type ||
            (validation.kind === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
          sizeBytes: file.size,
          chunkCount: existing?.chunkCount || 0,
          published: nextPublished,
        },
        {
          file,
          syncedEvents: analysis.events,
          replaceSyncedEvents: true,
        }
      );

      if (!site.showMilestones && analysis.events.length > 0) {
        await saveSiteConfig({ ...site, showMilestones: true }, true);
      }
    } catch (error) {
      pushToast({
        title: 'No se pudo procesar la hoja de ruta',
        description:
          error instanceof Error
            ? error.message
            : 'Verifica el archivo PDF o Word e intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveEdits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      pushToast({
        title: 'Título requerido',
        description: 'Ingresa un título para la hoja de ruta.',
        tone: 'warning',
      });
      return;
    }

    setIsSaving(true);
    try {
      await saveSubjectRoadmap(
        subject.id,
        {
          title: title.trim(),
          summary: summary.trim(),
          objectives: objectives.trim(),
          structuredContent: structuredContent.trim(),
          evaluationCriteria: evaluationCriteria.trim(),
          scheduleNotes: scheduleNotes.trim(),
          fileName: existing?.fileName || '',
          fileKind: existing?.fileKind || 'pdf',
          mimeType: existing?.mimeType || 'application/pdf',
          sizeBytes: existing?.sizeBytes || 0,
          chunkCount: existing?.chunkCount || 0,
          published,
        },
        { replaceSyncedEvents: false }
      );
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar la hoja de ruta',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRoadmap = async () => {
    setIsDeleting(true);
    try {
      await deleteSubjectRoadmap(subject.id);
      setConfirmDeleteRoadmap(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const resetEventForm = () => {
    setEditingEvent(null);
    setEvTitle('');
    setEvDate(todayIso());
    setEvEndDate('');
    setEvTime('');
    setEvType('entrega');
    setEvPriority('alta');
    setEvNotes('');
    setEvPublished(published);
    setShowEventForm(false);
  };

  const openEditEvent = (ev: AcademicMilestone) => {
    setEditingEvent(ev);
    setEvTitle(ev.title);
    setEvDate(ev.dueDate || todayIso());
    setEvEndDate(ev.endDate || '');
    setEvTime(ev.dueTime || '');
    setEvType(ev.eventType || 'hito');
    setEvPriority(ev.priority);
    setEvNotes(ev.notes || '');
    setEvPublished(ev.published);
    setShowEventForm(true);
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim() || !evDate) return;
    setIsSavingEvent(true);
    try {
      await saveMilestone(
        {
          subjectId: subject.id,
          projectId: editingEvent?.projectId || '',
          title: evTitle.trim(),
          dueDate: evDate,
          endDate: evEndDate && evEndDate >= evDate ? evEndDate : '',
          dueTime: evTime,
          category: evType === 'entrega' ? 'Trabajos prácticos' : 'Otros',
          notes: evNotes.trim(),
          priority: evPriority,
          completed: editingEvent ? editingEvent.completed : false,
          notificationRead: editingEvent ? editingEvent.notificationRead : false,
          alertDismissed: editingEvent ? Boolean(editingEvent.alertDismissed) : false,
          published: evPublished,
          source: 'subject_roadmap',
          sourceDocId: subject.id,
          eventType: evType,
        },
        editingEvent?.id
      );
      resetEventForm();
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar la fecha',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSavingEvent(false);
    }
  };

  return (
    <section className="bg-white dark:bg-[#141418] border border-orange-500/40 rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 bg-zinc-50 dark:bg-[#1B1B21] border-b border-zinc-200 dark:border-[#27272F] flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
            <Route className="w-3.5 h-3.5" />
            <span>HOJA DE RUTA OPCIONAL · {subject.code}</span>
          </p>
          <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white mt-0.5">
            {subject.name}
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 max-w-2xl leading-relaxed">
            Sube el documento PDF o Word de la hoja de ruta. El sistema lo lee completo, lo plasma en una pestaña dedicada de esta materia y sincroniza sus fechas con el calendario de Inicio, sin modificar tus trabajos prácticos.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel de hoja de ruta"
          className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-6 space-y-6">
        {/* Upload / Replace PDF or Word Dropzone */}
        <div className="rounded-xl border border-dashed border-zinc-300 dark:border-[#32323D] bg-zinc-50/70 dark:bg-[#18181E] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 rounded-lg bg-orange-500/10 text-orange-600 dark:text-orange-400 shrink-0">
              {isAnalyzing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                {isAnalyzing
                  ? 'Leyendo hoja de ruta completa y sincronizando calendario...'
                  : existing?.fileName
                  ? `Archivo cargado: ${existing.fileName}`
                  : 'Cargar Hoja de Ruta en PDF o Word'}
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                {isAnalyzing
                  ? 'Gemini está extrayendo ejes, criterios, notas y todas las fechas del documento.'
                  : existing?.fileName
                  ? `${existing.fileKind === 'pdf' ? 'Documento PDF' : 'Documento Word'} · ${formatBytes(existing.sizeBytes)} · ${syncedEvents.length} fecha(s) sincronizada(s) con el calendario.`
                  : 'Formatos admitidos: .pdf, .docx y .doc (hasta 12 MB). Se aplica y sincroniza automáticamente, y luego puedes editar cada campo.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileUpload}
              className="hidden"
            />

            {existing && existing.chunkCount > 0 && (
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => downloadSubjectRoadmapFile(existing)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500/60 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar archivo</span>
              </button>
            )}

            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60 min-h-[36px]"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Procesando...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{existing ? 'Reemplazar PDF / Word' : 'Subir y leer PDF / Word'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Editable Roadmap Content */}
        {(existing || structuredContent || summary) && (
          <form onSubmit={handleSaveEdits} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-orange-500" />
                <span>Contenido plasmado en la materia (editable)</span>
              </h3>

              {existing && (
                <div>
                  {confirmDeleteRoadmap ? (
                    <div className="inline-flex items-center gap-2 text-xs">
                      <span className="text-red-600 dark:text-red-400 font-medium">
                        ¿Quitar hoja de ruta y sus fechas?
                      </span>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={handleDeleteRoadmap}
                        className="px-2.5 py-1 font-semibold text-white bg-red-600 hover:bg-red-500 rounded cursor-pointer disabled:opacity-50"
                      >
                        {isDeleting ? 'Quitando...' : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoadmap(false)}
                        className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRoadmap(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar hoja de ruta</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Título de la hoja de ruta *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={FIELD_LIMITS.roadmap.title}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Resumen general de la cursada
              </label>
              <textarea
                rows={3}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                maxLength={FIELD_LIMITS.roadmap.summary}
                placeholder="Síntesis clara de la hoja de ruta y recorrido de la materia..."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Propósitos y objetivos
                </label>
                <textarea
                  rows={4}
                  value={objectives}
                  onChange={(e) => setObjectives(e.target.value)}
                  maxLength={FIELD_LIMITS.roadmap.objectives}
                  placeholder="Objetivos formativos y aprendizajes esperados..."
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Criterios de evaluación y acreditación
                </label>
                <textarea
                  rows={4}
                  value={evaluationCriteria}
                  onChange={(e) => setEvaluationCriteria(e.target.value)}
                  maxLength={FIELD_LIMITS.roadmap.evaluationCriteria}
                  placeholder="Asistencia, instancias evaluativas, modalidad de aprobación..."
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Desarrollo completo de la hoja de ruta (unidades, ejes, actividades y bibliografía)
              </label>
              <textarea
                rows={8}
                value={structuredContent}
                onChange={(e) => setStructuredContent(e.target.value)}
                maxLength={FIELD_LIMITS.roadmap.structuredContent}
                placeholder="Contenido completo extraído de la hoja de ruta..."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Notas de modalidad y horarios
              </label>
              <textarea
                rows={2}
                value={scheduleNotes}
                onChange={(e) => setScheduleNotes(e.target.value)}
                maxLength={FIELD_LIMITS.roadmap.scheduleNotes}
                placeholder="Días de cursado, modalidad presencial/virtual o aclaraciones de calendario..."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="accent-orange-600 w-4 h-4"
                />
                <span>Publicar esta hoja de ruta y sus fechas en el portafolio público</span>
              </label>

              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'Guardando...' : 'Guardar cambios de hoja de ruta'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Synchronized Calendar Dates for this Subject */}
        <div className="pt-5 border-t border-zinc-200 dark:border-[#27272F] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-orange-500" />
                <span>
                  Fechas sincronizadas con el calendario ({syncedEvents.length})
                </span>
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Se muestran automáticamente en el calendario y cronograma de Inicio diferenciadas como Hoja de ruta de esta materia.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenCalendarSection}
                className="px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
              >
                Ver calendario completo →
              </button>
              <button
                type="button"
                onClick={() => {
                  if (showEventForm && !editingEvent) {
                    resetEventForm();
                  } else {
                    setEditingEvent(null);
                    setEvTitle('');
                    setEvDate(todayIso());
                    setEvEndDate('');
                    setEvTime('');
                    setEvType('entrega');
                    setEvPriority('alta');
                    setEvNotes('');
                    setEvPublished(published);
                    setShowEventForm(true);
                  }
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 bg-orange-500/10 hover:bg-orange-500/20 rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar fecha</span>
              </button>
            </div>
          </div>

          {showEventForm && (
            <form
              onSubmit={handleSaveEvent}
              className="p-4 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-900 dark:text-white">
                  {editingEvent ? 'Editar fecha de la hoja de ruta' : 'Nueva fecha de la hoja de ruta'}
                </span>
                <button
                  type="button"
                  onClick={resetEventForm}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="block sm:col-span-2">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Actividad / evento *
                  </span>
                  <input
                    type="text"
                    required
                    value={evTitle}
                    onChange={(e) => setEvTitle(e.target.value)}
                    maxLength={FIELD_LIMITS.milestone.title}
                    placeholder="Ej. Entrega de trabajo práctico 1"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Fecha *
                  </span>
                  <input
                    type="date"
                    required
                    value={evDate}
                    onChange={(e) => setEvDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Fecha fin (opcional)
                  </span>
                  <input
                    type="date"
                    value={evEndDate}
                    min={evDate}
                    onChange={(e) => setEvEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Hora (opcional)
                  </span>
                  <input
                    type="time"
                    value={evTime}
                    onChange={(e) => setEvTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Tipo de evento
                  </span>
                  <select
                    value={evType}
                    onChange={(e) => setEvType(e.target.value as MilestoneEventType)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  >
                    {(Object.keys(EVENT_TYPE_LABELS) as MilestoneEventType[]).map((k) => (
                      <option key={k} value={k}>
                        {EVENT_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Prioridad
                  </span>
                  <select
                    value={evPriority}
                    onChange={(e) => setEvPriority(e.target.value as MilestonePriority)}
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  >
                    <option value="alta">Alta</option>
                    <option value="media">Media</option>
                    <option value="baja">Baja</option>
                  </select>
                </label>

                <label className="block sm:col-span-2 lg:col-span-4">
                  <span className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    Detalle / consigna breve
                  </span>
                  <input
                    type="text"
                    value={evNotes}
                    onChange={(e) => setEvNotes(e.target.value)}
                    maxLength={FIELD_LIMITS.milestone.notes}
                    placeholder="Unidad, modalidad o referencia..."
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={evPublished}
                    onChange={(e) => setEvPublished(e.target.checked)}
                    className="accent-orange-600"
                  />
                  <span>Visible en el calendario público</span>
                </label>
                <button
                  type="submit"
                  disabled={isSavingEvent}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isSavingEvent ? 'Guardando...' : editingEvent ? 'Actualizar fecha' : 'Guardar fecha'}
                </button>
              </div>
            </form>
          )}

          {syncedEvents.length === 0 ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
              {existing
                ? 'Esta hoja de ruta no tiene fechas sincronizadas todavía. Puedes agregar fechas manualmente arriba o volver a subir un documento con calendario.'
                : 'Cuando subas una hoja de ruta con fechas, aparecerán aquí automáticamente sincronizadas con el calendario de Inicio.'}
            </p>
          ) : (
            <div className="rounded-xl border border-zinc-200 dark:border-[#27272F] divide-y divide-zinc-200 dark:divide-[#27272F]">
              {syncedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleMilestoneCompleted(ev)}
                      aria-label={ev.completed ? 'Marcar como pendiente' : 'Marcar como completado'}
                      className={`mt-0.5 shrink-0 cursor-pointer ${
                        ev.completed ? 'text-emerald-500' : 'text-zinc-400 hover:text-orange-500'
                      }`}
                    >
                      {ev.completed ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold ${
                          ev.completed
                            ? 'line-through text-zinc-500'
                            : 'text-zinc-950 dark:text-white'
                        }`}
                      >
                        {ev.title}
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                        {formatLongDate(ev.dueDate)}
                        {ev.endDate && ev.endDate !== ev.dueDate
                          ? ` → ${formatLongDate(ev.endDate)}`
                          : ''}
                        {ev.dueTime ? ` · ${ev.dueTime}` : ''}
                        {' · '}
                        {EVENT_TYPE_LABELS[ev.eventType || 'hito']}
                        {' · '}
                        {ev.published ? 'Pública' : 'Privada'}
                      </p>
                      {ev.notes && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{ev.notes}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 pl-7 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => openEditEvent(ev)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleMilestonePublished(ev)}
                      className="text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      aria-label={ev.published ? 'Ocultar fecha' : 'Publicar fecha'}
                    >
                      {ev.published ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {confirmDeleteEventId === ev.id ? (
                      <span className="inline-flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteMilestone(ev.id);
                            setConfirmDeleteEventId(null);
                          }}
                          className="font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEventId(null)}
                          className="text-zinc-500 cursor-pointer"
                        >
                          No
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEventId(ev.id)}
                        aria-label="Eliminar fecha"
                        className="text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
