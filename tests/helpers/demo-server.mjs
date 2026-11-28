// Starts a throwaway DentFlow server for tests. Every test-started server goes through buildEnv():
// a free port, HOST=127.0.0.1 and its own temp DATA_DIR. It refuses port 8080 (the live port)
// and kills the child process on any timeout, so nothing is left running.
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ERROR_RE = /Unexpected error|Something went wrong|^\s+at .*server\.js/;
const LOOPBACK_HOST = '127.0.0.1';
// variables that would change what the server does if they leaked in from the caller's shell
export const SCRUB = ['DATA_DIR', 'PORT', 'HOST', 'TRUST_PROXY', 'SESSION_COOKIE', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'MAX_UPLOAD_MB', 'MAX_MEDIA_MB', 'BACKUP_CHECK_MS', 'SWEEP_MS', 'SCHED_MS', 'PIECE_IDLE_MS', 'DENTFLOW_TEST', 'DENTFLOW_QA', 'REQUIRE_EXISTING_DB', 'DENTFLOW_ALLOW_AFTER_MOVE'];

export function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => (port === 8080 ? freePort().then(resolve, reject) : resolve(port)));
    });
  });
}

// The one place that decides how a test server is configured. Returns { env, port, dataDir, ownsDataDir }.
export async function buildEnv(opts = {}) {
  // Decide the port, merge the overrides, then validate the MERGED value the server will really parse (server.js: Number(process.env.PORT || 8080)).
  const wanted = opts.port ?? (opts.env && 'PORT' in opts.env ? opts.env.PORT : await freePort());
  // Test-copy mode (DENTFLOW_TEST=1) is the default, as in spec 17.21. { testCopy: false } runs the server the way the live one runs:
  // DENTFLOW_TEST is left out completely (launch() also scrubs it from the caller's shell), so email and backups are switched on.
  const testCopy = opts.testCopy !== false;
  const env = { DATA_DIR: opts.dataDir, PORT: String(wanted), HOST: LOOPBACK_HOST, ...(testCopy ? { DENTFLOW_TEST: '1' } : {}), ...(opts.env || {}) };
  if (!testCopy && 'DENTFLOW_TEST' in env) {
    if (String(env.DENTFLOW_TEST ?? '') !== '' && env.DENTFLOW_TEST !== '0') throw new Error('Refusing to start: testCopy:false and env.DENTFLOW_TEST disagree.');
    delete env.DENTFLOW_TEST;
  }
  const rawPort = typeof env.PORT === 'string' || typeof env.PORT === 'number' ? String(env.PORT).trim() : '';
  const port = /^\d+$/.test(rawPort) ? Number(rawPort) : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Refusing to start a test server: PORT must be a whole number from 1 to 65535 (got ${JSON.stringify(env.PORT)}); an empty PORT would make the server use the live port 8080.`);
  if (port === 8080) throw new Error('Refusing to start a test server on port 8080 (the live port).');
  if (opts.port != null && Number(opts.port) !== port) throw new Error(`Refusing to start: opts.port (${opts.port}) and env.PORT (${env.PORT}) disagree.`);
  env.PORT = String(port); // canonical form, so the server and the readiness probe use exactly the same number
  if (env.HOST !== LOOPBACK_HOST) throw new Error(`Refusing to start a test server on HOST=${env.HOST}; tests listen on ${LOOPBACK_HOST} only.`);
  let ownsDataDir = false;
  if (!env.DATA_DIR) { env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-test-')); ownsDataDir = true; }
  env.DATA_DIR = path.resolve(env.DATA_DIR);
  if (env.DATA_DIR === path.join(path.resolve(opts.root || REPO_ROOT), 'data')) throw new Error('Refusing to use the repo data folder as a test DATA_DIR.');
  return { env, port, dataDir: env.DATA_DIR, ownsDataDir };
}

// Every server started here is remembered until it has exited. A test that fails before it calls stop() must never leave a
// server behind or keep the test process waiting for it (the run would hang instead of failing): the child and its pipes
// do not keep this process alive, and when this process exits every server still running is killed.
const LIVE_CHILDREN = new Set();
let exitHook = false;
function track(child) {
  LIVE_CHILDREN.add(child);
  child.once('close', () => LIVE_CHILDREN.delete(child));
  if (!exitHook) { exitHook = true; process.on('exit', () => { for (const c of LIVE_CHILDREN) { try { c.kill(); } catch { /* already gone */ } } }); }
  child.unref(); child.stdout.unref(); child.stderr.unref();
}
export const liveServerCount = () => LIVE_CHILDREN.size;

function launch(cfg, args, root) {
  const base = { ...process.env };
  for (const k of SCRUB) delete base[k];
  const logs = [];
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js', ...args], { cwd: root, env: { ...base, ...cfg.env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const exited = new Promise((resolve) => child.once('close', (code, signal) => resolve(code ?? (signal ? 1 : 0))));
  const feed = (stream) => { let tail = ''; stream.setEncoding('utf8'); stream.on('data', (d) => { const parts = (tail + d).split(/\r?\n/); tail = parts.pop(); logs.push(...parts); }); stream.on('end', () => { if (tail) logs.push(tail); }); };
  feed(child.stdout); feed(child.stderr);
  track(child);
  // while someone waits for the server to finish, it does keep this process alive, so that wait always ends
  const holdOpen = () => { try { child.ref(); child.stdout.ref(); child.stderr.ref(); } catch { /* already closed */ } };
  const kill = async () => { holdOpen(); if (child.exitCode === null && child.signalCode === null) child.kill(); await exited; };
  const cleanup = () => { if (cfg.ownsDataDir) fs.rmSync(cfg.dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); };
  return { child, logs, exited, kill, cleanup };
}

// True when something already accepts connections on the port. A leftover server there would answer our readiness
// check instead of the new child, and the tests would silently run against its old data.
const portInUse = (port) => new Promise((resolve) => {
  const c = net.connect(port, '127.0.0.1');
  c.once('connect', () => { c.destroy(); resolve(true); });
  c.once('error', () => resolve(false));
});

export async function startDemo(opts = {}) {
  const root = path.resolve(opts.root || REPO_ROOT);
  const cfg = await buildEnv(opts);
  if (await portInUse(cfg.port)) { if (cfg.ownsDataDir) fs.rmSync(cfg.dataDir, { recursive: true, force: true }); throw new Error(`Port ${cfg.port} is already in use by another program. Stop it or pick another port.`); }
  const run = launch(cfg, opts.args || ['--demo'], root);
  const base = `http://127.0.0.1:${cfg.port}`;
  let stopped = false;
  const stop = async () => { if (stopped) return; stopped = true; await run.kill(); run.cleanup(); };
  const deadline = Date.now() + (opts.timeoutMs ?? 15000);
  let early = null; run.exited.then((c) => { early = c; });
  try {
    for (;;) {
      if (early !== null) throw new Error(`Server exited with code ${early} before it was ready.\n${run.logs.join('\n')}`);
      if (Date.now() > deadline) throw new Error(`Server was not ready in time.\n${run.logs.join('\n')}`);
      try { const r = await fetch(base + '/api/branding', { signal: AbortSignal.timeout(1000) }); if (r.status === 200) break; } catch { /* not listening yet */ }
      await new Promise((r) => setTimeout(r, 50));
    }
  } catch (e) { await stop(); throw e; }
  return { base, port: cfg.port, dataDir: cfg.dataDir, logs: run.logs, errors: () => run.logs.filter((l) => ERROR_RE.test(l)), stop };
}

// For start-ups that are expected to exit by themselves (for example a port already in use).
export async function runServer(opts = {}) {
  const root = path.resolve(opts.root || REPO_ROOT);
  const cfg = await buildEnv(opts);
  const run = launch(cfg, opts.args || ['--demo'], root);
  let timer;
  try {
    const timedOut = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Server did not exit within ${(opts.timeoutMs ?? 10000) / 1000} s.\n${run.logs.join('\n')}`)), opts.timeoutMs ?? 10000); });
    const code = await Promise.race([run.exited, timedOut]);
    return { code, logs: run.logs };
  } finally { clearTimeout(timer); await run.kill(); run.cleanup(); }
}
