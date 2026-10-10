// C1 (Task A6): signing is by typed name only. The page renders the typed name into the same PNG data URL as before (validSig and the
// stored format are unchanged, so 1.1 still reads it after a rollback) and also sends signature_name, the text that was typed. The server
// checks that text against the account's own name with the same rule as the page (tests/helpers/name-cases.mjs) and stores it.
// Run: node --test tests/api/typed-signature.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { encodePng } from '../browser/png.mjs';
import { NAME_CASES } from '../helpers/name-cases.mjs';

const MISMATCH = (name) => `Type your name exactly as it is on your account: ${name}.`;
const EMPTY = 'Type your full name to sign.';
const NOUR = 'Nour (Designer)';
// a real 1200x400 PNG like the one the page renders (a transparent canvas with a few strokes of ink)
function realPng() {
  const width = 1200, height = 400, data = new Uint8Array(width * height * 4);
  for (let x = 100; x < 1100; x++) for (let y = 180 + Math.round(30 * Math.sin(x / 40)), t = 0; t < 4; t++) data.set([236, 230, 220, 255], ((y + t) * width + x) * 4);
  return 'data:image/png;base64,' + encodePng({ width, height, data }).toString('base64');
}
const PNG = realPng();

let d, admin, dmem;
before(async () => { d = await startDemo(); admin = await as(d, 'admin'); dmem = await as(d, 'dmem'); });
after(async () => { await d.stop(); assert.deepEqual(d.errors(), []); });

const newProject = async (name, department_id = 1) => { const r = await createProject(admin, { name, doctor: 'Dr. Typed', department_id }); assert.equal(r.status, 200, r.text); return r.json.id; };
const memberRow = (pid, email) => withDb(d.dataDir, (db) => ({ ...db.prepare(`SELECT signature, signature_name FROM project_members WHERE project_id=? AND user_id=(SELECT id FROM users WHERE email=?)`).get(pid, email) }));
const subRow = (id) => withDb(d.dataDir, (db) => ({ ...db.prepare(`SELECT signature, signature_name, signature_source FROM submissions WHERE id=?`).get(id) }));
const count = (table) => withDb(d.dataDir, (db) => db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n);

test('the real PNG fits validSig (the page keeps it under 200,000 characters)', () => { assert.ok(PNG.length < 200000, String(PNG.length)); });

test('sign on: the typed name is checked against the account name, and stored with the PNG', async () => {
  const p = await newProject('Typed sign on');
  const before = count('project_members');
  let r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG });
  assert.equal(r.status, 400, 'no typed name: refused'); assert.equal(r.json.error, EMPTY);
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: '   ' });
  assert.equal(r.status, 400); assert.equal(r.json.error, EMPTY);
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: 'Taher (Design lead)' });
  assert.equal(r.status, 400, 'someone else\'s name is refused (Review Focus 5)'); assert.equal(r.json.error, MISMATCH(NOUR));
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: { name: NOUR } });
  assert.equal(r.status, 400, 'an object is not a name'); assert.equal(r.json.error, EMPTY);
  assert.equal(count('project_members'), before, 'nothing written by a refused signature');
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: '  nour  (designer) ' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(memberRow(p, 'designer@dentflow.local'), { signature: PNG, signature_name: 'nour (designer)' }, 'the PNG unchanged; the typed text trimmed, inner spaces collapsed');
  // signing again replaces both
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: NOUR });
  assert.equal(r.status, 200, r.text);
  assert.equal(memberRow(p, 'designer@dentflow.local').signature_name, NOUR);
  // the image is still checked as before (PNG or JPEG data URL, at most 200,000 characters)
  for (const signature of ['hello', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,' + 'A'.repeat(200000)]) {
    r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature, signature_name: NOUR });
    assert.equal(r.status, 400, signature.slice(0, 30));
  }
});

test('submission: the typed name is checked and stored; a mismatch writes nothing', async () => {
  const p = await newProject('Typed submission');
  const before = count('submissions');
  let r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Typed work', signature: PNG, signature_name: 'Nour' });
  assert.equal(r.status, 400); assert.equal(r.json.error, MISMATCH(NOUR));
  r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Typed work', signature: PNG });
  assert.equal(r.status, 400); assert.equal(r.json.error, EMPTY);
  assert.equal(count('submissions'), before);
  r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Typed work', signature: PNG, signature_name: 'NOUR (DESIGNER)' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(subRow(r.json.id), { signature: PNG, signature_name: 'NOUR (DESIGNER)', signature_source: null });
});

test('sign once still works: confirming with the stored signature copies the PNG and the typed name, no new name needed', async () => {
  const p = await newProject('Typed sign once');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: NOUR })).status, 200);
  const r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Confirmed typed', use_project_signature: true });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(subRow(r.json.id), { signature: PNG, signature_name: NOUR, signature_source: 'stored' });
  // a 1.1 or demo signature has no typed name: confirming with it still works and stores none
  const smile = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === 'Smile Clinic #204').id;
  const old = await dmem.req('POST', `/api/projects/${smile}/submissions`, { name: 'Confirmed with the demo SVG', use_project_signature: true });
  assert.equal(old.status, 200, old.text);
  const row = subRow(old.json.id);
  assert.match(row.signature, /^data:image\/svg\+xml/); assert.equal(row.signature_name, null); assert.equal(row.signature_source, 'stored');
  // no stored signature: the message now says to type
  const q = await newProject('Typed nothing stored');
  const none = await dmem.req('POST', `/api/projects/${q}/submissions`, { name: 'x', use_project_signature: true });
  assert.equal(none.status, 400); assert.equal(none.json.error, 'Sign onto this project first, or type your name to sign.');
});

test('the name rule, one account per name (Arabic: diacritics, tatweel, alef forms, ى/ي, ة/ه)', async () => {
  const people = new Map();
  for (const [account] of NAME_CASES) if (!people.has(account)) people.set(account, await newUser(d, admin, { role: 'member', department_id: 1, name: account }));
  const p = await newProject('Typed name rule');
  for (const [account, typed, ok] of NAME_CASES) {
    const r = await people.get(account).client.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: typed });
    assert.equal(r.status, ok ? 200 : 400, `${JSON.stringify(typed)} for ${JSON.stringify(account)}: ${r.text}`);
    if (!ok) assert.equal(r.json.error, typed.trim() ? MISMATCH(account) : EMPTY);
  }
});

test('the new columns are nullable and added on start (1.1 inserts without them)', () => {
  const cols = (t) => withDb(d.dataDir, (db) => db.prepare(`PRAGMA table_info(${t})`).all().find((c) => c.name === 'signature_name'));
  for (const t of ['project_members', 'submissions']) { const c = cols(t); assert.ok(c, `${t}.signature_name`); assert.equal(c.notnull, 0); assert.equal(c.dflt_value, null); assert.equal(c.type, 'TEXT'); }
});
