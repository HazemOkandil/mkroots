// Task 13 (U4): project rows carry the counts the "N of M checklist items verified" line needs. No schema change; all computed.
// Run: node --test tests/api/project-rows.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
let d, admin, ceo, dmem;
before(async () => { d = await startDemo(); admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); dmem = await as(d, 'dmem'); });
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const rows = async () => (await admin.req('GET', '/api/overview')).json.projects;
const byName = async (n) => (await rows()).find((p) => p.name === n);

test('tpl_total, tpl_verified and extra_verified for the demo project', async () => {
  const p = await byName('Smile Clinic #204');
  assert.deepEqual([p.tpl_total, p.tpl_verified, p.extra_verified, p.added, p.done], [4, 1, 0, 1, 1]);
});

test('an extra verified submission counts as extra, a verified checklist item as a checklist item, and only the latest submission of an item counts', async () => {
  const p = await byName('Smile Clinic #204');
  const extra = await dmem.req('POST', `/api/projects/${p.id}/submissions`, { name: 'Extra render', signature: SIG, signature_name: dmem.name });
  assert.equal(extra.status, 200, extra.text);
  assert.equal((await ceo.req('POST', `/api/submissions/${extra.json.id}/verify`, { note: 'ok' })).status, 200);
  let r = await byName('Smile Clinic #204');
  assert.deepEqual([r.tpl_total, r.tpl_verified, r.extra_verified, r.added, r.done], [4, 1, 1, 1, 2]);
  // return the waiting 3D Model, resubmit it, then verify the new one: the item counts once, from its latest submission
  const detail = (await admin.req('GET', `/api/projects/${p.id}`)).json;
  const model = detail.templates.find((t) => t.name === '3D Model');
  const first = detail.submissions.find((s) => s.template_id === model.id);
  assert.equal((await ceo.req('POST', `/api/submissions/${first.id}/return`, { note: 'redo' })).status, 200);
  r = await byName('Smile Clinic #204');
  assert.deepEqual([r.tpl_verified, r.added], [1, 0], 'a returned item is not verified and not waiting');
  const again = await dmem.req('POST', `/api/projects/${p.id}/submissions`, { template_id: model.id, name: '3D Model', signature: SIG, signature_name: dmem.name });
  assert.equal(again.status, 200, again.text);
  assert.equal((await ceo.req('POST', `/api/submissions/${again.json.id}/verify`, { note: '' })).status, 200);
  r = await byName('Smile Clinic #204');
  assert.deepEqual([r.tpl_total, r.tpl_verified, r.extra_verified, r.added, r.done], [4, 2, 1, 0, 3]);
});

test('a department without checklist items has tpl_total 0 and every verified submission is extra', async () => {
  const made = await createProject(admin, { name: 'Rows Sales project', doctor: 'Dr. R', department_id: 5 });
  assert.equal(made.status, 200, made.text);
  const s = await admin.req('POST', `/api/projects/${made.json.id}/submissions`, { name: 'Price list', signature: SIG, signature_name: admin.name });
  assert.equal(s.status, 200, s.text);
  assert.equal((await ceo.req('POST', `/api/submissions/${s.json.id}/verify`, { note: '' })).status, 200);
  const r = await byName('Rows Sales project');
  assert.deepEqual([r.tpl_total, r.tpl_verified, r.extra_verified, r.done], [0, 0, 1, 1]);
});
