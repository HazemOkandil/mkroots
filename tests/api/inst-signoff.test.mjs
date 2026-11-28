// Installation 1.6 Task 12: the doctor's sign-off (spec 4.4 inst_signoffs, 4.5 statements, 4.8 …/signoff and …/close-unsigned, 5.7, 6.8, 9.2
// sign-off rows, 12.4 risk 5, 14.6.8). Owner's answers (2.3, binding): Q6 — the doctor only, no stand-in signers and no phone confirmation; every
// visit, site visits included, is signed by the doctor or ends as "Closed — not signed (reason)". Q13 (a) — the coordinator or the CEO closes a job
// without sign-off with a reason and a note; the job is never Done; when the coordinator closes one, the CEO is told.
// Pre-flight F11: the "sign-offs to check" test has its own unsigned visit within 7 days. F13: the demo's signed visit on Capital Dental.
// Run: node --test tests/api/inst-signoff.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInst, crew, sql, row, idsOf, notes, mkDevice, mkCall, take, sendPlan, decide, dayPlus, book, report, signed, signLater, mkClinic, SIG } from '../helpers/inst.mjs';

let d, c, ids, t1, t2, admin, ceo, CL, CL3;
const TODAY = dayPlus(0);
const job = (id) => row(d, 'inst_jobs', id);
const visit = (id) => row(d, 'inst_visits', id);
const dev = (id) => row(d, 'inst_devices', id);
const war = (id) => row(d, 'inst_warranties', id);
const sign = (vid) => sql(d, (x) => x.prepare('SELECT * FROM inst_signoffs WHERE visit_id=?').get(vid));
const visitDevices = (v) => sql(d, (x) => x.prepare('SELECT * FROM inst_visit_devices WHERE visit_id=? ORDER BY id').all(v));
const events = (v, action) => sql(d, (x) => x.prepare('SELECT * FROM inst_job_events WHERE visit_id=? AND action=? ORDER BY id').all(v, action));
const ok = (r) => { assert.equal(r.status, 200, r.text); return r; };
const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();
const secondsAgo = (n) => new Date(Date.now() - n * 1000).toISOString();
// the visit happened n days ago (its booked and its recorded day)
const backdateVisitDay = (v, n) => sql(d, (x) => x.prepare('UPDATE inst_visits SET visit_day=?, planned_date=? WHERE id=?').run(dayPlus(-n), dayPlus(-n), v));
const jobPage = async (cl, j) => (await cl.req('GET', `/api/inst/jobs/${j}`)).json;
const visitOf = async (cl, j, v) => (await jobPage(cl, j)).visits.find((x) => x.id === v);
// a 1x1 PNG: a real PNG, but not the size of a typed-name signature
const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// a job on a clinic (CL unless given) with `n` fresh chairs (6-monthly service), taken and planned by Tarek, approved by the coordinator and
// booked today for Tarek. kind 'install': planned devices on an installation job.
async function newJob({ clinic = CL, kind, n = 1, asks = ['Chair 2 not spraying water'], plan = {} } = {}) {
  const devices = [];
  for (let i = 0; i < n; i++) devices.push(await mkDevice(t1, { clinic_id: clinic, ...(kind === 'install' ? { status: 'planned' } : {}) }));
  const j = await mkCall(admin, { clinic_id: clinic, device_ids: devices, asks, urgency: 3, ...(kind ? { kind } : {}) });
  await take(t1, j);
  ok(await decide(admin, await sendPlan(t1, j, plan), { decision: 'approve' }));
  const v = await book(admin, j, { people: [ids.t1] });
  return { j, v, devices };
}

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, ceo } = c);
  ids = await idsOf(c);
  CL = await mkClinic(admin, { doctor: 'Dr Hany Fawzy', city: 'Cairo' });
  CL3 = await mkClinic(admin, { doctor: 'Dr Third Clinic', city: 'Giza' });
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

