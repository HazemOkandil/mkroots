// Acceptance round 1, C7 catalogue (Task A4): every event that changes something another person cares about notifies them, following
// C11 (a department sees its own work and what is asked of it; the coordinator and CEO see everything). Nobody is told about their own
// action, nobody gets a link they cannot open, and a batch of uploads is one notification (updated with the count), not one per file.
// Controller ruling R2: in a department without a lead, its active members receive what a lead would; the coordinator and CEO stand in
// only when the department has nobody else. R3 / I1: those members may also answer its requests and resolve its problems. R4: checking
// work stays with leads, the coordinator and the CEO: with no lead, "awaiting verification" (submissions, journal entries) is urgent for
// the coordinator and CEO, and members are not told. A2 M3: a problem escalated to a department without the Problems tool links to that
// department's Requests page (which lists it); M4: a department with neither tool cannot be escalated to. M2: a Setup change tells only
// the person it affects.
// Run: node --test tests/api/notify-catalogue.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser } from '../helpers/client.mjs';

const DESIGN = 1, SITE = 2, MARKETING = 4, SALES = 5, RECEPTION = 7;
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const PEOPLE = ['admin', 'ceo', 'dlead', 'dmem', 'slead', 'smem', 'ilead', 'sales', 'mkt', 'acc', 'rec'];
let demo; const c = {}; const id = {};
const ALL = [...PEOPLE]; // everyone signed in now (people added by a test join it; a person switched off leaves it)

// Everyone's notifications are marked read first, so ?unread=1 then holds only what the step under test sent. Ruling F2 (final review):
// "all" leaves urgent alerts unread, so those are read the way the app reads them, by opening their item.
const quiet = async (...who) => {
  for (const w of (who.length ? who : ALL)) {
    assert.equal((await c[w].req('POST', '/api/notifications/read', { all: true })).status, 200, w);
    for (let d = (await c[w].req('GET', '/api/notifications')).json; d.major.length; d = (await c[w].req('GET', '/api/notifications')).json) {
      for (const n of d.major) assert.equal((await c[w].req('POST', '/api/notifications/read', n.entity_type ? { entity_type: n.entity_type, entity_id: n.entity_id } : { ids: [n.id] })).status, 200, w);
    }
  }
};
const unread = async (w) => (await c[w].req('GET', '/api/notifications?unread=1')).json.notifications;
const got = async (w, re) => (await unread(w)).filter((n) => re.test(n.title));
const one = async (w, re) => { const l = await got(w, re); assert.equal(l.length, 1, `${w}: exactly one ${re} in ${JSON.stringify((await unread(w)).map((n) => n.title))}`); return l[0]; };
const none = async (w, re) => { const l = await got(w, re); assert.equal(l.length, 0, `${w}: no ${re}, got ${JSON.stringify(l.map((n) => n.title))}`); };
const ok = (r) => { assert.ok(r.status === 200 || r.status === 202, `${r.status} ${r.text}`); return r.json; };

before(async () => {
  demo = await startDemo();
  for (const w of PEOPLE) { c[w] = await as(demo, w); id[w] = (await c[w].req('GET', '/api/me')).json.user.id; }
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

// ---------------------------------------------------------------- ruling R2: a department without a lead
test('R2: a request to a department without a lead is urgent for its members; the coordinator and CEO get a normal one', async () => {
  await quiet();
  const r = ok(await c.dlead.req('POST', '/api/requests', { to_department_id: SALES, title: 'A4 R2 request to sales' }));
  const n = await one('sales', /A4 R2 request to sales/);
  assert.equal(n.major, 1); assert.equal(n.entity_type, 'request'); assert.equal(n.entity_id, r.id); assert.equal(n.link, `#/dept/${SALES}/requests`);
  for (const w of ['admin', 'ceo']) assert.notEqual((await one(w, /A4 R2 request to sales/)).major, 1, w);
  await none('dmem', /A4 R2 request to sales/);
});

test('R2: a problem escalated to a department without a lead is urgent for its members, linked to their Problems tab', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 R2 design project', department_id: DESIGN })).id;
  await quiet();
  ok(await c.dmem.req('POST', '/api/escalations', { project_id: p, title: 'A4 R2 problem for sales', escalated_to_department_id: SALES, urgency: 4 }));
  const n = await one('sales', /A4 R2 problem for sales/);
  assert.equal(n.major, 1); assert.equal(n.link, `#/dept/${SALES}/problems`); assert.equal(n.can_open, true);
  assert.equal((await one('dlead', /A4 R2 problem for sales/)).major, 1);
  assert.notEqual((await one('admin', /A4 R2 problem for sales/)).major, 1, 'both departments have someone: the coordinator is told, not alerted');
});

test('R4: a submission in a department without a lead waits for the coordinator and CEO (urgent for them); its members, who cannot verify, are not told; signing on still tells them (R2)', async () => {
  const p = ok(await createProject(c.ceo, { name: 'A4 R2 sales project', department_id: SALES })).id;
  const other = await newUser(demo, c.admin, { role: 'member', department_id: SALES, name: 'A4 Sales Two' });
  c.sales2 = other.client; id.sales2 = other.id; ALL.push('sales2');
  await quiet();
  ok(await c.sales.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: c.sales.name }));
  assert.equal((await one('sales2', /Hana \(Sales\) signed onto A4 R2 sales project/)).link, `#/project/${p}`);
  const s = ok(await c.sales.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 R4 sales work', signature: SIG, signature_name: c.sales.name }));
  for (const w of ['admin', 'ceo']) { const n = await one(w, /^A4 R4 sales work submitted/); assert.equal(n.major, 1, w); assert.equal(n.entity_type, 'submission'); assert.equal(n.entity_id, s.id); assert.equal(n.link, `#/project/${p}/tasks`); }
  await none('sales2', /A4 R4 sales work/); await none('sales', /A4 R4 sales work/);
  assert.equal((await c.sales2.req('POST', `/api/submissions/${s.id}/verify`, {})).status, 403, 'members still cannot verify');
  ok(await c.admin.req('POST', `/api/submissions/${s.id}/verify`, {}));
  assert.equal((await c.ceo.req('GET', '/api/notifications')).json.major.filter((n) => n.entity_type === 'submission' && n.entity_id === s.id).length, 0, 'verified: the CEO\'s alert is cleared (R1)');
  assert.equal((await one('sales', /^A4 R4 sales work verified/)).link, `#/project/${p}/tasks`);
  await none('sales2', /A4 R4 sales work verified/); // the verified copy goes to the person who sent it and the verifiers, not the whole department
  // a department with a lead: the lead verifies (urgent), the coordinator and CEO get a normal row
  const dp = ok(await createProject(c.admin, { name: 'A4 R4 design project', department_id: DESIGN })).id;
  await quiet();
  ok(await c.dmem.req('POST', `/api/projects/${dp}/submissions`, { name: 'A4 R4 design work', signature: SIG, signature_name: c.dmem.name }));
  assert.equal((await one('dlead', /^A4 R4 design work submitted/)).major, 1);
  assert.notEqual((await one('ceo', /^A4 R4 design work submitted/)).major, 1);
});

