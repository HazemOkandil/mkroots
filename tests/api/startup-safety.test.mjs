// Start-up safety: the data guard, REQUIRE_EXISTING_DB, the MOVED-TO-CLOUD.txt guard and the clean shutdown.
// Run: node --test tests/api/startup-safety.test.mjs
// Every server here goes through the harness env builder: a free port, 127.0.0.1 and a throwaway temp folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startDemo, runServer, buildEnv, REPO_ROOT } from '../helpers/demo-server.mjs';
import { withDb } from '../helpers/db.mjs';

const NOTE = 'dentflow-data.txt';
const GUARD_MSG = "DentFlow will not start: this data folder should hold DentFlow's data (dentflow-data.txt is here) but the database is missing or empty. Nothing was changed. Restore the data folder from a backup, or call the builder.";
const tmp = () => mkdtempSync(join(tmpdir(), 'dentflow-guard-'));
const gone = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
const listing = (dir) => readdirSync(dir).sort();
const text = (r) => r.logs.join('\n');

// A database file with the given statements run on it, closed again (no -wal left behind).
function makeDb(dir, sql) {
  const db = new DatabaseSync(join(dir, 'dentflow.db'));
  try { db.exec('PRAGMA journal_mode = DELETE'); db.exec(sql); } finally { db.close(); }
}

// Runs the body with a throwaway folder and always removes it.
async function inTemp(body) { const dir = tmp(); try { await body(dir); } finally { gone(dir); } }

test('data guard: note present, database missing -> exit 1, nothing created', async () => {
  await inTemp(async (dir) => {
    writeFileSync(join(dir, NOTE), 'x');
    const r = await runServer({ dataDir: dir, args: [], timeoutMs: 8000 });
    assert.equal(r.code, 1);
    assert.ok(text(r).includes(GUARD_MSG), text(r));
    assert.deepEqual(readdirSync(dir), [NOTE]);
    assert.equal(readFileSync(join(dir, NOTE), 'utf8'), 'x', 'the note is left exactly as it was');
  });
});

test('data guard: note present, database without a users table -> exit 1, database untouched', async () => {
  await inTemp(async (dir) => {
    writeFileSync(join(dir, NOTE), 'x');
    makeDb(dir, 'CREATE TABLE other (id INTEGER PRIMARY KEY)');
    const before = statSync(join(dir, 'dentflow.db')).size;
    const r = await runServer({ dataDir: dir, args: [], timeoutMs: 8000 });
    assert.equal(r.code, 1); assert.ok(text(r).includes(GUARD_MSG), text(r));
    assert.deepEqual(listing(dir), [NOTE, 'dentflow.db']);
    assert.equal(statSync(join(dir, 'dentflow.db')).size, before);
  });
});

test('data guard: note present, a zero-byte database file -> exit 1', async () => {
  await inTemp(async (dir) => {
    writeFileSync(join(dir, NOTE), 'x'); writeFileSync(join(dir, 'dentflow.db'), '');
    const r = await runServer({ dataDir: dir, args: [], timeoutMs: 8000 });
    assert.equal(r.code, 1); assert.ok(text(r).includes(GUARD_MSG), text(r));
    assert.deepEqual(listing(dir), [NOTE, 'dentflow.db']);
  });
});

test('data guard: note present, a real DentFlow database with zero users -> exit 1, no admin is seeded', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop(); // a real schema with real data
    withDb(dir, (db) => { db.exec('PRAGMA foreign_keys = OFF; DELETE FROM sessions; DELETE FROM users;'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); });
    assert.ok(existsSync(join(dir, NOTE)), 'the first run wrote the note');
    const r = await runServer({ dataDir: dir, args: [], timeoutMs: 8000 });
    assert.equal(r.code, 1); assert.ok(text(r).includes(GUARD_MSG), text(r));
    assert.equal(withDb(dir, (db) => db.prepare('SELECT COUNT(*) AS n FROM users').get().n), 0, 'nothing was seeded into the empty database');
    assert.ok(!text(r).includes('First run: an admin account was created'));
  });
});

