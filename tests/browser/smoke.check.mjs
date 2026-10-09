// Smoke check for the ES module split (spec 17.2 checkpoint): every role opens every screen with zero console errors,
// Finance works in Arabic and English, and the boot guard explains a page whose modules could not load.
// Run: node --test --test-concurrency=1 tests/browser/smoke.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';
import { ROLE_SCREENS, openScreen, PROBLEM_EXPR } from './screens.mjs';

const GUARD_TEXT = 'DentFlow could not start. Press Ctrl+F5; if this keeps happening, tell the coordinator.';
// Since Task 16 every font is served by DentFlow itself. Google Fonts stay blocked as a safety net (nothing may leave this computer),
// but a request to them is no longer forgiven: it would show up as a console error.
// The one forgiven line is the browser's own network note for the signed-out start: GET /api/me answers 401 before anyone signs in (by design, as in 1.1).
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const realErrors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openApp(who) {
  const page = await edge.newPage({ width: 1440, height: 900 });
  await page.block(FONTS);
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}

for (const who of Object.keys(ROLE_SCREENS)) {
  test(`${who}: every screen opens at 1440x900 with the modules booted and no console error`, async () => {
    const page = await openApp(who);
    try {
      assert.equal(await page.eval('window.DF_BOOTED === true'), true, 'boot() ran');
      for (const s of ROLE_SCREENS[who]) {
        const ready = await openScreen(page, s);
        assert.equal(ready, true, `${who} ${s.name} finished opening`);
        assert.equal(await page.eval(PROBLEM_EXPR), false, `${who} ${s.name} shows no error`);
        assert.ok(await page.eval(`document.querySelector('#app').children.length > 0 && document.querySelector('#app').innerText.trim().length > 20`), `${who} ${s.name}: #app has content`);
        assert.deepEqual(realErrors(page), [], `${who} ${s.name}: console errors`);
      }
      assert.equal(await page.eval('window.DF_BOOTED === true'), true);
      assert.deepEqual(demo.errors(), []);
    } finally { await page.close(); }
  });
}

test('Finance in Arabic and in English renders the board and its chart for the accounting lead and the coordinator', async () => {
  const admin = await as(demo, 'admin'), acc = await as(demo, 'acc');
  const me = (await acc.req('GET', '/api/me')).json.user;
  if (me.role !== 'lead') assert.equal((await admin.req('PATCH', `/api/users/${me.id}`, { role: 'lead' })).status, 200, 'the demo accountant becomes the accounting lead');
  for (const who of ['acc', 'admin']) {
    const page = await openApp(who);
    try {
      for (const lang of ['ar', 'en']) {
        await page.eval(`localStorage.setItem('df_fin_lang', '${lang}')`);
        await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
        await page.eval(`location.hash = '#/finance'`);
        await page.waitFor(`document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && document.querySelectorAll('.fchart .fcol').length > 0 && document.querySelectorAll('.fxaxis i').length > 0`, 10000);
        assert.equal(await page.eval(`document.querySelector('.fin').getAttribute('dir')`), lang === 'ar' ? 'rtl' : 'ltr', `${who} ${lang}: direction`);
        assert.equal(await page.eval(`document.documentElement.dataset.fin`), 'gold', `${who} ${lang}: the Finance theme is set`);
        assert.ok(await page.eval(`document.querySelectorAll('.fstat').length >= 3`), `${who} ${lang}: the totals are shown`);
        const nav = await page.eval(`document.querySelector('.fin-nav .nav.active span').textContent`);
        assert.equal(nav, lang === 'ar' ? 'نظرة عامة' : 'Overview');
        // the journal inside Finance follows the language, and leaving Finance puts DentFlow's own accounting back in Arabic
        await page.eval(`location.hash = '#/finance/journal'`);
        await page.waitFor(`!!document.querySelector('.fin .fin-legacy .acc-nav')`, 10000);
        assert.equal(await page.eval(`document.querySelector('.fin-legacy [data-act=acc-sub][data-sub=journal]').textContent`), lang === 'ar' ? 'دفتر اليومية' : 'Journal');
        await page.eval(`location.hash = '#/documents'`); await page.waitFor(`!!document.querySelector('.shell h1')`, 10000);
        assert.equal(await page.eval(`'fin' in document.documentElement.dataset`), false, `${who} ${lang}: leaving Finance clears its theme`);
      }
      const dept = who === 'acc' ? me.department_id : 6;
      await page.eval(`location.hash = '#/dept/${dept}/accounting'`);
      await page.waitFor(`!!document.querySelector('.ar [data-act=acc-sub][data-sub=journal]')`, 10000);
      assert.equal(await page.eval(`document.querySelector('.ar [data-act=acc-sub][data-sub=journal]').textContent`), 'دفتر اليومية', `${who}: after English Finance the department journal is Arabic again`);
      assert.deepEqual(realErrors(page), [], `${who}: console errors`);
    } finally { await page.close(); }
  }
  assert.deepEqual(demo.errors(), []);
});