test('R3: a member of a department without a lead can accept, decline and finish requests to it; the buttons are offered (can_handle); a member of a department with a lead cannot', async () => {
  const mk = async (title) => ok(await c.dlead.req('POST', '/api/requests', { to_department_id: SALES, title })).id;
  const [a, b, d] = [await mk('A4 R3 accept me'), await mk('A4 R3 decline me'), await mk('A4 R3 finish me')];
  const ws = (await c.sales.req('GET', `/api/departments/${SALES}/workspace`)).json.requests;
  for (const rid of [a, b, d]) assert.equal(ws.find((r) => r.id === rid).can_handle, true, 'the Sales member is offered the buttons');
  assert.equal((await one('sales2', /A4 R3 accept me/)).major, 1);
  await quiet();
  ok(await c.sales.req('PATCH', `/api/requests/${a}`, { status: 'accepted' }));
  assert.equal((await c.sales2.req('GET', '/api/notifications')).json.major.filter((n) => n.entity_type === 'request' && n.entity_id === a).length, 0, 'accepted: her colleague\'s alert is cleared (R1)');
  assert.equal((await one('dlead', /^Request accepted: A4 R3 accept me$/)).link, `#/dept/${DESIGN}/requests`);
  assert.equal((await one('sales2', /^Request accepted: A4 R3 accept me$/)).link, `#/dept/${SALES}/requests`);
  ok(await c.sales2.req('PATCH', `/api/requests/${a}`, { status: 'done', response: 'sent over' }));
  ok(await c.sales.req('PATCH', `/api/requests/${b}`, { status: 'declined', response: 'not ours' }));
  ok(await c.sales2.req('PATCH', `/api/requests/${d}`, { status: 'done' }));
  await one('dlead', /^Request declined: A4 R3 decline me$/); await one('dlead', /^Request done: A4 R3 finish me$/);
  // Design has a lead: its members still cannot answer what is not tagged to them
  const x = ok(await c.slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A4 R3 design untagged' })).id;
  assert.equal((await c.dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests.find((r) => r.id === x).can_handle, false);
  const no = await c.dmem.req('PATCH', `/api/requests/${x}`, { status: 'accepted' });
  assert.equal(no.status, 403); assert.match(no.json.error, /with no lead, its members/);
  assert.equal((await c.dlead.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests.find((r) => r.id === x).can_handle, true);
});

test('I1: a member of a department without a lead can resolve and reopen problems escalated to it (can_resolve); a member of a department with a lead cannot', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 I1 design project', department_id: DESIGN })).id;
  const e = ok(await c.dlead.req('POST', '/api/escalations', { project_id: p, title: 'A4 I1 for sales', escalated_to_department_id: SALES })).id;
  assert.equal((await c.sales.req('GET', `/api/departments/${SALES}/workspace`)).json.escalations.find((x) => x.id === e).can_resolve, true);
  await quiet();
  ok(await c.sales2.req('PATCH', `/api/escalations/${e}`, { status: 'resolved', resolution: 'sorted' }));
  assert.equal((await c.sales.req('GET', '/api/notifications')).json.major.filter((n) => n.entity_type === 'problem' && n.entity_id === e).length, 0, 'resolved: the alerts are cleared (R1)');
  await one('dlead', /^Problem resolved: A4 I1 for sales$/);
  ok(await c.sales.req('PATCH', `/api/escalations/${e}`, { status: 'open' }));
  await one('dlead', /^Problem reopened: A4 I1 for sales$/);
  // Design has a lead: a designer who did not report it cannot resolve it
  const own = ok(await c.dlead.req('POST', '/api/escalations', { project_id: p, title: 'A4 I1 design own' })).id;
  assert.equal((await c.dmem.req('GET', `/api/projects/${p}`)).json.escalations.find((x) => x.id === own).can_resolve, false);
  assert.equal((await c.dmem.req('PATCH', `/api/escalations/${own}`, { status: 'resolved', resolution: 'x' })).status, 403);
  assert.equal((await c.admin.req('GET', `/api/projects/${p}`)).json.escalations.find((x) => x.id === own).can_resolve, true);
});

test('M3: saving a problem in the status it already has changes nothing and tells nobody', async () => {
  const e = ok(await c.dmem.req('POST', '/api/escalations', { title: 'A4 M3 same status', escalated_to_department_id: SITE })).id;
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/escalations/${e}`, { status: 'open' }));
  for (const w of ['dmem', 'slead', 'admin']) await none(w, /A4 M3 same status/);
  ok(await c.dlead.req('PATCH', `/api/escalations/${e}`, { status: 'resolved', resolution: 'done' }));
  await quiet();
  ok(await c.slead.req('PATCH', `/api/escalations/${e}`, { status: 'resolved', resolution: 'again' }));
  for (const w of ['dmem', 'dlead', 'admin']) await none(w, /A4 M3 same status/);
});

// ---------------------------------------------------------------- projects
test('phase change: the department lead and the people signed onto the project are told (plus the coordinator and CEO); never the one who moved it', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 phase project', department_id: DESIGN })).id;
  ok(await c.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: c.dmem.name }));
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/projects/${p}`, { phase: 'review' }));
  for (const w of ['dmem', 'admin', 'ceo']) { const n = await one(w, /^A4 phase project moved to review$/); assert.equal(n.link, `#/project/${p}`); assert.notEqual(n.major, 1); }
  await none('dlead', /A4 phase project/); await none('smem', /A4 phase project/); await none('sales', /A4 phase project/);
});

