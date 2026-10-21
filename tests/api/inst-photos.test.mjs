// Installation 1.6 Task 8: Installation photos on the shared photo store (spec 4.4 inst_photos, 4.8 Photos, 10.3, 11.3 Site changes 1 and 9;
// Site spec 17.5 Photos and 17.8 clean-up). Upload (types, size, magic bytes, sha256, location data removed), the thumbnail once only,
// serving through the authorised routes (C11), the A7 attach rules, the camera nameplate check from the office, the coordinator's removal
// with a reason (the file goes, the row stays), the 30-day clean-up of photos never attached (the file goes, the row stays, every other
// table untouched), Reception's intake photos, and photos sent in pieces (/api/uploads).
// Every image here is made in this file (a few bytes with the right shape), never a real photo.
// Run: node --test tests/api/inst-photos.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { startInst, crew, sql, row, idsOf, runJob, uuid, unique, mkClinic, mkDevice } from '../helpers/inst.mjs';
import { gpsTiff, jpegEverywhere, jpegShapeOk } from '../helpers/exif.mjs';

let d, c, ids, t1, t2, admin, ceo, rec, acc, c1, c2, d1, imported;
const NO_TOOL = 'This tool is not switched on for your department.';
// ---- images made here: the right first bytes and a structure the store can walk, nothing more
const seg = (marker, body) => { const b = Buffer.from(body); const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const JFIF = seg(0xe0, Buffer.from('4a46494600010100000100010000', 'hex'));
const SCAN = Buffer.concat([seg(0xda, Buffer.from('010100003f00', 'hex')), Buffer.from([0x12, 0x34, 0x56, 0xff, 0xd9])]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8]), JFIF, SCAN]);
const EXIF_GPS = seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('MM\0*GPSLatitude 30.0444 N GPSLongitude 31.2357 E', 'latin1')]));
const JPEG_GPS = Buffer.concat([Buffer.from([0xff, 0xd8]), EXIF_GPS, JFIF, SCAN]);
const pngChunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); Buffer.from(data).copy(b, 8); return b; };
const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', Buffer.alloc(13)), pngChunk('eXIf', Buffer.from('MM\0*GPSLatitude', 'latin1')), pngChunk('IDAT', Buffer.from([1, 2, 3])), pngChunk('IEND', Buffer.alloc(0))]);
const GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
const big = (mb) => { const b = Buffer.alloc(mb * 1048576); JPEG.copy(b); return b; };
// ---- helpers
const JOB_NOW = '2026-10-20T03:31:00';
const ph = (id) => row(d, 'inst_photos', id);
const dev = (id) => row(d, 'inst_devices', id);
const fileExists = (name) => !!name && fs.existsSync(path.join(d.dataDir, 'uploads', name));
// F10: a row is made older relative to the same `now` the job is given, never the real clock
const backdate = (table, id, days, from = JOB_NOW) => sql(d, (x) => x.prepare(`UPDATE ${table} SET created_at=? WHERE id=?`).run(new Date(new Date(from).getTime() - days * 864e5).toISOString(), id));
const counts = () => sql(d, (x) => Object.fromEntries(x.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all()
  .map((t) => [t.name, x.prepare(`SELECT COUNT(*) n FROM "${t.name}"`).get().n])));
