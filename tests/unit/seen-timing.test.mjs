// F11 (final review): ruling R5's "really looked at" moment (a row at least half on screen for 1 s) decides both "Seen by" (C8) and when an
// urgent alert clears (C7). The browser checks can only show that a short glance does not count; this pins the 1 s itself, so lowering it
// (a lead "seeing" a request they scrolled past) fails a test. Run: node --test tests/unit/seen-timing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = fs.readFileSync(path.join(ROOT, 'public', 'js', 'notifications.js'), 'utf8');

test('R5: a row counts as opened only after at least 1 s on screen (DWELL_MS >= 1000), and that is the timer the rows use', () => {
  const m = /\bconst DWELL_MS = (\d+);/.exec(src);
  assert.ok(m, 'DWELL_MS is defined as a plain number in public/js/notifications.js');
  assert.ok(Number(m[1]) >= 1000, `DWELL_MS is ${m[1]} ms; it must be at least 1000 ms`);
  const uses = [...src.matchAll(/\bDWELL_MS\b/g)].length;
  assert.equal(uses, 2, 'defined once and used once');
  assert.match(src, /setTimeout\(\(\) => \{[^]*?\}, DWELL_MS\)/, 'the row timer waits DWELL_MS');
});
