// Installation 1.6 Task 11: booking a visit (the coordinator) and the visit report from the engineer's phone (spec 4.4 inst_visits and the
// visit tables, 4.8 Visits rows except the sign-off ones, 5.5, 5.6, 6.1 visit moves, 6.6, 6.7, 6.9, 6.13, 9.2, 10.3, 14.6.6, 14.6.7, 14.6.13;
// R-10: no snag effects). Owner's answers (2.3): the coordinator books every visit; a finished visit records the work done and the parts, before
// and after photos, a result for every request of the doctor and the next service date. The doctor's sign-off is Task 12: every report here
// carries no_sign_reason 'doctor_absent'. Site-visit jobs arrive with Task 13, so this file makes its check and install site visits with a
// fixture (siteVisitJob) and takes them through plan, approval and booking by the API. F10: rows are made older relative to the same "now".
// Run: node --test tests/api/inst-visits.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInst, crew, sql, row, idsOf, notes, mkDevice, mkCall, take, planFor, sendPlan, decide, dayPlus, uuid, book, report, photo, jpeg, mkClinic } from '../helpers/inst.mjs';
import { newUser } from '../helpers/client.mjs';

let d, c, ids, t1, t2, admin, ceo, rec, C1, NILE, P_NILE;
const TODAY = dayPlus(0), TOMORROW = dayPlus(1), YESTERDAY = dayPlus(-1), TEN_DAYS_AGO = dayPlus(-10), FAR = dayPlus(400);
const NEXT_WEEK = dayPlus(7), NEXT_WEEK_2 = dayPlus(8), NEXT_WEEK_3 = dayPlus(9);
const TWO_DAYS_AGO_ISO = new Date(Date.now() - 2 * 864e5).toISOString();
const job = (id) => row(d, 'inst_jobs', id);
const visit = (id) => row(d, 'inst_visits', id);
const dev = (id) => row(d, 'inst_devices', id);
const line = (id) => row(d, 'inst_job_lines', id);
const war = (id) => row(d, 'inst_warranties', id);
const ph = (id) => row(d, 'inst_photos', id);
const alert = (id) => row(d, 'inst_alerts', id);
const major = (uid, type, id) => sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0 AND entity_type=? AND entity_id=?').get(uid, type, id).n);
const devs = (list) => list.map((id) => { const r = dev(id); return [r.status, r.last_service_date, r.next_service_date, r.install_date, r.verified_by, r.verified_at, r.updated_at]; });
const lastEvent = (id) => sql(d, (x) => x.prepare('SELECT * FROM inst_device_events WHERE device_id=? ORDER BY id DESC LIMIT 1').get(id));
const visitDevices = (v) => sql(d, (x) => x.prepare('SELECT * FROM inst_visit_devices WHERE visit_id=?').all(v));
const deviceCount = (j) => sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_job_devices WHERE job_id=? AND removed_at IS NULL').get(j).n);
const lineOf = (j, text) => sql(d, (x) => x.prepare(`SELECT * FROM inst_job_lines WHERE job_id=? AND text=? ORDER BY id DESC LIMIT 1`).get(j, text));
const setPlanned = (v, day) => sql(d, (x) => x.prepare('UPDATE inst_visits SET planned_date=? WHERE id=?').run(day, v));
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Thu 15 Oct 10:00": how a visit's day and start read in every notification
const visitWhenOf = (day, from) => { const t = new Date(day + 'T00:00:00Z'); return `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}${from ? ' ' + from : ''}`; };
const plusMonths = (day, n) => { const [y, m, dd] = day.split('-').map(Number), t = y * 12 + m - 1 + n, ny = Math.floor(t / 12), nm = t % 12, last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`; };
const ok = (r) => { assert.equal(r.status, 200, r.text); return r; };
// a repair call on fresh chair(s) of Capital Dental (6-monthly service), taken by Tarek; `by` sends it (Reception: the sender is told)
async function newJob({ by, asks = ['Chair 2 not spraying water'], n = 1, urgency = 3, device = {} } = {}) {
  const devices = []; for (let i = 0; i < n; i++) devices.push(await mkDevice(t1, { clinic_id: C1, ...device }));
  const j = await mkCall(by || admin, { clinic_id: C1, device_ids: devices, asks, urgency });
  await take(t1, j);
  return { j, devices };
}
// ... with its first plan (Tarek writes it) approved by `by` (the coordinator by default)
async function approvedJob(o = {}) {
  const x = await newJob(o);
  const pl = await sendPlan(t1, x.j, o.plan || {});
  ok(await decide(o.approver || admin, pl, { decision: 'approve' }));
  return { ...x, pl };
}
// ... and a visit booked today for Tarek (`people` and the rest of the booking as given)
async function bookedJob(o = {}) { const x = await approvedJob(o); const v = await book(admin, x.j, o.book || { people: [ids.t1] }); return { ...x, v }; }
// Site-visit jobs exist from Task 13 on; until then the row and its devices are written here (taken by Tarek), then planned, approved and booked.
function siteVisitJob(projectId, n, mode, deviceIds) {
  return sql(d, (x) => {
    const t = new Date().toISOString(), clinic = x.prepare('SELECT clinic_id FROM inst_project_links WHERE project_id=?').get(projectId).clinic_id;
    const id = Number(x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, project_id, site_visit_no, site_mode, title, status, status_at, urgency, taken_by, taken_at, created_at, updated_at)
      VALUES ('site_visit','site_visit',?,?,?,?,?,'checking',?,3,?,?,?,?)`).run(clinic, projectId, n, mode, `Site visit ${n} — Nile Dental Center (fixture)`, t, ids.t1, t, t, t).lastInsertRowid);
    for (const dv of deviceIds) x.prepare('INSERT INTO inst_job_devices (job_id, device_id, added_by, added_at) VALUES (?,?,?,?)').run(id, dv, ids.t1, t);
    return id;
  });
}
// an open service-due reminder for one device (the morning job of Task 14 makes these)
function serviceAlertFor(deviceId) {
  return sql(d, (x) => {
    const t = new Date().toISOString(), clinic = x.prepare('SELECT clinic_id FROM inst_devices WHERE id=?').get(deviceId).clinic_id;
    const a = Number(x.prepare(`INSERT INTO inst_alerts (kind, clinic_id, due_date, status, created_at) VALUES ('service_due',?,?,'open',?)`).run(clinic, TODAY, t).lastInsertRowid);
    x.prepare('INSERT INTO inst_alert_items (alert_id, device_id, item_date) VALUES (?,?,?)').run(a, deviceId, TODAY);
    return a;
  });
}

