// Task 12 (U5, decision 13, spec 17.12): only the department lead, the coordinator or the CEO can move a project
// INTO or OUT OF Delivered; choosing the phase a project is already in changes nothing.
// Run: node --test tests/api/phase-delivered.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const MSG = 'Only the lead, coordinator or CEO can change a Delivered project.';
const WALKTHROUGH = 'Handover walkthrough video';
let d, dmem, dlead, sales, ceo, admin, mkt, P, P2, S, SD;

// One phase change, as [status] or [status, error message].
const phase = async (c, id, ph) => {
  const r = await c.req('PATCH', `/api/projects/${id}`, { phase: ph });
  return r.status === 200 ? [200] : [r.status, r.json && r.json.error];
};
// Everything a real phase change touches, so a no-op can be proven to touch none of it.
const counts = async () => {
  const notif = async (c) => (await c.req('GET', '/api/notifications')).json.notifications.length;
  const shots = (await mkt.req('GET', `/api/mkt/projects/${P}`)).json.shots.length;
  const activity = withDb(d.dataDir, (db) => db.prepare("SELECT COUNT(*) AS n FROM activity WHERE action='phase_changed'").get().n);
  return { dmem: await notif(dmem), mkt: await notif(mkt), ceo: await notif(ceo), shots, activity };
};

before(async () => {
  d = await startDemo();
  [dmem, dlead, sales, ceo, mkt] = await Promise.all(['dmem', 'dlead', 'sales', 'ceo', 'mkt'].map((n) => as(d, n)));
  admin = await as(d, 'admin');
  SD = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE key='sales'").get().id);
  // the Sales department really has no lead (the rule for such a department is tested below)
  assert.equal(withDb(d.dataDir, (db) => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='lead' AND department_id=?").get(SD).n), 0);
  P = (await admin.req('POST', '/api/projects', { name: 'Task12 delivered project', department_id: 1 })).json.id;
  P2 = (await admin.req('POST', '/api/projects', { name: 'Task12 member project', department_id: 1 })).json.id;
  S = (await admin.req('POST', '/api/projects', { name: 'Task12 sales project', department_id: SD })).json.id;
  assert.ok(P && P2 && S);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('member -> Delivered refused; lead -> Delivered creates exactly one walkthrough shot', async () => {
  assert.deepEqual(await phase(dmem, P, 'delivered'), [403, MSG]);
  assert.equal((await ceo.req('GET', `/api/projects/${P}`)).json.project.phase, 'brief', 'a refused change changes nothing');
  assert.deepEqual(await phase(dlead, P, 'delivered'), [200]);
  assert.equal((await mkt.req('GET', `/api/mkt/projects/${P}`)).json.shots.filter((s) => s.title.includes(WALKTHROUGH)).length, 1);
});

test('choosing the current phase is a no-op: no shot, no notification, no activity', async () => {
  const n0 = await counts();
  assert.deepEqual(await phase(dlead, P, 'delivered'), [200]);
  assert.deepEqual(await counts(), n0);
  // the same for a phase that is not Delivered
  assert.deepEqual(await phase(dlead, P2, 'review'), [200]);
  const n1 = await counts();
  assert.deepEqual(await phase(dlead, P2, 'review'), [200]);
  assert.deepEqual(await counts(), n1);
});

test('moving out of Delivered: member refused, lead allowed', async () => {
  assert.deepEqual(await phase(dmem, P, 'review'), [403, MSG]);
  assert.equal((await ceo.req('GET', `/api/projects/${P}`)).json.project.phase, 'delivered');
  assert.deepEqual(await phase(dlead, P, 'review'), [200]);
});

test('leaving and re-entering Delivered does not add a second walkthrough shot', async () => {
  assert.deepEqual(await phase(dlead, P, 'delivered'), [200]);
  assert.equal((await mkt.req('GET', `/api/mkt/projects/${P}`)).json.shots.filter((s) => s.title.includes(WALKTHROUGH)).length, 1);
});

test('department without a lead (Sales): only coordinator and CEO', async () => {
  assert.deepEqual(await phase(sales, S, 'delivered'), [403, MSG]);
  assert.deepEqual(await phase(ceo, S, 'delivered'), [200]);
  assert.deepEqual(await phase(sales, S, 'review'), [403, MSG]);
  assert.deepEqual(await phase(admin, S, 'review'), [200]);
});

test('a lead of another department cannot change a Delivered project', async () => {
  const slead = await as(d, 'slead');
  // Site's lead is refused by the department check already (not their department); the message is not asserted here.
  assert.equal((await slead.req('PATCH', `/api/projects/${P}`, { phase: 'review' })).status, 403);
  assert.equal((await ceo.req('GET', `/api/projects/${P}`)).json.project.phase, 'delivered');
});

test('members keep Brief / In progress / Review', async () => {
  assert.deepEqual(await phase(dmem, P2, 'in_progress'), [200]);
  assert.deepEqual(await phase(dmem, P2, 'review'), [200]);
  assert.deepEqual(await phase(dmem, P2, 'brief'), [200]);
});

test('an unknown phase is still refused, and the Delivered rule comes before the archived check', async () => {
  assert.equal((await dmem.req('PATCH', `/api/projects/${P2}`, { phase: 'done' })).status, 400);
  assert.equal((await ceo.req('PATCH', `/api/projects/${P}`, { archived: 1 })).status, 200);
  assert.deepEqual(await phase(dmem, P, 'review'), [403, MSG]); // a member gets the 403, not a 409
  assert.equal((await dlead.req('PATCH', `/api/projects/${P}`, { phase: 'review' })).status, 409); // the lead is allowed, then the project is archived
  assert.equal((await ceo.req('PATCH', `/api/projects/${P}`, { archived: 0 })).status, 200);
});
