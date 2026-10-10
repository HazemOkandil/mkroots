// Checks for the Edge DevTools harness: the PNG decoder and comparer, the browser driver, and the sign-in helpers.
// Run: node --test --test-concurrency=1 tests/browser/harness.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { startDemo } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { decodePng, diffRatio } from './png.mjs';
import { signIn, signOut, noHorizontalScroll } from './ui.mjs';
import { ROLE_SCREENS, SIZES, SIGNIN_SIZES, DEPTS, DEPT_TABS, shootAll } from './screens.mjs';
import { DEMO, as } from '../helpers/client.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('edge harness drives the demo', async () => {
  const d = await startDemo(); const b = await launchEdge(); const p = await b.newPage({ width: 1440, height: 900 });
  await p.goto(d.base + '/'); await signIn(p, d, 'dlead');
  assert.equal(await p.eval('!!document.querySelector(".shell")'), true);
  const shot = decodePng(await p.screenshot()); assert.equal(shot.width, 1440); assert.equal(diffRatio(shot, shot), 0);
  assert.ok(p.requests.some((r) => r.url.endsWith('/api/me') && r.status === 200));
  await b.close(); await d.stop();
});

// ---- PNG decoder and comparer (no browser needed) ----
const crcTable = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
};
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
// Encode raw samples (channels = 3 or 4) with a chosen filter for each row.
function encodePng(w, h, samples, channels, filterOf, { bitDepth = 8, interlace = 0, colorType = channels === 4 ? 6 : 2 } = {}) {
  const stride = w * channels, rows = [];
  for (let y = 0; y < h; y++) {
    const f = filterOf(y), out = Buffer.alloc(1 + stride); out[0] = f;
    for (let x = 0; x < stride; x++) {
      const cur = samples[y * stride + x], left = x >= channels ? samples[y * stride + x - channels] : 0;
      const up = y ? samples[(y - 1) * stride + x] : 0, ul = y && x >= channels ? samples[(y - 1) * stride + x - channels] : 0;
      const pred = [0, left, up, (left + up) >> 1, paeth(left, up, ul)][f];
      out[1 + x] = (cur - pred) & 255;
    }
    rows.push(out);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = bitDepth; ihdr[9] = colorType; ihdr[12] = interlace;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const noise = (n, seed = 7) => { const a = new Uint8Array(n); let s = seed; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) & 0x7fffffff; a[i] = (s >> 16) & 255; } return a; };
const solid = (w, h, rgba) => ({ width: w, height: h, data: Uint8Array.from({ length: w * h * 4 }, (_, i) => rgba[i % 4]) });

test('decodePng reads every filter type, RGB and RGBA', () => {
  const w = 9, h = 10;
  const rgba = noise(w * h * 4); const rgb = noise(w * h * 3, 11);
  for (const f of [0, 1, 2, 3, 4]) {
    const a = decodePng(encodePng(w, h, rgba, 4, () => f));
    assert.equal(a.width, w); assert.equal(a.height, h); assert.deepEqual([...a.data], [...rgba], `RGBA filter ${f}`);
    const c = decodePng(encodePng(w, h, rgb, 3, () => f));
    const want = []; for (let i = 0; i < w * h; i++) want.push(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2], 255);
    assert.deepEqual([...c.data], want, `RGB filter ${f}`);
  }
  const mixed = decodePng(encodePng(w, h, rgba, 4, (y) => y % 5)); // all five filters in one image
  assert.deepEqual([...mixed.data], [...rgba]);
});

test('decodePng refuses what it cannot read', () => {
  const w = 4, h = 4, px = noise(w * h * 4);
  assert.throws(() => decodePng(Buffer.from('not a png at all')), /PNG/i);
  assert.throws(() => decodePng(encodePng(w, h, px, 4, () => 0, { interlace: 1 })), /interlaced/i);
  assert.throws(() => decodePng(encodePng(w, h, px, 4, () => 0, { bitDepth: 16 })), /8-bit/i);
  assert.throws(() => decodePng(encodePng(w, h, px, 4, () => 0, { colorType: 3 })), /color type|colour type/i);
});