let signedJob, signedVisit;
test('signature checks: a bad PNG, a wrong size, an unknown statement, a statement of another kind → 400; an older listed version is accepted', async () => {
  const x = await newJob();
  assert.equal((await report(t1, x.v, signed({ signature: 'data:image/png;base64,AAAA' }))).json.error, 'The signature could not be read.');
  assert.equal((await report(t1, x.v, signed({ signature: PNG_1X1 }))).json.error, 'The signature could not be read.');
  assert.equal((await report(t1, x.v, signed({ statement: 'I agree.' }))).json.error, 'The statement is not one Roots knows.');
  const ins = await newJob({ kind: 'install' });
  const r = await report(t1, ins.v, signed({ kind: 'visit' }));
  assert.deepEqual([r.status, r.json.error], [400, 'This statement is for another kind of visit.']);
  // nothing was written by a refusal
  assert.deepEqual([visit(x.v).status, sign(x.v), visit(ins.v).status], ['booked', undefined, 'booked']);
  // the phone says another version number, but the text is a listed version of this kind: accepted, stored as that version
  ok(await report(t1, x.v, signed({ statement_version: 7 })));
  const s = sign(x.v);
  assert.deepEqual([s.statement_version, s.statement_kind, s.signer_role, s.signer_name, s.signed_later, !!s.signature, s.summary_hash.length], [1, 'visit', 'doctor', 'Dr Hany Fawzy', 0, true, 64]);
  assert.equal(job(x.j).status, 'done');
  const p = await jobPage(admin, x.j);
  assert.equal(p.job.status_word, 'Done — signed by Dr Hany Fawzy (doctor)');
  const pv = p.visits.find((y) => y.id === x.v);
  assert.equal(pv.signed, true); assert.equal(pv.sign_word, ''); assert.equal(pv.signoff.word, 'Signed by Dr Hany Fawzy (doctor)');
  assert.ok(pv.signoff.signature.startsWith('data:image/png;base64,'));
  assert.equal(notes(d, ids.admin, `J-${x.j} done — signed by Dr Hany Fawzy (doctor)`).length, 1, 'the coordinator, who also sent the job, is told once (M-8)');
  signedJob = x.j; signedVisit = x.v;
});

test('doctor only (Q6): any other role → 400 "Only the doctor signs (Setup)."; the phone-confirm and site-confirm routes do not exist', async () => {
  const x = await newJob();
  assert.equal((await report(t1, x.v, signed({ signer_role: 'nurse_assistant', signer_reason: 'busy' }))).json.error, 'Only the doctor signs (Setup).');
  assert.equal((await report(t1, x.v, signed({ signer_role: 'site_engineer' }))).json.error, 'Only the doctor signs (Setup).');
  assert.equal((await admin.req('POST', `/api/inst/visits/${x.v}/phone-confirm`, { name: 'Dr Hany' })).status, 404);
  assert.equal((await admin.req('POST', `/api/inst/visits/${x.v}/site-confirm`, { name: 'Dr Hany' })).status, 404);
  // Setup carries no stand-in switch (Q6: they stay off and are not offered)
  const s = JSON.stringify((await ceo.req('GET', '/api/inst/settings')).json);
  assert.ok(!s.includes('inst_signer_roles') && !s.includes('inst_phone_confirm'), s.slice(0, 200));
  assert.equal(visit(x.v).status, 'booked');
});

test('names: 2–120 characters; Arabic accepted; a 300-character name refused; the typed name is stored cleaned', async () => {
  const x = await newJob();
  assert.equal((await report(t1, x.v, signed({ signer_name: 'x'.repeat(300) }))).json.error, "The signer's name must be 2 to 120 characters.");
  assert.equal((await report(t1, x.v, signed({ signer_name: ' D‏ ' }))).json.error, "The signer's name must be 2 to 120 characters.");
  const v5 = await newJob();
  assert.equal((await report(t1, v5.v, signed({ signer_name: 'د. هاني فوزي' }))).status, 200);
  assert.equal(sign(v5.v).signer_name, 'د. هاني فوزي');
  // invisible direction marks out, spaces tidied (A6 N1); "Dr" and the dot never make a mismatch with the doctor on file
  ok(await report(t1, x.v, signed({ signer_name: '‏Dr.  Hany Fawzy ' })));
  assert.deepEqual([sign(x.v).signer_name, sign(x.v).name_matches], ['Dr. Hany Fawzy', 1]);
});

