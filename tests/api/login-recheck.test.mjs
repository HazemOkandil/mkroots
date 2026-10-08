// Task 29 (carried from Task 7, spec 17.6): sign-in hashes on the thread pool, so the account can change while a sign-in waits for its hash.
// After the hash the account is read again: the sign-in fails unless it is still active and its password hash is the one that was checked.
//
// No test hook in server.js. The race is made observable from outside instead:
//  - the server runs with one thread-pool thread, and 30 sign-ins for unknown emails are queued first, so the real sign-in waits about a second;
//  - the account already has 7 failed sign-ins, so while the real sign-in is being checked one more guess gets 429 at once
//    (7 stored + 1 in flight = 8). That 429 proves the sign-in is mid-hash before the account is changed.
// Run: node --test tests/api/login-recheck.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { scryptSync, randomBytes } from 'node:crypto';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const USER_PW = 'TestUser!2026b'; // the password newUser() gives everybody it creates
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let d, admin, designId, seq = 0;

before(async () => {
  d = await startDemo({ env: { UV_THREADPOOL_SIZE: '1' } });
  admin = await as(d, 'admin');
  designId = (await (await as(d, 'dlead')).req('GET', '/api/me')).json.user.department_id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

// Starts a correct sign-in for a fresh account and returns once that sign-in is known to be waiting for its hash.
async function signInMidHash() {
  const v = await newUser(d, admin, { role: 'member', department_id: designId });
  const anon = new Client(d.base);
  for (let i = 0; i < 7; i++) assert.equal((await anon.login(v.email, 'wrong-' + i)).status, 401);
  const n = ++seq;
  const clog = Array.from({ length: 30 }, (_, i) => new Client(d.base).login(`queue-${n}-${i}@nowhere.local`, 'x'));
  await sleep(150); // the queue is in place
  const signer = new Client(d.base);
  const pending = signer.login(v.email, USER_PW);
  await sleep(100); // the sign-in has arrived and is waiting behind the queue
  const probe = await anon.login(v.email, 'probe');
  assert.equal(probe.status, 429, 'the right-password sign-in is in flight (7 failures + 1 running): ' + probe.text);
  return { v, signer, pending, clog };
}

test('control: an account that does not change while the hash runs still signs in', async () => {
  const { signer, pending, clog } = await signInMidHash();
  const r = await pending; await Promise.all(clog);
  assert.equal(r.status, 200, r.text);
  assert.equal((await signer.req('GET', '/api/me')).status, 200);
});

test('deactivated while the sign-in waits for its hash: refused, no session', async () => {
  const { v, signer, pending, clog } = await signInMidHash();
  const off = await admin.req('PATCH', `/api/users/${v.id}`, { active: 0 });
  assert.equal(off.status, 200, off.text);
  const r = await pending; await Promise.all(clog);
  assert.equal(r.status, 401, 'the sign-in is refused: ' + r.text);
  assert.equal(r.json.error, 'Email or password is incorrect.');
  assert.equal(signer.cookie, '', 'no session cookie');
  assert.equal(withDb(d.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(v.id).n), 0, 'no session row');
  assert.equal(withDb(d.dataDir, (db) => db.prepare("SELECT COUNT(*) n FROM logins WHERE user_id=? AND event='login'").get(v.id).n), 2, 'only the two sign-ins newUser() made are recorded');
});

test('password changed while the sign-in waits for its hash: refused, no session', async () => {
  const { v, signer, pending, clog } = await signInMidHash();
  // a reset by the coordinator lands between the check and the session (written straight to the database, so it is not queued behind the hashes)
  const salt = randomBytes(16).toString('hex');
  withDb(d.dataDir, (db) => { db.prepare('UPDATE users SET password=?, must_change_password=1 WHERE id=?').run(salt + ':' + scryptSync('Reset!2026xyz', salt, 64).toString('hex'), v.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(v.id); });
  const r = await pending; await Promise.all(clog);
  assert.equal(r.status, 401, 'the old password no longer signs in: ' + r.text);
  assert.equal(signer.cookie, '');
  assert.equal(withDb(d.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(v.id).n), 0);
});
