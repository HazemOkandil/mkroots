// Task 7: async password hashing, an exact sign-in lockout, constant-time unknown email, the My-account attempt limit (A23).
// Run: node --test tests/api/passwords.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as, newUser, Client, DEMO, DEMO_PW, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

let d, anon, admin, designId;
const USER_PW = 'TestUser!2026b'; // the password newUser() gives everybody it creates

// Fastest of n wrong sign-ins for each of two emails, taken alternately so both see the same machine load. The fastest sample is the least
// disturbed by other work on the laptop, and a skipped hash (about 50 ms) shows up as a ratio far below 0.5 however busy it is.
async function fastest(emailA, emailB, n, pwA = 'x', pwB = 'x') {
  const a = [], b = [];
  for (let i = 0; i < n; i++) {
    let t0 = performance.now(); await anon.req('POST', '/api/login', { email: emailA, password: pwA }); a.push(performance.now() - t0);
    t0 = performance.now(); await anon.req('POST', '/api/login', { email: emailB, password: pwB }); b.push(performance.now() - t0);
  }
  return [Math.min(...a), Math.min(...b)];
}
const count = (sql, ...p) => withDb(d.dataDir, (db) => db.prepare(sql).get(...p).n);

before(async () => {
  d = await startDemo();
  anon = new Client(d.base);
  admin = await as(d, 'admin');
  designId = (await (await as(d, 'dlead')).req('GET', '/api/me')).json.user.department_id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('20 parallel wrong logins: exactly 8 failed rows, the rest 429, exactly one lock alert', async () => {
  const victim = await newUser(d, admin, { role: 'member', department_id: designId });
  const rs = await Promise.all(Array.from({ length: 20 }, () => anon.req('POST', '/api/login', { email: victim.email, password: 'wrong' })));
  assert.ok(rs.every((r) => r.status === 401 || r.status === 429), rs.map((r) => r.status).join());
  assert.equal(rs.filter((r) => r.status === 401).length, 8, 'only 8 guesses are ever checked');
  assert.equal(rs.filter((r) => r.status === 429).length, 12);
  assert.equal(rs.find((r) => r.status === 429).json.error, 'Too many failed attempts. Wait 15 minutes, or ask the coordinator to reset your password.');
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='failed'", victim.email), 8);
  const alerts = (await admin.req('GET', '/api/notifications')).json.notifications.filter((n) => n.title.includes('Account locked') && n.title.includes(victim.email));
  assert.equal(alerts.length, 1);
  // locked means locked: even the right password is refused, and nothing more is recorded
  assert.equal((await anon.login(victim.email, USER_PW)).status, 429);
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='failed'", victim.email), 8);
});

test('sequential lockout: the 9th attempt is refused even with the right password', async () => {
  const v = await newUser(d, admin, { role: 'member', department_id: designId });
  for (let i = 0; i < 8; i++) assert.equal((await anon.login(v.email, 'wrong-' + i)).status, 401);
  const r = await anon.login(v.email, USER_PW);
  assert.equal(r.status, 429);
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='failed'", v.email), 8);
});

test('7 wrong guesses then the right password still signs in (the limit is 8, not 7)', async () => {
  const v = await newUser(d, admin, { role: 'member', department_id: designId });
  for (let i = 0; i < 7; i++) assert.equal((await anon.login(v.email, 'wrong-' + i)).status, 401);
  assert.equal((await new Client(d.base).login(v.email, USER_PW)).status, 200);
});

test('parallel guesses for an email that does not exist are limited the same way', async () => {
  const email = `ghost-${Date.now()}@dentflow.local`;
  const rs = await Promise.all(Array.from({ length: 15 }, () => anon.req('POST', '/api/login', { email, password: 'wrong' })));
  assert.equal(rs.filter((r) => r.status === 401).length, 8);
  assert.equal(rs.filter((r) => r.status === 429).length, 7);
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='failed'", email), 8);
});

test('the event loop stays free during 10 concurrent logins', async () => {
  // Ready-made keep-alive connections, so the 10 sign-ins and the plain request reach the server in the same moment.
  const agent = new http.Agent({ keepAlive: true, maxSockets: 32 });
  const call = (method, path, body) => new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: d.port, method, path, agent, headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {} }, (m) => { m.resume(); m.on('end', () => resolve(m.statusCode)); });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
  try {
    await Promise.all(Array.from({ length: 12 }, () => call('GET', '/api/branding')));
    const t = performance.now(); await call('GET', '/api/branding'); const idle = performance.now() - t;
    const logins = Object.values(DEMO).map((email) => call('POST', '/api/login', { email, password: DEMO_PW })); // 10 different people, so the per-email lockout is not involved
    const t0 = performance.now();
    const waited = call('GET', '/api/branding').then(() => performance.now() - t0);
    const [ms, ...codes] = await Promise.all([waited, ...logins]);
    assert.ok(codes.every((c) => c === 200), codes.join());
    // 10 hashes on the main thread hold a plain request for 10 x ~50 ms or more (about 490 ms here); a free event loop answers in a few ms
    assert.ok(ms < 250, `a plain request waited ${Math.round(ms)} ms (idle ${idle.toFixed(1)} ms) while 10 people signed in`);
  } finally { agent.destroy(); }
});

