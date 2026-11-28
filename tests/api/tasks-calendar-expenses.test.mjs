// 1.3 — team tasks & time, the Marketing content calendar and the expenses board.
//  - A lead sends a task; only the lead changes or removes it; the department sees it, another department does not.
//  - The clock: start/stop, one clock per person, submit stops it; only the lead completes or returns (never their own work).
//  - Calendar: only the Marketing lead writes; a member sees only the posts she shared; a non-Marketing person is refused.
//  - Expenses: a member sees only her own rows, the lead sees the department's and the totals by product.
// Run: node --test tests/api/tasks-calendar-expenses.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser } from '../helpers/client.mjs';

const DESIGN = 1, SITE = 2, MARKETING = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let d, admin, ceo, dlead, dmem, dmem2, slead, smem, mkt, mktLead, mktMember;

const tasks = (c, dept) => c.req('GET', `/api/departments/${dept}/tasks`);
const task = async (c, dept, id) => (await tasks(c, dept)).json.tasks.find((t) => t.id === id);
const send = (c, body) => c.req('POST', '/api/tasks', { department_id: DESIGN, ...body });
const calendar = (c, dept = MARKETING, month = '2026-12') => c.req('GET', `/api/marketing/calendar?department=${dept}&month=${month}`);
const expenses = (c, dept) => c.req('GET', '/api/expenses' + (dept ? `?department=${dept}` : ''));

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo');
  dlead = await as(d, 'dlead'); dmem = await as(d, 'dmem'); slead = await as(d, 'slead'); smem = await as(d, 'smem'); mkt = await as(d, 'mkt');
  dmem2 = (await newUser(d, admin, { role: 'member', department_id: DESIGN, name: 'Second designer (test)' })).client;
  // the demo's Marketing person is a member: the calendar needs a Marketing lead of its own
  const made = await newUser(d, admin, { role: 'lead', department_id: MARKETING, name: 'Marketing lead (test)' });
  mktLead = made.client; mktMember = mkt;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('a lead sends a task; the department sees it and another department cannot', async () => {
  const r = await send(dlead, { title: 'Cut the zirconia bridge model', details: 'Nile arch, upper.', assigned_to: (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Nour')).id });
  assert.equal(r.status, 200, r.text);
  const list = await tasks(dlead, DESIGN);
  assert.equal(list.status, 200, list.text);
  assert.equal(list.json.can_manage, true);
  const t = list.json.tasks.find((x) => x.id === r.json.id);
  assert.equal(t.title, 'Cut the zirconia bridge model');
  assert.equal(t.status, 'assigned');
  assert.equal(t.assigned_name, 'Nour (Designer)');
  assert.equal(t.created_name, 'Taher (Design lead)');
  // the whole department sees the list, the assignee included
  const mine = await tasks(dmem, DESIGN);
  assert.equal(mine.status, 200);
  assert.ok(mine.json.tasks.some((x) => x.id === r.json.id));
  assert.equal(mine.json.can_manage, false);
  // another department neither reads it nor is told about it
  assert.deepEqual([(await tasks(smem, DESIGN)).status, (await tasks(smem, DESIGN)).json.error], [403, 'This belongs to another department.']);
  assert.equal((await tasks(smem, SITE)).status, 200, 'Site reads its own board');
  // the lead may send to a person of the department only, and to a project of the department only
  const siteMember = (await tasks(slead, SITE)).json.members[0].id;
  assert.deepEqual([(await send(dlead, { title: 'Wrong person', assigned_to: siteMember })).status], [400]);
  const siteProject = (await createProject(admin, { name: '1.3 site project', department_id: SITE })).json.id;
  const wrong = await send(dlead, { title: 'Wrong project', project_id: siteProject });
  assert.deepEqual([wrong.status, wrong.json.error], [400, 'That project belongs to another department.']);
  assert.equal((await send(dlead, { title: '' })).status, 400, 'a task needs a name');
});

test('only the lead sends, changes and removes a task; the assigned person only runs it', async () => {
  assert.deepEqual([(await send(dmem, { title: 'A member cannot send' })).status, (await send(dmem, { title: 'x' })).json.error], [403, 'Only the department lead can send tasks.']);
  const made = await send(dlead, { title: 'Change me', assigned_to: (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Nour')).id });
  assert.equal((await dmem.req('PATCH', `/api/tasks/${made.json.id}`, { title: 'Hijacked' })).status, 403);
  assert.equal((await dmem.req('DELETE', `/api/tasks/${made.json.id}`)).status, 403);
  assert.deepEqual([(await dmem.req('PATCH', `/api/tasks/${made.json.id}`, { title: 'x' })).json.error], ['Only the department lead can change tasks.']);
  const renamed = await dlead.req('PATCH', `/api/tasks/${made.json.id}`, { title: 'Changed by the lead' });
  assert.equal(renamed.status, 200, renamed.text);
  assert.equal((await task(dlead, DESIGN, made.json.id)).title, 'Changed by the lead');
  assert.equal((await dlead.req('DELETE', `/api/tasks/${made.json.id}`)).status, 200);
  assert.equal(await task(dlead, DESIGN, made.json.id), undefined);
  assert.equal((await slead.req('DELETE', `/api/tasks/${made.json.id}`)).status, 404, 'gone, and another department cannot reach it anyway');
});

test('the clock: start and stop, one clock per person, and submit stops it', async () => {
  const nour = (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Nour')).id;
  const a = (await send(dlead, { title: 'Clock A', assigned_to: nour })).json.id;
  const b = (await send(dlead, { title: 'Clock B', assigned_to: nour, details: 'Keep this brief.' })).json.id;
  // a task not sent to a person cannot be started by that person
  const c = (await send(dlead, { title: 'Nobody’s clock' })).json.id;
  assert.deepEqual([(await dmem.req('POST', `/api/tasks/${c}/start`, {})).status], [403]);

  assert.equal((await dmem.req('POST', `/api/tasks/${a}/start`, {})).status, 200);
  await sleep(1100);
  const running = await task(dmem, DESIGN, a);
  assert.ok(running.running_since, 'the clock is running');
  assert.equal(running.status, 'in_progress', 'starting turns Assigned into Working');
  assert.ok(running.seconds_live >= 1, `the live count includes the open stretch: ${running.seconds_live}`);
  const first = await dmem.req('POST', `/api/tasks/${a}/stop`, {});
  assert.equal(first.status, 200);
  const stopped = await task(dmem, DESIGN, a);
  assert.equal(stopped.running_since, null);
  assert.ok(stopped.seconds >= 1, `time is kept: ${stopped.seconds}`);

  // one clock per person: starting another task folds in and stops the first
  assert.equal((await dmem.req('POST', `/api/tasks/${a}/start`, {})).status, 200);
  await sleep(1100);
  assert.equal((await dmem.req('POST', `/api/tasks/${b}/start`, {})).status, 200);
  const [afterA, afterB] = [await task(dmem, DESIGN, a), await task(dmem, DESIGN, b)];
  assert.equal(afterA.running_since, null, 'the earlier clock was stopped');
  assert.ok(afterA.seconds >= stopped.seconds + 1, `${afterA.seconds} > ${stopped.seconds}`);
  assert.ok(afterB.running_since, 'the new one runs');
  // a stopped clock is not restarted twice, and a second stop adds nothing
  assert.equal((await dmem.req('POST', `/api/tasks/${b}/stop`, {})).status, 200);
  const closed = (await task(dmem, DESIGN, b)).seconds;
  assert.equal((await dmem.req('POST', `/api/tasks/${b}/stop`, {})).status, 200);
  assert.equal((await task(dmem, DESIGN, b)).seconds, closed, 'a second stop is harmless');

  // submitting stops the clock and asks the lead to look
  assert.equal((await dmem.req('POST', `/api/tasks/${b}/start`, {})).status, 200);
  await sleep(1100);
  const sub = await dmem.req('POST', `/api/tasks/${b}/submit`, { note: 'Done, in the shared folder.' });
  assert.equal(sub.status, 200, sub.text);
  const submitted = await task(dmem, DESIGN, b);
  assert.equal(submitted.status, 'submitted');
  assert.equal(submitted.details, 'Keep this brief.', 'the note never replaces the lead\'s brief');
  assert.equal(submitted.submitted_note, 'Done, in the shared folder.');
  assert.equal(submitted.running_since, null, 'the clock stopped on submit');
  assert.ok(submitted.seconds >= closed + 1);
  assert.ok(submitted.submitted_at);
  // nobody but the person it was sent to submits it
  assert.deepEqual([(await dlead.req('POST', `/api/tasks/${a}/submit`, {})).status], [403]);
  // and it cannot be started once it is waiting for review
  assert.deepEqual([(await dmem.req('POST', `/api/tasks/${b}/start`, {})).status, (await dmem.req('POST', `/api/tasks/${b}/start`, {})).json.error], [400, 'This task is waiting for review or already done.']);
});

test('the lead completes or returns a submitted task; never their own', async () => {
  const nour = (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Nour')).id;
  const t = (await send(dlead, { title: 'Review me', assigned_to: nour })).json.id;
  await dmem.req('POST', `/api/tasks/${t}/submit`, {});
  // a member cannot decide
  assert.deepEqual([(await dmem.req('POST', `/api/tasks/${t}/verify`, {})).status, (await dmem.req('POST', `/api/tasks/${t}/verify`, {})).json.error], [403, 'Only the department lead can complete a task.']);
  // a return needs a note
  assert.deepEqual([(await dlead.req('POST', `/api/tasks/${t}/return`, {})).status, (await dlead.req('POST', `/api/tasks/${t}/return`, {})).json.error], [400, 'Say what needs to change.']);
  const back = await dlead.req('POST', `/api/tasks/${t}/return`, { note: 'The margin is off on the left side.' });
  assert.equal(back.status, 200, back.text);
  const returned = await task(dmem, DESIGN, t);
  assert.equal(returned.status, 'returned');
  assert.equal(returned.review_note, 'The margin is off on the left side.');
  assert.equal(returned.reviewer_name, 'Taher (Design lead)');
  // the same person submits it again, then the lead completes it
  assert.equal((await dmem.req('POST', `/api/tasks/${t}/submit`, {})).status, 200);
  assert.equal((await dlead.req('POST', `/api/tasks/${t}/verify`, {})).status, 200, 'the lead completes it');
  const done = await task(dmem, DESIGN, t);
  assert.equal(done.status, 'done');
  assert.ok(done.completed_at && done.reviewed_at);
  assert.equal(done.reviewer_name, 'Taher (Design lead)');
  assert.equal((await dlead.req('POST', `/api/tasks/${t}/verify`, {})).status, 400, 'a completed task is not verified twice');
  // a lead's own work is for someone else to complete
  const own = (await send(dlead, { title: 'My own task', assigned_to: (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Taher')).id })).json.id;
  assert.equal((await dlead.req('POST', `/api/tasks/${own}/start`, {})).status, 200);
  assert.equal((await dlead.req('POST', `/api/tasks/${own}/submit`, {})).status, 200);
  assert.deepEqual([(await dlead.req('POST', `/api/tasks/${own}/verify`, {})).status, (await dlead.req('POST', `/api/tasks/${own}/verify`, {})).json.error], [403, 'You cannot complete a task you worked on yourself.']);
  assert.equal((await ceo.req('POST', `/api/tasks/${own}/verify`, {})).status, 200, 'the coordinator and CEO may');
});

test('a project task stays on its project’s Tasks tab, and must belong to the department', async () => {
  const p = (await createProject(admin, { name: '1.3 design task project', department_id: DESIGN })).json.id;
  const nour = (await tasks(dlead, DESIGN)).json.members.find((m) => m.name.startsWith('Nour')).id;
  const t = (await send(dlead, { title: 'Layout for the new clinic', assigned_to: nour, project_id: p })).json.id;
  const drawer = await dmem.req('GET', `/api/projects/${p}`);
  assert.equal(drawer.status, 200, drawer.text);
  assert.ok(Array.isArray(drawer.json.tasks), 'the project carries its own tasks');
  assert.deepEqual(drawer.json.tasks.map((x) => x.id), [t]);
  assert.equal(drawer.json.tasks[0].project_name, '1.3 design task project');
  // Site's project is not a place Design can hang a task
  const sp = (await createProject(admin, { name: '1.3 site task project', department_id: SITE })).json.id;
  assert.equal((await slead.req('GET', `/api/projects/${sp}`)).json.tasks.length, 0);
  // moving a task onto another department's project is refused too
  const moved = await dlead.req('PATCH', `/api/tasks/${t}`, { project_id: sp });
  assert.deepEqual([moved.status, moved.json.error], [400, 'That project belongs to another department.']);
});

test('the Marketing lead shares calendar posts; a member sees only the shared ones', async () => {
  const secret = await mktLead.req('POST', '/api/marketing/calendar', { title: 'Secret Q4 offer', scheduled_date: '2026-12-02', status: 'idea', shared: false });
  assert.equal(secret.status, 200, secret.text);
  const open = await mktLead.req('POST', '/api/marketing/calendar', { title: 'Public reel', scheduled_date: '2026-12-03', status: 'scheduled', shared: true });
  assert.equal(open.status, 200, open.text);
  // the lead sees everything, and may edit
  const forLead = (await calendar(mktLead)).json;
  assert.equal(forLead.can_edit, true);
  assert.deepEqual(forLead.items.map((x) => x.id).sort(), [secret.json.id, open.json.id].sort());
  // a Marketing member sees the shared one only, and may not edit
  const forMember = (await calendar(mktMember)).json;
  assert.equal(forMember.can_edit, false);
  assert.deepEqual(forMember.items.map((x) => x.id), [open.json.id]);
  assert.equal(forMember.items[0].created_name, 'Marketing lead (test)');
  // sharing it later brings it in; unsharing takes it away again
  assert.equal((await mktLead.req('PATCH', `/api/marketing/calendar/${secret.json.id}`, { shared: true })).status, 200);
  assert.ok((await calendar(mktMember)).json.items.some((x) => x.id === secret.json.id));
  assert.equal((await mktLead.req('PATCH', `/api/marketing/calendar/${secret.json.id}`, { shared: false })).status, 200);
  assert.ok(!(await calendar(mktMember)).json.items.some((x) => x.id === secret.json.id));
  // a member cannot write, and the member's own edits never reach the server
  assert.deepEqual([(await mktMember.req('POST', '/api/marketing/calendar', { title: 'Mine', scheduled_date: '2026-12-04' })).status, (await mktMember.req('POST', '/api/marketing/calendar', { title: 'Mine', scheduled_date: '2026-12-04' })).json.error], [403, 'Only the Marketing lead can add to the calendar.']);
  assert.deepEqual([(await mktMember.req('PATCH', `/api/marketing/calendar/${open.json.id}`, { title: 'Changed' })).status], [403]);
  assert.deepEqual([(await mktMember.req('DELETE', `/api/marketing/calendar/${open.json.id}`)).status], [403]);
  assert.equal((await calendar(mktLead)).json.items.find((x) => x.id === open.json.id).title, 'Public reel');
  // another department has no content calendar at all, oversight sees every post and may edit
  assert.deepEqual([(await calendar(dmem)).status, (await calendar(dmem)).json.error], [403, 'Only Marketing has a content calendar.']);
  const forCeo = (await calendar(ceo)).json;
  assert.equal(forCeo.can_edit, true);
  assert.ok(forCeo.items.some((x) => x.id === secret.json.id), 'oversight sees the unshared post too');
  // a post needs a title and a date
  assert.equal((await mktLead.req('POST', '/api/marketing/calendar', { scheduled_date: '2026-12-05' })).status, 400);
  assert.equal((await mktLead.req('POST', '/api/marketing/calendar', { title: 'No date' })).status, 400);
  // the lead removes one
  assert.equal((await mktLead.req('DELETE', `/api/marketing/calendar/${open.json.id}`)).status, 200);
  assert.equal((await calendar(mktLead)).json.items.find((x) => x.id === open.json.id), undefined);
});

test('expenses: a member sees only her own rows; the lead sees the department and totals by product', async () => {
  const mine = await dmem.req('POST', '/api/expenses', { product: 'Zirconia blanks', amount: 1200, category: 'Materials' });
  assert.equal(mine.status, 200, mine.text);
  const other = await dmem2.req('POST', '/api/expenses', { product: 'Zirconia blanks', amount: 300, category: 'Materials' });
  assert.equal(other.status, 200, other.text);
  const leadOwn = await dlead.req('POST', '/api/expenses', { department_id: DESIGN, product: 'Printer resin', amount: 500, category: 'Materials' });
  assert.equal(leadOwn.status, 200, leadOwn.text);
  // a member's body cannot move the expense to another department
  const sp = (await createProject(admin, { name: '1.3 site expense project', department_id: SITE })).json.id;
  const sneaky = await dmem.req('POST', '/api/expenses', { department_id: SITE, product: 'Site fuel', amount: 10 });
  assert.equal(sneaky.status, 200);
  const sneakyRow = (await expenses(dmem)).json.rows.find((e) => e.id === sneaky.json.id);
  assert.equal(sneakyRow.department_id, DESIGN, 'it went to her own department');
  assert.equal((await dmem.req('POST', '/api/expenses', { product: 'A project elsewhere', amount: 5, project_id: sp })).status, 400, 'another department’s project is refused');

  // a member: her own rows only, no totals and no product breakdown
  const memberView = (await expenses(dmem)).json;
  assert.equal(memberView.can_manage, false);
  assert.ok(memberView.rows.every((e) => e.created_by === (memberView.rows[0] || {}).created_by));
  assert.deepEqual(memberView.rows.map((e) => e.id).sort(), [mine.json.id, sneaky.json.id].sort());
  assert.deepEqual([memberView.products, memberView.totals], [[], { amount: 0, count: 0 }]);
  assert.equal((await expenses(dmem2)).json.rows[0].id, other.json.id, 'the second member sees hers alone');
  // a member asking for another department still gets her own
  assert.equal((await expenses(dmem, SITE)).json.department_id, DESIGN);

  // the lead: every row of the department and the product totals
  const leadView = (await expenses(dlead)).json;
  assert.equal(leadView.can_manage, true);
  assert.equal(leadView.department_id, DESIGN);
  for (const id of [mine.json.id, other.json.id, leadOwn.json.id]) assert.ok(leadView.rows.some((e) => e.id === id), `row ${id}`);
  const zirconia = leadView.products.find((x) => x.product === 'Zirconia blanks');
  assert.deepEqual([zirconia.amount, zirconia.count], [1500, 2]);
  assert.equal(leadView.totals.count, leadView.rows.length);
  assert.equal(leadView.totals.amount, Math.round(leadView.rows.reduce((a, r) => a + r.amount, 0) * 100) / 100);
  assert.deepEqual(leadView.products.map((x) => x.product), ['Zirconia blanks', 'Printer resin', 'Site fuel'], 'biggest spend first');
  // another department's lead never sees these rows
  const siteView = (await expenses(slead, DESIGN)).json;
  assert.equal(siteView.department_id, SITE, 'a lead gets their own department, whatever was asked');
  assert.ok(!siteView.rows.some((e) => e.id === mine.json.id));
  // oversight picks the department and sees the same board
  const ceoView = (await expenses(ceo, DESIGN)).json;
  assert.equal(ceoView.department_id, DESIGN);
  assert.ok(ceoView.rows.some((e) => e.id === mine.json.id));

  // removing: her own yes, a colleague's no, the lead any
  assert.equal((await dmem.req('DELETE', `/api/expenses/${mine.json.id}`)).status, 200);
  assert.deepEqual([(await dmem.req('DELETE', `/api/expenses/${other.json.id}`)).status, (await dmem.req('DELETE', `/api/expenses/${other.json.id}`)).json.error], [403, 'Only the person who sent it or the lead can remove it.']);
  assert.equal((await dlead.req('DELETE', `/api/expenses/${other.json.id}`)).status, 200);
  // bad amounts are refused
  assert.equal((await dmem.req('POST', '/api/expenses', { product: 'Free sample', amount: 0 })).status, 400);
  assert.equal((await dmem.req('POST', '/api/expenses', { product: 'Free sample', amount: -5 })).status, 400);
});

test('an expense can be booked to a project and a task, and the lead sees each project’s total', async () => {
  const p = (await createProject(admin, { name: '1.3 marketing expense project', department_id: MARKETING })).json.id;
  const board0 = (await tasks(mktLead, MARKETING)).json;
  const leadId = board0.members.find((m) => m.role === 'lead').id;
  const t = await mktLead.req('POST', '/api/tasks', { department_id: MARKETING, title: 'Shoot the launch reel', project_id: p, assigned_to: leadId });
  assert.equal(t.status, 200, t.text);
  const e = await mktLead.req('POST', '/api/expenses', { product: 'Reel props', amount: 250, category: 'Media & ads', task_id: t.json.id });
  assert.equal(e.status, 200, e.text);
  const board = (await expenses(mktLead, MARKETING)).json;
  const row = board.rows.find((x) => x.id === e.json.id);
  assert.equal(row.project_name, '1.3 marketing expense project', 'the task’s project is booked with it');
  assert.equal(row.task_title, 'Shoot the launch reel');
  const proj = board.by_project.find((x) => x.project === '1.3 marketing expense project');
  assert.deepEqual([proj.amount, proj.count, proj.tasks], [250, 1, 1]);
  assert.ok(board.tasks.some((x) => x.id === t.json.id), 'the form is offered the department’s tasks');
  // a task of another department never books an expense here
  const elsewhere = (await tasks(dlead, DESIGN)).json.tasks[0];
  assert.deepEqual([(await mktLead.req('POST', '/api/expenses', { product: 'Wrong task', amount: 5, task_id: elsewhere.id })).status], [400]);
});
