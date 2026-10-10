// Acceptance round 1, C10 + C11 (Task A8): Documents and Papers are one place called Papers. The data stays where it is (files of kind
// paper and kind document, no table merged), the upload rules are unchanged, and visibility is unchanged: a member sees their own
// department's papers and documents plus company documents; the coordinator and CEO see everything. New: GET /api/papers (the
// company-level Papers page) and notification links that open the merged page with the right filter.
// Run: node --test tests/api/papers-merge.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const DESIGN = 1, SITE = 2, MARKETING = 4;
const PDF = (s) => Buffer.from('%PDF-1.4 ' + s);
let demo, C = {}, F = {}, designP, siteP;

const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json; };
const up = async (who, qs, name) => ok(await C[who].upload(`/api/upload?${qs}`, name, PDF(name))).id;
const ids = (rows) => rows.map((x) => x.id);
const quiet = async (...who) => { for (const w of who) ok(await C[w].req('POST', '/api/notifications/read', { all: true })); };
const unread = async (w) => (await C[w].req('GET', '/api/notifications?unread=1')).json.notifications;
const one = async (w, re) => { const l = (await unread(w)).filter((n) => re.test(n.title)); assert.equal(l.length, 1, `${w}: exactly one ${re}: ${JSON.stringify(l.map((n) => n.title))}`); return l[0]; };

