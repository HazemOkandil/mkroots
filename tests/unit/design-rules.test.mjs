// The visual system as static rules (spec §5, §17.1, §17.5; global constraints "Visual system").
// Checks every public/css/*.css except signin.css (fixed sign-in artwork); finance.css is checked like the rest since Task 18.
// Run: node --test tests/unit/design-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { icon } from '../../public/js/format.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUB = path.join(ROOT, 'public'), CSS = path.join(PUB, 'css');
const EXEMPT = new Set(['signin.css']);
const SPLIT = ['tokens.css', 'components.css', 'shell.css', 'projects.css', 'accounting.css', 'finance.css', 'marketing.css', 'tasks.css', 'setup.css', 'installation.css', 'background.css'];

const readCss = (f) => fs.readFileSync(path.join(CSS, f), 'utf8');
const cssNames = fs.existsSync(CSS) ? fs.readdirSync(CSS).filter((f) => f.endsWith('.css')) : [];
const files = cssNames.filter((f) => !EXEMPT.has(f)).map((f) => [f, readCss(f)]);
const tokens = cssNames.includes('tokens.css') ? readCss('tokens.css') : '';
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }
const publicText = () => walk(PUB).filter((f) => /\.(html|css|js|mjs|svg|json|webmanifest|txt)$/i.test(f)).map((f) => [path.relative(ROOT, f), fs.readFileSync(f, 'utf8')]);

