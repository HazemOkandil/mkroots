// Acceptance round 1, C7 (Task A2): urgent (major) notifications in the browser. A red banner (role=alert) at the top stays until the item
// is opened; several make one banner with a count; the department in the menu carries a red count; a short two-tone sound plays once per new
// urgent notification (never for the ones already there when the page loaded, only after a click, and not with "Sound for urgent alerts"
// off); and the banner stacks under the Task 32 sign-in banner instead of hiding it.
// Run: node --test --test-concurrency=1 tests/browser/major-alerts.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, signOut, noHorizontalScroll } from './ui.mjs';

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const DESIGN = 1;
const POLL_MS = 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// init scripts: the 15 s notification poll runs every POLL_MS; AudioContext is a stub that records every tone started and stopped
const FAST_POLL = `(() => { const sI = window.setInterval; window.setInterval = function (fn, ms, ...a) { return sI.call(window, fn, ms === 15000 ? ${POLL_MS} : ms, ...a); }; })()`;
const AUDIO = `(() => { window.__tones = []; window.__stops = []; window.__contexts = 0;
  class FakeAudio { constructor() { window.__contexts++; this.currentTime = 0; this.destination = {}; this.state = 'running'; }
    resume() { return Promise.resolve(); }
    createOscillator() { const o = { type: 'sine', frequency: { value: 0, setValueAtTime(v) { o.frequency.value = v; } }, connect: (n) => n, start: (t) => window.__tones.push({ f: o.frequency.value, t }), stop: (t) => window.__stops.push(t) }; return o; }
    createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n) => n }; } }
  window.AudioContext = FakeAudio; window.webkitAudioContext = FakeAudio; })()`;
// every POST to /api/notifications/read, with its body
const SPY = `(() => { window.__reads = []; const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'POST' && String(u).includes('/api/notifications/read')) window.__reads.push(JSON.parse(o.body)); return f.call(window, u, o); }; })()`;

let edge, demo, slead, ids = {};
before(async () => {
  edge = await launchEdge(); demo = await startDemo();
  slead = await as(demo, 'slead');
  for (const k of ['dlead', 'dmem']) ids[k] = (await (await as(demo, k)).req('GET', '/api/me')).json.user.id;
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

const ask = async (title, extra = {}) => { const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title, urgency: 4, ...extra }); assert.equal(r.status, 200, r.text); return r.json.id; };
async function open(who, size = { width: 1440, height: 900 }) {
  const page = await edge.newPage(size); await page.block(FONTS);
  for (const source of [FAST_POLL, AUDIO]) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`);
  return page;
}
const banner = (page) => page.eval(`(() => { const all = document.querySelectorAll('#major-alert'); const b = all[0]; if (!b) return null;
  return { count: all.length, role: b.getAttribute('role'), text: b.textContent.replace(/\\s+/g, ' ').trim(), buttons: [...b.querySelectorAll('button')].map((x) => x.textContent.trim()),
    inlineStyle: !!b.querySelector('[style]') || b.hasAttribute('style'), bodyClass: document.body.classList.contains('has-major-alert'), bg: getComputedStyle(b).backgroundColor }; })()`);
const menuCount = (page) => page.eval(`document.querySelector('.rail .nav[href="#/dept/${DESIGN}"] .count.urgent')?.firstChild?.textContent ?? null`);
const tones = (page) => page.eval('window.__tones.length');
const unreadMajor = (uid) => withDb(demo.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0').get(uid).n);

test('the banner stays until the item is opened; several make one banner with a count; the menu count; the sound plays once per new alert', { timeout: 120000 }, async () => {
  const first = 'Urgent chair layout for floor 3';
  const r1 = await ask(first);
  const page = await open('dlead');
  try {
    await page.eval(SPY);
    // the alert that was already there when the page loaded: banner and menu count, no sound
    await page.waitFor(`!!document.querySelector('#major-alert')`, 8000);
    let b = await banner(page);
    assert.equal(b.count, 1); assert.equal(b.role, 'alert'); assert.equal(b.inlineStyle, false, 'no inline style (CSP)');
    assert.ok(b.text.includes(first), b.text); assert.deepEqual(b.buttons, ['Open']);
    assert.equal(b.bodyClass, true);
    assert.equal(b.bg, 'rgb(61, 38, 33)', 'red (the problem colour made opaque), never gold');
    assert.equal(await menuCount(page), '1');
    await sleep(3 * POLL_MS);
    assert.equal(await tones(page), 0, 'no sound for an alert that was already there when the page loaded');

    // the banner stays while the person moves about
    await page.eval(`location.hash = '#/dept/${DESIGN}/team'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/team' && !!document.querySelector('#app .tab.active[href$="/team"]')`, 8000);
    await sleep(2 * POLL_MS);
    assert.ok((await banner(page)).text.includes(first), 'still there on another page');

    // a second one arrives: one banner with a count and Show all; the sound plays once (two tones, 0.4 s at most)
    const second = 'Urgent compressor spec sheet';
    const r2 = await ask(second);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('2 urgent')`, 8000);
    b = await banner(page);
    assert.equal(b.count, 1, 'one banner'); assert.ok(b.text.includes(second), 'the newest is named: ' + b.text);
    assert.deepEqual(b.buttons, ['Open', 'Show all']);
    assert.equal(await menuCount(page), '2');
    await page.waitFor('window.__tones.length > 0', 4000);
    await sleep(4 * POLL_MS);
    assert.equal(await tones(page), 2, 'one two-tone sound, played once');
    const { t, s } = await page.eval('({ t: window.__tones.map((x) => x.t), s: window.__stops })');
    assert.ok(Math.max(...s) - Math.min(...t) <= 0.4 + 1e-9, `short: ${JSON.stringify({ t, s })}`);
    assert.equal(await page.eval('window.__contexts'), 1, 'one AudioContext, made after the first click');

    // Show all opens the notifications panel, with the urgent ones marked
    await page.click('#major-alert [data-act=major-all]');
    await page.waitFor(`!document.querySelector('#notif-panel').classList.contains('hide') && document.querySelectorAll('#notif-panel .notif.major').length >= 2`, 5000);
    await page.click('[data-act=notif-close]');

    // Open goes to the newest one's page and opens it at once (an explicit Open); the older one is opened once its row has been on screen
    // for 1 s (ruling R5): then the banner and the count go
    assert.equal(unreadMajor(ids.dlead), 2);
    await page.click('#major-alert [data-act=major-open]');
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && !!document.querySelector('#app [data-entity="request:${r1}"]')`, 5000);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes(${JSON.stringify(first)})`, 3000); // the newest went at once
    await page.eval(`(() => { document.querySelector('#app [data-entity="request:${r1}"]').scrollIntoView({ block: 'center' }); return true; })()`);
    await page.waitFor(`!document.querySelector('#major-alert') && !document.body.classList.contains('has-major-alert')`, 5000);
    assert.equal(await menuCount(page), null);
    assert.equal(unreadMajor(ids.dlead), 0);
    await page.settle();
    const reads = await page.eval('window.__reads');
    assert.deepEqual(reads.map((x) => `${x.entity_type}:${x.entity_id}`).sort(), [`request:${r1}`, `request:${r2}`].sort(), 'one write per opened item: ' + JSON.stringify(reads));
    await sleep(3 * POLL_MS);
    assert.equal(await page.eval('!!document.querySelector("#major-alert")'), false, 'it does not come back');
    assert.equal(await tones(page), 2, 'and no more sound');
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { await page.close(); }
});

test('with "Sound for urgent alerts" off there is no sound (the banner still shows)', { timeout: 90000 }, async () => {
  const page = await open('dmem');
  try {
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root [name=sound_alerts]')`);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=sound_alerts]').checked`), true, 'on by default');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=sound_alerts]').closest('label').textContent.trim()`), 'Sound for urgent alerts');
    await page.click('#modal-root [name=sound_alerts]');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Sound off'))`, 5000);
    assert.equal(withDb(demo.dataDir, (db) => db.prepare('SELECT sound_alerts FROM users WHERE id=?').get(ids.dmem).sound_alerts), 0);
    await page.click('[data-act=modal-close]');
    await sleep(2 * POLL_MS);
    await ask('Urgent tagged to the designer', { tagged_user_id: ids.dmem });
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Urgent tagged to the designer')`, 8000);
    await sleep(3 * POLL_MS);
    assert.equal(await tones(page), 0, 'no sound with the switch off');
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { await page.close(); }
});

