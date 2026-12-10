import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Info,
  Loader2,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { ShareProjectLinksModal } from './ShareProjectLinksModal';
import { CompactSortMenu } from '../CompactSortMenu';
import { ResilientImage } from '../ResilientImage';
import {
  compareProjectsByOrder,
  FIELD_LIMITS,
  PedagogicalProject,
  PORTFOLIO_CATEGORIES,
  PortfolioCategory,
} from '../../types/portfolio';
import { DEFAULT_IMAGES } from '../../data/samplePortfolio';
import {
  compressImageToDataUrl,
  formatBytes,
  isUploadedImage,
  validateAttachmentFile,
} from '../../lib/fileUtils';
import { formatShortDate, todayIso } from '../../lib/dateUtils';
import {
  CATEGORY_EXPLANATIONS,
  detectLegacyIllustrationCover,
} from '../../lib/projectGuidance';
import { parseEmbeddableVideoUrl } from '../../lib/videoUtils';
import {
  analyzeUploadedProjectDocument,
  CloudflareDiagnostic,
  CloudflareTestResult,
  generateProjectArtworkWithAi,
  generateReflectionBriefNoteWithGemini,
  ImageGenerationStyle,
  ProjectImageAiError,
  testCloudflareImageApi,
} from '../../lib/projectAiClient';
import { loadAiPreferences } from '../../lib/aiPreferences';
import { CloudflareQuotaWidget } from './CloudflareQuotaWidget';

interface AdminProjectsManagerProps {
  initialSubjectFilter?: string;
}

const PRESET_COVERS = [
  { label: 'Sin portada', url: '' },
  { label: 'Docente y estudiantes', url: DEFAULT_IMAGES.teacherGuidance },
  { label: 'Equipo e investigación', url: DEFAULT_IMAGES.teamResearch },
  { label: 'Taller tecnológico', url: DEFAULT_IMAGES.techWorkshop },
  { label: 'Exposición en aula', url: DEFAULT_IMAGES.oralPresentation },
  { label: 'Planificación docente', url: DEFAULT_IMAGES.curriculumPlanning },
  { label: 'Aula secundaria', url: DEFAULT_IMAGES.secondaryClass },
  { label: 'Nivel superior', url: DEFAULT_IMAGES.higherEd },
  { label: 'Tecnología educativa', url: DEFAULT_IMAGES.digitalTeaching },
];

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

type AdminProjectSort =
  | 'custom'
  | 'code-asc'
  | 'date-desc'
  | 'date-asc'
  | 'rating-desc'
  | 'title-asc'
  | 'comments-desc';

type AdminProjectResourceFilter =
  | 'all'
  | 'pdf'
  | 'word'
  | 'video'
  | 'reflection'
  | 'images'
  | 'comments';

type AdminProjectVisibilityFilter = 'todos' | 'publicos' | 'ocultos';

const ADMIN_PROJECT_SORT_OPTIONS = [
  { id: 'custom', label: 'Orden personalizado' },
  { id: 'code-asc', label: 'Código (TP-01…)' },
  { id: 'date-desc', label: 'Más recientes' },
  { id: 'date-asc', label: 'Más antiguos' },
  { id: 'rating-desc', label: 'Mejor calificación' },
  { id: 'title-asc', label: 'Título A–Z' },
  { id: 'comments-desc', label: 'Más comentados' },
] as const;

