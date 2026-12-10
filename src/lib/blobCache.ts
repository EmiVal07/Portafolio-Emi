const CACHE_NAME = 'portfolio-doc-blobs-v1';
const memoryBlobCache = new Map<string, Blob>();

function buildCacheRequestUrl(cacheKey: string): string {
  return `https://portfolio-local-cache.invalid/${encodeURIComponent(cacheKey)}`;
}

export async function getCachedDocumentBlob(cacheKey: string): Promise<Blob | null> {
  const inMem = memoryBlobCache.get(cacheKey);
  if (inMem) {
    return inMem;
  }

  if (typeof window === 'undefined' || !('caches' in window)) {
    return null;
  }

  try {
    const cache = await window.caches.open(CACHE_NAME);
    const match = await cache.match(buildCacheRequestUrl(cacheKey));
    if (!match) return null;
    const blob = await match.blob();
    if (blob.size > 0) {
      memoryBlobCache.set(cacheKey, blob);
      return blob;
    }
  } catch {
    // Ignore Cache API access errors in restricted contexts
  }

  return null;
}

export async function setCachedDocumentBlob(
  cacheKey: string,
  blob: Blob,
  mimeType: string
): Promise<void> {
  if (!blob || blob.size === 0) return;
  memoryBlobCache.set(cacheKey, blob);

  if (typeof window === 'undefined' || !('caches' in window)) {
    return;
  }

  try {
    const cache = await window.caches.open(CACHE_NAME);
    const response = new Response(blob, {
      headers: {
        'Content-Type': mimeType || blob.type || 'application/octet-stream',
        'X-Cached-At': String(Date.now()),
      },
    });
    await cache.put(buildCacheRequestUrl(cacheKey), response);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export async function deleteCachedDocumentBlob(cacheKey: string): Promise<void> {
  memoryBlobCache.delete(cacheKey);
  if (typeof window === 'undefined' || !('caches' in window)) {
    return;
  }
  try {
    const cache = await window.caches.open(CACHE_NAME);
    await cache.delete(buildCacheRequestUrl(cacheKey));
  } catch {
    // Ignore Cache API errors
  }
}
