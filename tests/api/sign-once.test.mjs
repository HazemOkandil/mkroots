// Task 24 (decision 12, spec 17.10): sign once per project. A submission can be confirmed with the signature stored when the person
// signed onto the project; a new one (typed since C1, Task A6) is checked as before and never replaces the stored one.
// Run: node --test tests/api/sign-once.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const SIG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB+UlEQVR4nO3VsQkAMAgAQfefMbWVO5gZxECaO/gZPgIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAeqjwtSdK03/8CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWLoNS76cyQzKFwAAAABJRU5ErkJggg=='; // another 600x200 PNG (a line of ink)
const NO_SIG = 'Sign onto this project first, or type your name to sign.'; // C1: no more drawing
const BAD_IMAGE = 'The signature could not be read. Type your name again.';
let d, admin, dmem;
before(async () => { d = await startDemo(); admin = await as(d, 'admin'); dmem = await as(d, 'dmem'); });
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const newProject = async (name) => { const r = await createProject(admin, { name, doctor: 'Dr. Once', department_id: 1 }); assert.equal(r.status, 200, r.text); return r.json.id; };
const row = (id) => withDb(d.dataDir, (db) => ({ ...db.prepare(`SELECT signature, signature_source FROM submissions WHERE id=?`).get(id) }));
const member = (pid) => withDb(d.dataDir, (db) => ({ ...db.prepare(`SELECT signature FROM project_members WHERE project_id=? AND user_id=(SELECT id FROM users WHERE email='designer@dentflow.local')`).get(pid) }));

test('stored PNG: the submission copies the stored signature and is marked stored', async () => {
  const p = await newProject('Once stored PNG');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Confirmed work', use_project_signature: true });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(row(r.json.id), { signature: SIG, signature_source: 'stored' });
});

test('the stored signature is copied without a validSig re-check (the demo has SVG signatures)', async () => {
  const smile = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === 'Smile Clinic #204');
  const stored = member(smile.id);
  assert.ok(stored && /^data:image\/svg\+xml/.test(stored.signature), 'the demo stores an SVG signature for Nour on Smile Clinic');
  const r = await dmem.req('POST', `/api/projects/${smile.id}/submissions`, { name: 'Confirmed with demo SVG', use_project_signature: true });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(row(r.json.id), { signature: stored.signature, signature_source: 'stored' });
  // an SVG as a new signature is still refused by the image check (the typed name is right, so the image is what is refused)
  const bad = await dmem.req('POST', `/api/projects/${smile.id}/submissions`, { name: 'Drawn SVG', signature: stored.signature, signature_name: dmem.name });
  assert.equal(bad.status, 400, bad.text);
  assert.equal(bad.json.error, BAD_IMAGE);
});

test('no stored signature: 400 with the exact message, and nothing is written', async () => {
  const p = await newProject('Once unsigned');
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Nothing stored', use_project_signature: true });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, NO_SIG);
  assert.equal(withDb(d.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM submissions WHERE project_id=?`).get(p).n), 0);
});

test('someone else\'s stored signature is not used: the person must have signed this project themselves', async () => {
  const p = await newProject('Once other person');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const lead = await as(d, 'dlead');
  const r = await lead.req('POST', `/api/projects/${p}/submissions`, { name: 'Not mine', use_project_signature: true });
  assert.equal(r.status, 400, r.text);
  assert.equal(r.json.error, NO_SIG);
});

test('after "Remove my signature" (DELETE /sign) the next submission asks for a new signature', async () => {
  const p = await newProject('Once removed');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  assert.equal((await dmem.req('DELETE', `/api/projects/${p}/sign`)).status, 200);
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'After remove', use_project_signature: true });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, NO_SIG);
});

test('a new (typed) signature leaves signature_source NULL and never replaces the stored one', async () => {
  const p = await newProject('Once drawn');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Drawn work', signature: SIG2, signature_name: dmem.name });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(row(r.json.id), { signature: SIG2, signature_source: null });
  assert.equal(member(p).signature, SIG, 'project_members.signature is unchanged');
  // a new signature's image is still validated (with the right typed name, so the image check is what refuses it)
  const junk = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Junk', signature: 'hello', signature_name: dmem.name });
  assert.equal(junk.status, 400); assert.equal(junk.json.error, BAD_IMAGE);
  // and "use_project_signature" must be literally true
  const loose = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Loose flag', use_project_signature: 'yes' });
  assert.equal(loose.status, 400, loose.text);
});

test('the activity detail ends with (confirmed with stored signature) only for a stored one', async () => {
  const p = await newProject('Once activity');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const a = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Stored one', use_project_signature: true });
  const b = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Drawn one', signature: SIG, signature_name: dmem.name });
  assert.equal(a.status, 200, a.text); assert.equal(b.status, 200, b.text);
  const feed = (await admin.req('GET', `/api/activity?project=${p}`)).json.activity.filter((x) => x.action === 'submission_added');
  const stored = feed.find((x) => x.entity_id === a.json.id), drawn = feed.find((x) => x.entity_id === b.json.id);
  assert.equal(stored.detail, 'Stored one — Once activity (confirmed with stored signature)');
  assert.ok(stored.detail.endsWith('(confirmed with stored signature)'));
  assert.equal(drawn.detail, 'Drawn one — Once activity');
});

test('the project detail carries signature_source so the drawer can say how it was confirmed', async () => {
  const p = await newProject('Once detail');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const a = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Stored detail', use_project_signature: true });
  const detail = (await dmem.req('GET', `/api/projects/${p}`)).json;
  assert.equal(detail.submissions.find((s) => s.id === a.json.id).signature_source, 'stored');
});

test('the existing guards on the route are unchanged: an archived project and another department still refuse', async () => {
  const p = await newProject('Once guards');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const smem = await as(d, 'smem');
  assert.equal((await smem.req('POST', `/api/projects/${p}/submissions`, { name: 'Other dept', use_project_signature: true })).status, 403);
  assert.equal((await admin.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Archived', use_project_signature: true });
  assert.ok(r.status >= 400 && r.status < 500, `${r.status} ${r.text}`);
});