let j, pl, j2, pl2, v2, j3, v3, v, d1, checkJob, checkVisit, instJob, instVisit, p1, p2, installWarranty;
before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, ceo, rec } = c);
  ids = await idsOf(c);
  C1 = sql(d, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Capital Dental'`).get().id);
  NILE = sql(d, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Nile Dental Center'`).get().id);
  P_NILE = sql(d, (x) => x.prepare(`SELECT id FROM projects WHERE name='Nile Dental Center — Fit-out'`).get().id);
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=Capital')).status, 200); // Reception may name a clinic it looked up
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('Approve and book: the booked engineers get an urgent "Visit booked for you: Capital Dental, <when>"; the sender is told to call the doctor', async () => {
  ({ j } = await newJob({ by: rec }));
  pl = await sendPlan(t1, j);
  ok(await decide(admin, pl, { decision: 'approve', book: { date: TOMORROW, time_from: '10:00', time_to: '12:00', people: [ids.t1, ids.t2] } }));
  assert.equal(job(j).status, 'scheduled');
  const when = visitWhenOf(TOMORROW, '10:00');
  assert.equal(notes(d, ids.t2, `Visit booked for you: Capital Dental, ${when}`)[0].major, 1);
  assert.equal(notes(d, ids.t1, `Visit booked for you: Capital Dental, ${when}`)[0].major, 1);
  assert.equal(notes(d, ids.rec, `Visit booked — tell the doctor: ${when} (Tarek, Hossam)`).length, 1);
  const vs = sql(d, (x) => x.prepare('SELECT * FROM inst_visits WHERE job_id=?').all(j));
  assert.deepEqual([vs.length, vs[0].status, vs[0].seq, vs[0].plan_id, vs[0].planned_date, vs[0].time_from], [1, 'booked', 1, pl, TOMORROW, '10:00']);
  assert.match((await admin.req('GET', `/api/inst/jobs/${j}`)).json.job.status_word, new RegExp(`^Visit booked: ${when} · Tarek, Hossam$`));
  // the CEO never books with an approval
  const { j: jc } = await newJob(); const pc = await sendPlan(t1, jc);
  assert.equal((await decide(ceo, pc, { decision: 'approve', book: { date: TOMORROW, people: [ids.t1] } })).json.error, 'Only the coordinator books the visit.');
});

test('the CEO books as a stand-in: the coordinator is told', async () => {
  ({ j: j2, pl: pl2 } = await approvedJob({ approver: ceo }));
  assert.equal(major(ids.admin, 'inst_book', pl2), 1, 'the coordinator was asked to book');
  const r = ok(await ceo.req('POST', `/api/inst/jobs/${j2}/visits`, { date: TOMORROW, time_from: '09:00', time_to: '11:00', people: [ids.t1] }));
  v2 = r.json.visit_id;
  assert.equal(notes(d, ids.admin, `Booked by the CEO (as a stand-in): J-${j2}, ${visitWhenOf(TOMORROW, '09:00')}, Tarek`).length, 1);
  assert.equal(major(ids.admin, 'inst_book', pl2), 0);
  assert.equal(job(j2).status, 'scheduled');
  // engineers never book
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j2}/visits`, { date: TOMORROW, people: [ids.t1] })).status, 403);
});

test('booking warns, never refuses: parts not in hand, an engineer already booked that day, a date after due_by', async () => {
  ({ j: j3 } = await approvedJob());
  sql(d, (x) => x.prepare('UPDATE inst_jobs SET due_by=?, due_reason=? WHERE id=?').run(TODAY, 'visit1', j3));
  const r = await admin.req('POST', `/api/inst/jobs/${j3}/visits`, { date: TOMORROW, time_from: '10:00', time_to: '11:00', people: [ids.t1] });
  assert.equal(r.status, 200); assert.ok(r.json.warnings.includes('Parts not in hand: 1 line (to order)'), JSON.stringify(r.json.warnings));
  assert.ok(r.json.warnings.some((w) => /^Tarek already has \d+ visits? that day$/.test(w)), JSON.stringify(r.json.warnings));
  assert.ok(r.json.warnings.includes(`Visit date is after Visit by (${TODAY.slice(8, 10)}/${TODAY.slice(5, 7)}/${TODAY.slice(0, 4)})`), JSON.stringify(r.json.warnings));
  v3 = r.json.visit_id;
  // refusals: a past date, nobody to send, a job that is not approved
  const { j: jn } = await newJob();
  assert.equal((await admin.req('POST', `/api/inst/jobs/${jn}/visits`, { date: TOMORROW, people: [ids.t1] })).status, 409);
  const { j: jp } = await approvedJob();
  assert.equal((await admin.req('POST', `/api/inst/jobs/${jp}/visits`, { date: YESTERDAY, people: [ids.t1] })).json.error, 'The visit date is in the past.');
  assert.equal((await admin.req('POST', `/api/inst/jobs/${jp}/visits`, { date: TOMORROW, people: [] })).json.error, 'Choose who should go.');
  // a job with its approved visits all booked: 409
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j3}/visits`, { date: TOMORROW, people: [ids.t1] })).status, 409);
});

test('only a booked engineer starts: someone else → 409 "You are not booked on this visit — ask the coordinator to add you"', async () => {
  const x = await bookedJob(); v = x.v; d1 = x.devices[0];
  const r = await t2.req('POST', `/api/inst/visits/${v}/start`, { no_before_reason: 'x' }, { headers: { 'idempotency-key': uuid() } });
  assert.deepEqual([r.status, r.json.error], [409, 'You are not booked on this visit — ask the coordinator to add you']);
  assert.equal(visit(v).status, 'booked');
  // Reception and Site never work a visit
  assert.equal((await c.slead.req('POST', `/api/inst/visits/${v}/start`, { no_before_reason: 'x' })).status, 403);
});

test('report validation per mode: each missing item → 400 naming it', async () => {
  const miss = async (o) => { const r = await report(t1, v, o); assert.equal(r.status, 400, r.text); return r.json.error; };
  assert.equal(await miss({ before: [], no_before_reason: '' }), 'Add at least 1 before photo, or say why there is none.');
  assert.equal(await miss({ after: [] }), 'Add at least 1 after photo.');
  assert.equal(await miss({ dropAsk: 0 }), 'Give a result for the request: Chair 2 not spraying water');
  assert.equal(await miss({ outsidePart: { part: 'Fuse', reason: '' } }), 'Say why this part was not in the plan: Fuse');
  assert.equal(await miss({ dropDevice: 0 }), `Give a result for D-${d1}.`);
  assert.equal(await miss({ nextService: null }), `Set the next service date for D-${d1}.`);
  assert.equal(await miss({ nextService: FAR, nextReason: '' }), `Say why the next service date for D-${d1} is so far away.`);
  assert.equal(await miss({ outcome: 'installed' }), 'Choose an outcome allowed for this visit.');
  assert.equal(await miss({ outcome: 'to_agent', agent_ticket: '' }), "Write the agent's ticket number.");
  assert.equal(await miss({ outcome: 'more_work', next_steps: '' }), 'Write the next steps.');
  assert.equal(await miss({ no_sign_reason: '' }), "Get the doctor's sign-off, or say why the doctor could not sign.");
  // nothing was written by any refusal
  assert.deepEqual([visit(v).status, visitDevices(v).length, job(sql(d, (x) => x.prepare('SELECT job_id FROM inst_visits WHERE id=?').get(v).job_id)).status], ['booked', 0, 'scheduled']);
});

