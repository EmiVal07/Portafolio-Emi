import { PortfolioCategory } from '../types/portfolio';
import { DEPRECATED_COVER_URLS } from '../data/samplePortfolio';

export interface CategoryExplanation {
  title: PortfolioCategory;
  summary: string;
  examples: string;
}

export const CATEGORY_EXPLANATIONS: Record<PortfolioCategory, CategoryExplanation> = {
  'Trabajos prácticos': {
    title: 'Trabajos prácticos',
    summary:
      'Actividades y producciones escritas ya realizadas a partir de las consignas de cada materia (en Word o PDF).',
    examples: 'Ej.: guía resuelta, informe, secuencia didáctica, estudio de caso o monografía.',
  },
  Imágenes: {
    title: 'Imágenes',
    summary:
      'Producciones visuales o registros fotográficos ya realizados como evidencia del trabajo en clase o taller.',
    examples: 'Ej.: infografía, afiche, esquema visual, mapa conceptual o fotos de una actividad.',
  },
  Reflexiones: {
    title: 'Reflexiones',
    summary:
      'Textos breves, ensayos críticos o balances personales elaborados a partir de una clase, lectura o experiencia.',
    examples: 'Ej.: diario de cursada, análisis crítico de bibliografía o reflexión de cierre.',
  },
  Videos: {
    title: 'Videos',
    summary:
      'Producciones audiovisuales ya realizadas y subidas a YouTube o Google Drive para reproducir directamente en el portafolio.',
    examples: 'Ej.: micro-clase grabada, exposición oral en video, tutorial o demostración práctica.',
  },
  Presentaciones: {
    title: 'Presentaciones',
    summary:
      'Materiales visuales en diapositivas o láminas elaborados para exponer un tema o proyecto frente al curso.',
    examples: 'Ej.: presentación exportada en PDF, diapositivas de exposición o póster académico.',
  },
  Otros: {
    title: 'Otros',
    summary:
      'Producciones realizadas en formatos complementarios o mixtos que no encajan en una sola categoría anterior.',
    examples: 'Ej.: recurso interactivo, recopilación de materiales, encuesta o producción combinada.',
  },
};

/**
 * Center-crops and compresses any generated photorealistic image data URL
 * (such as 1024x1024 FLUX.1 Schnell output from Cloudflare Workers AI)
 * into a crisp 4:3 JPEG data URL (< 230KB) safe for Firestore storage.
 */
export async function normalizeAiPhotoToCoverDataUrl(
  imageDataUrl: string,
  targetWidth = 880,
  targetHeight = 660
): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo procesar la fotografía generada.'));
    el.src = imageDataUrl;
  });

  const renderAt = (w: number, h: number, quality: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('El navegador no soporta renderizado en lienzo.');
    }

    const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
    const dstRatio = w / h;

    let sx = 0;
    let sy = 0;
    let sWidth = img.naturalWidth;
    let sHeight = img.naturalHeight;

    if (srcRatio > dstRatio) {
      sWidth = Math.round(img.naturalHeight * dstRatio);
      sx = Math.round((img.naturalWidth - sWidth) / 2);
    } else if (srcRatio < dstRatio) {
      sHeight = Math.round(img.naturalWidth / dstRatio);
      // Slight upward bias (35% from top) keeps people's heads framed naturally
      sy = Math.round((img.naturalHeight - sHeight) * 0.35);
    }

    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, w, h);

    return canvas.toDataURL('image/jpeg', quality);
  };

  const attempts: Array<[number, number, number]> = [
    [targetWidth, targetHeight, 0.84],
    [targetWidth, targetHeight, 0.78],
    [targetWidth, targetHeight, 0.72],
    [targetWidth, targetHeight, 0.64],
    [760, 570, 0.68],
    [680, 510, 0.62],
  ];

  for (const [w, h, q] of attempts) {
    const out = renderAt(w, h, q);
    if (out.length <= 230_000) {
      return out;
    }
  }

  return renderAt(640, 480, 0.56);
}

/**
 * Detects whether a project's cover image is empty, deprecated, an SVG,
 * or a legacy dark vector illustration previously rasterized at 800x600.
 */
export async function detectLegacyIllustrationCover(coverImage: string): Promise<boolean> {
  const trimmed = (coverImage || '').trim();
  if (!trimmed) return true;
  if (DEPRECATED_COVER_URLS.has(trimmed)) return true;
  if (trimmed.startsWith('data:image/svg')) return true;
  if (trimmed.startsWith('/src/assets/images/')) return false;
  if (!trimmed.startsWith('data:image/')) return false;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load failed'));
      el.src = trimmed;
    });

    const isLegacySvgSize = img.naturalWidth === 800 && img.naturalHeight === 600;

    const sampleW = 64;
    const sampleH = 48;
    const canvas = document.createElement('canvas');
    canvas.width = sampleW;
    canvas.height = sampleH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return isLegacySvgSize;

    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

    let borderTotal = 0;
    let darkCharcoalBorder = 0;
    let pairTotal = 0;
    let flatPairs = 0;

    for (let y = 0; y < sampleH; y += 1) {
      for (let x = 0; x < sampleW; x += 1) {
        const idx = (y * sampleW + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const isBorder = x < 3 || x >= sampleW - 3 || y < 3 || y >= sampleH - 3;
        if (isBorder) {
          borderTotal += 1;
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          // Legacy SVG generator used dark charcoal #111116 to #1C1C24 backgrounds
          if (r < 54 && g < 54 && b < 68 && maxC - minC < 28) {
            darkCharcoalBorder += 1;
          }
        }

        if (x + 1 < sampleW) {
          const nIdx = (y * sampleW + (x + 1)) * 4;
          const diff =
            Math.abs(r - data[nIdx]) +
            Math.abs(g - data[nIdx + 1]) +
            Math.abs(b - data[nIdx + 2]);
          pairTotal += 1;
          if (diff <= 5) {
            flatPairs += 1;
          }
        }
      }
    }

    const darkBorderRatio = darkCharcoalBorder / Math.max(1, borderTotal);
    const flatRatio = flatPairs / Math.max(1, pairTotal);

    if (isLegacySvgSize && darkBorderRatio >= 0.35 && flatRatio >= 0.45) {
      return true;
    }

    // Catch other dark-charcoal legacy vector illustrations only
    if (flatRatio >= 0.78 && darkBorderRatio >= 0.45) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
