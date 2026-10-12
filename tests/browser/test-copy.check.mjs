// Browser check for test-copy mode: the fixed TEST COPY strip and the "TEST · " title prefix.
// Run: node --test --test-concurrency=1 tests/browser/test-copy.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, signOut, noHorizontalScroll } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const STRIP = `(() => { const all = document.querySelectorAll('#test-strip'); if (all.length !== 1) return { count: all.length };
  const e = all[0], b = e.getBoundingClientRect(), cs = getComputedStyle(e);
  return { count: 1, text: e.textContent, role: e.getAttribute('role'), top: b.top, height: b.height, width: b.width, vw: document.documentElement.clientWidth, position: cs.position, display: cs.display, fontSize: cs.fontSize, bodyPad: getComputedStyle(document.body).paddingTop }; })()`;
const rectTop = (sel) => `(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.getBoundingClientRect().top : null; })()`;

async function assertStrip(page, where) {
  const s = await page.eval(STRIP);
  assert.equal(s.count, 1, `${where}: exactly one #test-strip`);
  assert.equal(s.text, 'TEST COPY', `${where}: text`); assert.equal(s.role, 'note');
  assert.equal(s.position, 'fixed'); assert.notEqual(s.display, 'none'); assert.equal(s.fontSize, '12px');
  assert.ok(s.top === 0 && s.height > 0 && s.width === s.vw, `${where}: the strip is fixed at the top and spans the window (${JSON.stringify(s)})`);
  assert.equal(s.bodyPad, `${s.height}px`, `${where}: the body is pushed down by the strip's height`);
  assert.equal(await page.eval('document.title'), 'TEST · Roots · MK Roots', `${where}: the title is the app's name, Roots, with "TEST · " in front (C12)`);
}

