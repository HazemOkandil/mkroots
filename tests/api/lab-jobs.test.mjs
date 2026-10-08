// Task 27 (decision 16, spec 7.9 and 17.14): the lead picks "Clinic fit-out" or "Lab / case job" when creating a project.
// Lab jobs get no site photo requests; NULL (a project made before 1.2) behaves as a clinic.
// Run: node --test tests/api/lab-jobs.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const MSG = 'Choose Clinic fit-out or Lab / case job.';
const RENDER = 'Approved 3D render or design board';
const AS_IS = 'As-is space before design work';
const WALK = 'Handover walkthrough video';
let d, admin, ceo, dlead, dmem, slead, mkt, SALES;

const make = async (c, body) => { const r = await c.req('POST', '/api/projects', { name: 'T27 project', department_id: 1, ...body }); assert.equal(r.status, 200, r.text); return r.json.id; };
const shots = async (id) => (await mkt.req('GET', `/api/mkt/projects/${id}`)).json.shots;
const titles = async (id) => (await shots(id)).map((s) => s.title).sort();
const jobType = (id) => withDb(d.dataDir, (db) => db.prepare('SELECT job_type FROM projects WHERE id=?').get(id).job_type);
const notes = async (c) => (await c.req('GET', '/api/notifications')).json.notifications;
const level = async (id, name) => { const r = await admin.req('POST', `/api/projects/${id}/levels`, { name }); assert.equal(r.status, 200, r.text); return r.json.id; };
const progress = async (lid, n) => assert.equal((await admin.req('PATCH', `/api/levels/${lid}`, { progress: n })).status, 200);

before(async () => {
  d = await startDemo();
  [ceo, dlead, dmem, slead, mkt] = await Promise.all(['ceo', 'dlead', 'dmem', 'slead', 'mkt'].map((n) => as(d, n)));
  admin = await as(d, 'admin');
  SALES = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE key='sales'").get().id);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('a Design project needs the choice: missing or invalid job_type is a 400, nothing is created', async () => {
  const count = () => withDb(d.dataDir, (db) => db.prepare('SELECT COUNT(*) AS n FROM projects').get().n);
  const n0 = count();
  for (const body of [{}, { job_type: '' }, { job_type: 'other' }, { job_type: 5 }, { job_type: null }, { job_type: ['lab'] }]) {
    const r = await dlead.req('POST', '/api/projects', { name: 'T27 refused', department_id: 1, ...body });
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.json.error, MSG);
  }
  assert.equal(count(), n0, 'no project row was written');
});

test('in Sales (no Photo requests) job_type is ignored and not stored', async () => {
  const r = await admin.req('POST', '/api/projects', { name: 'T27 sales', department_id: SALES });
  assert.equal(r.status, 200, r.text); assert.equal(jobType(r.json.id), null);
  const r2 = await admin.req('POST', '/api/projects', { name: 'T27 sales lab', department_id: SALES, job_type: 'lab' });
  assert.equal(r2.status, 200); assert.equal(jobType(r2.json.id), null, 'ignored, not stored');
});

test('lab: only the 3D render is requested; levels, progress and Delivered add no site shots', async () => {
  const id = await make(dlead, { name: 'T27 lab', job_type: 'lab' });
  assert.equal(jobType(id), 'lab');
  assert.deepEqual(await titles(id), [RENDER]);
  const lid = await level(id, 'Cast room');
  await progress(lid, 40); await progress(lid, 100);
  assert.deepEqual(await titles(id), [RENDER], 'no level shots, however far the level goes');
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { phase: 'delivered' })).status, 200);
  assert.deepEqual(await titles(id), [RENDER], 'no handover video');
  const all = await notes(mkt);
  assert.ok(all.some((n) => n.title === 'T27 lab moved to delivered'), 'Marketing still gets the moved-to note');
  assert.ok(!all.some((n) => n.title === 'Delivered: T27 lab'), 'but not the walkthrough note');
});