test('it stacks under the sign-in banner (which keeps the top spot), keyboard users reach it from an open dialog, and phones do not scroll sideways', { timeout: 90000 }, async () => {
  await ask('Urgent request while signed out');
  const page = await open('dlead');
  try {
    await page.waitFor(`!!document.querySelector('#major-alert')`, 8000);
    const rect = (sel) => `(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; })()`;
    const strip = await page.eval(rect('#test-strip'));
    let m = await page.eval(rect('#major-alert'));
    assert.ok(m.top >= strip.bottom - 0.5, 'under the TEST COPY strip');
    assert.ok((await page.eval(rect('.topbar'))).top >= m.bottom - 1, 'the page header starts below it');
    // M5: first in the page for a keyboard user (before #app), as it is first on screen
    assert.equal(await page.eval(`!!(document.querySelector('#major-alert').compareDocumentPosition(document.getElementById('app')) & Node.DOCUMENT_POSITION_FOLLOWING)`), true);
    // M4: a dialog opened while it shows is not aria-modal (the banner stays reachable), and Tab from the dialog itself starts at its first control
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`);
    assert.equal(await page.eval(`document.querySelector('#modal-root .modal').getAttribute('aria-modal')`), 'false');
    await sleep(100);
    await page.eval(`document.querySelector('#modal-root .modal').focus(); true`);
    await page.press('Tab');
    assert.equal(await page.eval(`(() => { const box = document.querySelector('#modal-root .modal'), f = box.querySelector('input:not([type=hidden]),button,select,textarea'); return document.activeElement === f; })()`), true, 'Tab from the dialog itself goes to its first control, not the banner');
    // then the sign-in runs out: both banners show, the sign-in one on top
    await page.eval(`import('/js/core.js').then((c) => { c.HOOKS.handleExpiry('session'); return true; })`);
    await page.waitFor(`!!document.querySelector('#access-banner')`);
    const a = await page.eval(rect('#access-banner'));
    m = await page.eval(rect('#major-alert'));
    assert.ok(a.top >= strip.bottom - 0.5 && m.top >= a.bottom - 0.5, `access ${JSON.stringify(a)} above urgent ${JSON.stringify(m)}`);
    assert.equal(await page.eval(`document.body.classList.contains('has-access-banner') && document.body.classList.contains('has-major-alert')`), true);
    assert.ok((await page.eval(rect('#modal-root .modal'))).top >= m.bottom - 0.5, 'the dialog is below both');
    assert.ok((await page.eval(rect('.topbar'))).top >= m.bottom - 1, 'so is the page header');
    // Tab from inside the dialog reaches "Sign in again" and the urgent banner's Open, then comes back to the dialog (no trap)
    const seen = new Set();
    for (let i = 0; i < 14; i++) { await page.press('Tab'); seen.add(await page.eval(`(() => { const a = document.activeElement; return a.closest('#access-banner') ? 'access' : a.closest('#major-alert') ? 'major:' + a.dataset.act : a.closest('#modal-root') ? 'dialog' : 'other'; })()`)); }
    assert.ok(seen.has('access') && seen.has('major:major-open') && seen.has('dialog'), [...seen].join(', '));
    assert.ok(!seen.has('other'), 'focus stays among the banners and the dialog');
    // signed in again: the sign-in banner goes, the urgent one moves up and stays
    await page.eval(`import('/js/core.js').then((c) => { c.HOOKS.clearExpiry(); return true; })`);
    await page.waitFor(`!document.querySelector('#access-banner')`);
    m = await page.eval(rect('#major-alert'));
    assert.ok(Math.abs(m.top - strip.bottom) <= 1, 'back under the strip');
    assert.equal(await page.eval(`document.body.classList.contains('has-major-alert') && !document.body.classList.contains('has-access-banner')`), true);
    assert.equal(await page.eval(`document.querySelector('#modal-root .modal').getAttribute('aria-modal')`), 'false', 'still not aria-modal: the urgent banner still shows');
    await page.click('[data-act=modal-close]');
    // a phone: no sideways scroll, the buttons fit
    await page.setViewport(390, 844, true);
    await sleep(300);
    assert.equal(await noHorizontalScroll(page), true);
    assert.equal(await page.eval(`[...document.querySelectorAll('#major-alert button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0; })`), true);
    assert.ok((await page.eval(rect('.topbar'))).top >= (await page.eval(rect('#major-alert'))).bottom - 1);
    // M8: the closed phone menu shows that urgent alerts wait inside it
    assert.deepEqual(await page.eval(`(() => { const b = document.querySelector('.menu-btn'); return [b.classList.contains('has-urgent'), getComputedStyle(b, '::after').backgroundColor, b.getAttribute('aria-label')]; })()`),
      [true, 'rgb(238, 149, 131)', 'Menu, urgent alerts waiting']);
  } finally { await page.close(); }
});

// ---------------------------------------------------------------- fix round 1
const deptId = async (key) => (await slead.req('GET', '/api/me')).json.all_departments.find((d) => d.key === key).id;
const askTo = async (to, title) => { const r = await slead.req('POST', '/api/requests', { to_department_id: to, title, urgency: 4 }); assert.equal(r.status, 200, r.text); return r.json.id; };

test('M9: no AudioContext and no sound before the first click; after it, a new alert chimes once', { timeout: 90000 }, async () => {
  const inst = await deptId('installation');
  const c = await as(demo, 'ilead'); const eq = c.cookie.indexOf('='), name = c.cookie.slice(0, eq), value = c.cookie.slice(eq + 1);
  const page = await edge.newPage({ width: 1440, height: 900 }); await page.block(FONTS);
  for (const source of [FAST_POLL, AUDIO]) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await page.send('Network.setCookie', { name, value, url: demo.base });
  try {
    await page.goto(demo.base + '/'); // already signed in: no click or key press on this page yet
    await page.waitFor(`!!document.querySelector('#app .shell')`, 10000);
    await sleep(2 * POLL_MS);
    await askTo(inst, 'Urgent before any click');
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Urgent before any click')`, 8000);
    await sleep(2 * POLL_MS);
    assert.deepEqual(await page.eval('[window.__contexts, window.__tones.length]'), [0, 0], 'nothing made, nothing played');
    await page.click('.topbar h1');
    assert.equal(await page.eval('window.__contexts'), 1, 'the first click makes the AudioContext');
    await askTo(inst, 'Urgent after the click');
    await page.waitFor('window.__tones.length > 0', 8000);
    await sleep(2 * POLL_MS);
    assert.equal(await tones(page), 2);
  } finally { await page.close(); }
});

test('M2 and I2: an urgent row in the panel opens its whole item; the next person on the same tab still gets their own banner and count', { timeout: 120000 }, async () => {
  const title = 'Urgent shared PC check';
  const rid = await ask(title, { tagged_user_id: ids.dmem }); // the Design lead's row is written first, the designer's after it
  const page = await open('dmem');
  try {
    await page.eval(SPY);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes(${JSON.stringify(title)})`, 8000);
    await page.click('.bell');
    await page.waitFor(`!!document.querySelector('#notif-panel .notif.major[data-entity="request:${rid}"]')`, 5000);
    await page.click(`#notif-panel .notif.major[data-entity="request:${rid}"]`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests'`, 5000);
    await page.settle();
    assert.ok((await page.eval('window.__reads')).some((x) => x.entity_type === 'request' && x.entity_id === rid), 'the panel click marks the item, not just one row: ' + JSON.stringify(await page.eval('window.__reads')));
    assert.equal(withDb(demo.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0 AND entity_type=? AND entity_id=?').get(ids.dmem, 'request', rid).n), 0);
    // the designer signs out; the Design lead signs in on the same tab and still has the alert for that request
    await signOut(page);
    assert.equal(await page.eval(`!!document.querySelector('#major-alert') || document.body.classList.contains('has-major-alert')`), false, 'nothing of the designer\'s is left on the sign-in page');
    await signIn(page, demo, 'dlead');
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes(${JSON.stringify(title)})`, 8000);
    assert.ok(Number(await menuCount(page)) >= 1);
    assert.equal(unreadMajor(ids.dlead) > 0, true);
  } finally { await page.close(); }
});

test('I3: two tabs of one person chime once for a new alert', { timeout: 120000 }, async () => {
  const inst = await deptId('installation');
  const a = await open('ilead');
  const b = await edge.newPage({ width: 1440, height: 900, sameContextAs: a }); await b.block(FONTS);
  try {
    for (const source of [FAST_POLL, AUDIO]) await b.send('Page.addScriptToEvaluateOnNewDocument', { source });
    await b.goto(demo.base + '/'); // the same browser: already signed in
    await b.waitFor(`!!document.querySelector('#app .shell')`, 10000);
    await b.click('.topbar h1'); // both tabs may play sound
    await sleep(2 * POLL_MS);
    await askTo(inst, 'Urgent for two tabs');
    await a.send('Page.bringToFront');
    await a.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Urgent for two tabs')`, 8000);
    await b.send('Page.bringToFront');
    await b.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Urgent for two tabs')`, 8000);
    await sleep(3 * POLL_MS);
    assert.equal(await tones(a) + await tones(b), 2, `one sound in all (a ${await tones(a)}, b ${await tones(b)})`);
  } finally { await b.close(); await a.close(); }
});

test('I3: with more than 50 urgent alerts, opening one lets an older one into the list without a sound', { timeout: 120000 }, async () => {
  const inst = await deptId('installation');
  const uid = (await (await as(demo, 'ilead')).req('GET', '/api/me')).json.user.id;
  const t = Date.now();
  withDb(demo.dataDir, (db) => { const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,0,?,1,'request',?)`);
    for (let i = 0; i < 52; i++) st.run(uid, 'request', `Seeded urgent ${i}`, '', `#/dept/${inst}/requests`, new Date(t + i).toISOString(), 900000 + i); });
  const page = await open('ilead');
  try {
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Seeded urgent 51')`, 8000);
    await sleep(2 * POLL_MS);
    assert.equal(await tones(page), 0);
    await page.click('#major-alert [data-act=major-open]'); // the newest goes; an older one slides into the newest-50 window
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('Seeded urgent 50')`, 8000);
    await sleep(3 * POLL_MS);
    assert.equal(await tones(page), 0, 'no sound for an alert that is not new');
  } finally { await page.close(); }
});

test('N1: a "highest heard" mark above every id (a restored backup, reused ids) is lowered quietly, and the next alert sounds once', { timeout: 90000 }, async () => {
  const inst = await deptId('installation');
  const uid = (await (await as(demo, 'ilead')).req('GET', '/api/me')).json.user.id;
  const page = await open('ilead');
  try {
    await sleep(2 * POLL_MS);
    await page.eval(`localStorage.setItem('df-major-heard-${uid}', '999999999'); true`); // as if the ids had gone down under the stored mark
    await sleep(3 * POLL_MS);
    const maxId = withDb(demo.dataDir, (db) => db.prepare('SELECT MAX(id) m FROM notifications WHERE user_id=?').get(uid).m);
    assert.equal(Number(await page.eval(`localStorage.getItem('df-major-heard-${uid}')`)), maxId, 'lowered to this person\'s newest id');
    assert.equal(await tones(page), 0, 'quietly');
    await askTo(inst, 'Urgent after a restore');
    await page.waitFor('window.__tones.length > 0', 8000);
    await sleep(3 * POLL_MS);
    assert.equal(await tones(page), 2, 'one two-tone sound, once');
  } finally { await page.close(); }
});

test('M7: Setup → Email says that urgent alerts are always emailed', { timeout: 60000 }, async () => {
  const page = await open('admin');
  try {
    await page.eval(`location.hash = '#/setup/email'`);
    await page.waitFor(`!!document.querySelector('[data-urgent-hint]')`, 8000);
    assert.equal(await page.eval(`document.querySelector('[data-urgent-hint]').textContent`), 'Urgent alerts are always emailed to people who have email on, whatever is ticked here.');
  } finally { await page.close(); }
});

// ---------------------------------------------------------------- Task A4 (A2 M3)
test('A2 M3: a problem escalated to a department without the Problems tool opens on its Requests page, which lists it, and Open clears the banner', { timeout: 90000 }, async () => {
  const rec = await deptId('reception');
  const title = 'Urgent lost site keys', own = 'Front door lock broken';
  // M6 (fix round 1): one of Reception's own problems, reported for it by the CEO, is listed apart from the ones sent to it
  const o = await (await as(demo, 'ceo')).req('POST', '/api/escalations', { title: own, department_id: rec, urgency: 2 });
  assert.equal(o.status, 200, o.text);
  const r = await slead.req('POST', '/api/escalations', { title, escalated_to_department_id: rec, urgency: 4 });
  assert.equal(r.status, 200, r.text);
  const page = await open('rec');
  try {
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes(${JSON.stringify(title)})`, 8000);
    await page.click('#major-alert [data-act=major-open]');
    await page.waitFor(`location.hash === '#/dept/${rec}/requests' && !!document.querySelector('#app [data-opens] [data-entity="problem:${r.json.id}"]')`, 8000);
    const shown = await page.eval(`(() => ({ app: document.querySelector('#app').textContent.replace(/\\s+/g, ' '), active: document.querySelector('#app .tab.active')?.getAttribute('href') }))()`);
    assert.ok(!/Could not load|does not exist/.test(shown.app), 'no dead end');
    assert.ok(shown.app.includes('Problems sent to Admin & Reception') && shown.app.includes(title), shown.app.slice(0, 400));
    assert.equal(shown.active, `#/dept/${rec}/requests`);
    const groups = await page.eval(`(() => ({ sent: document.querySelector('#app [data-problems=sent]')?.textContent || '', own: document.querySelector('#app [data-problems=own]')?.textContent || '',
      heads: [...document.querySelectorAll('#app .section-title h2')].map((h) => h.textContent), count: document.querySelector('#app .tab.active .count')?.textContent }))()`);
    assert.ok(groups.sent.includes(title) && !groups.sent.includes(own), 'only the problem sent to Reception is under "Problems sent to"');
    assert.ok(groups.own.includes(own) && groups.heads.includes('Problems in Admin & Reception'), JSON.stringify(groups.heads));
    assert.equal(groups.count, '2', 'the Requests tab counts the open problems it shows');
    // both alerts: Open cleared one at once; the other goes once its row has been on screen for 1 s (ruling R5)
    await page.eval(`(() => { document.querySelector('#app [data-entity="problem:${o.json.id}"]').scrollIntoView({ block: 'center' }); return true; })()`);
    await page.waitFor(`!document.querySelector('#major-alert')`, 8000);
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { await page.close(); }
});

// ---------------------------------------------------------------- Task A5 fix round 1, ruling R5 (closes A2 M1)
test('R5: the banner stays while the item\'s row is drawn but off screen, and goes once the row has been on screen for 1 s', { timeout: 120000 }, async () => {
  // many other requests to Design (urgent for the lead only), and one for the designer that sorts last (urgency 1)
  for (let i = 0; i < 20; i++) await ask(`R5 filler ${i}`, { urgency: 5 });
  const title = 'R5 urgent at the bottom';
  const rid = await ask(title, { tagged_user_id: ids.dmem, urgency: 1 });
  // fixture: the designer's urgent alerts from the earlier checks are read, so this one is the only banner
  withDb(demo.dataDir, (db) => db.prepare(`UPDATE notifications SET read=1, read_at=? WHERE user_id=? AND major=1 AND read=0 AND NOT (entity_type='request' AND entity_id=?)`).run(new Date().toISOString(), ids.dmem, rid));
  const page = await open('dmem', { width: 1440, height: 700 });
  try {
    await page.eval(SPY);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes(${JSON.stringify(title)})`, 8000);
    // the Requests page draws the row, below the fold: nothing is opened
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    const row = `document.querySelector('#app [data-entity="request:${rid}"]')`;
    await page.waitFor(`!!${row}`, 8000);
    await page.settle(); await sleep(2000);
    assert.equal(await page.eval(`(() => { const b = ${row}.getBoundingClientRect(); return b.top >= innerHeight; })()`), true, 'the row is below the fold');
    assert.ok((await banner(page))?.text.includes(title), 'drawn is not opened: the banner stays');
    assert.equal((await page.eval('window.__reads')).length, 0, 'nothing marked read');
    assert.equal(unreadMajor(ids.dmem), 1);
    // scrolled into view: 1 s later it is opened, with one write, and the banner goes
    await page.eval(`(() => { ${row}.scrollIntoView({ block: 'center' }); return true; })()`);
    await page.waitFor(`!document.querySelector('#major-alert')`, 4000);
    assert.deepEqual(await page.eval('window.__reads'), [{ entity_type: 'request', entity_id: rid }]);
    assert.equal(unreadMajor(ids.dmem), 0);
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { await page.close(); }
});

// ---------------------------------------------------------------- final review (F1, F3, F4, F5, F7, F8)
const SITE = 2;
const quietAll = (uid) => withDb(demo.dataDir, (db) => db.prepare(`UPDATE notifications SET read=1, read_at=? WHERE user_id=? AND read=0`).run(new Date().toISOString(), uid));
const uidOf = async (who) => (await (await as(demo, who)).req('GET', '/api/me')).json.user.id;
let adminC = null;
const projectName = async (pid) => { adminC ||= await as(demo, 'admin'); return (await adminC.req('GET', `/api/projects/${pid}`)).json.project.name; };
const toastSays = (re) => `[...document.querySelectorAll('#toast-root .toast')].some((t) => ${re}.test(t.textContent))`;
// a Design Requests page long enough to scroll (the checks below need rows below the fold), whatever ran before
const longDesignList = async () => {
  const open = withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM requests WHERE to_department_id=? AND status='open' AND urgency>1`).get(DESIGN).n);
  for (let i = open; i < 20; i++) await ask(`Long list filler ${i}`, { urgency: 5 });
  quietAll(ids.dlead);
};

// F1: the banner sits above dialogs, and its Open used to move the project drawer behind an open Edit dialog, which then saved into the other
// project. Now Open waits: the dialog and the drawer stay as they are, and the item opens once the dialog closes.
test('F1: Open on the banner while a dialog is open waits for the dialog to close; the dialog saves into its own project', { timeout: 120000 }, async () => {
  const lead = await as(demo, 'dlead'), mem = await as(demo, 'dmem');
  const pA = (await createProject(lead, { name: 'F1 Full Arch #077', department_id: DESIGN })).json.id;
  const pB = (await createProject(lead, { name: 'F1 Implant Bridge #118', department_id: DESIGN })).json.id;
  assert.ok(pA && pB);
  quietAll(ids.dlead);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/project/${pA}'`);
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'F1 Full Arch #077'`, 8000);
    await page.click('[data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]') && document.activeElement?.closest?.('#modal-root form') !== null`, 5000);
    await page.type('#modal-root form[data-form=edit-project] [name=name]', 'F1 Full Arch #077 (edited)');
    const prob = await mem.req('POST', '/api/escalations', { project_id: pB, title: 'F1 crack on the bridge', urgency: 4 });
    assert.equal(prob.status, 200, prob.text);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('F1 crack on the bridge')`, 8000);
    await page.click('#major-alert [data-act=major-open]');
    await page.waitFor(toastSays(/opens when you close this window/i), 3000);
    await sleep(1500);
    const st = await page.eval(`({ title: document.querySelector('#drawer-title')?.textContent, hash: location.hash, dialog: !!document.querySelector('#modal-root form[data-form=edit-project]'),
      typed: document.querySelector('#modal-root [name=name]')?.value, banner: (document.querySelector('#major-alert')?.textContent || '') })`);
    assert.deepEqual([st.title, st.hash, st.dialog, st.typed], ['F1 Full Arch #077', `#/project/${pA}`, true, 'F1 Full Arch #077 (edited)'], 'nothing moved under the dialog: ' + JSON.stringify(st));
    assert.ok(st.banner.includes('F1 crack on the bridge'), 'the alert is still there until it really opens');
    await page.click('#modal-root form[data-form=edit-project] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`, 5000);
    // the dialog closed: now the item opens
    await page.waitFor(`location.hash.startsWith('#/project/${pB}') && document.querySelector('#drawer-title')?.textContent === 'F1 Implant Bridge #118'`, 8000);
    await page.waitFor(`!(document.querySelector('#major-alert')?.textContent || '').includes('F1 crack on the bridge')`, 5000);
    await page.settle(); await sleep(500);
    assert.equal(await page.eval(`document.querySelector('#drawer-title')?.textContent`), 'F1 Implant Bridge #118', 'and it stays on that project');
    assert.equal(await projectName(pA), 'F1 Full Arch #077 (edited)', 'the edit went to the project the dialog was opened for');
    assert.equal(await projectName(pB), 'F1 Implant Bridge #118', 'the other project is untouched');
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { await page.close(); }
});

// F1, second guard: anything else that moves the drawer under an open project dialog (Back/Forward, a typed address) can never make it save
// into the other project. The dialog keeps the project it was opened for; Save refuses, keeps the typed text and writes nothing.
test('F1: a project dialog keeps its own project; with another project opened behind it, Save writes nothing and says why', { timeout: 120000 }, async () => {
  const lead = await as(demo, 'dlead');
  const pA = (await createProject(lead, { name: 'F1 guard A', department_id: DESIGN })).json.id;
  const pB = (await createProject(lead, { name: 'F1 guard B', department_id: DESIGN })).json.id;
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/project/${pA}'`);
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'F1 guard A'`, 8000);
    await page.click('[data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]') && document.activeElement?.closest?.('#modal-root form') !== null`, 5000);
    await page.type('#modal-root form[data-form=edit-project] [name=name]', 'F1 guard A (edited)');
    await page.eval(`location.hash = '#/project/${pB}'`); // as the browser's Back or Forward would
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'F1 guard B'`, 8000);
    await page.click('#modal-root form[data-form=edit-project] [type=submit]');
    await page.waitFor(`(document.querySelector('#modal-root .form-error')?.textContent || '') !== ''`, 5000);
    assert.equal(await page.eval(`document.querySelector('#modal-root .form-error').textContent`), 'Nothing was saved: another project opened behind this window. Press Back to return to F1 guard A, then save again.');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=name]').value`), 'F1 guard A (edited)', 'the typed text stays');
    assert.equal(await projectName(pA), 'F1 guard A'); assert.equal(await projectName(pB), 'F1 guard B', 'nothing written');
    // back on its own project, the same Save works
    await page.eval(`location.hash = '#/project/${pA}'`);
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'F1 guard A'`, 8000);
    await page.click('#modal-root form[data-form=edit-project] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await projectName(pA), 'F1 guard A (edited)'); assert.equal(await projectName(pB), 'F1 guard B');
  } finally { await page.close(); }
});

// F3: Show all opened the bell panel inside the top bar, under the project drawer and the phone menu, and did nothing on Finance (no bell
// there). Now it closes the drawer and the phone menu first, and from Finance goes to a page that has the list.
test('F3: Show all shows the list on top: over a project drawer, from the phone menu and from Finance', { timeout: 150000 }, async () => {
  const ceoId = await uidOf('ceo'); quietAll(ceoId);
  // two urgent alerts for the CEO (fixture: rows as notify() writes them, about two real open requests)
  const reqIds = [await ask('F3 first request'), await ask('F3 second request')]; quietAll(ids.dlead);
  withDb(demo.dataDir, (db) => { const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,0,?,1,'request',?)`);
    reqIds.forEach((rid, i) => st.run(ceoId, 'request', `F3 urgent ${i}`, '', `#/dept/${DESIGN}/requests`, new Date(Date.now() + i).toISOString(), rid)); });
  const pid = withDb(demo.dataDir, (db) => db.prepare(`SELECT id FROM projects WHERE department_id=? AND archived=0 ORDER BY id LIMIT 1`).get(DESIGN).id);
  const onTop = `(() => { const p = document.querySelector('#notif-panel'); if (!p || p.classList.contains('hide')) return false; const r = p.getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)); return !!t && p.contains(t) && p.contains(document.activeElement); })()`;
  const page = await open('ceo');
  try {
    await page.waitFor(`!!document.querySelector('#major-alert [data-act=major-all]')`, 8000);
    // over a project drawer
    await page.eval(`location.hash = '#/project/${pid}'`);
    await page.waitFor(`!!document.querySelector('#drawer-root .drawer')`, 8000);
    await page.click('#major-alert [data-act=major-all]');
    await page.waitFor(onTop, 6000);
    assert.equal(await page.eval(`!!document.querySelector('#drawer-root').firstChild`), false, 'the drawer was closed first');
    await page.click('[data-act=notif-close]');
    // on Finance (no bell there): a page that has the list
    await page.eval(`location.hash = '#/finance/overview'`);
    await page.waitFor(`!!document.querySelector('.fin') && !!document.querySelector('#major-alert [data-act=major-all]')`, 10000);
    await page.click('#major-alert [data-act=major-all]');
    await page.waitFor(`!document.querySelector('.fin') && ${onTop}`, 8000);
    await page.click('[data-act=notif-close]');
    // from the open phone menu
    await page.setViewport(390, 844, true); await sleep(300);
    await page.click('.menu-btn');
    await page.waitFor(`(() => { const b = document.querySelector('.rail-back'); return !!b && !b.classList.contains('hide') && b.getClientRects().length > 0; })()`, 3000);
    await page.click('#major-alert [data-act=major-all]');
    await page.waitFor(`(() => { const b = document.querySelector('.rail-back'); return !b || b.classList.contains('hide') || b.getClientRects().length === 0; })() && ${onTop}`, 6000);
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), []);
  } finally { quietAll(ceoId); await page.close(); }
});

