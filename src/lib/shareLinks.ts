import { PedagogicalProject, Subject } from '../types/portfolio';

export interface ProjectShareLinks {
  homeUrl: string;
  activityUrl: string;
  combinedMessage: string;
  plainTextMessage: string;
  htmlMessage: string;
}

export type ShareTokenType =
  | 'text'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'underline'
  | 'code'
  | 'link';

export interface ShareToken {
  type: ShareTokenType;
  value: string;
}

export const SHARE_PLACEHOLDERS = [
  {
    token: '{{LINK_TRABAJO}}',
    label: 'Link del trabajo',
    shortLabel: 'Link trabajo',
    isLink: true,
  },
  {
    token: '{{LINK_PORTAFOLIO}}',
    label: 'Link del portafolio',
    shortLabel: 'Link portafolio',
    isLink: true,
  },
  {
    token: '{{TITULO}}',
    label: 'Título del trabajo',
    shortLabel: 'Título',
    isLink: false,
  },
  {
    token: '{{CODIGO}}',
    label: 'Código del trabajo',
    shortLabel: 'Código',
    isLink: false,
  },
  {
    token: '{{MATERIA}}',
    label: 'Nombre de la materia',
    shortLabel: 'Materia',
    isLink: false,
  },
] as const;

export const DEFAULT_SHARE_MESSAGE_TEMPLATE = [
  '*Trabajo práctico:* {{CODIGO}} — {{TITULO}}',
  '*Materia:* {{MATERIA}}',
  '',
  '• *Enlace directo a esta actividad:*',
  '{{LINK_TRABAJO}}',
  '',
  '• *Enlace a la página principal del portafolio:*',
  '{{LINK_PORTAFOLIO}}',
].join('\n');

export function isUsingDevPreviewOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return /^https:\/\/ais-dev-/i.test(window.location.origin);
}

export function getPublicBaseOrigin(): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin.replace(/\/+$/, '');
  // AI Studio preview runs on private ais-dev-* hosts (owner-only).
  // Automatically generate shareable links using the public ais-pre-* Shared App URL.
  if (/^https:\/\/ais-dev-/i.test(origin)) {
    return origin.replace(/^https:\/\/ais-dev-/i, 'https://ais-pre-');
  }
  return origin;
}

export function resolveShareTemplateText(
  template: string | undefined,
  vars: {
    activityUrl: string;
    homeUrl: string;
    title: string;
    code: string;
    subjectName: string;
    brandName: string;
  }
): string {
  const source =
    typeof template === 'string' && template.trim().length > 0
      ? template
      : DEFAULT_SHARE_MESSAGE_TEMPLATE;

  // Unwrap accidental inline formatting markers (*, _, ~, ++, `) hugging link placeholders
  // so messaging apps never attach trailing symbols to the URL and break the link.
  const unwrapped = source
    .replace(
      /(?:\*{1,2}|_|~|\+\+|`)\s*(\{\{\s*(?:LINK_TRABAJO|LINK_PORTAFOLIO)\s*\}\})\s*(?:\*{1,2}|_|~|\+\+|`)/gi,
      '$1'
    );

  return unwrapped
    .replace(/\{\{\s*LINK_TRABAJO\s*\}\}/gi, vars.activityUrl)
    .replace(/\{\{\s*LINK_PORTAFOLIO\s*\}\}/gi, vars.homeUrl)
    .replace(/\{\{\s*TITULO\s*\}\}/gi, vars.title)
    .replace(/\{\{\s*CODIGO\s*\}\}/gi, vars.code)
    .replace(/\{\{\s*MATERIA\s*\}\}/gi, vars.subjectName || 'Portafolio Pedagógico')
    .replace(/\{\{\s*PORTAFOLIO\s*\}\}/gi, vars.brandName || 'Portafolio Pedagógico');
}

