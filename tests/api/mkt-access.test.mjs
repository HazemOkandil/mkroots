// Task 30 security items (carried from Tasks 9 and 10): media and shot access follow the project.
//  - mediaAccess for a Marketing user needs oversight, the project's department in the content pipeline, or being the uploader.
//  - shot review and delete go through mktProject (a project outside the pipeline is 404 for Marketing).
//  - adding a shot, setting the publishing permission and reviewing a shot are refused with 409 on an archived project (403 first for non-Marketing).
// Run: node --test tests/api/mkt-access.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const SITE = 2, SALES = 5;
const ARCHIVED = 'This project is archived. Ask the coordinator to restore it first.';
let d, admin, ceo, mkt, smem, dmem, sales;
before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); mkt = await as(d, 'mkt'); smem = await as(d, 'smem'); dmem = await as(d, 'dmem'); sales = await as(d, 'sales');
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('media of a project outside the content pipeline is closed to Marketing, open to oversight and the uploader', async () => {
  const sp = (await createProject(admin, { name: 'Task30 sales project', department_id: SALES })).json.id; assert.ok(sp);
  const up = await admin.upload(`/api/mkt/upload?line=turnkey&project=${sp}`, 'sales-secret.jpg', JPG); assert.equal(up.status, 200, up.text);
  for (const mode of ['view', 'download']) {
    assert.equal((await mkt.req('GET', `/api/mkt/media/${up.json.id}/${mode}`)).status, 403, `marketing ${mode}`);
    assert.equal((await admin.req('GET', `/api/mkt/media/${up.json.id}/${mode}`)).status, 200, `admin ${mode}`);
    assert.equal((await ceo.req('GET', `/api/mkt/media/${up.json.id}/${mode}`)).status, 200, `ceo ${mode}`);
    assert.equal((await sales.req('GET', `/api/mkt/media/${up.json.id}/${mode}`)).status, 200, `the project's own department ${mode}`);
  }
  assert.equal((await dmem.req('GET', `/api/mkt/media/${up.json.id}/view`)).status, 403, 'another department');
  // a pipeline project (Design) stays open to Marketing, and so does the uploader's own file
  const dp = (await createProject(admin, { name: 'Task30 design project', department_id: 1 })).json.id;
  const dUp = await admin.upload(`/api/mkt/upload?line=turnkey&project=${dp}`, 'design-ok.jpg', JPG); assert.equal(dUp.status, 200, dUp.text);
  assert.equal((await mkt.req('GET', `/api/mkt/media/${dUp.json.id}/view`)).status, 200, 'Marketing opens media of a pipeline project');
  const own = await mkt.upload(`/api/mkt/upload?line=turnkey&project=${dp}`, 'mine.jpg', JPG); assert.equal(own.status, 200, own.text);
  assert.equal((await mkt.req('GET', `/api/mkt/media/${own.json.id}/download`)).status, 200, 'the uploader');
  // Marketing\'s own lines (no project) stay open to Marketing
  const dev = (await mkt.req('GET', '/api/mkt/devices')).json;
  if (dev && dev.devices && dev.devices[0]) {
    const t = await mkt.upload(`/api/mkt/upload?line=trading&device=${dev.devices[0].id}`, 'chart.jpg', JPG); assert.equal(t.status, 200, t.text);
    assert.equal((await mkt.req('GET', `/api/mkt/media/${t.json.id}/view`)).status, 200);
  }
});

test('shot review and delete follow the project: a project outside the pipeline is 404 for Marketing', async () => {
  const sp = (await createProject(admin, { name: 'Task30 sales shots', department_id: SALES })).json.id;
  const sh = (await admin.req('POST', `/api/mkt/projects/${sp}/shots`, { title: 'Sales shot', assigned_department_id: SITE })).json.id; assert.ok(sh);
  assert.equal((await smem.upload(`/api/mkt/upload?line=turnkey&project=${sp}&shot=${sh}`, 'x.jpg', JPG)).status, 200);
  const r = await mkt.req('POST', `/api/mkt/shots/${sh}/review`, { decision: 'approve' });
  assert.deepEqual([r.status, r.json.error], [404, 'Project not found.']);
  assert.equal((await mkt.req('DELETE', `/api/mkt/shots/${sh}`)).status, 404);
  assert.equal((await dmem.req('DELETE', `/api/mkt/shots/${sh}`)).status, 403, 'a non-Marketing user is still 403');
  // nothing changed, and oversight still can
  const shots = (await admin.req('GET', `/api/mkt/projects/${sp}`)).json.shots;
  assert.equal(shots.find((s) => s.id === sh).status, 'submitted');
  assert.equal((await admin.req('POST', `/api/mkt/shots/${sh}/review`, { decision: 'approve' })).status, 200);
  assert.equal((await admin.req('DELETE', `/api/mkt/shots/${sh}`)).status, 200);
  // a pipeline project keeps working for Marketing
  const dp = (await createProject(admin, { name: 'Task30 design shots', department_id: 1 })).json.id;
  const ds = (await mkt.req('POST', `/api/mkt/projects/${dp}/shots`, { title: 'Design shot', assigned_department_id: SITE })).json.id; assert.ok(ds);
  assert.equal((await smem.upload(`/api/mkt/upload?line=turnkey&project=${dp}&shot=${ds}`, 'y.jpg', JPG)).status, 200);
  assert.equal((await mkt.req('POST', `/api/mkt/shots/${ds}/review`, { decision: 'approve' })).status, 200);
  assert.equal((await mkt.req('DELETE', `/api/mkt/shots/${ds}`)).status, 200);
});

