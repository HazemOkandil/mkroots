// Installation 1.6 Task 7: the register, part II. Project links (spec 4.4 inst_project_links, 4.7 step 5), the project summary view Installation
// may read (3.3 with R-6: the summary, the details text and every paper of the project, read-only, each opening in Seen by), Installation's own
// papers (inst_links: POST /api/inst/files, /api/inst/links, unlink, GET /api/inst/papers), and the 1.2 changes 4, 5, 6 and 9 of spec 11.3
// (fileAccess, DELETE /api/files/:id, the A7 checks, the papers lists).
// Fixture names are this file's own (pre-flight F6): the demo's Capital Dental and Nile Dental Center clinics are never reused as fixture names.
// Run: node --test tests/api/inst-projects.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { startInst, crew, sql, row, idsOf, notes, unique, SIG, mkClinic, mkDevice, turnOnInst, rebase } from '../helpers/inst.mjs';

let d, c, ids, t1, t2, admin, ceo, mona, rec, slead, acc, INST, SITE, ACC, NILE, LAB, CAPITAL, OLD, c1, d1;
const PDF = Buffer.from('%PDF-1.4\n% Roots test paper\n%%EOF\n');
const ts = () => new Date().toISOString();
const clinic = (id) => row(d, 'inst_clinics', id);
const linkOf = (pid) => sql(d, (x) => x.prepare('SELECT * FROM inst_project_links WHERE project_id=?').get(pid));
const deptId = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
const projectId = (name) => sql(d, (x) => x.prepare('SELECT id FROM projects WHERE name=?').get(name).id);
const instLink = (id) => row(d, 'inst_links', id);

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, ceo, mona, rec, slead, acc } = c);
  ids = await idsOf(c);
  INST = deptId('installation'); SITE = deptId('site'); ACC = deptId('accounting');
  NILE = projectId('Nile Dental Center — Fit-out'); LAB = projectId('Lab case — Dr Salwa');
  CAPITAL = projectId('Capital Dental — Chairs & Imaging'); OLD = projectId('Old fit-out — Dr Adel');
  c1 = await mkClinic(t1, { name: unique('Projects clinic'), doctor: 'Dr Projects One', area: 'Zamalek' });
  d1 = await mkDevice(t1, { clinic_id: c1 });
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('tools on: link rows for live non-lab Site projects, a clinic made from each, the engineers told once', async () => {
  const name = unique('Zamalek Smile');
  const r = await createProject(slead, { name, doctor: 'Dr Lina', department_id: SITE });
  assert.equal(r.status, 200);
  const p = r.json.id;
  const link = linkOf(p);
  assert.ok(link.clinic_id && link.devices_prompted_at);
  assert.ok(link.armed_at);
  assert.equal(link.visits, 'on');
  const cl = clinic(link.clinic_id);
  assert.equal(cl.check_details, 1);
  assert.deepEqual([cl.name, cl.doctor, cl.source], [name, 'Dr Lina', 'project']);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_clinic_events WHERE clinic_id=? AND action='linked_project' AND project_id=?`).get(cl.id, p)));
  const told = notes(d, ids.t1, `List the devices for ${name}`);
  assert.equal(told.length, 1);
  assert.equal(told[0].link, `#/dept/${INST}/inst_register?project=${p}`);
  assert.equal(notes(d, ids.mona, `List the devices for ${name}`).length, 1, 'every engineer, the lead too (no lead rule)');
  assert.equal(notes(d, ids.slead, `List the devices for ${name}`).length, 0);
  // the sweep after a department save finds the row already there: nobody is told twice
  const depts = (await admin.req('GET', '/api/me')).json.departments;
  const inst = depts.find((x) => x.key === 'installation');
  assert.equal((await admin.req('PATCH', `/api/departments/${inst.id}`, { modules: inst.modules })).status, 200);
  assert.equal(notes(d, ids.t1, `List the devices for ${name}`).length, 1);
  // a lab job of Site gets no link row by itself; the coordinator may add one, and its site visits are always off
  const lab = (await createProject(slead, { name: unique('Lab case'), doctor: 'Dr Lab', department_id: SITE, job_type: 'lab' })).json.id;
  assert.equal(linkOf(lab), undefined);
  assert.equal(linkOf(LAB), undefined, 'the demo lab project was not linked by the start-up sweep');
  const put = await admin.req('PUT', `/api/inst/projects/${LAB}/link`, { clinic_id: c1, visits: 'on' });
  assert.equal(put.status, 200, put.text);
  assert.equal(sql(d, (x) => x.prepare('SELECT visits FROM inst_project_links WHERE project_id=?').get(LAB)).visits, 'off');
  assert.equal(linkOf(LAB).clinic_id, c1);
  // a project of another department (Design) is not linked by itself
  const design = await createProject(admin, { name: unique('Design case'), doctor: 'Dr D', department_id: deptId('design') });
  assert.equal(design.status, 200, design.text);
  assert.equal(linkOf(design.json.id), undefined);
});

