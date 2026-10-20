// Installation 1.6 Task 2, pre-flight ruling F2: the 1.2 typed-signature drawing moved into public/js/sign-pad.js (drawSignature) and must
// keep producing byte-identical PNGs. Two pins:
//   1. drawSignature against a frozen copy of the 1.2 drawing (projects.js signaturePng at a59d2b8, only its two lines that read the stamp
//      and the colours from the box replaced by parameters), for Latin, Arabic, mixed and long names, in the same browser;
//   2. the real sign form (projects.js's wrapper) sends exactly what drawSignature draws from the preview box's stamp and colours.
// Run: node --test --test-concurrency=1 tests/browser/sign-pad.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDemo } from '../helpers/demo-server.mjs';
import { as, createProject } from '../helpers/client.mjs';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';

let edge;
before(async () => { edge = await launchEdge(); });
after(async () => { await edge.close(); });

const SIGNED_OUT_ME = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;
const clean = (page) => page.consoleErrors.filter((e) => !SIGNED_OUT_ME.test(e));

// The 1.2 drawing, frozen (public/js/projects.js lines 159 and 173-203 at a59d2b8). Only its first line (the stamp read from the box) and
// the `const ink = …, muted = …` line (the colours read from the box) are replaced by the parameters stamp, ink and muted.
const REF_12 = `
const rtlFirst = (s) => { const m = /[A-Za-z\\u00c0-\\u024f\\u0600-\\u06ff\\u0750-\\u077f\\u08a0-\\u08ff\\ufb50-\\ufdff\\ufe70-\\ufeff]/.exec(s); return !!m && hasArabic(m[0]); };
const SIG_W = 600, SIG_H = 200, SIG_MAX = 200000; // SIG_MAX: validSig in server.js
const PLEX = '"IBM Plex Sans", "IBM Plex Sans Arabic", sans-serif';
async function signaturePng12(name, stamp, ink, muted) {
  const ar = hasArabic(name), want = ar ? 'Aref Ruqaa' : 'Dancing Script';
  const hand = ar ? '"Aref Ruqaa", "Dancing Script"' : '"Dancing Script", "Aref Ruqaa"';
  const rest = ar ? [...name].filter((c) => !hasArabic(c) && !/[\\s()]/.test(c)).join('') : '';
  const loads = [document.fonts.load(\`56px "\${want}"\`, name), document.fonts.load(\`16px \${PLEX}\`, stamp)];
  if (rest) loads.push(document.fonts.load('56px "Dancing Script"', rest));
  let faces = [];
  try { faces = (await Promise.all(loads)).flat(); } catch { faces = []; }
  const loaded = (re) => faces.some((f) => re.test(f.family.replace(/["']/g, '')) && f.status === 'loaded');
  if (!loaded(new RegExp(\`^\${want}$\`)) || !loaded(/^IBM Plex Sans( Arabic)?$/)) throw new Error('The signature could not be drawn because its font did not load. Check the connection and try again.');
  const draw = (k) => {
    const c = document.createElement('canvas'); c.width = SIG_W * k; c.height = SIG_H * k;
    const g = c.getContext('2d'); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    let size = 64; g.font = \`\${size}px \${hand}\`;
    while (size > 28 && g.measureText(name).width > SIG_W - 48) { size -= 4; g.font = \`\${size}px \${hand}\`; }
    g.direction = rtlFirst(name) ? 'rtl' : 'ltr'; g.fillStyle = ink; g.fillText(name, SIG_W / 2, 114, SIG_W - 48);
    g.strokeStyle = muted; g.lineWidth = 1; g.beginPath(); g.moveTo(24, 140.5); g.lineTo(SIG_W - 24, 140.5); g.stroke();
    g.font = \`16px \${PLEX}\`; g.direction = rtlFirst(stamp) ? 'rtl' : 'ltr'; g.fillStyle = muted; g.fillText(stamp, SIG_W / 2, 172, SIG_W - 48);
    return c.toDataURL('image/png');
  };
  let url = draw(2); if (url.length > SIG_MAX) url = draw(1);
  if (url.length > SIG_MAX) throw new Error('The signature could not be drawn. Try a shorter spelling of your name, or ask the coordinator.');
  return url;
}`;

const CASES = [
  ['Nour (Designer)', 'Nour (Designer) · designer@dentflow.local · 20 Oct 2026 09:05 AM'],
  ['nour (designer)', 'Nour (Designer) · designer@dentflow.local · 1 Nov 2026 11:59 PM'],
  ['أحمد عبد الله', 'أحمد عبد الله · ahmed@dentflow.local · 20 Oct 2026 09:05 AM'],
  ['احمد عَبد الله (Ahmed)', 'احمد عَبد الله (Ahmed) · ahmed@dentflow.local · 20 Oct 2026 09:05 AM'],
  ['Nour نور', 'Nour نور · n@dentflow.local · 20 Oct 2026 09:05 AM'],
  ['Abdelrahmanmohamedabdelazizelsayed Mostafa Ibrahim Khalil Hassan Omar', 'Abdelrahmanmohamedabdelazizelsayed Mostafa Ibrahim Khalil Hassan Omar · long@dentflow.local · 20 Oct 2026 09:05 AM'],
];

