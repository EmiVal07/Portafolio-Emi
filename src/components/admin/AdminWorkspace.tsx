import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BellOff,
  BookOpen,
  Bot,
  CalendarClock,
  Check,
  CloudUpload,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Globe,
  HardDrive,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  MessageSquareText,
  Moon,
  RefreshCw,
  Sparkles,
  Star,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { usePortfolio } from '../../context/PortfolioContext';
import { useTheme } from '../../context/ThemeContext';
import { AdminSection } from '../../types/portfolio';
import { AdminLiveSiteEditor } from './AdminLiveSiteEditor';
import { AdminSubjectsManager } from './AdminSubjectsManager';
import { AdminProjectsManager } from './AdminProjectsManager';
import { AdminReflectionsManager } from './AdminReflectionsManager';
import { AdminGalleryManager } from './AdminGalleryManager';
import { AdminFeedbackManager } from './AdminFeedbackManager';
import { AdminMilestonesManager } from './AdminMilestonesManager';
import { AdminAiSettingsManager } from './AdminAiSettingsManager';
import { ExportDossierModal } from '../ExportDossierModal';
import { buildUnifiedShowcaseReflections } from '../../lib/portfolioShowcase';
import {
  formatLongDate,
  getMilestoneTiming,
  isAlertWorthyMilestone,
  sortMilestonesByUrgency,
} from '../../lib/dateUtils';
import { QuotaRecoveryNotice } from '../QuotaRecoveryNotice';

interface AdminWorkspaceProps {
  onGoPublic: () => void;
}

interface NavItemConfig {
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  highlightBadge?: boolean;
}

