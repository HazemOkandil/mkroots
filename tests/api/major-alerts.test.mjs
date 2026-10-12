// Acceptance round 1, C7 (Task A2): major ("urgent") notifications. A request to your department or to you, a problem on your department's
// project or escalated to your department, a submission waiting for your verification and the return of your own submission are stored with
// major = 1 and the item they are about (entity_type, entity_id). Nothing else is major. Opening the item marks its major notifications read
// (POST /api/notifications/read { entity_type, entity_id }). Major notifications are emailed when email is set up and the person has email on.
// Run: node --test tests/api/major-alerts.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, Client } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { startFakeSmtp, decodeBody } from '../helpers/fake-smtp.mjs';

const DESIGN = 1, SITE = 2;
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let demo, admin, ceo, dlead, dmem, slead, sales, ids = {}, designP, salesId;

const me = async (c) => (await c.req('GET', '/api/me')).json.user.id;
const rows = async (c) => (await c.req('GET', '/api/notifications')).json.notifications;
const find = async (c, re) => (await rows(c)).find((n) => re.test(n.title));
const allMajor = () => withDb(demo.dataDir, (db) => db.prepare(`SELECT user_id, type, title, entity_type, entity_id FROM notifications WHERE major=1 ORDER BY id`).all());

before(async () => {
  demo = await startDemo();
  [admin, ceo, dlead, dmem, slead, sales] = [await as(demo, 'admin'), await as(demo, 'ceo'), await as(demo, 'dlead'), await as(demo, 'dmem'), await as(demo, 'slead'), await as(demo, 'sales')];
  for (const [k, c] of Object.entries({ admin, ceo, dlead, dmem, slead, sales })) ids[k] = await me(c);
  designP = (await createProject(admin, { name: 'Major design project', department_id: DESIGN })).json.id;
  salesId = (await admin.req('GET', '/api/me')).json.all_departments.find((d) => d.key === 'sales').id;
  assert.ok(designP && salesId);
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('a request to a department: its leads and the tagged person get a major notification linked to the request; the coordinator and CEO a normal one', async () => {
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'MA request one', tagged_user_id: ids.dmem, urgency: 3 });
  assert.equal(r.status, 200, r.text);
  for (const c of [dlead, dmem]) {
    const n = await find(c, /MA request one/);
    assert.ok(n, 'notified');
    assert.equal(n.major, 1, n.title);
    assert.equal(n.entity_type, 'request'); assert.equal(n.entity_id, r.json.id);
    assert.equal(n.link, `#/dept/${DESIGN}/requests`);
  }
  for (const c of [admin, ceo]) { const n = await find(c, /MA request one/); assert.ok(n); assert.notEqual(n.major, 1, 'oversight: normal'); assert.equal(n.entity_type, 'request'); }
  ids.req1 = r.json.id;
});

test('a request to a department with no lead and nobody tagged: its members get it as major (ruling R2); the coordinator and CEO a normal one', async () => {
  const r = await dlead.req('POST', '/api/requests', { to_department_id: salesId, title: 'MA request to sales' });
  assert.equal(r.status, 200, r.text);
  const n = await find(sales, /MA request to sales/); assert.ok(n, 'the Sales member is told'); assert.equal(n.major, 1);
  for (const c of [admin, ceo]) { const o = await find(c, /MA request to sales/); assert.ok(o); assert.notEqual(o.major, 1); }
});

test('a problem: the leads of the project department and of the department it is escalated to get it as major, each with a link they can open', async () => {
  const r = await dmem.req('POST', '/api/escalations', { project_id: designP, title: 'MA problem', escalated_to_department_id: SITE, urgency: 4 });
  assert.equal(r.status, 200, r.text);
  const d = await find(dlead, /MA problem/), s = await find(slead, /MA problem/);
  assert.equal(d.major, 1); assert.equal(d.entity_type, 'problem'); assert.equal(d.entity_id, r.json.id); assert.equal(d.link, `#/project/${designP}/problems`); assert.equal(d.can_open, true);
  assert.equal(s.major, 1); assert.equal(s.entity_type, 'problem'); assert.equal(s.link, `#/dept/${SITE}/problems`, 'the Site lead sees it on the Site Problems tab'); assert.equal(s.can_open, true);
  assert.notEqual((await find(admin, /MA problem/)).major, 1);
  ids.prob = r.json.id;
});

