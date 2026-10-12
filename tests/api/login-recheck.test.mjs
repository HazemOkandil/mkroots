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

// ---- My account password change (fix round 1): the change is written only if the account still has the hash that was checked, so a
// coordinator's reset made during the check is never silently replaced. Same set-up: 4 wrong current passwords already, so while the
// real change is being checked one more wrong guess gets 429 at once (4 stored + 1 in flight = 5).
const resetHash = () => { const salt = randomBytes(16).toString('hex'); return salt + ':' + scryptSync('Reset!2026xyz', salt, 64).toString('hex'); };
async function changeMidHash(queue = 30) {
  const v = await newUser(d, admin, { role: 'member', department_id: designId });
  for (let i = 0; i < 4; i++) assert.equal((await v.client.req('POST', '/api/me/password', { current: 'wrong-' + i, next: 'Whatever!2026a' })).status, 400);
  const n = ++seq;
  const clog = Array.from({ length: queue }, (_, i) => new Client(d.base).login(`queue-${n}-${i}@nowhere.local`, 'x'));
  await sleep(150);
  const pending = v.client.req('POST', '/api/me/password', { current: USER_PW, next: 'Mine!2026new' });
  await sleep(100);
  const probe = await v.client.req('POST', '/api/me/password', { current: 'probe', next: 'Whatever!2026a' });
  assert.equal(probe.status, 429, 'the right-password change is in flight (4 failures + 1 running): ' + probe.text);
  return { v, pending, clog };
}
const pwOf = (id) => withDb(d.dataDir, (db) => ({ ...db.prepare('SELECT password, must_change_password m FROM users WHERE id=?').get(id) }));

test('My account control: a change with nothing happening meanwhile is saved', async () => {
  const { v, pending, clog } = await changeMidHash();
  const r = await pending; await Promise.all(clog);
  assert.equal(r.status, 200, r.text);
  assert.equal((await new Client(d.base).login(v.email, 'Mine!2026new')).status, 200);
});

// A10 (A3 watch: this got 200 once in a full run): the outcome no longer depends on how fast the machine is. The reset's hash is made before
// the race (it used to be made inside it, which costs a hash in the middle of the window), the queue in front of the check is twice as long,
// and after the reset is written a second wrong guess must still get 429 (4 stored + 1 in flight = 5): proof that the check was STILL running
// when the reset landed, so its write must find the reset and refuse. The "choose a new one" flag and the session clean-up of a real reset
// follow that proof (with the flag set first, the second guess would be a first-sign-in change). Should a very slow moment let the check
// finish first, that round proves nothing; it is set aside and tried again with a new account (at most 3 rounds).
test('My account: a coordinator reset made while the current password is checked is kept; the change gets 409', async () => {
  const rounds = [];
  for (let round = 1; round <= 3; round++) {
    const reset = resetHash();
    const { v, pending, clog } = await changeMidHash(60);
    withDb(d.dataDir, (db) => db.prepare('UPDATE users SET password=? WHERE id=?').run(reset, v.id));
    const still = await v.client.req('POST', '/api/me/password', { current: 'probe-2', next: 'Whatever!2026a' });
    withDb(d.dataDir, (db) => { db.prepare('UPDATE users SET must_change_password=1 WHERE id=?').run(v.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(v.id); });
    const r = await pending; await Promise.all(clog);
    rounds.push(`round ${round}: second guess ${still.status}, change ${r.status}`);
    if (still.status !== 429) continue; // the check had already finished: no proof either way
    assert.equal(r.status, 409, r.text);
    assert.equal(r.json.error, 'Your password was changed by someone else just now. Sign in again.');
    assert.deepEqual(pwOf(v.id), { password: reset, m: 1 }, 'the reset password and its "choose a new one" flag stay');
    assert.equal((await new Client(d.base).login(v.email, 'Mine!2026new')).status, 401, 'the requested password was not saved');
    return;
  }
  assert.fail('the reset never landed while the check was running: ' + rounds.join('; '));
});

test('My account: deactivated while the change is checked: nothing is written', async () => {
  const { v, pending, clog } = await changeMidHash();
  const before = pwOf(v.id);
  assert.equal((await admin.req('PATCH', `/api/users/${v.id}`, { active: 0 })).status, 200);
  const r = await pending; await Promise.all(clog);
  assert.equal(r.status, 409, r.text);
  assert.equal(r.json.error, 'This account has been switched off. Ask the coordinator.', 'a deactivation is named as such (fix round 2)');
  assert.deepEqual(pwOf(v.id), before);
});
