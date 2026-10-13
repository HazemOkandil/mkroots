// Task 28 browser checks: Accounting and Finance usability (spec §7.5).
// Arabic accounting screens are fully Arabic (journal, entry form, toasts, errors; directional icons mirrored); the journal form has
// Debit/Credit headings, an account picker at least 280 px wide, a searchable cost-centre picker with the Medical Devices sector first
// (it still submits the cost-centre id), and a one-line balance warning; the P&L dates are labelled From/To; the Finance entry banner;
// the jump-to-project control shows names; the phone menu has words. Every check asserts real DOM state.
// Run: node --test --test-concurrency=1 tests/browser/accounting-ui.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { withDb } from '../helpers/db.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

const J = JSON.stringify;
let edge, demo, ceo, A, SECTOR, accDept;
before(async () => {
  edge = await launchEdge(); demo = await startDemo({ testCopy: false });
  ceo = await as(demo, 'ceo');
  A = (await ceo.req('GET', '/api/acc/accounts')).json;
  SECTOR = A.cost_centers.find((c) => c.kind === 'sector');
  accDept = (await (await as(demo, 'acc')).req('GET', '/api/me')).json.user.department_id;
});
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openApp(who = 'ceo', size = {}) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(demo.base + '/');
  await signIn(page, demo, who);
  return page;
}
async function openFinance(page, lang, sub) {
  await page.eval(`localStorage.setItem('df_fin_lang', '${lang}')`);
  await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
  await page.eval(`location.hash = '#/finance/${sub}'`);
  await page.waitFor(`document.querySelector('.fin')?.getAttribute('lang') === '${lang}' && ${sub === 'overview' ? `!!document.querySelector('.faccts')` : sub === 'projects' ? `document.querySelectorAll('.fpc').length > 0` : `!!document.querySelector('.fin-legacy')`}`, 10000);
  await page.settle();
}
const realErrors = (page) => page.consoleErrors.filter((e) => !/status of 401/.test(e));
// the Arabic check sends an entry the server refuses on purpose (its error message is what is checked)
const refusedOnPurpose = (e) => /status of 400 \(Bad Request\) \(http:\/\/127\.0\.0\.1:\d+\/api\/acc\/entries\)$/.test(e);

// Latin letter runs of 3 or more in what a person sees (text, placeholders, labels, the chosen option of a select), outside .latin-ok
// (account numbers, the app's name Roots, and names or other text people typed: project, person, company and account names, memos).
// Nothing is exempt by its spelling: a bare "Roots" outside .latin-ok counts as a Latin word (C12).
const LATIN_AUDIT = (sels) => `(() => {
  const roots = ${J(sels)}.flatMap((s) => [...document.querySelectorAll(s)]);
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  const skip = (e) => !!e.closest('.latin-ok, script, style, datalist, option, [hidden]');
  const bad = [], check = (t, where) => { if (/[A-Za-z]{3,}/.test(String(t))) bad.push(where + ': ' + JSON.stringify(String(t).trim().slice(0, 90))); };
  for (const root of roots) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) { const p = n.parentElement; if (!n.textContent.trim() || !p || skip(p) || !vis(p)) continue; check(n.textContent, p.tagName.toLowerCase() + (typeof p.className === 'string' && p.className ? '.' + p.className.trim().split(/\\s+/).join('.') : '')); }
    for (const e of [root, ...root.querySelectorAll('*')]) { if (skip(e) || !vis(e)) continue;
      for (const a of ['placeholder', 'aria-label', 'title']) if (e.hasAttribute(a)) check(e.getAttribute(a), e.tagName.toLowerCase() + '[' + a + ']');
      if (e.tagName === 'SELECT' && e.selectedOptions[0] && !e.selectedOptions[0].classList.contains('latin-ok')) check(e.selectedOptions[0].text, 'select'); }
  }
  return bad; })()`;
// every arrow or chevron is a directional icon, and on a right-to-left screen it points the other way
const ICONS = (sel) => `[...document.querySelectorAll(${J(sel)})].filter((s) => s.getBoundingClientRect().width > 0).map((s) => ({ href: s.querySelector('use')?.getAttribute('href'), dir: s.classList.contains('dir'), t: getComputedStyle(s).transform, rtl: getComputedStyle(s.parentElement).direction === 'rtl' }))`;

