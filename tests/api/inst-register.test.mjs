// Installation 1.6 Task 6: the register, part I. Clinics, devices, warranties, their histories, search, Reception's lookup, the server's idem()
// (Site spec 17.9.4) and its 30-day clean-up. Spec 3.2-3.3, 4.1, 4.4, 4.8 (Register), 6.12, 7.1-7.2, 8.7, 14.6.12.
// Fixture names, phones and serials are this file's own (pre-flight F6); expected messages are built from the ids the API returns.
// Run: node --test tests/api/inst-register.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { newUser } from '../helpers/client.mjs';
import { startInst, crew, sql, row, idsOf, runJob, uuid, unique, DEVICE, mkClinic, mkDevice } from '../helpers/inst.mjs';

let d, c, ids, t1, t2, admin, rec, INST, RECEPTION, c1, c2, PROJ_A, PROJ_LINKED;
const NO_TOOL = 'This tool is not switched on for your department.';
const XRAY = 'Moving X-ray equipment usually needs the agent to recalibrate it, may affect the warranty, and may need a new Ministry of Health licence.';
const today = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const ts = () => new Date().toISOString();
const dev = (id) => row(d, 'inst_devices', id);
const war = (id) => row(d, 'inst_warranties', id);
const clinic = (id) => row(d, 'inst_clinics', id);
const lastEvent = (deviceId, action) => sql(d, (x) => (action
  ? x.prepare('SELECT * FROM inst_device_events WHERE device_id=? AND action=? ORDER BY id DESC LIMIT 1').get(deviceId, action)
  : x.prepare('SELECT * FROM inst_device_events WHERE device_id=? ORDER BY id DESC LIMIT 1').get(deviceId)));
const clinicEvents = (id) => sql(d, (x) => x.prepare('SELECT * FROM inst_clinic_events WHERE clinic_id=? ORDER BY id').all(id));
const deptId = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
// a job (and optionally a visit) written straight into the tables: the job routes arrive in Task 9
function fixtureJob(clinicId, { status = 'new', from = null, deviceId = null } = {}) {
  return sql(d, (x) => {
    const j = Number(x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, title, status, status_at, from_department_id, created_at, updated_at) VALUES ('repair','call',?,?,?,?,?,?,?)`)
      .run(clinicId, 'Fixture job', status, ts(), from, ts(), ts()).lastInsertRowid);
    if (deviceId) x.prepare('INSERT INTO inst_job_devices (job_id, device_id, added_at) VALUES (?,?,?)').run(j, deviceId, ts());
    return j;
  });
}

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, rec } = c);
  ids = await idsOf(c);
  INST = deptId('installation'); RECEPTION = deptId('reception');
  c1 = await mkClinic(t1, { name: unique('Register one'), doctor: 'Dr Register One', area: 'Maadi' });
  c2 = await mkClinic(t1, { name: unique('Register two'), area: 'Nasr City' });
  const projects = sql(d, (x) => x.prepare('SELECT id FROM projects ORDER BY id').all()).map((p) => p.id);
  [PROJ_A, PROJ_LINKED] = projects;
  sql(d, (x) => x.prepare('INSERT OR REPLACE INTO inst_project_links (project_id, clinic_id, armed_at) VALUES (?,?,?)').run(PROJ_LINKED, c1, ts()));
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('clinics: the duplicate guard by name, phone and doctor + city; force:true saves and is logged', async () => {
  const name = unique('Capital Dental');
  const a = await mkClinic(t1, { name, doctor: 'Dr Hany Fawzy', phone: '0109 731 5524', city: 'Cairo' });
  const r = await t1.req('POST', '/api/inst/clinics', { name: '  ' + name.toLowerCase().replace(' ', '  '), doctor: 'x', phone: '' });
  assert.equal(r.status, 409); assert.equal(r.json.error, `Possible same clinic: C-${a} ${name}`);
  assert.deepEqual(r.json.possible.map((p) => p.id), [a]);
  assert.deepEqual(Object.keys(r.json.possible[0]).sort(), ['doctor', 'id', 'name', 'phone']);
  // the doctor and the city together
  const byDoctor = await t1.req('POST', '/api/inst/clinics', { name: unique('Other name'), doctor: 'dr  hany fawzy', city: 'cairo' });
  assert.deepEqual([byDoctor.status, byDoctor.json.possible.map((p) => p.id)], [409, [a]]);
  assert.equal((await t1.req('POST', '/api/inst/clinics', { name: unique('Other name'), doctor: 'Dr Hany Fawzy', city: 'Giza' })).status, 200, 'the same doctor in another city is not a match');
  const forced = await t1.req('POST', '/api/inst/clinics', { name: name.toLowerCase(), force: true });
  assert.equal(forced.status, 200);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_clinic_forced' AND entity_id=?`).get(forced.json.id)));
  assert.deepEqual(clinicEvents(forced.json.id).map((e) => e.action), ['added']);
  // name rules
  assert.deepEqual(Object.values((await t1.req('POST', '/api/inst/clinics', { name: '   ' })).json), ['Fill in the clinic name.']);
  assert.equal((await t1.req('POST', '/api/inst/clinics', { name: 'x'.repeat(201), force: true })).json.error, 'The clinic name can be at most 200 characters.');
  assert.equal((await t1.req('POST', '/api/inst/clinics', { name: unique('Map'), map_link: 'javascript:alert(1)' })).json.error, 'The map link must start with http:// or https://.');
});

test('RF1 phone formats are one phone', async () => {
  const a = await mkClinic(t1, { name: unique('Phone Test'), phone: '0111 222 7351', phone2: '02 3791 4682' });
  assert.deepEqual([clinic(a).phone_key, clinic(a).phone2_key], ['01112227351', '0237914682']);
  for (const p of ['+20 111 222 7351', '00201112227351', '0111-222-7351', '٠١١١٢٢٢٧٣٥١', '+20 2 3791 4682'])
    assert.equal((await t1.req('POST', '/api/inst/clinics', { name: unique('Other'), phone: p })).status, 409, p);
  // a second phone is compared with both phones of the clinics already there
  assert.equal((await t1.req('POST', '/api/inst/clinics', { name: unique('Other'), phone: '0100 000 0001', phone2: '0111 222 7351' })).status, 409);
  for (const q of ['+201112227351', '2227351', '۲۳۷۹۱۴۶۸۲'])
    assert.ok((await rec.req('GET', `/api/inst/lookup?q=${encodeURIComponent(q)}`)).json.clinics.some((x) => x.id === a), q);
  assert.equal(clinic(a).phone, '0111 222 7351', 'the phone is kept as typed (Western digits)');
  const arabic = await mkClinic(t1, { name: unique('Arabic digits'), phone: '٠١٠٩٨٧٦٥٤٣٢' });
  assert.equal(clinic(arabic).phone, '01098765432', 'only Western digits are stored');
});

