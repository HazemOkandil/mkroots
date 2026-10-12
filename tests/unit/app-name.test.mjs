// Task A11 (acceptance round 1, spec C12): the app is called Roots (it was DentFlow) everywhere people see it.
// Scanned: everything in public/ (code comments left out), the string literals and code of server.js and server-setup/*.js
// (comments left out), every line of the .bat files that is not a `rem` (echo, title, set /p prompts, the PowerShell messages,
// the lines written into the test-copy start files), and the .sh files' lines that are not comments.
// The technical names stay, so updates, the go-live tools and the 1.1 rollback keep working: folder and file names, dentflow.db,
// the cookies (dfsession…), the X-DentFlow header, DF_* variables, df_* storage keys and dentflow-1.2.0.zip. ALLOW lists every
// place the old word may still appear, with the reason; an entry that no longer matches anything fails too (no stale exemptions).
// Not scanned: reset-password.js (global constraint: it stays byte-for-byte unchanged), tools/dev (the builder's own scripts),
// the docs (README, the Guide, UPDATE-HOW-TO, release notes: Task A10) and the tests.
// Run: node --test tests/unit/app-name.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as format from '../../public/js/format.js';

const appTitle = (...a) => { assert.equal(typeof format.appTitle, 'function', 'format.js exports appTitle'); return format.appTitle(...a); };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OLD = /DentFlow/g;
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }

const blank = (s) => s.replace(/[^\n]/g, ' ');
// JavaScript with its comments blanked out (same length, same lines). Strings, template literals (nested too) and regular
// expressions are kept, so a "//" inside 'https://…' or a "/*" inside a regex never hides what follows.
export function jsWithoutComments(src) {
  let out = '', i = 0, mode = 'code', prev = '';
  const n = src.length, depth = []; // one open-brace counter per ${ … } we are inside
  const regexCanStart = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|void|delete|new|throw|yield|await)$/.test(out.trimEnd());
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (mode === 'tpl') {
      if (c === '\\') { out += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { mode = 'code'; prev = '`'; out += c; i++; continue; }
      if (c === '$' && d === '{') { depth.push(0); mode = 'code'; prev = '{'; out += '${'; i += 2; continue; }
      out += c; i++; continue;
    }
    if (c === '/' && d === '/') { let e = src.indexOf('\n', i); if (e < 0) e = n; out += blank(src.slice(i, e)); i = e; continue; }
    if (c === '/' && d === '*') { let e = src.indexOf('*/', i + 2); e = e < 0 ? n : e + 2; out += blank(src.slice(i, e)); i = e; continue; }
    if (c === "'" || c === '"') { let j = i + 1; while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1; out += src.slice(i, j + 1); i = j + 1; prev = c; continue; }
    if (c === '`') { mode = 'tpl'; out += c; i++; continue; }
    if (c === '/' && regexCanStart()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      out += src.slice(i, j + 1); i = j + 1; prev = ')'; continue;
    }
    if (depth.length && c === '{') depth[depth.length - 1]++;
    if (depth.length && c === '}') { if (depth[depth.length - 1] === 0) { depth.pop(); mode = 'tpl'; out += c; i++; continue; } depth[depth.length - 1]--; }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}
const cssWithoutComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, blank);
const markupWithoutComments = (s) => s.replace(/<!--[\s\S]*?-->/g, blank);
const batWithoutRem = (s) => s.split('\n').map((l) => (/^\s*@?(rem\b|::)/i.test(l) ? blank(l) : l)).join('\n');
const shWithoutComments = (s) => s.split('\n').map((l) => (/^\s*#/.test(l) ? blank(l) : l)).join('\n');

function visible(r) {
  const src = read(r);
  if (/\.(js|mjs)$/.test(r)) return jsWithoutComments(src);
  if (r.endsWith('.css')) return cssWithoutComments(src);
  if (/\.(html|svg)$/.test(r)) return markupWithoutComments(src);
  if (r.endsWith('.bat')) return batWithoutRem(src);
  if (r.endsWith('.sh')) return shWithoutComments(src);
  return src; // .webmanifest, .json, .txt: every word is shown
}

// What is scanned (see the header).
function scanned() {
  const pub = walk(path.join(ROOT, 'public')).map(rel).filter((f) => /\.(html|css|js|mjs|svg|json|webmanifest|txt)$/i.test(f));
  const inDir = (d, re) => fs.readdirSync(path.join(ROOT, d)).filter((f) => re.test(f)).map((f) => `${d}/${f}`);
  return [...pub, 'server.js', ...inDir('server-setup', /\.(js|sh)$/), ...inDir('tools', /\.bat$/), ...inDir('for-each-computer', /\.bat$/),
    'start.bat', 'install.bat', 'try-demo.bat', 'start.sh', 'install.sh', 'try-demo.sh'];
}

// Technical names that keep the old word on purpose. `in`: the files it may appear in. Each entry must still match.
const ALLOW = [
  { text: 'X-DentFlow', in: ['server.js', 'public/js/access.js', 'public/js/upload.js'], why: "the header that marks the server's own /api replies (spec 17.19); 1.1 and Stage 2 rely on it" },
  { text: "'DentFlow-backup'", in: ['server.js'], why: 'the folder inside the Setup → Backup folder; earlier backups and the restore steps use this name' },
  { text: 'C:\\DentFlow-backups', in: ['tools/backup-before-update.bat', 'tools/check-after-update.bat'], why: 'the go-live backup folder named in UPDATE-HOW-TO and the Guide' },
  { text: 'C:\\DentFlow-test', in: ['tools/make-test-copy.bat'], why: "the test copy's folder named in UPDATE-HOW-TO and the Guide" },
  { text: 'name=DentFlow', in: ['install.bat'], why: 'the Windows firewall rule that install.bat replaces; a new name would leave the old rule open beside it' },
  { text: "'\\DentFlow.lnk'", in: ['install.bat'], why: 'the start-at-sign-in shortcut; a new name would start the server twice on computers set up before' },
  { text: '%LOCALAPPDATA%\\MK Roots DentFlow', in: ['for-each-computer/add-dentflow-to-this-computer.bat'], why: 'the folder that holds the icon file on each computer' },
  { text: 'MK Roots DentFlow.lnk', in: ['for-each-computer/add-dentflow-to-this-computer.bat'], why: 'the old desktop shortcut, removed when the new Roots one is added' },
  { text: 'MK Roots DentFlow.url', in: ['for-each-computer/add-dentflow-to-this-computer.bat'], why: 'the old desktop shortcut (no Edge), removed when the new Roots one is added' },
];

function hits() {
  const out = [], used = new Set();
  for (const r of scanned()) {
    const text = visible(r), lines = read(r).split('\n');
    const covered = [];
    for (const a of ALLOW.filter((x) => x.in.includes(r))) {
      for (let k = text.indexOf(a.text); k >= 0; k = text.indexOf(a.text, k + 1)) { covered.push([k, k + a.text.length]); used.add(a); }
    }
    for (const m of text.matchAll(OLD)) {
      if (covered.some(([s, e]) => m.index >= s && m.index + m[0].length <= e)) continue;
      const line = text.slice(0, m.index).split('\n').length;
      out.push(`${r}:${line}: ${lines[line - 1].trim().slice(0, 160)}`);
    }
  }
  return { out, unused: ALLOW.filter((a) => !used.has(a)).map((a) => `${a.text} (${a.in.join(', ')})`) };
}

test('the comment stripper keeps strings, templates and regexes and drops only comments', () => {
  const src = [
    "const a = 'https://x.example/DentFlow'; // DentFlow in a comment",
    '/* DentFlow in a block */ const b = `x ${c ? `in ${d} DentFlow` : "/* not a comment */ DentFlow"} y`;',
    'const r = /\\/\\* DentFlow/g, q = a / 2 / 3; // DentFlow again',
    "const t = `${'}'} DentFlow`; /*",
    ' DentFlow */',
  ].join('\n');
  const v = jsWithoutComments(src);
  assert.equal(v.length, src.length, 'same length, so the line numbers stay');
  assert.deepEqual(v.split('\n').map((l) => (l.match(/DentFlow/g) || []).length), [1, 2, 1, 1, 0]);
  assert.match(v, /'https:\/\/x\.example\/DentFlow';\s+$/m);
  assert.equal(batWithoutRem('rem DentFlow\r\n  @REM DentFlow\r\necho DentFlow\r\n>>"%F%" echo rem DentFlow').match(/DentFlow/g).length, 2);
  assert.equal(shWithoutComments('# DentFlow\necho "DentFlow"').match(/DentFlow/g).length, 1);
});

test('no user-visible "DentFlow" in public/, server.js, server-setup or the start, install, demo and go-live scripts', () => {
  const { out } = hits();
  assert.deepEqual(out, [], `still says DentFlow where people see it:\n${out.join('\n')}`);
});

test('every allow-list entry still matches (no stale exemptions)', () => {
  assert.deepEqual(hits().unused, []);
});

test('the name people see is Roots: page title, installed-app name, sign-in heading and footer, the browser tab', () => {
  assert.match(read('public/index.html'), /<title>Roots · MK Roots<\/title>/);
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.name, 'Roots · MK Roots'); assert.equal(m.short_name, 'Roots');
  const shell = read('public/js/shell.js');
  assert.ok(shell.includes('>Sign in to Roots</h1>'), 'the sign-in heading');
  assert.ok(shell.includes('<span>Roots · <time class="si-clock-date"'), 'the footer stamp: Roots · <date> | <clock>');
  // the browser tab: "Roots · <company>" ("TEST · " in front on a test copy), never "MK Roots · Roots"
  assert.equal(appTitle('MK Roots'), 'Roots · MK Roots');
  assert.equal(appTitle('Acme Dental'), 'Roots · Acme Dental');
  assert.equal(appTitle('MK Roots', true), 'TEST · Roots · MK Roots');
  for (const n of ['', '  ', 'Roots', ' roots ', undefined]) assert.equal(appTitle(n), 'Roots', JSON.stringify(n));
  assert.ok(read('public/js/core.js').includes('document.title = appTitle(S.branding.name, S.test)'), 'loadBranding uses it');
  assert.ok(read('server.js').includes('console.log(`  Roots ${APP_VERSION} is running.`);'), 'the start-up line');
});

test('the technical names stay (updates, the go-live tools, 1.1 and the rollback depend on them)', () => {
  const s = read('server.js');
  for (const t of ["res.setHeader('X-DentFlow', '1')", "path.join(DATA_DIR, 'dentflow.db')", "path.join(DATA_DIR, 'dentflow-data.txt')", "'dfsession'", "'dfsession_demo'", "'__Host-dfsession'", "'DentFlow-backup'"]) assert.ok(s.includes(t), `server.js keeps ${t}`);
  assert.ok(read('public/js/access.js').includes("res.headers.get('X-DentFlow') === '1'"));
  assert.ok(read('tools/dev/make-package.ps1').includes('dentflow-'), 'the package is still dentflow-<version>.zip');
  for (const f of ['tools/backup-before-update.bat', 'tools/check-after-update.bat']) assert.ok(read(f).includes('set "DF_BACKUP_ROOT=C:\\DentFlow-backups"'), f);
  assert.ok(read('tools/make-test-copy.bat').includes('set "DF_TEST_ROOT=C:\\DentFlow-test"'));
  assert.ok(fs.existsSync(path.join(ROOT, 'for-each-computer', 'add-dentflow-to-this-computer.bat')) && fs.existsSync(path.join(ROOT, 'for-each-computer', 'dentflow.ico')), 'file names are unchanged');
});
