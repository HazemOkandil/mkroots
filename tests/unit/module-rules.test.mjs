// Static rules for the ES module split (spec 17.2, rulings F7 and F8). Run: node --test tests/unit/module-rules.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUB = path.join(ROOT, 'public'), JS = path.join(PUB, 'js');
// The area modules (F7). signin.js (decorative, loaded with a guarded dynamic import), access.js and background.js (C6; both wired through
// HOOKS from main.js) are not areas.
const AREA = ['shell', 'notifications', 'overview', 'dept', 'projects', 'requests', 'accounting', 'finance', 'marketing', 'setup', 'upload'].map((m) => `./${m}.js`);
const NOT_FROM_CORE = [...AREA, './signin.js', './access.js', './background.js'];

const jsFiles = () => fs.readdirSync(JS).filter((f) => f.endsWith('.js'));
const read = (f) => fs.readFileSync(path.join(JS, f), 'utf8');
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }

// Import specifiers of one module: static (import … from, import '…', export … from) and dynamic (import('…')).
function imports(src) {
  const stat = [...src.matchAll(/^\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/gm)].map((m) => m[2]);
  const dyn = [...src.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]*)\1\s*\)/g)].map((m) => m[2]);
  return { stat, dyn, all: [...stat, ...dyn] };
}

// The literal text of every template string in a source file (the parts outside ${…}), found by a small tokenizer
// that skips comments, quoted strings and regular-expression literals.
function templateTexts(src) {
  const out = []; let i = 0;
  const regexCanStart = (j) => { let k = j - 1; while (k >= 0 && /\s/.test(src[k])) k--; if (k < 0) return true; if ('(,=:[!&|?{};+-*%<>~^'.includes(src[k])) return true; const w = /([A-Za-z_$][\w$]*)$/.exec(src.slice(Math.max(0, k - 10), k + 1)); return !!w && ['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'new'].includes(w[1]); };
  const skipQuoted = (q) => { i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; } i++; };
  const skipRegex = () => { i++; let cls = false; while (i < src.length) { const c = src[i]; if (c === '\\') { i += 2; continue; } if (c === '[') cls = true; else if (c === ']') cls = false; else if (c === '/' && !cls) break; i++; } i++; while (/[a-z]/i.test(src[i] || '')) i++; };
  // reads code until the closing brace at depth 0 (inside ${…}) or the end of the file
  const code = (inExpr) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i], n = src[i + 1];
      if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2); i = i < 0 ? src.length : i + 2; continue; }
      if (c === "'" || c === '"') { skipQuoted(c); continue; }
      if (c === '/' && regexCanStart(i)) { skipRegex(); continue; }
      if (c === '`') { template(); continue; }
      if (c === '{') depth++;
      if (c === '}') { if (inExpr && depth === 0) { i++; return; } depth--; }
      i++;
    }
  };
  const template = () => {
    i++; let text = '';
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { text += src[i] + (src[i + 1] || ''); i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; text += '${…}'; code(true); continue; }
      text += src[i]; i++;
    }
    i++; out.push(text);
  };
  code(false);
  return out;
}

test('the template-string scanner finds handlers inside templates and ignores the code around them', () => {
  const sample = "const a = '`'; const r = /[`'\"]/g; // `on`\nconst t = `<input onchange=\"x()\">${b ? `<i onclick='y'>` : ''}`; el.onclick = () => 1;";
  const found = templateTexts(sample);
  assert.equal(found.length, 2, JSON.stringify(found));
  assert.ok(found.some((t) => /\bon[a-z]+=/.test(t) && t.includes('onchange')));
  assert.ok(found.some((t) => t.includes("onclick='y'")));
});

test('every import specifier is relative, lower-case kebab-case and ends in .js', () => {
  const files = jsFiles(); assert.ok(files.length >= 14, 'public/js holds the module files: ' + files.join(', '));
  let n = 0;
  for (const f of files) for (const s of imports(read(f)).all) { n++; assert.match(s, /^\.\/[a-z0-9-]+\.js$/, `${f} imports ${s}`); assert.ok(fs.existsSync(path.join(JS, s.slice(2))), `${f} imports ${s}, which exists`); }
  assert.ok(n >= 20, `found ${n} import specifiers`);
});

test('core.js and format.js import no area module; core only ever imports signin.js dynamically', () => {
  const core = imports(read('core.js')), fmt = imports(read('format.js'));
  for (const s of core.stat) assert.ok(!NOT_FROM_CORE.includes(s), `core.js imports ${s}`);
  for (const s of core.dyn) assert.equal(s, './signin.js', `core.js may only import('./signin.js'), not ${s}`);
  assert.ok(core.stat.includes('./format.js'), 'core.js uses the pure helpers from format.js');
  assert.deepEqual(fmt.all, [], 'format.js imports nothing');
});

