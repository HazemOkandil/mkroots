// Installation 1.6 Task 9: jobs. Intake (the doctor's call, spec 6.2, 14.6.2), Plan installation (6.12), the doctor's requests (asks, one rule),
// taking a job (6.3, 14.6.3, R-8: an engineer's own call starts "Being checked" by him), questions (internal or for the caller), cancel and
// decline, Reception's calls (3.3: the summary view only, C11), Seen by (9.3, C8), and the alerts of 9.2 (C7: urgent new jobs cleared when taken).
// Fixtures use the demo's clinics as they are (never a fixture clinic with a demo name, pre-flight F6).
// Run: node --test tests/api/inst-jobs.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInst, crew, sql, row, idsOf, notes, unique, mkDevice, mkCall, take } from '../helpers/inst.mjs';

let d, c, ids, t1, t2, admin, ceo, mona, rec, acc, slead;
let REC, INST, NILE, ARCHIVED, c1, c2, archivedClinic, archivedPlanned, d1, deviceOfC2, LOG_ROW, p1, p2, p3;
const job = (id) => row(d, 'inst_jobs', id);
const major = (uid, type, id) => sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0 AND entity_type=? AND entity_id=?').get(uid, type, id).n);
const lastAsk = (j) => sql(d, (x) => x.prepare(`SELECT * FROM inst_job_lines WHERE job_id=? AND kind='ask' ORDER BY id DESC LIMIT 1`).get(j));
const deptId = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
const idOf = (table, name) => sql(d, (x) => x.prepare(`SELECT id FROM ${table} WHERE name=?`).get(name).id);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
const CALL_ROW_KEYS = ['clinic', 'doctor', 'engineers', 'id', 'kind', 'no', 'sender_note', 'status_word', 'updated_at', 'urgency_word', 'visit_when'];
const CALL_SUMMARY_KEYS = [...CALL_ROW_KEYS, 'msgs', 'seen_by'];

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, ceo, mona, rec, acc, slead } = c);
  ids = await idsOf(c);
  REC = deptId('reception'); INST = deptId('installation');
  c1 = idOf('inst_clinics', 'Capital Dental'); c2 = idOf('inst_clinics', 'Old Clinic — Dr Adel'); archivedClinic = c2;
  d1 = sql(d, (x) => x.prepare(`SELECT id FROM inst_devices WHERE clinic_id=? AND category='chair_unit' ORDER BY id LIMIT 1`).get(c1).id);
  deviceOfC2 = sql(d, (x) => x.prepare('SELECT id FROM inst_devices WHERE clinic_id=? ORDER BY id LIMIT 1').get(c2).id);
  NILE = idOf('projects', 'Nile Dental Center — Fit-out'); ARCHIVED = idOf('projects', 'Old fit-out — Dr Adel');
  [p1, p2, p3] = sql(d, (x) => x.prepare(`SELECT id FROM inst_devices WHERE project_id=? AND status='planned' ORDER BY id LIMIT 3`).all(NILE).map((r) => r.id));
  // the archived fit-out: linked to the old clinic (by hand; a link needs a live project), with one planned device of its own
  sql(d, (x) => x.prepare(`INSERT INTO inst_project_links (project_id, clinic_id, visits, armed_at, linked_at, updated_at) VALUES (?,?,'on',?,?,?)`).run(ARCHIVED, c2, daysAgo(0), daysAgo(0), daysAgo(0)));
  archivedPlanned = await mkDevice(t1, { clinic_id: c2, project_id: ARCHIVED, status: 'planned', serial: unique('ARCH').replace(' ', '-') });
  // Reception looked the clinic up while the doctor was on the phone (its calls may only name a clinic it looked up: 3.3)
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=Capital')).status, 200);
  const lg = await rec.req('POST', '/api/logs', { kind: 'call_in', contact: 'Dr Mona Adel', phone: '+20 100 000 0000', subject: 'Chair 2 not spraying water' });
  assert.equal(lg.status, 200, lg.text); LOG_ROW = Number(lg.json.id);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('a call from Reception becomes J-n: every engineer urgent, the coordinator normal, the sender sees Seen by fill in', async () => {
  const j = await mkCall(rec, { clinic_id: c1, device_ids: [d1], asks: ['Chair 2 not spraying water'], urgency: 5 });
  assert.deepEqual([job(j).status, job(j).origin, job(j).from_department_id, job(j).created_by], ['new', 'call', REC, ids.rec]);
  for (const who of ['t1', 't2', 'mona']) assert.equal(major(ids[who], 'inst_job', j), 1, who);
  const told = notes(d, ids.t1, `New job J-${j}: Capital Dental · Clinic stopped`);
  assert.equal(told.length, 1); assert.equal(told[0].link, `#/dept/${INST}/inst_jobs?item=${j}`);
  const coord = notes(d, ids.admin, `Service call from Admin & Reception: J-${j} Capital Dental`);
  assert.equal(coord.length, 1); assert.equal(coord[0].major, null, 'normal for the coordinator');
  assert.equal(notes(d, ids.rec, `New job J-${j}: Capital Dental · Clinic stopped`).length, 0, 'the sender is not told about its own call');
  assert.equal(notes(d, ids.acc, `New job J-${j}: Capital Dental · Clinic stopped`).length, 0);
  assert.deepEqual(sql(d, (x) => x.prepare(`SELECT text, added_how FROM inst_job_lines WHERE job_id=? AND kind='ask'`).all(j)).map((r) => [r.text, r.added_how]), [['Chair 2 not spraying water', 'intake']]);
  await t1.req('GET', `/api/inst/jobs/${j}`);
  const mine = await rec.req('GET', `/api/inst/jobs/${j}`);
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.json.call.seen_by.map((s) => s.name), ['Tarek (Installation)']);
  // F16: the single call is callRow plus its "for the caller" thread and (for the sender) Seen by
  assert.deepEqual(Object.keys(mine.json.call).sort(), [...CALL_SUMMARY_KEYS].sort());
});

