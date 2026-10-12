// Task 22 (spec 7.1, 17.9, decision 15): the Unread filter is asked of the server, every row says whether it can be opened,
// one notification can be marked read on its own, and the one-time clean-up of old read notifications is guarded.
// Run: node --test tests/api/notifications.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

const DESIGN = 1, SITE = 2;
let demo, dmem, dlead, ceo, admin, dmemId, siteP, designP;

const insertN = (db, userId, n, o = {}) => {
  const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at) VALUES (?,?,?,?,?,?,?)`);
  for (let i = 0; i < n; i++) st.run(userId, o.type || 'test', o.title || `Filler ${o.read ? 'read' : 'unread'} ${i}`, o.body || '', o.link || '', o.read ? 1 : 0, o.created_at || new Date(Date.now() + i).toISOString());
};
// Servers a test starts for itself: every one is stopped in that test's finally, even when an assertion failed half-way,
// so a failure is reported as a failure and never leaves a server running (which would hang the run).
const started = [];
const startOne = async (o) => { const d = await startDemo(o); started.push(d); return d; };
const stopAll = async () => { const list = started.splice(0); await Promise.allSettled(list.map((d) => d.stop())); };
const unreadOf = (dir, uid) => withDb(dir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0`).get(uid).n);

before(async () => {
  demo = await startDemo();
  [dmem, dlead, ceo, admin] = [await as(demo, 'dmem'), await as(demo, 'dlead'), await as(demo, 'ceo'), await as(demo, 'admin')];
  dmemId = (await dmem.req('GET', '/api/me')).json.user.id;
  siteP = (await createProject(admin, { name: 'Task22 site project', department_id: SITE })).json.id;
  designP = (await createProject(admin, { name: 'Task22 design project', department_id: DESIGN })).json.id;
  assert.ok(siteP && designP);
});
after(async () => { await demo.stop(); assert.deepEqual(demo.errors(), []); });

test('unread filter returns old unread rows hidden behind newer read ones', async () => {
  withDb(demo.dataDir, (db) => { insertN(db, dmemId, 1, { read: 0, created_at: '2026-01-01T00:00:00Z', title: 'OLD UNREAD' }); insertN(db, dmemId, 70, { read: 1 }); });
  const unreadCount = unreadOf(demo.dataDir, dmemId);
  const all = (await dmem.req('GET', '/api/notifications')).json;
  assert.equal(all.notifications.length, 60, 'the plain list is the newest 60');
  assert.ok(!all.notifications.some((n) => n.title === 'OLD UNREAD'), 'the old unread row is hidden behind newer read ones in the plain list');
  const r = await dmem.req('GET', '/api/notifications?unread=1');
  assert.equal(r.status, 200);
  assert.ok(r.json.notifications.length > 0 && r.json.notifications.every((n) => !n.read), 'only unread rows');
  assert.ok(r.json.notifications.some((n) => n.title === 'OLD UNREAD'));
  assert.equal(r.json.unread, unreadCount);
  assert.ok(r.json.notifications.length <= 60);
});

test('the unread list is newest first, capped at 60, and belongs to the caller only', async () => {
  withDb(demo.dataDir, (db) => insertN(db, dmemId, 65, { read: 0, title: 'BULK UNREAD' }));
  const mine = (await dmem.req('GET', '/api/notifications?unread=1')).json;
  assert.equal(mine.notifications.length, 60);
  assert.equal(mine.unread, unreadOf(demo.dataDir, dmemId), 'the count is the real count, not the 60');
  const dates = mine.notifications.map((n) => n.created_at);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.ok(mine.notifications.every((n) => n.user_id === dmemId));
  // ?unread=0 or anything else is the plain list. A read row dated after the 65 unread ones makes sure the plain newest-60 list
  // holds a read row whatever the clock did between the tests (Task 36: the rows of the test above are dated "now + i ms", so on
  // a busy machine all 65 unread rows here were newer than every read row, and the plain list then held no read row at all).
  withDb(demo.dataDir, (db) => insertN(db, dmemId, 1, { read: 1, title: 'NEWEST READ', created_at: '2098-01-01T00:00:00.000Z' }));
  const plain = (await dmem.req('GET', '/api/notifications?unread=0')).json.notifications;
  assert.ok(plain.some((n) => n.read === 1 && n.title === 'NEWEST READ'), 'the plain list includes read rows');
  assert.deepEqual(plain.map((n) => n.id), (await dmem.req('GET', '/api/notifications')).json.notifications.map((n) => n.id), '?unread=0 is the plain list');
});

