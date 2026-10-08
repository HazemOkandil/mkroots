// The visual system as static rules (spec §5, §17.1, §17.5; global constraints "Visual system").
// Checks every public/css/*.css except signin.css (fixed sign-in artwork) and, until Task 18, finance.css.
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
const EXEMPT = new Set(['signin.css', 'finance.css']); // finance.css joins in Task 18
const SPLIT = ['tokens.css', 'components.css', 'shell.css', 'projects.css', 'accounting.css', 'finance.css', 'marketing.css', 'setup.css'];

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
  assert.deepEqual(links, SPLIT.map((f) => `/css/${f}`), 'index.html loads the stylesheets in this order');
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
  for (const f of fs.readdirSync(path.join(PUB, 'fonts'))) if (f.endsWith('.woff2')) assert.match(f, /-v\d+\.woff2$/, `${f}: a font name carries its version, so the year-long cache never serves an old file`);
  assert.equal(fs.readFileSync(path.join(PUB, 'fonts', 'ibm-plex-sans-var-latin-v1.woff2')).toString('latin1', 0, 4), 'wOF2');
  assert.match(fs.readFileSync(path.join(PUB, 'fonts', 'ofl.txt'), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.match(tokens, /body\s*\{[^}]*font-variant-numeric:\s*lining-nums tabular-nums;/);
  assert.match(tokens, /body\s*\{[^}]*font-family:\s*var\(--sans\);/);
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

test('no gradients, glow, serif, uppercase eyebrows, data: urls', () => {
  assert.ok(files.length >= 7, files.map((x) => x[0]).join(', '));
  for (const [f, css] of files) {
    const hit = (re) => { const m = re.exec(css); return m ? css.slice(Math.max(0, m.index - 60), m.index + 60) : null; };
    assert.equal(hit(/gradient\(|text-transform:\s*uppercase|Playfair|Cormorant|serif"|url\(\s*["']?data:/i), null, f);
    // (the brief's /box-shadow:\s*(?!none|0 0 0 \d+px)/ lets \s* match nothing and so flags every allowed value; the space goes inside the look-ahead)
    assert.equal(hit(/box-shadow:(?!\s*(?:none|0 0 0 \d+px))/), null, f);
    assert.equal(hit(/text-shadow:(?!\s*none)|drop-shadow\(/), null, f);
  }
});

test('F32: no --serif token, no var(--serif), Playfair or Cormorant anywhere in public/', () => {
  const all = publicText(); assert.ok(all.length > 20);
  for (const [f, t] of all) assert.doesNotMatch(t, /var\(--serif\)|--serif\s*:|Playfair|Cormorant/i, f);
  assert.match(tokens, /--sans:/);
  // every font-family in the checked CSS points at Plex through --sans, or inherits
  for (const [f, l] of decls('font-family')) assert.match(l, /^(var\(--sans\)|inherit|"IBM Plex Sans"|"IBM Plex Sans Arabic")$/, f);
});

test('the gold rule: var(--gold*) only on the main button, the active tab or menu item, focus rings and the logo', () => {
  // Allowed selectors. The "In progress" status keeps its own token (--st-progress-fg / --st-progress-bg), which this rule never touches.
  const ALLOW = /\.btn\.primary|\.tab\.active|\.nav\.active|:focus(-visible|-within)?\b|\.brand\b/;
  let uses = 0;
  for (const [f, css] of files) {
    if (f === 'tokens.css') continue; // where the tokens are defined
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/var\(--gold/.test(m[2])) continue;
      for (const sel of m[1].split(',').map((s) => s.trim())) { uses++; assert.match(sel, ALLOW, `${f}: "${sel}" uses gold`); }
    }
    assert.doesNotMatch(clean, /#(C9A46C|D3B07A|B8935C)\b/i, `${f}: gold written as a literal colour`);
  }
  assert.ok(uses >= 6, `found ${uses} allowed gold selectors`);
  assert.equal(tokenMap['st-progress-fg'], '#C9A46C', 'In progress keeps its own status token (a literal value, not var(--gold))');
  assert.doesNotMatch(tokenMap['st-progress-fg'] + tokenMap['st-progress-bg'], /var\(/);
  // the rule itself catches a gold text link, a gold utility and a gold unread bar, and lets a focus ring through
  assert.doesNotMatch('a', ALLOW); assert.doesNotMatch('.notif.unread', ALLOW); assert.doesNotMatch('.gold', ALLOW); assert.match('.input:focus', ALLOW);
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
