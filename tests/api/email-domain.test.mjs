// Acceptance round 1, C5 (Task A1): only company email addresses (@mk-roots.com) can sign in and be used for accounts.
// The allowed domains live in the setting email_domains (comma-separated; the demo seeds mk-roots.com,dentflow.local).
// Create/edit refuse other domains (400), sign-in refuses them too (admin accounts excepted), the setting is normalised and can never be
// empty, GET /api/users marks the rows that cannot sign in, and password-reset and alert emails skip disallowed addresses.
// Run: node --test tests/api/email-domain.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client, ADMIN, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { startFakeSmtp, decodeBody } from '../helpers/fake-smtp.mjs';

const MSG = (dom) => `Use a company email address (@${dom}).`;
const DEMO_DOMAINS = 'mk-roots.com,dentflow.local';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let d, admin, design;
const setDomains = async (v) => admin.req('PATCH', '/api/settings', { email_domains: v });
const domains = async () => (await admin.req('GET', '/api/settings')).json.email_domains;
const add = (email, extra = {}) => admin.req('POST', '/api/users', { name: 'Domain Test', email, role: 'member', department_id: design, ...extra });

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin');
  design = (await admin.req('GET', '/api/me')).json.departments.find((x) => x.key === 'design').id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('the demo seeds mk-roots.com,dentflow.local and the sample accounts keep signing in', async () => {
  assert.equal(await domains(), DEMO_DOMAINS);
  assert.equal((await new Client(d.base).login(DEMO.dlead, DEMO_PW)).status, 200);
  assert.equal((await admin.req('GET', '/api/me')).status, 200);
});

test('create: a company address works (any case, spaces), anything else is 400 with the first allowed domain', async () => {
  const ok = await add('  New.Person@MK-Roots.COM ');
  assert.equal(ok.status, 200, ok.text);
  assert.ok((await admin.req('GET', '/api/users')).json.users.some((u) => u.email === 'new.person@mk-roots.com'), 'stored in lower case');
  assert.equal((await add('someone@dentflow.local')).status, 200, 'the second demo domain is allowed too');
  for (const bad of ['x@gmail.com', 'x@sub.mk-roots.com', 'x@evil-mk-roots.com', 'x@mk-roots.com.evil.com', 'x@mk-roots.com@evil.com', '@mk-roots.com', 'x@']) {
    const r = await add(bad);
    assert.equal(r.status, 400, `${bad}: ${r.text}`);
    assert.notEqual(r.json.error, undefined);
    if (bad !== '@mk-roots.com' && bad !== 'x@') assert.equal(r.json.error, MSG('mk-roots.com'), bad);
  }
});

test('edit: moving a person to another domain is refused; a legacy address that is left alone can still be edited', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: design });
  const bad = await admin.req('PATCH', `/api/users/${u.id}`, { email: 'moved@gmail.com' });
  assert.equal(bad.status, 400, bad.text); assert.equal(bad.json.error, MSG('mk-roots.com'));
  const good = await admin.req('PATCH', `/api/users/${u.id}`, { email: 'Moved@MK-roots.com' });
  assert.equal(good.status, 200, good.text);
  // a legacy address (outside the list since the setting changed) is not touched by editing other fields
  assert.equal((await setDomains('mk-roots.com')).status, 200);
  try {
    const legacy = await admin.req('PATCH', `/api/users/${u.id}`, { name: 'Renamed Person', email: 'moved@mk-roots.com' });
    const other = (await admin.req('GET', '/api/users')).json.users.find((x) => x.email === 'someone@dentflow.local');
    const same = await admin.req('PATCH', `/api/users/${other.id}`, { name: 'Legacy Renamed', email: 'someone@dentflow.local' });
    assert.equal(legacy.status, 200, legacy.text);
    assert.equal(same.status, 200, 'unchanged email is not re-checked: ' + same.text);
  } finally { await setDomains(DEMO_DOMAINS); }
});

test('sign-in: an account outside the list is refused with the same wording, admins are exempt', async () => {
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  const p = await newUser(d, admin, { role: 'member', department_id: design, email: 'p.user@partner.test' });
  assert.equal((await p.client.req('GET', '/api/me')).status, 200);
  try {
    assert.equal((await setDomains('mk-roots.com')).status, 200);
    const c = new Client(d.base);
    const wrongPw = await c.login('p.user@partner.test', 'not-the-password');
    assert.equal(wrongPw.status, 401); assert.equal(wrongPw.json.error, 'Email or password is incorrect.');
    const r = await c.login('p.user@partner.test', 'TestUser!2026b');
    assert.equal(r.status, 403, r.text); assert.equal(r.json.error, MSG('mk-roots.com'));
    assert.equal(c.cookie, '', 'no session cookie');
    const sessions = () => withDb(d.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(p.id).n);
    const sess = sessions(); // p.client's own session from before the change
    await c.login('p.user@partner.test', 'TestUser!2026b');
    assert.equal(sessions(), sess, 'a refused sign-in creates no session');
    const row = (await admin.req('GET', '/api/logins')).json.logins.find((l) => l.email === 'p.user@partner.test' && l.event === 'blocked_email');
    assert.ok(row, 'Login activity records the refusal (not as a wrong password)');
    assert.equal((await admin.req('GET', '/api/logins')).json.logins.filter((l) => l.email === 'p.user@partner.test' && l.event === 'failed').length, 1, 'only the real wrong guess counts as failed');
    // the demo people at @dentflow.local are outside this list too
    const dl = await new Client(d.base).login(DEMO.dlead, DEMO_PW);
    assert.equal(dl.status, 403, dl.text);
    // the coordinator (admin) at @dentflow.local still signs in: nobody can lock everyone out
    const a = new Client(d.base);
    assert.equal((await a.login(ADMIN.email, ADMIN.pw)).status, 200);
    // allowed again -> signs in again
    assert.equal((await setDomains('mk-roots.com,partner.test')).status, 200);
    assert.equal((await new Client(d.base).login('p.user@partner.test', 'TestUser!2026b')).status, 200);
  } finally { assert.equal((await setDomains(DEMO_DOMAINS)).status, 200); }
});

