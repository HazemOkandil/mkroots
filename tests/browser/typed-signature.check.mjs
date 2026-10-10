// C1 (Task A6) browser checks: signing is by typed name only. The form shows one text box with the account name as a hint, a live preview
// in the handwriting font with the stamp line, checks the name before sending, and sends the rendered PNG (plus the typed text).
// Run: node --test --test-concurrency=1 tests/browser/typed-signature.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject, newUser, USER_PW } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';
import { decodePng, encodePng } from './png.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const NOUR = 'Nour (Designer)';
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
// every write the page sends, with its body; the answer is held back so a second click lands while the first is in flight
const watchWrites = (page, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET') { window.__calls.push({ m, u: String(u), body: String((o && o.body) || '') }); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; return true; })()`);
const posts = async (page, re) => (await page.eval('window.__calls')).filter((c) => c.m === 'POST' && re.test(c.u));
const member = (d, pid, email) => withDb(d.dataDir, (db) => ({ ...db.prepare(`SELECT signature, signature_name FROM project_members WHERE project_id=? AND user_id=(SELECT id FROM users WHERE email=?)`).get(pid, email) }));
const STAMP = (name, email) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · ${email.replace(/\./g, '\\.')} · \\d{1,2} [A-Z][a-z]{2} \\d{4} \\d{2}:\\d{2} (AM|PM)$`);

async function openSign(page, pid) {
  await page.eval(`location.hash = '#/project/${pid}/overview'`);
  await page.waitFor(`!!document.querySelector('.drawer [data-act=sign]')`, 8000);
  await page.click('.drawer [data-act=sign]');
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=sign] input[name=signature_name]')`);
  await new Promise((r) => setTimeout(r, 300)); // the dialog's pop-in
}
async function signInAs(page, d, email) { // a person made by newUser (not a demo account)
  await page.waitFor(`!!document.querySelector('form[data-form=login]')`, 10000);
  await page.type('form[data-form=login] [name=email]', email);
  await page.type('form[data-form=login] [name=password]', USER_PW);
  await page.click('form[data-form=login] [type=submit]');
  await page.waitFor('!!document.querySelector(".shell")', 10000);
}
// the stored PNG: 1200x400 (600x200 at 2x), within validSig's limit, with ink in it
function checkPng(sig) {
  assert.match(sig, /^data:image\/png;base64,[A-Za-z0-9+/=]+$/);
  assert.ok(sig.length <= 200000, `small enough for validSig (${sig.length} characters)`);
  const png = decodePng(Buffer.from(sig.split(',')[1], 'base64'));
  assert.deepEqual([png.width, png.height], [1200, 400]);
  let ink = 0; for (let i = 3; i < png.data.length; i += 4) if (png.data[i] > 128) ink++;
  assert.ok(ink > 2000, `the name and the stamp are drawn (${ink} inked pixels)`);
  return png;
}

