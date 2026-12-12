import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = maskable ? 0.72 : 0.88;
  const offset = (size * (1 - scale)) / 2;
  const s = (v) => offset + (v / 512) * size * scale;
  const sw = (v) => (v / 512) * size * scale;

  const boltPoly = [
    [s(272), s(144)],
    [s(220), s(246)],
    [s(264), s(246)],
    [s(238), s(344)],
    [s(308), s(228)],
    [s(262), s(228)],
  ];

  const cx = s(256);
  const cy = s(256);
  const dOuterR = sw(136);
  const dStroke = sw(34);
  const uRadius = sw(62);
  const uStroke = sw(26);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Background #09090B
      let r = 9;
      let g = 9;
      let b = 11;
      const a = 255;

      // Subtle violet radial ambiance
      const distCenter = Math.hypot(x - size / 2, y - size / 2) / (size * 0.6);
      if (distCenter < 1) {
        const glow = Math.pow(1 - distCenter, 2) * 0.18;
        r = Math.round(r + 139 * glow);
        g = Math.round(g + 92 * glow);
        b = Math.round(b + 246 * glow);
      }

      // Draw D frame (left vertical + top/bottom + right semicircle)
      const leftX = s(136);
      const topY = s(120);
      const botY = s(392);
      const joinX = s(256);
      const onLeft = Math.abs(x - leftX) <= dStroke / 2 && y >= topY - dStroke / 2 && y <= botY + dStroke / 2;
      const onTop = Math.abs(y - topY) <= dStroke / 2 && x >= leftX && x <= joinX;
      const onBot = Math.abs(y - botY) <= dStroke / 2 && x >= leftX && x <= joinX;
      const dArcDist = Math.hypot(x - joinX, y - cy);
      const onArc = x >= joinX && Math.abs(dArcDist - dOuterR) <= dStroke / 2;

      if (onLeft || onTop || onBot || onArc) {
        r = 250;
        g = 250;
        b = 250;
      }

      // Draw U inner monogram in Electric Purple #8B5CF6
      const uLeft = s(194);
      const uRight = s(318);
      const uTop = s(180);
      const uBotCenterY = s(266);
      const onULeft = Math.abs(x - uLeft) <= uStroke / 2 && y >= uTop && y <= uBotCenterY;
      const onURight = Math.abs(x - uRight) <= uStroke / 2 && y >= uTop && y <= uBotCenterY;
      const uArcDist = Math.hypot(x - cx, y - uBotCenterY);
      const onUArc = y >= uBotCenterY && Math.abs(uArcDist - uRadius) <= uStroke / 2;

      if (onULeft || onURight || onUArc) {
        r = 139;
        g = 92;
        b = 246;
      }

      // Lightning bolt in #C4B5FD
      if (pointInPolygon(x, y, boltPoly)) {
        r = 196;
        g = 181;
        b = 253;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePng(size, size, buf);
}

const outDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, false));
console.log('Generated DAB UP PWA PNG icons in public/');