test('project details changed: one notification for one save, to the lead, the people signed on and the coordinator and CEO', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 details project', department_id: DESIGN })).id;
  ok(await c.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: c.dmem.name }));
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/projects/${p}`, { name: 'A4 details project renamed', doctor: 'Dr. A4', details: 'new details' }));
  const n = await one('dmem', /^Project details changed: A4 details project renamed$/);
  assert.equal(n.link, `#/project/${p}`); assert.match(n.body, /Taher \(Design lead\)/);
  await one('ceo', /^Project details changed: A4 details project renamed$/);
  await none('dlead', /A4 details project/);
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/projects/${p}`, { name: 'A4 details project renamed', doctor: 'Dr. A4', details: 'new details' }));
  await none('dmem', /Project details changed/); // nothing changed: nothing to tell
});

test('archive and restore: the department, Marketing (content pipeline) and the coordinator and CEO are told', async () => {
  const p = ok(await createProject(c.dlead, { name: 'A4 archive project', department_id: DESIGN })).id;
  await quiet();
  ok(await c.admin.req('PATCH', `/api/projects/${p}`, { archived: 1 }));
  for (const w of ['dmem', 'dlead', 'ceo']) assert.equal((await one(w, /^Project archived: A4 archive project$/)).link, `#/project/${p}`);
  assert.equal((await one('mkt', /^Project archived: A4 archive project$/)).link, `#/mkt/${p}`);
  await none('admin', /A4 archive project/); await none('smem', /A4 archive project/);
  ok(await c.ceo.req('PATCH', `/api/projects/${p}`, { archived: false }));
  await one('dmem', /^Project restored: A4 archive project$/);
  await one('admin', /^Project restored: A4 archive project$/);
});

test('removing your signature from a project tells the lead (and the coordinator and CEO), as signing on does', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 unsign project', department_id: DESIGN })).id;
  ok(await c.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: c.dmem.name }));
  await quiet();
  ok(await c.dmem.req('DELETE', `/api/projects/${p}/sign`));
  assert.equal((await one('dlead', /^Nour \(Designer\) removed their signature from A4 unsign project$/)).link, `#/project/${p}`);
  await one('admin', /removed their signature from A4 unsign project/);
  await none('dmem', /A4 unsign project/);
  await quiet();
  ok(await c.dmem.req('DELETE', `/api/projects/${p}/sign`)); // not signed on: nothing happened, nothing to tell
  await none('dlead', /A4 unsign project/);
});

// ---------------------------------------------------------------- submissions
test('a submission verified or returned by the coordinator is also told to the lead who was asked to verify it', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 verify project', department_id: DESIGN })).id;
  const s1 = ok(await c.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 sub verify', signature: SIG, signature_name: c.dmem.name }));
  const s2 = ok(await c.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 sub return', signature: SIG, signature_name: c.dmem.name }));
  await quiet();
  ok(await c.admin.req('POST', `/api/submissions/${s1.id}/verify`, {}));
  ok(await c.admin.req('POST', `/api/submissions/${s2.id}/return`, { note: 'redo' }));
  assert.equal((await one('dlead', /^A4 sub verify verified on A4 verify project$/)).link, `#/project/${p}/tasks`);
  assert.notEqual((await one('dlead', /^A4 sub return returned on A4 verify project$/)).major, 1, 'urgent only for the person whose work came back');
  assert.equal((await one('dmem', /^A4 sub return returned/)).major, 1);
});

test('a submission removed: the person who sent it (when someone else removed it), the lead and the coordinator and CEO are told', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 remove sub project', department_id: DESIGN })).id;
  const s1 = ok(await c.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 sub withdrawn', signature: SIG, signature_name: c.dmem.name }));
  const s2 = ok(await c.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 sub removed by ceo', signature: SIG, signature_name: c.dmem.name }));
  await quiet();
  ok(await c.dmem.req('DELETE', `/api/submissions/${s1.id}`));
  assert.equal((await one('dlead', /^Submission removed: A4 sub withdrawn on A4 remove sub project$/)).link, `#/project/${p}/tasks`);
  await one('admin', /^Submission removed: A4 sub withdrawn/);
  await none('dmem', /A4 sub withdrawn/);
  ok(await c.ceo.req('DELETE', `/api/submissions/${s2.id}`));
  assert.match((await one('dmem', /^Submission removed: A4 sub removed by ceo/)).body, /Chief Executive/);
  await none('ceo', /A4 sub removed by ceo/);
});

// ---------------------------------------------------------------- levels
test('a level\'s timeline changed or a level removed: the department is told; Marketing too when its photo requests go with the level', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 levels project', department_id: SITE })).id;
  const l = ok(await c.admin.req('POST', `/api/projects/${p}/levels`, { name: 'A4 Tiling' })).id;
  await quiet();
  ok(await c.admin.req('PATCH', `/api/levels/${l}`, { start_date: '2026-11-01', end_date: '2026-11-20' }));
  for (const w of ['slead', 'smem']) assert.equal((await one(w, /^Timeline changed: A4 Tiling — A4 levels project$/)).link, `#/project/${p}/levels`);
  await none('admin', /A4 Tiling/); await none('dmem', /A4 Tiling/);
  ok(await c.ceo.req('PATCH', `/api/levels/${l}`, { start_date: '2026-11-01', end_date: '2026-11-20' }));
  assert.equal((await got('smem', /Timeline changed: A4 Tiling/)).length, 1, 'the same dates again change nothing');
  await quiet();
  ok(await c.admin.req('DELETE', `/api/levels/${l}`));
  for (const w of ['slead', 'smem']) assert.equal((await one(w, /^Level removed: A4 Tiling — A4 levels project$/)).link, `#/project/${p}/levels`);
  assert.equal((await one('mkt', /^Level removed: A4 Tiling — A4 levels project$/)).link, `#/mkt/${p}`, 'its before/during/after photo requests went with it');
});

test('Marketing and the site team each get a link they can open for level photo prompts (Marketing: the content page)', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 level links project', department_id: SITE })).id;
  await quiet();
  const l = ok(await c.admin.req('POST', `/api/projects/${p}/levels`, { name: 'A4 Ceiling' })).id;
  assert.equal((await one('mkt', /^Level added: A4 Ceiling/)).link, `#/mkt/${p}`);
  assert.equal((await one('smem', /^Level added: A4 Ceiling/)).link, `#/project/${p}/shots`);
  ok(await c.smem.req('PATCH', `/api/levels/${l}`, { progress: 20 }));
  const b = await one('mkt', /BEFORE photo still missing — work started on A4 Ceiling/);
  assert.equal(b.link, `#/mkt/${p}`); assert.equal(b.can_open, true);
  assert.equal((await one('slead', /BEFORE photo still missing — work started on A4 Ceiling/)).link, `#/project/${p}/shots`);
});

