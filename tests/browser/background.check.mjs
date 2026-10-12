// Acceptance round 1, C6 (Task A9): the background the owner picked, option B "Warm light". A broad umber glow low on the left and the soft
// light of a six-pane window across the top right, behind the signed-in app only (never on the sign-in page, in Finance's own full page, or
// inside a dialog or drawer). It drifts and breathes with transform and opacity only, pauses while the tab is hidden, is a still picture with
// prefers-reduced-motion or with "Background animation" off in My account (stored on the account), and shows only the window light on phones.
// Screenshots: tests/browser/out/background/ (git-ignored).
// Run: node --test --test-concurrency=1 tests/browser/background.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, signOut, noHorizontalScroll } from './ui.mjs';
import { decodePng } from './png.mjs';

const OUT = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'background');
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const MUTED = [0xA3, 0x9A, 0x8C];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realErrors = (p) => p.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));

// every animation running on the background layer, as plain data
const BG_ANIMS = `document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.app-bg')).map((a) => ({
  name: a.animationName, state: a.playState, t: Number(a.currentTime), dur: a.effect.getTiming().duration, el: String(a.effect.target.className),
  props: [...new Set(a.effect.getKeyframes().flatMap((k) => Object.keys(k).filter((p) => !['offset', 'easing', 'composite', 'computedOffset'].includes(p))))] }))`;
const running = (p) => p.eval(`${BG_ANIMS}.filter((a) => a.state === 'running').length`);
// what the two lights look like right now (their moving parts' transform and opacity)
const LOOK = `['.app-bg .bg-field', '.app-bg .bg-panes'].map((s) => { const e = document.querySelector(s); if (!e) return null; const cs = getComputedStyle(e); return [cs.display, cs.transform, cs.opacity]; })`;
const LAYER = `(() => { const l = document.querySelectorAll('.app-bg'); const e = l[0]; if (!e) return { count: 0 }; const cs = getComputedStyle(e);
  return { count: l.length, connected: e.isConnected, parent: e.parentElement === document.body, aria: e.getAttribute('aria-hidden'), pe: cs.pointerEvents, pos: cs.position, z: cs.zIndex, display: cs.display,
    inside: !!e.closest('#app, #modal-root, #drawer-root'), style: e.hasAttribute('style') || !!e.querySelector('[style]'),
    field: getComputedStyle(e.querySelector('.bg-field')).display, window: getComputedStyle(e.querySelector('.bg-window')).display, panes: e.querySelectorAll('.bg-panes > i').length }; })()`;
// Every piece of text in the page that is not on a solid surface (a panel, card, button, input …) sits over the light. Its contrast is taken
// against the brightest the light can ever make the page: both fields at full strength on the same pixel (umber 13 % over the page, then the
// warm window 12 % over that: #3A2E21 on the standard page), with any see-through tints of its own boxes laid on top. AA: 4.5:1, or 3:1 for
// large text (24 px, or 18.66 px bold). Disabled controls and hidden parts are left out, as WCAG does.
const TEXT_OVER_LIGHT = `(() => {
  const rgba = (c) => { const m = /rgba?\\(([^)]+)\\)/.exec(c); if (!m) return [0, 0, 0, 0]; const p = m[1].split(',').map((x) => parseFloat(x)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (t, b) => [0, 1, 2].map((i) => t[i] * t[3] + b[i] * (1 - t[3])).concat(1);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const page = rgba(getComputedStyle(document.body).backgroundColor);
  const peak = over([214, 172, 112, 0.12], over([150, 98, 48, 0.13], page));
  const out = []; let n = 0;
  for (const el of document.querySelectorAll('#app *')) {
    if (![...el.childNodes].some((t) => t.nodeType === 3 && t.data.trim())) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('[aria-hidden="true"], :disabled, [hidden]')) continue;
    const cs = getComputedStyle(el); if (cs.visibility !== 'visible' || +cs.opacity === 0) continue;
    const chain = []; let solid = false;
    for (let a = el; a && a !== document.body; a = a.parentElement) { const bg = rgba(getComputedStyle(a).backgroundColor); if (bg[3] >= 1) { solid = true; break; } if (bg[3] > 0) chain.unshift(bg); }
    if (solid) continue;
    let base = peak; for (const bg of chain) base = over(bg, base);
    const fg = over(rgba(cs.color), base), size = parseFloat(cs.fontSize), large = size >= 24 || (size >= 18.66 && +cs.fontWeight >= 600);
    const c = ratio(fg, base); n++;
    if (c < (large ? 3 : 4.5)) out.push(el.tagName.toLowerCase() + '.' + String(el.className) + ' "' + el.textContent.trim().slice(0, 30) + '" ' + cs.color + ' ' + c.toFixed(2));
  }
  return { checked: n, low: out, peak: peak.slice(0, 3).map(Math.round) }; })()`;
