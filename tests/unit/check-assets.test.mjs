// Task 34: server-setup/check-assets.js, the release check (spec 17.22, pre-flight F25). Each case runs a copy of the tool
// inside a temp copy of the files it reads (public/, server.js, .gitattributes, the .sh/.bat files, tools/dev/make-package.ps1),
// breaks one thing, and expects exit 1 with a matching "ASSET PROBLEM" line. The real tree must pass.
// Run: node --test tests/unit/check-assets.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const made = [];
after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const runIn = (root) => {
  const r = spawnSync(process.execPath, [path.join(root, 'server-setup', 'check-assets.js')], { cwd: root, encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
};
// every .sh and .bat of the repository (not in .git, node_modules, dist, data*, tests)
function scripts(dir = ROOT, base = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = base ? path.join(base, e.name) : e.name;
    if (!base && /^(\.git|\.superpowers|node_modules|dist|data.*|tests)$/i.test(e.name)) return [];
    if (e.isDirectory()) return scripts(path.join(dir, e.name), rel);
    return /\.(sh|bat)$/i.test(e.name) ? [rel] : [];
  });
}
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-assets-'));
  made.push(dir);
  fs.cpSync(path.join(ROOT, 'public'), path.join(dir, 'public'), { recursive: true });
  for (const f of ['server.js', '.gitattributes', path.join('server-setup', 'check-assets.js'), path.join('tools', 'dev', 'make-package.ps1'), ...scripts()]) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
  }
  return dir;
}
const edit = (file, fn) => fs.writeFileSync(file, fn(fs.readFileSync(file, 'utf8')));
const addToIndex = (dir, html) => edit(path.join(dir, 'public', 'index.html'), (t) => t.replace('</body>', html + '\n</body>'));

function expectProblem(dir, re) {
  const r = runIn(dir);
  assert.equal(r.code, 1, r.out);
  assert.ok(r.out.split(/\r?\n/).some((l) => l.startsWith('ASSET PROBLEM: ') && re.test(l)), `expected an ASSET PROBLEM line matching ${re}:\n${r.out}`);
}

test('the real tree passes', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'server-setup', 'check-assets.js')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^check-assets: OK/);
});

test('an untouched fixture copy passes (so each case below fails for its own reason)', () => {
  const r = runIn(fixture());
  assert.equal(r.code, 0, r.out);
});

test('no .sh file in the repository contains \\r, and every .bat line ends in CRLF', () => {
  const all = scripts();
  assert.ok(all.some((f) => f.endsWith('.sh')) && all.some((f) => f.endsWith('.bat')));
  for (const f of all) {
    const buf = fs.readFileSync(path.join(ROOT, f));
    if (f.endsWith('.sh')) assert.ok(!buf.includes(0x0d), `${f} contains \\r`);
    else for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a) assert.equal(buf[i - 1], 0x0d, `${f} has a line without CRLF`);
  }
});

test('a wrong-case reference (/Icons.svg) is a problem', () => {
  const dir = fixture();
  addToIndex(dir, '<img src="/Icons.svg" alt="">');
  expectProblem(dir, /public\/index\.html: "\/Icons\.svg" does not match a file/);
});

test('a file with an unknown extension (x.exe) is a problem', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'public', 'x.exe'), 'MZ');
  expectProblem(dir, /public\/x\.exe: no MIME type for "\.exe"/);
});

test('an inline onclick= in index.html is a problem', () => {
  const dir = fixture();
  addToIndex(dir, '<button type="button" onclick="go()">Go</button>');
  expectProblem(dir, /public\/index\.html: has an inline onclick= handler/);
});

test('a fonts.googleapis link is a problem', () => {
  const dir = fixture();
  edit(path.join(dir, 'public', 'index.html'), (t) => t.replace('</head>', '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter">\n</head>'));
  expectProblem(dir, /public\/index\.html: mentions "fonts\.googleapis"/);
});

// C1 (Task A6): public/fonts holds only the listed fonts, each a real font file with its licence beside it
test('fonts: a font file that is not on the font list is a problem', () => {
  const dir = fixture();
  fs.copyFileSync(path.join(dir, 'public', 'fonts', 'aref-ruqaa-400-v1.ttf'), path.join(dir, 'public', 'fonts', 'some-other-font-v1.ttf'));
  expectProblem(dir, /public\/fonts\/some-other-font-v1\.ttf: is not on the font list/);
});

test('fonts: a listed font that is not a real font file (wrong first bytes) is a problem', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'public', 'fonts', 'dancing-script-var-v1.ttf'), '<html>not a font</html>');
  expectProblem(dir, /public\/fonts\/dancing-script-var-v1\.ttf: is not a TrueType font/);
  fs.writeFileSync(path.join(dir, 'public', 'fonts', 'ibm-plex-sans-arabic-400-v1.woff2'), 'nope');
  expectProblem(dir, /public\/fonts\/ibm-plex-sans-arabic-400-v1\.woff2: is not a WOFF2 font/);
});

