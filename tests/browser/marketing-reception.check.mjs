// Task 30 browser checks (spec 7.7, 7.8, 17.16): Marketing on a phone and Calls & visits.
//  - 390x844: the marketing project header does not stick (scrolls away) and is at most 120 px high; the 5 pipeline figures are one
//    .mkt-summary line; "Storage used by photos & videos" replaces "Library size on the server".
//  - Calls & visits: the search box asks the server (an old answer never overwrites a newer one); Edit saves with one PATCH even on a
//    double click, and the row then shows "edited".
// Run: node --test --test-concurrency=1 tests/browser/marketing-reception.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

let edge, d;
before(async () => { edge = await launchEdge(); d = await startDemo(); });
after(async () => { await edge.close(); await d.stop(); assert.deepEqual(d.errors(), []); });

const J = JSON.stringify;
const MKT = 4, REC = 7;
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function openApp(who, size) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(d.base + '/');
  await signIn(page, d, who);
  return page;
}
async function goHash(page, hash, ready) {
  await page.eval(`location.hash = ${J(hash)}`);
  await page.waitFor(ready, 10000);
  await page.settle();
}
const header = (page) => page.eval(`(() => { const h = document.querySelector('.topbar'); const r = h.getBoundingClientRect(); return { position: getComputedStyle(h).position, height: Math.round(r.height), top: Math.round(r.top) }; })()`);