test('devices: a serial already in the register → 409 naming it; possible_duplicate saves with a reason and is flagged', async () => {
  const name = unique('Nile Dental Center');
  const cl = await mkClinic(t1, { name }); const d1 = await mkDevice(t1, { clinic_id: cl, serial: 'T6Q-12 34' });
  const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: cl, serial: 't6q1234' });
  assert.deepEqual([r.status, r.json.error, r.json.duplicate_id], [409, `This serial is already D-${d1} at ${name}.`, d1]);
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: cl, serial: 't6q1234', possible_duplicate: true })).json.error, 'Say why this is not the same device.');
  const ok = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: cl, serial: 't6q1234', possible_duplicate: true, possible_duplicate_reason: 'Second unit, same batch' });
  assert.equal(ok.status, 200); assert.equal(dev(ok.json.id).possible_dup_of, d1); assert.equal(dev(ok.json.id).possible_dup_reason, 'Second unit, same batch');
  assert.equal(dev(ok.json.id).serial_key, 'T6Q1234');
  // the same serial of another brand is another device
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...DEVICE, brand: 'Sirona', clinic_id: cl, serial: 'T6Q1234' })).status, 200);
  assert.equal(lastEvent(ok.json.id).action, 'added');
});

test('manual entry: category, brand, model, room and status required; serial or "Serial unknown"', async () => {
  const base = { clinic_id: c1, category: 'chair_unit', brand: 'A', model: 'M', serial: unique('S'), room: 'Operatory 1', status: 'in_use' };
  const err = async (b) => { const r = await t1.req('POST', '/api/inst/devices', b); return [r.status, r.json.error]; };
  assert.deepEqual(await err({ ...base, model: '' }), [400, 'Fill in the model.']);
  for (const f of ['category', 'brand', 'room', 'status', 'serial']) assert.deepEqual(await err({ ...base, [f]: '' }), [400, `Fill in the ${f}.`], f);
  assert.deepEqual(await err({ ...base, clinic_id: undefined }), [400, 'Fill in the clinic.']);
  assert.deepEqual(await err({ ...base, clinic_id: 99999999 }), [404, 'Clinic not found.']);
  assert.deepEqual(await err({ ...base, category: 'toaster' }), [400, 'Choose a device category from the list.']);
  assert.deepEqual(await err({ ...base, status: 'stolen' }), [400, 'Choose a device status from the list.']);
  assert.deepEqual(await err({ ...base, install_date: '2026-02-30' }), [400, 'Install date is not a real date.']);
  assert.deepEqual(await err({ ...base, install_date: '1989-12-31' }), [400, 'Install date cannot be before 1990.']);
  assert.deepEqual(await err({ ...base, install_date: '2099-01-01' }), [400, 'Install date cannot be in the future.']);
  assert.deepEqual(await err({ ...base, photo_ids: [1] }), [400, 'Photo not found.'], 'photos arrive with Task 8; none can be attached yet');
  const later = await t1.req('POST', '/api/inst/devices', { ...base, serial: unique('S'), status: 'planned', expected_delivery_date: '2099-01-01', expected_install_date: '2099-02-01' });
  assert.equal(later.status, 200, 'expected dates may be in the future');
  const u = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: '', serial_unknown: true });
  assert.equal(u.status, 200); assert.deepEqual([dev(u.json.id).serial_unknown, dev(u.json.id).serial], [1, '']);
  // the category fills the interval, site needs and counter; the next service is worked out from the install date
  const s = await t1.req('POST', '/api/inst/devices', { ...DEVICE, category: 'compressor', clinic_id: c1, serial: unique('S'), install_date: '2026-04-30' });
  assert.deepEqual([dev(s.json.id).service_months, dev(s.json.id).site_needs, dev(s.json.id).counter_kind, dev(s.json.id).next_service_date], [6, 'power,ventilation,drain', 'hours', '2026-10-30']);
});

test('a stale edit → 409 "This device changed; reload."; every save writes one event with old → new', async () => {
  const d1 = await mkDevice(t1, { clinic_id: c1 });
  const x = (await t1.req('GET', `/api/inst/devices/${d1}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { room: 'Operatory 2', base_updated_at: x.updated_at })).status, 200);
  const stale = await t2.req('PATCH', `/api/inst/devices/${d1}`, { room: 'Operatory 3', base_updated_at: x.updated_at });
  assert.deepEqual([stale.status, stale.json.error], [409, 'This device changed; reload.']);
  const ev = lastEvent(d1); assert.equal(ev.action, 'edited'); assert.deepEqual(JSON.parse(ev.detail), { room: { old: 'Operatory 1', new: 'Operatory 2' } });
  assert.equal(ev.user_id, ids.t1);
  // a save that changes nothing writes nothing
  const y = (await t1.req('GET', `/api/inst/devices/${d1}`)).json.device;
  const n = sql(d, (z) => z.prepare('SELECT COUNT(*) n FROM inst_device_events WHERE device_id=?').get(d1).n);
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { room: 'Operatory 2', base_updated_at: y.updated_at })).status, 200);
  assert.equal(sql(d, (z) => z.prepare('SELECT COUNT(*) n FROM inst_device_events WHERE device_id=?').get(d1).n), n);
  // no interval needs a reason; so does a next service far beyond twice the interval
  const z = (await t1.req('GET', `/api/inst/devices/${d1}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { service_months: null, base_updated_at: z.updated_at })).json.error, 'Say why this device needs no service.');
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { next_service_date: '2099-01-01', base_updated_at: z.updated_at })).json.error, 'Say why the next service date is so far away.');
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { service_months: null, reason: 'Covered by the agent contract', base_updated_at: z.updated_at })).status, 200);
  assert.equal(lastEvent(d1).action, 'service_changed');
  assert.equal(lastEvent(d1).note, 'Covered by the agent contract');
});

test('a clinic edit keeps the old doctor and phone in its history', async () => {
  const id = await mkClinic(t1, { name: unique('History clinic'), doctor: 'Dr Old', phone: '0120 555 0101' });
  const x = (await t1.req('GET', `/api/inst/clinics/${id}`)).json.clinic;
  const r = await t1.req('PATCH', `/api/inst/clinics/${id}`, { doctor: 'Dr New', phone: '0120 555 0202', base_updated_at: x.updated_at });
  assert.equal(r.status, 200);
  const ev = clinicEvents(id).at(-1);
  assert.equal(ev.action, 'edited');
  assert.deepEqual(JSON.parse(ev.detail), { doctor: { old: 'Dr Old', new: 'Dr New' }, phone: { old: '0120 555 0101', new: '0120 555 0202' } });
  assert.equal(clinic(id).phone_key, '01205550202');
  const stale = await t2.req('PATCH', `/api/inst/clinics/${id}`, { doctor: 'Dr Third', base_updated_at: x.updated_at });
  assert.deepEqual([stale.status, stale.json.error], [409, 'This clinic changed; reload.']);
  // the page's timeline shows it, old → new
  const tl = (await t1.req('GET', `/api/inst/clinics/${id}`)).json.timeline;
  assert.ok(tl.some((e) => e.kind === 'clinic' && e.action === 'edited' && e.detail.doctor.old === 'Dr Old'));
});

