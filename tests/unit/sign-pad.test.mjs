// Installation 1.6 Task 2: public/js/sign-pad.js is the one signature drawing (Site 1.3 17.1 / 17.10, Installation spec 11.3 change 10).
// The 1.2 typed-signature drawing moved there verbatim; projects.js keeps only a thin wrapper that reads the colours from its preview box.
// Byte-identical output is pinned in the browser (tests/browser/sign-pad.check.mjs, pre-flight ruling F2).
// Run: node --test tests/unit/sign-pad.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

test('sign-pad.js is the one signature drawing: projects.js imports drawSignature and draws no canvas itself', () => {
  const pj = read('public/js/projects.js'), sp = read('public/js/sign-pad.js');
  assert.match(pj, /import \{[^}]*drawSignature[^}]*\} from '\.\/sign-pad\.js'/);
  assert.doesNotMatch(pj, /getContext\('2d'\)/);
  assert.match(sp, /export async function drawSignature\(name, stamp, \{ ink, muted \}\)/);
});

test('sign-pad.js: the sizes are exported once, the colours are parameters, and nothing else in the app draws a signature', () => {
  const sp = read('public/js/sign-pad.js'), pj = read('public/js/projects.js');
  assert.match(sp, /^export const SIG_W = 600, SIG_H = 200, SIG_MAX = 200000;/m);
  assert.doesNotMatch(pj, /SIG_W\s*=|SIG_H\s*=|SIG_MAX\s*=/, 'projects.js no longer defines the sizes');
  // ruling F2: the module reads no colours or text from the page; the caller passes them
  assert.doesNotMatch(sp, /getComputedStyle|querySelector|document\.getElement/);
  // it imports only format.js (hasArabic), never core.js or an area module
  const imports = [...sp.matchAll(/^import .* from '([^']+)';/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['./format.js']);
  // one PNG writer for signatures: no other module draws text into a canvas or writes a PNG data URL
  for (const f of fs.readdirSync(path.join(REPO_ROOT, 'public/js')).filter((x) => x.endsWith('.js') && x !== 'sign-pad.js')) {
    const src = read(`public/js/${f}`);
    assert.doesNotMatch(src, /fillText\(|toDataURL\('image\/png'\)/, `${f} draws a signature of its own`);
  }
  // the wrapper keeps the 1.2 name and reads the two colours from its box
  assert.match(pj, /async function signaturePng\(box, name\)/);
  assert.match(pj, /drawSignature\(name, stamp, \{ ink: getComputedStyle\(box\.querySelector\('\.sig-name'\)\)\.color, muted: getComputedStyle\(stampEl\)\.color \}\)/);
});

test('sign-pad.js is preloaded like every other module', () => {
  assert.ok(read('public/index.html').includes('<link rel="modulepreload" href="/js/sign-pad.js">'));
});
