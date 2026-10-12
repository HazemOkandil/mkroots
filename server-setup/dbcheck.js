#!/usr/bin/env node
'use strict';
// dbcheck: a checked snapshot of the DentFlow database, and the checks that prove a copy is complete.
//
//   node server-setup/dbcheck.js snapshot  <dataDir> <outDb> [--out report.txt]
//   node server-setup/dbcheck.js report    <dataDir | dentflow.db> [dataDir] [--out report.txt]
//   node server-setup/dbcheck.js compare   <reportA> <reportB> [--ignore table[,table]]... [--out result.txt]
//   node server-setup/dbcheck.js neutralise <dentflow.db> <snapshot-report.txt>
//
// Exit codes: 0 = OK / ALL SAME, 1 = PROBLEM / DIFFERENT, 2 = usage error or refusal.
//
// Safety rules this file keeps:
//  * The live database is only ever opened read-only (snapshot falls back to a normal open only when the read-only open
//    fails, and then says so). A normal open checkpoints the WAL on close and deletes the -wal file, so it is a last resort.
//  * Only the one .db file is never copied by hand: a WAL database keeps recent rows in the -wal file. The snapshot is made
//    with VACUUM INTO, which reads the database and its WAL as one consistent whole.
//  * Reports never contain passwords.
// It uses only node:sqlite APIs that exist from Node 22.13.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

class Refused extends Error {}

const DB_NAME = 'dentflow.db';
const SETTING_KEYS = ['backup_dir', 'public_url', 'smtp_host', 'smtp_port', 'smtp_secure']; // never smtp_pass or smtp_user
const NEUTRALISE_KEYS = ['smtp_host', 'smtp_user', 'smtp_pass', 'smtp_from', 'backup_dir', 'backup_hour', 'public_url'];

const quoteId = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const oneLine = (v) => String(v ?? '').replace(/\s*[\r\n]+\s*/g, ' ');
const isFile = (p) => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const sha256File = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const writeReportFile = (file, lines) => fs.writeFileSync(file, lines.join('\n') + '\n', { encoding: 'utf8' }); // UTF-8, LF, no BOM