test('an offline report that adds a device found on site, with the clinic renamed meanwhile, is accepted with drift recorded', async () => {
  const cl2 = await mkClinic(admin, { doctor: 'Dr Hany Fawzy', city: 'Cairo' });
  const old = (await t1.req('GET', `/api/inst/clinics/${cl2}`)).json.clinic;
  const x = await newJob({ clinic: cl2 });
  // the clinic is renamed in Roots while the phone was offline (the phone still shows the old name)
  ok(await admin.req('PATCH', `/api/inst/clinics/${cl2}`, { name: `${old.name} Center`, base_updated_at: old.updated_at }));
  const r = await report(t1, x.v, signed({ addDevice: { client_key: 'new-1', category: 'autoclave', brand: 'Melag', model: 'Vacuklav', serial: 'MG-9' }, displayClinic: old.name }));
  assert.equal(r.status, 200, r.text); assert.equal(job(x.j).status, 'done');
  assert.match(sign(x.v).drift, new RegExp(`clinic name: ${old.name} → ${old.name} Center`));
  assert.ok(JSON.parse(sign(x.v).checks).includes('drift'));
  // the device found here: on the clinic and on the job in one step, with its result from this visit
  const nd = sql(d, (y) => y.prepare(`SELECT * FROM inst_devices WHERE clinic_id=? AND serial='MG-9'`).get(cl2));
  assert.ok(nd, 'the device was added to the clinic');
  assert.deepEqual([nd.category, nd.status, nd.last_service_date, nd.room], ['autoclave', 'in_use', TODAY, 'Sterilisation']);
  assert.ok(sql(d, (y) => y.prepare('SELECT 1 FROM inst_job_devices WHERE job_id=? AND device_id=? AND removed_at IS NULL').get(x.j, nd.id)), 'on the job');
  const row2 = visitDevices(x.v).find((y) => y.device_id === nd.id);
  assert.deepEqual([row2.client_key, row2.result], ['new-1', 'working']);
  assert.ok(sql(d, (y) => y.prepare(`SELECT 1 FROM inst_device_events WHERE device_id=? AND action='added'`).get(nd.id)));
  // the visit shows the drift
  assert.match((await visitOf(admin, x.j, x.v)).signoff.drift_word, /^Details changed since the doctor signed: clinic name/);
});

test('a device found on site: Add device rules apply, and only on a work visit', async () => {
  const x = await newJob();
  assert.equal((await report(t1, x.v, { addDevice: { client_key: 'new-1', category: 'no-such', brand: 'Melag', model: 'V', serial: 'Q-1' } })).json.error, 'Choose a device category from the list.');
  assert.equal((await report(t1, x.v, { addDevice: { client_key: 'new-1', category: 'autoclave', brand: 'Melag', model: 'V', serial: 'Q-1', result: '' } })).json.error, 'Give a result for Melag V.');
  const ins = await newJob({ kind: 'install' });
  assert.equal((await report(t1, ins.v, { addDevice: { client_key: 'new-1', category: 'autoclave', brand: 'Melag', model: 'V', serial: 'Q-2' } })).json.error, 'A device found on site is added on a repair, service or check visit only.');
  assert.equal(visit(x.v).status, 'booked');
});

test('a summary that does not match the report → needs decision, nothing lost', async () => {
  const x = await newJob();
  const r = await report(t1, x.v, signed({ tamperSummary: true }));
  assert.equal(r.status, 200, r.text); assert.equal(visit(x.v).decision_reason, 'summary_mismatch'); assert.notEqual(job(x.j).status, 'done');
  assert.equal(visit(x.v).status, 'needs_decision');
  // nothing lost: the report rows are stored, the typed signature is kept on the job's history, the coordinator decides
  assert.equal(visitDevices(x.v).length, 1);
  const held = events(x.v, 'signoff_held');
  assert.equal(held.length, 1); assert.equal(JSON.parse(held[0].detail).signature, SIG);
  assert.equal(notes(d, ids.admin, `Report needs your decision: J-${x.j} visit 1`)[0].major, 1);
  // accepted: the work counts, the signature does not (Waiting for sign-off; Sign later or the next visit can still sign it)
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept', note: 'Spoke to the doctor' }));
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['done', 'signoff_wait']);
  assert.ok((await visitOf(t1, x.j, x.v)).can.sign_later);
});