const hide = `Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); true`;
const show = `delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); true`;

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); fs.mkdirSync(OUT, { recursive: true }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function open(who, opts = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...opts }); await page.block(FONTS);
  await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && !!document.querySelector('.app-bg')`, 10000);
  await page.settle();
  return page;
}
const metrics = async (p) => Object.fromEntries((await p.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
// The number of "Paint" events in a DevTools performance trace taken while `during` runs.
async function tracePaints(p, during) {
  let n = 0, done;
  const finished = new Promise((r) => { done = r; });
  const w = (m, e) => { if (m === 'Tracing.dataCollected') n += e.value.filter((x) => x.name === 'Paint').length; else if (m === 'Tracing.tracingComplete') done(); };
  p.waiters.add(w);
  try {
    await p.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
    await during();
    await p.send('Tracing.end');
    await Promise.race([finished, sleep(10000)]);
  } finally { p.waiters.delete(w); }
  return n;
}

test('behind the signed-in app only (Finance included): not on the sign-in page, not in dialogs; aria-hidden, no clicks, panels solid', { timeout: 120000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 }); await page.block(FONTS);
  try {
    await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
    await sleep(500);
    assert.deepEqual(await page.eval(LAYER), { count: 0 }, 'no background on the sign-in page');
    assert.equal(await page.eval(`${BG_ANIMS}.length`), 0);
    await signIn(page, demo, 'admin');
    await page.waitFor(`!!document.querySelector('#app .shell .stats .stat, #app .shell .grid')`, 10000);
    await page.waitFor(`!!document.querySelector('.app-bg')`, 3000);
    const l = await page.eval(LAYER);
    assert.deepEqual(l, { count: 1, connected: true, parent: true, aria: 'true', pe: 'none', pos: 'fixed', z: '-1', display: 'block', inside: false, style: false, field: 'block', window: 'block', panes: 6 });
    // only transform and opacity move: two drifts (96 s, 120 s) and two breaths (27 s, 19 s)
    const anims = await page.eval(BG_ANIMS);
    assert.deepEqual(anims.map((a) => a.dur).sort((a, b) => a - b), [19000, 27000, 96000, 120000], JSON.stringify(anims));
    for (const a of anims) { assert.equal(a.state, 'running', a.name); for (const pr of a.props) assert.match(pr, /^(transform|opacity)$/, `${a.name} animates ${pr}`); }
    assert.equal(await page.eval(`document.documentElement.classList.contains('bg-anim') && !document.documentElement.classList.contains('bg-paused')`), true);
    // behind everything: no point on screen hits it, and the menu, top bar and panels are solid
    assert.equal(await page.eval(`(() => { for (let x = 5; x < innerWidth; x += 60) for (let y = 5; y < innerHeight; y += 60) { const e = document.elementFromPoint(x, y); if (!e || e.closest('.app-bg')) return false; } return true; })()`), true, 'never hit by the pointer');
    const solid = await page.eval(`[...document.querySelectorAll('.rail, .topbar, .shell .panel, .shell .card')].map((e) => [String(e.className), getComputedStyle(e).backgroundColor])`);
    assert.ok(solid.length >= 6, `found ${solid.length} panels`);
    for (const [cls, c] of solid) assert.match(c, /^rgb\(\d+, \d+, \d+\)$/, `${cls} is solid (${c})`);
    assert.equal(await page.eval(`['.shell', '.main', '.content'].every((s) => getComputedStyle(document.querySelector(s)).backgroundColor === 'rgba(0, 0, 0, 0)')`), true, 'the gaps let it show');
    await page.screenshot(path.join(OUT, 'overview-1440x900.png'));
    // the background adds no layout and no style work: 3 s with it moving against 3 s with it paused
    await page.send('Performance.enable');
    // The light is moved by the compositor: the page's own thread stays idle (a light moved by page code would cost a style pass, a layout or a
    // repaint on every one of the ~180 frames in 3 s). Paints are counted from a DevTools performance trace (the "Paint" events).
    const win = async (during = async () => sleep(3000)) => { const a = await metrics(page); const paints = await tracePaints(page, during); const b = await metrics(page);
      return { layout: b.LayoutCount - a.LayoutCount, style: b.RecalcStyleCount - a.RecalcStyleCount, paints }; };
    const moving = await win();
    await page.eval(hide); await sleep(200); const paused = await win(); await page.eval(show);
    // the counter itself works: a real change on the page is a repaint
    const control = await win(async () => { await page.eval(`document.querySelector('.topbar h1').classList.add('muted'); true`); await sleep(500); });
    await page.eval(`document.querySelector('.topbar h1').classList.remove('muted'); true`);
    assert.ok(control.paints > 0, `a changed title colour is counted as a repaint (${JSON.stringify(control)})`);
    console.log(`3 s moving: ${JSON.stringify(moving)}; 3 s paused: ${JSON.stringify(paused)}`);
    assert.ok(moving.layout <= paused.layout, `no layout from the background (moving ${moving.layout}, paused ${paused.layout})`);
    assert.ok(moving.paints <= paused.paints, `no repaint from the background (moving ${moving.paints}, paused ${paused.paints})`);
    assert.ok(moving.style <= paused.style + 15, `no style pass per frame (moving ${moving.style}, paused ${paused.style}, in about 180 frames)`);
    // dialogs and drawers: still one layer, behind them, never inside
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`);
    assert.equal(await page.eval(`document.querySelectorAll('.app-bg').length === 1 && !document.querySelector('#modal-root .app-bg, #drawer-root .app-bg')`), true);
    await page.click('[data-act=modal-close]');
    await page.eval(`location.hash = '#/project/1'`);
    await page.waitFor(`!!document.querySelector('.drawer .drawer-body')`, 8000);
    assert.equal(await page.eval(`document.querySelectorAll('.app-bg').length === 1 && !document.querySelector('#drawer-root .app-bg')`), true);
    const before = await page.eval(`${BG_ANIMS}.map((a) => a.t)`);
    // a page change keeps the same layer: the light carries on where it was instead of jumping back to its start
    await page.eval(`location.hash = '#/papers'`);
    await page.waitFor(`location.hash === '#/papers' && !document.querySelector('.drawer')`, 8000);
    const after = await page.eval(`${BG_ANIMS}.map((a) => a.t)`);
    assert.ok(after.length === 4 && after.every((t, i) => t >= before[i]), `carried on: ${before} -> ${after}`);
    // Finance (its own full page, the same look) has the light too (fix round 1, I1), and it carries on into and out of Finance
    const intoFin = await page.eval(`${BG_ANIMS}.map((a) => a.t)`);
    await page.eval(`location.hash = '#/finance'`);
    await page.waitFor(`!!document.querySelector('#app .fin')`, 10000);
    assert.equal((await page.eval(LAYER)).count, 1, 'on the Finance page too');
    const inFin = await page.eval(`${BG_ANIMS}.map((a) => a.t)`);
    assert.ok(inFin.length === 4 && inFin.every((t, i) => t >= intoFin[i]), `carried on into Finance: ${intoFin} -> ${inFin}`);
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`!!document.querySelector('#app .shell') && !!document.querySelector('.app-bg')`, 10000);
    const outFin = await page.eval(`${BG_ANIMS}.map((a) => a.t)`);
    assert.ok(outFin.length === 4 && outFin.every((t, i) => t >= inFin[i]), `and out of it: ${inFin} -> ${outFin}`);
    // every piece of text over the light passes AA even where the light is at its brightest
    await page.settle();
    const ov = await page.eval(TEXT_OVER_LIGHT);
    assert.ok(ov.checked >= 10, `checked ${ov.checked} texts`); assert.deepEqual(ov.low, [], 'Overview text over the light');
    // signed out: gone again
    await signOut(page);
    await sleep(300);
    assert.deepEqual(await page.eval(LAYER), { count: 0 }, 'gone after sign-out');
    assert.equal(await page.eval(`${BG_ANIMS}.length`), 0);
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// fix round 1, I1 (controller ruling): Finance gets the light as well, in both languages; its figures and the accounting tables that sit
// straight on the page keep AA over the brightest light; the side menu and the panels stay solid.
test('Finance has the light too, in English and Arabic, and its figures stay AA', { timeout: 120000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 }); await page.block(FONTS);
  try {
    await page.goto(demo.base + '/'); await signIn(page, demo, 'acc');
    await page.waitFor(`!!document.querySelector('#app .shell, #app .fin')`, 10000);
    for (const lang of ['en', 'ar']) {
      for (const sub of ['overview', 'projects', 'journal', 'pnl']) {
        await page.eval(`location.hash = '#/finance/${sub}'`);
        await page.waitFor(`!!document.querySelector('#app .fin [data-act=fin-lang][data-v=${lang}]')`, 10000);
        if (await page.eval(`document.querySelector('#app .fin').getAttribute('lang') !== '${lang}'`)) await page.click(`[data-act=fin-lang][data-v=${lang}]`);
        await page.waitFor(`document.querySelector('#app .fin')?.getAttribute('lang') === '${lang}' && !document.querySelector('#app .fsk')`, 10000);
        await page.settle(); await sleep(300);
        const l = await page.eval(LAYER);
        assert.equal(l.count, 1, `${sub} ${lang}: the light is there`); assert.equal(l.field, 'block'); assert.equal(l.window, 'block');
        assert.equal(await running(page), 4, `${sub} ${lang}: moving`);
        const solid = await page.eval(`[...document.querySelectorAll('.fin-side, .fin .fp')].map((e) => getComputedStyle(e).backgroundColor)`);
        for (const c of solid) assert.match(c, /^rgb\(\d+, \d+, \d+\)$/, `${sub} ${lang}: the side menu and panels are solid (${solid})`);
        assert.equal(await page.eval(`['.fin', '.fin-main'].every((s) => getComputedStyle(document.querySelector(s)).backgroundColor === 'rgba(0, 0, 0, 0)')`), true, 'the gaps let it show');
        const t = await page.eval(TEXT_OVER_LIGHT);
        assert.ok(t.checked >= 1, `${sub} ${lang}: checked ${t.checked} texts (the title at least)`);
        assert.deepEqual(t.low, [], `${sub} ${lang}: text over the light (peak rgb(${t.peak}))`);
        assert.equal(await noHorizontalScroll(page), true, `${sub} ${lang}`);
        if (sub === 'overview' || sub === 'journal') await page.screenshot(path.join(OUT, `finance-${sub}-${lang}-1440x900.png`));
      }
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('paused while the tab is hidden, moving again when it comes back', { timeout: 60000 }, async () => {
  const page = await open('dlead');
  try {
    assert.equal(await running(page), 4);
    await page.eval(hide);
    assert.equal(await page.eval(`document.documentElement.classList.contains('bg-paused')`), true);
    await sleep(200); // the pause lands on the next frame
    const a = await page.eval(BG_ANIMS);
    assert.ok(a.length === 4 && a.every((x) => x.state === 'paused'), JSON.stringify(a));
    await sleep(1000);
    assert.deepEqual((await page.eval(BG_ANIMS)).map((x) => x.t), a.map((x) => x.t), 'frozen where it was');
    await page.eval(show);
    assert.equal(await page.eval(`document.documentElement.classList.contains('bg-paused')`), false);
    assert.equal(await running(page), 4);
    await sleep(500);
    const b = await page.eval(BG_ANIMS);
    assert.ok(b.every((x, i) => x.t > a[i].t), 'moving again');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('reduced motion: a still picture (not nothing), and muted text over its brightest pixel passes AA', { timeout: 60000 }, async () => {
  const page = await open('dlead', { reducedMotion: true });
  try {
    const l = await page.eval(LAYER);
    assert.equal(l.count, 1); assert.equal(l.field, 'block'); assert.equal(l.window, 'block');
    assert.equal(await page.eval(`${BG_ANIMS}.length`), 0, 'nothing animates');
    assert.equal(await page.eval(`document.documentElement.classList.contains('bg-anim')`), false);
    const look = await page.eval(LOOK);
    assert.ok(look.every((x) => x && x[0] !== 'none' && Number(x[2]) > 0), `both lights show: ${JSON.stringify(look)}`);
    await sleep(1500);
    assert.deepEqual(await page.eval(LOOK), look, 'still');
    await page.screenshot(path.join(OUT, 'reduced-motion-1440x900.png'));
    // the brightest pixel of the background alone (the app hidden for the photo; the still picture is the lights at full strength)
    await page.eval(`document.getElementById('app').style.visibility = 'hidden'; true`);
    await sleep(200);
    const shot = await page.screenshot(path.join(OUT, 'background-only-1440x900.png'));
    await page.eval(`document.getElementById('app').style.visibility = ''; true`);
    const img = decodePng(shot);
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    let best = { L: -1 };
    for (let i = 0; i < img.data.length; i += 4) { const L = lum(img.data[i], img.data[i + 1], img.data[i + 2]); if (L > best.L) best = { L, px: [img.data[i], img.data[i + 1], img.data[i + 2]], at: [(i / 4) % img.width, Math.floor(i / 4 / img.width)] }; }
    const ratio = (lum(...MUTED) + 0.05) / (best.L + 0.05);
    console.log(`brightest background pixel rgb(${best.px}) at ${best.at}: muted text ${ratio.toFixed(2)}:1`);
    assert.ok(best.px[0] > 20, `the light is there (brightest rgb(${best.px}), the page is rgb(20, 19, 18))`);
    assert.ok(ratio >= 4.5, `muted text over the brightest background pixel: ${ratio.toFixed(2)}:1`);
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('My account: "Background animation" off gives a still picture that stays after a reload; on moves again', { timeout: 90000 }, async () => {
  const uid = (await (await as(demo, 'dmem')).req('GET', '/api/me')).json.user.id;
  const stored = () => withDb(demo.dataDir, (db) => db.prepare('SELECT bg_motion FROM users WHERE id=?').get(uid).bg_motion);
  const page = await open('dmem');
  try {
    assert.equal(stored(), null); assert.equal(await running(page), 4);
    await page.click('[data-act=my-account]');
    const box = '#modal-root form[data-form="my-prefs"] [name=bg_motion]';
    await page.waitFor(`!!document.querySelector('${box}')`);
    assert.equal(await page.eval(`document.querySelector('${box}').checked`), true, 'on by default');
    assert.equal(await page.eval(`document.querySelector('${box}').closest('label').textContent.trim()`), 'Background animation');
    assert.equal(await page.eval(`!!document.querySelector('#modal-root form[data-form="my-prefs"] [name=sound_alerts]')`), true, 'next to "Sound for urgent alerts"');
    await page.click(box);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Background animation off'))`, 5000);
    assert.equal(stored(), 0);
    assert.equal(await running(page), 0, 'stopped at once');
    assert.equal((await page.eval(LAYER)).count, 1, 'still there: a still picture, not nothing');
    const look = await page.eval(LOOK); await sleep(1200); assert.deepEqual(await page.eval(LOOK), look, 'still');
    await page.click('[data-act=modal-close]');
    // reload: the setting comes from the account
    await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('#app .shell') && !!document.querySelector('.app-bg')`, 10000);
    await page.settle();
    assert.equal(await running(page), 0, 'still after the reload');
    const l = await page.eval(LAYER); assert.equal(l.field, 'block'); assert.equal(l.window, 'block');
    const look2 = await page.eval(LOOK); assert.ok(look2.every((x) => Number(x[2]) > 0)); await sleep(1200); assert.deepEqual(await page.eval(LOOK), look2);
    await page.screenshot(path.join(OUT, 'switch-off-1440x900.png'));
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('${box}')`);
    assert.equal(await page.eval(`document.querySelector('${box}').checked`), false, 'the switch shows off');
    await page.click(box);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Background animation on'))`, 5000);
    assert.equal(stored(), 1);
    assert.equal(await running(page), 4, 'moving again');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// fix round 1, M4: a second click inside one round trip, and a refused save. Both clicks land in the same task (box.click() twice), so the
// second always comes before the first answer. The switch, the stored value and the light must agree at the end, with one request per click.
test('My account switches: a quick double click and a refused save leave the switch, the account and the light in step', { timeout: 90000 }, async () => {
  const uid = (await (await as(demo, 'slead')).req('GET', '/api/me')).json.user.id;
  const stored = (k) => withDb(demo.dataDir, (db) => db.prepare(`SELECT ${k} FROM users WHERE id=?`).get(uid)[k]);
  const page = await open('slead');
  try {
    await page.click('[data-act=my-account]');
    const box = (k) => `#modal-root form[data-form="my-prefs"] [name=${k}]`;
    await page.waitFor(`!!document.querySelector('${box('bg_motion')}')`);
    const patches = () => page.requests.filter((r) => r.method === 'PATCH' && /\/api\/me$/.test(r.url)).length;
    for (const [k, read] of [['bg_motion', (v) => v], ['sound_alerts', (v) => v], ['email_notify', (v) => v]]) {
      const before = patches(), start = await page.eval(`document.querySelector('${box(k)}').checked`);
      await page.eval(`(() => { const b = document.querySelector('${box(k)}'); b.click(); b.click(); return true; })()`);
      await page.settle(); await sleep(300);
      const end = await page.eval(`document.querySelector('${box(k)}').checked`);
      assert.equal(end, start, `${k}: two clicks put the box back`);
      assert.equal(read(stored(k)) === 0 ? false : true, end, `${k}: the stored value (${stored(k)}) matches the box`);
      assert.equal(await page.eval(`import('/js/core.js').then((c) => !!c.S.me.${k})`), end, `${k}: the page's own copy matches`);
      assert.ok(patches() - before <= 2, `${k}: ${patches() - before} requests`);
    }
    assert.equal(await running(page), 4, 'the light still moves');
    // a refused save: the box, the account copy and the light go back
    await page.eval(`(() => { const f = window.fetch; window.fetch = (u, o) => (o && o.method === 'PATCH' && /\\/api\\/me$/.test(String(u)))
      ? Promise.resolve(new Response(JSON.stringify({ error: 'Could not save.' }), { status: 500, headers: { 'content-type': 'application/json' } })) : f.call(window, u, o); return true; })()`);
    await page.click(box('bg_motion'));
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Could not save.'))`, 5000);
    assert.equal(await page.eval(`document.querySelector('${box('bg_motion')}').checked`), true, 'the box is back on');
    assert.equal(await page.eval(`import('/js/core.js').then((c) => c.S.me.bg_motion)`), 1);
    assert.equal(stored('bg_motion') === 0, false, 'nothing stored');
    await sleep(200);
    assert.equal(await running(page), 4, 'the light moves again');
  } finally { await page.close(); }
});

test('phones (390 px): only the window light, no sideways scroll', { timeout: 60000 }, async () => {
  const page = await open('dlead', { width: 390, height: 844, mobile: true });
  try {
    const l = await page.eval(LAYER);
    assert.equal(l.count, 1); assert.equal(l.field, 'none', 'no umber field on a phone'); assert.equal(l.window, 'block', 'the window light shows');
    const anims = await page.eval(BG_ANIMS);
    assert.ok(anims.length === 2 && anims.every((a) => a.el === 'bg-panes' && a.state === 'running'), `half as busy: ${JSON.stringify(anims)}`);
    assert.equal(await noHorizontalScroll(page), true);
    // fix round 1, M1: the page's tab-strip arrows let the light through (no solid squares); the strip is clipped so no label slides under
    // them, and each arrow draws the strip's hairline that the clip takes away. Tabs are never faded.
    const ARROWS = `(() => { const bar = document.querySelector('#app .tabs-bar.overflows'); if (!bar) return null; const tabs = bar.querySelector(':scope > .tabs');
      return { arrows: [...bar.querySelectorAll(':scope > .tabs-arrow')].map((x) => { const cs = getComputedStyle(x), r = x.getBoundingClientRect(), s = tabs.getBoundingClientRect(); return [cs.backgroundColor, cs.borderBottomWidth, cs.borderBottomColor, Math.round(r.bottom - s.bottom)]; }),
        clip: getComputedStyle(tabs).clipPath, faded: [...tabs.querySelectorAll('.tab')].some((t) => +getComputedStyle(t).opacity < 1) }; })()`;
    for (const [w, h] of [[390, 844], [360, 640]]) {
      if (w !== 390) { await page.setViewport(w, h, true); await sleep(400); }
      const a = await page.eval(ARROWS);
      assert.ok(a, `${w}: the tab strip scrolls sideways`);
      assert.deepEqual(a.arrows, [['rgba(0, 0, 0, 0)', '1px', 'rgb(44, 41, 37)', 0], ['rgba(0, 0, 0, 0)', '1px', 'rgb(44, 41, 37)', 0]], `${w}: see-through arrows with the hairline`);
      assert.equal(a.clip, 'inset(0px 32px)'); assert.equal(a.faded, false, 'tabs are never faded');
      assert.equal(await noHorizontalScroll(page), true, `${w}`);
      await page.screenshot(path.join(OUT, `phone-${w}x${h}.png`));
    }
    await page.setViewport(390, 844, true); await sleep(300);
    await page.setViewport(1440, 900, false); await sleep(300);
    assert.equal(await noHorizontalScroll(page), true, '1440 px too');
    assert.equal((await page.eval(LAYER)).field, 'block');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});