test('can_open', async () => {
  withDb(demo.dataDir, (db) => {
    insertN(db, dmemId, 1, { title: 'SITE LINK', link: `#/project/${siteP}`, created_at: '2099-01-01T00:00:00.000Z' });
    insertN(db, dmemId, 1, { title: 'DESIGN LINK', link: `#/project/${designP}/problems`, created_at: '2099-01-01T00:00:00.001Z' });
    insertN(db, dmemId, 1, { title: 'PLAIN LINK', link: '#/dept/1/problems', created_at: '2099-01-01T00:00:00.002Z' });
    insertN(db, dmemId, 1, { title: 'NO LINK', link: '', created_at: '2099-01-01T00:00:00.003Z' });
    insertN(db, dmemId, 1, { title: 'MKT LINK', link: `#/mkt/${designP}`, created_at: '2099-01-01T00:00:00.004Z' });
  });
  for (const url of ['/api/notifications', '/api/notifications?unread=1']) {
    const rows = (await dmem.req('GET', url)).json.notifications;
    assert.ok(rows.every((n) => typeof n.can_open === 'boolean'), `${url}: every row has can_open`);
    assert.equal(rows.find((n) => n.link === `#/project/${siteP}`).can_open, false, `${url}: another department's project`);
    assert.equal(rows.find((n) => n.link === `#/project/${designP}/problems`).can_open, true, `${url}: own department's project (deep link)`);
    assert.equal(rows.find((n) => n.title === 'PLAIN LINK').can_open, true);
    assert.equal(rows.find((n) => n.title === 'NO LINK').can_open, true);
    assert.equal(rows.find((n) => n.title === 'MKT LINK').can_open, false, `${url}: the Design designer has no Marketing tool`);
  }
});

test('can_open follows who the viewer is: coordinator and CEO see every project, Marketing sees the content feed', async () => {
  const mkt = await as(demo, 'mkt'), mktId = (await mkt.req('GET', '/api/me')).json.user.id;
  const ceoId = (await ceo.req('GET', '/api/me')).json.user.id;
  withDb(demo.dataDir, (db) => {
    for (const id of [mktId, ceoId]) {
      insertN(db, id, 1, { title: 'P-SITE', link: `#/project/${siteP}`, created_at: '2099-02-01T00:00:00.000Z' });
      insertN(db, id, 1, { title: 'M-SITE', link: `#/mkt/${siteP}`, created_at: '2099-02-01T00:00:00.001Z' });
    }
  });
  const c = (await ceo.req('GET', '/api/notifications?unread=1')).json.notifications;
  assert.equal(c.find((n) => n.title === 'P-SITE').can_open, true);
  assert.equal(c.find((n) => n.title === 'M-SITE').can_open, true);
  const m = (await mkt.req('GET', '/api/notifications?unread=1')).json.notifications;
  assert.equal(m.find((n) => n.title === 'P-SITE').can_open, false, 'Marketing is not the Site department');
  assert.equal(m.find((n) => n.title === 'M-SITE').can_open, true, 'a Site project feeds the Marketing content pipeline');
});