test('instPeople reaches every engineer with no lead (Mona demoted for this test)', async () => {
  sql(d, (x) => x.prepare(`UPDATE users SET role='member' WHERE email='installation@dentflow.local'`).run());
  try {
    const j = await mkCall(admin, { clinic_id: c1 });
    for (const who of ['t1', 't2', 'mona']) assert.equal(major(ids[who], 'inst_job', j), 1, who);
    assert.equal(notes(d, ids.admin, `Service call from Admin & Reception: J-${j} Capital Dental`).length, 0, 'only a call Reception sent tells the coordinator');
  } finally { sql(d, (x) => x.prepare(`UPDATE users SET role='lead' WHERE email='installation@dentflow.local'`).run()); }
});

test('intake rules: doctor\'s words required for repair, service and install; urgency 1, 3 or 5; devices of this clinic; site visits refused; snags arrive with Site', async () => {
  const send = (b, who = admin) => who.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c1, urgency: 3, asks: ['x'], ...b });
  const e = async (b) => (await send(b)).json.error;
  assert.equal(await e({ asks: [] }), 'Write what the doctor said.');
  assert.equal(await e({ kind: 'service', asks: ['  '] }), 'Write what the doctor said.');
  assert.equal(await e({ urgency: 4 }), 'Choose how urgent it is.');
  assert.equal(await e({ device_ids: [deviceOfC2] }), 'Choose devices of this clinic.');
  assert.equal(await e({ kind: 'site_visit' }), 'Site visits are planned from the project.');
  assert.equal(await e({ snag_id: 1 }), 'Snags arrive with the Site update.');
  assert.equal(await e({ asks: Array.from({ length: 11 }, (_, i) => `Thing ${i}`) }), 'Add at most 10 requests.');
  assert.equal(await e({ asks: ['x'.repeat(501)] }), 'Each request can be at most 500 characters.');
  // a warranty check or "other" needs no doctor's words
  assert.equal((await send({ kind: 'warranty_check', asks: [] })).status, 200);
  // nobody outside Installation, the coordinator, the CEO and Reception sends a job
  for (const who of [acc, slead]) assert.equal((await send({}, who)).status, 403);
  // Reception names only a clinic it looked up (or of a call it sent)
  const other = await rec.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c2, urgency: 3, asks: ['x'] });
  assert.deepEqual([other.status, other.json.error], [403, 'Look the clinic up first.']);
});

test('an engineer\'s own call starts "Being checked" by him; the coordinator gets an urgent alert (R-8)', async () => {
  const j = await mkCall(t1, { clinic_id: c1 });
  assert.equal(job(j).status, 'checking'); assert.equal(job(j).taken_by, ids.t1); assert.equal(job(j).origin, 'engineer');
  const n = notes(d, ids.admin, `Tarek (Installation) opened J-${j} himself: Capital Dental`);
  assert.equal(n.length, 1); assert.equal(n[0].major, 1); assert.equal(n[0].entity_type, 'inst_job');
  assert.equal(major(ids.t2, 'inst_job', j), 0, 'the other engineers are not alerted: he is checking it');
  assert.equal(major(ids.t1, 'inst_job', j), 0);
});

