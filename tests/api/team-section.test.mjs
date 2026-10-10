// Acceptance round 1, C3 (Task A7): the Team section is hidden in a department with at most one active person (leads plus members).
// The server gives the number with every department it sends (GET /api/me: departments and all_departments, and the department of the
// workspace), so the page never has to count people itself. Setup -> People is where the coordinator manages them.
// Run: node --test tests/api/team-section.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';

let d, admin, ceo, dmem, rec;
before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); dmem = await as(d, 'dmem'); rec = await as(d, 'rec');
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const me = async (c) => { const r = await c.req('GET', '/api/me'); assert.equal(r.status, 200, r.text); return r.json; };
const countOf = (list, key) => (list.find((x) => x.key === key) || {}).team_count;
const deptId = async (key) => (await me(admin)).all_departments.find((x) => x.key === key).id;
const workspaceCount = async (c, id) => { const r = await c.req('GET', `/api/departments/${id}/workspace`); assert.equal(r.status, 200, r.text); return r.json.department.team_count; };

test('every department the server sends carries team_count: the active leads plus members in it', async () => {
  const m = await me(admin);
  // the demo: Design and Site have a lead and a member; Installation, Sales, Marketing, Accounting and Reception have one person each
  const want = { design: 2, site: 2, installation: 1, marketing: 1, sales: 1, accounting: 1, reception: 1 };
  for (const [key, n] of Object.entries(want)) {
    assert.equal(countOf(m.all_departments, key), n, `all_departments: ${key}`);
    assert.equal(countOf(m.departments, key), n, `departments (coordinator): ${key}`);
  }
  assert.equal(countOf((await me(ceo)).all_departments, 'reception'), 1, 'the CEO gets the same numbers');
  // a member gets the number for their own department in both lists
  const own = await me(dmem);
  assert.equal(countOf(own.departments, 'design'), 2); assert.equal(countOf(own.all_departments, 'design'), 2);
  assert.equal(countOf((await me(rec)).departments, 'reception'), 1);
  // C11 (review M7): a head-count is only sent for the person's own department; the other departments carry no team_count at all
  for (const [who, c, mine] of [['Design member', dmem, 'design'], ['Reception member', rec, 'reception']]) {
    for (const x of (await me(c)).all_departments) assert.equal(Object.hasOwn(x, 'team_count'), x.key === mine, `${who}: team_count for ${x.key}`);
  }
  for (const x of m.all_departments) assert.equal(Object.hasOwn(x, 'team_count'), true, `the coordinator gets it for ${x.key}`);
  for (const x of (await me(ceo)).all_departments) assert.equal(Object.hasOwn(x, 'team_count'), true, `the CEO gets it for ${x.key}`);
  // the modules list is untouched: Setup still shows the Team switch as it was saved
  assert.ok(m.all_departments.find((x) => x.key === 'reception').modules.includes('team'), 'the Team tool stays switched on in Setup');
});

test('the workspace of a department sends the same count', async () => {
  assert.equal(await workspaceCount(admin, await deptId('reception')), 1);
  assert.equal(await workspaceCount(rec, await deptId('reception')), 1);
  assert.equal(await workspaceCount(dmem, await deptId('design')), 2);
  assert.equal(await workspaceCount(ceo, await deptId('design')), 2);
});

test('a second person makes it 2, an inactive person does not count, and a lead counts like a member', async () => {
  const mk = await admin.req('POST', '/api/departments', { name: 'Team count test' });
  assert.equal(mk.status, 200, mk.text); const id = mk.json.id;
  assert.equal(await workspaceCount(admin, id), 0, 'nobody yet');
  const first = await newUser(d, admin, { role: 'lead', department_id: id });
  assert.equal(await workspaceCount(admin, id), 1);
  assert.equal(countOf((await me(admin)).all_departments, 'team-count-test'), 1);
  const second = await newUser(d, admin, { role: 'member', department_id: id });
  assert.equal(await workspaceCount(admin, id), 2, 'a lead and a member');
  assert.equal(countOf((await me(second.client)).departments, 'team-count-test'), 2, 'the member sees it too');
  assert.equal((await admin.req('PATCH', `/api/users/${second.id}`, { active: 0 })).status, 200);
  assert.equal(await workspaceCount(admin, id), 1, 'an inactive person is not counted');
  assert.equal((await admin.req('PATCH', `/api/users/${second.id}`, { active: 1 })).status, 200);
  assert.equal(await workspaceCount(admin, id), 2, 'and counts again when they are back');
  // moving the member to another department takes them out of this one
  assert.equal((await admin.req('PATCH', `/api/users/${second.id}`, { department_id: await deptId('reception') })).status, 200);
  assert.equal(await workspaceCount(admin, id), 1);
  assert.equal(await workspaceCount(admin, await deptId('reception')), 2, 'Reception now has two people, so its Team section returns');
  assert.equal(first.id > 0, true);
});

test('the count never lets someone read another department\'s workspace', async () => {
  assert.equal((await dmem.req('GET', `/api/departments/${await deptId('reception')}/workspace`)).status, 403);
});
