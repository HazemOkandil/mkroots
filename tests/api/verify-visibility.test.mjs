// Acceptance round 1, C2 (Task A7): checking work stays with the lead of the department, the coordinator and the CEO (canVerify), and
// ruling R4: in a department with no lead, the coordinator and the CEO check. Everyone else is refused with 403 and nothing changes:
// a member (on their own submission and on anyone else's), a lead of another department, someone from a department that has no
// part in the project, and a signed-out caller.
// Run: node --test tests/api/verify-visibility.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser, Client } from '../helpers/client.mjs';

const DESIGN = 1, SITE = 2;
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
let d, C = {}, salesId, designP, siteP, salesP;
before(async () => {
  d = await startDemo();
  for (const w of ['admin', 'ceo', 'dlead', 'dmem', 'slead', 'smem', 'ilead', 'sales', 'mkt', 'acc', 'rec']) C[w] = await as(d, w);
  C.dmem2 = (await newUser(d, C.admin, { role: 'member', department_id: DESIGN, name: 'Lina (Designer two)' })).client;
  salesId = (await C.admin.req('GET', '/api/me')).json.all_departments.find((x) => x.key === 'sales').id; // Sales has a member and no lead
  designP = (await createProject(C.admin, { name: 'Verify design project', department_id: DESIGN })).json.id;
  siteP = (await createProject(C.admin, { name: 'Verify site project', department_id: SITE })).json.id;
  salesP = (await createProject(C.admin, { name: 'Verify sales project', department_id: salesId })).json.id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

async function submit(who, pid, name) {
  assert.ok([200, 409].includes((await C[who].req('POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: C[who].name })).status));
  const r = await C[who].req('POST', `/api/projects/${pid}/submissions`, { name, signature: SIG, signature_name: C[who].name });
  assert.equal(r.status, 200, r.text); return r.json.id;
}
const state = async (pid, id) => (await C.admin.req('GET', `/api/projects/${pid}`)).json.submissions.find((s) => s.id === id);
const verify = (who, id) => C[who].req('POST', `/api/submissions/${id}/verify`, {});
const ret = (who, id) => C[who].req('POST', `/api/submissions/${id}/return`, { note: 'please redo' });
async function refused(who, id, pid, why) {
  for (const [name, call] of [['verify', verify], ['return', ret]]) {
    const r = await call(who, id);
    assert.equal(r.status, 403, `${why}: ${name} gives ${r.status} ${r.text}`);
  }
  const s = await state(pid, id);
  assert.equal(s.status, 'submitted', `${why}: the submission is untouched`); assert.ok(!s.verified_by, `${why}: nobody is recorded as having checked it`);
}

test('a member is refused on their own submission and on anyone else\'s', async () => {
  const own = await submit('dmem', designP, 'Member own item');
  const other = await submit('dmem2', designP, 'Another member item');
  await refused('dmem', own, designP, 'member, own item');
  await refused('dmem', other, designP, 'member, someone else\'s item');
  await refused('dmem2', own, designP, 'second member, first one\'s item');
  const lead = await submit('dlead', designP, 'Lead item');
  await refused('dmem', lead, designP, 'member, the lead\'s item');
});

test('a lead of another department and people from departments without a part in the project are refused', async () => {
  const sub = await submit('dmem', designP, 'Design item for outsiders');
  for (const who of ['slead', 'smem', 'ilead', 'mkt', 'acc', 'rec', 'sales']) await refused(who, sub, designP, who);
});

test('a lead is refused on their own submission, and on another department\'s project, but not on their own department\'s', async () => {
  const own = await submit('slead', siteP, 'Site lead own item');
  const r = await verify('slead', own);
  assert.equal(r.status, 403, 'a lead cannot verify their own work'); assert.match(r.json.error, /own submission/);
  assert.equal((await state(siteP, own)).status, 'submitted');
  assert.equal((await ret('slead', own)).status, 200, 'a lead can return their own item, as the drawer offers (Return, but no Verify)');
  assert.equal((await state(siteP, own)).status, 'returned');
  const memberItem = await submit('smem', siteP, 'Site member item');
  assert.equal((await verify('dlead', memberItem)).status, 403, 'the Design lead cannot verify Site work');
  assert.equal((await ret('dlead', memberItem)).status, 403, 'nor return it');
  assert.equal((await state(siteP, memberItem)).status, 'submitted');
  assert.equal((await ret('slead', memberItem)).status, 200, 'the Site lead can return their own department\'s item');
  assert.equal((await state(siteP, memberItem)).status, 'returned');
  const again = await submit('dmem', designP, 'Design item the lead checks');
  assert.equal((await verify('dlead', again)).status, 200, 'the Design lead verifies a member\'s item in their own department');
  assert.equal((await state(designP, again)).status, 'verified');
});

test('R4: in a department with no lead only the coordinator and the CEO check; its own member and other leads are refused', async () => {
  const lead = (await C.admin.req('GET', '/api/users?department=' + salesId)).json.users.filter((u) => u.role === 'lead');
  assert.equal(lead.length, 0, 'Sales has no lead in the demo');
  const a = await submit('sales', salesP, 'Sales item one');
  await refused('sales', a, salesP, 'the lead-less department\'s own member');
  await refused('dlead', a, salesP, 'another department\'s lead');
  assert.equal((await verify('admin', a)).status, 200, 'the coordinator checks it');
  assert.equal((await state(salesP, a)).status, 'verified');
  const b = await submit('sales', salesP, 'Sales item two');
  assert.equal((await ret('ceo', b)).status, 200, 'the CEO returns it');
  assert.equal((await state(salesP, b)).status, 'returned');
  const c = await submit('sales', salesP, 'Sales item three');
  assert.equal((await verify('ceo', c)).status, 200, 'and the CEO verifies');
});

test('a signed-out caller gets 401, not a different answer', async () => {
  const sub = await submit('dmem', designP, 'Item for the signed-out');
  const nobody = new Client(d.base);
  assert.equal((await nobody.req('POST', `/api/submissions/${sub}/verify`, {})).status, 401);
  assert.equal((await nobody.req('POST', `/api/submissions/${sub}/return`, { note: 'x' })).status, 401);
  assert.equal((await state(designP, sub)).status, 'submitted');
});
