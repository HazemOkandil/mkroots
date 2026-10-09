// Task 33 browser checks (decision 18, spec 17.18 "Pieces"): a file over 50 MiB goes up through the Papers upload in pieces, with one
// progress bar for the whole file; a dropped piece shows "Paused, resuming…" and the upload carries on from what the server has.
// The dropped piece is made with the DevTools Fetch domain (Fetch.failRequest), once.
// Run: node --test --test-concurrency=1 tests/browser/uploads.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startDemo } from '../helpers/demo-server.mjs';
import { startExpiryProxy } from '../helpers/expiry-proxy.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const MiB = 1048576, PIECE = 52428800, SIZE = 60 * MiB, DESIGN = 1;
const PAUSED = 'Paused, resuming…';
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const DROPPED = /^Failed to load resource: net::ERR_CONNECTION_RESET \(http:\/\/127\.0\.0\.1:\d+\/api\/uploads\/[0-9a-f]{32}\?offset=52428800\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e) && !DROPPED.test(e));
// the file's bytes: byte i is i % 251, made the same way in the page and here
const expected = (() => { const b = Buffer.alloc(SIZE); for (let i = 0; i < SIZE; i++) b[i] = i % 251; return crypto.createHash('sha256').update(b).digest('hex'); })();

let edge, d, admin, dlead, proj;
before(async () => {
  edge = await launchEdge(); d = await startDemo({ testCopy: false });
  admin = await as(d, 'admin'); dlead = await as(d, 'dlead');
  proj = (await createProject(admin, { name: 'T33 big papers', department_id: DESIGN })).json.id; assert.ok(proj);
});
after(async () => { try { await edge.close(); } finally { await d.stop(); } assert.deepEqual(d.errors(), []); });

async function openPapers() {
  const page = await edge.newPage({ width: 1440, height: 900 });
  await page.send('Network.enable', { maxPostDataSize: 1024 }); // never copy a 50 MiB piece into a DevTools event
  await page.goto(d.base + '/');
  await signIn(page, d, 'dlead');
  await page.eval(`location.hash = '#/project/${proj}/papers'`);
  await page.waitFor(`!!document.querySelector('.drawer [data-act=upload-paper]')`, 10000);
  await page.settle();
  // every state of the upload panel, as the page shows it
  await page.eval(`(() => { window.__up = { texts: [], values: [], bars: 0, banner: false }; new MutationObserver(() => { if (document.querySelector('#access-banner')) window.__up.banner = true; const p = document.querySelector('#upload-panel'); if (!p) return;
    const t = p.querySelector('.up-t'), b = p.querySelector('.up-bar'); window.__up.bars = Math.max(window.__up.bars, document.querySelectorAll('#upload-panel, .up-bar').length);
    if (t && window.__up.texts[window.__up.texts.length - 1] !== t.textContent) window.__up.texts.push(t.textContent); if (b) window.__up.values.push(Number(b.getAttribute('aria-valuenow'))); })
    .observe(document.body, { childList: true, subtree: true }); return true; })()`);
  return page;
}
async function uploadBig(page, title) {
  await page.click('.drawer [data-act=upload-paper]');
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=upload-paper]')`);
  await page.type('#modal-root [name=title]', title);
  assert.equal(await page.eval(`(() => { const a = new Uint8Array(${SIZE}); for (let i = 0; i < a.length; i++) a[i] = i % 251;
    const i = document.querySelector('#modal-root input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([a], 'site-survey.pdf', { type: 'application/pdf' }));
    i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return i.files[0].size; })()`), SIZE);
  const t0 = Date.now();
  await page.click('#modal-root [type=submit]');
  await page.waitFor(`!document.querySelector('#modal-root form[data-form=upload-paper]') && [...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Paper uploaded'))`, 90000);
  return t0;
}
async function checkSaved(title) {
  const row = (await dlead.req('GET', `/api/projects/${proj}`)).json.papers.filter((f) => f.title === title);
  assert.equal(row.length, 1, 'saved once');
  assert.equal(row[0].size, SIZE); assert.equal(row[0].original_name, 'site-survey.pdf');
  const dl = await fetch(`${d.base}/api/files/${row[0].id}/download`, { headers: { cookie: dlead.cookie } });
  assert.equal(crypto.createHash('sha256').update(Buffer.from(await dl.arrayBuffer())).digest('hex'), expected, 'the bytes match');
}
const uploadRequests = (page, t0) => page.requests.filter((r) => r.t >= t0 && /\/api\/uploads?(\/|\?|$)/.test(new URL(r.url).pathname + new URL(r.url).search)).map((r) => `${r.method} ${new URL(r.url).pathname.replace(/[0-9a-f]{32}/, ':id')}${new URL(r.url).search}`);

