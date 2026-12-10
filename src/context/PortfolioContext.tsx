import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  getDocsFromCache,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  db,
} from '../lib/db';
import {
  auth,
  googleProvider,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from '../lib/firebase';
import { getCachedDocumentBlob, setCachedDocumentBlob } from '../lib/blobCache';
import { fetchPublicSnapshot } from '../lib/publicSnapshot';
import {
  CLOUD_CACHE_TTL_MS,
  getPortfolioMirrorMeta,
  isValidPortfolioBackupJson,
  loadPortfolioMirror,
  markPortfolioCacheDirty,
  PortfolioOfflineSnapshot,
  savePortfolioMirror,
  subscribePortfolioMirrorUpdates,
} from '../lib/portfolioCache';
import {
  AcademicMilestone,
  ADMIN_EMAIL,
  compareProjectsByOrder,
  FIELD_LIMITS,
  GalleryImage,
  MilestoneEventType,
  MilestoneSource,
  normalizePortfolioCategory,
  PedagogicalProject,
  PedagogicalReflection,
  ProjectAttachment,
  ProjectComment,
  ProjectRating,
  ProjectRatingSummary,
  RoadmapFileKind,
  ScheduleDocument,
  ScheduleSemesterKey,
  SiteConfig,
  Subject,
  SubjectRoadmap,
  ToastMessage,
} from '../types/portfolio';
import type { ParsedCalendarEvent } from '../lib/projectAiClient';
import {
  DEFAULT_IMAGES,
  DEPRECATED_COVER_URLS,
  getRecommendedCoverForSubject,
  SAMPLE_ATTACHMENTS,
  SAMPLE_GALLERY,
  SAMPLE_MILESTONES,
  SAMPLE_PROJECTS,
  SAMPLE_REFLECTIONS,
  SAMPLE_SITE_CONFIG,
  SAMPLE_SUBJECTS,
} from '../data/samplePortfolio';
import {
  base64ToBlob,
  fileToBase64,
  generateSafeId,
  isUploadedImage,
  splitBase64IntoChunks,
  triggerBlobDownload,
  validateAttachmentFile,
} from '../lib/fileUtils';
import { isAlertWorthyMilestone, todayIso } from '../lib/dateUtils';
import { sanitizeStoredVideoUrl } from '../lib/videoUtils';
import { sanitizeExternalUrl } from '../lib/profileEntries';
import {
  findDuplicateGeneralScheduleMilestoneIds,
  planDeduplicatedScheduleMerge,
  resolveSubjectIdForEvent,
} from '../lib/scheduleStatus';

interface PortfolioContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  isLoadingData: boolean;
  loadProgress: number;
  hasCloudSite: boolean;
  quotaExceeded: boolean;
  isShowingCachedData: boolean;
  lastSyncedAt: number | null;
  isSyncingCloud: boolean;
  usingSampleFallback: boolean;
  refreshFromCloud: (force?: boolean) => Promise<void>;
  exportPortfolioBackupJson: () => void;
  importPortfolioBackupJson: (jsonText: string) => Promise<{ subjects: number; projects: number }>;
  site: SiteConfig;
  subjects: Subject[];
  subjectRoadmaps: SubjectRoadmap[];
  scheduleDocument: ScheduleDocument | null;
  scheduleDocuments: ScheduleDocument[];
  getScheduleDocument: (key: ScheduleSemesterKey) => ScheduleDocument | null;
  projects: PedagogicalProject[];
  attachments: ProjectAttachment[];
  reflections: PedagogicalReflection[];
  gallery: GalleryImage[];
  milestones: AcademicMilestone[];
  ratings: ProjectRating[];
  comments: ProjectComment[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  signInWithGoogle: (rememberSession?: boolean) => Promise<void>;
  signOutAccount: () => Promise<void>;
  seedInitialPortfolio: () => Promise<void>;
  importCurriculumSubjects: () => Promise<void>;
  missingCurriculumCount: number;
  outdatedSubjectCoversCount: number;
  syncSubjectCoverImages: () => Promise<void>;
  hasPendingPdfProfileSync: boolean;
  applyPdfProfileToCloud: () => Promise<void>;
  saveSiteConfig: (next: SiteConfig, silent?: boolean) => Promise<void>;
  saveShareMessageTemplate: (template: string) => Promise<void>;
  saveSubject: (data: Omit<Subject, 'id'>, existingId?: string) => Promise<string>;
  toggleSubjectPublished: (subject: Subject) => Promise<void>;
  deleteSubject: (subjectId: string) => Promise<void>;
  saveProject: (
    data: Omit<PedagogicalProject, 'id'>,
    existingId?: string,
    newFiles?: File[]
  ) => Promise<string>;
  updateProjectCoverImage: (
    projectId: string,
    coverImage: string,
    silent?: boolean
  ) => Promise<void>;
  updateProjectReflection: (
    projectId: string,
    input: { learningObtained: string; learningImage: string },
    silent?: boolean
  ) => Promise<void>;
  toggleProjectPublished: (project: PedagogicalProject) => Promise<void>;
  reorderProjects: (orderedProjectIds: string[]) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  uploadAttachment: (
    projectId: string,
    file: File,
    published: boolean
  ) => Promise<ProjectAttachment>;
  deleteAttachment: (attachmentId: string) => Promise<void>;
  downloadAttachment: (attachment: ProjectAttachment) => Promise<void>;
  getAttachmentBlob: (attachment: ProjectAttachment) => Promise<Blob>;
  getAttachmentPreviewUrl: (attachment: ProjectAttachment) => Promise<string>;
  getProjectRatingSummary: (projectId: string) => ProjectRatingSummary;
  rateProject: (projectId: string, stars: number) => Promise<void>;
  getSubjectRatingSummary: (subjectId: string) => ProjectRatingSummary;
  rateSubject: (subjectId: string, stars: number) => Promise<void>;
  deleteRating: (ratingId: string) => Promise<void>;
  getProjectComments: (projectId: string) => ProjectComment[];
  addProjectComment: (input: {
    projectId: string;
    firstName: string;
    lastName: string;
    authorRole?: string;
    content: string;
  }) => Promise<void>;
  deleteProjectComment: (commentId: string) => Promise<void>;
  saveReflection: (
    data: Omit<PedagogicalReflection, 'id'>,
    existingId?: string
  ) => Promise<void>;
  togglePinReflection: (reflection: PedagogicalReflection) => Promise<void>;
  toggleReflectionPublished: (reflection: PedagogicalReflection) => Promise<void>;
  deleteReflection: (reflectionId: string) => Promise<void>;
  saveGalleryImage: (
    data: Omit<GalleryImage, 'id'>,
    existingId?: string,
    silent?: boolean
  ) => Promise<void>;
  toggleGalleryPublished: (item: GalleryImage) => Promise<void>;
  deleteGalleryImage: (imageId: string) => Promise<void>;
  saveMilestone: (
    data: Omit<AcademicMilestone, 'id'>,
    existingId?: string,
    silent?: boolean
  ) => Promise<void>;
  toggleMilestoneCompleted: (milestone: AcademicMilestone) => Promise<void>;
  toggleMilestonePublished: (milestone: AcademicMilestone) => Promise<void>;
  markMilestoneNotificationRead: (milestone: AcademicMilestone) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  dismissMilestoneAlert: (milestone: AcademicMilestone) => Promise<void>;
  restoreMilestoneAlert: (milestone: AcademicMilestone) => Promise<void>;
  dismissAllUrgentAlerts: () => Promise<void>;
  deleteMilestone: (milestoneId: string) => Promise<void>;
  getSubjectRoadmap: (subjectId: string) => SubjectRoadmap | null;
  saveSubjectRoadmap: (
    subjectId: string,
    data: Omit<SubjectRoadmap, 'id' | 'subjectId'>,
    options?: {
      file?: File;
      syncedEvents?: ParsedCalendarEvent[];
      replaceSyncedEvents?: boolean;
      silent?: boolean;
    }
  ) => Promise<void>;
  deleteSubjectRoadmap: (subjectId: string) => Promise<void>;
  getSubjectRoadmapBlob: (roadmap: SubjectRoadmap) => Promise<Blob>;
  downloadSubjectRoadmapFile: (roadmap: SubjectRoadmap) => Promise<void>;
  saveGeneralSchedule: (
    data: Omit<ScheduleDocument, 'id'>,
    options?: {
      docId?: ScheduleSemesterKey;
      file?: File;
      syncedEvents?: ParsedCalendarEvent[];
      replaceSyncedEvents?: boolean;
      syncMode?: 'replace' | 'merge';
      silent?: boolean;
    }
  ) => Promise<{ created: number; updated: number; duplicatesSkipped: number; totalEvents: number }>;
  deduplicateGeneralScheduleEvents: (docId?: ScheduleSemesterKey) => Promise<number>;
  deleteGeneralSchedule: (alsoDeleteSyncedEvents?: boolean, docId?: ScheduleSemesterKey) => Promise<void>;
  downloadGeneralScheduleFile: (scheduleDoc: ScheduleDocument) => Promise<void>;
  unreadAlertsCount: number;
  browserNotificationsSupported: boolean;
  browserNotificationsEnabled: boolean;
  requestBrowserNotifications: () => Promise<void>;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

function clampStr(val: string, max: number): string {
  return (val || '').trim().slice(0, max);
}

function sanitizeTags(tags: string[], maxCount: number, maxLen: number): string[] {
  const unique = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = raw.trim().slice(0, maxLen);
    if (clean && !unique.has(clean.toLowerCase())) {
      unique.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= maxCount) break;
    }
  }
  return out;
}

/** Reads a stored timestamp ({ toMillis }) as milliseconds, or undefined. */
function timestampToMs(value: unknown): number | undefined {
  const ts = value as { toMillis?: () => number } | undefined;
  if (!ts || typeof ts.toMillis !== 'function') return undefined;
  const ms = ts.toMillis();
  return Number.isFinite(ms) ? ms : undefined;
}

function sanitizeOptionalId(id: string): string {
  return id && FIELD_LIMITS.idPattern.test(id) ? id : '';
}

function getOrCreateVoterId(): string {
  const storageKey = 'portfolio_voter_id';
  try {
    const existing = window.localStorage.getItem(storageKey);
    if (existing && existing.length >= 8 && existing.length <= 64 && FIELD_LIMITS.idPattern.test(existing)) {
      return existing;
    }
    const created = generateSafeId('v').slice(0, 48);
    window.localStorage.setItem(storageKey, created);
    return created;
  } catch {
    return generateSafeId('v').slice(0, 48);
  }
}

