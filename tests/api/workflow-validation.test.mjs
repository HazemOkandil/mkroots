// Task 11 (A7, A12, A13 + accepted_by, A14 server, A18, A19): workflow validation.
// Run: node --test tests/api/workflow-validation.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, DEMO, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const SITE = 2; // Site Engineers in the demo data
let d, admin, dmem, slead, smem, mkt, designA, designB, siteProject, lv;

const res = (r) => [r.status, r.json && r.json.error];
const workspace = async (c, dept) => (await c.req('GET', `/api/departments/${dept}/workspace`)).json;

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin');
  dmem = await as(d, 'dmem'); slead = await as(d, 'slead'); smem = await as(d, 'smem'); mkt = await as(d, 'mkt');
  designA = (await createProject(admin, { name: 'T11 design A', department_id: 1 })).json.id;
  designB = (await createProject(admin, { name: 'T11 design B', department_id: 1 })).json.id;
  siteProject = (await createProject(admin, { name: 'T11 site project', department_id: SITE })).json.id;
  lv = (await admin.req('POST', `/api/projects/${siteProject}/levels`, { name: 'Level 1' })).json.id;
  assert.ok(designA && designB && siteProject && lv);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('A7: a paper from another project cannot be attached; a same-project resubmission can', async () => {
  const paperOnA = (await dmem.upload(`/api/upload?kind=paper&project=${designA}&title=Paper`, 'p.pdf', PDF)).json.id;
  const subFileOnA = (await dmem.upload(`/api/upload?kind=submission&project=${designA}`, 's.pdf', PDF)).json.id;
  const fresh = (await dmem.upload(`/api/upload?kind=submission&project=${designB}`, 'f.pdf', PDF)).json.id;
  assert.ok(paperOnA && subFileOnA && fresh);
  // a fresh submission file (not yet attached anywhere) can be attached, and the first submission moves it onto project A
  assert.equal((await dmem.req('POST', `/api/projects/${designA}/submissions`, { name: 'first', file_id: subFileOnA, signature: SIG, signature_name: dmem.name })).status, 200);
  const r = await dmem.req('POST', `/api/projects/${designB}/submissions`, { name: 'x', file_id: paperOnA, signature: SIG, signature_name: dmem.name });
  assert.deepEqual([r.status, r.json.error], [400, 'Attached file not found.']);
  assert.equal((await dmem.req('POST', `/api/projects/${designA}/submissions`, { name: 'again', file_id: subFileOnA, signature: SIG, signature_name: dmem.name })).status, 200);
  // a submission file already attached to project A cannot be moved to project B
  const moved = await dmem.req('POST', `/api/projects/${designB}/submissions`, { name: 'move', file_id: subFileOnA, signature: SIG, signature_name: dmem.name });
  assert.deepEqual([moved.status, moved.json.error], [400, 'Attached file not found.']);
  assert.equal((await dmem.req('POST', `/api/projects/${designB}/submissions`, { name: 'fresh', file_id: fresh, signature: SIG, signature_name: dmem.name })).status, 200);
  // the paper stayed where it was
  const papersA = (await dmem.req('GET', `/api/projects/${designA}`)).json.papers.map((f) => f.id);
  assert.ok(papersA.includes(paperOnA));
});

