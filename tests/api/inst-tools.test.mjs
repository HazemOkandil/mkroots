// Installation 1.6 Task 4: the three tools (off by default, R-5), the one-department rule, the Jobs gate, the tools-off catch (spec 4.7 step 6),
// the new opened-item and Seen-by types (14.9), and /api/me.features. Pre-flight F4: the "only Jobs on" clinic-list assertion moves to Task 6
// (GET /api/inst/clinics does not exist yet); here the Jobs route answers and the others stay refused.
// Run: node --test tests/api/inst-tools.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { sql, notes, rebase, turnOnInst } from '../helpers/inst.mjs';

// this file owns its data folder, so a restart (stop, then start on the same folder) keeps the data (F29)
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-inst-tools-'));
const start = () => startDemo({ dataDir: DIR, env: { DENTFLOW_QA: '1' } });
const TOLD = 'Installation tools are switched off for every department — switch them back on?';
const BASE_INST_MODS = ['projects', 'tasks', 'levels', 'papers', 'requests', 'problems', 'documents', 'team', 'shots'];
let d, c, admin, mona, rec, acc, ids, INST, SALES, RECEPTION, JOB;

const dept = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
const mods = (id) => sql(d, (x) => x.prepare('SELECT modules FROM departments WHERE id=?').get(id).modules).split(',');
const setting = (k) => sql(d, (x) => x.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value);
async function restart() { const errs = d.errors(); await d.stop(); assert.deepEqual(errs, []); d = await start(); rebase(c, d); }

before(async () => {
  d = await start();
  c = { admin: await as(d, 'admin'), mona: await as(d, 'ilead'), rec: await as(d, 'rec'), acc: await as(d, 'acc') };
  ({ admin, mona, rec, acc } = c);
  ids = { admin: (await admin.req('GET', '/api/me')).json.user.id };
  INST = dept('installation'); SALES = dept('sales'); RECEPTION = dept('reception');
  // one call Reception passed on, for the Seen-by checks (no route creates jobs before Task 9)
  const clinic = sql(d, (x) => x.prepare(`INSERT INTO inst_clinics (name, created_at, updated_at) VALUES ('Tools test clinic', '2026-10-21T08:00:00Z', '2026-10-21T08:00:00Z')`).run().lastInsertRowid);
  JOB = Number(sql(d, (x) => x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, title, status_at, from_department_id, created_at, updated_at) VALUES ('repair', 'call', ?, 'Chair leaks', '2026-10-21T08:00:00Z', ?, '2026-10-21T08:00:00Z', '2026-10-21T08:00:00Z')`).run(clinic, RECEPTION).lastInsertRowid));
});
const seen = (who, id = JOB) => who.req('POST', '/api/seen', { entity_type: 'inst_job', entity_id: id });
const setMods = (id, list) => sql(d, (x) => x.prepare('UPDATE departments SET modules=? WHERE id=?').run(list.join(','), id)); // a hand edit (or a 1.2 save)
after(async () => {
  try { await d.stop(); assert.deepEqual(d.errors(), []); } finally { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('after the upgrade every Installation tool is off for every department', async () => {
  const deps = (await admin.req('GET', '/api/me')).json.all_departments;
  assert.ok(deps.length >= 7);
  assert.ok(deps.every((x) => !x.modules.some((m) => m.startsWith('inst_'))));
  const r = await mona.req('GET', '/api/inst/home');
  assert.deepEqual([r.status, r.json.error], [403, 'This tool is not switched on for your department.']);
  // nothing Installation-related shows anywhere: no feature flag, and even the coordinator has no Jobs page while every tool is off
  for (const who of [admin, mona, rec]) assert.deepEqual((await who.req('GET', '/api/me')).json.features, []);
  assert.equal((await admin.req('GET', '/api/inst/home')).status, 403);
  assert.equal(setting('inst_tools_on_at'), undefined, 'nothing has switched Jobs on yet');
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.tools_off, false, 'never switched on: not "switched off"');
  // review I-1: the helpers decide the off state for every route, Seen by included: nobody, the coordinator included, opens a job
  for (const who of [admin, mona, rec]) assert.equal((await seen(who)).status, 403);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='inst_job'`).get().n), 0);
});

