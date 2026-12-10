import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  Images,
  MessageSquare,
  Send,
  Star,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  COMMENT_ROLES,
  compareProjectsByOrder,
  FIELD_LIMITS,
  GalleryImage,
  PedagogicalProject,
  ProjectAttachment,
  Subject,
} from '../types/portfolio';
import { formatLongDate, formatShortDate } from '../lib/dateUtils';
import { downloadImageAsset, formatBytes } from '../lib/fileUtils';
import { parseEmbeddableVideoUrl } from '../lib/videoUtils';
import { PdfCanvasViewer } from './PdfCanvasViewer';
import { WordDocumentViewer } from './WordDocumentViewer';
import { ZoomableImage } from './ZoomableImage';
import { ResilientImage } from './ResilientImage';
import { FeedbackNudge } from './FeedbackNudge';

interface ProjectDetailViewProps {
  project: PedagogicalProject;
  backLabel: string;
  onBack: () => void;
  onSelectProject: (project: PedagogicalProject) => void;
  onSelectSubject?: (subject: Subject) => void;
}

interface SidebarImageItem {
  id: string;
  title: string;
  caption: string;
  date: string;
  imageDataUrl: string;
  scope: 'trabajo' | 'materia';
  subjectName: string;
  projectCode: string;
  projectTitle: string;
}

interface UnifiedSidebarReflection {
  id: string;
  title: string;
  content: string;
  imageDataUrl: string;
  date: string;
  scopeLabel: string;
  subjectName: string;
  projectCode: string;
  projectTitle: string;
}