const FORM = 'form[data-form=entry]';
// the dialog is open and has put the cursor in its first field (it does so a moment after opening; typing before that would be overtaken)
const FORM_READY = (extra = '') => `!!document.querySelector('${FORM}${extra}') && !!document.activeElement?.closest?.('${FORM}${extra}')`;
const setLine = (page, i, { account, debit = '', credit = '' }) => page.eval(`(() => { const r = document.querySelectorAll('${FORM} .jl')[${i}], a = r.querySelector('[name=account]');
  if (${J(account)} !== undefined) { a.value = [...a.options].find((o) => o.textContent.startsWith(${J(account)} + ' ')).value; a.dispatchEvent(new Event('change', { bubbles: true })); }
  for (const [k, v] of [['debit', ${J(String(debit))}], ['credit', ${J(String(credit))}]]) { const x = r.querySelector('[name=' + k + ']'); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
const picker = (i) => `document.querySelectorAll('${FORM} .jl')[${i}].querySelector('.ccp')`;
const pickerState = (page, i) => page.eval(`(() => { const p = ${picker(i)}, inp = p.querySelector('[role=combobox]'), list = p.querySelector('[role=listbox]');
  const shown = [...list.querySelectorAll('[role=option]')].filter((o) => !o.hidden);
  return { value: p.querySelector('input[type=hidden][name=cc]').value, text: inp.value, open: !list.hidden && list.getBoundingClientRect().height > 0, expanded: inp.getAttribute('aria-expanded'),
    active: inp.getAttribute('aria-activedescendant') || '', shown: shown.map((o) => ({ id: o.id, v: o.dataset.v, t: o.textContent.trim(), sel: o.getAttribute('aria-selected') })) }; })()`);
const typeInPicker = async (page, i, text) => { await page.eval(`${picker(i)}.querySelector('[role=combobox]').setAttribute('id', 'ccp-test-${i}')`); await page.type(`#ccp-test-${i}`, text); };
// the balance warning: one line of text
const BALANCE = `(() => { const b = document.querySelector('${FORM} .jl-balance'); if (!b) return null; const s = getComputedStyle(b), lh = parseFloat(s.lineHeight);
  return { text: b.textContent.trim(), h: b.getBoundingClientRect().height, lh, lhNum: Number.isFinite(lh) }; })()`;
const oneLine = (b, where) => { assert.ok(b && b.text, `${where}: the balance warning shows: ${J(b)}`); assert.ok(b.lhNum, `${where}: a numeric line-height: ${J(b)}`); assert.ok(b.h > 0 && b.h <= 1.6 * b.lh, `${where}: one line (${b.h}px for a ${b.lh}px line): ${J(b)}`); };

// ------------------------------------------------------------------------------------------------ Arabic
test('Arabic: the journal, the entry form, its error and the toast have no Latin words; directional icons are mirrored (Finance and DentFlow)', async () => {
  const page = await openApp('ceo');
  try {
    await openFinance(page, 'ar', 'journal');
    await page.waitFor(`document.querySelectorAll('.fin .item').length > 3`);
    assert.deepEqual(await page.eval(LATIN_AUDIT(['.fin'])), [], 'the Finance journal in Arabic');
    // C12: the way back names the app in Latin letters, marked .latin-ok, inside the Arabic label
    assert.deepEqual(await page.eval(`(() => { const b = document.querySelector('.fin-back span:not(.latin-ok)'); return { text: b.textContent, latin: [...b.querySelectorAll('.latin-ok')].map((e) => [e.textContent, e.dir]) }; })()`), { text: 'العودة إلى Roots', latin: [['Roots', 'ltr']] });
    const icons = await page.eval(ICONS('.fin svg.i'));
    const arrows = icons.filter((i) => /arrow|chevron/.test(i.href));
    assert.ok(arrows.length >= 1, `the Back arrow is there: ${J(icons)}`);
    for (const i of arrows) { assert.equal(i.dir, true, `a directional icon: ${J(i)}`); assert.equal(i.rtl, true, J(i)); assert.equal(i.t, 'matrix(-1, 0, 0, 1, 0, 0)', `mirrored: ${J(i)}`); }

    // the entry form, an error from the server, the balance warning, then the success toast
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    assert.deepEqual(await page.eval(LATIN_AUDIT(['#modal-root'])), [], 'the empty entry form in Arabic');
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('${FORM} .jtable thead th')].map((t) => t.textContent.trim()).filter(Boolean)`), ['الحساب', 'مركز التكلفة', 'بيان السطر', 'مدين', 'دائن']);
    await page.type(`${FORM} [name=memo]`, 'قيد اختبار المهمة 28');
    await setLine(page, 0, { account: '1232', debit: 10 });
    await setLine(page, 1, { account: '2113', credit: 5 }); // customer advances: a sector or a project
    oneLine(await page.eval(BALANCE), 'ar');
    assert.equal((await page.eval(BALANCE)).text, 'غير متوازن بمقدار 5.00');
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`document.querySelector('${FORM} .form-error').textContent.trim() !== ''`);
    assert.match(await page.eval(`document.querySelector('${FORM} .form-error').textContent`), /[؀-ۿ]/, 'the error is Arabic');
    assert.deepEqual(await page.eval(LATIN_AUDIT(['#modal-root'])), [], 'the form with its error and warning');
    // typing into the cost-centre picker in Arabic still finds the sector by its English word, and shows its Arabic name
    await typeInPicker(page, 1, 'Med');
    const ar = await pickerState(page, 1);
    assert.equal(ar.shown[0]?.v, String(SECTOR.id), J(ar)); assert.equal(ar.shown[0].t, 'قطاع الأجهزة الطبية', J(ar));
    assert.deepEqual(await page.eval(LATIN_AUDIT(['#modal-root'])), [], 'the open picker list');
    // the list lines up with the box on the reading side (its right edge in Arabic)
    const edge = await page.eval(`(() => { const p = ${picker(1)}, a = p.querySelector('[role=combobox]').getBoundingClientRect(), b = p.querySelector('[role=listbox]').getBoundingClientRect(); return { box: Math.round(a.right), list: Math.round(b.right), w: b.width }; })()`);
    assert.ok(Math.abs(edge.box - edge.list) <= 1 && edge.w >= 280, J(edge));
    await page.press('Escape');
    assert.equal(await page.eval(`!!document.querySelector('${FORM}')`), true, 'Escape closes the list, not the dialog');
    assert.equal((await pickerState(page, 1)).open, false);
    await typeInPicker(page, 1, 'Med'); await page.press('Enter');
    assert.deepEqual([(await pickerState(page, 1)).value, (await pickerState(page, 1)).text], [String(SECTOR.id), 'قطاع الأجهزة الطبية']);
    await setLine(page, 1, { credit: 10 });
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'تم إرسال القيد للمراجعة')`);
    assert.deepEqual(await page.eval(LATIN_AUDIT(['#toast-root'])), [], 'the toast');
    await page.waitFor(`!document.querySelector('#modal-root .modal') && document.querySelectorAll('.fin .item').length > 3`);
    assert.deepEqual(await page.eval(LATIN_AUDIT(['.fin'])), [], 'the journal with the new draft');
    for (const sub of ['accounts', 'trial', 'pnl']) {
      await openFinance(page, 'ar', sub);
      assert.deepEqual(await page.eval(LATIN_AUDIT(['.fin'])), [], `${sub} in Arabic`);
    }
    // the ledger dialog
    await openFinance(page, 'ar', 'accounts');
    await page.eval(`document.querySelector('[data-act=acc-ledger]').setAttribute('id', 'ledger-1')`);
    await page.click('#ledger-1');
    await page.waitFor(`!!document.querySelector('.modal table.tbl')`);
    assert.deepEqual(await page.eval(LATIN_AUDIT(['#modal-root'])), [], 'the ledger in Arabic');
    await page.click('[data-act=modal-close]');
    assert.deepEqual(realErrors(page).filter((e) => !refusedOnPurpose(e)), []);
  } finally { await page.close(); }

  // DentFlow's own Accounting tab (Arabic by default) as the accounting member
  const acc = await openApp('acc');
  try {
    await acc.eval(`location.hash = '#/dept/${accDept}/accounting'`);
    await acc.waitFor(`document.querySelectorAll('.ar .item').length > 3`);
    assert.deepEqual(await acc.eval(LATIN_AUDIT(['.ar'])), [], 'the DentFlow journal in Arabic');
    for (const i of (await acc.eval(ICONS('.ar svg.i'))).filter((x) => /arrow|chevron/.test(x.href))) assert.equal(i.t, 'matrix(-1, 0, 0, 1, 0, 0)', J(i));
    await acc.click('[data-act=new-entry]');
    await acc.waitFor(FORM_READY());
    await acc.eval(`(() => { const f = document.querySelector('${FORM}'); f.noValidate = true; const i = f.querySelector('[name=date]'); i.type = 'text'; i.value = '2026-02-30'; f.querySelector('[name=memo]').value = 'x'; })()`);
    await acc.click(`${FORM} [type=submit]`);
    await acc.waitFor(`document.querySelector('${FORM} .form-error').textContent.trim() !== ''`);
    assert.deepEqual(await acc.eval(LATIN_AUDIT(['#modal-root'])), [], 'the DentFlow entry form with its error');
    assert.deepEqual(realErrors(acc).filter((e) => !refusedOnPurpose(e)), []);
  } finally { await acc.close(); }
});