// ---------------------------------------------------------------- files: one notification per batch
test('several papers uploaded together are one notification that counts them; once read, the next upload is a new one', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 papers project', department_id: DESIGN })).id;
  await quiet();
  for (const n of [1, 2, 3]) ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20paper%20${n}`, `a4-paper-${n}.pdf`, Buffer.from('%PDF-1.4 ' + n)));
  const n = await one('dlead', /^Nour \(Designer\) uploaded/);
  assert.equal(n.title, 'Nour (Designer) uploaded 3 papers'); assert.equal(n.link, `#/project/${p}/papers`); assert.match(n.body, /A4 papers project/);
  assert.equal((await one('admin', /^Nour \(Designer\) uploaded/)).title, 'Nour (Designer) uploaded 3 papers');
  await none('dmem', /uploaded/);
  await quiet('dlead');
  ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20paper%204`, 'a4-paper-4.pdf', Buffer.from('%PDF-1.4 4')));
  assert.equal((await one('dlead', /^Nour \(Designer\) uploaded/)).title, 'Nour (Designer) uploaded A4 paper 4', 'read: the next one starts afresh');
  assert.equal((await one('admin', /^Nour \(Designer\) uploaded/)).title, 'Nour (Designer) uploaded 4 papers', 'still unread for the coordinator: the count goes on');
  // another place is another batch
  ok(await c.dmem.upload(`/api/upload?kind=paper&department=${DESIGN}&title=A4%20dept%20paper`, 'a4-dept.pdf', Buffer.from('%PDF-1.4 d')));
  assert.equal((await got('admin', /^Nour \(Designer\) uploaded/)).length, 2);
});

test('several documents shared together are one notification for each person who can open them', async () => {
  await quiet();
  for (const n of [1, 2]) ok(await c.admin.upload(`/api/upload?kind=document&department=${DESIGN}&title=A4%20doc%20${n}`, `a4-doc-${n}.pdf`, Buffer.from('%PDF doc ' + n)));
  const n = await one('dmem', /A4 doc|new documents/);
  assert.equal(n.title, '2 new documents'); assert.equal(n.link, '#/documents?show=department'); // C10 (Task A8): the merged Papers page, Department documents
  await none('smem', /A4 doc|new documents/);
});

test('a big file sent in pieces is announced like any other upload, in the same batch', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 pieces project', department_id: DESIGN })).id;
  await quiet();
  const buf = Buffer.from('%PDF-1.4 pieces');
  const s = ok(await c.dmem.req('POST', '/api/uploads', { target: 'file', name: 'a4-pieces.pdf', size: buf.length, params: { kind: 'paper', project: p, title: 'A4 pieces' } }));
  ok(await c.dmem.req('PUT', `/api/uploads/${s.id}?offset=0`, undefined, { raw: buf, headers: { 'content-type': 'application/octet-stream' } }));
  ok(await c.dmem.req('POST', `/api/uploads/${s.id}/complete`, {}));
  ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20direct`, 'a4-direct.pdf', Buffer.from('%PDF-1.4 d')));
  assert.equal((await one('dlead', /^Nour \(Designer\) uploaded/)).title, 'Nour (Designer) uploaded 2 papers');
});

test('a file removed: the person who uploaded it (when someone else removed it) and the people told about the upload', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 remove file project', department_id: DESIGN })).id;
  const f1 = ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20gone%20paper`, 'a4-gone.pdf', Buffer.from('%PDF gone'))).id;
  const f2 = ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20own%20paper`, 'a4-own.pdf', Buffer.from('%PDF own'))).id;
  await quiet();
  ok(await c.admin.req('DELETE', `/api/files/${f1}`));
  const n = await one('dmem', /^Paper removed: A4 gone paper$/);
  assert.equal(n.link, `#/project/${p}/papers`); assert.match(n.body, /Coordinator/);
  await one('dlead', /^Paper removed: A4 gone paper$/);
  await none('admin', /A4 gone paper/);
  ok(await c.dmem.req('DELETE', `/api/files/${f2}`));
  await one('dlead', /^Paper removed: A4 own paper$/);
  await none('dmem', /A4 own paper/);
});

// ---------------------------------------------------------------- requests
test('a request sent: the sending department\'s lead is told; answers reach both sides, each with a link to its own Requests page', async () => {
  await quiet();
  const r = ok(await c.dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'A4 two sides', tagged_user_id: id.smem }));
  const sent = await one('dlead', /^Request sent to Site Engineers: A4 two sides$/);
  assert.equal(sent.link, `#/dept/${DESIGN}/requests`); assert.notEqual(sent.major, 1);
  await quiet();
  ok(await c.slead.req('PATCH', `/api/requests/${r.id}`, { status: 'accepted' }));
  assert.equal((await one('smem', /^Request accepted: A4 two sides$/)).link, `#/dept/${SITE}/requests`, 'the tagged person learns the lead took it');
  assert.equal((await one('dmem', /^Request accepted: A4 two sides$/)).link, `#/dept/${DESIGN}/requests`);
  await none('slead', /A4 two sides/);
  ok(await c.smem.req('PATCH', `/api/requests/${r.id}`, { status: 'done', response: 'sent' }));
  await one('slead', /^Request done: A4 two sides$/);
});

// ---------------------------------------------------------------- problems (A2 M3)
test('A2 M3: a problem escalated to a department without the Problems tool links its people to their Requests page, which lists it', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 M3 project', department_id: DESIGN })).id;
  await quiet();
  const e = ok(await c.dlead.req('POST', '/api/escalations', { project_id: p, title: 'A4 M3 lost keys', escalated_to_department_id: RECEPTION, urgency: 4 }));
  const n = await one('rec', /A4 M3 lost keys/);
  assert.equal(n.title, 'Problem escalated to Admin & Reception (4/5): A4 M3 lost keys');
  assert.equal(n.link, `#/dept/${RECEPTION}/requests`); assert.equal(n.major, 1); assert.equal(n.entity_type, 'problem'); assert.equal(n.entity_id, e.id);
  const ws = await c.rec.req('GET', `/api/departments/${RECEPTION}/workspace`);
  assert.equal(ws.status, 200);
  assert.ok(ws.json.department.modules.includes('requests') && !ws.json.department.modules.includes('problems'));
  assert.ok(ws.json.escalations.some((x) => x.id === e.id), 'the Requests page has it to show');
  // resolving it tells the department it was escalated to, at the same place
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/escalations/${e.id}`, { status: 'resolved', resolution: 'found them' }));
  assert.equal((await one('rec', /^Problem resolved: A4 M3 lost keys$/)).link, `#/dept/${RECEPTION}/requests`);
});

test('M4: a problem cannot be escalated to a department with neither Problems nor Requests (no page would show it there)', async () => {
  const dep = ok(await c.admin.req('POST', '/api/departments', { name: 'A4 Quiet Dept' })).id;
  ok(await c.admin.req('PATCH', `/api/departments/${dep}`, { modules: ['team'] }));
  await quiet('dlead', 'admin');
  const r = await c.dmem.req('POST', '/api/escalations', { title: 'A4 nowhere to show', escalated_to_department_id: dep });
  assert.equal(r.status, 400); assert.equal(r.json.error, "That department can't receive problems.");
  await none('dlead', /A4 nowhere to show/); await none('admin', /A4 nowhere to show/);
  ok(await c.admin.req('DELETE', `/api/departments/${dep}`)); // not used again
});