const formatCommentTimestamp = (ms: number): string => {
  if (!ms) return 'Recién';
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
};

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  project,
  backLabel,
  onBack,
  onSelectProject,
  onSelectSubject,
}) => {
  const {
    isAdmin,
    subjects,
    projects,
    attachments,
    gallery,
    reflections,
    downloadAttachment,
    getAttachmentBlob,
    getProjectRatingSummary,
    rateProject,
    getProjectComments,
    addProjectComment,
    deleteProjectComment,
    pushToast,
  } = usePortfolio();

  const subject = subjects.find((s) => s.id === project.subjectId);

  // Ordered sequence of activities for Previous / Next navigation:
  // Primary scope: activities within the same subject ordered by the admin's custom order.
  // Fallback scope: if the activity has no subject or is the only activity in its subject,
  // traverse all visible portfolio activities grouped by subject order and project order.
  const navigationContext = useMemo(() => {
    const isVisible = (p: PedagogicalProject) => p.published || isAdmin;
    const sameSubjectList = project.subjectId
      ? projects
          .filter((p) => isVisible(p) && p.subjectId === project.subjectId)
          .sort(compareProjectsByOrder)
      : [];

    if (sameSubjectList.length > 1) {
      const currentIndex = sameSubjectList.findIndex((p) => p.id === project.id);
      return {
        scope: 'subject' as const,
        scopeLabel: subject?.name || 'Esta materia',
        list: sameSubjectList,
        currentIndex,
        prevProject: currentIndex > 0 ? sameSubjectList[currentIndex - 1] : null,
        nextProject:
          currentIndex >= 0 && currentIndex < sameSubjectList.length - 1
            ? sameSubjectList[currentIndex + 1]
            : null,
      };
    }

    const subjectOrderMap = new Map<string, number>();
    subjects.forEach((s, idx) => subjectOrderMap.set(s.id, s.order ?? idx));

    const allVisible = projects
      .filter(isVisible)
      .sort((a, b) => {
        const subA = subjectOrderMap.get(a.subjectId) ?? Number.MAX_SAFE_INTEGER;
        const subB = subjectOrderMap.get(b.subjectId) ?? Number.MAX_SAFE_INTEGER;
        if (subA !== subB) return subA - subB;
        return compareProjectsByOrder(a, b);
      });

    const currentIndex = allVisible.findIndex((p) => p.id === project.id);
    return {
      scope: 'portfolio' as const,
      scopeLabel: subject?.name || 'Todas las actividades',
      list: allVisible,
      currentIndex,
      prevProject: currentIndex > 0 ? allVisible[currentIndex - 1] : null,
      nextProject:
        currentIndex >= 0 && currentIndex < allVisible.length - 1
          ? allVisible[currentIndex + 1]
          : null,
    };
  }, [projects, subjects, project.id, project.subjectId, subject?.name, isAdmin]);

  const projectFiles = useMemo(
    () => attachments.filter((a) => a.projectId === project.id),
    [attachments, project.id]
  );

  const pdfFiles = useMemo(
    () => projectFiles.filter((a) => a.fileKind === 'pdf' || a.fileKind === 'word'),
    [projectFiles]
  );

  const parsedVideo = useMemo(
    () => parseEmbeddableVideoUrl(project.videoUrl),
    [project.videoUrl]
  );

  const [selectedPdfId, setSelectedPdfId] = useState<string>(() => pdfFiles[0]?.id || '');
  const [activePdfBlob, setActivePdfBlob] = useState<Blob | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Star rating hover/saving state
  const [hoverStar, setHoverStar] = useState<number>(0);
  const [isRating, setIsRating] = useState(false);
  const ratingSummary = getProjectRatingSummary(project.id);
  const commentsSectionRef = useRef<HTMLElement>(null);

  // Lightbox for sidebar images & reflection images
  const [lightboxImage, setLightboxImage] = useState<SidebarImageItem | null>(null);

  // Public comments form state (mandatory Nombre + Apellido, optional Rol o cargo)
  const projectComments = getProjectComments(project.id);
  const [commentFirstName, setCommentFirstName] = useState('');
  const [commentLastName, setCommentLastName] = useState('');
  const [commentRole, setCommentRole] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [commentFormError, setCommentFormError] = useState<string | null>(null);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  // Keep selectedPdfId in sync if project or pdfFiles change
  useEffect(() => {
    if (pdfFiles.length === 0) {
      setSelectedPdfId('');
      return;
    }
    if (!pdfFiles.some((f) => f.id === selectedPdfId)) {
      setSelectedPdfId(pdfFiles[0].id);
    }
  }, [pdfFiles, selectedPdfId]);

  const activePdfAttachment = useMemo(
    () => pdfFiles.find((f) => f.id === selectedPdfId) || null,
    [pdfFiles, selectedPdfId]
  );

  // Load selected PDF binary Blob for canvas rendering + open-in-tab link
  useEffect(() => {
    let cancelled = false;

    if (!activePdfAttachment) {
      setActivePdfBlob(null);
      setIsLoadingPdf(false);
      setPdfError(null);
      return;
    }

    const loadPdfBlob = async () => {
      setIsLoadingPdf(true);
      setPdfError(null);
      setActivePdfBlob(null);
      try {
        const blob = await getAttachmentBlob(activePdfAttachment);
        if (!cancelled) {
          setActivePdfBlob(blob);
        }
      } catch (error) {
        if (!cancelled) {
          setActivePdfBlob(null);
          setPdfError(
            error instanceof Error
              ? error.message
              : 'No se pudo cargar el documento en el visor.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPdf(false);
        }
      }
    };

    void loadPdfBlob();

    return () => {
      cancelled = true;
    };
  }, [activePdfAttachment, getAttachmentBlob]);

  // Escape key closes lightbox if open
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

  // Horizontal images carousel below the document
  const imagesTrackRef = useRef<HTMLDivElement>(null);
  const scrollImages = (direction: 1 | -1) => {
    const track = imagesTrackRef.current;
    if (!track) return;
    const firstCard = track.firstElementChild as HTMLElement | null;
    const step = firstCard ? firstCard.offsetWidth + 16 : track.clientWidth * 0.8;
    track.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  // Images of this work only (excluding cover image & learning reflection image)
  const sidebarImages = useMemo<SidebarImageItem[]>(() => {
    const list: SidebarImageItem[] = [];
    const seenUrls = new Set<string>();
    if (project.learningImage) {
      seenUrls.add(project.learningImage);
    }
    if (project.coverImage) {
      seenUrls.add(project.coverImage);
    }

    const projectGallery = gallery.filter(
      (g: GalleryImage) => g.published && g.projectId === project.id
    );
    for (const img of projectGallery) {
      if (!seenUrls.has(img.imageDataUrl)) {
        seenUrls.add(img.imageDataUrl);
        list.push({
          id: img.id,
          title: img.title,
          caption: img.caption,
          date: img.date,
          imageDataUrl: img.imageDataUrl,
          scope: 'trabajo',
          subjectName: subject?.name || 'Portafolio general',
          projectCode: project.code,
          projectTitle: project.title,
        });
      }
    }


    // Only images uploaded for this work: images of other works of the same
    // subject belong to those works and are not shown here.
    return list;
  }, [
    gallery,
    subject?.name,
    project.coverImage,
    project.learningImage,
    project.id,
    project.code,
    project.title,
  ]);

  // Unified Reflexiones list for the right sidebar
  const unifiedSidebarReflections = useMemo<UnifiedSidebarReflection[]>(() => {
    const list: UnifiedSidebarReflection[] = [];
    const seenImages = new Set<string>();

    if (project.learningImage || project.learningObtained.trim()) {
      if (project.learningImage) {
        seenImages.add(project.learningImage);
      }
      list.push({
        id: `work-reflection-${project.id}`,
        title: project.title,
        content: project.learningObtained.trim(),
        imageDataUrl: project.learningImage || '',
        date: project.date,
        scopeLabel: 'Sobre este trabajo',
        subjectName: subject?.name || 'Portafolio general',
        projectCode: project.code,
        projectTitle: project.title,
      });
    }

    const direct = reflections.filter(
      (r) => r.published && r.projectId === project.id
    );
    const fromSubject = project.subjectId
      ? reflections.filter(
          (r) =>
            r.published &&
            r.subjectId === project.subjectId &&
            r.projectId !== project.id
        )
      : [];

    const appendReflection = (
      item: (typeof reflections)[number],
      scopeLabel: string
    ) => {
      const img = item.imageDataUrl || '';
      if (img && seenImages.has(img)) return;
      if (img) seenImages.add(img);
      if (!img && !item.content.trim()) return;
      const linkedProj = item.projectId
        ? projects.find((p) => p.id === item.projectId)
        : undefined;
      list.push({
        id: item.id,
        title: item.title,
        content: item.content.trim(),
        imageDataUrl: img,
        date: item.date,
        scopeLabel,
        subjectName: subject?.name || 'Portafolio general',
        projectCode: linkedProj?.code || '',
        projectTitle: linkedProj?.title || '',
      });
    };

    for (const item of direct) {
      appendReflection(item, 'Sobre este trabajo');
    }
    for (const item of fromSubject) {
      appendReflection(item, 'De la materia');
    }

    return list;
  }, [
    reflections,
    projects,
    subject?.name,
    project.id,
    project.code,
    project.subjectId,
    project.title,
    project.date,
    project.learningImage,
    project.learningObtained,
  ]);

  const handleDownload = async (att: ProjectAttachment) => {
    setDownloadingId(att.id);
    try {
      await downloadAttachment(att);
    } finally {
      setDownloadingId(null);
    }
  };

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

  const handleStarClick = async (stars: number) => {
    if (isRating) return;
    setIsRating(true);
    try {
      await rateProject(project.id, stars);
    } catch (error) {
      pushToast({
        title: 'No se pudo registrar la calificación',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setIsRating(false);
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const first = commentFirstName.trim();
    const last = commentLastName.trim();
    const role = commentRole.trim();
    const body = commentBody.trim();

    if (first.length < 2) {
      setCommentFormError('Ingresá tu nombre (al menos 2 caracteres).');
      return;
    }
    if (last.length < 2) {
      setCommentFormError('Ingresá tu apellido (al menos 2 caracteres).');
      return;
    }
    if (!role) {
      setCommentFormError('Elegí tu rol para publicar el comentario.');
      return;
    }
    if (body.length < 3) {
      setCommentFormError('Escribí un comentario antes de publicar.');
      return;
    }

    setCommentFormError(null);
    setIsSubmittingComment(true);
    try {
      await addProjectComment({
        projectId: project.id,
        firstName: first,
        lastName: last,
        authorRole: role,
        content: body,
      });
      setCommentFirstName('');
      setCommentLastName('');
      setCommentRole('');
      setCommentBody('');
    } catch (error) {
      setCommentFormError(
        error instanceof Error ? error.message : 'No se pudo publicar el comentario.'
      );
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    setDeletingCommentId(commentId);
    try {
      await deleteProjectComment(commentId);
      setConfirmDeleteCommentId(null);
    } catch (error) {
      pushToast({
        title: 'No se pudo eliminar el comentario',
        description: error instanceof Error ? error.message : 'Intenta nuevamente.',
        tone: 'error',
      });
    } finally {
      setDeletingCommentId(null);
    }
  };

  const displayedStars = hoverStar || ratingSummary.userStars || Math.round(ratingSummary.average);

  const prevSubject = navigationContext.prevProject
    ? subjects.find((s) => s.id === navigationContext.prevProject?.subjectId)
    : undefined;
  const nextSubject = navigationContext.nextProject
    ? subjects.find((s) => s.id === navigationContext.nextProject?.subjectId)
    : undefined;

  return (
    <article aria-labelledby="project-detail-title" className="space-y-8">
      {/* Top Breadcrumb / Back Navigation Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-[#27272F]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer min-h-[40px]"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">{backLabel}</span>
          </button>

          {subject && onSelectSubject && backLabel !== `Volver a ${subject.name}` && (
            <>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
                /
              </span>
              <button
                type="button"
                onClick={() => onSelectSubject(subject)}
                className="text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors truncate cursor-pointer min-h-[40px]"
              >
                {subject.name}
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
          {navigationContext.list.length > 1 && navigationContext.currentIndex >= 0 && (
            <span>
              Actividad{' '}
              <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                {navigationContext.currentIndex + 1}
              </strong>{' '}
              de{' '}
              <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                {navigationContext.list.length}
              </strong>
            </span>
          )}

          {ratingSummary.count > 0 && (
            <span className="inline-flex items-center gap-1.5 font-mono text-amber-600 dark:text-amber-400">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span>{ratingSummary.average.toFixed(1)}</span>
              <span className="text-zinc-500 dark:text-zinc-400">
                ({ratingSummary.count})
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Editorial Activity Header */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
            {project.code}
          </span>
          {subject && (
            <>
              <span aria-hidden="true">·</span>
              {onSelectSubject ? (
                <button
                  type="button"
                  onClick={() => onSelectSubject(subject)}
                  className="font-medium text-zinc-800 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                >
                  {subject.name}
                </button>
              ) : (
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  {subject.name}
                </span>
              )}
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{project.category}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{formatLongDate(project.date)}</span>
        </div>

        <h1
          id="project-detail-title"
          className="font-display text-3xl sm:text-4xl font-bold text-zinc-950 dark:text-white leading-tight tracking-tight text-balance max-w-4xl"
        >
          {project.title}
        </h1>

        {project.tags.length > 0 && (
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {project.tags.join(' · ')}
          </p>
        )}
      </header>

      {/* Main Split Body: Left PDF/Video/Process/Comments | Right Rating, Reflections & Images */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT / MAIN COLUMN */}
        <div className="lg:col-span-8 space-y-7 min-w-0">
          {/* Embedded Video Player (YouTube / Google Drive) */}
          {parsedVideo.valid && parsedVideo.embedUrl && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3 bg-zinc-100/80 dark:bg-[#191920] border-b border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Video className="w-4 h-4 text-orange-500 shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    Video · {parsedVideo.providerLabel}
                  </span>
                </div>
                {parsedVideo.originalUrl && (
                  <a
                    href={parsedVideo.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 transition-colors shrink-0"
                  >
                    <span>Abrir en {parsedVideo.providerLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              <div className="aspect-video w-full bg-black">
                <iframe
                  src={parsedVideo.embedUrl}
                  title={`Video de ${project.title}`}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            </section>
          )}

          {/* Continuous Canvas PDF Viewer with Zoom, Open in New Tab & Download */}
          {pdfFiles.length > 0 ? (
            <section className="space-y-2.5">
              {pdfFiles.length > 1 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                  <label
                    htmlFor={`pdf-select-${project.id}`}
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300 shrink-0"
                  >
                    Documento a visualizar ({pdfFiles.length})
                  </label>
                  <select
                    id={`pdf-select-${project.id}`}
                    value={selectedPdfId ?? ''}
                    onChange={(e) => setSelectedPdfId(e.target.value)}
                    className="w-full min-w-0 px-3.5 py-2.5 text-sm bg-white dark:bg-[#141418] border border-zinc-300 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 cursor-pointer min-h-[42px]"
                  >
                    {pdfFiles.map((pdf, idx) => (
                      <option key={pdf.id} value={pdf.id}>
                        {idx + 1}. {pdf.fileName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activePdfAttachment?.fileKind === 'word' ? (
                <WordDocumentViewer
                  docBlob={activePdfBlob}
                  fileName={activePdfAttachment.fileName}
                  fileMeta={formatBytes(activePdfAttachment.sizeBytes)}
                  isLoadingSource={isLoadingPdf}
                  sourceError={pdfError}
                  onDownload={() => void handleDownload(activePdfAttachment)}
                  isDownloading={downloadingId === activePdfAttachment.id}
                />
              ) : (
                <PdfCanvasViewer
                  pdfBlob={activePdfBlob}
                  fileName={activePdfAttachment?.fileName || 'Documento PDF'}
                  fileMeta={
                    activePdfAttachment ? formatBytes(activePdfAttachment.sizeBytes) : undefined
                  }
                  isLoadingSource={isLoadingPdf}
                  sourceError={pdfError}
                  defaultExpanded
                  hideExpandToggle
                  onDownload={
                    activePdfAttachment
                      ? () => void handleDownload(activePdfAttachment)
                      : undefined
                  }
                  isDownloading={
                    Boolean(activePdfAttachment && downloadingId === activePdfAttachment.id)
                  }
                />
              )}
            </section>
          ) : !parsedVideo.valid || projectFiles.length > 0 ? (
            <div className="bg-white dark:bg-[#141418] border border-dashed border-zinc-300 dark:border-[#2E2E38] rounded-2xl p-6 text-center space-y-1.5">
              <FileText className="w-6 h-6 text-orange-500 mx-auto" />
              <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                {projectFiles.length > 0
                  ? 'Esta producción contiene archivos Word descargables'
                  : 'Esta producción todavía no tiene un documento PDF adjunto'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {projectFiles.length > 0
                  ? 'Puedes descargar los archivos Word en la lista de archivos de esta producción.'
                  : 'Cuando este trabajo incluya un documento PDF se mostrará aquí listo para leer en pantalla.'}
              </p>
            </div>
          ) : null}
        </div>

        {/* RIGHT SIDEBAR: Reflexiones + archivos */}
        <aside className="lg:col-span-4 space-y-6 min-w-0">
          {/* Single Unified Reflexiones Panel */}
          <section className="bg-white dark:bg-[#141418] border border-orange-500/35 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-orange-500 shrink-0" />
                <h2 className="font-display text-base font-bold text-orange-600 dark:text-orange-400">
                  Reflexiones
                </h2>
              </div>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {unifiedSidebarReflections.length}
              </span>
            </div>

            {unifiedSidebarReflections.length === 0 ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                No hay reflexiones vinculadas a este trabajo todavía.
              </p>
            ) : (
              <div className="space-y-4">
                {unifiedSidebarReflections.map((item) => (
                  <article
                    key={item.id}
                    className="rounded-xl overflow-hidden border border-zinc-200 dark:border-[#27272F] bg-zinc-50 dark:bg-[#1B1B22]"
                  >
                    {item.imageDataUrl && (
                      <figure
                        onClick={() =>
                          setLightboxImage({
                            id: item.id,
                            title: item.title,
                            caption: item.content,
                            date: item.date,
                            imageDataUrl: item.imageDataUrl,
                            scope: item.projectCode === project.code ? 'trabajo' : 'materia',
                            subjectName: item.subjectName,
                            projectCode: item.projectCode,
                            projectTitle: item.projectTitle,
                          })
                        }
                        className="group cursor-pointer"
                      >
                        <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#0B0B0D]">
                          <ResilientImage
                            src={item.imageDataUrl}
                            alt={item.title}
                            fallbackTitle={item.title}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                          />
                        </div>
                        <figcaption className="px-3 py-2.5 text-[11px] text-zinc-500 dark:text-zinc-400 space-y-1 border-b border-zinc-200/80 dark:border-[#27272F]">
                          <p className="truncate font-semibold text-orange-600 dark:text-orange-400">
                            {item.subjectName}
                          </p>
                          <p className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                            {item.title}
                          </p>
                          <p className="truncate text-zinc-500 dark:text-zinc-400">
                            {item.projectTitle
                              ? `Actividad: ${item.projectCode ? `${item.projectCode} · ` : ''}${item.projectTitle}`
                              : 'Reflexión de la materia'}
                          </p>
                          <div className="pt-1 flex items-center justify-between gap-2">
                            <span className="text-orange-600 dark:text-orange-400 font-semibold">
                              Ampliar
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleImageDownload(
                                  item.imageDataUrl,
                                  `Reflexion_${project.code}_${item.title}`
                                );
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Descargar</span>
                            </button>
                          </div>
                        </figcaption>
                      </figure>
                    )}

                    {(!item.imageDataUrl || item.content) && (
                      <div className="p-3.5 space-y-1.5">
                        {!item.imageDataUrl && (
                          <>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <span className="font-medium text-orange-600 dark:text-orange-400">
                                {item.scopeLabel}
                              </span>
                              <span className="font-mono tabular-nums">
                                {formatShortDate(item.date)}
                              </span>
                            </div>
                            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white leading-snug">
                              {item.title}
                            </h3>
                          </>
                        )}
                        {item.content && (
                          <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                            {item.content}
                          </p>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>


          {/* Files of this production (sidebar, below reflections) */}
          {projectFiles.length > 0 && (
            <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                  Archivos de esta producción ({projectFiles.length})
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  PDF y Word
                </span>
              </div>
              <ul className="divide-y divide-zinc-200 dark:divide-[#27272F]">
                {projectFiles.map((att) => {
                  const busy = downloadingId === att.id;
                  const isCurrentPdf = att.fileKind === 'pdf' && att.id === selectedPdfId;
                  return (
                    <li
                      key={att.id}
                      className="py-3 first:pt-1 last:pb-0 flex flex-col gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-orange-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 break-words">
                            {att.fileName}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {att.fileKind === 'pdf' ? 'PDF' : 'Word'} · {formatBytes(att.sizeBytes)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 pl-6 shrink-0 text-xs">
                        {att.fileKind === 'pdf' && (
                          <button
                            type="button"
                            onClick={() => setSelectedPdfId(att.id)}
                            className={`font-semibold cursor-pointer ${
                              isCurrentPdf
                                ? 'text-orange-600 dark:text-orange-400'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-orange-500'
                            }`}
                          >
                            {isCurrentPdf ? 'Viendo ahora' : 'Ver en visor'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDownload(att)}
                          className="inline-flex items-center gap-1 font-semibold text-zinc-800 dark:text-zinc-200 hover:text-orange-500 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{busy ? 'Descargando...' : 'Descargar'}</span>
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {/* Images carousel: full width below the document */}
      {sidebarImages.length > 0 && (
        <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Images className="w-4 h-4 text-orange-500" />
              <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                Imágenes del trabajo
              </h2>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {sidebarImages.length}
              </span>
            </div>
            {sidebarImages.length > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollImages(-1)}
                  aria-label="Imagen anterior"
                  className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-[#2A2A33] text-zinc-700 dark:text-zinc-300 hover:border-orange-500 hover:text-orange-500 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollImages(1)}
                  aria-label="Imagen siguiente"
                  className="w-9 h-9 rounded-lg border border-zinc-200 dark:border-[#2A2A33] text-zinc-700 dark:text-zinc-300 hover:border-orange-500 hover:text-orange-500 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={imagesTrackRef}
            className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 -mx-1 px-1"
          >
            {sidebarImages.map((img) => (
              <figure
                key={img.id}
                onClick={() => setLightboxImage(img)}
                className="group snap-start shrink-0 w-[78%] sm:w-[46%] lg:w-[31%] xl:w-[23.5%] rounded-xl overflow-hidden border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 bg-zinc-50 dark:bg-[#1B1B22] cursor-pointer transition-colors"
              >
                <div className="aspect-[16/10] overflow-hidden bg-zinc-100 dark:bg-[#0B0B0D]">
                  <ResilientImage
                    src={img.imageDataUrl}
                    alt={img.title}
                    fallbackTitle={img.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <figcaption className="p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-orange-600 dark:text-orange-400 truncate">
                      {img.subjectName}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">
                      {formatShortDate(img.date)}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                    {img.title}
                  </p>
                  {img.caption && (
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                      {img.caption}
                    </p>
                  )}
                  <div className="pt-2 border-t border-zinc-200/80 dark:border-[#2A2A33] flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-orange-600 dark:text-orange-400">
                      Ampliar
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleImageDownload(img.imageDataUrl, img.title);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Descargar</span>
                    </button>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Work details, comments and rating */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-12 space-y-7 min-w-0">
          {/* Summary + Process side by side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-7 items-start">
          {/* Summary */}
          {project.summary && (
            <section className="p-5 sm:p-6 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl">
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400 mb-1.5">
                Resumen del trabajo
              </p>
              <p className="text-sm sm:text-[15px] text-zinc-800 dark:text-zinc-200 leading-relaxed">
                {project.summary}
              </p>
            </section>
          )}

          {/* Process & Competencies */}
          <div className={`space-y-6 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-7 ${project.summary ? '' : 'lg:col-span-2'}`}>
            <section>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white pb-2 border-b border-zinc-200 dark:border-[#27272F]">
                Desarrollo y proceso realizado
              </h2>
              <p className="mt-3.5 text-sm sm:text-[15px] text-zinc-700 dark:text-zinc-300 leading-[1.75] whitespace-pre-line max-w-prose">
                {project.processDescription || 'Sin descripción registrada.'}
              </p>
            </section>

            {project.competencies && (
              <section className="pt-2">
                <h2 className="font-display text-base font-bold text-zinc-950 dark:text-white pb-2 border-b border-zinc-200 dark:border-[#27272F]">
                  Competencias trabajadas
                </h2>
                <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                  {project.competencies}
                </p>
              </section>
            )}
          </div>
          </div>

          {/* Comments + star rating (name, last name and role are required to comment) */}
          <section ref={commentsSectionRef} className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 sm:p-7 space-y-6">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-[#27272F]">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-orange-500 shrink-0" />
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  Comentarios
                </h2>
              </div>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                {projectComments.length}{' '}
                {projectComments.length === 1 ? 'comentario' : 'comentarios'}
              </span>
            </div>

            {/* Star rating: independent from the comment form */}
            <div className="rounded-xl border border-amber-400/30 bg-amber-50/60 dark:bg-amber-400/[0.04] p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                  Calificar este trabajo
                </h3>
                {ratingSummary.count > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {ratingSummary.average.toFixed(1)} / 5
                  </span>
                )}
              </div>
  
              <div
                className="flex items-center gap-1.5"
                onMouseLeave={() => setHoverStar(0)}
                role="radiogroup"
                aria-label="Calificación con estrellas"
              >
                {[1, 2, 3, 4, 5].map((starValue) => {
                  const active = starValue <= displayedStars;
                  return (
                    <button
                      key={starValue}
                      type="button"
                      disabled={isRating}
                      onMouseEnter={() => setHoverStar(starValue)}
                      onClick={() => void handleStarClick(starValue)}
                      aria-label={`Calificar con ${starValue} ${starValue === 1 ? 'estrella' : 'estrellas'}`}
                      aria-checked={ratingSummary.userStars === starValue}
                      role="radio"
                      className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-[#23232C] transition-colors cursor-pointer disabled:opacity-50 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <Star
                        className={`w-6 h-6 transition-transform ${
                          active
                            ? 'fill-amber-400 text-amber-400 scale-105'
                            : 'text-zinc-300 dark:text-zinc-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
  
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed tabular-nums">
                {ratingSummary.userStars
                  ? `Tu calificación: ${ratingSummary.userStars} ${ratingSummary.userStars === 1 ? 'estrella' : 'estrellas'}`
                  : 'Toca una estrella para valorar. No hace falta dejar un comentario'}
                {' · '}
                {ratingSummary.count === 0
                  ? 'Aún sin votos'
                  : `${ratingSummary.count} ${ratingSummary.count === 1 ? 'calificación' : 'calificaciones'}`}
              </p>
            </div>

            {/* Comment Form */}
            <form onSubmit={(e) => void handleCommentSubmit(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor={`comment-first-${project.id}`}
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Nombre <span className="text-orange-600 dark:text-orange-400">*</span>
                  </label>
                  <input
                    id={`comment-first-${project.id}`}
                    type="text"
                    required
                    minLength={FIELD_LIMITS.comment.firstNameMin}
                    maxLength={FIELD_LIMITS.comment.firstNameMax}
                    value={commentFirstName}
                    onChange={(e) => setCommentFirstName(e.target.value)}
                    placeholder="Tu nombre"
                    autoComplete="given-name"
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#0F0F13] border border-zinc-300 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 min-h-[42px]"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`comment-last-${project.id}`}
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Apellido <span className="text-orange-600 dark:text-orange-400">*</span>
                  </label>
                  <input
                    id={`comment-last-${project.id}`}
                    type="text"
                    required
                    minLength={FIELD_LIMITS.comment.lastNameMin}
                    maxLength={FIELD_LIMITS.comment.lastNameMax}
                    value={commentLastName}
                    onChange={(e) => setCommentLastName(e.target.value)}
                    placeholder="Tu apellido"
                    autoComplete="family-name"
                    className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#0F0F13] border border-zinc-300 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 min-h-[42px]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`comment-role-${project.id}`}
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Rol <span className="text-orange-600 dark:text-orange-400">*</span>
                </label>
                <select
                  id={`comment-role-${project.id}`}
                  required
                  value={commentRole}
                  onChange={(e) => setCommentRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#0F0F13] border border-zinc-300 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 min-h-[42px] cursor-pointer"
                >
                  <option value="" disabled>
                    Elegí tu rol
                  </option>
                  {COMMENT_ROLES.map((roleOption) => (
                    <option key={roleOption} value={roleOption}>
                      {roleOption}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={`comment-body-${project.id}`}
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Comentario <span className="text-orange-600 dark:text-orange-400">*</span>
                  </label>
                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    {commentBody.length} / {FIELD_LIMITS.comment.contentMax}
                  </span>
                </div>
                <textarea
                  id={`comment-body-${project.id}`}
                  rows={3}
                  required
                  minLength={FIELD_LIMITS.comment.contentMin}
                  maxLength={FIELD_LIMITS.comment.contentMax}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Escribí una devolución, sugerencia o apreciación sobre este trabajo..."
                  className="w-full px-3.5 py-2.5 text-sm bg-zinc-50 dark:bg-[#0F0F13] border border-zinc-300 dark:border-[#2A2A33] rounded-lg text-zinc-900 dark:text-zinc-100 focus:border-orange-500 leading-relaxed"
                />
              </div>

              {commentFormError && (
                <p
                  role="alert"
                  className="text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {commentFormError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Nombre, apellido y rol obligatorios. El comentario se publica al instante.
                </p>
                <button
                  type="submit"
                  disabled={isSubmittingComment}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer disabled:opacity-60 min-h-[40px] shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingComment ? 'Publicando...' : 'Publicar comentario'}
                  </span>
                </button>
              </div>
            </form>

            {/* Live Comments List */}
            <div className="pt-4 border-t border-zinc-200 dark:border-[#27272F]">
              {projectComments.length === 0 ? (
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  Todavía no hay comentarios en este trabajo. Sé la primera persona en dejar tu devolución.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-200 dark:divide-[#27272F]">
                  {projectComments.map((comment) => {
                    const isConfirming = confirmDeleteCommentId === comment.id;
                    const isDeleting = deletingCommentId === comment.id;
                    return (
                      <li key={comment.id} className="py-4 first:pt-1 last:pb-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-semibold text-zinc-950 dark:text-white">
                              {comment.firstName} {comment.lastName}
                            </span>
                            {comment.authorRole && (
                              <>
                                <span aria-hidden="true" className="text-zinc-400">
                                  ·
                                </span>
                                <span className="font-medium text-orange-600 dark:text-orange-400">
                                  {comment.authorRole}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true" className="text-zinc-400">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {formatCommentTimestamp(comment.createdAtMs)}
                            </span>
                          </div>

                          {isAdmin && (
                            <div className="flex items-center gap-2 shrink-0 text-xs">
                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => void handleDeleteComment(comment.id)}
                                    className="font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer disabled:opacity-50"
                                  >
                                    {isDeleting ? 'Eliminando...' : 'Confirmar'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => setConfirmDeleteCommentId(null)}
                                    className="text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCommentId(comment.id)}
                                  aria-label={`Eliminar comentario de ${comment.firstName} ${comment.lastName}`}
                                  className="p-1 text-zinc-400 hover:text-red-500 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-line">
                          {comment.content}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Bottom Sequential Activity Navigation (Previous / Next Activity) */}
      <nav
        aria-label="Navegación entre actividades"
        className="pt-8 border-t border-zinc-200 dark:border-[#27272F] space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="font-medium text-zinc-700 dark:text-zinc-300">
            Continuar recorriendo · {navigationContext.scopeLabel}
          </span>
          {navigationContext.list.length > 0 && navigationContext.currentIndex >= 0 && (
            <span className="font-mono tabular-nums">
              {navigationContext.currentIndex + 1} / {navigationContext.list.length}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Previous Activity */}
          {navigationContext.prevProject ? (
            <button
              type="button"
              onClick={() => onSelectProject(navigationContext.prevProject!)}
              className="group text-left bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl p-5 flex items-center gap-4 transition-colors cursor-pointer min-h-[88px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              <span className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1C1C23] group-hover:bg-orange-600 group-hover:text-white text-zinc-700 dark:text-zinc-300 flex items-center justify-center transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Actividad anterior
                </p>
                <p className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors line-clamp-2 leading-snug">
                  <span className="font-mono text-xs text-orange-600 dark:text-orange-400 mr-1.5">
                    {navigationContext.prevProject.code}
                  </span>
                  {navigationContext.prevProject.title}
                </p>
                {navigationContext.scope === 'portfolio' && prevSubject && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {prevSubject.name}
                  </p>
                )}
              </div>
            </button>
          ) : (
            <div className="bg-zinc-100/70 dark:bg-[#121216] border border-zinc-200/80 dark:border-[#22222A] rounded-2xl p-5 flex items-center gap-4 min-h-[88px] opacity-75">
              <span className="w-10 h-10 rounded-xl bg-zinc-200/70 dark:bg-[#1B1B22] text-zinc-400 dark:text-zinc-600 flex items-center justify-center shrink-0">
                <ArrowLeft className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Actividad anterior
                </p>
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                  Esta es la primera actividad
                </p>
              </div>
            </div>
          )}

          {/* Next Activity */}
          {navigationContext.nextProject ? (
            <button
              type="button"
              onClick={() => onSelectProject(navigationContext.nextProject!)}
              className="group text-left sm:text-right bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl p-5 flex sm:flex-row-reverse items-center gap-4 transition-colors cursor-pointer min-h-[88px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              <span className="w-10 h-10 rounded-xl bg-orange-600/10 dark:bg-orange-500/15 group-hover:bg-orange-600 text-orange-600 dark:text-orange-400 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                <ArrowRight className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Siguiente actividad
                </p>
                <p className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors line-clamp-2 leading-snug">
                  <span className="font-mono text-xs text-orange-600 dark:text-orange-400 mr-1.5">
                    {navigationContext.nextProject.code}
                  </span>
                  {navigationContext.nextProject.title}
                </p>
                {navigationContext.scope === 'portfolio' && nextSubject && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    {nextSubject.name}
                  </p>
                )}
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={onBack}
              className="group text-left sm:text-right bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl p-5 flex sm:flex-row-reverse items-center gap-4 transition-colors cursor-pointer min-h-[88px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              <span className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1C1C23] group-hover:bg-orange-600 group-hover:text-white text-zinc-700 dark:text-zinc-300 flex items-center justify-center transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Última actividad
                </p>
                <p className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors truncate leading-snug">
                  {backLabel}
                </p>
              </div>
            </button>
          )}
        </div>
      </nav>

      {/* Lightbox for Enlarging Sidebar & Learning Images */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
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
                  Materia: {lightboxImage.subjectName}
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  aria-label="Cerrar imagen ampliada"
                  className="p-1.5 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[72vh]">
              <ZoomableImage
                src={lightboxImage.imageDataUrl}
                alt={lightboxImage.title}
                fallbackTitle={lightboxImage.title}
                className="block max-h-[72vh] w-auto object-contain"
              />
            </div>
            {lightboxImage.caption && (
              <p className="px-5 py-4 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {lightboxImage.caption}
              </p>
            )}
          </div>
        </div>
      )}

      <FeedbackNudge
        storageKey={`nudge-work-${project.id}`}
        enabled={ratingSummary.userStars === null}
        title="¿Qué te pareció este trabajo?"
        message="No olvides calificar mi trabajo y dejar un comentario."
        actionLabel="Calificar y comentar"
        onAction={() => commentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />
    </article>
  );
};
