import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  FileText,
  Images,
  Mail,
  MessageCircle,
  MessageSquare,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { PedagogicalProject, PublicTab, Subject } from '../types/portfolio';
import { formatShortDate } from '../lib/dateUtils';
import { downloadImageAsset } from '../lib/fileUtils';
import { parseEmbeddableVideoUrl } from '../lib/videoUtils';
import {
  buildUnifiedShowcaseImages,
  buildUnifiedShowcaseReflections,
} from '../lib/portfolioShowcase';
import { InlineStarRating } from './InlineStarRating';
import { ResilientImage } from './ResilientImage';
import { FeedbackNudge } from './FeedbackNudge';
import {
  computeScheduleCourseOverview,
  SubjectCoursePhase,
} from '../lib/scheduleStatus';

interface PublicHomeViewProps {
  onSelectTab: (tab: PublicTab) => void;
  onSelectSubject: (subject: Subject) => void;
  onSelectProject: (project: PedagogicalProject) => void;
}

interface HomeLightboxItem {
  id: string;
  title: string;
  caption: string;
  date: string;
  imageDataUrl: string;
  subjectName: string;
  projectId: string;
  projectCode?: string;
  projectTitle?: string;
  sourceLabel: string;
}

const ACCENT_LINE: Record<Subject['accentTone'], string> = {
  vibrant: 'bg-orange-500',
  amber: 'bg-amber-400',
  burnt: 'bg-orange-700',
};

const ACCENT_TEXT: Record<Subject['accentTone'], string> = {
  vibrant: 'text-orange-600 dark:text-orange-400',
  amber: 'text-amber-600 dark:text-amber-400',
  burnt: 'text-orange-700 dark:text-orange-500',
};