test('warranties: end computed; months and end disagree → 400; end before start → 400; a start a year ahead → 400', async () => {
  const d1 = await mkDevice(t1, { clinic_id: c1 });
  const w = await t1.req('POST', `/api/inst/devices/${d1}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: '2026-03-15', months: 24 });
  assert.equal(w.status, 200);
  assert.equal(war(w.json.id).end_date, '2028-03-14');
  assert.equal(lastEvent(d1).action, 'warranty_added');
  const e = async (b) => (await t1.req('POST', `/api/inst/devices/${d1}/warranties`, { kind: 'manufacturer', basis: 'manual', ...b })).json.error;
  assert.equal(await e({ start_date: '2026-03-15', months: 24, end_date: '2028-06-01' }), 'Months and end date disagree');
  assert.equal(await e({ start_date: '2026-03-15', end_date: '2026-03-01' }), 'The warranty end is before its start.');
  // more than a year from the day the suite runs (2027-12-01 seen from 20 October 2026)
  const far = (() => { const x = new Date(); x.setDate(x.getDate() + 400); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })();
  assert.equal(await e({ start_date: far, months: 12 }), 'The warranty start is more than a year away.');
  assert.equal(await e({ start_date: '2026-03-15' }), 'Fill in the months or the end date.');
  assert.equal(await e({ kind: 'lifetime', start_date: '2026-03-15', months: 12 }), 'Choose the warranty kind.');
  // within one day is agreement: the typed end (from the certificate) is kept
  const typed = await t1.req('POST', `/api/inst/devices/${d1}/warranties`, { kind: 'mkroots', basis: 'manual', start_date: '2026-03-15', months: 24, end_date: '2028-03-15' });
  assert.equal(war(typed.json.id).end_date, '2028-03-15');
  // every change is kept old → new; a stale one is refused
  const before = war(w.json.id);
  assert.equal((await t1.req('PATCH', `/api/inst/warranties/${w.json.id}`, { months: 36, base_updated_at: before.updated_at })).status, 200);
  assert.equal(war(w.json.id).end_date, '2029-03-14');
  const ev = lastEvent(d1, 'warranty_changed');
  assert.deepEqual(JSON.parse(ev.detail), { warranty_id: w.json.id, months: { old: 24, new: 36 }, end_date: { old: '2028-03-14', new: '2029-03-14' } });
  assert.equal((await t1.req('PATCH', `/api/inst/warranties/${w.json.id}`, { months: 12, base_updated_at: before.updated_at })).json.error, 'This warranty changed; reload.');
  // the device page carries the words
  const page = (await t1.req('GET', `/api/inst/devices/${d1}`)).json;
  assert.equal(page.warranties.find((x) => x.id === w.json.id).word.word.startsWith('In warranty — '), true);
  // voiding is for oversight, with a reason; the row stays
  assert.equal((await t1.req('POST', `/api/inst/warranties/${typed.json.id}/void`, { reason: 'Typo' })).status, 403);
  assert.equal((await admin.req('POST', `/api/inst/warranties/${typed.json.id}/void`, {})).json.error, 'Say why.');
  assert.equal((await admin.req('POST', `/api/inst/warranties/${typed.json.id}/void`, { reason: 'Entered twice' })).status, 200);
  assert.deepEqual([war(typed.json.id).status, war(typed.json.id).void_reason, war(typed.json.id).voided_by], ['void', 'Entered twice', ids.admin]);
  assert.equal(lastEvent(d1).action, 'warranty_void');
});

test('basis recompute: a new install date moves an install-based warranty and writes the history line', async () => {
  const dev3 = await mkDevice(t1, { clinic_id: c1, install_date: '2025-11-15' });
  const wid = (await t1.req('POST', `/api/inst/devices/${dev3}/warranties`, { kind: 'manufacturer', basis: 'install', months: 12 })).json.id;
  assert.deepEqual([war(wid).start_date, war(wid).end_date], ['2025-11-15', '2026-11-14']);
  const x = (await t1.req('GET', `/api/inst/devices/${dev3}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${dev3}`, { install_date: '2025-12-03', base_updated_at: x.updated_at })).status, 200);
  assert.deepEqual([war(wid).start_date, war(wid).end_date], ['2025-12-03', '2026-12-02']);
  assert.equal(lastEvent(dev3, 'warranty_changed').note, 'Warranty end moved from 14 Nov 2026 to 2 Dec 2026 because the install date changed');
  assert.deepEqual(JSON.parse(lastEvent(dev3, 'warranty_changed').detail).end_date, { old: '2026-11-14', new: '2026-12-02' });
  // a manual warranty on the same device does not move
  const manual = (await t1.req('POST', `/api/inst/devices/${dev3}/warranties`, { kind: 'contract', basis: 'manual', start_date: '2026-01-01', months: 12 })).json.id;
  const y = (await t1.req('GET', `/api/inst/devices/${dev3}`)).json.device;
  await t1.req('PATCH', `/api/inst/devices/${dev3}`, { install_date: '2026-01-10', base_updated_at: y.updated_at });
  assert.equal(war(manual).end_date, '2026-12-31');
  assert.equal(war(wid).end_date, '2027-01-09');
});

test('a basis date that is empty leaves "Start date missing", never guessed', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1 });
  // review M5: a typed start with a device-date basis is refused, never silently dropped
  const typed = await t1.req('POST', `/api/inst/devices/${dv}/warranties`, { kind: 'mkroots', basis: 'handover', months: 12, start_date: '2026-01-01' });
  assert.deepEqual([typed.status, typed.json.error], [400, "Choose 'A date I type' to type the start."]);
  const r = await t1.req('POST', `/api/inst/devices/${dv}/warranties`, { kind: 'mkroots', basis: 'handover', months: 12 });
  assert.equal(r.status, 200);
  assert.deepEqual([war(r.json.id).start_date, war(r.json.id).end_date, war(r.json.id).months], [null, null, 12], 'the handover date is the start');
  const page = (await t1.req('GET', `/api/inst/devices/${dv}`)).json;
  assert.deepEqual(page.warranties[0].word, { word: 'Start date missing', tone: 'red' });
  // filling the handover date starts it
  await t1.req('PATCH', `/api/inst/devices/${dv}`, { handover_date: '2026-02-01', base_updated_at: page.device.updated_at });
  assert.deepEqual([war(r.json.id).start_date, war(r.json.id).end_date], ['2026-02-01', '2027-01-31']);
  assert.equal(lastEvent(dv, 'warranty_changed').note, 'Warranty end set to 31 Jan 2027 because the handover date changed');
});

test('project_id: one message for "no such project" and "not linked"', async () => {
  for (const pid of [999999, PROJ_A]) {
    const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('P'), project_id: pid });
    assert.deepEqual([r.status, r.json.error], [400, 'Choose a project linked to this clinic.']);
  }
  const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c2, serial: unique('P'), project_id: PROJ_LINKED });
  assert.deepEqual([r.status, r.json.error], [400, 'Choose a project linked to this clinic.'], 'linked, but to another clinic');
  const ok = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('P'), project_id: PROJ_LINKED, status: 'planned' });
  assert.equal(ok.status, 200); assert.equal(dev(ok.json.id).project_id, PROJ_LINKED);
});

test('verify from the office records "Checked (no visit)" only; a visit at this clinic the engineer is on verifies (Task 8 adds the photo case)', async () => {
  const imported = await mkDevice(t1, { clinic_id: c1 });
  sql(d, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(imported));
  const r = await t1.req('POST', `/api/inst/devices/${imported}/verify`, { note: 'Called the clinic' });
  assert.equal(r.status, 200); assert.equal(r.json.verified, false);
  assert.equal(dev(imported).verified_by, null); assert.equal(lastEvent(imported).action, 'checked_no_visit');
  assert.equal(lastEvent(imported).note, 'Called the clinic');
  assert.match((await t1.req('GET', `/api/inst/devices/${imported}`)).json.device.word.word, /\(from import, not checked\)$/);
  // a visit on site today at this clinic, Tarek booked on it
  const job = fixtureJob(c1, { status: 'on_site' });
  const visit = sql(d, (x) => {
    const v = Number(x.prepare(`INSERT INTO inst_visits (job_id, seq, status, planned_date, booked_at, created_at, updated_at) VALUES (?,1,'on_site',?,?,?,?)`).run(job, today(), ts(), ts(), ts()).lastInsertRowid);
    x.prepare(`INSERT INTO inst_visit_people (visit_id, user_id, role, added_at) VALUES (?,?,'booked',?)`).run(v, ids.t1, ts());
    return v;
  });
  // Hossam is not on it: still only a "checked" line
  assert.equal((await t2.req('POST', `/api/inst/devices/${imported}/verify`, { visit_id: visit })).json.verified, false);
  assert.equal(dev(imported).verified_by, null);
  // a visit at another clinic never verifies
  const other = await mkDevice(t1, { clinic_id: c2 });
  assert.equal((await t1.req('POST', `/api/inst/devices/${other}/verify`, { visit_id: visit })).json.verified, false);
  const ok = await t1.req('POST', `/api/inst/devices/${imported}/verify`, { visit_id: visit, note: 'Nameplate read' });
  assert.equal(ok.json.verified, true);
  assert.deepEqual([dev(imported).verified_by, dev(imported).verified_how, dev(imported).verified_visit_id], [ids.t1, 'visit', visit]);
  assert.equal(lastEvent(imported).action, 'verified');
  assert.equal((await t1.req('POST', `/api/inst/devices/${imported}/verify`, { photo_ids: [5] })).json.error, 'Photo not found.');
});

test('status: removed and replaced need a reason; replaced points to the new device', async () => {
  const p = await mkDevice(t1, { clinic_id: c1, status: 'planned' });
  const st = (id, b, who = t1) => who.req('POST', `/api/inst/devices/${id}/status`, b);
  assert.equal((await st(p, { status: 'delivered', date: '2026-10-01' })).status, 200);
  assert.deepEqual([dev(p).status, dev(p).delivery_date], ['delivered', '2026-10-01']);
  assert.equal(lastEvent(p).action, 'delivered');
  assert.equal((await st(p, { status: 'in_use' })).status, 200);
  assert.equal(lastEvent(p).action, 'status');
  assert.deepEqual(JSON.parse(lastEvent(p).detail).status, { old: 'delivered', new: 'in_use' });
  assert.equal((await st(p, { status: 'out_of_service' })).json.error, 'Say why.');
  assert.equal((await st(p, { status: 'out_of_service', reason: 'Pump failed' })).status, 200);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM notifications WHERE user_id=? AND title LIKE ?`).get(ids.admin, `D-${p} is out of service%`)), 'the coordinator is told');
  const r = await st(p, { status: 'planned', reason: 'x' });
  assert.deepEqual([r.status, r.json.error], [409, 'This device cannot move from Out of service to Planned.']);
  assert.equal((await st(p, { status: 'removed' })).json.error, 'Say why.');
  const q = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await st(q, { status: 'replaced', reason: 'Old unit' })).json.error, 'Choose the device that replaced it.');
  assert.equal((await st(q, { status: 'replaced', reason: 'Old unit', replaced_by_id: q })).json.error, 'Choose the device that replaced it.');
  const nw = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await st(q, { status: 'replaced', reason: 'Old unit', replaced_by_id: nw })).status, 200);
  assert.deepEqual([dev(q).status, dev(q).replaced_by_id], ['replaced', nw]);
  assert.equal(lastEvent(q).action, 'replaced'); assert.equal(lastEvent(q).note, `Replaced by D-${nw}: Old unit`);
  assert.equal(lastEvent(nw).note, `Replaces D-${q}`);
  assert.equal((await t1.req('GET', `/api/inst/devices/${q}`)).json.device.status_word, `Replaced by D-${nw}`);
  assert.equal((await st(p, { status: 'removed', reason: 'Scrapped' })).status, 200);
  assert.deepEqual([(await st(p, { status: 'in_use' })).status], [409]);
});

