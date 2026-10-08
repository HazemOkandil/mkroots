// Task 31 (spec 17.19 "Backups", plan D11, pre-flight F20): "Run backup now" answers 202 at once and works in the background,
// a second run while one is going gives 409, the file name uses local time, and a failed nightly backup alerts the
// coordinator once a day. These servers run without DENTFLOW_TEST, so backups are switched on.
// Run: node --test tests/api/backup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hh = (d) => String(d.getHours()).padStart(2, '0');

test('POST /api/backup/run: 202 {started:true}, 409 while running, a local-time file name', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-bk-'));
  const d = await startDemo({ testCopy: false });
  try {
    // enough uploaded files that copying them takes a moment, so the second call surely lands while the first is still running
    const up = path.join(d.dataDir, 'uploads');
    for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(up, `bk-${i}.bin`), Buffer.alloc(2048, i % 256));
    const admin = await as(d, 'admin');
    assert.equal((await admin.req('PATCH', '/api/settings', { backup_dir: dir })).status, 200);
    const before = (await admin.req('GET', '/api/settings')).json.backup_last;
    const t0 = new Date();
    const [a, b] = await Promise.all([admin.req('POST', '/api/backup/run', {}), admin.req('POST', '/api/backup/run', {})]);
    const both = [a, b].sort((x, y) => x.status - y.status);
    assert.deepEqual(both.map((r) => r.status), [202, 409], `${a.status} ${a.text} / ${b.status} ${b.text}`);
    assert.deepEqual(both[0].json, { started: true });
    assert.equal(both[1].json.error, 'A backup is already running. Try again in a minute.');
    let last = before;
    const end = Date.now() + 20000;
    while (Date.now() < end) { last = (await admin.req('GET', '/api/settings')).json.backup_last; if (last && last.includes('database saved')) break; await wait(100); }
    assert.match(last, /database saved/);
    const t1 = new Date();
    const files = fs.readdirSync(path.join(dir, 'DentFlow-backup', 'database'));
    assert.equal(files.length, 1, files.join(', '));
    const m = new RegExp(`^dentflow-(${localDay(t0)}|${localDay(t1)})-(\\d{2})-(\\d{2})\\.db$`).exec(files[0]);
    assert.ok(m, files[0]);
    assert.ok([hh(t0), hh(t1)].includes(m[2]), `the hour ${m[2]} is local time (${hh(t0)})`);
    assert.equal(fs.readdirSync(path.join(dir, 'DentFlow-backup', 'uploads')).filter((f) => f.startsWith('bk-')).length, 400);
    // once it has finished, another run may start
    const again = await admin.req('POST', '/api/backup/run', {});
    assert.equal(again.status, 202, again.text);
    const end2 = Date.now() + 20000;
    while (Date.now() < end2) { if ((await admin.req('GET', '/api/settings')).json.backup_last !== last) break; await wait(100); }
    // the checks that need no work still answer at once
    assert.equal((await admin.req('PATCH', '/api/settings', { backup_dir: path.join(dir, 'missing') })).status, 200);
    const missing = await admin.req('POST', '/api/backup/run', {});
    assert.deepEqual([missing.status, missing.json.error], [400, 'That backup folder does not exist on the server computer.']);
  } finally { await d.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(d.errors(), []);
});

test('a failed nightly backup alerts the coordinator, once a day (BACKUP_CHECK_MS=500)', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-bk-'));
  const d = await startDemo({ testCopy: false, env: { BACKUP_CHECK_MS: '500' } });
  try {
    const admin = await as(d, 'admin');
    const hour = new Date().getHours();
    assert.equal((await admin.req('PATCH', '/api/settings', { backup_dir: path.join(base, 'not-there'), backup_hour: String(hour) })).status, 200);
    const alerts = async () => (await admin.req('GET', '/api/notifications')).json.notifications.filter((n) => n.title === 'Nightly backup failed');
    const end = Date.now() + 3000;
    let got = [];
    while (Date.now() < end) { got = await alerts(); if (got.length) break; await wait(100); }
    if (new Date().getHours() !== hour) return; // the hour turned over during the test: nothing to conclude
    assert.equal(got.length, 1, 'the coordinator is told within 3 s');
    assert.equal(got[0].type, 'security'); assert.equal(got[0].link, '#/setup');
    assert.equal(got[0].body, 'That backup folder does not exist on the server computer.');
    assert.match((await admin.req('GET', '/api/settings')).json.backup_last, /FAILED: That backup folder does not exist/);
    // the scheduler keeps retrying every tick, but tells people only once that day
    await wait(2000);
    assert.equal((await alerts()).length, 1, 'one alert per day, not one per check');
  } finally { await d.stop(); fs.rmSync(base, { recursive: true, force: true }); }
  assert.deepEqual(d.errors(), []);
});

test('BACKUP_CHECK_MS out of range is clamped: 1e12 does not overflow the timer (review M2)', async () => {
  const d = await startDemo({ testCopy: false, env: { BACKUP_CHECK_MS: '1e12' } });
  try { await wait(500); } finally { await d.stop(); }
  assert.ok(!d.logs.some((l) => /TimeoutOverflowWarning/.test(l)), d.logs.join('\n'));
  assert.deepEqual(d.errors(), []);
});