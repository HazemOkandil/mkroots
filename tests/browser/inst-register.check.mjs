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
    assert.deepEqual(await gold(page), ['New job for this device'], 'Task 9: the next step for a device already checked');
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

test('Task 7: By project, the project summary and the Papers tab on phones; "Replaced by…" is hidden on a replaced device', { timeout: 120000 }, async () => {
  const NILE = sql(demo, (x) => x.prepare(`SELECT id FROM projects WHERE name='Nile Dental Center — Fit-out'`).get().id);
  const nileClinic = sql(demo, (x) => x.prepare('SELECT clinic_id FROM inst_project_links WHERE project_id=?').get(NILE).clinic_id);
  const capital = sql(demo, (x) => x.prepare(`SELECT id FROM inst_clinics WHERE name='Capital Dental'`).get().id);
  const quote = sql(demo, (x) => x.prepare(`SELECT id FROM files WHERE project_id=? AND kind='paper' ORDER BY id LIMIT 1`).get(NILE).id);
  const page = await open({ width: 390, height: 844, mobile: true });
  try {
    // the clinic's By project tab: the project's devices with expected against actual dates, a passed date in red, the visits
    await go(page, reg(`clinic=${nileClinic}&tab=projects`), `!!document.querySelector('#app .inst-project')`);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(await gold(page), ['Add device']);
    const block = await page.eval(`document.querySelector('#app .inst-project').textContent`);
    assert.match(block, /Nile Dental Center — Fit-out/); assert.match(block, /Visit 1/); assert.match(block, /— passed/);
    assert.ok(await page.eval(`!!document.querySelector('#app .inst-project .inst-passed')`), 'a passed expected date is marked');
    // the summary: details text, stages, papers read-only; no oversight control for an engineer; gold Add device for this project
    await go(page, reg(`project=${NILE}`), `!!document.querySelector('#app .inst-details')`);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(await gold(page), ['Add device']);
    assert.equal(await page.eval(`document.querySelector('#app .inst-details').textContent`), 'Two-floor clinic fit-out, six chairs.');
    assert.ok(await page.eval(`!!document.querySelector('#app a[href="/api/files/${quote}/view"]')`), 'the quotation can be opened');
    assert.ok(!(await page.eval(`!!document.querySelector('#app [data-act=inst-project-link]')`)), 'only oversight changes the link');
    assert.ok(!(await page.eval(`!!document.querySelector('#app [data-act=inst-unlink]')`)), 'project papers are read-only here');
    assert.equal(await page.eval(`fetch('/api/files/${quote}/view').then((r) => r.status)`), 200);
    const monaId = (await mona.req('GET', '/api/me')).json.user.id;
    assert.ok(sql(demo, (x) => x.prepare(`SELECT 1 FROM item_views WHERE entity_type='file' AND entity_id=? AND user_id=?`).get(quote, monaId)), 'the opening is in Seen by');
    await page.click('#app .btn.primary');
    await page.waitFor(`!!document.querySelector('.inst-device-form [name=project_id]')`, 8000);
    assert.deepEqual([await val(page, 'project_id'), await val(page, 'status')], [String(NILE), 'planned'], 'Add device from the summary: a planned device of this project');
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
  const small = await open({ width: 360, height: 740, mobile: true });
  try {
    // the Papers tab: the demo's warranty card; Add paper and Unlink are quiet; the only gold stays Add device
    await go(small, reg(`clinic=${capital}&tab=papers`), `!!document.querySelector('#app .inst-paper')`);
    assert.ok(await noHorizontalScroll(small));
    assert.deepEqual(await gold(small), ['Add device']);
    assert.match(await small.eval(`document.querySelector('#app .inst-paper').textContent`), /Compressor warranty card[\s\S]*Warranty card · D-\d+/);
    await small.click('#app [data-act=inst-add-paper]');
    await small.waitFor(`!!document.querySelector('#modal-root [name=paper_type]')`, 8000);
    assert.ok(await small.eval(`document.querySelectorAll('#modal-root [name=target] option').length > 1`), 'the clinic or one of its devices');
    await small.click('#modal-root [data-act=modal-close]');
    // Clinic & device papers, page by page
    await go(small, reg('papers=all'), `!!document.querySelector('#app .inst-paper')`);
    assert.ok(await noHorizontalScroll(small));
    // a replaced device offers no second "Replaced by…" (Task 6 carry N2)
    const a = await mkDevice(mona, { clinic_id: capital, serial: unique('RA').replace(' ', '-') }), b = await mkDevice(mona, { clinic_id: capital, serial: unique('RB').replace(' ', '-') });
    await go(small, reg(`device=${a}`), `!!document.querySelector('#app .inst-kv')`);
    assert.ok(await small.eval(`!!document.querySelector('#app a[href$="replaces=${a}"]')`));
    assert.equal((await mona.req('POST', `/api/inst/devices/${a}/status`, { status: 'replaced', reason: 'Worn out', replaced_by_id: b })).status, 200);
    await go(small, reg(`device=${b}`), `!!document.querySelector('#app .inst-kv')`);
    await go(small, reg(`device=${a}`), `document.querySelector('#app .inst-head')?.textContent.includes('Replaced by')`);
    assert.ok(!(await small.eval(`!!document.querySelector('#app a[href$="replaces=${a}"]')`)), 'hidden on a replaced device');
    assert.deepEqual(errors(small), []);
  } finally { await small.close(); }
});

test('Task 7 review: a big paper whose attach step fails leaves no copy behind (M-1); a summary with no clinic has no gold button (M-7)', { timeout: 180000 }, async () => {
  const admin = await as(demo, 'admin'), slead = await as(demo, 'slead');
  const clinic = await mkClinic(mona, { name: unique('Big paper clinic') });
  const dv = await mkDevice(mona, { clinic_id: clinic, serial: unique('BIG').replace(' ', '-') });
  const name = unique('No clinic yet');
  await mkClinic(mona, { name }); // the duplicate guard then leaves the project's link without a clinic
  const site = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='site'`).get().id);
  const p = (await slead.req('POST', '/api/projects', { name, doctor: 'Dr Waiting', department_id: site, job_type: 'clinic' })).json.id;
  const page = await open({ width: 390, height: 844, mobile: true });
  try {
    await go(page, reg(`project=${p}`), `!!document.querySelector('#app .inst-head')`);
    assert.match(await page.eval(`document.querySelector('#app .inst-head').textContent`), /Not linked to a clinic yet/);
    assert.deepEqual(await gold(page), [], 'no clinic: nothing to add a device to yet');
    assert.ok(await noHorizontalScroll(page));
    // over one piece (50 MiB): sent in pieces, then attached; the device is voided in between, so the attach fails and the copy is removed
    await go(page, reg(`device=${dv}`), `!!document.querySelector('#app .inst-kv')`);
    await page.click('#app [data-act=inst-add-paper]');
    await page.waitFor(`!!document.querySelector('#modal-root input[type=file]')`, 8000);
    assert.equal(await page.eval(`(() => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(52428801)], 'big-card.pdf', { type: 'application/pdf' }));
      const i = document.querySelector('#modal-root input[type=file]'); i.files = dt.files; return i.files.length; })()`), 1);
    assert.equal((await admin.req('POST', `/api/inst/devices/${dv}/void`, { reason: 'Wrong entry' })).status, 200);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!!document.querySelector('#modal-root .form-error')?.textContent.trim()`, 60000);
    assert.match(await page.eval(`document.querySelector('#modal-root .form-error').textContent`), /removed/);
    await page.waitFor(`fetch('/api/me').then(() => true)`, 5000);
    assert.equal(sql(demo, (x) => x.prepare(`SELECT COUNT(*) n FROM files WHERE original_name='big-card.pdf'`).get().n), 0, 'the unattached copy was removed');
  } finally { await page.close(); }
});

