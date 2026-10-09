// Guide text that must match what the app really does. Run: node --test tests/unit/readme-text.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const file = (rel) => fileURLToPath(new URL('../../' + rel, import.meta.url));
const read = (rel) => fs.readFileSync(file(rel), 'utf8');
const has = (doc, rel, ...needles) => { for (const n of needles) assert.ok(doc.includes(n), `${rel} should contain: ${n}`); };
const lacks = (doc, rel, ...needles) => { for (const n of needles) assert.ok(!(n instanceof RegExp ? n.test(doc) : doc.includes(n)), `${rel} should not contain: ${n}`); };

test('A22: activity feed line', () => assert.ok(read('README.md').includes("- **Activity feed** (coordinator; also the CEO if you tick *Also let the CEO see them* in Setup → Access). Who did what, when. Tick *Document access only* to see just who opened or downloaded which document.")));

test('README: the section 14 changes for 1.2', () => {
  const r = read('README.md');
  has(r, 'README.md',
    'The coordinator, CEO or accounting lead sets a budget', // U15, 1.1 line 97
    'Zoho', '587', 'STARTTLS',
    'Checklist items', 'Lab / case job', 'Confirm with my signature', 'Save',
    "Only the department's lead, the coordinator or the CEO can mark a project Delivered",
    'never copy dentflow.db on its own', '5 wrong current passwords',
    'tools\\backup-before-update.bat', 'make-test-copy.bat',
    'no internet is needed');
  lacks(r, 'README.md', 'cPanel', 'Neon', /sign-in photo|login photo/i, 'Submission tasks', 'Google Fonts', 'Cormorant', 'Manrope');
});

test('README: the carried items (install.bat for a new install, upload-partials, the switches for the IT person)', () => {
  const r = read('README.md');
  has(r, 'README.md', 'install.bat', 'upload-partials', 'only protects after the first start of 1.2');
  const it = r.slice(r.indexOf('## For your IT person'));
  assert.ok(it.length > 100, 'README has a "For your IT person" section');
  has(it, 'README.md "For your IT person"', 'TRUST_PROXY', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'MAX_UPLOAD_MB', 'MAX_MEDIA_MB', 'BACKUP_CHECK_MS', 'PIECE_IDLE_MS', 'REQUIRE_EXISTING_DB');
  const s = read('server-setup/README.txt');
  has(s, 'server-setup/README.txt', 'TRUST_PROXY', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'MAX_UPLOAD_MB', 'MAX_MEDIA_MB', 'BACKUP_CHECK_MS', 'PIECE_IDLE_MS', 'upload-partials');
  lacks(s, 'server-setup/README.txt', 'Library size on the server');
});

test('UPDATE-HOW-TO: backup tool first, no Ctrl+F5, phones, never dentflow.db alone, the update-day runbook', () => {
  const u = read('UPDATE-HOW-TO.txt');
  has(u, 'UPDATE-HOW-TO.txt', 'backup-before-update.bat', 'close DentFlow and open it again', 'Never copy dentflow.db on its own',
    'BACKUP VERIFIED', 'only the last window', 'same Windows user', '-shm may change', 'neutralise', 'ALL SAME', 'install.bat');
  lacks(u, 'UPDATE-HOW-TO.txt', 'Ctrl+F5');
});

test('release notes: version, checksum line, behaviour changes and the intentionally changed test expectations', () => {
  const n = read('docs/release/1.2.0-release-notes.md');
  has(n, 'release notes', '1.2.0',
    // 17.21 and Tasks 8, 9, 11, 12, 22, 27: every QA expectation that was changed on purpose, as file:line
    '06-marketing.mjs:47', '09-writes.mjs:18', 'lib.mjs:3', 'lib.mjs:12', 'lib.mjs:29', '06-marketing.mjs:62', '06-marketing.mjs:70',
    '07-accounting.mjs:60', '09-writes.mjs:27', '03-matrix.mjs:8', '04-workflow.mjs:9', '08-edge.mjs:19', 'QA-VERIFY-access-1.mjs:31',
    // behaviour changes recorded in progress.md
    'no longer marks everything read', 'Clinic fit-out', 'Lab / case job', 'verified backup',
    'Owner review at acceptance');
  assert.match(n, /^SHA256 /m, 'a line that starts with "SHA256 " (filled in Task 36)');
});

test('browser checklist: every 12.2 row and the make-test-copy prompt check', () => {
  const c = read('docs/release/1.2.0-browser-checklist.md');
  has(c, 'browser checklist', 'Sign-in page', 'Sign-in switches off', 'A6', 'A14', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U10', 'U11', 'U13', 'U14', 'U15', '7.1–7.9', 'Whole app',
    '.check.mjs', 'make-test-copy.bat');
});

// The PDF is exported from the .docx after the README is final: newer than the .docx, and newer than the README's last commit
// (or, while README.md has uncommitted changes, newer than the file itself).
function gitBin() {
  for (const g of ['git', 'C:\\Program Files\\Git\\cmd\\git.exe']) { try { execFileSync(g, ['--version'], { stdio: 'ignore' }); return g; } catch { /* next */ } }
  return null;
}
test('DentFlow Guide.pdf is newer than the .docx and than the README', (t) => {
  const pdf = fs.statSync(file('DentFlow Guide.pdf')).mtimeMs, docx = fs.statSync(file('DentFlow Guide.docx')).mtimeMs;
  assert.ok(pdf > docx, `the PDF (${new Date(pdf).toISOString()}) must be exported after the .docx was saved (${new Date(docx).toISOString()})`);
  let readme = fs.statSync(file('README.md')).mtimeMs;
  const git = gitBin(), cwd = file('');
  if (!git) { t.diagnostic('git not found: compared with the README file time only'); }
  else {
    try {
      const dirty = execFileSync(git, ['status', '--porcelain', '--', 'README.md'], { cwd, encoding: 'utf8' }).trim() !== '';
      const ct = Number(execFileSync(git, ['log', '-1', '--format=%ct', '--', 'README.md'], { cwd, encoding: 'utf8' }).trim()) * 1000;
      if (!dirty && ct) readme = ct;
    } catch { t.diagnostic('not a git working copy: compared with the README file time only'); }
  }
  assert.ok(pdf > readme, `the PDF (${new Date(pdf).toISOString()}) must be newer than the README (${new Date(readme).toISOString()}); export it again from the .docx`);
});
