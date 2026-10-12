// Acceptance round 1, C4 (Task A3): the hourly clean-up sweep and the 12 h urgent reminder for unanswered requests.
// The sweep (SWEEP_MS, here 150 ms) deletes ONLY: notifications read more than 24 h ago, notifications over the 300-per-person cap
// (oldest read first, then oldest unread), expired sessions and sign-in records older than 180 days. Every other table keeps exactly
// the rows it had. Notifications are deleted only once the backup-gated one-time clean-up has run, or on a database 1.2 created
// (fix I2). Requests still open 12 h after they were sent (or reopened) get ONE major reminder to the receiving lead(s), the tagged
// person and the coordinator; reopening alerts the receiving department again and starts a new 12 h clock.
// Timestamps are written straight into the temp database (tests/helpers/db.mjs). Fixtures and their "before" counts are taken in ONE
// write transaction (BEGIN IMMEDIATE), so a sweep sees all of a fixture or none of it, and never runs between it and its counts (fix I1).
// Run: node --test tests/api/sweep-reminders.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const DESIGN = 1, SITE = 2;
const SWEEP_MS = 150;
const H = 3600e3, DAY = 24 * H;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = () => wait(SWEEP_MS * 8); // long enough for several sweeps
let demo, admin, ceo, dlead, dmem, slead, ids = {}, salesId;

// exact row counts of every table in the database
const countsIn = (d) => Object.fromEntries(d.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()
  .map(({ name }) => [name, d.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n]));
const dbOf = (dir) => (fn) => withDb(dir, fn);
const db = (fn) => withDb(demo.dataDir, fn);
const counts = () => db(countsIn);
// fn(d) writes a fixture; the counts are taken after it, in the same write transaction
const fixtureIn = (dir, fn) => withDb(dir, (d) => {
  d.exec('BEGIN IMMEDIATE');
  try { const fx = fn(d); const before = countsIn(d); d.exec('COMMIT'); return { fx, before }; } catch (e) { d.exec('ROLLBACK'); throw e; }
});
const fixture = (fn) => fixtureIn(demo.dataDir, fn);
async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for: ${what}`); await wait(40); }
}
const addNotif = (d, uid, o = {}) => Number(d.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,read_at) VALUES (?,?,?,?,?,?,?,?)`)
  .run(uid, 'test', o.title || 'Fixture', '', '', o.read ? 1 : 0, o.created_at || iso(0), o.read_at ?? null).lastInsertRowid);
