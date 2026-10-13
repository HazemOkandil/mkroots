// Task 17 browser checks: the one component set (spec §5): one gold button per screen, underline tabs with edge arrows (U7),
// flat cards and visible progress fills, toasts, signature previews, the phone layout, Papers rows and the Add device dialog,
// calm motion, Arabic names (Review Focus 1) and very long unbroken names (Review Focus 2, ruling F12).
// Every check asserts real DOM state: computed styles, rectangles, scroll positions and attributes.
// Run: node --test --test-concurrency=1 tests/browser/components.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';
import { ROLE_SCREENS, openScreen } from './screens.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = JSON.stringify;
const GOLD = 'rgb(201, 164, 108)';
const DESIGN = 1, SITE = 2;
const SMILE = 'Smile Clinic #204';
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openApp(d, who, size = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(d.base + '/');
  await signIn(page, d, who);
  return page;
}
async function goHash(page, hash, ready) {
  await page.eval(`location.hash = ${J(hash)}`);
  await page.waitFor(ready, 10000);
  await page.settle();
}
async function openDrawer(page, id, tab = '') {
  await page.eval(`location.hash = '#/project/${id}${tab ? '/' + tab : ''}'`);
  await page.waitFor(`!!document.querySelector('.drawer .drawer-body') && !!document.querySelector('.drawer-head .tab.active')`, 10000);
  await page.settle();
}
async function projectId(client, name) {
  const r = await client.req('GET', '/api/overview');
  assert.equal(r.status, 200, r.text);
  const p = r.json.projects.find((x) => x.name === name);
  assert.ok(p, `project ${name} is in the overview`);
  return p.id;
}
const rect = (page, sel) => page.eval(`(() => { const e = document.querySelector(${J(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; })()`);

