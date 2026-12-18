import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const engine = require(path.join(root, 'src', 'hyperbolicpoincare_engine.js'));

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
}

const crcTable = makeCrcTable();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  typeBuffer.copy(out, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const scanlines = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    scanlines[y * (stride + 1)] = 0;
    rgba.copy(scanlines, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(scanlines, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function makeImage(size) {
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x + 0.5) / size - 0.5;
      const ny = (y + 0.5) / size - 0.5;
      const radius = Math.hypot(nx, ny) * 2;
      const glow = Math.max(0, 1 - radius);
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(8 + 22 * glow);
      rgba[i + 1] = Math.round(18 + 34 * glow);
      rgba[i + 2] = Math.round(38 + 58 * glow);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function blendPixel(rgba, size, x, y, color, alpha) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  const inverse = 1 - alpha;
  rgba[i] = Math.round(color[0] * alpha + rgba[i] * inverse);
  rgba[i + 1] = Math.round(color[1] * alpha + rgba[i + 1] * inverse);
  rgba[i + 2] = Math.round(color[2] * alpha + rgba[i + 2] * inverse);
  rgba[i + 3] = 255;
}

function drawDisc(rgba, size, cx, cy, radius, color, alpha) {
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(size - 1, Math.ceil(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(size - 1, Math.ceil(cy + radius));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (distance <= radius) {
        const edge = Math.min(1, radius - distance);
        blendPixel(rgba, size, x, y, color, alpha * Math.max(0.35, edge));
      }
    }
  }
}

function drawSegment(rgba, size, a, b, width, color, alpha) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(2, Math.ceil(length * 1.5));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    drawDisc(rgba, size, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, width / 2, color, alpha);
  }
}

function drawPolyline(rgba, size, points, width, color, alpha) {
  for (let i = 0; i < points.length - 1; i += 1) {
    drawSegment(rgba, size, points[i], points[i + 1], width, color, alpha);
  }
}

function generateIcon(size) {
  const rgba = makeImage(size);
  const workspace = engine.generateWorkspace({ p: 7, q: 3, maxDepth: 2, tileCap: 80, palette: 'escherInk' });
  const scale = size * 0.43;
  const center = size / 2;
  function mapPoint(z) {
    return { x: center + z.x * scale, y: center - z.y * scale };
  }

  const diskRadius = scale;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center);
      if (distance < diskRadius) {
        const inner = 1 - distance / diskRadius;
        blendPixel(rgba, size, x, y, [238, 218, 164], 0.12 + inner * 0.16);
      }
    }
  }

  const gold = [242, 198, 109];
  const blue = [91, 128, 210];
  const red = [231, 90, 108];
  const lineWidth = Math.max(1.2, size / 150);
  for (const tile of workspace.tiles) {
    const color = tile.parity === 0 ? gold : blue;
    for (const edge of tile.edges) {
      const samples = engine.sampleGeodesic(edge.start, edge.end, 18).map(mapPoint);
      drawPolyline(rgba, size, samples, lineWidth, color, tile.depth === 0 ? 0.95 : 0.72);
    }
  }

  for (const edge of workspace.dualEdges) {
    if (edge.tileIndices[0] !== 0 && edge.tileIndices[1] !== 0) continue;
    const samples = engine.sampleGeodesic(edge.start, edge.end, 14).map(mapPoint);
    drawPolyline(rgba, size, samples, Math.max(1, lineWidth * 0.7), red, 0.72);
  }

  const boundary = [];
  for (let i = 0; i <= 240; i += 1) {
    const angle = (i / 240) * Math.PI * 2;
    boundary.push({ x: center + Math.cos(angle) * scale, y: center + Math.sin(angle) * scale });
  }
  drawPolyline(rgba, size, boundary, Math.max(2, size / 90), [247, 215, 116], 0.95);
  drawDisc(rgba, size, center, center, Math.max(2, size / 60), [231, 90, 108], 1);
  return encodePng(size, size, rgba);
}

for (const size of [192, 512]) {
  const output = path.join(root, 'assets', `icon-${size}.png`);
  fs.writeFileSync(output, generateIcon(size));
  console.log(`wrote ${path.relative(root, output)}`);
}