export const PublicHomeView: React.FC<PublicHomeViewProps> = ({
  onSelectTab,
  onSelectSubject,
  onSelectProject,
}) => {
  const {
    site,
    subjects,
    subjectRoadmaps,
    scheduleDocument,
    scheduleDocuments,
    projects,
    attachments,
    reflections,
    gallery,
    milestones,
    getProjectRatingSummary,
    rateProject,
    getSubjectRatingSummary,
    rateSubject,
    getProjectComments,
    pushToast,
  } = usePortfolio();

  const cleanWhatsappDigits = useMemo(
    () => (site.whatsappNumber || '').replace(/\D/g, ''),
    [site.whatsappNumber]
  );

  const whatsappHref = useMemo(() => {
    if (!site.showWhatsappButton || cleanWhatsappDigits.length < 8) return '';
    const msg =
      (site.whatsappMessage || '').trim() ||
      `Hola ${site.fullName || 'Emiliano'}, te escribo desde tu Portafolio Pedagógico.`;
    return `https://wa.me/${cleanWhatsappDigits}?text=${encodeURIComponent(msg)}`;
  }, [site.showWhatsappButton, site.whatsappMessage, site.fullName, cleanWhatsappDigits]);

  const gmailComposeHref = useMemo(() => {
    const email = (site.publicEmail || '').trim();
    if (!site.showPublicEmail || !email) return '';
    const subject = `Contacto desde el Portafolio Pedagógico · ${site.fullName || 'Emiliano Valenzuela'}`;
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}`;
  }, [site.showPublicEmail, site.publicEmail, site.fullName]);
  const [lightboxImage, setLightboxImage] = useState<HomeLightboxItem | null>(null);
  const [selectedSemester, setSelectedSemester] = useState<
    'cursando' | 'cursada' | 'proxima' | '1°' | '2°' | '3°' | 'todas'
  >('1°');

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

  const hasSemesters = useMemo(
    () => publicSubjects.some((s) => s.term.includes('1°') || s.term.includes('2°') || s.term.includes('3°')),
    [publicSubjects]
  );

  const visibleHomeSubjects = useMemo(() => {
    if (selectedSemester === 'cursando') {
      return publicSubjects.filter((s) => courseOverview.inCourseSubjectIds.has(s.id));
    }
    if (selectedSemester === 'cursada') {
      return publicSubjects.filter((s) => courseOverview.completedSubjectIds.has(s.id));
    }
    if (selectedSemester === 'proxima') {
      return publicSubjects.filter((s) => courseOverview.upcomingSubjectIds.has(s.id));
    }
    if (!hasSemesters || selectedSemester === 'todas') return publicSubjects;
    const filtered = publicSubjects.filter((s) => s.term.includes(selectedSemester));
    return filtered.length > 0 ? filtered : publicSubjects;
  }, [
    publicSubjects,
    hasSemesters,
    selectedSemester,
    courseOverview.inCourseSubjectIds,
    courseOverview.completedSubjectIds,
    courseOverview.upcomingSubjectIds,
  ]);

  const publicProjects = useMemo(
    () =>
      projects
        .filter((p) => p.published)
        .sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code, 'es', { numeric: true })),
    [projects]
  );

  const recentProjects = useMemo(() => publicProjects.slice(0, 6), [publicProjects]);

  const unifiedReflections = useMemo(
    () => buildUnifiedShowcaseReflections(projects, reflections, subjects),
    [projects, reflections, subjects]
  );

  const unifiedImages = useMemo(
    () => buildUnifiedShowcaseImages(projects, gallery, subjects),
    [projects, gallery, subjects]
  );

  const featuredReflections = useMemo(
    () => unifiedReflections.slice(0, 8),
    [unifiedReflections]
  );

  const openLinkedProject = (projectId: string) => {
    const matched = publicProjects.find((p) => p.id === projectId);
    if (matched) {
      setLightboxImage(null);
      onSelectProject(matched);
    }
  };

  return (
    <div className="space-y-14">
      {/* Editorial 2-Column Hero Split — Photo ALWAYS on the right on every device */}
      <section className="grid grid-cols-12 gap-2.5 sm:gap-5 lg:gap-8 items-start sm:items-stretch">
        <div className="col-span-7 flex flex-col justify-between bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl sm:rounded-2xl p-3 sm:p-6 lg:p-10 min-w-0">
          <div className="min-w-0">
            <p className="font-display text-[13px] sm:text-lg lg:text-xl font-semibold text-zinc-800 dark:text-zinc-200 mb-1.5 sm:mb-3 leading-snug">
              Bienvenidos a mi portafolio
            </p>
            <p className="text-[10px] sm:text-xs font-semibold tracking-wide text-orange-600 dark:text-orange-400 mb-1.5 sm:mb-3 leading-snug">
              {site.heroTagline || `${site.courseName} · ${site.academicTerm}`}
            </p>
            <h1 className="font-display text-[17px] sm:text-3xl lg:text-[44px] font-bold text-zinc-950 dark:text-white leading-[1.1] tracking-tight text-balance">
              {site.fullName}
            </h1>
            <p className="text-[11px] sm:text-sm lg:text-base font-medium text-zinc-600 dark:text-zinc-400 mt-1.5 sm:mt-3 leading-snug">
              {site.roleTitle}
              {site.institution ? ` · ${site.institution}` : ''}
            </p>

            <p className="text-[11px] sm:text-sm lg:text-[15px] text-zinc-700 dark:text-zinc-300 leading-relaxed mt-2.5 sm:mt-6 max-w-2xl">
              {site.bio}
            </p>

            {site.teachingPhilosophy && (
              <blockquote className="mt-2.5 sm:mt-6 py-2 sm:py-4 border-y border-zinc-200 dark:border-[#27272F]">
                <p className="font-display text-[11px] sm:text-base lg:text-lg font-medium text-zinc-900 dark:text-zinc-100 leading-relaxed">
                  “{site.teachingPhilosophy}”
                </p>
              </blockquote>
            )}

            {site.supervisorName && (
              <dl className="mt-2.5 sm:mt-5 text-[10.5px] sm:text-xs text-zinc-600 dark:text-zinc-400">
                <div>
                  <dt className="inline font-semibold text-zinc-900 dark:text-zinc-200">
                    Supervisión:{' '}
                  </dt>
                  <dd className="inline">{site.supervisorName}</dd>
                </div>
              </dl>
            )}

            {(whatsappHref || gmailComposeHref) && (
              <div className="mt-3 sm:mt-6 pt-2.5 sm:pt-5 border-t border-zinc-200 dark:border-[#27272F] space-y-2">
                <p className="text-[9.5px] sm:text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Contacto directo
                </p>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
                  {whatsappHref && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Enviar mensaje por WhatsApp a ${site.fullName}`}
                      className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-[10.5px] sm:text-sm font-semibold text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/35 rounded-lg transition-colors max-w-full min-h-[34px] sm:min-h-[42px]"
                    >
                      <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">WhatsApp</span>
                      <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-70 shrink-0" />
                    </a>
                  )}
                  {gmailComposeHref && (
                    <a
                      href={gmailComposeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Redactar correo en Gmail para ${site.publicEmail}`}
                      className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2 text-[10.5px] sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-[#1D1D24] hover:bg-zinc-200/80 dark:hover:bg-[#262630] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500/60 rounded-lg transition-colors max-w-full min-h-[34px] sm:min-h-[42px]"
                    >
                      <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                      <span className="truncate">Correo electrónico</span>
                      <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-70 shrink-0" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 sm:mt-6 pt-2.5 sm:pt-5 border-t border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onSelectTab('materias')}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-5 sm:py-2.5 text-[11px] sm:text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors max-w-full cursor-pointer min-h-[34px] sm:min-h-[42px]"
            >
              <span className="truncate">Explorar materias</span>
              <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('perfil')}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1.5 sm:px-4 sm:py-2.5 text-[11px] sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 bg-zinc-100 dark:bg-[#1D1D23] hover:bg-zinc-200 dark:hover:bg-[#27272F] rounded-lg transition-colors max-w-full cursor-pointer min-h-[34px] sm:min-h-[42px]"
            >
              <span className="truncate">Ver perfil docente</span>
            </button>
          </div>
        </div>

        {/* Right Portrait Frame — Always aligned on the right on all viewports */}
        <div className="col-span-5 self-start sm:self-stretch flex flex-col bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl sm:rounded-2xl p-2 sm:p-4 lg:p-5 min-w-0">
          <div className="relative aspect-[3/4] sm:aspect-auto sm:flex-1 sm:min-h-[280px] lg:min-h-0 overflow-hidden rounded-lg sm:rounded-xl bg-zinc-100 dark:bg-[#1B1B21]">
            <ResilientImage
              src={site.photoDataUrl}
              alt={`Retrato de ${site.fullName}`}
              fallbackTitle={site.fullName}
              className="w-full h-full object-cover object-top"
            />
          </div>
          <div className="pt-2 sm:pt-3.5 text-center space-y-0.5">
            <p className="font-display text-[11px] sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
              <span>{site.fullName}</span>
              <span
                className="mx-1 sm:mx-1.5 text-orange-500/80 font-normal"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="font-sans font-medium text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                29 años
              </span>
            </p>
            <p className="text-[10px] sm:text-xs font-medium text-zinc-500 dark:text-zinc-400 leading-snug">
              {!site.location || site.location === 'San Carlos, Valle de Uco, Mendoza, Argentina'
                ? 'San Carlos, Mendoza, Argentina'
                : site.location}
            </p>
          </div>
        </div>
      </section>

      {/* Full-Width 4-Column Academic KPI Strip */}
      <section
        aria-label="Resumen público del portafolio"
        className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl divide-y lg:divide-y-0 divide-x divide-zinc-200 dark:divide-[#27272F]"
      >
        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Materias de la malla</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white mt-1.5">
            {publicSubjects.length}
          </p>
          <p className="text-xs text-orange-600 dark:text-orange-400 mt-1 tabular-nums">
            {completedCount > 0 || inCourseCount > 0
              ? [
                  completedCount > 0
                    ? `${completedCount} ${completedCount === 1 ? 'cursada' : 'cursadas'}`
                    : '',
                  inCourseCount > 0 ? `${inCourseCount} en curso` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')
              : 'Espacios curriculares del trayecto'}
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Trabajos y producciones</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white mt-1.5">
            {publicProjects.length}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {attachments.filter((a) => a.published).length} documento(s) Word y PDF
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Reflexiones</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white mt-1.5">
            {unifiedReflections.length}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Reflexiones publicadas
          </p>
        </div>

        <div className="p-5 sm:p-6">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Imágenes</p>
          <p className="font-mono tabular-nums text-2xl sm:text-3xl font-semibold text-zinc-950 dark:text-white mt-1.5">
            {unifiedImages.length}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Organizadores gráficos e infografías
          </p>
        </div>
      </section>

      {/* SECTION 1: Materias with Interactive Star Ratings */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-[#27272F]">
          <div>
            <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
              Malla Curricular · 3 Semestres · 770 hs reloj
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-1">
              Materias de la formación pedagógica
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('materias')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
          >
            <span>Ver malla completa ({publicSubjects.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {hasSemesters && publicSubjects.length > 6 && (
          <div className="flex flex-wrap items-center gap-1.5 p-1 w-fit bg-zinc-200/70 dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl">
            {(
              [
                ...(inCourseCount > 0
                  ? [
                      {
                        id: 'cursando' as const,
                        label: `Cursando (${inCourseCount})`,
                      },
                    ]
                  : []),
                ...(completedCount > 0
                  ? [
                      {
                        id: 'cursada' as const,
                        label: `Cursadas (${completedCount})`,
                      },
                    ]
                  : []),
                { id: '1°' as const, label: '1° Semestre · Secundario' },
                { id: '2°' as const, label: '2° Semestre · Secundario' },
                { id: '3°' as const, label: '3° Semestre · Superior' },
                ...(upcomingCount > 0 && (inCourseCount > 0 || completedCount > 0)
                  ? [
                      {
                        id: 'proxima' as const,
                        label: `Próximamente (${upcomingCount})`,
                      },
                    ]
                  : []),
                { id: 'todas' as const, label: `Todas (${publicSubjects.length})` },
              ]
            ).map((tab) => {
              const active = selectedSemester === tab.id;
              const activeBg =
                tab.id === 'cursando'
                  ? 'bg-emerald-600 text-white'
                  : tab.id === 'cursada'
                  ? 'bg-sky-600 text-white'
                  : tab.id === 'proxima'
                  ? 'bg-amber-600 text-white'
                  : 'bg-orange-600 text-white';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedSemester(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                    active
                      ? activeBg
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  {tab.id === 'cursando' && (
                    <BookOpen
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {tab.id === 'cursada' && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-sky-600 dark:text-sky-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {tab.id === 'proxima' && (
                    <CalendarClock
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-amber-600 dark:text-amber-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {publicSubjects.length === 0 ? (
          <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-10 text-center">
            <p className="font-display text-lg font-semibold text-zinc-900 dark:text-white">
              Aún no hay materias publicadas
            </p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
              Los espacios curriculares de la formación pedagógica estarán disponibles próximamente.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {visibleHomeSubjects.map((subject) => {
              const projCount = publicProjects.filter((p) => p.subjectId === subject.id).length;
              const refCount = unifiedReflections.filter((r) => r.subjectId === subject.id).length;
              const imgCount = unifiedImages.filter((g) => g.subjectId === subject.id).length;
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
              const subjectRating = getSubjectRatingSummary(subject.id);

              return (
                <article
                  key={subject.id}
                  onClick={() => onSelectSubject(subject)}
                  className={`group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer ${
                    phase === 'cursando' ? 'current-subject-card' : ''
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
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
                      <BadgeIcon
                        className={`w-3.5 h-3.5 shrink-0 ${badgeConfig.iconClass}`}
                        aria-hidden="true"
                      />
                      <span>{badgeConfig.label}</span>
                    </span>
                    <div
                      className={`absolute bottom-0 inset-x-0 h-1 ${ACCENT_LINE[subject.accentTone]}`}
                    />
                  </div>

                  <div className="p-6 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className={`font-mono font-semibold ${ACCENT_TEXT[subject.accentTone]}`}>
                        {subject.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{subject.term || 'Cursada activa'}</span>
                    </div>

                    <h3 className="font-display text-xl font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 mt-2 leading-snug transition-colors">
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

                    <div className="mt-4 pt-3.5 border-t border-zinc-200 dark:border-[#27272F] space-y-2.5">
                      <InlineStarRating
                        summary={subjectRating}
                        onRate={(stars) => rateSubject(subject.id, stars)}
                        ariaLabel={`Calificar la materia ${subject.name}`}
                        size="sm"
                        showHelperText
                      />

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                          {projCount + refCount + imgCount === 0 && !hasRoadmap
                            ? 'Sin materiales publicados aún'
                            : [
                                hasRoadmap ? 'Hoja de ruta' : '',
                                projCount > 0 ? `${projCount} trabajos` : '',
                                refCount > 0 ? `${refCount} reflexiones` : '',
                                imgCount > 0 ? `${imgCount} fotos` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                          <span>Abrir</span>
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
      </section>

      {/* SECTION 2: Trabajos y producciones recientes (with direct rating & opening) */}
      {recentProjects.length > 0 && (
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-[#27272F]">
            <div>
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                Producciones Publicadas
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-1">
                Trabajos recientes
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('materias')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap cursor-pointer self-start sm:self-auto"
            >
              <span>Explorar por materia ({publicProjects.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {recentProjects.map((project) => {
              const subj = publicSubjects.find((s) => s.id === project.subjectId);
              const projFiles = attachments.filter(
                (a) => a.projectId === project.id && a.published
              );
              const parsedVideo = parseEmbeddableVideoUrl(project.videoUrl);
              const projRating = getProjectRatingSummary(project.id);
              const projCommentsCount = getProjectComments(project.id).length;

              return (
                <article
                  key={project.id}
                  onClick={() => onSelectProject(project)}
                  className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-2xl overflow-hidden flex flex-col cursor-pointer transition-colors"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                    <ResilientImage
                      src={project.coverImage}
                      alt={project.title}
                      fallbackTitle={`${project.code} · ${project.title}`}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>

                  <div className="p-5 sm:p-6 flex-1 flex flex-col">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className="font-mono font-semibold text-orange-600 dark:text-orange-400">
                        {project.code}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{project.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatShortDate(project.date)}
                      </span>
                    </div>

                    {subj && (
                      <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mt-1.5 truncate">
                        {subj.name}
                      </p>
                    )}

                    <h3 className="font-display text-lg sm:text-xl font-bold text-zinc-950 dark:text-white group-hover:text-orange-600 dark:group-hover:text-orange-400 mt-1.5 leading-snug transition-colors">
                      {project.title}
                    </h3>

                    <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-2.5 line-clamp-2 leading-relaxed flex-1">
                      {project.summary || project.processDescription}
                    </p>

                    <div className="mt-4 pt-3.5 border-t border-zinc-200 dark:border-[#27272F] space-y-2.5">
                      <InlineStarRating
                        summary={projRating}
                        onRate={(stars) => rateProject(project.id, stars)}
                        ariaLabel={`Calificar ${project.title}`}
                        size="sm"
                        showHelperText
                      />

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0 text-zinc-500 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            {parsedVideo.valid ? (
                              <Video className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            ) : project.learningImage ? (
                              <Sparkles className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                            )}
                            <span className="truncate">
                              {parsedVideo.valid
                                ? `Video (${parsedVideo.providerLabel})`
                                : projFiles.length > 0
                                ? `${projFiles.length} documento(s) PDF/Word`
                                : project.learningImage
                                ? 'Con reflexión'
                                : project.category}
                            </span>
                          </span>

                          {projCommentsCount > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0 text-zinc-500 dark:text-zinc-400">
                              <MessageSquare className="w-3 h-3 text-orange-500" />
                              <span>{projCommentsCount}</span>
                            </span>
                          )}
                        </div>

                        <span className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                          <span>Abrir</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 3: Reflexiones (unified image-first gallery with direct access to linked work) */}
      {site.showReflections && featuredReflections.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-[#27272F]">
            <div>
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                Reflexiones del Portafolio
              </p>
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                Reflexiones
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelectTab('reflexiones')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Ver todas ({unifiedReflections.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {featuredReflections.map((ref) =>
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
                      subjectName: ref.subjectName,
                      projectId: ref.projectId,
                      projectCode: ref.projectCode,
                      projectTitle: ref.projectTitle,
                      sourceLabel: 'Reflexión',
                    })
                  }
                  className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl overflow-hidden cursor-pointer transition-colors flex flex-col"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                    <ResilientImage
                      src={ref.imageDataUrl}
                      alt={ref.title}
                      fallbackTitle={ref.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  </div>
                  <figcaption className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 truncate">
                        {ref.subjectName || 'Portafolio general'}
                      </p>
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-2 leading-snug">
                        {ref.title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {ref.projectTitle
                          ? `Actividad: ${ref.projectCode ? `${ref.projectCode} · ` : ''}${ref.projectTitle}`
                          : formatShortDate(ref.date)}
                      </p>
                      {ref.content && (
                        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-2 pt-1">
                          {ref.content}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-zinc-200/80 dark:border-[#27272F] flex items-center justify-between gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleImageDownload(ref.imageDataUrl, ref.title);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        <span>Descargar</span>
                      </button>

                      {ref.projectId ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openLinkedProject(ref.projectId);
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer shrink-0"
                        >
                          <span>Abrir trabajo</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      ) : (
                        <span className="font-semibold text-orange-600 dark:text-orange-400">
                          Ampliar
                        </span>
                      )}
                    </div>
                  </figcaption>
                </figure>
              ) : (
                <article
                  key={ref.id}
                  className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        Reflexión
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatShortDate(ref.date)}
                      </span>
                    </div>
                    {ref.subjectName && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {ref.subjectName}
                      </p>
                    )}
                    <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-white leading-snug line-clamp-2">
                      {ref.title}
                    </h3>
                    {ref.content && (
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-3">
                        {ref.content}
                      </p>
                    )}
                  </div>

                  {ref.projectId && (
                    <div className="pt-2 border-t border-zinc-200/80 dark:border-[#27272F]">
                      <button
                        type="button"
                        onClick={() => openLinkedProject(ref.projectId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        <span>Abrir trabajo</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </article>
              )
            )}
          </div>
        </section>
      )}

      {/* SECTION 4: Galería de organizadores gráficos, infografías e imágenes ilustrativas */}
      {site.showGallery && unifiedImages.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-[#27272F]">
            <div>
              <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                Organizadores Gráficos, Infografías e Imágenes Ilustrativas
              </p>
              <h2 className="font-display text-2xl font-bold text-zinc-950 dark:text-white mt-1">
                Imágenes de trabajos
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
              <Images className="w-4 h-4 text-orange-500" />
              <span>{unifiedImages.length} imagen(es)</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {unifiedImages.slice(0, 8).map((img) => (
              <figure
                key={img.id}
                onClick={() => setLightboxImage(img)}
                className="group bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl overflow-hidden cursor-pointer transition-colors flex flex-col"
              >
                <div className="aspect-[4/3] overflow-hidden bg-zinc-100 dark:bg-[#1B1B21]">
                  <ResilientImage
                    src={img.imageDataUrl}
                    alt={img.title}
                    fallbackTitle={img.title}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <figcaption className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-400 truncate">
                      {img.subjectName || 'Portafolio general'}
                    </p>
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 line-clamp-1">
                      {img.title}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {img.projectTitle
                        ? `Actividad: ${img.projectCode ? `${img.projectCode} · ` : ''}${img.projectTitle}`
                        : `Galería · ${formatShortDate(img.date)}`}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-zinc-200/80 dark:border-[#27272F] flex items-center justify-between gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleImageDownload(img.imageDataUrl, img.title);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-zinc-700 dark:text-zinc-200 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer shrink-0"
                    >
                      <Download className="w-3 h-3" />
                      <span>Descargar</span>
                    </button>

                    {img.projectId ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openLinkedProject(img.projectId);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer shrink-0"
                      >
                        <span>Abrir trabajo</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="font-semibold text-orange-600 dark:text-orange-400">
                        Ampliar
                      </span>
                    )}
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Lightbox Modal with Direct Link to Work */}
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
                  {lightboxImage.subjectName
                    ? `Materia: ${lightboxImage.subjectName}`
                    : lightboxImage.sourceLabel}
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
                  className="p-2 text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[70vh] overflow-hidden">
              <ResilientImage
                src={lightboxImage.imageDataUrl}
                alt={lightboxImage.title}
                fallbackTitle={lightboxImage.title}
                className="max-h-[70vh] w-auto object-contain"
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
        storageKey="nudge-home"
        delay={8000}
        title="¡Gracias por visitar mi portafolio!"
        message="Entrá a mis trabajos y no olvides calificarlos y dejar un comentario."
        actionLabel="Ver trabajos"
        onAction={() => onSelectTab('materias')}
      />
    </div>
  );
};