// Read-only open that has really proved it can read (some failures only show on the first query).
function openReadOnly(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { db.exec('PRAGMA busy_timeout = 5000'); db.prepare('SELECT count(*) FROM sqlite_master').get(); return db; }
  catch (e) { try { db.close(); } catch { /* already closed */ } throw e; }
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

// ------------------------------------------------------------------------------------------------ report
function buildReport(db, dataDir) {
  const lines = []; const reasons = [];

  let integrity;
  try { const row = db.prepare('PRAGMA integrity_check').get(); integrity = row ? String(Object.values(row)[0]) : 'no answer'; }
  catch (e) { integrity = e.message; }
  lines.push('INTEGRITY ' + oneLine(integrity));
  if (integrity !== 'ok') reasons.push('integrity check failed');

  let names = [];
  try { names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name).sort(); }
  catch { reasons.push('could not list tables'); }
  let unreadable = 0;
  for (const t of names) {
    try {
      const r = db.prepare(`SELECT COUNT(*) AS n, COALESCE(MAX(rowid), 0) AS m FROM ${quoteId(t)}`).get();
      lines.push(`TABLE ${t} rows=${r.n} maxrowid=${r.m}`);
    } catch {
      try { const r = db.prepare(`SELECT COUNT(*) AS n FROM ${quoteId(t)}`).get(); lines.push(`TABLE ${t} rows=${r.n} maxrowid=?`); } // WITHOUT ROWID table
      catch { unreadable++; lines.push(`TABLE ${t} rows=? maxrowid=?`); }
    }
  }
  if (unreadable) reasons.push(`${unreadable} unreadable table${unreadable === 1 ? '' : 's'}`);

  // every file the database points at must exist on disk, and (where the database stored a size) have exactly that size
  const wanted = new Map(); // "folder/name" -> {folder, name, sizes: Set<number>}
  const want = (folder, name, size) => {
    if (!name || !String(name).trim()) return;
    const key = folder + '/' + name; let w = wanted.get(key);
    if (!w) { w = { folder, name: String(name), sizes: new Set() }; wanted.set(key, w); }
    if (size !== null && size !== undefined && size !== '' && Number.isFinite(Number(size))) w.sizes.add(Number(size));
  };
  const collect = (table, nameCol, folder, sizeCol) => {
    if (!names.includes(table)) return;
    let rows = null;
    if (sizeCol) { try { rows = db.prepare(`SELECT ${quoteId(nameCol)} AS v, ${quoteId(sizeCol)} AS s FROM ${quoteId(table)}`).all(); } catch { rows = null; } }
    if (!rows) { try { rows = db.prepare(`SELECT ${quoteId(nameCol)} AS v, NULL AS s FROM ${quoteId(table)}`).all(); } catch { rows = []; } } // column not in this version
    for (const r of rows) want(folder, r.v, r.s);
  };
  collect('files', 'stored_name', 'uploads', 'size');
  collect('mkt_media', 'stored_name', 'uploads', 'size');
  collect('mkt_media', 'thumb_name', 'uploads', null); // thumbnails have no stored size
  const settings = {};
  if (names.includes('settings')) {
    try { for (const r of db.prepare('SELECT key, value FROM settings').all()) settings[r.key] = r.value; } catch { /* unreadable */ }
  }
  want('branding', settings.logo_file); want('branding', settings.photo_file);
  const missing = []; const wrong = []; let bytes = 0; let present = 0;
  for (const { folder, name, sizes } of wanted.values()) {
    const full = path.join(dataDir, folder, name);
    if (!isFile(full)) { missing.push(name); continue; }
    const disk = fs.statSync(full).size; present++; bytes += disk;
    if (sizes.size && !sizes.has(disk)) wrong.push({ name, disk, db: [...sizes].join('|') });
  }
  missing.sort(); wrong.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  lines.push(`FILES present=${present} missing=${missing.length} bytes=${bytes}`);
  for (const m of missing) lines.push('MISSING ' + oneLine(m));
  for (const w of wrong) lines.push(`WRONGSIZE ${oneLine(w.name)} disk=${w.disk} db=${w.db}`);
  if (missing.length) reasons.push(`${missing.length} missing file${missing.length === 1 ? '' : 's'}`);
  if (wrong.length) reasons.push(`${wrong.length} file${wrong.length === 1 ? '' : 's'} with wrong size`);
  for (const k of SETTING_KEYS) lines.push(`SETTING ${k}=${oneLine(settings[k])}`);

  lines.push(reasons.length ? `RESULT: PROBLEM (${reasons.join('; ')})` : 'RESULT: OK');
  return { lines, ok: reasons.length === 0, reasons };
}

// report(dbPathOrFolder, dataDir?, {out?}): always opens the database read-only.
function report(dbPath, dataDir, opts = {}) {
  let file = dbPath;
  if (isDir(dbPath)) { file = path.join(dbPath, DB_NAME); if (!dataDir) dataDir = dbPath; }
  if (!isFile(file)) throw new Refused(`${file} does not exist`);
  if (!dataDir) dataDir = path.dirname(file);
  let result;
  let db;
  try { db = openReadOnly(file); }
  catch (e) { // not a database at all, or unreadable: that is a PROBLEM to report, not a crash
    const msg = oneLine(e.message);
    result = { lines: ['INTEGRITY ' + msg, 'RESULT: PROBLEM (database could not be opened)'], ok: false, reasons: ['database could not be opened'] };
  }
  if (db) { try { result = buildReport(db, dataDir); } finally { db.close(); } }
  if (opts.out) writeReportFile(opts.out, result.lines);
  return result;
}