test('lab: no work-started or photo-due notifications; a clinic level still sends them', async () => {
  const lab = await make(dlead, { name: 'T27 lab quiet', job_type: 'lab' });
  const lid = await level(lab, 'Quiet level'); await progress(lid, 50); await progress(lid, 100);
  const clinic = await make(dlead, { name: 'T27 clinic loud', job_type: 'clinic' });
  const cid = await level(clinic, 'Loud level'); await progress(cid, 50); await progress(cid, 100);
  const all = await notes(mkt);
  assert.ok(all.some((n) => n.title === 'AFTER photo due — Loud level is complete'), 'control: the clinic level notifies');
  assert.ok(!all.some((n) => /Quiet level/.test(n.title) && /(Work started|AFTER photo|BEFORE photo)/.test(n.title)), 'no photo prompts for a lab job');
});

test('clinic: the standard plan, the same as 1.1', async () => {
  const id = await make(dlead, { name: 'T27 clinic', job_type: 'clinic' });
  assert.equal(jobType(id), 'clinic');
  assert.deepEqual(await titles(id), [AS_IS, RENDER].sort());
  await level(id, 'Floor 1');
  assert.deepEqual(await titles(id), [AS_IS, RENDER, 'Floor 1 — after', 'Floor 1 — before', 'Floor 1 — during'].sort());
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { phase: 'delivered' })).status, 200);
  assert.ok((await titles(id)).includes(WALK));
});

test('a pre-1.2 project (job_type NULL) behaves as a clinic', async () => {
  const id = await make(dlead, { name: 'T27 old', job_type: 'clinic' });
  withDb(d.dataDir, (db) => db.prepare('UPDATE projects SET job_type=NULL WHERE id=?').run(id));
  assert.equal(jobType(id), null);
  await level(id, 'Old floor');
  assert.ok((await titles(id)).includes('Old floor — before'), 'level shots are still planned');
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { phase: 'delivered' })).status, 200);
  assert.ok((await titles(id)).includes(WALK), 'and the handover video');
  const row = (await mkt.req('GET', '/api/mkt/pipeline')).json.projects.find((p) => p.id === id);
  assert.equal(row.job_type, null, 'the pipeline row carries the raw value; NULL means clinic');
});

test('switching lab -> clinic adds the standard shots once (no second 3D render); clinic -> lab deletes nothing', async () => {
  const id = await make(dlead, { name: 'T27 switch', job_type: 'lab' });
  await level(id, 'Switch floor');
  assert.deepEqual(await titles(id), [RENDER]);
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200);
  assert.equal(jobType(id), 'clinic');
  const t = await titles(id);
  assert.equal(t.filter((x) => x === RENDER).length, 1, 'the 3D render is not duplicated');
  assert.ok(t.includes(AS_IS));
  assert.ok(['before', 'during', 'after'].every((s) => t.includes(`Switch floor — ${s}`)), 'the existing level gets its before/during/after');
  // choosing clinic again changes nothing
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200);
  assert.deepEqual(await titles(id), t);
  // clinic -> lab keeps every request
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' })).status, 200);
  assert.equal(jobType(id), 'lab');
  assert.deepEqual(await titles(id), t, 'nothing deleted');
  // and lab -> clinic again is still idempotent
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200);
  assert.deepEqual(await titles(id), t);
});

test('switching a Delivered lab job to clinic adds the walkthrough video once', async () => {
  const id = await make(dlead, { name: 'T27 switch delivered', job_type: 'lab' });
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { phase: 'delivered' })).status, 200);
  assert.ok(!(await titles(id)).includes(WALK));
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200);
  assert.equal((await titles(id)).filter((x) => x === WALK).length, 1);
});

