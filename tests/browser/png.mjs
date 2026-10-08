// A small PNG reader and writer and a pixel comparer, so browser tests can compare screenshots without any package.
import zlib from 'node:zlib';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

// Decode an 8-bit RGB or RGBA, non-interlaced PNG (what Edge produces) into { width, height, data: Uint8Array RGBA }.
export function decodePng(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 8 || SIGNATURE.some((b, i) => buf[i] !== b)) throw new Error('Not a PNG file (bad signature).');
  let pos = 8, header = null; const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('latin1', pos + 4, pos + 8), body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') header = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (!header) throw new Error('PNG has no IHDR chunk.');
  const { width, height } = header;
  if (header.interlace !== 0) throw new Error('Interlaced PNG files are not supported.');
  if (header.depth !== 8) throw new Error(`Only 8-bit PNG files are supported (got ${header.depth}-bit).`);
  const channels = header.color === 6 ? 4 : header.color === 2 ? 3 : 0;
  if (!channels) throw new Error(`Unsupported PNG color type ${header.color}; only RGB (2) and RGBA (6) are read.`);
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * channels;
  if (raw.length < height * (stride + 1)) throw new Error('PNG pixel data is shorter than its header says.');
  const px = new Uint8Array(height * stride), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, prev = row - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x];
      const a = x >= channels ? px[row + x - channels] : 0; // left
      const b = y ? px[prev + x] : 0; // up
      const c = y && x >= channels ? px[prev + x - channels] : 0; // up-left
      let add;
      switch (filter) {
        case 0: add = 0; break;
        case 1: add = a; break;
        case 2: add = b; break;
        case 3: add = (a + b) >> 1; break;
        case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; break; }
        default: throw new Error(`Unknown PNG row filter ${filter} on row ${y}.`);
      }
      px[row + x] = (v + add) & 255;
    }
  }
  for (let i = 0, n = width * height; i < n; i++) {
    data[i * 4] = px[i * channels]; data[i * 4 + 1] = px[i * channels + 1]; data[i * 4 + 2] = px[i * channels + 2];
    data[i * 4 + 3] = channels === 4 ? px[i * 4 + 3] : 255;
  }
  return { width, height, data };
}

// Encode { width, height, data: RGBA } as an 8-bit RGBA PNG (no filters), for test fixtures and side-by-side review images.
export function encodePng({ width, height, data }) {
  const chunk = (type, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(tb) >>> 0);
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1); }
  return Buffer.concat([Buffer.from(SIGNATURE), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// The share of pixels (0 to 1, of ALL pixels) where any channel differs by MORE than tol.
// Pixels inside an `ignore` rectangle [x, y, w, h] never count. Images of different sizes are completely different (1).
export function diffRatio(a, b, { tol = 16, ignore = [] } = {}) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  const { width, height } = a, da = a.data, db = b.data;
  const skip = ignore.length ? new Uint8Array(width * height) : null;
  for (const [x, y, w, h] of ignore) {
    for (let yy = Math.max(0, y); yy < Math.min(height, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(width, x + w); xx++) skip[yy * width + xx] = 1;
  }
  let bad = 0;
  for (let i = 0, n = width * height; i < n; i++) {
    if (skip && skip[i]) continue;
    const o = i * 4;
    if (Math.abs(da[o] - db[o]) > tol || Math.abs(da[o + 1] - db[o + 1]) > tol || Math.abs(da[o + 2] - db[o + 2]) > tol || Math.abs(da[o + 3] - db[o + 3]) > tol) bad++;
  }
  return width * height ? bad / (width * height) : 0;
}
