// Task 35 fix round (I3): the coordinator and CEO show archived projects, open one and restore it; leads and members see no Restore.
// Run: node --test --test-concurrency=1 tests/browser/archive-restore.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SMILE = 'Smile Clinic #204';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
const SIGNED_OUT_ME = /status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const gridNames = (page) => page.eval(`[...document.querySelectorAll('#app .grid > .card h3')].map((h) => h.textContent.trim())`);
async function open(d, who) { const p = await edge.newPage({ width: 1440, height: 900, reducedMotion: true }); await p.goto(d.base + '/'); await signIn(p, d, who); await p.settle(); return p; }
async function goHash(page, hash, ready) { await page.eval(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(ready, 10000); await page.settle(); await sleep(250); }
// solid gold = the --gold token (#C9A46C, rgb 201,164,108) as a background
const isGold = (page, sel) => page.eval(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).backgroundColor.replace(/\\s/g, '') === 'rgb(201,164,108)'`);

test('coordinator: Show archived lists the project, its drawer offers Restore (not gold), Edit offers Restore instead of Archive, and Restore brings it back', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const id = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === SMILE).id;
    assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { archived: 1 })).status, 200);
    const page = await open(d, 'admin');
    await goHash(page, '#/dept/1/projects', `!!document.querySelector('[data-act=toggle-archived]')`);
    assert.ok(!(await gridNames(page)).includes(SMILE), 'not in the live grid');
    assert.equal(await text(page, '[data-act=toggle-archived]'), 'Show archived (1)');
    assert.equal(await count(page, '.archived-list'), 0, 'hidden until asked for');
    assert.equal(await isGold(page, '[data-act=toggle-archived]'), false, 'the toggle is not gold');
    await page.click('[data-act=toggle-archived]');
    await page.waitFor(`!!document.querySelector('.archived-list')`);
    assert.equal(await text(page, '[data-act=toggle-archived]'), 'Hide archived (1)');
    assert.match(await text(page, '.archived-list'), /Smile Clinic #204/);
    await page.click('.archived-list .item');
    await page.waitFor(`!!document.querySelector('.drawer .archived-banner') && !!document.querySelector('.drawer [data-act=restore-project]')`, 10000);
    await sleep(350);
    assert.equal(await text(page, '.archived-banner'), 'Archived');
    assert.equal(await count(page, '.drawer .stepper'), 0, 'still no stepper while archived');
    assert.equal(await isGold(page, '.drawer [data-act=restore-project]'), false, 'Restore is a normal button, not gold');
    // Edit offers Restore instead of Archive on an archived project
    await page.click('.drawer [data-act=edit-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]')`);
    assert.equal(await count(page, '#modal-root [data-act=archive-project]'), 0, 'no Archive on an archived project');
    assert.equal(await count(page, '#modal-root [data-act=restore-project]'), 1, 'Restore is offered in Edit');
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root form')`);
    // Restore from the drawer, with a confirm
    await page.click('.drawer [data-act=restore-project]');
    await page.waitFor(`!!document.querySelector('#confirm-ok')`);
    assert.match(await text(page, '#modal-root h2'), /Restore this project\?/);
    await page.click('#confirm-ok');
    await page.waitFor(`!document.querySelector('.drawer .archived-banner') && !!document.querySelector('.drawer .stepper')`, 10000);
    assert.equal((await admin.req('GET', `/api/projects/${id}`)).json.project.archived, 0, 'live again on the server');
    assert.ok([...(await page.eval(`[...document.querySelectorAll('#toast-root .toast')].map((t) => t.textContent)`))].some((t) => /Project restored/.test(t)), 'toast says so');
    await goHash(page, '#/dept/1/projects', `!!document.querySelector('#app .grid')`);
    assert.ok((await gridNames(page)).includes(SMILE), 'back in the live grid');
    assert.equal(await count(page, '[data-act=toggle-archived]'), 0, 'no archived projects left, so no toggle');
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('a member and a lead see the Archived banner but no Restore, no Show archived, and a Restore attempt is refused', { timeout: 120000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const id = (await admin.req('GET', '/api/overview')).json.projects.find((x) => x.name === SMILE).id;
    assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { archived: 1 })).status, 200);
    for (const who of ['dmem', 'dlead']) {
      const page = await open(d, who);
      await goHash(page, '#/dept/1/projects', `!!document.querySelector('.shell h1')`);
      assert.equal(await count(page, '[data-act=toggle-archived]'), 0, `${who}: no Show archived`);
      await goHash(page, `#/project/${id}`, `!!document.querySelector('.drawer .archived-banner')`);
      assert.equal(await count(page, '[data-act=restore-project]'), 0, `${who}: no Restore in the drawer`);
      if (await count(page, '.drawer [data-act=edit-project]')) { // the lead may edit details, but gets no Archive or Restore
        await page.click('.drawer [data-act=edit-project]');
        await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-project]')`);
        assert.equal(await count(page, '#modal-root [data-act=restore-project], #modal-root [data-act=archive-project]'), 0, `${who}: no Restore or Archive in Edit`);
        await page.click('#modal-root [data-act=modal-close]');
      }
      assert.deepEqual(clean(page), []);
      await page.close();
      const r = await (await as(d, who)).req('PATCH', `/api/projects/${id}`, { archived: false });
      assert.equal(r.status, 403, `${who}: the server refuses a restore`);
    }
    assert.equal((await admin.req('GET', `/api/projects/${id}`)).json.project.archived, 1);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
