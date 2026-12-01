// "Sunrise Counter Barista" — Tiny Robot Coffee Buddy Art Jam, entry 3.
// Hand-drawn 1024x1024 PNG, Node 22 stdlib only (zlib + crypto).
// No randomness, no Date, fully deterministic.
import { deflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const W = 1024;
const H = 1024;

// ---------- palette (warm amber / terracotta / cream / sage; no teal, no lavender) ----------
const C = {
  wallTop: [250, 226, 178],
  wallBot: [244, 205, 150],
  skyTop: [252, 196, 110],
  skyBot: [250, 160, 90],
  sun: [255, 214, 120],
  sunCore: [255, 232, 160],
  ray: [255, 183, 92],
  windowFrame: [146, 96, 52],
  windowSill: [122, 78, 40],
  floorCream: [250, 238, 214],
  floorTerra: [216, 138, 94],
  floorShade: [232, 205, 172],
  wood: [164, 108, 62],
  woodDark: [132, 84, 46],
  woodLight: [196, 138, 84],
  copper: [196, 116, 58],
  copperLight: [224, 148, 88],
  copperDark: [150, 84, 40],
  copperDeep: [120, 64, 32],
  cream: [255, 244, 224],
  apron: [255, 248, 232],
  apronTrim: [122, 155, 118],
  sage: [127, 158, 122],
  sageDark: [96, 128, 94],
  sageLight: [168, 192, 158],
  beanie: [122, 152, 116],
  beanieRib: [98, 126, 94],
  pompom: [255, 244, 224],
  ink: [74, 48, 32],
  blush: [240, 140, 110],
  cup: [255, 252, 246],
  cupShade: [228, 210, 186],
  coffee: [92, 56, 30],
  saucer: [255, 248, 232],
  saucerEdge: [214, 178, 140],
  steam: [255, 250, 240],
  plant: [96, 140, 92],
  plantDark: [70, 110, 70],
  pot: [196, 104, 62],
  potDark: [160, 82, 46],
  bean: [96, 60, 34],
  beanHi: [140, 92, 54],
  outline: [96, 60, 34],
};

// ---------- pixel buffer ----------
const buf = new Uint8Array(W * H * 3);
function px(x: number, y: number, c: readonly number[]): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function lerp(a: number, b: number, t: number): number { return Math.round(a + (b - a) * t); }
function mix(c1: readonly number[], c2: readonly number[], t: number): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

// Vertical gradient rectangle.
function vgrad(x0: number, y0: number, x1: number, y1: number, top: readonly number[], bot: readonly number[]): void {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) {
    const t = (y - y0) / Math.max(1, y1 - y0);
    const c = mix(top, bot, t);
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) px(x, y, c);
  }
}
function rect(x0: number, y0: number, x1: number, y1: number, c: readonly number[]): void {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) px(x, y, c);
}
// Filled disc via scanlines.
function disc(cx: number, cy: number, r: number, c: readonly number[]): void {
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, Math.ceil(cy + r)); y++) {
    const dy = y - cy;
    const dx = Math.sqrt(Math.max(0, r * r - dy * dy));
    for (let x = Math.max(0, Math.floor(cx - dx)); x <= Math.min(W - 1, Math.ceil(cx + dx)); x++) px(x, y, c);
  }
}
// Filled ellipse via scanlines.
function ellipse(cx: number, cy: number, rx: number, ry: number, c: readonly number[]): void {
  for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(H - 1, Math.ceil(cy + ry)); y++) {
    const dy = (y - cy) / ry;
    const dx = rx * Math.sqrt(Math.max(0, 1 - dy * dy));
    for (let x = Math.max(0, Math.floor(cx - dx)); x <= Math.min(W - 1, Math.ceil(cx + dx)); x++) px(x, y, c);
  }
}
// Thick line (draws discs along the segment).
function thickLine(x0: number, y0: number, x1: number, y1: number, w: number, c: readonly number[]): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(len));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, w / 2, c);
  }
}
// Arc stroke: points on a circle between start/end angles (radians), drawn as discs.
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: readonly number[]): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (a1 - a0) * (i / steps);
    disc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, w / 2, c);
  }
}
// Rounded rectangle: rect + corner discs.
function rrect(x0: number, y0: number, x1: number, y1: number, r: number, c: readonly number[]): void {
  rect(x0 + r, y0, x1 - r, y1, c);
  rect(x0, y0 + r, x1, y1 - r, c);
  disc(x0 + r, y0 + r, r, c); disc(x1 - r, y0 + r, r, c);
  disc(x0 + r, y1 - r, r, c); disc(x1 - r, y1 - r, r, c);
}

