// Task 32 browser checks (spec 9, 17.19 "Access expiry", Review Focus 3): DentFlow marks its own /api replies (X-DentFlow: 1), tells an
// expired cloud sign-in (Cloudflare Access in front, simulated by tests/helpers/expiry-proxy.mjs) from its own ended session, and nobody
// loses what they typed: a page at rest reloads once (at most once a minute), a page with a dialog or typing shows a sticky banner instead,
// polling pauses while it shows, and it goes away by itself once the person has signed in again in another tab.
// Run: node --test --test-concurrency=1 tests/browser/access-expiry.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { startExpiryProxy } from '../helpers/expiry-proxy.mjs';
import { as, Client, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const CLOUD = 'Your secure sign-in has expired', SIGNED_OUT = 'You were signed out.', BUTTON = 'Sign in again (opens a new tab)';
const DESIGN = 1;
const POLL_MS = 1000; // the 15-second notification poll, sped up from the outside (an init script) so a test waits seconds, not minutes
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Init scripts, run before the app's own code on every page load (a reload too):
//  - FAST_POLL: setInterval(fn, 15000) (the notification poll, the only 15 s timer in public/js) runs every POLL_MS instead;
//  - LOADS: sessionStorage.__loads counts the page loads of this tab, so a reload (or a second one) is seen.
const FAST_POLL = `(() => { const sI = window.setInterval; window.setInterval = function (fn, ms, ...a) { return sI.call(window, fn, ms === 15000 ? ${POLL_MS} : ms, ...a); }; })()`;
const LOADS = `(() => { try { sessionStorage.setItem('__loads', String((Number(sessionStorage.getItem('__loads')) || 0) + 1)); } catch { /* no storage */ } })()`;

// the browser's own network lines for replies the app expects: the signed-out start (401 /api/me), an ended session (401),
// and the proxy's 302 to the sign-in site
const EXPECTED = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/(me|notifications|requests|login)\)$/;
const realErrors = (page) => page.consoleErrors.filter((e) => !EXPECTED.test(e));

let edge, demo, admin;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); admin = await as(demo, 'admin'); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openApp(base, { fastPoll = true, init = [] } = {}) {
  const page = await edge.newPage({ width: 1440, height: 900 });
  for (const source of [LOADS, ...(fastPoll ? [FAST_POLL] : []), ...init]) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await page.goto(base + '/');
  await signIn(page, demo, 'dlead');
  return page;
}
const loads = (page) => page.eval(`Number(sessionStorage.getItem('__loads'))`);
const banner = (page) => page.eval(`(() => { const b = document.querySelector('#access-banner'); if (!b) return null; const btn = b.querySelector('[data-act=access-signin]');
  return { text: b.textContent.replace(/\\s+/g, ' ').trim(), role: b.getAttribute('role'), button: btn ? btn.textContent.trim() : null, gold: btn ? getComputedStyle(btn).backgroundColor === 'rgb(201, 164, 108)' : null, inlineStyle: !!b.querySelector('[style]') || b.hasAttribute('style'),
    help: !b.querySelector('.ab-help').hidden, bodyClass: document.body.classList.contains('has-access-banner') }; })()`);
const HELP = 'What you typed is still here.';
const notifRequests = (page, since) => page.requests.filter((r) => r.t >= since && /\/api\/notifications(\?|$)/.test(r.url)).length;
async function openNewRequest(page, title) {
  await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
  await page.waitFor(`!!document.querySelector('#app [data-act=new-request]')`, 10000);
  await page.click('#app [data-act=new-request]');
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-request] [name=title]')`);
  await page.type('#modal-root [name=title]', title);
  await page.type('#modal-root [name=details]', 'Typed before the sign-in ran out');
}
const typed = (page) => page.eval(`(() => { const f = document.querySelector('#modal-root form[data-form=add-request]'); return f ? { title: f.title.value, details: f.details.value } : null; })()`);
const endSessions = async (email) => {
  const uid = (await (await as(demo, Object.keys(DEMO).find((k) => DEMO[k] === email))).req('GET', '/api/me')).json.user.id;
  for (const s of (await admin.req('GET', '/api/logins')).json.sessions.filter((x) => x.user_id === uid)) assert.equal((await admin.req('DELETE', `/api/sessions/${s.sid}`)).status, 200);
};
const workspace = async () => { const r = await admin.req('GET', `/api/departments/${DESIGN}/workspace`); assert.equal(r.status, 200, r.text); return r.json; };
const saved = async (title) => (await workspace()).requests.filter((r) => r.title === title).length; // requests with this title in the database

