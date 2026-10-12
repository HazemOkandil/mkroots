// Acceptance round 1, C5 (Task A1): only company email addresses (@mk-roots.com) can sign in and be used for accounts.
// The allowed domains live in the setting email_domains (comma-separated; the demo seeds mk-roots.com,dentflow.local).
// Create/edit refuse other domains (400), sign-in refuses them too (admin accounts excepted), the setting is normalised and can never be
// empty, GET /api/users marks the rows that cannot sign in, and password-reset and alert emails skip disallowed addresses.
// Run: node --test tests/api/email-domain.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client, ADMIN, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { startFakeSmtp, decodeBody } from '../helpers/fake-smtp.mjs';

// the message names every allowed domain: one -> (@a), two -> (@a or @b), more -> (@a, @b or @c)
const MSG = (...doms) => { const l = doms.map((x) => '@' + x); return `Use a company email address (${l.length > 1 ? l.slice(0, -1).join(', ') + ' or ' + l[l.length - 1] : l[0]}).`; };
const DEMO_MSG = MSG('mk-roots.com', 'dentflow.local');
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

test('create: a company address works (any case, spaces), anything else is 400 naming the allowed domains', async () => {
  const ok = await add('  New.Person@MK-Roots.COM ');
  assert.equal(ok.status, 200, ok.text);
  assert.ok((await admin.req('GET', '/api/users')).json.users.some((u) => u.email === 'new.person@mk-roots.com'), 'stored in lower case');
  assert.equal((await add('someone@dentflow.local')).status, 200, 'the second demo domain is allowed too');
  for (const bad of ['x@gmail.com', 'x@sub.mk-roots.com', 'x@evil-mk-roots.com', 'x@mk-roots.com.evil.com', 'x@mk-roots.com@evil.com', '@mk-roots.com', 'x@']) {
    const r = await add(bad);
    assert.equal(r.status, 400, `${bad}: ${r.text}`);
    assert.notEqual(r.json.error, undefined);
    assert.equal(r.json.error, DEMO_MSG, bad);
  }
});