test('a check site visit refuses device results and service dates: 400 "A check visit records no device results"', async () => {
  p1 = await mkDevice(t1, { clinic_id: NILE, project_id: P_NILE, status: 'planned', category: 'suction', brand: 'Durr', model: 'VS 300' });
  p2 = await mkDevice(t1, { clinic_id: NILE, project_id: P_NILE, status: 'planned', category: 'suction', brand: 'Durr', model: 'VS 300' });
  const w = ok(await t1.req('POST', `/api/inst/devices/${p1}/warranties`, { kind: 'manufacturer', basis: 'install', months: 12, provider: 'Durr Egypt' }));
  installWarranty = w.json.id;
  checkJob = siteVisitJob(P_NILE, 1, 'check', [p1, p2]);
  ok(await decide(admin, await sendPlan(t1, checkJob), { decision: 'approve' }));
  checkVisit = await book(admin, checkJob, { people: [ids.t1] });
  const f = (await t1.req('GET', `/api/inst/jobs/${checkJob}`)).json.report_form;
  assert.equal(f.mode, 'check');
  assert.deepEqual(f.checklist.map((l) => `${l.device_id}:${l.need}`), [p1, p2].flatMap((id) => ['power', 'suction', 'drain'].map((n) => `${id}:${n}`)));
  assert.equal((await report(t1, checkVisit, { devices: [{ device_id: p1, result: 'working' }] })).json.error, 'A check visit records no device results');
  // every point needs a result; a point to fix needs a photo, a note, where and who fixes it
  const pts = f.checklist.map((l) => ({ device_id: l.device_id, need: l.need, result: 'ok', note: '', location: '', responsible: 'site', photo_ids: [] }));
  assert.equal((await report(t1, checkVisit, { checks: pts.slice(1) })).json.error, `Give a result for the site point: Power and phase (D-${p1}).`);
  assert.equal((await report(t1, checkVisit, { checks: [{ ...pts[0], result: 'needs_fix' }, ...pts.slice(1)] })).json.error, `Add a photo of the point to fix: Power and phase (D-${p1}).`);
});

test('install rows: Installed needs its nameplate photo; Not installed needs why; Installed — job done needs one installed', async () => {
  instJob = siteVisitJob(P_NILE, 2, 'install', [p1, p2]);
  ok(await decide(admin, await sendPlan(t1, instJob), { decision: 'approve' }));
  instVisit = await book(admin, instJob, { people: [ids.t1] });
  assert.equal((await report(t1, instVisit, { installNoPhoto: p1 })).json.error, `Add the nameplate photo for D-${p1}.`);
  assert.equal((await report(t1, instVisit, { notInstalled: p2, reason: '' })).json.error, `Say why D-${p2} was not installed.`);
  assert.equal((await report(t1, instVisit, { allNotInstalled: true, outcome: 'installed' })).json.error, 'At least one device must be installed.');
  assert.equal((await report(t1, instVisit, { outcome: 'fixed' })).json.error, 'Choose an outcome allowed for this visit.');
});

test('device updates: last service = the visit\'s day, next service, counter, history; "left switched off" → Out of service and an urgent alert', async () => {
  const r = await report(t1, v, { leftOff: d1 }); assert.equal(r.status, 200, r.text);
  assert.equal(dev(d1).last_service_date, TODAY); assert.equal(dev(d1).status, 'out_of_service');
  assert.equal(dev(d1).next_service_date, plusMonths(TODAY, 6));
  assert.equal(notes(d, ids.admin, `Left switched off — not safe: D-${d1} at Capital Dental`)[0].major, 1);
  assert.deepEqual([notes(d, ids.admin, `Left switched off — not safe: D-${d1} at Capital Dental`)[0].entity_type, notes(d, ids.admin, `Left switched off — not safe: D-${d1} at Capital Dental`)[0].entity_id], ['inst_device', d1]);
  const vr = visit(v);
  assert.deepEqual([vr.status, vr.visit_day, vr.visit_day_flag, vr.reported_by, !!vr.started_at], ['done', TODAY, 0, ids.t1, true]);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_visit_people WHERE visit_id=? AND user_id=? AND role='went'`).get(v, ids.t1)), 'the reporter went');
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_device_events WHERE device_id=? AND visit_id=?`).get(d1, v).n) >= 1, true);
  // unsigned, work finished: Waiting for sign-off; the coordinator is told
  const jv = sql(d, (x) => x.prepare('SELECT job_id FROM inst_visits WHERE id=?').get(v).job_id);
  assert.equal(job(jv).status, 'signoff_wait');
  assert.equal(notes(d, ids.admin, `Waiting for sign-off: J-${jv}`).length, 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT no_sign_reason FROM inst_signoffs WHERE visit_id=?`).get(v)).no_sign_reason === 'doctor_absent');
  // the same item key again: the first answer, nothing written twice
});

test('a check site visit changes no device\'s service dates, status or verification', async () => {
  const before = devs([p1, p2]); ok(await report(t1, checkVisit, { checks: 'all_ok' }));
  assert.deepEqual(devs([p1, p2]), before);
  assert.equal(lastEvent(p1).action, 'site_checked'); assert.match(lastEvent(p1).note, /^Site points checked: \d+ OK, \d+ to fix$/);
  assert.equal(lastEvent(p1).note, 'Site points checked: 3 OK, 0 to fix');
  assert.equal(visitDevices(checkVisit).length, 0);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_visit_checks WHERE visit_id=?').get(checkVisit).n), 6);
  assert.equal(visit(checkVisit).outcome, 'checked_ok');
  assert.equal(job(checkJob).status, 'signoff_wait');
});

test('installs: In use with the visit\'s day, install-based warranties start; a Not installed device is released and listed as Expected dates passed once its date passes (Task 14 runs the list)', async () => {
  ok(await report(t1, instVisit, { installed: [p1], notInstalled: p2, reason: 'not_delivered', note: 'Truck late' }));
  assert.equal(dev(p1).status, 'in_use'); assert.equal(dev(p1).install_date, TODAY);
  assert.equal(dev(p1).installed_by, 'mkroots'); assert.equal(dev(p1).verified_how, 'visit');
  assert.equal(war(installWarranty).start_date, TODAY);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_device_events WHERE device_id=? AND action='warranty_started'`).get(p1)));
  assert.ok(sql(d, (x) => x.prepare('SELECT removed_at FROM inst_job_devices WHERE job_id=? AND device_id=?').get(instJob, p2)).removed_at);
  assert.equal(dev(p2).status, 'planned');
  assert.equal(lastEvent(p2).action, 'not_installed');
  const vd = visitDevices(instVisit);
  assert.deepEqual(vd.map((x) => x.result).sort(), ['installed', 'not_installed']);
  assert.equal(vd.find((x) => x.device_id === p1).next_service_date, dev(p1).next_service_date);
});

