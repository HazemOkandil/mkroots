// Test-copy mode (DENTFLOW_TEST=1): email and backups are off, send-login only shows the password, and /api/me and
// /api/branding say so. The same checks run against a server started WITHOUT DENTFLOW_TEST ({ testCopy: false }),
// where none of that may change.
// Run: node --test tests/api/test-copy-mode.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client } from '../helpers/client.mjs';

const OFF_EMAIL = 'Email is switched off on a test copy.';
const OFF_BACKUP = 'Backups are switched off on a test copy.';

// A fake mail server that only counts how many times something connects to it.
async function fakeSmtp() {
  const sockets = new Set(); let connections = 0;
  const server = net.createServer((s) => { connections++; sockets.add(s); s.on('error', () => {}); s.on('close', () => sockets.delete(s)); }); // never says 220: the sender just waits
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { port: server.address().port, count: () => connections, close: () => new Promise((r) => { for (const s of sockets) s.destroy(); server.close(r); }) };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function pointMailAt(admin, smtp) {
  const r = await admin.req('PATCH', '/api/settings', { smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_from: 'DentFlow <dentflow@example.com>', email_types: 'requests,problems,submissions,updates' });
  assert.equal(r.status, 200, r.text);
}

test('test copy: test-email, backup run, send-login, new person and the flag', async () => {
  const demo = await startDemo(); // test-copy mode is the default
  try {
    const admin = await as(demo, 'admin'); const anon = new Client(demo.base);
    const me = await admin.req('GET', '/api/me');
    const uid = (await admin.req('GET', '/api/users')).json.users.find((u) => u.email === 'sales@dentflow.local').id;
    assert.deepEqual(await admin.req('POST', '/api/settings/test-email', {}).then((r) => [r.status, r.json.error]), [400, OFF_EMAIL]);
    assert.deepEqual(await admin.req('POST', '/api/backup/run', {}).then((r) => [r.status, r.json.error]), [400, OFF_BACKUP]);
    // even with a mail server and a backup folder set up, nothing is switched back on
    const dir = mkdtempSync(join(tmpdir(), 'dentflow-bk-'));
    try {
      const smtp = await fakeSmtp();
      try {
        await pointMailAt(admin, smtp);
        assert.equal((await admin.req('PATCH', '/api/settings', { backup_dir: dir })).status, 200);
        assert.deepEqual(await admin.req('POST', '/api/settings/test-email', {}).then((r) => [r.status, r.json.error]), [400, OFF_EMAIL]);
        assert.deepEqual(await admin.req('POST', '/api/backup/run', {}).then((r) => [r.status, r.json.error]), [400, OFF_BACKUP]);
        const s = await admin.req('POST', `/api/users/${uid}/send-login`, {});
        assert.equal(s.status, 200, s.text); assert.equal(s.json.ok, true); assert.equal(s.json.emailed, false); assert.ok(s.json.password.length >= 8);
        // the password that was shown is the one that now works
        const c = new Client(demo.base); const li = await c.login('sales@dentflow.local', s.json.password);
        assert.equal(li.status, 200, li.text);
        // a typed password is kept
        const s2 = await admin.req('POST', `/api/users/${uid}/send-login`, { password: 'Typed-By-Admin-1' });
        assert.equal(s2.json.password, 'Typed-By-Admin-1'); assert.equal(s2.json.emailed, false);
        // adding a person with "send email" ticked sends nothing and says why
        const made = await admin.req('POST', '/api/users', { name: 'Mail Off', email: 'mailoff@example.com', role: 'ceo', send_email: true });
        assert.equal(made.status, 200, made.text); assert.equal(made.json.emailed, false); assert.equal(made.json.emailError, OFF_EMAIL); assert.ok(made.json.password.length >= 8);
        // a notification that would normally be mailed to a real address opens no connection to the mail server
        const dept = (me.json.all_departments.find((d) => d.key === 'design')).id;
        const p = await admin.req('POST', '/api/projects', { name: 'Mail probe', doctor: 'Dr X', department_id: dept });
        assert.equal(p.status, 200, p.text);
        await wait(800);
        assert.equal(smtp.count(), 0, 'no mail connection in test-copy mode');
      } finally { await smtp.close(); }
    } finally { rmSync(dir, { recursive: true, force: true }); }
    assert.equal((await admin.req('GET', '/api/me')).json.test, true);
    assert.equal((await anon.req('GET', '/api/branding')).json.test, true);
    assert.deepEqual(demo.errors(), []);
  } finally { await demo.stop(); }
});

test('live-style start (no DENTFLOW_TEST): the flag is false and email and backups are not switched off', async () => {
  const demo = await startDemo({ testCopy: false });
  try {
    const admin = await as(demo, 'admin'); const anon = new Client(demo.base);
    assert.strictEqual((await admin.req('GET', '/api/me')).json.test, false);
    assert.strictEqual((await anon.req('GET', '/api/branding')).json.test, false);
    // 1.1 behaviour: the normal "not set up yet" answers, not the test-copy ones
    assert.deepEqual(await admin.req('POST', '/api/settings/test-email', {}).then((r) => [r.status, r.json.error]), [400, 'Fill in the mail server and the From address, then save.']);
    assert.deepEqual(await admin.req('POST', '/api/backup/run', {}).then((r) => [r.status, r.json.error]), [400, 'Choose a backup folder first.']);
    const uid = (await admin.req('GET', '/api/users')).json.users.find((u) => u.email === 'sales@dentflow.local').id;
    const s = await admin.req('POST', `/api/users/${uid}/send-login`, {});
    assert.deepEqual([s.status, s.json.error], [400, 'Set up the mail server in Setup → Email first.']);
    assert.deepEqual(demo.errors(), []);
  } finally { await demo.stop(); }
});

test('live-style start: a notification really does open a connection to the configured mail server', async () => {
  // This is the control for the "no connection" check above: it proves the probe would notice a mail attempt.
  const demo = await startDemo({ testCopy: false }); const smtp = await fakeSmtp();
  try {
    const admin = await as(demo, 'admin');
    await pointMailAt(admin, smtp);
    const owner = await newUser(demo, admin, { role: 'ceo', email: 'owner@example.com', name: 'Real Owner' }); void owner;
    const dept = (await admin.req('GET', '/api/me')).json.all_departments.find((d) => d.key === 'design').id;
    const p = await admin.req('POST', '/api/projects', { name: 'Mail probe', doctor: 'Dr X', department_id: dept });
    assert.equal(p.status, 200, p.text);
    const end = Date.now() + 5000; while (smtp.count() === 0 && Date.now() < end) await wait(50);
    assert.ok(smtp.count() >= 1, 'the server tried to send mail');
  } finally { await smtp.close(); await demo.stop(); }
});

test('the default mode of startDemo is test-copy mode, and testCopy:false really leaves DENTFLOW_TEST out', async () => {
  const on = await startDemo(); const off = await startDemo({ testCopy: false });
  try {
    assert.strictEqual((await (await fetch(on.base + '/api/branding')).json()).test, true);
    assert.strictEqual((await (await fetch(off.base + '/api/branding')).json()).test, false);
  } finally { await on.stop(); await off.stop(); }
});
