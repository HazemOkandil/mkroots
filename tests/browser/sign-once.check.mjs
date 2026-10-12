// Task 24 browser checks (decision 12, spec 17.10): sign once per project. Every check asserts real DOM state and the requests the page sends.
// Acceptance round 1, C1 (Task A6): the drawing pad is gone; a new signature is typed (the name box with its live preview).
// Run: node --test --test-concurrency=1 tests/browser/sign-once.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SMILE = 'Smile Clinic #204';
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/; // the sign-in page asks who is signed in before anyone is
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const visible = (page, sel) => page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; })()`);
const newPage = (size = {}) => edge.newPage({ width: 1440, height: 900, ...size });
// every write the page sends, with the answer held back so a second click lands while the first is in flight
const slowFetch = (page, pattern, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET' && ${pattern}.test(String(u))) { window.__calls.push(m + ' ' + String(u) + ' ' + String((o && o.body) || '').slice(0, 60)); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; })()`);
const twoClicks = (page, selector, gap = 30) => page.eval(`(async () => { const el = document.querySelector(${JSON.stringify(selector)}); el.click(); await new Promise((r) => setTimeout(r, ${gap})); el.click(); return true; })()`);

async function projectId(client, name) {
  const r = await client.req('GET', '/api/overview');
  assert.equal(r.status, 200, r.text);
  const p = r.json.projects.find((x) => x.name === name);
  assert.ok(p, `project ${name} is in the overview`);
  return p.id;
}
async function openChecklist(page, id) {
  await page.eval(`location.hash = '#/project/${id}/tasks'`);
  await page.waitFor(`!!document.querySelector('.drawer .drawer-body') && !!document.querySelector('.drawer-head .tab.active') && !!document.querySelector('.cl-item')`);
}
const openSubmit = async (page, taskName) => {
  await page.click(`.drawer [data-act=submit-task][data-name=${JSON.stringify(taskName)}]`);
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=submission]')`);
};

