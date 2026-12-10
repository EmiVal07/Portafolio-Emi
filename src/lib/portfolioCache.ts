import {
  AcademicMilestone,
  GalleryImage,
  PedagogicalProject,
  PedagogicalReflection,
  ProjectAttachment,
  ProjectComment,
  ProjectRating,
  ScheduleDocument,
  SiteConfig,
  Subject,
  SubjectRoadmap,
} from '../types/portfolio';

export interface PortfolioOfflineSnapshot {
  version: 1;
  savedAt: number;
  isAdminSnapshot: boolean;
  hasCloudSite: boolean;
  site: SiteConfig | null;
  subjects: Subject[];
  subjectRoadmaps: SubjectRoadmap[];
  scheduleDocuments: ScheduleDocument[];
  projects: PedagogicalProject[];
  attachments: ProjectAttachment[];
  reflections: PedagogicalReflection[];
  gallery: GalleryImage[];
  milestones: AcademicMilestone[];
  ratings: ProjectRating[];
  comments: ProjectComment[];
}

export interface PortfolioMirrorMeta {
  savedAt: number;
  isAdminSnapshot: boolean;
  dirtyAt: number;
}

const IDB_NAME = 'portfolio-offline-mirror-v1';
const IDB_VERSION = 1;
const STORE_NAME = 'snapshots';
const SNAPSHOT_KEY = 'active';
const META_KEY = 'portfolio_mirror_meta_v1';
const CHANNEL_NAME = 'portfolio-sync-v1';

// 5 minutes cache TTL for public presentation reloads (avoids burning Firestore daily read units)
export const CLOUD_CACHE_TTL_MS = 5 * 60 * 1000;

function openMirrorDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB not available'));
      return;
    }
    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadPortfolioMirror(): Promise<PortfolioOfflineSnapshot | null> {
  try {
    const db = await openMirrorDb();
    return await new Promise<PortfolioOfflineSnapshot | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(SNAPSHOT_KEY);
      req.onsuccess = () => {
        const res = req.result as PortfolioOfflineSnapshot | undefined;
        db.close();
        if (!res || typeof res !== 'object' || res.version !== 1) {
          resolve(null);
          return;
        }
        resolve(res);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function savePortfolioMirror(snapshot: PortfolioOfflineSnapshot): Promise<void> {
  try {
    const db = await openMirrorDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(snapshot, SNAPSHOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore IndexedDB quota/private-mode errors cleanly
  }

  try {
    const prevMeta = getPortfolioMirrorMeta();
    const meta: PortfolioMirrorMeta = {
      savedAt: snapshot.savedAt,
      isAdminSnapshot: snapshot.isAdminSnapshot,
      dirtyAt: prevMeta?.dirtyAt || 0,
    };
    window.localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage restriction errors
  }
}

export function getPortfolioMirrorMeta(): PortfolioMirrorMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PortfolioMirrorMeta>;
    return {
      savedAt: Number(parsed.savedAt || 0),
      isAdminSnapshot: Boolean(parsed.isAdminSnapshot),
      dirtyAt: Number(parsed.dirtyAt || 0),
    };
  } catch {
    return null;
  }
}

export function markPortfolioCacheDirty(source: 'mutation' | 'backup' = 'mutation'): void {
  if (typeof window === 'undefined') return;
  try {
    const prev = getPortfolioMirrorMeta();
    const next: PortfolioMirrorMeta = {
      savedAt: prev?.savedAt || 0,
      isAdminSnapshot: prev?.isAdminSnapshot || false,
      dirtyAt: Date.now(),
    };
    window.localStorage.setItem(META_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }

  try {
    if ('BroadcastChannel' in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'mirror_updated', source, at: Date.now() });
      ch.close();
    }
  } catch {
    // Ignore
  }
}

export function subscribePortfolioMirrorUpdates(onUpdate: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let ch: BroadcastChannel | null = null;

  try {
    if ('BroadcastChannel' in window) {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (event) => {
        if (event.data?.type === 'mirror_updated') {
          onUpdate();
        }
      };
    }
  } catch {
    ch = null;
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === META_KEY) {
      onUpdate();
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (ch) {
      try {
        ch.close();
      } catch {
        // Ignore
      }
    }
  };
}

export function isValidPortfolioBackupJson(raw: unknown): raw is Partial<PortfolioOfflineSnapshot> & {
  subjects?: Subject[];
  projects?: PedagogicalProject[];
} {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const hasCollections =
    Array.isArray(obj.subjects) ||
    Array.isArray(obj.projects) ||
    Array.isArray(obj.reflections) ||
    Array.isArray(obj.gallery) ||
    Array.isArray(obj.milestones) ||
    (obj.site !== null && typeof obj.site === 'object');
  return hasCollections;
}
