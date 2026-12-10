import React, { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { PortfolioProvider, usePortfolio } from './context/PortfolioContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopBar } from './components/TopBar';
import { PublicHomeView } from './components/PublicHomeView';
import { PublicSubjectsView } from './components/PublicSubjectsView';
import { SubjectDetailView } from './components/SubjectDetailView';
import { PublicProfileView } from './components/PublicProfileView';
import { PublicReflectionsView } from './components/PublicReflectionsView';
import { PublicCalendarSection } from './components/PublicCalendarSection';
import { ProjectDetailView } from './components/ProjectDetailView';
import { ToastShelf } from './components/ToastShelf';
import { LoadingSplash } from './components/LoadingSplash';
import { AdminAuthGate } from './components/admin/AdminAuthGate';
import { AdminWorkspace } from './components/admin/AdminWorkspace';
import { PedagogicalProject, PublicTab, Subject } from './types/portfolio';
import { trackVisit } from './lib/visits';

function isAdminRoute(pathname: string, hash: string): boolean {
  const cleanPath = pathname.replace(/\/+$/, '');
  const cleanHash = hash.replace(/^#/, '').replace(/\/+$/, '');
  return (
    cleanPath === '/admin' ||
    cleanPath.startsWith('/admin/') ||
    cleanHash === '/admin' ||
    cleanHash.startsWith('/admin/')
  );
}

function sanitizeSharedTrabajoId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let decoded = raw.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Keep original if already decoded or malformed
  }
  const cleaned = decoded.replace(/[.,;:*~)\]]+$/, '').replace(/^\/+|\/+$/g, '').trim();
  return cleaned || null;
}

function getTrabajoParamFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    // 1. Standard query parameter: /?trabajo=<id>
    const params = new URLSearchParams(window.location.search);
    const fromQuery = sanitizeSharedTrabajoId(params.get('trabajo'));
    if (fromQuery) return fromQuery;

    // 2. Clean path URL: /trabajo/<id>
    const pathMatch = window.location.pathname.match(/^\/trabajo\/([^/?#]+)/i);
    if (pathMatch?.[1]) {
      const fromPath = sanitizeSharedTrabajoId(pathMatch[1]);
      if (fromPath) return fromPath;
    }

    // 3. Hash fallback: /#trabajo=<id> or /#/trabajo/<id>
    const rawHash = window.location.hash.replace(/^#\/?/, '');
    if (rawHash) {
      const hashQueryMatch = rawHash.match(/^trabajo=([^&]+)/i);
      if (hashQueryMatch?.[1]) {
        const fromHashQuery = sanitizeSharedTrabajoId(hashQueryMatch[1]);
        if (fromHashQuery) return fromHashQuery;
      }
      const hashPathMatch = rawHash.match(/^trabajo\/([^/?#]+)/i);
      if (hashPathMatch?.[1]) {
        const fromHashPath = sanitizeSharedTrabajoId(hashPathMatch[1]);
        if (fromHashPath) return fromHashPath;
      }
    }

    return null;
  } catch {
    return null;
  }
}

function updateTrabajoQueryParam(
  projectId: string | null,
  historyMode: 'push' | 'replace' = 'replace'
): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    // Normalize /trabajo/<id> path back to root / so relative navigation stays clean
    if (/^\/trabajo\/[^/?#]+/i.test(url.pathname)) {
      url.pathname = '/';
    }
    if (projectId) {
      url.searchParams.set('trabajo', projectId);
    } else {
      url.searchParams.delete('trabajo');
      if (/^#\/?trabajo[=/]/i.test(url.hash)) {
        url.hash = '';
      }
    }
    const nextHref = `${url.pathname}${url.search}${url.hash}`;
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextHref === currentHref) return;
    if (historyMode === 'push') {
      window.history.pushState({}, '', nextHref);
    } else {
      window.history.replaceState({}, '', nextHref);
    }
  } catch {
    // Ignore history API restrictions in sandboxed frames
  }
}

const PortfolioRouter: React.FC = () => {
  const { authReady, isAdmin, isLoadingData, loadProgress, site, subjects, projects, pushToast } =
    usePortfolio();
  const { theme, toggleTheme } = useTheme();

  const [inAdmin, setInAdmin] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? isAdminRoute(window.location.pathname, window.location.hash)
      : false
  );

  const [activeTab, setActiveTab] = useState<PublicTab>('inicio');
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<PedagogicalProject | null>(null);
  const [pendingProjectId, setPendingProjectId] = useState<string | null>(() =>
    typeof window !== 'undefined' && !isAdminRoute(window.location.pathname, window.location.hash)
      ? getTrabajoParamFromUrl()
      : null
  );

  // Smooth animated splash lifecycle:
  // 1) Wait until ALL live Firestore collections are loaded (publicReady)
  // 2) Mount updated page quietly behind splash & let images/layout settle (~750ms, with 1.6s min splash)
  // 3) Run smooth 720ms CSS keyframe fade-out on splash + 750ms upward fade-in on main page
  // 4) Clear animation class after completion so no CSS transform traps position:fixed modals!
  const publicReady = authReady && !isLoadingData;
  const [mountTimestamp] = useState<number>(() => Date.now());
  const [splashMounted, setSplashMounted] = useState<boolean>(() => !publicReady);
  const [splashExiting, setSplashExiting] = useState(false);
  const [contentStage, setContentStage] = useState<'hidden' | 'entering' | 'settled'>(() =>
    publicReady ? 'settled' : 'hidden'
  );

  useEffect(() => {
    if (inAdmin) {
      setSplashMounted(false);
      setSplashExiting(false);
      setContentStage('settled');
      return;
    }

    if (!publicReady) {
      setSplashMounted(true);
      setSplashExiting(false);
      setContentStage('hidden');
      return;
    }

    const elapsed = Date.now() - mountTimestamp;
    const minRemaining = Math.max(0, 1600 - elapsed);
    const settleDelay = Math.max(750, minRemaining);

    let unmountTimer: number | undefined;
    const revealTimer = window.setTimeout(() => {
      setSplashExiting(true);
      setContentStage('entering');
      unmountTimer = window.setTimeout(() => {
        setSplashMounted(false);
        setContentStage('settled');
      }, 780);
    }, settleDelay);

    return () => {
      window.clearTimeout(revealTimer);
      if (unmountTimer !== undefined) window.clearTimeout(unmountTimer);
    };
  }, [publicReady, inAdmin, mountTimestamp]);

  // Count one visit per tab session on the public site (not the admin's own visits).
  useEffect(() => {
    if (!authReady || inAdmin || isAdmin) return;
    void trackVisit();
  }, [authReady, inAdmin, isAdmin]);

  useEffect(() => {
    const syncRoute = () => {
      const adminNow = isAdminRoute(window.location.pathname, window.location.hash);
      setInAdmin(adminNow);
      if (!adminNow) {
        const linkedId = getTrabajoParamFromUrl();
        if (linkedId) {
          setPendingProjectId(linkedId);
        } else {
          setActiveProject(null);
          setPendingProjectId(null);
        }
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  // Resolve incoming ?trabajo=<id> or /trabajo/<id> deep links once live cloud data finishes loading
  useEffect(() => {
    if (inAdmin || !pendingProjectId || !authReady || isLoadingData) return;

    const needle = pendingProjectId.toLowerCase();
    const matched =
      projects.find((p) => p.id === pendingProjectId && (p.published || isAdmin)) ||
      projects.find((p) => p.id.toLowerCase() === needle && (p.published || isAdmin)) ||
      projects.find((p) => p.code.toLowerCase() === needle && (p.published || isAdmin));

    if (matched) {
      if (
        matched.subjectId &&
        subjects.some((s) => s.id === matched.subjectId && (s.published || isAdmin))
      ) {
        setSelectedSubjectId(matched.subjectId);
        setActiveTab('materias');
      }
      setActiveProject(matched);
      setPendingProjectId(null);
      return;
    }

    updateTrabajoQueryParam(null);
    setPendingProjectId(null);
    pushToast({
      title: 'Trabajo práctico no disponible',
      description: 'Esta actividad todavía no está publicada o el enlace ya no existe.',
      tone: 'warning',
    });
  }, [inAdmin, pendingProjectId, authReady, isLoadingData, isAdmin, projects, subjects, pushToast]);

  const navigateTo = useCallback((path: '/' | '/admin') => {
    if (typeof window !== 'undefined') {
      try {
        window.history.pushState({}, '', path);
      } catch {
        window.location.hash = path === '/admin' ? '#/admin' : '';
      }
      setInAdmin(path === '/admin');
      if (path === '/admin') {
        setActiveProject(null);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Ensure active public tab remains valid if admin hides reflections
  useEffect(() => {
    if (activeTab === 'reflexiones' && !site.showReflections) {
      setActiveTab('inicio');
    }
  }, [activeTab, site.showReflections]);

  const handleSelectTab = (tab: PublicTab) => {
    setActiveProject(null);
    updateTrabajoQueryParam(null);
    setSelectedSubjectId(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSubject = (subject: Subject) => {
    setActiveProject(null);
    updateTrabajoQueryParam(null);
    setSelectedSubjectId(subject.id);
    setActiveTab('materias');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProject = (project: PedagogicalProject) => {
    setActiveProject(project);
    if (
      selectedSubjectId &&
      project.subjectId &&
      project.subjectId !== selectedSubjectId &&
      subjects.some((s) => s.id === project.subjectId && (s.published || isAdmin))
    ) {
      setSelectedSubjectId(project.subjectId);
    }
    updateTrabajoQueryParam(project.id, 'push');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCloseProject = () => {
    setActiveProject(null);
    updateTrabajoQueryParam(null, 'push');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectedSubject = selectedSubjectId
    ? subjects.find((s) => s.id === selectedSubjectId && (s.published || isAdmin)) || null
    : null;

  const liveActiveProject = activeProject
    ? projects.find((p) => p.id === activeProject.id) || activeProject
    : null;

  const projectBackLabel = selectedSubject
    ? `Volver a ${selectedSubject.name}`
    : activeTab === 'inicio'
    ? 'Volver al inicio'
    : activeTab === 'reflexiones'
    ? 'Volver a reflexiones'
    : activeTab === 'materias'
    ? 'Volver a materias'
    : 'Volver';

  if (inAdmin) {
    return (
      <>
        {!authReady ? (
          <LoadingSplash
            exiting={false}
            progress={25}
            subtitle="Verificando sesión de administrador"
          />
        ) : !isAdmin ? (
          <AdminAuthGate onGoPublic={() => navigateTo('/')} />
        ) : isLoadingData ? (
          <LoadingSplash
            exiting={false}
            progress={loadProgress}
            subtitle="Cargando panel actualizado"
          />
        ) : (
          <AdminWorkspace onGoPublic={() => navigateTo('/')} />
        )}
        <ToastShelf />
      </>
    );
  }

  return (
    <>
      {splashMounted && (
        <LoadingSplash
          exiting={splashExiting}
          progress={publicReady ? 100 : loadProgress}
        />
      )}

      {publicReady && (
        <div
          className={`min-h-screen bg-zinc-50 dark:bg-[#0B0B0D] text-zinc-900 dark:text-zinc-100 flex flex-col ${
            contentStage === 'entering'
              ? 'animate-page-enter'
              : contentStage === 'hidden'
              ? 'opacity-0'
              : ''
          }`}
        >
      <TopBar
        brandName={site.brandName}
        activeTab={activeTab}
        showReflections={site.showReflections}
        onSelectTab={handleSelectTab}
      />

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 pb-24 md:pb-16">
        {liveActiveProject ? (
          <ProjectDetailView
            key={liveActiveProject.id}
            project={liveActiveProject}
            backLabel={projectBackLabel}
            onBack={handleCloseProject}
            onSelectProject={handleOpenProject}
            onSelectSubject={handleSelectSubject}
          />
        ) : selectedSubject ? (
          <SubjectDetailView
            subject={selectedSubject}
            onBack={() => setSelectedSubjectId(null)}
            onSelectProject={handleOpenProject}
          />
        ) : (
          <>
            {activeTab === 'inicio' && (
              <PublicHomeView
                onSelectTab={handleSelectTab}
                onSelectSubject={handleSelectSubject}
                onSelectProject={handleOpenProject}
              />
            )}

            {activeTab === 'materias' && (
              <PublicSubjectsView onSelectSubject={handleSelectSubject} />
            )}

            {activeTab === 'perfil' && (
              <PublicProfileView onSelectTab={handleSelectTab} />
            )}

            {activeTab === 'reflexiones' && site.showReflections && (
              <PublicReflectionsView onSelectProject={handleOpenProject} />
            )}

            {activeTab === 'calendario' && (
              <PublicCalendarSection
                onSelectSubject={handleSelectSubject}
                standalone
              />
            )}
          </>
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="border-t border-zinc-200 dark:border-[#24242C] bg-white dark:bg-[#0E0E12] mb-14 md:mb-0">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-display text-sm font-bold text-zinc-950 dark:text-white">
              {site.brandName} · {site.fullName}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {site.footerNote || `${site.institution} · ${site.academicTerm}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 font-medium text-zinc-600 dark:text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Tema claro</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-orange-600" />
                  <span>Tema oscuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>

        </div>
      )}

      <ToastShelf />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <PortfolioProvider>
          <PortfolioRouter />
        </PortfolioProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