test('edit: moving a person to another domain is refused; a legacy address that is left alone can still be edited', async () => {
  const u = await newUser(d, admin, { role: 'member', department_id: design });
  const bad = await admin.req('PATCH', `/api/users/${u.id}`, { email: 'moved@gmail.com' });
  assert.equal(bad.status, 400, bad.text); assert.equal(bad.json.error, DEMO_MSG);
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
    assert.equal((await p.client.req('GET', '/api/me')).status, 401, 'the session they already had ends at their next request (I1)');
    assert.equal(sessions(), 0, 'and its row is gone');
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
  assert.equal((await ceo.req('PATCH', '/api/settings', { email_domains: 'x.com' })).status, 403, 'only the coordinator may change it');
  try {
    let r = await setDomains(' @MK-Roots.com ,  Dentflow.local;mk-roots.com\nPartner.Test ');
    assert.equal(r.status, 200, r.text);
    assert.equal(await domains(), 'mk-roots.com,dentflow.local,partner.test');
    r = await setDomains(['@Other.Example', 'mk-roots.com']); assert.equal(r.status, 200, r.text);
    assert.equal(await domains(), 'other.example,mk-roots.com');
    // the message names every allowed domain
    const first = await add('x@gmail.com'); assert.equal(first.json.error, MSG('other.example', 'mk-roots.com'));
    assert.equal((await setDomains('a.example, b.example, c.example')).status, 200);
    assert.equal((await add('x@gmail.com')).json.error, 'Use a company email address (@a.example, @b.example or @c.example).');
    // rejected values change nothing
    for (const bad of ['', '   ', ' , ;@ ', [], 'not a domain', 'a@b.com', 'nodot', '-bad-.com']) {
      const e = await setDomains(bad);
      assert.equal(e.status, 400, JSON.stringify(bad) + ' ' + e.text);
      assert.equal(await domains(), 'a.example,b.example,c.example', 'unchanged after ' + JSON.stringify(bad));
    }
    assert.match((await setDomains('')).json.error, /at least one/i);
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
    assert.equal((await set({ email_domains: 'mk-roots.com,dentflow.local,partner.test' })).status, 200);
    const out = await adm.req('POST', '/api/users', { name: 'Outside Lead', email: 'out@partner.test', role: 'lead', department_id: dept, password: 'TempUser!2026a' });
    const inn = await adm.req('POST', '/api/users', { name: 'Inside Lead', email: 'in@mk-roots.com', role: 'lead', department_id: dept, password: 'TempUser!2026a' });
    assert.equal(out.status, 200, out.text); assert.equal(inn.status, 200, inn.text);
    // the mail server is set up once the list is narrowed (Task A4: "Inside Lead joined Design" went to the outside lead while partner.test was still allowed)
    assert.equal((await set({ email_domains: 'mk-roots.com,dentflow.local', smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_from: 'DentFlow <df@mk-roots.com>', email_types: 'requests,problems,submissions,updates' })).status, 200);
    const hashOf = (id) => withDb(live.dataDir, (db) => db.prepare('SELECT password FROM users WHERE id=?').get(id).password);
    const before = hashOf(out.json.id);
    // reset link / new password: refused before anything changes
    const sl = await adm.req('POST', `/api/users/${out.json.id}/send-login`, {});
    assert.equal(sl.status, 400, sl.text); assert.equal(sl.json.error, DEMO_MSG);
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
    // second guard in smtpSend (M1): a comma or a line break in a recipient never reaches the mail server (control: one clean address does)
    const count = smtp.messages.length;
    const ctl = await adm.req('POST', '/api/settings/test-email', { to: 'in@mk-roots.com' });
    assert.equal(ctl.status, 200, ctl.text);
    for (const to of ['a@mk-roots.com,b@evil.example', 'a@mk-roots.com\r\nRCPT TO:<c@evil.example>', 'a@mk-roots.com\nb@evil.example']) {
      const r = await adm.req('POST', '/api/settings/test-email', { to });
      assert.equal(r.status, 400, JSON.stringify(to) + ' ' + r.text);
      assert.equal(r.json.error, 'That is not a single valid email address.');
    }
    await wait(300);
    assert.equal(smtp.messages.length, count + 1, 'only the control email was delivered');
  } finally { await smtp.close(); await live.stop(); }
});

// ---------------------------------------------------------------- fix round 1 (review I1, M1, M5-M7)

test('I1: an account outside the list loses its session at the next request (list narrowed, or email moved); admins keep theirs', async () => {
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  const a = await newUser(d, admin, { role: 'member', department_id: design, email: 'sess.a@partner.test' });
  const b = await newUser(d, admin, { role: 'member', department_id: design, email: 'sess.b@mk-roots.com' });
  const adm2 = await newUser(d, admin, { role: 'admin', email: 'sess.admin@partner.test' });
  const rows = (id) => withDb(d.dataDir, (db) => db.prepare('SELECT COUNT(*) n FROM sessions WHERE user_id=?').get(id).n);
  try {
    for (const u of [a, b, adm2]) assert.equal((await u.client.req('GET', '/api/me')).status, 200, 'signed in while allowed');
    // (a) the setting is narrowed: partner.test is no longer allowed
    assert.equal((await setDomains('mk-roots.com,dentflow.local')).status, 200);
    const ra = await a.client.req('GET', '/api/me');
    assert.equal(ra.status, 401, ra.text);
    assert.equal(rows(a.id), 0, 'the session row is dropped');
    assert.equal((await adm2.client.req('GET', '/api/me')).status, 200, 'an admin keeps the session');
    assert.equal(rows(adm2.id) > 0, true);
    assert.equal((await b.client.req('GET', '/api/me')).status, 200, 'an allowed address is untouched');
    // and the sign-in is refused too, with the same wording
    assert.equal((await new Client(d.base).login('sess.a@partner.test', 'TestUser!2026b')).status, 403);
    // (b) the email is moved off the company domains (straight in the database, as an old record or a hand edit would be)
    withDb(d.dataDir, (db) => db.prepare('UPDATE users SET email=? WHERE id=?').run('sess.b@gmail.com', b.id));
    assert.equal((await b.client.req('GET', '/api/me')).status, 401);
    assert.equal(rows(b.id), 0);
    // fixed again -> signs in again
    withDb(d.dataDir, (db) => db.prepare('UPDATE users SET email=? WHERE id=?').run('sess.b@mk-roots.com', b.id));
    assert.equal((await new Client(d.base).login('sess.b@mk-roots.com', 'TestUser!2026b')).status, 200);
    // (c) a demoted admin is no longer exempt: the role change leaves them signed out, and the save says so
    const demote = await admin.req('PATCH', `/api/users/${adm2.id}`, { role: 'member', department_id: design });
    assert.equal(demote.status, 200, demote.text); assert.equal(demote.json.cannot_sign_in, true, 'M6: the save warns');
    assert.equal((await adm2.client.req('GET', '/api/me')).status, 401);
  } finally { await setDomains(DEMO_DOMAINS); }
});