const q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined)).toString();
// a tiny valid JPEG with an Idempotency-Key (the phone's way), its id
async function photo(cl, clinicId, step, o = {}) {
  // taken_at: the phone's own time, now unless the test gives one (review M-3: the nameplate check reads it)
  const r = await cl.upload(`/api/inst/photos?${q({ clinic: clinicId, step, source: o.source || 'camera', taken_at: o.taken_at === undefined ? new Date().toISOString() : o.taken_at,
    exif_taken_at: o.exif_taken_at, w: 2, h: 2, compressed: 1, project: o.project })}`,
    o.name || 'photo.jpg', o.bytes || JPEG, { 'idempotency-key': o.key || uuid() });
  if (r.status !== 200) throw new Error(`photo: ${r.status} ${r.text}`);
  return r.json.id;
}
const thumb = (cl, id, bytes = JPEG) => cl.req('POST', `/api/inst/photos/${id}/thumb`, undefined, { raw: bytes, headers: { 'content-type': 'image/jpeg' } });
const up = (cl, query, name, bytes, headers) => cl.upload(`/api/inst/photos?${q(query)}`, name, bytes, headers);
// An oversize upload: the server answers 413 from the announced size, before reading the body, and then closes the connection. Only the
// first 64 KB are sent before waiting for that answer: pushing all of it could make the close a reset that (on Windows) also throws away
// the answer already received (a flaky "no answer" seen in fix round 1).
function sendBig(cl, p, name, buf) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { req.destroy(); reject(new Error('no answer to the oversize upload')); }, 20000);
    const req = http.request(d.base + p, { method: 'POST', headers: { cookie: cl.cookie, 'x-file-name': encodeURIComponent(name), 'content-type': 'application/octet-stream', 'content-length': String(buf.length) } }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (x) => { t += x; });
      res.on('end', () => { clearTimeout(timer); req.destroy(); let json = null; try { json = JSON.parse(t); } catch { /* not JSON */ } resolve({ status: res.statusCode, json }); });
    });
    req.on('error', (e) => { if (e.code !== 'ECONNRESET' && e.code !== 'EPIPE') { clearTimeout(timer); reject(e); } });
    req.write(buf.subarray(0, 65536)); // the rest is never sent: the answer must come from the announced size
  });
}

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ t1, t2, admin, ceo, rec, acc } = c);
  ids = await idsOf(c);
  c1 = await mkClinic(t1, { name: unique('Photo clinic one'), doctor: unique('Dr Photo') });
  c2 = await mkClinic(t1, { name: unique('Photo clinic two') });
  d1 = await mkDevice(t1, { clinic_id: c1 });
  imported = await mkDevice(t1, { clinic_id: c1 });
  sql(d, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(imported)); // the import arrives with Task 15
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('types, size and magic bytes', async () => {
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.gif', GIF)).json.error, 'Use a JPEG, PNG, WebP or HEIC photo.');
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.jpg', PNG_BYTES)).json.error, 'This file is not the photo it says it is.');
  const tooBig = await sendBig(t1, `/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.jpg', big(16));
  assert.deepEqual([tooBig.status, tooBig.json.error], [413, 'This file is 16 MB; the limit is 15 MB. Export a smaller version and try again.']);
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.png', JPEG)).json.error, 'This file is not the photo it says it is.');
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.jpg', Buffer.alloc(0))).json.error, 'The file is empty.');
  // a PNG under its own name is a photo
  const r = await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'plate.PNG', PNG_BYTES);
  assert.equal(r.status, 200, r.text); assert.deepEqual(Object.keys(r.json), ['id'], 'the answer is the id only: never a file name or path');
  assert.deepEqual([ph(r.json.id).mime, ph(r.json.id).step, ph(r.json.id).clinic_id], ['image/png', 'before', c1]);
  // the inputs: step, clinic
  assert.equal((await up(t1, { clinic: c1, step: 'selfie' }, 'a.jpg', JPEG)).json.error, 'Choose what the photo shows.');
  assert.equal((await up(t1, { step: 'note' }, 'a.jpg', JPEG)).json.error, 'Choose the clinic.');
  assert.equal((await up(t1, { clinic: 999999, step: 'note' }, 'a.jpg', JPEG)).status, 404);
  // a refused upload leaves no file behind
  const before = fs.readdirSync(path.join(d.dataDir, 'uploads')).length;
  await t1.upload(`/api/inst/photos?clinic=${c1}&step=note`, 'b.jpg', PNG_BYTES);
  assert.equal(fs.readdirSync(path.join(d.dataDir, 'uploads')).length, before);
});

test('the same item sent twice (Idempotency-Key) is one photo and one file', async () => {
  const key = uuid(), files = () => fs.readdirSync(path.join(d.dataDir, 'uploads')).length;
  const a = await photo(t1, c1, 'note', { key });
  const n = files();
  const b = await photo(t1, c1, 'note', { key });
  assert.equal(b, a);
  assert.equal(files(), n, 'the second copy\'s file is removed');
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_photos WHERE id>=?').get(a).n), 1);
  assert.equal((await up(t2, { clinic: c1, step: 'note' }, 'a.jpg', JPEG, { 'idempotency-key': key })).status, 409, 'another person with the same key');
  assert.equal((await up(t1, { clinic: c1, step: 'note' }, 'a.jpg', JPEG, { 'idempotency-key': 'nope' })).json.error, 'The item key is not valid.');
  assert.equal(files(), n);
});

test('location data is removed before the photo is stored; times and size are kept', async () => {
  const id = await photo(t1, c1, 'nameplate', { bytes: JPEG_GPS, taken_at: '2026-10-21T09:15:00.000Z', exif_taken_at: '2026:10:21 11:14:58' });
  const r = ph(id);
  const stored = fs.readFileSync(path.join(d.dataDir, 'uploads', r.stored_name));
  assert.equal(stored.includes(Buffer.from('GPS')), false); assert.equal(stored.includes(Buffer.from('Exif')), false);
  assert.deepEqual([...stored.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.equal(r.size, stored.length);
  assert.deepEqual([r.taken_at, r.exif_taken_at, r.width, r.height, r.compressed, r.source], ['2026-10-21T09:15:00.000Z', '2026:10:21 11:14:58', 2, 2, 1, 'camera']);
  // a PNG's text and eXIf chunks go too
  const p = await photo(t1, c1, 'note', { name: 'x.png', bytes: PNG_BYTES });
  assert.equal(fs.readFileSync(path.join(d.dataDir, 'uploads', ph(p).stored_name)).includes(Buffer.from('GPS')), false);
  // the download is the cleaned file, through the authorised route only
  const dl = await t1.req('GET', `/api/inst/photos/${id}/download`);
  assert.equal(dl.status, 200); assert.equal(dl.text.includes('GPS'), false);
});

test('a second thumbnail → 409; a gallery photo is marked; sha256 is stored', async () => {
  const id = await photo(t1, c1, 'nameplate', { source: 'gallery' });
  assert.equal((await thumb(t1, id)).status, 200);
  const r = await thumb(t1, id); assert.deepEqual([r.status, r.json.error], [409, 'The thumbnail is already there.']);
  const row = ph(id); assert.equal(row.source, 'gallery'); assert.match(row.sha256, /^[0-9a-f]{64}$/);
  assert.ok(fileExists(row.thumb_name));
  // only the uploader; a JPEG only; at most 300 KB; never once attached
  const other = await photo(t1, c1, 'note');
  assert.equal((await thumb(t2, other)).status, 403);
  assert.equal((await thumb(t1, other, PNG_BYTES)).json.error, 'The thumbnail must be a JPEG.');
  const bigThumb = await sendBig(t1, `/api/inst/photos/${other}/thumb`, 'th.jpg', big(1));
  assert.deepEqual([bigThumb.status, bigThumb.json.error], [413, 'The thumbnail is larger than 300 KB.']);
  assert.equal(ph(other).thumb_name, '');
  await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'attached', photo_ids: [other] });
  assert.deepEqual([(await thumb(t1, other)).status], [409]);
  // an unknown source is kept as unknown, never as camera
  const u = (await up(t1, { clinic: c1, step: 'note', source: 'scanner' }, 'a.jpg', JPEG)).json.id;
  assert.equal(ph(u).source, 'unknown');
  // the same bytes, the same sha256 (the "same photo already used" warning reads it)
  assert.equal(ph(u).sha256, ph(other).sha256);
});

test('attach rules: someone else\'s photo, another clinic\'s photo or an attached one → 400 "Photo not found."', async () => {
  const other = await photo(t2, c1, 'note'), far = await photo(t1, c2, 'note');
  for (const pid of [other, far]) assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'x', photo_ids: [pid] })).json.error, 'Photo not found.');
  const mine = await photo(t1, c1, 'note');
  const ok = await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'x', photo_ids: [mine] });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'y', photo_ids: [mine] })).json.error, 'Photo not found.');
  assert.deepEqual([ph(mine).attached_type, ph(mine).attached_id], ['device', d1]);
  // the note keeps its photos, and the device page lists them without any file name
  const ev = sql(d, (x) => x.prepare(`SELECT * FROM inst_device_events WHERE id=?`).get(ok.json.id));
  assert.deepEqual(JSON.parse(ev.detail).photo_ids, [mine]);
  const page = (await t1.req('GET', `/api/inst/devices/${d1}`)).json;
  const listed = page.photos.find((p) => p.id === mine);
  assert.ok(listed); assert.equal(JSON.stringify(page.photos).includes(ph(mine).stored_name), false);
  assert.deepEqual(Object.keys(listed).sort(), ['by_name', 'created_at', 'id', 'removed', 'source', 'step', 'taken_at', 'thumb']);
  // a failed attach leaves nothing behind: the note is not written and the good photo stays free
  const free = await photo(t1, c1, 'note'), n = sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_device_events WHERE device_id=?').get(d1).n);
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'z', photo_ids: [free, other] })).json.error, 'Photo not found.');
  assert.equal(ph(free).attached_type, null);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_device_events WHERE device_id=?').get(d1).n), n);
  // shapes and limits
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'z', photo_ids: [free, free] })).json.error, 'Photo not found.');
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'z', photo_ids: 'x' })).json.error, 'Attach at most 4 photos.');
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/verify`, { note: 'z', photo_ids: [1, 2, 3] })).json.error, 'Attach at most 2 photos.');
  // Add device takes its nameplate photos (0-2)
  const plate = await photo(t1, c1, 'nameplate');
  const nd = await t1.req('POST', '/api/inst/devices', { category: 'chair_unit', brand: 'Sirona', model: 'C8', room: 'Operatory 2', status: 'in_use', serial: unique('PH').replace(' ', '-'), clinic_id: c1, photo_ids: [plate] });
  assert.equal(nd.status, 200, nd.text);
  assert.deepEqual([ph(plate).attached_type, ph(plate).attached_id], ['device', nd.json.id]);
});