test('every /api reply carries X-DentFlow: 1 (JSON, errors, file downloads, media thumbnails); page files do not', async () => {
  const anon = new Client(demo.base);
  const seen = {};
  const mark = (name, r, status) => { assert.equal(r.status, status, `${name}: ${r.status} ${r.text.slice(0, 200)}`); seen[name] = r.headers.get('x-dentflow'); };
  mark('GET /api/branding', await anon.req('GET', '/api/branding'), 200);
  mark('GET /api/me signed out', await anon.req('GET', '/api/me'), 401);
  mark('GET /api/no-such-endpoint', await anon.req('GET', '/api/no-such-endpoint'), 404);
  mark('POST from another site', await admin.req('POST', '/api/requests', {}, { headers: { origin: 'https://elsewhere.example', 'sec-fetch-site': 'cross-site' } }), 403);
  const paper = await admin.upload(`/api/upload?kind=paper&department=${DESIGN}`, 'site-plan.pdf', Buffer.from('%PDF-1.4 site plan'));
  mark('POST /api/upload', paper, 200);
  mark('GET /api/files/:id/download', await admin.req('GET', `/api/files/${paper.json.id}/download`), 200);
  mark('GET /api/files/:id/view', await admin.req('GET', `/api/files/${paper.json.id}/view`), 200);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
  const pid = (await workspace()).projects[0].id;
  const media = await admin.upload(`/api/mkt/upload?line=turnkey&project=${pid}`, 'site-photo.jpg', jpeg);
  mark('POST /api/mkt/upload', media, 200);
  mark('POST /api/mkt/media/:id/thumb', await admin.req('POST', `/api/mkt/media/${media.json.id}/thumb`, undefined, { raw: jpeg, headers: { 'content-type': 'image/jpeg' } }), 200);
  mark('GET /api/mkt/media/:id/thumb', await admin.req('GET', `/api/mkt/media/${media.json.id}/thumb`), 200);
  mark('GET /api/mkt/media/:id/view (416)', await admin.req('GET', `/api/mkt/media/${media.json.id}/view`, undefined, { headers: { range: 'bytes=999999-' } }), 416);
  for (const [name, v] of Object.entries(seen)) assert.equal(v, '1', `${name} carries X-DentFlow: 1`);
  assert.ok(Object.keys(seen).length >= 10);
  for (const p of ['/', '/js/core.js', '/css/components.css']) assert.equal((await anon.req('GET', p)).headers.get('x-dentflow'), null, `${p} is a page file, not an /api reply`);
  assert.deepEqual(demo.errors(), []);
});

test('cloud expiry while idle: the next poll reloads the page once; a second expiry within 60 s shows the banner instead', async () => {
  const proxy = await startExpiryProxy(demo.base);
  const page = await openApp(proxy.base);
  try {
    await page.eval(`document.activeElement && document.activeElement.blur(); window.__marker = 1; true`);
    assert.equal(await loads(page), 1);
    assert.equal(await page.eval(`sessionStorage.getItem('df_expiry_reload_at')`), null);
    const t0 = Date.now();
    proxy.expire();
    await page.waitFor(`window.__marker === undefined && document.readyState === 'complete'`, 3 * POLL_MS + 8000);
    await page.waitFor(`!!document.querySelector('#access-banner')`, 10000);
    assert.equal(await loads(page), 2, 'reloaded exactly once');
    const at = Number(await page.eval(`sessionStorage.getItem('df_expiry_reload_at')`));
    assert.ok(at >= t0 - 1000 && at <= Date.now(), `df_expiry_reload_at is the time of the reload (${at})`);
    // after the reload the app asks DentFlow again, the proxy still answers 302: that second expiry within 60 s shows the banner
    const b = await banner(page);
    assert.equal(b.role, 'alert');
    assert.ok(b.text.includes(CLOUD), b.text);
    assert.equal(b.button, BUTTON);
    assert.equal(b.inlineStyle, false, 'no inline style (CSP)');
    assert.equal(b.help, false, `nothing was typed here, so no "${HELP}"`);
    await sleep(4 * POLL_MS);
    assert.equal(await loads(page), 2, 'no second reload');
    assert.equal(Number(await page.eval(`sessionStorage.getItem('df_expiry_reload_at')`)), at, 'the guard keeps the first time');
    assert.deepEqual(realErrors(page).filter((e) => !/login\.example/.test(e)), []);
  } finally { await page.close(); await proxy.close(); }
});