test('with the tools off nothing is linked and nobody is told', async () => {
  const e = await startDemo({ env: { DENTFLOW_QA: '1' } });
  try {
    const a = await as(e, 'admin'), s = await as(e, 'slead');
    const name = unique('Heliopolis Smile');
    const r = await createProject(s, { name, doctor: 'Dr Off', department_id: sql(e, (x) => x.prepare(`SELECT id FROM departments WHERE key='site'`).get().id) });
    assert.equal(r.status, 200);
    assert.equal(sql(e, (x) => x.prepare('SELECT COUNT(*) n FROM inst_project_links').get().n), 0);
    assert.equal(sql(e, (x) => x.prepare('SELECT COUNT(*) n FROM inst_clinics').get().n), 0);
    assert.equal(sql(e, (x) => x.prepare(`SELECT COUNT(*) n FROM notifications WHERE title LIKE 'List the devices%'`).get().n), 0);
    assert.equal((await a.req('GET', `/api/inst/projects/${r.json.id}`)).status, 403, 'nothing of Installation while the tools are off, oversight included');
    assert.equal((await a.req('PUT', `/api/inst/projects/${r.json.id}/link`, { visits: 'on' })).status, 403);
    assert.equal((await a.req('GET', '/api/inst/papers')).status, 403);
  } finally { await e.stop(); }
  assert.deepEqual(e.errors(), []);
});