test('A12: progress and level dates validated (only the fields sent)', async () => {
  const patch = async (body, c = slead) => res(await c.req('PATCH', `/api/levels/${lv}`, body));
  const post = async (body) => res(await admin.req('POST', `/api/projects/${siteProject}/levels`, body));
  const lvl = async () => (await admin.req('GET', `/api/projects/${siteProject}`)).json.levels.find((l) => l.id === lv);
  for (const progress of ['abc', '50%', null, '', '  ', [], {}, true]) assert.deepEqual(await patch({ progress }), [400, 'Progress must be a number from 0 to 100.'], JSON.stringify(progress));
  assert.equal((await lvl()).progress, 0, 'refused progress changes nothing');
  assert.deepEqual(await patch({ progress: 150 }), [200, undefined]); assert.equal((await lvl()).progress, 100);
  await patch({ progress: 49.6 }); assert.equal((await lvl()).progress, 50);
  await patch({ progress: '-3' }); assert.equal((await lvl()).progress, 0);
  assert.deepEqual(await patch({ start_date: '2026-02-30' }, admin), [400, 'Start date must be a real date (YYYY-MM-DD).']);
  assert.deepEqual(await patch({ end_date: '2026-10-1' }, admin), [400, 'End date must be a real date (YYYY-MM-DD).']);
  assert.deepEqual(await patch({ start_date: '2026-10-10', end_date: '2026-10-01' }, admin), [400, 'The end date is before the start date.']);
  assert.equal((await lvl()).start_date, null, 'a refused timeline changes nothing');
  assert.deepEqual(await patch({ start_date: '2026-10-01', end_date: '2026-10-10' }, admin), [200, undefined]);
  assert.deepEqual(await patch({ end_date: '2026-09-01' }, admin), [400, 'The end date is before the start date.'], 'one date against the stored other');
  // a valid progress sent together with a bad date is not half-saved
  assert.deepEqual(await patch({ progress: 80, start_date: '2026-13-01' }, admin), [400, 'Start date must be a real date (YYYY-MM-DD).']);
  assert.equal((await lvl()).progress, 0);
  // only the fields sent are checked: a rename works on a row that already holds odd dates
  withDb(d.dataDir, (db) => db.prepare('UPDATE levels SET start_date=?, end_date=? WHERE id=?').run('2026-12-31', '2026-01-01', lv));
  assert.equal((await admin.req('PATCH', `/api/levels/${lv}`, { name: 'Renamed only' })).status, 200);
  assert.equal((await lvl()).name, 'Renamed only');
  assert.equal((await slead.req('PATCH', `/api/levels/${lv}`, { name: 'x' })).status, 403, 'timeline stays oversight-only');
  assert.deepEqual(await post({ name: 'x', start_date: '2026-13-01' }), [400, 'Start date must be a real date (YYYY-MM-DD).']);
  assert.deepEqual(await post({ name: 'x', start_date: '2026-02-01', end_date: '2026-01-01' }), [400, 'The end date is before the start date.']);
  assert.equal((await admin.req('POST', `/api/projects/${siteProject}/levels`, { name: 'ok', start_date: '2026-01-01', end_date: '2026-02-01' })).status, 200);
  assert.equal((await admin.req('POST', `/api/projects/${siteProject}/levels`, { name: 'no dates', start_date: '', end_date: '' })).status, 200);
});

test('A13: request project must belong to the requesting department; status transitions', async () => {
  const dmemReq = async (body) => res(await dmem.req('POST', '/api/requests', body));
  for (const project_id of [siteProject, 999999]) assert.deepEqual(await dmemReq({ to_department_id: SITE, title: 'x', project_id }), [400, "Link one of the requesting department's projects."]);
  assert.equal((await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'own project', project_id: designA })).status, 200);
  // oversight may link any project (the dropdown can hold another workspace's projects)
  assert.equal((await admin.req('POST', '/api/requests', { from_department_id: 1, to_department_id: SITE, title: 'oversight', project_id: siteProject })).status, 200);
  const id = (await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'flow' })).json.id;
  const row = () => withDb(d.dataDir, (db) => db.prepare('SELECT * FROM requests WHERE id=?').get(id));
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
  let r = row();
  assert.ok(r.accepted_by && r.accepted_at); assert.equal(r.resolved_by, null); assert.equal(r.resolved_at, null);
  const acceptedBy = r.accepted_by, acceptedAt = r.accepted_at;
  const again = await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' }); assert.deepEqual(res(again), [409, 'This request is already accepted.']);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done' })).status, 200);
  r = row(); assert.ok(r.resolved_by && r.resolved_at); assert.equal(r.accepted_by, acceptedBy); assert.equal(r.accepted_at, acceptedAt);
  const back = await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' }); assert.deepEqual([back.status, back.json.error], [409, 'This request is already done.']);
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'open' })), [409, 'This request is already done.'], 'only oversight reopens');
  assert.equal((await dmem.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 403, 'permission is checked before the state');
  assert.equal((await admin.req('PATCH', `/api/requests/${id}`, { status: 'open' })).status, 200);
  r = row(); assert.equal(r.status, 'open'); assert.equal(r.resolved_by, null); assert.equal(r.resolved_at, null); assert.equal(r.accepted_by, null);
  // open -> declined directly: a reason is still required, accepted_* stay empty
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'declined' })).status, 400);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'declined', response: 'no capacity' })).status, 200);
  r = row(); assert.ok(r.resolved_by); assert.equal(r.accepted_by, null);
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'done' })), [409, 'This request is already declined.']);
});

