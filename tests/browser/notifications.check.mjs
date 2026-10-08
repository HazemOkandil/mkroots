// Task 22 (spec 7.1, 17.9): the bell, the Unread / All panel, mark one, mark all, and the plain word for another department's project.
// Run: node --test --test-concurrency=1 tests/browser/notifications.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const OTHER = 'This project belongs to another department';
let edge, demo, dmemId, designP, siteP, ids;

const unreadN = () => withDb(demo.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0`).get(dmemId).n);
const POSTS = `(window.__posts || [])`;

before(async () => {
  edge = await launchEdge(); demo = await startDemo();
  const admin = await as(demo, 'admin'), dmem = await as(demo, 'dmem');
  dmemId = (await dmem.req('GET', '/api/me')).json.user.id;
  siteP = (await admin.req('POST', '/api/projects', { name: 'Notif site project', department_id: 2 })).json.id;
  designP = (await admin.req('POST', '/api/projects', { name: 'Notif design project', department_id: 1 })).json.id;
  const t = Date.now();
  withDb(demo.dataDir, (db) => {
    const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at) VALUES (?,?,?,?,?,?,?)`);
    st.run(dmemId, 'test', 'GO TO DESIGN', 'a project you can open', `#/project/${designP}`, 0, new Date(t + 5).toISOString());
    st.run(dmemId, 'test', 'OTHER DEPT', 'a project you cannot open', `#/project/${siteP}`, 0, new Date(t + 4).toISOString());
    st.run(dmemId, 'test', 'EXTRA ONE', '', '#/', 0, new Date(t + 3).toISOString());
    st.run(dmemId, 'test', 'EXTRA TWO', '', '#/', 0, new Date(t + 2).toISOString());
    st.run(dmemId, 'test', 'ALREADY READ', '', '#/', 1, new Date(t + 1).toISOString());
  });
  ids = Object.fromEntries(withDb(demo.dataDir, (db) => db.prepare(`SELECT id, title FROM notifications WHERE user_id=?`).all(dmemId)).map((r) => [r.title, r.id]));
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