export const PortfolioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [loadProgress, setLoadProgress] = useState(8);
  const [hasCloudSite, setHasCloudSite] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isShowingCachedData, setIsShowingCachedData] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [voterId] = useState<string>(() => getOrCreateVoterId());

  const [cloudSite, setCloudSite] = useState<SiteConfig | null>(null);
  const [cloudSubjects, setCloudSubjects] = useState<Subject[]>([]);
  const [cloudSubjectRoadmaps, setCloudSubjectRoadmaps] = useState<SubjectRoadmap[]>([]);
  const [cloudScheduleDocuments, setCloudScheduleDocuments] = useState<ScheduleDocument[]>([]);
  const [cloudProjects, setCloudProjects] = useState<PedagogicalProject[]>([]);
  const [cloudAttachments, setCloudAttachments] = useState<ProjectAttachment[]>([]);
  const [cloudReflections, setCloudReflections] = useState<PedagogicalReflection[]>([]);
  const [cloudGallery, setCloudGallery] = useState<GalleryImage[]>([]);
  const [cloudMilestones, setCloudMilestones] = useState<AcademicMilestone[]>([]);
  const [cloudRatings, setCloudRatings] = useState<ProjectRating[]>([]);
  const [cloudComments, setCloudComments] = useState<ProjectComment[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [browserNotificationsEnabled, setBrowserNotificationsEnabled] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission === 'granted';
    }
    return false;
  });

  const isAdmin = useMemo(() => {
    if (!user || !user.email || !user.emailVerified) return false;
    return user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase();
  }, [user]);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = generateSafeId('toast');
    setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const applySnapshotToState = useCallback(
    (snap: Partial<PortfolioOfflineSnapshot>, options?: { fromCache?: boolean }) => {
      if (typeof snap.hasCloudSite === 'boolean') {
        setHasCloudSite(snap.hasCloudSite);
      } else if (snap.site) {
        setHasCloudSite(true);
      }
      if (snap.site !== undefined) setCloudSite(snap.site);
      if (Array.isArray(snap.subjects)) setCloudSubjects(snap.subjects);
      if (Array.isArray(snap.subjectRoadmaps)) setCloudSubjectRoadmaps(snap.subjectRoadmaps);
      if (Array.isArray(snap.scheduleDocuments)) setCloudScheduleDocuments(snap.scheduleDocuments);
      if (Array.isArray(snap.projects)) setCloudProjects(snap.projects);
      if (Array.isArray(snap.attachments)) setCloudAttachments(snap.attachments);
      if (Array.isArray(snap.reflections)) setCloudReflections(snap.reflections);
      if (Array.isArray(snap.gallery)) setCloudGallery(snap.gallery);
      if (Array.isArray(snap.milestones)) setCloudMilestones(snap.milestones);
      if (Array.isArray(snap.ratings)) setCloudRatings(snap.ratings);
      if (Array.isArray(snap.comments)) setCloudComments(snap.comments);
      if (typeof snap.savedAt === 'number' && snap.savedAt > 0) {
        setLastSyncedAt(snap.savedAt);
      }
      if (options?.fromCache !== undefined) {
        setIsShowingCachedData(options.fromCache);
      }
    },
    []
  );

  const pendingMirrorBroadcastRef = useRef(false);

  const notifyMutationCommitted = useCallback(() => {
    pendingMirrorBroadcastRef.current = true;
    setLastSyncedAt(Date.now());
    setIsShowingCachedData(false);
  }, []);

  const handleMutationError = useCallback(
    (error: unknown, operationType: OperationType, path: string | null): never => {
      if (isQuotaExceededError(error)) {
        setQuotaExceeded(true);
        pushToast({
          title: 'Cuota diaria de Firestore alcanzada',
          description: 'Las lecturas y escrituras en la nube se reanudarán al restablecerse el límite diario.',
          tone: 'warning',
        });
        throw new Error(
          'Se alcanzó el límite diario de la base de datos. Intenta nuevamente cuando se restablezca la cuota o descarga tu respaldo JSON.'
        );
      }
      handleFirestoreError(error, operationType, path);
    },
    [pushToast]
  );

  // Persist IndexedDB offline mirror automatically whenever real cloud data is present
  useEffect(() => {
    const hasData =
      hasCloudSite ||
      cloudSubjects.length > 0 ||
      cloudProjects.length > 0 ||
      cloudReflections.length > 0 ||
      cloudGallery.length > 0 ||
      cloudMilestones.length > 0;
    if (!hasData) return;

    const timer = window.setTimeout(() => {
      const now = lastSyncedAt || Date.now();
      void savePortfolioMirror({
        version: 1,
        savedAt: now,
        isAdminSnapshot: isAdmin,
        hasCloudSite,
        site: cloudSite,
        subjects: cloudSubjects,
        subjectRoadmaps: cloudSubjectRoadmaps,
        scheduleDocuments: cloudScheduleDocuments,
        projects: cloudProjects,
        attachments: cloudAttachments,
        reflections: cloudReflections,
        gallery: cloudGallery,
        milestones: cloudMilestones,
        ratings: cloudRatings,
        comments: cloudComments,
      }).then(() => {
        if (pendingMirrorBroadcastRef.current) {
          pendingMirrorBroadcastRef.current = false;
          markPortfolioCacheDirty('mutation');
        }
      });
    }, 150);

    return () => window.clearTimeout(timer);
  }, [
    isAdmin,
    hasCloudSite,
    cloudSite,
    cloudSubjects,
    cloudSubjectRoadmaps,
    cloudScheduleDocuments,
    cloudProjects,
    cloudAttachments,
    cloudReflections,
    cloudGallery,
    cloudMilestones,
    cloudRatings,
    cloudComments,
    lastSyncedAt,
  ]);

  const mapSiteData = useCallback((d: Record<string, unknown>): SiteConfig => {
    return {
      brandName: String(d.brandName || SAMPLE_SITE_CONFIG.brandName),
      heroTagline: String(d.heroTagline || ''),
      fullName: String(d.fullName || SAMPLE_SITE_CONFIG.fullName),
      roleTitle: String(d.roleTitle || ''),
      institution: String(d.institution || ''),
      courseName: String(d.courseName || ''),
      academicTerm: String(d.academicTerm || ''),
      publicEmail: String(d.publicEmail || ''),
      whatsappNumber:
        typeof d.whatsappNumber === 'string'
          ? d.whatsappNumber
          : SAMPLE_SITE_CONFIG.whatsappNumber,
      whatsappMessage:
        typeof d.whatsappMessage === 'string'
          ? d.whatsappMessage
          : SAMPLE_SITE_CONFIG.whatsappMessage,
      location: String(d.location || ''),
      supervisorName: String(d.supervisorName || ''),
      bio: String(d.bio || ''),
      teachingPhilosophy: String(d.teachingPhilosophy || ''),
      photoDataUrl: String(d.photoDataUrl || DEFAULT_IMAGES.portrait),
      footerNote: String(d.footerNote || ''),
      showPublicEmail: Boolean(d.showPublicEmail),
      showWhatsappButton: d.showWhatsappButton !== false,
      showReflections: d.showReflections !== false,
      showGallery: d.showGallery !== false,
      showMilestones: Boolean(d.showMilestones),
      workExperience:
        typeof d.workExperience === 'string'
          ? d.workExperience
          : SAMPLE_SITE_CONFIG.workExperience,
      educationAndAwards:
        typeof d.educationAndAwards === 'string'
          ? d.educationAndAwards
          : SAMPLE_SITE_CONFIG.educationAndAwards,
      ventureName:
        typeof d.ventureName === 'string' ? d.ventureName : SAMPLE_SITE_CONFIG.ventureName,
      ventureUrl:
        typeof d.ventureUrl === 'string' ? d.ventureUrl : SAMPLE_SITE_CONFIG.ventureUrl,
      ventureDescription:
        typeof d.ventureDescription === 'string'
          ? d.ventureDescription
          : SAMPLE_SITE_CONFIG.ventureDescription,
      interestsAndFocus:
        typeof d.interestsAndFocus === 'string'
          ? d.interestsAndFocus
          : SAMPLE_SITE_CONFIG.interestsAndFocus,
      interestsTopics:
        typeof d.interestsTopics === 'string'
          ? d.interestsTopics
          : SAMPLE_SITE_CONFIG.interestsTopics,
      trainingObjective:
        typeof d.trainingObjective === 'string'
          ? d.trainingObjective
          : SAMPLE_SITE_CONFIG.trainingObjective,
      shareMessageTemplate:
        typeof d.shareMessageTemplate === 'string' ? d.shareMessageTemplate : '',
    };
  }, []);

  const refreshFromCloud = useCallback(
    async (force = false) => {
      if (!authReady) return;
      setIsSyncingCloud(true);

      let completedSteps = 0;
      const totalSteps = 11;
      const tickProgress = () => {
        completedSteps += 1;
        setLoadProgress(Math.min(98, 15 + Math.round((completedSteps / totalSteps) * 80)));
      };

      // Step 1: Hydrate immediately from IndexedDB offline mirror (0 Firestore reads)
      const mirror = await loadPortfolioMirror();
      const mirrorHasData = Boolean(
        mirror &&
          (mirror.hasCloudSite ||
            mirror.subjects.length > 0 ||
            mirror.projects.length > 0 ||
            mirror.reflections.length > 0 ||
            mirror.gallery.length > 0 ||
            mirror.milestones.length > 0)
      );

      if (mirror && mirrorHasData) {
        applySnapshotToState(mirror, { fromCache: true });
      }

      const meta = getPortfolioMirrorMeta();
      const cacheIsFresh =
        !force &&
        mirrorHasData &&
        mirror &&
        Date.now() - mirror.savedAt < CLOUD_CACHE_TTL_MS &&
        mirror.savedAt >= (meta?.dirtyAt || 0) &&
        (!isAdmin || mirror.isAdminSnapshot);

      if (cacheIsFresh) {
        setLoadProgress(100);
        setIsLoadingData(false);
        setIsSyncingCloud(false);
        return;
      }

      let anyQuotaError = false;
      let anyServerSuccess = false;

      // Public visitors read one shared, CDN-cached snapshot instead of
      // querying Firestore directly (saves the free daily read quota).
      // The admin always reads Firestore live. If the snapshot is not
      // available, fall back to the Firestore queries below.
      const publicSnapshot = isAdmin ? null : await fetchPublicSnapshot();

      const fetchListWithCacheFallback = async <T,>(
        q: ReturnType<typeof query>,
        mapper: (id: string, data: Record<string, unknown>) => T,
        pathLabel: string,
        optionalCollection = false
      ): Promise<T[] | null> => {
        const snapshotDocs = publicSnapshot?.collections[pathLabel];
        if (snapshotDocs) {
          anyServerSuccess = true;
          tickProgress();
          return snapshotDocs.map((d) => mapper(d.id, d.data));
        }
        try {
          const snap = await getDocs(q);
          anyServerSuccess = true;
          tickProgress();
          return snap.docs.map((d) => mapper(d.id, d.data() as Record<string, unknown>));
        } catch (err) {
          if (isQuotaExceededError(err)) {
            anyQuotaError = true;
            try {
              const cachedSnap = await getDocsFromCache(q);
              tickProgress();
              if (!cachedSnap.empty) {
                return cachedSnap.docs.map((d) =>
                  mapper(d.id, d.data() as Record<string, unknown>)
                );
              }
            } catch {
              // IndexedDB SDK cache miss
            }
            tickProgress();
            return null;
          }
          tickProgress();
          if (optionalCollection) {
            return null;
          }
          try {
            handleFirestoreError(err, OperationType.LIST, pathLabel);
          } catch {
            // Surface safely via quota/cached fallback if needed
            anyQuotaError = true;
          }
          return null;
        }
      };

      const sitePromise = (async (): Promise<{
        found: boolean;
        site: SiteConfig | null;
      } | null> => {
        if (publicSnapshot) {
          anyServerSuccess = true;
          tickProgress();
          return publicSnapshot.site
            ? { found: true, site: mapSiteData(publicSnapshot.site) }
            : { found: false, site: null };
        }
        const siteRef = doc(db, 'portfolio', 'site');
        try {
          const snap = await getDoc(siteRef);
          anyServerSuccess = true;
          tickProgress();
          if (snap.exists()) {
            return { found: true, site: mapSiteData(snap.data() as Record<string, unknown>) };
          }
          return { found: false, site: null };
        } catch (err) {
          if (isQuotaExceededError(err)) {
            anyQuotaError = true;
            try {
              const cachedSnap = await getDocFromCache(siteRef);
              tickProgress();
              if (cachedSnap.exists()) {
                return {
                  found: true,
                  site: mapSiteData(cachedSnap.data() as Record<string, unknown>),
                };
              }
            } catch {
              // Cache miss
            }
            tickProgress();
            return null;
          }
          tickProgress();
          return null;
        }
      })();

      const subjectsQuery = isAdmin
        ? query(collection(db, 'subjects'), limit(100))
        : query(collection(db, 'subjects'), where('published', '==', true), limit(100));

      const projectsQuery = isAdmin
        ? query(collection(db, 'projects'), limit(200))
        : query(collection(db, 'projects'), where('published', '==', true), limit(200));

      const attachmentsQuery = isAdmin
        ? query(collection(db, 'attachments'), limit(300))
        : query(collection(db, 'attachments'), where('published', '==', true), limit(300));

      const reflectionsQuery = isAdmin
        ? query(collection(db, 'reflections'), limit(200))
        : query(collection(db, 'reflections'), where('published', '==', true), limit(200));

      const galleryQuery = isAdmin
        ? query(collection(db, 'gallery'), limit(200))
        : query(collection(db, 'gallery'), where('published', '==', true), limit(200));

      const milestonesQuery = isAdmin
        ? query(collection(db, 'milestones'), limit(500))
        : query(collection(db, 'milestones'), where('published', '==', true), limit(500));

      const roadmapsQuery = isAdmin
        ? query(collection(db, 'subjectRoadmaps'), limit(100))
        : query(collection(db, 'subjectRoadmaps'), where('published', '==', true), limit(100));

      const scheduleDocsQuery = isAdmin
        ? query(collection(db, 'scheduleDocuments'), limit(20))
        : query(collection(db, 'scheduleDocuments'), where('published', '==', true), limit(20));

      const ratingsQuery = query(
        collection(db, 'ratings'),
        where('stars', '>=', 1),
        where('stars', '<=', 5),
        limit(1000)
      );

      const commentsQuery = isAdmin
        ? query(collection(db, 'comments'), limit(500))
        : query(collection(db, 'comments'), where('published', '==', true), limit(500));

      const [
        siteRes,
        subjectsRes,
        projectsRes,
        attachmentsRes,
        reflectionsRes,
        galleryRes,
        milestonesRes,
        roadmapsRes,
        scheduleRes,
        ratingsRes,
        commentsRes,
      ] = await Promise.all([
        sitePromise,
        fetchListWithCacheFallback<Subject>(
          subjectsQuery,
          (id, data) => {
            const rawCover = String(data.coverImage || '');
            const subjCode = String(data.code || 'MAT');
            const subjName = String(data.name || '');
            const resolvedCover =
              !rawCover || DEPRECATED_COVER_URLS.has(rawCover)
                ? getRecommendedCoverForSubject({ id, code: subjCode, name: subjName })
                : rawCover;
            return {
              id,
              code: subjCode,
              name: subjName,
              term: String(data.term || ''),
              professor: String(data.professor || ''),
              shortDescription: String(data.shortDescription || ''),
              fullDescription: String(data.fullDescription || ''),
              pedagogicalFocus: String(data.pedagogicalFocus || ''),
              accentTone: (data.accentTone || 'vibrant') as Subject['accentTone'],
              coverImage: resolvedCover,
              order: Number(data.order ?? 0),
              published: Boolean(data.published),
            };
          },
          'subjects'
        ),
        fetchListWithCacheFallback<PedagogicalProject>(
          projectsQuery,
          (id, data) => ({
            id,
            subjectId: String(data.subjectId || ''),
            code: String(data.code || 'TP-01'),
            title: String(data.title || ''),
            category: normalizePortfolioCategory(data.category),
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            date: String(data.date || todayIso()),
            summary: String(data.summary || ''),
            processDescription: String(data.processDescription || ''),
            learningObtained: String(data.learningObtained || ''),
            competencies: String(data.competencies || ''),
            reviewState: (data.reviewState || 'validado') as PedagogicalProject['reviewState'],
            coverImage: String(data.coverImage || ''),
            learningImage: String(data.learningImage || ''),
            videoUrl: String(data.videoUrl || ''),
            order:
              typeof data.order === 'number' && Number.isFinite(data.order)
                ? data.order
                : undefined,
            published: Boolean(data.published),
          }),
          'projects'
        ),
        fetchListWithCacheFallback<ProjectAttachment>(
          attachmentsQuery,
          (id, data) => ({
            id,
            projectId: String(data.projectId),
            fileName: String(data.fileName),
            fileKind: data.fileKind as ProjectAttachment['fileKind'],
            mimeType: String(data.mimeType),
            sizeBytes: Number(data.sizeBytes || 0),
            chunkCount: Number(data.chunkCount || 1),
            published: Boolean(data.published),
          }),
          'attachments'
        ),
        fetchListWithCacheFallback<PedagogicalReflection>(
          reflectionsQuery,
          (id, data) => ({
            id,
            subjectId: String(data.subjectId || ''),
            projectId: String(data.projectId || ''),
            title: String(data.title || ''),
            content: String(data.content || ''),
            imageDataUrl: String(data.imageDataUrl || ''),
            category: normalizePortfolioCategory(data.category),
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            pinned: Boolean(data.pinned),
            published: Boolean(data.published),
            date: String(data.date || todayIso()),
          }),
          'reflections'
        ),
        fetchListWithCacheFallback<GalleryImage>(
          galleryQuery,
          (id, data) => ({
            id,
            subjectId: String(data.subjectId || ''),
            projectId: String(data.projectId || ''),
            title: String(data.title || ''),
            caption: String(data.caption || ''),
            imageDataUrl: String(data.imageDataUrl || ''),
            date: String(data.date || todayIso()),
            published: Boolean(data.published),
          }),
          'gallery'
        ),
        fetchListWithCacheFallback<AcademicMilestone>(
          milestonesQuery,
          (id, data) => {
            const rawSource = String(data.source || 'manual');
            const source: MilestoneSource =
              rawSource === 'general_schedule' || rawSource === 'subject_roadmap'
                ? rawSource
                : 'manual';
            const rawEventType = String(data.eventType || 'hito');
            const eventType: MilestoneEventType =
              rawEventType === 'clase' ||
              rawEventType === 'entrega' ||
              rawEventType === 'evaluacion' ||
              rawEventType === 'encuentro' ||
              rawEventType === 'feriado' ||
              rawEventType === 'hito'
                ? rawEventType
                : 'hito';
            return {
              id,
              subjectId: String(data.subjectId || ''),
              projectId: String(data.projectId || ''),
              title: String(data.title || ''),
              dueDate: String(data.dueDate || todayIso()),
              dueTime: String(data.dueTime || ''),
              endDate: typeof data.endDate === 'string' ? data.endDate : '',
              category: normalizePortfolioCategory(data.category),
              notes: String(data.notes || ''),
              priority: (data.priority || 'media') as AcademicMilestone['priority'],
              source,
              sourceDocId: typeof data.sourceDocId === 'string' ? data.sourceDocId : '',
              eventType,
              completed: Boolean(data.completed),
              notificationRead: Boolean(data.notificationRead),
              alertDismissed: Boolean(data.alertDismissed),
              published: Boolean(data.published),
            };
          },
          'milestones'
        ),
        fetchListWithCacheFallback<SubjectRoadmap>(
          roadmapsQuery,
          (id, data) => {
            const rawKind = String(data.fileKind || 'none');
            const fileKind: RoadmapFileKind =
              rawKind === 'pdf' || rawKind === 'word' ? rawKind : 'none';
            return {
              id,
              subjectId: String(data.subjectId || id),
              title: String(data.title || 'Hoja de ruta'),
              fileName: String(data.fileName || ''),
              fileKind,
              mimeType: String(data.mimeType || ''),
              sizeBytes: Number(data.sizeBytes || 0),
              chunkCount: Number(data.chunkCount || 0),
              summary: String(data.summary || ''),
              objectives: String(data.objectives || ''),
              structuredContent: String(data.structuredContent || ''),
              evaluationCriteria: String(data.evaluationCriteria || ''),
              scheduleNotes: String(data.scheduleNotes || ''),
              published: Boolean(data.published),
            };
          },
          'subjectRoadmaps',
          true
        ),
        fetchListWithCacheFallback<ScheduleDocument>(
          scheduleDocsQuery,
          (id, data) => {
            const rawKind = String(data.fileKind || 'none');
            const fileKind: RoadmapFileKind =
              rawKind === 'pdf' || rawKind === 'word' ? rawKind : 'none';
            const rawKey = String(data.semesterKey || id);
            const semesterKey: ScheduleSemesterKey =
              rawKey === 'semestre_1' ||
              rawKey === 'semestre_2' ||
              rawKey === 'semestre_3' ||
              rawKey === 'general'
                ? rawKey
                : 'general';
            return {
              id,
              semesterKey,
              title: String(data.title || 'Cronograma general'),
              academicTerm: String(data.academicTerm || ''),
              summary: String(data.summary || ''),
              fileName: String(data.fileName || ''),
              fileKind,
              mimeType: String(data.mimeType || ''),
              sizeBytes: Number(data.sizeBytes || 0),
              chunkCount: Number(data.chunkCount || 0),
              eventCount: Number(data.eventCount || 0),
              published: Boolean(data.published),
            };
          },
          'scheduleDocuments',
          true
        ),
        fetchListWithCacheFallback<ProjectRating>(
          ratingsQuery,
          (id, data) => ({
            id,
            projectId: String(data.projectId || ''),
            voterId: String(data.voterId || ''),
            stars: Number(data.stars || 0),
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          }),
          'ratings'
        ),
        fetchListWithCacheFallback<ProjectComment>(
          commentsQuery,
          (id, data) => {
            const rawCreated = data.createdAt as { toMillis?: () => number } | undefined;
            const createdAtMs =
              rawCreated && typeof rawCreated.toMillis === 'function'
                ? rawCreated.toMillis()
                : Date.now();
            return {
              id,
              projectId: String(data.projectId || ''),
              firstName: String(data.firstName || ''),
              lastName: String(data.lastName || ''),
              authorRole: String(data.authorRole || ''),
              content: String(data.content || ''),
              published: Boolean(data.published),
              createdAtMs,
            };
          },
          'comments'
        ),
      ]);

      const sortOrderRank: Record<string, number> = {
        semestre_1: 1,
        semestre_2: 2,
        semestre_3: 3,
        general: 4,
      };

      const sortedSubjects = subjectsRes
        ? [...subjectsRes].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
        : null;
      const sortedProjects = projectsRes ? [...projectsRes].sort(compareProjectsByOrder) : null;
      const sortedReflections = reflectionsRes
        ? [...reflectionsRes].sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.date.localeCompare(a.date);
          })
        : null;
      const sortedGallery = galleryRes
        ? [...galleryRes].sort((a, b) => b.date.localeCompare(a.date))
        : null;
      const sortedSchedules = scheduleRes
        ? [...scheduleRes].sort((a, b) => (sortOrderRank[a.id] ?? 9) - (sortOrderRank[b.id] ?? 9))
        : null;
      const sortedComments = commentsRes
        ? [...commentsRes].sort((a, b) => b.createdAtMs - a.createdAtMs)
        : null;

      if (siteRes !== null) {
        setHasCloudSite(siteRes.found);
        setCloudSite(siteRes.site);
      }
      if (sortedSubjects !== null) setCloudSubjects(sortedSubjects);
      if (sortedProjects !== null) setCloudProjects(sortedProjects);
      if (attachmentsRes !== null) setCloudAttachments(attachmentsRes);
      if (sortedReflections !== null) setCloudReflections(sortedReflections);
      if (sortedGallery !== null) setCloudGallery(sortedGallery);
      if (milestonesRes !== null) setCloudMilestones(milestonesRes);
      if (roadmapsRes !== null) setCloudSubjectRoadmaps(roadmapsRes);
      if (sortedSchedules !== null) setCloudScheduleDocuments(sortedSchedules);
      if (ratingsRes !== null) setCloudRatings(ratingsRes);
      if (sortedComments !== null) setCloudComments(sortedComments);

      const now = Date.now();
      if (anyServerSuccess && !anyQuotaError) {
        setQuotaExceeded(false);
        setIsShowingCachedData(false);
        setLastSyncedAt(now);
      } else if (anyQuotaError) {
        setQuotaExceeded(true);
        const recoveredSomething = Boolean(
          mirrorHasData ||
            siteRes?.found ||
            (sortedSubjects && sortedSubjects.length > 0) ||
            (sortedProjects && sortedProjects.length > 0)
        );
        setIsShowingCachedData(recoveredSomething);
      }

      setLoadProgress(100);
      setIsLoadingData(false);
      setIsSyncingCloud(false);

      if (force && anyServerSuccess && !anyQuotaError) {
        pushToast({
          title: 'Portafolio sincronizado con la nube',
          description: 'Se actualizó la copia local para tus presentaciones.',
          tone: 'success',
        });
      } else if (force && anyQuotaError) {
        pushToast({
          title: 'Cuota diaria de Firestore alcanzada',
          description: 'Mostrando la última copia disponible en caché.',
          tone: 'warning',
        });
      }
    },
    [authReady, isAdmin, applySnapshotToState, mapSiteData, pushToast]
  );

  useEffect(() => {
    if (!authReady) return;
    void refreshFromCloud(false);
  }, [authReady, isAdmin, refreshFromCloud]);

  // Listen to same-browser tab updates (e.g. edits made in /admin) with 0 Firestore reads
  useEffect(() => {
    return subscribePortfolioMirrorUpdates(() => {
      void loadPortfolioMirror().then((mirror) => {
        if (mirror) {
          applySnapshotToState(mirror, { fromCache: true });
        }
      });
    });
  }, [applySnapshotToState]);

  const exportPortfolioBackupJson = useCallback(() => {
    const payload: PortfolioOfflineSnapshot = {
      version: 1,
      savedAt: Date.now(),
      isAdminSnapshot: isAdmin,
      hasCloudSite,
      site: cloudSite || SAMPLE_SITE_CONFIG,
      subjects: cloudSubjects,
      subjectRoadmaps: cloudSubjectRoadmaps,
      scheduleDocuments: cloudScheduleDocuments,
      projects: cloudProjects,
      attachments: cloudAttachments,
      reflections: cloudReflections,
      gallery: cloudGallery,
      milestones: cloudMilestones,
      ratings: cloudRatings,
      comments: cloudComments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, `respaldo-portafolio-${todayIso()}.json`);
    pushToast({
      title: 'Respaldo descargado (.json)',
      description: `${cloudSubjects.length} materias y ${cloudProjects.length} trabajos guardados.`,
      tone: 'success',
    });
  }, [
    isAdmin,
    hasCloudSite,
    cloudSite,
    cloudSubjects,
    cloudSubjectRoadmaps,
    cloudScheduleDocuments,
    cloudProjects,
    cloudAttachments,
    cloudReflections,
    cloudGallery,
    cloudMilestones,
    cloudRatings,
    cloudComments,
    pushToast,
  ]);

  const importPortfolioBackupJson = useCallback(
    async (jsonText: string): Promise<{ subjects: number; projects: number }> => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(jsonText);
      } catch {
        throw new Error('El archivo seleccionado no es un respaldo JSON válido.');
      }
      if (!isValidPortfolioBackupJson(parsed)) {
        throw new Error('El archivo JSON no corresponde a un respaldo del portafolio.');
      }

      const now = Date.now();
      const snapshot: PortfolioOfflineSnapshot = {
        version: 1,
        savedAt: now,
        isAdminSnapshot: true,
        hasCloudSite: Boolean(parsed.site),
        site: parsed.site ?? cloudSite,
        subjects: Array.isArray(parsed.subjects) ? parsed.subjects : cloudSubjects,
        subjectRoadmaps: Array.isArray(parsed.subjectRoadmaps)
          ? parsed.subjectRoadmaps
          : cloudSubjectRoadmaps,
        scheduleDocuments: Array.isArray(parsed.scheduleDocuments)
          ? parsed.scheduleDocuments
          : cloudScheduleDocuments,
        projects: Array.isArray(parsed.projects) ? parsed.projects : cloudProjects,
        attachments: Array.isArray(parsed.attachments) ? parsed.attachments : cloudAttachments,
        reflections: Array.isArray(parsed.reflections) ? parsed.reflections : cloudReflections,
        gallery: Array.isArray(parsed.gallery) ? parsed.gallery : cloudGallery,
        milestones: Array.isArray(parsed.milestones) ? parsed.milestones : cloudMilestones,
        ratings: Array.isArray(parsed.ratings) ? parsed.ratings : cloudRatings,
        comments: Array.isArray(parsed.comments) ? parsed.comments : cloudComments,
      };

      applySnapshotToState(snapshot, { fromCache: true });
      await savePortfolioMirror(snapshot);
      markPortfolioCacheDirty('backup');

      pushToast({
        title: 'Respaldo restaurado en este navegador',
        description: `${snapshot.subjects.length} materias y ${snapshot.projects.length} trabajos visibles.`,
        tone: 'success',
      });
      return {
        subjects: snapshot.subjects.length,
        projects: snapshot.projects.length,
      };
    },
    [
      cloudSite,
      cloudSubjects,
      cloudSubjectRoadmaps,
      cloudScheduleDocuments,
      cloudProjects,
      cloudAttachments,
      cloudReflections,
      cloudGallery,
      cloudMilestones,
      cloudRatings,
      cloudComments,
      applySnapshotToState,
      pushToast,
    ]
  );

  // If the admin has not published anything to Firestore yet, display polished showcase data
  const hasAnyCloudData =
    hasCloudSite ||
    cloudSubjects.length > 0 ||
    cloudProjects.length > 0 ||
    cloudReflections.length > 0 ||
    cloudGallery.length > 0 ||
    cloudMilestones.length > 0;

  const usingSampleFallback = !isLoadingData && !hasAnyCloudData;

  const site = cloudSite || SAMPLE_SITE_CONFIG;
  const subjects = usingSampleFallback ? SAMPLE_SUBJECTS : cloudSubjects;
  const projects = usingSampleFallback ? SAMPLE_PROJECTS : cloudProjects;
  const attachments = usingSampleFallback ? SAMPLE_ATTACHMENTS : cloudAttachments;
  const reflections = usingSampleFallback ? SAMPLE_REFLECTIONS : cloudReflections;
  const rawGallery = usingSampleFallback ? SAMPLE_GALLERY : cloudGallery;
  // An image linked to a work always belongs to that work's subject, even if
  // its own subjectId was saved with another subject.
  const gallery = useMemo(() => {
    const subjectByProject = new Map(projects.map((p) => [p.id, p.subjectId]));
    return rawGallery.map((img) => {
      const projectSubjectId = img.projectId ? subjectByProject.get(img.projectId) : undefined;
      return projectSubjectId && projectSubjectId !== img.subjectId
        ? { ...img, subjectId: projectSubjectId }
        : img;
    });
  }, [rawGallery, projects]);
  const milestones = usingSampleFallback ? SAMPLE_MILESTONES : cloudMilestones;

  const requireAdmin = useCallback(() => {
    if (!isAdmin) {
      throw new Error('Acceso restringido al administrador autorizado.');
    }
  }, [isAdmin]);

  const signInWithGoogle = useCallback(async (rememberSession = true) => {
    try {
      await setPersistence(
        auth,
        rememberSession ? browserLocalPersistence : browserSessionPersistence
      ).catch(() => {
        // Fallback to default SDK persistence if storage mode is restricted
      });
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user.email?.toLowerCase() !== ADMIN_EMAIL.toLowerCase()) {
        pushToast({
          title: 'Cuenta sin permisos de administración',
          description: `Inicia sesión con ${ADMIN_EMAIL} para gestionar el panel /admin.`,
          tone: 'warning',
        });
      } else {
        pushToast({
          title: 'Acceso de administrador concedido',
          description: rememberSession
            ? 'Tu sesión quedará guardada en este navegador hasta que cierres sesión.'
            : 'Sesión activa solo durante esta pestaña.',
          tone: 'success',
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'No se pudo iniciar sesión.';
      if (!msg.includes('popup-closed-by-user')) {
        pushToast({ title: 'Error de autenticación', description: msg, tone: 'error' });
      }
    }
  }, [pushToast]);

  const signOutAccount = useCallback(async () => {
    await signOut(auth);
    pushToast({ title: 'Sesión de administrador cerrada', tone: 'neutral' });
  }, [pushToast]);

  const seedInitialPortfolio = useCallback(async () => {
    requireAdmin();
    const now = serverTimestamp();

    try {
      // Batch 1: Site Config + Subjects
      const batch1 = writeBatch(db);
      batch1.set(doc(db, 'portfolio', 'site'), {
        ...SAMPLE_SITE_CONFIG,
        fullName: clampStr(user?.displayName || SAMPLE_SITE_CONFIG.fullName, FIELD_LIMITS.site.fullName),
        publicEmail: clampStr(user?.email || SAMPLE_SITE_CONFIG.publicEmail, FIELD_LIMITS.site.publicEmail),
        updatedAt: now,
      });

      SAMPLE_SUBJECTS.forEach((subj) => {
        batch1.set(doc(db, 'subjects', subj.id), {
          code: subj.code,
          name: subj.name,
          term: subj.term,
          professor: subj.professor,
          shortDescription: subj.shortDescription,
          fullDescription: subj.fullDescription,
          pedagogicalFocus: subj.pedagogicalFocus,
          accentTone: subj.accentTone,
          coverImage: subj.coverImage,
          order: subj.order,
          published: subj.published,
          createdAt: now,
          updatedAt: now,
        });
      });
      await batch1.commit();

      // Batch 2: Projects, Reflections, Gallery, Milestones
      const batch2 = writeBatch(db);
      SAMPLE_PROJECTS.forEach((p) => {
        batch2.set(doc(db, 'projects', p.id), {
          subjectId: p.subjectId,
          code: p.code,
          title: p.title,
          category: p.category,
          tags: p.tags,
          date: p.date,
          summary: p.summary,
          processDescription: p.processDescription,
          learningObtained: p.learningObtained,
          competencies: p.competencies,
          reviewState: p.reviewState,
          coverImage: p.coverImage,
          published: p.published,
          createdAt: now,
          updatedAt: now,
        });
      });

      SAMPLE_REFLECTIONS.forEach((r) => {
        batch2.set(doc(db, 'reflections', r.id), {
          subjectId: r.subjectId,
          projectId: r.projectId,
          title: r.title,
          content: r.content,
          category: r.category,
          tags: r.tags,
          pinned: r.pinned,
          published: r.published,
          date: r.date,
          createdAt: now,
          updatedAt: now,
        });
      });

      SAMPLE_GALLERY.forEach((g) => {
        batch2.set(doc(db, 'gallery', g.id), {
          subjectId: g.subjectId,
          projectId: g.projectId || '',
          title: g.title,
          caption: g.caption,
          imageDataUrl: g.imageDataUrl,
          date: g.date,
          published: g.published,
          createdAt: now,
          updatedAt: now,
        });
      });

      SAMPLE_MILESTONES.forEach((m) => {
        batch2.set(doc(db, 'milestones', m.id), {
          subjectId: m.subjectId,
          projectId: m.projectId,
          title: m.title,
          dueDate: m.dueDate,
          dueTime: m.dueTime,
          category: m.category,
          notes: m.notes,
          priority: m.priority,
          completed: m.completed,
          notificationRead: m.notificationRead,
          published: m.published,
          createdAt: now,
          updatedAt: now,
        });
      });
      await batch2.commit();

      const seededSite: SiteConfig = {
        ...SAMPLE_SITE_CONFIG,
        fullName: clampStr(user?.displayName || SAMPLE_SITE_CONFIG.fullName, FIELD_LIMITS.site.fullName),
        publicEmail: clampStr(user?.email || SAMPLE_SITE_CONFIG.publicEmail, FIELD_LIMITS.site.publicEmail),
      };
      setHasCloudSite(true);
      setCloudSite(seededSite);
      setCloudSubjects([...SAMPLE_SUBJECTS].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)));
      setCloudProjects([...SAMPLE_PROJECTS].sort(compareProjectsByOrder));
      setCloudReflections(SAMPLE_REFLECTIONS);
      setCloudGallery(SAMPLE_GALLERY);
      setCloudMilestones(SAMPLE_MILESTONES);
      notifyMutationCommitted();

      pushToast({
        title: 'Portafolio inicial publicado en la nube',
        description: 'Las 18 materias de la malla curricular ya están listas para editar en vivo.',
        tone: 'success',
      });
    } catch (error) {
      handleMutationError(error, OperationType.WRITE, 'portfolio/site');
    }
  }, [requireAdmin, user, pushToast, notifyMutationCommitted, handleMutationError]);

  const missingCurriculumSubjects = useMemo(() => {
    const existingIds = new Set(cloudSubjects.map((s) => s.id));
    const existingNames = new Set(cloudSubjects.map((s) => s.name.trim().toLowerCase()));
    return SAMPLE_SUBJECTS.filter(
      (subj) => !existingIds.has(subj.id) && !existingNames.has(subj.name.trim().toLowerCase())
    );
  }, [cloudSubjects]);

  const missingCurriculumCount = usingSampleFallback ? 0 : missingCurriculumSubjects.length;

  const importCurriculumSubjects = useCallback(async () => {
    requireAdmin();
    if (missingCurriculumSubjects.length === 0) {
      pushToast({
        title: 'Malla curricular completa',
        description: 'Las 18 materias oficiales ya se encuentran cargadas en tu nube.',
        tone: 'neutral',
      });
      return;
    }

    const now = serverTimestamp();
    try {
      const batch = writeBatch(db);
      missingCurriculumSubjects.forEach((subj) => {
        batch.set(doc(db, 'subjects', subj.id), {
          code: subj.code,
          name: subj.name,
          term: subj.term,
          professor: subj.professor,
          shortDescription: subj.shortDescription,
          fullDescription: subj.fullDescription,
          pedagogicalFocus: subj.pedagogicalFocus,
          accentTone: subj.accentTone,
          coverImage: subj.coverImage,
          order: subj.order,
          published: subj.published,
          createdAt: now,
          updatedAt: now,
        });
      });
      await batch.commit();
      setCloudSubjects((prev) => {
        const existingMap = new Map(prev.map((s) => [s.id, s]));
        missingCurriculumSubjects.forEach((subj) => existingMap.set(subj.id, subj));
        return Array.from(existingMap.values()).sort(
          (a, b) => a.order - b.order || a.name.localeCompare(b.name)
        );
      });
      notifyMutationCommitted();
      pushToast({
        title: `${missingCurriculumSubjects.length} materia(s) de la malla curricular cargadas`,
        description: 'Ya puedes editar cada espacio curricular y subir sus trabajos en vivo.',
        tone: 'success',
      });
    } catch (error) {
      handleMutationError(error, OperationType.WRITE, 'subjects');
    }
  }, [requireAdmin, missingCurriculumSubjects, pushToast, notifyMutationCommitted, handleMutationError]);

  const outdatedSubjectCovers = useMemo(() => {
    return cloudSubjects.filter((subj) => {
      if (isUploadedImage(subj.coverImage)) return false;
      const recommended = getRecommendedCoverForSubject(subj);
      return subj.coverImage !== recommended;
    });
  }, [cloudSubjects]);

  const outdatedSubjectCoversCount = usingSampleFallback ? 0 : outdatedSubjectCovers.length;

  const syncSubjectCoverImages = useCallback(async () => {
    requireAdmin();
    if (outdatedSubjectCovers.length === 0) {
      pushToast({
        title: 'Portadas al día',
        description: 'Todas las materias ya utilizan su fotografía realista asignada.',
        tone: 'neutral',
      });
      return;
    }

    const now = serverTimestamp();
    try {
      const batch = writeBatch(db);
      outdatedSubjectCovers.forEach((subj) => {
        batch.update(doc(db, 'subjects', subj.id), {
          coverImage: getRecommendedCoverForSubject(subj),
          updatedAt: now,
        });
      });
      await batch.commit();
      const updatedMap = new Map(
        outdatedSubjectCovers.map((subj) => [subj.id, getRecommendedCoverForSubject(subj)])
      );
      setCloudSubjects((prev) =>
        prev.map((s) =>
          updatedMap.has(s.id) ? { ...s, coverImage: updatedMap.get(s.id)! } : s
        )
      );
      notifyMutationCommitted();
      pushToast({
        title: `Portadas actualizadas (${outdatedSubjectCovers.length} materias)`,
        description: 'Cada materia ahora muestra su fotografía realista correspondiente.',
        tone: 'success',
      });
    } catch (error) {
      handleMutationError(error, OperationType.UPDATE, 'subjects');
    }
  }, [requireAdmin, outdatedSubjectCovers, pushToast, notifyMutationCommitted, handleMutationError]);

  const saveSiteConfig = useCallback(
    async (next: SiteConfig, silent = false) => {
      requireAdmin();
      const sanitized: SiteConfig = {
        brandName: clampStr(next.brandName || 'Portafolio Docente', FIELD_LIMITS.site.brandName),
        heroTagline: clampStr(next.heroTagline, FIELD_LIMITS.site.heroTagline),
        fullName: clampStr(next.fullName || 'Docente en Formación', FIELD_LIMITS.site.fullName),
        roleTitle: clampStr(next.roleTitle, FIELD_LIMITS.site.roleTitle),
        institution: clampStr(next.institution, FIELD_LIMITS.site.institution),
        courseName: clampStr(next.courseName, FIELD_LIMITS.site.courseName),
        academicTerm: clampStr(next.academicTerm, FIELD_LIMITS.site.academicTerm),
        publicEmail: clampStr(next.publicEmail, FIELD_LIMITS.site.publicEmail),
        whatsappNumber: clampStr(next.whatsappNumber, FIELD_LIMITS.site.whatsappNumber),
        whatsappMessage: clampStr(next.whatsappMessage, FIELD_LIMITS.site.whatsappMessage),
        location: clampStr(next.location, FIELD_LIMITS.site.location),
        supervisorName: clampStr(next.supervisorName, FIELD_LIMITS.site.supervisorName),
        bio: clampStr(next.bio, FIELD_LIMITS.site.bio),
        teachingPhilosophy: clampStr(next.teachingPhilosophy, FIELD_LIMITS.site.teachingPhilosophy),
        photoDataUrl: (next.photoDataUrl || DEFAULT_IMAGES.portrait).slice(
          0,
          FIELD_LIMITS.site.photoDataUrl
        ),
        footerNote: clampStr(next.footerNote, FIELD_LIMITS.site.footerNote),
        showPublicEmail: Boolean(next.showPublicEmail),
        showWhatsappButton: Boolean(next.showWhatsappButton),
        showReflections: Boolean(next.showReflections),
        showGallery: Boolean(next.showGallery),
        showMilestones: Boolean(next.showMilestones),
        workExperience: clampStr(next.workExperience, FIELD_LIMITS.site.workExperience),
        educationAndAwards: clampStr(next.educationAndAwards, FIELD_LIMITS.site.educationAndAwards),
        ventureName: clampStr(next.ventureName, FIELD_LIMITS.site.ventureName),
        ventureUrl: sanitizeExternalUrl(next.ventureUrl).slice(0, FIELD_LIMITS.site.ventureUrl),
        ventureDescription: clampStr(next.ventureDescription, FIELD_LIMITS.site.ventureDescription),
        interestsAndFocus: clampStr(next.interestsAndFocus, FIELD_LIMITS.site.interestsAndFocus),
        interestsTopics: clampStr(next.interestsTopics, FIELD_LIMITS.site.interestsTopics),
        trainingObjective: clampStr(next.trainingObjective, FIELD_LIMITS.site.trainingObjective),
        shareMessageTemplate: (next.shareMessageTemplate || '').slice(
          0,
          FIELD_LIMITS.site.shareMessageTemplate
        ),
      };

      const ref = doc(db, 'portfolio', 'site');
      try {
        if (hasCloudSite) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        }
        setHasCloudSite(true);
        setCloudSite(sanitized);
        notifyMutationCommitted();
        if (!silent) {
          pushToast({
            title: 'Página pública actualizada en vivo',
            tone: 'success',
          });
        }
      } catch (error) {
        handleMutationError(error, OperationType.WRITE, 'portfolio/site');
      }
    },
    [requireAdmin, hasCloudSite, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const saveShareMessageTemplate = useCallback(
    async (template: string) => {
      requireAdmin();
      const clamped = (template || '').slice(0, FIELD_LIMITS.site.shareMessageTemplate);
      if (hasCloudSite) {
        try {
          await updateDoc(doc(db, 'portfolio', 'site'), {
            shareMessageTemplate: clamped,
            updatedAt: serverTimestamp(),
          });
          setCloudSite((prev) =>
            prev ? { ...prev, shareMessageTemplate: clamped } : { ...SAMPLE_SITE_CONFIG, shareMessageTemplate: clamped }
          );
          notifyMutationCommitted();
          pushToast({
            title: 'Mensaje de compartir guardado',
            description: 'Se mantendrá fijo para todos los trabajos y solo cambiarán los links.',
            tone: 'success',
          });
        } catch (error) {
          handleMutationError(error, OperationType.UPDATE, 'portfolio/site');
        }
      } else {
        await saveSiteConfig({ ...site, shareMessageTemplate: clamped }, true);
        pushToast({
          title: 'Mensaje de compartir guardado',
          description: 'Se mantendrá fijo para todos los trabajos y solo cambiarán los links.',
          tone: 'success',
        });
      }
    },
    [requireAdmin, hasCloudSite, saveSiteConfig, site, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const hasPendingPdfProfileSync = useMemo(() => {
    if (!hasCloudSite || !cloudSite) return false;
    const isLegacyLocation =
      !cloudSite.location || cloudSite.location.trim().toLowerCase() === 'argentina';
    const isLegacyBio = !cloudSite.bio.toLowerCase().includes('mecatrónica');
    return isLegacyLocation || isLegacyBio;
  }, [hasCloudSite, cloudSite]);

  const applyPdfProfileToCloud = useCallback(async () => {
    requireAdmin();
    const merged: SiteConfig = {
      ...site,
      fullName: SAMPLE_SITE_CONFIG.fullName,
      roleTitle: SAMPLE_SITE_CONFIG.roleTitle,
      institution: SAMPLE_SITE_CONFIG.institution,
      location: SAMPLE_SITE_CONFIG.location,
      bio: SAMPLE_SITE_CONFIG.bio,
      teachingPhilosophy: SAMPLE_SITE_CONFIG.teachingPhilosophy,
      footerNote: SAMPLE_SITE_CONFIG.footerNote,
      workExperience: SAMPLE_SITE_CONFIG.workExperience,
      educationAndAwards: SAMPLE_SITE_CONFIG.educationAndAwards,
      ventureName: SAMPLE_SITE_CONFIG.ventureName,
      ventureUrl: SAMPLE_SITE_CONFIG.ventureUrl,
      ventureDescription: SAMPLE_SITE_CONFIG.ventureDescription,
      interestsAndFocus: SAMPLE_SITE_CONFIG.interestsAndFocus,
      interestsTopics: SAMPLE_SITE_CONFIG.interestsTopics,
      trainingObjective: SAMPLE_SITE_CONFIG.trainingObjective,
      // Explicitly preserve current photoDataUrl and visibility preferences
      photoDataUrl: site.photoDataUrl || DEFAULT_IMAGES.portrait,
    };
    await saveSiteConfig(merged, true);
    pushToast({
      title: 'Perfil actualizado con los datos de tu PDF',
      description: 'Se mantuvieron intactas tu fotografía actual y las preferencias del sitio.',
      tone: 'success',
    });
  }, [requireAdmin, site, saveSiteConfig, pushToast]);

  const saveSubject = useCallback(
    async (data: Omit<Subject, 'id'>, existingId?: string): Promise<string> => {
      requireAdmin();
      const id = existingId || generateSafeId('mat');
      const sanitized: Omit<Subject, 'id'> = {
        code: clampStr(
          data.code || `MAT-${String(cloudSubjects.length + 1).padStart(2, '0')}`,
          FIELD_LIMITS.subject.code
        ),
        name: clampStr(data.name, FIELD_LIMITS.subject.name),
        term: clampStr(data.term, FIELD_LIMITS.subject.term),
        professor: clampStr(data.professor, FIELD_LIMITS.subject.professor),
        shortDescription: clampStr(data.shortDescription, FIELD_LIMITS.subject.shortDescription),
        fullDescription: clampStr(data.fullDescription, FIELD_LIMITS.subject.fullDescription),
        pedagogicalFocus: clampStr(data.pedagogicalFocus, FIELD_LIMITS.subject.pedagogicalFocus),
        accentTone: data.accentTone || 'vibrant',
        coverImage: (data.coverImage || '').slice(0, FIELD_LIMITS.subject.coverImage),
        order: Math.max(0, Math.min(999, Number(data.order || 0))),
        published: Boolean(data.published),
      };

      const ref = doc(db, 'subjects', id);
      try {
        if (existingId) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const savedSubject: Subject = { id, ...sanitized };
        setCloudSubjects((prev) =>
          [...prev.filter((s) => s.id !== id), savedSubject].sort(
            (a, b) => a.order - b.order || a.name.localeCompare(b.name)
          )
        );
        notifyMutationCommitted();
        pushToast({
          title: existingId ? 'Materia actualizada en vivo' : 'Nueva materia creada',
          tone: 'success',
        });
        return id;
      } catch (error) {
        return handleMutationError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `subjects/${id}`
        );
      }
    },
    [requireAdmin, cloudSubjects.length, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const toggleSubjectPublished = useCallback(
    async (subject: Subject) => {
      requireAdmin();
      const nextPub = !subject.published;
      try {
        await updateDoc(doc(db, 'subjects', subject.id), {
          published: nextPub,
          updatedAt: serverTimestamp(),
        });
        setCloudSubjects((prev) =>
          prev.map((s) => (s.id === subject.id ? { ...s, published: nextPub } : s))
        );
        notifyMutationCommitted();
        pushToast({
          title: nextPub ? 'Materia visible al público' : 'Materia ocultada (borrador)',
          tone: 'neutral',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `subjects/${subject.id}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const deleteSubject = useCallback(
    async (subjectId: string) => {
      requireAdmin();
      try {
        // Clean up optional roadmap document, its chunks, and synced calendar events
        const existingRoadmap = cloudSubjectRoadmaps.find((r) => r.subjectId === subjectId);
        if (existingRoadmap) {
          const chunksSnap = await getDocs(
            collection(db, 'subjectRoadmaps', subjectId, 'chunks')
          );
          if (!chunksSnap.empty) {
            const chunkBatch = writeBatch(db);
            chunksSnap.docs.forEach((c) => chunkBatch.delete(c.ref));
            await chunkBatch.commit();
          }
          await deleteDoc(doc(db, 'subjectRoadmaps', subjectId));
        }

        const syncedRoadmapEvents = cloudMilestones.filter(
          (m) => m.source === 'subject_roadmap' && m.sourceDocId === subjectId
        );
        if (syncedRoadmapEvents.length > 0) {
          const evBatch = writeBatch(db);
          syncedRoadmapEvents.forEach((ev) => evBatch.delete(doc(db, 'milestones', ev.id)));
          await evBatch.commit();
        }

        await deleteDoc(doc(db, 'subjects', subjectId));
        setCloudSubjects((prev) => prev.filter((s) => s.id !== subjectId));
        setCloudSubjectRoadmaps((prev) => prev.filter((r) => r.subjectId !== subjectId));
        if (syncedRoadmapEvents.length > 0) {
          const syncedIds = new Set(syncedRoadmapEvents.map((e) => e.id));
          setCloudMilestones((prev) => prev.filter((m) => !syncedIds.has(m.id)));
        }
        notifyMutationCommitted();
        pushToast({ title: 'Materia eliminada', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `subjects/${subjectId}`);
      }
    },
    [requireAdmin, cloudSubjectRoadmaps, cloudMilestones, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const uploadAttachment = useCallback(
    async (projectId: string, file: File, published: boolean): Promise<ProjectAttachment> => {
      requireAdmin();
      const check = validateAttachmentFile(file);
      if (!check.valid || !check.kind) {
        throw new Error(check.error || 'Archivo no válido.');
      }

      const base64 = await fileToBase64(file);
      const chunks = splitBase64IntoChunks(base64);
      if (chunks.length > FIELD_LIMITS.attachment.maxChunks) {
        throw new Error('El documento supera el máximo permitido.');
      }

      const attachmentId = generateSafeId('att');
      const mimeType =
        file.type ||
        (check.kind === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

      const record: ProjectAttachment = {
        id: attachmentId,
        projectId,
        fileName: clampStr(file.name, FIELD_LIMITS.attachment.fileName),
        fileKind: check.kind,
        mimeType: clampStr(mimeType, FIELD_LIMITS.attachment.mimeType),
        sizeBytes: file.size,
        chunkCount: chunks.length,
        published,
      };

      try {
        await setDoc(doc(db, 'attachments', attachmentId), {
          projectId,
          fileName: record.fileName,
          fileKind: record.fileKind,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          chunkCount: record.chunkCount,
          published,
          createdAt: serverTimestamp(),
        });

        for (let idx = 0; idx < chunks.length; idx++) {
          const chunkId = `chunk_${String(idx).padStart(2, '0')}`;
          await setDoc(doc(db, 'attachments', attachmentId, 'chunks', chunkId), {
            index: idx,
            data: chunks[idx],
            published,
            createdAt: serverTimestamp(),
          });
        }
        const attCacheKey = `att:${attachmentId}:${record.sizeBytes}:${record.chunkCount}`;
        await setCachedDocumentBlob(attCacheKey, file, record.mimeType);
        setCloudAttachments((prev) => [...prev.filter((a) => a.id !== attachmentId), record]);
        notifyMutationCommitted();
        return record;
      } catch (error) {
        return handleMutationError(error, OperationType.CREATE, `attachments/${attachmentId}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const syncProjectAttachmentsVisibility = useCallback(
    async (projectId: string, published: boolean) => {
      const related = cloudAttachments.filter((a) => a.projectId === projectId);
      for (const att of related) {
        await updateDoc(doc(db, 'attachments', att.id), { published });
        const chunksSnap = await getDocs(collection(db, 'attachments', att.id, 'chunks'));
        const batch = writeBatch(db);
        chunksSnap.docs.forEach((c) => batch.update(c.ref, { published }));
        await batch.commit();
      }
      if (related.length > 0) {
        setCloudAttachments((prev) =>
          prev.map((a) => (a.projectId === projectId ? { ...a, published } : a))
        );
      }
    },
    [cloudAttachments]
  );

  const saveProject = useCallback(
    async (
      data: Omit<PedagogicalProject, 'id'>,
      existingId?: string,
      newFiles?: File[]
    ): Promise<string> => {
      requireAdmin();
      const projectId = existingId || generateSafeId('tp');
      const existingProj = existingId
        ? cloudProjects.find((p) => p.id === existingId)
        : undefined;
      const sanitizedSubjectId = sanitizeOptionalId(data.subjectId);
      const sameSubjectProjects = cloudProjects.filter(
        (p) => p.subjectId === sanitizedSubjectId && p.id !== projectId
      );
      const maxExistingOrder = sameSubjectProjects.reduce((maxVal, item, idx) => {
        const val =
          typeof item.order === 'number' && Number.isFinite(item.order)
            ? item.order
            : idx + 1;
        return Math.max(maxVal, val);
      }, 0);
      const resolvedOrder =
        typeof data.order === 'number' && Number.isFinite(data.order)
          ? Math.max(0, Math.min(9999, Math.round(data.order)))
          : existingProj &&
            existingProj.subjectId === sanitizedSubjectId &&
            typeof existingProj.order === 'number' &&
            Number.isFinite(existingProj.order)
          ? existingProj.order
          : maxExistingOrder + 1;

      const sanitized: Omit<PedagogicalProject, 'id'> = {
        subjectId: sanitizedSubjectId,
        code: clampStr(
          data.code || `TP-${String(cloudProjects.length + 1).padStart(2, '0')}`,
          FIELD_LIMITS.project.code
        ),
        title: clampStr(data.title, FIELD_LIMITS.project.title),
        category: normalizePortfolioCategory(data.category),
        tags: sanitizeTags(data.tags, FIELD_LIMITS.project.maxTags, FIELD_LIMITS.project.maxTagLength),
        date: FIELD_LIMITS.datePattern.test(data.date) ? data.date : todayIso(),
        summary: clampStr(data.summary, FIELD_LIMITS.project.summary),
        processDescription: clampStr(data.processDescription, FIELD_LIMITS.project.processDescription),
        learningObtained: clampStr(data.learningObtained, FIELD_LIMITS.project.learningObtained),
        competencies: clampStr(data.competencies, FIELD_LIMITS.project.competencies),
        reviewState: 'validado',
        coverImage: (data.coverImage || '').slice(0, FIELD_LIMITS.project.coverImage),
        learningImage: (data.learningImage || '').slice(0, FIELD_LIMITS.project.learningImage),
        videoUrl: sanitizeStoredVideoUrl(data.videoUrl, FIELD_LIMITS.project.videoUrl),
        order: resolvedOrder,
        published: Boolean(data.published),
      };

      const ref = doc(db, 'projects', projectId);
      try {
        if (existingId) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
          await syncProjectAttachmentsVisibility(projectId, sanitized.published);
        } else {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (newFiles && newFiles.length > 0) {
          for (const file of newFiles) {
            await uploadAttachment(projectId, file, sanitized.published);
          }
        }

        const savedProject: PedagogicalProject = { id: projectId, ...sanitized };
        setCloudProjects((prev) =>
          [...prev.filter((p) => p.id !== projectId), savedProject].sort(compareProjectsByOrder)
        );
        notifyMutationCommitted();

        pushToast({
          title: existingId ? 'Trabajo actualizado en vivo' : 'Nuevo trabajo publicado',
          description:
            newFiles && newFiles.length > 0
              ? `${newFiles.length} documento(s) adjunto(s) subido(s) a la nube.`
              : undefined,
          tone: 'success',
        });
        return projectId;
      } catch (error) {
        return handleMutationError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `projects/${projectId}`
        );
      }
    },
    [
      requireAdmin,
      cloudProjects,
      syncProjectAttachmentsVisibility,
      uploadAttachment,
      pushToast,
      notifyMutationCommitted,
      handleMutationError,
    ]
  );

  const reorderProjects = useCallback(
    async (orderedProjectIds: string[]) => {
      requireAdmin();
      const uniqueIds = Array.from(new Set(orderedProjectIds.filter((id) => FIELD_LIMITS.idPattern.test(id))));
      if (uniqueIds.length === 0) return;

      const byId = new Map(cloudProjects.map((p) => [p.id, p]));
      const updates: Array<{ id: string; nextOrder: number }> = [];
      uniqueIds.forEach((id, index) => {
        const nextOrder = index + 1;
        const current = byId.get(id);
        if (current && current.order !== nextOrder) {
          updates.push({ id, nextOrder });
        }
      });

      if (updates.length === 0) return;

      try {
        const batch = writeBatch(db);
        const now = serverTimestamp();
        for (const item of updates) {
          batch.update(doc(db, 'projects', item.id), {
            order: item.nextOrder,
            updatedAt: now,
          });
        }
        await batch.commit();
        const orderMap = new Map(updates.map((u) => [u.id, u.nextOrder]));
        setCloudProjects((prev) =>
          prev
            .map((p) => (orderMap.has(p.id) ? { ...p, order: orderMap.get(p.id)! } : p))
            .sort(compareProjectsByOrder)
        );
        notifyMutationCommitted();
        pushToast({
          title: 'Orden de trabajos actualizado',
          description: 'El nuevo orden ya se refleja en la materia pública.',
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, 'projects');
      }
    },
    [requireAdmin, cloudProjects, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const updateProjectCoverImage = useCallback(
    async (projectId: string, coverImage: string, silent = false) => {
      requireAdmin();
      const safeCover = (coverImage || '').slice(0, FIELD_LIMITS.project.coverImage);
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          coverImage: safeCover,
          updatedAt: serverTimestamp(),
        });
        setCloudProjects((prev) =>
          prev.map((p) => (p.id === projectId ? { ...p, coverImage: safeCover } : p))
        );
        notifyMutationCommitted();
        if (!silent) {
          pushToast({
            title: 'Portada realista actualizada en vivo',
            tone: 'success',
          });
        }
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `projects/${projectId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const updateProjectReflection = useCallback(
    async (
      projectId: string,
      input: { learningObtained: string; learningImage: string },
      silent = false
    ) => {
      requireAdmin();
      const safeText = clampStr(input.learningObtained, FIELD_LIMITS.project.learningObtained);
      const safeImage = (input.learningImage || '').slice(0, FIELD_LIMITS.project.learningImage);
      try {
        await updateDoc(doc(db, 'projects', projectId), {
          learningObtained: safeText,
          learningImage: safeImage,
          updatedAt: serverTimestamp(),
        });
        setCloudProjects((prev) =>
          prev.map((p) =>
            p.id === projectId
              ? { ...p, learningObtained: safeText, learningImage: safeImage }
              : p
          )
        );
        notifyMutationCommitted();
        if (!silent) {
          pushToast({
            title:
              safeText || safeImage
                ? 'Reflexión del trabajo actualizada en vivo'
                : 'Reflexión quitada del trabajo',
            tone: safeText || safeImage ? 'success' : 'neutral',
          });
        }
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `projects/${projectId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const toggleProjectPublished = useCallback(
    async (project: PedagogicalProject) => {
      requireAdmin();
      const next = !project.published;
      try {
        await updateDoc(doc(db, 'projects', project.id), {
          published: next,
          updatedAt: serverTimestamp(),
        });
        await syncProjectAttachmentsVisibility(project.id, next);
        setCloudProjects((prev) =>
          prev.map((p) => (p.id === project.id ? { ...p, published: next } : p))
        );
        notifyMutationCommitted();
        pushToast({
          title: next ? 'Trabajo visible en el portafolio público' : 'Trabajo guardado como borrador',
          tone: 'neutral',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `projects/${project.id}`);
      }
    },
    [requireAdmin, syncProjectAttachmentsVisibility, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const deleteAttachment = useCallback(
    async (attachmentId: string) => {
      requireAdmin();
      try {
        const chunksSnap = await getDocs(collection(db, 'attachments', attachmentId, 'chunks'));
        const batch = writeBatch(db);
        chunksSnap.docs.forEach((c) => batch.delete(c.ref));
        batch.delete(doc(db, 'attachments', attachmentId));
        await batch.commit();
        setCloudAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
        notifyMutationCommitted();
        pushToast({ title: 'Documento adjunto eliminado', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `attachments/${attachmentId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      requireAdmin();
      try {
        const related = cloudAttachments.filter((a) => a.projectId === projectId);
        for (const att of related) {
          await deleteAttachment(att.id);
        }
        await deleteDoc(doc(db, 'projects', projectId));
        setCloudProjects((prev) => prev.filter((p) => p.id !== projectId));
        setCloudAttachments((prev) => prev.filter((a) => a.projectId !== projectId));
        notifyMutationCommitted();
        pushToast({ title: 'Trabajo eliminado', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `projects/${projectId}`);
      }
    },
    [requireAdmin, cloudAttachments, deleteAttachment, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const reconstructAttachmentBlob = useCallback(
    async (attachment: ProjectAttachment): Promise<Blob> => {
      if (usingSampleFallback) {
        throw new Error('El documento aún no está almacenado en la nube.');
      }

      const cacheKey = `att:${attachment.id}:${attachment.sizeBytes}:${attachment.chunkCount}`;
      const cached = await getCachedDocumentBlob(cacheKey);
      if (cached) {
        return cached;
      }

      const chunksQuery = isAdmin
        ? query(
            collection(db, 'attachments', attachment.id, 'chunks'),
            limit(FIELD_LIMITS.attachment.maxChunks)
          )
        : query(
            collection(db, 'attachments', attachment.id, 'chunks'),
            where('published', '==', true),
            limit(FIELD_LIMITS.attachment.maxChunks)
          );

      // Try Firestore persistent IndexedDB cache first (0 server read units)
      try {
        const cachedSnap = await getDocsFromCache(chunksQuery);
        if (!cachedSnap.empty && cachedSnap.size >= Math.max(1, attachment.chunkCount)) {
          const orderedCached = cachedSnap.docs
            .map((d) => ({
              index: Number(d.data().index ?? 0),
              data: String(d.data().data ?? ''),
            }))
            .sort((a, b) => a.index - b.index);
          const fullBase64 = orderedCached.map((c) => c.data).join('');
          if (fullBase64) {
            const blob = base64ToBlob(fullBase64, attachment.mimeType);
            await setCachedDocumentBlob(cacheKey, blob, attachment.mimeType);
            return blob;
          }
        }
      } catch {
        // Cache miss — continue to server fetch
      }

      try {
        const snap = await getDocs(chunksQuery);
        const ordered = snap.docs
          .map((d) => ({
            index: Number(d.data().index ?? 0),
            data: String(d.data().data ?? ''),
          }))
          .sort((a, b) => a.index - b.index);
        const fullBase64 = ordered.map((c) => c.data).join('');
        if (!fullBase64) {
          throw new Error('No se encontraron fragmentos del documento en la nube.');
        }
        const blob = base64ToBlob(fullBase64, attachment.mimeType);
        await setCachedDocumentBlob(cacheKey, blob, attachment.mimeType);
        return blob;
      } catch (error) {
        if (isQuotaExceededError(error)) {
          setQuotaExceeded(true);
          throw new Error(
            'Se alcanzó temporalmente la cuota diaria de lectura de la base de datos. Los archivos en la nube volverán a cargarse al restablecerse la cuota diaria.'
          );
        }
        handleFirestoreError(error, OperationType.LIST, `attachments/${attachment.id}/chunks`);
      }
    },
    [usingSampleFallback, isAdmin]
  );

  const downloadAttachment = useCallback(
    async (attachment: ProjectAttachment) => {
      try {
        const blob = await reconstructAttachmentBlob(attachment);
        triggerBlobDownload(blob, attachment.fileName);
        pushToast({ title: 'Descarga iniciada', description: attachment.fileName, tone: 'success' });
      } catch (error) {
        pushToast({
          title: 'No se pudo descargar el documento',
          description: error instanceof Error ? error.message : 'Intenta nuevamente.',
          tone: 'error',
        });
      }
    },
    [reconstructAttachmentBlob, pushToast]
  );

  const getAttachmentBlob = useCallback(
    async (attachment: ProjectAttachment): Promise<Blob> => {
      return reconstructAttachmentBlob(attachment);
    },
    [reconstructAttachmentBlob]
  );

  const getAttachmentPreviewUrl = useCallback(
    async (attachment: ProjectAttachment): Promise<string> => {
      const blob = await reconstructAttachmentBlob(attachment);
      return URL.createObjectURL(blob);
    },
    [reconstructAttachmentBlob]
  );

  const getProjectRatingSummary = useCallback(
    (projectId: string): ProjectRatingSummary => {
      const list = cloudRatings.filter((r) => r.projectId === projectId && r.stars >= 1 && r.stars <= 5);
      const count = list.length;
      const sum = list.reduce((acc, item) => acc + item.stars, 0);
      const average = count > 0 ? Math.round((sum / count) * 10) / 10 : 0;
      const mine = list.find((r) => r.voterId === voterId);
      return {
        average,
        count,
        userStars: mine ? mine.stars : null,
      };
    },
    [cloudRatings, voterId]
  );

  const rateProject = useCallback(
    async (projectId: string, starsInput: number) => {
      const target = projects.find((p) => p.id === projectId);
      if (!target || !target.published) {
        pushToast({
          title: 'Trabajo no publicado',
          description: 'Solo los trabajos publicados pueden recibir calificaciones.',
          tone: 'warning',
        });
        return;
      }

      const stars = Math.round(Math.min(5, Math.max(1, starsInput)));
      const ratingId = `${projectId}__${voterId}`;
      const existing = cloudRatings.find((r) => r.id === ratingId);
      const ref = doc(db, 'ratings', ratingId);

      try {
        if (existing) {
          await updateDoc(ref, {
            stars,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            projectId,
            voterId,
            stars,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const nowMs = Date.now();
        const savedRating: ProjectRating = {
          id: ratingId,
          projectId,
          voterId,
          stars,
          createdAtMs: existing?.createdAtMs ?? nowMs,
          updatedAtMs: nowMs,
        };
        setCloudRatings((prev) => [...prev.filter((r) => r.id !== ratingId), savedRating]);
        notifyMutationCommitted();
        pushToast({
          title: `Calificación guardada: ${stars} ${stars === 1 ? 'estrella' : 'estrellas'}`,
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(
          error,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `ratings/${ratingId}`
        );
      }
    },
    [projects, voterId, cloudRatings, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const getSubjectRatingSummary = useCallback(
    (subjectId: string): ProjectRatingSummary => {
      return getProjectRatingSummary(subjectId);
    },
    [getProjectRatingSummary]
  );

  const rateSubject = useCallback(
    async (subjectId: string, starsInput: number) => {
      const target = subjects.find((s) => s.id === subjectId);
      if (!target || !target.published) {
        pushToast({
          title: 'Materia no publicada',
          description: 'Solo las materias publicadas pueden recibir calificaciones.',
          tone: 'warning',
        });
        return;
      }

      const stars = Math.round(Math.min(5, Math.max(1, starsInput)));
      const ratingId = `${subjectId}__${voterId}`;
      const existing = cloudRatings.find((r) => r.id === ratingId);
      const ref = doc(db, 'ratings', ratingId);

      try {
        if (existing) {
          await updateDoc(ref, {
            stars,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            projectId: subjectId,
            voterId,
            stars,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const savedRating: ProjectRating = { id: ratingId, projectId: subjectId, voterId, stars };
        setCloudRatings((prev) => [...prev.filter((r) => r.id !== ratingId), savedRating]);
        notifyMutationCommitted();
        pushToast({
          title: `Materia calificada: ${stars} ${stars === 1 ? 'estrella' : 'estrellas'}`,
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(
          error,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `ratings/${ratingId}`
        );
      }
    },
    [subjects, voterId, cloudRatings, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const deleteRating = useCallback(
    async (ratingId: string) => {
      requireAdmin();
      try {
        await deleteDoc(doc(db, 'ratings', ratingId));
        setCloudRatings((prev) => prev.filter((r) => r.id !== ratingId));
        notifyMutationCommitted();
        pushToast({ title: 'Calificación eliminada', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `ratings/${ratingId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const getProjectComments = useCallback(
    (projectId: string): ProjectComment[] => {
      return cloudComments.filter((c) => c.projectId === projectId && c.published);
    },
    [cloudComments]
  );

  const addProjectComment = useCallback(
    async (input: {
      projectId: string;
      firstName: string;
      lastName: string;
      authorRole?: string;
      content: string;
    }) => {
      const target = projects.find((p) => p.id === input.projectId);
      if (!target || !target.published) {
        throw new Error('Solo los trabajos publicados pueden recibir comentarios.');
      }
      if (usingSampleFallback) {
        throw new Error('Los comentarios se habilitarán cuando el portafolio esté publicado en línea.');
      }

      const firstName = clampStr(input.firstName, FIELD_LIMITS.comment.firstNameMax);
      const lastName = clampStr(input.lastName, FIELD_LIMITS.comment.lastNameMax);
      const authorRole = clampStr(input.authorRole || '', FIELD_LIMITS.comment.authorRoleMax);
      const content = clampStr(input.content, FIELD_LIMITS.comment.contentMax);

      if (firstName.length < FIELD_LIMITS.comment.firstNameMin) {
        throw new Error('Ingresa tu nombre (al menos 2 caracteres).');
      }
      if (!authorRole) {
        throw new Error('Elegí tu rol para publicar el comentario.');
      }
      if (lastName.length < FIELD_LIMITS.comment.lastNameMin) {
        throw new Error('Ingresa tu apellido (al menos 2 caracteres).');
      }
      if (content.length < FIELD_LIMITS.comment.contentMin) {
        throw new Error('Escribe un comentario de al menos 3 caracteres.');
      }

      const commentId = generateSafeId('cmt');
      try {
        await setDoc(doc(db, 'comments', commentId), {
          projectId: input.projectId,
          firstName,
          lastName,
          authorRole,
          content,
          published: true,
          createdAt: serverTimestamp(),
        });
        const savedComment: ProjectComment = {
          id: commentId,
          projectId: input.projectId,
          firstName,
          lastName,
          authorRole,
          content,
          published: true,
          createdAtMs: Date.now(),
        };
        setCloudComments((prev) => [savedComment, ...prev.filter((c) => c.id !== commentId)]);
        notifyMutationCommitted();
        pushToast({
          title: 'Comentario publicado',
          description: `Gracias, ${firstName} ${lastName}.`,
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(error, OperationType.CREATE, `comments/${commentId}`);
      }
    },
    [projects, usingSampleFallback, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const deleteProjectComment = useCallback(
    async (commentId: string) => {
      requireAdmin();
      try {
        await deleteDoc(doc(db, 'comments', commentId));
        setCloudComments((prev) => prev.filter((c) => c.id !== commentId));
        notifyMutationCommitted();
        pushToast({ title: 'Comentario eliminado', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `comments/${commentId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const saveReflection = useCallback(
    async (data: Omit<PedagogicalReflection, 'id'>, existingId?: string) => {
      requireAdmin();
      const id = existingId || generateSafeId('ref');
      const sanitized: Omit<PedagogicalReflection, 'id'> = {
        subjectId: sanitizeOptionalId(data.subjectId),
        projectId: sanitizeOptionalId(data.projectId),
        title: clampStr(data.title, FIELD_LIMITS.reflection.title),
        content: clampStr(data.content, FIELD_LIMITS.reflection.content),
        imageDataUrl: (data.imageDataUrl || '').slice(0, FIELD_LIMITS.reflection.imageDataUrl),
        category: normalizePortfolioCategory(data.category),
        tags: sanitizeTags(data.tags, FIELD_LIMITS.reflection.maxTags, FIELD_LIMITS.reflection.maxTagLength),
        pinned: Boolean(data.pinned),
        published: Boolean(data.published),
        date: FIELD_LIMITS.datePattern.test(data.date) ? data.date : todayIso(),
      };
      const ref = doc(db, 'reflections', id);
      try {
        if (existingId) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const savedReflection: PedagogicalReflection = { id, ...sanitized };
        setCloudReflections((prev) =>
          [...prev.filter((r) => r.id !== id), savedReflection].sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.date.localeCompare(a.date);
          })
        );
        notifyMutationCommitted();
        pushToast({
          title: existingId ? 'Reflexión actualizada' : 'Reflexión guardada',
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `reflections/${id}`
        );
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const togglePinReflection = useCallback(
    async (reflection: PedagogicalReflection) => {
      requireAdmin();
      const nextPinned = !reflection.pinned;
      try {
        await updateDoc(doc(db, 'reflections', reflection.id), {
          pinned: nextPinned,
          updatedAt: serverTimestamp(),
        });
        setCloudReflections((prev) =>
          prev
            .map((r) => (r.id === reflection.id ? { ...r, pinned: nextPinned } : r))
            .sort((a, b) => {
              if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
              return b.date.localeCompare(a.date);
            })
        );
        notifyMutationCommitted();
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `reflections/${reflection.id}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const toggleReflectionPublished = useCallback(
    async (reflection: PedagogicalReflection) => {
      requireAdmin();
      const nextPub = !reflection.published;
      try {
        await updateDoc(doc(db, 'reflections', reflection.id), {
          published: nextPub,
          updatedAt: serverTimestamp(),
        });
        setCloudReflections((prev) =>
          prev.map((r) => (r.id === reflection.id ? { ...r, published: nextPub } : r))
        );
        notifyMutationCommitted();
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `reflections/${reflection.id}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const deleteReflection = useCallback(
    async (reflectionId: string) => {
      requireAdmin();
      try {
        await deleteDoc(doc(db, 'reflections', reflectionId));
        setCloudReflections((prev) => prev.filter((r) => r.id !== reflectionId));
        notifyMutationCommitted();
        pushToast({ title: 'Reflexión eliminada', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `reflections/${reflectionId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const saveGalleryImage = useCallback(
    async (data: Omit<GalleryImage, 'id'>, existingId?: string, silent = false) => {
      requireAdmin();
      const id = existingId || generateSafeId('gal');
      const sanitized: Omit<GalleryImage, 'id'> = {
        subjectId: sanitizeOptionalId(data.subjectId),
        projectId: sanitizeOptionalId(data.projectId),
        title: clampStr(data.title, FIELD_LIMITS.gallery.title),
        caption: clampStr(data.caption, FIELD_LIMITS.gallery.caption),
        imageDataUrl: data.imageDataUrl.slice(0, FIELD_LIMITS.gallery.imageDataUrl),
        date: FIELD_LIMITS.datePattern.test(data.date) ? data.date : todayIso(),
        published: Boolean(data.published),
      };
      const ref = doc(db, 'gallery', id);
      try {
        if (existingId) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const savedImg: GalleryImage = { id, ...sanitized };
        setCloudGallery((prev) =>
          [...prev.filter((g) => g.id !== id), savedImg].sort((a, b) =>
            b.date.localeCompare(a.date)
          )
        );
        notifyMutationCommitted();
        if (!silent) {
          pushToast({
            title: existingId ? 'Imagen actualizada' : 'Imagen publicada en galería',
            tone: 'success',
          });
        }
      } catch (error) {
        handleMutationError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `gallery/${id}`
        );
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const toggleGalleryPublished = useCallback(
    async (item: GalleryImage) => {
      requireAdmin();
      const nextPub = !item.published;
      try {
        await updateDoc(doc(db, 'gallery', item.id), {
          published: nextPub,
          updatedAt: serverTimestamp(),
        });
        setCloudGallery((prev) =>
          prev.map((g) => (g.id === item.id ? { ...g, published: nextPub } : g))
        );
        notifyMutationCommitted();
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `gallery/${item.id}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const deleteGalleryImage = useCallback(
    async (imageId: string) => {
      requireAdmin();
      try {
        await deleteDoc(doc(db, 'gallery', imageId));
        setCloudGallery((prev) => prev.filter((g) => g.id !== imageId));
        notifyMutationCommitted();
        pushToast({ title: 'Imagen eliminada de la galería', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `gallery/${imageId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const saveMilestone = useCallback(
    async (
      data: Omit<AcademicMilestone, 'id'>,
      existingId?: string,
      silent = false
    ) => {
      requireAdmin();
      const id = existingId || generateSafeId('ms');
      const rawEnd = data.endDate && FIELD_LIMITS.datePattern.test(data.endDate) ? data.endDate : '';
      const validDueDate = FIELD_LIMITS.datePattern.test(data.dueDate) ? data.dueDate : todayIso();
      const sanitized: Omit<AcademicMilestone, 'id'> = {
        subjectId: sanitizeOptionalId(data.subjectId),
        projectId: sanitizeOptionalId(data.projectId),
        title: clampStr(data.title, FIELD_LIMITS.milestone.title),
        dueDate: validDueDate,
        dueTime: FIELD_LIMITS.timePattern.test(data.dueTime) ? data.dueTime : '',
        endDate: rawEnd && rawEnd >= validDueDate ? rawEnd : '',
        category: normalizePortfolioCategory(data.category),
        notes: clampStr(data.notes, FIELD_LIMITS.milestone.notes),
        priority: data.priority,
        source: data.source || 'manual',
        sourceDocId: sanitizeOptionalId(data.sourceDocId || ''),
        eventType: data.eventType || 'hito',
        completed: Boolean(data.completed),
        notificationRead: Boolean(data.notificationRead),
        alertDismissed: Boolean(data.alertDismissed),
        published: Boolean(data.published),
      };
      const ref = doc(db, 'milestones', id);
      try {
        if (existingId) {
          await updateDoc(ref, { ...sanitized, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const savedMs: AcademicMilestone = { id, ...sanitized };
        setCloudMilestones((prev) => [...prev.filter((m) => m.id !== id), savedMs]);
        notifyMutationCommitted();
        if (!silent) {
          pushToast({
            title: existingId ? 'Evento actualizado' : 'Evento agregado al calendario',
            tone: 'success',
          });
        }
      } catch (error) {
        handleMutationError(
          error,
          existingId ? OperationType.UPDATE : OperationType.CREATE,
          `milestones/${id}`
        );
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const getSubjectRoadmap = useCallback(
    (subjectId: string): SubjectRoadmap | null => {
      return cloudSubjectRoadmaps.find((r) => r.subjectId === subjectId) || null;
    },
    [cloudSubjectRoadmaps]
  );

  const replaceChunksInSubcollection = useCallback(
    async (
      parentCollection: 'subjectRoadmaps' | 'scheduleDocuments',
      parentId: string,
      chunks: string[],
      published: boolean
    ) => {
      const existingChunks = await getDocs(
        collection(db, parentCollection, parentId, 'chunks')
      );
      if (!existingChunks.empty) {
        const delBatch = writeBatch(db);
        existingChunks.docs.forEach((c) => delBatch.delete(c.ref));
        await delBatch.commit();
      }
      for (let idx = 0; idx < chunks.length; idx++) {
        const chunkId = `chunk_${String(idx).padStart(2, '0')}`;
        await setDoc(doc(db, parentCollection, parentId, 'chunks', chunkId), {
          index: idx,
          data: chunks[idx],
          published,
          createdAt: serverTimestamp(),
        });
      }
    },
    []
  );

  const syncChunksVisibility = useCallback(
    async (
      parentCollection: 'subjectRoadmaps' | 'scheduleDocuments',
      parentId: string,
      published: boolean
    ) => {
      const chunksSnap = await getDocs(collection(db, parentCollection, parentId, 'chunks'));
      if (chunksSnap.empty) return;
      const batch = writeBatch(db);
      chunksSnap.docs.forEach((c) => batch.update(c.ref, { published }));
      await batch.commit();
    },
    []
  );

  const buildValidatedMilestonePayload = useCallback(
    (params: {
      ev: ParsedCalendarEvent;
      source: 'general_schedule' | 'subject_roadmap';
      sourceDocId: string;
      fixedSubjectId?: string;
      published: boolean;
      now: ReturnType<typeof serverTimestamp>;
    }) => {
      const { ev, source, sourceDocId, fixedSubjectId, published, now } = params;
      const dueDate = FIELD_LIMITS.datePattern.test(ev.dueDate) ? ev.dueDate : todayIso();
      const endDate =
        ev.endDate && FIELD_LIMITS.datePattern.test(ev.endDate) && ev.endDate >= dueDate
          ? ev.endDate
          : '';
      const validEventType: MilestoneEventType =
        ev.eventType === 'clase' ||
        ev.eventType === 'entrega' ||
        ev.eventType === 'evaluacion' ||
        ev.eventType === 'encuentro' ||
        ev.eventType === 'feriado' ||
        ev.eventType === 'hito'
          ? ev.eventType
          : 'hito';
      const validPriority =
        ev.priority === 'alta' || ev.priority === 'media' || ev.priority === 'baja'
          ? ev.priority
          : 'media';
      const category = normalizePortfolioCategory(
        validEventType === 'entrega'
          ? 'Trabajos prácticos'
          : validEventType === 'evaluacion'
          ? 'Evaluación'
          : 'Otros'
      );
      const resolvedSubj = fixedSubjectId ?? resolveSubjectIdForEvent(ev, subjects);

      return {
        subjectId: sanitizeOptionalId(resolvedSubj),
        projectId: '',
        title: clampStr(ev.title, FIELD_LIMITS.milestone.title) || 'Evento académico',
        dueDate,
        dueTime: FIELD_LIMITS.timePattern.test(ev.dueTime || '') ? ev.dueTime : '',
        endDate,
        category,
        notes: clampStr(ev.notes, FIELD_LIMITS.milestone.notes),
        priority: validPriority,
        source,
        sourceDocId: sanitizeOptionalId(sourceDocId),
        eventType: validEventType,
        completed: false,
        notificationRead: false,
        published,
        createdAt: now,
        updatedAt: now,
      };
    },
    [subjects]
  );

  const replaceSyncedCalendarEvents = useCallback(
    async (params: {
      source: 'general_schedule' | 'subject_roadmap';
      sourceDocId: string;
      fixedSubjectId?: string;
      events: ParsedCalendarEvent[];
      published: boolean;
      mode?: 'replace' | 'merge';
    }): Promise<{ created: number; updated: number; duplicatesSkipped: number; totalEvents: number }> => {
      const { source, sourceDocId, fixedSubjectId, events, published, mode = 'replace' } = params;

      if (mode === 'merge') {
        const plan = planDeduplicatedScheduleMerge({
          incomingEvents: events,
          existingMilestones: cloudMilestones,
          subjects,
          source,
          sourceDocId,
        });

        // 1. Clean up any existing duplicate entries from this same source
        for (let i = 0; i < plan.existingDuplicateIdsToDelete.length; i += 400) {
          const batch = writeBatch(db);
          plan.existingDuplicateIdsToDelete.slice(i, i + 400).forEach((dupId) => {
            batch.delete(doc(db, 'milestones', dupId));
          });
          await batch.commit();
        }

        // 2. Enrich existing matching events when the updated schedule adds missing info
        const now = serverTimestamp();
        const updatedMap = new Map<string, Partial<AcademicMilestone>>();
        for (let i = 0; i < plan.eventsToUpdate.length; i += 400) {
          const batch = writeBatch(db);
          plan.eventsToUpdate.slice(i, i + 400).forEach(({ id, incoming }) => {
            const existingItem = cloudMilestones.find((m) => m.id === id);
            if (!existingItem) return;
            const dueDate = existingItem.dueDate || todayIso();
            const nextEndDate =
              existingItem.endDate ||
              (incoming.endDate &&
              FIELD_LIMITS.datePattern.test(incoming.endDate) &&
              incoming.endDate >= dueDate
                ? incoming.endDate
                : '');
            const nextTime =
              existingItem.dueTime ||
              (FIELD_LIMITS.timePattern.test(incoming.dueTime || '') ? incoming.dueTime : '');
            const nextSubj = sanitizeOptionalId(
              existingItem.subjectId ||
                resolveSubjectIdForEvent({ ...incoming, sourceDocId }, subjects)
            );
            const nextNotes =
              (incoming.notes || '').length > (existingItem.notes || '').length + 12
                ? clampStr(incoming.notes, FIELD_LIMITS.milestone.notes)
                : clampStr(existingItem.notes, FIELD_LIMITS.milestone.notes);
            const nextPub = existingItem.published || published;

            updatedMap.set(id, {
              subjectId: nextSubj,
              dueTime: nextTime,
              endDate: nextEndDate,
              notes: nextNotes,
              published: nextPub,
            });
            batch.update(doc(db, 'milestones', id), {
              subjectId: nextSubj,
              dueTime: nextTime,
              endDate: nextEndDate,
              notes: nextNotes,
              published: nextPub,
              updatedAt: now,
            });
          });
          await batch.commit();
        }

        // 3. Insert genuinely new non-duplicate dates
        const createdMilestones: AcademicMilestone[] = [];
        for (let i = 0; i < plan.eventsToCreate.length; i += 400) {
          const slice = plan.eventsToCreate.slice(i, i + 400);
          const batch = writeBatch(db);
          slice.forEach((ev) => {
            const evId = generateSafeId(source === 'general_schedule' ? 'cron' : 'ruta');
            const payload = buildValidatedMilestonePayload({
              ev,
              source,
              sourceDocId,
              fixedSubjectId,
              published,
              now,
            });
            batch.set(doc(db, 'milestones', evId), payload);
            createdMilestones.push({
              id: evId,
              subjectId: payload.subjectId,
              projectId: payload.projectId,
              title: payload.title,
              dueDate: payload.dueDate,
              dueTime: payload.dueTime,
              endDate: payload.endDate,
              category: payload.category,
              notes: payload.notes,
              priority: payload.priority,
              source: payload.source,
              sourceDocId: payload.sourceDocId,
              eventType: payload.eventType,
              completed: payload.completed,
              notificationRead: payload.notificationRead,
              published: payload.published,
            });
          });
          await batch.commit();
        }

        const dupDeleteSet = new Set(plan.existingDuplicateIdsToDelete);
        setCloudMilestones((prev) => [
          ...prev
            .filter((m) => !dupDeleteSet.has(m.id))
            .map((m) => (updatedMap.has(m.id) ? { ...m, ...updatedMap.get(m.id)! } : m)),
          ...createdMilestones,
        ]);

        const matchesDoc = (m: AcademicMilestone) =>
          m.source === source &&
          (source === 'general_schedule'
            ? (m.sourceDocId || 'general') === sourceDocId
            : m.sourceDocId === sourceDocId);

        const keptSourceCount =
          cloudMilestones.filter(matchesDoc).length -
          plan.existingDuplicateIdsToDelete.length +
          plan.eventsToCreate.length;

        return {
          created: plan.eventsToCreate.length,
          updated: plan.eventsToUpdate.length,
          duplicatesSkipped:
            plan.duplicatesSkipped + plan.existingDuplicateIdsToDelete.length,
          totalEvents: Math.max(0, keptSourceCount),
        };
      }

      // Replace mode: delete previous synced events from this exact source + sourceDocId
      const matchesDoc = (m: { source?: string; sourceDocId?: string }) =>
        m.source === source &&
        (source === 'general_schedule'
          ? (m.sourceDocId || 'general') === sourceDocId
          : (m.sourceDocId || '') === sourceDocId);

      const previousIds = new Set<string>();
      cloudMilestones
        .filter((m) => matchesDoc(m))
        .forEach((m) => previousIds.add(m.id));
      try {
        const liveSnap = await getDocs(
          query(collection(db, 'milestones'), where('source', '==', source))
        );
        liveSnap.docs.forEach((d) => {
          const data = d.data();
          if (
            matchesDoc({
              source: String(data.source || ''),
              sourceDocId: String(data.sourceDocId || ''),
            })
          ) {
            previousIds.add(d.id);
          }
        });
      } catch {
        // Fallback to local snapshot IDs collected above
      }

      const idsToDelete = Array.from(previousIds);
      for (let i = 0; i < idsToDelete.length; i += 400) {
        const batch = writeBatch(db);
        idsToDelete.slice(i, i + 400).forEach((id) => {
          batch.delete(doc(db, 'milestones', id));
        });
        await batch.commit();
      }

      // Deduplicate incoming events cleanly against remaining milestones
      const otherMilestones = cloudMilestones.filter((m) => !matchesDoc(m));
      const dedupePlan = planDeduplicatedScheduleMerge({
        incomingEvents: events,
        existingMilestones: otherMilestones,
        subjects,
        source,
        sourceDocId,
      });

      const now = serverTimestamp();
      const createdReplaceMilestones: AcademicMilestone[] = [];
      for (let i = 0; i < dedupePlan.eventsToCreate.length; i += 400) {
        const slice = dedupePlan.eventsToCreate.slice(i, i + 400);
        const batch = writeBatch(db);
        slice.forEach((ev) => {
          const evId = generateSafeId(source === 'general_schedule' ? 'cron' : 'ruta');
          const payload = buildValidatedMilestonePayload({
            ev,
            source,
            sourceDocId,
            fixedSubjectId,
            published,
            now,
          });
          batch.set(doc(db, 'milestones', evId), payload);
          createdReplaceMilestones.push({
            id: evId,
            subjectId: payload.subjectId,
            projectId: payload.projectId,
            title: payload.title,
            dueDate: payload.dueDate,
            dueTime: payload.dueTime,
            endDate: payload.endDate,
            category: payload.category,
            notes: payload.notes,
            priority: payload.priority,
            source: payload.source,
            sourceDocId: payload.sourceDocId,
            eventType: payload.eventType,
            completed: payload.completed,
            notificationRead: payload.notificationRead,
            published: payload.published,
          });
        });
        await batch.commit();
      }

      const deleteSet = new Set(idsToDelete);
      setCloudMilestones((prev) => [
        ...prev.filter((m) => !deleteSet.has(m.id) && !matchesDoc(m)),
        ...createdReplaceMilestones,
      ]);

      return {
        created: dedupePlan.eventsToCreate.length,
        updated: 0,
        duplicatesSkipped: dedupePlan.duplicatesSkipped,
        totalEvents: dedupePlan.eventsToCreate.length,
      };
    },
    [cloudMilestones, subjects, buildValidatedMilestonePayload]
  );

  const saveSubjectRoadmap = useCallback(
    async (
      subjectId: string,
      data: Omit<SubjectRoadmap, 'id' | 'subjectId'>,
      options?: {
        file?: File;
        syncedEvents?: ParsedCalendarEvent[];
        replaceSyncedEvents?: boolean;
        silent?: boolean;
      }
    ) => {
      requireAdmin();
      const existing = cloudSubjectRoadmaps.find((r) => r.subjectId === subjectId);

      let fileName = clampStr(data.fileName, FIELD_LIMITS.roadmap.fileName);
      let fileKind: RoadmapFileKind = data.fileKind || 'none';
      let mimeType = clampStr(data.mimeType, FIELD_LIMITS.roadmap.mimeType);
      let sizeBytes = Math.max(0, Math.min(FIELD_LIMITS.attachment.maxSizeBytes, Number(data.sizeBytes || 0)));
      let chunkCount = Math.max(0, Math.min(FIELD_LIMITS.attachment.maxChunks, Number(data.chunkCount || 0)));
      let newChunks: string[] | null = null;

      if (options?.file) {
        const check = validateAttachmentFile(options.file);
        if (!check.valid || !check.kind) {
          throw new Error(check.error || 'Archivo no válido.');
        }
        const base64 = await fileToBase64(options.file);
        const chunks = splitBase64IntoChunks(base64);
        if (chunks.length > FIELD_LIMITS.attachment.maxChunks) {
          throw new Error('El documento supera el tamaño máximo permitido (4 MB).');
        }
        fileName = clampStr(options.file.name, FIELD_LIMITS.roadmap.fileName);
        fileKind = check.kind;
        mimeType = clampStr(
          options.file.type ||
            (check.kind === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
          FIELD_LIMITS.roadmap.mimeType
        );
        sizeBytes = options.file.size;
        chunkCount = chunks.length;
        newChunks = chunks;
      }

      const published = Boolean(data.published);
      const payload = {
        subjectId,
        title: clampStr(data.title || 'Hoja de ruta', FIELD_LIMITS.roadmap.title) || 'Hoja de ruta',
        fileName,
        fileKind,
        mimeType,
        sizeBytes,
        chunkCount,
        summary: clampStr(data.summary, FIELD_LIMITS.roadmap.summary),
        objectives: clampStr(data.objectives, FIELD_LIMITS.roadmap.objectives),
        structuredContent: clampStr(data.structuredContent, FIELD_LIMITS.roadmap.structuredContent),
        evaluationCriteria: clampStr(data.evaluationCriteria, FIELD_LIMITS.roadmap.evaluationCriteria),
        scheduleNotes: clampStr(data.scheduleNotes, FIELD_LIMITS.roadmap.scheduleNotes),
        published,
      };

      const ref = doc(db, 'subjectRoadmaps', subjectId);
      try {
        if (existing) {
          await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
        } else {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        if (newChunks) {
          await replaceChunksInSubcollection('subjectRoadmaps', subjectId, newChunks, published);
          if (options?.file) {
            await setCachedDocumentBlob(
              `roadmap:${subjectId}:${sizeBytes}:${chunkCount}`,
              options.file,
              mimeType
            );
          }
        } else if (existing && existing.published !== published && chunkCount > 0) {
          await syncChunksVisibility('subjectRoadmaps', subjectId, published);
        }

        if (options?.replaceSyncedEvents && Array.isArray(options.syncedEvents)) {
          await replaceSyncedCalendarEvents({
            source: 'subject_roadmap',
            sourceDocId: subjectId,
            fixedSubjectId: subjectId,
            events: options.syncedEvents,
            published,
          });
        } else if (existing && existing.published !== published) {
          const linkedEvents = cloudMilestones.filter(
            (m) => m.source === 'subject_roadmap' && m.sourceDocId === subjectId
          );
          if (linkedEvents.length > 0) {
            const batch = writeBatch(db);
            linkedEvents.forEach((ev) =>
              batch.update(doc(db, 'milestones', ev.id), {
                published,
                updatedAt: serverTimestamp(),
              })
            );
            await batch.commit();
            setCloudMilestones((prev) =>
              prev.map((m) =>
                m.source === 'subject_roadmap' && m.sourceDocId === subjectId
                  ? { ...m, published }
                  : m
              )
            );
          }
        }

        const savedRoadmap: SubjectRoadmap = { id: subjectId, ...payload };
        setCloudSubjectRoadmaps((prev) => [
          ...prev.filter((r) => r.subjectId !== subjectId),
          savedRoadmap,
        ]);
        notifyMutationCommitted();

        if (!options?.silent) {
          const syncedCount = options?.replaceSyncedEvents
            ? options.syncedEvents?.length || 0
            : null;
          pushToast({
            title: existing ? 'Hoja de ruta actualizada' : 'Hoja de ruta cargada y sincronizada',
            description:
              syncedCount !== null
                ? syncedCount > 0
                  ? `Se sincronizaron ${syncedCount} fecha(s) al calendario de Inicio.`
                  : 'La hoja de ruta quedó plasmada en la materia.'
                : undefined,
            tone: 'success',
          });
        }
      } catch (error) {
        handleMutationError(
          error,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `subjectRoadmaps/${subjectId}`
        );
      }
    },
    [
      requireAdmin,
      cloudSubjectRoadmaps,
      cloudMilestones,
      replaceChunksInSubcollection,
      syncChunksVisibility,
      replaceSyncedCalendarEvents,
      pushToast,
      notifyMutationCommitted,
      handleMutationError,
    ]
  );

  const deleteSubjectRoadmap = useCallback(
    async (subjectId: string) => {
      requireAdmin();
      try {
        const chunksSnap = await getDocs(collection(db, 'subjectRoadmaps', subjectId, 'chunks'));
        if (!chunksSnap.empty) {
          const batch = writeBatch(db);
          chunksSnap.docs.forEach((c) => batch.delete(c.ref));
          await batch.commit();
        }
        await deleteDoc(doc(db, 'subjectRoadmaps', subjectId));

        const synced = cloudMilestones.filter(
          (m) => m.source === 'subject_roadmap' && m.sourceDocId === subjectId
        );
        if (synced.length > 0) {
          const evBatch = writeBatch(db);
          synced.forEach((m) => evBatch.delete(doc(db, 'milestones', m.id)));
          await evBatch.commit();
        }

        setCloudSubjectRoadmaps((prev) => prev.filter((r) => r.subjectId !== subjectId));
        if (synced.length > 0) {
          const syncedSet = new Set(synced.map((s) => s.id));
          setCloudMilestones((prev) => prev.filter((m) => !syncedSet.has(m.id)));
        }
        notifyMutationCommitted();

        pushToast({
          title: 'Hoja de ruta eliminada',
          description:
            synced.length > 0
              ? `También se quitaron ${synced.length} fecha(s) sincronizadas de esa hoja de ruta.`
              : undefined,
          tone: 'neutral',
        });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `subjectRoadmaps/${subjectId}`);
      }
    },
    [requireAdmin, cloudMilestones, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const getSubjectRoadmapBlob = useCallback(
    async (roadmap: SubjectRoadmap): Promise<Blob> => {
      if (!roadmap.chunkCount || roadmap.fileKind === 'none') {
        throw new Error('Esta hoja de ruta no tiene archivo adjunto descargable.');
      }
      const fallbackMime =
        roadmap.fileKind === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const resolvedMime = roadmap.mimeType || fallbackMime;
      const cacheKey = `roadmap:${roadmap.subjectId}:${roadmap.sizeBytes}:${roadmap.chunkCount}`;
      const cached = await getCachedDocumentBlob(cacheKey);
      if (cached) {
        return cached;
      }

      const chunksQuery = isAdmin
        ? query(
            collection(db, 'subjectRoadmaps', roadmap.subjectId, 'chunks'),
            limit(FIELD_LIMITS.attachment.maxChunks)
          )
        : query(
            collection(db, 'subjectRoadmaps', roadmap.subjectId, 'chunks'),
            where('published', '==', true),
            limit(FIELD_LIMITS.attachment.maxChunks)
          );

      try {
        const cachedSnap = await getDocsFromCache(chunksQuery);
        if (!cachedSnap.empty && cachedSnap.size >= Math.max(1, roadmap.chunkCount)) {
          const orderedCached = cachedSnap.docs
            .map((d) => ({ index: Number(d.data().index), data: String(d.data().data || '') }))
            .sort((a, b) => a.index - b.index);
          const fullBase64 = orderedCached.map((c) => c.data).join('');
          if (fullBase64) {
            const blob = base64ToBlob(fullBase64, resolvedMime);
            await setCachedDocumentBlob(cacheKey, blob, resolvedMime);
            return blob;
          }
        }
      } catch {
        // Cache miss
      }

      try {
        const snap = await getDocs(chunksQuery);
        const ordered = snap.docs
          .map((d) => ({ index: Number(d.data().index), data: String(d.data().data || '') }))
          .sort((a, b) => a.index - b.index);
        const fullBase64 = ordered.map((c) => c.data).join('');
        if (!fullBase64) {
          throw new Error('No se pudo reconstruir el archivo de la hoja de ruta.');
        }
        const blob = base64ToBlob(fullBase64, resolvedMime);
        await setCachedDocumentBlob(cacheKey, blob, resolvedMime);
        return blob;
      } catch (error) {
        if (isQuotaExceededError(error)) {
          setQuotaExceeded(true);
          throw new Error(
            'Se alcanzó temporalmente la cuota diaria de lectura de la base de datos. Intenta nuevamente cuando se restablezca la cuota.'
          );
        }
        handleFirestoreError(error, OperationType.LIST, `subjectRoadmaps/${roadmap.subjectId}/chunks`);
      }
    },
    [isAdmin]
  );

  const downloadSubjectRoadmapFile = useCallback(
    async (roadmap: SubjectRoadmap) => {
      try {
        const blob = await getSubjectRoadmapBlob(roadmap);
        triggerBlobDownload(blob, roadmap.fileName || 'hoja_de_ruta.pdf');
      } catch (error) {
        pushToast({
          title: 'No se pudo descargar la hoja de ruta',
          description: error instanceof Error ? error.message : 'Intenta nuevamente.',
          tone: 'error',
        });
      }
    },
    [getSubjectRoadmapBlob, pushToast]
  );

  const getScheduleDocument = useCallback(
    (key: ScheduleSemesterKey): ScheduleDocument | null => {
      return cloudScheduleDocuments.find((d) => d.id === key) || null;
    },
    [cloudScheduleDocuments]
  );

  const primaryScheduleDocument = useMemo<ScheduleDocument | null>(() => {
    if (cloudScheduleDocuments.length === 0) return null;
    return (
      cloudScheduleDocuments.find((d) => d.id === 'semestre_1') ||
      cloudScheduleDocuments.find((d) => d.id === 'general') ||
      cloudScheduleDocuments[0] ||
      null
    );
  }, [cloudScheduleDocuments]);

  const saveGeneralSchedule = useCallback(
    async (
      data: Omit<ScheduleDocument, 'id'>,
      options?: {
        docId?: ScheduleSemesterKey;
        file?: File;
        syncedEvents?: ParsedCalendarEvent[];
        replaceSyncedEvents?: boolean;
        syncMode?: 'replace' | 'merge';
        silent?: boolean;
      }
    ): Promise<{ created: number; updated: number; duplicatesSkipped: number; totalEvents: number }> => {
      requireAdmin();
      const docId: ScheduleSemesterKey = options?.docId || data.semesterKey || 'general';
      const existing = cloudScheduleDocuments.find((d) => d.id === docId) || null;

      let fileName = clampStr(data.fileName, FIELD_LIMITS.scheduleDoc.fileName);
      let fileKind: RoadmapFileKind =
        data.fileKind === 'pdf' || data.fileKind === 'word' || data.fileKind === 'none'
          ? data.fileKind
          : 'none';
      let mimeType = clampStr(data.mimeType, FIELD_LIMITS.scheduleDoc.mimeType);
      let sizeBytes = Math.max(
        0,
        Math.min(FIELD_LIMITS.attachment.maxSizeBytes, Number(data.sizeBytes || 0))
      );
      let chunkCount = Math.max(
        0,
        Math.min(FIELD_LIMITS.attachment.maxChunks, Number(data.chunkCount || 0))
      );
      let newChunks: string[] | null = null;

      if (options?.file) {
        const check = validateAttachmentFile(options.file);
        if (!check.valid || !check.kind) {
          throw new Error(check.error || 'Archivo no válido.');
        }
        const base64 = await fileToBase64(options.file);
        const chunks = splitBase64IntoChunks(base64);
        if (chunks.length > FIELD_LIMITS.attachment.maxChunks) {
          throw new Error('El cronograma supera el tamaño máximo permitido (4 MB).');
        }
        fileName = clampStr(options.file.name, FIELD_LIMITS.scheduleDoc.fileName);
        fileKind = check.kind;
        mimeType = clampStr(
          options.file.type ||
            (check.kind === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
          FIELD_LIMITS.scheduleDoc.mimeType
        );
        sizeBytes = Math.min(FIELD_LIMITS.attachment.maxSizeBytes, options.file.size);
        chunkCount = chunks.length;
        newChunks = chunks;
      }

      const published = Boolean(data.published);
      const shouldSyncEvents =
        Array.isArray(options?.syncedEvents) &&
        (options?.syncMode === 'merge' ||
          options?.syncMode === 'replace' ||
          Boolean(options?.replaceSyncedEvents));
      const effectiveMode: 'replace' | 'merge' =
        options?.syncMode || (options?.replaceSyncedEvents ? 'replace' : 'merge');

      const initialEventCount = Math.max(0, Math.min(500, Number(data.eventCount || 0)));

      const payload = {
        semesterKey: docId,
        title:
          clampStr(data.title || 'Cronograma general', FIELD_LIMITS.scheduleDoc.title) ||
          'Cronograma general',
        academicTerm: clampStr(data.academicTerm, FIELD_LIMITS.scheduleDoc.academicTerm),
        summary: clampStr(data.summary, FIELD_LIMITS.scheduleDoc.summary),
        fileName,
        fileKind,
        mimeType,
        sizeBytes,
        chunkCount,
        eventCount: initialEventCount,
        published,
      };

      const ref = doc(db, 'scheduleDocuments', docId);
      let syncSummary = {
        created: 0,
        updated: 0,
        duplicatesSkipped: 0,
        totalEvents: initialEventCount,
      };

      try {
        await setDoc(ref, { ...payload, updatedAt: serverTimestamp() });

        if (newChunks) {
          await replaceChunksInSubcollection('scheduleDocuments', docId, newChunks, published);
          if (options?.file) {
            await setCachedDocumentBlob(
              `schedule:${docId}:${sizeBytes}:${chunkCount}`,
              options.file,
              mimeType
            );
          }
        } else if (existing && existing.published !== published && chunkCount > 0) {
          await syncChunksVisibility('scheduleDocuments', docId, published);
        }

        if (shouldSyncEvents && Array.isArray(options?.syncedEvents)) {
          syncSummary = await replaceSyncedCalendarEvents({
            source: 'general_schedule',
            sourceDocId: docId,
            events: options.syncedEvents,
            published,
            mode: effectiveMode,
          });

          const finalEventCount = Math.max(0, Math.min(500, syncSummary.totalEvents));
          if (finalEventCount !== payload.eventCount) {
            await setDoc(ref, {
              ...payload,
              eventCount: finalEventCount,
              updatedAt: serverTimestamp(),
            });
          }
        } else if (existing && existing.published !== published) {
          const linkedEvents = cloudMilestones.filter(
            (m) => m.source === 'general_schedule' && (m.sourceDocId || 'general') === docId
          );
            for (let i = 0; i < linkedEvents.length; i += 400) {
            const batch = writeBatch(db);
            linkedEvents.slice(i, i + 400).forEach((ev) => {
              batch.update(doc(db, 'milestones', ev.id), {
                published,
                updatedAt: serverTimestamp(),
              });
            });
            await batch.commit();
          }
          setCloudMilestones((prev) =>
            prev.map((m) =>
              m.source === 'general_schedule' && (m.sourceDocId || 'general') === docId
                ? { ...m, published }
                : m
            )
          );
        }

        const savedScheduleDoc: ScheduleDocument = {
          id: docId,
          ...payload,
          eventCount:
            shouldSyncEvents && Array.isArray(options?.syncedEvents)
              ? Math.max(0, Math.min(500, syncSummary.totalEvents))
              : payload.eventCount,
        };
        const sortOrderRank: Record<string, number> = {
          semestre_1: 1,
          semestre_2: 2,
          semestre_3: 3,
          general: 4,
        };
        setCloudScheduleDocuments((prev) =>
          [...prev.filter((d) => d.id !== docId), savedScheduleDoc].sort(
            (a, b) => (sortOrderRank[a.id] ?? 9) - (sortOrderRank[b.id] ?? 9)
          )
        );
        notifyMutationCommitted();

        if (!options?.silent) {
          if (shouldSyncEvents) {
            const parts: string[] = [];
            if (effectiveMode === 'merge') {
              parts.push(
                syncSummary.created > 0
                  ? `Se sumaron ${syncSummary.created} fecha(s) nueva(s)`
                  : 'No se encontraron fechas nuevas para agregar'
              );
              if (syncSummary.updated > 0) {
                parts.push(`${syncSummary.updated} actualizada(s)`);
              }
              if (syncSummary.duplicatesSkipped > 0) {
                parts.push(`${syncSummary.duplicatesSkipped} duplicada(s) omitida(s)`);
              }
            } else {
              parts.push(`Se sincronizaron ${syncSummary.created} fecha(s) en el calendario`);
              if (syncSummary.duplicatesSkipped > 0) {
                parts.push(`${syncSummary.duplicatesSkipped} duplicada(s) unificada(s)`);
              }
            }
            pushToast({
              title:
                effectiveMode === 'merge'
                  ? 'Cronograma actualizado y sincronizado'
                  : 'Cronograma guardado y sincronizado',
              description: `${parts.join(' · ')}.`,
              tone: 'success',
            });
          } else {
            pushToast({
              title: 'Datos del cronograma actualizados',
              tone: 'success',
            });
          }
        }

        return syncSummary;
      } catch (error) {
        return handleMutationError(
          error,
          existing ? OperationType.UPDATE : OperationType.CREATE,
          `scheduleDocuments/${docId}`
        );
      }
    },
    [
      requireAdmin,
      cloudScheduleDocuments,
      cloudMilestones,
      replaceChunksInSubcollection,
      syncChunksVisibility,
      replaceSyncedCalendarEvents,
      pushToast,
      notifyMutationCommitted,
      handleMutationError,
    ]
  );

  const deduplicateGeneralScheduleEvents = useCallback(
    async (docId?: ScheduleSemesterKey): Promise<number> => {
      requireAdmin();
      const dupIds = findDuplicateGeneralScheduleMilestoneIds(cloudMilestones, subjects, docId);
      if (dupIds.length === 0) {
        pushToast({
          title: 'Sin fechas duplicadas',
          description: 'Todas las fechas del cronograma ya son únicas.',
          tone: 'neutral',
        });
        return 0;
      }

      try {
        for (let i = 0; i < dupIds.length; i += 400) {
          const batch = writeBatch(db);
          dupIds.slice(i, i + 400).forEach((id) => batch.delete(doc(db, 'milestones', id)));
          await batch.commit();
        }
        const dupSet = new Set(dupIds);
        const docsToRefresh = docId
          ? cloudScheduleDocuments.filter((d) => d.id === docId)
          : cloudScheduleDocuments;

        const nextEventCountById = new Map<string, number>();
        for (const sDoc of docsToRefresh) {
          const remainingCount = cloudMilestones.filter(
            (m) =>
              m.source === 'general_schedule' &&
              (m.sourceDocId || 'general') === sDoc.id &&
              !dupSet.has(m.id)
          ).length;
          const clampedCount = Math.min(500, remainingCount);
          nextEventCountById.set(sDoc.id, clampedCount);
          await setDoc(doc(db, 'scheduleDocuments', sDoc.id), {
            semesterKey: sDoc.semesterKey || (sDoc.id as ScheduleSemesterKey),
            title: clampStr(sDoc.title || 'Cronograma general', FIELD_LIMITS.scheduleDoc.title),
            academicTerm: clampStr(sDoc.academicTerm, FIELD_LIMITS.scheduleDoc.academicTerm),
            summary: clampStr(sDoc.summary, FIELD_LIMITS.scheduleDoc.summary),
            fileName: clampStr(sDoc.fileName, FIELD_LIMITS.scheduleDoc.fileName),
            fileKind: sDoc.fileKind || 'none',
            mimeType: clampStr(sDoc.mimeType, FIELD_LIMITS.scheduleDoc.mimeType),
            sizeBytes: Math.max(0, Math.min(FIELD_LIMITS.attachment.maxSizeBytes, sDoc.sizeBytes)),
            chunkCount: Math.max(0, Math.min(FIELD_LIMITS.attachment.maxChunks, sDoc.chunkCount)),
            eventCount: clampedCount,
            published: Boolean(sDoc.published),
            updatedAt: serverTimestamp(),
          });
        }
        setCloudMilestones((prev) => prev.filter((m) => !dupSet.has(m.id)));
        setCloudScheduleDocuments((prev) =>
          prev.map((d) =>
            nextEventCountById.has(d.id) ? { ...d, eventCount: nextEventCountById.get(d.id)! } : d
          )
        );
        notifyMutationCommitted();
        pushToast({
          title: `Se unificaron ${dupIds.length} fecha(s) duplicada(s)`,
          description: 'El calendario conserva una sola copia por cada fecha y actividad.',
          tone: 'success',
        });
        return dupIds.length;
      } catch (error) {
        return handleMutationError(error, OperationType.DELETE, 'milestones');
      }
    },
    [
      requireAdmin,
      cloudMilestones,
      subjects,
      cloudScheduleDocuments,
      pushToast,
      notifyMutationCommitted,
      handleMutationError,
    ]
  );

  const deleteGeneralSchedule = useCallback(
    async (alsoDeleteSyncedEvents = true, docId: ScheduleSemesterKey = 'general') => {
      requireAdmin();
      try {
        const chunksSnap = await getDocs(
          collection(db, 'scheduleDocuments', docId, 'chunks')
        );
        if (!chunksSnap.empty) {
          const batch = writeBatch(db);
          chunksSnap.docs.forEach((c) => batch.delete(c.ref));
          await batch.commit();
        }
        await deleteDoc(doc(db, 'scheduleDocuments', docId));

        if (alsoDeleteSyncedEvents) {
          const synced = cloudMilestones.filter(
            (m) => m.source === 'general_schedule' && (m.sourceDocId || 'general') === docId
          );
          for (let i = 0; i < synced.length; i += 400) {
            const batch = writeBatch(db);
            synced.slice(i, i + 400).forEach((m) => batch.delete(doc(db, 'milestones', m.id)));
            await batch.commit();
          }
          const syncedIds = new Set(synced.map((m) => m.id));
          setCloudMilestones((prev) => prev.filter((m) => !syncedIds.has(m.id)));
        }

        setCloudScheduleDocuments((prev) => prev.filter((d) => d.id !== docId));
        notifyMutationCommitted();

        pushToast({ title: 'Cronograma eliminado', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `scheduleDocuments/${docId}`);
      }
    },
    [requireAdmin, cloudMilestones, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const downloadGeneralScheduleFile = useCallback(
    async (scheduleDoc: ScheduleDocument) => {
      try {
        if (!scheduleDoc.chunkCount || scheduleDoc.fileKind === 'none') {
          throw new Error('No hay archivo adjunto disponible para descargar.');
        }
        const docId = scheduleDoc.id || 'general';
        const fallbackMime =
          scheduleDoc.fileKind === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        const resolvedMime = scheduleDoc.mimeType || fallbackMime;
        const cacheKey = `schedule:${docId}:${scheduleDoc.sizeBytes}:${scheduleDoc.chunkCount}`;
        const cached = await getCachedDocumentBlob(cacheKey);
        if (cached) {
          triggerBlobDownload(cached, scheduleDoc.fileName || `cronograma_${docId}.pdf`);
          return;
        }

        const chunksQuery = isAdmin
          ? query(
              collection(db, 'scheduleDocuments', docId, 'chunks'),
              limit(FIELD_LIMITS.attachment.maxChunks)
            )
          : query(
              collection(db, 'scheduleDocuments', docId, 'chunks'),
              where('published', '==', true),
              limit(FIELD_LIMITS.attachment.maxChunks)
            );

        let fullBase64 = '';
        try {
          const cachedSnap = await getDocsFromCache(chunksQuery);
          if (!cachedSnap.empty && cachedSnap.size >= Math.max(1, scheduleDoc.chunkCount)) {
            fullBase64 = cachedSnap.docs
              .map((d) => ({ index: Number(d.data().index), data: String(d.data().data || '') }))
              .sort((a, b) => a.index - b.index)
              .map((c) => c.data)
              .join('');
          }
        } catch {
          // Cache miss
        }

        if (!fullBase64) {
          const snap = await getDocs(chunksQuery);
          fullBase64 = snap.docs
            .map((d) => ({ index: Number(d.data().index), data: String(d.data().data || '') }))
            .sort((a, b) => a.index - b.index)
            .map((c) => c.data)
            .join('');
        }

        if (!fullBase64) {
          throw new Error('No se pudo reconstruir el archivo del cronograma.');
        }
        const blob = base64ToBlob(fullBase64, resolvedMime);
        await setCachedDocumentBlob(cacheKey, blob, resolvedMime);
        triggerBlobDownload(blob, scheduleDoc.fileName || `cronograma_${docId}.pdf`);
      } catch (error) {
        if (isQuotaExceededError(error)) {
          setQuotaExceeded(true);
        }
        pushToast({
          title: 'No se pudo descargar el cronograma',
          description: isQuotaExceededError(error)
            ? 'Se alcanzó la cuota diaria de lectura de Firestore. Intenta cuando se restablezca.'
            : error instanceof Error
            ? error.message
            : 'Intenta nuevamente.',
          tone: 'error',
        });
      }
    },
    [isAdmin, pushToast]
  );

  const toggleMilestoneCompleted = useCallback(
    async (milestone: AcademicMilestone) => {
      requireAdmin();
      const nextCompleted = !milestone.completed;
      try {
        await updateDoc(doc(db, 'milestones', milestone.id), {
          completed: nextCompleted,
          updatedAt: serverTimestamp(),
        });
        setCloudMilestones((prev) =>
          prev.map((m) => (m.id === milestone.id ? { ...m, completed: nextCompleted } : m))
        );
        notifyMutationCommitted();
        pushToast({
          title: nextCompleted ? 'Marcado como entregado' : 'Marcado como pendiente',
          tone: nextCompleted ? 'success' : 'neutral',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `milestones/${milestone.id}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const toggleMilestonePublished = useCallback(
    async (milestone: AcademicMilestone) => {
      requireAdmin();
      const nextPub = !milestone.published;
      try {
        await updateDoc(doc(db, 'milestones', milestone.id), {
          published: nextPub,
          updatedAt: serverTimestamp(),
        });
        setCloudMilestones((prev) =>
          prev.map((m) => (m.id === milestone.id ? { ...m, published: nextPub } : m))
        );
        notifyMutationCommitted();
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `milestones/${milestone.id}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const markMilestoneNotificationRead = useCallback(
    async (milestone: AcademicMilestone) => {
      if (milestone.notificationRead) return;
      requireAdmin();
      try {
        await updateDoc(doc(db, 'milestones', milestone.id), {
          notificationRead: true,
          updatedAt: serverTimestamp(),
        });
        setCloudMilestones((prev) =>
          prev.map((m) => (m.id === milestone.id ? { ...m, notificationRead: true } : m))
        );
        notifyMutationCommitted();
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `milestones/${milestone.id}`);
      }
    },
    [requireAdmin, notifyMutationCommitted, handleMutationError]
  );

  const markAllNotificationsRead = useCallback(async () => {
    requireAdmin();
    const unread = cloudMilestones.filter((m) => isAlertWorthyMilestone(m) && !m.notificationRead);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((m) => {
        batch.update(doc(db, 'milestones', m.id), {
          notificationRead: true,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      const unreadIds = new Set(unread.map((m) => m.id));
      setCloudMilestones((prev) =>
        prev.map((m) => (unreadIds.has(m.id) ? { ...m, notificationRead: true } : m))
      );
      notifyMutationCommitted();
      pushToast({ title: 'Alertas marcadas como leídas', tone: 'neutral' });
    } catch (error) {
      handleMutationError(error, OperationType.UPDATE, 'milestones');
    }
  }, [requireAdmin, cloudMilestones, pushToast, notifyMutationCommitted, handleMutationError]);

  const dismissMilestoneAlert = useCallback(
    async (milestone: AcademicMilestone) => {
      requireAdmin();
      try {
        await updateDoc(doc(db, 'milestones', milestone.id), {
          alertDismissed: true,
          notificationRead: true,
          updatedAt: serverTimestamp(),
        });
        setCloudMilestones((prev) =>
          prev.map((m) =>
            m.id === milestone.id ? { ...m, alertDismissed: true, notificationRead: true } : m
          )
        );
        notifyMutationCommitted();
        pushToast({
          title: 'Alerta omitida',
          description: 'La fecha sigue en el calendario y podés restaurar el aviso cuando quieras.',
          tone: 'neutral',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `milestones/${milestone.id}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const restoreMilestoneAlert = useCallback(
    async (milestone: AcademicMilestone) => {
      requireAdmin();
      try {
        await updateDoc(doc(db, 'milestones', milestone.id), {
          alertDismissed: false,
          updatedAt: serverTimestamp(),
        });
        setCloudMilestones((prev) =>
          prev.map((m) => (m.id === milestone.id ? { ...m, alertDismissed: false } : m))
        );
        notifyMutationCommitted();
        pushToast({
          title: 'Alerta restaurada',
          tone: 'success',
        });
      } catch (error) {
        handleMutationError(error, OperationType.UPDATE, `milestones/${milestone.id}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const dismissAllUrgentAlerts = useCallback(async () => {
    requireAdmin();
    const activeAlerts = cloudMilestones.filter(isAlertWorthyMilestone);
    if (activeAlerts.length === 0) return;
    try {
      for (let i = 0; i < activeAlerts.length; i += 400) {
        const batch = writeBatch(db);
        activeAlerts.slice(i, i + 400).forEach((m) => {
          batch.update(doc(db, 'milestones', m.id), {
            alertDismissed: true,
            notificationRead: true,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
      const alertIds = new Set(activeAlerts.map((a) => a.id));
      setCloudMilestones((prev) =>
        prev.map((m) =>
          alertIds.has(m.id) ? { ...m, alertDismissed: true, notificationRead: true } : m
        )
      );
      notifyMutationCommitted();
      pushToast({
        title:
          activeAlerts.length === 1
            ? 'Alerta próxima omitida'
            : `${activeAlerts.length} alertas próximas omitidas`,
        description: 'Podés restaurarlas desde Cronograma y Calendario.',
        tone: 'neutral',
      });
    } catch (error) {
      handleMutationError(error, OperationType.UPDATE, 'milestones');
    }
  }, [requireAdmin, cloudMilestones, pushToast, notifyMutationCommitted, handleMutationError]);

  const deleteMilestone = useCallback(
    async (milestoneId: string) => {
      requireAdmin();
      try {
        await deleteDoc(doc(db, 'milestones', milestoneId));
        setCloudMilestones((prev) => prev.filter((m) => m.id !== milestoneId));
        notifyMutationCommitted();
        pushToast({ title: 'Hito eliminado', tone: 'neutral' });
      } catch (error) {
        handleMutationError(error, OperationType.DELETE, `milestones/${milestoneId}`);
      }
    },
    [requireAdmin, pushToast, notifyMutationCommitted, handleMutationError]
  );

  const browserNotificationsSupported =
    typeof window !== 'undefined' && 'Notification' in window;

  const requestBrowserNotifications = useCallback(async () => {
    if (!browserNotificationsSupported) {
      pushToast({
        title: 'Notificaciones del navegador no disponibles',
        description: 'Las alertas internas siguen activas en el panel.',
        tone: 'warning',
      });
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      const granted = permission === 'granted';
      setBrowserNotificationsEnabled(granted);
      if (granted) {
        const urgentCount = milestones.filter(isAlertWorthyMilestone).length;
        new Notification('Recordatorios activos · Portafolio Pedagógico', {
          body:
            urgentCount > 0
              ? `Tienes ${urgentCount} entrega(s) próxima(s) o pendiente(s).`
              : 'Te avisaremos cuando se acerquen tus próximas fechas académicas.',
        });
        pushToast({ title: 'Recordatorios activados', tone: 'success' });
      }
    } catch {
      pushToast({
        title: 'Alertas internas activas',
        description: 'Usa la bandeja integrada de hitos para tus entregas.',
        tone: 'neutral',
      });
    }
  }, [browserNotificationsSupported, milestones, pushToast]);

  const unreadAlertsCount = useMemo(
    () => milestones.filter((m) => isAlertWorthyMilestone(m) && !m.notificationRead).length,
    [milestones]
  );

  const value: PortfolioContextValue = {
    user,
    authReady,
    isAdmin,
    isLoadingData,
    loadProgress,
    hasCloudSite,
    quotaExceeded,
    isShowingCachedData,
    lastSyncedAt,
    isSyncingCloud,
    usingSampleFallback,
    refreshFromCloud,
    exportPortfolioBackupJson,
    importPortfolioBackupJson,
    site,
    subjects,
    subjectRoadmaps: cloudSubjectRoadmaps,
    scheduleDocument: primaryScheduleDocument,
    scheduleDocuments: cloudScheduleDocuments,
    getScheduleDocument,
    projects,
    attachments,
    reflections,
    gallery,
    milestones,
    ratings: cloudRatings,
    comments: cloudComments,
    toasts,
    dismissToast,
    pushToast,
    signInWithGoogle,
    signOutAccount,
    seedInitialPortfolio,
    importCurriculumSubjects,
    missingCurriculumCount,
    outdatedSubjectCoversCount,
    syncSubjectCoverImages,
    hasPendingPdfProfileSync,
    applyPdfProfileToCloud,
    saveSiteConfig,
    saveShareMessageTemplate,
    saveSubject,
    toggleSubjectPublished,
    deleteSubject,
    saveProject,
    updateProjectCoverImage,
    updateProjectReflection,
    toggleProjectPublished,
    reorderProjects,
    deleteProject,
    uploadAttachment,
    deleteAttachment,
    downloadAttachment,
    getAttachmentBlob,
    getAttachmentPreviewUrl,
    getProjectRatingSummary,
    rateProject,
    getSubjectRatingSummary,
    rateSubject,
    deleteRating,
    getProjectComments,
    addProjectComment,
    deleteProjectComment,
    saveReflection,
    togglePinReflection,
    toggleReflectionPublished,
    deleteReflection,
    saveGalleryImage,
    toggleGalleryPublished,
    deleteGalleryImage,
    saveMilestone,
    toggleMilestoneCompleted,
    toggleMilestonePublished,
    markMilestoneNotificationRead,
    markAllNotificationsRead,
    dismissMilestoneAlert,
    restoreMilestoneAlert,
    dismissAllUrgentAlerts,
    deleteMilestone,
    getSubjectRoadmap,
    saveSubjectRoadmap,
    deleteSubjectRoadmap,
    getSubjectRoadmapBlob,
    downloadSubjectRoadmapFile,
    saveGeneralSchedule,
    deduplicateGeneralScheduleEvents,
    deleteGeneralSchedule,
    downloadGeneralScheduleFile,
    unreadAlertsCount,
    browserNotificationsSupported,
    browserNotificationsEnabled,
    requestBrowserNotifications,
  };

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
};

export function usePortfolio(): PortfolioContextValue {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error('usePortfolio must be used within PortfolioProvider');
  return ctx;
}