test('a possible duplicate clinic leaves the link without a clinic', async () => {
  const name = unique('Dokki Dental');
  const existing = await mkClinic(t1, { name, doctor: 'Dr Someone Else' });
  const before = sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_clinics').get().n);
  const p = (await createProject(slead, { name, doctor: 'Dr Dokki', department_id: SITE })).json.id;
  const link = linkOf(p);
  assert.ok(link, 'the row is made');
  assert.equal(link.clinic_id, null);
  assert.equal(link.devices_prompted_at, null);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_clinics').get().n), before, 'no second clinic');
  assert.equal(notes(d, ids.t1, `List the devices for ${name}`).length, 0);
  // the coordinator links it: the engineers are told now, once
  const r = await admin.req('PUT', `/api/inst/projects/${p}/link`, { clinic_id: existing, visits: 'on' });
  assert.equal(r.status, 200, r.text);
  assert.equal(linkOf(p).clinic_id, existing);
  assert.ok(linkOf(p).devices_prompted_at);
  assert.equal(notes(d, ids.t1, `List the devices for ${name}`).length, 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_clinic_events WHERE clinic_id=? AND action='link_changed' AND project_id=?`).get(existing, p)));
  await admin.req('PUT', `/api/inst/projects/${p}/link`, { clinic_id: existing, visits: 'on' });
  assert.equal(notes(d, ids.t1, `List the devices for ${name}`).length, 1, 'never twice');
});

test('summary view: exactly the listed fields, with the details text and the papers (R-6)', async () => {
  const s = (await t1.req('GET', `/api/inst/projects/${NILE}`)).json;
  assert.deepEqual(Object.keys(s).sort(), ['clinic','department_name','details','devices','doctor','id','job_type','jobs','name','papers','phase','stages','visits']);
  assert.equal(s.name, 'Nile Dental Center — Fit-out');
  assert.equal(s.details, 'Two-floor clinic fit-out, six chairs.');
  assert.equal(s.department_name, 'Site Engineers');
  assert.equal(s.stages.length, 4);
  for (const st of s.stages) assert.deepEqual(Object.keys(st).sort(), ['end_date', 'id', 'name', 'progress', 'sort', 'start_date']);
  assert.deepEqual(Object.keys(s.visits).sort(), ['1', '2']);
  assert.ok(s.clinic && s.clinic.id && s.clinic.name, 'the demo linked Nile to its clinic');
  assert.deepEqual(Object.keys(s.clinic).sort(), ['id', 'name']);
  for (const p of s.papers) assert.deepEqual(Object.keys(p).sort(), ['created_at', 'id', 'original_name', 'title']);
  assert.ok(Array.isArray(s.devices) && Array.isArray(s.jobs));
  // who: the engineers and oversight; never Site itself through this route, Reception or Accounting
  assert.equal((await mona.req('GET', `/api/inst/projects/${NILE}`)).status, 200);
  assert.equal((await admin.req('GET', `/api/inst/projects/${NILE}`)).status, 200);
  for (const who of [slead, rec, acc]) assert.equal((await who.req('GET', `/api/inst/projects/${NILE}`)).status, 403);
  assert.equal((await t1.req('GET', '/api/inst/projects/999999')).status, 404);
  // a project with no link and no Installation record stays closed (a Design project)
  const design = sql(d, (x) => x.prepare(`SELECT id FROM projects WHERE name='Smile Clinic #204'`).get().id);
  assert.equal((await t1.req('GET', `/api/inst/projects/${design}`)).status, 403);
  // the archived demo fit-out: no longer live, no record of Installation's: closed
  assert.equal((await t1.req('GET', `/api/inst/projects/${OLD}`)).status, 403);
});

test('Installation opens a Site project paper read-only, recorded in Seen by; the project itself stays 403', async () => {
  const f = await slead.upload(`/api/upload?kind=paper&project=${NILE}`, 'quotation.pdf', PDF);
  assert.equal(f.status, 200, f.text);
  assert.equal((await t1.req('GET', `/api/files/${f.json.id}/view`)).status, 200);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM item_views WHERE entity_type='file' AND entity_id=? AND user_id=?`).get(f.json.id, ids.t1)));
  assert.equal((await t1.req('GET', `/api/files/${f.json.id}/download`)).status, 200);
  assert.equal((await t1.req('DELETE', `/api/files/${f.json.id}`)).status, 403);
  assert.equal((await t1.req('GET', `/api/projects/${NILE}`)).status, 403);
  assert.ok((await t1.req('GET', `/api/inst/projects/${NILE}`)).json.papers.some((p) => p.id === f.json.id), 'listed in the summary');
  // the uploader sees the opening in Seen by on the project's own page
  const seen = (await slead.req('GET', `/api/projects/${NILE}`)).json.papers.find((p) => p.id === f.json.id);
  assert.ok(seen.seen_by.some((v) => v.name === 'Tarek (Installation)'));
  // other departments still cannot open it, and Installation cannot open a paper of a project it has no view of
  assert.equal((await acc.req('GET', `/api/files/${f.json.id}/view`)).status, 403);
  assert.equal((await rec.req('GET', `/api/files/${f.json.id}/view`)).status, 403);
  const designPaper = await admin.upload(`/api/upload?kind=paper&project=${projectId('Smile Clinic #204')}`, 'layout.pdf', PDF);
  assert.equal((await t1.req('GET', `/api/files/${designPaper.json.id}/view`)).status, 403);
});

test('an engineer POSTing a device with an Accounting project id gets 400, and that project stays 403', async () => {
  const ACC_PROJECT = (await admin.req('POST', '/api/projects', { name: unique('Ledger project'), doctor: 'Dr Ledger', department_id: ACC })).json.id;
  assert.ok(ACC_PROJECT);
  const r = await t1.req('POST', '/api/inst/devices', { category: 'chair_unit', brand: 'Planmeca', model: 'Compact i5', room: 'Operatory 1', status: 'planned', serial: unique('ACC').replace(' ', '-'), clinic_id: c1, project_id: ACC_PROJECT });
  assert.equal(r.json.error, 'Choose a project linked to this clinic.');
  assert.equal((await t1.req('GET', `/api/inst/projects/${ACC_PROJECT}`)).status, 403);
  // a device that names a linked project opens that project's summary for the engineers (the project is "referenced")
  const cap = await t1.req('GET', `/api/inst/projects/${CAPITAL}`);
  assert.equal(cap.status, 200, 'Capital Dental: Installation\'s own project, linked by the demo');
});

