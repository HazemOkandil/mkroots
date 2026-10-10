// Acceptance round 1, C4 (Task A3): the hourly clean-up sweep and the 12 h urgent reminder for unanswered requests.
// The sweep (SWEEP_MS, here 150 ms) deletes ONLY: notifications read more than 24 h ago, notifications over the 300-per-person cap
// (oldest read first, then oldest unread), expired sessions and sign-in records older than 180 days. Every other table keeps exactly
// the rows it had. Requests still open 12 h after they were sent (or reopened) get ONE major reminder to the receiving lead(s), the
// tagged person and the coordinator; reopening alerts the receiving department again and starts a new 12 h clock.
// Timestamps are written straight into the temp database (tests/helpers/db.mjs); the behaviour is read back from the database and the API.
// Run: node --test tests/api/sweep-reminders.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const DESIGN = 1, SITE = 2;
const SWEEP_MS = 150;
const H = 3600e3, DAY = 24 * H;
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = () => wait(SWEEP_MS * 8); // long enough for several sweeps
let demo, admin, ceo, dlead, dmem, slead, ids = {}, salesId;

const db = (fn) => withDb(demo.dataDir, fn);
// exact row counts of every table in the database
const counts = () => db((d) => Object.fromEntries(d.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()
  .map(({ name }) => [name, d.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n])));
