// Installation 1.6 test helpers (Task 3). Every Installation test file starts a QA server through startInst(), signs people in through
// crew(), and reads the database only through sql() / row() / notes(): never to assert behaviour the API should show.
import crypto from 'node:crypto';
import { startDemo } from './demo-server.mjs';
import { as } from './client.mjs';
import { withDb } from './db.mjs';
import { signoffSummary, statementText, handoverDisplay } from '../../public/js/inst-summary.js';

// a 600x200 PNG: the shape of the page's typed-name signature, which is all the server accepts (moved here from tests/tools/compat-1-1.mjs)
export const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';

// A --demo server with the Installation demo switch and the QA switch (scheduler off, test routes on).
export const startInst = (o = {}) => startDemo({ args: ['--demo', '--inst-demo'], ...o, env: { DENTFLOW_QA: '1', ...(o.env || {}) } });

// Everybody a test signs in as. t1 and t2 (the two Installation engineers) exist once Task 5 seeds them; until then they are null.
export async function crew(demo) {
  // only "no such account yet" (a 401 sign-in) gives null; a lock (429), a server error or anything else is thrown
  const who = async (k) => { try { return await as(demo, k); } catch (e) { if (/failed: 401\b/.test(String(e && e.message))) return null; throw e; } };
  return { admin: await as(demo, 'admin'), ceo: await as(demo, 'ceo'), mona: await as(demo, 'ilead'), t1: await who('ieng1'), t2: await who('ieng2'),
    rec: await as(demo, 'rec'), slead: await as(demo, 'slead'), smem: await as(demo, 'smem'), acc: await as(demo, 'acc'), mkt: await as(demo, 'mkt'), sales: await as(demo, 'sales') };
}
// After a restart (a new port) keep the signed-in clients: sessions live in the database, so they stay valid. Signing everybody in again
// would count a failed first-password attempt for the coordinator each time, and five of them lock the address out for 15 minutes.
export function rebase(c, demo) { for (const v of Object.values(c)) if (v) v.base = demo.base; return c; }
// { name: user id } for every signed-in client in the crew
export async function idsOf(c) {
  const out = {};
  for (const [k, v] of Object.entries(c)) if (v) out[k] = (await v.req('GET', '/api/me')).json.user.id;
  return out;
}
export const sql = (demo, fn) => withDb(demo.dataDir, fn);

// Setup -> Departments & tools: Installation gets Jobs and Clinics & devices, and each listed department gets Service calls (inst_intake).
// Needs Task 4 (the tools exist from then on).
export async function turnOnInst(admin, { intake = [] } = {}) {
  const depts = (await admin.req('GET', '/api/me')).json.departments;
  const set = async (d, add) => {
    const r = await admin.req('PATCH', '/api/departments/' + d.id, { modules: [...new Set([...d.modules, ...add])] });
    if (r.status !== 200) throw new Error('turnOnInst: ' + d.name + ': ' + r.status + ' ' + r.text);
  };
  await set(depts.find((d) => d.key === 'installation'), ['inst_jobs', 'inst_register']);
  for (const key of intake) await set(depts.find((d) => d.key === key), ['inst_intake']);
}
// Run one scheduled job as if the clock read `now` (QA servers only)
export async function runJob(c, job, now) {
  const r = await c.req('POST', '/api/test/site-jobs', { job, now });
  if (r.status !== 200) throw new Error('runJob ' + job + ': ' + r.status + ' ' + r.text);
  return r.json;
}
// the notifications of one person with exactly this title
export const notes = (demo, userId, title) => sql(demo, (x) => x.prepare('SELECT * FROM notifications WHERE user_id=? AND title=? ORDER BY id').all(userId, title));
// one row of a table by id (undefined when there is none)
export const row = (demo, table, id) => sql(demo, (x) => x.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(id));