test('diffRatio counts pixels whose channels differ by more than the tolerance', () => {
  const a = solid(10, 10, [20, 30, 40, 255]);
  assert.equal(diffRatio(a, a), 0);
  const one = { ...a, data: Uint8Array.from(a.data) }; one.data[(5 * 10 + 5) * 4] += 100;
  assert.equal(diffRatio(a, one), 0.01);
  assert.equal(diffRatio(a, one, { tol: 100 }), 0, 'a difference equal to the tolerance is not counted');
  assert.equal(diffRatio(a, one, { tol: 99 }), 0.01);
  const near = { ...a, data: Uint8Array.from(a.data) }; near.data[0] += 16; assert.equal(diffRatio(a, near), 0, 'exactly 16 is within the default tolerance');
  near.data[0] += 1; assert.equal(diffRatio(a, near), 0.01, '17 is over it');
  assert.equal(diffRatio(a, one, { ignore: [[5, 5, 1, 1]] }), 0, 'an ignored region is skipped');
  assert.equal(diffRatio(a, one, { ignore: [[0, 0, 5, 5]] }), 0.01, 'an ignored region elsewhere changes nothing');
  assert.equal(diffRatio(a, solid(10, 11, [20, 30, 40, 255])), 1, 'different sizes are completely different');
  // the ratio is over all pixels; an ignored pixel simply never counts as different
  const half = { ...a, data: Uint8Array.from(a.data) }; for (let x = 0; x < 10; x++) for (let y = 0; y < 5; y++) half.data[(y * 10 + x) * 4 + 1] += 200;
  assert.equal(diffRatio(a, half), 0.5);
  assert.equal(diffRatio(a, half, { ignore: [[0, 0, 10, 5]] }), 0);
});

// ---- the browser driver, one shared server and browser ----
let demo, browser;
before(async () => { demo = await startDemo(); browser = await launchEdge(); });
after(async () => { if (browser) await browser.close(); if (demo) await demo.stop(); });

test('a screenshot compared with itself is identical and with a perturbed copy is not (F33)', async () => {
  const p = await browser.newPage({ width: 1440, height: 900 });
  try {
    await p.goto(demo.base + '/'); await signIn(p, demo, 'dlead');
    const a = decodePng(await p.screenshot());
    assert.equal(a.width, 1440); assert.equal(a.height, 900);
    assert.equal(diffRatio(a, a), 0);
    // 1: a pixel-level perturbation of an exact 1 % block
    const b = { width: a.width, height: a.height, data: Uint8Array.from(a.data) };
    for (let y = 0; y < 90; y++) for (let x = 0; x < 144; x++) { const i = (y * a.width + x) * 4; b.data[i] = (b.data[i] + 80) & 255; b.data[i + 1] = (b.data[i + 1] + 80) & 255; }
    const r = diffRatio(a, b); assert.ok(Math.abs(r - 0.01) < 0.0005, `expected about 0.01, got ${r}`);
    assert.equal(diffRatio(a, b, { ignore: [[0, 0, 144, 90]] }), 0, 'the perturbed block can be masked out');
    const small = { width: a.width, height: a.height, data: Uint8Array.from(a.data) }; small.data[1000 * 4] = (small.data[1000 * 4] + 120) & 255;
    assert.ok(diffRatio(a, small) > 0, 'a single changed pixel is detected');
    // 2: a real change on the page
    await p.eval('document.querySelector(".rail").style.display = "none"');
    const c = decodePng(await p.screenshot());
    // 0.02: the mostly page-coloured rail measures about 0.047 since Tasks 13–14; run-to-run noise is at most about 0.0009
    assert.ok(diffRatio(a, c) > 0.02, 'hiding the sidebar must show up as a difference');
  } finally { await p.close(); }
});

