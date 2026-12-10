// Portfolio database stored in Netlify Blobs (replaces Firestore for data).
//
// Firebase is still used for the admin's Google sign-in; this module only
// verifies the admin's Firebase ID token. All portfolio data (documents,
// uploaded file chunks and images) lives in the "portfolio" Netlify Blobs
// store. In local development (npm run dev, outside Netlify) the same data is
// kept as files under .data/ so everything works offline.
//
// Document model (mirrors the old Firestore layout so the app keeps working):
//   path "subjects/abc"                    -> key "doc/subjects/abc"
//   path "attachments/abc/chunks/0"        -> key "doc/attachments/abc/chunks/0"
// Images sent as data URLs are stored once as "media/<sha256>" and the field
// is replaced with the URL "/api/media/<sha256>".
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, NextFunction, Request, Response } from 'express';
import { getStore } from '@netlify/blobs';
import { purgeCache } from '@netlify/cache';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const ADMIN_EMAIL = 'emikapovalenzuela@gmail.com';
export const PUBLIC_SNAPSHOT_CACHE_TAG = 'public-snapshot';

// ---------------------------------------------------------------------------
// Key-value backend: Netlify Blobs on Netlify, local files elsewhere.
// ---------------------------------------------------------------------------

interface BinaryValue {
  data: Buffer;
  contentType: string;
}

