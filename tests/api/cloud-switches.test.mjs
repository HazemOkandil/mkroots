// Task 31 (spec 17.19): the cloud switches (TRUST_PROXY, COOKIE_SECURE, PUBLIC_ORIGIN), the always-on Fetch Metadata check,
// keep-alive timing, the start-up lines, email links, the Secure logout cookie and the CSP-report directive allow-list.
// None of the switches is set on the laptop; every server here sets exactly the variables its test depends on.
// Run: node --test tests/api/cloud-switches.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { startFakeSmtp, decodeBody } from '../helpers/fake-smtp.mjs';

const BLOCKED = 'This request came from another website and was blocked.';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sign in as a demo person with extra headers, then read the address the server recorded for that sign-in.
async function loginIp(d, admin, who, headers) {
  const c = new Client(d.base);
  const r = await c.req('POST', '/api/login', { email: DEMO[who], password: DEMO_PW }, { headers });
  assert.equal(r.status, 200, r.text);
  const rows = (await admin.req('GET', '/api/logins')).json.logins.filter((l) => l.email === DEMO[who] && l.event === 'login');
  assert.ok(rows.length, `a login row for ${who}`);
  return rows[0].ip;
}
async function withServer(opts, fn) {
  const d = await startDemo(opts);
  try { await fn(d); } finally { await d.stop(); }
  assert.deepEqual(d.errors(), []);
}

test('TRUST_PROXY unset: the socket address only; X-Forwarded-For and CF-Connecting-IP are ignored', async () => {
  await withServer({}, async (d) => {
    const admin = await as(d, 'admin');
    assert.equal(await loginIp(d, admin, 'dlead', { 'x-forwarded-for': '9.9.9.9' }), '127.0.0.1');
    assert.equal(await loginIp(d, admin, 'dmem', { 'cf-connecting-ip': '3.3.3.3' }), '127.0.0.1');
  });
});

test("TRUST_PROXY='1': the last X-Forwarded-For hop", async () => {
  await withServer({ env: { TRUST_PROXY: '1' } }, async (d) => {
    const admin = await as(d, 'admin');
    assert.equal(await loginIp(d, admin, 'dlead', { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }), '2.2.2.2');
    assert.equal(await loginIp(d, admin, 'dmem', { 'x-forwarded-for': 'not an address' }), '127.0.0.1', 'garbage falls back to the socket');
    assert.equal(await loginIp(d, admin, 'slead', {}), '127.0.0.1');
  });
});

test("TRUST_PROXY='cloudflare': CF-Connecting-IP only, a forged X-Forwarded-For is ignored", async () => {
  await withServer({ env: { TRUST_PROXY: 'cloudflare' } }, async (d) => {
    const admin = await as(d, 'admin');
    assert.equal(await loginIp(d, admin, 'dlead', { 'cf-connecting-ip': '3.3.3.3', 'x-forwarded-for': '9.9.9.9' }), '3.3.3.3');
    assert.equal(await loginIp(d, admin, 'dmem', { 'x-forwarded-for': '9.9.9.9' }), '127.0.0.1');
  });
});