// F4: the banner adds room at the top of the page. It used to be taken away the moment the last alert went (1 s after its row came into
// view, just as the person reached for Accept), so the whole page jumped up under the pointer. Now nothing the person is looking at moves.
test('F4: at the top of a page, the row under the pointer does not move when the last urgent alert goes; the room is given back on the next page', { timeout: 120000 }, async () => {
  const lead = await as(demo, 'dlead'), slt = await uidOf('slead'); quietAll(slt);
  const r2 = await lead.req('POST', '/api/requests', { to_department_id: SITE, title: 'F4 top row', urgency: 4 });
  assert.equal(r2.status, 200, r2.text);
  const sp = await open('slead', { width: 1440, height: 2000 });
  try {
    await sp.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('F4 top row')`, 8000);
    await sp.eval(`location.hash = '#/dept/${SITE}/requests'`);
    const row = `document.querySelector('#app [data-entity="request:${r2.json.id}"]')`;
    await sp.waitFor(`!!${row}`, 8000);
    assert.equal(await sp.eval('scrollY'), 0);
    const before = await sp.eval(`Math.round(${row}.getBoundingClientRect().top)`);
    await sp.waitFor(`!document.querySelector('#major-alert')`, 5000);
    await sleep(300);
    assert.equal(await sp.eval(`Math.round(${row}.getBoundingClientRect().top)`), before, 'the row did not move up when the banner went');
    const pad = () => sp.eval(`parseFloat(getComputedStyle(document.body).paddingTop)`);
    const held = await pad();
    await sp.eval(`location.hash = '#/dept/${SITE}'`);
    await sp.waitFor(`!location.hash.endsWith('/requests') && !!document.querySelector('#app .topbar')`, 8000); await sp.settle();
    assert.ok(await pad() < held, `the room is given back on the next page (${held} -> ${await pad()})`);
  } finally { await sp.close(); }
});

test('F4: scrolled down a page, the row being read does not move when the banner goes or comes', { timeout: 150000 }, async () => {
  await longDesignList();
  // (a) scrolled down the Design requests: the last urgent row scrolled into view clears the banner; the row stays where it is
  const rid = await ask('F4 bottom row', { urgency: 1 });
  const page = await open('dlead', { width: 1440, height: 700 });
  try {
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('F4 bottom row')`, 8000);
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    const row = `document.querySelector('#app [data-entity="request:${rid}"]')`;
    await page.waitFor(`!!${row}`, 8000); await page.settle();
    const top = () => page.eval(`Math.round(${row}.getBoundingClientRect().top)`);
    await page.eval(`(() => { ${row}.scrollIntoView({ block: 'center' }); return true; })()`);
    assert.ok(await page.eval('scrollY') > 0, 'the page is scrolled');
    const before = await top();
    await page.waitFor(`!document.querySelector('#major-alert')`, 5000);
    await sleep(300);
    assert.equal(await top(), before, 'the row did not jump when the banner went');
    // (b) after moving to another page and back (the room is given back), a new urgent alert arrives while scrolled: the row stays put
    await page.eval(`location.hash = '#/dept/${DESIGN}/team'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/team'`, 8000); await page.settle();
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && !!${row}`, 8000); await page.settle();
    await page.eval(`(() => { ${row}.scrollIntoView({ block: 'center' }); return true; })()`);
    await sleep(300);
    assert.ok(await page.eval('scrollY') > 0);
    const before2 = await top();
    const prob = await (await as(demo, 'dmem')).req('POST', '/api/escalations', { title: 'F4 arriving problem', department_id: DESIGN, urgency: 4 });
    assert.equal(prob.status, 200, prob.text);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('F4 arriving problem')`, 8000);
    await page.settle(); await sleep(300);
    assert.equal(await top(), before2, 'the row did not jump when the banner came');
  } finally { await page.close(); }
});

