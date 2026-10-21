// Installation 1.6 Task 8 (review I-1): made-up camera data for the photo tests. A real TIFF structure, as a phone writes it: IFD0 points
// (tag 0x8825 GPSInfo) to a GPS IFD with LatitudeRef, Latitude, LongitudeRef and Longitude (rationals). Nothing here comes from a real photo.
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const entry = (tag, type, count, value) => Buffer.concat([u16(tag), u16(type), u32(count), Buffer.isBuffer(value) ? value : u32(value)]);
const rationals = (...pairs) => Buffer.concat(pairs.flatMap(([a, b]) => [u32(a), u32(b)]));
// { tiff, gps }: the whole TIFF block, and the bytes of its GPS IFD with its rationals (what must never remain in a stored photo)
export function gpsTiff() {
  const lat = rationals([30, 1], [2, 1], [4000, 100]), lon = rationals([31, 1], [14, 1], [857, 100]);
  const head = Buffer.concat([Buffer.from('MM'), u16(42), u32(8)]);
  const ifd0 = Buffer.concat([u16(1), entry(0x8825, 4, 1, 26), u32(0)]); // 8 .. 26
  const gpsIfd = Buffer.concat([u16(4), entry(1, 2, 2, Buffer.from('N\0\0\0', 'latin1')), entry(2, 5, 3, 80), entry(3, 2, 2, Buffer.from('E\0\0\0', 'latin1')), entry(4, 5, 3, 104), u32(0)]); // 26 .. 80
  const tiff = Buffer.concat([head, ifd0, gpsIfd, lat, lon]);
  return { tiff, gps: tiff.subarray(26) };
}
// JPEG pieces
export const seg = (marker, body) => { const b = Buffer.from(body); const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
export const SOI = Buffer.from([0xff, 0xd8]), EOI = Buffer.from([0xff, 0xd9]);
export const JFIF = seg(0xe0, Buffer.from('4a46494600010100000100010000', 'hex'));
export const DQT = seg(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)]));
export const SOF0 = seg(0xc0, Buffer.from('080008000801011100', 'hex')); // 8-bit, 8 x 8, one component
// one scan with its coded bytes (a stuffed FF00 and a restart marker inside, as real data has)
export const scan = (bytes = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]) => Buffer.concat([seg(0xda, Buffer.from('010100003f00', 'hex')), Buffer.from(bytes)]);
export const exifApp1 = () => seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), gpsTiff().tiff]));
// A JPEG carrying the GPS IFD in every place a camera or an editor may put it: APP1 before the frame, APP11 (JUMBF/C2PA), COM, an APP1
// between two progressive scans, and an MPF secondary image (with its own Exif) after the first end of image, plus a vendor trailer.
export function jpegEverywhere() {
  const { tiff } = gpsTiff();
  const app11 = seg(0xeb, Buffer.concat([Buffer.from('JP\0\x01jumb', 'latin1'), Buffer.from('Exif\0\0', 'latin1'), tiff]));
  const com = seg(0xfe, Buffer.concat([Buffer.from('GPS ', 'latin1'), tiff]));
  const primary = Buffer.concat([SOI, exifApp1(), JFIF, app11, DQT, SOF0, com, scan(), exifApp1(), scan([0x9a, 0xbc]), EOI]);
  const secondary = Buffer.concat([SOI, exifApp1(), DQT, SOF0, scan([0x01]), EOI]);
  return { file: Buffer.concat([primary, secondary, Buffer.from('VENDOR-TRAILER', 'latin1'), tiff]),
    clean: Buffer.concat([SOI, JFIF, DQT, SOF0, scan(), scan([0x9a, 0xbc]), EOI]) };
}
// the shape of a JPEG an image reader can open: SOI first, a frame, a scan, EOI last and only once
export function jpegShapeOk(b) {
  const n = (m) => { let c = 0; for (let i = 0; i + 1 < b.length; i++) if (b[i] === 0xff && b[i + 1] === m) c++; return c; };
  return b[0] === 0xff && b[1] === 0xd8 && b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9 && n(0xc0) >= 1 && n(0xda) >= 1 && n(0xd9) === 1 && n(0xd8) === 1;
}