test('a signer named like a Roots user → needs decision (signer_is_user)', async () => {
  const x = await newJob();
  assert.equal((await report(t1, x.v, signed({ signer_name: 'chief  executive' }))).status, 200);
  assert.equal(visit(x.v).decision_reason, 'signer_is_user');
  assert.equal(visit(x.v).status, 'needs_decision'); assert.notEqual(job(x.j).status, 'done');
  // the phone checks it first: the pack carries the people's name keys
  assert.ok((await jobPage(t1, x.j)).report_form.user_keys.includes('chief executive'));
});

test('RF2 Arabic marks and spacing never make a summary mismatch', async () => {
  const x = await newJob();
  const r = await report(t1, x.v, signed({ work_done: 'تم تغيير‏ الفلتر  ', askNote: 'تم‎', signer_name: 'هانيـ فوزي ' }));
  assert.equal(r.status, 200, r.text); assert.equal(visit(x.v).status, 'done'); assert.equal(visit(x.v).decision_reason, '');
  assert.equal(job(x.j).status, 'done');
});

let j10, v10;
test('no sign-off: Waiting for sign-off, never Done; the visit carries "Sign-off missing"', async () => {
  const x = await newJob(); j10 = x.j; v10 = x.v;
  ok(await report(t1, v10, { no_sign_reason: 'doctor_absent' })); assert.equal(job(j10).status, 'signoff_wait');
  const pv = await visitOf(admin, j10, v10);
  assert.deepEqual([pv.signed, pv.sign_word], [false, 'Sign-off missing — doctor not here']);
  // Sign later (within 7 days): the engineer who went, or the coordinator or CEO (4.8); not an engineer who did not go
  assert.deepEqual([(await visitOf(t1, j10, v10)).can.sign_later, (await visitOf(t2, j10, v10)).can.sign_later, pv.can.sign_later], [true, false, true]);
  assert.equal((await visitOf(t1, j10, v10)).sign_later.kind, 'visit');
});

test('a two-visit job is Done only when every done visit counts as signed, or the second sign-off covers the first', async () => {
  const twoVisits = async () => {
    const x = await newJob({ plan: { visits_needed: 2 } });
    ok(await report(t1, x.v, { outcome: 'temporary' }));
    assert.equal(job(x.j).status, 'follow_up');
    return { ...x, v2: await book(admin, x.j, { people: [ids.t1] }) };
  };
  // visit 1 unsigned (follow_up), visit 2 signed without covers → signoff_wait
  const a = await twoVisits();
  ok(await report(t1, a.v2, signed({})));
  assert.equal(job(a.j).status, 'signoff_wait'); assert.equal(sign(a.v).covered_by, null);
  // the hand-over screen of visit 2 shows visit 1, still unsigned, with its own summary
  const b = await twoVisits();
  const f = (await jobPage(t1, b.j)).report_form;
  assert.deepEqual(f.unsigned.map((u) => [u.id, u.seq, u.day]), [[b.v, 1, TODAY]]);
  assert.ok(JSON.parse(f.unsigned[0].summary).devices.length === 1);
  // a cover of a visit that is not waiting for a sign-off → 400
  assert.equal((await report(t1, b.v2, signed({ covers: [signedVisit] }))).json.error, 'An earlier visit shown to the doctor is not waiting for sign-off. Reload.');
  // with covers:[visit 1] → done and visit 1 covered_by set; the statement carries the "also confirms" line
  ok(await report(t1, b.v2, signed({ covers: [b.v] })));
  assert.equal(job(b.j).status, 'done');
  assert.equal(sign(b.v).covered_by, sign(b.v2).id);
  assert.equal(sign(b.v).no_sign_reason, 'doctor_absent', 'the covered visit keeps its reason');
  assert.deepEqual(JSON.parse(sign(b.v2).covers), [b.v]);
  assert.match(sign(b.v2).statement, /\nThis also confirms visit 1 of \d{2}\/\d{2}\/\d{4} shown above\.\nويشمل هذا التأكيد أيضاً الزيارة 1 بتاريخ/);
  assert.equal(notes(d, ids.admin, `Covered by the sign-off of visit 2: J-${b.j} visit 1`).length, 1);
  const pv1 = await visitOf(admin, b.j, b.v);
  assert.deepEqual([pv1.signed, pv1.signoff.word], [true, 'Covered by Dr Hany Fawzy\'s signature on visit 2']);
});

