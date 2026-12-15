/**
 * Local photo validation and preparation before a photo becomes an evidence
 * record. Files are checked by magic bytes and decoded on the device, so a
 * corrupted image or HEIC/HEIF file with a .jpg name never reaches IndexedDB,
 * the diary or the review request.
 */

export const MAXIMUM_UPLOAD_PHOTO_BYTES = 10 * 1024 * 1024;
export const REVIEW_PHOTO_BYTE_LIMIT = 2 * 1024 * 1024;

export type PreparedPhotoMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export type PreparedPhoto = {
  blob: Blob;
  fileName: string;
  mimeType: PreparedPhotoMimeType;
  width: number;
  height: number;
  compressed: boolean;
};

export class PhotoPreparationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PhotoPreparationError';
  }
}

type DetectedFormat = PreparedPhotoMimeType | 'heif' | null;

type LoadedImageSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[start + index] ?? 0);
  }
  return value;
}

function detectFormat(bytes: Uint8Array): DetectedFormat {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    return 'image/webp';
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    // ISO BMFF: the major brand follows at offset 8, compatible brands after it.
    const brands = ascii(bytes, 8, Math.min(bytes.length - 8, 24)).toLowerCase();
    if (/(heic|heix|hevc|hevx|heis|heim|hevm|hevs|mif1|msf1)/.test(brands)) {
      return 'heif';
    }
  }
  return null;
}

function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return '';
  const extension = name.slice(dot).toLowerCase();
  return /^\.[a-z0-9]{1,6}$/.test(extension) ? extension : '';
}

function heifErrorMessage(file: File): string {
  const extension = fileExtension(file.name);
  if (extension && extension !== '.heic' && extension !== '.heif') {
    return `Файл в формате HEIC/HEIF, хотя расширение ${extension}. Выберите JPEG, PNG или WebP или сохраните фото как JPEG.`;
  }
  return 'Файл в формате HEIC/HEIF. Выберите JPEG, PNG или WebP или сохраните фото как JPEG.';
}

function unsupportedFormatMessage(): string {
  return 'Неподдерживаемый формат файла. Поддерживаются изображения JPG, PNG и WebP.';
}

function decodeErrorMessage(): string {
  return 'Не удалось открыть изображение. Файл повреждён или не поддерживается. Выберите другое фото.';
}

function compressionFailedMessage(): string {
  return 'Не удалось уменьшить фото до 2 МБ. Выберите другое фото или сохраните его как JPEG меньшего размера.';
}

function processingUnavailableMessage(): string {
  return 'Не удалось обработать фото на этом устройстве. Выберите другое фото.';
}

async function loadImageSource(blob: Blob): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall through to the <img> decoder for browsers without a usable createImageBitmap.
    }
  }

  if (typeof Image === 'function') {
    const url = URL.createObjectURL(blob);
    try {
      const image = new Image();
      image.decoding = 'async';
      const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('photo_decode_failed'));
      });
      image.src = url;
      await loaded;
      if (typeof image.decode === 'function') {
        try {
          await image.decode();
        } catch {
          // Some browsers reject decode() for already-loaded images; onload is enough.
        }
      }
      if (image.naturalWidth > 0 && image.naturalHeight > 0) {
        return {
          source: image,
          width: image.naturalWidth,
          height: image.naturalHeight,
          close: () => URL.revokeObjectURL(url),
        };
      }
      URL.revokeObjectURL(url);
    } catch {
      URL.revokeObjectURL(url);
    }
  }

  throw new PhotoPreparationError(decodeErrorMessage());
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

async function compressPhoto(
  loaded: LoadedImageSource,
  fileName: string,
): Promise<PreparedPhoto> {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new PhotoPreparationError(processingUnavailableMessage());
  }

  // Read the surface token instead of hard-coding a colour in TypeScript.
  const background = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-bg-surface')
    .trim() || 'white';

  for (const maxSide of [1920, 1600]) {
    const scale = Math.min(1, maxSide / Math.max(loaded.width, loaded.height));
    const width = Math.max(1, Math.round(loaded.width * scale));
    const height = Math.max(1, Math.round(loaded.height * scale));
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.drawImage(loaded.source, 0, 0, width, height);

    for (const quality of [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.4]) {
      const blob = await canvasToJpegBlob(canvas, quality);
      if (blob && blob.size > 0 && blob.size <= REVIEW_PHOTO_BYTE_LIMIT) {
        return {
          blob,
          fileName,
          mimeType: 'image/jpeg',
          width,
          height,
          compressed: true,
        };
      }
    }
  }

  throw new PhotoPreparationError(compressionFailedMessage());
}

export async function preparePhotoForEvidence(file: File): Promise<PreparedPhoto> {
  if (file.size === 0) {
    throw new PhotoPreparationError(decodeErrorMessage());
  }
  if (file.size > MAXIMUM_UPLOAD_PHOTO_BYTES) {
    throw new PhotoPreparationError('Размер изображения должен быть не больше 10 МБ.');
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  } catch {
    throw new PhotoPreparationError(decodeErrorMessage());
  }

  const mimeHint = file.type.toLowerCase();
  const format = detectFormat(bytes);
  if (format === 'heif' || mimeHint === 'image/heic' || mimeHint === 'image/heif') {
    throw new PhotoPreparationError(heifErrorMessage(file));
  }
  if (!format) {
    throw new PhotoPreparationError(unsupportedFormatMessage());
  }

  const typedBlob: Blob = file.type === format ? file : new Blob([file], { type: format });
  let loaded: LoadedImageSource;
  try {
    loaded = await loadImageSource(typedBlob);
  } catch (error) {
    if (error instanceof PhotoPreparationError) throw error;
    throw new PhotoPreparationError(decodeErrorMessage());
  }

  try {
    if (file.size <= REVIEW_PHOTO_BYTE_LIMIT) {
      return {
        blob: typedBlob,
        fileName: file.name,
        mimeType: format,
        width: loaded.width,
        height: loaded.height,
        compressed: false,
      };
    }
    try {
      return await compressPhoto(loaded, file.name);
    } catch (error) {
      if (error instanceof PhotoPreparationError) throw error;
      throw new PhotoPreparationError(processingUnavailableMessage());
    }
  } finally {
    loaded.close();
  }
}
