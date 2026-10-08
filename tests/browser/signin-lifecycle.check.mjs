// The sign-in page's decoration (spec §6.2, §6.4, §17.3): signin.js mounts once, stops completely after sign-in and never
// runs twice; the live clock; the "katchow" streak (first at 3.2 s, then every 5 s, resting while typing, while hidden and
// for reduced motion); the pointer drift; no long tasks; and sign-in still works with signin.js missing.
// Timers, listeners, frames and observers are counted from the outside: an init script wraps setTimeout/setInterval,
// requestAnimationFrame, addEventListener and ResizeObserver and keeps only what was created from /js/signin.js.
// Run: node --test --test-concurrency=1 tests/browser/signin-lifecycle.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, signOut } from './ui.mjs';
import { decodePng, encodePng } from './png.mjs';

const OUT = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'signin-21');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Expected network notes: GET /api/me is 401 before anyone signs in, and the 15 s poll gets a 401 once the session is ended.
const EXPECTED_401 = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/(me|login|notifications)\)$/;
const realErrors = (p) => p.consoleErrors.filter((e) => !EXPECTED_401.test(e));
const LOGIN = '.signin-page[data-view="login"] form[data-form=login]';
const STREAK_FIRST_MS = 3200, STREAK_EVERY_MS = 5000;

// Counts what signin.js has running. Timer delays: the clock waits at most 1020 ms; a streak timer waits 3200 or 5000 ms.
const INSTRUMENT = `(() => {
  const T = window.__si = { timeouts: new Map(), intervals: new Map(), rafs: new Set(), listeners: [], observers: new Set(), pageAt: 0, streaks: [] };
  const fromSignin = () => /\\/js\\/signin\\.js/.test(new Error().stack || '');
  const sT = setTimeout, cT = clearTimeout, sI = setInterval, cI = clearInterval, rAF = requestAnimationFrame, cAF = cancelAnimationFrame;
  window.setTimeout = function (fn, ms, ...a) {
    if (!fromSignin()) return sT.call(window, fn, ms, ...a);
    const id = sT.call(window, function () { T.timeouts.delete(id); return fn.apply(this, arguments); }, ms, ...a);
    T.timeouts.set(id, ms); return id; };
  window.setInterval = function (fn, ms, ...a) { const id = sI.call(window, fn, ms, ...a); if (fromSignin()) T.intervals.set(id, ms); return id; };
  window.clearTimeout = function (id) { T.timeouts.delete(id); T.intervals.delete(id); return cT.call(window, id); };
  window.clearInterval = function (id) { T.timeouts.delete(id); T.intervals.delete(id); return cI.call(window, id); };
  window.requestAnimationFrame = function (fn) {
    if (!fromSignin()) return rAF.call(window, fn);
    const id = rAF.call(window, function (t) { T.rafs.delete(id); return fn(t); }); T.rafs.add(id); return id; };
  window.cancelAnimationFrame = function (id) { T.rafs.delete(id); return cAF.call(window, id); };
  const add = EventTarget.prototype.addEventListener, rem = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opt) {
    if (fromSignin()) T.listeners.push({ target: this, type, fn, capture: !!(opt === true || (opt && opt.capture)), signal: opt && typeof opt === 'object' ? opt.signal : null, removed: false });
    return add.call(this, type, fn, opt); };
  EventTarget.prototype.removeEventListener = function (type, fn, opt) {
    const capture = !!(opt === true || (opt && opt.capture));
    for (const l of T.listeners) if (l.target === this && l.type === type && l.fn === fn && l.capture === capture) l.removed = true;
    return rem.call(this, type, fn, opt); };
  if (window.ResizeObserver) { const RO = window.ResizeObserver;
    window.ResizeObserver = class extends RO { constructor(cb) { super(cb); if (fromSignin()) T.observers.add(this); } disconnect() { T.observers.delete(this); return super.disconnect(); } }; }
  // when the sign-in page appears, and every streak (a new animation on a .si-flash-band), polled every 100 ms
  new MutationObserver(() => { if (!T.pageAt && document.querySelector('.signin-page')) T.pageAt = performance.now(); }).observe(document, { childList: true, subtree: true });
  const seen = new WeakSet();
  sI.call(window, () => { for (const a of document.getAnimations()) { const t = a.effect && a.effect.target;
    if (!seen.has(a) && t && t.classList && t.classList.contains('si-flash-band')) { seen.add(a); T.streaks.push({ seen: performance.now(), start: a.startTime }); } } }, 100);
})();`;