test('parts: in the plan → line Used; outside the plan → reason, listed, the approver told; part warranties created', async () => {
  const line1 = lineOf(j2, 'Door seal').id;
  ok(await report(t1, v2, { planPart: line1, outsidePart: { part: 'Fuse', reason: 'Blown on arrival', warranty_months: 3 } }));
  assert.equal(line(line1).state, 'used');
  assert.equal(notes(d, ids.ceo, `Part used outside the plan: J-${j2}`).length, 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_warranties WHERE kind='part' AND months=3`).get()));
  const parts = sql(d, (x) => x.prepare('SELECT * FROM inst_visit_parts WHERE visit_id=? ORDER BY id').all(v2));
  assert.deepEqual(parts.map((p) => [p.part, p.in_plan, p.outside_reason]), [['Door seal', 1, ''], ['Fuse', 0, 'Blown on arrival']]);
  assert.ok((await admin.req('GET', `/api/inst/jobs/${j2}`)).json.tags.includes('Part used outside the plan'));
});

test('visit_day: the phone\'s day is kept from the day before the booking to today; otherwise today, flagged', async () => {
  const a = await bookedJob(), b = await bookedJob();
  const v10 = a.v, d10 = a.devices[0], v11 = b.v;
  setPlanned(v10, YESTERDAY); ok(await report(t1, v10, { client_visit_day: YESTERDAY }));
  assert.deepEqual([visit(v10).visit_day, visit(v10).visit_day_flag], [YESTERDAY, 0]); assert.equal(dev(d10).last_service_date, YESTERDAY);
  setPlanned(v11, YESTERDAY); ok(await report(t1, v11, { client_visit_day: TEN_DAYS_AGO }));
  assert.deepEqual([visit(v11).visit_day, visit(v11).visit_day_flag], [TODAY, 1]);
});

test('photo soft flags: a gallery photo, one taken 2 days before the visit and one reused from another job are marked, never refused', async () => {
  const reusedPhotoBytes = jpeg();
  const other = await bookedJob(); const otherJob = other.j;
  ok(await report(t1, other.v, { afterSameAs: reusedPhotoBytes }));
  const x = await bookedJob(); const v12 = x.v, j12 = x.j;
  const r = await report(t1, v12, { before: [await photo(t1, C1, 'before', { source: 'gallery', taken_at: TWO_DAYS_AGO_ISO })], afterSameAs: reusedPhotoBytes });
  assert.equal(r.status, 200, r.text); assert.equal(ph(r.json.before_ids[0]).outside_window, 1);
  assert.equal(ph(r.json.after_ids[0]).outside_window, 0);
  const warnings = (await admin.req('GET', `/api/inst/jobs/${j12}`)).json.visits[0].photo_warnings;
  assert.ok(warnings.includes(`Same photo already used in J-${otherJob}`), JSON.stringify(warnings));
  assert.ok(warnings.includes('From gallery') && warnings.includes('Taken outside the visit time'), JSON.stringify(warnings));
  // received more than a day after the visit
  const y = await bookedJob(); setPlanned(y.v, dayPlus(-3));
  ok(await report(t1, y.v, { client_visit_day: dayPlus(-3) }));
  assert.ok((await admin.req('GET', `/api/inst/jobs/${y.j}`)).json.visits[0].photo_warnings.includes('Received more than a day after the visit'));
});

test('a could-not visit leaves the approved visit count unchanged and puts the job back to "Approved — to book"', async () => {
  ok(await t1.req('POST', `/api/inst/visits/${v3}/could-not`, { reason: 'clinic_closed', note: 'Closed for Eid' }, { headers: { 'idempotency-key': uuid() } }));
  assert.equal(job(j3).status, 'approved'); assert.equal((await admin.req('GET', `/api/inst/jobs/${j3}`)).json.visits_left, 1);
  assert.equal(notes(d, ids.admin, `Could not do the visit: J-${j3}`)[0].major, 1);
  assert.deepEqual([visit(v3).status, visit(v3).could_not_reason], ['could_not', 'clinic_closed']);
  // the coordinator books again
  await book(admin, j3, { people: [ids.t1] });
  assert.equal(job(j3).status, 'scheduled');
});

test('late, unbooked and left-Installation reports are kept and wait for the coordinator ("needs decision")', async () => {
  const x = await bookedJob(); const v4 = x.v, j4 = x.j;
  const r = await report(t2, v4); // t2 not booked
  // fix round 2 N-1: an unbooked report never changes the visit; it waits beside it as a kept report (one job event)
  assert.equal(r.status, 200); assert.equal(visit(v4).status, 'booked');
  assert.equal(JSON.parse(sql(d, (y) => y.prepare(`SELECT detail FROM inst_job_events WHERE visit_id=? AND action='report_kept'`).get(v4).detail)).reason, 'not_booked');
  assert.equal(r.json.message, 'Kept as history — the coordinator will look at it');
  assert.equal(notes(d, ids.admin, `Report needs your decision: J-${j4} visit 1`)[0].major, 1);
  assert.equal(dev(x.devices[0]).last_service_date, null, 'nothing applied yet');
  assert.equal(job(j4).status, 'scheduled');
  assert.equal((await t1.req('POST', `/api/inst/visits/${v4}/decide`, { decision: 'accept' })).status, 403);
  ok(await admin.req('POST', `/api/inst/visits/${v4}/decide`, { decision: 'accept', note: 'He went' }));
  assert.equal(visit(v4).status, 'done');
  assert.equal(dev(x.devices[0]).last_service_date, TODAY);
  assert.equal(major(ids.admin, 'inst_visit', v4), 0);
  assert.equal(job(j4).status, 'signoff_wait');
  // a report for a cancelled job: kept, late
  const y = await bookedJob(); ok(await admin.req('POST', `/api/inst/jobs/${y.j}/cancel`, { reason: 'Doctor cancelled' }));
  ok(await report(t1, y.v));
  assert.deepEqual([visit(y.v).status, visit(y.v).decision_reason, visit(y.v).late], ['needs_decision', 'late', 1]);
  ok(await admin.req('POST', `/api/inst/visits/${y.v}/decide`, { decision: 'keep_cancelled', note: 'Job was cancelled' }));
  assert.deepEqual([visit(y.v).status, job(y.j).status], ['cancelled', 'cancelled']);
});

test('two reports for one visit: the first counts, the second becomes a note after signature', async () => {
  const x = await bookedJob({ book: { people: [ids.t1, ids.t2] } }); const v5 = x.v, j5 = x.j;
  ok(await report(t1, v5)); const r = await report(t2, v5); // Hossam, also booked
  assert.equal(r.status, 200); assert.equal(visitDevices(v5).length, deviceCount(j5));
  assert.ok(sql(d, (x2) => x2.prepare(`SELECT 1 FROM inst_job_events WHERE action='note_after_signoff' AND visit_id=?`).get(v5)));
  // the same item key twice: one report
  const y = await bookedJob(); const key = uuid();
  ok(await report(t1, y.v, { key })); const again = await report(t1, y.v, { key });
  assert.equal(again.status, 200); assert.equal(sql(d, (x2) => x2.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE action='note_after_signoff' AND visit_id=?`).get(y.v).n), 0);
});

