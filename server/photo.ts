/// <reference types="node" />
import { MAX_PHOTO_BYTES, MAX_PHOTO_DATA_URL_LENGTH } from '../src/review/context';

export type PhotoMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export type SanitizedPhoto = {
  mimeType: PhotoMimeType;
  dataUrl: string;
  byteLength: number;
  strippedMetadata: boolean;
  width: number | null;
  height: number | null;
};

export type PhotoErrorCode =
  | 'invalid_photo_data_url'
  | 'photo_type_not_allowed'
  | 'photo_too_large'
  | 'photo_too_small'
  | 'malformed_photo'
  | 'photo_mime_mismatch';

export class PhotoValidationError extends Error {
  constructor(readonly code: PhotoErrorCode) {
    super(code);
    this.name = 'PhotoValidationError';
  }
}

const DATA_URL_PATTERN = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hasSignature(bytes: Buffer, signature: readonly number[]): boolean {
  return bytes.length >= signature.length && signature.every((value, index) => bytes[index] === value);
}

function sanitizePng(bytes: Buffer): { bytes: Buffer; stripped: boolean } {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new PhotoValidationError('malformed_photo');
  }
  const chunks: Buffer[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let sawIhdr = false;
  let sawIend = false;
  let stripped = false;

  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('latin1');
    const totalLength = 12 + length;
    if (offset + totalLength > bytes.length) throw new PhotoValidationError('malformed_photo');

    if (!sawIhdr) {
      if (type !== 'IHDR') throw new PhotoValidationError('malformed_photo');
      sawIhdr = true;
    }

    const metadataChunk = type === 'eXIf' || type === 'tEXt' || type === 'zTXt' || type === 'iTXt';
    if (metadataChunk) {
      stripped = true;
    } else {
      chunks.push(bytes.subarray(offset, offset + totalLength));
      if (type === 'IEND') sawIend = true;
    }
    offset += totalLength;
    if (sawIend) break;
  }

  if (!sawIhdr || !sawIend || offset !== bytes.length) {
    throw new PhotoValidationError('malformed_photo');
  }
  return { bytes: Buffer.concat(chunks), stripped };
}

function sanitizeJpeg(bytes: Buffer): { bytes: Buffer; stripped: boolean } {
  if (!hasSignature(bytes, [0xff, 0xd8, 0xff])) {
    throw new PhotoValidationError('malformed_photo');
  }
  const chunks: Buffer[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let stripped = false;
  let sawScan = false;

  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) throw new PhotoValidationError('malformed_photo');
    const markerStart = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) throw new PhotoValidationError('malformed_photo');
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0xda) {
      chunks.push(bytes.subarray(markerStart));
      sawScan = true;
      break;
    }
    if (marker === 0xd9) {
      chunks.push(bytes.subarray(markerStart, offset));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      chunks.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) throw new PhotoValidationError('malformed_photo');
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) {
      throw new PhotoValidationError('malformed_photo');
    }
    const segmentEnd = offset + segmentLength;
    // APP1 carries EXIF/XMP; COM and APP13 can carry free-form metadata.
    const metadataSegment = marker === 0xe1 || marker === 0xfe || marker === 0xed;
    if (metadataSegment) {
      stripped = true;
    } else {
      chunks.push(bytes.subarray(markerStart, segmentEnd));
    }
    offset = segmentEnd;
  }

  if (!sawScan) throw new PhotoValidationError('malformed_photo');
  return { bytes: Buffer.concat(chunks), stripped };
}

function sanitizeWebp(bytes: Buffer): { bytes: Buffer; stripped: boolean } {
  if (bytes.length < 12
    || bytes.subarray(0, 4).toString('latin1') !== 'RIFF'
    || bytes.subarray(8, 12).toString('latin1') !== 'WEBP') {
    throw new PhotoValidationError('malformed_photo');
  }

  const chunks: Buffer[] = [];
  let offset = 12;
  let stripped = false;

  while (offset + 8 <= bytes.length) {
    const fourcc = bytes.subarray(offset, offset + 4).toString('latin1');
    const size = bytes.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    const paddedEnd = dataEnd + (size % 2);
    if (paddedEnd > bytes.length) throw new PhotoValidationError('malformed_photo');

    if (fourcc === 'EXIF' || fourcc === 'XMP ') {
      stripped = true;
    } else if (fourcc === 'VP8X' && size >= 1) {
      const copy = Buffer.from(bytes.subarray(offset, paddedEnd));
      // Clear the EXIF (0x08) and XMP (0x04) flags after removing those chunks.
      copy[8] = copy[8] & ~0x0c;
      chunks.push(copy);
    } else {
      chunks.push(bytes.subarray(offset, paddedEnd));
    }
    offset = paddedEnd;
  }

  if (offset !== bytes.length) throw new PhotoValidationError('malformed_photo');
  const payload = Buffer.concat(chunks);
  const result = Buffer.alloc(12 + payload.length);
  result.write('RIFF', 0, 'latin1');
  result.writeUInt32LE(4 + payload.length, 4);
  result.write('WEBP', 8, 'latin1');
  payload.copy(result, 12);
  return { bytes: result, stripped };
}

