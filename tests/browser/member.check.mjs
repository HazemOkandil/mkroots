// Task 26 browser checks (spec 7.3 member bullets, 17.15 Levels Save bar, Review Focus 4 and 5): the Levels slider only ever
// sends a PATCH when Save is pressed; photo requests are grouped with a project filter and thumbnails; problems show urgency as a
// word and read red; buttons a person cannot use are not shown (own submission, someone else's returned item, archived projects);
// and at 360x640 the Save bar does not collide with toasts, the Refresh note, the TEST COPY strip, the upload panel or the page title.
// Every check asserts real DOM state, rectangles and the requests the page sends.
// Run: node --test --test-concurrency=1 tests/browser/member.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const J = JSON.stringify;
const NILE = 'Nile Dental Center — Fit-out', SMILE = 'Smile Clinic #204', MEP = 'MEP rough-in';
const SITE = 2;
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64');
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const count = (page, sel) => page.eval(`document.querySelectorAll(${J(sel)}).length`);
const text = (page, sel) => page.eval(`(document.querySelector(${J(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const levelPatches = (page) => page.requests.filter((r) => r.method === 'PATCH' && /\/api\/levels\/\d+$/.test(r.url));
const mouse = (page, type, x, y, extra = {}) => page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });

async function projectId(client, name) {
  const r = await client.req('GET', '/api/overview');
  assert.equal(r.status, 200, r.text);
  const p = r.json.projects.find((x) => x.name === name);
  assert.ok(p, `project ${name} is in the overview`);
  return p.id;
}
async function openApp(d, who, size) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(d.base + '/');
  await signIn(page, d, who);
  return page;
}
async function openDrawer(page, id, tab) {
  await page.eval(`location.hash = '#/project/${id}/${tab}'`);
  await page.waitFor(`!!document.querySelector('.drawer .drawer-body') && !!document.querySelector('.drawer-head .tab.active')`, 10000);
  await page.settle();
  await sleep(350); // the drawer slides in once (200 ms); rectangles are read after it stops
}
async function goHash(page, hash, ready) {
  await page.eval(`location.hash = ${J(hash)}`);
  await page.waitFor(ready, 10000);
  await page.settle();
}
// where the MEP slider is on screen (after scrolling it into view) and what the page says about it
const sliderInfo = (page, levelName = MEP) => page.eval(`(() => { const lv = [...document.querySelectorAll('.level')].find((l) => l.querySelector('h3').textContent.trim() === ${J(levelName)});
  const i = lv.querySelector('input[data-level]'); i.scrollIntoView({ block: 'center' }); const r = i.getBoundingClientRect();
  return { id: i.dataset.level, left: r.left, width: r.width, y: r.top + r.height / 2, value: Number(i.value), pct: lv.querySelector('.pct').textContent.trim() }; })()`);
const xFor = (info, v) => info.left + 8 + (v / 100) * (info.width - 16); // the thumb is 16 px wide, so its centre runs from left+8 to right-8
async function dragSlider(page, info, from, to, mid) {
  const x1 = xFor(info, from), x2 = xFor(info, to);
  await mouse(page, 'mouseMoved', x1, info.y); await mouse(page, 'mousePressed', x1, info.y, { buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i++) await mouse(page, 'mouseMoved', x1 + ((x2 - x1) * i) / 8, info.y, { buttons: 1 });
  if (mid) await mid();
  await mouse(page, 'mouseReleased', x2, info.y, { clickCount: 1 });
}
const barText = (page) => text(page, '#level-save');
const slowFetch = (page, pattern, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET' && ${pattern}.test(String(u))) { window.__calls.push(m + ' ' + String(u)); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; })()`);