test('a camera nameplate photo of today verifies a device from the office', async () => {
  const p = await photo(t1, c1, 'nameplate', { source: 'camera' });
  const r = await t1.req('POST', `/api/inst/devices/${imported}/verify`, { note: 'Nameplate', photo_ids: [p] });
  assert.deepEqual([r.status, r.json.verified], [200, true], r.text);
  assert.equal(dev(imported).verified_how, 'nameplate');
  assert.equal(dev(imported).verified_by, ids.t1);
  // a gallery photo, a photo from another day or a photo of something else only records "Checked (no visit)"
  const other = await mkDevice(t1, { clinic_id: c1 });
  sql(d, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(other));
  const gallery = await photo(t1, c1, 'nameplate', { source: 'gallery' });
  const old = await photo(t1, c1, 'nameplate', { source: 'camera' }); backdate('inst_photos', old, 1, new Date().toISOString());
  const note = await photo(t1, c1, 'note', { source: 'camera' });
  for (const pid of [gallery, old, note]) {
    const x = await t1.req('POST', `/api/inst/devices/${other}/verify`, { note: 'try', photo_ids: [pid] });
    assert.deepEqual([x.status, x.json.verified], [200, false], String(pid));
    assert.equal(dev(other).verified_by, null);
  }
});

test('the coordinator deletes a photo with a reason: the file goes, the row stays', async () => {
  const p = await photo(t1, c1, 'note');
  assert.equal((await thumb(t1, p)).status, 200);
  const th = ph(p).thumb_name;
  assert.equal((await ceo.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' })).status, 403);
  assert.equal((await t1.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' })).status, 403);
  assert.equal((await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: '  ' })).json.error, 'Say why the photo is removed.');
  assert.equal((await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'x'.repeat(301) })).json.error, 'The reason can be at most 300 characters.');
  const r = await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' });
  assert.equal(r.status, 200, r.text);
  assert.equal(ph(p).delete_reason, 'Patient in picture'); assert.equal(fileExists(ph(p).stored_name), false);
  assert.equal(fileExists(th), false, 'the thumbnail goes too');
  assert.equal(ph(p).deleted_by, ids.admin); assert.ok(ph(p).deleted_at);
  assert.equal((await t1.req('GET', `/api/inst/photos/${p}/view`)).status, 404);
  assert.equal((await t1.req('GET', `/api/inst/photos/${p}/thumb`)).status, 404);
  const o = await admin.req('GET', `/api/inst/photos/${p}/view`);
  assert.deepEqual([o.status, o.json.error], [404, 'Photo removed by Coordinator: Patient in picture'], 'oversight is told who removed it and why');
  assert.equal((await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'again' })).status, 409);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_photo_removed' AND entity_id=?`).get(p)));
  // an attached photo removed: the device page shows who removed it and why in its place
  const q2 = await photo(t1, c1, 'note');
  await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'with a photo to remove', photo_ids: [q2] });
  await admin.req('DELETE', `/api/inst/photos/${q2}`, { reason: 'Wrong clinic' });
  const listed = (await t2.req('GET', `/api/inst/devices/${d1}`)).json.photos.find((x) => x.id === q2);
  assert.deepEqual([listed.thumb, listed.removed.by_name, listed.removed.reason], [false, 'Coordinator', 'Wrong clinic']);
});

