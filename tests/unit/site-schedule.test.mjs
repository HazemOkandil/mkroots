// Installation 1.6 Task 2: the scheduler's pure rules (Site spec 17.8). Like sweep-schedule.test.mjs, this runs the block between the
// "site-schedule" markers in server.js in a fresh context, with no server and no database.
// Run: node --test tests/unit/site-schedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> site-schedule'), end = src.indexOf('// <<< site-schedule');
  assert.ok(start >= 0 && end > start, 'server.js has the site-schedule block');
  return vm.runInNewContext(src.slice(start, end) + '\n;({ schedMs, schedEvery, clockHM, jobDue, runDueJobs })', {});
}
// Task 8 (Task 2 review M1): one tick over the registered jobs, with a store in a Map and the errors collected
function ticker(jobs) {
  const { runDueJobs } = load();
  const store = new Map(), errors = [], calls = [];
  const tick = (today, time = '04:00', workDay = true) => [...runDueJobs(jobs, { today, time, workDay: () => workDay, get: (k, d) => (store.has(k) ? store.get(k) : d),
    put: (k, v) => store.set(k, v), run: (job) => { calls.push(job.name); return job.run(); }, report: (name, e) => errors.push([name, e.message]) })]; // (an array of the block's own realm, copied)
  return { tick, store, errors, calls };
}
const job = (name, run, o = {}) => ({ name, at: () => '03:30', days: 'all', run, hold: null, ...o });

test('SCHED_MS: missing or nonsense means 60 s; the rest is kept within 100 ms .. 1 h; the start-up line says it plainly', () => {
  const { schedMs, schedEvery } = load();
  for (const v of [undefined, '', 'abc', '0', '-5', 'NaN', 'Infinity']) assert.equal(schedMs(v), 60000, String(v));
  assert.equal(schedMs('1'), 100);
  assert.equal(schedMs('150'), 150);
  assert.equal(schedMs('7200000'), 3600000, 'never longer than an hour (and never a timer overflow)');
  assert.equal(schedEvery(60000), '60 s');
  assert.equal(schedEvery(150), '150 ms');
  assert.equal(schedEvery(3600000), '3600 s');
});

test('clockHM: the local hour and minute, two digits each', () => {
  const { clockHM } = load();
  assert.equal(clockHM(new Date(2026, 9, 20, 3, 5, 59)), '03:05');
  assert.equal(clockHM(new Date(2026, 9, 20, 23, 59)), '23:59');
  assert.equal(clockHM(new Date(2026, 9, 20, 0, 0)), '00:00');
});

test('jobDue: after its time, once per day, catch-up for today only, working days for "work" jobs', () => {
  const { jobDue } = load();
  const due = (o) => jobDue({ at: '03:30', days: 'all', today: '2026-10-20', time: '04:00', last: '', workDay: true, ...o });
  assert.equal(due({}), true, 'never ran, time passed');
  assert.equal(due({ time: '03:29' }), false, 'before its time');
  assert.equal(due({ time: '03:30' }), true, 'at its time');
  assert.equal(due({ last: '2026-10-20' }), false, 'already ran today');
  assert.equal(due({ last: '2026-10-18' }), true, 'missed days: runs (once, for today)');
  assert.equal(due({ last: '2026-10-21' }), false, 'a clock that went back never runs a day again');
  assert.equal(due({ days: 'work', workDay: false }), false, 'a working-days job on a day off');
  assert.equal(due({ days: 'work', workDay: true }), true);
  assert.equal(due({ days: 'all', workDay: false }), true, 'an every-day job on a day off');
  for (const at of ['', '3:30', '24:00', '12:60', 'noon', null, undefined]) assert.equal(due({ at }), false, `a job with no valid time (${at}) never runs`);
});

test('runDueJobs: one job that throws never stops the others, and is still marked for the day (never run twice)', () => {
  const { tick, store, errors, calls } = ticker([job('first', () => { throw new Error('boom'); }), job('second', () => 'ok'), job('third', () => undefined, { at: () => { throw new Error('bad time'); } })]);
  assert.deepEqual(tick('2026-10-20'), ['first', 'second']);
  assert.deepEqual(calls, ['first', 'second']);
  assert.deepEqual(errors, [['first', 'boom'], ['third', 'bad time']]);
  assert.equal(store.get('site_job_first_last'), '2026-10-20', 'marked BEFORE it ran');
  assert.equal(store.get('site_job_second_last'), '2026-10-20');
  assert.equal(store.has('site_job_third_last'), false);
  assert.deepEqual(tick('2026-10-20', '23:00'), [], 'the failed job is not tried again the same day');
  assert.deepEqual(calls, ['first', 'second']);
});

test('runDueJobs: an async job that rejects is reported, never an unhandled rejection, and the next job still runs', async () => {
  let unhandled = 0; const onUnhandled = () => { unhandled++; };
  process.on('unhandledRejection', onUnhandled);
  try {
    const { tick, errors } = ticker([job('slow', () => Promise.reject(new Error('later'))), job('after', () => Promise.resolve(1))]);
    assert.deepEqual(tick('2026-10-20'), ['slow', 'after']);
    assert.deepEqual(errors, [], 'the rejection arrives later');
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(errors, [['slow', 'later']]);
    assert.equal(unhandled, 0);
  } finally { process.off('unhandledRejection', onUnhandled); }
});

test('runDueJobs: a held job (a backup is running) is neither run nor marked, and runs on a later tick', () => {
  let busy = true;
  const { tick, store, calls } = ticker([job('cleanup', () => 'done', { hold: () => busy }), job('other', () => 'x')]);
  assert.deepEqual(tick('2026-10-20', '03:31'), ['other']);
  assert.equal(store.has('site_job_cleanup_last'), false);
  assert.deepEqual(tick('2026-10-20', '03:32'), [], 'still held');
  busy = false;
  assert.deepEqual(tick('2026-10-20', '03:33'), ['cleanup']);
  assert.equal(store.get('site_job_cleanup_last'), '2026-10-20');
  assert.deepEqual(calls, ['other', 'cleanup']);
  // a hold that throws is that job's error only
  const t2 = ticker([job('a', () => 1, { hold: () => { throw new Error('hold broke'); } }), job('b', () => 2)]);
  assert.deepEqual(t2.tick('2026-10-20'), ['b']); assert.deepEqual(t2.errors, [['a', 'hold broke']]);
  // working-days jobs on a day off; the work-day question is only asked of them
  let asked = 0;
  const { runDueJobs } = load();
  const ran = runDueJobs([job('daily', () => 1), job('weekdays', () => 1, { days: 'work' })], { today: '2026-10-23', time: '09:00', workDay: () => { asked++; return false; },
    get: () => '', put: () => {}, run: (j) => j.run(), report: () => {} });
  assert.deepEqual([[...ran], asked], [['daily'], 1]);
});
