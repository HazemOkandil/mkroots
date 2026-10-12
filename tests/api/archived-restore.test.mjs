// Task 35 fix round (I3): the coordinator and CEO can list a department's archived projects and restore one; nobody else can.
// Run: node --test tests/api/archived-restore.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const DESIGN = 1;
const A6 = 'This project is archived. Ask the coordinator to restore it first.';
let d, who, p;
const ws = (w) => who[w].req('GET', `/api/departments/${DESIGN}/workspace`);
const ids = (rows) => (rows || []).map((r) => r.id);

before(async () => {
  d = await startDemo();
  who = {};
  for (const n of ['ceo', 'dlead', 'dmem']) who[n] = await as(d, n);
  who.admin = await as(d, 'admin');
  p = (await createProject(who.admin, { name: 'Restore me', doctor: 'Dr. Back', department_id: DESIGN })).json.id;
  assert.ok(p);
  assert.equal((await who.admin.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('archived_projects: the coordinator and CEO get the department\'s archived projects; a lead and a member get no such list', async () => {
  for (const w of ['admin', 'ceo']) {
    const r = await ws(w); assert.equal(r.status, 200, r.text);
    assert.ok(ids(r.json.archived_projects).includes(p), `${w} sees the archived project in archived_projects`);
    assert.ok(!ids(r.json.projects).includes(p), `${w}: it is not in the live list`);
    const row = r.json.archived_projects.find((x) => x.id === p);
    assert.deepEqual([row.name, row.doctor, row.department_name], ['Restore me', 'Dr. Back', 'Design']);
  }
  for (const w of ['dlead', 'dmem']) {
    const r = await ws(w); assert.equal(r.status, 200, r.text);
    assert.equal(r.json.archived_projects, undefined, `${w} gets no archived list`);
    assert.ok(!ids(r.json.projects).includes(p));
  }
});

test('a lead or member cannot un-archive (403, nothing changes); the A6 message still guards the work', async () => {
  for (const w of ['dlead', 'dmem']) {
    for (const v of [false, 0]) {
      const r = await who[w].req('PATCH', `/api/projects/${p}`, { archived: v });
      assert.equal(r.status, 403, `${w} archived:${v}`);
      assert.equal(r.json.error, 'Only the coordinator or CEO can restore projects.');
    }
  }
  assert.equal((await who.admin.req('GET', `/api/projects/${p}`)).json.project.archived, 1, 'still archived');
  const sign = await who.dmem.req('POST', `/api/projects/${p}/sign`, { signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=', signature_name: who.dmem.name });
  assert.deepEqual([sign.status, sign.json.error], [409, A6]);
  const arch = await who.dlead.req('PATCH', `/api/projects/${p}`, { archived: 1 });
  assert.deepEqual([arch.status, arch.json.error], [403, 'Only the coordinator or CEO can archive projects.'], 'the archive wording is unchanged');
});

test('the CEO restores with archived:false: the project is live again, leaves archived_projects and the restore is in the activity feed', async () => {
  const r = await who.ceo.req('PATCH', `/api/projects/${p}`, { archived: false });
  assert.equal(r.status, 200, r.text);
  assert.equal((await who.admin.req('GET', `/api/projects/${p}`)).json.project.archived, 0);
  const w = await ws('admin');
  assert.ok(ids(w.json.projects).includes(p), 'back in the live list');
  assert.ok(!ids(w.json.archived_projects).includes(p), 'gone from the archived list');
  assert.ok(ids((await ws('dmem')).json.projects).includes(p), 'the department sees it again');
  const act = (await who.admin.req('GET', '/api/activity')).json.activity;
  assert.ok(act.some((a) => a.action === 'project_restored' && a.entity_id === p), 'project_restored logged');
  assert.equal((await who.dmem.req('POST', `/api/projects/${p}/sign`, { signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=', signature_name: who.dmem.name })).status, 200, 'it takes work again');
});
