// Installation 1.6 Task 10: plans, approval, the live plan lines and the parts order (spec 4.4 inst_job_lines and inst_plans, 4.8, 5.3, 5.4,
// 6.4, 6.5, 9.2, 11.3 1.2 change 3, 12.4 risk 1, 14.6.4, 14.6.5, Appendix A; owner's answer: EITHER the CEO or the coordinator approves, exactly one
// decision counts, nobody approves a plan they wrote). Ruling F3: the parts order is sent as the engineer who wrote the plan; F30: through
// sendRequest, an ordinary Roots request (its 12 h reminder too). A version that is returned, declined or withdrawn never touches the live lines.
// Run: node --test tests/api/inst-plans.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startInst, crew, sql, row, idsOf, notes, mkDevice, mkCall, take, planFor, sendPlan, decide, dayPlus, uuid } from '../helpers/inst.mjs';

let d, c, ids, t1, t2, admin, ceo, rec, acc, INST, RECEPTION, ACCOUNTING, C1, INST_NAME;
const job = (id) => row(d, 'inst_jobs', id);
const plan = (id) => row(d, 'inst_plans', id);
const line = (id) => row(d, 'inst_job_lines', id);
const major = (uid, type, id) => sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0 AND entity_type=? AND entity_id=?').get(uid, type, id).n);
const deptId = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
const lineOf = (j, text) => sql(d, (x) => x.prepare(`SELECT * FROM inst_job_lines WHERE job_id=? AND text=? ORDER BY id DESC LIMIT 1`).get(j, text));
const dmy = (day) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const APPROVE = { decision: 'approve' };
// a repair call on a fresh device of Capital Dental, sent by `by`, taken by `taker` (none: still New)
async function newJob({ by, taker, urgency = 3, asks = ['The chair does not work'] } = {}) {
  const dev = await mkDevice(t1, { clinic_id: C1 });
  const j = await mkCall(by || admin, { clinic_id: C1, device_ids: [dev], asks, urgency });
  if (taker !== null) await take(taker || t1, j);
  return { j, dev };
}
const approved = async (who, pl) => { const r = await decide(who, pl, APPROVE); assert.equal(r.status, 200, r.text); return r; };

