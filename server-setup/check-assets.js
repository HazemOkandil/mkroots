#!/usr/bin/env node
'use strict';
// check-assets: the release check for the files in public/ (spec 17.1, 17.4, 17.22). Version 1.
//
//   node server-setup/check-assets.js
//
// Prints one line per problem, "ASSET PROBLEM: <file>: <reason>", and exits 1. Exits 0 when everything is in order.
// It checks that:
//  * every href=, src=, url(), import … from, import() and manifest "src" in public/ points at a file that exists with
//    exactly that name (letter case included, as on a Linux server). Not checked: other sites (http:, https:, //),
//    /api/ routes, data:, blob:, mailto:, # links, addresses built in code (they contain ${…}) and app addresses
//    without a file extension (the server answers those with index.html);
//  * every file in public/ has a MIME type in the server's list (read from the MIME object in server.js, never copied);
//  * index.html has no inline <script>, <style> or on…= handler;
//  * the sign-in template region in public/js/shell.js has no style= attribute and no on…= handler;
//  * no text file in public/ mentions Google Fonts or the 1.1 fonts (Manrope, Tajawal, Playfair, Cormorant);
//  * public/fonts holds exactly the fonts on the font list (FONTS below), each a real WOFF2 or TrueType file with its licence;
//  * every icon('name') / #i-name used in public/js and public/css is a symbol in public/icons.svg;
//  * APP_VERSION is the same in public/js/core.js and server.js.
// Release rules for the whole repository:
//  * .sh files contain no \r, and every line of a .bat file ends in CRLF;
//  * .gitattributes (required when .git exists) has "* text=auto eol=lf" and "*.bat text eol=crlf";
//  * tools/dev/make-package.ps1 leaves out data, data-*, tests, dist, .git, .superpowers, .claude, docs\superpowers,
//    node_modules, tools\dev and docs\release\1.2.0-checksum.txt (the package's own checksum),
//    and no script that goes into the package imports a file that is left out.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const problems = [];
const problem = (file, reason) => problems.push(`ASSET PROBLEM: ${file}: ${reason}`);
const rel = (abs) => path.relative(ROOT, abs).split(path.sep).join('/');

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }

// The MIME list, parsed out of the server.js source (server.js starts the server, so it cannot be required).
function mimeExtensions() {
  const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const m = /const MIME = \{([\s\S]*?)\};/.exec(src);
  if (!m) { problem('server.js', 'the MIME object (const MIME = { … };) was not found'); return new Set(); }
  return new Set([...m[1].matchAll(/'(\.[a-z0-9]+)'\s*:/g)].map((x) => x[1]));
}

// true when `abs` names an existing file, every path part matching a readdirSync name exactly
function existsExactly(abs) {
  const parts = path.relative(PUB, abs).split(path.sep);
  if (parts[0] === '..' || path.isAbsolute(parts[0])) return false;
  let dir = PUB;
  for (let i = 0; i < parts.length; i++) {
    let names; try { names = fs.readdirSync(dir); } catch { return false; }
    if (!names.includes(parts[i])) return false;
    dir = path.join(dir, parts[i]);
  }
  try { return fs.statSync(dir).isFile(); } catch { return false; }
}