test('move: a reason, "Moved 2×"; ask to move alerts the coordinator; cancel puts the job back to approved', async () => {
  const x = await bookedJob({ book: { date: TOMORROW, people: [ids.t1] } }); const v6 = x.v, j6 = x.j;
  assert.equal((await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: NEXT_WEEK, time_from: '09:00', time_to: '10:00', people: [ids.t1] })).json.error, 'Say why the visit moves.');
  for (const day of [NEXT_WEEK, NEXT_WEEK_2]) ok(await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: day, time_from: '09:00', time_to: '10:00', people: [ids.t1], reason: 'Doctor asked' }));
  assert.equal(visit(v6).move_count, 2);
  assert.equal(notes(d, ids.t1, `Visit moved: J-${j6} → ${visitWhenOf(NEXT_WEEK_2, '09:00')}`).length, 1);
  assert.ok((await admin.req('GET', `/api/inst/jobs/${j6}`)).json.visits[0].moved_word === 'Moved 2×');
  assert.equal((await t2.req('POST', `/api/inst/visits/${v6}/ask-move`, { reason: 'x' })).status, 403, 'only a booked engineer asks');
  ok(await t1.req('POST', `/api/inst/visits/${v6}/ask-move`, { reason: 'Part late', suggested_date: NEXT_WEEK_3 }));
  assert.equal(notes(d, ids.admin, `Asked to move: J-${j6} visit 1`)[0].major, 1);
  // re-assign: Hossam added (urgent for him), no move counted
  ok(await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: NEXT_WEEK_2, time_from: '09:00', time_to: '10:00', people: [ids.t1, ids.t2] }));
  assert.equal(visit(v6).move_count, 2);
  assert.equal(notes(d, ids.t2, `Visit booked for you: Capital Dental, ${visitWhenOf(NEXT_WEEK_2, '09:00')}`)[0].major, 1);
  assert.equal((await t1.req('POST', `/api/inst/visits/${v6}/cancel`, { reason: 'x' })).status, 403);
  ok(await admin.req('POST', `/api/inst/visits/${v6}/cancel`, { reason: 'Clinic closed' }));
  assert.equal(job(j6).status, 'approved'); assert.equal(major(ids.admin, 'inst_visit', v6), 0);
  assert.deepEqual([visit(v6).status, visit(v6).cancel_reason], ['cancelled', 'Clinic closed']);
  // a cancelled visit is never moved again
  assert.equal((await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: NEXT_WEEK_3, people: [ids.t1], reason: 'again' })).status, 409);
});

