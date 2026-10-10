// Task 6: static files, headers and the CSP report endpoint (spec 17.4, A11).
// Run: node --test tests/api/static-files.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const CSP_REPORT_ONLY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report";
const PUBLIC = path.join(REPO_ROOT, 'public');

let d, base, dlead, admin, fileId;

// every file under public/, as a URL path relative to the site root
function walk(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), prefix + e.name + '/') : [prefix + e.name]));
}
async function get(p, headers = {}) {
  const res = await fetch(base + p, { headers, redirect: 'manual' });
  return { status: res.status, headers: res.headers, text: await res.text() };
}
const statOf = (rel) => fs.statSync(path.join(PUBLIC, rel));

before(async () => {
  d = await startDemo(); base = d.base;
  admin = await as(d, 'admin'); dlead = await as(d, 'dlead');
  const dept = (await dlead.req('GET', '/api/me')).json.user.department_id;
  const pid = (await createProject(admin, { name: 'Static files project', department_id: dept })).json.id;
  const up = await dlead.upload(`/api/upload?kind=paper&project=${pid}`, 'plan.pdf', Buffer.from('%PDF-1.4 test'));
  assert.equal(up.status, 200, up.text);
  fileId = up.json.id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('every public file is served with a MIME type and nosniff', async () => {
  const files = walk(PUBLIC);
  assert.ok(files.length >= 10, 'public/ should not be empty');
  for (const f of files) {
    const r = await get('/' + f);
    assert.equal(r.status, 200, f);
    assert.ok(r.headers.get('content-type'), f);
    assert.notEqual(r.headers.get('content-type'), 'application/octet-stream', f);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', f);
  }
});

test('ETag/304/HEAD/Content-Length', async () => {
  const r = await get('/manifest.webmanifest'); const et = r.headers.get('etag');
  assert.match(et, /^W\/"[0-9a-f]+-[0-9a-f]+"$/);
  const st = statOf('manifest.webmanifest');
  assert.equal(et, `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`);
  assert.ok(r.headers.get('last-modified'));
  assert.equal(Number(r.headers.get('content-length')), st.size);
  assert.equal(r.headers.get('content-type'), 'application/manifest+json');
  const n = await get('/manifest.webmanifest', { 'if-none-match': et });
  assert.equal(n.status, 304); assert.equal(n.text, ''); assert.equal(n.headers.get('etag'), et);
  assert.equal((await get('/manifest.webmanifest', { 'if-none-match': 'W/"0-0", ' + et })).status, 304, 'a list of tags matches too');
  assert.equal((await get('/manifest.webmanifest', { 'if-none-match': 'W/"0-0"' })).status, 200, 'a different tag is a full response');
  const h = await fetch(base + '/manifest.webmanifest', { method: 'HEAD' });
  assert.equal(h.status, 200); assert.equal(await h.text(), ''); assert.equal(Number(h.headers.get('content-length')), st.size); assert.equal(h.headers.get('etag'), et);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.equal((await get('/icon-512.png')).headers.get('cache-control'), 'no-cache');
  const js = await get('/js/core.js');
  assert.equal(js.headers.get('cache-control'), 'no-cache');
  assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8', 'ES modules are served as JavaScript');
});

test('/fonts/* is cached for a year, immutable; a missing font is still 404', async () => {
  // the real self-hosted fonts (Task 16); nothing is written into public/fonts
  for (const name of ['ibm-plex-sans-var-latin-v1.woff2', 'ibm-plex-sans-arabic-400-v1.woff2', 'ibm-plex-sans-arabic-600-v1.woff2']) {
    const r = await fetch(base + '/fonts/' + name);
    assert.equal(r.status, 200, name);
    const body = Buffer.from(await r.arrayBuffer());
    assert.equal(body.toString('latin1', 0, 4), 'wOF2', name);
    assert.equal(body.length, statOf('fonts/' + name).size, name);
    assert.equal(r.headers.get('content-type'), 'font/woff2', name);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable', name);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', name);
  }
  // the licence beside the fonts is cached the same way (a changed file gets a new name)
  assert.equal((await get('/fonts/ofl.txt')).headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal((await get('/fonts/ibm-plex-sans-var-latin-v0.woff2')).status, 404, 'a missing font is still 404');
});

test('C1 (Task A6): the two handwriting fonts for typed signatures are TrueType files served as font/ttf, cached like the others', async () => {
  for (const name of ['dancing-script-var-v1.ttf', 'aref-ruqaa-400-v1.ttf']) {
    const r = await fetch(base + '/fonts/' + name);
    assert.equal(r.status, 200, name);
    const body = Buffer.from(await r.arrayBuffer());
    assert.equal(body.toString('hex', 0, 4), '00010000', `${name} starts like a TrueType font`);
    assert.equal(body.length, statOf('fonts/' + name).size, name);
    assert.equal(r.headers.get('content-type'), 'font/ttf', name);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=31536000, immutable', name);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', name);
  }
  for (const name of ['dancing-script-ofl.txt', 'aref-ruqaa-ofl.txt']) {
    const r = await get('/fonts/' + name);
    assert.equal(r.status, 200, name);
    assert.match(r.text, /SIL OPEN FONT LICENSE Version 1\.1/, name);
  }
});

test('unknown types, missing files, directories, traversal, bad % -> 404/404/404/404/400', async () => {
  assert.equal((await get('/nope.zzz')).status, 404);
  assert.equal((await get('/missing.css')).status, 404);
  assert.equal((await get('/..%2f..%2fserver.js')).status, 404);
  assert.equal((await get('/%2e%2e/server.js')).status, 404);
  assert.equal((await get('/icons.js/')).status, 404, 'a missing file with a trailing slash');
  assert.equal((await get('/%E0%A4%A')).status, 400);
  assert.equal((await get('/%')).status, 400);
  assert.equal((await get('/a%00b.js')).status, 404, 'a NUL byte in the path is a plain 404, not a crash');
  // a directory with an extension in its name is not a file
  const dir = path.join(PUBLIC, 'zz-task6-dir.css'); fs.mkdirSync(dir);
  try { assert.equal((await get('/zz-task6-dir.css')).status, 404); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('HTML only: CSP report-only, frame and referrer headers; SPA fallback', async () => {
  for (const p of ['/', '/index.html', '/dept/1']) {
    const r = await get(p);
    assert.equal(r.status, 200, p);
    assert.match(r.headers.get('content-type'), /^text\/html/);
    assert.equal(r.headers.get('content-security-policy-report-only'), CSP_REPORT_ONLY, p);
    assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
    assert.equal(r.headers.get('referrer-policy'), 'same-origin', p);
    assert.equal(r.headers.get('content-security-policy'), null, 'report-only: nothing is enforced yet');
  }
  const m = await get('/manifest.webmanifest');
  for (const h of ['content-security-policy-report-only', 'x-frame-options', 'referrer-policy']) assert.equal(m.headers.get(h), null, h);
  assert.equal((await get('/js/core.js')).headers.get('content-security-policy-report-only'), null);
  // never on file or media routes (Chrome's PDF viewer)
  const view = await dlead.req('GET', `/api/files/${fileId}/view`);
  assert.equal(view.status, 200);
  assert.equal(view.headers.get('content-security-policy-report-only'), null);
});

test('/api/csp-report: 204, logs one line per directive per minute, 413 above 8 KB, never 500, no Origin check', async () => {
  const body = JSON.stringify({ 'csp-report': { 'violated-directive': 'style-src-attr', 'blocked-uri': 'inline', 'document-uri': base + '/' } });
  const post = (b, h = {}) => fetch(base + '/api/csp-report', { method: 'POST', headers: { 'content-type': 'application/csp-report', origin: 'http://evil.example', ...h }, body: b });
  const lines = (needle) => d.logs.filter((l) => l.includes(needle));
  assert.equal((await post(body)).status, 204);
  assert.equal((await post(body)).status, 204);
  assert.equal(lines('CSP report: style-src-attr inline /').length, 1, 'the second identical report is not logged again');
  assert.match(lines('CSP report: style-src-attr inline /')[0], /\(1 total\)$/);
  // another directive is logged at once, and the running total counts every report
  const other = JSON.stringify({ 'csp-report': { 'effective-directive': 'script-src-elem', 'blocked-uri': base + '/x.js?token=secret', 'document-uri': base + '/dept/1?a=b' } });
  assert.equal((await post(other)).status, 204);
  const l2 = lines('CSP report: script-src-elem');
  assert.equal(l2.length, 1); assert.match(l2[0], /\(3 total\)$/); assert.ok(!l2[0].includes('secret') && !l2[0].includes('a=b'), 'query strings never reach the log');
  assert.ok(l2[0].includes(' /dept/1 '), l2[0]);
  // the Reporting API shape is understood too
  const rep = JSON.stringify([{ type: 'csp-violation', body: { effectiveDirective: 'img-src', blockedURL: 'data', documentURL: base + '/' } }]);
  assert.equal((await post(rep, { 'content-type': 'application/reports+json' })).status, 204);
  assert.equal(lines('CSP report: img-src').length, 1);
  // a hostile value cannot add log lines or flood
  const evil = JSON.stringify({ 'csp-report': { 'violated-directive': 'evil\nFAKE LINE', 'blocked-uri': 'x'.repeat(5000), 'document-uri': '/' } });
  assert.equal((await post(evil)).status, 204);
  assert.equal(d.logs.filter((l) => l.startsWith('FAKE LINE')).length, 0);
  assert.ok(d.logs.filter((l) => l.includes('CSP report:')).every((l) => l.length < 600));
  // size and garbage
  assert.equal((await post('x'.repeat(8 * 1024 + 1))).status, 413);
  assert.equal((await post('x'.repeat(2 * 1024 * 1024))).status, 413);
  assert.equal((await post('{bad')).status, 400);
  assert.equal((await post('')).status, 400);
  assert.equal((await post('[]')).status, 400);
  assert.equal((await post('{"hello":1}')).status, 400);
  assert.equal((await post('null')).status, 400);
  assert.equal((await post(body, { origin: 'null' })).status, 204, 'any Origin is fine for this one route');
  assert.equal((await fetch(base + '/api/csp-report', { method: 'POST' })).status, 400, 'an empty body without any header');
  // exactly 8 KB is accepted
  const pad = 8192 - Buffer.byteLength(JSON.stringify({ 'csp-report': { 'violated-directive': 'font-src', 'blocked-uri': '' } }));
  const edge = JSON.stringify({ 'csp-report': { 'violated-directive': 'font-src', 'blocked-uri': 'y'.repeat(pad) } });
  assert.equal(Buffer.byteLength(edge), 8192);
  assert.equal((await post(edge)).status, 204);
  // other methods and other routes keep their rules
  assert.equal((await fetch(base + '/api/csp-report')).status, 404);
  assert.equal((await fetch(base + '/api/files', { method: 'POST', headers: { origin: 'http://evil.example' }, body: '{}' })).status, 403, 'the Origin check still guards every other route');
  assert.deepEqual(d.errors(), []);
});

test('the server still answers after all of that', async () => {
  assert.equal((await get('/')).status, 200);
  assert.equal((await dlead.req('GET', '/api/me')).status, 200);
});
