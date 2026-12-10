// One-time tools to move the portfolio data into the Netlify database.
//
// 1. importBackupToNetlify: loads a backup JSON exported from the app
//    (everything except the content of uploaded files).
// 2. migrateFromFirestore: copies every document, including the chunks of
//    uploaded files, from the old Firestore database. Needs the admin to be
//    signed in and the Firestore daily quota to be available.
import { firebaseApp } from './firebase';
import { writeRawDocs, type DocumentData } from './db';
import firebaseConfig from '../../firebase-applet-config.json';

const COLLECTIONS = [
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
] as const;

const WITH_CHUNKS = new Set(['attachments', 'subjectRoadmaps', 'scheduleDocuments']);

export interface MigrationResult {
  documents: number;
  chunks: number;
}

function withoutId(item: Record<string, unknown>): DocumentData {
  const { id: _id, createdAtMs, ...rest } = item;
  // Comments in a backup carry createdAtMs instead of a Firestore timestamp.
  if (typeof createdAtMs === 'number') {
    return { ...rest, createdAt: { __timestampMs: createdAtMs } };
  }
  return rest;
}

export async function importBackupToNetlify(backup: Record<string, unknown>): Promise<MigrationResult> {
  const docs: Array<{ path: string; data: DocumentData }> = [];
  if (backup.site && typeof backup.site === 'object') {
    docs.push({ path: 'portfolio/site', data: backup.site as DocumentData });
  }
  for (const name of COLLECTIONS) {
    const items = backup[name];
    if (!Array.isArray(items)) continue;
    for (const item of items as Array<Record<string, unknown>>) {
      const id = String(item?.id || '');
      if (!id) continue;
      docs.push({ path: `${name}/${id}`, data: withoutId(item) });
    }
  }
  await writeRawDocs(docs);
  return { documents: docs.length, chunks: 0 };
}

// Firestore Timestamp -> { __timestampMs } (the format the Netlify database uses).
function toPlain(value: unknown): unknown {
  if (value && typeof value === 'object') {
    const maybeTs = value as { toMillis?: () => number };
    if (typeof maybeTs.toMillis === 'function') return { __timestampMs: maybeTs.toMillis() };
    if (Array.isArray(value)) return value.map(toPlain);
    const out: DocumentData = {};
    for (const [k, v] of Object.entries(value as DocumentData)) out[k] = toPlain(v);
    return out;
  }
  return value;
}

export async function migrateFromFirestore(
  onProgress?: (message: string) => void
): Promise<MigrationResult> {
  // Loaded only here so the rest of the app does not ship Firestore.
  const { collection, doc, getDoc, getDocs, getFirestore } = await import('firebase/firestore');
  const firestore = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

  const docs: Array<{ path: string; data: DocumentData }> = [];
  let chunks = 0;

  onProgress?.('Leyendo perfil…');
  const site = await getDoc(doc(firestore, 'portfolio', 'site'));
  if (site.exists()) docs.push({ path: 'portfolio/site', data: toPlain(site.data()) as DocumentData });

  for (const name of COLLECTIONS) {
    onProgress?.(`Leyendo ${name}…`);
    const snap = await getDocs(collection(firestore, name));
    for (const d of snap.docs) {
      docs.push({ path: `${name}/${d.id}`, data: toPlain(d.data()) as DocumentData });
      if (WITH_CHUNKS.has(name)) {
        const chunkSnap = await getDocs(collection(firestore, name, d.id, 'chunks'));
        for (const c of chunkSnap.docs) {
          docs.push({ path: `${name}/${d.id}/chunks/${c.id}`, data: toPlain(c.data()) as DocumentData });
          chunks += 1;
        }
      }
    }
  }

  onProgress?.(`Guardando ${docs.length} documentos en Netlify…`);
  await writeRawDocs(docs);
  return { documents: docs.length - chunks, chunks };
}

export async function fetchDatabaseStats(authHeader: string): Promise<Record<string, number>> {
  const response = await fetch('/api/db/stats', { headers: { Authorization: authHeader } });
  if (!response.ok) return {};
  const body = (await response.json()) as { counts?: Record<string, number> };
  return body.counts || {};
}

const FILE_PARENTS = ['attachments', 'subjectRoadmaps', 'scheduleDocuments'] as const;

export interface RestoreFilesResult {
  restored: string[];
  unmatched: string[];
}

/**
 * Re-uploads the content of files whose data was not in the backup, matching
 * each chosen file to its record by file name. Records keep their ids, so
 * links from works, subjects and the schedule keep working.
 */
export async function restoreFilesToNetlify(files: File[]): Promise<RestoreFilesResult> {
  const { getDocs, collection, db, updateDoc, doc } = await import('./db');
  const { fileToBase64, splitBase64IntoChunks } = await import('./fileUtils');

  const byName = new Map<string, { parent: string; id: string; published: boolean }>();
  for (const parent of FILE_PARENTS) {
    const snap = await getDocs(collection(db, parent));
    for (const d of snap.docs) {
      const data = d.data();
      const name = String(data.fileName || '').normalize('NFC').trim().toLowerCase();
      if (name) byName.set(name, { parent, id: d.id, published: data.published === true });
    }
  }

  const restored: string[] = [];
  const unmatched: string[] = [];
  for (const file of files) {
    const target = byName.get(file.name.normalize('NFC').trim().toLowerCase());
    if (!target) {
      unmatched.push(file.name);
      continue;
    }
    const chunks = splitBase64IntoChunks(await fileToBase64(file));
    await writeRawDocs(
      chunks.map((data, index) => ({
        path: `${target.parent}/${target.id}/chunks/chunk_${String(index).padStart(2, '0')}`,
        data: { index, data, published: target.published, createdAt: { __serverTimestamp: true } },
      }))
    );
    await updateDoc(doc(db, target.parent, target.id), {
      sizeBytes: file.size,
      chunkCount: chunks.length,
    });
    restored.push(file.name);
  }
  return { restored, unmatched };
}
