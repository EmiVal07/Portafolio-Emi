// Small Firestore-compatible client for the portfolio database on Netlify.
//
// The app was written against Firestore. The data now lives in Netlify Blobs
// behind /api/db (server/dataStore.ts), and this module exposes the handful of
// Firestore functions the app uses (collection, doc, query, where, limit,
// getDocs, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, serverTimestamp)
// with the same shapes, so the rest of the code did not have to change.
import { auth } from './firebase';

export interface DbHandle {
  readonly kind: 'netlify-db';
}

export const db: DbHandle = { kind: 'netlify-db' };

export interface CollectionReference {
  readonly type: 'collection';
  readonly path: string;
  readonly id: string;
}

export interface DocumentReference {
  readonly type: 'document';
  readonly path: string;
  readonly id: string;
}

type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in';

interface WhereConstraint {
  readonly kind: 'where';
  readonly field: string;
  readonly op: WhereOp;
  readonly value: unknown;
}

interface LimitConstraint {
  readonly kind: 'limit';
  readonly count: number;
}

type QueryConstraint = WhereConstraint | LimitConstraint;

export interface Query {
  readonly type: 'query';
  readonly collection: CollectionReference;
  readonly constraints: QueryConstraint[];
}

export type DocumentData = Record<string, unknown>;

export interface QueryDocumentSnapshot {
  readonly id: string;
  readonly ref: DocumentReference;
  data(): DocumentData;
}

export interface QuerySnapshot {
  readonly docs: QueryDocumentSnapshot[];
  readonly empty: boolean;
  readonly size: number;
}

export interface DocumentSnapshot {
  readonly id: string;
  readonly ref: DocumentReference;
  exists(): boolean;
  data(): DocumentData | undefined;
}

// ---------------------------------------------------------------------------
// References and queries
// ---------------------------------------------------------------------------

function joinPath(segments: string[]): string {
  return segments
    .flatMap((s) => String(s).split('/'))
    .filter(Boolean)
    .join('/');
}

export function collection(
  parent: DbHandle | DocumentReference,
  ...segments: string[]
): CollectionReference {
  const base = 'type' in parent ? [parent.path] : [];
  const path = joinPath([...base, ...segments]);
  return { type: 'collection', path, id: path.split('/').pop() || '' };
}

function autoId(): string {
  const bytes = new Uint8Array(15);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

export function doc(
  parent: DbHandle | CollectionReference,
  ...segments: string[]
): DocumentReference {
  const base = 'type' in parent ? [parent.path] : [];
  const parts = [...base, ...segments];
  if ('type' in parent && segments.length === 0) parts.push(autoId());
  const path = joinPath(parts);
  return { type: 'document', path, id: path.split('/').pop() || '' };
}

export function where(field: string, op: WhereOp, value: unknown): WhereConstraint {
  return { kind: 'where', field, op, value };
}

export function limit(count: number): LimitConstraint {
  return { kind: 'limit', count };
}

export function query(source: CollectionReference, ...constraints: QueryConstraint[]): Query {
  return { type: 'query', collection: source, constraints };
}

export function serverTimestamp(): DocumentData {
  return { __serverTimestamp: true };
}

// ---------------------------------------------------------------------------
// Network
// ---------------------------------------------------------------------------

async function authHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) return {};
  try {
    return { Authorization: `Bearer ${await user.getIdToken()}` };
  } catch {
    return {};
  }
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(await authHeaders()),
      ...(init.headers || {}),
    },
  });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(body?.error || `Error ${response.status} al acceder a la base de datos.`);
  }
  return body;
}

// The server stores timestamps as { __timestampMs }; give them the
// Timestamp methods the app calls (toMillis, toDate).
export function reviveTimestamps(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reviveTimestamps);
  if (value && typeof value === 'object') {
    const record = value as DocumentData;
    if (typeof record.__timestampMs === 'number') {
      const ms = record.__timestampMs;
      return { toMillis: () => ms, toDate: () => new Date(ms), seconds: Math.floor(ms / 1000) };
    }
    const out: DocumentData = {};
    for (const [k, v] of Object.entries(record)) out[k] = reviveTimestamps(v);
    return out;
  }
  return value;
}

function makeDocSnapshot(collectionPath: string, id: string, data: DocumentData): QueryDocumentSnapshot {
  const revived = reviveTimestamps(data) as DocumentData;
  const ref: DocumentReference = { type: 'document', path: `${collectionPath}/${id}`, id };
  return { id, ref, data: () => revived };
}