test('core.js, format.js and accounting.js export the names later tasks build on', () => {
  const exported = (f) => new Set([...read(f).matchAll(/^export\s+(?:async\s+)?(?:const|function|let)\s+([\w$]+)/gm)].map((m) => m[1]));
  const want = {
    'core.js': ['APP_VERSION', 'S', 'VIEWS', 'ACT', 'FORM', 'UI', 'HOOKS', 'api', '$', '$$', 'toast', 'modal', 'closeModal', 'closeDrawer', 'confirmModal', 'after', 'reload', 'render', 'renderView', 'go', 'refreshNote', 'busyEditing', 'isOversight', 'seesOv', 'isAdmin', 'modsOf', 'deptOf', 'TAB_ORDER', 'MODULE_INFO', 'boot'],
    'format.js': ['esc', 'safeHref', 'sigSrc', 'localDate', 'fmtDate', 'fmtDayTime', 'ago', 'fmtSize', 'ext', 'fmtMoney', 'accDate', 'stripBidi', 'pickLang', 'progressLine', 'PHASES', 'phaseLabel', 'URGENCY', 'ROLE', 'STATUS', 'ACTION', 'urgencyMeter'],
    'accounting.js': ['AR', 'AR_EN', 'L', 'rtl', 'accLang'],
  };
  for (const [f, names] of Object.entries(want)) { const have = exported(f); for (const n of names) assert.ok(have.has(n), `${f} exports ${n}`); }
  assert.match(read('core.js'), /export const APP_VERSION = '1\.2\.0';/);
  assert.match(read('core.js'), /window\.DF_BOOTED = true/, 'boot() tells the boot guard the modules started');
});

test('dead code is gone (final review M6): format.js cssUrl (1.1 login.jpg) and the synchronous verifyPassword in server.js', () => {
  assert.doesNotMatch(read('format.js'), /\bcssUrl\b/, 'format.js no longer has cssUrl');
  for (const f of jsFiles()) assert.doesNotMatch(read(f), /\bcssUrl\b/, `${f} does not use cssUrl`);
  const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.equal((server.match(/\bverifyPassword\b(?!Async)/g) || []).length, 0, 'server.js has only verifyPasswordAsync');
  assert.ok(server.includes('const verifyPasswordAsync = async'), 'the async check the sign-in uses is still there');
  assert.ok(server.includes('const hashPassword = (pw)'), 'the synchronous hashPassword stays for start-up seeding');
});

test('main.js imports core.js first, then every area module, and starts the app', () => {
  const src = read('main.js'), m = imports(src);
  assert.equal(m.stat[0], './core.js');
  for (const a of AREA) assert.ok(m.stat.includes(a), `main.js imports ${a}`);
  assert.match(src, /\bboot\(\)/);
});

test('no module reassigns an imported binding (shared state lives on S)', () => {
  let names = 0;
  for (const f of jsFiles()) {
    const src = read(f);
    for (const m of src.matchAll(/^\s*import\s*\{([^}]*)\}\s*from/gm)) {
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/).pop(); if (!name) continue; names++;
        const re = new RegExp(`(?<![\\w$.-])${name.replace(/\$/g, '\\$')}\\s*(?:=(?![=>])|\\+\\+|--|[-+*/|&]=)`);
        assert.doesNotMatch(src, re, `${f} assigns to the imported ${name}`);
      }
    }
  }
  assert.ok(names > 60, `checked ${names} imported names`);
  assert.match('x; S = {}', new RegExp('(?<![\\w$.])S\\s*(?:=(?![=>])|\\+\\+|--|[-+*/|&]=)'), 'the rule itself catches a reassignment');
});

test('no ?v= anywhere in public/', () => {
  const text = walk(PUB).filter((f) => /\.(html|js|css|json|webmanifest|svg|txt)$/.test(f));
  assert.ok(text.length >= 15);
  for (const f of text) assert.ok(!fs.readFileSync(f, 'utf8').includes('?v='), `${path.relative(ROOT, f)} contains ?v=`);
});

test('no inline on*= event handler inside a template string in public/js', () => {
  let n = 0;
  for (const f of jsFiles()) for (const t of templateTexts(read(f))) { n++; const m = /\bon[a-z]+=/.exec(t); assert.equal(m, null, `${f}: ${m && t.slice(Math.max(0, m.index - 40), m.index + 40)}`); }
  assert.ok(n > 200, `scanned ${n} template strings`);
});

