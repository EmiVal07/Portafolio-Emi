import React, { useEffect, useState } from 'react';
import { Download, FileText, Loader2, ZoomIn, ZoomOut } from 'lucide-react';

interface WordDocumentViewerProps {
  docBlob: Blob | null;
  fileName: string;
  fileMeta?: string;
  isLoadingSource?: boolean;
  sourceError?: string | null;
  onDownload?: () => void;
  isDownloading?: boolean;
}

const SAFE_LINK = /^(https?:|mailto:|#)/i;

/**
 * Word files can carry links and markup we do not want to run on the page.
 * Keep only plain document content: no scripts, no event handlers, no
 * javascript: links, and images only as embedded data.
 */
function sanitizeDocumentHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  root.querySelectorAll('script, style, iframe, object, embed, form, link, meta').forEach((el) =>
    el.remove()
  );

  root.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcset') {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || '';
      if (!SAFE_LINK.test(href.trim())) {
        el.removeAttribute('href');
      } else if (!href.startsWith('#')) {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
      }
    }
    if (el.tagName === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (!src.startsWith('data:image/')) {
        el.remove();
      } else {
        el.setAttribute('loading', 'lazy');
        el.setAttribute('alt', el.getAttribute('alt') || 'Imagen del documento');
      }
    }
  });

  return root.innerHTML;
}

async function convertWordToHtml(blob: Blob): Promise<string> {
  const mammoth = await import('mammoth');
  const arrayBuffer = await blob.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer });
  return sanitizeDocumentHtml(result.value || '');
}

export const WordDocumentViewer: React.FC<WordDocumentViewerProps> = ({
  docBlob,
  fileName,
  fileMeta,
  isLoadingSource = false,
  sourceError = null,
  onDownload,
  isDownloading = false,
}) => {
  const [html, setHtml] = useState('');
  const [isConverting, setIsConverting] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setHtml('');
    setConvertError(null);
    if (!docBlob) {
      setIsConverting(false);
      return;
    }
    setIsConverting(true);
    convertWordToHtml(docBlob)
      .then((value) => {
        if (cancelled) return;
        if (!value.trim()) {
          setConvertError('El documento Word no tiene texto para mostrar.');
        }
        setHtml(value);
      })
      .catch(() => {
        if (!cancelled) {
          setConvertError(
            'No se pudo mostrar este archivo Word en pantalla. Podés descargarlo para leerlo.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsConverting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [docBlob]);

  const isLoading = isLoadingSource || isConverting;
  const error = sourceError || convertError;

  return (
    <div className="bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden flex flex-col">
      <div className="px-4 sm:px-5 py-3 bg-zinc-100/90 dark:bg-[#191920] border-b border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-sky-500 shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {fileName}
          </span>
          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
            · Word
          </span>
          {fileMeta && (
            <span className="hidden md:inline font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
              · {fileMeta}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            className="hidden sm:inline-flex items-center bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg overflow-hidden"
            aria-label="Tamaño del texto"
          >
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.8, +(z - 0.1).toFixed(2)))}
              disabled={zoom <= 0.8 || isLoading}
              aria-label="Achicar texto"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-200 tabular-nums select-none">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(2)))}
              disabled={zoom >= 1.6 || isLoading}
              aria-label="Agrandar texto"
              className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-40 cursor-pointer transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              disabled={isDownloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white disabled:opacity-60 cursor-pointer transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloading ? 'Descargando...' : 'Descargar'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-zinc-200/70 dark:bg-[#0E0E12] p-3 sm:p-6 max-h-[80vh] overflow-y-auto">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-zinc-500 dark:text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
            <span>Cargando documento Word...</span>
          </div>
        ) : error && !html ? (
          <p className="py-12 text-center text-sm text-zinc-600 dark:text-zinc-300">{error}</p>
        ) : (
          <article
            className="word-doc mx-auto max-w-[820px] bg-white text-zinc-900 shadow-md rounded-sm px-5 py-7 sm:px-12 sm:py-12"
            style={{ fontSize: `${zoom}rem` }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </div>
    </div>
  );
};