test('marketing on a phone: compact header that does not stick, a compact summary block, new storage label', async () => {
  const mkt = await as(d, 'mkt');
  const pid = (await mkt.req('GET', '/api/mkt/pipeline')).json.projects[0].id;
  const page = await openApp('mkt', { width: 390, height: 844, mobile: true });
  try {
    // the project page
    await goHash(page, `#/mkt/${pid}`, `!!document.querySelector('.shot')`);
    let h = await header(page);
    assert.ok(!['sticky', 'fixed'].includes(h.position), `header position is ${h.position}`);
    assert.ok(h.height <= 120, `header is ${h.height}px high`);
    const strip = await page.eval(`parseFloat(getComputedStyle(document.body).paddingTop)`);
    assert.equal(h.top, strip, `the header starts right under the TEST COPY strip (${strip}px), not below a gap`);
    const bell = await page.eval(`(() => { const r = document.querySelector('.bell').getBoundingClientRect(); return innerWidth - r.right; })()`);
    assert.ok(Math.abs(bell - 16) <= 1, `the bell sits at the right edge (${bell}px)`);
    await page.eval(`scrollTo(0, 500)`); await sleep(100);
    const scrolled = await page.eval(`scrollY`);
    assert.ok(scrolled > 150, `the page scrolled (${scrolled})`);
    assert.ok((await header(page)).top < 0, 'the header scrolled away with the page');
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll on the project page');
    // the pipeline
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('.mkt-summary')`);
    h = await header(page);
    assert.ok(!['sticky', 'fixed'].includes(h.position), `pipeline header is ${h.position}`);
    assert.equal(h.top, strip, 'the pipeline header starts right under the strip too');
    assert.ok(Math.abs((await page.eval(`(() => { const r = document.querySelector('.bell').getBoundingClientRect(); return innerWidth - r.right; })()`)) - 16) <= 1, 'the bell is at the right edge on the pipeline too'); // it carries the department's own buttons too, so only the project header has the 120 px limit
    // ruling M3: one compact block (it may wrap to a few short lines), once on the page, all 5 values, at most 72 px tall
    const sum = await page.eval(`(() => { const all = document.querySelectorAll('.mkt-summary'); const s = all[0]; const r = s.getBoundingClientRect(); const kids = [...s.querySelectorAll(':scope > .stat')];
      return { blocks: all.length, n: kids.length, values: kids.map((k) => k.querySelector('.n').textContent.trim()), labels: kids.map((k) => k.querySelector('.l').textContent.trim()), height: Math.round(r.height) }; })()`);
    assert.equal(sum.blocks, 1, 'one summary block');
    assert.equal(sum.n, 5, 'five figures');
    assert.ok(sum.values.every((v) => v !== ''), `every figure has a value: ${sum.values}`);
    assert.ok(sum.labels.every((v) => v !== ''));
    assert.ok(sum.height <= 72, `the summary is ${sum.height}px high, not a block of tiles`);
    const body = await page.eval(`document.body.innerText`);
    assert.ok(body.includes('Storage used by photos & videos'), 'new label');
    assert.ok(!body.includes('Library size on the server'), 'old label gone');
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll on the pipeline');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('marketing on a desktop keeps the stat tiles and a sticky header', async () => {
  const page = await openApp('mkt');
  try {
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('.mkt-summary')`);
    const tops = await page.eval(`[...document.querySelectorAll('.mkt-summary > .stat')].map((k) => Math.round(k.getBoundingClientRect().top))`);
    assert.equal(tops.length, 5); assert.equal(new Set(tops).size, 1, 'one row of tiles');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.topbar')).position`), 'sticky');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Calls & visits: search through the server, ignore stale answers, edit once, show "edited"', async () => {
  const rec = await as(d, 'rec');
  for (const [contact, subject] of [['Dr. Hala Fouad', 'Quote for waiting-room chairs'], ['Mr. Karim', 'Courier pickup'], ['Ms. Salma', 'Visit about the lab bench']]) {
    assert.equal((await rec.req('POST', '/api/logs', { department_id: REC, kind: 'visit', contact, subject, notes: 'n' })).status, 200);
  }
  const page = await openApp('rec');
  const rows = () => page.eval(`[...document.querySelectorAll('[data-log-list] .item')].map((r) => r.textContent.replace(/\\s+/g, ' ').trim())`);
  const apiCalls = () => page.requests.filter((r) => r.method === 'GET' && /\/api\/logs\?/.test(r.url));
  try {
    await goHash(page, `#/dept/${REC}/log`, `!!document.querySelector('[data-log-q]')`);
    assert.equal((await rows()).length, 4, 'demo call plus three');

    // search goes to the server
    await page.type('[data-log-q]', 'Mona');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    assert.ok(apiCalls().some((r) => /department=7&q=Mona$/.test(r.url)), 'the page asked the server');
    assert.match((await rows())[0], /Dr\. Mona Adel/);
    assert.match(await page.eval(`document.querySelector('[data-log-count]').textContent`), /1 found/);
    await page.type('[data-log-q]', 'nobody-has-this');
    await page.waitFor(`!!document.querySelector('[data-log-list] .empty, [data-log-list] .none') || document.querySelectorAll('[data-log-list] .item').length === 0`, 5000);
    assert.match(await page.eval(`document.querySelector('[data-log-list]').textContent`), /No entries match/);

    // a slow answer to an old question never overwrites the newer one
    await page.eval(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f.call(window, u, o); if (/q=Zzslow/.test(String(u))) await new Promise((x) => setTimeout(x, 900)); return r; }; })()`);
    await page.type('[data-log-q]', 'Zzslow');
    await sleep(450); // past the 250 ms wait: the slow request is on its way
    await page.type('[data-log-q]', 'Karim');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    await sleep(1200); // the slow answer arrives now
    const after = await rows();
    assert.equal(after.length, 1); assert.match(after[0], /Mr\. Karim/, 'still the newest question\'s answer');

    // empty box = the full list again
    await page.type('[data-log-q]', '');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 4`, 5000);

    // edit, with a double click on Save
    await page.type('[data-log-q]', 'Mona');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    assert.ok(!/edited/.test((await rows())[0]), 'not edited yet');
    await page.click('[data-log-list] [data-act=edit-log]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-log]')`, 5000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=subject]').value`), 'Asked about the floor 2 timeline');
    await page.type('#modal-root [name=subject]', 'Asked about the floor 3 timeline');
    await page.eval(`(() => { const b = document.querySelector('#modal-root form[data-form=edit-log] [type=submit]'); b.click(); b.click(); })()`);
    await page.waitFor(`!document.querySelector('#modal-root form')`, 5000);
    await page.waitFor(`/edited/.test(document.querySelector('[data-log-list]').textContent)`, 5000);
    const patches = page.requests.filter((r) => r.method === 'PATCH' && /\/api\/logs\/\d+$/.test(r.url));
    assert.equal(patches.length, 1, 'one PATCH for a double click');
    const r1 = (await rows())[0];
    assert.match(r1, /floor 3 timeline/); assert.match(r1, /edited/);
    assert.equal(await page.eval(`document.querySelector('[data-log-q]').value`), 'Mona', 'the search text survived the refresh');
    assert.equal((await rows()).length, 1);
    // the title says who and when
    assert.match(await page.eval(`document.querySelector('[data-log-list] .log-edited').title`), /^Edited by .+, .+\d{4} \d\d:\d\d [AP]M$/);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('marketing on a phone: a long project name wraps to two lines, stays in 120 px, and is in the title', async () => {
  const admin = await as(d, 'admin');
  const name = 'Smile Dental Clinic Heliopolis second branch fit-out phase two';
  const made = await admin.req('POST', '/api/projects', { name, doctor: 'Dr. Long Name', department_id: 1, job_type: 'clinic' });
  assert.equal(made.status, 200, made.text);
  const page = await openApp('mkt', { width: 390, height: 844, mobile: true });
  try {
    await goHash(page, `#/mkt/${made.json.id}`, `!!document.querySelector('.shot')`);
    const h = await header(page);
    assert.ok(h.height <= 120, `header is ${h.height}px high`);
    const t = await page.eval(`(() => { const e = document.querySelector('.topbar h1'); const lh = parseFloat(getComputedStyle(e).lineHeight); return { lines: Math.round(e.getBoundingClientRect().height / lh), title: e.title, text: e.textContent }; })()`);
    assert.equal(t.lines, 2, 'two lines, not cut to one');
    assert.equal(t.title, name); assert.equal(t.text, name);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});