test('fonts: a missing listed font or a missing licence file is a problem', () => {
  const dir = fixture();
  fs.rmSync(path.join(dir, 'public', 'fonts', 'aref-ruqaa-ofl.txt'));
  fs.rmSync(path.join(dir, 'public', 'fonts', 'dancing-script-var-v1.ttf'));
  expectProblem(dir, /public\/fonts\/aref-ruqaa-ofl\.txt: is missing \(the licence of Aref Ruqaa\)/);
  expectProblem(dir, /public\/fonts\/dancing-script-var-v1\.ttf: is missing \(Dancing Script\)/);
});

test('a version mismatch between core.js and server.js is a problem', () => {
  const dir = fixture();
  edit(path.join(dir, 'server.js'), (t) => t.replace(/APP_VERSION\s*=\s*'[^']+'/, "APP_VERSION = '9.9.9'"));
  expectProblem(dir, /APP_VERSION \S+ differs from server\.js \(9\.9\.9\)/);
});

test('release rule: a .sh file with \\r is a problem', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'start.sh'), '#!/bin/sh\r\necho hi\r\n');
  expectProblem(dir, /start\.sh: contains \\r/);
});

test('release rule: a .bat file with LF-only lines is a problem', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'tools', 'lf-only.bat'), '@echo off\necho hi\n');
  expectProblem(dir, /tools\/lf-only\.bat: has a line that does not end in CRLF/);
});

test('release rule: .gitattributes must keep the line-ending lines', () => {
  const dir = fixture();
  edit(path.join(dir, '.gitattributes'), (t) => t.split(/\r?\n/).filter((l) => !/^\*\.bat\b/.test(l.trim())).join('\n'));
  expectProblem(dir, /\.gitattributes: is missing the line "\*\.bat text eol=crlf"/);
  const dir2 = fixture();
  edit(path.join(dir2, '.gitattributes'), (t) => t + '*.sh text eol=crlf\n');
  expectProblem(dir2, /\.gitattributes: "\*\.sh text eol=crlf" would give \.sh files/);
});

test('release rule: the package must leave out tools\\dev (and the data, tests, dist, .git, docs\\superpowers)', () => {
  const dir = fixture();
  edit(path.join(dir, 'tools', 'dev', 'make-package.ps1'), (t) => t.replace(", 'tools\\dev'", ''));
  expectProblem(dir, /make-package\.ps1: the package does not leave out "tools\\dev"/);
  const dir2 = fixture();
  edit(path.join(dir2, 'tools', 'dev', 'make-package.ps1'), (t) => t.replace("'data*', ", ''));
  expectProblem(dir2, /the package does not leave out "data-demo"/);
});

test('release rule: the package must leave out the working notes (.superpowers, .claude), not only .git', () => {
  const dir = fixture();
  edit(path.join(dir, 'tools', 'dev', 'make-package.ps1'), (t) => t.replace("'.*'", "'.git'"));
  expectProblem(dir, /make-package\.ps1: the package does not leave out "\.superpowers"/);
  expectProblem(dir, /make-package\.ps1: the package does not leave out "\.claude"/);
});

test('release rule: the package must leave out its own checksum file (docs\\release\\1.2.0-checksum.txt)', () => {
  const dir = fixture();
  edit(path.join(dir, 'tools', 'dev', 'make-package.ps1'), (t) => t.replace(", 'docs\\release\\1.2.0-checksum.txt'", ''));
  expectProblem(dir, /make-package\.ps1: the package does not leave out "docs\\release\\1\.2\.0-checksum\.txt"/);
});

test('release rule: make-package.ps1 is required in a Git checkout, not in an extracted package', () => {
  const dir = fixture();
  fs.rmSync(path.join(dir, 'tools', 'dev'), { recursive: true });
  const r = runIn(dir);
  assert.equal(r.code, 0, 'an extracted package (no .git, no tools/dev) passes:\n' + r.out);
  fs.mkdirSync(path.join(dir, '.git'));
  expectProblem(dir, /tools\/dev\/make-package\.ps1: is missing/);
});

test('release rule: a packaged script that imports a left-out file (tests/) is a problem', () => {
  const dir = fixture();
  fs.writeFileSync(path.join(dir, 'tools', 'helper.mjs'), "import { x } from '../tests/browser/cdp.mjs';\nexport default x;\n");
  expectProblem(dir, /tools\/helper\.mjs: imports "\.\.\/tests\/browser\/cdp\.mjs", which is not in the package/);
  // the same import inside tools/dev (left out of the package itself) is fine
  fs.rmSync(path.join(dir, 'tools', 'helper.mjs'));
  fs.writeFileSync(path.join(dir, 'tools', 'dev', 'helper.mjs'), "import { x } from '../../tests/browser/cdp.mjs';\nexport default x;\n");
  const r = runIn(dir);
  assert.equal(r.code, 0, r.out);
});