// F5: Open replaced itself with the next alert's Open in the same place, so the second click of a double-click opened (and cleared, and
// marked "Seen") the next alert too, before anyone had looked at it.
test('F5: a double-click on Open opens one alert, never the next one as well', { timeout: 90000 }, async () => {
  quietAll(ids.dlead);
  for (const t of ['F5 first', 'F5 second', 'F5 third']) await ask(t);
  const page = await open('dlead');
  try {
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('3 urgent')`, 8000);
    await page.eval(SPY);
    const { x, y } = await page.eval(`(() => { const r = document.querySelector('#major-alert [data-act=major-open]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const m = (type, clickCount) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount });
    await m('mouseMoved', 0); await m('mousePressed', 1); await m('mouseReleased', 1);
    await sleep(120);
    await m('mousePressed', 2); await m('mouseReleased', 2);
    await sleep(600); // well before any row could count (1 s on screen)
    const reads = (await page.eval('window.__reads')).filter((b) => b.entity_type);
    assert.equal(reads.length, 1, 'one alert opened: ' + JSON.stringify(reads));
  } finally { await page.close(); }
});

// F7: the automatic refresh (a new notification while nobody is touching the page) draws the new row on screen; it used to count as looked
// at 1 s later, so the banner flashed for a second and "Seen by" named someone who was away. Now such a row waits for the person: a key,
// a click, a touch, the wheel or the mouse moving.
test('F7: a row drawn by the automatic refresh counts only after the person is back', { timeout: 120000 }, async () => {
  quietAll(ids.dlead);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && !!document.querySelector('#app [data-opens]')`, 8000);
    await page.settle(); await sleep(1500);
    await page.eval(SPY);
    const rid = await ask('F7 while away', { urgency: 5 });
    const row = `document.querySelector('#app [data-entity="request:${rid}"]')`;
    await page.waitFor(`!!${row} && (document.querySelector('#major-alert')?.textContent || '').includes('F7 while away')`, 8000);
    assert.equal(await page.eval(`(() => { const b = ${row}.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; })()`), true, 'the new row is on screen');
    await sleep(2500);
    assert.ok((await banner(page))?.text.includes('F7 while away'), 'nobody touched the page: the banner stays');
    assert.equal((await page.eval('window.__reads')).filter((b) => b.entity_id === rid).length, 0, 'not read');
    assert.equal(withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='request' AND entity_id=?`).get(rid).n), 0, 'not "seen"');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 600, button: 'none' }); // the person is back: the mouse moves
    await page.waitFor(`!(document.querySelector('#major-alert')?.textContent || '').includes('F7 while away')`, 4000);
    assert.equal((await page.eval('window.__reads')).filter((b) => b.entity_id === rid).length, 1);
  } finally { await page.close(); }
});

