// Task 25 (spec 7.3, 17.11): requests show who accepted, and "done" can carry a note and a file the requesting department can open.
// Run: node --test tests/api/requests.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const PDF = Buffer.from('%PDF-1.4\n%done file\n');
const DESIGN = 1, SITE = 2; // demo departments
const NOT_FOUND = 'Attached file not found.';
let d, admin, dmem, dlead, slead, smem, mkt, designProject;

const res = (r) => [r.status, r.json && r.json.error];
const workspace = async (c, dept) => (await c.req('GET', `/api/departments/${dept}/workspace`)).json;
const newRequest = async (title = 'Chair layout') => { const r = await dmem.req('POST', '/api/requests', { to_department_id: SITE, title }); assert.equal(r.status, 200, r.text); return r.json.id; };
const rowOf = async (id, c = dmem) => (await workspace(c, DESIGN)).requests.find((x) => x.id === id);
const upload = async (c, name = 'done.pdf', buf = PDF) => { const r = await c.upload('/api/upload?kind=submission', name, buf); assert.equal(r.status, 200, r.text); return r.json.id; };

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin');
  dmem = await as(d, 'dmem'); dlead = await as(d, 'dlead'); slead = await as(d, 'slead'); smem = await as(d, 'smem'); mkt = await as(d, 'mkt');
  designProject = (await createProject(admin, { name: 'T25 design project', department_id: DESIGN })).json.id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('accept: the row shows who accepted and when; the finisher stays empty until done or declined', async () => {
  const id = await newRequest('accept me');
  let row = await rowOf(id);
  assert.deepEqual([row.accepted_by_name, row.accepted_at, row.done_by_name, row.resolved_at, row.done_file], [null, null, null, null, null]);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
  row = await rowOf(id);
  assert.equal(typeof row.accepted_by_name, 'string'); assert.ok(row.accepted_by_name.length > 0);
  assert.match(row.accepted_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(row.done_by_name, null); assert.equal(row.resolved_at, null); assert.equal(row.done_file, null);
  // the same fields come from the receiving department's workspace and the project drawer
  const site = (await workspace(slead, SITE)).requests.find((x) => x.id === id);
  assert.equal(site.accepted_by_name, row.accepted_by_name);
  // done: who accepted stays, who finished and when are filled
  assert.equal((await smem.req('PATCH', `/api/requests/${id}`, { status: 'done' })).status, 403, 'a plain member of the receiving department is not the handler');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', response: 'finished' })).status, 200);
  row = await rowOf(id);
  assert.equal(row.accepted_by_name, site.accepted_by_name); assert.equal(row.done_by_name, site.accepted_by_name);
  assert.match(row.resolved_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(row.response, 'finished'); assert.equal(row.done_file, null);
});

test('project drawer and overview rows carry the same new fields', async () => {
  const mk = await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'drawer row', project_id: designProject });
  assert.equal(mk.status, 200, mk.text);
  assert.equal((await slead.req('PATCH', `/api/requests/${mk.json.id}`, { status: 'accepted' })).status, 200);
  const proj = (await dmem.req('GET', `/api/projects/${designProject}`)).json.requests.find((x) => x.id === mk.json.id);
  assert.ok(proj.accepted_by_name && proj.accepted_at); assert.equal(proj.done_file, null);
  const ov = (await admin.req('GET', '/api/overview')).json.requests.find((x) => x.id === mk.json.id);
  assert.equal(ov.accepted_by_name, proj.accepted_by_name); assert.equal(ov.done_file, null);
});

