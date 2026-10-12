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
// Ruling F2 (final review): a request with no signature_name at all comes from a page still running the old (1.1) code, which has no box to
// type a name in; it is told to reload instead of being asked to type.
const OLD_PAGE = 'Roots was updated. Press F5 to reload this page, then sign again.';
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
  assert.equal(r.status, 400, 'no typed name: refused'); assert.equal(r.json.error, OLD_PAGE, 'F2: no signature_name at all: an old page, told to reload');
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: null });
  assert.equal(r.status, 400); assert.equal(r.json.error, OLD_PAGE);
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: '' });
  assert.equal(r.status, 400); assert.equal(r.json.error, EMPTY, 'an empty box on the new page: type your name');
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
  assert.equal(r.status, 400); assert.equal(r.json.error, OLD_PAGE, 'F2: an old page submitting a drawn signature is told to reload');
  r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Typed work', signature: PNG, signature_name: '' });
  assert.equal(r.status, 400); assert.equal(r.json.error, EMPTY);
  assert.equal(count('submissions'), before);
  r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Typed work', signature: PNG, signature_name: 'NOUR (DESIGNER)' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(subRow(r.json.id), { signature: PNG, signature_name: 'NOUR (DESIGNER)', signature_source: null });
});

// A10 (A6 review N1): invisible direction and zero-width marks are dropped and compatibility letters unfolded (NFKC) before the typed name is
// stored, so "Signed by" shows the person's own name plainly. The name rule still decides with the same answer.
test('the stored typed name has no invisible marks and plain letters (sign on, submission, Signed by)', async () => {
  const p = await newProject('Typed clean name');
  let r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: '‮Nour​ (Designer)‬﻿' });
  assert.equal(r.status, 200, r.text);
  assert.equal(memberRow(p, 'designer@dentflow.local').signature_name, NOUR, 'override, zero-width and BOM marks are not stored');
  assert.equal((await admin.req('GET', `/api/projects/${p}`)).json.members.find((m) => m.name === NOUR).signature_name, NOUR, 'the Signed by name is the clean one');
  r = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Clean name work', signature: PNG, signature_name: 'Ｎｏｕｒ　(Designer)⁦⁩' });
  assert.equal(r.status, 200, r.text);
  assert.equal(subRow(r.json.id).signature_name, NOUR, 'fullwidth letters and the ideographic space are stored as plain text');
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: '​‍⁦' });
  assert.equal(r.status, 400, 'only invisible marks: no name'); assert.equal(r.json.error, EMPTY);
  r = await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: 'Taher​ (Design lead)' });
  assert.equal(r.status, 400); assert.equal(r.json.error, MISMATCH(NOUR));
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
  const cols = (t, name) => withDb(d.dataDir, (db) => db.prepare(`PRAGMA table_info(${t})`).all().find((c) => c.name === name));
  for (const [t, name] of [['project_members', 'signature_name'], ['submissions', 'signature_name'], ['project_members', 'signature_name_at']]) {
    const c = cols(t, name); assert.ok(c, `${t}.${name}`); assert.equal(c.notnull, 0); assert.equal(c.dflt_value, null); assert.equal(c.type, 'TEXT');
  }
});

// ------------------------------------------------------------------------------------------------ fix round 1
const BAD_IMAGE = 'The signature could not be read. Type your name again.';
const pngOf = (width, height) => 'data:image/png;base64,' + encodePng({ width, height, data: new Uint8Array(width * height * 4) }).toString('base64');

