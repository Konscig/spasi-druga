/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { readPhotoDimensions, sanitizePhotoDataUrl } from '../../server/photo';

function webpChunk(fourcc: string, data: Buffer): Buffer {
  const paddedLength = data.length + (data.length % 2);
  const chunk = Buffer.alloc(8 + paddedLength);
  chunk.write(fourcc, 0, 'latin1');
  chunk.writeUInt32LE(data.length, 4);
  data.copy(chunk, 8);
  return chunk;
}

function webpFile(chunks: Buffer[]): Buffer {
  const payload = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(4 + payload.length, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, payload]);
}

describe('photo dimension parsing and sanitization', () => {
  it('reads PNG fixture dimensions 480x320 and returns them from sanitizePhotoDataUrl', () => {
    const png = readFileSync(new URL('../../fixtures/litter-corner-clear.png', import.meta.url));
    expect(readPhotoDimensions(png, 'image/png')).toEqual({ width: 480, height: 320 });

    const sanitized = sanitizePhotoDataUrl(`data:image/png;base64,${png.toString('base64')}`);
    expect(sanitized.mimeType).toBe('image/png');
    expect(sanitized.width).toBe(480);
    expect(sanitized.height).toBe(320);
  });

  it('reads JPEG test photo dimensions 2048x1536 after metadata stripping', () => {
    const jpeg = readFileSync(
      new URL('../../fixtures/test-photos/litter-next-to-food.jpg', import.meta.url),
    );
    expect(readPhotoDimensions(jpeg, 'image/jpeg')).toEqual({ width: 2048, height: 1536 });

    const sanitized = sanitizePhotoDataUrl(`data:image/jpeg;base64,${jpeg.toString('base64')}`);
    expect(sanitized.mimeType).toBe('image/jpeg');
    expect(sanitized.width).toBe(2048);
    expect(sanitized.height).toBe(1536);
  });

  it('supports WebP VP8L, VP8 and VP8X dimensions and strips metadata chunks', () => {
    const vp8lBits = ((480 - 1) | ((320 - 1) << 14)) >>> 0;
    const vp8lData = Buffer.alloc(5);
    vp8lData[0] = 0x2f;
    vp8lData.writeUInt32LE(vp8lBits, 1);
    const vp8l = webpFile([
      webpChunk('EXIF', Buffer.from('exif')),
      webpChunk('VP8L', vp8lData),
    ]);
    expect(readPhotoDimensions(vp8l, 'image/webp')).toEqual({ width: 480, height: 320 });
    const cleanedWebp = sanitizePhotoDataUrl(`data:image/webp;base64,${vp8l.toString('base64')}`);
    expect(cleanedWebp.strippedMetadata).toBe(true);
    expect(cleanedWebp.width).toBe(480);
    expect(cleanedWebp.height).toBe(320);

    const vp8Data = Buffer.alloc(10);
    vp8Data[3] = 0x9d;
    vp8Data[4] = 0x01;
    vp8Data[5] = 0x2a;
    vp8Data.writeUInt16LE(640, 6);
    vp8Data.writeUInt16LE(480, 8);
    expect(readPhotoDimensions(webpFile([webpChunk('VP8 ', vp8Data)]), 'image/webp')).toEqual({
      width: 640,
      height: 480,
    });

    const vp8xData = Buffer.alloc(10);
    const widthMinusOne = 768 - 1;
    const heightMinusOne = 576 - 1;
    vp8xData[4] = widthMinusOne & 0xff;
    vp8xData[5] = (widthMinusOne >> 8) & 0xff;
    vp8xData[6] = (widthMinusOne >> 16) & 0xff;
    vp8xData[7] = heightMinusOne & 0xff;
    vp8xData[8] = (heightMinusOne >> 8) & 0xff;
    vp8xData[9] = (heightMinusOne >> 16) & 0xff;
    expect(readPhotoDimensions(webpFile([webpChunk('VP8X', vp8xData)]), 'image/webp')).toEqual({
      width: 768,
      height: 576,
    });
  });

  it('returns null without rejecting a valid sanitized photo when dimensions cannot be parsed', () => {
    const minimalExifJpeg = Buffer.from('ffd8ffe10008457869660000ffda0002ffd9', 'hex');
    expect(readPhotoDimensions(minimalExifJpeg, 'image/jpeg')).toBeNull();
    const sanitized = sanitizePhotoDataUrl(
      `data:image/jpeg;base64,${minimalExifJpeg.toString('base64')}`,
    );
    expect(sanitized.mimeType).toBe('image/jpeg');
    expect(sanitized.width).toBeNull();
    expect(sanitized.height).toBeNull();
    expect(readPhotoDimensions(Buffer.from('not-an-image'), 'image/png')).toBeNull();
  });
});