test('with /js/main.js blocked the boot guard explains what to do (at once: the failed file is the sign, not the clock)', async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.block([...FONTS, '*/js/main.js']);
    const t0 = Date.now();
    await page.goto(demo.base + '/');
    await page.waitFor(`document.querySelector('#app').textContent.includes(${JSON.stringify(GUARD_TEXT)})`, 6000);
    assert.ok(Date.now() - t0 < 7000, `shown after ${Date.now() - t0} ms, before the 8-second note`);
    await new Promise((r) => setTimeout(r, 8500));
    const t = await page.eval(`document.querySelector('#app').textContent`);
    assert.ok(t.includes(GUARD_TEXT), JSON.stringify(t));
    assert.equal(t.includes('Still loading'), false, 'the failure stays; no "Still loading…" over it');
    assert.equal(await page.eval('window.DF_BOOTED === true'), false);
    assert.equal(await page.eval(`!!document.querySelector('form[data-form=login]')`), false);
  } finally { await page.close(); }
});

// Final review M2: a slow first load (weak signal) is not a failure. main.js is held back by the browser (DevTools Fetch), so nothing fails and
// nothing arrives: at 8 s the page says "Still loading…", only after about 30 s does it give the Ctrl+F5 advice, and once the file arrives
// DentFlow starts and replaces either message.
test('a slow first load says "Still loading…" at 8 s, not "could not start"; the app starts when the files arrive (M2)', { timeout: 90000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  const held = [];
  page.conn.on(page.sessionId, (m, p) => { if (m === 'Fetch.requestPaused') held.push(p.requestId); });
  const appText = () => page.eval(`document.querySelector('#app').textContent`);
  try {
    await page.block(FONTS);
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/js/main.js', requestStage: 'Request' }] });
    const t0 = Date.now();
    await page.send('Page.navigate', { url: demo.base + '/' });
    await new Promise((r) => setTimeout(r, 8500));
    assert.ok(held.length >= 1, 'main.js is being held back');
    let t = await appText();
    assert.ok(t.includes('Still loading…'), JSON.stringify(t));
    assert.equal(t.includes('could not start'), false, 'no false alarm at 8 s');
    assert.equal(await page.eval(`!!document.querySelector('#app .boot img') && document.querySelector('#app [role=status]')?.textContent.trim()`), 'Still loading…', 'the logo stays, with a quiet status line');
    await new Promise((r) => setTimeout(r, Math.max(0, 31000 - (Date.now() - t0))));
    t = await appText();
    assert.ok(t.includes(GUARD_TEXT), 'after about 30 s with nothing arriving, the advice shows: ' + JSON.stringify(t));
    for (const requestId of held) await page.send('Fetch.continueRequest', { requestId });
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 15000);
    assert.equal(await page.eval('window.DF_BOOTED === true'), true);
    t = await appText();
    assert.equal(t.includes('could not start') || t.includes('Still loading'), false, 'DentFlow replaced the boot messages');
    assert.deepEqual(realErrors(page), []);
  } finally { try { await page.send('Fetch.disable'); } catch { /* closing anyway */ } await page.close(); }
});

test('the boot guard stays quiet when the app starts', async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.block(FONTS);
    await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
    await new Promise((r) => setTimeout(r, 8500));
    assert.equal(await page.eval(`document.querySelector('#app').textContent.includes('could not start')`), false);
    assert.equal(await page.eval(`!!document.querySelector('form[data-form=login]')`), true);
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});
