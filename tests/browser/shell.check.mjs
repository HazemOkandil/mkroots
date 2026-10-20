// Task 23 (spec 7.1, 7.2, 17.16; Review Focus 4): where each person lands, which tab a project opens on, red problem badges only,
// the one "access updated" message, no dead-end links, Delete set apart, 1280 px, the Team tab, the "New updates" note, and
// double-clicks that must send one request.
// Run: node --test --test-concurrency=1 tests/browser/shell.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const REFUSED_PROJECT = /^Failed to load resource: the server responded with a status of 400 \(Bad Request\) \(http:\/\/127\.0\.0\.1:\d+\/api\/projects\)$/; // the empty project name this check sends on purpose
const OTHER_DEPT_PROJECT = /^Failed to load resource: the server responded with a status of 403 \(Forbidden\) \(http:\/\/127\.0\.0\.1:\d+\/api\/projects\/\d+\)$/; // a Marketing person following a link to another department's project: the answer is the Marketing page
const FONTS = ['*fonts.googleapis.com*', '*fonts.gstatic.com*'];
const PDF = Buffer.from('%PDF-1.4\n%test\n');
const SITE_P = 5, DESIGN_P = 1; // --demo: projects 1..3 Design, 4 Installation, 5 Site
const ACCESS = 'Your access was updated by the coordinator';
const USER_PW = 'TestUser!2026b';
let edge, demo, admin;

const clean = (page, extra = []) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e) && !extra.some((x) => x.test(e)));
const open = async (who, size = { width: 1440, height: 900 }) => {
  const page = await edge.newPage(size); await page.block(FONTS); await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`); return page;
};
// every toast that appears, in order (a toast is gone after 4 s, so a spy is the only way to know none ever showed)
const spyToasts = (page) => page.eval(`(() => { window.__toasts = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { if (n.nodeType !== 1) continue;
  for (const t of (n.matches('.toast') ? [n] : n.querySelectorAll('.toast'))) window.__toasts.push(t.textContent.trim()); } }).observe(document.getElementById('toast-root'), { childList: true, subtree: true }); })()`);
const toasts = (page) => page.eval('window.__toasts');
const syncMe = (page) => page.eval(`import('/js/core.js').then((m) => m.syncMe())`);
// every request a page makes through fetch, with a delay on the ones that match (so a second click lands while the first is in flight)
const slowFetch = (page, pattern, ms = 300) => page.eval(`(() => { window.__calls = []; const f = window.fetch; window.fetch = async (u, o) => { const m = (o && o.method) || 'GET';
  if (m !== 'GET' && ${pattern}.test(String(u))) { window.__calls.push(m + ' ' + String(u)); await new Promise((r) => setTimeout(r, ${ms})); } return f.call(window, u, o); }; })()`);
const twoClicks = (page, selector, gap = 30) => page.eval(`(async () => { const el = document.querySelector(${JSON.stringify(selector)}); el.click(); await new Promise((r) => setTimeout(r, ${gap})); el.click(); return true; })()`);

before(async () => {
  edge = await launchEdge(); demo = await startDemo();
  admin = await as(demo, 'admin');
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test('landing: every role opens on its department main tool', { timeout: 240000 }, async () => {
  const me = (await admin.req('GET', '/api/me')).json;
  const firstDept = me.departments[0].id;
  const want = { admin: '#/overview', dlead: '#/dept/1/projects', smem: '#/dept/2/projects', ilead: '#/dept/3/projects', mkt: '#/dept/4/marketing', sales: '#/dept/5/projects', acc: '#/dept/6/accounting', rec: '#/dept/7/log' };
  for (const [who, hash] of Object.entries(want)) {
    const page = await open(who);
    try {
      assert.equal(await page.eval('location.hash'), hash, `${who} lands on ${hash}`);
      assert.equal(await page.eval(`document.querySelector('.rail .nav.active')?.getAttribute('href')`), hash.startsWith('#/dept') ? `#/dept/${hash.split('/')[2]}` : hash, `${who}: the rail marks the page`);
      assert.deepEqual(clean(page), [], `${who}: no console errors`);
    } finally { await page.close(); }
  }
  // the CEO: first department while the Overview is not allowed, the Overview once it is
  let page = await open('ceo');
  try { assert.equal(await page.eval('location.hash'), `#/dept/${firstDept}/projects`, 'ceo, Overview off'); } finally { await page.close(); }
  assert.equal((await admin.req('PATCH', '/api/settings', { ceo_overview: '1' })).status, 200);
  page = await open('ceo');
  try { assert.equal(await page.eval('location.hash'), '#/overview', 'ceo, Overview on'); } finally { await page.close(); }
  assert.equal((await admin.req('PATCH', '/api/settings', { ceo_overview: '0' })).status, 200);

  // Accounting opens on its Journal sub-tab; Marketing on Content
  page = await open('acc');
  try {
    await page.waitFor(`!!document.querySelector('.acc-nav .tab.active')`);
    assert.equal(await page.eval(`document.querySelector('.acc-nav .tab.active').dataset.sub`), 'journal');
    assert.equal(await page.eval(`document.querySelector('.tabs .tab.active')?.getAttribute('href')`), '#/dept/6/accounting');
  } finally { await page.close(); }
  page = await open('mkt');
  try { await page.waitFor(`document.querySelector('.tabs .tab.active')?.getAttribute('href') === '#/dept/4/marketing'`); } finally { await page.close(); }

  // Reception has no project to open: no project link anywhere on its landing page, rail and header included
  page = await open('rec');
  try {
    await page.settle();
    assert.equal(await page.eval(`document.querySelectorAll('#app a[href*="/project/"], #app a[href*="/mkt/"], #app [data-to*="/project/"]').length`), 0, 'rec: no project link');
    assert.equal(await page.eval(`!!document.querySelector('[data-act=new-project]')`), false);
  } finally { await page.close(); }

  // Marketing following a link to a Design project ends on the Marketing project page
  page = await open('mkt');
  try {
    await page.eval(`location.hash = '#/project/${DESIGN_P}'`);
    await page.waitFor(`location.hash === '#/mkt/${DESIGN_P}'`);
    await page.waitFor(`!!document.querySelector('#app h1') && !document.querySelector('#drawer-root').firstChild`);
    assert.deepEqual(clean(page, [OTHER_DEPT_PROJECT]), []);
  } finally { await page.close(); }
});