test('COOKIE_SECURE=1: __Host-dfsession, Secure, Path=/, no Domain, and the logout clear is Secure too', async () => {
  await withServer({ env: { COOKIE_SECURE: '1' } }, async (d) => {
    const c = new Client(d.base);
    const r = await c.login(DEMO.dlead, DEMO_PW); assert.equal(r.status, 200, r.text);
    const sc = r.headers.get('set-cookie');
    assert.match(sc, /^__Host-dfsession=[0-9a-f]{64};/); assert.match(sc, /; Secure/); assert.match(sc, /; Path=\//); assert.doesNotMatch(sc, /Domain/i);
    const out = await c.req('POST', '/api/logout', {}); assert.equal(out.status, 200);
    const clear = out.headers.get('set-cookie');
    assert.match(clear, /^__Host-dfsession=;/); assert.match(clear, /; Path=\//); assert.match(clear, /Max-Age=0/); assert.match(clear, /; Secure/, 'browsers ignore a __Host- clear without Secure'); assert.doesNotMatch(clear, /Domain/i);
  });
});

test("TRUST_PROXY='1' + x-forwarded-proto https adds Secure to the sign-in and the logout cookie; without TRUST_PROXY it does not", async () => {
  await withServer({ env: { TRUST_PROXY: '1' } }, async (d) => {
    const c = new Client(d.base);
    const r = await c.req('POST', '/api/login', { email: DEMO.dlead, password: DEMO_PW }, { headers: { 'x-forwarded-proto': 'https' } });
    assert.match(r.headers.get('set-cookie'), /; Secure/);
    const out = await c.req('POST', '/api/logout', {}, { headers: { 'x-forwarded-proto': 'https' } });
    assert.match(out.headers.get('set-cookie'), /^dfsession_demo=; HttpOnly; Path=\/; Max-Age=0; Secure$/);
    const plain = await new Client(d.base).login(DEMO.dmem, DEMO_PW);
    assert.doesNotMatch(plain.headers.get('set-cookie'), /Secure/);
  });
  await withServer({}, async (d) => {
    const c = new Client(d.base);
    const r = await c.req('POST', '/api/login', { email: DEMO.dlead, password: DEMO_PW }, { headers: { 'x-forwarded-proto': 'https' } });
    assert.doesNotMatch(r.headers.get('set-cookie'), /Secure/, 'a header from an untrusted client does not change the cookie');
    const out = await c.req('POST', '/api/logout', {}, { headers: { 'x-forwarded-proto': 'https' } });
    assert.equal(out.headers.get('set-cookie'), 'dfsession_demo=; HttpOnly; Path=/; Max-Age=0');
  });
});

test('PUBLIC_ORIGIN: only listed origins may write', async () => {
  await withServer({ env: { PUBLIC_ORIGIN: 'http://a.example' } }, async (d) => {
    const c = await as(d, 'dlead');
    const ok = await c.req('PATCH', '/api/me', { email_notify: true }, { headers: { origin: 'http://a.example' } });
    assert.equal(ok.status, 200, ok.text);
    const no = await c.req('PATCH', '/api/me', { email_notify: true }, { headers: { origin: 'http://b.example' } });
    assert.deepEqual([no.status, no.json.error], [403, BLOCKED]);
    // the server's own Host no longer counts once a list is set
    const host = new URL(d.base).host;
    const own = await c.req('PATCH', '/api/me', { email_notify: true }, { headers: { origin: 'http://' + host } });
    assert.deepEqual([own.status, own.json.error], [403, BLOCKED]);
  });
  await withServer({ env: { PUBLIC_ORIGIN: 'http://a.example/, https://c.example' } }, async (d) => {
    const c = await as(d, 'dlead');
    for (const o of ['http://a.example', 'https://c.example']) assert.equal((await c.req('PATCH', '/api/me', {}, { headers: { origin: o } })).status, 200, o);
    assert.equal((await c.req('PATCH', '/api/me', {}, { headers: { origin: 'http://c.example' } })).status, 403);
  });
});

test('X-Forwarded-Host is honoured only with TRUST_PROXY=1', async () => {
  const hdr = { origin: 'http://proxy.example', 'x-forwarded-host': 'proxy.example' };
  for (const [env, want] of [[{ TRUST_PROXY: '1' }, 200], [{}, 403], [{ TRUST_PROXY: 'cloudflare' }, 403]]) {
    await withServer({ env }, async (d) => {
      const c = await as(d, 'dlead');
      const r = await c.req('PATCH', '/api/me', {}, { headers: hdr });
      assert.equal(r.status, want, `${JSON.stringify(env)}: ${r.text}`);
      if (want === 403) assert.equal(r.json.error, BLOCKED);
    });
  }
});

test('Fetch Metadata (always on), keep-alive timing and the start-up lines', async () => {
  await withServer({}, async (d) => {
    const c = await as(d, 'dlead');
    const xs = await c.req('POST', '/api/logout', {}, { headers: { 'sec-fetch-site': 'cross-site' } });
    assert.deepEqual([xs.status, xs.json.error], [403, BLOCKED]);
    assert.equal((await c.req('GET', '/api/me')).status, 200, 'the refused logout changed nothing');
    const ss = await c.req('POST', '/api/logout', {}, { headers: { 'sec-fetch-site': 'same-site' } });
    assert.equal(ss.status, 403, 'another site on the same domain is still another website');
    assert.equal((await c.req('PATCH', '/api/me', {}, { headers: { 'sec-fetch-site': 'none' } })).status, 200, 'a direct action by the person is fine');
    assert.equal((await c.req('GET', '/api/me', undefined, { headers: { 'sec-fetch-site': 'cross-site' } })).status, 200, 'reads are not writes');
    const same = await c.req('POST', '/api/logout', {}, { headers: { 'sec-fetch-site': 'same-origin' } });
    assert.equal(same.status, 200);
    const csp = await fetch(d.base + '/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report', 'sec-fetch-site': 'cross-site' }, body: JSON.stringify({ 'csp-report': { 'violated-directive': 'img-src', 'blocked-uri': 'data', 'document-uri': d.base + '/' } }) });
    assert.equal(csp.status, 204);

    // keep-alive: above cloudflared's 90 s
    const agent = new http.Agent({ keepAlive: true });
    const ka = await new Promise((resolve, reject) => http.get(d.base + '/api/branding', { agent }, (res) => { res.resume(); res.on('end', () => resolve(res.headers['keep-alive'])); }).on('error', reject));
    agent.destroy();
    assert.equal(ka, 'timeout=95');

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    assert.ok(d.logs.some((l) => l.includes('DentFlow 1.2.0 is running.')), d.logs.join('\n'));
    assert.ok(d.logs.some((l) => l.includes(`Time zone: ${tz}`)), d.logs.join('\n'));
    assert.ok(!d.logs.some((l) => l.includes('share this')), 'HOST=127.0.0.1 is not shared with the network');
  });
});