const addSession = (d, token, uid, expires) => d.prepare(`INSERT INTO sessions (token,user_id,expires_at,created_at,ip,device,last_seen) VALUES (?,?,?,?,?,?,?)`).run(token, uid, expires, iso(DAY), '', '', iso(DAY));
const addLogin = (d, uid, at) => Number(d.prepare(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`).run(uid, 'fixture@dentflow.local', 'login', '', '', at).lastInsertRowid);
const has = (d, t, col, v) => !!d.prepare(`SELECT 1 FROM ${t} WHERE ${col}=?`).get(v);
const reminders = (rid) => db((d) => d.prepare(`SELECT user_id, major, read, entity_type, entity_id, title FROM notifications WHERE type='request' AND entity_type='request' AND entity_id=? AND title LIKE 'No answer for 12 hours:%' ORDER BY user_id, id`).all(rid));
const reqRow = (rid) => db((d) => ({ ...d.prepare(`SELECT * FROM requests WHERE id=?`).get(rid) }));
const setReq = (rid, col, v) => db((d) => d.prepare(`UPDATE requests SET ${col}=? WHERE id=?`).run(v, rid));
const setting = (dir, k) => withDb(dir, (d) => (d.prepare(`SELECT value FROM settings WHERE key=?`).get(k) || {}).value);

// servers a test starts on its own folder are stopped and removed in that test's finally
const started = [];
const startOne = async (o) => { const d = await startDemo(o); started.push(d); return d; };
const stopAll = async () => { const list = started.splice(0); await Promise.allSettled(list.map((d) => d.stop())); };

before(async () => {
  demo = await startDemo({ env: { SWEEP_MS: String(SWEEP_MS) } });
  [admin, ceo, dlead, dmem, slead] = [await as(demo, 'admin'), await as(demo, 'ceo'), await as(demo, 'dlead'), await as(demo, 'dmem'), await as(demo, 'slead')];
  for (const [k, c] of Object.entries({ admin, ceo, dlead, dmem, slead })) ids[k] = (await c.req('GET', '/api/me')).json.user.id;
  salesId = (await admin.req('GET', '/api/me')).json.all_departments.find((d) => d.key === 'sales').id;
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('the sweep deletes read notifications older than 24 h, expired sessions and sign-ins older than 180 days, and NOTHING else', async () => {
  assert.ok(setting(demo.dataDir, 'created_by_1_2'), 'a demo database is marked as made by 1.2, so it is swept straight away');
  const { fx, before } = fixture((d) => {
    const o = {};
    o.oldRead = addNotif(d, ids.dmem, { read: 1, read_at: iso(25 * H), created_at: iso(30 * DAY), title: 'read 25 h ago' });
    o.newRead = addNotif(d, ids.dmem, { read: 1, read_at: iso(23 * H), created_at: iso(30 * DAY), title: 'read 23 h ago' });
    o.oldUnread = addNotif(d, ids.dmem, { read: 0, created_at: iso(400 * DAY), title: 'unread for 400 days' });
    o.readNoStamp = addNotif(d, ids.dmem, { read: 1, read_at: null, created_at: iso(400 * DAY), title: 'read, no read_at (1.1)' });
    // malformed times are never "older than" anything (M1)
    o.blankReadAt = addNotif(d, ids.dmem, { read: 1, read_at: '', created_at: iso(400 * DAY), title: 'read_at blank' });
    o.oddReadAt = addNotif(d, ids.dmem, { read: 1, read_at: 'garbage', created_at: iso(400 * DAY), title: 'read_at odd' });
    addSession(d, 'sweep-expired', ids.dmem, iso(H));
    addSession(d, 'sweep-valid', ids.dmem, iso(-H));
    addSession(d, 'sweep-blank', ids.dmem, '');
    addSession(d, 'sweep-odd', ids.dmem, 'garbage');
    o.oldLogin = addLogin(d, ids.dmem, iso(181 * DAY));
    o.keptLogin = addLogin(d, ids.dmem, iso(179 * DAY));
    o.blankLogin = addLogin(d, ids.dmem, '');
    o.oddLogin = addLogin(d, ids.dmem, 'garbage');
    // very old records everywhere else: age never deletes them
    d.prepare(`INSERT INTO activity (user_id,action,entity_type,detail,created_at) VALUES (?,?,?,?,?)`).run(ids.dmem, 'test_old', 'test', 'ancient', iso(900 * DAY));
    d.prepare(`INSERT INTO requests (from_department_id,to_department_id,title,status,created_by,created_at,resolved_by,resolved_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(SITE, DESIGN, 'Ancient finished request', 'done', ids.slead, iso(900 * DAY), ids.dlead, iso(899 * DAY));
    d.prepare(`INSERT INTO escalations (department_id,title,status,created_by,created_at) VALUES (?,?,?,?,?)`).run(DESIGN, 'Ancient problem', 'resolved', ids.dlead, iso(900 * DAY));
    return o;
  });
  await until(() => db((d) => !has(d, 'notifications', 'id', fx.oldRead) && !has(d, 'sessions', 'token', 'sweep-expired') && !has(d, 'logins', 'id', fx.oldLogin)), 'the three old rows are deleted');
  await quiet();
  const exp = { ...before, notifications: before.notifications - 1, sessions: before.sessions - 1, logins: before.logins - 1 };
  assert.deepEqual(counts(), exp, 'every table: only one notification, one session and one sign-in record went');
  db((d) => {
    for (const k of ['newRead', 'oldUnread', 'readNoStamp', 'blankReadAt', 'oddReadAt']) assert.ok(has(d, 'notifications', 'id', fx[k]), k + ' is kept');
    for (const t of ['sweep-valid', 'sweep-blank', 'sweep-odd']) assert.ok(has(d, 'sessions', 'token', t), t + ' is kept');
    for (const k of ['keptLogin', 'blankLogin', 'oddLogin']) assert.ok(has(d, 'logins', 'id', fx[k]), k + ' is kept');
    assert.ok(d.prepare(`SELECT read_at FROM notifications WHERE id=?`).get(fx.readNoStamp).read_at, 'a read row without read_at gets one, so it ages from now');
    assert.equal(d.prepare(`SELECT read_at FROM notifications WHERE id=?`).get(fx.blankReadAt).read_at, '', 'a blank read_at is left alone');
  });
});