const TOKENS = {
  page: '#141312', panel: '#1B1A18', raised: '#211F1C', hairline: '#2C2925', 'line-strong': '#3A352E', text: '#ECE6DC', muted: '#A39A8C',
  gold: '#C9A46C', 'gold-hover': '#D3B07A', 'gold-press': '#B8935C',
  'fs-12': '12px', 'fs-13': '13px', 'fs-14': '14px', 'fs-16': '16px', 'fs-20': '20px', 'fs-28': '28px', 'fw-regular': '400', 'fw-strong': '600',
  'sp-4': '4px', 'sp-8': '8px', 'sp-12': '12px', 'sp-16': '16px', 'sp-24': '24px', 'sp-32': '32px',
  radius: '8px', 'dur-fast': '150ms', dur: '200ms',
  sans: '"IBM Plex Sans", "IBM Plex Sans Arabic", system-ui, sans-serif',
};
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Declarations as [where, value]. A comment that starts with "off-scale:" stays in the value as OFF-SCALE (an
// explained exception to the spacing scale); every other comment is removed first.
const OFF = 'OFF-SCALE';
function declsOf(css) {
  const clean = css.replace(/@font-face\s*\{[^}]*\}/g, ' ').replace(/\/\*\s*off-scale:[\s\S]*?\*\//g, ` ${OFF} `).replace(/\/\*[\s\S]*?\*\//g, ' ');
  return [...clean.matchAll(/(?:^|[{;])\s*(-?-?[a-z][a-z0-9-]*)\s*:\s*([^;{}]*?)\s*(?=[;}])/g)].map((m) => [m[1], m[2].replace(/\s*!important$/, '').trim()]);
}
function decls(prop) {
  const match = typeof prop === 'string' ? (p) => p === prop : (p) => prop.test(p);
  return files.flatMap(([f, css]) => declsOf(css).filter(([p]) => match(p)).map(([p, v]) => [`${f}: ${p}`, v]));
}
const SCALE = '(?:4|8|12|16|24|32)';
const PART = new RegExp(`^(?:0|auto|inherit|-?${SCALE}px|var\\(--sp-${SCALE}\\))$`);
const onScale = (v) => v.split(/\s+/).every((p) => PART.test(p));

// colours
const tokenMap = Object.fromEntries([...tokens.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const fg = (s) => tokenMap[`st-${s}-fg`] || '';
const bg = (s) => tokenMap[`st-${s}-bg`] || '';
function rgba(c) {
  const h = /^#([0-9a-f]{6})$/i.exec(c);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)).concat(1);
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(c);
  if (!m) throw new Error(`not a colour: "${c}"`);
  return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
}
const alpha = (c) => rgba(c)[3];
const over = (top, base) => { const t = rgba(top), b = rgba(base); return t.slice(0, 3).map((x, i) => x * t[3] + b[i] * (1 - t[3])).concat(1); };
const lum = (c) => { const [r, g, b] = (Array.isArray(c) ? c : rgba(c)).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('the CSS is split into the area files; the old stylesheets are gone', () => {
  for (const f of SPLIT) assert.ok(cssNames.includes(f), `public/css/${f} exists`);
  for (const f of ['app.css', 'finance.css']) assert.ok(!fs.existsSync(path.join(PUB, f)), `public/${f} is deleted`);
  const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(links, [...SPLIT, 'signin.css'].map((f) => `/css/${f}`), 'index.html loads the stylesheets in this order (the sign-in artwork last)');
  assert.ok(html.includes('<link rel="preload" href="/fonts/ibm-plex-sans-var-latin-v1.woff2" as="font" type="font/woff2" crossorigin>'), 'the Latin font is preloaded');
  assert.equal((html.match(/rel="preload"[^>]*as="font"/g) || []).length, 1, 'only the Latin font is preloaded');
  assert.doesNotMatch(html, /fonts\.googleapis|fonts\.gstatic|rel="preconnect"/);
  // the module graph is preloaded, so the browser fetches every module at once instead of one import level at a time
  const preloaded = [...html.matchAll(/<link rel="modulepreload" href="\/js\/([a-z0-9-]+\.js)">/g)].map((m) => m[1]).sort();
  const modules = fs.readdirSync(path.join(PUB, 'js')).filter((f) => f.endsWith('.js') && f !== 'boot-guard.js' && f !== 'signin.js').sort();
  assert.deepEqual(preloaded, modules);
});

test('tokens are exact', () => { for (const [k, v] of Object.entries(TOKENS)) assert.match(tokens, new RegExp(`--${reEsc(k)}:\\s*${reEsc(v)};`, 'i'), `--${k}`); });

test('@font-face: Plex Sans variable Latin and Plex Sans Arabic 400/600, swap, Arabic range; lining tabular figures', () => {
  const faces = [...tokens.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const latin = faces.filter((f) => /font-family:\s*"IBM Plex Sans";/.test(f));
  assert.equal(latin.length, 1, 'one IBM Plex Sans face');
  assert.match(latin[0], /src:\s*url\("\/fonts\/ibm-plex-sans-var-latin-v1\.woff2"\)\s*format\("woff2"\);/);
  assert.match(latin[0], /font-weight:\s*100 700;/); assert.match(latin[0], /font-display:\s*swap;/); assert.match(latin[0], /unicode-range:\s*U\+0000/);
  assert.doesNotMatch(latin[0], /U\+06/, 'the Latin face never claims Arabic letters');
  const arabic = faces.filter((f) => /font-family:\s*"IBM Plex Sans Arabic";/.test(f));
  assert.deepEqual(arabic.map((f) => /font-weight:\s*(\d+);/.exec(f)?.[1]).sort(), ['400', '600']);
  for (const f of arabic) {
    const w = /font-weight:\s*(\d+);/.exec(f)[1];
    assert.match(f, new RegExp(`src:\\s*url\\("/fonts/ibm-plex-sans-arabic-${w}-v1\\.woff2"\\)\\s*format\\("woff2"\\);`));
    assert.match(f, /unicode-range:\s*U\+0600-06FF, U\+0750-077F, U\+08A0-08FF, U\+FB50-FDFF, U\+FE70-FEFF;/); assert.match(f, /font-display:\s*swap;/);
  }
  for (const f of ['ibm-plex-sans-var-latin-v1.woff2', 'ibm-plex-sans-arabic-400-v1.woff2', 'ibm-plex-sans-arabic-600-v1.woff2', 'ofl.txt']) assert.ok(fs.existsSync(path.join(PUB, 'fonts', f)), `public/fonts/${f}`);
  for (const f of fs.readdirSync(path.join(PUB, 'fonts'))) if (/\.(woff2|ttf)$/.test(f)) assert.match(f, /-v\d+\.(woff2|ttf)$/, `${f}: a font name carries its version, so the year-long cache never serves an old file`);
  assert.equal(fs.readFileSync(path.join(PUB, 'fonts', 'ibm-plex-sans-var-latin-v1.woff2')).toString('latin1', 0, 4), 'wOF2');
  assert.match(fs.readFileSync(path.join(PUB, 'fonts', 'ofl.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(tokens, /body\s*\{[^}]*font-variant-numeric:\s*lining-nums tabular-nums;/);
  assert.match(tokens, /body\s*\{[^}]*font-family:\s*var\(--sans\);/);
});

// C1 (Task A6): the two handwriting fonts of the typed signature, self-hosted beside IBM Plex with their licences. Each claims only its
// own script (unicode-range), so a Latin name never borrows Aref Ruqaa's Latin letters and the Arabic file is only fetched for Arabic letters.
test('@font-face: the handwriting fonts for typed signatures (Dancing Script for Latin, Aref Ruqaa for Arabic)', () => {
  const faces = [...tokens.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const latin = faces.filter((f) => /font-family:\s*"Dancing Script";/.test(f)), arabic = faces.filter((f) => /font-family:\s*"Aref Ruqaa";/.test(f));
  assert.equal(latin.length, 1, 'one Dancing Script face'); assert.equal(arabic.length, 1, 'one Aref Ruqaa face');
  assert.match(latin[0], /src:\s*url\("\/fonts\/dancing-script-var-v1\.ttf"\)\s*format\("truetype"\);/);
  assert.match(latin[0], /font-weight:\s*400 700;/);
  assert.doesNotMatch(latin[0], /U\+06/, 'the Latin handwriting never claims Arabic letters');
  assert.match(arabic[0], /src:\s*url\("\/fonts\/aref-ruqaa-400-v1\.ttf"\)\s*format\("truetype"\);/);
  assert.match(arabic[0], /font-weight:\s*400;/);
  assert.match(arabic[0], /unicode-range:\s*U\+0020, U\+0028-0029, U\+0600-06FF, U\+0750-077F, U\+08A0-08FF, U\+FB50-FDFF, U\+FE70-FEFF;/, 'Aref Ruqaa for Arabic letters, plus the space and brackets an Arabic name uses (M4)');
  for (const f of [latin[0], arabic[0]]) assert.match(f, /font-display:\s*swap;/);
  for (const [font, licence] of [['dancing-script-var-v1.ttf', 'dancing-script-ofl.txt'], ['aref-ruqaa-400-v1.ttf', 'aref-ruqaa-ofl.txt']]) {
    assert.equal(fs.readFileSync(path.join(PUB, 'fonts', font)).toString('hex', 0, 4), '00010000', `${font} is a TrueType font`);
    assert.match(fs.readFileSync(path.join(PUB, 'fonts', licence), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/, licence);
  }
  assert.match(tokens, /--hand-latin:\s*"Dancing Script", "Aref Ruqaa", var\(--sans\);/);
  assert.match(tokens, /--hand-arabic:\s*"Aref Ruqaa", "Dancing Script", var\(--sans\);/);
  assert.doesNotMatch(fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'), /dancing|aref/i, 'never preloaded: only the signature form uses them');
});

test('only the six type sizes and two weights', () => {
  const sizes = decls('font-size'), weights = decls('font-weight');
  assert.ok(sizes.length > 40 && weights.length > 10, `found ${sizes.length} sizes, ${weights.length} weights`);
  for (const [f, l] of sizes) assert.match(l, /^var\(--fs-(12|13|14|16|20|28)\)$|^(12|13|14|16|20|28)px$|^inherit$/, f);
  for (const [f, l] of weights) assert.match(l, /^(400|600|var\(--fw-(regular|strong)\)|inherit)$/, f);
  for (const [f, l] of decls('font')) {
    for (const m of l.matchAll(/(\d+(?:\.\d+)?)px/g)) assert.ok(['12', '13', '14', '16', '20', '28'].includes(m[1]), `${f}: ${l}`);
    for (const m of l.matchAll(/(?:^|\s)([1-9]00)(?=\s)/g)) assert.ok(['400', '600'].includes(m[1]), `${f}: ${l}`);
    assert.doesNotMatch(l, /var\(--fw-(?!regular|strong)/, `${f}: ${l}`);
  }
});

test('spacing on the scale', () => {
  const sp = decls(/^(margin|padding|gap)/);
  assert.ok(sp.length > 100, `found ${sp.length} spacing declarations`);
  for (const [f, l] of sp) assert.ok(onScale(l) || l.includes(OFF), `${f}: ${l}`);
  assert.equal(onScale('0 var(--sp-16) 4px'), true); assert.equal(onScale('10px 18px'), false); assert.equal(onScale('-4px auto'), true);
});

// C6 (acceptance round 1, Task A9): the background the owner picked, option B "Warm light", is the one exception to "no gradients". Its soft
// edges are a radial gradient (the broad field) and the linear-gradient masks of the six window panes, painted once and never blurred. The
// allow-list is as narrow as it can be: only in background.css, only in a background or mask-image declaration, and only in a rule whose every
// selector styles a part of the .app-bg layer. A gradient anywhere else, in background.css or in any other file, still fails.
// Fix round 1 (M2): no "+" or "~" (a sibling of the layer is real UI), and a rule whose leading text holds ";" or "@" (an @-statement or a
// stray semicolon glued in front, which would hide a selector) gets no exception. The decision is made on the raw leading text.
const BG_FILE = 'background.css';
const BG_GRADIENT_PROPS = /^(?:background|background-image|mask-image|-webkit-mask-image)$/;
const bgLayerSel = (s) => /^\.app-bg(?:$|[\s.:[>])/.test(s) && !/[+~]/.test(s);
function withoutBgGradients(f, css) {
  if (f !== BG_FILE) return css;
  return [...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, prelude, body]) => {
    const sels = prelude.split(',').map((s) => s.trim()).filter(Boolean);
    const layerOnly = !/[;@]/.test(prelude) && sels.length && sels.every(bgLayerSel);
    const keep = layerOnly ? body.split(';').filter((d) => !(BG_GRADIENT_PROPS.test(d.split(':')[0].trim()) && /gradient\(/.test(d))).join(';') : body;
    return `${prelude} {${keep}}`;
  }).join('\n');
}

test('no gradients, glow, serif, uppercase eyebrows, data: urls', () => {
  assert.ok(files.length >= 7, files.map((x) => x[0]).join(', '));
  for (const [f, raw] of files) {
    const css = withoutBgGradients(f, raw);
    const hit = (re) => { const m = re.exec(css); return m ? css.slice(Math.max(0, m.index - 60), m.index + 60) : null; };
    assert.equal(hit(/gradient\(|text-transform:\s*uppercase|Playfair|Cormorant|serif"|url\(\s*["']?data:/i), null, f);
    // (the brief's /box-shadow:\s*(?!none|0 0 0 \d+px)/ lets \s* match nothing and so flags every allowed value; the space goes inside the look-ahead)
    assert.equal(hit(/box-shadow:(?!\s*(?:none|0 0 0 \d+px))/), null, f);
    assert.equal(hit(/text-shadow:(?!\s*none)|drop-shadow\(/), null, f);
  }
});

// C6 (Task A9): the background layer itself. Faint (gold-like light only at low strength), muted text still AA where both lights peak on the
// same spot (the preview measured 4.7:1), only transform and opacity animated, no blur or backdrop-filter, never in the way of a click.
test('C6 background: faint, AA for muted text at the brightest spot, transform and opacity only, no blur', () => {
  const css = files.find(([f]) => f === BG_FILE)?.[1];
  assert.ok(css, `public/css/${BG_FILE} exists and is checked`);
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const rgbVar = (name) => { const m = new RegExp(`--${name}:\\s*(\\d+),\\s*(\\d+),\\s*(\\d+);`).exec(clean); assert.ok(m, `--${name} is an "r, g, b" triplet`); return [+m[1], +m[2], +m[3]]; };
  const warm = rgbVar('warm'), umber = rgbVar('umber');
  // every strength the two lights are painted with: rgba(var(--warm|--umber), a) and the panes' --a
  const alphas = (name) => [...clean.matchAll(new RegExp(`rgba\\(var\\(--${name}\\),\\s*(?:var\\(--a,\\s*)?([\\d.]+)`, 'g'))].map((m) => +m[1]);
  const paneA = [...clean.matchAll(/--a:\s*([\d.]+)/g)].map((m) => +m[1]);
  const warmMax = Math.max(...alphas('warm'), ...paneA), umberMax = Math.max(...alphas('umber'));
  assert.ok(alphas('warm').length >= 1 && paneA.length === 6 && alphas('umber').length >= 5, `found warm ${alphas('warm')} panes ${paneA} umber ${alphas('umber')}`);
  // the window light is gold-like (within 30 of #C9A46C): allowed only at very low strength
  assert.ok(Math.hypot(...warm.map((x, i) => x - GOLDS[0][i])) <= 30, 'the window light is the warm, gold-like one');
  assert.ok(warmMax <= 0.12, `the window light is at most 12% strong (${warmMax})`);
  assert.ok(umberMax <= 0.13, `the umber field is at most 13% strong (${umberMax})`);
  // worst case: both lights at full strength on the same pixel of the page
  const peak = over(`rgba(${warm.join(', ')}, ${warmMax})`, `rgb(${over(`rgba(${umber.join(', ')}, ${umberMax})`, TOKENS.page).slice(0, 3).map((x) => x.toFixed(3)).join(', ')})`);
  const c = contrast(TOKENS.muted, peak);
  assert.ok(c >= 4.7, `muted text on the brightest background pixel: ${c.toFixed(2)}:1 (the preview measured 4.7:1)`);
  assert.ok(contrast(TOKENS.text, peak) >= 7, 'body text is far above that');
  // only transform and opacity move; nothing blurs; the reduced-motion reset in components.css is not overridden (no !important)
  const frames = [...clean.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];
  assert.ok(frames.length >= 4, `found ${frames.length} keyframes`);
  for (const [, name, body] of frames) for (const [p] of declsOf(body)) assert.match(p, /^(transform|opacity)$/, `@keyframes ${name} animates ${p}`);
  assert.doesNotMatch(clean, /backdrop-filter|(?:^|[\s;{])filter\s*:|blur\(/, 'no blur and no backdrop-filter');
  assert.doesNotMatch(clean, /!important/, 'prefers-reduced-motion (components.css) still stops it');
  assert.match(clean, /\.app-bg\s*\{[^}]*pointer-events:\s*none/, 'never in the way of a click');
  assert.match(clean, /\.app-bg\s*\{[^}]*position:\s*fixed/);
  // the two drifts and the two breaths of the preview: 96 s and 120 s, 27 s and 19 s
  for (const s of ['96s', '120s', '27s', '19s']) assert.match(clean, new RegExp(`animation:[^;]*\\b${s}\\b`), `a ${s} cycle`);
  // the allow-list above lets nothing else through
  assert.match(withoutBgGradients(BG_FILE, '.x { background: linear-gradient(red, blue); }'), /gradient\(/, 'a gradient outside the layer is still caught');
  assert.match(withoutBgGradients(BG_FILE, '.app-bg .field { color: red; border-image: linear-gradient(red, blue) 1; }'), /gradient\(/, 'another property is still caught');
  assert.doesNotMatch(withoutBgGradients(BG_FILE, '.app-bg .field { background: radial-gradient(red, blue); }'), /gradient\(/);
  assert.match(withoutBgGradients('shell.css', '.app-bg .field { background: radial-gradient(red, blue); }'), /gradient\(/, 'only in background.css');
  // fix round 1, M2 (the review's probes): a sibling of the layer is real UI, and a rule glued to an @-statement or a stray ";" hides a selector
  assert.match(withoutBgGradients(BG_FILE, '.app-bg ~ #app .card { background: linear-gradient(red, blue); }'), /gradient\(/, '"~" is still caught');
  assert.match(withoutBgGradients(BG_FILE, '.app-bg + .toast { background-image: linear-gradient(red, blue); }'), /gradient\(/, '"+" is still caught');
  assert.match(withoutBgGradients(BG_FILE, '@layer base; .card, .app-bg .x { background: linear-gradient(red, blue); }'), /gradient\(/, 'an @-statement in front is still caught');
  assert.match(withoutBgGradients(BG_FILE, '.a { color: red }; .app-bg .x { background: linear-gradient(red, blue); }'), /gradient\(/, 'a stray ";" in front is still caught');
  assert.match(withoutBgGradients(BG_FILE, '.app-bg-foo .x { background: linear-gradient(red, blue); }'), /gradient\(/, 'a look-alike class is still caught');
  assert.match(withoutBgGradients(BG_FILE, 'body .app-bg { background: linear-gradient(red, blue); }'), /gradient\(/, 'the layer must lead the selector');
  assert.doesNotMatch(withoutBgGradients(BG_FILE, '@media (max-width: 760px) { .app-bg > .x { mask-image: linear-gradient(red, blue); } }'), /gradient\(/, 'a media query around the layer is fine');
  // the layer's class is made only by background.js and styled only by background.css
  for (const f of fs.readdirSync(path.join(PUB, 'js'))) if (f !== 'background.js') assert.doesNotMatch(fs.readFileSync(path.join(PUB, 'js', f), 'utf8'), /app-bg/, `${f} names the background layer`);
  for (const [f, c] of files) if (f !== BG_FILE) assert.doesNotMatch(c, /app-bg/, `${f} styles the background layer`);
});

test('F32: no --serif token, no var(--serif), Playfair or Cormorant anywhere in public/', () => {
  const all = publicText(); assert.ok(all.length > 20);
  for (const [f, t] of all) assert.doesNotMatch(t, /var\(--serif\)|--serif\s*:|Playfair|Cormorant/i, f);
  assert.match(tokens, /--sans:/);
  // every font-family in the checked CSS points at Plex through --sans, or inherits; the handwriting (C1) only on the typed signature's name
  for (const [f, l] of decls('font-family')) assert.match(l, /^(var\(--sans\)|inherit|"IBM Plex Sans"|"IBM Plex Sans Arabic"|var\(--hand-(latin|arabic)\))$/, f);
  let hand = 0;
  for (const [f, css] of files) for (const { sels, body } of rulesOf(css)) if (/var\(--hand-/.test(body)) for (const sel of sels) { hand++; assert.match(subjectOf(sel), /^\.sig-name(\.ar)?$/, `${f}: "${sel}" uses a handwriting font`); }
  assert.ok(hand >= 2, `found ${hand} handwriting selectors`);
});

// The gold rule, anchored per selector (Task 17): what decides is the element the rule styles (the last compound of the
// selector), not a class somewhere in front of it. Allowed: the main button (and its hover, pressed and focus states), the
// active tab, the active menu item, a focus ring (the subject itself carries :focus, :focus-visible or :focus-within) and the
// MK Roots logo (anything inside .brand). --on-gold is the text on the gold button and nothing else.
const subjectOf = (sel) => sel.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean).pop() || '';
function goldAllowed(sel) {
  const subj = subjectOf(sel), parts = sel.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean);
  if (/^\.btn\.primary(?::(?:hover|active|focus|focus-visible|disabled))*$/.test(subj)) return true;
  if (/^\.tab\.active$/.test(subj) || /^\.nav\.active$/.test(subj)) return true;
  if (/:focus(?:-visible|-within)?(?![\w-])/.test(subj)) return true;
  return parts.some((p) => /^\.brand(?![\w-])/.test(p));
}
const onGoldAllowed = (sel) => /^\.btn\.primary(?::(?:hover|active|focus|focus-visible|disabled))*$/.test(subjectOf(sel));
const GOLDS = ['#C9A46C', '#D3B07A', '#B8935C'].map((h) => rgba(h));
// a literal colour within 30 (RGB distance; the amber of "waiting" is 36 away and stays allowed) of one of the three golds: #C9A46C, rgb(201,164,108), rgba(203,166,110,.5), #cba66e …
// and (fix round 1, M3) a custom property holding a bare "r, g, b" triplet, used as rgb(var(--x)) or rgba(var(--x), a): --x: 201, 164, 108
function nearGold(text) {
  const hits = [];
  for (const m of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b|rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})|--[\w-]+:\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\b/gi)) {
    let c;
    if (m[1]) { const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1]; c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); } else if (m[2] !== undefined) c = [+m[2], +m[3], +m[4]]; else c = [+m[5], +m[6], +m[7]];
    if (GOLDS.some((g) => Math.hypot(g[0] - c[0], g[1] - c[1], g[2] - c[2]) <= 30)) hits.push(m[0]);
  }
  return hits;
}
const rulesOf = (css) => [...css.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sels: m[1].split(',').map((s) => s.trim()).filter((s) => s && !s.startsWith('@')), body: m[2] }));

test('the gold rule: var(--gold*) only on the main button, the active tab or menu item, focus rings and the logo (anchored per selector)', () => {
  let uses = 0, onGold = 0;
  for (const [f, css] of files) {
    if (f === 'tokens.css') continue; // where the tokens are defined
    for (const { sels, body } of rulesOf(css)) {
      if (/var\(--gold/.test(body)) for (const sel of sels) { uses++; assert.ok(goldAllowed(sel), `${f}: "${sel}" uses gold`); }
      if (/var\(--on-gold\)/.test(body)) for (const sel of sels) { onGold++; assert.ok(onGoldAllowed(sel), `${f}: "${sel}" uses --on-gold, the text colour of the gold button`); }
    }
    // the one exemption: the window light of the C6 background (--warm in background.css), capped at 12 % by the C6 test
    const scanned = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    assert.deepEqual(nearGold(f === BG_FILE ? scanned.replace(/--warm:\s*\d{1,3},\s*\d{1,3},\s*\d{1,3};/, '') : scanned), [], `${f}: gold (or a near-gold) written as a literal colour`);
  }
  assert.ok(uses >= 6, `found ${uses} allowed gold selectors`); assert.ok(onGold >= 1, 'the main button uses --on-gold');
  // tokens.css: the only literal golds are the three gold tokens and the "In progress" status, which keeps its own token
  const literal = nearGold(tokens.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--(gold|gold-hover|gold-press|st-progress-fg|st-progress-bg):[^;]+;/g, ''));
  assert.deepEqual(literal, [], 'tokens.css: no other gold-like token');
  assert.equal(tokenMap['st-progress-fg'], '#C9A46C', 'In progress keeps its own status token (a literal value, not var(--gold))');
  assert.doesNotMatch(tokenMap['st-progress-fg'] + tokenMap['st-progress-bg'], /var\(/);
  // the rule itself: a gold text link, a gold utility, a gold unread bar, something INSIDE the main button or an active tab,
  // and a near-gold literal are caught; focus rings, the button's states and the logo pass
  for (const s of ['a', '.notif.unread', '.gold', '.btn.primary .count', '.tab.active .count', '.tabs .tab.active span', '.btn.primary:hover > i', '.nav.active .dot', '.x:focus .y']) assert.equal(goldAllowed(s), false, s);
  for (const s of ['.btn.primary', '.btn.primary:hover', '.tab.active', '.drawer .tab.active', '.nav.active', '.input:focus', ':focus-visible', '.card:focus-visible', '.brand .mk']) assert.equal(goldAllowed(s), true, s);
  assert.equal(onGoldAllowed('.badge'), false); assert.equal(onGoldAllowed('.btn.primary'), true);
  assert.deepEqual(nearGold('a { color: rgba(201, 164, 108, .3); b: #cba66e; c: #c9a46c; d: #A39A8C; e: rgb(27,26,24) }'), ['rgba(201, 164, 108', '#cba66e', '#c9a46c']);
  // fix round 1, M3: a bare "r, g, b" custom property (used as rgb(var(--x)) or rgba(var(--x), a)) is a colour too
  assert.deepEqual(nearGold('.x { --x: 201, 164, 108; --y:203,166,110; --z: 163, 154, 140; color: rgb(var(--x)); }'), ['--x: 201, 164, 108', '--y:203,166,110']);
  assert.deepEqual(nearGold(files.find(([f]) => f === BG_FILE)[1]), ['--warm: 214, 172, 112'], 'the scan sees the window light; only --warm in background.css is exempt (the C6 test caps it at 12 %)');
});

// Task 18 fix: --st-progress-fg is the gold itself (#C9A46C), kept as its own token for the "In progress" status. It may only
// colour that status (the badge, the phase chip, the accepted request, the current step, the chosen urgency) and the Finance
// chart's income series (bar, legend swatch, line, point); anywhere else it would be gold by another name.
function progressFgAllowed(sel, file) {
  const subj = subjectOf(sel);
  if (/^\.(?:badge\.st-progress|status\.accepted|phase\.in_progress|step\.current)$/.test(subj)) return true;
  if (/^\.urgency-pick button\.on$/.test(sel.trim())) return true;
  return file === 'finance.css' && /^\.(?:fb|lg|ln|dot)\.inc$/.test(subj);
}
test('the gold rule has no back door: var(--st-progress-fg) only on the In progress status and the Finance income series', () => {
  let uses = 0;
  for (const [f, css] of files) {
    if (f === 'tokens.css') continue;
    for (const { sels, body } of rulesOf(css)) if (/var\(--st-progress-fg\)/.test(body)) for (const sel of sels) { uses++; assert.ok(progressFgAllowed(sel, f), `${f}: "${sel}" uses --st-progress-fg (the gold)`); }
  }
  assert.ok(uses >= 8, `found ${uses} uses`);
  for (const f of fs.readdirSync(path.join(PUB, 'js')).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(path.join(PUB, 'js', f), 'utf8'), /var\(--st-progress-fg\)/, `${f}: page code writes the gold through the status token`);
  // the rule itself
  for (const [s, f] of [['.badge.st-progress', 'components.css'], ['.status.accepted', 'components.css'], ['.phase.in_progress', 'projects.css'], ['.drawer .step.current', 'projects.css'], ['.urgency-pick button.on', 'components.css'],
    ['.fb.inc', 'finance.css'], ['.fsvg .ln.inc', 'finance.css'], ['.fhero[data-chart="line"] .flegend-top .lg.inc', 'finance.css'], ['.fsvg .dot.inc', 'finance.css']]) assert.equal(progressFgAllowed(s, f), true, `${s} in ${f}`);
  for (const [s, f] of [['a', 'components.css'], ['.notif.unread', 'shell.css'], ['.badge.st-progress .count', 'components.css'], ['button.on', 'components.css'], ['.tab.active', 'components.css'],
    ['.fb.inc', 'projects.css'], ['.fb.inc .x', 'finance.css'], ['.fin-queue b', 'finance.css'], ['.fb.exp', 'finance.css']]) assert.equal(progressFgAllowed(s, f), false, `${s} in ${f}`);
});

// Task 17: page code writes no gold and no fixed spacing or type inline. An inline style="" in public/js only carries a value
// computed from data (a width in %, a department colour, a position), never margin, padding, gap or font. finance.js is checked too (Task 18).
// The sign-in artwork's markup (shell.js, between the SIGNIN-TEMPLATE markers) is exempt like signin.css: its brass gradient stops are
// near-gold by design. check-assets keeps that region free of style= and on…= instead.
const jsFilesChecked = () => fs.readdirSync(path.join(PUB, 'js')).filter((f) => f.endsWith('.js') && f !== 'format.js');
const withoutSigninArt = (src) => src.replace(/\/\* SIGNIN-TEMPLATE-START \*\/[\s\S]*?\/\* SIGNIN-TEMPLATE-END \*\//, '');
function inlineStyles(src) {
  return [...src.matchAll(/\bstyle=(["'])((?:(?!\1)[^\n])*?)\1/g)].map((m) => m[2]);
}
test('inline styles in public/js: data-driven values only; no spacing, type or gold', () => {
  let n = 0;
  for (const f of jsFilesChecked()) {
    const src = fs.readFileSync(path.join(PUB, 'js', f), 'utf8');
    assert.doesNotMatch(src, /var\(--gold|var\(--on-gold\)/, `${f}: gold written by page code`);
    assert.deepEqual(nearGold(withoutSigninArt(src)), [], `${f}: a gold-like colour literal`);
    for (const st of inlineStyles(src)) {
      for (const decl of st.split(';').map((x) => x.trim()).filter(Boolean)) {
        n++;
        const prop = decl.split(':')[0].trim();
        assert.doesNotMatch(prop, /^(margin|padding|gap|font|line-height|letter-spacing|color|max-width|min-width|height|align-self|justify-content|overflow)/, `${f}: style="${st}" sets ${prop} inline (use a class)`);
        assert.ok(decl.includes('${'), `${f}: style="${st}": "${decl}" is a fixed value (use a class)`);
      }
    }
  }
  assert.ok(n >= 10, `checked ${n} inline declarations`);
  assert.deepEqual(inlineStyles('<i style="width:${p}%"></i><b style=\'--c:${c}\'>'), ['width:${p}%', '--c:${c}']);
});

test('every data table sits in its own sideways-scrolling wrapper (U8, ruling F12); money never breaks', () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(PUB, 'js')).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(PUB, 'js', f), 'utf8');
    for (const m of src.matchAll(/<table class="tbl/g)) {
      n++;
      const before = src.slice(Math.max(0, m.index - 160), m.index);
      assert.match(before, /<div class="[^"]*\b(tbl-wrap|jwrap)\b[^"]*">\s*$/, `${f}: a table.tbl not directly inside .tbl-wrap: …${before.slice(-80)}`);
    }
  }
  assert.ok(n >= 9, `found ${n} tables`);
  const all = files.map(([, c]) => c).join('\n');
  assert.match(all, /\.tbl-wrap\s*\{[^}]*overflow-x:\s*auto/);
  assert.match(all, /\.num\s*\{[^}]*white-space:\s*nowrap[^}]*\}/); assert.match(all, /\.num\s*\{[^}]*overflow-wrap:\s*normal/);
});

test('links are underlined in muted; the active tab keeps the weight of the others (no layout jump)', () => {
  const comp = files.find(([f]) => f === 'components.css')[1];
  assert.match(comp, /a:not\(\[class\]\)\s*\{[^}]*text-decoration-color:\s*var\(--muted\)/);
  for (const [f, css] of files) for (const { sels, body } of rulesOf(css)) {
    if (sels.some((s) => /\.tab\.active/.test(s))) assert.doesNotMatch(body, /font-weight/, `${f}: ${sels.join(', ')} changes the weight`);
  }
});

test('every var(--x) the app CSS uses is defined (no 1.1 names left behind)', () => {
  const defined = new Set(files.flatMap(([, css]) => [...css.matchAll(/(?:^|[{;\s])--([a-z0-9-]+)\s*:/g)].map((m) => m[1])));
  const RUNTIME = new Set(['c']); // set per element from page code (the department colour)
  for (const [f, css] of files) for (const m of css.matchAll(/var\(--([a-z0-9-]+)/g)) assert.ok(defined.has(m[1]) || RUNTIME.has(m[1]), `${f}: var(--${m[1]}) is not defined`);
});

test('badge text passes AA on panel and In progress is a tint', () => {
  for (const s of ['brief', 'progress', 'waiting', 'done', 'problem']) assert.ok(contrast(fg(s), over(bg(s), '#1B1A18')) >= 4.5, `${s}: ${fg(s)} on ${bg(s)} = ${contrast(fg(s), over(bg(s), '#1B1A18')).toFixed(2)}`);
  assert.equal(fg('progress').toUpperCase(), '#C9A46C');
  assert.ok(alpha(bg('progress')) <= 0.2);
  assert.ok(contrast(TOKENS.text, TOKENS.panel) >= 7 && contrast(TOKENS.muted, TOKENS.panel) >= 4.5, 'text and muted text read on the panel');
});

test('directional icons mirror under [dir="rtl"]; icons are sized by .i', () => {
  const all = files.map(([, c]) => c).join('\n');
  assert.match(all, /\[dir="rtl"\] \.i\.dir[^{]*\{[^}]*transform:\s*scaleX\(-1\)/);
  assert.match(all, /(^|\})\s*\.i\s*\{[^}]*width:/m);
});

test('icon() renders the sprite reference', () => {
  assert.equal(icon('x'), '<svg class="i" aria-hidden="true"><use href="/icons.svg#i-x"/></svg>');
  assert.equal(icon('arrow-left', { dir: true }), '<svg class="i dir" aria-hidden="true"><use href="/icons.svg#i-arrow-left"/></svg>');
  const sprite = fs.readFileSync(path.join(PUB, 'icons.svg'), 'utf8');
  assert.ok(sprite.startsWith('<!-- Lucide icons (ISC licence) https://lucide.dev — subset for DentFlow -->'));
  const ids = [...sprite.matchAll(/<symbol id="(i-[a-z0-9-]+)" viewBox="0 0 24 24"/g)].map((m) => m[1]);
  for (const id of ['i-menu', 'i-x', 'i-bell', 'i-arrow-left', 'i-arrow-right', 'i-chevron-left', 'i-chevron-right', 'i-download', 'i-upload', 'i-trash', 'i-plus', 'i-check', 'i-alert', 'i-eye', 'i-eye-off', 'i-search', 'i-file', 'i-image', 'i-video', 'i-external']) assert.ok(ids.includes(id), id);
  assert.equal(new Set(ids).size, ids.length, 'no id twice');
});

test('no ☰ ✕ → ← text symbols printed by public/js', () => {
  for (const f of fs.readdirSync(path.join(PUB, 'js')).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(PUB, 'js', f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'); // comments may still use arrows
    assert.doesNotMatch(src, /[☰✕→←]/, f);
  }
});

test('check-assets: no Google or 1.1 fonts in public/, and every #i-<name> exists in icons.svg', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-design-'));
  try {
    const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    fs.mkdirSync(path.join(tmp, 'server-setup'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'server-setup', 'check-assets.js'), path.join(tmp, 'server-setup', 'check-assets.js'));
    put('server.js', "const APP_VERSION = '1.2.0';\nconst MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };\n");
    put('public/index.html', '<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope"><script type="module" src="/js/core.js"></script>');
    put('public/css/a.css', '.x { font-family: "Tajawal"; } .y { background: url(https://fonts.gstatic.com/x.woff2); } .z { mask: url(/icons.svg#i-nope); }');
    put('public/js/core.js', "export const APP_VERSION = '1.2.0';\nconst a = icon('x'), b = icon('missing-one', { dir: true }); const c = '<use href=\"/icons.svg#i-ghost\"/>'; // Playfair\n");
    put('public/icons.svg', '<svg xmlns="http://www.w3.org/2000/svg"><symbol id="i-x" viewBox="0 0 24 24"/></svg>');
    const r = spawnSync(process.execPath, [path.join(tmp, 'server-setup', 'check-assets.js')], { cwd: tmp, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    const has = (re) => assert.ok(lines.some((l) => re.test(l)), `expected a line matching ${re}:\n${r.stdout}`);
    has(/^ASSET PROBLEM: public\/index\.html: mentions "fonts\.googleapis"/);
    has(/^ASSET PROBLEM: public\/index\.html: mentions "Manrope"/);
    has(/^ASSET PROBLEM: public\/css\/a\.css: mentions "Tajawal"/);
    has(/^ASSET PROBLEM: public\/css\/a\.css: mentions "fonts\.gstatic"/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: mentions "Playfair"/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: icon "i-missing-one" is not in icons\.svg/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: icon "i-ghost" is not in icons\.svg/);
    has(/^ASSET PROBLEM: public\/css\/a\.css: icon "i-nope" is not in icons\.svg/);
    assert.ok(!lines.some((l) => /"i-x"/.test(l)), 'an icon that exists is fine');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