export const AdminProjectsManager: React.FC<AdminProjectsManagerProps> = ({
  initialSubjectFilter = 'todas',
}) => {
  const {
    subjects,
    projects,
    attachments,
    reflections,
    gallery,
    saveProject,
    updateProjectCoverImage,
    toggleProjectPublished,
    reorderProjects,
    deleteProject,
    deleteAttachment,
    saveGalleryImage,
    deleteGalleryImage,
    getProjectRatingSummary,
    getProjectComments,
    pushToast,
  } = usePortfolio();

  const [subjectFilter, setSubjectFilter] = useState(initialSubjectFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PortfolioCategory | 'Todas'>('Todas');
  const [resourceFilter, setResourceFilter] = useState<AdminProjectResourceFilter>('all');
  const [visibilityFilter, setVisibilityFilter] =
    useState<AdminProjectVisibilityFilter>('todos');
  const [sortBy, setSortBy] = useState<AdminProjectSort>('custom');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const [dragOverProjectId, setDragOverProjectId] = useState<string | null>(null);

  const [subjectId, setSubjectId] = useState(
    initialSubjectFilter !== 'todas' ? initialSubjectFilter : subjects[0]?.id || ''
  );
  const [code, setCode] = useState('');
  const [orderInput, setOrderInput] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PortfolioCategory>('Trabajos prácticos');
  const [date, setDate] = useState(todayIso());
  const [tagsInput, setTagsInput] = useState('');
  const [summary, setSummary] = useState('');
  const [processDescription, setProcessDescription] = useState('');
  const [learningObtained, setLearningObtained] = useState('');
  const [learningImage, setLearningImage] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [showOptionalVideoInput, setShowOptionalVideoInput] = useState(false);
  const [competencies, setCompetencies] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [published, setPublished] = useState(true);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pendingProjectImages, setPendingProjectImages] = useState<
    { id: string; title: string; caption: string; imageDataUrl: string }[]
  >([]);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sharingProjectId, setSharingProjectId] = useState<string | null>(null);
  const [recentlySavedProjectId, setRecentlySavedProjectId] = useState<string | null>(null);

  // Interactive explanation toggles & AI workflow states
  const [showCategoryGuide, setShowCategoryGuide] = useState(false);
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [isGeneratingLearningImg, setIsGeneratingLearningImg] = useState(false);
  const [isGeneratingLearningNote, setIsGeneratingLearningNote] = useState(false);
  const [coverAiStyle, setCoverAiStyle] = useState<ImageGenerationStyle>(() =>
    loadAiPreferences().coverEngine === 'gemini-illustration' ? 'illustrative' : 'realistic'
  );
  const [learningAiStyle, setLearningAiStyle] = useState<ImageGenerationStyle>('realistic');
  const [lastVisualConcept, setLastVisualConcept] = useState('');
  const [illustrationProjectIds, setIllustrationProjectIds] = useState<string[]>([]);
  const [isBatchUpdatingCovers, setIsBatchUpdatingCovers] = useState(false);
  const [batchCoverProgress, setBatchCoverProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [regeneratingRowId, setRegeneratingRowId] = useState<string | null>(null);
  const [isTestingCloudflare, setIsTestingCloudflare] = useState(false);
  const [cloudflarePanel, setCloudflarePanel] = useState<{
    ok: boolean;
    model?: string;
    latencyMs?: number;
    previewDataUrl?: string;
    diagnostic?: CloudflareDiagnostic;
    fallbackAction?: {
      label: string;
      apply: () => Promise<void> | void;
    };
  } | null>(null);

  const docInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const learningImgInputRef = useRef<HTMLInputElement>(null);
  const projectImagesInputRef = useRef<HTMLInputElement>(null);
  const aiSessionRef = useRef(0);
  const learningNoteSessionRef = useRef(0);
  const coverImageRef = useRef(coverImage);
  const learningObtainedRef = useRef(learningObtained);

  useEffect(() => {
    coverImageRef.current = coverImage;
  }, [coverImage]);

  useEffect(() => {
    learningObtainedRef.current = learningObtained;
  }, [learningObtained]);

  useEffect(() => {
    setSubjectFilter(initialSubjectFilter);
    if (initialSubjectFilter !== 'todas') {
      setSubjectId(initialSubjectFilter);
    }
  }, [initialSubjectFilter]);

  // Detect any existing activities with legacy SVG illustrations or missing realistic covers
  useEffect(() => {
    let cancelled = false;
    const scanCovers = async () => {
      const flagged: string[] = [];
      for (const proj of projects) {
        const needsRealisticCover = await detectLegacyIllustrationCover(proj.coverImage);
        if (cancelled) return;
        if (needsRealisticCover) {
          flagged.push(proj.id);
        }
      }
      if (!cancelled) {
        setIllustrationProjectIds(flagged);
      }
    };
    void scanCovers();
    return () => {
      cancelled = true;
    };
  }, [projects]);

  const subjectScopedProjects = useMemo(
    () =>
      subjectFilter === 'todas'
        ? projects
        : projects.filter((p) => p.subjectId === subjectFilter),
    [projects, subjectFilter]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: subjectScopedProjects.length };
    for (const cat of PORTFOLIO_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const proj of subjectScopedProjects) {
      counts[proj.category] = (counts[proj.category] || 0) + 1;
    }
    return counts;
  }, [subjectScopedProjects]);

  const projectHasResource = (
    project: PedagogicalProject,
    res: Exclude<AdminProjectResourceFilter, 'all'>
  ): boolean => {
    const projFiles = attachments.filter((a) => a.projectId === project.id);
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
          reflections.some((r) => r.projectId === project.id)
        );
      case 'images':
        return (
          project.category === 'Imágenes' ||
          Boolean(project.learningImage?.trim()) ||
          gallery.some(
            (g) => g.projectId === project.id && Boolean(g.imageDataUrl?.trim())
          ) ||
          reflections.some(
            (r) => r.projectId === project.id && Boolean(r.imageDataUrl?.trim())
          )
        );
      case 'comments':
        return getProjectComments(project.id).length > 0;
    }
  };

  const resourceCounts = useMemo(() => {
    const keys: Exclude<AdminProjectResourceFilter, 'all'>[] = [
      'pdf',
      'word',
      'video',
      'reflection',
      'images',
      'comments',
    ];
    const counts: Record<Exclude<AdminProjectResourceFilter, 'all'>, number> = {
      pdf: 0,
      word: 0,
      video: 0,
      reflection: 0,
      images: 0,
      comments: 0,
    };
    for (const proj of subjectScopedProjects) {
      for (const k of keys) {
        if (projectHasResource(proj, k)) counts[k] += 1;
      }
    }
    return counts;
  }, [subjectScopedProjects, attachments, reflections, gallery, getProjectComments]);

  const filteredProjects = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery.trim());

    const matches = subjectScopedProjects.filter((project) => {
      if (categoryFilter !== 'Todas' && project.category !== categoryFilter) {
        return false;
      }
      if (visibilityFilter === 'publicos' && !project.published) return false;
      if (visibilityFilter === 'ocultos' && project.published) return false;

      const projFiles = attachments.filter((a) => a.projectId === project.id);

      if (resourceFilter !== 'all' && !projectHasResource(project, resourceFilter)) {
        return false;
      }

      if (normalizedQuery) {
        const subj = subjects.find((s) => s.id === project.subjectId);
        const haystack = normalizeSearchText(
          [
            project.code,
            project.title,
            project.summary,
            project.processDescription,
            project.competencies,
            project.category,
            project.date,
            subj?.name || '',
            subj?.code || '',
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
    subjectScopedProjects,
    searchQuery,
    categoryFilter,
    resourceFilter,
    visibilityFilter,
    sortBy,
    attachments,
    reflections,
    gallery,
    subjects,
    getProjectRatingSummary,
    getProjectComments,
  ]);

  const canReorderCurrentList =
    subjectFilter !== 'todas' &&
    sortBy === 'custom' &&
    searchQuery.trim().length === 0 &&
    categoryFilter === 'Todas' &&
    resourceFilter === 'all' &&
    visibilityFilter === 'todos' &&
    filteredProjects.length > 1;

  const commitProjectOrder = async (nextOrderedIds: string[]) => {
    if (isReordering) return;
    setIsReordering(true);
    try {
      await reorderProjects(nextOrderedIds);
    } finally {
      setIsReordering(false);
    }
  };

  const handleMoveProjectStep = async (projectId: string, direction: -1 | 1) => {
    if (!canReorderCurrentList || isReordering) return;
    const ids = filteredProjects.map((p) => p.id);
    const currentIndex = ids.indexOf(projectId);
    const targetIndex = currentIndex + direction;
    if (currentIndex < 0 || targetIndex < 0 || targetIndex >= ids.length) return;

    const nextIds = [...ids];
    const [moved] = nextIds.splice(currentIndex, 1);
    nextIds.splice(targetIndex, 0, moved);
    await commitProjectOrder(nextIds);
  };

  const handleDropProjectOnRow = async (targetProjectId: string) => {
    const sourceId = draggingProjectId;
    setDraggingProjectId(null);
    setDragOverProjectId(null);
    if (!sourceId || sourceId === targetProjectId || !canReorderCurrentList || isReordering) {
      return;
    }

    const ids = filteredProjects.map((p) => p.id);
    const fromIndex = ids.indexOf(sourceId);
    const toIndex = ids.indexOf(targetProjectId);
    if (fromIndex < 0 || toIndex < 0) return;

    const nextIds = [...ids];
    const [moved] = nextIds.splice(fromIndex, 1);
    nextIds.splice(toIndex, 0, moved);
    await commitProjectOrder(nextIds);
  };

  const hasActiveFilters =
    subjectFilter !== 'todas' ||
    searchQuery.trim().length > 0 ||
    categoryFilter !== 'Todas' ||
    resourceFilter !== 'all' ||
    visibilityFilter !== 'todos' ||
    sortBy !== 'custom';

  const resetFilters = () => {
    setSubjectFilter('todas');
    setSearchQuery('');
    setCategoryFilter('Todas');
    setResourceFilter('all');
    setVisibilityFilter('todos');
    setSortBy('custom');
  };

  const activeSubjectName = useMemo(
    () => subjects.find((s) => s.id === subjectId)?.name || '',
    [subjects, subjectId]
  );

  const computeNextCode = (targetSubjectId: string) => {
    const countInSubject = targetSubjectId
      ? projects.filter((p) => p.subjectId === targetSubjectId).length
      : projects.length;
    return `TP-${String(countInSubject + 1).padStart(2, '0')}`;
  };

  const resetForm = () => {
    aiSessionRef.current += 1;
    learningNoteSessionRef.current += 1;
    const defaultSubject = subjectFilter !== 'todas' ? subjectFilter : subjects[0]?.id || '';
    setEditingId(null);
    setSubjectId(defaultSubject);
    setCode(computeNextCode(defaultSubject));
    const defaultCount = projects.filter((p) => p.subjectId === defaultSubject).length;
    setOrderInput(String(defaultCount + 1));
    setTitle('');
    setCategory('Trabajos prácticos');
    setDate(todayIso());
    setTagsInput('');
    setSummary('');
    setProcessDescription('');
    setLearningObtained('');
    learningObtainedRef.current = '';
    setLearningImage('');
    setVideoUrl('');
    setShowOptionalVideoInput(false);
    setCompetencies('');
    setCoverImage('');
    coverImageRef.current = '';
    setPublished(true);
    setPendingFiles([]);
    setPendingProjectImages([]);
    setShowCategoryGuide(false);
    setIsAnalyzingDoc(false);
    setIsGeneratingCover(false);
    setIsGeneratingLearningImg(false);
    setIsGeneratingLearningNote(false);
    setLastVisualConcept('');
    setShowForm(false);
  };

  const openNew = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (p: PedagogicalProject) => {
    aiSessionRef.current += 1;
    learningNoteSessionRef.current += 1;
    setEditingId(p.id);
    setSubjectId(p.subjectId);
    setCode(p.code);
    setOrderInput(typeof p.order === 'number' && Number.isFinite(p.order) ? String(p.order) : '');
    setTitle(p.title);
    setCategory(p.category);
    setDate(p.date);
    setTagsInput(p.tags.join(', '));
    setSummary(p.summary);
    setProcessDescription(p.processDescription);
    setLearningObtained(p.learningObtained);
    learningObtainedRef.current = p.learningObtained;
    setLearningImage(p.learningImage || '');
    setVideoUrl(p.videoUrl || '');
    setShowOptionalVideoInput(Boolean(p.videoUrl));
    setCompetencies(p.competencies);
    setCoverImage(p.coverImage);
    coverImageRef.current = p.coverImage;
    setPublished(p.published);
    setPendingFiles([]);
    setPendingProjectImages([]);
    setShowCategoryGuide(false);
    setIsAnalyzingDoc(false);
    setIsGeneratingCover(false);
    setIsGeneratingLearningImg(false);
    setIsGeneratingLearningNote(false);
    setLastVisualConcept('');
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runDocumentAiWorkflow = async (file: File, autoGenerateCover: boolean) => {
    const runId = ++aiSessionRef.current;
    const inferredTitle = title.trim() || cleanFileNameToTitle(file.name);
    if (!title.trim() && inferredTitle) {
      setTitle(inferredTitle.slice(0, FIELD_LIMITS.project.title));
    }

    setIsAnalyzingDoc(true);
    let nextSummary = summary;
    let nextProcess = processDescription;
    let nextVisualConcept = lastVisualConcept;
    let analysisSucceeded = false;

    try {
      const analysis = await analyzeUploadedProjectDocument({
        file,
        subjectName: activeSubjectName,
        category,
        currentTitle: inferredTitle,
      });

      if (aiSessionRef.current !== runId) return;

      analysisSucceeded = true;

      if (analysis.summary) {
        nextSummary = analysis.summary.slice(0, FIELD_LIMITS.project.summary);
        setSummary(nextSummary);
      }
      if (analysis.processDescription) {
        nextProcess = analysis.processDescription.slice(
          0,
          FIELD_LIMITS.project.processDescription
        );
        setProcessDescription(nextProcess);
      }
      if (analysis.visualConcept) {
        nextVisualConcept = analysis.visualConcept;
        setLastVisualConcept(nextVisualConcept);
      }

      pushToast({
        title: 'Descripción completada automáticamente',
        description:
          'Revisá y editá el resumen o el proceso realizado si querés ajustar algún detalle.',
        tone: 'success',
      });
    } catch (error) {
      if (aiSessionRef.current !== runId) return;
      pushToast({
        title: 'No se pudo analizar el documento',
        description:
          error instanceof Error
            ? error.message
            : 'Podés redactar el resumen y la descripción manualmente.',
        tone: 'warning',
      });
    } finally {
      if (aiSessionRef.current === runId) {
        setIsAnalyzingDoc(false);
      }
    }

    // Never auto-generate or replace cover if document reading failed, or if a cover image already exists.
    // Once created, the cover image only changes when the user explicitly clicks Regenerar or uploads another.
    if (
      !analysisSucceeded ||
      !autoGenerateCover ||
      Boolean(coverImageRef.current.trim()) ||
      aiSessionRef.current !== runId
    ) {
      return;
    }

    const aiPrefs = loadAiPreferences();
    const autoStyle: ImageGenerationStyle =
      aiPrefs.coverEngine === 'gemini-illustration' ? 'illustrative' : 'realistic';
    setIsGeneratingCover(true);
    try {
      const generatedCover = await generateProjectArtworkWithAi({
        mode: 'cover',
        style: autoStyle,
        title: inferredTitle,
        subjectName: activeSubjectName,
        category,
        summary: nextSummary,
        processDescription: nextProcess,
        visualConcept: nextVisualConcept,
        currentCoverUrl: coverImageRef.current,
        useFallbackOnly: aiPrefs.coverEngine === 'catalog',
        steps: aiPrefs.fluxSteps,
      });
      if (aiSessionRef.current !== runId || coverImageRef.current.trim()) return;
      coverImageRef.current = generatedCover.imageUrl;
      setCoverImage(generatedCover.imageUrl);
      setCloudflarePanel(null);
    } catch (error) {
      if (aiSessionRef.current !== runId) return;
      if (error instanceof ProjectImageAiError) {
        setCloudflarePanel({
          ok: false,
          diagnostic: error.diagnostic || {
            stage: 'network_error',
            message: error.message,
            steps: [],
          },
          fallbackAction: error.fallbackImageUrl
            ? {
                label: 'Usar fotografía realista de respaldo en este trabajo',
                apply: () => {
                  if (error.fallbackImageUrl) {
                    coverImageRef.current = error.fallbackImageUrl;
                    setCoverImage(error.fallbackImageUrl);
                    pushToast({
                      title: 'Fotografía realista de respaldo aplicada',
                      tone: 'success',
                    });
                  }
                },
              }
            : undefined,
        });
      }
      pushToast({
        title: 'Cloudflare AI requiere atención',
        description:
          error instanceof Error
            ? error.message
            : 'Revisá el diagnóstico y la guía paso a paso arriba.',
        tone: 'warning',
      });
    } finally {
      if (aiSessionRef.current === runId) {
        setIsGeneratingCover(false);
      }
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files) return;
    const valid: File[] = [];
    for (const file of Array.from(files)) {
      const check = validateAttachmentFile(file);
      if (!check.valid) {
        pushToast({ title: 'Archivo no admitido', description: check.error, tone: 'error' });
        continue;
      }
      valid.push(file);
    }
    if (valid.length > 0) {
      setPendingFiles((prev) => [...prev, ...valid].slice(0, 6));
      const aiPrefs = loadAiPreferences();
      if (aiPrefs.autoAnalyzeOnUpload) {
        const shouldAutoGenerateInitialCover =
          aiPrefs.autoGenerateCoverOnUpload && !coverImageRef.current.trim();
        void runDocumentAiWorkflow(valid[0], shouldAutoGenerateInitialCover);
      }
    }
    if (docInputRef.current) {
      docInputRef.current.value = '';
    }
  };

  const handleTestCloudflareConnection = async () => {
    if (isTestingCloudflare) return;
    setIsTestingCloudflare(true);
    try {
      const aiPrefs = loadAiPreferences();
      const result: CloudflareTestResult = await testCloudflareImageApi(aiPrefs.fluxSteps);
      setCloudflarePanel({
        ok: result.ok,
        model: result.model,
        latencyMs: result.latencyMs,
        previewDataUrl: result.previewDataUrl,
        diagnostic: result.diagnostic,
      });
      if (result.ok) {
        pushToast({
          title: 'Cloudflare Workers AI conectado',
          description: 'La API generó una fotografía realista de prueba correctamente.',
          tone: 'success',
        });
      }
    } catch (error) {
      setCloudflarePanel({
        ok: false,
        diagnostic: {
          stage: 'network_error',
          message:
            error instanceof Error
              ? error.message
              : 'No se pudo completar la prueba de conexión.',
          steps: [
            'Verificá que estés conectado como administrador en /admin.',
            'Intentá nuevamente en unos segundos.',
          ],
        },
      });
    } finally {
      setIsTestingCloudflare(false);
    }
  };

  const handleRegenerateCoverWithAi = async (requestedStyle?: ImageGenerationStyle) => {
    if (!title.trim() && !summary.trim() && !processDescription.trim()) {
      pushToast({
        title: 'Falta contexto para generar la portada',
        description: 'Subí un documento o escribí el título o la descripción del trabajo primero.',
        tone: 'warning',
      });
      return;
    }

    const activeStyle: ImageGenerationStyle = requestedStyle || coverAiStyle;
    const runId = aiSessionRef.current;
    const aiPrefs = loadAiPreferences();
    setIsGeneratingCover(true);
    try {
      const generatedCover = await generateProjectArtworkWithAi({
        mode: 'cover',
        style: activeStyle,
        title: title.trim(),
        subjectName: activeSubjectName,
        category,
        summary: summary.trim(),
        processDescription: processDescription.trim(),
        visualConcept: lastVisualConcept,
        currentCoverUrl: coverImage,
        useFallbackOnly: activeStyle === 'realistic' && aiPrefs.coverEngine === 'catalog',
        steps: aiPrefs.fluxSteps,
      });
      if (aiSessionRef.current !== runId) return;
      coverImageRef.current = generatedCover.imageUrl;
      setCoverImage(generatedCover.imageUrl);
      setCloudflarePanel(null);
      pushToast({
        title:
          generatedCover.provider === 'gemini-illustration'
            ? 'Portada ilustrativa generada con Gemini'
            : generatedCover.provider === 'curated-photo'
            ? 'Fotografía realista aplicada desde catálogo'
            : 'Portada realista generada con Cloudflare AI',
        description: 'Podés volver a regenerarla o reemplazarla por una foto propia.',
        tone: 'success',
      });
    } catch (error) {
      if (aiSessionRef.current !== runId) return;
      if (error instanceof ProjectImageAiError) {
        setCloudflarePanel({
          ok: false,
          diagnostic: error.diagnostic || {
            stage: 'network_error',
            message: error.message,
            steps: [],
          },
          fallbackAction: error.fallbackImageUrl
            ? {
                label: 'Usar fotografía realista de respaldo',
                apply: () => {
                  if (error.fallbackImageUrl) {
                    setCoverImage(error.fallbackImageUrl);
                    pushToast({
                      title: 'Fotografía realista de respaldo aplicada',
                      tone: 'success',
                    });
                  }
                },
              }
            : undefined,
        });
      }
      pushToast({
        title:
          activeStyle === 'illustrative'
            ? 'Error al generar ilustración con Gemini'
            : 'Error en Cloudflare Workers AI',
        description: error instanceof Error ? error.message : 'Revisá la guía de solución.',
        tone: 'error',
      });
    } finally {
      if (aiSessionRef.current === runId) {
        setIsGeneratingCover(false);
      }
    }
  };

  const handleRegenerateExistingProjectCover = async (
    project: PedagogicalProject,
    useFallbackOnly = false
  ) => {
    if (isBatchUpdatingCovers || regeneratingRowId) return;
    setRegeneratingRowId(project.id);
    try {
      const aiPrefs = loadAiPreferences();
      const subj = subjects.find((s) => s.id === project.subjectId);
      const generated = await generateProjectArtworkWithAi({
        mode: 'cover',
        title: project.title,
        subjectName: subj?.name || '',
        category: project.category,
        summary: project.summary,
        processDescription: project.processDescription,
        currentCoverUrl: project.coverImage,
        useFallbackOnly: useFallbackOnly || aiPrefs.coverEngine === 'catalog',
        steps: aiPrefs.fluxSteps,
      });
      await updateProjectCoverImage(project.id, generated.imageUrl, true);
      if (editingId === project.id) {
        setCoverImage(generated.imageUrl);
      }
      if (!useFallbackOnly) {
        setCloudflarePanel(null);
      }
      pushToast({
        title:
          generated.provider === 'cloudflare-flux'
            ? `Portada realista generada con Cloudflare AI (${project.code})`
            : `Fotografía realista de respaldo aplicada (${project.code})`,
        description: 'La nueva portada ya está publicada en vivo.',
        tone: 'success',
      });
    } catch (error) {
      if (error instanceof ProjectImageAiError) {
        setCloudflarePanel({
          ok: false,
          diagnostic: error.diagnostic || {
            stage: 'network_error',
            message: error.message,
            steps: [],
          },
          fallbackAction: error.fallbackImageUrl
            ? {
                label: `Aplicar foto realista de respaldo a ${project.code}`,
                apply: async () => {
                  if (error.fallbackImageUrl) {
                    await updateProjectCoverImage(project.id, error.fallbackImageUrl, true);
                    if (editingId === project.id) {
                      setCoverImage(error.fallbackImageUrl);
                    }
                    pushToast({
                      title: `Foto realista de respaldo guardada en ${project.code}`,
                      tone: 'success',
                    });
                  }
                },
              }
            : undefined,
        });
      }
      pushToast({
        title: `No se pudo generar portada para ${project.code}`,
        description: error instanceof Error ? error.message : 'Revisá la guía arriba.',
        tone: 'error',
      });
    } finally {
      setRegeneratingRowId(null);
    }
  };

  const handleUpgradeAllIllustrationCovers = async (useFallbackOnly = false) => {
    const targets = projects.filter((p) => illustrationProjectIds.includes(p.id));
    if (targets.length === 0 || isBatchUpdatingCovers) return;

    setIsBatchUpdatingCovers(true);
    let updatedCount = 0;

    try {
      for (let idx = 0; idx < targets.length; idx += 1) {
        const proj = targets[idx];
        setBatchCoverProgress({
          current: idx + 1,
          total: targets.length,
          title: `${proj.code} · ${proj.title}`,
        });
        const aiPrefs = loadAiPreferences();
        const subj = subjects.find((s) => s.id === proj.subjectId);
        const generated = await generateProjectArtworkWithAi({
          mode: 'cover',
          title: proj.title,
          subjectName: subj?.name || '',
          category: proj.category,
          summary: proj.summary,
          processDescription: proj.processDescription,
          currentCoverUrl: proj.coverImage,
          useFallbackOnly: useFallbackOnly || aiPrefs.coverEngine === 'catalog',
          steps: aiPrefs.fluxSteps,
        });
        await updateProjectCoverImage(proj.id, generated.imageUrl, true);
        if (editingId === proj.id) {
          setCoverImage(generated.imageUrl);
        }
        updatedCount += 1;
      }

      setCloudflarePanel(null);
      pushToast({
        title: `${updatedCount} ${
          updatedCount === 1 ? 'actividad actualizada' : 'actividades actualizadas'
        } con portada realista`,
        description: useFallbackOnly
          ? 'Se aplicaron fotografías realistas de respaldo a las actividades pendientes.'
          : 'Todas las portadas fueron generadas con fotografía realista en Cloudflare Workers AI.',
        tone: 'success',
      });
    } catch (error) {
      if (error instanceof ProjectImageAiError) {
        setCloudflarePanel({
          ok: false,
          diagnostic: error.diagnostic || {
            stage: 'network_error',
            message: error.message,
            steps: [],
          },
          fallbackAction: {
            label: `Aplicar fotografías realistas de respaldo a las ${targets.length} actividades`,
            apply: () => void handleUpgradeAllIllustrationCovers(true),
          },
        });
      }
      pushToast({
        title:
          updatedCount > 0
            ? `Se actualizaron ${updatedCount} de ${targets.length} portadas`
            : 'Cloudflare Workers AI requiere configuración',
        description: error instanceof Error ? error.message : 'Revisá la guía paso a paso.',
        tone: updatedCount > 0 ? 'warning' : 'error',
      });
    } finally {
      setIsBatchUpdatingCovers(false);
      setBatchCoverProgress(null);
    }
  };

  const handleGenerateLearningImageWithAi = async (requestedStyle?: ImageGenerationStyle) => {
    if (!learningObtained.trim() && !title.trim() && !summary.trim() && !processDescription.trim()) {
      pushToast({
        title: 'Falta contexto para ilustrar la reflexión',
        description: 'Escribí tu reflexión personal o el título/descripción del trabajo primero.',
        tone: 'warning',
      });
      return;
    }

    const activeStyle: ImageGenerationStyle = requestedStyle || learningAiStyle;
    const runId = aiSessionRef.current;
    const aiPrefs = loadAiPreferences();
    setIsGeneratingLearningImg(true);
    try {
      const generatedImg = await generateProjectArtworkWithAi({
        mode: 'learning',
        style: activeStyle,
        title: title.trim(),
        subjectName: activeSubjectName,
        category,
        summary: summary.trim(),
        processDescription: processDescription.trim(),
        learningObtained: learningObtained.trim(),
        visualConcept: lastVisualConcept,
        currentCoverUrl: learningImage,
        useFallbackOnly: activeStyle === 'realistic' && aiPrefs.coverEngine === 'catalog',
        steps: aiPrefs.fluxSteps,
      });
      if (aiSessionRef.current !== runId) return;
      setLearningImage(generatedImg.imageUrl);
      setCloudflarePanel(null);
      pushToast({
        title:
          generatedImg.provider === 'gemini-illustration'
            ? 'Ilustración de reflexión generada con Gemini'
            : 'Fotografía realista de reflexión generada con Cloudflare AI',
        description: 'Se mostrará en el lateral del trabajo y podrá ampliarse o descargarse.',
        tone: 'success',
      });
    } catch (error) {
      if (aiSessionRef.current !== runId) return;
      if (error instanceof ProjectImageAiError) {
        setCloudflarePanel({
          ok: false,
          diagnostic: error.diagnostic || {
            stage: 'network_error',
            message: error.message,
            steps: [],
          },
          fallbackAction: error.fallbackImageUrl
            ? {
                label: 'Usar fotografía realista de respaldo para la reflexión',
                apply: () => {
                  if (error.fallbackImageUrl) {
                    setLearningImage(error.fallbackImageUrl);
                    pushToast({
                      title: 'Fotografía de respaldo aplicada a la reflexión',
                      tone: 'success',
                    });
                  }
                },
              }
            : undefined,
        });
      }
      pushToast({
        title:
          activeStyle === 'illustrative'
            ? 'No se pudo generar la ilustración con Gemini'
            : 'No se pudo generar la foto con Cloudflare AI',
        description: error instanceof Error ? error.message : 'Revisá la guía paso a paso.',
        tone: 'error',
      });
    } finally {
      if (aiSessionRef.current === runId) {
        setIsGeneratingLearningImg(false);
      }
    }
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 960, 0.82);
      coverImageRef.current = compressed;
      setCoverImage(compressed);
    } catch (error) {
      pushToast({
        title: 'Error al subir portada',
        description: error instanceof Error ? error.message : 'Prueba otra foto.',
        tone: 'error',
      });
    } finally {
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const generateLearningBriefNoteWithGemini = async (
    targetImageDataUrl: string,
    forceReplace = false
  ) => {
    if (!isUploadedImage(targetImageDataUrl)) {
      pushToast({
        title: 'Imagen no compatible para lectura automática',
        description: 'Subí una imagen JPG, PNG o WebP para que Gemini cree la nota breve.',
        tone: 'warning',
      });
      return;
    }

    const runId = ++learningNoteSessionRef.current;
    setIsGeneratingLearningNote(true);
    try {
      const result = await generateReflectionBriefNoteWithGemini({
        imageDataUrl: targetImageDataUrl,
        title: title.trim(),
        subjectName: activeSubjectName,
        projectTitle: title.trim(),
        projectSummary: summary.trim(),
        category,
      });
      if (learningNoteSessionRef.current !== runId) return;
      if (result.briefNote && (forceReplace || !learningObtainedRef.current.trim())) {
        const clamped = result.briefNote.slice(0, FIELD_LIMITS.project.learningObtained);
        learningObtainedRef.current = clamped;
        setLearningObtained(clamped);
      }
      pushToast({
        title: 'Nota breve de reflexión creada con Gemini',
        description: 'Podés revisarla o editarla antes de guardar el trabajo.',
        tone: 'success',
      });
    } catch (error) {
      if (learningNoteSessionRef.current !== runId) return;
      pushToast({
        title: 'No se pudo generar la nota breve',
        description:
          error instanceof Error
            ? error.message
            : 'Podés escribir la nota manualmente en el recuadro.',
        tone: 'warning',
      });
    } finally {
      if (learningNoteSessionRef.current === runId) {
        setIsGeneratingLearningNote(false);
      }
    }
  };

  const handleLearningImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.84);
      setLearningImage(compressed);
      if (!learningObtainedRef.current.trim()) {
        void generateLearningBriefNoteWithGemini(compressed, true);
      } else {
        pushToast({
          title: 'Imagen de reflexión cargada',
          description: 'Si querés actualizar la nota breve según esta imagen, presioná "Regenerar nota con Gemini".',
          tone: 'success',
        });
      }
    } catch (error) {
      pushToast({
        title: 'Error al subir imagen de reflexión personal',
        description: error instanceof Error ? error.message : 'Prueba otra imagen.',
        tone: 'error',
      });
    } finally {
      if (learningImgInputRef.current) learningImgInputRef.current.value = '';
    }
  };

  const handleProjectImagesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added: { id: string; title: string; caption: string; imageDataUrl: string }[] = [];
    for (const file of files) {
      try {
        const compressed = await compressImageToDataUrl(file, 1200, 0.84);
        const suggested = cleanFileNameToTitle(file.name) || title.trim() || 'Imagen del trabajo';
        added.push({
          id: `pending-img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: suggested.slice(0, FIELD_LIMITS.gallery.title),
          caption: '',
          imageDataUrl: compressed,
        });
      } catch (error) {
        pushToast({
          title: `No se pudo procesar ${file.name}`,
          description: error instanceof Error ? error.message : 'Intenta con otra imagen.',
          tone: 'error',
        });
      }
    }

    if (added.length > 0) {
      setPendingProjectImages((prev) => [...prev, ...added]);
    }
    if (projectImagesInputRef.current) projectImagesInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !processDescription.trim()) {
      pushToast({
        title: 'Completa los campos requeridos',
        description: 'El título y la descripción del proceso realizado son obligatorios.',
        tone: 'warning',
      });
      return;
    }

    const parsedVideo = parseEmbeddableVideoUrl(videoUrl);
    if (videoUrl.trim() && !parsedVideo.valid) {
      pushToast({
        title: 'Enlace de video inválido',
        description:
          parsedVideo.error || 'Pegá un enlace válido de YouTube o Google Drive.',
        tone: 'warning',
      });
      return;
    }

    setIsSaving(true);
    try {
      const parsedTags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, FIELD_LIMITS.project.maxTags);

      const parsedOrder =
        orderInput.trim() !== '' && Number.isFinite(Number(orderInput))
          ? Math.max(1, Math.min(9999, Math.round(Number(orderInput))))
          : undefined;

      const savedId = await saveProject(
        {
          subjectId,
          code: code.trim() || computeNextCode(subjectId),
          title: title.trim(),
          category,
          tags: parsedTags,
          date,
          summary: summary.trim(),
          processDescription: processDescription.trim(),
          learningObtained: learningObtained.trim(),
          learningImage,
          videoUrl: parsedVideo.valid && parsedVideo.originalUrl ? parsedVideo.originalUrl : '',
          competencies: competencies.trim(),
          reviewState: 'validado',
          coverImage,
          order: parsedOrder,
          published,
        },
        editingId || undefined,
        pendingFiles
      );

      if (pendingProjectImages.length > 0) {
        for (let idx = 0; idx < pendingProjectImages.length; idx += 1) {
          const img = pendingProjectImages[idx];
          await saveGalleryImage(
            {
              subjectId,
              projectId: savedId,
              title:
                img.title.trim() ||
                `${title.trim() || 'Imagen'} (${idx + 1})`,
              caption: img.caption.trim(),
              imageDataUrl: img.imageDataUrl,
              date,
              published,
            },
            undefined,
            true
          );
        }
        pushToast({
          title: `${pendingProjectImages.length} ${
            pendingProjectImages.length === 1 ? 'imagen agregada' : 'imágenes agregadas'
          } al trabajo`,
          tone: 'success',
        });
      }

      resetForm();
      setRecentlySavedProjectId(savedId);
    } finally {
      setIsSaving(false);
    }
  };

  const existingAttachments = editingId
    ? attachments.filter((a) => a.projectId === editingId)
    : [];

  const existingProjectImages = editingId
    ? gallery.filter((g) => g.projectId === editingId)
    : [];

  const sharingProject = sharingProjectId
    ? projects.find((p) => p.id === sharingProjectId) || null
    : null;
  const sharingSubject = sharingProject
    ? subjects.find((s) => s.id === sharingProject.subjectId) || null
    : null;

  const recentlySavedProject = recentlySavedProjectId
    ? projects.find((p) => p.id === recentlySavedProjectId) || null
    : null;

  const isAiBusy = isAnalyzingDoc || isGeneratingCover || isGeneratingLearningImg;
  const activeCategoryInfo = CATEGORY_EXPLANATIONS[category];
  const parsedVideoPreview = useMemo(() => parseEmbeddableVideoUrl(videoUrl), [videoUrl]);
  const showVideoBlock = category === 'Videos' || showOptionalVideoInput || videoUrl.trim().length > 0;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-[#27272F]">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Organización por Materia
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Trabajos prácticos y archivos
          </h1>
          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Carga cada trabajo práctico ordenado por código (TP-01, TP-02…), adjunta sus PDF o Word para generar automáticamente su descripción e imagen de portada y decide cuándo publicarlo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isTestingCloudflare}
            onClick={() => void handleTestCloudflareConnection()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 min-h-[42px]"
          >
            {isTestingCloudflare ? (
              <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />
            ) : (
              <Wrench className="w-4 h-4 text-orange-500" />
            )}
            <span>{isTestingCloudflare ? 'Probando API...' : 'Probar Cloudflare AI'}</span>
          </button>

          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo trabajo práctico</span>
          </button>
        </div>
      </div>

      {/* On-Demand Cloudflare Workers AI Diagnostic & Guided Setup Card */}
      {cloudflarePanel && (
        <div
          className={`bg-white dark:bg-[#141418] border rounded-2xl p-4 sm:p-5 space-y-3 ${
            cloudflarePanel.ok
              ? 'border-emerald-500/45'
              : 'border-amber-500/50'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {cloudflarePanel.ok ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 space-y-1">
                <p
                  className={`text-xs font-semibold ${
                    cloudflarePanel.ok
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {cloudflarePanel.ok
                    ? `Cloudflare Workers AI conectado correctamente${
                        cloudflarePanel.latencyMs
                          ? ` (${(cloudflarePanel.latencyMs / 1000).toFixed(1)} s)`
                          : ''
                      }`
                    : 'Diagnóstico de Cloudflare Workers AI'}
                </p>
                <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-200 leading-relaxed">
                  {cloudflarePanel.ok
                    ? 'La API gratuita de Cloudflare (FLUX.1 Schnell) respondió y generó esta fotografía realista de prueba.'
                    : cloudflarePanel.diagnostic?.message}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCloudflarePanel(null)}
              aria-label="Cerrar diagnóstico de Cloudflare"
              className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {cloudflarePanel.ok && cloudflarePanel.previewDataUrl && (
            <div className="max-w-xs aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 dark:border-[#27272F] bg-zinc-100 dark:bg-[#0F0F13]">
              <img
                src={cloudflarePanel.previewDataUrl}
                alt="Fotografía de prueba generada con Cloudflare Workers AI"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {!cloudflarePanel.ok &&
            cloudflarePanel.diagnostic?.steps &&
            cloudflarePanel.diagnostic.steps.length > 0 && (
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300 bg-zinc-50 dark:bg-[#18181F] border border-zinc-200 dark:border-[#27272F] rounded-xl p-3.5 leading-relaxed">
                {cloudflarePanel.diagnostic.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isTestingCloudflare}
              onClick={() => void handleTestCloudflareConnection()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-100 border border-zinc-200 dark:border-[#27272F] hover:border-orange-500 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {isTestingCloudflare ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Volver a probar</span>
            </button>

            {!cloudflarePanel.ok && cloudflarePanel.fallbackAction && (
              <button
                type="button"
                onClick={() => void cloudflarePanel.fallbackAction?.apply()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{cloudflarePanel.fallbackAction.label}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Share Banner right after creating/saving a Trabajo Práctico */}
      {recentlySavedProject && (
        <div className="bg-white dark:bg-[#141418] border border-orange-500/50 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              Trabajo listo para compartir
            </p>
            <p className="font-display text-base font-bold text-zinc-950 dark:text-white truncate mt-0.5">
              {recentlySavedProject.code} · {recentlySavedProject.title}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Copia el mensaje con el enlace del portafolio principal y el enlace directo a esta actividad.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSharingProjectId(recentlySavedProject.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[38px]"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartir enlaces</span>
            </button>
            <button
              type="button"
              onClick={() => setRecentlySavedProjectId(null)}
              aria-label="Ocultar aviso de compartir"
              className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Upgrade Banner for Activities with Legacy Illustrations or Missing Realistic Covers */}
      {illustrationProjectIds.length > 0 && (
        <div className="bg-white dark:bg-[#141418] border border-orange-500/45 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <CloudflareQuotaWidget
            compact
            contextLabel={`Actualización masiva (${illustrationProjectIds.length})`}
          />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                {illustrationProjectIds.length === 1
                  ? '1 actividad con portada anterior o sin foto realista'
                  : `${illustrationProjectIds.length} actividades con portada anterior o sin foto realista`}
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                {batchCoverProgress
                  ? `Generando portada realista ${batchCoverProgress.current} de ${batchCoverProgress.total}: ${batchCoverProgress.title}`
                  : 'Reemplazá automáticamente las portadas pendientes por fotografías realistas generadas con Cloudflare Workers AI.'}
              </p>
            </div>
            <button
              type="button"
              disabled={isBatchUpdatingCovers || Boolean(regeneratingRowId)}
              onClick={() => void handleUpgradeAllIllustrationCovers()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 min-h-[38px]"
            >
              {isBatchUpdatingCovers ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              <span>
                {isBatchUpdatingCovers && batchCoverProgress
                  ? `Actualizando ${batchCoverProgress.current}/${batchCoverProgress.total}...`
                  : `Generar portadas realistas (${illustrationProjectIds.length})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Compact Search, Filter & Sort Controls (Subtle Buttons, Zero Scrollbars) */}
      <section
        aria-label="Buscar, filtrar y ordenar trabajos prácticos"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar trabajo práctico, código, materia o archivo..."
              aria-label="Buscar trabajos prácticos"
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
            <option value="todas">Todas las materias ({projects.length})</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>

          <CompactSortMenu
            value={sortBy}
            defaultValue="code-asc"
            options={ADMIN_PROJECT_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar trabajos prácticos"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">
                {filteredProjects.length}
              </strong>{' '}
              de {projects.length}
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
            aria-label="Filtrar por contenido incluido"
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
                  onClick={() => setResourceFilter(active ? 'all' : res.id)}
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
                { id: 'publicos', label: 'Públicos' },
                { id: 'ocultos', label: 'Ocultos' },
              ] as const
            ).map((vis) => {
              const active = visibilityFilter === vis.id;
              return (
                <button
                  key={vis.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVisibilityFilter(active ? 'todos' : vis.id)}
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

      {/* Project Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
              {editingId ? 'Editar trabajo' : 'Subir nuevo trabajo o actividad'}
            </h2>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Cerrar formulario"
              className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Code, Position & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Código
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                maxLength={FIELD_LIMITS.project.code}
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Posición
              </label>
              <input
                type="number"
                min={1}
                max={9999}
                value={orderInput}
                onChange={(e) => setOrderInput(e.target.value)}
                placeholder="1"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
            <div className="sm:col-span-7">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Título del trabajo *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={FIELD_LIMITS.project.title}
                placeholder="Ej.: Secuencia didáctica de automatización industrial"
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>
          </div>

          {/* Subject, Category (with info guide), Date */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Materia asociada
                </label>
                <select
                  value={subjectId}
                  onChange={(e) => {
                    const nextSubj = e.target.value;
                    setSubjectId(nextSubj);
                    if (!editingId) {
                      setCode(computeNextCode(nextSubj));
                      const nextCount = projects.filter((p) => p.subjectId === nextSubj).length;
                      setOrderInput(String(nextCount + 1));
                    }
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                >
                  <option value="">General (sin materia específica)</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Categoría
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCategoryGuide((prev) => !prev)}
                    aria-expanded={showCategoryGuide}
                    aria-label="Explicación de las categorías"
                    className={`inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      showCategoryGuide
                        ? 'text-orange-600 dark:text-orange-400'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400'
                    }`}
                  >
                    <Info className="w-3.5 h-3.5" />
                    <span>¿Qué es?</span>
                  </button>
                </div>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PortfolioCategory)}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                >
                  {PORTFOLIO_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Fecha
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
                />
              </div>
            </div>

            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {activeCategoryInfo.title}:
              </span>{' '}
              {activeCategoryInfo.summary}
            </p>

            {showCategoryGuide && (
              <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#1A1A21] border border-zinc-200 dark:border-[#2A2A34] space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-200 dark:border-[#2A2A34]">
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Guía de categorías de producciones realizadas
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCategoryGuide(false)}
                    aria-label="Cerrar guía de categorías"
                    className="text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {PORTFOLIO_CATEGORIES.map((cat) => {
                    const info = CATEGORY_EXPLANATIONS[cat];
                    const selected = cat === category;
                    return (
                      <div
                        key={cat}
                        className={`p-3 rounded-lg border ${
                          selected
                            ? 'bg-orange-500/5 border-orange-500/50'
                            : 'bg-white dark:bg-[#141418] border-zinc-200 dark:border-[#27272F]'
                        }`}
                      >
                        <dt className="font-semibold text-zinc-950 dark:text-white flex items-center justify-between gap-2">
                          <span>{info.title}</span>
                          {selected && (
                            <span className="text-[11px] font-medium text-orange-600 dark:text-orange-400">
                              Seleccionada
                            </span>
                          )}
                        </dt>
                        <dd className="mt-1 text-zinc-600 dark:text-zinc-300 leading-relaxed">
                          {info.summary}
                        </dd>
                        <dd className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {info.examples}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </div>
            )}
          </div>

          {/* Embedded Video Link Block (YouTube or Google Drive) */}
          {showVideoBlock && (
            <div className="p-4 sm:p-5 rounded-xl bg-zinc-50 dark:bg-[#18181F] border border-zinc-200 dark:border-[#2A2A34] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Video className="w-4 h-4 text-orange-500 shrink-0" />
                  <label
                    htmlFor="project-video-url"
                    className="text-xs font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    Enlace de video (YouTube o Google Drive){category === 'Videos' ? '' : ' — opcional'}
                  </label>
                </div>
                {videoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setVideoUrl('');
                      if (category !== 'Videos') setShowOptionalVideoInput(false);
                    }}
                    className="text-xs text-zinc-500 hover:text-red-500 cursor-pointer"
                  >
                    Quitar enlace
                  </button>
                )}
              </div>

              <input
                id="project-video-url"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                maxLength={FIELD_LIMITS.project.videoUrl}
                placeholder="https://www.youtube.com/watch?v=... o https://drive.google.com/file/d/.../view"
                className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />

              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Pegá el enlace normal del video de YouTube o un archivo compartido públicamente en Google Drive. Se reproducirá integrado dentro del trabajo.
              </p>

              {videoUrl.trim() && !parsedVideoPreview.valid && (
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  {parsedVideoPreview.error}
                </p>
              )}

              {parsedVideoPreview.valid && parsedVideoPreview.embedUrl && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    Vista previa lista ({parsedVideoPreview.providerLabel})
                  </p>
                  <div className="max-w-lg aspect-video rounded-xl overflow-hidden border border-zinc-200 dark:border-[#2A2A33] bg-black">
                    <iframe
                      src={parsedVideoPreview.embedUrl}
                      title="Vista previa del video"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Word / PDF Attachments — drives automatic AI description & cover generation */}
          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  Archivos Word (.doc, .docx) y PDF (.pdf) — hasta 4 MB por documento
                </span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Al subir un archivo, la IA completa el resumen y la descripción del proceso. Si la lectura sale bien y todavía no hay portada, crea una imagen inicial; una vez creada, no se regenera al volver a leer y solo cambia si presionás Regenerar.
                </p>
              </div>

              {pendingFiles.length > 0 && (
                <button
                  type="button"
                  disabled={isAnalyzingDoc || isGeneratingCover}
                  onClick={() => void runDocumentAiWorkflow(pendingFiles[0], false)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 border border-orange-500/40 rounded-lg hover:bg-orange-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Volver a analizar documento</span>
                </button>
              )}
            </div>

            {existingAttachments.length > 0 && (
              <ul className="divide-y divide-zinc-200 dark:divide-[#27272F] border border-zinc-200 dark:border-[#27272F] rounded-xl px-4">
                {existingAttachments.map((att) => (
                  <li
                    key={att.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="inline-flex items-center gap-2 truncate text-zinc-800 dark:text-zinc-200">
                      <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span className="truncate">{att.fileName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => deleteAttachment(att.id)}
                      className="text-zinc-500 hover:text-red-500 cursor-pointer shrink-0"
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <input
              ref={docInputRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isAnalyzingDoc}
              onClick={() => docInputRef.current?.click()}
              className="w-full py-5 px-4 border border-dashed border-orange-500/45 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] hover:border-orange-500 transition-colors flex flex-col items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isAnalyzingDoc ? (
                <>
                  <Loader2 className="w-5 h-5 text-orange-500 animate-spin" />
                  <span className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                    Analizando documento y redactando descripción...
                  </span>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-orange-500" />
                  <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Seleccionar archivos Word o PDF
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Se completará la descripción y la portada automáticamente al adjuntar
                  </span>
                </>
              )}
            </button>

            {pendingFiles.length > 0 && (
              <ul className="divide-y divide-zinc-200 dark:divide-[#27272F] border border-zinc-200 dark:border-[#27272F] rounded-xl px-4">
                {pendingFiles.map((file, idx) => (
                  <li
                    key={`${file.name}-${idx}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="inline-flex items-center gap-2 truncate text-zinc-800 dark:text-zinc-200">
                      <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                      <span className="truncate">
                        {file.name} ({formatBytes(file.size)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingFiles((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Quitar ${file.name}`}
                      className="text-zinc-500 hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Tags & Optional Video Toggle */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Etiquetas temáticas (separadas por coma, opcional)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="secuencia didáctica, taller, exposición, secundaria"
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            {!showVideoBlock && (
              <button
                type="button"
                onClick={() => setShowOptionalVideoInput(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Agregar enlace de video de YouTube o Google Drive (opcional)</span>
              </button>
            )}
          </div>

          {/* Summary & Process Description (auto-filled from document, editable) */}
          <div className="space-y-4 pt-2 border-t border-zinc-200 dark:border-[#27272F]">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Resumen breve
                </label>
                {isAnalyzingDoc && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-orange-600 dark:text-orange-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Completando desde el archivo...</span>
                  </span>
                )}
              </div>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                maxLength={FIELD_LIMITS.project.summary}
                placeholder="Se completa automáticamente al subir un PDF o Word, o podés escribirlo manualmente."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Descripción y proceso realizado *
                </label>
                {isAnalyzingDoc && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-orange-600 dark:text-orange-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Redactando descripción...</span>
                  </span>
                )}
              </div>
              <textarea
                rows={4}
                required
                value={processDescription}
                onChange={(e) => setProcessDescription(e.target.value)}
                maxLength={FIELD_LIMITS.project.processDescription}
                placeholder="Se genera automáticamente según el documento adjunto y podés editarla libremente antes de guardar."
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>
          </div>

          {/* Cover Image (Cloudflare realistic photo OR Gemini editorial illustration) */}
          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div>
              <span className="block text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Imagen de portada del trabajo
              </span>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                Elegí <strong className="text-zinc-700 dark:text-zinc-200">Foto realista (Cloudflare)</strong> para escenas fotográficas con personas o <strong className="text-zinc-700 dark:text-zinc-200">Ilustración (Gemini)</strong> para gráficos editoriales vectoriales sin consumir cuota de Cloudflare.
              </p>
            </div>

            <CloudflareQuotaWidget
              compact
              contextLabel="Portada del trabajo"
              illustrativeActive={coverAiStyle === 'illustrative'}
              onSwitchToIllustrative={() => setCoverAiStyle('illustrative')}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Dual AI Style Selector */}
              <div
                role="group"
                aria-label="Tipo de imagen IA para portada"
                className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-[#1B1B22] border border-zinc-200 dark:border-[#2A2A35]"
              >
                <button
                  type="button"
                  onClick={() => setCoverAiStyle('realistic')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    coverAiStyle === 'realistic'
                      ? 'bg-orange-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Foto realista · Cloudflare</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCoverAiStyle('illustrative')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    coverAiStyle === 'illustrative'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Ilustración · Gemini</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingCover || isAnalyzingDoc}
                  onClick={() => void handleRegenerateCoverWithAi(coverAiStyle)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                    coverAiStyle === 'illustrative'
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-orange-600 hover:bg-orange-500'
                  }`}
                >
                  {isGeneratingCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : coverImage ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : coverAiStyle === 'illustrative' ? (
                    <Palette className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isGeneratingCover
                      ? coverAiStyle === 'illustrative'
                        ? 'Generando ilustración con Gemini...'
                        : 'Generando foto realista...'
                      : coverAiStyle === 'illustrative'
                      ? coverImage
                        ? 'Regenerar ilustración (Gemini)'
                        : 'Generar ilustración (Gemini)'
                      : coverImage
                      ? 'Regenerar foto realista (Cloudflare)'
                      : 'Generar foto realista (Cloudflare)'}
                  </span>
                </button>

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
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-[#2A2A33] rounded-lg hover:border-orange-500 transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Subir foto</span>
                </button>

                {coverImage && (
                  <button
                    type="button"
                    onClick={() => setCoverImage('')}
                    className="px-2.5 py-1.5 text-xs text-zinc-500 hover:text-red-500 cursor-pointer"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>

            {(coverImage || isGeneratingCover) && (
              <div className="max-w-xs rounded-xl overflow-hidden border border-zinc-200 dark:border-[#2A2A33] bg-zinc-100 dark:bg-[#0F0F13] aspect-[4/3] relative">
                {isGeneratingCover ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 p-4 text-center">
                    <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
                    <span className="text-xs font-medium">
                      {coverAiStyle === 'illustrative'
                        ? 'Creando ilustración editorial con Gemini...'
                        : 'Generando fotografía realista en Cloudflare...'}
                    </span>
                  </div>
                ) : (
                  <ResilientImage
                    src={coverImage}
                    alt={title || 'Portada del trabajo práctico'}
                    fallbackTitle={title || 'Portada'}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {PRESET_COVERS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setCoverImage(preset.url)}
                  className={`px-3 py-1.5 text-xs rounded-lg border cursor-pointer ${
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

          {/* Optional Reflection + Image (Upload, Cloudflare Realistic Photo, or Gemini Illustration) */}
          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] space-y-4">
            <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#18181F] border border-zinc-200 dark:border-[#27272F] space-y-3">
              <div>
                <span className="block text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Reflexión del trabajo (imagen — opcional)
                </span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Aparecerá automáticamente en el apartado único de Reflexiones del inicio, en la pestaña Reflexiones y en el lateral del trabajo para ampliar y descargar.
                </p>
              </div>

              <CloudflareQuotaWidget
                compact
                contextLabel="Imagen de reflexión"
                illustrativeActive={learningAiStyle === 'illustrative'}
                onSwitchToIllustrative={() => setLearningAiStyle('illustrative')}
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="Tipo de imagen IA para reflexión"
                  className="inline-flex items-center p-1 rounded-lg bg-white dark:bg-[#121217] border border-zinc-200 dark:border-[#2A2A35]"
                >
                  <button
                    type="button"
                    onClick={() => setLearningAiStyle('realistic')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      learningAiStyle === 'realistic'
                        ? 'bg-orange-600 text-white'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Foto realista · Cloudflare</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLearningAiStyle('illustrative')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      learningAiStyle === 'illustrative'
                        ? 'bg-emerald-600 text-white'
                        : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Ilustración · Gemini</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={learningImgInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLearningImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => learningImgInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] rounded-lg hover:border-orange-500 transition-colors cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Subir imagen</span>
                  </button>

                  <button
                    type="button"
                    disabled={isGeneratingLearningImg || isAnalyzingDoc}
                    onClick={() => void handleGenerateLearningImageWithAi(learningAiStyle)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                      learningAiStyle === 'illustrative'
                        ? 'text-emerald-700 dark:text-emerald-300 bg-white dark:bg-[#141418] border border-emerald-500/45 hover:bg-emerald-600 hover:text-white'
                        : 'text-orange-600 dark:text-orange-400 bg-white dark:bg-[#141418] border border-orange-500/45 hover:bg-orange-600 hover:text-white'
                    }`}
                  >
                    {isGeneratingLearningImg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : learningAiStyle === 'illustrative' ? (
                      <Palette className="w-3.5 h-3.5" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isGeneratingLearningImg
                        ? 'Generando...'
                        : learningAiStyle === 'illustrative'
                        ? learningImage
                          ? 'Regenerar ilustración (Gemini)'
                          : 'Generar ilustración (Gemini)'
                        : learningImage
                        ? 'Regenerar foto (Cloudflare)'
                        : 'Generar foto (Cloudflare)'}
                    </span>
                  </button>

                  {learningImage && (
                    <button
                      type="button"
                      onClick={() => setLearningImage('')}
                      className="px-2 py-1.5 text-xs text-zinc-500 hover:text-red-500 cursor-pointer"
                    >
                      Quitar imagen
                    </button>
                  )}
                </div>
              </div>

              {(learningImage || isGeneratingLearningImg) && (
                <div className="max-w-xs rounded-xl overflow-hidden border border-zinc-200 dark:border-[#2A2A33] bg-zinc-100 dark:bg-[#0F0F13] aspect-[4/3]">
                  {isGeneratingLearningImg ? (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-zinc-500 dark:text-zinc-400 p-4 text-center">
                      <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
                      <span className="text-xs font-medium">
                        {learningAiStyle === 'illustrative'
                          ? 'Creando ilustración de reflexión con Gemini...'
                          : 'Generando foto realista con Cloudflare...'}
                      </span>
                    </div>
                  ) : (
                    <ResilientImage
                      src={learningImage}
                      alt="Imagen de reflexión"
                      fallbackTitle="Reflexión"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="admin-project-learning-note"
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Nota breve de la reflexión {learningImage ? '(se crea automáticamente con Gemini al subir la imagen)' : '(opcional)'}
                </label>

                {isUploadedImage(learningImage) && (
                  <button
                    type="button"
                    disabled={isGeneratingLearningNote || isGeneratingLearningImg}
                    onClick={() => void generateLearningBriefNoteWithGemini(learningImage, true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 border border-orange-500/40 rounded-md hover:bg-orange-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isGeneratingLearningNote ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>
                      {isGeneratingLearningNote
                        ? 'Generando nota con Gemini...'
                        : learningObtained.trim()
                        ? 'Regenerar nota con Gemini'
                        : 'Crear nota con Gemini'}
                    </span>
                  </button>
                )}
              </div>
              <textarea
                id="admin-project-learning-note"
                rows={3}
                value={learningObtained}
                onChange={(e) => setLearningObtained(e.target.value)}
                maxLength={FIELD_LIMITS.project.learningObtained}
                placeholder={
                  isGeneratingLearningNote
                    ? 'Gemini está leyendo la reflexión para redactar una nota breve...'
                    : 'Al subir una imagen de reflexión, Gemini redacta automáticamente una nota breve aquí (puedes editarla)...'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500 leading-relaxed"
              />
            </div>
          </div>

          {/* Work Gallery Images (graphic organizers, infographics, illustrative images) */}
          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Imágenes del trabajo (organizadores gráficos, infografías o imágenes ilustrativas)
                </span>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Subí mapas conceptuales, organizadores gráficos, infografías o fotos referidas al trabajo. Se verán en el lateral y en la página principal para ampliar o descargar.
                </p>
              </div>
              <div>
                <input
                  ref={projectImagesInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleProjectImagesUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => projectImagesInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200 bg-zinc-100 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500 rounded-lg cursor-pointer transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-orange-500" />
                  <span>Agregar imágenes</span>
                </button>
              </div>
            </div>

            {(existingProjectImages.length > 0 || pendingProjectImages.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {existingProjectImages.map((img) => (
                  <div
                    key={img.id}
                    className="rounded-xl border border-zinc-200 dark:border-[#2A2A33] bg-zinc-50 dark:bg-[#18181F] overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-zinc-100 dark:bg-[#0F0F13] overflow-hidden">
                      <ResilientImage
                        src={img.imageDataUrl}
                        alt={img.title}
                        fallbackTitle={img.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {img.title}
                        </p>
                        <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Guardada en este trabajo
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteGalleryImage(img.id)}
                        aria-label={`Eliminar imagen ${img.title}`}
                        className="p-1 text-zinc-400 hover:text-red-500 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {pendingProjectImages.map((img) => (
                  <div
                    key={img.id}
                    className="rounded-xl border border-orange-500/40 bg-orange-50/40 dark:bg-orange-500/5 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-zinc-100 dark:bg-[#0F0F13] overflow-hidden">
                      <ResilientImage
                        src={img.imageDataUrl}
                        alt={img.title}
                        fallbackTitle={img.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2.5 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={img.title}
                          onChange={(e) =>
                            setPendingProjectImages((prev) =>
                              prev.map((item) =>
                                item.id === img.id ? { ...item, title: e.target.value } : item
                              )
                            )
                          }
                          maxLength={FIELD_LIMITS.gallery.title}
                          placeholder="Título de la imagen"
                          className="flex-1 min-w-0 px-2 py-1 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2A2A33] rounded text-zinc-900 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPendingProjectImages((prev) =>
                              prev.filter((item) => item.id !== img.id)
                            )
                          }
                          aria-label="Quitar imagen pendiente"
                          className="p-1 text-zinc-400 hover:text-red-500 shrink-0 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="text-[10px] text-orange-600 dark:text-orange-400 font-medium">
                        Lista para guardar con el trabajo
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Optional Competencies */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Competencias desarrolladas (opcional)
            </label>
            <input
              type="text"
              value={competencies}
              onChange={(e) => setCompetencies(e.target.value)}
              maxLength={FIELD_LIMITS.project.competencies}
              placeholder="Opcional: diseño didáctico, evaluación formativa, uso crítico de tecnologías..."
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] rounded-lg text-zinc-950 dark:text-white focus:border-orange-500"
            />
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-orange-600"
              />
              <span>Visible en la página pública</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 text-sm text-zinc-600 dark:text-zinc-400 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving || isAiBusy}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? 'Guardando...'
                  : isAiBusy
                  ? 'Procesando con IA...'
                  : editingId
                  ? 'Guardar cambios'
                  : 'Publicar trabajo'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Reordering helper bar */}
      {filteredProjects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] text-xs text-zinc-600 dark:text-zinc-400">
          {canReorderCurrentList ? (
            <span className="inline-flex items-center gap-2">
              <GripVertical className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              <span>
                <strong className="text-zinc-900 dark:text-zinc-100">Orden manual activo:</strong>{' '}
                usá las flechas ↑ ↓ o arrastrá cada trabajo para definir cuál aparece primero en esta materia.
              </span>
            </span>
          ) : subjectFilter === 'todas' ? (
            <span>
              Elegí una materia en el filtro superior para ordenar sus trabajos prácticos (1°, 2°, 3°…) con flechas o arrastrando.
            </span>
          ) : subjectScopedProjects.length > 1 ? (
            <>
              <span>
                Para reordenar manualmente los trabajos de esta materia, activá el orden personalizado sin filtros.
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('Todas');
                  setResourceFilter('all');
                  setVisibilityFilter('todos');
                  setSortBy('custom');
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-orange-600 dark:text-orange-400 border border-orange-500/40 rounded-lg hover:bg-orange-600 hover:text-white transition-colors cursor-pointer"
              >
                <ArrowUp className="w-3 h-3" />
                <span>Activar orden manual</span>
              </button>
            </>
          ) : (
            <span>Esta materia tiene un solo trabajo cargado.</span>
          )}
        </div>
      )}

      {/* Compact Data Table / List of Projects */}
      <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
        {filteredProjects.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {hasActiveFilters
                ? 'No se encontraron trabajos con los filtros actuales.'
                : 'No hay trabajos en esta selección. Pulsa “Nuevo trabajo práctico” para agregar uno.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer filtros</span>
              </button>
            )}
          </div>
        ) : (
          filteredProjects.map((p, rowIdx) => {
            const subj = subjects.find((s) => s.id === p.subjectId);
            const projFiles = attachments.filter((a) => a.projectId === p.id);
            const projImagesCount = gallery.filter((g) => g.projectId === p.id).length;
            const rating = getProjectRatingSummary(p.id);
            const hasIllustrationCover = illustrationProjectIds.includes(p.id);
            const isRegeneratingThisRow = regeneratingRowId === p.id;
            const isDragTarget = dragOverProjectId === p.id && draggingProjectId !== p.id;
            return (
              <div
                key={p.id}
                draggable={canReorderCurrentList && !isReordering}
                onDragStart={(e) => {
                  if (!canReorderCurrentList) return;
                  setDraggingProjectId(p.id);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', p.id);
                }}
                onDragOver={(e) => {
                  if (!canReorderCurrentList || !draggingProjectId || draggingProjectId === p.id) {
                    return;
                  }
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverProjectId !== p.id) {
                    setDragOverProjectId(p.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverProjectId === p.id) {
                    setDragOverProjectId(null);
                  }
                }}
                onDrop={(e) => {
                  if (!canReorderCurrentList) return;
                  e.preventDefault();
                  void handleDropProjectOnRow(p.id);
                }}
                onDragEnd={() => {
                  setDraggingProjectId(null);
                  setDragOverProjectId(null);
                }}
                className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  isDragTarget ? 'bg-orange-500/10 ring-2 ring-inset ring-orange-500/60' : ''
                } ${draggingProjectId === p.id ? 'opacity-50' : ''}`}
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {canReorderCurrentList && (
                    <div className="flex flex-col items-center gap-0.5 shrink-0 pt-0.5">
                      <button
                        type="button"
                        disabled={rowIdx === 0 || isReordering}
                        onClick={() => void handleMoveProjectStep(p.id, -1)}
                        title="Subir en la lista"
                        aria-label={`Subir ${p.title} en la lista`}
                        className="p-1 rounded border border-zinc-200 dark:border-[#2A2A33] text-zinc-600 dark:text-zinc-300 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <span
                        title="Arrastrar para cambiar posición"
                        className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums cursor-grab active:cursor-grabbing select-none py-0.5"
                      >
                        <GripVertical className="w-3 h-3 text-zinc-400" />
                        <span>{rowIdx + 1}°</span>
                      </span>
                      <button
                        type="button"
                        disabled={rowIdx === filteredProjects.length - 1 || isReordering}
                        onClick={() => void handleMoveProjectStep(p.id, 1)}
                        title="Bajar en la lista"
                        aria-label={`Bajar ${p.title} en la lista`}
                        className="p-1 rounded border border-zinc-200 dark:border-[#2A2A33] text-zinc-600 dark:text-zinc-300 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  <div className="w-16 h-12 rounded-lg overflow-hidden border border-zinc-200 dark:border-[#27272F] bg-zinc-100 dark:bg-[#0F0F13] shrink-0 mt-0.5 relative">
                    {isRegeneratingThisRow ? (
                      <div className="w-full h-full flex items-center justify-center">
                        <Loader2 className="w-4 h-4 text-orange-500 animate-spin" />
                      </div>
                    ) : p.coverImage ? (
                      <ResilientImage
                        src={p.coverImage}
                        alt={p.title}
                        fallbackTitle={p.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-400">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                        {p.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{subj ? subj.name : 'General'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{formatShortDate(p.date)}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          p.published
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-zinc-500'
                        }
                      >
                        {p.published ? 'Público' : 'Oculto'}
                      </span>
                      {hasIllustrationCover && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            {p.coverImage ? 'Portada ilustrada' : 'Sin portada'}
                          </span>
                        </>
                      )}
                      {rating.count > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            <span>
                              {rating.average.toFixed(1)} ({rating.count})
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white truncate">
                      {p.title}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                      {[
                        p.videoUrl ? 'Video reproducible' : '',
                        projImagesCount > 0 ? `${projImagesCount} imagen(es)` : '',
                        projFiles.length > 0
                          ? `${projFiles.length} archivo(s): ${projFiles.map((f) => f.fileName).join(' · ')}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sin archivos ni video adjunto'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBatchUpdatingCovers || Boolean(regeneratingRowId)}
                    onClick={() => void handleRegenerateExistingProjectCover(p)}
                    title={
                      hasIllustrationCover
                        ? 'Reemplazar ilustración por portada realista con IA'
                        : 'Generar nueva portada realista con IA'
                    }
                    aria-label={`Generar portada realista para ${p.title}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      hasIllustrationCover
                        ? 'border-orange-500/50 text-orange-600 dark:text-orange-400 hover:bg-orange-600 hover:text-white hover:border-orange-600'
                        : 'border-zinc-200 dark:border-[#27272F] text-zinc-700 dark:text-zinc-300 hover:border-orange-500 hover:text-orange-600 dark:hover:text-orange-400'
                    }`}
                  >
                    {isRegeneratingThisRow ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>{hasIllustrationCover ? 'Portada realista' : 'Nueva portada'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSharingProjectId(p.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-600/10 border border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-600 hover:text-white hover:border-orange-600 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Compartir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleProjectPublished(p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-[#27272F] text-zinc-700 dark:text-zinc-300 hover:border-orange-500 whitespace-nowrap cursor-pointer"
                  >
                    {p.published ? (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Público</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Oculto</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    aria-label="Editar trabajo"
                    className="p-2 text-zinc-500 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(p.id)}
                    aria-label="Eliminar trabajo"
                    className="p-2 text-zinc-500 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {confirmDeleteId === p.id && (
                  <div className="w-full pt-3 border-t border-zinc-200 dark:border-[#27272F] flex items-center gap-3 text-xs">
                    <span className="text-orange-600 dark:text-orange-400 font-medium">
                      ¿Eliminar este trabajo y sus archivos adjuntos?
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProject(p.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1 text-white bg-red-600 rounded font-semibold cursor-pointer"
                    >
                      Sí, eliminar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="text-zinc-500 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {sharingProject && (
        <ShareProjectLinksModal
          project={sharingProject}
          subject={sharingSubject}
          onClose={() => setSharingProjectId(null)}
        />
      )}
    </div>
  );
};