before(async () => {
  d = await startInst({ env: { SWEEP_MS: '200' } }); // the 12 h request reminder runs every 200 ms here
  c = await crew(d);
  ({ t1, t2, admin, ceo, rec, acc } = c);
  ids = await idsOf(c);
  INST = deptId('installation'); RECEPTION = deptId('reception'); ACCOUNTING = deptId('accounting');
  INST_NAME = sql(d, (x) => x.prepare('SELECT name FROM departments WHERE id=?').get(INST).name);
  C1 = sql(d, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Capital Dental'`).get().id);
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=Capital')).status, 200); // Reception may name a clinic it looked up
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('the approval race: coordinator and CEO at once — one 200, one 409 naming the first, one set of notifications', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j);
  assert.deepEqual([job(j).status, job(j).current_plan_id, job(j).approved_plan_id, plan(pl).status, plan(pl).version], ['awaiting_approval', pl, null, 'sent', 1]);
  // "Plan to approve": urgent to both approvers, never to its author
  for (const who of ['admin', 'ceo']) assert.equal(notes(d, ids[who], `Plan to approve: J-${j} · Capital Dental`).filter((n) => n.major === 1 && n.entity_type === 'inst_plan' && n.entity_id === pl).length, 1, who);
  assert.equal(notes(d, ids.t1, `Plan to approve: J-${j} · Capital Dental`).length, 0);
  const [a, b] = await Promise.all([decide(admin, pl, APPROVE), decide(ceo, pl, APPROVE)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const winner = a.status === 200 ? 'Coordinator' : 'Chief Executive';
  assert.match((a.status === 409 ? a : b).json.error, new RegExp(`^Already approved by ${winner} at \\d{2}:\\d{2} (AM|PM)\\.$`));
  assert.equal(major(ids.admin, 'inst_plan', pl) + major(ids.ceo, 'inst_plan', pl), 0);
  assert.equal(notes(d, ids.t1, `Plan approved: J-${j}`).length, 1);
  assert.deepEqual([plan(pl).status, plan(pl).decided_by, job(j).status, job(j).approved_plan_id], ['approved', a.status === 200 ? ids.admin : ids.ceo, 'approved', pl]);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE job_id=? AND action='plan_approved'`).get(j).n), 1);
});

test('the author cannot approve; a superseded version → "The plan changed — reload."', async () => {
  const { j: j2 } = await newJob({ taker: admin });
  const pl = await sendPlan(admin, j2);
  assert.equal(notes(d, ids.admin, `Plan to approve: J-${j2} · Capital Dental`).length, 0, 'the author is not asked');
  assert.equal(major(ids.ceo, 'inst_plan', pl), 1);
  assert.deepEqual([(await decide(admin, pl, APPROVE)).status, (await decide(admin, pl, APPROVE)).json.error], [403, 'You cannot approve your own plan.']);
  assert.equal((await decide(admin, pl, { decision: 'return', note: 'x' })).status, 403);
  const v2 = await sendPlan(admin, j2, { fix: 'v2' });
  assert.deepEqual([plan(pl).status, plan(v2).status, plan(v2).version, job(j2).current_plan_id, job(j2).status], ['superseded', 'sent', 2, v2, 'awaiting_approval']);
  assert.deepEqual([major(ids.ceo, 'inst_plan', pl), major(ids.ceo, 'inst_plan', v2)], [0, 1], 'the old version\'s alert is gone, the new one is there');
  const r = await decide(ceo, pl, APPROVE);
  assert.deepEqual([r.status, r.json.error], [409, 'The plan changed — reload.']);
  // engineers never decide
  assert.deepEqual([(await decide(t2, v2, APPROVE)).status, (await decide(t2, v2, APPROVE)).json.error], [403, 'Only the coordinator or CEO can do this.']);
  assert.equal(plan(v2).status, 'sent');
});

test('a CEO approval never books: the coordinator has exactly one unread urgent "Book the visit: J-n"', async () => {
  const { j: j3 } = await newJob();
  const pl = await sendPlan(t1, j3); await approved(ceo, pl);
  assert.equal(job(j3).status, 'approved');
  const rows = notes(d, ids.admin, `Book the visit: J-${j3}`).filter((n) => n.read === 0 && n.major === 1);
  assert.equal(rows.length, 1); assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_visits WHERE job_id=?').get(j3).n), 0);
  assert.deepEqual([rows[0].entity_type, rows[0].entity_id], ['inst_book', pl]);
  assert.match(rows[0].body, /^Suggested: \w{3} \d{1,2} \w{3} 10:00–12:00 · Tarek$/);
  assert.equal(notes(d, ids.ceo, `Book the visit: J-${j3}`).length, 0, 'the CEO is never asked to book');
  // the coordinator's "Approve and book" arrives with visits (Task 11); the CEO never books
  const { j: jb } = await newJob(); const pb = await sendPlan(t1, jb);
  const book = { date: dayPlus(1), time_from: '10:00', time_to: '12:00', people: [ids.t1], note: '' };
  assert.deepEqual([(await decide(admin, pb, { ...APPROVE, book })).status, (await decide(admin, pb, { ...APPROVE, book })).json.error], [400, 'Booking arrives with visits.']);
  assert.equal((await decide(ceo, pb, { ...APPROVE, book })).json.error, 'Only the coordinator books the visit.');
  assert.equal(plan(pb).status, 'sent');
  // the coordinator's "Approve only": Approved — to book, and nobody else is asked to book
  await approved(admin, pb);
  assert.deepEqual([job(jb).status, notes(d, ids.admin, `Book the visit: J-${jb}`).length, notes(d, ids.ceo, `Book the visit: J-${jb}`).length], ['approved', 0, 0]);
});

test('devices changed after sending → 409 devices_changed; nothing approved', async () => {
  const { j: j4 } = await newJob();
  const pl = await sendPlan(t1, j4); sql(d, (x) => x.prepare(`UPDATE inst_job_devices SET removed_at=? WHERE job_id=?`).run(new Date().toISOString(), j4));
  const r = await decide(admin, pl, APPROVE);
  assert.deepEqual([r.status, r.json.code, r.json.error], [409, 'devices_changed', 'The devices on this job changed — the engineer must send the plan again.']);
  assert.equal(plan(pl).status, 'sent');
  assert.deepEqual([job(j4).status, job(j4).approved_plan_id], ['awaiting_approval', null]);
  const card = (await ceo.req('GET', `/api/inst/jobs/${j4}`)).json.card;
  assert.equal(card.checks.devices_changed, true, 'the card says so before anyone taps Approve');
  // sent again (with the devices as they are now) it can be approved
  const again = await sendPlan(t1, j4);
  await approved(admin, again);
  assert.deepEqual([plan(pl).status, job(j4).approved_plan_id], ['superseded', again]);
});

test('the three ticks: warranty status changed, warranty edited since the last approval, agent only', async () => {
  const { j, dev } = await newJob();
  // agent_only manufacturer warranty on the device, cover 'chargeable'
  const w = await t1.req('POST', `/api/inst/devices/${dev}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: dayPlus(-30), end_date: dayPlus(400), agent_only: 1, provider: 'Planmeca Egypt' });
  assert.equal(w.status, 200, w.text);
  const pl = await sendPlan(t1, j, { cover: 'chargeable', price_note: 'About 1,500 EGP', price_agreed: 0 });
  assert.match(JSON.parse(plan(pl).warranty_snapshot)[0].word, /^In warranty — \d+ months left$/);
  assert.equal((await decide(admin, pl, APPROVE)).json.code, 'agent_only');
  // edit the warranty (PATCH) after sending → warranty_edited; change its end into the window → warranty_changed
  const wr = row(d, 'inst_warranties', w.json.id);
  const p = await t1.req('PATCH', `/api/inst/warranties/${wr.id}`, { base_updated_at: wr.updated_at, end_date: dayPlus(10) });
  assert.equal(p.status, 200, p.text);
  const card = (await admin.req('GET', `/api/inst/jobs/${j}`)).json.card;
  assert.deepEqual([card.checks.warranty_changes.length, card.checks.warranty_edits.length, card.checks.agent_only.length], [1, 1, 1]);
  const r1 = await decide(admin, pl, APPROVE);
  assert.deepEqual([r1.status, r1.json.code], [409, 'warranty_changed']);
  assert.match(r1.json.changes[0], new RegExp(`^D-${dev}: In warranty — \\d+ months left → Ends in 10 days$`));
  const r2 = await decide(admin, pl, { ...APPROVE, warranty_changed_ack: true });
  assert.deepEqual([r2.status, r2.json.code], [409, 'warranty_edited']);
  assert.match(r2.json.edits[0].text, new RegExp(`^D-${dev}: Warranty edited today by Tarek \\(Installation\\): End \\d{2}/\\d{2}/\\d{4} → ${dmy(dayPlus(10))}$`));
  const r3 = await decide(admin, pl, { ...APPROVE, warranty_changed_ack: true, warranty_edits_ack: true });
  assert.deepEqual([r3.status, r3.json.code], [409, 'agent_only']);
  assert.equal(plan(pl).status, 'sent', 'every refused tick rolled the approval back');
  const ok = await decide(admin, pl, { decision: 'approve', agent_only_ack: true, warranty_edits_ack: true, warranty_changed_ack: true });
  assert.equal(ok.status, 200);
  assert.deepEqual([plan(pl).warranty_changed_ack, plan(pl).warranty_edits_ack, plan(pl).agent_only_ack], [1, 1, 1]);
  // after this approval the edit is old news: a change to the plan needs no "edited" tick (and agent only is still there)
  const ch = await sendPlan(t1, j, { cover: 'agent_warranty_agent' });
  assert.equal((await decide(ceo, ch, APPROVE)).status, 200);
});

let j5;
test('a change that is returned, declined or withdrawn leaves every live line and answer exactly as approved; an approved change applies them in the same transaction', async () => {
  ({ j: j5 } = await newJob());
  const pl = await sendPlan(t1, j5);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_lines WHERE job_id=? AND kind<>'ask'`).get(j5).n), 0, 'sending writes no live line');
  await decide(ceo, pl, APPROVE);
  const live = () => sql(d, (x) => x.prepare('SELECT id, kind, text, qty, state, plan_answer, plan_note FROM inst_job_lines WHERE job_id=? ORDER BY id').all(j5));
  const approvedLines = live();
  assert.deepEqual(approvedLines.map((l) => [l.kind, l.text, l.state, l.plan_answer]), [['ask', 'The chair does not work', '', 'will_do'], ['tool', 'Torque wrench', 'needed', null],
    ['part', 'Door seal', 'to_order', null], ['paper', 'Warranty card copy', 'to_prepare', null]]);
  for (const how of ['return', 'decline', 'withdraw']) {
    const ch = await sendPlan(t1, j5, { addPart: 'RO cartridge', answer: 'later' });
    assert.equal(job(j5).status, 'approved', 'a change never moves the job');
    assert.ok((await t1.req('GET', `/api/inst/jobs/${j5}`)).json.tags.includes('Plan change waiting for approval'));
    if (how === 'withdraw') assert.equal((await t1.req('POST', `/api/inst/plans/${ch}/withdraw`)).status, 200); else assert.equal((await decide(admin, ch, { decision: how, note: 'n' })).status, 200);
    assert.deepEqual(live(), approvedLines, how); assert.equal(job(j5).approved_plan_id, pl);
    assert.deepEqual([job(j5).status, job(j5).current_plan_id, plan(ch).status], ['approved', pl, how === 'withdraw' ? 'withdrawn' : how === 'return' ? 'returned' : 'declined'], how);
    assert.equal(major(ids.admin, 'inst_plan', ch) + major(ids.ceo, 'inst_plan', ch), 0, how);
  }
  const ch = await sendPlan(t1, j5, { addPart: 'RO cartridge', answer: 'later' }); await decide(admin, ch, { decision: 'approve' });
  assert.ok(live().some((l) => l.text === 'RO cartridge' && l.state === 'to_order'));
  assert.ok(live().filter((l) => l.kind === 'ask').every((l) => l.plan_answer === 'later'));
  assert.deepEqual(live().filter((l) => l.kind !== 'ask').map((l) => l.id).slice(0, 3), approvedLines.slice(1).map((l) => l.id), 'the lines it kept are the same rows');
  assert.equal(lineOf(j5, 'RO cartridge').plan_id, ch);
});

test('declining a change keeps the job and its status; only declining the first plan ends the job', async () => {
  // change declined → status unchanged
  const { j } = await newJob();
  const pl = await sendPlan(t1, j); await approved(admin, pl);
  const ch = await sendPlan(t1, j, { visits_needed: 2 });
  assert.equal((await decide(ceo, ch, { decision: 'decline', note: 'One visit is enough' })).status, 200);
  assert.deepEqual([job(j).status, job(j).approved_plan_id, plan(ch).status, plan(ch).decision_note], ['approved', pl, 'declined', 'One visit is enough']);
  // first plan declined → 'declined' and sender told (a call Reception sent: the caller reads only "What to tell the doctor")
  const dev = await mkDevice(t1, { clinic_id: C1 });
  const jr = await mkCall(rec, { clinic_id: C1, device_ids: [dev], asks: ['The compressor is loud'] });
  await take(t1, jr);
  const first = await sendPlan(t1, jr);
  const r = await decide(ceo, first, { decision: 'decline', note: 'The agent must do it, not us', sender_note: 'Please call the agent: 0100 000 0000' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([job(jr).status, plan(first).status, job(jr).sender_note], ['declined', 'declined', 'Please call the agent: 0100 000 0000']);
  const author = notes(d, ids.t1, `Plan declined: J-${jr}`);
  assert.deepEqual([author.length, author[0].major, author[0].body], [1, null, 'The agent must do it, not us']);
  const sender = notes(d, ids.rec, `Call declined: J-${jr}`);
  assert.equal(sender.length, 1); assert.equal(sender[0].body, 'Please call the agent: 0100 000 0000', 'the reason stays inside Installation');
  assert.ok(!JSON.stringify((await rec.req('GET', `/api/inst/jobs/${jr}`)).json).includes('The agent must do it'), 'Reception never reads the decline reason');
  // a decline needs its reason
  const { j: jn } = await newJob(); const pn = await sendPlan(t1, jn);
  assert.equal((await decide(admin, pn, { decision: 'decline' })).json.error, 'Say why the plan is declined.');
});

test('return: the author gets an urgent "Plan returned: J-n" (every engineer when the author is inactive)', async () => {
  const { j: j8 } = await newJob(); const { j: j9 } = await newJob({ taker: t2 });
  const pl = await sendPlan(t1, j8);
  assert.equal((await decide(admin, pl, { decision: 'return' })).json.error, 'Write a note for the engineer.');
  await decide(admin, pl, { decision: 'return', note: 'Add the RO cartridge' });
  assert.equal(job(j8).status, 'returned'); const n = notes(d, ids.t1, `Plan returned: J-${j8}`)[0];
  assert.deepEqual([n.major, n.body], [1, 'Add the RO cartridge']);
  assert.deepEqual([n.entity_type, n.entity_id], ['inst_plan', pl]);
  assert.equal(major(ids.ceo, 'inst_plan', pl), 0, 'the other approver\'s alert is gone');
  const second = await decide(admin, pl, { decision: 'return' });
  assert.equal(second.status, 409); assert.match(second.json.error, /^Already returned by Coordinator at \d{2}:\d{2} (AM|PM)\.$/);
  // version 2 after a return: the job waits again
  const v2 = await sendPlan(t1, j8, { addPart: 'RO cartridge' });
  assert.deepEqual([job(j8).status, plan(v2).version, plan(pl).status], ['awaiting_approval', 2, 'returned']);
  const pl2 = await sendPlan(t2, j9); sql(d, (x) => x.prepare('UPDATE users SET active=0 WHERE id=?').run(ids.t2));
  try {
    await decide(admin, pl2, { decision: 'return', note: 'x' }); assert.equal(notes(d, ids.t1, `Plan returned: J-${j9}`).length, 1);
  } finally { sql(d, (x) => x.prepare('UPDATE users SET active=1 WHERE id=?').run(ids.t2)); }
});

test('every ask must be answered; a quantity must be > 0, ≤ 1e7, at most 3 decimals; units from the list', async () => {
  const { j: j6 } = await newJob();
  const base = await planFor(t1, j6);
  const planBody = (over = {}) => {
    const { qty, ...rest } = over;
    return { ...base, ...(qty !== undefined ? { lines: base.lines.map((l) => (l.kind === 'tool' ? { ...l, qty } : l)) } : {}), ...rest };
  };
  const err = async (b) => (await t1.req('POST', `/api/inst/jobs/${j6}/plans`, b)).json.error;
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j6}/plans`, planBody({ asks: [] }))).json.error, 'Answer every request of the doctor.');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j6}/plans`, planBody({ qty: 0.0001 }))).json.error, 'Quantities are above 0, at most 10,000,000, with up to 3 decimals.');
  for (const qty of [0, -1, 10000001, '1e3', 'two', null]) assert.equal(await err(planBody({ qty })), 'Quantities are above 0, at most 10,000,000, with up to 3 decimals.', String(qty));
  const part = (o) => ({ lines: base.lines.map((l) => (l.kind === 'part' ? { ...l, ...o } : l)) });
  assert.equal(await err(planBody(part({ unit: 'bucket' }))), 'Choose a unit from the list.');
  assert.equal(await err(planBody(part({ source: 'shop' }))), 'Choose where each part comes from.');
  assert.equal(await err(planBody({ lines: base.lines.map((l) => (l.kind === 'paper' ? { ...l, source: 'maybe' } : l)) })), 'Choose "we have it" or "office to prepare" for each paper.');
  assert.equal(await err(planBody({ lines: [...base.lines, { kind: 'drill', text: 'x' }] })), 'Choose tools, parts or papers.');
  assert.equal(await err(planBody({ lines: [...base.lines, { kind: 'tool', text: '  ', qty: 1 }] })), 'Name every tool, part and paper.');
  assert.equal(await err(planBody({ asks: base.asks.map((a) => ({ ...a, plan_answer: 'cannot', plan_note: '' })) })), 'Say why for each request that cannot be done now.');
  assert.equal(await err(planBody({ asks: base.asks.map((a) => ({ ...a, plan_answer: 'maybe' })) })), 'Answer every request of the doctor.');
  assert.equal(await err(planBody({ visits_needed: 6 })), 'The number of visits is 1 to 5.');
  assert.equal(await err(planBody({ outcome: 'installed' })), 'Choose the expected outcome from the list.');
  assert.equal(await err(planBody({ cover: 'free' })), 'Choose who pays from the list.');
  assert.equal(await err(planBody({ people: [ids.acc] })), 'Choose engineers of Installation.');
  assert.equal(await err(planBody({ people: [] })), 'Choose who should go.');
  assert.equal(await err(planBody({ visit_date: '2026-02-30' })), 'Visit date must be a real date (YYYY-MM-DD).');
  assert.equal(await err(planBody({ time_from: '12:00', time_to: '10:00' })), 'The visit ends before it starts.');
  assert.equal(await err(planBody({ found: '', fix: '' })), 'Write what you found and the fix.');
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_plans WHERE job_id=?').get(j6).n), 0, 'nothing was written');
  // only the checker (or oversight) writes the first plan
  assert.deepEqual([(await t2.req('POST', `/api/inst/jobs/${j6}/plans`, planBody())).status, (await t2.req('POST', `/api/inst/jobs/${j6}/plans`, planBody())).json.error], [403, 'Only the engineer checking this job can write its plan.']);
  // up to 3 decimals and a unit from the list are fine; Arabic-Indic digits are read as Western
  const okId = await sendPlan(t1, j6, { lines: base.lines.map((l) => (l.kind === 'tool' ? { ...l, qty: 2.125, unit: 'm' } : l.kind === 'part' ? { ...l, qty: '٣' } : l)) });
  assert.deepEqual(JSON.parse(plan(okId).lines_snapshot).map((l) => [l.kind, l.qty, l.unit]), [['tool', 2.125, 'm'], ['part', 3, 'piece'], ['paper', null, null]]);
  // a job still New has no checker yet
  const { j: jNew } = await newJob({ taker: null });
  const r = await t1.req('POST', `/api/inst/jobs/${jNew}/plans`, { ...base, base_plan_id: null });
  assert.deepEqual([r.status, r.json.error], [409, 'Take the job first.']);
});

test('a plan arriving with a stale base while another version waits → 409 "Another version of this plan is waiting for approval."', async () => {
  const { j: j10 } = await newJob();
  const first = await sendPlan(t1, j10);
  const r = await t1.req('POST', `/api/inst/jobs/${j10}/plans`, await planFor(t1, j10, { base_plan_id: null }));
  assert.deepEqual([r.status, r.json.error], [409, 'Another version of this plan is waiting for approval.']);
  assert.equal(plan(first).status, 'sent');
  // the same item sent twice (a lost answer, a retry) is one version
  const key = uuid(), body = await planFor(t1, j10, { fix: 'retry' });
  const [x, y] = [await t1.req('POST', `/api/inst/jobs/${j10}/plans`, body, { headers: { 'idempotency-key': key } }), await t1.req('POST', `/api/inst/jobs/${j10}/plans`, body, { headers: { 'idempotency-key': key } })];
  assert.deepEqual([x.status, y.status, x.json.id === y.json.id], [200, 200, true]);
  assert.equal(sql(d, (q) => q.prepare('SELECT COUNT(*) n FROM inst_plans WHERE job_id=?').get(j10).n), 2);
});

test('with "Site visits need approval" off, a repair plan still waits for approval', async () => {
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '0' })).status, 200);
  try {
    const { j: j7 } = await newJob();
    await sendPlan(t1, j7); assert.equal(job(j7).status, 'awaiting_approval');
    // a site visit (Task 13 makes them; here one row by hand) skips approval: "No approval needed (Setup, set by … on …)", and the coordinator books
    const t = new Date().toISOString();
    const sv = sql(d, (x) => Number(x.prepare(`INSERT INTO inst_jobs (kind,origin,clinic_id,site_mode,title,status,status_at,urgency,taken_by,taken_at,created_at,updated_at)
      VALUES ('site_visit','site_visit',?,'check','Site visit 1 — Capital Dental','checking',?,3,?,?,?,?)`).run(C1, t, ids.t1, t, t, t).lastInsertRowid));
    const pl = await sendPlan(t1, sv);
    assert.deepEqual([plan(pl).status, plan(pl).approval_mode, plan(pl).decided_by, plan(pl).decision_note], ['approved', 'not_needed', null, `No approval needed (Setup, set by Coordinator on ${dmy(dayPlus(0))})`]);
    assert.deepEqual([job(sv).status, job(sv).approved_plan_id], ['approved', pl]);
    assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_lines WHERE job_id=? AND kind<>'ask'`).get(sv).n), 3, 'its lines are live at once');
    const book = notes(d, ids.admin, `Book the visit: J-${sv}`);
    assert.deepEqual([book.length, book[0].major, book[0].entity_type, book[0].entity_id], [1, 1, 'inst_book', pl]);
    assert.equal(notes(d, ids.ceo, `Plan to approve: J-${sv} · Capital Dental`).length, 0, 'nobody is asked to approve');
    assert.equal((await t1.req('GET', `/api/inst/jobs/${sv}`)).json.plans[0].approval_line, `No approval needed (Setup, set by Coordinator on ${dmy(dayPlus(0))})`);
  } finally { await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '1' }); }
});