test('data guard: people that exist only in the write-ahead log (a crash) still count -> starts, nothing seeded', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop();
    const db = new DatabaseSync(join(dir, 'dentflow.db'));
    try {
      db.exec('PRAGMA wal_autocheckpoint = 0; PRAGMA foreign_keys = OFF; DELETE FROM sessions; DELETE FROM users;');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // the main file now has zero people
      db.prepare(`INSERT INTO users (name,email,password,role,created_at) VALUES ('Only In Log','log@example.com','x','admin','2026-01-01T00:00:00Z')`).run();
      assert.ok(existsSync(join(dir, 'dentflow.db-wal')) && statSync(join(dir, 'dentflow.db-wal')).size > 0, 'the new person is only in the -wal file');
      const again = await startDemo({ dataDir: dir, args: [] }); // must not be mistaken for an empty database
      try { assert.equal((await fetch(again.base + '/api/branding')).status, 200); } finally { await again.stop(); }
    } finally { db.close(); }
    assert.deepEqual(withDb(dir, (c) => c.prepare('SELECT email FROM users').all().map((r) => r.email)), ['log@example.com'], 'no admin was seeded next to the real person');
  });
});

test('data guard: an existing folder with users and the note starts normally', async () => {
  await inTemp(async (dir) => {
    const first = await startDemo({ dataDir: dir }); await first.stop();
    const again = await startDemo({ dataDir: dir, args: [] });
    try { assert.equal((await fetch(again.base + '/api/branding')).status, 200); assert.deepEqual(again.errors(), []); } finally { await again.stop(); }
  });
});

test('note is written once users exist', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop();
    assert.match(readFileSync(join(dir, NOTE), 'utf8'), /^This folder holds DentFlow's data\. Do not delete\.\nFirst seen: \d{4}-\d{2}-\d{2}/);
  });
});

test('an existing data folder from before the note (real data, no note) starts and gets the note', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop();
    rmSync(join(dir, NOTE));
    const users = withDb(dir, (db) => db.prepare('SELECT COUNT(*) AS n FROM users').get().n);
    assert.ok(users > 0);
    const again = await startDemo({ dataDir: dir, args: [] });
    try { assert.equal((await fetch(again.base + '/api/branding')).status, 200); } finally { await again.stop(); }
    assert.match(readFileSync(join(dir, NOTE), 'utf8'), /^This folder holds DentFlow's data\./);
    assert.equal(withDb(dir, (db) => db.prepare('SELECT COUNT(*) AS n FROM users').get().n), users, 'no user was added or removed');
  });
});

test('a note that is already there is not rewritten', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop();
    const original = "This folder holds DentFlow's data. Do not delete.\nFirst seen: 2020-01-02\n";
    writeFileSync(join(dir, NOTE), original);
    const again = await startDemo({ dataDir: dir, args: [] }); await again.stop();
    assert.equal(readFileSync(join(dir, NOTE), 'utf8'), original);
  });
});

test('a brand-new empty folder starts and creates the database (no note, no REQUIRE_EXISTING_DB)', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir, args: [] }); await d.stop();
    assert.ok(existsSync(join(dir, 'dentflow.db')));
    assert.ok(existsSync(join(dir, NOTE)), 'the admin account counts as a user, so the note is written');
  });
});

test('REQUIRE_EXISTING_DB=1 on an empty folder -> exit 1, no files', async () => {
  await inTemp(async (empty) => {
    const r = await runServer({ dataDir: empty, args: [], env: { REQUIRE_EXISTING_DB: '1' }, timeoutMs: 8000 });
    assert.equal(r.code, 1);
    assert.ok(text(r).includes('DentFlow will not start: REQUIRE_EXISTING_DB is set but there is no DentFlow database in'), text(r));
    assert.ok(text(r).includes(empty), 'the message names the folder');
    assert.deepEqual(readdirSync(empty), []);
  });
});

test('REQUIRE_EXISTING_DB=1 with a database that has no users table -> exit 1, nothing added', async () => {
  await inTemp(async (dir) => {
    makeDb(dir, 'CREATE TABLE other (id INTEGER PRIMARY KEY)');
    const r = await runServer({ dataDir: dir, args: [], env: { REQUIRE_EXISTING_DB: '1' }, timeoutMs: 8000 });
    assert.equal(r.code, 1); assert.ok(text(r).includes('REQUIRE_EXISTING_DB is set but there is no DentFlow database in'), text(r));
    assert.deepEqual(listing(dir), ['dentflow.db']);
  });
});

