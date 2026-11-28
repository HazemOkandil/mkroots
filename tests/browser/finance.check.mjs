// Task 18 browser checks: the Finance board in the DentFlow look (spec §4 "Removed", §7.5, §17.17 "Neon").
// The Neon theme is gone and a stored 'neon' choice is cleared; the credit-card deck, the heatmap and the hatched pill bars are
// gone; the board uses the shared components (flat panels, status badges, .progress, tables in .tbl-wrap) under the gold rule,
// the six type sizes and the two weights; the chart keeps its behaviour (ranges, bars/line, tooltips) in Arabic and English.
// Every check asserts real DOM state: computed styles, rectangles, storage and attributes.
// Run: node --test --test-concurrency=1 tests/browser/finance.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startDemo } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const J = JSON.stringify;
const GOLD = 'rgb(201, 164, 108)', GOLD_TINT = 'rgba(201, 164, 108, 0.14)';
const PANEL = [27, 26, 24];
const SUBS = ['overview', 'projects', 'journal', 'accounts', 'trial', 'pnl'];
const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openApp(who = 'admin', size = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}
const OVERVIEW_READY = (lang) => `document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && document.querySelectorAll('.fchart .fcol').length > 0 && !!document.querySelector('.faccts')`;
const BOARD_READY = (lang) => `document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && document.querySelectorAll('.fpc').length > 0`;
async function openFinance(page, lang, sub = 'overview') {
  await page.eval(`localStorage.setItem('df_fin_lang', '${lang}')`);
  await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
  await page.eval(`location.hash = '#/finance/${sub}'`);
  await page.waitFor(sub === 'overview' ? OVERVIEW_READY(lang) : sub === 'projects' ? BOARD_READY(lang) : `document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && !!document.querySelector('.fin-legacy')`, 10000);
  await page.settle();
}
const realErrors = (page) => page.consoleErrors.filter((e) => !/status of 401/.test(e));

// A computed colour as [r, g, b] (0-255) laid over the panel. Accepts rgb()/rgba() and the color(srgb …) form that color-mix() computes to.
function rgbOnPanel(css) {
  let m = /^rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)$/.exec(css), c, a;
  if (m) { c = [+m[1], +m[2], +m[3]]; a = m[4] === undefined ? 1 : +m[4]; }
  else { m = /^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/.exec(css); assert.ok(m, `not a colour: ${css}`); c = [+m[1] * 255, +m[2] * 255, +m[3] * 255]; a = m[4] === undefined ? 1 : +m[4]; }
  return c.map((x, k) => x * a + PANEL[k] * (1 - a));
}
const lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (p, q) => { const [x, y] = [lum(p), lum(q)].sort((s, t) => t - s); return (x + 0.05) / (y + 0.05); };
const contrastOnPanel = (css) => contrast(rgbOnPanel(css), PANEL);
// Where a colour sits on the line from the panel to the gold (t: 0 = panel, 1 = solid gold) and how far off that line it is (RGB units).
function goldMix(css) {
  const c = rgbOnPanel(css), G = [201, 164, 108], d = G.map((g, k) => g - PANEL[k]);
  const t = c.reduce((s, x, k) => s + (x - PANEL[k]) * d[k], 0) / d.reduce((s, x) => s + x * x, 0);
  return { t, off: Math.hypot(...c.map((x, k) => x - (PANEL[k] + t * d[k]))) };
}
const chroma = (css) => { const c = rgbOnPanel(css); return (Math.max(...c) - Math.min(...c)) / 255; };
// the two chart series must be told apart at a glance: different brightness, warm gold against a near-grey, both visible on the panel
function assertSeriesApart(inc, exp, where) {
  const m = goldMix(inc), ratio = contrast(rgbOnPanel(inc), rgbOnPanel(exp));
  assert.ok(m.off < 2 && m.t >= 0.5 && m.t <= 0.9, `${where}: income is the gold mixed into the panel, clearly filled but not the solid gold: ${inc} ${J(m)}`);
  assert.ok(chroma(exp) < 0.06, `${where}: expenses are a neutral grey: ${exp} chroma ${chroma(exp).toFixed(3)}`);
  assert.ok(chroma(inc) - chroma(exp) >= 0.15, `${where}: income is clearly warmer than expenses`);
  assert.ok(ratio >= 1.4, `${where}: income and expenses differ in brightness (${ratio.toFixed(2)}:1)`);
  assert.ok(contrastOnPanel(inc) >= 3 && contrastOnPanel(exp) >= 2, `${where}: both fills stand out from the panel (${contrastOnPanel(inc).toFixed(2)}, ${contrastOnPanel(exp).toFixed(2)})`);
}

