import { AttachmentKind, FIELD_LIMITS } from '../types/portfolio';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function detectAttachmentKind(file: File): AttachmentKind | null {
  const nameLower = file.name.toLowerCase();
  const mime = file.type.toLowerCase();

  if (mime === 'application/pdf' || nameLower.endsWith('.pdf')) {
    return 'pdf';
  }
  if (
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    nameLower.endsWith('.doc') ||
    nameLower.endsWith('.docx')
  ) {
    return 'word';
  }
  return null;
}

export function validateAttachmentFile(file: File): {
  valid: boolean;
  kind?: AttachmentKind;
  error?: string;
} {
  const kind = detectAttachmentKind(file);
  if (!kind) {
    return {
      valid: false,
      error: 'Formato no admitido. Solo se permiten documentos PDF (.pdf) o Word (.doc, .docx).',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'El archivo seleccionado está vacío.' };
  }
  if (file.size > FIELD_LIMITS.attachment.maxSizeBytes) {
    return {
      valid: false,
      error: `El archivo supera el límite máximo permitido de ${formatBytes(FIELD_LIMITS.attachment.maxSizeBytes)}.`,
    };
  }
  return { valid: true, kind };
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

export function splitBase64IntoChunks(base64: string): string[] {
  const size = FIELD_LIMITS.attachment.chunkCharLimit;
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += size) {
    chunks.push(base64.slice(i, i + size));
  }
  return chunks;
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function buildSafeImageFilename(title: string, mimeType: string): string {
  const cleanBase = (title || 'imagen_portafolio')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  const base = cleanBase || 'imagen_portafolio';
  const lower = mimeType.toLowerCase();
  const ext = lower.includes('png')
    ? 'png'
    : lower.includes('webp')
      ? 'webp'
      : lower.includes('svg')
        ? 'svg'
        : 'jpg';
  return `${base}.${ext}`;
}

/**
 * Downloads any portfolio image (data URL or local asset URL) directly to the device.
 */
export async function downloadImageAsset(imageUrl: string, title = 'imagen_portafolio'): Promise<void> {
  if (!imageUrl) return;

  if (imageUrl.startsWith('data:')) {
    const match = imageUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      const mimeType = match[1] || 'image/jpeg';
      const base64Data = match[2];
      const blob = base64ToBlob(base64Data, mimeType);
      triggerBlobDownload(blob, buildSafeImageFilename(title, mimeType));
      return;
    }
  }

  const response = await fetch(imageUrl);
  if (!response.ok) {
    throw new Error('No se pudo preparar la imagen para descargar.');
  }
  const blob = await response.blob();
  const mimeType = blob.type || 'image/jpeg';
  triggerBlobDownload(blob, buildSafeImageFilename(title, mimeType));
}

/**
 * Resizes and compresses a portrait, infographic, graphic organizer, or cover image
 * cleanly below Firestore field limits while keeping text and diagrams sharp.
 */
export function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecciona una imagen válida (JPG, PNG o WebP).'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const renderAt = (limit: number, q: number): string | null => {
          let { width, height } = img;
          if (width > limit || height > limit) {
            if (width >= height) {
              height = Math.round((height * limit) / width);
              width = limit;
            } else {
              width = Math.round((width * limit) / height);
              height = limit;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) return null;
          // Fill white background so transparent PNG infographics stay crisp and legible
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', q);
        };

        const attempts: Array<[number, number]> = [
          [maxDimension, quality],
          [maxDimension, Math.max(0.68, quality - 0.12)],
          [Math.min(maxDimension, 960), 0.72],
          [Math.min(maxDimension, 800), 0.64],
          [Math.min(maxDimension, 680), 0.56],
        ];

        for (const [limit, q] of attempts) {
          const dataUrl = renderAt(limit, q);
          if (!dataUrl) {
            reject(new Error('No se pudo procesar la imagen.'));
            return;
          }
          if (dataUrl.length <= 238000) {
            resolve(dataUrl);
            return;
          }
        }

        reject(
          new Error(
            'La imagen sigue siendo demasiado pesada tras optimizarla. Prueba con un archivo más liviano.'
          )
        );
      };
      img.onerror = () => reject(new Error('No se pudo cargar la imagen seleccionada.'));
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => reject(new Error('Error al leer la imagen.'));
    reader.readAsDataURL(file);
  });
}

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

/**
 * True for images uploaded to the portfolio: data URLs (not saved yet) or
 * images stored on Netlify (/api/media/...).
 */
export function isUploadedImage(url: string): boolean {
  return url.startsWith('data:image/') || url.startsWith('/api/media/');
}

/** Returns the image as a data URL, downloading it first if it is stored on Netlify. */
export async function toImageDataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  const response = await fetch(url);
  if (!response.ok) throw new Error('No se pudo leer la imagen guardada.');
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen guardada.'));
    reader.readAsDataURL(blob);
  });
}