function detectMime(bytes: Buffer): PhotoMimeType | null {
  if (hasSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (hasSignature(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (bytes.length >= 12
    && bytes.subarray(0, 4).toString('latin1') === 'RIFF'
    && bytes.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

function positiveDimensions(width: number, height: number): { width: number; height: number } | null {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0
    ? { width, height }
    : null;
}

function readPngDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24 || !hasSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return null;
  }
  if (bytes.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  const chunkLength = bytes.readUInt32BE(8);
  if (chunkLength < 13) return null;
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  return positiveDimensions(width, height);
}

function readJpegDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (!hasSignature(bytes, [0xff, 0xd8])) return null;
  let offset = 2;
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) return null;
    const marker = bytes[offset];
    offset += 1;

    if (marker === 0x00) return null;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xda || marker === 0xd9) return null;

    if (offset + 2 > bytes.length) return null;
    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;

    const isSof = (marker >= 0xc0 && marker <= 0xc3)
      || (marker >= 0xc5 && marker <= 0xc7)
      || (marker >= 0xc9 && marker <= 0xcb)
      || (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      if (segmentLength < 7) return null;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      return positiveDimensions(width, height);
    }
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 12
    || bytes.subarray(0, 4).toString('latin1') !== 'RIFF'
    || bytes.subarray(8, 12).toString('latin1') !== 'WEBP') {
    return null;
  }
  let offset = 12;
  let canvas: { width: number; height: number } | null = null;
  let bitstream: { width: number; height: number } | null = null;

  while (offset + 8 <= bytes.length) {
    const fourcc = bytes.subarray(offset, offset + 4).toString('latin1');
    const size = bytes.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    const paddedEnd = dataEnd + (size % 2);
    if (paddedEnd > bytes.length) return null;

    if (fourcc === 'VP8X' && size >= 10) {
      const width = 1 + (
        bytes[dataStart + 4]
        | (bytes[dataStart + 5] << 8)
        | (bytes[dataStart + 6] << 16)
      );
      const height = 1 + (
        bytes[dataStart + 7]
        | (bytes[dataStart + 8] << 8)
        | (bytes[dataStart + 9] << 16)
      );
      canvas = positiveDimensions(width, height);
    } else if (fourcc === 'VP8 ' && size >= 10) {
      if (bytes[dataStart + 3] === 0x9d && bytes[dataStart + 4] === 0x01 && bytes[dataStart + 5] === 0x2a) {
        const width = bytes.readUInt16LE(dataStart + 6) & 0x3fff;
        const height = bytes.readUInt16LE(dataStart + 8) & 0x3fff;
        bitstream = positiveDimensions(width, height);
      }
    } else if (fourcc === 'VP8L' && size >= 5) {
      if (bytes[dataStart] === 0x2f) {
        const bits = bytes.readUInt32LE(dataStart + 1);
        const width = (bits & 0x3fff) + 1;
        const height = ((bits >>> 14) & 0x3fff) + 1;
        bitstream = positiveDimensions(width, height);
      }
    }
    offset = paddedEnd;
  }

  if (offset !== bytes.length) return null;
  return canvas ?? bitstream;
}

/**
 * Reads pixel dimensions from sanitized JPEG/PNG/WebP bytes. Returns null when
 * the format is valid enough for storage but dimensions cannot be parsed; it
 * never throws for malformed dimension headers (callers can use a conservative
 * token estimate instead of rejecting the photo).
 */
export function readPhotoDimensions(
  bytes: Buffer,
  mimeType: PhotoMimeType,
): { width: number; height: number } | null {
  try {
    if (mimeType === 'image/png') return readPngDimensions(bytes);
    if (mimeType === 'image/jpeg') return readJpegDimensions(bytes);
    return readWebpDimensions(bytes);
  } catch {
    return null;
  }
}

export function sanitizePhotoDataUrl(dataUrl: string): SanitizedPhoto {
  if (dataUrl.length > MAX_PHOTO_DATA_URL_LENGTH) throw new PhotoValidationError('photo_too_large');
  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match) {
    if (dataUrl.startsWith('data:')) {
      const mime = /^data:([^;,]+)[;,]/.exec(dataUrl)?.[1];
      if (mime && mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') {
        throw new PhotoValidationError('photo_type_not_allowed');
      }
    }
    throw new PhotoValidationError('invalid_photo_data_url');
  }

  const mimeType = match[1] as PhotoMimeType;
  const base64 = match[2];
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length === 0) throw new PhotoValidationError('photo_too_small');
  if (bytes.length > MAX_PHOTO_BYTES) throw new PhotoValidationError('photo_too_large');
  if (bytes.toString('base64') !== base64) throw new PhotoValidationError('invalid_photo_data_url');

  const detected = detectMime(bytes);
  if (detected !== mimeType) throw new PhotoValidationError('photo_mime_mismatch');

  const sanitized = mimeType === 'image/png'
    ? sanitizePng(bytes)
    : mimeType === 'image/jpeg'
      ? sanitizeJpeg(bytes)
      : sanitizeWebp(bytes);
  const dimensions = readPhotoDimensions(sanitized.bytes, mimeType);

  return {
    mimeType,
    dataUrl: `data:${mimeType};base64,${sanitized.bytes.toString('base64')}`,
    byteLength: sanitized.bytes.length,
    strippedMetadata: sanitized.stripped,
    width: dimensions?.width ?? null,
    height: dimensions?.height ?? null,
  };
}
