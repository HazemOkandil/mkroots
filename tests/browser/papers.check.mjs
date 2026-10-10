// Acceptance round 1, C10 (Task A8): Documents and Papers are one place called Papers. A department shows one Papers tab when either
// the Papers or the Documents tool is on; inside it a filter switches between Projects, Department documents and Company documents
// (the first with items is shown first). The coordinator and CEO have Papers in the menu for the whole company. Old Documents
// addresses (and notification links stored with them) land on Papers with the documents filter. Upload buttons follow the unchanged
// rules: Upload paper for the department (and the coordinator and CEO), Share a document for the coordinator and CEO only.
// Run: node --test --test-concurrency=1 tests/browser/papers.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const DESIGN = 1, SITE = 2, INST = 3, MARKETING = 4, SALES = 5;
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const J = JSON.stringify;
const PDF = (s) => Buffer.from('%PDF-1.4 ' + s);
let edge, demo, C = {}, designP;

const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
async function open(who, hash) {
  const page = await edge.newPage({ width: 1440, height: 900 });
  await page.block(['*fonts.googleapis.com*', '*fonts.gstatic.com*']);
  await page.goto(demo.base + '/'); await signIn(page, demo, who);
  await page.waitFor(`!!document.querySelector('#app .shell') && location.hash !== ''`, 10000);
  if (hash) await go(page, hash);
  return page;
}
// follows an address and waits until the page it lands on has been drawn (the Papers filter, or the page title)
async function go(page, hash) {
  if ((await page.eval('location.hash')) === hash) { await page.settle(); return; } // already there: no hashchange, nothing redrawn
  await page.eval(`window.__drawn = false; new MutationObserver((ms, o) => { window.__drawn = true; o.disconnect(); }).observe(document.querySelector('#app'), { childList: true }); location.hash = ${J(hash)}`);
  await page.waitFor(`window.__drawn && !!document.querySelector('#app .shell h1')`, 10000);
  await page.settle();
}
const hash = (page) => page.eval('location.hash');
const filters = (page) => page.eval(`[...document.querySelectorAll('#app .papers-filter .tab')].map((t) => ({ label: t.firstChild.textContent.trim(), href: t.getAttribute('href'), active: t.classList.contains('active') }))`);
const rows = (page) => page.eval(`[...document.querySelectorAll('#app .file-row .grow > .ellipsis:first-child')].map((e) => e.textContent.trim())`);
const gold = (page) => page.eval(`[...document.querySelectorAll('#app .btn.primary')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.textContent.trim())`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${J(sel)}).length`);
const up = async (who, qs, name) => { const r = await C[who].upload(`/api/upload?${qs}`, name, PDF(name)); assert.equal(r.status, 200, r.text); return r.json.id; };

before(async () => {
  edge = await launchEdge(); demo = await startDemo();
  for (const w of ['admin', 'ceo', 'dlead', 'dmem', 'smem', 'sales', 'mkt', 'ilead']) C[w] = await as(demo, w);
  designP = (await createProject(C.admin, { name: 'A8 browser project', department_id: DESIGN })).json.id; assert.ok(designP);
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); assert.deepEqual(demo.errors(), []); } });

test('one Papers place: no Documents in the menu or the tabs; the Papers tab shows where either tool is on', { timeout: 120000 }, async () => {
  // nothing uploaded yet anywhere: an empty department opens on Projects
  let page = await open('ilead', `#/dept/${INST}/papers`);
  try {
    assert.deepEqual((await filters(page)).map((f) => [f.label, f.active]), [['Project papers', true], ['Department documents', false], ['Company documents', false]]);
    assert.equal(await count(page, '.rail a[href="#/documents"]'), 0);
  } finally { await page.close(); }
  for (const who of ['dmem', 'admin', 'ceo']) {
    page = await open(who, `#/dept/${DESIGN}/projects`);
    try {
      const rail = await page.eval(`[...document.querySelectorAll('.rail .nav')].map((a) => [a.textContent.trim(), a.getAttribute('href')])`);
      assert.equal(rail.some(([t, h]) => /Documents/.test(t) || h === '#/documents'), false, `${who}: no Documents in the menu: ${J(rail)}`);
      assert.equal(rail.some(([t, h]) => t === 'Papers' && h === '#/papers'), who !== 'dmem', `${who}: Papers in the menu for the coordinator and CEO only`);
      const tabs = await page.eval(`[...document.querySelectorAll('#app .tabs:not(.sub) .tab')].map((t) => t.getAttribute('href'))`);
      assert.equal(tabs.filter((h) => h === `#/dept/${DESIGN}/papers`).length, 1, `${who}: one Papers tab`);
      assert.equal(tabs.some((h) => /documents/.test(h)), false, `${who}: no Documents tab`);
      assert.deepEqual(clean(page), []);
    } finally { await page.close(); }
  }
  // Marketing has the Documents tool and not the Papers tool: Papers shows, with the documents filters only and no Upload paper
  const mods = (await C.admin.req('GET', '/api/me')).json.all_departments.find((d) => d.id === MARKETING).modules;
  assert.ok(mods.includes('documents') && !mods.includes('papers'), J(mods));
  page = await open('mkt', `#/dept/${MARKETING}/papers`);
  try {
    assert.equal(await count(page, `#app .tabs:not(.sub) .tab.active[href="#/dept/${MARKETING}/papers"]`), 1);
    assert.deepEqual((await filters(page)).map((f) => f.label), ['Department documents', 'Company documents']);
    assert.equal(await count(page, '[data-act=upload-paper], [data-act=share-document]'), 0);
    // fix M3: a filter that is not offered (an old bookmark; Marketing has no Papers tool) opens the default, and the address says so
    // without a new history entry
    const len = await page.eval('history.length');
    await go(page, `#/dept/${MARKETING}/papers?show=projects`);
    assert.equal(await hash(page), `#/dept/${MARKETING}/papers?show=department`);
    assert.equal(await page.eval('history.length'), len + 1, 'only the visit itself is in the history');
    assert.equal((await filters(page)).find((f) => f.active).label, 'Department documents');
  } finally { await page.close(); }
  // with both tools off the tab is gone
  const dmods = (await C.admin.req('GET', '/api/me')).json.all_departments.find((d) => d.id === SALES).modules;
  assert.equal((await C.admin.req('PATCH', `/api/departments/${SALES}`, { modules: dmods.filter((m) => m !== 'papers' && m !== 'documents') })).status, 200);
  try {
    page = await open('sales', `#/dept/${SALES}/papers`);
    try { assert.equal(await count(page, `#app .tabs .tab[href="#/dept/${SALES}/papers"]`), 0); assert.notEqual(await hash(page), `#/dept/${SALES}/papers`); } finally { await page.close(); }
  } finally { assert.equal((await C.admin.req('PATCH', `/api/departments/${SALES}`, { modules: dmods })).status, 200); }
});