test('withdraw: the first plan goes back to checking; only its author, only while it waits', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j);
  assert.equal((await t2.req('POST', `/api/inst/plans/${pl}/withdraw`)).json.error, 'Only the engineer who wrote this plan can withdraw it.');
  assert.equal((await t1.req('POST', `/api/inst/plans/${pl}/withdraw`)).status, 200);
  assert.deepEqual([plan(pl).status, job(j).status, major(ids.admin, 'inst_plan', pl)], ['withdrawn', 'checking', 0]);
  const again = await t1.req('POST', `/api/inst/plans/${pl}/withdraw`);
  assert.deepEqual([again.status, again.json.error], [409, 'Only a plan waiting for approval can be withdrawn.']);
  assert.equal((await decide(admin, pl, APPROVE)).json.error, 'The plan changed — reload.');
});

test('solved by phone: approval closes the job as "Done — solved by phone"', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j, { no_visit: true, visit_date: null, time_from: null, time_to: null, people: [], lines: [], fix: 'Told the nurse to reset the breaker' });
  assert.deepEqual([plan(pl).no_visit, plan(pl).visit_date], [1, null]);
  await approved(ceo, pl);
  const g = (await t1.req('GET', `/api/inst/jobs/${j}`)).json.job;
  assert.deepEqual([g.status, g.status_word], ['done', 'Done — solved by phone']);
  assert.equal(notes(d, ids.admin, `Book the visit: J-${j}`).length, 0, 'nothing to book');
});