test('device papers: upload, link, unlink; deleting a linked paper is refused except for the coordinator', async () => {
  const up = await t1.upload(`/api/inst/files?entity=device&id=${d1}&paper_type=warranty_card`, 'card.pdf', PDF);
  assert.equal(up.status, 200, up.text);
  const f = row(d, 'files', up.json.id);
  assert.deepEqual([f.kind, f.department_id, f.project_id], ['paper', INST, null]);
  const l = instLink(up.json.link_id);
  assert.deepEqual([l.file_id, l.entity_type, l.entity_id, l.paper_type, l.linked_by, l.file_title], [up.json.id, 'device', d1, 'warranty_card', ids.t1, 'card.pdf']);
  assert.equal(notes(d, ids.mona, 'Tarek (Installation) uploaded card.pdf').length, 0, 'no paper broadcast');
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_device_events WHERE device_id=? AND action='paper_linked'`).get(d1)), 'the timeline shows it');
  // listed on the device and in the clinic's papers; never in the department's own Papers list
  assert.ok((await t1.req('GET', `/api/inst/papers?entity=device&id=${d1}`)).json.papers.some((p) => p.id === up.json.id));
  assert.ok((await t1.req('GET', `/api/inst/papers?entity=clinic&id=${c1}`)).json.papers.some((p) => p.id === up.json.id), 'a clinic lists its devices\' papers');
  assert.ok((await t1.req('GET', `/api/inst/devices/${d1}`)).json.papers.some((p) => p.id === up.json.id));
  assert.ok(!(await mona.req('GET', `/api/departments/${INST}/workspace`)).json.papers.some((p) => p.id === up.json.id));
  // open to the engineers and oversight only (C11)
  assert.equal((await t2.req('GET', `/api/files/${up.json.id}/view`)).status, 200);
  assert.equal((await ceo.req('GET', `/api/files/${up.json.id}/view`)).status, 200);
  for (const who of [rec, acc, slead]) assert.equal((await who.req('GET', `/api/files/${up.json.id}/view`)).status, 403);
  // wrong input
  assert.equal((await t1.upload(`/api/inst/files?entity=device&id=${d1}&paper_type=love_letter`, 'x.pdf', PDF)).json.error, 'Choose the kind of paper.');
  assert.equal((await t1.upload(`/api/inst/files?entity=house&id=${d1}&paper_type=other`, 'x.pdf', PDF)).json.error, 'Choose what the paper belongs to.');
  assert.equal((await t1.upload(`/api/inst/files?entity=device&id=999999&paper_type=other`, 'x.pdf', PDF)).status, 404);
  assert.equal((await rec.upload(`/api/inst/files?entity=device&id=${d1}&paper_type=other`, 'x.pdf', PDF)).status, 403);
  assert.equal((await acc.upload(`/api/inst/files?entity=device&id=${d1}&paper_type=other`, 'x.pdf', PDF)).status, 403);
  // delete: refused for the uploader and the CEO, allowed for the coordinator; the link row stays and keeps the name
  const del = await t1.req('DELETE', `/api/files/${up.json.id}`);
  assert.deepEqual([del.status, del.json.error], [409, `This paper is attached to D-${d1}. Unlink it first, or ask the coordinator.`]);
  assert.equal((await ceo.req('DELETE', `/api/files/${up.json.id}`)).status, 409);
  assert.equal((await admin.req('DELETE', `/api/files/${up.json.id}`)).status, 200);
  assert.deepEqual([instLink(up.json.link_id).file_id, instLink(up.json.link_id).file_title], [null, 'card.pdf']);
  // review M-4: the note about the coordinator's delete opens the record the paper was attached to
  const removed = notes(d, ids.t1, 'Paper removed: card.pdf');
  assert.equal(removed.length, 1);
  assert.equal(removed[0].link, `#/dept/${INST}/inst_register?device=${d1}`);
  assert.equal(removed[0].body, `by Coordinator · it was attached to D-${d1}`);
  const gone = (await t1.req('GET', `/api/inst/papers?entity=device&id=${d1}`)).json.papers.find((p) => p.link_id === up.json.link_id);
  assert.ok(gone && gone.removed, 'the row reads "(removed)"');
  // a big file sent in pieces: uploaded as the person's own file, then linked
  const f2 = (await t1.upload('/api/upload?kind=submission', 'invoice.pdf', PDF)).json.id;
  assert.equal((await t2.req('POST', '/api/inst/links', { file_id: f2, entity_type: 'device', entity_id: d1, paper_type: 'invoice' })).json.error, 'Attached file not found.', 'only the uploader links it');
  const ln = await t1.req('POST', '/api/inst/links', { file_id: f2, entity_type: 'device', entity_id: d1, paper_type: 'invoice' });
  assert.equal(ln.status, 200, ln.text);
  assert.equal((await t1.req('POST', '/api/inst/links', { file_id: f2, entity_type: 'clinic', entity_id: c1, paper_type: 'invoice' })).json.error, 'Attached file not found.', 'already linked');
  assert.equal((await t1.req('DELETE', `/api/files/${f2}`)).status, 409);
  // unlink: the row stays, with who and when; the paper leaves the lists and can then be deleted by its uploader
  assert.equal((await rec.req('POST', `/api/inst/links/${ln.json.id}/unlink`)).status, 403);
  const un = await t1.req('POST', `/api/inst/links/${ln.json.id}/unlink`);
  assert.equal(un.status, 200, un.text);
  const ul = instLink(ln.json.id);
  assert.ok(ul.unlinked_at); assert.equal(ul.unlinked_by, ids.t1); assert.equal(ul.file_id, f2);
  assert.equal((await t1.req('POST', `/api/inst/links/${ln.json.id}/unlink`)).status, 409);
  assert.ok(!(await t1.req('GET', `/api/inst/papers?entity=device&id=${d1}`)).json.papers.some((p) => p.id === f2));
  assert.equal((await t1.req('DELETE', `/api/files/${f2}`)).status, 200);
  // an imported file's link is the coordinator's to undo
  const imp = sql(d, (x) => {
    const fid = Number(x.prepare(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,uploaded_by,created_at) VALUES ('old.xlsx','nothere.xlsx','application/octet-stream',10,'paper','old.xlsx',?,?,?)`).run(INST, ids.t1, ts()).lastInsertRowid);
    const iid = Number(x.prepare(`INSERT INTO inst_imports (file_id,file_name,file_sha256,created_by,created_at) VALUES (?,?,?,?,?)`).run(fid, 'old.xlsx', 'x', ids.t1, ts()).lastInsertRowid);
    return Number(x.prepare(`INSERT INTO inst_links (file_id,file_title,entity_type,entity_id,paper_type,linked_by,linked_at) VALUES (?,?,?,?,?,?,?)`).run(fid, 'old.xlsx', 'import', iid, 'spreadsheet', ids.t1, ts()).lastInsertRowid);
  });
  assert.equal((await t1.req('POST', `/api/inst/links/${imp}/unlink`)).status, 403);
  assert.equal((await admin.req('POST', `/api/inst/links/${imp}/unlink`)).status, 200);
});

test('review M-1: the attach step of a big file can fail (the device was voided meanwhile); the uploader may then remove the unattached copy', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1 });
  const f = (await t1.upload('/api/upload?kind=submission', 'big-invoice.pdf', PDF)).json.id;
  assert.equal((await admin.req('POST', `/api/inst/devices/${dv}/void`, { reason: 'Wrong entry' })).status, 200);
  const r = await t1.req('POST', '/api/inst/links', { file_id: f, entity_type: 'device', entity_id: dv, paper_type: 'invoice' });
  assert.equal(r.status, 409);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_links WHERE file_id=?').get(f).n), 0, 'nothing attached');
  assert.equal((await t1.req('DELETE', `/api/files/${f}`)).status, 200, 'what the page does after a failed attach');
  assert.equal(row(d, 'files', f), undefined);
});

test('review I-1: another department\'s project linked for the register shows no details text and no papers, and its papers stay closed', async () => {
  const name = unique('Ledger fit-out');
  const p = (await createProject(admin, { name, doctor: 'Dr Ledger', details: 'Ledger secrets', department_id: ACC })).json.id;
  const paper = await admin.upload(`/api/upload?kind=paper&project=${p}`, 'ledger.pdf', PDF);
  assert.equal(paper.status, 200, paper.text);
  const linkable = (await admin.req('GET', `/api/inst/clinics/${c1}`)).json.linkable_projects;
  assert.ok(!linkable.some((x) => x.id === p), '"Link a project" offers visit-department and Installation projects only');
  assert.ok(linkable.length && linkable.every((x) => ['Site Engineers', 'Installation Engineers'].includes(x.department_name)));
  assert.equal((await admin.req('PUT', `/api/inst/projects/${p}/link`, { clinic_id: c1 })).status, 200, 'oversight may still link it for the register');
  assert.ok(await mkDevice(t1, { clinic_id: c1, status: 'planned', project_id: p }));
  const s = await t1.req('GET', `/api/inst/projects/${p}`);
  assert.equal(s.status, 200);
  assert.deepEqual([s.json.name, s.json.doctor, s.json.details, s.json.papers], [name, 'Dr Ledger', '', []]);
  assert.equal((await t1.req('GET', `/api/files/${paper.json.id}/view`)).status, 403);
  assert.equal((await admin.req('GET', `/api/inst/projects/${p}`)).json.details, '', 'the same summary for oversight');
  assert.equal((await t1.req('GET', `/api/inst/projects/${NILE}`)).json.details, 'Two-floor clinic fit-out, six chairs.', 'a Site project still shows them');
});

test('review M-7: Reception files a paper on a call its department sent; its colleagues and Installation open it, others do not', async () => {
  const REC = deptId('reception');
  const job = (from) => sql(d, (x) => Number(x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, title, status, status_at, from_department_id, created_at, updated_at) VALUES ('repair','call',?,?,?,?,?,?,?)`)
    .run(c1, unique('Call'), 'new', ts(), from, ts(), ts()).lastInsertRowid));
  const mine = job(REC), other = job(null);
  const up = await rec.upload(`/api/inst/files?entity=job&id=${mine}&paper_type=whatsapp_media`, 'photo-of-label.pdf', PDF);
  assert.equal(up.status, 200, up.text);
  const f = row(d, 'files', up.json.id);
  assert.deepEqual([f.kind, f.department_id, f.project_id], ['submission', REC, null]);
  assert.equal(instLink(up.json.link_id).entity_type, 'job');
  assert.equal((await rec.upload(`/api/inst/files?entity=job&id=${other}&paper_type=other`, 'x.pdf', PDF)).status, 403, 'not a call its department sent');
  assert.equal((await rec.upload(`/api/inst/files?entity=clinic&id=${c1}&paper_type=other`, 'x.pdf', PDF)).status, 403);
  const colleague = (await newUser(d, admin, { role: 'member', department_id: REC })).client;
  for (const [who, code] of [[rec, 200], [colleague, 200], [t1, 200], [admin, 200], [acc, 403], [slead, 403]])
    assert.equal((await who.req('GET', `/api/files/${up.json.id}/view`)).status, code);
  assert.ok((await t1.req('GET', `/api/inst/papers?entity=job&id=${mine}`)).json.papers.some((p) => p.id === up.json.id));
  assert.equal((await rec.req('GET', `/api/inst/papers?entity=job&id=${mine}`)).status, 403, 'the papers list is Installation\'s');
});

