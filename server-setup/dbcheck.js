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

  // every file the database points at must exist on disk
  const wanted = new Map(); // "folder/name" -> {folder, name}
  const want = (folder, name) => { if (name && String(name).trim()) wanted.set(folder + '/' + name, { folder, name: String(name) }); };
  const collect = (table, cols, folder) => {
    if (!names.includes(table)) return;
    for (const c of cols) {
      try { for (const r of db.prepare(`SELECT ${quoteId(c)} AS v FROM ${quoteId(table)}`).all()) want(folder, r.v); } catch { /* column not in this version */ }
    }
  };
  collect('files', ['stored_name'], 'uploads');
  collect('mkt_media', ['stored_name', 'thumb_name'], 'uploads');
  const settings = {};
  if (names.includes('settings')) {
    try { for (const r of db.prepare('SELECT key, value FROM settings').all()) settings[r.key] = r.value; } catch { /* unreadable */ }
  }
  want('branding', settings.logo_file); want('branding', settings.photo_file);
  const missing = [];
  for (const { folder, name } of wanted.values()) if (!isFile(path.join(dataDir, folder, name))) missing.push(name);
  missing.sort();
  lines.push(`FILES present=${wanted.size - missing.length} missing=${missing.length}`);
  for (const m of missing) lines.push('MISSING ' + oneLine(m));
  if (missing.length) reasons.push(`${missing.length} missing file${missing.length === 1 ? '' : 's'}`);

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
  fs.renameSync(partial, outDb);

  // Make the copy a plain rollback-journal database, so reading or restoring it never needs (or leaves) a -wal or -shm file.
  // This touches only our own new copy, never the source.
  const copy = new DatabaseSync(outDb);
  try { copy.exec('PRAGMA journal_mode = DELETE'); } finally { copy.close(); }

  const sha256 = sha256File(outDb);
  const rep = report(outDb, dataDir);
  if (sha256File(outDb) !== sha256) { rep.ok = false; rep.reasons.push('the snapshot changed while it was being checked'); rep.lines[rep.lines.length - 1] = `RESULT: PROBLEM (${rep.reasons.join('; ')})`; }
  if (opts.out) writeReportFile(opts.out, ['SHA256 ' + sha256, ...rep.lines]);
  return { sha256, report: rep, warnings };
}

// ------------------------------------------------------------------------------------------------ compare
function parseReport(file) {
  if (!isFile(file)) throw new Refused(`${file} does not exist`);
  const out = { integrity: null, tables: new Map(), files: null, missing: [] };
  for (const raw of fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    let m;
    if ((m = /^INTEGRITY (.*)$/.exec(raw))) out.integrity = m[1];
    else if ((m = /^TABLE (.+) rows=(\S+) maxrowid=(\S+)$/.exec(raw))) out.tables.set(m[1], { rows: m[2], maxrowid: m[3] });
    else if ((m = /^FILES present=(\d+) missing=(\d+)$/.exec(raw))) out.files = { present: Number(m[1]), missing: Number(m[2]) };
    else if ((m = /^MISSING (.*)$/.exec(raw))) out.missing.push(m[1]);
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
    if (x && y && x.rows === y.rows && x.maxrowid === y.maxrowid) { lines.push(`SAME ${t}`); continue; }
    different.push(t);
    const detail = x && y && x.rows === y.rows ? ` (maxrowid ${x.maxrowid} -> ${y.maxrowid})` : '';
    lines.push(`DIFFERENT ${t} rows ${x ? x.rows : 'absent'} -> ${y ? y.rows : 'absent'}${detail}`);
  }
  const sameFiles = a.files.present === b.files.present && a.files.missing === b.files.missing && a.missing.join('\n') === b.missing.join('\n');
  if (sameFiles) lines.push(`FILES SAME present=${a.files.present} missing=${a.files.missing}`);
  else { lines.push(`FILES DIFFERENT present=${a.files.present} -> ${b.files.present} missing=${a.files.missing} -> ${b.files.missing}`); different.push('files'); }
  if (a.integrity !== b.integrity) { lines.push(`INTEGRITY DIFFERENT ${a.integrity} -> ${b.integrity}`); different.push('integrity'); }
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