test('moving an X-ray device answers the warning', async () => {
  const opg = await mkDevice(t1, { clinic_id: c1, category: 'opg', room: 'X-ray room' });
  const r = await t1.req('POST', `/api/inst/devices/${opg}/move`, { to_clinic_id: c2, room: 'X-ray room', reason: 'Clinic moved' });
  assert.equal(r.status, 200);
  assert.equal(r.json.warning, XRAY);
  assert.equal(dev(opg).clinic_id, c2);
  const ev = lastEvent(opg); assert.equal(ev.action, 'moved'); assert.deepEqual(JSON.parse(ev.detail).clinic_id, { old: c1, new: c2 });
  const chair = await mkDevice(t1, { clinic_id: c1 });
  const m = await t1.req('POST', `/api/inst/devices/${chair}/move`, { to_clinic_id: c1, room: 'Operatory 4', reason: 'New layout' });
  assert.deepEqual([m.status, m.json.warning], [200, undefined]);
  assert.equal((await t1.req('POST', `/api/inst/devices/${chair}/move`, { to_clinic_id: c2, room: 'Operatory 4' })).json.error, 'Say why.');
});

test('notes: a dated line in the history', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await t1.req('POST', `/api/inst/devices/${dv}/notes`, { note: '' })).json.error, 'Write the note.');
  assert.equal((await t1.req('POST', `/api/inst/devices/${dv}/notes`, { note: 'Hose clamp loose; told the nurse' })).status, 200);
  assert.deepEqual([lastEvent(dv).action, lastEvent(dv).note], ['note', 'Hose clamp loose; told the nurse']);
});

