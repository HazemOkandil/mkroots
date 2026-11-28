// Task A11 (acceptance round 1, spec C12): the app is called Roots (it was DentFlow) everywhere people see it.
// Scanned: everything in public/ (code comments left out), the string literals and code of server.js and server-setup/*.js
// (comments left out), every line of the .bat files that is not a `rem` (echo, title, set /p prompts, the PowerShell messages,
// the lines written into the test-copy start files), and the .sh files' lines that are not comments.
// The technical names stay, so updates, the go-live tools and the 1.1 rollback keep working: folder and file names, dentflow.db,
// the cookies (dfsession…), the X-DentFlow header, DF_* variables, df_* storage keys and dentflow-1.2.0.zip. ALLOW lists every
// statement where the old word may still appear (file + line pattern + exact token), with the reason; an entry that no longer
// matches anything fails too (no stale exemptions). The scan is case-insensitive and also catches "Dent Flow", "dent-flow".
// Not scanned: reset-password.js (global constraint: it stays byte-for-byte unchanged), tools/dev (the builder's own scripts),
// the docs (README, the Guide, UPDATE-HOW-TO, release notes: Task A10) and the tests.
// Run: node --test tests/unit/app-name.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as format from '../../public/js/format.js';

const appTitle = (...a) => { assert.equal(typeof format.appTitle, 'function', 'format.js exports appTitle'); return format.appTitle(...a); };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// Any spelling of the old name, in any case, with or without a space, hyphen or underscore (fix round 1, M3).
const OLD = /dent[\s_-]*flow/gi;
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');
const read = (r) => fs.readFileSync(path.join(ROOT, r), 'utf8');
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])); }

