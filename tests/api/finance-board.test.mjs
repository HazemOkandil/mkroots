// Task 28: the Finance project board is sorted by most recent activity (spec §7.5), and the overview no longer computes the heatmap.
// last_activity is the latest of the project's activity rows and its accounting entry lines; the list is ordered by it, newest first.
// Run: node --test tests/api/finance-board.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

let d, admin, ceo, acc, accounts;
const today = new Date().toISOString().slice(0, 10);
const board = async () => { const r = await ceo.req('GET', '/api/fin/projects'); assert.equal(r.status, 200, r.text); return r.json; };
const id = (n) => accounts.accounts.find((a) => a.number === n).id;
const ccOf = (pid) => accounts.cost_centers.find((c) => c.project_id === pid).id;

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); acc = await as(d, 'acc');
  accounts = (await acc.req('GET', '/api/acc/accounts')).json;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

function assertSorted(projects) {
  for (const p of projects) assert.ok('last_activity' in p, `every row carries last_activity: ${JSON.stringify(p)}`);
  for (let i = 1; i < projects.length; i++) {
    const a = projects[i - 1].last_activity, b = projects[i].last_activity;
    if (a === null) assert.equal(b, null, 'rows without any activity come last');
    else if (b !== null) assert.ok(a >= b, `newest first: ${a} before ${b}`);
  }
}

test('after an entry on the oldest project, the board lists that project first (draft, then posted)', async () => {
  const before = await board();
  assert.ok(before.projects.length >= 3, 'the demo has several projects');
  assertSorted(before.projects);
  // the oldest project on the board: the one whose latest activity is the oldest (the demo seeds every project within one second,
  // so creation order says nothing here)
  const oldest = before.projects[before.projects.length - 1];
  assert.notEqual(before.projects[0].id, oldest.id, 'the oldest project does not start at the top');
  assert.ok(before.projects.every((p) => p.last_activity >= oldest.last_activity), 'it has the oldest activity');
  const money = Object.fromEntries(before.projects.map((p) => [p.id, [p.revenue, p.costs, p.deposits, p.receivable, p.budget]]));

  await new Promise((r) => setTimeout(r, 15)); // a later timestamp than any seed row
  const made = await acc.req('POST', '/api/acc/entries', { date: today, memo: 'Task 28 board order', lines: [{ account_id: id('5112'), debit: 10, cost_center_id: ccOf(oldest.id) }, { account_id: id('2111'), credit: 10 }] });
  assert.equal(made.status, 200, made.text);
  let now = await board();
  assert.equal(now.projects[0].id, oldest.id, 'a new draft line on the project counts as activity');
  assertSorted(now.projects);
  assert.ok(now.projects[0].last_activity > before.projects[0].last_activity, 'its last_activity is the newest');
  // a draft moves no money: every figure on the board is unchanged
  for (const p of now.projects) assert.deepEqual([p.revenue, p.costs, p.deposits, p.receivable, p.budget], money[p.id], `money unchanged for ${p.name}`);

  await new Promise((r) => setTimeout(r, 15));
  assert.equal((await ceo.req('POST', `/api/acc/entries/${made.json.id}/post`, {})).status, 200);
  now = await board();
  assert.equal(now.projects[0].id, oldest.id, 'still first once posted');
  assert.equal(now.projects[0].costs, money[oldest.id][1] + 10, 'the posted cost shows on the project');

  // an activity row (an edit of another project's details) moves that project to the top
  const other = now.projects[now.projects.length - 1];
  await new Promise((r) => setTimeout(r, 15));
  assert.equal((await admin.req('PATCH', `/api/projects/${other.id}`, { details: 'Task 28: edited to test the board order' })).status, 200);
  now = await board();
  assert.equal(now.projects[0].id, other.id, 'the project edited last is first');
  assert.equal(now.projects[1].id, oldest.id);
  assertSorted(now.projects);
});

test('the latest activity per project is read through an index on activity(project_id, created_at)', () => {
  const r = withDb(d.dataDir, (db) => ({
    index: db.prepare(`SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_activity_project'`).get(),
    plan: db.prepare(`EXPLAIN QUERY PLAN SELECT project_id, MAX(created_at) AS t FROM activity WHERE project_id IS NOT NULL GROUP BY project_id`).all().map((x) => x.detail).join(' | '),
  }));
  assert.ok(r.index, 'the index exists');
  assert.match(r.index.sql, /ON activity\s*\(\s*project_id\s*,\s*created_at\s*\)/i);
  assert.match(r.plan, /idx_activity_project/, `the board's sub-query uses it: ${r.plan}`);
  assert.doesNotMatch(r.plan, /TEMP B-TREE/, `no temporary sort: ${r.plan}`);
});

test('the overview no longer returns the 84-day heatmap', async () => {
  const r = await ceo.req('GET', '/api/fin/overview?range=12w');
  assert.equal(r.status, 200, r.text);
  assert.equal('heat' in r.json, false, 'no heat field');
  assert.ok(Array.isArray(r.json.series) && r.json.series.length === 12, 'the chart series is still there');
  assert.ok(Array.isArray(r.json.projects) && r.json.projects.length > 0, 'the jump-to-project list is still there');
  const board = (await ceo.req('GET', '/api/fin/projects')).json.projects.slice(0, 8).map((p) => p.id);
  assert.deepEqual(r.json.projects.map((p) => p.id), board, 'the jump list follows the board order (most recent activity first)');
});
