import type { MediaAttachment } from '../types';

const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_VIDEO_BYTES = 3.5 * 1024 * 1024; // 3.5 MB cap for 3G/4G & serverless payloads

/**
 * Privacy-by-Design Image Sanitizer:
 * Re-encodes any uploaded photo through an HTML <canvas> into a clean JPEG
 * so EXIF metadata (GPS coordinates, camera model, timestamps) is 100% stripped
 * before upload. Caps resolution and byte size for fast 3G/4G networks in Angola.
 */
export async function stripExifAndCompressImage(
  file: File,
  maxWidth = 960,
  quality = 0.78
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione apenas ficheiros de imagem (JPG, PNG ou WebP).');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a fotografia.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem inválido.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível processar a imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Exporting via canvas strips all EXIF / GPS / device headers completely
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 390_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.58);
        }
        if (dataUrl.length > 410_000) {
          reject(new Error('Imagem demasiado grande mesmo após compressão. Escolha outra foto.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Validates and converts an optional image or short video file into a safe MediaAttachment.
 * Photos always have EXIF/GPS stripped via Canvas; videos are restricted by MIME type & size.
 */
export async function prepareOptionalMediaAttachment(file: File): Promise<MediaAttachment> {
  if (file.type.startsWith('image/')) {
    const dataUrl = await stripExifAndCompressImage(file, 960, 0.76);
    return {
      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'image',
      mimeType: 'image/jpeg',
      dataUrl,
      fileName: file.name.slice(0, 60),
    };
  }

  if (ALLOWED_VIDEO_MIMES.has(file.type)) {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error('Vídeo demasiado grande (máximo 3,5 MB para envio rápido em rede móvel).');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler o vídeo.'));
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(file);
    });
    return {
      id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: 'video',
      mimeType: file.type,
      dataUrl,
      fileName: file.name.slice(0, 60),
    };
  }

  throw new Error('Formato não suportado. Envie imagens (JPG, PNG, WebP) ou vídeos curtos (MP4, WebM, MOV).');
}
