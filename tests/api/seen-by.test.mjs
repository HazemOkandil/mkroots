// Acceptance round 1, C8 (Task A5): "Seen by". Opening a request, problem, submission or paper/document records (item, person, first
// opened time) once per person in item_views. The app records requests, problems and submissions with POST /api/seen at the moment they
// are opened (drawn in their own list or the project drawer, the same moment that clears their urgent alerts); a file is recorded by the
// server when it is viewed or downloaded. The API returns seen_by: [{ name, at }] (newest first, without the viewer and without the item's
// own sender/uploader) only to the sender or uploader, the leads of the departments involved, the coordinator and the CEO. Everyone else
// never receives the field at all.
// Run: node --test tests/api/seen-by.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const DESIGN = 1, SITE = 2;
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const NAMES = { admin: 'Coordinator', ceo: 'Chief Executive', dlead: 'Taher (Design lead)', dmem: 'Nour (Designer)', slead: 'Karim (Site lead)', smem: 'Omar (Site engineer)', dmem2: 'Lina (Designer two)' };
let demo, C = {}, ids = {}, designP, siteP, salesId;

const me = async (c) => (await c.req('GET', '/api/me')).json.user.id;
const seen = (c, type, id) => c.req('POST', '/api/seen', { entity_type: type, entity_id: id });
// opens one after the other, a few ms apart, so "newest first" has one right answer
async function openAll(type, id, who) { for (const w of who) { const r = await seen(C[w], type, id); assert.equal(r.status, 200, `${w} opens ${type} ${id}: ${r.text}`); await wait(5); } }
const views = (type, id) => withDb(demo.dataDir, (db) => db.prepare(`SELECT user_id, first_at FROM item_views WHERE entity_type=? AND entity_id=? ORDER BY first_at`).all(type, id));
const ws = async (who, dept) => { const r = await C[who].req('GET', `/api/departments/${dept}/workspace`); assert.equal(r.status, 200, `${who} workspace ${dept}: ${r.text}`); return r.json; };
const proj = async (who, pid) => { const r = await C[who].req('GET', `/api/projects/${pid}`); assert.equal(r.status, 200, `${who} project ${pid}: ${r.text}`); return r.json; };
const byId = (list, id) => { const row = list.find((x) => x.id === id); assert.ok(row, `row ${id} is listed`); return row; };
const names = (row) => row.seen_by.map((v) => v.name);
// The row carries seen_by (a list of { name, at }) with exactly these names, in this order.
function hasSeen(row, expected, who) {
  assert.ok(Object.hasOwn(row, 'seen_by'), `${who} receives seen_by`);
  assert.deepEqual(names(row), expected, `${who}: the names, newest first`);
  for (const v of row.seen_by) { assert.deepEqual(Object.keys(v).sort(), ['at', 'name'], 'only the name and the time'); assert.match(v.at, /^\d{4}-\d{2}-\d{2}T/); }
}
const noSeen = (row, who) => assert.equal(Object.hasOwn(row, 'seen_by'), false, `${who} never receives seen_by`);

