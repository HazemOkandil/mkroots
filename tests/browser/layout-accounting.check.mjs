// Task 14 browser checks: U2 phone header, U6 Arabic chart dates, U8 long words, U10 Arabic accounting messages and dates, U15 post/return buttons.
// Every check asserts real DOM state (text, direction, computed styles, widths, scrolling).
// Run: node --test --test-concurrency=1 tests/browser/layout-accounting.check.mjs
import { test, before, after } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SMILE = 'Smile Clinic #204';
const ARABIC = /[؀-ۿ]/;
const newPage = (size = {}) => edge.newPage({ width: 1440, height: 900, ...size });
const text = (page, sel) => page.eval(`(document.querySelector(${JSON.stringify(sel)})?.textContent || '').replace(/\\s+/g, ' ').trim()`);
const count = (page, sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
async function projectId(client, name) {
  const r = await client.req('GET', '/api/overview');
  assert.equal(r.status, 200, r.text);
  const p = r.json.projects.find((x) => x.name === name);
  assert.ok(p, `project ${name} is in the overview`);
  return p.id;
}

// The phase stepper in openProject keeps a space before aria-current (Task 13 left it glued to data-phase).
test('stepper template: a space before aria-current', () => {
  const src = fs.readFileSync(new URL('../../public/js/projects.js', import.meta.url), 'utf8');
  const i = src.indexOf('data-phase="${k}"'); assert.ok(i > 0, 'the stepper template is in projects.js');
  assert.ok(src.slice(i, i + 80).includes(`\${k === p.phase ? ' aria-current="step"' : ''}`), 'a space comes before aria-current');
});

// ------------------------------------------------------------------------------------------------ helpers (standalone functions)
test('helpers: accDate, stripBidi and pickLang', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const page = await newPage();
    await page.goto(d.base + '/');
    // the helpers live in the format.js module since Task 15: the page imports the same module instance the app uses
    await page.waitFor(`window.DF_BOOTED === true`);
    const r = await page.eval(`(async () => { const { accDate, stripBidi, pickLang } = await import('/js/format.js'); const m = 'المبلغ كبير جدًا — Amount is too large.', many = 'الحساب 12 غير موجود — Account 12 — Cash — not found.';
      return { d: accDate('2026-10-06'), e1: accDate(''), e2: accDate(null), e3: accDate(undefined), jan: accDate('2026-01-02'), ts: accDate('2026-10-06T08:30:00Z'),
        sb: stripBidi('2\\u200F2\\u200E/7'), sbNone: stripBidi('22/7'),
        ar: pickLang(m, true), en: pickLang(m, false), plain: pickLang('Plain — English', true), plainEn: pickLang('Plain — English', false), none: pickLang('Nothing special', true), empty: pickLang('', true),
        manyAr: pickLang(many, true), manyEn: pickLang(many, false), notStr: pickLang(undefined, true) }; })()`);
    assert.equal(r.d, '<bdi dir="ltr">06/10/2026</bdi>');
    assert.equal(r.jan, '<bdi dir="ltr">02/01/2026</bdi>');
    assert.equal(r.ts, '<bdi dir="ltr">06/10/2026</bdi>', 'a timestamp keeps its calendar day');
    assert.deepEqual([r.e1, r.e2, r.e3], ['', '', '']);
    assert.equal(r.sb, '22/7'); assert.equal(r.sbNone, '22/7');
    assert.equal(r.ar, 'المبلغ كبير جدًا'); assert.equal(r.en, 'Amount is too large.');
    assert.equal(r.plain, 'Plain — English', 'no Arabic on the left: the message is shown whole'); assert.equal(r.plainEn, 'Plain — English'); assert.equal(r.none, 'Nothing special'); assert.equal(r.empty, '');
    assert.equal(r.manyAr, 'الحساب 12 غير موجود', 'split on the FIRST separator only');
    assert.equal(r.manyEn, 'Account 12 — Cash — not found.', 'the English part may contain more separators');
    assert.equal(r.notStr, '');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ---------------------------------------------------------------------------------------------------------------- U2
test('U2: on a phone the Marketing project title keeps most of the width', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin');
    const id = await projectId(admin, SMILE);
    const page = await newPage({ width: 390, height: 844 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'mkt');
    await page.eval(`location.hash = '#/mkt/${id}'`);
    await page.waitFor(`!!document.querySelector('.top-title') && /Smile Clinic/.test(document.querySelector('.top-title').textContent)`);
    await page.waitFor(`!!document.querySelector('.top-actions > .row a.btn')`);
    // Since Task 30 (spec 7.7) the Marketing phone header is compact: menu, the Pipeline link and the bell share the first line and
    // the title has a full-width line of its own under it. U2's point stays: the link never sits beside the title and squeezes it.
    const m = await page.eval(`(() => { const t = document.querySelector('.top-title').getBoundingClientRect(), r = document.querySelector('.top-actions > .row'), rb = r.getBoundingClientRect(), a = r.querySelector('a.btn'), ab = a.getBoundingClientRect();
      return { w: t.width, iw: innerWidth, cw: document.documentElement.clientWidth, titleTop: t.top, titleBottom: t.bottom, rowTop: rb.top, rowBottom: rb.bottom, linkLeft: ab.left, linkRight: ab.right, linkW: ab.width, link: a.textContent.trim() }; })()`);
    assert.ok(m.w >= 0.6 * m.iw, `the title is ${m.w}px wide on a ${m.iw}px screen`);
    assert.ok(m.rowBottom <= m.titleTop + 1 || m.rowTop >= m.titleBottom - 1, 'the Pipeline row is on a line of its own, not beside the title: ' + JSON.stringify(m));
    assert.ok(m.linkW > 0 && m.linkLeft >= 0 && m.linkRight <= m.cw, 'the Pipeline link is whole and on screen: ' + JSON.stringify(m));
    assert.ok(m.link.includes('Pipeline'), m.link);
    assert.equal(await noHorizontalScroll(page), true);
    // on a desktop the link still sits on the right of the header
    await page.setViewport(1440, 900);
    assert.equal(await page.eval(`(() => { const r = document.querySelector('.top-actions > .row a.btn').getBoundingClientRect(); return r.left > innerWidth / 2; })()`), true);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ---------------------------------------------------------------------------------------------------------------- U6
test('U6: Arabic 12-week chart labels read 22/7, with no direction marks', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'ceo');
    await page.eval(`localStorage.setItem('df_fin_lang', 'ar')`);
    await page.eval(`location.hash = '#/finance/overview'`);
    await page.waitFor(`document.querySelectorAll('.fxaxis i').length === 12`);
    assert.equal(await page.eval(`document.querySelector('.fin').getAttribute('dir')`), 'rtl');
    const labels = await page.eval(`[...document.querySelectorAll('.fxaxis i')].map((i) => i.textContent)`);
    assert.equal(labels.length, 12);
    for (const t of labels) {
      assert.match(t, /^\d{1,2}\/\d{1,2}$/, `label ${JSON.stringify(t)}`);
      assert.ok(!/[‎‏]/.test(t), 'no direction mark in ' + JSON.stringify(t));
    }
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ---------------------------------------------------------------------------------------------------------------- U8
test('U8: a 300-character word never makes the page scroll sideways; table cells keep their natural width', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const W = 'Q'.repeat(300);
    const mkt = await as(d, 'mkt'), rec = await as(d, 'rec');
    const mdept = (await mkt.req('GET', '/api/me')).json.user.department_id, rdept = (await rec.req('GET', '/api/me')).json.user.department_id;
    assert.equal((await mkt.req('POST', '/api/mkt/devices', { name: W, brand: W.slice(0, 80), model: W.slice(0, 80), notes: W })).status, 200);
    assert.equal((await rec.req('POST', '/api/logs', { kind: 'call_in', subject: W, notes: W, contact: W.slice(0, 120) })).status, 200);
    const rq = await rec.req('POST', '/api/requests', { to_department_id: 1, title: W, details: W });
    assert.equal(rq.status, 200, rq.text);

    const check = async (page, who, hash, probe, label, setup) => {
      for (const [w, h] of [[390, 844], [1440, 900]]) {
        await page.setViewport(w, h);
        await page.eval(`location.hash = '#/'`); await new Promise((r) => setTimeout(r, 150));
        await page.eval(`location.hash = ${JSON.stringify(hash)}`);
        if (setup) await setup(page);
        await page.waitFor(`document.body.innerText.includes(${JSON.stringify(probe)})`);
        await new Promise((r) => setTimeout(r, 250));
        assert.equal(await noHorizontalScroll(page), true, `${label} at ${w}px: scrollWidth=${await page.eval('document.documentElement.scrollWidth')}`);
      }
    };
    const mp = await newPage({ width: 390, height: 844 });
    await mp.goto(d.base + '/');
    await signIn(mp, d, 'mkt');
    await check(mp, 'mkt', `#/dept/${mdept}/marketing`, 'Q'.repeat(40), 'device name', async (p) => { await p.waitFor(`!!document.querySelector('[data-act=mkt-sub][data-sub=trading]')`); await p.click('[data-act=mkt-sub][data-sub=trading]'); });
    const lp = await newPage({ width: 390, height: 844 });
    await lp.goto(d.base + '/');
    await signIn(lp, d, 'rec');
    await check(lp, 'rec', `#/dept/${rdept}/log`, 'Q'.repeat(40), 'call note');
    await check(lp, 'rec', `#/dept/${rdept}/requests`, 'Q'.repeat(40), 'request title');

    // body text may break anywhere; data tables keep normal wrapping and scroll inside their own panel
    const body = await lp.eval(`getComputedStyle(document.body).overflowWrap`);
    assert.equal(body, 'anywhere');
    const cp = await newPage();
    await cp.goto(d.base + '/');
    await signIn(cp, d, 'ceo');
    const adept = (await (await as(d, 'acc')).req('GET', '/api/me')).json.user.department_id;
    await cp.eval(`location.hash = '#/dept/${adept}/accounting'`);
    await cp.waitFor(`!!document.querySelector('[data-act=acc-sub][data-sub=accounts]')`);
    await cp.click('[data-act=acc-sub][data-sub=accounts]');
    await cp.waitFor(`document.querySelectorAll('table.tbl td').length > 5`);
    const cells = await cp.eval(`[...new Set([...document.querySelectorAll('table.tbl td, table.tbl th')].map((c) => getComputedStyle(c).overflowWrap))]`);
    assert.deepEqual(cells, ['normal'], 'table cells and headers do not break letter by letter');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

// ---------------------------------------------------------------------------------------------------- U10 and U15
test('U10 + U15: Arabic toasts, messages and dates on the accounting screens; Verify & post and Return follow the two rules', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const admin = await as(d, 'admin'), accUser = await as(d, 'acc');
    const me = (await accUser.req('GET', '/api/me')).json.user;
    assert.equal((await admin.req('PATCH', `/api/users/${me.id}`, { role: 'lead' })).status, 200, 'the demo accountant becomes the accounting lead for this check');
    const A = (await accUser.req('GET', '/api/acc/accounts')).json.accounts, id = (n) => A.find((a) => a.number === n).id;
    const today = new Date().toISOString().slice(0, 10);
    const body = (memo) => ({ date: today, memo, lines: [{ account_id: id('1232'), debit: 10 }, { account_id: id('3111'), credit: 10 }] });
    const toPost = (await admin.req('POST', '/api/acc/entries', body('U15 someone elses draft'))).json.id;
    const edited = (await admin.req('POST', '/api/acc/entries', body('U15 draft this lead edited'))).json.id;
    assert.equal((await accUser.req('PATCH', `/api/acc/entries/${edited}`, body('U15 draft this lead edited'))).status, 200);
    assert.ok(toPost && edited);

    const page = await newPage();
    await page.goto(d.base + '/');
    await signIn(page, d, 'acc');
    await page.eval(`location.hash = '#/dept/${me.department_id}/accounting'`);
    await page.waitFor(`document.querySelectorAll('.ar .item').length > 3`);
    const item = (memo) => `[...document.querySelectorAll('.ar .item')].find((i) => i.textContent.includes(${JSON.stringify(memo)}))`;
    const has = (memo, act) => page.eval(`!!${item(memo)}.querySelector('[data-act=${act}]')`);

    // ---- U15
    assert.equal(await page.eval(`!!${item('Site survey vendor invoice')}`), true, 'the lead sees their own seeded draft');
    assert.equal(await has('Site survey vendor invoice', 'entry-post'), false, 'no Verify & post on your own draft');
    assert.equal(await has('Site survey vendor invoice', 'entry-edit'), true, 'but it can still be edited');
    assert.equal(await has('U15 draft this lead edited', 'entry-post'), false, 'no Verify & post on a draft you edited');
    assert.equal(await has('U15 draft this lead edited', 'entry-return'), true, 'Return stays for someone else\'s draft you edited');
    assert.equal(await has('U15 someone elses draft', 'entry-post'), true);
    assert.equal(await has('U15 someone elses draft', 'entry-return'), true);

    // ---- U10, superseded by spec 17.5 (Task 16): the main button carries no decorative arrow at all, in Arabic or English;
    // directional icons come from the sprite and mirror under [dir=rtl] (tests/browser/fonts-icons.check.mjs)
    // (since Task 17 the page's one gold button sits in the top bar; the buttons inside .ar are secondary or quiet)
    const arrows = await page.eval(`[...document.querySelectorAll('.ar .btn')].map((b) => getComputedStyle(b, '::after').content)`);
    assert.ok(arrows.length > 3, 'there are buttons inside .ar');
    assert.deepEqual([...new Set(arrows)], ['none'], 'no arrow after any button inside .ar');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.topbar .btn.primary, .top-actions .btn.primary'), '::after').content`), 'none', 'nor on the Latin screens');

    // ---- U10: dates on the journal are DD/MM/YYYY inside <bdi dir=ltr>
    const dates = await page.eval(`[...document.querySelectorAll('.ar .item')].map((i) => { const b = i.querySelector('bdi[dir=ltr]'); return b ? b.textContent : null; })`);
    assert.ok(dates.length > 3);
    for (const t of dates) assert.match(t, /^\d{2}\/\d{2}\/\d{4}$/, 'journal date ' + t);
    assert.equal(await page.eval(`document.querySelectorAll('.ar .item bdi[dir=ltr]').length`), dates.length, 'one date per entry');

    // ---- U10: the success toast is Arabic
    await page.eval(`${item('U15 someone elses draft')}.querySelector('[data-act=entry-post]').scrollIntoView({block:'center'})`);
    await page.eval(`${item('U15 someone elses draft')}.querySelector('[data-act=entry-post]').setAttribute('id', 'post-target')`);
    await page.click('#post-target');
    await page.waitFor(`!!document.querySelector('#confirm-ok')`);
    await page.click('#confirm-ok');
    await page.waitFor(`[...document.querySelectorAll('.toast')].some((t) => t.textContent.trim() === 'تم ترحيل القيد')`);
    assert.equal(await text(page, '.toast.ok'), 'تم ترحيل القيد');
    await page.waitFor(`!document.querySelector('.modal')`);

    // ---- U10: a server error shows in Arabic only, with no " — "
    await page.waitFor(`!!document.querySelector('[data-act=new-entry]')`);
    await page.click('[data-act=new-entry]');
    await page.waitFor(`!!document.querySelector('form[data-form=entry]')`);
    await page.eval(`(() => { const f = document.querySelector('form[data-form=entry]'); f.noValidate = true; const i = f.querySelector('[name=date]'); i.type = 'text'; i.value = '2026-02-30'; f.querySelector('[name=memo]').value = 'bad date'; })()`);
    await page.click('form[data-form=entry] [type=submit]');
    await page.waitFor(`document.querySelector('form[data-form=entry] .form-error').textContent.trim() !== ''`);
    const err = await text(page, 'form[data-form=entry] .form-error');
    assert.ok(ARABIC.test(err), 'the message is Arabic: ' + err);
    assert.ok(!err.includes(' — '), 'only one language: ' + err);
    assert.ok(!/[A-Za-z]/.test(err), 'no English left in it: ' + err);
    await page.click('[data-act=modal-close]');

    // ---- U10: the ledger dates too
    await page.waitFor(`!document.querySelector('.modal')`);
    await page.click('[data-act=acc-sub][data-sub=accounts]');
    await page.waitFor(`!!document.querySelector('[data-act=acc-ledger]')`);
    await page.click('[data-act=acc-ledger]');
    await page.waitFor(`!!document.querySelector('.modal table.tbl')`);
    const led = await page.eval(`[...document.querySelectorAll('.modal tbody tr')].filter((r) => r.querySelector('bdi')).map((r) => r.querySelector('bdi').textContent)`);
    for (const t of led) assert.match(t, /^\d{2}\/\d{2}\/\d{4}$/);
    assert.deepEqual(d.errors(), []);
    await page.close();

    // ---- U10: in English the same screens show English messages and the same date shape
    const ceo = await newPage();
    await ceo.goto(d.base + '/');
    await signIn(ceo, d, 'ceo');
    await ceo.eval(`localStorage.setItem('df_fin_lang', 'en')`);
    await ceo.eval(`location.hash = '#/finance/journal'`);
    await ceo.waitFor(`document.querySelectorAll('.fin .item').length > 3`);
    const enDates = await ceo.eval(`[...document.querySelectorAll('.fin .item bdi[dir=ltr]')].map((b) => b.textContent)`);
    assert.ok(enDates.length > 3);
    for (const t of enDates) assert.match(t, /^\d{2}\/\d{2}\/\d{4}$/);
    await ceo.click('[data-act=new-entry]');
    await ceo.waitFor(`!!document.querySelector('form[data-form=entry]')`);
    await ceo.eval(`(() => { const f = document.querySelector('form[data-form=entry]'); f.noValidate = true; const i = f.querySelector('[name=date]'); i.type = 'text'; i.value = '2026-02-30'; f.querySelector('[name=memo]').value = 'bad date'; })()`);
    await ceo.click('form[data-form=entry] [type=submit]');
    await ceo.waitFor(`document.querySelector('form[data-form=entry] .form-error').textContent.trim() !== ''`);
    assert.equal(await text(ceo, 'form[data-form=entry] .form-error'), 'Enter a valid entry date.');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