test('a submission waiting for verification is major for the lead; verifying is normal; a return is major for the person who submitted', async () => {
  const s1 = await dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'MA sub one', signature: SIG, signature_name: dmem.name });
  assert.equal(s1.status, 200, s1.text);
  const n = await find(dlead, /MA sub one submitted/);
  assert.equal(n.major, 1); assert.equal(n.entity_type, 'submission'); assert.equal(n.entity_id, s1.json.id);
  assert.notEqual((await find(admin, /MA sub one submitted/)).major, 1, 'the department has a lead: oversight gets a normal one');
  assert.equal((await dlead.req('POST', `/api/submissions/${s1.json.id}/verify`, {})).status, 200);
  assert.notEqual((await find(dmem, /MA sub one verified/)).major, 1);
  const s2 = await dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'MA sub two', signature: SIG, signature_name: dmem.name });
  assert.equal((await dlead.req('POST', `/api/submissions/${s2.json.id}/return`, { note: 'redo the plan' })).status, 200);
  const ret = await find(dmem, /MA sub two returned/);
  assert.equal(ret.major, 1); assert.equal(ret.entity_type, 'submission'); assert.equal(ret.entity_id, s2.json.id);
  assert.notEqual((await find(admin, /MA sub two returned/)).major, 1);
  ids.sub1 = s1.json.id; ids.sub2 = s2.json.id;
});

test('nothing else is major: projects, signing on, levels and the rest stay normal', async () => {
  await createProject(admin, { name: 'MA other project', department_id: DESIGN });
  assert.equal((await dmem.req('POST', `/api/projects/${designP}/sign`, { signature: SIG, signature_name: dmem.name })).status, 200);
  const majors = allMajor();
  const expected = [
    ['dlead', 'request', 'MA request one'], ['dmem', 'request', 'MA request one'],
    ['sales', 'request', 'MA request to sales'],
    ['dlead', 'problem', 'MA problem'], ['slead', 'problem', 'MA problem'],
    ['dlead', 'submission', 'MA sub one'], ['dlead', 'submission', 'MA sub two'], ['dmem', 'returned', 'MA sub two returned'],
  ];
  const who = Object.fromEntries(['admin', 'ceo', 'dlead', 'dmem', 'slead', 'sales'].map((k) => [ids[k], k]));
  const seen = majors.map((m) => [who[m.user_id], m.type, m.title]);
  for (const [w, t, title] of expected) assert.ok(seen.some(([a, b, c]) => a === w && b === t && c.includes(title)), `missing major: ${w} ${t} ${title} in ${JSON.stringify(seen)}`);
  assert.equal(majors.length, expected.length, 'exactly these are major: ' + JSON.stringify(seen));
  assert.ok(majors.every((m) => ['request', 'problem', 'submission', 'entry'].includes(m.entity_type) && Number.isInteger(m.entity_id))); // 'entry': ruling R4 (a journal entry waiting to be posted)
});