const COUNTS = `(() => { const T = window.__si;
  const where = (t) => t === window ? 'window' : t === document ? 'document' : t === document.documentElement ? 'html' : (window.MediaQueryList && t instanceof MediaQueryList) ? 'media' : 'other';
  const listeners = {}; for (const l of T.listeners) if (!l.removed && !(l.signal && l.signal.aborted)) { const k = where(l.target) + ':' + l.type; listeners[k] = (listeners[k] || 0) + 1; }
  const timeouts = [...T.timeouts.values()];
  return { clock: timeouts.filter((ms) => ms <= 1100).length, streak: timeouts.filter((ms) => ms > 1100).length + T.intervals.size, timers: timeouts.length + T.intervals.size,
    rafs: T.rafs.size, observers: T.observers.size, listeners,
    anims: document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('si-flash-band')).length,
    live: window.DFSignin ? window.DFSignin.live : null, mounts: window.DFSignin ? window.DFSignin.mounts : null }; })()`;
// one of each while the sign-in page shows (desktop with a mouse: the drift listens too)
const ONE_EACH = { 'document:input': 1, 'document:visibilitychange': 1, 'window:resize': 1, 'window:pointermove': 1, 'html:pointerleave': 1, 'media:change': 1 };

let edge, demo, admin;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); admin = await as(demo, 'admin'); fs.mkdirSync(OUT, { recursive: true }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openSignin(opts = { width: 1440, height: 900 }, { init = [INSTRUMENT], block = null, live = true } = {}) {
  const p = await edge.newPage(opts);
  for (const source of init) await p.send('Page.addScriptToEvaluateOnNewDocument', { source });
  if (block) await p.block(block);
  await p.goto(demo.base + '/');
  await p.waitFor(`!!document.querySelector('${LOGIN}')`, 10000);
  if (live) await p.waitFor('window.DFSignin && window.DFSignin.live === 1', 5000);
  return p;
}
const counts = (p) => p.eval(COUNTS);
async function assertOneCopy(p, what) {
  const c = await counts(p);
  assert.equal(c.live, 1, `${what}: live`);
  assert.equal(c.clock, 1, `${what}: exactly one clock timer (${JSON.stringify(c)})`);
  assert.equal(c.streak, 1, `${what}: exactly one streak timer (${JSON.stringify(c)})`);
  assert.equal(c.observers, 1, `${what}: one ResizeObserver`);
  assert.ok(c.rafs <= 1, `${what}: at most one drift frame pending (${c.rafs})`);
  assert.deepEqual(c.listeners, ONE_EACH, `${what}: one of each listener`);
  assert.ok(c.anims <= 2, `${what}: at most one streak (two bands) running (${c.anims})`);
}
async function assertNothing(p, what) {
  const c = await counts(p);
  assert.deepEqual({ live: c.live, timers: c.timers, rafs: c.rafs, observers: c.observers, listeners: c.listeners, anims: c.anims },
    { live: 0, timers: 0, rafs: 0, observers: 0, listeners: {}, anims: 0 }, `${what}: everything stopped (${JSON.stringify(c)})`);
}
// distinct streak starts (the M band and the K band start together), in ms after the sign-in page appeared
const streakTimes = (p) => p.eval(`(() => { const T = window.__si, out = [];
  for (const s of T.streaks) { const t = (s.start ?? s.seen) - T.pageAt; if (!out.length || t - out[out.length - 1] > 300) out.push(Math.round(t)); } return out; })()`);
const toSec = (s) => { const m = /^(\d{2}):(\d{2}):(\d{2}) (AM|PM)$/.exec(s); assert.ok(m, `clock text "${s}"`); return ((+m[1] % 12) + (m[4] === 'PM' ? 12 : 0)) * 3600 + +m[2] * 60 + +m[3]; };

test('one copy only: sign in and out three times, an ended session, and one clock tick per second', async () => {
  const p = await openSignin();
  try {
    for (let i = 1; i <= 3; i++) {
      await assertOneCopy(p, `signed out, round ${i}`);
      await signIn(p, demo, 'dlead');
      await p.waitFor('window.DFSignin.live === 0', 3000);
      await assertNothing(p, `signed in, round ${i}`);
      await signOut(p);
      await p.waitFor('window.DFSignin.live === 1', 5000);
    }
    await assertOneCopy(p, 'signed out after three rounds');
    // mount -> unmount -> mount three times straight from the module: still one of everything
    await p.eval(`(async () => { const m = await import('/js/signin.js'), pg = document.querySelector('.signin-page');
      for (let i = 0; i < 3; i++) { m.mount(pg); m.unmount(); m.mount(pg); } return true; })()`);
    await assertOneCopy(p, 'after mount/unmount/mount x3');
    // the coordinator ends the session: the next poll gets a 401 and the sign-in page comes back with one copy running
    await signIn(p, demo, 'dlead');
    await assertNothing(p, 'signed in before the session is ended');
    const uid = await p.eval(`fetch('/api/me').then((r) => r.json()).then((d) => d.user.id)`);
    const list = (await admin.req('GET', '/api/logins')).json.sessions.filter((s) => s.user_id === uid);
    assert.ok(list.length >= 1, 'dlead has a session');
    for (const s of list) assert.equal((await admin.req('DELETE', `/api/sessions/${s.sid}`)).status, 200);
    await p.waitFor(`window.DFSignin.live === 1 && !!document.querySelector('${LOGIN}')`, 17000);
    await assertOneCopy(p, 'after the ended session');
    // the clock is written exactly once in each of three 1.05 s windows (each window opens right after a tick)
    const ticks = await p.eval(`new Promise((done) => { const el = document.querySelector('.si-clock-time'); let n = 0, wake = null;
      new MutationObserver((recs) => { n += recs.length; if (wake) { const w = wake; wake = null; w(); } }).observe(el, { childList: true, characterData: true, subtree: true });
      const next = () => new Promise((r) => { wake = r; });
      (async () => { const out = []; for (let i = 0; i < 3; i++) { await next(); n = 0; await new Promise((r) => setTimeout(r, 1050)); out.push(n); } done(out); })(); })`);
    assert.deepEqual(ticks, [1, 1, 1], 'one clock write per second');
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('clock: exact again the moment a hidden tab comes back, and no ticks while hidden', async () => {
  const p = await openSignin();
  try {
    await p.eval(`import('/js/format.js').then((m) => { window.__clockText = m.clockText; return true; })`);
    const frozen = await p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); document.querySelector('.si-clock-time').textContent`);
    await sleep(3000);
    assert.equal(await p.eval(`document.querySelector('.si-clock-time').textContent`), frozen, 'the clock rests while the tab is hidden');
    assert.equal((await counts(p)).clock, 0, 'no clock timer while hidden');
    const r = await p.eval(`new Promise((done) => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange'));
      requestAnimationFrame(() => done({ shown: document.querySelector('.si-clock-time').textContent, want: window.__clockText(new Date()).time })); })`);
    const d = Math.abs(toSec(r.shown) - toSec(r.want)) % 86399;
    assert.ok(d <= 1, `on the next frame the clock shows ${r.shown}, the time is ${r.want}`);
    assert.notEqual(r.shown, frozen, 'it moved on');
    assert.equal((await counts(p)).clock, 1, 'ticking again');
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('clock: the date rolls over at midnight (12-hour, two digits)', async () => {
  // the device clock reads 23:59:57 on Tuesday 6 October 2026 when the page starts
  const FAKE = `(() => { const R = Date, off = new R(2026, 9, 6, 23, 59, 57, 0).getTime() - R.now();
    class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
    window.Date = D; })();`;
  const p = await openSignin({ width: 1440, height: 900 }, { init: [FAKE, INSTRUMENT] });
  try {
    const read = `(() => { const d = document.querySelector('.si-clock-date'), t = document.querySelector('.si-clock-time'); return { date: d.textContent, dt: d.getAttribute('datetime'), time: t.textContent }; })()`;
    const a = await p.eval(read);
    assert.equal(a.date, 'Tuesday, 6 October 2026'); assert.equal(a.dt, '2026-10-06');
    assert.match(a.time, /^11:59:5\d PM$/);
    await p.waitFor(`document.querySelector('.si-clock-date').textContent !== 'Tuesday, 6 October 2026'`, 6000);
    const b = await p.eval(read);
    assert.equal(b.date, 'Wednesday, 7 October 2026'); assert.equal(b.dt, '2026-10-07');
    assert.match(b.time, /^12:00:0\d AM$/);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('streak: first at 3.2 s, then every 5 s (13.6 s from load)', async () => {
  const p = await openSignin();
  try {
    await p.waitFor(`performance.now() - window.__si.pageAt >= 13600`, 16000);
    const t = await streakTimes(p);
    console.log(`streak starts (ms after the page appeared): ${t.join(', ')}`);
    assert.equal(t.length, 3, `three streaks: ${t.join(', ')}`);
    [STREAK_FIRST_MS, STREAK_FIRST_MS + STREAK_EVERY_MS, STREAK_FIRST_MS + 2 * STREAK_EVERY_MS].forEach((want, i) => assert.ok(Math.abs(t[i] - want) <= 300, `streak ${i + 1} at ${t[i]} ms, want ${want} ± 300`));
    // the band and its timing are exactly the locked ones
    const k = await p.eval(`(async () => { const b = document.querySelector('.si-flash-band'); await new Promise((r) => { const w = () => (b.getAnimations().length ? r() : setTimeout(w, 20)); w(); });
      const a = b.getAnimations()[0], e = a.effect, kf = e.getKeyframes(), tm = e.getTiming();
      return { kf: kf.map((f) => f.transform), duration: tm.duration, easing: tm.easing, bands: document.querySelectorAll('.si-flash-band').length,
        lit: document.querySelector('.si-wall').classList.contains('si-katchow') }; })()`);
    assert.deepEqual(k.kf, ['translateX(-200px)', 'translateX(190px)']);
    assert.equal(k.duration, 1900); assert.equal(k.easing, 'cubic-bezier(0.45, 0.05, 0.25, 1)');
    assert.equal(k.bands, 2); assert.equal(k.lit, true, 'the streak shows while it runs');
    await p.waitFor(`!document.querySelector('.si-wall').classList.contains('si-katchow') && document.getAnimations().every((a) => !a.effect.target.classList.contains('si-flash-band'))`, 2500);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('streak rests while someone types (and for 3 s after), then comes back', async () => {
  const p = await openSignin();
  try {
    let quiet = 0;
    for (let i = 0; i < 10; i++) { await p.type(`${LOGIN} [name=email]`, `typing.${i}@dentflow.local`); quiet = await p.eval('performance.now() - window.__si.pageAt'); await sleep(1000); }
    assert.deepEqual(await streakTimes(p), [], 'no streak while typing every second for 10 s');
    await p.waitFor(`window.__si.streaks.length > 0`, 9000); // 3 s rest, then the next 5 s beat
    const t = await streakTimes(p);
    assert.ok(t[0] >= quiet + 3000, `the first streak (${t[0]} ms) waits 3 s after the last key (${Math.round(quiet)} ms)`);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('streak rests while the tab is hidden, then comes back', async () => {
  const p = await openSignin();
  try {
    await p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); true`);
    const c = await counts(p);
    assert.equal(c.timers, 0, `nothing ticks while hidden (${JSON.stringify(c)})`);
    await sleep(10000);
    assert.deepEqual(await streakTimes(p), [], 'no streak while hidden');
    const back = await p.eval(`delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); performance.now() - window.__si.pageAt`);
    await assertOneCopy(p, 'visible again');
    await p.waitFor(`window.__si.streaks.length > 0`, 6000);
    const t = await streakTimes(p);
    assert.ok(Math.abs(t[0] - back - STREAK_FIRST_MS) <= 300 || Math.abs(t[0] - back - STREAK_EVERY_MS) <= 300, `the streak resumes on the beat (${t[0]} ms, shown at ${Math.round(back)} ms)`);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('reduced motion: no animation at all, everything in place at once, only the clock moves', async () => {
  const p = await openSignin({ width: 1440, height: 900, reducedMotion: true });
  try {
    const s = await p.eval(`({ op: [0, 1, 2, 3, 4, 5].map((i) => getComputedStyle(document.querySelector('.signin-page .r' + i)).opacity),
      wc: [...document.querySelectorAll('.si-wall-layer')].map((l) => getComputedStyle(l).willChange) })`);
    assert.deepEqual(s.op, ['1', '1', '1', '1', '1', '1'], 'every reveal item is at full opacity at once');
    assert.deepEqual(s.wc, ['auto', 'auto'], 'no graphics layers kept for motion');
    await p.eval('document.fonts.ready.then(() => true)'); await sleep(500);
    await p.eval(`window.__mut = []; new MutationObserver((recs) => { for (const r of recs) { const el = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!el.closest('.si-clock-time, .si-clock-date')) window.__mut.push(el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className || el.tagName)); } })
      .observe(document.querySelector('.signin-page'), { subtree: true, childList: true, characterData: true, attributes: true }); true`);
    const clock0 = await p.eval(`document.querySelector('.si-clock-time').textContent`);
    let most = 0;
    for (let i = 0; i < 40; i++) { most = Math.max(most, await p.eval('document.getAnimations().length')); await sleep(250); }
    assert.equal(most, 0, 'document.getAnimations() stays empty for 10 s');
    assert.deepEqual(await p.eval('window.__mut'), [], 'nothing but the clock changed');
    assert.notEqual(await p.eval(`document.querySelector('.si-clock-time').textContent`), clock0, 'the clock moved');
    assert.deepEqual(await streakTimes(p), []);
    const c = await counts(p);
    assert.equal(c.listeners['window:pointermove'], undefined, 'no pointer drift'); assert.equal(c.streak, 0, 'no streak timer'); assert.equal(c.clock, 1);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('missing signin.js: sign-in still works and nothing is thrown', async () => {
  // the browser's own record of the blocked request (the page catches the failed import, so it may log nothing)
  const urls = new Map(), failed = [];
  const watch = (p) => p.waiters.add((m, e) => { if (m === 'Network.requestWillBeSent') urls.set(e.requestId, e.request.url); else if (m === 'Network.loadingFailed') failed.push({ url: urls.get(e.requestId), reason: e.blockedReason || e.errorText }); });
  const p = await edge.newPage({ width: 1440, height: 900 });
  try {
    watch(p); await p.block(['*/js/signin.js']);
    await p.goto(demo.base + '/');
    await p.waitFor(`!!document.querySelector('${LOGIN}')`, 10000);
    await signIn(p, demo, 'dlead');
    assert.equal(await p.eval('!!document.querySelector(".shell")'), true);
    assert.equal(await p.eval('typeof window.DFSignin'), 'undefined', 'the decoration never loaded');
    assert.ok(failed.some((f) => /\/js\/signin\.js$/.test(f.url || '') && /inspector|BLOCKED/i.test(f.reason)), `signin.js was blocked: ${JSON.stringify(failed)}`);
    assert.equal(await p.eval(`import('/js/signin.js').then(() => 'loaded', () => 'missing')`), 'missing');
    assert.deepEqual(p.consoleErrors.filter((e) => /^Uncaught/.test(e)), [], 'no uncaught error');
    // the only lines allowed: the expected 401s and the blocked request itself
    assert.deepEqual(realErrors(p).filter((e) => !/ERR_BLOCKED_BY_CLIENT.*\/js\/signin\.js\)?$/.test(e)), []);
  } finally { await p.close(); }
});

for (const [w, h, mobile] of [[1920, 1080, false], [1366, 768, false], [390, 844, true]]) {
  test(`smoothness ${w}x${h}: no long task over two streak cycles`, async () => {
    const p = await openSignin({ width: w, height: h, mobile });
    try {
      await p.waitFor(`performance.now() - window.__si.pageAt >= 2500`, 6000);
      // from just before the first streak (3.2 s) to just after the second ends (8.2 + 1.9 s)
      const r = await p.eval(`new Promise((done) => { const long = [], gaps = []; let last = 0, run = true;
        const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(Math.round(e.duration)); }); po.observe({ type: 'longtask' });
        const f = (t) => { if (last) gaps.push(t - last); last = t; if (run) requestAnimationFrame(f); }; requestAnimationFrame(f);
        const end = window.__si.pageAt + 10600 - performance.now();
        setTimeout(() => { run = false; po.disconnect(); const s = [...gaps].sort((a, b) => a - b);
          done({ long, frames: gaps.length, p50: s[Math.floor(s.length * .5)], p95: s[Math.floor(s.length * .95)], max: s[s.length - 1], gaps: gaps.map((g) => +g.toFixed(1)) }); }, end); })`);
      const t = await streakTimes(p);
      fs.writeFileSync(path.join(OUT, `raf-${w}x${h}.json`), JSON.stringify({ viewport: `${w}x${h}`, streaks: t, ...r }, null, 1));
      console.log(`smoothness ${w}x${h}: ${r.frames} frames, rAF interval p50 ${r.p50?.toFixed(1)} ms, p95 ${r.p95?.toFixed(1)} ms, max ${r.max?.toFixed(1)} ms; long tasks: [${r.long.join(', ')}]`);
      assert.ok(t.length >= 2, `two streaks ran in the window (${t.join(', ')})`);
      assert.ok(r.frames > 100, `frames were drawn (${r.frames})`);
      assert.deepEqual(r.long.filter((d) => d >= 50), [], 'no long task of 50 ms or more');
      assert.deepEqual(realErrors(p), []);
    } finally { await p.close(); }
  });
}

test('pointer drift: a few pixels with a mouse, none on a touch phone', async () => {
  const shift = `[...document.querySelectorAll('.si-wall-layer')].map((l) => { const m = new DOMMatrixReadOnly(getComputedStyle(l).transform === 'none' ? undefined : getComputedStyle(l).transform); return Math.max(Math.abs(m.m41), Math.abs(m.m42)); })`;
  const d = await openSignin();
  try {
    assert.deepEqual(await d.eval(shift), [0, 0]);
    await d.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 3, y: 3 });
    await d.waitFor(`window.__si.rafs.size === 0 && ${shift}[1] > 1`, 6000);
    const s = await d.eval(shift);
    assert.ok(s[0] > 1 && s[1] > s[0] && s[1] <= 12, `the M and the K drift, the K more, at most 12 px (${s})`);
    assert.equal(await d.eval(`document.querySelector('#si-flash-glow').outerHTML.match(/<filter[^>]*>/)[0]`), '<filter id="si-flash-glow" x="-5%" y="-5%" width="110%" height="110%">');
    assert.deepEqual(realErrors(d), []);
  } finally { await d.close(); }
  const m = await openSignin({ width: 390, height: 844, mobile: true });
  try {
    const before = await m.eval(`[...document.querySelectorAll('.si-wall-layer')].map((l) => getComputedStyle(l).transform)`);
    await m.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
    await m.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 380, y: 830 });
    await sleep(1500);
    assert.deepEqual(await m.eval(`[...document.querySelectorAll('.si-wall-layer')].map((l) => getComputedStyle(l).transform)`), before, 'the monogram stays put');
    assert.equal((await counts(m)).listeners['window:pointermove'], undefined, 'no drift listener on a phone');
    assert.deepEqual(realErrors(m), []);
  } finally { await m.close(); }
});

test('same page polish: a marked field clears as you type, the cursor returns to the password, the password page form', async () => {
  const p = await openSignin();
  try {
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Enter your email and password.'`, 3000);
    await p.type(`${LOGIN} [name=email]`, 'wrong.polish@dentflow.local');
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('${LOGIN} input')].map((i) => i.getAttribute('aria-invalid'))`), ['false', 'true'], 'typing clears the mark on that field only');
    await p.type(`${LOGIN} [name=password]`, 'not-the-password');
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Email or password is incorrect.'`, 5000);
    assert.equal(await p.eval('document.activeElement.name'), 'password', 'after a refused click the cursor is back in the password');
    // the first sign-in's choose-a-password page
    const email = `polish.${Date.now().toString(36)}@dentflow.local`, me = (await admin.req('GET', '/api/me')).json;
    assert.equal((await admin.req('POST', '/api/users', { name: 'نادية Test', email, role: 'member', department_id: me.all_departments[0].id, password: 'TempFirst!2026z' })).status, 200);
    await p.type(`${LOGIN} [name=email]`, email); await p.type(`${LOGIN} [name=password]`, 'TempFirst!2026z');
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`!!document.querySelector('.signin-page[data-view="password"]') && window.DFSignin.live === 1`, 8000);
    const s = await p.eval(`(() => { const f = document.querySelector('form[data-form=set-password]'), u = f.querySelector('input[autocomplete=username]');
      return { novalidate: f.noValidate, user: u && u.hidden && u.value, bdi: document.querySelector('.signin-page .si-helper bdi')?.textContent, focus: document.activeElement.name }; })()`);
    assert.deepEqual(s, { novalidate: true, user: email, bdi: 'نادية', focus: 'next' });
    await assertOneCopy(p, 'the password page');
    await p.click('form[data-form=set-password] [type=submit]');
    await p.waitFor(`document.querySelector('form[data-form=set-password] .form-error').textContent === 'New password must be at least 8 characters.'`, 5000);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('form[data-form=set-password] input[required]')].map((i) => i.getAttribute('aria-invalid'))`), ['true', 'true']);
    assert.equal(await p.eval('document.activeElement.name'), 'next');
    assert.deepEqual(realErrors(p).filter((e) => !/status of 400 .*\/api\/me\/password\)$/.test(e)), []);
  } finally { await p.close(); }
});

test('static: the tight glow region, and no idle band or CSS katchow keyframes left', () => {
  const shell = fs.readFileSync(path.join(REPO_ROOT, 'public', 'js', 'shell.js'), 'utf8');
  const css = fs.readFileSync(path.join(REPO_ROOT, 'public', 'css', 'signin.css'), 'utf8');
  assert.match(shell, /<filter id="si-flash-glow" x="-5%" y="-5%" width="110%" height="110%">/);
  for (const [name, src] of [['signin.css', css], ['shell.js', shell]]) for (const dead of ['k-idle', 'wk-band-idle', '@keyframes katchow']) assert.ok(!src.includes(dead), `${name} has no ${dead}`);
  const js = fs.readFileSync(path.join(REPO_ROOT, 'public', 'js', 'signin.js'), 'utf8');
  assert.doesNotMatch(js, /addEventListener\(\s*['"]submit/, 'signin.js has no submit handler');
  assert.doesNotMatch(js, /aria-pressed|\.si-toggle|addEventListener\(\s*['"]click/, 'signin.js adds no second Show/Hide');
});

// The streak frozen at fixed points (Web Animations paused and seeked), saved for the record. The lit band must move
// across the monogram, and the page must be back to rest when it ends.
test('frames: the streak frozen at fixed points', async () => {
  for (const [w, h, mobile] of [[1440, 900, false], [390, 844, true]]) {
    const p = await openSignin({ width: w, height: h, mobile });
    try {
      await p.waitFor(`window.__si.streaks.length > 0`, 6000);
      const box = await p.eval(`(() => { const a = document.getAnimations().filter((x) => x.effect.target.classList.contains('si-flash-band')); a.forEach((x) => x.pause());
        const r = document.querySelector('.si-wall').getBoundingClientRect(); return [Math.max(0, Math.floor(r.left)), Math.max(0, Math.floor(r.top)), Math.ceil(r.width), Math.ceil(r.height)]; })()`);
      const crop = (buf) => { const im = decodePng(buf), [x0, y0] = box, cw = Math.min(box[2], im.width - x0), ch = Math.min(box[3], im.height - y0), data = new Uint8Array(cw * ch * 4);
        for (let y = 0; y < ch; y++) data.set(im.data.subarray(((y0 + y) * im.width + x0) * 4, ((y0 + y) * im.width + x0 + cw) * 4), y * cw * 4); return { width: cw, height: ch, data }; };
      const frames = {};
      for (const t of [0, 300, 500, 650, 800, 950, 1100, 1300, 1850]) {
        await p.eval(`(async () => { for (const a of document.getAnimations().filter((x) => x.effect.target.classList.contains('si-flash-band'))) a.currentTime = ${t};
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; })()`);
        const buf = await p.screenshot(path.join(OUT, `streak-${w}x${h}-${String(t).padStart(4, '0')}ms.png`));
        frames[t] = crop(buf);
      }
      await p.eval(`(async () => { for (const a of document.getAnimations().filter((x) => x.effect.target.classList.contains('si-flash-band'))) a.finish();
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; })()`);
      assert.equal(await p.eval(`document.querySelector('.si-wall').classList.contains('si-katchow')`), false, 'the streak is put away when it ends');
      const rest = crop(await p.screenshot(path.join(OUT, `streak-${w}x${h}-rest.png`)));
      const changed = (a, b) => { let n = 0; for (let i = 0; i < a.data.length; i += 4) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) n++; return n / (a.data.length / 4); };
      const lit = Object.fromEntries(Object.entries(frames).map(([t, f]) => [t, +(changed(f, rest) * 100).toFixed(2)]));
      console.log(`streak ${w}x${h}: share of monogram pixels lit vs rest, by ms: ${JSON.stringify(lit)}`);
      // the locked keyframes and ease: the band enters the M after about 0.4 s, crosses the M and the K in the middle of the
      // run, and has left the K well before the end
      assert.ok(lit[0] < 0.5, `at 0 ms the band has not reached the M (${lit[0]}%)`);
      for (const t of [650, 800, 950]) assert.ok(lit[t] > 0.5, `at ${t} ms the streak lights the monogram (${lit[t]}%)`);
      assert.ok(lit[1850] < 0.5, `at 1850 ms the streak has left the monogram (${lit[1850]}%)`);
      assert.ok(changed(frames[650], frames[950]) > 0.005, 'the lit band moves between 650 and 950 ms');
      // a strip of three frames with the rest frame, for the report
      const strip = [frames[650], frames[800], frames[950], rest], sw = strip.reduce((s, f) => s + f.width, 0), shh = strip[0].height, data = new Uint8Array(sw * shh * 4);
      let ox = 0; for (const f of strip) { for (let y = 0; y < shh; y++) data.set(f.data.subarray(y * f.width * 4, (y + 1) * f.width * 4), (y * sw + ox) * 4); ox += f.width; }
      fs.writeFileSync(path.join(OUT, `streak-${w}x${h}-strip.png`), encodePng({ width: sw, height: shh, data }));
      assert.deepEqual(realErrors(p), []);
    } finally { await p.close(); }
  }
});
