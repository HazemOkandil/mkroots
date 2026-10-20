// Installation 1.6 screens (Task 4 first; later tasks add their screens here): where people land once the tools are switched on, and the
// Installation renderer that never asks for the department workspace (spec 3.6, 14.3 Landing, 14.5).
// Run: node --test --test-concurrency=1 tests/browser/inst-screens.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { turnOnInst } from '../helpers/inst.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/; // the sign-in page's own check
const errors = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
let edge, demo, admin, INST, REC;

const open = async (who, size = { width: 1440, height: 900 }) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
// the tab labels without their counts
const tabs = (page) => page.eval(`[...document.querySelectorAll('#app .tabs:not(.sub) .tab')].map((t) => (t.firstChild?.textContent || '').trim())`);

before(async () => {
  edge = await launchEdge(); demo = await startDemo({ env: { DENTFLOW_QA: '1' } });
  admin = await as(demo, 'admin');
  const deps = (await admin.req('GET', '/api/me')).json.all_departments;
  INST = deps.find((d) => d.key === 'installation').id; REC = deps.find((d) => d.key === 'reception').id;
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test("landing: Installation lands on Jobs once switched on; Reception's first tab is unchanged with Service calls on", { timeout: 120000 }, async () => {
  // before: every tool off, nothing of Installation anywhere
  for (const [who, hash] of [['ilead', `#/dept/${INST}/projects`], ['rec', `#/dept/${REC}/log`]]) {
    const page = await open(who);
    try {
      assert.equal(await page.eval('location.hash'), hash, `${who} lands on ${hash} while the tools are off`);
      const t = await tabs(page);
      assert.ok(!t.some((x) => /^(Jobs|Clinics & devices|Service calls)/.test(x)), `${who}: no Installation tab (${t.join(', ')})`);
      assert.deepEqual(errors(page), []);
    } finally { await page.close(); }
  }
  await turnOnInst(admin, { intake: ['reception'] });
  let page = await open('ilead');
  try {
    assert.equal(await page.eval('location.hash'), `#/dept/${INST}/inst_jobs`, 'Mona lands on Jobs');
    await page.waitFor(`!!document.querySelector('#app .inst-page')`);
    const t = await tabs(page);
    assert.deepEqual(t.slice(0, 3), ['Jobs', 'Clinics & devices', 'Projects'], t.join(', '));
    assert.equal(await page.eval(`document.querySelector('#app .tabs .tab.active')?.firstChild?.textContent.trim()`), 'Jobs');
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
  page = await open('rec');
  try {
    assert.equal(await page.eval('location.hash'), `#/dept/${REC}/log`, 'Rania still lands on Calls & visits');
    const t = await tabs(page);
    assert.deepEqual(t.slice(0, 2), ['Calls & visits', 'Service calls'], t.join(', '));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
});

test('the Jobs tab never calls the department workspace', { timeout: 120000 }, async () => {
  const page = await open('ilead');
  try {
    await page.waitFor(`!!document.querySelector('#app .inst-page')`);
    // from another tab (which does load the workspace) back to Jobs, Clinics & devices: neither asks for /workspace
    await page.eval(`location.hash = '#/dept/${INST}/projects'`);
    await page.waitFor(`!!document.querySelector('#app .grid, #app .empty') && !document.querySelector('#app .inst-page')`);
    await page.settle();
    page.requests.length = 0;
    await page.eval(`location.hash = '#/dept/${INST}/inst_jobs'`);
    await page.waitFor(`document.querySelector('#app .inst-page')?.dataset.tab === 'inst_jobs'`);
    await page.eval(`location.hash = '#/dept/${INST}/inst_register'`);
    await page.waitFor(`document.querySelector('#app .inst-page')?.dataset.tab === 'inst_register'`);
    await page.settle();
    const urls = page.requests.map((r) => new URL(r.url).pathname);
    assert.ok(urls.includes('/api/inst/home'), urls.join(', '));
    assert.deepEqual(urls.filter((u) => u.endsWith('/workspace')), [], urls.join(', '));
    assert.deepEqual(errors(page), []);
  } finally { await page.close(); }
  // Reception's Service calls tab: the same renderer, no workspace either
  const rp = await open('rec');
  try {
    rp.requests.length = 0;
    await rp.eval(`location.hash = '#/dept/${REC}/inst_intake'`);
    await rp.waitFor(`document.querySelector('#app .inst-page')?.dataset.tab === 'inst_intake'`);
    await rp.settle();
    assert.deepEqual(rp.requests.map((r) => new URL(r.url).pathname).filter((u) => u.endsWith('/workspace')), []);
    assert.deepEqual(errors(rp), []);
  } finally { await rp.close(); }
});
