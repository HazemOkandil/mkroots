// Final whole-branch review fixes (2026-10-09): I1 dates in an Arabic browser, M1 an access change while typing, M3 sign-in from an
// email link, M4 a dropped connection, M5 bare <b>/<strong> weight, M10 sign out during a big upload, M11 the leave question under a drawer.
// Run: node --test --test-concurrency=1 tests/browser/review-fixes.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, signOut } from './ui.mjs';

const J = JSON.stringify;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OFFLINE_EN = 'Could not reach DentFlow. Check the connection and try again.';
const OFFLINE_AR = 'تعذّر الوصول إلى DentFlow. تحقّق من الاتصال وحاول مرة أخرى.';
const SIGNED_OUT_ME = /status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const DESIGN = 1;
let edge, demo, admin, nile;
before(async () => {
  edge = await launchEdge(); demo = await startDemo({ testCopy: false }); admin = await as(demo, 'admin');
  nile = withDb(demo.dataDir, (db) => db.prepare(`SELECT id FROM projects WHERE name LIKE 'Nile Dental Center%'`).get().id);
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); } assert.deepEqual(demo.errors(), []); });

async function openApp(who, { width = 1440, height = 900, locale } = {}) {
  const page = await edge.newPage({ width, height });
  if (locale) await page.send('Emulation.setLocaleOverride', { locale });
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}
const text = (page, sel) => page.eval(`(document.querySelector(${J(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const toasts = (page) => page.eval(`[...document.querySelectorAll('#toast-root .toast')].map((t) => t.textContent.trim())`);

test('I1: with an Arabic (Egypt) browser, dates show Western digits and English months: level timelines and Login activity', { timeout: 60000 }, async () => {
  const page = await openApp('admin', { locale: 'ar-EG' });
  try {
    assert.equal(await page.eval(`new Date(2026, 9, 6).toLocaleDateString(undefined, { day: 'numeric' })`), '٦', 'the browser really is Arabic');
    await page.eval(`location.hash = '#/project/${nile}/levels'`);
    await page.waitFor(`document.querySelectorAll('#drawer-root .timeline-dates').length >= 4`, 10000);
    const dates = await page.eval(`[...document.querySelectorAll('#drawer-root .timeline-dates')].map((t) => [...t.children].map((s) => s.textContent.trim()).join(' | '))`);
    assert.equal(dates[0], 'Start 1 Aug 2026 | End 20 Sep 2026', J(dates));
    for (const d of dates) assert.match(d, /^Start \d{1,2} [A-Z][a-z]{2} \d{4} \| End \d{1,2} [A-Z][a-z]{2} \d{4}$/, d);
    await page.eval(`location.hash = '#/logins'`);
    await page.waitFor(`!!document.querySelector('#login-table tbody tr td')`, 10000);
    const when = await page.eval(`document.querySelector('#login-table tbody tr td').firstChild.textContent.trim()`);
    assert.match(when, /^\d{1,2} [A-Z][a-z]{2} \d{2}:\d{2} [AP]M$/, `Login activity "When": ${when}`);
    assert.doesNotMatch(await page.eval(`document.querySelector('#app .content').textContent`), /[٠-٩]/, 'no Arabic-Indic digits on the page');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('M1: an "access updated" refresh waits while someone is typing: the note shows instead, and Refresh redraws', { timeout: 60000 }, async () => {
  const mods = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.id === DESIGN).modules;
  assert.ok(mods.includes('documents') && mods.includes('papers'));
  // C10 (Task A8): the access change seen on screen is the Papers tab (shown while the Papers or the Documents tool is on), not a menu link
  const PAPERS_TAB = `.tabs .tab[href="#/dept/${DESIGN}/papers"]`;
  const page = await openApp('dmem');
  try {
    await page.waitFor(`!!document.querySelector('#app [data-filter=projects]')`, 10000);
    assert.equal(await page.eval(`!!document.querySelector('${PAPERS_TAB}')`), true);
    await page.type('#app [data-filter=projects]', 'still typing');
    await page.eval(`window.__field = document.querySelector('#app [data-filter=projects]'); true`);
    assert.equal((await admin.req('PATCH', `/api/departments/${DESIGN}`, { modules: mods.filter((m) => m !== 'documents' && m !== 'papers') })).status, 200);
    await page.eval(`import('/js/core.js').then((m) => m.syncMe())`); // what the 15-second poll calls
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Your access was updated by the coordinator'))`, 5000);
    assert.equal(await page.eval(`window.__field.isConnected && document.activeElement === window.__field && window.__field.value`), 'still typing', 'the page was not redrawn under the typing');
    assert.equal(await page.eval(`!!document.querySelector('#refresh-note')`), true, 'the "New updates" note shows instead');
    await page.eval(`import('/js/core.js').then((m) => m.syncMe())`);
    assert.equal((await toasts(page)).filter((t) => t.includes('Your access was updated')).length, 1, 'said once, not on every poll');
    await page.click('#refresh-note [data-act=apply-refresh]');
    await page.waitFor(`!window.__field.isConnected && !!document.querySelector('.shell')`, 10000);
    assert.equal(await page.eval(`!!document.querySelector('${PAPERS_TAB}')`), false, 'Refresh shows the new access');
    assert.equal(await page.eval(`!!document.querySelector('#refresh-note')`), false);
    // at rest (nobody typing) the page still redraws by itself, as before
    await page.eval(`document.activeElement && document.activeElement.blur(); window.__shell = document.querySelector('.shell'); true`);
    assert.equal((await admin.req('PATCH', `/api/departments/${DESIGN}`, { modules: mods })).status, 200);
    await page.eval(`import('/js/core.js').then((m) => m.syncMe())`);
    await page.waitFor(`!window.__shell.isConnected && !!document.querySelector('${PAPERS_TAB}')`, 10000);
    assert.equal(await page.eval(`!!document.querySelector('#refresh-note')`), false);
    assert.deepEqual(clean(page), []);
  } finally { await admin.req('PATCH', `/api/departments/${DESIGN}`, { modules: mods }); await page.close(); }
});

