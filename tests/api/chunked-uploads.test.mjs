// Task 33 (decision 18, spec 17.18 "Pieces"): files over 50 MiB go up in pieces through /api/uploads, with the same checks as the
// direct routes (one shared check and one shared finish function), resumable from GET received, at most 3 open per person, kept in
// DATA_DIR/upload-partials (never inside uploads/, so never in a backup), and swept after 24 h at start-up and hourly.
// Run: node --test tests/api/chunked-uploads.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';

const MiB = 1048576, PIECE = 52428800;
const ARCHIVED = 'This project is archived. Ask the coordinator to restore it first.';
const TOO_MANY = 'You already have 3 uploads in progress. Wait for one to finish.';
const NOT_NEXT = 'This piece does not continue the upload.';
const DESIGN = 1, SITE = 2;
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// generated content: a 7-byte pattern, so a piece written at the wrong place changes the bytes (50 MiB is not a multiple of 7)
const gen = (n) => Buffer.alloc(n, 'DentFlw');
const res = (r) => [r.status, r.json && r.json.error];

let d, admin, ceo, dlead, dmem, slead, mkt, proj;
before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); ceo = await as(d, 'ceo'); dlead = await as(d, 'dlead'); dmem = await as(d, 'dmem'); slead = await as(d, 'slead'); mkt = await as(d, 'mkt');
  proj = (await createProject(admin, { name: 'T33 pieces project', department_id: DESIGN })).json.id; assert.ok(proj);
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const begin = (c, body) => c.req('POST', '/api/uploads', body);
const put = (c, id, offset, buf) => c.req('PUT', `/api/uploads/${id}?offset=${offset}`, undefined, { raw: buf, headers: { 'content-type': 'application/octet-stream' } });
const partials = (dir = d.dataDir) => { try { return fs.readdirSync(path.join(dir, 'upload-partials')); } catch { return []; } };
// send all of buf in pieces, then complete
async function whole(c, body, buf) {
  const s = await begin(c, { ...body, size: buf.length }); assert.equal(s.status, 200, s.text);
  for (let off = 0; off < buf.length; off += PIECE) { const r = await put(c, s.json.id, off, buf.subarray(off, off + PIECE)); assert.equal(r.status, 200, r.text); }
  return [s.json.id, await c.req('POST', `/api/uploads/${s.json.id}/complete`, {})];
}
const cancelAll = async (c, ids) => { for (const id of ids) await c.req('DELETE', `/api/uploads/${id}`); };

test('a 120 MiB paper goes up in 3 pieces, resumes from GET received, and is listed with its size; the bytes match by sha256', async () => {
  const buf = gen(120 * MiB);
  const s = await begin(dlead, { target: 'file', name: 'big-plan.pdf', size: buf.length, params: { kind: 'paper', project: proj, title: 'Big plan' } });
  assert.equal(s.status, 200, s.text);
  assert.match(s.json.id, /^[0-9a-f]{32}$/);
  assert.equal(s.json.piece_size, PIECE);
  const id = s.json.id;
  let r = await put(dlead, id, 0, buf.subarray(0, PIECE)); assert.deepEqual([r.status, r.json], [200, { received: PIECE }]);
  r = await put(dlead, id, PIECE, buf.subarray(PIECE, 2 * PIECE)); assert.deepEqual([r.status, r.json], [200, { received: 2 * PIECE }]);
  // piece 2 again at the same offset (a retry after the answer was lost): refused, nothing appended
  r = await put(dlead, id, PIECE, buf.subarray(PIECE, 2 * PIECE)); assert.deepEqual(res(r), [409, NOT_NEXT]);
  // complete before everything is there: refused
  assert.equal((await dlead.req('POST', `/api/uploads/${id}/complete`, {})).status, 409);
  // resume: ask how much arrived, send from there
  r = await dlead.req('GET', `/api/uploads/${id}`); assert.deepEqual([r.status, r.json], [200, { received: 2 * PIECE, size: buf.length }]);
  r = await put(dlead, id, r.json.received, buf.subarray(2 * PIECE)); assert.deepEqual([r.status, r.json], [200, { received: buf.length }]);
  const done = await dlead.req('POST', `/api/uploads/${id}/complete`, {});
  assert.equal(done.status, 200, done.text);
  assert.deepEqual(Object.keys(done.json).sort(), ['id', 'name', 'size'], 'the same JSON as /api/upload');
  assert.equal(done.json.name, 'big-plan.pdf'); assert.equal(done.json.size, 120 * MiB);
  const g = (await dlead.req('GET', `/api/projects/${proj}`)).json;
  const row = g.papers.find((f) => f.id === done.json.id);
  assert.ok(row, 'listed in the project papers');
  assert.equal(row.size, 120 * MiB); assert.equal(row.title, 'Big plan'); assert.equal(row.mime, 'application/pdf'); assert.equal(row.project_id, proj); assert.equal(row.department_id, DESIGN);
  assert.match(row.stored_name, /^[0-9a-f]{24}\.pdf$/, 'the stored name is made by the server');
  const dl = await fetch(`${d.base}/api/files/${done.json.id}/download`, { headers: { cookie: dlead.cookie } });
  assert.equal(dl.status, 200);
  assert.equal(sha(Buffer.from(await dl.arrayBuffer())), sha(buf), 'the bytes match');
  // the same activity and notification as a direct upload
  const act = (await admin.req('GET', '/api/activity?limit=20')).json;
  const items = act.items || act.activity || act;
  assert.ok(Array.isArray(items) && items.some((a) => a.action === 'paper_uploaded' && a.entity_id === done.json.id), 'paper_uploaded is logged');
  assert.ok((await ceo.req('GET', '/api/notifications')).json.notifications.some((n) => n.type === 'paper' && n.title.includes('Big plan')), 'oversight is told');
  // the partial and its open record are gone; only the kept reply (1 h) is left
  assert.deepEqual(partials().filter((f) => f.startsWith(id)), [`${id}.done.json`]);
  assert.deepEqual((await dlead.req('GET', `/api/uploads/${id}`)).json, { received: buf.length, size: buf.length, done: true });
});

