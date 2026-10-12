// Task 30 browser checks (spec 7.7, 7.8, 17.16): Marketing on a phone and Calls & visits.
//  - 390x844: the marketing project header does not stick (scrolls away) and is at most 120 px high; the 5 pipeline figures are one
//    .mkt-summary line; "Storage used by photos & videos" replaces "Library size on the server".
//  - Calls & visits: the search box asks the server (an old answer never overwrites a newer one); Edit saves with one PATCH even on a
//    double click, and the row then shows "edited".
// Run: node --test --test-concurrency=1 tests/browser/marketing-reception.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn, noHorizontalScroll } from './ui.mjs';
import { withDb } from '../helpers/db.mjs';

let edge, d;
before(async () => { edge = await launchEdge(); d = await startDemo(); });
after(async () => { await edge.close(); await d.stop(); assert.deepEqual(d.errors(), []); });

const J = JSON.stringify;
const MKT = 4, REC = 7;
const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function openApp(who, size) {
  const page = await edge.newPage({ width: 1440, height: 900, ...size });
  await page.goto(d.base + '/');
  await signIn(page, d, who);
  return page;
}
async function goHash(page, hash, ready) {
  await page.eval(`location.hash = ${J(hash)}`);
  await page.waitFor(ready, 10000);
  await page.settle();
}
const header = (page) => page.eval(`(() => { const h = document.querySelector('.topbar'); const r = h.getBoundingClientRect(); return { position: getComputedStyle(h).position, height: Math.round(r.height), top: Math.round(r.top) }; })()`);