test('take: first wins; the second reads who; the others\' banners clear; the sender is told', async () => {
  const j = await mkCall(rec, { clinic_id: c1 });
  const [a, b] = await Promise.all([t1.req('POST', `/api/inst/jobs/${j}/take`), t2.req('POST', `/api/inst/jobs/${j}/take`)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const winner = a.status === 200 ? 'Tarek (Installation)' : 'Hossam (Installation)';
  assert.equal((a.status === 409 ? a : b).json.error, `Already being checked by ${winner}.`);
  assert.equal(major(ids.mona, 'inst_job', j), 0);
  assert.equal(major(ids.t1, 'inst_job', j) + major(ids.t2, 'inst_job', j), 0);
  const told = notes(d, ids.rec, `${winner} is checking J-${j}`);
  assert.equal(told.length, 1); assert.equal(told[0].link, `#/dept/${REC}/inst_intake?item=${j}`);
  assert.equal(job(j).status, 'checking');
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE job_id=? AND action='taken'`).get(j)));
  // the winner taking it again is the same answer (idempotent), and nothing new is told
  const again = a.status === 200 ? t1 : t2;
  assert.equal((await again.req('POST', `/api/inst/jobs/${j}/take`)).status, 200);
  assert.equal(notes(d, ids.rec, `${winner} is checking J-${j}`).length, 1);
  // a double tap with one item key writes once
  const k = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
  const j2 = await mkCall(rec, { clinic_id: c1 });
  const [x, y] = await Promise.all([t2.req('POST', `/api/inst/jobs/${j2}/take`, undefined, { headers: { 'idempotency-key': k } }), t2.req('POST', `/api/inst/jobs/${j2}/take`, undefined, { headers: { 'idempotency-key': k } })]);
  assert.deepEqual([x.status, y.status], [200, 200]);
  assert.equal(sql(d, (q) => q.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE job_id=? AND action='taken'`).get(j2).n), 1);
  assert.equal(notes(d, ids.rec, `Hossam (Installation) is checking J-${j2}`).length, 1);
  // every move is checked on the server: a cancelled job is never taken
  const j3 = await mkCall(admin, { clinic_id: c1 });
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j3}/cancel`, { reason: 'Doctor fixed it' })).status, 200);
  const late = await t1.req('POST', `/api/inst/jobs/${j3}/take`);
  assert.deepEqual([late.status, late.json.error], [409, 'This job cannot move from Cancelled to Being checked.']);
});

test('take over: refused while the checker is active; allowed once the checker is switched off, and recorded', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/take-over`, { note: 'x' })).json.error, 'Tarek (Installation) is still checking this job.');
  sql(d, (x) => x.prepare('UPDATE users SET active=0 WHERE id=?').run(ids.t1));
  try {
    assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/take-over`, {})).json.error, 'Say why you take it over.');
    assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/take-over`, { note: 'Tarek is away' })).status, 200);
    assert.equal(job(j).taken_by, ids.t2); assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE job_id=? AND action='taken_over' AND note='Tarek is away'`).get(j)));
    assert.equal(job(j).status, 'checking', 'the job stays where it was');
  } finally { sql(d, (x) => x.prepare('UPDATE users SET active=1 WHERE id=?').run(ids.t1)); }
  // a new job is taken, never taken over
  const fresh = await mkCall(rec, { clinic_id: c1 });
  assert.equal((await t2.req('POST', `/api/inst/jobs/${fresh}/take-over`, { note: 'x' })).status, 409);
});

test('put back: New again, the other engineers alerted again', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/put-back`, { note: 'Not mine' })).status, 403, 'only the checker or oversight');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/put-back`, {})).json.error, 'Say why you put it back.');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/put-back`, { note: 'Needs the X-ray man' })).status, 200);
  assert.equal(job(j).status, 'new'); assert.equal(job(j).taken_by, null);
  assert.equal(major(ids.mona, 'inst_job', j), 1); assert.equal(major(ids.t2, 'inst_job', j), 1); assert.equal(major(ids.t1, 'inst_job', j), 0);
  assert.equal(notes(d, ids.t2, `J-${j} is back to check: Capital Dental`).length, 1);
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/put-back`, { note: 'again' })).status, 403, 'no longer his job');
  const nope = await admin.req('POST', `/api/inst/jobs/${j}/put-back`, { note: 'again' });
  assert.deepEqual([nope.status, nope.json.error], [409, 'Only a job being checked can be put back.'], 'a New job is not put back');
});

test('asks — one rule: the checker\'s ask is "added during the check" and tells nobody; Reception before approval tells the checker; final jobs refuse', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  const before = sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM notifications').get().n);
  await t1.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'Also the light' });
  assert.equal(lastAsk(j).added_how, 'check'); assert.equal(lastAsk(j).text, 'Also the light');
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM notifications').get().n), before, 'nobody is told');
  await rec.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'And the suction' });
  assert.equal(lastAsk(j).added_how, 'later'); assert.equal(notes(d, ids.t1, `Request added: J-${j}`).length, 1);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'not the checker' })).status, 403);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/asks`, { text: '' })).status, 400);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'y'.repeat(501) })).status, 400);
  // after approval: "added after approval", the engineers and the approver are told
  const plan = sql(d, (x) => Number(x.prepare(`INSERT INTO inst_plans (job_id, version, author_id, outcome, status, decided_by, decided_at, created_at) VALUES (?,1,?,'fully_working','approved',?,?,?)`).run(j, ids.t1, ids.ceo, daysAgo(0), daysAgo(0)).lastInsertRowid));
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET status='approved', approved_plan_id=?, current_plan_id=? WHERE id=?`).run(plan, plan, j));
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'And the stool' })).status, 200);
  assert.equal(lastAsk(j).added_how, 'after_approval');
  for (const who of ['t1', 't2', 'mona', 'ceo']) assert.equal(notes(d, ids[who], `Request added after approval: J-${j}`).length, 1, who);
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'checker after approval' })).status, 403, 'after approval the engineers add requests on site');
  // a finished job takes no new request
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET status='done' WHERE id=?`).run(j));
  const fin = await rec.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'too late' });
  assert.deepEqual([fin.status, fin.json.error], [409, 'This job is finished. Use "Same problem again" for a new one.']);
});