test('a problem resolved or reopened: the leads of the department it was escalated to are told too, on their own Problems tab', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 resolve project', department_id: DESIGN })).id;
  const e = ok(await c.dmem.req('POST', '/api/escalations', { project_id: p, title: 'A4 resolve me', escalated_to_department_id: SITE }));
  await quiet();
  ok(await c.dlead.req('PATCH', `/api/escalations/${e.id}`, { status: 'resolved', resolution: 'done' }));
  assert.equal((await one('slead', /^Problem resolved: A4 resolve me$/)).link, `#/dept/${SITE}/problems`);
  assert.equal((await one('dmem', /^Problem resolved: A4 resolve me$/)).link, `#/project/${p}/problems`);
  ok(await c.dmem.req('PATCH', `/api/escalations/${e.id}`, { status: 'open' }));
  const r = await one('slead', /^Problem reopened: A4 resolve me$/); assert.notEqual(r.major, 1);
  await one('dlead', /^Problem reopened: A4 resolve me$/);
});

// ---------------------------------------------------------------- people (Setup changes that affect a person)
test('M2: a new person in a department is a Setup change: nobody else is told', async () => {
  await quiet();
  const u = await newUser(demo, c.admin, { role: 'member', department_id: DESIGN, name: 'A4 New Designer' });
  for (const w of ['dlead', 'dmem', 'slead', 'admin']) await none(w, /A4 New Designer/);
  c.newDesigner = u.client; id.newDesigner = u.id; ALL.push('newDesigner');
});

test('moving, promoting and switching off a person: only that person is told (M2)', async () => {
  await quiet();
  ok(await c.admin.req('PATCH', `/api/users/${id.newDesigner}`, { department_id: SITE }));
  const me = (await c.newDesigner.req('GET', '/api/notifications?unread=1')).json.notifications.filter((n) => /Your account was updated/.test(n.title));
  assert.equal(me.length, 1); assert.equal(me[0].body, 'You moved to Site Engineers'); assert.equal(me[0].link, '#/');
  for (const w of ['dlead', 'dmem', 'slead', 'smem', 'admin']) await none(w, /A4 New Designer/);
  await c.newDesigner.req('POST', '/api/notifications/read', { all: true });
  ok(await c.admin.req('PATCH', `/api/users/${id.newDesigner}`, { role: 'lead' }));
  assert.equal((await c.newDesigner.req('GET', '/api/notifications?unread=1')).json.notifications.find((n) => /Your account was updated/.test(n.title)).body, 'Your role is now Lead');
  ok(await c.admin.req('PATCH', `/api/users/${id.newDesigner}`, { name: 'A4 New Designer', email_notify: 0 }));
  assert.equal((await c.newDesigner.req('GET', '/api/notifications?unread=1')).json.notifications.filter((n) => /Your account was updated/.test(n.title)).length, 1, 'a change that is not role, department or access is not announced');
  await quiet('slead');
  ok(await c.admin.req('PATCH', `/api/users/${id.newDesigner}`, { active: 0 }));
  ALL.splice(ALL.indexOf('newDesigner'), 1); // signed out now
  await none('slead', /A4 New Designer/);
});

// ---------------------------------------------------------------- checklist items, calls & visits
test('a checklist item added or removed: the department is told (and nobody outside it)', async () => {
  await quiet();
  const t = ok(await c.admin.req('POST', '/api/templates', { department_id: DESIGN, name: 'A4 Lighting plan' })).id;
  for (const w of ['dlead', 'dmem']) assert.equal((await one(w, /^New checklist item for Design: A4 Lighting plan$/)).link, `#/dept/${DESIGN}`);
  await none('smem', /A4 Lighting plan/); await none('admin', /A4 Lighting plan/);
  ok(await c.ceo.req('DELETE', `/api/templates/${t}`));
  await one('dmem', /^Checklist item removed from Design: A4 Lighting plan$/);
  await none('ceo', /A4 Lighting plan/);
});

test('a calls & visits entry edited or removed by someone else: the person who logged it is told; their own changes tell nobody', async () => {
  const l = ok(await c.rec.req('POST', '/api/logs', { kind: 'call_in', subject: 'A4 call', contact: 'Dr. A4' })).id;
  await quiet();
  ok(await c.rec.req('PATCH', `/api/logs/${l}`, { notes: 'own edit' }));
  await none('rec', /A4 call/);
  ok(await c.admin.req('PATCH', `/api/logs/${l}`, { notes: 'checked' }));
  const n = await one('rec', /^Your calls & visits entry was edited: A4 call$/);
  assert.equal(n.link, `#/dept/${RECEPTION}/log`); assert.match(n.body, /Coordinator/);
  ok(await c.admin.req('DELETE', `/api/logs/${l}`));
  await one('rec', /^Your calls & visits entry was removed: A4 call$/);
});

// ---------------------------------------------------------------- accounting
const LINES = (acc) => [{ account_id: acc['5214'], debit: 100 }, { account_id: acc['1231'], credit: 100 }];
test('journal entries: corrected after a return, changed or deleted by someone else, and voided are all told to the people concerned', async () => {
  const acc = Object.fromEntries((await c.acc.req('GET', '/api/acc/accounts')).json.accounts.map((a) => [a.number, a.id]));
  const e = ok(await c.acc.req('POST', '/api/acc/entries', { date: '2026-10-01', memo: 'A4 fuel', lines: LINES(acc) }));
  ok(await c.admin.req('POST', `/api/acc/entries/${e.id}/return`, { note: 'split it' }));
  await quiet();
  ok(await c.acc.req('PATCH', `/api/acc/entries/${e.id}`, { date: '2026-10-01', memo: 'A4 fuel fixed', lines: LINES(acc) }));
  for (const w of ['admin', 'ceo']) await one(w, new RegExp(`^Journal entry #${e.entry_no} corrected, awaiting verification$`));
  await none('acc', /Journal entry/);
  ok(await c.acc.req('PATCH', `/api/acc/entries/${e.id}`, { date: '2026-10-01', memo: 'A4 fuel fixed again', lines: LINES(acc) }));
  assert.equal((await got('admin', /Journal entry/)).length, 1, 'own draft edited again (not after a return): nothing new');
  ok(await c.ceo.req('PATCH', `/api/acc/entries/${e.id}`, { date: '2026-10-02', memo: 'A4 fuel by ceo', lines: LINES(acc) }));
  const ch = await one('acc', new RegExp(`^Journal entry #${e.entry_no} was changed by Chief Executive$`));
  assert.match(ch.link, /^#\/dept\/\d+\/accounting$/);
  ok(await c.admin.req('POST', `/api/acc/entries/${e.id}/post`, {}));
  await quiet();
  ok(await c.ceo.req('POST', `/api/acc/entries/${e.id}/void`, { note: 'duplicate' }));
  await one('acc', new RegExp(`^Journal entry #${e.entry_no} voided$`));
  await one('admin', new RegExp(`^Journal entry #${e.entry_no} voided$`));
  await none('ceo', /Journal entry/);
  const d = ok(await c.acc.req('POST', '/api/acc/entries', { date: '2026-10-03', memo: 'A4 to delete', lines: LINES(acc) }));
  await quiet();
  ok(await c.admin.req('DELETE', `/api/acc/entries/${d.id}`));
  await one('acc', new RegExp(`^Journal entry #${d.entry_no} was deleted$`));
});

test('a project budget set: Accounting (no lead: its members) and the coordinator and CEO are told, with Western digits', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 budget project', department_id: DESIGN })).id;
  await quiet();
  ok(await c.admin.req('PATCH', `/api/fin/projects/${p}/budget`, { budget: 1250000 }));
  for (const w of ['acc', 'ceo']) { const n = await one(w, /^Budget set for A4 budget project: 1,250,000$/); assert.equal(n.link, '#/finance'); }
  await none('admin', /A4 budget project/); await none('dlead', /Budget set/);
});

