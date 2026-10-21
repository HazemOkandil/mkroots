// Installation 1.6 Task 8: the photo store's pure rules (Site spec 17.5, Installation spec 10.3 "location data is removed"). Like
// site-schedule.test.mjs, this runs the block between the "photo-meta" markers in server.js in a fresh context, with no server.
// Every image here is a few bytes made in this file with the right shape, never a real photo.
// Run: node --test tests/unit/photo-meta.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> photo-meta'), end = src.indexOf('// <<< photo-meta');
  assert.ok(start >= 0 && end > start, 'server.js has the photo-meta block');
  return vm.runInNewContext(src.slice(start, end) + '\n;({ PHOTO_EXT, PHOTO_MIME, photoMagicOk, stripPhotoMeta })', { Buffer });
}
const GPS = Buffer.from('GPSLatitude 30.0444', 'latin1');
const has = (b, s) => b.includes(Buffer.from(s, 'latin1'));

// JPEG
const seg = (marker, body) => { const b = Buffer.from(body); const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const JFIF = seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1'));
const ICC = seg(0xe2, Buffer.from('ICC_PROFILE\0colours', 'latin1'));
const SCAN = Buffer.concat([seg(0xda, Buffer.from('010100003f00', 'hex')), Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd9])]);
const jpeg = (...parts) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...parts, SCAN]);
// PNG
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); Buffer.from(data).copy(b, 8); return b; };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// WebP
const riff = (type, data) => { const pad = data.length & 1; const b = Buffer.alloc(8 + data.length + pad); b.write(type, 0, 'latin1'); b.writeUInt32LE(data.length, 4); Buffer.from(data).copy(b, 8); return b; };
const webp = (...chunks) => { const body = Buffer.concat(chunks); const h = Buffer.alloc(12); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(body.length + 4, 4); h.write('WEBP', 8, 'latin1'); return Buffer.concat([h, body]); };
// HEIF (ISO-BMFF): ftyp, meta { hdlr, iinf { infe(1 'hvc1'), infe(2 'Exif'), infe(3 'mime' XMP) }, iloc }, mdat
const box = (type, ...parts) => { const body = Buffer.concat(parts.map((p) => Buffer.from(p))); const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
const full = (type, v, ...parts) => box(type, Buffer.from([v, 0, 0, 0]), ...parts);
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
function heif() {
  const image = Buffer.from('HEVC-IMAGE-DATA', 'latin1'), exif = Buffer.concat([u32(6), Buffer.from('Exif\0\0MM\0*', 'latin1'), GPS]), xmp = Buffer.from('<x:xmpmeta><exif:GPSLatitude>30</exif:GPSLatitude></x:xmpmeta>', 'latin1');
  const infe = (id, type, extra = '') => full('infe', 2, u16(id), u16(0), Buffer.from(type, 'latin1'), Buffer.from('\0' + extra, 'latin1'));
  const iinf = full('iinf', 0, u16(3), infe(1, 'hvc1'), infe(2, 'Exif'), infe(3, 'mime', 'application/rdf+xml\0'));
  const build = (offs) => {
    // iloc v0: offset_size 4, length_size 4, base_offset_size 0; one extent each
    const item = (id, off, len) => Buffer.concat([u16(id), u16(0), u16(1), u32(off), u32(len)]);
    const iloc = full('iloc', 0, Buffer.from([0x44, 0x00]), u16(3), item(1, offs[0], image.length), item(2, offs[1], exif.length), item(3, offs[2], xmp.length));
    const meta = full('meta', 0, full('hdlr', 0, u32(0), Buffer.from('pict', 'latin1'), Buffer.alloc(12), Buffer.from('\0')), iinf, iloc);
    const ftyp = box('ftyp', Buffer.from('heic\0\0\0\0mif1heic', 'latin1'));
    return { head: Buffer.concat([ftyp, meta]), mdat: box('mdat', image, exif, xmp) };
  };
  const first = build([0, 0, 0]), start = first.head.length + 8;
  const { head, mdat } = build([start, start + image.length, start + image.length + exif.length]);
  return { file: Buffer.concat([head, mdat]), image, at: { image: start, exif: start + image.length, xmp: start + image.length + exif.length }, exif, xmp };
}

test('the allow-list and the content types come from the extension', () => {
  const { PHOTO_EXT, PHOTO_MIME } = load();
  assert.deepEqual([...PHOTO_EXT], ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);
  assert.deepEqual({ ...PHOTO_MIME }, { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' });
});

test('magic bytes for JPEG, PNG and WebP (HEIC/HEIF have none to check)', () => {
  const { photoMagicOk } = load();
  const J = jpeg(JFIF), P = Buffer.concat([PNG_SIG, chunk('IEND', Buffer.alloc(0))]), W = webp(riff('VP8 ', Buffer.from([1, 2, 3, 4])));
  assert.equal(photoMagicOk(J, '.jpg'), true); assert.equal(photoMagicOk(J, '.jpeg'), true);
  assert.equal(photoMagicOk(P, '.png'), true); assert.equal(photoMagicOk(W, '.webp'), true);
  assert.equal(photoMagicOk(P, '.jpg'), false); assert.equal(photoMagicOk(J, '.png'), false); assert.equal(photoMagicOk(J, '.webp'), false);
  assert.equal(photoMagicOk(Buffer.from('GIF89a'), '.jpg'), false); assert.equal(photoMagicOk(Buffer.alloc(0), '.png'), false);
  assert.equal(photoMagicOk(heif().file, '.heic'), true);
});

test('JPEG: every APP1 (Exif, XMP) and APP13 segment goes; everything else is kept byte for byte', () => {
  const { stripPhotoMeta } = load();
  const exif = seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0MM\0*', 'latin1'), GPS])), xmp = seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<GPS/>', 'latin1'));
  const iptc = seg(0xed, Buffer.from('Photoshop 3.0\0GPS city', 'latin1'));
  const out = stripPhotoMeta(jpeg(exif, JFIF, xmp, ICC, iptc), '.jpg');
  assert.deepEqual(out, jpeg(JFIF, ICC));
  assert.equal(has(out, 'GPS'), false);
  const clean = jpeg(JFIF, ICC);
  assert.deepEqual(stripPhotoMeta(clean, '.jpeg'), clean, 'nothing to remove: the same bytes');
  // fill bytes before a marker, and restart markers, are walked over
  assert.deepEqual(stripPhotoMeta(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), exif, JFIF, SCAN]), '.jpg'), Buffer.concat([Buffer.from([0xff, 0xd8]), JFIF, SCAN]));
  // a broken file is not a photo
  for (const bad of [Buffer.from([0xff, 0xd8, 0x00, 0x01]), Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe1, 0x40, 0x00, 1, 2])]), Buffer.from([0xff, 0xd8])])
    assert.equal(stripPhotoMeta(bad, '.jpg'), null, bad.toString('hex'));
});