test('test copy: the strip and the title show on the sign-in page, the shell, a full-page view, a modal, and on a phone', async () => {
  const d = await startDemo(); // test-copy mode is the default
  try {
    const p = await edge.newPage({ width: 1440, height: 900 });
    await p.goto(d.base + '/');
    await p.waitFor(`!!document.querySelector('form[data-form=login]') && document.title.startsWith('TEST')`);
    await assertStrip(p, 'sign-in');
    assert.ok((await p.eval(rectTop('.signin-page h1'))) >= 24, 'sign-in: the heading starts below the strip');
    assert.equal(await noHorizontalScroll(p), true, 'sign-in: no sideways scroll');

    await signIn(p, d, 'admin');
    await assertStrip(p, 'shell');
    assert.ok((await p.eval(rectTop('.topbar h1'))) >= 24, 'shell: the page title starts below the strip');
    assert.ok((await p.eval(rectTop('.rail'))) >= 24, 'shell: the side menu starts below the strip');
    // after scrolling, the sticky bars still stop under the strip
    await p.eval('window.scrollTo(0, 400)');
    assert.ok((await p.eval(rectTop('.topbar'))) >= 24, 'shell scrolled: the top bar stays under the strip');
    assert.equal(await noHorizontalScroll(p), true, 'shell: no sideways scroll');

    // the strip survives a change of page, and shows on the full-page Finance view
    await p.eval(`location.hash = '#/finance'`); await p.waitFor(`!!document.querySelector('.fin')`);
    await p.eval('window.scrollTo(0, 0)');
    await assertStrip(p, 'finance');
    assert.ok((await p.eval(rectTop('.fin-top h1'))) >= 24, 'finance: the title starts below the strip');
    assert.equal(await noHorizontalScroll(p), true, 'finance: no sideways scroll');
    await p.eval(`location.hash = '#/setup'`); await p.waitFor(`!!document.querySelector('.topbar')`);
    await assertStrip(p, 'setup');

    // a modal does not cover the strip
    await p.eval(`document.querySelector('[data-act=my-account]').click()`); await p.waitFor(`!!document.querySelector('.modal-back')`);
    await assertStrip(p, 'modal');
    assert.ok((await p.eval(rectTop('.modal-back'))) >= 24, 'modal: the dark layer starts below the strip');
    await p.eval(`document.querySelector('[data-act=modal-close]')?.click()`);

    await signOut(p); await assertStrip(p, 'signed out again');

    // a phone
    const m = await edge.newPage({ width: 390, height: 844, mobile: true });
    await m.goto(d.base + '/'); await m.waitFor(`!!document.querySelector('form[data-form=login]') && document.title.startsWith('TEST')`);
    await assertStrip(m, 'phone sign-in'); assert.equal(await noHorizontalScroll(m), true, 'phone sign-in: no sideways scroll');
    await signIn(m, d, 'dlead'); await assertStrip(m, 'phone shell');
    assert.ok((await m.eval(rectTop('.topbar h1'))) >= 24, 'phone: the page title starts below the strip');
    assert.equal(await noHorizontalScroll(m), true, 'phone shell: no sideways scroll');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('test copy: the strip also shows on the choose-a-new-password page', async () => {
  const d = await startDemo(); // nobody has used the admin account yet, so its first sign-in asks for a new password
  try {
    const p = await edge.newPage({ width: 1440, height: 900 });
    await p.goto(d.base + '/'); await p.waitFor(`!!document.querySelector('form[data-form=login]')`);
    await p.type('form[data-form=login] [name=email]', 'admin@dentflow.local'); await p.type('form[data-form=login] [name=password]', 'admin1234');
    await p.click('form[data-form=login] [type=submit]');
    await p.waitFor(`!!document.querySelector('form[data-form=set-password]')`);
    await assertStrip(p, 'new-password page');
  } finally { await d.stop(); }
});

test('test copy: "new password" shows the password on screen instead of emailing it', async () => {
  const d = await startDemo();
  try {
    const p = await edge.newPage({ width: 1440, height: 900 });
    const BTN = `[data-act=email-login][data-email="sales@dentflow.local"]`; // not the admin's own button: that would sign the admin out
    await p.goto(d.base + '/'); await signIn(p, d, 'admin');
    await p.eval(`location.hash = '#/setup/people'`); await p.waitFor(`!!document.querySelector('${BTN}')`);
    await p.click(BTN);
    await p.waitFor(`!!document.querySelector('#confirm-ok')`);
    assert.match(await p.eval(`document.querySelector('.modal h2').textContent`), /^Make a new password for /);
    await p.click('#confirm-ok');
    // Task 29: the password sits in a read-only field with a Copy button (it was bold text before)
    await p.waitFor(`!!document.querySelector('.modal input[data-copy-field]')`);
    const shown = await p.eval(`document.querySelector('.modal input[data-copy-field]').value`);
    assert.ok(shown.length >= 8, 'a password is shown');
    assert.equal(await p.eval(`document.querySelector('.modal input[data-copy-field]').readOnly && !!document.querySelector('.modal [data-act=copy-pw]')`), true, 'read-only, with Copy');
    assert.match(await p.eval(`document.querySelector('.modal .lead').textContent`), /test copy/);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('without DENTFLOW_TEST there is no strip and no TEST title', async () => {
  const d = await startDemo({ testCopy: false });
  try {
    const p = await edge.newPage({ width: 1440, height: 900 });
    await p.goto(d.base + '/'); await p.waitFor(`!!document.querySelector('form[data-form=login]') && document.title === 'Roots · MK Roots'`);
    assert.equal(await p.eval(`document.querySelectorAll('#test-strip').length`), 0, 'sign-in: no strip');
    assert.ok(!(await p.eval('document.title')).startsWith('TEST'), 'sign-in: normal title');
    assert.equal(await p.eval(`document.body.classList.contains('has-test-strip')`), false);
    assert.equal(await p.eval(`getComputedStyle(document.body).paddingTop`), '0px');
    await signIn(p, d, 'dlead');
    assert.equal(await p.eval(`document.querySelectorAll('#test-strip').length`), 0, 'shell: no strip');
    assert.equal(await p.eval('document.title'), 'Roots · MK Roots', 'shell: normal title');
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