test('GET /api/notifications lists the unread major ones (newest first) with the department they belong to', async () => {
  const d = (await dlead.req('GET', '/api/notifications')).json;
  assert.ok(Array.isArray(d.major));
  assert.equal(d.major_unread, d.major.length);
  // N1: max_id is this person's newest notification id (any kind, read or not), so the app can lower its "heard" mark after ids go down
  assert.equal(d.max_id, withDb(demo.dataDir, (db) => db.prepare('SELECT MAX(id) m FROM notifications WHERE user_id=?').get(ids.dlead).m));
  const fresh = await startDemo();
  try { const c = await as(fresh, 'dmem'); assert.equal((await c.req('GET', '/api/notifications')).json.max_id, 0, 'nobody notified yet: 0'); } finally { await fresh.stop(); }
  assert.ok(d.major.length >= 2 && d.major.every((n) => n.major === 1 && !n.read)); // the request and the problem (the verified and returned submissions were cleared, R1)
  assert.deepEqual(d.major.map((n) => n.id), [...d.major.map((n) => n.id)].sort((a, b) => b - a));
  assert.ok(d.major.every((n) => n.department_id === DESIGN), JSON.stringify(d.major.map((n) => [n.link, n.department_id])));
  const s = (await slead.req('GET', '/api/notifications')).json;
  assert.equal(s.major.find((n) => /MA problem/.test(n.title)).department_id, SITE);
  // a major one that is read leaves the list; a normal one never enters it
  assert.ok(!(await admin.req('GET', '/api/notifications')).json.major.some((n) => /MA request one/.test(n.title)));
});

test('opening the item marks its major notifications read for that person only', async () => {
  const unreadMajor = async (c, re) => (await c.req('GET', '/api/notifications')).json.major.filter((n) => re.test(n.title)).length;
  assert.equal(await unreadMajor(dlead, /MA request one/), 1);
  const r = await dlead.req('POST', '/api/notifications/read', { entity_type: 'request', entity_id: ids.req1 });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.marked, 1);
  assert.equal(await unreadMajor(dlead, /MA request one/), 0);
  assert.equal(await unreadMajor(dmem, /MA request one/), 1, "the tagged designer's alert stays until she opens it");
  assert.equal(await unreadMajor(dlead, /MA problem/), 1, 'the other item is still waiting');
  const again = await dlead.req('POST', '/api/notifications/read', { entity_type: 'request', entity_id: ids.req1 });
  assert.equal(again.json.marked, 0, 'a second open changes nothing');
  for (const bad of [{ entity_type: 'project', entity_id: 1 }, { entity_type: 'request' }, { entity_type: 'request', entity_id: 'x' }]) {
    assert.equal((await dlead.req('POST', '/api/notifications/read', bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal((await dmem.req('POST', '/api/notifications/read', { entity_type: 'submission', entity_id: ids.sub2 })).json.marked, 1);
});

// ---------------------------------------------------------------- controller ruling R1: a resolved item clears its urgent alerts for everyone
const majorsFor = async (c, type, id) => (await c.req('GET', '/api/notifications')).json.major.filter((n) => n.entity_type === type && n.entity_id === id);
const newRequest = async (title, extra = {}) => { const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title, tagged_user_id: ids.dmem, ...extra }); assert.equal(r.status, 200, r.text); return r.json.id; };

test('R1: a request accepted by the tagged person clears the lead\'s alert too; the answers themselves are normal notifications', async () => {
  // req1 is still unread for the tagged designer (only the lead opened it)
  assert.equal((await majorsFor(dmem, 'request', ids.req1)).length, 1);
  assert.equal((await dlead.req('PATCH', `/api/requests/${ids.req1}`, { status: 'accepted' })).status, 200);
  assert.equal((await majorsFor(dmem, 'request', ids.req1)).length, 0, "accepted by the lead: the designer's alert goes");
  const acc = await find(slead, /^Request accepted: MA request one/); assert.ok(acc); assert.notEqual(acc.major, 1);
  const id = await newRequest('MA R1 accepted by tag');
  assert.equal((await majorsFor(dlead, 'request', id)).length, 1); assert.equal((await majorsFor(dmem, 'request', id)).length, 1);
  assert.equal((await dmem.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200);
  assert.equal((await majorsFor(dlead, 'request', id)).length, 0, 'the lead is no longer alerted about a request someone accepted');
  assert.equal((await majorsFor(dmem, 'request', id)).length, 0);
  assert.equal((await dmem.req('PATCH', `/api/requests/${id}`, { status: 'done', response: 'sent' })).status, 200);
  assert.notEqual((await find(slead, /^Request done: MA R1 accepted by tag/)).major, 1);
});

test('R1: a request declined or marked done straight away clears every alert for it', async () => {
  for (const [status, extra] of [['declined', { response: 'not ours' }], ['done', { response: 'ok' }]]) {
    const id = await newRequest(`MA R1 ${status}`);
    assert.equal((await majorsFor(dmem, 'request', id)).length, 1);
    assert.equal((await dlead.req('PATCH', `/api/requests/${id}`, { status, ...extra })).status, 200);
    for (const c of [dlead, dmem]) assert.equal((await majorsFor(c, 'request', id)).length, 0, status);
  }
});

test('R1: the coordinator accepting a request to a department without a lead clears its members\' alert (R2: they had it, not the CEO)', async () => {
  const r = await dlead.req('POST', '/api/requests', { to_department_id: salesId, title: 'MA R1 sales' });
  assert.equal((await majorsFor(sales, 'request', r.json.id)).length, 1);
  assert.equal((await majorsFor(ceo, 'request', r.json.id)).length, 0, 'the department has someone: the CEO is not alerted');
  assert.equal((await admin.req('PATCH', `/api/requests/${r.json.id}`, { status: 'accepted' })).status, 200);
  assert.equal((await majorsFor(sales, 'request', r.json.id)).length, 0);
  assert.equal((await majorsFor(admin, 'request', r.json.id)).length, 0);
});

test('R1: a resolved problem clears the alerts of both departments\' leads; reopening is not an alert', async () => {
  assert.equal((await majorsFor(dlead, 'problem', ids.prob)).length, 1);
  assert.equal((await majorsFor(slead, 'problem', ids.prob)).length, 1);
  assert.equal((await slead.req('PATCH', `/api/escalations/${ids.prob}`, { status: 'resolved', resolution: 'fixed' })).status, 200);
  assert.equal((await majorsFor(dlead, 'problem', ids.prob)).length, 0, 'resolved by the Site lead: the Design lead\'s alert goes');
  assert.equal((await majorsFor(slead, 'problem', ids.prob)).length, 0);
  assert.notEqual((await find(dmem, /^Problem resolved: MA problem/)).major, 1, 'resolving is a normal notification');
  assert.equal((await slead.req('PATCH', `/api/escalations/${ids.prob}`, { status: 'open' })).status, 200);
  assert.equal((await majorsFor(dlead, 'problem', ids.prob)).length, 0);
});

test('R1: a submission verified by the coordinator clears the lead\'s "waiting for verification" alert', async () => {
  const s = await dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'MA R1 verified', signature: SIG, signature_name: dmem.name });
  assert.equal((await majorsFor(dlead, 'submission', s.json.id)).length, 1);
  assert.equal((await admin.req('POST', `/api/submissions/${s.json.id}/verify`, {})).status, 200);
  assert.equal((await majorsFor(dlead, 'submission', s.json.id)).length, 0);
  assert.equal((await majorsFor(dmem, 'submission', s.json.id)).length, 0, 'verifying is not an alert for the submitter');
});

