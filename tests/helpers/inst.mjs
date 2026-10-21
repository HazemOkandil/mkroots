// Installation 1.6 test helpers (Task 3). Every Installation test file starts a QA server through startInst(), signs people in through
// crew(), and reads the database only through sql() / row() / notes(): never to assert behaviour the API should show.
import crypto from 'node:crypto';
import { startDemo } from './demo-server.mjs';
import { as } from './client.mjs';
import { withDb } from './db.mjs';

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
