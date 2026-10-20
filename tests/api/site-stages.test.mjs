// Installation 1.6 Task 1: the Site 1.3 subset Installation needs. Stage templates (Site spec 5.2, 17.2, 17.3 step 4), setting a project's
// stages up from a template (5.3, 17.5), levels.completed_at (17.2, 17.3 step 7) and the afterProgress / afterProjectStart hook points
// (Installation spec 11.3 change 1, 14.6.11; pre-flight rulings F17, F20, F26, F27).
// Run: node --test tests/api/site-stages.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const SITE = 2;
const OVERSIGHT_ONLY = 'Only the coordinator or CEO add levels and set timelines.';
// Ruling F29: this file owns its data folder, so a restart (stop, then start again on the same folder) keeps the data.
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-stages-'));
let d, admin, ceo, slead, smem, dmem;
let pid, pname, shortId, smemId, mktId, lid, firstLevel, p2, p3id, p4, p4Level;

const sql = (fn) => withDb(DIR, fn);
const level = (id) => sql((db) => db.prepare('SELECT * FROM levels WHERE id=?').get(id));
const notes = (uid, title) => sql((db) => db.prepare('SELECT * FROM notifications WHERE user_id=? AND title=?').all(uid, title));
const userId = (email) => sql((db) => db.prepare('SELECT id FROM users WHERE email=?').get(email).id);
const start = () => startDemo({ dataDir: DIR, env: { DENTFLOW_QA: '1' } });
async function signInAll() {
  admin = await as(d, 'admin');
  [ceo, slead, smem, dmem] = await Promise.all(['ceo', 'slead', 'smem', 'dmem'].map((n) => as(d, n)));
}
async function restart() {
  const errs = d.errors(); await d.stop(); assert.deepEqual(errs, []);
  d = await start(); await signInAll();
}
const newProject = async (name) => { const r = await createProject(admin, { name, doctor: 'Dr. Stage', department_id: SITE }); assert.equal(r.status, 200, r.text); return r.json.id; };
const newLevel = async (projectId, name) => { const r = await admin.req('POST', `/api/projects/${projectId}/levels`, { name }); assert.equal(r.status, 200, r.text); return r.json.id; };