test('the bell, the Unread / All panel, mark one, mark all', { timeout: 120000 }, async () => {
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.block(FONTS);
    await page.goto(demo.base + '/');
    await signIn(page, demo, 'dmem');
    await page.waitFor(`!!document.querySelector('.bell')`);
    // every POST the page makes, with its body
    await page.eval(`(() => { window.__posts = []; const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'POST' && String(u).includes('/api/notifications/read')) window.__posts.push(JSON.parse(o.body)); return f.call(window, u, o); }; })()`);

    // the bell is a button with an icon and a count in its name
    const n0 = unreadN(); assert.ok(n0 >= 4);
    const bell = await page.eval(`(() => { const b = document.querySelector('.bell'); return { tag: b.tagName, icon: !!b.querySelector('svg.i use[href$="#i-bell"]'), label: b.getAttribute('aria-label'), badge: b.querySelector('.badge')?.textContent, text: b.textContent.trim() }; })()`);
    assert.deepEqual(bell, { tag: 'BUTTON', icon: true, label: `Notifications, ${n0} unread`, badge: String(n0), text: String(n0) });

    // opening the panel sends nothing, and shows Unread first with an All filter beside it
    await page.click('.bell');
    await page.waitFor(`!document.querySelector('#notif-panel').classList.contains('hide') && document.querySelectorAll('#notif-panel .notif').length > 0`);
    assert.equal(await page.eval(`${POSTS}.length`), 0, 'opening the panel marks nothing read');
    const filters = await page.eval(`[...document.querySelectorAll('#notif-panel .notif-filter .tab')].map((b) => ({ t: b.firstChild.textContent, on: b.classList.contains('active'), pressed: b.getAttribute('aria-pressed') }))`);
    assert.deepEqual(filters, [{ t: 'Unread', on: true, pressed: 'true' }, { t: 'All', on: false, pressed: 'false' }]);
    const titles = () => page.eval(`[...document.querySelectorAll('#notif-panel .notif .t')].map((t) => t.textContent)`);
    const unreadTitles = await titles();
    assert.ok(unreadTitles.includes('GO TO DESIGN') && !unreadTitles.includes('ALREADY READ'), 'Unread shows only unread: ' + unreadTitles);
    assert.equal(await page.eval(`document.querySelectorAll('#notif-panel .notif:not(.unread)').length`), 0);
    assert.equal(await page.eval(`document.querySelector('.bell').getAttribute('aria-expanded')`), 'true');

    // All shows the read ones too, still without a write
    await page.click('[data-act=notif-filter][data-filter=all]');
    await page.waitFor(`[...document.querySelectorAll('#notif-panel .notif .t')].some((t) => t.textContent === 'ALREADY READ')`);
    assert.equal(await page.eval(`document.querySelector('#notif-panel .tab.active').firstChild.textContent`), 'All');
    assert.equal(await page.eval(`${POSTS}.length`), 0);
    await page.click('[data-act=notif-filter][data-filter=unread]');
    await page.waitFor(`![...document.querySelectorAll('#notif-panel .notif .t')].some((t) => t.textContent === 'ALREADY READ')`);

    // an item pointing at another department's project: one POST for that one, the plain word, and the page stays where it is
    const hashBefore = await page.eval('location.hash');
    await page.click(`.notif[data-id="${ids['OTHER DEPT']}"]`);
    await page.waitFor(`${POSTS}.length === 1`);
    assert.deepEqual(await page.eval(POSTS), [{ ids: [ids['OTHER DEPT']] }]);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes(${JSON.stringify(OTHER)}))`);
    assert.equal(await page.eval('location.hash'), hashBefore, 'the hash did not change');
    await page.waitFor(`!document.querySelector('.notif[data-id="${ids['OTHER DEPT']}"]') && !!document.querySelector('.notif[data-id="${ids['GO TO DESIGN']}"]')`);
    assert.equal(unreadN(), n0 - 1, 'only that one was marked');
    assert.equal(await page.eval(`document.querySelector('.bell').getAttribute('aria-label')`), `Notifications, ${n0 - 1} unread`);

    // an item the person can open: exactly one more POST, then the page opens
    await page.click(`.notif[data-id="${ids['GO TO DESIGN']}"]`);
    await page.waitFor(`location.hash === '#/project/${designP}'`);
    assert.deepEqual(await page.eval(POSTS), [{ ids: [ids['OTHER DEPT']] }, { ids: [ids['GO TO DESIGN']] }]);
    assert.equal(unreadN(), n0 - 2);
    assert.equal(await page.eval(`document.querySelector('#notif-panel').classList.contains('hide')`), true, 'the panel closed');
    assert.equal(await page.eval(`document.querySelector('.bell').getAttribute('aria-label')`), `Notifications, ${n0 - 2} unread`);

    // Mark all read is a button that posts { all: true } once (the project page is a drawer over the bell, so close it first)
    await page.eval(`location.hash = '#/'`);
    await page.waitFor(`!document.querySelector('#drawer-root').firstChild`);
    await page.click('.bell');
    await page.waitFor(`document.querySelectorAll('#notif-panel .notif').length > 0`);
    assert.equal(await page.eval(`document.querySelector('[data-act=notif-read-all]').tagName`), 'BUTTON');
    assert.equal(await page.eval(`document.querySelector('[data-act=notif-read-all]').textContent.trim()`), 'Mark all read');
    assert.equal(await page.eval(`${POSTS}.length`), 2, 'opening again sent nothing');
    await page.click('[data-act=notif-read-all]');
    await page.waitFor(`${POSTS}.length === 3`);
    assert.deepEqual((await page.eval(POSTS))[2], { all: true });
    await page.waitFor(`document.querySelector('#notif-panel .empty')?.textContent.includes('all caught up')`);
    assert.equal(unreadN(), 0);
    assert.deepEqual(await page.eval(`(() => { const b = document.querySelector('.bell'); return [b.getAttribute('aria-label'), !!b.querySelector('.badge')]; })()`), ['Notifications', false]);
    assert.equal(await page.eval(`document.querySelector('[data-act=notif-read-all]').disabled`), true, 'nothing left to mark');
    await page.settle();
    assert.equal(await page.eval(`${POSTS}.length`), 3, 'exactly three writes in all');

    // with nothing unread the panel opens on All, so there is still something to read
    await page.click('[data-act=notif-close]');
    await page.click('.bell');
    await page.waitFor(`document.querySelector('#notif-panel .tab.active')?.firstChild.textContent === 'All' && document.querySelectorAll('#notif-panel .notif').length > 0`);

    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e)), [], 'no console errors');
    assert.deepEqual(demo.errors(), []);
  } finally { await page.close(); }
});