async function until(fn, what, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) assert.fail(`timed out waiting for: ${what}`); await wait(40); }
}
const addNotif = (d, uid, o = {}) => Number(d.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at,read_at) VALUES (?,?,?,?,?,?,?,?)`)
  .run(uid, 'test', o.title || 'Fixture', '', '', o.read ? 1 : 0, o.created_at || iso(0), o.read_at ?? null).lastInsertRowid);
const reminders = (rid) => db((d) => d.prepare(`SELECT user_id, major, read, entity_type, entity_id, title FROM notifications WHERE type='request' AND entity_type='request' AND entity_id=? AND title LIKE 'No answer for 12 hours:%' ORDER BY user_id, id`).all(rid));
const reqRow = (rid) => db((d) => ({ ...d.prepare(`SELECT * FROM requests WHERE id=?`).get(rid) }));
const setReq = (rid, col, v) => db((d) => d.prepare(`UPDATE requests SET ${col}=? WHERE id=?`).run(v, rid));

before(async () => {
  demo = await startDemo({ env: { SWEEP_MS: String(SWEEP_MS) } });
  [admin, ceo, dlead, dmem, slead] = [await as(demo, 'admin'), await as(demo, 'ceo'), await as(demo, 'dlead'), await as(demo, 'dmem'), await as(demo, 'slead')];
  for (const [k, c] of Object.entries({ admin, ceo, dlead, dmem, slead })) ids[k] = (await c.req('GET', '/api/me')).json.user.id;
  salesId = (await admin.req('GET', '/api/me')).json.all_departments.find((d) => d.key === 'sales').id;
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('the sweep deletes read notifications older than 24 h, expired sessions and sign-ins older than 180 days, and NOTHING else', async () => {
  const fx = db((d) => {
    const o = {};
    o.oldRead = addNotif(d, ids.dmem, { read: 1, read_at: iso(25 * H), created_at: iso(30 * DAY), title: 'read 25 h ago' });
    o.newRead = addNotif(d, ids.dmem, { read: 1, read_at: iso(23 * H), created_at: iso(30 * DAY), title: 'read 23 h ago' });
    o.oldUnread = addNotif(d, ids.dmem, { read: 0, created_at: iso(400 * DAY), title: 'unread for 400 days' });
    o.readNoStamp = addNotif(d, ids.dmem, { read: 1, read_at: null, created_at: iso(400 * DAY), title: 'read, no read_at (1.1)' });
    const sess = d.prepare(`INSERT INTO sessions (token,user_id,expires_at,created_at,ip,device,last_seen) VALUES (?,?,?,?,?,?,?)`);
    sess.run('sweep-expired', ids.dmem, iso(H), iso(15 * DAY), '', '', iso(15 * DAY));
    sess.run('sweep-valid', ids.dmem, iso(-H), iso(DAY), '', '', iso(DAY));
    const login = d.prepare(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`);
    o.oldLogin = Number(login.run(ids.dmem, 'designer@dentflow.local', 'login', '', '', iso(181 * DAY)).lastInsertRowid);
    o.keptLogin = Number(login.run(ids.dmem, 'designer@dentflow.local', 'login', '', '', iso(179 * DAY)).lastInsertRowid);
    // very old records everywhere else: age never deletes them
    d.prepare(`INSERT INTO activity (user_id,action,entity_type,detail,created_at) VALUES (?,?,?,?,?)`).run(ids.dmem, 'test_old', 'test', 'ancient', iso(900 * DAY));
    d.prepare(`INSERT INTO requests (from_department_id,to_department_id,title,status,created_by,created_at,resolved_by,resolved_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(SITE, DESIGN, 'Ancient finished request', 'done', ids.slead, iso(900 * DAY), ids.dlead, iso(899 * DAY));
    d.prepare(`INSERT INTO escalations (department_id,title,status,created_by,created_at) VALUES (?,?,?,?,?)`).run(DESIGN, 'Ancient problem', 'resolved', ids.dlead, iso(900 * DAY));
    return o;
  });
  const before = counts();
  await until(() => db((d) => !d.prepare(`SELECT id FROM notifications WHERE id=?`).get(fx.oldRead)), 'the notification read 25 h ago is deleted');
  await quiet();
  const after = counts();
  const exp = { ...before, notifications: before.notifications - 1, sessions: before.sessions - 1, logins: before.logins - 1 };
  assert.deepEqual(after, exp, 'every table: only one notification, one session and one sign-in record went');
  db((d) => {
    const has = (t, col, v) => !!d.prepare(`SELECT 1 FROM ${t} WHERE ${col}=?`).get(v);
    for (const k of ['newRead', 'oldUnread', 'readNoStamp']) assert.ok(has('notifications', 'id', fx[k]), k + ' is kept');
    assert.ok(!has('sessions', 'token', 'sweep-expired')); assert.ok(has('sessions', 'token', 'sweep-valid'));
    assert.ok(!has('logins', 'id', fx.oldLogin)); assert.ok(has('logins', 'id', fx.keptLogin));
    assert.ok(d.prepare(`SELECT read_at FROM notifications WHERE id=?`).get(fx.readNoStamp).read_at, 'a read row without read_at gets one, so it ages from now');
  });
});

test('marking read records read_at on every path (one, all, the item opened, the item handled)', async () => {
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
});

test('the 300-per-person cap removes the oldest READ notifications first, then the oldest unread, for that person only', async () => {
  const sales = await newUser(demo, admin, { role: 'member', department_id: salesId });
  const other = await newUser(demo, admin, { role: 'member', department_id: salesId });
  const fx = db((d) => {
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
    return o;
  });
  // what the rule says must survive: order by (unread last), created_at, id; drop the first N-300
  const rowsOf = (uid) => db((d) => d.prepare(`SELECT id, read, created_at FROM notifications WHERE user_id=?`).all(uid));
  const all = rowsOf(sales.id);
  assert.equal(all.length, 310);
  const order = [...all].sort((a, b) => (a.read ? 0 : 1) - (b.read ? 0 : 1) || (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) || a.id - b.id);
  const expectGone = order.slice(0, 10).map((r) => r.id).sort((a, b) => a - b);
  assert.deepEqual(expectGone, [...fx.read, ...fx.oldestUnread].sort((a, b) => a - b), 'the fixture is what the test means');
  const before = counts();
  await until(() => rowsOf(sales.id).length === 300, 'the person is trimmed to 300');
  await quiet();
  const left = new Set(rowsOf(sales.id).map((r) => r.id));
  assert.equal(left.size, 300);
  for (const id of expectGone) assert.ok(!left.has(id), `row ${id} is gone`);
  assert.equal(rowsOf(other.id).length, 300, 'exactly 300 is not over the cap');
  assert.deepEqual(counts(), { ...before, notifications: before.notifications - 10 }, 'only those 10 notifications went; every other table is unchanged');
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

test('a request to a department with no lead and nobody tagged reminds the coordinator (and whoever A2 alerts for it)', async () => {
  const r = await dlead.req('POST', '/api/requests', { to_department_id: salesId, title: 'A3 to sales' });
  const rid = r.json.id;
  setReq(rid, 'created_at', iso(13 * H));
  await until(() => reminders(rid).length > 0, 'reminded');
  const who = reminders(rid).map((n) => n.user_id);
  assert.ok(who.includes(ids.admin), 'the coordinator');
  assert.equal(new Set(who).size, who.length, 'one each');
  assert.ok(reminders(rid).every((n) => n.major === 1));
});