// ------------------------------------------------------------------------------------------------ the entry form
test('entry form: Debit/Credit headings, a 280 px account picker, a searchable cost-centre picker (sector first, keyboard, submits the id), one-line warning', async () => {
  const page = await openApp('ceo');
  try {
    await openFinance(page, 'en', 'journal');
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    assert.deepEqual(await page.eval(`[...document.querySelectorAll('${FORM} .jtable thead th')].map((t) => t.textContent.trim()).filter(Boolean)`), ['Account', 'Cost center', 'Line note', 'Debit', 'Credit']);
    const widths = await page.eval(`[...document.querySelectorAll('${FORM} [name=account]')].map((s) => s.getBoundingClientRect().width)`);
    assert.equal(widths.length, 2); for (const w of widths) assert.ok(w >= 280, `the account picker is ${w}px wide`);
    assert.equal(await page.eval(`document.querySelector('${FORM} .jwrap').scrollWidth <= document.querySelector('${FORM} .jwrap').clientWidth + 1`), true, 'at 1440 px the lines fit without sideways scrolling');

    // no account yet: both kinds are offered, the sector first
    let s = await pickerState(page, 0);
    assert.equal(s.open, false); assert.equal(s.expanded, 'false'); assert.equal(s.value, '');
    await page.eval(`${picker(0)}.querySelector('[role=combobox]').focus()`);
    await page.press('ArrowDown');
    s = await pickerState(page, 0);
    assert.equal(s.open, true, 'ArrowDown opens the list'); assert.equal(s.expanded, 'true');
    assert.equal(s.shown[0].v, '', 'the "no cost center" choice comes first'); assert.equal(s.shown[1].v, String(SECTOR.id), `then the sector: ${J(s.shown.slice(0, 3))}`);
    assert.ok(s.shown.length > 3, 'and the projects');
    await page.press('Escape');
    // typing "Med" filters to Medical Devices, listed first
    await typeInPicker(page, 0, 'Med');
    s = await pickerState(page, 0);
    assert.equal(s.open, true);
    assert.equal(s.shown[0].t, 'Medical Devices', J(s.shown)); assert.equal(s.shown[0].v, String(SECTOR.id));
    for (const o of s.shown) assert.match(o.t + ' ' + (A.cost_centers.find((c) => String(c.id) === o.v)?.name || ''), /med/i, `only matches stay: ${J(o)}`);
    assert.equal(s.active, s.shown[0].id, 'the first match is the active option');
    await page.press('Enter');
    s = await pickerState(page, 0);
    assert.deepEqual([s.value, s.text, s.open, s.expanded], [String(SECTOR.id), 'Medical Devices', false, 'false'], 'Enter picks it: the field keeps the id, the box shows the name');
    assert.equal(await page.eval(`!!document.querySelector('${FORM}') && document.querySelector('${FORM} .form-error').textContent.trim() === ''`), true, 'Enter in the picker does not submit the form');

    // a project account offers only projects; a "sector or project" account offers the sector first
    const smile = A.cost_centers.find((c) => c.kind === 'project' && /Smile/.test(c.name));
    assert.ok(smile, 'a Smile project in the demo');
    await setLine(page, 0, { account: '5112', debit: 250 });
    s = await pickerState(page, 0);
    assert.equal(s.value, '', 'changing to a project account clears the sector');
    await typeInPicker(page, 0, 'Smile');
    s = await pickerState(page, 0);
    assert.ok(s.shown.length >= 1 && s.shown.every((o) => A.cost_centers.find((c) => String(c.id) === o.v)?.kind === 'project'), J(s.shown));
    await page.eval(`(() => { const o = [...${picker(0)}.querySelectorAll('[role=option]')].find((x) => x.dataset.v === '${smile.id}'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); o.dispatchEvent(new MouseEvent('click', { bubbles: true })); })()`);
    s = await pickerState(page, 0);
    assert.deepEqual([s.value, s.open], [String(smile.id), false], 'a click picks a project');
    await setLine(page, 1, { account: '2113', credit: 200 });
    await typeInPicker(page, 1, '');
    await page.press('ArrowDown');
    s = await pickerState(page, 1);
    assert.equal(s.shown[1].v, String(SECTOR.id), `"sector or project": the sector first: ${J(s.shown.slice(0, 3))}`);
    await page.press('Escape');
    assert.equal(await page.eval(`!!document.querySelector('${FORM}')`), true, 'Escape closed the list only');
    await typeInPicker(page, 1, 'Med'); await page.press('Enter');
    assert.equal((await pickerState(page, 1)).value, String(SECTOR.id));
    // a devices account picks the sector by itself
    const devRow = await page.eval(`(() => { document.querySelector('[data-act=jl-add]').click(); return document.querySelectorAll('${FORM} .jl').length - 1; })()`);
    await setLine(page, devRow, { account: '4111' });
    s = await pickerState(page, devRow);
    assert.equal(s.value, String(SECTOR.id), 'the Medical Devices sector is chosen for a devices account');
    assert.equal(await page.eval(`new Set([...document.querySelectorAll('${FORM} [id]')].map((e) => e.id)).size === document.querySelectorAll('${FORM} [id]').length`), true, 'an added line has its own ids');
    await page.eval(`document.querySelectorAll('${FORM} .jl')[${devRow}].querySelector('[data-act=jl-del]').click()`);

    // the balance warning stays on one line
    oneLine(await page.eval(BALANCE), 'en');
    assert.equal((await page.eval(BALANCE)).text, 'Off by 50.00');
    await setLine(page, 1, { credit: 250 });
    assert.equal((await page.eval(BALANCE)).text, 'Balanced');
    await page.type(`${FORM} [name=memo]`, 'Task 28 picker entry');
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'Entry submitted for verification')`);
    const e = (await ceo.req('GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.memo === 'Task 28 picker entry');
    assert.ok(e, 'the entry was saved');
    assert.deepEqual(e.lines.map((l) => [l.number, l.cost_center_id, l.debit, l.credit]), [['5112', smile.id, 250, 0], ['2113', SECTOR.id, 0, 250]], 'the server got the cost-centre ids');

    // editing the draft shows the saved cost centres by name
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);
    await page.waitFor(`!!document.querySelector('[data-act=entry-edit][data-id="${e.id}"]')`);
    await page.click(`[data-act=entry-edit][data-id="${e.id}"]`);
    await page.waitFor(FORM_READY(`[data-id="${e.id}"]`));
    const f0 = await pickerState(page, 0), f1 = await pickerState(page, 1);
    assert.deepEqual([f0.value, f1.value, f1.text], [String(smile.id), String(SECTOR.id), 'Medical Devices']);
    assert.ok(f0.text.includes('Smile'), f0.text);
    await page.click('[data-act=modal-close]');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ fix round 1: what the box says is what is booked
test('a typed cost center that is not chosen from the list is never booked: Submit is refused; an exact name (either language, any case) is chosen', async () => {
  const page = await openApp('ceo');
  try {
    const smile = A.cost_centers.find((c) => c.kind === 'project' && /Smile/.test(c.name));
    await openFinance(page, 'en', 'journal');
    // count the entries the page sends
    await page.eval(`(() => { window.__posts = 0; const f = window.fetch; window.fetch = (u, o) => { if (/\\/api\\/acc\\/entries$/.test(String(u)) && o && /POST|PATCH/.test(o.method || '')) window.__posts++; return f(u, o); }; })()`);
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    await page.type(`${FORM} [name=memo]`, 'Task 28 C1 entry');
    await setLine(page, 0, { account: '1232', debit: 75 });
    await setLine(page, 1, { account: '2113', credit: 75 }); // customer advances: a sector or a project
    // the sector's Arabic name typed on the English screen, then Tab: an exact name, so it is chosen
    await typeInPicker(page, 1, 'قطاع الأجهزة الطبية'); await page.press('Tab');
    let s = await pickerState(page, 1);
    assert.deepEqual([s.value, s.text, s.open], [String(SECTOR.id), 'Medical Devices', false], 'an exact name in the other language picks the center');
    // a name that matches nothing: the live region says so
    await typeInPicker(page, 1, 'zzzz');
    assert.deepEqual(await page.eval(`(() => { const st = ${picker(1)}.querySelector('.ccp-status'); return [st.getAttribute('role'), st.getAttribute('aria-live'), st.textContent]; })()`), ['status', 'polite', 'No match']);
    await page.press('Escape');
    s = await pickerState(page, 1);
    assert.deepEqual([s.value, s.text], [String(SECTOR.id), 'Medical Devices'], 'Escape goes back to the chosen center, text and id together');
    // C1: the sector is chosen, then "Smile" is typed (only a partial name) and Submit is clicked with the mouse
    await typeInPicker(page, 1, 'Smile');
    assert.ok((await pickerState(page, 1)).shown.some((o) => o.v === String(smile.id)), 'Smile is offered');
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`document.querySelector('${FORM} .form-error')?.textContent.trim() !== ''`);
    assert.equal(await page.eval(`document.querySelector('${FORM} .form-error').textContent.trim()`), 'Choose a cost center from the list.');
    s = await pickerState(page, 1);
    assert.deepEqual([s.value, s.text], ['', 'Smile'], 'the old center is dropped, the typed text stays');
    assert.equal(await page.eval(`${picker(1)}.querySelector('[role=combobox]').getAttribute('aria-invalid')`), 'true');
    // the box is marked in the error colour (after its 150 ms border transition)
    await page.waitFor(`getComputedStyle(${picker(1)}.querySelector('[role=combobox]')).borderTopColor === getComputedStyle(document.querySelector('${FORM} .form-error')).borderTopColor`, 2000);
    assert.equal(await page.eval('window.__posts'), 0, 'nothing was sent');
    assert.equal((await ceo.req('GET', '/api/acc/entries')).json.entries.some((e) => e.memo === 'Task 28 C1 entry'), false, 'nothing was saved');
    // the full name typed exactly (any case, extra spaces), then Submit with the mouse: Smile is booked
    await typeInPicker(page, 1, `  ${smile.name.toUpperCase()}  `);
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'Entry submitted for verification')`);
    assert.equal(await page.eval('window.__posts'), 1);
    const e = (await ceo.req('GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.memo === 'Task 28 C1 entry');
    assert.deepEqual(e.lines.map((l) => [l.number, l.cost_center_id]), [['1232', null], ['2113', smile.id]], 'the center whose name was typed is the one booked');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('the open list stays open when its scrollbar or padding is pressed (M1); the Arabic chart of accounts keeps the English names as data (I1); Arabic error states and the sector name without loaded accounts (M4)', async () => {
  const page = await openApp('ceo');
  try {
    await openFinance(page, 'en', 'journal');
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    // the dialog grows in for 150 ms (a transform); the fixed list is placed against the screen only once that has finished, so it is
    // opened and measured after it (opened during it, the list moves when the transform ends and the presses below can miss it)
    await page.waitFor(`!document.querySelector('#modal-root .modal').getAnimations().some((a) => a.playState === 'running')`, 3000);
    await page.eval(`${picker(0)}.querySelector('[role=combobox]').focus()`);
    await page.press('ArrowDown');
    const box = await page.eval(`(() => { const l = ${picker(0)}.querySelector('[role=listbox]'), r = l.getBoundingClientRect(); return { right: r.right, left: r.left, top: r.top, h: r.height, scrolls: l.scrollHeight > l.clientHeight }; })()`);
    for (const [x, y, where] of [[box.right - 3, box.top + box.h / 2, box.scrolls ? 'scrollbar' : 'right padding'], [box.left + 2, box.top + 2, 'top-left padding']]) {
      await page.drag(x, y, x, y, 1);
      const st = await pickerState(page, 0);
      assert.equal(st.open, true, `pressing the ${where} keeps the list open`);
      assert.equal(await page.eval(`document.activeElement === ${picker(0)}.querySelector('[role=combobox]')`), true, `the box keeps the focus (${where})`);
      assert.equal(st.value, '', 'nothing was picked');
    }
    await page.press('Escape');
    await page.click('[data-act=modal-close]');

    // I1: Arabic chart of accounts: each account's English name under the Arabic one, as data
    await openFinance(page, 'ar', 'accounts');
    const row = await page.eval(`(() => { const tr = [...document.querySelectorAll('.fin table.tbl tbody tr')].find((r) => r.cells[0].textContent.trim() === '1232'); return { ar: tr.cells[1].querySelector(':scope > .latin-ok')?.textContent, en: tr.cells[1].querySelector('.tiny.muted .latin-ok')?.textContent }; })()`);
    assert.deepEqual(row, { ar: 'البنوك (الحسابات الجارية والاعتمادات)', en: 'Banks' });

    // M4: the sector's two-language name shows one language even before the cost centers are loaded, and is not hidden in .latin-ok
    const seed = await page.eval(`(async () => { const m = await import('/js/accounting.js'); const n = 'قطاع الأجهزة الطبية — Medical Devices'; return { text: m.ccText(n, []), html: m.ccHtml(n, []), project: m.ccHtml('Smile Clinic #204', []) }; })()`);
    assert.deepEqual(seed, { text: 'قطاع الأجهزة الطبية', html: 'قطاع الأجهزة الطبية', project: '<span class="latin-ok" dir="auto">Smile Clinic #204</span>' });
    // M4: "Could not load" in Arabic on the Arabic Finance overview and board
    await page.block(['*/api/fin/overview*', '*/api/fin/projects*']);
    for (const sub of ['overview', 'projects']) {
      await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
      await page.eval(`location.hash = '#/finance/${sub}'`);
      await page.waitFor(`!!document.querySelector('#fin-body .empty')`, 10000);
      assert.equal(await page.eval(`document.querySelector('#fin-body .empty-title').textContent.trim()`), 'تعذّر التحميل', sub);
    }
    await page.block([]);
    // M4: the project drawer's Finance tab in Arabic, with a failing load
    const pid = A.cost_centers.find((c) => c.kind === 'project').project_id;
    await page.block([`*/api/projects/${pid}/finance*`]);
    await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell')`, 10000);
    // the finance request is held for 1.5 s, so the placeholder can be read: Arabic too (U10), and marked data-loading
    await page.eval(`(() => { if (window.__slowFin) return true; window.__slowFin = true; const f = window.fetch; window.fetch = (u, o) => /\\/api\\/projects\\/\\d+\\/finance/.test(String(u)) ? new Promise((r) => setTimeout(r, 1500)).then(() => f.call(window, u, o)) : f.call(window, u, o); return true; })()`);
    await page.eval(`location.hash = '#/project/${pid}/finance'`);
    await page.waitFor(`!!document.querySelector('#fin-tab[data-loading] .empty-title')`, 10000);
    assert.deepEqual(await page.eval(`(() => { const t = document.querySelector('#fin-tab[data-loading] .empty-title'); return { text: t.textContent.trim(), dir: t.closest('[dir]')?.getAttribute('dir') }; })()`), { text: 'جارٍ التحميل…', dir: 'rtl' });
    // the answer (here the error) replaces the placeholder and the mark goes
    await page.waitFor(`!!document.querySelector('#fin-tab:not([data-loading]) .empty-title')`, 10000);
    assert.equal(await page.eval(`document.querySelector('#fin-tab .empty-title').textContent.trim()`), 'تعذّر التحميل');
    await page.block([]);
  } finally { await page.close(); }
});

// ------------------------------------------------------------------------------------------------ fix round 2
const COUNT_WRITES = `(() => { window.__writes = []; if (window.__counting) return; window.__counting = true; const f = window.fetch; window.fetch = (u, o) => { if (/\\/api\\/acc\\/entries(\\/\\d+)?$/.test(String(u)) && o && /POST|PATCH/.test(o.method || '')) window.__writes.push(o.method); return f(u, o); }; })()`;
test('a draft whose saved cost center was switched off shows its name, marked invalid with the server\'s words (N1); an abandoned empty line never blocks Submit (N2); emptying a devices line\'s box picks the sector again (N3)', async () => {
  const other = A.cost_centers.filter((c) => c.kind === 'project' && !/Smile/.test(c.name)).pop();
  const id = (n) => A.accounts.find((a) => a.number === n).id, today = new Date().toISOString().slice(0, 10);
  const made = await ceo.req('POST', '/api/acc/entries', { date: today, memo: 'Task 28 N1 draft', lines: [{ account_id: id('1232'), debit: 30 }, { account_id: id('2113'), credit: 30, cost_center_id: other.id }] });
  assert.equal(made.status, 200, made.text);
  withDb(demo.dataDir, (db) => db.prepare('UPDATE acc_cost_centers SET active=0 WHERE id=?').run(other.id)); // switched off after the draft was written
  const page = await openApp('ceo'); // a fresh page: its list of active centers no longer holds it
  try {
    for (const [lang, words, updated] of [['ar', 'مركز التكلفة هذا موقوف. اختر مركز تكلفة آخر', 'تم تحديث القيد'], ['en', 'That cost center is inactive. Choose another one.', 'Entry updated']]) {
      await openFinance(page, lang, 'journal');
      await page.eval(COUNT_WRITES);
      await page.waitFor(`!!document.querySelector('[data-act=entry-edit][data-id="${made.json.id}"]')`);
      await page.click(`[data-act=entry-edit][data-id="${made.json.id}"]`);
      await page.waitFor(FORM_READY(`[data-id="${made.json.id}"]`));
      const n1 = await page.eval(`(() => { const p = ${picker(1)}, i = p.querySelector('[role=combobox]'), h = document.getElementById(i.getAttribute('aria-describedby') || 'none'); return { text: i.value, value: p.querySelector('[name=cc]').value, invalid: i.getAttribute('aria-invalid'), hint: h && h.textContent, shown: !!h && h.getBoundingClientRect().height > 0 }; })()`);
      assert.deepEqual(n1, { text: other.name, value: '', invalid: 'true', hint: words, shown: true }, `${lang}: ${J(n1)}`);
      await page.click(`${FORM} [type=submit]`);
      await page.waitFor(`document.querySelector('${FORM} .form-error')?.textContent.trim() !== ''`);
      assert.equal(await page.eval(`document.querySelector('${FORM} .form-error').textContent.trim()`), words, `${lang}: Submit says why`);
      assert.deepEqual(await page.eval('window.__writes'), [], `${lang}: nothing was sent`);
      if (lang === 'ar') { await page.click('[data-act=modal-close]'); await page.waitFor(`!document.querySelector('#modal-root .modal')`); continue; }
      // choosing another center clears the mark and the words, and the draft saves with it
      await typeInPicker(page, 1, 'Med'); await page.press('Enter');
      assert.deepEqual(await page.eval(`(() => { const p = ${picker(1)}, i = p.querySelector('[role=combobox]'); return [p.querySelector('[name=cc]').value, i.getAttribute('aria-invalid') === 'true', !!p.querySelector('.ccp-hint'), i.hasAttribute('aria-describedby')]; })()`), [String(SECTOR.id), false, false, false]);
      await page.click(`${FORM} [type=submit]`);
      await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === ${J(updated)})`);
      assert.deepEqual(await page.eval('window.__writes'), ['PATCH']);
      const e = (await ceo.req('GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.id === made.json.id);
      assert.deepEqual(e.lines.map((l) => l.cost_center_id), [null, SECTOR.id]);
    }

    // N3: a devices account (4111): the box emptied and left with Tab chooses the sector again
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    await setLine(page, 0, { account: '4111' });
    assert.equal((await pickerState(page, 0)).value, String(SECTOR.id));
    await typeInPicker(page, 0, '');
    assert.equal(await page.eval(`${picker(0)}.querySelector('[role=combobox]').value`), '', 'the box was emptied');
    await page.press('Tab');
    const n3 = await pickerState(page, 0);
    assert.deepEqual([n3.value, n3.text, await page.eval(`${picker(0)}.querySelector('[role=combobox]').getAttribute('aria-invalid')`)], [String(SECTOR.id), 'Medical Devices', null], 'the only choice is chosen again');
    await page.click('[data-act=modal-close]');
    await page.waitFor(`!document.querySelector('#modal-root .modal')`);

    // N2: a third line left with no account and no amounts, with leftover text in its box, does not stop the entry
    await page.eval(COUNT_WRITES);
    await page.click('[data-act=new-entry]');
    await page.waitFor(FORM_READY());
    await page.type(`${FORM} [name=memo]`, 'Task 28 N2 entry');
    await setLine(page, 0, { account: '1232', debit: 20 });
    await setLine(page, 1, { account: '3111', credit: 20 });
    await page.eval(`document.querySelector('${FORM} [data-act=jl-add]').click()`);
    await typeInPicker(page, 2, 'Sm'); await page.press('Tab');
    assert.equal(await page.eval(`${picker(2)}.querySelector('[role=combobox]').getAttribute('aria-invalid')`), 'true', 'the stray text is marked');
    await page.click(`${FORM} [type=submit]`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.trim() === 'Entry submitted for verification')`);
    assert.deepEqual(await page.eval('window.__writes'), ['POST']);
    const n2 = (await ceo.req('GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.memo === 'Task 28 N2 entry');
    assert.deepEqual(n2.lines.map((l) => [l.number, l.cost_center_id]), [['1232', null], ['3111', null]], 'the empty line is left out');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); withDb(demo.dataDir, (db) => db.prepare('UPDATE acc_cost_centers SET active=1 WHERE id=?').run(other.id)); }
});

// ------------------------------------------------------------------------------------------------ P&L dates, banner, jump control, phone menu
test('P&L and trial balance dates are labelled From / To (Arabic: من / إلى)', async () => {
  const page = await openApp('ceo');
  try {
    for (const [lang, from, to] of [['ar', 'من', 'إلى'], ['en', 'From', 'To']]) for (const sub of ['pnl', 'trial']) {
      await openFinance(page, lang, sub);
      const l = await page.eval(`(() => { const lab = (sel) => { const i = document.querySelector(sel), l = i && i.closest('label'); if (!l) return null; const t = [...l.childNodes].filter((n) => n !== i).map((n) => n.textContent).join('').trim(), r = l.getBoundingClientRect(); return { t, shown: r.width > 0 && r.height > 0 }; };
        return { from: lab('[data-acc-from]'), to: lab('[data-acc-to]') }; })()`);
      assert.deepEqual(l, { from: { t: from, shown: true }, to: { t: to, shown: true } }, `${lang} ${sub}: ${J(l)}`);
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('the Finance entry banner on the Accounting tab reads exactly as pinned', async () => {
  const page = await openApp('ceo');
  try {
    await page.eval(`location.hash = '#/dept/${accDept}/accounting'`);
    await page.waitFor(`!!document.querySelector('.fin-door')`);
    assert.equal(await page.eval(`document.querySelector('.fin-door-t').textContent.replace(/\\s+/g, ' ').trim()`), 'Finance board: income, expenses, cash, budgets and project margins');
    assert.equal(await page.eval(`document.querySelector('.fin-door').getAttribute('href')`), '#/finance');
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('jump to a project: the options are project names (not initials) and choosing one opens its card on the board', async () => {
  const page = await openApp('ceo');
  try {
    const ov = (await ceo.req('GET', '/api/fin/overview')).json;
    for (const lang of ['en', 'ar']) {
      await openFinance(page, lang, 'overview');
      const j = await page.eval(`(() => { const s = document.querySelector('.fjump select'); if (!s) return null; const r = s.getBoundingClientRect(); return { label: s.getAttribute('aria-label'), shown: r.width > 0, opts: [...s.options].map((o) => ({ v: o.value, t: o.textContent.trim() })) }; })()`);
      assert.ok(j && j.shown, `${lang}: a jump select: ${J(j)}`);
      assert.equal(j.label, lang === 'ar' ? 'انتقل إلى مشروع' : 'Jump to a project');
      assert.deepEqual(j.opts.slice(1).map((o) => [Number(o.v), o.t]), ov.projects.map((p) => [p.id, p.name]), `${lang}: one option per project, by name`);
      assert.equal(j.opts[0].v, '', 'a placeholder first');
      assert.equal(await page.eval(`document.querySelectorAll('.fav').length`), 0, 'no initials avatars');
    }
    const target = ov.projects[ov.projects.length - 1];
    await page.eval(`(() => { const s = document.querySelector('.fjump select'); s.value = '${target.id}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor(`location.hash === '#/finance/projects' && !!document.querySelector('#fpc-${target.id}.pulse')`, 10000);
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

test('phone (390): the Finance menu items carry visible words, in Arabic and English', async () => {
  const page = await openApp('ceo', { width: 390, height: 844, mobile: true });
  try {
    for (const lang of ['ar', 'en']) {
      await openFinance(page, lang, 'overview');
      const nav = await page.eval(`[...document.querySelectorAll('.fin-nav .nav')].map((n) => { const r = n.getBoundingClientRect(), s = getComputedStyle(n); return { t: n.textContent.trim(), w: r.width, h: r.height, in: r.left >= -1 && r.right <= innerWidth + 1, fs: parseFloat(s.fontSize), vis: s.visibility }; })`);
      assert.equal(nav.length, 6, J(nav));
      const words = lang === 'ar' ? ['نظرة عامة', 'لوحة المشروعات', 'دفتر اليومية', 'شجرة الحسابات', 'ميزان المراجعة', 'قائمة الدخل'] : ['Overview', 'Project board', 'Journal', 'Chart of accounts', 'Trial balance', 'Profit & loss'];
      assert.deepEqual(nav.map((n) => n.t), words);
      for (const n of nav) assert.ok(n.w > 0 && n.h > 0 && n.in && n.fs >= 12 && n.vis === 'visible', `${lang}: ${J(n)}`);
    }
    assert.deepEqual(realErrors(page), []);
  } finally { await page.close(); }
});

// F6 (final review): the urgent banner lives outside the page, so it was English on the Arabic Finance and accounting screens (ruling R4 makes
// "journal entry waiting to be posted" urgent for accounting leads). There it is now Arabic and right to left, with no Latin words; when
// Finance is switched to English, it is English again.
test('F6: the urgent banner is Arabic on an Arabic accounting screen, with no Latin words; English when Finance is English', { timeout: 120000 }, async () => {
  const admin = await as(demo, 'admin'), acc = await as(demo, 'acc');
  const accId = (await acc.req('GET', '/api/me')).json.user.id;
  const acct = (n) => A.accounts.find((a) => a.number === n).id, today = new Date().toISOString().slice(0, 10);
  assert.equal((await admin.req('PATCH', `/api/users/${accId}`, { role: 'lead' })).status, 200); // an accounting lead: entries waiting to be posted are urgent (R4)
  try {
    withDb(demo.dataDir, (db) => db.prepare(`UPDATE notifications SET read=1, read_at=? WHERE user_id=? AND read=0`).run(new Date().toISOString(), accId));
    for (const memo of ['F6 first entry', 'F6 second entry']) {
      const r = await ceo.req('POST', '/api/acc/entries', { date: today, memo, lines: [{ account_id: acct('1232'), debit: 10 }, { account_id: acct('3111'), credit: 10 }] });
      assert.equal(r.status, 200, r.text);
    }
    const page = await openApp('acc');
    try {
      await openFinance(page, 'ar', 'overview');
      await page.waitFor(`document.querySelector('#major-alert [data-act=major-open]')?.textContent.trim() === 'فتح'`, 10000);
      const b = await page.eval(`(() => { const m = document.querySelector('#major-alert'); return { dir: m.getAttribute('dir'), lang: m.getAttribute('lang'), open: m.querySelector('[data-act=major-open]').textContent.trim(),
        all: m.querySelector('[data-act=major-all]')?.textContent.trim(), text: m.textContent.replace(/\\s+/g, ' ').trim() }; })()`);
      assert.deepEqual([b.dir, b.lang, b.open, b.all], ['rtl', 'ar', 'فتح', 'عرض الكل'], J(b));
      assert.deepEqual(await page.eval(LATIN_AUDIT(['#major-alert'])), [], 'no Latin words in the banner: ' + b.text);
      assert.match(b.text, /[؀-ۿ]/, 'Arabic text');
      // the journal in Arabic: the same
      await openFinance(page, 'ar', 'journal');
      assert.deepEqual(await page.eval(LATIN_AUDIT(['#major-alert'])), []);
      // Finance in English: the banner is English again
      await openFinance(page, 'en', 'overview');
      await page.waitFor(`document.querySelector('#major-alert [data-act=major-open]')?.textContent.trim() === 'Open'`, 5000);
      assert.notEqual(await page.eval(`document.querySelector('#major-alert').getAttribute('dir')`), 'rtl');
      assert.equal(await page.eval(`document.querySelector('#major-alert [data-act=major-all]').textContent.trim()`), 'Show all');
      assert.deepEqual(realErrors(page), []);
    } finally { await page.close(); }
  } finally { assert.equal((await admin.req('PATCH', `/api/users/${accId}`, { role: 'member' })).status, 200); }
});
