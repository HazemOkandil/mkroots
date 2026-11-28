// Task 29 browser checks (spec 7.6, 17.16): the coordinator's Setup screens and the Overview.
// Departments & tools has one Save and a leave-without-saving guard; People keeps the temporary password on screen with a Copy button that
// works without a secure context; Branding has no sign-in photo; "Checklist items"; My account asks for the new password twice;
// the Overview rings have a legend; Login activity names a wrong current password.
// Every check asserts real DOM state and the requests the page sends.
// Run: node --test --test-concurrency=1 tests/browser/setup.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, newUser, Client, DEMO, DEMO_PW } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const J = JSON.stringify;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LEAVE = 'You have unsaved changes in Departments & tools. Leave without saving?';
const SIGNED_OUT_ME = /status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } assert.deepEqual(demo.errors(), []); });

async function openApp(who = 'admin', size = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}
async function goHash(page, hash, ready) {
  await page.eval(`location.hash = ${J(hash)}`);
  await page.waitFor(ready, 10000);
  await page.settle();
}
const text = (page, sel) => page.eval(`(document.querySelector(${J(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const deptRow = (id) => withDb(demo.dataDir, (db) => db.prepare('SELECT name, modules FROM departments WHERE id=?').get(id));
const writes = (page, from, re) => page.requests.slice(from).filter((r) => r.method !== 'GET' && re.test(r.url));
const clean = (page, extra = []) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e) && !extra.some((re) => re.test(e)));

test('Departments & tools: one Save; unsaved changes arm beforeunload and an in-app leave confirm; a bad entry is highlighted; one PATCH saves all', { timeout: 120000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row')`);
    const saves = await page.eval(`[...document.querySelectorAll('#app button')].filter((b) => b.textContent.trim() === 'Save').length`);
    assert.equal(saves, 1, 'exactly one Save button on the page');
    assert.equal(await page.eval(`document.querySelectorAll('#app .btn.primary').length`), 1, 'the one gold button is Save');
    assert.equal(await text(page, '#app .btn.primary'), 'Save');
    // nothing changed yet: nothing is armed
    const idle = await page.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`);
    assert.equal(idle, false, 'beforeunload is not armed before a change');
    // a change arms the browser's leave prompt
    const design = await page.eval(`document.querySelector('.dept-row').dataset.deptId`);
    const orig1 = deptRow(Number(design));
    const nameSel = `.dept-row[data-dept-id="${design}"] input[name=name]`;
    await page.eval(`(() => { const i = document.querySelector(${J(nameSel)}); i.value = 'Design Renamed'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const armed = await page.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); const r = window.dispatchEvent(e); return { prevented: e.defaultPrevented, rv: e.returnValue, handler: typeof window.onbeforeunload }; })()`);
    assert.equal(armed.prevented, true, 'beforeunload is armed after a change: ' + J(armed));
    // an in-app move asks first, and keeps what was typed
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    assert.equal(await page.eval('location.hash'), '#/setup/departments', 'still on Departments & tools while asking');
    assert.equal(await page.eval(`document.querySelector(${J(nameSel)}).value`), 'Design Renamed', 'the typed name is kept');
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);
    await sleep(300);
    assert.equal(await page.eval('location.hash'), '#/setup/departments');
    assert.equal(await page.eval(`document.querySelector(${J(nameSel)}).value`), 'Design Renamed', 'Stay keeps the edit');
    // a bad entry: every tool of the second department switched off. Nothing is saved; that department is highlighted.
    const second = await page.eval(`document.querySelectorAll('.dept-row')[1].dataset.deptId`);
    const orig2 = deptRow(Number(second));
    await page.eval(`document.querySelectorAll('.dept-row[data-dept-id="${second}"] .mods input[type=checkbox]').forEach((c) => { if (c.checked) c.click(); })`);
    const before = page.requests.length;
    await page.click('#app form[data-form=save-departments] [type=submit]');
    await page.waitFor(`document.querySelector('#app form[data-form=save-departments] .form-error')?.textContent.trim() !== ''`, 5000);
    const secondName = await page.eval(`document.querySelector('.dept-row[data-dept-id="${second}"] input[name=name]').value`);
    assert.equal(await text(page, '#app form[data-form=save-departments] .form-error'), `${secondName}: Give the department at least one tool.`);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('.dept-row.has-error')].map((r) => r.dataset.deptId)`), [second], 'that department is highlighted');
    const sent = writes(page, before, /\/api\/departments/);
    assert.equal(sent.length, 1, 'one request: ' + J(sent)); assert.match(sent[0].url, /\/api\/departments$/); assert.equal(sent[0].method, 'PATCH');
    assert.deepEqual([deptRow(Number(design)), deptRow(Number(second))], [orig1, orig2], 'nothing was saved, not even the good entry');
    // fix it and save: one PATCH, both saved, the highlight and the guard are gone
    await page.eval(`document.querySelector('.dept-row[data-dept-id="${second}"] .mods input[type=checkbox]').click()`);
    const b2 = page.requests.length;
    await page.click('#app form[data-form=save-departments] [type=submit]');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent === 'Departments saved')`, 5000);
    await page.settle();
    assert.equal(writes(page, b2, /\/api\/departments/).length, 1, 'one PATCH for the whole page');
    assert.equal(deptRow(Number(design)).name, 'Design Renamed');
    assert.equal(deptRow(Number(second)).modules.split(',').length, 1);
    assert.equal(await page.eval(`document.querySelectorAll('.dept-row.has-error').length`), 0);
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`!!document.querySelector('.shell .stats .stat')`, 10000);
    assert.equal(await page.eval(`!!document.querySelector('#modal-root .modal')`), false, 'after saving, leaving asks nothing');
    // put the demo data back
    const admin = await as(demo, 'admin');
    assert.equal((await admin.req('PATCH', '/api/departments', { departments: [{ id: Number(design), name: orig1.name }, { id: Number(second), modules: orig2.modules.split(',') }] })).status, 200);
    assert.deepEqual(clean(page, [/status of 400 \(Bad Request\) \(http:\/\/127\.0\.0\.1:\d+\/api\/departments\)$/]), []);
  } finally { await page.close(); }
});

test('Departments & tools: Leave in the confirm goes where it was asked to', { timeout: 60000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row')`);
    await page.eval(`(() => { const i = document.querySelector('.dept-row input[name=name]'); i.value = 'Not kept'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.eval(`location.hash = '#/setup/people'`);
    await page.waitFor(`!!document.querySelector('#confirm-ok')`, 5000);
    await page.click('#confirm-ok');
    await page.waitFor(`location.hash === '#/setup/people' && !!document.querySelector('.shell table.tbl')`, 10000);
    await page.settle();
    assert.equal(await page.eval(`!!document.querySelector('.dept-row')`), false, 'the People page is showing');
    assert.equal(await page.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`), false, 'nothing is armed any more');
    assert.notEqual(deptRow(1).name, 'Not kept');
  } finally { await page.close(); }
});