before(async () => {
  demo = await startDemo();
  for (const w of ['admin', 'ceo', 'dlead', 'dmem', 'slead', 'smem', 'mkt']) C[w] = await as(demo, w);
  designP = ok(await createProject(C.admin, { name: 'A8 design project', department_id: DESIGN })).id;
  siteP = ok(await createProject(C.admin, { name: 'A8 site project', department_id: SITE })).id;
  F.designProj = await up('dmem', `kind=paper&project=${designP}&title=A8%20design%20project%20paper`, 'a8-dp.pdf');
  F.designDept = await up('dlead', `kind=paper&department=${DESIGN}&title=A8%20design%20dept%20paper`, 'a8-dd.pdf');
  F.siteProj = await up('smem', `kind=paper&project=${siteP}&title=A8%20site%20project%20paper`, 'a8-sp.pdf');
  F.siteDept = await up('slead', `kind=paper&department=${SITE}&title=A8%20site%20dept%20paper`, 'a8-sd.pdf');
  F.designDoc = await up('admin', `kind=document&department=${DESIGN}&title=A8%20design%20doc`, 'a8-ddoc.pdf');
  F.siteDoc = await up('admin', `kind=document&department=${SITE}&title=A8%20site%20doc`, 'a8-sdoc.pdf');
  F.mktDoc = await up('ceo', `kind=document&department=${MARKETING}&title=A8%20marketing%20doc`, 'a8-mdoc.pdf');
  F.companyDoc = await up('ceo', 'kind=document&department=all&title=A8%20company%20doc', 'a8-cdoc.pdf');
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('GET /api/papers: the coordinator and CEO get every paper and every document, with department and project names', async () => {
  for (const w of ['admin', 'ceo']) {
    const r = ok(await C[w].req('GET', '/api/papers'));
    assert.deepEqual(Object.keys(r).sort(), ['documents', 'papers', 'papers_limit']); assert.equal(r.papers_limit, 500);
    for (const id of [F.designProj, F.designDept, F.siteProj, F.siteDept]) assert.ok(ids(r.papers).includes(id), `${w}: paper ${id}`);
    for (const id of [F.designDoc, F.siteDoc, F.mktDoc, F.companyDoc]) assert.ok(ids(r.documents).includes(id), `${w}: document ${id}`);
    assert.ok(r.papers.every((f) => f.kind === 'paper') && r.documents.every((f) => f.kind === 'document'), 'each list holds its own kind only');
    const sp = r.papers.find((f) => f.id === F.siteProj);
    assert.equal(sp.project_name, 'A8 site project'); assert.equal(sp.department_name, 'Site Engineers'); assert.equal(sp.project_visible, true);
    assert.equal(r.documents.find((f) => f.id === F.companyDoc).department_id, null, 'a company document has no department');
  }
});

// C11: in no filter (project papers, department documents, company documents) and through no route does a member see another
// department's papers or department documents.
test('C11: a member never sees another department\'s papers or department documents, in any list the Papers page uses', async () => {
  const cases = { dmem: { own: DESIGN, other: SITE, mine: [F.designProj, F.designDept], ownDoc: F.designDoc, theirs: [F.siteProj, F.siteDept], theirDocs: [F.siteDoc, F.mktDoc] },
    dlead: { own: DESIGN, other: SITE, mine: [F.designProj, F.designDept], ownDoc: F.designDoc, theirs: [F.siteProj, F.siteDept], theirDocs: [F.siteDoc, F.mktDoc] },
    smem: { own: SITE, other: DESIGN, mine: [F.siteProj, F.siteDept], ownDoc: F.siteDoc, theirs: [F.designProj, F.designDept], theirDocs: [F.designDoc, F.mktDoc] } };
  for (const [w, k] of Object.entries(cases)) {
    const all = ok(await C[w].req('GET', '/api/papers')), ws = ok(await C[w].req('GET', `/api/departments/${k.own}/workspace`));
    const docs = ok(await C[w].req('GET', '/api/documents')).documents;
    for (const [where, papers, documents] of [['/api/papers', all.papers, all.documents], ['workspace', ws.papers, ws.documents], ['/api/documents', [], docs]]) {
      for (const id of k.theirs) assert.equal(ids(papers).includes(id), false, `${w} ${where}: another department's paper ${id}`);
      for (const id of k.theirDocs) assert.equal(ids(documents).includes(id), false, `${w} ${where}: another department's document ${id}`);
      assert.ok(papers.every((f) => f.department_id === k.own), `${w} ${where}: only own-department papers`);
      assert.ok(documents.every((f) => f.department_id === k.own || f.department_id == null), `${w} ${where}: own-department and company documents only`);
      if (where !== '/api/documents') for (const id of k.mine) assert.ok(ids(papers).includes(id), `${w} ${where}: own paper ${id}`);
      assert.ok(ids(documents).includes(k.ownDoc) && ids(documents).includes(F.companyDoc), `${w} ${where}: own department document and the company one`);
    }
    assert.equal((await C[w].req('GET', `/api/departments/${k.other}/workspace`)).status, 403, `${w}: another department's workspace`);
    for (const id of [...k.theirs, ...k.theirDocs]) assert.equal((await C[w].req('GET', `/api/files/${id}/view`)).status, 403, `${w}: opening file ${id}`);
  }
  // Marketing has the Documents tool but not the Papers tool: its own and the company documents, nothing of Design or Site
  const m = ok(await C.mkt.req('GET', '/api/papers'));
  assert.deepEqual(ids(m.papers), []);
  assert.deepEqual(ids(m.documents).sort((a, b) => a - b), [F.mktDoc, F.companyDoc].sort((a, b) => a - b));
});

test('C11: a department without the Documents tool gets no documents from /api/papers either', async () => {
  const mods = ok(await C.admin.req('GET', '/api/me')).all_departments.find((d) => d.id === SITE).modules;
  ok(await C.admin.req('PATCH', `/api/departments/${SITE}`, { modules: mods.filter((x) => x !== 'documents') }));
  try {
    const r = ok(await C.smem.req('GET', '/api/papers'));
    assert.deepEqual(r.documents, []);
    assert.ok(ids(r.papers).includes(F.siteProj), 'its papers stay');
  } finally { ok(await C.admin.req('PATCH', `/api/departments/${SITE}`, { modules: mods })); }
});

test('signed out: 401', async () => {
  const r = await fetch(demo.base + '/api/papers'); assert.equal(r.status, 401);
});

test('C8 kept: "Seen by" rides on the rows of /api/papers for the uploader, the leads involved and oversight only', async () => {
  for (const w of ['dlead', 'ceo']) { assert.equal((await C[w].req('GET', `/api/files/${F.designProj}/view`)).status, 200); await new Promise((r) => setTimeout(r, 5)); }
  const row = (r, id) => r.papers.find((f) => f.id === id);
  assert.deepEqual(row(ok(await C.admin.req('GET', '/api/papers')), F.designProj).seen_by.map((v) => v.name), ['Chief Executive', 'Taher (Design lead)']);
  assert.deepEqual(row(ok(await C.dlead.req('GET', '/api/papers')), F.designProj).seen_by.map((v) => v.name), ['Chief Executive']);
  assert.deepEqual(row(ok(await C.dmem.req('GET', '/api/papers')), F.designProj).seen_by.map((v) => v.name), ['Chief Executive', 'Taher (Design lead)'], 'the uploader');
  assert.equal(Object.hasOwn(row(ok(await C.smem.req('GET', '/api/papers')), F.siteProj), 'seen_by'), true, 'the uploader of a Site paper');
  assert.equal(Object.hasOwn(row(ok(await C.smem.req('GET', '/api/papers')), F.siteDept), 'seen_by'), false, 'a member who did not upload it');
  // listing never counts as seeing: only View/Download record
  const views = withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM item_views WHERE entity_type='file' AND entity_id=?`).get(F.designDept).n);
  assert.equal(views, 0);
});

test('upload rules are unchanged: documents for the coordinator and CEO only; papers need the Papers tool and the department', async () => {
  for (const w of ['dmem', 'dlead', 'mkt']) {
    const r = await C[w].upload('/api/upload?kind=document&department=all&title=x', 'x.pdf', PDF('x'));
    assert.deepEqual([r.status, r.json.error], [403, 'Only the coordinator or CEO can upload shared documents.'], w);
  }
  assert.equal((await C.mkt.upload(`/api/upload?kind=paper&department=${MARKETING}&title=x`, 'x.pdf', PDF('x'))).status, 403, 'Marketing has no Papers tool');
  assert.equal((await C.dmem.upload(`/api/upload?kind=paper&department=${SITE}&title=x`, 'x.pdf', PDF('x'))).status, 403, 'another department');
  assert.equal((await C.dmem.upload(`/api/upload?kind=paper&project=${siteP}&title=x`, 'x.pdf', PDF('x'))).status, 403, 'another department\'s project');
  // the data stays in its own kinds: nothing was rewritten
  const kinds = withDb(demo.dataDir, (db) => db.prepare(`SELECT kind, COUNT(*) n FROM files GROUP BY kind ORDER BY kind`).all().map((r) => [r.kind, r.n]));
  assert.ok(kinds.some(([k]) => k === 'document') && kinds.some(([k]) => k === 'paper'));
  assert.ok(kinds.every(([k]) => ['paper', 'document', 'submission'].includes(k)));
});

test('the stored tool list is unchanged: Papers and Documents stay two switches (1.1 reads them)', async () => {
  const d = ok(await C.admin.req('GET', '/api/me')).all_departments.find((x) => x.id === DESIGN);
  assert.ok(d.modules.includes('papers') && d.modules.includes('documents'));
  const stored = withDb(demo.dataDir, (db) => db.prepare(`SELECT modules FROM departments WHERE id=?`).get(DESIGN).modules);
  assert.ok(stored === null || (stored.split(',').includes('papers') && stored.split(',').includes('documents')), String(stored));
});

test('notification links open the merged Papers page with the right filter', async () => {
  await quiet('dmem', 'dlead', 'ceo');
  // a department document, a company document
  const dd = await up('admin', `kind=document&department=${DESIGN}&title=A8%20link%20dept%20doc`, 'a8-l1.pdf');
  let n = await one('dmem', /A8 link dept doc/); assert.equal(n.link, '#/documents?show=department'); assert.equal(n.can_open, true);
  assert.equal((await one('ceo', /A8 link dept doc/)).link, '#/documents?show=department');
  await quiet('dmem', 'dlead', 'ceo');
  const cd = await up('admin', 'kind=document&department=all&title=A8%20link%20company%20doc', 'a8-l2.pdf');
  n = await one('dmem', /A8 link company doc/); assert.equal(n.link, '#/documents?show=company');
  await quiet('dmem', 'dlead', 'ceo');
  // removed
  ok(await C.admin.req('DELETE', `/api/files/${dd}`));
  assert.equal((await one('dmem', /^Document removed: A8 link dept doc$/)).link, '#/documents?show=department');
  ok(await C.admin.req('DELETE', `/api/files/${cd}`));
  assert.equal((await one('dmem', /^Document removed: A8 link company doc$/)).link, '#/documents?show=company');
  // a department paper (no project) opens the Projects filter of that department; a project paper stays in its project
  await quiet('dlead');
  await up('dmem', `kind=paper&department=${DESIGN}&title=A8%20link%20dept%20paper`, 'a8-l3.pdf');
  assert.equal((await one('dlead', /uploaded A8 link dept paper/)).link, `#/dept/${DESIGN}/papers?show=projects`);
  await quiet('dlead');
  await up('dmem', `kind=paper&project=${designP}&title=A8%20link%20project%20paper`, 'a8-l4.pdf');
  assert.equal((await one('dlead', /uploaded A8 link project paper/)).link, `#/project/${designP}/papers`);
});

// Fix round M1: a rollback to 1.1 must never leave a dead link. 1.1's router drops the ?query and knows '#/documents' (everyone),
// '#/dept/<id>/papers' and '#/project/<id>/papers'; it has no '#/papers'. Every paper and document notification stored so far uses one of those.
test('stored paper and document links are addresses 1.1 also opens', () => {
  const rows = withDb(demo.dataDir, (db) => db.prepare(`SELECT type, link FROM notifications WHERE type IN ('paper','document')`).all());
  assert.ok(rows.some((r) => r.type === 'document') && rows.some((r) => r.type === 'paper'), `${rows.length} rows`);
  for (const r of rows) {
    assert.match(r.link, /^#\/(documents|dept\/\d+\/papers|project\/\d+\/papers)(\?show=(department|company|projects))?$/, `${r.type}: ${r.link}`);
    if (r.type === 'document') assert.match(r.link, /^#\/documents\?show=(department|company)$/, r.link);
  }
});

test('fix M2: each reply says how many papers its list can hold', async () => {
  assert.equal(ok(await C.dmem.req('GET', '/api/papers')).papers_limit, 200);
  assert.equal(ok(await C.dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).papers_limit, 200);
  assert.equal(ok(await C.ceo.req('GET', '/api/papers')).papers_limit, 500);
});