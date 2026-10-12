// Task 25 browser checks (spec 7.3, 17.11): the request card shows who accepted, "Mark done" carries an optional note and file, and the
// requesting department can open that file. Every check asserts real DOM state and the requests the page sends.
// Run: node --test --test-concurrency=1 tests/browser/requests.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const SITE = 2, DESIGN = 1;
let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/; // the sign-in page asks who is signed in before anyone is
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const newPage = (size = {}) => edge.newPage({ width: 1440, height: 900, ...size });
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const slowFetch = (page, pattern, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET' && ${pattern}.test(String(u))) { window.__calls.push(m + ' ' + String(u) + ' ' + String((o && o.body) || '').slice(0, 80)); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; })()`);
// the card of one request, found by its title; each helper returns text with the white space squeezed
const card = (title) => `[...document.querySelectorAll('.item')].find((c) => c.querySelector('.ttl')?.textContent.trim() === ${JSON.stringify(title)})`;
const cardText = (page, title) => page.eval(`(() => { const c = ${card(title)}; return c ? c.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
const clickIn = (page, title, sel) => page.eval(`(() => { const b = ${card(title)}.querySelector(${JSON.stringify(sel)}); b.scrollIntoView({ block: 'center' }); b.setAttribute('data-hit', '1'); return true; })()`).then(() => page.click(`.item [data-hit="1"]`));
const openRequests = async (page, dept) => {
  await page.eval(`location.hash = '#/dept/${dept}/requests'`);
  await page.waitFor(`!!document.querySelector('.panel.list') && document.querySelectorAll('.item .ttl').length > 0`);
};
const makeRequest = async (client, title) => { const r = await client.req('POST', '/api/requests', { to_department_id: SITE, title }); assert.equal(r.status, 200, r.text); return r.json.id; };
const attachFile = (page, name, body) => page.eval(`(() => { const i = document.querySelector('#modal-root input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(body)}], ${JSON.stringify(name)}, { type: 'application/pdf' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return i.files.length; })()`);

test('Accept: one PATCH on a double click, and the card then says who accepted', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    await makeRequest(dmem, 'Floor 2 chair layout');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    const before = await cardText(page, 'Floor 2 chair layout');
    assert.ok(!/Accepted by/.test(before), before);
    await slowFetch(page, '/\\/api\\/requests\\//');
    await page.eval(`(async () => { const el = ${card('Floor 2 chair layout')}.querySelector('[data-status=accepted]'); el.click(); await new Promise((r) => setTimeout(r, 30)); el.click(); return true; })()`);
    await page.waitFor(`window.__calls.length >= 1`);
    await page.waitFor(`/Accepted by Karim \\(Site lead\\) · /.test((${card('Floor 2 chair layout')} || { textContent: '' }).textContent)`, 8000);
    await new Promise((r) => setTimeout(r, 600)); await page.settle();
    assert.equal(await page.eval('window.__calls.length'), 1, 'exactly one PATCH: ' + JSON.stringify(await page.eval('window.__calls')));
    assert.match(await page.eval('window.__calls[0]'), /^PATCH \/api\/requests\/\d+ \{"status":"accepted"\}/);
    assert.equal(await count(page, '#toast-root .toast.err'), 0, 'no error toast from a second request');
    const text = await cardText(page, 'Floor 2 chair layout');
    assert.match(text, /Accepted by Karim \(Site lead\) · .+ \d{2}:\d{2} (AM|PM)/, text);
    assert.equal(await page.eval(`!!${card('Floor 2 chair layout')}.querySelector('[data-status=accepted]')`), false, 'Accept is gone once accepted');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Mark done: optional note and file, the card shows Done by, the note label and the file link, and the requester can open the file', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    await makeRequest(dmem, 'Reception desk drawing');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    await clickIn(page, 'Reception desk drawing', '[data-act=req-done]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=req-done]')`);
    await new Promise((r) => setTimeout(r, 400)); // the dialog's pop-in
    // the dialog: an optional textarea and an optional file input, one primary button
    const dlg = await page.eval(`(() => { const f = document.querySelector('#modal-root form'); const t = f.querySelector('textarea[name=response]'), i = f.querySelector('input[type=file]');
      return { title: document.querySelector('#modal-root h2').textContent, textarea: !!t, textareaRequired: !!t && t.required, file: !!i, fileRequired: !!i && i.required,
        labels: [...f.querySelectorAll('label.field > span, .field > span')].map((s) => s.textContent.trim()), primaries: document.querySelectorAll('#modal-root .btn.primary').length, submit: f.querySelector('[type=submit]').textContent.trim() }; })()`);
    assert.equal(dlg.textarea, true); assert.equal(dlg.textareaRequired, false, 'the note is optional');
    assert.equal(dlg.file, true); assert.equal(dlg.fileRequired, false, 'the file is optional');
    assert.ok(dlg.labels.includes('Done note (optional)') && dlg.labels.includes('Attach a file (optional)'), JSON.stringify(dlg.labels));
    assert.equal(dlg.primaries, 1, 'the one primary button of the dialog'); assert.equal(dlg.submit, 'Mark done');
    // fill it and send: an upload (kind=submission, no project) and then one PATCH with done_file_id
    await page.type('#modal-root textarea[name=response]', 'Drawing attached, see page 2');
    assert.equal(await attachFile(page, 'reception-desk.pdf', '%PDF-1.4 desk'), 1);
    assert.match(await page.eval(`document.querySelector('#modal-root .dropzone .txt').textContent`), /reception-desk\.pdf/);
    const mark = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.waitFor(`/Done by Karim/.test((${card('Reception desk drawing')} || { textContent: '' }).textContent)`, 8000);
    await page.settle();
    const sent = page.requests.slice(mark).filter((r) => r.method !== 'GET');
    assert.equal(sent.length, 2, JSON.stringify(sent));
    assert.match(sent[0].url, /\/api\/upload\?kind=submission$/); assert.match(sent[1].url, /\/api\/requests\/\d+$/);
    const text = await cardText(page, 'Reception desk drawing');
    assert.match(text, /Done by Karim \(Site lead\) · .+ \d{2}:\d{2} (AM|PM)/, text);
    assert.ok(text.includes('Done note: Drawing attached, see page 2'), text);
    const link = await page.eval(`(() => { const a = ${card('Reception desk drawing')}.querySelector('a[href^="/api/files/"]'); return a && { href: a.getAttribute('href'), text: a.textContent.trim() }; })()`);
    assert.ok(link, 'a file link on the done card');
    assert.match(link.href, /^\/api\/files\/\d+\/download$/); assert.equal(link.text, 'reception-desk.pdf');
    assert.equal(await count(page, '.item .status.done'), 1);
    assert.deepEqual(clean(page), []);

    // the requesting department sees the same card and can open the file
    const req = await newPage();
    await req.goto(d.base + '/');
    await signIn(req, d, 'dmem');
    await openRequests(req, DESIGN);
    const rtext = await cardText(req, 'Reception desk drawing');
    assert.ok(/Done by Karim/.test(rtext) && rtext.includes('Done note: Drawing attached, see page 2') && rtext.includes('reception-desk.pdf'), rtext);
    const href = await req.eval(`${card('Reception desk drawing')}.querySelector('a[href^="/api/files/"]').getAttribute('href')`);
    const got = await req.eval(`fetch(${JSON.stringify(href)}).then(async (r) => ({ status: r.status, text: await r.text() }))`);
    assert.deepEqual(got, { status: 200, text: '%PDF-1.4 desk' });
    // an unrelated department is refused
    const mkt = await as(d, 'mkt');
    assert.equal((await mkt.req('GET', href)).status, 403);
    assert.deepEqual(clean(req), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Mark done with nothing filled in is allowed, and the card has no file link and no note line', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    await makeRequest(dmem, 'Plain completion');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    await clickIn(page, 'Plain completion', '[data-act=req-done]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=req-done]')`);
    await new Promise((r) => setTimeout(r, 400));
    const mark = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.waitFor(`/Done by Karim/.test((${card('Plain completion')} || { textContent: '' }).textContent)`, 8000);
    await page.settle();
    const sent = page.requests.slice(mark).filter((r) => r.method !== 'GET');
    assert.equal(sent.length, 1, 'no upload without a file: ' + JSON.stringify(sent));
    const text = await cardText(page, 'Plain completion');
    assert.ok(!/Done note/.test(text), text);
    assert.equal(await page.eval(`${card('Plain completion')}.querySelectorAll('a[href^="/api/files/"]').length`), 0);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Decline: the note reads "Decline reason" and the card says who declined', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    await makeRequest(dmem, 'Out of scope ask');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    await clickIn(page, 'Out of scope ask', '[data-act=req-decline]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=req-decline]')`);
    await page.type('#modal-root textarea[name=response]', 'No capacity this month');
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.waitFor(`/Declined by Karim/.test((${card('Out of scope ask')} || { textContent: '' }).textContent)`, 8000);
    const text = await cardText(page, 'Out of scope ask');
    assert.ok(text.includes('Decline reason: No capacity this month'), text);
    assert.ok(!/Done note/.test(text), text);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('long and mixed Arabic/English names stay inside the card (no sideways scroll at 390 px)', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    const longFile = 'x'.repeat(120) + '.pdf';
    const id = await makeRequest(dmem, 'مرحبا request طلب');
    const slead = await as(d, 'slead');
    const up = await slead.upload('/api/upload?kind=submission', longFile, Buffer.from('%PDF-1.4 x'));
    assert.equal(up.status, 200, up.text);
    assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'done', response: 'تم التسليم done', done_file_id: up.json.id })).status, 200);
    const page = await newPage({ width: 390, height: 844 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openRequests(page, DESIGN);
    const text = await cardText(page, 'مرحبا request طلب');
    assert.ok(text.includes('Done note: تم التسليم done') && text.includes(longFile), text);
    assert.equal(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), true, 'no sideways page scroll');
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

// Fix round 1 (M1): a failed PATCH followed by a retry reuses the uploaded file; a cancelled dialog never marks the request done.
const openDone = async (page, title) => {
  await clickIn(page, title, '[data-act=req-done]');
  await page.waitFor(`!!document.querySelector('#modal-root form[data-form=req-done]')`);
  await new Promise((r) => setTimeout(r, 400));
};

test('Mark done: a failed PATCH and a retry upload the file once, and the request ends with that one file', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem'); const admin = await as(d, 'admin');
    const id = await makeRequest(dmem, 'Retry with file');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    await openDone(page, 'Retry with file');
    assert.equal(await attachFile(page, 'retry.pdf', '%PDF-1.4 retry'), 1);
    // the first PATCH is refused before it reaches the server; the second goes through
    await page.eval(`(() => { const f = window.fetch; let n = 0; window.fetch = async (u, o) => { if (o && o.method === 'PATCH' && /\\/api\\/requests\\//.test(String(u)) && n++ === 0)
      return new Response(JSON.stringify({ error: 'Boom, try again.' }), { status: 409, headers: { 'content-type': 'application/json' } }); return f.call(window, u, o); }; })()`);
    const mark = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`/Boom, try again\\./.test(document.querySelector('#modal-root .form-error')?.textContent || '')`, 8000);
    assert.equal(await count(page, '#modal-root form[data-form=req-done]'), 1, 'the dialog stays open with what was typed');
    await page.waitFor(`!document.querySelector('#modal-root form [type=submit]').disabled`);
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    await page.waitFor(`/Done by Karim/.test((${card('Retry with file')} || { textContent: '' }).textContent)`, 8000);
    await page.settle();
    const sent = page.requests.slice(mark).filter((r) => r.method !== 'GET');
    assert.equal(sent.filter((r) => /\/api\/upload\?/.test(r.url)).length, 1, 'exactly one upload: ' + JSON.stringify(sent));
    assert.equal(sent.filter((r) => r.method === 'PATCH').length, 1, 'one PATCH reached the server');
    const row = (await admin.req('GET', `/api/departments/${SITE}/workspace`)).json.requests.find((x) => x.id === id);
    assert.equal(row.status, 'done'); assert.equal(row.done_file.original_name, 'retry.pdf');
    assert.deepEqual(clean(page).filter((e) => !/409/.test(e)), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('Mark done: cancelling the dialog while the file is going up does not mark the request done', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem'); const admin = await as(d, 'admin');
    const id = await makeRequest(dmem, 'Cancelled upload');
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await openRequests(page, SITE);
    await openDone(page, 'Cancelled upload');
    assert.equal(await attachFile(page, 'cancel.pdf', '%PDF-1.4 cancel'), 1);
    await page.eval(`(() => { const s = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function (b) { setTimeout(() => s.call(this, b), 800); }; })()`); // a slow upload
    const mark = page.requests.length;
    await page.click('#modal-root form [type=submit]');
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`);
    await new Promise((r) => setTimeout(r, 2500)); await page.settle();
    const sent = page.requests.slice(mark).filter((r) => r.method !== 'GET');
    assert.equal(sent.filter((r) => /\/api\/upload\?/.test(r.url)).length, 1, 'the upload itself was already under way: ' + JSON.stringify(sent));
    assert.equal(sent.filter((r) => /\/api\/requests\//.test(r.url)).length, 0, 'no PATCH after Cancel: ' + JSON.stringify(sent));
    assert.equal(sent.filter((r) => r.method === 'DELETE' && /\/api\/files\//.test(r.url)).length, 1, 'the unused upload is removed again');
    const row = (await admin.req('GET', `/api/departments/${SITE}/workspace`)).json.requests.find((x) => x.id === id);
    assert.equal(row.status, 'open'); assert.equal(row.done_file, null);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
// Task A4 fix round 1, ruling R3: in a department without a lead (Sales), its members answer the requests sent to it
test('R3: a Sales member (Sales has no lead) is offered Accept on a request to Sales, and accepting it works', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dlead = await as(d, 'dlead');
    const SALES = (await dlead.req('GET', '/api/me')).json.all_departments.find((x) => x.key === 'sales').id;
    const r = await dlead.req('POST', '/api/requests', { to_department_id: SALES, title: 'Price list for Nile Dental' });
    assert.equal(r.status, 200, r.text);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'sales');
    await openRequests(page, SALES);
    const before = await page.eval(`(() => { const c = ${card('Price list for Nile Dental')}; return c ? [...c.querySelectorAll('button')].map((b) => b.textContent.trim()) : null; })()`);
    assert.deepEqual(before, ['Accept', 'Mark done', 'Decline'], 'the buttons are offered to a member of a department with no lead');
    await clickIn(page, 'Price list for Nile Dental', '[data-status=accepted]');
    await page.waitFor(`/Accepted by Hana \\(Sales\\)/.test((${card('Price list for Nile Dental')} || { textContent: '' }).textContent)`, 8000);
    assert.equal(await count(page, '#toast-root .toast.err'), 0, 'no error toast');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
// Acceptance round 1, C8 (Task A5) and ruling R5: "Seen by". A request counts as opened once its row has been at least half on screen for
// 1 s in a visible tab (or on an explicit Open); then one POST /api/seen records it, once. The sender sees "Seen by …" newest first with
// "+N more", which opens everyone with their own time; a member of the receiving department never gets the line.
const SEEN_SPY = `(() => { window.__seen = []; const f = window.fetch; window.fetch = (u, o) => { if (/\\/api\\/seen$/.test(String(u))) window.__seen.push({ hash: location.hash, items: JSON.parse(o.body).items }); return f.call(window, u, o); }; return true; })()`;
const postedFor = (page, id) => page.eval(`window.__seen.filter((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id})).length`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const HIDE = `(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); return true; })()`;
const SHOW = `(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return document.visibilityState; })()`;
const FAST_POLL = `(() => { const sI = window.setInterval; window.setInterval = function (fn, ms, ...a) { return sI.call(window, fn, ms === 15000 ? 1000 : ms, ...a); }; })()`;

test('Seen by: the receiving lead looks at the request, which is recorded once; the sender sees who opened it; a member of the receiving department sees no line', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    const TITLE = 'Wall finish sample for room 3';
    const id = await makeRequest(dmem, TITLE); // Design asks Site
    // the Site lead opens the Site Requests page; the request is near the top, so after 1 s on screen it is recorded
    const lead = await newPage();
    await lead.goto(d.base + '/');
    await signIn(lead, d, 'slead');
    await lead.eval(SEEN_SPY);
    await openRequests(lead, SITE);
    await lead.waitFor(`window.__seen.some((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id}))`, 6000);
    assert.equal(await postedFor(lead, id), 1, 'one POST /api/seen names the request');
    // drawing the page again (another tab and back) and looking again sends nothing new for what was already recorded
    await lead.eval(`location.hash = '#/dept/${SITE}/problems'`); await lead.settle();
    await openRequests(lead, SITE); await lead.settle(); await sleep(1500);
    assert.equal(await postedFor(lead, id), 1, 'already recorded: not sent again');
    // three more people open it, a few ms apart (newest first: CEO, Coordinator, Omar, then Karim)
    for (const who of ['smem', 'admin', 'ceo']) { const c = await as(d, who); assert.equal((await c.req('POST', '/api/seen', { entity_type: 'request', entity_id: id })).status, 200); await sleep(5); }
    // the sender: "Sent by Design" shows the line under the card
    const snd = await newPage();
    await snd.goto(d.base + '/');
    await signIn(snd, d, 'dmem');
    await openRequests(snd, DESIGN);
    const line = () => snd.eval(`(() => { const l = ${card(TITLE)}?.querySelector('.seen-line'); if (!l) return null; const b = l.querySelector('.seen-more'), list = l.querySelector('.seen-list');
      return { text: l.innerText.replace(/\\s+/g, ' ').trim(), bdi: l.querySelectorAll('.seen-sum bdi').length, button: b && b.textContent.trim(), expanded: b && b.getAttribute('aria-expanded'),
        listShown: !!list && !list.hidden && list.getClientRects().length > 0, items: list ? [...list.querySelectorAll('li')].map((li) => li.textContent.trim()) : [] }; })()`);
    let l = await line();
    assert.ok(l, 'the sender sees the Seen by line');
    assert.equal(l.text, 'Seen by Chief Executive, Coordinator · just now +2 more', l.text);
    assert.equal(l.bdi, 2, 'each name in its own <bdi>'); assert.equal(l.expanded, 'false'); assert.equal(l.listShown, false);
    await clickIn(snd, TITLE, '.seen-more');
    l = await line();
    assert.equal(l.expanded, 'true'); assert.equal(l.listShown, true); assert.equal(l.button, 'Show fewer');
    // fix round M4: everyone with their own time, visible without hovering
    assert.deepEqual(l.items, ['Chief Executive · just now', 'Coordinator · just now', 'Omar (Site engineer) · just now', 'Karim (Site lead) · just now']);
    await clickIn(snd, TITLE, '.seen-more');
    l = await line(); assert.equal(l.expanded, 'false'); assert.equal(l.listShown, false); assert.equal(l.button, '+2 more');
    assert.deepEqual(clean(snd), []);
    // a member of the receiving department: the card, never the line
    const mem = await newPage();
    await mem.goto(d.base + '/');
    await signIn(mem, d, 'smem');
    await openRequests(mem, SITE);
    assert.ok(await cardText(mem, TITLE), 'the member sees the request');
    assert.equal(await mem.eval(`!!${card(TITLE)}.querySelector('.seen-line')`), false, 'no Seen by line for a member');
    assert.equal(await mem.eval(`document.querySelectorAll('[data-opens] .seen-line').length`), 0, 'nothing asked of Site carries the line for a member (their own sent requests may)');
    assert.deepEqual(clean(mem), []); assert.deepEqual(clean(lead), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// Ruling R5: drawing a list never counts. A row below the fold is opened only after it has been scrolled into view and stayed at least half
// on screen for 1 s; a shorter glance does not count; a hidden tab counts nothing.
test('R5: a row below the fold is opened only after 1 s on screen; a short glance and a hidden tab record nothing', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    // HIDDEN (for the hidden-tab check, F9) sits in the middle of the fillers: far below the top and far above TITLE, so it is never on screen
    // while TITLE is
    const TITLE = 'Below the fold request', HIDDEN = 'Below the fold, tab hidden';
    let id2 = 0;
    for (let i = 0; i < 24; i++) {
      assert.equal((await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: `Filler request ${i}`, urgency: 5 })).status, 200);
      if (i === 11) { const r2 = await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: HIDDEN, urgency: 5 }); assert.equal(r2.status, 200); id2 = r2.json.id; }
    }
    const r = await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: TITLE, urgency: 1 }); assert.equal(r.status, 200); const id = r.json.id;
    const page = await newPage({ height: 700 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await page.eval(SEEN_SPY);
    await openRequests(page, SITE);
    const onScreen = () => page.eval(`(() => { const b = ${card(TITLE)}.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; })()`);
    const toRow = (sel) => page.eval(`(() => { ${sel}.scrollIntoView({ block: 'center' }); return true; })()`);
    const toTop = () => page.eval(`(() => { document.querySelector('#app .tabs').scrollIntoView({ block: 'start' }); return true; })()`);
    // the rows on screen are recorded after 1 s; the one below the fold is not
    await page.waitFor(`window.__seen.length > 0`, 6000);
    await sleep(1500);
    assert.equal(await onScreen(), false, 'the request starts below the fold');
    assert.equal(await postedFor(page, id), 0, 'drawn but never on screen: not opened');
    assert.equal(await postedFor(page, id2), 0, 'the hidden-tab row is below the fold too');
    // a glance shorter than 1 s does not count (0.2 s: far from the 1 s, so a slow machine cannot blur the two)
    await toRow(card(TITLE)); assert.equal(await onScreen(), true);
    await sleep(200); await toTop(); await sleep(1500);
    assert.equal(await postedFor(page, id), 0, 'on screen for 0.2 s: not opened');
    // F11 (final review): a longer glance, 0.7 s, timed inside the page (so the test's own round trips cannot stretch it), does not count either
    await page.eval(`new Promise((done) => { ${card(TITLE)}.scrollIntoView({ block: 'center' }); setTimeout(() => { document.querySelector('#app .tabs').scrollIntoView({ block: 'start' }); done(true); }, 700); })`);
    await sleep(1500);
    assert.equal(await postedFor(page, id), 0, 'on screen for 0.7 s: not opened');
    // A10: the open bell panel covers the page, so a row on screen under it counts nothing
    await page.click('.bell');
    await page.waitFor(`!document.querySelector('#notif-panel').classList.contains('hide')`, 3000);
    await toRow(card(TITLE)); assert.equal(await onScreen(), true); await sleep(1600);
    assert.equal(await postedFor(page, id), 0, 'bell panel open: not opened');
    // F9 (final review): closing the panel (the tab visible, nothing scrolled) uncovers the row, which then counts after 1 s, in one POST, and
    // the sender's line names the lead. This is the panel-close path alone (no visibilitychange is involved).
    await page.eval(`(() => { document.querySelector('#notif-panel [data-act=notif-close]').click(); return true; })()`); // a click that scrolls nothing
    await page.waitFor(`document.querySelector('#notif-panel').classList.contains('hide')`, 3000);
    assert.equal(await onScreen(), true, 'still on screen, not scrolled');
    await page.waitFor(`window.__seen.some((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id}))`, 4000);
    assert.equal(await postedFor(page, id), 1);
    const row = (await dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.requests.find((x) => x.id === id);
    assert.deepEqual(row.seen_by.map((v) => v.name), ['Karim (Site lead)']);
    // a hidden tab counts nothing, even with the row on screen; back in view, 1 s later it is opened (the visibilitychange path)
    await toTop(); await sleep(300);
    assert.equal(await page.eval(HIDE), true);
    await toRow(card(HIDDEN)); await sleep(1600);
    assert.equal(await postedFor(page, id2), 0, 'hidden tab: not opened');
    assert.equal(await page.eval(SHOW), 'visible');
    await page.waitFor(`window.__seen.some((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id2}))`, 4000);
    assert.equal(await postedFor(page, id2), 1);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// A10 (A5 carry): on a phone the open menu covers the page; a row under it counts only once the menu is closed again.
test('R5: on a phone, a row under the open menu is not opened; closing the menu lets it count after 1 s', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    for (let i = 0; i < 12; i++) assert.equal((await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: `Phone filler ${i}`, urgency: 5 })).status, 200);
    const TITLE = 'Under the phone menu request';
    const r = await dmem.req('POST', '/api/requests', { to_department_id: SITE, title: TITLE, urgency: 1 }); assert.equal(r.status, 200); const id = r.json.id;
    const page = await newPage({ width: 390, height: 844, mobile: true });
    await page.goto(d.base + '/');
    await signIn(page, d, 'slead');
    await page.eval(SEEN_SPY);
    await openRequests(page, SITE);
    await page.waitFor(`window.__seen.length > 0`, 6000); // the rows already on screen are recorded as usual
    await sleep(1200);
    assert.equal(await postedFor(page, id), 0, 'the request starts below the fold');
    await page.click('.menu-btn');
    await page.waitFor(`(() => { const b = document.querySelector('.rail-back'); return !!b && !b.classList.contains('hide') && b.getClientRects().length > 0; })()`, 3000);
    await page.eval(`(() => { ${card(TITLE)}.scrollIntoView({ block: 'center' }); return true; })()`);
    await sleep(1600);
    assert.equal(await postedFor(page, id), 0, 'phone menu open: not opened');
    await page.eval(`(() => { document.querySelector('.rail-back').click(); return true; })()`);
    await page.waitFor(`document.querySelector('.rail-back').classList.contains('hide')`, 3000);
    await page.waitFor(`window.__seen.some((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id}))`, 4000);
    assert.equal(await postedFor(page, id), 1);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// Ruling R5: a notification clicked in the bell is an explicit Open: the item is recorded at once, before the page moves on.
test('R5: a request notification clicked in the bell records the request at once, before the page moves to it', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem'), slead = await as(d, 'slead');
    const TITLE = 'Lighting plan for the waiting room';
    const id = await makeRequest(dmem, TITLE);
    assert.equal((await slead.req('PATCH', `/api/requests/${id}`, { status: 'accepted' })).status, 200); // the sender gets a normal "Request accepted"
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await page.eval(`location.hash = '#/dept/${DESIGN}/team'`);
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/team' && !!document.querySelector('#app .tab.active[href$="/team"]')`, 8000);
    await page.eval(SEEN_SPY);
    await page.click('.bell');
    const sel = `#notif-panel .notif[data-item="request:${id}"]`;
    await page.waitFor(`!!document.querySelector(${JSON.stringify(sel)})`, 5000);
    await page.click(sel);
    await page.waitFor(`window.__seen.length > 0`, 3000);
    const first = await page.eval('window.__seen[0]');
    assert.deepEqual(first.items, [{ entity_type: 'request', entity_id: id }], JSON.stringify(first));
    assert.equal(first.hash, `#/dept/${DESIGN}/team`, 'sent before the page moved on');
    await page.waitFor(`location.hash === '#/dept/${DESIGN}/requests'`, 5000);
    await page.settle(); await sleep(1500);
    assert.equal(await postedFor(page, id), 1, 'looking at the row afterwards sends nothing again');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// Fix round M3: the 15 s poll redraws the page when something new arrives; an open "Seen by" list stays open and keeps the keyboard focus.
