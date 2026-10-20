// Installation 1.6 Task 3: the first two pure date functions of the schedule block (spec 7.1, 14.7). Task 6 adds the rest to the same block.
// Like site-schedule.test.mjs this runs the block between the "inst-schedule" markers of server.js in a fresh context.
// Run: node --test tests/unit/inst-schedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> inst-schedule'), end = src.indexOf('// <<< inst-schedule');
  assert.ok(start >= 0 && end > start, 'server.js has the inst-schedule block');
  return vm.runInNewContext(src.slice(start, end) + '\n;({ addMonths, warrantyEnd })', {});
}

test('addMonths: the same date later, or the last day of a shorter month', () => {
  const { addMonths } = load();
  assert.equal(addMonths('2026-01-15', 1), '2026-02-15');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29', 'a leap year');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonths('2024-02-29', 48), '2028-02-29');
  assert.equal(addMonths('2026-03-31', 6), '2026-09-30');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28', 'across a year end');
  assert.equal(addMonths('2026-12-31', 1), '2027-01-31');
  assert.equal(addMonths('2026-10-20', 0), '2026-10-20');
  assert.equal(addMonths('2026-10-20', 120), '2036-10-20');
  assert.equal(addMonths('2026-03-31', -1), '2026-02-28', 'backwards too');
  assert.equal(addMonths('2026-01-31', -2), '2025-11-30');
});

test('addMonths: anything that is not a real day or a whole number of months gives null', () => {
  const { addMonths } = load();
  for (const bad of [null, undefined, '', 'x', '2026-13-01', '2026-02-30', '2026-2-3', '12/10/2026', 20261020]) assert.equal(addMonths(bad, 1), null, String(bad));
  for (const n of [null, undefined, '', 'a', 1.5, NaN, Infinity]) assert.equal(addMonths('2026-10-20', n), null, String(n));
});

test('warrantyEnd: the day before the same date the given number of months later', () => {
  const { warrantyEnd } = load();
  assert.equal(warrantyEnd('2026-01-31', 1), '2026-02-27', '1 month from 31 January runs to 27 February');
  assert.equal(warrantyEnd('2026-03-15', 12), '2027-03-14');
  assert.equal(warrantyEnd('2026-01-01', 12), '2026-12-31');
  assert.equal(warrantyEnd('2024-02-29', 12), '2025-02-27');
  assert.equal(warrantyEnd('2027-03-01', 1), '2027-03-31');
  assert.equal(warrantyEnd('2026-03-01', 1), '2026-03-31');
  assert.equal(warrantyEnd('2026-12-15', 24), '2028-12-14', 'across year ends');
  assert.equal(warrantyEnd('2026-03-01', 12), '2027-02-28', 'the day before 1 March is the last day of February');
});

test('warrantyEnd: no months, no start, or an unreal day gives null (never a guess)', () => {
  const { warrantyEnd } = load();
  for (const [s, m] of [['2026-03-15', 0], ['2026-03-15', -3], ['2026-03-15', null], ['2026-03-15', '12'], [null, 12], ['', 12], ['2026-02-30', 12], ['2026-03-15', 1.5]]) {
    assert.equal(warrantyEnd(s, m), null, `${s} + ${m}`);
  }
});