before(async () => {
  demo = await startDemo();
  for (const w of ['admin', 'ceo', 'dlead', 'dmem', 'slead', 'smem', 'sales']) C[w] = await as(demo, w);
  const two = await newUser(demo, C.admin, { role: 'member', department_id: DESIGN, name: NAMES.dmem2 });
  C.dmem2 = two.client;
  for (const [k, c] of Object.entries(C)) ids[k] = await me(c);
  designP = (await createProject(C.admin, { name: 'Seen design project', department_id: DESIGN })).json.id;
  siteP = (await createProject(C.admin, { name: 'Seen site project', department_id: SITE })).json.id;
  salesId = (await C.admin.req('GET', '/api/me')).json.all_departments.find((d) => d.key === 'sales').id;
  assert.ok(designP && siteP && salesId);
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('item_views exists after start-up with the planned primary key', () => {
  const cols = withDb(demo.dataDir, (db) => db.prepare(`PRAGMA table_info(item_views)`).all());
  assert.deepEqual(cols.map((c) => c.name), ['entity_type', 'entity_id', 'user_id', 'first_at']);
  assert.deepEqual(cols.filter((c) => c.pk).sort((a, b) => a.pk - b.pk).map((c) => c.name), ['entity_type', 'entity_id', 'user_id']);
});

test('request: the sender, the leads of both departments, the coordinator and the CEO see who opened it; members and other departments never get the list', async () => {
  const r = await C.smem.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'Seen request', project_id: siteP, urgency: 5 });
  assert.equal(r.status, 200, r.text); const id = r.json.id; ids.req = id;
  await openAll('request', id, ['smem', 'dlead', 'dmem', 'admin', 'ceo']); // the sender opens it first: never listed, they wrote it
  // sender (Site member): the Site Requests list and the Site project's drawer
  hasSeen(byId((await ws('smem', SITE)).requests, id), [NAMES.ceo, NAMES.admin, NAMES.dmem, NAMES.dlead], 'sender (workspace)');
  hasSeen(byId((await proj('smem', siteP)).requests, id), [NAMES.ceo, NAMES.admin, NAMES.dmem, NAMES.dlead], 'sender (project drawer)');
  // the receiving department's lead: not their own open
  hasSeen(byId((await ws('dlead', DESIGN)).requests, id), [NAMES.ceo, NAMES.admin, NAMES.dmem], 'receiving lead');
  // the sending department's lead (a department involved)
  hasSeen(byId((await ws('slead', SITE)).requests, id), [NAMES.ceo, NAMES.admin, NAMES.dmem, NAMES.dlead], 'sending lead');
  // a member of the receiving department: the row, never the list
  noSeen(byId((await ws('dmem', DESIGN)).requests, id), 'receiving member');
  // a member of an unrelated department: cannot open the department, the request is not in their own lists, and cannot record it
  assert.equal((await C.sales.req('GET', `/api/departments/${DESIGN}/workspace`)).status, 403);
  assert.equal((await ws('sales', salesId)).requests.some((x) => x.id === id), false);
  assert.equal((await seen(C.sales, 'request', id)).status, 403, 'an unrelated member cannot record an open');
  // the coordinator (overview and workspace) and the CEO
  const ov = await C.admin.req('GET', '/api/overview'); assert.equal(ov.status, 200);
  hasSeen(byId(ov.json.requests, id), [NAMES.ceo, NAMES.dmem, NAMES.dlead], 'coordinator (overview)');
  hasSeen(byId((await ws('admin', DESIGN)).requests, id), [NAMES.ceo, NAMES.dmem, NAMES.dlead], 'coordinator (workspace)');
  hasSeen(byId((await ws('ceo', SITE)).requests, id), [NAMES.admin, NAMES.dmem, NAMES.dlead], 'CEO');
  assert.equal(views('request', id).length, 5, 'one row per person, the refused one not stored');
});

test('request to a department with no lead: its members do not get the list; the coordinator and CEO do', async () => {
  const r = await C.dmem.req('POST', '/api/requests', { to_department_id: salesId, title: 'Seen request to sales' });
  assert.equal(r.status, 200, r.text); const id = r.json.id;
  await openAll('request', id, ['sales', 'admin']);
  noSeen(byId((await ws('sales', salesId)).requests, id), 'member of the lead-less receiving department');
  hasSeen(byId((await ws('dmem', DESIGN)).requests, id), [NAMES.admin, 'Hana (Sales)'], 'sender');
  hasSeen(byId((await ws('dlead', DESIGN)).requests, id), [NAMES.admin, 'Hana (Sales)'], 'sending lead');
  hasSeen(byId((await ws('ceo', salesId)).requests, id), [NAMES.admin, 'Hana (Sales)'], 'CEO');
});