const blank = (s) => s.replace(/[^\n]/g, ' ');
// JavaScript with its comments blanked out (same length, same lines). Strings, template literals (nested too) and regular
// expressions are kept, so a "//" inside 'https://…' or a "/*" inside a regex never hides what follows.
export function jsWithoutComments(src) {
  let out = '', i = 0, mode = 'code', prev = '';
  const n = src.length, depth = []; // one open-brace counter per ${ … } we are inside
  const regexCanStart = () => !prev || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /(?:^|[^\w$])(?:return|typeof|case|do|else|in|of|void|delete|new|throw|yield|await)$/.test(out.trimEnd());
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (mode === 'tpl') {
      if (c === '\\') { out += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { mode = 'code'; prev = '`'; out += c; i++; continue; }
      if (c === '$' && d === '{') { depth.push(0); mode = 'code'; prev = '{'; out += '${'; i += 2; continue; }
      out += c; i++; continue;
    }
    if (c === '/' && d === '/') { let e = src.indexOf('\n', i); if (e < 0) e = n; out += blank(src.slice(i, e)); i = e; continue; }
    if (c === '/' && d === '*') { let e = src.indexOf('*/', i + 2); e = e < 0 ? n : e + 2; out += blank(src.slice(i, e)); i = e; continue; }
    if (c === "'" || c === '"') { let j = i + 1; while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1; out += src.slice(i, j + 1); i = j + 1; prev = c; continue; }
    if (c === '`') { mode = 'tpl'; out += c; i++; continue; }
    if (c === '/' && regexCanStart()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      out += src.slice(i, j + 1); i = j + 1; prev = ')'; continue;
    }
    if (depth.length && c === '{') depth[depth.length - 1]++;
    if (depth.length && c === '}') { if (depth[depth.length - 1] === 0) { depth.pop(); mode = 'tpl'; out += c; i++; continue; } depth[depth.length - 1]--; }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}
const cssWithoutComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, blank);
const markupWithoutComments = (s) => s.replace(/<!--[\s\S]*?-->/g, blank);
const batWithoutRem = (s) => s.split('\n').map((l) => (/^\s*@?(rem\b|::)/i.test(l) ? blank(l) : l)).join('\n');
const shWithoutComments = (s) => s.split('\n').map((l) => (/^\s*#/.test(l) ? blank(l) : l)).join('\n');

function visible(r) {
  const src = read(r);
  if (/\.(js|mjs)$/.test(r)) return jsWithoutComments(src);
  if (r.endsWith('.css')) return cssWithoutComments(src);
  if (/\.(html|svg)$/.test(r)) return markupWithoutComments(src);
  if (r.endsWith('.bat')) return batWithoutRem(src);
  if (r.endsWith('.sh')) return shWithoutComments(src);
  return src; // .webmanifest, .json, .txt: every word is shown
}

// What is scanned (see the header).
function scanned() {
  const pub = walk(path.join(ROOT, 'public')).map(rel).filter((f) => /\.(html|css|js|mjs|svg|json|webmanifest|txt)$/i.test(f));
  const inDir = (d, re) => fs.readdirSync(path.join(ROOT, d)).filter((f) => re.test(f)).map((f) => `${d}/${f}`);
  return [...pub, 'server.js', ...inDir('server-setup', /\.(js|sh)$/), ...inDir('tools', /\.bat$/), ...inDir('for-each-computer', /\.bat$/),
    'start.bat', 'install.bat', 'try-demo.bat', 'start.sh', 'install.sh', 'try-demo.sh'];
}

// Technical names that keep the old word on purpose (fix round 1, M3: tied to their statement, not to the whole file).
// in: the files; line: the statement the source line must be; token: the technical name inside it (exact spelling, so a
// "Dentflow" or "DENTFLOW" written for people is never covered). Each entry must still match something.
const DEMO_MAIL = /[\w.-]*@dentflow\\?\.local|\bdentflow\.local\b/;
const DATA_DB = /dentflow\.db(?:-wal|\.not-neutralised)?/;
const ALLOW = [
  // the header that marks the server's own /api replies (spec 17.19); 1.1 and Stage 2 rely on it
  { in: ['server.js'], line: /res\.setHeader\('X-DentFlow', '1'\);/, token: /X-DentFlow/, why: 'sets the X-DentFlow header' },
  { in: ['public/js/access.js'], line: /const ours = \(res\) => res\.headers\.get\('X-DentFlow'\) === '1';/, token: /X-DentFlow/, why: 'reads the X-DentFlow header' },
  { in: ['public/js/upload.js'], line: /getResponseHeader\('X-DentFlow'\) === '1'|r\.headers\.get\('X-DentFlow'\) === '1'/, token: /X-DentFlow/, why: 'reads the X-DentFlow header' },
  // file and folder names
  { in: ['server.js'], line: /path\.join\(DATA_DIR, 'dentflow\.db'\)/, token: /dentflow\.db/, why: 'the database file' },
  { in: ['server.js'], line: /const DATA_NOTE = path\.join\(DATA_DIR, 'dentflow-data\.txt'\);|\(dentflow-data\.txt is here\)|Could not write dentflow-data\.txt:/, token: /dentflow-data\.txt/, why: 'the data-folder marker file' },
  { in: ['server.js'], line: /const target = path\.join\(dir, 'DentFlow-backup'\);/, token: /DentFlow-backup/, why: 'the folder inside the Setup → Backup folder; earlier backups and the restore steps use it' },
  { in: ['server.js'], line: /path\.join\(target, 'database', `dentflow-\$\{stamp\}\.db`\)|\.filter\(\(f\) => \/\^dentflow-\.\*\\\.db\$\/\.test\(f\)\)/, token: /dentflow-/, why: 'the nightly backup database copies, dentflow-<stamp>.db' },
  { in: ['server-setup/dbcheck.js'], line: /const DB_NAME = 'dentflow\.db';|path\.join\(dir, 'dentflow-data\.txt'\)|this folder contains dentflow-data\.txt|node dbcheck\.js (report|neutralise) +</, token: /dentflow(\.db|-data\.txt)/, why: 'database and marker file names in dbcheck' },
  { in: ['public/js/setup.js'], line: /To restore, stop Roots, put the saved <b>\.db<\/b> file back as <b>data\\\\dentflow\.db<\/b>/, token: /dentflow\.db/, why: 'the restore steps name the database file' },
  // environment switches (DENTFLOW_*), the demo and sample accounts (@dentflow.local), mail protocol names
  { in: ['server.js'], line: /process\.env\.(DENTFLOW_TEST|DENTFLOW_QA|DENTFLOW_ALLOW_AFTER_MOVE) === '1'/, token: /DENTFLOW_(TEST|QA|ALLOW_AFTER_MOVE)/, why: 'environment switches (DENTFLOW_QA: Installation spec 11.3 change 5)' },
  { in: ['tools/make-test-copy.bat'], line: /^>>"%DFT_F%" echo set "DENTFLOW_TEST=1"\r?$/, token: /DENTFLOW_TEST/, why: 'the test-copy start file sets the switch' },
  { in: ['server.js'], line: /^\s*(const \w+ = )?mk\('[^']+', '[\w.]+@dentflow\.local', |^\s*'Coordinator', 'admin@dentflow\.local', hashPassword\(|console\.log\('  Email:     admin@dentflow\.local'\)|\(all @dentflow\.local\)|putSet\('email_domains', `\$\{DEFAULT_EMAIL_DOMAIN\},dentflow\.local`\)|\.filter\(\(r\) => !\/@dentflow\\\.local\$\/\.test\(r\.email\)|uid\('accounting@dentflow\.local'\) \|\| 1, poster = uid\('admin@dentflow\.local'\)/, token: DEMO_MAIL, why: 'the demo and first-start accounts are @dentflow.local' },
  { in: ['install.bat'], line: /^echo  Sign in with  admin@dentflow\.local  \/  admin1234/, token: DEMO_MAIL, why: 'the first-start account' },
  { in: ['install.sh'], line: /^echo " Sign in with admin@dentflow\.local \/ admin1234/, token: DEMO_MAIL, why: 'the first-start account' },
  { in: ['try-demo.bat'], line: /^echo Open  http:\/\/127\.0\.0\.1:8090  and sign in as  ceo@dentflow\.local/, token: DEMO_MAIL, why: 'the demo account' },
  { in: ['try-demo.sh'], line: /^echo "Open http:\/\/127\.0\.0\.1:8090 and sign in as ceo@dentflow\.local/, token: DEMO_MAIL, why: 'the demo account' },
  { in: ['server.js'], line: /send\('EHLO dentflow'\);/, token: /EHLO dentflow/, why: 'the SMTP greeting name (never shown)' },
  { in: ['server.js'], line: /`Message-ID: <\$\{crypto\.randomBytes\(12\)\.toString\('hex'\)\}@dentflow>`/, token: /@dentflow>/, why: 'the Message-ID domain (never shown)' },
  { in: ['server.js'], line: /PUBLIC_ORIGIN: "\$\{s\}" is not a web address \(like https:\/\/dentflow\.example\.com\)/, token: /dentflow\.example\.com/, why: 'an example address in a console message for the IT person' },
  { in: ['public/js/setup.js'], line: /Zoho mailbox Roots sends from \(e\.g\. dentflow@mk-roots\.com\)|name="smtp_user" [^\n]*placeholder="dentflow@mk-roots\.com"|name="smtp_from" [^\n]*placeholder="Roots &lt;dentflow@mk-roots\.com&gt;"/, token: /dentflow@mk-roots\.com/, why: 'the company mailbox address the app sends from (A10 note M4)' },
  // the cloud server: service, user, folders (Stage 2 runbook and journalctl use these names)
  { in: ['server-setup/install-on-cloud-server.sh'], line: /^APP=\/opt\/dentflow\/app; DATA=\/opt\/dentflow\/data; BACKUPS=\/opt\/dentflow\/backups;|^id dentflow >\/dev\/null 2>&1 \|\| useradd .*--home-dir \/opt\/dentflow .* dentflow$|^chown root:root \/opt\/dentflow$|^chmod 755 \/opt\/dentflow$|^chown -R dentflow:dentflow "\$DATA" "\$BACKUPS"$|^FRESH=0; \[ -f "\$DATA\/dentflow\.db" \]|^cat > \/etc\/systemd\/system\/dentflow\.service <<UNIT$|^(User|Group)=dentflow$|^systemctl (enable|restart) dentflow$|^if \[ ! -f "\$DATA\/dentflow\.db" \]; then echo "Roots did not start\. See: journalctl -u dentflow -n 50"|runuser -u dentflow -- env .* reset-password\.js admin@dentflow\.local|Caddyfile\.before-dentflow-\$\(date|^\s*echo "  First sign-in: +admin@dentflow\.local|sudo -u dentflow env DATA_DIR=\$DATA node reset-password\.js admin@dentflow\.local|^echo "  Logs: +journalctl -u dentflow -f"$/, token: /\/opt\/dentflow|dentflow:dentflow|dentflow\.service|dentflow\.db|before-dentflow-|admin@dentflow\.local|\bdentflow\b/, why: 'the Linux service, user and folders' },
  // the go-live tools: the live folder, its database and the backup / test-copy folders named in UPDATE-HOW-TO and the Guide
  { in: ['tools/backup-before-update.bat', 'tools/check-after-update.bat'], line: /^if not defined DF_BACKUP_ROOT set "DF_BACKUP_ROOT=C:\\DentFlow-backups"\r?$/, token: /C:\\DentFlow-backups/, why: 'the go-live backup folder' },
  { in: ['tools/make-test-copy.bat'], line: /^if not defined DF_TEST_ROOT set "DF_TEST_ROOT=C:\\DentFlow-test"\r?$/, token: /C:\\DentFlow-test/, why: "the test copy's folder" },
  { in: ['tools/make-test-copy.bat'], line: /^if not defined DFT_LIVE set "DFT_LIVE=C:\\Users\\MK\\Desktop\\dentflow"\r?$/, token: /dentflow/, why: 'the live folder (default)' },
  { in: ['tools/check-after-update.bat'], line: /^set "DFT_AFTER=%TEMP%\\dentflow-after-update-%DFT_STAMP%\.txt"\r?$/, token: /dentflow-after-update-/, why: 'a temporary report file' },
  { in: ['tools/backup-before-update.bat', 'tools/check-after-update.bat', 'tools/make-test-copy.bat', 'start.bat'], line: /data\\dentflow\.db|"%DFT_DIR%\\dentflow\.db"|@\('dentflow\.db','dentflow\.db-wal'\)|Join-Path \$data 'dentflow\.db'|"dentflow\.db\.not-neutralised"|renamed dentflow\.db\.not-neutralised/, token: DATA_DB, why: 'the database file in the go-live tools' },
  // Windows: firewall rule, start-up shortcut, icon file and folder, the old desktop shortcut
  { in: ['install.bat'], line: /netsh advfirewall firewall (delete|add|show) rule name=DentFlow/, token: /name=DentFlow/, why: 'the firewall rule install.bat replaces; a new name would leave the old rule open beside it' },
  { in: ['install.bat'], line: /CreateShortcut\(\[Environment\]::GetFolderPath\('Startup'\)\+'\\DentFlow\.lnk'\)/, token: /\\DentFlow\.lnk/, why: 'the start-at-sign-in shortcut; a new name would start the server twice' },
  { in: ['for-each-computer/add-dentflow-to-this-computer.bat'], line: /^set "DIR=%LOCALAPPDATA%\\MK Roots DentFlow"\r?$/, token: /MK Roots DentFlow/, why: 'the folder that holds the icon file' },
  { in: ['for-each-computer/add-dentflow-to-this-computer.bat'], line: /^copy \/y "%~dp0dentflow\.ico" "%DIR%\\dentflow\.ico" >nul\r?$|IconLocation='%DIR%\\dentflow\.ico'|'IconFile=%DIR%\\dentflow\.ico'/, token: /dentflow\.ico/, why: 'the icon file' },
  { in: ['for-each-computer/add-dentflow-to-this-computer.bat'], line: /foreach \(\$o in @\(\(\$d\+'\\MK Roots DentFlow\.lnk'\),\(\$d\+'\\MK Roots DentFlow\.url'\)\)\) \{ if \(Test-Path -LiteralPath \$o -PathType Leaf\) \{ Remove-Item -LiteralPath \$o \} \}/, token: /MK Roots DentFlow\.(lnk|url)/, why: 'the old desktop shortcut, removed once the new Roots one exists' },
];

function hits() {
  const out = [], used = new Set();
  for (const r of scanned()) {
    const text = visible(r), lines = read(r).split('\n'), vlines = text.split('\n');
    for (const m of text.matchAll(OLD)) {
      const n = text.slice(0, m.index).split('\n').length, col = m.index - text.lastIndexOf('\n', m.index - 1) - 1;
      const entry = ALLOW.find((a) => a.in.includes(r) && a.line.test(lines[n - 1])
        && [...vlines[n - 1].matchAll(new RegExp(a.token.source, 'g'))].some((t) => col >= t.index && col + m[0].length <= t.index + t[0].length));
      if (entry) { used.add(entry); continue; }
      out.push(`${r}:${n}: ${lines[n - 1].trim().slice(0, 160)}`);
    }
  }
  return { out, unused: ALLOW.filter((a) => !used.has(a)).map((a) => `${a.why} (${a.in.join(', ')}): ${a.line.source.slice(0, 80)}`) };
}

test('the comment stripper keeps strings, templates and regexes and drops only comments', () => {
  const src = [
    "const a = 'https://x.example/DentFlow'; // DentFlow in a comment",
    '/* DentFlow in a block */ const b = `x ${c ? `in ${d} DentFlow` : "/* not a comment */ DentFlow"} y`;',
    'const r = /\\/\\* DentFlow/g, q = a / 2 / 3; // DentFlow again',
    "const t = `${'}'} DentFlow`; /*",
    ' DentFlow */',
  ].join('\n');
  const v = jsWithoutComments(src);
  assert.equal(v.length, src.length, 'same length, so the line numbers stay');
  assert.deepEqual(v.split('\n').map((l) => (l.match(/DentFlow/g) || []).length), [1, 2, 1, 1, 0]);
  assert.match(v, /'https:\/\/x\.example\/DentFlow';\s+$/m);
  assert.equal(batWithoutRem('rem DentFlow\r\n  @REM DentFlow\r\necho DentFlow\r\n>>"%F%" echo rem DentFlow').match(/DentFlow/g).length, 2);
  assert.equal(shWithoutComments('# DentFlow\necho "DentFlow"').match(/DentFlow/g).length, 1);
  for (const s of ['DentFlow', 'Dentflow', 'DENTFLOW', 'Dent Flow', 'dent-flow', 'dent_flow', 'dentflow.db']) assert.match(s, new RegExp(OLD.source, 'i'), s);
  assert.doesNotMatch('Roots · MK Roots', new RegExp(OLD.source, 'i'));
});

test('no user-visible "DentFlow" (any spelling or case) in public/, server.js, server-setup or the start, install, demo and go-live scripts', () => {
  const { out } = hits();
  assert.deepEqual(out, [], `still says DentFlow where people see it:\n${out.join('\n')}`);
});

test('every allow-list entry still matches (no stale exemptions)', () => {
  assert.deepEqual(hits().unused, []);
});

test('the name people see is Roots: page title, installed-app name, sign-in heading and footer, the browser tab', () => {
  assert.match(read('public/index.html'), /<title>Roots · MK Roots<\/title>/);
  const m = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(m.name, 'Roots · MK Roots'); assert.equal(m.short_name, 'Roots');
  const shell = read('public/js/shell.js');
  assert.ok(shell.includes('>Sign in to Roots</h1>'), 'the sign-in heading');
  assert.ok(shell.includes('<span>Roots · <time class="si-clock-date"'), 'the footer stamp: Roots · <date> | <clock>');
  // the browser tab: "Roots · <company>" ("TEST · " in front on a test copy), never "MK Roots · Roots"
  assert.equal(appTitle('MK Roots'), 'Roots · MK Roots');
  assert.equal(appTitle('Acme Dental'), 'Roots · Acme Dental');
  assert.equal(appTitle('MK Roots', true), 'TEST · Roots · MK Roots');
  for (const n of ['', '  ', 'Roots', ' roots ', undefined]) assert.equal(appTitle(n), 'Roots', JSON.stringify(n));
  assert.ok(read('public/js/core.js').includes('document.title = appTitle(S.branding.name, S.test)'), 'loadBranding uses it');
  assert.ok(read('server.js').includes('console.log(`  Roots ${APP_VERSION} is running.`);'), 'the start-up line');
});

test('the technical names stay (updates, the go-live tools, 1.1 and the rollback depend on them)', () => {
  const s = read('server.js');
  for (const t of ["res.setHeader('X-DentFlow', '1')", "path.join(DATA_DIR, 'dentflow.db')", "path.join(DATA_DIR, 'dentflow-data.txt')", "'dfsession'", "'dfsession_demo'", "'__Host-dfsession'", "'DentFlow-backup'"]) assert.ok(s.includes(t), `server.js keeps ${t}`);
  assert.ok(read('public/js/access.js').includes("res.headers.get('X-DentFlow') === '1'"));
  assert.ok(read('tools/dev/make-package.ps1').includes('dentflow-'), 'the package is still dentflow-<version>.zip');
  for (const f of ['tools/backup-before-update.bat', 'tools/check-after-update.bat']) assert.ok(read(f).includes('set "DF_BACKUP_ROOT=C:\\DentFlow-backups"'), f);
  assert.ok(read('tools/make-test-copy.bat').includes('set "DF_TEST_ROOT=C:\\DentFlow-test"'));
  assert.ok(fs.existsSync(path.join(ROOT, 'for-each-computer', 'add-dentflow-to-this-computer.bat')) && fs.existsSync(path.join(ROOT, 'for-each-computer', 'dentflow.ico')), 'file names are unchanged');
});