test('M3: a redraw from the poll keeps an open "Seen by" list open and its button focused', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    const TITLE = 'Tile samples for the corridor';
    const id = await makeRequest(dmem, TITLE);
    for (const who of ['slead', 'smem', 'admin']) { const c = await as(d, who); assert.equal((await c.req('POST', '/api/seen', { entity_type: 'request', entity_id: id })).status, 200); await sleep(5); }
    const page = await newPage();
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: FAST_POLL });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openRequests(page, DESIGN);
    await clickIn(page, TITLE, '.seen-more');
    const state = () => page.eval(`(() => { const l = ${card(TITLE)}?.querySelector('.seen-line'), b = l && l.querySelector('.seen-more');
      return { expanded: b && b.getAttribute('aria-expanded'), listShown: !!l && !l.querySelector('.seen-list').hidden, focused: !!b && document.activeElement === b, connected: !!b }; })()`);
    assert.deepEqual(await state(), { expanded: 'true', listShown: true, focused: true, connected: true });
    await page.eval(`(() => { ${card(TITLE)}.querySelector('.seen-more').dataset.before = '1'; return true; })()`); // marks the element drawn now
    // something new for the designer arrives: the poll redraws the page
    const smem = await as(d, 'smem');
    const dmemId = (await dmem.req('GET', '/api/me')).json.user.id;
    assert.equal((await smem.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'Redraw trigger request', tagged_user_id: dmemId })).status, 200);
    await page.waitFor(`!!${card('Redraw trigger request')}`, 8000);
    await page.waitFor(`!${card(TITLE)}.querySelector('.seen-more').dataset.before`, 3000); // a new element: the page was redrawn
    assert.deepEqual(await state(), { expanded: 'true', listShown: true, focused: true, connected: true }, 'still open, and the focus is back on its button');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
