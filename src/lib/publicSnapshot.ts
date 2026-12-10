// Browser side of the public snapshot (see server/publicSnapshot.ts).
import { auth } from './firebase';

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

// The server sends Firestore Timestamps as { __timestampMs }. Turn them back
// into objects with toMillis(), which is what the Firestore mappers expect.
function reviveTimestamps(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(reviveTimestamps);
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.__timestampMs === 'number') {
      const ms = record.__timestampMs;
      return { toMillis: () => ms };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      out[k] = reviveTimestamps(v);
    }
    return out;
  }
  return value;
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

let refreshTimer: number | null = null;

/**
 * Asks the server to drop the cached public snapshot so visitors see the
 * admin's latest edits. Several edits in a row trigger one refresh.
 */
export function requestPublicSnapshotRefresh(): void {
  if (refreshTimer !== null) {
    window.clearTimeout(refreshTimer);
  }
  refreshTimer = window.setTimeout(async () => {
    refreshTimer = null;
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    try {
      const token = await currentUser.getIdToken();
      await fetch('/api/public-snapshot/purge', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // The snapshot also refreshes on its own within an hour.
    }
  }, 3000);
}