test('marking read records read_at on every path (one, all, the item opened, the item handled, the first password change)', async () => {
  const stamped = (id) => db((d) => d.prepare(`SELECT read, read_at FROM notifications WHERE id=?`).get(id));
  const [one, two, three] = db((d) => [addNotif(d, ids.dmem, { title: 'mark one' }), addNotif(d, ids.dmem, { title: 'mark all' }), addNotif(d, ids.dmem, { title: 'mark all 2' })]);
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: [one] })).status, 200);
  assert.equal(stamped(one).read, 1); assert.ok(stamped(one).read_at, 'ids');
  const firstStamp = stamped(one).read_at;
  await wait(20);
  assert.equal((await dmem.req('POST', '/api/notifications/read', { all: true })).status, 200);
  assert.ok(stamped(two).read_at && stamped(three).read_at, 'all');
  assert.equal(stamped(one).read_at, firstStamp, 'marking everything read again does not make old read rows younger');
  // the item opened (C7) and the item handled (R1 clearMajor)
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A3 read_at request', tagged_user_id: ids.dmem });
  assert.equal(r.status, 200, r.text);
  assert.equal((await dmem.req('POST', '/api/notifications/read', { entity_type: 'request', entity_id: r.json.id })).status, 200);
  const majorOf = (uid) => db((d) => d.prepare(`SELECT read, read_at FROM notifications WHERE user_id=? AND major=1 AND entity_type='request' AND entity_id=?`).get(uid, r.json.id));
  assert.equal(majorOf(ids.dmem).read, 1); assert.ok(majorOf(ids.dmem).read_at, 'entity opened');
  assert.equal((await dlead.req('PATCH', `/api/requests/${r.json.id}`, { status: 'accepted' })).status, 200);
  assert.equal(majorOf(ids.dlead).read, 1); assert.ok(majorOf(ids.dlead).read_at, 'item handled');
  // the first password change marks what arrived before the first sign-in as read
  const email = `a3.first.${Date.now().toString(36)}@dentflow.local`, temp = 'TempUser!2026a';
  const made = await admin.req('POST', '/api/users', { name: 'A3 First Sign-in', email, role: 'member', department_id: DESIGN, password: temp });
  assert.equal(made.status, 200, made.text);
  const waiting = db((d) => [addNotif(d, made.json.id, { title: 'before first sign-in 1' }), addNotif(d, made.json.id, { title: 'before first sign-in 2' })]);
  const fresh = new Client(demo.base);
  assert.equal((await fresh.login(email, temp)).status, 200);
  assert.equal((await fresh.req('POST', '/api/me/password', { current: temp, next: 'TestUser!2026b' })).status, 200);
  for (const id of waiting) { assert.equal(stamped(id).read, 1); assert.ok(stamped(id).read_at, 'first password change'); }
});