// ---- Task 6: the register. An item key of the outbox's form (Site spec 17.9.4).
export const uuid = () => crypto.randomUUID();
// Fixture names, phones and serials never collide with demo rows (pre-flight F6): each carries this run's tag and a counter.
const RUN = Date.now().toString(36).slice(-5);
let seq = 0;
export const unique = (what) => `${what} ${RUN}${++seq}`;
// A valid device body of the short required set (spec 5.13): the serial comes from the caller or mkDevice.
export const DEVICE = Object.freeze({ category: 'chair_unit', brand: 'Planmeca', model: 'Compact i5', room: 'Operatory 1', status: 'in_use' });
// A clinic through the API. force:true: a fixture is a different clinic on purpose, so the duplicate guard never gets in its way (F6).
export async function mkClinic(c, over = {}) {
  const r = await c.req('POST', '/api/inst/clinics', { name: unique('Fixture clinic'), force: true, ...over });
  if (r.status !== 200) throw new Error('mkClinic: ' + r.status + ' ' + r.text);
  return r.json.id;
}
// A device through the API: the short required set with a unique serial; `over` changes or adds fields.
export async function mkDevice(c, over = {}) {
  const r = await c.req('POST', '/api/inst/devices', { ...DEVICE, serial: unique('FX').replace(' ', '-'), ...over });
  if (r.status !== 200) throw new Error('mkDevice: ' + r.status + ' ' + r.text);
  return r.json.id;
}

// ---- Task 9: jobs. A call through the API (a repair, "Partly working", one doctor's request); `over` names the clinic and changes the rest.
export async function mkCall(c, over = {}) {
  const r = await c.req('POST', '/api/inst/jobs', { kind: 'repair', urgency: 3, asks: ['The chair does not work'], ...over });
  if (r.status !== 200) throw new Error('mkCall: ' + r.status + ' ' + r.text);
  return r.json.id;
}
// "I'll take this"
export async function take(c, id) {
  const r = await c.req('POST', `/api/inst/jobs/${id}/take`);
  if (r.status !== 200) throw new Error('take: ' + r.status + ' ' + r.text);
  return r.json;
}