let checked = 0;
// value: the reference as written. base: the folder a relative reference starts from. route: true where an extension-less address is an app page.
function checkRef(file, value, base, { route = true } = {}) {
  const v = String(value).trim();
  if (!v || v.includes('${') || /^(https?:|\/\/|data:|blob:|mailto:|#)/i.test(v) || v.startsWith('/api/')) return;
  const clean = v.split('#')[0].split('?')[0];
  if (!clean) return;
  if (route && !path.posix.extname(clean)) return; // an app address (#-less routes and "/" are answered with index.html)
  let decoded; try { decoded = decodeURIComponent(clean); } catch { problem(rel(file), `"${v}" is not a valid address`); return; }
  const abs = decoded.startsWith('/') ? path.join(PUB, ...decoded.split('/').filter(Boolean)) : path.join(base, ...decoded.split('/'));
  checked++;
  if (!existsExactly(abs)) problem(rel(file), `"${v}" does not match a file in public/ (names must match exactly, letter case included)`);
}

const files = walk(PUB);
const mime = mimeExtensions();
for (const f of files) {
  const ext = path.extname(f).toLowerCase();
  if (!mime.has(ext)) problem(rel(f), `no MIME type for "${ext || '(no extension)'}" in server.js`);
}

for (const f of files) {
  const ext = path.extname(f).toLowerCase();
  if (!['.html', '.css', '.js', '.mjs', '.svg', '.webmanifest', '.json'].includes(ext)) continue;
  const text = fs.readFileSync(f, 'utf8');
  const dir = path.dirname(f);
  if (ext === '.webmanifest' || ext === '.json') {
    let data; try { data = JSON.parse(text); } catch { problem(rel(f), 'is not valid JSON'); continue; }
    const visit = (o) => { if (Array.isArray(o)) o.forEach(visit); else if (o && typeof o === 'object') for (const [k, val] of Object.entries(o)) { if (k === 'src' && typeof val === 'string') checkRef(f, val, PUB, { route: false }); else visit(val); } };
    if (ext === '.webmanifest') visit(data);
    continue;
  }
  // markup attributes: in HTML and SVG files relative to the file; inside JavaScript the markup lands in the page, so relative to the site root
  for (const m of text.matchAll(/\b(?:href|src)\s*=\s*(["'])(.*?)\1/g)) checkRef(f, m[2], ext === '.js' || ext === '.mjs' ? PUB : dir);
  if (ext === '.css' || ext === '.html' || ext === '.svg') for (const m of text.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) checkRef(f, m[2], dir, { route: false });
  if (ext === '.js' || ext === '.mjs') {
    for (const m of text.matchAll(/^\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/gm)) checkRef(f, m[2], dir, { route: false });
    for (const m of text.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]*)\1\s*\)/g)) checkRef(f, m[2], dir, { route: false });
  }
}

// index.html: nothing inline (a strict Content-Security-Policy must work unchanged)
const indexFile = path.join(PUB, 'index.html');
if (!fs.existsSync(indexFile)) problem('public/index.html', 'is missing');
else {
  const html = fs.readFileSync(indexFile, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\bsrc\s*=/.test(m[1])) problem('public/index.html', 'has an inline <script> (scripts must be files)');
    else if (m[2].trim()) problem('public/index.html', 'has code inside a <script src> tag');
  }
  if (/<style\b/i.test(html)) problem('public/index.html', 'has an inline <style> (styles must be files)');
  for (const m of html.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) problem('public/index.html', `has an inline ${m[1]}= handler`);
}

// The sign-in templates (public/js/shell.js, between /* SIGNIN-TEMPLATE-START */ and /* SIGNIN-TEMPLATE-END */): no style=""
// and no on…= handler in their markup, so Stage 2's strict Content-Security-Policy works there unchanged (spec 17.3).
const shellFile = path.join(PUB, 'js', 'shell.js');
if (fs.existsSync(shellFile)) {
  const src = fs.readFileSync(shellFile, 'utf8');
  const a = src.indexOf('/* SIGNIN-TEMPLATE-START */'), b = src.indexOf('/* SIGNIN-TEMPLATE-END */');
  if (a < 0 || b < a) problem('public/js/shell.js', 'the sign-in template markers /* SIGNIN-TEMPLATE-START */ … /* SIGNIN-TEMPLATE-END */ are missing');
  else {
    const region = src.slice(a, b);
    if (/<[a-z][^>]*?\sstyle\s*=/i.test(region)) problem('public/js/shell.js', 'the sign-in template has a style= attribute (use a class in signin.css)');
    for (const m of region.matchAll(/<[a-z][^>]*?\s(on[a-z]+)\s*=/gi)) problem('public/js/shell.js', `the sign-in template has an ${m[1]}= handler`);
  }
}

// Fonts: everything comes from DentFlow itself (IBM Plex, spec 17.5). No Google Fonts and none of the 1.1 font names, in any text file.
const OLD_FONTS = ['Manrope', 'Tajawal', 'Playfair', 'Cormorant', 'fonts.googleapis', 'fonts.gstatic'];
const TEXT_EXT = ['.html', '.css', '.js', '.mjs', '.svg', '.json', '.webmanifest', '.txt'];
for (const f of files) {
  if (!TEXT_EXT.includes(path.extname(f).toLowerCase())) continue;
  const text = fs.readFileSync(f, 'utf8');
  for (const name of OLD_FONTS) if (text.includes(name)) problem(rel(f), `mentions "${name}" (fonts come only from public/fonts: IBM Plex Sans, IBM Plex Sans Arabic, and Dancing Script and Aref Ruqaa for typed signatures)`);
}

// The font list: public/fonts holds exactly these files. Each font is a real font file (its first bytes: "wOF2" for WOFF2,
// 00 01 00 00 for TrueType) and has its licence beside it. A new font is added here, with its licence and its source in
// public/third-party-notices.txt. The handwriting fonts are for typed signatures (C1, acceptance round 1).
const FONTS = [
  { file: 'ibm-plex-sans-var-latin-v1.woff2', family: 'IBM Plex Sans', licence: 'ofl.txt' },
  { file: 'ibm-plex-sans-arabic-400-v1.woff2', family: 'IBM Plex Sans Arabic', licence: 'ofl.txt' },
  { file: 'ibm-plex-sans-arabic-600-v1.woff2', family: 'IBM Plex Sans Arabic', licence: 'ofl.txt' },
  { file: 'dancing-script-var-v1.ttf', family: 'Dancing Script', licence: 'dancing-script-ofl.txt' },
  { file: 'aref-ruqaa-400-v1.ttf', family: 'Aref Ruqaa', licence: 'aref-ruqaa-ofl.txt' },
];
const FONT_MAGIC = { '.woff2': ['774f4632', 'a WOFF2 font'], '.ttf': ['00010000', 'a TrueType font'] };
// (A tree without public/fonts at all, like the small test trees, has no font list to keep; a font the CSS names is still checked as a reference above.)
if (fs.existsSync(path.join(PUB, 'fonts'))) {
  const fontDir = path.join(PUB, 'fonts');
  const present = fs.readdirSync(fontDir);
  const listed = new Set(FONTS.flatMap((f) => [f.file, f.licence]));
  for (const name of present) if (!listed.has(name)) problem(`public/fonts/${name}`, 'is not on the font list (FONTS in server-setup/check-assets.js)');
  for (const f of FONTS) {
    const abs = path.join(fontDir, f.file);
    if (!present.includes(f.file)) { problem(`public/fonts/${f.file}`, `is missing (${f.family})`); continue; }
    const [hex, what] = FONT_MAGIC[path.extname(f.file)];
    if (fs.readFileSync(abs).subarray(0, 4).toString('hex') !== hex) problem(`public/fonts/${f.file}`, `is not ${what} (its first bytes are wrong)`);
  }
  for (const licence of new Set(FONTS.map((f) => f.licence))) {
    const of = FONTS.filter((f) => f.licence === licence).map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i).join(', ');
    if (!present.includes(licence)) problem(`public/fonts/${licence}`, `is missing (the licence of ${of})`);
  }
}