let stoppedJob, part;
test('logistics need no approval; "Not available" needs a reason and alerts the author and the coordinator (urgent when Clinic stopped)', async () => {
  ({ j: stoppedJob } = await newJob({ urgency: 5 }));
  const pl = await sendPlan(t1, stoppedJob, { addPart: 'RO cartridge' }); await approved(admin, pl);
  part = lineOf(stoppedJob, 'RO cartridge').id;
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${part}`, { qty: 2 })).json.error, 'Anything that changes the approved plan needs a new plan version.');
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'packed' })).json.error, 'Choose a state from the list.');
  assert.equal((await acc.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'ordered' })).status, 403);
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'unavailable' })).json.error, 'Say why it is not available.');
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'unavailable', state_note: 'Discontinued' })).status, 200);
  assert.equal(notes(d, ids.admin, `Part not available: J-${stoppedJob} · RO cartridge`)[0].major, 1);
  assert.deepEqual([line(part).state, line(part).state_note], ['unavailable', 'Discontinued']);
  assert.equal(notes(d, ids.t1, `Part not available: J-${stoppedJob} · RO cartridge`).length, 0, 'not told about his own tick');
  const ev = sql(d, (x) => x.prepare(`SELECT note FROM inst_job_events WHERE job_id=? AND action='line_state' ORDER BY id DESC LIMIT 1`).get(stoppedJob));
  assert.equal(ev.note, 'RO cartridge: To order → Not available · Discontinued');
  // in hand: the urgent alert is cleared for everyone
  assert.equal((await admin.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'in_hand', supplier: 'Nile Medical', expected_date: dayPlus(2) })).status, 200);
  assert.deepEqual([line(part).state, line(part).supplier, line(part).expected_date, major(ids.admin, 'inst_line', part)], ['in_hand', 'Nile Medical', dayPlus(2), 0]);
  // a tool is packed, a paper made ready: no approval, a history line each
  const tool = lineOf(stoppedJob, 'Torque wrench').id, paper = lineOf(stoppedJob, 'Warranty card copy').id;
  assert.equal((await t2.req('PATCH', `/api/inst/job-lines/${tool}`, { state: 'packed' })).status, 200);
  assert.equal((await t2.req('PATCH', `/api/inst/job-lines/${paper}`, { state: 'ready' })).status, 200);
  assert.deepEqual([line(tool).state, line(paper).state, job(stoppedJob).approved_plan_id], ['packed', 'ready', pl]);
  // the requests of the doctor are not logistics
  const ask = sql(d, (x) => x.prepare(`SELECT id FROM inst_job_lines WHERE job_id=? AND kind='ask'`).get(stoppedJob).id);
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${ask}`, { state: 'ready' })).json.error, 'Only tools, parts and papers have a state.');
  // on a job that is not "Clinic stopped" the alert is normal
  const { j } = await newJob(); const p2 = await sendPlan(t1, j); await approved(admin, p2);
  await t1.req('PATCH', `/api/inst/job-lines/${lineOf(j, 'Door seal').id}`, { state: 'unavailable', state_note: 'Out of stock' });
  assert.equal(notes(d, ids.admin, `Part not available: J-${j} · Door seal`)[0].major, null);
});