test('questions: internal by default; Reception reads and writes only "for the caller"', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  await admin.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Internal?' });
  await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Which room?', audience: 'sender' });
  const msgs = (await rec.req('GET', `/api/inst/jobs/${j}`)).json.msgs;
  assert.deepEqual(msgs.map((m) => m.body), ['Which room?']);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'x', audience: 'internal' })).status, 403);
  assert.equal(sql(d, (x) => x.prepare(`SELECT audience FROM inst_job_msgs WHERE job_id=? AND body='Internal?'`).get(j)).audience, 'internal');
  // who is told: the coordinator (never about their own question), and Reception for a question for the caller
  assert.equal(notes(d, ids.admin, `Question on J-${j}`).length, 1);
  const recQ = notes(d, ids.rec, `Question on J-${j}`);
  assert.equal(recQ.length, 1); assert.equal(recQ[0].link, `#/dept/${REC}/inst_intake?item=${j}`);
  // Reception answers for the caller: the engineer who asked is told
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'Room 3' })).status, 200);
  assert.equal(notes(d, ids.t1, `Answer on J-${j}`).length, 1);
  assert.deepEqual((await rec.req('GET', `/api/inst/jobs/${j}`)).json.msgs.map((m) => m.body), ['Which room?', 'Room 3']);
  // the full thread for Installation, in order
  const full = (await t2.req('GET', `/api/inst/jobs/${j}`)).json;
  assert.deepEqual(full.msgs.map((m) => [m.body, m.audience]), [['Internal?', 'internal'], ['Which room?', 'sender'], ['Room 3', 'sender']]);
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: '' })).status, 400);
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'shout', body: 'x' })).status, 400);
  assert.equal((await acc.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'x' })).status, 403);
});

test('Reception sees only its own calls, as the summary view', async () => {
  const mine = await mkCall(rec, { clinic_id: c1 });
  const adminMadeJob = await mkCall(admin, { clinic_id: c1 });
  const r = await rec.req('GET', '/api/inst/calls');
  assert.equal(r.status, 200);
  const calls = r.json.calls;
  assert.ok(calls.some((x) => x.id === mine)); assert.ok(!calls.some((x) => x.id === adminMadeJob));
  assert.ok(calls.every((x) => x.from_department_id === undefined));
  assert.deepEqual(Object.keys(calls[0]).sort(), CALL_ROW_KEYS);
  const one = calls.find((x) => x.id === mine);
  assert.deepEqual([one.no, one.clinic, one.doctor, one.kind, one.urgency_word, one.status_word], [`J-${mine}`, 'Capital Dental', 'Dr. Yara Fathy', 'Repair', 'Partly working', 'New — to check']);
  await take(t1, mine);
  const taken = (await rec.req('GET', '/api/inst/calls')).json.calls.find((x) => x.id === mine);
  assert.deepEqual([taken.status_word, taken.engineers], ['Being checked by Tarek', ['Tarek']], 'first names only');
  assert.equal((await rec.req('GET', `/api/inst/jobs/${adminMadeJob}`)).status, 403);
  for (const who of [t1, acc]) assert.equal((await who.req('GET', '/api/inst/calls')).status, 403);
  // the summary view never carries plans, internal messages, decline reasons, serials or papers
  const one2 = (await rec.req('GET', `/api/inst/jobs/${mine}`)).json;
  assert.equal(one2.view, 'call'); assert.equal(one2.job, undefined);
});