test('problem: the reporter, the leads of its department and of the department it is escalated to, the coordinator and the CEO; members never', async () => {
  const r = await C.dmem.req('POST', '/api/escalations', { project_id: designP, title: 'Seen problem', escalated_to_department_id: SITE, urgency: 5 });
  assert.equal(r.status, 200, r.text); const id = r.json.id; ids.prob = id;
  await openAll('problem', id, ['slead', 'smem', 'dmem2', 'admin']);
  hasSeen(byId((await ws('dmem', DESIGN)).escalations, id), [NAMES.admin, NAMES.dmem2, NAMES.smem, NAMES.slead], 'reporter (workspace)');
  hasSeen(byId((await proj('dmem', designP)).escalations, id), [NAMES.admin, NAMES.dmem2, NAMES.smem, NAMES.slead], 'reporter (project drawer)');
  hasSeen(byId((await ws('slead', SITE)).escalations, id), [NAMES.admin, NAMES.dmem2, NAMES.smem], 'receiving (escalated-to) lead');
  hasSeen(byId((await ws('dlead', DESIGN)).escalations, id), [NAMES.admin, NAMES.dmem2, NAMES.smem, NAMES.slead], 'lead of the problem department');
  noSeen(byId((await ws('smem', SITE)).escalations, id), 'member of the escalated-to department');
  noSeen(byId((await ws('dmem2', DESIGN)).escalations, id), 'another member of the problem department');
  assert.equal((await seen(C.sales, 'problem', id)).status, 403, 'unrelated member');
  assert.equal((await ws('sales', salesId)).escalations.some((x) => x.id === id), false);
  hasSeen(byId((await C.admin.req('GET', '/api/overview')).json.escalations, id), [NAMES.dmem2, NAMES.smem, NAMES.slead], 'coordinator');
  hasSeen(byId((await ws('ceo', SITE)).escalations, id), [NAMES.admin, NAMES.dmem2, NAMES.smem, NAMES.slead], 'CEO');
});

test('submission: the person who submitted it, the department lead, the coordinator and the CEO; other members and other departments never', async () => {
  const s = await C.dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'Seen submission', signature: SIG });
  assert.equal(s.status, 200, s.text); const id = s.json.id; ids.sub = id;
  await openAll('submission', id, ['dlead', 'dmem2', 'admin']);
  const sub = async (who) => byId((await proj(who, designP)).submissions, id);
  hasSeen(await sub('dmem'), [NAMES.admin, NAMES.dmem2, NAMES.dlead], 'submitter');
  hasSeen(await sub('dlead'), [NAMES.admin, NAMES.dmem2], 'lead');
  noSeen(await sub('dmem2'), 'another member');
  hasSeen(await sub('admin'), [NAMES.dmem2, NAMES.dlead], 'coordinator');
  hasSeen(await sub('ceo'), [NAMES.admin, NAMES.dmem2, NAMES.dlead], 'CEO');
  assert.equal((await C.smem.req('GET', `/api/projects/${designP}`)).status, 403, 'another department cannot open the project');
  assert.equal((await seen(C.smem, 'submission', id)).status, 403, 'nor record the submission');
  assert.equal(views('submission', id).length, 3);
});