interface KeyValueBackend {
  getJSON(key: string): Promise<unknown | null>;
  setJSON(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  listKeys(prefix: string): Promise<string[]>;
  getBinary(key: string): Promise<BinaryValue | null>;
  setBinary(key: string, value: BinaryValue): Promise<void>;
}

function isOnNetlify(): boolean {
  return Boolean(
    (globalThis as { netlifyBlobsContext?: unknown }).netlifyBlobsContext ||
      process.env.NETLIFY_BLOBS_CONTEXT
  );
}

function netlifyBackend(): KeyValueBackend {
  const store = getStore({ name: 'portfolio' });
  return {
    async getJSON(key) {
      return (await store.get(key, { type: 'json' })) ?? null;
    },
    async setJSON(key, value) {
      await store.setJSON(key, value);
    },
    async delete(key) {
      await store.delete(key);
    },
    async listKeys(prefix) {
      const { blobs } = await store.list({ prefix });
      return blobs.map((b) => b.key);
    },
    async getBinary(key) {
      const result = await store.getWithMetadata(key, { type: 'arrayBuffer' });
      if (!result) return null;
      return {
        data: Buffer.from(result.data),
        contentType: String(result.metadata?.contentType || 'application/octet-stream'),
      };
    },
    async setBinary(key, value) {
      const { buffer, byteOffset, byteLength } = value.data;
      const arrayBuffer = buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer;
      await store.set(key, arrayBuffer, { metadata: { contentType: value.contentType } });
    },
  };
}

const LOCAL_DIR = path.resolve(process.cwd(), '.data', 'portfolio');

// Keys hold "/" and a document key can also be the prefix of its chunks
// ("doc/attachments/a1" and "doc/attachments/a1/chunks/0"), so each key is
// stored as one flat, URL-encoded file name.
function localFile(key: string): string {
  return path.join(LOCAL_DIR, encodeURIComponent(key));
}

function localBackend(): KeyValueBackend {
  return {
    async getJSON(key) {
      const file = localFile(key);
      return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    },
    async setJSON(key, value) {
      fs.mkdirSync(LOCAL_DIR, { recursive: true });
      fs.writeFileSync(localFile(key), JSON.stringify(value), 'utf8');
    },
    async delete(key) {
      fs.rmSync(localFile(key), { force: true });
      fs.rmSync(localFile(key) + '.meta', { force: true });
    },
    async listKeys(prefix) {
      if (!fs.existsSync(LOCAL_DIR)) return [];
      return fs
        .readdirSync(LOCAL_DIR)
        .filter((name) => !name.endsWith('.meta'))
        .map((name) => decodeURIComponent(name))
        .filter((key) => key.startsWith(prefix));
    },
    async getBinary(key) {
      const file = localFile(key);
      if (!fs.existsSync(file)) return null;
      const meta = fs.existsSync(file + '.meta') ? fs.readFileSync(file + '.meta', 'utf8') : '';
      return { data: fs.readFileSync(file), contentType: meta || 'application/octet-stream' };
    },
    async setBinary(key, value) {
      fs.mkdirSync(LOCAL_DIR, { recursive: true });
      fs.writeFileSync(localFile(key), value.data);
      fs.writeFileSync(localFile(key) + '.meta', value.contentType, 'utf8');
    },
  };
}

function backend(): KeyValueBackend {
  return isOnNetlify() ? netlifyBackend() : localBackend();
}

// ---------------------------------------------------------------------------
// Paths and access rules (port of the essentials of firestore.rules).
// ---------------------------------------------------------------------------

const TOP_COLLECTIONS = new Set([
  'portfolio',
  'subjects',
  'projects',
  'attachments',
  'reflections',
  'gallery',
  'subjectRoadmaps',
  'scheduleDocuments',
  'milestones',
  'ratings',
  'comments',
]);
const CHUNK_PARENTS = new Set(['attachments', 'subjectRoadmaps', 'scheduleDocuments']);
const SEGMENT = /^[A-Za-z0-9_\-]{1,160}$/;

function parsePath(raw: string, kind: 'doc' | 'collection'): string[] | null {
  const segments = String(raw || '').split('/').filter(Boolean);
  if (!segments.every((s) => SEGMENT.test(s))) return null;
  const expectedLength = kind === 'doc' ? [2, 4] : [1, 3];
  if (!expectedLength.includes(segments.length)) return null;
  if (!TOP_COLLECTIONS.has(segments[0])) return null;
  if (segments.length > 2 && !(CHUNK_PARENTS.has(segments[0]) && segments[2] === 'chunks')) {
    return null;
  }
  return segments;
}

type DocData = Record<string, unknown>;

export interface StoredDoc {
  id: string;
  data: DocData;
}

async function readDoc(segments: string[]): Promise<DocData | null> {
  return (await backend().getJSON(`doc/${segments.join('/')}`)) as DocData | null;
}

async function listCollection(segments: string[]): Promise<StoredDoc[]> {
  const prefix = `doc/${segments.join('/')}/`;
  const depth = segments.length + 1;
  const keys = (await backend().listKeys(prefix)).filter(
    (k) => k.split('/').length - 1 === depth
  );
  const docs = await Promise.all(
    keys.map(async (key) => {
      const data = (await backend().getJSON(key)) as DocData | null;
      return data ? { id: key.split('/').pop() as string, data } : null;
    })
  );
  return docs.filter((d): d is StoredDoc => d !== null);
}

/** Whether a public visitor may read this document. */
async function isPubliclyReadable(segments: string[], data: DocData): Promise<boolean> {
  const top = segments[0];
  if (top === 'portfolio') return true;
  if (top === 'ratings') {
    const stars = Number(data.stars);
    return stars >= 1 && stars <= 5;
  }
  if (segments.length > 2) {
    if (data.published !== true) return false;
    const parent = await readDoc(segments.slice(0, 2));
    return parent?.published === true;
  }
  return data.published === true;
}

// ---------------------------------------------------------------------------
// Admin verification (Firebase ID token of the admin's Google account).
// ---------------------------------------------------------------------------

const verifiedTokens = new Map<string, number>();

export async function isAdminRequest(req: Request): Promise<boolean> {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) return false;
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) return false;

  const cachedUntil = verifiedTokens.get(idToken);
  if (cachedUntil && cachedUntil > Date.now()) return true;

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) return false;
    const payload = (await verifyRes.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const account = payload.users?.[0];
    const ok = Boolean(
      account?.email && account.emailVerified && account.email.toLowerCase() === ADMIN_EMAIL
    );
    if (ok) verifiedTokens.set(idToken, Date.now() + 5 * 60 * 1000);
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Writes: server timestamps, images to media, public write validation.
// ---------------------------------------------------------------------------

const DATA_URL_IMAGE = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;

async function storeMedia(dataUrl: string): Promise<string | null> {
  const match = DATA_URL_IMAGE.exec(dataUrl);
  if (!match) return null;
  const contentType = match[1];
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  const hash = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 40);
  const key = `media/${hash}`;
  const kv = backend();
  if (!(await kv.getBinary(key))) {
    await kv.setBinary(key, { data: buffer, contentType });
  }
  return `/api/media/${hash}`;
}