test('Clinics & devices and Service calls need Jobs on in some department (review I-2)', async () => {
  const JOBS_FIRST = 'Switch Jobs on for a department first.';
  let r = await admin.req('PATCH', `/api/departments/${INST}`, { modules: [...BASE_INST_MODS, 'inst_register'] });
  assert.deepEqual([r.status, r.json.error], [400, JOBS_FIRST]);
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: RECEPTION, modules: [...mods(RECEPTION), 'inst_intake'] }] });
  assert.deepEqual([r.status, r.json.error, r.json.department_id], [400, `Admin & Reception: ${JOBS_FIRST}`, RECEPTION]);
  assert.ok(!mods(RECEPTION).includes('inst_intake') && !mods(INST).includes('inst_register'), 'nothing was saved');
  // Jobs in the same save is enough
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: [...BASE_INST_MODS, 'inst_jobs'] }, { id: RECEPTION, modules: [...mods(RECEPTION), 'inst_intake'] }] });
  assert.equal(r.status, 200);
  // and switching Jobs off while Service calls stays on is refused, naming a department that would be left with a dead tool
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: BASE_INST_MODS }] });
  assert.deepEqual([r.status, r.json.error, r.json.department_id], [400, `Admin & Reception: ${JOBS_FIRST}`, RECEPTION]);
  r = await admin.req('PATCH', `/api/departments/${INST}`, { modules: BASE_INST_MODS });
  assert.deepEqual([r.status, r.json.error], [400, `Admin & Reception: ${JOBS_FIRST}`]);
  // a save that does not touch the Installation tools (a rename of Sales) is never refused for them
  assert.equal((await admin.req('PATCH', `/api/departments/${SALES}`, { name: 'Sales' })).status, 200);
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: BASE_INST_MODS }, { id: RECEPTION, modules: mods(RECEPTION).filter((m) => m !== 'inst_intake') }] });
  assert.equal(r.status, 200);
  assert.ok(!mods(INST).includes('inst_jobs') && !mods(RECEPTION).includes('inst_intake'));
});

test('Jobs and Clinics & devices can be on in one department only', async () => {
  await turnOnInst(admin);
  assert.ok(mods(INST).includes('inst_jobs') && mods(INST).includes('inst_register'));
  const one = await admin.req('PATCH', `/api/departments/${SALES}`, { modules: ['projects', 'inst_jobs'] });
  assert.deepEqual([one.status, one.json.error], [400, 'Jobs and Clinics & devices can be on in one department only.']);
  const batch = await admin.req('PATCH', '/api/departments', { departments: [{ id: SALES, modules: ['projects', 'inst_register'] }] });
  assert.deepEqual([batch.status, batch.json.error], [400, 'Sales: Jobs and Clinics & devices can be on in one department only.']);
  assert.ok(!mods(SALES).includes('inst_jobs') && !mods(SALES).includes('inst_register'), 'nothing was saved');
  // the department that holds them saves as before, and Service calls may be on anywhere
  assert.equal((await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: mods(INST) }, { id: SALES, modules: [...mods(SALES), 'inst_intake'] }] })).status, 200);
  assert.ok(mods(SALES).includes('inst_intake'));
  assert.equal((await admin.req('PATCH', `/api/departments/${SALES}`, { modules: mods(SALES).filter((m) => m !== 'inst_intake') })).status, 200);
  // only the coordinator switches tools (the 1.2 rule, unchanged)
  assert.equal((await mona.req('PATCH', `/api/departments/${INST}`, { modules: mods(INST) })).status, 403);
  // what the save remembers for the tools-off catch
  assert.ok(setting('inst_tools_on_at'));
  assert.equal(setting('inst_tools_home'), 'installation');
  assert.equal(setting('inst_intake_depts'), '');
  for (const who of [admin, mona, rec]) assert.deepEqual((await who.req('GET', '/api/me')).json.features, ['inst']);
});

test('two departments in one batch are refused even when neither held the tools before', async () => {
  const saved = mods(INST);
  assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: BASE_INST_MODS })).status, 200);
  const r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: [...BASE_INST_MODS, 'inst_jobs'] }, { id: SALES, modules: ['projects', 'inst_jobs'] }] });
  assert.deepEqual([r.status, r.json.error], [400, 'Sales: Jobs and Clinics & devices can be on in one department only.']);
  assert.ok(!mods(INST).includes('inst_jobs'), 'the batch saves all or nothing');
  assert.equal((await admin.req('PATCH', `/api/departments/${INST}`, { modules: saved })).status, 200);
});

test('the rule is checked on the final state of the save: a two-holder database is fixed in one save; a move is one save (review M-1)', async () => {
  const inst = mods(INST), sales = mods(SALES);
  setMods(SALES, [...sales, 'inst_register']); // a hand edit: two departments hold a home tool
  const TWO = 'Jobs and Clinics & devices can be on in one department only.';
  let r = await admin.req('PATCH', `/api/departments/${INST}`, { name: 'Installation Engineers' });
  assert.deepEqual([r.status, r.json.error], [400, `Sales: ${TWO}`], 'a save that keeps both is refused');
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: inst }, { id: SALES, modules: sales }] });
  assert.equal(r.status, 200, 'one whole-page save that leaves one holder fixes it');
  assert.deepEqual([mods(INST), mods(SALES)], [inst, sales]);
  // moving the tools to another department in one save: the final state has one holder
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: INST, modules: BASE_INST_MODS }, { id: SALES, modules: [...sales, 'inst_jobs', 'inst_register'] }] });
  assert.equal(r.status, 200);
  assert.equal(setting('inst_tools_home'), 'sales');
  r = await admin.req('PATCH', '/api/departments', { departments: [{ id: SALES, modules: sales }, { id: INST, modules: inst }] });
  assert.equal(r.status, 200);
  assert.equal(setting('inst_tools_home'), 'installation');
});