test('done with a note and a file: stored, and the requesting department can download it, an unrelated one cannot', async () => {
  const id = await newRequest('with file');
  const fid = await upload(slead, 'chair-layout.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', response: 'Layout attached', done_file_id: fid })).status, 200);
  const row = await rowOf(id);
  assert.equal(row.response, 'Layout attached');
  assert.deepEqual({ ...row.done_file }, { id: fid, original_name: 'chair-layout.pdf', can_open: true });
  assert.equal(row.status, 'done');
  // requesting department (member and lead) and receiving department
  for (const [who, c] of [['requesting member', dmem], ['requesting lead', dlead], ['handler', slead], ['receiving member', smem], ['admin', admin]]) {
    const r = await c.req('GET', `/api/files/${fid}/download`);
    assert.equal(r.status, 200, who); assert.equal(r.text, PDF.toString());
    assert.equal((await c.req('GET', `/api/files/${fid}/view`)).status, 200, who + ' view');
  }
  // an unrelated department
  assert.equal((await mkt.req('GET', `/api/files/${fid}/download`)).status, 403);
  assert.equal((await mkt.req('GET', `/api/files/${fid}/view`)).status, 403);
  // the unrelated department does not see the row either
  assert.equal((await mkt.req('GET', `/api/departments/${DESIGN}/workspace`)).status, 403);
});

test('access is not widened for other files: an ordinary submission file of the handler stays closed to the requester', async () => {
  const id = await newRequest('widening');
  const other = await upload(slead, 'other.pdf'); const linked = await upload(slead, 'linked.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: linked })).status, 200);
  assert.equal((await dmem.req('GET', `/api/files/${other}/download`)).status, 403, 'an unlinked file of the same handler');
  assert.equal((await dmem.req('GET', `/api/files/${linked}/download`)).status, 200);
  // a request that finished without a file opens nothing
  const plain = await newRequest('no file');
  assert.equal((await slead.req('PATCH', `/api/requests/${plain}`, { status: 'done' })).status, 200);
  assert.equal((await dmem.req('GET', `/api/files/${other}/download`)).status, 403);
});

test('linking a file: only the handler, only their own fresh file, only when marking done', async () => {
  const id = await newRequest('link rules');
  const mine = await upload(slead, 'mine.pdf');
  // a non-handler cannot link a file (and nothing changes)
  for (const c of [dmem, smem, mkt]) assert.equal((await c.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: mine })).status, 403);
  assert.equal((await rowOf(id)).status, 'open');
  // the handler linking someone else's file
  const theirs = await upload(dmem, 'theirs.pdf');
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: theirs })), [400, NOT_FOUND]);
  // unknown id, junk, a paper, a shared document
  for (const bad of [999999, 'abc', -1]) assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: bad })), [400, NOT_FOUND], String(bad));
  const paper = (await slead.upload(`/api/upload?kind=paper&department=${SITE}&title=P`, 'paper.pdf', PDF)).json.id;
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: paper })), [400, NOT_FOUND], 'only a submission-kind file');
  // a file already attached to a submission
  const subFile = await upload(dmem, 'sub.pdf');
  assert.equal((await dmem.req('POST', `/api/projects/${designProject}/submissions`, { name: 'attached elsewhere', file_id: subFile, signature: SIG, signature_name: dmem.name })).status, 200);
  const sl2 = await upload(slead, 'sl2.pdf');
  const siteProject = (await createProject(admin, { name: 'T25 site project', department_id: SITE })).json.id;
  assert.equal((await slead.req('POST', `/api/projects/${siteProject}/submissions`, { name: 'site sub', file_id: sl2, signature: SIG, signature_name: slead.name })).status, 200);
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: sl2 })), [400, NOT_FOUND], 'already attached to a submission');
  // a file already attached to another request
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: mine })).status, 200);
  const id2 = await newRequest('second');
  assert.deepEqual(res(await slead.req('PATCH', `/api/requests/${id2}`, { status: 'done', done_file_id: mine })), [400, NOT_FOUND], 'already the done file of another request');
  // a file only travels with "done"
  const fresh = await upload(slead, 'fresh.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${id2}`, { status: 'accepted', done_file_id: fresh })).status, 400);
  assert.equal((await slead.req('PATCH', `/api/requests/${id2}`, { status: 'declined', response: 'no', done_file_id: fresh })).status, 400);
  assert.equal((await rowOf(id2)).status, 'open', 'a refused change writes nothing');
  assert.equal((await slead.req('PATCH', `/api/requests/${id2}`, { status: 'done', done_file_id: fresh })).status, 200);
  assert.equal((await rowOf(id2)).done_file.id, fresh);
  // no file at all stays fine, and a null/empty value means "no file"
  const id3 = await newRequest('empty value');
  assert.equal((await slead.req('PATCH', `/api/requests/${id3}`, { status: 'done', done_file_id: null })).status, 200);
  assert.equal((await rowOf(id3)).done_file, null);
});