test('the 300-per-person cap removes the oldest READ notifications first, then the oldest unread, for that person only', async () => {
  const sales = await newUser(demo, admin, { role: 'member', department_id: salesId });
  const other = await newUser(demo, admin, { role: 'member', department_id: salesId });
  const { fx, before } = fixture((d) => {
    const o = { read: [], oldestUnread: [] };
    // 5 read rows, recent (created 1 h ago, read 1 h ago): not old enough to age out, but the cap takes them first
    for (let i = 0; i < 5; i++) o.read.push(addNotif(d, sales.id, { read: 1, read_at: iso(H), created_at: iso(H - i * 1000), title: 'cap read ' + i }));
    const have = d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(sales.id).n;
    // unread rows so the person ends at 310: the 5 oldest unread (days old) must go after the 5 read ones
    const nUnread = 310 - have;
    for (let i = 0; i < nUnread; i++) {
      const id = addNotif(d, sales.id, { read: 0, created_at: iso((nUnread - i) * 60e3 + (i < 5 ? 10 * DAY : 0)), title: 'cap unread ' + i });
      if (i < 5) o.oldestUnread.push(id);
    }
    // someone else at exactly 300 keeps every row
    const otherHave = d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(other.id).n;
    for (let i = 0; i < 300 - otherHave; i++) addNotif(d, other.id, { read: 1, read_at: iso(H), created_at: iso(30 * DAY), title: 'other ' + i });
    // what the rule says must go, read inside the same transaction: order by (unread last), created_at, id; drop the first N-300
    const all = d.prepare(`SELECT id, read, created_at FROM notifications WHERE user_id=?`).all(sales.id);
    o.total = all.length;
    const order = [...all].sort((a, b) => (a.read ? 0 : 1) - (b.read ? 0 : 1) || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) || a.id - b.id);
    o.expectGone = order.slice(0, all.length - 300).map((r) => r.id).sort((a, b) => a - b);
    return o;
  });
  assert.equal(fx.total, 310);
  assert.deepEqual(fx.expectGone, [...fx.read, ...fx.oldestUnread].sort((a, b) => a - b), 'the fixture is what the test means');
  const rowsOf = (uid) => db((d) => d.prepare(`SELECT id FROM notifications WHERE user_id=?`).all(uid));
  await until(() => rowsOf(sales.id).length === 300, 'the person is trimmed to 300');
  await quiet();
  const left = new Set(rowsOf(sales.id).map((r) => r.id));
  assert.equal(left.size, 300);
  for (const id of fx.expectGone) assert.ok(!left.has(id), `row ${id} is gone`);
  assert.equal(rowsOf(other.id).length, 300, 'exactly 300 is not over the cap');
  assert.deepEqual(counts(), { ...before, notifications: before.notifications - 10 }, 'only those 10 notifications went; every other table is unchanged');
});

// Ruling F20 (final review): the cap never deletes an unread urgent (major) notification. Its item is still waiting (R1 reads it once the item
// is dealt with), so the red banner, the sound and the menu count stay; the oldest everyday notifications go instead.
test('F20: the cap never removes an unread urgent alert, however old; the oldest everyday ones go in its place', async () => {
  const sales = await newUser(demo, admin, { role: 'member', department_id: salesId });
  const { fx, before } = fixture((d) => {
    const o = { fill: [] };
    o.urgent = Number(d.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,0,?,1,'request',?)`)
      .run(sales.id, 'request', 'F20 old urgent', '', `#/dept/${salesId}/requests`, iso(20 * DAY), 990001).lastInsertRowid);
    o.readUrgent = Number(d.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,read_at,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,1,?,?,1,'request',?)`)
      .run(sales.id, 'request', 'F20 read urgent', '', `#/dept/${salesId}/requests`, iso(H), iso(19 * DAY), 990002).lastInsertRowid);
    const have = d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(sales.id).n;
    for (let i = 0; i < 302 - have; i++) o.fill.push(addNotif(d, sales.id, { read: 0, created_at: iso(DAY - i * 1000), title: 'F20 fill ' + i }));
    o.total = d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(sales.id).n;
    return o;
  });
  assert.equal(fx.total, 302);
  const rowsOf = (uid) => db((d) => d.prepare(`SELECT id FROM notifications WHERE user_id=?`).all(uid));
  await until(() => rowsOf(sales.id).length === 300, 'the person is trimmed to 300');
  await quiet();
  const left = new Set(rowsOf(sales.id).map((r) => r.id));
  assert.equal(left.size, 300);
  assert.ok(left.has(fx.urgent), 'the unread urgent alert stays, though it is the oldest row');
  assert.ok(!left.has(fx.readUrgent), 'a READ urgent row is an ordinary read row: it goes first');
  assert.ok(!left.has(fx.fill[0]), 'then the oldest everyday unread one');
  assert.deepEqual(counts(), { ...before, notifications: before.notifications - 2 });
});

