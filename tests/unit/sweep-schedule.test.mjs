// Acceptance round 1, C4 (Task A3): the SWEEP_MS parsing and the 12 h reminder clock. Like backup-schedule.test.mjs, this runs the pure
// block between the "sweep-schedule" markers in server.js in a fresh context, with no server and no database.
// Run: node --test tests/unit/sweep-schedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> sweep-schedule'), end = src.indexOf('// <<< sweep-schedule');
  assert.ok(start >= 0 && end > start, 'server.js has the sweep-schedule block');
  return vm.runInNewContext(src.slice(start, end) + '\n;({ sweepMs, remindFrom, reminderDue })', {});
}

test('SWEEP_MS: missing or nonsense means one hour; the rest is kept within 100 ms .. 1 h', () => {
  const { sweepMs } = load();
  for (const v of [undefined, '', 'abc', '0', '-5', 'NaN', 'Infinity']) assert.equal(sweepMs(v), 3600000, String(v));
  assert.equal(sweepMs('1'), 100);
  assert.equal(sweepMs('150'), 150);
  assert.equal(sweepMs('7200000'), 3600000, 'never longer than an hour (and never a timer overflow)');
  assert.equal(sweepMs('1e12'), 3600000);
});

test('the 12 h clock starts at the latest of sending, a 1.2 reopen and a 1.1 status change; one reminder per open period', () => {
  const { remindFrom, reminderDue } = load();
  const now = Date.parse('2026-10-10T12:00:00.000Z');
  const ago = (h) => new Date(now - h * 3600e3).toISOString();
  assert.equal(remindFrom({ created_at: ago(30), reopened_at: null, resolved_at: null }), ago(30));
  assert.equal(remindFrom({ created_at: ago(30), reopened_at: ago(2), resolved_at: null }), ago(2));
  assert.equal(remindFrom({ created_at: ago(30), reopened_at: ago(20), resolved_at: ago(3) }), ago(3), '1.1 writes resolved_at when it reopens');
  const open = (o) => ({ status: 'open', created_at: ago(30), reopened_at: null, resolved_at: null, reminded_at: null, ...o });
  assert.equal(reminderDue(open({ created_at: ago(11.99) }), now), false, 'not before 12 h');
  assert.equal(reminderDue(open({ created_at: ago(12) }), now), true, 'at 12 h');
  assert.equal(reminderDue(open({ reminded_at: ago(17) }), now), false, 'already reminded in this open period');
  assert.equal(reminderDue(open({ reminded_at: ago(17), reopened_at: ago(13) }), now), true, 'reopened after the reminder: a new period');
  assert.equal(reminderDue(open({ reminded_at: ago(17), reopened_at: ago(5) }), now), false, 'reopened, but not 12 h yet');
  for (const status of ['accepted', 'declined', 'done']) assert.equal(reminderDue(open({ status }), now), false, status);
});