test('void and merge are for oversight; rows stay with who and why', async () => {
  const d2 = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await t1.req('POST', `/api/inst/devices/${d2}/void`, { reason: 'Typo' })).status, 403);
  await admin.req('POST', `/api/inst/devices/${d2}/void`, { reason: 'Typo' });
  const v = dev(d2); assert.ok(v.voided_by && v.voided_at); assert.equal(v.void_reason, 'Typo');
  assert.ok(!(await t1.req('GET', `/api/inst/clinics/${c1}`)).json.devices.some((x) => x.id === d2));
  assert.equal((await t1.req('GET', `/api/inst/devices/${d2}`)).status, 404, 'a voided device is gone for engineers');
  assert.equal((await admin.req('GET', `/api/inst/devices/${d2}`)).status, 200, 'and kept for oversight');
  // a device on an open job is not voided
  const onJob = await mkDevice(t1, { clinic_id: c1 });
  const job = fixtureJob(c1, { deviceId: onJob });
  const r = await admin.req('POST', `/api/inst/devices/${onJob}/void`, { reason: 'Typo' });
  assert.deepEqual([r.status, r.json.error], [409, `This device is on an open job (J-${job}).`]);
  // clinics
  const dupClinic = await mkClinic(t1, { name: unique('Duplicate clinic') });
  const dupClinicDevice = await mkDevice(t1, { clinic_id: dupClinic });
  assert.equal((await t1.req('POST', `/api/inst/clinics/${dupClinic}/merge`, { into_id: c1, reason: 'Same clinic' })).status, 403);
  const v2 = await admin.req('POST', `/api/inst/clinics/${dupClinic}/void`, { reason: 'Wrong entry' });
  assert.deepEqual([v2.status, v2.json.error], [409, 'This clinic still has devices or open jobs.']);
  await admin.req('POST', `/api/inst/clinics/${dupClinic}/merge`, { into_id: c1, reason: 'Same clinic' });
  assert.deepEqual([clinic(dupClinic).merged_into, clinic(dupClinic).active], [c1, 0]);
  assert.equal(dev(dupClinicDevice).clinic_id, c1);
  assert.deepEqual(clinicEvents(dupClinic).map((e) => e.action).slice(-1), ['merged_away']);
  assert.deepEqual(clinicEvents(c1).map((e) => e.action).slice(-1), ['merged_in']);
  assert.equal(clinicEvents(c1).at(-1).other_clinic_id, dupClinic);
  assert.equal((await t1.req('GET', `/api/inst/clinics/${dupClinic}`)).json.merged_into, c1, 'the old page points to the kept clinic');
  // an empty clinic can be voided; it leaves the list and its page
  const empty = await mkClinic(t1, { name: unique('Empty clinic') });
  assert.equal((await admin.req('POST', `/api/inst/clinics/${empty}/void`, { reason: 'Wrong entry' })).status, 200);
  assert.deepEqual([clinic(empty).void_reason, clinic(empty).voided_by], ['Wrong entry', ids.admin]);
  assert.equal(clinicEvents(empty).at(-1).action, 'voided');
  assert.equal((await t1.req('GET', `/api/inst/clinics/${empty}`)).status, 404);
  assert.ok((await admin.req('GET', '/api/inst/clinics?filter=voided')).json.clinics.some((x) => x.id === empty));
  assert.equal((await t1.req('GET', '/api/inst/clinics?filter=voided')).status, 403);
  // device merge: warranties move, the merged one points to the kept one
  const keep = await mkDevice(t1, { clinic_id: c1 }), dup = await mkDevice(t1, { clinic_id: c1 });
  const wd = (await t1.req('POST', `/api/inst/devices/${dup}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: '2026-01-01', months: 12 })).json.id;
  assert.equal((await admin.req('POST', `/api/inst/devices/${dup}/merge`, { into_id: keep, reason: 'Entered twice' })).status, 200);
  assert.deepEqual([dev(dup).merged_into, war(wd).device_id], [keep, keep]);
  assert.deepEqual([lastEvent(dup).action, lastEvent(keep).action], ['merged', 'merged']);
  assert.equal((await t1.req('GET', `/api/inst/devices/${dup}`)).json.merged_into, keep);
  // nothing was deleted
  assert.ok(dev(d2) && clinic(dupClinic) && clinic(empty) && dev(dup));
});

test('Add device pre-fills an MK Roots warranty only once Setup holds a length', async () => {
  const r0 = (await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}&category=chair_unit`)).json;
  assert.equal(r0.warranties.length, 0);
  assert.deepEqual([r0.category.service_months, r0.category.needs], [6, 'power,water,drain,air,suction,data,floor_box']);
  assert.ok(r0.categories.some((x) => x.key === 'opg' && x.label === 'Panoramic (OPG)'));
  assert.ok(r0.rooms.includes('X-ray room'));
  await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '12' });
  assert.deepEqual((await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}&category=chair_unit`)).json.warranties, [{ kind: 'mkroots', basis: 'handover', months: 12 }]);
  await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '0' });
  // warranties sent with the device are saved with it
  const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('W'), handover_date: '2026-05-01', warranties: [{ kind: 'mkroots', basis: 'handover', months: 12 }] });
  assert.equal(r.status, 200);
  const ws = sql(d, (x) => x.prepare('SELECT * FROM inst_warranties WHERE device_id=?').all(r.json.id));
  assert.deepEqual(ws.map((w) => [w.kind, w.start_date, w.end_date]), [['mkroots', '2026-05-01', '2027-04-30']]);
  // a bad warranty refuses the whole device
  const bad = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('W'), warranties: [{ kind: 'manufacturer', basis: 'manual', start_date: '2026-03-15', end_date: '2026-03-01' }] });
  assert.deepEqual([bad.status, bad.json.error], [400, 'The warranty end is before its start.']);
});

test('categories: oversight reads and changes them, logged old → new', async () => {
  assert.equal((await t1.req('GET', '/api/inst/categories')).status, 403);
  const list = (await admin.req('GET', '/api/inst/categories')).json.categories;
  assert.equal(list.find((x) => x.key === 'emergency').service_months, 12);
  assert.equal((await admin.req('PUT', '/api/inst/categories', { categories: [{ key: 'emergency', service_months: 99 }] })).json.error, 'A service interval is a whole number of months from 1 to 60, or none.');
  assert.equal((await admin.req('PUT', '/api/inst/categories', { categories: [{ key: 'emergency', service_months: 24 }] })).status, 200);
  assert.equal((await admin.req('GET', '/api/inst/categories')).json.categories.find((x) => x.key === 'emergency').service_months, 24);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_categories' AND detail LIKE ?`).get('%emergency%12 → 24%')));
  await admin.req('PUT', '/api/inst/categories', { categories: [{ key: 'emergency', service_months: 12 }] });
});

test('search and lookup: Western digits; lookup needs 3 letters or 6 digits, gives at most 10, refuses an unseen ?clinic= and the 61st call in a minute', async () => {
  const word = 'Zerqa' + Date.now().toString(36).slice(-4);
  const many = []; for (let i = 0; i < 12; i++) many.push(await mkClinic(t1, { name: `${word} clinic ${i}`, phone: `0155 ${String(1000 + i)} 77${String(10 + i)}` }));
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=ca')).status, 400);
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=ca')).json.error, 'Type at least 3 letters or 6 digits.');
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=12345')).status, 400);
  const found = (await rec.req('GET', `/api/inst/lookup?q=${word}`)).json.clinics;
  assert.equal(found.length, 10);
  const neverReturned = many.find((id) => !found.some((x) => x.id === id));
  assert.equal((await rec.req('GET', `/api/inst/lookup?clinic=${found[0].id}`)).status, 200, 'an id the lookup returned');
  assert.equal((await rec.req('GET', `/api/inst/lookup?clinic=${neverReturned}`)).status, 404);
  // the clinic of a call Reception sent may be looked at again
  const callClinic = await mkClinic(t1, { name: unique('Call clinic') });
  fixtureJob(callClinic, { from: RECEPTION });
  assert.equal((await rec.req('GET', `/api/inst/lookup?clinic=${callClinic}`)).status, 200);
  // search (engineers and oversight): Arabic-Indic digits, a serial, a D-number, a J-number
  const serial = unique('SRCH').replace(' ', '');
  const dv = await mkDevice(t1, { clinic_id: many[0], serial, model: 'Orthophos SL' });
  const s1 = (await t1.req('GET', `/api/inst/search?q=${encodeURIComponent('٠١٥٥ ١٠٠٠ ٧٧١٠')}`)).json.results;
  assert.ok(s1.some((x) => x.type === 'clinic' && x.id === many[0]));
  assert.ok((await t1.req('GET', `/api/inst/search?q=${serial.toLowerCase()}`)).json.results.some((x) => x.type === 'device' && x.id === dv));
  assert.ok((await t1.req('GET', `/api/inst/search?q=D-${dv}`)).json.results.some((x) => x.type === 'device' && x.id === dv));
  const job = fixtureJob(many[0]);
  assert.ok((await t1.req('GET', `/api/inst/search?q=j${job}`)).json.results.some((x) => x.type === 'job' && x.id === job && x.no === `J-${job}`));
  assert.ok((await t1.req('GET', `/api/inst/search?q=${word}`)).json.results.length <= 30);
  assert.equal((await rec.req('GET', `/api/inst/search?q=${word}`)).status, 403, 'Reception has only the lookup');
  // F7: the rate limit is tried on a second Reception person, so Rania's lookups in the next test are not held back
  const rec2 = (await newUser(d, admin, { role: 'member', department_id: RECEPTION })).client;
  const seen = []; for (let i = 0; i < 61; i++) seen.push((await rec2.req('GET', `/api/inst/lookup?q=${word}`)).status);
  assert.deepEqual(seen.slice(0, 60).filter((x) => x !== 200), []);
  assert.equal(seen.at(-1), 429);
  assert.equal((await rec2.req('GET', `/api/inst/lookup?q=${word}`)).json.error, 'Too many lookups. Wait a minute and try again.');
});