test('the filter: Project papers, Department documents, Company documents; each shows its own files; Project papers opens first where offered', { timeout: 120000 }, async () => {
  await up('dmem', `kind=paper&project=${designP}&title=A8B%20project%20paper`, 'a8b-p.pdf');
  await up('admin', `kind=document&department=${DESIGN}&title=A8B%20design%20doc`, 'a8b-d.pdf');
  await up('admin', `kind=document&department=${SITE}&title=A8B%20site%20doc`, 'a8b-s.pdf');
  await up('smem', `kind=paper&department=${SITE}&title=A8B%20site%20paper`, 'a8b-sp.pdf');
  await up('ceo', 'kind=document&department=all&title=A8B%20company%20doc', 'a8b-c.pdf');
  const page = await open('dmem', `#/dept/${DESIGN}/papers`);
  try {
    let f = await filters(page);
    assert.deepEqual(f.map((x) => [x.label, x.href, x.active]), [['Project papers', `#/dept/${DESIGN}/papers?show=projects`, true],
      ['Department documents', `#/dept/${DESIGN}/papers?show=department`, false], ['Company documents', `#/dept/${DESIGN}/papers?show=company`, false]]);
    assert.deepEqual(await rows(page), ['A8B project paper']);
    await page.click('#app .papers-filter .tab[href$="show=department"]');
    await page.waitFor(`location.hash.endsWith('show=department') && document.querySelector('#app .papers-filter .tab.active')?.getAttribute('href').endsWith('show=department')`);
    await page.settle();
    assert.deepEqual(await rows(page), ['A8B design doc'], 'only this department\'s documents: never Site\'s, never the company ones');
    await page.click('#app .papers-filter .tab[href$="show=company"]');
    await page.waitFor(`document.querySelector('#app .papers-filter .tab.active')?.getAttribute('href').endsWith('show=company')`);
    await page.settle();
    assert.deepEqual(await rows(page), ['A8B company doc']);
    assert.equal(await page.eval(`document.querySelector('#app .tabs:not(.sub) .tab.active')?.getAttribute('href')`), `#/dept/${DESIGN}/papers`, 'the Papers tab stays the active one');
    for (const show of ['projects', 'department', 'company']) {
      await go(page, `#/dept/${DESIGN}/papers?show=${show}`);
      const r = await rows(page); assert.equal(r.some((t) => /site/i.test(t)), false, `${show}: nothing of Site: ${J(r)}`);
    }
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // fix I1: Sales has the Papers tool, no papers and no Sales documents, and one company document: it still opens on Project papers, with
  // Upload paper on the first screen (the go-live situation)
  const s = await open('sales', `#/dept/${SALES}/papers`);
  try {
    assert.deepEqual((await filters(s)).map((x) => [x.label, x.active]), [['Project papers', true], ['Department documents', false], ['Company documents', false]]);
    assert.deepEqual(await gold(s), ['Upload paper']);
    assert.deepEqual(await rows(s), []);
    assert.equal(await hash(s), `#/dept/${SALES}/papers`, 'no filter in the address: nothing rewritten');
  } finally { await s.close(); }
  // the coordinator's company-wide Papers page: every department's papers and documents
  const a = await open('admin', '#/papers');
  try {
    assert.equal(await a.eval(`document.querySelector('.rail .nav.active')?.getAttribute('href')`), '#/papers');
    assert.equal(await a.eval(`document.querySelector('#app .shell h1, #app h1')?.textContent.trim()`), 'Papers');
    await go(a, '#/papers?show=projects'); assert.deepEqual((await rows(a)).sort(), ['A8B project paper', 'A8B site paper']);
    await go(a, '#/papers?show=department'); assert.deepEqual((await rows(a)).sort(), ['A8B design doc', 'A8B site doc']);
    await go(a, '#/papers?show=company'); assert.deepEqual(await rows(a), ['A8B company doc']);
    assert.deepEqual(clean(a), []);
  } finally { await a.close(); }
});

test('old Documents addresses and stored notification links land on Papers with the documents filter', { timeout: 120000 }, async () => {
  const dmemId = (await C.dmem.req('GET', '/api/me')).json.user.id;
  withDb(demo.dataDir, (db) => {
    const st = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,read,created_at) VALUES (?,?,?,?,?,?,?)`);
    st.run(dmemId, 'document', 'A8 OLD DEPT LINK', '', `#/dept/${DESIGN}/documents`, 0, new Date(Date.now() + 2000).toISOString());
    st.run(dmemId, 'document', 'A8 OLD LINK', '', '#/documents', 0, new Date(Date.now() + 1000).toISOString());
  });
  let page = await open('dmem');
  try {
    for (const [from, to] of [['#/documents', `#/dept/${DESIGN}/papers?show=department`], [`#/dept/${DESIGN}/documents`, `#/dept/${DESIGN}/papers?show=department`],
      ['#/papers?show=company', `#/dept/${DESIGN}/papers?show=company`], ['#/papers', `#/dept/${DESIGN}/papers`]]) {
      await go(page, from);
      assert.equal(await hash(page), to, `${from} lands on ${to}`);
      assert.equal(await page.eval(`document.querySelector('#app .tabs:not(.sub) .tab.active')?.getAttribute('href')`), `#/dept/${DESIGN}/papers`);
    }
    await go(page, '#/documents');
    assert.equal((await filters(page)).find((f) => f.active).label, 'Department documents');
    await go(page, `#/dept/${DESIGN}/requests`);
    for (const title of ['A8 OLD DEPT LINK', 'A8 OLD LINK']) {
      await page.click('.bell');
      await page.waitFor(`[...document.querySelectorAll('#notif-panel .notif .t')].some((t) => t.textContent === ${J(title)})`);
      await page.eval(`[...document.querySelectorAll('#notif-panel .notif')].find((n) => n.querySelector('.t').textContent === ${J(title)}).click()`);
      await page.waitFor(`location.hash === ${J(`#/dept/${DESIGN}/papers?show=department`)} && !!document.querySelector('#app .papers-filter .tab.active')`, 10000);
      await page.settle();
      assert.deepEqual(await rows(page), ['A8B design doc'], title);
      await go(page, `#/dept/${DESIGN}/requests`);
    }
    // fix M1: the links 1.2 stores now (1.1 opens them as its Documents page) land on the filter they name
    for (const [link, show, row] of [['#/documents?show=company', 'company', 'A8B company doc'], ['#/documents?show=department', 'department', 'A8B design doc']]) {
      await go(page, link); assert.equal(await hash(page), `#/dept/${DESIGN}/papers?show=${show}`, link); assert.deepEqual(await rows(page), [row]);
    }
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
  // only company documents for Sales: the old address opens Company documents
  page = await open('sales', '#/documents');
  try { assert.equal(await hash(page), `#/dept/${SALES}/papers?show=company`); } finally { await page.close(); }
  // the coordinator: the company-wide page, or the department's tab
  page = await open('admin', '#/documents');
  try {
    assert.equal(await hash(page), '#/papers?show=department');
    await go(page, '#/documents?show=company'); assert.equal(await hash(page), '#/papers?show=company');
    await go(page, `#/dept/${SITE}/documents`); assert.equal(await hash(page), `#/dept/${SITE}/papers?show=department`);
    assert.deepEqual(await rows(page), ['A8B site doc']);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('upload buttons follow the unchanged rules; one gold button per screen', { timeout: 120000 }, async () => {
  for (const who of ['dmem', 'dlead']) {
    const page = await open(who, `#/dept/${DESIGN}/papers?show=projects`);
    try {
      assert.deepEqual(await gold(page), ['Upload paper'], `${who} Projects`);
      assert.equal(await count(page, '[data-act=share-document]'), 0, `${who}: no Share a document`);
      for (const show of ['department', 'company']) {
        await go(page, `#/dept/${DESIGN}/papers?show=${show}`);
        assert.equal(await count(page, '[data-act=share-document], [data-act=upload-paper]'), 0, `${who} ${show}: no upload`);
        assert.deepEqual(await gold(page), [], `${who} ${show}: no gold button`);
      }
    } finally { await page.close(); }
  }
  for (const who of ['admin', 'ceo']) {
    const page = await open(who, `#/dept/${DESIGN}/papers?show=projects`);
    try {
      assert.deepEqual(await gold(page), ['Upload paper'], `${who} Projects`);
      for (const show of ['department', 'company']) {
        await go(page, `#/dept/${DESIGN}/papers?show=${show}`);
        assert.deepEqual(await gold(page), ['Share a document'], `${who} ${show}`);
        assert.equal(await count(page, '[data-act=upload-paper]'), 0);
      }
      // fix M5: on the company-wide page Share a document is the main button on the documents filters only; on Project papers it is a
      // normal button
      await go(page, '#/papers?show=projects'); assert.deepEqual(await gold(page), [], `${who} company page projects`);
      assert.equal(await count(page, '#app .btn:not(.primary)[data-act=share-document]'), 1);
      for (const show of ['department', 'company']) { await go(page, `#/papers?show=${show}`); assert.deepEqual(await gold(page), ['Share a document'], `${who} company page ${show}`); }
      assert.deepEqual(clean(page), []);
    } finally { await page.close(); }
  }
  // Share a document: the dialog picks who can see it from the filter, and the new document is listed under its filter
  const page = await open('admin', `#/dept/${DESIGN}/papers?show=department`);
  try {
    await page.click('#app [data-act=share-document]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=upload-document]')`);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=department]').value`), String(DESIGN));
    await page.type('#modal-root [name=title]', 'A8B shared from Papers');
    await page.eval(`(() => { const i = document.querySelector('#modal-root input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File(['%PDF-1.4 x'], 'a8b-share.pdf', { type: 'application/pdf' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && [...document.querySelectorAll('#app .file-row')].some((r) => r.textContent.includes('A8B shared from Papers'))`, 10000);
    assert.equal((await C.dmem.req('GET', `/api/departments/${DESIGN}/workspace`)).json.documents.filter((f) => f.title === 'A8B shared from Papers' && f.department_id === DESIGN).length, 1);
    await go(page, '#/papers?show=company');
    await page.click('#app [data-act=share-document]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=upload-document]')`);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=department]').value`), 'all');
    await page.click('#modal-root [data-act=modal-close]');
    // fix M5: from the company-wide Department documents a department must be chosen first; nothing is sent until it is
    await go(page, '#/papers?show=department');
    await page.click('#app [data-act=share-document]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=upload-document]')`);
    assert.deepEqual(await page.eval(`(() => { const s = document.querySelector('#modal-root [name=department]'); return [s.value, s.options[s.selectedIndex].textContent]; })()`), ['', 'Choose a department']);
    await page.type('#modal-root [name=title]', 'A8B no scope');
    await page.eval(`(() => { const i = document.querySelector('#modal-root input[type=file]'); const dt = new DataTransfer(); dt.items.add(new File(['%PDF-1.4 y'], 'a8b-none.pdf', { type: 'application/pdf' })); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`(document.querySelector('#modal-root .form-error')?.textContent || '').trim() === 'Choose who can see it.'`);
    assert.equal((await C.admin.req('GET', '/api/papers')).json.documents.some((x) => x.title === 'A8B no scope'), false, 'nothing was shared');
    await page.eval(`(() => { const s = document.querySelector('#modal-root [name=department]'); s.value = '${SITE}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await page.click('#modal-root [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form') && [...document.querySelectorAll('#app .file-row')].some((r) => r.textContent.includes('A8B no scope'))`, 10000);
    assert.equal((await C.admin.req('GET', '/api/papers')).json.documents.filter((x) => x.title === 'A8B no scope' && x.department_id === SITE).length, 1);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

// fix M2: a full list says so. 500 papers in Installation: its own tab holds the newest 200, the company-wide page the newest 500.
test('a list that hits its cap says "N+" and how to find older papers', { timeout: 60000 }, async () => {
  const ilead = (await C.ilead.req('GET', '/api/me')).json.user.id;
  withDb(demo.dataDir, (db) => {
    const st = db.prepare(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,project_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`);
    db.exec('BEGIN'); for (let i = 0; i < 500; i++) st.run(`cap-${i}.pdf`, `cap${i}.pdf`, 'application/pdf', 10, 'paper', `Cap paper ${i}`, INST, null, ilead, new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString()); db.exec('COMMIT');
  });
  const note = (n) => `Showing the newest ${n} papers. Older papers that belong to a project are on that project's Papers tab.`;
  let page = await open('ilead', `#/dept/${INST}/papers`);
  try {
    assert.equal(await page.eval(`document.querySelector('#app .papers-filter .tab.active .count')?.textContent`), '200+');
    assert.match(await page.eval(`document.querySelector('#app .tabs:not(.sub) .tab.active .count')?.textContent`), /^\d+\+$/);
    assert.equal(await page.eval(`document.querySelector('#app .papers-cap')?.textContent`), note(200));
    assert.equal(await count(page, '#app .file-row'), 200);
    await go(page, `#/dept/${INST}/papers?show=company`); assert.equal(await count(page, '#app .papers-cap'), 0, 'only under the papers list');
  } finally { await page.close(); }
  page = await open('admin', '#/papers?show=projects');
  try {
    assert.equal(await page.eval(`document.querySelector('#app .papers-filter .tab.active .count')?.textContent`), '500+');
    assert.equal(await page.eval(`document.querySelector('#app .papers-cap')?.textContent`), note(500));
  } finally { await page.close(); }
  // below the cap: no note, the plain count
  page = await open('dmem', `#/dept/${DESIGN}/papers`);
  try { assert.equal(await count(page, '#app .papers-cap'), 0); assert.match(await page.eval(`document.querySelector('#app .papers-filter .tab.active .count')?.textContent`), /^\d+$/); } finally { await page.close(); }
});

test('"Seen by" stays on file rows in the merged page; listing is not seeing', { timeout: 60000 }, async () => {
  const doc = (await C.dlead.req('GET', `/api/departments/${DESIGN}/workspace`)).json.documents.find((f) => f.title === 'A8B design doc');
  assert.equal((await C.ceo.req('GET', `/api/files/${doc.id}/view`)).status, 200);
  const page = await open('dlead', `#/dept/${DESIGN}/papers?show=department`);
  try {
    const line = await page.eval(`[...document.querySelectorAll('#app .file-row')].find((r) => r.textContent.includes('A8B design doc'))?.querySelector('.seen-line')?.textContent.trim()`);
    assert.match(line || '', /^Seen by Chief Executive · /);
    const m = await open('dmem', `#/dept/${DESIGN}/papers?show=department`);
    try { assert.equal(await count(m, '#app .seen-line'), 0, 'a member never sees the list'); } finally { await m.close(); }
    const views = withDb(demo.dataDir, (db) => db.prepare(`SELECT user_id FROM item_views WHERE entity_type='file' AND entity_id=?`).all(doc.id).length);
    assert.equal(views, 1, 'only the CEO opened it; drawing the list recorded nothing');
  } finally { await page.close(); }
});