test('a chunked upload and a direct upload of the same paper make the same row', async () => {
  const buf = Buffer.from('%PDF-1.4\n%same row\n');
  const direct = await dmem.upload(`/api/upload?kind=paper&project=${proj}&title=Same`, 'same.pdf', buf); assert.equal(direct.status, 200, direct.text);
  const [, piece] = await whole(dmem, { target: 'file', name: 'same.pdf', params: { kind: 'paper', project: String(proj), title: 'Same' } }, buf);
  assert.equal(piece.status, 200, piece.text);
  assert.deepEqual(Object.keys(piece.json).sort(), Object.keys(direct.json).sort());
  const papers = (await dmem.req('GET', `/api/projects/${proj}`)).json.papers;
  const pick = (f) => { const { id, stored_name, created_at, ...rest } = papers.find((x) => x.id === f); return rest; };
  assert.deepEqual(pick(piece.json.id), pick(direct.json.id));
});

test('concurrent PUTs to the same offset: exactly one is taken, the file is not corrupted', async () => {
  const buf = gen(5 * MiB);
  const s = await begin(dmem, { target: 'file', name: 'race.pdf', size: buf.length, params: { kind: 'paper', project: proj, title: 'Race' } });
  assert.equal(s.status, 200, s.text);
  const both = await Promise.all([put(dmem, s.json.id, 0, buf), put(dmem, s.json.id, 0, buf)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], both.map((r) => r.text).join(' / '));
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${s.json.id}`)).json, { received: buf.length, size: buf.length });
  const done = await dmem.req('POST', `/api/uploads/${s.json.id}/complete`, {}); assert.equal(done.status, 200, done.text);
  const dl = await fetch(`${d.base}/api/files/${done.json.id}/download`, { headers: { cookie: dmem.cookie } });
  assert.equal(sha(Buffer.from(await dl.arrayBuffer())), sha(buf));
});

test('a piece cut off half way keeps what arrived; GET received and a resend from there give the right file', async () => {
  const buf = gen(8 * MiB);
  const s = await begin(dmem, { target: 'file', name: 'cut.pdf', size: buf.length, params: { kind: 'paper', project: proj, title: 'Cut' } });
  assert.equal(s.status, 200, s.text);
  await new Promise((resolve) => {
    const req = http.request(`${d.base}/api/uploads/${s.json.id}?offset=0`, { method: 'PUT', headers: { cookie: dmem.cookie, 'content-type': 'application/octet-stream', 'content-length': String(buf.length) } });
    req.on('error', () => resolve()); req.on('close', () => resolve());
    req.write(buf.subarray(0, 3 * MiB), () => setTimeout(() => req.destroy(), 300)); // the connection drops after 3 MiB
  });
  let got;
  const end = Date.now() + 5000;
  for (;;) { // the server notices the drop and closes the partial
    got = (await dmem.req('GET', `/api/uploads/${s.json.id}`)).json;
    const r = await put(dmem, s.json.id, got.received, buf.subarray(got.received));
    if (r.status === 200) { assert.deepEqual(r.json, { received: buf.length }); break; }
    assert.equal(r.status, 409, r.text);
    assert.ok(Date.now() < end, 'the cut piece is released within 5 s');
    await new Promise((x) => setTimeout(x, 100));
  }
  assert.ok(got.received <= 3 * MiB, `kept at most what was sent (${got.received})`);
  const done = await dmem.req('POST', `/api/uploads/${s.json.id}/complete`, {}); assert.equal(done.status, 200, done.text);
  const dl = await fetch(`${d.base}/api/files/${done.json.id}/download`, { headers: { cookie: dmem.cookie } });
  assert.equal(sha(Buffer.from(await dl.arrayBuffer())), sha(buf));
});

test('at most 3 open uploads per person: the 4th gives 429; DELETE removes the partial and frees the slot', async () => {
  const body = { target: 'file', name: 'slot.pdf', size: 10, params: { kind: 'paper', project: proj, title: 'Slot' } };
  const ids = [];
  for (let i = 0; i < 3; i++) { const r = await begin(dmem, body); assert.equal(r.status, 200, r.text); ids.push(r.json.id); }
  assert.deepEqual(res(await begin(dmem, body)), [429, TOO_MANY]);
  // someone else is not affected
  const other = await begin(dlead, body); assert.equal(other.status, 200, other.text);
  assert.equal((await put(dmem, ids[0], 0, Buffer.from('12345'))).status, 200);
  assert.ok(partials().includes(ids[0]), 'the partial is on disk');
  const del = await dmem.req('DELETE', `/api/uploads/${ids[0]}`); assert.deepEqual([del.status, del.json], [200, { ok: true }]);
  assert.deepEqual(partials().filter((f) => f.startsWith(ids[0])), [], 'DELETE removed the partial and its record');
  assert.equal((await dmem.req('GET', `/api/uploads/${ids[0]}`)).status, 404);
  const again = await begin(dmem, body); assert.equal(again.status, 200, 'the slot is free again');
  await cancelAll(dmem, [...ids.slice(1), again.json.id]); await cancelAll(dlead, [other.json.id]);
});

test('another person gets 404 on every /api/uploads/:id route; a malformed id is 404 and touches nothing', async () => {
  const s = await begin(dmem, { target: 'file', name: 'mine.pdf', size: 4, params: { kind: 'paper', project: proj, title: 'Mine' } }); assert.equal(s.status, 200, s.text);
  const id = s.json.id;
  for (const c of [dlead, admin]) {
    assert.equal((await put(c, id, 0, Buffer.from('abcd'))).status, 404, 'PUT');
    assert.equal((await c.req('GET', `/api/uploads/${id}`)).status, 404, 'GET');
    assert.equal((await c.req('POST', `/api/uploads/${id}/complete`, {})).status, 404, 'complete');
    assert.equal((await c.req('DELETE', `/api/uploads/${id}`)).status, 404, 'DELETE');
  }
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${id}`)).json, { received: 0, size: 4 }, 'nothing was written or removed');
  for (const bad of ['abc', id.toUpperCase(), id + '0', '..%2F..%2Fdentflow.db', '%2e%2e', id.slice(0, 31) + 'g']) {
    assert.equal((await dmem.req('GET', `/api/uploads/${bad}`)).status, 404, bad);
    assert.equal((await put(dmem, bad, 0, Buffer.from('x'))).status, 404, bad);
  }
  await cancelAll(dmem, [id]);
});