test('lookup fields are exactly the Reception summary of §3.3', async () => {
  const word = 'Wadi' + Date.now().toString(36).slice(-4);
  const cl = await mkClinic(t1, { name: `${word} Dental`, doctor: 'Dr Lookup', area: 'Zamalek', phone: '0122 444 8899', notes: 'Never shown to Reception', address: '5 Hidden St' });
  const dv = await mkDevice(t1, { clinic_id: cl, serial: unique('LK') });
  await t1.req('POST', `/api/inst/devices/${dv}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: today(), months: 12 });
  const x = (await rec.req('GET', `/api/inst/lookup?q=${word}`)).json.clinics[0];
  assert.deepEqual(Object.keys(x).sort(), ['area', 'devices', 'doctor', 'id', 'name', 'phone']);
  assert.deepEqual(Object.keys(x.devices[0]).sort(), ['brand', 'category', 'in_warranty', 'model', 'room']);
  assert.deepEqual([x.name, x.doctor, x.area, x.phone], [`${word} Dental`, 'Dr Lookup', 'Zamalek', '0122 444 8899']);
  assert.deepEqual(x.devices[0], { category: 'Dental chair unit', brand: 'Planmeca', model: 'Compact i5', room: 'Operatory 1', in_warranty: true });
  assert.deepEqual(Object.keys((await rec.req('GET', `/api/inst/lookup?clinic=${cl}`)).json.clinics[0]).sort(), ['area', 'devices', 'doctor', 'id', 'name', 'phone']);
});

test('idem: same key twice → one device and the same answer; 20 in parallel → one; another user → 409; a refused request is not stored', async () => {
  const k = uuid(), body = { ...DEVICE, clinic_id: c1, serial: unique('IDEM1') };
  const a = await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } });
  const b = await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } });
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.deepEqual(b.json, a.json);
  const serial2 = unique('IDEM2');
  const k2 = uuid(); const many = await Promise.all(Array.from({ length: 20 }, () => t1.req('POST', '/api/inst/devices', { ...body, serial: serial2 }, { headers: { 'idempotency-key': k2 } })));
  assert.deepEqual([...new Set(many.map((m) => m.status))], [200]);
  assert.equal(new Set(many.map((m) => m.json.id)).size, 1);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_devices WHERE serial=?').get(serial2).n), 1);
  const other = await t2.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } });
  assert.deepEqual([other.status, other.json.error], [409, 'This item was already sent differently.']);
  const otherRoute = await t1.req('POST', `/api/inst/devices/${a.json.id}/notes`, { note: 'x' }, { headers: { 'idempotency-key': k } });
  assert.deepEqual([otherRoute.status, otherRoute.json.error], [409, 'This item was already sent differently.']);
  const k3 = uuid(); assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, model: '' }, { headers: { 'idempotency-key': k3 } })).status, 400);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM idem_keys WHERE key=?').get(k3).n), 0, 'a refusal is never stored');
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, serial: unique('IDEM3') }, { headers: { 'idempotency-key': k3 } })).status, 200);
  for (const bad of ['nope', k.toUpperCase(), '12345678-1234-1234-1234-123456789012'])
    assert.equal((await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': bad } })).json.error, 'The item key is not valid.', bad);
  const stored = sql(d, (x) => x.prepare('SELECT * FROM idem_keys WHERE key=?').get(k));
  assert.deepEqual([stored.user_id, stored.route, stored.entity_type, stored.entity_id, stored.status], [ids.t1, 'POST /api/inst/devices', 'inst_device', a.json.id, 200]);
  // the replay wrote nothing: one 'added' line for the device
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_device_events WHERE device_id=? AND action='added'`).get(a.json.id).n), 1);
  // notes and verify honour it too
  const kn = uuid();
  await t1.req('POST', `/api/inst/devices/${a.json.id}/notes`, { note: 'Once' }, { headers: { 'idempotency-key': kn } });
  await t1.req('POST', `/api/inst/devices/${a.json.id}/notes`, { note: 'Once' }, { headers: { 'idempotency-key': kn } });
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_device_events WHERE device_id=? AND action='note'`).get(a.json.id).n), 1);
});

test('idem keys older than 30 days are cleaned up at 03:30', async () => {
  // F10: the rows are dated from the same clock the job is run with
  const now = new Date();
  const old = new Date(now.getTime() - 31 * 864e5).toISOString(), fresh = new Date(now.getTime() - 29 * 864e5).toISOString();
  const [kOld, kFresh] = [uuid(), uuid()];
  sql(d, (x) => {
    const ins = x.prepare(`INSERT INTO idem_keys (key, user_id, route, entity_type, entity_id, status, response, created_at) VALUES (?,?,?,?,?,?,?,?)`);
    ins.run(kOld, ids.t1, 'POST /api/inst/devices', 'inst_device', 1, 200, '{}', old);
    ins.run(kFresh, ids.t1, 'POST /api/inst/devices', 'inst_device', 1, 200, '{}', fresh);
  });
  await runJob(admin, 'cleanup', now.toISOString());
  const left = sql(d, (x) => x.prepare('SELECT key FROM idem_keys WHERE key IN (?,?)').all(kOld, kFresh)).map((r) => r.key);
  assert.deepEqual(left, [kFresh]);
});

test('the clinic list: 50 per page with its counts and filters; the clinic page groups devices by room', async () => {
  const word = 'Listy' + Date.now().toString(36).slice(-4);
  const cl = await mkClinic(t1, { name: `${word} Clinic`, area: 'Heliopolis', doctor: 'Dr List' });
  const a = await mkDevice(t1, { clinic_id: cl, room: 'Operatory 2' });
  const imp = await mkDevice(t1, { clinic_id: cl, room: 'Sterilisation', category: 'autoclave' });
  sql(d, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(imp));
  // ends 10 days from today (any day the suite runs): inside the 30-day window
  const in10 = (() => { const x = new Date(); x.setDate(x.getDate() + 10); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })();
  await t1.req('POST', `/api/inst/devices/${a}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: today(), end_date: in10 });
  await t1.req('POST', `/api/inst/devices/${imp}/warranties`, { kind: 'manufacturer', basis: 'install', months: 12 });
  const r = (await t1.req('GET', `/api/inst/clinics?q=${word}`)).json;
  assert.equal(r.clinics.length, 1);
  const row1 = r.clinics[0];
  assert.deepEqual([row1.no, row1.devices, row1.warranties_ending, row1.not_checked, row1.no_start, row1.open_jobs], [`C-${cl}`, 2, 1, 1, 1, 0]);
  for (const f of ['unverified', 'imported', 'warranty', 'no_start']) assert.ok((await t1.req('GET', `/api/inst/clinics?q=${word}&filter=${f}`)).json.clinics.some((x) => x.id === cl), f);
  assert.equal((await t1.req('GET', `/api/inst/clinics?q=${word}&filter=check`)).json.clinics.length, 0);
  assert.ok((await t1.req('GET', '/api/inst/clinics?area=heliopolis')).json.clinics.some((x) => x.id === cl));
  assert.equal((await t1.req('GET', '/api/inst/clinics?filter=nonsense')).status, 400);
  const all = (await t1.req('GET', '/api/inst/clinics')).json;
  assert.ok(all.clinics.length <= 50 && all.total >= all.clinics.length);
  const page = (await t1.req('GET', `/api/inst/clinics/${cl}`)).json;
  assert.equal(page.clinic.no, `C-${cl}`);
  assert.deepEqual(page.devices.map((x) => [x.no, x.room]).sort(), [[`D-${a}`, 'Operatory 2'], [`D-${imp}`, 'Sterilisation']].sort());
  assert.equal(page.devices.find((x) => x.id === imp).word.word, 'Start date missing (from import, not checked)');
  assert.ok(page.timeline.some((e) => e.kind === 'device' && e.device_id === a && e.action === 'added'));
  assert.ok(page.timeline.some((e) => e.kind === 'clinic' && e.action === 'added'));
});