function compare(actual: unknown, op: WhereOp, expected: unknown): boolean {
  switch (op) {
    case '==':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case '<':
      return (actual as number) < (expected as number);
    case '<=':
      return (actual as number) <= (expected as number);
    case '>':
      return (actual as number) > (expected as number);
    case '>=':
      return (actual as number) >= (expected as number);
    case 'in':
      return Array.isArray(expected) && expected.includes(actual);
    default:
      return false;
  }
}

export async function getDocs(source: Query | CollectionReference): Promise<QuerySnapshot> {
  const q = source.type === 'query' ? source : query(source);
  const { docs } = await request<{ docs: Array<{ id: string; data: DocumentData }> }>(
    `/api/db/list/${q.collection.path}`
  );
  let rows = docs;
  let max = Infinity;
  for (const c of q.constraints) {
    if (c.kind === 'where') rows = rows.filter((d) => compare(d.data[c.field], c.op, c.value));
    else max = Math.min(max, c.count);
  }
  const snapshots = rows
    .slice(0, max)
    .map((d) => makeDocSnapshot(q.collection.path, d.id, d.data));
  return { docs: snapshots, empty: snapshots.length === 0, size: snapshots.length };
}

export async function getDoc(ref: DocumentReference): Promise<DocumentSnapshot> {
  const result = await request<{ exists: boolean; data?: DocumentData }>(`/api/db/doc/${ref.path}`);
  const data = result.exists && result.data ? (reviveTimestamps(result.data) as DocumentData) : undefined;
  return { id: ref.id, ref, exists: () => Boolean(data), data: () => data };
}

// Firestore's local cache does not exist here: callers already treat a
// thrown error as "not cached" and go to the server.
export async function getDocsFromCache(_source: Query | CollectionReference): Promise<QuerySnapshot> {
  throw new Error('cache-miss');
}

export async function getDocFromCache(_ref: DocumentReference): Promise<DocumentSnapshot> {
  throw new Error('cache-miss');
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

interface WriteOp {
  type: 'set' | 'update' | 'delete';
  path: string;
  data?: DocumentData;
  merge?: boolean;
}

// Netlify Functions accept requests up to 6 MB; keep each batch well below.
const MAX_BATCH_BYTES = 4 * 1024 * 1024;

async function commitOps(ops: WriteOp[]): Promise<void> {
  let current: WriteOp[] = [];
  let currentBytes = 0;
  const flush = async () => {
    if (current.length === 0) return;
    await request('/api/db/commit', { method: 'POST', body: JSON.stringify({ ops: current }) });
    current = [];
    currentBytes = 0;
  };
  for (const op of ops) {
    const size = JSON.stringify(op).length;
    if (current.length > 0 && (currentBytes + size > MAX_BATCH_BYTES || current.length >= 400)) {
      await flush();
    }
    current.push(op);
    currentBytes += size;
  }
  await flush();
}

/** Writes whole documents as-is (used by the migration tools). */
export async function writeRawDocs(docs: Array<{ path: string; data: DocumentData }>): Promise<void> {
  await commitOps(docs.map((d) => ({ type: 'set', path: d.path, data: d.data })));
}

export async function setDoc(
  ref: DocumentReference,
  data: DocumentData,
  options?: { merge?: boolean }
): Promise<void> {
  await commitOps([{ type: 'set', path: ref.path, data, merge: Boolean(options?.merge) }]);
}

export async function updateDoc(ref: DocumentReference, data: DocumentData): Promise<void> {
  await commitOps([{ type: 'update', path: ref.path, data }]);
}

export async function deleteDoc(ref: DocumentReference): Promise<void> {
  await commitOps([{ type: 'delete', path: ref.path }]);
}

export interface WriteBatch {
  set(ref: DocumentReference, data: DocumentData, options?: { merge?: boolean }): WriteBatch;
  update(ref: DocumentReference, data: DocumentData): WriteBatch;
  delete(ref: DocumentReference): WriteBatch;
  commit(): Promise<void>;
}

export function writeBatch(_db: DbHandle): WriteBatch {
  const ops: WriteOp[] = [];
  const batch: WriteBatch = {
    set(ref, data, options) {
      ops.push({ type: 'set', path: ref.path, data, merge: Boolean(options?.merge) });
      return batch;
    },
    update(ref, data) {
      ops.push({ type: 'update', path: ref.path, data });
      return batch;
    },
    delete(ref) {
      ops.push({ type: 'delete', path: ref.path });
      return batch;
    },
    commit() {
      return commitOps(ops);
    },
  };
  return batch;
}
