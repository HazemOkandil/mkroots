// Dev tool (not shipped): renders public/mk-monogram.svg centred on the page colour #141312 with Edge headless and writes
//   public/icon-192.png, public/icon-512.png and for-each-computer/dentflow.ico (PNG entries at 16, 32, 48 and 256 px).
// Run: node tools/dev/make-icons.mjs        (needs Microsoft Edge; set EDGE_PATH if it is not in the usual place)
// The generated files are committed, so this only needs to run again if the monogram changes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launchEdge } from '../../tests/browser/cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAGE_COLOUR = '#141312';
// Share of the square the monogram fills. Small sizes get less empty margin so the letters stay readable.
const FILL = { 16: 0.92, 32: 0.88, 48: 0.84, 192: 0.72, 256: 0.76, 512: 0.72 };

// ICO file: a 6-byte header, one 16-byte directory entry per image, then the image data. Each image is a whole PNG file.
// Width/height bytes hold 0 for 256.
export function packIco(pngs) {
  const head = Buffer.alloc(6 + pngs.length * 16); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, buf }, i) => {
    const o = 6 + i * 16;
    head[o] = size >= 256 ? 0 : size; head[o + 1] = size >= 256 ? 0 : size; head[o + 2] = 0; head[o + 3] = 0;
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.buf)]);
}

async function render(browser, svgUrl, size, dir) {
  const page = await browser.newPage({ width: size, height: size });
  try {
    const file = path.join(dir, `icon-${size}.html`);
    fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:${PAGE_COLOUR};width:${size}px;height:${size}px;display:grid;place-items:center;overflow:hidden">` +
      `<img id="m" src="${svgUrl}" style="width:${(FILL[size] * 100).toFixed(1)}vmin;height:${(FILL[size] * 100).toFixed(1)}vmin">`);
    await page.goto(pathToFileURL(file).href);
    await page.waitFor('(() => { const i = document.getElementById("m"); return i.complete && i.naturalWidth > 0; })()');
    await page.eval('document.getElementById("m").decode().then(() => true)');
    return await page.screenshot();
  } finally { await page.close(); }
}

async function main() {
  const svg = path.join(ROOT, 'public', 'mk-monogram.svg');
  if (!fs.existsSync(svg)) throw new Error('public/mk-monogram.svg is missing.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-icons-'));
  const browser = await launchEdge();
  try {
    const png = {};
    for (const size of [16, 32, 48, 192, 256, 512]) png[size] = await render(browser, pathToFileURL(svg).href, size, dir);
    fs.writeFileSync(path.join(ROOT, 'public', 'icon-192.png'), png[192]);
    fs.writeFileSync(path.join(ROOT, 'public', 'icon-512.png'), png[512]);
    const ico = packIco([16, 32, 48, 256].map((size) => ({ size, buf: png[size] })));
    fs.writeFileSync(path.join(ROOT, 'for-each-computer', 'dentflow.ico'), ico);
    console.log(`icon-192.png ${png[192].length} bytes, icon-512.png ${png[512].length} bytes, dentflow.ico ${ico.length} bytes`);
  } finally { await browser.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