// ------------------------------------------------------------------------------------------------ one gold button, tabs
// Per screen: visible .btn.primary in #app and in the drawer, elements with a solid gold background that are not the main button,
// tabs pushed outside their strip, the colours of the active menu item and the active tab, and leftovers of the old fades and pills.
const SCREEN_CHECK = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const prim = (root) => root ? [...root.querySelectorAll('.btn.primary')].filter(vis).map((b) => b.textContent.trim()) : [];
  const goldBg = [...document.querySelectorAll('body *')].filter((e) => getComputedStyle(e).backgroundColor === ${J(GOLD)} && !e.matches('.btn.primary')).map((e) => e.tagName.toLowerCase() + '.' + String(e.className));
  const clipped = [...document.querySelectorAll('.tabs')].filter(vis).flatMap((s) => { const sr = s.getBoundingClientRect();
    return [...s.querySelectorAll('.tab')].filter(vis).filter((t) => { const r = t.getBoundingClientRect(); return r.left < sr.left - 1 || r.right > sr.right + 1 || r.top < sr.top - 1 || r.bottom > sr.bottom + 1; }).map((t) => t.textContent.trim()); });
  const nav = document.querySelector('.nav.active'), tab = document.querySelector('.tabs:not(.sub) .tab.active');
  return { app: prim(document.querySelector('#app')), drawer: prim(document.querySelector('#drawer-root')), goldBg, clipped,
    navGold: nav ? getComputedStyle(nav)[getComputedStyle(nav).direction === 'rtl' ? 'borderRightColor' : 'borderLeftColor'] : null, /* the edge on the reading side (Arabic Finance: the right) */ tabGold: tab ? getComputedStyle(tab).borderBottomColor : null,
    fades: document.querySelectorAll('.fade-r, .fade-l').length, pills: document.querySelectorAll('.pills').length }; })()`;

// Screens with a clear main action carry EXACTLY one gold button (controller ruling, fix round 1); pure list or read screens may
// have none. 'app' counts the page, 'drawer' the project drawer.
const deptActs = (key, tabs) => Object.fromEntries(tabs.map((t) => [`dept-${key}-${t}`, 'app']));
const drawerActs = (id, tabs) => Object.fromEntries(tabs.map((t) => [`project-${id}-${t}`, 'drawer']));
const ACC_ACTS = Object.fromEntries(['journal', 'accounts', 'trial', 'pnl'].map((s) => [`dept-accounting-accounting-${s}`, 'app']));
// every Finance page (Task 18): "New entry" is its one gold button
const FIN_ACTS = Object.fromEntries(['overview', 'projects', 'journal', 'accounts', 'trial', 'pnl'].flatMap((s) => ['ar', 'en'].map((l) => [`finance-${s}-${l}`, 'app'])));
const OVERSIGHT_ACTS = { 'papers-department': 'app', 'papers-company': 'app', 'dept-design-papers-department': 'app', 'dept-design-papers-company': 'app', ...FIN_ACTS, ...deptActs('design', ['projects', 'requests', 'problems', 'papers']), 'dept-reception-log': 'app', ...ACC_ACTS,
  'dept-marketing-marketing-trading': 'app', 'dept-marketing-marketing-podcast': 'app', ...drawerActs(1, ['tasks', 'papers', 'problems', 'requests']), ...drawerActs(5, ['levels']), 'mkt-project-1': 'app' };
const EXACT = {
  admin: { ...OVERSIGHT_ACTS, ...Object.fromEntries(['people', 'departments', 'email', 'backup', 'access', 'branding'].map((s) => [`setup-${s}`, 'app'])) },
  ceo: OVERSIGHT_ACTS,
  dlead: { ...deptActs('design', ['projects', 'requests', 'problems', 'papers']), ...drawerActs(1, ['tasks', 'papers', 'problems', 'requests']) },
  dmem: { ...deptActs('design', ['requests', 'problems', 'papers']), ...drawerActs(1, ['tasks', 'papers', 'problems', 'requests']) },
  smem: { ...deptActs('site', ['requests', 'problems', 'papers']), ...drawerActs(5, ['tasks', 'papers', 'problems', 'requests']) },
  sales: deptActs('sales', ['requests', 'problems', 'papers']),
  mkt: { ...deptActs('marketing', ['requests', 'problems']), 'dept-marketing-marketing-trading': 'app', 'dept-marketing-marketing-podcast': 'app', 'mkt-project-1': 'app' },
  acc: { ...ACC_ACTS, ...FIN_ACTS, ...deptActs('accounting', ['requests', 'problems', 'papers']) },
  rec: { 'dept-reception-log': 'app', ...deptActs('reception', ['requests', 'papers']) },
};
for (const [who, list] of Object.entries(EXACT)) for (const name of Object.keys(list)) if (!ROLE_SCREENS[who].some((s) => s.name === name)) throw new Error(`EXACT names a screen ${who} does not have: ${name}`);

for (const who of Object.keys(ROLE_SCREENS)) {
  test(`${who}: one gold button per screen at 1440, gold only on the main button, the active menu item and the active tab; no tab clipped`, async () => {
    const page = await openApp(demo, who);
    try {
      let tabsSeen = 0, navSeen = 0, exact = 0;
      for (const s of ROLE_SCREENS[who]) {
        assert.equal(await openScreen(page, s), true, `${who} ${s.name} opened`);
        const r = await page.eval(SCREEN_CHECK);
        assert.ok(r.app.length <= 1, `${who} ${s.name}: ${r.app.length} gold buttons on the page: ${J(r.app)}`);
        assert.ok(r.drawer.length <= 1, `${who} ${s.name}: ${r.drawer.length} gold buttons in the drawer: ${J(r.drawer)}`);
        const where = (EXACT[who] || {})[s.name]; if (where) { exact++; assert.equal(r[where].length, 1, `${who} ${s.name}: exactly one gold button (the main action) in the ${where}: ${J(r[where])}`); }
        assert.deepEqual(r.clipped, [], `${who} ${s.name}: tabs outside their strip`);
        assert.equal(r.fades, 0, `${who} ${s.name}: no .fade-l/.fade-r`); assert.equal(r.pills, 0, `${who} ${s.name}: no .pills`);
        assert.deepEqual(r.goldBg, [], `${who} ${s.name}: solid gold behind something other than the main button`);
        if (r.navGold) { navSeen++; assert.equal(r.navGold, GOLD, `${who} ${s.name}: the active menu item is marked in gold`); }
        if (r.tabGold) { tabsSeen++; assert.equal(r.tabGold, GOLD, `${who} ${s.name}: the active tab is underlined in gold`); }
      }
      assert.ok(navSeen > 0 && tabsSeen > 0, `${who}: the menu (${navSeen}) and tab (${tabsSeen}) checks ran`);
      assert.equal(exact, Object.keys(EXACT[who] || {}).length, `${who}: every listed action screen was checked`);
      assert.deepEqual(page.consoleErrors.filter((e) => !/status of 401/.test(e)), []);
    } finally { await page.close(); }
  });
}

test('tabs: wrap at 1440; below 961 px the drawer strip scrolls with visible edge arrows that move it', async () => {
  const page = await openApp(demo, 'admin');
  try {
    await openDrawer(page, 5);
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.drawer-head .tabs')).flexWrap`), 'wrap');
    assert.equal(await page.eval(`[...document.querySelectorAll('.drawer-head .tabs-arrow')].filter((b) => b.getBoundingClientRect().width > 0).length`), 0, 'no arrows on a wide screen');
    // 768: since the Checklist badge became a short count (Task 13 carry) the coordinator's eight drawer tabs fit a 768 px drawer.
    // Below 961 px the strip never wraps; when it fits there are no arrows and nothing is cut off.
    await page.setViewport(768, 1024);
    await openDrawer(page, 5, 'levels');
    const t768 = await page.eval(`(() => { const t = document.querySelector('.drawer-head .tabs'), tr = t.getBoundingClientRect(); return { wrap: getComputedStyle(t).flexWrap, fits: t.scrollWidth <= t.clientWidth,
      arrows: [...document.querySelectorAll('.drawer-head .tabs-arrow')].filter((b) => b.getBoundingClientRect().width > 0).length, clipped: [...t.querySelectorAll('.tab')].filter((x) => { const r = x.getBoundingClientRect(); return r.left < tr.left - 1 || r.right > tr.right + 1; }).length }; })()`);
    assert.equal(t768.wrap, 'nowrap');
    if (t768.fits) assert.deepEqual([t768.arrows, t768.clipped], [0, 0], '768: the strip fits, so no arrows and nothing cut off: ' + J(t768));
    else assert.equal(t768.arrows, 2, '768: the strip overflows, so both arrows show: ' + J(t768));
    // 600 (a large phone or a small tablet): the same strip overflows and the arrows move it
    await page.setViewport(600, 900);
    await page.eval(`location.hash = '#/project/5/overview'`); await page.waitFor(`!!document.querySelector('.drawer-head .tab.active[href$="/overview"]')`);
    await openDrawer(page, 5, 'levels');
    const s = await page.eval(`(() => { const t = document.querySelector('.drawer-head .tabs'), n = document.querySelector('.drawer-head .tabs-arrow.next'), p = document.querySelector('.drawer-head .tabs-arrow.prev'), nr = n && n.getBoundingClientRect();
      return { sw: t.scrollWidth, cw: t.clientWidth, wrap: getComputedStyle(t).flexWrap, next: !!n && nr.width > 0 && nr.height > 0 && getComputedStyle(n).visibility !== 'hidden', nextLabel: n && n.getAttribute('aria-label'), prev: !!p, left: t.scrollLeft }; })()`);
    assert.ok(s.sw > s.cw, `the drawer strip overflows at 600 (scrollWidth ${s.sw}, clientWidth ${s.cw})`);
    assert.equal(s.wrap, 'nowrap');
    assert.equal(s.next, true, 'the next arrow is visible'); assert.equal(s.prev, true, 'the previous arrow exists');
    assert.ok(s.nextLabel, 'the arrow has an accessible name');
    await page.eval(`document.querySelector('.drawer-head .tabs').scrollLeft = 0`); await sleep(100);
    // at the start of the strip the previous arrow is visibly disabled (dimmed) and the next one is not (review I1)
    const col = await page.eval(`(() => { const p = document.querySelector('.drawer-head .tabs-arrow.prev'), n = document.querySelector('.drawer-head .tabs-arrow.next'); return { pd: p.disabled, nd: n.disabled, pc: getComputedStyle(p).color, nc: getComputedStyle(n).color }; })()`);
    assert.deepEqual(col, { pd: true, nd: false, pc: 'rgb(58, 53, 46)', nc: 'rgb(236, 230, 220)' }, 'disabled arrow in --line-strong, enabled in --text');
    await page.click('.drawer-head .tabs-arrow.next');
    await page.waitFor(`document.querySelector('.drawer-head .tabs').scrollLeft > 0`, 3000);
    const after1 = await page.eval(`document.querySelector('.drawer-head .tabs').scrollLeft`);
    assert.ok(after1 > 0, `clicking the arrow scrolls the strip (scrollLeft ${after1})`);
    await sleep(400);
    assert.equal(await page.eval(`(() => { const p = document.querySelector('.drawer-head .tabs-arrow.prev'); return p.getBoundingClientRect().width > 0 && !p.disabled; })()`), true, 'after scrolling, the previous arrow can be used');
    // the strip is never faded out
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.drawer-head .tabs')).maskImage || 'none'`), 'none');
    // a phone: the department strip scrolls with arrows too
    await page.setViewport(390, 844);
    await goHash(page, `#/dept/${DESIGN}/team`, `!!document.querySelector('.shell .tabs .tab.active[href="#/dept/${DESIGN}/team"]')`);
    const ph = await page.eval(`(() => { const t = document.querySelector('.content .tabs'); const bar = t.closest('.tabs-bar'); return { sw: t.scrollWidth, cw: t.clientWidth, arrows: bar ? bar.querySelectorAll('.tabs-arrow').length : 0 }; })()`);
    assert.ok(ph.sw > ph.cw, 'the department strip overflows on a phone');
    assert.equal(ph.arrows, 2, 'with both edge arrows');
    assert.equal(await page.eval(`(() => { const t = document.querySelector('.content .tabs'), a = t.querySelector('.tab.active').getBoundingClientRect(), r = t.getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1; })()`), true, 'the active tab is scrolled into view');
    assert.equal(await noHorizontalScroll(page), true);
    assert.deepEqual(page.consoleErrors.filter((e) => !/status of 401/.test(e)), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ cards, progress, badges
test('cards are flat with a hairline and 8 px corners; progress fills are at least 4 px and stand out from the track', async () => {
  const page = await openApp(demo, 'admin');
  try {
    await goHash(page, `#/dept/${SITE}/projects`, `document.querySelectorAll('.grid > .card').length > 0`);
    const c = await page.eval(`(() => { const s = getComputedStyle(document.querySelector('.grid > .card')); return { bw: s.borderTopWidth, r: s.borderTopLeftRadius, sh: s.boxShadow, bg: s.backgroundColor }; })()`);
    assert.deepEqual(c, { bw: '1px', r: '8px', sh: 'none', bg: 'rgb(27, 26, 24)' });
    const PROGRESS = `[...document.querySelectorAll('.progress > i')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => ({ h: i.getBoundingClientRect().height, fill: getComputedStyle(i).backgroundColor, track: getComputedStyle(i.parentElement).backgroundColor }))`;
    const cardBars = await page.eval(PROGRESS);
    assert.ok(cardBars.length > 0, 'the Site cards show a progress bar');
    for (const b of cardBars) { assert.ok(b.h >= 4, `fill height ${b.h}`); assert.notEqual(b.fill, b.track, 'the fill differs from the track'); }
    const smile = await projectId(await as(demo, 'admin'), SMILE);
    await openDrawer(page, smile, 'tasks');
    const bars = await page.eval(PROGRESS);
    assert.ok(bars.length > 0, 'the checklist shows its progress bar');
    for (const b of bars) { assert.ok(b.h >= 4); assert.notEqual(b.fill, b.track); }
    // status badges: one class per status, with a word
    const badges = await page.eval(`(() => { const out = {}; for (const s of ['brief', 'progress', 'waiting', 'done', 'problem']) { const e = document.createElement('span'); e.className = 'badge st-' + s; e.textContent = s; document.body.appendChild(e); const cs = getComputedStyle(e); out[s] = { fg: cs.color, bg: cs.backgroundColor, r: cs.borderTopLeftRadius }; e.remove(); } return out; })()`);
    assert.equal(new Set(Object.values(badges).map((b) => b.fg)).size, 5, 'five different badge colours: ' + J(badges));
    for (const b of Object.values(badges)) assert.notEqual(b.bg, GOLD, 'a badge is a tint, never solid gold');
    // the Checklist tab: a short visual count, with the full sentence for screen readers and on hover
    const badge = await page.eval(`(() => { const c = document.querySelector('.drawer-head .tab[href$="/tasks"] .count'); return { shown: c.querySelector('[aria-hidden=true]').textContent, sr: c.querySelector('.sr-only').textContent, title: c.getAttribute('title'), srW: c.querySelector('.sr-only').getBoundingClientRect().width }; })()`);
    assert.match(badge.shown, /^\d+\/\d+$/, J(badge));
    assert.match(badge.sr, /^\d+ of \d+ checklist items verified/, J(badge));
    assert.equal(badge.title, badge.sr); assert.ok(badge.srW <= 1, 'the sentence is not drawn');
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ status colours (review I2)
// §5: Brief and plain "open" blue-grey; In progress / accepted a gold tint; waiting for verification amber; done green; problem red.
test('status words keep the §5 colours: awaiting verification is amber, open is blue-grey, accepted is the gold tint', async () => {
  const C = { brief: 'rgb(169, 188, 205)', progress: 'rgb(201, 164, 108)', waiting: 'rgb(232, 169, 90)', done: 'rgb(143, 203, 158)', problem: 'rgb(238, 149, 131)' };
  const mkt = await as(demo, 'mkt');
  const page = await openApp(demo, 'acc');
  try {
    const dep = (await (await as(demo, 'acc')).req('GET', '/api/me')).json.user.department_id;
    await goHash(page, `#/dept/${dep}/accounting`, `document.querySelectorAll('.ar .item .status').length > 3`);
    const journal = await page.eval(`[...document.querySelectorAll('.ar .item .status')].map((s) => [s.textContent, s.className, getComputedStyle(s).color])`);
    const awaiting = journal.filter(([t]) => t === 'في انتظار المراجعة'), posted = journal.filter(([t]) => t === 'مرحّل');
    assert.ok(awaiting.length > 0 && posted.length > 0, J(journal.slice(0, 4)));
    for (const [, cls, col] of awaiting) { assert.match(cls, /\bsubmitted\b/); assert.equal(col, C.waiting, 'a draft awaiting verification is amber'); }
    for (const [, , col] of posted) assert.equal(col, C.done, 'a posted entry is green');
    const words = await page.eval(`(() => { const out = {}; for (const s of ['open', 'accepted', 'submitted', 'done', 'verified', 'declined', 'returned']) { const e = document.createElement('span'); e.className = 'status ' + s; e.textContent = s; document.body.appendChild(e); out[s] = getComputedStyle(e).color; e.remove(); } return out; })()`);
    assert.deepEqual(words, { open: C.brief, accepted: C.progress, submitted: C.waiting, done: C.done, verified: C.done, declined: C.problem, returned: C.problem });
  } finally { await page.close(); }
  // a shot "Awaiting review" (uploaded, not yet approved) on the Marketing project page is amber too
  const shots = (await mkt.req('GET', '/api/mkt/projects/1')).json.shots;
  let sub = shots.find((s) => s.status === 'submitted');
  if (!sub) { const open = shots.find((s) => s.status === 'open' && s.kind === 'photo'); assert.ok(open, 'a photo shot to upload to');
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const up = await (await as(demo, 'dlead')).upload(`/api/mkt/upload?line=turnkey&shot=${open.id}&project=1`, 'shot.png', PNG, { 'content-type': 'image/png' });
    assert.equal(up.status, 200, up.text); sub = open; }
  const mp = await openApp(demo, 'mkt');
  try {
    await goHash(mp, '#/mkt/1', `[...document.querySelectorAll('.shot .status')].some((s) => s.textContent === 'Awaiting review')`);
    const st = await mp.eval(`[...document.querySelectorAll('.shot .status')].filter((s) => s.textContent === 'Awaiting review').map((s) => [s.className, getComputedStyle(s).color])`);
    for (const [cls, col] of st) { assert.match(cls, /\bsubmitted\b/); assert.equal(col, C.waiting); }
  } finally { await mp.close(); }
});

// ------------------------------------------------------------------------------------------------ toasts
const TOASTS = `[...document.querySelectorAll('#toast-root .toast:not(#refresh-note)')]`;
test('toasts: bottom-right on a desktop, bottom-centre on a phone, at most 3, never over the title; ok fades after 4 s, errors stay until closed', async () => {
  const page = await openApp(demo, 'admin');
  try {
    await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
    // F19: the "New updates" note is not one of the 3 and is never pushed out
    await page.eval(`(async () => { const { toast, refreshNote } = await import('/js/core.js'); refreshNote(true); for (let i = 1; i <= 5; i++) toast('Saved number ' + i); })()`);
    await sleep(300);
    assert.equal(await page.eval(`${TOASTS}.length`), 3, 'three toasts at most');
    assert.deepEqual(await page.eval(`${TOASTS}.map((t) => t.textContent)`), ['Saved number 3', 'Saved number 4', 'Saved number 5'], 'the oldest went first');
    assert.equal(await page.eval(`!!document.querySelector('#toast-root #refresh-note')`), true, 'the New updates note stays');
    // the window's right edge is clientWidth (innerWidth minus a classic scrollbar, 10 px in this browser)
    const box = await page.eval(`(() => { const rs = ${TOASTS}.map((t) => t.getBoundingClientRect()), all = [...document.querySelectorAll('#toast-root .toast')].map((t) => t.getBoundingClientRect()); const h = document.querySelector('.top-title h1').getBoundingClientRect();
      const hit = rs.some((r) => r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top);
      return { right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)), noteBottom: document.querySelector('#refresh-note').getBoundingClientRect().bottom, newestTop: rs[rs.length - 1].top, oldestTop: rs[0].top, hit, iw: innerWidth, cw: document.documentElement.clientWidth, ih: innerHeight, ch: document.documentElement.clientHeight }; })()`);
    assert.ok(Math.abs(box.right - (box.cw - 24)) <= 8 && box.iw - box.cw <= 16, `right edge ${box.right} near ${box.cw - 24} (innerWidth ${box.iw})`);
    assert.ok(Math.abs(box.bottom - (box.ch - 24)) <= 8 && Math.abs(box.bottom - (box.ih - 24)) <= 8, `bottom edge ${box.bottom} near ${box.ih - 24}`);
    assert.ok(box.newestTop < box.oldestTop, 'new toasts stack upwards');
    assert.equal(box.noteBottom, box.bottom, 'the New updates note, shown first, sits at the bottom of the stack');
    assert.equal(box.hit, false, 'no toast covers the page title');
    await page.eval(`(async () => { const { refreshNote } = await import('/js/core.js'); refreshNote(false); document.querySelectorAll('#toast-root .toast').forEach((t) => t.remove()); })()`);

    // ok fades after 4 s; an error stays and has a close button
    await page.eval(`(async () => { const { toast } = await import('/js/core.js'); window.__ok = toast('Saved'); window.__err = toast('Could not save', 'err'); })()`);
    assert.equal(await page.eval(`window.__ok instanceof HTMLElement && window.__err instanceof HTMLElement`), true, 'toast() returns the element');
    assert.equal(await page.eval(`window.__ok.querySelector('[data-act=toast-close]')`), null, 'a success toast has no close button');
    assert.equal(await page.eval(`window.__err.getAttribute('role')`), 'alert');
    const t0 = Date.now();
    await sleep(4500 - (Date.now() - t0));
    assert.equal(await page.eval(`window.__ok.isConnected`), false, 'the ok toast is gone after 4.5 s');
    await sleep(6000 - (Date.now() - t0));
    assert.equal(await page.eval(`window.__err.isConnected`), true, 'the error is still there after 6 s');
    await page.eval(`window.__err.querySelector('[data-act=toast-close]').setAttribute('id', 'close-err')`);
    await page.click('#close-err');
    await page.waitFor(`!window.__err.isConnected`, 2000);

    // an unread error is never pushed out by newer successes; the oldest success goes first (review minor a)
    await page.eval(`(async () => { const { toast } = await import('/js/core.js'); window.__e1 = toast('Upload failed', 'err'); for (let i = 1; i <= 4; i++) toast('Done ' + i); })()`);
    await sleep(300);
    assert.deepEqual(await page.eval(`${TOASTS}.map((t) => t.textContent)`), ['Upload failed', 'Done 3', 'Done 4']);
    // closing an error puts the focus back where it was (review minor b)
    await page.eval(`document.querySelectorAll('#toast-root .toast').forEach((t) => { if (t !== window.__e1) t.remove(); })`);
    await page.eval(`(async () => { const s = document.querySelector('[data-filter=projects], .bell'); s.focus(); window.__focusWas = s; const { toast } = await import('/js/core.js'); window.__e2 = toast('Could not save', 'err'); })()`);
    await page.eval(`window.__e2.querySelector('[data-act=toast-close]').click()`);
    assert.equal(await page.eval(`!window.__e2.isConnected && document.activeElement === window.__focusWas`), true, 'focus returns to where it was');
    await page.eval(`window.__e1.querySelector('[data-act=toast-close]').click()`);
    assert.equal(await page.eval(`!window.__e1.isConnected && !!document.activeElement && document.activeElement !== document.body`), true, 'focus lands on the page, not nowhere');

    // a phone: centred at the bottom
    await page.setViewport(390, 844, true);
    await page.eval(`(async () => { const { toast } = await import('/js/core.js'); toast('Saved on a phone'); })()`);
    await sleep(300);
    const ph = await page.eval(`(() => { const r = ${TOASTS}[0].getBoundingClientRect(), h = document.querySelector('.top-title h1').getBoundingClientRect(); return { c: r.left + r.width / 2, iw: innerWidth, bottom: r.bottom, ih: innerHeight, hit: r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top }; })()`);
    assert.ok(Math.abs(ph.c - ph.iw / 2) <= 4, `centred: ${ph.c} vs ${ph.iw / 2}`);
    assert.ok(ph.bottom <= ph.ih && ph.bottom >= ph.ih - 40, `at the bottom: ${ph.bottom} of ${ph.ih}`);
    assert.equal(ph.hit, false);
    assert.deepEqual(page.consoleErrors.filter((e) => !/status of 401/.test(e)), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ signature preview
test('signature previews are at least 240x80 and a click shows a larger copy', async () => {
  const admin = await as(demo, 'admin');
  const smile = await projectId(admin, SMILE);
  const dmem = await as(demo, 'dmem');
  const signed = await dmem.req('POST', `/api/projects/${smile}/sign`, { signature: SIG, signature_name: dmem.name });
  assert.equal(signed.status, 200, signed.text);
  const page = await openApp(demo, 'admin');
  try {
    await openDrawer(page, smile);
    await page.waitFor(`!!document.querySelector('.drawer .sig-preview')`);
    const p = await rect(page, '.drawer .sig-preview');
    assert.ok(p.w >= 240 && p.h >= 80, `preview is ${p.w}x${p.h}`);
    assert.equal(await page.eval(`document.querySelector('.drawer .sig-preview').tagName`), 'BUTTON', 'the preview is a button, so a keyboard can open it too');
    await page.click('.drawer .sig-preview');
    await page.waitFor(`!!document.querySelector('.modal img.sig-large')`);
    await sleep(250);
    const big = await rect(page, '.modal img.sig-large');
    assert.ok(big.w > p.w && big.h > p.h, `the enlarged signature (${big.w}x${big.h}) is larger than the preview (${p.w}x${p.h})`);
    assert.equal(await page.eval(`document.querySelector('.modal img.sig-large').getAttribute('src').startsWith('data:image/')`), true);
    await page.click('.modal [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('.modal')`);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ phone layout
test('phone 390: the Overview numbers sit in two equal columns; the notifications panel keeps 16 px side margins; titles get the width', async () => {
  const page = await openApp(demo, 'admin', { width: 390, height: 844, mobile: true });
  try {
    await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
    const g = await page.eval(`(() => { const s = getComputedStyle(document.querySelector('.stats')); const cols = s.gridTemplateColumns.split(' ').filter(Boolean); const st = [...document.querySelectorAll('.stats .stat')].map((e) => Math.round(e.getBoundingClientRect().width)); return { display: s.display, cols, st }; })()`);
    assert.equal(g.display, 'grid');
    assert.equal(g.cols.length, 2, J(g));
    assert.ok(Math.abs(parseFloat(g.cols[0]) - parseFloat(g.cols[1])) <= 1, 'equal columns: ' + J(g));
    assert.ok(g.st.every((w) => Math.abs(w - g.st[0]) <= 1), 'every tile the same width: ' + J(g));
    await page.click('.bell');
    await page.waitFor(`!document.querySelector('#notif-panel').classList.contains('hide') && !!document.querySelector('#notif-panel .panel-head')`);
    await sleep(300); // the panel's 150 ms pop has finished
    const n = await page.eval(`(() => { const r = document.querySelector('#notif-panel').getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right }; })()`);
    assert.ok(Math.abs(n.l - 16) <= 0.5 && Math.abs(n.r - 16) <= 0.5, 'margins ' + J(n));
    await page.click('[data-act=notif-close]');
    // every phone header: menu and bell on the first line, the title on a full-width line of its own
    for (const [hash, ready] of [['#/overview', `!!document.querySelector('.shell .stats .stat')`], [`#/dept/${DESIGN}/projects`, `!!document.querySelector('.shell .tabs .tab.active')`], ['#/setup/people', `!!document.querySelector('.shell table.tbl')`], ['#/papers', `!!document.querySelector('.shell h1')`], ['#/mkt/1', `!!document.querySelector('.top-actions a.btn')`]]) {
      await goHash(page, hash, ready);
      const h = await page.eval(`(() => { const t = document.querySelector('.top-title').getBoundingClientRect(), m = document.querySelector('.menu-btn').getBoundingClientRect(), b = document.querySelector('.bell').getBoundingClientRect(); return { w: t.width, iw: innerWidth, titleTop: t.top, menuBottom: m.bottom, bellBottom: b.bottom }; })()`);
      assert.ok(h.w >= 0.6 * h.iw, `${hash}: the title is ${h.w}px wide on a ${h.iw}px phone`);
      assert.ok(h.titleTop >= Math.max(h.menuBottom, h.bellBottom) - 1, `${hash}: the title sits under the menu and bell line`);
      assert.equal(await noHorizontalScroll(page), true, hash);
    }
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ Papers rows, Add device
test('Papers rows line up; the Add device dialog has labels above fields and its checkbox centred on its words', async () => {
  const lead = await as(demo, 'dlead');
  assert.equal((await lead.upload(`/api/upload?kind=paper&title=Row%20check%20paper&department=${DESIGN}`, 'row.pdf', PDF)).status, 200);
  const page = await openApp(demo, 'dlead');
  try {
    await goHash(page, `#/dept/${DESIGN}/papers`, `!!document.querySelector('.file-row')`);
    const rows = await page.eval(`[...document.querySelectorAll('.file-row')].map((r) => [...r.children].map((c) => c.getBoundingClientRect().top))`);
    assert.ok(rows.length > 0);
    for (const tops of rows) assert.ok(Math.max(...tops) - Math.min(...tops) <= 1, 'cells share their top: ' + J(tops));
  } finally { await page.close(); }
  const mp = await openApp(demo, 'mkt');
  try {
    const dep = (await (await as(demo, 'mkt')).req('GET', '/api/me')).json.user.department_id;
    await goHash(mp, `#/dept/${dep}/marketing`, `!!document.querySelector('[data-act=mkt-sub][data-sub=trading]')`);
    await mp.click('[data-act=mkt-sub][data-sub=trading]');
    await mp.waitFor(`!!document.querySelector('[data-act=dev-add]')`);
    await mp.click('[data-act=dev-add]');
    await mp.waitFor(`!!document.querySelector('.modal form[data-form=dev]')`);
    await sleep(250);
    const f = await mp.eval(`(() => { const out = [...document.querySelectorAll('.modal .field')].map((fl) => { const l = fl.querySelector(':scope > span'), c = fl.querySelector('input:not([type=checkbox]), select, textarea, .check'); if (!l || !c) return null; const lr = l.getBoundingClientRect(), cr = c.getBoundingClientRect(); return { label: l.textContent, above: lr.bottom <= cr.top + 0.5, left: Math.abs(lr.left - cr.left) }; }).filter(Boolean);
      const box = document.querySelector('.modal .check input[type=checkbox]'), lab = box.closest('.check'); const txt = [...lab.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()) || lab.querySelector('span');
      const range = document.createRange(); range.selectNodeContents(txt); const tr = range.getBoundingClientRect(), br = box.getBoundingClientRect();
      return { fields: out, boxC: br.top + br.height / 2, textC: tr.top + tr.height / 2, gap: tr.left - br.right }; })()`);
    assert.ok(f.fields.length >= 6, J(f.fields));
    for (const x of f.fields) { assert.equal(x.above, true, `${x.label}: label above its field`); assert.ok(x.left <= 1, `${x.label}: label and field share their left edge`); }
    assert.ok(Math.abs(f.boxC - f.textC) <= 2, `the checkbox centre (${f.boxC}) is level with its words (${f.textC})`);
    assert.ok(f.gap >= 4 && f.gap <= 12, 'the words sit next to the box: ' + f.gap);
  } finally { await mp.close(); }
});

// ------------------------------------------------------------------------------------------------ motion
// The owner's background (C6, Task A9: 96 s and 120 s drifts behind the panels) is the one approved exception besides the sign-in artwork;
// background.check.mjs checks its motion (paused when hidden, still with reduced motion or the switch off), so its layer is left out of the
// 150-200 ms sweeps. The reduced-motion sweep keeps it in (DURATIONS_ALL, fix round 1 M5): there it must have no animation at all.
const DURATIONS_OF = (filter) => `[...document.querySelectorAll('body, body *')]${filter}.flatMap((e) => { const cs = getComputedStyle(e); return [['t', cs.transitionDuration], ['a', cs.animationName === 'none' ? '0s' : cs.animationDuration]].flatMap(([k, v]) => v.split(',').map((x) => [k, parseFloat(x) * (x.trim().endsWith('ms') ? 0.001 : 1), e.tagName.toLowerCase() + '.' + String(e.className)])); })`;
const DURATIONS = DURATIONS_OF(".filter((e) => !e.closest('.app-bg'))"), DURATIONS_ALL = DURATIONS_OF('');
test('motion: 150-200 ms only; the drawer animates when it opens, not on a tab change; reduced motion turns it all off', async () => {
  const page = await openApp(demo, 'admin');
  try {
    const smile = await projectId(await as(demo, 'admin'), SMILE);
    for (const [hash, ready] of [['#/overview', `!!document.querySelector('.shell .stats .stat')`], [`#/dept/${DESIGN}/projects`, `!!document.querySelector('.grid > .card')`], ['#/setup/departments', `!!document.querySelector('.mods')`]]) {
      await goHash(page, hash, ready);
      const bad = (await page.eval(DURATIONS)).filter(([k, v]) => k === 't' && v !== 0 && (v < 0.15 - 1e-6 || v > 0.2 + 1e-6));
      assert.deepEqual(bad, [], `${hash}: transitions outside 150-200 ms`);
    }
    await goHash(page, `#/dept/${DESIGN}/projects`, `!!document.querySelector('.grid > .card')`);
    await page.eval(`location.hash = '#/project/${smile}'`);
    await page.waitFor(`!!document.querySelector('.drawer')`);
    const open = await page.eval(`(() => { const d = document.querySelector('.drawer'); return { name: getComputedStyle(d).animationName, dur: getComputedStyle(d).animationDuration, cls: d.className }; })()`);
    assert.notEqual(open.name, 'none', 'the drawer slides in when it opens: ' + J(open));
    assert.ok(parseFloat(open.dur) >= 0.15 && parseFloat(open.dur) <= 0.2, open.dur);
    assert.match(open.cls, /\bis-opening\b/);
    const drawerAll = (await page.eval(DURATIONS)).filter(([, v]) => v !== 0 && (v < 0.15 - 1e-6 || v > 0.2 + 1e-6));
    assert.deepEqual(drawerAll, [], 'drawer: transitions and animations outside 150-200 ms');
    await openDrawer(page, smile, 'tasks');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.drawer')).animationName`), 'none', 'a tab change does not replay the slide');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.drawer-back')).animationName`), 'none', 'nor the backdrop fade');
  } finally { await page.close(); }
  const rm = await edge.newPage({ width: 1440, height: 900, reducedMotion: true });
  try {
    await rm.goto(demo.base + '/'); await signIn(rm, demo, 'admin');
    for (const [hash, ready] of [['#/overview', `!!document.querySelector('.shell .stats .stat')`], ['#/project/1', `!!document.querySelector('.drawer .drawer-body')`]]) {
      await goHash(rm, hash, ready);
      await rm.eval(`(async () => { const { toast } = await import('/js/core.js'); toast('Saved'); })()`);
      const bad = (await rm.eval(DURATIONS_ALL)).filter(([, v]) => v > 0.01);
      assert.deepEqual(bad, [], `${hash}: with reduced motion every duration is 0.01 s or less`);
    }
  } finally { await rm.close(); }
});

// ------------------------------------------------------------------------------------------------ Review Focus 1: Arabic names
test('Review Focus 1: Arabic and mixed names run right-to-left inside their own box; the layout and the icons around them stay put', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const AR_PROJECT = 'مشروع عيادة الأسنان — Dr. أحمد', AR_DEPT = 'المبيعات';
    const admin = await as(d, 'admin');
    assert.equal((await createProject(admin, { name: 'English Notice Clinic', doctor: 'Dr. Lee', department_id: DESIGN })).status, 200, 'an English notification to compare with');
    const pr = await createProject(admin, { name: AR_PROJECT, doctor: 'د. أحمد سامي', department_id: DESIGN });
    assert.equal(pr.status, 200, pr.text);
    const dep = await admin.req('POST', '/api/departments', { name: AR_DEPT });
    assert.equal(dep.status, 200, dep.text);
    const en = await projectId(admin, SMILE);
    const page = await openApp(d, 'admin');
    try {
      assert.equal(await page.eval(`getComputedStyle(document.querySelector('.shell')).direction`), 'ltr');
      // the card
      await goHash(page, `#/dept/${DESIGN}/projects`, `[...document.querySelectorAll('.card h3')].some((h) => h.textContent === ${J(AR_PROJECT)})`);
      const CARD = (name) => `(() => { const c = [...document.querySelectorAll('.grid > .card')].find((x) => x.querySelector('h3').textContent === ${J(name)}); const h = c.querySelector('h3'), ph = c.querySelector('.phase').getBoundingClientRect(), cr = c.getBoundingClientRect();
        return { auto: !!h.closest('[dir=auto], bdi'), dir: getComputedStyle(h).direction, cardDir: getComputedStyle(c).direction, phaseX: ph.left - cr.left, w: cr.width }; })()`;
      const arCard = await page.eval(CARD(AR_PROJECT)), enCard = await page.eval(CARD(SMILE));
      assert.equal(arCard.auto, true, 'the card title carries dir=auto'); assert.equal(arCard.dir, 'rtl', 'the Arabic name runs right-to-left'); assert.equal(enCard.dir, 'ltr');
      assert.equal(arCard.cardDir, 'ltr', 'the card itself stays left-to-right');
      assert.ok(Math.abs(arCard.phaseX - enCard.phaseX) <= 1, 'the phase mark keeps its place: ' + J([arCard, enCard]));
      assert.ok(Math.abs(arCard.w - enCard.w) <= 1);
      // the sidebar
      const NAV = (name) => `(() => { const n = [...document.querySelectorAll('.rail .nav')].find((x) => x.textContent.trim().startsWith(${J(name)})); const l = n.querySelector('.label, .grow'), dot = n.querySelector('.dot'), nr = n.getBoundingClientRect();
        return { auto: !!l.closest('[dir=auto], bdi'), dir: getComputedStyle(l).direction, navDir: getComputedStyle(n).direction, dotX: dot.getBoundingClientRect().left - nr.left, labelX: l.getBoundingClientRect().left - nr.left }; })()`;
      const arNav = await page.eval(NAV(AR_DEPT)), enNav = await page.eval(NAV('Design'));
      assert.equal(arNav.auto, true); assert.equal(arNav.dir, 'rtl'); assert.equal(arNav.navDir, 'ltr');
      assert.ok(Math.abs(arNav.dotX - enNav.dotX) <= 1 && arNav.dotX < arNav.labelX, 'the colour dot stays on the left of the name: ' + J([arNav, enNav]));
      // the drawer title
      const DRAWER = `(() => { const h = document.querySelector('#drawer-title'), dr = document.querySelector('.drawer').getBoundingClientRect(), cl = document.querySelector('.drawer .close').getBoundingClientRect(), dot = document.querySelector('.drawer-head .dot').getBoundingClientRect();
        return { auto: !!h.closest('[dir=auto], bdi'), dir: getComputedStyle(h).direction, drawerDir: getComputedStyle(document.querySelector('.drawer')).direction, closeX: cl.left - dr.left, dotX: dot.left - dr.left }; })()`;
      await openDrawer(page, pr.json.id); const arDr = await page.eval(DRAWER);
      await openDrawer(page, en); const enDr = await page.eval(DRAWER);
      assert.equal(arDr.auto, true); assert.equal(arDr.dir, 'rtl'); assert.equal(arDr.drawerDir, 'ltr');
      assert.ok(Math.abs(arDr.closeX - enDr.closeX) <= 1 && Math.abs(arDr.dotX - enDr.dotX) <= 1, 'the close button and the department dot keep their places: ' + J([arDr, enDr]));
      // Setup → People and the Overview strip show the department name with dir=auto as well
      await goHash(page, '#/overview', `[...document.querySelectorAll('.dept-chip .name')].some((n) => n.textContent === ${J(AR_DEPT)})`);
      assert.equal(await page.eval(`!![...document.querySelectorAll('.dept-chip .name')].find((n) => n.textContent === ${J(AR_DEPT)}).closest('[dir=auto], bdi')`), true);
      assert.deepEqual(page.consoleErrors.filter((e) => !/status of 401/.test(e)), []);
    } finally { await page.close(); }
    // a notification item (the Design lead is told about the new project)
    const lp = await openApp(d, 'dlead');
    try {
      await lp.click('.bell');
      await lp.waitFor(`[...document.querySelectorAll('#notif-panel .notif')].some((n) => n.textContent.includes(${J(AR_PROJECT)}))`, 10000);
      // the panel opens with a 150 ms grow-in (scale .98 to 1): measure once it has finished, or the sizes are a scaled snapshot
      await lp.waitFor(`!document.querySelector('#notif-panel').getAnimations({ subtree: true }).some((a) => a.playState === 'running')`, 3000);
      const NOTIF = (pred) => `(() => { const n = [...document.querySelectorAll('#notif-panel .notif')].find(${pred}); const t = n.querySelector('.t'), a = n.querySelector('.ago'), nr = n.getBoundingClientRect();
        return { auto: !!t.closest('[dir=auto], bdi'), dir: getComputedStyle(t).direction, notifDir: getComputedStyle(n).direction, agoX: a.getBoundingClientRect().left - nr.left, w: nr.width }; })()`;
      const arN = await lp.eval(NOTIF(`(n) => n.textContent.includes(${J(AR_PROJECT)})`)), enN = await lp.eval(NOTIF(`(n) => !/[\\u0600-\\u06FF]/.test(n.textContent)`));
      // dir=auto follows the first strong letter: this title is the English sentence "New project: <name>", so it stays left-to-right
      // and the Arabic name inside it keeps its own order (the bidi algorithm); the item and its time do not move
      assert.equal(arN.auto, true); assert.equal(arN.dir, 'ltr'); assert.equal(arN.notifDir, 'ltr');
      assert.ok(Math.abs(arN.agoX - enN.agoX) <= 1 && Math.abs(arN.w - enN.w) <= 1, 'the time and the item width stay put: ' + J([arN, enN]));
    } finally { await lp.close(); }
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ Review Focus 2: long words
test('Review Focus 2: 300-character words in a project, file, department, person and notification never widen the page (F12: tables scroll in their own panel)', { timeout: 240000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin'), lead = await as(d, 'dlead');
    const smile = await projectId(admin, SMILE);
    assert.equal((await createProject(admin, { name: 'Short notice clinic', doctor: 'Dr. Short', department_id: DESIGN })).status, 200, 'the Design lead gets a short notification to compare with');
    // the short-name run first: the widths of the non-table pieces before any long name exists
    const measure = async (page, w) => {
      const out = {};
      out.rail = (await rect(page, '.rail')).w;
      await goHash(page, `#/dept/${DESIGN}/projects`, `!!document.querySelector('.grid > .card')`);
      out.card = (await rect(page, '.grid > .card')).w;
      await openDrawer(page, smile); out.drawerTitle = (await rect(page, '#drawer-title')).w;
      await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
      return out;
    };
    const base = {};
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const p = await openApp(d, 'admin', { width: w, height: h, mobile: w < 500 });
      try { base[w] = await measure(p, w); } finally { await p.close(); }
    }
    const lp0 = await openApp(d, 'dlead');
    let notifW0;
    try { await lp0.click('.bell'); await lp0.waitFor(`!!document.querySelector('#notif-panel .notif')`, 10000); notifW0 = (await rect(lp0, '#notif-panel .notif')).w; } finally { await lp0.close(); }

    const W = (c) => c.repeat(300);
    const p = await createProject(admin, { name: W('P'), doctor: 'Dr. Long', department_id: DESIGN });
    assert.equal(p.status, 200, p.text);
    assert.equal((await lead.upload(`/api/upload?kind=paper&title=${W('F')}&department=${DESIGN}&project=${p.json.id}`, 'long.pdf', PDF)).status, 200);
    assert.equal((await admin.req('POST', '/api/departments', { name: W('D') })).status, 200);
    await newUser(d, admin, { role: 'member', department_id: DESIGN, name: W('U') });

    for (const [w, h] of [[1440, 900], [390, 844]]) {
      const page = await openApp(d, 'admin', { width: w, height: h, mobile: w < 500 });
      try {
        const flat = async (label) => assert.equal(await noHorizontalScroll(page), true, `${label} at ${w}px: scrollWidth=${await page.eval('document.documentElement.scrollWidth')}`);
        // the Projects tab: the long card is as wide as its short neighbours
        await goHash(page, `#/dept/${DESIGN}/projects`, `[...document.querySelectorAll('.card h3')].some((x) => x.textContent.startsWith('PPPP'))`);
        await flat('Projects tab');
        const cards = await page.eval(`[...document.querySelectorAll('.grid > .card')].map((c) => ({ long: c.querySelector('h3').textContent.startsWith('PPPP'), w: c.getBoundingClientRect().width, right: c.getBoundingClientRect().right }))`);
        const lc = cards.find((c) => c.long);
        assert.ok(Math.abs(lc.w - base[w].card) <= 2, `the long card is ${lc.w}px, a short one was ${base[w].card}px`);
        assert.ok(lc.right <= w + 0.5);
        // the sidebar keeps its width with the long department in it
        assert.ok(Math.abs((await rect(page, '.rail')).w - base[w].rail) <= 2, 'rail width');
        if (w < 500) { await page.click('.menu-btn'); await page.waitFor(`document.querySelector('.rail').classList.contains('open')`); await sleep(300); await flat('open sidebar'); assert.ok((await rect(page, '.rail')).right <= w + 0.5, 'the open menu fits the phone'); await page.press('Escape'); await page.waitFor(`!document.querySelector('.rail').classList.contains('open')`); await sleep(300); }
        // the drawer
        await openDrawer(page, p.json.id);
        await flat('drawer');
        assert.ok(Math.abs((await rect(page, '#drawer-title')).w - base[w].drawerTitle) <= 2, 'the drawer title keeps the drawer width');
        assert.ok((await rect(page, '.drawer')).right <= w + 0.5);
        await openDrawer(page, p.json.id, 'papers');
        await page.waitFor(`document.body.innerText.includes('FFFFFFFF')`);
        await flat('drawer Papers tab');
        // the Papers tab
        await goHash(page, `#/dept/${DESIGN}/papers`, `document.body.innerText.includes('FFFFFFFF')`);
        await flat('Papers tab');
        // Setup → People: the table keeps its natural columns and scrolls inside its own panel (Appendix U8, ruling F12)
        await goHash(page, '#/setup/people', `document.body.innerText.includes('UUUUUUUU')`);
        await flat('Setup → People');
        const t = await page.eval(`(() => { const tb = [...document.querySelectorAll('table.tbl')].find((x) => x.textContent.includes('UUUUUUUU')); const wrap = tb.parentElement; const cell = [...tb.querySelectorAll('td')].find((c) => c.textContent.startsWith('UUUU'));
          return { wrapClass: wrap.className, overflowX: getComputedStyle(wrap).overflowX, scrolls: wrap.scrollWidth > wrap.clientWidth, wrapRight: wrap.getBoundingClientRect().right, cellWrap: getComputedStyle(cell).overflowWrap }; })()`);
        assert.match(t.wrapClass, /\btbl-wrap\b/); assert.equal(t.overflowX, 'auto');
        assert.equal(t.scrolls, true, 'the table scrolls inside its panel'); assert.ok(t.wrapRight <= w + 0.5);
        assert.equal(t.cellWrap, 'normal', 'table cells are not broken letter by letter');
        // the Overview: the long department in the strip and the long project in the list
        await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
        await flat('Overview');
      } finally { await page.close(); }
      // the notification panel (the Design lead was told about the new project)
      const lp = await openApp(d, 'dlead', { width: w, height: h, mobile: w < 500 });
      try {
        await lp.click('.bell');
        await lp.waitFor(`[...document.querySelectorAll('#notif-panel .notif')].some((n) => n.textContent.includes('PPPPPPPP'))`, 10000);
        await sleep(300); // the panel's 150 ms pop has finished
        assert.equal(await noHorizontalScroll(lp), true, `notification panel at ${w}px`);
        const nw = await lp.eval(`[...document.querySelectorAll('#notif-panel .notif')].map((n) => ({ long: n.textContent.includes('PPPPPPPP'), w: n.getBoundingClientRect().width, right: n.getBoundingClientRect().right }))`);
        const short = nw.find((n) => !n.long), long = nw.find((n) => n.long);
        assert.ok(Math.abs(long.w - short.w) <= 2, 'the long notification is as wide as the others: ' + J(nw));
        const listW = await lp.eval(`document.querySelector('#notif-panel .list').clientWidth`);
        assert.ok(Math.abs(long.w - listW) <= 2, `the long notification fills its list and no more (${long.w} vs ${listW}; ${notifW0} before the long names)`);
        assert.ok(long.right <= w + 0.5);
      } finally { await lp.close(); }
    }
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
