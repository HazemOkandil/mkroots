// Installation 1.6 Task 6: the Clinics & devices screens (spec 5.10-5.13, 14.5): Add device with "Add another like this" on a phone, the clinic
// page on a small phone (no sideways scroll, one gold button), and Arabic and very long names.
// Run: node --test --test-concurrency=1 tests/browser/inst-register.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as } from '../helpers/client.mjs';
import { startInst, sql, mkClinic, mkDevice, unique } from '../helpers/inst.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/; // the sign-in page's own check
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
let edge, demo, mona, INST;
const reg = (q = '') => `#/dept/${INST}/inst_register${q ? '?' + q : ''}`;
const open = async (size) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, 'ilead');
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
const go = async (page, hash, ready) => { await page.eval(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(ready, 8000); await page.settle(); };
// the visible gold buttons of the page (dialogs closed)
const gold = (page) => page.eval(`[...document.querySelectorAll('#app .btn.primary')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => b.textContent.trim())`);
const setSelect = (page, sel, value) => page.eval(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
const val = (page, name) => page.eval(`document.querySelector('.inst-device-form [name=${name}]').value`);

before(async () => {
  edge = await launchEdge(); demo = await startInst();
  mona = await as(demo, 'ilead');
  INST = (await mona.req('GET', '/api/me')).json.user.department_id;
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test('add device, then "Add another like this" keeps category, brand, model and room at 390 px', { timeout: 120000 }, async () => {
  const clinic = await mkClinic(mona, { name: unique('Phone clinic'), doctor: 'Dr Phone' });
  const page = await open({ width: 390, height: 844, mobile: true });
  try {
    await go(page, reg(`add=device&clinic=${clinic}`), `!!document.querySelector('.inst-device-form [name=serial]')`);
    assert.ok(await noHorizontalScroll(page), 'the form fits a 390 px phone');
    assert.deepEqual(await gold(page), ['Save device']);
    assert.equal(await setSelect(page, '.inst-device-form [name=category]', 'autoclave'), 'autoclave');
    assert.equal(await page.eval(`document.querySelector('.inst-device-form [name=service_months]').value`), '12', 'the category brings its interval');
    await page.type('.inst-device-form [name=brand]', 'W&H');
    await page.type('.inst-device-form [name=model]', 'Lisa 522');
    await page.type('.inst-device-form [name=serial]', 'BR-1001');
    await page.type('.inst-device-form [name=room]', 'Sterilisation');
    await page.click('.inst-device-form [type=submit]');
    await page.waitFor(`!!document.querySelector('.inst-saved')`, 8000);
    assert.deepEqual(await gold(page), ['Add another like this']);
    assert.ok(await noHorizontalScroll(page));
    await page.click('[data-act=inst-add-like]');
    await page.waitFor(`!!document.querySelector('.inst-device-form [name=serial]') && !document.querySelector('.inst-saved')`, 8000);
    assert.deepEqual([await val(page, 'category'), await val(page, 'brand'), await val(page, 'model'), await val(page, 'room'), await val(page, 'serial')], ['autoclave', 'W&H', 'Lisa 522', 'Sterilisation', '']);
    assert.equal(await page.eval(`document.activeElement?.name`), 'serial', 'the serial is the one thing left to type');
    await page.type('.inst-device-form [name=serial]', 'BR-1002');
    await page.click('.inst-device-form [type=submit]');
    await page.waitFor(`!!document.querySelector('.inst-saved')`, 8000);
    const rows = sql(demo, (x) => x.prepare('SELECT category, brand, model, room, serial FROM inst_devices WHERE clinic_id=? ORDER BY id').all(clinic));
    assert.deepEqual(rows.map((r) => [r.category, r.brand, r.model, r.room, r.serial]), [['autoclave', 'W&H', 'Lisa 522', 'Sterilisation', 'BR-1001'], ['autoclave', 'W&H', 'Lisa 522', 'Sterilisation', 'BR-1002']]);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('clinic page tabs at 360 px: no sideways scroll, gold button "Add device" only', { timeout: 120000 }, async () => {
  const clinic = await mkClinic(mona, { name: unique('Small phone clinic'), doctor: 'Dr Small', phone: '0122 555 3300', area: 'Mohandessin', map_link: 'https://maps.example.com/x' });
  const main = await mkDevice(mona, { clinic_id: clinic, serial: unique('SP').replace(' ', '-'), brand: 'Planmeca', model: 'Compact i5 with a rather long model name' });
  await mkDevice(mona, { clinic_id: clinic, category: 'handpiece', brand: 'NSK', model: 'Ti-Max Z95L', serial: unique('HP').replace(' ', '-'), parent_id: main });
  await mona.req('POST', `/api/inst/devices/${main}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: '2026-01-01', months: 24 });
  await mona.req('POST', `/api/inst/devices/${main}/notes`, { note: 'A note that shows on the Timeline tab' });
  const page = await open({ width: 360, height: 740, mobile: true });
  try {
    for (const tab of ['devices', 'projects', 'jobs', 'timeline', 'papers']) {
      await go(page, reg(`clinic=${clinic}&tab=${tab}`), `document.querySelector('#app .tabs.sub .tab.active')?.getAttribute('href')?.endsWith('tab=${tab}')`);
      assert.ok(await noHorizontalScroll(page), `no sideways scroll on ${tab}`);
      assert.deepEqual(await gold(page), ['Add device'], tab);
    }
    // the devices tab: grouped by room, the hand-piece under its chair
    await go(page, reg(`clinic=${clinic}`), `!!document.querySelector('#app .inst-dev')`);
    assert.equal(await page.eval(`document.querySelectorAll('#app .inst-dev.inst-sub').length`), 1);
    // the device page on the same phone. Added by hand: no "Details checked on site" (review M2: that is for imported devices)
    await go(page, reg(`device=${main}`), `!!document.querySelector('#app .inst-kv')`);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(await gold(page), []);
    assert.match(await page.eval(`document.querySelector('#app .inst-head').textContent`), /In warranty — \d+ months? left/);
    sql(demo, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(main));
    await go(page, reg(`clinic=${clinic}`), `!!document.querySelector('#app .inst-dev')`);
    await go(page, reg(`device=${main}`), `!!document.querySelector('#app .inst-kv')`);
    assert.deepEqual(await gold(page), ['Details checked on site'], 'an imported device not checked on site yet');
    // Replaced by… opens Add device pre-filled from the old device (review M3)
    await page.click(`#app a[href$="replaces=${main}"]`);
    await page.waitFor(`!!document.querySelector('.inst-device-form [name=replace_reason]')`, 8000);
    assert.deepEqual([await val(page, 'brand'), await val(page, 'model'), await val(page, 'serial'), await val(page, 'replaces_id')], ['Planmeca', 'Compact i5 with a rather long model name', '', String(main)]);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('Arabic clinic and doctor names read right to left in their box; a 300-character name wraps', { timeout: 120000 }, async () => {
  const word = 'نور' + Date.now().toString(36).slice(-3);
  const ar = await mkClinic(mona, { name: `عيادة ${word} لطب الأسنان`, doctor: 'د. سارة محمود', area: 'مدينة نصر' });
  // a clinic name is at most 200 characters (spec 4.8), so the 300-character unbroken text is the clinic's address, beside a 200-character name
  const long = await mkClinic(mona, { name: 'L'.repeat(200), address: 'M'.repeat(300) });
  const page = await open({ width: 390, height: 844, mobile: true });
  try {
    await go(page, reg(`q=${encodeURIComponent(word)}`), `!!document.querySelector('#app .inst-row .inst-name')`);
    const dirs = await page.eval(`(() => { const row = document.querySelector('#app .inst-row'); return { name: getComputedStyle(row.querySelector('.inst-name')).direction, doctor: getComputedStyle(row.querySelector('.inst-meta [dir=auto]')).direction,
      page: getComputedStyle(document.querySelector('#app .inst-page')).direction, html: document.documentElement.dir || 'ltr' }; })()`);
    assert.deepEqual(dirs, { name: 'rtl', doctor: 'rtl', page: 'ltr', html: 'ltr' }, 'the names turn, the page does not');
    await go(page, reg(`clinic=${ar}`), `!!document.querySelector('#app .inst-title')`);
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('#app .inst-title')).direction`), 'rtl');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('#app .tabs.sub')).direction`), 'ltr', 'the tabs keep their order');
    // unbroken text of 200 and 300 characters wraps inside its box: no sideways scroll, several lines
    await go(page, reg(`clinic=${long}`), `!!document.querySelector('#app .inst-title')`);
    assert.ok(await noHorizontalScroll(page));
    for (const sel of ['#app .inst-title', '#app .inst-head .small span[dir=auto]']) {
      const box = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}), r = el.getBoundingClientRect(); return { text: el.textContent.length, right: r.right, height: r.height, lh: parseFloat(getComputedStyle(el).lineHeight) || 20 }; })()`);
      assert.ok(box.text >= 200 && box.right <= 390 && box.height > 3 * box.lh, `${sel}: ${JSON.stringify(box)}`);
    }
    await go(page, reg('q=' + 'L'.repeat(20)), `!!document.querySelector('#app .inst-row')`);
    assert.ok(await noHorizontalScroll(page), 'the list too');
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});
