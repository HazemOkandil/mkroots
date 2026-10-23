// Installation 1.6 Task 12: the doctor's sign-off summary (spec 14.6.8). The phone builds the summary the doctor reads and signs; the server builds
// it again from the report it received and compares. Both use the very same code, kept between the INST-SUMMARY markers in server.js and in
// public/js/inst-summary.js (the NAME-KEY pattern of tests/unit/typed-signature.test.mjs). Also the statements of 4.5 and their "also confirms"
// lines for earlier unsigned visits.
// Run: node --test tests/unit/inst-summary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signoffSummary, statementText, INST_SIGNOFF_STATEMENTS, summaryView, docKey } from '../../public/js/inst-summary.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('the server and the page build the summary with the very same code (between the INST-SUMMARY markers)', () => {
  const block = (file) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
    const m = /\/\/ INST-SUMMARY-START\n([\s\S]*?)\/\/ INST-SUMMARY-END/.exec(src);
    assert.ok(m, `${file} has the INST-SUMMARY markers`);
    return m[1].replace(/^export /gm, '').trim();
  };
  const client = block('public/js/inst-summary.js'), server = block('server.js');
  assert.match(client, /^const signoffSummary = /m);
  assert.match(client, /^const statementText = /m);
  assert.match(client, /^const INST_SIGNOFF_STATEMENTS = /m);
  assert.equal(server, client);
});

const REPORT = {
  before: [11, 12], after: [13], outcome: 'fixed',
  devices: [{ device_id: 5, result: 'fixed', work_note: 'Pump  replaced', next_service_date: '2027-04-24' }],
  new_devices: [{ client_key: 'new-1', category: 'autoclave', brand: 'Melag', model: 'Vacuklav', serial: 'MG-9', result: 'working', work_note: '' }],
  parts: [{ job_line_id: 7, part: 'Door seal', qty: '1', unit: 'piece' }, { part: 'Fuse', qty: 2, unit: 'piece', outside_reason: 'Blown' }],
  asks: [{ line_id: 3, result: 'done', note: '' }], new_asks: [{ client_key: 'ask-1', text: 'Check the light', result: 'later', note: 'Next visit' }],
};
const DISPLAY = { job: 'J-4', visit: 1, clinic: 'Capital Dental', day: '2026-10-24', engineers: ['Tarek (Installation)'], devices: { 5: { ref: 'D-5', label: 'Dental chair unit · Planmeca Compact i5', serial: 'PL-1' } },
  asks: { 3: 'Chair 2 not spraying water' }, gallery: [12, 99] };

test('canonical JSON: keys sorted, no whitespace, counts from the report\'s own photo lists', () => {
  const s = signoffSummary(REPORT, DISPLAY);
  assert.equal(s, '{"asks":[{"note":"","ref":"3","result":"done","text":"Chair 2 not spraying water"},{"note":"Next visit","ref":"ask-1","result":"later","text":"Check the light"}],'
    + '"checks":[],"clinic":"Capital Dental","day":"2026-10-24",'
    + '"devices":[{"label":"Dental chair unit · Planmeca Compact i5","note":"Pump replaced","ref":"D-5","result":"fixed","serial":"PL-1"},{"label":"Melag Vacuklav","note":"","ref":"new-1","result":"working","serial":"MG-9"}],'
    + '"engineers":["Tarek (Installation)"],"job":"J-4","next_service":[{"date":"2027-04-24","ref":"D-5"}],"outcome":"fixed",'
    + '"parts":[{"in_plan":true,"part":"Door seal","qty":1,"unit":"piece"},{"in_plan":false,"part":"Fuse","qty":2,"unit":"piece"}],'
    + '"photos":{"after":1,"before":2,"gallery":1},"v":1,"visit":1}');
  // the photo counts come from the report's lists: a gallery id that is not in them (99, failed to upload) never counts
  assert.deepEqual(JSON.parse(s).photos, { before: 2, after: 1, gallery: 1 });
  // the same report and display always give the same text, whatever order the keys were written in
  const shuffled = Object.fromEntries(Object.entries(REPORT).reverse()), dShuffled = Object.fromEntries(Object.entries(DISPLAY).reverse());
  assert.equal(signoffSummary(shuffled, dShuffled), s);
  // a check visit: no devices, the checklist instead; the outcome is worked out from it when the phone sends none
  const chk = JSON.parse(signoffSummary({ before: [1], after: [2], checks: [{ device_id: 5, need: 'power', result: 'ok' }, { device_id: null, need: 'other', result: 'needs_fix', note: 'Socket', location: 'Op 2' }] }, DISPLAY));
  assert.deepEqual([chk.devices, chk.outcome, chk.checks.map((c) => [c.ref, c.result])], [[], 'points_to_fix', [['D-5', 'ok'], ['', 'needs_fix']]]);
});

test('RF2: invisible direction marks, tatweel-free spacing and doubled spaces never change the summary', () => {
  const a = signoffSummary({ ...REPORT, asks: [{ line_id: 3, result: 'done', note: 'تم‎' }] }, { ...DISPLAY, clinic: 'Capital‏  Dental ' });
  const b = signoffSummary({ ...REPORT, asks: [{ line_id: 3, result: 'done', note: 'تم' }] }, DISPLAY);
  assert.equal(a, b);
});

test('statements: the three kinds of 4.5 word for word; a covered earlier visit adds its line in English and Arabic', () => {
  assert.deepEqual(INST_SIGNOFF_STATEMENTS.map((s) => [s.version, s.kind]), [[1, 'visit'], [1, 'site'], [1, 'handover']]);
  assert.equal(statementText('visit', 1, []), 'I confirm that the work described above was carried out at my clinic today.\nأؤكد أن العمل الموضح أعلاه قد تم تنفيذه في عيادتي اليوم.');
  assert.equal(statementText('site', 1), 'I confirm that the checks described above were carried out at this site today.\nأؤكد أن الفحوصات الموضحة أعلاه قد تمت في هذا الموقع اليوم.');
  assert.equal(statementText('handover', 1, [{ seq: 1, day: '2026-10-12' }]), 'I confirm that the devices listed above as installed were installed and handed over to my clinic today.\n'
    + 'أؤكد أن الأجهزة المذكورة أعلاه على أنها مركبة قد تم تركيبها وتسليمها لعيادتي اليوم.\n'
    + 'This also confirms visit 1 of 12/10/2026 shown above.\nويشمل هذا التأكيد أيضاً الزيارة 1 بتاريخ 12/10/2026 الموضحة أعلاه.');
  assert.equal(statementText('visit', 9, []), '', 'an unknown version has no text');
});

test('the doctor on file: titles, dots and spacing never make a mismatch; a different name does', () => {
  assert.equal(docKey('Dr. Hany Fawzy'), docKey('hany  fawzy'));
  assert.equal(docKey('Doctor Hany Fawzy'), 'hany fawzy');
  assert.equal(docKey('د. منى عادل'), docKey('منى عادل'));
  assert.notEqual(docKey('Dr Someone Else'), docKey('Dr Hany Fawzy'));
});

test('the doctor reads plain lines: devices with results, parts, requests, next service dates and the photo counts', () => {
  const v = summaryView(signoffSummary(REPORT, DISPLAY));
  assert.deepEqual(v.photos, '2 before, 1 after; 1 from the phone\'s gallery');
  assert.ok(v.devices.some((x) => x.includes('Melag Vacuklav') && x.includes('Working')));
  assert.ok(v.asks.some((x) => x.includes('Check the light') && x.includes('Later')));
  assert.deepEqual(summaryView('not json'), null);
});
