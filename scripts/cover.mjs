// Generates cover.png (800x534) for gladys-line-messaging: plain Node, no dependency.
// A phone with two chat bubbles and a small house sending them, on a green
// gradient (no brand logo). Adapted from gladys-clicksend's cover script.
// Usage: node scripts/cover.mjs cover.png
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const W = 800;
const H = 534;
const px = Buffer.alloc(W * H * 3);
const set = (x, y, [r, g, b], a = 1) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = px[i] * (1 - a) + r * a;
  px[i + 1] = px[i + 1] * (1 - a) + g * a;
  px[i + 2] = px[i + 2] * (1 - a) + b * a;
};
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const t = (x / W) * 0.6 + (y / H) * 0.4;
    set(x, y, [10 + 20 * t, 150 + 50 * t, 90 - 30 * t]);
  }
}
/** A rounded rectangle, anti-aliased on its corners. */
const box = (x0, y0, w, h, r, color, alpha = 1) => {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const cx = Math.min(Math.max(x + 0.5, x0 + r), x0 + w - r);
      const cy = Math.min(Math.max(y + 0.5, y0 + r), y0 + h - r);
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      const a = Math.max(0, Math.min(1, r - d + 0.5));
      if (a > 0) set(x, y, color, a * alpha);
    }
  }
};
const tail = (x0, y0, size, color, left) => {
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j <= i; j += 1) set(left ? x0 - j : x0 + j, y0 + i, color);
  }
};
const white = [255, 255, 255];
const dark = [24, 34, 58];
const screen = [236, 242, 250];
const green = [70, 190, 120];
const blue = [60, 120, 220];
const grey = [175, 186, 204];
// Shadow, phone body, screen, speaker.
box(285, 52, 240, 450, 36, [0, 0, 0], 0.25);
box(280, 42, 240, 450, 36, dark);
box(296, 82, 208, 370, 14, screen);
box(372, 58, 56, 8, 4, [70, 80, 104]);
box(370, 462, 60, 14, 7, [70, 80, 104]);
// A received bubble (grey lines) and a sent one (green, the message).
box(312, 110, 150, 78, 16, white);
tail(318, 182, 14, white, true);
for (const [y, w] of [
  [128, 118],
  [148, 96],
  [168, 64],
])
  box(328, y, w, 9, 4, grey);
box(338, 230, 152, 112, 16, green);
tail(484, 336, 16, green, false);
for (const [y, w] of [
  [250, 120],
  [272, 104],
  [294, 116],
  [316, 70],
])
  box(354, y, w, 10, 5, white);
// "Sent" ticks under the green bubble.
for (let i = 0; i < 12; i += 1) {
  for (const dx of [0, 12]) {
    set(452 + dx + i, 368 - (i > 4 ? i - 4 : 4 - i), blue);
    set(452 + dx + i, 369 - (i > 4 ? i - 4 : 4 - i), blue);
  }
}
// A small house on the left: the home sending the message.
box(110, 250, 110, 90, 6, white);
for (let y = 0; y < 60; y += 1) {
  for (let x = -y - 10; x <= y + 10; x += 1) set(165 + x, 195 + y, white);
}
box(152, 290, 26, 50, 4, [10, 150, 90]);
// Dots from the house to the phone.
for (const x of [240, 255, 270]) box(x, 292, 8, 8, 4, white);
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y += 1) {
  raw[y * (W * 3 + 1)] = 0;
  px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(process.argv[2] ?? 'cover.png', png);
console.log('cover', png.length, 'bytes');
