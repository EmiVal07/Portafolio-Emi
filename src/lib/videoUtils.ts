export type VideoProvider = 'youtube' | 'drive';

export interface ParsedVideoLink {
  valid: boolean;
  provider?: VideoProvider;
  providerLabel?: string;
  embedUrl?: string;
  originalUrl?: string;
  error?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;
const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,80}$/;

/**
 * Strictly parses a user-supplied video URL and returns a safe, allowlisted
 * iframe embed URL for YouTube or Google Drive (HTTPS only).
 * Rejects any non-HTTPS scheme or unrecognized host to prevent unsafe embedding.
 */
export function parseEmbeddableVideoUrl(rawInput: string | undefined | null): ParsedVideoLink {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { valid: false };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Ingresá un enlace completo que comience con https:// (YouTube o Google Drive).',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'El enlace del video debe comenzar con https:// por seguridad.',
    };
  }

  const host = parsed.hostname.toLowerCase();

  // 1. YouTube (youtube.com, www.youtube.com, m.youtube.com, youtu.be, youtube-nocookie.com)
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'www.youtube-nocookie.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else if (
      parsed.pathname.startsWith('/embed/') ||
      parsed.pathname.startsWith('/shorts/') ||
      parsed.pathname.startsWith('/live/')
    ) {
      videoId = parsed.pathname.split('/').filter(Boolean)[1] || '';
    }

    if (YOUTUBE_ID_RE.test(videoId)) {
      return {
        valid: true,
        provider: 'youtube',
        providerLabel: 'YouTube',
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
        originalUrl: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }

    return {
      valid: false,
      error: 'No se pudo identificar el video de YouTube. Pegá el enlace directo del video.',
    };
  }

  // 2. Google Drive (drive.google.com/file/d/<id>/view, /preview, /open?id=<id>, /uc?id=<id>)
  if (host === 'drive.google.com') {
    let fileId = '';
    const fileMatch = parsed.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]{10,80})(?:\/|$)/);
    if (fileMatch) {
      fileId = fileMatch[1];
    } else if (parsed.pathname === '/open' || parsed.pathname === '/uc') {
      fileId = parsed.searchParams.get('id') || '';
    }

    if (DRIVE_ID_RE.test(fileId)) {
      return {
        valid: true,
        provider: 'drive',
        providerLabel: 'Google Drive',
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        originalUrl: `https://drive.google.com/file/d/${fileId}/view`,
      };
    }

    return {
      valid: false,
      error:
        'Enlace de Google Drive no reconocido. Abrí el video en Drive, tocá “Compartir” y pegá el enlace del archivo.',
    };
  }

  return {
    valid: false,
    error: 'Solo se admiten enlaces de YouTube o Google Drive.',
  };
}

/**
 * Sanitizes a video URL before persisting to Firestore:
 * returns normalized HTTPS URL if valid, or empty string if blank/invalid.
 */
export function sanitizeStoredVideoUrl(rawInput: string | undefined | null, maxLen = 500): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';
  const parsed = parseEmbeddableVideoUrl(trimmed);
  if (!parsed.valid || !parsed.originalUrl) return '';
  return parsed.originalUrl.slice(0, maxLen);
}