test('cancel: Reception only while New; decline from New with "What to tell the doctor"; the caller sees only that line', async () => {
  const taken = await mkCall(rec, { clinic_id: c1 }); await take(t1, taken);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${taken}/cancel`, { reason: 'x' })).status, 409);
  // Reception cancels its own call while New: the engineers' banners clear
  const own = await mkCall(rec, { clinic_id: c1 });
  assert.equal((await rec.req('POST', `/api/inst/jobs/${own}/cancel`, {})).status, 400, 'a reason is needed');
  assert.equal((await rec.req('POST', `/api/inst/jobs/${own}/cancel`, { reason: 'The doctor called back: fixed' })).status, 200);
  assert.deepEqual([job(own).status, job(own).cancel_reason, job(own).cancelled_by], ['cancelled', 'The doctor called back: fixed', ids.rec]);
  assert.equal(major(ids.t2, 'inst_job', own), 0);
  // decline: oversight only, from New only
  const j = await mkCall(rec, { clinic_id: c1 });
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/decline`, { reason: 'x' })).status, 403);
  assert.equal((await admin.req('POST', `/api/inst/jobs/${taken}/decline`, { reason: 'x' })).status, 409);
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j}/decline`, { reason: 'Not ours (internal)', sender_note: 'Please call the agent.' })).status, 200);
  assert.equal(job(j).status, 'declined'); assert.equal(major(ids.t1, 'inst_job', j), 0);
  const c = (await rec.req('GET', `/api/inst/jobs/${j}`)).json.call;
  assert.equal(c.sender_note, 'Please call the agent.'); assert.ok(!JSON.stringify(c).includes('Not ours'));
  assert.equal(c.status_word, 'Declined');
  const told = notes(d, ids.rec, `Call declined: J-${j}`);
  assert.equal(told.length, 1); assert.equal(told[0].body, 'Please call the agent.');
  // a finished call stays readable for Reception (listed under "finished"), and nothing is deleted
  assert.ok((await rec.req('GET', '/api/inst/calls')).json.finished.some((x) => x.id === j));
  assert.ok(job(j));
});

test('Plan installation: no doctor\'s words needed; a device already on an open install job → 409 naming it; two at once → one job', async () => {
  const r = await t1.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p1, p2] });
  assert.equal(r.status, 200, r.text);
  assert.equal(job(r.json.id).title, 'Install — Nile Dental Center (2 devices)'); assert.equal(job(r.json.id).status, 'checking');
  assert.deepEqual([job(r.json.id).kind, job(r.json.id).origin, job(r.json.id).urgency, job(r.json.id).project_id, job(r.json.id).taken_by], ['install', 'project', 1, NILE, ids.t1]);
  const n = notes(d, ids.admin, `Installation job J-${r.json.id}: Install — Nile Dental Center (2 devices)`);
  assert.equal(n.length, 1); assert.equal(n[0].major, null, 'made by an engineer: a normal note to the coordinator');
  const again = await t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p2] });
  assert.deepEqual([again.status, again.json.error], [409, `D-${p2} is already on J-${r.json.id}.`]);
  const [x, y] = await Promise.all([t1.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p3] }), t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p3] })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
  assert.equal(sql(d, (q) => q.prepare(`SELECT COUNT(*) n FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id WHERE jd.device_id=? AND j.kind='install'`).get(p3).n), 1);
  // a device of another project, or one already in use, is refused by name
  const inUse = await t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [d1] });
  assert.deepEqual([inUse.status, inUse.json.error], [409, `D-${d1} is not a planned or delivered device of this project.`]);
  assert.equal((await t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [] })).status, 400);
  // made by oversight: New, and the engineers get a normal note
  const p4 = sql(d, (q) => q.prepare(`SELECT id FROM inst_devices WHERE project_id=? AND status IN ('planned','delivered') AND id NOT IN (SELECT device_id FROM inst_job_devices) ORDER BY id LIMIT 1`).get(NILE).id);
  const o = await admin.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p4], asks: ['Put the autoclave by the sink'] });
  assert.equal(o.status, 200, o.text);
  assert.equal(job(o.json.id).status, 'new');
  const told = notes(d, ids.t2, `Installation job J-${o.json.id}: Install — Nile Dental Center (1 device)`);
  assert.equal(told.length, 1); assert.equal(told[0].major, null);
  assert.equal(lastAsk(o.json.id).text, 'Put the autoclave by the sink');
  for (const who of [acc, rec]) assert.equal((await who.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p4] })).status, 403);
});

test('Plan installation on an archived project → 409; a repair for that project\'s clinic is still accepted (after-sales)', async () => {
  const r = await t1.req('POST', `/api/inst/projects/${ARCHIVED}/plan-installation`, { device_ids: [archivedPlanned] });
  assert.deepEqual([r.status, r.json.error], [409, 'This project is archived. Ask the coordinator to restore it first.']);
  assert.equal((await admin.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: archivedClinic, urgency: 3, asks: ['Noise'] })).status, 200);
});

test('a call made from a Calls & visits row keeps the link (log_id) and pre-fills the caller', async () => {
  const j = await mkCall(rec, { clinic_id: c1, log_id: LOG_ROW, caller_name: 'Dr Mona Adel', caller_phone: '+20 100 000 0000' });
  assert.equal(job(j).log_id, LOG_ROW); assert.equal(job(j).caller_phone, '+20 100 000 0000'); assert.equal(job(j).caller_name, 'Dr Mona Adel');
  // another department's calls & visits row is never linked
  const r = await t1.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c1, urgency: 3, asks: ['x'], log_id: LOG_ROW });
  assert.deepEqual([r.status, r.json.error], [400, 'Choose a calls & visits entry of your department.']);
});

test('same problem again: a new job linked to the old one; a fault on the same device within 90 days shows "Repeat fault"', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1, serial: unique('RPT').replace(' ', '-') });
  const old = await mkCall(admin, { clinic_id: c1, device_ids: [dv] });
  const openAgain = await t1.req('POST', `/api/inst/jobs/${old}/again`);
  assert.equal(openAgain.status, 409, 'an open job takes the request instead');
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET status='done', done_at=?, created_at=? WHERE id=?`).run(daysAgo(34), daysAgo(34), old));
  const r = await t1.req('POST', `/api/inst/jobs/${old}/again`);
  assert.equal(r.status, 200, r.text);
  const j2 = r.json.id;
  assert.deepEqual([job(j2).follow_up_of, job(j2).origin, job(j2).clinic_id, job(j2).status, job(j2).taken_by], [old, 'follow_up', c1, 'checking', ids.t1]);
  assert.deepEqual(sql(d, (x) => x.prepare('SELECT device_id FROM inst_job_devices WHERE job_id=?').all(j2)).map((x) => x.device_id), [dv]);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_lines WHERE job_id=? AND kind='ask'`).get(j2).n), 0, 'an empty request list to fill');
  const g = (await t1.req('GET', `/api/inst/jobs/${j2}`)).json;
  assert.ok(g.devices[0].warnings.includes(`Repaired 34 days ago — J-${old}`), JSON.stringify(g.devices[0].warnings));
  assert.ok(g.tags.includes('Repeat fault'));
  // past 90 days it is no longer a repeat fault
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET done_at=?, created_at=? WHERE id=?`).run(daysAgo(120), daysAgo(120), old));
  const g2 = (await t1.req('GET', `/api/inst/jobs/${j2}`)).json;
  assert.ok(!g2.tags.includes('Repeat fault'));
});