test('A7: the done file cannot be used in a submission any more', async () => {
  const id = await newRequest('a7');
  const fid = await upload(slead, 'a7.pdf');
  const siteProject = (await createProject(admin, { name: 'T25 A7 site', department_id: SITE })).json.id;
  // before linking it is a fresh file and could be attached
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: fid })).status, 200);
  const r = await slead.req('POST', `/api/projects/${siteProject}/submissions`, { name: 'reuse done file', file_id: fid, signature: SIG, signature_name: slead.name });
  assert.deepEqual(res(r), [400, NOT_FOUND]);
  assert.equal(withDb(d.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM submissions WHERE file_id=?`).get(fid).n), 0);
  // an unrelated fresh file still works
  const other = await upload(slead, 'a7-other.pdf');
  assert.equal((await slead.req('POST', `/api/projects/${siteProject}/submissions`, { name: 'fresh file', file_id: other, signature: SIG, signature_name: slead.name })).status, 200);
});

test('reopening clears who accepted, the finisher and the done file; the file can be reused afterwards', async () => {
  const id = await newRequest('reopen');
  const fid = await upload(slead, 'reopen.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: fid })).status, 200);
  assert.equal((await admin.req('PATCH', `/api/requests/${id}`, { status: 'open' })).status, 200);
  const row = await rowOf(id);
  assert.deepEqual([row.status, row.accepted_by_name, row.accepted_at, row.done_by_name, row.resolved_at, row.done_file], ['open', null, null, null, null, null]);
  // the file is free again: it can be linked once more
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: fid })).status, 200);
  assert.equal((await rowOf(id)).done_file.id, fid);
});

test('decline with a reason: stored, status declined, the label data is on the row', async () => {
  const id = await newRequest('decline me');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'declined' })).status, 400, 'a reason is required');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'declined', response: 'No capacity this month' })).status, 200);
  const row = await rowOf(id);
  assert.equal(row.status, 'declined'); assert.equal(row.response, 'No capacity this month');
  assert.equal(row.accepted_by_name, null); assert.ok(row.done_by_name); assert.equal(row.done_file, null);
});

test('accepted_by backfill (every start): a 1.1-style row is filled, a request reopened after its last acceptance is not', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-t25-'));
  try {
    let s = await startDemo({ dataDir: dir });
    const sl = await as(s, 'slead'); const ad = await as(s, 'admin'); const dm = await as(s, 'dmem');
    const read = (id) => withDb(dir, (db) => ({ ...db.prepare('SELECT accepted_by, accepted_at, status FROM requests WHERE id=?').get(id) }));
    const mk = async (title) => (await dm.req('POST', '/api/requests', { to_department_id: SITE, title })).json.id;
    const patch = async (id, c, body) => assert.equal((await c.req('PATCH', `/api/requests/${id}`, body)).status, 200);
    const legacy = await mk('1.1 style: accepted then done');
    const reopened = await mk('accepted, reopened, declined');
    const again = await mk('accepted, reopened, accepted again, done');
    await patch(legacy, sl, { status: 'accepted' }); await patch(legacy, sl, { status: 'done' });
    await patch(reopened, sl, { status: 'accepted' }); await patch(reopened, ad, { status: 'open' }); await patch(reopened, sl, { status: 'declined', response: 'no capacity' });
    await patch(again, sl, { status: 'accepted' }); await patch(again, ad, { status: 'open' }); await patch(again, sl, { status: 'accepted' }); await patch(again, sl, { status: 'done' });
    assert.equal(read(reopened).accepted_by, null, 'a reopen clears accepted_by and the later decline does not refill it');
    assert.ok(read(legacy).accepted_by && read(again).accepted_by);
    await s.stop();
    // what 1.1 leaves behind: finished rows whose accepted_* were never written
    withDb(dir, (db) => db.prepare(`UPDATE requests SET accepted_by=NULL, accepted_at=NULL WHERE id IN (?,?)`).run(legacy, again));
    for (let start = 0; start < 2; start++) { // twice: it runs on every start and is idempotent
      s = await startDemo({ dataDir: dir, args: [] }); await s.stop(); assert.deepEqual(s.errors(), []);
      assert.ok(read(legacy).accepted_by, 'a 1.1-style row is backfilled from the latest acceptance');
      assert.ok(read(again).accepted_by, 'accepted again after the reopen: the newer acceptance counts');
      assert.equal(read(reopened).accepted_by, null, 'reopened after its last acceptance: not refilled');
      assert.equal(read(reopened).accepted_at, null);
    }
    assert.equal(withDb(dir, (db) => db.prepare(`SELECT COUNT(*) n FROM settings WHERE key LIKE 'migr_accepted%'`).get().n), 0, 'no once-only flag');
    // the index the backfill lookups use exists
    assert.ok(withDb(dir, (db) => db.prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name='idx_activity_entity'`).get()));
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