test('mark one, mark all', async () => {
  const lead = await as(demo, 'dlead'), leadId = (await lead.req('GET', '/api/me')).json.user.id;
  withDb(demo.dataDir, (db) => { insertN(db, dmemId, 3, { title: 'MARK ME', created_at: '2099-03-01T00:00:00.000Z' }); insertN(db, leadId, 1, { title: 'LEADS OWN', created_at: '2099-03-01T00:00:00.000Z' }); });
  const beforeUnread = (await dmem.req('GET', '/api/notifications?unread=1')).json;
  const mine = beforeUnread.notifications.filter((n) => n.title === 'MARK ME'); assert.equal(mine.length, 3);
  const leadRow = (await lead.req('GET', '/api/notifications?unread=1')).json.notifications.find((n) => n.title === 'LEADS OWN');
  const leadUnread = (await lead.req('GET', '/api/notifications')).json.unread;

  // one id marks only that row
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: [mine[0].id] })).status, 200);
  let after1 = (await dmem.req('GET', '/api/notifications?unread=1')).json;
  assert.equal(after1.unread, beforeUnread.unread - 1);
  assert.ok(!after1.notifications.some((n) => n.id === mine[0].id), 'the clicked one is read');
  assert.ok(after1.notifications.some((n) => n.id === mine[1].id) && after1.notifications.some((n) => n.id === mine[2].id), 'the others are still unread');
  assert.equal((await dmem.req('GET', '/api/notifications')).json.notifications.find((n) => n.id === mine[0].id).read, 1);

  // someone else's id changes nothing, and is not an error
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: [leadRow.id] })).status, 200);
  assert.equal((await lead.req('GET', '/api/notifications')).json.unread, leadUnread, "the lead's notification is still unread");

  // two ids at once, then a bad body
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: [mine[1].id, mine[2].id] })).status, 200);
  assert.ok(!(await dmem.req('GET', '/api/notifications?unread=1')).json.notifications.some((n) => n.title === 'MARK ME'));
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: 'x' })).status, 400);

  // all: everything of mine, nothing of anyone else's
  const all = await dmem.req('POST', '/api/notifications/read', { all: true });
  assert.equal(all.status, 200);
  const done = (await dmem.req('GET', '/api/notifications?unread=1')).json;
  assert.equal(done.unread, 0); assert.deepEqual(done.notifications, []);
  assert.equal(unreadOf(demo.dataDir, dmemId), 0);
  assert.equal((await lead.req('GET', '/api/notifications')).json.unread, leadUnread, "marking all of mine does not touch the lead's");
});

// Ruling F2 (final review): "mark all" never marks an urgent (major) notification read. It goes only when its item is opened or dealt with.
// (A page left open from 1.1 marks everything read just by opening its bell; that must not silently drop the new urgent alerts.)
test('F2: mark all ({ all: true }) leaves urgent alerts unread and says how many are left', async () => {
  const lead = await as(demo, 'dlead'), slead = await as(demo, 'slead'), leadId = (await lead.req('GET', '/api/me')).json.user.id;
  const r = await slead.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'F2 urgent stays', urgency: 4 });
  assert.equal(r.status, 200, r.text);
  withDb(demo.dataDir, (db) => insertN(db, leadId, 2, { title: 'F2 EVERYDAY' }));
  const before = (await lead.req('GET', '/api/notifications')).json;
  assert.ok(before.major.some((n) => n.entity_type === 'request' && n.entity_id === r.json.id), 'the request is urgent for the Design lead');
  const all = await lead.req('POST', '/api/notifications/read', { all: true });
  assert.equal(all.status, 200, all.text);
  const left = (await lead.req('GET', '/api/notifications')).json;
  assert.equal(left.major_unread, before.major_unread, 'every urgent alert is still unread');
  assert.equal(left.unread, left.major_unread, 'only the urgent ones are left');
  assert.equal(all.json.unread, left.unread, 'the answer says how many are left unread');
  assert.ok(!(await lead.req('GET', '/api/notifications?unread=1')).json.notifications.some((n) => n.title === 'F2 EVERYDAY'), 'the everyday ones are read');
  // opening the item reads its urgent alert, as before
  const o = await lead.req('POST', '/api/notifications/read', { entity_type: 'request', entity_id: r.json.id });
  assert.equal(o.status, 200); assert.ok(o.json.marked >= 1);
  assert.ok(!(await lead.req('GET', '/api/notifications')).json.major.some((n) => n.entity_type === 'request' && n.entity_id === r.json.id));
});