// ---- fix round 1
const edit = (page, value) => page.eval(`(() => { const i = document.querySelector('.dept-row input[name=name]'); i.value = ${J(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const typed = (page) => page.eval(`document.querySelector('.dept-row input[name=name]')?.value`);
const armed = (page) => page.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`);
async function stay(page) { await page.click('#modal-root [data-act=modal-close]'); await page.waitFor(`!document.querySelector('#modal-root .modal')`); await sleep(300); }

test('Departments & tools: a link and the browser Back both ask; a link adds no history entry and Back keeps the page behind (Stay and Leave)', { timeout: 60000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row')`);
    await edit(page, 'Edited, not saved');
    const len = await page.eval('history.length');
    // a link (the People tab): asked before anything moves, so no history entry is made
    await page.click('.shell .tabs a.tab[href="#/setup/people"]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    assert.deepEqual([await page.eval('location.hash'), await typed(page), await page.eval('history.length')], ['#/setup/departments', 'Edited, not saved', len], 'link + Stay: same page, same typing, no entry');
    // the browser Back: asks, the address stays, and Stay keeps the typing
    await page.eval('history.back()');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await sleep(300);
    assert.equal(await page.eval('location.hash'), '#/setup/departments', 'the address stays while asking');
    await stay(page);
    assert.deepEqual([await page.eval('location.hash'), await typed(page)], ['#/setup/departments', 'Edited, not saved'], 'Back + Stay');
    // Back again, then Leave: it goes to the page behind (the Overview); Back from there returns to Departments & tools, asking nothing
    await page.eval('history.back()');
    await page.waitFor(`!!document.querySelector('#confirm-ok')`, 5000);
    await page.click('#confirm-ok');
    await page.waitFor(`location.hash === '#/overview' && !!document.querySelector('.shell .stats .stat')`, 10000);
    await page.eval('history.back()');
    await page.waitFor(`location.hash === '#/setup/departments' && !!document.querySelector('.dept-row')`, 10000);
    await sleep(300);
    assert.equal(await page.eval(`!!document.querySelector('#modal-root .modal')`), false, 'nothing unsaved any more, so nothing is asked');
    assert.notEqual(deptRow(1).name, 'Edited, not saved');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Departments & tools: after a page reload, Back with unsaved changes asks in the app and stays put; Leave goes to the previous page', { timeout: 60000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/overview', `!!document.querySelector('.shell .stats .stat')`);
    await goHash(page, '#/setup/people', `!!document.querySelector('.shell table.tbl')`);
    await page.eval('setTimeout(() => location.reload(), 50), 1');
    await sleep(1500);
    await page.waitFor(`location.hash === '#/setup/people' && !!document.querySelector('.shell table.tbl')`, 15000);
    await page.settle();
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row')`);
    await edit(page, 'Edited after reload');
    await page.eval('history.back()');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE, 'the in-app question, not the browser prompt');
    await sleep(400);
    assert.equal(await page.eval('location.hash'), '#/setup/departments', 'the address stays');
    assert.equal(await typed(page), 'Edited after reload');
    await stay(page);
    assert.deepEqual([await page.eval('location.hash'), await typed(page)], ['#/setup/departments', 'Edited after reload']);
    // Back once more and Leave: the previous page (People) opens
    await page.eval('history.back()');
    await page.waitFor(`!!document.querySelector('#confirm-ok')`, 5000);
    await page.click('#confirm-ok');
    await page.waitFor(`location.hash === '#/setup/people' && !!document.querySelector('.shell table.tbl')`, 10000);
    assert.equal(await page.eval('location.origin'), demo.base, 'still in DentFlow');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Departments & tools: Remove, Restore and Add department ask before dropping unsaved changes', { timeout: 90000 }, async () => {
  const admin = await as(demo, 'admin');
  // a hidden department to restore: it has a person, so removing it hides it
  const hid = await admin.req('POST', '/api/departments', { name: 'Hidden For Restore' });
  assert.equal(hid.status, 200, hid.text);
  await newUser(demo, admin, { role: 'member', department_id: hid.json.id });
  assert.equal((await admin.req('DELETE', `/api/departments/${hid.json.id}`)).json.hidden, true);
  const page = await openApp();
  try {
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row') && !!document.querySelector('[data-act=restore-department]')`);
    const first = await page.eval(`document.querySelector('.dept-row').dataset.deptId`), orig = deptRow(Number(first));
    await edit(page, 'Edited, not saved');
    const from = page.requests.length;
    // Remove
    await page.click(`.dept-row[data-dept-id="${first}"] [data-act=del-department]`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    // Restore
    await page.click(`[data-act=restore-department][data-id="${hid.json.id}"]`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    // Add department
    await page.type('form[data-form=add-department] [name=name]', 'Asked First');
    await page.click('form[data-form=add-department] [type=submit]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    assert.deepEqual(writes(page, from, /\/api\/departments/), [], 'Stay sends nothing');
    assert.equal(await typed(page), 'Edited, not saved', 'and keeps the unsaved change');
    assert.equal(await page.eval(`document.querySelector('form[data-form=add-department] [name=name]').value`), 'Asked First');
    assert.equal(await armed(page), true, 'still armed');
    // Add again and discard the changes: the department is added and the unsaved rename is dropped
    await page.click('form[data-form=add-department] [type=submit]');
    await page.waitFor(`!!document.querySelector('#confirm-ok')`, 5000);
    assert.equal(await text(page, '#confirm-ok'), 'Discard changes and add');
    await page.click('#confirm-ok');
    await page.waitFor(`[...document.querySelectorAll('.dept-row input[name=name]')].some((i) => i.value === 'Asked First')`, 10000);
    await page.settle();
    assert.equal(await typed(page), orig.name, 'the unsaved rename was dropped');
    assert.deepEqual(deptRow(Number(first)), orig);
    assert.equal(writes(page, from, /\/api\/departments/).length, 1, 'one POST');
    assert.equal(await armed(page), false);
    // tidy up
    const added = (await admin.req('GET', '/api/me')).json.all_departments.find((x) => x.name === 'Asked First');
    assert.equal((await admin.req('DELETE', `/api/departments/${added.id}`)).status, 200);
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Departments & tools: saving a dialog form (My account phone) keeps the page guarded; a notification refresh waits and Refresh asks', { timeout: 90000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/setup/departments', `!!document.querySelector('.dept-row')`);
    await edit(page, 'Edited, not saved');
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=my-phone]')`);
    await sleep(250);
    await page.type('#modal-root form[data-form=my-phone] [name=phone]', '+20 111');
    await page.click('#modal-root form[data-form=my-phone] [type=submit]');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent === 'Phone saved')`, 5000);
    await page.click('#modal-root form[data-form=change-password] [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);
    assert.equal(await armed(page), true, 'the page is still guarded after the dialog saved');
    // a notification arrives (8 wrong sign-ins for one email alert the coordinator): the poll shows "New updates" instead of redrawing
    const ghost = `ghost.${Date.now()}@dentflow.local`;
    for (let i = 0; i < 8; i++) await new Client(demo.base).login(ghost, 'x');
    await page.waitFor(`!!document.querySelector('#refresh-note')`, 25000);
    assert.equal(await typed(page), 'Edited, not saved', 'the typing survived the notification');
    // Refresh asks first
    await page.click('#refresh-note [data-act=apply-refresh]');
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    assert.equal(await typed(page), 'Edited, not saved');
    // and an in-app move still asks
    await page.eval(`location.hash = '#/overview'`);
    await page.waitFor(`!!document.querySelector('#modal-root .modal')`, 5000);
    assert.equal(await text(page, '#modal-root .modal .lead'), LEAVE);
    await stay(page);
    assert.equal(await typed(page), 'Edited, not saved');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('People: the temporary password stays in a read-only field with Copy until the dialog closes; Copy falls back to execCommand, then to select-and-hint; Phone field', { timeout: 90000 }, async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/setup/people', `!!document.querySelector('[data-act=new-user]')`);
    await page.click('[data-act=new-user]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=add-user]')`);
    await sleep(250);
    assert.equal(await page.eval(`!!document.querySelector('#modal-root form[data-form=add-user] input[name=phone]')`), true, 'a Phone field');
    assert.match(await page.eval(`document.querySelector('#modal-root input[name=phone]').closest('label').textContent`), /Phone/);
    const email = `copy.${Date.now()}@dentflow.local`;
    await page.type('#modal-root [name=name]', 'Copy Tester');
    await page.type('#modal-root [name=email]', email);
    await page.type('#modal-root [name=phone]', '+20 100 000 0000');
    await page.eval(`document.querySelector('#modal-root [name=send_email]').checked = false`);
    await page.click('#modal-root form[data-form=add-user] [type=submit]');
    await page.waitFor(`!!document.querySelector('#modal-root input[data-copy-field]')`, 8000);
    const pw = await page.eval(`document.querySelector('#modal-root input[data-copy-field]').value`);
    assert.ok(pw.length >= 8, 'a temporary password is shown');
    assert.equal(await page.eval(`document.querySelector('#modal-root input[data-copy-field]').readOnly`), true, 'read-only');
    assert.equal(await text(page, '#modal-root [data-act=copy-pw]'), 'Copy');
    // it is the real password: it signs in
    const c = new Client(demo.base);
    assert.equal((await c.login(email, pw)).status, 200, 'the shown password works');
    // never in a toast, never in the address
    assert.equal(await page.eval(`document.querySelector('#toast-root').textContent.includes(${J(pw)})`), false, 'not in a toast');
    assert.equal(await page.eval(`location.href.includes(${J(pw)})`), false);
    // still there after the 4 s a toast would last
    await sleep(4500);
    assert.equal(await page.eval(`document.querySelector('#modal-root input[data-copy-field]')?.value`), pw, 'still visible after 4.5 s');
    // the People list behind the dialog already shows the new person
    assert.equal(await page.eval(`document.querySelector('#app table.tbl').textContent.includes(${J(email)})`), true);
    // no secure context (another office PC over plain http): execCommand('copy') on the selected field
    await page.eval(`Object.defineProperty(window, 'isSecureContext', { configurable: true, get: () => false }); window.__cmds = []; document.execCommand = (c) => { window.__cmds.push([c, window.getSelection().toString() || (document.activeElement && document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd))]); return true; }`);
    await page.click('#modal-root [data-act=copy-pw]');
    await page.waitFor(`!!document.querySelector('#modal-root [data-act=copy-pw]').dataset.result`, 3000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [data-act=copy-pw]').dataset.result`), 'execCommand');
    assert.deepEqual(await page.eval('window.__cmds'), [['copy', pw]], 'the selected password was copied');
    // the function itself returns which way it copied
    assert.equal(await page.eval(`(async () => { const { copyText } = await import('/js/setup.js'); return copyText(${J(pw)}, document.querySelector('#modal-root input[data-copy-field]')); })()`), 'execCommand');
    // both fail: the text is left selected with the hint
    await page.eval(`document.execCommand = () => false; delete document.querySelector('#modal-root [data-act=copy-pw]').dataset.result`);
    await page.click('#modal-root [data-act=copy-pw]');
    await page.waitFor(`!!document.querySelector('#modal-root [data-act=copy-pw]').dataset.result`, 3000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [data-act=copy-pw]').dataset.result`), 'manual');
    assert.equal(await text(page, '#modal-root .copy-hint'), 'Select and copy the password');
    const sel = await page.eval(`(() => { const i = document.querySelector('#modal-root input[data-copy-field]'); return { active: document.activeElement === i, s: i.selectionStart, e: i.selectionEnd, len: i.value.length }; })()`);
    assert.deepEqual(sel, { active: true, s: 0, e: pw.length, len: pw.length }, 'the whole password is selected');
    assert.equal(await page.eval(`(async () => { const { copyText } = await import('/js/setup.js'); return copyText(${J(pw)}, document.querySelector('#modal-root input[data-copy-field]')); })()`), 'manual');
    // the dialog closes only when asked
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);
    assert.equal(await page.eval(`document.body.textContent.includes(${J(pw)})`), false, 'gone once the dialog is closed');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Branding: logo, company name and tagline; no sign-in photo control', async () => {
  const page = await openApp();
  try {
    await goHash(page, '#/setup/branding', `!!document.querySelector('form[data-form=branding]')`);
    const b = await page.eval(`({ name: !!document.querySelector('#app form[data-form=branding] [name=name]'), tagline: !!document.querySelector('#app form[data-form=branding] [name=tagline]'),
      logo: !!document.querySelector('#app form[data-form=branding-logo] input[type=file]'), files: document.querySelectorAll('#app input[type=file]').length,
      photo: !!document.querySelector('#app [data-form*=photo], #app [data-act*=photo]') || /photo/i.test(document.querySelector('#app .content, #app').innerText) })`);
    assert.deepEqual(b, { name: true, tagline: true, logo: true, files: 1, photo: false });
    assert.equal(await page.eval(`(async () => 'photo' in (await (await fetch('/api/branding')).json()))()`), false, 'the payload offers no photo');
  } finally { await page.close(); }
});