test('a department added later opens on its first tool, and its projects open on Levels', { timeout: 120000 }, async () => {
  const dep = (await admin.req('POST', '/api/departments', { name: 'Shell Lab' })).json.id; assert.ok(dep);
  assert.equal((await admin.req('PATCH', `/api/departments/${dep}`, { modules: ['levels', 'projects', 'tasks'] })).status, 200);
  const lead = await newUser(demo, admin, { role: 'lead', department_id: dep, email: 'shell.lab@dentflow.local' });
  const pid = (await createProject(admin, { name: 'Shell Lab project', department_id: dep })).json.id; assert.ok(pid);
  assert.equal((await admin.req('POST', `/api/projects/${pid}/levels`, { name: 'Stage one' })).status, 200);
  const page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.block(FONTS); await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await page.type('form[data-form=login] [name=email]', lead.email); await page.type('form[data-form=login] [name=password]', USER_PW);
    await page.click('form[data-form=login] [type=submit]');
    await page.waitFor(`!!document.querySelector('#app .shell')`);
    assert.equal(await page.eval('location.hash'), `#/dept/${dep}/projects`);
    await page.click('#app .card[data-to^="#/project/"]');
    await page.waitFor(`!!document.querySelector('#drawer-root .drawer .tab.active')`);
    assert.equal(await page.eval(`document.querySelector('#drawer-root .tab.active').getAttribute('href')`), `#/project/${pid}/levels`, 'opens on Levels');
    assert.equal(await page.eval(`document.querySelector('#drawer-root .tab.active').textContent.replace(/\\d+$/, '').trim()`), 'Levels');
    // a department without the Levels tool: Overview
    const mod = await page.eval(`import('/js/core.js').then((m) => [m.projectDefaultTab(${dep}), m.projectDefaultTab(1), m.LANDING_ORDER.slice(0, 3), m.firstTool(${dep}), m.firstTool(6), m.firstTool(4), m.firstTool(7)])`);
    assert.deepEqual(mod, ['levels', 'overview', ['accounting', 'marketing', 'inst_jobs'], 'projects', 'accounting', 'marketing', 'log']); // Installation 1.6: Jobs leads TAB_ORDER; off for everyone here, so nobody's landing changes
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('a project opens on Levels for Site and Installation (any width), Overview for Design and the coordinator', { timeout: 180000 }, async () => {
  for (const [who, size] of [['smem', { width: 1440, height: 900 }], ['smem', { width: 390, height: 844, mobile: true }], ['ilead', { width: 1440, height: 900 }], ['ilead', { width: 390, height: 844, mobile: true }]]) {
    const pid = who === 'smem' ? SITE_P : 4;
    const page = await open(who, size);
    try {
      await page.eval(`location.hash = '#/project/${pid}'`);
      await page.waitFor(`!!document.querySelector('#drawer-root .tab.active')`);
      const active = await page.eval(`document.querySelector('#drawer-root .tab.active').getAttribute('href')`);
      assert.equal(active, `#/project/${pid}/levels`, `${who} at ${size.width}`);
      assert.deepEqual(clean(page), [], `${who} at ${size.width}: no console errors`);
    } finally { await page.close(); }
  }
  for (const [who, pid] of [['dlead', DESIGN_P], ['admin', SITE_P]]) {
    const page = await open(who);
    try {
      await page.eval(`location.hash = '#/project/${pid}'`);
      await page.waitFor(`!!document.querySelector('#drawer-root .tab.active')`);
      assert.equal(await page.eval(`document.querySelector('#drawer-root .tab.active').getAttribute('href')`), `#/project/${pid}/overview`, who);
      // an address that names a tab is honoured, whoever opens it
      await page.eval(`location.hash = '#/project/${pid}/papers'`);
      await page.waitFor(`document.querySelector('#drawer-root .tab.active')?.getAttribute('href') === '#/project/${pid}/papers'`);
    } finally { await page.close(); }
  }
});

test('badges: only open problems, in red, never a project count', { timeout: 120000 }, async () => {
  assert.equal((await admin.req('POST', '/api/escalations', { project_id: SITE_P, title: 'Shell badge problem', urgency: 3 })).status, 200);
  assert.equal((await admin.req('POST', '/api/escalations', { project_id: SITE_P, title: 'Shell badge problem two', urgency: 3 })).status, 200); // the demo already has open problems in Site and Installation (plural)
  assert.equal((await admin.req('POST', '/api/escalations', { department_id: 5, title: 'Shell badge problem three', urgency: 3 })).status, 200); // exactly one in Sales (singular)
  const me = (await admin.req('GET', '/api/me')).json;
  const page = await open('admin');
  try {
    await page.waitFor(`document.querySelectorAll('.rail .nav[href^="#/dept/"]').length === ${me.departments.length}`);
    const rail = await page.eval(`[...document.querySelectorAll('.rail .nav[href^="#/dept/"]')].map((a) => { const c = a.querySelector('.count'); return { id: Number(a.getAttribute('href').split('/')[2]), count: c ? c.textContent.trim() : null, cls: c ? c.className : '', title: c ? c.title : '' }; })`);
    let withBadge = 0;
    for (const d of me.departments) {
      const row = rail.find((r) => r.id === d.id);
      if (!d.open_issues) { assert.equal(row.count, null, `${d.name}: no badge without open problems`); continue; }
      withBadge++;
      assert.ok(row.count !== null, `${d.name}: badge`);
      assert.ok(/\balert\b/.test(row.cls), `${d.name}: red`);
      assert.equal(row.title, `${d.open_issues} open ${d.open_issues === 1 ? 'problem' : 'problems'}`, `${d.name}: title "${row.title}"`);
      assert.ok(row.count.startsWith(String(d.open_issues)), `${d.name}: shows ${d.open_issues}`);
      assert.equal(row.count.replace(/\s*open problems?$/, ''), String(d.open_issues));
    }
    assert.ok(withBadge >= 3, 'Site, Installation and Sales have open problems');
    assert.ok(me.departments.some((d) => d.open_issues === 1) && me.departments.some((d) => d.open_issues > 1), 'both the singular and the plural title are covered');
    assert.ok(me.departments.some((d) => d.projects > 0 && !d.open_issues), 'a department with projects and no problem has no badge (checked above)');
    // the Overview carries the project counts instead
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`document.querySelectorAll('.dept-chip').length === ${me.departments.length}`);
    const chips = await page.eval(`[...document.querySelectorAll('.dept-chip .l')].map((l) => l.textContent)`);
    assert.ok(me.departments.every((d) => chips.some((c) => c.includes(`${d.projects} ${d.projects === 1 ? 'project' : 'projects'}`))));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('"Your access was updated" is for real access changes only', { timeout: 120000 }, async () => {
  // a new person: first sign-in with the temporary password, then their own password
  const made = await admin.req('POST', '/api/users', { name: 'Shell Newcomer', email: 'shell.new@dentflow.local', role: 'member', department_id: 1, password: 'TempUser!2026a' });
  assert.equal(made.status, 200);
  let page = await edge.newPage({ width: 1440, height: 900 });
  try {
    await page.block(FONTS); await page.goto(demo.base + '/'); await spyToasts(page);
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await page.type('form[data-form=login] [name=email]', 'shell.new@dentflow.local'); await page.type('form[data-form=login] [name=password]', 'TempUser!2026a');
    await page.click('form[data-form=login] [type=submit]');
    await page.waitFor(`!!document.querySelector('form[data-form=set-password]')`);
    await syncMe(page);
    await page.type('form[data-form=set-password] [name=next]', USER_PW); await page.type('form[data-form=set-password] [name=again]', USER_PW);
    await page.click('form[data-form=set-password] [type=submit]');
    await page.waitFor(`!!document.querySelector('#app .shell')`);
    await page.settle(); await syncMe(page); await syncMe(page); await page.settle();
    const seen = await toasts(page);
    assert.ok(seen.includes('Password saved'), 'the spy works: ' + JSON.stringify(seen));
    assert.ok(!seen.some((t) => t.includes('access was updated')), 'not on first sign-in or after choosing a password: ' + JSON.stringify(seen));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }

  // a change of name, phone or counts is not an access change
  const meSigOk = await (async () => { page = await open('dmem'); try {
    return await page.eval(`import('/js/core.js').then((m) => { const base = { user: { role: 'member', department_id: 1, sees_overview: false, active: 1, name: 'A', phone: '', unread: 1 }, departments: [{ id: 1, modules: ['projects', 'team'], open_issues: 0, projects: 3 }] };
      const other = { user: { ...base.user, name: 'B', phone: '1', active: 0 }, departments: [{ id: 1, modules: ['projects', 'team'], open_issues: 4, projects: 9 }] };
      const tool = { ...base, departments: [{ id: 1, modules: ['projects'] }] }, role = { ...base, user: { ...base.user, role: 'lead' } }, ov = { ...base, user: { ...base.user, sees_overview: true } }, dep = { ...base, user: { ...base.user, department_id: 2 } };
      return [m.meSig(base) === m.meSig(other), m.meSig(base) !== m.meSig(tool), m.meSig(base) !== m.meSig(role), m.meSig(base) !== m.meSig(ov), m.meSig(base) !== m.meSig(dep)]; })`);
  } finally { await page.close(); } })();
  assert.deepEqual(meSigOk, [true, true, true, true, true]);

  // switching off a tool of dmem's department shows the message once
  const mods = (await admin.req('GET', '/api/me')).json.all_departments.find((d) => d.id === 1).modules;
  page = await open('dmem');
  try {
    await spyToasts(page); await syncMe(page); await page.settle();
    assert.deepEqual((await toasts(page)).filter((t) => t === ACCESS), [], 'nothing changed yet, nothing said');
    assert.equal((await admin.req('PATCH', '/api/departments/1', { modules: mods.filter((m) => m !== 'papers' && m !== 'documents') })).status, 200); // C10: Papers shows while either tool is on
    await syncMe(page); await page.settle(); await syncMe(page); await page.settle();
    assert.deepEqual((await toasts(page)).filter((t) => t === ACCESS), [ACCESS], 'said once');
    assert.equal(await page.eval(`!!document.querySelector('.tabs .tab[href="#/dept/1/papers"]')`), false, 'the tab is gone');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); await admin.req('PATCH', '/api/departments/1', { modules: mods }); }
});

test('no dead ends: a request about another department\'s project names it in plain text; a notification to it has no address', { timeout: 120000 }, async () => {
  const dmemId = (await (await as(demo, 'dmem')).req('GET', '/api/me')).json.user.id;
  assert.equal((await admin.req('POST', '/api/requests', { from_department_id: 2, to_department_id: 1, project_id: SITE_P, title: 'Shell: from Site about Site project' })).status, 200);
  assert.equal((await admin.req('POST', '/api/requests', { from_department_id: 2, to_department_id: 1, project_id: DESIGN_P, title: 'Shell: from Site about Design project' })).status, 200);
  const siteName = (await admin.req('GET', `/api/projects/${SITE_P}`)).json.project.name;
  const designName = (await admin.req('GET', `/api/projects/${DESIGN_P}`)).json.project.name;
  withDb(demo.dataDir, (db) => {
    const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at) VALUES (?,?,?,?,?,?,?)`);
    st.run(dmemId, 'test', 'SHELL OTHER DEPT', '', `#/project/${SITE_P}`, 0, new Date(Date.now() + 2000).toISOString());
    st.run(dmemId, 'test', 'SHELL OWN DEPT', '', `#/project/${DESIGN_P}`, 0, new Date(Date.now() + 1000).toISOString());
  });
  const page = await open('dmem');
  try {
    await page.eval(`location.hash = '#/dept/1/requests'`);
    await page.waitFor(`[...document.querySelectorAll('#app .item .ttl')].some((t) => t.textContent.startsWith('Shell: from Site about'))`);
    const rows = await page.eval(`[...document.querySelectorAll('#app .item')].filter((r) => r.querySelector('.ttl')?.textContent.startsWith('Shell: from Site about')).map((r) => ({ title: r.querySelector('.ttl').textContent, text: r.textContent, links: r.querySelectorAll('a, [data-to]').length }))`);
    const other = rows.find((r) => r.title.endsWith('Site project')), own = rows.find((r) => r.title.endsWith('Design project'));
    assert.ok(other.text.includes(siteName), 'the name is still shown');
    assert.equal(other.links, 0, 'but there is no a and no data-to on that row');
    assert.equal(own.links, 1, 'a project of the person\'s own department stays a link');
    assert.ok(own.text.includes(designName));

    // the notification panel: the other department's item has no href, is still reachable by keyboard, and says why when used
    await page.click('.bell');
    await page.waitFor(`document.querySelectorAll('#notif-panel .notif').length > 0`);
    const items = await page.eval(`[...document.querySelectorAll('#notif-panel .notif')].map((n) => ({ t: n.querySelector('.t').textContent, href: n.getAttribute('href'), role: n.getAttribute('role'), tab: n.getAttribute('tabindex'), open: n.dataset.open }))`);
    const bad = items.find((i) => i.t === 'SHELL OTHER DEPT'), good = items.find((i) => i.t === 'SHELL OWN DEPT');
    assert.deepEqual(bad, { t: 'SHELL OTHER DEPT', href: null, role: 'link', tab: '0', open: '0' });
    assert.equal(good.href, `#/project/${DESIGN_P}`);
    assert.equal(good.open, '1');
    await page.eval(`document.querySelector('#notif-panel .notif[data-open="0"]').focus()`);
    await page.press('Enter');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('This project belongs to another department'))`);
    assert.equal(await page.eval('location.hash'), '#/dept/1/requests', 'stays where it is');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Delete is set apart from View and Download', { timeout: 120000 }, async () => {
  const lead = await as(demo, 'dlead');
  assert.equal((await lead.upload('/api/upload?kind=paper&title=Shell%20paper&department=1', 'shell.pdf', PDF)).status, 200);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/1/papers'`);
    await page.waitFor(`!!document.querySelector('[data-act=file-del]')`);
    const r = await page.eval(`(() => { const del = document.querySelector('[data-act=file-del]'), row = del.closest('.file-row'), d = del.getBoundingClientRect(); let gap = Infinity;
      for (const b of row.querySelectorAll('.btn, button, a')) { if (b === del) continue; const r = b.getBoundingClientRect(); if (!r.width) continue; gap = Math.min(gap, r.right <= d.left ? d.left - r.right : d.right <= r.left ? r.left - d.right : 0); }
      return { gap, danger: del.classList.contains('danger'), others: row.querySelectorAll('.btn').length }; })()`);
    assert.ok(r.others >= 3, 'View, Download and Delete are all on the row');
    assert.ok(r.gap >= 24, `gap ${r.gap}px`);
    assert.ok(r.danger);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('1280 px: Overview tiles and rail names are never cut off', { timeout: 120000 }, async () => {
  const long = 'Installation Engineers and Commissioning';
  const dep = (await admin.req('POST', '/api/departments', { name: long })).json.id; assert.ok(dep);
  assert.equal((await admin.req('POST', '/api/escalations', { department_id: dep, title: 'Shell 1280 problem', urgency: 2 })).status, 200);
  const page = await open('admin', { width: 1280, height: 800 });
  try {
    await page.waitFor(`document.querySelectorAll('.rail .nav .grow').length > 5`);
    const cut = (sel) => page.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent.trim())`);
    assert.deepEqual(await cut('.rail .nav .grow'), [], 'rail');
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`document.querySelectorAll('.dept-chip .name').length > 5`);
    assert.deepEqual(await cut('.dept-chip .name'), [], 'Overview tiles');
    assert.deepEqual(await cut('.dept-chip .l'), [], 'tile captions');
    assert.ok(await page.eval(`document.documentElement.scrollWidth <= innerWidth`), 'no sideways scroll');
    assert.ok(await page.eval(`[...document.querySelectorAll('.rail .nav .label')].some((l) => l.textContent.includes(${JSON.stringify(long)}))`), 'the long name is shown in full');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Team tab: work email (click to write) and phone', { timeout: 120000 }, async () => {
  const dmem = await as(demo, 'dmem');
  assert.equal((await dmem.req('PATCH', '/api/me', { phone: '+20 100 000 0000' })).status, 200);
  const page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/1/team'`);
    await page.waitFor(`!!document.querySelector('a[href="mailto:designer@dentflow.local"]')`);
    assert.equal(await page.eval(`document.querySelector('a[href="mailto:designer@dentflow.local"]').textContent`), 'designer@dentflow.local');
    const row = await page.eval(`(() => { const r = document.querySelector('a[href="mailto:designer@dentflow.local"]').closest('.item'); return { text: r.textContent.replace(/\\s+/g, ' '), tel: r.querySelector('a[href^="tel:"]')?.getAttribute('href') }; })()`);
    assert.ok(row.text.includes('+20 100 000 0000'), row.text);
    assert.equal(row.tel, 'tel:+201000000000');
    // someone with no number shows an email and no phone
    assert.equal(await page.eval(`[...document.querySelectorAll('#app .team-row')].filter((r) => !r.querySelector('a[href^="tel:"]')).every((r) => r.querySelector('a[href^="mailto:"]'))`), true);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // My account: the person enters their own number
  const own = await open('dmem');
  try {
    await own.click('[data-act=my-account]');
    await own.waitFor(`!!document.querySelector('form[data-form=my-phone] [name=phone]')`);
    assert.equal(await own.eval(`document.querySelector('form[data-form=my-phone] [name=phone]').value`), '+20 100 000 0000');
    await own.type('form[data-form=my-phone] [name=phone]', '+20 122 333 4444');
    await own.click('form[data-form=my-phone] [type=submit]');
    await own.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent === 'Phone saved')`);
    assert.equal((await dmem.req('GET', '/api/me')).json.user.phone, '+20 122 333 4444');
    assert.deepEqual(clean(own), []);
  } finally { await own.close(); }
  // Setup > People: the coordinator can set it too
  const adm = await open('admin');
  try {
    await adm.eval(`location.hash = '#/setup/people'`);
    await adm.waitFor(`!!document.querySelector('[data-act=edit-user]')`);
    await adm.click('[data-act=edit-user]');
    await adm.waitFor(`!!document.querySelector('form[data-form=edit-user] [name=phone]')`);
    assert.equal(await adm.eval(`document.querySelector('form[data-form=edit-user] [name=phone]').type`), 'tel');
    assert.deepEqual(clean(adm), []);
  } finally { await adm.close(); }
});

test('"New updates" note when the server runs another version', { timeout: 120000 }, async () => {
  const page = await open('dmem');
  try {
    await page.eval(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f.call(window, u, o); if (String(u).endsWith('/api/me') && (!o || !o.method || o.method === 'GET')) { const d = await r.clone().json(); d.version = '1.2.1'; return new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json' } }); } return r; }; window.__marker = 1; })()`);
    assert.equal(await page.eval(`!!document.querySelector('#refresh-note')`), false);
    await syncMe(page);
    await page.waitFor(`!!document.querySelector('#refresh-note')`);
    const note = await page.eval(`(() => { const n = document.querySelector('#refresh-note'); return { text: n.querySelector('span').textContent, btn: n.querySelector('[data-act=apply-refresh]').textContent }; })()`);
    assert.deepEqual(note, { text: 'New updates', btn: 'Refresh' });
    // moving about does not remove it, and a second look does not stack a second note
    await page.eval(`location.hash = '#/dept/1/requests'`); await page.settle(); await syncMe(page);
    assert.equal(await page.eval(`document.querySelectorAll('#refresh-note').length`), 1);
    // Refresh reloads the whole page (the new files are fetched), so the page's own state is gone
    await page.click('[data-act=apply-refresh]');
    await page.waitFor(`window.__marker === undefined && !!document.querySelector('#app .shell')`, 15000);
    assert.equal(await page.eval(`!!document.querySelector('#refresh-note')`), false, 'the reloaded page runs the matching version');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // the matching version says nothing
  const same = await open('dmem');
  try { await spyToasts(same); await syncMe(same); await same.settle(); assert.equal(await same.eval(`!!document.querySelector('#refresh-note')`), false); } finally { await same.close(); }
});

test('modal forms mark the empty required field and move the cursor to it (Task 21 carry)', { timeout: 120000 }, async () => {
  const page = await open('admin');
  try {
    await page.eval(`location.hash = '#/dept/1/projects'`);
    await page.waitFor(`!!document.querySelector('[data-act=new-project]')`);
    await page.click('[data-act=new-project]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-project] [name=name]')`);
    await page.type('#modal-root [name=name]', '   '); // spaces pass the browser's own check, the server refuses them
    await page.click('#modal-root form [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root .form-error')?.textContent.trim() !== ''`);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=name]').getAttribute('aria-invalid')`), 'true');
    assert.equal(await page.eval(`document.activeElement === document.querySelector('#modal-root [name=name]')`), true, 'the cursor is on it');
    await page.type('#modal-root [name=name]', 'Shell carry project');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=name]').getAttribute('aria-invalid')`), 'false', 'typing clears the mark');
    // the sign-in page still behaves as before
    await page.eval(`document.querySelector('[data-act=modal-close]').click()`);
    assert.deepEqual(clean(page, [REFUSED_PROJECT]), []);
  } finally { await page.close(); }
  const out = await edge.newPage({ width: 1440, height: 900 });
  try {
    await out.block(FONTS); await out.goto(demo.base + '/');
    await out.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await out.type('form[data-form=login] [name=email]', 'nobody@dentflow.local'); await out.type('form[data-form=login] [name=password]', 'wrong-password');
    await out.click('form[data-form=login] [type=submit]');
    await out.waitFor(`document.querySelector('form[data-form=login] .form-error')?.textContent.trim() !== ''`);
    assert.equal(await out.eval(`document.activeElement === document.querySelector('form[data-form=login] [name=password]')`), true, 'back on the password after a refused sign-in');
  } finally { await out.close(); }
});

