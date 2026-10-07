// Task 9: department isolation and tool switches (A4 pipeline-only Marketing, A5 Documents tool, A15 unknown department,
// A16 Projects tool on project creation, A17 Photo requests only to departments that have the tool or are Marketing).
// Run: node --test tests/api/access-tools.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PDF = Buffer.from('%PDF-1.4\n%test\n');
let d, admin, ceo, mkt, acc, rec, smem, recLead, salesP, designP;
const notes = async (c) => (await c.req('GET', '/api/notifications')).json.notifications;
const titles = async (c) => (await notes(c)).map((n) => n.title);
const deptId = async (c) => (await c.req('GET', '/api/me')).json.user.department_id;

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); mkt = await as(d, 'mkt'); acc = await as(d, 'acc'); rec = await as(d, 'rec'); smem = await as(d, 'smem');
  recLead = (await newUser(d, admin, { role: 'lead', department_id: await deptId(rec), name: 'Task9 Reception Lead' })).client;
  salesP = (await admin.req('POST', '/api/projects', { name: 'Task9 sales project', department_id: 5 })).json.id;
  designP = (await admin.req('POST', '/api/projects', { name: 'Task9 design project', department_id: 1 })).json.id;
  assert.ok(salesP && designP);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('A4: Marketing sees only pipeline projects', async () => {
  assert.equal((await mkt.req('GET', `/api/projects/${salesP}/shots`)).status, 403);
  assert.equal((await mkt.req('GET', `/api/projects/${designP}/shots`)).status, 403, 'Marketing has no Photos tab; it uses the pipeline page');
  assert.equal((await mkt.req('GET', `/api/mkt/projects/${salesP}`)).status, 404);
  assert.equal((await mkt.req('GET', `/api/mkt/projects/${designP}`)).status, 200);
  assert.ok((await mkt.upload(`/api/mkt/upload?line=turnkey&project=${salesP}`, 'a.jpg', JPG)).status >= 400);
  assert.equal((await mkt.upload(`/api/mkt/upload?line=turnkey&project=${designP}`, 'a.jpg', JPG)).status, 200, 'pipeline uploads still work');
  // the oversight roles keep full sight
  assert.equal((await admin.req('GET', `/api/projects/${salesP}/shots`)).status, 200);
  assert.equal((await ceo.req('GET', `/api/projects/${designP}/shots`)).status, 200);
  assert.equal((await admin.upload(`/api/mkt/upload?line=turnkey&project=${designP}`, 'b.jpg', JPG)).status, 200);

  const before = (await notes(mkt)).length;
  await admin.req('POST', '/api/projects', { name: 'A4 sales', department_id: 5 });
  await admin.req('POST', '/api/projects', { name: 'A4 accounting', department_id: 6 });
  await admin.req('POST', '/api/projects', { name: 'A4 reception', department_id: 7 });
  const sp = (await admin.req('POST', '/api/projects', { name: 'A4 sales phase', department_id: 5 })).json.id;
  await admin.req('PATCH', `/api/projects/${sp}`, { phase: 'delivered' });
  assert.equal((await notes(mkt)).length, before, 'no alert for projects outside the content pipeline');
  assert.ok(!(await titles(mkt)).some((t) => /A4 (sales|accounting|reception)/.test(t)));
  await admin.req('POST', '/api/projects', { name: 'A4 design', department_id: 1, job_type: 'clinic' });
  assert.ok((await titles(mkt)).some((t) => t.includes('A4 design')), 'a pipeline project still alerts Marketing');
});

test('A5: Documents tool off hides the workspace list, blocks download, sends no alert', async () => {
  const dep = (await admin.req('POST', '/api/departments', { name: 'Task9 NoDocs' })).json.id; assert.ok(dep);
  assert.equal((await admin.req('PATCH', `/api/departments/${dep}`, { modules: ['projects', 'tasks'] })).status, 200);
  const nodocs = (await newUser(d, admin, { role: 'member', department_id: dep, name: 'Task9 NoDocs Member' })).client;
  const nodocsLead = (await newUser(d, admin, { role: 'lead', department_id: dep, name: 'Task9 NoDocs Lead' })).client;
  const up = await admin.upload('/api/upload?kind=document&department=all&title=Task9%20for%20all', 'all.pdf', PDF);
  assert.equal(up.status, 200); const doc = up.json.id;
  const own = await admin.upload(`/api/upload?kind=document&department=${dep}&title=Task9%20for%20nodocs`, 'own.pdf', PDF);
  assert.equal(own.status, 200); const ownDoc = own.json.id;

  assert.deepEqual((await nodocs.req('GET', '/api/documents')).json.documents, []);
  const ws = await nodocs.req('GET', `/api/departments/${dep}/workspace`);
  assert.equal(ws.status, 200); assert.deepEqual(ws.json.documents, []);
  assert.equal((await nodocs.req('GET', `/api/files/${doc}/download`)).status, 403);
  assert.equal((await nodocs.req('GET', `/api/files/${doc}/view`)).status, 403);
  assert.equal((await nodocs.req('GET', `/api/files/${ownDoc}/download`)).status, 403, 'a document addressed to the department is closed too');
  for (const c of [nodocs, nodocsLead]) assert.ok(!(await titles(c)).some((t) => t.startsWith('New document')), 'no new-document alert without the tool');

  // departments WITH the tool are unchanged
  assert.ok((await rec.req('GET', '/api/documents')).json.documents.some((x) => x.id === doc));
  assert.ok((await rec.req('GET', `/api/departments/${await deptId(rec)}/workspace`)).json.documents.some((x) => x.id === doc));
  assert.equal((await rec.req('GET', `/api/files/${doc}/download`)).status, 200);
  assert.ok((await titles(rec)).some((t) => t.includes('New document: Task9 for all')), 'departments with the tool are still alerted');
  // oversight keeps the view of every document
  assert.ok((await admin.req('GET', `/api/departments/${dep}/workspace`)).json.documents.some((x) => x.id === ownDoc));
  assert.equal((await ceo.req('GET', `/api/files/${ownDoc}/download`)).status, 200);
  assert.ok((await titles(ceo)).some((t) => t.includes('New document: Task9 for all')), 'the CEO is still alerted');
  // a document sent to the toolless department alerts nobody there
  assert.ok(!(await titles(nodocs)).some((t) => t.includes('Task9 for nodocs')));
});

