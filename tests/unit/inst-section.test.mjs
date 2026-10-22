// Installation 1.6 Task 10: rules about the server's source that no request can show. (1) Ruling F30: POST /api/requests is one call of
// sendRequest(ctx.user, …, {}), which holds the only INSERT INTO requests, and `system` skips only the Requests-tool and project checks.
// Run: node --test tests/unit/inst-section.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../helpers/demo-server.mjs';

const read = (f) => fs.readFileSync(path.join(REPO_ROOT, f), 'utf8');
// the text from the line holding `from` up to (not including) the first line after it holding `to`
function between(src, from, to) {
  const a = src.indexOf(from); assert.ok(a >= 0, `found ${from}`);
  const b = src.indexOf(to, a + from.length); assert.ok(b > a, `found ${to} after ${from}`);
  return src.slice(a, b);
}
const SRC = read('server.js');

test('F30: POST /api/requests is exactly one sendRequest(ctx.user, …, {}) call; sendRequest holds the only INSERT INTO requests', () => {
  const routeSrc = between(SRC, "route('POST', '/api/requests', (ctx) => {", '\n});');
  assert.match(routeSrc, /return \{ id: sendRequest\(ctx\.user, \{ from: b\.from_department_id, to: b\.to_department_id, title: b\.title, details: b\.details, urgency: b\.urgency, project_id: b\.project_id, tag: b\.tagged_user_id \}, \{\}\)\.id \};/);
  assert.doesNotMatch(routeSrc, /INSERT|notify\(|requireModule|log\(/, 'the route itself checks and writes nothing');
  // the demo seed (before the http plumbing) writes its sample requests directly; after it, every request goes through sendRequest
  const live = SRC.slice(SRC.indexOf('// ---------------------------------------------------------------- http plumbing'));
  assert.equal(live.split('INSERT INTO requests').length - 1, 1, 'one INSERT INTO requests in the routes');
  const fn = between(SRC, 'function sendRequest(user, o = {}, opts = {}) {', '\nroute(');
  assert.ok(fn.includes('INSERT INTO requests'), 'the insert lives in sendRequest');
});

// The Installation section: from its marker to the next top-level section marker of server.js (it sits after the site section and before
// "files: papers…"; the ACCOUNTING MODULE further down is not part of it).
const sectionText = () => between(SRC, '// ===== INSTALLATION =====', '\n// ----------------------------------------------------------------');
test('the Installation section is one block that ends before the next top-level section', () => {
  const sec = sectionText();
  assert.ok(sec.length > 100000, 'the whole section, not a stub');
  assert.ok(sec.includes("route('POST', '/api/inst/plans/:id/decide'") && sec.includes('function seedInstDemo()'), 'the plans and the demo seed are inside it');
  assert.ok(!sec.includes('ACCOUNTING MODULE'));
});
// Review M9: Installation code also lives outside its section (the requests, files and notifications sections). Each multi-line edit there sits
// between "// >>> inst-edit" and "// <<< inst-edit"; no such block names an accounting table, and every other line outside the section that
// names Installation code is a one-line edit that names none either.
test('no Installation code outside its section touches an accounting table (the inst-edit blocks and the one-line edits)', () => {
  const lines = SRC.split(/\r?\n/), sec = sectionText();
  const first = SRC.slice(0, SRC.indexOf('// ===== INSTALLATION =====')).split(/\r?\n/).length - 1, last = first + sec.split(/\r?\n/).length - 1;
  const INST = /\binst_[a-z]|\binst[A-Z][A-Za-z]*\b|\bsendRequest\b|\bINST_[A-Z_]+/;
  let inBlock = false, blocks = 0;
  lines.forEach((s, i) => {
    if (i >= first && i < last) return;
    if (/^\s*\/\/ >>> inst-edit/.test(s)) { assert.ok(!inBlock, `line ${i + 1}: blocks do not nest`); inBlock = true; blocks++; return; }
    if (/^\s*\/\/ <<< inst-edit/.test(s)) { assert.ok(inBlock, `line ${i + 1}: a block ends that never began`); inBlock = false; return; }
    if (inBlock || (!s.trimStart().startsWith('//') && INST.test(s))) assert.doesNotMatch(s, /\bacc_[a-z_]+/, `line ${i + 1}`);
  });
  assert.equal(inBlock, false, 'every block ends');
  assert.ok(blocks >= 5, 'sendRequest, fileAccess, the file delete (two) and openableIds are marked');
  assert.match(between(SRC, '// >>> inst-edit (', '// <<< inst-edit'), /function sendRequest\(/);
});
test('the Installation section never reads or writes accounting tables', () => {
  const sec = sectionText();
  assert.doesNotMatch(sec, /\bacc_[a-z_]+/);
  // Appendix A: its one seam to purchasing is an ordinary request to the department in inst_order_department
  assert.match(sec, /const instOrderDept = \(\) =>/);
  assert.match(sec, /sendRequest\(/);
});
test('no UTC day in the Installation section', () => {
  assert.doesNotMatch(sectionText(), /toISOString\(\)\.slice\(0,\s*10\)/);
});

test('F30: system skips only requireModule(from, requests) and the project check; deferEmail returns the mail instead of sending it', () => {
  const fn = between(SRC, 'function sendRequest(user, o = {}, opts = {}) {', '\nroute(');
  const uses = fn.split('opts.system').length - 1;
  assert.equal(uses, 2, 'opts.system is read twice');
  assert.match(fn, /if \(!opts\.system\) requireModule\(user, from, 'requests'\);/);
  assert.match(fn, /if \(pid && opts\.system\) bad\('A request Roots sends by itself links no project\.'\);/);
  // every 1.2 check is still there, in the 1.2 order and words
  const order = ["bad('Choose the department you need help from.')", "bad('Choose the requesting department.')", "bad('Send the request to a different department.')",
    "requireModule(user, from, 'requests')", "bad('Give the request a title.')", `bad("Link one of the requesting department's projects.")`, 'assertLive(lp)',
    "bad('The tagged person is not in that department.')", 'clampUrgency(o.urgency)', "log(user, 'request_sent'", 'requestActors(', '`Request from ${deptName(from)}: ${title}`',
    '`Request sent to ${deptName(to)}: ${title}`'];
  let at = -1;
  for (const s of order) { const i = fn.indexOf(s); assert.ok(i > at, `in order: ${s}`); at = i; }
  assert.match(fn, /return opts\.deferEmail \? \{ id: r\.lastInsertRowid, mail: \(\) => \{ m1\(\); m2\(\); \} \} : \{ id: r\.lastInsertRowid \};/);
});
