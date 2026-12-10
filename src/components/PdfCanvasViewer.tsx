import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  Download,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

// Set worker source to reliable unpkg CDN matching standard pdfjs version
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

interface PdfCanvasViewerProps {
  pdfBlob?: Blob | null;
  pdfUrl?: string | null;
  fileName: string;
  fileMeta?: string;
  isLoadingSource?: boolean;
  sourceError?: string | null;
  onDownload?: () => void;
  isDownloading?: boolean;
  defaultExpanded?: boolean;
  hideExpandToggle?: boolean;
  containerClassName?: string;
  scrollAreaClassName?: string;
}

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  targetWidth: number;
  zoom: number;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  targetWidth,
  zoom,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      setRendering(true);
      setPageError(null);
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const safeContainerWidth = Math.max(280, targetWidth - 32);
        const fitScale = safeContainerWidth / baseViewport.width;
        const effectiveScale = Math.max(0.5, Math.min(3.5, fitScale * zoom));
        const viewport = page.getViewport({ scale: effectiveScale });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
        if (!cancelled) {
          setRendering(false);
        }
      } catch (err: unknown) {
        const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
        if (cancelled || name === 'RenderingCancelledException') return;
        setPageError('No se pudo renderizar esta página.');
        setRendering(false);
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancellation error
        }
      }
    };
  }, [pdfDoc, pageNumber, targetWidth, zoom]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative bg-white rounded-lg shadow-sm border border-zinc-200 dark:border-[#2C2C36] overflow-hidden max-w-full">
        <canvas ref={canvasRef} className="block max-w-full h-auto" />
        {rendering && !pageError && (
          <div className="absolute inset-0 bg-white/80 dark:bg-zinc-900/70 flex items-center justify-center min-h-[260px] min-w-[240px]">
            <Loader2 className="w-5 h-5 text-orange-500 animate-spin" />
          </div>
        )}
        {pageError && (
          <div className="p-6 text-xs text-zinc-600 dark:text-zinc-400 text-center">
            {pageError}
          </div>
        )}
      </div>
      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
        Página {pageNumber}
      </span>
    </div>
  );
};

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  pdfBlob = null,
  pdfUrl = null,
  fileName,
  fileMeta,
  isLoadingSource = false,
  sourceError = null,
  onDownload,
  isDownloading = false,
  defaultExpanded = false,
  hideExpandToggle = false,
  containerClassName = '',
  scrollAreaClassName,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [containerWidth, setContainerWidth] = useState(720);
  const [openInTabUrl, setOpenInTabUrl] = useState<string | null>(null);
  const [viewerMode, setViewerMode] = useState<'canvas' | 'iframe'>('canvas');

  // Maintain a browser-openable blob URL (or static URL) for "Abrir en pestaña" and iframe viewer
  useEffect(() => {
    if (pdfBlob) {
      const objectUrl = URL.createObjectURL(pdfBlob);
      setOpenInTabUrl(objectUrl);
      return () => {
        URL.revokeObjectURL(objectUrl);
      };
    }
    setOpenInTabUrl(pdfUrl || null);
    return undefined;
  }, [pdfBlob, pdfUrl]);

  // Track viewport width of scroll container for responsive fit-width rendering
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 120) {
        setContainerWidth(w);
      }
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Load PDF document from Blob bytes or URL using pdfjs-dist
  useEffect(() => {
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let activeDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const loadPdf = async () => {
      if (!pdfBlob && !pdfUrl) {
        setPdfDoc(null);
        setNumPages(0);
        setParseError(null);
        setIsParsing(false);
        return;
      }

      setIsParsing(true);
      setParseError(null);
      setPdfDoc(null);
      setNumPages(0);

      try {
        if (pdfBlob) {
          const buffer = await pdfBlob.arrayBuffer();
          if (cancelled) return;
          loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        } else if (pdfUrl) {
          loadingTask = pdfjsLib.getDocument({ url: pdfUrl });
        } else {
          return;
        }

        const doc = await loadingTask.promise;
        if (cancelled) {
          void doc.cleanup().catch(() => {});
          return;
        }
        activeDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setParseError(
            err instanceof Error
              ? 'No se pudo mostrar el PDF en el visor interactivo. Cambiando al visor nativo...'
              : 'No se pudo cargar el documento PDF.'
          );
          setViewerMode('iframe');
        }
      } finally {
        if (!cancelled) {
          setIsParsing(false);
        }
      }
    };

    void loadPdf();

    return () => {
      cancelled = true;
      if (activeDoc) {
        void activeDoc.cleanup().catch(() => {});
      }
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {});
      }
    };
  }, [pdfBlob, pdfUrl]);

  const effectiveError = sourceError || parseError;
  const isLoading = isLoadingSource || isParsing;
  const pageNumbers = Array.from({ length: numPages }, (_, idx) => idx + 1);

  const zoomOut = () => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100));
  const zoomIn = () => setZoom((z) => Math.min(2.2, Math.round((z + 0.15) * 100) / 100));
  const resetZoom = () => setZoom(1);

  const scrollHeightClass =
    scrollAreaClassName ||
    (expanded ? 'h-[82vh] min-h-[560px]' : 'h-[64vh] min-h-[460px]');

  return (
    <div
      className={`bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#27272F] rounded-2xl overflow-hidden flex flex-col ${containerClassName}`}
    >
      {/* Top Toolbar */}
      <div className="px-4 sm:px-5 py-3 bg-zinc-100/90 dark:bg-[#191920] border-b border-zinc-200 dark:border-[#27272F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-orange-500 shrink-0" />
          <span className="text-xs sm:text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            {fileName}
          </span>
          {numPages > 0 && viewerMode === 'canvas' && (
            <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
              · {numPages} {numPages === 1 ? 'página' : 'páginas'}
            </span>
          )}
          {fileMeta && (
            <span className="hidden md:inline font-mono text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
              · {fileMeta}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Viewer Mode Toggle (Canvas / Iframe Native) */}
          <div
            className="inline-flex items-center bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg p-0.5 text-xs font-medium"
            role="group"
            aria-label="Modo de visor de PDF"
          >
            <button
              type="button"
              onClick={() => setViewerMode('canvas')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                viewerMode === 'canvas'
                  ? 'bg-orange-600 text-white font-semibold'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Visor interactivo
            </button>
            <button
              type="button"
              onClick={() => setViewerMode('iframe')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                viewerMode === 'iframe'
                  ? 'bg-orange-600 text-white font-semibold'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              Visor nativo
            </button>
          </div>

          {/* Zoom Controls (only shown in canvas mode) */}
          {viewerMode === 'canvas' && (
            <div
              className="hidden sm:inline-flex items-center bg-white dark:bg-[#141418] border border-zinc-200 dark:border-[#2D2D37] rounded-lg overflow-hidden"
              aria-label="Controles de zoom del PDF"
            >
              <button
                type="button"
                onClick={zoomOut}
                disabled={zoom <= 0.6 || isLoading}
                aria-label="Alejar PDF"
                className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono text-[11px] text-zinc-700 dark:text-zinc-200 tabular-nums select-none">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={zoomIn}
                disabled={zoom >= 2.2 || isLoading}
                aria-label="Acercar PDF"
                className="p-1.5 text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 disabled:opacity-40 cursor-pointer transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={resetZoom}
                  aria-label="Restablecer zoom"
                  className="p-1.5 border-l border-zinc-200 dark:border-[#2D2D37] text-zinc-600 dark:text-zinc-300 hover:text-orange-600 dark:hover:text-orange-400 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {!hideExpandToggle && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] text-zinc-700 dark:text-zinc-200 hover:border-orange-500/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {expanded ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Reducir</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ampliar</span>
                </>
              )}
            </button>
          )}

          {/* Open in New Browser Tab */}
          {openInTabUrl && (
            <a
              href={openInTabUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-zinc-200 dark:border-[#2D2D37] bg-white dark:bg-[#141418] text-zinc-800 dark:text-zinc-100 hover:border-orange-500/60 hover:text-orange-600 dark:hover:text-orange-400 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir en pestaña</span>
            </a>
          )}

          {/* Download Button */}
          {onDownload ? (
            <button
              type="button"
              disabled={isDownloading}
              onClick={onDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isDownloading ? 'Descargando...' : 'Descargar'}</span>
            </button>
          ) : openInTabUrl ? (
            <a
              href={openInTabUrl}
              download={fileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-orange-600 hover:bg-orange-500 text-white transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar</span>
            </a>
          ) : null}
        </div>
      </div>

      {/* Scrollable PDF Viewer Area */}
      <div
        ref={scrollContainerRef}
        className={`w-full overflow-auto bg-zinc-200/70 dark:bg-[#0B0B0E] p-4 sm:p-5 transition-all ${scrollHeightClass}`}
      >
        {viewerMode === 'iframe' && openInTabUrl ? (
          <div className="w-full h-full min-h-[520px] bg-white rounded-xl overflow-hidden border border-zinc-300 dark:border-[#2C2C36] shadow-sm flex flex-col">
            <iframe
              src={openInTabUrl}
              title={fileName}
              className="w-full flex-1 border-0 min-h-[520px]"
            />
          </div>
        ) : isLoading ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-zinc-500 dark:text-zinc-400">
            <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
            <p className="text-xs font-medium">Renderizando páginas del documento PDF...</p>
          </div>
        ) : effectiveError && !pdfDoc ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center max-w-md mx-auto">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200 leading-relaxed">
              {effectiveError}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setViewerMode('iframe')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg cursor-pointer"
              >
                <span>Usar visor nativo</span>
              </button>
              {openInTabUrl && (
                <a
                  href={openInTabUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-zinc-900 dark:text-white bg-white dark:bg-[#1B1B22] border border-zinc-200 dark:border-[#2E2E3A] hover:border-orange-500 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir en el navegador</span>
                </a>
              )}
            </div>
          </div>
        ) : pdfDoc && pageNumbers.length > 0 ? (
          <div className="space-y-5 pb-4">
            {pageNumbers.map((pageNum) => (
              <PdfPageCanvas
                key={`${fileName}-p${pageNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                targetWidth={containerWidth}
                zoom={zoom}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};