// Everything inside .fin: sizes, weights, gradients, shadows, glows and solid gold backgrounds.
const STYLE_AUDIT = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const all = [document.querySelector('.fin'), ...document.querySelectorAll('.fin *')].filter((e) => !(e instanceof SVGElement) || e.matches('svg'));
  const text = all.filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const tag = (e) => e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
  const out = { sizes: [], weights: [], gradients: [], shadows: [], filters: [], goldBg: [], primaries: [] };
  for (const e of text) { const s = getComputedStyle(e);
    if (!['12px', '13px', '14px', '16px', '20px', '28px'].includes(s.fontSize)) out.sizes.push(tag(e) + ' ' + s.fontSize);
    if (!['400', '600'].includes(s.fontWeight)) out.weights.push(tag(e) + ' ' + s.fontWeight); }
  for (const e of all) { for (const pseudo of [null, '::before', '::after']) { const s = getComputedStyle(e, pseudo), w = tag(e) + (pseudo || '');
    if (/gradient/.test(s.backgroundImage)) out.gradients.push(w);
    if (s.boxShadow !== 'none') out.shadows.push(w + ' ' + s.boxShadow);
    if (s.textShadow !== 'none') out.shadows.push(w + ' text ' + s.textShadow);
    if (s.filter !== 'none') out.filters.push(w + ' ' + s.filter);
    if (s.backgroundColor === ${J(GOLD)} && !e.matches('.btn.primary')) out.goldBg.push(w); } }
  out.primaries = [...document.querySelectorAll('.fin .btn.primary')].filter(vis).map((b) => b.textContent.trim());
  return out; })()`;

// ------------------------------------------------------------------------------------------------ the Neon theme is gone
test('a stored Neon choice is cleared and Finance draws in the gold colours (Arabic and English)', async () => {
  const page = await openApp('admin');
  try {
    for (const lang of ['ar', 'en']) {
      await page.eval(`localStorage.setItem('df_fin_theme', 'neon')`);
      await openFinance(page, lang);
      assert.equal(await page.eval(`localStorage.getItem('df_fin_theme')`), null, `${lang}: the stored 'neon' is removed`);
      assert.notEqual(await page.eval(`document.documentElement.dataset.fin`), 'neon', `${lang}: no Neon theme on <html>`);
      assert.equal(await page.eval(`document.documentElement.dataset.fin`), 'gold', `${lang}: Finance runs in its one look`);
      const bar = await page.eval(`getComputedStyle(document.querySelector('.fchart .fb.inc')).backgroundColor`);
      // the first income bar is the gold family (the In-progress gold mixed into the panel), never the solid gold or a 14% ghost
      assert.ok(![GOLD, GOLD_TINT].includes(bar), `${lang}: ${bar}`);
      const expBar = await page.eval(`getComputedStyle(document.querySelector('.fchart .fb.exp')).backgroundColor`);
      assertSeriesApart(bar, expBar, `${lang} bars`);
      // legend: solid swatches matching the bars (no outlined, checkbox-like boxes)
      const sw = await page.eval(`[...document.querySelectorAll('.flegend-top .lg')].map((e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, border: s.borderTopWidth, label: e.parentElement.textContent.trim() }; })`);
      assert.deepEqual(sw.map((s) => [s.bg, s.border]), [[bar, '0px'], [expBar, '0px']], `${lang}: ${J(sw)}`);
      assert.deepEqual(sw.map((s) => s.label), lang === 'ar' ? ['الإيرادات', 'المصروفات'] : ['Income', 'Expenses']);
      assert.equal(await page.eval(`document.querySelectorAll('[data-act=fin-theme], .fin-toggle [data-v=neon]').length`), 0, `${lang}: no theme switch`);
    }
    // a full page load with 'neon' stored (someone who picked Neon in 1.1 opens 1.2 straight on Finance)
    await page.eval(`localStorage.setItem('df_fin_theme', 'neon')`);
    await page.goto('about:blank');
    await page.goto(demo.base + '/#/finance/overview');
    await page.waitFor(OVERVIEW_READY('en'), 15000);
    assert.equal(await page.eval(`localStorage.getItem('df_fin_theme')`), null, 'cleared on a fresh load too');
    assert.equal(await page.eval(`document.documentElement.dataset.fin`), 'gold');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('finance.css and finance.js never mention neon; design-rules checks finance.css and finance.js', () => {
  assert.doesNotMatch(read('../../public/css/finance.css'), /neon/i);
  assert.doesNotMatch(read('../../public/js/finance.js'), /neon/i);
  const rules = read('../unit/design-rules.test.mjs');
  const exempt = /const EXEMPT = new Set\(\[([^\]]*)\]\)/.exec(rules);
  assert.ok(exempt, 'design-rules declares its EXEMPT set');
  assert.deepEqual(exempt[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean), ['signin.css'], 'only the sign-in artwork is exempt');
  assert.doesNotMatch(rules, /'finance\.js'/, 'no design-rules test skips finance.js');
  assert.doesNotMatch(rules, /x !== 'finance\.js'/, 'the table rule covers finance.js');
});

// ------------------------------------------------------------------------------------------------ removed pieces, one look
test('no card deck, heatmap, hatched or pill bars; flat panels, six sizes, two weights, gold only on the main button (every Finance page, both languages)', async () => {
  const page = await openApp('admin');
  try {
    for (const lang of ['ar', 'en']) for (const sub of SUBS) {
      await openFinance(page, lang, sub);
      const where = `${lang} ${sub}`;
      assert.equal(await page.eval(`document.querySelectorAll('[data-act=fin-theme], [data-act=fin-card], .fcards, .fcard, .fdeck, .fdeck-nav, .fh, .fheat, .fheat-key, .fpbar, .fring, .fqa').length`), 0, `${where}: removed pieces are gone`);
      const a = await page.eval(STYLE_AUDIT);
      assert.deepEqual(a.sizes, [], `${where}: font sizes outside 12/13/14/16/20/28`);
      assert.deepEqual(a.weights, [], `${where}: font weights outside 400/600`);
      assert.deepEqual(a.gradients, [], `${where}: gradients`);
      assert.deepEqual(a.shadows, [], `${where}: shadows or glows`);
      assert.deepEqual(a.filters, [], `${where}: filters (drop-shadow glows)`);
      assert.deepEqual(a.goldBg, [], `${where}: solid gold behind something other than the main button`);
      assert.deepEqual(a.primaries.length, 1, `${where}: exactly one gold button: ${J(a.primaries)}`);
      // the active menu item is marked like DentFlow's own menu: a gold edge on the reading side
      const nav = await page.eval(`(() => { const n = document.querySelector('.fin-nav .nav.active'); if (!n) return null; const s = getComputedStyle(n); return { href: n.getAttribute('href'), start: s.direction === 'rtl' ? s.borderRightColor : s.borderLeftColor, dir: s.direction, n: document.querySelectorAll('.fin-nav .nav.active').length }; })()`);
      assert.ok(nav, `${where}: an active menu item`);
      assert.deepEqual([nav.href, nav.start, nav.dir, nav.n], [`#/finance/${sub}`, GOLD, lang === 'ar' ? 'rtl' : 'ltr', 1], `${where}: ${J(nav)}`);
      // panels are flat: 1px hairline, 8px corners
      const panels = await page.eval(`[...document.querySelectorAll('.fin .fp')].map((p) => { const s = getComputedStyle(p); return [s.borderTopWidth, s.borderTopColor, s.borderTopLeftRadius].join(' '); })`);
      for (const p of panels) assert.equal(p, '1px rgb(44, 41, 37) 8px', `${where}: panel border and corners`);
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ the new pieces
test('accounts are a plain table (number, name, balance); budgets use .progress; the board uses status badges', async () => {
  const page = await openApp('admin');
  try {
    for (const lang of ['ar', 'en']) {
      await openFinance(page, lang);
      const t = await page.eval(`(() => { const w = document.querySelector('.faccts .tbl-wrap'), tb = w && w.querySelector(':scope > table.tbl'); if (!tb) return null;
        return { head: [...tb.querySelectorAll('thead th')].map((th) => th.textContent.trim()), rows: [...tb.querySelectorAll('tbody tr')].map((r) => [...r.cells].map((c) => c.textContent.trim())),
          money: [...tb.querySelectorAll('tbody tr')].every((r) => !!r.cells[2].querySelector('.num') || r.cells[2].classList.contains('num')) }; })()`);
      assert.ok(t, `${lang}: the accounts table sits in .tbl-wrap`);
      assert.deepEqual(t.head, lang === 'ar' ? ['الرقم', 'الحساب', 'الرصيد'] : ['No.', 'Account', 'Balance']);
      assert.equal(t.rows.length, 4, J(t.rows));
      assert.deepEqual(t.rows.map((r) => r[0]), ['1232', '1231', '1221 · 1222', '2111 · 2112']);
      assert.deepEqual(t.rows.map((r) => r[1]), lang === 'ar' ? ['البنوك', 'الخزينة', 'مستحق من العملاء', 'مستحق للموردين'] : ['Bank', 'Cash box', 'Customers owe you', 'You owe suppliers']);
      // whole pounds, like every other figure on the overview (no masked card number, no .00)
      for (const r of t.rows) assert.match(r[2], /^-?\d{1,3}(,\d{3})*$/, `a plain whole-pound balance: ${J(r)}`);
      const statFmt = await page.eval(`[...document.querySelectorAll('.fstat-v .num, .fbig .num')].map((e) => e.textContent)`);
      for (const s of statFmt.filter((x) => !/[%—]/.test(x))) assert.match(s, /^-?\d{1,3}(,\d{3})*$/, `overview figure ${J(s)}`);
      // the change against the previous period keeps its sign on the left in Arabic too ("+171.2%", not "171.2%+")
      const deltas = await page.eval(`[...document.querySelectorAll('.fstats .fdelta')].map((e) => { const n = e.firstChild, a = document.createRange(), b = document.createRange(); a.setStart(n, 0); a.setEnd(n, 1); b.setStart(n, 1); b.setEnd(n, 2);
        return { text: e.textContent, dir: getComputedStyle(e).direction, signLeft: a.getBoundingClientRect().left < b.getBoundingClientRect().left }; })`);
      assert.ok(deltas.length >= 2, J(deltas));
      for (const d of deltas) { assert.match(d.text, /^[+−]\d+\.\d%$/, J(d)); assert.equal(d.dir, 'ltr', `${lang}: ${J(d)}`); assert.equal(d.signLeft, true, `${lang}: the sign sits left of the digits: ${J(d)}`); }
      assert.ok(t.money, 'balances are .num');
      assert.ok(!(await page.eval(`/····/.test(document.querySelector('.fin').innerText)`)), 'no masked card numbers');
      const bud = await page.eval(`[...document.querySelectorAll('.fbud .progress')].map((p) => { const i = p.querySelector(':scope > i'); return { fill: i ? getComputedStyle(i).backgroundColor : null, w: i ? i.getBoundingClientRect().width : 0, h: p.getBoundingClientRect().height }; })`);
      assert.ok(bud.length > 0, `${lang}: budget rows use .progress`);
      for (const b of bud) { assert.ok(b.fill && b.fill !== GOLD && b.fill !== 'rgba(0, 0, 0, 0)', J(b)); assert.ok(b.h >= 4 && b.h <= 8, J(b)); }
      assert.ok(bud.some((b) => b.w > 0), 'a used budget shows a visible fill');
      // "483,600 of 780,000" reads in order in both directions (each number is its own left-to-right island)
      const of = await page.eval(`(() => { const n = [...document.querySelector('.fbud .fbrow-bot > span').querySelectorAll('.num')].map((e) => e.getBoundingClientRect().left); return n; })()`);
      assert.equal(of.length, 2);
      assert.ok(lang === 'ar' ? of[0] > of[1] : of[0] < of[1], `${lang}: costs come first in reading order: ${J(of)}`);
      const chip = await page.eval(`(() => { const c = document.querySelector('.fhero .badge'); return c && { cls: c.className, text: c.textContent.trim() }; })()`);
      assert.ok(chip && /\bst-(done|problem)\b/.test(chip.cls) && chip.text.length > 1, `${lang}: profit / loss is a status badge with a word: ${J(chip)}`);

      await openFinance(page, lang, 'projects');
      const board = await page.eval(`[...document.querySelectorAll('.fpc')].map((c) => ({ badge: c.querySelector('.badge')?.className || '', word: c.querySelector('.badge')?.textContent.trim() || '', progress: c.querySelectorAll('.progress > i').length }))`);
      assert.ok(board.length >= 3, J(board));
      for (const b of board) { assert.match(b.badge, /\bbadge st-(brief|progress|waiting|done|problem)\b/, J(b)); assert.ok(b.word.length > 1, J(b)); assert.equal(b.progress, 1, J(b)); }
      assert.equal(await page.eval(`document.querySelectorAll('.fwarn, .fphase').length`), 0, 'no warning triangles or coloured phase dots');
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ the chart still works
test('chart: readable axes (F27 .fxaxis), bars and line in the gold colours, tooltips hide on leave and on scroll, ranges reload', async () => {
  const page = await openApp('admin');
  try {
    for (const lang of ['ar', 'en']) {
      await openFinance(page, lang);
      const axis = await page.eval(`[...document.querySelectorAll('.fxaxis span:not(.off) i, .fyaxis span')].map((e) => getComputedStyle(e).color)`);
      assert.ok(axis.length > 4, J(axis));
      for (const c of axis) assert.ok(contrastOnPanel(c) >= 4.5, `${lang}: axis text ${c} reads on the panel (${contrastOnPanel(c).toFixed(2)}:1)`);
      if (lang === 'ar') for (const t of await page.eval(`[...document.querySelectorAll('.fxaxis i')].map((i) => i.textContent)`)) assert.match(t, /^\d{1,2}\/\d{1,2}$/, `U6 label ${J(t)}`);
      const exp = await page.eval(`getComputedStyle(document.querySelector('.fchart .fb.exp')).backgroundColor`);
      assert.notEqual(exp, GOLD); assert.ok(!/gradient/.test(await page.eval(`getComputedStyle(document.querySelector('.fchart .fb.exp')).backgroundImage`)), 'expenses are not hatched');
      // tooltip: shows on hover, hides when the pointer leaves the chart and when the page scrolls
      const col = `document.querySelectorAll('.fchart .fcol')[3]`;
      await page.eval(`${col}.dispatchEvent(new MouseEvent('mouseenter'))`);
      assert.equal(await page.eval(`!!document.querySelector('.ftip.on')`), true, `${lang}: the tooltip shows`);
      const tip = await page.eval(`(() => { const s = getComputedStyle(document.querySelector('.ftip')); return { bg: s.backgroundColor, shadow: s.boxShadow, size: s.fontSize }; })()`);
      assert.deepEqual(tip, { bg: 'rgb(33, 31, 28)', shadow: 'none', size: '13px' }, `${lang}: a flat, raised tooltip`);
      await page.eval(`document.querySelector('.fchart').dispatchEvent(new MouseEvent('mouseleave'))`);
      assert.equal(await page.eval(`!!document.querySelector('.ftip.on')`), false, `${lang}: hidden on leave`);
      await page.eval(`${col}.dispatchEvent(new MouseEvent('mouseenter'))`);
      await page.eval(`window.dispatchEvent(new Event('scroll'))`);
      assert.equal(await page.eval(`!!document.querySelector('.ftip.on')`), false, `${lang}: hidden on scroll`);
      // line chart: a solid gold-coloured income line, a dashed muted expenses line (told apart without colour), no gradient fill, no glow;
      // the legend switches to the same solid / dashed lines
      await page.eval(`document.querySelector('[data-act=fin-chart][data-t=line]').click()`);
      await page.waitFor(`document.querySelector('.fchart').dataset.type === 'line' && !!document.querySelector('.fsvg path.ln.inc')`);
      const ln = await page.eval(`(() => { const p = document.querySelector('.fsvg path.ln.inc'), e = document.querySelector('.fsvg path.ln.exp'), lg = (k) => { const s = getComputedStyle(document.querySelector('.flegend-top .lg.' + k)); return [s.borderTopStyle, s.borderTopColor, s.height]; };
        return { inc: getComputedStyle(p).stroke, exp: getComputedStyle(e).stroke, incDash: getComputedStyle(p).strokeDasharray, expDash: getComputedStyle(e).strokeDasharray, glow: getComputedStyle(p).filter, grad: document.querySelectorAll('.fsvg linearGradient, .fsvg [fill^="url("]').length, on: document.querySelector('[data-act=fin-chart].on')?.dataset.t, lgInc: lg('inc'), lgExp: lg('exp') }; })()`);
      assert.deepEqual({ ...ln, expDash: ln.expDash !== 'none' }, { inc: GOLD, exp: 'rgb(163, 154, 140)', incDash: 'none', expDash: true, glow: 'none', grad: 0, on: 'line', lgInc: ['solid', GOLD, '2px'], lgExp: ['dashed', 'rgb(163, 154, 140)', '2px'] }, `${lang}: ${J(ln)}`);
      await page.eval(`document.querySelector('[data-act=fin-chart][data-t=bar]').click()`);
      assert.equal(await page.eval(`document.querySelector('.fchart').dataset.type`), 'bar');
      assert.equal(await page.eval(`getComputedStyle(document.querySelector('.flegend-top .lg.inc')).borderTopStyle`), 'none', `${lang}: back to solid swatches`);
      // a range change reloads the chart (4 weekly bars)
      await page.eval(`(() => { const s = document.querySelector('[data-fin-range]'); s.value = '4w'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.waitFor(`document.querySelectorAll('.fchart .fcol').length === 4`, 10000);
      await page.eval(`(() => { const s = document.querySelector('[data-fin-range]'); s.value = '12w'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.waitFor(`document.querySelectorAll('.fchart .fcol').length === 12`, 10000);
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// Task 28 (carried from Task 18): chart columns are named for screen readers, the chart's selects are labelled in the page's language,
// and recent entries show their dates as DD/MM/YYYY (Western digits, isolated left-to-right), like every accounting date.
test('chart columns carry the period and its totals; the selects are labelled in Arabic or English; recent-entry dates are DD/MM/YYYY', async () => {
  const page = await openApp('admin');
  try {
    for (const lang of ['ar', 'en']) {
      await openFinance(page, lang);
      const d = await page.eval(`(async () => { const r = await fetch('/api/fin/overview?range=12w&cost_center='); return r.json(); })()`);
      const cols = await page.eval(`[...document.querySelectorAll('.fchart .fcol')].map((c) => ({ label: c.getAttribute('aria-label') || '', role: c.getAttribute('role'), tab: c.tabIndex }))`);
      assert.equal(cols.length, d.series.length, J(cols));
      const money = (n) => Number(n).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const words = lang === 'ar' ? ['الإيرادات', 'المصروفات', 'الصافي'] : ['Income', 'Expenses', 'Net'];
      cols.forEach((c, i) => {
        const b = d.series[i];
        assert.equal(c.tab, 0, 'each column can be reached with Tab'); assert.equal(c.role, 'img', `a named graphic: ${J(c)}`);
        for (const w of words) assert.ok(c.label.includes(w), `${lang} column ${i}: ${J(c.label)} names ${w}`);
        for (const v of [b.income, b.expenses, b.net]) assert.ok(c.label.includes(money(v)), `${lang} column ${i}: ${J(c.label)} carries ${money(v)}`);
        assert.ok(!/[‎‏]/.test(c.label), 'no direction marks');
        assert.match(c.label, /\d{1,2}/, `${lang} column ${i}: the period is named: ${J(c.label)}`);
      });
      if (lang === 'ar') for (const c of cols) assert.ok(!/[A-Za-z]{3,}/.test(c.label), `an Arabic label: ${J(c.label)}`);
      const sel = await page.eval(`[...document.querySelectorAll('.fhero select')].map((s) => s.getAttribute('aria-label'))`);
      assert.deepEqual(sel, lang === 'ar' ? ['الفترة', 'مركز التكلفة'] : ['Period', 'Cost center'], `${lang}: ${J(sel)}`);
      const rec = await page.eval(`[...document.querySelectorAll('.frec .frow small')].map((s) => { const b = s.querySelector('bdi[dir=ltr]'); return { date: b ? b.textContent : null, text: s.textContent }; })`);
      assert.ok(rec.length > 0, 'recent entries are listed');
      for (const r of rec) assert.match(r.date || '', /^\d{2}\/\d{2}\/\d{4}$/, `${lang}: ${J(r)}`);
      assert.deepEqual(rec.map((r) => r.date), d.recent.slice(0, 5).map((x) => x.date.split('-').reverse().join('/')), `${lang}: the dates of the entries themselves`);
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ storage guarded, phones
test('Finance still opens when the browser refuses its stored settings (every localStorage access is guarded)', async () => {
  const page = await openApp('admin');
  try {
    await page.eval(`(() => { for (const k of ['getItem', 'setItem', 'removeItem']) { const real = Storage.prototype[k]; Storage.prototype[k] = function (key, ...rest) { if (String(key).startsWith('df_fin_')) throw new DOMException('blocked', 'SecurityError'); return real.call(this, key, ...rest); }; } })()`);
    await page.eval(`location.hash = '#/finance/overview'`);
    await page.waitFor(`!!document.querySelector('.fin') && document.querySelectorAll('.fchart .fcol').length > 0`, 10000);
    assert.equal(await page.eval(`document.documentElement.dataset.fin`), 'gold');
    await page.eval(`document.querySelector('[data-act=fin-lang][data-v=ar]').click()`);
    await page.settle();
    assert.equal(await page.eval(`!!document.querySelector('.fin')`), true, 'the language buttons do not break the page');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('phones (390): no sideways scroll; the menu shows its words; Back and the language switch are visible; stat tiles in two even columns', async () => {
  const page = await openApp('admin', { width: 390, height: 844, mobile: true });
  try {
    for (const lang of ['ar', 'en']) for (const sub of SUBS) {
      await openFinance(page, lang, sub);
      assert.equal(await noHorizontalScroll(page), true, `${lang} ${sub}: scrollWidth=${await page.eval('document.documentElement.scrollWidth')}`);
      const labels = await page.eval(`[...document.querySelectorAll('.fin-nav .nav')].map((n) => { const r = n.getBoundingClientRect(); return { t: n.textContent.trim(), w: r.width, inside: r.left >= -1 && r.right <= innerWidth + 1 }; })`);
      assert.equal(labels.length, 6);
      for (const l of labels) assert.ok(l.t.length > 1 && l.w > 0 && l.inside, `${lang} ${sub}: ${J(l)}`);
      // the way back to DentFlow and the language switch stay on screen (inside the window, not covered, not cut off)
      const foot = await page.eval(`[...document.querySelectorAll('.fin-back, .fin-toggle button')].map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e), x = r.left + r.width / 2, y = r.top + r.height / 2;
        e.scrollIntoView({ block: 'center' }); const q = e.getBoundingClientRect(), top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
        return { t: e.textContent.trim(), w: r.width, h: r.height, in: r.left >= -1 && r.right <= innerWidth + 1, vis: s.visibility === 'visible' && s.display !== 'none', hit: !!top && (e === top || e.contains(top)) }; })`);
      assert.equal(foot.length, 3, `${lang} ${sub}: Back plus two language buttons: ${J(foot)}`);
      for (const f of foot) assert.ok(f.t.length > 1 && f.w > 0 && f.h > 0 && f.in && f.vis && f.hit, `${lang} ${sub}: ${J(f)}`);
      await page.eval('scrollTo(0, 0)');
      if (sub === 'projects') {
        const tiles = await page.eval(`[...document.querySelectorAll('.fboard-top .fstat')].map((t) => Math.round(t.getBoundingClientRect().width))`);
        assert.equal(tiles.length, 4); assert.ok(Math.abs(tiles[0] - tiles[1]) <= 1 && tiles[0] < 200, J(tiles));
      }
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});
