// Task 36 (spec 12.2, the "Whole app" row): on every screen, for every role, at every size (ROLE_SCREENS × SIZES), plus the sign-in
// page at SIGNIN_SIZES:
//   - no sideways page scroll (noHorizontalScroll);
//   - no cut-off tabs: every visible .tab is inside its strip, or the strip shows its .tabs-arrow buttons (U7);
//   - zero console errors (the signed-out GET /api/me 401 before sign-in is the one forgiven browser note, as in smoke.check);
//   - zero "CSP report:" lines in the server window;
//   - zero responses of 400 or more for files from public/ (anything that is not /api/).
// Every screen is photographed to tests/browser/out/final/<who>/<name>-<w>x<h>.png (git-ignored), with index.json and index.html:
// a side-by-side page against tests/browser/out/reference-1.1 for the reviewer (screens new in 1.2 have no 1.1 picture).
// The server runs without the TEST COPY strip (pre-flight F3), so the pictures compare with the 1.1 set.
// WHOLE_APP_PARALLEL (default 3) sets how many sizes of one role are photographed at the same time.
// Run: node --test --test-concurrency=1 tests/browser/whole-app.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';
import { ROLE_SCREENS, SIZES, SIGNIN_SIZES, openScreen, PROBLEM_EXPR } from './screens.mjs';