test('Checklist items: the Setup tab reads "Checklist items" and nothing says "Submission tasks" (admin and CEO)', async () => {
  for (const who of ['admin', 'ceo']) {
    const page = await openApp(who);
    try {
      await goHash(page, '#/setup/tasks', `!!document.querySelector('.shell .tabs .tab.active')`);
      assert.equal(await text(page, '.shell .tabs .tab.active'), 'Checklist items', who);
      const body = await page.eval('document.body.innerText');
      assert.ok(!/submission tasks?/i.test(body), `${who}: no "Submission tasks" on the page`);
      assert.ok(/No checklist items yet\.|checklist item/i.test(body), `${who}: the page talks about checklist items`);
      assert.ok(body.includes('Mood Board') && !body.includes('Moat Board'), 'U13 wording kept');
    } finally { await page.close(); }
  }
});

test('My account: two new-password fields; a mismatch says so and sends nothing', async () => {
  const page = await openApp('dmem');
  try {
    await page.click('[data-act=my-account]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=change-password]')`);
    await sleep(250);
    const f = await page.eval(`[...document.querySelectorAll('#modal-root form[data-form=change-password] input[type=password]')].map((i) => [i.name, i.closest('label').textContent.trim(), i.autocomplete])`);
    assert.equal(f.length, 3, J(f));
    assert.deepEqual(f.map((x) => x[0]), ['current', 'next', 'next2']);
    assert.match(f[2][1], /again/i);
    await page.type('#modal-root [name=current]', DEMO_PW);
    await page.type('#modal-root [name=next]', 'NewPass!2026a');
    await page.type('#modal-root [name=next2]', 'NewPass!2026b');
    const before = page.requests.length;
    await page.click('#modal-root form[data-form=change-password] [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root form[data-form=change-password] .form-error')?.textContent.trim() !== ''`);
    assert.equal(await text(page, '#modal-root form[data-form=change-password] .form-error'), 'The two passwords are not the same.');
    await sleep(300);
    assert.equal(page.requests.slice(before).filter((r) => /\/api\/me\/password/.test(r.url)).length, 0, '0 requests');
    assert.equal((await new Client(demo.base).login(DEMO.dmem, DEMO_PW)).status, 200, 'the password is unchanged');
  } finally { await page.close(); }
});