test('opening the job marks only this viewer\'s alerts for the job as opened', async () => {
  const j = await mkCall(rec, { clinic_id: c1 });
  assert.equal(major(ids.t2, 'inst_job', j), 1);
  const g = await t2.req('GET', `/api/inst/jobs/${j}`);
  assert.equal(g.status, 200); assert.equal(g.json.view, 'full');
  assert.equal(major(ids.t2, 'inst_job', j), 0); assert.equal(major(ids.mona, 'inst_job', j), 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM item_views WHERE entity_type='inst_job' AND entity_id=? AND user_id=?`).get(j, ids.t2)));
  // the full view: the doctor's requests first, the clinic, the devices, the status word and the tracker
  assert.deepEqual(g.json.asks.map((a) => a.text), ['The chair does not work']);
  assert.deepEqual([g.json.job.no, g.json.job.status_word, g.json.job.urgency_word, g.json.clinic.name], [`J-${j}`, 'New — to check', 'Partly working', 'Capital Dental']);
  for (const who of [acc, slead]) assert.equal((await who.req('GET', `/api/inst/jobs/${j}`)).status, 403);
  assert.equal((await t2.req('GET', '/api/inst/jobs/999999')).status, 404);
});

test('a device on an open job cannot be voided', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1, serial: unique('VOID').replace(' ', '-') });
  const j = await mkCall(admin, { clinic_id: c1, device_ids: [dv] });
  const r = await admin.req('POST', `/api/inst/devices/${dv}/void`, { reason: 'x' });
  assert.deepEqual([r.status, r.json.error], [409, `This device is on an open job (J-${j}).`]);
});

test('fix round 1 C1: an internal answer never reaches the caller; an answer for the caller does; M1: oversight\'s question reaches the checker', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'When will you come?' })).status, 200);
  assert.equal(notes(d, ids.t1, `Question on J-${j}`).length, 1, 'the checker hears Reception\'s question');
  // the engineer answers with the default audience (internal): Reception gets no notification, no email, no row in its thread
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'INTERNAL: price is 5000' })).status, 200);
  assert.equal(notes(d, ids.rec, `Answer on J-${j}`).length, 0);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND body LIKE '%INTERNAL%'`).get(ids.rec).n), 0, 'no notification, so no email');
  assert.ok(!(await rec.req('GET', `/api/inst/jobs/${j}`)).json.msgs.some((m) => /INTERNAL/.test(m.body)));
  // the answer for the caller does reach Reception
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'Tomorrow at 10', audience: 'sender' })).status, 200);
  const ans = notes(d, ids.rec, `Answer on J-${j}`);
  assert.equal(ans.length, 1); assert.equal(ans[0].body, 'Tomorrow at 10');
  // M1: the coordinator's question to the engineers reaches the engineer checking the job, and stays inside
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Do you need the agent?' })).status, 200);
  assert.equal(notes(d, ids.t1, `Question on J-${j}`).length, 2);
  assert.equal(notes(d, ids.rec, `Question on J-${j}`).length, 0, 'an internal question stays inside');
});