// ------------------------------------------------------------------------------------------------ the Levels Save bar (17.15)
for (const [label, size] of [['1440', { width: 1440, height: 900 }], ['390x844', { width: 390, height: 844, mobile: true }]]) {
  test(`Levels Save bar at ${label}: dragging only moves the label, release asks "Save N%?", Undo restores, Save sends one PATCH, a tap changes nothing`, async () => {
    const d = await startDemo();
    try {
      const admin = await as(d, 'admin'), slead = await as(d, 'slead');
      const nile = await projectId(admin, NILE);
      const before = (await slead.req('GET', '/api/notifications')).json.notifications.filter((n) => n.type === 'progress').length;
      const page = await openApp(d, 'smem', size);
      await openDrawer(page, nile, 'levels');
      const start = await sliderInfo(page);
      assert.equal(start.value, 60);
      assert.equal(await count(page, '#level-save'), 0, 'no bar before anything moves');

      // drag 60 -> 75: the label follows, nothing is sent and no bar yet
      let mid;
      await dragSlider(page, start, 60, 75, async () => {
        mid = await page.eval(`(() => { const lv = document.querySelector('input[data-level="${start.id}"]').closest('.level'); return { pct: lv.querySelector('.pct').textContent.trim(), value: Number(lv.querySelector('input').value), bar: !!document.querySelector('#level-save') }; })()`);
      });
      assert.ok(mid.value > 60, `the value moved while dragging (${J(mid)})`);
      assert.equal(mid.pct, `${mid.value}%`, 'the % label follows the thumb while dragging');
      assert.equal(mid.bar, false, 'no bar until the pointer is released');
      assert.equal(levelPatches(page).length, 0, 'no PATCH while dragging');
      await page.waitFor(`!!document.querySelector('#level-save')`);
      const v = await page.eval(`Number(document.querySelector('input[data-level="${start.id}"]').value)`);
      assert.ok(v >= 70 && v <= 80, `about 75 (got ${v})`);
      assert.match(await barText(page), new RegExp(`^Save ${v}%\\?`));
      const attrs = await page.eval(`(() => { const b = document.querySelector('#level-save'); return { role: b.getAttribute('role'), live: b.getAttribute('aria-live'), save: !!b.querySelector('[data-act=level-save]'), undo: !!b.querySelector('[data-act=level-undo]'), h: getComputedStyle(document.documentElement).getPropertyValue('--savebar-h').trim() }; })()`);
      assert.deepEqual({ role: attrs.role, live: attrs.live, save: attrs.save, undo: attrs.undo }, { role: 'status', live: 'polite', save: true, undo: true });
      assert.match(attrs.h, /^\d+(\.\d+)?px$/, '--savebar-h is set through the style object');
      assert.equal(levelPatches(page).length, 0, 'still no PATCH after release');

      // Undo puts 60 back and hides the bar
      await page.click('#level-save [data-act=level-undo]');
      await page.waitFor(`!document.querySelector('#level-save')`);
      const afterUndo = await sliderInfo(page);
      assert.equal(afterUndo.value, 60); assert.equal(afterUndo.pct, '60%');
      assert.equal(levelPatches(page).length, 0, 'Undo sends nothing');
      assert.equal(await page.eval(`getComputedStyle(document.documentElement).getPropertyValue('--savebar-h').trim()`), '0px', '--savebar-h is back at its token value (0px) with the bar gone');
      assert.equal(await page.eval(`document.documentElement.style.getPropertyValue('--savebar-h')`), '', 'and the style object holds nothing');

      // a tap without movement (on the track away from the thumb, and on the thumb) changes nothing
      for (const at of [30, 60]) {
        const info = await sliderInfo(page), x = xFor(info, at);
        await mouse(page, 'mouseMoved', x, info.y); await mouse(page, 'mousePressed', x, info.y, { buttons: 1, clickCount: 1 }); await mouse(page, 'mouseReleased', x, info.y, { clickCount: 1 });
        await sleep(250);
        const s = await sliderInfo(page);
        assert.equal(s.value, 60, `a tap at ${at}% leaves the value at 60`); assert.equal(s.pct, '60%');
        assert.equal(await count(page, '#level-save'), 0, `a tap at ${at}% shows no bar`);
      }
      assert.equal(levelPatches(page).length, 0);

      // drag again and press Save: exactly one PATCH, one new progress notification for the site lead
      const info2 = await sliderInfo(page);
      await dragSlider(page, info2, 60, 75);
      await page.waitFor(`!!document.querySelector('#level-save')`);
      const want = await page.eval(`Number(document.querySelector('input[data-level="${start.id}"]').value)`);
      assert.ok(want > 60);
      await page.click('#level-save [data-act=level-save]');
      await page.waitFor(`!document.querySelector('#level-save')`);
      await page.settle();
      assert.equal(levelPatches(page).length, 1, 'Save sends exactly one PATCH');
      const level = (await admin.req('GET', `/api/projects/${nile}`)).json.levels.find((l) => l.name === MEP);
      assert.equal(level.progress, want);
      const notes = (await slead.req('GET', '/api/notifications')).json.notifications.filter((n) => n.type === 'progress');
      assert.equal(notes.length, before + 1, 'the site lead gets exactly one new progress notification');
      assert.ok(notes[0].title.includes(`${MEP} at ${want}%`), notes[0].title);
      assert.equal((await sliderInfo(page)).value, want, 'the page now shows the saved value');

      // double-clicking Save sends one PATCH (Review Focus 4)
      const info3 = await sliderInfo(page);
      await dragSlider(page, info3, want, 90);
      await page.waitFor(`!!document.querySelector('#level-save')`);
      const want2 = await page.eval(`Number(document.querySelector('input[data-level="${start.id}"]').value)`);
      await slowFetch(page, '/\\/api\\/levels\\//');
      await page.eval(`(async () => { const el = document.querySelector('#level-save [data-act=level-save]'); el.click(); await new Promise((r) => setTimeout(r, 30)); el.click(); return true; })()`);
      await page.waitFor(`window.__calls.length >= 1`);
      await page.waitFor(`!document.querySelector('#level-save')`, 8000);
      await sleep(500); await page.settle();
      assert.equal(await page.eval('window.__calls.length'), 1, 'a double click sends one PATCH: ' + J(await page.eval('window.__calls')));
      assert.equal((await admin.req('GET', `/api/projects/${nile}`)).json.levels.find((l) => l.name === MEP).progress, want2);
      assert.equal(await count(page, '#toast-root .toast.err'), 0);
      assert.deepEqual(clean(page), []);
      assert.deepEqual(d.errors(), []);
    } finally { await d.stop(); }
  });
}