test('M1/M7: the whole address is checked: one plain local part, a real domain, nothing that names a second mailbox', async () => {
  const before = (await admin.req('GET', '/api/users')).json.users.length;
  const bad = ['a@evil.com,b@mk-roots.com', 'a,b@mk-roots.com', 'a b@mk-roots.com', 'a\r\nb@mk-roots.com', 'a\nb@mk-roots.com', '"a@evil.com"@mk-roots.com', '<a>@mk-roots.com',
    "o'brien;x@mk-roots.com", 'x@mk-roots.com.', 'x@mk-r\u043Ets.com', 'x@mk\u2010roots.com', 'x@mk-roots.com\u200b', '\u00FCser@mk-roots.com', 'x@@mk-roots.com', '.@evil.example@mk-roots.com'];
  for (const e of bad) {
    const r = await add(e); assert.equal(r.status, 400, JSON.stringify(e) + ' ' + r.text);
    assert.equal(r.json.error, DEMO_MSG, JSON.stringify(e));
  }
  assert.equal((await admin.req('GET', '/api/users')).json.users.length, before, 'nobody was created');
  const u = await newUser(d, admin, { role: 'member', department_id: design });
  for (const e of bad) {
    const r = await admin.req('PATCH', `/api/users/${u.id}`, { email: e });
    assert.equal(r.status, 400, 'edit ' + JSON.stringify(e) + ' ' + r.text);
  }
  // good ones: plus-addressing, dots, underscores, hyphens, digits, percent
  for (const [i, e] of ['first.last+tag@mk-roots.com', 'a_b-c.9@MK-ROOTS.com', '100%ok@mk-roots.com', 'x+t@dentflow.local'].entries()) {
    const r = await add(e); assert.equal(r.status, 200, e + ' ' + r.text); void i;
  }
  assert.equal((await admin.req('PATCH', `/api/users/${u.id}`, { email: 'edited.plus+1@mk-roots.com' })).status, 200);
});