test('R4: with no accounting lead, a draft waiting to be posted is urgent for the coordinator and CEO (entry alert), not for Accounting\'s members; posting, returning and deleting clear it', async () => {
  const acc = Object.fromEntries((await c.acc.req('GET', '/api/acc/accounts')).json.accounts.map((a) => [a.number, a.id]));
  const two = await newUser(demo, c.admin, { role: 'member', department_id: 6, name: 'A4 Accounts Two' });
  c.acc2 = two.client; id.acc2 = two.id; ALL.push('acc2');
  await quiet();
  const e = ok(await c.acc.req('POST', '/api/acc/entries', { date: '2026-10-04', memo: 'A4 R4 rent', lines: LINES(acc) }));
  const majorFor = async (w, eid) => (await c[w].req('GET', '/api/notifications')).json.major.filter((n) => n.entity_type === 'entry' && n.entity_id === eid);
  for (const w of ['admin', 'ceo']) {
    const n = await one(w, new RegExp(`^Journal entry #${e.entry_no} awaiting verification$`));
    assert.equal(n.major, 1, w); assert.equal(n.entity_type, 'entry'); assert.equal(n.entity_id, e.id); assert.equal(n.link, '#/dept/6/accounting');
  }
  await none('acc2', /Journal entry/); await none('acc', /Journal entry/);
  // opening the entry marks it read (the journal rows carry data-entity="entry:<id>")
  assert.equal((await c.ceo.req('POST', '/api/notifications/read', { entity_type: 'entry', entity_id: e.id })).json.marked, 1);
  ok(await c.admin.req('POST', `/api/acc/entries/${e.id}/return`, { note: 'add the receipt' }));
  assert.equal((await majorFor('admin', e.id)).length, 0, 'returned: cleared');
  ok(await c.acc.req('PATCH', `/api/acc/entries/${e.id}`, { date: '2026-10-04', memo: 'A4 R4 rent fixed', lines: LINES(acc) }));
  assert.equal((await majorFor('ceo', e.id)).length, 1, 'corrected: waiting again, urgent again');
  ok(await c.ceo.req('POST', `/api/acc/entries/${e.id}/post`, {}));
  for (const w of ['admin', 'ceo']) assert.equal((await majorFor(w, e.id)).length, 0, `posted: cleared for ${w}`);
  await quiet('acc'); // "needs changes" and "posted" reached the writer
  const d = ok(await c.acc2.req('POST', '/api/acc/entries', { date: '2026-10-05', memo: 'A4 R4 drop', lines: LINES(acc) }));
  await none('acc', /Journal entry/); // a colleague who cannot post is not told
  assert.equal((await majorFor('admin', d.id)).length, 1);
  ok(await c.acc2.req('DELETE', `/api/acc/entries/${d.id}`));
  assert.equal((await majorFor('admin', d.id)).length, 0, 'deleted: cleared');
});

test('I2: a second accounting department: its lead posts entries and gets each journal alert with a link to its own journal', async () => {
  const acc = Object.fromEntries((await c.acc.req('GET', '/api/acc/accounts')).json.accounts.map((a) => [a.number, a.id]));
  const dep = ok(await c.admin.req('POST', '/api/departments', { name: 'A4 Books Two' })).id;
  ok(await c.admin.req('PATCH', `/api/departments/${dep}`, { modules: ['accounting', 'team'] }));
  const lead = await newUser(demo, c.admin, { role: 'lead', department_id: dep, name: 'A4 Books Lead' });
  c.books = lead.client; id.books = lead.id; ALL.push('books');
  await quiet();
  const e = ok(await c.acc.req('POST', '/api/acc/entries', { date: '2026-10-06', memo: 'A4 books', lines: LINES(acc) }));
  const n = await one('books', new RegExp(`^Journal entry #${e.entry_no} awaiting verification$`));
  assert.equal(n.major, 1); assert.equal(n.link, `#/dept/${dep}/accounting`);
  assert.notEqual((await one('admin', new RegExp(`^Journal entry #${e.entry_no} awaiting verification$`))).major, 1, 'someone can post it: the coordinator is told, not alerted');
  ok(await c.books.req('POST', `/api/acc/entries/${e.id}/post`, {}));
  assert.equal((await one('acc', new RegExp(`^Journal entry #${e.entry_no} posted$`))).link, '#/dept/6/accounting');
  ok(await c.ceo.req('POST', `/api/acc/entries/${e.id}/void`, { note: 'wrong month' }));
  assert.equal((await one('books', new RegExp(`^Journal entry #${e.entry_no} voided$`))).link, `#/dept/${dep}/accounting`);
  assert.equal((await one('acc2', new RegExp(`^Journal entry #${e.entry_no} voided$`))).link, '#/dept/6/accounting');
  ok(await c.admin.req('PATCH', `/api/users/${id.books}`, { active: 0 })); // later tests run with no accounting lead again
  ALL.splice(ALL.indexOf('books'), 1);
});