// ------------------------------------------------------------------------------------------------ labels
test('the timeline and every progress bar carry an aria-label', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem');
    await openDrawer(page, nile, 'levels');
    const tl = await page.eval(`[...document.querySelectorAll('.timeline')].map((t) => ({ role: t.getAttribute('role'), label: t.getAttribute('aria-label') }))`);
    assert.equal(tl.length, 4);
    for (const t of tl) { assert.equal(t.role, 'img'); assert.ok(t.label && t.label.length > 8, J(t)); }
    assert.ok(tl.some((t) => t.label.includes('MEP rough-in') && t.label.includes('60%')), J(tl));
    assert.ok(await page.eval(`[...document.querySelectorAll('input[data-level]')].every((i) => (i.getAttribute('aria-label') || '').length > 8)`), 'each slider names its level');
    // the department's project cards, the pipeline and the checklist all use .progress
    await goHash(page, `#/dept/${SITE}/projects`, `document.querySelectorAll('.card .progress').length > 0`);
    const bars = await page.eval(`[...document.querySelectorAll('.progress')].map((p) => ({ role: p.getAttribute('role'), label: p.getAttribute('aria-label'), now: p.getAttribute('aria-valuenow') }))`);
    assert.ok(bars.length > 0);
    for (const b of bars) { assert.equal(b.role, 'progressbar', J(b)); assert.ok(b.label && b.label.length > 3, J(b)); assert.ok(b.now !== null, J(b)); }
    const dm = await openApp(d, 'dmem');
    await openDrawer(dm, await projectId(admin, SMILE), 'tasks');
    const tasks = await dm.eval(`[...document.querySelectorAll('.drawer .progress')].map((p) => p.getAttribute('aria-label'))`);
    assert.ok(tasks.length === 1 && tasks[0], J(tasks));
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ photo requests
test('photo requests are grouped under "<project> · <level>", filtered by project, and show the photo that was sent as a thumbnail', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin'), smem = await as(d, 'smem');
    const nile = await projectId(admin, NILE);
    const other = await createProject(admin, { name: 'Second Site Clinic', doctor: 'Dr. Two', department_id: SITE });
    assert.equal(other.status, 200, other.text);
    const shots = (await smem.req('GET', `/api/mkt/my-shots?department=${SITE}`)).json.shots;
    const during = shots.find((s) => s.project_id === nile && s.level_name === MEP && s.stage === 'during');
    assert.ok(during, 'the MEP "during" shot exists');
    const up = await smem.upload(`/api/mkt/upload?line=turnkey&shot=${during.id}`, 'during.png', PNG);
    assert.equal(up.status, 200, up.text);
    const th = await smem.req('POST', `/api/mkt/media/${up.json.id}/thumb`, undefined, { raw: JPEG, headers: { 'content-type': 'image/jpeg' } });
    assert.equal(th.status, 200, th.text);

    const page = await openApp(d, 'smem');
    await goHash(page, `#/dept/${SITE}/shots`, `document.querySelectorAll('.shots-group').length > 1`);
    const heads = await page.eval(`[...document.querySelectorAll('.shots-group > h3')].map((h) => h.textContent.replace(/\\s+/g, ' ').trim())`);
    assert.ok(heads.includes(`${NILE} · ${MEP}`), J(heads));
    assert.ok(heads.some((h) => h.startsWith('Second Site Clinic · ')), J(heads));
    // every row sits inside a group whose heading names its own project and level
    const mismatched = await page.eval(`[...document.querySelectorAll('.shots-group')].filter((g) => !g.querySelector('.item')).length`);
    assert.equal(mismatched, 0, 'no empty group');
    assert.equal(await count(page, 'select[data-filter=shots-project]'), 1);
    const opts = await page.eval(`[...document.querySelectorAll('select[data-filter=shots-project] option')].map((o) => o.textContent.trim())`);
    assert.deepEqual(opts, ['All projects', 'Second Site Clinic', NILE].sort((a, b) => (a === 'All projects' ? -1 : b === 'All projects' ? 1 : a.localeCompare(b))));
    // a shot with a photo shows its thumbnail, and the image really loads from the thumbnail route
    await page.waitFor(`!!document.querySelector('img.thumb')`);
    const img = await page.eval(`(() => { const i = document.querySelector('img.thumb'); return { src: i.getAttribute('src'), alt: i.getAttribute('alt'), inItem: !!i.closest('.item'), group: i.closest('.shots-group').querySelector('h3').textContent.trim() }; })()`);
    assert.equal(img.src, `/api/mkt/media/${up.json.id}/thumb`); assert.equal(img.inItem, true); assert.equal(img.group, `${NILE} · ${MEP}`);
    assert.ok(img.alt && img.alt.length > 3, 'the thumbnail has a text alternative');
    assert.equal(await count(page, 'img.thumb'), 1, 'only the shot with a photo has one');

    // choosing a project keeps only its groups
    const visibleHeads = () => page.eval(`[...document.querySelectorAll('.shots-group')].filter((g) => g.getBoundingClientRect().height > 0).map((g) => g.querySelector('h3').textContent.trim())`);
    const all = await visibleHeads(); assert.equal(all.length, heads.length);
    await page.eval(`(() => { const s = document.querySelector('select[data-filter=shots-project]'); s.value = [...s.options].find((o) => o.textContent.trim() === 'Second Site Clinic').value; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(200);
    const only = await visibleHeads();
    assert.ok(only.length > 0 && only.every((h) => h.startsWith('Second Site Clinic · ')), J(only));
    assert.equal(await page.eval(`[...document.querySelectorAll('.shots-section')].filter((s) => s.getBoundingClientRect().height > 0 && !s.querySelector('.shots-group:not(.hide)')).length`), 0, 'a section with no visible group is hidden with its heading');
    await page.eval(`(() => { const s = document.querySelector('select[data-filter=shots-project]'); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await sleep(200);
    assert.equal((await visibleHeads()).length, heads.length);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ urgency word, problems read red
test('a problem shows its urgency as a word next to the meter; an open problem reads red and an open request stays blue-grey', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin'), smem = await as(d, 'smem');
    const nile = await projectId(admin, NILE);
    const made = await smem.req('POST', '/api/escalations', { project_id: nile, title: 'Scaffold missing on floor 2', details: 'Needed Monday', urgency: 3 });
    assert.equal(made.status, 200, made.text);
    const page = await openApp(d, 'smem');
    await goHash(page, `#/dept/${SITE}/problems`, `[...document.querySelectorAll('.item .ttl')].some((t) => t.textContent.trim() === 'Scaffold missing on floor 2')`);
    const row = await page.eval(`(() => { const r = [...document.querySelectorAll('.item')].find((i) => i.querySelector('.ttl')?.textContent.trim() === 'Scaffold missing on floor 2');
      const w = r.querySelector('.urgency-word'), m = r.querySelector('.urgency'); return { word: w && w.textContent.trim(), meter: m && m.dataset.u, status: r.querySelector('.status').textContent.trim(), color: getComputedStyle(r.querySelector('.status')).color, bg: getComputedStyle(r.querySelector('.status')).backgroundColor }; })()`);
    assert.equal(row.word, 'High'); assert.equal(row.meter, '3');
    // the colours of the two tokens, resolved by the browser
    const tok = (name) => page.eval(`(() => { const p = document.createElement('i'); p.style.setProperty('color', 'var(${name})'); p.style.setProperty('background-color', 'var(${name.replace('-fg', '-bg')})'); document.body.appendChild(p); const c = getComputedStyle(p); const o = [c.color, c.backgroundColor]; p.remove(); return o; })()`);
    const [problemFg, problemBg] = await tok('--st-problem-fg'), [briefFg] = await tok('--st-brief-fg');
    assert.equal(row.status, 'Open'); assert.equal(row.color, problemFg, 'an open problem is red'); assert.equal(row.bg, problemBg);
    // an open REQUEST (the demo has one from Site to Design) stays blue-grey
    await goHash(page, `#/dept/${SITE}/requests`, `[...document.querySelectorAll('.item .status')].some((s) => s.textContent.trim() === 'Open')`);
    const req = await page.eval(`(() => { const s = [...document.querySelectorAll('.item .status')].find((x) => x.textContent.trim() === 'Open'); return { color: getComputedStyle(s).color, word: s.closest('.item').querySelector('.urgency-word')?.textContent.trim() }; })()`);
    assert.equal(req.color, briefFg, 'an open request is blue-grey'); assert.notEqual(req.color, problemFg);
    assert.equal(req.word, 'Urgent', 'the demo request has urgency 4');
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ buttons a person cannot use are not shown
test('Verify is not shown on your own submission, Submit again not on someone else\'s returned item', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin'), dlead = await as(d, 'dlead');
    const smile = await projectId(admin, SMILE);
    assert.equal((await dlead.req('POST', `/api/projects/${smile}/sign`, { signature: SIG, signature_name: dlead.name })).status, 200);
    const own = await dlead.req('POST', `/api/projects/${smile}/submissions`, { name: 'Lead own item', details: 'mine', signature: SIG, signature_name: dlead.name });
    assert.equal(own.status, 200, own.text);
    const lead = await openApp(d, 'dlead');
    await openDrawer(lead, smile, 'tasks');
    const rows = () => lead.eval(`[...document.querySelectorAll('.cl-item')].map((c) => ({ name: c.querySelector('.name').textContent.trim(), verify: !!c.querySelector('[data-act=verify]'), ret: !!c.querySelector('[data-act=return]'), again: [...c.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Submit again') }))`);
    let r = await rows();
    const ownRow = r.find((x) => x.name === 'Lead own item');
    assert.equal(ownRow.verify, false, 'no Verify on your own submission'); assert.equal(ownRow.again, false);
    assert.equal(r.find((x) => x.name === '3D Model').verify, true, 'Verify is there on someone else\'s submission');
    // the member sees no Verify at all on their own submission
    const mem = await openApp(d, 'dmem');
    await openDrawer(mem, smile, 'tasks');
    assert.equal(await count(mem, '[data-act=verify]'), 0, 'a member has no Verify');
    // the lead returns the member's 3D Model: the member may submit again, the lead may not submit it for them
    const detail = (await admin.req('GET', `/api/projects/${smile}`)).json;
    const three = detail.submissions.find((s) => s.name === '3D Model');
    assert.equal((await dlead.req('POST', `/api/submissions/${three.id}/return`, { note: 'Redo the margin line' })).status, 200);
    await lead.eval(`location.reload()`); await lead.waitFor(`!!document.querySelector('.cl-item')`, 10000); await lead.settle();
    r = await rows();
    const three2 = r.find((x) => x.name === '3D Model');
    assert.equal(three2.again, false, 'no "Submit again" on someone else\'s returned item'); assert.equal(three2.verify, false);
    await mem.eval(`location.reload()`); await mem.waitFor(`!!document.querySelector('.cl-item')`, 10000); await mem.settle();
    const mine = await mem.eval(`[...document.querySelectorAll('.cl-item')].find((c) => c.querySelector('.name').textContent.trim() === '3D Model').textContent`);
    assert.ok(mine.includes('Returned'), mine);
    assert.equal(await mem.eval(`[...document.querySelectorAll('.cl-item')].find((c) => c.querySelector('.name').textContent.trim() === '3D Model') && [...[...document.querySelectorAll('.cl-item')].find((c) => c.querySelector('.name').textContent.trim() === '3D Model').querySelectorAll('button')].some((b) => b.textContent.trim() === 'Submit again')`), true, 'the owner still gets "Submit again"');
    assert.deepEqual(clean(lead), []); assert.deepEqual(clean(mem), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ archived projects (carried from Task 13)
test('on an archived project the buttons the server refuses are not shown', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE), smile = await projectId(admin, SMILE);
    assert.equal((await admin.req('PATCH', `/api/projects/${nile}`, { archived: 1 })).status, 200);
    assert.equal((await admin.req('PATCH', `/api/projects/${smile}`, { archived: 1 })).status, 200);
    const sm = await openApp(d, 'smem');
    await openDrawer(sm, nile, 'levels');
    assert.equal(await text(sm, '.archived-banner'), 'Archived');
    assert.equal(await count(sm, 'input[data-level]'), 0, 'no slider, so no way to start a save');
    assert.equal(await count(sm, '[data-act=level-save], [data-act=save-progress]'), 0);
    assert.equal(await count(sm, '.level'), 4, 'the levels are still shown, read-only');
    await openDrawer(sm, nile, 'papers'); assert.equal(await count(sm, '.drawer [data-act=upload-paper]'), 0, 'no Upload paper');
    await openDrawer(sm, nile, 'problems'); assert.equal(await count(sm, '.drawer [data-act=new-problem]'), 0, 'no Report a problem');
    await openDrawer(sm, nile, 'requests'); assert.equal(await count(sm, '.drawer [data-act=new-request]'), 0, 'no New request');
    // the same buttons are there on a project that is not archived (so the zeros above mean something)
    const live = await createProject(admin, { name: 'Live Site Clinic', doctor: 'Dr. Live', department_id: SITE });
    assert.equal(live.status, 200, live.text);
    await openDrawer(sm, live.json.id, 'papers'); assert.equal(await count(sm, '.drawer [data-act=upload-paper]'), 1);
    await openDrawer(sm, live.json.id, 'problems'); assert.equal(await count(sm, '.drawer [data-act=new-problem]'), 1);
    await openDrawer(sm, live.json.id, 'requests'); assert.equal(await count(sm, '.drawer [data-act=new-request]'), 1);
    const lead = await openApp(d, 'dlead');
    await openDrawer(lead, smile, 'tasks');
    assert.equal(await count(lead, '.cl-item'), 4, 'the four checklist items are still listed');
    assert.equal(await count(lead, '.cl-item .box.submitted'), 1, 'and the submitted 3D Model is still there to verify, were the project live');
    assert.equal(await count(lead, '[data-act=verify]'), 0, 'no Verify'); assert.equal(await count(lead, '[data-act=return]'), 0, 'no Return');
    assert.equal(await count(lead, '[data-act=submit-task]'), 0, 'no Submit or Submit again');
    await openDrawer(lead, smile, 'papers'); assert.equal(await count(lead, '.drawer [data-act=upload-paper]'), 0);
    // the server agrees (this is why the buttons are gone)
    const slevel = (await admin.req('GET', `/api/projects/${nile}`)).json.levels[1];
    assert.equal((await (await as(d, 'smem')).req('PATCH', `/api/levels/${slevel.id}`, { progress: 70 })).status, 409);
    assert.deepEqual(clean(sm), []); assert.deepEqual(clean(lead), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ fix round 1: keyboard, discarded changes, taps, dialogs
test('keyboard: an arrow key asks "Save N%?", Tab reaches Undo and Save inside the drawer, Enter saves with exactly one PATCH; the buttons name their level', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem');
    await openDrawer(page, nile, 'levels');
    const info = await sliderInfo(page);
    await page.eval(`document.querySelector('input[data-level="${info.id}"]').focus()`);
    await page.press('ArrowRight');
    await page.waitFor(`!!document.querySelector('#level-save')`);
    assert.equal(await barText(page).then((t) => t.replace(/UndoSave$/, '').replace(/Undo Save$/, '').trim()), 'Save 65%?', 'the visible text is exactly Save N%?');
    assert.equal(await page.eval(`!!document.querySelector('#drawer-root .drawer > #level-save')`), true, 'the bar is the last child of the drawer, inside its focus trap');
    assert.deepEqual(await page.eval(`(() => { const b = document.querySelector('#level-save'); return [b.querySelector('[data-act=level-save]').getAttribute('aria-label'), b.querySelector('[data-act=level-undo]').getAttribute('aria-label')]; })()`), [`Save ${MEP} at 65%`, `Undo the change to ${MEP}`]);
    assert.equal(levelPatches(page).length, 0, 'the arrow key alone sends nothing');
    const seen = [];
    for (let i = 0; i < 40; i++) {
      await page.press('Tab');
      const a = await page.eval(`document.activeElement.dataset.act || document.activeElement.tagName`);
      seen.push(a); if (a === 'level-save') break;
    }
    assert.equal(seen.at(-1), 'level-save', 'Tab reaches Save: ' + J(seen));
    assert.ok(seen.includes('level-undo'), 'Undo comes first: ' + J(seen));
    await page.press('Enter');
    await page.waitFor(`!document.querySelector('#level-save')`);
    await page.settle();
    assert.equal(levelPatches(page).length, 1, 'Enter on Save sends exactly one PATCH');
    assert.equal((await admin.req('GET', `/api/projects/${nile}`)).json.levels.find((l) => l.name === MEP).progress, 65);
    // N1: the drawer is redrawn after the save, and the cursor is back on the same slider (not dropped on the page)
    await page.waitFor(`document.activeElement && document.activeElement.matches('input[data-level="${info.id}"]') && document.activeElement.dataset.saved === '65'`, 5000);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('leaving the tab while Save is in flight shows no "Not saved" toast; the save still lands', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem');
    await openDrawer(page, nile, 'levels');
    const info = await sliderInfo(page);
    await dragSlider(page, info, 60, 75);
    await page.waitFor(`!!document.querySelector('#level-save')`);
    const want = await page.eval(`Number(document.querySelector('input[data-level="${info.id}"]').value)`);
    await page.eval(`window.__seen = []; new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((n) => window.__seen.push((n.textContent || '').trim())))).observe(document.querySelector('#toast-root'), { childList: true });`);
    await slowFetch(page, '/\\/api\\/levels\\//', 800); // the PATCH answers 800 ms late
    await page.eval(`document.querySelector('#level-save [data-act=level-save]').click()`);
    await page.waitFor(`window.__calls.length === 1`);
    await page.eval(`location.hash = '#/project/${nile}/papers'`); // leave the Levels tab while the PATCH is in flight
    await page.waitFor(`window.__seen.some((t) => t === 'Progress saved')`, 8000);
    await sleep(400);
    assert.deepEqual(await page.eval('window.__seen'), ['Progress saved'], 'no "Not saved" toast');
    assert.equal(levelPatches(page).length, 1);
    assert.equal((await admin.req('GET', `/api/projects/${nile}`)).json.levels.find((l) => l.name === MEP).progress, want, 'the save landed');
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('a pending change that is dropped (another tab, another level) puts the slider back and says so in a toast; nothing is sent', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem');
    await openDrawer(page, nile, 'levels');
    const toastTexts = () => page.eval(`[...document.querySelectorAll('#toast-root .toast')].map((t) => t.textContent.replace(/\\s+/g, ' ').trim())`);
    // (a) the Papers tab
    let info = await sliderInfo(page);
    await dragSlider(page, info, 60, 75);
    await page.waitFor(`!!document.querySelector('#level-save')`);
    await page.click('.drawer-head a.tab[href$="/papers"]');
    await page.waitFor(`!document.querySelector('#level-save')`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Not saved'))`);
    assert.ok((await toastTexts()).includes(`Not saved: ${MEP} is back to 60%`), J(await toastTexts()));
    assert.equal(await page.eval(`document.querySelector('#toast-root .toast.err') === null`), true, 'a neutral toast, not an error');
    assert.equal(levelPatches(page).length, 0, 'nothing was sent');
    assert.equal(await page.eval(`getComputedStyle(document.documentElement).getPropertyValue('--savebar-h').trim()`), '0px');
    await page.eval(`location.hash = '#/project/${nile}/levels'`);
    await page.waitFor(`document.querySelectorAll('.level').length === 4`); await sleep(350);
    assert.equal((await sliderInfo(page)).value, 60, 'the level shows the saved value');
    // (d) dragging another level while one change is waiting
    info = await sliderInfo(page);
    await dragSlider(page, info, 60, 75);
    await page.waitFor(`!!document.querySelector('#level-save')`);
    const other = await sliderInfo(page, 'Chair installation');
    await dragSlider(page, other, 15, 40);
    await page.waitFor(`/Chair installation/.test(document.querySelector('#level-save [data-act=level-save]').getAttribute('aria-label'))`);
    assert.equal((await sliderInfo(page, MEP)).value, 60, 'the first level is back at its saved value');
    assert.equal((await sliderInfo(page, MEP)).pct, '60%');
    assert.ok((await toastTexts()).some((t) => t.includes(`Not saved: ${MEP} is back to 60%`)), J(await toastTexts()));
    assert.match(await barText(page), /^Save 4\d%\?/, 'the bar now asks about the second level');
    assert.equal(levelPatches(page).length, 0);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('a tap keeps a pending change, a cancelled touch changes nothing, and an open dialog hides the bar', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem');
    await openDrawer(page, nile, 'levels');
    let info = await sliderInfo(page);
    await dragSlider(page, info, 60, 75);
    await page.waitFor(`!!document.querySelector('#level-save')`);
    const pend = (await sliderInfo(page)).value;
    assert.ok(pend > 60);
    // M2: a tap on the thumb leaves the pending value and the bar
    info = await sliderInfo(page);
    const x = xFor(info, pend);
    await mouse(page, 'mouseMoved', x, info.y); await mouse(page, 'mousePressed', x, info.y, { buttons: 1, clickCount: 1 }); await mouse(page, 'mouseReleased', x, info.y, { clickCount: 1 });
    await sleep(250);
    assert.equal((await sliderInfo(page)).value, pend, 'the pending value is kept');
    assert.match(await barText(page), new RegExp(`^Save ${pend}%\\?`));
    // M4: a dialog on top of the drawer hides the bar, and it comes back when the dialog closes
    await page.eval(`(async () => { const c = await import('/js/core.js'); c.modal('<h2>Some dialog</h2><div class="form-actions"><button class="btn" data-act="modal-close">Close</button></div>'); })()`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`);
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('#level-save')).display`), 'none', 'no live Save bar floats over a dialog');
    await page.eval(`document.querySelector('#modal-root [data-act=modal-close]').click()`);
    await page.waitFor(`!!document.querySelector('#level-save') && getComputedStyle(document.querySelector('#level-save')).display !== 'none'`);
    // M3: undo, then a press that the browser cancels (a scroll takes over) after the thumb moved: the slider is back at what it held, no bar
    await page.click('#level-save [data-act=level-undo]');
    await page.waitFor(`!document.querySelector('#level-save')`);
    const gone = await page.eval(`(() => { const i = document.querySelector('input[data-level="${info.id}"]'); const r = i.getBoundingClientRect();
      i.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 20, clientY: r.top + 5, pointerId: 9, pointerType: 'touch' }));
      i.value = '85'; i.dispatchEvent(new Event('input', { bubbles: true }));
      i.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 9, pointerType: 'touch' }));
      return { value: Number(i.value), pct: i.closest('.level').querySelector('.pct').textContent.trim(), bar: !!document.querySelector('#level-save') }; })()`);
    assert.deepEqual(gone, { value: 60, pct: '60%', bar: false });
    assert.equal(levelPatches(page).length, 0);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ 360x640 overlays (Review Focus 5)
test('360x640 overlays: the Save bar, toasts, the Refresh note, the TEST COPY strip, the upload panel and the page title never overlap', async () => {
  const d = await startDemo(); // test copy: DENTFLOW_TEST=1
  try {
    const admin = await as(d, 'admin');
    const nile = await projectId(admin, NILE);
    const page = await openApp(d, 'smem', { width: 360, height: 640, mobile: true });
    assert.equal(await count(page, '#test-strip'), 1, 'the TEST COPY strip is on');
    await openDrawer(page, nile, 'levels');
    const info = await sliderInfo(page);
    await dragSlider(page, info, 60, 75);
    await page.waitFor(`!!document.querySelector('#level-save')`);
    // an ok toast, the Refresh note and a small upload in progress, all at once
    await page.eval(`(async () => { const c = await import('/js/core.js'), u = await import('/js/upload.js'); c.toast('Progress saved for the test', 'ok'); c.toast('A second message that is a little longer than the first one', 'ok'); c.refreshNote(true); u.upShow('1 of 1 · site-photo.jpg · 40%', 40); return true; })()`);
    await page.waitFor(`!!document.querySelector('#refresh-note') && !!document.querySelector('#upload-panel') && document.querySelectorAll('#toast-root .toast').length >= 3`);
    await sleep(350); // the toasts' 200 ms rise
    const rects = await page.eval(`(() => { const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const one = (s) => { const e = document.querySelector(s); return e ? r(e) : null; };
      return { save: one('#level-save [data-act=level-save]'), undo: one('#level-save [data-act=level-undo]'), bar: one('#level-save'), refresh: one('#refresh-note'), strip: one('#test-strip'), upload: one('#upload-panel'), title: one('.top-title h1'), dtitle: one('#drawer-title'),
        toasts: [...document.querySelectorAll('#toast-root .toast')].map(r), rootBottom: document.querySelector('#toast-root').getBoundingClientRect().bottom, vw: innerWidth, vh: innerHeight }; })()`);
    const hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
    for (const k of ['save', 'undo', 'bar', 'refresh', 'strip', 'upload', 'title', 'dtitle']) assert.ok(rects[k], `${k} is on the page`);
    assert.ok(rects.dtitle.b > rects.dtitle.t && rects.dtitle.t >= rects.strip.b, 'the drawer title (the title a phone user sees) is visible below the strip');
    assert.ok(rects.toasts.length >= 3, 'two toasts and the Refresh note');
    for (const who of ['save', 'undo']) {
      const a = rects[who];
      assert.ok(a.l >= 0 && a.r <= rects.vw && a.b <= rects.vh && a.t >= 0, `${who} is fully on the screen ${J(a)}`);
      for (const [k, b] of [['refresh', rects.refresh], ['strip', rects.strip], ['upload', rects.upload], ['title', rects.title], ['drawer title', rects.dtitle], ...rects.toasts.map((t, i) => ['toast ' + i, t])]) assert.equal(hit(a, b), false, `${who} overlaps ${k}: ${J(a)} vs ${J(b)}`);
    }
    for (const t of rects.toasts) for (const [k, b] of [['bar', rects.bar], ['upload', rects.upload], ['strip', rects.strip], ['title', rects.title], ['drawer title', rects.dtitle]]) assert.equal(hit(t, b), false, `a toast overlaps ${k}: ${J(t)} vs ${J(b)}`);
    assert.equal(hit(rects.upload, rects.bar), false, 'the upload panel is clear of the bar');
    assert.ok(rects.upload.b <= rects.bar.t + 0.5, 'the upload panel sits above the bar');
    assert.ok(rects.strip.t === 0 && rects.strip.b <= 25, 'the strip stays at the very top');
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll');
    // the bar is gone again: the toasts come back down
    await page.click('#level-save [data-act=level-undo]');
    await page.waitFor(`!document.querySelector('#level-save')`);
    await sleep(100);
    const low = await page.eval(`document.querySelector('#toast-root').getBoundingClientRect().bottom`);
    assert.ok(low > rects.rootBottom + 20, `the toasts come back down once the bar is hidden (${rects.rootBottom} -> ${low})`);
    assert.equal(await noHorizontalScroll(page), true);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

// ------------------------------------------------------------------------------------------------ C2 (Task A7): who sees Verify and Return
// Verify and Return are for the lead of the department, the coordinator and the CEO (and in a department with no lead, ruling R4: the
// coordinator and CEO). A member never sees them, on their own submission or anyone else's; a lead sees them only in their own department.
test('Verify and Return: never for a member, only for the department lead (and the coordinator and CEO) in their own department', { timeout: 240000 }, async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin'), dlead = await as(d, 'dlead'), slead = await as(d, 'slead'), smem = await as(d, 'smem'), sales = await as(d, 'sales');
    const smile = await projectId(admin, SMILE), nile = await projectId(admin, NILE);
    const salesDept = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.key === 'sales').id;
    const salesP = (await createProject(admin, { name: 'Verify sales project', department_id: salesDept })).json.id; assert.ok(salesP);
    const submit = async (c, pid, name) => { assert.ok([200, 409].includes((await c.req('POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: c.name })).status)); const r = await c.req('POST', `/api/projects/${pid}/submissions`, { name, details: 'x', signature: SIG, signature_name: c.name }); assert.equal(r.status, 200, r.text); };
    await submit(dlead, smile, 'Lead item'); await submit(smem, nile, 'Site member item'); await submit(sales, salesP, 'Sales item');
    // every row of the Checklist: its name, whether it waits for checking, and which of the two buttons it has
    const rows = (page) => page.eval(`[...document.querySelectorAll('.drawer .cl-item')].map((c) => ({ name: c.querySelector('.name').textContent.trim(), waiting: /awaiting verification/.test(c.textContent), verify: !!c.querySelector('[data-act=verify]'), ret: !!c.querySelector('[data-act=return]') }))`);
    const buttons = (page) => count(page, '[data-act=verify], [data-act=return]');
    // Note: these 'no drawer' checks cannot fail on a client mutation (the drawer never opens); the protection for another department's project is the API 403 in tests/api/verify-visibility.test.mjs.
    const noDrawer = async (page, pid, why) => { // another department's project does not open at all, and no button is anywhere on the page
      await page.eval(`location.hash = '#/project/${pid}/tasks'`); await sleep(1200); await page.settle();
      assert.equal(await count(page, '.drawer'), 0, `${why}: the drawer does not open`); assert.equal(await buttons(page), 0, `${why}: no Verify or Return on the page`);
    };

    // a member: the Design member has a submission of their own waiting and the lead's is waiting too; neither has a button
    const mem = await openApp(d, 'dmem');
    await openDrawer(mem, smile, 'tasks');
    let r = await rows(mem);
    assert.ok(r.filter((x) => x.waiting).length >= 2, 'their own item and the lead\'s item are both waiting: ' + JSON.stringify(r));
    assert.ok(r.find((x) => x.name === 'Lead item').waiting && r.find((x) => x.name === '3D Model').waiting);
    assert.ok(r.every((x) => !x.verify && !x.ret), 'a member sees neither Verify nor Return on any row: ' + JSON.stringify(r));
    assert.equal(await buttons(mem), 0);
    await noDrawer(mem, nile, 'Design member on a Site project');

    // the Design lead: both buttons on a member's item, Return only on their own; nothing at all on another department's project
    const lead = await openApp(d, 'dlead');
    await openDrawer(lead, smile, 'tasks');
    r = await rows(lead);
    const three = r.find((x) => x.name === '3D Model'), own = r.find((x) => x.name === 'Lead item');
    assert.deepEqual([three.waiting, three.verify, three.ret], [true, true, true], 'the lead checks a member\'s item');
    assert.deepEqual([own.waiting, own.verify, own.ret], [true, false, true], 'no Verify on the lead\'s own item');
    assert.ok(r.every((x) => x.waiting === (x.verify || x.ret) || !x.waiting), 'every waiting row has a button; rows not waiting have none');
    assert.ok(r.filter((x) => !x.waiting).every((x) => !x.verify && !x.ret), 'rows that are not waiting have no button');
    await noDrawer(lead, nile, 'Design lead on a Site project');

    // the Site people: the Site lead checks in Site; the Site member does not; neither sees Design's buttons
    const sl = await openApp(d, 'slead');
    await openDrawer(sl, nile, 'tasks');
    r = await rows(sl);
    const sm = r.find((x) => x.name === 'Site member item');
    assert.deepEqual([sm.waiting, sm.verify, sm.ret], [true, true, true], 'the Site lead checks in their own department');
    await noDrawer(sl, smile, 'Site lead on a Design project');
    const sme = await openApp(d, 'smem');
    await openDrawer(sme, nile, 'tasks');
    r = await rows(sme);
    assert.ok(r.find((x) => x.name === 'Site member item').waiting && r.every((x) => !x.verify && !x.ret), 'the Site member sees no button, not even on their own item');

    // R4: Sales has no lead. Its member sees nothing; the coordinator and CEO see both buttons
    const sal = await openApp(d, 'sales');
    await openDrawer(sal, salesP, 'tasks');
    r = await rows(sal);
    assert.ok(r.find((x) => x.name === 'Sales item').waiting && r.every((x) => !x.verify && !x.ret), 'the member of a department with no lead sees no button');
    const adm = await openApp(d, 'admin');
    await openDrawer(adm, salesP, 'tasks');
    r = await rows(adm);
    const si = r.find((x) => x.name === 'Sales item');
    assert.deepEqual([si.waiting, si.verify, si.ret], [true, true, true], 'the coordinator checks where there is no lead (R4)');
    await openDrawer(adm, nile, 'tasks');
    assert.ok((await rows(adm)).some((x) => x.verify && x.ret), 'and in every other department');
    const ceo = await openApp(d, 'ceo');
    await openDrawer(ceo, salesP, 'tasks');
    assert.deepEqual((await rows(ceo)).filter((x) => x.waiting).map((x) => [x.verify, x.ret]), [[true, true]], 'the CEO too');
    const OTHER_DEPT = /^Failed to load resource: the server responded with a status of 403 \(Forbidden\) \(http:\/\/127\.0\.0\.1:\d+\/api\/projects\/\d+\)$/; // the other department's project a lead or member tried to open on purpose
    for (const p of [mem, lead, sl, sme, sal, adm, ceo]) assert.deepEqual(clean(p).filter((e) => !OTHER_DEPT.test(e)), []);
  } finally { await d.stop(); }
});