test('M5/M6: the Overview count and the "cannot sign in" answer', async () => {
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  const x = await add('stuck.one@partner.test'); assert.equal(x.status, 200, x.text);
  try {
    assert.equal((await admin.req('GET', '/api/overview')).json.blocked_accounts, 0, 'nobody is stuck while the list is wide');
    // earlier tests left other partner.test accounts behind, so the count is compared with what the people list says
    const stuckNow = async () => (await admin.req('GET', '/api/users')).json.users.filter((u) => u.active && u.role !== 'admin' && u.email_allowed === false).length;
    const n = (await setDomains('mk-roots.com,dentflow.local')).json.blocked;
    const base = await stuckNow();
    assert.equal(n, base); assert.ok(base >= 1);
    assert.equal((await admin.req('GET', '/api/overview')).json.blocked_accounts, base, 'the coordinator sees the count');
    // saving an off-domain person says so (the save itself works); fixing the email clears it
    const warn = await admin.req('PATCH', `/api/users/${x.json.id}`, { name: 'Stuck One' });
    assert.equal(warn.status, 200, warn.text); assert.equal(warn.json.cannot_sign_in, true);
    // switching the stuck person off clears the count, switching them on again brings it back with the warning
    const off = await admin.req('PATCH', `/api/users/${x.json.id}`, { active: 0 });
    assert.equal(off.json.cannot_sign_in, false); assert.equal((await admin.req('GET', '/api/overview')).json.blocked_accounts, base - 1);
    const on = await admin.req('PATCH', `/api/users/${x.json.id}`, { active: 1 });
    assert.equal(on.json.cannot_sign_in, true); assert.equal((await admin.req('GET', '/api/overview')).json.blocked_accounts, base);
    const fix = await admin.req('PATCH', `/api/users/${x.json.id}`, { email: 'stuck.one@mk-roots.com' });
    assert.equal(fix.status, 200, fix.text); assert.equal(fix.json.cannot_sign_in, false);
    assert.equal((await admin.req('GET', '/api/overview')).json.blocked_accounts, base - 1);
    // other people never get the field. F12 (final review): the CEO's Overview is switched on first, so the CEO really opens it and the
    // check always runs (it used to be skipped: the CEO got 403).
    assert.equal((await admin.req('PATCH', '/api/settings', { ceo_overview: '1' })).status, 200);
    try {
      const ceo = await as(d, 'ceo');
      const o = await ceo.req('GET', '/api/overview');
      assert.equal(o.status, 200, o.text);
      assert.equal(o.json.blocked_accounts, undefined, 'the CEO, who sees the Overview, never gets the count');
    } finally { assert.equal((await admin.req('PATCH', '/api/settings', { ceo_overview: '0' })).status, 200); }
  } finally { await setDomains(DEMO_DOMAINS); }
});

// ---------------------------------------------------------------- final review (F10, F22, F25)