test('who sees a photo (C11): the item\'s people; an unattached photo its uploader and oversight; headers', async () => {
  const p = await photo(t1, c1, 'note');
  assert.equal((await thumb(t1, p)).status, 200);
  for (const [who, cl, want] of [['t1', t1, 200], ['admin', admin, 200], ['ceo', ceo, 200], ['t2', t2, 403], ['rec', rec, 403], ['acc', acc, 403]])
    assert.equal((await cl.req('GET', `/api/inst/photos/${p}/view`)).status, want, `unattached, ${who}`);
  await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'seen by', photo_ids: [p] });
  for (const [who, cl, want] of [['t2', t2, 200], ['admin', admin, 200], ['rec', rec, 403], ['acc', acc, 403], ['slead', c.slead, 403], ['mona', c.mona, 200]])
    assert.equal((await cl.req('GET', `/api/inst/photos/${p}/thumb`)).status, want, `on a device, ${who}`);
  const v = await t2.req('GET', `/api/inst/photos/${p}/view`);
  assert.equal(v.headers.get('cache-control'), 'private, no-store');
  assert.equal(v.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(v.headers.get('content-type'), 'image/jpeg');
  assert.match(v.headers.get('content-disposition'), /^inline/);
  const t = await t2.req('GET', `/api/inst/photos/${p}/thumb`);
  assert.equal(t.headers.get('cache-control'), 'private, no-store');
  const dl = await t2.req('GET', `/api/inst/photos/${p}/download`);
  assert.match(dl.headers.get('content-disposition'), /^attachment/);
  assert.equal(dl.headers.get('content-security-policy'), 'sandbox');
  assert.equal((await t2.req('GET', '/api/inst/photos/999999/view')).status, 404);
  assert.equal((await t2.req('GET', `/api/inst/photos/${p}/other`)).status, 404);
});