test('a signed member sees the stored signature, a primary Confirm button and a link to type a new one instead', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const smile = await projectId(admin, SMILE);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openChecklist(page, smile);
    await openSubmit(page, 'Mood Board');

    // the dialog's pop-in scales it a little while it opens: wait until it stands at full size (a fixed 400 ms wait flaked once on a busy machine)
    await page.waitFor(`(() => { const t = getComputedStyle(document.querySelector('#modal-root .modal')).transform; return t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)'; })()`, 3000);
    // the stored signature: a readable box (at least 240x80) with a real image in it (the demo's is an SVG)
    const box = await page.eval(`(() => { const e = document.querySelector('#modal-root .sig-preview'); if (!e) return null; const r = e.getBoundingClientRect(), i = e.querySelector('img');
      return { w: r.width, h: r.height, tag: e.tagName, loaded: i.complete && i.naturalWidth > 0, src: i.getAttribute('src').slice(0, 24) }; })()`);
    assert.ok(box, 'the form shows .sig-preview');
    assert.ok(box.w >= 240 && box.h >= 80, `at least 240x80 (got ${box.w}x${box.h})`);
    assert.equal(box.tag, 'DIV', 'not a button: a click must not replace the open form');
    assert.equal(box.loaded, true, 'the stored signature image loads');
    assert.match(box.src, /^data:image\/svg\+xml/);
    assert.equal(await text(page, '#modal-root .sig-stored .sig-by'), 'Signed by Nour (Designer)', 'fix round 1 (I1): who signed, from the server (the demo SVG has no typed name: the account name)');
    assert.equal(await count(page, '#modal-root input[name=signature_name]'), 0, 'no name box until asked for');
    assert.equal(await count(page, '#modal-root .sigpad, #modal-root canvas'), 0, 'no drawing pad anywhere (C1)');

    // one primary button, "Confirm with my signature"
    assert.equal(await text(page, '#modal-root form [type=submit]'), 'Confirm with my signature');
    assert.equal(await page.eval(`document.querySelector('#modal-root form [type=submit]').classList.contains('primary')`), true);
    assert.equal(await count(page, '#modal-root .btn.primary'), 1, 'the one primary button of the screen');
    const link = await page.eval(`(() => { const b = document.querySelector('#modal-root [data-act=sig-type]'); return { text: b.textContent.trim(), primary: b.classList.contains('primary') }; })()`);
    assert.deepEqual(link, { text: 'Type a new signature instead', primary: false });

    // the link reveals the typed-name box (and hides the stored one); the submit button no longer says "Confirm with my signature"
    await page.click('#modal-root [data-act=sig-type]');
    await page.waitFor(`!!document.querySelector('#modal-root input[name=signature_name]')`);
    assert.equal(await visible(page, '#modal-root .sig-stored'), false, 'the stored signature is hidden while typing a new one');
    assert.equal(await text(page, '#modal-root form [type=submit]'), 'Submit for verification');
    assert.equal(await text(page, '#modal-root [data-act=sig-type]'), 'Use my stored signature instead');
    assert.equal(await page.eval(`document.activeElement === document.querySelector('#modal-root input[name=signature_name]')`), true, 'the cursor goes to the box');
    assert.equal(await text(page, '#modal-root .sig-hint'), 'Your name on DentFlow: Nour (Designer)');
    assert.equal(await count(page, '#modal-root .btn.primary'), 1, 'still one primary button');
    // and back
    await page.click('#modal-root [data-act=sig-type]');
    await page.waitFor(`document.querySelectorAll('#modal-root input[name=signature_name]').length === 0`);
    assert.equal(await visible(page, '#modal-root .sig-stored'), true);
    assert.equal(await text(page, '#modal-root form [type=submit]'), 'Confirm with my signature');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('an unsigned member sees the typed-name box only', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Once unsigned browser', doctor: 'Dr. U', department_id: 1 });
    assert.equal(made.status, 200, made.text);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await page.eval(`location.hash = '#/project/${made.json.id}/tasks'`);
    await page.waitFor(`!!document.querySelector('.drawer .drawer-body')`);
    await page.click('.drawer [data-act=submit-task]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=submission] input[name=signature_name]')`);
    assert.equal(await count(page, '#modal-root .sigpad, #modal-root canvas'), 0, 'no drawing pad (C1)');
    assert.equal(await count(page, '#modal-root .sig-preview'), 0, 'no stored signature to show');
    assert.equal(await count(page, '#modal-root [data-act=sig-type]'), 0, 'no "type instead" link');
    assert.equal(await text(page, '#modal-root form [type=submit]'), 'Submit for verification');
    // submitting without a name says so and sends nothing
    const before = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root .form-error').textContent === 'Type your full name to sign.'`);
    assert.equal(page.requests.slice(before).filter((r) => r.method === 'POST').length, 0);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Confirm sends exactly one POST (Review Focus 4) and the details say it was confirmed with the stored signature', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const smile = await projectId(admin, SMILE);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openChecklist(page, smile);
    await openSubmit(page, 'Mood Board');
    await slowFetch(page, '/\\/submissions/');
    await twoClicks(page, '#modal-root form [type=submit]');
    await page.waitFor(`window.__calls.length >= 1`);
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await new Promise((r) => setTimeout(r, 800)); await page.settle();
    assert.equal(await page.eval('window.__calls.length'), 1, 'exactly one POST: ' + JSON.stringify(await page.eval('window.__calls')));
    assert.match(await page.eval('window.__calls[0]'), /^POST \/api\/projects\/\d+\/submissions \{"template_id":"\d+"/);
    assert.ok((await page.eval('window.__calls[0]')).length > 0);
    assert.equal(await count(page, '#toast-root .toast.err'), 0, 'no error toast from a second request');

    // the row now reads "Confirmed with stored signature · Nour (Designer), <date> <time>"
    await page.waitFor(`[...document.querySelectorAll('.cl-item')].some((c) => c.querySelector('.name')?.textContent.trim() === 'Mood Board' && /Confirmed with stored signature/.test(c.textContent))`);
    const line = await page.eval(`[...document.querySelectorAll('.cl-item')].find((c) => c.querySelector('.name')?.textContent.trim() === 'Mood Board').textContent.replace(/\\s+/g, ' ')`);
    assert.ok(line.includes('Confirmed with stored signature · Nour (Designer),'), line);
    assert.match(line, /Confirmed with stored signature · Nour \(Designer\), .+ \d{2}:\d{2} (AM|PM)/, 'the time is the fixed 12-hour text, whatever the browser language'); // the date part follows the browser language

    // the database side: stored, with the same signature the project holds
    const detail = (await admin.req('GET', `/api/projects/${smile}`)).json;
    const mood = detail.submissions.find((s) => s.name === 'Mood Board');
    const mine = detail.members.find((m) => m.name === 'Nour (Designer)');
    assert.equal(mood.signature_source, 'stored');
    assert.equal(mood.signature, mine.signature);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('typing a new signature submits it as typed: no stored note, and the stored signature stays', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const smile = await projectId(admin, SMILE);
    const before = (await admin.req('GET', `/api/projects/${smile}`)).json.members.find((m) => m.name === 'Nour (Designer)').signature;
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openChecklist(page, smile);
    await openSubmit(page, 'MEP Submission');
    await page.click('#modal-root [data-act=sig-type]');
    await page.waitFor(`!!document.querySelector('#modal-root input[name=signature_name]')`);
    await page.type('#modal-root input[name=signature_name]', 'Nour (Designer)');
    await slowFetch(page, '/\\/submissions/');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.settle();
    assert.equal(await page.eval('window.__calls.length'), 1);
    assert.match(await page.eval('window.__calls[0]'), /^POST /);
    await page.waitFor(`[...document.querySelectorAll('.cl-item')].some((c) => c.querySelector('.name')?.textContent.trim() === 'MEP Submission' && /Submitted by/.test(c.textContent))`);
    const line = await page.eval(`[...document.querySelectorAll('.cl-item')].find((c) => c.querySelector('.name')?.textContent.trim() === 'MEP Submission').textContent`);
    assert.ok(!/Confirmed with stored signature/.test(line), line);
    const detail = (await admin.req('GET', `/api/projects/${smile}`)).json;
    const row = detail.submissions.find((s) => s.name === 'MEP Submission');
    assert.equal(row.signature_source, null);
    assert.match(row.signature, /^data:image\/png;base64,/);    assert.equal(detail.members.find((m) => m.name === 'Nour (Designer)').signature, before, 'the stored signature is unchanged');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