test('close a "Needs another visit" job whose visits are all signed → Done', async () => {
  const x = await newJob();
  await report(t1, x.v, signed({ outcome: 'to_agent', agent_ticket: 'AG-56' })); assert.equal(job(x.j).status, 'follow_up');
  ok(await admin.req('POST', `/api/inst/jobs/${x.j}/close`, { note: 'Back from the agent' })); assert.equal(job(x.j).status, 'done');
});

test('Sign later: only someone who went, within 7 days', async () => {
  assert.deepEqual([(await signLater(t2, v10)).status, (await signLater(t2, v10)).json.error], [403, 'Only someone who went on this visit can collect the signature later.']);
  backdateVisitDay(v10, 8);
  const r = await signLater(t1, v10);
  assert.deepEqual([r.status, r.json.error], [409, 'Sign later closed 7 days after the visit.']);
  assert.equal(sign(v10).signature, null);
});

let instJob2, p2;
test('a signed install sets the handover date and starts handover-based warranties; close-unsigned leaves them "Start date missing"', async () => {
  const a = await newJob({ kind: 'install' }); const p1 = a.devices[0];
  const handoverW1 = ok(await t1.req('POST', `/api/inst/devices/${p1}/warranties`, { kind: 'manufacturer', basis: 'handover', months: 12, provider: 'Planmeca Egypt' })).json.id;
  ok(await report(t1, a.v, signed({ kind: 'handover', installed: [p1] })));
  assert.equal(dev(p1).handover_date, TODAY); assert.equal(war(handoverW1).start_date, TODAY);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_device_events WHERE device_id=? AND action='warranty_started'`).get(p1)));
  assert.equal(sign(a.v).statement_kind, 'handover');
  const b = await newJob({ kind: 'install' }); instJob2 = b.j; p2 = b.devices[0];
  const handoverW2 = ok(await t1.req('POST', `/api/inst/devices/${p2}/warranties`, { kind: 'manufacturer', basis: 'handover', months: 12, provider: 'Planmeca Egypt' })).json.id;
  ok(await report(t1, b.v, { installed: [p2], no_sign_reason: 'doctor_absent' }));
  assert.equal(job(instJob2).status, 'signoff_wait');
  ok(await admin.req('POST', `/api/inst/jobs/${instJob2}/close-unsigned`, { reason: 'not_on_site', note: 'Doctor abroad' }));
  assert.equal(dev(p2).handover_date, null); assert.equal(war(handoverW2).start_date, null);
  assert.match((await t1.req('GET', `/api/inst/devices/${p2}`)).json.warranties[0].word.word, /^Start date missing/);
});

test('the report cannot change after signing; a later remark is a note after signature', async () => {
  const before = [visitDevices(signedVisit).length, JSON.stringify(sign(signedVisit)), visit(signedVisit).outcome];
  assert.equal((await report(t1, signedVisit, { outcome: 'not_fixed', work_done: 'Changed my mind' })).status, 200); // second report → note_after_signoff event, rows unchanged
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE action='note_after_signoff' AND visit_id=?`).get(signedVisit)));
  assert.deepEqual([visitDevices(signedVisit).length, JSON.stringify(sign(signedVisit)), visit(signedVisit).outcome], before);
  // Sign later on a signed visit → 409; the row stays as it was signed
  assert.equal((await signLater(t1, signedVisit)).status, 409);
  assert.equal(JSON.stringify(sign(signedVisit)), before[1]);
});