// ------------------------------------------------------------------------------------------------ snapshot
function snapshot(dataDir, outDb, opts = {}) {
  const src = path.join(dataDir, DB_NAME);
  if (!isFile(src)) throw new Refused(`there is no ${DB_NAME} in ${dataDir}`); // never let a fall-back open create an empty database
  const partial = outDb + '.partial';
  if (fs.existsSync(outDb)) throw new Refused(`${outDb} already exists; choose a new file name`);
  if (fs.existsSync(partial)) throw new Refused(`${partial} already exists; remove it or choose a new file name`);
  fs.mkdirSync(path.dirname(path.resolve(outDb)), { recursive: true });

  const warnings = [];
  let db;
  try { db = openReadOnly(src); }
  catch (e) {
    warnings.push('WARNING: opened read-write');
    warnings.push('WARNING: the read-only open failed (' + oneLine(e.message) + '); the source database and its -wal were opened normally');
    db = new DatabaseSync(src); db.exec('PRAGMA busy_timeout = 5000');
  }
  try {
    db.prepare('VACUUM INTO ?').run(partial);
  } catch (e) {
    try { db.close(); } catch { /* ignore */ }
    fs.rmSync(partial, { force: true });
    throw e;
  }
  db.close();
  if (!isFile(partial) || fs.statSync(partial).size === 0) { fs.rmSync(partial, { force: true }); throw new Error('the snapshot file was not written'); }

  // Make the copy a plain rollback-journal database, so reading or restoring it never needs (or leaves) a -wal or -shm file.
  // This touches only our own new copy, never the source. The file gets its final name only after this has succeeded.
  try {
    const copy = new DatabaseSync(partial);
    try { copy.exec('PRAGMA journal_mode = DELETE'); } finally { copy.close(); }
    fs.renameSync(partial, outDb);
  } catch (e) {
    fs.rmSync(partial, { force: true }); fs.rmSync(partial + '-wal', { force: true }); fs.rmSync(partial + '-shm', { force: true });
    throw e;
  }

  const sha256 = sha256File(outDb);
  const rep = report(outDb, dataDir);
  if (sha256File(outDb) !== sha256) { rep.ok = false; rep.reasons.push('the snapshot changed while it was being checked'); rep.lines[rep.lines.length - 1] = `RESULT: PROBLEM (${rep.reasons.join('; ')})`; }
  if (opts.out) writeReportFile(opts.out, ['SHA256 ' + sha256, ...warnings, ...rep.lines]);
  return { sha256, report: rep, warnings };
}

// ------------------------------------------------------------------------------------------------ compare
function parseReport(file) {
  if (!isFile(file)) throw new Refused(`${file} does not exist`);
  const out = { integrity: null, tables: new Map(), files: null, missing: [], wrong: [], result: null };
  for (const raw of fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    let m;
    if ((m = /^INTEGRITY (.*)$/.exec(raw))) out.integrity = m[1];
    else if ((m = /^TABLE (.+) rows=(\S+) maxrowid=(\S+)$/.exec(raw))) out.tables.set(m[1], { rows: m[2], maxrowid: m[3] });
    else if ((m = /^FILES present=(\d+) missing=(\d+)(?: bytes=(\d+))?$/.exec(raw))) out.files = { present: Number(m[1]), missing: Number(m[2]), bytes: m[3] === undefined ? null : Number(m[3]) };
    else if ((m = /^MISSING (.*)$/.exec(raw))) out.missing.push(m[1]);
    else if (/^WRONGSIZE /.test(raw)) out.wrong.push(raw);
    else if ((m = /^RESULT: (.*)$/.exec(raw))) out.result = m[1];
  }
  if (out.integrity === null || out.files === null) throw new Refused(`${file} is not a dbcheck report`);
  return out;
}