// Tokenizes a single line safely into URLs and inline formatting (*bold*, _italic_, ~strike~, ++underline++, `code`)
// URLs are matched first without consuming formatting markers so underscores inside IDs stay intact.
export function tokenizeShareLine(line: string): ShareToken[] {
  const tokens: ShareToken[] = [];
  const pattern =
    /(https?:\/\/[^\s*`~<>[\]()]+)|(\*[^*\n]+\*)|(\+\+[^+\n]+\+\+)|(_[^_\n]+_)|(~[^~\n]+~)|(`[^`\n]+`)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: line.slice(lastIndex, match.index) });
    }

    const [full, urlMatch, boldMatch, underlineMatch, italicMatch, strikeMatch, codeMatch] = match;
    if (urlMatch) {
      const cleanUrl = urlMatch.replace(/[.,;:!?]+$/, '');
      const trailingPunct = urlMatch.slice(cleanUrl.length);
      tokens.push({ type: 'link', value: cleanUrl });
      if (trailingPunct) {
        tokens.push({ type: 'text', value: trailingPunct });
      }
    } else if (boldMatch && boldMatch.length > 2) {
      tokens.push({ type: 'bold', value: boldMatch.slice(1, -1) });
    } else if (underlineMatch && underlineMatch.length > 4) {
      tokens.push({ type: 'underline', value: underlineMatch.slice(2, -2) });
    } else if (italicMatch && italicMatch.length > 2) {
      tokens.push({ type: 'italic', value: italicMatch.slice(1, -1) });
    } else if (strikeMatch && strikeMatch.length > 2) {
      tokens.push({ type: 'strike', value: strikeMatch.slice(1, -1) });
    } else if (codeMatch && codeMatch.length > 2) {
      tokens.push({ type: 'code', value: codeMatch.slice(1, -1) });
    } else {
      tokens.push({ type: 'text', value: full });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    tokens.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return tokens;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Converts formatted message to WhatsApp-compatible plain text
// Keeps *bold*, _italic_, ~strike~, `code`, and removes ++ around underline cleanly
export function toPlainTextShareMessage(resolvedText: string): string {
  return resolvedText
    .split('\n')
    .map((line) =>
      tokenizeShareLine(line)
        .map((tok) => {
          switch (tok.type) {
            case 'bold':
              return `*${tok.value}*`;
            case 'italic':
              return `_${tok.value}_`;
            case 'strike':
              return `~${tok.value}~`;
            case 'code':
              return `\`${tok.value}\``;
            case 'underline':
              return tok.value;
            default:
              return tok.value;
          }
        })
        .join('')
    )
    .join('\n');
}

// Converts formatted message to safe escaped HTML for rich-text targets (Gmail, Moodle, Classroom, Word, Google Docs)
export function toHtmlShareMessage(resolvedText: string): string {
  const htmlLines = resolvedText.split('\n').map((line) => {
    const tokens = tokenizeShareLine(line);
    if (tokens.length === 0) return '<br>';
    return tokens
      .map((tok) => {
        const safe = escapeHtml(tok.value);
        switch (tok.type) {
          case 'bold':
            return `<strong>${safe}</strong>`;
          case 'italic':
            return `<em>${safe}</em>`;
          case 'strike':
            return `<s>${safe}</s>`;
          case 'underline':
            return `<u>${safe}</u>`;
          case 'code':
            return `<code style="font-family:monospace;background:#f4f4f5;padding:1px 4px;border-radius:3px;">${safe}</code>`;
          case 'link':
            return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`;
          default:
            return safe;
        }
      })
      .join('');
  });

  return `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.5;">${htmlLines.join('<br>')}</div>`;
}

export function buildProjectShareLinks(
  project: PedagogicalProject,
  subject?: Subject | null,
  brandName?: string,
  customTemplate?: string
): ProjectShareLinks {
  const origin = getPublicBaseOrigin();
  const homeUrl = `${origin}/`;
  const activityUrl = `${origin}/?trabajo=${encodeURIComponent(project.id)}`;

  const resolved = resolveShareTemplateText(customTemplate, {
    activityUrl,
    homeUrl,
    title: project.title,
    code: project.code,
    subjectName: subject?.name || '',
    brandName: brandName || '',
  });

  return {
    homeUrl,
    activityUrl,
    combinedMessage: resolved,
    plainTextMessage: toPlainTextShareMessage(resolved),
    htmlMessage: toHtmlShareMessage(resolved),
  };
}

export async function copyFormattedMessageToClipboard(
  plainText: string,
  htmlText: string
): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      const item = new ClipboardItem({
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
        'text/html': new Blob([htmlText], { type: 'text/html' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // Fall back to plain text clipboard below
    }
  }

  return copyTextToClipboard(plainText);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted iframe contexts
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
