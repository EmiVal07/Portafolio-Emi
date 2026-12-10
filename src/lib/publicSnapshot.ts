// Browser side of the public snapshot (see server/dataStore.ts): one shared,
// CDN-cached JSON with everything a public visitor can see. The server
// refreshes it automatically after every change made from /admin.
import { reviveTimestamps } from './db';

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

/** Returns the shared public snapshot, or null if it is not available. */
export async function fetchPublicSnapshot(): Promise<PublicSnapshot | null> {
  try {
    const response = await fetch('/api/public-snapshot');
    if (!response.ok) return null;
    const raw = (await response.json()) as PublicSnapshot;
    if (raw?.version !== 1 || !raw.collections) return null;
    return reviveTimestamps(raw) as PublicSnapshot;
  } catch {
    return null;
  }
}
