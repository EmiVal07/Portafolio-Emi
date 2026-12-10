import React, { useMemo, useRef, useState } from 'react';
import {
  CloudDownload,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import {
  AdminSection,
  FIELD_LIMITS,
  Subject,
  SubjectAccentTone,
} from '../../types/portfolio';
import { DEFAULT_IMAGES } from '../../data/samplePortfolio';
import { compressImageToDataUrl } from '../../lib/fileUtils';
import { buildUnifiedShowcaseReflections } from '../../lib/portfolioShowcase';
import { CompactSortMenu } from '../CompactSortMenu';
import { ResilientImage } from '../ResilientImage';
import { SubjectRoadmapEditorPanel } from './SubjectRoadmapEditorPanel';

interface AdminSubjectsManagerProps {
  onJumpToSectionWithSubject: (section: AdminSection, subjectId: string) => void;
}

const PRESET_COVERS = [
  { label: 'Institución pública', url: DEFAULT_IMAGES.educationState },
  { label: 'Estudio y pedagogía', url: DEFAULT_IMAGES.pedagogyStudy },
  { label: 'Psicología y libros', url: DEFAULT_IMAGES.psychologyStudy },
  { label: 'Patio comunitario', url: DEFAULT_IMAGES.sociocultural },
  { label: 'Aula secundaria', url: DEFAULT_IMAGES.secondaryClass },
  { label: 'Tecnología educativa', url: DEFAULT_IMAGES.digitalTeaching },
  { label: 'Nivel superior', url: DEFAULT_IMAGES.higherEd },
  { label: 'Taller y evaluación', url: DEFAULT_IMAGES.workshop },
  { label: 'Diseño y planificación', url: DEFAULT_IMAGES.studio },
];

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

type AdminSubjectSort = 'order' | 'name-asc' | 'projects-desc' | 'rating-desc';
type AdminSubjectVisibility = 'todas' | 'publicas' | 'ocultas';

const ADMIN_SUBJECT_SORT_OPTIONS = [
  { id: 'order', label: 'Orden curricular' },
  { id: 'name-asc', label: 'Nombre A–Z' },
  { id: 'projects-desc', label: 'Más trabajos' },
  { id: 'rating-desc', label: 'Mejor calificación' },
] as const;

export const AdminSubjectsManager: React.FC<AdminSubjectsManagerProps> = ({
  onJumpToSectionWithSubject,
}) => {
  const {
    subjects,
    subjectRoadmaps,
    projects,
    reflections,
    gallery,
    milestones,
    missingCurriculumCount,
    outdatedSubjectCoversCount,
    importCurriculumSubjects,
    syncSubjectCoverImages,
    saveSubject,
    toggleSubjectPublished,
    deleteSubject,
    getSubjectRatingSummary,
    pushToast,
  } = usePortfolio();

  const [searchQuery, setSearchQuery] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<'todos' | '1°' | '2°' | '3°'>('todos');
  const [fieldFilter, setFieldFilter] = useState<'todos' | SubjectAccentTone>('todos');
  const [visibilityFilter, setVisibilityFilter] = useState<AdminSubjectVisibility>('todas');
  const [onlyWithProjects, setOnlyWithProjects] = useState(false);
  const [onlyWithRoadmap, setOnlyWithRoadmap] = useState(false);
  const [sortBy, setSortBy] = useState<AdminSubjectSort>('order');
  const [isImportingCurriculum, setIsImportingCurriculum] = useState(false);
  const [isSyncingCovers, setIsSyncingCovers] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [roadmapSubjectId, setRoadmapSubjectId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [term, setTerm] = useState('Ciclo 2026');
  const [professor, setProfessor] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [pedagogicalFocus, setPedagogicalFocus] = useState('');
  const [accentTone, setAccentTone] = useState<SubjectAccentTone>('vibrant');
  const [coverImage, setCoverImage] = useState(DEFAULT_IMAGES.studio);
  const [order, setOrder] = useState(1);
  const [published, setPublished] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const coverInputRef = useRef<HTMLInputElement>(null);

  const activeRoadmapSubject = useMemo(
    () => (roadmapSubjectId ? subjects.find((s) => s.id === roadmapSubjectId) || null : null),
    [roadmapSubjectId, subjects]
  );

  const roadmapBySubject = useMemo(() => {
    const map = new Map<string, (typeof subjectRoadmaps)[number]>();
    for (const r of subjectRoadmaps) {
      map.set(r.subjectId, r);
    }
    return map;
  }, [subjectRoadmaps]);

  const roadmapEventsCountBySubject = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of milestones) {
      if (m.subjectId && m.source === 'subject_roadmap') {
        map.set(m.subjectId, (map.get(m.subjectId) || 0) + 1);
      }
    }
    return map;
  }, [milestones]);

  const resetForm = () => {
    setEditingId(null);
    setCode(`MAT-${String(subjects.length + 1).padStart(2, '0')}`);
    setName('');
    setTerm('Ciclo 2026');
    setProfessor('');
    setShortDescription('');
    setFullDescription('');
    setPedagogicalFocus('');
    setAccentTone('vibrant');
    setCoverImage(DEFAULT_IMAGES.studio);
    setOrder(subjects.length + 1);
    setPublished(true);
    setShowForm(false);
  };

  const openNew = () => {
    resetForm();
    setRoadmapSubjectId(null);
    setShowForm(true);
  };

  const openEdit = (subj: Subject) => {
    setRoadmapSubjectId(null);
    setEditingId(subj.id);
    setCode(subj.code);
    setName(subj.name);
    setTerm(subj.term);
    setProfessor(subj.professor);
    setShortDescription(subj.shortDescription);
    setFullDescription(subj.fullDescription);
    setPedagogicalFocus(subj.pedagogicalFocus);
    setAccentTone(subj.accentTone);
    setCoverImage(subj.coverImage || DEFAULT_IMAGES.studio);
    setOrder(subj.order);
    setPublished(subj.published);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openRoadmap = (subj: Subject) => {
    setShowForm(false);
    setRoadmapSubjectId(subj.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 960, 0.8);
      setCoverImage(dataUrl);
      pushToast({ title: 'Portada de materia lista', tone: 'success' });
    } catch (error) {
      pushToast({
        title: 'Error con la imagen',
        description: error instanceof Error ? error.message : 'Prueba otra foto.',
        tone: 'error',
      });
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      await saveSubject(
        {
          code: code.trim() || `MAT-${String(subjects.length + 1).padStart(2, '0')}`,
          name: name.trim(),
          term: term.trim(),
          professor: professor.trim(),
          shortDescription: shortDescription.trim(),
          fullDescription: fullDescription.trim(),
          pedagogicalFocus: pedagogicalFocus.trim(),
          accentTone,
          coverImage,
          order,
          published,
        },
        editingId || undefined
      );
      resetForm();
    } finally {
      setIsSaving(false);
    }
  };

  const semesterCounts = useMemo(
    () => ({
      todos: subjects.length,
      '1°': subjects.filter((s) => s.term.includes('1°')).length,
      '2°': subjects.filter((s) => s.term.includes('2°')).length,
      '3°': subjects.filter((s) => s.term.includes('3°')).length,
    }),
    [subjects]
  );

  const projectCountBySubject = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      if (p.subjectId) {
        map.set(p.subjectId, (map.get(p.subjectId) || 0) + 1);
      }
    }
    return map;
  }, [projects]);

  const reflectionCountBySubject = useMemo(() => {
    const unified = buildUnifiedShowcaseReflections(projects, reflections, subjects, undefined, {
      includeUnpublished: true,
    });
    const map = new Map<string, number>();
    for (const r of unified) {
      if (r.subjectId) {
        map.set(r.subjectId, (map.get(r.subjectId) || 0) + 1);
      }
    }
    return map;
  }, [projects, reflections, subjects]);

  const filteredSubjects = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = subjects.filter((s) => {
      if (semesterFilter !== 'todos' && !s.term.includes(semesterFilter)) return false;
      if (fieldFilter !== 'todos' && s.accentTone !== fieldFilter) return false;
      if (visibilityFilter === 'publicas' && !s.published) return false;
      if (visibilityFilter === 'ocultas' && s.published) return false;
      if (onlyWithProjects && (projectCountBySubject.get(s.id) || 0) === 0) return false;
      if (onlyWithRoadmap && !roadmapBySubject.has(s.id)) return false;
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
        case 'projects-desc': {
          const pa = projectCountBySubject.get(a.id) || 0;
          const pb = projectCountBySubject.get(b.id) || 0;
          if (pb !== pa) return pb - pa;
          return a.order - b.order;
        }
        case 'rating-desc': {
          const ra = getSubjectRatingSummary(a.id);
          const rb = getSubjectRatingSummary(b.id);
          if (rb.average !== ra.average) return rb.average - ra.average;
          if (rb.count !== ra.count) return rb.count - ra.count;
          return a.order - b.order;
        }
        case 'order':
        default:
          return a.order - b.order || a.code.localeCompare(b.code, 'es', { numeric: true });
      }
    });
    return sorted;
  }, [
    subjects,
    searchQuery,
    semesterFilter,
    fieldFilter,
    visibilityFilter,
    onlyWithProjects,
    onlyWithRoadmap,
    sortBy,
    projectCountBySubject,
    roadmapBySubject,
    getSubjectRatingSummary,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    semesterFilter !== 'todos' ||
    fieldFilter !== 'todos' ||
    visibilityFilter !== 'todas' ||
    onlyWithProjects ||
    onlyWithRoadmap ||
    sortBy !== 'order';

  const resetFilters = () => {
    setSearchQuery('');
    setSemesterFilter('todos');
    setFieldFilter('todos');
    setVisibilityFilter('todas');
    setOnlyWithProjects(false);
    setOnlyWithRoadmap(false);
    setSortBy('order');
  };

  const handleImportCurriculum = async () => {
    setIsImportingCurriculum(true);
    try {
      await importCurriculumSubjects();
    } finally {
      setIsImportingCurriculum(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Estructura Académica
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Materias del curso
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Crea y organiza tus materias. Desde cada materia puedes administrar su descripción, hoja de ruta opcional (PDF/Word), actividades, reflexiones e imágenes.
          </p>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva materia</span>
        </button>
      </div>

      {/* Optional Hoja de Ruta Editor Panel */}
      {activeRoadmapSubject && (
        <SubjectRoadmapEditorPanel
          subject={activeRoadmapSubject}
          onClose={() => setRoadmapSubjectId(null)}
          onOpenCalendarSection={() => onJumpToSectionWithSubject('hitos', activeRoadmapSubject.id)}
        />
      )}

      {/* Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
              {editingId ? 'Editar materia' : 'Crear nueva materia'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
              aria-label="Cerrar formulario"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Código
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={FIELD_LIMITS.subject.code}
                placeholder="MAT-01"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div className="sm:col-span-9">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Nombre de la materia *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={FIELD_LIMITS.subject.name}
                placeholder="Ej. Didáctica General y Diseño Curricular"
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Período / Cuatrimestre
              </label>
              <input
                type="text"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                maxLength={FIELD_LIMITS.subject.term}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Docente / Cátedra
              </label>
              <input
                type="text"
                value={professor}
                onChange={(e) => setProfessor(e.target.value)}
                maxLength={FIELD_LIMITS.subject.professor}
                placeholder="Ej. Prof. titular de la cátedra"
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Tono naranja
              </label>
              <select
                value={accentTone}
                onChange={(e) => setAccentTone(e.target.value as SubjectAccentTone)}
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              >
                <option value="vibrant">Naranja vibrante</option>
                <option value="amber">Ámbar cálido</option>
                <option value="burnt">Naranja quemado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Resumen breve (visible en la tarjeta de portada)
            </label>
            <textarea
              rows={2}
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              maxLength={FIELD_LIMITS.subject.shortDescription}
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Descripción completa de la materia
            </label>
            <textarea
              rows={4}
              value={fullDescription}
              onChange={(e) => setFullDescription(e.target.value)}
              maxLength={FIELD_LIMITS.subject.fullDescription}
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Enfoque pedagógico y ejes temáticos
            </label>
            <input
              type="text"
              value={pedagogicalFocus}
              onChange={(e) => setPedagogicalFocus(e.target.value)}
              maxLength={FIELD_LIMITS.subject.pedagogicalFocus}
              placeholder="Ej. Planificación inversa · Atención a la diversidad · Evaluación formativa"
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
            />
          </div>

          {/* Cover Image */}
          <div className="pt-2 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Imagen de portada de la materia
              </span>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                onChange={handleCoverUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Subir imagen propia</span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESET_COVERS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCoverImage(preset.url)}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer transition-colors ${
                    coverImage === preset.url
                      ? 'bg-orange-600 text-white border-orange-600'
                      : 'bg-zinc-50 dark:bg-[#1B1B21] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-[#2A2A33]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-orange-600"
              />
              <span>Publicar inmediatamente en el portafolio público</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 text-sm text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Crear materia'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* One-Click Import Banner if Official Curriculum Subjects Are Missing from Cloud */}
      {missingCurriculumCount > 0 && (
        <div className="bg-white dark:bg-[#141418] border border-orange-500/50 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              Malla Curricular Detectada · 18 Espacios Curriculares (770 hs)
            </p>
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-0.5">
              Cargar las {missingCurriculumCount} materia(s) faltantes en tu nube
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Importa automáticamente las materias de 1°, 2° y 3° semestre sin borrar ni sobrescribir las que ya editaste.
            </p>
          </div>
          <button
            type="button"
            disabled={isImportingCurriculum}
            onClick={handleImportCurriculum}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <CloudDownload className="w-4 h-4" />
            <span>
              {isImportingCurriculum
                ? 'Cargando materias...'
                : `Cargar ${missingCurriculumCount} materias oficiales`}
            </span>
          </button>
        </div>
      )}

      {/* One-Click Realistic Cover Sync Banner for Existing Cloud Subjects */}
      {outdatedSubjectCoversCount > 0 && (
        <div className="bg-white dark:bg-[#141418] border border-amber-500/40 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              Nuevas Portadas Fotográficas Realistas
            </p>
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-0.5">
              Aplicar imágenes afines a {outdatedSubjectCoversCount} materia(s) en la nube
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Actualiza las portadas predeterminadas con fotografías realistas propias de cada asignatura sin tocar las fotos que subiste manualmente.
            </p>
          </div>
          <button
            type="button"
            disabled={isSyncingCovers}
            onClick={async () => {
              setIsSyncingCovers(true);
              try {
                await syncSubjectCoverImages();
              } finally {
                setIsSyncingCovers(false);
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4" />
            <span>
              {isSyncingCovers ? 'Actualizando...' : 'Aplicar portadas realistas'}
            </span>
          </button>
        </div>
      )}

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
              aria-label="Buscar materias en administración"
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
            options={ADMIN_SUBJECT_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar materias"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">
                {filteredSubjects.length}
              </strong>{' '}
              de {subjects.length}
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
                { id: 'todos', label: 'Todas' },
                { id: '1°', label: '1°' },
                { id: '2°', label: '2°' },
                { id: '3°', label: '3°' },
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
            aria-label="Filtrar por campo de formación"
            className="flex flex-wrap items-center gap-1"
          >
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 mr-1 whitespace-nowrap">
              Campo:
            </span>
            {(
              [
                { tone: 'amber', label: 'General', dot: 'bg-amber-400' },
                { tone: 'vibrant', label: 'Específica', dot: 'bg-orange-500' },
                { tone: 'burnt', label: 'Práctica', dot: 'bg-orange-700' },
              ] as const
            ).map((f) => {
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
                  <span className={`w-1.5 h-1.5 rounded-xs ${f.dot}`} />
                  <span>{f.label}</span>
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
            aria-label="Filtrar por estado"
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
                  onClick={() =>
                    setVisibilityFilter(active ? 'todas' : vis.id)
                  }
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
            <button
              type="button"
              aria-pressed={onlyWithRoadmap}
              onClick={() => setOnlyWithRoadmap((prev) => !prev)}
              className={`px-2 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                onlyWithRoadmap
                  ? 'bg-orange-500/15 text-orange-700 dark:text-orange-400 font-semibold'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/60 dark:hover:bg-[#1B1B22]'
              }`}
            >
              Con hoja de ruta ({subjectRoadmaps.length})
            </button>
          </div>
        </div>
      </section>

      {/* Subjects Management List */}
      {filteredSubjects.length === 0 ? (
        <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-zinc-950 dark:text-white">
            No se encontraron materias con esos criterios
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
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredSubjects.map((subj) => {
          const projCount = projectCountBySubject.get(subj.id) || 0;
          const refCount = reflectionCountBySubject.get(subj.id) || 0;
          const imgCount = gallery.filter((g) => g.subjectId === subj.id).length;
          const roadmap = roadmapBySubject.get(subj.id);
          const roadmapDatesCount = roadmapEventsCountBySubject.get(subj.id) || 0;

          return (
            <article
              key={subj.id}
              className={`bg-white dark:bg-[#141418] border rounded-2xl overflow-hidden flex flex-col ${
                roadmapSubjectId === subj.id
                  ? 'border-orange-500'
                  : 'border-zinc-200 dark:border-[#27272F]'
              }`}
            >
              <div className="grid grid-cols-12 gap-4 p-5 items-start">
                <div className="col-span-4 aspect-[4/3] rounded-xl overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                  <ResilientImage
                    src={subj.coverImage}
                    alt={subj.name}
                    fallbackTitle={subj.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="col-span-8 space-y-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-orange-600 dark:text-orange-400">
                      {subj.code} · {subj.published ? 'Pública' : 'Oculta'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleSubjectPublished(subj)}
                        aria-label={subj.published ? 'Ocultar materia' : 'Publicar materia'}
                        className="p-1.5 text-zinc-500 hover:text-orange-500 cursor-pointer"
                      >
                        {subj.published ? (
                          <Eye className="w-4 h-4" />
                        ) : (
                          <EyeOff className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(subj)}
                        aria-label="Editar materia"
                        className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(subj.id)}
                        aria-label="Eliminar materia"
                        className="p-1.5 text-zinc-500 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white leading-snug">
                    {subj.name}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                    {subj.shortDescription || subj.fullDescription}
                  </p>
                  {roadmap && (
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 tabular-nums pt-0.5">
                      Hoja de ruta cargada · {roadmapDatesCount} fecha(s) en calendario
                    </p>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-zinc-50 dark:bg-[#1B1B21] border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                <button
                  type="button"
                  onClick={() => openRoadmap(subj)}
                  className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                    roadmap
                      ? 'text-orange-600 dark:text-orange-400 hover:text-orange-500'
                      : 'text-zinc-700 dark:text-zinc-300 hover:text-orange-500'
                  }`}
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>{roadmap ? 'Hoja de ruta' : 'Cargar hoja de ruta'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToSectionWithSubject('trabajos', subj.id)}
                  className="font-medium text-zinc-700 dark:text-zinc-300 hover:text-orange-500 cursor-pointer tabular-nums"
                >
                  Actividades ({projCount})
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToSectionWithSubject('reflexiones', subj.id)}
                  className="font-medium text-zinc-700 dark:text-zinc-300 hover:text-orange-500 cursor-pointer tabular-nums"
                >
                  Reflexiones ({refCount})
                </button>
                <button
                  type="button"
                  onClick={() => onJumpToSectionWithSubject('galeria', subj.id)}
                  className="font-medium text-zinc-700 dark:text-zinc-300 hover:text-orange-500 cursor-pointer tabular-nums"
                >
                  Imágenes ({imgCount})
                </button>

                {confirmDeleteId === subj.id && (
                  <div className="w-full pt-2 flex items-center gap-3 border-t border-zinc-200 dark:border-[#27272F]">
                    <span className="text-orange-600 dark:text-orange-400 font-medium">
                      ¿Eliminar esta materia?
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSubject(subj.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded cursor-pointer"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="text-xs text-zinc-500 cursor-pointer"
                    >
                      Cancelar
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
  );
};