test('the setting: accepts @, spaces, case, separators and arrays; stores it normalised; never empty', async () => {
  const ceo = await as(d, 'ceo'); // signed in first: this test narrows the list to domains the sample accounts are not on
  try {
    let r = await setDomains(' @MK-Roots.com ,  Dentflow.local;mk-roots.com\nPartner.Test ');
    assert.equal(r.status, 200, r.text);
    assert.equal(await domains(), 'mk-roots.com,dentflow.local,partner.test');
    r = await setDomains(['@Other.Example', 'mk-roots.com']); assert.equal(r.status, 200, r.text);
    assert.equal(await domains(), 'other.example,mk-roots.com');
    // the message names the FIRST allowed domain
    const first = await add('x@gmail.com'); assert.equal(first.json.error, MSG('other.example'));
    // rejected values change nothing
    for (const bad of ['', '   ', ' , ;@ ', [], 'not a domain', 'a@b.com', 'nodot', '-bad-.com']) {
      const e = await setDomains(bad);
      assert.equal(e.status, 400, JSON.stringify(bad) + ' ' + e.text);
      assert.equal(await domains(), 'other.example,mk-roots.com', 'unchanged after ' + JSON.stringify(bad));
    }
    assert.match((await setDomains('')).json.error, /at least one/i);
    // only the coordinator may change it
    assert.equal((await ceo.req('PATCH', '/api/settings', { email_domains: 'x.com' })).status, 403);
  } finally { await setDomains(DEMO_DOMAINS); }
});

test('GET /api/users marks the accounts that cannot sign in (email_allowed:false), and the setting answer says how many', async () => {
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  await add('flag.me@partner.test');
  try {
    let users = (await admin.req('GET', '/api/users')).json.users;
    assert.ok(users.every((u) => u.email_allowed === true), 'everyone is allowed while the list is wide');
    const r = await setDomains('mk-roots.com');
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.blocked >= 1, 'the answer counts active non-coordinator accounts that cannot sign in: ' + r.text);
    users = (await admin.req('GET', '/api/users')).json.users;
    assert.equal(users.find((u) => u.email === 'flag.me@partner.test').email_allowed, false);
    assert.equal(users.find((u) => u.email === 'new.person@mk-roots.com').email_allowed, true);
    assert.equal(users.find((u) => u.email === ADMIN.email).email_allowed, false, 'marked, though an admin can still sign in');
  } finally { await setDomains(DEMO_DOMAINS); }
});

test('password-reset and alert emails never go to a disallowed address', async () => {
  const live = await startDemo({ testCopy: false });
  const smtp = await startFakeSmtp();
  try {
    const adm = await as(live, 'admin');
    const dept = (await adm.req('GET', '/api/me')).json.departments.find((x) => x.key === 'design').id;
    const set = (b) => adm.req('PATCH', '/api/settings', b);
    assert.equal((await set({ smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_from: 'DentFlow <df@mk-roots.com>', email_types: 'requests,problems,submissions,updates', email_domains: 'mk-roots.com,dentflow.local,partner.test' })).status, 200);
    const out = await adm.req('POST', '/api/users', { name: 'Outside Lead', email: 'out@partner.test', role: 'lead', department_id: dept, password: 'TempUser!2026a' });
    const inn = await adm.req('POST', '/api/users', { name: 'Inside Lead', email: 'in@mk-roots.com', role: 'lead', department_id: dept, password: 'TempUser!2026a' });
    assert.equal(out.status, 200, out.text); assert.equal(inn.status, 200, inn.text);
    assert.equal((await set({ email_domains: 'mk-roots.com,dentflow.local' })).status, 200);
    const hashOf = (id) => withDb(live.dataDir, (db) => db.prepare('SELECT password FROM users WHERE id=?').get(id).password);
    const before = hashOf(out.json.id);
    // reset link / new password: refused before anything changes
    const sl = await adm.req('POST', `/api/users/${out.json.id}/send-login`, {});
    assert.equal(sl.status, 400, sl.text); assert.equal(sl.json.error, MSG('mk-roots.com'));
    assert.equal(hashOf(out.json.id), before, 'the password was not reset');
    // an alert: a request to Design notifies both leads; only the allowed one gets mail
    const slead = await as(live, 'slead');
    const rq = await slead.req('POST', '/api/requests', { to_department_id: dept, title: 'Domain alert check', details: 'x' });
    assert.equal(rq.status, 200, rq.text);
    const end = Date.now() + 6000;
    while (Date.now() < end && !smtp.messages.some((m) => /^To: in@mk-roots\.com/m.test(m))) await wait(50);
    assert.ok(smtp.messages.some((m) => /^To: in@mk-roots\.com/m.test(m) && decodeBody(m).includes('Domain alert check')), 'the allowed lead got the alert');
    await wait(600);
    assert.ok(!smtp.messages.some((m) => /partner\.test/.test(m)), 'nothing was sent to the disallowed address');
  } finally { await smtp.close(); await live.stop(); }
});