const OUT = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'final');
const REF = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'reference-1.1');
const SIGNIN_REF = { '1920x1080': 'v4_1920.png', '390x844': 'v4_390.png' }; // the owner's locked prototype (docs/design/signin)
const PARALLEL = Math.max(1, Number(process.env.WHOLE_APP_PARALLEL || 3));
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*']; // nothing may leave this computer; a request there would be a console error
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const isPhone = (w) => w <= 430;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Tabs cut off. Sideways: a tab pushed outside its strip while the strip shows no arrow (a strip that overflows on a narrow
// screen is wrapped in .tabs-bar.overflows with two visible .tabs-arrow buttons, shell.js tabArrows; anything else must fit).
// Up or down: a tab whose top or bottom is outside a strip that clips (overflow other than visible) is cut whatever the
// arrows show, since they only move the strip sideways (for example a wrapped second row under a fixed-height strip).
const CUT_TABS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const out = [];
  for (const s of document.querySelectorAll('.tabs')) {
    if (!vis(s)) continue;
    const sr = s.getBoundingClientRect(), tabs = [...s.querySelectorAll('.tab')].filter(vis);
    const clipsY = getComputedStyle(s).overflowY !== 'visible';
    if (clipsY) out.push(...tabs.filter((t) => { const r = t.getBoundingClientRect(); return r.top < sr.top - 1 || r.bottom > sr.bottom + 1; }).map((t) => t.textContent.trim() + ' (top or bottom cut off)'));
    const cut = tabs.filter((t) => { const r = t.getBoundingClientRect(); return r.left < sr.left - 1 || r.right > sr.right + 1; });
    if (!cut.length) continue;
    const bar = s.parentElement;
    const arrows = bar && bar.classList.contains('tabs-bar') ? [...bar.querySelectorAll(':scope > .tabs-arrow')].filter(vis).length : 0;
    if (arrows === 0) out.push(...cut.map((t) => t.textContent.trim()));
  }
  return out; })()`;

let edge, demo;
const shots = [];
before(async () => {
  fs.rmSync(OUT, { recursive: true, force: true }); // never mix new pictures with old ones
  fs.mkdirSync(OUT, { recursive: true });
  edge = await launchEdge();
  demo = await startDemo({ testCopy: false });
});
after(async () => {
  try { await edge.close(); } finally { await demo.stop(); }
  writeIndex();
});

const publicFailures = (page, from) => page.requests.slice(from).filter((r) => r.url.startsWith(demo.base + '/') && !new URL(r.url).pathname.startsWith('/api/') && r.status >= 400).map((r) => `${r.status} ${new URL(r.url).pathname}`);
const realErrors = (page, from) => page.consoleErrors.slice(from).filter((e) => !SIGNED_OUT_ME.test(e));
const cspLines = () => demo.logs.filter((l) => l.includes('CSP report:'));

// One screen: open it, check it, photograph it. Returns the problems found (an empty list when all is well).
async function checkScreen(page, who, s, w, h) {
  const errFrom = page.consoleErrors.length, reqFrom = page.requests.length;
  const rec = { who, name: s.name, hash: s.hash, width: w, height: h, file: `${who}/${s.name}-${w}x${h}.png` };
  const problems = [];
  try {
    rec.ready = await openScreen(page, s);
    if (!rec.ready) problems.push('did not finish opening');
    if (await page.eval(PROBLEM_EXPR)) problems.push('shows an error');
    if (!(await noHorizontalScroll(page))) problems.push(`scrolls sideways (page ${await page.eval('document.documentElement.scrollWidth')} px wide in a ${w} px window)`);
    const cut = await page.eval(CUT_TABS);
    if (cut.length) problems.push(`tabs cut off with no arrows: ${JSON.stringify(cut)}`);
  } catch (e) { problems.push('could not be checked: ' + e.message.split('\n')[0]); }
  await sleep(50); // a request started by the last step is recorded before the network is read
  const errs = realErrors(page, errFrom), bad = publicFailures(page, reqFrom);
  if (errs.length) problems.push(`console errors: ${JSON.stringify(errs)}`);
  if (bad.length) problems.push(`public files failed: ${bad.join(', ')}`);
  try { await page.screenshot(path.join(OUT, rec.file)); } catch (e) { problems.push('no screenshot: ' + e.message); }
  rec.problems = problems;
  shots.push(rec);
  return problems.map((p) => `${who} ${s.name} ${w}x${h}: ${p}`);
}

for (const who of Object.keys(ROLE_SCREENS)) {
  test(`${who}: every screen at every size — no sideways scroll, no cut-off tabs, no console errors, no CSP reports, no missing files`, async () => {
    const queue = [...SIZES], failures = [];
    const cspBefore = cspLines().length;
    const worker = async () => {
      for (let size; (size = queue.shift());) {
        const [w, h] = size;
        const page = await edge.newPage({ width: w, height: h, mobile: isPhone(w), reducedMotion: true });
        try {
          await page.block(FONTS);
          const errFrom = page.consoleErrors.length, reqFrom = page.requests.length;
          await page.goto(demo.base + '/');
          await signIn(page, demo, who);
          const signInErrs = realErrors(page, errFrom), signInBad = publicFailures(page, reqFrom);
          if (signInErrs.length) failures.push(`${who} sign-in ${w}x${h}: console errors: ${JSON.stringify(signInErrs)}`);
          if (signInBad.length) failures.push(`${who} sign-in ${w}x${h}: public files failed: ${signInBad.join(', ')}`);
          for (const s of ROLE_SCREENS[who]) failures.push(...await checkScreen(page, who, s, w, h));
        } catch (e) { failures.push(`${who} ${w}x${h}: stopped: ${e.message.split('\n')[0]}`); }
        finally { await page.close(); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALLEL, SIZES.length) }, worker));
    await sleep(500); // the browser posts CSP reports on its own schedule
    const csp = cspLines().slice(cspBefore);
    if (csp.length) failures.push(...csp.map((l) => `${who}: server window: ${l.trim()}`));
    assert.equal(shots.filter((x) => x.who === who).length, ROLE_SCREENS[who].length * SIZES.length, `${who}: one picture per screen and size`);
    assert.deepEqual(failures, [], `${who}: ${failures.length} problem(s)`);
  });
}

test('the sign-in page at every sign-in size: no sideways scroll, no console errors, no CSP reports, no missing files', async () => {
  const failures = [];
  const cspBefore = cspLines().length;
  for (const [w, h] of SIGNIN_SIZES) {
    const page = await edge.newPage({ width: w, height: h, mobile: isPhone(w), reducedMotion: true });
    const rec = { who: 'signin', name: 'signin', hash: '#/', width: w, height: h, file: `signin/signin-${w}x${h}.png` };
    try {
      await page.block(FONTS);
      await page.goto(demo.base + '/');
      await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
      await page.settle();
      await page.eval('document.fonts.ready.then(() => true)');
      await sleep(300);
      const problems = [];
      if (!(await noHorizontalScroll(page))) problems.push('scrolls sideways');
      if (w === 375 && h === 667 && !(await page.eval('document.documentElement.scrollHeight <= innerHeight'))) problems.push('scrolls at 375x667 (spec 12.2: no scrolling)');
      const errs = realErrors(page, 0), bad = publicFailures(page, 0);
      if (errs.length) problems.push(`console errors: ${JSON.stringify(errs)}`);
      if (bad.length) problems.push(`public files failed: ${bad.join(', ')}`);
      await page.screenshot(path.join(OUT, rec.file));
      rec.problems = problems; shots.push(rec);
      failures.push(...problems.map((p) => `sign-in ${w}x${h}: ${p}`));
    } finally { await page.close(); }
  }
  await sleep(500);
  failures.push(...cspLines().slice(cspBefore).map((l) => `sign-in: server window: ${l.trim()}`));
  assert.deepEqual(failures, []);
});

test('the whole run: zero CSP report lines and no server error in the server window', async () => {
  await sleep(1000);
  assert.deepEqual(cspLines(), []);
  assert.deepEqual(demo.errors(), []);
});

// ---------------------------------------------------------------- the reviewer's side-by-side page
function writeIndex() {
  const order = (s) => (s.who === 'signin' ? 1e9 : Object.keys(ROLE_SCREENS).indexOf(s.who) * 1e6 + ROLE_SCREENS[s.who].findIndex((x) => x.name === s.name) * 100) + SIZES.concat(SIGNIN_SIZES).findIndex(([w, h]) => w === s.width && h === s.height);
  shots.sort((a, b) => order(a) - order(b));
  const refOf = (s) => {
    if (s.who === 'signin') { const f = SIGNIN_REF[`${s.width}x${s.height}`]; return f ? `../../../../docs/design/signin/${f}` : null; }
    return fs.existsSync(path.join(REF, s.file)) ? `../reference-1.1/${s.file}` : null;
  };
  const withRef = shots.filter(refOf).length;
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ generated: new Date().toISOString(), count: shots.length, withReference: withRef, shots: shots.map((s) => ({ ...s, reference: refOf(s) })) }, null, 2));
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // the short view: each screen at 1440x900 and 390x844 (the sign-in page at its prototype sizes), with links to every other size
  const SHORT = new Set(['1440x900', '390x844', '1920x1080']);
  const groups = new Map();
  for (const s of shots) { const k = `${s.who}/${s.name}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
  let body = '';
  let lastWho = '';
  for (const [k, list] of groups) {
    const who = list[0].who;
    if (who !== lastWho) { body += `${lastWho ? '</section>' : ''}<section><h2>${esc(who)}</h2>`; lastWho = who; }
    const bad = list.some((s) => s.problems && s.problems.length);
    const shown = list.filter((s) => SHORT.has(`${s.width}x${s.height}`) && (s.who === 'signin' || s.width !== 1920));
    const rows = shown.map((s) => { const r = refOf(s);
      return `<div class="pair"><figure><figcaption>1.2 · ${s.width}x${s.height}</figcaption><a href="${esc(s.file)}"><img loading="lazy" src="${esc(s.file)}" alt="1.2 ${esc(k)} ${s.width}x${s.height}"></a></figure>`
        + `<figure><figcaption>${r ? (s.who === 'signin' ? 'prototype' : '1.1') : 'no 1.1 counterpart (new in 1.2)'}</figcaption>${r ? `<a href="${esc(r)}"><img loading="lazy" src="${esc(r)}" alt="reference ${esc(k)}"></a>` : '<div class="none">—</div>'}</figure></div>`; }).join('');
    const links = list.map((s) => `<a href="${esc(s.file)}">${s.width}x${s.height}</a>${refOf(s) ? ` (<a href="${esc(refOf(s))}">ref</a>)` : ''}`).join(' · ');
    body += `<details${bad ? ' open' : ''}><summary>${esc(list[0].name)} <code>${esc(list[0].hash)}</code>${bad ? ' <b class="bad">problem</b>' : ''}</summary>${rows}<p class="sizes">${links}</p>${bad ? `<pre>${esc(list.flatMap((s) => (s.problems || []).map((p) => `${s.width}x${s.height}: ${p}`)).join('\n'))}</pre>` : ''}</details>`;
  }
  body += '</section>';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Whole-app pictures</title>