test('review I-2, I-3, M-7: switching the tools on links every live Site project; only those not delivered get a clinic and the note; armed_at back-dates only a rollback project', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-inst-sweep-'));
  let e;
  try {
    e = await startDemo({ dataDir: dir, env: { DENTFLOW_QA: '1' } });
    const ec = { a: await as(e, 'admin'), s: await as(e, 'slead') };
    const site = sql(e, (x) => x.prepare(`SELECT id FROM departments WHERE key='site'`).get().id);
    const monaId = sql(e, (x) => x.prepare(`SELECT id FROM users WHERE email='installation@dentflow.local'`).get().id);
    const set = (k) => sql(e, (x) => x.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value);
    const lk = (pid) => sql(e, (x) => x.prepare('SELECT * FROM inst_project_links WHERE project_id=?').get(pid));
    const open = unique('Garden City Smile'), done = unique('Maadi Finished');
    const pOpen = (await createProject(ec.s, { name: open, doctor: 'Dr Open', department_id: site })).json.id;
    const pDone = (await createProject(ec.s, { name: done, doctor: 'Dr Done', department_id: site })).json.id;
    sql(e, (x) => x.prepare(`UPDATE projects SET phase='delivered' WHERE id=?`).run(pDone));
    assert.equal(set('inst_on_since'), undefined, 'the tools are off');
    assert.equal(lk(pOpen), undefined);
    await turnOnInst(ec.a);
    const since = set('inst_on_since');
    assert.ok(since);
    // in progress: the row, a clinic, one note; armed when the tools went on (made while they were off, not during a rollback)
    assert.ok(lk(pOpen).clinic_id && lk(pOpen).devices_prompted_at);
    assert.ok(lk(pOpen).armed_at >= since, 'not back-dated');
    assert.equal(notes(e, monaId, `List the devices for ${open}`).length, 1);
    // delivered: the row only
    assert.ok(lk(pDone));
    assert.deepEqual([lk(pDone).clinic_id, lk(pDone).devices_prompted_at], [null, null]);
    assert.equal(notes(e, monaId, `List the devices for ${done}`).length, 0);
    // a project 1.2 made during a rollback (no row): the next start links it and arms it from its own creation
    await e.stop(); assert.deepEqual(e.errors(), []);
    const made = new Date(Date.now() + 1000).toISOString(), rb = unique('Rollback Smile');
    const pRb = withDb(dir, (x) => Number(x.prepare(`INSERT INTO projects (name,doctor,details,department_id,phase,created_by,created_at,job_type) VALUES (?,?,?,?,?,?,?,?)`)
      .run(rb, 'Dr Rollback', '', site, 'brief', 1, made, 'clinic').lastInsertRowid));
    e = await startDemo({ dataDir: dir, env: { DENTFLOW_QA: '1' } });
    assert.equal(lk(pRb).armed_at, made, 'the start-up sweep back-dates a project made after inst_on_since');
    assert.ok(lk(pRb).clinic_id);
    assert.equal(notes(e, monaId, `List the devices for ${rb}`).length, 1);
    assert.equal(set('inst_on_since'), since, 'a start keeps the period');
    // switching the tools off and on again starts a new period
    rebase(ec, e);
    const inst = (await ec.a.req('GET', '/api/me')).json.departments.find((x) => x.key === 'installation');
    assert.equal((await ec.a.req('PATCH', `/api/departments/${inst.id}`, { modules: inst.modules.filter((m) => !m.startsWith('inst_')) })).status, 200);
    assert.equal(set('inst_on_since'), undefined);
    await turnOnInst(ec.a);
    assert.ok(set('inst_on_since') > since);
  } finally { if (e) await e.stop().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  assert.deepEqual(e.errors(), []);
});

