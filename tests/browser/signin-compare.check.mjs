// The production sign-in page against the owner's locked prototype screenshots (spec §6: "must look the same side by side").
// Reduced motion shows the final state. The footer clock row under the form is masked: it shows the time of the run.
// Writes ours, the reference and a side-by-side (ours | reference | differences in red) to tests/browser/out/signin-compare/.
// Run: node --test --test-concurrency=1 tests/browser/signin-compare.check.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startDemo, REPO_ROOT } from '../helpers/demo-server.mjs';
import { launchEdge } from './cdp.mjs';
import { decodePng, encodePng, diffRatio } from './png.mjs';

const OUT = path.join(REPO_ROOT, 'tests', 'browser', 'out', 'signin-compare');
const REF = path.join(REPO_ROOT, 'docs', 'design', 'signin');
const TOL = 24, MAX = 0.03;
const EXPECTED_401 = /^Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(http:\/\/127\.0\.0\.1:\d+\/api\/me\)$/;

let edge, demo;
before(async () => { edge = await launchEdge(); demo = await startDemo({ testCopy: false }); fs.mkdirSync(OUT, { recursive: true }); });
after(async () => { try { await edge.close(); } finally { await demo.stop(); } });

// ours | reference | where they differ (red over a dimmed copy of ours), with a 16 px gap
function sideBySide(a, b, { tol, ignore }) {
  const gap = 16, W = a.width * 3 + gap * 2, H = a.height, data = new Uint8Array(W * H * 4).fill(255);
  const skip = (x, y) => ignore.some(([ix, iy, iw, ih]) => x >= ix && x < ix + iw && y >= iy && y < iy + ih);
  for (let y = 0; y < H; y++) for (let x = 0; x < a.width; x++) {
    const s = (y * a.width + x) * 4, row = y * W * 4;
    for (let c = 0; c < 4; c++) { data[row + x * 4 + c] = a.data[s + c]; data[row + (a.width + gap + x) * 4 + c] = b.data[s + c]; }
    const differs = !skip(x, y) && [0, 1, 2].some((c) => Math.abs(a.data[s + c] - b.data[s + c]) > tol);
    const d = row + (2 * (a.width + gap) + x) * 4;
    if (differs) data.set([255, 40, 40, 255], d);
    else if (skip(x, y)) data.set([40, 60, 120, 255], d);
    else data.set([a.data[s] >> 2, a.data[s + 1] >> 2, a.data[s + 2] >> 2, 255], d);
  }
  return encodePng({ width: W, height: H, data });
}

for (const [w, h, ref] of [[1920, 1080, 'v4_1920.png'], [390, 844, 'v4_390.png']]) {
  test(`${w}x${h} matches ${ref} (tol ${TOL}, at most ${MAX * 100}% of pixels differ)`, async () => {
    const p = await edge.newPage({ width: w, height: h, reducedMotion: true });
    try {
      await p.goto(demo.base + '/');
      await p.waitFor(`!!document.querySelector('.signin-page[data-view="login"] form[data-form=login]')`, 10000);
      await p.eval('document.fonts.ready.then(() => true)');
      await p.waitFor(`document.activeElement && document.activeElement.name === 'email'`, 2000); // as in the reference: a mouse computer, the cursor in the email field
      await p.settle({ quietMs: 400 });
      await new Promise((r) => setTimeout(r, 300));
      // the clock row: the footer line that holds the date and time, across the form column
      const clock = await p.eval(`(() => { const s = document.querySelector('.si-stamp').getBoundingClientRect(), c = document.querySelector('.si-signin').getBoundingClientRect();
        const l = Math.min(s.left, c.left) - 8, r = Math.max(s.right, c.right) + 8; return [Math.floor(l), Math.floor(s.top - 6), Math.ceil(r - l), Math.ceil(s.height + 12)]; })()`);
      const shot = await p.screenshot(path.join(OUT, `ours-${w}x${h}.png`));
      const a = decodePng(shot), b = decodePng(fs.readFileSync(path.join(REF, ref)));
      fs.copyFileSync(path.join(REF, ref), path.join(OUT, `reference-${w}x${h}.png`));
      assert.equal(a.width, b.width); assert.equal(a.height, b.height);
      const ratio = diffRatio(a, b, { tol: TOL, ignore: [clock] });
      fs.writeFileSync(path.join(OUT, `side-by-side-${w}x${h}.png`), sideBySide(a, b, { tol: TOL, ignore: [clock] }));
      console.log(`signin-compare ${w}x${h}: ${(ratio * 100).toFixed(3)}% of pixels differ (clock row masked: ${clock.join(',')})`);
      assert.ok(ratio <= MAX, `${w}x${h}: ${(ratio * 100).toFixed(3)}% of pixels differ from ${ref} (max ${MAX * 100}%)`);
      assert.deepEqual(p.consoleErrors.filter((e) => !EXPECTED_401.test(e)), []);
    } finally { await p.close(); }
  });
}