test('register routes need Clinics & devices: with only Jobs on, Jobs answers and other departments stay refused', async () => {
  await admin.req('PATCH', `/api/departments/${INST}`, { modules: [...BASE_INST_MODS, 'inst_jobs'] });
  assert.deepEqual(mods(INST), [...BASE_INST_MODS, 'inst_jobs']);
  const home = await mona.req('GET', '/api/inst/home');
  assert.equal(home.status, 200); assert.deepEqual(Object.keys(home.json), ['sections']); // Task 9 fills the sections
  assert.equal((await admin.req('GET', '/api/inst/home')).status, 200, 'the coordinator can use every tool');
  for (const who of [rec, acc]) {
    const r = await who.req('GET', '/api/inst/home');
    assert.deepEqual([r.status, r.json.error], [403, 'This tool is not switched on for your department.']);
  }
});

test('the tools-off catch: switched on once, dropped by a 1.2-style save, offered back and told to the coordinator once', async () => {
  await turnOnInst(admin, { intake: ['reception'] });
  assert.equal(setting('inst_intake_depts'), 'reception');
  sql(d, (x) => x.prepare(`UPDATE departments SET modules=replace(replace(replace(modules, ',inst_jobs',''), ',inst_register',''), ',inst_intake','')`).run());
  await restart(); await restart();
  assert.equal(notes(d, ids.admin, TOLD).length, 1);
  const n = notes(d, ids.admin, TOLD)[0];
  assert.equal(n.link, '#/setup/departments');
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.tools_off, true);
  assert.deepEqual((await admin.req('GET', '/api/me')).json.features, []);
  assert.equal((await mona.req('POST', '/api/inst/restore-tools')).status, 403, 'oversight only');
  // review I-1: off is off for Seen by too, also for a department that (by hand) still holds Service calls
  const rec0 = mods(RECEPTION), sales0 = mods(SALES);
  setMods(RECEPTION, [...rec0, 'inst_intake']);
  for (const who of [admin, rec]) assert.equal((await seen(who)).status, 403);
  // review M-1: Restore never makes a second holder
  setMods(RECEPTION, rec0); setMods(SALES, [...sales0, 'inst_register']);
  let r = await admin.req('POST', '/api/inst/restore-tools');
  assert.deepEqual([r.status, r.json.error], [409, 'Sales has Clinics & devices switched on. Switch it off there first, then switch the Installation tools back on.']);
  assert.ok(!mods(INST).includes('inst_jobs'));
  setMods(SALES, sales0);
  r = await admin.req('POST', '/api/inst/restore-tools');
  assert.equal(r.status, 200); assert.equal(r.json.tools_off, false);
  assert.ok(mods(INST).includes('inst_jobs') && mods(INST).includes('inst_register') && mods(RECEPTION).includes('inst_intake'));
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.tools_off, false);
  // a second drop is told again (the flag was cleared by the restore)
  sql(d, (x) => x.prepare(`UPDATE departments SET modules=replace(replace(replace(modules, ',inst_jobs',''), ',inst_register',''), ',inst_intake','')`).run());
  await restart();
  assert.equal(notes(d, ids.admin, TOLD).length, 2);
});

test('"leave them off" clears the catch; switching Jobs on again re-arms it', async () => {
  assert.equal((await rec.req('POST', '/api/inst/tools-leave-off')).status, 403);
  assert.equal((await admin.req('POST', '/api/inst/tools-leave-off')).status, 200);
  assert.equal(setting('inst_tools_on_at'), undefined);
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.tools_off, false);
  await restart();
  assert.equal(notes(d, ids.admin, TOLD).length, 2, 'nothing new is told once the coordinator chose to leave them off');
  await turnOnInst(admin);
  assert.ok(setting('inst_tools_on_at'));
});

test('opening an Installation item is accepted by the read route; Seen by accepts inst_job', async () => {
  for (const t of ['inst_job', 'inst_plan', 'inst_book', 'inst_visit', 'inst_device', 'inst_line', 'inst_alert']) {
    const r = await mona.req('POST', '/api/notifications/read', { entity_type: t, entity_id: 1 });
    assert.equal(r.status, 200, t); assert.equal(r.json.marked, 0);
  }
  assert.equal((await mona.req('POST', '/api/notifications/read', { entity_type: 'inst_nope', entity_id: 1 })).json.error, 'Name the item that was opened.');
  assert.equal((await seen(mona, 999)).status, 403);
  // review M-5: only inst_job is a Seen-by type
  const plan = await mona.req('POST', '/api/seen', { entity_type: 'inst_plan', entity_id: 1 });
  assert.deepEqual([plan.status, plan.json.error], [400, 'Name the item that was opened.']);
  // a real job: Installation and oversight may open it; the department that sent it only while it holds Service calls; nobody else
  assert.equal((await seen(mona)).status, 200);
  assert.equal((await seen(admin)).status, 200);
  assert.equal((await seen(acc)).status, 403);
  assert.ok(!mods(RECEPTION).includes('inst_intake'));
  assert.equal((await seen(rec)).status, 403, 'Reception without Service calls');
  await turnOnInst(admin, { intake: ['reception'] });
  assert.equal((await seen(rec)).status, 200, 'Reception with Service calls, its own call');
  const n = sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='inst_job' AND entity_id=?`).get(JOB).n);
  assert.equal(n, 3);
});