test('double click sends one request (Review Focus 4)', { timeout: 180000 }, async () => {
  // Mark all read: two clicks 30 ms apart, with the answer held back so the second one lands while the first is in flight
  const dmem = await as(demo, 'dmem'); const dmemId = (await dmem.req('GET', '/api/me')).json.user.id;
  withDb(demo.dataDir, (db) => { const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at) VALUES (?,?,?,?,?,0,?)`); for (let i = 0; i < 3; i++) st.run(dmemId, 'test', `Shell unread ${i}`, '', '#/', new Date(Date.now() + i).toISOString()); });
  let page = await open('dmem');
  try {
    await slowFetch(page, '/\\/api\\/notifications\\/read/');
    await page.click('.bell');
    await page.waitFor(`document.querySelectorAll('#notif-panel .notif').length > 0 && !document.querySelector('[data-act=notif-read-all]').disabled`);
    await twoClicks(page, '[data-act=notif-read-all]');
    await page.waitFor(`window.__calls.length >= 1`); await new Promise((r) => setTimeout(r, 800)); await page.settle();
    assert.deepEqual(await page.eval('window.__calls'), ['POST /api/notifications/read'], 'exactly one POST /api/notifications/read');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }

  // Accept: the generic guard in the data-act dispatcher (the handler itself has none)
  const made = await admin.req('POST', '/api/requests', { from_department_id: 2, to_department_id: 1, title: 'Shell double-click request' });
  assert.equal(made.status, 200);
  page = await open('dlead');
  try {
    await page.eval(`location.hash = '#/dept/1/requests'`);
    await page.waitFor(`!!document.querySelector('[data-act=req-status][data-id="${made.json.id}"][data-status=accepted]')`);
    await slowFetch(page, '/\\/api\\/requests\\//');
    await twoClicks(page, `[data-act=req-status][data-id="${made.json.id}"][data-status=accepted]`);
    assert.equal(await page.eval(`document.querySelector('[data-act=req-status][data-id="${made.json.id}"][data-status=accepted]').getAttribute('aria-busy')`), 'true', 'busy while it works');
    await page.waitFor(`window.__calls.length >= 1`); await new Promise((r) => setTimeout(r, 800)); await page.settle();
    assert.deepEqual(await page.eval('window.__calls'), [`PATCH /api/requests/${made.json.id}`], 'exactly one PATCH');
    assert.equal(await page.eval(`[...document.querySelectorAll('#toast-root .toast.err')].length`), 0, 'no "already accepted" error from a second request');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  const row = (await admin.req('GET', '/api/departments/1/workspace')).json.requests.find((r) => r.id === made.json.id);
  assert.equal(row.status, 'accepted');

  // the guard clears when the work is done: a later click on a fresh button works again
  page = await open('dlead');
  try {
    const r = await page.eval(`import('/js/core.js').then(async (m) => { let n = 0; m.ACT['shell-probe'] = async () => { n++; await new Promise((r) => setTimeout(r, 50)); }; const b = document.createElement('button'); b.dataset.act = 'shell-probe'; document.body.append(b);
      await Promise.all([m.runAct('shell-probe', b, {}), m.runAct('shell-probe', b, {})]); const first = [n, b.dataset.busy, b.hasAttribute('aria-busy')]; await m.runAct('shell-probe', b, {}); delete m.ACT['shell-probe']; b.remove(); return [first, n]; })`);
    assert.deepEqual(r, [[1, null, false], 2]);
  } finally { await page.close(); }
});

test('cancelling a file picker releases the button (a click after a cancel opens the picker again)', { timeout: 120000 }, async () => {
  const page = await open('mkt');
  try {
    await page.eval(`location.hash = '#/mkt/1'`);
    await page.waitFor(`!!document.querySelector('[data-act=mkt-upload]')`);
    // stand in for the browser's file dialog: remember each picker the app opens (a real dialog cannot be driven), then cancel it as the browser does
    await page.eval(`(() => { window.__pickers = []; const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file' && !this.closest('label')) { window.__pickers.push(this); return; } return c.call(this); }; })()`);
    const sel = '[data-act=mkt-upload]';
    await page.eval(`document.querySelector(${JSON.stringify(sel)}).click()`);
    await page.waitFor(`window.__pickers.length === 1`);
    assert.equal(await page.eval(`document.querySelector(${JSON.stringify(sel)}).getAttribute('aria-busy')`), 'true', 'busy while the dialog is open');
    await page.eval(`window.__pickers[0].dispatchEvent(new Event('cancel'))`);
    await page.waitFor(`!document.querySelector(${JSON.stringify(sel)}).hasAttribute('aria-busy')`);
    assert.equal(await page.eval(`'busy' in document.querySelector(${JSON.stringify(sel)}).dataset`), false);
    await page.eval(`document.querySelector(${JSON.stringify(sel)}).click()`);
    await page.waitFor(`window.__pickers.length === 2`);
    assert.equal(await page.eval(`document.querySelectorAll('#toast-root .toast.err').length`), 0);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('a failing handler is logged to the console and shown as an error toast', { timeout: 60000 }, async () => {
  const page = await open('dmem');
  try {
    await page.eval(`import('/js/core.js').then((m) => { m.ACT['shell-boom'] = () => { throw new Error('Shell boom'); }; const b = document.createElement('button'); b.id = 'shell-boom'; b.dataset.act = 'shell-boom'; document.body.append(b); })`);
    await page.click('#shell-boom');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast.err')].some((t) => t.textContent.includes('Shell boom'))`);
    assert.ok(page.consoleErrors.some((e) => e.includes('[act]') && e.includes('shell-boom')), 'logged: ' + JSON.stringify(page.consoleErrors));
  } finally { await page.close(); }
});

test('an email link /?go=<hash> opens that screen and cleans the address (Task 31, spec 17.19)', { timeout: 120000 }, async () => {
  const page = await open('dlead');
  try {
    await page.goto(demo.base + '/?go=%23%2Fdept%2F1%2Fpapers');
    await page.waitFor(`!!document.querySelector('#app .shell') && location.hash === '#/dept/1/papers'`);
    assert.equal(await page.eval('location.search'), '');
    assert.equal(await page.eval(`document.querySelector('.tabs .tab.active')?.getAttribute('href')`), '#/dept/1/papers');
    // only an in-app screen is followed: anything else is dropped and the person lands on their usual page
    for (const bad of ['javascript%3Aalert(1)', '%2F%2Fevil.example%2F', 'https%3A%2F%2Fevil.example%2F%23%2Fx', '', '%23%2Fdept%2F1%2Fpapers%0Ajavascript%3A', '%23%2Fdept%2F1%2Fpapers%09x']) {
      await page.goto(demo.base + '/?go=' + bad);
      await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`);
      assert.equal(await page.eval('location.search'), '', bad);
      assert.equal(await page.eval('location.hash'), '#/dept/1/projects', bad);
      assert.equal(await page.eval('location.pathname'), '/', bad);
    }
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('a file over the upload limit is refused before sending, with a toast (Task 31, spec 17.18)', { timeout: 60000 }, async () => {
  const page = await open('dmem');
  try {
    assert.equal(await page.eval(`import('/js/core.js').then((m) => m.S.uploadLimitMB)`), 200, 'the limit comes from /api/me');
    const r = await page.eval(`(async () => {
      const core = await import('/js/core.js'); await import('/js/upload.js');
      let sent = 0; const o = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function (...a) { sent++; return o.apply(this, a); };
      core.S.uploadLimitMB = 1; // a small limit, so the test file can stay small
      const file = new File([new Uint8Array(1048576 + 1)], 'big.pdf', { type: 'application/pdf' });
      let err = null; try { await core.api.upload(file, { kind: 'submission' }); } catch (e) { err = { message: e.message, toasted: !!e.toasted }; }
      XMLHttpRequest.prototype.send = o;
      return { sent, err, toasts: [...document.querySelectorAll('#toast-root .toast.err')].map((t) => t.textContent.trim()) };
    })()`);
    assert.equal(r.sent, 0, 'nothing was sent');
    assert.deepEqual(r.err, { message: 'This file is larger than 1 MB.', toasted: true });
    assert.deepEqual(r.toasts, ['This file is larger than 1 MB.']);
  } finally { await page.close(); }
});
// ------------------------------------------------------------------------------------------------ C3 (Task A7): the Team section
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tabHrefs = (page) => page.eval(`[...document.querySelectorAll('#app .tabs .tab')].map((a) => a.getAttribute('href'))`);
const activeTab = (page) => page.eval(`document.querySelector('#app .tabs .tab.active')?.getAttribute('href') || ''`);
async function openHash(page, hash, ready) { await page.eval(`location.hash = ${JSON.stringify(hash)}`); await page.waitFor(ready, 10000); await page.settle(); }

test('Team section: hidden for everyone in a one-person department, an old team address goes to the default tab, back when a second person joins', { timeout: 240000 }, async () => {
  const REC = 7, INST = 3, DESIGN = 1;
  // Reception (one person): the member, the coordinator and the CEO see no Team tab, and the old address lands on Calls & visits
  for (const who of ['rec', 'admin', 'ceo']) {
    const page = await open(who);
    try {
      await openHash(page, `#/dept/${REC}/team`, `!!document.querySelector('#app .tabs .tab.active')`);
      assert.equal(await page.eval('location.hash'), `#/dept/${REC}/log`, `${who}: the old Team address is replaced by the default tab`);
      assert.equal(await activeTab(page), `#/dept/${REC}/log`, `${who}: Calls & visits is the active tab`);
      assert.ok(!(await tabHrefs(page)).some((h) => /\/team$/.test(h)), `${who}: no Team tab`);
      assert.equal(await page.eval(`document.querySelectorAll('#app .team-row').length`), 0, `${who}: no team list`);
      assert.equal(await page.eval(`!!document.querySelector('#app [data-log-list], #app [data-act=new-log]')`), true, `${who}: the default tab is drawn, not a dead page`);
      await page.eval('history.back()'); await sleep(200);
      assert.notEqual(await page.eval('location.hash'), `#/dept/${REC}/team`, `${who}: Back does not return to the Team address`);
      assert.deepEqual(clean(page), [], `${who}: no console errors`);
    } finally { await page.close(); }
  }
  // Installation (one lead): the coordinator is sent to Projects, not to a dead page
  let page = await open('admin');
  try {
    await openHash(page, `#/dept/${INST}/team`, `!!document.querySelector('#app .tabs .tab.active')`);
    assert.equal(await page.eval('location.hash'), `#/dept/${INST}/projects`);
    assert.ok(!(await tabHrefs(page)).some((h) => /\/team$/.test(h)));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // Design (two or more people): the tab stays, with its count
  const designCount = String((await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.id === DESIGN).team_count);
  assert.ok(Number(designCount) >= 2);
  page = await open('dlead');
  try {
    await openHash(page, `#/dept/${DESIGN}/team`, `!!document.querySelector('#app .team-row')`);
    assert.equal(await page.eval('location.hash'), `#/dept/${DESIGN}/team`);
    assert.equal(String(await page.eval(`document.querySelectorAll('#app .team-row').length`)), designCount);
    assert.equal(await page.eval(`document.querySelector('#app .tabs .tab[href$="/team"] .count')?.textContent`), designCount);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // a second person joins Reception: the tab is there for the member and the coordinator, with no setting changed
  const second = await newUser(demo, admin, { role: 'member', department_id: REC, name: 'Second Reception' });
  for (const who of ['rec', 'admin']) {
    page = await open(who);
    try {
      await openHash(page, `#/dept/${REC}/team`, `!!document.querySelector('#app .team-row')`);
      assert.equal(await page.eval('location.hash'), `#/dept/${REC}/team`, `${who}: the Team address now stays`);
      assert.equal(await page.eval(`document.querySelectorAll('#app .team-row').length`), 2, `${who}: both people`);
      assert.ok((await tabHrefs(page)).some((h) => h === `#/dept/${REC}/team`), `${who}: the Team tab is back`);
      assert.deepEqual(clean(page), [], `${who}: no console errors`);
    } finally { await page.close(); }
  }
  // and when that person leaves, an open Team page is replaced at the next load
  page = await open('rec');
  try {
    await openHash(page, `#/dept/${REC}/team`, `!!document.querySelector('#app .team-row')`);
    assert.equal((await admin.req('PATCH', `/api/users/${second.id}`, { active: 0 })).status, 200);
    await page.eval('location.reload()'); await page.waitFor(`!!document.querySelector('#app .tabs .tab.active')`, 10000); await page.settle();
    assert.equal(await page.eval('location.hash'), `#/dept/${REC}/log`, 'a reload on the Team address lands on the default tab');
    assert.ok(!(await tabHrefs(page)).some((h) => /\/team$/.test(h)));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Team section: landing never puts anyone on a hidden Team tab', { timeout: 240000 }, async () => {
  // a department whose only tool is Team: with one person there is nothing to show, so nobody is sent to a Team page that is not there
  const dep = (await admin.req('POST', '/api/departments', { name: 'Team Only Lab' })).json.id; assert.ok(dep);
  assert.equal((await admin.req('PATCH', `/api/departments/${dep}`, { modules: ['team'] })).status, 200);
  const lead = await newUser(demo, admin, { role: 'lead', department_id: dep, email: 'team.only@dentflow.local' });
  const signInAs = async (email) => {
    const page = await edge.newPage({ width: 1440, height: 900 }); await page.block(FONTS); await page.goto(demo.base + '/');
    await page.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await page.type('form[data-form=login] [name=email]', email); await page.type('form[data-form=login] [name=password]', USER_PW);
    await page.click('form[data-form=login] [type=submit]'); await page.waitFor(`!!document.querySelector('#app .shell')`); await page.settle(); return page;
  };
  let page = await signInAs(lead.email);
  try {
    assert.ok(!/\/team$/.test(await page.eval('location.hash')), 'the lead does not land on the Team address: ' + await page.eval('location.hash'));
    assert.equal((await tabHrefs(page)).length, 0, 'no tabs at all');
    assert.match(await page.eval(`document.querySelector('#app').innerText`), /Nothing to show in Team Only Lab/, 'a plain sentence instead of a dead page');
    const mod = await page.eval(`import('/js/core.js').then((m) => [m.firstTool(${dep}), m.firstTool(1), m.firstTool(7), m.firstTool(3)])`);
    assert.deepEqual(mod, ['', 'projects', 'log', 'projects'], 'firstTool skips a hidden Team tab');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // the coordinator opening that department by its plain address, and by the old Team address, sees the same sentence (no redirect loop)
  page = await open('admin');
  try {
    await openHash(page, `#/dept/${dep}/team`, `!!document.querySelector('#app .topbar')`);
    assert.match(await page.eval(`document.querySelector('#app').innerText`), /Nothing to show in Team Only Lab/);
    assert.match(await page.eval(`document.querySelector('#app').innerText`), /Add people in Setup, under People\./);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // F19 (final review): the CEO has no People tab in Setup (only the coordinator manages people), so the CEO is told who does it
  page = await open('ceo');
  try {
    await openHash(page, `#/dept/${dep}`, `!!document.querySelector('#app .topbar') && /Nothing to show in Team Only Lab/.test(document.querySelector('#app').innerText)`);
    const t = await page.eval(`document.querySelector('#app').innerText`);
    assert.match(t, /The coordinator adds people\./); assert.ok(!/Add people in Setup/.test(t), t);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // a second person joins: Team is the department's first tool, and the lead lands on it
  await newUser(demo, admin, { role: 'member', department_id: dep });
  page = await signInAs(lead.email);
  try {
    assert.equal(await page.eval('location.hash'), `#/dept/${dep}/team`);
    assert.equal(await page.eval(`document.querySelectorAll('#app .team-row').length`), 2);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('a department whose tools all live inside projects shows "Nothing to show", not a claim that no tools are on (review M6)', { timeout: 120000 }, async () => {
  const dep = (await admin.req('POST', '/api/departments', { name: 'Project Tools Only' })).json.id; assert.ok(dep);
  assert.equal((await admin.req('PATCH', `/api/departments/${dep}`, { modules: ['levels', 'tasks'] })).status, 200);
  const page = await open('admin');
  try {
    await openHash(page, `#/dept/${dep}`, `!!document.querySelector('#app .topbar') && /Project Tools Only/.test(document.querySelector('#app').innerText)`);
    const t = await page.eval(`document.querySelector('#app').innerText`);
    assert.match(t, /Nothing to show in Project Tools Only yet/); assert.ok(!/No tools are switched on/.test(t));
    assert.match(t, /Switch tools on in Setup/);
    assert.equal((await tabHrefs(page)).length, 0);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // F19 (final review): Departments & tools is the coordinator's tab too, so the CEO is told who switches tools on
  const ceoPage = await open('ceo');
  try {
    await openHash(ceoPage, `#/dept/${dep}`, `!!document.querySelector('#app .topbar') && /Project Tools Only/.test(document.querySelector('#app').innerText)`);
    const t = await ceoPage.eval(`document.querySelector('#app').innerText`);
    assert.match(t, /The coordinator switches tools on\./); assert.ok(!/Switch tools on in Setup/.test(t), t);
  } finally { await ceoPage.close(); }
});