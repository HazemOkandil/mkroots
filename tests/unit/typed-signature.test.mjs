// C1 (Task A6): the typed-signature name rule. nameKey() in public/js/format.js (the form checks before sending) and the copy in server.js
// (the server checks again, never trusting the page) must be the same code. Run: node --test tests/unit/typed-signature.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nameKey, hasArabic } from '../../public/js/format.js';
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
    return m[1].replace(/^export /m, '').trim();
  };
  const client = block('public/js/format.js'), server = block('server.js');
  assert.ok(client.startsWith('const nameKey = '), client.slice(0, 40));
  assert.equal(server, client);
});

test('hasArabic: Arabic letters pick the Arabic handwriting', () => {
  assert.equal(hasArabic('Nour (Designer)'), false);
  assert.equal(hasArabic('نور حسن'), true);
  assert.equal(hasArabic('Nour نور'), true);
  assert.equal(hasArabic(''), false);
});