before(async () => {
  d = await start(); await signInAll();
  assert.equal(sql((db) => db.prepare("SELECT id FROM departments WHERE key='site'").get().id), SITE);
  smemId = userId('site.engineer@dentflow.local'); mktId = userId('marketing@dentflow.local');
  pname = 'Stages Clinic Heliopolis'; pid = await newProject(pname);
  lid = await newLevel(await newProject('Completed-at project'), 'Painting');
  p3id = await newProject('Hook start project'); firstLevel = await newLevel(p3id, 'Survey');
  p2 = await newProject('Hook phase project');
  p4 = await newProject('Hook review project'); p4Level = await newLevel(p4, 'Demolition');
});
after(async () => {
  try { await d.stop(); assert.deepEqual(d.errors().filter((l) => !/Hook qaHookLog failed/.test(l)), []); }
  finally { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('two templates are seeded once for Site Engineers, with the stages and days of the Site spec', async () => {
  const r = await slead.req('GET', `/api/stage-templates?department=${SITE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.templates.map((t) => t.name), ['Standard clinic fit-out', 'Short job (4 stages)']);
  assert.deepEqual(r.json.templates[0].items.map((i) => [i.name, i.days]), [
    ['Survey and handover of the space', 3], ['Demolition and clearing', 5], ['MEP rough-in (electrical, plumbing, HVAC, medical gas)', 10],
    ['Partitions and gypsum ceilings', 8], ['Flooring and wall finishes', 8], ['Painting', 5], ['Doors, joinery and fixtures', 5],
    ['Final MEP and device points', 5], ['Cleaning and handover preparation', 2]]);
  assert.deepEqual(r.json.templates[1].items.map((i) => [i.name, i.days]), [['Survey', 2], ['Demolition', 4], ['MEP rough-in', 7], ['Finishing', 7]]);
  shortId = r.json.templates[1].id;
  // another department has none of its own
  const design = await admin.req('GET', '/api/stage-templates?department=1');
  assert.equal(design.status, 200); assert.deepEqual(design.json.templates, []);
  await restart(); // same DATA_DIR, second start
  assert.equal(sql((db) => db.prepare('SELECT COUNT(*) n FROM stage_templates').get().n), 2);
  assert.equal(sql((db) => db.prepare('SELECT COUNT(*) n FROM stage_template_items').get().n), 13);
});

test('a department without access gets 403 on its templates', async () => {
  const r = await dmem.req('GET', `/api/stage-templates?department=${SITE}`);
  assert.equal(r.status, 403); assert.equal(r.json.error, 'This belongs to another department.');
});

test('preview skips Fridays and saves nothing', async () => {
  const before = sql((db) => db.prepare('SELECT COUNT(*) n FROM levels').get().n);
  const r = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-15' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json.stages.map((s) => [s.name, s.start_date, s.end_date]), [
    ['Survey', '2026-10-15', '2026-10-17'], ['Demolition', '2026-10-18', '2026-10-21'],
    ['MEP rough-in', '2026-10-22', '2026-10-29'], ['Finishing', '2026-10-31', '2026-11-07']]);
  assert.deepEqual(r.json.stages.map((s) => s.days), [2, 4, 7, 7]);
  assert.ok(r.json.stages.every((s) => s.template_item_id > 0));
  assert.equal(sql((db) => db.prepare('SELECT COUNT(*) n FROM levels').get().n), before);
  // a start on a Friday moves to the next working day
  const fri = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-16' });
  assert.equal(fri.json.stages[0].start_date, '2026-10-17');
});

test('preview refuses a lead, an unknown template and a missing date', async () => {
  const lead = await slead.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-15' });
  assert.equal(lead.status, 403); assert.equal(lead.json.error, OVERSIGHT_ONLY);
  const unknown = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: 99999, start_date: '2026-10-15' });
  assert.equal(unknown.status, 404); assert.equal(unknown.json.error, 'Template not found.');
  const noDate = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '' });
  assert.equal(noDate.status, 400); assert.equal(noDate.json.error, 'Choose a start date.');
  const badDate = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-02-30' });
  assert.equal(badDate.status, 400); assert.equal(badDate.json.error, 'Start date must be a real date (YYYY-MM-DD).');
});

test('PUT stages sets up a project from the template: template_item_id kept, one note to the department, one to Marketing', async () => {
  const pv = (await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-15' })).json.stages;
  const r = await admin.req('PUT', `/api/projects/${pid}/stages`, { stages: pv });
  assert.equal(r.status, 200, r.text);
  const lv = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  assert.equal(lv.length, 4); assert.ok(lv.every((l) => l.template_item_id > 0));
  assert.deepEqual(lv.map((l) => [l.name, l.start_date, l.end_date, l.sort]), pv.map((s, i) => [s.name, s.start_date, s.end_date, i]));
  assert.equal(notes(smemId, `Stages set up on ${pname}: 4 stages`).length, 1);
  assert.equal(notes(mktId, `Photo requests for 4 new stages on ${pname}`).length, 1);
  // the photo requests exist (before, during, after per stage) but Marketing was not told once per stage
  assert.equal(sql((db) => db.prepare('SELECT COUNT(*) n FROM mkt_shots WHERE project_id=? AND level_id IS NOT NULL').get(pid).n), 12);
  assert.equal(sql((db) => db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id=? AND title LIKE 'Level added:%' AND title LIKE ?").get(mktId, `%— ${pname}`).n), 0);
  assert.equal(sql((db) => db.prepare("SELECT COUNT(*) n FROM activity WHERE action='stages_set_up' AND project_id=?").get(pid).n), 1);
});

test('PUT stages: renames and dates update in place (ids kept), an omitted stage is removed', async () => {
  const lv = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  const next = lv.slice(0, 3).map((l, i) => ({ id: l.id, name: i === 0 ? 'Survey and handover' : l.name, start_date: l.start_date, end_date: l.end_date }));
  assert.equal((await ceo.req('PUT', `/api/projects/${pid}/stages`, { stages: next })).status, 200);
  const after = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  assert.deepEqual(after.map((l) => l.id), lv.slice(0, 3).map((l) => l.id)); assert.equal(after[0].name, 'Survey and handover');
  assert.equal(after[0].template_item_id, lv[0].template_item_id, 'an update keeps the template line');
  // ruling F26: a removed stage is told exactly as DELETE /api/levels/:id tells it (its photo requests went with it, so Marketing too)
  const removed = `Level removed: ${lv[3].name} — ${pname}`;
  assert.equal(notes(smemId, removed).length, 1); assert.equal(notes(mktId, removed).length, 1);
  assert.equal(sql((db) => db.prepare('SELECT COUNT(*) n FROM mkt_shots WHERE level_id=?').get(lv[3].id).n), 0);
  assert.equal(notes(smemId, `Stages set up on ${pname}: 3 stages`).length, 0, 'no new stage, no set-up note');
  assert.equal((await admin.req('PUT', `/api/projects/${pid}/stages`, { stages: [{ name: 'X', start_date: '2026-10-20', end_date: '2026-10-19' }] })).json.error, 'The end date is before the start date.');
  assert.equal((await admin.req('GET', `/api/projects/${pid}`)).json.levels.length, 3, 'a refused save changes nothing');
});

test('PUT stages refuses bad input and an archived project, and changes nothing', async () => {
  const ids = () => sql((db) => db.prepare('SELECT id FROM levels WHERE project_id=? ORDER BY sort, id').all(pid).map((r) => r.id));
  const was = ids();
  const put = (body) => admin.req('PUT', `/api/projects/${pid}/stages`, body);
  let r = await put({ stages: [] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'Send between 1 and 40 stages.');
  r = await put({ stages: Array.from({ length: 41 }, (_, i) => ({ name: 'S' + i })) }); assert.equal(r.status, 400); assert.equal(r.json.error, 'Send between 1 and 40 stages.');
  r = await put({ stages: [{ name: '  ' }] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'Stage name is required.');
  r = await put({ stages: [{ id: firstLevel, name: 'Not mine' }] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'This stage is not on this project.');
  r = await put({ stages: [{ id: was[0], name: 'A' }, { id: was[0], name: 'B' }] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'This stage is not on this project.');
  r = await put({ stages: [{ name: 'New', template_item_id: 99999 }] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'Template stage not found.');
  r = await put({ stages: [{ name: 'New', start_date: 'soon' }] }); assert.equal(r.status, 400); assert.equal(r.json.error, 'Start date must be a real date (YYYY-MM-DD).');
  assert.deepEqual(ids(), was);
  const arch = await newProject('Archived stages project');
  assert.equal((await admin.req('PATCH', `/api/projects/${arch}`, { archived: true })).status, 200);
  r = await admin.req('PUT', `/api/projects/${arch}/stages`, { stages: [{ name: 'X' }] });
  assert.equal(r.status, 409); assert.equal(r.json.error, 'This project is archived. Ask the coordinator to restore it first.');
});

test('PUT stages is for the coordinator and CEO in 1.6', async () => {
  const r = await slead.req('PUT', `/api/projects/${pid}/stages`, { stages: [] });
  assert.equal(r.status, 403); assert.equal(r.json.error, OVERSIGHT_ONLY);
  assert.equal((await smem.req('PUT', `/api/projects/${pid}/stages`, { stages: [{ name: 'X' }] })).status, 403);
});

test('completed_at follows 100%: set on reaching it, cleared below, backfilled on every start', async () => {
  assert.equal((await smem.req('PATCH', `/api/levels/${lid}`, { progress: 100 })).status, 200); assert.ok(level(lid).completed_at);
  assert.equal((await smem.req('PATCH', `/api/levels/${lid}`, { progress: 90 })).status, 200); assert.equal(level(lid).completed_at, null);
  sql((db) => db.prepare('UPDATE levels SET progress=100, completed_at=NULL, updated_at=? WHERE id=?').run('2026-10-01T09:00:00.000Z', lid));
  await restart(); assert.equal(level(lid).completed_at, '2026-10-01T09:00:00.000Z');
  // a value already there is never rewritten by the backfill
  sql((db) => db.prepare('UPDATE levels SET updated_at=? WHERE id=?').run('2026-10-05T09:00:00.000Z', lid));
  await restart(); assert.equal(level(lid).completed_at, '2026-10-01T09:00:00.000Z');
});

test('the hooks: start once per crossing from progress and from the phase; a failing hook never fails the save', async () => {
  await admin.req('POST', '/api/test/hook-log', { clear: true });
  await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 40 });
  await slead.req('PATCH', `/api/projects/${p2}`, { phase: 'in_progress' });
  const log1 = (await admin.req('GET', '/api/test/hook-log')).json.calls;
  assert.deepEqual(log1.map((c) => [c.hook, c.how ?? null, c.prev ?? null, c.next ?? null]),
    [['progress', null, 0, 40], ['start', 'progress', null, null], ['start', 'phase', null, null]]);
  assert.deepEqual(log1.map((c) => c.project_id), [p3id, p3id, p2]);
  await admin.req('POST', '/api/test/hook-log', { fail: true });
  const r = await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 60 });
  assert.equal(r.status, 200); assert.equal(level(firstLevel).progress, 60);
  assert.ok(sql((db) => db.prepare(`SELECT 1 FROM activity WHERE action='hook_failed'`).get()));
  assert.ok(sql((db) => db.prepare(`SELECT 1 FROM activity WHERE action='hook_failed' AND detail LIKE 'qaHookLog: %'`).get()), 'the detail names the hook');
});

test('fail_hook makes runHook refuse that one hook by name before it runs; an empty name clears it', async () => {
  await admin.req('POST', '/api/test/hook-log', { clear: true, fail: false, fail_hook: 'qaHookLog' });
  const failed = () => sql((db) => db.prepare(`SELECT COUNT(*) n FROM activity WHERE action='hook_failed'`).get().n);
  const n0 = failed();
  assert.equal((await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 70 })).status, 200);
  assert.equal(level(firstLevel).progress, 70);
  assert.equal(failed(), n0 + 1);
  assert.deepEqual((await admin.req('GET', '/api/test/hook-log')).json.calls, [], 'the named hook never ran');
  await admin.req('POST', '/api/test/hook-log', { fail_hook: '' });
  assert.equal((await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 80 })).status, 200);
  assert.deepEqual((await admin.req('GET', '/api/test/hook-log')).json.calls.map((c) => [c.hook, c.prev, c.next]), [['progress', 70, 80]]);
  assert.equal(failed(), n0 + 1);
});

test('ruling F20: leaving brief for any phase starts the project once; later stage or phase moves do not start it again', async () => {
  await admin.req('POST', '/api/test/hook-log', { clear: true, fail: false, fail_hook: '' });
  assert.equal((await slead.req('PATCH', `/api/projects/${p4}`, { phase: 'review' })).status, 200);
  assert.equal((await smem.req('PATCH', `/api/levels/${p4Level}`, { progress: 20 })).status, 200); // already started by the phase
  assert.equal((await slead.req('PATCH', `/api/projects/${p4}`, { phase: 'in_progress' })).status, 200); // not from brief
  const second = await newLevel(p3id, 'MEP rough-in'); // p3 started earlier through its first stage
  assert.equal((await smem.req('PATCH', `/api/levels/${second}`, { progress: 10 })).status, 200);
  const calls = (await admin.req('GET', '/api/test/hook-log')).json.calls;
  assert.deepEqual(calls.filter((c) => c.hook === 'start').map((c) => [c.how, c.project_id]), [['phase', p4]]);
  assert.deepEqual(calls.filter((c) => c.hook === 'progress').map((c) => [c.project_id, c.prev, c.next]), [[p4, 0, 20], [p3id, 0, 10]]);
});

test('the hook-log routes are for the coordinator and CEO', async () => {
  assert.equal((await slead.req('GET', '/api/test/hook-log')).status, 403);
  assert.equal((await smem.req('POST', '/api/test/hook-log', { fail: true })).status, 403);
});

test('the test hook log is QA-only', async () => {
  const plain = await startDemo();
  try {
    const a = await as(plain, 'admin');
    const g = await a.req('GET', '/api/test/hook-log'); assert.equal(g.status, 404); assert.equal(g.json.error, 'Unknown endpoint.');
    const p = await a.req('POST', '/api/test/hook-log', { fail: true }); assert.equal(p.status, 404); assert.equal(p.json.error, 'Unknown endpoint.');
    // and the real routes are there without QA
    assert.equal((await a.req('GET', `/api/stage-templates?department=${SITE}`)).json.templates.length, 2);
  } finally { await plain.stop(); assert.deepEqual(plain.errors(), []); }
});