test('a 60 MiB paper goes up in 2 pieces with one progress bar that reaches 100', async () => {
  const page = await openPapers();
  try {
    const t0 = await uploadBig(page, 'Survey in two pieces');
    const reqs = uploadRequests(page, t0);
    assert.deepEqual(reqs, ['POST /api/uploads', 'PUT /api/uploads/:id?offset=0', `PUT /api/uploads/:id?offset=${PIECE}`, 'POST /api/uploads/:id/complete'], reqs.join(', '));
    assert.equal(reqs.filter((r) => r.startsWith('PUT ')).length, 2);
    assert.ok(!reqs.some((r) => r.startsWith('POST /api/upload?')), 'not the single request');
    const up = await page.eval('window.__up');
    assert.equal(up.bars, 2, 'one panel with one bar (the panel and its bar), never two'); // #upload-panel + .up-bar
    assert.ok(up.values.includes(100), `the bar reaches 100 (${up.values.slice(-5).join(', ')})`);
    for (let i = 1; i < up.values.length; i++) assert.ok(up.values[i] >= up.values[i - 1], 'the bar never goes back');
    assert.ok(up.texts.every((t) => t.startsWith('site-survey.pdf · ')), up.texts.join(' | '));
    assert.equal(await page.eval(`!!document.querySelector('#upload-panel')`), false, 'the panel goes when it is done');
    await checkSaved('Survey in two pieces');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('the 2nd piece dropped once (Fetch.failRequest): "Paused, resuming…", then it resumes from GET received and completes', async () => {
  const page = await openPapers();
  let armed = true, dropped = 0;
  page.conn.on(page.sessionId, (method, p) => {
    if (method !== 'Fetch.requestPaused' || !armed) return;
    if (p.request.method === 'PUT' && !dropped) { dropped++; page.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'ConnectionReset' }).then(() => page.send('Fetch.disable')).catch(() => {}); }
    else page.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
  });
  try {
    await page.send('Fetch.enable', { patterns: [{ urlPattern: `*/api/uploads/*offset=${PIECE}*`, requestStage: 'Request' }] });
    const t0 = await uploadBig(page, 'Survey with a dropped piece');
    armed = false;
    assert.equal(dropped, 1, 'the 2nd piece was dropped once');
    const up = await page.eval('window.__up');
    assert.ok(up.texts.includes(`site-survey.pdf · ${PAUSED}`), up.texts.join(' | '));
    assert.ok(up.values.includes(100));
    assert.equal(up.bars, 2, 'still one bar');
    const reqs = uploadRequests(page, t0);
    // the dropped PUT, then GET received and the same piece again from there
    const i = reqs.indexOf('GET /api/uploads/:id');
    assert.ok(i > 0, reqs.join(', '));
    assert.deepEqual(reqs.slice(i), ['GET /api/uploads/:id', `PUT /api/uploads/:id?offset=${PIECE}`, 'POST /api/uploads/:id/complete'], reqs.join(', '));
    assert.equal(await page.eval(`[...document.querySelectorAll('#toast-root .toast.err')].length`), 0, 'no error toast');
    await checkSaved('Survey with a dropped piece');
    assert.deepEqual(clean(page), []);
  } finally { armed = false; await page.close(); }
});

test('a proxy error (502 without X-DentFlow) is retried, not taken for an expired sign-in; a busy piece (409 busy) is waited for without using a retry', async () => {
  const page = await openPapers();
  let armed = true; const answered = [];
  const b64 = (s) => Buffer.from(s).toString('base64');
  page.conn.on(page.sessionId, (method, p) => {
    if (method !== 'Fetch.requestPaused' || !armed || p.request.method !== 'PUT') return;
    const n = answered.length;
    if (n === 0) { answered.push(502); page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 502, responseHeaders: [{ name: 'Content-Type', value: 'text/html' }], body: b64('<html>Bad gateway</html>') }).catch(() => {}); }
    else if (n <= 4) { answered.push(409); page.send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 409, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'X-DentFlow', value: '1' }], body: b64(JSON.stringify({ error: 'Another piece of this upload is still arriving. Try again in a moment.', busy: true })) }).catch(() => {}); }
    else { armed = false; page.send('Fetch.continueRequest', { requestId: p.requestId }).then(() => page.send('Fetch.disable')).catch(() => {}); }
  });
  try {
    await page.send('Fetch.enable', { patterns: [{ urlPattern: `*/api/uploads/*offset=${PIECE}*`, requestStage: 'Request' }] });
    await uploadBig(page, 'Survey through a proxy error');
    // 1 retry for the 502, then 4 busy answers: had they used retries, the upload would have stopped at the 3rd
    assert.deepEqual(answered, [502, 409, 409, 409, 409]);
    const up = await page.eval('window.__up');
    assert.equal(up.banner, false, 'a 502 from in front is not "Your secure sign-in has expired"');
    assert.ok(up.texts.includes(`site-survey.pdf · ${PAUSED}`), up.texts.join(' | '));
    assert.equal(await page.eval(`[...document.querySelectorAll('#toast-root .toast.err')].length`), 0);
    await checkSaved('Survey through a proxy error');
    assert.deepEqual(clean(page).filter((e) => !/status of (502|409)/.test(e)), []);
  } finally { armed = false; await page.close(); }
});