// F8: the sticky top bar, the TEST strip and the banner cover the top of the page; a row hidden under them used to count as on screen.
test('F8: a row hidden under the sticky top bar and the banner does not count; out from under it, it does', { timeout: 120000 }, async () => {
  await longDesignList();
  for (let i = 0; i < 6; i++) await ask(`F8 room below ${i}`, { urgency: 1 }); // older rows of the same urgency come after it: room to scroll it up
  quietAll(ids.dlead);
  const rid = await ask('F8 under the header', { urgency: 1 });
  const page = await open('dlead', { width: 1440, height: 700 });
  try {
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('F8 under the header')`, 8000);
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    const row = `document.querySelector('#app [data-entity="request:${rid}"]')`;
    await page.waitFor(`!!${row}`, 8000); await page.settle();
    await page.eval(SPY);
    // put the row right under the top bar (which sticks below the strip and the banner)
    await page.eval(`(() => { const r = ${row}.getBoundingClientRect(), t = document.querySelector('#app .topbar').getBoundingClientRect(); window.scrollBy(0, r.top - t.top); return true; })()`);
    await sleep(100);
    const g = await page.eval(`(() => { const r = ${row}.getBoundingClientRect(), t = document.querySelector('#app .topbar').getBoundingClientRect(); return { r: [r.top, r.bottom], t: [t.top, t.bottom] }; })()`);
    assert.ok(g.r[0] >= g.t[0] - 1 && g.r[1] <= g.t[1] + 1, 'the row is under the top bar: ' + JSON.stringify(g));
    await sleep(1600);
    assert.equal((await page.eval('window.__reads')).filter((b) => b.entity_id === rid).length, 0, 'hidden under the header: not opened');
    assert.ok((await banner(page))?.text.includes('F8 under the header'));
    await page.eval(`(() => { ${row}.scrollIntoView({ block: 'center' }); return true; })()`);
    await page.waitFor(`!(document.querySelector('#major-alert')?.textContent || '').includes('F8 under the header')`, 4000);
  } finally { await page.close(); }
});

// ---------------------------------------------------------------- scoped re-review minors (after the final review)
// 1: Archive inside the Edit dialog acts on the project the dialog was opened for; with another project behind it, it does nothing.
test('re-review 1: Archive in the Edit dialog never archives the project that opened behind the dialog', { timeout: 120000 }, async () => {
  const lead = await as(demo, 'dlead');
  const pA = (await createProject(lead, { name: 'RR1 archive A', department_id: DESIGN })).json.id;
  const pB = (await createProject(lead, { name: 'RR1 archive B', department_id: DESIGN })).json.id;
  const page = await open('ceo');
  try {
    await page.eval(`location.hash = '#/project/${pA}'`);
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'RR1 archive A'`, 8000);
    await page.click('[data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root [data-act=archive-project]')`, 5000);
    await page.eval(`location.hash = '#/project/${pB}'`);
    await page.waitFor(`document.querySelector('#drawer-title')?.textContent === 'RR1 archive B'`, 8000);
    await page.eval(`(() => { document.querySelector('#modal-root [data-act=archive-project]').click(); return true; })()`);
    await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`, 5000);
    await page.eval(`(() => { document.querySelector('#modal-root #confirm-ok').click(); return true; })()`);
    await page.waitFor(toastSays(/Nothing was saved: another project opened behind this window/), 5000);
    const archived = (pid) => withDb(demo.dataDir, (db) => db.prepare('SELECT archived FROM projects WHERE id=?').get(pid).archived);
    assert.ok(!archived(pB), 'the project behind the dialog is not archived');
    assert.ok(!archived(pA), 'nor the one the dialog was for (nothing was saved)');
  } finally { await page.close(); }
});