test('M3: an email link (?go=) opened while signed out lands on its screen after signing in; sign out then in goes home', { timeout: 60000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.goto(`${demo.base}/?go=${encodeURIComponent(`#/dept/${DESIGN}/requests`)}`);
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
    assert.equal(await page.eval('location.search + location.hash'), `#/dept/${DESIGN}/requests`, 'the address keeps the screen while signing in');
    await signIn(page, demo, 'dmem');
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && !!document.querySelector('#app [data-act=new-request]')`, 10000);
    await signOut(page);
    assert.equal(await page.eval('location.hash'), '', 'sign out clears the screen');
    await signIn(page, demo, 'dmem');
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/projects'`, 10000);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('M4: a dropped connection says so in plain words (Arabic on an Arabic accounting screen), never "Failed to fetch"', { timeout: 60000 }, async () => {
  const page = await openApp('dlead');
  try {
    await page.block(['*/api/*']);
    const msg = await page.eval(`import('/js/core.js').then((m) => m.api.get('/api/requests')).then(() => 'answered', (e) => e.message)`);
    assert.equal(msg, OFFLINE_EN);
    const raw = await page.eval(`import('/js/access.js').then((m) => m.guardedFetch('/api/requests')).then(() => 'answered', (e) => e.message)`);
    assert.equal(raw, OFFLINE_EN, 'the raw-body fetch says the same');
    // through the UI: a dialog form shows it in its error line
    await page.block([]);
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    await page.waitFor(`!!document.querySelector('#app [data-act=new-request]')`, 10000);
    await page.click('#app [data-act=new-request]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-request] [name=title]')`, 5000);
    await page.type('#modal-root [name=title]', 'Sent while offline');
    await page.block(['*/api/*']);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`(document.querySelector('#modal-root .form-error')?.textContent || '').trim() !== ''`, 8000);
    assert.equal(await text(page, '#modal-root .form-error'), OFFLINE_EN);
    await page.block([]);
  } finally { await page.close(); }
  const acc = await openApp('acc');
  try {
    const dept = await acc.eval(`import('/js/core.js').then((m) => m.S.me.department_id)`);
    await acc.eval(`location.hash = '#/dept/${dept}/accounting'`);
    await acc.waitFor(`!!document.querySelector('.ar [data-act=acc-sub]')`, 10000);
    await acc.block(['*/api/*']);
    assert.equal(await acc.eval(`import('/js/core.js').then((m) => m.api.get('/api/acc/accounts')).then(() => 'answered', (e) => e.message)`), OFFLINE_AR);
    await acc.block([]);
  } finally { await acc.close(); }
});

test('M5: bare <b> and <strong> use weight 600 (weights 400 and 600 only); the sign-in footer keeps its own 500', { timeout: 60000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('.si-foot b')`, 10000);
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.si-foot b')).fontWeight`), '500', 'the locked sign-in artwork is unchanged');
    await signIn(page, demo, 'admin');
    const w = await page.eval(`(() => { const box = document.querySelector('#app .content'); box.insertAdjacentHTML('beforeend', '<p id="m5"><b>b</b> <strong>strong</strong></p>');
      const r = [...document.querySelectorAll('#m5 b, #m5 strong')].map((e) => getComputedStyle(e).fontWeight); document.querySelector('#m5').remove(); return r; })()`);
    assert.deepEqual(w, ['600', '600']);
    await page.eval(`location.hash = '#/setup/email'`);
    await page.waitFor(`!!document.querySelector('#app .content b')`, 10000);
    const weights = await page.eval(`[...new Set([...document.querySelectorAll('#app b, #app strong')].map((e) => getComputedStyle(e).fontWeight))]`);
    assert.deepEqual(weights, ['600'], 'Setup › Email');
  } finally { await page.close(); }
});

test('M10: Sign out while a big upload is going up asks first; Keep uploading stays signed in', { timeout: 60000 }, async () => {
  const page = await openApp('dlead');
  try {
    await page.eval(`import('/js/core.js').then((m) => { m.S.uploading = 1; })`);
    await page.click('[data-act=logout]');
    await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`, 5000);
    assert.match(await text(page, '#modal-root .modal'), /still uploading/);
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`, 5000);
    await sleep(300);
    assert.equal(await page.eval(`!!document.querySelector('.shell') && !document.querySelector('form[data-form=login]')`), true, 'still signed in');
    assert.equal(await page.eval(`fetch('/api/me').then((r) => r.status)`), 200, 'the session is still there');
    await page.click('[data-act=logout]');
    await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`, 5000);
    await page.eval(`import('/js/core.js').then((m) => { m.S.uploading = 0; })`); // the upload ends with the page in real life; here it would keep beforeunload armed
    await page.click('#modal-root #confirm-ok');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
    // nothing uploading: Sign out asks nothing, as before
    await signIn(page, demo, 'dlead');
    await signOut(page);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('M11: a Levels change in a drawer over Setup › Departments & tools never asks about "Departments & tools"', { timeout: 60000 }, async () => {
  const page = await openApp('admin');
  try {
    await page.eval(`location.hash = '#/setup/departments'`);
    await page.waitFor(`!!document.querySelector('.dept-row')`, 10000);
    await page.eval(`location.hash = '#/project/${nile}/levels'`);
    await page.waitFor(`!!document.querySelector('#drawer-root input[data-level]')`, 10000);
    await page.eval(`(() => { const i = document.querySelector('#drawer-root input[data-level]'); i.value = String((Number(i.value) + 10) % 100); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor(`!!document.querySelector('#level-save')`, 5000);
    await page.click('#drawer-root .drawer [data-act=drawer-close]');
    await page.waitFor(`!document.querySelector('#drawer-root .drawer')`, 5000);
    await sleep(300);
    assert.equal(await page.eval(`!!document.querySelector('#modal-root .modal')`), false, 'no question about another page: ' + await text(page, '#modal-root .modal'));
    assert.equal(await page.eval('location.hash'), '#/setup/departments');
    assert.ok((await toasts(page)).some((t) => t.startsWith('Not saved:')), 'the dropped Levels change is told, as on every page');
    assert.equal(await page.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`), false, 'nothing armed');
    // a change on the page itself still asks, naming the page
    await page.eval(`(() => { const i = document.querySelector('.dept-row input[name=name]'); i.value = 'Not kept'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.eval(`location.hash = '#/setup/people'`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), 'You have unsaved changes in Departments & tools. Leave without saving?');
    await page.click('#confirm-ok');
    await page.waitFor(`location.hash === '#/setup/people'`, 10000);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});