test('close-unsigned: only from Waiting for sign-off; with inst_close_unsigned_by=ceo the coordinator is refused; the other oversight person is told', async () => {
  assert.equal((await admin.req('POST', `/api/inst/jobs/${signedJob}/close-unsigned`, { reason: 'refused', note: 'x' })).json.error, 'Only a job waiting for sign-off can be closed without it.');
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j10}/close-unsigned`, { reason: 'bored', note: 'x' })).json.error, 'Choose why the doctor did not sign.');
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j10}/close-unsigned`, { reason: 'unreachable', note: '  ' })).json.error, 'Write a note.');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j10}/close-unsigned`, { reason: 'unreachable', note: 'x' })).status, 403);
  ok(await admin.req('POST', `/api/inst/jobs/${j10}/close-unsigned`, { reason: 'unreachable', note: 'Tried 3 times' }));
  assert.equal(job(j10).status, 'closed_unsigned');
  assert.deepEqual([job(j10).unsigned_reason, job(j10).close_note, job(j10).closed_by], ['unreachable', 'Tried 3 times', ids.admin]);
  assert.equal(notes(d, ids.ceo, `Closed — not signed: J-${j10}`).length, 1);
  assert.equal(notes(d, ids.t1, `Closed — not signed: J-${j10}`).length, 1, 'the engineer who went');
  assert.equal(notes(d, ids.admin, `Closed — not signed: J-${j10}`).length, 0, 'not the one who closed it');
  assert.equal((await jobPage(admin, j10)).job.status_word, 'Closed — not signed (could not reach the doctor)');
  assert.equal((await visitOf(admin, j10, v10)).sign_word, 'Sign-off missing — doctor not here', 'the unsigned visit keeps its tag');
  // the CEO only (Setup): the coordinator is refused; the CEO's own close tells the coordinator
  const x = await newJob(); ok(await report(t1, x.v)); assert.equal(job(x.j).status, 'signoff_wait');
  ok(await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' }));
  const r = await admin.req('POST', `/api/inst/jobs/${x.j}/close-unsigned`, { reason: 'refused', note: 'x' });
  assert.deepEqual([r.status, r.json.error], [403, 'Only the CEO can close a job without sign-off (Setup).']);
  ok(await ceo.req('POST', `/api/inst/jobs/${x.j}/close-unsigned`, { reason: 'refused', note: 'Does not agree with the bill' }));
  assert.equal(notes(d, ids.admin, `Closed — not signed: J-${x.j}`).length, 1);
  ok(await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'oversight' }));
  // closed is final: no Sign later, no second close
  assert.equal((await admin.req('POST', `/api/inst/jobs/${x.j}/close-unsigned`, { reason: 'refused', note: 'x' })).status, 409);
});

test('sign-offs to check: name not on file, signed later, late report, a report within 15 minutes of the start', async () => {
  const x = await newJob();
  ok(await report(t1, x.v, signed({ signer_name: 'Dr Someone Else', client_started_at: minutesAgo(10), client_reported_at: minutesAgo(1) })));
  assert.deepEqual(JSON.parse(sign(x.v).checks).sort(), ['fast_report', 'name_mismatch']);
  assert.equal(sign(x.v).name_matches, 0);
  assert.match((await visitOf(admin, x.j, x.v)).signoff.checks_word, /Not the doctor on file/);
  // F11: Sign later on its own unsigned visit, within 7 days, by the engineer who went
  const y = await newJob();
  ok(await report(t1, y.v)); assert.equal(job(y.j).status, 'signoff_wait');
  ok(await signLater(t1, y.v));
  const s = sign(y.v);
  assert.ok(JSON.parse(s.checks).includes('signed_later'));
  assert.deepEqual([s.signed_later, s.no_sign_reason, s.collected_by, !!s.signature], [1, 'doctor_absent', ids.t1, true]);
  assert.equal(job(y.j).status, 'done');
  assert.equal(notes(d, ids.admin, `Signature collected later: J-${y.j} visit 1`).length, 1);
  // a report that arrives more than a day after the visit's day
  const z = await newJob();
  sql(d, (q) => q.prepare('UPDATE inst_visits SET planned_date=? WHERE id=?').run(dayPlus(-3), z.v));
  ok(await report(t1, z.v, signed({ client_visit_day: dayPlus(-3) })));
  assert.ok(JSON.parse(sign(z.v).checks).includes('late_report'));
});

test('second look: the same signer name at three clinics; a sign-off typed seconds after the hand-over screen opened', async () => {
  const cl2 = await mkClinic(admin, { doctor: 'Dr Repeat Name', city: 'Cairo' });
  const a = await newJob({ clinic: CL }), b = await newJob({ clinic: cl2 }), e = await newJob({ clinic: CL3 });
  ok(await report(t1, a.v, signed({ signer_name: 'Dr Repeat Name' })));
  ok(await report(t1, b.v, signed({ signer_name: 'Dr Repeat Name' })));
  assert.ok(!JSON.parse(sign(b.v).checks).includes('same_name'));
  ok(await report(t1, e.v, signed({ signer_name: 'dr  repeat name', client_shown_at: secondsAgo(4), client_signed_at: secondsAgo(1) })));
  const ch = JSON.parse(sign(e.v).checks);
  assert.ok(ch.includes('same_name') && ch.includes('fast_sign'), JSON.stringify(ch));
  // never a block: the job is Done
  assert.equal(job(e.j).status, 'done');
});

test('a photo removed from a signed visit tells the CEO; from an unsigned one, nobody', async () => {
  const x = await newJob();
  ok(await report(t1, x.v, signed({})));
  const p = sql(d, (q) => q.prepare(`SELECT id FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step='after'`).get(x.v)).id;
  ok(await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' }));
  const admName = (await admin.req('GET', '/api/me')).json.user.name;
  assert.equal(notes(d, ids.ceo, `${admName} removed a photo from a signed visit (J-${x.j})`).length, 1);
  const y = await newJob(); ok(await report(t1, y.v));
  const q2 = sql(d, (q) => q.prepare(`SELECT id FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step='after'`).get(y.v)).id;
  ok(await admin.req('DELETE', `/api/inst/photos/${q2}`, { reason: 'Blurred' }));
  assert.equal(notes(d, ids.ceo, `${admName} removed a photo from a signed visit (J-${y.j})`).length, 0);
});

// ---- fix round 1
test('I-1: a signed summary naming another job or visit → needs decision; a changed visit day or engineers → drift (accepted)', async () => {
  const a = await newJob(), other = await newJob();
  ok(await report(t1, a.v, signed({ display: { job: `J-${other.j}` } })));
  assert.deepEqual([visit(a.v).status, visit(a.v).decision_reason, !!sign(a.v).signature], ['needs_decision', 'summary_mismatch', false]);
  const b = await newJob();
  ok(await report(t1, b.v, signed({ display: { visit: 7 } })));
  assert.equal(visit(b.v).decision_reason, 'summary_mismatch');
  const c2 = await newJob();
  ok(await report(t1, c2.v, signed({ display: { day: dayPlus(-1), engineers: ['Somebody Else'] } })));
  assert.deepEqual([visit(c2.v).status, job(c2.j).status], ['done', 'done'], 'drift never blocks');
  const dr = sign(c2.v).drift;
  assert.match(dr, /visit day: \d{2}\/\d{2}\/\d{4} → \d{2}\/\d{2}\/\d{4}/);
  assert.match(dr, /engineers: Somebody Else → Tarek \(Installation\)/);
  assert.ok(JSON.parse(sign(c2.v).checks).includes('drift'));
});

test('M-9: a report already written (held) is never kept cancelled: 409; "Needs another visit" records it and the job needs another visit', async () => {
  const x = await newJob();
  ok(await report(t1, x.v, signed({ tamperSummary: true })));
  const r = await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'keep_cancelled' });
  assert.deepEqual([r.status, r.json.error], [409, 'This report is already written: accept it, or say the job needs another visit.']);
  assert.equal(visit(x.v).status, 'needs_decision');
  assert.ok((await visitOf(admin, x.j, x.v)).held);
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'needs_visit', note: 'Doctor to sign next time' }));
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['done', 'follow_up']);
  // "needs another visit" is only for a held report
  const y = await newJob();
  assert.equal((await admin.req('POST', `/api/inst/visits/${y.v}/decide`, { decision: 'needs_visit' })).status, 409);
});

test('M-9: an accepted late report keeps the time it arrived as the signing time', async () => {
  const x = await newJob();
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/cancel`, { reason: 'Clinic closed' }));
  ok(await report(t1, x.v, signed({})));
  assert.equal(visit(x.v).decision_reason, 'late');
  const kept = sql(d, (q) => q.prepare(`SELECT created_at FROM inst_job_events WHERE visit_id=? AND action='report_kept'`).get(x.v)).created_at;
  await new Promise((res) => setTimeout(res, 20));
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept' }));
  assert.equal(sign(x.v).signed_at, kept);
});

