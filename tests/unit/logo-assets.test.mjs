// Task 19: the vector logo files, the icons made from the monogram, the manifest and the references.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../browser/png.mjs';
import { packIco } from '../../tools/dev/make-icons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f));
const pngSize = (f) => { const b = read(f); assert.equal(b.toString('latin1', 1, 4), 'PNG', f + ' is a PNG'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
// Parse an ICO: ICONDIR (reserved 0, type 1, count) then 16-byte ICONDIRENTRY records, each pointing at its image data.
const icoEntries = (f) => {
  const b = Buffer.isBuffer(f) ? f : read(f);
  assert.equal(b.readUInt16LE(0), 0, 'ICO reserved word'); assert.equal(b.readUInt16LE(2), 1, 'ICO type is 1 (icon)');
  const n = b.readUInt16LE(4), out = [];
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 16, w = b[o] || 256, h = b[o + 1] || 256, len = b.readUInt32LE(o + 8), off = b.readUInt32LE(o + 12);
    assert.ok(off + len <= b.length, 'entry data lies inside the file');
    const isPng = b.subarray(off, off + 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    out.push({ size: w, h, isPng, len, off, bpp: b.readUInt16LE(o + 6), data: b.subarray(off, off + len) });
  }
  return out;
};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const grep = (dir, re) => walk(path.join(ROOT, dir)).filter((f) => re.test(fs.readFileSync(f, 'latin1')));

test('vector logos are the design files', () => { for (const f of ['mk-roots-logo.svg', 'mk-monogram.svg']) assert.ok(read(`public/${f}`).equals(read(`docs/design/logo/${f}`))); });

test('png icons and ico', () => {
  assert.deepEqual(pngSize('public/icon-192.png'), [192, 192]); assert.deepEqual(pngSize('public/icon-512.png'), [512, 512]);
  assert.deepEqual(icoEntries('for-each-computer/dentflow.ico').map((e) => e.size).sort((a, b) => a - b), [16, 32, 48, 256]);
  assert.ok(icoEntries('for-each-computer/dentflow.ico').every((e) => e.isPng));
});

test('icons are the monogram on the page colour, not blank', () => {
  for (const f of ['public/icon-192.png', 'public/icon-512.png']) {
    const { width, height, data } = decodePng(read(f)); const at = (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
    assert.deepEqual(at(2, 2), [0x14, 0x13, 0x12, 255], f + ' corner is #141312');
    let gold = 0; for (let i = 0; i < data.length; i += 4) if (data[i] > 0xC0 && data[i + 1] > 0x90 && data[i + 2] < 0xA0 && data[i] - data[i + 2] > 50) gold++;
    assert.ok(gold > width * height * 0.03, f + ' has gold monogram pixels');
  }
  for (const e of icoEntries('for-each-computer/dentflow.ico')) {
    const img = decodePng(e.data); assert.deepEqual([img.width, img.height], [e.size, e.size], 'ICO entry header matches its PNG');
    assert.deepEqual([...img.data.subarray(0, 4)], [0x14, 0x13, 0x12, 255], `${e.size}px entry corner is #141312`);
  }
});

test('packIco builds a valid ICO with PNG entries (256 stored as 0)', () => {
  const png = (n) => Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(n, 7)]);
  const ico = packIco([{ size: 256, buf: png(30) }, { size: 16, buf: png(10) }]);
  assert.equal(ico[6], 0, 'width byte for 256 is 0'); assert.equal(ico[6 + 16], 16);
  const e = icoEntries(ico); assert.deepEqual(e.map((x) => x.size), [256, 16]); assert.deepEqual(e.map((x) => x.len), [38, 18]);
  assert.equal(e[0].off, 6 + 2 * 16); assert.equal(e[1].off, 6 + 2 * 16 + 38); assert.equal(ico.length, 6 + 32 + 38 + 18);
  assert.equal(e[0].bpp, 32);
});

test('favicon.svg is the monogram on #141312 with the same viewBox', () => {
  const mono = read('public/mk-monogram.svg').toString(), fav = read('public/favicon.svg').toString();
  const vb = (s) => s.match(/<svg[^>]*\sviewBox="([^"]+)"/)[1];
  assert.equal(vb(fav), vb(mono));
  assert.match(fav, /<rect[^>]*fill="#141312"/);
  assert.ok(fav.includes('id="mk-m1"'), 'carries the monogram artwork');
  assert.ok(!/<script|\son\w+=|data:|https?:\/\/(?!www\.w3\.org)/i.test(fav), 'self-contained, no scripts or external links');
});

test('manifest and index', () => {
  const m = JSON.parse(read('public/manifest.webmanifest')); assert.equal(m.theme_color, '#141312'); assert.equal(m.background_color, '#141312');
  assert.deepEqual(m.icons.map((i) => i.src), ['/icon-192.png', '/icon-512.png']); assert.equal(m.start_url, '/');
  assert.deepEqual(m.icons.map((i) => i.sizes), ['192x192', '512x512']);
  const h = read('public/index.html').toString();
  for (const s of ['<meta name="theme-color" content="#141312">', '<link rel="icon" href="/favicon.svg" type="image/svg+xml">', '<link rel="apple-touch-icon" href="/icon-512.png">', '<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">', 'src="/mk-monogram.svg"']) assert.ok(h.includes(s), s);
});

test('the menu logo and the setup preview use the vector files; an uploaded logo still wins', () => {
  const shell = read('public/js/shell.js').toString(), setup = read('public/js/setup.js').toString(), fin = read('public/js/finance.js').toString();
  assert.match(shell, /S\.branding\.logo \|\| '\/mk-roots-logo\.svg'/, 'brandHtml falls back to the lockup');
  assert.match(shell, /alt="\$\{esc\(S\.branding\.name\)\}"/);
  assert.match(fin, /S\.branding\.logo \|\| '\/mk-monogram\.svg'/);
  assert.match(setup, /class="logo-preview" src="\$\{esc\(S\.branding\.logo \|\| '\/mk-roots-logo\.svg'\)\}"/);
});

test('no logo.png anywhere in public', () => { assert.equal(grep('public', /logo\.png/).length, 0); assert.ok(!fs.existsSync(path.join(ROOT, 'public/logo.png'))); });