test('fix round 1 I1: a device is never on two open installation jobs, whichever way it is added (an Install call too); two at once → one', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1, serial: unique('INS').replace(' ', '-') });
  const send = () => admin.req('POST', '/api/inst/jobs', { kind: 'install', clinic_id: c1, urgency: 1, asks: ['Install it'], device_ids: [dv] });
  const [a, b] = await Promise.all([send(), send()]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const won = (a.status === 200 ? a : b).json.id;
  assert.equal((a.status === 409 ? a : b).json.error, `D-${dv} is already on J-${won}.`);
  const third = await send();
  assert.deepEqual([third.status, third.json.error], [409, `D-${dv} is already on J-${won}.`]);
  // a repair of the same device is fine (only installation jobs are exclusive)
  assert.equal((await admin.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c1, urgency: 3, asks: ['x'], device_ids: [dv] })).status, 200);
});

test('fix round 1 M2: "Repeat fault" is measured to the job\'s own creation, not to today', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1, serial: unique('RPT2').replace(' ', '-') });
  const old = await mkCall(admin, { clinic_id: c1, device_ids: [dv] });
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET status='done', done_at=?, created_at=? WHERE id=?`).run(daysAgo(100), daysAgo(101), old));
  const j2 = (await t1.req('POST', `/api/inst/jobs/${old}/again`)).json.id;
  sql(d, (x) => x.prepare('UPDATE inst_jobs SET created_at=? WHERE id=?').run(daysAgo(80), j2)); // opened 20 days after the repair, read 80 days later
  const g = (await t1.req('GET', `/api/inst/jobs/${j2}`)).json;
  assert.ok(g.tags.includes('Repeat fault'));
  assert.ok(g.devices[0].warnings.includes(`Repaired 100 days ago — J-${old}`), JSON.stringify(g.devices[0].warnings));
  sql(d, (x) => x.prepare('UPDATE inst_jobs SET done_at=? WHERE id=?').run(daysAgo(180), old)); // 100 days before the job: not a repeat
  assert.ok(!(await t1.req('GET', `/api/inst/jobs/${j2}`)).json.tags.includes('Repeat fault'));
});

test('fix round 1 M4: Reception cancelling its own call tells the coordinator, and the "Service call from" note is marked read', async () => {
  const j = await mkCall(rec, { clinic_id: c1 });
  const title = `Service call from Admin & Reception: J-${j} Capital Dental`;
  assert.equal(notes(d, ids.admin, title)[0].read, 0);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/cancel`, { reason: 'The doctor fixed it' })).status, 200);
  assert.equal(notes(d, ids.admin, title)[0].read, 1);
  const n = notes(d, ids.admin, `Call cancelled by Admin & Reception: J-${j} Capital Dental`);
  assert.equal(n.length, 1); assert.equal(n[0].major, null); assert.equal(n[0].body, 'The doctor fixed it');
});

