export interface ProfileEntry {
  title: string;
  period: string;
  description: string;
}

export function parseProfileEntries(raw: string): ProfileEntry[] {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length >= 3) {
        return {
          title: parts[0],
          period: parts[1],
          description: parts.slice(2).join(' — '),
        };
      }
      if (parts.length === 2) {
        return {
          title: parts[0],
          period: '',
          description: parts[1],
        };
      }
      return {
        title: parts[0],
        period: '',
        description: '',
      };
    });
}

function cleanSegment(val: string): string {
  return (val || '').replace(/[\r\n|]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function serializeProfileEntries(entries: ProfileEntry[]): string {
  return entries
    .map((entry) => {
      const title = cleanSegment(entry.title);
      const period = cleanSegment(entry.period);
      const description = cleanSegment(entry.description);
      if (!title && !period && !description) return '';
      return `${title} | ${period} | ${description}`;
    })
    .filter(Boolean)
    .join('\n');
}

export function sanitizeExternalUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/.test(trimmed)
      ? `https://${trimmed}`
      : '';
  if (!withScheme) return '';
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export function formatDisplayHost(url: string): string {
  const clean = sanitizeExternalUrl(url);
  if (!clean) return '';
  return clean.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}