test('I2: a document removed, and someone else removing your own file, are told to the people concerned', async () => {
  const doc = ok(await c.admin.upload(`/api/upload?kind=document&department=${DESIGN}&title=A4%20old%20vendors`, 'a4-vendors.pdf', Buffer.from('%PDF v'))).id;
  const mine = ok(await c.dmem.upload('/api/upload?kind=submission', 'a4-draft-model.pdf', Buffer.from('%PDF m'))).id;
  await quiet();
  ok(await c.admin.req('DELETE', `/api/files/${doc}`));
  for (const w of ['dmem', 'dlead', 'ceo']) assert.equal((await one(w, /^Document removed: A4 old vendors$/)).link, '#/documents?show=department'); // C10
  await none('smem', /A4 old vendors/); await none('admin', /A4 old vendors/);
  ok(await c.admin.req('DELETE', `/api/files/${mine}`));
  const n = await one('dmem', /^Your file was removed: a4-draft-model\.pdf$/);
  assert.equal(n.link, '#/'); assert.equal(n.type, 'file_removed'); assert.match(n.body, /Coordinator/);
  await none('dlead', /a4-draft-model/);
});

test('I2: a photo request for another department: its uploads are one notification for Marketing; a reshoot or an approval reaches its people on their Photo requests page', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 reshoot project', department_id: DESIGN })).id;
  const s = ok(await c.mkt.req('POST', `/api/mkt/projects/${p}/shots`, { title: 'A4 site crew', assigned_department_id: SITE })).id;
  await quiet();
  for (const n of [1, 2]) ok(await c.smem.upload(`/api/mkt/upload?line=turnkey&shot=${s}`, `a4-crew-${n}.jpg`, Buffer.from('c' + n)));
  const up = await one('mkt', /^Omar \(Site engineer\) uploaded/);
  assert.equal(up.title, 'Omar (Site engineer) uploaded 2 files for: A4 site crew'); assert.equal(up.link, `#/mkt/${p}`);
  ok(await c.mkt.req('POST', `/api/mkt/shots/${s}/review`, { decision: 'reshoot', note: 'too dark' }));
  for (const w of ['smem', 'slead']) { const n = await one(w, /^Reshoot needed: A4 site crew$/); assert.equal(n.link, `#/dept/${SITE}/shots`); assert.equal(n.can_open, true); }
  await none('dmem', /A4 site crew/);
  ok(await c.smem.upload(`/api/mkt/upload?line=turnkey&shot=${s}`, 'a4-crew-3.jpg', Buffer.from('c3')));
  ok(await c.mkt.req('POST', `/api/mkt/shots/${s}/review`, { decision: 'approve' }));
  assert.equal((await one('smem', /^Approved: A4 site crew$/)).link, `#/dept/${SITE}/shots`);
});

test('M5: downloading a Marketing photo or video tells the coordinator (viewing does not)', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 download project', department_id: DESIGN })).id;
  const m = ok(await c.dmem.upload(`/api/mkt/upload?line=turnkey&project=${p}&title=A4%20lobby%20photo`, 'a4-lobby.jpg', Buffer.from('lob'))).id;
  await quiet();
  assert.equal((await c.mkt.req('GET', `/api/mkt/media/${m}/view`)).status, 200);
  await none('admin', /A4 lobby photo/);
  assert.equal((await c.mkt.req('GET', `/api/mkt/media/${m}/download`)).status, 200);
  const n = await one('admin', /^Salma \(Marketing\) downloaded A4 lobby photo$/);
  assert.equal(n.link, '#/activity?documents=1'); assert.match(n.body, /Marketing photo · A4 download project/);
  await none('ceo', /A4 lobby photo/); // the CEO only with the Overview switched on
});

// ---------------------------------------------------------------- marketing
test('a photo request for another department links its people to their own Photo requests page; withdrawing it tells them', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 shots project', department_id: DESIGN })).id;
  await quiet();
  const s = ok(await c.mkt.req('POST', `/api/mkt/projects/${p}/shots`, { title: 'A4 crew on site', assigned_department_id: SITE })).id;
  const n = await one('smem', /^Marketing asks for: A4 crew on site$/);
  assert.equal(n.link, `#/dept/${SITE}/shots`); assert.equal(n.can_open, true);
  const s2 = ok(await c.mkt.req('POST', `/api/mkt/projects/${p}/shots`, { title: 'A4 desk detail', assigned_department_id: DESIGN })).id;
  assert.equal((await one('dmem', /^Marketing asks for: A4 desk detail$/)).link, `#/project/${p}/shots`);
  await quiet();
  ok(await c.mkt.req('DELETE', `/api/mkt/shots/${s}`));
  assert.equal((await one('smem', /^Photo request withdrawn: A4 crew on site$/)).link, `#/dept/${SITE}/shots`);
  ok(await c.mkt.req('DELETE', `/api/mkt/shots/${s2}`));
  await one('dlead', /^Photo request withdrawn: A4 desk detail$/);
  await none('mkt', /A4 crew on site|A4 desk detail/);
});

test('several photos uploaded together are one notification for Marketing; Marketing filling a request itself tells the department', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 media project', department_id: DESIGN })).id;
  await quiet();
  for (const n of [1, 2, 3]) ok(await c.dmem.upload(`/api/mkt/upload?line=turnkey&project=${p}`, `a4-photo-${n}.jpg`, Buffer.from('jpg' + n)));
  const n = await one('mkt', /^Nour \(Designer\) added/);
  assert.equal(n.title, 'Nour (Designer) added 3 photos or videos to A4 media project'); assert.equal(n.link, `#/mkt/${p}`);
  // a shot of the department's capture plan, filled by Marketing itself
  const shot = (await c.mkt.req('GET', `/api/mkt/projects/${p}`)).json.shots.find((s) => s.assigned_department_id === DESIGN && s.kind === 'photo');
  assert.ok(shot, 'the design capture plan has a photo request');
  await quiet();
  ok(await c.mkt.upload(`/api/mkt/upload?line=turnkey&shot=${shot.id}`, 'a4-mkt-1.jpg', Buffer.from('m1')));
  ok(await c.mkt.upload(`/api/mkt/upload?line=turnkey&shot=${shot.id}`, 'a4-mkt-2.jpg', Buffer.from('m2')));
  const f = await one('dmem', /Marketing added/);
  assert.equal(f.title, `Marketing added 2 files for: ${shot.title}`); assert.equal(f.link, `#/project/${p}/shots`);
  await none('mkt', /Marketing added/);
});

