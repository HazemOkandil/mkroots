// Self-hosted IBM Plex and the Lucide sprite in a real browser (spec §5 Type and Icons, §17.5).
// Run: node --test --test-concurrency=1 tests/browser/fonts-icons.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';
import { openScreen } from './screens.mjs';

const LATIN = '/fonts/ibm-plex-sans-var-latin-v1.woff2', AR400 = '/fonts/ibm-plex-sans-arabic-400-v1.woff2', AR600 = '/fonts/ibm-plex-sans-arabic-600-v1.woff2';
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
// every rendered text node (hidden ones included) that still holds a text-symbol icon
const SYMBOLS = `(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) if (/[☰✕→←]/.test(n.data) && !n.parentElement.closest('script, style, template')) out.push(n.data.trim().slice(0, 80));
  return out; })()`;
const TRANSFORM = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? getComputedStyle(e).transform : null; })()`;

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function open(who, opts = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...opts });
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}
const sameOrigin = (page) => page.requests.filter((r) => !r.url.startsWith(demo.base + '/') && !/^(about|blob|data|chrome-extension):/.test(r.url)).map((r) => r.url);
const fetched = (page, p) => page.requests.filter((r) => r.url === demo.base + p);
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));

test('English Overview: IBM Plex Sans from DentFlow itself, no Arabic font, nothing from another site', async () => {
  const page = await open('admin');
  try {
    assert.equal(await openScreen(page, { name: 'overview', hash: '#/overview' }), true);
    await page.eval('document.fonts.ready.then(() => true)');
    const family = await page.eval('getComputedStyle(document.body).fontFamily');
    assert.ok(family.startsWith('"IBM Plex Sans"'), family);
    assert.equal(await page.eval(`document.fonts.check('14px "IBM Plex Sans"')`), true, 'the Latin Plex face is loaded');
    assert.equal(await page.eval(`[...document.fonts].some((f) => f.family.replace(/"/g, '') === 'IBM Plex Sans' && f.status === 'loaded')`), true);
    const latin = fetched(page, LATIN);
    assert.equal(latin.length, 1, 'the preload and the @font-face share one download: ' + JSON.stringify(latin));
    assert.equal(latin[0].status, 200);
    assert.deepEqual(page.requests.filter((r) => /arabic/i.test(r.url)).map((r) => r.url), [], 'no Arabic font on an English screen');
    assert.deepEqual(sameOrigin(page), [], 'every request stays on DentFlow');
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('Arabic accounting fetches the Arabic 400 and 600 fonts once each; every request is same-origin', async () => {
  const page = await open('admin');
  try {
    await page.eval(`location.hash = '#/dept/6/accounting'`);
    await page.waitFor(`!!document.querySelector('.ar [data-act=acc-sub][data-sub=journal]')`, 10000);
    await page.eval('document.fonts.ready.then(() => true)');
    await page.waitFor(`document.fonts.check('14px "IBM Plex Sans Arabic"', 'دفتر')`, 5000);
    // the Arabic headings are 600, so the SemiBold file comes too
    await page.waitFor(`document.fonts.check('600 14px "IBM Plex Sans Arabic"', 'دفتر')`, 5000);
    const fonts = JSON.stringify(page.requests.filter((r) => r.url.includes('/fonts/')));
    for (const f of [AR400, AR600]) { const ar = fetched(page, f); assert.equal(ar.length, 1, `${f} once: ${fonts}`); assert.equal(ar[0].status, 200, fonts); }
    assert.equal(fetched(page, LATIN).length, 1, 'the Latin file still only once: ' + fonts);
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.ar')).fontFamily.startsWith('"IBM Plex Sans"')`), true, 'Arabic screens use the same family list');
    assert.deepEqual(sameOrigin(page), []);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

// This check flaked once (Task 21) and passed every time since. If it fails again the evidence is kept: where the page was,
// the computed direction and transform of every directional icon on it, and a screenshot in
// tests/browser/out/fonts-icons-failure/ (git-ignored), all added to the failure message.
async function withMirrorEvidence(page, e) {
  let state = '', shot = '';
  try {
    state = JSON.stringify(await page.eval(`({ hash: location.hash, finLang: document.querySelector('.fin')?.getAttribute('lang') || null, finDir: document.querySelector('.fin')?.getAttribute('dir') || null,
      icons: [...document.querySelectorAll('svg.i.dir')].slice(0, 12).map((s) => ({ in: s.closest('.fin') ? 'fin' : s.closest('.ar') ? 'ar' : 'other', id: s.id || '', direction: getComputedStyle(s).direction, transform: getComputedStyle(s).transform })) })`));
  } catch (x) { state = 'not read: ' + x.message; }
  try { shot = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'fonts-icons-failure', `mirror-${new Date().toISOString().replace(/[:.]/g, '-')}.png`); await page.screenshot(shot); } catch (x) { shot = 'not taken: ' + x.message; }
  return new Error(`${e.message}\n  page state: ${state}\n  screenshot: ${shot}`, { cause: e }); // a new error: an AssertionError prints its first message
}

test('directional icons mirror under [dir=rtl] and not in English; the sprite is served', async () => {
  const page = await open('admin');
  try { await mirrorChecks(page); } catch (e) { throw await withMirrorEvidence(page, e); } finally { await page.close(); }
});

async function mirrorChecks(page) {
  {
    for (const [lang, want] of [['ar', 'matrix(-1, 0, 0, 1, 0, 0)'], ['en', 'none']]) {
      await page.eval(`localStorage.setItem('df_fin_lang', '${lang}')`);
      await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
      await page.eval(`location.hash = '#/finance'`);
      await page.waitFor(`document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && !!document.querySelector('.fin svg.i.dir')`, 10000);
      assert.equal(await page.eval(TRANSFORM('.fin svg.i.dir')), want, `${lang}: transform of svg.i.dir`);
      assert.equal(await page.eval(`(() => { const r = document.querySelector('.fin svg.i.dir').getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`), true);
    }
    // the same rule under .ar (accounting): an icon placed there is mirrored too
    await page.eval(`location.hash = '#/dept/6/accounting'`);
    await page.waitFor(`!!document.querySelector('.ar [data-act=acc-sub]')`, 10000);
    await page.eval(`document.querySelector('.ar').insertAdjacentHTML('beforeend', '<svg class="i dir" id="probe" aria-hidden="true"><use href="/icons.svg#i-arrow-right"/></svg>')`);
    assert.equal(await page.eval(TRANSFORM('#probe')), 'matrix(-1, 0, 0, 1, 0, 0)');
    assert.equal(await page.eval(TRANSFORM('.fin-door svg.i.dir')), 'none', 'the English door into Finance keeps its arrow pointing right');
    const sprite = fetched(page, '/icons.svg');
    assert.ok(sprite.length >= 1 && sprite.every((r) => r.status === 200 || r.status === 304), JSON.stringify(sprite));
    assert.deepEqual(sameOrigin(page), []);
    assert.deepEqual(errors(page), []);
  }
}

test('no ☰ ✕ → ← text symbols on the screens that used them', async () => {
  for (const [who, size, screens] of [
    ['admin', [1440, 900], ['#/overview', '#/project/1/overview', '#/setup/tasks', '#/dept/7/log', '#/mkt/1', '#/dept/4/marketing']],
    ['dlead', [390, 844], ['#/dept/1/projects', '#/dept/1/papers', '#/project/1/papers']],
  ]) {
    const page = await open(who, { width: size[0], height: size[1], mobile: size[0] < 500 });
    try {
      for (const hash of screens) {
        await openScreen(page, { name: hash, hash });
        assert.deepEqual(await page.eval(SYMBOLS), [], `${who} ${hash}`);
        assert.ok(await page.eval(`document.querySelectorAll('svg.i use').length > 0`), `${who} ${hash}: icons come from the sprite`);
      }
      assert.deepEqual(errors(page), []);
    } finally { await page.close(); }
  }
  assert.deepEqual(demo.errors(), []);
});