test('an open request gets no reminder before 12 h, one urgent reminder at 12 h (lead, tagged person, coordinator), and never a second', async () => {
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A3 unanswered', tagged_user_id: ids.dmem });
  assert.equal(r.status, 200, r.text);
  const rid = r.json.id;
  setReq(rid, 'created_at', iso(11.9 * H));
  await quiet();
  assert.deepEqual(reminders(rid), [], 'not before 12 h');
  assert.equal(reqRow(rid).reminded_at, null);
  setReq(rid, 'created_at', iso(12 * H + 60e3));
  await until(() => reqRow(rid).reminded_at, 'the reminder is sent');
  const sent = reminders(rid);
  assert.deepEqual(sent.map((n) => n.user_id), [ids.admin, ids.dlead, ids.dmem].sort((a, b) => a - b), 'the coordinator, the receiving lead and the tagged person; not the CEO');
  for (const n of sent) { assert.equal(n.major, 1); assert.equal(n.read, 0); assert.equal(n.entity_id, rid); }
  // the reminder replaces the earlier urgent alert for this request: one urgent banner row per person
  for (const uid of [ids.dlead, ids.dmem]) assert.equal(db((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND major=1 AND read=0 AND entity_type='request' AND entity_id=?`).get(uid, rid).n), 1);
  const c = counts();
  await quiet();
  assert.deepEqual(reminders(rid), sent, 'never repeated');
  assert.deepEqual(counts(), c, 'nothing else written or deleted');
  ids.unanswered = rid;
});

test('reopening a request alerts the receiving department again and starts a new 12 h clock', async () => {
  const rid = ids.unanswered;
  assert.equal((await dlead.req('PATCH', `/api/requests/${rid}`, { status: 'accepted' })).status, 200);
  const majorBefore = db((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE major=1 AND entity_type='request' AND entity_id=?`).get(rid).n);
  assert.equal((await admin.req('PATCH', `/api/requests/${rid}`, { status: 'open' })).status, 200);
  const row = reqRow(rid);
  assert.equal(row.status, 'open'); assert.equal(row.reminded_at, null, 'reopen clears the reminder'); assert.ok(row.reopened_at, 'and stamps the new clock');
  const alerts = db((d) => d.prepare(`SELECT user_id, read FROM notifications WHERE major=1 AND entity_type='request' AND entity_id=? ORDER BY id DESC LIMIT 2`).all(rid));
  assert.equal(db((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE major=1 AND entity_type='request' AND entity_id=?`).get(rid).n), majorBefore + 2, 'the receiving lead and the tagged person get an urgent alert');
  assert.deepEqual(alerts.map((a) => a.user_id).sort((a, b) => a - b), [ids.dlead, ids.dmem].sort((a, b) => a - b));
  assert.ok(alerts.every((a) => a.read === 0));
  // the original sending date is long past 12 h, but the clock restarted at the reopen
  await quiet();
  assert.equal(reminders(rid).length, 3, 'no new reminder right after reopening');
  setReq(rid, 'reopened_at', iso(12 * H + 60e3));
  await until(() => reqRow(rid).reminded_at, 'the second reminder is sent');
  assert.equal(reminders(rid).length, 6, 'one more reminder each for the new open period');
  await quiet();
  assert.equal(reminders(rid).length, 6, 'and not repeated');
});

test('a request reopened by 1.1 (status open, resolved_at = the reopen time, an older reminded_at) gets a new clock from that time', async () => {
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A3 reopened in 1.1' });
  const rid = r.json.id;
  // what the database looks like after 1.2 reminded it and 1.1 later reopened it: 1.1 writes resolved_at=now on any change, and no reopened_at
  db((d) => d.prepare(`UPDATE requests SET created_at=?, reminded_at=?, resolved_at=? WHERE id=?`).run(iso(5 * DAY), iso(4 * DAY), iso(H), rid));
  await quiet();
  assert.equal(reminders(rid).length, 0, 'reopened 1 h ago: not yet');
  setReq(rid, 'resolved_at', iso(13 * H));
  await until(() => reminders(rid).length > 0, 'reminded 12 h after the 1.1 reopen');
  assert.deepEqual(reminders(rid).map((n) => n.user_id), [ids.admin, ids.dlead].sort((a, b) => a - b));
});

test('accepted, declined and done requests are never reminded, however old', async () => {
  const made = [];
  for (const [status, extra] of [['accepted', {}], ['declined', { response: 'not ours' }], ['done', {}]]) {
    const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A3 answered ' + status, tagged_user_id: ids.dmem });
    assert.equal((await dlead.req('PATCH', `/api/requests/${r.json.id}`, { status, ...extra })).status, 200);
    made.push(r.json.id);
  }
  for (const rid of made) setReq(rid, 'created_at', iso(40 * DAY));
  const c = counts();
  await quiet();
  for (const rid of made) { assert.deepEqual(reminders(rid), [], 'no reminder'); assert.equal(reqRow(rid).reminded_at, null); }
  assert.deepEqual(counts(), c);
});

test('a request to a department with no lead and nobody tagged reminds its members (ruling R2) and the coordinator, not the CEO', async () => {
  const r = await dlead.req('POST', '/api/requests', { to_department_id: salesId, title: 'A3 to sales' });
  const rid = r.json.id;
  setReq(rid, 'created_at', iso(13 * H));
  await until(() => reminders(rid).length > 0, 'reminded');
  const who = reminders(rid).map((n) => n.user_id);
  const salesPeople = db((d) => d.prepare(`SELECT id FROM users WHERE active=1 AND department_id=?`).all(salesId).map((x) => x.id));
  assert.ok(salesPeople.length >= 1);
  assert.deepEqual([...who].sort((a, b) => a - b), [ids.admin, ...salesPeople].sort((a, b) => a - b), 'every Sales member and the coordinator');
  assert.ok(!who.includes(ids.ceo), 'the department has people: the CEO is not reminded');
  assert.ok(reminders(rid).every((n) => n.major === 1));
});

test('a tagged person who has moved to another department is no longer reminded or alerted about the request (M2)', async () => {
  const mover = await newUser(demo, admin, { role: 'member', department_id: DESIGN });
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'A3 tagged then moved', tagged_user_id: mover.id });
  assert.equal(r.status, 200, r.text);
  const moved = await admin.req('PATCH', `/api/users/${mover.id}`, { department_id: SITE });
  assert.equal(moved.status, 200, moved.text);
  setReq(r.json.id, 'created_at', iso(13 * H));
  await until(() => reminders(r.json.id).length > 0, 'reminded');
  assert.deepEqual(reminders(r.json.id).map((n) => n.user_id), [ids.admin, ids.dlead].sort((a, b) => a - b), 'the lead and the coordinator only');
  // and a reopen does not alert them either
  assert.equal((await dlead.req('PATCH', `/api/requests/${r.json.id}`, { status: 'accepted' })).status, 200);
  assert.equal((await admin.req('PATCH', `/api/requests/${r.json.id}`, { status: 'open' })).status, 200);
  assert.equal(db((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND entity_type='request' AND entity_id=? AND title LIKE 'Request reopened:%'`).get(mover.id, r.json.id).n), 0);
});

test('a database upgraded from 1.1 keeps every notification until the backup-gated one-time clean-up has run; sessions and sign-ins are tidied meanwhile (I2)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dentflow-sweep-gate-'));
  const ldb = dbOf(dir);
  try {
    const d0 = await startOne({ dataDir: dir }); await d0.stop();
    assert.ok(setting(dir, 'created_by_1_2'), 'made by 1.2 (demo)');
    // make it look like a 1.1 database upgraded to 1.2: neither marker; read rows with no read_at; one person far over the cap
    const { fx, before } = fixtureIn(dir, (d) => {
      d.prepare(`DELETE FROM settings WHERE key IN ('created_by_1_2','cleanup_read_notifications_v12')`).run();
      const uid = (email) => d.prepare(`SELECT id FROM users WHERE email=?`).get(email).id;
      const o = { dmem: uid('designer@dentflow.local'), sales: uid('sales@dentflow.local') };
      o.oldRead = addNotif(d, o.dmem, { read: 1, read_at: iso(25 * H), created_at: iso(30 * DAY), title: '1.1-era read, stamped long ago' });
      for (let i = 0; i < 5; i++) addNotif(d, o.dmem, { read: 1, read_at: null, created_at: iso(60 * DAY), title: '1.1-era read ' + i });
      for (let i = 0; i < 320; i++) addNotif(d, o.sales, { read: 0, created_at: iso(DAY + i * 1000), title: '1.1-era unread ' + i });
      o.salesTotal = d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(o.sales).n;
      addSession(d, 'gate-expired', o.dmem, iso(H));
      o.oldLogin = addLogin(d, o.dmem, iso(200 * DAY));
      return o;
    });
    assert.ok(fx.salesTotal > 300);
    const d1 = await startOne({ dataDir: dir, env: { SWEEP_MS: String(SWEEP_MS) } });
    assert.ok(d1.logs.some((l) => l.includes('One-time clean-up waiting for the go-live backup')), d1.logs.join('\n'));
    await until(() => ldb((d) => !has(d, 'sessions', 'token', 'gate-expired') && !has(d, 'logins', 'id', fx.oldLogin)), 'the expired session and the old sign-in are deleted');
    await quiet();
    assert.equal(ldb((d) => d.prepare(`SELECT COUNT(*) n FROM notifications`).get().n), before.notifications, 'not one notification deleted without the go-live backup');
    assert.ok(ldb((d) => has(d, 'notifications', 'id', fx.oldRead)), 'not even one read 25 h ago');
    assert.equal(ldb((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(fx.sales).n), fx.salesTotal, 'nor over the cap');
    assert.equal(ldb((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1 AND read_at IS NULL`).get().n), 0, 'read rows were given a read_at (no deletion)');
    assert.equal(setting(dir, 'created_by_1_2'), undefined, 'an upgraded database is never marked as made by 1.2');
    await d1.stop();
    assert.deepEqual(d1.errors(), []);

    // the owner's verified backup: the one-time clean-up runs at the next start, and from then on the sweep tidies notifications too
    writeFileSync(join(dir, 'verified-backup-before-1.2.txt'), 'x');
    const readBefore = ldb((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1`).get().n);
    const d2 = await startOne({ dataDir: dir, env: { SWEEP_MS: String(SWEEP_MS) } });
    assert.ok(d2.logs.some((l) => l.includes(`One-time clean-up: ${readBefore} read notifications removed (unread kept)`)), d2.logs.join('\n'));
    assert.ok(setting(dir, 'cleanup_read_notifications_v12'));
    await until(() => ldb((d) => d.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=?`).get(fx.sales).n) === 300, 'the cap applies now');
    const late = ldb((d) => addNotif(d, fx.dmem, { read: 1, read_at: iso(25 * H), title: 'read 25 h ago, after go-live' }));
    await until(() => ldb((d) => !has(d, 'notifications', 'id', late)), 'the 24 h rule applies now');
    await d2.stop();
    assert.deepEqual(d2.errors(), []);
  } finally { await stopAll(); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('a truly new data folder is marked as made by 1.2, with and without --demo, so it is swept from the start (N1 c)', async () => {
  const dirs = [mkdtempSync(join(tmpdir(), 'dentflow-sweep-new-')), mkdtempSync(join(tmpdir(), 'dentflow-sweep-new-demo-'))];
  try {
    const plain = await startOne({ dataDir: dirs[0], args: [] }); await plain.stop();
    const demoNew = await startOne({ dataDir: dirs[1], args: ['--demo'] }); await demoNew.stop();
    for (const dir of dirs) {
      assert.ok(setting(dir, 'created_by_1_2'), dir);
      assert.equal(setting(dir, 'cleanup_read_notifications_v12'), undefined, 'the Task 22 one-time clean-up keeps its own flag and gate');
    }
  } finally { await stopAll(); for (const dir of dirs) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('a database file that already existed, with no people and no projects, never gets the marker: started normally or with --demo (N1 a, b)', async () => {
  const dirs = [mkdtempSync(join(tmpdir(), 'dentflow-sweep-old-')), mkdtempSync(join(tmpdir(), 'dentflow-sweep-old-demo-'))];
  // an existing dentflow.db that holds no users and no projects (only a settings row), written before any server starts
  const existing = (dir) => { const d = new DatabaseSync(join(dir, 'dentflow.db')); try { d.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings VALUES ('existing','1');`); } finally { d.close(); } };
  try {
    dirs.forEach(existing);
    // (a) started normally: the first account is created, but the database is not new, so no marker; then (b) the same database with --demo
    const a = await startOne({ dataDir: dirs[0], args: [] }); await a.stop();
    assert.ok(withDb(dirs[0], (d) => d.prepare(`SELECT COUNT(*) n FROM users`).get().n) >= 1, 'the first account was made');
    assert.equal(setting(dirs[0], 'created_by_1_2'), undefined, '(a) no marker');
    const b = await startOne({ dataDir: dirs[0], args: ['--demo'] }); await b.stop();
    assert.ok(withDb(dirs[0], (d) => d.prepare(`SELECT COUNT(*) n FROM projects`).get().n) > 0, 'the demo seed ran');
    assert.equal(setting(dirs[0], 'created_by_1_2'), undefined, '(b) no marker after the demo seed');
    // (b) an existing empty database started straight away with --demo
    const b2 = await startOne({ dataDir: dirs[1], args: ['--demo'] }); await b2.stop();
    assert.ok(withDb(dirs[1], (d) => d.prepare(`SELECT COUNT(*) n FROM projects`).get().n) > 0, 'the demo seed ran');
    assert.equal(setting(dirs[1], 'created_by_1_2'), undefined, '(b) no marker');
    assert.deepEqual([a, b, b2].flatMap((s) => s.errors()), []);
  } finally { await stopAll(); for (const dir of dirs) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('rows read without read_at get one at the next start, before any sweep (every-start backfill)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dentflow-sweep-backfill-'));
  const ldb = dbOf(dir);
  try {
    const d0 = await startOne({ dataDir: dir }); await d0.stop();
    const made = ldb((d) => {
      const uid = d.prepare(`SELECT id FROM users WHERE email='designer@dentflow.local'`).get().id;
      return { read: [addNotif(d, uid, { read: 1, title: 'read by 1.1 a' }), addNotif(d, uid, { read: 1, title: 'read by 1.1 b' })], unread: addNotif(d, uid, { read: 0, title: 'unread' }) };
    });
    const t0 = new Date().toISOString();
    const d1 = await startOne({ dataDir: dir }); // default SWEEP_MS: one hour, so no sweep runs during this test
    for (const id of made.read) { const at = ldb((d) => d.prepare(`SELECT read_at FROM notifications WHERE id=?`).get(id).read_at); assert.ok(at && at >= t0, `row ${id} stamped at start (${at})`); }
    assert.equal(ldb((d) => d.prepare(`SELECT read_at FROM notifications WHERE id=?`).get(made.unread).read_at), null, 'unread rows get no read_at');
    await d1.stop();
    assert.deepEqual(d1.errors(), []);
  } finally { await stopAll(); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
