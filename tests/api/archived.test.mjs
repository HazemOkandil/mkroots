// Task 10 (A6, spec 17.13): an archived project accepts no new work. Removal, reading and restoring still work.
// Run: node --test tests/api/archived.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const MSG = 'This project is archived. Ask the coordinator to restore it first.';
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PDF = Buffer.from('%PDF-1.4\n%test\n');
let d, who, p, lv, sub, ownSub, paper;

// One refused call: [who, method, path, body] — an UPLOAD sends a small real file.
const call = (w, method, path, body) => (method === 'UPLOAD'
  ? who[w].upload(path, path.includes('mkt') ? 'a.jpg' : 'a.pdf', path.includes('mkt') ? JPG : PDF)
  : who[w].req(method, path, body));

before(async () => {
  d = await startDemo();
  who = {};
  for (const n of ['ceo', 'dlead', 'dmem', 'mkt']) who[n] = await as(d, n);
  who.admin = await as(d, 'admin');
  p = (await createProject(who.admin, { name: 'Task10 archived project', department_id: 1 })).json.id;
  assert.ok(p);
  lv = (await who.admin.req('POST', `/api/projects/${p}/levels`, { name: 'Level 1' })).json.id;
  assert.ok(lv);
  assert.equal((await who.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG })).status, 200);
  sub = (await who.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'To verify', signature: SIG })).json.id;
  ownSub = (await who.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'To remove', signature: SIG })).json.id;
  assert.ok(sub && ownSub);
  const up = await who.dlead.upload(`/api/upload?kind=paper&project=${p}&title=Paper`, 'p.pdf', PDF);
  assert.equal(up.status, 200); paper = up.json.id;
  assert.equal((await who.ceo.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const refused = () => [
  ['dmem', 'POST', `/api/projects/${p}/sign`, { signature: SIG }], ['dmem', 'POST', `/api/projects/${p}/submissions`, { name: 'x', signature: SIG }],
  ['dmem', 'UPLOAD', `/api/upload?kind=paper&project=${p}&title=x`], ['dmem', 'UPLOAD', `/api/upload?kind=submission&project=${p}`],
  ['dlead', 'POST', `/api/submissions/${sub}/verify`, {}], ['dlead', 'POST', `/api/submissions/${sub}/return`, { note: 'x' }],
  ['dmem', 'POST', '/api/escalations', { title: 'x', project_id: p }], ['dmem', 'POST', '/api/requests', { to_department_id: 2, title: 'x', project_id: p }],
  ['admin', 'POST', `/api/projects/${p}/levels`, { name: 'x' }], ['admin', 'PATCH', `/api/levels/${lv}`, { name: 'y' }],
  ['admin', 'PATCH', `/api/levels/${lv}`, { progress: 10 }], ['admin', 'PATCH', `/api/levels/${lv}`, { start_date: '2026-10-01' }],
  ['dlead', 'PATCH', `/api/projects/${p}`, { phase: 'review' }], ['dlead', 'PATCH', `/api/projects/${p}`, { name: 'renamed' }],
  ['mkt', 'UPLOAD', `/api/mkt/upload?line=turnkey&project=${p}`],
  ['admin', 'UPLOAD', `/api/upload?kind=document&project=${p}&title=x`], // Task 33 (Task 10 carry): a document tied to an archived project
];

test('every write route of 17.13 is refused with 409', async () => {
  for (const r of refused()) {
    const x = await call(...r);
    assert.deepEqual([x.status, x.json && x.json.error], [409, MSG], r.slice(0, 3).join(' '));
  }
});

test('a refused call changes nothing', async () => {
  const g = (await who.ceo.req('GET', `/api/projects/${p}`)).json;
  assert.equal(g.project.name, 'Task10 archived project'); assert.equal(g.project.phase, 'brief');
  assert.equal(g.levels[0].name, 'Level 1'); assert.equal(g.levels[0].progress, 0); assert.equal(g.levels[0].start_date, null);
  assert.equal(g.submissions.find((s) => s.id === sub).status, 'submitted');
  assert.equal(g.submissions.length, 2); assert.equal(g.papers.length, 1);
  assert.equal(g.escalations.length, 0); assert.equal(g.requests.length, 0);
});

test('allowed on an archived project', async () => {
  assert.equal((await who.dmem.req('DELETE', `/api/submissions/${ownSub}`)).status, 200);
  assert.equal((await who.dmem.req('DELETE', `/api/projects/${p}/sign`)).status, 200);
  assert.equal((await who.dmem.req('GET', `/api/projects/${p}`)).status, 200);
  assert.equal((await who.dmem.req('GET', `/api/files/${paper}/download`)).status, 200);
  assert.equal((await who.ceo.req('PATCH', `/api/projects/${p}`, { archived: 0 })).status, 200);
});

test('a restored project accepts work again', async () => {
  assert.equal((await who.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG })).status, 200);
  assert.equal((await who.dlead.req('POST', `/api/submissions/${sub}/verify`, {})).status, 200);
  assert.equal((await who.admin.req('PATCH', `/api/levels/${lv}`, { progress: 10 })).status, 200);
  assert.equal((await who.dlead.req('PATCH', `/api/projects/${p}`, { phase: 'review' })).status, 200);
  assert.equal((await who.dmem.upload(`/api/upload?kind=paper&project=${p}&title=y`, 'y.pdf', PDF)).status, 200);
});

test('a non-oversight user still cannot archive or restore, archived or not', async () => {
  assert.equal((await who.dlead.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 403);
  assert.equal((await who.admin.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
  assert.equal((await who.dlead.req('PATCH', `/api/projects/${p}`, { archived: 0 })).status, 403);
  assert.equal((await who.admin.req('PATCH', `/api/projects/${p}`, { archived: 0 })).status, 200);
});
