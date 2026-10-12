// The sign-in and choose-a-password pages (spec §6.1–6.3, §17.3): the texts, the footer clock, errors, one POST per
// sign-in, focus, "any key shows the form", the phone layout, an uploaded logo, the render guards and CSP readiness.
// Run: node --test --test-concurrency=1 tests/browser/signin.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { encodePng } from './png.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The browser's own network notes for answers that are expected here: GET /api/me is 401 before anyone signs in,
// and a wrong password is a 401 from POST /api/login. Every other console line is a real error.
const EXPECTED_401 = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/(me|login)\)$/;
const realErrors = (p) => p.consoleErrors.filter((e) => !EXPECTED_401.test(e));
const LOGIN = '.signin-page[data-view="login"] form[data-form=login]';
const posts = (p) => p.requests.filter((r) => r.method === 'POST' && /\/api\/login$/.test(r.url)).length;
const TEMP_PW = 'TempFirst!2026z';

let edge, demo, admin;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); admin = await as(demo, 'admin'); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

async function openSignin(opts = { width: 1440, height: 900 }, base = demo.base) {
  const p = await edge.newPage(opts);
  await p.goto(base + '/');
  await p.waitFor(`!!document.querySelector('${LOGIN}')`, 10000);
  return p;
}
// Every POST /api/login waits `ms` before it goes out (Fetch domain), so the "waiting" state can be seen.
async function delayLogin(p, ms) {
  await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/login', requestStage: 'Request' }] });
  p.waiters.add((method, params) => { if (method === 'Fetch.requestPaused') setTimeout(() => p.send('Fetch.continueRequest', { requestId: params.requestId }).catch(() => {}), ms); });
}
let userN = 0;
async function mustChangeUser() {
  const me = (await admin.req('GET', '/api/me')).json;
  const email = `signin.${Date.now().toString(36)}${++userN}@dentflow.local`;
  const r = await admin.req('POST', '/api/users', { name: 'Nadia Test', email, role: 'member', department_id: me.all_departments[0].id, password: TEMP_PW });
  assert.equal(r.status, 200, r.text);
  return email;
}
// a solid 200x100 PNG (an uploaded company logo)
function logoPng() {
  const width = 200, height = 100, data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) data.set(i % width < 100 ? [40, 120, 200, 255] : [230, 230, 230, 255], i * 4);
  return encodePng({ width, height, data });
}

