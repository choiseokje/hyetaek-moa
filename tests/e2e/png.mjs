// png.mjs - read PNG size from the IHDR header, and decode 8-bit RGB/RGBA PNGs (what Chrome writes). node:zlib only.
import { inflateSync } from 'node:zlib';

/** Width and height from the IHDR chunk (bytes 16-23), after checking the PNG signature. */
export function pngSize(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('ascii', 12, 16) !== 'IHDR') throw new Error('not a PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Decode a non-interlaced 8-bit RGB (type 2) or RGBA (type 6) PNG into raw pixels. */
export function decodePng(buf) {
  const { width, height } = pngSize(buf);
  const [depth, type, , , interlace] = buf.subarray(24, 29);
  if (depth !== 8 || (type !== 2 && type !== 6) || interlace) throw new Error(`unsupported PNG (depth ${depth}, type ${type})`);
  const idat = [];
  for (let pos = 8; pos < buf.length;) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('ascii', pos + 4, pos + 8);
    if (kind === 'IDAT') idat.push(buf.subarray(pos + 8, pos + 8 + len));
    if (kind === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = inflateSync(Buffer.concat(idat)), data = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? data[row + x - bpp] : 0, b = y ? data[row + x - stride] : 0, c = x >= bpp && y ? data[row + x - stride - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
      data[row + x] = (raw[src + x] + pred) & 255;
    }
  }
  return { width, height, channels: bpp, data };
}

/** Mean luma (0-255, Rec. 601) of a decoded image, optionally of the rows [y0, y1). */
export function meanLuma({ width, height, channels, data }, y0 = 0, y1 = height) {
  let sum = 0;
  for (let i = y0 * width * channels; i < y1 * width * channels; i += channels) sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return sum / ((y1 - y0) * width);
}
