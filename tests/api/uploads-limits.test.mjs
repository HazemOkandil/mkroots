// Task 31 (spec 17.18 "Limits"): MAX_UPLOAD_MB and MAX_MEDIA_MB are read safely (a typo or a negative number keeps the default,
// a small number is raised to the floor), /api/me reports both, and /api/upload refuses an announced oversize file with 413
// before reading any of it.
// Run: node --test tests/api/uploads-limits.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';

async function limits(env) {
  const d = await startDemo({ env });
  try {
    const me = (await (await as(d, 'dmem')).req('GET', '/api/me')).json;
    return [me.upload_limit_mb, me.media_limit_mb];
  } finally { await d.stop(); assert.deepEqual(d.errors(), []); }
}

test('limits: defaults, NaN-safe parsing and floors', async () => {
  assert.deepEqual(await limits({}), [200, 1024]);
  assert.deepEqual(await limits({ MAX_UPLOAD_MB: 'abc', MAX_MEDIA_MB: '-3' }), [200, 1024]);
  assert.deepEqual(await limits({ MAX_UPLOAD_MB: '5', MAX_MEDIA_MB: '20' }), [10, 50]);
  assert.deepEqual(await limits({ MAX_UPLOAD_MB: '300', MAX_MEDIA_MB: '2048' }), [300, 2048]);
});

// Send only the headers of an upload (Content-Length says how big) and never the body: the answer must come anyway.
function headersOnly(base, path, cookie, length) {
  return new Promise((resolve, reject) => {
    const req = http.request(base + path, { method: 'POST', headers: { cookie, 'x-file-name': encodeURIComponent('big.pdf'), 'content-type': 'application/octet-stream', 'content-length': String(length) } }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (c) => { t += c; }); res.on('end', () => { req.destroy(); resolve({ status: res.statusCode, text: t, connection: res.headers.connection }); });
    });
    const timer = setTimeout(() => { req.destroy(); reject(new Error('no answer without the body: the server waited for it')); }, 5000);
    req.on('close', () => clearTimeout(timer));
    req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
    req.flushHeaders();
  });
}

test('MAX_UPLOAD_MB=10: an announced 11 MiB upload gets 413 before any body is read; smaller files still upload', async () => {
  const d = await startDemo({ env: { MAX_UPLOAD_MB: '10' } });
  try {
    const dmem = await as(d, 'dmem');
    const r = await headersOnly(d.base, '/api/upload?kind=submission', dmem.cookie, 11 * 1048576);
    assert.equal(r.status, 413, r.text);
    const err = JSON.parse(r.text).error;
    assert.ok(err.includes('10 MB'), err);
    assert.equal(r.connection, 'close');
    // the size is rounded up, so a file just over the limit never reads "10 MB; the limit is 10 MB" (review M3)
    const near = await headersOnly(d.base, '/api/upload?kind=submission', dmem.cookie, Math.round(10.4 * 1048576));
    assert.equal(near.status, 413, near.text);
    assert.equal(JSON.parse(near.text).error, 'This file is 11 MB; the limit is 10 MB. Export a smaller version and try again.');
    // a file under the limit still uploads
    const ok = await dmem.upload('/api/upload?kind=submission', 'small.pdf', Buffer.from('%PDF-1.4\n'));
    assert.equal(ok.status, 200, ok.text);
    // the server is still fine
    assert.equal((await dmem.req('GET', '/api/me')).status, 200);
  } finally { await d.stop(); }
  assert.deepEqual(d.errors(), []);
});