test('a photo never attached for 30 days: its file is removed at 03:30, its row stays', async () => {
  const p = await photo(t1, c1, 'note'); backdate('inst_photos', p, 31);
  await runJob(admin, 'cleanup', '2026-10-20T03:31:00');
  const r = ph(p); assert.equal(r.delete_reason, 'Never attached (30 days)'); assert.equal(r.deleted_by, null);
});

test('the clean-up removes only the files of photos never attached after 30 days and changes no other row of any table', async () => {
  const old = await photo(t1, c1, 'note'); assert.equal((await thumb(t1, old)).status, 200);
  const young = await photo(t1, c1, 'note');
  const kept = await photo(t1, c1, 'note');
  await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'kept for ever', photo_ids: [kept] });
  backdate('inst_photos', old, 31); backdate('inst_photos', young, 29); backdate('inst_photos', kept, 400);
  const files = { old: [ph(old).stored_name, ph(old).thumb_name], young: ph(young).stored_name, kept: ph(kept).stored_name };
  const rowsBefore = sql(d, (x) => x.prepare('SELECT * FROM inst_photos ORDER BY id').all());
  const n0 = counts();
  await runJob(admin, 'cleanup', JOB_NOW);
  assert.deepEqual(counts(), n0, 'no row added or deleted anywhere');
  assert.equal(fileExists(files.old[0]), false); assert.equal(fileExists(files.old[1]), false);
  assert.ok(fileExists(files.young)); assert.ok(fileExists(files.kept));
  const o = ph(old);
  assert.deepEqual([o.delete_reason, o.deleted_by, o.deleted_at], ['Never attached (30 days)', null, new Date(JOB_NOW).toISOString()]);
  assert.equal(ph(young).deleted_at, null); assert.equal(ph(kept).deleted_at, null);
  // only that row changed, and only its three removal columns
  const rowsAfter = sql(d, (x) => x.prepare('SELECT * FROM inst_photos ORDER BY id').all());
  for (const [i, b] of rowsBefore.entries()) {
    const a = rowsAfter[i];
    if (b.id !== old) { assert.deepEqual(a, b, `photo ${b.id} untouched`); continue; }
    assert.deepEqual({ ...a, deleted_at: null, deleted_by: null, delete_reason: null }, { ...b, deleted_at: null, deleted_by: null, delete_reason: null });
  }
  // a second run finds nothing more to do (idempotent)
  const again = sql(d, (x) => x.prepare('SELECT * FROM inst_photos ORDER BY id').all());
  await runJob(admin, 'cleanup', JOB_NOW);
  assert.deepEqual(sql(d, (x) => x.prepare('SELECT * FROM inst_photos ORDER BY id').all()), again);
  // the uploader now gets 404; the row is still there for oversight with why
  assert.equal((await t1.req('GET', `/api/inst/photos/${old}/view`)).status, 404);
  assert.equal((await admin.req('GET', `/api/inst/photos/${old}/view`)).json.error, 'Photo removed: Never attached (30 days)');
  // a removed photo can no longer be attached
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'late', photo_ids: [old] })).json.error, 'Photo not found.');
});