test('parts order: one ordinary Roots request to Admin & Reception, lines "to order" with the request id; the 1.2 request tests stay green', async () => {
  const part5 = lineOf(j5, 'RO cartridge').id;
  const r = await t1.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [part5] });
  assert.equal(r.status, 200, r.text);
  const req = sql(d, (x) => x.prepare('SELECT * FROM requests WHERE id=?').get(r.json.request_id));
  assert.equal(req.to_department_id, RECEPTION); assert.equal(req.title, `Parts for J-${j5} (Capital Dental): 1 item`);
  assert.equal(line(part5).request_id, req.id);
  assert.deepEqual([req.from_department_id, req.created_by, req.status, req.details, req.project_id], [INST, ids.t1, 'open', 'RO cartridge · 1 piece', null]);
  assert.equal(line(part5).state, 'to_order');
  // the ordinary request's alerts: Reception's people urgent (as any request)
  assert.ok(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM notifications n JOIN users u ON u.id=n.user_id WHERE n.entity_type='request' AND n.entity_id=? AND n.major=1 AND u.department_id=?`).get(req.id, RECEPTION).n) >= 1);
  assert.equal(notes(d, ids.admin, `Request from ${INST_NAME}: ${req.title}`).length, 1);
  // ordered twice: refused; not a part of this job: refused
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [part5] })).json.error, 'Choose parts of this job that are not ordered yet.');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [part] })).json.error, 'Choose parts of this job that are not ordered yet.');
  // F3: the coordinator presses it, the request is still the plan's author's; two parts, with part number and device
  const seal = lineOf(j5, 'Door seal');
  const dev = sql(d, (x) => x.prepare('SELECT device_id FROM inst_job_devices WHERE job_id=?').get(j5).device_id);
  sql(d, (x) => x.prepare('UPDATE inst_job_lines SET device_id=? WHERE id=?').run(dev, seal.id));
  // Appendix A: the parts order follows the setting, so Accounting can take it over
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(ACCOUNTING) })).status, 200);
  try {
    const sp = await sendPlan(t1, j5, { addPart: 'Valve' }); await approved(ceo, sp);
    const r2 = await admin.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [seal.id, lineOf(j5, 'Valve').id] });
    assert.equal(r2.status, 200, r2.text);
    const req2 = sql(d, (x) => x.prepare('SELECT * FROM requests WHERE id=?').get(r2.json.request_id));
    assert.deepEqual([req2.to_department_id, req2.created_by, req2.title, req2.details], [ACCOUNTING, ids.t1, `Parts for J-${j5} (Capital Dental): 2 items`, `Door seal · DS-1 · 1 piece · for D-${dev}\nValve · 1 piece`]);
  } finally { await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(RECEPTION) }); }
  // the 12 h reminder treats it as any request
  sql(d, (x) => x.prepare('UPDATE requests SET created_at=? WHERE id=?').run(new Date(Date.now() - 13 * 3600e3).toISOString(), req.id));
  const end = Date.now() + 8000;
  while (!notes(d, ids.admin, `No answer for 12 hours: ${req.title}`).length && Date.now() < end) await new Promise((res) => setTimeout(res, 50));
  assert.equal(notes(d, ids.admin, `No answer for 12 hours: ${req.title}`)[0].major, 1);
  // nobody outside Installation and oversight orders
  assert.equal((await acc.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [part5] })).status, 403);
});

test('the approval card: the words of the change, who else opened it, the gold rule data; Reception never reads a plan', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j); await approved(admin, pl);
  const base = await planFor(t1, j);
  const lines = base.lines.filter((l) => l.kind !== 'tool').map((l) => (l.text === 'Door seal' ? { ...l, qty: 2 } : l));
  const ch = await sendPlan(t1, j, { lines: [...lines, { kind: 'part', text: 'RO cartridge', qty: 1, unit: 'piece', source: 'stock' }], cover: 'mkroots_warranty' });
  await admin.req('GET', `/api/inst/jobs/${j}`); // the coordinator opened it
  const g = (await ceo.req('GET', `/api/inst/jobs/${j}`)).json;
  assert.equal(g.card.plan_id, ch);
  assert.deepEqual(g.card.changes, ['Added: 1 part', 'Removed: 1 tool', 'Quantity up: Door seal 1 → 2', 'Who pays: Not known yet → MK Roots warranty']);
  assert.deepEqual(g.card.also_opened.map((o) => o.name), ['Coordinator']);
  assert.equal(g.card.parts_word, 'Parts: 0 of 2 in hand (Door seal — to order)');
  assert.equal(g.card.can_approve, true);
  // the author sees no card; an engineer never does
  assert.equal((await t1.req('GET', `/api/inst/jobs/${j}`)).json.card, null);
  assert.equal((await t2.req('GET', `/api/inst/jobs/${j}`)).json.card, null);
  await approved(ceo, ch);
  // the other approver now reads who decided
  const after1 = (await admin.req('GET', `/api/inst/jobs/${j}`)).json;
  assert.equal(after1.card, null);
  assert.match(after1.decided_line, /^Already approved by Chief Executive at \d{2}:\d{2} (AM|PM)$/);
  // Reception's view of a call it sent carries no plan, price or line (3.3)
  const dev = await mkDevice(t1, { clinic_id: C1 });
  const jr = await mkCall(rec, { clinic_id: C1, device_ids: [dev], asks: ['Leaking'] }); await take(t1, jr);
  const pr = await sendPlan(t1, jr, { cover: 'chargeable', price_note: 'Secret price 900' }); await approved(admin, pr);
  const view = (await rec.req('GET', `/api/inst/jobs/${jr}`)).json;
  assert.equal(view.view, 'call');
  for (const k of ['plans', 'lines', 'card', 'plan_state']) assert.equal(view[k], undefined, k);
  assert.ok(!JSON.stringify(view).includes('Secret price'));
  assert.equal(notes(d, ids.rec, `Plan approved: J-${jr}`)[0].body, 'Approved — to book');
});

// ---- fix round 1 (task-10-review.md)
test('fix round 1 M3: "Already approved by …" carries the date once it is not today', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j); await approved(ceo, pl);
  sql(d, (x) => x.prepare('UPDATE inst_plans SET decided_at=? WHERE id=?').run(new Date(Date.now() - 3 * 864e5).toISOString(), pl));
  const day = dmy(dayPlus(-3));
  assert.equal((await admin.req('GET', `/api/inst/jobs/${j}`)).json.decided_line.startsWith(`Already approved by Chief Executive at ${day} `), true);
  assert.match((await admin.req('GET', `/api/inst/jobs/${j}`)).json.decided_line, /\d{2}\/\d{2}\/\d{4} \d{2}:\d{2} (AM|PM)$/);
  const again = await decide(admin, pl, APPROVE);
  assert.match(again.json.error, new RegExp(`^Already approved by Chief Executive at ${day.replace(/\//g, '\\/')} \\d{2}:\\d{2} (AM|PM)\\.$`));
});

test('fix round 1 M6: a decision or a parts order sent twice with one item key is one decision, one request', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j, { addPart: 'Filter' });
  const key = { headers: { 'idempotency-key': uuid() } };
  const a = await admin.req('POST', `/api/inst/plans/${pl}/decide`, APPROVE, key), b = await admin.req('POST', `/api/inst/plans/${pl}/decide`, APPROVE, key);
  assert.deepEqual([a.status, b.status, b.json], [200, 200, a.json], 'the retry gets the first answer, not "Already approved by" yourself');
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE job_id=? AND action='plan_approved'`).get(j).n), 1);
  const filter = lineOf(j, 'Filter').id, okey = { headers: { 'idempotency-key': uuid() } };
  const o1 = await t1.req('POST', `/api/inst/jobs/${j}/order-request`, { line_ids: [filter] }, okey), o2 = await t1.req('POST', `/api/inst/jobs/${j}/order-request`, { line_ids: [filter] }, okey);
  assert.deepEqual([o1.status, o2.status, o2.json.request_id], [200, 200, o1.json.request_id]);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM requests WHERE title=?`).get(`Parts for J-${j} (Capital Dental): 1 item`).n), 1);
});