test('cloud expiry while typing: the banner shows, the dialog keeps its text, polling stops, the button opens a new tab, and signing in again resumes', async () => {
  const proxy = await startExpiryProxy(demo.base);
  const page = await openApp(proxy.base);
  const title = 'Chair layout for floor 2 (cloud)';
  try {
    await openNewRequest(page, title);
    await page.eval('window.__marker = 1; true');
    proxy.expire();
    await page.waitFor(`!!document.querySelector('#access-banner')`, 3 * POLL_MS + 5000);
    const b = await banner(page);
    assert.ok(b.text.includes(CLOUD), b.text);
    assert.equal(b.role, 'alert');
    assert.equal(b.button, BUTTON);
    assert.equal(b.gold, false, 'the banner button is not gold (the dialog owns the one gold button)');
    assert.equal(b.help, true, `a dialog is open: "${HELP}" shows`);
    assert.ok(b.text.includes(HELP), b.text);
    assert.equal(b.bodyClass, true, 'body.has-access-banner moves the page and dialogs below the banner');
    assert.equal(await page.eval(`(() => { const b = document.querySelector('#access-banner').getBoundingClientRect(), m = document.querySelector('#modal-root .modal').getBoundingClientRect(), t = document.querySelector('.topbar').getBoundingClientRect(); return m.top >= b.bottom && t.top >= b.bottom - 1; })()`), true, 'the banner covers neither the dialog nor the page header');
    assert.equal(await page.eval('window.__marker'), 1, 'no reload while a dialog is open');
    assert.deepEqual(await typed(page), { title, details: 'Typed before the sign-in ran out' }, 'what was typed is still there');
    assert.equal(await page.eval(`!!document.querySelector('.signin-page')`), false);
    // polling is paused while the banner shows: no /api/notifications request for 20 s (20 polls at the sped-up rate)
    const t0 = Date.now();
    await sleep(20000);
    assert.equal(notifRequests(page, t0), 0, 'no notification polling while the banner shows');
    assert.equal(await page.eval('window.__marker'), 1);
    // an upload asks first (one small probe), so nothing is sent into the sign-in wall
    const up0 = page.requests.length;
    const upErr = await page.eval(`import('/js/upload.js').then((m) => m.xhrUpload('/api/upload?kind=paper&department=${DESIGN}', new File(['x'], 'a.pdf', { type: 'application/pdf' }), () => {})).then(() => 'sent', (e) => e.message)`);
    assert.equal(upErr, CLOUD);
    // (DevTools also lists the redirect target, https://login.example/, which a redirect:'manual' fetch never loads)
    assert.deepEqual(page.requests.slice(up0).filter((r) => r.url.startsWith(proxy.base)).map((r) => r.method + ' ' + new URL(r.url).pathname), ['GET /api/me'], 'only the probe went out');
    // a failed connection counts as an expired sign-in only when the probe confirms it
    assert.equal(await page.eval(`import('/js/access.js').then((m) => m.isCloudExpiry(null, new TypeError('Failed to fetch')))`), true);
    // the button opens the sign-in in a new tab
    await page.eval(`window.__opened = []; window.open = (...a) => { window.__opened.push(a); return null; }; true`);
    await page.click('#access-banner [data-act=access-signin]');
    await page.waitFor('window.__opened.length === 1');
    assert.equal(await page.eval('window.__opened[0][0]'), '/');
    assert.equal(await page.eval(`!!document.querySelector('#modal-root form[data-form=add-request]')`), true, 'the click did not close the dialog');
    // signed in again in the other tab: coming back to this one finds out, the banner goes and polling resumes
    proxy.restore();
    assert.equal(await page.eval(`import('/js/access.js').then((m) => m.isCloudExpiry(null, new TypeError('Failed to fetch')))`), false, 'with the cloud sign-in back, a failed connection is not an expiry (the probe answers as DentFlow)');
    const t1 = Date.now();
    await page.eval(`window.dispatchEvent(new Event('focus')); true`);
    await page.waitFor(`!document.querySelector('#access-banner')`, 5000);
    await sleep(3 * POLL_MS);
    assert.ok(notifRequests(page, t1) >= 1, 'polling resumed');
    assert.deepEqual(await typed(page), { title, details: 'Typed before the sign-in ran out' });
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && [...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Request sent'))`, 8000);
    assert.equal(await saved(title), 1, 'the request was saved once');
    assert.equal(await page.eval('window.__marker'), 1, 'never reloaded');
    assert.deepEqual(realErrors(page).filter((e) => !/login\.example/.test(e)), []);
  } finally { await page.close(); await proxy.close(); }
});

test('session ended during a form (Review Focus 3): "You were signed out." banner, the dialog and its title stay, no sign-in page', async () => {
  const page = await openApp(demo.base, { fastPoll: false }); // the real 15 s poll: the submit is what finds the ended session
  const title = 'Updated reception drawing (session)';
  try {
    await openNewRequest(page, title);
    await page.eval('window.__marker = 1; true');
    await endSessions(DEMO.dlead);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!!document.querySelector('#access-banner')`, 5000);
    const b = await banner(page);
    assert.ok(b.text.includes(SIGNED_OUT), b.text);
    assert.ok(!b.text.includes(CLOUD), b.text);
    assert.equal(b.role, 'alert');
    assert.equal(b.button, BUTTON);
    assert.equal(b.gold, false);
    assert.equal(await page.eval(`!!document.querySelector('.signin-page')`), false, 'no sign-in page over the dialog');
    assert.deepEqual(await typed(page), { title, details: 'Typed before the sign-in ran out' }, 'the dialog and what was typed stay');
    assert.equal(await page.eval('window.__marker'), 1, 'no reload');
    assert.equal(await page.eval(`[...document.querySelectorAll('#toast-root .toast.err')].length`), 0, 'the banner says it; no second error toast');
    assert.equal(await saved(title), 0, 'nothing was saved while signed out');
    // keyboard: the dialog is not aria-modal while the banner shows, Tab reaches "Sign in again", and Escape keeps the dialog and its text
    assert.equal(await page.eval(`document.querySelector('#modal-root .modal').getAttribute('aria-modal')`), 'false', 'the banner is not hidden from assistive tech');
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) { await page.press('Tab'); reached = await page.eval(`document.activeElement === document.querySelector('#access-banner [data-act=access-signin]')`); }
    assert.equal(reached, true, 'Tab reaches the banner button');
    await page.press('shift+Tab');
    assert.equal(await page.eval(`document.querySelector('#modal-root .modal').contains(document.activeElement)`), true, 'Shift+Tab from the banner goes back into the dialog');
    await page.press('Tab');
    assert.equal(await page.eval(`document.activeElement.dataset.act`), 'access-signin');
    await page.press('Escape');
    await sleep(200);
    assert.deepEqual(await typed(page), { title, details: 'Typed before the sign-in ran out' }, 'Escape keeps the dialog and its text while the banner shows');
    await page.eval(`document.querySelector('#modal-root .modal-back').dispatchEvent(new MouseEvent('click', { bubbles: true })); true`);
    assert.deepEqual(await typed(page), { title, details: 'Typed before the sign-in ran out' }, 'a click beside the dialog keeps it too');
    // the button opens a new tab to sign in again; once signed in there (same browser, so the same cookie), coming back here finds out
    await page.eval(`window.__opened = []; window.open = (...a) => { window.__opened.push(a); return null; }; true`);
    await page.click('#access-banner [data-act=access-signin]');
    await page.waitFor('window.__opened.length === 1');
    assert.equal(await page.eval('window.__opened[0][0]'), '/');
    assert.equal(await page.eval(`fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: ${JSON.stringify(DEMO.dlead)}, password: ${JSON.stringify(DEMO_PW)} }) }).then((r) => r.status)`), 200);
    await page.eval(`document.dispatchEvent(new Event('visibilitychange')); true`);
    await page.waitFor(`!document.querySelector('#access-banner')`, 5000);
    assert.equal(await page.eval(`document.querySelector('#modal-root .modal').getAttribute('aria-modal') + ' ' + document.body.classList.contains('has-access-banner')`), 'true false', 'the dialog is modal again and the page offset is gone');
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && [...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Request sent'))`, 8000);
    assert.equal(await saved(title), 1, 'sent once, after signing in again');
    assert.equal(await page.eval('window.__marker'), 1, 'never reloaded');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('a real network loss (the laptop Wi-Fi drops) is not an expiry: no reload, no banner, no sign-in page', async () => {
  const page = await openApp(demo.base);
  try {
    await page.eval(`document.activeElement && document.activeElement.blur(); window.__marker = 1; true`);
    await page.block(['*/api/*']); // every /api request fails as a network error, the probe too
    const t0 = Date.now();
    await sleep(5 * POLL_MS + 500);
    assert.ok(page.requests.filter((r) => r.t >= t0 && /\/api\//.test(r.url)).length >= 3, 'the app kept trying (polls and probes)');
    assert.equal(await page.eval(`import('/js/access.js').then((m) => m.isCloudExpiry(null, new TypeError('Failed to fetch')))`), false, 'the probe gets no answer: offline, not expired');
    assert.equal(await page.eval('window.__marker'), 1, 'no reload');
    assert.equal(await loads(page), 1);
    assert.equal(await page.eval(`!!document.querySelector('#access-banner')`), false, 'no banner');
    assert.equal(await page.eval(`!!document.querySelector('.signin-page')`), false, 'no sign-in page');
    assert.equal(await page.eval(`sessionStorage.getItem('df_expiry_reload_at')`), null);
    await page.block([]);
  } finally { await page.close(); }
});

test('sessionStorage that throws (private mode, storage off): a cloud expiry at rest shows the banner and never reloads', async () => {
  const NO_STORAGE = `(() => { Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } }); })()`;
  const proxy = await startExpiryProxy(demo.base);
  const page = await openApp(proxy.base, { init: [NO_STORAGE] });
  try {
    assert.equal(await page.eval(`(() => { try { sessionStorage.length; return 'readable'; } catch (e) { return e.name; } })()`), 'SecurityError');
    await page.eval(`document.activeElement && document.activeElement.blur(); window.__marker = 1; true`);
    proxy.expire();
    await page.waitFor(`!!document.querySelector('#access-banner')`, 3 * POLL_MS + 5000);
    assert.ok((await banner(page)).text.includes(CLOUD));
    await sleep(4 * POLL_MS);
    assert.equal(await page.eval('window.__marker'), 1, 'no reload (and so no reload loop)');
    assert.deepEqual(realErrors(page).filter((e) => !/login\.example/.test(e)), []);
  } finally { await page.close(); await proxy.close(); }
});

test('session ended with no dialog open: the sign-in page comes back as in 1.1, with no banner', async () => {
  const page = await openApp(demo.base);
  try {
    await page.eval(`document.activeElement && document.activeElement.blur(); true`);
    await endSessions(DEMO.dlead);
    await page.waitFor(`!!document.querySelector('.signin-page[data-view="login"]')`, 3 * POLL_MS + 5000);
    assert.equal(await page.eval(`!!document.querySelector('#access-banner')`), false);
    assert.equal(await loads(page), 1, 'no reload');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});
