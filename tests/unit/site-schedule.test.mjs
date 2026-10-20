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
  return vm.runInNewContext(src.slice(start, end) + '\n;({ schedMs, schedEvery, clockHM, jobDue })', {});
}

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