test('R1: a return clears the lead\'s alert but the submitter\'s new "returned" alert survives (exactly one)', async () => {
  const s = await dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'MA R1 returned', signature: SIG, signature_name: dmem.name });
  assert.equal((await majorsFor(dlead, 'submission', s.json.id)).length, 1);
  assert.equal((await admin.req('POST', `/api/submissions/${s.json.id}/return`, { note: 'add the section' })).status, 200);
  assert.equal((await majorsFor(dlead, 'submission', s.json.id)).length, 0, "the lead's alert goes");
  const mine = await majorsFor(dmem, 'submission', s.json.id);
  assert.equal(mine.length, 1, 'the submitter keeps exactly one urgent alert for it'); assert.equal(mine[0].type, 'returned');
});

test('removing a submission that was waiting clears its urgent alerts', async () => {
  const s = await dmem.req('POST', `/api/projects/${designP}/submissions`, { name: 'MA sub removed', signature: SIG, signature_name: dmem.name });
  assert.ok((await dlead.req('GET', '/api/notifications')).json.major.some((n) => n.entity_id === s.json.id && n.entity_type === 'submission'));
  assert.equal((await dmem.req('DELETE', `/api/submissions/${s.json.id}`)).status, 200);
  assert.ok(!(await dlead.req('GET', '/api/notifications')).json.major.some((n) => n.entity_id === s.json.id && n.entity_type === 'submission'));
});