test('Reception may add a new clinic while sending a call: four fields, flagged "check details"', async () => {
  const r = await rec.req('POST', '/api/inst/clinics', { name: unique('Called in'), doctor: 'Dr Caller', phone: '0128 300 4455', area: 'Dokki', notes: 'not taken', address: 'not taken', force: true });
  assert.equal(r.status, 200);
  const x = clinic(r.json.id);
  assert.deepEqual([x.check_details, x.source, x.notes, x.address, x.doctor, x.area], [1, 'call', '', '', 'Dr Caller', 'Dokki']);
  assert.ok((await t1.req('GET', '/api/inst/clinics?filter=check')).json.clinics.some((y) => y.id === r.json.id));
  // the engineer clears the flag once the details are checked
  const cur = (await t1.req('GET', `/api/inst/clinics/${r.json.id}`)).json.clinic;
  assert.equal((await t1.req('PATCH', `/api/inst/clinics/${r.json.id}`, { check_details: false, base_updated_at: cur.updated_at })).status, 200);
  assert.equal(clinic(r.json.id).check_details, 0);
});

test('review I1: a merge never makes a device its own parent; sub-devices move only under a main device at the same clinic', async () => {
  const main = await mkDevice(t1, { clinic_id: c1 }), sub = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main });
  // a main device into its own sub-device: refused
  const r = await admin.req('POST', `/api/inst/devices/${main}/merge`, { into_id: sub, reason: 'Duplicate' });
  assert.deepEqual([r.status, r.json.error], [400, 'A device cannot be merged into one of its own sub-devices. Merge the sub-device into it instead.']);
  assert.deepEqual([dev(main).merged_into, dev(sub).parent_id], [null, main], 'nothing changed');
  // a main device into another main device at the same clinic: its sub-devices follow
  const keep = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await admin.req('POST', `/api/inst/devices/${main}/merge`, { into_id: keep, reason: 'Entered twice' })).status, 200);
  assert.deepEqual([dev(sub).parent_id, dev(keep).parent_id], [keep, null]);
  assert.deepEqual(JSON.parse(lastEvent(sub).detail), { parent_id: { old: main, new: keep } });
  // a main device into a device that is itself a sub-device: the sub-devices stand alone (one level only)
  const main2 = await mkDevice(t1, { clinic_id: c1 }), sub2 = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main2 });
  assert.equal((await admin.req('POST', `/api/inst/devices/${main2}/merge`, { into_id: sub, reason: 'Entered twice' })).status, 200);
  assert.deepEqual([dev(sub2).parent_id, dev(sub).parent_id], [null, keep]);
  // a main device into one at another clinic: the same
  const main3 = await mkDevice(t1, { clinic_id: c1 }), sub3 = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main3 }), far = await mkDevice(t1, { clinic_id: c2 });
  assert.equal((await admin.req('POST', `/api/inst/devices/${main3}/merge`, { into_id: far, reason: 'Entered twice' })).status, 200);
  assert.equal(dev(sub3).parent_id, null);
  assert.ok(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_devices WHERE parent_id=id').get().n) === 0, 'no device is its own parent');
});

test('review M4: sub-devices: under a main device of the same clinic, one level', async () => {
  const main = await mkDevice(t1, { clinic_id: c1 }), other = await mkDevice(t1, { clinic_id: c2 });
  const sub = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main });
  const err = async (b) => (await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('SUB'), ...b })).json.error;
  assert.equal(await err({ parent_id: other }), 'Choose a main device at this clinic.', 'another clinic');
  assert.equal(await err({ parent_id: sub }), 'Choose a main device at this clinic.', 'a sub-device is not a main device');
  const x = (await t1.req('GET', `/api/inst/devices/${main}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${main}`, { parent_id: other, base_updated_at: x.updated_at })).status, 400);
  const lone = await mkDevice(t1, { clinic_id: c1 }), y = (await t1.req('GET', `/api/inst/devices/${main}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${main}`, { parent_id: lone, base_updated_at: y.updated_at })).json.error, 'A device with sub-devices cannot be a sub-device.');
  // the form's choice list: the clinic's main devices only
  const nd = (await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}`)).json;
  assert.ok(nd.main_devices.some((m) => m.id === main) && !nd.main_devices.some((m) => m.id === sub));
  // an edit can take a sub-device off its main device
  const z = (await t1.req('GET', `/api/inst/devices/${sub}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${sub}`, { parent_id: null, base_updated_at: z.updated_at })).status, 200);
  assert.equal(dev(sub).parent_id, null);
});

test('review M7: a main device with live sub-devices is not voided until they are moved or voided', async () => {
  const main = await mkDevice(t1, { clinic_id: c1 }), sub = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main });
  const r = await admin.req('POST', `/api/inst/devices/${main}/void`, { reason: 'Wrong entry' });
  assert.deepEqual([r.status, r.json.error], [409, 'Move or void its sub-devices first.']);
  assert.equal((await admin.req('POST', `/api/inst/devices/${sub}/void`, { reason: 'Wrong entry' })).status, 200);
  assert.equal((await admin.req('POST', `/api/inst/devices/${main}/void`, { reason: 'Wrong entry' })).status, 200);
});

test('review M1: a move to another clinic drops a project not linked to it, and says so', async () => {
  const planned = await mkDevice(t1, { clinic_id: c1, status: 'planned', project_id: PROJ_LINKED });
  assert.equal((await t1.req('POST', `/api/inst/devices/${planned}/move`, { to_clinic_id: c2, room: 'Operatory 1', reason: 'Goes to the other branch' })).status, 200);
  assert.deepEqual([dev(planned).clinic_id, dev(planned).project_id], [c2, null]);
  assert.deepEqual(JSON.parse(lastEvent(planned, 'moved').detail).project_id, { old: PROJ_LINKED, new: null });
  // a project linked to both clinics stays
  sql(d, (x) => x.prepare('INSERT OR REPLACE INTO inst_project_links (project_id, clinic_id, armed_at) VALUES (?,?,?)').run(PROJ_A, c2, ts()));
  const both = await mkDevice(t1, { clinic_id: c2, status: 'planned', project_id: PROJ_A });
  await t1.req('POST', `/api/inst/devices/${both}/move`, { to_clinic_id: c2, room: 'Operatory 2', reason: 'Other room' });
  assert.equal(dev(both).project_id, PROJ_A);
});

test('review M3: Replaced by… adds the new device and marks the old one replaced in one save', async () => {
  const old = await mkDevice(t1, { clinic_id: c1, category: 'autoclave', brand: 'W&H', model: 'Lisa', room: 'Sterilisation' });
  const nd = (await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}&replaces=${old}`)).json;
  assert.deepEqual(nd.replaces, { id: old, no: `D-${old}`, category: 'autoclave', brand: 'W&H', model: 'Lisa', room: 'Sterilisation', clinic_id: c1 });
  const body = { ...DEVICE, category: 'autoclave', brand: 'W&H', model: 'Lisa 2', room: 'Sterilisation', clinic_id: c1, serial: unique('NEW'), replaces_id: old };
  assert.equal((await t1.req('POST', '/api/inst/devices', body)).json.error, 'Say why.');
  const r = await t1.req('POST', '/api/inst/devices', { ...body, replace_reason: 'Boiler failed' });
  assert.equal(r.status, 200);
  assert.deepEqual([dev(old).status, dev(old).replaced_by_id, dev(old).status_note], ['replaced', r.json.id, 'Boiler failed']);
  assert.deepEqual([lastEvent(old).action, lastEvent(old).note], ['replaced', `Replaced by D-${r.json.id}: Boiler failed`]);
  assert.equal(lastEvent(r.json.id).note, `Replaces D-${old}`);
  // an old device already replaced cannot be replaced again
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, serial: unique('NEW'), replace_reason: 'x' })).json.error, 'Choose the device it replaces.');
});