test('email links: Open DentFlow: <public_url>/?go=<encoded hash>', async () => {
  const smtp = await startFakeSmtp();
  try {
    await withServer({ testCopy: false }, async (d) => {
      const admin = await as(d, 'admin');
      const me = (await admin.req('GET', '/api/me')).json;
      const design = me.departments.find((x) => x.key === 'design').id;
      const set = await admin.req('PATCH', '/api/settings', { smtp_host: '127.0.0.1', smtp_port: String(smtp.port), smtp_secure: 'none', smtp_from: 'DentFlow <df@example.test>', public_url: 'http://dentflow.example' });
      assert.equal(set.status, 200, set.text);
      const qa = await newUser(d, admin, { role: 'lead', department_id: design, email: 'qa@mk-roots.com' });
      assert.equal((await qa.client.req('PATCH', '/api/me', { email_notify: true })).status, 200);
      const slead = await as(d, 'slead');
      const r = await slead.req('POST', '/api/requests', { to_department_id: design, title: 'Email link check', details: 'x' });
      assert.equal(r.status, 200, r.text);
      const end = Date.now() + 5000;
      let body = '';
      while (Date.now() < end) { const m = smtp.messages.map(decodeBody).find((b) => b.includes('Email link check')); if (m) { body = m; break; } await wait(50); }
      assert.ok(body, 'the request email arrived at the fake mail server');
      assert.ok(body.includes('Open DentFlow: http://dentflow.example/?go=%23%2F'), body);
      assert.ok(body.includes(`Open DentFlow: http://dentflow.example/?go=${encodeURIComponent(`#/dept/${design}/requests`)}\n`), body);
    });
  } finally { await smtp.close(); }
});

test('CSP reports: invented directive names cannot crowd out a real directive', async () => {
  await withServer({}, async (d) => {
    const post = (directive) => fetch(d.base + '/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report' }, body: JSON.stringify({ 'csp-report': { 'violated-directive': directive, 'blocked-uri': 'inline', 'document-uri': d.base + '/' } }) });
    for (let i = 0; i < 150; i++) assert.equal((await post(`junk-${i}`)).status, 204);
    assert.equal((await post('worker-src')).status, 204);
    await wait(100);
    assert.equal(d.logs.filter((l) => l.includes('CSP report: worker-src')).length, 1, 'the real directive is still logged on its first report');
    assert.equal(d.logs.filter((l) => l.includes('CSP report: other')).length, 1, 'all invented names share one bucket');
    // a CSP2-style value ("style-src 'self'") counts under its directive name
    assert.equal((await post("style-src-elem 'self'")).status, 204);
    await wait(100);
    assert.equal(d.logs.filter((l) => l.includes('CSP report: style-src-elem ')).length, 1);
  });
});

test('an unknown TRUST_PROXY value is reported at start-up and treated as unset (review M5)', async () => {
  await withServer({ env: { TRUST_PROXY: 'Cloudflare' } }, async (d) => {
    assert.ok(d.logs.some((l) => l.includes('TRUST_PROXY: "Cloudflare" is not a known value. Use 1 or cloudflare, written exactly like that. Client addresses are taken from the connection.')), d.logs.join('\n'));
    const admin = await as(d, 'admin');
    assert.equal(await loginIp(d, admin, 'dlead', { 'cf-connecting-ip': '3.3.3.3', 'x-forwarded-for': '9.9.9.9' }), '127.0.0.1');
  });
  for (const v of ['1', 'cloudflare']) await withServer({ env: { TRUST_PROXY: v } }, async (d) => assert.ok(!d.logs.some((l) => l.includes('TRUST_PROXY:')), v));
});