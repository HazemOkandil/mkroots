// Tests for server-setup/dbcheck.js: the checked snapshot tool. Every server goes through startDemo (free port, 127.0.0.1,
// temp DATA_DIR); every other database is built in a temp folder. Nothing here touches live data or port 8080.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const TOOL = path.join(REPO_ROOT, 'server-setup', 'dbcheck.js');
const require = createRequire(import.meta.url);

const run = (...args) => {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', TOOL, ...args], { encoding: 'utf8', windowsHide: true });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dbcheck-test-'));
const read = (f) => fs.readFileSync(f, 'utf8');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const hashFiles = (files) => Object.fromEntries(files.map((f) => [path.basename(f), fs.existsSync(f) ? sha(f) : null]));
const rmrf = (d) => fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });

// A small database with the tables dbcheck looks at, in a data folder with real upload files.
function makeData(dir, { projects = 2, notifications = 1 } = {}) {
  fs.mkdirSync(path.join(dir, 'uploads'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'branding'), { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'dentflow.db'));
  db.exec(`CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE notifications (id INTEGER PRIMARY KEY, title TEXT NOT NULL);
    CREATE TABLE files (id INTEGER PRIMARY KEY, stored_name TEXT NOT NULL, size INTEGER);
    CREATE TABLE mkt_media (id INTEGER PRIMARY KEY, stored_name TEXT NOT NULL, thumb_name TEXT NOT NULL DEFAULT '', size INTEGER);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
  for (let i = 1; i <= projects; i++) db.prepare('INSERT INTO projects (name) VALUES (?)').run('P' + i);
  for (let i = 1; i <= notifications; i++) db.prepare('INSERT INTO notifications (title) VALUES (?)').run('N' + i);
  fs.writeFileSync(path.join(dir, 'uploads', 'a.pdf'), 'a');
  fs.writeFileSync(path.join(dir, 'uploads', 'm.jpg'), 'm');
  fs.writeFileSync(path.join(dir, 'uploads', 'th-m.jpg'), 't');
  fs.writeFileSync(path.join(dir, 'branding', 'logo-1.png'), 'l');
  db.prepare('INSERT INTO files (stored_name, size) VALUES (?, ?)').run('a.pdf', 1);
  db.prepare('INSERT INTO mkt_media (stored_name, thumb_name, size) VALUES (?, ?, ?)').run('m.jpg', 'th-m.jpg', 1);
  db.prepare('INSERT INTO mkt_media (stored_name, size) VALUES (?, ?)').run('m.jpg', 1); // empty thumb_name is not a file
  const set = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of [['logo_file', 'logo-1.png'], ['backup_dir', 'D:\\Backups'], ['public_url', 'https://erp.example.com'], ['smtp_host', 'smtp.example.com'],
    ['smtp_port', '587'], ['smtp_secure', 'starttls'], ['smtp_user', 'mailer'], ['smtp_pass', 'SECRET-PASSWORD'], ['smtp_from', 'erp@example.com'], ['backup_hour', '2'], ['company_name', 'Keep Me']]) set.run(k, v);
  db.close();
  return path.join(dir, 'dentflow.db');
}
const reportOf = (target, out, ...more) => { const r = run('report', target, ...more, '--out', out); return { ...r, text: read(out) }; };

test('snapshot of a database whose recent rows live only in -wal', async () => {
  const d = await startDemo();
  const work = tmp();
  try {
    const ceo = await as(d, 'ceo');
    const me = await ceo.req('GET', '/api/me');
    const made = await createProject(ceo, { name: 'WAL-ONLY 1', doctor: 'Dr Wal', details: '', department_id: me.json.departments[0].id });
    assert.equal(made.status, 200, made.text);
    // A live server keeps reading after a write. Its reads settle the read marks in the -shm file; without one more read here, the first
    // outside reader (the snapshot) would legitimately move a read mark, which is not a change to anyone's data. (In test-copy mode the server
    // does not read after a write, because queueEmail returns at once.)
    assert.equal((await ceo.req('GET', '/api/me')).status, 200);
    const files = ['dentflow.db', 'dentflow.db-wal', 'dentflow.db-shm'].map((f) => path.join(d.dataDir, f));
    assert.ok(fs.statSync(files[1]).size > 0, 'the recent rows must still be only in the -wal file');
    const before = hashFiles(files);
    const out = path.join(work, 'snap', 'dentflow.db'); const rep = path.join(work, 'snap.report.txt');
    const r = run('snapshot', d.dataDir, out, '--out', rep);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^SHA256 [0-9a-f]{64}$/m);
    assert.deepEqual(hashFiles(files), before, 'source db, -wal and -shm must be byte-identical afterwards');
    withDb(path.dirname(out), (db) => assert.ok(db.prepare("SELECT 1 FROM projects WHERE name='WAL-ONLY 1'").get()));
    const text = read(rep);
    assert.match(text, /RESULT: OK\n$/);
    assert.match(text, /^SHA256 [0-9a-f]{64}\n/);
    assert.equal(text.match(/^SHA256 ([0-9a-f]{64})/)[1], sha(out), 'the SHA256 line is the hash of the snapshot file');
    assert.ok(!text.includes('\r'), 'report uses LF only');
    assert.ok(!fs.existsSync(out + '-wal') && !fs.existsSync(out + '-shm') && !fs.existsSync(out + '.partial'), 'no stray files beside the snapshot');
    assert.doesNotMatch(r.stdout, /WARNING: opened read-write/);
    // every table row count in the snapshot equals the live database (nothing was lost)
    const live = reportOf(d.dataDir, path.join(work, 'live.txt'));
    assert.equal(live.code, 0, live.stdout);
    const cmp = run('compare', rep, path.join(work, 'live.txt'));
    assert.match(cmp.stdout, /ALL SAME\n$/, cmp.stdout);
    assert.deepEqual(hashFiles(files), before, 'reporting on a data folder also leaves the source untouched');
  } finally { await d.stop(); rmrf(work); }
});

test('snapshot refuses an existing output, a missing source, and never creates a database', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const existing = path.join(dir, 'existing.db'); fs.writeFileSync(existing, 'keep me');
    const r = run('snapshot', dir, existing);
    assert.equal(r.code, 2); assert.match(r.stdout + r.stderr, /REFUSED: .*already exists/);
    assert.equal(read(existing), 'keep me', 'an existing output is never overwritten');
    const empty = path.join(dir, 'empty'); fs.mkdirSync(empty);
    const r2 = run('snapshot', empty, path.join(dir, 'x.db'));
    assert.equal(r2.code, 2); assert.match(r2.stdout + r2.stderr, /REFUSED: .*dentflow\.db/);
    assert.deepEqual(fs.readdirSync(empty), [], 'a missing source is not created by a fall-back open');
    assert.ok(!fs.existsSync(path.join(dir, 'x.db')));
    assert.equal(run('snapshot').code, 2, 'usage error');
  } finally { rmrf(dir); }
});

test('snapshot falls back to a normal open when the read-only open fails, and says so', () => {
  const dir = tmp();
  try {
    makeData(dir);
    // a child process where read-only opens are made to fail, so the fall-back path really runs
    const script = `const m = require('node:sqlite'); const Real = m.DatabaseSync;
      m.DatabaseSync = class extends Real { constructor(f, o) { if (o && o.readOnly) throw new Error('simulated read-only failure'); super(...arguments); } };
      const t = require(${JSON.stringify(TOOL)}); const r = t.snapshot(${JSON.stringify(dir)}, ${JSON.stringify(path.join(dir, 'fb', 'dentflow.db'))}, { out: ${JSON.stringify(path.join(dir, 'fb.report.txt'))} });
      console.log(JSON.stringify({ warnings: r.warnings, ok: r.report.ok }));`;
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', script], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const out = JSON.parse(r.stdout.trim().split('\n').pop());
    assert.ok(out.warnings.includes('WARNING: opened read-write'), JSON.stringify(out));
    // the report on the copy needs a working read-only open; in this child it fails, which must be reported as a PROBLEM, not a crash
    assert.equal(out.ok, false);
    // the warning is part of the report file too, right after the SHA256 line
    const rl = read(path.join(dir, 'fb.report.txt')).split('\n');
    assert.match(rl[0], /^SHA256 [0-9a-f]{64}$/); assert.equal(rl[1], 'WARNING: opened read-write'); assert.match(rl[2], /^WARNING: the read-only open failed/);
    assert.ok(fs.existsSync(path.join(dir, 'fb', 'dentflow.db')), 'the snapshot itself was still written');
    withDb(path.join(dir, 'fb'), (db) => assert.equal(db.prepare('SELECT COUNT(*) AS n FROM projects').get().n, 2));
  } finally { rmrf(dir); }
});

test('snapshot gives the file its final name only after the journal-mode change succeeded', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const outDb = path.join(dir, 'late', 'dentflow.db');
    // a child where opening the .partial file for the journal-mode change fails
    const script = `const m = require('node:sqlite'); const Real = m.DatabaseSync;
      m.DatabaseSync = class extends Real { constructor(f, o) { if (String(f).endsWith('.partial')) throw new Error('simulated journal failure'); super(...arguments); } };
      const t = require(${JSON.stringify(TOOL)});
      try { t.snapshot(${JSON.stringify(dir)}, ${JSON.stringify(outDb)}, {}); console.log('NO ERROR'); } catch (e) { console.log('ERR ' + e.message); }`;
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', script], { encoding: 'utf8', windowsHide: true });
    assert.match(r.stdout, /ERR simulated journal failure/, r.stdout + r.stderr);
    assert.ok(!fs.existsSync(outDb), 'no snapshot under the final name');
    assert.ok(!fs.existsSync(outDb + '.partial'), 'the partial file is cleaned up');
  } finally { rmrf(dir); }
});

test('a truncated or partly copied upload is a PROBLEM, and compare sees it', () => {
  const live = tmp(); const copy = tmp();
  try {
    const db = makeData(live);
    const x = new DatabaseSync(db);
    x.prepare('INSERT INTO files (stored_name, size) VALUES (?, ?)').run('big.bin', 5000);
    x.prepare('INSERT INTO mkt_media (stored_name, thumb_name, size) VALUES (?, ?, ?)').run('vid.mp4', 'th-vid.jpg', 3000);
    x.close();
    fs.writeFileSync(path.join(live, 'uploads', 'big.bin'), Buffer.alloc(5000, 1));
    fs.writeFileSync(path.join(live, 'uploads', 'vid.mp4'), Buffer.alloc(3000, 2));
    fs.writeFileSync(path.join(live, 'uploads', 'th-vid.jpg'), 'thumb');
    const a = reportOf(live, path.join(live, 'a.txt'));
    assert.equal(a.code, 0, a.stdout);
    // a.pdf + m.jpg + th-m.jpg + logo (1 byte each) + big.bin 5000 + vid.mp4 3000 + th-vid.jpg 5 = 8009
    assert.match(a.text, /\nFILES present=7 missing=0 bytes=8009\n/);
    assert.doesNotMatch(a.text, /WRONGSIZE/);

    fs.cpSync(live, copy, { recursive: true });
    fs.truncateSync(path.join(copy, 'uploads', 'big.bin'), 10); // cut from 5000 to 10 bytes
    const b = reportOf(copy, path.join(copy, 'b.txt'));
    assert.equal(b.code, 1, b.stdout);
    assert.match(b.text, /\nFILES present=7 missing=0 bytes=3019\n/);
    assert.match(b.text, /\nWRONGSIZE big\.bin disk=10 db=5000\n/);
    assert.match(b.text, /RESULT: PROBLEM \(1 file with wrong size\)\n$/);
    const c = run('compare', path.join(live, 'a.txt'), path.join(copy, 'b.txt'));
    assert.equal(c.code, 1, c.stdout);
    assert.match(c.stdout, /^FILES DIFFERENT .*bytes=8009 -> 3019$/m);
    assert.doesNotMatch(c.stdout, /ALL SAME/);

    // the same on a media file, and the size is compared exactly (one byte too many is also wrong)
    fs.copyFileSync(path.join(live, 'uploads', 'big.bin'), path.join(copy, 'uploads', 'big.bin'));
    fs.appendFileSync(path.join(copy, 'uploads', 'vid.mp4'), 'x');
    const d = reportOf(copy, path.join(copy, 'd.txt'));
    assert.match(d.text, /\nWRONGSIZE vid\.mp4 disk=3001 db=3000\n/);
    assert.match(d.text, /RESULT: PROBLEM \(1 file with wrong size\)\n$/);
    fs.truncateSync(path.join(copy, 'uploads', 'big.bin'), 1);
    assert.match(reportOf(copy, path.join(copy, 'e.txt')).text, /PROBLEM \(2 files with wrong size\)\n$/);
  } finally { rmrf(live); rmrf(copy); }
});

test('compare never treats ? as equal, and reports an input that says PROBLEM', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const a = path.join(dir, 'a.txt'); reportOf(dir, a);
    const text = read(a);
    // 1. rows=? on both sides is not "the same"
    const q = path.join(dir, 'q.txt'); fs.writeFileSync(q, text.replace('TABLE projects rows=2 maxrowid=2', 'TABLE projects rows=? maxrowid=?'));
    const r1 = run('compare', q, q);
    assert.equal(r1.code, 1, r1.stdout); assert.match(r1.stdout, /^DIFFERENT projects rows \? -> \?/m); assert.match(r1.stdout, /DIFFERENCES: projects/);
    // 2. a PROBLEM report on either side, even when both sides are identical, is a failure with a NOTE
    const p = path.join(dir, 'p.txt'); fs.writeFileSync(p, text.replace('RESULT: OK', 'RESULT: PROBLEM (1 missing file)'));
    const r2 = run('compare', p, a);
    assert.equal(r2.code, 1, r2.stdout); assert.match(r2.stdout, /^NOTE: A says RESULT: PROBLEM \(1 missing file\)$/m); assert.doesNotMatch(r2.stdout, /ALL SAME/);
    const r3 = run('compare', a, p);
    assert.equal(r3.code, 1); assert.match(r3.stdout, /^NOTE: B says RESULT: PROBLEM/m);
    const r4 = run('compare', p, p);
    assert.equal(r4.code, 1); assert.match(r4.stdout, /^NOTE: A says/m); assert.match(r4.stdout, /^NOTE: B says/m);
    // 3. a report cut short (no RESULT line) is not trusted either
    const cut = path.join(dir, 'cut.txt'); fs.writeFileSync(cut, text.replace(/RESULT: OK\n$/, ''));
    const r5 = run('compare', a, cut);
    assert.equal(r5.code, 1); assert.match(r5.stdout, /^NOTE: B has no RESULT line/m);
    assert.match(run('compare', a, a).stdout, /ALL SAME\n$/);
  } finally { rmrf(dir); }
});

test('report flags a missing upload', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const ok = reportOf(dir, path.join(dir, 'ok.txt'));
    assert.equal(ok.code, 0, ok.stdout);
    assert.match(ok.text, /^INTEGRITY ok\n/);
    assert.match(ok.text, /\nTABLE files rows=1 maxrowid=1\n/);
    assert.match(ok.text, /\nTABLE mkt_media rows=2 maxrowid=2\n/);
    assert.match(ok.text, /\nFILES present=4 missing=0 bytes=4\n/); // a.pdf, m.jpg, th-m.jpg, logo-1.png
    assert.match(ok.text, /\nSETTING smtp_host=smtp\.example\.com\n/);
    assert.doesNotMatch(ok.text, /SECRET-PASSWORD|smtp_pass|smtp_user/, 'passwords are never reported');
    const tables = [...ok.text.matchAll(/^TABLE (\S+)/gm)].map((m) => m[1]);
    assert.deepEqual(tables, [...tables].sort());
    assert.match(ok.text, /RESULT: OK\n$/);

    fs.rmSync(path.join(dir, 'uploads', 'a.pdf'));
    const bad = reportOf(dir, path.join(dir, 'bad.txt'));
    assert.equal(bad.code, 1);
    assert.match(bad.text, /MISSING .+\nSETTING /); // the MISSING line comes right after FILES, before the settings
    assert.match(bad.text, /\nFILES present=3 missing=1 bytes=3\nMISSING a\.pdf\n/);
    assert.match(bad.text, /MISSING .+\n[\s\S]*RESULT: PROBLEM \(1 missing file\)\n$/);

    fs.rmSync(path.join(dir, 'branding', 'logo-1.png')); fs.rmSync(path.join(dir, 'uploads', 'th-m.jpg'));
    const worse = reportOf(dir, path.join(dir, 'worse.txt'));
    assert.match(worse.text, /MISSING logo-1\.png\n/); assert.match(worse.text, /MISSING th-m\.jpg\n/);
    assert.match(worse.text, /RESULT: PROBLEM \(3 missing files\)\n$/);
  } finally { rmrf(dir); }
});

test('report reads a file path too, never changes the database, and flags a damaged database', () => {
  const dir = tmp();
  try {
    const db = makeData(dir);
    const before = sha(db);
    const viaFile = reportOf(db, path.join(dir, 'f.txt'), dir);
    const viaFolder = reportOf(dir, path.join(dir, 'd.txt'));
    assert.equal(viaFile.text, viaFolder.text);
    assert.equal(sha(db), before);
    assert.equal(run('report', path.join(dir, 'nope')).code, 2);
    // damage the file: keep page 1 (so it still opens) and overwrite every other page with garbage
    const dmg = tmp();
    try {
      makeData(dmg, { projects: 500 });
      const f = path.join(dmg, 'dentflow.db'); const buf = fs.readFileSync(f);
      assert.ok(buf.length > 8192, 'fixture has more than one page');
      buf.fill(0xff, 4096);
      fs.writeFileSync(f, buf);
      const r = reportOf(dmg, path.join(dmg, 'r.txt'));
      assert.notEqual(r.code, 0, r.stdout);
      assert.doesNotMatch(r.text, /^INTEGRITY ok$/m);
    } finally { rmrf(dmg); }
  } finally { rmrf(dir); }
});

test('compare: SAME/ALL SAME, and DIFFERENT with --ignore', () => {
  const dir = tmp(); const dir2 = tmp(); const dir3 = tmp(); const dir4 = tmp();
  try {
    makeData(dir); makeData(dir2, { projects: 3 }); makeData(dir3, { notifications: 4 });
    const a = path.join(dir, 'a.txt'); const b = path.join(dir2, 'b.txt'); const c = path.join(dir3, 'c.txt');
    reportOf(dir, a); reportOf(dir2, b); reportOf(dir3, c);
    const same = run('compare', a, a);
    assert.equal(same.code, 0); assert.match(same.stdout, /ALL SAME\n$/);
    assert.match(same.stdout, /^SAME projects$/m); assert.match(same.stdout, /^FILES /m);
    const diff = run('compare', a, b);
    assert.equal(diff.code, 1);
    assert.match(diff.stdout, /DIFFERENT projects rows 2 -> 3[\s\S]*DIFFERENCES: projects\n$/);
    const ign = run('compare', a, c, '--ignore', 'notifications');
    assert.equal(ign.code, 0); assert.match(ign.stdout, /ALL SAME/);
    const noIgn = run('compare', a, c);
    assert.equal(noIgn.code, 1); assert.match(noIgn.stdout, /DIFFERENCES: notifications\n$/);
    // the SHA256 line is ignored, and CRLF copies of a report compare the same
    fs.writeFileSync(path.join(dir4, 'sha.txt'), 'SHA256 ' + 'a'.repeat(64) + '\n' + read(a));
    fs.writeFileSync(path.join(dir4, 'crlf.txt'), read(a).replace(/\n/g, '\r\n'));
    assert.match(run('compare', a, path.join(dir4, 'sha.txt')).stdout, /ALL SAME\n$/);
    assert.match(run('compare', a, path.join(dir4, 'crlf.txt')).stdout, /ALL SAME\n$/);
    // same row count but a different last id is still a difference (one deleted, one added)
    const dir5 = tmp();
    try {
      const db5 = makeData(dir5); const x = new DatabaseSync(db5);
      x.exec("DELETE FROM projects WHERE id=1; INSERT INTO projects (name) VALUES ('P9')"); x.close();
      reportOf(dir5, path.join(dir5, 'e.txt'));
      const e = run('compare', a, path.join(dir5, 'e.txt'));
      assert.equal(e.code, 1); assert.match(e.stdout, /DIFFERENT projects rows 2 -> 2 \(maxrowid 2 -> 3\)/);
    } finally { rmrf(dir5); }
    // a missing upload shows as a FILES difference
    fs.rmSync(path.join(dir2, 'uploads', 'a.pdf')); reportOf(dir2, b);
    const g = run('compare', a, b, '--ignore', 'projects');
    assert.equal(g.code, 1); assert.match(g.stdout, /^FILES DIFFERENT/m); assert.match(g.stdout, /DIFFERENCES: files, report B has a problem\n$/);
    assert.equal(run('compare', a).code, 2, 'usage error');
    assert.equal(run('compare', a, path.join(dir, 'nope.txt')).code, 2);
  } finally { for (const d of [dir, dir2, dir3, dir4]) rmrf(d); }
});

// The backup before 1.2 is taken on 1.1, which has no item_views (A5 "Seen by" adds it at the first 1.2 start). Right after the
// update the table is there but empty, and check-after-update must still say ALL SAME (spec 13.2 step 8, rehearsal R1 step 4).
test('compare: a table only B has, still empty, is the same; with rows, or only in A, it is a difference', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const a = path.join(dir, 'a.txt'); reportOf(dir, a);
    const text = read(a);
    assert.doesNotMatch(text, /^TABLE item_views /m);
    const withTable = (name, rows, max) => { const f = path.join(dir, name); fs.writeFileSync(f, text.replace(/^(TABLE projects .*\n)/m, `$1TABLE item_views rows=${rows} maxrowid=${max}\n`)); return f; };
    const empty = withTable('empty.txt', 0, 0), used = withTable('used.txt', 2, 2), unknown = withTable('q.txt', '?', '?'), noRowid = withTable('wr.txt', 0, '?');
    const r1 = run('compare', a, empty);
    assert.equal(r1.code, 0, r1.stdout); assert.match(r1.stdout, /^SAME item_views \(new, empty\)$/m); assert.match(r1.stdout, /ALL SAME\n$/);
    assert.equal(run('compare', a, noRowid).code, 0, 'a new empty WITHOUT ROWID table too');
    const r2 = run('compare', a, used);
    assert.equal(r2.code, 1); assert.match(r2.stdout, /^DIFFERENT item_views rows absent -> 2$/m); assert.match(r2.stdout, /DIFFERENCES: item_views\n$/);
    const r3 = run('compare', a, unknown);
    assert.equal(r3.code, 1, 'rows=? is never the same'); assert.match(r3.stdout, /DIFFERENCES: item_views\n$/);
    const r4 = run('compare', empty, a);
    assert.equal(r4.code, 1, 'a table that disappeared is a difference, even an empty one'); assert.match(r4.stdout, /^DIFFERENT item_views rows 0 -> absent$/m);
  } finally { rmrf(dir); }
});

test('neutralise blanks settings and refuses unsafe targets', () => {
  const src = tmp(); const work = tmp();
  try {
    makeData(src);
    const snapDir = path.join(work, 'snap'); const snapDb = path.join(snapDir, 'dentflow.db'); const snapRep = path.join(work, 'snap.txt');
    assert.equal(run('snapshot', src, snapDb, '--out', snapRep).code, 0);
    const copy = (name) => { const d = path.join(work, name); fs.mkdirSync(d); fs.copyFileSync(snapDb, path.join(d, 'dentflow.db')); return d; };

    // refusals first, so the real one runs on the untouched snapshot
    const changed = copy('changed'); withDb(changed, (db) => db.exec("INSERT INTO projects (name) VALUES ('sneaky')"));
    const r1 = run('neutralise', path.join(changed, 'dentflow.db'), snapRep);
    assert.equal(r1.code, 2); assert.match(r1.stdout, /^REFUSED: sha256 does not match/m);
    assert.equal(withDb(changed, (db) => db.prepare("SELECT value FROM settings WHERE key='smtp_host'").get().value), 'smtp.example.com', 'a refused target is left alone');

    const walDir = copy('wal'); fs.writeFileSync(path.join(walDir, 'dentflow.db-wal'), '');
    const r2 = run('neutralise', path.join(walDir, 'dentflow.db'), snapRep);
    assert.equal(r2.code, 2); assert.match(r2.stdout, /^REFUSED: a -wal file/m);

    const live = copy('live'); fs.writeFileSync(path.join(live, 'dentflow-data.txt'), 'live data folder');
    const r3 = run('neutralise', path.join(live, 'dentflow.db'), snapRep);
    assert.equal(r3.code, 2); assert.match(r3.stdout, /^REFUSED: .*dentflow-data\.txt/m);
    assert.equal(withDb(live, (db) => db.prepare("SELECT value FROM settings WHERE key='smtp_pass'").get().value), 'SECRET-PASSWORD');

    const noSha = path.join(work, 'nosha.txt'); fs.writeFileSync(noSha, read(snapRep).replace(/^SHA256 .*\n/, ''));
    assert.match(run('neutralise', snapDb, noSha).stdout, /^REFUSED: .*SHA256/m);

    const r = run('neutralise', snapDb, snapRep);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    withDb(snapDir, (db) => {
      for (const k of ['smtp_host', 'smtp_user', 'smtp_pass', 'smtp_from', 'backup_dir', 'backup_hour', 'public_url']) {
        assert.equal(db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value ?? '', '', k);
      }
      assert.equal(db.prepare("SELECT value FROM settings WHERE key='company_name'").get().value, 'Keep Me', 'other settings stay');
      assert.equal(db.prepare("SELECT value FROM settings WHERE key='smtp_port'").get().value, '587');
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM projects').get().n, 2, 'no data rows are touched');
    });
    assert.ok(!fs.existsSync(snapDb + '-wal'), 'no -wal left behind');
    // a second run is refused: the file no longer matches the report it came from
    assert.match(run('neutralise', snapDb, snapRep).stdout, /^REFUSED: sha256 does not match/m);
  } finally { rmrf(src); rmrf(work); }
});

test('exports: snapshot/report/compare/neutralise are callable through require()', () => {
  const dir = tmp();
  try {
    makeData(dir);
    const tool = require(TOOL);
    for (const f of ['snapshot', 'report', 'compare', 'neutralise']) assert.equal(typeof tool[f], 'function', f);
    const rep = tool.report(dir);
    assert.equal(rep.ok, true); assert.deepEqual(rep.reasons, []);
    assert.equal(rep.lines[0], 'INTEGRITY ok'); assert.equal(rep.lines.at(-1), 'RESULT: OK');
    const out = path.join(dir, 'snap', 'dentflow.db');
    const s = tool.snapshot(dir, out, {});
    assert.match(s.sha256, /^[0-9a-f]{64}$/); assert.equal(s.sha256, sha(out)); assert.equal(s.report.ok, true);
    assert.throws(() => tool.snapshot(dir, out, {}), /already exists/);
  } finally { rmrf(dir); }
});