test('the scheduler\'s 03:30 tick runs the photo clean-up, and waits while a backup runs (hold)', async () => {
  const p = await photo(t1, c1, 'note'); backdate('inst_photos', p, 45, '2026-11-05T03:40:00');
  assert.equal((await admin.req('POST', '/api/test/hook-log', { backup: true })).status, 200);
  let r = await admin.req('POST', '/api/test/site-jobs', { tick: '2026-11-05T03:40:00' });
  assert.deepEqual(r.json.ran, [], 'held while a backup runs: not run, not marked');
  assert.equal(ph(p).deleted_at, null);
  assert.equal(sql(d, (x) => x.prepare(`SELECT value FROM settings WHERE key='site_job_cleanup_last'`).get()), undefined);
  await admin.req('POST', '/api/test/hook-log', { backup: false });
  r = await admin.req('POST', '/api/test/site-jobs', { tick: '2026-11-05T03:41:00' });
  assert.deepEqual(r.json.ran, ['cleanup']);
  assert.equal(ph(p).delete_reason, 'Never attached (30 days)');
});

test('Reception uploads only intake photos for a clinic it looked up', async () => {
  const name = unique('Looked up clinic');
  const looked = await mkClinic(t1, { name });
  const r1 = await up(rec, { clinic: looked, step: 'before' }, 'a.jpg', JPEG);
  assert.deepEqual([r1.status, r1.json.error], [403, 'Reception adds photos to a call only.']);
  const r2 = await up(rec, { clinic: looked, step: 'intake' }, 'a.jpg', JPEG);
  assert.deepEqual([r2.status, r2.json.error], [403, 'Look the clinic up first.']);
  assert.equal((await rec.req('GET', `/api/inst/lookup?q=${encodeURIComponent(name)}`)).json.clinics.length, 1);
  const r3 = await up(rec, { clinic: looked, step: 'intake' }, 'a.jpg', JPEG);
  assert.equal(r3.status, 200, r3.text);
  assert.deepEqual([ph(r3.json.id).step, ph(r3.json.id).uploaded_by], ['intake', ids.rec]);
  // its own unattached photo: Reception sees it; an engineer does not
  assert.equal((await rec.req('GET', `/api/inst/photos/${r3.json.id}/view`)).status, 200);
  assert.equal((await t1.req('GET', `/api/inst/photos/${r3.json.id}/view`)).status, 403);
  // people without any Installation tool
  for (const cl of [acc, c.slead]) assert.deepEqual([(await up(cl, { clinic: looked, step: 'intake' }, 'a.jpg', JPEG)).json.error], [NO_TOOL]);
});

test('a photo sent in pieces (/api/uploads, the 1.2 piece loop) is stored the same way', async () => {
  const start = await t1.req('POST', '/api/uploads', { target: 'inst_photo', name: 'big.jpg', size: JPEG_GPS.length, params: { clinic: String(c1), step: 'before', source: 'camera', w: '2', h: '2' } });
  assert.equal(start.status, 200, start.text);
  const put = await t1.req('PUT', `/api/uploads/${start.json.id}?offset=0`, undefined, { raw: JPEG_GPS, headers: { 'content-type': 'application/octet-stream' } });
  assert.equal(put.status, 200, put.text);
  const done = await t1.req('POST', `/api/uploads/${start.json.id}/complete`, {});
  assert.equal(done.status, 200, done.text);
  const r = ph(done.json.id);
  assert.deepEqual([r.step, r.clinic_id, r.uploaded_by, r.source], ['before', c1, ids.t1, 'camera']);
  assert.equal(fs.readFileSync(path.join(d.dataDir, 'uploads', r.stored_name)).includes(Buffer.from('GPS')), false);
  // the same rules at the start: the type, the size, the people
  assert.equal((await t1.req('POST', '/api/uploads', { target: 'inst_photo', name: 'a.gif', size: 10, params: { clinic: String(c1), step: 'note' } })).json.error, 'Use a JPEG, PNG, WebP or HEIC photo.');
  assert.equal((await t1.req('POST', '/api/uploads', { target: 'inst_photo', name: 'a.jpg', size: 16 * 1048576, params: { clinic: String(c1), step: 'note' } })).status, 413);
  assert.equal((await acc.req('POST', '/api/uploads', { target: 'inst_photo', name: 'a.jpg', size: 10, params: { clinic: String(c1), step: 'note' } })).status, 403);
  // a file that is not what it says is refused at the end
  const s2 = await t1.req('POST', '/api/uploads', { target: 'inst_photo', name: 'fake.jpg', size: PNG_BYTES.length, params: { clinic: String(c1), step: 'note' } });
  await t1.req('PUT', `/api/uploads/${s2.json.id}?offset=0`, undefined, { raw: PNG_BYTES, headers: { 'content-type': 'application/octet-stream' } });
  assert.equal((await t1.req('POST', `/api/uploads/${s2.json.id}/complete`, {})).json.error, 'This file is not the photo it says it is.');
  await t1.req('DELETE', `/api/uploads/${s2.json.id}`);
});