test('A15: unknown department refused', async () => {
  for (const dep of ['abc', '1.9', '-1', '99999']) assert.equal((await admin.upload(`/api/upload?kind=document&department=${dep}&title=x`, 'x.pdf', PDF)).status, 400, dep);
  assert.equal((await admin.upload('/api/upload?kind=document&department=abc&title=x', 'x.pdf', PDF)).json.error, 'Unknown department.');
  assert.equal((await admin.upload('/api/upload?kind=document&department=all&title=x', 'x.pdf', PDF)).status, 200);
  assert.equal((await admin.upload('/api/upload?kind=document&department=&title=x', 'x.pdf', PDF)).status, 200);
  assert.equal((await admin.upload('/api/upload?kind=document&title=x', 'x.pdf', PDF)).status, 200);
  assert.equal((await admin.upload('/api/upload?kind=document&department=5&title=x', 'x.pdf', PDF)).status, 200);
  const shared = (await admin.req('GET', '/api/documents')).json.documents.filter((x) => x.title === 'x');
  assert.equal(shared.filter((x) => x.department_id == null).length, 3, 'only the three explicit all-departments uploads are shared with everyone');
});

test('A16: Projects tool off blocks leads, not the coordinator/CEO', async () => {
  const r = await recLead.req('POST', '/api/projects', { name: 'x', department_id: 7 });
  assert.equal(r.status, 403);
  assert.equal((await admin.req('POST', '/api/projects', { name: 'A16 override', department_id: 7 })).status, 200);
  assert.equal((await ceo.req('POST', '/api/projects', { name: 'A16 ceo override', department_id: 7 })).status, 200);
  // a lead whose department has the tool is unaffected
  const dl = await as(d, 'dlead');
  assert.equal((await dl.req('POST', '/api/projects', { name: 'A16 design lead', department_id: 1 })).status, 200);
  assert.equal((await dl.req('POST', '/api/projects', { name: 'A16 wrong dept', department_id: 2 })).status, 403);
});

test('A17: photo requests only to departments with Photo requests or Marketing', async () => {
  const site = withDb(d.dataDir, (db) => db.prepare(`SELECT id FROM departments WHERE key='site'`).get().id);
  const r = await mkt.req('POST', `/api/mkt/projects/${designP}/shots`, { title: 'x', assigned_department_id: 5 });
  assert.deepEqual([r.status, r.json.error], [400, 'That department does not have the Photo requests tool.']);
  for (const dep of [6, 7, 99999]) assert.equal((await mkt.req('POST', `/api/mkt/projects/${designP}/shots`, { title: 'x' + dep, assigned_department_id: dep })).status, 400, `dept ${dep}`);
  const names = (await mkt.req('GET', `/api/mkt/projects/${designP}`)).json.departments.map((x) => x.name);
  assert.ok(!names.includes('Sales') && !names.includes('Accounting') && !names.includes('Admin & Reception'));
  assert.ok(names.includes('Design') && names.includes('Site Engineers') && names.includes('Installation Engineers') && names.includes('Marketing'), names.join());
  // a department with the tool, and Marketing itself, are accepted
  const ok = await mkt.req('POST', `/api/mkt/projects/${designP}/shots`, { title: 'Task9 site shot', assigned_department_id: site });
  assert.equal(ok.status, 200); const shot = ok.json.id;
  assert.equal((await mkt.req('POST', `/api/mkt/projects/${designP}/shots`, { title: 'Task9 marketing shot', assigned_department_id: 4 })).status, 200);
  assert.equal((await mkt.req('POST', `/api/mkt/projects/${designP}/shots`, { title: 'Task9 unassigned shot' })).status, 200);
  // the uploader's own department must have the tool
  assert.equal((await acc.upload(`/api/mkt/upload?line=turnkey&project=${designP}&shot=${shot}`, 'a.jpg', JPG)).status, 403);
  assert.equal((await smem.upload(`/api/mkt/upload?line=turnkey&project=${designP}&shot=${shot}`, 'a.jpg', JPG)).status, 200);
  // an old request that already points at a department without the tool (made before this fix) cannot be answered from there either
  const old = withDb(d.dataDir, (db) => Number(db.prepare(`INSERT INTO mkt_shots (project_id,title,stage,kind,assigned_department_id,required,note,created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(designP, 'Task9 legacy sales shot', 'other', 'photo', 5, 1, '', new Date().toISOString()).lastInsertRowid));
  const sales = await as(d, 'sales');
  assert.equal((await sales.upload(`/api/mkt/upload?line=turnkey&project=${designP}&shot=${old}`, 'a.jpg', JPG)).status, 403);
  // Marketing and the oversight roles still upload to pipeline shots
  assert.equal((await mkt.upload(`/api/mkt/upload?line=turnkey&project=${designP}&shot=${shot}`, 'c.jpg', JPG)).status, 200);
});