test('Overview: every ring has a legend item (label and number) in the U4 wording; at 390 the numbers sit in 2 equal columns', async () => {
  // fix round 1: a department with a checklist item but no active project (Sales in the demo) says so instead of "0 verified submissions"
  const admin = await as(demo, 'admin');
  const sales = (await admin.req('GET', '/api/me')).json.departments.find((x) => x.key === 'sales');
  assert.equal(sales.projects, 0, 'Sales has no active project in the demo data');
  const tpl = await admin.req('POST', '/api/templates', { department_id: sales.id, name: 'Signed quotation' });
  assert.equal(tpl.status, 200, tpl.text);
  const page = await openApp();
  try {
    await goHash(page, '#/overview', `!!document.querySelector('.dept-chip .ring')`);
    const chips = await page.eval(`[...document.querySelectorAll('.dept-chip')].map((c) => ({ name: c.querySelector('.name').textContent, rings: c.querySelectorAll('.ring').length, items: [...c.querySelectorAll('.legend-item')].map((li) => ({ label: li.querySelector('.lg-label')?.textContent.trim(), n: li.querySelector('.lg-n')?.textContent.trim() })), title: c.getAttribute('title') || '', aria: c.getAttribute('aria-label') || '' }))`);
    assert.ok(chips.length >= 5, J(chips));
    for (const c of chips) {
      assert.equal(c.rings, 1);
      assert.equal(c.items.length, 1, 'one legend item per ring: ' + J(c));
      assert.ok(c.items[0].label && /\d/.test(c.items[0].n || ''), 'label and number: ' + J(c));
      assert.match(`${c.items[0].n} ${c.items[0].label}`, /^\d+ of \d+ checklist items verified$|^\d+ verified submissions?$|^\d+ checklist items? · no active projects$/, J(c));
      assert.doesNotMatch(c.title + c.aria, /submissions verified/, 'the old wording is gone: ' + J(c));
    }
    assert.ok(chips.some((c) => /checklist items verified/.test(c.items[0].label)), 'Design (with checklist items) uses the checklist wording');
    const s = chips.find((c) => c.name === sales.name);
    assert.deepEqual(s.items[0], { label: 'checklist item · no active projects', n: '1' }, J(s));
    assert.equal(s.title, '1 checklist item · no active projects');
    assert.equal((await admin.req('DELETE', `/api/templates/${tpl.json.id}`)).status, 200);
    await page.setViewport(390, 844, true);
    await page.settle();
    const g = await page.eval(`(() => { const s = getComputedStyle(document.querySelector('.stats')); const cols = s.gridTemplateColumns.split(' ').filter(Boolean); return { display: s.display, cols, w: [...document.querySelectorAll('.stats .stat')].map((e) => Math.round(e.getBoundingClientRect().width)) }; })()`);
    assert.equal(g.display, 'grid'); assert.equal(g.cols.length, 2, J(g));
    assert.ok(Math.abs(parseFloat(g.cols[0]) - parseFloat(g.cols[1])) <= 1 && g.w.every((w) => Math.abs(w - g.w[0]) <= 1), 'equal columns: ' + J(g));
  } finally { await page.close(); }
});