// ---- Task 8 review, fix round 1
test('I-1: a JPEG carrying a real GPS IFD in APP1, APP11, COM, between scans and in an MPF image after EOI is stored without any of it', async () => {
  const { gps } = gpsTiff(), e = jpegEverywhere();
  const id = await photo(t1, c1, 'note', { bytes: e.file, name: 'original.jpg' });
  const stored = fs.readFileSync(path.join(d.dataDir, 'uploads', ph(id).stored_name));
  assert.equal(stored.includes(gps), false); assert.equal(stored.includes(Buffer.from('MM\0*')), false);
  assert.ok(jpegShapeOk(stored), 'the image still opens: SOI, a frame, scans, one EOI at the end');
  assert.deepEqual(stored, e.clean);
  const dl = await t1.req('GET', `/api/inst/photos/${id}/download`);
  assert.equal(dl.status, 200); assert.equal(Buffer.from(dl.text, 'latin1').includes(Buffer.from('VENDOR-TRAILER')), false);
});

test('M-3: the office nameplate check needs the photo taken today too (the phone\'s time, and the camera\'s when sent)', async () => {
  const yesterday = new Date(Date.now() - 864e5);
  const dv = await mkDevice(t1, { clinic_id: c1 }); sql(d, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(dv));
  const p2 = (n) => String(n).padStart(2, '0'), exif = (t) => `${t.getFullYear()}:${p2(t.getMonth() + 1)}:${p2(t.getDate())} 10:00:00`;
  for (const o of [{ taken_at: yesterday.toISOString() }, { exif_taken_at: exif(yesterday) }, { taken_at: '' }]) {
    const p = await photo(t1, c1, 'nameplate', { source: 'camera', ...o });
    assert.equal((await t1.req('POST', `/api/inst/devices/${dv}/verify`, { note: 'try', photo_ids: [p] })).json.verified, false, JSON.stringify(o));
  }
  const ok = await photo(t1, c1, 'nameplate', { source: 'camera', exif_taken_at: exif(new Date()) });
  assert.equal((await t1.req('POST', `/api/inst/devices/${dv}/verify`, { note: 'now', photo_ids: [ok] })).json.verified, true);
});

test('M-1: a device photo opens exactly for who may open the device (Clinics & devices; a voided device for oversight only)', async () => {
  const dv = await mkDevice(t1, { clinic_id: c1 }), p = await photo(t1, c1, 'note');
  await t1.req('POST', `/api/inst/devices/${dv}/notes`, { note: 'photo', photo_ids: [p] });
  assert.equal((await t2.req('GET', `/api/inst/photos/${p}/view`)).status, 200);
  // Jobs on, Clinics & devices off: an engineer of Jobs only does not open the register, nor its photos
  const inst = (await admin.req('GET', '/api/me')).json.departments.find((x) => x.key === 'installation');
  assert.equal((await admin.req('PATCH', '/api/departments/' + inst.id, { modules: inst.modules.filter((m) => m !== 'inst_register') })).status, 200);
  try {
    assert.equal((await t2.req('GET', `/api/inst/devices/${dv}`)).status, 403);
    assert.equal((await t2.req('GET', `/api/inst/photos/${p}/view`)).status, 403);
    assert.equal((await admin.req('GET', `/api/inst/photos/${p}/view`)).status, 200);
  } finally { assert.equal((await admin.req('PATCH', '/api/departments/' + inst.id, { modules: inst.modules })).status, 200); }
  assert.equal((await admin.req('POST', `/api/inst/devices/${dv}/void`, { reason: 'Wrong entry' })).status, 200);
  assert.equal((await t2.req('GET', `/api/inst/devices/${dv}`)).status, 404);
  assert.equal((await t2.req('GET', `/api/inst/photos/${p}/view`)).status, 403);
  assert.equal((await admin.req('GET', `/api/inst/photos/${p}/view`)).status, 200);
});

