// C1 (Task A6): the typed-signature name rule. nameKey() in public/js/format.js (the form checks before sending) and the copy in server.js
// (the server checks again, never trusting the page) must be the same code. Run: node --test tests/unit/typed-signature.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameKey, cleanName, hasArabic } from '../../public/js/format.js';
import { NAME_CASES } from '../helpers/name-cases.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

test('nameKey: the cases of the rule', () => {
  for (const [account, typed, ok] of NAME_CASES) {
    assert.equal(!!nameKey(typed) && nameKey(typed) === nameKey(account), ok, `${JSON.stringify(typed)} for the account ${JSON.stringify(account)}`);
  }
  assert.equal(nameKey('  A  b '), 'a b');
  assert.equal(nameKey(null), '');
  assert.equal(nameKey('أحـمد'), 'احمد');
});

test('the server checks with the very same nameKey code (between the NAME-KEY markers)', () => {
  const block = (file) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const m = /\/\/ NAME-KEY-START\r?\n([\s\S]*?)\/\/ NAME-KEY-END/.exec(src);
    assert.ok(m, `${file} has the NAME-KEY markers`);
    return m[1].replace(/^export /gm, '').trim();
  };
  const client = block('public/js/format.js'), server = block('server.js');
  assert.ok(client.startsWith('const nameKey = '), client.slice(0, 40));
  assert.match(client, /^const cleanName = /m, 'the stored-name cleaner is in the shared block too (A10)');
  assert.equal(server, client);
});

// A10 (A6 review N1): the typed name is stored without invisible direction or zero-width marks and in its plain (NFKC) letters, so the
// "Signed by" line never shows a garbled or oddly styled copy of the person's own name. Spaces are collapsed and trimmed as before.
test('cleanName: invisible marks out, compatibility letters unfolded, spaces tidied; the name rule gives the same answer', () => {
  assert.equal(cleanName('Nour​ (Designer)'), 'Nour (Designer)');
  assert.equal(cleanName('‮Nour (Designer)‬'), 'Nour (Designer)');
  assert.equal(cleanName('⁦Nour⁩ ‎(Designer)‏﻿'), 'Nour (Designer)');
  assert.equal(cleanName('Ｎｏｕｒ　(Designer)'), 'Nour (Designer)', 'fullwidth letters and the ideographic space');
  assert.equal(cleanName('  Nour    (Designer) '), 'Nour (Designer)');
  assert.equal(cleanName('﻿أحمد‏ عبد الله'), 'أحمد عبد الله');
  assert.equal(cleanName('ﻻ'), 'لا', 'the lam-alef ligature becomes its two letters');
  assert.equal(cleanName('احمد عَبد الله'), 'احمد عَبد الله', 'Arabic diacritics are part of what was typed and stay');
  assert.equal(cleanName(null), ''); assert.equal(cleanName('​‍'), '');
  for (const [account, typed] of NAME_CASES) {
    assert.equal(nameKey(cleanName(typed)), nameKey(typed), `cleaning keeps the rule's answer for ${JSON.stringify(typed)}`);
    assert.equal(nameKey(cleanName(account)), nameKey(account));
  }
});

test('hasArabic: Arabic letters pick the Arabic handwriting', () => {
  assert.equal(hasArabic('Nour (Designer)'), false);
  assert.equal(hasArabic('نور حسن'), true);
  assert.equal(hasArabic('Nour نور'), true);
  assert.equal(hasArabic(''), false);
});
