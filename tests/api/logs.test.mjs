// Task 30 (spec 7.8, 17.16): Calls & visits can be searched across the full history and edited.
// Run: node --test tests/api/logs.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser } from '../helpers/client.mjs';

const REC = 7; // Admin & Reception
let d, admin, rec, recMate, recLead, dmem, smem, mkt, demoId;
const add = async (c, body) => { const r = await c.req('POST', '/api/logs', { department_id: REC, kind: 'call_in', subject: 'Entry', ...body }); assert.equal(r.status, 200, r.text); return r.json.id; };
const search = (c, qs) => c.req('GET', `/api/logs?department=${REC}&q=${encodeURIComponent(qs)}`);
const ids = (r) => r.json.logs.map((l) => l.id);

before(async () => {
  d = await startDemo();
  admin = await as(d, 'admin'); rec = await as(d, 'rec'); dmem = await as(d, 'dmem'); smem = await as(d, 'smem'); mkt = await as(d, 'mkt');
  recMate = (await newUser(d, admin, { role: 'member', department_id: REC, name: 'Task30 Reception Mate' })).client;
  recLead = (await newUser(d, admin, { role: 'lead', department_id: REC, name: 'Task30 Reception Lead' })).client;
  demoId = (await rec.req('GET', `/api/logs?department=${REC}`)).json.logs.find((l) => l.contact === 'Dr. Mona Adel').id;
});
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

test('search finds the demo call by contact, and by phone with the spaces typed', async () => {
  assert.ok(ids(await search(rec, 'Mona')).includes(demoId));
  assert.ok(ids(await search(rec, 'mona adel')).includes(demoId), 'case does not matter');
  assert.ok(ids(await search(rec, '100 000')).includes(demoId), 'phone typed with the spaces it is stored with');
  assert.ok(ids(await search(rec, '+20 100')).includes(demoId));
  assert.ok(ids(await search(rec, 'floor 2 timeline')).includes(demoId), 'subject');
  assert.ok(ids(await search(rec, 'Passed to the site')).includes(demoId), 'notes');
  assert.deepEqual(ids(await search(rec, '100 001')), [], 'a different number does not match');
  assert.deepEqual(ids(await search(rec, 'nobody-has-this-text')), []);
});

test('a phone typed without spaces matches a phone stored with them, and the other way round, without false matches', async () => {
  const plain = await add(rec, { subject: 'Plain phone', phone: '01000000000' });
  const dashed = await add(rec, { subject: 'Dashed phone', phone: '0100-555-1212' });
  assert.ok(ids(await search(rec, '100000')).includes(demoId), 'digits only finds the spaced number');
  assert.ok(ids(await search(rec, '100 000')).includes(plain), 'spaced query finds the unspaced number');
  assert.ok(ids(await search(rec, '555 1212')).includes(dashed), 'dashes in the stored number are ignored too');
  assert.ok(!ids(await search(rec, '100 000')).includes(dashed), 'unrelated digits do not match');
  // the digit rule is for phone-like queries of 6+ digits only; shorter runs stay a plain substring search
  const spaced = await add(rec, { subject: 'Spaced digits', phone: '4 7 8' });
  assert.ok(!ids(await search(rec, '47')).includes(spaced), 'a short digit run is not squeezed against the phone');
  assert.ok(!ids(await search(rec, '478')).includes(spaced), 'three digits are not squeezed either');
  assert.ok(ids(await search(rec, '4 7 8')).includes(spaced), 'the text as stored still matches');
  const date = await add(rec, { subject: 'Date-like phone', phone: '2026 10 07' });
  assert.ok(!ids(await search(rec, '(100)')).includes(date), '(100) does not match digits joined across the groups of 2026 10 07');
  assert.ok(!ids(await search(rec, '0 1 0')).includes(date), 'nor 0 1 0');
  assert.ok(ids(await search(rec, '2026 10')).includes(date), 'plain text still matches');
  assert.ok(!ids(await search(rec, '(202) 61')).includes(date), 'five digits are not squeezed');
  assert.ok(ids(await search(rec, '202610 07')).includes(date), 'six or more digits are');
});

test('% and _ and \\ are searched literally', async () => {
  const pct = await add(rec, { subject: 'Discount 50% asked', contact: 'Pct' });
  const und = await add(rec, { subject: 'Ref a_b', contact: 'Und' });
  const back = await add(rec, { subject: 'Folder c\\d', contact: 'Back' });
  const has = (l, ch) => [l.contact, l.phone, l.subject, l.notes].some((x) => x.includes(ch));
  for (const [ch, id] of [['%', pct], ['_', und], ['\\', back]]) {
    const r = await search(rec, ch);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(ids(r), [id], `"${ch}" matches only the row that contains it`);
    assert.ok(r.json.logs.every((l) => has(l, ch)));
  }
  assert.deepEqual(ids(await search(rec, 'a_b')), [und]);
  assert.deepEqual(ids(await search(rec, 'a%b')), [], '% is not a wildcard');
});

test('full history is searched, not only the newest 300', async () => {
  const old = await add(rec, { subject: 'Zzoldest marker entry' });
  for (let i = 0; i < 305; i++) await add(rec, { subject: `Filler ${i}` });
  const all = await rec.req('GET', `/api/logs?department=${REC}`);
  assert.equal(all.json.logs.length, 300);
  assert.ok(!ids(all).includes(old), 'the old row is beyond the newest 300');
  assert.ok(all.json.logs[0].id > all.json.logs[299].id, 'newest first');
  assert.deepEqual(ids(await search(rec, 'Zzoldest')), [old]);
  const w = await rec.req('GET', `/api/logs?department=${REC}&q=Filler`);
  assert.equal(w.json.logs.length, 300, 'at most 300');
  assert.ok(w.json.logs.every((l) => typeof l.created_by_name === 'string'));
});

