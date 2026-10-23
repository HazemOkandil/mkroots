// Installation 1.6 Tasks 3 and 6: the pure functions of the schedule block (spec 7.1, 7.2, 14.7) and the digit and number helpers of the
// register (spec 4.1 Digits, 4.4). Like site-schedule.test.mjs this runs the block between the "inst-schedule" markers of server.js in a fresh
// context: it holds no server state.
// Run: node --test tests/unit/inst-schedule.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

const NAMES = ['addMonths', 'warrantyEnd', 'serviceNext', 'addDays', 'daysBetween', 'monthsLeft', 'fmtDay', 'fmtDmy', 'warrantyWord', 'deviceWarrantyWord',
  'inWarranty', 'westernDigits', 'phoneKey', 'serialKey', 'clinicNo', 'deviceNo', 'jobNo', 'laterDay', 'workDaysAhead', 'visitByDay', 'comingUpDue'];
function load() {
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const start = src.indexOf('// >>> inst-schedule'), end = src.indexOf('// <<< inst-schedule');
  assert.ok(start >= 0 && end > start, 'server.js has the inst-schedule block');
  assert.equal(src.indexOf('// >>> inst-schedule', start + 1), -1, 'one block only');
  return vm.runInNewContext(src.slice(start, end) + `\n;({ ${NAMES.join(', ')} })`, {});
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
  assert.equal(addMonths('2026-10-31', 1), '2026-11-30');
});

test('addMonths: anything that is not a real day or a whole number of months gives null', () => {
  const { addMonths } = load();
  for (const bad of [null, undefined, '', 'x', '2026-13-01', '2026-02-30', '2026-2-3', '12/10/2026', 20261020]) assert.equal(addMonths(bad, 1), null, String(bad));
  for (const n of [null, undefined, '', 'a', 1.5, NaN, Infinity]) assert.equal(addMonths('2026-10-20', n), null, String(n));
});

