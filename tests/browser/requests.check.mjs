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
// Acceptance round 1, C8 (Task A5): "Seen by". Drawing the request on its own Requests page records the open (one POST /api/seen, once);
// the sender sees "Seen by …" newest first with "+N more"; a member of the receiving department never gets the line.
test('Seen by: the receiving page records the open once; the sender sees who opened it; a member of the receiving department sees no line', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const dmem = await as(d, 'dmem');
    const TITLE = 'Wall finish sample for room 3';
    const id = await makeRequest(dmem, TITLE); // Design asks Site
    // the Site lead opens the Site Requests page: the request is recorded as opened, in one write (every POST /api/seen body is kept)
    const lead = await newPage();
    await lead.goto(d.base + '/');
    await signIn(lead, d, 'slead');
    await lead.eval(`(() => { window.__seen = []; const f = window.fetch; window.fetch = (u, o) => { if (/\\/api\\/seen$/.test(String(u))) window.__seen.push(JSON.parse(o.body)); return f.call(window, u, o); }; })()`);
    await openRequests(lead, SITE); await lead.settle();
    const withThis = () => lead.eval(`window.__seen.filter((b) => b.items.some((x) => x.entity_type === 'request' && x.entity_id === ${id}))`);
    let posts = await withThis();
    assert.equal(posts.length, 1, 'one POST /api/seen names the request: ' + JSON.stringify(await lead.eval('window.__seen')));
    assert.equal(await lead.eval(`window.__seen.length`), 1, 'the whole list in one write');
    // drawing the page again (another tab and back) sends nothing new for what was already recorded
    await lead.eval(`location.hash = '#/dept/${SITE}/problems'`); await lead.settle();
    await openRequests(lead, SITE); await lead.settle();
    posts = await withThis();
    assert.equal(posts.length, 1, 'already recorded: not sent again');
    // three more people open it, a few ms apart (newest first: CEO, Coordinator, Omar, then Karim)
    for (const who of ['smem', 'admin', 'ceo']) { const c = await as(d, who); assert.equal((await c.req('POST', '/api/seen', { entity_type: 'request', entity_id: id })).status, 200); await new Promise((r) => setTimeout(r, 5)); }
    // the sender: "Sent by Design" shows the line under the card
    const snd = await newPage();
    await snd.goto(d.base + '/');
    await signIn(snd, d, 'dmem');
    await openRequests(snd, DESIGN);
    const line = () => snd.eval(`(() => { const l = ${card(TITLE)}?.querySelector('.seen-line'); if (!l) return null; const b = l.querySelector('.seen-more'), rest = l.querySelector('.seen-rest');
      return { text: l.innerText.replace(/\\s+/g, ' ').trim(), bdi: l.querySelectorAll('bdi').length, button: b && b.textContent.trim(), expanded: b && b.getAttribute('aria-expanded'), restShown: !!rest && !rest.hidden && rest.getClientRects().length > 0 }; })()`);
    let l = await line();
    assert.ok(l, 'the sender sees the Seen by line');
    assert.equal(l.text, 'Seen by Chief Executive, Coordinator +2 more · just now', l.text);
    assert.equal(l.bdi, 4, 'every name is in its own <bdi>'); assert.equal(l.expanded, 'false'); assert.equal(l.restShown, false);
    await clickIn(snd, TITLE, '.seen-more');
    l = await line();
    assert.equal(l.expanded, 'true'); assert.equal(l.restShown, true); assert.equal(l.button, 'Show fewer');
    assert.match(l.text, /^Seen by Chief Executive, Coordinator, Omar \(Site engineer\), Karim \(Site lead\) Show fewer · just now$/, l.text);
    await clickIn(snd, TITLE, '.seen-more');
    l = await line(); assert.equal(l.expanded, 'false'); assert.equal(l.restShown, false); assert.equal(l.button, '+2 more');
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