test('close a "Needs another visit" job: oversight only; with an unsigned done visit it waits for sign-off (Task 12 adds the signed → Done case)', async () => {
  const x = await bookedJob(); const v7 = x.v, j7 = x.j;
  ok(await report(t1, v7, { outcome: 'to_agent', agent_ticket: 'AG-55' })); assert.equal(job(j7).status, 'follow_up');
  assert.equal(notes(d, ids.admin, `Needs another visit: J-${j7} · Sign-off missing`).length, 1);
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j7}/close`, { note: 'x' })).status, 403);
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j7}/close`, { note: '' })).status, 400);
  ok(await admin.req('POST', `/api/inst/jobs/${j7}/close`, { note: 'Back from the agent, working' })); assert.equal(job(j7).status, 'signoff_wait');
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j7}/close`, { note: 'again' })).status, 409);
});

test('another visit within the approved plan: Needs another visit → booked again while visits are left', async () => {
  const x = await bookedJob({ plan: { visits_needed: 2 } });
  ok(await report(t1, x.v, { outcome: 'more_work', next_steps: 'Second visit for the seal' }));
  assert.equal(job(x.j).status, 'follow_up');
  assert.equal((await admin.req('GET', `/api/inst/jobs/${x.j}`)).json.visits_left, 1);
  const v2b = await book(admin, x.j, { people: [ids.t1] });
  assert.deepEqual([job(x.j).status, visit(v2b).seq], ['scheduled', 2]);
});

test('service alerts for the reported devices close as "already done"', async () => {
  const x = await bookedJob(); const v9 = x.v;
  const a = serviceAlertFor(x.devices[0]); ok(await report(t1, v9));
  assert.deepEqual([alert(a).status, alert(a).outcome], ['handled', 'already_done']);
});

test('start: before photos or a reason; the job is On site; a report then finishes it', async () => {
  const x = await bookedJob();
  const r0 = await t1.req('POST', `/api/inst/visits/${x.v}/start`, { photo_ids: [], no_before_reason: '' }, { headers: { 'idempotency-key': uuid() } });
  assert.deepEqual([r0.status, r0.json.error], [400, 'Add at least 1 before photo, or say why there is none.']);
  const pid = await photo(t1, C1, 'before');
  ok(await t1.req('POST', `/api/inst/visits/${x.v}/start`, { photo_ids: [pid] }, { headers: { 'idempotency-key': uuid() } }));
  assert.deepEqual([visit(x.v).status, job(x.j).status, visit(x.v).started_by], ['on_site', 'on_site', ids.t1]);
  assert.match((await admin.req('GET', `/api/inst/jobs/${x.j}`)).json.job.status_word, /^On site since \d{2}:\d{2}$/);
  // the start's before photo counts for the report
  ok(await report(t1, x.v, { before: [] }));
  assert.equal(job(x.j).status, 'signoff_wait');
});

test('carry: the coordinator\'s question on a job also reaches the engineers booked on its visits', async () => {
  const x = await bookedJob({ book: { people: [ids.t1, ids.t2] } });
  ok(await admin.req('POST', `/api/inst/jobs/${x.j}/messages`, { kind: 'question', body: 'Is the clinic open on Friday?' }, { headers: { 'idempotency-key': uuid() } }));
  assert.equal(notes(d, ids.t2, `Question on J-${x.j}`).length, 1);
});

test('carry: an "office to prepare" paper attached to its plan line turns it Ready and tells the author', async () => {
  const x = await approvedJob();
  const paper = lineOf(x.j, 'Warranty card copy');
  assert.equal(paper.state, 'to_prepare');
  const r = await admin.upload(`/api/inst/files?entity=job&id=${x.j}&paper_type=warranty_card&line=${paper.id}`, 'card.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'));
  assert.equal(r.status, 200, r.text);
  assert.equal(line(paper.id).state, 'ready'); assert.ok(line(paper.id).link_id);
  assert.equal(notes(d, ids.t1, `Paper ready: J-${x.j} · Warranty card copy`).length, 1);
  // a paper already on the job picked for a line
  const y = await approvedJob(); const p2l = lineOf(y.j, 'Warranty card copy');
  const up = await admin.upload(`/api/inst/files?entity=job&id=${y.j}&paper_type=other`, 'copy.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'));
  ok(await admin.req('POST', `/api/inst/job-lines/${p2l.id}/paper`, { link_id: up.json.link_id }));
  assert.deepEqual([line(p2l.id).state, line(p2l.id).link_id], ['ready', up.json.link_id]);
  assert.equal((await admin.req('POST', `/api/inst/job-lines/${lineOf(y.j, 'Door seal').id}/paper`, { link_id: up.json.link_id })).status, 400);
});

test('carry N1: a new version keeps a "Not available" line as it is unless it changed that line (its alert clears either way)', async () => {
  const x = await approvedJob({ urgency: 5 });
  const seal = lineOf(x.j, 'Door seal').id;
  ok(await t1.req('PATCH', `/api/inst/job-lines/${seal}`, { state: 'unavailable', state_note: 'Discontinued' }));
  assert.equal(major(ids.admin, 'inst_line', seal), 1);
  ok(await decide(ceo, await sendPlan(t1, x.j, { visits_needed: 2 }), { decision: 'approve' }));
  assert.deepEqual([line(seal).state, line(seal).state_note, major(ids.admin, 'inst_line', seal)], ['unavailable', 'Discontinued', 0]);
  // a version that changes the line (quantity up) starts it again
  const body = await planFor(t1, x.j);
  body.lines = body.lines.map((l) => (l.line_id === seal ? { ...l, qty: 2 } : l));
  const s = ok(await t1.req('POST', `/api/inst/jobs/${x.j}/plans`, body, { headers: { 'idempotency-key': uuid() } }));
  ok(await decide(ceo, s.json.id, { decision: 'approve' }));
  assert.deepEqual([line(seal).state, line(seal).state_note], ['to_order', '']);
});

// ---------------------------------------------------------------- fix round 1 (task-11-review.md)
const startKey = () => ({ headers: { 'idempotency-key': uuid() } });
test('fix round 1 I-1: an unbooked Start never moves the visit; an offline start is kept only from someone taken off the visit after the phone\'s time', async () => {
  const x = await bookedJob({ book: { people: [ids.t1, ids.t2] } });
  const r0 = await c.mona.req('POST', `/api/inst/visits/${x.v}/start`, { offline: true, no_before_reason: 'x', client_created_at: new Date().toISOString() }, startKey());
  assert.deepEqual([r0.status, r0.json.error, visit(x.v).status], [409, 'You are not booked on this visit — ask the coordinator to add you', 'booked'], 'a forged offline flag from someone never booked');
  const phoneTime = new Date(Date.now() - 60000).toISOString(); // Hossam's phone started it a minute ago, offline
  ok(await admin.req('PATCH', `/api/inst/visits/${x.v}`, { people: [ids.t1] }));
  assert.equal((await t2.req('POST', `/api/inst/visits/${x.v}/start`, { no_before_reason: 'x' }, startKey())).status, 409, 'online: refused');
  assert.equal((await t2.req('POST', `/api/inst/visits/${x.v}/start`, { offline: true, no_before_reason: 'x', client_created_at: new Date(Date.now() + 60000).toISOString() }, startKey())).status, 409, 'a phone time after being taken off: refused');
  const r = ok(await t2.req('POST', `/api/inst/visits/${x.v}/start`, { offline: true, no_before_reason: 'x', client_created_at: phoneTime }, startKey()));
  assert.deepEqual([r.json.message, visit(x.v).status, job(x.j).status], ['Kept as history — the coordinator will look at it', 'booked', 'scheduled']);
  assert.ok(sql(d, (y) => y.prepare(`SELECT 1 FROM inst_job_events WHERE visit_id=? AND action='visit_start_kept'`).get(x.v)));
  assert.equal(major(ids.admin, 'inst_visit', x.v), 1);
  ok(await t1.req('POST', `/api/inst/visits/${x.v}/start`, { no_before_reason: 'Opened already' }, startKey()));
  assert.deepEqual([visit(x.v).status, visit(x.v).started_by], ['on_site', ids.t1], 'the booked engineer still starts it');
});

test('fix round 1 I-2 (with round 2 N-1): no decision leaves a job stuck — an arrival not accepted leaves the On site visit to its booked engineer; a late report kept cancelled leaves the job "Approved — to book"', async () => {
  const x = await bookedJob();
  ok(await t1.req('POST', `/api/inst/visits/${x.v}/start`, { no_before_reason: 'Opened already' }, startKey()));
  ok(await report(t2, x.v)); // Hossam, not booked
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['on_site', 'on_site']);
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'keep_cancelled', note: 'Not his visit' }));
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['on_site', 'on_site']);
  assert.equal((await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept' })).status, 409, 'nothing waits any more');
  ok(await report(t1, x.v));
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['done', 'signoff_wait']);
  // a late report on a visit that could not happen, kept cancelled: the job is Approved — to book and is booked again
  const y = await bookedJob();
  ok(await t1.req('POST', `/api/inst/visits/${y.v}/could-not`, { reason: 'clinic_closed' }, startKey()));
  ok(await report(t1, y.v));
  assert.equal(visit(y.v).status, 'needs_decision');
  ok(await admin.req('POST', `/api/inst/visits/${y.v}/decide`, { decision: 'keep_cancelled', note: 'It did not happen' }));
  assert.deepEqual([visit(y.v).status, job(y.j).status], ['cancelled', 'approved']);
  const v2b = await book(admin, y.j, { people: [ids.t1] });
  assert.deepEqual([job(y.j).status, visit(v2b).seq], ['scheduled', 2]);
});

test('fix round 2 N-1: after an unbooked report arrives, the booked engineer still has Start, report and could-not, and his Start answers 200', async () => {
  const x = await bookedJob();
  ok(await report(t2, x.v)); // Hossam, not booked
  const v = (await t1.req('GET', `/api/inst/jobs/${x.j}`)).json.visits[0];
  assert.deepEqual([v.status, v.can.start, v.can.report, v.can.could_not, v.can.ask_move], ['booked', true, true, true, true]);
  assert.ok(v.kept && /Hossam/.test(v.kept.by_name), 'the waiting report is shown beside the visit');
  const a = (await admin.req('GET', `/api/inst/jobs/${x.j}`)).json.visits[0];
  assert.equal(a.can.decide, true, 'the coordinator may decide it');
  const s = await t1.req('POST', `/api/inst/visits/${x.v}/start`, { no_before_reason: 'Opened already' }, startKey());
  assert.equal(s.status, 200, s.text);
  assert.deepEqual([visit(x.v).status, job(x.j).status], ['on_site', 'on_site']);
  // a second unbooked report while one waits: a note, the first still waits
  const r2 = ok(await report(t2, x.v));
  assert.equal(r2.json.message, 'Kept as a note after the sign-off');
  assert.equal(sql(d, (y) => y.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE visit_id=? AND action='report_kept'`).get(x.v).n), 1);
});