test('sign on: one labelled box with the hint, a live handwriting preview with the stamp, Enter sends one PNG', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Typed sign browser', doctor: 'Dr. T', department_id: 1 });
    assert.equal(made.status, 200, made.text);
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openSign(page, made.json.id);

    // the control: no drawing pad, one box with its label, the account name as the hint, one primary button
    assert.equal(await count(page, '#modal-root .sigpad, #modal-root canvas'), 0, 'no drawing pad');
    assert.equal(await page.eval(`(() => { const i = document.querySelector('#modal-root input[name=signature_name]'); return i.labels.length === 1 ? i.labels[0].textContent.trim() : ''; })()`), 'Type your full name to sign');
    assert.equal(await text(page, '#modal-root .sig-hint'), `Your name on DentFlow: ${NOUR}`);
    assert.equal(await page.eval(`(() => { const i = document.querySelector('#modal-root input[name=signature_name]'); return (i.getAttribute('aria-describedby') || '').split(' ').some((id) => document.getElementById(id)?.classList.contains('sig-hint')); })()`), true, 'the hint is the box\'s description');
    assert.equal(await page.eval(`document.querySelector('#modal-root input[name=signature_name]').value`), '', 'empty to start with');
    assert.equal(await count(page, '#modal-root .btn.primary'), 1); assert.equal(await text(page, '#modal-root .btn.primary'), 'Sign');
    assert.equal(await page.eval(`document.activeElement === document.querySelector('#modal-root input[name=signature_name]')`), true, 'the cursor is in the box');

    // the live preview: the typed name in Dancing Script, the stamp line under it
    await page.type('#modal-root input[name=signature_name]', 'nour (designer)');
    await page.waitFor(`document.querySelector('#modal-root .sig-name').textContent === 'nour (designer)'`);
    assert.match(await page.eval(`getComputedStyle(document.querySelector('#modal-root .sig-name')).fontFamily`), /^"Dancing Script"/);
    await page.waitFor(`document.fonts.check('28px "Dancing Script"', 'nour')`, 5000);
    assert.equal(await page.eval(`document.querySelector('#modal-root .sig-name').classList.contains('ar')`), false);
    assert.match(await text(page, '#modal-root .sig-stamp'), STAMP(NOUR, 'designer@dentflow.local'));
    assert.equal(await page.eval(`(() => { const r = document.querySelector('#modal-root .sig-name').getBoundingClientRect(); return r.width > 50 && r.height >= 28; })()`), true, 'the preview has a real size');

    // Enter sends it: exactly one POST with the PNG and the typed text
    await watchWrites(page, 50);
    await page.press('Enter');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.settle();
    const sent = await posts(page, /\/sign$/);
    assert.equal(sent.length, 1, JSON.stringify(sent.map((c) => c.u)));
    const body = JSON.parse(sent[0].body);
    assert.deepEqual(Object.keys(body).sort(), ['signature', 'signature_name']);
    assert.equal(body.signature_name, 'nour (designer)');
    checkPng(body.signature);
    assert.deepEqual(member(d, made.json.id, 'designer@dentflow.local'), { signature: body.signature, signature_name: 'nour (designer)' });
    // and the drawer shows it like any other signature
    await page.waitFor(`[...document.querySelectorAll('.drawer .member')].some((m) => m.textContent.includes(${JSON.stringify(NOUR)}) && m.querySelector('.sig-preview img')?.naturalWidth > 0)`, 8000);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('a wrong or empty name shows the message, marks the box and sends nothing; typing clears the message', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Typed mismatch browser', doctor: 'Dr. M', department_id: 1 });
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openSign(page, made.json.id);
    await watchWrites(page, 50);
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root .form-error').textContent === 'Type your full name to sign.'`);
    await page.type('#modal-root input[name=signature_name]', 'Taher (Design lead)');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root .form-error').textContent === ${JSON.stringify(`Type your name exactly as it is on your account: ${NOUR}.`)}`);
    assert.equal(await page.eval(`document.querySelector('#modal-root input[name=signature_name]').getAttribute('aria-invalid')`), 'true');
    assert.equal(await page.eval(`document.activeElement === document.querySelector('#modal-root input[name=signature_name]')`), true, 'the cursor goes back to the box');
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(await page.eval('window.__calls'), [], 'no request was sent');
    await page.press('Backspace');
    await page.waitFor(`document.querySelector('#modal-root .form-error').textContent === ''`);
    assert.equal(await page.eval(`document.querySelector('#modal-root input[name=signature_name]').getAttribute('aria-invalid')`), null);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('an Arabic name: the preview runs right to left in Aref Ruqaa; diacritics and alef forms are accepted', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const AR = 'أحمد عبد الله';
    const person = await newUser(d, admin, { role: 'member', department_id: 1, name: AR });
    const made = await createProject(admin, { name: 'Typed Arabic browser', doctor: 'Dr. A', department_id: 1 });
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signInAs(page, d, person.email);
    await openSign(page, made.json.id);
    assert.equal(await text(page, '#modal-root .sig-hint'), `Your name on DentFlow: ${AR}`);
    const typed = 'احمد عَبد الله';
    await page.type('#modal-root input[name=signature_name]', typed);
    await page.waitFor(`document.querySelector('#modal-root .sig-name').textContent === ${JSON.stringify(typed)}`);
    const look = await page.eval(`(() => { const n = document.querySelector('#modal-root .sig-name'), i = document.querySelector('#modal-root input[name=signature_name]'); return { ar: n.classList.contains('ar'), dir: getComputedStyle(n).direction, family: getComputedStyle(n).fontFamily, inputDir: getComputedStyle(i).direction }; })()`);
    assert.equal(look.ar, true); assert.equal(look.dir, 'rtl'); assert.match(look.family, /^"Aref Ruqaa"/); assert.equal(look.inputDir, 'rtl', 'the box itself follows the text (dir=auto)');
    await page.waitFor(`document.fonts.check('28px "Aref Ruqaa"', ${JSON.stringify(typed)})`, 5000);
    assert.ok(page.requests.some((r) => r.url === d.base + '/fonts/aref-ruqaa-400-v1.ttf' && r.status === 200), 'the Arabic handwriting came from DentFlow');
    await watchWrites(page, 50);
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.settle();
    const sent = await posts(page, /\/sign$/);
    assert.equal(sent.length, 1);
    const row = member(d, made.json.id, person.email);
    assert.equal(row.signature_name, typed);
    checkPng(row.signature);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('a double click on Sign sends one POST', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Typed double click', doctor: 'Dr. D', department_id: 1 });
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openSign(page, made.json.id);
    await page.type('#modal-root input[name=signature_name]', NOUR);
    await watchWrites(page, 400);
    await page.eval(`(async () => { const b = document.querySelector('#modal-root form [type=submit]'); b.click(); await new Promise((r) => setTimeout(r, 30)); b.click(); await new Promise((r) => setTimeout(r, 30)); b.click(); return true; })()`);
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await new Promise((r) => setTimeout(r, 800)); await page.settle();
    assert.equal((await posts(page, /\/sign$/)).length, 1, JSON.stringify(await page.eval('window.__calls.map((c) => c.u)')));
    assert.equal(await count(page, '#toast-root .toast.err'), 0);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('old signatures still show: the demo SVGs and a 1.1 drawn PNG', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const smile = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === 'Smile Clinic #204').id;
    // a drawn 1.1 signature: a 360x120 PNG (the size the 1.1 pad saved) with a gold stroke and no typed name, as 1.1 stored it
    const px = new Uint8Array(360 * 120 * 4); for (let x = 40; x < 320; x++) for (let t = 0; t < 3; t++) px.set([212, 175, 55, 255], ((60 + Math.round(20 * Math.sin(x / 25)) + t) * 360 + x) * 4);
    const OLD = 'data:image/png;base64,' + encodePng({ width: 360, height: 120, data: px }).toString('base64');
    withDb(d.dataDir, (db) => db.prepare(`INSERT INTO project_members (project_id,user_id,signature,signed_at) VALUES (?,(SELECT id FROM users WHERE email='design.lead@dentflow.local'),?,?)`).run(smile, OLD, new Date().toISOString()));
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'admin');
    await page.eval(`location.hash = '#/project/${smile}/overview'`);
    await page.waitFor(`document.querySelectorAll('.drawer .member .sig-preview img').length >= 2`, 8000);
    await page.waitFor(`[...document.querySelectorAll('.drawer .member .sig-preview img')].every((i) => i.complete)`);
    const imgs = await page.eval(`[...document.querySelectorAll('.drawer .member .sig-preview img')].map((i) => ({ kind: i.getAttribute('src').split(/[;,]/)[0], w: i.naturalWidth, h: i.naturalHeight }))`);
    assert.ok(imgs.some((i) => i.kind === 'data:image/svg+xml' && i.w > 0), JSON.stringify(imgs));
    assert.ok(imgs.some((i) => i.kind === 'data:image/png' && i.w === 360 && i.h === 120), 'the 1.1 PNG at its own size: ' + JSON.stringify(imgs));
    assert.ok(imgs.every((i) => i.w > 0), 'every signature loads: ' + JSON.stringify(imgs));
    // the checklist's demo submissions (SVG) still show too
    await page.eval(`location.hash = '#/project/${smile}/tasks'`);
    await page.waitFor(`!!document.querySelector('.cl-item .sig-preview img')`, 8000);
    assert.equal(await page.eval(`[...document.querySelectorAll('.cl-item .sig-preview img')].every((i) => i.complete && i.naturalWidth > 0)`), true);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('390 px phone: the form fits, the preview wraps a long name, and signing works', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Typed phone', doctor: 'Dr. P', department_id: 1 });
    const page = await edge.newPage({ width: 390, height: 844, mobile: true });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openSign(page, made.json.id);
    await page.type('#modal-root input[name=signature_name]', NOUR);
    await page.waitFor(`document.querySelector('#modal-root .sig-name').textContent === ${JSON.stringify(NOUR)}`);
    const box = await page.eval(`(() => { const m = document.querySelector('#modal-root .modal').getBoundingClientRect(), p = document.querySelector('#modal-root .sig-preview-live').getBoundingClientRect(), s = document.querySelector('#modal-root .sig-stamp');
      return { inside: p.left >= m.left - 1 && p.right <= m.right + 1, wide: s.scrollWidth <= s.clientWidth + 1, right: m.right }; })()`);
    assert.equal(box.inside, true, 'the preview stays inside the dialog'); assert.equal(box.wide, true, 'the stamp line wraps instead of spilling');
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll at 390 px');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    checkPng(member(d, made.json.id, 'designer@dentflow.local').signature);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