// Icons: every icon('name') and #i-name in public/js and public/css is a <symbol id="i-name"> in public/icons.svg.
const spriteFile = path.join(PUB, 'icons.svg');
const symbols = new Set(fs.existsSync(spriteFile) ? [...fs.readFileSync(spriteFile, 'utf8').matchAll(/<symbol\b[^>]*\bid="(i-[a-z0-9-]+)"/g)].map((m) => m[1]) : []);
for (const f of files) {
  const r = rel(f);
  if (!/^public\/(js|css)\//.test(r) || !/\.(js|mjs|css)$/.test(r)) continue;
  const text = fs.readFileSync(f, 'utf8'); const used = new Set();
  for (const m of text.matchAll(/\bicon\(\s*(['"])([a-z0-9-]+)\1/g)) used.add('i-' + m[2]);
  for (const m of text.matchAll(/#(i-[a-z0-9-]+)/g)) used.add(m[1]);
  for (const id of used) if (!symbols.has(id)) problem(r, `icon "${id}" is not in icons.svg`);
}

// APP_VERSION: one value in the page code and the server
const version = (file) => { try { const m = /\bAPP_VERSION\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(ROOT, file), 'utf8')); return m ? m[1] : null; } catch { return null; } };
const vCore = version('public/js/core.js'), vServer = version('server.js');
if (!vCore) problem('public/js/core.js', 'has no APP_VERSION');
if (!vServer) problem('server.js', 'has no APP_VERSION');
if (vCore && vServer && vCore !== vServer) problem('public/js/core.js', `APP_VERSION ${vCore} differs from server.js (${vServer})`);

// ------------------------------------------------------------------------------------------------ release rules (spec 17.22, pre-flight F25)
// Every file of the repository except .git, node_modules, dist and the data folders, as paths relative to ROOT ("a\b").
function walkRepo(dir = ROOT, base = '') {
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((e) => {
    const r = base ? base + '\\' + e.name : e.name;
    if (!base && /^(\.git|node_modules|dist|data.*)$/i.test(e.name)) return [];
    return e.isDirectory() ? walkRepo(path.join(dir, e.name), r) : [r];
  });
}
const repoFiles = walkRepo();
const repoRel = (r) => r.split('\\').join('/');

// Line endings: shell scripts must run on Linux (no \r at all); Windows batch files need CRLF on every line.
for (const r of repoFiles) {
  const ext = path.extname(r).toLowerCase();
  if (ext !== '.sh' && ext !== '.bat') continue;
  const buf = fs.readFileSync(path.join(ROOT, r));
  if (ext === '.sh' && buf.includes(0x0d)) problem(repoRel(r), 'contains \\r (CR) characters; .sh files must use LF line endings only');
  if (ext === '.bat') for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a && buf[i - 1] !== 0x0d) { problem(repoRel(r), 'has a line that does not end in CRLF; .bat files must use CRLF line endings'); break; }
}

// .gitattributes keeps those line endings in Git checkouts. It is required wherever Git is used.
const gaFile = path.join(ROOT, '.gitattributes');
if (fs.existsSync(gaFile)) {
  const lines = fs.readFileSync(gaFile, 'utf8').split(/\r?\n/).map((l) => l.trim().replace(/\s+/g, ' '));
  for (const want of ['* text=auto eol=lf', '*.bat text eol=crlf']) if (!lines.includes(want)) problem('.gitattributes', `is missing the line "${want}"`);
  for (const l of lines) if (/^\*\.sh\b/.test(l) && !/\beol=lf\b/.test(l)) problem('.gitattributes', `"${l}" would give .sh files other line endings than LF`);
} else if (fs.existsSync(path.join(ROOT, '.git'))) problem('.gitattributes', 'is missing (it must say "* text=auto eol=lf" and "*.bat text eol=crlf")');

// The package (tools/dev/make-package.ps1): its exclusion list must leave out the data, the tests and the developer tools,
// and nothing that does go into the package may import a file that is left out (tools/dev/make-icons.mjs imports tests/).
// (An extracted package has neither .git nor tools/dev, so there this rule has nothing to check.)
const pkgScript = path.join(ROOT, 'tools', 'dev', 'make-package.ps1');
if (!fs.existsSync(pkgScript)) { if (fs.existsSync(path.join(ROOT, '.git'))) problem('tools/dev/make-package.ps1', 'is missing'); }
else {
  const m = /\$Exclude\s*=\s*@\(([^)]*)\)/.exec(fs.readFileSync(pkgScript, 'utf8'));
  if (!m) problem('tools/dev/make-package.ps1', 'has no $Exclude = @( … ) list');
  else {
    const patterns = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
    // the same rule as make-package.ps1: a path is left out when it, or a folder above it, is -like a pattern (* = anything, case-insensitive)
    const res = patterns.map((p) => new RegExp('^' + [...p].map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('') + '$', 'i'));
    const excluded = (rel) => { const parts = rel.split(/[\\/]/); for (let i = 1; i <= parts.length; i++) { const pre = parts.slice(0, i).join('\\'); if (res.some((x) => x.test(pre))) return true; } return false; };
    // docs\release\1.2.0-checksum.txt records the package's own SHA256, so it can never be inside the package
    for (const must of ['data', 'data-demo', 'data-set-aside', 'tests', 'dist', '.git', '.superpowers', '.claude', 'docs\\superpowers', 'node_modules', 'tools\\dev', 'docs\\release\\1.2.0-checksum.txt']) {
      if (!excluded(must)) problem('tools/dev/make-package.ps1', `the package does not leave out "${must}"`);
    }
    for (const r of repoFiles) {
      if (excluded(r) || !/\.(js|mjs|cjs)$/i.test(r) || /^public\\/i.test(r)) continue; // public/ references are checked above
      const text = fs.readFileSync(path.join(ROOT, r), 'utf8');
      const specs = [
        ...[...text.matchAll(/^\s*(?:import|export)\s+(?:[^'"`;]*?\s+from\s+)?(['"])([^'"]+)\1/gm)].map((x) => x[2]),
        ...[...text.matchAll(/\b(?:import|require)\s*\(\s*(['"])([^'"]+)\1\s*\)/g)].map((x) => x[2]),
      ];
      for (const s of specs) {
        if (!s.startsWith('.')) continue; // node: modules
        const target = path.relative(ROOT, path.resolve(path.dirname(path.join(ROOT, r)), s));
        if (target.startsWith('..') || excluded(target)) problem(repoRel(r), `imports "${s}", which is not in the package`);
      }
    }
  }
}

if (problems.length) { for (const p of problems) console.log(p); process.exit(1); }
console.log(`check-assets: OK (${files.length} files, ${checked} references, version ${vCore})`);
