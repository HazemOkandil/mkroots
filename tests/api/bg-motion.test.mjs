// Acceptance round 1, C6 (Task A9): the personal "Background animation" switch in My account. users.bg_motion is NULL (on, the default)
// or 0/1, stored on the account like "Sound for urgent alerts" (users.sound_alerts). With it off the background stays as a still picture.
// Run: node --test tests/api/bg-motion.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

let demo, dmem, dlead, ids = {};
const column = (uid) => withDb(demo.dataDir, (db) => db.prepare('SELECT bg_motion FROM users WHERE id=?').get(uid).bg_motion);
const mine = async (c) => (await c.req('GET', '/api/me')).json.user.bg_motion;

before(async () => {
  demo = await startDemo();
  [dmem, dlead] = [await as(demo, 'dmem'), await as(demo, 'dlead')];
  for (const [k, c] of Object.entries({ dmem, dlead })) ids[k] = (await c.req('GET', '/api/me')).json.user.id;
});
after(async () => { await demo.stop(); });

test('users.bg_motion is a nullable column; NULL means on', async () => {
  const col = withDb(demo.dataDir, (db) => db.prepare('PRAGMA table_info(users)').all().find((c) => c.name === 'bg_motion'));
  assert.ok(col, 'the column exists');
  assert.equal(col.type, 'INTEGER'); assert.equal(col.notnull, 0, 'nullable'); assert.equal(col.dflt_value, null, 'no default: NULL is "on"');
  assert.equal(column(ids.dmem), null);
  assert.equal(await mine(dmem), 1, 'reported as on');
});

test('PATCH /api/me { bg_motion } switches it off and on, for the caller only', async () => {
  assert.equal((await dmem.req('PATCH', '/api/me', { bg_motion: 0 })).status, 200);
  assert.equal(column(ids.dmem), 0); assert.equal(await mine(dmem), 0);
  assert.equal(column(ids.dlead), null, 'nobody else changes'); assert.equal(await mine(dlead), 1);
  assert.equal((await dmem.req('PATCH', '/api/me', { bg_motion: 1 })).status, 200);
  assert.equal(column(ids.dmem), 1); assert.equal(await mine(dmem), 1);
  // any falsy value is off, anything else on (the sound_alerts pattern)
  assert.equal((await dmem.req('PATCH', '/api/me', { bg_motion: false })).status, 200); assert.equal(await mine(dmem), 0);
  assert.equal((await dmem.req('PATCH', '/api/me', { bg_motion: true })).status, 200); assert.equal(await mine(dmem), 1);
});

test('the other My account switches are left alone', async () => {
  const before = (await dmem.req('GET', '/api/me')).json.user;
  assert.equal((await dmem.req('PATCH', '/api/me', { bg_motion: 0 })).status, 200);
  const after = (await dmem.req('GET', '/api/me')).json.user;
  assert.deepEqual([after.sound_alerts, after.email_notify, after.phone], [before.sound_alerts, before.email_notify, before.phone]);
  assert.equal((await dmem.req('PATCH', '/api/me', { sound_alerts: 0 })).status, 200);
  assert.equal(await mine(dmem), 0, 'switching the sound leaves the background setting as it was');
  assert.equal((await dmem.req('PATCH', '/api/me', { sound_alerts: 1, bg_motion: 1 })).status, 200);
});

test('signed out: PATCH /api/me is refused', async () => {
  const r = await fetch(demo.base + '/api/me', { method: 'PATCH', headers: { 'content-type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: JSON.stringify({ bg_motion: 0 }) });
  assert.equal(r.status, 401);
});
