// Task 34: the go-live tools the owner runs on the evening (spec 13.2, 13.4, 17.20): backup-before-update.bat,
// check-after-update.bat and make-test-copy.bat, plus the REQUIRE_EXISTING_DB line in the live start.bat.
//
// SAFETY (pre-flight F1, F40). The tools default to the live folder, port 8080, C:\DentFlow-backups and C:\DentFlow-test.
// Every run here goes through toolEnv(), which sets ALL of DF_LIVE_PORT, DF_BACKUP_ROOT, DF_TEST_ROOT and DF_LIVE_DIR and
// asserts, before anything is spawned, that each path is under os.tmpdir() and that the port is neither 8080 nor 8091.
// The tools themselves only ever run from copies inside a temp folder (the folder above tools\ is what they treat as the
// live folder), never from this repository. The live-like folder is `git archive 6c70258` (DentFlow 1.1) with --demo data.
// Every server is started with a free port on 127.0.0.1 through buildEnv() and killed in finally / after().
// Windows only. Run: node --test tests/tools/go-live-tools.test.mjs   (GOLIVE_VERBOSE=1 prints every tool's output)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, SCRUB, buildEnv, freePort } from '../helpers/demo-server.mjs';
import { withDb } from '../helpers/db.mjs';

const WINDOWS = process.platform === 'win32';
const TMP = path.resolve(os.tmpdir());
const FORBIDDEN_PORTS = new Set(['8080', '8091']);
const STILL_RUNNING = 'Roots is still running. Close it first (Ctrl+C, Y), then run this again.';
const NOT_VERIFIED = 'BACKUP NOT VERIFIED \u2013 do not continue';
const UPLOAD = 'golive-test-plan.pdf';
const LOGO = 'logo-golive-test.png';

let BASE, LIVE, PKG;
const children = new Set();

const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rmrf = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
function underTmp(p) {
  const rel = path.relative(TMP, path.resolve(p));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// The environment for one tool run. Nothing the caller's shell has (DATA_DIR, PORT, DF_*) leaks in.
function toolEnv(over) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (SCRUB.includes(k.toUpperCase()) || k.toUpperCase().startsWith('DF_')) delete env[k];
  Object.assign(env, over);
  for (const k of ['DF_LIVE_PORT', 'DF_BACKUP_ROOT', 'DF_TEST_ROOT', 'DF_LIVE_DIR']) assert.ok(env[k], `${k} must be set for every tool run`);
  for (const k of ['DF_BACKUP_ROOT', 'DF_TEST_ROOT', 'DF_LIVE_DIR']) assert.ok(underTmp(env[k]), `${k}=${env[k]} must be inside ${TMP}`);
  assert.match(String(env.DF_LIVE_PORT), /^\d+$/);
  assert.ok(!FORBIDDEN_PORTS.has(String(env.DF_LIVE_PORT)), `DF_LIVE_PORT ${env.DF_LIVE_PORT} is a reserved port`);
  return env;
}
async function envFor({ backupRoot, testRoot, liveDir = LIVE, port, ...rest } = {}) {
  const temp = path.join(BASE, 'temp'); fs.mkdirSync(temp, { recursive: true }); // check-after-update writes its report to %TEMP%
  return toolEnv({
    TEMP: temp, TMP: temp,
    DF_LIVE_PORT: String(port ?? await freePort()),
    DF_BACKUP_ROOT: backupRoot ?? path.join(BASE, 'unused-backups'),
    DF_TEST_ROOT: testRoot ?? path.join(BASE, 'unused-testcopy'),
    DF_LIVE_DIR: liveDir,
    DF_ASSUME_YES: '1',
    ...rest,
  });
}

function killTree(pid) { try { execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* already gone */ } }

// Runs one .bat through cmd /c. The .bat must sit inside the temp folder: the tools use the folder above tools\ as the live folder.
function runBat(bat, env, { timeoutMs = 180000 } = {}) {
  assert.ok(underTmp(bat), `${bat} must be a copy inside ${TMP}`);
  toolEnv(env); // re-check the final env right before spawning
  return new Promise((resolve, reject) => {
    const child = spawn('cmd.exe', ['/d', '/s', '/c', `"${bat}"`], { cwd: path.dirname(bat), env, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    children.add(child);
    let out = '';
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { killTree(child.pid); reject(new Error(`${path.basename(bat)} did not finish in ${timeoutMs / 1000} s.\n${out}`)); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); children.delete(child); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); children.delete(child); if (process.env.GOLIVE_VERBOSE === '1') console.log(`----- ${bat} -> ${code}\n${out}`); resolve({ code, out }); });
  });
}