test('accepted_by backfill runs on every start (rows written by 1.1)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-t11-'));
  try {
    let s = await startDemo({ dataDir: dir });
    const sl = await as(s, 'slead'); const dm = await as(s, 'dmem'); const mk = async (title) => (await dm.req('POST', '/api/requests', { to_department_id: SITE, title })).json.id;
    const idA = await mk('accepted'), idD = await mk('done'), idX = await mk('done, already filled'), idL = await mk('declined, no activity'), idR = await mk('accepted, resolved empty');
    for (const id of [idA, idD, idX, idR]) assert.equal((await sl.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
    for (const id of [idD, idX]) assert.equal((await sl.req('PATCH', `/api/requests/${id}`, { status: 'done' })).status, 200);
    assert.equal((await sl.req('PATCH', `/api/requests/${idL}`, { status: 'declined', response: 'no' })).status, 200);
    await s.stop();
    // what 1.1 leaves behind: accepted rows stamped through resolved_*, accepted_* never written
    const ids = withDb(dir, (db) => {
      const uid = (e) => db.prepare('SELECT id FROM users WHERE email=?').get(e).id;
      const slead = uid(DEMO.slead), ceo = uid(DEMO.ceo);
      db.prepare('UPDATE requests SET accepted_by=NULL, accepted_at=NULL, resolved_by=?, resolved_at=? WHERE id=?').run(slead, '2026-10-01T10:00:00.000Z', idA);
      db.prepare('UPDATE requests SET accepted_by=NULL, accepted_at=NULL WHERE id IN (?,?)').run(idD, idL);
      // an older acceptance by someone else must lose to the latest one
      db.prepare(`INSERT INTO activity (user_id,action,entity_type,entity_id,detail,created_at) VALUES (?,?,?,?,?,?)`).run(ceo, 'request_accepted', 'request', idD, 'old', '2020-01-01T00:00:00.000Z');
      db.prepare('UPDATE requests SET accepted_by=?, accepted_at=? WHERE id=?').run(ceo, '2026-09-09T09:09:09.000Z', idX); // already filled: must not be rewritten
      db.prepare('UPDATE requests SET accepted_by=NULL, accepted_at=NULL, resolved_by=NULL, resolved_at=NULL WHERE id=?').run(idR);
      db.prepare('DELETE FROM activity WHERE entity_type=? AND entity_id=? AND action=?').run('request', idL, 'request_accepted');
      return { slead, ceo, latest: db.prepare(`SELECT created_at FROM activity WHERE action='request_accepted' AND entity_type='request' AND entity_id=? ORDER BY created_at DESC, id DESC LIMIT 1`).get(idD).created_at };
    });
    const read = (id) => withDb(dir, (db) => db.prepare('SELECT accepted_by, accepted_at, resolved_by, resolved_at FROM requests WHERE id=?').get(id));
    for (let start = 0; start < 2; start++) { // twice: the backfill is idempotent and not a once-only step
      s = await startDemo({ dataDir: dir, args: [] });
      await s.stop(); assert.deepEqual(s.errors(), []);
      const rowA = read(idA), rowD = read(idD), rowX = read(idX), rowL = read(idL), rowR = read(idR);
      assert.equal(rowA.accepted_by, ids.slead); assert.equal(rowA.accepted_by, rowA.resolved_by); assert.equal(rowA.accepted_at, '2026-10-01T10:00:00.000Z');
      assert.equal(rowD.accepted_by, ids.slead); assert.equal(rowD.accepted_at, ids.latest);
      assert.equal(rowX.accepted_by, ids.ceo); assert.equal(rowX.accepted_at, '2026-09-09T09:09:09.000Z', 'existing values are never rewritten');
      assert.equal(rowL.accepted_by, null); assert.equal(rowR.accepted_by, null);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('A14: escalating to your own department refused', async () => {
  const dmemEsc = async (body) => res(await dmem.req('POST', '/api/escalations', body));
  assert.deepEqual(await dmemEsc({ title: 'x', escalated_to_department_id: 1 }), [400, 'Escalate to a different department, or leave it blank.']);
  assert.deepEqual(await dmemEsc({ title: 'x', escalated_to_department_id: SITE }), [200, undefined]);
  assert.deepEqual(await dmemEsc({ title: 'x' }), [200, undefined]);
  assert.deepEqual(await dmemEsc({ title: 'x', escalated_to_department_id: 9999 }), [400, 'Unknown department.']);
});

test('escalation on an archived project: department and tool checks come before the archived check', async () => {
  const p = (await createProject(admin, { name: 'T11 archived', department_id: 1 })).json.id;
  assert.equal((await admin.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
  const MSG = 'This project is archived. Ask the coordinator to restore it first.';
  // another department gets 403: a 409 would tell them the project is archived
  assert.deepEqual(res(await smem.req('POST', '/api/escalations', { title: 'x', project_id: p })), [403, 'This belongs to another department.']);
  assert.deepEqual(res(await mkt.req('POST', '/api/escalations', { title: 'x', project_id: p })), [403, 'This belongs to another department.']);
  assert.deepEqual(res(await dmem.req('POST', '/api/escalations', { title: 'x', project_id: p })), [409, MSG]);
  // the same for a request
  assert.deepEqual(res(await smem.req('POST', '/api/requests', { to_department_id: 1, title: 'x', project_id: p })), [400, "Link one of the requesting department's projects."]);
  assert.deepEqual(res(await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'x', project_id: p })), [409, MSG]);
  assert.deepEqual(res(await dmem.req('POST', '/api/escalations', { title: 'x', project_id: 999999 })), [404, 'Project not found.']);
});

test('A18: podcast recording date validated', async () => {
  const ep = async (body) => res(await mkt.req('POST', '/api/mkt/episodes', body));
  assert.deepEqual(await ep({ title: 'x', record_date: '2026-13-01' }), [400, 'Recording date must be a real date (YYYY-MM-DD).']);
  assert.deepEqual(await ep({ title: 'x', record_date: '2026-02-30' }), [400, 'Recording date must be a real date (YYYY-MM-DD).']);
  const ok = await mkt.req('POST', '/api/mkt/episodes', { title: 'y', record_date: '' }); assert.equal(ok.status, 200);
  const dated = await mkt.req('POST', '/api/mkt/episodes', { title: 'z', record_date: '2026-11-05' }); assert.equal(dated.status, 200);
  const list = async () => (await mkt.req('GET', '/api/mkt/episodes')).json.episodes;
  assert.equal((await list()).find((e) => e.id === ok.json.id).record_date, null);
  const patch = async (id, body) => res(await mkt.req('PATCH', `/api/mkt/episodes/${id}`, body));
  assert.deepEqual(await patch(dated.json.id, { record_date: 'soon' }), [400, 'Recording date must be a real date (YYYY-MM-DD).']);
  assert.equal((await list()).find((e) => e.id === dated.json.id).record_date, '2026-11-05');
  assert.deepEqual(await patch(dated.json.id, { title: 'renamed' }), [200, undefined], 'a field that is not sent is not checked');
  assert.deepEqual(await patch(dated.json.id, { record_date: '' }), [200, undefined]);
  assert.equal((await list()).find((e) => e.id === dated.json.id).record_date, null);
});

test('A19: urgency defaults and clamping', async () => {
  const esc = async (urgency) => { const id = (await dmem.req('POST', '/api/escalations', { title: 'u', ...(urgency === undefined ? {} : { urgency }) })).json.id; return (await workspace(dmem, 1)).escalations.find((e) => e.id === id).urgency; };
  const rq = async (urgency) => { const id = (await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'u', ...(urgency === undefined ? {} : { urgency }) })).json.id; return (await workspace(dmem, 1)).requests.find((e) => e.id === id).urgency; };
  assert.equal(await esc(undefined), 3); assert.equal(await esc(''), 3); assert.equal(await esc(null), 3); assert.equal(await esc('abc'), 3);
  assert.equal(await esc(0), 1); assert.equal(await esc(-5), 1); assert.equal(await esc(9), 5); assert.equal(await esc(4), 4); assert.equal(await esc('2'), 2);
  assert.equal(await rq(undefined), 2); assert.equal(await rq(''), 2); assert.equal(await rq(0), 1); assert.equal(await rq(9), 5); assert.equal(await rq(5), 5);
});