test('one-time clean-up: needs the note, runs once, keeps unread', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-cleanup-'));
  const count = (sql, ...a) => withDb(dataDir, (db) => db.prepare(sql).get(...a).n);
  const countRead = () => count(`SELECT COUNT(*) n FROM notifications WHERE read=1`), countUnread = () => count(`SELECT COUNT(*) n FROM notifications WHERE read=0`);
  const setting = (k) => withDb(dataDir, (db) => (db.prepare(`SELECT value FROM settings WHERE key=?`).get(k) || {}).value);
  const activity = () => withDb(dataDir, (db) => db.prepare(`SELECT action, detail FROM activity`).all());
  const WAIT = 'One-time clean-up waiting for the go-live backup';
  try {
    // 1. no note: nothing is removed and the window says it is waiting
    const d1 = await startOne({ dataDir }); await d1.stop();
    assert.ok(d1.logs.some((l) => l.includes(WAIT)), d1.logs.join('\n'));
    assert.equal(setting('cleanup_read_notifications_v12'), undefined, 'no flag without the note');
    const uid = withDb(dataDir, (db) => db.prepare(`SELECT id FROM users WHERE email='designer@dentflow.local'`).get().id);
    withDb(dataDir, (db) => { insertN(db, uid, 7, { read: 1, title: 'OLD READ' }); insertN(db, uid, 4, { read: 0, title: 'KEPT UNREAD' }); insertN(db, uid, 1, { read: 0, title: 'ANCIENT UNREAD', created_at: '2020-01-01T00:00:00Z' }); });
    const d1b = await startOne({ dataDir }); await d1b.stop();
    assert.ok(d1b.logs.some((l) => l.includes(WAIT)), 'still waiting: no note yet');
    assert.ok(countRead() >= 7, 'nothing removed without the note');

    // 2. the note appears: the clean-up runs
    writeFileSync(join(dataDir, 'verified-backup-before-1.2.txt'), 'x');
    const readBefore = countRead(), unreadBefore = countUnread(); assert.ok(readBefore >= 7 && unreadBefore >= 5);
    const d2 = await startOne({ dataDir });
    assert.ok(d2.logs.some((l) => l.includes(`One-time clean-up: ${readBefore} read notifications removed (unread kept)`)), d2.logs.join('\n'));
    assert.ok(!d2.logs.some((l) => l.includes(WAIT)));
    assert.equal(countRead(), 0); assert.equal(countUnread(), unreadBefore);
    assert.equal(count(`SELECT COUNT(*) n FROM notifications WHERE title IN ('KEPT UNREAD','ANCIENT UNREAD')`), 5, 'unread rows survive, old or new');
    assert.match(setting('cleanup_read_notifications_v12'), new RegExp(`^\\d{4}-\\d{2}-\\d{2}T.+ · ${readBefore} removed$`));
    assert.ok(activity().some((a) => a.action === 'settings_changed' && a.detail === `one-time clean-up: ${readBefore} read notifications removed`));
    const flag = setting('cleanup_read_notifications_v12');
    // mark some read through the API, then restart: never twice
    const c = await as(d2, 'dmem'); assert.equal((await c.req('POST', '/api/notifications/read', { all: true })).status, 200);
    await d2.stop();
    const readNow = countRead(); assert.ok(readNow >= 5);
    const d3 = await startOne({ dataDir }); await d3.stop();
    assert.equal(countRead(), readNow, 'the second run removes nothing');
    assert.equal(setting('cleanup_read_notifications_v12'), flag, 'the flag is not rewritten');
    assert.ok(!d3.logs.some((l) => l.includes('One-time clean-up')), 'and says nothing');
    assert.equal(activity().filter((a) => a.detail.startsWith('one-time clean-up')).length, 1, 'one activity row, ever');
    assert.deepEqual([d1, d1b, d2, d3].flatMap((d) => d.errors()), []);
  } finally { await stopAll(); rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('a used backup note cannot authorise a second clean-up (renamed after use; a restored database waits for a fresh note)', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-cleanup-used-'));
  const NOTE = 'verified-backup-before-1.2.txt';
  const countRead = () => withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1`).get().n);
  const cleanupRows = () => withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM activity WHERE detail LIKE 'one-time clean-up%'`).get().n);
  try {
    const d0 = await startOne({ dataDir }); await d0.stop();
    const uid = withDb(dataDir, (db) => db.prepare(`SELECT id FROM users WHERE email='designer@dentflow.local'`).get().id);
    withDb(dataDir, (db) => insertN(db, uid, 3, { read: 1, title: 'OLD READ' }));
    writeFileSync(join(dataDir, NOTE), 'x');
    const d1 = await startOne({ dataDir }); await d1.stop();
    assert.ok(d1.logs.some((l) => /One-time clean-up: \d+ read notifications removed \(unread kept\)/.test(l)), d1.logs.join('\n'));
    const names = readdirSync(dataDir);
    assert.ok(!names.includes(NOTE), 'the note is gone under its old name');
    const used = names.filter((n) => /^verified-backup-before-1\.2\.used-\d{4}-\d{2}-\d{2}-\d{6}\.txt$/.test(n));
    assert.equal(used.length, 1, names.join(', '));
    assert.equal(readFileSync(join(dataDir, used[0]), 'utf8'), 'x', 'renamed, not rewritten');
    assert.equal(countRead(), 0);

    // R2: the go-live snapshot (no flag) is put back. The used note must not allow the clean-up again.
    withDb(dataDir, (db) => { db.prepare(`DELETE FROM settings WHERE key='cleanup_read_notifications_v12'`).run(); insertN(db, uid, 4, { read: 1, title: 'READ AFTER RESTORE' }); });
    const d2 = await startOne({ dataDir }); await d2.stop();
    assert.ok(d2.logs.some((l) => l.includes('One-time clean-up waiting for the go-live backup')), d2.logs.join('\n'));
    assert.equal(countRead(), 4, 'nothing removed without a fresh note');
    assert.equal(cleanupRows(), 1, 'still one clean-up, ever');
    assert.deepEqual([d0, d1, d2].flatMap((d) => d.errors()), []);
  } finally { await stopAll(); rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('if the used note cannot be renamed, the clean-up says so and still never repeats', { skip: process.platform !== 'win32' && 'needs a Windows sharing lock' }, async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-cleanup-lock-'));
  const NOTE = join(dataDir, 'verified-backup-before-1.2.txt');
  const countRead = () => withDb(dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=1`).get().n);
  let holder;
  try {
    const d0 = await startOne({ dataDir }); await d0.stop();
    writeFileSync(NOTE, 'x');
    // hold the note open without delete sharing, so the rename fails the way a virus scanner or an open editor can make it fail
    holder = spawn('powershell', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${NOTE.replace(/'/g, "''")}','Open','Read','None'); Write-Output LOCKED; [void][Console]::In.ReadLine(); $f.Close()`], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('the lock holder did not start')), 30000); holder.stdout.on('data', (b) => { if (String(b).includes('LOCKED')) { clearTimeout(t); resolve(); } }); });
    const d1 = await startOne({ dataDir }); await d1.stop();
    assert.ok(d1.logs.some((l) => /One-time clean-up: \d+ read notifications removed/.test(l)), d1.logs.join('\n'));
    assert.ok(d1.logs.some((l) => l.includes('could not rename verified-backup-before-1.2.txt')), d1.logs.join('\n'));
    holder.stdin.end('\n'); await new Promise((r) => holder.once('close', r)); holder = null;
    assert.ok(existsSync(NOTE), 'the note is still there');
    const uid = withDb(dataDir, (db) => db.prepare(`SELECT id FROM users WHERE email='designer@dentflow.local'`).get().id);
    withDb(dataDir, (db) => insertN(db, uid, 2, { read: 1, title: 'READ LATER' }));
    const d2 = await startOne({ dataDir }); await d2.stop();
    assert.ok(!d2.logs.some((l) => l.includes('One-time clean-up')), d2.logs.join('\n'));
    assert.equal(countRead(), 2, 'the clean-up did not run again');
    assert.deepEqual([d0, d1, d2].flatMap((d) => d.errors()), []);
  } finally {
    if (holder) { holder.kill(); }
    await stopAll();
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('the clean-up with the note but nothing to remove still stores the flag (0 removed)', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dentflow-cleanup0-'));
  try {
    writeFileSync(join(dataDir, 'verified-backup-before-1.2.txt'), 'x');
    const d = await startOne({ dataDir }); await d.stop();
    const flag = withDb(dataDir, (db) => db.prepare(`SELECT value FROM settings WHERE key='cleanup_read_notifications_v12'`).get());
    assert.match(flag.value, /^\d{4}-\d{2}-\d{2}T.+ · 0 removed$/);
    assert.ok(d.logs.some((l) => l.includes('One-time clean-up: 0 read notifications removed (unread kept)')));
  } finally { await stopAll(); rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