test('fix round 1 M7: only a real booking asks to book; 0, "1" and null approve only', async () => {
  for (const book of [0, '1', null]) {
    const { j } = await newJob(); const pl = await sendPlan(t1, j);
    const r = await decide(admin, pl, { ...APPROVE, book });
    assert.equal(r.status, 200, `${JSON.stringify(book)}: ${r.text}`);
    assert.equal(job(j).status, 'approved');
  }
});

test('fix round 1 M1: with Installation\'s Requests tool off, no order button and a plain 403 naming the tool', async () => {
  const { j } = await newJob(); const pl = await sendPlan(t1, j); await approved(admin, pl);
  const mods = sql(d, (x) => x.prepare('SELECT modules FROM departments WHERE id=?').get(INST).modules);
  sql(d, (x) => x.prepare('UPDATE departments SET modules=? WHERE id=?').run(mods.split(',').filter((m) => m !== 'requests').join(','), INST));
  try {
    assert.equal((await t1.req('GET', `/api/inst/jobs/${j}`)).json.can.order, false);
    const r = await t1.req('POST', `/api/inst/jobs/${j}/order-request`, { line_ids: [lineOf(j, 'Door seal').id] });
    assert.deepEqual([r.status, r.json.error], [403, 'Switch on Requests for Installation in Setup to order parts.']);
  } finally { sql(d, (x) => x.prepare('UPDATE departments SET modules=? WHERE id=?').run(mods, INST)); }
  assert.equal((await t1.req('GET', `/api/inst/jobs/${j}`)).json.can.order, true);
});