test('lastUnread lives on S (S.lastUnread), never as a loose variable', () => {
  let n = 0;
  for (const f of jsFiles()) {
    const src = read(f);
    for (const m of src.matchAll(/lastUnread/g)) {
      n++;
      const line = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      const declared = f === 'core.js' && /^export const S = \{/.test(line) && src.slice(m.index, m.index + 12) === 'lastUnread: '; // its starting value in the S declaration
      assert.ok(declared || src.slice(m.index - 2, m.index) === 'S.', `${f}: ${src.slice(m.index - 30, m.index + 20)}`);
    }
  }
  assert.ok(n >= 5, `S.lastUnread is used (${n} places)`);
});

test('format.js references no document or window', () => {
  const src = read('format.js');
  // the globals themselves (document., window[…], typeof window…); the word "document" inside a label such as 'uploaded document' is fine
  assert.doesNotMatch(src, /\b(?:document|window|globalThis|self)\s*[.[]/);
  assert.doesNotMatch(src, /\btypeof\s+(?:document|window)\b/);
  assert.match('x = document.title', /\b(?:document|window|globalThis|self)\s*[.[]/, 'the rule itself catches a use');
  assert.ok(src.length > 2000);
});

test('check-assets finds wrong case, missing files, missing MIME types, inline code and a version mismatch', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-assets-'));
  try {
    const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    fs.mkdirSync(path.join(tmp, 'server-setup'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'server-setup', 'check-assets.js'), path.join(tmp, 'server-setup', 'check-assets.js'));
    put('server.js', "const APP_VERSION = '1.2.0';\nconst MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',\n  '.png': 'image/png', '.webmanifest': 'application/manifest+json' };\n");
    put('public/logo.png', 'png');
    put('public/index.html', '<!doctype html><link rel="stylesheet" href="https://fonts.example/x.css"><link rel="stylesheet" href="/app.css"><link rel="manifest" href="manifest.webmanifest">\n<body onload="go()"><img src="Logo.png"><a href="#/x">x</a><a href="/api/me">me</a><style>b{}</style><script>alert(1)</script><script type="module" src="/js/core.js"></script>');
    put('public/app.css', "a { background: url('nope.png'); } b { background: url(data:image/png;base64,AAAA); }");
    put('public/manifest.webmanifest', JSON.stringify({ start_url: '/', icons: [{ src: 'logo.png' }, { src: 'icon-9.png' }] }));
    put('public/js/core.js', "import { x } from './missing.js';\nexport const APP_VERSION = '1.1.9';\nconst a = `<img src=\"${x}\">`; import('./Other.js');\n");
    put('public/js/other.js', 'export {};');
    put('public/notes.zzz', 'no type');
    const r = spawnSync(process.execPath, [path.join(tmp, 'server-setup', 'check-assets.js')], { cwd: tmp, encoding: 'utf8' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.trim().split(/\r?\n/);
    for (const l of lines) assert.match(l, /^ASSET PROBLEM: \S+: /);
    const has = (re) => assert.ok(lines.some((l) => re.test(l)), `expected a line matching ${re}:\n${r.stdout}`);
    has(/^ASSET PROBLEM: public\/index\.html: "Logo\.png" does not match/);
    has(/^ASSET PROBLEM: public\/app\.css: "nope\.png" does not match/);
    has(/^ASSET PROBLEM: public\/manifest\.webmanifest: "icon-9\.png" does not match/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: "\.\/missing\.js" does not match/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: "\.\/Other\.js" does not match/);
    has(/^ASSET PROBLEM: public\/notes\.zzz: no MIME type for "\.zzz"/);
    has(/^ASSET PROBLEM: public\/index\.html: has an inline <script>/);
    has(/^ASSET PROBLEM: public\/index\.html: has an inline <style>/);
    has(/^ASSET PROBLEM: public\/index\.html: has an inline onload= handler/);
    has(/^ASSET PROBLEM: public\/js\/core\.js: APP_VERSION 1\.1\.9 differs from server\.js \(1\.2\.0\)/);
    assert.ok(!lines.some((l) => /fonts\.example|api\/me|#\/x|data:|\$\{|"logo\.png"|"\/js\/core\.js"|"\/app\.css"/.test(l)), 'other sites, /api/, #, data:, ${…} and existing files are not reported:\n' + r.stdout);
    assert.equal(lines.length, 10, r.stdout);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('node server-setup/check-assets.js exits 0', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server-setup', 'check-assets.js')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stdout || '') + (r.stderr || ''));
});

// A10 (A8 review N1): a comment never starts on the same line as the code it follows a closing brace or bracket of ("}// The …"): it reads
// as part of that block. Comments go on their own line or after a space.
test('no comment is glued to a closing brace, bracket or semicolon in public/js and server.js', () => {
  const glued = [];
  for (const [name, src] of [...jsFiles().map((f) => [`public/js/${f}`, read(f)]), ['server.js', fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8')]]) {
    src.split(/\r?\n/).forEach((line, i) => { if (/[}\]);]\/\/(?!\/)/.test(line) && !/['"`].*[}\]);]\/\/.*['"`]/.test(line)) glued.push(`${name}:${i + 1}: ${line.trim().slice(0, 80)}`); });
  }
  assert.deepEqual(glued, []);
});