test('paper: viewing or downloading records it; the uploader, the department lead, the coordinator and the CEO see who did; members never', async () => {
  const up = await C.dmem.upload(`/api/upload?kind=paper&project=${designP}&title=Seen%20paper`, 'seen-paper.pdf', Buffer.from('%PDF-1.4 seen'));
  assert.equal(up.status, 200, up.text); const id = up.json.id; ids.paper = id;
  for (const [w, mode] of [['dlead', 'view'], ['dmem2', 'download'], ['admin', 'view']]) { const r = await C[w].req('GET', `/api/files/${id}/${mode}`); assert.equal(r.status, 200, `${w} ${mode}`); await wait(5); }
  assert.equal((await C.smem.req('GET', `/api/files/${id}/view`)).status, 403);
  assert.equal((await seen(C.smem, 'file', id)).status, 403);
  assert.equal(views('file', id).length, 3, 'the refused view is not stored');
  hasSeen(byId((await ws('dmem', DESIGN)).papers, id), [NAMES.admin, NAMES.dmem2, NAMES.dlead], 'uploader (Papers tab)');
  hasSeen(byId((await proj('dmem', designP)).papers, id), [NAMES.admin, NAMES.dmem2, NAMES.dlead], 'uploader (project drawer)');
  hasSeen(byId((await ws('dlead', DESIGN)).papers, id), [NAMES.admin, NAMES.dmem2], 'lead');
  noSeen(byId((await ws('dmem2', DESIGN)).papers, id), 'another member');
  noSeen(byId((await proj('dmem2', designP)).papers, id), 'another member (project drawer)');
  hasSeen(byId((await ws('admin', DESIGN)).papers, id), [NAMES.dmem2, NAMES.dlead], 'coordinator');
  hasSeen(byId((await proj('ceo', designP)).papers, id), [NAMES.admin, NAMES.dmem2, NAMES.dlead], 'CEO');
});

test('documents: a department document shows the list to that department lead and oversight; a company-wide one to oversight only', async () => {
  const dep = await C.admin.upload(`/api/upload?kind=document&department=${DESIGN}&title=Seen%20doc`, 'seen-doc.pdf', Buffer.from('%PDF-1.4 doc'));
  const all = await C.admin.upload(`/api/upload?kind=document&department=all&title=Seen%20company%20doc`, 'seen-all.pdf', Buffer.from('%PDF-1.4 all'));
  assert.equal(dep.status, 200, dep.text); assert.equal(all.status, 200, all.text);
  for (const id of [dep.json.id, all.json.id]) for (const w of ['dmem', 'dlead', 'ceo']) { assert.equal((await C[w].req('GET', `/api/files/${id}/view`)).status, 200); await wait(5); }
  const docs = async (who) => { const r = await C[who].req('GET', '/api/documents'); assert.equal(r.status, 200); return r.json.documents; };
  hasSeen(byId(await docs('dlead'), dep.json.id), [NAMES.ceo, NAMES.dmem], 'Design lead, Design document');
  noSeen(byId(await docs('dlead'), all.json.id), 'Design lead, company-wide document');
  noSeen(byId(await docs('dmem'), dep.json.id), 'member'); noSeen(byId(await docs('dmem'), all.json.id), 'member');
  hasSeen(byId(await docs('admin'), all.json.id), [NAMES.ceo, NAMES.dlead, NAMES.dmem], 'uploader and coordinator');
  hasSeen(byId(await docs('ceo'), all.json.id), [NAMES.dlead, NAMES.dmem], 'CEO');
  hasSeen(byId((await ws('dlead', DESIGN)).documents, dep.json.id), [NAMES.ceo, NAMES.dmem], 'Design lead, Documents tab');
});

test('recording is idempotent: only the first open per person is kept', async () => {
  const before = views('request', ids.req).find((v) => v.user_id === ids.dlead);
  assert.ok(before);
  await wait(10);
  for (let i = 0; i < 3; i++) assert.equal((await seen(C.dlead, 'request', ids.req)).status, 200);
  const r = await C.dlead.req('POST', '/api/seen', { items: [{ entity_type: 'request', entity_id: ids.req }, { entity_type: 'request', entity_id: ids.req }] });
  assert.equal(r.status, 200, r.text);
  const after = views('request', ids.req).filter((v) => v.user_id === ids.dlead);
  assert.equal(after.length, 1); assert.equal(after[0].first_at, before.first_at, 'the first time stays');
  // a file viewed again and downloaded: still one row, the first time
  const f0 = views('file', ids.paper).find((v) => v.user_id === ids.dlead);
  await C.dlead.req('GET', `/api/files/${ids.paper}/view`); await C.dlead.req('GET', `/api/files/${ids.paper}/download`);
  const f1 = views('file', ids.paper).filter((v) => v.user_id === ids.dlead);
  assert.equal(f1.length, 1); assert.equal(f1[0].first_at, f0.first_at);
});

