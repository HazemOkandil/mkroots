// Task 23 (spec 7.1, 17.8, 17.16): /api/me says which version is running, people can have a phone number (own account and the
// coordinator), the department team rows carry email and phone, and request rows say whether their project can be opened.
// Run: node --test tests/api/shell-api.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';

const DESIGN = 1, SITE = 2;
let demo, admin, dmem, dlead, dmemId, siteP, designP;
const phoneOf = async (id) => (await admin.req('GET', '/api/users')).json.users.find((u) => u.id === id).phone;

before(async () => {
  demo = await startDemo();
  [admin, dmem, dlead] = [await as(demo, 'admin'), await as(demo, 'dmem'), await as(demo, 'dlead')];
  dmemId = (await dmem.req('GET', '/api/me')).json.user.id;
  siteP = (await admin.req('POST', '/api/projects', { name: 'Shell site project', department_id: SITE })).json.id;
  designP = (await admin.req('POST', '/api/projects', { name: 'Shell design project', department_id: DESIGN })).json.id;
  assert.ok(siteP && designP);
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('/api/me reports the running version', async () => {
  for (const c of [dmem, admin]) {
    const r = await c.req('GET', '/api/me');
    assert.equal(r.status, 200);
    assert.equal(r.json.version, '1.2.0');
  }
});

test('PATCH /api/me stores a phone number, and the team rows show email and phone', async () => {
  const r = await dmem.req('PATCH', '/api/me', { phone: '+20 100 000 0000' });
  assert.equal(r.status, 200);
  assert.equal((await dmem.req('GET', '/api/me')).json.user.phone, '+20 100 000 0000', 'the person sees their own number');
  const ws = (await dlead.req('GET', `/api/departments/${DESIGN}/workspace`)).json;
  const me = ws.members.find((m) => m.id === dmemId);
  assert.equal(me.email, 'designer@dentflow.local');
  assert.equal(me.phone, '+20 100 000 0000');
  for (const m of ws.members) assert.ok('email' in m && 'phone' in m, 'every team row has both fields');
  // someone without a number has an empty value, not a missing one
  assert.ok(ws.members.some((m) => m.id !== dmemId && (m.phone === '' || m.phone === null)));
  // the phone can be cleared, and other settings are not touched by a phone-only change
  assert.equal((await dmem.req('PATCH', '/api/me', { phone: '' })).status, 200);
  const again = (await dlead.req('GET', `/api/departments/${DESIGN}/workspace`)).json.members.find((m) => m.id === dmemId);
  assert.ok(!again.phone, 'cleared');
  assert.equal((await dmem.req('GET', '/api/me')).json.user.email_notify, 1);
  assert.equal((await dmem.req('PATCH', '/api/me', { phone: 'y'.repeat(60) })).status, 200);
  assert.equal((await dmem.req('GET', '/api/me')).json.user.phone.length, 40, 'PATCH /api/me keeps 40 characters too');
  await dmem.req('PATCH', '/api/me', { phone: '+20 100 000 0000' });
});

test('a department team only shows its own people (another department cannot read their contact details)', async () => {
  const r = await dmem.req('GET', `/api/departments/${SITE}/workspace`);
  assert.equal(r.status, 403);
});

test('PATCH /api/users/:id stores at most 40 characters of phone, and leaves it alone when not sent', async () => {
  const r = await admin.req('PATCH', `/api/users/${dmemId}`, { phone: 'x'.repeat(60) });
  assert.equal(r.status, 200);
  assert.equal(await phoneOf(dmemId), 'x'.repeat(40));
  assert.equal((await admin.req('PATCH', `/api/users/${dmemId}`, { name: 'Designer Demo' })).status, 200);
  assert.equal(await phoneOf(dmemId), 'x'.repeat(40), 'not sent, not changed');
  // only the coordinator edits other people
  assert.equal((await dmem.req('PATCH', `/api/users/${dmemId}`, { phone: '1' })).status, 403);
});

test('a person can be added with a phone number', async () => {
  const r = await admin.req('POST', '/api/users', { name: 'Phone Person', email: 'phone.person@dentflow.local', role: 'member', department_id: DESIGN, password: 'TempUser!2026a', phone: '  +20 111  ' });
  assert.equal(r.status, 200);
  assert.equal(await phoneOf(r.json.id), '+20 111');
});

test('request rows say whether their project can be opened (project_visible)', async () => {
  // the coordinator may link any project: a Site project asked of Design, and a Design project asked of Site
  const toDesign = await admin.req('POST', '/api/requests', { from_department_id: SITE, to_department_id: DESIGN, project_id: siteP, title: 'Shell: from Site, Site project' });
  const own = await admin.req('POST', '/api/requests', { from_department_id: DESIGN, to_department_id: SITE, project_id: designP, title: 'Shell: from Design, Design project' });
  const none = await admin.req('POST', '/api/requests', { from_department_id: DESIGN, to_department_id: SITE, title: 'Shell: no project' });
  assert.ok(toDesign.json.id && own.json.id && none.json.id);

  const rows = (await dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests;
  const byTitle = (t) => rows.find((r) => r.title === t);
  assert.equal(byTitle('Shell: from Site, Site project').project_visible, false, 'a Site project is not openable by Design');
  assert.equal(byTitle('Shell: from Design, Design project').project_visible, true, 'Design’s own project is');
  assert.equal(byTitle('Shell: no project').project_visible, true, 'nothing to hide when no project is linked');
  for (const r of rows) assert.equal(typeof r.project_visible, 'boolean');
  // the row still names the project (the app shows it as plain text), the id is not needed for that
  assert.equal(byTitle('Shell: from Site, Site project').project_name, 'Shell site project');

  // the coordinator and CEO can open every project
  const aRows = (await admin.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests;
  assert.equal(aRows.find((r) => r.title === 'Shell: from Site, Site project').project_visible, true);
  const ov = (await admin.req('GET', '/api/overview')).json.requests;
  assert.ok(ov.length && ov.every((r) => r.project_visible === true));

  // the same rows inside a project
  const inProject = (await dmem.req('GET', `/api/projects/${designP}`)).json.requests;
  assert.ok(inProject.length && inProject.every((r) => typeof r.project_visible === 'boolean'));
});

test('problem rows carry project_visible too', async () => {
  const e = await admin.req('POST', '/api/escalations', { project_id: siteP, title: 'Shell: site problem for Design', escalated_to_department_id: DESIGN, urgency: 2 });
  assert.equal(e.status, 200);
  const rows = (await dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.escalations;
  const row = rows.find((r) => r.title === 'Shell: site problem for Design');
  assert.ok(row, 'escalated to Design, so Design sees it');
  assert.equal(row.project_visible, false);
});