test('the driver collects console errors, blocks urls and reports requests', async () => {
  const p = await browser.newPage({ width: 1280, height: 800 });
  try {
    await p.block(['*/mk-monogram.svg*']);
    await p.goto(demo.base + '/');
    await p.waitFor('!!document.querySelector("form[data-form=login]")');
    const logo = p.requests.find((r) => /\/mk-monogram\.svg/.test(r.url)); assert.ok(logo, 'the logo request is listed'); assert.ok(!(logo.status >= 200 && logo.status < 300), 'and it was blocked');
    assert.ok(p.requests.every((r) => typeof r.t === 'number' && r.method));
    await p.eval('console.error("planted console error")');
    await p.eval('setTimeout(() => { throw new Error("planted exception"); }, 0); 1');
    for (let i = 0; i < 40 && p.consoleErrors.length < 3; i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(p.consoleErrors.some((m) => m.includes('planted console error')), p.consoleErrors.join('|'));
    assert.ok(p.consoleErrors.some((m) => m.includes('planted exception')), p.consoleErrors.join('|'));
    await assert.rejects(() => p.waitFor('false', 200), /false/);
  } finally { await p.close(); }
});

test('input helpers: click, type, press, tap, drag', async () => {
  const p = await browser.newPage({ width: 1000, height: 700 });
  try {
    await p.goto(demo.base + '/');
    await p.eval(`document.body.innerHTML = '<input id=a><button id=b>go</button><div id=c style="width:300px;height:100px;background:#ccc"></div><div id=out></div>';
      window.log = []; const l = (s) => window.log.push(s);
      document.getElementById('b').addEventListener('click', () => l('click'));
      document.getElementById('a').addEventListener('keydown', (e) => l('key:' + e.key));
      const c = document.getElementById('c');
      c.addEventListener('mousedown', (e) => l('down:' + e.clientX + ',' + e.clientY)); c.addEventListener('mousemove', () => l('move')); c.addEventListener('mouseup', (e) => l('up:' + e.clientX + ',' + e.clientY));
      c.addEventListener('touchstart', () => l('touch'));`);
    await p.click('#b'); await p.type('#a', 'hello'); await p.type('#a', 'world');
    assert.equal(await p.eval('document.getElementById("a").value'), 'world', 'type replaces what was there');
    await p.press('Enter'); await p.press('Escape');
    const box = await p.eval('(() => { const r = document.getElementById("c").getBoundingClientRect(); return [r.x, r.y]; })()');
    await p.drag(box[0] + 10, box[1] + 10, box[0] + 110, box[1] + 60, 5);
    await p.tapAt(box[0] + 20, box[1] + 20);
    const log = await p.eval('window.log');
    assert.ok(log.includes('click')); assert.ok(log.includes('key:Enter')); assert.ok(log.includes('key:Escape'));
    // within a pixel: the box can sit at a fractional y (the 1.2 type has a fractional line height) and mouse events report whole pixels
    assert.ok(log.some((s) => { const m = /^down:(-?\d+),(-?\d+)$/.exec(s); return m && Math.abs(m[1] - (box[0] + 10)) <= 1 && Math.abs(m[2] - (box[1] + 10)) <= 1; }), `${box} ${log.join(' ')}`);
    assert.ok(log.filter((s) => s === 'move').length >= 5, 'drag sends the steps'); assert.ok(log.some((s) => s.startsWith('up:')));
    assert.ok(log.includes('touch'), 'tapAt sends touch events');
  } finally { await p.close(); }
});

test('phone size, reduced motion and the horizontal-scroll check', async () => {
  const p = await browser.newPage({ width: 360, height: 640, mobile: true, reducedMotion: true });
  try {
    await p.goto(demo.base + '/'); await signIn(p, demo, 'smem');
    const shot = decodePng(await p.screenshot()); assert.equal(shot.width, 360); assert.equal(shot.height, 640);
    assert.equal(await p.eval('innerWidth'), 360);
    assert.equal(await p.eval('matchMedia("(prefers-reduced-motion: reduce)").matches'), true);
    assert.equal(await noHorizontalScroll(p), true);
    await p.emulateMedia({ reducedMotion: false });
    assert.equal(await p.eval('matchMedia("(prefers-reduced-motion: reduce)").matches'), false);
    await p.setViewport(1024, 768, false);
    assert.equal(await p.eval('innerWidth'), 1024);
    await p.eval('document.body.style.minWidth = "3000px"');
    assert.equal(await noHorizontalScroll(p), false, 'a wide page is reported as scrolling sideways');
    await p.eval('document.body.style.minWidth = ""');
    await signOut(p);
    assert.equal(await p.eval('!!document.querySelector("form[data-form=login]")'), true);
  } finally { await p.close(); }
});

test('the admin signs in only after the forced password change was done through the API (F23)', async () => {
  const p = await browser.newPage({ width: 1440, height: 900 });
  try {
    await p.goto(demo.base + '/'); await signIn(p, demo, 'admin');
    assert.equal(await p.eval('!!document.querySelector(".shell")'), true);
    assert.equal(await p.eval('!!document.querySelector("form[data-form=set-password]")'), false);
    await signOut(p);
    await signIn(p, demo, 'admin'); // a second time, now that the password is already changed
    assert.equal(await p.eval('!!document.querySelector(".shell")'), true);
  } finally { await p.close(); }
});

test('a wrong password is reported, not waited out', async () => {
  const p = await browser.newPage({ width: 1440, height: 900 });
  try {
    await p.goto(demo.base + '/');
    await p.waitFor('!!document.querySelector("form[data-form=login]")');
    await p.type('form[data-form=login] [name=email]', 'ceo@dentflow.local'); await p.type('form[data-form=login] [name=password]', 'nope-nope');
    await p.click('form[data-form=login] [type=submit]');
    await p.waitFor('document.querySelector("form[data-form=login] .form-error")?.textContent.trim().length > 0');
    assert.equal(await p.eval('!!document.querySelector(".shell")'), false);
  } finally { await p.close(); }
});

// ---- the screen list and the photographer ----
test('the screen list covers every role, with unique kebab-case names and the pinned sizes', () => {
  assert.deepEqual(SIZES, [[1920, 1080], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [360, 640]]);
  assert.deepEqual(SIGNIN_SIZES, [[1920, 1080], [1366, 768], [390, 844], [375, 667]]);
  assert.deepEqual(Object.keys(ROLE_SCREENS).sort(), ['admin', ...Object.keys(DEMO)].sort());
  for (const [who, list] of Object.entries(ROLE_SCREENS)) {
    const names = list.map((s) => s.name);
    assert.equal(new Set(names).size, names.length, `${who}: screen names must be unique`);
    for (const s of list) { assert.match(s.name, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${who}/${s.name}`); assert.match(s.hash, /^#\//, `${who}/${s.name}`); }
  }
  const admin = ROLE_SCREENS.admin.map((s) => s.name);
  for (const must of ['overview', 'activity', 'logins-signins', 'logins-sessions', 'papers', 'papers-department', 'papers-company', 'finance-overview-ar', 'finance-overview-en', 'setup-people', 'setup-tasks', 'setup-departments', 'setup-email', 'setup-backup', 'setup-access', 'setup-branding',
    'project-1-overview', 'project-1-tasks', 'project-5-levels', 'project-1-papers', 'project-1-problems', 'project-1-requests', 'project-1-shots', 'project-1-finance', 'mkt-project-1', 'dept-marketing-marketing-trading', 'dept-accounting-accounting-pnl']) assert.ok(admin.includes(must), `admin is missing ${must}`);
});

// C3 (review M5): the screen list names a Team screen only for departments that show the Team tab, so it must follow team_count
test('the screen list has a Team screen exactly for the departments with two or more people', async () => {
  const all = (await (await as(demo, 'admin')).req('GET', '/api/me')).json.all_departments;
  for (const [key, id] of Object.entries(DEPTS)) {
    const dep = all.find((x) => x.id === id); assert.ok(dep && dep.key === key, `department ${key} has id ${id} in the demo`);
    assert.equal(DEPT_TABS[key].includes('team'), dep.team_count > 1, `${key}: the Team screen is listed only if team_count (${dep.team_count}) is above 1`);
  }
});
test('shootAll writes one picture per screen and size, plus an index', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-shots-'));
  try {
    const sizes = [[1280, 800], [390, 844]];
    const idx = await shootAll(demo, out, { sizes, who: ['rec', 'acc'], match: /^(dept-reception-log|dept-accounting-accounting-trial|finance-overview-ar|dept-reception-papers|dept-accounting-papers)$/, concurrency: 2 }); // C10: Papers (with documents) is a department tab
    assert.equal(idx.count, 5 * 2); assert.equal(idx.shots.length, 10);
    for (const s of idx.shots) {
      assert.ok(fs.existsSync(path.join(out, s.file)), s.file); assert.equal(s.ready, true, `${s.who}/${s.name} did not open`); assert.equal(s.problem, false);
      const png = decodePng(fs.readFileSync(path.join(out, s.file))); assert.equal(png.width, s.width); assert.equal(png.height, s.height);
    }
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(out, 'index.json'), 'utf8')).shots.map((s) => s.file), idx.shots.map((s) => s.file));
    const ar = decodePng(fs.readFileSync(path.join(out, 'acc/finance-overview-ar-1280x800.png')));
    const accDocs = decodePng(fs.readFileSync(path.join(out, 'acc/dept-accounting-papers-1280x800.png')));
    assert.ok(diffRatio(ar, accDocs) > 0.02, 'different screens look different');
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});