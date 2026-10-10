// Acceptance round 1, C7 (Task A2): urgent (major) notifications in the browser. A red banner (role=alert) at the top stays until the item
// is opened; several make one banner with a count; the department in the menu carries a red count; a short two-tone sound plays once per new
// urgent notification (never for the ones already there when the page loaded, only after a click, and not with "Sound for urgent alerts"
// off); and the banner stacks under the Task 32 sign-in banner instead of hiding it.
// Run: node --test --test-concurrency=1 tests/browser/major-alerts.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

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

    // Open goes to the newest one's page; the requests there are on screen, so both are opened: the banner and the count go
    assert.equal(unreadMajor(ids.dlead), 2);
    await page.click('#major-alert [data-act=major-open]');
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests'`, 5000);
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
    // a dialog is open, then the sign-in runs out: both banners show, the sign-in one on top
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`);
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
    await page.click('[data-act=modal-close]');
    // a phone: no sideways scroll, the buttons fit
    await page.setViewport(390, 844, true);
    await sleep(300);
    assert.equal(await noHorizontalScroll(page), true);
    assert.equal(await page.eval(`[...document.querySelectorAll('#major-alert button')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0; })`), true);
    assert.ok((await page.eval(rect('.topbar'))).top >= (await page.eval(rect('#major-alert'))).bottom - 1);
  } finally { await page.close(); }
});