test('fix round 1 M2: a newly approved version clears the "Not available" alert of a line it keeps and starts that line again', async () => {
  const { j } = await newJob({ urgency: 5 });
  const pl = await sendPlan(t1, j); await approved(admin, pl);
  const seal = lineOf(j, 'Door seal').id;
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${seal}`, { state: 'unavailable', state_note: 'Discontinued' })).status, 200);
  assert.equal(major(ids.admin, 'inst_line', seal), 1);
  const ch = await sendPlan(t1, j, { addPart: 'Door seal (new model)' }); await approved(ceo, ch);
  assert.deepEqual([line(seal).state, line(seal).state_note, major(ids.admin, 'inst_line', seal)], ['to_order', '', 0]);
});

test('fix round 1 M5: cancelling a job withdraws its waiting plan and clears its alerts', async () => {
  const { j } = await newJob();
  const pl = await sendPlan(t1, j); await approved(admin, pl);
  const ch = await sendPlan(t1, j, { addPart: 'Pump' });
  assert.equal(major(ids.ceo, 'inst_plan', ch), 1);
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j}/cancel`, { reason: 'The clinic closed' })).status, 200);
  assert.deepEqual([plan(ch).status, plan(ch).decision_note, major(ids.ceo, 'inst_plan', ch)], ['withdrawn', 'Job cancelled', 0]);
  const g = (await t1.req('GET', `/api/inst/jobs/${j}`)).json;
  assert.deepEqual([g.tags.includes('Plan change waiting for approval'), g.plan_state.waiting_plan_id], [false, null]);
  assert.equal((await decide(ceo, ch, APPROVE)).json.error, 'The plan changed — reload.');
});
