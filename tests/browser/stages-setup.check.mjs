// Installation 1.6 Task 1 (Site spec 5.3; pre-flight ruling F9): "Set up stages" on the Levels tab of a project with no levels. The coordinator
// picks a template and a start date, sees the suggested stages, and Save stages sends one PUT …/stages.
// Run: node --test --test-concurrency=1 tests/browser/stages-setup.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const SITE = 2;
let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const visiblePrimaries = (page, scope) => page.eval(`[...document.querySelectorAll(${JSON.stringify(scope + ' .btn.primary')})].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent.trim())`);

test('set up stages from a template at 390 px', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Stages browser clinic', doctor: 'Dr. Stage', department_id: SITE });
    assert.equal(made.status, 200, made.text);
    const id = made.json.id;
    const page = await edge.newPage({ width: 390, height: 844, mobile: true });
    await page.goto(d.base + '/'); await signIn(page, d, 'admin');
    await page.eval(`location.hash = '#/project/${id}/levels'`);
    await page.waitFor(`!!document.querySelector('.drawer [data-act=stagesSetup]')`, 8000);
    // ruling F9: one gold button, Set up stages; Add level is there but quiet
    assert.deepEqual(await visiblePrimaries(page, '.drawer'), ['Set up stages']);
    assert.equal(await page.eval(`!!document.querySelector('.drawer [data-act=add-level]:not(.primary)')`), true, 'Add level is a quiet button');
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll on the empty tab at 390');
    await page.click('.drawer [data-act=stagesSetup]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=stagesSetup] select[name=template_id] option[value]:not([value=""])')`, 8000);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('#modal-root select[name=template_id] option')].filter((o) => o.value).map((o) => o.textContent.trim())`), ['Standard clinic fit-out', 'Short job (4 stages)']);
    assert.deepEqual(await visiblePrimaries(page, '#modal-root'), ['Save stages']);
    // review M6: while the newest preview is on its way, Save stages is off (the preview answer is held back 800 ms here)
    await page.eval(`(() => { const f = window.fetch; window.fetch = async (u, o) => { if (/\\/stages\\/preview$/.test(String(u))) await new Promise((r) => setTimeout(r, 800)); return f.call(window, u, o); }; })()`);
    await page.eval(`(() => { const f = document.querySelector('#modal-root form[data-form=stagesSetup]'); const s = f.querySelector('select[name=template_id]');
      s.value = [...s.options].find((o) => o.textContent.trim() === 'Short job (4 stages)').value; s.dispatchEvent(new Event('change', { bubbles: true }));
      const dt = f.querySelector('input[name=start_date]'); dt.value = '2026-10-15'; dt.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert.equal(await page.eval(`document.querySelector('#modal-root form[data-form=stagesSetup] [type=submit]').disabled`), true, 'Save is off while the preview loads');
    await page.waitFor(`document.querySelectorAll('#modal-root [data-stage-row]').length === 4`, 8000);
    assert.equal(await page.eval(`document.querySelector('#modal-root form[data-form=stagesSetup] [type=submit]').disabled`), false, 'Save is on once it has arrived');
    const rows = await page.eval(`[...document.querySelectorAll('#modal-root [data-stage-row]')].map((r) => [r.querySelector('[name=stage_name]').value, r.querySelector('[name=stage_start]').value, r.querySelector('[name=stage_end]').value])`);
    assert.deepEqual(rows, [['Survey', '2026-10-15', '2026-10-17'], ['Demolition', '2026-10-18', '2026-10-21'], ['MEP rough-in', '2026-10-22', '2026-10-29'], ['Finishing', '2026-10-31', '2026-11-07']]);
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll with the preview open at 390');
    // a name can be changed before saving
    await page.type('#modal-root [data-stage-row]:first-of-type [name=stage_name]', 'Survey and handover');
    const before = page.requests.length;
    await page.click('#modal-root form[data-form=stagesSetup] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form[data-form=stagesSetup]')`, 8000);
    await page.waitFor(`document.querySelectorAll('.drawer .level').length === 4`, 8000);
    assert.equal(page.requests.slice(before).filter((r) => r.method === 'PUT' && /\/api\/projects\/\d+\/stages$/.test(r.url)).length, 1, 'one PUT');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.drawer .level h3')].map((h) => h.textContent.trim())`), ['Survey and handover', 'Demolition', 'MEP rough-in', 'Finishing']);
    const saved = withDb(d.dataDir, (db) => db.prepare('SELECT name, start_date, end_date, template_item_id FROM levels WHERE project_id=? ORDER BY sort').all(id));
    assert.equal(saved.length, 4); assert.ok(saved.every((l) => l.template_item_id > 0));
    assert.deepEqual(saved.map((l) => l.end_date), ['2026-10-17', '2026-10-21', '2026-10-29', '2026-11-07']);
    // with levels, Set up stages is gone and Add level is the tab's main button again (1.2)
    assert.equal(await page.eval(`!!document.querySelector('.drawer [data-act=stagesSetup]')`), false);
    assert.deepEqual(await visiblePrimaries(page, '.drawer'), ['Add level']);
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll at 390');
    await page.setViewport(1440, 900, false);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await noHorizontalScroll(page), true, 'no sideways scroll at 1440');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('review I-3: a department without stage templates (Installation) keeps 1.2\'s gold Add level and no Set up stages', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const inst = withDb(d.dataDir, (db) => db.prepare("SELECT id FROM departments WHERE key='installation'").get().id);
    const id = (await createProject(admin, { name: 'Installation no templates', department_id: inst })).json.id;
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/'); await signIn(page, d, 'admin');
    await page.eval(`location.hash = '#/project/${id}/levels'`);
    await page.waitFor(`!!document.querySelector('.drawer [data-act=add-level]')`, 8000);
    assert.equal(await page.eval(`!!document.querySelector('[data-act=stagesSetup]')`), false);
    assert.deepEqual(await visiblePrimaries(page, '.drawer'), ['Add level']);
    assert.deepEqual(clean(page), []);
  } finally { await d.stop(); }
});

test('a department member sees no Set up stages; a lead neither (coordinator and CEO only in 1.6)', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const id = (await createProject(admin, { name: 'Stages member view', department_id: SITE })).json.id;
    for (const who of ['slead', 'smem']) {
      const page = await edge.newPage({ width: 1440, height: 900 });
      await page.goto(d.base + '/'); await signIn(page, d, who);
      await page.eval(`location.hash = '#/project/${id}/levels'`);
      await page.waitFor(`!!document.querySelector('.drawer .empty')`, 8000);
      assert.equal(await page.eval(`!!document.querySelector('[data-act=stagesSetup]')`), false, `${who}: no Set up stages`);
      assert.deepEqual(clean(page), []);
      await page.close();
    }
  } finally { await d.stop(); }
});