test('warrantyEnd: the day before the same date n months later, clamped to the month', () => {
  const { warrantyEnd } = load();
  assert.equal(warrantyEnd('2026-01-31', 1), '2026-02-27', '1 month from 31 January runs to 27 February');
  assert.equal(warrantyEnd('2027-01-31', 1), '2027-02-27');
  assert.equal(warrantyEnd('2026-03-15', 12), '2027-03-14');
  assert.equal(warrantyEnd('2026-03-15', 24), '2028-03-14');
  assert.equal(warrantyEnd('2026-01-01', 12), '2026-12-31');
  assert.equal(warrantyEnd('2024-02-29', 12), '2025-02-27');
  assert.equal(warrantyEnd('2028-02-29', 12), '2029-02-27');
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

test('serviceNext, addDays, daysBetween, monthsLeft: plain day arithmetic on local YYYY-MM-DD text', () => {
  const { serviceNext, addDays, daysBetween, monthsLeft } = load();
  assert.equal(serviceNext('2026-04-30', 6), '2026-10-30');
  assert.equal(serviceNext('2026-08-31', 6), '2027-02-28');
  assert.equal(serviceNext(null, 6), null); assert.equal(serviceNext('2026-04-30', null), null); assert.equal(serviceNext('2026-04-30', 0), null);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(daysBetween('2026-10-20', '2026-11-12'), 23); assert.equal(daysBetween('2026-10-20', '2026-10-19'), -1);
  assert.equal(monthsLeft('2026-10-20', '2027-12-31'), 14);
  assert.equal(monthsLeft('2026-10-20', '2026-11-20'), 1);
  assert.equal(monthsLeft('2026-10-20', '2026-11-19'), 0);
});

test('fmtDay and fmtDmy: the history line and the "Ended on" day, Western digits', () => {
  const { fmtDay, fmtDmy } = load();
  assert.equal(fmtDay('2026-11-14'), '14 Nov 2026');
  assert.equal(fmtDay('2026-12-02'), '2 Dec 2026');
  assert.equal(fmtDmy('2026-03-12'), '12/03/2026');
  assert.equal(fmtDay(null), ''); assert.equal(fmtDmy('x'), '');
});

test('warrantyWord: the words of §7.2', () => {
  const { warrantyWord } = load();
  const T = '2026-10-20';
  assert.deepEqual({ ...warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-12-31' }, T, 30, false) }, { word: 'In warranty — 14 months left', tone: 'green' });
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2026-11-20' }, T, 7, false).word, 'In warranty — 1 month left', 'one month, singular');
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2026-11-12' }, T, 7, false).word, 'In warranty — less than 1 month left');
  const ends = warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2026-11-12' }, T, 30, false);
  assert.deepEqual([ends.word, ends.tone], ['Ends in 23 days', 'amber']);
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2026-10-21' }, T, 30, false).word, 'Ends in 1 day');
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: T }, T, 30, false).word, 'Ends today');
  const ended = warrantyWord({ status: 'active', start_date: '2025-01-01', end_date: '2026-03-12' }, T, 30, false);
  assert.deepEqual([ended.word, ended.tone], ['Ended on 12/03/2026', 'red']);
  const missing = warrantyWord({ status: 'active', start_date: null, end_date: null }, T, 30, true);
  assert.deepEqual([missing.word, missing.tone], ['Start date missing (from import, not checked)', 'red']);
  const act = warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-01-01', needs_activation: 1, activated_on: null }, T, 30, false);
  assert.deepEqual([act.word, act.tone], ['Not activated', 'amber']);
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-01-01', needs_activation: 1, activated_on: '2026-01-05' }, T, 30, false).word, 'In warranty — 2 months left');
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-12-31' }, T, 30, true).word, 'In warranty — 14 months left (from import, not checked)');
  const v = warrantyWord({ status: 'void', start_date: '2026-01-01', end_date: '2027-12-31' }, T, 30, false);
  assert.deepEqual([v.word, v.tone], ['Voided', 'grey']);
});

test('deviceWarrantyWord: the best active warranty speaks for the device; none gives "No warranty recorded"', () => {
  const { deviceWarrantyWord, inWarranty } = load();
  const T = '2026-10-20';
  const none = deviceWarrantyWord([], T, 30, false);
  assert.deepEqual([none.word, none.tone], ['No warranty recorded', 'blue-grey']);
  assert.equal(deviceWarrantyWord([{ status: 'void', start_date: '2026-01-01', end_date: '2027-12-31' }], T, 30, true).word, 'No warranty recorded (from import, not checked)');
  const two = [{ status: 'active', start_date: '2024-01-01', end_date: '2025-12-31' }, { status: 'active', start_date: '2026-01-01', end_date: '2027-12-31' }];
  assert.equal(deviceWarrantyWord(two, T, 30, false).word, 'In warranty — 14 months left', 'the running one, not the ended one');
  assert.equal(deviceWarrantyWord([{ status: 'active', start_date: null, end_date: null }, { status: 'active', start_date: '2024-01-01', end_date: '2025-12-31' }], T, 30, false).word, 'Start date missing', 'a missing start says so before an old ended one');
  assert.equal(inWarranty(two, T), true);
  assert.equal(inWarranty([two[0]], T), false);
  assert.equal(inWarranty([{ status: 'active', start_date: '2026-01-01', end_date: '2027-01-01', needs_activation: 1, activated_on: null }], T), false, 'not activated is not in warranty');
  assert.equal(inWarranty([{ status: 'void', start_date: '2026-01-01', end_date: '2027-12-31' }], T), false);
});

test('westernDigits: Arabic-Indic and Persian digits become 0-9; everything else stays', () => {
  const { westernDigits } = load();
  assert.equal(westernDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(westernDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
  assert.equal(westernDigits('Room ٣ - D-۱۲'), 'Room 3 - D-12');
  assert.equal(westernDigits(null), '');
});

test('phoneKey (RF1): one key for every way of writing an Egyptian number', () => {
  const { phoneKey } = load();
  for (const p of ['0100 123 4567', '+20 100 123 4567', '00201001234567', '0100-123-4567', '٠١٠٠١٢٣٤٥٦٧', '۰۱۰۰۱۲۳۴۵۶۷', '+201001234567', '(0100) 123.4567']) assert.equal(phoneKey(p), '01001234567', p);
  for (const p of ['02 2345 6789', '+20 2 2345 6789', '0020 2 2345 6789', '02-23456789']) assert.equal(phoneKey(p), '0223456789', p);
  assert.equal(phoneKey('1234567'), '1234567', 'a part of a number stays as typed');
  assert.equal(phoneKey('201234'), '201234', 'a short number starting 20 is not a country code');
  assert.equal(phoneKey('12345'), '', 'fewer than 6 digits is no phone');
  assert.equal(phoneKey(''), ''); assert.equal(phoneKey(null), '');
});

test('serialKey: Western digits, upper case, no spaces, dashes, dots or slashes', () => {
  const { serialKey } = load();
  assert.equal(serialKey('ab-12 34'), 'AB1234');
  assert.equal(serialKey('AB.12/34'), 'AB1234');
  assert.equal(serialKey('sn ٤٥٦'), 'SN456');
  assert.equal(serialKey(''), '');
});

test('clinicNo, deviceNo, jobNo: short numbers from the row id', () => {
  const { clinicNo, deviceNo, jobNo } = load();
  assert.deepEqual([clinicNo(12), deviceNo(1043), jobNo(87)], ['C-12', 'D-1043', 'J-87']);
});

// Task 13 (spec 6.11 step 4, Q14; the working days of Site's settings, Saturday to Thursday by default)
const SAT_TO_THU = [6, 0, 1, 2, 3, 4];
test('workDaysAhead: the n-th working day after a day, skipping the days off', () => {
  const { workDaysAhead } = load();
  assert.equal(workDaysAhead('2026-10-20', 3, SAT_TO_THU), '2026-10-24', 'Tue + 3: Wed, Thu, (Fri off) Sat');
  assert.equal(workDaysAhead('2026-10-22', 1, SAT_TO_THU), '2026-10-24', 'Thursday + 1 is Saturday');
  assert.equal(workDaysAhead('2026-10-23', 1, SAT_TO_THU), '2026-10-24', 'from the Friday itself');
  assert.equal(workDaysAhead('2026-10-23', 3, SAT_TO_THU), '2026-10-26');
  assert.equal(workDaysAhead('2026-12-30', 3, SAT_TO_THU), '2027-01-03', 'across a year end, past New Year\'s Friday');
  assert.equal(workDaysAhead('2028-02-27', 3, SAT_TO_THU), '2028-03-01', 'through a leap day');
  assert.equal(workDaysAhead('2026-10-20', 0, SAT_TO_THU), '2026-10-20');
  assert.equal(workDaysAhead('2026-10-20', 3, [0, 1, 2, 3, 4]), '2026-10-25', 'a five-day week: Fri and Sat off');
  assert.equal(workDaysAhead('2026-10-20', 2, []), '2026-10-22', 'no valid day kept: every day counts (never loops)');
  assert.equal(workDaysAhead('2026-10-20', 2, [9, 'x']), '2026-10-22');
  assert.equal(workDaysAhead('2026-02-30', 3, SAT_TO_THU), null);
  assert.equal(workDaysAhead('2026-10-20', -1, SAT_TO_THU), null);
  assert.equal(workDaysAhead('2026-10-20', 1.5, SAT_TO_THU), null);
});
test('laterDay and visitByDay: Visit by counts from the later of the start and the day the stages were chosen', () => {
  const { laterDay, visitByDay } = load();
  assert.equal(laterDay('2026-10-20', '2026-10-22'), '2026-10-22');
  assert.equal(laterDay('2026-10-22', '2026-10-20'), '2026-10-22');
  assert.equal(laterDay('', '2026-10-20'), '2026-10-20'); assert.equal(laterDay('2026-10-20', null), '2026-10-20');
  assert.equal(visitByDay('2026-10-20', '2026-10-15', 3, SAT_TO_THU), '2026-10-24');
  assert.equal(visitByDay('2026-10-15', '2026-10-20', 3, SAT_TO_THU), '2026-10-24', 'chosen later: from that day');
  assert.equal(visitByDay('2026-10-22', '', 1, SAT_TO_THU), '2026-10-24');
});
test('comingUpDue: from the Coming up % below 100, or when the stage ends within 7 days', () => {
  const { comingUpDue } = load();
  assert.equal(comingUpDue(80, 80, null, '2026-10-20'), true);
  assert.equal(comingUpDue(79, 80, null, '2026-10-20'), false);
  assert.equal(comingUpDue(100, 80, '2026-10-21', '2026-10-20'), false, 'done is not coming up');
  assert.equal(comingUpDue(0, 80, '2026-10-27', '2026-10-20'), true, 'ends in 7 days');
  assert.equal(comingUpDue(0, 80, '2026-10-28', '2026-10-20'), false);
  assert.equal(comingUpDue(10, 80, '2026-10-01', '2026-10-20'), true, 'end date passed and not done');
});