test('unknown and known-but-wrong emails take similar time', async () => {
  const known = await newUser(d, admin, { role: 'member', department_id: designId });
  const [a, b] = await fastest('nobody-' + Date.now() + '@x.test', known.email, 7); // 7 tries each: under the 8-failure lock
  assert.ok(a / b > 0.5 && a / b < 2, `unknown ${a.toFixed(1)} ms vs known ${b.toFixed(1)} ms`);
});

test('an inactive account answers like an unknown one (same message, similar time)', async () => {
  const gone = await newUser(d, admin, { role: 'member', department_id: designId });
  assert.equal((await admin.req('PATCH', '/api/users/' + gone.id, { active: 0 })).status, 200);
  const r = await anon.login(gone.email, USER_PW);
  assert.equal(r.status, 401); assert.equal(r.json.error, 'Email or password is incorrect.');
  const known = await newUser(d, admin, { role: 'member', department_id: designId });
  const [a, b] = await fastest(gone.email, known.email, 6, USER_PW + 'x', USER_PW + 'x');
  assert.ok(a / b > 0.5 && a / b < 2, `inactive ${a.toFixed(1)} ms vs known ${b.toFixed(1)} ms`);
});

test('My account: wrong current -> 400 and a pw_change_failed row; the 6th in 15 min -> 429', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: designId });
  for (let i = 0; i < 5; i++) assert.deepEqual(await u.client.req('POST', '/api/me/password', { current: 'bad', next: 'NewPass!2026' }).then((r) => [r.status, r.json.error]), [400, 'Current password is incorrect.']);
  assert.deepEqual(await u.client.req('POST', '/api/me/password', { current: USER_PW, next: 'NewPass!2026' }).then((r) => [r.status, r.json.error]), [429, 'Too many wrong passwords. Wait 15 minutes.']);
  assert.ok((await admin.req('GET', '/api/logins')).json.logins.some((l) => l.event === 'pw_change_failed' && l.email === u.email));
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='pw_change_failed'", u.email), 5);
  // the password did not change, and the sign-in lock (which counts only 'failed') is not touched
  assert.equal((await new Client(d.base).login(u.email, USER_PW)).status, 200);
});

test('My account: 12 parallel wrong passwords record at most 5 rows', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: designId });
  const rs = await Promise.all(Array.from({ length: 12 }, () => u.client.req('POST', '/api/me/password', { current: 'bad', next: 'NewPass!2026' })));
  assert.equal(rs.filter((r) => r.status === 400).length, 5);
  assert.equal(rs.filter((r) => r.status === 429).length, 7);
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='pw_change_failed'", u.email), 5);
});

test('My account: a right current password still changes it; a too-short new one is refused', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: designId });
  assert.equal((await u.client.req('POST', '/api/me/password', { current: USER_PW, next: 'short' })).status, 400);
  assert.equal((await u.client.req('POST', '/api/me/password', { current: USER_PW, next: 'Changed!2026q' })).status, 200);
  assert.equal((await new Client(d.base).login(u.email, USER_PW)).status, 401);
  assert.equal((await new Client(d.base).login(u.email, 'Changed!2026q')).status, 200);
  assert.equal(count("SELECT COUNT(*) n FROM logins WHERE email=? AND event='pw_change_failed'", u.email), 0);
});