<style>:root{color-scheme:dark}body{margin:0;padding:16px;background:#141312;color:#ECE6DC;font:14px system-ui,sans-serif}h1{font-size:20px}h2{font-size:16px;margin-top:24px}
details{border:1px solid #2C2925;border-radius:8px;margin:8px 0;padding:8px 12px;background:#1B1A18}summary{cursor:pointer}code{color:#A39A8C}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}figure{margin:0}figcaption{color:#A39A8C;font-size:12px;margin-bottom:4px}img{max-width:100%;border:1px solid #2C2925}
.none{color:#A39A8C;padding:24px;border:1px dashed #3A352E;text-align:center}.sizes{font-size:12px;color:#A39A8C}a{color:#C9A46C}.bad{color:#e5484d}pre{white-space:pre-wrap;font-size:12px}</style></head>
<body><h1>DentFlow 1.2 whole-app pictures against 1.1</h1><p>${shots.length} pictures (${new Set(shots.map((s) => s.who + '/' + s.name)).size} screens) taken ${esc(new Date().toISOString())}; ${withRef} have a 1.1 (or prototype) counterpart. Each screen shows 1440x900 and 390x844; every size is linked under it. Screens with a problem are open.</p>${body}</body></html>`;
  fs.writeFileSync(path.join(OUT, 'index.html'), html);
}