test('while a big upload runs, leaving the page asks first (beforeunload)', async () => {
  const page = await openPapers();
  try {
    const ask = `(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`;
    assert.equal(await page.eval(ask), false, 'nothing running: no question');
    assert.equal(await page.eval(`import('/js/core.js').then(({ S }) => { S.uploading = 1; return true; })`), true);
    assert.equal(await page.eval(ask), true, 'an upload in pieces running: the browser asks');
    await page.eval(`import('/js/core.js').then(({ S }) => { S.uploading = 0; return true; })`);
  } finally { await page.close(); }
});

test('the cloud sign-in runs out between pieces (no dialog open): the banner shows instead of a reload, the upload waits, and carries on after signing in again', async () => {
  const proxy = await startExpiryProxy(d.base);
  const page = await edge.newPage({ width: 1440, height: 900 });
  let held = null;
  page.conn.on(page.sessionId, (method, p) => { if (method === 'Fetch.requestPaused') held = p.requestId; });
  try {
    await page.send('Network.enable', { maxPostDataSize: 1024 });
    await page.goto(proxy.base + '/');
    await signIn(page, d, 'dlead');
    await page.eval(`document.activeElement && document.activeElement.blur(); window.__marker = 1; true`);
    await page.send('Fetch.enable', { patterns: [{ urlPattern: `*/api/uploads/*offset=${PIECE}*`, requestStage: 'Request' }] });
    // the upload a Marketing button would start: no dialog, nothing typed, so only the upload itself keeps the page from reloading
    await page.eval(`(() => { const a = new Uint8Array(${SIZE}); for (let i = 0; i < a.length; i++) a[i] = i % 251; window.__res = null; window.__notes = [];
      import('/js/upload.js').then((m) => m.uploadFile(new File([a], 'site-survey.pdf', { type: 'application/pdf' }), 'file', { kind: 'paper', project: ${proj}, title: 'Survey across a sign-in' }, (pct, note) => { if (note) window.__notes.push(note); }))
        .then((r) => { window.__res = { ok: r }; }, (e) => { window.__res = { err: e.message }; }); return true; })()`);
    const end = Date.now() + 30000; while (!held && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
    assert.ok(held, 'the 2nd piece is on its way');
    proxy.expire(); // the 7-day cloud sign-in runs out now
    await page.send('Fetch.continueRequest', { requestId: held }); await page.send('Fetch.disable');
    await page.waitFor(`!!document.querySelector('#access-banner')`, 15000);
    assert.equal(await page.eval('window.__marker'), 1, 'no reload while the upload is going');
    await new Promise((r) => setTimeout(r, 9000)); // longer than all three retries (1 + 2 + 4 s): waiting for the sign-in uses none
    assert.equal(await page.eval('window.__res'), null, 'the upload is waiting, not failed');
    proxy.restore(); // signed in again in another tab
    await page.eval(`window.dispatchEvent(new Event('focus')); true`);
    await page.waitFor(`!document.querySelector('#access-banner')`, 5000);
    await page.waitFor(`!!window.__res`, 60000);
    const res = await page.eval('window.__res');
    assert.ok(res.ok && res.ok.size === SIZE, JSON.stringify(res));
    assert.equal(await page.eval('window.__marker'), 1, 'never reloaded');
    await checkSaved('Survey across a sign-in');
  } finally { await page.close(); await proxy.close(); }
});