// Starts DentFlow (1.1 or 1.2, whichever server.js is in `root`) with a free port on 127.0.0.1 and waits until it answers.
async function startServer(root, { dataDir, args = [], env = {}, fullPath = false } = {}) {
  assert.ok(underTmp(root) && underTmp(dataDir), 'servers here only run from temp folders');
  const cfg = await buildEnv({ dataDir, env });
  assert.ok(!FORBIDDEN_PORTS.has(String(cfg.port)) && cfg.env.HOST === '127.0.0.1');
  const base = { ...process.env };
  for (const k of Object.keys(base)) if (SCRUB.includes(k.toUpperCase()) || k.toUpperCase().startsWith('DF_')) delete base[k];
  const script = fullPath ? path.join(root, 'server.js') : 'server.js';
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...args], { cwd: root, env: { ...base, ...cfg.env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  children.add(child);
  const logs = [];
  for (const s of [child.stdout, child.stderr]) { s.setEncoding('utf8'); s.on('data', (d) => logs.push(...d.split(/\r?\n/).filter(Boolean))); }
  const exited = new Promise((r) => child.once('close', (c) => { children.delete(child); r(c); }));
  let early = null; exited.then((c) => { early = c; });
  const stop = async () => { if (child.exitCode === null && child.signalCode === null) child.kill(); await exited; };
  const deadline = Date.now() + 20000;
  try {
    for (;;) {
      if (early !== null) throw new Error(`server exited (${early}) before it was ready:\n${logs.join('\n')}`);
      if (Date.now() > deadline) throw new Error(`server was not ready in time:\n${logs.join('\n')}`);
      try { const r = await fetch(`http://127.0.0.1:${cfg.port}/api/branding`, { signal: AbortSignal.timeout(1000) }); if (r.status === 200) break; } catch { /* not yet */ }
      await new Promise((r) => setTimeout(r, 100));
    }
  } catch (e) { await stop(); throw e; }
  return { port: cfg.port, logs, stop };
}

function git(...args) {
  for (const exe of ['git', 'C:\\Program Files\\Git\\cmd\\git.exe']) {
    try { return execFileSync(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  throw new Error('git was not found');
}

// What goes into the package: the same rule as tools/dev/make-package.ps1 (top-level data*, dot entries, tests, dist,
// node_modules, docs\superpowers, tools\dev).
function packageFilter(src) {
  const rel = path.relative(REPO_ROOT, src);
  if (!rel) return true;
  const parts = rel.split(path.sep);
  if (/^(data.*|tests|dist|node_modules)$/i.test(parts[0]) || parts[0].startsWith('.')) return false;
  if (/^docs\\superpowers(\\|$)/i.test(rel) || /^tools\\dev(\\|$)/i.test(rel) || /\.db(-wal|-shm)?$/i.test(rel)) return false;
  return true;
}
const backupDirs = (root) => (fs.existsSync(root) ? fs.readdirSync(root).filter((n) => n.startsWith('before-1.2-')) : []);
const noteFile = () => path.join(LIVE, 'data', 'verified-backup-before-1.2.txt');
const replacedNotes = () => fs.readdirSync(path.join(LIVE, 'data')).filter((n) => /^verified-backup-before-1\.2\.replaced-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/.test(n));

// Holds a file open without any sharing (as an open editor, antivirus or OneDrive can), until release() is called.
async function holdOpen(file) {
  assert.ok(underTmp(file));
  const holder = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${file.replace(/'/g, "''")}','Open','Read','None'); Write-Output LOCKED; [void][Console]::In.ReadLine(); $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  children.add(holder);
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('the lock holder did not start')), 30000); holder.stdout.on('data', (b) => { if (String(b).includes('LOCKED')) { clearTimeout(t); resolve(); } }); });
  return async () => { holder.stdin.end('\n'); await new Promise((r) => holder.once('close', r)); children.delete(holder); };
}

before(async () => {
  if (!WINDOWS) return;
  BASE = fs.mkdtempSync(path.join(TMP, 'dentflow-golive-'));
  assert.ok(underTmp(BASE));
  LIVE = path.join(BASE, 'live'); PKG = path.join(BASE, 'pkg');

  // the live-like folder: DentFlow 1.1 exactly as committed, plus the 1.2 tools and server-setup copied in (spec 13.2 step 2, F11)
  const tar = path.join(BASE, 'v11.tar');
  git('-C', REPO_ROOT, 'archive', '--format=tar', '-o', tar, '6c70258');
  fs.mkdirSync(LIVE);
  execFileSync('tar', ['-xf', tar, '-C', LIVE], { stdio: 'ignore' });
  fs.rmSync(tar);
  assert.ok(fs.existsSync(path.join(LIVE, 'server.js')) && !fs.existsSync(path.join(LIVE, 'server-setup', 'dbcheck.js')));
  for (const f of fs.readdirSync(path.join(REPO_ROOT, 'tools'))) if (f.endsWith('.bat')) fs.cpSync(path.join(REPO_ROOT, 'tools', f), path.join(LIVE, 'tools', f));
  fs.cpSync(path.join(REPO_ROOT, 'server-setup'), path.join(LIVE, 'server-setup'), { recursive: true });

  // 1.1 --demo data, made in a separate temp folder and then moved to live\data
  const seed = path.join(BASE, 'seed');
  const s = await startServer(LIVE, { dataDir: seed, args: ['--demo'] });
  await s.stop();
  withDb(seed, (db) => {
    const admin = db.prepare(`SELECT id FROM users ORDER BY id LIMIT 1`).get().id;
    const project = db.prepare(`SELECT id, department_id FROM projects ORDER BY id LIMIT 1`).get();
    const body = Buffer.from('%PDF-1.4 go-live test upload\n'.repeat(40));
    fs.writeFileSync(path.join(seed, 'uploads', UPLOAD), body);
    db.prepare(`INSERT INTO files (original_name, stored_name, mime, size, kind, title, department_id, project_id, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run('Plan.pdf', UPLOAD, 'application/pdf', body.length, 'document', 'Plan', project.department_id, project.id, admin, new Date().toISOString());
    fs.mkdirSync(path.join(seed, 'branding'), { recursive: true });
    fs.writeFileSync(path.join(seed, 'branding', LOGO), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));
    const put = db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
    for (const [k, v] of [['logo_file', LOGO], ['smtp_host', 'smtp.example.invalid'], ['smtp_user', 'office@example.invalid'], ['smtp_pass', 'not-a-real-password'],
      ['smtp_from', 'office@example.invalid'], ['backup_dir', path.join(BASE, 'never-used-backups')], ['backup_hour', '3'], ['public_url', 'https://dentflow.example.invalid']]) put.run(k, v);
    const st = db.prepare(`INSERT INTO notifications (user_id, type, title, body, link, read, created_at) VALUES (?,?,?,?,?,?,?)`);
    for (let i = 0; i < 5; i++) st.run(admin, 'test', `Old read ${i}`, '', '', 1, new Date().toISOString());
    st.run(admin, 'test', 'Still unread', '', '', 0, new Date().toISOString());
  });
  fs.renameSync(seed, path.join(LIVE, 'data'));

  // the extracted 1.2 package: this working tree with the package's exclusions
  fs.cpSync(REPO_ROOT, PKG, { recursive: true, filter: packageFilter });
  assert.ok(fs.existsSync(path.join(PKG, 'tools', 'make-test-copy.bat')) && !fs.existsSync(path.join(PKG, 'tests')) && !fs.existsSync(path.join(PKG, '.git')));
});

after(async () => {
  for (const c of children) killTree(c.pid);
  if (BASE) rmrf(BASE);
});

const opts = { skip: !WINDOWS && 'the go-live tools are Windows batch files', timeout: 600000 };

test('refuses while anything listens on the port, and makes no backup folder', opts, async () => {
  const backupRoot = path.join(BASE, 'backups-port');
  const blocker = net.createServer();
  const port = await freePort();
  assert.ok(!FORBIDDEN_PORTS.has(String(port)));
  await new Promise((r) => blocker.listen(port, '127.0.0.1', r));
  // an older note must not survive even a refusal: it is set aside before the "still running" check
  fs.writeFileSync(noteFile(), 'an older note');
  try {
    const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot, port }));
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(STILL_RUNNING), r.out);
    assert.ok(r.out.includes(`port ${port}`), r.out);
    assert.deepEqual(backupDirs(backupRoot), []);
    assert.ok(!fs.existsSync(noteFile()), 'no valid note remains after a refusal');
    const replaced = replacedNotes();
    assert.equal(replaced.length, 1, 'the older note was renamed, not deleted');
    assert.equal(fs.readFileSync(path.join(LIVE, 'data', replaced[0]), 'utf8'), 'an older note');
    fs.rmSync(path.join(LIVE, 'data', replaced[0]));
    // the first line names the resolved folder, port and backup root (F40)
    const first = r.out.split(/\r?\n/)[0];
    assert.ok(first.includes(LIVE) && first.includes(String(port)) && first.includes(backupRoot), first);
  } finally { await new Promise((r) => blocker.close(r)); }
});

test("refuses while node.exe runs this folder's server.js (on another port, other data)", opts, async () => {
  const backupRoot = path.join(BASE, 'backups-cmdline');
  const other = path.join(BASE, 'other-data');
  const s = await startServer(LIVE, { dataDir: other, fullPath: true });
  try {
    const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot }));
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(STILL_RUNNING), r.out);
    assert.match(r.out, /node\.exe \(process \d+\) runs /);
    assert.ok(!/^\s+- data\\dentflow\.db is open/m.test(r.out), 'this server uses other data, so only its command line gives it away');
    assert.deepEqual(backupDirs(backupRoot), []);
  } finally { await s.stop(); rmrf(other); }
});

test('refuses while a DentFlow started as "node server.js" in this folder has the database open', opts, async () => {
  const backupRoot = path.join(BASE, 'backups-dbopen');
  const s = await startServer(LIVE, { dataDir: path.join(LIVE, 'data') });
  try {
    const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot }));
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(STILL_RUNNING), r.out);
    assert.match(r.out, /^\s+- data\\dentflow\.db is open in another program\r?$/m);
    assert.ok(r.out.includes('(OneDrive, antivirus or backup software)'), 'the hint for a database held by another program');
    assert.deepEqual(backupDirs(backupRoot), []);
  } finally { await s.stop(); }
});

test('broken data (an uploaded file is missing): BACKUP NOT VERIFIED and no note', opts, async () => {
  const backupRoot = path.join(BASE, 'backups-broken');
  const file = path.join(LIVE, 'data', 'uploads', UPLOAD); const aside = path.join(BASE, UPLOAD);
  fs.renameSync(file, aside);
  // a note left over from an older run must not survive a run that fails
  fs.writeFileSync(noteFile(), 'an older note');
  try {
    const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot }));
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(NOT_VERIFIED), r.out);
    assert.ok(!r.out.includes('BACKUP VERIFIED'), r.out);
    assert.ok(r.out.includes(`MISSING ${UPLOAD}`), r.out);
    assert.ok(!fs.existsSync(noteFile()), 'no note');
    const replaced = replacedNotes();
    assert.equal(replaced.length, 1, 'the older note was renamed, not deleted');
    fs.rmSync(path.join(LIVE, 'data', replaced[0]));
  } finally { fs.renameSync(aside, file); }
});

test('an older note is set aside before anything can fail: a same-minute refusal leaves no valid note', opts, async () => {
  const backupRoot = path.join(BASE, 'backups-same-minute');
  // the tool names its folder after the current minute; pre-create this minute and the next two, so it must refuse
  const p2 = (x) => String(x).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  const now = Date.now();
  for (const k of [0, 1, 2]) fs.mkdirSync(path.join(backupRoot, 'before-1.2-' + stamp(new Date(now + k * 60000))), { recursive: true });
  fs.writeFileSync(noteFile(), 'an older note from a run that was verified last week');
  const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot }));
  assert.equal(r.code, 1, r.out);
  assert.ok(r.out.includes('already exists. Wait one minute, then run this again.'), r.out);
  assert.ok(r.out.includes(NOT_VERIFIED), r.out);
  assert.equal(backupDirs(backupRoot).length, 3, 'no new folder');
  assert.ok(!fs.existsSync(noteFile()), 'the older note no longer authorises anything');
  const replaced = replacedNotes();
  assert.equal(replaced.length, 1);
  assert.equal(fs.readFileSync(path.join(LIVE, 'data', replaced[0]), 'utf8'), 'an older note from a run that was verified last week');
  fs.rmSync(path.join(LIVE, 'data', replaced[0]));
});

test('a robocopy failure (an upload held open) gives NOT VERIFIED and no note, although the report says RESULT: OK', opts, async () => {
  const backupRoot = path.join(BASE, 'backups-copyfail');
  const release = await holdOpen(path.join(LIVE, 'data', 'uploads', UPLOAD));
  let r;
  try { r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot })); } finally { await release(); }
  assert.equal(r.code, 1, r.out);
  assert.ok(r.out.includes(NOT_VERIFIED), r.out);
  assert.ok(r.out.includes('failed.'), r.out);
  const [dir] = backupDirs(backupRoot);
  assert.equal(fs.readFileSync(path.join(backupRoot, dir, 'report.txt'), 'utf8').trimEnd().split('\n').at(-1), 'RESULT: OK', 'only the copy gate stopped it');
  assert.ok(!fs.existsSync(noteFile()), 'no note');
});

test('the RESULT: OK, exit-code and SHA256 gates each stop the note on their own (a stub dbcheck in the fixture)', opts, async () => {
  const real = path.join(LIVE, 'server-setup', 'dbcheck.js'); const saved = path.join(BASE, 'dbcheck.js.real');
  fs.renameSync(real, saved);
  // test-only stand-in: writes a report the way dbcheck does (--out), with one gate broken per STUB_MODE
  fs.writeFileSync(real, [
    "const fs = require('fs'); const a = process.argv.slice(2); const mode = process.env.STUB_MODE;",
    "fs.writeFileSync(a[2], 'stub copy');",
    "const lines = mode === 'no-sha' ? [] : ['SHA256 ' + 'a'.repeat(64)];",
    "lines.push('INTEGRITY ok', 'FILES present=0 missing=0 bytes=0', mode === 'no-ok' ? 'RESULT: PROBLEM (stub)' : 'RESULT: OK');",
    "fs.writeFileSync(a[a.indexOf('--out') + 1], lines.join('\\n') + '\\n'); console.log(lines.join('\\n'));",
    "process.exit(mode === 'exit1' ? 1 : 0);",
  ].join('\n'));
  try {
    // control: with every gate satisfied the same stub gives BACKUP VERIFIED, so each failure below is caused by its one gate
    const control = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot: path.join(BASE, 'backups-stub-ok'), STUB_MODE: 'ok' }));
    assert.equal(control.code, 0, control.out);
    assert.ok(control.out.includes('BACKUP VERIFIED') && fs.existsSync(noteFile()), control.out);
    fs.rmSync(noteFile());
    for (const mode of ['no-ok', 'exit1', 'no-sha']) {
      const backupRoot = path.join(BASE, 'backups-stub-' + mode);
      const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot, STUB_MODE: mode }));
      assert.equal(r.code, 1, `${mode}:\n${r.out}`);
      assert.ok(r.out.includes(NOT_VERIFIED) && !r.out.includes('BACKUP VERIFIED'), `${mode}:\n${r.out}`);
      assert.ok(!fs.existsSync(noteFile()), `${mode}: no note`);
      assert.equal(backupDirs(backupRoot).length, 1, `${mode}: it got as far as the copy`);
    }
  } finally { fs.rmSync(real, { force: true }); fs.renameSync(saved, real); }
});

let happyRoot, happyDir;
test('happy path: BACKUP VERIFIED, a complete dated folder, and the note', opts, async () => {
  happyRoot = path.join(BASE, 'backups');
  const liveDb = path.join(LIVE, 'data', 'dentflow.db');
  // as on the evening: 1.1 has just written something and was stopped without a clean close, so the newest rows
  // live only in the -wal file next to the database
  const s = await startServer(LIVE, { dataDir: path.join(LIVE, 'data') });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'ceo@dentflow.local', password: 'demo1234' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const made = await fetch(base + '/api/projects', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ name: 'WAL ONLY PROJECT', department_id: 1 }) });
    assert.ok(made.ok, `create project: ${made.status} ${await made.text()}`);
  } finally { await s.stop(); }
  assert.ok(fs.statSync(liveDb + '-wal').size > 0, 'the newest rows are in the -wal');
  const before = sha(liveDb);
  const r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'), await envFor({ backupRoot: happyRoot }));
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes('BACKUP VERIFIED'), r.out);
  assert.ok(!r.out.includes('NOT VERIFIED'), r.out);
  const dirs = backupDirs(happyRoot);
  assert.equal(dirs.length, 1, dirs.join(', '));
  assert.match(dirs[0], /^before-1\.2-\d{4}-\d{2}-\d{2}-\d{4}$/);
  happyDir = path.join(happyRoot, dirs[0]);
  for (const f of ['dentflow.db', 'report.txt', path.join('uploads', UPLOAD), path.join('branding', LOGO), path.join('code-1.1', 'server.js'), path.join('code-1.1', 'tools', 'backup-before-update.bat'), path.join('code-1.1', 'server-setup', 'dbcheck.js'), path.join('code-1.1', 'public', 'index.html')]) {
    assert.ok(fs.existsSync(path.join(happyDir, f)), `${f} is in the backup`);
  }
  assert.ok(!fs.existsSync(path.join(happyDir, 'code-1.1', 'data')), 'no data in code-1.1');
  assert.ok(!fs.existsSync(path.join(happyDir, 'code-1.1', 'tests')), 'no tests in code-1.1');
  const report = fs.readFileSync(path.join(happyDir, 'report.txt'), 'utf8').trimEnd().split('\n');
  assert.equal(report.at(-1), 'RESULT: OK');
  assert.match(report[0], /^SHA256 [0-9a-f]{64}$/);
  const dbSha = sha(path.join(happyDir, 'dentflow.db'));
  assert.equal(report[0], 'SHA256 ' + dbSha);
  const note = fs.readFileSync(noteFile(), 'utf8');
  assert.ok(note.includes(happyDir), note);
  assert.match(note, /\b[0-9a-f]{64}\b/);
  assert.ok(note.includes(dbSha), 'the note carries the sha256 of the database copy');
  assert.equal(sha(liveDb), before, 'the live database file was only read');
  assert.ok(fs.existsSync(liveDb + '-wal'), 'the live -wal is left where it was');
  const copy = new DatabaseSync(path.join(happyDir, 'dentflow.db'), { readOnly: true });
  try { assert.equal(copy.prepare(`SELECT COUNT(*) n FROM projects WHERE name='WAL ONLY PROJECT'`).get().n, 1, 'the row that was only in the -wal is in the backup'); } finally { copy.close(); }
});

test('make-test-copy: a fresh, neutralised test copy with both start files; a second run renames the first', opts, async () => {
  const testRoot = path.join(BASE, 'testcopy');
  const env = await envFor({ testRoot });
  const bat = path.join(PKG, 'tools', 'make-test-copy.bat');
  const r = await runBat(bat, env);
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes('TEST COPY READY'), r.out);
  assert.ok(r.out.split(/\r?\n/)[0].includes(testRoot) && r.out.split(/\r?\n/)[0].includes(LIVE), 'the first line names the resolved folders');
  const db = path.join(testRoot, 'data', 'dentflow.db');
  for (const f of [db, path.join(testRoot, 'data', 'verified-backup-before-1.2.txt'), path.join(testRoot, 'data', 'uploads', UPLOAD), path.join(testRoot, 'data', 'branding', LOGO),
    path.join(testRoot, 'code-1.1', 'server.js'), path.join(testRoot, 'code-1.2', 'server.js'), path.join(testRoot, 'code-1.2', 'server-setup', 'dbcheck.js')]) {
    assert.ok(fs.existsSync(f), `${f} exists`);
  }
  assert.ok(!fs.existsSync(path.join(testRoot, 'code-1.1', 'data')) && !fs.existsSync(path.join(testRoot, 'code-1.1', 'tests')));
  const conn = new DatabaseSync(db, { readOnly: true });
  try {
    const setting = (k) => (conn.prepare(`SELECT value FROM settings WHERE key=?`).get(k) || {}).value;
    for (const k of ['smtp_host', 'smtp_user', 'smtp_pass', 'smtp_from', 'backup_dir', 'backup_hour', 'public_url']) assert.equal(setting(k), '', `${k} is blank in the test copy`);
    assert.equal(setting('logo_file'), LOGO, 'other settings are kept');
  } finally { conn.close(); }
  const live = new DatabaseSync(path.join(LIVE, 'data', 'dentflow.db'), { readOnly: true });
  try { assert.equal(live.prepare(`SELECT value FROM settings WHERE key='smtp_host'`).get().value, 'smtp.example.invalid', 'the live settings are untouched'); } finally { live.close(); }

  const SET_LINES = ['set "DATA_DIR=%~dp0data"', 'set "PORT=8091"', 'set "HOST=127.0.0.1"', 'set "SESSION_COOKIE=dfsession_test"', 'set "DENTFLOW_TEST=1"', 'set "REQUIRE_EXISTING_DB=1"'];
  for (const v of ['1.2', '1.1']) {
    const file = path.join(testRoot, `start-test-${v}.bat`);
    const raw = fs.readFileSync(file);
    for (let i = 0; i < raw.length; i++) if (raw[i] === 0x0a) assert.equal(raw[i - 1], 0x0d, `start-test-${v}.bat uses CRLF`);
    const lines = raw.toString('utf8').split('\r\n');
    let at = -1;
    for (const want of SET_LINES) { const i = lines.indexOf(want); assert.ok(i > at, `start-test-${v}.bat has ${want} in order`); at = i; }
    const check = lines.findIndex((l) => l.includes('code-1.2\\server-setup\\dbcheck.js') && l.includes(' report '));
    const ok = lines.indexOf('echo DATA CHECK OK');
    const onlyCheck = lines.indexOf('if "%DF_CHECK_ONLY%"=="1" exit /b 0');
    const server = lines.indexOf(`node --disable-warning=ExperimentalWarning code-${v}\\server.js`);
    assert.ok(at < check && check < ok && ok < onlyCheck && onlyCheck < server, `start-test-${v}.bat: set lines, data check, DATA CHECK OK, DF_CHECK_ONLY exit, then the server`);
  }

  // DF_CHECK_ONLY=1: the data check only. The structure check above proves it exits before the server line (port 8091 is never bound).
  for (const v of ['1.2', '1.1']) {
    const c = await runBat(path.join(testRoot, `start-test-${v}.bat`), { ...env, DF_CHECK_ONLY: '1' }, { timeoutMs: 60000 });
    assert.equal(c.code, 0, c.out);
    assert.ok(c.out.includes('DATA CHECK OK'), c.out);
    assert.ok(!c.out.includes('is running'), 'no server was started');
  }

  // a second run renames the first test copy and builds a fresh one
  const again = await runBat(bat, env);
  assert.equal(again.code, 0, again.out);
  const renamed = fs.readdirSync(BASE).filter((n) => /^testcopy-\d{4}-\d{2}-\d{2}-\d{4}$/.test(n));
  assert.equal(renamed.length, 1, fs.readdirSync(BASE).join(', '));
  assert.ok(fs.existsSync(path.join(BASE, renamed[0], 'start-test-1.2.bat')), 'the old copy is kept under the new name');
  assert.ok(fs.existsSync(path.join(testRoot, 'data', 'dentflow.db')) && fs.existsSync(path.join(testRoot, 'start-test-1.2.bat')), 'a fresh copy was made');
});

test('make-test-copy: when the live data check says PROBLEM, the copy is reported as not usable and the tool exits 1', opts, async () => {
  const testRoot = path.join(BASE, 'testcopy-problem');
  const file = path.join(LIVE, 'data', 'uploads', UPLOAD); const aside = path.join(BASE, UPLOAD);
  fs.renameSync(file, aside);
  let r;
  try { r = await runBat(path.join(PKG, 'tools', 'make-test-copy.bat'), await envFor({ testRoot })); } finally { fs.renameSync(aside, file); }
  assert.equal(r.code, 1, r.out);
  assert.ok(r.out.includes('TEST COPY NOT USABLE'), r.out);
  assert.ok(!r.out.includes('TEST COPY READY'), r.out);
  // it is still neutralised, and its start file refuses at the data check
  const conn = new DatabaseSync(path.join(testRoot, 'data', 'dentflow.db'), { readOnly: true });
  try { assert.equal(conn.prepare(`SELECT value FROM settings WHERE key='smtp_host'`).get().value, ''); } finally { conn.close(); }
  const c = await runBat(path.join(testRoot, 'start-test-1.2.bat'), { ...(await envFor({ testRoot })), DF_CHECK_ONLY: '1' }, { timeoutMs: 60000 });
  assert.equal(c.code, 1, c.out);
  assert.ok(!c.out.includes('DATA CHECK OK') && c.out.includes('Roots was not started'), c.out);
});

test('after the update: 1.2 starts on the data, then check-after-update says RESULT: OK and ALL SAME', opts, async () => {
  assert.ok(happyDir, 'needs the happy-path backup');
  // the update itself (spec 13.2 step 6): copy the package over the live folder
  fs.cpSync(PKG, LIVE, { recursive: true, force: true });
  const ro = new DatabaseSync(path.join(LIVE, 'data', 'dentflow.db'), { readOnly: true });
  let readBefore; try { readBefore = ro.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1`).get().n; } finally { ro.close(); }
  assert.ok(readBefore >= 5);
  const s = await startServer(LIVE, { dataDir: path.join(LIVE, 'data'), env: { REQUIRE_EXISTING_DB: '1' } });
  await s.stop();
  assert.ok(s.logs.some((l) => l.includes('Roots 1.2.0 is running.')), s.logs.join('\n'));
  assert.ok(s.logs.some((l) => l.includes(`One-time clean-up: ${readBefore} read notifications removed (unread kept)`)), s.logs.join('\n'));
  assert.ok(!fs.existsSync(noteFile()), 'the note was used and renamed');
  // the owner opened a request and a paper before step 8: "Seen by" records (item_views, new in 1.2, so never in the 1.1
  // backup) are not business data and are allowed to differ like notifications (A11 fix round 1, M1)
  const rw = new DatabaseSync(path.join(LIVE, 'data', 'dentflow.db'));
  try {
    const owner = rw.prepare(`SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1`).get().id;
    const seen = rw.prepare(`INSERT INTO item_views (entity_type, entity_id, user_id, first_at) VALUES (?,?,?,?)`);
    seen.run('request', 1, owner, new Date().toISOString()); seen.run('file', 1, owner, new Date().toISOString());
  } finally { rw.close(); }

  const r = await runBat(path.join(LIVE, 'tools', 'check-after-update.bat'), await envFor({ backupRoot: happyRoot }));
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.includes('RESULT: OK'), r.out);
  assert.ok(r.out.includes(happyDir), 'it names the backup it compared with');
  const meaningful = r.out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('Press any key'));
  assert.equal(meaningful.at(-1), 'ALL SAME', r.out);
  assert.ok(r.out.includes('IGNORED notifications') && r.out.includes('IGNORED settings'), r.out);
  assert.ok(r.out.includes('IGNORED item_views') && !r.out.includes('DIFFERENT item_views'), 'item_views has rows and is still allowed to differ\n' + r.out);
  for (const t of ['inst_categories', 'stage_templates', 'stage_template_items']) assert.ok(r.out.includes('IGNORED ' + t) && !r.out.includes('DIFFERENT ' + t), t + ' is seeded at the first start and is allowed to differ\n' + r.out);

  // with no backup to compare with, it says so and fails
  const none = await runBat(path.join(LIVE, 'tools', 'check-after-update.bat'), await envFor({ backupRoot: path.join(BASE, 'no-backups-here') }));
  assert.equal(none.code, 1, none.out);
  assert.ok(none.out.includes('No backup report was found'), none.out);

  // several backup folders: it compares with the newest, and a difference there means exit 1 and DIFFERENCES
  const several = path.join(BASE, 'backups-several');
  const happyReport = fs.readFileSync(path.join(happyDir, 'report.txt'), 'utf8');
  const older = path.join(several, 'before-1.2-2000-01-01-0000'); const newer = path.join(several, 'before-1.2-2000-01-01-0001');
  fs.mkdirSync(older, { recursive: true }); fs.mkdirSync(newer, { recursive: true });
  fs.writeFileSync(path.join(older, 'report.txt'), happyReport); // identical: comparing with this one would say ALL SAME
  const tampered = happyReport.replace(/^TABLE projects rows=(\d+) maxrowid=(\d+)$/m, (_, n, m) => `TABLE projects rows=${Number(n) - 1} maxrowid=${Number(m) - 1}`);
  assert.notEqual(tampered, happyReport);
  fs.writeFileSync(path.join(newer, 'report.txt'), tampered); // as if one project was added after this backup
  const diff = await runBat(path.join(LIVE, 'tools', 'check-after-update.bat'), await envFor({ backupRoot: several }));
  assert.equal(diff.code, 1, diff.out);
  assert.ok(diff.out.includes(`Compared with the backup "${newer}"`), diff.out);
  assert.match(diff.out, /^DIFFERENT projects rows \d+ -> \d+/m);
  assert.equal(diff.out.split(/\r?\n/).find((l) => l.startsWith('DIFFERENCES:')), 'DIFFERENCES: projects', diff.out);
  assert.ok(!/^ALL SAME$/m.test(diff.out), diff.out);
  assert.ok(diff.out.includes('Differences found') && diff.out.includes('During a rollback to 1.1 (R1): differences are expected'), diff.out);
});