test('sizes: the declared total is checked at POST (413), each piece at most 50 MiB, never past the declared size', async () => {
  const big = await begin(dmem, { target: 'file', name: 'huge.pdf', size: 250 * MiB, params: { kind: 'paper', project: proj, title: 'Huge' } });
  assert.equal(big.status, 413, big.text); assert.ok(big.json.error.includes('200 MB'), big.json.error);
  assert.deepEqual(res(await begin(dmem, { target: 'media', name: 'huge.mp4', size: 1025 * MiB, params: { line: 'turnkey', project: proj } })).slice(0, 1), [413]);
  for (const size of [0, -1, 1.5, '12', null]) assert.equal((await begin(dmem, { target: 'file', name: 'x.pdf', size, params: { kind: 'paper', project: proj } })).status, 400, String(size));
  assert.equal((await begin(dmem, { target: 'other', name: 'x.pdf', size: 3, params: {} })).status, 400);
  const s = await begin(dmem, { target: 'file', name: 'ten.pdf', size: 10, params: { kind: 'paper', project: proj, title: 'Ten' } }); assert.equal(s.status, 200);
  // past the declared size, announced: 413, nothing written
  assert.equal((await put(dmem, s.json.id, 0, Buffer.alloc(11, 1))).status, 413);
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${s.json.id}`)).json, { received: 0, size: 10 });
  // past the declared size with no Content-Length (chunked): stopped while streaming, nothing kept
  const stream = new ReadableStream({ start(ctl) { ctl.enqueue(new Uint8Array(6)); ctl.enqueue(new Uint8Array(6)); ctl.close(); } });
  const r = await fetch(`${d.base}/api/uploads/${s.json.id}?offset=0`, { method: 'PUT', headers: { cookie: dmem.cookie, 'content-type': 'application/octet-stream' }, body: stream, duplex: 'half' }).catch((e) => ({ status: 'reset', e }));
  assert.ok(r.status === 413 || r.status === 'reset', String(r.status));
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${s.json.id}`)).json, { received: 0, size: 10 });
  // a piece announced over 50 MiB: 413 before any body is read
  const s2 = await begin(dmem, { target: 'file', name: 'hundred.pdf', size: 100 * MiB, params: { kind: 'paper', project: proj, title: 'Hundred' } }); assert.equal(s2.status, 200);
  const h = await new Promise((resolve, reject) => {
    const req = http.request(`${d.base}/api/uploads/${s2.json.id}?offset=0`, { method: 'PUT', headers: { cookie: dmem.cookie, 'content-type': 'application/octet-stream', 'content-length': String(PIECE + 1) } }, (rs) => {
      let t = ''; rs.setEncoding('utf8'); rs.on('data', (c) => { t += c; }); rs.on('end', () => { req.destroy(); resolve({ status: rs.statusCode, text: t }); });
    });
    const timer = setTimeout(() => { req.destroy(); reject(new Error('no answer without the body')); }, 5000);
    req.on('close', () => clearTimeout(timer)); req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); }); req.flushHeaders();
  });
  assert.equal(h.status, 413, h.text);
  // the right bytes still go in afterwards
  assert.deepEqual((await put(dmem, s.json.id, 0, Buffer.from('0123456789'))).json, { received: 10 });
  await cancelAll(dmem, [s.json.id, s2.json.id]);
});