test('Task 6 carry N1: removed or replaced sub-devices never block voiding the main device; they are let go with a history line', async () => {
  const main = await mkDevice(t1, { clinic_id: c1 });
  const gone = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main });
  const swapped = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main });
  assert.equal((await t1.req('POST', `/api/inst/devices/${gone}/status`, { status: 'removed', reason: 'Broken beyond repair' })).status, 200);
  const newer = await mkDevice(t1, { clinic_id: c1, category: 'handpiece' });
  assert.equal((await t1.req('POST', `/api/inst/devices/${swapped}/status`, { status: 'replaced', reason: 'Worn out', replaced_by_id: newer })).status, 200);
  const r = await admin.req('POST', `/api/inst/devices/${main}/void`, { reason: 'Wrong entry' });
  assert.equal(r.status, 200, r.text);
  assert.ok(dev(main).voided_at);
  for (const s of [gone, swapped]) {
    assert.equal(dev(s).parent_id, null);
    assert.ok(!dev(s).voided_at, 'the sub-device itself is not voided');
    const e = lastEvent(s, 'edited');
    assert.deepEqual(JSON.parse(e.detail).parent_id, { old: main, new: null });
    assert.equal(e.note, `No longer under D-${main}: D-${main} was voided`);
  }
  // a live sub-device still blocks (review M7)
  const main2 = await mkDevice(t1, { clinic_id: c1 }), live = await mkDevice(t1, { clinic_id: c1, category: 'handpiece', parent_id: main2 });
  assert.equal((await admin.req('POST', `/api/inst/devices/${main2}/void`, { reason: 'Wrong entry' })).status, 409);
  assert.equal(dev(live).parent_id, main2);
});

test('Task 6 carry N2: a replacement is at the same clinic as the device it replaces', async () => {
  const old = await mkDevice(t1, { clinic_id: c2, category: 'autoclave', brand: 'W&H', model: 'Lisa', room: 'Sterilisation' });
  const body = { ...DEVICE, category: 'autoclave', brand: 'W&H', model: 'Lisa 2', room: 'Sterilisation', clinic_id: c1, serial: unique('NEW'), replaces_id: old, replace_reason: 'Boiler failed' };
  assert.equal((await t1.req('POST', '/api/inst/devices', body)).json.error, 'Choose the device it replaces.');
  assert.equal(dev(old).status, 'in_use', 'nothing written');
  // the status route's "Replaced: pick a device already in Roots" follows the same rule
  const elsewhere = await mkDevice(t1, { clinic_id: c1 });
  assert.equal((await t1.req('POST', `/api/inst/devices/${old}/status`, { status: 'replaced', reason: 'x', replaced_by_id: elsewhere })).json.error, 'Choose the device that replaced it.');
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, clinic_id: c2 })).status, 200);
});

test('access: Sales, Accounting and Site get 403 on every register route; with only Jobs on, Clinics & devices is off (F4)', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1 });
  for (const who of [c.sales, c.acc, c.slead, c.smem, c.mkt]) {
    assert.equal((await who.req('GET', '/api/inst/clinics')).status, 403);
    assert.equal((await who.req('GET', `/api/inst/clinics/${c1}`)).status, 403);
    assert.equal((await who.req('GET', `/api/inst/devices/${dv}`)).status, 403);
    assert.equal((await who.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('A') })).status, 403);
    assert.equal((await who.req('POST', '/api/inst/clinics', { name: unique('A'), force: true })).status, 403);
    assert.equal((await who.req('GET', '/api/inst/lookup?q=clinic')).status, 403);
    assert.equal((await who.req('GET', '/api/inst/search?q=clinic')).status, 403);
    assert.equal((await who.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}`)).status, 403);
  }
  // Reception: the lookup and a new clinic only
  for (const [m, u] of [['GET', '/api/inst/clinics'], ['GET', `/api/inst/clinics/${c1}`], ['GET', `/api/inst/devices/${dv}`], ['GET', '/api/inst/search?q=clinic']]) assert.equal((await rec.req(m, u)).status, 403, u);
  assert.equal((await rec.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: unique('A') })).status, 403);
  // Mona (Installation, a lead) is an engineer like the others
  assert.equal((await c.mona.req('GET', '/api/inst/clinics')).status, 200);
  // F4: Jobs on, Clinics & devices off for Installation
  const mods = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.id === INST).modules;
  assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods.filter((m) => m !== 'inst_register') })).status, 200);
  try {
    const r = await t1.req('GET', '/api/inst/clinics');
    assert.deepEqual([r.status, r.json.error], [403, NO_TOOL]);
    assert.equal((await t1.req('GET', `/api/inst/devices/${dv}`)).status, 403);
    assert.equal((await t1.req('GET', '/api/inst/home')).status, 200, 'Jobs still answers');
  } finally {
    assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods })).status, 200);
  }
  assert.equal((await t1.req('GET', '/api/inst/clinics')).status, 200);
  // review M10: Reception with Service calls off has no lookup and no clinic form
  const recMods = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.id === RECEPTION).modules;
  assert.equal((await admin.req('PATCH', `/api/departments/${RECEPTION}`, { modules: recMods.filter((m) => m !== 'inst_intake') })).status, 200);
  try {
    assert.equal((await rec.req('GET', '/api/inst/lookup?q=clinic')).status, 403);
    assert.equal((await rec.req('POST', '/api/inst/clinics', { name: unique('Off'), force: true })).status, 403);
    // and with every Installation tool off, nobody (the coordinator and CEO included) reaches the register
    assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods.filter((m) => !m.startsWith('inst_')) })).status, 200);
    try {
      for (const who of [admin, c.ceo, t1]) {
        assert.equal((await who.req('GET', '/api/inst/clinics')).status, 403);
        assert.equal((await who.req('GET', '/api/inst/lookup?q=clinic')).status, 403);
      }
    } finally {
      assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods })).status, 200);
    }
  } finally {
    assert.equal((await admin.req('PATCH', `/api/departments/${RECEPTION}`, { modules: recMods })).status, 200);
  }
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=clinic')).status, 200);
});