// F10: go-live as it really runs. The 1.1 database has no email_domains row and the live server starts without --demo, so the fallback in
// emailDomains() alone decides: @mk-roots.com only. A blank or garbage row is ignored the same way. Admins still sign in.
test('F10: without --demo and without a usable email_domains row, only @mk-roots.com can sign in (the coordinator still can)', { timeout: 120000 }, async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-golive-domains-'));
  try {
    const first = await startDemo({ dataDir });
    try { await as(first, 'admin'); } finally { await first.stop(); } // the coordinator's first password change, so a later start can sign in
    for (const row of [null, '', '  ,; ', 'not a domain!', '@@@,..']) {
      withDb(dataDir, (db) => { db.prepare(`DELETE FROM settings WHERE key='email_domains'`).run(); if (row !== null) db.prepare(`INSERT INTO settings (key, value) VALUES ('email_domains', ?)`).run(row); });
      const live = await startDemo({ dataDir, args: [] });
      try {
        const adm = await as(live, 'admin');
        assert.equal((await adm.req('GET', '/api/settings')).json.email_domains, 'mk-roots.com', `row ${JSON.stringify(row)}`);
        for (const who of ['ceo', 'dlead', 'dmem']) {
          const r = await new Client(live.base).login(DEMO[who], DEMO_PW);
          assert.equal(r.status, 403, `${who} with row ${JSON.stringify(row)}: ${r.text}`); assert.equal(r.json.error, MSG('mk-roots.com'));
        }
        const users = (await adm.req('GET', '/api/users')).json.users;
        assert.ok(users.filter((u) => u.active && u.role !== 'admin').every((u) => u.email_allowed === false), 'every @dentflow.local account is marked');
        assert.equal((await new Client(live.base).login(ADMIN.email, ADMIN.pw)).status, 200, 'the coordinator (admin@dentflow.local) still signs in');
        assert.deepEqual(live.errors(), []);
      } finally { await live.stop(); }
    }
  } finally { rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

// F22: one slip in the domain list signs everyone out at their next click. The page asks first; it learns how many with a dry run that saves
// nothing (dry_run: true answers would_sign_out: the active non-coordinator accounts allowed now that the new list would shut out).
test('F22: a dry run of a narrower list says how many accounts it would sign out, and saves and signs out nothing', async () => {
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  const a = await newUser(d, admin, { role: 'member', department_id: design, email: 'dry.run.a@partner.test' });
  try {
    const partner = (await admin.req('GET', '/api/users')).json.users.filter((u) => u.active && u.role !== 'admin' && /@partner\.test$/.test(u.email)).length;
    assert.ok(partner >= 1);
    const settingsBefore = (await admin.req('GET', '/api/settings')).json;
    let r = await admin.req('PATCH', '/api/settings', { email_domains: 'mk-roots.com,dentflow.local', public_url: 'https://dry.example', dry_run: true });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.would_sign_out, partner, 'every active partner.test account (not the coordinator) would be shut out');
    const settingsAfter = (await admin.req('GET', '/api/settings')).json;
    assert.equal(settingsAfter.email_domains, settingsBefore.email_domains, 'nothing saved');
    assert.equal(settingsAfter.public_url, settingsBefore.public_url, 'not even the other fields');
    assert.equal((await a.client.req('GET', '/api/me')).status, 200, 'nobody is signed out by a dry run');
    r = await admin.req('PATCH', '/api/settings', { email_domains: 'mk-roots.com, dentflow.local, partner.test, other.test', dry_run: true });
    assert.equal(r.json.would_sign_out, 0, 'a wider list shuts nobody out');
    r = await admin.req('PATCH', '/api/settings', { email_domains: 'mk-roots.co', dry_run: true });
    assert.ok(r.json.would_sign_out > partner, 'a typo shuts out every @dentflow.local account as well');
    r = await admin.req('PATCH', '/api/settings', { email_domains: 'not a domain', dry_run: true });
    assert.equal(r.status, 400, 'a bad list is refused exactly as a real save is');
    assert.equal((await (await as(d, 'ceo')).req('PATCH', '/api/settings', { email_domains: 'mk-roots.com', dry_run: true })).status, 403, 'coordinator only');
  } finally { await setDomains(DEMO_DOMAINS); }
});

// F25: an active account that cannot sign in (outside the company domains, not a coordinator) is not counted as anyone's lead or person.
// Reception has one member (Rania); a lead with an outside address is added there. The urgent alert and the right to answer go to Rania
// (rulings R2/R3), never to the account that cannot sign in.
test('F25: a lead who cannot sign in does not stand in the way: urgent alerts and answering go to the people who can', async () => {
  const rec = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.key === 'reception').id;
  assert.equal((await setDomains('mk-roots.com,dentflow.local,partner.test')).status, 200);
  const made = await admin.req('POST', '/api/users', { name: 'Old Lead', email: 'old.lead@partner.test', role: 'lead', department_id: rec, password: 'TempUser!2026a' });
  assert.equal(made.status, 200, made.text);
  try {
    assert.equal((await setDomains('mk-roots.com,dentflow.local')).status, 200);
    assert.equal((await new Client(d.base).login('old.lead@partner.test', 'TempUser!2026a')).status, 403, 'the lead cannot sign in');
    const rania = await as(d, 'rec'), dlead = await as(d, 'dlead');
    const raniaId = (await rania.req('GET', '/api/me')).json.user.id;
    const r = await dlead.req('POST', '/api/requests', { to_department_id: rec, title: 'F25 urgent to Reception', urgency: 4 });
    assert.equal(r.status, 200, r.text);
    const rows = withDb(d.dataDir, (db) => db.prepare(`SELECT user_id, major FROM notifications WHERE entity_type='request' AND entity_id=?`).all(r.json.id));
    assert.ok(rows.some((x) => x.user_id === raniaId && x.major === 1), 'Rania gets the urgent alert: ' + JSON.stringify(rows));
    assert.ok(!rows.some((x) => x.user_id === made.json.id), 'the lead who cannot sign in gets nothing');
    const ws = (await rania.req('GET', `/api/departments/${rec}/workspace`)).json;
    assert.equal(ws.requests.find((x) => x.id === r.json.id).can_handle, true, 'Rania may answer it');
    assert.equal((await rania.req('PATCH', `/api/requests/${r.json.id}`, { status: 'accepted' })).status, 200);
  } finally {
    await admin.req('PATCH', `/api/users/${made.json.id}`, { active: 0 });
    await setDomains(DEMO_DOMAINS);
  }
});