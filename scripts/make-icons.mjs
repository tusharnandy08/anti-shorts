// Generates the extension PNG icons with zero dependencies:
// a saffron diya-flame glyph on a dark square, rasterised by hand.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "icons");
mkdirSync(OUT, { recursive: true });

const BG = [11, 10, 9];
const FLAME = [232, 163, 61];
const CORE = [255, 232, 186];

function crc32(buf) {
  let c, table = [];
  for (let n = 0; n < 256; n++) {
    c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  let o = 0;
  for (let y = 0; y < size; y++) {
    raw[o++] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x, y, size);
      raw[o++] = r; raw[o++] = g; raw[o++] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 2;   // truecolour
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.max(0, Math.min(1, t))));

// Diya flame: a round bulb at the bottom drawn out into a fine point at the top.
const CX = 0.5, TIP = 0.10, BULB_Y = 0.66, BULB_R = 0.235;

function halfWidthAt(v) {
  if (v >= BULB_Y) {                            // lower hemisphere of the bulb
    const dy = (v - BULB_Y) / BULB_R;
    return dy > 1 ? -1 : BULB_R * Math.sqrt(1 - dy * dy);
  }
  if (v <= TIP) return -1;
  const t = (v - TIP) / (BULB_Y - TIP);         // 0 at tip, 1 at bulb equator
  return BULB_R * Math.pow(Math.sin(t * Math.PI * 0.5), 1.7);
}

function pixel(px, py, size) {
  const u = (px + 0.5) / size;
  const v = (py + 0.5) / size;
  const hw = halfWidthAt(v);
  if (hw <= 0) return BG;

  const d = Math.abs(u - CX);
  const edge = 1.1 / size;                      // one-pixel feather
  if (d > hw + edge) return BG;

  const inside = Math.min(1, (hw + edge - d) / (2 * edge));
  const depth = Math.max(0, 1 - (d / hw) ** 1.8);
  const core = depth * Math.max(0, Math.min(1, (v - 0.34) / 0.3));
  return mix(BG, mix(FLAME, CORE, core), inside);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(OUT, `icon${size}.png`), png(size, pixel));
  console.log(`icons/icon${size}.png`);
}