/** Resolves serverTimestamp() sentinels and moves image data URLs to media. */
async function prepareIncoming(data: DocData, now: number): Promise<DocData> {
  const out: DocData = {};
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && (value as DocData).__serverTimestamp === true) {
      out[key] = { __timestampMs: now };
    } else if (typeof value === 'string' && value.startsWith('data:image/')) {
      out[key] = (await storeMedia(value)) ?? value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

const PUBLIC_ID = /^[A-Za-z0-9_\-]{1,160}$/;

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

/**
 * Visitors (not signed in) may only rate published works/subjects and leave
 * comments on published works. Returns the document to store, or null.
 */
async function validatePublicWrite(
  op: WriteOp,
  existing: DocData | null,
  now: number
): Promise<DocData | null> {
  const [top, id] = op.segments;
  const incoming = op.data || {};

  if (top === 'ratings' && (op.type === 'set' || op.type === 'update')) {
    const stars = Number(incoming.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return null;
    if (existing) {
      // Only the stars of an existing vote can change.
      return { ...existing, stars, updatedAt: { __timestampMs: now } };
    }
    const projectId = String(incoming.projectId || '');
    const voterId = String(incoming.voterId || '');
    if (!PUBLIC_ID.test(projectId) || !/^[A-Za-z0-9_\-]{8,64}$/.test(voterId)) return null;
    if (id !== `${projectId}__${voterId}`) return null;
    const target =
      (await readDoc(['projects', projectId])) ?? (await readDoc(['subjects', projectId]));
    if (target?.published !== true) return null;
    return {
      projectId,
      voterId,
      stars,
      createdAt: { __timestampMs: now },
      updatedAt: { __timestampMs: now },
    };
  }

  if (top === 'comments' && op.type === 'set' && !existing) {
    const projectId = String(incoming.projectId || '');
    if (!PUBLIC_ID.test(projectId)) return null;
    const project = await readDoc(['projects', projectId]);
    if (project?.published !== true) return null;
    const firstName = cleanText(incoming.firstName, 60);
    const lastName = cleanText(incoming.lastName, 60);
    const content = cleanText(incoming.content, 1500);
    if (!firstName || !lastName || !content) return null;
    if (firstName.length < 2 || lastName.length < 2 || content.length < 3) return null;
    // The role is required: the admin panel classifies comments by it.
    const authorRole = cleanText(incoming.authorRole, 80);
    if (!authorRole) return null;
    return {
      projectId,
      firstName,
      lastName,
      authorRole,
      content,
      published: true,
      createdAt: { __timestampMs: now },
    };
  }

  return null;
}

interface WriteOp {
  type: 'set' | 'update' | 'delete';
  segments: string[];
  data?: DocData;
  merge?: boolean;
}

function parseOps(raw: unknown): WriteOp[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500) return null;
  const ops: WriteOp[] = [];
  for (const item of raw) {
    const op = item as { type?: string; path?: string; data?: unknown; merge?: boolean };
    if (op.type !== 'set' && op.type !== 'update' && op.type !== 'delete') return null;
    const segments = parsePath(String(op.path || ''), 'doc');
    if (!segments) return null;
    if (op.type !== 'delete' && (!op.data || typeof op.data !== 'object' || Array.isArray(op.data))) {
      return null;
    }
    ops.push({
      type: op.type,
      segments,
      data: op.data as DocData | undefined,
      merge: Boolean(op.merge),
    });
  }
  return ops;
}

async function purgePublicSnapshot(): Promise<void> {
  if (!isOnNetlify()) return;
  try {
    await purgeCache({ tags: [PUBLIC_SNAPSHOT_CACHE_TAG] });
  } catch (error) {
    console.warn('public-snapshot purge failed:', error);
  }
}

// ---------------------------------------------------------------------------
// Public snapshot: everything a visitor can see, in one CDN-cached response.
// ---------------------------------------------------------------------------

const SNAPSHOT_COLLECTIONS = [
  'subjects',
  'projects',
  'attachments',
  'reflections',
  'gallery',
  'milestones',
  'subjectRoadmaps',
  'scheduleDocuments',
  'ratings',
  'comments',
];

export async function buildPublicSnapshot() {
  const [site, ...lists] = await Promise.all([
    readDoc(['portfolio', 'site']),
    ...SNAPSHOT_COLLECTIONS.map((c) => listCollection([c])),
  ]);
  const collections: Record<string, StoredDoc[]> = {};
  SNAPSHOT_COLLECTIONS.forEach((name, i) => {
    collections[name] = lists[i].filter((d) =>
      name === 'ratings'
        ? Number(d.data.stars) >= 1 && Number(d.data.stars) <= 5
        : d.data.published === true
    );
  });
  return { version: 1 as const, generatedAt: Date.now(), site, collections };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

type Middleware = (req: Request, res: Response, next: NextFunction) => unknown;

export function registerDataStoreRoutes(app: Express, requireAdminAuth: Middleware): void {
  // Express 4 does not catch rejected promises: answer 500 instead of crashing.
  const wrap =
    (handler: (req: Request, res: Response) => Promise<void>) =>
    (req: Request, res: Response) => {
      handler(req, res).catch((error) => {
        console.error('data store error:', error);
        if (!res.headersSent) res.status(500).json({ error: 'Error de la base de datos.' });
      });
    };

  // Shared copy for public visitors, cached on Netlify's CDN and purged on every write.
  app.get('/api/public-snapshot', wrap(async (_req: Request, res: Response) => {
    try {
      const snapshot = await buildPublicSnapshot();
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader(
        'Netlify-CDN-Cache-Control',
        'public, durable, s-maxage=60, stale-while-revalidate=86400'
      );
      res.setHeader('Netlify-Cache-Tag', PUBLIC_SNAPSHOT_CACHE_TAG);
      res.removeHeader('Pragma');
      res.removeHeader('Expires');
      res.json(snapshot);
    } catch (error) {
      console.error('public-snapshot failed:', error);
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({ error: 'No se pudo cargar el portafolio.' });
    }
  }));

  // Images, addressed by content hash: never change, cache forever.
  app.get('/api/media/:hash', wrap(async (req: Request, res: Response) => {
    const hash = String(req.params.hash || '');
    if (!/^[a-f0-9]{16,64}$/.test(hash)) {
      res.status(400).end();
      return;
    }
    const media = await backend().getBinary(`media/${hash}`);
    if (!media) {
      res.status(404).end();
      return;
    }
    res.removeHeader('Pragma');
    res.removeHeader('Expires');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', media.contentType);
    res.send(media.data);
  }));

  // Read one document.
  app.get('/api/db/doc/*', wrap(async (req: Request, res: Response) => {
    const segments = parsePath(String((req.params as Record<string, string>)[0]), 'doc');
    if (!segments) {
      res.status(400).json({ error: 'Ruta inválida.' });
      return;
    }
    const data = await readDoc(segments);
    if (!data) {
      res.json({ exists: false });
      return;
    }
    if (!(await isAdminRequest(req)) && !(await isPubliclyReadable(segments, data))) {
      res.json({ exists: false });
      return;
    }
    res.json({ exists: true, data });
  }));

  // List a collection (visitors only see what is public).
  app.get('/api/db/list/*', wrap(async (req: Request, res: Response) => {
    const segments = parsePath(String((req.params as Record<string, string>)[0]), 'collection');
    if (!segments) {
      res.status(400).json({ error: 'Ruta inválida.' });
      return;
    }
    const docs = await listCollection(segments);
    if (await isAdminRequest(req)) {
      res.json({ docs });
      return;
    }
    const visible: StoredDoc[] = [];
    for (const d of docs) {
      if (await isPubliclyReadable([...segments, d.id], d.data)) visible.push(d);
    }
    res.json({ docs: visible });
  }));

  // Write documents (one batch). Admin: anything. Visitors: ratings/comments.
  app.post('/api/db/commit', wrap(async (req: Request, res: Response) => {
    const ops = parseOps(req.body?.ops);
    if (!ops) {
      res.status(400).json({ error: 'Operación inválida.' });
      return;
    }
    const admin = await isAdminRequest(req);
    const now = Date.now();
    const kv = backend();

    // Validate and prepare everything first so a batch is all-or-nothing.
    const prepared: Array<{ key: string; value: DocData | null }> = [];
    for (const op of ops) {
      const key = `doc/${op.segments.join('/')}`;
      const existing = (await kv.getJSON(key)) as DocData | null;

      if (!admin) {
        const doc = await validatePublicWrite(op, existing, now);
        if (!doc) {
          res.status(403).json({ error: 'No tenés permiso para esta operación.' });
          return;
        }
        prepared.push({ key, value: doc });
        continue;
      }

      if (op.type === 'delete') {
        prepared.push({ key, value: null });
        continue;
      }
      if (op.type === 'update' && !existing) {
        res.status(404).json({ error: `No existe el documento ${op.segments.join('/')}.` });
        return;
      }
      const incoming = await prepareIncoming(op.data || {}, now);
      const merged = op.type === 'update' || op.merge ? { ...(existing || {}), ...incoming } : incoming;
      prepared.push({ key, value: merged });
    }

    for (const item of prepared) {
      if (item.value === null) await kv.delete(item.key);
      else await kv.setJSON(item.key, item.value);
    }
    await purgePublicSnapshot();
    res.json({ ok: true, count: prepared.length });
  }));

  // Admin: how many documents exist (used by the migration screen).
  app.get('/api/db/stats', requireAdminAuth, wrap(async (_req: Request, res: Response) => {
    const keys = await backend().listKeys('doc/');
    const counts: Record<string, number> = {};
    for (const key of keys) {
      const parts = key.split('/');
      const name = parts.length > 3 ? `${parts[1]}/chunks` : parts[1];
      counts[name] = (counts[name] || 0) + 1;
    }
    res.json({ counts });
  }));

  // Visit counter. One counter per day (Argentina time) under "stats/visits/<date>",
  // outside "doc/" so the database API never exposes or overwrites it.
  // The browser sends one visit per tab session; newVisitor is true the first
  // time that browser visits on that day, so "visitors" counts distinct browsers.
  app.post('/api/visit', wrap(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (await isAdminRequest(req)) {
      res.json({ ok: true, counted: false });
      return;
    }
    const day = visitDayKey(Date.now());
    const key = `stats/visits/${day}`;
    const kv = backend();
    const current = ((await kv.getJSON(key)) as { visits?: number; visitors?: number } | null) || {};
    await kv.setJSON(key, {
      day,
      visits: (Number(current.visits) || 0) + 1,
      visitors: (Number(current.visitors) || 0) + (req.body?.newVisitor === true ? 1 : 0),
    });
    res.json({ ok: true, counted: true });
  }));

  app.get('/api/visits', requireAdminAuth, wrap(async (_req: Request, res: Response) => {
    const kv = backend();
    const keys = await kv.listKeys('stats/visits/');
    const days = (
      await Promise.all(
        keys.map(async (key) => {
          const data = (await kv.getJSON(key)) as { visits?: number; visitors?: number } | null;
          const day = key.slice('stats/visits/'.length);
          if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
          return { day, visits: Number(data.visits) || 0, visitors: Number(data.visitors) || 0 };
        })
      )
    )
      .filter((d): d is { day: string; visits: number; visitors: number } => d !== null)
      .sort((a, b) => a.day.localeCompare(b.day));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ today: visitDayKey(Date.now()), days });
  }));
}

/** Calendar day (YYYY-MM-DD) in Argentina time for a timestamp. */
export function visitDayKey(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}
