// Task 31 fix round 1 (review M1, M2): the nightly backup's day-keying and the BACKUP_CHECK_MS parsing.
// server.js is one file that starts the server when loaded, so this test runs the pure block between the
// "backup-schedule" markers from the source text in a fresh context, with a fake clock and fake settings.
// No production time hook exists; the clock is only the Date objects passed in here.
// Run: node --test tests/unit/backup-schedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> backup-schedule'), end = src.indexOf('// <<< backup-schedule');
  assert.ok(start >= 0 && end > start, 'server.js has the backup-schedule block');
  return vm.runInNewContext(src.slice(start, end) + '\n;({ localDay, nightlyDueDay, alertDue, backupCheckMs })', {});
}
const at = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi);

test('a run for day D that ends on D+1 does not stop the D+1 run, nor its alert', () => {
  const { localDay, nightlyDueDay, alertDue } = load();
  const settings = { backup_hour: '23', backup_dir: 'D:\\Backups', backup_last_day: '' };
  // 14 Oct 23:55: the check is due for 14 Oct
  const startD = at(2026, 10, 14, 23, 55);
  const day = nightlyDueDay(startD, settings);
  assert.equal(day, '2026-10-14');
  // the run finishes (or fails) at 00:04 on 15 Oct; the server records the day the run STARTED for
  const endD = at(2026, 10, 15, 0, 4);
  assert.notEqual(localDay(endD), day, 'the run really ends on the next day');
  settings.backup_last_day = day; // what runBackup(dir, day) writes
  const alertedDay = day;          // what nightlyFailed(e, day) writes
  // later checks on 14 Oct (none, it is over) and during 15 Oct before 23:00: nothing is due
  assert.equal(nightlyDueDay(at(2026, 10, 15, 0, 9), settings), null);
  assert.equal(nightlyDueDay(at(2026, 10, 15, 22, 59), settings), null);
  // the night of 15 Oct is due, and a failure then is alerted again
  const next = nightlyDueDay(at(2026, 10, 15, 23, 0), settings);
  assert.equal(next, '2026-10-15');
  assert.equal(alertDue(next, alertedDay), true);
  // with the old keying (the day the run ENDED) the next night would have been skipped and stayed quiet
  assert.equal(nightlyDueDay(at(2026, 10, 15, 23, 0), { ...settings, backup_last_day: localDay(endD) }), null);
  assert.equal(alertDue(next, localDay(endD)), false);
});

test('nightlyDueDay: Off, no folder, other hours and an already finished night', () => {
  const { nightlyDueDay } = load();
  const t = at(2026, 10, 9, 2, 30);
  assert.equal(nightlyDueDay(t, { backup_hour: '2', backup_dir: 'x', backup_last_day: '' }), '2026-10-09');
  assert.equal(nightlyDueDay(t, { backup_hour: '', backup_dir: 'x' }), null, "'' is Off, not midnight");
  assert.equal(nightlyDueDay(at(2026, 10, 9, 0, 0), { backup_hour: '', backup_dir: 'x' }), null);
  assert.equal(nightlyDueDay(t, { backup_hour: 'abc', backup_dir: 'x' }), null);
  assert.equal(nightlyDueDay(t, { backup_hour: '2', backup_dir: '' }), null);
  assert.equal(nightlyDueDay(t, { backup_hour: '3', backup_dir: 'x' }), null);
  assert.equal(nightlyDueDay(t, { backup_hour: '2', backup_dir: 'x', backup_last_day: '2026-10-09' }), null);
  assert.equal(nightlyDueDay(t, { backup_hour: '2', backup_dir: 'x', backup_last_day: '2026-10-08' }), '2026-10-09');
});

test('backupCheckMs: default for missing, non-finite or <= 0; clamped to 100 ms .. 1 h', () => {
  const { backupCheckMs } = load();
  for (const v of [undefined, '', 'abc', 'Infinity', '-Infinity', 'NaN', '0', '-5', '-1e12']) assert.equal(backupCheckMs(v), 300000, String(v));
  assert.equal(backupCheckMs('500'), 500);
  assert.equal(backupCheckMs('1'), 100);
  assert.equal(backupCheckMs('1e12'), 3600000);
  assert.equal(backupCheckMs('3600001'), 3600000);
});