test('M-2: a device merge takes its photos to the kept device; a clinic merge takes its unattached photos to the kept clinic', async () => {
  const a = await mkDevice(t1, { clinic_id: c1 }), b = await mkDevice(t1, { clinic_id: c1 });
  const pa = await photo(t1, c1, 'nameplate'), pn = await photo(t1, c1, 'note');
  await t1.req('POST', `/api/inst/devices/${a}/notes`, { note: 'old plate', photo_ids: [pa, pn] });
  assert.equal((await admin.req('POST', `/api/inst/devices/${a}/merge`, { into_id: b, reason: 'Duplicate' })).status, 200);
  const kept = (await t1.req('GET', `/api/inst/devices/${b}`)).json;
  assert.deepEqual(kept.photos.map((x) => x.id), [pa, pn]);
  const line = kept.timeline.find((e) => e.action === 'merged');
  assert.deepEqual(line.detail.photo_ids, [pa, pn]); assert.match(line.note, /with 2 photos/);
  // a clinic merged into another: a photo taken there and not attached yet can be attached at the kept clinic
  const old = await mkClinic(t1, { name: unique('Merged away') }), keep = await mkClinic(t1, { name: unique('Kept clinic') });
  const free = await photo(t1, old, 'note'), dk = await mkDevice(t1, { clinic_id: keep });
  assert.equal((await admin.req('POST', `/api/inst/clinics/${old}/merge`, { into_id: keep, reason: 'Same clinic' })).status, 200);
  assert.equal(ph(free).clinic_id, keep);
  assert.equal((await t1.req('POST', `/api/inst/devices/${dk}/notes`, { note: 'after the merge', photo_ids: [free] })).status, 200);
});

test('M-6: the same form sent again with its Idempotency-Key gets the same answer: one note, its photos attached once', async () => {
  const p = await photo(t1, c1, 'note'), key = uuid(), n = () => sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_device_events WHERE device_id=? AND action='note'`).get(d1).n);
  const before = n();
  const a = await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'sent twice', photo_ids: [p] }, { headers: { 'idempotency-key': key } });
  const b = await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'sent twice', photo_ids: [p] }, { headers: { 'idempotency-key': key } });
  assert.deepEqual([a.status, b.status, b.json.id], [200, 200, a.json.id]);
  assert.equal(n(), before + 1);
});

test('M-7: thumbnails and removals answer 403 before 404 for people who may not act, so ids are not revealed', async () => {
  assert.equal((await thumb(t1, 999999)).status, 403);
  assert.equal((await t1.req('DELETE', '/api/inst/photos/999999', { reason: 'x' })).status, 403);
  assert.equal((await ceo.req('DELETE', '/api/inst/photos/999999', { reason: 'x' })).status, 403);
  assert.equal((await admin.req('DELETE', '/api/inst/photos/999999', { reason: 'x' })).status, 404);
});

test('M-9: Reception adds intake photos for the clinic of an OPEN call its department sent; a closed call drops off', async () => {
  const cl = await mkClinic(t1, { name: unique('Called clinic') });
  const reception = sql(d, (x) => x.prepare(`SELECT id FROM departments WHERE key='reception'`).get().id), ts = new Date().toISOString();
  const job = sql(d, (x) => Number(x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, title, status, status_at, from_department_id, created_at, updated_at) VALUES ('repair','call',?,?,?,?,?,?,?)`)
    .run(cl, 'Fixture call', 'new', ts, reception, ts, ts).lastInsertRowid));
  assert.equal((await up(rec, { clinic: cl, step: 'intake' }, 'a.jpg', JPEG)).status, 200);
  sql(d, (x) => x.prepare(`UPDATE inst_jobs SET status='done' WHERE id=?`).run(job));
  assert.deepEqual([(await up(rec, { clinic: cl, step: 'intake' }, 'a.jpg', JPEG)).json.error], ['Look the clinic up first.']);
});

// last: it switches the tools off for a moment (and back on)
test('with the tools off nobody uploads or opens a photo, oversight included', async () => {
  const p = await photo(t1, c1, 'note');
  // Service calls first (they need Jobs on somewhere), then Installation; back on in the other order
  const holders = (await admin.req('GET', '/api/me')).json.departments.filter((x) => x.modules.some((m) => m.startsWith('inst_')))
    .sort((a, b) => Number(a.key === 'installation') - Number(b.key === 'installation'));
  const set = async (x, modules) => { const r = await admin.req('PATCH', '/api/departments/' + x.id, { modules }); assert.equal(r.status, 200, r.text); };
  for (const x of holders) await set(x, x.modules.filter((m) => !m.startsWith('inst_')));
  try {
    for (const cl of [t1, admin, ceo]) {
      assert.equal((await cl.req('GET', `/api/inst/photos/${p}/view`)).status, 403);
      assert.equal((await up(cl, { clinic: c1, step: 'note' }, 'a.jpg', JPEG)).json.error, NO_TOOL);
    }
    assert.equal((await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'off' })).status, 403);
  } finally {
    for (const x of [...holders].reverse()) await set(x, x.modules);
  }
  assert.equal((await t1.req('GET', `/api/inst/photos/${p}/view`)).status, 200);
});