// ---------- PNG encoder (stdlib only) ----------
const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c;
}
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function encodePNG(): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W); dv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const png = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

// ---------- scene: "Sunrise Counter Barista" ----------
function drawScene(): void {
  // Wall.
  vgrad(0, 0, W - 1, H - 1, C.wallTop, C.wallBot);

  // Morning glow behind the robot.
  disc(512, 430, 300, [255, 232, 176]);
  disc(512, 430, 250, [255, 238, 190]);

  // --- Sunrise window (arched, centered) ---
  // Sky: arch disc + rect.
  disc(512, 210, 280, C.skyTop);
  vgrad(232, 120, 792, 560, C.skyTop, C.skyBot);
  // Re-apply arch top over the gradient seam: sky disc again in top color blend.
  disc(512, 210, 280, C.skyTop);
  // Sun rays (upper-left of the window, clear of the robot's head).
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    thickLine(360 + Math.cos(a) * 94, 230 + Math.sin(a) * 94,
      360 + Math.cos(a) * 130, 230 + Math.sin(a) * 130, 10, C.ray);
  }
  // Sun.
  disc(360, 230, 82, C.sun);
  disc(360, 230, 66, C.sunCore);
  // Clouds.
  ellipse(292, 168, 56, 15, C.cream);
  ellipse(322, 158, 38, 12, C.cream);
  ellipse(680, 235, 56, 16, C.cream);
  ellipse(712, 226, 38, 12, C.cream);
  // Birds.
  arc(720, 178, 12, Math.PI, Math.PI * 2, 5, C.ink);
  arc(648, 205, 10, Math.PI, Math.PI * 2, 5, C.ink);
  // Garden hills at the window base.
  ellipse(360, 580, 240, 80, C.sageLight);
  ellipse(690, 590, 220, 70, C.plant);
  // Window frame: arch + sides + mullions + sill.
  arc(512, 210, 280, Math.PI, Math.PI * 2, 20, C.windowFrame);
  rect(222, 200, 242, 560, C.windowFrame);
  rect(782, 200, 802, 560, C.windowFrame);
  rect(502, 200, 522, 560, C.windowFrame);
  rect(232, 380, 792, 398, C.windowFrame);
  rect(206, 560, 818, 584, C.windowSill);
  rect(206, 584, 818, 592, C.windowFrame);

  // --- Checkerboard floor ---
  const sq = 128;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      const y0 = 820 + row * sq;
      const y1 = Math.min(H - 1, y0 + sq - 1);
      rect(col * sq, y0, col * sq + sq - 1, y1, (row + col) % 2 === 0 ? C.floorCream : C.floorTerra);
    }
  }
  // Soft shadow under the counter.
  rect(60, 820, 964, 836, C.floorShade);

  // --- Robot (behind the counter) ---
  // Ears.
  disc(340, 430, 26, C.copperLight);
  disc(340, 430, 13, C.copperDark);
  disc(684, 430, 26, C.copperLight);
  disc(684, 430, 13, C.copperDark);
  // Body (round torso).
  ellipse(512, 660, 218, 168, C.copper);
  ellipse(512, 660, 218, 168, C.copper); // solid fill
  ellipse(512, 700, 150, 110, C.copperLight);
  // Belly plate.
  ellipse(512, 690, 120, 84, C.cream);
  // Head.
  disc(512, 420, 170, C.copper);
  disc(512, 420, 170, C.copper);
  // Face shading: warm cheek glow under the head.
  ellipse(512, 520, 120, 46, C.copperLight);
  // Beanie (sage, knitted): cap + ribbed brim + pompom.
  ellipse(512, 272, 172, 106, C.beanie);
  disc(512, 226, 36, C.pompom);
  disc(512, 226, 36, C.pompom);
  disc(512, 226, 22, C.cream);
  rrect(344, 322, 680, 372, 18, C.beanieRib);
  for (let x = 368; x <= 656; x += 24) rect(x, 326, x + 6, 368, C.beanie);
  // Happy closed-arc eyes.
  arc(438, 446, 26, Math.PI, Math.PI * 2, 10, C.ink);
  arc(586, 446, 26, Math.PI, Math.PI * 2, 10, C.ink);
  // Blush.
  ellipse(402, 496, 28, 16, C.blush);
  ellipse(622, 496, 28, 16, C.blush);
  // Smile.
  arc(512, 486, 42, Math.PI * 0.18, Math.PI * 0.82, 9, C.ink);
  // Apron (cream) on the visible chest band below the chin.
  rrect(436, 592, 588, 652, 22, C.apron);
  rrect(494, 614, 530, 648, 7, C.sageLight);

  // --- Wooden café counter (covers the robot's lower body) ---
  rect(60, 650, 964, 678, C.woodLight);
  rect(60, 678, 964, 688, C.woodDark);
  rect(60, 688, 964, 820, C.wood);
  for (let x = 172; x < 964; x += 112) rect(x, 688, x + 5, 820, C.woodDark);
  rect(60, 688, 964, 696, C.woodLight);

  // --- Potted plant on the counter (left) ---
  ellipse(190, 548, 16, 56, C.plant);
  ellipse(162, 570, 14, 44, C.plantDark);
  ellipse(218, 570, 14, 44, C.plant);
  ellipse(190, 532, 12, 40, C.plantDark);
  rrect(148, 606, 232, 664, 10, C.pot);
  rect(140, 598, 240, 620, C.potDark);
  rect(156, 622, 224, 628, C.potDark);

  // --- Coffee beans on the counter (right) ---
  ellipse(812, 668, 17, 12, C.bean);
  thickLine(800, 668, 824, 668, 3, C.beanHi);
  ellipse(852, 682, 17, 12, C.bean);
  thickLine(840, 682, 864, 682, 3, C.beanHi);
  ellipse(890, 664, 17, 12, C.bean);
  thickLine(878, 664, 902, 664, 3, C.beanHi);

  // --- Espresso cup held with BOTH hands, on a saucer ---
  // Saucer.
  ellipse(512, 694, 76, 16, C.saucer);
  ellipse(512, 692, 76, 14, C.saucerEdge);
  ellipse(512, 690, 66, 11, C.saucer);
  // Arms reaching over the counter to the cup.
  thickLine(398, 592, 466, 650, 36, C.copper);
  thickLine(626, 592, 558, 650, 36, C.copper);
  // Cup body.
  rrect(476, 610, 548, 688, 12, C.cup);
  rect(476, 610, 548, 622, C.cupShade);
  // Coffee surface.
  ellipse(512, 614, 34, 10, C.coffee);
  ellipse(512, 614, 24, 6, [120, 76, 44]);
  // Cup handle (right side).
  arc(552, 650, 20, -Math.PI * 0.55, Math.PI * 0.55, 9, C.cup);
  // Hands gripping the cup.
  disc(470, 650, 21, C.copperLight);
  disc(554, 650, 21, C.copperLight);
  disc(470, 650, 11, C.copper);
  disc(554, 650, 11, C.copper);
  // Steam: two small soft curls just above the cup, staying below the chin.
  arc(500, 594, 10, Math.PI * 0.9, Math.PI * 2.1, 7, C.steam);
  arc(524, 576, 10, Math.PI * -0.1, Math.PI * 1.1, 7, C.steam);
}

// ---------- main ----------
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR;
  if (!outDir) throw new Error("MAKEFUN_OUTPUT_DIR is not set");
  mkdirSync(outDir, { recursive: true });
  drawScene();
  const png = encodePNG();
  if (png.length > 1048576) throw new Error(`PNG too large: ${png.length} bytes`);
  const outPath = join(outDir, "entry.png");
  writeFileSync(outPath, png);
  try { chmodSync(outPath, 0o644); } catch { /* best effort only */ }
  // Sanity: resolve data via import.meta.url (never process.cwd()).
  void dirname(fileURLToPath(import.meta.url));
}

main();