test('permission failures at POST give the same answer as the direct route', async () => {
  const siteProj = (await createProject(admin, { name: 'T33 site project', department_id: SITE })).json.id;
  const cases = [
    [dmem, 'file', { kind: 'paper', project: String(siteProj), title: 'x' }, 'x.pdf', '/api/upload'],
    [dmem, 'file', { kind: 'document', title: 'x' }, 'x.pdf', '/api/upload'],
    [dmem, 'file', { kind: 'nonsense' }, 'x.pdf', '/api/upload'],
    [dmem, 'file', { kind: 'paper', department: 'abc' }, 'x.pdf', '/api/upload'],
    [dmem, 'media', { line: 'trading' }, 'x.jpg', '/api/mkt/upload'],
    [dmem, 'media', { line: 'turnkey', project: String(siteProj) }, 'x.jpg', '/api/mkt/upload'],
    [mkt, 'media', { line: 'turnkey', project: String(proj) }, 'x.exe', '/api/mkt/upload'],
  ];
  for (const [c, target, params, name, direct] of cases) {
    const a = await c.upload(`${direct}?${new URLSearchParams(params)}`, name, Buffer.from('abc'));
    const b = await begin(c, { target, name, size: 3, params });
    assert.ok(a.status >= 400, `${direct} ${JSON.stringify(params)} is refused (${a.status})`);
    assert.deepEqual(res(b), res(a), `${target} ${JSON.stringify(params)} ${name}`);
  }
  assert.deepEqual(res(await begin(dmem, { target: 'file', name: 'x.pdf', size: 3, params: { kind: 'paper', project: String(siteProj) } })).slice(0, 1), [403]);
  // the direct route's order: permission first, then the size itself (review M6)
  for (const size of [0, null, 'abc']) assert.deepEqual(res(await begin(dmem, { target: 'file', name: 'x.pdf', size, params: { kind: 'document', title: 'x' } })), [403, 'Only the coordinator or CEO can upload shared documents.'], String(size));
});

test('abandoned uploads (nothing written for 30 min) no longer hold the 3 places; a recent one still does', async () => {
  const body = { target: 'file', name: 'gone.pdf', size: 10, params: { kind: 'paper', project: proj, title: 'Gone' } };
  const ids = [];
  for (let i = 0; i < 3; i++) { const r = await begin(dlead, body); assert.equal(r.status, 200, r.text); ids.push(r.json.id); }
  assert.equal((await put(dlead, ids[0], 0, Buffer.from('abc'))).status, 200);
  assert.deepEqual(res(await begin(dlead, body)), [429, TOO_MANY]);
  const back = (Date.now() - 31 * 60e3) / 1000;
  for (const id of ids) fs.utimesSync(path.join(d.dataDir, 'upload-partials', id), back, back); // a closed tab, a crash: nothing more arrived
  const fourth = await begin(dlead, body); assert.equal(fourth.status, 200, fourth.text);
  for (const id of ids) { assert.equal((await dlead.req('GET', `/api/uploads/${id}`)).status, 404); assert.deepEqual(partials().filter((f) => f.startsWith(id)), []); }
  // a recent upload still counts: two more are fine, the next one is not
  const more = [(await begin(dlead, body)).json.id, (await begin(dlead, body)).json.id];
  assert.deepEqual(res(await begin(dlead, body)), [429, TOO_MANY]);
  // only the caller's own are cleared: someone else's old upload is left alone
  const other = await begin(dmem, body); assert.equal(other.status, 200);
  fs.utimesSync(path.join(d.dataDir, 'upload-partials', other.json.id), back, back);
  await cancelAll(dlead, [fourth.json.id, ...more]);
  const last = await begin(dlead, body); assert.equal(last.status, 200);
  assert.ok(partials().includes(other.json.id), 'another person\'s partial is not touched by my POST');
  await cancelAll(dmem, [other.json.id]); await cancelAll(dlead, [last.json.id]);
});