test('M-2: Sign later needs the summary the doctor read (400 without, 409 when it differs)', async () => {
  const x = await newJob(); ok(await report(t1, x.v));
  assert.deepEqual([(await signLater(t1, x.v, { summary: '' })).status, (await signLater(t1, x.v, { summary: undefined })).status], [400, 400]);
  assert.equal((await signLater(t1, x.v, { summary: '{"v":1}' })).status, 409);
  assert.equal(sign(x.v).signature, null);
});

test('M-1b: a device not installed reads its reason in words on the rebuilt summary (Sign later)', async () => {
  const x = await newJob({ kind: 'install', n: 2 });
  ok(await report(t1, x.v, { installed: [x.devices[0]] }));
  const s = JSON.parse((await visitOf(t1, x.j, x.v)).sign_later.summary);
  assert.equal(s.devices.find((dv) => dv.result === 'not_installed').note, 'Not delivered — Not delivered yet');
});

test('M-3: "Add a device found here" is offered only to someone who may add devices', async () => {
  const x = await newJob();
  assert.ok((await jobPage(t1, x.j)).report_form.categories.length > 0);
  const dep = (await admin.req('GET', '/api/me')).json.departments.find((y) => y.key === 'installation');
  ok(await admin.req('PATCH', `/api/departments/${dep.id}`, { modules: dep.modules.filter((m) => m !== 'inst_register') }));
  try {
    assert.deepEqual((await jobPage(t1, x.j)).report_form.categories, []);
    assert.ok((await jobPage(admin, x.j)).report_form.categories.length > 0, 'oversight still may');
  } finally { ok(await admin.req('PATCH', `/api/departments/${dep.id}`, { modules: dep.modules })); }
});