// 2: a banner that arrives while the page is at the very top does not push what is on screen down either.
test('re-review 2: at the top of the page, a new banner leaves the rows where they were', { timeout: 120000 }, async () => {
  await longDesignList();
  const page = await open('dlead', { width: 1440, height: 700 });
  try {
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && document.querySelectorAll('#app [data-entity^="request:"]').length > 3`, 8000);
    await page.settle(); await sleep(1500);
    assert.equal(await page.eval('scrollY'), 0);
    assert.equal(await page.eval(`!!document.querySelector('#major-alert')`), false, 'no banner yet');
    const top = () => page.eval(`Math.round(document.querySelectorAll('#app [data-entity^="request:"]')[3].getBoundingClientRect().top)`);
    const before = await top();
    const prob = await (await as(demo, 'dmem')).req('POST', '/api/escalations', { title: 'RR2 arriving at the top', department_id: DESIGN, urgency: 4 });
    assert.equal(prob.status, 200, prob.text);
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('RR2 arriving at the top')`, 8000);
    await page.settle(); await sleep(300);
    assert.equal(await top(), before, 'the row did not move down when the banner came');
  } finally { quietAll(ids.dlead); await page.close(); }
});

// 3: an Open held back by a dialog is dropped when that dialog moved the page itself (here: Create project opens the new project).
test('re-review 3: a held Open is dropped when the dialog itself moved to another page', { timeout: 120000 }, async () => {
  quietAll(ids.dlead);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/${DESIGN}/projects'`);
    await page.waitFor(`!!document.querySelector('[data-act=new-project]')`, 8000); await page.settle();
    await page.click('[data-act=new-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-project]') && document.activeElement?.closest?.('#modal-root form') !== null`, 5000);
    await page.type('#modal-root form[data-form=add-project] [name=name]', 'RR3 new project');
    await page.eval(`(() => { const r = document.querySelector('#modal-root [name=job_type][value=clinic]'); if (r) r.checked = true; return true; })()`);
    await ask('RR3 urgent while typing');
    await page.waitFor(`(document.querySelector('#major-alert')?.textContent || '').includes('RR3 urgent while typing')`, 8000);
    await page.click('#major-alert [data-act=major-open]');
    await page.waitFor(toastSays(/opens when you close this window/i), 3000);
    await page.click('#modal-root form[data-form=add-project] [type=submit]');
    await page.waitFor(`location.hash.startsWith('#/project/') && document.querySelector('#drawer-title')?.textContent === 'RR3 new project'`, 8000);
    await sleep(1500);
    assert.ok((await page.eval('location.hash')).startsWith('#/project/'), 'still on the new project: ' + await page.eval('location.hash'));
    assert.equal(await page.eval(`document.querySelector('#drawer-title')?.textContent`), 'RR3 new project');
  } finally { quietAll(ids.dlead); await page.close(); }
});

// 4: the page redrawn by itself after an access change is an automatic refresh too (F7): its rows wait for the person.
test('re-review 4: rows redrawn after an access change count only once the person is back', { timeout: 120000 }, async () => {
  quietAll(ids.dlead);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/${DESIGN}/requests'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests' && !!document.querySelector('#app [data-opens]')`, 8000);
    await page.settle(); await sleep(1500);
    // fixture: a request that reached the database without a notification, then a change of Design's tools (an access change)
    const sid = withDb(demo.dataDir, (db) => db.prepare(`SELECT id FROM departments WHERE key='site'`).get().id);
    const rid = withDb(demo.dataDir, (db) => Number(db.prepare(`INSERT INTO requests (from_department_id,to_department_id,title,details,urgency,created_by,created_at) VALUES (?,?,?,?,5,?,?)`)
      .run(sid, DESIGN, 'RR4 drawn by the access change', '', ids.dmem, new Date().toISOString()).lastInsertRowid));
    const mods = withDb(demo.dataDir, (db) => db.prepare('SELECT modules FROM departments WHERE id=?').get(DESIGN).modules);
    withDb(demo.dataDir, (db) => db.prepare('UPDATE departments SET modules=? WHERE id=?').run(mods.split(',').filter((m) => m !== 'shots').join(','), DESIGN));
    try {
      const row = `document.querySelector('#app [data-entity="request:${rid}"]')`;
      await page.waitFor(`!!${row}`, 8000);
      await sleep(2500);
      assert.equal(withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='request' AND entity_id=?`).get(rid).n), 0, 'nobody touched the page: not seen');
      await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 500, button: 'none' });
      await page.waitFor(`true`, 100);
      const end = Date.now() + 5000; let n = 0;
      while (Date.now() < end && !(n = withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='request' AND entity_id=?`).get(rid).n))) await sleep(200);
      assert.equal(n, 1, 'seen once the person is back');
    } finally { withDb(demo.dataDir, (db) => db.prepare('UPDATE departments SET modules=? WHERE id=?').run(mods, DESIGN)); }
  } finally { await page.close(); }
});