test('Login activity: a pw_change_failed row reads "wrong current password (My account)" and counts as a wrong password', async () => {
  const mem = await as(demo, 'smem');
  const r = await mem.req('POST', '/api/me/password', { current: 'not-my-password', next: 'Whatever!2026a' });
  assert.equal(r.status, 400, r.text);
  const page = await openApp();
  try {
    await goHash(page, '#/logins/signins', `!!document.querySelector('#login-table tr[data-ev=pw_change_failed]')`);
    const cell = await page.eval(`(() => { const td = document.querySelector('#login-table tr[data-ev=pw_change_failed] td:nth-child(3)'); return { text: td.textContent, cls: td.className }; })()`);
    assert.equal(cell.text, 'wrong current password (My account)');
    assert.match(cell.cls, /\bred\b/);
    await page.click('[data-filter=login-failed]');
    await sleep(200);
    const shown = await page.eval(`[...document.querySelectorAll('#login-table tbody tr')].filter((r) => !r.classList.contains('hide')).map((r) => r.dataset.ev)`);
    assert.ok(shown.includes('pw_change_failed'), 'the wrong-passwords filter keeps it: ' + J(shown));
    assert.ok(shown.every((e) => e === 'failed' || e === 'pw_change_failed'), J(shown));
    // typing in the text filter keeps the same rule
    await page.type('[data-filter=login-text]', 'site');
    await sleep(200);
    const typed = await page.eval(`[...document.querySelectorAll('#login-table tbody tr')].filter((r) => !r.classList.contains('hide')).map((r) => r.dataset.ev)`);
    assert.ok(typed.includes('pw_change_failed') && typed.every((e) => e === 'failed' || e === 'pw_change_failed'), J(typed));
  } finally { await page.close(); }
});