// Fix round 1 (M2): a done file stays open only while the request IS done (a 1.1 rollback can leave done_file_id on a request that was re-marked).
test('M2: done_file_id on a request that is not done grants nothing', async () => {
  const id = await newRequest('rolled back');
  const fid = await upload(slead, 'rolled-back.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', done_file_id: fid })).status, 200);
  assert.equal((await dmem.req('GET', `/api/files/${fid}/download`)).status, 200);
  // what 1.1 does: change the status and leave done_file_id alone
  withDb(d.dataDir, (db) => db.prepare(`UPDATE requests SET status='declined' WHERE id=?`).run(id));
  assert.equal((await dmem.req('GET', `/api/files/${fid}/download`)).status, 403, 'the requester loses access');
  assert.equal((await dmem.req('GET', `/api/files/${fid}/view`)).status, 403);
  assert.equal((await admin.req('GET', `/api/files/${fid}/download`)).status, 200, 'oversight is unchanged');
  assert.equal((await slead.req('GET', `/api/files/${fid}/download`)).status, 200, 'the uploader department keeps its own file');
});

// Fix round 1 (M3): done_file.can_open says whether this viewer's download will work, so a card never shows a dead link.
test('M3: done_file.can_open is per viewer; a third department that sees the row through the project cannot open the file', async () => {
  const ilead = await as(d, 'ilead');
  const third = (await ilead.req('GET', '/api/me')).json.user.department_id;
  assert.ok(third && third !== DESIGN && third !== SITE);
  const p = (await createProject(admin, { name: 'T25 third dept project', department_id: third })).json.id;
  // the coordinator may tie any project to a request (design asks site, the project belongs to a third department)
  const mk = await admin.req('POST', '/api/requests', { from_department_id: DESIGN, to_department_id: SITE, title: 'Third dept row', project_id: p });
  assert.equal(mk.status, 200, mk.text);
  const fid = await upload(slead, 'third.pdf');
  assert.equal((await slead.req('PATCH', `/api/requests/${mk.json.id}`, { status: 'done', done_file_id: fid })).status, 200);
  const pick = (rows) => rows.find((x) => x.id === mk.json.id).done_file;
  const seen = pick((await ilead.req('GET', `/api/projects/${p}`)).json.requests);
  assert.deepEqual({ ...seen }, { id: fid, original_name: 'third.pdf', can_open: false });
  assert.equal((await ilead.req('GET', `/api/files/${fid}/download`)).status, 403, 'consistent with the flag');
  assert.equal(pick((await workspace(dmem, DESIGN)).requests).can_open, true, 'requesting department');
  assert.equal(pick((await workspace(smem, SITE)).requests).can_open, true, 'receiving department');
  assert.equal(pick((await admin.req('GET', `/api/projects/${p}`)).json.requests).can_open, true, 'oversight');
});
