import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Palette,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import {
  AdminSection,
  FIELD_LIMITS,
  PedagogicalProject,
  PedagogicalReflection,
  PORTFOLIO_CATEGORIES,
  PortfolioCategory,
} from '../../types/portfolio';
import { formatLongDate, formatShortDate, todayIso } from '../../lib/dateUtils';
import { compressImageToDataUrl, downloadImageAsset } from '../../lib/fileUtils';
import {
  buildUnifiedShowcaseReflections,
  ShowcaseReflectionItem,
} from '../../lib/portfolioShowcase';
import { CompactSortMenu } from '../CompactSortMenu';
import { ResilientImage } from '../ResilientImage';
import {
  generateProjectArtworkWithAi,
  generateReflectionBriefNoteWithGemini,
  ImageGenerationStyle,
} from '../../lib/projectAiClient';
import { loadAiPreferences } from '../../lib/aiPreferences';
import { CloudflareQuotaWidget } from './CloudflareQuotaWidget';

interface AdminReflectionsManagerProps {
  initialSubjectId?: string;
  onJumpToSectionWithSubject?: (section: AdminSection, subjectId: string) => void;
}

const normalizeSearchText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

type AdminReflectionTypeFilter = 'todas' | 'imagenes' | 'texto' | 'destacadas';
type AdminReflectionVisibilityFilter = 'todas' | 'publicas' | 'privadas';
type AdminReflectionSort = 'featured' | 'date-desc' | 'date-asc' | 'title-asc';

const ADMIN_REFLECTION_SORT_OPTIONS = [
  { id: 'featured', label: 'Destacadas primero' },
  { id: 'date-desc', label: 'Más recientes' },
  { id: 'date-asc', label: 'Más antiguas' },
  { id: 'title-asc', label: 'Título A–Z' },
] as const;