test('Backup: "Run backup now" answers at once, asks /api/settings every 5 s until the result is in, and stops when the page is left (Task 31)', { timeout: 120000 }, async () => {
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-bk-'));
  try {
    const admin = await as(demo, 'admin');
    assert.equal((await admin.req('PATCH', '/api/settings', { backup_dir: dir })).status, 200);
    const page = await openApp();
    try {
      await goHash(page, '#/setup/backup', `!!document.querySelector('[data-act=run-backup]')`);
      assert.equal(await text(page, '[data-act=run-backup]'), 'Run backup now');
      const from = page.requests.length;
      await page.click('[data-act=run-backup]');
      await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'Backup started')`, 5000);
      assert.equal(await page.eval(`document.querySelector('[data-act=run-backup]').disabled`), true, 'off while it runs');
      await page.waitFor(`(document.getElementById('backup-last')?.textContent || '').includes('database saved')`, 15000);
      await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'Backup done')`, 3000);
      assert.equal(await page.eval(`document.querySelector('[data-act=run-backup]').disabled`), false);
      const polls = page.requests.slice(from).filter((r) => r.method === 'GET' && /\/api\/settings$/.test(r.url));
      assert.ok(polls.length >= 1 && polls.length <= 2, `asked ${polls.length} time(s)`);
      assert.equal(writes(page, from, /\/api\/backup\/run$/).length, 1);
      // a second run, then the page is left at once: no more asking
      await page.click('[data-act=run-backup]');
      await page.waitFor(`document.querySelectorAll('#toast-root .toast').length > 0 && [...document.querySelectorAll('#toast-root .toast')].filter((t) => t.textContent.trim() === 'Backup started').length >= 1`, 5000);
      await goHash(page, '#/setup/tasks', `!!document.querySelector('.tabs .tab.active[href="#/setup/tasks"]')`);
      const left = page.requests.length;
      await sleep(6500);
      assert.equal(page.requests.slice(left).filter((r) => /\/api\/settings$/.test(r.url)).length, 0, 'leaving the page stops the polling');
      assert.deepEqual(clean(page), []);
    } finally { await page.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('Email categories (Installation 1.6): Service & warranty has its own box, and a save keeps the stored types the page does not show', { timeout: 120000 }, async () => {
  const admin = await as(demo, 'admin');
  assert.equal((await admin.req('PATCH', '/api/settings', { email_types: 'requests,site_digest' })).status, 200);
  const page = await openApp();
  try {
    const F = 'form[data-form=settings-email2]';
    await goHash(page, '#/setup/email', `!!document.querySelector('${F} [name=type_service]')`);
    const box = await page.eval(`(() => { const l = document.querySelector('${F} [name=type_service]').closest('label'); return { b: l.querySelector('b').textContent, small: l.querySelector('small').textContent, on: l.querySelector('input').checked }; })()`);
    assert.deepEqual(box, { b: 'Service & warranty', small: 'Warranty and service-due emails', on: false }, 'unticked while the stored list lacks it');
    assert.equal(await page.eval(`document.querySelector('${F} [name=type_requests]').checked`), true);
    assert.equal(await page.eval(`document.querySelector('${F} [name=type_keep]').value`), 'site_digest', 'the unseen type travels with the form');
    await page.click(`${F} [name=type_service]`);
    await page.click(`${F} [type=submit]`);
    const until = Date.now() + 8000; let stored = '';
    while (Date.now() < until) {
      if (await page.eval(`!!document.querySelector('#modal-root #confirm-ok')`)) await page.click('#modal-root #confirm-ok'); // some other test left an account stuck: confirm the domains as they are
      stored = (await admin.req('GET', '/api/settings')).json.email_types;
      if (stored !== 'requests,site_digest') break;
      await sleep(150);
    }
    assert.equal(stored, 'requests,service,site_digest', 'the ticked boxes in page order, then the type the page does not show');
    // and the page now shows the box ticked
    await goHash(page, '#/setup/email', `!!document.querySelector('${F} [name=type_service]')`);
    assert.equal(await page.eval(`document.querySelector('${F} [name=type_service]').checked`), true);
    // M-8: a stored empty list means "email nothing": every box unticked
    assert.equal((await admin.req('PATCH', '/api/settings', { email_types: '' })).status, 200);
    await goHash(page, '#/setup/people', `!!document.querySelector('[data-act=new-user]')`);
    await goHash(page, '#/setup/email', `!!document.querySelector('${F} [name=type_service]')`);
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('${F} input[type=checkbox][name^=type_]')].filter((x) => x.checked).map((x) => x.name)`), []);
    assert.equal((await admin.req('PATCH', '/api/settings', { email_types: 'requests,problems,submissions,service' })).status, 200);
  } finally { await page.close(); }
});
test('Company email only (C5): Email tab saves normalised domains and says how many accounts are stuck; People lists them with a Change email button; an empty list is refused', { timeout: 120000 }, async () => {
  const DEMO_DOMAINS = 'mk-roots.com,dentflow.local';
  const admin = await as(demo, 'admin');
  assert.equal((await admin.req('PATCH', '/api/settings', { email_domains: DEMO_DOMAINS + ',partner.test' })).status, 200);
  const design = (await admin.req('GET', '/api/me')).json.departments.find((x) => x.key === 'design').id;
  const made = await admin.req('POST', '/api/users', { name: 'Stuck Partner', email: 'ui.blocked@partner.test', role: 'member', department_id: design, password: 'TempUser!2026a' });
  assert.equal(made.status, 200, made.text);
  const coord = await admin.req('POST', '/api/users', { name: 'Second Coordinator', email: 'coord2@partner.test', role: 'admin', password: 'TempUser!2026a' });
  assert.equal(coord.status, 200, coord.text);
  const page = await openApp();
  try {
    // nobody is stuck yet: no warning on People, and the one gold button is Add person
    await goHash(page, '#/setup/people', `!!document.querySelector('[data-act=new-user]')`);
    assert.equal(await page.eval(`!!document.querySelector('[data-blocked-accounts]')`), false, 'no warning while every address is allowed');
    // Email tab: the field, normalised on save, the answer names the stuck account
    await goHash(page, '#/setup/email', `!!document.querySelector('form[data-form=settings-email2] [name=email_domains]')`);
    assert.equal(await page.eval(`document.querySelector('form[data-form=settings-email2] [name=email_domains]').value`), DEMO_DOMAINS + ',partner.test');
    assert.equal(await page.eval(`document.querySelector('form[data-form=settings-email2] [name=email_domains]').closest('label').textContent.trim()`), 'Company email domains');
    await page.eval(`(() => { const i = document.querySelector('form[data-form=settings-email2] [name=email_domains]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.type('form[data-form=settings-email2] [name=email_domains]', ' @MK-Roots.com , dentflow.local ');
    assert.equal(await page.eval(`import('/js/core.js').then((m) => m.S.dirty)`), true, 'typing in the field marks the page as having unsaved changes (the Task 29 guard)');
    // F22 (final review): the narrower list would shut someone out, so the page asks first, naming how many; Cancel saves nothing and keeps
    // what was typed; "Save anyway" saves
    const ASK = "1 account will be signed out and can't sign in until its email is changed or this list is corrected.";
    let from = page.requests.length;
    await page.click('form[data-form=settings-email2] [type=submit]');
    await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`, 6000);
    assert.equal(await text(page, '#modal-root .lead'), ASK);
    assert.equal(await text(page, '#modal-root #confirm-ok'), 'Save anyway');
    await page.click('#modal-root [data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`, 3000);
    assert.equal((await admin.req('GET', '/api/settings')).json.email_domains, DEMO_DOMAINS + ',partner.test', 'Cancel: nothing saved');
    assert.equal(await page.eval(`document.querySelector('form[data-form=settings-email2] [name=email_domains]').value`), ' @MK-Roots.com , dentflow.local ', 'and the typed list stays');
    assert.equal(writes(page, from, /\/api\/settings$/).length, 1, 'only the dry run was sent');
    // re-review 5: nothing was saved, so the typed list is still unsaved work (the unsaved-changes guard stays on)
    assert.equal(await page.eval(`import('/js/core.js').then((m) => m.S.dirty && [...m.S.dirtyForms].some((x) => x.isConnected && x.dataset.form === 'settings-email2'))`), true, 'Cancel keeps the form marked as unsaved');
    from = page.requests.length;
    await page.click('form[data-form=settings-email2] [type=submit]');
    await page.waitFor(`!!document.querySelector('#modal-root #confirm-ok')`, 6000);
    await page.click('#modal-root #confirm-ok');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === "Saved. 1 account can't sign in until the email is changed (see People).")`, 6000);
    assert.equal(writes(page, from, /\/api\/settings$/).length, 2, 'the dry run, then one PATCH that saves');
    assert.equal((await admin.req('GET', '/api/settings')).json.email_domains, DEMO_DOMAINS);
    // an empty list is refused by the server, nothing changes (the browser's own "required" is lifted to reach the server)
    await goHash(page, '#/setup/email', `!!document.querySelector('form[data-form=settings-email2] [name=email_domains]')`);
    await page.eval(`(() => { const i = document.querySelector('form[data-form=settings-email2] [name=email_domains]'); i.required = false; i.value = '  '; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.click('form[data-form=settings-email2] [type=submit]');
    await page.waitFor(`document.querySelector('form[data-form=settings-email2] .form-error')?.textContent.trim() !== ''`, 5000);
    assert.equal(await text(page, 'form[data-form=settings-email2] .form-error'), 'Enter at least one company email domain, for example mk-roots.com.');
    assert.equal((await admin.req('GET', '/api/settings')).json.email_domains, DEMO_DOMAINS, 'unchanged after the refusal');
    // Overview (coordinator only): a notice counts the stuck accounts and links to People (the coordinator's own off-list address is not counted)
    await goHash(page, '#/overview', `!!document.querySelector('[data-blocked-notice]')`);
    assert.equal(await text(page, '[data-blocked-notice]'), "1 account can't sign in until its email is changed. Open People in Setup");
    assert.equal(await page.eval(`document.querySelector('[data-blocked-notice] a').getAttribute('href')`), '#/setup/people');
    await page.click('[data-blocked-notice] a');
    await page.waitFor(`location.hash === '#/setup/people' && !!document.querySelector('[data-blocked-accounts]')`, 8000);
    // People: the warning names the stuck account, offers Change email, and adds no second gold button
    await goHash(page, '#/setup/people', `!!document.querySelector('[data-blocked-accounts]')`);
    const coordRow = await page.eval(`(() => { const r = [...document.querySelectorAll('#app table.tbl tbody tr')].find((x) => x.textContent.includes('coord2@partner.test')); return r ? r.textContent.replace(/\\s+/g, ' ') : ''; })()`);
    assert.ok(coordRow.includes('Alerts and password resets are not sent to this address.') && !coordRow.includes("can't sign in"), 'the coordinator row: hint, not the red word: ' + coordRow);
    const w = await text(page, '[data-blocked-accounts]');
    assert.ok(w.startsWith("These accounts can't sign in until their email is changed"), w);
    assert.ok(w.includes('ui.blocked@partner.test') && w.includes('Stuck Partner'), w);
    assert.ok(!w.includes('admin@dentflow.local'), 'the coordinator can sign in, so is not listed');
    assert.equal(await page.eval(`document.querySelectorAll('[data-blocked-accounts] .btn.primary').length`), 0, 'the warning has no gold button');
    assert.equal(await page.eval(`document.querySelectorAll('#app .btn.primary').length`), 1, 'one gold button: Add person');
    assert.equal(await text(page, '#app .btn.primary'), 'Add person');
    assert.equal(await text(page, '[data-blocked-accounts] [data-act=edit-user]'), 'Change email');
    assert.equal(await page.eval(`[...document.querySelectorAll('#app table.tbl tbody tr')].filter((r) => r.textContent.includes("can't sign in")).length`), 1, 'the table row says it too');
    // saving something else for a stuck person works, and a warning toast says they still can't sign in (M6)
    await page.click('[data-blocked-accounts] [data-act=edit-user]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-user]')`);
    await sleep(250);
    await page.eval(`document.querySelector('#modal-root form[data-form=edit-user] [name=name]').value = 'Stuck Partner Two'`);
    await page.click('#modal-root form[data-form=edit-user] [type=submit]');
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === "Stuck Partner Two can't sign in until their email is changed.")`, 6000);
    await page.waitFor(`!document.querySelector('#modal-root .modal') && !!document.querySelector('[data-blocked-accounts]')`, 6000);
    // Change email -> the usual Edit dialog; a wrong domain is refused in the dialog, a company address fixes it and the warning goes
    await page.click('[data-blocked-accounts] [data-act=edit-user]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-user]')`);
    await sleep(250);
    await page.eval(`(() => { const i = document.querySelector('#modal-root form[data-form=edit-user] [name=email]'); i.value = 'still.wrong@gmail.com'; })()`);
    await page.click('#modal-root form[data-form=edit-user] [type=submit]');
    await page.waitFor(`document.querySelector('#modal-root form[data-form=edit-user] .form-error')?.textContent.trim() !== ''`, 5000);
    assert.equal(await text(page, '#modal-root form[data-form=edit-user] .form-error'), 'Use a company email address (@mk-roots.com or @dentflow.local).');
    await page.eval(`document.querySelector('#modal-root form[data-form=edit-user] [name=email]').value = 'ui.fixed@mk-roots.com'`);
    await page.click('#modal-root form[data-form=edit-user] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root .modal') && !document.querySelector('[data-blocked-accounts]')`, 8000);
    assert.equal(withDb(demo.dataDir, (db) => db.prepare('SELECT email FROM users WHERE id=?').get(made.json.id).email), 'ui.fixed@mk-roots.com');
    assert.deepEqual(clean(page, [/status of 400/]), []);
  } finally { await page.close(); await admin.req('PATCH', '/api/settings', { email_domains: DEMO_DOMAINS }); }
});