test('first-time password change marks earlier notifications read', async () => {
  const email = `fresh.${Date.now().toString(36)}@dentflow.local`;
  const made = await admin.req('POST', '/api/users', { name: 'Fresh Person', email, role: 'member', department_id: designId, password: 'TempUser!2026a' });
  assert.equal(made.status, 200, made.text);
  assert.equal((await createProject(admin, { name: 'Fresh notice project', doctor: 'Dr Test', department_id: designId })).status, 200);
  const freshId = made.json.id;
  assert.ok(count('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0', freshId) > 0, 'the new project notified the department');
  const fresh = new Client(d.base);
  assert.equal((await fresh.login(email, 'TempUser!2026a')).status, 200);
  assert.equal((await fresh.req('POST', '/api/me/password', { next: 'Fresh!2026xx' })).status, 200);
  assert.equal(count('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0', freshId), 0);
  assert.equal((await fresh.req('GET', '/api/notifications')).json.unread, 0);
  // only this person's notifications were marked read
  assert.ok(count('SELECT COUNT(*) n FROM notifications WHERE user_id<>? AND read=0', freshId) > 0);
});

test('hash format compatible both ways with 1.1 and reset-password.js', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: designId });
  const stored = withDb(d.dataDir, (db) => db.prepare('SELECT password FROM users WHERE email=?').get(u.email).password);
  const [salt, hex] = stored.split(':'); assert.equal(scryptSync(USER_PW, salt, 64).toString('hex'), hex); // 1.1 verifyPassword algorithm
  assert.match(salt, /^[0-9a-f]{32}$/); assert.match(hex, /^[0-9a-f]{128}$/);
  execFileSync(process.execPath, ['reset-password.js', u.email, 'Reset!2026ab'], { cwd: REPO_ROOT, env: { ...process.env, DATA_DIR: d.dataDir }, stdio: 'pipe' });
  assert.equal((await new Client(d.base).login(u.email, 'Reset!2026ab')).status, 200);
  // and a hash written the 1.1 way (what the demo seed and reset-password.js produce) verifies in the async path
  assert.equal((await new Client(d.base).login(DEMO.sales, DEMO_PW)).status, 200);
});

test('coordinator-set passwords (create, send-login, edit) are hashed and work', async () => {
  const email = `made.${Date.now().toString(36)}@dentflow.local`;
  const made = await admin.req('POST', '/api/users', { name: 'Made Person', email, role: 'member', department_id: designId, password: 'First!2026aa' });
  assert.equal(made.status, 200, made.text);
  assert.equal((await new Client(d.base).login(email, 'First!2026aa')).status, 200);
  assert.equal((await admin.req('POST', `/api/users/${made.json.id}/send-login`, { password: 'Second!2026b' })).status, 200);
  assert.equal((await new Client(d.base).login(email, 'First!2026aa')).status, 401);
  assert.equal((await new Client(d.base).login(email, 'Second!2026b')).status, 200);
  assert.equal((await admin.req('PATCH', `/api/users/${made.json.id}`, { password: 'Third!2026cc' })).status, 200);
  assert.equal((await new Client(d.base).login(email, 'Third!2026cc')).status, 200);
  assert.equal((await admin.req('PATCH', `/api/users/${made.json.id}`, { password: 'short' })).status, 400);
  // the same address cannot be created twice, even when both requests are in flight together
  const e2 = `twin.${Date.now().toString(36)}@dentflow.local`;
  const rs = await Promise.all([1, 2, 3].map(() => admin.req('POST', '/api/users', { name: 'Twin', email: e2, role: 'member', department_id: designId, password: 'Twin!2026abc' })));
  assert.equal(rs.filter((r) => r.status === 200).length, 1, rs.map((r) => r.status).join());
  assert.equal(count('SELECT COUNT(*) n FROM users WHERE lower(email)=?', e2), 1);
});