test('who may change job_type: lead, coordinator and CEO yes; a member 403; another department 403; bad value 400', async () => {
  const id = await make(dlead, { name: 'T27 perms', job_type: 'clinic' });
  const r = await dmem.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' });
  assert.equal(r.status, 403); assert.equal(jobType(id), 'clinic', 'a refused change changes nothing');
  assert.equal((await slead.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' })).status, 403);
  assert.equal((await ceo.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' })).status, 200); assert.equal(jobType(id), 'lab');
  assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200); assert.equal(jobType(id), 'clinic');
  for (const v of ['other', '', null, 3, ['lab']]) {
    const bad = await dlead.req('PATCH', `/api/projects/${id}`, { job_type: v });
    assert.equal(bad.status, 400, String(v)); assert.equal(bad.json.error, MSG);
  }
  assert.equal(jobType(id), 'clinic');
  // a member keeps the phase right, but a request that also carries job_type is refused as a whole
  assert.equal((await dmem.req('PATCH', `/api/projects/${id}`, { phase: 'review', job_type: 'clinic' })).status, 403);
  assert.equal((await ceo.req('GET', `/api/projects/${id}`)).json.project.phase, 'brief', 'the phase was not applied either');
  assert.equal((await dmem.req('PATCH', `/api/projects/${id}`, { phase: 'review' })).status, 200);
});

test('PATCH job_type on a Sales project is ignored (no Photo requests there)', async () => {
  const id = (await admin.req('POST', '/api/projects', { name: 'T27 sales patch', department_id: SALES })).json.id;
  assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' })).status, 200);
  assert.equal(jobType(id), null);
});

test('the Marketing pipeline rows and the project detail carry job_type', async () => {
  const lab = await make(dlead, { name: 'T27 pipe lab', job_type: 'lab' });
  const cl = await make(dlead, { name: 'T27 pipe clinic', job_type: 'clinic' });
  const rows = (await mkt.req('GET', '/api/mkt/pipeline')).json.projects;
  assert.equal(rows.find((p) => p.id === lab).job_type, 'lab');
  assert.equal(rows.find((p) => p.id === cl).job_type, 'clinic');
  assert.equal((await dlead.req('GET', `/api/projects/${lab}`)).json.project.job_type, 'lab');
});

test('fix round 1: a non-shots department ignores any job_type on PATCH; an archived project is a 409', async () => {
  const id = (await admin.req('POST', '/api/projects', { name: 'T27 sales garbage', department_id: SALES })).json.id;
  for (const v of ['garbage', null, '', 7]) {
    assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { job_type: v })).status, 200, String(v));
    assert.equal(jobType(id), null);
  }
  const arch = await make(dlead, { name: 'T27 archived', job_type: 'lab' });
  assert.equal((await ceo.req('PATCH', `/api/projects/${arch}`, { archived: 1 })).status, 200);
  const r = await dlead.req('PATCH', `/api/projects/${arch}`, { job_type: 'clinic' });
  assert.equal(r.status, 409, r.text); assert.equal(jobType(arch), 'lab');
});

test('fix round 1: PATCH is all or nothing - a refused field leaves job_type and the shots untouched', async () => {
  const id = await make(dlead, { name: 'T27 atomic', job_type: 'lab' });
  const t0 = await titles(id);
  const bad = await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic', phase: 'bogus' });
  assert.equal(bad.status, 400, bad.text);
  assert.equal(jobType(id), 'lab'); assert.deepEqual(await titles(id), t0, 'no new shots');
  // a lead cannot archive: refused as a whole, not after the job type was switched
  const arch = await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic', archived: 1 });
  assert.equal(arch.status, 403, arch.text);
  assert.equal(jobType(id), 'lab'); assert.deepEqual(await titles(id), t0);
  assert.equal((await ceo.req('GET', `/api/projects/${id}`)).json.project.archived, 0);
});

test('fix round 1: saving a pre-1.2 (NULL) project as clinic writes and logs nothing', async () => {
  const id = await make(dlead, { name: 'T27 null edit', job_type: 'clinic' });
  withDb(d.dataDir, (db) => db.prepare('UPDATE projects SET job_type=NULL WHERE id=?').run(id));
  const edited = () => withDb(d.dataDir, (db) => db.prepare("SELECT COUNT(*) AS n FROM activity WHERE action='project_edited' AND project_id=?").get(id).n);
  const t0 = await titles(id);
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'clinic' })).status, 200);
  assert.equal(jobType(id), null, 'the legacy row is not rewritten'); assert.equal(edited(), 0, 'no project_edited row'); assert.deepEqual(await titles(id), t0);
  // a real change is still written and logged once
  assert.equal((await dlead.req('PATCH', `/api/projects/${id}`, { job_type: 'lab' })).status, 200);
  assert.equal(jobType(id), 'lab'); assert.equal(edited(), 1);
});