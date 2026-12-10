// Public snapshot of the portfolio.
//
// Every public visitor used to read all published Firestore documents on each
// visit, which exhausts the free daily read quota of the Spark plan. Instead,
// public visitors now load this snapshot: one JSON document built from the same
// published queries, cached on Netlify's CDN and shared by every visitor.
// The admin purges the cache after editing so changes show up right away.
import type { Express, NextFunction, Request, Response } from 'express';
import { initializeApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  Timestamp,
  where,
  type Firestore,
  type QueryConstraint,
} from 'firebase/firestore/lite';
import { purgeCache } from '@netlify/cache';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export const PUBLIC_SNAPSHOT_CACHE_TAG = 'public-snapshot';

// How long the CDN serves a snapshot before rebuilding it in the background.
// The admin purges it on every edit, so this mostly bounds stale ratings.
const CDN_MAX_AGE_SECONDS = 60 * 60;
// While rebuilding (or if Firestore fails), keep serving the last good copy.
const CDN_STALE_SECONDS = 60 * 60 * 24 * 30;

interface SnapshotCollection {
  key: string;
  constraints: QueryConstraint[];
}

const PUBLISHED = where('published', '==', true);

// Same queries the browser runs for public visitors (src/context/PortfolioContext.tsx).
const PUBLIC_COLLECTIONS: SnapshotCollection[] = [
  { key: 'subjects', constraints: [PUBLISHED, limit(100)] },
  { key: 'projects', constraints: [PUBLISHED, limit(200)] },
  { key: 'attachments', constraints: [PUBLISHED, limit(300)] },
  { key: 'reflections', constraints: [PUBLISHED, limit(200)] },
  { key: 'gallery', constraints: [PUBLISHED, limit(200)] },
  { key: 'milestones', constraints: [PUBLISHED, limit(500)] },
  { key: 'subjectRoadmaps', constraints: [PUBLISHED, limit(100)] },
  { key: 'scheduleDocuments', constraints: [PUBLISHED, limit(20)] },
  { key: 'ratings', constraints: [where('stars', '>=', 1), where('stars', '<=', 5), limit(1000)] },
  { key: 'comments', constraints: [PUBLISHED, limit(500)] },
];

export interface PublicSnapshotDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface PublicSnapshot {
  version: 1;
  generatedAt: number;
  site: Record<string, unknown> | null;
  collections: Record<string, PublicSnapshotDoc[]>;
}

let cachedDb: Firestore | null = null;

function getDb(): Firestore {
  if (!cachedDb) {
    const app = initializeApp(firebaseConfig, 'public-snapshot');
    cachedDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
  return cachedDb;
}

// Firestore Timestamps become { __timestampMs } so the browser can revive them.
function toJsonSafe(value: unknown): unknown {
  if (value instanceof Timestamp) {
    return { __timestampMs: value.toMillis() };
  }
  if (Array.isArray(value)) {
    return value.map(toJsonSafe);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = toJsonSafe(v);
    }
    return out;
  }
  return value;
}

export async function buildPublicSnapshot(): Promise<PublicSnapshot> {
  const db = getDb();

  const [siteSnap, ...collectionSnaps] = await Promise.all([
    getDoc(doc(db, 'portfolio', 'site')),
    ...PUBLIC_COLLECTIONS.map((c) => getDocs(query(collection(db, c.key), ...c.constraints))),
  ]);

  const collections: Record<string, PublicSnapshotDoc[]> = {};
  PUBLIC_COLLECTIONS.forEach((c, i) => {
    collections[c.key] = collectionSnaps[i].docs.map((d) => ({
      id: d.id,
      data: toJsonSafe(d.data()) as Record<string, unknown>,
    }));
  });

  return {
    version: 1,
    generatedAt: Date.now(),
    site: siteSnap.exists() ? (toJsonSafe(siteSnap.data()) as Record<string, unknown>) : null,
    collections,
  };
}

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;

export function registerPublicSnapshotRoutes(app: Express, requireAdminAuth: Middleware): void {
  app.get('/api/public-snapshot', async (_req: Request, res: Response) => {
    try {
      const snapshot = await buildPublicSnapshot();
      // Browsers always revalidate; Netlify's CDN keeps one shared copy.
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader(
        'Netlify-CDN-Cache-Control',
        `public, durable, s-maxage=${CDN_MAX_AGE_SECONDS}, stale-while-revalidate=${CDN_STALE_SECONDS}`
      );
      res.setHeader('Netlify-Cache-Tag', PUBLIC_SNAPSHOT_CACHE_TAG);
      res.removeHeader('Pragma');
      res.removeHeader('Expires');
      res.json(snapshot);
    } catch (error) {
      // Never cache a failure: the CDN keeps serving the last good snapshot.
      console.error('public-snapshot failed:', error);
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({ error: 'No se pudo generar la copia pública del portafolio.' });
    }
  });

  app.post('/api/public-snapshot/purge', requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      await purgeCache({ tags: [PUBLIC_SNAPSHOT_CACHE_TAG] });
      res.json({ ok: true });
    } catch (error) {
      // Outside Netlify (local dev) there is no CDN cache to purge.
      console.warn('public-snapshot purge skipped:', error);
      res.json({ ok: false });
    }
  });
}
