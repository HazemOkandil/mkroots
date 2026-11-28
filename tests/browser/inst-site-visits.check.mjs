// Installation 1.6 Task 13 (spec 3.3, 5.18, Q14 a): what Site sees of the two site visits on its own project's Levels tab. The read-only tag on visit
// 1's first stage and on visit 2's stage; "Installation visit 1 not done yet" on the later stages and a "Save anyway?" before one goes from 0% to
// more (one PATCH, never refused); the Delivered confirmation's "Installation visit 2 not done yet"; the oversight-only "Installation visit 2: this
// stage" while the project shows "No stage matched". No gold button changes; no sideways scroll at 360 and 390 px.
// Run: node --test --test-concurrency=1 tests/browser/inst-site-visits.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { as, createProject } from '../helpers/client.mjs';
import { startInst, sql } from '../helpers/inst.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const J = JSON.stringify;
let edge, demo, admin, slead, SITE, STD, MEP_STD, MEP_SHORT;
const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json; };
const levels = (p) => sql(demo, (x) => x.prepare('SELECT * FROM levels WHERE project_id=? ORDER BY sort, id').all(p));
const open = async (size, who) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
async function drawer(page, id) {
  await page.eval(`location.hash = '#/project/${id}/levels'`);
  await page.waitFor(`!!document.querySelector('.drawer .drawer-body .level') || !!document.querySelector('.drawer .drawer-body .empty')`, 10000);
  await page.settle(); await new Promise((r) => setTimeout(r, 350));
}
const levelText = (page, name) => page.eval(`(() => { const l = [...document.querySelectorAll('.drawer .level')].find((x) => x.querySelector('h3').textContent.trim() === ${J(name)}); return l ? l.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
const gold = (page) => page.eval(`[...document.querySelectorAll('.drawer .btn.primary')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((b) => b.textContent.trim())`);
let seq = 0;
async function project({ stages } = {}) {
  const nm = `Tag check ${Date.now().toString(36)}${++seq}`;
  const p = ok(await createProject(slead, { name: nm, doctor: `Dr. ${nm}`, department_id: SITE })).id;
  if (stages) for (const s of stages) ok(await admin.req('POST', `/api/projects/${p}/levels`, { name: s }));
  else {
    const pv = ok(await admin.req('POST', `/api/projects/${p}/stages/preview`, { template_id: STD, start_date: '2026-11-01' })).stages;
    ok(await admin.req('PUT', `/api/projects/${p}/stages`, { stages: pv.map((s) => ({ name: s.name, start_date: s.start_date, end_date: s.end_date, template_item_id: s.template_item_id })) }));
  }
  ok(await slead.req('PATCH', `/api/projects/${p}`, { phase: 'in_progress' }));
  return p;
}

before(async () => {
  edge = await launchEdge(); demo = await startInst();
  admin = await as(demo, 'admin'); slead = await as(demo, 'slead');
  SITE = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='site'`).get().id);
  const templates = ok(await admin.req('GET', `/api/stage-templates?department=${SITE}`)).templates;
  const std = templates.find((t) => t.name === 'Standard clinic fit-out'), short = templates.find((t) => t.name === 'Short job (4 stages)');
  STD = std.id; MEP_STD = std.items.find((i) => /^MEP rough-in/.test(i.name)); MEP_SHORT = short.items.find((i) => /^MEP rough-in/.test(i.name));
  ok(await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: J({ 1: { on: true, label: 'Site handover survey', mode: 'check' },
    2: { on: true, label: 'Connections check', mode: 'install', items: [{ id: MEP_STD.id, name: MEP_STD.name }, { id: MEP_SHORT.id, name: MEP_SHORT.name }], names: [], none: [] } }) }));
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

