// Task 36 (spec 12.4, 12.6): the go-live evening and both ways back, rehearsed on a demo copy set up like the live folder,
// following spec 13.2 steps 2-8 and 13.4 R1 and R2 word for word:
//   - the live-like folder is DentFlow 1.1 (`git archive 6c70258`) with --demo data, an uploaded file, a logo, a Setup → Backup
//     folder and read notifications, as in Task 34; DentFlow 1.1 is running in it from start.bat;
//   - 13.2: (2) copy tools and server-setup from the extracted 1.2 package into the live folder; (3) Setup → Backup → "Run backup now"
//     until "database saved"; (4) close DentFlow (Ctrl+C, Y, close the window) and check the address can't be reached;
//     (5) tools\backup-before-update.bat: BACKUP VERIFIED; (6) copy the package over the live folder, replacing files;
//     (7) start.bat: "Roots 1.2.0 is running." (1.2 calls the app Roots, spec C12; 1.1 still says "DentFlow is running."), "Time zone: ...", "One-time clean-up: N read notifications removed (unread kept)",
//     no error text; (8) tools\check-after-update.bat: RESULT: OK, ending with ALL SAME;
//   - R1: close DentFlow; copy everything inside the backup's code-1.1 over the folder; start.bat (1.1 starts);
//     check-after-update.bat: RESULT: OK and ALL SAME (nothing was entered since the update);
//   - staff then work on 1.1 (a project is added), so R2 has something to lose;
//   - R2: close DentFlow; move data\dentflow.db, -wal and -shm into data-set-aside; copy dentflow.db from the backup folder into data;
//     R1 steps 2 and 3; check-after-update.bat: RESULT: OK and ALL SAME against the go-live report (the project added on 1.1 is gone).
// Prints REHEARSAL OK only when every check passed; exits 1 otherwise.
//
// "Double-click start.bat" is the real start.bat of the folder, run by cmd.exe in its own hidden console window with the output
// written to a log file. "Ctrl+C, Y, close the window" is a real Ctrl+C sent to that console (GenerateConsoleCtrlEvent), then the
// window is closed. After 1.2 is closed this way its -wal must be 0 bytes or gone (the clean shutdown of spec 17.20).
//
// SAFETY (pre-flight F1, F40). Everything lives in one folder under os.tmpdir(). DentFlow runs on one free port on 127.0.0.1 (never
// 8080 or 8091) with DATA_DIR, PORT and HOST built by buildEnv(). Every tool run sets ALL of DF_LIVE_PORT, DF_LIVE_DIR,
// DF_BACKUP_ROOT, DF_TEST_ROOT and DF_ASSUME_YES, and each path and the port are asserted before anything is spawned. Every
// window started here is closed in finally; anything still listening on the rehearsal port is stopped too.
// Windows only. Run: node tests/tools/rehearsal.mjs   (REHEARSAL_VERBOSE=1 prints every tool's output)
import assert from 'node:assert/strict';
import { spawn, execFileSync, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT, SCRUB, buildEnv, freePort } from '../helpers/demo-server.mjs';
import { Client, ADMIN, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const V11_COMMIT = '6c70258';
const TMP = path.resolve(os.tmpdir());
const FORBIDDEN_PORTS = new Set(['8080', '8091']);
const UPLOAD = 'rehearsal-plan.pdf', LOGO = 'logo-rehearsal.png';
const VERBOSE = process.env.REHEARSAL_VERBOSE === '1';
const IGNORED = ['notifications', 'settings', 'sessions', 'logins', 'activity', 'item_views', 'inst_categories', 'stage_templates', 'stage_template_items'];
// item_views ("Seen by") is made by 1.2's first start; after R2 (the 1.1 backup's database put back) neither report has it,
// so compare does not list it at all. Likewise inst_categories, stage_templates and stage_template_items (seeded at 1.6's first start). The rest exist in 1.1 too.
const NEW_IN_1_2 = new Set(['item_views', 'inst_categories', 'stage_templates', 'stage_template_items']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (line) => console.log(line);
const underTmp = (p) => { const rel = path.relative(TMP, path.resolve(p)); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
const rmrf = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
const fileSize = (f) => (fs.existsSync(f) ? fs.statSync(f).size : null);
const killTree = (pid) => { try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ } };

let BASE, LIVE, PKG, BACKUPS, NIGHTLY, LOGS, PORT;
const windows = new Map(); // the cmd.exe windows this script started for start.bat -> { node: the node.exe it started there }

// Stops one window this script started, and the DentFlow in it. Only these recorded process numbers are ever stopped, and
// only after checking they are still that program (cmd.exe; node.exe whose parent is that window), so a number Windows has
// reused for another program, or a foreign program on the port, is never touched.
function killOwn(cmdPid) {
  const w = windows.get(cmdPid); if (!w) return;
  const who = (pid) => { try { return ps(`$p = Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}"; if ($p) { $p.Name + ' ' + $p.ParentProcessId }`); } catch { return ''; } };
  if (w.node && who(w.node) === `node.exe ${cmdPid}`) { try { execFileSync('taskkill', ['/PID', String(w.node), '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already gone */ } }
  if (who(cmdPid).startsWith('cmd.exe ')) killTree(cmdPid);
  windows.delete(cmdPid);
}

function git(...args) {
  for (const exe of ['git', 'C:\\Program Files\\Git\\cmd\\git.exe']) {
    try { return execFileSync(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  throw new Error('git was not found');
}

// The caller's shell never leaks in: no DATA_DIR, PORT, HOST, DENTFLOW_* or DF_* from outside.
function cleanBase() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (SCRUB.includes(k.toUpperCase()) || k.toUpperCase().startsWith('DF_')) delete env[k];
  return env;
}

// The environment of one tool run (pre-flight F40): every DF_* set, every path inside the temp folder, the port not a reserved one.
function toolEnv() {
  const temp = path.join(BASE, 'temp'); fs.mkdirSync(temp, { recursive: true }); // check-after-update writes its report to %TEMP%
  const env = { ...cleanBase(), TEMP: temp, TMP: temp, DF_LIVE_PORT: String(PORT), DF_LIVE_DIR: LIVE, DF_BACKUP_ROOT: BACKUPS, DF_TEST_ROOT: path.join(BASE, 'unused-test-copy'), DF_ASSUME_YES: '1' };
  for (const k of ['DF_LIVE_PORT', 'DF_LIVE_DIR', 'DF_BACKUP_ROOT', 'DF_TEST_ROOT', 'DF_ASSUME_YES']) assert.ok(env[k], `${k} must be set for every tool run`);
  for (const k of ['DF_LIVE_DIR', 'DF_BACKUP_ROOT', 'DF_TEST_ROOT', 'TEMP']) assert.ok(underTmp(env[k]), `${k}=${env[k]} must be inside ${TMP}`);
  assert.match(env.DF_LIVE_PORT, /^\d+$/);
  assert.ok(!FORBIDDEN_PORTS.has(env.DF_LIVE_PORT), `DF_LIVE_PORT ${env.DF_LIVE_PORT} is a reserved port`);
  return env;
}

// Runs one .bat of the live-like folder through cmd /c and returns { code, out }. Its closing "pause" reads nothing and ends.
function runBat(bat, { timeoutMs = 300000 } = {}) {
  assert.ok(underTmp(bat), `${bat} must be inside ${TMP}`);
  const env = toolEnv();
  return new Promise((resolve, reject) => {
    const child = spawn('cmd.exe', ['/d', '/s', '/c', `"${bat}"`], { cwd: path.dirname(bat), env, windowsVerbatimArguments: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { killTree(child.pid); reject(new Error(`${path.basename(bat)} did not finish in ${timeoutMs / 1000} s.\n${out}`)); }, timeoutMs);
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); if (VERBOSE) console.log(`----- ${path.basename(bat)} -> ${code}\n${out}`); resolve({ code, out }); });
  });
}
const meaningful = (out) => out.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('Press any key'));

const listening = (port) => new Promise((resolve) => { const c = net.connect(port, '127.0.0.1'); c.once('connect', () => { c.destroy(); resolve(true); }); c.once('error', () => resolve(false)); });

function ps(script, env) {
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', env: env || cleanBase(), windowsHide: true });
  if (r.status !== 0) throw new Error(`PowerShell failed (${r.status}): ${r.stdout}${r.stderr}`);
  return r.stdout.trim();
}

// "Double-click start.bat in File Explorer": the folder's own start.bat, in its own (hidden) console window, so that a real Ctrl+C
// can be sent to it later. The window's output goes to a log file. Returns { pid, log, lines() }.
async function startBat(label) {
  assert.ok(!(await listening(PORT)), `port ${PORT} must be free before DentFlow starts`);
  // (buildEnv's repo-data guard looks at this checkout's data folder; the live-like folder's own data is the point here, and it is under TMP)
  const cfg = await buildEnv({ dataDir: path.join(LIVE, 'data'), port: PORT, testCopy: false });
  assert.equal(cfg.env.HOST, '127.0.0.1'); assert.equal(cfg.env.PORT, String(PORT)); assert.ok(!FORBIDDEN_PORTS.has(cfg.env.PORT));
  assert.ok(underTmp(cfg.env.DATA_DIR), cfg.env.DATA_DIR); assert.equal(cfg.env.DENTFLOW_TEST, undefined, 'started the way the live one is');
  const bat = path.join(LIVE, 'start.bat'), log = path.join(LOGS, `${label}.log`);
  assert.ok(underTmp(bat) && underTmp(log));
  const env = { ...cleanBase(), ...cfg.env };
  const q = (s) => s.replace(/'/g, "''");
  const pid = Number(ps(`$p = Start-Process -FilePath cmd.exe -ArgumentList '/d /c ""${q(bat)}" > "${q(log)}" 2>&1"' -WorkingDirectory '${q(LIVE)}' -WindowStyle Hidden -PassThru; $p.Id`, env));
  assert.ok(pid > 0, 'the window started');
  windows.set(pid, { node: 0 });
  const lines = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split(/\r?\n/) : []);
  const end = Date.now() + 30000;
  for (;;) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/api/branding`, { signal: AbortSignal.timeout(1000) }); if (r.status === 200) break; } catch { /* not yet */ }
    if (Date.now() > end) throw new Error(`DentFlow did not answer within 30 s (${label}):\n${lines().join('\n')}`);
    await sleep(100);
  }
  // the node.exe that start.bat started in this window (so closing can wait for it to finish)
  const node = Number(ps(`(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid} AND Name='node.exe'" | Select-Object -First 1).ProcessId`));
  assert.ok(node > 0, `node.exe runs in the DentFlow window (${label})`);
  windows.get(pid).node = node;
  await sleep(300); // the start-up lines are printed around the moment it starts listening
  return { pid, node, log, lines };
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// "Close DentFlow: click the black DentFlow window, press Ctrl+C, answer Y, and close it." A real Ctrl+C goes to the window's console;
// once DentFlow has stopped, the window (still asking "Terminate batch job (Y/N)?") is closed.
async function closeDentFlow(win) {
  const script = [
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class DfCtl { [DllImport(\"kernel32.dll\")] public static extern bool AttachConsole(uint p); [DllImport(\"kernel32.dll\")] public static extern bool FreeConsole(); [DllImport(\"kernel32.dll\")] public static extern bool SetConsoleCtrlHandler(IntPtr h, bool a); [DllImport(\"kernel32.dll\")] public static extern bool GenerateConsoleCtrlEvent(uint e, uint g); }'",
    '[void][DfCtl]::FreeConsole()',
    `if (-not [DfCtl]::AttachConsole(${Number(win.pid)})) { exit 2 }`,
    '[void][DfCtl]::SetConsoleCtrlHandler([IntPtr]::Zero, $true)',
    'if (-not [DfCtl]::GenerateConsoleCtrlEvent(0, 0)) { exit 3 }',
    'Start-Sleep -Milliseconds 300',
    '[void][DfCtl]::FreeConsole()',
    'exit 0',
  ].join('; ');
  // a Ctrl+C that ever reached this script by mistake must not stop the rehearsal half-way (its clean-up would not run)
  const ignore = () => console.log('  (a Ctrl+C reached the rehearsal itself and was ignored)');
  process.on('SIGINT', ignore);
  let r;
  try { r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', env: cleanBase(), windowsHide: true }); } finally { setTimeout(() => process.off('SIGINT', ignore), 2000); }
  assert.equal(r.status, 0, `Ctrl+C could not be sent to the DentFlow window (${r.status}): ${r.stdout}${r.stderr}`);
  const end = Date.now() + 15000;
  while (alive(win.node)) { if (Date.now() > end) throw new Error('DentFlow was still running 15 s after Ctrl+C:\n' + win.lines().join('\n')); await sleep(100); }
  windows.get(win.pid).node = 0; // it has exited: never signal that number again
  killOwn(win.pid); // answer Y and close the window
  await sleep(300);
  assert.equal(await listening(PORT), false, `http://127.0.0.1:${PORT} can't be reached`);
}

async function signIn(email, pw) {
  const c = new Client(`http://127.0.0.1:${PORT}`);
  const r = await c.login(email, pw);
  assert.equal(r.status, 200, `sign-in ${email}: ${r.status} ${r.text}`);
  return c;
}

// the newest before-1.2-* backup folder
const backupDir = () => { const all = fs.readdirSync(BACKUPS).filter((n) => /^before-1\.2-\d{4}-\d{2}-\d{2}-\d{4}$/.test(n)).sort(); assert.equal(all.length, 1, all.join(', ')); return path.join(BACKUPS, all[0]); };

async function checkAfterUpdate(stage) {
  const r = await runBat(path.join(LIVE, 'tools', 'check-after-update.bat'));
  const lines = meaningful(r.out);
  assert.equal(r.code, 0, `${stage}: check-after-update exited ${r.code}:\n${r.out}`);
  assert.ok(lines.includes('RESULT: OK'), `${stage}: RESULT: OK\n${r.out}`);
  assert.equal(lines.at(-1), 'ALL SAME', `${stage}: ends with ALL SAME\n${r.out}`);
  for (const t of IGNORED) {
    const absent = NEW_IN_1_2.has(t) && !lines.some((l) => l.split(' ').includes(t));
    assert.ok(lines.includes(`IGNORED ${t}`) || absent, `${stage}: ${t} is allowed to differ\n${r.out}`);
  }
  return 'RESULT: OK, ALL SAME';
}

const projectsNamed = (dir, name) => withReadOnly(dir, (db) => db.prepare(`SELECT COUNT(*) n FROM projects WHERE name=?`).get(name).n);
function withReadOnly(file, fn) { const db = new DatabaseSync(file, { readOnly: true }); try { return fn(db); } finally { db.close(); } }

async function main() {
  assert.equal(process.platform, 'win32', 'the go-live tools are Windows batch files');
  BASE = fs.mkdtempSync(path.join(TMP, 'dentflow-rehearsal-'));
  assert.ok(underTmp(BASE));
  LIVE = path.join(BASE, 'dentflow'); PKG = path.join(BASE, 'Downloads', 'dentflow-1.2'); BACKUPS = path.join(BASE, 'DentFlow-backups');
  NIGHTLY = path.join(BASE, 'OneDrive', 'DentFlow-backups'); LOGS = path.join(BASE, 'windows');
  for (const d of [BACKUPS, NIGHTLY, LOGS]) fs.mkdirSync(d, { recursive: true });
  PORT = await freePort();
  assert.ok(!FORBIDDEN_PORTS.has(String(PORT)), `port ${PORT} is reserved`);
  try {
    // ---------------------------------------------------------------- the live-like folder (as in Task 34)
    const tar = path.join(BASE, 'v11.tar');
    git('-C', REPO_ROOT, 'archive', '--format=tar', '-o', tar, V11_COMMIT);
    fs.mkdirSync(LIVE);
    execFileSync('tar', ['-xf', tar, '-C', LIVE], { stdio: 'ignore' });
    fs.rmSync(tar);
    assert.ok(fs.existsSync(path.join(LIVE, 'server.js')) && !fs.existsSync(path.join(LIVE, 'server-setup', 'dbcheck.js')) && !fs.existsSync(path.join(LIVE, 'tools')), 'the live-like folder is 1.1, without the 1.2 tools');
    // 1.1 --demo data, made through the same env rules, then extras that live data has
    const seedCfg = await buildEnv({ dataDir: path.join(BASE, 'seed'), testCopy: false });
    assert.ok(underTmp(seedCfg.env.DATA_DIR) && !FORBIDDEN_PORTS.has(seedCfg.env.PORT) && seedCfg.env.HOST === '127.0.0.1');
    fs.mkdirSync(seedCfg.env.DATA_DIR, { recursive: true });
    const seeder = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js', '--demo'], { cwd: LIVE, env: { ...cleanBase(), ...seedCfg.env }, stdio: 'ignore', windowsHide: true });
    try {
      const end = Date.now() + 30000;
      for (;;) { try { const r = await fetch(`http://127.0.0.1:${seedCfg.port}/api/branding`, { signal: AbortSignal.timeout(1000) }); if (r.status === 200) break; } catch { /* not yet */ } if (Date.now() > end) throw new Error('the 1.1 demo seed did not start'); await sleep(100); }
    } finally { killTree(seeder.pid); await new Promise((r) => (seeder.exitCode !== null ? r() : seeder.once('close', r))); }
    const seed = seedCfg.env.DATA_DIR;
    withDb(seed, (db) => {
      const admin = db.prepare(`SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1`).get().id;
      const project = db.prepare(`SELECT id, department_id FROM projects ORDER BY id LIMIT 1`).get();
      const body = Buffer.from('%PDF-1.4 rehearsal upload\n'.repeat(40));
      fs.writeFileSync(path.join(seed, 'uploads', UPLOAD), body);
      db.prepare(`INSERT INTO files (original_name, stored_name, mime, size, kind, title, department_id, project_id, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run('Plan.pdf', UPLOAD, 'application/pdf', body.length, 'document', 'Plan', project.department_id, project.id, admin, new Date().toISOString());
      fs.mkdirSync(path.join(seed, 'branding'), { recursive: true });
      fs.writeFileSync(path.join(seed, 'branding', LOGO), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]));
      const put = db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
      // Setup → Backup as on the laptop, at an hour that is not now (so no nightly run starts during the rehearsal); no email
      for (const [k, v] of [['logo_file', LOGO], ['backup_dir', NIGHTLY], ['backup_hour', String((new Date().getHours() + 12) % 24)], ['backup_keep', '30']]) put.run(k, v);
      // the sample people are @dentflow.local; 1.2 lets only the company's domains sign in (C5, A1), live staff are @mk-roots.com.
      // As if Setup → Email allowed both, so the demo accounts sign in after the update; 1.1 ignores this setting.
      put.run('email_domains', 'mk-roots.com,dentflow.local');
      const users = db.prepare(`SELECT id FROM users ORDER BY id`).all().map((u) => u.id);
      const st = db.prepare(`INSERT INTO notifications (user_id, type, title, body, link, read, created_at) VALUES (?,?,?,?,?,?,?)`);
      for (const u of users) { for (let i = 0; i < 3; i++) st.run(u, 'test', `Old read ${i}`, '', '', 1, new Date().toISOString()); st.run(u, 'test', 'Still unread', '', '', 0, new Date().toISOString()); }
    });
    fs.renameSync(seed, path.join(LIVE, 'data'));
    // the 1.2 package exactly as the owner gets it: the zip from tools\dev\make-package.ps1 (built into the temp folder;
    // -AllowDirty only so the rehearsal can also run on a tree with uncommitted changes), extracted into Downloads
    const dist = path.join(BASE, 'dist');
    const built = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-File', path.join(REPO_ROOT, 'tools', 'dev', 'make-package.ps1'), '-AllowDirty', '-OutDir', dist], { cwd: REPO_ROOT, encoding: 'utf8', env: cleanBase(), windowsHide: true });
    assert.equal(built.status, 0, `make-package failed:\n${built.stdout}${built.stderr}`);
    const zipSha = (/^SHA256 ([0-9a-f]{64})$/m.exec(built.stdout) || [])[1]; assert.ok(zipSha, built.stdout);
    fs.mkdirSync(path.dirname(PKG), { recursive: true });
    execFileSync('tar', ['-xf', path.join(dist, 'dentflow-1.2.0.zip'), '-C', path.dirname(PKG)], { stdio: 'ignore' });
    assert.ok(fs.existsSync(path.join(PKG, 'server.js')) && fs.existsSync(path.join(PKG, 'tools', 'backup-before-update.bat')), 'the zip unpacks to Downloads\\dentflow-1.2');
    for (const out of ['tests', 'data', path.join('tools', 'dev'), path.join('docs', 'release', '1.2.0-checksum.txt')]) assert.ok(!fs.existsSync(path.join(PKG, out)), `the package leaves out ${out}`);
    say(`1.2 package: dentflow-1.2.0.zip from make-package (SHA256 ${zipSha}), extracted to Downloads\\dentflow-1.2.`);

    // DentFlow 1.1 is running, as on the evening; someone signs in and works, so the newest rows sit in the -wal
    let win = await startBat('1.1-before');
    assert.ok(win.lines().some((l) => l.trim() === 'DentFlow is running.'), win.lines().join('\n'));
    const ceo11 = await signIn(DEMO.ceo, DEMO_PW);
    assert.equal((await ceo11.req('POST', '/api/projects', { name: 'Made on 1.1 before the update', department_id: 1 })).status, 200);
    say('Live-like folder: DentFlow 1.1 (6c70258) with --demo data, an upload, a logo and read notifications; DentFlow 1.1 is running.');

    // ---------------------------------------------------------------- 13.2, the evening
    // 2. copy tools and server-setup from the package into the live folder
    for (const d of ['tools', 'server-setup']) fs.cpSync(path.join(PKG, d), path.join(LIVE, d), { recursive: true, force: true });
    say('13.2 step 2: tools and server-setup copied from the 1.2 package into the live folder.');
    // 3. Setup → Backup → "Run backup now"; wait for "database saved"
    const admin11 = new Client(`http://127.0.0.1:${PORT}`);
    let r = await admin11.login(ADMIN.email, ADMIN.first);
    assert.equal(r.status, 200, r.text);
    assert.equal((await admin11.req('POST', '/api/me/password', { current: ADMIN.first, next: ADMIN.pw })).status, 200);
    r = await admin11.req('POST', '/api/backup/run');
    assert.equal(r.status, 200, r.text);
    assert.match(r.json.message, /database saved/);
    say(`13.2 step 3: Run backup now: "${r.json.message.split(' — ')[1]}".`);
    // 4. close DentFlow (Ctrl+C, Y) and check the address can't be reached
    await closeDentFlow(win);
    say(`13.2 step 4: DentFlow closed with Ctrl+C; http://127.0.0.1:${PORT} can't be reached.`);
    // 5. backup-before-update.bat → BACKUP VERIFIED
    r = await runBat(path.join(LIVE, 'tools', 'backup-before-update.bat'));
    assert.equal(r.code, 0, r.out);
    assert.ok(r.out.split(/\r?\n/).includes('BACKUP VERIFIED'), r.out);
    assert.ok(!r.out.includes('NOT VERIFIED'), r.out);
    const BK = backupDir();
    assert.ok(r.out.split(/\r?\n/)[0].includes(LIVE) && r.out.split(/\r?\n/)[0].includes(String(PORT)) && r.out.split(/\r?\n/)[0].includes(BACKUPS), 'the first line names the resolved folder, port and backup root');
    for (const f of ['dentflow.db', 'report.txt', path.join('uploads', UPLOAD), path.join('branding', LOGO), path.join('code-1.1', 'server.js'), path.join('code-1.1', 'start.bat'), path.join('code-1.1', 'tools', 'check-after-update.bat'), path.join('code-1.1', 'server-setup', 'dbcheck.js')]) assert.ok(fs.existsSync(path.join(BK, f)), `${f} is in the backup`);
    assert.equal(projectsNamed(path.join(BK, 'dentflow.db'), 'Made on 1.1 before the update'), 1, 'the work done on 1.1 just before is in the backup');
    say('13.2 step 5: BACKUP VERIFIED');
    // 6. copy the package over the live folder ("Replace the files in the destination"); it has no data folder
    fs.cpSync(PKG, LIVE, { recursive: true, force: true });
    say('13.2 step 6: the 1.2 package copied over the live folder.');
    // 7. start.bat: the three start-up lines, no error text
    const readBefore = withReadOnly(path.join(BK, 'dentflow.db'), (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1`).get().n);
    assert.ok(readBefore > 0);
    win = await startBat('1.2-after-update');
    const startup = win.lines().map((l) => l.trim());
    assert.ok(startup.includes('Roots 1.2.0 is running.'), startup.join('\n'));
    // the computer's own time zone, as Windows reports it to Node (on the office laptop: Africa/Cairo, spec 13.2 step 7)
    const tz = `Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
    assert.ok(startup.includes(tz), `${tz}\n${startup.join('\n')}`);
    const cleanup = `One-time clean-up: ${readBefore} read notifications removed (unread kept)`;
    assert.ok(startup.includes(cleanup), `${cleanup}\n${startup.join('\n')}`);
    assert.deepEqual(startup.filter((l) => /error|fail|warning|exception|cannot|could not|problem/i.test(l)), [], 'no error text in the window');
    say(`13.2 step 7: Roots 1.2.0 is running. | ${tz} | ${cleanup}`);
    // 8. check-after-update.bat → RESULT: OK, ALL SAME (DentFlow is running; the database is only read)
    say(`13.2 step 8: ${await checkAfterUpdate('after the update')}`);
    const me = await (await signIn(DEMO.ceo, DEMO_PW)).req('GET', '/api/me');
    assert.equal(me.json.version, '1.2.0');

    // ---------------------------------------------------------------- 13.4 R1, the usual way back
    // 1. close DentFlow; 1.2's clean shutdown leaves the -wal empty or gone
    await closeDentFlow(win);
    assert.ok(win.lines().some((l) => l.trim() === 'SIGINT: closing Roots...'), 'Roots 1.2 saw the Ctrl+C:\n' + win.lines().join('\n'));
    const wal = fileSize(path.join(LIVE, 'data', 'dentflow.db-wal'));
    assert.ok(wal === null || wal === 0, `after Ctrl+C the -wal is 0 bytes or absent (it is ${wal} bytes)`);
    say(`R1 step 1: Roots 1.2 closed with Ctrl+C; data\\dentflow.db-wal is ${wal === null ? 'absent' : '0 bytes'}.`);
    // 2. copy everything inside code-1.1 over the DentFlow folder, replacing
    fs.cpSync(path.join(BK, 'code-1.1'), LIVE, { recursive: true, force: true });
    // 3. start.bat: 1.1 starts
    win = await startBat('1.1-r1');
    assert.ok(win.lines().some((l) => l.trim() === 'DentFlow is running.') && !win.lines().some((l) => l.includes('1.2.0')), win.lines().join('\n'));
    const ceoR1 = await signIn(DEMO.ceo, DEMO_PW);
    assert.equal((await ceoR1.req('GET', '/api/me')).json.version, undefined, 'it is 1.1');
    assert.equal((await (await signIn(ADMIN.email, ADMIN.pw)).req('GET', '/api/overview')).status, 200, 'the coordinator opens the Overview on 1.1');
    say('R1 steps 2-3: code-1.1 copied back; DentFlow is running. (1.1)');
    // 4. check-after-update.bat → RESULT: OK; nothing was entered since the update, so it also ends with ALL SAME
    say(`R1 step 4: ${await checkAfterUpdate('R1')}`);
    // staff work on 1.1 after the rollback, so R2 has something to lose
    assert.equal((await ceoR1.req('POST', '/api/projects', { name: 'Made on 1.1 after R1', department_id: 1 })).status, 200);

    // ---------------------------------------------------------------- 13.4 R2, the last resort
    // 1. close DentFlow
    await closeDentFlow(win);
    // 2. move the database, its -wal and -shm into data-set-aside (kept)
    const aside = path.join(LIVE, 'data-set-aside');
    fs.mkdirSync(aside);
    const moved = [];
    for (const n of ['dentflow.db', 'dentflow.db-wal', 'dentflow.db-shm']) { const f = path.join(LIVE, 'data', n); if (fs.existsSync(f)) { fs.renameSync(f, path.join(aside, n)); moved.push(n); } }
    assert.ok(moved.includes('dentflow.db'), moved.join(', '));
    // 3. copy dentflow.db from the backup folder into data
    fs.copyFileSync(path.join(BK, 'dentflow.db'), path.join(LIVE, 'data', 'dentflow.db'));
    // 4. R1 steps 2 and 3
    fs.cpSync(path.join(BK, 'code-1.1'), LIVE, { recursive: true, force: true });
    win = await startBat('1.1-r2');
    assert.ok(win.lines().some((l) => l.trim() === 'DentFlow is running.') && !win.lines().some((l) => l.includes('1.2.0')), win.lines().join('\n'));
    const adminR2 = await signIn(ADMIN.email, ADMIN.pw); // the go-live snapshot was taken after the coordinator's first password change
    const names = (await adminR2.req('GET', '/api/overview')).json.projects.map((p) => p.name);
    assert.ok(names.includes('Made on 1.1 before the update') && !names.includes('Made on 1.1 after R1'), 'the data is the go-live snapshot');
    say(`R2 steps 1-4: ${moved.join(', ')} moved to data-set-aside; the backup's dentflow.db put back; code-1.1 copied back; DentFlow is running. (1.1)`);
    // 5. check-after-update.bat → RESULT: OK and ALL SAME against the go-live report
    say(`R2 step 5: ${await checkAfterUpdate('R2')}`);
    await closeDentFlow(win);
    assert.equal(projectsNamed(path.join(aside, 'dentflow.db'), 'Made on 1.1 before the update'), 1, 'the set-aside database is kept');
  } catch (e) { failed = e; throw e; } finally {
    // only the windows (and their DentFlow) this script started; a failing clean-up fails the run, unless it already failed
    try {
      for (const pid of [...windows.keys()]) killOwn(pid);
      await sleep(500);
      assert.equal(windows.size, 0);
      if (BASE) rmrf(BASE);
      assert.ok(!BASE || !fs.existsSync(BASE), `${BASE} was removed`);
    } catch (c) { if (!failed) throw new Error(`the clean-up failed: ${c.message}`); console.error(`(the clean-up also failed: ${c.message})`); }
  }
}
let failed = null;

// REHEARSAL OK is printed only once every check passed AND the clean-up has finished
main().then(() => { console.log('REHEARSAL OK'); process.exit(0); }, (e) => { console.error(`REHEARSAL FAILED: ${e.stack || e.message}`); process.exit(1); });