test('REQUIRE_EXISTING_DB=1 with a real database starts', async () => {
  await inTemp(async (dir) => {
    const first = await startDemo({ dataDir: dir }); await first.stop();
    const again = await startDemo({ dataDir: dir, args: [], env: { REQUIRE_EXISTING_DB: '1' } });
    try { assert.equal((await fetch(again.base + '/api/branding')).status, 200); } finally { await again.stop(); }
  });
});

test('MOVED-TO-CLOUD.txt stops start-up unless DENTFLOW_ALLOW_AFTER_MOVE=1', async () => {
  await inTemp(async (dir) => {
    const d = await startDemo({ dataDir: dir }); await d.stop();
    writeFileSync(join(dir, 'MOVED-TO-CLOUD.txt'), 'https://dentflow.example.net\n');
    const before = listing(dir);
    const r = await runServer({ dataDir: dir, timeoutMs: 8000 });
    assert.equal(r.code, 1);
    assert.ok(text(r).includes('DentFlow has moved to https://dentflow.example.net'), text(r));
    assert.deepEqual(listing(dir), before, 'the guard creates nothing');
    const ok = await startDemo({ dataDir: dir, env: { DENTFLOW_ALLOW_AFTER_MOVE: '1' } });
    try { assert.equal((await fetch(ok.base + '/api/branding')).status, 200); } finally { await ok.stop(); }
  });
});

test('MOVED-TO-CLOUD.txt in an otherwise empty folder: stops, creates no database, whatever the other switches', async () => {
  await inTemp(async (dir) => {
    writeFileSync(join(dir, 'MOVED-TO-CLOUD.txt'), '\n  https://cloud.example.org  \nsecond line\n');
    const r = await runServer({ dataDir: dir, timeoutMs: 8000 });
    assert.equal(r.code, 1); assert.ok(text(r).includes('DentFlow has moved to https://cloud.example.org'), text(r));
    assert.deepEqual(readdirSync(dir), ['MOVED-TO-CLOUD.txt']);
    const other = await runServer({ dataDir: dir, env: { DENTFLOW_ALLOW_AFTER_MOVE: '0' }, timeoutMs: 8000 });
    assert.equal(other.code, 1, 'only the value 1 allows the start');
  });
});

// A signal on a running server must close it cleanly: the write-ahead log is folded into the database file.
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'];
test('every shutdown signal checkpoints the WAL and exits 0', async () => {
  const runs = SIGNALS.map(async (sig) => {
    const cfg = await buildEnv(); // a free port, 127.0.0.1 and a temp DATA_DIR, as for every test server
    const logs = [], base = { ...process.env };
    for (const k of ['DATA_DIR', 'PORT', 'HOST', 'TRUST_PROXY', 'SESSION_COOKIE', 'MAX_MEDIA_MB', 'DENTFLOW_TEST', 'REQUIRE_EXISTING_DB', 'DENTFLOW_ALLOW_AFTER_MOVE']) delete base[k];
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(REPO_ROOT, 'tests', 'helpers', 'emit-signal.cjs'), '--demo'], {
      cwd: REPO_ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...base, ...cfg.env, SIG: sig, DELAY: '3000' },
    });
    child.stdout.on('data', (d) => logs.push(String(d))); child.stderr.on('data', (d) => logs.push(String(d)));
    const code = await new Promise((resolve) => {
      const t = setTimeout(() => { child.kill(); resolve('timeout'); }, 20000);
      child.once('close', (c) => { clearTimeout(t); resolve(c); });
    });
    try {
      assert.equal(code, 0, `${sig}: exit code (${logs.join('')})`);
      const wal = join(cfg.dataDir, 'dentflow.db-wal');
      assert.ok(!existsSync(wal) || statSync(wal).size === 0, `${sig}: the WAL must be empty or gone`);
      assert.ok(existsSync(join(cfg.dataDir, 'dentflow.db')));
      assert.equal(withDb(cfg.dataDir, (db) => db.prepare('SELECT COUNT(*) AS n FROM users').get().n) > 0, true, `${sig}: the data is in the main file`);
    } finally { gone(cfg.dataDir); }
  });
  await Promise.all(runs);
});