test('an archived project accepts no new shot, no permission change and no review (409); 403 still comes first', async () => {
  const p = (await createProject(admin, { name: 'Task30 archived shots', department_id: 1 })).json.id;
  const sh = (await mkt.req('POST', `/api/mkt/projects/${p}/shots`, { title: 'Before archive', assigned_department_id: SITE })).json.id;
  assert.equal((await smem.upload(`/api/mkt/upload?line=turnkey&project=${p}&shot=${sh}`, 'z.jpg', JPG)).status, 200);
  const before = (await admin.req('GET', `/api/mkt/projects/${p}`)).json.shots;
  assert.equal((await ceo.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
  const calls = [
    ['POST', `/api/mkt/projects/${p}/shots`, { title: 'After archive' }],
    ['POST', `/api/mkt/shots/${sh}/review`, { decision: 'approve' }],
    ['PATCH', `/api/mkt/projects/${p}/permission`, { permission: 'granted' }],
  ];
  for (const who of [mkt, admin]) for (const [m, path, body] of calls) {
    const r = await who.req(m, path, body);
    assert.deepEqual([r.status, r.json && r.json.error], [409, ARCHIVED], `${m} ${path}`);
  }
  for (const [m, path, body] of calls) assert.equal((await dmem.req(m, path, body)).status, 403, `403 before 409: ${m} ${path}`);
  const g = (await admin.req('GET', `/api/mkt/projects/${p}`)).json;
  assert.equal(g.shots.length, before.length, 'no shot was added'); assert.equal(g.shots.find((s) => s.id === sh).status, 'submitted'); assert.equal(g.permission.permission, 'pending');
  // restoring brings it back
  assert.equal((await ceo.req('PATCH', `/api/projects/${p}`, { archived: 0 })).status, 200);
  assert.equal((await mkt.req('POST', `/api/mkt/shots/${sh}/review`, { decision: 'approve' })).status, 200);
});

test('replacing a thumbnail and deleting a file follow the same rule as viewing it (uploader, or Marketing with access, or oversight)', async () => {
  const sp = (await createProject(admin, { name: 'Task30 sales media', department_id: SALES })).json.id;
  const up = await admin.upload(`/api/mkt/upload?line=turnkey&project=${sp}`, 'sales-thumb.jpg', JPG); assert.equal(up.status, 200, up.text);
  const thumb = (c, id) => c.req('POST', `/api/mkt/media/${id}/thumb`, undefined, { raw: JPG, headers: { 'content-type': 'application/octet-stream' } });
  assert.equal((await thumb(mkt, up.json.id)).status, 403, 'Marketing cannot replace the preview of a Sales project file');
  assert.equal((await mkt.req('DELETE', `/api/mkt/media/${up.json.id}`)).status, 403, 'nor delete it');
  assert.equal((await dmem.req('DELETE', `/api/mkt/media/${up.json.id}`)).status, 403, 'another department either');
  assert.equal((await admin.req('GET', `/api/mkt/media/${up.json.id}/view`)).status, 200, 'the file is untouched');
  assert.equal((await thumb(admin, up.json.id)).status, 200, 'the uploader (oversight) can');
  assert.equal((await thumb(ceo, up.json.id)).status, 200, 'oversight can');
  // a pipeline project: Marketing keeps its working access, and the uploader can always remove their own file
  const dp = (await createProject(admin, { name: 'Task30 design media', department_id: 1 })).json.id;
  const dUp = await admin.upload(`/api/mkt/upload?line=turnkey&project=${dp}`, 'design-thumb.jpg', JPG); assert.equal(dUp.status, 200, dUp.text);
  assert.equal((await thumb(mkt, dUp.json.id)).status, 200, 'Marketing on a pipeline project');
  const mine = await mkt.upload(`/api/mkt/upload?line=turnkey&project=${dp}`, 'mine2.jpg', JPG);
  assert.equal((await mkt.req('DELETE', `/api/mkt/media/${mine.json.id}`)).status, 200, 'the uploader');
  assert.equal((await mkt.req('DELETE', `/api/mkt/media/${dUp.json.id}`)).status, 200, 'Marketing on a pipeline project');
  assert.equal((await ceo.req('DELETE', `/api/mkt/media/${up.json.id}`)).status, 200, 'oversight');
  // Marketing's own lines (no project) still work
  const dev = (await mkt.req('GET', '/api/mkt/devices')).json.devices;
  if (dev && dev[0]) {
    const t = await mkt.upload(`/api/mkt/upload?line=trading&device=${dev[0].id}`, 'c.jpg', JPG); assert.equal(t.status, 200, t.text);
    assert.equal((await thumb(mkt, t.json.id)).status, 200); assert.equal((await mkt.req('DELETE', `/api/mkt/media/${t.json.id}`)).status, 200);
  }
});