test('250 device papers never push the department\'s own papers out of its list or the company list', async () => {
  const own = await mona.upload(`/api/upload?kind=paper&department=${INST}`, 'own-paper.pdf', PDF);
  assert.equal(own.status, 200, own.text);
  const ownPaper = own.json.id;
  const linkedIds = new Set(sql(d, (x) => {
    const out = [];
    const later = Date.now() + 60000; // newer than the department's own paper
    for (let i = 0; i < 250; i++) {
      const at = new Date(later + i * 1000).toISOString();
      const fid = Number(x.prepare(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
        .run(`card-${i}.pdf`, crypto.randomBytes(12).toString('hex') + '.pdf', 'application/pdf', 10, 'paper', `card-${i}.pdf`, INST, ids.t1, at).lastInsertRowid);
      x.prepare(`INSERT INTO inst_links (file_id,file_title,entity_type,entity_id,paper_type,linked_by,linked_at) VALUES (?,?,?,?,?,?,?)`).run(fid, `card-${i}.pdf`, 'device', d1, 'warranty_card', ids.t1, at);
      out.push(fid);
    }
    return out;
  }));
  const ws = (await mona.req('GET', `/api/departments/${INST}/workspace`)).json.papers;
  assert.ok(ws.some((f) => f.id === ownPaper)); assert.ok(!ws.some((f) => linkedIds.has(f.id)));
  const all = (await admin.req('GET', '/api/papers')).json.papers;
  assert.ok(all.some((f) => f.id === ownPaper));
  assert.ok(!all.some((f) => linkedIds.has(f.id)));
  assert.ok(!(await mona.req('GET', '/api/papers')).json.papers.some((f) => linkedIds.has(f.id)));
  const p1 = (await t1.req('GET', `/api/inst/papers?page=1`)).json;
  assert.equal(p1.papers.length, 50);
  assert.ok(p1.total >= 250);
  assert.ok(p1.papers.every((p) => p.link_id && p.entity_label));
  const p2 = (await t1.req('GET', `/api/inst/papers?page=2`)).json;
  assert.ok(!p2.papers.some((p) => p1.papers.some((q) => q.link_id === p.link_id)), 'pages do not overlap');
  assert.equal((await rec.req('GET', '/api/inst/papers')).status, 403);
  assert.equal((await acc.req('GET', '/api/inst/papers')).status, 403);
});

test('A7: a linked file cannot become a submission file or a request\'s done file', async () => {
  const up = async (name) => (await t1.upload('/api/upload?kind=submission', name, PDF)).json.id;
  const linked = await up('proof.pdf');
  assert.equal((await t1.req('POST', '/api/inst/links', { file_id: linked, entity_type: 'device', entity_id: d1, paper_type: 'other' })).status, 200);
  const sub = { name: unique('Proof'), signature: SIG, signature_name: t1.name };
  const s1 = await t1.req('POST', `/api/projects/${CAPITAL}/submissions`, { ...sub, file_id: linked });
  assert.deepEqual([s1.status, s1.json.error], [400, 'Attached file not found.']);
  const fine = await up('fine.pdf');
  assert.equal((await t1.req('POST', `/api/projects/${CAPITAL}/submissions`, { ...sub, name: unique('Proof'), file_id: fine })).status, 200, 'an unlinked file of the same kind is accepted');
  const req = await slead.req('POST', '/api/requests', { to_department_id: INST, title: unique('Need a warranty card'), tagged_user_id: ids.t1 });
  assert.equal(req.status, 200, req.text);
  const done = await t1.req('PATCH', `/api/requests/${req.json.id}`, { status: 'done', done_file_id: linked });
  assert.deepEqual([done.status, done.json.error], [400, 'Attached file not found.']);
  assert.equal((await t1.req('PATCH', `/api/requests/${req.json.id}`, { status: 'done', done_file_id: await up('card2.pdf') })).status, 200);
});

test('PUT link: visits off needs a reason and tells the other oversight person', async () => {
  assert.equal((await t1.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off', visits_off_reason: 'x' })).status, 403);
  const r = await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off' });
  assert.deepEqual([r.status, r.json.error], [400, 'Say why the site visits are switched off.']);
  assert.equal((await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'maybe' })).json.error, 'Choose whether the site visits are on or off.');
  assert.equal((await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'on', clinic_id: 999999 })).status, 404);
  const ok = await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off', visits_off_reason: 'Doctor brings own installer' });
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual([linkOf(NILE).visits, linkOf(NILE).visits_off_reason, linkOf(NILE).updated_by], ['off', 'Doctor brings own installer', ids.admin]);
  assert.equal(notes(d, ids.ceo, `Coordinator changed the site visits of Nile Dental Center — Fit-out: switched off (Doctor brings own installer)`).length, 1);
  assert.equal(notes(d, ids.admin, `Coordinator changed the site visits of Nile Dental Center — Fit-out: switched off (Doctor brings own installer)`).length, 0, 'not the person who changed it');
  const nileClinic = linkOf(NILE).clinic_id;
  const ev = sql(d, (x) => x.prepare(`SELECT * FROM inst_clinic_events WHERE clinic_id=? AND action='link_changed' AND project_id=? ORDER BY id DESC LIMIT 1`).get(nileClinic, NILE));
  assert.ok(ev);
  assert.deepEqual(JSON.parse(ev.detail).visits, { old: 'on', new: 'off' });
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_project_link' AND project_id=?`).get(NILE)));
  // a save that changes nothing tells nobody
  await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off', visits_off_reason: 'Doctor brings own installer' });
  assert.equal(notes(d, ids.ceo, `Coordinator changed the site visits of Nile Dental Center — Fit-out: switched off (Doctor brings own installer)`).length, 1);
  // visit 2's stage: one of this project's own stages
  const other = sql(d, (x) => x.prepare(`SELECT id FROM levels WHERE project_id<>? LIMIT 1`).get(NILE));
  if (other) assert.equal((await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'on', visit2_level_id: other.id })).json.error, 'Choose a stage of this project.');
  const mep = sql(d, (x) => x.prepare(`SELECT id FROM levels WHERE project_id=? AND name='MEP rough-in'`).get(NILE).id);
  const back = await ceo.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'on', visit2_level_id: mep });
  assert.equal(back.status, 200, back.text);
  assert.deepEqual([linkOf(NILE).visits, linkOf(NILE).visit2_level_id], ['on', mep]);
  assert.equal(notes(d, ids.admin, `Chief Executive changed the site visits of Nile Dental Center — Fit-out: switched on; visit 2 follows MEP rough-in`).length, 1);
  // an archived project refuses
  assert.equal((await admin.req('PUT', `/api/inst/projects/${OLD}/link`, { visits: 'on', clinic_id: c1 })).status, 409);
});
