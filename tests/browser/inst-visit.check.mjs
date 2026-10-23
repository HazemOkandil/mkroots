// Installation 1.6 Task 11: the visit report on a small phone (spec 5.6, 14.10 "the sticky bar never covers a field or the title at 360×640"),
// the first missing item named in the bar, a double tap on Save visit that sends one report, progress kept on the phone, and the
// coordinator's Book visit at 390 px.
// Run: node --test --test-concurrency=1 tests/browser/inst-visit.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as } from '../helpers/client.mjs';
import { startInst, sql, mkDevice, mkCall, take, sendPlan, decide, book, dayPlus } from '../helpers/inst.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
let edge, demo, admin, t1, T1, INST, CAPITAL;
const open = async (size, who) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
const go = async (page, hash, ready) => { await page.eval(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(ready, 10000); await page.settle(); };
const gold = (page) => page.eval(`[...document.querySelectorAll('#app .btn.primary')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => b.textContent.trim())`);
const barError = (page) => page.eval(`(document.querySelector('#app .inst-report-bar .form-error')?.textContent || '').trim()`);
// a camera photo picked in the browser (a small JPEG drawn on a canvas), as the phone's file input would give it
const addPhoto = (page, key) => page.eval(`(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#336'; g.fillRect(0, 0, 40, 30);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)); const inp = document.querySelector('#app [data-photos="${key}"] .photo-input[data-photo-source=camera]');
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'p.jpg', { type: 'image/jpeg', lastModified: Date.now() })); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
// a repair on a fresh chair of Capital Dental, planned by Tarek, approved by the coordinator and booked today for Tarek
async function bookedVisit(asks = ['Chair 2 not spraying water']) {
  const dev = await mkDevice(t1, { clinic_id: CAPITAL });
  const j = await mkCall(admin, { clinic_id: CAPITAL, device_ids: [dev], asks, urgency: 3 });
  await take(t1, j);
  const r = await decide(admin, await sendPlan(t1, j), { decision: 'approve' }); assert.equal(r.status, 200, r.text);
  const v = await book(admin, j, { people: [T1] });
  return { j, v, dev };
}
const reportHash = (x) => `#/dept/${INST}/inst_jobs?item=${x.j}&visit=${x.v}`;

before(async () => {
  edge = await launchEdge(); demo = await startInst();
  admin = await as(demo, 'admin'); t1 = await as(demo, 'ieng1');
  T1 = (await t1.req('GET', '/api/me')).json.user.id;
  INST = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='installation'`).get().id);
  CAPITAL = sql(demo, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Capital Dental'`).get().id);
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test('visit report at 360×640: the sticky bar never covers a field or the title', { timeout: 150000 }, async () => {
  const x = await bookedVisit(['Chair 2 not spraying water', 'The light flickers']);
  const page = await open({ width: 360, height: 640, mobile: true }, 'ieng1');
  try {
    // from the job page: the booked engineer's one gold button is Start visit
    await go(page, `#/dept/${INST}/inst_jobs?item=${x.j}`, `!!document.querySelector('#app .inst-visit')`);
    assert.deepEqual(await gold(page), ['Start visit']);
    await go(page, reportHash(x), `!!document.querySelector('#app .inst-report-bar')`);
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll at 360 px');
    assert.deepEqual(await gold(page), ['Save visit'], 'one gold button, in the bar');
    // add a part outside the plan and a request added on site, so every kind of row is on the screen
    await page.click('#app [data-act=inst-r-part]:not([data-line])');
    await page.click('#app [data-act=inst-r-ask]');
    await page.eval(`window.scrollTo(0, 0)`);
    const top = await page.eval(`(() => { const t = document.querySelector('#app [data-report-title]').getBoundingClientRect(), b = document.querySelector('#app .inst-report-bar').getBoundingClientRect();
      return { title: [t.top, t.bottom], bar: [b.top, b.bottom], vh: innerHeight }; })()`);
    assert.ok(top.title[0] >= 0 && top.title[1] <= top.bar[0], `the title is clear of the bar: ${JSON.stringify(top)}`);
    assert.ok(top.bar[1] <= top.vh + 1, 'the bar is on screen');
    // every field, brought into view the way the phone does when it gets the focus, sits clear of the bar
    const bad = await page.eval(`(() => { const out = []; const bar = document.querySelector('#app .inst-report-bar');
      const els = [...document.querySelectorAll('#app .inst-report input:not([type=file]), #app .inst-report select, #app .inst-report textarea, #app .inst-report .photo-pick .btn')].filter((e) => !bar.contains(e));
      for (const e of els) { const r0 = e.getBoundingClientRect(); if (!r0.width || !r0.height) continue; e.scrollIntoView({ block: 'nearest' });
        const r = e.getBoundingClientRect(), b = bar.getBoundingClientRect(); if (r.bottom > b.top + 0.5 && r.top < b.bottom) out.push((e.name || e.className) + ' ' + Math.round(r.bottom) + '>' + Math.round(b.top)); }
      window.scrollTo(0, document.documentElement.scrollHeight);
      const last = els.filter((e) => e.getBoundingClientRect().height).pop(), lr = last.getBoundingClientRect(), br = bar.getBoundingClientRect();
      if (lr.bottom > br.top + 0.5) out.push('last field under the bar');
      return out; })()`);
    assert.deepEqual(bad, []);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('the first missing item is named', { timeout: 150000 }, async () => {
  const x = await bookedVisit();
  const page = await open({ width: 360, height: 640, mobile: true }, 'ieng1');
  try {
    await go(page, reportHash(x), `!!document.querySelector('#app .inst-report-bar')`);
    await page.eval(`(() => { window.__reports = 0; const f = window.fetch; window.fetch = (...a) => { if (/\\/report$/.test(String(a[0]))) window.__reports++; return f(...a); }; })()`);
    await page.click('#app .inst-report-bar [type=submit]');
    await page.waitFor(`/before photo/.test(document.querySelector('#app .inst-report-bar .form-error')?.textContent || '')`, 5000);
    assert.equal(await barError(page), 'Add at least 1 before photo, or say why there is none.');
    await page.type('#app [name=no_before_reason]', 'Device already opened by the clinic');
    await page.click('#app .inst-report-bar [type=submit]');
    await page.waitFor(`/after photo/.test(document.querySelector('#app .inst-report-bar .form-error')?.textContent || '')`, 5000);
    assert.equal(await barError(page), 'Add at least 1 after photo.');
    await addPhoto(page, 'after');
    await page.click('#app .inst-report-bar [type=submit]');
    await page.waitFor(`/D-/.test(document.querySelector('#app .inst-report-bar .form-error')?.textContent || '')`, 5000);
    assert.equal(await barError(page), `Give a result for D-${x.dev}.`);
    await page.click(`#app [name=res_${x.dev}][value=working]`);
    await page.click('#app .inst-report-bar [type=submit]');
    await page.waitFor(`/request/.test(document.querySelector('#app .inst-report-bar .form-error')?.textContent || '')`, 5000);
    assert.equal(await barError(page), 'Give a result for the request: Chair 2 not spraying water');
    assert.equal(await page.eval('window.__reports'), 0, 'nothing was sent');
    // progress is kept on the phone: a reload brings back what was typed and ticked (the photo is sent only with the report)
    assert.match(await page.eval(`localStorage.getItem('inst-report-${x.v}') || ''`), /Device already opened by the clinic/, 'kept on the phone at once');
    await page.eval('location.reload()');
    await page.waitFor(`!!document.querySelector('#app .inst-report-bar') && document.querySelector('#app [name=no_before_reason]')?.value === 'Device already opened by the clinic'`, 15000);
    assert.equal(await page.eval(`document.querySelector('#app [name=res_${x.dev}][value=working]').checked`), true);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('a double tap on Save visit sends one report', { timeout: 150000 }, async () => {
  const x = await bookedVisit();
  const page = await open({ width: 390, height: 844, mobile: true }, 'ieng1');
  try {
    await go(page, reportHash(x), `!!document.querySelector('#app .inst-report-bar')`);
    await page.type('#app [name=no_before_reason]', 'Device already opened by the clinic');
    await addPhoto(page, 'after');
    await page.click(`#app [name=res_${x.dev}][value=fixed]`);
    const ask = sql(demo, (y) => y.prepare(`SELECT id FROM inst_job_lines WHERE job_id=? AND kind='ask'`).get(x.j).id);
    await page.click(`#app [name=ask_${ask}][value=done]`);
    await page.click('#app [name=outcome][value=fixed]');
    await page.eval(`(() => { const s = document.querySelector('#app [name=no_sign_reason]'); s.value = 'doctor_absent'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert.match(await page.eval(`document.querySelector('#app [name=next_${x.dev}]').value`), /^\d{4}-\d{2}-\d{2}$/, 'the next service date is filled in from the interval');
    await page.eval(`(() => { window.__reports = 0; const f = window.fetch; window.fetch = (...a) => { if (/\\/report$/.test(String(a[0]))) window.__reports++; return f(...a); }; })()`);
    await page.eval(`(() => { const b = document.querySelector('#app .inst-report-bar [type=submit]'); b.click(); b.click(); })()`);
    await page.waitFor(`!document.querySelector('#app .inst-report') && !!document.querySelector('#app .inst-visit')`, 20000);
    assert.equal(await page.eval('window.__reports'), 1, 'one report sent');
    const v = sql(demo, (y) => y.prepare('SELECT * FROM inst_visits WHERE id=?').get(x.v));
    assert.deepEqual([v.status, v.outcome, v.visit_day], ['done', 'fixed', dayPlus(0)]);
    assert.equal(sql(demo, (y) => y.prepare(`SELECT COUNT(*) n FROM inst_job_events WHERE visit_id=? AND action='visit_reported'`).get(x.v).n), 1);
    assert.equal(sql(demo, (y) => y.prepare(`SELECT COUNT(*) n FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step='after'`).get(x.v).n), 1);
    assert.match(await page.eval(`document.querySelector('#app .inst-visit').textContent`), /Sign-off missing — doctor not here/);
    assert.equal(await page.eval(`localStorage.getItem('inst-report-${x.v}')`), null, 'the phone\'s copy is cleared once sent');
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('the coordinator books at 390 px: one gold Book visit; the sheet is filled in from the plan', { timeout: 150000 }, async () => {
  const dev = await mkDevice(t1, { clinic_id: CAPITAL });
  const j = await mkCall(admin, { clinic_id: CAPITAL, device_ids: [dev], asks: ['Book me'], urgency: 3 });
  await take(t1, j);
  const ceo = await as(demo, 'ceo');
  assert.equal((await decide(ceo, await sendPlan(t1, j), { decision: 'approve' })).status, 200);
  const page = await open({ width: 390, height: 844, mobile: true }, 'admin');
  try {
    await go(page, `#/dept/${INST}/inst_jobs?item=${j}`, `!!document.querySelector('#app [data-act=inst-book]')`);
    assert.deepEqual(await gold(page), ['Book visit']);
    assert.ok(await noHorizontalScroll(page));
    await page.click('#app [data-act=inst-book]');
    await page.waitFor(`!!document.querySelector('#modal-root [data-form=inst-book]')`, 8000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=date]').value`), dayPlus(1), 'the plan\'s date');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=person][value="${T1}"]').checked`), true, 'the plan\'s engineer');
    await page.waitFor(`/Parts not in hand/.test(document.querySelector('#modal-root [data-book-warn]')?.textContent || '')`, 8000);
    await page.click('#modal-root [data-form=inst-book] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root [data-form]') && !!document.querySelector('#app .inst-visit')`, 10000);
    assert.equal(sql(demo, (y) => y.prepare('SELECT status FROM inst_jobs WHERE id=?').get(j).status), 'scheduled');
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});