test('PNG: eXIf and text chunks go; the image chunks stay', () => {
  const { stripPhotoMeta } = load();
  const ihdr = chunk('IHDR', Buffer.alloc(13)), idat = chunk('IDAT', Buffer.from([1, 2, 3])), iend = chunk('IEND', Buffer.alloc(0));
  const out = stripPhotoMeta(Buffer.concat([PNG_SIG, ihdr, chunk('eXIf', GPS), chunk('tEXt', Buffer.from('GPS\0x')), chunk('iTXt', Buffer.from('XML:com.adobe.xmp\0GPS')), chunk('zTXt', Buffer.from('a\0b')), idat, iend]), '.png');
  assert.deepEqual(out, Buffer.concat([PNG_SIG, ihdr, idat, iend]));
  assert.equal(stripPhotoMeta(Buffer.concat([PNG_SIG, ihdr, idat]), '.png'), null, 'no IEND: cut short');
  assert.equal(stripPhotoMeta(Buffer.concat([PNG_SIG, Buffer.from([0, 0, 0, 99]), Buffer.from('IDAT')]), '.png'), null);
});

test('WebP: the EXIF and XMP chunks go, the VP8X flags say so, the RIFF size is right', () => {
  const { stripPhotoMeta } = load();
  const vp8x = Buffer.alloc(10); vp8x[0] = 0x2c; // ICC + EXIF + XMP
  const img = riff('VP8 ', Buffer.from([1, 2, 3])); // an odd length: padded
  const out = stripPhotoMeta(webp(riff('VP8X', vp8x), img, riff('EXIF', Buffer.concat([Buffer.from('MM\0*'), GPS])), riff('XMP ', Buffer.from('<GPS/>'))), '.webp');
  const want = Buffer.from(vp8x); want[0] = 0x20;
  assert.deepEqual(out, webp(riff('VP8X', want), img));
  assert.equal(out.readUInt32LE(4), out.length - 8);
  assert.equal(has(out, 'GPS'), false);
  assert.equal(stripPhotoMeta(webp(riff('VP8 ', Buffer.from([1, 2]))).subarray(0, 18), '.webp'), null, 'a chunk longer than the file');
});

test('HEIC/HEIF: the Exif and XMP items are blanked where they lie; the image and the layout are untouched', () => {
  const { stripPhotoMeta } = load();
  const h = heif();
  assert.equal(has(h.file, 'GPS'), true);
  const out = stripPhotoMeta(h.file, '.heic');
  assert.equal(out.length, h.file.length);
  assert.equal(has(out, 'GPS'), false); assert.equal(has(out, 'Exif\0\0MM'), false); // (the item's declaration, type 'Exif', stays)
  assert.deepEqual(out.subarray(0, h.at.image), h.file.subarray(0, h.at.image), 'the boxes are the same');
  assert.deepEqual(out.subarray(h.at.image, h.at.image + h.image.length), h.image, 'the image data is the same');
  assert.ok(out.subarray(h.at.exif, h.at.exif + h.exif.length).every((x) => x === 0));
  assert.ok(out.subarray(h.at.xmp, h.at.xmp + h.xmp.length).every((x) => x === 0));
  assert.deepEqual(stripPhotoMeta(out, '.heif'), out, 'a second pass changes nothing');
  // not a HEIF file at all, or an item that points outside the file
  assert.equal(stripPhotoMeta(Buffer.from('not a heic file at all'), '.heic'), null);
  // the second item's extent offset: after the type (4), version and flags (4), the sizes (2), the count (2) and the first item (14), its id, reference and count (6)
  const L = h.file.indexOf(Buffer.from('iloc')), broken = Buffer.from(h.file); broken.writeUInt32BE(h.file.length + 50, L + 4 + 4 + 2 + 2 + 14 + 6);
  assert.equal(stripPhotoMeta(broken, '.heic'), null);
});

test('an unknown extension is never a photo', () => {
  const { stripPhotoMeta, photoMagicOk } = load();
  assert.equal(stripPhotoMeta(jpeg(JFIF), '.gif'), null);
  assert.equal(photoMagicOk(jpeg(JFIF), '.gif'), false);
});
