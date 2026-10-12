// Task 13 browser checks: A6, A14, U3, U4, U5, U7, U11, U13, U14. Every check asserts real DOM state (text, attributes, positions, requests).
// Run: node --test --test-concurrency=1 tests/browser/drawer-fixes.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const DESIGN = 1;
const SMILE = 'Smile Clinic #204';
const CARD_LINE = '1 of 4 checklist items verified · 1 waiting for verification';
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);

async function projectId(client, name) {
  const r = await client.req('GET', '/api/overview');
  assert.equal(r.status, 200, r.text);
  const p = r.json.projects.find((x) => x.name === name);
  assert.ok(p, `project ${name} is in the overview`);
  return p.id;
}
async function openDrawer(page, id, tab = '') {
  await page.eval(`location.hash = '#/project/${id}${tab ? '/' + tab : ''}'`);
  await page.waitFor(`!!document.querySelector('.drawer .drawer-body') && document.querySelector('.drawer-head h1')`);
  await page.waitFor(`!!document.querySelector('.drawer-head .tab.active')`);
}
async function newPage(size = {}) { return edge.newPage({ width: 1440, height: 900, ...size }); }

// ---------------------------------------------------------------------------------------------------------------- A6
test('A6: an archived project shows an Archived banner and offers no Sign, Submit or phase stepper', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const id = await projectId(admin, SMILE);
    assert.equal((await admin.req('PATCH', `/api/projects/${id}`, { archived: 1 })).status, 200);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await openDrawer(page, id);
    await page.waitFor(`!!document.querySelector('.archived-banner')`);
    assert.equal(await text(page, '.archived-banner'), 'Archived');
    assert.equal(await page.eval(`document.querySelector('.archived-banner').getAttribute('role')`), 'status');
    assert.equal(await count(page, '[data-act=sign]'), 0, 'Overview: no Sign button');
    assert.equal(await count(page, '[data-act=submit-task]'), 0, 'Overview: no Submit button');
    assert.equal(await count(page, '.stepper'), 0, 'no phase stepper');
    await openDrawer(page, id, 'tasks');
    assert.equal(await count(page, '[data-act=submit-task]'), 0, 'Checklist tab: no Submit or Add another submission');
    assert.equal(await count(page, '[data-act=sign]'), 0);
    assert.equal(await count(page, '.stepper'), 0);
    assert.equal(await text(page, '.archived-banner'), 'Archived', 'the banner stays on every tab');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// -------------------------------------------------------------------------------------- A14, U4, U5, U7, U11, U13
test('drawer: A14 escalate list, U4 wording, U5 stepper, U7 tabs, U11 signature message, U13 typo', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const smile = await projectId(admin, SMILE);
    // a Sales project with one verified submission and no checklist items
    const sales = (await createProject(admin, { name: 'Sales Task13 project', doctor: 'Dr. S', department_id: 5 }));
    assert.equal(sales.status, 200, sales.text);
    const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
    const sub = await admin.req('POST', `/api/projects/${sales.json.id}/submissions`, { name: 'Price list', signature: SIG, signature_name: admin.name });
    assert.equal(sub.status, 200, sub.text);
    assert.equal((await (await as(d, 'ceo')).req('POST', `/api/submissions/${sub.json.id}/verify`, { note: 'ok' })).status, 200);

    const lead = await newPage();
    await lead.goto(d.base + '/');
    await signIn(lead, d, 'dlead');

    // ---- U4: the card, the drawer and the tab badge say the same thing
    await lead.eval(`location.hash = '#/dept/${DESIGN}/projects'`);
    await lead.waitFor(`[...document.querySelectorAll('.card')].some((c) => c.textContent.includes(${JSON.stringify(SMILE)}))`);
    const card = await lead.eval(`[...document.querySelectorAll('.card')].find((c) => c.textContent.includes(${JSON.stringify(SMILE)})).textContent.replace(/\\s+/g, ' ')`);
    assert.ok(card.includes(CARD_LINE), `card says "${CARD_LINE}" (got: ${card})`);
    await openDrawer(lead, smile);
    assert.equal(await text(lead, '.drawer-head .progress-text'), CARD_LINE, 'drawer progress line');
    // Task 17: the badge shows a short count; the same words are its accessible text and its tooltip
    assert.equal(await text(lead, '.drawer-head .tab[href$="/tasks"] .count .sr-only'), CARD_LINE, 'the Checklist tab carries the same words in its badge');
    assert.equal(await lead.eval(`document.querySelector('.drawer-head .tab[href$="/tasks"] .count').getAttribute('title')`), CARD_LINE);
    assert.equal(await text(lead, '.drawer-head .tab[href$="/tasks"] .count [aria-hidden=true]'), '1/4', 'the visible badge is the short count');
    await openDrawer(lead, smile, 'tasks');
    assert.ok((await text(lead, '.drawer-body')).includes(CARD_LINE), 'Checklist tab body uses the same line');
    // Delivered warns, lists the unverified checklist items, and keeps the Marketing note
    await lead.click('.step[data-phase=delivered]');
    await lead.waitFor(`!!document.querySelector('.modal')`);
    const lead1 = await text(lead, '.modal .lead');
    assert.ok(lead1.includes('These checklist items are not verified yet: 3D Model, Mood Board, MEP Submission.'), lead1);
    assert.ok(lead1.includes('Marketing is notified'), 'the Marketing note stays: ' + lead1);
    await lead.click('[data-act=modal-close]');
    await lead.waitFor(`!document.querySelector('.modal')`);

    // ---- A14: the escalate list leaves out the project's own department
    await openDrawer(lead, smile, 'problems');
    await lead.click('.drawer [data-act=new-problem]');
    await lead.waitFor(`!!document.querySelector('.modal select[name=escalated_to_department_id]')`);
    const opts = await lead.eval(`[...document.querySelectorAll('.modal select[name=escalated_to_department_id] option')].map((o) => o.value)`);
    assert.ok(opts.length >= 3, 'the list still offers other departments: ' + JSON.stringify(opts));
    assert.ok(opts.includes('') , 'the "No" choice stays');
    assert.ok(!opts.includes(String(DESIGN)), 'Design is not offered as an escalation target: ' + JSON.stringify(opts));
    await lead.click('[data-act=modal-close]');

    // ---- U4: a department without checklist items counts verified submissions
    await lead.close();
    const sp = await newPage();
    await sp.goto(d.base + '/');
    await signIn(sp, d, 'sales');
    await sp.eval(`location.hash = '#/dept/5/projects'`);
    await sp.waitFor(`[...document.querySelectorAll('.card')].some((c) => c.textContent.includes('Sales Task13 project'))`);
    const salesCard = await sp.eval(`[...document.querySelectorAll('.card')].find((c) => c.textContent.includes('Sales Task13 project')).textContent.replace(/\\s+/g, ' ')`);
    assert.match(salesCard, /\b1 verified submission\b(?!s)/, salesCard);
    assert.ok(!/checklist items/.test(salesCard), 'no checklist wording without checklist items: ' + salesCard);
    await openDrawer(sp, sales.json.id);
    assert.equal(await text(sp, '.drawer-head .progress-text'), '1 verified submission');
    assert.match(await text(sp, '.drawer-head .tab[href$="/tasks"] .count .sr-only'), /^\d+ verified submissions?$/);
    assert.match(await text(sp, '.drawer-head .tab[href$="/tasks"] .count [aria-hidden=true]'), /^\d+$/);
    await sp.close();

    // ---- U5: a member cannot change Delivered or the current step, and the current step sends nothing
    const mem = await newPage();
    await mem.goto(d.base + '/');
    await signIn(mem, d, 'dmem');
    await openDrawer(mem, smile);
    for (const phase of ['delivered', 'in_progress']) {
      const s = await mem.eval(`(() => { const e = document.querySelector('.step[data-phase=${phase}]'); return { aria: e.getAttribute('aria-disabled'), cursor: getComputedStyle(e).cursor }; })()`);
      assert.deepEqual(s, { aria: 'true', cursor: 'default' }, `${phase} step for a member`);
    }
    assert.equal(await mem.eval(`document.querySelectorAll('.step').length`), 4, 'every step is rendered');
    assert.equal(await mem.eval(`document.querySelector('.step[data-phase=review]').getAttribute('aria-disabled')`), null, 'Review stays changeable for a member');
    const before = mem.requests.length;
    await mem.click('.step[data-phase=in_progress]');
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(mem.requests.slice(before).filter((r) => r.method === 'PATCH').length, 0, 'clicking the current step sends no PATCH');
    await mem.click('.step[data-phase=delivered]');
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(mem.requests.slice(before).filter((r) => r.method === 'PATCH').length, 0, 'clicking Delivered as a member sends no PATCH');
    assert.equal(await count(mem, '.modal'), 0, 'and opens no confirm');

    // ---- U11: the signature message goes away as soon as the person starts again (C1: typing the name, no drawing pad)
    await mem.click('.drawer [data-act=sign]');
    await mem.waitFor(`!!document.querySelector('form[data-form=sign]')`);
    await mem.click('form[data-form=sign] [type=submit]');
    await mem.waitFor(`/sign/i.test(document.querySelector('form[data-form=sign] .form-error').textContent)`);
    await mem.type('form[data-form=sign] input[name=signature_name]', 'N');
    assert.equal(await mem.eval(`document.querySelector('form[data-form=sign] .form-error').textContent`), '', 'the signature message clears on the first letter');
    await mem.click('[data-act=modal-close]');
    await mem.close();

    // ---- U7 and U13 as the coordinator
    const adm = await newPage();
    await adm.goto(d.base + '/');
    await signIn(adm, d, 'admin');
    await openDrawer(adm, smile);
    const tabs = await adm.eval(`(() => { const t = document.querySelector('.drawer-head .tabs'), tr = t.getBoundingClientRect();
      return { n: t.querySelectorAll('.tab').length, labels: [...t.querySelectorAll('.tab')].map((x) => x.firstChild.textContent), wrap: getComputedStyle(t).flexWrap, overflow: t.scrollWidth > t.clientWidth + 1,
        outside: [...t.querySelectorAll('.tab')].filter((x) => x.getBoundingClientRect().right > tr.right + 1).map((x) => x.textContent) }; })()`);
    assert.ok(tabs.labels.includes('Finance'), 'the coordinator sees the Finance tab: ' + tabs.labels);
    assert.equal(tabs.wrap, 'wrap');
    assert.deepEqual(tabs.outside, [], 'no tab is pushed past the right edge');
    assert.equal(tabs.overflow, false, 'the strip does not scroll sideways at 1440');
    await adm.eval(`location.hash = '#/setup/tasks'`);
    await adm.waitFor(`!!document.querySelector('.shell .tabs .tab.active[href="#/setup/tasks"]') && /checklist items are what each department/i.test(document.body.innerText)`); // Task 29 reworded the help line
    const body = await adm.eval('document.body.innerText');
    assert.ok(body.includes('Mood Board') && !body.includes('Moat Board'), 'U13 wording');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ---------------------------------------------------------------------------------------------------------------- U3
test('U3: a new page opens at the top, and Back returns to where the list was', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const lead = await as(d, 'dlead');
    for (let i = 0; i < 40; i++) assert.equal((await createProject(lead, { name: `Scroll project ${i}`, doctor: 'Dr. Tall', department_id: DESIGN })).status, 200);
    for (let i = 0; i < 40; i++) assert.equal((await lead.upload(`/api/upload?kind=paper&title=Tall%20paper%20${i}&department=${DESIGN}`, `p${i}.pdf`, PDF)).status, 200);
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'dlead');
    await page.eval(`location.hash = '#/dept/${DESIGN}/projects'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length >= 40`);
    await page.eval('window.scrollTo(0, 800)');
    await page.waitFor('Math.round(scrollY) === 800');
    await page.eval(`location.hash = '#/dept/${DESIGN}/papers'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length === 0 && document.body.innerText.includes('Tall paper 5')`);
    assert.ok((await page.eval('document.documentElement.scrollHeight')) > 2000, 'the Papers page is tall enough for the check to mean something');
    assert.equal(await page.eval('Math.round(scrollY)'), 0, 'a different page opens at the top');
    await page.eval('history.back()');
    await page.waitFor(`document.querySelectorAll('.grid > .card').length >= 40`);
    await new Promise((r) => setTimeout(r, 300));
    const y = await page.eval('scrollY');
    assert.ok(Math.abs(y - 800) <= 5, `Back restores the old position (scrollY=${y})`);
    // following a link to a page that was visited before still starts at the top (only Back and Forward restore)
    await page.eval(`location.hash = '#/dept/${DESIGN}/papers'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length === 0 && document.body.innerText.includes('Tall paper 5')`);
    await page.eval('window.scrollTo(0, 500)');
    await page.waitFor('Math.round(scrollY) === 500');
    await page.eval(`location.hash = '#/dept/${DESIGN}/projects'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length >= 40`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await page.eval('Math.round(scrollY)'), 0, 'a link back to the list starts at the top, not at the old position');
    await page.eval(`location.hash = '#/dept/${DESIGN}/papers'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length === 0 && document.body.innerText.includes('Tall paper 5')`);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await page.eval('Math.round(scrollY)'), 0, 'a link to a page visited before starts at the top');
    await page.eval(`location.hash = '#/dept/${DESIGN}/projects'`);
    await page.waitFor(`document.querySelectorAll('.grid > .card').length >= 40`);
    // opening a project drawer from the list keeps the list where it was
    await page.eval('window.scrollTo(0, 600)');
    await page.eval(`document.querySelector('.grid > .card').click()`);
    await page.waitFor(`!!document.querySelector('.drawer .drawer-body')`);
    assert.ok(Math.abs((await page.eval('scrollY')) - 600) <= 5, 'the list stays put behind the drawer');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// --------------------------------------------------------------------------------------------------------------- U14
test('U14: the password screen does not poll for notifications', { timeout: 90000 }, async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const page = await newPage();
    await page.goto(d.base + '/');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await page.type('form[data-form=login] [name=email]', 'admin@dentflow.local');
    await page.type('form[data-form=login] [name=password]', 'admin1234');
    await page.click('form[data-form=login] [type=submit]');
    await page.waitFor(`!!document.querySelector('form[data-form=set-password]')`);
    const start = page.requests.length;
    await new Promise((r) => setTimeout(r, 32000));
    const polled = page.requests.slice(start).filter((r) => r.url.includes('/api/notifications'));
    assert.equal(polled.length, 0, 'no notification requests while the password screen is open: ' + JSON.stringify(polled));
    assert.equal(await count(page, 'form[data-form=set-password]'), 1);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
