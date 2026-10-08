// Task 29 (spec 7.6, 17.16 "Departments batch"): Setup → Departments & tools saves every department together or not at all.
// PATCH /api/departments {departments: [{id, name?, modules?, color?}]} checks every entry first, then writes them all in one transaction.
// Also: the branding payload no longer offers the sign-in photo (decision 11), and the photo file is never touched.
// Run: node --test tests/api/departments-batch.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, Client } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';

let d, admin;
const deptRow = (id) => withDb(d.dataDir, (db) => db.prepare('SELECT id, name, color, modules, active FROM departments WHERE id=?').get(id));
const changeLogs = () => withDb(d.dataDir, (db) => db.prepare("SELECT COUNT(*) n FROM activity WHERE action='department_updated'").get().n);

before(async () => { d = await startDemo(); admin = await as(d, 'admin'); });
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('a valid batch of two: 200, and both departments are changed', async () => {
  const [a, b] = [deptRow(1), deptRow(2)];
  const r = await admin.req('PATCH', '/api/departments', { departments: [
    { id: a.id, name: 'Design Studio', color: '#336699', modules: ['projects', 'tasks', 'team'] },
    { id: b.id, name: 'Site Works', modules: ['projects', 'levels'] },
  ] });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.json, { ok: true, saved: 2 });
  const [a2, b2] = [deptRow(a.id), deptRow(b.id)];
  assert.deepEqual([a2.name, a2.color, a2.modules], ['Design Studio', '#336699', 'projects,tasks,team']);
  assert.deepEqual([b2.name, b2.color, b2.modules], ['Site Works', b.color, 'projects,levels'], 'a colour that was not sent is kept');
  // put them back for the other tests
  assert.equal((await admin.req('PATCH', '/api/departments', { departments: [{ id: a.id, name: a.name, color: a.color, modules: a.modules.split(',') }, { id: b.id, name: b.name, modules: b.modules.split(',') }] })).status, 200);
});

test('a bad second entry: 400 naming that department, with department_id, and nothing is saved (the first entry is unchanged)', async () => {
  const [a, b] = [deptRow(1), deptRow(2)];
  const logs = changeLogs();
  const r = await admin.req('PATCH', '/api/departments', { departments: [
    { id: a.id, name: 'Should not be saved', modules: ['projects'] },
    { id: b.id, modules: ['bogus'] },
  ] });
  assert.equal(r.status, 400, r.text);
  assert.deepEqual(r.json, { error: `${b.name}: Give the department at least one tool.`, department_id: b.id });
  assert.deepEqual(deptRow(a.id), a, 'the first department is untouched');
  assert.deepEqual(deptRow(b.id), b);
  assert.equal(changeLogs(), logs, 'no activity is written for a refused batch');
});

test('a department that does not exist: 400 with its id, nothing saved', async () => {
  const a = deptRow(1);
  const r = await admin.req('PATCH', '/api/departments', { departments: [{ id: a.id, name: 'Nope' }, { id: 99999, name: 'Ghost' }] });
  assert.equal(r.status, 400, r.text);
  assert.equal(r.json.department_id, 99999);
  assert.match(r.json.error, /not found/i);
  assert.deepEqual(deptRow(a.id), a);
});

test('a body without a list of departments is refused', async () => {
  for (const body of [{}, { departments: 'x' }, { departments: [] }, { departments: [null] }, { departments: [{ name: 'no id' }] }]) {
    const r = await admin.req('PATCH', '/api/departments', body);
    assert.equal(r.status, 400, JSON.stringify(body) + ' ' + r.text);
    assert.equal(typeof r.json.error, 'string');
  }
});

test('the same department twice in one batch is refused', async () => {
  const a = deptRow(1);
  const r = await admin.req('PATCH', '/api/departments', { departments: [{ id: a.id, name: 'One' }, { id: a.id, name: 'Two' }] });
  assert.equal(r.status, 400, r.text);
  assert.deepEqual(r.json, { error: `${a.name}: listed twice.`, department_id: a.id }, 'the agreed "<Department name>: <reason>" format');
  assert.deepEqual(deptRow(a.id), a);
});

test('a non-admin gets 403 (the CEO and a lead alike), and a stranger 401', async () => {
  const a = deptRow(1);
  for (const who of ['ceo', 'dlead']) {
    const r = await (await as(d, who)).req('PATCH', '/api/departments', { departments: [{ id: a.id, name: 'Hijack' }] });
    assert.equal(r.status, 403, `${who}: ${r.text}`);
  }
  assert.equal((await new Client(d.base).req('PATCH', '/api/departments', { departments: [{ id: a.id, name: 'Hijack' }] })).status, 401);
  assert.deepEqual(deptRow(a.id), a);
});

test('PATCH /api/departments/:id still works (compatibility), with the same rules', async () => {
  const b = deptRow(2);
  let r = await admin.req('PATCH', `/api/departments/${b.id}`, { name: 'Site (renamed)', modules: ['projects', 'levels', 'team'] });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([deptRow(b.id).name, deptRow(b.id).modules], ['Site (renamed)', 'projects,levels,team']);
  r = await admin.req('PATCH', `/api/departments/${b.id}`, { modules: ['bogus'] });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'Give the department at least one tool.');
  r = await admin.req('PATCH', `/api/departments/${b.id}`, { name: b.name, modules: b.modules.split(',') });
  assert.equal(r.status, 200);
  assert.deepEqual(deptRow(b.id), b);
});

test('branding: the GET payload no longer offers the sign-in photo; a stored photo file stays on disk and cannot be replaced or removed', async () => {
  // a photo left by 1.1
  const dir = path.join(d.dataDir, 'branding'), file = 'photo-1.png';
  fs.writeFileSync(path.join(dir, file), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
  withDb(d.dataDir, (db) => db.prepare("INSERT INTO settings (key,value) VALUES ('photo_file',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(file));
  const g = await new Client(d.base).req('GET', '/api/branding');
  assert.equal(g.status, 200);
  assert.equal('photo' in g.json, false, 'no photo key: ' + g.text);
  for (const k of ['name', 'tagline', 'logo', 'test']) assert.ok(k in g.json, k);
  assert.equal((await new Client(d.base).req('GET', '/api/branding/photo')).status, 404, 'the old photo is no longer served (fix round 1)');
  assert.equal((await admin.req('GET', '/api/branding/photo')).status, 404);
  assert.equal((await admin.upload('/api/branding/photo', 'new.png', Buffer.from('x'))).status, 404, 'no new photo can be uploaded');
  assert.equal((await admin.req('DELETE', '/api/branding/photo')).status, 404, 'the old photo is not deleted');
  assert.equal(fs.existsSync(path.join(dir, file)), true, 'the stored file is untouched');
  assert.equal(withDb(d.dataDir, (db) => db.prepare("SELECT value FROM settings WHERE key='photo_file'").get().value), file);
  // the logo keeps working
  assert.equal((await admin.upload('/api/branding/logo', 'logo.png', Buffer.from('iVBORw0KGgo=', 'base64'))).status, 200);
});