test('the kind is checked against the real list, not object keys', async () => {
  const id = await add(rec, { subject: 'Kind check' });
  for (const k of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { kind: k })).status, 400, k);
  const made = await add(rec, { subject: 'Proto kind', kind: '__proto__' });
  const row = (await search(rec, 'Proto kind')).json.logs.find((l) => l.id === made);
  assert.equal(row.kind, 'other', 'an unknown kind on a new entry falls back to other');
  const row2 = (await search(rec, 'Kind check')).json.logs.find((l) => l.id === id);
  assert.equal(row2.kind, 'call_in', 'a refused edit changed nothing');
});

test('who can search', async () => {
  assert.equal((await search(smem, 'Mona')).status, 403, 'another department');
  assert.equal((await search(dmem, 'Mona')).status, 403);
  assert.equal((await search(mkt, 'Mona')).status, 403);
  assert.equal((await search(admin, 'Mona')).status, 200);
  assert.equal((await search(recLead, 'Mona')).status, 200);
  assert.equal((await rec.req('GET', '/api/logs')).status, 200, 'own department by default');
  assert.equal((await admin.req('GET', '/api/logs')).status, 400, 'oversight must choose');
  assert.equal((await rec.req('GET', '/api/logs?department=999')).status, 403);
});

test('edit: author, their lead, admin; nobody else', async () => {
  const id = await add(rec, { subject: 'To edit', contact: 'Old', phone: '111', notes: 'n0' });
  const r1 = await rec.req('PATCH', `/api/logs/${id}`, { subject: 'Edited by author', contact: 'New contact', kind: 'visit', phone: '222', notes: 'n1' });
  assert.equal(r1.status, 200, r1.text);
  let row = (await search(rec, 'Edited by author')).json.logs.find((l) => l.id === id);
  assert.ok(row.edited_at, 'edited_at set'); assert.ok(row.edited_by, 'edited_by set');
  assert.deepEqual([row.subject, row.contact, row.kind, row.phone, row.notes], ['Edited by author', 'New contact', 'visit', '222', 'n1']);
  assert.ok(row.edited_by_name);
  assert.equal((await recLead.req('PATCH', `/api/logs/${id}`, { subject: 'By lead' })).status, 200);
  assert.equal((await admin.req('PATCH', `/api/logs/${id}`, { subject: 'By admin' })).status, 200);
  assert.equal((await recMate.req('PATCH', `/api/logs/${id}`, { subject: 'No' })).status, 403, 'another reception member');
  assert.equal((await dmem.req('PATCH', `/api/logs/${id}`, { subject: 'No' })).status, 403, 'a design member');
  assert.equal((await smem.req('PATCH', `/api/logs/${id}`, { subject: 'No' })).status, 403);
  row = (await search(rec, 'By admin')).json.logs.find((l) => l.id === id);
  assert.equal(row.subject, 'By admin', 'refused edits changed nothing');
  assert.equal((await rec.req('PATCH', '/api/logs/999999', { subject: 'x' })).status, 404);
  // the activity feed records it
  const act = (await admin.req('GET', `/api/activity?department=${REC}&limit=500`)).json.activity;
  assert.ok(act.some((a) => a.action === 'log_edited' && a.entity_id === id), 'log_edited activity');
});

test('edit validation: fields go through str(); subject and kind are checked', async () => {
  const id = await add(rec, { subject: 'Validate me' });
  const a = await rec.req('PATCH', `/api/logs/${id}`, { subject: { a: 1 } });
  assert.deepEqual([a.status, a.json.error], [400, 'Subject is required.']);
  assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { subject: '   ' })).status, 400);
  assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { kind: 'nonsense' })).status, 400);
  assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { contact: { x: 1 } })).status, 200);
  const row = (await search(rec, 'Validate me')).json.logs.find((l) => l.id === id);
  assert.equal(row.contact, '', 'an object is not text: it becomes empty, never "[object Object]"');
  assert.equal(row.edited_at ? 1 : 0, 1);
  // fields that are left out keep their value
  assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { notes: 'only notes' })).status, 200);
  const row2 = (await search(rec, 'Validate me')).json.logs.find((l) => l.id === id);
  assert.deepEqual([row2.subject, row2.notes], ['Validate me', 'only notes']);
});

test('the workspace log list carries the edited mark too', async () => {
  const ws = (await rec.req('GET', `/api/departments/${REC}/workspace`)).json;
  assert.ok(ws.logs.every((l) => 'edited_at' in l && 'edited_by_name' in l));
});

test('editing and deleting need the Calls & visits tool to be on for the department (oversight excepted)', async () => {
  const id = await add(rec, { subject: 'Tool switch' });
  const mods = (await rec.req('GET', `/api/departments/${REC}/workspace`)).json.department.modules;
  assert.ok(mods.includes('log'));
  const set = (m) => admin.req('PATCH', `/api/departments/${REC}`, { modules: m });
  assert.equal((await set(mods.filter((m) => m !== 'log'))).status, 200);
  try {
    assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { subject: 'Nope' })).status, 403, 'author');
    assert.equal((await recLead.req('PATCH', `/api/logs/${id}`, { subject: 'Nope' })).status, 403, 'lead');
    assert.equal((await rec.req('DELETE', `/api/logs/${id}`)).status, 403, 'author delete');
    assert.equal((await admin.req('PATCH', `/api/logs/${id}`, { subject: 'Admin still can' })).status, 200, 'oversight');
  } finally { assert.equal((await set(mods)).status, 200); }
  assert.equal((await rec.req('PATCH', `/api/logs/${id}`, { subject: 'Back on' })).status, 200);
  assert.equal((await rec.req('DELETE', `/api/logs/${id}`)).status, 200);
});