test('fix round 2 N1: "Same problem again" of an installation job never puts its device on a second open installation job', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1, serial: unique('AGN').replace(' ', '-') });
  const install = () => admin.req('POST', '/api/inst/jobs', { kind: 'install', clinic_id: c1, urgency: 1, asks: ['Install it'], device_ids: [dv] });
  const first = (await install()).json.id;
  assert.equal((await admin.req('POST', `/api/inst/jobs/${first}/cancel`, { reason: 'Wrong date' })).status, 200);
  const open = await install();
  assert.equal(open.status, 200, 'a cancelled installation job frees the device');
  const r = await t1.req('POST', `/api/inst/jobs/${first}/again`);
  assert.deepEqual([r.status, r.json.error], [409, `D-${dv} is already on J-${open.json.id}.`]);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_jobs WHERE follow_up_of=?`).get(first).n), 0, 'nothing was written');
});

test('fix round 2 N2: an internal answer is not sent to the person who asked once they have left Installation (now in Reception)', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Is the chair under contract?' })).status, 200);
  sql(d, (x) => x.prepare('UPDATE users SET department_id=? WHERE id=?').run(REC, ids.t2));
  try {
    assert.equal((await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'INTERNAL2: yes, contract C-9' })).status, 200);
    assert.equal(notes(d, ids.t2, `Answer on J-${j}`).length, 0);
    assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM notifications WHERE body LIKE '%INTERNAL2%'`).get().n), 0, 'nobody outside the job is told');
  } finally { sql(d, (x) => x.prepare('UPDATE users SET department_id=? WHERE id=?').run(INST, ids.t2)); }
});

// Last in the file: it uses up Reception's lookups for this minute (pre-flight F7).
test('Reception\'s "Possible same clinic" answer counts as a lookup: its clinics may be used for the call, and it counts toward 60 a minute (Task 6 M9)', async () => {
  const r = await rec.req('POST', '/api/inst/clinics', { name: 'Old Clinic — Dr Adel', doctor: 'Dr. Adel', phone: '', area: '' });
  assert.equal(r.status, 409); assert.ok(r.json.possible.some((x) => x.id === c2));
  assert.equal((await rec.req('GET', `/api/inst/lookup?clinic=${c2}`)).status, 200, 'the clinic it was told about may be used now');
  assert.equal((await rec.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c2, urgency: 3, asks: ['Noise'] })).status, 200);
  let limited = 0;
  for (let i = 0; i < 61 && !limited; i++) if ((await rec.req('POST', '/api/inst/clinics', { name: 'Old Clinic — Dr Adel' })).status === 429) limited = i + 1;
  assert.ok(limited > 0, 'the 61st lookup in a minute is refused');
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=Capital')).status, 429, 'adding clinics and looking them up share the limit');
});

test('the Jobs home: "Clinic stopped" first in New — to check, my jobs, devices to install', async () => {
  const slow = await mkCall(admin, { clinic_id: c1, urgency: 1 });
  const stopped = await mkCall(admin, { clinic_id: c1, urgency: 5, asks: ['Clinic is down', 'Second thing', 'Third thing'] });
  const h = (await t2.req('GET', '/api/inst/home')).json.sections;
  const fresh = h.new_jobs.map((x) => x.id);
  assert.ok(fresh.indexOf(stopped) < fresh.indexOf(slow));
  assert.equal(h.new_jobs.find((x) => x.urgency === 5).urgency_word, 'Clinic stopped');
  assert.deepEqual(h.new_jobs.find((x) => x.id === stopped).asks, ['Clinic is down', 'Second thing'], 'the first two requests');
  await take(t2, stopped);
  const h2 = (await t2.req('GET', '/api/inst/home')).json.sections;
  assert.ok(h2.my_jobs.some((x) => x.id === stopped)); assert.ok(!h2.new_jobs.some((x) => x.id === stopped));
  assert.ok(Array.isArray(h2.devices_to_install));
  assert.equal(typeof h2.due_soon.warranties, 'number');
  assert.equal((await rec.req('GET', '/api/inst/home')).status, 403);
});
