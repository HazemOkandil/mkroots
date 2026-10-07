import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, runServer, freePort, buildEnv, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as, newUser, Client, DEMO, ADMIN } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const occupy = (port) => new Promise((resolve, reject) => {
  const s = net.createServer(); s.once('error', reject); s.listen(port, '127.0.0.1', () => resolve(s));
});
const closeServer = (s) => new Promise((r) => s.close(r));
const canConnect = (port) => new Promise((resolve) => {
  const c = net.connect(port, '127.0.0.1'); c.once('connect', () => { c.destroy(); resolve(true); }); c.once('error', () => resolve(false));
});

test('startDemo serves demo data on 127.0.0.1 and stops cleanly', async () => {
  const d = await startDemo();
  assert.match(d.base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const c = await as(d, 'dlead'); const me = await c.req('GET', '/api/me');
  assert.equal(me.status, 200); assert.equal(me.json.user.email, 'design.lead@dentflow.local');
  const admin = await as(d, 'admin'); assert.equal((await admin.req('GET', '/api/users')).status, 200);
  await d.stop(); assert.deepEqual(d.errors(), []);
});

test('runServer reports exit code 1 when the port is already taken', async () => {
  const port = await freePort();
  const blocker = await occupy(port);
  try {
    const r = await runServer({ port });
    assert.equal(r.code, 1);
    assert.ok(r.logs.some((l) => /already in use/.test(l)), 'logs should explain the port is in use');
  } finally { await closeServer(blocker); }
});

test('the env builder refuses the live port 8080 and non-loopback hosts', async () => {
  await assert.rejects(buildEnv({ port: 8080 }), /8080/);
  await assert.rejects(buildEnv({ env: { PORT: '8080' } }), /8080/);
  await assert.rejects(startDemo({ port: 8080 }), /8080/);
  await assert.rejects(runServer({ env: { PORT: ' 8080 ' } }), /8080/);
  await assert.rejects(buildEnv({ env: { HOST: '0.0.0.0' } }), /127\.0\.0\.1/);
  const cfg = await buildEnv({ port: 45123 });
  assert.equal(cfg.env.HOST, '127.0.0.1'); assert.equal(cfg.env.PORT, '45123'); assert.equal(cfg.env.DENTFLOW_TEST, '1');
  try {
    assert.ok(cfg.ownsDataDir && fs.existsSync(cfg.dataDir), 'a temp DATA_DIR is created when none is given');
    assert.notEqual(cfg.dataDir, path.join(REPO_ROOT, 'data'));
  } finally { fs.rmSync(cfg.dataDir, { recursive: true, force: true }); }
  await assert.rejects(buildEnv({ dataDir: path.join(REPO_ROOT, 'data') }), /repo data folder/);
});

test('startDemo refuses a port another program already serves, instead of testing against it', async () => {
  const port = await freePort();
  const blocker = await occupy(port);
  try { await assert.rejects(startDemo({ port }), /already in use/); } finally { await closeServer(blocker); }
});

test('a server that never becomes ready is killed on timeout', async () => {
  // A 1 ms readiness deadline makes startDemo give up while the child is still starting; the child must then be killed.
  const port = await freePort();
  await assert.rejects(startDemo({ port, timeoutMs: 1 }), /not ready in time/);
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await canConnect(port), false, 'the child process must not be left listening');
  const port2 = await freePort();
  await assert.rejects(runServer({ port: port2, timeoutMs: 1500 }), /did not exit within/);
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await canConnect(port2), false, 'runServer must kill a server that keeps running');
});

test('Client replays the session cookie whatever its name, and stores nothing after logout', async () => {
  const d = await startDemo();
  try {
    const c = new Client(d.base);
    assert.equal((await c.req('GET', '/api/me')).status, 401);
    const bad = await c.login(DEMO.sales, 'wrong-password');
    assert.equal(bad.status, 401);
    const ok = await c.login(DEMO.sales, 'demo1234');
    assert.equal(ok.status, 200);
    assert.match(c.cookie, /^[^=;\s]+=[0-9a-f]{64}$/);
    assert.equal((await c.req('GET', '/api/me')).json.user.email, DEMO.sales);
    await c.req('POST', '/api/logout');
    assert.equal((await c.req('GET', '/api/me')).status, 401);
  } finally { await d.stop(); }
});

test('newUser creates a signed-in member; withDb reads the same data folder', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const deptId = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.key === 'design').id;
    const u = await newUser(d, admin, { role: 'member', department_id: deptId, name: 'Harness Tester' });
    assert.ok(Number.isInteger(u.id) && u.email.endsWith('@dentflow.local'));
    const me = await u.client.req('GET', '/api/me');
    assert.equal(me.status, 200); assert.equal(me.json.user.must_change_password, 0); assert.equal(me.json.user.department_id, deptId);
    const row = withDb(d.dataDir, (db) => db.prepare('SELECT name, role FROM users WHERE id=?').get(u.id));
    assert.deepEqual({ ...row }, { name: 'Harness Tester', role: 'member' });
    // the admin password was changed to the harness value on first use, so a second as() still works
    assert.equal((await (await as(d, 'admin')).req('GET', '/api/users')).status, 200);
    assert.equal(ADMIN.email, 'admin@dentflow.local');
  } finally { await d.stop(); }
});

test('upload sends the raw file with an encoded x-file-name', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const r = await admin.upload('/api/branding/logo', 'my logo.png', png, { 'content-type': 'image/png' });
    assert.equal(r.status, 200, r.text);
    const got = await admin.req('GET', '/api/branding');
    assert.match(got.json.logo, /^\/api\/branding\/logo/);
  } finally { await d.stop(); }
});