test('My account: "Sound for urgent alerts" is on by default (NULL) and can be switched off and on', async () => {
  assert.equal(withDb(demo.dataDir, (db) => db.prepare('SELECT sound_alerts FROM users WHERE id=?').get(ids.dmem).sound_alerts), null);
  assert.equal((await dmem.req('GET', '/api/me')).json.user.sound_alerts, 1);
  assert.equal((await dmem.req('PATCH', '/api/me', { sound_alerts: 0 })).status, 200);
  assert.equal((await dmem.req('GET', '/api/me')).json.user.sound_alerts, 0);
  assert.equal((await dmem.req('PATCH', '/api/me', { sound_alerts: 1 })).status, 200);
  assert.equal((await dmem.req('GET', '/api/me')).json.user.sound_alerts, 1);
});

test('email: urgent alerts are emailed only when email is set up and the person has email on; normal ones follow the Setup → Email categories', async () => {
  const live = await startDemo({ testCopy: false });
  const smtp = await startFakeSmtp();
  try {
    const adm = await as(live, 'admin');
    const add = async (b) => { const r = await adm.req('POST', '/api/users', { password: 'TempUser!2026a', ...b }); assert.equal(r.status, 200, r.text); return r.json.id; };
    await add({ name: 'Mail Lead', email: 'mail.lead@mk-roots.com', role: 'lead', department_id: DESIGN });
    const quiet = await add({ name: 'Quiet Lead', email: 'quiet.lead@mk-roots.com', role: 'lead', department_id: DESIGN });
    assert.equal((await adm.req('PATCH', `/api/users/${quiet}`, { email_notify: 0 })).status, 200);
    await add({ name: 'Site Asker', email: 'site.asker@mk-roots.com', role: 'member', department_id: SITE });
    // a lead whose address is (no longer) a company address: created while partner.test was allowed, then the list is narrowed (C5)
    assert.equal((await adm.req('PATCH', '/api/settings', { email_domains: 'mk-roots.com,dentflow.local,partner.test' })).status, 200);
    await add({ name: 'Outside Lead', email: 'outside.lead@partner.test', role: 'lead', department_id: DESIGN });
    assert.equal((await adm.req('PATCH', '/api/settings', { email_domains: 'mk-roots.com,dentflow.local' })).status, 200);
    const signedIn = async (email) => { // first sign-in, own password, then a fresh session with it
      const first = new Client(live.base);
      assert.equal((await first.login(email, 'TempUser!2026a')).status, 200);
      assert.equal((await first.req('POST', '/api/me/password', { current: 'TempUser!2026a', next: 'MajorAlert!2026x' })).status, 200);
      const c = new Client(live.base); assert.equal((await c.login(email, 'MajorAlert!2026x')).status, 200); return c;
    };
    const asker = await signedIn('site.asker@mk-roots.com'), mlead = await signedIn('mail.lead@mk-roots.com');
    const to = (addr) => smtp.messages.filter((m) => new RegExp(`^To: ${addr.replace(/\./g, '\\.')}`, 'm').test(m));
    const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(50); return fn(); };

    // 1. email not set up: nothing is sent
    assert.equal((await asker.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'Before mail is set up' })).status, 200);
    await wait(800);
    assert.equal(smtp.messages.length, 0);

    // 2. set up, with only "file access" ticked in Setup → Email: the urgent alert still goes, to the lead with email on only
    assert.equal((await adm.req('PATCH', '/api/settings', { smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_from: 'DentFlow <df@mk-roots.com>', email_types: 'file_access' })).status, 200);
    const rq = await asker.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'Urgent mail check' });
    assert.equal(rq.status, 200, rq.text);
    assert.ok(await until(() => to('mail.lead@mk-roots.com').length === 1), 'the lead with email on got the urgent alert');
    const msg = to('mail.lead@mk-roots.com')[0];
    assert.match(msg, /^Subject: /m);
    const subject = Buffer.from(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m.exec(msg)[1], 'base64').toString('utf8');
    assert.equal(subject, 'Roots · Urgent: Request from Site Engineers: Urgent mail check');
    assert.ok(decodeBody(msg).includes('Urgent mail check'));
    await wait(600);
    assert.equal(to('quiet.lead@mk-roots.com').length, 0, 'email off: no email');
    assert.equal(withDb(live.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications n JOIN users u ON u.id=n.user_id WHERE u.email='outside.lead@partner.test' AND n.title LIKE '%Urgent mail check'`).get().n), 0,
      'ruling F25: the outside lead cannot sign in, so they are not counted as a lead and get nothing in the app');
    assert.equal(smtp.messages.filter((m) => /partner\.test/.test(m)).length, 0, 'an address outside the company domains gets no urgent email');
    assert.equal(smtp.messages.length, 1, 'one email in all (demo @dentflow.local people and the coordinator get none)');

    // 3. a normal notification (the request was accepted) is not emailed while its category is off
    assert.equal((await mlead.req('PATCH', `/api/requests/${rq.json.id}`, { status: 'accepted' })).status, 200);
    await wait(800);
    assert.equal(to('site.asker@mk-roots.com').length, 0, 'normal notification, category off: no email');

    // 4. with the Requests category ticked, normal request notifications are emailed as before (1.1 behaviour kept)
    assert.equal((await adm.req('PATCH', '/api/settings', { email_types: 'requests' })).status, 200);
    assert.equal((await mlead.req('PATCH', `/api/requests/${rq.json.id}`, { status: 'done', response: 'ok' })).status, 200);
    assert.ok(await until(() => to('site.asker@mk-roots.com').length === 1));
    const plain = to('site.asker@mk-roots.com')[0];
    assert.doesNotMatch(Buffer.from(/^Subject: =\?UTF-8\?B\?([^?]+)\?=/m.exec(plain)[1], 'base64').toString('utf8'), /^Roots · Urgent:/);
    assert.deepEqual(live.errors(), []);
  } finally { await smtp.close(); await live.stop(); }
});

// Ruling F21 (final review): only 1.2 reads urgent alerts when their item is dealt with (R1). Work handled while 1.2 was not running (a day on
// 1.1 after a rollback) left them unread, so they came back as red banners. Every start now reads the urgent alerts whose item no longer
// waits, and touches nothing else; a second start changes nothing.
test('F21: every start reads the urgent alerts of items dealt with while 1.2 was not running (idempotent)', async () => {
  const { mkdtempSync, rmSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-f21-'));
  let d;
  try {
    d = await startDemo({ dataDir });
    const [a, sl, dl, dm] = [await as(d, 'admin'), await as(d, 'slead'), await as(d, 'dlead'), await as(d, 'dmem')];
    const p = (await createProject(a, { name: 'F21 project', department_id: DESIGN })).json.id;
    const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json.id; };
    const it = {
      reqDone: ok(await sl.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'F21 accepted on 1.1', urgency: 4 })),
      reqOpen: ok(await sl.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'F21 still open', urgency: 4 })),
      probDone: ok(await dm.req('POST', '/api/escalations', { project_id: p, title: 'F21 problem resolved on 1.1', urgency: 4 })),
      probOpen: ok(await dm.req('POST', '/api/escalations', { project_id: p, title: 'F21 problem still open', urgency: 4 })),
      subDone: ok(await dm.req('POST', `/api/projects/${p}/submissions`, { name: 'F21 verified on 1.1', signature: SIG, signature_name: dm.name })),
      subWaiting: ok(await dm.req('POST', `/api/projects/${p}/submissions`, { name: 'F21 still waiting', signature: SIG, signature_name: dm.name })),
      subReturned: ok(await dm.req('POST', `/api/projects/${p}/submissions`, { name: 'F21 still returned', signature: SIG, signature_name: dm.name })),
      subRemoved: ok(await dm.req('POST', `/api/projects/${p}/submissions`, { name: 'F21 returned, then removed on 1.1', signature: SIG, signature_name: dm.name })),
    };
    for (const s of [it.subReturned, it.subRemoved]) assert.equal((await dl.req('POST', `/api/submissions/${s}/return`, { note: 'F21 redo' })).status, 200);
    // two journal entries waiting to be posted (the demo's own drafts), each with the urgent alert entryWaiting() writes
    const drafts = withDb(dataDir, (db) => db.prepare(`SELECT id FROM acc_entries WHERE status='draft' AND return_note='' ORDER BY id LIMIT 2`).all().map((r) => r.id));
    assert.equal(drafts.length, 2);
    const adminId = await me(a);
    withDb(dataDir, (db) => { for (const e of drafts) db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,0,?,1,'entry',?)`).run(adminId, 'entry', `Journal entry #${e} awaiting verification`, '', '#/finance/journal', new Date().toISOString(), e); });
    await d.stop(); d = null;

    // a day on 1.1: it changes the items and never the notifications
    withDb(dataDir, (db) => {
      db.prepare(`UPDATE requests SET status='accepted', accepted_by=resolved_by WHERE id=?`).run(it.reqDone);
      db.prepare(`UPDATE escalations SET status='resolved' WHERE id=?`).run(it.probDone);
      db.prepare(`UPDATE submissions SET status='verified' WHERE id=?`).run(it.subDone);
      db.prepare(`DELETE FROM submissions WHERE id=?`).run(it.subRemoved);
      db.prepare(`UPDATE acc_entries SET status='posted' WHERE id=?`).run(drafts[0]);
    });
    const unread = (t, id) => withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=0 AND major=1 AND entity_type=? AND entity_id=?`).get(t, id).n);
    const total = () => withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n, SUM(read) r FROM notifications`).get());
    for (const [t, id] of [['request', it.reqDone], ['problem', it.probDone], ['submission', it.subDone], ['submission', it.subRemoved], ['entry', drafts[0]]]) assert.ok(unread(t, id) > 0, `fixture: ${t} ${id} still alerts`);

    d = await startDemo({ dataDir });
    for (const [t, id] of [['request', it.reqDone], ['problem', it.probDone], ['submission', it.subDone], ['submission', it.subRemoved], ['entry', drafts[0]]]) assert.equal(unread(t, id), 0, `${t} ${id} was dealt with: no urgent alert left`);
    for (const [t, id] of [['request', it.reqOpen], ['problem', it.probOpen], ['submission', it.subWaiting], ['submission', it.subReturned], ['entry', drafts[1]]]) assert.ok(unread(t, id) > 0, `${t} ${id} still waits: its urgent alert stays`);
    assert.equal(withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE major=1 AND read=1 AND read_at IS NULL`).get().n), 0, 'every row read here has its read_at');
    const n1 = total();
    await d.stop(); d = await startDemo({ dataDir });
    assert.deepEqual(total(), n1, 'a second start changes nothing');
    const lead = await as(d, 'dlead');
    const major = (await lead.req('GET', '/api/notifications')).json.major;
    assert.ok(!major.some((n) => (n.entity_type === 'request' && n.entity_id === it.reqDone) || (n.entity_type === 'problem' && n.entity_id === it.probDone) || (n.entity_type === 'submission' && n.entity_id === it.subDone)), 'the lead\'s banner no longer lists handled work');
    assert.ok(major.some((n) => n.entity_type === 'request' && n.entity_id === it.reqOpen), 'and still lists what waits');
    assert.deepEqual(d.errors(), []);
  } finally { if (d) await d.stop(); rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
