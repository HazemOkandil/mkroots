// Task 36 fix round 1 (I1): the release zip is deterministic, never contains its own checksum file, and
// tools/dev/package-manifest.ps1 tells a documentation-only difference from a program difference.
// Every zip is built into a temp folder (make-package -OutDir); dist\ and the repository are not written to, except that
// README.md's modified time is moved for a moment (and put back) to prove file times do not reach the zip.
// Windows only. Run: node --test tests/tools/package.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

const WINDOWS = process.platform === 'win32';
const BASE = WINDOWS ? fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-package-')) : null;
after(() => { if (BASE) fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const opts = { skip: !WINDOWS && 'the package is built with PowerShell', timeout: 300000 };

const ps = (file, args) => spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-File', path.join(REPO_ROOT, 'tools', 'dev', file), ...args], { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true });
function build(out) {
  const r = ps('make-package.ps1', ['-AllowDirty', '-OutDir', out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const sha = /^SHA256 ([0-9a-f]{64})$/m.exec(r.stdout); assert.ok(sha, r.stdout);
  const zip = path.join(out, 'dentflow-1.2.0.zip');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex'), sha[1], 'the printed SHA is the zip\'s');
  return { sha: sha[1], zip };
}
const manifest = (zip, against) => ps('package-manifest.ps1', ['-Zip', zip, ...(against ? ['-Against', against] : [])]);
// a copy of a zip with one entry's text changed (System.IO.Compression in PowerShell)
function variant(zip, entry, name) {
  const out = path.join(BASE, name); fs.copyFileSync(zip, out);
  const q = (s) => s.replace(/'/g, "''");
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::Open('${q(out)}','Update'); try { $e=$z.GetEntry('${q(entry)}'); if (-not $e) { exit 3 }; $s=$e.Open(); try { $s.Seek(0,'End') | Out-Null; $b=[Text.Encoding]::UTF8.GetBytes([Environment]::NewLine + 'changed'); $s.Write($b,0,$b.Length) } finally { $s.Dispose() } } finally { $z.Dispose() }`], { encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return out;
}

let first;
test('two builds of the same files give the same SHA256, even after a file\'s time changes', opts, () => {
  first = build(path.join(BASE, 'a'));
  const readme = path.join(REPO_ROOT, 'README.md'); const st = fs.statSync(readme);
  let second;
  try { fs.utimesSync(readme, new Date(), new Date(Date.now() - 3600e3)); second = build(path.join(BASE, 'b')); } finally { fs.utimesSync(readme, st.atime, st.mtime); }
  assert.ok(Math.abs(fs.statSync(readme).mtimeMs - st.mtimeMs) < 2, 'README.md has its own time back');
  assert.equal(second.sha, first.sha);
  assert.ok(fs.readFileSync(first.zip).equals(fs.readFileSync(second.zip)), 'byte for byte the same');
});

test('the zip never contains its own checksum file; the manifest lists every file sorted', opts, () => {
  const r = manifest(first.zip);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split(/\r?\n/);
  for (const l of lines) assert.match(l, /^[0-9a-f]{64} {2}\S/);
  const paths = lines.map((l) => l.slice(66));
  assert.deepEqual(paths, [...paths].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), 'sorted by path');
  assert.ok(paths.includes('server.js') && paths.includes('docs/release/1.2.0-release-notes.md'));
  assert.ok(!paths.includes('docs/release/1.2.0-checksum.txt'), 'the checksum file is left out');
  assert.ok(!paths.some((p) => /^(tests|data|dist|tools\/dev|\.git)\//.test(p)), 'no tests, data, dist, dev tools or .git');
  const server = lines.find((l) => l.endsWith('  server.js')).slice(0, 64);
  assert.equal(server, crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO_ROOT, 'server.js'))).digest('hex'));
});

test('package-manifest -Against: SAME, DOCS ONLY (exit 0) or PROGRAM DIFFERS (exit 1)', opts, () => {
  const same = manifest(first.zip, first.zip);
  assert.equal(same.status, 0); assert.equal(same.stdout.trim(), 'SAME');
  const docs = manifest(variant(first.zip, 'dentflow-1.2/docs/release/1.2.0-release-notes.md', 'docs.zip'), first.zip);
  assert.equal(docs.status, 0, docs.stdout);
  assert.deepEqual(docs.stdout.trim().split(/\r?\n/), ['CHANGED docs/release/1.2.0-release-notes.md', 'DOCS ONLY']);
  const prog = manifest(variant(first.zip, 'dentflow-1.2/server.js', 'program.zip'), first.zip);
  assert.equal(prog.status, 1, prog.stdout);
  assert.deepEqual(prog.stdout.trim().split(/\r?\n/), ['CHANGED server.js', 'PROGRAM DIFFERS']);
});