test('the live start.bat sets REQUIRE_EXISTING_DB=1, so it refuses a missing database instead of creating an empty one', opts, async () => {
  const text = fs.readFileSync(path.join(REPO_ROOT, 'start.bat'), 'utf8').split(/\r\n/);
  const req = text.indexOf('set "REQUIRE_EXISTING_DB=1"'); const run = text.indexOf('node --disable-warning=ExperimentalWarning server.js');
  assert.ok(req > 0 && req < run, 'set before the server line');
  assert.ok(/^export REQUIRE_EXISTING_DB=1$/m.test(fs.readFileSync(path.join(REPO_ROOT, 'start.sh'), 'utf8')), 'start.sh too');

  // run a copy of start.bat next to a copy of server.js, with an empty data folder
  const dir = path.join(BASE, 'fresh-start'); fs.mkdirSync(dir);
  fs.copyFileSync(path.join(REPO_ROOT, 'start.bat'), path.join(dir, 'start.bat'));
  fs.copyFileSync(path.join(REPO_ROOT, 'server.js'), path.join(dir, 'server.js'));
  const port = String(await freePort()); assert.ok(!FORBIDDEN_PORTS.has(port));
  const env = { ...(await envFor({})), PORT: port, HOST: '127.0.0.1' };
  const r = await runBat(path.join(dir, 'start.bat'), env, { timeoutMs: 30000 });
  assert.ok(r.out.includes('REQUIRE_EXISTING_DB is set but there is no Roots database in'), r.out);
  assert.ok(r.out.includes('There is no Roots database in the data folder here'), r.out);
  assert.ok(!fs.existsSync(path.join(dir, 'data', 'dentflow.db')), 'no database was created');
});
