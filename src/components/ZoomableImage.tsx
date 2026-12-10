import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { ResilientImage } from './ResilientImage';

interface ZoomableImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const BUTTON_STEP = 0.5;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Enlarged picture with zoom: mouse wheel zooms toward the pointer, dragging
 * moves the zoomed picture, double click switches between 100% and 200%, and
 * the buttons do the same on touch screens.
 */
export const ZoomableImage: React.FC<ZoomableImageProps> = ({
  src,
  alt,
  fallbackTitle,
  className = '',
}) => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(
    null
  );
  const stateRef = useRef({ zoom, offset });
  stateRef.current = { zoom, offset };

  // Keep the picture inside the frame: it can move at most by the extra size.
  const clampOffset = useCallback((x: number, y: number, z: number) => {
    const frame = frameRef.current;
    if (!frame) return { x: 0, y: 0 };
    const maxX = ((z - 1) * frame.clientWidth) / 2;
    const maxY = ((z - 1) * frame.clientHeight) / 2;
    return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) };
  }, []);

  // Zoom keeping the point under (clientX, clientY) still; no point = frame center.
  const zoomTo = useCallback(
    (nextZoom: number, clientX?: number, clientY?: number) => {
      const frame = frameRef.current;
      const { zoom: current, offset: currentOffset } = stateRef.current;
      const z = clamp(+nextZoom.toFixed(2), MIN_ZOOM, MAX_ZOOM);
      if (!frame || z === current) return;
      let px = 0;
      let py = 0;
      if (clientX !== undefined && clientY !== undefined) {
        const rect = frame.getBoundingClientRect();
        px = clientX - (rect.left + rect.width / 2);
        py = clientY - (rect.top + rect.height / 2);
      }
      const ratio = z / current;
      const x = px - (px - currentOffset.x) * ratio;
      const y = py - (py - currentOffset.y) * ratio;
      setZoom(z);
      setOffset(z === 1 ? { x: 0, y: 0 } : clampOffset(x, y, z));
    },
    [clampOffset]
  );

  const resetZoom = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  // New picture: start again at 100%.
  useEffect(() => {
    resetZoom();
  }, [src]);

  // The wheel listener must not be passive, so the page does not scroll while zooming.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
      zoomTo(stateRef.current.zoom * factor, event.clientX, event.clientY);
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (stateRef.current.zoom === 1 || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      baseX: stateRef.current.offset.x,
      baseY: stateRef.current.offset.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setOffset(
      clampOffset(
        drag.baseX + event.clientX - drag.startX,
        drag.baseY + event.clientY - drag.startY,
        stateRef.current.zoom
      )
    );
  };

  const endDrag = () => {
    dragRef.current = null;
    setIsDragging(false);
  };

  const buttonClass =
    'p-2 text-white/90 hover:text-orange-400 disabled:opacity-40 cursor-pointer transition-colors';

  return (
    <div className="relative">
      <div
        ref={frameRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={(event) =>
          zoom > 1 ? resetZoom() : zoomTo(2, event.clientX, event.clientY)
        }
        className={`overflow-hidden select-none touch-none ${
          zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <div
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            transition: isDragging ? 'none' : 'transform 0.15s ease-out',
          }}
          className="will-change-transform"
        >
          <ResilientImage
            src={src}
            alt={alt}
            fallbackTitle={fallbackTitle}
            className={`pointer-events-none ${className}`}
          />
        </div>
      </div>

      <div
        className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center rounded-full bg-zinc-950/80 backdrop-blur-sm border border-white/15 shadow-lg"
        aria-label="Controles de zoom de la imagen"
      >
        <button
          type="button"
          onClick={() => zoomTo(zoom - BUTTON_STEP)}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Alejar imagen"
          className={buttonClass}
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <span className="min-w-[3.5rem] text-center font-mono text-xs text-white tabular-nums select-none">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => zoomTo(zoom + BUTTON_STEP)}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Acercar imagen"
          className={buttonClass}
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={resetZoom}
          disabled={zoom === 1}
          aria-label="Restablecer zoom"
          className={`${buttonClass} border-l border-white/15`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
