// Installation 1.6 Task 2: the Site 1.3 60-second scheduler with catch-up (Site spec 17.8) and the test-only job route, which exists only
// when the QA switch is on (Installation spec 11.3 change 5). Pre-flight ruling F1: the start-up catch-up tick runs in the server.listen
// callback and never in QA mode, so these fixed-date ticks never depend on the real calendar.
// Run: node --test tests/api/scheduler.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

// the start-up lines are printed in the listen callback; the pipe may deliver them a moment after the server first answers
async function logged(d, line, ms = 3000) {
  const until = Date.now() + ms;
  while (!d.logs.includes(line) && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
  return d.logs.includes(line);
}
const setting = (d, key) => withDb(d.dataDir, (db) => db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value);

test('QA mode: the scheduler is off and the test route runs one job', async () => {
  const d = await startDemo({ env: { DENTFLOW_QA: '1' } });
  try {
    const admin = await as(d, 'admin');
    assert.ok(await logged(d, '  Scheduler: off (QA mode)'), d.logs.join('\n'));
    assert.ok(await logged(d, '  Scheduler jobs: cleanup, inst_morning'), d.logs.join('\n')); // Task 13 registers the Installation morning job
    assert.ok(!d.logs.includes('  Scheduler: on (every 60 s)'));
    // F1: no start-up tick in QA mode, so no job has a "last ran" day yet
    assert.equal(setting(d, 'site_job_cleanup_last'), undefined);
    const r = await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-20T04:00:00' });
    assert.deepEqual([r.status, r.json], [200, { ok: true, job: 'cleanup' }]);
    // running one job directly is not a tick: it does not mark the day as done
    assert.equal(setting(d, 'site_job_cleanup_last'), undefined);
    const bad = await admin.req('POST', '/api/test/site-jobs', { job: 'nope', now: '2026-10-20T04:00:00' });
    assert.deepEqual([bad.status, bad.json.error], [400, 'Unknown job.']);
    for (const job of ['__proto__', 'toString', 'constructor', '', null]) {
      const x = await admin.req('POST', '/api/test/site-jobs', { job, now: '2026-10-20T04:00:00' });
      assert.deepEqual([x.status, x.json.error], [400, 'Unknown job.'], String(job));
    }
    const badTime = await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: 'not a time' });
    assert.deepEqual([badTime.status, badTime.json.error], [400, 'Send the time as a date and time, for example 2026-10-20T04:00:00.']);
    const badTick = await admin.req('POST', '/api/test/site-jobs', { tick: 'yesterday' });
    assert.deepEqual([badTick.status, badTick.json.error], [400, 'Send the time as a date and time, for example 2026-10-20T04:00:00.']);
    assert.equal((await (await as(d, 'smem')).req('POST', '/api/test/site-jobs', { job: 'cleanup' })).status, 403);
    assert.equal((await (await as(d, 'ceo')).req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-20T04:00:00' })).status, 200, 'the CEO is oversight too');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// Task 8 (Task 2 review M1 and M3): with a real job registered (the photo clean-up), a job that fails is that job's own error. The test
// route that runs one job answers it as a 500; a tick logs it, marks the day and keeps answering; the server keeps running.
test('a failing job: the one-job route answers 500, a tick logs it and carries on', async () => {
  const d = await startDemo({ env: { DENTFLOW_QA: '1' } });
  try {
    const admin = await as(d, 'admin');
    assert.equal((await admin.req('POST', '/api/test/hook-log', { fail_job: 'cleanup' })).status, 200);
    const r = await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-20T04:00:00' });
    assert.deepEqual([r.status, r.json.error], [500, 'Something went wrong on the server.']);
    assert.ok(d.logs.some((l) => l.includes('made to fail by the QA switch fail_job')), d.logs.join('\n'));
    const t = await admin.req('POST', '/api/test/site-jobs', { tick: '2026-10-20T04:00:00' });
    assert.deepEqual([t.status, t.json.ran], [200, ['cleanup']]);
    assert.ok(d.logs.includes('  Scheduled job cleanup failed: made to fail by the QA switch fail_job'), d.logs.join('\n'));
    assert.equal(setting(d, 'site_job_cleanup_last'), '2026-10-20', 'marked before it ran, so it is not tried again today');
    assert.deepEqual((await admin.req('POST', '/api/test/site-jobs', { tick: '2026-10-20T05:00:00' })).json.ran, []);
    await admin.req('POST', '/api/test/hook-log', { fail_job: '' });
    assert.deepEqual((await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-20T04:00:00' })).json, { ok: true, job: 'cleanup' });
    assert.equal((await admin.req('GET', '/api/me')).status, 200, 'still serving');
    // the only error lines are the injected failure's own (its stack, from the 500)
    assert.deepEqual(d.errors().filter((l) => !/^\s+at /.test(l) && !l.includes('made to fail by the QA switch fail_job')), []);
  } finally { await d.stop(); }
});

test('a test copy without QA: the scheduler runs and the test route answers 404', async () => {
  const d = await startDemo(); // DENTFLOW_TEST=1 only
  try {
    assert.ok(await logged(d, '  Scheduler: on (every 60 s)'), d.logs.join('\n'));
    assert.ok(await logged(d, '  Scheduler jobs: cleanup, inst_morning'), d.logs.join('\n'));
    assert.ok(!d.logs.includes('  Scheduler: off (QA mode)'));
    const admin = await as(d, 'admin');
    assert.equal((await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup' })).status, 404);
    assert.equal((await admin.req('POST', '/api/test/site-jobs', { tick: '2026-10-20T04:00:00' })).status, 404);
    // the start-up catch-up tick ran (for today only): cleanup is marked done today once its 03:30 has passed (a run started within a
    // minute of 03:30 is not judged, the start-up and this check could straddle it)
    const t = new Date(), mins = t.getHours() * 60 + t.getMinutes(), p2 = (n) => String(n).padStart(2, '0');
    const today = `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`;
    if (Math.abs(mins - (3 * 60 + 30)) > 1) assert.equal(setting(d, 'site_job_cleanup_last'), mins > 3 * 60 + 30 ? today : undefined);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('a live-style start (no test copy, no QA) also runs the scheduler and has no test route', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    assert.ok(await logged(d, '  Scheduler: on (every 60 s)'), d.logs.join('\n'));
    assert.equal((await (await as(d, 'admin')).req('POST', '/api/test/site-jobs', { job: 'cleanup' })).status, 404);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('a job runs once per day, after its time, and catches up once for today', async () => {
  const d = await startDemo({ env: { DENTFLOW_QA: '1' } });
  try {
    const admin = await as(d, 'admin');
    const t = async (iso) => {
      const r = await admin.req('POST', '/api/test/site-jobs', { tick: iso });
      assert.equal(r.status, 200, r.text);
      return r.json.ran.filter((n) => n === 'cleanup'); // later tasks register more jobs
    };
    assert.deepEqual(await t('2026-10-20T03:00:00'), []);
    assert.equal(setting(d, 'site_job_cleanup_last'), undefined, 'before its time nothing is marked');
    assert.deepEqual(await t('2026-10-20T03:29:59'), []);
    assert.deepEqual(await t('2026-10-20T04:00:00'), ['cleanup']);
    assert.equal(setting(d, 'site_job_cleanup_last'), '2026-10-20', 'the day it ran for is stored');
    assert.deepEqual(await t('2026-10-20T23:00:00'), []);
    assert.deepEqual(await t('2026-10-22T09:00:00'), ['cleanup']); // missed day 21: only today runs, once
    assert.equal(setting(d, 'site_job_cleanup_last'), '2026-10-22');
    assert.deepEqual(await t('2026-10-22T09:01:00'), []);
    assert.deepEqual(await t('2026-10-21T09:00:00'), [], 'a clock that goes back never runs a day again');
    assert.deepEqual(await t('2026-10-23T03:30:00'), ['cleanup'], 'at exactly its time');
    // a run of one job leaves the tick's record alone
    assert.equal((await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-24T05:00:00' })).status, 200);
    assert.equal(setting(d, 'site_job_cleanup_last'), '2026-10-23');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