test('a photo removed by Marketing: the person who took it is told, and the department when the request is open again', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 media removed project', department_id: DESIGN })).id;
  const shot = (await c.mkt.req('GET', `/api/mkt/projects/${p}`)).json.shots.find((s) => s.assigned_department_id === DESIGN && s.kind === 'photo');
  const m = ok(await c.dmem.upload(`/api/mkt/upload?line=turnkey&shot=${shot.id}&title=A4%20before%20shot`, 'a4-before.jpg', Buffer.from('b'))).id;
  await quiet();
  ok(await c.mkt.req('DELETE', `/api/mkt/media/${m}`));
  assert.equal((await one('dmem', /^Your photo was removed: A4 before shot$/)).link, `#/project/${p}/shots`);
  assert.equal((await one('dlead', new RegExp(`^Photo needed again: ${shot.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))).link, `#/project/${p}/shots`);
  await none('mkt', /A4 before shot|Photo needed again/);
});

test('Marketing\'s own work: publishing permission, devices and podcast episodes are told to the rest of Marketing', async () => {
  const p = ok(await createProject(c.admin, { name: 'A4 permission project', department_id: DESIGN })).id;
  const two = await newUser(demo, c.admin, { role: 'member', department_id: MARKETING, name: 'A4 Marketing Two' });
  c.mkt2 = two.client; id.mkt2 = two.id; ALL.push('mkt2');
  await quiet();
  ok(await c.mkt.req('PATCH', `/api/mkt/projects/${p}/permission`, { permission: 'granted' }));
  assert.equal((await one('mkt2', /^Publishing permission granted: A4 permission project$/)).link, `#/mkt/${p}`);
  const dv = ok(await c.mkt.req('POST', '/api/mkt/devices', { name: 'A4 Scanner' })).id;
  const home = `#/dept/${MARKETING}/marketing`;
  assert.equal((await one('mkt2', /^New device: A4 Scanner$/)).link, home);
  ok(await c.mkt.req('PATCH', `/api/mkt/devices/${dv}`, { notes: 'just notes' }));
  await none('mkt2', /A4 Scanner: /);
  ok(await c.mkt.req('PATCH', `/api/mkt/devices/${dv}`, { status: 'live' }));
  await one('mkt2', /^Device A4 Scanner: Live$/);
  ok(await c.mkt.req('DELETE', `/api/mkt/devices/${dv}`));
  await one('mkt2', /^Device removed: A4 Scanner$/);
  const ep = ok(await c.mkt.req('POST', '/api/mkt/episodes', { title: 'A4 Episode' })).id;
  await one('mkt2', /^New podcast episode: A4 Episode$/);
  ok(await c.mkt.req('PATCH', `/api/mkt/episodes/${ep}`, { status: 'published' }));
  await one('mkt2', /^Podcast episode A4 Episode: Published$/);
  ok(await c.mkt.req('DELETE', `/api/mkt/episodes/${ep}`));
  await one('mkt2', /^Podcast episode removed: A4 Episode$/);
  await none('mkt', /A4 Scanner|A4 Episode|A4 permission project/);
  await none('dmem', /A4 Scanner|A4 Episode|Publishing permission/);
});

test('I2: Marketing removing a colleague\'s trading or podcast file tells that colleague on their content page', async () => {
  const dv = ok(await c.mkt.req('POST', '/api/mkt/devices', { name: 'A4 Chair' })).id;
  const m = ok(await c.mkt2.upload(`/api/mkt/upload?line=trading&device=${dv}&title=A4%20chair%20front`, 'a4-chair.jpg', Buffer.from('ch'))).id;
  await quiet();
  ok(await c.mkt.req('DELETE', `/api/mkt/media/${m}`));
  assert.equal((await one('mkt2', /^Your photo was removed: A4 chair front$/)).link, `#/dept/${MARKETING}/marketing`);
  await none('mkt', /A4 chair front/);
});

// ---------------------------------------------------------------- C11: nothing about another department's item
test('visibility: a member of an unrelated department never receives anything about another department\'s item, and every link works for its reader', async () => {
  await quiet();
  const before = (await c.sales.req('GET', '/api/notifications')).json.max_id;
  const beforeRec = (await c.rec.req('GET', '/api/notifications')).json.max_id;
  // a full round of Design and Site work, none of it involving Sales or Reception
  const p = ok(await createProject(c.dlead, { name: 'A4 vis project', department_id: DESIGN })).id;
  ok(await c.dmem.req('POST', `/api/projects/${p}/sign`, { signature: SIG, signature_name: c.dmem.name }));
  ok(await c.dlead.req('PATCH', `/api/projects/${p}`, { phase: 'in_progress', details: 'vis details' }));
  const s = ok(await c.dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'A4 vis sub', signature: SIG, signature_name: c.dmem.name }));
  ok(await c.dlead.req('POST', `/api/submissions/${s.id}/return`, { note: 'again' }));
  const f = ok(await c.dmem.upload(`/api/upload?kind=paper&project=${p}&title=A4%20vis%20paper`, 'a4-vis.pdf', Buffer.from('%PDF vis'))).id;
  ok(await c.dmem.req('DELETE', `/api/files/${f}`));
  const e = ok(await c.dmem.req('POST', '/api/escalations', { project_id: p, title: 'A4 vis problem', escalated_to_department_id: SITE }));
  ok(await c.slead.req('PATCH', `/api/escalations/${e.id}`, { status: 'resolved', resolution: 'ok' }));
  const r = ok(await c.dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'A4 vis request', project_id: p }));
  ok(await c.slead.req('PATCH', `/api/requests/${r.id}`, { status: 'declined', response: 'no' }));
  const sp = ok(await createProject(c.admin, { name: 'A4 vis site project', department_id: SITE })).id;
  const l = ok(await c.admin.req('POST', `/api/projects/${sp}/levels`, { name: 'A4 vis level' })).id;
  ok(await c.smem.req('PATCH', `/api/levels/${l}`, { progress: 100 }));
  ok(await c.admin.req('POST', '/api/templates', { department_id: SITE, name: 'A4 vis checklist' }));
  ok(await c.admin.upload(`/api/upload?kind=document&department=${DESIGN}&title=A4%20vis%20doc`, 'a4-vis-doc.pdf', Buffer.from('%PDF d')));
  const salesRows = (await c.sales.req('GET', '/api/notifications')).json.notifications.filter((n) => n.id > before);
  assert.deepEqual(salesRows.map((n) => n.title), [], 'Sales hears nothing of Design and Site work');
  const recRows = (await c.rec.req('GET', '/api/notifications')).json.notifications.filter((n) => n.id > beforeRec);
  assert.deepEqual(recRows.map((n) => n.title), [], 'Reception hears nothing of it either');
  await none('smem', /A4 vis project|A4 vis sub|A4 vis paper|A4 vis doc/); // Site hears of the problem and the request through its lead only
  await none('dmem', /A4 vis checklist|A4 vis level/);
  // every row anyone has now opens for them: a project link only for its department (or the coordinator and CEO)
  for (const w of ALL) {
    const rows = (await c[w].req('GET', '/api/notifications')).json.notifications;
    for (const n of rows) assert.notEqual(n.can_open, false, `${w}: ${n.title} → ${n.link}`);
  }
});