// ---- Task 10: plans. The local day (the server's time zone is this machine's), n days from today.
// (calendar days, not 24-hour blocks: across a daylight-saving change, just after midnight, n × 24 h lands on the wrong day)
export const dayPlus = (n) => { const t = new Date(); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
// A valid plan body for the job as `c` reads it (the plan form's defaults): the job's live devices; the live tool, part and paper lines with their
// line ids (a change), or one tool line, one "to order" part and one "office to prepare" paper (a first plan); every request of the doctor
// answered "Will do"; visit tomorrow 10:00-12:00; the writer as the one who goes (an engineer of Installation when the writer is oversight);
// based on the job's newest version. over: addPart (one more part, "to order"), answer (every request: will_do, cannot or later, with a why),
// fix, and any body field to send as given.
export async function planFor(c, jobId, over = {}) {
  const r = await c.req('GET', `/api/inst/jobs/${jobId}`);
  if (r.status !== 200) throw new Error('planFor: ' + r.status + ' ' + r.text);
  const j = r.json, kind = j.job.kind, mode = j.job.site_mode;
  const outcome = kind === 'install' || (kind === 'site_visit' && mode === 'install') ? 'installed' : kind === 'site_visit' ? 'checked' : 'fully_working';
  const live = (j.lines || []).filter((l) => l.state !== 'not_needed');
  const lines = live.length ? live.map((l) => ({ line_id: l.id, kind: l.kind, text: l.text, qty: l.qty, unit: l.unit, part_no: l.part_no, device_id: l.device_id, source: l.source }))
    : [{ kind: 'tool', text: 'Torque wrench', qty: 1, unit: 'piece' }, { kind: 'part', text: 'Door seal', qty: 1, unit: 'piece', part_no: 'DS-1', source: 'to_order' },
      { kind: 'paper', text: 'Warranty card copy', source: 'office' }];
  const { addPart, answer, fix, ...rest } = over;
  if (addPart) lines.push({ kind: 'part', text: addPart, qty: 1, unit: 'piece', source: 'to_order' });
  const me = (await c.req('GET', '/api/me')).json.user;
  const goes = j.engineers.some((e) => e.id === me.id) ? me.id : j.engineers[0].id;
  return { found: 'The pump is worn', cause: 'Age', fix: fix || 'Replace the door seal', outcome, outcome_note: '', cover: 'unknown', price_note: '', price_agreed: null,
    no_visit: false, visit_date: dayPlus(1), time_from: '10:00', time_to: '12:00', duration_hours: 2, visits_needed: 1, fix_by: null, people: [goes], note_to_approver: '',
    device_ids: j.devices.map((dv) => dv.id), lines,
    asks: j.asks.map((a) => ({ id: a.id, plan_answer: answer || 'will_do', plan_note: answer && answer !== 'will_do' ? 'After the parts arrive' : '' })),
    base_plan_id: j.plan_state.current_plan_id, ...rest };
}
// Send a plan as the plan form does (with an item key); returns the new version's id
export async function sendPlan(c, jobId, over = {}) {
  const r = await c.req('POST', `/api/inst/jobs/${jobId}/plans`, await planFor(c, jobId, over), { headers: { 'idempotency-key': uuid() } });
  if (r.status !== 200) throw new Error('sendPlan: ' + r.status + ' ' + r.text);
  return r.json.id;
}
// Approve, return or decline: the raw answer (tests look at its status and words)
export const decide = (c, planId, body) => c.req('POST', `/api/inst/plans/${planId}/decide`, body);

// ---- Task 11: visits. A tiny valid JPEG whose bytes differ on every call (so two photos never share a sha256 unless a test wants it).
const seg = (marker, body) => { const b = Buffer.from(body); const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
let jpegSeq = 0;
export function jpeg() {
  // 7 bits per byte: an 0xFF inside the scan would read as a marker and the photo would be refused
  const n = ++jpegSeq, t = Date.now(), tail = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i < 4 ? (n >> (7 * i)) : Math.floor(t / 2 ** (7 * (i - 4)))) & 0x7f));
  const jfif = seg(0xe0, Buffer.from('4a46494600010100000100010000', 'hex'));
  const scan = Buffer.concat([seg(0xda, Buffer.from('010100003f00', 'hex')), tail, Buffer.from([0xff, 0xd9])]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), jfif, scan]);
}
// A photo the phone's way (an item key; the phone's own time now unless given); o.bytes sends exactly those bytes. Returns its id.
export async function photo(c, clinicId, step, o = {}) {
  const q = new URLSearchParams(Object.entries({ clinic: clinicId, step, source: o.source || 'camera', taken_at: o.taken_at === undefined ? new Date().toISOString() : o.taken_at,
    exif_taken_at: o.exif_taken_at, w: 2, h: 2, compressed: 1 }).filter(([, v]) => v !== undefined && v !== null)).toString();
  const r = await c.upload(`/api/inst/photos?${q}`, 'photo.jpg', o.bytes || jpeg(), { 'idempotency-key': uuid() });
  if (r.status !== 200) throw new Error(`photo: ${r.status} ${r.text}`);
  return r.json.id;
}
// Book a visit (the coordinator's sheet): today 10:00-12:00 with the approved plan's engineers unless `over` says otherwise. Returns the visit id.
export async function book(c, jobId, over = {}) {
  const j = (await c.req('GET', `/api/inst/jobs/${jobId}`)).json;
  const counts = (j.plans || []).find((p) => p.id === j.plan_state.approved_plan_id);
  const people = over.people || (counts && counts.people.length ? counts.people.map((p) => p.id) : [j.engineers[0].id]);
  const r = await c.req('POST', `/api/inst/jobs/${jobId}/visits`, { date: dayPlus(0), time_from: '10:00', time_to: '12:00', note: '', ...over, people });
  if (r.status !== 200) throw new Error('book: ' + r.status + ' ' + r.text);
  return r.json.visit_id;
}
// A valid visit report for the job's mode, built from GET /api/inst/jobs/:id the way the report screen fills itself: a before and an after
// photo; every device "working" (work), "installed" with its nameplate photo (install) or none (check: every checklist point OK); every
// request Done; the outcome that finishes the job; "doctor not here" for the sign-off (Task 12 adds the signature). `over` changes it:
//   before, after, no_before_reason, outcome, agent_ticket, client_visit_day, devices, … (any body field, sent as given)
//   dropAsk / dropDevice (an index to leave out), nextService / nextReason (the first device's), leftOff (a device id), planPart (a plan
//   part line id, quick-picked), outsidePart ({part, reason, warranty_months}), installNoPhoto (a device id), notInstalled (a device id, with
//   reason / note), installed (only these installed), allNotInstalled, checks ('all_ok' or the rows), afterSameAs (the after photo's
//   bytes), key (the item key)
export async function report(c, visitId, over = {}) {
  // reader: who reads the job to build the report (someone who left Installation may still send one but no longer reads the job)
  const rd = over.reader || c;
  const v = (await rd.req('GET', `/api/inst/visits?id=${visitId}`)).json.visits[0];
  if (!v) throw new Error('report: no visit ' + visitId);
  const j = (await rd.req('GET', `/api/inst/jobs/${v.job_id}`)).json, f = j.report_form, clinic = j.clinic.id;
  const { dropAsk, dropDevice, nextService, nextReason, leftOff, planPart, outsidePart, installNoPhoto, notInstalled, reason, note, installed, allNotInstalled, afterSameAs, key, checks, reader,
    sign, addDevice, askNote, ...rest } = over;
  const before = over.before !== undefined ? over.before : [await photo(c, clinic, 'before')];
  const after = over.after !== undefined ? over.after : [await photo(c, clinic, 'after', { bytes: afterSameAs })];
  let devices = [];
  if (f.mode === 'work') devices = f.devices.map((dv) => ({ device_id: dv.id, result: 'working', work_note: 'Checked and cleaned', next_service_date: dv.service_months ? dv.next_default : null }));
  if (f.mode === 'install') {
    for (const dv of f.devices) {
      const off = allNotInstalled || notInstalled === dv.id || (installed && !installed.includes(dv.id));
      if (off) devices.push({ device_id: dv.id, result: 'not_installed', not_installed_reason: reason === undefined ? 'not_delivered' : reason, not_installed_note: note === undefined ? 'Not delivered yet' : note });
      else devices.push({ device_id: dv.id, result: 'installed', next_service_date: dv.service_months ? dv.next_default : null,
        install: { photo_id: installNoPhoto === dv.id ? null : await photo(c, clinic, 'nameplate'), serial: dv.serial || 'SN-' + dv.id, firmware: '1.0', power_protection: 'stabiliser', earthing_checked: 'yes', water_source: 'ro' } });
    }
  }
  if (devices.length && nextService !== undefined) { devices[0].next_service_date = nextService; devices[0].next_service_reason = nextReason === undefined ? '' : nextReason; }
  if (leftOff) for (const dv of devices) if (dv.device_id === leftOff) dv.left_off_unsafe = true;
  if (dropDevice !== undefined) devices.splice(dropDevice, 1);
  const asks = f.asks.map((a) => ({ line_id: a.id, result: 'done', note: askNote === undefined ? '' : askNote }));
  if (dropAsk !== undefined) asks.splice(dropAsk, 1);
  const parts = [];
  if (planPart) { const l = f.plan_parts.find((x) => x.line_id === planPart); parts.push({ job_line_id: planPart, part: l ? l.text : 'Part', qty: 1, unit: 'piece', covered: 'warranty' }); }
  if (outsidePart) parts.push({ part: outsidePart.part, qty: 1, unit: 'piece', device_id: f.devices[0] ? f.devices[0].id : null, outside_reason: outsidePart.reason, part_warranty_months: outsidePart.warranty_months ?? null, covered: 'charged' });
  const pointChecks = f.mode === 'check' && (checks === undefined || checks === 'all_ok') ? f.checklist.map((l) => ({ device_id: l.device_id, need: l.need, result: 'ok', note: '', location: '', responsible: 'site', photo_ids: [] }))
    : Array.isArray(checks) ? checks : [];
  const body = { before, no_before_reason: '', after, devices, checks: pointChecks, asks, new_asks: [], parts, tests: ['works_normally'], work_done: 'Done as planned', findings: '',
    outcome: f.mode === 'install' ? 'installed' : f.mode === 'work' ? 'fixed' : undefined, next_steps: 'Book the next visit', agent_ticket: '', client_visit_day: dayPlus(0),
    no_sign_reason: 'doctor_absent', no_sign_note: '', summary: '', ...rest };
  // Task 12: a device found on site (the report's "Add a device found here": added to the clinic and the job in one step)
  if (addDevice) body.new_devices = [{ room: 'Sterilisation', result: 'working', work_note: 'Found on site', next_service_date: dayPlus(300), ...addDevice }];
  // Task 12: the doctor's sign-off, built the way the hand-over screen builds it (inst-summary.js): the display values it used, the summary the
  // doctor read and the statement of the visit's kind (with a line per covered earlier visit)
  if (sign) {
    const display = { ...handoverDisplay(j, v, body.client_visit_day), ...(sign.displayClinic !== undefined ? { clinic: sign.displayClinic } : {}), ...(sign.display || {}) };
    const covers = (sign.covers || []).map((id) => (f.unsigned || []).find((u) => u.id === id) || { id, seq: 0, day: '' });
    let summary = signoffSummary(body, display);
    if (sign.tamperSummary) summary = summary.replace('"result":"', '"result":"not ');
    body.no_sign_reason = ''; body.display = display; body.summary = summary; body.covers = covers.map((x) => x.id);
    body.signoff = { signer_name: sign.signer_name !== undefined ? sign.signer_name : j.clinic.doctor || 'Dr Hany Fawzy', signer_role: sign.signer_role || 'doctor', signer_reason: sign.signer_reason || '',
      signature: sign.signature !== undefined ? sign.signature : SIG, statement: sign.statement !== undefined ? sign.statement : statementText(sign.kind || f.statement_kind, 1, covers),
      statement_version: sign.statement_version || 1, client_signed_at: sign.client_signed_at || new Date().toISOString(), ...(sign.client_shown_at ? { client_shown_at: sign.client_shown_at } : {}) };
  }
  return c.req('POST', `/api/inst/visits/${visitId}/report`, body, { headers: { 'idempotency-key': key || uuid() } });
}
// Task 12: report(c, visit, signed(over)) sends the report with the doctor's typed sign-off. The sign-off keys of `over` (signer_name, signer_role,
// signer_reason, signature, statement, statement_version, kind: the statement's kind, tamperSummary, displayClinic, covers: earlier unsigned visit
// ids, client_signed_at, client_shown_at, display: display values to change, e.g. {job, visit, day, engineers}) go to the sign-off; every other key
// is report()'s own.
const SIGN_KEYS = ['signer_name', 'signer_role', 'signer_reason', 'signature', 'statement', 'statement_version', 'kind', 'tamperSummary', 'displayClinic', 'covers', 'client_signed_at',
  'client_shown_at', 'display'];
export function signed(over = {}) {
  const sign = {}, rest = {};
  for (const [k, v] of Object.entries(over)) (SIGN_KEYS.includes(k) ? sign : rest)[k] = v;
  return { ...rest, sign };
}
// Task 12: Sign later (POST /api/inst/visits/:id/signoff) the way the job page sends it: the summary rebuilt from the stored report (the visit's
// sign_later block), the statement of its kind, the clinic's doctor as the signer unless `over` says otherwise
export async function signLater(c, visitId, over = {}) {
  const v = (await c.req('GET', `/api/inst/visits?id=${visitId}`)).json.visits[0];
  const j = (await c.req('GET', `/api/inst/jobs/${v.job_id}`)).json, jv = (j.visits || []).find((x) => x.id === visitId) || {}, sl = jv.sign_later || {};
  return c.req('POST', `/api/inst/visits/${visitId}/signoff`, { signer_name: j.clinic.doctor || 'Dr Hany Fawzy', signer_role: 'doctor', signature: SIG,
    statement: statementText(sl.kind || 'visit', 1, []), statement_version: 1, summary: sl.summary || '', client_signed_at: new Date().toISOString(), ...over }, { headers: { 'idempotency-key': uuid() } });
}
