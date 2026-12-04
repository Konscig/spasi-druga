import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const width = 480;
const height = 320;
const fixtureDirectory = fileURLToPath(new URL('../fixtures/', import.meta.url));
const crcTable = new Uint32Array(256);

for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[index] = value >>> 0;
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const name = Buffer.from(type, 'ascii');
  const content = Buffer.concat([name, data]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(content));
  return Buffer.concat([size, content, checksum]);
}

function drawScene(withBowl: boolean): Buffer {
  const pixels = Buffer.alloc(width * height * 3);
  const colors = {
    wall: [246, 239, 226],
    wallRight: [239, 228, 210],
    floor: [208, 181, 148],
    floorLine: [177, 144, 112],
    tray: [91, 112, 109],
    trayInside: [179, 185, 169],
    litter: [219, 199, 157],
    litterDot: [164, 142, 105],
    bowl: [99, 135, 147],
    bowlInside: [205, 219, 208],
  };

  const setPixel = (x: number, y: number, color: number[]) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const offset = (y * width + x) * 3;
    pixels[offset] = color[0];
    pixels[offset + 1] = color[1];
    pixels[offset + 2] = color[2];
  };

  const rectangle = (x: number, y: number, w: number, h: number, color: number[]) => {
    for (let row = Math.max(0, y); row < Math.min(height, y + h); row += 1) {
      for (let column = Math.max(0, x); column < Math.min(width, x + w); column += 1) {
        setPixel(column, row, color);
      }
    }
  };

  const circle = (centerX: number, centerY: number, radius: number, color: number[]) => {
    for (let y = centerY - radius; y <= centerY + radius; y += 1) {
      for (let x = centerX - radius; x <= centerX + radius; x += 1) {
        if ((x - centerX) ** 2 + (y - centerY) ** 2 <= radius ** 2) setPixel(x, y, color);
      }
    }
  };

  rectangle(0, 0, width, height, colors.wall);
  rectangle(260, 0, width - 260, 249, colors.wallRight);
  rectangle(0, 249, width, height - 249, colors.floor);
  rectangle(0, 246, width, 3, colors.floorLine);
  rectangle(258, 0, 2, 247, [219, 207, 188]);

  rectangle(128, 150, 232, 124, colors.tray);
  rectangle(138, 160, 212, 96, colors.trayInside);
  rectangle(146, 174, 196, 73, colors.litter);
  for (let index = 0; index < 55; index += 1) {
    const x = 151 + ((index * 37 + 11) % 184);
    const y = 177 + ((index * 23 + 7) % 64);
    circle(x, y, index % 3 === 0 ? 2 : 1, colors.litterDot);
  }

  if (withBowl) {
    circle(77, 222, 30, colors.tray);
    circle(77, 218, 23, colors.bowl);
    circle(77, 211, 16, colors.bowlInside);
    rectangle(48, 222, 58, 8, colors.bowl);
  }

  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(Buffer.concat([Buffer.from([0]), pixels.subarray(y * width * 3, (y + 1) * width * 3)]));
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(fixtureDirectory, { recursive: true });
await writeFile(new URL('../fixtures/litter-corner-clear.png', import.meta.url), drawScene(false));
await writeFile(new URL('../fixtures/litter-corner-bowl.png', import.meta.url), drawScene(true));
console.log('Generated two synthetic scene illustrations in fixtures/.');
