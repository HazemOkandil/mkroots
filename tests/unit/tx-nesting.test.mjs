// Task 1 review M1: tx() in server.js nests. Inside another tx() (or a hook's savepoint) it becomes a SAVEPOINT, so a hook that calls tx()
// works, and a nested failure undoes only its own part. The block between TX-START and TX-END is run here on an in-memory database.
// Run: node --test tests/unit/tx-nesting.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const src = fs.readFileSync(new URL('../../server.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('// TX-START'), src.indexOf('// TX-END'));
const make = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t (v TEXT)');
  const h = new Function('db', `${block}\nreturn { tx, savepoint, depth: () => txDepth };`)(db);
  const add = (v) => db.prepare('INSERT INTO t (v) VALUES (?)').run(v);
  const rows = () => db.prepare('SELECT v FROM t ORDER BY rowid').all().map((r) => r.v);
  return { db, ...h, add, rows };
};

test('the TX block is in server.js', () => { assert.ok(block.includes('const tx = (fn)') && block.includes('function savepoint')); });

test('a plain tx() commits, and rolls back everything when it throws', () => {
  const k = make();
  assert.equal(k.tx(() => { k.add('a'); return 7; }), 7);
  assert.throws(() => k.tx(() => { k.add('b'); throw new Error('no'); }), /no/);
  assert.deepEqual(k.rows(), ['a']); assert.equal(k.depth(), 0); assert.equal(k.db.isTransaction, false);
});

test('a nested tx() that fails undoes only its own writes; the outer one commits', () => {
  const k = make();
  k.tx(() => { k.add('outer'); try { k.tx(() => { k.add('inner'); throw new Error('inner fails'); }); } catch { /* caught by the outer */ } k.add('after'); });
  assert.deepEqual(k.rows(), ['outer', 'after']); assert.equal(k.depth(), 0);
});

test('a nested tx() that succeeds is undone with the outer one when the outer fails', () => {
  const k = make();
  assert.throws(() => k.tx(() => { k.tx(() => k.add('inner')); k.add('outer'); throw new Error('outer fails'); }));
  assert.deepEqual(k.rows(), []); assert.equal(k.depth(), 0); assert.equal(k.db.isTransaction, false);
});

test('tx() inside a savepoint (a hook outside any transaction) works, three levels deep too', () => {
  const k = make();
  k.savepoint('hook', () => k.tx(() => { k.add('1'); k.tx(() => { k.add('2'); k.tx(() => k.add('3')); }); }));
  assert.deepEqual(k.rows(), ['1', '2', '3']);
  assert.throws(() => k.savepoint('hook', () => { k.tx(() => k.add('x')); throw new Error('hook fails'); }));
  assert.deepEqual(k.rows(), ['1', '2', '3'], 'the hook savepoint rolled its nested tx() back');
  assert.equal(k.depth(), 0); assert.equal(k.db.isTransaction, false);
});