test('texts, the Show/Hide toggle and the footer clock', async () => {
  const p = await openSignin();
  try {
    const t = await p.eval(`(() => { const q = (s) => document.querySelector(s); const pg = q('.signin-page');
      return { h1: q('.signin-page h1')?.textContent, helper: q('.si-helper')?.textContent, label: q('label[for=si-email]')?.textContent,
        primaries: [...pg.querySelectorAll('.si-primary')].map((b) => b.textContent), forgot: q('.si-forgot')?.textContent.replace(/\\s+/g, ' ').trim(),
        footLeft: q('.si-foot > span:first-child')?.textContent.replace(/\\s+/g, ' ').trim(), footRight: q('.si-stamp')?.textContent.replace(/\\s+/g, ' ').trim(),
        sheet: !!q('.signin-page > .si-sheet'), stage: !!q('.signin-page > .si-stage'), foot: !!q('.signin-page > .si-foot'),
        reveal: [0, 1, 2, 3, 4, 5].map((i) => pg.querySelectorAll('.r' + i).length), wall: !!q('.si-wall'), logos: pg.querySelectorAll('img').length, title: document.title }; })()`);
    assert.equal(t.h1, 'Sign in to Roots');
    assert.equal(t.title, 'Roots · MK Roots', 'the browser tab: the app is called Roots (C12)');
    assert.equal(t.helper, 'Every project, from design to delivery, in one system.');
    assert.equal(t.label, 'Company email');
    assert.deepEqual(t.primaries, ['Sign in'], 'one gold Sign in button');
    assert.equal(t.forgot, 'Forgot your password? Ask your coordinator.');
    assert.equal(t.footLeft, 'MK Roots · Medical turnkey projects');
    assert.match(t.footRight, /^Roots · [A-Z][a-z]+day, \d{1,2} [A-Z][a-z]+ \d{4} \| \d{2}:\d{2}:\d{2} (AM|PM)$/);
    assert.ok(t.sheet && t.stage && t.foot, 'the page holds the sheet, the stage and the footer');
    assert.deepEqual(t.reveal, [1, 1, 1, 1, 1, 1], 'six reveal items .r0 … .r5');
    assert.equal(t.wall, true, 'the engraved monogram is shown'); assert.equal(t.logos, 0, 'no logo image: the monogram is the only logo');
    // the footer clock is today's date on this device
    const today = await p.eval(`new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/,/g, '').replace(/^(\\w+) /, '$1, ')`);
    assert.ok(t.footRight.includes(today), `${t.footRight} shows ${today}`);
    // Show/Hide: aria-pressed follows the password type
    const pw = `document.querySelector('${LOGIN} [name=password]')`, tg = `document.querySelector('${LOGIN} .si-toggle')`;
    assert.deepEqual(await p.eval(`[${pw}.type, ${tg}.getAttribute('aria-pressed'), ${tg}.textContent]`), ['password', 'false', 'Show']);
    await p.click(`${LOGIN} .si-toggle`);
    assert.deepEqual(await p.eval(`[${pw}.type, ${tg}.getAttribute('aria-pressed'), ${tg}.textContent]`), ['text', 'true', 'Hide']);
    await p.click(`${LOGIN} .si-toggle`);
    assert.deepEqual(await p.eval(`[${pw}.type, ${tg}.getAttribute('aria-pressed'), ${tg}.textContent]`), ['password', 'false', 'Show']);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('errors: empty fields, a wrong password, and "Signing in…" while waiting', async () => {
  const p = await openSignin();
  try {
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Enter your email and password.'`, 3000);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('${LOGIN} input')].map((i) => i.name + '=' + i.getAttribute('aria-invalid'))`), ['email=true', 'password=true']);
    assert.equal(await p.eval(`document.querySelector('${LOGIN} .form-error').getAttribute('role')`), 'alert');
    assert.equal(await p.eval(`document.activeElement.name`), 'email', 'the cursor goes to the first empty field');
    await sleep(300);
    assert.equal(posts(p), 0, 'nothing is sent for empty fields');

    await p.type(`${LOGIN} [name=email]`, 'wrong.one@dentflow.local'); await p.type(`${LOGIN} [name=password]`, 'not-the-password');
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Email or password is incorrect.'`, 5000);
    assert.equal(posts(p), 1);
    assert.deepEqual(await p.eval(`[...document.querySelectorAll('${LOGIN} input')].map((i) => i.getAttribute('aria-invalid'))`), ['false', 'false'], 'filled fields are not marked empty');

    await delayLogin(p, 1000);
    await p.type(`${LOGIN} [name=email]`, 'wrong.two@dentflow.local');
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`document.querySelector('${LOGIN} [type=submit]').textContent === 'Signing in…' && document.querySelector('${LOGIN}').getAttribute('aria-busy') === 'true'`, 600);
    assert.equal(await p.eval(`document.querySelector('${LOGIN} [type=submit]').disabled`), true, 'the button is off while waiting');
    await p.eval(`document.querySelector('${LOGIN} [name=password]').focus()`);
    await p.press('Enter'); // impatient: a second Enter in the password field while the first is still waiting
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Email or password is incorrect.'`, 5000);
    assert.equal(await p.eval(`document.querySelector('${LOGIN} [type=submit]').textContent`), 'Sign in');
    assert.equal(await p.eval(`document.querySelector('${LOGIN}').hasAttribute('aria-busy')`), false);
    assert.equal(posts(p), 2, 'the second Enter sent nothing');
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('double submit: Enter twice quickly sends exactly one POST /api/login', async () => {
  const p = await openSignin();
  try {
    await p.type(`${LOGIN} [name=email]`, 'wrong.three@dentflow.local'); await p.type(`${LOGIN} [name=password]`, 'not-the-password');
    await p.press('Enter'); await p.press('Enter');
    await p.waitFor(`document.querySelector('${LOGIN} .form-error').textContent === 'Email or password is incorrect.'`, 5000);
    await sleep(300);
    assert.equal(posts(p), 1);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('focus: the email field with a mouse, nothing on a touch phone', async () => {
  const d = await openSignin();
  try {
    await d.waitFor(`document.activeElement && document.activeElement.name === 'email'`, 2000);
    assert.equal(await d.eval(`matchMedia('(hover: hover) and (pointer: fine)').matches`), true);
  } finally { await d.close(); }
  const m = await openSignin({ width: 390, height: 844, mobile: true });
  try {
    await sleep(500);
    assert.equal(await m.eval(`matchMedia('(hover: hover) and (pointer: fine)').matches`), false);
    assert.equal(await m.eval(`document.activeElement === document.body`), true, 'no field has focus, so the phone keyboard stays down');
    assert.deepEqual(realErrors(m), []);
  } finally { await m.close(); }
});

test('any key shows the whole form at once', async () => {
  const p = await openSignin();
  try {
    assert.equal(await p.eval(`document.querySelector('.signin-page').classList.contains('is-ready')`), false, 'the intro is still running');
    await p.press('a');
    await p.waitFor(`[0, 1, 2, 3, 4, 5].every((i) => getComputedStyle(document.querySelector('.signin-page .r' + i)).opacity === '1')`, 300);
    assert.equal(await p.eval(`document.querySelector('.signin-page').classList.contains('is-ready')`), true);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

const PHONE = `(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const plans = [...document.querySelectorAll('.si-plan')];
  return { sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth,
    plans: plans.length, hidden: plans.every((e) => getComputedStyle(e).display === 'none'), wallBottom: r('.si-wall').bottom, h1Top: r('.signin-page h1').top, formTop: r('${LOGIN}').top,
    foot: r('.si-foot').bottom }; })()`;

test('375x667: no scrolling, plans hidden, the MK above the form', async () => {
  const p = await openSignin({ width: 375, height: 667, mobile: true });
  try {
    await p.eval('document.fonts.ready.then(() => true)'); await sleep(200);
    const s = await p.eval(PHONE);
    assert.ok(s.sh <= s.ih, `no vertical scroll (${s.sh} > ${s.ih})`);
    assert.ok(s.sw <= s.iw, `no sideways scroll (${s.sw} > ${s.iw})`);
    assert.equal(s.plans, 2); assert.equal(s.hidden, true, 'the floor plans are hidden');
    assert.ok(s.wallBottom <= s.h1Top && s.h1Top < s.formTop, `the MK sits above the form (${JSON.stringify(s)})`);
    assert.ok(s.foot <= s.ih, 'the footer is on screen');
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('test copy: the TEST COPY strip shows on the sign-in page and a 375x667 phone still does not scroll', async () => {
  const d = await startDemo();
  try {
    const p = await openSignin({ width: 375, height: 667, mobile: true }, d.base);
    try {
      await p.waitFor(`!!document.querySelector('#test-strip')`, 3000);
      await p.eval('document.fonts.ready.then(() => true)'); await sleep(200);
      const s = await p.eval(PHONE);
      assert.ok(s.sh <= s.ih, `no vertical scroll under the strip (${s.sh} > ${s.ih})`);
      assert.ok(s.sw <= s.iw, 'no sideways scroll');
      assert.ok((await p.eval(`document.querySelector('.signin-page').getBoundingClientRect().top`)) >= 24, 'the page starts below the strip');
      assert.deepEqual(realErrors(p), []);
    } finally { await p.close(); }
  } finally { await d.stop(); }
});

test('an uploaded logo replaces the monogram: centred above the form, at most 160x96, no wall', async () => {
  const up = await admin.upload('/api/branding/logo', 'company-logo.png', logoPng());
  assert.equal(up.status, 200, up.text);
  try {
    for (const opts of [{ width: 1440, height: 900 }, { width: 390, height: 844, mobile: true }]) {
      const p = await openSignin(opts);
      try {
        await p.waitFor(`(() => { const i = document.querySelector('img.si-brand-logo'); return !!i && i.complete && i.naturalWidth > 0; })()`, 5000);
        const s = await p.eval(`(() => { const i = document.querySelector('img.si-brand-logo'), b = i.getBoundingClientRect(), f = document.querySelector('${LOGIN}').getBoundingClientRect();
          return { src: i.getAttribute('src'), w: b.width, h: b.height, cx: b.left + b.width / 2, fx: f.left + f.width / 2, vw: document.documentElement.clientWidth, bottom: b.bottom, formTop: f.top,
            wall: !!document.querySelector('.si-wall'), plans: document.querySelectorAll('.si-plan').length, foot: document.querySelector('.si-foot > span:first-child').textContent.replace(/\\s+/g, ' ').trim() }; })()`);
        const where = `${opts.width}x${opts.height}`;
        assert.match(s.src, /^\/api\/branding\/logo/, where);
        assert.ok(s.w <= 160 && s.h <= 96, `${where}: at most 160x96 (${s.w}x${s.h})`);
        assert.ok(Math.abs(s.w / s.h - 2) < 0.05, `${where}: keeps its proportions (${s.w}x${s.h})`);
        assert.ok(Math.abs(s.cx - s.vw / 2) <= 2, `${where}: the logo is centred (${s.cx} vs ${s.vw / 2})`);
        assert.ok(Math.abs(s.fx - s.vw / 2) <= 2, `${where}: the form is centred (${s.fx} vs ${s.vw / 2})`);
        assert.ok(s.bottom <= s.formTop, `${where}: the logo sits above the form`);
        assert.equal(s.wall, false, `${where}: no monogram`);
        assert.equal(s.plans, 2, `${where}: the floor plans stay`); assert.equal(s.foot, 'MK Roots · Medical turnkey projects');
        assert.deepEqual(realErrors(p), [], where);
      } finally { await p.close(); }
    }
  } finally {
    const del = await admin.req('DELETE', '/api/branding/logo');
    assert.equal(del.status, 200, del.text);
  }
});

test('first sign-in: the choose-a-password page uses the same frame, ready at once, two password fields', async () => {
  const email = await mustChangeUser();
  const p = await openSignin();
  try {
    // record the state of the password page at the moment it is inserted
    await p.eval(`window.__pw = null; new MutationObserver(() => { const e = document.querySelector('.signin-page[data-view="password"]'); if (e && window.__pw === null) window.__pw = e.classList.contains('is-ready'); }).observe(document.getElementById('app'), { childList: true, subtree: true }); true`);
    await p.type(`${LOGIN} [name=email]`, email); await p.type(`${LOGIN} [name=password]`, TEMP_PW);
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`window.__pw !== null`, 8000);
    assert.equal(await p.eval('window.__pw'), true, '.is-ready is on the page from the start (no intro replay)');
    const s = await p.eval(`(() => { const pg = document.querySelector('.signin-page[data-view="password"]'); const f = pg.querySelector('form[data-form=set-password]');
      return { pw: f.querySelectorAll('input[type=password]').length, err: f.querySelector('.form-error[role=alert]') !== null, sheet: !!pg.querySelector(':scope > .si-sheet'), foot: !!pg.querySelector(':scope > .si-foot'),
        stamp: pg.querySelector('.si-stamp').textContent.replace(/\\s+/g, ' ').trim(), h1: pg.querySelector('h1').textContent }; })()`);
    assert.equal(s.pw, 2); assert.equal(s.err, true); assert.ok(s.sheet && s.foot, 'the same frame');
    assert.match(s.stamp, /^Roots · [A-Z][a-z]+day, \d{1,2} [A-Z][a-z]+ \d{4} \| \d{2}:\d{2}:\d{2} (AM|PM)$/);
    assert.equal(s.h1, 'Choose your password');
    // the two fields must match, then the app opens
    await p.type('form[data-form=set-password] [name=next]', 'NewChosen!2026q'); await p.type('form[data-form=set-password] [name=again]', 'NewChosen!2026x');
    await p.click('form[data-form=set-password] [type=submit]');
    await p.waitFor(`document.querySelector('form[data-form=set-password] .form-error').textContent === 'The two passwords do not match.'`, 3000);
    await p.type('form[data-form=set-password] [name=again]', 'NewChosen!2026q');
    await p.click('form[data-form=set-password] [type=submit]');
    await p.waitFor(`!!document.querySelector('.shell') && !document.querySelector('.signin-page')`, 8000);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('render guard: a hash change while signed out keeps what was typed', async () => {
  const p = await openSignin();
  try {
    await p.type(`${LOGIN} [name=email]`, 'abc@x');
    await p.eval(`document.querySelector('.signin-page').__same = 1; location.hash = '#/x'; true`);
    await sleep(500);
    assert.equal(await p.eval(`document.querySelector('${LOGIN} [name=email]').value`), 'abc@x');
    assert.equal(await p.eval(`document.querySelector('.signin-page').__same`), 1, 'the page was not rebuilt');
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('CSP-ready: no report from the sign-in and password pages, and no request after load', async () => {
  const from = demo.logs.length;
  const email = await mustChangeUser();
  const p = await openSignin();
  try {
    await p.eval('document.fonts.ready.then(() => true)');
    await p.settle({ quietMs: 500 });
    p.requests.length = 0;
    await sleep(12000);
    assert.deepEqual(p.requests.map((r) => r.method + ' ' + r.url), [], 'the sign-in page made no request after it loaded');
    await p.type(`${LOGIN} [name=email]`, email); await p.type(`${LOGIN} [name=password]`, TEMP_PW);
    await p.click(`${LOGIN} [type=submit]`);
    await p.waitFor(`!!document.querySelector('.signin-page[data-view="password"]')`, 8000);
    await sleep(1500);
    assert.deepEqual(demo.logs.slice(from).filter((l) => l.includes('CSP report:')), []);
    assert.deepEqual(realErrors(p), []);
  } finally { await p.close(); }
});

test('check-assets: no style= or on…= in the sign-in template region, and it catches one', () => {
  const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'server-setup', 'check-assets.js')], { cwd: REPO_ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const src = fs.readFileSync(path.join(REPO_ROOT, 'public', 'js', 'shell.js'), 'utf8');
  const a = src.indexOf('/* SIGNIN-TEMPLATE-START */'), b = src.indexOf('/* SIGNIN-TEMPLATE-END */');
  assert.ok(a > 0 && b > a, 'the template region is marked');
  const region = src.slice(a, b);
  assert.ok(region.includes('si-wall') && region.includes('data-form="login"') && region.includes('data-form="set-password"'), 'the region holds both pages');
  assert.doesNotMatch(region, /\bstyle\s*=/); assert.doesNotMatch(region, /\son[a-z]+\s*=/i);
  // the rule itself: a style= inside the region is reported
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-signin-'));
  try {
    const put = (rel, text) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
    fs.mkdirSync(path.join(tmp, 'server-setup'), { recursive: true });
    fs.copyFileSync(path.join(REPO_ROOT, 'server-setup', 'check-assets.js'), path.join(tmp, 'server-setup', 'check-assets.js'));
    put('server.js', "const APP_VERSION = '1.2.0';\nconst MIME = { '.html': 'text/html', '.js': 'text/javascript' };\n");
    put('public/index.html', '<!doctype html><script type="module" src="/js/core.js"></script>');
    put('public/js/core.js', "export const APP_VERSION = '1.2.0';\n");
    put('public/js/shell.js', "const a = `<b style=\"x\">`;\n/* SIGNIN-TEMPLATE-START */\nconst t = `<i style=\"--i:0\"></i><button onclick=\"go()\">`;\n/* SIGNIN-TEMPLATE-END */\n");
    const c = spawnSync(process.execPath, [path.join(tmp, 'server-setup', 'check-assets.js')], { cwd: tmp, encoding: 'utf8' });
    assert.equal(c.status, 1, c.stdout + c.stderr);
    assert.match(c.stdout, /ASSET PROBLEM: public\/js\/shell\.js: the sign-in template has a style= attribute/);
    assert.match(c.stdout, /ASSET PROBLEM: public\/js\/shell\.js: the sign-in template has an onclick= handler/);
    assert.equal(c.stdout.trim().split(/\r?\n/).length, 2, 'a style= outside the region is not the sign-in rule\'s business:\n' + c.stdout);
    put('public/js/shell.js', 'export {};\n');
    const m = spawnSync(process.execPath, [path.join(tmp, 'server-setup', 'check-assets.js')], { cwd: tmp, encoding: 'utf8' });
    assert.match(m.stdout, /ASSET PROBLEM: public\/js\/shell\.js: the sign-in template markers/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
