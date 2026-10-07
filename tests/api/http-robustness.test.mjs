// Task 5: HTTP robustness and the session cookie (A1, U1, A8, A9, A10, A11, A20, U9).
// Run: node --test tests/api/http-robustness.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, Client, DEMO, DEMO_PW, ADMIN } from '../helpers/client.mjs';

let d, anon, admin, dlead, dmem, acc, mkt, designDept;
const JSON_HDR = { 'content-type': 'application/json' };
// the 10 routes of tests/qa/08-edge.mjs that read a JSON body
let ROUTES10;

before(async () => {
  d = await startDemo();
  anon = new Client(d.base);
  admin = await as(d, 'admin'); dlead = await as(d, 'dlead'); dmem = await as(d, 'dmem'); acc = await as(d, 'acc'); mkt = await as(d, 'mkt');
  designDept = (await dlead.req('GET', '/api/me')).json.user.department_id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('A1: malformed own cookie -> 401; garbage cookies of other apps are ignored', async () => {
  assert.equal((await anon.req('GET', '/api/me', undefined, { headers: { cookie: 'dfsession_demo=%E0%A4%A' } })).status, 401);
  const c = await as(d, 'dlead');
  assert.equal((await c.req('GET', '/api/me', undefined, { headers: { cookie: 'x=%; y=%uD83D; ' + c.cookie } })).status, 200);
  assert.equal((await anon.req('POST', '/api/login', { email: DEMO.dlead, password: DEMO_PW }, { headers: { cookie: 'x=%' } })).status, 200);
  assert.equal((await new Client(d.base).req('GET', '/api/branding', undefined, { headers: { cookie: 'x=%' } })).status, 200);
  // logout also tolerates garbage, and still ends the session it was given
  const c2 = await as(d, 'dlead');
  const out = await c2.req('POST', '/api/logout', {}, { headers: { cookie: 'x=%; ' + c2.cookie } });
  assert.equal(out.status, 200);
  assert.equal((await new Client(d.base).req('GET', '/api/me', undefined, { headers: { cookie: c2.cookie } })).status, 401, 'the session must be gone');
});

test('U1: --demo sets dfsession_demo and ignores a dfsession cookie', async () => {
  const r = await anon.login(DEMO.dlead, DEMO_PW);
  assert.match(r.headers.get('set-cookie'), /^dfsession_demo=[0-9a-f]{64};/);
  assert.match(r.headers.get('set-cookie'), /; HttpOnly; SameSite=Lax; Path=\/; Max-Age=\d+/);
  const token = /=([0-9a-f]{64})/.exec(r.headers.get('set-cookie'))[1];
  assert.equal((await anon.req('GET', '/api/me')).status, 200);
  const other = new Client(d.base);
  assert.equal((await other.req('GET', '/api/me', undefined, { headers: { cookie: 'dfsession=' + token } })).status, 401);
  // logout reads only its own cookie, and clears that one
  const keep = await other.req('POST', '/api/logout', {}, { headers: { cookie: 'dfsession=' + token } });
  assert.equal(keep.status, 200);
  assert.equal(keep.headers.get('set-cookie'), 'dfsession_demo=; HttpOnly; Path=/; Max-Age=0');
  assert.equal((await anon.req('GET', '/api/me')).status, 200, 'a dfsession logout must not end the demo session');
});

test('U1: no --demo -> dfsession (live keeps its name)', async () => {
  const live = await startDemo({ args: [] });
  try {
    const c = new Client(live.base);
    const r = await c.login(ADMIN.email, ADMIN.first); assert.equal(r.status, 200, r.text);
    assert.match(r.headers.get('set-cookie'), /^dfsession=[0-9a-f]{64};/);
    assert.equal((await c.req('GET', '/api/me')).status, 200);
    const token = /=([0-9a-f]{64})/.exec(r.headers.get('set-cookie'))[1];
    assert.equal((await new Client(live.base).req('GET', '/api/me', undefined, { headers: { cookie: 'dfsession_demo=' + token } })).status, 401);
  } finally { await live.stop(); assert.deepEqual(live.errors(), []); }
});

test('U1: SESSION_COOKIE overrides the name, with and without --demo', async () => {
  for (const args of [['--demo'], []]) {
    const s = await startDemo({ args, env: { SESSION_COOKIE: 'dfsession_test' } });
    try {
      const c = new Client(s.base);
      const r = await (args.length ? c.login(DEMO.dlead, DEMO_PW) : c.login(ADMIN.email, ADMIN.first)); assert.equal(r.status, 200, r.text);
      assert.match(r.headers.get('set-cookie'), /^dfsession_test=[0-9a-f]{64};/);
      const token = /=([0-9a-f]{64})/.exec(r.headers.get('set-cookie'))[1];
      assert.equal((await c.req('GET', '/api/me')).status, 200);
      for (const wrong of ['dfsession', 'dfsession_demo']) assert.equal((await new Client(s.base).req('GET', '/api/me', undefined, { headers: { cookie: `${wrong}=${token}` } })).status, 401);
    } finally { await s.stop(); assert.deepEqual(s.errors(), []); }
  }
});

test('U1: COOKIE_SECURE=1 -> __Host-dfsession with Secure, Path=/ and no Domain', async () => {
  const s = await startDemo({ env: { COOKIE_SECURE: '1' } });
  try {
    const r = await new Client(s.base).login(DEMO.dlead, DEMO_PW); assert.equal(r.status, 200, r.text);
    const sc = r.headers.get('set-cookie');
    assert.match(sc, /^__Host-dfsession=[0-9a-f]{64};/); assert.match(sc, /; Secure/); assert.match(sc, /; Path=\//); assert.doesNotMatch(sc, /Domain/i);
  } finally { await s.stop(); assert.deepEqual(s.errors(), []); }
});

test('A8: non-object JSON bodies -> 400', async () => {
  const pid = (await admin.req('POST', '/api/projects', { name: 'A8 project', department_id: designDept })).json.id;
  ROUTES10 = [['POST', '/api/projects'], ['PATCH', '/api/me'], ['POST', '/api/requests'], ['POST', '/api/escalations'], ['POST', '/api/logs'], ['POST', '/api/notifications/read'], ['POST', '/api/me/password'], ['PATCH', `/api/projects/${pid}`], ['POST', '/api/acc/entries'], ['POST', '/api/login']];
  for (const raw of ['null', '[]', '5', '"x"']) for (const [m, p] of ROUTES10) {
    const r = await admin.req(m, p, undefined, { raw: Buffer.from(raw), headers: JSON_HDR });
    assert.equal(r.status, 400, `${m} ${p} body ${raw}: ${r.text}`); assert.equal(r.json.error, 'Request body must be a JSON object.');
  }
  assert.equal((await admin.req('POST', '/api/projects', undefined, { raw: Buffer.from('{bad'), headers: JSON_HDR })).json.error, 'Invalid JSON body.');
  // an empty body still means {} (the route's own validation answers), and objects still work
  assert.equal((await admin.req('POST', '/api/projects', undefined, { raw: Buffer.alloc(0), headers: JSON_HDR })).status, 400);
  assert.equal((await admin.req('POST', '/api/projects', { name: 'A8 still works', department_id: designDept })).status, 200);
});

test('A9: ids must be a list', async () => {
  for (const ids of [5, {}, '12', true]) assert.deepEqual(await dmem.req('POST', '/api/notifications/read', { ids }).then((r) => [r.status, r.json.error]), [400, 'ids must be a list.']);
  assert.equal((await dmem.req('POST', '/api/notifications/read', { all: true })).status, 200);
  assert.equal((await dmem.req('POST', '/api/notifications/read', { ids: [] })).status, 200);
  // a real list marks only the caller's own notifications
  await admin.req('POST', '/api/requests', { to_department_id: designDept, title: 'A9 ping', details: 'x' });
  const first = (await dlead.req('GET', '/api/notifications')).json.notifications.find((n) => !n.read);
  assert.ok(first, 'the request should have notified the design lead');
  assert.equal((await dlead.req('POST', '/api/notifications/read', { ids: [first.id] })).status, 200);
  assert.equal((await dlead.req('GET', '/api/notifications')).json.notifications.find((n) => n.id === first.id).read, 1);
});

test('A10: null journal line -> 400 not 500', async () => {
  const r = await acc.req('POST', '/api/acc/entries', { date: '2026-10-01', lines: [null, { account_id: 16, debit: 1 }] });
  assert.equal(r.status, 400, r.text);
  assert.equal((await acc.req('POST', '/api/acc/entries', { date: '2026-10-01', lines: [null, 5, 'x', [], null] })).status, 400);
});

test('A11: garbled x-file-name -> 4xx on all three upload routes, and a malformed static path -> 400', async () => {
  const pid = (await admin.req('POST', '/api/projects', { name: 'A11 project', department_id: designDept })).json.id;
  const garbled = { 'x-file-name': '%E0%A4%A', 'content-type': 'application/octet-stream' };
  const up = await dlead.req('POST', `/api/upload?kind=paper&project=${pid}`, undefined, { raw: Buffer.from('x'), headers: garbled });
  assert.equal(up.status, 400, up.text);
  const garbledPdf = await dlead.req('POST', `/api/upload?kind=paper&project=${pid}`, undefined, { raw: Buffer.from('x'), headers: { ...garbled, 'x-file-name': '%E0%A4%A.pdf' } });
  assert.equal(garbledPdf.status, 400, garbledPdf.text);
  const m = await mkt.req('POST', '/api/mkt/upload?line=trading', undefined, { raw: Buffer.from('x'), headers: garbled });
  assert.equal(m.status, 400, m.text);
  const b = await admin.req('POST', '/api/branding/logo', undefined, { raw: Buffer.from('x'), headers: garbled });
  assert.equal(b.status, 400, b.text);
  // a good, properly encoded name still uploads
  const ok = await dlead.upload(`/api/upload?kind=paper&project=${pid}`, 'مخطط A11.pdf', Buffer.from('pdf'));
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.name, 'مخطط A11.pdf');
  // nothing was written for the refused ones
  assert.equal((await dlead.req('GET', `/api/projects/${pid}`)).json.papers.length, 1);
  // static path
  const st = await fetch(d.base + '/%E0%A4%A'); assert.equal(st.status, 400);
  assert.equal((await fetch(d.base + '/')).status, 200);
});

test('A20: route ids must be whole positive integers', async () => {
  const pid = (await admin.req('POST', '/api/projects', { name: 'A20 ids', department_id: designDept })).json.id;
  assert.equal((await admin.req('GET', `/api/projects/${pid}`)).status, 200);
  for (const id of ['1.5', '1e2', '-1', '0', '01', '+1', '1.0', 'abc', '%20', '1e400', '99999999999999999999', `${pid}.5`, `${pid}e0`]) {
    assert.equal((await admin.req('GET', `/api/projects/${id}`)).status, 404, `GET /api/projects/${id}`);
  }
  for (const [m, p] of [['DELETE', '/api/files/1.5'], ['GET', '/api/files/1.5/view'], ['DELETE', '/api/sessions/1.5'], ['PATCH', '/api/users/1.5'], ['GET', '/api/departments/1.5/workspace'], ['POST', '/api/acc/entries/1.5/post'], ['PATCH', '/api/fin/projects/1.5/budget']]) {
    const r = await admin.req(m, p, m === 'GET' || m === 'DELETE' ? undefined : {}); assert.equal(r.status, 404, `${m} ${p}`);
  }
  // an anonymous caller is still asked to sign in first
  assert.equal((await new Client(d.base).req('GET', '/api/projects/1.5')).status, 401);
});

test('A20/U9: object and array names refused; numbers kept as text; no [object Object] cost centre', async () => {
  assert.equal((await admin.req('POST', '/api/projects', { name: { a: 1 }, department_id: 1 })).status, 400);
  assert.equal((await admin.req('POST', '/api/projects', { name: ['x'], department_id: 1 })).status, 400);
  const n = await admin.req('POST', '/api/projects', { name: 12345, department_id: 1 }); assert.equal(n.status, 200);
  assert.equal((await admin.req('GET', `/api/projects/${n.json.id}`)).json.project.name, '12345');
  // PATCH with an object name keeps the old name
  assert.equal((await admin.req('PATCH', `/api/projects/${n.json.id}`, { name: { a: 1 } })).status, 200);
  assert.equal((await admin.req('GET', `/api/projects/${n.json.id}`)).json.project.name, '12345');
  const cc = (await admin.req('GET', '/api/acc/accounts')).json.cost_centers;
  assert.ok(cc.some((c) => c.name === '12345'), 'the numeric name reaches the cost centre as text');
  assert.ok(!cc.some((c) => c.name === '[object Object]' || c.name === 'x'));
});
