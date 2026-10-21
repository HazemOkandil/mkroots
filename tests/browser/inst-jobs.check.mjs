// Installation 1.6 Task 9: the Jobs screens (spec 5.1, 5.2, 5.8, 5.9): Reception's New service call in under a minute, the Jobs home on a small
// phone ("Clinic stopped" first, one gold "I'll take this"), and a double tap on "I'll take this" that sends one request.
// Run: node --test --test-concurrency=1 tests/browser/inst-jobs.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as } from '../helpers/client.mjs';
import { startInst, sql } from '../helpers/inst.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
let edge, demo, admin, INST, REC, CAPITAL;
const open = async (size, who) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
const go = async (page, hash, ready) => { await page.eval(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(ready, 8000); await page.settle(); };
const gold = (page) => page.eval(`[...document.querySelectorAll('#app .btn.primary')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => b.textContent.trim())`);
const call = async (body) => { const r = await admin.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: CAPITAL, ...body }); assert.equal(r.status, 200, r.text); return r.json.id; };

before(async () => {
  edge = await launchEdge(); demo = await startInst();
  admin = await as(demo, 'admin');
  INST = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='installation'`).get().id);
  REC = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='reception'`).get().id);
  CAPITAL = sql(demo, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Capital Dental'`).get().id);
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test('New service call in under a minute: pick the clinic, tick a device, type the words, send — "Sent as J-n"', { timeout: 120000 }, async () => {
  const page = await open({ width: 1280, height: 800 }, 'rec');
  try {
    await go(page, `#/dept/${REC}/inst_intake`, `document.querySelector('#app .inst-page')?.dataset.tab === 'inst_intake'`);
    assert.deepEqual(await gold(page), ['New service call']);
    const started = Date.now();
    await page.click('#app [data-act=inst-new-call]');
    await page.waitFor(`!!document.querySelector('#modal-root [data-call-q]')`, 8000);
    await page.type('#modal-root [data-call-q]', 'Capital');
    await page.waitFor(`!!document.querySelector('#modal-root [data-act=inst-call-pick]')`, 8000);
    await page.click('#modal-root [data-act=inst-call-pick]');
    await page.waitFor(`!!document.querySelector('#modal-root [name=device]')`, 8000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=caller_name]').value`), 'Dr. Yara Fathy', 'who called: filled from the clinic');
    await page.click('#modal-root [name=device]');
    await page.click('#modal-root [name=urgency][value="5"]');
    await page.type('#modal-root [name=ask]', 'Chair 2 is not spraying water');
    await page.click('#modal-root .inst-call-form [type=submit]');
    await page.waitFor(`/Sent as J-\\d+/.test(document.querySelector('#modal-root h2')?.textContent || '')`, 10000);
    assert.ok(Date.now() - started < 60000, 'under a minute');
    const no = Number((await page.eval(`document.querySelector('#modal-root h2').textContent`)).match(/J-(\d+)/)[1]);
    const j = sql(demo, (x) => x.prepare('SELECT * FROM inst_jobs WHERE id=?').get(no));
    assert.deepEqual([j.status, j.urgency, j.from_department_id, j.clinic_id], ['new', 5, REC, CAPITAL]);
    assert.equal(sql(demo, (x) => x.prepare('SELECT COUNT(*) n FROM inst_job_devices WHERE job_id=?').get(no).n), 1);
    assert.equal(sql(demo, (x) => x.prepare(`SELECT text FROM inst_job_lines WHERE job_id=? AND kind='ask'`).get(no).text), 'Chair 2 is not spraying water');
    // closing shows the call in "Calls we sent", and its page is the summary view
    await page.click('#modal-root [data-act=inst-sent-close]');
    await page.waitFor(`!!document.querySelector('#app a[href$="inst_intake?item=${no}"]')`, 8000);
    await go(page, `#/dept/${REC}/inst_intake?item=${no}`, `!!document.querySelector('#app .inst-msg-form')`);
    assert.match(await page.eval(`document.querySelector('#app .inst-head').textContent`), /New — to check/);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('Jobs home at 360 px: "Clinic stopped" first, one gold "I\'ll take this"', { timeout: 120000 }, async () => {
  const slow = await call({ urgency: 1, asks: ['The light flickers'] });
  const stopped = await call({ urgency: 5, asks: ['The clinic cannot work: no water at any chair'] });
  const page = await open({ width: 360, height: 740, mobile: true }, 'ilead');
  try {
    await go(page, `#/dept/${INST}/inst_jobs`, `!!document.querySelector('#app .inst-job-card')`);
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll at 360 px');
    assert.deepEqual(await gold(page), ["I'll take this"]);
    const first = await page.eval(`(() => { const b = document.querySelector('#app .btn.primary[data-act=inst-take]'); const card = b.closest('.inst-job-card'); return { id: Number(card.dataset.job), text: card.textContent }; })()`);
    assert.match(first.text, /Clinic stopped/, 'the gold button is on the oldest "Clinic stopped" job');
    assert.equal(sql(demo, (x) => x.prepare('SELECT urgency FROM inst_jobs WHERE id=?').get(first.id).urgency), 5);
    const order = await page.eval(`[...document.querySelectorAll('#app [data-act=inst-take]')].map((b) => Number(b.dataset.id))`);
    assert.ok(order.indexOf(stopped) < order.indexOf(slow));
    // the job page on the same phone: the requests first, one gold button, no sideways scroll
    await go(page, `#/dept/${INST}/inst_jobs?item=${stopped}`, `!!document.querySelector('#app .inst-asks')`);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(await gold(page), ["I'll take this"]);
    assert.match(await page.eval(`document.querySelector('#app .inst-head').textContent`), new RegExp(`J-${stopped} · Repair · Clinic stopped`));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('fix round 1 C1: a question from the caller makes the composer default to an Answer for the caller; Internal says the caller never sees it', { timeout: 120000 }, async () => {
  const rec = await as(demo, 'rec');
  await rec.req('GET', '/api/inst/lookup?q=Capital');
  const j = (await rec.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: CAPITAL, urgency: 3, asks: ['Composer test'] })).json.id;
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'When will you come?' })).status, 200);
  const page = await open({ width: 390, height: 844, mobile: true }, 'ilead');
  try {
    await go(page, `#/dept/${INST}/inst_jobs?item=${j}`, `!!document.querySelector('#app .inst-msg-form [name=audience]')`);
    const composer = `[document.querySelector('#app .inst-msg-form [name=kind]').value, document.querySelector('#app .inst-msg-form [name=audience]').value]`;
    assert.deepEqual(await page.eval(composer), ['answer', 'sender']);
    assert.equal(await page.eval(`document.querySelector('#app .inst-msg-form [name=audience] option[value=internal]').textContent`), 'Internal — the caller never sees this');
    await page.type('#app .inst-msg-form [name=body]', 'Tomorrow at 10');
    await page.click('#app .inst-msg-form [type=submit]');
    await page.waitFor(`[...document.querySelectorAll('#app .inst-msg-body')].some((x) => x.textContent === 'Tomorrow at 10')`, 8000);
    assert.equal(sql(demo, (x) => x.prepare(`SELECT audience FROM inst_job_msgs WHERE job_id=? AND body='Tomorrow at 10'`).get(j).audience), 'sender');
    // answered: nothing waits now, so the composer is back to an internal question
    assert.deepEqual(await page.eval(composer), ['question', 'internal']);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('a double tap on "I\'ll take this" sends one request', { timeout: 120000 }, async () => {
  const j = await call({ urgency: 5, asks: ['Double tap test'] });
  const page = await open({ width: 390, height: 844, mobile: true }, 'ilead');
  try {
    await go(page, `#/dept/${INST}/inst_jobs`, `!!document.querySelector('#app [data-act=inst-take][data-id="${j}"]')`);
    await page.eval(`(() => { window.__takes = 0; const f = window.fetch; window.fetch = (...a) => { if (/\\/take$/.test(String(a[0]))) window.__takes++; return f(...a); }; })()`);
    await page.eval(`(() => { const b = document.querySelector('#app [data-act=inst-take][data-id="${j}"]'); b.click(); b.click(); })()`);
    await page.waitFor(`location.hash.endsWith('inst_jobs?item=${j}') && !!document.querySelector('#app .inst-asks')`, 8000);
    assert.equal(await page.eval('window.__takes'), 1, 'one request');
    assert.equal(sql(demo, (x) => x.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE job_id=? AND action='taken'`).get(j).n), 1);
    assert.equal(sql(demo, (x) => x.prepare('SELECT status FROM inst_jobs WHERE id=?').get(j).status), 'checking');
    assert.match(await page.eval(`document.querySelector('#app .inst-head').textContent`), /Being checked by Mona/);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});