function compare(reportPathA, reportPathB, opts = {}) {
  const ignore = new Set(opts.ignore || []);
  const a = parseReport(reportPathA); const b = parseReport(reportPathB);
  const lines = []; const different = [];
  const names = [...new Set([...a.tables.keys(), ...b.tables.keys()])].sort();
  for (const t of names) {
    const x = a.tables.get(t); const y = b.tables.get(t);
    if (ignore.has(t)) { lines.push(`IGNORED ${t}`); continue; }
    // "?" means dbcheck could not read the value, so rows=? is never equal to anything. (maxrowid=? on both sides is a
    // WITHOUT ROWID table, which has no rowid; such a table is judged by its row count alone.)
    const rowsEqual = x && y && x.rows !== '?' && x.rows === y.rows;
    if (rowsEqual && x.maxrowid === y.maxrowid) { lines.push(`SAME ${t}`); continue; }
    // A table that only the newer report has and that is still empty holds no data, so nothing differs: the backup before 1.2
    // is taken on 1.1, and 1.2 adds item_views ("Seen by") at its first start. With rows, or the other way round, it differs.
    if (!x && y && y.rows === '0') { lines.push(`SAME ${t} (new, empty)`); continue; }
    different.push(t);
    const detail = rowsEqual ? ` (maxrowid ${x.maxrowid} -> ${y.maxrowid})` : '';
    lines.push(`DIFFERENT ${t} rows ${x ? x.rows : 'absent'} -> ${y ? y.rows : 'absent'}${detail}`);
  }
  const f = a.files; const g = b.files;
  const sameFiles = f.present === g.present && f.missing === g.missing && f.bytes === g.bytes
    && a.missing.join('\n') === b.missing.join('\n') && a.wrong.join('\n') === b.wrong.join('\n');
  const bytes = (x, y) => (x === null && y === null ? '' : x === y ? ` bytes=${x}` : ` bytes=${x === null ? 'n/a' : x} -> ${y === null ? 'n/a' : y}`);
  if (sameFiles) lines.push(`FILES SAME present=${f.present} missing=${f.missing}${bytes(f.bytes, g.bytes)}`);
  else {
    lines.push(`FILES DIFFERENT present=${f.present} -> ${g.present} missing=${f.missing} -> ${g.missing}${bytes(f.bytes, g.bytes)}`);
    for (const w of a.wrong.filter((x) => !b.wrong.includes(x))) lines.push('  only in A: ' + w);
    for (const w of b.wrong.filter((x) => !a.wrong.includes(x))) lines.push('  only in B: ' + w);
    different.push('files');
  }
  if (a.integrity !== b.integrity) { lines.push(`INTEGRITY DIFFERENT ${a.integrity} -> ${b.integrity}`); different.push('integrity'); }
  // A report that itself says PROBLEM (or has no RESULT line, e.g. it was cut short) is never "the same" as anything.
  for (const [label, r] of [['A', a], ['B', b]]) {
    if (r.result === null) { lines.push(`NOTE: ${label} has no RESULT line (the report may be incomplete)`); different.push(`report ${label} is incomplete`); }
    else if (r.result !== 'OK') { lines.push(`NOTE: ${label} says RESULT: ${r.result}`); different.push(`report ${label} has a problem`); }
  }
  lines.push(different.length ? 'DIFFERENCES: ' + different.join(', ') : 'ALL SAME');
  return { same: different.length === 0, lines };
}
// ------------------------------------------------------------------------------------------------ neutralise
// Blank the settings that would let a copy send mail or write backups as if it were the live system.
// Returns {ok, refused: string[], blanked: string[]}. Nothing is changed when anything is refused.
function neutralise(dbPath, snapshotReportPath) {
  const refused = [];
  const dir = path.dirname(path.resolve(dbPath));
  if (!isFile(dbPath)) return { ok: false, refused: [`${dbPath} does not exist`], blanked: [] };
  if (fs.existsSync(dbPath + '-wal')) refused.push('a -wal file sits next to this database; it is not a clean snapshot copy');
  if (fs.existsSync(path.join(dir, 'dentflow-data.txt'))) refused.push(`this folder contains dentflow-data.txt, so it looks like a live data folder (${dir})`);
  let expected = null;
  if (!isFile(snapshotReportPath)) refused.push(`the snapshot report ${snapshotReportPath} does not exist`);
  else {
    const m = /^SHA256 ([0-9a-f]{64})\s*$/m.exec(fs.readFileSync(snapshotReportPath, 'utf8'));
    if (!m) refused.push('the report has no SHA256 line, so the file cannot be matched to a snapshot');
    else expected = m[1];
  }
  if (expected && sha256File(dbPath) !== expected) refused.push('sha256 does not match the snapshot report; this file is not the untouched snapshot');
  if (refused.length) return { ok: false, refused, blanked: [] };

  const db = new DatabaseSync(dbPath);
  const blanked = [];
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    const upd = db.prepare("UPDATE settings SET value='' WHERE key=?");
    db.exec('BEGIN IMMEDIATE');
    try { for (const k of NEUTRALISE_KEYS) { if (upd.run(k).changes) blanked.push(k); } db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  } finally { db.close(); }
  return { ok: true, refused: [], blanked };
}