// Task 8: photos on a phone. The photo is drawn in the page (a canvas JPEG), never a real one.
const DROPPED_PIECE = /^Failed to load resource: net::ERR_CONNECTION_RESET \(http:\/\/127\.0\.0\.1:\d+\/api\/uploads\/[0-9a-f]{32}\?offset=0\)$/;
const pick = (page, source, name) => page.eval(`(async () => { const c = document.createElement('canvas'); c.width = 48; c.height = 32; const g = c.getContext('2d');
  g.fillStyle = '#b08d57'; g.fillRect(0, 0, 48, 32); g.fillStyle = '#222'; g.fillRect(6, 6, 20, 8);
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); const dt = new DataTransfer(); dt.items.add(new File([b], ${JSON.stringify(name)}, { type: 'image/jpeg', lastModified: Date.now() }));
  const i = document.querySelector('#modal-root .photo-input[data-photo-source=${source}]'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return i.files.length; })()`);
test('Task 8: a camera nameplate photo on a phone checks the device (a dropped piece resumes); a note keeps its gallery photo; the coordinator removes one', { timeout: 180000 }, async () => {
  const admin = await as(demo, 'admin');
  const clinic = await mkClinic(mona, { name: unique('Photo phone clinic') });
  const dv = await mkDevice(mona, { clinic_id: clinic, serial: unique('PP').replace(' ', '-') });
  sql(demo, (x) => x.prepare(`UPDATE inst_devices SET source='import' WHERE id=?`).run(dv)); // "Not checked on site yet" (the import is Task 15's)
  const page = await open({ width: 390, height: 844, mobile: true });
  let armed = false, dropped = 0;
  page.conn.on(page.sessionId, (method, p) => {
    if (method !== 'Fetch.requestPaused') return;
    if (armed && p.request.method === 'PUT' && !dropped) { dropped++; page.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'ConnectionReset' }).catch(() => {}); }
    else page.send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
  });
  try {
    await go(page, reg(`device=${dv}`), `!!document.querySelector('#app .inst-kv')`);
    assert.deepEqual(await gold(page), ['Details checked on site']);
    await page.click('#app [data-act=inst-verify]');
    await page.waitFor(`!!document.querySelector('#modal-root .photo-field')`, 8000);
    // the camera itself, or a photo taken earlier; no live camera stream
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#modal-root .photo-input')].map((i) => [i.dataset.photoSource, i.getAttribute('capture'), i.accept])`),
      [['camera', 'environment', 'image/*'], ['gallery', null, 'image/*,.heic,.heif']]);
    assert.equal(await pick(page, 'camera', 'IMG_0001.jpg'), 0, 'the input is emptied once the photo is taken in');
    await page.waitFor(`document.querySelectorAll('#modal-root .photo-item img').length === 1`, 5000);
    assert.match(await page.eval(`document.querySelector('#modal-root .photo-item').textContent`), /Nameplate/);
    assert.ok(!(await page.eval(`document.querySelector('#modal-root .photo-item').textContent.includes('From gallery')`)));
    assert.ok(await noHorizontalScroll(page));
    // every state of the progress panel; the first piece is dropped once (weak signal) and resumes
    await page.eval(`(() => { window.__up = { texts: [], values: [] }; new MutationObserver(() => { const p = document.querySelector('#upload-panel'); if (!p) return;
      const t = p.querySelector('.up-t'), b = p.querySelector('.up-bar'); if (t && window.__up.texts[window.__up.texts.length - 1] !== t.textContent) window.__up.texts.push(t.textContent);
      if (b) window.__up.values.push(Number(b.getAttribute('aria-valuenow'))); }).observe(document.body, { childList: true, subtree: true }); return true; })()`);
    armed = true;
    await page.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/uploads/*offset=0*', requestStage: 'Request' }] });
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && [...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Details checked on site'))`, 30000);
    armed = false; await page.send('Fetch.disable');
    assert.equal(dropped, 1, 'one piece was dropped');
    const up = await page.eval('window.__up');
    assert.ok(up.texts.some((t) => t === 'Photo 1 of 1 · Paused, resuming…'), up.texts.join(' | '));
    assert.ok(up.values.includes(100), up.values.join(','));
    const d1 = (await mona.req('GET', `/api/inst/devices/${dv}`)).json;
    assert.equal(d1.device.verified_how, 'nameplate', 'a camera nameplate photo of today checks the device from the office');
    assert.deepEqual(d1.photos.map((p) => [p.step, p.source, p.thumb]), [['nameplate', 'camera', true]]);
    const stored = sql(demo, (x) => x.prepare('SELECT * FROM inst_photos WHERE id=?').get(d1.photos[0].id));
    assert.deepEqual([stored.mime, stored.compressed, stored.width, stored.height, stored.clinic_id], ['image/jpeg', 1, 48, 32, clinic], 'shrunk on the phone to a JPEG');
    await page.waitFor(`[...document.querySelectorAll('#app .photo-item img')].some((i) => i.complete && i.naturalWidth > 0)`, 8000);
    assert.deepEqual(await gold(page), ['New job for this device'], 'checked: the gold button moves on to New job (Task 9)');
    // a note with a photo from the gallery: marked, and shown under the note
    await page.click('#app [data-act=inst-add-note]');
    await page.waitFor(`!!document.querySelector('#modal-root [name=note]')`, 8000);
    await page.type('#modal-root [name=note]', 'Compressor hose replaced');
    await pick(page, 'gallery', 'earlier.jpg');
    await page.waitFor(`document.querySelector('#modal-root .photo-item')?.textContent.includes('From gallery')`, 5000);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && !!document.querySelector('#app .inst-tl .photo-item img')`, 30000);
    assert.match(await page.eval(`document.querySelector('#app .inst-tl .photo-item').closest('.inst-tl-item').textContent`), /Compressor hose replaced[\s\S]*From gallery/);
    assert.ok(await noHorizontalScroll(page));
    assert.ok(!(await page.eval(`!!document.querySelector('#app [data-act=inst-photo-remove]')`)), 'only the coordinator removes a photo');
    assert.deepEqual(errors(page).filter((e) => !DROPPED_PIECE.test(e)), []);
  } finally { await page.close(); }
  // the coordinator removes the note's photo with a reason, on a 360 px phone: the place says who removed it and why
  const note = (await mona.req('GET', `/api/inst/devices/${dv}`)).json.photos.find((p) => p.step === 'note');
  const small = await edge.newPage({ width: 360, height: 740, mobile: true });
  try {
    await small.block(FONTS); await small.goto(demo.base + '/'); await signIn(small, demo, 'admin');
    await small.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`);
    await go(small, reg(`device=${dv}`), `!!document.querySelector('#app [data-act=inst-photo-remove]')`);
    assert.ok(await noHorizontalScroll(small));
    await small.click(`#app .photo-list [data-act=inst-photo-remove][data-id="${note.id}"]`);
    await small.waitFor(`!!document.querySelector('#modal-root [name=reason]')`, 8000);
    await small.type('#modal-root [name=reason]', 'Patient in picture');
    await small.click('#modal-root [type=submit]');
    await small.waitFor(`[...document.querySelectorAll('#app .photo-removed')].some((f) => f.textContent.includes('Photo removed by Coordinator: Patient in picture'))`, 8000);
    assert.equal((await admin.req('GET', `/api/inst/photos/${note.id}/view`)).status, 404);
    assert.ok(await noHorizontalScroll(small));
    assert.deepEqual(errors(small), []);
  } finally { await small.close(); }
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