test('a lost complete reply: complete again gives the same JSON and no second row; GET says done; others get 404', async () => {
  const buf = Buffer.from('%PDF-1.4\n%complete twice\n');
  const [id, first] = await whole(dmem, { target: 'file', name: 'twice.pdf', params: { kind: 'paper', project: proj, title: 'Twice' } }, buf);
  assert.equal(first.status, 200, first.text);
  const again = await dmem.req('POST', `/api/uploads/${id}/complete`, {});
  assert.deepEqual([again.status, again.json], [200, first.json], 'the same reply');
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${id}`)).json, { received: buf.length, size: buf.length, done: true });
  assert.deepEqual(res(await put(dmem, id, buf.length, Buffer.from('x'))), [409, NOT_NEXT]);
  assert.equal((await dmem.req('GET', `/api/projects/${proj}`)).json.papers.filter((f) => f.title === 'Twice').length, 1, 'exactly one row');
  for (const c of [dlead, admin]) {
    assert.equal((await c.req('GET', `/api/uploads/${id}`)).status, 404);
    assert.equal((await c.req('POST', `/api/uploads/${id}/complete`, {})).status, 404);
    assert.equal((await c.req('DELETE', `/api/uploads/${id}`)).status, 404);
  }
  assert.ok(partials().includes(`${id}.done.json`) && !partials().includes(id) && !partials().includes(`${id}.json`), partials().join(', '));
  // a finished upload does not hold one of the 3 places
  const body = { target: 'file', name: 'x.pdf', size: 3, params: { kind: 'paper', project: proj, title: 'x' } };
  const three = []; for (let i = 0; i < 3; i++) { const r = await begin(dmem, body); assert.equal(r.status, 200, r.text); three.push(r.json.id); }
  await cancelAll(dmem, three);
  // DELETE of a finished upload drops only the kept reply, never the saved file
  assert.deepEqual((await dmem.req('DELETE', `/api/uploads/${id}`)).json, { ok: true });
  assert.equal((await dmem.req('GET', `/api/uploads/${id}`)).status, 404);
  assert.equal((await fetch(`${d.base}/api/files/${first.json.id}/download`, { headers: { cookie: dmem.cookie } })).status, 200);
});

test('a PUT that stalls mid-body (open socket, nothing more sent) is cut off after PIECE_IDLE_MS; the resume then goes in and completes', async () => {
  const s = await startDemo({ env: { PIECE_IDLE_MS: '1500' } });
  const stalled = [];
  try {
    const m = await as(s, 'dmem'); const a = await as(s, 'admin');
    const pid = (await createProject(a, { name: 'T33 stall', department_id: DESIGN })).json.id;
    const buf = gen(10 * MiB);
    const b = await begin(m, { target: 'file', name: 'stall.pdf', size: buf.length, params: { kind: 'paper', project: pid, title: 'Stall' } }); assert.equal(b.status, 200, b.text);
    const id = b.json.id;
    // a phone changing network: 1 MiB of a 10 MiB piece, then silence on a socket that stays open
    await new Promise((resolve, reject) => {
      const req = http.request(`${s.base}/api/uploads/${id}?offset=0`, { method: 'PUT', headers: { cookie: m.cookie, 'content-type': 'application/octet-stream', 'content-length': String(buf.length) } });
      req.on('error', () => {}); stalled.push(req);
      req.write(buf.subarray(0, MiB), (e) => (e ? reject(e) : setTimeout(resolve, 200)));
    });
    // while it is held: busy
    const held = await put(m, id, 0, buf);
    assert.deepEqual([held.status, held.json.busy], [409, true], held.text);
    const t0 = Date.now(); let r, got;
    for (;;) {
      got = (await m.req('GET', `/api/uploads/${id}`)).json;
      r = await put(m, id, got.received, buf.subarray(got.received));
      if (r.status === 200) break;
      assert.equal(r.status, 409, r.text);
      assert.ok(Date.now() - t0 < 8000, 'the stalled piece is cut off within a few seconds of PIECE_IDLE_MS');
      await new Promise((x) => setTimeout(x, 200));
    }
    assert.ok(Date.now() - t0 >= 1000, 'not before the idle time');
    assert.ok(got.received > 0 && got.received <= MiB, `what arrived before the stall is kept (${got.received})`);
    assert.deepEqual(r.json, { received: buf.length });
    const done = await m.req('POST', `/api/uploads/${id}/complete`, {}); assert.equal(done.status, 200, done.text);
    const dl = await fetch(`${s.base}/api/files/${done.json.id}/download`, { headers: { cookie: m.cookie } });
    assert.equal(sha(Buffer.from(await dl.arrayBuffer())), sha(buf), 'the bytes match');
  } finally { for (const q of stalled) q.destroy(); await s.stop(); }
  assert.deepEqual(s.errors(), []);
});

test('not enough free disk for the file plus 2 GiB: 507 at POST with a plain message', async () => {
  const s = await startDemo({ env: { MAX_MEDIA_MB: '1000000000' } }); // a limit far above any disk, so only the space check can refuse
  try {
    const m = await as(s, 'dmem'); const a = await as(s, 'admin');
    const pid = (await createProject(a, { name: 'T33 disk', department_id: DESIGN })).json.id;
    const st = fs.statfsSync(s.dataDir), free = Number(st.bavail) * Number(st.bsize);
    const body = (size) => ({ target: 'media', name: 'long-shoot.mp4', size, params: { line: 'turnkey', project: pid } });
    assert.deepEqual(res(await begin(m, body(free))), [507, 'The server is short of space for this file. Tell the coordinator.']);
    assert.deepEqual(res(await begin(m, body(Math.max(1, free - 1024 * MiB)))).slice(0, 1), [507], 'less than 2 GiB would be left');
    const ok = await begin(m, body(10 * MiB)); assert.equal(ok.status, 200, ok.text);
    assert.deepEqual(partials(s.dataDir).filter((f) => /^[0-9a-f]{32}$/.test(f)), [ok.json.id], 'a refused upload leaves nothing behind');
  } finally { await s.stop(); }
  assert.deepEqual(s.errors(), []);
});

test('archived before complete: 409 with the A6 message; a document with a project param is guarded on both routes', async () => {
  const p = (await createProject(admin, { name: 'T33 to archive', department_id: DESIGN })).json.id;
  const buf = Buffer.from('%PDF-1.4\n%archived\n');
  const s = await begin(dmem, { target: 'file', name: 'late.pdf', size: buf.length, params: { kind: 'paper', project: p, title: 'Late' } }); assert.equal(s.status, 200, s.text);
  assert.equal((await put(dmem, s.json.id, 0, buf)).status, 200);
  const m = await begin(mkt, { target: 'media', name: 'late.jpg', size: 3, params: { line: 'turnkey', project: p } }); assert.equal(m.status, 200, m.text);
  assert.equal((await put(mkt, m.json.id, 0, Buffer.from([0xff, 0xd8, 0xff]))).status, 200);
  const doc = await begin(admin, { target: 'file', name: 'doc.pdf', size: 3, params: { kind: 'document', project: p, title: 'Doc' } }); assert.equal(doc.status, 200, doc.text);
  assert.equal((await put(admin, doc.json.id, 0, Buffer.from('abc'))).status, 200);
  assert.equal((await ceo.req('PATCH', `/api/projects/${p}`, { archived: 1 })).status, 200);
  assert.deepEqual(res(await dmem.req('POST', `/api/uploads/${s.json.id}/complete`, {})), [409, ARCHIVED]);
  assert.deepEqual(res(await mkt.req('POST', `/api/uploads/${m.json.id}/complete`, {})), [409, ARCHIVED]);
  assert.deepEqual(res(await admin.req('POST', `/api/uploads/${doc.json.id}/complete`, {})), [409, ARCHIVED]);
  assert.equal((await dmem.req('GET', `/api/projects/${p}`)).json.papers.length, 0, 'nothing was added');
  // the same guard at POST, and on the direct route (Task 10 carry)
  assert.deepEqual(res(await begin(admin, { target: 'file', name: 'doc.pdf', size: 3, params: { kind: 'document', project: p, title: 'Doc' } })), [409, ARCHIVED]);
  assert.deepEqual(res(await admin.upload(`/api/upload?kind=document&project=${p}&title=Doc`, 'doc.pdf', Buffer.from('abc'))), [409, ARCHIVED]);
  assert.deepEqual(res(await admin.upload(`/api/upload?kind=document&project=999999&title=Doc`, 'doc.pdf', Buffer.from('abc'))).slice(0, 1), [404]);
  await cancelAll(dmem, [s.json.id]); await cancelAll(mkt, [m.json.id]); await cancelAll(admin, [doc.json.id]);
});

test('media in pieces: the same JSON, kind and access rules as /api/mkt/upload', async () => {
  const buf = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), gen(64)]);
  const direct = await dmem.upload(`/api/mkt/upload?line=turnkey&project=${proj}&title=Clip`, 'clip.mp4', buf); assert.equal(direct.status, 200, direct.text);
  const [, piece] = await whole(dmem, { target: 'media', name: 'clip.mp4', params: { line: 'turnkey', project: proj, title: 'Clip' } }, buf);
  assert.equal(piece.status, 200, piece.text);
  assert.deepEqual(Object.keys(piece.json).sort(), Object.keys(direct.json).sort());
  assert.equal(piece.json.kind, 'video'); assert.equal(piece.json.size, buf.length);
  assert.equal((await dmem.req('GET', `/api/mkt/media/${piece.json.id}/view`)).status, 200, 'the uploader opens it');
  assert.equal((await mkt.req('GET', `/api/mkt/media/${piece.json.id}/view`)).status, 200, 'Marketing opens it (a pipeline project)');
  assert.equal((await slead.req('GET', `/api/mkt/media/${piece.json.id}/view`)).status, 403, 'another department does not');
});

test('a request "done" file (kind=submission, no project) uploaded in pieces links like a direct one', async () => {
  const id = (await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: 'T33 big layout' })).json.id;
  const [, up] = await whole(slead, { target: 'file', name: 'layout.pdf', params: { kind: 'submission' } }, Buffer.from('%PDF-1.4\n%layout\n'));
  assert.equal(up.status, 200, up.text);
  assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', response: 'Attached', done_file_id: up.json.id })).status, 200);
  const row = (await dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests.find((r) => r.id === id);
  assert.deepEqual({ ...row.done_file }, { id: up.json.id, original_name: 'layout.pdf', can_open: true });
});

test('partials live in upload-partials, never inside uploads/, and a backup does not copy them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-t33bk-'));
  const s2 = await startDemo({ testCopy: false });
  try {
    const a = await as(s2, 'admin'); const m = await as(s2, 'dmem');
    const pid = (await createProject(a, { name: 'T33 backup', department_id: DESIGN })).json.id;
    const s = await begin(m, { target: 'file', name: 'partial.pdf', size: 20, params: { kind: 'paper', project: pid, title: 'P' } }); assert.equal(s.status, 200, s.text);
    assert.equal((await put(m, s.json.id, 0, Buffer.from('0123456789'))).status, 200);
    assert.ok(fs.existsSync(path.join(s2.dataDir, 'upload-partials', s.json.id)), 'the partial is in DATA_DIR/upload-partials');
    const walk = (p) => fs.readdirSync(p, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [e.name + '/', ...walk(path.join(p, e.name)).map((x) => e.name + '/' + x)] : [e.name]));
    assert.deepEqual(walk(path.join(s2.dataDir, 'uploads')).filter((f) => f.includes(s.json.id) || f.includes('partial')), [], 'nothing of it inside uploads/');
    assert.equal((await a.req('PATCH', '/api/settings', { backup_dir: dir })).status, 200);
    assert.equal((await a.req('POST', '/api/backup/run', {})).status, 202);
    const end = Date.now() + 20000; let last = '';
    while (Date.now() < end) { last = (await a.req('GET', '/api/settings')).json.backup_last || ''; if (last.includes('database saved')) break; await new Promise((r) => setTimeout(r, 100)); }
    assert.match(last, /database saved/);
    const copied = walk(dir);
    assert.ok(copied.some((f) => f.startsWith('DentFlow-backup/database/')), copied.join(', '));
    assert.deepEqual(copied.filter((f) => f.includes('upload-partials') || f.includes(s.json.id)), [], 'no partial in the backup');
  } finally { await s2.stop(); fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(s2.errors(), []);
});

test('a file left in uploads/ after a failed finish (it could not be put back) is never deleted, and the next complete records it there', async () => {
  // The state unpark() leaves when the move back keeps failing, set up by hand: the bytes are in uploads/ under the server-made name
  // and the open record names them. (The failing rename itself would need a fault hook in production code, which is not added.)
  const buf = Buffer.from('%PDF-1.4\n%parked\n');
  const s = await begin(dmem, { target: 'file', name: 'parked.pdf', size: buf.length, params: { kind: 'paper', project: proj, title: 'Parked' } }); assert.equal(s.status, 200, s.text);
  const id = s.json.id;
  assert.equal((await put(dmem, id, 0, buf)).status, 200);
  const stored = crypto.randomBytes(12).toString('hex') + '.pdf';
  fs.renameSync(path.join(d.dataDir, 'upload-partials', id), path.join(d.dataDir, 'uploads', stored));
  const metaFile = path.join(d.dataDir, 'upload-partials', `${id}.json`);
  fs.writeFileSync(metaFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(metaFile, 'utf8')), stored }));
  assert.deepEqual((await dmem.req('GET', `/api/uploads/${id}`)).json, { received: buf.length, size: buf.length });
  assert.deepEqual(res(await put(dmem, id, buf.length, Buffer.from('x'))), [409, NOT_NEXT]);
  assert.equal((await dlead.req('POST', `/api/uploads/${id}/complete`, {})).status, 404, 'still only the owner');
  const done = await dmem.req('POST', `/api/uploads/${id}/complete`, {}); assert.equal(done.status, 200, done.text);
  const row = (await dmem.req('GET', `/api/projects/${proj}`)).json.papers.filter((f) => f.title === 'Parked');
  assert.equal(row.length, 1); assert.equal(row[0].stored_name, stored, 'recorded where it is');
  const dl = await fetch(`${d.base}/api/files/${done.json.id}/download`, { headers: { cookie: dmem.cookie } });
  assert.equal(sha(Buffer.from(await dl.arrayBuffer())), sha(buf));
  assert.deepEqual((await dmem.req('POST', `/api/uploads/${id}/complete`, {})).json, done.json, 'and answers again like any finished upload');
  // a parked upload that is cancelled loses its record, never the file
  const s2 = await begin(dmem, { target: 'file', name: 'parked2.pdf', size: 3, params: { kind: 'paper', project: proj, title: 'Parked 2' } });
  assert.equal((await put(dmem, s2.json.id, 0, Buffer.from('abc'))).status, 200);
  const stored2 = crypto.randomBytes(12).toString('hex') + '.pdf';
  fs.renameSync(path.join(d.dataDir, 'upload-partials', s2.json.id), path.join(d.dataDir, 'uploads', stored2));
  const meta2 = path.join(d.dataDir, 'upload-partials', `${s2.json.id}.json`);
  fs.writeFileSync(meta2, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta2, 'utf8')), stored: stored2 }));
  assert.deepEqual((await dmem.req('DELETE', `/api/uploads/${s2.json.id}`)).json, { ok: true });
  assert.ok(fs.existsSync(path.join(d.dataDir, 'uploads', stored2)), 'the file is never deleted');
  // a record naming something that is not a server-made name in uploads/ is not believed
  const s3 = await begin(dmem, { target: 'file', name: 'evil.pdf', size: 3, params: { kind: 'paper', project: proj, title: 'Evil' } });
  const meta3 = path.join(d.dataDir, 'upload-partials', `${s3.json.id}.json`);
  fs.rmSync(path.join(d.dataDir, 'upload-partials', s3.json.id));
  fs.writeFileSync(meta3, JSON.stringify({ ...JSON.parse(fs.readFileSync(meta3, 'utf8')), stored: '../dentflow.db' }));
  assert.equal((await dmem.req('GET', `/api/uploads/${s3.json.id}`)).status, 404);
  await cancelAll(dmem, [s3.json.id]);
});

test('a partial whose mtime is 25 h old is gone after a restart; a fresh one stays and resumes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-t33sw-'));
  let s = null;
  try {
    s = await startDemo({ dataDir: dir });
    let m = await as(s, 'dmem'); const a = await as(s, 'admin');
    const pid = (await createProject(a, { name: 'T33 sweep', department_id: DESIGN })).json.id;
    const body = { target: 'file', name: 'old.pdf', size: 8, params: { kind: 'paper', project: pid, title: 'Old' } };
    const b1 = await begin(m, body), b2 = await begin(m, body); assert.equal(b1.status, 200, b1.text); assert.equal(b2.status, 200, b2.text);
    const old = b1.json.id, fresh = b2.json.id;
    assert.equal((await put(m, old, 0, Buffer.from('abcd'))).status, 200);
    assert.equal((await put(m, fresh, 0, Buffer.from('abcd'))).status, 200);
    // two finished uploads: their kept replies live for 1 h
    const [doneOld, r1] = await whole(m, { ...body, name: 'done-old.pdf' }, Buffer.from('12345678')); assert.equal(r1.status, 200, r1.text);
    const [doneNew, r2] = await whole(m, { ...body, name: 'done-new.pdf' }, Buffer.from('12345678')); assert.equal(r2.status, 200, r2.text);
    await s.stop(); assert.deepEqual(s.errors(), []); s = null;
    const back = (Date.now() - 25 * 3600e3) / 1000, hourAgo = (Date.now() - 61 * 60e3) / 1000;
    fs.utimesSync(path.join(dir, 'upload-partials', old), back, back);
    fs.utimesSync(path.join(dir, 'upload-partials', `${doneOld}.done.json`), hourAgo, hourAgo);
    // leftovers that are not partials are never touched; an orphan record without its partial is cleared
    fs.writeFileSync(path.join(dir, 'upload-partials', 'README.txt'), 'not a partial');
    // a kept reply's temp file left by a crash between its write and its rename (review N4)
    fs.writeFileSync(path.join(dir, 'upload-partials', `${doneNew}.done.json.tmp`), '{"half":');
    s = await startDemo({ dataDir: dir, args: [] });
    {
      const left = partials(dir);
      assert.ok(!left.includes(`${doneNew}.done.json.tmp`), 'the leftover temp file is swept');
      assert.deepEqual(left.filter((f) => f.startsWith(old)), [], 'the 25 h old partial and its record are gone');
      assert.ok(left.includes(fresh), 'the fresh partial stays');
      assert.ok(left.includes('README.txt'));
      m = await as(s, 'dmem');
      assert.equal((await m.req('GET', `/api/uploads/${old}`)).status, 404);
      assert.deepEqual(left.filter((f) => f.startsWith(doneOld)), [], 'a kept reply older than 1 h is gone');
      assert.equal((await m.req('GET', `/api/uploads/${doneOld}`)).status, 404);
      assert.deepEqual((await m.req('GET', `/api/uploads/${doneNew}`)).json, { received: 8, size: 8, done: true }, 'a recent one stays');
      assert.deepEqual((await m.req('POST', `/api/uploads/${doneNew}/complete`, {})).json, r2.json);
      assert.deepEqual((await m.req('GET', `/api/uploads/${fresh}`)).json, { received: 4, size: 8 }, 'resumable after a restart');
      assert.equal((await put(m, fresh, 4, Buffer.from('efgh'))).status, 200);
      const done = await m.req('POST', `/api/uploads/${fresh}/complete`, {}); assert.equal(done.status, 200, done.text);
      assert.equal(done.json.size, 8);
    }
    await s.stop(); assert.deepEqual(s.errors(), []); s = null;
  } finally { if (s) await s.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