export const AdminReflectionsManager: React.FC<AdminReflectionsManagerProps> = ({
  initialSubjectId = '',
  onJumpToSectionWithSubject,
}) => {
  const {
    subjects,
    projects,
    reflections,
    saveReflection,
    togglePinReflection,
    toggleReflectionPublished,
    deleteReflection,
    updateProjectReflection,
    toggleProjectPublished,
    pushToast,
  } = usePortfolio();

  const [subjectFilter, setSubjectFilter] = useState(initialSubjectId);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<AdminReflectionTypeFilter>('todas');
  const [visibilityFilter, setVisibilityFilter] =
    useState<AdminReflectionVisibilityFilter>('todas');
  const [sortBy, setSortBy] = useState<AdminReflectionSort>('featured');
  const [showForm, setShowForm] = useState(false);

  // Supports editing either a standalone reflection OR a reflection attached to a project
  const [editingStandalone, setEditingStandalone] = useState<PedagogicalReflection | null>(null);
  const [editingProjectRef, setEditingProjectRef] = useState<PedagogicalProject | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Form fields (always linked to a Materia and a Trabajo práctico)
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [projectId, setProjectId] = useState('');
  const [category, setCategory] = useState<PortfolioCategory>('Reflexiones');
  const [date, setDate] = useState(todayIso());
  const [tagsText, setTagsText] = useState('');
  const [content, setContent] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [pinned, setPinned] = useState(false);
  const [published, setPublished] = useState(true);
  const [reflectionAiStyle, setReflectionAiStyle] = useState<ImageGenerationStyle>('realistic');
  const [isGeneratingAiImage, setIsGeneratingAiImage] = useState(false);
  const [isGeneratingBriefNote, setIsGeneratingBriefNote] = useState(false);
  const [generatingNoteItemId, setGeneratingNoteItemId] = useState<string | null>(null);
  const [isBatchGeneratingNotes, setIsBatchGeneratingNotes] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const briefNoteSessionRef = useRef(0);
  const contentRef = useRef(content);
  const titleRef = useRef(title);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    setSubjectFilter(initialSubjectId);
  }, [initialSubjectId]);

  const reflectionMap = useMemo(
    () => new Map(reflections.map((r) => [r.id, r])),
    [reflections]
  );

  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  // Exact same unified reflection feed shown across the entire portfolio (including drafts/private in admin)
  const unifiedReflections = useMemo(
    () =>
      buildUnifiedShowcaseReflections(projects, reflections, subjects, undefined, {
        includeUnpublished: true,
      }),
    [projects, reflections, subjects]
  );

  // Only projects that have a linked subject (or allow resolving their subject)
  const projectsForSelectedSubject = useMemo(() => {
    if (!subjectId) return projects;
    return projects.filter((p) => p.subjectId === subjectId);
  }, [projects, subjectId]);

  const pickDefaultSubjectAndProject = (preferredSubjectId?: string) => {
    const targetSubj =
      preferredSubjectId && subjects.some((s) => s.id === preferredSubjectId)
        ? preferredSubjectId
        : projects.find((p) => Boolean(p.subjectId))?.subjectId || subjects[0]?.id || '';

    const matchingProjects = targetSubj
      ? projects.filter((p) => p.subjectId === targetSubj)
      : projects;

    const chosenProject = matchingProjects[0] || projects[0] || null;
    const resolvedSubject = chosenProject?.subjectId || targetSubj;

    return {
      defaultSubjectId: resolvedSubject,
      defaultProjectId: chosenProject?.id || '',
    };
  };

  const resetForm = () => {
    briefNoteSessionRef.current += 1;
    const { defaultSubjectId, defaultProjectId } = pickDefaultSubjectAndProject(
      subjectFilter || initialSubjectId
    );
    setEditingStandalone(null);
    setEditingProjectRef(null);
    setTitle('');
    titleRef.current = '';
    setSubjectId(defaultSubjectId);
    setProjectId(defaultProjectId);
    setCategory('Reflexiones');
    setDate(todayIso());
    setTagsText('');
    setContent('');
    contentRef.current = '';
    setImageDataUrl('');
    setPinned(false);
    setPublished(true);
    setIsGeneratingBriefNote(false);
    if (imageInputRef.current) imageInputRef.current.value = '';
  };

  const openNewForm = () => {
    if (subjects.length === 0 || projects.length === 0) {
      pushToast({
        title: 'Primero crea una materia y un trabajo práctico',
        description:
          'Toda reflexión debe estar vinculada a una materia y a un trabajo práctico.',
        tone: 'warning',
      });
      return;
    }
    resetForm();
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditItem = (item: ShowcaseReflectionItem) => {
    briefNoteSessionRef.current += 1;
    setIsGeneratingBriefNote(false);
    if (item.source === 'reflection') {
      const raw = reflectionMap.get(item.id);
      if (!raw) return;
      const linkedProj = raw.projectId ? projectMap.get(raw.projectId) : undefined;
      const resolvedSubj = raw.subjectId || linkedProj?.subjectId || '';
      setEditingStandalone(raw);
      setEditingProjectRef(null);
      setTitle(raw.title);
      titleRef.current = raw.title;
      setSubjectId(resolvedSubj);
      setProjectId(raw.projectId || '');
      setCategory(raw.category);
      setDate(raw.date || todayIso());
      setTagsText(raw.tags.join(', '));
      setContent(raw.content || '');
      contentRef.current = raw.content || '';
      setImageDataUrl(raw.imageDataUrl || '');
      setPinned(raw.pinned);
      setPublished(raw.published);
      setShowForm(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const rawProj = item.projectId ? projectMap.get(item.projectId) : undefined;
    if (!rawProj) return;
    setEditingStandalone(null);
    setEditingProjectRef(rawProj);
    setTitle(rawProj.title);
    titleRef.current = rawProj.title;
    setSubjectId(rawProj.subjectId || '');
    setProjectId(rawProj.id);
    setCategory(rawProj.category);
    setDate(rawProj.date || todayIso());
    setTagsText(rawProj.tags.join(', '));
    setContent(rawProj.learningObtained || '');
    contentRef.current = rawProj.learningObtained || '';
    setImageDataUrl(rawProj.learningImage || '');
    setPinned(false);
    setPublished(rawProj.published);
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubjectChange = (nextSubjectId: string) => {
    setSubjectId(nextSubjectId);
    const matching = projects.filter((p) => p.subjectId === nextSubjectId);
    if (matching.length > 0) {
      if (!matching.some((p) => p.id === projectId)) {
        setProjectId(matching[0].id);
      }
    } else {
      setProjectId('');
    }
  };

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    const matched = projectMap.get(nextProjectId);
    if (matched?.subjectId) {
      setSubjectId(matched.subjectId);
    }
  };

  const generateBriefNoteForFormImage = async (
    targetImageDataUrl: string,
    options?: { forceReplace?: boolean; replaceAutoTitle?: boolean; fallbackTitle?: string }
  ) => {
    if (!targetImageDataUrl.startsWith('data:image/')) {
      pushToast({
        title: 'Imagen no compatible para lectura automática',
        description: 'Subí una imagen JPG, PNG o WebP para que Gemini cree la nota breve.',
        tone: 'warning',
      });
      return;
    }

    const runId = ++briefNoteSessionRef.current;
    const linkedProj = projectId ? projectMap.get(projectId) : editingProjectRef || undefined;
    const subjName =
      subjects.find((s) => s.id === (subjectId || linkedProj?.subjectId))?.name || '';
    const maxLen = editingProjectRef
      ? FIELD_LIMITS.project.learningObtained
      : FIELD_LIMITS.reflection.content;

    setIsGeneratingBriefNote(true);
    try {
      const result = await generateReflectionBriefNoteWithGemini({
        imageDataUrl: targetImageDataUrl,
        title: options?.fallbackTitle || titleRef.current.trim(),
        subjectName: subjName,
        projectTitle: linkedProj?.title || '',
        projectSummary: linkedProj?.summary || '',
        category,
      });

      if (briefNoteSessionRef.current !== runId) return;

      if (result.briefNote && (options?.forceReplace || !contentRef.current.trim())) {
        const clamped = result.briefNote.slice(0, maxLen);
        setContent(clamped);
        contentRef.current = clamped;
      }

      if (
        result.suggestedTitle &&
        !editingProjectRef &&
        (options?.replaceAutoTitle || !titleRef.current.trim())
      ) {
        const clampedTitle = result.suggestedTitle.slice(0, FIELD_LIMITS.reflection.title);
        setTitle(clampedTitle);
        titleRef.current = clampedTitle;
      }

      pushToast({
        title: 'Nota breve creada con Gemini',
        description: 'Podés revisarla o editarla antes de guardar la reflexión.',
        tone: 'success',
      });
    } catch (error) {
      if (briefNoteSessionRef.current !== runId) return;
      pushToast({
        title: 'No se pudo generar la nota breve',
        description:
          error instanceof Error
            ? error.message
            : 'Podés escribir la nota manualmente en el recuadro.',
        tone: 'warning',
      });
    } finally {
      if (briefNoteSessionRef.current === runId) {
        setIsGeneratingBriefNote(false);
      }
    }
  };

  const handleReflectionImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 960, 0.8);
      setImageDataUrl(dataUrl);
      const hadTitleBefore = Boolean(titleRef.current.trim());
      const cleanFileTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      if (!hadTitleBefore && cleanFileTitle) {
        const clampedFileTitle = cleanFileTitle.slice(0, FIELD_LIMITS.reflection.title);
        setTitle(clampedFileTitle);
        titleRef.current = clampedFileTitle;
      }

      const shouldAutoFillNote =
        !contentRef.current.trim() || (!editingStandalone && !editingProjectRef);
      if (shouldAutoFillNote) {
        void generateBriefNoteForFormImage(dataUrl, {
          forceReplace: true,
          replaceAutoTitle: !hadTitleBefore,
          fallbackTitle: hadTitleBefore ? titleRef.current.trim() : cleanFileTitle,
        });
      } else {
        pushToast({
          title: 'Imagen de reflexión cargada',
          description: 'Si querés actualizar el texto según la nueva imagen, presioná "Crear nota con Gemini".',
          tone: 'success',
        });
      }
    } catch (error) {
      pushToast({
        title: 'No se pudo cargar la imagen',
        description: error instanceof Error ? error.message : 'Intenta con otra imagen.',
        tone: 'error',
      });
    } finally {
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleGenerateBriefNoteForExistingItem = async (
    item: ShowcaseReflectionItem,
    silent = false
  ): Promise<boolean> => {
    if (!item.imageDataUrl.startsWith('data:image/')) {
      if (!silent) {
        pushToast({
          title: 'Imagen no compatible',
          description: 'Solo se pueden leer automáticamente imágenes subidas en la reflexión.',
          tone: 'warning',
        });
      }
      return false;
    }

    const rawStandalone = item.source === 'reflection' ? reflectionMap.get(item.id) : null;
    const rawProject = item.projectId ? projectMap.get(item.projectId) : null;

    setGeneratingNoteItemId(item.id);
    try {
      const result = await generateReflectionBriefNoteWithGemini({
        imageDataUrl: item.imageDataUrl,
        title: item.title,
        subjectName: item.subjectName,
        projectTitle: item.projectTitle,
        projectSummary: rawProject?.summary || '',
        category: item.category,
      });

      if (rawStandalone) {
        await saveReflection(
          {
            title: rawStandalone.title,
            subjectId: rawStandalone.subjectId,
            projectId: rawStandalone.projectId,
            category: rawStandalone.category,
            date: rawStandalone.date,
            content: result.briefNote.slice(0, FIELD_LIMITS.reflection.content),
            imageDataUrl: rawStandalone.imageDataUrl,
            tags: rawStandalone.tags,
            pinned: rawStandalone.pinned,
            published: rawStandalone.published,
          },
          rawStandalone.id
        );
      } else if (rawProject) {
        await updateProjectReflection(rawProject.id, {
          learningObtained: result.briefNote.slice(0, FIELD_LIMITS.project.learningObtained),
          learningImage: rawProject.learningImage || item.imageDataUrl,
        });
      } else {
        return false;
      }

      if (!silent) {
        pushToast({
          title: 'Nota breve generada y guardada',
          description: `Se agregó la nota automática a «${item.title}».`,
          tone: 'success',
        });
      }
      return true;
    } catch (error) {
      if (!silent) {
        pushToast({
          title: 'No se pudo generar la nota breve',
          description: error instanceof Error ? error.message : 'Intenta nuevamente.',
          tone: 'error',
        });
      }
      return false;
    } finally {
      setGeneratingNoteItemId((prev) => (prev === item.id ? null : prev));
    }
  };

  const reflectionsMissingBriefNotes = useMemo(
    () =>
      unifiedReflections.filter(
        (item) => item.imageDataUrl.startsWith('data:image/') && !item.content.trim()
      ),
    [unifiedReflections]
  );

  const handleBatchGenerateMissingNotes = async () => {
    if (isBatchGeneratingNotes || reflectionsMissingBriefNotes.length === 0) return;
    setIsBatchGeneratingNotes(true);
    let updatedCount = 0;
    let failedCount = 0;
    try {
      for (const item of reflectionsMissingBriefNotes) {
        const ok = await handleGenerateBriefNoteForExistingItem(item, true);
        if (ok) updatedCount += 1;
        else failedCount += 1;
      }
      pushToast({
        title:
          updatedCount > 0
            ? `Se generaron ${updatedCount} nota(s) breve(s) con Gemini`
            : 'No se pudieron generar las notas',
        description:
          failedCount > 0
            ? `${failedCount} reflexión(es) no pudieron procesarse.`
            : 'Ya se muestran en las reflexiones públicas y en el panel.',
        tone: updatedCount > 0 ? 'success' : 'warning',
      });
    } finally {
      setIsBatchGeneratingNotes(false);
    }
  };

  const handleGenerateReflectionImageWithAi = async () => {
    const linkedProj = projectId ? projectMap.get(projectId) : editingProjectRef || undefined;
    const subjName = subjects.find((s) => s.id === (subjectId || linkedProj?.subjectId))?.name || '';
    if (!title.trim() && !content.trim() && !linkedProj?.title) {
      pushToast({
        title: 'Falta contexto para generar la imagen',
        description: 'Escribí un título o el texto de tu reflexión primero.',
        tone: 'warning',
      });
      return;
    }

    const aiPrefs = loadAiPreferences();
    setIsGeneratingAiImage(true);
    try {
      const generated = await generateProjectArtworkWithAi({
        mode: 'learning',
        style: reflectionAiStyle,
        title: title.trim() || linkedProj?.title || '',
        subjectName: subjName,
        category,
        summary: linkedProj?.summary || '',
        processDescription: linkedProj?.processDescription || '',
        learningObtained: content.trim(),
        currentCoverUrl: imageDataUrl,
        useFallbackOnly: reflectionAiStyle === 'realistic' && aiPrefs.coverEngine === 'catalog',
        steps: aiPrefs.fluxSteps,
      });
      setImageDataUrl(generated.imageUrl);
      pushToast({
        title:
          generated.provider === 'gemini-illustration'
            ? 'Ilustración de reflexión generada con Gemini'
            : 'Fotografía realista generada con Cloudflare AI',
        tone: 'success',
      });
    } catch (error) {
      pushToast({
        title:
          reflectionAiStyle === 'illustrative'
            ? 'No se pudo generar la ilustración con Gemini'
            : 'No se pudo generar la foto con Cloudflare AI',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsGeneratingAiImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (editingProjectRef) {
      if (!content.trim() && !imageDataUrl.trim()) {
        pushToast({
          title: 'Contenido requerido',
          description: 'Escribe una reflexión o sube una imagen de reflexión para este trabajo.',
          tone: 'warning',
        });
        return;
      }

      setIsSaving(true);
      try {
        await updateProjectReflection(editingProjectRef.id, {
          learningObtained: content.trim(),
          learningImage: imageDataUrl.trim(),
        });
        resetForm();
        setShowForm(false);
      } catch (error) {
        pushToast({
          title: 'No se pudo actualizar la reflexión del trabajo',
          description: error instanceof Error ? error.message : 'Intenta nuevamente.',
          tone: 'error',
        });
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (!subjectId || !projectId) {
      pushToast({
        title: 'Materia y trabajo práctico obligatorios',
        description:
          'Toda reflexión debe quedar enlazada a una materia y a un trabajo práctico.',
        tone: 'warning',
      });
      return;
    }

    const chosenProject = projectMap.get(projectId);
    const resolvedSubjectId = chosenProject?.subjectId || subjectId;
    if (!resolvedSubjectId) {
      pushToast({
        title: 'Selecciona una materia válida',
        description: 'Asocia la reflexión a una materia y un trabajo práctico.',
        tone: 'warning',
      });
      return;
    }

    if (!title.trim() || (!content.trim() && !imageDataUrl.trim())) {
      pushToast({
        title: 'Completa la reflexión',
        description: 'Ingresa un título y escribe tu reflexión o sube una imagen.',
        tone: 'warning',
      });
      return;
    }

    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, FIELD_LIMITS.reflection.maxTags);

    setIsSaving(true);
    try {
      await saveReflection(
        {
          subjectId: resolvedSubjectId,
          projectId,
          title: title.trim(),
          content: content.trim(),
          imageDataUrl: imageDataUrl.trim(),
          category,
          tags,
          pinned,
          published,
          date: date || todayIso(),
        },
        editingStandalone?.id
      );
      resetForm();
      setShowForm(false);
    } catch (error) {
      pushToast({
        title: 'No se pudo guardar la reflexión',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const subjectScoped = useMemo(() => {
    if (!subjectFilter) return unifiedReflections;
    return unifiedReflections.filter((r) => r.subjectId === subjectFilter);
  }, [unifiedReflections, subjectFilter]);

  const typeCounts = useMemo(
    () => ({
      todas: subjectScoped.length,
      imagenes: subjectScoped.filter(
        (r) => Boolean(r.imageDataUrl?.trim()) || r.category === 'Imágenes'
      ).length,
      texto: subjectScoped.filter((r) => !r.imageDataUrl?.trim()).length,
      destacadas: subjectScoped.filter((r) => r.pinned).length,
    }),
    [subjectScoped]
  );

  const visibleReflections = useMemo(() => {
    const q = normalizeSearchText(searchQuery.trim());
    const matches = subjectScoped.filter((r) => {
      if (
        typeFilter === 'imagenes' &&
        !r.imageDataUrl?.trim() &&
        r.category !== 'Imágenes'
      ) {
        return false;
      }
      if (typeFilter === 'texto' && Boolean(r.imageDataUrl?.trim())) return false;
      if (typeFilter === 'destacadas' && !r.pinned) return false;
      if (visibilityFilter === 'publicas' && !r.published) return false;
      if (visibilityFilter === 'privadas' && r.published) return false;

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
  }, [subjectScoped, typeFilter, visibilityFilter, searchQuery, sortBy]);

  const hasActiveFilters =
    Boolean(subjectFilter) ||
    searchQuery.trim().length > 0 ||
    typeFilter !== 'todas' ||
    visibilityFilter !== 'todas' ||
    sortBy !== 'featured';

  const resetFilters = () => {
    setSubjectFilter('');
    setSearchQuery('');
    setTypeFilter('todas');
    setVisibilityFilter('todas');
    setSortBy('featured');
  };

  const handleImageDownload = async (imageUrl: string, itemTitle: string) => {
    try {
      await downloadImageAsset(imageUrl, itemTitle);
    } catch (error) {
      pushToast({
        title: 'No se pudo descargar la imagen',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    }
  };

  const handleDeleteItem = async (item: ShowcaseReflectionItem) => {
    if (item.source === 'reflection') {
      await deleteReflection(item.id);
      setConfirmDeleteId(null);
      return;
    }
    if (item.projectId) {
      await updateProjectReflection(item.projectId, {
        learningObtained: '',
        learningImage: '',
      });
      setConfirmDeleteId(null);
    }
  };

  const isEditingAny = Boolean(editingStandalone || editingProjectRef);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
            Reflexiones Sincronizadas con Toda la App
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
            Reflexiones
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Muestra exactamente las mismas reflexiones visibles en Inicio, Reflexiones y Materias ({unifiedReflections.length} en total). Toda nueva reflexión queda enlazada a una materia y a un trabajo práctico.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {reflectionsMissingBriefNotes.length > 0 && (
            <button
              type="button"
              disabled={isBatchGeneratingNotes || Boolean(generatingNoteItemId)}
              onClick={() => void handleBatchGenerateMissingNotes()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-orange-700 dark:text-orange-300 bg-orange-500/10 hover:bg-orange-500/20 border border-orange-500/35 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {isBatchGeneratingNotes ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {isBatchGeneratingNotes
                  ? 'Creando notas con Gemini...'
                  : `Crear notas breves (${reflectionsMissingBriefNotes.length})`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (showForm && !isEditingAny) {
                setShowForm(false);
              } else {
                openNewForm();
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
          >
            {showForm && !isEditingAny ? (
              <>
                <X className="w-4 h-4" />
                <span>Cerrar formulario</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>Nueva reflexión</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Create / Edit Reflection Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
            <div>
              <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                {editingProjectRef
                  ? `Editar reflexión del trabajo (${editingProjectRef.code})`
                  : editingStandalone
                  ? 'Editar reflexión'
                  : 'Nueva reflexión vinculada a materia y trabajo práctico'}
              </h3>
              {editingProjectRef && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Los cambios en esta reflexión se sincronizan directamente con el trabajo práctico «{editingProjectRef.title}».
                </p>
              )}
            </div>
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

          {!editingProjectRef ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <label className="block sm:col-span-2">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Título *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.reflection.title}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ej: Lo que aprendí al diseñar mi secuencia didáctica"
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                  />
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

                <label className="block">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Materia *
                  </span>
                  <select
                    required
                    value={subjectId}
                    onChange={(e) => handleSubjectChange(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Selecciona una materia...</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} · {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block sm:col-span-2">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Trabajo práctico asociado *
                  </span>
                  <select
                    required
                    value={projectId}
                    onChange={(e) => handleProjectChange(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                  >
                    <option value="">
                      {projectsForSelectedSubject.length > 0
                        ? 'Selecciona un trabajo práctico...'
                        : 'Esta materia todavía no tiene trabajos prácticos'}
                    </option>
                    {projectsForSelectedSubject.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code} · {p.title}
                      </option>
                    ))}
                  </select>
                </label>

                {subjectId && projectsForSelectedSubject.length === 0 && (
                  <div className="sm:col-span-3 px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300">
                    <span>
                      Esta materia aún no tiene un trabajo práctico cargado. Crea primero el trabajo para enlazar esta reflexión.
                    </span>
                    {onJumpToSectionWithSubject && (
                      <button
                        type="button"
                        onClick={() => onJumpToSectionWithSubject('trabajos', subjectId)}
                        className="font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        Ir a Trabajos y Archivos →
                      </button>
                    )}
                  </div>
                )}

                <label className="block">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Categoría
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PortfolioCategory)}
                    className="w-full px-3 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                  >
                    {PORTFOLIO_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block sm:col-span-2">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Etiquetas (separadas por coma)
                  </span>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="Ej: Práctica docente, Evaluación formativa, Aula"
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500"
                  />
                </label>
              </div>
            </>
          ) : (
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-zinc-950 dark:text-white">
                  {editingProjectRef.code} · {editingProjectRef.title}
                </p>
                <p className="text-zinc-500 dark:text-zinc-400">
                  Materia:{' '}
                  {subjects.find((s) => s.id === editingProjectRef.subjectId)?.name || 'Sin materia'}{' '}
                  · Fecha: {formatShortDate(editingProjectRef.date)}
                </p>
              </div>
              {onJumpToSectionWithSubject && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToSectionWithSubject('trabajos', editingProjectRef.subjectId)
                  }
                  className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  <span>Ver trabajo completo</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Optional Reflection Image Upload + AI Generation (Cloudflare Realistic or Gemini Illustrative) */}
          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] space-y-3">
            <div>
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Imagen de reflexión (opcional · subir o generar con IA)
              </span>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                Usá <strong className="text-zinc-700 dark:text-zinc-200">Foto realista (Cloudflare)</strong> o <strong className="text-zinc-700 dark:text-zinc-200">Ilustración (Gemini)</strong> sin gastar cupo de Cloudflare.
              </p>
            </div>

            <CloudflareQuotaWidget
              compact
              contextLabel="Reflexiones"
              illustrativeActive={reflectionAiStyle === 'illustrative'}
              onSwitchToIllustrative={() => setReflectionAiStyle('illustrative')}
            />

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="group"
                aria-label="Motor IA para imagen de reflexión"
                className="inline-flex items-center p-1 rounded-lg bg-zinc-100 dark:bg-[#1B1B22] border border-zinc-200 dark:border-[#2A2A35]"
              >
                <button
                  type="button"
                  onClick={() => setReflectionAiStyle('realistic')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    reflectionAiStyle === 'realistic'
                      ? 'bg-orange-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Foto realista · Cloudflare</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReflectionAiStyle('illustrative')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    reflectionAiStyle === 'illustrative'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>Ilustración · Gemini</span>
                </button>
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleReflectionImageSelect}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isGeneratingAiImage}
                  onClick={() => void handleGenerateReflectionImageWithAi()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50 ${
                    reflectionAiStyle === 'illustrative'
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-orange-600 hover:bg-orange-500'
                  }`}
                >
                  {isGeneratingAiImage ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : reflectionAiStyle === 'illustrative' ? (
                    <Palette className="w-3.5 h-3.5" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isGeneratingAiImage
                      ? 'Generando...'
                      : reflectionAiStyle === 'illustrative'
                      ? 'Generar ilustración (Gemini)'
                      : 'Generar foto (Cloudflare)'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33] hover:border-orange-500 rounded-lg transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{imageDataUrl ? 'Cambiar' : 'Subir imagen'}</span>
                </button>

                {imageDataUrl && (
                  <button
                    type="button"
                    onClick={() => setImageDataUrl('')}
                    className="text-xs font-semibold text-zinc-500 hover:text-red-500 cursor-pointer px-1.5"
                  >
                    Quitar
                  </button>
                )}
              </div>
            </div>

            {(imageDataUrl || isGeneratingAiImage) && (
              <div className="flex items-center gap-4 p-3 rounded-xl bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2A2A33]">
                {isGeneratingAiImage ? (
                  <div className="w-24 h-18 rounded-lg bg-zinc-200/70 dark:bg-zinc-900 flex items-center justify-center shrink-0">
                    <Loader2 className="w-5 h-5 text-orange-500 animate-spin" />
                  </div>
                ) : (
                  <ResilientImage
                    src={imageDataUrl}
                    alt="Vista previa de reflexión"
                    fallbackTitle={title || 'Reflexión'}
                    className="w-24 h-18 object-cover rounded-lg bg-zinc-200 dark:bg-zinc-900 shrink-0"
                  />
                )}
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  {isGeneratingAiImage
                    ? reflectionAiStyle === 'illustrative'
                      ? 'Generando ilustración editorial vectorial con Gemini...'
                      : 'Generando fotografía realista en Cloudflare Workers AI...'
                    : 'Esta imagen se mostrará en la sección Reflexiones (y en el trabajo vinculado), con vista ampliada y botón de descarga.'}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="admin-reflection-content"
                className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Nota breve de la reflexión {imageDataUrl ? '(creada automáticamente con Gemini al subir imagen)' : '*'}
              </label>

              {imageDataUrl.startsWith('data:image/') && (
                <button
                  type="button"
                  disabled={isGeneratingBriefNote || isGeneratingAiImage}
                  onClick={() =>
                    void generateBriefNoteForFormImage(imageDataUrl, {
                      forceReplace: true,
                      replaceAutoTitle: !title.trim(),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 border border-orange-500/40 rounded-md hover:bg-orange-600 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingBriefNote ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>
                    {isGeneratingBriefNote
                      ? 'Generando nota con Gemini...'
                      : content.trim()
                      ? 'Regenerar nota con Gemini'
                      : 'Crear nota con Gemini'}
                  </span>
                </button>
              )}
            </div>

            <textarea
              id="admin-reflection-content"
              rows={4}
              required={!imageDataUrl}
              maxLength={
                editingProjectRef
                  ? FIELD_LIMITS.project.learningObtained
                  : FIELD_LIMITS.reflection.content
              }
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                isGeneratingBriefNote
                  ? 'Gemini está leyendo tu reflexión para redactar una nota breve...'
                  : 'Al subir una imagen de reflexión, Gemini redacta automáticamente una nota breve aquí (puedes editarla cuando quieras)...'
              }
              className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#1B1B21] border border-zinc-200 dark:border-[#2D2D37] rounded-lg text-zinc-950 dark:text-zinc-100 focus:outline-none focus:border-orange-500 leading-relaxed"
            />
          </div>

          <div className="pt-3 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-4">
            {!editingProjectRef ? (
              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(e) => setPublished(e.target.checked)}
                    className="accent-orange-600 w-4 h-4"
                  />
                  <span>Visible en el sitio público</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="accent-orange-600 w-4 h-4"
                  />
                  <span>Destacar al inicio</span>
                </label>
              </div>
            ) : (
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                La visibilidad de esta reflexión sigue el estado de publicación de su trabajo práctico ({editingProjectRef.published ? 'Publicado' : 'Borrador'}).
              </span>
            )}

            <button
              type="submit"
              disabled={isSaving || (!editingProjectRef && (!subjectId || !projectId))}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSaving
                ? 'Guardando...'
                : editingProjectRef
                ? 'Actualizar reflexión del trabajo'
                : editingStandalone
                ? 'Actualizar reflexión'
                : 'Guardar reflexión'}
            </button>
          </div>
        </form>
      )}

      {/* Compact Expanded Search + Icon Sort + Subtle Filter Buttons */}
      <section
        aria-label="Buscar, filtrar y ordenar reflexiones"
        className="pb-4 border-b border-zinc-200 dark:border-[#27272F] space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar reflexiones por título, contenido, materia o trabajo..."
              aria-label="Buscar reflexiones"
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
            aria-label="Filtrar reflexiones por materia"
            className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-lg text-zinc-800 dark:text-zinc-200 focus:border-orange-500 min-h-[36px] max-w-[220px] cursor-pointer"
          >
            <option value="">Todas las materias</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>

          <CompactSortMenu
            value={sortBy}
            defaultValue="featured"
            options={ADMIN_REFLECTION_SORT_OPTIONS}
            onChange={setSortBy}
            ariaLabel="Ordenar reflexiones"
          />

          <div className="flex items-center gap-2.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
            <span>
              <strong className="text-zinc-900 dark:text-white">
                {visibleReflections.length}
              </strong>{' '}
              de {unifiedReflections.length}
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
            aria-label="Filtrar por tipo de reflexión"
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
                { id: 'privadas', label: 'Privadas' },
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

      {/* Unified Reflections List (Exact match with entire app) */}
      <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y divide-zinc-200 dark:divide-[#27272F]">
        {visibleReflections.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              No hay reflexiones con estos criterios
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {hasActiveFilters
                ? 'Ajusta la búsqueda o restablece los filtros activos.'
                : 'Crea una nueva reflexión enlazada a una materia y a un trabajo práctico.'}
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
          visibleReflections.map((item) => {
            const rawStandalone = item.source === 'reflection' ? reflectionMap.get(item.id) : null;
            const rawProject = item.projectId ? projectMap.get(item.projectId) : null;

            return (
              <article key={item.id} className="p-5 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        {item.subjectName || 'Sin materia asignada'}
                      </span>
                      {item.projectTitle && (
                        <>
                          <span className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                            {item.projectCode ? `${item.projectCode} · ` : ''}
                            {item.projectTitle}
                          </span>
                        </>
                      )}
                      <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatLongDate(item.date)}
                      </span>
                      <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span className="text-zinc-500 dark:text-zinc-400">
                        {item.source === 'project' ? 'Integrada en trabajo' : 'Entrada propia'}
                      </span>
                      {item.pinned && (
                        <>
                          <span className="text-zinc-400 dark:text-zinc-600">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            Destacada
                          </span>
                        </>
                      )}
                      <span className="text-zinc-400 dark:text-zinc-600">·</span>
                      <span
                        className={
                          item.published
                            ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }
                      >
                        {item.published ? 'Pública' : 'Privada'}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-1">
                      {item.title}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 shrink-0">
                    {item.imageDataUrl.startsWith('data:image/') && (
                      <button
                        type="button"
                        disabled={
                          generatingNoteItemId === item.id || isBatchGeneratingNotes
                        }
                        onClick={() => void handleGenerateBriefNoteForExistingItem(item)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {generatingNoteItemId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {generatingNoteItemId === item.id
                            ? 'Creando nota...'
                            : item.content.trim()
                            ? 'Actualizar nota (Gemini)'
                            : 'Crear nota (Gemini)'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditItem(item)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>

                    {rawStandalone && (
                      <button
                        type="button"
                        onClick={() => togglePinReflection(rawStandalone)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                          rawStandalone.pinned
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span>{rawStandalone.pinned ? 'Quitar destaque' : 'Destacar'}</span>
                      </button>
                    )}

                    {rawStandalone ? (
                      <button
                        type="button"
                        onClick={() => toggleReflectionPublished(rawStandalone)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        {rawStandalone.published ? (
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
                    ) : rawProject ? (
                      <button
                        type="button"
                        onClick={() => toggleProjectPublished(rawProject)}
                        title="Cambia la visibilidad del trabajo práctico vinculado"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        {rawProject.published ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Ocultar trabajo</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Publicar trabajo</span>
                          </>
                        )}
                      </button>
                    ) : null}

                    {item.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => void handleImageDownload(item.imageDataUrl, item.title)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar</span>
                      </button>
                    )}

                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDeleteItem(item)}
                          className="text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                        >
                          {item.source === 'project' ? 'Quitar reflexión' : 'Sí, borrar'}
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
                        aria-label={
                          item.source === 'project'
                            ? 'Quitar reflexión del trabajo'
                            : 'Eliminar reflexión'
                        }
                        className="p-1 text-zinc-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {item.imageDataUrl && (
                  <div className="max-w-md rounded-xl overflow-hidden border border-zinc-200 dark:border-[#27272F] bg-zinc-100 dark:bg-[#1B1B21]">
                    <ResilientImage
                      src={item.imageDataUrl}
                      alt={item.title}
                      fallbackTitle={item.title}
                      className="w-full max-h-64 object-cover"
                    />
                  </div>
                )}

                {item.content && (
                  <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                    {item.content}
                  </p>
                )}

                {item.tags.length > 0 && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Etiquetas: {item.tags.join(' · ')}
                  </p>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