for (const [label, size] of [['360x640', { width: 360, height: 640, mobile: true }], ['390x844', { width: 390, height: 844, mobile: true }]]) {
  test(`Site's Levels tab at ${label}: the tags, the warning on later stages, Save anyway (one PATCH) and the Delivered warning`, { timeout: 120000 }, async () => {
    const p = await project(), lv = levels(p), first = lv[0], demolition = lv[1], mep = lv.find((l) => /^MEP rough-in/.test(l.name));
    const page = await open(size, 'slead');
    try {
      await drawer(page, p);
      const goldBefore = await gold(page);
      assert.match(await levelText(page, first.name), /Installation visit 1 at site handover \(Site handover survey\) · Being planned/);
      assert.match(await levelText(page, mep.name), /Installation visit 2 after this stage \(Connections check\) · Not due yet/);
      assert.match(await levelText(page, demolition.name), /Installation visit 1 not done yet/);
      assert.doesNotMatch(await levelText(page, first.name), /not done yet/, 'visit 1\'s own stage carries no warning');
      assert.deepEqual(goldBefore, [], 'the tag adds no gold button (a Site lead has none on this tab)');
      assert.equal(await page.eval(`!!document.querySelector('[data-act=inst-visit2-stage]')`), false, 'Site never sees the per-project control');
      assert.equal(await noHorizontalScroll(page), true, `no sideways scroll at ${label}`);
      // a later stage from 0% to more: the question first, then one PATCH
      await page.eval(`(() => { const i = document.querySelector('input[data-level="${demolition.id}"]'); i.scrollIntoView({ block: 'center' }); i.value = 10; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.waitFor(`!!document.querySelector('#level-save')`, 5000);
      const before = page.requests.length;
      await page.click('#level-save [data-act=level-save]');
      await page.waitFor(`/Installation has not checked the device points yet\\. Save anyway\\?/.test(document.querySelector('#modal-root h2')?.textContent || '')`, 5000);
      assert.equal(page.requests.slice(before).filter((r) => r.method === 'PATCH').length, 0, 'nothing is sent before the answer');
      assert.equal(await noHorizontalScroll(page), true, 'the question fits');
      await page.eval(`(async () => { const b = document.querySelector('#confirm-ok'); b.click(); await new Promise((r) => setTimeout(r, 20)); b.click(); return true; })()`);
      await page.waitFor(`!document.querySelector('#modal-root h2')`, 8000);
      await page.waitFor(`!document.querySelector('#level-save')`, 8000);
      assert.equal(page.requests.slice(before).filter((r) => r.method === 'PATCH' && /\/api\/levels\/\d+$/.test(r.url)).length, 1, 'one PATCH, even with a double tap');
      assert.equal(levels(p)[1].progress, 10, 'saved: never blocked');
      // a stage already above 0% is not asked about again
      await drawer(page, p);
      await page.eval(`(() => { const i = document.querySelector('input[data-level="${demolition.id}"]'); i.value = 20; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await page.waitFor(`!!document.querySelector('#level-save')`, 5000);
      await page.click('#level-save [data-act=level-save]');
      await page.waitFor(`!document.querySelector('#level-save')`, 8000);
      assert.equal(await page.eval(`!!document.querySelector('#modal-root h2')`), false);
      assert.equal(levels(p)[1].progress, 20);
      // Delivered: the warning is there, the confirmation still marks it
      await drawer(page, p);
      await page.click('.drawer .stepper [data-phase=delivered]');
      await page.waitFor(`!!document.querySelector('#modal-root .lead')`, 5000);
      assert.match(await page.eval(`document.querySelector('#modal-root .lead').textContent`), /^Installation visit 2 not done yet\. /);
      await page.click('#modal-root [data-act=modal-close]');
      assert.deepEqual(errors(page), []);
    } finally { await page.close(); }
  });
}

test('oversight on a project whose stages match nothing: "Installation visit 2: this stage" picks one, and the tag moves there', { timeout: 120000 }, async () => {
  const p = await project({ stages: ['Survey', 'Walls and services', 'Finishing touches'] }), lv = levels(p);
  const page = await open({ width: 1440, height: 900 }, 'admin');
  try {
    await drawer(page, p);
    assert.deepEqual(await gold(page), ['Add level'], 'the gold stays the tab\'s own');
    assert.equal(await page.eval(`document.querySelectorAll('[data-act=inst-visit2-stage]').length`), 3);
    await page.click(`[data-act=inst-visit2-stage][data-id="${lv[1].id}"]`);
    await page.waitFor(`/Installation visit 2 after this stage/.test([...document.querySelectorAll('.drawer .level')][1]?.textContent || '')`, 8000);
    assert.equal(sql(demo, (x) => x.prepare('SELECT visit2_level_id FROM inst_project_links WHERE project_id=?').get(p).visit2_level_id), lv[1].id);
    assert.equal(await page.eval(`document.querySelectorAll('[data-act=inst-visit2-stage]').length`), 2, 'not on the stage it already follows');
    assert.equal(await noHorizontalScroll(page), true);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('a project of a department without site visits asks for no tag', { timeout: 120000 }, async () => {
  const inst = sql(demo, (x) => x.prepare(`SELECT id FROM departments WHERE key='installation'`).get().id);
  const p = ok(await createProject(admin, { name: `No tag ${Date.now().toString(36)}`, department_id: inst })).id;
  ok(await admin.req('POST', `/api/projects/${p}/levels`, { name: 'Chairs' }));
  const page = await open({ width: 1440, height: 900 }, 'admin');
  try {
    const before = page.requests.length;
    await drawer(page, p);
    assert.equal(page.requests.slice(before).filter((r) => /\/api\/inst\/project-tags/.test(r.url)).length, 0);
    assert.equal(await page.eval(`!!document.querySelector('.inst-tag')`), false);
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});