test('one batch records every item this person may open, and none of the others', async () => {
  const other = await C.slead.req('POST', '/api/requests', { to_department_id: 3, title: 'Seen site-to-installation request' }); // Design cannot see it
  assert.equal(other.status, 200);
  const r = await C.dmem2.req('POST', '/api/seen', { items: [
    { entity_type: 'request', entity_id: ids.req }, { entity_type: 'problem', entity_id: ids.prob }, { entity_type: 'submission', entity_id: ids.sub },
    { entity_type: 'file', entity_id: ids.paper }, { entity_type: 'request', entity_id: other.json.id }, { entity_type: 'request', entity_id: 999999 } ] });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.recorded, 4); assert.equal(r.json.refused, 2);
  assert.ok(views('request', ids.req).some((v) => v.user_id === ids.dmem2));
  assert.ok(views('file', ids.paper).some((v) => v.user_id === ids.dmem2), 'a file can be recorded through the endpoint too');
  assert.equal(views('request', other.json.id).length, 0, 'not this person\'s to open');
  assert.equal(views('request', 999999).length, 0);
  assert.equal((await seen(C.dmem2, 'request', 999999)).status, 403, 'a single unknown item: the same answer as no access');
  // a large list in one call, and one list answer for all of it
  const many = [];
  for (let i = 0; i < 25; i++) { const x = await C.smem.req('POST', '/api/requests', { to_department_id: DESIGN, title: `Seen bulk ${i}` }); many.push(x.json.id); }
  const b = await C.dlead.req('POST', '/api/seen', { items: many.map((id) => ({ entity_type: 'request', entity_id: id })) });
  assert.equal(b.status, 200); assert.equal(b.json.recorded, 25);
  const list = (await ws('smem', SITE)).requests;
  for (const id of many) hasSeen(byId(list, id), [NAMES.dlead], 'sender, bulk');
});

test('bad bodies are refused with 400 and change nothing', async () => {
  const n = withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views`).get().n);
  for (const body of [{}, { entity_type: 'entry', entity_id: 1 }, { entity_type: 'project', entity_id: designP }, { entity_type: 'request', entity_id: 0 },
    { entity_type: 'request', entity_id: -4 }, { entity_type: 'request', entity_id: 'x' }, { entity_type: 'request', entity_id: true }, { entity_type: 'request', entity_id: 1.5 },
    { items: 'request:1' }, { items: [] }, { items: [null] }, { items: [{ entity_type: 'request', entity_id: ids.req }, { entity_type: 'nope', entity_id: 1 }] },
    { items: Array.from({ length: 501 }, () => ({ entity_type: 'request', entity_id: ids.req })) }]) {
    const r = await C.dlead.req('POST', '/api/seen', body);
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80) + ' ' + r.text);
  }
  assert.equal(withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views`).get().n), n);
  assert.equal((await new (C.dlead.constructor)(demo.base).req('POST', '/api/seen', { entity_type: 'request', entity_id: ids.req })).status, 401, 'signed out');
});

test('a submission removed and a new one given the same id does not inherit the old opens', async () => {
  const a = await C.dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'Seen reused', signature: SIG });
  await seen(C.dlead, 'submission', a.json.id);
  assert.equal((await C.dmem.req('DELETE', `/api/submissions/${a.json.id}`)).status, 200);
  await wait(10);
  const b = await C.dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'Seen reused again', signature: SIG });
  assert.equal(b.status, 200, b.text);
  const row = byId((await proj('dmem', designP)).submissions, b.json.id);
  assert.equal(b.json.id, a.json.id, "SQLite gave the new submission the removed one's id (the case this guards)");
  hasSeen(row, [], 'submitter, new submission');
});