test('fix round 1 I-3: the booked engineer\'s report replaces a waiting not-booked report, which becomes a note', async () => {
  const x = await bookedJob();
  ok(await report(t2, x.v, { work_done: 'Helper report' })); // Hossam, not booked: kept, nothing written to the visit yet
  assert.deepEqual([visit(x.v).status, visitDevices(x.v).length], ['booked', 0]);
  const kept = sql(d, (y) => y.prepare(`SELECT id FROM inst_job_events WHERE visit_id=? AND action='report_kept'`).get(x.v)).id;
  const r = ok(await report(t1, x.v, { work_done: 'Tarek report' }));
  assert.equal(r.json.status, 'done');
  assert.deepEqual([visit(x.v).status, visit(x.v).reported_by, visit(x.v).work_done, visit(x.v).decision_reason], ['done', ids.t1, 'Tarek report', '']);
  assert.equal(visitDevices(x.v).length, 1);
  assert.equal(dev(x.devices[0]).last_service_date, TODAY);
  const n = sql(d, (y) => y.prepare(`SELECT * FROM inst_job_events WHERE visit_id=? AND action='note_after_signoff'`).get(x.v));
  assert.ok(n && /Helper report/.test(n.note), n && n.note);
  assert.equal(sql(d, (y) => y.prepare(`SELECT COUNT(*) n FROM inst_photos WHERE attached_type='job_event' AND attached_id=?`).get(n.id).n), 2, 'the helper\'s photos moved under the note');
  assert.ok(sql(d, (y) => y.prepare('SELECT 1 FROM inst_job_events WHERE id=?').get(kept)), 'the kept report\'s own event stays as history');
  assert.equal(major(ids.admin, 'inst_visit', x.v), 0);
  assert.equal((await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept' })).status, 409, 'nothing left to decide');
});

test('fix round 1 M-1 (since Task 12 a `signoff` is checked): an empty one is refused, nothing written', async () => {
  const x = await bookedJob();
  const r = await report(t1, x.v, { signoff: {}, no_sign_reason: '' });
  assert.deepEqual([r.status, r.json.error], [400, "The signer's name must be 2 to 120 characters."]);
  assert.equal(visit(x.v).status, 'booked');
});

test('fix round 1 M-2: Removed needs a reason, wins over "left switched off" and sends no unsafe alert', async () => {
  const x = await bookedJob(); const id = x.devices[0];
  const removed = (o = {}) => [{ device_id: id, result: 'removed', work_note: '', ...o }];
  assert.equal((await report(t1, x.v, { devices: removed() })).json.error, `Say why D-${id} was removed.`);
  ok(await report(t1, x.v, { devices: removed({ work_note: 'Scrapped: beyond repair', left_off_unsafe: true }) }));
  assert.deepEqual([dev(id).status, /beyond repair/.test(dev(id).status_note)], ['removed', true]);
  assert.equal(notes(d, ids.admin, `Left switched off — not safe: D-${id} at Capital Dental`).length, 0);
});

test('fix round 1 M-3: an Installed row needs the serial read from the nameplate', async () => {
  const p = await mkDevice(t1, { clinic_id: NILE, project_id: P_NILE, status: 'planned', category: 'suction', brand: 'Durr', model: 'VS 300' });
  const ji = ok(await t1.req('POST', `/api/inst/projects/${P_NILE}/plan-installation`, { device_ids: [p] }, startKey())).json.id;
  ok(await decide(admin, await sendPlan(t1, ji), { decision: 'approve' }));
  const vi = await book(admin, ji, { people: [ids.t1] });
  const row0 = { device_id: p, result: 'installed', next_service_date: plusMonths(TODAY, 6), install: { photo_id: await photo(t1, NILE, 'nameplate'), serial: '', firmware: '1.0' } };
  assert.equal((await report(t1, vi, { devices: [row0] })).json.error, `Write the serial from the nameplate for D-${p}.`);
  ok(await report(t1, vi, { devices: [{ ...row0, install: { ...row0.install, serial: 'VS-123-45' } }] }));
  assert.deepEqual([dev(p).status, dev(p).serial], ['in_use', 'VS-123-45']);
});

test('fix round 1 M-4: a follow-up job whose next visit is cancelled is "Approved — to book" and still offers "Close — no more visits needed"', async () => {
  const x = await bookedJob({ plan: { visits_needed: 2 } });
  ok(await report(t1, x.v, { outcome: 'more_work', next_steps: 'Second visit' }));
  const v2b = await book(admin, x.j, { people: [ids.t1] });
  ok(await admin.req('POST', `/api/inst/visits/${v2b}/cancel`, { reason: 'Doctor travelling' }));
  assert.equal(job(x.j).status, 'approved');
  const g = (await admin.req('GET', `/api/inst/jobs/${x.j}`)).json;
  assert.deepEqual([g.can.book, g.can.close], [true, true]);
  ok(await admin.req('POST', `/api/inst/jobs/${x.j}/close`, { note: 'Working well, no second visit needed' }));
  assert.equal(job(x.j).status, 'signoff_wait');
  // a plain approved job with no done visit is never closed this way
  const y = await approvedJob();
  assert.equal((await admin.req('POST', `/api/inst/jobs/${y.j}/close`, { note: 'x' })).status, 409);
});

test('fix round 1 M-6: a report from someone who left Installation (within 14 days) is kept, with the photos they took', async () => {
  const INST_DEPT = sql(d, (y) => y.prepare(`SELECT id FROM departments WHERE key='installation'`).get().id), REC_DEPT = sql(d, (y) => y.prepare(`SELECT id FROM departments WHERE key='reception'`).get().id);
  const nu = await newUser(d, admin, { role: 'member', department_id: INST_DEPT, name: 'Karim (Installation)' });
  const x = await bookedJob(); ok(await admin.req('PATCH', `/api/inst/visits/${x.v}`, { people: [ids.t1, nu.id] }));
  ok(await admin.req('PATCH', `/api/users/${nu.id}`, { department_id: REC_DEPT }));
  const r = ok(await report(nu.client, x.v, { reader: admin }));
  assert.deepEqual([r.json.message, visit(x.v).status], ['Kept as history — the coordinator will look at it', 'booked']);
  assert.equal(JSON.parse(sql(d, (y) => y.prepare(`SELECT detail FROM inst_job_events WHERE visit_id=? AND action='report_kept'`).get(x.v).detail)).reason, 'left_installation');
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept', note: 'He went before moving' }));
  assert.deepEqual([visit(x.v).status, visit(x.v).reported_by], ['done', nu.id]);
  assert.equal(sql(d, (y) => y.prepare(`SELECT COUNT(*) n FROM inst_photos WHERE attached_type='visit' AND attached_id=?`).get(x.v).n), 2);
  // someone who never worked on a visit at that clinic still adds no photo
  const other = await newUser(d, admin, { role: 'member', department_id: REC_DEPT });
  assert.equal((await other.client.upload(`/api/inst/photos?clinic=${C1}&step=after&source=camera`, 'p.jpg', jpeg(), { 'idempotency-key': uuid() })).status, 403);
});

test('fix round 1 M-6: /api/inst/links with line_id turns a paper line Ready', async () => {
  const x = await approvedJob(); const paper = lineOf(x.j, 'Warranty card copy');
  const f = (await admin.upload('/api/upload?kind=submission', 'big-card.pdf', Buffer.from('%PDF-1.4\n%%EOF\n'))).json.id;
  ok(await admin.req('POST', '/api/inst/links', { file_id: f, entity_type: 'job', entity_id: x.j, paper_type: 'warranty_card', line_id: paper.id }));
  assert.equal(line(paper.id).state, 'ready');
  assert.equal(notes(d, ids.t1, `Paper ready: J-${x.j} · Warranty card copy`).length, 1);
});

test('fix round 1 M-6: the counter reading and the firmware reach the device', async () => {
  const x = await bookedJob({ device: { category: 'compressor', brand: 'Cattani', model: 'AC 200' } }); const id = x.devices[0];
  ok(await report(t1, x.v, { devices: [{ device_id: id, result: 'working', counter_value: 1234, firmware_after: '2.1', next_service_date: plusMonths(TODAY, 6) }] }));
  assert.deepEqual([dev(id).last_counter, dev(id).firmware, dev(id).last_service_date], [1234, '2.1', TODAY]);
});

test('fix round 1 M-6: a late report on a visit that could not happen, accepted, finishes the work (Approved → Waiting for sign-off)', async () => {
  const x = await bookedJob();
  ok(await t1.req('POST', `/api/inst/visits/${x.v}/could-not`, { reason: 'clinic_closed' }, startKey()));
  assert.equal(job(x.j).status, 'approved');
  ok(await report(t1, x.v));
  assert.deepEqual([visit(x.v).status, visit(x.v).decision_reason, visit(x.v).late], ['needs_decision', 'late', 1]);
  ok(await admin.req('POST', `/api/inst/visits/${x.v}/decide`, { decision: 'accept', note: 'He went after all' }));
  assert.deepEqual([visit(x.v).status, job(x.j).status, dev(x.devices[0]).last_service_date], ['done', 'signoff_wait', TODAY]);
});

test('fix round 1 M-8: a Used plan part can be picked again; "in the plan" only up to the planned quantity', async () => {
  // planned 1 seal, two visits: the second seal is not in the plan and needs why
  const x = await bookedJob({ plan: { visits_needed: 2 } }); const seal = lineOf(x.j, 'Door seal').id;
  ok(await report(t1, x.v, { planPart: seal, outcome: 'more_work', next_steps: 'Second visit' }));
  assert.equal(line(seal).state, 'used');
  const v2b = await book(admin, x.j, { people: [ids.t1] });
  assert.ok((await t1.req('GET', `/api/inst/jobs/${x.j}`)).json.report_form.plan_parts.some((l) => l.line_id === seal), 'still offered');
  assert.equal((await report(t1, v2b, { planPart: seal })).json.error, 'Say why this part was not in the plan: Door seal (more than planned)');
  ok(await report(t1, v2b, { parts: [{ job_line_id: seal, part: 'Door seal', qty: 1, unit: 'piece', outside_reason: 'The new one split' }] }));
  assert.deepEqual(sql(d, (y) => y.prepare('SELECT in_plan, qty, job_line_id FROM inst_visit_parts WHERE visit_id=?').all(v2b)).map((p) => [p.in_plan, p.qty, p.job_line_id]), [[0, 1, null]]);
  // planned 2, three used on one visit: 2 in the plan, 1 not
  const y = await bookedJob({ plan: { lines: [{ kind: 'part', text: 'Filter', qty: 2, unit: 'piece', source: 'stock' }] } }); const filt = lineOf(y.j, 'Filter').id;
  ok(await report(t1, y.v, { parts: [{ job_line_id: filt, part: 'Filter', qty: 3, unit: 'piece', outside_reason: 'One more was clogged' }] }));
  assert.deepEqual(sql(d, (z) => z.prepare('SELECT in_plan, qty FROM inst_visit_parts WHERE visit_id=? ORDER BY id').all(y.v)).map((p) => [p.in_plan, p.qty]), [[1, 2], [0, 1]]);
});

test('fix round 1 M-9: no report for a site visit of an archived project, or at a voided clinic (409)', async () => {
  const p = await mkDevice(t1, { clinic_id: NILE, project_id: P_NILE, status: 'planned', category: 'suction', brand: 'Durr', model: 'VS 300' });
  const sj = siteVisitJob(P_NILE, 3, 'check', [p]);
  ok(await decide(admin, await sendPlan(t1, sj), { decision: 'approve' }));
  const sv = await book(admin, sj, { people: [ids.t1] });
  sql(d, (y) => y.prepare('UPDATE projects SET archived=1 WHERE id=?').run(P_NILE));
  try {
    const r = await report(t1, sv);
    assert.deepEqual([r.status, r.json.error], [409, 'This project is archived. Ask the coordinator to restore it first.']);
  } finally { sql(d, (y) => y.prepare('UPDATE projects SET archived=0 WHERE id=?').run(P_NILE)); }
  assert.equal(visit(sv).status, 'booked');
  // a voided clinic
  const cl = await mkClinic(admin);
  const dv = await mkDevice(t1, { clinic_id: cl });
  const j = await mkCall(admin, { clinic_id: cl, device_ids: [dv], asks: ['x'] }); await take(t1, j);
  ok(await decide(admin, await sendPlan(t1, j), { decision: 'approve' }));
  const v = await book(admin, j, { people: [ids.t1] });
  const before = await photo(t1, cl, 'before'), afterP = await photo(t1, cl, 'after');
  sql(d, (y) => y.prepare('UPDATE inst_clinics SET voided_at=? WHERE id=?').run(new Date().toISOString(), cl));
  const r2 = await report(t1, v, { before: [before], after: [afterP], reader: admin });
  assert.deepEqual([r2.status, r2.json.error], [409, 'This clinic was removed — ask the coordinator.']);
});

test('fix round 2 N-2: with the Installation tools switched off for every department, a report is refused (403), even from the booked engineer', async () => {
  const x = await bookedJob();
  const deps = (await admin.req('GET', '/api/me')).json.departments, dep = (k) => deps.find((y) => y.key === k);
  const save = async (k, modules) => ok(await admin.req('PATCH', `/api/departments/${dep(k).id}`, { modules }));
  await save('reception', dep('reception').modules.filter((m) => m !== 'inst_intake'));
  await save('installation', dep('installation').modules.filter((m) => !['inst_jobs', 'inst_register'].includes(m)));
  try {
    const r = await t1.req('POST', `/api/inst/visits/${x.v}/report`, { no_sign_reason: 'doctor_absent' }, startKey());
    assert.deepEqual([r.status, r.json.error], [403, 'This tool is not switched on for your department.']);
    assert.equal(visit(x.v).status, 'booked');
  } finally {
    await save('installation', dep('installation').modules);
    await save('reception', dep('reception').modules);
  }
  ok(await report(t1, x.v)); // back on: the same report goes through
});

test('GET /api/inst/visits: mine for the next days; oversight and engineers only', async () => {
  const mine = ok(await t1.req('GET', `/api/inst/visits?mine=1&from=${TODAY}&to=${dayPlus(30)}`)).json.visits;
  assert.ok(mine.length >= 1 && mine.every((x) => x.people.some((p) => p.id === ids.t1)));
  assert.equal((await rec.req('GET', '/api/inst/visits')).status, 403);
});