test('marketing on a phone: compact header that does not stick, a compact summary block, new storage label', async () => {
  const mkt = await as(d, 'mkt');
  const pid = (await mkt.req('GET', '/api/mkt/pipeline')).json.projects[0].id;
  const page = await openApp('mkt', { width: 390, height: 844, mobile: true });
  try {
    // the project page
    await goHash(page, `#/mkt/${pid}`, `!!document.querySelector('.shot')`);
    let h = await header(page);
    assert.ok(!['sticky', 'fixed'].includes(h.position), `header position is ${h.position}`);
    assert.ok(h.height <= 120, `header is ${h.height}px high`);
    const strip = await page.eval(`parseFloat(getComputedStyle(document.body).paddingTop)`);
    assert.equal(h.top, strip, `the header starts right under the TEST COPY strip (${strip}px), not below a gap`);
    const bell = await page.eval(`(() => { const r = document.querySelector('.bell').getBoundingClientRect(); return innerWidth - r.right; })()`);
    assert.ok(Math.abs(bell - 16) <= 1, `the bell sits at the right edge (${bell}px)`);
    await page.eval(`scrollTo(0, 500)`); await sleep(100);
    const scrolled = await page.eval(`scrollY`);
    assert.ok(scrolled > 150, `the page scrolled (${scrolled})`);
    assert.ok((await header(page)).top < 0, 'the header scrolled away with the page');
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll on the project page');
    // the pipeline
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('.mkt-summary')`);
    h = await header(page);
    assert.ok(!['sticky', 'fixed'].includes(h.position), `pipeline header is ${h.position}`);
    assert.equal(h.top, strip, 'the pipeline header starts right under the strip too');
    assert.ok(Math.abs((await page.eval(`(() => { const r = document.querySelector('.bell').getBoundingClientRect(); return innerWidth - r.right; })()`)) - 16) <= 1, 'the bell is at the right edge on the pipeline too'); // it carries the department's own buttons too, so only the project header has the 120 px limit
    // ruling M3: one compact block (it may wrap to a few short lines), once on the page, all 5 values, at most 72 px tall
    const sum = await page.eval(`(() => { const all = document.querySelectorAll('.mkt-summary'); const s = all[0]; const r = s.getBoundingClientRect(); const kids = [...s.querySelectorAll(':scope > .stat')];
      return { blocks: all.length, n: kids.length, values: kids.map((k) => k.querySelector('.n').textContent.trim()), labels: kids.map((k) => k.querySelector('.l').textContent.trim()), height: Math.round(r.height) }; })()`);
    assert.equal(sum.blocks, 1, 'one summary block');
    assert.equal(sum.n, 5, 'five figures');
    assert.ok(sum.values.every((v) => v !== ''), `every figure has a value: ${sum.values}`);
    assert.ok(sum.labels.every((v) => v !== ''));
    assert.ok(sum.height <= 72, `the summary is ${sum.height}px high, not a block of tiles`);
    const body = await page.eval(`document.body.innerText`);
    assert.ok(body.includes('Storage used by photos & videos'), 'new label');
    assert.ok(!body.includes('Library size on the server'), 'old label gone');
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll on the pipeline');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('marketing on a desktop keeps the stat tiles and a sticky header', async () => {
  const page = await openApp('mkt');
  try {
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('.mkt-summary')`);
    const tops = await page.eval(`[...document.querySelectorAll('.mkt-summary > .stat')].map((k) => Math.round(k.getBoundingClientRect().top))`);
    assert.equal(tops.length, 5); assert.equal(new Set(tops).size, 1, 'one row of tiles');
    assert.equal(await page.eval(`getComputedStyle(document.querySelector('.topbar')).position`), 'sticky');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('Calls & visits: search through the server, ignore stale answers, edit once, show "edited"', async () => {
  const rec = await as(d, 'rec');
  for (const [contact, subject] of [['Dr. Hala Fouad', 'Quote for waiting-room chairs'], ['Mr. Karim', 'Courier pickup'], ['Ms. Salma', 'Visit about the lab bench']]) {
    assert.equal((await rec.req('POST', '/api/logs', { department_id: REC, kind: 'visit', contact, subject, notes: 'n' })).status, 200);
  }
  const page = await openApp('rec');
  const rows = () => page.eval(`[...document.querySelectorAll('[data-log-list] .item')].map((r) => r.textContent.replace(/\\s+/g, ' ').trim())`);
  const apiCalls = () => page.requests.filter((r) => r.method === 'GET' && /\/api\/logs\?/.test(r.url));
  try {
    await goHash(page, `#/dept/${REC}/log`, `!!document.querySelector('[data-log-q]')`);
    assert.equal((await rows()).length, 4, 'demo call plus three');

    // search goes to the server
    await page.type('[data-log-q]', 'Mona');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    assert.ok(apiCalls().some((r) => /department=7&q=Mona$/.test(r.url)), 'the page asked the server');
    assert.match((await rows())[0], /Dr\. Mona Adel/);
    assert.match(await page.eval(`document.querySelector('[data-log-count]').textContent`), /1 found/);
    await page.type('[data-log-q]', 'nobody-has-this');
    await page.waitFor(`!!document.querySelector('[data-log-list] .empty, [data-log-list] .none') || document.querySelectorAll('[data-log-list] .item').length === 0`, 5000);
    assert.match(await page.eval(`document.querySelector('[data-log-list]').textContent`), /No entries match/);

    // a slow answer to an old question never overwrites the newer one
    await page.eval(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f.call(window, u, o); if (/q=Zzslow/.test(String(u))) await new Promise((x) => setTimeout(x, 900)); return r; }; })()`);
    await page.type('[data-log-q]', 'Zzslow');
    await sleep(450); // past the 250 ms wait: the slow request is on its way
    await page.type('[data-log-q]', 'Karim');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    await sleep(1200); // the slow answer arrives now
    const after = await rows();
    assert.equal(after.length, 1); assert.match(after[0], /Mr\. Karim/, 'still the newest question\'s answer');

    // empty box = the full list again
    await page.type('[data-log-q]', '');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 4`, 5000);

    // edit, with a double click on Save
    await page.type('[data-log-q]', 'Mona');
    await page.waitFor(`document.querySelectorAll('[data-log-list] .item').length === 1`, 5000);
    assert.ok(!/edited/.test((await rows())[0]), 'not edited yet');
    await page.click('[data-log-list] [data-act=edit-log]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=edit-log]')`, 5000);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=subject]').value`), 'Asked about the floor 2 timeline');
    await page.type('#modal-root [name=subject]', 'Asked about the floor 3 timeline');
    await page.eval(`(() => { const b = document.querySelector('#modal-root form[data-form=edit-log] [type=submit]'); b.click(); b.click(); })()`);
    await page.waitFor(`!document.querySelector('#modal-root form')`, 5000);
    await page.waitFor(`/edited/.test(document.querySelector('[data-log-list]').textContent)`, 5000);
    const patches = page.requests.filter((r) => r.method === 'PATCH' && /\/api\/logs\/\d+$/.test(r.url));
    assert.equal(patches.length, 1, 'one PATCH for a double click');
    const r1 = (await rows())[0];
    assert.match(r1, /floor 3 timeline/); assert.match(r1, /edited/);
    assert.equal(await page.eval(`document.querySelector('[data-log-q]').value`), 'Mona', 'the search text survived the refresh');
    assert.equal((await rows()).length, 1);
    // the title says who and when
    assert.match(await page.eval(`document.querySelector('[data-log-list] .log-edited').title`), /^Edited by .+, .+\d{4} \d\d:\d\d [AP]M$/);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});