// ------------------------------------------------------------------------------------------------ command line
const USAGE = [
  'Usage:',
  '  node dbcheck.js snapshot   <dataDir> <outDb> [--out report.txt]',
  '  node dbcheck.js report     <dataDir | dentflow.db> [dataDir] [--out report.txt]',
  '  node dbcheck.js compare    <reportA> <reportB> [--ignore table[,table]] [--out result.txt]',
  '  node dbcheck.js neutralise <dentflow.db> <snapshot-report.txt>',
];

function parseArgs(argv) {
  const pos = []; const opts = { ignore: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' || a === '--ignore') {
      const v = argv[++i]; if (v === undefined) throw new Refused(`${a} needs a value`);
      if (a === '--out') opts.out = v; else opts.ignore.push(...v.split(',').map((s) => s.trim()).filter(Boolean));
    } else if (a.startsWith('--')) throw new Refused(`unknown option ${a}`);
    else pos.push(a);
  }
  return { pos, opts };
}

function main(argv) {
  const stdout = [];
  const say = (lines) => { for (const l of lines) stdout.push(l); };
  let code = 0;
  try {
    const cmd = argv[0];
    const { pos, opts } = parseArgs(argv.slice(1));
    const need = (min, max) => { if (pos.length < min || pos.length > max) throw new Refused('wrong number of arguments\n' + USAGE.join('\n')); };
    if (cmd === 'snapshot') {
      need(2, 2);
      const r = snapshot(pos[0], pos[1], { out: opts.out });
      say(['SHA256 ' + r.sha256, ...r.warnings, ...r.report.lines]);
      code = r.report.ok ? 0 : 1;
    } else if (cmd === 'report') {
      need(1, 2);
      const r = report(pos[0], pos[1], { out: opts.out });
      say(r.lines); code = r.ok ? 0 : 1;
    } else if (cmd === 'compare') {
      need(2, 2);
      const r = compare(pos[0], pos[1], { ignore: opts.ignore });
      if (opts.out) writeReportFile(opts.out, r.lines);
      say(r.lines); code = r.same ? 0 : 1;
    } else if (cmd === 'neutralise' || cmd === 'neutralize') {
      need(2, 2);
      const r = neutralise(pos[0], pos[1]);
      if (r.ok) say(['NEUTRALISED ' + (r.blanked.length ? r.blanked.join(', ') : '(nothing to blank)')]);
      else { say(r.refused.map((m) => 'REFUSED: ' + m)); code = 2; }
    } else {
      throw new Refused(cmd ? `unknown command "${cmd}"\n${USAGE.join('\n')}` : USAGE.join('\n'));
    }
  } catch (e) {
    if (e instanceof Refused) { say([e.message.startsWith('Usage:') ? e.message : 'REFUSED: ' + e.message]); code = 2; }
    else { say(['ERROR: ' + oneLine(e && e.message)]); code = 2; }
  }
  return { code, stdout: stdout.length ? stdout.join('\n') + '\n' : '' };
}

module.exports = { snapshot, report, compare, neutralise, Refused };

if (require.main === module) {
  const { code, stdout } = main(process.argv.slice(2));
  process.stdout.write(stdout, () => process.exit(code));
}