test('drawSignature draws byte for byte what the 1.2 signaturePng drew', async () => {
  const d = await startDemo();
  try {
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem'); // the app's stylesheet (and so its @font-face rules) is loaded
    const out = await page.eval(`(async () => {
      const { hasArabic } = await import('/js/format.js');
      const sp = await import('/js/sign-pad.js');
      ${REF_12}
      const res = [];
      for (const [name, stamp] of ${JSON.stringify(CASES)}) for (const [ink, muted] of [['rgb(236, 230, 220)', 'rgb(163, 154, 140)'], ['rgb(20, 19, 18)', 'rgb(90, 80, 70)']]) {
        const a = await signaturePng12(name, stamp, ink, muted), b = await sp.drawSignature(name, stamp, { ink, muted });
        res.push({ name, ink, same: a === b, len: a.length, png: a.startsWith('data:image/png;base64,') });
      }
      return { res, sizes: [sp.SIG_W, sp.SIG_H, sp.SIG_MAX] };
    })()`);
    assert.deepEqual(out.sizes, [600, 200, 200000]);
    assert.equal(out.res.length, CASES.length * 2);
    for (const r of out.res) {
      assert.equal(r.png, true, r.name);
      assert.ok(r.len > 1000 && r.len <= 200000, `${r.name}: ${r.len}`);
      assert.equal(r.same, true, `${r.name} (${r.ink}): the PNG differs from the 1.2 drawing`);
    }
    // the colours really are used: two colour sets give two different images
    const differ = await page.eval(`(async () => { const sp = await import('/js/sign-pad.js');
      return (await sp.drawSignature('Nour', 'stamp', { ink: 'rgb(255, 0, 0)', muted: 'rgb(0, 0, 255)' })) !== (await sp.drawSignature('Nour', 'stamp', { ink: 'rgb(0, 128, 0)', muted: 'rgb(0, 0, 255)' })); })()`);
    assert.equal(differ, true);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});

test('the sign form sends exactly what drawSignature draws from its preview box', async () => {
  const d = await startDemo();
  try {
    const admin = await as(d, 'admin');
    const made = await createProject(admin, { name: 'Sign pad wrapper', doctor: 'Dr. W', department_id: 1 });
    assert.equal(made.status, 200, made.text);
    const page = await edge.newPage({ width: 1440, height: 900 });
    await page.goto(d.base + '/');
    await signIn(page, d, 'dmem');
    await page.eval(`location.hash = '#/project/${made.json.id}/overview'`);
    await page.waitFor(`!!document.querySelector('.drawer [data-act=sign]')`, 8000);
    await page.click('.drawer [data-act=sign]');
    await page.waitFor(`!!document.querySelector('#modal-root form[data-form=sign] input[name=signature_name]')`);
    await page.type('#modal-root input[name=signature_name]', 'Nour (Designer)');
    // hold the POST back, so the dialog (its stamp line and colours, as the wrapper used them) is still there to read
    await page.eval(`(() => { window.__sent = null; const f = window.fetch; window.fetch = async (u, o) => { if (o && o.method === 'POST' && /\\/sign$/.test(String(u))) { window.__sent = String(o.body); await new Promise((r) => setTimeout(r, 1500)); } return f.call(window, u, o); }; return true; })()`);
    await page.click('#modal-root form [type=submit]');
    await page.waitFor('window.__sent !== null', 8000);
    const got = await page.eval(`(async () => {
      const sp = await import('/js/sign-pad.js');
      const box = document.querySelector('#modal-root .sig-type'), stampEl = box.querySelector('.sig-stamp');
      const sent = JSON.parse(window.__sent);
      const again = await sp.drawSignature(sent.signature_name, stampEl.textContent, { ink: getComputedStyle(box.querySelector('.sig-name')).color, muted: getComputedStyle(stampEl).color });
      return { same: again === sent.signature, name: sent.signature_name, stamp: stampEl.textContent };
    })()`);
    assert.equal(got.name, 'Nour (Designer)');
    assert.match(got.stamp, /^Nour \(Designer\) · designer@dentflow\.local · /);
    assert.equal(got.same, true, 'the wrapper passes the name, the stamp and the box colours through unchanged');
    await page.waitFor(`document.querySelectorAll('#modal-root form').length === 0`, 8000);
    assert.deepEqual(clean(page), []);
    assert.deepEqual(d.errors(), []);
  } finally { await d.stop(); }
});