test('M-7: same_name counts the same doctor however the name was typed', async () => {
  const k1 = await mkClinic(admin, { doctor: 'Dr Twin Name', city: 'Cairo' }), k2 = await mkClinic(admin, { doctor: 'Dr Twin Name', city: 'Giza' }), k3 = await mkClinic(admin, { doctor: 'Dr Twin Name', city: 'Alex' });
  const a = await newJob({ clinic: k1 }), b = await newJob({ clinic: k2 }), e = await newJob({ clinic: k3 });
  ok(await report(t1, a.v, signed({ signer_name: 'Dr. Twin Name' })));
  ok(await report(t1, b.v, signed({ signer_name: 'Twin  Name' })));
  ok(await report(t1, e.v, signed({ signer_name: 'Doctor Twin Name' })));
  assert.ok(JSON.parse(sign(e.v).checks).includes('same_name'));
});

test('demo (F13, fix round 1 M-5): a past visit on Capital Dental signed by its doctor on file, and an Arabic doctor sign-off; neither flagged', async () => {
  const r = sql(d, (q) => q.prepare(`SELECT s.*, v.job_id FROM inst_signoffs s JOIN inst_visits v ON v.id=s.visit_id JOIN inst_jobs j ON j.id=v.job_id JOIN inst_clinics c ON c.id=j.clinic_id
    WHERE c.name='Capital Dental' AND s.signer_name='Dr. Yara Fathy'`).get());
  assert.ok(r, 'the demo signed visit');
  assert.deepEqual([r.signer_role, r.name_matches, r.checks], ['doctor', 1, '[]']);
  assert.equal((await jobPage(admin, r.job_id)).job.status_word, 'Done — signed by Dr. Yara Fathy (doctor)');
  const ar = sql(d, (q) => q.prepare(`SELECT s.*, c.doctor FROM inst_signoffs s JOIN inst_visits v ON v.id=s.visit_id JOIN inst_jobs j ON j.id=v.job_id JOIN inst_clinics c ON c.id=j.clinic_id
    WHERE s.signer_name='د. منى عادل' AND s.signature IS NOT NULL`).get());
  assert.ok(ar, 'an Arabic doctor sign-off');
  assert.deepEqual([ar.doctor, ar.name_matches, ar.checks], ['د. منى عادل', 1, '[]']);
});