interface NavGroupConfig {
  heading: string;
  items: NavItemConfig[];
}

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({ onGoPublic }) => {
  const {
    user,
    site,
    subjects,
    projects,
    attachments,
    reflections,
    gallery,
    milestones,
    comments,
    ratings,
    unreadAlertsCount,
    toggleMilestoneCompleted,
    dismissMilestoneAlert,
    dismissAllUrgentAlerts,
    hasCloudSite,
    quotaExceeded,
    isShowingCachedData,
    lastSyncedAt,
    isSyncingCloud,
    refreshFromCloud,
    exportPortfolioBackupJson,
    importPortfolioBackupJson,
    pushToast,
    seedInitialPortfolio,
    hasPendingPdfProfileSync,
    applyPdfProfileToCloud,
    signOutAccount,
  } = usePortfolio();
  const { theme, toggleTheme } = useTheme();

  const [section, setSection] = useState<AdminSection>('resumen');
  const [subjectJumpId, setSubjectJumpId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSyncingProfile, setIsSyncingProfile] = useState(false);
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);
  const [isDismissingAllAlerts, setIsDismissingAllAlerts] = useState(false);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  const unifiedReflections = useMemo(
    () =>
      buildUnifiedShowcaseReflections(projects, reflections, subjects, undefined, {
        includeUnpublished: true,
      }),
    [projects, reflections, subjects]
  );

  const navGroups: NavGroupConfig[] = useMemo(
    () => [
      {
        heading: 'Portafolio',
        items: [
          { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
          { id: 'materias', label: 'Materias', icon: BookOpen, badge: subjects.length },
          {
            id: 'trabajos',
            label: 'Trabajos y Archivos',
            icon: FileText,
            badge: projects.length,
          },
          {
            id: 'reflexiones',
            label: 'Reflexiones',
            icon: MessageSquareText,
            badge: unifiedReflections.length,
          },
          {
            id: 'galeria',
            label: 'Galería Visual',
            icon: ImageIcon,
            badge: gallery.length,
          },
        ],
      },
      {
        heading: 'Interacción y Agenda',
        items: [
          {
            id: 'comentarios',
            label: 'Comentarios y Calif.',
            icon: MessageSquare,
            badge: comments.length + ratings.length,
          },
          {
            id: 'hitos',
            label: 'Cronograma y Calendario',
            icon: CalendarClock,
            badge: unreadAlertsCount > 0 ? unreadAlertsCount : milestones.length,
            highlightBadge: unreadAlertsCount > 0,
          },
        ],
      },
      {
        heading: 'Configuración',
        items: [
          { id: 'ia', label: 'Inteligencia Artificial', icon: Bot },
          { id: 'pagina_publica', label: 'Perfil y Página Pública', icon: Globe },
        ],
      },
    ],
    [
      subjects.length,
      projects.length,
      unifiedReflections.length,
      gallery.length,
      comments.length,
      ratings.length,
      unreadAlertsCount,
      milestones.length,
    ]
  );

  const flatNavItems = useMemo(
    () => navGroups.flatMap((group) => group.items),
    [navGroups]
  );

  const urgentMilestones = useMemo(
    () => sortMilestonesByUrgency(milestones).filter(isAlertWorthyMilestone),
    [milestones]
  );

  const averageRatingAll = useMemo(() => {
    const valid = ratings.filter((r) => r.stars >= 1 && r.stars <= 5);
    if (valid.length === 0) return 0;
    const sum = valid.reduce((acc, r) => acc + r.stars, 0);
    return Math.round((sum / valid.length) * 10) / 10;
  }, [ratings]);

  const handleSelectSection = (next: AdminSection) => {
    setSubjectJumpId('');
    setSection(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToSectionWithSubject = (targetSection: AdminSection, subjectId: string) => {
    setSubjectJumpId(subjectId);
    setSection(targetSection);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSeed = async () => {
    setIsSeeding(true);
    try {
      await seedInitialPortfolio();
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSyncPdfProfile = async () => {
    setIsSyncingProfile(true);
    try {
      await applyPdfProfileToCloud();
    } finally {
      setIsSyncingProfile(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingBackup(true);
    try {
      const text = await file.text();
      await importPortfolioBackupJson(text);
    } catch (error) {
      pushToast({
        title: 'No se pudo restaurar el respaldo',
        description:
          error instanceof Error
            ? error.message
            : 'Verifica que sea un archivo .json generado desde el portafolio.',
        tone: 'error',
      });
    } finally {
      setIsImportingBackup(false);
    }
  };

  const formattedLastSync = useMemo(() => {
    if (!lastSyncedAt) return null;
    try {
      return new Intl.DateTimeFormat('es-AR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastSyncedAt));
    } catch {
      return null;
    }
  }, [lastSyncedAt]);

  const renderSidebarNav = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {navGroups.map((group) => (
        <div key={group.heading} className="space-y-1">
          <p className="px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            {group.heading}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-600 text-white'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-[#1B1B21] hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums shrink-0 ${
                      active
                        ? 'text-orange-100'
                        : item.highlightBadge
                        ? 'text-orange-600 dark:text-orange-400 font-bold'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const renderSidebarTools = () => (
    <div className="p-3 border-t border-zinc-200 dark:border-[#24242C] space-y-1">
      <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
        Herramientas
      </p>
      <button
        type="button"
        onClick={() => {
          setMobileMenuOpen(false);
          setShowExportModal(true);
        }}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1B1B21] hover:text-orange-600 dark:hover:text-orange-400 rounded-lg cursor-pointer"
      >
        <FileDown className="w-4 h-4 text-orange-500 shrink-0" />
        <span>Exportar dossier PDF</span>
      </button>

      <button
        type="button"
        onClick={onGoPublic}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1B1B21] rounded-lg cursor-pointer"
      >
        <ExternalLink className="w-4 h-4 text-zinc-500 shrink-0" />
        <span>Ver sitio público</span>
      </button>

      <button
        type="button"
        onClick={toggleTheme}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-[#1B1B21] rounded-lg cursor-pointer"
      >
        {theme === 'dark' ? (
          <>
            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Tema claro</span>
          </>
        ) : (
          <>
            <Moon className="w-4 h-4 text-orange-600 shrink-0" />
            <span>Tema oscuro</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={signOutAccount}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-red-500 hover:bg-zinc-100 dark:hover:bg-[#1B1B21] rounded-lg cursor-pointer"
      >
        <LogOut className="w-4 h-4 shrink-0" />
        <span>Cerrar sesión</span>
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#0B0B0D] text-zinc-900 dark:text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white dark:bg-[#111115] border-r border-zinc-200 dark:border-[#24242C] sticky top-0 h-screen">
        <div className="p-5 border-b border-zinc-200 dark:border-[#24242C]">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-orange-500 shrink-0" />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                {site.brandName}
              </p>
              <p className="text-[11px] font-medium text-orange-600 dark:text-orange-400">
                Administración · /admin
              </p>
            </div>
          </div>
          {user?.email && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2.5 truncate">
              {user.email}
            </p>
          )}
        </div>

        {renderSidebarNav()}
        {renderSidebarTools()}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Admin Header */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-[#111115]/95 backdrop-blur-md border-b border-zinc-200 dark:border-[#24242C] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menú de administración"
            className="p-2 -ml-2 text-zinc-700 dark:text-zinc-200 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <p className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
            {flatNavItems.find((n) => n.id === section)?.label || 'Administración'}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              aria-label="Exportar dossier PDF"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-orange-500 cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGoPublic}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 cursor-pointer"
            >
              Sitio
            </button>
          </div>
        </header>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex"
            onClick={() => setMobileMenuOpen(false)}
          >
            <div
              className="w-72 max-w-[85vw] bg-white dark:bg-[#111115] h-full flex flex-col border-r border-zinc-200 dark:border-[#24242C]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 border-b border-zinc-200 dark:border-[#24242C] flex items-center justify-between">
                <span className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                  Panel Admin
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="p-1 text-zinc-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {renderSidebarNav()}
              {renderSidebarTools()}
            </div>
          </div>
        )}

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
          <QuotaRecoveryNotice className="mb-6" />

          {/* Cloud First-Time Seed Prompt (never shown when quota temporarily blocks reads) */}
          {!hasCloudSite && !quotaExceeded && (
            <div className="mb-8 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-orange-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Primer inicio en la nube
                </p>
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-0.5">
                  Activa tu portafolio en vivo en Firestore
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 max-w-xl">
                  Carga la estructura inicial (tu perfil, materias de muestra, actividades e hitos) para comenzar a editar todo en tiempo real.
                </p>
              </div>
              <button
                type="button"
                disabled={isSeeding}
                onClick={handleSeed}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <CloudUpload className="w-4 h-4" />
                <span>{isSeeding ? 'Publicando...' : 'Publicar base inicial'}</span>
              </button>
            </div>
          )}

          {/* One-Click Profile Sync from Emiliano's Official PDF */}
          {hasCloudSite && hasPendingPdfProfileSync && (
            <div className="mb-8 p-5 rounded-2xl bg-white dark:bg-[#141418] border border-orange-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Perfil Oficial Listo para Publicar
                </p>
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white mt-0.5">
                  Aplicar el perfil profesional de {site.fullName} a la nube
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 max-w-xl">
                  Actualiza automáticamente tu trayectoria docente, distinciones, emprendimiento 3DPrintStudio y objetivo formativo en el sitio público.
                </p>
              </div>
              <button
                type="button"
                disabled={isSyncingProfile}
                onClick={handleSyncPdfProfile}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isSyncingProfile ? 'Aplicando...' : 'Aplicar perfil ahora'}</span>
              </button>
            </div>
          )}

          {/* Section Content */}
          {section === 'resumen' && (
            <div className="space-y-8">
              <div className="pb-5 border-b border-zinc-200 dark:border-[#27272F]">
                <p className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                  Panel de Control Docente
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white mt-0.5">
                  Hola, {site.fullName}
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
                  Desde aquí administras toda tu aplicación: materias, trabajos prácticos, reflexiones sincronizadas, comentarios, calificaciones, IAs y página pública.
                </p>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => handleSelectSection('materias')}
                  className="text-left bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl p-4 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">Materias</p>
                  <p className="font-display text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums">
                    {subjects.length}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                    {subjects.filter((s) => s.published).length} publicadas
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('trabajos')}
                  className="text-left bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl p-4 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">Trabajos y Archivos</p>
                  <p className="font-display text-3xl font-bold text-orange-600 dark:text-orange-400 mt-1 tabular-nums">
                    {projects.length}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                    {attachments.length} PDF/Word adjuntos
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('reflexiones')}
                  className="text-left bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl p-4 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">Reflexiones</p>
                  <p className="font-display text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums">
                    {unifiedReflections.length}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                    {unifiedReflections.filter((r) => r.published).length} visibles en la app
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('comentarios')}
                  className="text-left bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 rounded-xl p-4 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Comentarios y Calif.
                  </p>
                  <p className="font-display text-3xl font-bold text-zinc-950 dark:text-white mt-1 tabular-nums">
                    {comments.length + ratings.length}
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums inline-flex items-center gap-1">
                    <span>{comments.length} com.</span>
                    <span>·</span>
                    <span>
                      {averageRatingAll > 0 ? `${averageRatingAll.toFixed(1)}` : '—'}
                    </span>
                    {averageRatingAll > 0 && (
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    )}
                  </p>
                </button>
              </div>

              {/* Portable Offline Backup & Cloud Sync Panel */}
              <section className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-[#1C1C22] border border-zinc-200 dark:border-[#2C2C35] text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
                      Respaldo portátil y copia offline para presentaciones
                    </h2>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-2xl">
                      {quotaExceeded && isShowingCachedData
                        ? 'Mostrando la copia offline local mientras se restablece el límite diario de Firestore. Puedes descargar o restaurar tu respaldo completo en cualquier navegador.'
                        : isShowingCachedData
                        ? 'Usando caché local instantáneo para ahorrar lecturas de la base de datos y garantizar carga inmediata al presentar.'
                        : 'El navegador guarda automáticamente una copia offline de tus materias y trabajos. Descarga un respaldo .json antes de tu presentación para llevarlo a cualquier computadora.'}
                      {formattedLastSync ? ` · Última sincronización: ${formattedLastSync}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isSyncingCloud}
                    onClick={() => void refreshFromCloud(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-zinc-100 dark:bg-[#1D1D24] hover:bg-zinc-200 dark:hover:bg-[#262630] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-800 dark:text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                    <span>{isSyncingCloud ? 'Sincronizando...' : 'Sincronizar nube'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={exportPortfolioBackupJson}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar respaldo (.json)</span>
                  </button>

                  <input
                    ref={backupFileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleBackupFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={isImportingBackup}
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#18181E] hover:bg-zinc-50 dark:hover:bg-[#202028] border border-zinc-200 dark:border-[#2F2F3B] text-zinc-700 dark:text-zinc-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5 text-orange-500" />
                    <span>{isImportingBackup ? 'Restaurando...' : 'Restaurar respaldo'}</span>
                  </button>
                </div>
              </section>

              {/* Urgent Delivery Alerts Preview */}
              {urgentMilestones.length > 0 && (
                <section className="bg-white dark:bg-[#141418] border border-orange-500/40 rounded-2xl overflow-hidden">
                  <div className="px-5 py-3.5 bg-orange-500/10 border-b border-orange-500/20 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                      <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
                        Alertas de entregas próximas ({urgentMilestones.length})
                      </h2>
                    </div>
                    <div className="flex items-center gap-3">
                      {urgentMilestones.length > 1 && (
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
                      <button
                        type="button"
                        onClick={() => handleSelectSection('hitos')}
                        className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                      >
                        Abrir cronograma y calendario →
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-zinc-200 dark:divide-[#27272F]">
                    {urgentMilestones.slice(0, 5).map((ms) => {
                      const timing = getMilestoneTiming(ms);
                      const isBusy = busyAlertId === ms.id || isDismissingAllAlerts;
                      return (
                        <div
                          key={ms.id}
                          className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                              {ms.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span
                                className={`text-xs font-semibold ${
                                  timing.urgency === 'overdue'
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-orange-600 dark:text-orange-400'
                                }`}
                              >
                                {timing.label}
                              </span>
                              <span className="text-zinc-400 dark:text-zinc-600 text-xs">·</span>
                              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                                {formatLongDate(ms.dueDate)}
                                {ms.dueTime ? ` · ${ms.dueTime}` : ''}
                              </span>
                            </div>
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
                              title="Marcar este trabajo como ya entregado"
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
                    {urgentMilestones.length > 5 && (
                      <div className="px-5 py-2.5 bg-zinc-50/70 dark:bg-[#18181E] flex items-center justify-between gap-2">
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          Hay {urgentMilestones.length - 5} alerta(s) más en la bandeja.
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSelectSection('hitos')}
                          className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                        >
                          Ver todas →
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Quick Actions */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => handleSelectSection('trabajos')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <FileText className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Subir trabajo práctico o documento
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Adjunta PDFs o Word, analiza el contenido y genera portadas fotográficas realistas.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('reflexiones')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <MessageSquareText className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Gestionar reflexiones sincronizadas
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Crea reflexiones siempre vinculadas a una materia y trabajo práctico, y edita todas las existentes.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('comentarios')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Comentarios y calificaciones
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Revisa devoluciones recibidas en trabajos prácticos y el promedio de estrellas por materia.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('ia')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <Bot className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Configurar y probar las IAs
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Prueba en vivo Gemini y Cloudflare Workers AI y ajusta la automatización de carga.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectSection('pagina_publica')}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <Globe className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Editar perfil y página pública
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Modifica tu biografía, foto, institución, pestañas visibles y presentación en tiempo real.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setShowExportModal(true)}
                  className="text-left p-5 rounded-2xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] hover:border-orange-500/60 transition-colors cursor-pointer"
                >
                  <FileDown className="w-5 h-5 text-orange-500 mb-3" />
                  <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                    Exportar dossier completo en PDF
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                    Genera el documento académico paginado con portada, trabajos, reflexiones y cronograma.
                  </p>
                </button>
              </div>
            </div>
          )}

          {section === 'pagina_publica' && (
            <AdminLiveSiteEditor onOpenPublicSite={onGoPublic} />
          )}

          {section === 'materias' && (
            <AdminSubjectsManager
              onJumpToSectionWithSubject={handleJumpToSectionWithSubject}
            />
          )}

          {section === 'trabajos' && (
            <AdminProjectsManager initialSubjectFilter={subjectJumpId || 'todas'} />
          )}

          {section === 'reflexiones' && (
            <AdminReflectionsManager
              initialSubjectId={subjectJumpId}
              onJumpToSectionWithSubject={handleJumpToSectionWithSubject}
            />
          )}

          {section === 'galeria' && (
            <AdminGalleryManager initialSubjectFilter={subjectJumpId || 'todas'} />
          )}

          {section === 'comentarios' && (
            <AdminFeedbackManager
              initialSubjectId={subjectJumpId}
              onJumpToSectionWithSubject={handleJumpToSectionWithSubject}
            />
          )}

          {section === 'hitos' && (
            <AdminMilestonesManager initialSubjectFilter={subjectJumpId || 'todas'} />
          )}

          {section === 'ia' && <AdminAiSettingsManager />}
        </main>
      </div>

      {showExportModal && (
        <ExportDossierModal onClose={() => setShowExportModal(false)} />
      )}
    </div>
  );
};