test('marketing on a phone: a long project name wraps to two lines, stays in 120 px, and is in the title', async () => {
  const admin = await as(d, 'admin');
  const name = 'Smile Dental Clinic Heliopolis second branch fit-out phase two';
  const made = await admin.req('POST', '/api/projects', { name, doctor: 'Dr. Long Name', department_id: 1, job_type: 'clinic' });
  assert.equal(made.status, 200, made.text);
  const page = await openApp('mkt', { width: 390, height: 844, mobile: true });
  try {
    await goHash(page, `#/mkt/${made.json.id}`, `!!document.querySelector('.shot')`);
    const h = await header(page);
    assert.ok(h.height <= 120, `header is ${h.height}px high`);
    const t = await page.eval(`(() => { const e = document.querySelector('.topbar h1'); const lh = parseFloat(getComputedStyle(e).lineHeight); return { lines: Math.round(e.getBoundingClientRect().height / lh), title: e.title, text: e.textContent }; })()`);
    assert.equal(t.lines, 2, 'two lines, not cut to one');
    assert.equal(t.title, name); assert.equal(t.text, name);
    assert.ok(await noHorizontalScroll(page));
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});
// ------------------------------------------------------------------------------------------------ C9 (Task A7): the podcast episode link
// A10: a dialog puts the cursor in its first field 30 ms after it opens (core.js modal()). Typing into another field before that lands in the first
// field instead, so the checks wait until the cursor is inside the dialog before they type.
const modalReady = (page) => page.waitFor(`(() => { const m = document.querySelector('#modal-root .modal'); return !!m && m.contains(document.activeElement); })()`, 3000);
test('podcast: the Listen link opens in a new tab with rel noopener noreferrer, is set and cleared in the form, and never renders javascript: or data: addresses', { timeout: 240000 }, async () => {
  const mkt = await as(d, 'mkt');
  const mk = async (body) => { const r = await mkt.req('POST', '/api/mkt/episodes', body); assert.equal(r.status, 200, r.text); return r.json.id; };
  const LISTEN = 'https://podcasts.example.com/mk-roots/ep-1?a=1&b=2';
  await mk({ title: 'Linked episode', link: LISTEN }); await mk({ title: 'Plain episode' });
  // addresses an older or damaged database could hold: the page must not turn them into links
  const NASTY = ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'JAVASCRIPT:alert(2)', ' javascript:alert(3)', 'https://example.com/a"onmouseover="alert(4)<b>&amp;'];
  withDb(d.dataDir, (db) => { NASTY.forEach((l, i) => db.prepare(`INSERT INTO mkt_episodes (title,guest,status,notes,link,created_at) VALUES (?,'','idea','',?,?)`).run('Nasty ' + i, l, new Date().toISOString())); });
  const page = await openApp('mkt');
  const row = (title) => `[...document.querySelectorAll('#app .panel.list .item')].find((r) => r.querySelector('.ttl').textContent.trim() === ${J(title)})`;
  const listen = (title) => page.eval(`(() => { const r = ${row(title)}; const a = r && r.querySelector('a[href]'); return a ? { text: a.textContent.trim(), href: a.getAttribute('href'), target: a.target, rel: a.rel, title: a.title, attrs: a.getAttributeNames().sort(), label: a.getAttribute('aria-label'), cls: a.className } : null; })()`);
  const OK_400 = /^Failed to load resource: the server responded with a status of 400 \(Bad Request\) \(http:\/\/127\.0\.0\.1:\d+\/api\/mkt\/episodes\/\d+\)$/;
  try {
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('[data-act=mkt-sub][data-sub=podcast]')`);
    await page.click('[data-act=mkt-sub][data-sub=podcast]');
    await page.waitFor(`!!document.querySelector('[data-act=ep-add]')`, 8000); await page.settle();
    // the stored link shows as "Listen", in a new tab, with rel, and the address is exactly the stored one (the & survived the HTML)
    const a = await listen('Linked episode');
    assert.ok(a, 'the episode with a link has a Listen link');
    assert.equal(a.text, 'Listen'); assert.equal(a.href, LISTEN); assert.equal(a.title, LISTEN, 'the hover text is the address'); assert.equal(a.target, '_blank'); assert.equal(a.rel, 'noopener noreferrer');
    assert.deepEqual(a.attrs, ['aria-label', 'class', 'href', 'rel', 'target', 'title'], 'no style, no event attributes (title is the readable address)');
    assert.match(a.label, /^Listen to Linked episode/); assert.ok(!/\bprimary\b/.test(a.cls), 'not the gold button');
    assert.equal(await listen('Plain episode'), null, 'no link, no Listen');
    // nothing dangerous became a link: the four rows with javascript: or data: have no Listen link, and no anchor on the page points at javascript: or data:
    for (let i = 0; i < 4; i++) assert.equal(await listen('Nasty ' + i), null, `Nasty ${i} has no link`);
    const quoted = await listen('Nasty 4'); // a real https address with quote and angle characters: it is a link, escaped, and the quote does not open a new attribute
    assert.ok(quoted && quoted.href === NASTY[4], 'the https address is a link with its exact text'); assert.deepEqual(quoted.attrs, ['aria-label', 'class', 'href', 'rel', 'target', 'title']);
    assert.equal(await page.eval(`[...document.querySelectorAll('#app a[href]')].filter((x) => /^\\s*(javascript|data|vbscript):/i.test(x.getAttribute('href'))).length`), 0, 'no javascript: or data: anchor anywhere');
    assert.equal(await page.eval(`document.querySelectorAll('#app [onmouseover], #app [onclick]').length`), 0, 'no event attributes were injected');
    assert.equal(await page.eval(`document.querySelectorAll('#app .btn.primary').length`), 1, 'one gold button on the screen (New episode)');
    assert.ok(await noHorizontalScroll(page));

    // set it in the form: the field is there with the same look as the others, a bad address shows a plain message and saves nothing
    await page.eval(`(() => { const r = ${row('Plain episode')}; r.querySelector('[data-act=ep-edit]').click(); })()`);
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=ep] [name=link]')`, 5000); await modalReady(page);
    const f = await page.eval(`(() => { const i = document.querySelector('#modal-root [name=link]'); const t = document.querySelector('#modal-root [name=title]'); return { cls: i.className, titleCls: t.className, maxlength: i.maxLength, value: i.value, label: i.closest('label').querySelector('span').textContent.trim(), placeholder: i.placeholder }; })()`);
    assert.equal(f.cls, f.titleCls, 'same input style as the other fields'); assert.equal(f.maxlength, 500); assert.equal(f.value, ''); assert.match(f.label, /^Link/); assert.match(f.placeholder, /^https:\/\//);
    await page.type('#modal-root [name=link]', 'javascript:alert(1)');
    await page.click('#modal-root form[data-form=ep] [type=submit]');
    await page.waitFor(`(document.querySelector('#modal-root .form-error')?.textContent || '').trim() !== ''`, 5000);
    assert.match(await page.eval(`document.querySelector('#modal-root .form-error').textContent`), /http:\/\/ or https:\/\//);
    assert.equal(await page.eval(`!!document.querySelector('#modal-root form[data-form=ep]')`), true, 'the form stays open with what was typed');
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=link]').value`), 'javascript:alert(1)');
    assert.equal((await mkt.req('GET', '/api/mkt/episodes')).json.episodes.find((e) => e.title === 'Plain episode').link, null);
    await page.type('#modal-root [name=link]', '  https://open.example.org/shows/mk-roots/2  ');
    const before = page.requests.filter((r) => r.method === 'PATCH' && /\/api\/mkt\/episodes\/\d+$/.test(r.url)).length;
    await page.eval(`(() => { const b = document.querySelector('#modal-root form[data-form=ep] [type=submit]'); b.click(); b.click(); })()`);
    await page.waitFor(`!document.querySelector('#modal-root form')`, 5000);
    await page.waitFor(`!!(${row('Plain episode')}).querySelector('a[href]')`, 5000);
    // one PATCH for the bad address (400) is already counted before; the double click on the good one sent exactly one more
    assert.equal(page.requests.filter((r) => r.method === 'PATCH' && /\/api\/mkt\/episodes\/\d+$/.test(r.url)).length - before, 1, 'a double click sends one request');
    const b = await listen('Plain episode');
    assert.deepEqual([b.text, b.href, b.target, b.rel], ['Listen', 'https://open.example.org/shows/mk-roots/2', '_blank', 'noopener noreferrer']);

    // the status drop-down saves only the status: the link stays
    await page.eval(`(() => { const s = ${row('Plain episode')}.querySelector('select[data-mkt-status]'); s.value = 'published'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await page.waitFor(`[...document.querySelectorAll('#toast-root .toast')].some((t) => t.textContent.includes('Status updated'))`, 5000);
    assert.equal((await mkt.req('GET', '/api/mkt/episodes')).json.episodes.find((e) => e.title === 'Plain episode').link, 'https://open.example.org/shows/mk-roots/2');

    // clear it: an empty box removes the link and the Listen link disappears
    await page.eval(`${row('Plain episode')}.querySelector('[data-act=ep-edit]').click()`);
    await page.waitFor(`!!document.querySelector('#modal-root [name=link]')`, 5000); await modalReady(page);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=link]').value`), 'https://open.example.org/shows/mk-roots/2', 'the form shows the saved link');
    await page.type('#modal-root [name=link]', '');
    await page.click('#modal-root form[data-form=ep] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form')`, 5000);
    await page.waitFor(`!(${row('Plain episode')}).querySelector('a[href]')`, 5000);
    assert.equal((await mkt.req('GET', '/api/mkt/episodes')).json.episodes.find((e) => e.title === 'Plain episode').link, null);

    // a new episode can be made with a link straight away
    await page.click('[data-act=ep-add]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=ep] [name=link]')`, 5000); await modalReady(page);
    await page.type('#modal-root [name=title]', 'Brand new episode'); await page.type('#modal-root [name=link]', 'http://example.net/new');
    await page.click('#modal-root form[data-form=ep] [type=submit]');
    await page.waitFor(`!!(${row('Brand new episode')})`, 5000);
    assert.equal((await listen('Brand new episode')).href, 'http://example.net/new');
    assert.deepEqual(page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e) && !OK_400.test(e)), []);
  } finally { await page.close(); }
});
// Review M1, M2, M9: an Arabic address is shown readable (hover text and the form), saved encoded, and the row with the Listen link fits a 360 px phone.
test('podcast on a 360 px phone: the Listen link fits, and an Arabic address reads as typed in the form and the hover text', { timeout: 240000 }, async () => {
  const mkt = await as(d, 'mkt');
  const AR = 'https://example.com/حلقة-العيادة-الأولى';
  const long = 'Episode with a very long title ' + 'Longwordwithoutbreaks'.repeat(8);
  for (const [title, link] of [['Arabic link', AR], [long, 'https://podcasts.example.com/' + 'a'.repeat(450)]]) {
    const r = await mkt.req('POST', '/api/mkt/episodes', { title, link, guest: 'Dr. Guest', notes: 'Notes' }); assert.equal(r.status, 200, r.text);
  }
  const stored = (await mkt.req('GET', '/api/mkt/episodes')).json.episodes.find((e) => e.title === 'Arabic link').link;
  assert.ok(stored.includes('%D8%'), 'saved in the encoded form'); assert.equal(decodeURI(stored), AR);
  const page = await openApp('mkt', { width: 360, height: 640, mobile: true });
  try {
    await goHash(page, `#/dept/${MKT}/marketing`, `!!document.querySelector('[data-act=mkt-sub][data-sub=podcast]')`);
    await page.eval(`document.querySelector('[data-act=mkt-sub][data-sub=podcast]').click()`);
    await page.waitFor(`document.querySelectorAll('#app .panel.list .item a[href][target=_blank]').length >= 2`, 8000); await page.settle();
    const info = await page.eval(`(() => [...document.querySelectorAll('#app .panel.list .item')].filter((r) => r.querySelector('a[href][target=_blank]')).map((r) => { const a = r.querySelector('a[href][target=_blank]'); const b = a.getBoundingClientRect();
      const btns = [...r.querySelectorAll('.btn')].map((x) => { const q = x.getBoundingClientRect(); return { text: x.textContent.trim(), left: Math.round(q.left), right: Math.round(q.right), top: Math.round(q.top), bottom: Math.round(q.bottom) }; });
      return { title: r.querySelector('.ttl').textContent.trim().slice(0, 30), hover: a.title, listenInside: b.left >= 0 && b.right <= innerWidth, btns }; }))()`);
    assert.ok(info.length >= 2);
    for (const r of info) {
      assert.ok(r.listenInside, `${r.title}: Listen is inside the screen`);
      assert.ok(r.btns.every((b) => b.left >= 0 && b.right <= 360), `${r.title}: every button is inside 360 px: ${J(r.btns)}`);
      for (let i = 0; i < r.btns.length; i++) for (let j = i + 1; j < r.btns.length; j++) { const a = r.btns[i], b = r.btns[j];
        assert.ok(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1, `${r.title}: ${a.text} and ${b.text} do not overlap`); }
    }
    assert.equal(info.find((r) => r.title === 'Arabic link').hover, AR, 'the hover text is the readable address');
    assert.ok(await noHorizontalScroll(page), 'no sideways scroll with the Listen link and a long title');
    // the form shows the readable address, and saving it unchanged keeps the same stored address
    await page.eval(`[...document.querySelectorAll('#app .panel.list .item')].find((r) => r.querySelector('.ttl').textContent.trim() === 'Arabic link').querySelector('[data-act=ep-edit]').click()`);
    await page.waitFor(`!!document.querySelector('#modal-root [name=link]')`, 5000); await modalReady(page);
    assert.equal(await page.eval(`document.querySelector('#modal-root [name=link]').value`), AR);
    await page.click('#modal-root form[data-form=ep] [type=submit]');
    await page.waitFor(`!document.querySelector('#modal-root form')`, 5000);
    assert.equal((await mkt.req('GET', '/api/mkt/episodes')).json.episodes.find((e) => e.title === 'Arabic link').link, stored, 'saved again, the stored address is the same');
    assert.deepEqual(clean(page), []);
  } finally { await page.close(); }
});