test('I1: a new signature must be a PNG of the size the page draws (1200x400, or 600x200 at 1x), read from its IHDR', async () => {
  const p = await newProject('Typed shape check');
  const sign = (signature) => dmem.req('POST', `/api/projects/${p}/sign`, { signature, signature_name: NOUR });
  const submit = (signature) => dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Shape', signature, signature_name: NOUR });
  const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
  const notPng = 'data:image/png;base64,' + Buffer.from('GIF89a this is not a PNG at all, but long enough').toString('base64');
  for (const [what, signature] of [['1x1', pngOf(1, 1)], ['360x120 (the 1.1 pad)', pngOf(360, 120)], ['400x1200', pngOf(400, 1200)], ['a JPEG', JPEG], ['not a PNG inside', notPng]]) {
    for (const r of [await sign(signature), await submit(signature)]) { assert.equal(r.status, 400, what); assert.equal(r.json.error, BAD_IMAGE, what); }
  }
  for (const [w, h] of [[1200, 400], [600, 200]]) {
    assert.equal((await sign(pngOf(w, h))).status, 200, `${w}x${h} sign-on`);
    assert.equal((await submit(pngOf(w, h))).status, 200, `${w}x${h} submission`);
  }
});

test('I1: every signature payload says who signed: the typed name, or the account name for old signatures', async () => {
  const p = await newProject('Typed signed by');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: 'nour (designer)' })).status, 200);
  const card = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.id === p);
  assert.equal(card.first_signature, PNG); assert.equal(card.first_signer, NOUR); assert.equal(card.first_signature_name, 'nour (designer)');
  const detail = (await admin.req('GET', `/api/projects/${p}`)).json;
  const m = detail.members.find((x) => x.name === NOUR);
  assert.equal(m.signature_name, 'nour (designer)'); assert.equal(m.signature, PNG);
  assert.equal('signature_name_at' in m, false, 'the bookkeeping column stays on the server');
  const s = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'Signed by check', use_project_signature: true });
  assert.equal((await admin.req('GET', `/api/projects/${p}`)).json.submissions.find((x) => x.id === s.json.id).signature_name, 'nour (designer)');
  // the demo signatures (SVG) have no typed name: the payload carries the account name to fall back on
  const smile = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === 'Smile Clinic #204');
  assert.match(smile.first_signature, /^data:image\/svg\+xml/); assert.equal(smile.first_signature_name, null); assert.ok(smile.first_signer);
});

test('M2: a typed name counts only for the signature it was typed with (a 1.1 re-sign after a rollback leaves it behind)', async () => {
  const p = await newProject('Typed rollback');
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: NOUR })).status, 200);
  const stamp = withDb(d.dataDir, (db) => db.prepare(`SELECT signed_at, signature_name_at FROM project_members WHERE project_id=? AND user_id=(SELECT id FROM users WHERE email='designer@dentflow.local')`).get(p));
  assert.equal(stamp.signature_name_at, stamp.signed_at, 'stored together');
  // what 1.1 does on POST /sign: a new drawn PNG and signed_at, nothing else
  const OLD = pngOf(1, 1);
  withDb(d.dataDir, (db) => db.prepare(`UPDATE project_members SET signature=?, signed_at=? WHERE project_id=? AND user_id=(SELECT id FROM users WHERE email='designer@dentflow.local')`).run(OLD, new Date(Date.now() + 1000).toISOString(), p));
  const m = (await admin.req('GET', `/api/projects/${p}`)).json.members.find((x) => x.name === NOUR);
  assert.equal(m.signature, OLD); assert.equal(m.signature_name, null, 'the stale name is not offered');
  const card = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.id === p);
  assert.equal(card.first_signature_name, null); assert.equal(card.first_signer, NOUR);
  const s = await dmem.req('POST', `/api/projects/${p}/submissions`, { name: 'After a 1.1 re-sign', use_project_signature: true });
  assert.equal(s.status, 200, s.text);
  assert.deepEqual(subRow(s.json.id), { signature: OLD, signature_name: null, signature_source: 'stored' });
  // signing again in 1.2 makes the typed name count again
  assert.equal((await dmem.req('POST', `/api/projects/${p}/sign`, { signature: PNG, signature_name: NOUR })).status, 200);
  assert.equal((await admin.req('GET', `/api/projects/${p}`)).json.members.find((x) => x.name === NOUR).signature_name, NOUR);
});
