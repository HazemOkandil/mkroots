// Guide text that must match what the app really does. Run: node --test tests/unit/readme-text.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';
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
  has(it, 'README.md "For your IT person"', 'TRUST_PROXY', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'MAX_UPLOAD_MB', 'MAX_MEDIA_MB', 'BACKUP_CHECK_MS', 'PIECE_IDLE_MS', 'REQUIRE_EXISTING_DB',
    '| `SWEEP_MS` | `3600000` |', 'DENTFLOW_TEST', 'DENTFLOW_ALLOW_AFTER_MOVE'); // A10: the A3 clean-up switch; the technical env names keep the old word
  const s = read('server-setup/README.txt');
  has(s, 'server-setup/README.txt', 'TRUST_PROXY', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'MAX_UPLOAD_MB', 'MAX_MEDIA_MB', 'BACKUP_CHECK_MS', 'SWEEP_MS', 'PIECE_IDLE_MS', 'upload-partials',
    'DENTFLOW_TEST', 'Company email domains');
  lacks(s, 'server-setup/README.txt', 'Library size on the server');
});

test('UPDATE-HOW-TO: backup tool first, no Ctrl+F5, phones, never dentflow.db alone, the update-day runbook', () => {
  const u = read('UPDATE-HOW-TO.txt');
  has(u, 'UPDATE-HOW-TO.txt', 'backup-before-update.bat', 'close Roots and open it again', 'Never copy dentflow.db on its own',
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
  // Task 36 fix round 1 (I1): the notes are inside the package, so they point to the checksum file instead of carrying the SHA
  assert.ok(n.includes('docs/release/1.2.0-checksum.txt'), 'the release notes point to the checksum file');
  assert.doesNotMatch(n, /\b[0-9a-f]{64}\b/, 'no SHA256 inside a file that ships in the package');
});

test('the checksum file, when present, names the SHA256, the zip, the full commit and the date', () => {
  const f = file('docs/release/1.2.0-checksum.txt');
  if (!fs.existsSync(f)) return; // written by the last commit of a release round
  const lines = fs.readFileSync(f, 'utf8').trimEnd().split(/\r?\n/);
  assert.match(lines.find((l) => l.startsWith('SHA256 ')) || '', /^SHA256 [0-9a-f]{64}$/);
  assert.ok(lines.includes('FILE dentflow-1.2.0.zip'), lines.join('\n'));
  assert.match(lines.find((l) => l.startsWith('COMMIT ')) || '', /^COMMIT [0-9a-f]{40}$/);
  assert.match(lines.find((l) => l.startsWith('DATE ')) || '', /^DATE \d{4}-\d{2}-\d{2}$/);
});

test('browser checklist: every 12.2 row and the make-test-copy prompt check', () => {
  const c = read('docs/release/1.2.0-browser-checklist.md');
  has(c, 'browser checklist', 'Sign-in page', 'Sign-in switches off', 'A6', 'A14', 'U2', 'U3', 'U4', 'U5', 'U6', 'U7', 'U8', 'U10', 'U11', 'U13', 'U14', 'U15', '7.1–7.9', 'Whole app',
    '.check.mjs', 'make-test-copy.bat');
});

// The Guide's own text: word/document.xml read out of the .docx (a zip) with node:zlib, no packages.
function guidePart(part) {
  const z = fs.readFileSync(file('DentFlow Guide.docx'));
  const eocd = z.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = z.readUInt32LE(eocd + 16); const n = z.readUInt16LE(eocd + 10);
  for (let i = 0; i < n; i++) {
    const method = z.readUInt16LE(p + 10), size = z.readUInt32LE(p + 20), nl = z.readUInt16LE(p + 28), xl = z.readUInt16LE(p + 30), cl = z.readUInt16LE(p + 32), off = z.readUInt32LE(p + 42);
    const name = z.toString('utf8', p + 46, p + 46 + nl);
    if (name === part) {
      const start = off + 30 + z.readUInt16LE(off + 26) + z.readUInt16LE(off + 28), data = z.subarray(start, start + size);
      return (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8');
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error(`${part} not found in DentFlow Guide.docx`);
}
const guideXml = () => guidePart('word/document.xml');
// A10: Word (which now saves the Guide) may give the built-in heading style any id ("Heading1", or a number such as "2"); its name is always
// "heading 1", so the id is looked up in word/styles.xml.
const heading1Id = () => {
  for (const m of guidePart('word/styles.xml').matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) if (/<w:name w:val="heading 1"\/>/i.test(m[2])) return m[1];
  return 'Heading1';
};
const guideText = () => guideXml().replace(/<w:p[ >]/g, '\n$&').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const squash = (s) => s.replace(/\s+/g, ' ');

// A10: the line the backup tool prints when the app is still open, quoted from the tool itself (tools\backup-before-update.bat says Roots since A11)
const STILL_RUNNING = 'Roots is still running. Close it first (Ctrl+C, Y), then run this again.';
test('going back to the old version: UPDATE-HOW-TO has the R1 steps, the Guide has them too, README points to them', () => {
  assert.ok(read('tools/backup-before-update.bat').includes('echo ' + STILL_RUNNING), 'the docs quote what the tool really prints');
  const u = squash(read('UPDATE-HOW-TO.txt'));
  has(u, 'UPDATE-HOW-TO.txt', 'IF YOU MUST GO BACK TO THE OLD VERSION', 'before-1.2-<date-time>\\code-1.1', 'Replace the files in the destination',
    'Double-click start.bat in File Explorer', 'It must show RESULT: OK', 'Differences from the backup are normal here', 'together with the builder',
    STILL_RUNNING, 'it calls itself DentFlow again');
  lacks(u, 'UPDATE-HOW-TO.txt', 'DentFlow is still running');
  const g = squash(guideText());
  has(g, 'DentFlow Guide.docx', 'If you must go back to the old version', 'code-1.1', 'Replace the files in the destination', 'together with the builder',
    STILL_RUNNING);
  lacks(g, 'DentFlow Guide.docx', 'DentFlow is still running');
  const r = read('README.md');
  has(r, 'README.md', 'If you must go back to the old version', 'IF YOU MUST GO BACK TO THE OLD VERSION', 'code-1.1');
});

test('archived projects can be restored, the tool list is complete, and the Finance wording matches the app (README and Guide)', () => {
  const r = read('README.md'), g = squash(guideText());
  for (const [doc, name] of [[r, 'README.md'], [g, 'DentFlow Guide.docx']]) {
    has(doc, name, 'Show archived', 'Restore', 'Photo requests', 'Content', 'Calls & visits', 'Levels & timelines');
    lacks(doc, name, 'There is no Restore button', 'cPanel');
  }
  has(r, 'README.md', '| Accounting |', '| Content |', '| Photo requests |', 'Jump to a project');
  lacks(r, 'README.md', '"Jump to project"');
});

test('README and the Guide use the same section numbers (the Guide adds 12, the quick reference card)', () => {
  const readme = [...read('README.md').matchAll(/^## (\d+b?)\. /gm)].map((m) => m[1]);
  const h1 = heading1Id().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const guide = [...guideXml().matchAll(new RegExp(`<w:pStyle w:val="${h1}"\\/>[\\s\\S]*?<w:t[^>]*>(\\d+b?)\\. `, 'g'))].map((m) => m[1]);
  assert.deepEqual(readme, ['1', '2', '3', '4', '5', '6', '7', '7b', '8', '9', '10', '11']);
  assert.deepEqual(guide, [...readme, '12']);
});

test('release notes and checklist: the builder-only list is labelled, restore is a change, the A6 row says press Back', () => {
  has(read('docs/release/1.2.0-release-notes.md'), 'release notes', 'Technical list for the builder', 'Archived projects can be restored');
  has(read('docs/release/1.2.0-browser-checklist.md'), 'browser checklist', 'archive-restore.check.mjs', "press the browser's **Back** button", 'Show archived');
});

// ---- A10: the acceptance round (spec C1–C12) in the documents
// The app is called Roots (C12). The old word may stay only in the technical names people meet (files, folders, the firewall rule,
// the header, env switches), in the sentence that says so, in quotes of the old 1.1 window and of reset-password.js, and in the old
// "MK Roots DentFlow" icon and Send as names the go-live list talks about.
const OLD_OK = ['C:\\DentFlow-backups', 'C:\\DentFlow-test', 'DentFlow-backup', 'C:\\DentFlow', 'Documents/DentFlow', 'DentFlow Guide', 'X-DentFlow',
  'inbound rule "DentFlow"', 'MK Roots DentFlow', 'used to be called DentFlow', 'calls itself DentFlow', 'still says DentFlow', 'says DentFlow there',
  '"DentFlow needs Node.js', 'DENTFLOW_TEST', 'DENTFLOW_ALLOW_AFTER_MOVE', 'It was DentFlow', 'it was DentFlow', 'called DentFlow'];
// The capitalised name (and DENTFLOW, "Dent Flow") is the one people read; lower-case dentflow is always a file, folder, address or service.
const oldWordsLeft = (doc) => { let t = squash(doc); for (const k of OLD_OK) t = t.split(k).join(''); return t.match(/.{0,40}(Dent\s*[Ff]low|DENT\s*FLOW).{0,40}/g) || []; };

test('C12: README, UPDATE-HOW-TO, server-setup/README.txt and the Guide call the app Roots; the old word only in technical names', () => {
  for (const [rel, doc] of [['README.md', read('README.md')], ['UPDATE-HOW-TO.txt', read('UPDATE-HOW-TO.txt')], ['server-setup/README.txt', read('server-setup/README.txt')], ['DentFlow Guide.docx', guideText()]]) {
    assert.deepEqual(oldWordsLeft(doc), [], `${rel}: user-visible DentFlow left`);
  }
  const r = read('README.md');
  assert.ok(r.startsWith('# Roots\n'), 'README title');
  has(r, 'README.md', '"Sign in to Roots"', 'The app used to be called DentFlow', '`dentflow.zip`', '`dentflow.db`', 'a **Roots** icon');
  const g = squash(guideText());
  assert.match(g.trim(), /^Roots Guide /, 'the Guide\'s title inside is "Roots Guide" (its file name stays DentFlow Guide.docx)');
  has(g, 'DentFlow Guide.docx', 'Sign in to Roots', 'Roots 1.2.0 is running.', 'used to be called DentFlow');
  has(read('docs/release/1.2.0-release-notes.md'), 'release notes', 'The app is now called Roots', 'DentFlow Guide.docx', '"Roots Guide"');
});

test('README and the Guide describe the acceptance-round features in plain words', () => {
  const r = squash(read('README.md')), g = squash(guideText()).replace(/[‘’]/g, "'"); // the Guide uses the curly apostrophe
  for (const [doc, name] of [[r, 'README.md'], [g, 'DentFlow Guide.docx']]) {
    has(doc, name,
      '@mk-roots.com', "These accounts can't sign in until their email is changed", 'Company email domains', // C5
      'Urgent: ', 'Sound for urgent alerts', 'No answer for 12 hours', '24 hours after they were read', // C7, C4
      'Request reopened: ', 'without a lead', 'Seen by', // C7 catalogue, R3/R4, C8
      'Team', 'two people', 'Listen', // C3, C9
      'Project papers', 'Department documents', 'Company documents', // C10
      'Type your full name to sign', 'Your name on Roots', 'Type your name exactly as it is on your account', 'Signed by', // C1
      'warm light', 'Background animation'); // C6
    lacks(doc, name, 'draws their signature', 'Draw a new signature instead');
  }
  has(r, 'README.md', '| Shared documents |', 'shown once two people work there');
});

test('the go-live checklist lines: UPDATE-HOW-TO update-day section and the test report section 6', () => {
  const u = squash(read('UPDATE-HOW-TO.txt'));
  has(u, 'UPDATE-HOW-TO.txt', 'BEFORE YOU LET STAFF IN (1.2)', "These accounts can't sign in until their email is changed", 'signed out at their next click',
    'apostrophe', 'every request that is still open 12 hours after it was sent gets one urgent reminder', 'Warn the leads', 'clock, date and time zone',
    'MK Roots DentFlow <...>', 'Roots <...>', 'add-dentflow-to-this-computer.bat again', 'reset-password.js still says "DentFlow needs Node.js..."',
    '"Seen by" records are allowed to differ', 'may not open');
  // the check-after-update tool really leaves the "Seen by" records out (A11 review M1), as UPDATE-HOW-TO says
  assert.match(read('tools/check-after-update.bat'), /--ignore [a-z_,]*\bitem_views\b/);
  assert.match(read('tools/check-after-update.bat'), /--ignore [a-z_,]*\binst_categories,stage_templates,stage_template_items\b/);
  const t = squash(read('docs/release/1.2.0-test-report.md'));
  has(t, 'test report', '6.7 Go-live checklist additions', 'can\'t sign in', 'signed out at their next click', 'apostrophe', 'open 12 hours',
    'clock, date and time zone', 'MK Roots DentFlow <…>', 'add-dentflow-to-this-computer.bat', 'DentFlow needs Node.js', '6.6 The acceptance-round changes');
});

test('release notes: the acceptance-round behaviour changes, wordings, owner-review items and rollback notes', () => {
  const n = squash(read('docs/release/1.2.0-release-notes.md'));
  has(n, 'release notes', 'Request reopened: …', 'Problem reopened: …', '`email_domain`', 'deliberately not carried over',
    'No answer for 12 hours', 'Company email domains', 'Seen by', 'Project papers', 'Type your full name to sign', 'Background animation', 'Listen',
    // owner review at acceptance (A5 M2, A4 ruling, A8 M6, R3/R4)
    '"Seen by" leaves out the sender or uploader', 'Journal entries awaiting verification are urgent alerts for the accounting leads too',
    'The Papers filter is called "Project papers"', 'Departments without a lead:',
    // rollback
    '1.1 calls itself **DentFlow** again', 'may not open in 1.1', 'typed signature names');
});

test('browser checklist: the acceptance-round rows name their checks', () => {
  has(read('docs/release/1.2.0-browser-checklist.md'), 'browser checklist', 'C12 Roots', 'C5 Company email', 'C7 Urgent alerts', 'C8 Seen by', 'C3 Team',
    'C9 Podcast link', 'C10 Papers', 'C1 Typed signature', 'C6 Warm light', 'major-alerts.check.mjs', 'papers.check.mjs', 'typed-signature.check.mjs',
    'background.check.mjs', 'app-name.test.mjs', 'under the bell panel or the phone menu');
});

// ---- the final review of the acceptance round (F2, F13–F19, F21–F24)
const F5 = 'everyone closes Roots or presses F5 once'; // ruling F2: the first morning after the update
test('final review F2: every document tells staff to close Roots or press F5 once the first morning; none promises the note on 1.1 pages', () => {
  const docs = [['README.md', squash(read('README.md'))], ['UPDATE-HOW-TO.txt', squash(read('UPDATE-HOW-TO.txt'))], ['server-setup/README.txt', squash(read('server-setup/README.txt'))],
    ['release notes', squash(read('docs/release/1.2.0-release-notes.md'))], ['test report', squash(read('docs/release/1.2.0-test-report.md'))], ['DentFlow Guide.docx', squash(guideText()).replace(/[‘’]/g, "'")]];
  for (const [name, doc] of docs) {
    has(doc, name, F5, 'Roots was updated. Press F5 to reload this page, then sign again.');
    lacks(doc, name, 'Nobody needs to force a reload', 'Staff do nothing special', 'Staff press Refresh on the', /Pages left open during an update show "New updates/);
  }
  // in UPDATE-HOW-TO it is step 10 and a "BEFORE YOU LET STAFF IN" item
  const u = read('UPDATE-HOW-TO.txt'), before = u.slice(u.indexOf('BEFORE YOU LET STAFF IN (1.2)\n'), u.indexOf('UPDATE DAY: GOOD TO KNOW'));
  assert.match(squash(u), /10\. The first morning after the update, everyone closes Roots or presses F5 once/);
  has(squash(before), 'BEFORE YOU LET STAFF IN', 'close Roots or press F5 once');
  has(squash(read('docs/release/1.2.0-test-report.md')), 'test report', 'tell everyone that the first morning after the update they close Roots or press F5 once');
});

test('final review: the people, the 300 cap, the new sign-in address, the icon address and the day-before pointer (README, UPDATE-HOW-TO, Guide)', () => {
  const r = squash(read('README.md')), u = squash(read('UPDATE-HOW-TO.txt')), g = squash(guideText()).replace(/[‘’]/g, "'");
  for (const [doc, name] of [[r, 'README.md'], [g, 'DentFlow Guide.docx']]) {
    has(doc, name, 'The coordinator still manages people in Setup → People.', // F19
      'if someone has more than 300, the oldest are removed, read ones first', 'an urgent alert is never removed while its item still waits', // F15, F20
      'It leaves the urgent alerts', // F2: Mark all read
      'address.txt', 'On your network'); // F17
    lacks(doc, name, 'coordinator and CEO still manage people', 'at most 300 are kept per person');
  }
  has(u, 'UPDATE-HOW-TO.txt', 'Tell each person whose address you changed', 'and the same password', // F16
    'Only do this when the address is right', 'for-each-computer\\address.txt', 'On your network', // F17
    'any email address can sign in again', 'clears by itself the urgent alerts'); // F21 rollback notes
  has(g, 'DentFlow Guide.docx', 'Tell each person whose address you changed', 'Only do this when the address is right', 'any email address sign in',
    'First, the day before: do the three “The day before” items', // F23 (re-review 6: there are three of them)
    'Save anyway'); // F22
  // F23: the pointer is the first line of "Update day, step by step"
  const steps = g.slice(g.indexOf('Update day, step by step'));
  assert.match(steps, /^Update day, step by step First, the day before:/);
  const t = squash(read('docs/release/1.2.0-test-report.md'));
  has(t, 'test report', 'Tell each person whose address you changed', 'address.txt', 'not on the demo', '(@mk-roots.com or @dentflow.local)'); // F16, F17, F18
  lacks(t, 'test report', '(any other address is refused)');
});

test('final review F13, F14: the release notes match the typed signatures, the Shared documents switch and the urgent menu count', () => {
  const n = squash(read('docs/release/1.2.0-release-notes.md'));
  has(n, 'release notes', 'Plain menu numbers are open problems; a red number in a circle is urgent alerts', 'the stored signature or a newly typed one was used',
    'without Shared documents it sees no shared documents', 'New typed signatures use the normal light text colour, not gold', 'Mark all read leaves urgent alerts',
    '1.1 lets any email address sign in', 'marks read the urgent alerts whose item was dealt with on 1.1');
  lacks(n, 'release notes', 'Menu numbers mean open problems only', 'a fresh drawing', 'without Documents it sees', 'signatures are drawn in gold ink');
});

test('final review F24: the Guide\'s own title (and so the PDF\'s) is "Roots Guide 1.2.0"', () => {
  assert.match(guidePart('docProps/core.xml'), /<dc:title>Roots Guide 1\.2\.0<\/dc:title>/);
  const pdf = fs.readFileSync(file('DentFlow Guide.pdf')).toString('latin1');
  const utf16 = (s) => 'FEFF' + [...s].map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('');
  const titled = (s) => pdf.includes(`/Title(${s})`) || pdf.includes(`/Title (${s})`) || pdf.toUpperCase().includes(`/TITLE<${utf16(s)}>`) || pdf.toUpperCase().includes(`/TITLE <${utf16(s)}>`);
  assert.ok(titled('Roots Guide 1.2.0'), 'the PDF info dictionary is titled "Roots Guide 1.2.0"');
  assert.ok(!titled('DentFlow Guide 1.2.0'), 'and not "DentFlow Guide 1.2.0"');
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
