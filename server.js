'use strict';
/*
 * DentFlow — standalone operations system for a dental turnkey & device company.
 * Zero dependencies: Node.js 22.13+ (built-in SQLite). Run:  node server.js
 */
{ const [ma, mi] = process.versions.node.split('.').map(Number); if (ma < 22 || (ma === 22 && mi < 13)) { console.error(`\n  Roots needs Node.js 22.13 or newer — you have ${process.versions.node}. Install the LTS from https://nodejs.org\n`); process.exit(1); } }
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const { pipeline } = require('stream');
const { DatabaseSync } = require('node:sqlite');

const APP_VERSION = '1.2.0'; // the same value as APP_VERSION in public/js/core.js (checked by server-setup/check-assets.js)
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
// Upload limits in MB (spec 17.18). A missing, mistyped or negative value keeps the default; a small one is raised to the floor.
const envMB = (k, d, min) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? Math.max(min, n) : d; };
const MAX_UPLOAD_MB = envMB('MAX_UPLOAD_MB', 200, 10); // papers, documents, submissions
const MAX_UPLOAD = MAX_UPLOAD_MB * 1024 * 1024;
const MAX_MEDIA_MB = envMB('MAX_MEDIA_MB', 1024, 50); // marketing photos, videos, audio
const MAX_MEDIA = MAX_MEDIA_MB * 1024 * 1024;
const SESSION_DAYS = 14;
const DEMO = process.argv.includes('--demo');
// The session cookie's name. Live keeps `dfsession`; a --demo instance has its own name so it cannot sign the owner out of live in the same browser.
const COOKIE = process.env.SESSION_COOKIE || (process.env.COOKIE_SECURE === '1' ? '__Host-dfsession' : (DEMO ? 'dfsession_demo' : 'dfsession'));
const TEST_COPY = process.env.DENTFLOW_TEST === '1'; // a test copy of the real data: no email goes out and no backup runs (see the messages below)
const TEST_COPY_NO_EMAIL = 'Email is switched off on a test copy.';
const TEST_COPY_NO_BACKUP = 'Backups are switched off on a test copy.';
// Installation spec 11.3 change 5: the QA harness's own switch (test-only routes exist only when it is on). It is never TEST_COPY: a test copy
// of the real data runs like the live server apart from email and backups.
const QA = process.env.DENTFLOW_QA === '1';
const DATA_NOTE = path.join(DATA_DIR, 'dentflow-data.txt');

// ---------------------------------------------------------------- start-up guards (these run before anything is created in DATA_DIR)
// DentFlow has moved to the cloud: this folder is only a leftover copy, so it must not start by accident.
function movedGuard() {
  const f = path.join(DATA_DIR, 'MOVED-TO-CLOUD.txt');
  if (process.env.DENTFLOW_ALLOW_AFTER_MOVE === '1' || !fs.existsSync(f)) return;
  let address = ''; try { address = fs.readFileSync(f, 'utf8').split(/\r?\n/).map((s) => s.trim()).find(Boolean) || ''; } catch { /* unreadable: say it without the address */ }
  console.error(`\n  Roots has moved to ${address || 'its new home'}. This computer no longer runs Roots, so it will not start here.\n  Nothing was changed.\n`);
  process.exit(1);
}
// What is in dentflow.db, looked at without changing anything: 'missing' | 'no-users-table' | 'zero-users' | 'ok' | 'unreadable'.
function databaseState() {
  const file = path.join(DATA_DIR, 'dentflow.db');
  let size; try { size = fs.statSync(file).size; } catch { return 'missing'; }
  if (size === 0) return 'missing';
  let probe;
  try {
    probe = new DatabaseSync(file, { readOnly: true });
    probe.exec('PRAGMA busy_timeout = 3000');
    if (!probe.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'`).get()) return 'no-users-table';
    return probe.prepare('SELECT 1 FROM users LIMIT 1').get() ? 'ok' : 'zero-users';
  } catch { return 'unreadable'; } // locked or damaged: the normal start-up reports that with its own error, and nothing is created first
  finally { try { if (probe) probe.close(); } catch { /* already closed */ } }
}
// Refuse to start on a data folder that used to hold DentFlow's data but now has no database or no people in it,
// instead of quietly creating a new empty system (and a new admin account) next to the lost data.
function dataGuard() {
  const hasNote = fs.existsSync(DATA_NOTE);
  const requireDb = process.env.REQUIRE_EXISTING_DB === '1';
  if (!hasNote && !requireDb) return;
  const state = databaseState();
  if (hasNote && (state === 'missing' || state === 'no-users-table' || state === 'zero-users')) {
    console.error(`\n  Roots will not start: this data folder should hold the Roots data (dentflow-data.txt is here) but the database is missing or empty. Nothing was changed. Restore the data folder from a backup, or call the builder.\n`);
    process.exit(1);
  }
  if (requireDb && (state === 'missing' || state === 'no-users-table')) {
    console.error(`\n  Roots will not start: REQUIRE_EXISTING_DB is set but there is no Roots database in ${DATA_DIR}. Nothing was changed.\n`);
    process.exit(1);
  }
}
movedGuard();
dataGuard();

fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// C4 (A3 fix N1): decided before the database is opened. True only when there is no database yet (no dentflow.db, or an empty one with
// no write-ahead log), so the "made by 1.2" marker below can never land on a database that already existed, whatever is in it.
const DB_IS_NEW = (() => { const size = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
  const f = path.join(DATA_DIR, 'dentflow.db'); return size(f) === 0 && size(f + '-wal') === 0; })();
const db = new DatabaseSync(path.join(DATA_DIR, 'dentflow.db'));
db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// ---------------------------------------------------------------- schema
db.exec(`
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY, key TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
  color TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','ceo','lead','member')),
  department_id INTEGER REFERENCES departments(id), active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, doctor TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '', department_id INTEGER NOT NULL REFERENCES departments(id),
  phase TEXT NOT NULL DEFAULT 'brief' CHECK(phase IN ('brief','in_progress','review','delivered')),
  archived INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS project_members (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id), signature TEXT NOT NULL, signed_at TEXT NOT NULL,
  UNIQUE(project_id, user_id)
);
CREATE TABLE IF NOT EXISTS task_templates (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY, original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime TEXT NOT NULL,
  size INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('paper','document','submission')),
  title TEXT NOT NULL DEFAULT '', department_id INTEGER REFERENCES departments(id),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  uploaded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES task_templates(id) ON DELETE SET NULL, name TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '', file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  signature TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','verified','returned')),
  submitted_by INTEGER NOT NULL REFERENCES users(id), submitted_at TEXT NOT NULL,
  verified_by INTEGER REFERENCES users(id), verified_at TEXT, note TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS levels (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, start_date TEXT, end_date TEXT,
  sort INTEGER NOT NULL DEFAULT 0, updated_by INTEGER REFERENCES users(id), updated_at TEXT
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY, from_department_id INTEGER NOT NULL REFERENCES departments(id),
  to_department_id INTEGER NOT NULL REFERENCES departments(id), project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', tagged_user_id INTEGER REFERENCES users(id),
  urgency INTEGER NOT NULL DEFAULT 2, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','accepted','done','declined')),
  response TEXT NOT NULL DEFAULT '', created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  resolved_by INTEGER REFERENCES users(id), resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS escalations (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL, title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '', urgency INTEGER NOT NULL DEFAULT 3,
  escalated_to_department_id INTEGER REFERENCES departments(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')), resolution TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  resolved_by INTEGER REFERENCES users(id), resolved_at TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '',
  read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT '', entity_id INTEGER, department_id INTEGER, project_id INTEGER,
  detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_activity_time ON activity(created_at);
CREATE INDEX IF NOT EXISTS idx_sub_project ON submissions(project_id);
`);

// ---------------------------------------------------------------- helpers
const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};
const now = () => new Date().toISOString();
const hashPassword = (pw) => {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
};
// Async versions for requests: scrypt runs on the thread pool, so a sign-in no longer freezes the server for everyone (A23).
// Same format and parameters as hashPassword above, so every stored hash keeps verifying and reset-password.js stays compatible.
const scryptAsync = require('util').promisify(crypto.scrypt);
const hashPasswordAsync = async (pw) => {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + (await scryptAsync(pw, salt, 64)).toString('hex');
};
const verifyPasswordAsync = async (pw, stored) => {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const h = await scryptAsync(pw, salt, 64);
  const s = Buffer.from(hash, 'hex');
  return s.length === h.length && crypto.timingSafeEqual(s, h);
};
// An unknown or inactive email is checked against this fixed hash, so a wrong guess costs the same time whether or not the account exists.
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));
// Attempts that are being checked right now. They count towards the limits so a burst of parallel guesses cannot all pass the check.
const loginInFlight = new Map(); // email -> number of sign-in checks running
const pwInFlight = new Map();    // user id -> number of "current password" checks running
const inFlight = (m, k) => m.get(k) || 0;
const inFlightAdd = (m, k) => m.set(k, inFlight(m, k) + 1);
const inFlightDrop = (m, k) => { const n = inFlight(m, k) - 1; if (n > 0) m.set(k, n); else m.delete(k); };
class HttpError extends Error { constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; } } // extra: more fields for the JSON reply (e.g. department_id)
const bad = (m) => { throw new HttpError(400, m); };
const forbid = (m = 'You do not have access to this.') => { throw new HttpError(403, m); };
const notFound = (m = 'Not found.') => { throw new HttpError(404, m); };
const str = (v, max = 4000) => (v == null || typeof v === 'object' ? '' : String(v)).trim().slice(0, max); // objects and arrays are not text (they would become "[object Object]")
const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
// The file name an upload announces in its x-file-name header (percent-encoded by the app). A garbled escape is refused up front.
function uploadName(req, fallback) {
  const raw = String(req.headers['x-file-name'] || fallback);
  let name; try { name = decodeURIComponent(raw); } catch { bad('The file name is not valid. Rename the file and try again.'); }
  return safeName(name);
}
const int = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
// A19: a missing or non-numeric urgency takes the default (2 for requests, 3 for problems); 0 and negatives clamp to 1, large values to 5.
const clampUrgency = (v, def = 2) => { const n = (v === '' || v == null) ? null : int(v); return n == null ? def : Math.min(5, Math.max(1, n)); };
// A12/A18: an optional calendar date (YYYY-MM-DD). Blank means "no date"; anything else must be a real day.
const optDate = (v, label) => {
  const s = str(v, 32); if (!s) return null;
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T00:00:00Z') : null;
  if (!t || isNaN(t) || t.toISOString().slice(0, 10) !== s) bad(label + ' must be a real date (YYYY-MM-DD).');
  return s;
};
// TX-START
// tx(fn): fn's writes all happen or none do. Inside another tx() (or a hook's savepoint, which opens through savepoint() too) it is a
// SAVEPOINT, so a nested failure undoes only its own part (Task 1 review M1). txDepth counts the open levels: node:sqlite's isTransaction
// needs Node 22.16 and Roots' floor is 22.13. fn must be synchronous.
let txDepth = 0;
function savepoint(name, fn) {
  db.exec(`SAVEPOINT ${name}`); txDepth++;
  let r;
  try { r = fn(); } catch (e) {
    txDepth--;
    // Task 1 carry N1: if the rollback itself fails, the caller still gets the ORIGINAL error, and the savepoint is still released
    try { db.exec(`ROLLBACK TO ${name}`); } catch (e2) { console.error(`  Could not roll back ${name}: ${e2.message}`); }
    try { db.exec(`RELEASE ${name}`); } catch { /* gone with the transaction */ }
    throw e;
  }
  txDepth--; db.exec(`RELEASE ${name}`);
  return r;
}
const tx = (fn) => {
  if (txDepth > 0) return savepoint(`tx${txDepth}`, fn);
  db.exec('BEGIN'); txDepth++;
  let r;
  try { r = fn(); } catch (e) { txDepth--; db.exec('ROLLBACK'); throw e; }
  txDepth--;
  try { db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch { /* nothing left to roll back */ } throw e; }
  return r;
};
// TX-END
const validSig = (s) => s.length <= 200000 && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s);
// C1 (acceptance round 1, Task A6): signing is by typed name. The page renders the name into the PNG above and also sends signature_name,
// the typed text, which must be the account's own name read the forgiving way below. The same code as nameKey in public/js/format.js
// (tests/unit/typed-signature.test.mjs compares the two blocks); the page checks first, the server never trusts it.
// NAME-KEY-START
const nameKey = (s) => String(s ?? '').replace(/[\u2018-\u201f\u2032\u2033\u02bc`\u00b4"]/g, "'").replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g, '-')
  .normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC')
  .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed\u0640]/g, '')
  .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627').replace(/[\u0649\u06cc]/g, '\u064a').replace(/\u06a9/g, '\u0643').replace(/\u0629/g, '\u0647')
  .replace(/\s+/g, ' ').trim();
// cleanName(s) -> the typed name as it is stored and drawn (A10, A6 review N1): invisible direction and zero-width marks removed, compatibility
// letters unfolded (NFKC: fullwidth, presentation forms), spaces collapsed and trimmed. Case, accents and Arabic diacritics stay as typed.
const cleanName = (s) => String(s ?? '').replace(/[​-‏‪-‮⁠-⁤⁦-⁩﻿]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
// NAME-KEY-END
// C1 fix round 1 (I1): a new signature is the page's typed-name canvas, so it must be a PNG of the size the page draws: 600x200 at 2x
// (1200x400), or at 1x (600x200) when 2x would pass validSig's limit. Read from the PNG header (IHDR); no image library needed.
const SIG_SIZES = new Set(['1200x400', '600x200']);
const typedSigOk = (s) => {
  if (!validSig(s) || !s.startsWith('data:image/png;base64,')) return false;
  const h = Buffer.from(s.slice(22, 22 + 32), 'base64'); // the first 24 bytes: the PNG signature, the IHDR length and type, width, height
  return h.length >= 24 && h.toString('hex', 0, 8) === '89504e470d0a1a0a' && h.toString('latin1', 12, 16) === 'IHDR' && SIG_SIZES.has(`${h.readUInt32BE(16)}x${h.readUInt32BE(20)}`);
};
// The typed signature name, checked: returned as typed but cleaned (cleanName: no invisible marks, NFKC, inner spaces collapsed; room for an
// account name of 120 characters written with every Arabic diacritic), or a 400.
// Ruling F2 (final review): no signature_name at all means a page still running the old (1.1) code, which draws a signature and has no box to
// type a name in (a window left open through the update). It is told to reload, which loads the new page.
const OLD_PAGE_SIGN = 'Roots was updated. Press F5 to reload this page, then sign again.';
const typedName = (v, user) => {
  if (v === undefined || v === null) bad(OLD_PAGE_SIGN);
  const t = cleanName(typeof v === 'string' ? v : '').slice(0, 400);
  if (!nameKey(t)) bad('Type your full name to sign.');
  if (nameKey(t) !== nameKey(user.name)) bad(`Type your name exactly as it is on your account: ${user.name}.`);
  return t;
};
// uploaded files: the type always comes from the extension (never the browser), and only harmless types open inline
const FILE_MIME = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.txt': 'text/plain; charset=utf-8', '.csv': 'text/csv', '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation', '.zip': 'application/zip', '.rar': 'application/vnd.rar', '.7z': 'application/x-7z-compressed',
  '.dwg': 'image/vnd.dwg', '.dxf': 'image/vnd.dxf', '.stl': 'model/stl', '.obj': 'model/obj', '.rtf': 'application/rtf' };
const mimeOf = (name) => FILE_MIME[path.extname(String(name || '')).toLowerCase()] || 'application/octet-stream';
const inlineOk = (mime) => /^(image\/(png|jpeg|gif|webp)|video\/|audio\/|application\/pdf$|text\/plain)/.test(mime);
// headers for any user-supplied file; PDFs shown inline skip the sandbox because browsers refuse to run their PDF viewer in a sandboxed page
const fileHeaders = (mime, name, mode) => { const inline = mode !== 'download' && inlineOk(mime);
  return { 'Content-Type': mime, 'Content-Disposition': (inline ? 'inline' : 'attachment') + `; filename*=UTF-8''${encodeURIComponent(name)}`, 'X-Content-Type-Options': 'nosniff',
    ...(inline && mime === 'application/pdf' ? {} : { 'Content-Security-Policy': 'sandbox' }) }; };
const streamTo = (rs, res) => pipeline(rs, res, (e) => { if (e && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('  File stream error:', e.message); });

const isOversight = (u) => u.role === 'admin' || u.role === 'ceo';
const canAccessDept = (u, deptId) => isOversight(u) || (u.department_id != null && u.department_id === deptId);
const canVerify = (u, deptId) => isOversight(u) || (u.role === 'lead' && u.department_id === deptId);
const assertDept = (u, deptId) => { if (!canAccessDept(u, deptId)) forbid('This belongs to another department.'); };

// Acceptance round 1, C5: only company email addresses. The setting email_domains is a comma-separated list (the demo seeds
// mk-roots.com,dentflow.local). It is stored normalised and can never be empty: with nothing valid stored, mk-roots.com applies.
// The coordinator (role admin) is exempt at sign-in only, so nobody can lock everyone out.
const DEFAULT_EMAIL_DOMAIN = 'mk-roots.com';
const DOMAIN_RE = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const parseDomains = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase().replace(/^@/, '')).filter(Boolean))];
const emailDomains = () => { const l = parseDomains(getSet('email_domains', '')).filter((x) => DOMAIN_RE.test(x)); return l.length ? l : [DEFAULT_EMAIL_DOMAIN]; };
// The whole address is checked, not just its end: one simple local part (letters, digits and . _ % + -), exactly one '@', then an allowed domain.
// A comma, a space, a quote, an angle bracket or a line break can never be part of it, so one "address" can never name two mailboxes.
const LOCAL_RE = /^[a-z0-9._%+-]+$/;
const emailAllowedIn = (email, domains) => { const e = String(email || '').trim().toLowerCase(), i = e.lastIndexOf('@'); return i > 0 && LOCAL_RE.test(e.slice(0, i)) && domains.includes(e.slice(i + 1)); };
const emailAllowed = (email) => emailAllowedIn(email, emailDomains());
// Ruling F25 (final review): the ids of the people in these rows ({ id, role, email }) who can sign in: coordinators always, everyone else only
// with a company address. Every "who is told / who may act" helper below goes through it, so an active account that cannot sign in is never
// counted as a department's lead or person (its other people, or the coordinator and CEO, stand in: rulings R2/R3).
const canSignInIds = (rows) => { const doms = emailDomains(); return rows.filter((u) => u.role === 'admin' || emailAllowedIn(u.email, doms)).map((u) => u.id); };
const emailRule = () => { const l = emailDomains().map((x) => '@' + x); return `Use a company email address (${l.length > 1 ? l.slice(0, -1).join(', ') + ' or ' + l[l.length - 1] : l[0]}).`; };
const checkDomain = (email) => { if (!emailAllowed(email)) bad(emailRule()); };
const blockedCount = () => q.all(`SELECT email FROM users WHERE active=1 AND role<>'admin'`).filter((r) => !emailAllowed(r.email)).length;
const requireAdmin = (u) => { if (u.role !== 'admin') forbid('Only the coordinator (admin) can do this.'); };
const seesOverview = (u) => u.role === 'admin' || (u.role === 'ceo' && getSet('ceo_overview', '0') === '1');
const overviewIds = () => canSignInIds(q.all(`SELECT id, role, email FROM users WHERE active=1 AND role IN ('admin','ceo')`).filter(seesOverview));
const deptMods = (id) => { const d = q.get(`SELECT modules FROM departments WHERE id=?`, id); return d ? (d.modules || DEFAULT_MODULES).split(',').filter(Boolean) : []; };
// C3 (Task A7): the Team section shows only when a department has two or more active people (leads plus members). The server counts them
// once and sends the number with the department, so every screen agrees; the coordinator manages people in Setup → People.
const TEAM_COUNT_SQL = `(SELECT COUNT(*) FROM users tu WHERE tu.department_id=d.id AND tu.active=1 AND tu.role IN ('lead','member'))`;
const teamCount = (id) => q.get(`SELECT ${TEAM_COUNT_SQL} AS n FROM departments d WHERE d.id=?`, id).n;
const requireModule = (u, deptId, m) => { if (!isOversight(u) && !deptMods(deptId).includes(m)) forbid('This tool is not switched on for your department.'); };
// TRUST_PROXY (spec 17.19): '' (the laptop) = the socket address only; '1' = behind one proxy that appends to X-Forwarded-For, so the
// LAST entry is the one it saw; 'cloudflare' = CF-Connecting-IP only (X-Forwarded-For can be forged through Cloudflare). A header that
// is missing or is not an IP address falls back to the socket address.
const TRUST_PROXY_MODE = process.env.TRUST_PROXY === '1' ? '1' : process.env.TRUST_PROXY === 'cloudflare' ? 'cloudflare' : '';
if (!TRUST_PROXY_MODE && (process.env.TRUST_PROXY || '') !== '') console.error(`  TRUST_PROXY: "${process.env.TRUST_PROXY}" is not a known value. Use 1 or cloudflare, written exactly like that. Client addresses are taken from the connection.`);
const TRUST_PROXY = TRUST_PROXY_MODE === '1'; // the one mode that also honours X-Forwarded-Host
const normIp = (ip) => { ip = String(ip || '').trim().replace(/^::ffff:/i, ''); return ip === '::1' ? '127.0.0.1' : ip; };
const clientIp = (req) => {
  let fwd = '';
  if (TRUST_PROXY_MODE === '1') fwd = String(req.headers['x-forwarded-for'] || '').split(',').pop();
  else if (TRUST_PROXY_MODE === 'cloudflare') fwd = String(req.headers['cf-connecting-ip'] || '');
  fwd = normIp(fwd);
  return fwd && net.isIP(fwd) ? fwd : normIp(req.socket.remoteAddress);
};
// The session cookie is Secure with COOKIE_SECURE=1, or behind a trusted proxy that says the visitor used https.
const secureCookie = (req) => process.env.COOKIE_SECURE === '1' || (TRUST_PROXY_MODE !== '' && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() === 'https');
const deviceOf = (ua = '') => { const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'unknown'; return `${b} on ${o}`; };
const oversightIds = () => canSignInIds(q.all(`SELECT id, role, email FROM users WHERE active=1 AND role IN ('admin','ceo')`));
const leadIds = (d) => canSignInIds(q.all(`SELECT id, role, email FROM users WHERE active=1 AND role='lead' AND department_id=?`, d));
const deptUserIds = (d) => canSignInIds(q.all(`SELECT id, role, email FROM users WHERE active=1 AND department_id=?`, d));
// Controller ruling R2 (Task A4): who stands in for a department's lead. Its active leads; in a department with no lead, all its active
// members. Every "the lead is told" notification goes through this, so a department without a lead still hears about its own work.
const deptHeads = (d) => { const l = leadIds(d); return l.length ? l : deptUserIds(d); };
// The active people signed onto a project (they work on it, so they hear when it moves or changes).
const projectMemberIds = (pid) => canSignInIds(q.all(`SELECT m.user_id AS id, u.role, u.email FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=? AND u.active=1`, pid));

// opts (acceptance round 1, C7): { major, entity }. major: true makes the row major (urgent) for every recipient, a list of user ids only for
// those; major rows get the red banner, the sound, the menu count and an email. entity: ['request' | 'problem' | 'submission', id] links
// the row to its item, so opening that item marks its major notifications read. opts may also stand in the place of exceptUserId.
function notify(userIds, type, title, body, link, exceptUserId, opts = {}) {
  if (exceptUserId && typeof exceptUserId === 'object') { opts = exceptUserId; exceptUserId = undefined; }
  const isMajor = (id) => opts.major === true || (Array.isArray(opts.major) && opts.major.includes(id));
  const [etype, eid] = opts.entity || [null, null];
  const seen = new Set(), major = [];
  const people = readers(userIds), opens = linkGate(link); // C11 (Task A4): nobody is told about something whose link they cannot open
  const stmt = db.prepare(`INSERT INTO notifications (user_id,type,title,body,link,created_at,major,entity_type,entity_id) VALUES (?,?,?,?,?,?,?,?,?)`);
  for (const id of userIds) {
    if (id == null || seen.has(id) || id === exceptUserId) continue;
    if (!people.has(id) || !opens(people.get(id))) continue;
    seen.add(id); if (isMajor(id)) major.push(id);
    stmt.run(id, type, title, body || '', link || '', now(), isMajor(id) ? 1 : null, etype, eid ?? null);
  }
  const mail = () => queueEmail([...seen], type, title, body, link, major);
  if (opts.deferEmail) return mail; // C4 (A3 fix M6): inside a transaction, the caller sends the email only after COMMIT
  mail();
}
// The people (id -> { id, role, department_id }) a notification may go to, read in one query.
function readers(ids) {
  const l = [...new Set(ids.filter((x) => x != null).map(Number))];
  return new Map(l.length ? q.all(`SELECT id, role, department_id FROM users WHERE id IN (${l.map(() => '?').join(',')})`, ...l).map((u) => [u.id, u]) : []);
}
// C11 (Task A4): who can open the page a notification links to? The last check in notify(), so a mistake in a route can never tell
// someone about another department's item or hand them a link that leads nowhere. A department page needs that department (or the
// coordinator and CEO); a project page the project's department (canOpenLink, Task 22); a content page Marketing and a project of the
// content feed; Finance needs Accounting; Overview, Activity and Sign-ins the Overview; Setup the coordinator or CEO. '#/', '#/documents'
// (C10: each person's own Papers, as '#/papers' is) and an empty link open for everyone. Fix round M1: everything about the link is read once per call; the returned test (u) => boolean
// then costs nothing per recipient.
function linkGate(link) {
  const m = /^#\/([a-z]+)(?:\/(\d+))?/.exec(String(link || '')); if (!m) return () => true;
  const view = m[1], num = m[2] == null ? null : Number(m[2]);
  if (view === 'project' || view === 'mkt') {
    if (!LINK_PROJECT.test(String(link))) return () => true; // the same reading as canOpenLink
    const p = q.get(`SELECT department_id FROM projects WHERE id=?`, num); if (!p) return () => true; // a project that is gone: the app's own "not found"
    if (view === 'project') return (u) => canAccessDept(u, p.department_id);
    const mk = mktDeptIds(), feed = inFeed(p.department_id); // the same test as canMkt + mktProject
    return (u) => isOversight(u) || (mk.includes(u.department_id) && feed);
  }
  if (view === 'dept') return (u) => num != null && canAccessDept(u, num);
  if (view === 'finance') { const acc = accDeptIds(); return (u) => isOversight(u) || acc.includes(u.department_id); } // canAcc
  if (view === 'inventory') { const ids = inventoryDeptIds(); return (u) => isOversight(u) || ids.includes(u.department_id); }
  if (view === 'overview' || view === 'activity' || view === 'logins') { const ceo = getSet('ceo_overview', '0') === '1'; return (u) => u.role === 'admin' || (u.role === 'ceo' && ceo); } // seesOverview
  if (view === 'setup') return (u) => isOversight(u);
  return () => true;
}
// R3 (fix round 1): who may answer a request (accept, decline, done): the coordinator and CEO, the tagged person, the receiving
// department's lead(s) and, in a receiving department with no lead, its active members. I1: who may resolve or reopen a problem: the
// coordinator and CEO, the reporter, and the lead(s) of the problem's department or of the department it was escalated to (in either one
// with no lead, its active members). The routes and the can_handle / can_resolve flags sent to the app use these, so the buttons always
// match the answer. cache (optional, a Map): one "has a lead?" query per department for a whole list.
const noLead = (d, cache) => { if (d == null) return false; if (cache && cache.has(d)) return cache.get(d); const v = leadIds(d).length === 0; if (cache) cache.set(d, v); return v; };
const canHandleRequest = (u, r, cache) => isOversight(u) || u.id === r.tagged_user_id
  || (u.department_id != null && u.department_id === r.to_department_id && (u.role === 'lead' || noLead(u.department_id, cache)));
const canResolveProblem = (u, e, cache) => isOversight(u) || u.id === e.created_by
  || (u.department_id != null && (u.department_id === e.department_id || u.department_id === e.escalated_to_department_id) && (u.role === 'lead' || noLead(u.department_id, cache)));
const problemRows = (u, rows) => { const cache = new Map(); return withSeen(u, 'problem', rows.map((e) => ({ ...e, can_resolve: canResolveProblem(u, e, cache) })), problemSeen); };
// Who gets a new item as major: the people who must act on it, or (nobody there: the department has no active people, or the only one is
// the person who acted) the coordinator and CEO.
const actors = (ids, exceptUserId) => { const l = ids.filter((id) => id != null && id !== exceptUserId); return l.length ? l : oversightIds(); };
// C4/C7: the people who must answer a request: the receiving department's lead(s) (ruling R2: with no lead, its active members) and the tagged
// person. The tagged person counts only while they can still open the request: active, and in the receiving department or the coordinator/CEO
// (C11; A3 fix M2). The one place that decides it for a new request, a reopened one and the 12 h reminder. fallback false: no coordinator/CEO
// stand-in (the answers to a request are told to the people on its receiving side, not to someone answering in their place).
const requestActors = (r, exceptUserId, fallback = true) => {
  const tagged = r.tagged_user_id ? q.all(`SELECT id, role, email FROM users WHERE id=? AND active=1 AND (department_id=? OR role IN ('admin','ceo'))`, r.tagged_user_id, r.to_department_id) : [];
  const ids = [...deptHeads(r.to_department_id), canSignInIds(tagged)[0] ?? null]; // F25: a tagged person who cannot sign in is not counted
  return fallback ? actors(ids, exceptUserId) : ids.filter((id) => id != null && id !== exceptUserId);
};
// C7 (Task A4): one notification per batch, not one per file. When the same person adds another file of the same kind to the same place
// within 10 minutes, each recipient's notification about the first file of the batch, while still unread, is updated to say how many there
// are now ("Nour uploaded 3 papers") instead of a new row arriving; nothing new is emailed. Once read (or after 10 minutes) the next file
// starts a new notification. The row names the first file of its batch (entity 'file' or 'media'), so the count comes from the records.
// batch: { table: 'files' | 'mkt_media', etype: 'file' | 'media', id: the new row, same: SQL on alias x matching the same kind and place,
// params: its values, many: (n) => the title for n files }.
const BATCH_MS = 10 * 60e3;
function notifyBatch(userIds, type, title, body, link, actorId, batch) {
  const since = new Date(Date.now() - BATCH_MS).toISOString(), fresh = [];
  for (const uid of new Set(userIds)) {
    if (uid == null || uid === actorId) continue;
    const row = q.get(`SELECT n.id, n.entity_id FROM notifications n JOIN ${batch.table} x ON x.id=n.entity_id WHERE n.user_id=? AND n.type=? AND n.link=? AND n.entity_type=?
      AND n.read=0 AND n.created_at>=? AND x.uploaded_by=? AND ${batch.same} ORDER BY n.id DESC LIMIT 1`, uid, type, link, batch.etype, since, actorId, ...batch.params);
    if (!row) { fresh.push(uid); continue; }
    const n = q.get(`SELECT COUNT(*) n FROM ${batch.table} x WHERE x.id>=? AND x.uploaded_by=? AND ${batch.same}`, row.entity_id, actorId, ...batch.params).n;
    q.run(`UPDATE notifications SET title=?, body=? WHERE id=?`, batch.many(n), body, row.id);
  }
  if (fresh.length) notify(fresh, type, title, body, link, actorId, { entity: [batch.etype, batch.id] });
}
// Controller ruling R1: once an item is dealt with (a request accepted, declined or done, a problem resolved, a submission verified,
// returned or removed), its urgent alerts are read for everyone. A route that also sends a new urgent alert for the same item (a return)
// calls this first. Only the unread major rows of that one item change; nothing is deleted. Task A3's reminder uses it too.
const clearMajor = (type, id) => q.run(`UPDATE notifications SET read=1, read_at=? WHERE major=1 AND read=0 AND entity_type=? AND entity_id=?`, now(), type, id);
function log(user, action, o = {}) {
  q.run(`INSERT INTO activity (user_id,action,entity_type,entity_id,department_id,project_id,detail,created_at) VALUES (?,?,?,?,?,?,?,?)`,
    user ? user.id : null, action, o.entity_type || '', o.entity_id ?? null, o.department_id ?? null, o.project_id ?? null, o.detail || '', now());
}
const dept = (id) => q.get(`SELECT * FROM departments WHERE id=?`, id);
const activeDept = (id) => q.get(`SELECT * FROM departments WHERE id=? AND active=1`, id);
const deptName = (id) => (dept(id) || {}).name || 'Unknown';
const project = (id) => q.get(`SELECT * FROM projects WHERE id=?`, id) || notFound('Project not found.');
// A6: an archived project accepts no new work. Reading, removing own work and restoring stay on project().
const assertLive = (p) => { if (p.archived) throw new HttpError(409, 'This project is archived. Ask the coordinator to restore it first.'); return p; };
const liveProject = (id) => assertLive(project(id));
const publicUser = (u) => u && ({ id: u.id, name: u.name, email: u.email, role: u.role, department_id: u.department_id, active: u.active, must_change_password: u.must_change_password, email_notify: u.email_notify, phone: u.phone || '', sound_alerts: u.sound_alerts === 0 ? 0 : 1, bg_motion: u.bg_motion === 0 ? 0 : 1 }); // sound_alerts and bg_motion: NULL means on

// ---------------------------------------------------------------- migrations (safe on every start)
const hasCol = (t, c) => q.all(`PRAGMA table_info(${t})`).some((r) => r.name === c);
const addCol = (t, c, def) => { if (!hasCol(t, c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
addCol('departments', 'modules', "TEXT NOT NULL DEFAULT ''");
addCol('departments', 'active', 'INTEGER NOT NULL DEFAULT 1');
addCol('users', 'email_notify', 'INTEGER NOT NULL DEFAULT 1');
addCol('users', 'phone', 'TEXT'); // 1.2: shown on the Team tab beside the work email
addCol('sessions', 'created_at', 'TEXT'); addCol('sessions', 'ip', "TEXT NOT NULL DEFAULT ''"); addCol('sessions', 'device', "TEXT NOT NULL DEFAULT ''"); addCol('sessions', 'last_seen', 'TEXT');
// A13: who accepted a request is kept apart from who finished it (resolved_* now means done or declined only).
addCol('requests', 'accepted_by', 'INTEGER REFERENCES users(id)'); addCol('requests', 'accepted_at', 'TEXT');
addCol('submissions', 'signature_source', 'TEXT'); // 1.2: 'stored' = confirmed with the signature given when signing onto the project; NULL = drawn on the submission
addCol('requests', 'done_file_id', 'INTEGER REFERENCES files(id) ON DELETE SET NULL'); // 1.2: the optional file a request was finished with
// Acceptance round 1, C7: major (urgent) notifications. major = 1 or NULL (normal); entity_type/entity_id name the request, problem or
// submission the row is about, so opening that item marks it read. users.sound_alerts: NULL (on) or 0/1, "Sound for urgent alerts" in My account.
addCol('notifications', 'major', 'INTEGER'); addCol('notifications', 'entity_type', 'TEXT'); addCol('notifications', 'entity_id', 'INTEGER');
addCol('users', 'sound_alerts', 'INTEGER');
// Acceptance round 1, C6: users.bg_motion = NULL (on) or 0/1, "Background animation" in My account (off: the background stays a still picture).
addCol('users', 'bg_motion', 'INTEGER');
// Acceptance round 1, C1: signature_name = the name typed to sign (NULL for drawn 1.1 and demo signatures). The PNG stays in `signature`.
addCol('project_members', 'signature_name', 'TEXT'); addCol('submissions', 'signature_name', 'TEXT');
// signature_name_at = the signed_at the typed name was given with. 1.1 (after a rollback) re-signs without knowing these columns: it changes
// signed_at and leaves the old name, so the name counts only while signature_name_at = signed_at (fix round 1, M2).
addCol('project_members', 'signature_name_at', 'TEXT');
// Acceptance round 1, C4: notifications.read_at = when the row was marked read (the hourly sweep deletes rows read more than 24 h ago);
// requests.reminded_at = when the 12 h urgent reminder went out in the request's current open period; requests.reopened_at = when the
// coordinator or CEO last reopened it (a new 12 h clock). All NULL by default; 1.1 never reads or writes them.
addCol('notifications', 'read_at', 'TEXT'); addCol('requests', 'reminded_at', 'TEXT'); addCol('requests', 'reopened_at', 'TEXT');
// Every start: rows read before 1.2.0 (or by 1.1 after a rollback) have no read_at; they age from now instead of never.
q.run(`UPDATE notifications SET read_at=? WHERE read_at IS NULL AND read=1`, now());
// Acceptance round 1, C8 "Seen by": who opened a request, problem, submission or file (paper or document) and when they first did. One row per
// item and person (the primary key); INSERT OR IGNORE keeps only the first open. A new table that 1.1 never reads.
db.exec(`CREATE TABLE IF NOT EXISTS item_views (entity_type TEXT, entity_id INTEGER, user_id INTEGER, first_at TEXT, PRIMARY KEY(entity_type, entity_id, user_id))`);
addCol('projects', 'job_type', 'TEXT'); // 1.2 decision 16: 'clinic' | 'lab'; NULL (every project made before 1.2) means clinic, so no backfill is needed
db.exec(`UPDATE requests SET accepted_by=resolved_by, accepted_at=resolved_at WHERE status='accepted' AND accepted_by IS NULL AND resolved_by IS NOT NULL`); // cheap and index-free: runs on every start, only empty values are filled
db.exec(`
CREATE INDEX IF NOT EXISTS idx_activity_entity ON activity(entity_type, entity_id, action);
CREATE INDEX IF NOT EXISTS idx_activity_project ON activity(project_id, created_at); -- 1.2: the Finance board's "latest activity per project" (plain index; 1.1 ignores it)

CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, email TEXT NOT NULL,
  event TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', device TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_logins_time ON logins(created_at);
CREATE TABLE IF NOT EXISTS logs (id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id), kind TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
`);
addCol('logs', 'edited_at', 'TEXT'); addCol('logs', 'edited_by', 'INTEGER REFERENCES users(id)'); // 1.2: Calls & visits can be edited; both stay NULL for an entry nobody changed (1.1 ignores them)
// Site 1.3 subset (Installation 1.6 Task 1; Site spec 17.2): stage templates, and on levels the template line a stage came from and the
// moment it reached 100%. New tables 1.2 never reads; both columns nullable, so 1.2 keeps working on this database (rollback R1).
db.exec(`
CREATE TABLE IF NOT EXISTS stage_templates (id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS stage_template_items (id INTEGER PRIMARY KEY, template_id INTEGER NOT NULL REFERENCES stage_templates(id) ON DELETE CASCADE,
  name TEXT NOT NULL, days INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
`);
addCol('levels', 'template_item_id', 'INTEGER REFERENCES stage_template_items(id) ON DELETE SET NULL');
addCol('levels', 'completed_at', 'TEXT');
// Every start (Site spec 17.3 step 7): a stage at 100% without completed_at (1.2 edits made during a rollback window) takes its last update time.
db.exec(`UPDATE levels SET completed_at=updated_at WHERE progress>=100 AND completed_at IS NULL`);
const getSet = (k, d = '') => { const r = q.get(`SELECT value FROM settings WHERE key=?`, k); return r ? r.value : d; };
const putSet = (k, v) => q.run(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, k, String(v));
// Who accepted a request that is already done or declined, recovered from the activity log on every start (rows written by 1.1 during a rollback).
// Only empty values are filled, from the latest 'request_accepted'; and not when the request was reopened ('request_open') after that acceptance,
// because a reopen clears accepted_by on purpose. "After" compares created_at, then id. The index idx_activity_entity keeps each lookup short.
for (const r of q.all(`SELECT id FROM requests WHERE status IN ('done','declined') AND accepted_by IS NULL`)) {
  const a = q.get(`SELECT id, user_id, created_at FROM activity WHERE action='request_accepted' AND entity_type='request' AND entity_id=? AND user_id IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 1`, r.id);
  if (!a) continue;
  if (q.get(`SELECT id FROM activity WHERE action='request_open' AND entity_type='request' AND entity_id=? AND (created_at>? OR (created_at=? AND id>?)) LIMIT 1`, r.id, a.created_at, a.created_at, a.id)) continue;
  q.run(`UPDATE requests SET accepted_by=?, accepted_at=? WHERE id=? AND accepted_by IS NULL`, a.user_id, a.created_at, r.id);
}

// ---------------------------------------------------------------- departments and the tools each one gets
// Installation 1.6 (spec 3.6, 14.3): Jobs, Clinics & devices and Service calls. Registered here and in the app's MODULE_INFO in the same commit
// (a Setup save keeps only keys in both lists); switched on for no department (R-5) until the coordinator does it in Setup.
const ALL_MODULES = ['projects', 'tasks', 'tasks_board', 'levels', 'papers', 'requests', 'problems', 'log', 'documents', 'team', 'accounting', 'marketing', 'shots', 'sales_crm', 'inst_jobs', 'eng_devices', 'inst_register', 'inst_intake', 'inventory'];
const DEFAULT_MODULES = 'projects,tasks,tasks_board,papers,requests,problems,documents,team';
const DEPTS = [
  ['design', 'Design', '#D4AD78', 'projects,tasks,tasks_board,papers,requests,problems,documents,team,shots'],
  ['site', 'Site Engineers', '#E0C36A', 'projects,tasks,tasks_board,levels,papers,requests,problems,documents,team,shots'],
  ['installation', 'Installation Engineers', '#C98A6A', 'projects,tasks,tasks_board,levels,papers,requests,problems,documents,team,shots'],
  ['marketing', 'Marketing', '#C97FA8', 'projects,tasks,tasks_board,requests,problems,documents,team,marketing'],
  ['sales', 'Sales', '#7FBF8F', 'projects,tasks,tasks_board,papers,requests,problems,documents,team'],
  ['accounting', 'Finance', '#9AA0C9', 'projects,tasks,tasks_board,papers,requests,problems,documents,team,accounting'],
  ['reception', 'Admin & Reception', '#8FB3C9', 'log,papers,requests,documents,team'],
  ['inventory', 'Inventory', '#85B5A5', 'inventory,team'],
];
const deptUsage = (id) => q.get(`SELECT (SELECT COUNT(*) FROM users WHERE department_id=?) + (SELECT COUNT(*) FROM projects WHERE department_id=?)
  + (SELECT COUNT(*) FROM requests WHERE from_department_id=? OR to_department_id=?) + (SELECT COUNT(*) FROM escalations WHERE department_id=? OR escalated_to_department_id=?)
  + (SELECT COUNT(*) FROM files WHERE department_id=?) + (SELECT COUNT(*) FROM logs WHERE department_id=?)
  ${q.get(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='mkt_shots'`) ? `+ (SELECT COUNT(*) FROM mkt_shots WHERE assigned_department_id=${Number(id)})` : ''}
  ${q.get(`SELECT 1 FROM sqlite_master WHERE type='table' AND name='inst_jobs'`) ? `+ (SELECT COUNT(*) FROM inst_jobs WHERE from_department_id=${Number(id)})` : ''}
  + (SELECT COUNT(*) FROM settings WHERE key='inst_order_department' AND value='${Number(id)}')
  + (SELECT COUNT(*) FROM settings WHERE key='inst_visit_departments' AND ','||value||',' LIKE '%,${Number(id)},%') AS n`, id, id, id, id, id, id, id, id).n; // Installation calls and settings too (the settings that name a department: Setup says where, see deptSettingsUse) (spec 11.3 change 7): such a department is hidden, never deleted. The table is checked on each call because the first call is made before the Installation section creates it.
if (!q.get(`SELECT id FROM departments LIMIT 1`)) {
  DEPTS.forEach(([key, name, color, mods], i) => q.run(`INSERT INTO departments (key,name,color,sort,modules) VALUES (?,?,?,?,?)`, key, name, color, i, mods));
  const design = q.get(`SELECT id FROM departments WHERE key='design'`).id;
  ['2D Layout', '3D Model', 'Mood Board', 'MEP Submission'].forEach((n, i) => q.run(`INSERT INTO task_templates (department_id,name,sort) VALUES (?,?,?)`, design, n, i));
  putSet('depts_v2', '1');
}
if (!getSet('acc_module_v1')) {
  // One-time fix: departments configured before the Accounting tool existed never got it auto-enabled.
  const acctDept = q.get(`SELECT * FROM departments WHERE key='accounting'`);
  if (acctDept && !(acctDept.modules || '').split(',').includes('accounting')) {
    q.run(`UPDATE departments SET modules=? WHERE id=?`, (acctDept.modules ? acctDept.modules + ',' : '') + 'accounting', acctDept.id);
  }
  putSet('acc_module_v1', '1');
}
if (!getSet('mkt_module_v1')) {
  // One-time: give existing departments the new marketing tools (additive; never removes anything you switched on or off).
  const addMod = (key, mod) => { const d = q.get(`SELECT * FROM departments WHERE key=?`, key); if (d && !(d.modules || '').split(',').includes(mod)) q.run(`UPDATE departments SET modules=? WHERE id=?`, (d.modules ? d.modules + ',' : '') + mod, d.id); };
  addMod('marketing', 'marketing'); ['design', 'site', 'installation'].forEach((k) => addMod(k, 'shots'));
  putSet('mkt_module_v1', '1');
}
if (!getSet('depts_v2')) {
  // Upgrade an older install: remove Devices, Production and Logistics (hidden instead if they already hold data),
  // rename Site and Installation, add Admin & Reception, and give every department its default tools.
  for (const k of ['devices', 'production', 'logistics']) {
    const d = q.get(`SELECT * FROM departments WHERE key=?`, k); if (!d) continue;
    if (deptUsage(d.id)) q.run(`UPDATE departments SET active=0 WHERE id=?`, d.id);
    else { q.run(`DELETE FROM task_templates WHERE department_id=?`, d.id); q.run(`DELETE FROM departments WHERE id=?`, d.id); }
  }
  DEPTS.forEach(([key, name, color, mods], i) => {
    const d = q.get(`SELECT * FROM departments WHERE key=?`, key);
    if (!d) q.run(`INSERT INTO departments (key,name,color,sort,modules) VALUES (?,?,?,?,?)`, key, name, color, i, mods);
    else q.run(`UPDATE departments SET name=?, sort=?, modules=CASE WHEN modules='' THEN ? ELSE modules END WHERE id=?`,
      (d.name === 'Site' || d.name === 'Installation') ? name : d.name, i, mods, d.id);
  });
  q.run(`UPDATE departments SET modules=? WHERE modules=''`, DEFAULT_MODULES);
  putSet('depts_v2', '1');
}

if (!getSet('finance_inventory_departments_v1')) tx(() => {
  // Keep the accounting department ID and module key so people, permissions and existing links stay attached.
  for (const [key, name, color, modules] of DEPTS.filter(([key]) => key === 'accounting' || key === 'inventory')) {
    q.run(`INSERT INTO departments (key,name,color,sort,modules)
      SELECT ?,?,?,COALESCE(MAX(sort),0)+1,? FROM departments WHERE true
      ON CONFLICT(key) DO UPDATE SET name=excluded.name, active=1,
        modules=CASE WHEN (','||departments.modules||',') LIKE '%,'||excluded.key||',%' THEN departments.modules
          WHEN departments.modules='' THEN excluded.modules ELSE departments.modules||','||excluded.key END`, key, name, color, modules);
  }
  putSet('finance_inventory_departments_v1', '1');
});

// C4 (A3 fix I2): the hourly sweep deletes notifications only on a database that has nothing from before 1.2 left to protect: either the
// backup-gated one-time clean-up has run (its flag, below), or this start created the database file (DB_IS_NEW; the marker is written with
// the first account and by the demo seed, never on a database that existed before). A database upgraded from 1.1 has neither until the
// owner's verified backup lets the one-time clean-up run.
const FRESH_DB_FLAG = 'created_by_1_2';
if (!q.get(`SELECT id FROM users LIMIT 1`)) {
  if (DB_IS_NEW && !getSet(FRESH_DB_FLAG)) putSet(FRESH_DB_FLAG, `${now()} · a new database, nothing from before 1.2`);
  q.run(`INSERT INTO users (name,email,password,role,department_id,must_change_password,created_at) VALUES (?,?,?,?,?,?,?)`,
    'Coordinator', 'admin@dentflow.local', hashPassword('admin1234'), 'admin', null, 1, now());
  console.log('\n  First run: an admin account was created.');
  console.log('  Email:     admin@dentflow.local');
  console.log('  Password:  admin1234   (you will be asked to change it)\n');
}
// Once there are people in the database, leave a note in the data folder. From then on, a folder with this note but no database
// (or an empty one) is refused by dataGuard() instead of being quietly replaced by a new empty system.
if (!fs.existsSync(DATA_NOTE) && q.get(`SELECT id FROM users LIMIT 1`)) {
  try {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    fs.writeFileSync(DATA_NOTE, `This folder holds the Roots data. Do not delete.\nFirst seen: ${day}\n`, { flag: 'wx' });
  } catch (e) { if (e.code !== 'EEXIST') console.error('  Could not write dentflow-data.txt:', e.message); }
}

// ---------------------------------------------------------------- demo data (optional: node server.js --demo)
if (DEMO && !getSet('email_domains')) putSet('email_domains', `${DEFAULT_EMAIL_DOMAIN},dentflow.local`); // the sample accounts are @dentflow.local (C5); runs on every demo start, a saved list is never replaced
if (DEMO && !q.get(`SELECT id FROM projects LIMIT 1`)) {
  if (DB_IS_NEW && !getSet(FRESH_DB_FLAG)) putSet(FRESH_DB_FLAG, `${now()} · demo data`); // C4: demo data is made here, so the sweep may tidy it from the start
  const d = Object.fromEntries(q.all(`SELECT key,id FROM departments`).map(r => [r.key, r.id]));
  const mk = (name, email, role, dep) => q.run(`INSERT INTO users (name,email,password,role,department_id,created_at) VALUES (?,?,?,?,?,?)`,
    name, email, hashPassword('demo1234'), role, dep, now()).lastInsertRowid;
  const ceo = mk('Chief Executive', 'ceo@dentflow.local', 'ceo', null);
  const dLead = mk('Taher (Design lead)', 'design.lead@dentflow.local', 'lead', d.design);
  const dMem = mk('Nour (Designer)', 'designer@dentflow.local', 'member', d.design);
  const sLead = mk('Karim (Site lead)', 'site.lead@dentflow.local', 'lead', d.site);
  const sMem = mk('Omar (Site engineer)', 'site.engineer@dentflow.local', 'member', d.site);
  mk('Mona (Installation lead)', 'installation@dentflow.local', 'lead', d.installation);
  mk('Hana (Sales)', 'sales@dentflow.local', 'member', d.sales);
  mk('Salma (Marketing)', 'marketing@dentflow.local', 'member', d.marketing);
  mk('Youssef (Accounting)', 'accounting@dentflow.local', 'member', d.accounting);
  const rec = mk('Rania (Reception)', 'reception@dentflow.local', 'member', d.reception);
  const admin = q.get(`SELECT id FROM users WHERE role='admin'`).id;
  const p = (name, doctor, details, dep, phase) => q.run(`INSERT INTO projects (name,doctor,details,department_id,phase,created_by,created_at) VALUES (?,?,?,?,?,?,?)`,
    name, doctor, details, dep, phase, admin, now()).lastInsertRowid;
  const p1 = p('Smile Clinic #204', 'Dr. Ahmed Hassan', 'Full upper arch, zirconia bridge.', d.design, 'in_progress');
  p('Implant Bridge #118', 'Dr. Sara Mostafa', 'Four-unit implant bridge, lower left.', d.design, 'delivered');
  p('Full Arch Restoration #077', 'Dr. Omar Khaled', 'Screw-retained, titanium bar.', d.design, 'review');
  p('Capital Dental — Chairs & Imaging', 'Dr. Yara Fathy', 'Four chairs, compressor, suction and OPG.', d.installation, 'brief');
  const p5 = p('Nile Dental Center — Fit-out', 'Dr. Mona Adel', 'Two-floor clinic fit-out, six chairs.', d.site, 'in_progress');
  ['Demolition', 'MEP rough-in', 'Chair installation', 'Finishing'].forEach((n, i) => q.run(
    `INSERT INTO levels (project_id,name,progress,start_date,end_date,sort,updated_at,completed_at) VALUES (?,?,?,?,?,?,?,?)`,
    p5, n, [100, 60, 15, 0][i], `2026-${String(8 + Math.floor(i / 2)).padStart(2, '0')}-0${1 + (i % 2) * 5}`, `2026-${String(9 + Math.floor(i / 2)).padStart(2, '0')}-2${i}`, i,
    ...(i === 0 ? Array(2).fill(now()) : [null, null]))); // Task 1 review M9: the finished stage carries the moment it was done
  const sig = 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="90"><path d="M20 60 C 40 10, 70 10, 80 55 S 120 20, 150 55 S 200 30, 220 60" fill="none" stroke="#D4AF37" stroke-width="3" stroke-linecap="round"/></svg>`).toString('base64');
  q.run(`INSERT INTO project_members (project_id,user_id,signature,signed_at) VALUES (?,?,?,?)`, p1, dMem, sig, now());
  const t = Object.fromEntries(q.all(`SELECT name,id FROM task_templates WHERE department_id=?`, d.design).map(r => [r.name, r.id]));
  q.run(`INSERT INTO submissions (project_id,template_id,name,details,signature,status,submitted_by,submitted_at,verified_by,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    p1, t['2D Layout'], '2D Layout', 'Layout v3 with revised chair spacing.', sig, 'verified', dMem, now(), dLead, now());
  q.run(`INSERT INTO submissions (project_id,template_id,name,details,signature,status,submitted_by,submitted_at) VALUES (?,?,?,?,?,?,?,?)`,
    p1, t['3D Model'], '3D Model', 'Model exported from exocad.', sig, 'submitted', dMem, now());
  q.run(`INSERT INTO requests (from_department_id,to_department_id,project_id,title,details,tagged_user_id,urgency,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    d.site, d.design, p5, 'Need updated chair layout for floor 2', 'Client moved the reception wall; layout needs revision before MEP.', dLead, 4, sMem, now());
  q.run(`INSERT INTO escalations (department_id,project_id,title,details,urgency,escalated_to_department_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`,
    d.site, p5, 'Compressor delivery delayed 2 weeks', 'Vendor confirmed delay; chair installation will slip.', 4, d.installation, sLead, now());
  q.run(`INSERT INTO logs (department_id,kind,contact,phone,subject,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`,
    d.reception, 'call_in', 'Dr. Mona Adel', '+20 100 000 0000', 'Asked about the floor 2 timeline', 'Passed to the site lead.', rec, now());
  console.log('  Demo data loaded. Demo users all use password: demo1234');
  console.log('  ceo@, design.lead@, designer@, site.lead@, site.engineer@, installation@, marketing@, sales@, accounting@, reception@ (all @dentflow.local)\n');
}

// ---------------------------------------------------------------- one-time notification clean-up (decision 15, spec 17.9)
// The only deliberate once-only step of 1.2. It removes staff's OLD READ notifications, keeps every unread one, and runs only when
// the flag is absent AND the owner has put DATA_DIR/verified-backup-before-1.2.txt there after checking a backup. The flag is stored in
// settings, so it never runs twice on the same data. Rows written after it (read or not) are never touched.
const CLEANUP_FLAG = 'cleanup_read_notifications_v12';
const BACKUP_NOTE = 'verified-backup-before-1.2.txt';
function cleanupReadNotifications() {
  if (q.get(`SELECT value FROM settings WHERE key=?`, CLEANUP_FLAG)) return { ran: false };
  const note = path.join(DATA_DIR, BACKUP_NOTE);
  if (!fs.existsSync(note)) { console.log('  One-time clean-up waiting for the go-live backup'); return { ran: false }; }
  // the removal, the flag and the activity row land together or not at all
  const n = tx(() => {
    const removed = Number(q.run(`DELETE FROM notifications WHERE read=1`).changes);
    putSet(CLEANUP_FLAG, `${now()} · ${removed} removed`);
    log(null, 'settings_changed', { entity_type: 'settings', detail: `one-time clean-up: ${removed} read notifications removed` });
    return removed;
  });
  console.log(`  One-time clean-up: ${n} read notifications removed (unread kept)`);
  // The note has now been used. Renaming it means a note left behind after a restore (R2 puts back a database without the flag)
  // cannot allow a second clean-up: that needs a fresh verified backup, which writes a fresh note. If the rename fails the clean-up
  // still never repeats on this database (the flag is stored), so only say so.
  const d = new Date(), p2 = (x) => String(x).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
  try { fs.renameSync(note, path.join(DATA_DIR, `verified-backup-before-1.2.used-${stamp}.txt`)); }
  catch (e) { console.log(`  One-time clean-up: could not rename ${BACKUP_NOTE} to mark it used (${e.code || e.message}). Rename or remove it by hand; the clean-up will not run again on this database.`); }
  return { ran: true, n };
}
cleanupReadNotifications();

// ---------------------------------------------------------------- http plumbing
// One literal object on purpose: tools/check-assets.js reads it from this source text. Every extension in public/ needs an entry here.
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8' };
// Stage 1 only watches (report-only); Stage 2 turns it into an enforcing Content-Security-Policy once /api/csp-report stays quiet.
const CSP_REPORT_ONLY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report";
function send(res, status, body, headers = {}) {
  const isObj = body !== null && typeof body === 'object' && !Buffer.isBuffer(body);
  const data = isObj ? JSON.stringify(body) : body;
  res.writeHead(status, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}
function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new HttpError(413, 'Request too large.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const raw = await readBody(req);
  if (!raw.length) return {};
  let v; try { v = JSON.parse(raw.toString('utf8')); } catch { bad('Invalid JSON body.'); }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) bad('Request body must be a JSON object.');
  return v;
}
// PUBLIC_ORIGIN (17.19): a comma-separated list of the addresses DentFlow is opened at. Unset on the laptop: the Host comparison below.
const PUBLIC_ORIGINS = String(process.env.PUBLIC_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
  try { const u = new URL(s); if (u.protocol === 'http:' || u.protocol === 'https:') return u.origin.toLowerCase(); } catch { /* reported below */ }
  console.error(`  PUBLIC_ORIGIN: "${s}" is not a web address (like https://dentflow.example.com) and is ignored.`); return null;
}).filter(Boolean);
const PUBLIC_ORIGIN_SET = String(process.env.PUBLIC_ORIGIN || '').trim() !== '';
// May this write go ahead? Two checks, both only about requests that come from another website:
// - Fetch Metadata (always on): a browser that says Sec-Fetch-Site other than same-origin (or none: the person's own action) is refused.
//   Tools and tests that send no Sec-Fetch-Site are judged by Origin alone.
// - Origin, when the request has one: in PUBLIC_ORIGIN when that is set; otherwise the same host as the request (X-Forwarded-Host only
//   with TRUST_PROXY=1, never in 'cloudflare' mode).
function sameSiteWrite(req) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') return false;
  if (!req.headers.origin) return true;
  let o = null; try { o = new URL(req.headers.origin); } catch { /* "null" or garbage */ }
  if (!o || !o.host) return false;
  if (PUBLIC_ORIGIN_SET) return PUBLIC_ORIGINS.includes(o.origin.toLowerCase());
  const host = String((TRUST_PROXY && String(req.headers['x-forwarded-host'] || '').split(',')[0].trim()) || req.headers.host || '').toLowerCase();
  return o.host.toLowerCase() === host;
}
// Only DentFlow's own cookie is ever looked at. A cookie that cannot be decoded (any app's) keeps its raw text instead of failing the request.
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0 && p.slice(0, i).trim() === COOKIE) out[COOKIE] = safeDecode(p.slice(i + 1).trim()); });
  return out;
}
function currentUser(req) {
  const token = cookies(req)[COOKIE];
  if (!token) return null;
  const s = q.get(`SELECT * FROM sessions WHERE token=?`, token);
  if (!s) return null;
  if (s.expires_at < now()) { q.run(`DELETE FROM sessions WHERE token=?`, token); return null; }
  const u = q.get(`SELECT * FROM users WHERE id=? AND active=1`, s.user_id);
  // C5: "can't sign in" also means "is signed out": a non-admin outside the company domains (the list was narrowed, or the email was
  // moved) loses the session at the next request. The client treats this 401 like any ended session (the "You were signed out" banner).
  if (u && u.role !== 'admin' && !emailAllowed(u.email)) { q.run(`DELETE FROM sessions WHERE user_id=?`, u.id); return null; }
  if (u && (!s.last_seen || Date.now() - Date.parse(s.last_seen) > 60000)) q.run(`UPDATE sessions SET last_seen=? WHERE token=?`, now(), token);
  return u || null;
}
function setSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  q.run(`INSERT INTO sessions (token,user_id,expires_at,created_at,ip,device,last_seen) VALUES (?,?,?,?,?,?,?)`, token, userId, exp, now(), clientIp(req), deviceOf(req.headers['user-agent']), now());
  const secure = secureCookie(req) ? '; Secure' : ''; // a __Host- cookie is only accepted by browsers when it is Secure
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
function safeName(name) { return String(name || 'file').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 180) || 'file'; }
// Stream a raw upload to disk. Abort/error: the partial file is removed. Over the limit: the 413 is sent first, then the
// connection is closed; resolves null in that case (response already sent), otherwise the byte count.
function saveUpload(ctx, dest, limit, tooBig) {
  return new Promise((resolve, reject) => {
    let n = 0, done = false; const ws = fs.createWriteStream(dest);
    const drop = () => { done = true; ctx.req.unpipe(ws); ws.destroy(); fs.rm(dest, () => {}); };
    ctx.req.on('data', (c) => { n += c.length; if (n > limit && !done) { drop(); ctx.res.on('finish', () => ctx.req.destroy()); send(ctx.res, 413, { error: tooBig }, { Connection: 'close' }); resolve(null); } });
    ctx.req.on('error', () => { if (!done) { drop(); reject(new HttpError(499, 'Upload cancelled.')); } }); // client went away mid-upload
    ctx.req.on('close', () => { if (!done && !ctx.req.complete) { drop(); reject(new HttpError(499, 'Upload cancelled.')); } });
    ws.on('error', (e) => { if (!done) { drop(); reject(e); } });
    ws.on('finish', () => { if (!done) { done = true; resolve(n); } });
    ctx.req.pipe(ws);
  });
}
// An upload's announced size is checked before a single byte is read (17.18): over the limit is a 413 that names the limit, and the
// server then closes the connection (see the dispatcher). An upload in pieces (/api/uploads) is held to the same rule for its announced
// total, and each piece's Content-Length is checked against PIECE the same way.
const declaredSize = (req) => int(req.headers['content-length']);
function assertUploadSize(bytes, limitMB) {
  if (bytes != null && bytes > limitMB * 1048576) throw new HttpError(413, `This file is ${Math.ceil(bytes / 1048576)} MB; the limit is ${limitMB} MB. Export a smaller version and try again.`);
}

const routes = [];
const route = (method, pattern, handler, opts = {}) => routes.push({ method, pattern, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler, opts });

// ---------------------------------------------------------------- branding (company name & logo)
const BRAND_DIR = path.join(DATA_DIR, 'branding'); fs.mkdirSync(BRAND_DIR, { recursive: true });
const setting = (k, d) => { const r = q.get(`SELECT value FROM settings WHERE key=?`, k); return r ? r.value : d; };
const brandFile = (k) => { const f = setting(k + '_file', ''); return f && fs.existsSync(path.join(BRAND_DIR, f)) ? f : ''; };
route('GET', '/api/branding', () => ({ name: setting('company_name', 'MK Roots'), tagline: setting('tagline', 'Medical turnkey projects'),
  logo: brandFile('logo') ? '/api/branding/logo?v=' + encodeURIComponent(brandFile('logo')) : '', test: TEST_COPY }), { public: true });
// 1.2 (decision 11): the sign-in page is fixed artwork, so the sign-in photo is no longer offered, served, uploaded or removed.
// A photo saved by 1.1 stays on disk and in settings, untouched, so 1.1 still finds it after a rollback.
route('GET', '/api/branding/:kind', (ctx) => {
  const k = ctx.params.kind; if (k !== 'logo') notFound();
  const f = brandFile(k); if (!f) notFound();
  const ext = path.extname(f).toLowerCase();
  ctx.res.writeHead(200, { 'Content-Type': MIME[ext] || 'image/png', 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': 'sandbox', ...(ext === '.svg' ? { 'Content-Disposition': 'attachment' } : {}) });
  streamTo(fs.createReadStream(path.join(BRAND_DIR, f)), ctx.res); return null;
}, { public: true });
route('PATCH', '/api/branding', (ctx) => {
  requireAdmin(ctx.user);
  if (ctx.body.name !== undefined) q.run(`INSERT INTO settings (key,value) VALUES ('company_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, str(ctx.body.name, 60) || 'MK Roots');
  if (ctx.body.tagline !== undefined) q.run(`INSERT INTO settings (key,value) VALUES ('tagline',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, str(ctx.body.tagline, 80));
  return { ok: true };
});
route('POST', '/api/branding/:kind', async (ctx) => {
  requireAdmin(ctx.user); const k = ctx.params.kind; if (k !== 'logo') notFound();
  const original = uploadName(ctx.req, 'image.png');
  const ext = path.extname(original).toLowerCase(); if (!['.png', '.jpg', '.jpeg', '.svg', '.webp'].includes(ext)) bad('Use a PNG, JPG, SVG or WEBP image.');
  const name = k + '-' + Date.now() + ext; const dest = path.join(BRAND_DIR, name);
  const size = await saveUpload(ctx, dest, 8e6, 'Image must be under 8 MB.'); if (size === null) return null;
  if (!size) { fs.rm(dest, () => {}); bad('The file is empty.'); }
  const old = brandFile(k); q.run(`INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, k + '_file', name);
  if (old) fs.rm(path.join(BRAND_DIR, old), () => {});
  return { ok: true };
}, { raw: true });
route('DELETE', '/api/branding/:kind', (ctx) => { requireAdmin(ctx.user); const k = ctx.params.kind; if (k !== 'logo') notFound(); const old = brandFile(k); q.run(`DELETE FROM settings WHERE key=?`, k + '_file'); if (old) fs.rm(path.join(BRAND_DIR, old), () => {}); return { ok: true }; });

// ---------------------------------------------------------------- auth & profile
// True when the users row read before a password check is still active and still carries the same password hash.
const sameAccount = (u) => { const cur = q.get(`SELECT active, password FROM users WHERE id=?`, u.id); return !!cur && cur.active === 1 && cur.password === u.password; };
route('POST', '/api/login', async (ctx) => {
  const { email, password } = ctx.body;
  const em = str(email, 200).toLowerCase(); const ip = clientIp(ctx.req), device = deviceOf(ctx.req.headers['user-agent']);
  const since = new Date(Date.now() - 15 * 60000).toISOString();
  const failCount = () => q.get(`SELECT COUNT(*) n FROM logins WHERE email=? AND event='failed' AND created_at>?`, em, since).n;
  // Checks that are still running count as failures-to-be, so N parallel guesses cannot all slip under the limit.
  // From here to inFlightAdd nothing awaits, so the count and the reservation happen as one step.
  if (failCount() + inFlight(loginInFlight, em) >= 8) throw new HttpError(429, 'Too many failed attempts. Wait 15 minutes, or ask the coordinator to reset your password.');
  inFlightAdd(loginInFlight, em);
  let u, ok = false;
  try {
    u = q.get(`SELECT * FROM users WHERE lower(email)=? AND active=1`, em);
    ok = await verifyPasswordAsync(String(password || ''), u ? u.password : DUMMY_HASH) && !!u; // an unknown email still pays for a hash
  } finally { inFlightDrop(loginInFlight, em); }
  // The hash ran on the thread pool, so the account may have changed meanwhile (deactivated, or given a new password by the coordinator).
  // Only the account as it is now counts: still active, and still the very hash that was just checked. Nothing awaits from here on.
  if (ok && !sameAccount(u)) ok = false;
  if (ok) { // C5: the right password is not enough outside the company domains (the coordinator is exempt). Same row read, no await since.
    const cur = q.get(`SELECT role, email FROM users WHERE id=?`, u.id);
    if (cur.role !== 'admin' && !emailAllowed(cur.email)) {
      q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, u.id, em, 'blocked_email', ip, device, now()); // not 'failed': the password was right, and it is not a wrong guess to count
      throw new HttpError(403, emailRule());
    }
  }
  if (!ok) {
    q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, u ? u.id : null, em, 'failed', ip, device, now());
    if (failCount() === 8) notify(overviewIds(), 'security', `Account locked for 15 minutes: 8 failed sign-ins for ${em}`, `${device} · ${ip}`, '#/logins'); // the 8th failure alerts, exactly once
    throw new HttpError(401, 'Email or password is incorrect.');
  }
  setSession(ctx.req, ctx.res, u.id);
  q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, u.id, em, 'login', ip, device, now());
  return { ok: true };
}, { public: true });

route('POST', '/api/logout', (ctx) => {
  const token = cookies(ctx.req)[COOKIE];
  if (token) {
    const s = q.get(`SELECT s.user_id, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=?`, token);
    if (s) q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, s.user_id, s.email, 'logout', clientIp(ctx.req), deviceOf(ctx.req.headers['user-agent']), now());
    q.run(`DELETE FROM sessions WHERE token=?`, token);
  }
  ctx.res.setHeader('Set-Cookie', COOKIE + '=; HttpOnly; Path=/; Max-Age=0' + (secureCookie(ctx.req) ? '; Secure' : '')); // browsers ignore a clear of a Secure (__Host-) cookie that is not Secure itself
  return { ok: true };
}, { public: true });

route('GET', '/api/me', (ctx) => {
  const u = ctx.user;
  const depts = q.all(`SELECT d.*, (SELECT COUNT(*) FROM projects p WHERE p.department_id=d.id AND p.archived=0) AS projects,
      (SELECT COUNT(*) FROM escalations e WHERE (e.department_id=d.id OR e.escalated_to_department_id=d.id) AND e.status='open') AS open_issues,
      (SELECT COUNT(*) FROM submissions s JOIN projects p ON p.id=s.project_id WHERE p.department_id=d.id AND p.archived=0 AND s.status='verified') AS done,
      (SELECT COUNT(*) FROM submissions s JOIN projects p ON p.id=s.project_id WHERE p.department_id=d.id AND p.archived=0 AND s.status='submitted') AS added,
      ${TEAM_COUNT_SQL} AS team_count
    FROM departments d WHERE d.active=1 ORDER BY sort`);
  for (const d of depts) d.modules = (d.modules || DEFAULT_MODULES).split(',').filter(Boolean);
  return {
    user: { ...publicUser(u), sees_overview: seesOverview(u) },
    departments: isOversight(u) ? depts : depts.filter(d => d.id === u.department_id),
    all_departments: depts.map(d => ({ id: d.id, key: d.key, name: d.name, color: d.color, modules: d.modules, ...(isOversight(u) || d.id === u.department_id ? { team_count: d.team_count } : {}) })), // C11: a head-count only for your own department (the coordinator and CEO see all)
    templates: q.all(`SELECT * FROM task_templates ORDER BY department_id, sort, id`),
    unread: q.get(`SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read=0`, u.id).n,
    upload_limit_mb: MAX_UPLOAD_MB, // papers, documents and submissions (the app checks a file's size before sending it)
    media_limit_mb: MAX_MEDIA_MB,
    test: TEST_COPY,
    version: APP_VERSION, // a page left open through an update compares this with its own APP_VERSION (the "New updates" note)
    features: instOn() ? ['inst'] : [], // Installation 1.6: 'inst' while Jobs is on in a department (the app and the offline re-queue read it)
    // Task 13 (fix round 1 M-3): the Levels tab asks for the site-visit tag only where there can be one. Oversight: the departments whose
    // projects carry it; everyone else only whether their own department's do (C11: nothing about other departments)
    ...(isOversight(u) ? { inst_visit_depts: instOn() ? instTagDepts() : [] } : { inst_visit_dept: instOn() && u.department_id != null && instTagDepts().includes(u.department_id) }),
  };
});

route('PATCH', '/api/me', (ctx) => {
  if (ctx.body.email_notify !== undefined) q.run(`UPDATE users SET email_notify=? WHERE id=?`, ctx.body.email_notify ? 1 : 0, ctx.user.id);
  if (ctx.body.phone !== undefined) q.run(`UPDATE users SET phone=? WHERE id=?`, str(ctx.body.phone, 40), ctx.user.id);
  if (ctx.body.sound_alerts !== undefined) q.run(`UPDATE users SET sound_alerts=? WHERE id=?`, ctx.body.sound_alerts ? 1 : 0, ctx.user.id); // C7: "Sound for urgent alerts"
  if (ctx.body.bg_motion !== undefined) q.run(`UPDATE users SET bg_motion=? WHERE id=?`, ctx.body.bg_motion ? 1 : 0, ctx.user.id); // C6: "Background animation"
  return { ok: true };
});
route('POST', '/api/me/password', async (ctx) => {
  const { current, next } = ctx.body; const uid = ctx.user.id;
  const first = !!ctx.user.must_change_password; // a temporary password is being replaced: no current password is asked
  if (!first) {
    // Guessing the current password from a stolen session is limited like sign-in: 5 wrong in 15 minutes (running checks count too).
    const since = new Date(Date.now() - 15 * 60000).toISOString();
    const recent = q.get(`SELECT COUNT(*) n FROM logins WHERE user_id=? AND event='pw_change_failed' AND created_at>?`, uid, since).n;
    if (recent + inFlight(pwInFlight, uid) >= 5) throw new HttpError(429, 'Too many wrong passwords. Wait 15 minutes.');
    inFlightAdd(pwInFlight, uid);
    let ok = false;
    try { ok = await verifyPasswordAsync(String(current || ''), ctx.user.password); } finally { inFlightDrop(pwInFlight, uid); }
    if (!ok) {
      q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, uid, ctx.user.email, 'pw_change_failed', clientIp(ctx.req), deviceOf(ctx.req.headers['user-agent']), now());
      throw new HttpError(400, 'Current password is incorrect.');
    }
  }
  if (String(next || '').length < 8) bad('New password must be at least 8 characters.');
  const hash = await hashPasswordAsync(String(next)); // hashed before any write, so nothing waits in the middle of one
  // Written only if the account still has the hash this request started with and is still active: a reset by the coordinator (or a
  // deactivation) made while the hashes ran is never silently replaced.
  const w = q.run(`UPDATE users SET password=?, must_change_password=0 WHERE id=? AND password=? AND active=1`, hash, uid, ctx.user.password);
  if (w.changes !== 1) {
    const cur = q.get(`SELECT active FROM users WHERE id=?`, uid);
    throw new HttpError(409, cur && cur.active ? 'Your password was changed by someone else just now. Sign in again.' : 'This account has been switched off. Ask the coordinator.');
  }
  if (first) q.run(`UPDATE notifications SET read=1, read_at=COALESCE(read_at, ?) WHERE user_id=?`, now(), uid); // what arrived before the first sign-in is not news
  return { ok: true };
});

// ---------------------------------------------------------------- overview (coordinator & CEO)
function projectRows(where, ...params) {
  return q.all(`SELECT p.*, d.name AS department_name, d.color AS department_color,
      (SELECT COUNT(*) FROM submissions s WHERE s.project_id=p.id AND s.status='submitted') AS added,
      (SELECT COUNT(*) FROM submissions s WHERE s.project_id=p.id AND s.status='verified') AS done,
      (SELECT COUNT(*) FROM submissions s WHERE s.project_id=p.id AND s.status='returned') AS returned,
      (SELECT COUNT(*) FROM task_templates t WHERE t.department_id=p.department_id) AS tpl_total,
      (SELECT COUNT(*) FROM task_templates t WHERE t.department_id=p.department_id
         AND (SELECT s.status FROM submissions s WHERE s.project_id=p.id AND s.template_id=t.id ORDER BY s.submitted_at DESC, s.id DESC LIMIT 1)='verified') AS tpl_verified,
      (SELECT COUNT(*) FROM submissions s WHERE s.project_id=p.id AND s.status='verified'
         AND (s.template_id IS NULL OR s.template_id NOT IN (SELECT t.id FROM task_templates t WHERE t.department_id=p.department_id))) AS extra_verified,
      (SELECT COUNT(*) FROM escalations e WHERE e.project_id=p.id AND e.status='open') AS open_issues,
      (SELECT COUNT(*) FROM project_members m WHERE m.project_id=p.id) AS members,
      (SELECT ROUND(AVG(progress)) FROM levels l WHERE l.project_id=p.id) AS progress,
      (SELECT signature FROM project_members m WHERE m.project_id=p.id ORDER BY m.signed_at, m.id LIMIT 1) AS first_signature,
      -- C1 fix round 1 (I1): who that first signature belongs to, printed under it: the account name, and the typed name when it still belongs
      -- to this signature (signature_name_at = signed_at; a 1.1 re-sign changes signed_at and leaves the old typed name behind)
      (SELECT u.name FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=p.id ORDER BY m.signed_at, m.id LIMIT 1) AS first_signer,
      (SELECT CASE WHEN m.signature_name_at=m.signed_at THEN m.signature_name END FROM project_members m WHERE m.project_id=p.id ORDER BY m.signed_at, m.id LIMIT 1) AS first_signature_name
    FROM projects p JOIN departments d ON d.id=p.department_id WHERE p.archived=0 AND d.active=1 AND (${where}) ORDER BY p.created_at DESC`, ...params);
}
// Can this person open the project a request or problem row names? The app shows the name as plain text when not (spec 7.1, no dead ends).
// Rows with no project are "visible" (there is nothing to hide). Same test as the project drawer itself: canAccessDept.
const withProjectVisible = (u, rows) => { if (isOversight(u)) return rows.map((r) => ({ ...r, project_visible: true })); // the coordinator and CEO open every project: no lookups
  const dep = new Map(); return rows.map((r) => {
  if (!r.project_id) return { ...r, project_visible: true };
  if (!dep.has(r.project_id)) dep.set(r.project_id, (q.get(`SELECT department_id FROM projects WHERE id=?`, r.project_id) || {}).department_id);
  return { ...r, project_visible: canAccessDept(u, dep.get(r.project_id)) }; }); };
// Request rows (17.11): who accepted it, who finished it, and the file it was finished with. done_file is {id, original_name} or null.
const REQ_EXTRA_COLS = ', ab.name AS accepted_by_name, rb.name AS done_by_name, df.id AS df_id, df.original_name AS df_name';
const REQ_EXTRA_JOINS = ' LEFT JOIN users ab ON ab.id=r.accepted_by LEFT JOIN users rb ON rb.id=r.resolved_by LEFT JOIN files df ON df.id=r.done_file_id';
const shapeReq = ({ df_id, df_name, ...r }) => ({ ...r, done_file: df_id ? { id: df_id, original_name: df_name } : null });
// done_file.can_open: whether THIS viewer may download it (the same rule as fileAccess), so the card shows a link only when it will work.
// can_handle (R3): whether THIS viewer may accept, decline or finish it (canHandleRequest), so the app shows the buttons only when they work.
const requestRows = (u, rows) => { const cache = new Map(); return withSeen(u, 'request', withProjectVisible(u, rows.map(shapeReq).map((r) => {
  r = { ...r, can_handle: canHandleRequest(u, r, cache) };
  if (!r.done_file) return r;
  const f = q.get(`SELECT * FROM files WHERE id=?`, r.done_file.id);
  return { ...r, done_file: { ...r.done_file, can_open: !!f && fileAccess(u, f) } };
})), requestSeen); };
route('GET', '/api/overview', (ctx) => {
  if (!seesOverview(ctx.user)) forbid('Only the coordinator can see the overview.');
  const view = (rows) => withProjectVisible(ctx.user, rows);
  return {
    stats: {
      projects: q.get(`SELECT COUNT(*) n FROM projects p JOIN departments d ON d.id=p.department_id WHERE p.archived=0 AND d.active=1`).n,
      added: q.get(`SELECT COUNT(*) n FROM submissions WHERE status='submitted'`).n,
      done: q.get(`SELECT COUNT(*) n FROM submissions WHERE status='verified'`).n,
      open_issues: q.get(`SELECT COUNT(*) n FROM escalations WHERE status='open'`).n,
      open_requests: q.get(`SELECT COUNT(*) n FROM requests WHERE status IN ('open','accepted')`).n,
    },
    projects: projectRows('1=1'),
    escalations: problemRows(ctx.user, view(q.all(`SELECT e.*, d.name AS department_name, p.name AS project_name, u.name AS created_by_name, t.name AS escalated_to_name
      FROM escalations e JOIN departments d ON d.id=e.department_id LEFT JOIN projects p ON p.id=e.project_id
      JOIN users u ON u.id=e.created_by LEFT JOIN departments t ON t.id=e.escalated_to_department_id
      WHERE e.status='open' ORDER BY e.urgency DESC, e.created_at DESC LIMIT 20`))),
    requests: requestRows(ctx.user, q.all(`SELECT r.*, f.name AS from_name, t.name AS to_name, p.name AS project_name, u.name AS created_by_name, g.name AS tagged_name${REQ_EXTRA_COLS}
      FROM requests r JOIN departments f ON f.id=r.from_department_id JOIN departments t ON t.id=r.to_department_id
      LEFT JOIN projects p ON p.id=r.project_id JOIN users u ON u.id=r.created_by LEFT JOIN users g ON g.id=r.tagged_user_id${REQ_EXTRA_JOINS}
      WHERE r.status IN ('open','accepted') ORDER BY r.urgency DESC, r.created_at DESC LIMIT 20`)),
    activity: activityRows('1=1', 12),
    ...(ctx.user.role === 'admin' ? { blocked_accounts: blockedCount() } : {}), // C5: the coordinator is told when people cannot sign in
  };
});

// ---------------------------------------------------------------- department workspace
route('GET', '/api/departments/:id/workspace', (ctx) => {
  const id = int(ctx.params.id); const d = dept(id) || notFound('Department not found.');
  assertDept(ctx.user, id);
  return {
    department: { ...d, modules: deptMods(id), team_count: teamCount(id) },
    shots_open: q.get(`SELECT COUNT(*) n FROM mkt_shots WHERE assigned_department_id=? AND status IN ('open','reshoot')`, id).n,
    mkt_to_review: q.get(`SELECT COUNT(*) n FROM mkt_shots WHERE status='submitted'`).n,
    tasks_open: q.get(`SELECT COUNT(*) n FROM team_tasks WHERE department_id=? AND status IN ('assigned','in_progress','submitted','returned')`, id).n,
    tasks_to_review: q.get(`SELECT COUNT(*) n FROM team_tasks WHERE department_id=? AND status='submitted'`, id).n,
    logs: q.all(`SELECT l.*, u.name AS created_by_name, e.name AS edited_by_name FROM logs l JOIN users u ON u.id=l.created_by LEFT JOIN users e ON e.id=l.edited_by WHERE l.department_id=? ORDER BY l.created_at DESC, l.id DESC LIMIT 300`, id),
    projects: projectRows('p.department_id=?', id),
    // A6 restore: the coordinator and CEO can list this department's archived projects (Show archived) to open and restore one
    ...(isOversight(ctx.user) ? { archived_projects: q.all(`SELECT p.id, p.name, p.doctor, p.phase, d.name AS department_name, d.color AS department_color
      FROM projects p JOIN departments d ON d.id=p.department_id WHERE p.archived=1 AND p.department_id=? ORDER BY p.created_at DESC, p.id DESC`, id) } : {}),
    members: q.all(`SELECT id,name,role,email,COALESCE(phone,'') AS phone FROM users WHERE active=1 AND department_id=? ORDER BY role='lead' DESC, name`, id),
    templates: q.all(`SELECT * FROM task_templates WHERE department_id=? ORDER BY sort, id`, id),
    requests: requestRows(ctx.user, q.all(`SELECT r.*, f.name AS from_name, t.name AS to_name, p.name AS project_name, u.name AS created_by_name, g.name AS tagged_name${REQ_EXTRA_COLS}
      FROM requests r JOIN departments f ON f.id=r.from_department_id JOIN departments t ON t.id=r.to_department_id
      LEFT JOIN projects p ON p.id=r.project_id JOIN users u ON u.id=r.created_by LEFT JOIN users g ON g.id=r.tagged_user_id${REQ_EXTRA_JOINS}
      WHERE r.from_department_id=? OR r.to_department_id=? ORDER BY (r.status IN ('open','accepted')) DESC, r.urgency DESC, r.created_at DESC LIMIT 100`, id, id)),
    escalations: problemRows(ctx.user, withProjectVisible(ctx.user, q.all(`SELECT e.*, d.name AS department_name, p.name AS project_name, u.name AS created_by_name, t.name AS escalated_to_name
      FROM escalations e JOIN departments d ON d.id=e.department_id LEFT JOIN projects p ON p.id=e.project_id
      JOIN users u ON u.id=e.created_by LEFT JOIN departments t ON t.id=e.escalated_to_department_id
      WHERE e.department_id=? OR e.escalated_to_department_id=? ORDER BY (e.status='open') DESC, e.urgency DESC, e.created_at DESC LIMIT 100`, id, id))),
    papers: withSeen(ctx.user, 'file', withProjectVisible(ctx.user, q.all(`SELECT f.*, u.name AS uploaded_by_name, p.name AS project_name FROM files f JOIN users u ON u.id=f.uploaded_by
      LEFT JOIN projects p ON p.id=f.project_id WHERE f.kind='paper' AND f.department_id=? AND ${NOT_INST_LINKED} ORDER BY f.created_at DESC LIMIT ${PAPERS_DEPT_LIMIT}`, id)), fileSeen),
    papers_limit: PAPERS_DEPT_LIMIT, // C10 fix M2: the app says "Showing the newest 200" when the list is full
    documents: (!isOversight(ctx.user) && !deptMods(id).includes('documents')) ? [] : documentRows(ctx.user, id), // A5: the Documents tool applies here too
  };
});
// C10 fix M2: the newest papers a list carries (a department's own, or every department's for the coordinator and CEO); papers_limit in the
// reply lets the app say so when a list is full. Every paper of a project is still on that project's own Papers tab (no limit).
const PAPERS_DEPT_LIMIT = 200, PAPERS_ALL_LIMIT = 500;
// Installation 1.6 (spec 11.3 change 9, 14.5): papers attached to clinics, devices, jobs and imports are left out of these lists in the SQL, before
// the limit, so they never push a department's own papers out; Installation lists them apart (GET /api/inst/papers).
const NOT_INST_LINKED = `f.id NOT IN (SELECT file_id FROM inst_links WHERE unlinked_at IS NULL AND file_id IS NOT NULL)`;
function documentRows(user, deptId) {
  const scope = isOversight(user) && deptId == null ? '1=1' : '(f.department_id IS NULL OR f.department_id=?)';
  const params = isOversight(user) && deptId == null ? [] : [deptId ?? user.department_id];
  return withSeen(user, 'file', q.all(`SELECT f.*, u.name AS uploaded_by_name, d.name AS department_name FROM files f JOIN users u ON u.id=f.uploaded_by
    LEFT JOIN departments d ON d.id=f.department_id WHERE f.kind='document' AND ${scope} ORDER BY f.created_at DESC`, ...params), fileSeen);
}
route('GET', '/api/documents', (ctx) => ({ documents: (!isOversight(ctx.user) && !deptMods(ctx.user.department_id).includes('documents')) ? [] : documentRows(ctx.user, isOversight(ctx.user) ? null : ctx.user.department_id) }));
// C10 (Task A8): Documents and Papers are one place called Papers. This is the company-level Papers page (the coordinator's and CEO's
// menu link): papers (kind 'paper') and documents (kind 'document', department ones and company-wide ones), in the lists its filter
// switches between. The data stays in its own kinds. C11: anyone else gets exactly what their own department's workspace sends (its
// papers; its documents and the company ones while the Documents tool is on), so nothing of another department ever arrives here.
route('GET', '/api/papers', (ctx) => {
  const u = ctx.user, ov = isOversight(u), limit = ov ? PAPERS_ALL_LIMIT : PAPERS_DEPT_LIMIT;
  const papers = !ov && u.department_id == null ? [] : withSeen(u, 'file', withProjectVisible(u, q.all(`SELECT f.*, u.name AS uploaded_by_name, p.name AS project_name, d.name AS department_name
    FROM files f JOIN users u ON u.id=f.uploaded_by LEFT JOIN projects p ON p.id=f.project_id LEFT JOIN departments d ON d.id=f.department_id
    WHERE f.kind='paper' AND ${ov ? '1=1' : 'f.department_id=?'} AND ${NOT_INST_LINKED} ORDER BY f.created_at DESC LIMIT ${limit}`, ...(ov ? [] : [u.department_id]))), fileSeen);
  const documents = (!ov && !deptMods(u.department_id).includes('documents')) ? [] : documentRows(u, ov ? null : u.department_id);
  return { papers, papers_limit: limit, documents };
});

// ---------------------------------------------------------------- projects
route('POST', '/api/projects', (ctx) => {
  const { name, doctor, details, department_id } = ctx.body;
  const did = int(department_id); if (!activeDept(did)) bad('Choose a department.');
  if (!isOversight(ctx.user) && !(ctx.user.role === 'lead' && ctx.user.department_id === did)) forbid('Only the coordinator, CEO or the department lead can create projects.');
  requireModule(ctx.user, did, 'projects'); // A16: leads need the Projects tool; the coordinator and CEO keep their override
  if (!str(name)) bad('Project name is required.');
  // decision 16: a department that feeds Marketing (has Photo requests, is not Marketing) must say Clinic fit-out or Lab / case job; elsewhere the field is ignored
  const jobType = inFeed(did) ? validJobType(ctx.body.job_type) : null;
  const r = q.run(`INSERT INTO projects (name,doctor,details,department_id,created_by,created_at,job_type) VALUES (?,?,?,?,?,?,?)`,
    str(name, 200), str(doctor, 200), str(details), did, ctx.user.id, now(), jobType);
  const pid = r.lastInsertRowid;
  ensureProjectCostCenter(pid);
  mktOnProjectCreated(project(pid), ctx.user);
  instOnProjectCreated(project(pid), ctx.user); // Installation 1.6 (spec 11.3 change 2): the link row, the clinic, "List the devices"
  log(ctx.user, 'project_created', { entity_type: 'project', entity_id: pid, department_id: did, project_id: pid, detail: str(name, 200) });
  notify([...deptUserIds(did), ...oversightIds()], 'project', 'New project: ' + str(name, 200), `${deptName(did)} · ${str(doctor, 200)}`, `#/project/${pid}`, ctx.user.id);
  return { id: pid };
});

route('GET', '/api/projects/:id', (ctx) => {
  const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id);
  return {
    modules: deptMods(p.department_id),
    project: { ...p, department_name: deptName(p.department_id), department_color: dept(p.department_id).color, created_by_name: (q.get(`SELECT name FROM users WHERE id=?`, p.created_by) || {}).name },
    // signature_name: the typed name, only while it still belongs to this signature (C1 fix round 1, M2); the page prints "Signed by" it or u.name
    members: q.all(`SELECT m.id, m.project_id, m.user_id, m.signature, m.signed_at, CASE WHEN m.signature_name_at=m.signed_at THEN m.signature_name END AS signature_name, u.name, u.role
      FROM project_members m JOIN users u ON u.id=m.user_id WHERE m.project_id=? ORDER BY m.signed_at, m.id`, p.id),
    templates: q.all(`SELECT * FROM task_templates WHERE department_id=? ORDER BY sort, id`, p.department_id),
    submissions: withSeen(ctx.user, 'submission', q.all(`SELECT s.*, u.name AS submitted_by_name, v.name AS verified_by_name, f.original_name AS file_name, f.size AS file_size
      FROM submissions s JOIN users u ON u.id=s.submitted_by LEFT JOIN users v ON v.id=s.verified_by LEFT JOIN files f ON f.id=s.file_id
      WHERE s.project_id=? ORDER BY s.submitted_at DESC, s.id DESC`, p.id), (s) => ({ author: s.submitted_by, depts: [p.department_id], since: s.submitted_at })),
    levels: q.all(`SELECT l.*, u.name AS updated_by_name FROM levels l LEFT JOIN users u ON u.id=l.updated_by WHERE l.project_id=? ORDER BY l.sort, l.id`, p.id),
    stage_templates: q.get(`SELECT COUNT(*) n FROM stage_templates WHERE department_id=? AND active=1`, p.department_id).n, // review I-3: Set up stages only when there is one to use
    tasks: taskRows('t.project_id=?', p.id), // 1.3: the project's own tasks and tracked time, on its Tasks tab
    papers: withSeen(ctx.user, 'file', q.all(`SELECT f.*, u.name AS uploaded_by_name FROM files f JOIN users u ON u.id=f.uploaded_by WHERE f.kind='paper' AND f.project_id=? ORDER BY f.created_at DESC`, p.id), fileSeen),
    escalations: problemRows(ctx.user, q.all(`SELECT e.*, u.name AS created_by_name, t.name AS escalated_to_name FROM escalations e JOIN users u ON u.id=e.created_by
      LEFT JOIN departments t ON t.id=e.escalated_to_department_id WHERE e.project_id=? ORDER BY (e.status='open') DESC, e.created_at DESC`, p.id)),
    requests: requestRows(ctx.user, q.all(`SELECT r.*, f.name AS from_name, t.name AS to_name, u.name AS created_by_name, g.name AS tagged_name${REQ_EXTRA_COLS} FROM requests r
      JOIN departments f ON f.id=r.from_department_id JOIN departments t ON t.id=r.to_department_id JOIN users u ON u.id=r.created_by
      LEFT JOIN users g ON g.id=r.tagged_user_id${REQ_EXTRA_JOINS} WHERE r.project_id=? ORDER BY r.created_at DESC`, p.id)),
  };
});

const PHASES = ['brief', 'in_progress', 'review', 'delivered'];
const canChangeDelivered = (u, p) => isOversight(u) || (u.role === 'lead' && u.department_id === p.department_id);
route('PATCH', '/api/projects/:id', (ctx) => {
  let p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id);
  const b = ctx.body; const canEdit = isOversight(ctx.user) || (ctx.user.role === 'lead' && ctx.user.department_id === p.department_id);
  // decision 16: everything this request can refuse is checked here, before the first write, so a refused request changes nothing
  // (a bad phase, a Delivered or archive refusal or an archived project never leaves a switched job type or new shots behind).
  // Outside the content pipeline job_type is ignored, as when creating.
  let newJobType = null;
  if (b.job_type !== undefined) {
    if (!canEdit) forbid('Only the coordinator, CEO or department lead can change the job type.');
    if (inFeed(p.department_id)) {
      newJobType = validJobType(b.job_type);
      if (b.phase !== undefined && !PHASES.includes(b.phase)) bad('Unknown phase.');
      if (b.phase !== undefined && (b.phase === 'delivered' || p.phase === 'delivered') && !canChangeDelivered(ctx.user, p)) forbid('Only the lead, coordinator or CEO can change a Delivered project.');
      if (b.archived !== undefined && !isOversight(ctx.user)) forbid('Only the coordinator or CEO can archive projects.');
      assertLive(p);
    }
  }
  const changed = []; // C7 (Task A4): what this save changed in the project's details, told once at the end
  if (newJobType && (p.job_type || 'clinic') !== newJobType) { // a pre-1.2 project (NULL) already is a clinic: saving "clinic" unchanged writes and logs nothing
    const wasLab = isLab(p); changed.push('job type');
    q.run(`UPDATE projects SET job_type=? WHERE id=?`, newJobType, p.id);
    log(ctx.user, 'project_edited', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: `${p.name}: ${newJobType === 'lab' ? 'Lab / case job' : 'Clinic fit-out'}` });
    p = project(p.id);
    if (wasLab && newJobType === 'clinic') mktStandardPlan(p, ctx.user); // clinic -> lab deletes nothing: requests that exist stay
  }
  if (b.phase !== undefined) {
    if (!PHASES.includes(b.phase)) bad('Unknown phase.');
    // decision 13: Delivered is guarded in both directions (into it and back out of it); 403 comes before the 409 archived check
    if ((b.phase === 'delivered' || p.phase === 'delivered') && !canChangeDelivered(ctx.user, p)) forbid('Only the lead, coordinator or CEO can change a Delivered project.');
    assertLive(p);
    if (b.phase !== p.phase) { // choosing the phase it is already in changes nothing: no update, activity, notifications or Marketing hook
      const wasStarted = projectStarted(p.id); // ruling F20: any move out of brief starts the project, once
      q.run(`UPDATE projects SET phase=? WHERE id=?`, b.phase, p.id);
      log(ctx.user, 'phase_changed', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: `${p.name}: ${p.phase} → ${b.phase}` });
      // C7 (Task A4): the department's lead(s) and the people signed onto it work on it, so they hear it too
      notify([...oversightIds(), ...deptHeads(p.department_id), ...projectMemberIds(p.id)], 'phase', `${p.name} moved to ${b.phase.replace('_', ' ')}`, `by ${ctx.user.name}`, `#/project/${p.id}`, ctx.user.id);
      mktOnPhase(p, b.phase, ctx.user); // addShot() refuses a duplicate title, so leaving and re-entering Delivered never adds a second walkthrough shot
      if (!wasStarted && projectStarted(p.id)) afterProjectStart(project(p.id), ctx.user, 'phase');
    }
  }
  if (b.name !== undefined || b.doctor !== undefined || b.details !== undefined) {
    if (!canEdit) forbid('Only the coordinator, CEO or department lead can edit project details.');
    assertLive(p);
    const nm = str(b.name ?? p.name, 200) || p.name, doc = str(b.doctor ?? p.doctor, 200), det = str(b.details ?? p.details);
    q.run(`UPDATE projects SET name=?, doctor=?, details=? WHERE id=?`, nm, doc, det, p.id);
    q.run(`UPDATE acc_cost_centers SET name=? WHERE project_id=?`, nm + (doc ? ' — ' + doc : ''), p.id); // keep the project's cost center name in step
    log(ctx.user, 'project_edited', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: p.name });
    if (nm !== p.name) changed.push('name'); if (doc !== p.doctor) changed.push('doctor'); if (det !== p.details) changed.push('details');
    p = project(p.id);
  }
  if (changed.length) notify([...oversightIds(), ...deptHeads(p.department_id), ...projectMemberIds(p.id)], 'project', `Project details changed: ${p.name}`,
    `Changed: ${changed.join(', ')} · by ${ctx.user.name}`, `#/project/${p.id}`, ctx.user.id);
  if (b.archived !== undefined) {
    if (!isOversight(ctx.user)) forbid(b.archived ? 'Only the coordinator or CEO can archive projects.' : 'Only the coordinator or CEO can restore projects.');
    q.run(`UPDATE projects SET archived=? WHERE id=?`, b.archived ? 1 : 0, p.id);
    log(ctx.user, b.archived ? 'project_archived' : 'project_restored', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: p.name });
    if (!!b.archived !== !!p.archived) { // C7 (Task A4): it leaves (or comes back to) the department's lists and Marketing's pipeline
      const t = `Project ${b.archived ? 'archived' : 'restored'}: ${p.name}`, by = `by ${ctx.user.name}`;
      notify([...oversightIds(), ...deptUserIds(p.department_id)], 'project', t, by, `#/project/${p.id}`, ctx.user.id);
      if (inFeed(p.department_id)) notify(mktIds(), 'project', t, by, `#/mkt/${p.id}`, ctx.user.id);
    }
  }
  return { ok: true };
});

route('POST', '/api/projects/:id/sign', (ctx) => {
  const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id); assertLive(p);
  const typed = typedName(ctx.body.signature_name, ctx.user); // C1: the typed name first (the message the person can act on)
  const sig = typeof ctx.body.signature === 'string' ? ctx.body.signature : '';
  if (!typedSigOk(sig)) bad('The signature could not be read. Type your name again.');
  const at = now(); // signature_name_at = signed_at: the typed name belongs to this signature (M2)
  q.run(`INSERT INTO project_members (project_id,user_id,signature,signed_at,signature_name,signature_name_at) VALUES (?,?,?,?,?,?) ON CONFLICT(project_id,user_id) DO UPDATE SET signature=excluded.signature, signed_at=excluded.signed_at, signature_name=excluded.signature_name, signature_name_at=excluded.signature_name_at`, p.id, ctx.user.id, sig, at, typed, at);
  log(ctx.user, 'project_signed', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: p.name });
  notify([...oversightIds(), ...deptHeads(p.department_id)], 'signed', `${ctx.user.name} signed onto ${p.name}`, deptName(p.department_id), `#/project/${p.id}`, ctx.user.id);
  return { ok: true };
});
route('DELETE', '/api/projects/:id/sign', (ctx) => {
  const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id);
  const gone = Number(q.run(`DELETE FROM project_members WHERE project_id=? AND user_id=?`, p.id, ctx.user.id).changes);
  log(ctx.user, 'project_unsigned', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: p.name });
  // C7 (Task A4): told to the same people as signing on; nothing to tell when the person was not signed on
  if (gone) notify([...oversightIds(), ...deptHeads(p.department_id)], 'signed', `${ctx.user.name} removed their signature from ${p.name}`, deptName(p.department_id), `#/project/${p.id}`, ctx.user.id);
  return { ok: true };
});

// ---------------------------------------------------------------- submissions (the verified checklist)
route('POST', '/api/projects/:id/submissions', (ctx) => {
  const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id); requireModule(ctx.user, p.department_id, 'tasks'); assertLive(p);
  const b = ctx.body; const tid = int(b.template_id);
  let name = str(b.name, 200);
  if (tid) { const t = q.get(`SELECT * FROM task_templates WHERE id=? AND department_id=?`, tid, p.department_id) || bad('Unknown task.'); name = t.name; }
  if (!name) bad('Give the submission a name.');
  // Sign once per project (decision 12): the signature stored when the person signed onto this project is copied as it is, without validSig
  // (older and demo signatures may be SVG), with its typed name only while that name belongs to it (NULL for those, and after a 1.1 re-sign: M2).
  // A new signature is typed (C1): the name is checked against the account and the image is the page's PNG; it leaves signature_source NULL
  // and never replaces the stored one.
  let sig, sigSource = null, sigName = null;
  if (b.use_project_signature === true) {
    const m = q.get(`SELECT signature, CASE WHEN signature_name_at=signed_at THEN signature_name END AS signature_name FROM project_members WHERE project_id=? AND user_id=?`, p.id, ctx.user.id);
    if (!m || !m.signature) bad('Sign onto this project first, or type your name to sign.');
    sig = m.signature; sigSource = 'stored'; sigName = m.signature_name;
  } else {
    sigName = typedName(b.signature_name, ctx.user);
    sig = typeof b.signature === 'string' ? b.signature : ''; if (!typedSigOk(sig)) bad('The signature could not be read. Type your name again.');
  }
  // A7: only the person's own submission file that is not attached anywhere yet, or already attached to this same project (a resubmission)
  const fid = int(b.file_id); if (fid && !q.get(`SELECT id FROM files WHERE id=? AND uploaded_by=? AND kind='submission' AND (project_id IS NULL OR project_id=?) AND id NOT IN (SELECT done_file_id FROM requests WHERE done_file_id IS NOT NULL) AND id NOT IN (SELECT file_id FROM inst_links WHERE unlinked_at IS NULL AND file_id IS NOT NULL)`, fid, ctx.user.id, p.id)) bad('Attached file not found.'); // a request's done file counts as attached (17.11), and so does a paper attached in Installation (1.6, 11.3 change 6)
  if (tid && q.get(`SELECT id FROM submissions WHERE project_id=? AND template_id=? AND status IN ('submitted','verified')`, p.id, tid)) bad('This task is already submitted or verified. Ask a lead to return it if it needs re-work.');
  const r = q.run(`INSERT INTO submissions (project_id,template_id,name,details,file_id,signature,signature_source,signature_name,submitted_by,submitted_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    p.id, tid || null, name, str(b.details), fid || null, sig, sigSource, sigName, ctx.user.id, now());
  if (fid) q.run(`UPDATE files SET project_id=?, department_id=? WHERE id=?`, p.id, p.department_id, fid);
  log(ctx.user, 'submission_added', { entity_type: 'submission', entity_id: r.lastInsertRowid, department_id: p.department_id, project_id: p.id, detail: `${name} — ${p.name}${sigSource ? ' (confirmed with stored signature)' : ''}` });
  // C7: urgent for the lead(s) who verify it. Ruling R4: verifying stays with leads, the coordinator and the CEO, so with no lead (or the only
  // lead sent it) it is urgent for the coordinator and CEO, and the department's members are not told (they could not act on it).
  notify([...oversightIds(), ...leadIds(p.department_id)], 'submission', `${name} submitted on ${p.name}`, `by ${ctx.user.name} · awaiting verification`, `#/project/${p.id}/tasks`, ctx.user.id,
    { major: actors(leadIds(p.department_id), ctx.user.id), entity: ['submission', Number(r.lastInsertRowid)] });
  return { id: r.lastInsertRowid };
});
function submissionCtx(ctx) {
  const s = q.get(`SELECT * FROM submissions WHERE id=?`, int(ctx.params.id)) || notFound('Submission not found.');
  const p = project(s.project_id); return { s, p };
}
const awaiting = (s) => { if (s.status !== 'submitted') throw new HttpError(409, s.status === 'verified' ? 'This submission is already verified.' : 'This submission was returned. It can be checked again once it is resubmitted.'); };
route('POST', '/api/submissions/:id/verify', (ctx) => {
  const { s, p } = submissionCtx(ctx);
  if (!canVerify(ctx.user, p.department_id)) forbid('Only a department lead, the coordinator or the CEO can verify.');
  if (s.submitted_by === ctx.user.id) forbid('You cannot verify your own submission.');
  assertLive(p); awaiting(s);
  q.run(`UPDATE submissions SET status='verified', verified_by=?, verified_at=?, note=? WHERE id=?`, ctx.user.id, now(), str(ctx.body.note, 500), s.id);
  log(ctx.user, 'submission_verified', { entity_type: 'submission', entity_id: s.id, department_id: p.department_id, project_id: p.id, detail: `${s.name} — ${p.name}` });
  clearMajor('submission', s.id); // R1: verified, so nobody is still asked to verify it
  notify([s.submitted_by, ...leadIds(p.department_id), ...oversightIds()], 'verified', `${s.name} verified on ${p.name}`, `by ${ctx.user.name}`, `#/project/${p.id}/tasks`, ctx.user.id, { entity: ['submission', s.id] }); // A4: the people asked to verify it (R4) hear it was done
  return { ok: true };
});
route('POST', '/api/submissions/:id/return', (ctx) => {
  const { s, p } = submissionCtx(ctx);
  if (!canVerify(ctx.user, p.department_id)) forbid('Only a department lead, the coordinator or the CEO can return work.');
  assertLive(p); awaiting(s); const note = str(ctx.body.note, 500); if (!note) bad('Say what needs to change.');
  q.run(`UPDATE submissions SET status='returned', verified_by=?, verified_at=?, note=? WHERE id=?`, ctx.user.id, now(), note, s.id);
  log(ctx.user, 'submission_returned', { entity_type: 'submission', entity_id: s.id, department_id: p.department_id, project_id: p.id, detail: `${s.name} — ${p.name}: ${note}` });
  clearMajor('submission', s.id); // R1: the leads' "waiting for verification" alerts go; BEFORE the submitter's new urgent alert for the same item
  notify([s.submitted_by, ...leadIds(p.department_id), ...oversightIds()], 'returned', `${s.name} returned on ${p.name}`, note, `#/project/${p.id}/tasks`, ctx.user.id, { major: [s.submitted_by], entity: ['submission', s.id] }); // C7: urgent for the person whose work came back
  return { ok: true };
});
route('DELETE', '/api/submissions/:id', (ctx) => {
  const { s, p } = submissionCtx(ctx);
  if (!(isOversight(ctx.user) || (s.submitted_by === ctx.user.id && s.status !== 'verified'))) forbid();
  q.run(`DELETE FROM submissions WHERE id=?`, s.id);
  clearMajor('submission', s.id); // C7 / R1: no urgent banner for an item that is gone
  log(ctx.user, 'submission_deleted', { entity_type: 'submission', entity_id: s.id, department_id: p.department_id, project_id: p.id, detail: `${s.name} — ${p.name}` });
  // C7 (Task A4): the person who sent it (when someone else removed it), the lead(s) who verify and the coordinator and CEO (R4)
  notify([s.submitted_by, ...leadIds(p.department_id), ...oversightIds()], 'submission', `Submission removed: ${s.name} on ${p.name}`, `by ${ctx.user.name}`, `#/project/${p.id}/tasks`, ctx.user.id);
  return { ok: true };
});

// ---------------------------------------------------------------- levels (site progress & timelines)
route('POST', '/api/projects/:id/levels', (ctx) => {
  const p = project(int(ctx.params.id));
  if (!isOversight(ctx.user)) forbid('Only the coordinator or CEO add levels and set timelines.');
  assertLive(p);
  const name = str(ctx.body.name, 120); if (!name) bad('Level name is required.');
  const sd = optDate(ctx.body.start_date, 'Start date'), ed = optDate(ctx.body.end_date, 'End date'); if (sd && ed && ed < sd) bad('The end date is before the start date.');
  const sort = (q.get(`SELECT COALESCE(MAX(sort),-1) m FROM levels WHERE project_id=?`, p.id).m) + 1;
  const r = q.run(`INSERT INTO levels (project_id,name,start_date,end_date,sort) VALUES (?,?,?,?,?)`, p.id, name, sd, ed, sort);
  log(ctx.user, 'level_added', { entity_type: 'level', entity_id: r.lastInsertRowid, department_id: p.department_id, project_id: p.id, detail: `${name} — ${p.name}` });
  mktOnLevelAdded({ id: r.lastInsertRowid, name }, p, ctx.user);
  notify(deptUserIds(p.department_id), 'level', `New level on ${p.name}: ${name}`, 'Timeline set by ' + ctx.user.name, `#/project/${p.id}/levels`, ctx.user.id);
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/levels/:id', (ctx) => {
  const l = q.get(`SELECT * FROM levels WHERE id=?`, int(ctx.params.id)) || notFound('Level not found.');
  const p = project(l.project_id); assertDept(ctx.user, p.department_id);
  const b = ctx.body;
  const hasProgress = b.progress !== undefined, hasTimeline = b.name !== undefined || b.start_date !== undefined || b.end_date !== undefined;
  // Permissions first (403), then archived (409, every field, so the progress save is refused too), then every sent field is validated,
  // and only then is anything written (a bad date never leaves a half-saved progress).
  if (hasProgress) requireModule(ctx.user, p.department_id, 'levels');
  if (hasTimeline && !isOversight(ctx.user)) forbid('Only the coordinator or CEO can change names and timelines.');
  assertLive(p);
  let prog, sd, ed;
  if (hasProgress) { // A12: "abc", "50%", null and "" are refused, not turned into 0
    const n = (typeof b.progress === 'number' || (typeof b.progress === 'string' && b.progress.trim() !== '')) ? Number(b.progress) : NaN;
    if (!Number.isFinite(n)) bad('Progress must be a number from 0 to 100.');
    prog = Math.min(100, Math.max(0, Math.round(n)));
  }
  if (hasTimeline) { // only the dates that were sent are checked, so a rename still works on a row that already holds odd dates
    sd = b.start_date === undefined ? l.start_date : optDate(b.start_date, 'Start date');
    ed = b.end_date === undefined ? l.end_date : optDate(b.end_date, 'End date');
    if ((b.start_date !== undefined || b.end_date !== undefined) && sd && ed && ed < sd) bad('The end date is before the start date.');
  }
  if (hasProgress) {
    q.run(`UPDATE levels SET progress=?, updated_by=?, updated_at=? WHERE id=?`, prog, ctx.user.id, now(), l.id);
    log(ctx.user, 'progress_updated', { entity_type: 'level', entity_id: l.id, department_id: p.department_id, project_id: p.id, detail: `${l.name} — ${p.name}: ${l.progress}% → ${prog}%` });
    notify([...oversightIds(), ...deptHeads(p.department_id)], 'progress', `${p.name}: ${l.name} at ${prog}%`, `updated by ${ctx.user.name}`, `#/project/${p.id}/levels`, ctx.user.id);
    afterProgress(l, p, l.progress, prog, ctx.user); // completed_at, Marketing's prompts (mktOnProgress), then the registered hooks (Site 1.3 subset)
  }
  if (hasTimeline) {
    const nm = str(b.name ?? l.name, 120) || l.name;
    q.run(`UPDATE levels SET name=?, start_date=?, end_date=? WHERE id=?`, nm, sd, ed, l.id);
    log(ctx.user, 'timeline_changed', { entity_type: 'level', entity_id: l.id, department_id: p.department_id, project_id: p.id, detail: `${l.name} — ${p.name}` });
    // C7 (Task A4): the department works to these dates; the same values saved again change nothing and tell nobody
    if (nm !== l.name || sd !== l.start_date || ed !== l.end_date) notify(deptUserIds(p.department_id), 'level', `Timeline changed: ${nm} — ${p.name}`,
      `${sd || 'no start date'} to ${ed || 'no end date'} · by ${ctx.user.name}`, `#/project/${p.id}/levels`, ctx.user.id);
  }
  return { ok: true };
});
route('DELETE', '/api/levels/:id', (ctx) => {
  const l = q.get(`SELECT * FROM levels WHERE id=?`, int(ctx.params.id)) || notFound('Level not found.');
  if (!isOversight(ctx.user)) forbid();
  removeLevel(l, project(l.project_id), ctx.user)();
  return { ok: true };
});
// Removes one level and returns the function that tells people (run it after the caller's write; PUT …/stages calls it after its COMMIT,
// ruling F26). Its photo requests go with it (ON DELETE CASCADE).
function removeLevel(l, p, user) {
  const hadShots = !!q.get(`SELECT id FROM mkt_shots WHERE level_id=? LIMIT 1`, l.id);
  q.run(`DELETE FROM levels WHERE id=?`, l.id);
  log(user, 'level_deleted', { entity_type: 'level', entity_id: l.id, department_id: p.department_id, project_id: p.id, detail: `${l.name} — ${p.name}` });
  // C7 (Task A4): the department, and Marketing when the level's before/during/after photo requests went with it
  return () => {
    const t = `Level removed: ${l.name} — ${p.name}`, by = `by ${user.name}`;
    notify(deptUserIds(p.department_id), 'level', t, by, `#/project/${p.id}/levels`, user.id);
    if (hadShots) notify(mktIds(), 'shots', t, by, `#/mkt/${p.id}`, user.id);
  };
}

// ===== SITE 1.3 SUBSET =====
// Installation 1.6 Task 1 builds only the part of the Site Engineers design (Site spec 5.2, 5.3, 17.2-17.5) that Installation needs, in
// Site's own names, so Site 1.3 extends it: stage templates, setting a project's stages up from one, levels.completed_at, and the two hook
// points every progress writer and every project start go through. Who may set stages up stays as in 1.2 (the coordinator and CEO); Site
// 1.3 widens it to canManageStages and adds the template editing routes.
const STAGES_WHO = 'Only the coordinator or CEO add levels and set timelines.'; // the 1.2 words of POST /api/projects/:id/levels
// Site spec 17.3 step 4: the two templates of 5.2, once, only while there are none, for the Site Engineers department.
if (!getSet('stage_templates_v1')) {
  const site = q.get(`SELECT id FROM departments WHERE key='site'`);
  if (site && !q.get(`SELECT id FROM stage_templates LIMIT 1`)) tx(() => {
    [['Standard clinic fit-out', [['Survey and handover of the space', 3], ['Demolition and clearing', 5], ['MEP rough-in (electrical, plumbing, HVAC, medical gas)', 10],
      ['Partitions and gypsum ceilings', 8], ['Flooring and wall finishes', 8], ['Painting', 5], ['Doors, joinery and fixtures', 5],
      ['Final MEP and device points', 5], ['Cleaning and handover preparation', 2]]],
    ['Short job (4 stages)', [['Survey', 2], ['Demolition', 4], ['MEP rough-in', 7], ['Finishing', 7]]]].forEach(([name, items], i) => {
      const tid = q.run(`INSERT INTO stage_templates (department_id,name,active,sort,created_by,created_at) VALUES (?,?,1,?,NULL,?)`, site.id, name, i, now()).lastInsertRowid;
      items.forEach(([n, days], k) => q.run(`INSERT INTO stage_template_items (template_id,name,days,sort) VALUES (?,?,?,?)`, tid, n, days, k));
    });
  });
  putSet('stage_templates_v1', '1');
}
// Working days (Site spec 17.3 step 5): JavaScript day numbers, Saturday to Thursday unless Setup says otherwise. A stored list with no valid
// day counts every day, so date arithmetic can never loop forever.
const workDays = () => {
  const l = [...new Set(String(getSet('site_work_days', '6,0,1,2,3,4')).split(',').map((x) => x.trim()).filter((x) => /^[0-6]$/.test(x)).map(Number))];
  return l.length ? l : [0, 1, 2, 3, 4, 5, 6];
};
const dayNum = (day) => new Date(day + 'T00:00:00Z').getUTCDay();
const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const isWorkDay = (day) => workDays().includes(dayNum(day));
// The n-th working day after `day`; n = 0 is `day` itself when it is a working day, else the next one.
function addWorkDays(day, n) {
  const wd = workDays(), ok = (d) => wd.includes(dayNum(d));
  let d = day;
  if (!(n > 0)) { while (!ok(d)) d = nextDay(d); return d; }
  for (let i = 0; i < n; i++) { do d = nextDay(d); while (!ok(d)); }
  return d;
}
const activeTemplate = (id) => (id ? q.get(`SELECT * FROM stage_templates WHERE id=? AND active=1`, id) : null);
// Suggested stages for a template from a start day (Site spec 5.3 step 3): one after the other, each `days` working days long.
function stagePreview(templateId, startDay) {
  const t = activeTemplate(templateId) || notFound('Template not found.');
  let prevEnd = null;
  return q.all(`SELECT * FROM stage_template_items WHERE template_id=? ORDER BY sort, id`, t.id).map((it) => {
    const s = prevEnd ? addWorkDays(prevEnd, 1) : addWorkDays(startDay, 0), e = addWorkDays(s, Math.max(1, it.days) - 1);
    prevEnd = e;
    return { name: it.name, start_date: s, end_date: e, template_item_id: it.id, days: it.days };
  });
}

// Hook points (Installation spec 11.3 change 1, 14.6.11). PROGRESS_HOOKS run after every progress save, START_HOOKS once when a project
// starts (ruling F20: it leaves brief, or its first stage goes above 0%, whichever comes first). A hook may return a function that sends its
// email; it runs after the caller's write. Hooks are registered in one place, below.
const PROGRESS_HOOKS = []; // (l, p, prev, next, user) => void | (() => void)
const START_HOOKS = []; // (p, user, how: 'phase' | 'progress') => void | (() => void)
const qaHooks = { calls: [], fail: false, failHook: '', write: false, failJob: '', backup: false }; // only ever used when QA
// Runs one hook inside its own savepoint (inside or outside a tx(); a hook may itself call tx(), which then nests as a savepoint). A hook
// that throws has its writes rolled back, is logged (console and an activity row 'hook_failed' whose detail names the hook, ruling F17,
// with the project and department when given, review M5) and returns undefined: the save that called it never fails.
function runHook(name, fn, where = {}) {
  try {
    return savepoint('hook', () => {
      if (QA && qaHooks.failHook && qaHooks.failHook === name) throw new Error('made to fail by the QA switch fail_hook');
      return fn();
    });
  } catch (e) {
    const msg = (e && e.message) || String(e);
    console.error(`  Hook ${name} failed: ${msg}`);
    try { log(null, 'hook_failed', { detail: `${name}: ${msg}`, project_id: where.project_id ?? null, department_id: where.department_id ?? null }); }
    catch (e3) { console.error(`  Hook ${name}: could not log the failure: ${e3.message}`); }
    return undefined;
  }
}
const sendLater = (fns) => { for (const f of fns) { try { f(); } catch (e) { console.error('  Hook email failed:', e.message); } } };
// Has the project started? Any phase but brief, or any stage above 0% (exceptLevel: leave that stage out, to ask "before this save").
const projectStarted = (pid, exceptLevel = 0) => !!(q.get(`SELECT 1 FROM projects WHERE id=? AND phase<>'brief'`, pid)
  || q.get(`SELECT 1 FROM levels WHERE project_id=? AND progress>0 AND id<>?`, pid, exceptLevel));
// After a stage's progress was written. mails (optional): a list the caller sends after its own COMMIT; without it they are sent here.
function afterProgress(l, p, prev, next, user, mails) {
  if (next >= 100) q.run(`UPDATE levels SET completed_at=COALESCE(completed_at, ?) WHERE id=?`, now(), l.id);
  else q.run(`UPDATE levels SET completed_at=NULL WHERE id=?`, l.id);
  mktOnProgress(l, p, prev, next, user);
  const out = mails || [], where = { project_id: p.id, department_id: p.department_id };
  // review M4: the same value saved again changes nothing, so the hooks are not run (mktOnProgress above behaves as in 1.2)
  if (prev !== next) for (const h of PROGRESS_HOOKS) { const m = runHook(h.name || 'progressHook', () => h(l, p, prev, next, user), where); if (typeof m === 'function') out.push(m); }
  if (prev === 0 && next > 0 && !projectStarted(p.id, l.id)) afterProjectStart(p, user, 'progress', out);
  if (!mails) sendLater(out);
}
function afterProjectStart(p, user, how, mails) {
  const out = mails || [], where = { project_id: p.id, department_id: p.department_id };
  for (const h of START_HOOKS) { const m = runHook(h.name || 'startHook', () => h(p, user, how), where); if (typeof m === 'function') out.push(m); }
  if (!mails) sendLater(out);
}
// ---- the hook registry: every hook is added here, and only here
if (QA) { // ruling F27: the recording hook exists only on a QA server
  // write: the hook also writes an activity row through tx() (nested as a savepoint), so a test can see a hook's writes kept or rolled back
  const qaWrite = (p, kind) => { if (qaHooks.write) tx(() => log(null, 'qa_hook_write', { project_id: p.id, detail: kind })); };
  PROGRESS_HOOKS.push(function qaHookLog(l, p, prev, next) { qaHooks.calls.push({ hook: 'progress', prev, next, project_id: p.id, level_id: l.id }); qaWrite(p, 'progress'); if (qaHooks.fail) throw new Error('QA hook made to fail'); });
  START_HOOKS.push(function qaHookLog(p, user, how) { qaHooks.calls.push({ hook: 'start', how, project_id: p.id }); qaWrite(p, 'start'); if (qaHooks.fail) throw new Error('QA hook made to fail'); });
}
// Installation 1.6 Task 13 (spec 14.6.11): the two project site visits. Function declarations of the INSTALLATION section (hoisted); each runs
// only while Installation is on, and its name is the one runHook logs and the QA switch fail_hook names.
START_HOOKS.push(instOnProjectStart);
PROGRESS_HOOKS.push(instOnProgress);

route('GET', '/api/stage-templates', (ctx) => {
  const did = int(new URL(ctx.req.url, 'http://x').searchParams.get('department')) || ctx.user.department_id;
  if (!did) bad('Choose a department.');
  assertDept(ctx.user, did);
  const templates = q.all(`SELECT id, department_id, name, sort FROM stage_templates WHERE department_id=? AND active=1 ORDER BY sort, id`, did);
  const items = templates.length ? q.all(`SELECT id, template_id, name, days, sort FROM stage_template_items WHERE template_id IN (${templates.map(() => '?').join(',')}) ORDER BY sort, id`, ...templates.map((t) => t.id)) : [];
  return { templates: templates.map((t) => ({ ...t, items: items.filter((i) => i.template_id === t.id) })) };
});
route('POST', '/api/projects/:id/stages/preview', (ctx) => {
  const p = project(int(ctx.params.id));
  if (!isOversight(ctx.user)) forbid(STAGES_WHO);
  assertLive(p);
  const tid = int(ctx.body.template_id); if (!activeTemplate(tid)) notFound('Template not found.');
  const sd = optDate(ctx.body.start_date, 'Start date'); if (!sd) bad('Choose a start date.');
  return { stages: stagePreview(tid, sd) };
});
// The Save of the set-up screen (Site spec 17.5): the stages in display order. New ones are added, sent ones updated in place (ids kept),
// the project's other stages removed (as DELETE /api/levels/:id removes them, telling the same people: ruling F26). One tx(); the people are
// told after it.
route('PUT', '/api/projects/:id/stages', (ctx) => {
  const p = project(int(ctx.params.id));
  if (!isOversight(ctx.user)) forbid(STAGES_WHO);
  assertLive(p);
  const list = ctx.body.stages;
  if (!Array.isArray(list) || list.length < 1 || list.length > 40) bad('Send between 1 and 40 stages.');
  const mine = new Map(q.all(`SELECT * FROM levels WHERE project_id=?`, p.id).map((l) => [l.id, l]));
  const kept = new Set();
  const rows = list.map((s) => {
    const o = s && typeof s === 'object' && !Array.isArray(s) ? s : {};
    let id = null;
    if (o.id !== undefined && o.id !== null && o.id !== '') {
      id = int(o.id); if (!id || !mine.has(id) || kept.has(id)) bad('This stage is not on this project.');
      kept.add(id);
    }
    const name = str(o.name, 120); if (!name) bad('Stage name is required.');
    const sd = optDate(o.start_date, 'Start date'), ed = optDate(o.end_date, 'End date');
    if (sd && ed && ed < sd) bad('The end date is before the start date.');
    let tii = null;
    if (!id && o.template_item_id !== undefined && o.template_item_id !== null && o.template_item_id !== '') {
      // review M7: only a line of an active template of this project's department (Installation's visit matching relies on these ids)
      tii = int(o.template_item_id);
      if (!tii || !q.get(`SELECT i.id FROM stage_template_items i JOIN stage_templates t ON t.id=i.template_id WHERE i.id=? AND t.department_id=? AND t.active=1`, tii, p.department_id)) bad('Template stage not found.');
    }
    return { id, name, sd, ed, tii };
  });
  // Review I-1 (data safety), two guards, both 409 and both before anything is written:
  // 1. known_ids (the set-up form sends the level ids it saw): the project's stages must still be exactly those;
  if (ctx.body.known_ids !== undefined) {
    const known = Array.isArray(ctx.body.known_ids) ? ctx.body.known_ids.map(int) : null;
    const current = [...mine.keys()].sort((a, b) => a - b);
    if (!known || known.length !== current.length || [...known].sort((a, b) => a - b).some((v, i) => v !== current[i])) throw new HttpError(409, 'The stages changed while you were looking. Reload and try again.');
  }
  // 2. a stage that already has progress is never removed by this save (DELETE /api/levels/:id stays the way to remove one on purpose).
  for (const l of mine.values()) if (!kept.has(l.id) && l.progress > 0) throw new HttpError(409, `"${l.name}" already has progress, so it can't be removed here. Remove it on the Levels tab.`);
  const added = [], changed = [], tells = [];
  tx(() => {
    // review M8: new stages are inserted before the omitted ones are removed, so a new stage never takes a removed stage's id
    rows.forEach((r, i) => {
      if (r.id) {
        const l = mine.get(r.id), moved = l.name !== r.name || l.start_date !== r.sd || l.end_date !== r.ed;
        if (moved || l.sort !== i) q.run(`UPDATE levels SET name=?, start_date=?, end_date=?, sort=? WHERE id=?`, r.name, r.sd, r.ed, i, l.id);
        if (moved) changed.push(r);
      } else {
        const id = q.run(`INSERT INTO levels (project_id,name,start_date,end_date,sort,template_item_id) VALUES (?,?,?,?,?,?)`, p.id, r.name, r.sd, r.ed, i, r.tii).lastInsertRowid;
        added.push({ id, name: r.name });
      }
    });
    for (const l of mine.values()) if (!kept.has(l.id)) tells.push(removeLevel(l, p, ctx.user));
    for (const a of added) mktOnLevelAdded(a, p, ctx.user, true); // silent: Marketing hears once, below
    log(ctx.user, 'stages_set_up', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id,
      detail: `${p.name}: ${added.length} added, ${changed.length} changed, ${tells.length} removed` });
  });
  for (const t of tells) t();
  const link = `#/project/${p.id}/levels`, by = `by ${ctx.user.name}`;
  // a stage whose name or dates changed is told as PATCH /api/levels/:id tells it
  for (const r of changed) notify(deptUserIds(p.department_id), 'level', `Timeline changed: ${r.name} — ${p.name}`, `${r.sd || 'no start date'} to ${r.ed || 'no end date'} · ${by}`, link, ctx.user.id);
  const n = added.length, s = n === 1 ? '' : 's';
  if (n) {
    notify(deptUserIds(p.department_id), 'level', `Stages set up on ${p.name}: ${n} stage${s}`, `Timeline set ${by}`, link, ctx.user.id);
    if (inFeed(p.department_id) && !isLab(p)) notify(mktIds(), 'shots', `Photo requests for ${n} new stage${s} on ${p.name}`, 'Before, during and after photos are now requested', `#/mkt/${p.id}`, ctx.user.id);
  }
  return { ok: true, levels: q.all(`SELECT * FROM levels WHERE project_id=? ORDER BY sort, id`, p.id) };
});
if (QA) { // test-only (ruling F27): what the recording hook saw, and switches that make hooks fail
  route('GET', '/api/test/hook-log', (ctx) => { if (!isOversight(ctx.user)) forbid(); return { calls: qaHooks.calls }; });
  route('POST', '/api/test/hook-log', (ctx) => {
    if (!isOversight(ctx.user)) forbid();
    const b = ctx.body;
    if (b.clear) qaHooks.calls = [];
    if (b.fail !== undefined) qaHooks.fail = !!b.fail;
    if (b.fail_hook !== undefined) qaHooks.failHook = str(b.fail_hook, 100);
    if (b.write !== undefined) qaHooks.write = !!b.write;
    // Task 8: the scheduler's switches. fail_job: the named job fails as its own error; backup: the clean-up waits as for a running backup.
    if (b.fail_job !== undefined) qaHooks.failJob = str(b.fail_job, 100);
    if (b.backup !== undefined) qaHooks.backup = !!b.backup;
    return { ok: true };
  });
}

// The scheduler (Site spec 17.8; Installation spec 11.3). Every 60 s each registered job whose time has passed today runs once for today,
// in server local time (localDay). Each job stores site_job_<name>_last = the day it last ran for, written BEFORE it runs, so a job never
// runs twice for one day, even when it fails or a tick comes again while it is still busy. A day that was missed is not replayed: on
// start-up one tick catches up for today only. The interval and that start-up tick are started in the server.listen callback, after
// every section has registered its jobs (pre-flight ruling F1), and never in QA mode, where tests drive the clock through
// POST /api/test/site-jobs. Each job runs in its own try/catch: an error is logged and never stops the others.
// >>> site-schedule (pure, no server state: tests/unit/site-schedule.test.mjs runs this block from the source)
// SCHED_MS (tests only, like SWEEP_MS): missing, non-finite or <= 0 means 60 s; the rest is kept within 100 ms .. 1 h.
const schedMs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(3600000, Math.max(100, n)) : 60000; };
const schedEvery = (ms) => (ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`);
const clockHM = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// Due when its 'HH:MM' has passed today, it has not run for today or a later day, and (for a working-days job) today is a working day.
// A job without a valid time never runs. Days and times are text in a fixed format, so they compare as text.
const jobDue = ({ at, days, today, time, last, workDay }) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(at ?? '')) && time >= at
  && !(last && last >= today) && (days !== 'work' || workDay);
// One tick over the jobs (Task 8, Task 2 review M1). A job that is due and not held is marked for today BEFORE it runs, so it never runs
// twice for one day, even when it fails or is still busy. Each job has its own try/catch, and a promise it returns has its rejection
// caught: one job's error (thrown or rejected) is reported and never stops the others. A held job is neither run nor marked, so a later
// tick runs it. workDay() is asked only of a working-days job. Returns the names that ran.
function runDueJobs(jobs, { today, time, workDay, get, put, run, report }) {
  const ran = [];
  for (const job of jobs) {
    try {
      const key = `site_job_${job.name}_last`;
      if (!jobDue({ at: job.at(), days: job.days, today, time, last: get(key, ''), workDay: job.days === 'work' ? workDay() : true })) continue;
      if (job.hold && job.hold()) continue;
      put(key, today);
      ran.push(job.name);
      const r = run(job);
      if (r && typeof r.then === 'function') r.then(null, (e) => report(job.name, e));
    } catch (e) { report(job.name, e); }
  }
  return ran;
}
// <<< site-schedule
const SCHED_MS = schedMs(process.env.SCHED_MS);
const SCHED_JOBS = Object.create(null); // by name, in registration order
// spec: { at: () => 'HH:MM' (read on every tick, so a Setup change applies the same day), days: 'all' | 'work', run: (now: Date) => void,
// hold?: () => boolean (true: not now, try again on the next tick, without marking the day) }
function registerJob(name, spec) {
  if (!/^[a-z][a-z0-9_]*$/.test(name) || SCHED_JOBS[name]) throw new Error(`Scheduler: the job name ${name} is not valid or is used twice.`);
  if (typeof spec.at !== 'function' || typeof spec.run !== 'function') throw new Error(`Scheduler: the job ${name} needs at() and run().`);
  SCHED_JOBS[name] = { name, at: spec.at, days: spec.days === 'work' ? 'work' : 'all', run: spec.run, hold: spec.hold || null };
}
// Runs one job now. On a QA server the switch fail_job (POST /api/test/hook-log) makes the named job fail as its own error, so the tests can
// see that a tick carries on and that the one-job test route answers it as a 500.
function runJobNow(job, now) {
  if (QA && qaHooks.failJob && qaHooks.failJob === job.name) throw new Error('made to fail by the QA switch fail_job');
  return job.run(now);
}
function schedulerTick(now = new Date()) {
  const today = localDay(now);
  return runDueJobs(Object.values(SCHED_JOBS), { today, time: clockHM(now), workDay: () => isWorkDay(today), get: getSet, put: putSet,
    run: (job) => runJobNow(job, now), report: (name, e) => console.error(`  Scheduled job ${name} failed: ${(e && e.message) || e}`) });
}
// The 03:30 clean-up (Site spec 17.8): later sections push their steps here (idem keys, unattached photos). Each step has its own
// try/catch. Like the hourly sweep's deletions, it waits while a backup is copying the uploads (hold), and runs on a later tick. On a QA
// server the switch backup (POST /api/test/hook-log) stands for a running backup (a test copy never backs up).
const CLEANUPS = []; // (now: Date) => void
registerJob('cleanup', {
  at: () => '03:30', days: 'all', hold: () => backupRunning || (QA && qaHooks.backup),
  run: (now) => { for (const c of CLEANUPS) { try { c(now); } catch (e) { console.error(`  Clean-up (${c.name || 'step'}) failed: ${e.message}`); } } },
});

// Idempotency (Site spec 17.2 idem_keys, 17.9.4 idem; Installation 1.6 Task 6, R-1). The phone's outbox sends each item with an
// Idempotency-Key (its item uuid), so an item sent twice (a lost answer, a retry, two tabs) is written once. Site 1.3 adds its own routes.
db.exec(`CREATE TABLE IF NOT EXISTS idem_keys (key TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL, status INTEGER NOT NULL, response TEXT NOT NULL,
  created_at TEXT NOT NULL);`);
const IDEM_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
// idem(ctx, entityType, fn): runs fn inside tx() and returns its answer. fn returns the answer, or { body, after } where after() runs only after
// COMMIT (the emails of deferEmail notifications). With an Idempotency-Key header:
//  - the key must be a version-4 uuid in lower case (400 "The item key is not valid.");
//  - the same key from the same person on the same route: the stored answer is given again; nothing is written, nobody is told;
//  - the same key from anyone else, or on another route: 409 "This item was already sent differently.";
//  - otherwise fn runs and, in the same transaction, the key is stored with the answer. Only a 2xx answer is stored: a refusal (fn throws)
//    rolls everything back, so the item can be fixed and sent again with the same key. A concurrent copy that loses the race on the key
//    gets the stored answer.
// Without the header it is a plain tx(fn). The answer's id (when it has one) is kept as entity_id.
function idem(ctx, entityType, fn) {
  const call = () => { const r = fn(); return r && typeof r === 'object' && typeof r.after === 'function' && 'body' in r ? r : { body: r, after: null }; };
  const raw = ctx.req.headers['idempotency-key'];
  if (raw === undefined) { const r = tx(call); if (r.after) r.after(); return r.body; }
  const key = String(raw);
  if (!IDEM_KEY_RE.test(key)) bad('The item key is not valid.');
  const replay = () => {
    const k = q.get(`SELECT * FROM idem_keys WHERE key=?`, key); if (!k) return null;
    if (k.user_id !== ctx.user.id || k.route !== ctx.route) throw new HttpError(409, 'This item was already sent differently.');
    return { body: JSON.parse(k.response) };
  };
  const seen = replay(); if (seen) return seen.body;
  let r;
  try {
    r = tx(() => {
      const out = call();
      q.run(`INSERT INTO idem_keys (key,user_id,route,entity_type,entity_id,status,response,created_at) VALUES (?,?,?,?,?,?,?,?)`,
        key, ctx.user.id, ctx.route, entityType, Number(out.body && out.body.id) || 0, 200, JSON.stringify(out.body ?? null), now());
      return out;
    });
  } catch (e) {
    if (e && /UNIQUE constraint failed: idem_keys\.key/.test(String(e.message))) { const again = replay(); if (again) return again.body; }
    throw e;
  }
  if (r.after) r.after();
  return r.body;
}
// The 03:30 clean-up forgets keys older than 30 days (Site spec 17.8): by then no phone still holds the item.
CLEANUPS.push(function idemKeys(now) {
  q.run(`DELETE FROM idem_keys WHERE created_at < ?`, new Date(new Date(now).getTime() - 30 * 864e5).toISOString());
});

// ---- the photo store (Site spec 17.5 Photos and 17.8 clean-up; Installation spec 4.4 inst_photos, 4.8 Photos, 10.3, 11.3 Site changes 1
// and 9; Installation Task 8). One set of handlers, given the table and the access rules, so site_photos (Site 1.3) and inst_photos share them.
// What a photo is: by its extension (.jpg .jpeg .png .webp .heic .heif) and, for JPEG, PNG and WebP, by its first bytes. Before a photo is
// kept, every place a phone writes location (and other camera data) is removed (spec 10.3: "no GPS"); the time it was taken comes from the
// phone as a field. The file name on disk is made here and never leaves the server: replies carry ids, files are read through the routes.
// >>> photo-meta (pure, no server state: tests/unit/photo-meta.test.mjs runs this block from the source)
const PHOTO_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif'];
const PHOTO_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' };
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const isJpegExt = (ext) => ext === '.jpg' || ext === '.jpeg';
function photoMagicOk(b, ext) {
  if (isJpegExt(ext)) return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === '.png') return b.length > 8 && PNG_SIG.every((x, i) => b[i] === x);
  if (ext === '.webp') return b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
  return ext === '.heic' || ext === '.heif'; // no first bytes to check (spec); stripPhotoMeta reads their boxes
}
// JPEG (Task 8 review I-1): the marker segments are walked to the FIRST end of image, scan data included (after each SOS the coded bytes run
// to the next marker that is not FF00 or a restart), so markers between progressive scans follow the same rules. Everything after that
// first EOI goes (MPF secondary images such as gain maps and previews, vendor trailers). Of the application segments only APP0 (JFIF),
// APP2 holding an ICC profile and APP14 (Adobe colour) are kept; every other APPn (APP1 Exif/XMP, APP11 JUMBF/C2PA, APP13 IPTC, …) and
// every COM is left out, wherever it stands. The frame, tables and scans are kept byte for byte. A file with no scan, or no end, is refused.
const jpegKeepApp = (b, i, m, len) => m === 0xe0 || m === 0xee || (m === 0xe2 && len >= 14 && b.toString('latin1', i + 4, i + 16) === 'ICC_PROFILE\0');
function stripJpeg(b) {
  if (!(b[0] === 0xff && b[1] === 0xd8)) return null;
  const keep = [b.subarray(0, 2)];
  let scanned = false;
  for (let i = 2; i < b.length;) {
    if (b[i] !== 0xff || i + 1 >= b.length) return null;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; } // a fill byte
    if (m === 0xd9) { if (!scanned) return null; keep.push(b.subarray(i, i + 2)); return Buffer.concat(keep); } // the first end: nothing after it
    if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { keep.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) return null;
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) return null;
    const app = (m >= 0xe0 && m <= 0xef) || m === 0xfe;
    if (!app || jpegKeepApp(b, i, m, len)) keep.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
    if (m === 0xda) { // the coded data of this scan, to its next marker
      let j = i;
      while (j < b.length) {
        if (b[j] !== 0xff) { j++; continue; }
        if (j + 1 >= b.length) return null;
        const n = b[j + 1];
        if (n === 0x00 || (n >= 0xd0 && n <= 0xd7) || n === 0xff) { j += n === 0xff ? 1 : 2; continue; }
        break;
      }
      if (j >= b.length) return null; // the scan never ends
      keep.push(b.subarray(i, j)); i = j; scanned = true;
    }
  }
  return null; // no end of image
}
// PNG (review M-4): an allow-list. Only the chunks an image needs (IHDR, PLTE, tRNS, IDAT, IEND) and its colour chunks (cHRM, gAMA, iCCP,
// sRGB) are kept; everything else (eXIf, text chunks with XMP, caBX/C2PA, any private chunk) is left out, and nothing after IEND is kept.
const PNG_KEEP = ['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND', 'cHRM', 'gAMA', 'iCCP', 'sRGB'];
function stripPng(b) {
  if (!(b.length > 8 && PNG_SIG.every((x, i) => b[i] === x))) return null;
  const keep = [b.subarray(0, 8)];
  for (let i = 8; i + 12 <= b.length;) {
    const len = b.readUInt32BE(i), type = b.toString('latin1', i + 4, i + 8), next = i + 12 + len;
    if (next > b.length) return null;
    if (PNG_KEEP.includes(type)) keep.push(b.subarray(i, next));
    if (type === 'IEND') return Buffer.concat(keep);
    i = next;
  }
  return null; // no IEND: cut short
}
// WebP: the EXIF and 'XMP ' chunks are left out, their two VP8X flags cleared and the RIFF size written again.
function stripWebp(b) {
  if (!(b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP')) return null;
  const end = Math.min(b.length, 8 + b.readUInt32LE(4)), keep = [];
  for (let i = 12; i < end;) {
    if (i + 8 > end) return null;
    const type = b.toString('latin1', i, i + 4), len = b.readUInt32LE(i + 4);
    if (i + 8 + len > end) return null;
    const next = Math.min(end, i + 8 + len + (len & 1));
    if (type !== 'EXIF' && type !== 'XMP ') { const c = Buffer.from(b.subarray(i, next)); if (type === 'VP8X' && len >= 1) c[8] &= ~0x0c; keep.push(c); }
    i = next;
  }
  if (!keep.length) return null;
  const body = Buffer.concat(keep), head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}
// HEIC/HEIF (ISO base media boxes): the bytes of the Exif item and of any XMP item (a 'mime' item of RDF/XML) are overwritten with zeros
// where they lie, so every box, offset and the image itself stay exactly as they were. A file whose boxes cannot be read is not a photo.
function heifBoxes(b, start, end) {
  const out = [];
  let i = start;
  while (i < end) {
    if (i + 8 > end) return null;
    let size = b.readUInt32BE(i), body = i + 8;
    const type = b.toString('latin1', i + 4, i + 8);
    if (size === 1) { if (i + 16 > end) return null; const big = b.readBigUInt64BE(i + 8); if (big > BigInt(end - i)) return null; size = Number(big); body = i + 16; }
    else if (size === 0) size = end - i;
    if (size < body - i || i + size > end) return null;
    out.push({ type, body, end: i + size });
    i += size;
  }
  return out;
}
function stripHeif(b) {
  const top = heifBoxes(b, 0, b.length);
  if (!top || !top.length || top[0].type !== 'ftyp') return null;
  const meta = top.find((x) => x.type === 'meta'); if (!meta) return null;
  const inner = heifBoxes(b, meta.body + 4, meta.end); if (!inner) return null;
  const iinf = inner.find((x) => x.type === 'iinf'), iloc = inner.find((x) => x.type === 'iloc'), idat = inner.find((x) => x.type === 'idat');
  if (!iinf || !iloc || iinf.body + 8 > iinf.end || iloc.body + 8 > iloc.end) return null;
  const infes = heifBoxes(b, iinf.body + (b[iinf.body] === 0 ? 6 : 8), iinf.end); if (!infes) return null;
  const drop = new Set();
  for (const e of infes) {
    const v = b[e.body];
    if (e.type !== 'infe' || v < 2 || e.body + 12 > e.end) continue;
    let p = e.body + 4;
    const id = v === 2 ? b.readUInt16BE(p) : b.readUInt32BE(p); p += (v === 2 ? 2 : 4) + 2;
    const type = b.toString('latin1', p, p + 4); p += 4;
    if (type === 'Exif') drop.add(id);
    else if (type === 'mime') { // item_name, then content_type, both ending in a zero byte
      const z = b.indexOf(0, p); if (z < 0 || z >= e.end) return null;
      const z2 = b.indexOf(0, z + 1), ct = b.toString('latin1', z + 1, z2 < 0 || z2 > e.end ? e.end : z2);
      if (/xml|rdf/i.test(ct)) drop.add(id);
    }
  }
  const out = Buffer.from(b);
  const v = b[iloc.body];
  let p = iloc.body + 4;
  const os = b[p] >> 4, ls = b[p] & 15, bs = b[p + 1] >> 4, xs = v === 1 || v === 2 ? b[p + 1] & 15 : 0; p += 2;
  if ([os, ls, bs, xs].some((s) => ![0, 4, 8].includes(s))) return null;
  const rd = (n) => { let x = 0; for (let k = 0; k < n; k++) x = x * 256 + b[p + k]; p += n; return x; };
  const fits = (n) => p + n <= iloc.end;
  if (!fits(v < 2 ? 2 : 4)) return null;
  const count = rd(v < 2 ? 2 : 4);
  for (let k = 0; k < count; k++) {
    if (!fits((v < 2 ? 2 : 4) + (v === 1 || v === 2 ? 2 : 0) + 2 + bs + 2)) return null;
    const id = rd(v < 2 ? 2 : 4), how = v === 1 || v === 2 ? rd(2) & 15 : 0; rd(2);
    const base = rd(bs), extents = rd(2);
    for (let e = 0; e < extents; e++) {
      if (!fits(xs + os + ls)) return null;
      rd(xs); const off = rd(os), len = rd(ls);
      if (!drop.has(id)) continue;
      const from = (how === 1 ? (idat ? idat.body : NaN) : 0) + base + off;
      if (how > 1 || !(len > 0) || !Number.isSafeInteger(from) || from + len > b.length) return null;
      out.fill(0, from, from + len);
    }
  }
  // review M-4: free space ('free'/'skip' boxes, at the top or inside meta) holds nothing an image needs; its bytes are zeroed too, so a stray
  // Exif block left there by an editor goes. (The limit: bytes inside a referenced item other than Exif/XMP, or in unreferenced parts of mdat,
  // are not read; the phone's re-drawn JPEG never has them.)
  for (const x of [...top, ...inner]) if (x.type === 'free' || x.type === 'skip') out.fill(0, x.body, x.end);
  return out;
}
// The photo with its location and camera data removed, or null when it is not a photo of the kind its name says.
function stripPhotoMeta(b, ext) {
  if (isJpegExt(ext)) return stripJpeg(b);
  if (ext === '.png') return stripPng(b);
  if (ext === '.webp') return stripWebp(b);
  if (ext === '.heic' || ext === '.heif') return stripHeif(b);
  return null;
}
// <<< photo-meta
// SITE_PHOTO_MB (env, default 15): the largest photo, in MB. Phones send shrunk photos of about 300-500 KB (spec 10.3).
const SITE_PHOTO_MB = (() => { const n = Number(process.env.SITE_PHOTO_MB); return Number.isFinite(n) && n > 0 ? Math.min(200, n) : 15; })();
const PHOTO_NOT_FOUND = 'Photo not found.', PHOTO_FAKE = 'This file is not the photo it says it is.', THUMB_MAX = 300 * 1024;
const NEVER_ATTACHED = 'Never attached (30 days)', UNATTACHED_DAYS = 30;
// The photo stores by their /api/uploads target, so a photo can also go up in pieces (the 1.2 piece loop and its retries on a weak signal).
const PHOTO_TARGETS = Object.create(null);
// photoStore(cfg) -> { check, finish, upload, thumb, serve, del, attach, cleanup, row }. cfg:
//   table, scopeCol (clinic_id | project_id), scopeParam (its query name), target (the /api/uploads target), entity (the idem and activity
//   entity type), removedAction (the activity action of a removal), params (the query names an upload reads), maxMB;
//   canUpload(u, scopeId, query) -> the scope id to store (throws 403/404/409/400: who may add a photo there; a merged scope gives its successor);
//   canView(u, row) -> boolean (the item's people; an unattached photo its uploader and oversight); isOver(u) -> boolean (oversight);
//   canDelete(u) -> boolean (the coordinator); extraCols(query, scopeId) -> the table's own columns; afterDelete(row, u, mails) (optional).
function photoStore(cfg) {
  const T = cfg.table, S = cfg.scopeCol, maxMB = cfg.maxMB || SITE_PHOTO_MB;
  const byId = (id) => (id ? q.get(`SELECT * FROM ${T} WHERE id=?`, id) : null);
  const filesOf = (r) => [r.stored_name, r.thumb_name].filter(Boolean).map((f) => path.join(UPLOAD_DIR, f));
  const userName = (id) => (id ? (q.get(`SELECT name FROM users WHERE id=?`, id) || {}).name || '' : '');
  const removedText = (r) => `Photo removed${r.deleted_by ? ` by ${userName(r.deleted_by)}` : ''}: ${r.delete_reason || ''}`;
  // The checks of an upload, before a byte is read: who may add a photo where (403 before 400), the type by its name, the announced size.
  function check(ctx, params, name, size) {
    const raw = params[cfg.scopeParam];
    const scopeId = cfg.canUpload(ctx.user, raw === undefined || raw === '' ? null : int(raw), params);
    const original = typeof name === 'function' ? name() : name, ext = path.extname(original).toLowerCase();
    if (!PHOTO_EXT.includes(ext)) bad('Use a JPEG, PNG, WebP or HEIC photo.');
    assertUploadSize(size, maxMB);
    return { target: cfg.target, scopeId, original, ext, mime: PHOTO_MIME[ext], extra: cfg.extraCols(params, scopeId) };
  }
  // Records a photo whose bytes are already at uploads/<stored> (in the caller's transaction): its first bytes, its structure, the location
  // data removed (the file written again when anything was removed), its sha256, its row.
  function finish(ctx, plan, stored) {
    const full = path.join(UPLOAD_DIR, stored), raw = fs.readFileSync(full);
    if (!raw.length) bad('The file is empty.');
    if (!photoMagicOk(raw, plan.ext)) bad(PHOTO_FAKE);
    const clean = stripPhotoMeta(raw, plan.ext); if (!clean) bad(PHOTO_FAKE);
    if (!clean.equals(raw)) fs.writeFileSync(full, clean);
    const o = { ...plan.extra, [S]: plan.scopeId, stored_name: stored, original_name: plan.original, mime: plan.mime, size: clean.length,
      sha256: crypto.createHash('sha256').update(clean).digest('hex'), uploaded_by: ctx.user.id, created_at: now() };
    const k = Object.keys(o);
    return { id: Number(q.run(`INSERT INTO ${T} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, ...k.map((x) => o[x])).lastInsertRowid) };
  }
  const store = {
    check, finish, params: cfg.params, row: byId, removedText,
    // POST (raw body, x-file-name; Idem). The file is written first, then the row inside idem(); a refusal, or a replay of an item already
    // saved (its first copy's answer is given again), leaves no file behind.
    async upload(ctx) {
      const plan = check(ctx, pickParams(new URL(ctx.req.url, 'http://x').searchParams, cfg.params), () => uploadName(ctx.req, 'photo.jpg'), declaredSize(ctx.req));
      const stored = storedName(plan), dest = path.join(UPLOAD_DIR, stored);
      const size = await saveUpload(ctx, dest, maxMB * 1048576, `This photo is larger than ${maxMB} MB.`); if (size === null) return null;
      try {
        if (!size) bad('The file is empty.');
        return idem(ctx, cfg.entity, () => finish(ctx, plan, stored));
      } finally { if (!q.get(`SELECT 1 FROM ${T} WHERE stored_name=?`, stored)) fs.rm(dest, () => {}); }
    },
    // POST /:id/thumb (the uploader): a JPEG of at most 300 KB, once only, while the photo is not attached (spec 4.8). The row is claimed
    // first (guarded), then the file is written; a failed write gives the claim back.
    async thumb(ctx) {
      // review M-7: 403 for anyone but the uploader, whether or not the id exists (ids are not revealed)
      const r = byId(int(ctx.params.id));
      if (!r || r.uploaded_by !== ctx.user.id || !cfg.canView(ctx.user, r)) forbid('Only the person who took the photo can add its thumbnail.');
      if (r.deleted_at) notFound(PHOTO_NOT_FOUND);
      const once = () => { throw new HttpError(409, 'The thumbnail is already there.'); };
      if (r.thumb_name || r.attached_type) once();
      const big = () => new HttpError(413, 'The thumbnail is larger than 300 KB.');
      const announced = declaredSize(ctx.req); if (announced != null && announced > THUMB_MAX) throw big();
      let buf; try { buf = await readBody(ctx.req, THUMB_MAX); } catch (e) { throw e instanceof HttpError && e.status === 413 ? big() : e; }
      const clean = photoMagicOk(buf, '.jpg') ? stripPhotoMeta(buf, '.jpg') : null; if (!clean) bad('The thumbnail must be a JPEG.');
      const name = 'th-' + r.stored_name.replace(/\.[^.]+$/, '') + '.jpg';
      if (!q.run(`UPDATE ${T} SET thumb_name=? WHERE id=? AND thumb_name='' AND attached_type IS NULL AND deleted_at IS NULL`, name, r.id).changes) once();
      try { fs.writeFileSync(path.join(UPLOAD_DIR, name), clean); } catch (e) { q.run(`UPDATE ${T} SET thumb_name='' WHERE id=?`, r.id); throw e; }
      return { ok: true };
    },
    // GET /:id/view|thumb|download: the people of the item it is attached to (cfg.canView). A removed photo is 404 (oversight is told who
    // removed it and why). fileHeaders and Cache-Control: private, no-store for all three.
    serve(ctx, mode) {
      const r = byId(int(ctx.params.id)); if (!r) notFound(PHOTO_NOT_FOUND);
      if (!cfg.canView(ctx.user, r)) forbid('You do not have access to this photo.');
      if (r.deleted_at) notFound(cfg.isOver(ctx.user) ? removedText(r) : PHOTO_NOT_FOUND);
      const thumb = mode === 'thumb', file = thumb ? r.thumb_name : r.stored_name; if (!file) notFound('No preview.');
      const full = path.join(UPLOAD_DIR, file); if (!fs.existsSync(full)) notFound('The file is missing from disk.');
      const ext = path.extname(r.stored_name).toLowerCase(), name = r.original_name || `photo-${r.id}${ext}`;
      ctx.res.writeHead(200, { ...(thumb ? fileHeaders('image/jpeg', 'preview.jpg', 'view') : fileHeaders(r.mime || PHOTO_MIME[ext] || 'application/octet-stream', name, mode)),
        'Content-Length': fs.statSync(full).size, 'Cache-Control': 'private, no-store' });
      streamTo(fs.createReadStream(full), ctx.res);
      return null;
    },
    // DELETE /:id (the coordinator), {reason 1-300}: the file and its thumbnail go; the row stays with who, when and why (spec 1.3, 4.8).
    del(ctx) {
      const u = ctx.user;
      if (!cfg.canDelete(u)) forbid('Only the coordinator can remove a photo.'); // review M-7: before the id is looked up
      const r = byId(int(ctx.params.id)); if (!r) notFound(PHOTO_NOT_FOUND);
      const reason = str(ctx.body.reason, 400); if (!reason) bad('Say why the photo is removed.');
      if (reason.length > 300) bad('The reason can be at most 300 characters.');
      if (r.deleted_at) throw new HttpError(409, 'This photo was already removed.');
      try { for (const f of filesOf(r)) fs.rmSync(f, { force: true, maxRetries: 3 }); }
      catch (e) { console.error(`  Could not remove photo ${r.id}: ${e.message}`); throw new HttpError(409, 'The photo file could not be removed. Try again in a moment.'); }
      const mails = [];
      tx(() => {
        q.run(`UPDATE ${T} SET deleted_by=?, deleted_at=?, delete_reason=? WHERE id=? AND deleted_at IS NULL`, u.id, now(), reason, r.id);
        log(u, cfg.removedAction, { entity_type: cfg.entity, entity_id: r.id, project_id: r.project_id || null, detail: `${r.original_name || 'photo'}: ${reason}` });
        if (cfg.afterDelete) cfg.afterDelete(r, u, reason, mails);
      });
      sendLater(mails);
      return { ok: true };
    },
    // Attaching (the A7 way), inside the item's transaction: each id must be a photo the caller uploaded, of the same scope, not attached and
    // not removed; anything else is 400 "Photo not found." and the item's transaction rolls back. Returns the ids.
    attach(ids, userId, scopeId, type, itemId) {
      if (ids === undefined || ids === null) return [];
      if (!Array.isArray(ids)) bad(PHOTO_NOT_FOUND);
      const list = ids.map((x) => (typeof x === 'number' || (typeof x === 'string' && /^\d+$/.test(x)) ? int(x) : 0));
      if (list.some((x) => !(x > 0)) || new Set(list).size !== list.length) bad(PHOTO_NOT_FOUND);
      for (const pid of list) {
        if (!q.run(`UPDATE ${T} SET attached_type=?, attached_id=? WHERE id=? AND uploaded_by=? AND ${S}=? AND attached_type IS NULL AND deleted_at IS NULL`,
          type, itemId, pid, userId, scopeId).changes) bad(PHOTO_NOT_FOUND);
      }
      return list;
    },
    // The 03:30 clean-up (spec 11.3 Site change 9): the files of photos still unattached 30 days after they arrived are removed; each row
    // stays with deleted_at (the job's now), deleted_by NULL and "Never attached (30 days)". Attached photos are never touched; nothing else
    // is written. A file that cannot be removed leaves its row as it was, for the next night.
    cleanup(now) {
      const t = new Date(now), before = new Date(t.getTime() - UNATTACHED_DAYS * 864e5).toISOString();
      let n = 0;
      for (const r of q.all(`SELECT * FROM ${T} WHERE attached_type IS NULL AND deleted_at IS NULL AND created_at < ? AND created_at GLOB ?`, before, ISO_TIME)) {
        try {
          for (const f of filesOf(r)) fs.rmSync(f, { force: true, maxRetries: 3 });
          n += Number(q.run(`UPDATE ${T} SET deleted_at=?, deleted_by=NULL, delete_reason=? WHERE id=? AND attached_type IS NULL AND deleted_at IS NULL`, t.toISOString(), NEVER_ATTACHED, r.id).changes);
        } catch (e) { console.error(`  Clean-up: photo ${r.id} (${T}) was not removed: ${e.message}`); }
      }
      if (n) console.log(`  Clean-up: the files of ${n} photo(s) never attached for ${UNATTACHED_DAYS} days were removed (${T}).`);
      return n;
    },
  };
  if (cfg.target) PHOTO_TARGETS[cfg.target] = store;
  return store;
}
if (QA) { // test-only (Site spec 17.5, Installation spec 11.3 change 5): run one job, or one tick, as if the clock read `now`
  // A job's own error (thrown, or a rejected promise) is answered as the 500 it is (Task 2 review M3); `hold` does not apply here.
  route('POST', '/api/test/site-jobs', async (ctx) => {
    if (!isOversight(ctx.user)) forbid();
    const b = ctx.body, at = (v) => {
      const t = v === undefined || v === null || v === '' ? new Date() : new Date(String(v));
      if (isNaN(t)) bad('Send the time as a date and time, for example 2026-10-20T04:00:00.');
      return t;
    };
    if (b.tick !== undefined) return { ran: schedulerTick(at(b.tick)) };
    const job = typeof b.job === 'string' ? SCHED_JOBS[b.job] : undefined;
    if (!job) bad('Unknown job.');
    await runJobNow(job, at(b.now));
    return { ok: true, job: job.name };
  });
}

// ===== INSTALLATION =====
// Installation Engineers 1.6 (docs/specs/2026-10-12-installation-engineers-design.md). Everything here is added and idempotent at every start, in
// this one section, after the site section, and no column is added to any table that 1.2 already has (spec 4.1, 4.2). Task 3 builds the tables
// (4.3 with the plan's deltas R-6, R-7, R-8), the constants (4.5), the settings (4.6), the start-up steps 1, 3, 4 and 5, and the "Service &
// warranty" email category. Everything is OFF until a person switches the tools on in Setup; nothing in this section changes what 1.2 does.
//
// The dates: the pure functions of the schedule block (spec 14.7). Task 6 adds the rest of the block; Task 3 needs the first two.
// >>> inst-schedule (pure, no server state: tests/unit/inst-schedule.test.mjs runs this block from the source)
const INST_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// The calendar day YYYY-MM-DD of a midnight-UTC instant: day arithmetic on day strings only (never "today": that is localDay()).
const dayOfMs = (ms) => { const d = new Date(ms), two = (n) => String(n).padStart(2, '0'); return `${String(d.getUTCFullYear()).padStart(4, '0')}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`; };
const instRealDay = (s) => {
  if (typeof s !== 'string' || !INST_DAY_RE.test(s)) return false;
  const t = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(t) && dayOfMs(t) === s;
};
// `day` plus n whole months; when that month is shorter, its last day (31 January + 1 month = 28 February). null for an unreal day or n.
function addMonths(day, n) {
  if (!instRealDay(day) || !Number.isInteger(n)) return null;
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)), d = Number(day.slice(8, 10));
  const t = y * 12 + (m - 1) + n, ny = Math.floor(t / 12), nm = ((t % 12) + 12) % 12;
  if (ny < 0 || ny > 9999) return null;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${String(ny).padStart(4, '0')}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
// A warranty's end: the day before the same date `months` later (1 month from 31 January runs to 27 February). null when it cannot be worked out.
function warrantyEnd(start, months) {
  if (!Number.isInteger(months) || months < 1) return null;
  const e = addMonths(start, months); if (!e) return null;
  return dayOfMs(Date.parse(e + 'T00:00:00Z') - 864e5);
}
// The next service: the last one (or the handover or install day) plus the interval. null without both.
const serviceNext = (last, months) => (Number.isInteger(months) && months > 0 ? addMonths(last, months) : null);
const instDayMs = (s) => Date.parse(s + 'T00:00:00Z');
const addDays = (day, n) => (instRealDay(day) && Number.isInteger(n) ? dayOfMs(instDayMs(day) + n * 864e5) : null);
const daysBetween = (a, b) => Math.round((instDayMs(b) - instDayMs(a)) / 864e5); // b - a in days
// Whole months from today until the end: the largest n with today + n months <= end.
function monthsLeft(today, end) {
  let n = (Number(end.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + (Number(end.slice(5, 7)) - Number(today.slice(5, 7)));
  while (n > 0 && addMonths(today, n) > end) n--;
  return Math.max(0, n);
}
const INST_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = (s) => (instRealDay(s) ? `${Number(s.slice(8, 10))} ${INST_MONTHS[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` : ''); // 14 Nov 2026 (history lines)
const fmtDmy = (s) => (instRealDay(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : ''); // 12/03/2026
// The warranty words of spec 7.2, with their colour: green, amber, red, blue-grey (and grey for a voided row, shown only in history).
// An imported device not yet checked on site carries " (from import, not checked)" on every word.
function warrantyWord(w, today, alertDays, notChecked) {
  const out = (word, tone) => ({ word: word + (notChecked ? ' (from import, not checked)' : ''), tone });
  if (!w || w.status !== 'active') return { word: 'Voided', tone: 'grey' };
  if (w.needs_activation && !w.activated_on) return out('Not activated', 'amber');
  if (!w.start_date || !w.end_date) return out('Start date missing', 'red');
  if (w.end_date < today) return out(`Ended on ${fmtDmy(w.end_date)}`, 'red');
  const days = daysBetween(today, w.end_date);
  if (days <= alertDays) return out(days === 0 ? 'Ends today' : `Ends in ${days} day${days === 1 ? '' : 's'}`, 'amber');
  const m = monthsLeft(today, w.end_date);
  return out(m < 1 ? 'In warranty — less than 1 month left' : `In warranty — ${m} month${m === 1 ? '' : 's'} left`, 'green');
}
const runningWarranty = (w, today) => w.status === 'active' && !(w.needs_activation && !w.activated_on) && !!w.start_date && !!w.end_date && w.start_date <= today && w.end_date >= today;
// The device's own word: the running warranty that lasts longest; else one waiting for activation; else one with no start; else the one that
// ended last. No active warranty: "No warranty recorded".
// The warranty that gives a device its word (below), or null when it has no active one. The plan's warranty snapshot keeps its id (Task 10).
function pickWarranty(ws, today) {
  const act = (ws || []).filter((w) => w.status === 'active');
  if (!act.length) return null;
  const byEnd = (a, b) => String(b.end_date || '').localeCompare(String(a.end_date || ''));
  return act.filter((w) => runningWarranty(w, today) || (w.start_date > today && w.end_date)).sort(byEnd)[0]
    || act.find((w) => w.needs_activation && !w.activated_on) || act.find((w) => !w.start_date || !w.end_date) || [...act].sort(byEnd)[0];
}
function deviceWarrantyWord(ws, today, alertDays, notChecked) {
  const pick = pickWarranty(ws, today);
  if (!pick) return { word: 'No warranty recorded' + (notChecked ? ' (from import, not checked)' : ''), tone: 'blue-grey' };
  return warrantyWord(pick, today, alertDays, notChecked);
}
// "In warranty: yes / no" of Reception's lookup (spec 3.3)
const inWarranty = (ws, today) => (ws || []).some((w) => runningWarranty(w, today));
// Digits (spec 4.1): every phone, serial and search input goes through westernDigits; only Western digits are stored.
const westernDigits = (s) => String(s ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
// One key per Egyptian number however it was written (RF1): digits only; 0020… and 20… (11 digits or more) become 0…; under 6 digits is no phone.
function phoneKey(s) {
  let d = westernDigits(s).replace(/\D/g, '');
  if (d.startsWith('0020')) d = '0' + d.slice(4); else if (d.startsWith('20') && d.length >= 11) d = '0' + d.slice(2);
  return d.length < 6 ? '' : d;
}
const serialKey = (s) => westernDigits(s).toUpperCase().replace(/[\s\-./]/g, '');
const clinicNo = (id) => 'C-' + id, deviceNo = (id) => 'D-' + id, jobNo = (id) => 'J-' + id;
// Task 13 (spec 6.11 step 4, Q14): the site visits' days. `days` are the working days as JavaScript day numbers (Site's settings, Saturday to
// Thursday by default); a list with no valid day counts every day, so the loop always ends.
const laterDay = (a, b) => (!a ? b || null : !b ? a : a > b ? a : b);
function workDaysAhead(day, n, days) {
  if (!instRealDay(day) || !Number.isInteger(n) || n < 0) return null;
  const wd = (Array.isArray(days) ? days : []).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6), ok = (d) => !wd.length || wd.includes(new Date(instDayMs(d)).getUTCDay());
  let d = day;
  for (let i = 0; i < n; i++) { do d = addDays(d, 1); while (!ok(d)); }
  return d;
}
// Visit 1's "Visit by": n working days after the later of the project's start and the day the visit stages were chosen
const visitByDay = (startDay, chosenDay, n, days) => workDaysAhead(laterDay(startDay, chosenDay), n, days);
// "Site visits coming up" (6.11 step 5): a stage not done that has reached the Coming up % or ends within 7 days (or has passed its end)
const comingUpDue = (progress, pct, endDate, today) => progress < 100 && (progress >= pct || (!!endDate && instRealDay(endDate) && endDate <= addDays(today, 7)));
// <<< inst-schedule

// ---- 4.3 the tables, in dependency order. Deltas of the plan: no inst_shared_files (R-6); inst_project_links has no visit1_level_id and gains
// started_at (R-7); inst_clinics gains phone_key and phone2_key, indexed (R-8); inst_jobs keeps snag_id, which stays NULL (R-10). Every reference
// to a row the app hard-deletes (files, call-log rows, levels, departments) is nullable with ON DELETE SET NULL (4.1).
db.exec(`
CREATE TABLE IF NOT EXISTS inst_clinics (id INTEGER PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'clinic', name TEXT NOT NULL,
  doctor TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', phone2 TEXT NOT NULL DEFAULT '',
  phone_key TEXT NOT NULL DEFAULT '', phone2_key TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', map_link TEXT NOT NULL DEFAULT '', hours TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '', check_details INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'manual',
  import_id INTEGER, active INTEGER NOT NULL DEFAULT 1, merged_into INTEGER REFERENCES inst_clinics(id),
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_inst_clinics_name ON inst_clinics(name);
CREATE INDEX IF NOT EXISTS idx_inst_clinics_phone ON inst_clinics(phone_key);
CREATE INDEX IF NOT EXISTS idx_inst_clinics_phone2 ON inst_clinics(phone2_key);

CREATE TABLE IF NOT EXISTS inst_clinic_events (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, other_clinic_id INTEGER REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), import_id INTEGER, user_id INTEGER REFERENCES users(id),
  source TEXT NOT NULL DEFAULT 'manual', created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_clinic_events ON inst_clinic_events(clinic_id, created_at);

CREATE TABLE IF NOT EXISTS inst_project_links (project_id INTEGER PRIMARY KEY REFERENCES projects(id),
  clinic_id INTEGER REFERENCES inst_clinics(id), visits TEXT NOT NULL DEFAULT 'on', visits_off_reason TEXT NOT NULL DEFAULT '',
  visit2_level_id INTEGER REFERENCES levels(id) ON DELETE SET NULL,
  visit1_skip TEXT NOT NULL DEFAULT '', visit2_skip TEXT NOT NULL DEFAULT '', armed_at TEXT NOT NULL, started_at TEXT, devices_prompted_at TEXT,
  linked_by INTEGER REFERENCES users(id), linked_at TEXT, updated_by INTEGER REFERENCES users(id), updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_links_clinic ON inst_project_links(clinic_id);

CREATE TABLE IF NOT EXISTS inst_categories (key TEXT PRIMARY KEY, label TEXT NOT NULL, service_months INTEGER, counter_kind TEXT,
  needs TEXT NOT NULL DEFAULT '', xray INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS inst_devices (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), parent_id INTEGER REFERENCES inst_devices(id), category TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', serial TEXT NOT NULL DEFAULT '', serial_key TEXT NOT NULL DEFAULT '',
  serial_unknown INTEGER NOT NULL DEFAULT 0, udi TEXT NOT NULL DEFAULT '', year_made INTEGER, room TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'in_use', status_note TEXT NOT NULL DEFAULT '', replaced_by_id INTEGER REFERENCES inst_devices(id),
  supplied_by TEXT NOT NULL DEFAULT 'unknown', channel TEXT NOT NULL DEFAULT 'unknown', agent_name TEXT NOT NULL DEFAULT '',
  agent_phone TEXT NOT NULL DEFAULT '', invoice_no TEXT NOT NULL DEFAULT '', invoice_date TEXT, delivery_date TEXT, install_date TEXT,
  expected_delivery_date TEXT, expected_install_date TEXT,
  handover_date TEXT, installed_by TEXT NOT NULL DEFAULT 'unknown', installer_names TEXT NOT NULL DEFAULT '', firmware TEXT NOT NULL DEFAULT '',
  it_note TEXT NOT NULL DEFAULT '', power_protection TEXT NOT NULL DEFAULT 'unknown', earthing_checked TEXT NOT NULL DEFAULT 'unknown',
  water_source TEXT NOT NULL DEFAULT 'unknown', site_needs TEXT NOT NULL DEFAULT '',
  xray_licence_no TEXT NOT NULL DEFAULT '', xray_licence_expiry TEXT, xray_last_qa TEXT,
  service_months INTEGER, service_by TEXT NOT NULL DEFAULT 'either', counter_kind TEXT, last_counter REAL,
  last_service_date TEXT, next_service_date TEXT, service_alerted_for TEXT, expected_alerted_for TEXT, item_code TEXT,
  verified_by INTEGER REFERENCES users(id), verified_at TEXT, verified_visit_id INTEGER, verified_how TEXT,
  possible_dup_of INTEGER REFERENCES inst_devices(id), possible_dup_reason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual', import_id INTEGER, import_row INTEGER,
  notes TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '', merged_into INTEGER REFERENCES inst_devices(id));
CREATE INDEX IF NOT EXISTS idx_inst_devices_clinic ON inst_devices(clinic_id);
CREATE INDEX IF NOT EXISTS idx_inst_devices_serial ON inst_devices(serial_key);
CREATE INDEX IF NOT EXISTS idx_inst_devices_next ON inst_devices(next_service_date);
CREATE INDEX IF NOT EXISTS idx_inst_devices_project ON inst_devices(project_id);
CREATE INDEX IF NOT EXISTS idx_inst_devices_import ON inst_devices(import_id);

CREATE TABLE IF NOT EXISTS inst_warranties (id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  kind TEXT NOT NULL, provider TEXT NOT NULL DEFAULT '', basis TEXT NOT NULL DEFAULT 'install', start_date TEXT, months INTEGER, end_date TEXT,
  scope TEXT NOT NULL DEFAULT 'parts_labour', terms TEXT NOT NULL DEFAULT '', agent_only INTEGER NOT NULL DEFAULT 0,
  needs_activation INTEGER NOT NULL DEFAULT 0, activated_on TEXT, reference TEXT NOT NULL DEFAULT '', visit_part_id INTEGER,
  status TEXT NOT NULL DEFAULT 'active', alerted_for TEXT, import_id INTEGER,
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), updated_at TEXT NOT NULL,
  voided_by INTEGER REFERENCES users(id), voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_inst_warranties_end ON inst_warranties(status, end_date);
CREATE INDEX IF NOT EXISTS idx_inst_warranties_device ON inst_warranties(device_id);

CREATE TABLE IF NOT EXISTS inst_device_events (id INTEGER PRIMARY KEY, device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  event_date TEXT NOT NULL, action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, job_id INTEGER, visit_id INTEGER,
  import_id INTEGER, user_id INTEGER REFERENCES users(id), source TEXT NOT NULL DEFAULT 'manual', client_created_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_dev_events ON inst_device_events(device_id, event_date);

CREATE TABLE IF NOT EXISTS inst_jobs (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, origin TEXT NOT NULL,
  clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id), project_id INTEGER REFERENCES projects(id), site_visit_no INTEGER,
  site_mode TEXT, due_by TEXT, due_reason TEXT NOT NULL DEFAULT '',
  level_id INTEGER REFERENCES levels(id) ON DELETE SET NULL, snag_id INTEGER, alert_id INTEGER, follow_up_of INTEGER REFERENCES inst_jobs(id),
  log_id INTEGER REFERENCES logs(id) ON DELETE SET NULL, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new', status_at TEXT NOT NULL, urgency INTEGER NOT NULL DEFAULT 3,
  caller_name TEXT NOT NULL DEFAULT '', caller_phone TEXT NOT NULL DEFAULT '', best_time TEXT NOT NULL DEFAULT '', intake_note TEXT NOT NULL DEFAULT '',
  from_department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL, created_by INTEGER REFERENCES users(id),
  taken_by INTEGER REFERENCES users(id), taken_at TEXT, current_plan_id INTEGER, approved_plan_id INTEGER, remind_key TEXT,
  cancel_reason TEXT NOT NULL DEFAULT '', sender_note TEXT NOT NULL DEFAULT '', cancelled_by INTEGER REFERENCES users(id), cancelled_at TEXT,
  close_note TEXT NOT NULL DEFAULT '', unsigned_reason TEXT NOT NULL DEFAULT '', closed_by INTEGER REFERENCES users(id), closed_at TEXT,
  done_at TEXT, client_created_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inst_site_visit ON inst_jobs(project_id, site_visit_no)
  WHERE site_visit_no IS NOT NULL AND status NOT IN ('cancelled','declined');
CREATE INDEX IF NOT EXISTS idx_inst_jobs_status ON inst_jobs(status);
CREATE INDEX IF NOT EXISTS idx_inst_jobs_clinic ON inst_jobs(clinic_id);
CREATE INDEX IF NOT EXISTS idx_inst_jobs_project ON inst_jobs(project_id);

CREATE TABLE IF NOT EXISTS inst_job_devices (job_id INTEGER NOT NULL REFERENCES inst_jobs(id), device_id INTEGER NOT NULL REFERENCES inst_devices(id),
  note TEXT NOT NULL DEFAULT '', added_by INTEGER REFERENCES users(id), added_at TEXT NOT NULL,
  removed_by INTEGER REFERENCES users(id), removed_at TEXT, PRIMARY KEY(job_id, device_id));

CREATE TABLE IF NOT EXISTS inst_job_lines (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), kind TEXT NOT NULL,
  text TEXT NOT NULL, qty REAL, unit TEXT, part_no TEXT NOT NULL DEFAULT '', device_id INTEGER REFERENCES inst_devices(id),
  source TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', state_note TEXT NOT NULL DEFAULT '', link_id INTEGER,
  supplier TEXT NOT NULL DEFAULT '', expected_date TEXT, request_id INTEGER,
  plan_answer TEXT, plan_note TEXT NOT NULL DEFAULT '', plan_id INTEGER, added_how TEXT NOT NULL DEFAULT 'intake', added_visit_id INTEGER,
  sort INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id), updated_at TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_lines_job ON inst_job_lines(job_id, kind);

CREATE TABLE IF NOT EXISTS inst_plans (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), version INTEGER NOT NULL,
  author_id INTEGER NOT NULL REFERENCES users(id), found TEXT NOT NULL DEFAULT '', cause TEXT NOT NULL DEFAULT '', fix TEXT NOT NULL DEFAULT '',
  outcome TEXT NOT NULL, outcome_note TEXT NOT NULL DEFAULT '', cover TEXT NOT NULL DEFAULT 'unknown', price_note TEXT NOT NULL DEFAULT '',
  price_agreed INTEGER, no_visit INTEGER NOT NULL DEFAULT 0, visit_date TEXT, time_from TEXT, time_to TEXT, duration_hours REAL,
  visits_needed INTEGER NOT NULL DEFAULT 1, fix_by TEXT, people TEXT NOT NULL DEFAULT '[]', note_to_approver TEXT NOT NULL DEFAULT '',
  devices_snapshot TEXT NOT NULL DEFAULT '[]', lines_snapshot TEXT NOT NULL DEFAULT '[]', asks_snapshot TEXT NOT NULL DEFAULT '[]',
  warranty_snapshot TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'sent', approval_mode TEXT NOT NULL DEFAULT 'decided', decided_by INTEGER REFERENCES users(id), decided_at TEXT,
  decision_note TEXT NOT NULL DEFAULT '', sender_note TEXT NOT NULL DEFAULT '',
  warranty_changed_ack INTEGER NOT NULL DEFAULT 0, warranty_edits_ack INTEGER NOT NULL DEFAULT 0, agent_only_ack INTEGER NOT NULL DEFAULT 0,
  client_created_at TEXT, created_at TEXT NOT NULL, UNIQUE(job_id, version));

CREATE TABLE IF NOT EXISTS inst_job_msgs (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id),
  author_id INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL, audience TEXT NOT NULL DEFAULT 'internal', body TEXT NOT NULL,
  client_created_at TEXT, created_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS inst_job_events (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), visit_id INTEGER,
  user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', detail TEXT, client_created_at TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_job_events ON inst_job_events(job_id, created_at);

CREATE TABLE IF NOT EXISTS inst_visits (id INTEGER PRIMARY KEY, job_id INTEGER NOT NULL REFERENCES inst_jobs(id), seq INTEGER NOT NULL,
  plan_id INTEGER, status TEXT NOT NULL DEFAULT 'booked', planned_date TEXT NOT NULL, time_from TEXT, time_to TEXT, duration_hours REAL,
  book_note TEXT NOT NULL DEFAULT '', booked_by INTEGER REFERENCES users(id), booked_at TEXT NOT NULL,
  move_count INTEGER NOT NULL DEFAULT 0, move_reason TEXT NOT NULL DEFAULT '',
  started_by INTEGER REFERENCES users(id), started_at TEXT, client_started_at TEXT, no_before_reason TEXT NOT NULL DEFAULT '',
  reported_by INTEGER REFERENCES users(id), reported_at TEXT, client_reported_at TEXT, visit_day TEXT, visit_day_flag INTEGER NOT NULL DEFAULT 0,
  work_done TEXT NOT NULL DEFAULT '', findings TEXT NOT NULL DEFAULT '', tests TEXT NOT NULL DEFAULT '', outcome TEXT,
  next_steps TEXT NOT NULL DEFAULT '', agent_ticket TEXT NOT NULL DEFAULT '', could_not_reason TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '', late INTEGER NOT NULL DEFAULT 0, decision_reason TEXT NOT NULL DEFAULT '',
  decision_note TEXT NOT NULL DEFAULT '', decided_by INTEGER REFERENCES users(id), decided_at TEXT, missing_notified TEXT, reassign_notified TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(job_id, seq));
CREATE INDEX IF NOT EXISTS idx_inst_visits_date ON inst_visits(status, planned_date);

CREATE TABLE IF NOT EXISTS inst_visit_people (visit_id INTEGER NOT NULL REFERENCES inst_visits(id), user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL, added_by INTEGER REFERENCES users(id), added_at TEXT NOT NULL, removed_by INTEGER REFERENCES users(id), removed_at TEXT,
  PRIMARY KEY(visit_id, user_id, role));

CREATE TABLE IF NOT EXISTS inst_visit_devices (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER NOT NULL REFERENCES inst_devices(id), client_key TEXT NOT NULL DEFAULT '', result TEXT NOT NULL,
  work_note TEXT NOT NULL DEFAULT '', counter_value REAL, counter_unit TEXT, next_service_date TEXT, next_service_reason TEXT NOT NULL DEFAULT '',
  verified_on_site INTEGER NOT NULL DEFAULT 0, firmware_after TEXT NOT NULL DEFAULT '', left_off_unsafe INTEGER NOT NULL DEFAULT 0,
  install_detail TEXT, not_installed_reason TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS inst_visit_parts (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER REFERENCES inst_devices(id), job_line_id INTEGER, part TEXT NOT NULL, part_no TEXT NOT NULL DEFAULT '', qty REAL NOT NULL,
  unit TEXT NOT NULL, new_serial TEXT NOT NULL DEFAULT '', old_serial TEXT NOT NULL DEFAULT '', old_part TEXT NOT NULL DEFAULT '',
  covered TEXT NOT NULL DEFAULT 'warranty', part_warranty_months INTEGER, in_plan INTEGER NOT NULL DEFAULT 0,
  outside_reason TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '');

CREATE TABLE IF NOT EXISTS inst_visit_asks (visit_id INTEGER NOT NULL REFERENCES inst_visits(id), line_id INTEGER NOT NULL REFERENCES inst_job_lines(id),
  result TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(visit_id, line_id));

CREATE TABLE IF NOT EXISTS inst_visit_checks (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES inst_visits(id),
  device_id INTEGER REFERENCES inst_devices(id), need TEXT NOT NULL, result TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '', responsible TEXT NOT NULL DEFAULT 'site', request_id INTEGER);

CREATE TABLE IF NOT EXISTS inst_signoffs (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL UNIQUE REFERENCES inst_visits(id),
  statement_kind TEXT, statement_version INTEGER, statement TEXT NOT NULL DEFAULT '', signer_name TEXT NOT NULL DEFAULT '', signer_role TEXT NOT NULL DEFAULT '',
  signer_reason TEXT NOT NULL DEFAULT '', signer_note TEXT NOT NULL DEFAULT '', signature TEXT, summary TEXT NOT NULL, summary_hash TEXT NOT NULL,
  drift TEXT, checks TEXT, name_matches INTEGER, remark TEXT NOT NULL DEFAULT '', no_sign_reason TEXT NOT NULL DEFAULT '',
  no_sign_note TEXT NOT NULL DEFAULT '', signed_later INTEGER NOT NULL DEFAULT 0, covers TEXT, covered_by INTEGER REFERENCES inst_signoffs(id),
  site_confirm_user_id INTEGER REFERENCES users(id),
  phone_confirm_name TEXT NOT NULL DEFAULT '', phone_confirm_by INTEGER REFERENCES users(id), phone_confirm_at TEXT,
  collected_by INTEGER NOT NULL REFERENCES users(id), signed_at TEXT, client_signed_at TEXT, late INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS inst_photos (id INTEGER PRIMARY KEY, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  project_id INTEGER REFERENCES projects(id), step TEXT NOT NULL, stored_name TEXT NOT NULL, thumb_name TEXT NOT NULL DEFAULT '',
  original_name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER, height INTEGER,
  compressed INTEGER NOT NULL DEFAULT 1, source TEXT NOT NULL DEFAULT 'unknown', taken_at TEXT, exif_taken_at TEXT,
  sha256 TEXT NOT NULL DEFAULT '', outside_window INTEGER NOT NULL DEFAULT 0, received_late INTEGER NOT NULL DEFAULT 0,
  attached_type TEXT, attached_id INTEGER, uploaded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, scan TEXT,
  deleted_by INTEGER REFERENCES users(id), deleted_at TEXT, delete_reason TEXT);
CREATE INDEX IF NOT EXISTS idx_inst_photos_att ON inst_photos(attached_type, attached_id);

CREATE TABLE IF NOT EXISTS inst_links (id INTEGER PRIMARY KEY, file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  file_title TEXT NOT NULL DEFAULT '', entity_type TEXT NOT NULL, entity_id INTEGER NOT NULL, paper_type TEXT NOT NULL DEFAULT 'other',
  linked_by INTEGER REFERENCES users(id), linked_at TEXT NOT NULL, unlinked_by INTEGER REFERENCES users(id), unlinked_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS ux_inst_links ON inst_links(file_id, entity_type, entity_id) WHERE unlinked_at IS NULL AND file_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_inst_links_entity ON inst_links(entity_type, entity_id);

CREATE TABLE IF NOT EXISTS inst_alerts (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, clinic_id INTEGER NOT NULL REFERENCES inst_clinics(id),
  due_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', outcome TEXT, outcome_note TEXT NOT NULL DEFAULT '', job_id INTEGER,
  handled_by INTEGER REFERENCES users(id), handled_at TEXT, final_reminded_at TEXT, silent INTEGER NOT NULL DEFAULT 0, import_id INTEGER,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS inst_alert_items (id INTEGER PRIMARY KEY, alert_id INTEGER NOT NULL REFERENCES inst_alerts(id),
  device_id INTEGER NOT NULL REFERENCES inst_devices(id), warranty_id INTEGER REFERENCES inst_warranties(id), item_date TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_inst_alerts_open ON inst_alerts(status, kind);

CREATE TABLE IF NOT EXISTS inst_imports (id INTEGER PRIMARY KEY, file_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL, file_sha256 TEXT NOT NULL, sheet TEXT, header_row INTEGER, mapping TEXT, options TEXT, clinic_decisions TEXT,
  status TEXT NOT NULL DEFAULT 'uploaded', preview_token TEXT, totals TEXT, created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  mapped_by INTEGER REFERENCES users(id), mapped_at TEXT, checked_by INTEGER REFERENCES users(id), checked_at TEXT,
  imported_by INTEGER REFERENCES users(id), imported_at TEXT, undone_by INTEGER REFERENCES users(id), undone_at TEXT,
  undo_reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS inst_import_rows (import_id INTEGER NOT NULL REFERENCES inst_imports(id), row_no INTEGER NOT NULL,
  raw TEXT, parsed TEXT, result TEXT NOT NULL, messages TEXT, clinic_id INTEGER, device_id INTEGER, warranty_ids TEXT, filled TEXT,
  PRIMARY KEY(import_id, row_no));
CREATE TABLE IF NOT EXISTS inst_import_layouts (id INTEGER PRIMARY KEY, header_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  mapping TEXT NOT NULL, options TEXT, active INTEGER NOT NULL DEFAULT 1, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, used_at TEXT);
`);
// Task 12 (14.6.8 "the stored display values"): the display values the phone showed the doctor (clinic name, device labels and serials, D-numbers,
// engineers, the visit's day), kept with the sign-off so Sign later rebuilds the same words. Nullable (Global Constraints).
addCol('inst_signoffs', 'display', 'TEXT');

// ---- 4.5 constants. A device category: [key, label, default service interval in months (null = none), default site needs, counter, X-ray].
const INST_CATEGORIES = [
  ['chair_unit', 'Dental chair unit', 6, 'power,water,drain,air,suction,data,floor_box', null, 0],
  ['handpiece', 'Handpiece or motor', null, '', null, 0],
  ['compressor', 'Compressor', 6, 'power,ventilation,drain', 'hours', 0],
  ['suction', 'Suction unit', 6, 'power,suction,drain', null, 0],
  ['amalgam_separator', 'Amalgam separator', null, '', null, 0],
  ['autoclave', 'Autoclave', 12, 'power,water,drain', 'cycles', 0],
  ['water_treatment', 'Water treatment (distiller, RO)', 6, '', null, 0],
  ['steri_support', 'Ultrasonic cleaner, washer, sealer, handpiece care', 12, '', null, 0],
  ['xray_intraoral', 'Intraoral X-ray', 12, 'power,wall_fixing,shielding', null, 1],
  ['opg', 'Panoramic (OPG)', 12, 'power,data,shielding,wall_fixing', 'exposures', 1],
  ['ceph', 'Cephalometric', 12, 'power,data,shielding,wall_fixing', 'exposures', 1],
  ['cbct', 'CBCT', 12, 'power,data,shielding,wall_fixing', 'exposures', 1],
  ['sensor', 'Sensor or PSP scanner', 12, '', null, 0],
  ['intraoral_scanner', 'Intraoral scanner', 12, 'data', null, 0],
  ['cad_cam', 'Milling unit, lab scanner, 3D printer', 12, 'power,data', null, 0],
  ['motor', 'Endo, implant or surgical motor', 12, '', null, 0],
  ['curing_light', 'Curing light, scaler, small device', null, '', null, 0],
  ['microscope', 'Microscope or laser', 12, '', null, 0],
  ['power_protection', 'Stabiliser or UPS', 12, 'power', null, 0],
  ['it_imaging', 'Imaging PC, server or switch', null, 'data', null, 0],
  ['emergency', 'Oxygen, AED, emergency suction', 12, '', null, 0],
  ['other', 'Other', null, '', null, 0],
];
const SITE_NEEDS = ['power', 'circuit', 'earthing', 'water', 'drain', 'air', 'suction', 'data', 'floor_box', 'wall_fixing', 'shielding', 'ventilation'];
const INST_ROOMS = [...Array.from({ length: 12 }, (_, i) => `Operatory ${i + 1}`), 'X-ray room', 'Sterilisation', 'Plant room', 'Lab', 'Reception', 'Office', 'Other'];

// ---- 4.7 step 3: the categories, once (a category switched off, renamed or re-timed in Setup is never reset by a later start)
if (!getSet('inst_categories_v1')) {
  tx(() => INST_CATEGORIES.forEach(([key, label, months, needs, counter, xray], i) =>
    q.run(`INSERT OR IGNORE INTO inst_categories (key,label,service_months,counter_kind,needs,xray,sort,active) VALUES (?,?,?,?,?,?,?,1)`, key, label, months, counter, needs, xray, i)));
  putSet('inst_categories_v1', '1');
}

// ---- 4.7 step 4: the email type "service" (Service & warranty). Once: a stored list that lacks it gets it appended. The default list, used when
// nothing is stored, holds it too (queueEmail and GET /api/settings read this one constant).
const EMAIL_TYPES_DEFAULT = 'requests,problems,submissions,service';
if (!getSet('inst_email_v1')) {
  const stored = q.get(`SELECT value FROM settings WHERE key='email_types'`);
  if (stored && !String(stored.value).split(',').includes('service')) putSet('email_types', stored.value ? stored.value + ',service' : 'service');
  putSet('inst_email_v1', '1');
}
// 4.7 step 6: a 1.5 (or 1.2) Setup -> Email save writes the list it knows, which drops "service". The board and Setup offer it back.
const instEmailOff = () => !!getSet('inst_email_v1') && !getSet('email_types', EMAIL_TYPES_DEFAULT).split(',').includes('service');
route('POST', '/api/inst/restore-email', (ctx) => {
  if (!isOversight(ctx.user)) forbid();
  if (instEmailOff()) {
    putSet('email_types', [...getSet('email_types', EMAIL_TYPES_DEFAULT).split(',').filter(Boolean), 'service'].join(','));
    log(ctx.user, 'inst_email_restored', { detail: 'Service & warranty emails switched back on' });
  }
  q.run(`DELETE FROM settings WHERE key='inst_email_off_told'`); // so a later drop tells the coordinator again
  return { ok: true, email_off: instEmailOff() };
});
// At every start: when "service" has been dropped (a 1.2 Setup save) the coordinator is told once, in plain words (spec 4.7 step 6). The flag
// is cleared by a restore, and by a start that finds the category back, so a second drop is told again. No email is sent from here: the mail
// code is defined further down and has not run yet at start-up.
if (!instEmailOff()) q.run(`DELETE FROM settings WHERE key='inst_email_off_told'`);
else if (!getSet('inst_email_off_told')) {
  const coordinators = q.all(`SELECT id FROM users WHERE active=1 AND role='admin'`).map((r) => r.id);
  notify(coordinators, 'inst_settings', 'Service & warranty emails are switched off until the Email settings include them', 'Open Setup → Email and tick Service & warranty.', '#/setup/email', { deferEmail: true });
  putSet('inst_email_off_told', now());
}

// ---- 4.7 step 5, every start
if (!getSet('inst_first_start')) putSet('inst_first_start', now());
// A warranty's end date where it is empty and the start and the months are known; a device's next service where it is empty and the interval
// and a last service, handover or install date are known. Only empty values are filled, so a typed date is never rewritten.
tx(() => {
  for (const w of q.all(`SELECT id, start_date, months FROM inst_warranties WHERE end_date IS NULL AND start_date IS NOT NULL AND months IS NOT NULL`)) {
    const end = warrantyEnd(w.start_date, w.months);
    if (end) q.run(`UPDATE inst_warranties SET end_date=? WHERE id=? AND end_date IS NULL`, end, w.id);
  }
  for (const dv of q.all(`SELECT id, service_months, COALESCE(NULLIF(last_service_date,''), NULLIF(handover_date,''), NULLIF(install_date,'')) AS base
      FROM inst_devices WHERE next_service_date IS NULL AND service_months IS NOT NULL`)) {
    const next = dv.base ? addMonths(dv.base, dv.service_months) : null;
    if (next) q.run(`UPDATE inst_devices SET next_service_date=? WHERE id=? AND next_service_date IS NULL`, next, dv.id);
  }
});

// ---- 4.6 the settings. Stored with putSet, read and written only through GET/PUT /api/inst/settings (PATCH /api/settings cuts values to 500
// characters and does not know these keys). Each key: its default, its check (returns the normalised text, or throws 400), the label in its
// error message (label) and the label in the note the other coordinator/CEO gets (note): written out, never derived (pre-flight F19).
const timeKey = (label) => (v) => { const s = typeof v === 'string' ? v.trim() : ''; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) bad(`${label} must be a time like 07:00.`); return s; };
const numKey = (label, lo, hi) => (v) => {
  const s = typeof v === 'number' ? String(v) : (typeof v === 'string' ? v.trim() : '');
  if (!/^\d{1,6}$/.test(s) || Number(s) < lo || Number(s) > hi) bad(`${label} must be a whole number from ${lo} to ${hi}.`);
  return String(Number(s));
};
const flagKey = (label) => (v) => { const s = typeof v === 'number' ? String(v) : (typeof v === 'string' ? v.trim() : ''); if (s !== '0' && s !== '1') bad(`${label} must be 0 or 1.`); return s; };
const idList = (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '').split(',').map((x) => x.trim());
const instDefaultDept = (key) => String((q.get(`SELECT id FROM departments WHERE key=?`, key) || {}).id ?? '');
// 4.6 inst_visit_stages. ctx.visitDepts: the departments whose templates may be chosen (the setting as it will be after this save).
const STAGES_READ = 'The visit stages could not be read. Save them again from Setup.', STAGES_CHOOSE = 'Choose stages from the active stage templates.';
function checkVisitStages(v, ctx) {
  if (typeof v !== 'string') bad(STAGES_READ);
  if (v.trim() === '') return '';
  if (v.length > 8000) bad('The visit stages are too long.');
  let o; try { o = JSON.parse(v); } catch { bad(STAGES_READ); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) bad(STAGES_READ);
  const keys = Object.keys(o);
  if (!keys.length || keys.some((k) => k !== '1' && k !== '2')) bad(STAGES_READ);
  const depts = ctx.visitDepts, inList = depts.length ? depts.map(() => '?').join(',') : 'NULL';
  const out = {}, seen = { 1: new Set(), 2: new Set() }, seenItems = { 1: new Set(), 2: new Set() };
  for (const n of ['1', '2']) {
    if (o[n] === undefined) continue;
    const s = o[n]; if (!s || typeof s !== 'object' || Array.isArray(s)) bad(STAGES_READ);
    let on = true;
    if (s.on !== undefined) { if (s.on === true || s.on === 1) on = true; else if (s.on === false || s.on === 0) on = false; else bad(STAGES_READ); }
    let label = '';
    if (s.label !== undefined && s.label !== null) { if (typeof s.label !== 'string') bad(STAGES_READ); label = s.label.trim(); if (label.length > 80) bad('A visit name can be at most 80 characters.'); }
    const mode = s.mode === undefined ? (n === '1' ? 'check' : 'install') : s.mode;
    if (mode !== 'check' && mode !== 'install') bad('Choose Check or Install for each site visit.');
    const items = [], itemTemplates = new Set();
    if (s.items !== undefined) {
      if (!Array.isArray(s.items) || s.items.length > 40) bad(STAGES_CHOOSE);
      for (const it of s.items) {
        const id = it && typeof it === 'object' && !Array.isArray(it) && typeof it.id === 'number' ? it.id : NaN;
        const live = Number.isInteger(id) ? q.get(`SELECT i.id, i.name, i.template_id FROM stage_template_items i JOIN stage_templates t ON t.id=i.template_id WHERE i.id=? AND t.active=1 AND t.department_id IN (${inList})`, id, ...depts) : null;
        if (!live) bad(STAGES_CHOOSE);
        if (seenItems[n].has(live.id)) continue;
        seenItems[n].add(live.id); items.push({ id: live.id, name: live.name }); seen[n].add(nameKey(live.name)); itemTemplates.add(live.template_id);
      }
    }
    const names = [];
    if (s.names !== undefined) {
      if (!Array.isArray(s.names)) bad(STAGES_READ);
      if (s.names.length > 10) bad('Add at most 10 extra stage names to a visit.');
      for (const nm of s.names) {
        const t = typeof nm === 'string' ? nm.trim() : '';
        if (t.length < 1 || t.length > 120) bad('An extra stage name must be 1 to 120 characters.');
        if (seen[n].has(nameKey(t))) continue;
        seen[n].add(nameKey(t)); names.push(t);
      }
    }
    const none = [];
    if (s.none !== undefined) {
      if (!Array.isArray(s.none) || s.none.length > 100) bad(STAGES_CHOOSE);
      for (const t of s.none) {
        if (typeof t !== 'number' || !Number.isInteger(t) || !q.get(`SELECT id FROM stage_templates WHERE id=? AND active=1 AND department_id IN (${inList})`, t, ...depts)) bad(STAGES_CHOOSE);
        if (itemTemplates.has(t)) bad('A template cannot have both a stage and No visit.');
        if (!none.includes(t)) none.push(t);
      }
    }
    out[n] = { on, label, mode, items, names, none };
  }
  // "The same item or nameKey may not appear in both visits" (4.6)
  if (out[1] && out[2] && ([...seenItems[1]].some((id) => seenItems[2].has(id)) || [...seen[1]].some((k) => seen[2].has(k)))) bad('The same stage cannot be in both visits.');
  return JSON.stringify(out);
}
const showStages = (v) => (v ? 'chosen' : 'not chosen yet');
const showOnOff = (v) => (v === '1' ? 'on' : 'off');
const showCloser = (v) => (v === 'ceo' ? 'the CEO only' : 'the coordinator or the CEO');
const showDepts = (v) => String(v).split(',').map((x) => (dept(Number(x)) || {}).name || x).join(', ');
const INST_SETTINGS = {
  inst_visit_stages: { def: '', label: 'Visit stages', note: 'visit stages', show: showStages, check: checkVisitStages },
  inst_visit_departments: { def: instDefaultDept('site'), label: 'Visit departments', note: 'visit departments', show: showDepts, check: (v) => {
    const ids = idList(v);
    if (ids.some((x) => !/^\d{1,9}$/.test(x))) bad('Choose active departments for the site visits.');
    const uniq = [...new Set(ids.map(Number))].sort((a, b) => a - b);
    if (!uniq.length || uniq.some((id) => !activeDept(id))) bad('Choose active departments for the site visits.');
    return uniq.join(',');
  } },
  inst_visit_needs_approval: { def: '1', label: 'Site visits need approval', note: 'site visits need approval', show: showOnOff, check: flagKey('Site visits need approval') },
  inst_coming_up_pct: { def: '80', label: 'Coming up %', note: 'coming up %', check: numKey('Coming up %', 50, 99) },
  inst_visit1_by_days: { def: '3', label: 'Visit by days', note: 'visit by days', check: numKey('Visit by days', 1, 10) },
  inst_warranty_alert_days: { def: '30', label: 'Warranty alert days', note: 'warranty alert days', check: numKey('Warranty alert days', 7, 120) },
  inst_warranty_final_days: { def: '7', label: 'Final reminder days', note: 'final reminder days', check: numKey('Final reminder days', 0, 30) },
  inst_mkroots_warranty_months: { def: '0', label: 'MK Roots warranty months', note: 'MK Roots warranty months', check: numKey('MK Roots warranty months', 0, 60) },
  inst_service_lead_days: { def: '14', label: 'Service reminder days', note: 'service reminder days', check: numKey('Service reminder days', 0, 60) },
  inst_close_unsigned_by: { def: 'oversight', label: 'Who may close without sign-off', note: 'who may close without sign-off', show: showCloser, ceoOnly: true,
    ceoMsg: 'Only the CEO can change who may close a job without sign-off.',
    check: (v) => { const s = typeof v === 'string' ? v.trim() : ''; if (s !== 'oversight' && s !== 'ceo') bad('Who may close without sign-off must be oversight or ceo.'); return s; } },
  inst_stopped_reminder_hours: { def: '2', label: 'Clinic stopped reminder hours', note: 'clinic stopped reminder hours', check: numKey('Clinic stopped reminder hours', 1, 12) },
  inst_morning_time: { def: '07:00', label: 'Morning alert time', note: 'morning alert time', check: timeKey('Morning alert time') },
  inst_quiet_from: { def: '20:00', label: 'Quiet hours start', note: 'quiet hours start', check: timeKey('Quiet hours start') },
  inst_quiet_to: { def: '08:00', label: 'Quiet hours end', note: 'quiet hours end', check: timeKey('Quiet hours end') },
  inst_photo_min_before: { def: '1', label: 'Minimum before photos', note: 'minimum before photos', check: numKey('Minimum before photos', 1, 3) },
  inst_photo_min_after: { def: '1', label: 'Minimum after photos', note: 'minimum after photos', check: numKey('Minimum after photos', 1, 3) },
  inst_order_department: { def: instDefaultDept('reception'), label: 'Parts orders go to', note: 'parts orders go to', show: showDepts, check: (v) => {
    const s = typeof v === 'number' ? String(v) : (typeof v === 'string' ? v.trim() : '');
    if (!/^\d{1,9}$/.test(s) || !activeDept(Number(s)) || !deptMods(Number(s)).includes('requests')) bad('Choose a department that has Requests.');
    return String(Number(s));
  } },
  site_offline_app: { def: '1', label: 'Site offline app', note: 'site offline app', show: showOnOff, check: flagKey('Site offline app') },
};
const instSetting = (key) => getSet(key, INST_SETTINGS[key].def);
// The Installation settings that name this department (a stored value only; a default is not a choice). deptUsage counts the same two keys.
function deptSettingsUse(id) {
  const out = [];
  if (getSet('inst_order_department') === String(id)) out.push(INST_SETTINGS.inst_order_department.label);
  if (getSet('inst_visit_departments').split(',').includes(String(id))) out.push(INST_SETTINGS.inst_visit_departments.label);
  return out;
}
// F12: what Setup's preview line needs: the live, non-lab projects of the visit departments that are not delivered (in progress), and how
// many of those have already started (left brief, or a stage above 0%).
function instPreview() {
  const ids = String(instSetting('inst_visit_departments')).split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0);
  if (!ids.length) return { in_progress: 0, started: 0 };
  const rows = q.all(`SELECT id FROM projects WHERE department_id IN (${ids.map(() => '?').join(',')}) AND archived=0 AND COALESCE(job_type,'')<>'lab' AND phase<>'delivered'`, ...ids);
  return { in_progress: rows.length, started: rows.filter((r) => projectStarted(r.id)).length };
}
route('GET', '/api/inst/settings', (ctx) => {
  if (!isOversight(ctx.user)) forbid();
  const o = {}; for (const k of Object.keys(INST_SETTINGS)) o[k] = instSetting(k);
  o.stages_set_at = getSet('inst_visit_stages_set_at', '');
  o.email_off = instEmailOff();
  o.tools_off = instToolsOff(); // 4.7 step 6, tools
  o.preview = instPreview();
  return o;
});
route('PUT', '/api/inst/settings', (ctx) => {
  const user = ctx.user; if (!isOversight(user)) forbid();
  const b = ctx.body; if (!b || typeof b !== 'object' || Array.isArray(b)) bad('Send the settings to save.');
  const keys = Object.keys(b);
  for (const k of keys) if (!Object.hasOwn(INST_SETTINGS, k)) bad('That setting does not exist.');
  // every sent key is checked first (the visit departments before the stages, which are chosen from their templates); nothing is saved until all pass
  const next = {}, check = (k, c) => { const spec = INST_SETTINGS[k]; next[k] = spec.check(b[k], c); if (spec.ceoOnly && user.role !== 'ceo' && next[k] !== instSetting(k)) forbid(spec.ceoMsg); };
  if (keys.includes('inst_visit_departments')) check('inst_visit_departments', {});
  const visitDepts = String(next.inst_visit_departments ?? instSetting('inst_visit_departments')).split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0);
  for (const k of keys) if (k !== 'inst_visit_departments') check(k, { visitDepts });
  // M-4: new visit departments while stages are stored: stages that no longer fit the list (their templates belong to a department that left it)
  // are cleared, and the note says so
  let cleared = false;
  if (next.inst_visit_departments !== undefined && next.inst_visit_departments !== instSetting('inst_visit_departments') && !keys.includes('inst_visit_stages') && instSetting('inst_visit_stages')) {
    try { checkVisitStages(instSetting('inst_visit_stages'), { visitDepts }); } catch (e) { if (!(e instanceof HttpError)) throw e; next.inst_visit_stages = ''; cleared = true; }
  }
  const all = cleared ? [...keys, 'inst_visit_stages'] : keys;
  const changed = all.filter((k) => next[k] !== instSetting(k)), mails = [];
  tx(() => {
    for (const k of changed) {
      const spec = INST_SETTINGS[k], show = spec.show || ((x) => x), was = instSetting(k);
      const stages = k === 'inst_visit_stages';
      // Task 13 (6.11 "no bursts"): projects already started get their start first, and the stages count from strictly after it, so those
      // projects are listed for oversight, never given a visit by Roots
      const started = stages ? stampStarts() : null;
      putSet(k, next[k]);
      if (stages) putSet('inst_visit_stages_set_at', stampAfter(started));
      // the log keeps the real old and new values (for the stages their JSON); the note says it in plain words
      log(user, 'inst_settings', { detail: stages ? `${k}: ${was || '(not chosen yet)'} → ${next[k] || '(cleared)'}${cleared ? ' (visit departments changed)' : ''}` : `${k}: ${show(was)} → ${show(next[k])}` });
      const line = stages ? (cleared ? 'visit stages cleared because the visit departments changed' : (was && next[k] ? 'visit stages changed' : `visit stages ${show(was)} → ${show(next[k])}`)) : `${spec.note} ${show(was)} → ${show(next[k])}`;
      if (!stages && show(was) === show(next[k])) continue; // nothing a person would see changed
      const m = notify(oversightIds(), 'inst_settings', `${user.name} changed Setup → Installation: ${line}`, '', '#/setup/installation', user.id, { deferEmail: true });
      if (typeof m === 'function') mails.push(m);
    }
  });
  sendLater(mails);
  if (changed.includes('inst_visit_departments')) sendLater(instLinkAll()); // 4.4: the link rows of the new visit departments' projects
  return { ok: true, changed };
});

// ---- 3.6, 14.3 the three tools. inst_jobs and inst_register (Jobs, Clinics & devices) live in one department only, the Installation home;
// inst_intake (Service calls) in any department that takes calls. All three ship switched off (R-5): with none on, every Installation route
// below refuses everyone, the coordinator and CEO included, and /api/me says nothing about Installation.
const INST_HOME_TOOLS = ['inst_jobs', 'inst_register'];
const hasMod = (mods, m) => String(mods || '').split(',').includes(m);
const holdsInstHome = (mods) => INST_HOME_TOOLS.some((m) => hasMod(mods, m));
const INST_HOME_SQL = `SELECT id, key FROM departments WHERE active=1 AND instr(','||modules||',', ',inst_jobs,')>0 ORDER BY (key='installation') DESC, sort, id LIMIT 1`;
// The one active department that holds Jobs (key installation by default; if a hand edit ever left two, the installation one). Every link is built from it.
const instHomeId = () => { const r = q.get(INST_HOME_SQL); return r ? r.id : null; };
const instOn = () => instHomeId() != null;
// Active users of the home department, whatever their role (there is no lead: every engineer hears every Installation alert; never deptHeads()).
const instPeople = () => { const h = instHomeId(); return h == null ? [] : canSignInIds(q.all(`SELECT id, role, email FROM users WHERE active=1 AND department_id=?`, h)); };
// The coordinator and CEO can use every tool while Installation is on; everyone else only a tool their department holds (Jobs and Clinics &
// devices only in the home department, Service calls in any department).
function hasTool(u, tool) {
  if (!u) return false;
  const home = instHomeId(); if (home == null) return false;
  if (isOversight(u)) return true;
  if (u.department_id == null) return false;
  if (INST_HOME_TOOLS.includes(tool)) return u.department_id === home && deptMods(home).includes(tool);
  return tool === 'inst_intake' && deptMods(u.department_id).includes('inst_intake');
}
const instTool = (u, tool) => { if (!hasTool(u, tool)) forbid('This tool is not switched on for your department.'); };
// An engineer: an active person of the home department who has the route group's tool (inst_register: register and import routes;
// inst_jobs: job, visit and site-visit routes). The coordinator and CEO are not engineers; routes that allow them say so.
const isEngineer = (u, tool) => !!u && !!u.active && u.department_id != null && u.department_id === instHomeId() && hasTool(u, tool);
// Reception (any department with Service calls), never the coordinator or CEO; for a job, only calls its own department sent.
const isRec = (u, j) => !!u && !!u.active && !isOversight(u) && hasTool(u, 'inst_intake') && (j == null || (j.from_department_id != null && j.from_department_id === u.department_id));
// The coordinator and CEO, while Installation is on. Every helper below uses this instead of isOversight(), so the off state (nothing of
// Installation for anyone, oversight included) is decided here and nowhere else.
const instAdmin = (u) => !!u && isOversight(u) && instOn();
const canSeeJobFull = (u, _j) => instAdmin(u) || isEngineer(u, 'inst_jobs'); // every job, in full (the job itself does not matter)
const canSeeCall = (u, j) => !canSeeJobFull(u, j) && isRec(u, j); // the 3.3 summary view only
// Approval is the coordinator's or the CEO's (whoever acts first), never on a plan they wrote themselves. No lead approves (spec 3.1, 3.2).
const canDecidePlan = (u, plan) => instAdmin(u) && u.id !== plan.author_id;
const canBook = (u) => instAdmin(u);
const bookedOn = (uid, vid, roles = ['booked']) => !!q.get(`SELECT 1 FROM inst_visit_people WHERE visit_id=? AND user_id=? AND removed_at IS NULL AND role IN (${roles.map(() => '?').join(',')})`, vid, uid, ...roles);
const canWorkVisit = (u, v) => instAdmin(u) || (isEngineer(u, 'inst_jobs') && bookedOn(u.id, v.id));
// A report that arrives anyway, for the coordinator to accept: 'not_booked' (an engineer not booked on the visit) or 'left_installation' (booked
// on it or went, no longer in the home department, the visit no more than 14 days ago; never the coordinator or CEO); null when neither
// applies. While the tools are off for every department: 'tools_off' (nothing is accepted then).
function canSendLateReport(u, v) {
  const home = instHomeId(); if (home == null) return 'tools_off';
  if (!u || isOversight(u)) return null;
  if (isEngineer(u, 'inst_jobs')) return bookedOn(u.id, v.id) ? null : 'not_booked';
  if (u.department_id !== home && bookedOn(u.id, v.id, ['booked', 'went'])) {
    const since = localDay(new Date(Date.now() - 14 * 864e5));
    if (String(v.planned_date || '') >= since) return 'left_installation';
  }
  return null;
}
const instVisitDepts = () => String(instSetting('inst_visit_departments')).split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0);
// R-6: Installation's summary view of another department's project: a live, non-lab project of a visit department that has a link row, or any
// project a device or job of the register names through its (validated) project_id.
function canSeeInstProject(u, p) {
  if (instAdmin(u)) return true;
  if (!isEngineer(u, 'inst_jobs') && !isEngineer(u, 'inst_register')) return false;
  if (!p.archived && p.job_type !== 'lab' && instVisitDepts().includes(p.department_id) && q.get(`SELECT 1 FROM inst_project_links WHERE project_id=?`, p.id)) return true;
  return !!q.get(`SELECT 1 FROM inst_devices WHERE project_id=? UNION ALL SELECT 1 FROM inst_jobs WHERE project_id=? LIMIT 1`, p.id, p.id);
}
// Review I-1 (R-6 scope): the details text and the papers of a project are read by Installation only for projects of the visit departments or
// of the Installation home itself. A project of any other department that oversight linked for the register shows its name, doctor and phase.
const instReadsAll = (p) => instVisitDepts().includes(p.department_id) || p.department_id === instHomeId();
// The site-visit tag on a project's stages: the project's own department (and oversight), for projects of the visit departments; nobody while off.
// Task 13 fix round 1 M-4 (deviation c, spec 3.3 "the project's own department"): also a project of another department that oversight linked
// with its site visits on.
const canSeeTag = (u, p) => instOn() && canAccessDept(u, p.department_id) && (instVisitDepts().includes(p.department_id)
  || !!q.get(`SELECT 1 FROM inst_project_links WHERE project_id=? AND visits='on'`, p.id));
// the departments whose projects may carry the tag: the visit departments, and any department with a linked project whose visits are on
const instTagDepts = () => [...new Set([...instVisitDepts(), ...q.all(`SELECT DISTINCT p.department_id d FROM inst_project_links l JOIN projects p ON p.id=l.project_id
  WHERE l.visits='on' AND p.archived=0`).map((r) => r.d)])];

// Setup's rules for the three tools, checked on the FINAL state of a save (the departments as they will be once every entry of the batch is
// written; a single-department save is a batch of one). entries: [[department row, its checked changes]]. Returns null, or [department id,
// name, message]: the department to name (a saved one when it is one of them).
//  - One department only (14.3): a save that would leave Jobs or Clinics & devices on two active departments is refused. The one kept is the
//    installation department (else the first in order); the department named is a saved one that would hold them besides it. A database that
//    holds two (a hand edit) can be fixed in one whole-page save that leaves one; any save that keeps both is refused. Moving the tools to
//    another department in one save is allowed (the final state has one).
//  - Ruling I-2 (Task 4 review): Clinics & devices and Service calls need Jobs on in some department; a saved department that would hold
//    either while no department holds Jobs is refused.
// A save "touches" the tools when it changes a saved department's Installation keys or switches the department on or off; a save that does
// neither (a rename, a colour, another tool) of a department outside the problem is never refused for what the database already holds.
const instKeys = (mods) => String(mods || '').split(',').filter((m) => m.startsWith('inst_')).join(',');
function instToolRules(entries) {
  const all = new Map(q.all(`SELECT id, key, name, sort, modules, active FROM departments`).map((x) => [x.id, { ...x }]));
  for (const [d, c] of entries) all.set(d.id, { ...all.get(d.id), modules: c.modules, active: c.active });
  const saved = new Set(entries.map(([d]) => d.id)), live = [...all.values()].filter((x) => x.active);
  const touches = entries.some(([d, c]) => instKeys(d.modules) !== instKeys(c.modules) || Number(d.active) !== Number(c.active));
  const pick = (list) => list.find((x) => saved.has(x.id)) || (touches ? list[0] : null);
  const holders = live.filter((x) => holdsInstHome(x.modules)).sort((a, b) => Number(b.key === 'installation') - Number(a.key === 'installation') || a.sort - b.sort || a.id - b.id);
  if (holders.length > 1) { const off = pick(holders.slice(1)) || (holders.slice(1).length && saved.has(holders[0].id) ? holders[1] : null); if (off) return [off.id, off.name, 'Jobs and Clinics & devices can be on in one department only.']; }
  if (!live.some((x) => hasMod(x.modules, 'inst_jobs'))) {
    const off = pick(live.filter((x) => hasMod(x.modules, 'inst_register') || hasMod(x.modules, 'inst_intake')));
    if (off) return [off.id, off.name, 'Switch Jobs on for a department first.'];
  }
  return null;
}
// After every department save: what the tools-off catch needs to put things back (4.7 step 6). inst_tools_on_at once Jobs is on somewhere,
// inst_tools_home its department, inst_intake_depts the departments with Service calls. While the tools are off for every department (a 1.2
// save dropped them) the remembered lists are left as they are, so Restore can still put them back.
function instAfterDeptSave() {
  const home = q.get(INST_HOME_SQL);
  // inst_on_since (review I-3): when the tools last went on. A 1.6 save that leaves them off clears it, so switching them on again starts a new
  // period; the link sweep back-dates armed_at only for projects created after it (made while 1.5/1.2 ran, a rollback), never for projects
  // made while the tools were simply off.
  if (!home) { q.run(`DELETE FROM settings WHERE key='inst_on_since'`); return; }
  if (!getSet('inst_on_since')) putSet('inst_on_since', now());
  if (!getSet('inst_tools_on_at')) putSet('inst_tools_on_at', now());
  putSet('inst_tools_home', home.key);
  putSet('inst_intake_depts', q.all(`SELECT key FROM departments WHERE active=1 AND instr(','||modules||',', ',inst_intake,')>0 ORDER BY sort, id`).map((r) => r.key).join(','));
  q.run(`DELETE FROM settings WHERE key='inst_tools_off_told'`);
}
// The tools-off catch (4.7 step 6, R-5): Jobs was switched on once, and now no active department holds it.
const instToolsOff = () => !!getSet('inst_tools_on_at') && !instOn();
// At every start: the coordinator is told once (a normal note). The flag is cleared when the tools are on again (a start, a save or Restore),
// so a later drop is told again. No email from here (the mail code further down has not run at start-up), as for the email catch above.
if (!instToolsOff()) q.run(`DELETE FROM settings WHERE key='inst_tools_off_told'`);
else if (!getSet('inst_tools_off_told')) {
  // the same query as coordinatorIds(), which is a const defined further down and cannot be called yet at start-up: keep the two the same
  // (with no active coordinator, nobody is told)
  const coordinators = q.all(`SELECT id FROM users WHERE active=1 AND role='admin'`).map((r) => r.id);
  notify(coordinators, 'inst_settings', 'Installation tools are switched off for every department — switch them back on?', 'Open Setup → Departments & tools to switch Jobs and Clinics & devices back on, or leave them off.', '#/setup/departments', { deferEmail: true });
  putSet('inst_tools_off_told', now());
}
const addTool = (id, tool) => { const d = dept(id); if (!d || hasMod(d.modules, tool)) return false; const m = (d.modules || DEFAULT_MODULES).split(',').filter(Boolean).concat(tool);
  q.run(`UPDATE departments SET modules=? WHERE id=?`, ALL_MODULES.filter((x) => m.includes(x)).concat(m.filter((x) => !ALL_MODULES.includes(x))).join(','), id); return true; };
// Restore: Jobs and Clinics & devices back on the department that held them, Service calls on each department that had it. Additive only.
route('POST', '/api/inst/restore-tools', (ctx) => {
  if (!isOversight(ctx.user)) forbid();
  if (instToolsOff()) {
    const home = q.get(`SELECT id FROM departments WHERE key=? AND active=1`, getSet('inst_tools_home', 'installation')) || q.get(`SELECT id FROM departments WHERE key='installation' AND active=1`);
    if (!home) throw new HttpError(409, 'The department that held the Installation tools is gone. Switch them on in Setup → Departments & tools.');
    // one department only: while the tools were off, Clinics & devices may have been put on another department by hand
    const other = q.all(`SELECT name, modules FROM departments WHERE active=1 AND id<>?`, home.id).find((x) => holdsInstHome(x.modules));
    if (other) throw new HttpError(409, `${other.name} has Clinics & devices switched on. Switch it off there first, then switch the Installation tools back on.`);
    tx(() => {
      for (const t of INST_HOME_TOOLS) addTool(home.id, t);
      for (const key of getSet('inst_intake_depts').split(',').filter(Boolean)) { const r = q.get(`SELECT id FROM departments WHERE key=? AND active=1`, key); if (r) addTool(r.id, 'inst_intake'); }
      instAfterDeptSave();
      log(ctx.user, 'inst_tools_restored', { entity_type: 'department', entity_id: home.id, department_id: home.id, detail: 'Installation tools switched back on' });
    });
  }
  return { ok: true, tools_off: instToolsOff() };
});
// "Leave them off": the catch forgets that the tools were ever on, until a save switches Jobs on again.
route('POST', '/api/inst/tools-leave-off', (ctx) => {
  if (!isOversight(ctx.user)) forbid();
  if (getSet('inst_tools_on_at')) {
    q.run(`DELETE FROM settings WHERE key IN ('inst_tools_on_at','inst_tools_off_told')`);
    log(ctx.user, 'inst_tools_left_off', { detail: 'Installation tools left switched off' });
  }
  return { ok: true, tools_off: instToolsOff() };
});

// ---- 14.9 the alert registries. The entity types of Installation's notifications: each is accepted by POST /api/notifications/read (OPEN_TYPES),
// so opening it clears its urgent alerts, and is cleared for everyone with clearMajor(type, id) when it is dealt with. Seen by records inst_job.
//   inst_job:<job>       new job, passed call, put back, engineer-opened job; the job-still-New reminder   (taken, sent on, cancelled or declined)
//   inst_plan:<plan>     plan to approve, plan returned, plan reminder                                    (decided, withdrawn or superseded)
//   inst_book:<plan>     "Book the visit"; the approved-not-booked reminder                               (a visit booked under it, or the job cancelled)
//   inst_visit:<visit>   booked for you, ask to move, could not, needs decision, report missing, sign later (moved or kept, decided, reported, signed)
//   inst_device:<device> device left switched off as unsafe                                               (back In use, or marked handled)
//   inst_line:<line>     part not available                                                               (in hand or not needed, new version approved, job cancelled)
//   inst_alert:<alert>   warranty and service alerts                                                      (answered or auto-closed)
const INST_ENTITY_TYPES = ['inst_job', 'inst_plan', 'inst_book', 'inst_visit', 'inst_device', 'inst_line', 'inst_alert'];
// Links (no new #/x view: an unknown view would be open to everyone). linkGate's dept and project branches gate them: the home department (and
// oversight) for Jobs and Clinics & devices, the caller's own department for Service calls, the project's department for the stage tag.
// While the tools are off for every department each builder returns null (never '#/dept/null/…'); instNotify then tells nobody.
const instLink = {
  job: (id) => { const h = instHomeId(); return h == null ? null : `#/dept/${h}/inst_jobs?item=${Number(id)}`; },
  register: (query = '') => { const h = instHomeId(); return h == null ? null : `#/dept/${h}/inst_register${query ? '?' + query : ''}`; },
  call: (deptId, id) => (instOn() && deptId != null ? `#/dept/${Number(deptId)}/inst_intake?item=${Number(id)}` : null),
  stages: (projectId) => (instOn() ? `#/project/${Number(projectId)}/levels` : null),
};
// notify() for Installation: a null link (the tools are off) sends nothing; with deferEmail it still returns a mail function (a no-op) so callers
// can collect it as usual.
const instNotify = (ids, type, title, body, link, ...rest) => {
  if (link == null) { const o = rest.find((x) => x && typeof x === 'object'); return o && o.deferEmail ? () => {} : undefined; }
  return notify(ids, type, title, body, link, ...rest);
};
// Seen by (C8): the sender of the call and the people of both departments involved (with no lead, none of them but oversight see the list).
const instJobSeen = (j) => ({ author: j.created_by, depts: [j.from_department_id, instHomeId()] });

// ---- the register, part I (Task 6; spec 4.4, 4.8 Register, 6.12, 7.1-7.2, 8.7, 14.6.12): clinics, devices, warranties, their histories, search
// and Reception's lookup. Nothing is deleted: a wrong row is voided (who, when, why) or merged; the two histories (inst_clinic_events,
// inst_device_events) are only ever added to. Every route asks the Task 4 helpers who may act, so the off state and the tool rules live there.
const INST_NO_TOOL = 'This tool is not switched on for your department.';
const regAccess = (u) => instAdmin(u) || isEngineer(u, 'inst_register'); // the coordinator and CEO, and the engineers with Clinics & devices
const instReg = (u) => { if (!regAccess(u)) forbid(INST_NO_TOOL); };
const instOver = (u) => { if (!instAdmin(u)) forbid('Only the coordinator or CEO can do this.'); };
// R-14: the risky routes that 1.5's fresh two-step code will guard. 1.6 has no step-up; this list is where 1.5 wires it.
const INST_STEP_UP = ['POST /api/inst/clinics/:id/void', 'POST /api/inst/clinics/:id/merge', 'POST /api/inst/devices/:id/void', 'POST /api/inst/devices/:id/merge',
  'POST /api/inst/imports/:id/undo', 'DELETE /api/inst/photos/:id', 'PUT /api/inst/settings inst_close_unsigned_by'];
const CLINIC_KINDS = ['clinic', 'lab', 'hospital', 'other'];
const DEVICE_STATUS = { planned: 'Planned', delivered: 'Delivered', in_use: 'In use', out_of_service: 'Out of service', at_agent: 'At the agent', removed: 'Removed', replaced: 'Replaced' };
// 14.6.1 Device moves; any status may also go to removed or to replaced (with the device that replaced it)
const DEVICE_MOVES = { planned: ['delivered', 'in_use'], delivered: ['in_use'], in_use: ['out_of_service', 'at_agent'], out_of_service: ['in_use'], at_agent: ['in_use'] };
const W_KINDS = ['manufacturer', 'mkroots', 'contract', 'extended', 'part'];
const W_BASIS = ['install', 'handover', 'invoice', 'delivery', 'activation', 'manual'];
const W_SCOPE = ['parts_labour', 'parts_only', 'labour_only', 'unknown'];
const BASIS_COL = { install: 'install_date', handover: 'handover_date', invoice: 'invoice_date', delivery: 'delivery_date' };
const DATE_WORD = { install_date: 'install date', handover_date: 'handover date', invoice_date: 'invoice date', delivery_date: 'delivery date' };
// Builder's choices (the spec names the columns, not their values): what the "unknown"-by-default device fields may hold.
const DEVICE_ENUMS = {
  supplied_by: ['mkroots', 'other_company', 'clinic', 'unknown'], channel: ['agent', 'direct', 'second_hand', 'unknown'], installed_by: ['mkroots', 'agent', 'other', 'unknown'],
  power_protection: ['stabiliser', 'ups', 'both', 'none', 'unknown'], earthing_checked: ['yes', 'no', 'unknown'], water_source: ['mains', 'distilled', 'ro', 'bottle', 'none', 'unknown'],
  service_by: ['mkroots', 'agent', 'other_company', 'either', 'unknown'],
};
const COUNTER_KINDS = ['hours', 'cycles', 'exposures'];
const OPEN_JOB = `status NOT IN ('done','closed_unsigned','declined','cancelled')`;
const LIVE_DEVICE = `voided_at IS NULL AND merged_into IS NULL`;
const XRAY_MOVE = 'Moving X-ray equipment usually needs the agent to recalibrate it, may affect the warranty, and may need a new Ministry of Health licence.';
// A new updated_at that is always later than the one it replaces, so two saves in the same millisecond still tell a stale edit apart.
const stampAfter = (prev) => { const t = now(); return prev && t <= prev ? new Date(Date.parse(prev) + 1).toISOString() : t; };
const insertRow = (table, o) => { const k = Object.keys(o); return Number(q.run(`INSERT INTO ${table} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, ...k.map((x) => o[x])).lastInsertRowid); };
const updateRow = (table, id, o) => { const k = Object.keys(o); if (k.length) q.run(`UPDATE ${table} SET ${k.map((x) => x + '=?').join(',')} WHERE id=?`, ...k.map((x) => o[x]), id); };
// old -> new of the fields that changed (the detail of every edited / warranty_changed event)
const diffOf = (before, after, fields) => { const d = {}; for (const f of fields) if ((before[f] ?? null) !== (after[f] ?? null)) d[f] = { old: before[f] ?? null, new: after[f] ?? null }; return d; };
const flag = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);
const reasonOf = (v, max = 1000) => { const r = str(v, max); if (!r) bad('Say why.'); return r; };
// A day of the register (spec 8.7): a real day, not before 1990, and (unless it may be ahead: expected dates, warranty ends, next services) not
// in the future. Arabic-Indic and Persian digits are read as Western ones.
function instDate(v, label, { future = false } = {}) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') bad(`${label} is not a real date.`);
  const s = westernDigits(v).trim(); if (!s) return null;
  if (!instRealDay(s)) bad(`${label} is not a real date.`);
  if (s < '1990-01-01') bad(`${label} cannot be before 1990.`);
  if (!future && s > localDay()) bad(`${label} cannot be in the future.`);
  return s;
}
const instCategories = () => new Map(q.all(`SELECT * FROM inst_categories ORDER BY sort, key`).map((c) => [c.key, c]));
const alertDaysNow = () => Number(instSetting('inst_warranty_alert_days')) || 30;

// -- clinics
function clinicEvent(clinicId, action, o = {}) {
  q.run(`INSERT INTO inst_clinic_events (clinic_id,action,note,detail,other_clinic_id,project_id,import_id,user_id,source,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    clinicId, action, o.note || '', o.detail == null ? null : JSON.stringify(o.detail), o.other_clinic_id ?? null, o.project_id ?? null, o.import_id ?? null,
    o.user ? o.user.id : null, o.source || 'manual', now());
}
const CLINIC_FIELDS = ['kind', 'name', 'doctor', 'phone', 'phone2', 'address', 'area', 'city', 'map_link', 'hours', 'notes', 'check_details'];
// mode 'manual': every field; 'call' (Reception, while sending a call): name, doctor, phone and area only, flagged "check details" (spec 4.8).
function validateClinic(b, mode = 'manual') {
  const o = b && typeof b === 'object' ? b : {};
  const name = cleanName(typeof o.name === 'string' ? o.name : '');
  if (!name) bad('Fill in the clinic name.');
  if (name.length > 200) bad('The clinic name can be at most 200 characters.');
  const row = { name, doctor: cleanName(str(o.doctor, 400)).slice(0, 200), phone: westernDigits(str(o.phone, 40)), area: cleanName(str(o.area, 120)) };
  if (mode === 'call') return { ...row, kind: 'clinic', phone2: '', address: '', city: '', map_link: '', hours: '', notes: '', check_details: 1, source: 'call' };
  const kind = o.kind == null || o.kind === '' ? 'clinic' : o.kind;
  if (!CLINIC_KINDS.includes(kind)) bad('Choose the kind: clinic, lab, hospital or other.');
  const map = str(o.map_link, 2000);
  if (map && !/^https?:\/\/\S+$/i.test(map)) bad('The map link must start with http:// or https://.');
  if (map.length > 500) bad('The map link can be at most 500 characters.');
  return { ...row, kind, phone2: westernDigits(str(o.phone2, 40)), address: str(o.address, 500), city: cleanName(str(o.city, 120)), map_link: map,
    hours: str(o.hours, 200), notes: str(o.notes, 2000), check_details: flag(o.check_details), source: 'manual' };
}
// The duplicate guard (4.4): the same nameKey(name), the same phone (either phone against either), or the same doctor and city.
function possibleClinics(c, exceptId = 0) {
  const nk = nameKey(c.name), pk = [phoneKey(c.phone), phoneKey(c.phone2)].filter(Boolean), dk = nameKey(c.doctor), ck = nameKey(c.city);
  return q.all(`SELECT id, name, doctor, phone, phone_key, phone2_key, city FROM inst_clinics WHERE active=1 AND voided_at IS NULL AND id<>? ORDER BY id`, exceptId)
    .filter((x) => (nk && nameKey(x.name) === nk) || (pk.length && (pk.includes(x.phone_key) || pk.includes(x.phone2_key))) || (dk && ck && nameKey(x.doctor) === dk && nameKey(x.city) === ck))
    .slice(0, 10).map(({ id, name, doctor, phone }) => ({ id, name, doctor, phone }));
}
const clinicById = (id) => (id ? q.get(`SELECT * FROM inst_clinics WHERE id=?`, id) : null);
// A clinic new work is written to: it must exist and not be voided; a merged clinic gives way to the one it was merged into (spec 6.13).
function clinicForWrite(id) {
  let c = clinicById(id); if (!c) notFound('Clinic not found.');
  for (let i = 0; c.merged_into && i < 20; i++) c = clinicById(c.merged_into);
  if (c.voided_at) throw new HttpError(409, 'This clinic was removed — ask the coordinator.');
  return c;
}
// A clinic changed in place (edit, merge, void): it must be the live row itself.
function clinicItself(id) {
  const c = clinicById(id); if (!c) notFound('Clinic not found.');
  if (c.voided_at) throw new HttpError(409, 'This clinic was removed — ask the coordinator.');
  if (c.merged_into) throw new HttpError(409, `This clinic was merged into ${clinicNo(c.merged_into)}.`);
  return c;
}
const clinicOut = (c) => ({ id: c.id, no: clinicNo(c.id), kind: c.kind, name: c.name, doctor: c.doctor, phone: c.phone, phone2: c.phone2, address: c.address, area: c.area,
  city: c.city, map_link: c.map_link, hours: c.hours, notes: c.notes, check_details: c.check_details, source: c.source, active: c.active, merged_into: c.merged_into,
  voided_at: c.voided_at, void_reason: c.void_reason, created_at: c.created_at, updated_at: c.updated_at });

// -- devices
function deviceEvent(deviceId, action, o = {}) {
  return Number(q.run(`INSERT INTO inst_device_events (device_id,event_date,action,note,detail,job_id,visit_id,import_id,user_id,source,client_created_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    deviceId, o.event_date || localDay(), action, o.note || '', o.detail == null ? null : (typeof o.detail === 'string' ? o.detail : JSON.stringify(o.detail)),
    o.job_id ?? null, o.visit_id ?? null, o.import_id ?? null, o.user ? o.user.id : null, o.source || 'manual', o.client_created_at || null, now()).lastInsertRowid);
}
// The fields a device form sends (create and PATCH). status, clinic_id and the verification fields have their own routes.
const DEVICE_FIELDS = ['category', 'brand', 'model', 'serial', 'serial_unknown', 'udi', 'year_made', 'room', 'parent_id', 'supplied_by', 'channel', 'agent_name', 'agent_phone',
  'invoice_no', 'invoice_date', 'delivery_date', 'install_date', 'expected_delivery_date', 'expected_install_date', 'handover_date', 'installed_by', 'installer_names',
  'firmware', 'it_note', 'power_protection', 'earthing_checked', 'water_source', 'site_needs', 'xray_licence_no', 'xray_licence_expiry', 'xray_last_qa', 'service_months',
  'service_by', 'last_service_date', 'next_service_date', 'item_code', 'notes'];
const DEVICE_DIFF = [...DEVICE_FIELDS.filter((f) => f !== 'serial_unknown'), 'serial_unknown', 'counter_kind', 'project_id'];
// validateDevice(b, { mode, fixed, clinic, current, reason }) -> { row, warnings }. mode 'manual' (Add device, 8.7): category, brand, model,
// serial (or "Serial unknown"), room and status are required. mode 'import': what is missing gets its default with a warning (Task 15).
// fixed: an import's Fixed values, which win. current: the stored device (PATCH; its status stays). reason: why the interval was taken away,
// or why the next service is so far away.
function validateDevice(b0, { mode = 'manual', fixed = {}, clinic = null, current = null, reason = '' } = {}) {
  const b = { ...(b0 && typeof b0 === 'object' ? b0 : {}), ...fixed }, warnings = [], imp = mode === 'import';
  const need = (field, fallback, warning) => { if (imp) { warnings.push(warning); return fallback; } return bad(`Fill in the ${field}.`); };
  if (!clinic) bad('Fill in the clinic.');
  const cats = instCategories();
  let category = str(b.category, 40);
  const brand0 = cleanName(str(b.brand, 240)).slice(0, 120), model0 = cleanName(str(b.model, 240)).slice(0, 120);
  if (imp && !category && !brand0 && !model0) bad('Say what the device is: a category, brand or model.');
  if (!category) category = need('category', 'other', 'No category: saved as Other.');
  else if (!cats.has(category) || (!cats.get(category).active && !(current && current.category === category))) {
    if (imp) { warnings.push(`Unknown category "${category}": saved as Other.`); category = 'other'; } else bad('Choose a device category from the list.');
  }
  const cat = cats.get(category) || { service_months: null, needs: '', counter_kind: null, xray: 0 };
  const brand = brand0 || need('brand', '', 'No brand.'), model = model0 || need('model', '', 'No model.');
  const serial = westernDigits(str(b.serial, 120));
  let serialUnknown = serial ? 0 : flag(b.serial_unknown);
  if (!serial && !serialUnknown) { need('serial', '', 'No serial: saved as Serial unknown.'); serialUnknown = 1; }
  const room = str(b.room, 60) || need('room', 'Other', 'No room: saved as Other.');
  let status = current ? current.status : b.status;
  if (!current) {
    if (status === undefined || status === null || status === '') status = need('status', 'in_use', 'No status: saved as In use.');
    else if (!Object.hasOwn(DEVICE_STATUS, status) || status === 'replaced') { if (imp) { warnings.push('Unknown status: saved as In use.'); status = 'in_use'; } else bad('Choose a device status from the list.'); }
  }
  const D = (k, label, future = false) => instDate(b[k], label, { future });
  const dates = { invoice_date: D('invoice_date', 'Invoice date'), delivery_date: D('delivery_date', 'Delivery date'), install_date: D('install_date', 'Install date'),
    handover_date: D('handover_date', 'Handover date'), last_service_date: D('last_service_date', 'Last service date'),
    expected_delivery_date: D('expected_delivery_date', 'Expected delivery date', true), expected_install_date: D('expected_install_date', 'Expected install date', true),
    next_service_date: D('next_service_date', 'Next service date', true) };
  const xray = !!cat.xray;
  const xrayDates = xray ? { xray_licence_expiry: D('xray_licence_expiry', 'X-ray licence expiry', true), xray_last_qa: D('xray_last_qa', 'Last X-ray check') } : { xray_licence_expiry: null, xray_last_qa: null };
  let year = null;
  if (b.year_made !== undefined && b.year_made !== null && b.year_made !== '') {
    year = Number(westernDigits(String(b.year_made)).trim());
    if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) bad('The year made must be a year like 2019.');
  }
  const enums = {};
  for (const [k, list] of Object.entries(DEVICE_ENUMS)) {
    const v = b[k] === undefined || b[k] === null || b[k] === '' ? (k === 'service_by' ? 'either' : 'unknown') : b[k];
    if (!list.includes(v)) bad('Choose from the list for ' + k.replace(/_/g, ' ') + '.');
    enums[k] = v;
  }
  let needs = b.site_needs === undefined ? (current ? current.site_needs : cat.needs) : b.site_needs;
  needs = (Array.isArray(needs) ? needs : String(needs ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean);
  if (needs.some((x) => !SITE_NEEDS.includes(x))) bad('Choose site needs from the list.');
  needs = [...new Set(needs)].join(','); // in the order given (the category's own order by default)
  // the service interval: the category's on a new device unless one is sent; none needs a reason when there was one
  let months = b.service_months === undefined ? (current ? current.service_months : cat.service_months) : b.service_months;
  if (months === '' || months === null || months === undefined) months = null;
  else { months = Number(westernDigits(String(months))); if (!Number.isInteger(months) || months < 1 || months > 60) bad('The service interval must be a whole number of months from 1 to 60.'); }
  const hadMonths = current ? current.service_months != null : cat.service_months != null;
  if (months == null && hadMonths && b.service_months !== undefined && !imp && !reason) bad('Say why this device needs no service.');
  let next = dates.next_service_date;
  if (months == null) next = null;
  else if (!next) next = serviceNext(dates.last_service_date || dates.handover_date || dates.install_date, months);
  const nextChanged = b.next_service_date !== undefined && dates.next_service_date && (!current || current.next_service_date !== dates.next_service_date);
  if (nextChanged && months && next > addMonths(localDay(), 2 * months) && !imp && !reason) bad('Say why the next service date is so far away.');
  const row = {
    category, brand, model, serial, serial_key: serialKey(serial), serial_unknown: serialUnknown, udi: str(b.udi, 120), year_made: year, room, status,
    supplied_by: enums.supplied_by, channel: enums.channel, agent_name: cleanName(str(b.agent_name, 200)), agent_phone: westernDigits(str(b.agent_phone, 40)),
    invoice_no: str(b.invoice_no, 80), ...dates, next_service_date: next, installed_by: enums.installed_by, installer_names: str(b.installer_names, 300),
    firmware: str(b.firmware, 80), it_note: str(b.it_note, 1000), power_protection: enums.power_protection, earthing_checked: enums.earthing_checked,
    water_source: enums.water_source, site_needs: needs, xray_licence_no: xray ? str(b.xray_licence_no, 80) : '', ...xrayDates,
    service_months: months, service_by: enums.service_by, counter_kind: current && current.category === category ? current.counter_kind : cat.counter_kind,
    item_code: str(b.item_code, 80) || null, notes: str(b.notes, 2000),
  };
  // a sub-device hangs under a main device of the same clinic (one level)
  let parent = null;
  if (current && current.parent_id && int(b.parent_id) === current.parent_id) parent = current.parent_id; // kept as it is (an edit of other fields)
  else if (b.parent_id !== undefined && b.parent_id !== null && b.parent_id !== '') {
    const p = q.get(`SELECT id, clinic_id, parent_id FROM inst_devices WHERE id=? AND ${LIVE_DEVICE}`, int(b.parent_id));
    if (!p || p.clinic_id !== clinic.id || p.parent_id || (current && p.id === current.id)) bad('Choose a main device at this clinic.');
    if (current && q.get(`SELECT 1 FROM inst_devices WHERE parent_id=? AND ${LIVE_DEVICE}`, current.id)) bad('A device with sub-devices cannot be a sub-device.');
    parent = p.id;
  }
  row.parent_id = parent;
  return { row, warnings };
}
// A project_id on a device, a job or an import row (4.1): a project (live or archived) whose link row names this clinic. One message for
// "no such project" and "not linked", so ids cannot be probed. (Origin snag is Site 1.3's, R-10.)
function projectRefOk(projectId, clinicId, { origin } = {}) { // eslint-disable-line no-unused-vars
  if (projectId === undefined || projectId === null || projectId === '') return null;
  const id = int(projectId);
  if (!id || !q.get(`SELECT 1 FROM projects p JOIN inst_project_links l ON l.project_id=p.id WHERE p.id=? AND l.clinic_id=?`, id, clinicId)) bad('Choose a project linked to this clinic.');
  return id;
}
// The serial guard (4.4): the same serial key and the same brand on a live device. Returns that device (with its clinic's name) or null.
function serialTwin(row, exceptId = 0) {
  if (!row.serial_key) return null;
  return q.all(`SELECT d.id, d.brand, c.name AS clinic_name FROM inst_devices d JOIN inst_clinics c ON c.id=d.clinic_id WHERE d.serial_key=? AND d.voided_at IS NULL AND d.merged_into IS NULL AND d.id<>? ORDER BY d.id`, row.serial_key, exceptId)
    .find((x) => nameKey(x.brand) === nameKey(row.brand)) || null;
}
// A serial already in the register: 409 naming it, unless the engineer says it is another device (possible_duplicate, with a reason).
function dupDecision(b, row, exceptId = 0) {
  const twin = serialTwin(row, exceptId); if (!twin) return { possible_dup_of: null, possible_dup_reason: '' };
  if (b.possible_duplicate !== true) throw new HttpError(409, `This serial is already ${deviceNo(twin.id)} at ${twin.clinic_name}.`, { duplicate_id: twin.id });
  const r = str(b.possible_duplicate_reason, 300); if (!r) bad('Say why this is not the same device.');
  return { possible_dup_of: twin.id, possible_dup_reason: r };
}
const deviceById = (id) => (id ? q.get(`SELECT * FROM inst_devices WHERE id=?`, id) : null);
function deviceForWrite(id) {
  const dv = deviceById(id); if (!dv) notFound('Device not found.');
  if (dv.voided_at) throw new HttpError(409, 'This device was removed — ask the coordinator.');
  if (dv.merged_into) throw new HttpError(409, `This device was merged into ${deviceNo(dv.merged_into)}.`);
  return dv;
}

// -- warranties
const W_FIELDS = ['kind', 'provider', 'basis', 'start_date', 'months', 'end_date', 'scope', 'terms', 'agent_only', 'needs_activation', 'activated_on', 'reference'];
// validateWarranty(b, device, { mode, current }) -> the row (7.1). With a basis other than manual the start is the device's date (or the
// activation date), never typed; an empty basis date leaves start and end empty ("Start date missing"), never guessed. current: PATCH.
function validateWarranty(b0, device, { mode = 'manual', current = null } = {}) { // eslint-disable-line no-unused-vars
  const b = b0 && typeof b0 === 'object' ? b0 : {};
  const get = (k, def = null) => (b[k] !== undefined ? b[k] : current ? current[k] : def);
  const kind = get('kind'); if (!W_KINDS.includes(kind)) bad('Choose the warranty kind.');
  const basis = get('basis', 'install'); if (!W_BASIS.includes(basis)) bad('Choose what the warranty counts from.');
  const scope = get('scope', 'parts_labour'); if (!W_SCOPE.includes(scope)) bad('Choose what the warranty covers.');
  let months = get('months');
  if (months === '' || months === null || months === undefined) months = null;
  else { months = Number(westernDigits(String(months))); if (!Number.isInteger(months) || months < 1 || months > 240) bad('The warranty months must be a whole number from 1 to 240.'); }
  const needsActivation = flag(get('needs_activation', 0)), activatedOn = instDate(get('activated_on'), 'Activation date');
  let start = null;
  if (basis === 'manual') {
    start = instDate(get('start_date'), 'Warranty start', { future: true });
    if (start && start > addMonths(localDay(), 12)) bad('The warranty start is more than a year away.');
  } else {
    // review M5: a start typed for a warranty that counts from a device date (or the activation) is refused, never silently dropped
    if (b.start_date !== undefined && b.start_date !== null && String(b.start_date).trim() !== '') bad("Choose 'A date I type' to type the start.");
    start = basis === 'activation' ? activatedOn : device[BASIS_COL[basis]] || null;
  }
  // the typed end: sent now, or kept from before when the months were never given (an end copied from the certificate)
  const typed = b.end_date !== undefined ? b.end_date : current && months == null ? current.end_date : null;
  let end = instDate(typed, 'Warranty end', { future: true });
  if (months == null && !end) bad('Fill in the months or the end date.');
  if (start && end && end < start) bad('The warranty end is before its start.');
  if (start && months != null) {
    const calc = warrantyEnd(start, months);
    if (end && Math.abs(daysBetween(calc, end)) > 1) bad('Months and end date disagree');
    if (!end) end = calc;
  }
  return { kind, provider: cleanName(str(get('provider', ''), 200)).slice(0, 120), basis, start_date: start, months, end_date: end, scope, terms: str(get('terms', ''), 2000),
    agent_only: flag(get('agent_only', 0)), needs_activation: needsActivation, activated_on: activatedOn, reference: str(get('reference', ''), 120) };
}
// After a device's dates changed (7.1 Basis dates): every active warranty that counts from one of them gets its start and end again, with a
// warranty_changed line ("Warranty end moved from 14 Nov 2026 to 2 Dec 2026 because the install date changed"). A changed end re-arms the
// 30-day alert by itself (alerted_for no longer equals end_date).
function recomputeBasis(dv, changedDates, user, source = 'manual') {
  const bases = Object.keys(BASIS_COL).filter((k) => changedDates.includes(BASIS_COL[k]));
  if (!bases.length) return;
  for (const w of q.all(`SELECT * FROM inst_warranties WHERE device_id=? AND status='active' AND basis IN (${bases.map(() => '?').join(',')}) ORDER BY id`, dv.id, ...bases)) {
    const col = BASIS_COL[w.basis], start = dv[col] || null;
    const end = w.months ? (start ? warrantyEnd(start, w.months) : null) : w.end_date;
    if (start === w.start_date && end === w.end_date) continue;
    q.run(`UPDATE inst_warranties SET start_date=?, end_date=?, updated_by=?, updated_at=? WHERE id=?`, start, end, user ? user.id : null, stampAfter(w.updated_at), w.id);
    const why = `because the ${DATE_WORD[col]} ${start ? 'changed' : 'was cleared'}`;
    const note = w.end_date && end ? `Warranty end moved from ${fmtDay(w.end_date)} to ${fmtDay(end)} ${why}` : end ? `Warranty end set to ${fmtDay(end)} ${why}`
      : `Warranty start removed ${why}`;
    deviceEvent(dv.id, 'warranty_changed', { note, detail: { warranty_id: w.id, ...diffOf(w, { start_date: start, end_date: end }, ['start_date', 'end_date']) }, user, source });
  }
}
function warrantyOut(w, today, alertDays, notChecked) {
  return { ...w, word: warrantyWord(w, today, alertDays, notChecked) };
}
const notCheckedOf = (dv) => dv.source === 'import' && !dv.verified_by;
const statusWord = (dv) => (dv.status === 'replaced' && dv.replaced_by_id ? `Replaced by ${deviceNo(dv.replaced_by_id)}` : DEVICE_STATUS[dv.status] || dv.status);
// the warranties of these devices, by device id, in one query
function warrantiesOf(deviceIds, { all = false } = {}) {
  const out = new Map(deviceIds.map((id) => [id, []])); if (!deviceIds.length) return out;
  for (const w of q.all(`SELECT * FROM inst_warranties WHERE device_id IN (SELECT value FROM json_each(?)) ${all ? '' : `AND status='active'`} ORDER BY id`, JSON.stringify(deviceIds)))
    out.get(w.device_id).push(w);
  return out;
}
// A device as lists show it: the short identity, the status word, the device's warranty word and "Not checked on site yet".
function deviceCard(dv, ws, cats, today, alertDays) {
  const nc = notCheckedOf(dv);
  return { id: dv.id, no: deviceNo(dv.id), clinic_id: dv.clinic_id, category: dv.category, category_label: (cats.get(dv.category) || {}).label || dv.category, brand: dv.brand,
    model: dv.model, serial: dv.serial, serial_unknown: dv.serial_unknown, room: dv.room, status: dv.status, status_word: statusWord(dv), parent_id: dv.parent_id,
    project_id: dv.project_id, source: dv.source, not_checked: nc, possible_dup_of: dv.possible_dup_of, voided: !!dv.voided_at,
    word: deviceWarrantyWord(ws, today, alertDays, nc) };
}
// The history lines of a clinic page or a device page, newest first, 50 per page, with who made them.
function timelineRows(sql, params, page) {
  const rows = q.all(`SELECT t.*, u.name AS user_name FROM (${sql}) t LEFT JOIN users u ON u.id=t.user_id ORDER BY t.at DESC, t.kind, t.id DESC LIMIT 51 OFFSET ?`, ...params, (page - 1) * 50);
  return { rows: rows.slice(0, 50).map((r) => ({ ...r, detail: r.detail ? (() => { try { return JSON.parse(r.detail); } catch { return null; } })() : null })), more: rows.length > 50 };
}
const pageOf = (v) => Math.max(1, Math.min(100000, int(v) || 1));

// GET /api/inst/clinics?q=&area=&filter=&page= (5.10): 50 per page, each with its counts.
const CLINIC_FILTERS = { check: (c) => c.check_details, unverified: (c) => c.not_checked > 0, imported: (c) => c.imported > 0, warranty: (c) => c.warranties_ending > 0,
  service: (c) => c.service_due > 0, no_start: (c) => c.no_start > 0, voided: () => true };
route('GET', '/api/inst/clinics', (ctx) => {
  const u = ctx.user; instReg(u);
  const sp = new URL(ctx.req.url, 'http://x').searchParams, filter = sp.get('filter') || '';
  if (filter && !Object.hasOwn(CLINIC_FILTERS, filter)) bad('Choose a filter from the list.');
  if (filter === 'voided') instOver(u);
  const today = localDay(), alertEnd = addDays(today, alertDaysNow()), serviceEnd = addDays(today, Number(instSetting('inst_service_lead_days')) || 0);
  const dv = `FROM inst_devices dv WHERE dv.clinic_id=c.id AND dv.voided_at IS NULL AND dv.merged_into IS NULL`;
  let rows = q.all(`SELECT c.*,
      (SELECT COUNT(*) ${dv} AND dv.status NOT IN ('removed','replaced')) AS devices,
      (SELECT COUNT(*) FROM inst_warranties w JOIN inst_devices dv ON dv.id=w.device_id WHERE dv.clinic_id=c.id AND dv.voided_at IS NULL AND dv.merged_into IS NULL
         AND dv.status IN ('delivered','in_use','out_of_service','at_agent') AND w.status='active' AND w.end_date BETWEEN ? AND ?) AS warranties_ending,
      (SELECT COUNT(*) ${dv} AND dv.status='in_use' AND dv.next_service_date IS NOT NULL AND dv.next_service_date<=?) AS service_due,
      (SELECT COUNT(*) FROM inst_jobs j WHERE j.clinic_id=c.id AND j.${OPEN_JOB}) AS open_jobs,
      (SELECT COUNT(*) ${dv} AND dv.source='import' AND dv.verified_by IS NULL) AS not_checked,
      (SELECT COUNT(*) ${dv} AND dv.source='import') AS imported,
      (SELECT COUNT(*) FROM inst_warranties w JOIN inst_devices dv ON dv.id=w.device_id WHERE dv.clinic_id=c.id AND dv.voided_at IS NULL AND dv.merged_into IS NULL
         AND dv.status NOT IN ('removed','replaced') AND w.status='active' AND w.start_date IS NULL) AS no_start
    FROM inst_clinics c WHERE ${filter === 'voided' ? 'c.voided_at IS NOT NULL' : 'c.voided_at IS NULL AND c.active=1'} ORDER BY c.name COLLATE NOCASE, c.id`, today, alertEnd, serviceEnd);
  const areas = [...new Set(rows.map((c) => c.area).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const text = westernDigits(str(sp.get('q'), 120)), area = nameKey(str(sp.get('area'), 120));
  if (text) {
    const nk = nameKey(text), pk = phoneKey(text), m = /^c-?\s*(\d+)$/i.exec(text.trim());
    rows = rows.filter((c) => (m && c.id === Number(m[1])) || nameKey(c.name).includes(nk) || nameKey(c.doctor).includes(nk) || (pk && (c.phone_key.includes(pk) || c.phone2_key.includes(pk))));
  }
  if (area) rows = rows.filter((c) => nameKey(c.area) === area);
  if (filter) rows = rows.filter(CLINIC_FILTERS[filter]);
  const page = pageOf(sp.get('page')), total = rows.length;
  return {
    clinics: rows.slice((page - 1) * 50, page * 50).map((c) => ({ id: c.id, no: clinicNo(c.id), kind: c.kind, name: c.name, doctor: c.doctor, area: c.area, phone: c.phone,
      check_details: c.check_details, devices: c.devices, warranties_ending: c.warranties_ending, service_due: c.service_due, open_jobs: c.open_jobs,
      not_checked: c.not_checked, no_start: c.no_start, voided: !!c.voided_at })),
    total, page, pages: Math.max(1, Math.ceil(total / 50)), areas, can_oversee: instAdmin(u),
  };
});

// GET /api/inst/clinics/:id (5.11): the clinic, its devices (the page groups them by room), jobs, linked projects and the timeline.
route('GET', '/api/inst/clinics/:id', (ctx) => {
  const u = ctx.user; instReg(u);
  const c = clinicById(int(ctx.params.id));
  if (!c || (c.voided_at && !instAdmin(u))) notFound('Clinic not found.');
  if (c.merged_into) return { merged_into: c.merged_into, clinic: clinicOut(c) };
  const sp = new URL(ctx.req.url, 'http://x').searchParams, showVoided = sp.get('voided') === '1' && instAdmin(u);
  const today = localDay(), alertDays = alertDaysNow(), cats = instCategories();
  const devs = q.all(`SELECT * FROM inst_devices WHERE clinic_id=? AND merged_into IS NULL ${showVoided ? '' : 'AND voided_at IS NULL'} ORDER BY room COLLATE NOCASE, COALESCE(parent_id, id), id`, c.id);
  const ws = warrantiesOf(devs.map((x) => x.id));
  const tl = timelineRows(`SELECT 'clinic' AS kind, e.id, e.clinic_id, NULL AS device_id, e.action, e.note, e.detail, e.user_id, e.source, e.created_at AS at, substr(e.created_at,1,10) AS day, e.other_clinic_id
      FROM inst_clinic_events e WHERE e.clinic_id=?
    UNION ALL SELECT 'device', e.id, NULL, e.device_id, e.action, e.note, e.detail, e.user_id, e.source, e.created_at, e.event_date, NULL
      FROM inst_device_events e WHERE e.device_id IN (SELECT id FROM inst_devices WHERE clinic_id=?)`, [c.id, c.id], pageOf(sp.get('tpage')));
  return {
    clinic: clinicOut(c),
    devices: devs.map((dv) => deviceCard(dv, ws.get(dv.id), cats, today, alertDays)),
    jobs: q.all(`SELECT id, kind, title, status, urgency, created_at FROM inst_jobs WHERE clinic_id=? ORDER BY id DESC LIMIT 100`, c.id).map((j) => ({ ...j, no: jobNo(j.id) })),
    projects: q.all(`SELECT p.id, p.name, p.doctor, p.phase, p.archived FROM inst_project_links l JOIN projects p ON p.id=l.project_id WHERE l.clinic_id=? ORDER BY p.id DESC`, c.id),
    // Task 7, "Link a project" (oversight, 5.11): the live projects of the visit departments and of Installation itself not linked to a clinic
    // yet, newest first (review I-1: the dialog offers only those; PUT …/link still accepts another department's project for the register)
    ...(instAdmin(u) ? (() => { const ds = [...new Set([...instVisitDepts(), instHomeId()].filter((x) => x != null))];
      return { linkable_projects: ds.length ? q.all(`SELECT p.id, p.name, d.name AS department_name FROM projects p JOIN departments d ON d.id=p.department_id
      LEFT JOIN inst_project_links l ON l.project_id=p.id WHERE p.archived=0 AND l.clinic_id IS NULL AND p.department_id IN (${ds.map(() => '?').join(',')}) ORDER BY p.id DESC LIMIT 300`, ...ds) : [] }; })() : {}),
    // Task 7: the papers of the clinic, its devices, jobs and visits (the first page; the Papers tab pages through GET /api/inst/papers)
    ...(() => { const pp = instPapers(u, { type: 'clinic', id: c.id }, 1); return { papers: pp.papers, papers_total: pp.total }; })(),
    timeline: tl.rows, timeline_more: tl.more,
    can_oversee: instAdmin(u),
  };
});

// POST /api/inst/clinics: engineers and oversight; Reception (Service calls) with name, doctor, phone and area only, flagged "check details".
route('POST', '/api/inst/clinics', (ctx) => {
  const u = ctx.user, b = ctx.body, full = regAccess(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  const row = validateClinic(b, full ? 'manual' : 'call');
  // Task 9 (Task 6 review M9): for Reception, adding a clinic is a lookup: it counts toward the 60 a minute, and the clinics the duplicate guard
  // names, or the one it adds, may be used for 30 minutes (so the call it is typing can name it)
  if (!full) lookupTick(u);
  const possible = possibleClinics(row);
  if (!full) lookupSeen(u, possible.map((p) => p.id));
  if (possible.length && b.force !== true) throw new HttpError(409, `Possible same clinic: ${possible.map((p) => `${clinicNo(p.id)} ${p.name}`).join(', ')}`, { possible });
  const id = tx(() => {
    const t = now();
    const id = insertRow('inst_clinics', { ...row, phone_key: phoneKey(row.phone), phone2_key: phoneKey(row.phone2), created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
    clinicEvent(id, 'added', { user: u, note: row.source === 'call' ? 'Added while sending a call' : '' });
    // "It is a different clinic" (4.4): the choice is logged with the clinics it was told about
    if (possible.length) log(u, 'inst_clinic_forced', { entity_type: 'inst_clinic', entity_id: id, detail: `${clinicNo(id)} ${row.name}: a different clinic from ${possible.map((p) => clinicNo(p.id)).join(', ')}` });
    return id;
  });
  if (!full) lookupSeen(u, [id]);
  return { id, no: clinicNo(id) };
});

// PATCH /api/inst/clinics/:id: base_updated_at; one 'edited' event with old -> new, so an old doctor or phone is never lost.
route('PATCH', '/api/inst/clinics/:id', (ctx) => {
  const u = ctx.user, b = ctx.body; instReg(u);
  const c = clinicItself(int(ctx.params.id));
  if (String(b.base_updated_at ?? '') !== c.updated_at) throw new HttpError(409, 'This clinic changed; reload.');
  const input = {}; for (const f of CLINIC_FIELDS) if (b[f] !== undefined) input[f] = b[f];
  const row = validateClinic({ ...c, ...input }, 'manual');
  const changes = diffOf(c, row, CLINIC_FIELDS);
  if (!Object.keys(changes).length) return { ok: true, updated_at: c.updated_at };
  const updatedAt = stampAfter(c.updated_at);
  tx(() => {
    const set = {}; for (const f of Object.keys(changes)) set[f] = row[f];
    updateRow('inst_clinics', c.id, { ...set, phone_key: phoneKey(row.phone), phone2_key: phoneKey(row.phone2), updated_by: u.id, updated_at: updatedAt });
    clinicEvent(c.id, 'edited', { user: u, detail: changes });
  });
  return { ok: true, updated_at: updatedAt };
});

// POST /api/inst/clinics/:id/merge (oversight): devices, open jobs and project links move to the kept clinic; signed visits are never
// rewritten (they keep their job, whose clinic only moves while it is open). The old row stays, merged_into and active=0.
route('POST', '/api/inst/clinics/:id/merge', (ctx) => {
  const u = ctx.user, b = ctx.body; instOver(u);
  const c = clinicItself(int(ctx.params.id));
  const into = clinicById(int(b.into_id));
  if (!into || into.voided_at || into.merged_into || !into.active) bad('Choose the clinic to keep.');
  if (into.id === c.id) bad('Choose another clinic to keep.');
  const reason = reasonOf(b.reason);
  tx(() => {
    const t = now();
    for (const dv of q.all(`SELECT id FROM inst_devices WHERE clinic_id=?`, c.id))
      deviceEvent(dv.id, 'moved', { user: u, note: `${clinicNo(c.id)} ${c.name} merged into ${clinicNo(into.id)} ${into.name}`, detail: { clinic_id: { old: c.id, new: into.id } } });
    q.run(`UPDATE inst_devices SET clinic_id=?, updated_at=? WHERE clinic_id=?`, into.id, t, c.id);
    q.run(`UPDATE inst_jobs SET clinic_id=?, updated_at=? WHERE clinic_id=? AND ${OPEN_JOB}`, into.id, t, c.id);
    q.run(`UPDATE inst_project_links SET clinic_id=?, updated_by=?, updated_at=? WHERE clinic_id=?`, into.id, u.id, t, c.id);
    // Task 8 review M-2: photos taken for the merged clinic and not attached yet can still be attached at the kept one (attached ones stay as taken)
    q.run(`UPDATE inst_photos SET clinic_id=? WHERE clinic_id=? AND attached_type IS NULL AND deleted_at IS NULL`, into.id, c.id);
    updateRow('inst_clinics', c.id, { merged_into: into.id, active: 0, updated_by: u.id, updated_at: stampAfter(c.updated_at) });
    clinicEvent(c.id, 'merged_away', { user: u, note: reason, other_clinic_id: into.id });
    clinicEvent(into.id, 'merged_in', { user: u, note: reason, other_clinic_id: c.id });
    log(u, 'inst_clinic_merged', { entity_type: 'inst_clinic', entity_id: into.id, detail: `${clinicNo(c.id)} ${c.name} merged into ${clinicNo(into.id)} ${into.name}: ${reason}` });
  });
  return { ok: true, id: into.id };
});

// POST /api/inst/clinics/:id/void (oversight): only a clinic with no live device and no open job; the row stays with who and why.
route('POST', '/api/inst/clinics/:id/void', (ctx) => {
  const u = ctx.user; instOver(u);
  const c = clinicItself(int(ctx.params.id)), reason = reasonOf(ctx.body.reason);
  if (q.get(`SELECT 1 FROM inst_devices WHERE clinic_id=? AND ${LIVE_DEVICE}`, c.id) || q.get(`SELECT 1 FROM inst_jobs WHERE clinic_id=? AND ${OPEN_JOB}`, c.id))
    throw new HttpError(409, 'This clinic still has devices or open jobs.');
  tx(() => {
    const t = stampAfter(c.updated_at);
    updateRow('inst_clinics', c.id, { voided_by: u.id, voided_at: t, void_reason: reason, updated_by: u.id, updated_at: t });
    clinicEvent(c.id, 'voided', { user: u, note: reason });
    log(u, 'inst_clinic_voided', { entity_type: 'inst_clinic', entity_id: c.id, detail: `${clinicNo(c.id)} ${c.name}: ${reason}` });
  });
  return { ok: true };
});

// GET /api/inst/devices/new-defaults?clinic=&category= (5.13): what Add device fills in. The MK Roots warranty only once Setup holds a length (Q4).
route('GET', '/api/inst/devices/new-defaults', (ctx) => {
  instReg(ctx.user);
  const sp = new URL(ctx.req.url, 'http://x').searchParams, cats = instCategories();
  let clinic = null;
  if (sp.get('clinic')) { const c = clinicById(int(sp.get('clinic'))); if (!c || c.voided_at) notFound('Clinic not found.'); clinic = { id: c.id, no: clinicNo(c.id), name: c.name }; }
  const cat = cats.get(str(sp.get('category'), 40));
  const months = Number(instSetting('inst_mkroots_warranty_months')) || 0;
  return {
    clinic,
    category: cat ? { key: cat.key, label: cat.label, service_months: cat.service_months, needs: cat.needs, counter_kind: cat.counter_kind, xray: cat.xray } : null,
    warranties: months > 0 ? [{ kind: 'mkroots', basis: 'handover', months }] : [],
    categories: [...cats.values()].filter((x) => x.active).map((x) => ({ key: x.key, label: x.label, xray: x.xray, service_months: x.service_months, needs: x.needs })),
    rooms: INST_ROOMS, site_needs: SITE_NEEDS, statuses: ['planned', 'delivered', 'in_use', 'out_of_service', 'at_agent'].map((k) => ({ key: k, label: DEVICE_STATUS[k] })),
    projects: clinic ? q.all(`SELECT p.id, p.name FROM inst_project_links l JOIN projects p ON p.id=l.project_id WHERE l.clinic_id=? ORDER BY p.id DESC`, clinic.id) : [],
    // review M4: the main devices of the clinic a sub-device (a handpiece, a sensor) can hang under
    main_devices: clinic ? q.all(`SELECT id, brand, model, room FROM inst_devices WHERE clinic_id=? AND parent_id IS NULL AND ${LIVE_DEVICE} AND status NOT IN ('removed','replaced') ORDER BY room COLLATE NOCASE, id`, clinic.id)
      .map((x) => ({ id: x.id, no: deviceNo(x.id), label: `${deviceNo(x.id)} ${x.brand} ${x.model} (${x.room})`.replace(/\s+/g, ' ') })) : [],
    // review M3: Replaced by… opens Add device pre-filled from the old device
    replaces: (() => { const o = sp.get('replaces') ? deviceById(int(sp.get('replaces'))) : null;
      return o && !o.voided_at && !o.merged_into && o.status !== 'replaced' && (!clinic || o.clinic_id === clinic.id) ? { id: o.id, no: deviceNo(o.id), category: o.category, brand: o.brand, model: o.model, room: o.room, clinic_id: o.clinic_id } : null; })(),
  };
});

// POST /api/inst/devices (Idem): Add device (validateDevice, 8.7), its warranties inline, the 'added' line in its history.
route('POST', '/api/inst/devices', (ctx) => {
  const u = ctx.user; instReg(u);
  return idem(ctx, 'inst_device', () => {
    const b = ctx.body;
    if (b.clinic_id === undefined || b.clinic_id === null || b.clinic_id === '') bad('Fill in the clinic.');
    const cl = clinicForWrite(int(b.clinic_id));
    photoIdsAtMost(b.photo_ids, 2); // the nameplate photos (spec 4.8), attached below once the device has its id
    const { row } = validateDevice(b, { mode: 'manual', clinic: cl, reason: str(b.reason, 1000) });
    const projectId = projectRefOk(b.project_id, cl.id);
    const dup = dupDecision(b, row);
    const list = b.warranties === undefined || b.warranties === null ? [] : b.warranties;
    if (!Array.isArray(list) || list.length > 10) bad('Send at most 10 warranties.');
    const wrows = list.map((w) => validateWarranty(w, row));
    // review M3 (6.12 Replaced by…): the new device and the old one's "Replaced by" are written together
    let old = null, replaceReason = '';
    if (b.replaces_id !== undefined && b.replaces_id !== null && b.replaces_id !== '') {
      old = deviceById(int(b.replaces_id));
      // Task 6 carry N2: the replacement stands where the old device stood (the same clinic)
      if (!old || old.voided_at || old.merged_into || old.status === 'replaced' || old.clinic_id !== cl.id) bad('Choose the device it replaces.');
      replaceReason = reasonOf(b.replace_reason);
    }
    const t = now();
    const id = insertRow('inst_devices', { ...row, clinic_id: cl.id, project_id: projectId, ...dup, source: 'manual', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
    const cca = str(b.client_created_at, 40) || null;
    const pids = INST_PHOTOS.attach(b.photo_ids, u.id, cl.id, 'device', id);
    deviceEvent(id, 'added', { user: u, client_created_at: cca, detail: pids.length ? { photo_ids: pids } : null,
      note: dup.possible_dup_of ? `Possible duplicate of ${deviceNo(dup.possible_dup_of)}: ${dup.possible_dup_reason}` : old ? `Replaces ${deviceNo(old.id)}` : '' });
    if (old) {
      const set = { status: 'replaced', status_note: replaceReason, replaced_by_id: id, updated_by: u.id, updated_at: stampAfter(old.updated_at) };
      updateRow('inst_devices', old.id, set);
      deviceEvent(old.id, 'replaced', { user: u, detail: diffOf(old, { ...old, ...set }, ['status', 'replaced_by_id']), note: `Replaced by ${deviceNo(id)}: ${replaceReason}` });
    }
    for (const w of wrows) {
      const wid = insertRow('inst_warranties', { ...w, device_id: id, status: 'active', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
      deviceEvent(id, 'warranty_added', { user: u, detail: { warranty_id: wid, kind: w.kind, basis: w.basis, start_date: w.start_date, months: w.months, end_date: w.end_date } });
    }
    return { id, no: deviceNo(id) };
  });
});

// GET /api/inst/devices/:id (5.12): the device, its warranties with their words, its history (paged), sub-devices, jobs, papers (Task 7) and photos (Task 8).
route('GET', '/api/inst/devices/:id', (ctx) => {
  const u = ctx.user; instReg(u);
  const dv = deviceById(int(ctx.params.id));
  if (!dv || (dv.voided_at && !instAdmin(u))) notFound('Device not found.');
  if (dv.merged_into) return { merged_into: dv.merged_into };
  const today = localDay(), alertDays = alertDaysNow(), cats = instCategories(), nc = notCheckedOf(dv);
  const ws = q.all(`SELECT * FROM inst_warranties WHERE device_id=? ORDER BY status='active' DESC, id`, dv.id);
  const c = clinicById(dv.clinic_id), cat = cats.get(dv.category) || {};
  const tl = timelineRows(`SELECT 'device' AS kind, e.id, e.device_id, e.action, e.note, e.detail, e.user_id, e.source, e.job_id, e.visit_id, e.created_at AS at, e.event_date AS day
      FROM inst_device_events e WHERE e.device_id=?`, [dv.id], pageOf(new URL(ctx.req.url, 'http://x').searchParams.get('tpage')));
  const subs = q.all(`SELECT * FROM inst_devices WHERE parent_id=? AND ${LIVE_DEVICE} ORDER BY id`, dv.id), subWs = warrantiesOf(subs.map((x) => x.id));
  const name = (id) => (id ? (q.get(`SELECT name FROM users WHERE id=?`, id) || {}).name || '' : '');
  return {
    device: { ...dv, no: deviceNo(dv.id), status_word: statusWord(dv), category_label: cat.label || dv.category, xray: !!cat.xray, not_checked: nc,
      word: deviceWarrantyWord(ws, today, alertDays, nc), verified_by_name: name(dv.verified_by), voided_by_name: name(dv.voided_by) },
    clinic: c ? { id: c.id, no: clinicNo(c.id), name: c.name, doctor: c.doctor, area: c.area } : null,
    warranties: ws.map((w) => warrantyOut(w, today, alertDays, nc)),
    timeline: tl.rows, timeline_more: tl.more,
    parent: dv.parent_id ? (({ id, brand, model }) => ({ id, no: deviceNo(id), brand, model }))(deviceById(dv.parent_id)) : null,
    subs: subs.map((s) => deviceCard(s, subWs.get(s.id), cats, today, alertDays)),
    replaced_by: dv.replaced_by_id ? { id: dv.replaced_by_id, no: deviceNo(dv.replaced_by_id) } : null,
    replaces: q.all(`SELECT id FROM inst_devices WHERE replaced_by_id=?`, dv.id).map((x) => ({ id: x.id, no: deviceNo(x.id) })),
    duplicate_of: dv.possible_dup_of ? { id: dv.possible_dup_of, no: deviceNo(dv.possible_dup_of) } : null,
    project: dv.project_id ? q.get(`SELECT id, name FROM projects WHERE id=?`, dv.project_id) || null : null,
    jobs: q.all(`SELECT j.id, j.kind, j.title, j.status, j.created_at FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id WHERE jd.device_id=? ORDER BY j.id DESC LIMIT 50`, dv.id).map((j) => ({ ...j, no: jobNo(j.id) })),
    photos: instPhotoList(`p.attached_type='device' AND p.attached_id=?`, [dv.id]), papers: instPapers(u, { type: 'device', id: dv.id }, 1).papers,
    can_oversee: instAdmin(u),
  };
});

// PATCH /api/inst/devices/:id: base_updated_at; one event per save with old -> new ('service_changed' when the interval is taken away);
// warranties that count from a changed date are worked out again (7.1).
route('PATCH', '/api/inst/devices/:id', (ctx) => {
  const u = ctx.user, b = ctx.body; instReg(u);
  const dv = deviceForWrite(int(ctx.params.id));
  if (String(b.base_updated_at ?? '') !== dv.updated_at) throw new HttpError(409, 'This device changed; reload.');
  const input = {}; for (const f of DEVICE_FIELDS) if (b[f] !== undefined) input[f] = b[f];
  const cl = clinicById(dv.clinic_id), reason = str(b.reason, 1000);
  const merged = { ...dv, ...input };
  if (input.serial !== undefined && westernDigits(str(input.serial, 120))) merged.serial_unknown = 0;
  const { row } = validateDevice(merged, { mode: 'manual', clinic: cl, current: dv, reason });
  // only the fields sent are judged as "sent" for the reason rules (validateDevice saw the stored ones too)
  if (b.service_months === undefined) row.service_months = dv.service_months;
  const projectId = b.project_id !== undefined ? projectRefOk(b.project_id, dv.clinic_id) : dv.project_id;
  const next = { ...row, project_id: projectId };
  const changes = diffOf(dv, next, DEVICE_DIFF);
  if (!Object.keys(changes).length) return { ok: true, updated_at: dv.updated_at };
  const dup = changes.serial || changes.brand ? dupDecision(b, row, dv.id) : null;
  const updatedAt = stampAfter(dv.updated_at);
  tx(() => {
    const set = { serial_key: next.serial_key, updated_by: u.id, updated_at: updatedAt };
    for (const f of Object.keys(changes)) set[f] = next[f];
    if (dup) Object.assign(set, dup);
    updateRow('inst_devices', dv.id, set);
    const noService = changes.service_months && next.service_months == null;
    deviceEvent(dv.id, noService ? 'service_changed' : 'edited', { user: u, detail: changes, note: reason });
    recomputeBasis({ ...dv, ...next }, Object.keys(changes), u);
  });
  return { ok: true, updated_at: updatedAt };
});

// POST /api/inst/devices/:id/verify (Idem; 14.6.12): "Details checked on site" verifies only during a visit at this device's clinic that the
// caller is booked on or went to, on site now or reported today (the camera nameplate photo of today arrives with Task 8). Anything else
// writes "Checked (no visit)" and the device stays "Not checked on site yet".
route('POST', '/api/inst/devices/:id/verify', (ctx) => {
  const u = ctx.user; instReg(u);
  return idem(ctx, 'inst_device', () => {
    const b = ctx.body, dv = deviceForWrite(int(ctx.params.id));
    photoIdsAtMost(b.photo_ids, 2);
    const note = str(b.note, 2000), today = localDay();
    let visit = null;
    if (b.visit_id !== undefined && b.visit_id !== null && b.visit_id !== '') {
      const v = q.get(`SELECT v.*, j.clinic_id FROM inst_visits v JOIN inst_jobs j ON j.id=v.job_id WHERE v.id=?`, int(b.visit_id));
      if (v && v.clinic_id === dv.clinic_id && bookedOn(u.id, v.id, ['booked', 'went'])
        && (v.status === 'on_site' || (v.reported_at && localDay(new Date(v.reported_at)) === today))) visit = v;
    }
    const pids = INST_PHOTOS.attach(b.photo_ids, u.id, dv.clinic_id, 'device', dv.id);
    const detail = pids.length ? { photo_ids: pids } : null;
    // Task 8 (4.8): from the office, a nameplate photo taken with the camera (not picked from the gallery), uploaded today and taken today
    // (review M-3: the phone's taken_at, and the camera's own EXIF time when it sent one) also verifies
    const sameDay = (iso) => { const t = iso ? new Date(iso) : null; return !!t && !isNaN(t) && localDay(t) === today; };
    const exifDay = (s) => !s || String(s).slice(0, 10).replace(/:/g, '-') === today;
    const plate = !visit && pids.length ? q.all(`SELECT id, created_at, taken_at, exif_taken_at FROM inst_photos WHERE id IN (SELECT value FROM json_each(?)) AND step='nameplate' AND source='camera'`, JSON.stringify(pids))
      .find((p) => sameDay(p.created_at) && sameDay(p.taken_at) && exifDay(p.exif_taken_at)) : null;
    if (visit || plate) {
      const t = stampAfter(dv.updated_at);
      updateRow('inst_devices', dv.id, { verified_by: u.id, verified_at: now(), verified_how: visit ? 'visit' : 'nameplate', verified_visit_id: visit ? visit.id : null, updated_by: u.id, updated_at: t });
      if (visit) deviceEvent(dv.id, 'verified', { user: u, visit_id: visit.id, job_id: visit.job_id, note: note || 'Details checked on site', source: 'visit', detail });
      else deviceEvent(dv.id, 'verified', { user: u, note: note || 'Details checked from a nameplate photo', detail });
    } else deviceEvent(dv.id, 'checked_no_visit', { user: u, note: note || 'Checked (no visit)', detail });
    return { ok: true, id: dv.id, verified: !!(visit || plate) };
  });
});

// POST /api/inst/devices/:id/status (14.6.1 Device; 6.12): removed, replaced, out of service and at the agent need a reason.
route('POST', '/api/inst/devices/:id/status', (ctx) => {
  const u = ctx.user, b = ctx.body; instReg(u);
  const dv = deviceForWrite(int(ctx.params.id)), to = b.status;
  if (!Object.hasOwn(DEVICE_STATUS, to)) bad('Choose a device status from the list.');
  const from = dv.status;
  const allowed = to !== from && (to === 'removed' || to === 'replaced' || (DEVICE_MOVES[from] || []).includes(to));
  if (!allowed) throw new HttpError(409, `This device cannot move from ${DEVICE_STATUS[from] || from} to ${DEVICE_STATUS[to]}.`);
  const reason = str(b.reason, 1000);
  if (['removed', 'replaced', 'out_of_service', 'at_agent'].includes(to) && !reason) bad('Say why.');
  let replacedBy = null;
  if (to === 'replaced') {
    const nd = deviceById(int(b.replaced_by_id));
    if (!nd || nd.id === dv.id || nd.voided_at || nd.merged_into || nd.clinic_id !== dv.clinic_id) bad('Choose the device that replaced it.'); // N2: at the same clinic
    replacedBy = nd.id;
  }
  const set = { status: to, status_note: reason, updated_by: u.id, updated_at: stampAfter(dv.updated_at) };
  if (replacedBy) set.replaced_by_id = replacedBy;
  if (to === 'delivered') set.delivery_date = instDate(b.date, 'Delivery date') || localDay();
  if (to === 'in_use' && (from === 'planned' || from === 'delivered')) { const day = instDate(b.date, 'Install date'); if (day) set.install_date = day; }
  const c = clinicById(dv.clinic_id), mails = [];
  tx(() => {
    updateRow('inst_devices', dv.id, set);
    const detail = diffOf(dv, { ...dv, ...set }, ['status', 'replaced_by_id', 'delivery_date', 'install_date']);
    const action = to === 'delivered' ? 'delivered' : to === 'replaced' ? 'replaced' : 'status';
    deviceEvent(dv.id, action, { user: u, detail, note: to === 'replaced' ? `Replaced by ${deviceNo(replacedBy)}: ${reason}` : reason });
    if (replacedBy) deviceEvent(replacedBy, 'note', { user: u, note: `Replaces ${deviceNo(dv.id)}` });
    recomputeBasis({ ...dv, ...set }, Object.keys(detail), u);
    // 14.9 inst_device: "Left switched off — not safe" (Task 11) clears once the device is no longer out of service
    if (from === 'out_of_service') clearMajor('inst_device', dv.id);
    // Out of service / At the agent: the coordinator is told (6.12)
    if (to === 'out_of_service' || to === 'at_agent') {
      const m = instNotify(coordinatorIds(), 'inst_device', `${deviceNo(dv.id)} is ${to === 'at_agent' ? 'at the agent' : 'out of service'}: ${c.name}`, reason,
        instLink.register(`device=${dv.id}`), u.id, { deferEmail: true });
      if (typeof m === 'function') mails.push(m);
    }
  });
  sendLater(mails);
  return { ok: true };
});

// POST /api/inst/devices/:id/move: another room or clinic; the history keeps both places; warranties and service dates go with the device.
route('POST', '/api/inst/devices/:id/move', (ctx) => {
  const u = ctx.user, b = ctx.body; instReg(u);
  const dv = deviceForWrite(int(ctx.params.id));
  if (b.to_clinic_id === undefined || b.to_clinic_id === null || b.to_clinic_id === '') bad('Choose the clinic it moves to.');
  const to = clinicForWrite(int(b.to_clinic_id));
  const room = str(b.room, 60); if (!room) bad('Fill in the room.');
  const reason = reasonOf(b.reason);
  if (to.id === dv.clinic_id && room === dv.room) bad('Choose another clinic or room.');
  const from = clinicById(dv.clinic_id), t = stampAfter(dv.updated_at);
  tx(() => {
    const set = { clinic_id: to.id, room, updated_by: u.id, updated_at: t };
    if (to.id !== dv.clinic_id) {
      set.parent_id = null; // a main device at the old clinic is no longer its parent
      // review M1 (4.1): the project stays only if it is linked to the new clinic too
      if (dv.project_id && !q.get(`SELECT 1 FROM inst_project_links WHERE project_id=? AND clinic_id=?`, dv.project_id, to.id)) set.project_id = null;
    }
    updateRow('inst_devices', dv.id, set);
    deviceEvent(dv.id, 'moved', { user: u, detail: diffOf(dv, { ...dv, ...set }, ['clinic_id', 'room', 'parent_id', 'project_id']),
      note: `From ${clinicNo(from.id)} ${from.name} (${dv.room}) to ${clinicNo(to.id)} ${to.name} (${room}): ${reason}` });
    if (to.id !== dv.clinic_id) for (const s of q.all(`SELECT id, project_id FROM inst_devices WHERE parent_id=? AND ${LIVE_DEVICE}`, dv.id)) {
      const keepProject = !s.project_id || !!q.get(`SELECT 1 FROM inst_project_links WHERE project_id=? AND clinic_id=?`, s.project_id, to.id);
      q.run(`UPDATE inst_devices SET clinic_id=?, project_id=?, updated_at=? WHERE id=?`, to.id, keepProject ? s.project_id : null, t, s.id);
      deviceEvent(s.id, 'moved', { user: u, detail: { clinic_id: { old: dv.clinic_id, new: to.id }, ...(keepProject ? {} : { project_id: { old: s.project_id, new: null } }) }, note: `Moved with ${deviceNo(dv.id)}: ${reason}` });
    }
  });
  const cat = q.get(`SELECT xray FROM inst_categories WHERE key=?`, dv.category);
  return cat && cat.xray ? { ok: true, warning: XRAY_MOVE } : { ok: true };
});

// POST /api/inst/devices/:id/notes (Idem): a dated note in the device's history.
route('POST', '/api/inst/devices/:id/notes', (ctx) => {
  const u = ctx.user; instReg(u);
  return idem(ctx, 'inst_device_note', () => {
    const b = ctx.body, dv = deviceForWrite(int(ctx.params.id));
    const note = typeof b.note === 'string' ? b.note.trim() : '';
    if (!note) bad('Write the note.');
    if (note.length > 2000) bad('A note can be at most 2000 characters.');
    photoIdsAtMost(b.photo_ids, 4);
    // the note's photos are attached to the device and named in the note's detail, so they show under that note (spec 4.8)
    const pids = INST_PHOTOS.attach(b.photo_ids, u.id, dv.clinic_id, 'device', dv.id);
    const id = deviceEvent(dv.id, 'note', { user: u, note, client_created_at: str(b.client_created_at, 40) || null, detail: pids.length ? { photo_ids: pids } : null });
    return { ok: true, id, device_id: dv.id };
  });
});

// POST /api/inst/devices/:id/void (oversight): not while an open job includes it; the row stays with who and why.
route('POST', '/api/inst/devices/:id/void', (ctx) => {
  const u = ctx.user; instOver(u);
  const dv = deviceForWrite(int(ctx.params.id)), reason = reasonOf(ctx.body.reason);
  const j = q.get(`SELECT j.id FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id WHERE jd.device_id=? AND jd.removed_at IS NULL AND j.${OPEN_JOB} ORDER BY j.id LIMIT 1`, dv.id);
  if (j) throw new HttpError(409, `This device is on an open job (${jobNo(j.id)}).`);
  // review M7: its sub-devices may be real (a handpiece on a wrongly entered chair), so they are dealt with first, one by one (6.12)
  // Task 6 carry N1: a sub-device already removed or replaced is history, not a real part waiting for a decision: it never blocks the void
  if (q.get(`SELECT 1 FROM inst_devices WHERE parent_id=? AND ${LIVE_DEVICE} AND status NOT IN ('removed','replaced')`, dv.id)) throw new HttpError(409, 'Move or void its sub-devices first.');
  tx(() => {
    const t = stampAfter(dv.updated_at);
    // ...and is let go (no longer under the voided device), with a line in its own history
    for (const s of q.all(`SELECT id FROM inst_devices WHERE parent_id=? AND ${LIVE_DEVICE}`, dv.id)) {
      q.run(`UPDATE inst_devices SET parent_id=NULL, updated_by=?, updated_at=? WHERE id=?`, u.id, t, s.id);
      deviceEvent(s.id, 'edited', { user: u, detail: { parent_id: { old: dv.id, new: null } }, note: `No longer under ${deviceNo(dv.id)}: ${deviceNo(dv.id)} was voided` });
    }
    updateRow('inst_devices', dv.id, { voided_by: u.id, voided_at: t, void_reason: reason, updated_by: u.id, updated_at: t });
    deviceEvent(dv.id, 'voided', { user: u, note: reason });
    log(u, 'inst_device_voided', { entity_type: 'inst_device', entity_id: dv.id, detail: `${deviceNo(dv.id)} ${dv.brand} ${dv.model}: ${reason}` });
  });
  return { ok: true };
});

// POST /api/inst/devices/:id/merge (oversight, for duplicates): warranties, open jobs and open alerts move to the kept device; signed visit rows
// keep their device id and are read through merged_into.
route('POST', '/api/inst/devices/:id/merge', (ctx) => {
  const u = ctx.user, b = ctx.body; instOver(u);
  const dv = deviceForWrite(int(ctx.params.id));
  const into = deviceById(int(b.into_id));
  if (!into || into.voided_at || into.merged_into) bad('Choose the device to keep.');
  if (into.id === dv.id) bad('Choose another device to keep.');
  // review I1: a device is never its own parent or descendant (sub-devices are one level, under a main device of the same clinic)
  if (into.parent_id === dv.id) bad('A device cannot be merged into one of its own sub-devices. Merge the sub-device into it instead.');
  const reason = reasonOf(b.reason);
  tx(() => {
    const t = now();
    q.run(`UPDATE inst_warranties SET device_id=?, updated_by=?, updated_at=? WHERE device_id=?`, into.id, u.id, t, dv.id);
    // the merged device's sub-devices move under the kept one only when it is a main device at the same clinic; otherwise they stand alone
    const adopt = into.parent_id == null && into.clinic_id === dv.clinic_id;
    for (const s of q.all(`SELECT id FROM inst_devices WHERE parent_id=?`, dv.id)) {
      q.run(`UPDATE inst_devices SET parent_id=?, updated_at=? WHERE id=?`, adopt ? into.id : null, t, s.id);
      deviceEvent(s.id, 'edited', { user: u, detail: { parent_id: { old: dv.id, new: adopt ? into.id : null } },
        note: adopt ? `Now under ${deviceNo(into.id)}: ${deviceNo(dv.id)} was merged into it` : `No longer a sub-device: ${deviceNo(dv.id)} was merged into ${deviceNo(into.id)}` });
    }
    for (const jd of q.all(`SELECT jd.job_id FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id WHERE jd.device_id=? AND jd.removed_at IS NULL AND j.${OPEN_JOB}`, dv.id)) {
      q.run(`INSERT OR IGNORE INTO inst_job_devices (job_id, device_id, note, added_by, added_at) VALUES (?,?,?,?,?)`, jd.job_id, into.id, `Merged from ${deviceNo(dv.id)}`, u.id, t);
      q.run(`UPDATE inst_job_devices SET removed_by=?, removed_at=?, note=? WHERE job_id=? AND device_id=?`, u.id, t, `Merged into ${deviceNo(into.id)}`, jd.job_id, dv.id);
    }
    q.run(`UPDATE inst_alert_items SET device_id=? WHERE device_id=? AND alert_id IN (SELECT id FROM inst_alerts WHERE status='open')`, into.id, dv.id);
    q.run(`UPDATE inst_devices SET possible_dup_of=NULL, possible_dup_reason='' WHERE id=? AND possible_dup_of=?`, into.id, dv.id); // decided
    updateRow('inst_devices', dv.id, { merged_into: into.id, updated_by: u.id, updated_at: stampAfter(dv.updated_at) });
    deviceEvent(dv.id, 'merged', { user: u, note: `Merged into ${deviceNo(into.id)}: ${reason}`, detail: { merged_into: { old: null, new: into.id } } });
    // Task 8 review M-2: the merged device's photos (nameplate, notes) move to the kept device; its merge line names them
    const moved = q.all(`SELECT id FROM inst_photos WHERE attached_type='device' AND attached_id=? ORDER BY id`, dv.id).map((p) => p.id);
    if (moved.length) q.run(`UPDATE inst_photos SET attached_id=? WHERE attached_type='device' AND attached_id=?`, into.id, dv.id);
    deviceEvent(into.id, 'merged', { user: u, note: `${deviceNo(dv.id)} merged into this device${moved.length ? ` (with ${moved.length} photo${moved.length === 1 ? '' : 's'})` : ''}: ${reason}`,
      detail: moved.length ? { photo_ids: moved } : null });
    log(u, 'inst_device_merged', { entity_type: 'inst_device', entity_id: into.id, detail: `${deviceNo(dv.id)} merged into ${deviceNo(into.id)}: ${reason}` });
  });
  return { ok: true, id: into.id };
});

// POST /api/inst/devices/:id/warranties, PATCH /api/inst/warranties/:id (validateWarranty, 7.1); every change kept old -> new.
route('POST', '/api/inst/devices/:id/warranties', (ctx) => {
  const u = ctx.user; instReg(u);
  const dv = deviceForWrite(int(ctx.params.id));
  const w = validateWarranty(ctx.body, dv);
  const id = tx(() => {
    const t = now();
    const id = insertRow('inst_warranties', { ...w, device_id: dv.id, status: 'active', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
    deviceEvent(dv.id, 'warranty_added', { user: u, detail: { warranty_id: id, kind: w.kind, basis: w.basis, start_date: w.start_date, months: w.months, end_date: w.end_date } });
    return id;
  });
  return { id };
});
route('PATCH', '/api/inst/warranties/:id', (ctx) => {
  const u = ctx.user, b = ctx.body; instReg(u);
  const w = q.get(`SELECT * FROM inst_warranties WHERE id=?`, int(ctx.params.id)) || notFound('Warranty not found.');
  if (w.status !== 'active') throw new HttpError(409, 'This warranty was voided.');
  const dv = deviceForWrite(w.device_id);
  if (String(b.base_updated_at ?? '') !== w.updated_at) throw new HttpError(409, 'This warranty changed; reload.');
  const row = validateWarranty(b, dv, { current: w });
  const changes = diffOf(w, row, W_FIELDS);
  if (!Object.keys(changes).length) return { ok: true, updated_at: w.updated_at };
  const updatedAt = stampAfter(w.updated_at);
  tx(() => {
    const set = { updated_by: u.id, updated_at: updatedAt }; for (const f of Object.keys(changes)) set[f] = row[f];
    updateRow('inst_warranties', w.id, set);
    deviceEvent(dv.id, 'warranty_changed', { user: u, note: 'Warranty edited', detail: { warranty_id: w.id, ...changes } });
  });
  return { ok: true, updated_at: updatedAt };
});
route('POST', '/api/inst/warranties/:id/void', (ctx) => {
  const u = ctx.user; instOver(u);
  const w = q.get(`SELECT * FROM inst_warranties WHERE id=?`, int(ctx.params.id)) || notFound('Warranty not found.');
  if (w.status !== 'active') throw new HttpError(409, 'This warranty was voided.');
  const reason = reasonOf(ctx.body.reason);
  tx(() => {
    const t = stampAfter(w.updated_at);
    updateRow('inst_warranties', w.id, { status: 'void', voided_by: u.id, voided_at: t, void_reason: reason, updated_by: u.id, updated_at: t });
    deviceEvent(w.device_id, 'warranty_void', { user: u, note: reason, detail: { warranty_id: w.id, status: { old: 'active', new: 'void' } } });
    log(u, 'inst_warranty_voided', { entity_type: 'inst_warranty', entity_id: w.id, detail: `${deviceNo(w.device_id)} ${w.kind} warranty: ${reason}` });
  });
  return { ok: true };
});

// GET/PUT /api/inst/categories (oversight): label, interval, needs, counter, sort, active; switched off, never deleted; logged old -> new.
route('GET', '/api/inst/categories', (ctx) => { instOver(ctx.user); return { categories: [...instCategories().values()], site_needs: SITE_NEEDS }; });
route('PUT', '/api/inst/categories', (ctx) => {
  const u = ctx.user; instOver(u);
  const list = ctx.body.categories; if (!Array.isArray(list) || !list.length || list.length > 100) bad('Send the categories to save.');
  const cats = instCategories(), rows = [];
  for (const x of list) {
    const o = x && typeof x === 'object' ? x : {};
    const key = typeof o.key === 'string' ? o.key.trim() : '';
    const cur = cats.get(key);
    if (!cur && !/^[a-z][a-z0-9_]{1,39}$/.test(key)) bad('A new category needs a key of small letters, digits and _.');
    const get = (k, def) => (o[k] !== undefined ? o[k] : cur ? cur[k] : def);
    const label = cleanName(str(get('label', ''), 200)); if (!label || label.length > 80) bad('A category name is 1 to 80 characters.');
    let months = get('service_months', null);
    if (months === '' || months === null) months = null;
    else { months = Number(months); if (!Number.isInteger(months) || months < 1 || months > 60) bad('A service interval is a whole number of months from 1 to 60, or none.'); }
    const counter = get('counter_kind', null) || null; if (counter && !COUNTER_KINDS.includes(counter)) bad('Choose a counter: hours, cycles or exposures, or none.');
    const needsIn = get('needs', ''), needs = (Array.isArray(needsIn) ? needsIn : String(needsIn ?? '').split(',')).map((s) => String(s).trim()).filter(Boolean);
    if (needs.some((s) => !SITE_NEEDS.includes(s))) bad('Choose site needs from the list.');
    const sort = int(get('sort', 0)) ?? 0;
    rows.push({ key, cur, next: { key, label, service_months: months, counter_kind: counter, needs: [...new Set(needs)].join(','), xray: flag(get('xray', 0)), sort, active: flag(get('active', 1)) } });
  }
  const show = (v) => (v === null || v === undefined || v === '' ? 'none' : v);
  tx(() => {
    for (const { key, cur, next } of rows) {
      if (!cur) { insertRow('inst_categories', next); log(u, 'inst_categories', { detail: `${key}: added (${next.label})` }); continue; }
      const ch = diffOf(cur, next, ['label', 'service_months', 'counter_kind', 'needs', 'xray', 'sort', 'active']);
      if (!Object.keys(ch).length) continue;
      q.run(`UPDATE inst_categories SET label=?, service_months=?, counter_kind=?, needs=?, xray=?, sort=?, active=? WHERE key=?`, next.label, next.service_months, next.counter_kind, next.needs, next.xray, next.sort, next.active, key);
      log(u, 'inst_categories', { detail: `${key}: ${Object.entries(ch).map(([f, v]) => `${f.replace(/_/g, ' ')} ${show(v.old)} → ${show(v.new)}`).join('; ')}` });
    }
  });
  return { ok: true, categories: [...instCategories().values()] };
});

// GET /api/inst/search?q= (engineers and oversight): clinics (name, doctor, phone digits from 6), devices (serial, D-number, model), jobs
// (J-number). Western digits first. At most 30.
route('GET', '/api/inst/search', (ctx) => {
  instReg(ctx.user);
  const text = westernDigits(str(new URL(ctx.req.url, 'http://x').searchParams.get('q'), 120)).trim();
  if (!text) return { results: [] };
  const out = [], add = (r) => { if (out.length < 30 && !out.some((x) => x.type === r.type && x.id === r.id)) out.push(r); };
  const num = (letter) => { const m = new RegExp(`^${letter}-?\\s*(\\d{1,12})$`, 'i').exec(text); return m ? Number(m[1]) : null; };
  const names = new Map(q.all(`SELECT id, name FROM inst_clinics`).map((c) => [c.id, c.name]));
  const devOut = (d) => ({ type: 'device', id: d.id, no: deviceNo(d.id), title: `${d.brand} ${d.model}`.trim() || d.category, sub: `${deviceNo(d.id)} · ${names.get(d.clinic_id) || ''} · ${d.room}`, clinic_id: d.clinic_id });
  const jn = num('j'); if (jn) { const j = q.get(`SELECT id, title, clinic_id FROM inst_jobs WHERE id=?`, jn); if (j) add({ type: 'job', id: j.id, no: jobNo(j.id), title: j.title, sub: names.get(j.clinic_id) || '', clinic_id: j.clinic_id }); }
  const dn = num('d'); if (dn) { const d = q.get(`SELECT * FROM inst_devices WHERE id=? AND ${LIVE_DEVICE}`, dn); if (d) add(devOut(d)); }
  const cn = num('c'); if (cn) { const c = q.get(`SELECT * FROM inst_clinics WHERE id=? AND voided_at IS NULL AND active=1`, cn); if (c) add({ type: 'clinic', id: c.id, no: clinicNo(c.id), title: c.name, sub: [c.doctor, c.area].filter(Boolean).join(' · ') }); }
  const nk = nameKey(text), digits = text.replace(/\D/g, ''), pk = digits.length >= 6 ? phoneKey(text) : '', sk = serialKey(text);
  for (const c of q.all(`SELECT * FROM inst_clinics WHERE voided_at IS NULL AND active=1 ORDER BY name COLLATE NOCASE, id`)) {
    if ((nk.length >= 2 && (nameKey(c.name).includes(nk) || nameKey(c.doctor).includes(nk))) || (pk && (c.phone_key.includes(pk) || c.phone2_key.includes(pk))))
      add({ type: 'clinic', id: c.id, no: clinicNo(c.id), title: c.name, sub: [c.doctor, c.area].filter(Boolean).join(' · ') });
  }
  for (const d of q.all(`SELECT * FROM inst_devices WHERE ${LIVE_DEVICE} ORDER BY id DESC`)) {
    if ((sk.length >= 3 && d.serial_key.includes(sk)) || (nk.length >= 2 && nameKey(d.model).includes(nk))) add(devOut(d));
  }
  return { results: out };
});

// GET /api/inst/lookup?q= | ?clinic=ID (Reception while sending a call, engineers, oversight; spec 3.3): only the short summary: per clinic its
// name, doctor, area and phone, per device its type, brand, model, room and "In warranty". Never serials, histories or papers (C11).
// q needs 3 letters or 6 digits; at most 10 clinics. ?clinic= only for a clinic this person's lookup gave in the last 30 minutes, or the
// clinic of a call their department sent. 60 calls a minute per person.
const LOOKUP_SEEN = new Map(); // user id -> Map(clinic id -> ms when the lookup gave it)
const LOOKUP_CALLS = new Map(); // user id -> the times of their calls in the last minute
// One lookup by this person: 429 past 60 a minute. Task 9 (Task 6 review M9): Reception's "Possible same clinic" answer while adding a clinic
// counts too, so the duplicate guard is no way around the limit.
function lookupTick(u) {
  const t = Date.now(), calls = (LOOKUP_CALLS.get(u.id) || []).filter((x) => t - x < 60000);
  if (calls.length >= 60) { LOOKUP_CALLS.set(u.id, calls); throw new HttpError(429, 'Too many lookups. Wait a minute and try again.'); }
  calls.push(t); LOOKUP_CALLS.set(u.id, calls);
}
// The clinics this person's lookup gave in the last 30 minutes (Map id -> ms); remember(ids) adds clinics it was just given.
function lookupSeen(u, remember = []) {
  const t = Date.now(), seen = LOOKUP_SEEN.get(u.id) || new Map();
  for (const [k, at] of seen) if (t - at > 30 * 60000) seen.delete(k);
  for (const id of remember) seen.set(id, t);
  LOOKUP_SEEN.set(u.id, seen);
  return seen;
}
// withIds: the device ids too, only for one clinic asked by ?clinic= (the New service call ticks its devices: spec 5.8); never in a search.
function lookupRows(clinics, { withIds = false } = {}) {
  const ids = clinics.map((c) => c.id), today = localDay(), cats = instCategories();
  const devs = ids.length ? q.all(`SELECT id, clinic_id, category, brand, model, room FROM inst_devices WHERE clinic_id IN (SELECT value FROM json_each(?)) AND ${LIVE_DEVICE}
    AND status NOT IN ('removed','replaced') ORDER BY room COLLATE NOCASE, id`, JSON.stringify(ids)) : [];
  const ws = warrantiesOf(devs.map((x) => x.id));
  return clinics.map((c) => ({ id: c.id, name: c.name, doctor: c.doctor, area: c.area, phone: c.phone,
    devices: devs.filter((x) => x.clinic_id === c.id).map((x) => ({ ...(withIds ? { id: x.id } : {}), category: (cats.get(x.category) || {}).label || x.category, brand: x.brand, model: x.model, room: x.room, in_warranty: inWarranty(ws.get(x.id), today) })) }));
}
route('GET', '/api/inst/lookup', (ctx) => {
  const u = ctx.user, full = regAccess(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  lookupTick(u);
  const t = Date.now(), seen = lookupSeen(u);
  const sp = new URL(ctx.req.url, 'http://x').searchParams;
  const live = `SELECT id, name, doctor, area, phone, phone_key, phone2_key FROM inst_clinics WHERE voided_at IS NULL AND active=1`;
  if (sp.get('clinic') !== null) {
    const c = q.get(`${live} AND id=?`, int(sp.get('clinic')));
    if (!c || (!full && !seen.has(c.id) && !q.get(`SELECT 1 FROM inst_jobs WHERE clinic_id=? AND from_department_id=?`, c.id, u.department_id))) notFound('Clinic not found.');
    return { clinics: lookupRows([c], { withIds: true }) };
  }
  const text = westernDigits(str(sp.get('q'), 120)), digits = text.replace(/\D/g, ''), letters = nameKey(text).replace(/[^\p{L}]/gu, '');
  let rows;
  if (digits.length >= 6) { const pk = phoneKey(text) || digits; rows = q.all(`${live} ORDER BY name COLLATE NOCASE, id`).filter((c) => c.phone_key.includes(pk) || c.phone2_key.includes(pk)); }
  else if (letters.length >= 3) { const nk = nameKey(text); rows = q.all(`${live} ORDER BY name COLLATE NOCASE, id`).filter((c) => nameKey(c.name).includes(nk) || nameKey(c.doctor).includes(nk)); }
  else bad('Type at least 3 letters or 6 digits.');
  rows = rows.slice(0, 10);
  for (const c of rows) seen.set(c.id, t);
  return { clinics: lookupRows(rows) };
});

// ---- photos (Task 8; spec 4.4 inst_photos, 4.8 Photos, 10.3, 11.3 Site changes 1 and 9): Installation's photos on the shared photo store.
// Who adds: engineers (either home tool) and oversight, any step; Reception only intake photos, for a clinic its lookup gave in the last 30
// minutes or the clinic of a call its department sent. Who sees (C11): exactly who may see the item the photo is attached to; an unattached
// photo only its uploader and oversight. Every rule asks the Task 4 helpers, so with the tools off nobody (oversight included) adds or sees one.
const INST_PHOTO_STEPS = ['before', 'after', 'check', 'nameplate', 'intake', 'note'];
const INST_PHOTO_PARAMS = ['clinic', 'step', 'source', 'taken_at', 'exif_taken_at', 'w', 'h', 'compressed', 'project'];
const instPhotoPeople = (u) => instAdmin(u) || isEngineer(u, 'inst_register') || isEngineer(u, 'inst_jobs');
// Reception may add a photo for a clinic its lookup gave in the last 30 minutes (the same memory as ?clinic=), or the clinic of an OPEN call its
// department sent (review M-9: the calls it follows; a closed call drops off).
function recSawClinic(u, clinicId) {
  const at = (LOOKUP_SEEN.get(u.id) || new Map()).get(clinicId);
  return (at != null && Date.now() - at <= 30 * 60000) || !!q.get(`SELECT 1 FROM inst_jobs WHERE clinic_id=? AND from_department_id=? AND ${OPEN_JOB}`, clinicId, u.department_id);
}
// The phone's own words for when the photo was taken: an ISO time (taken_at) and the camera's EXIF form "2026:10:21 11:14:58" (exif_taken_at).
const photoWhen = (v) => { const s = str(v, 40); return s && /^\d{4}[-:]\d{2}[-:]\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?)?(Z|[+-]\d{2}:?\d{2})?$/.test(s) ? s : null; };
const photoSide = (v) => { const n = int(v); return n && n > 0 && n <= 30000 ? n : null; };
// The job a photo's item belongs to (visit, check, job, job event, message), or null.
function instPhotoJob(r) {
  const id = r.attached_id;
  const jid = r.attached_type === 'job' ? id
    : r.attached_type === 'visit' ? (q.get(`SELECT job_id FROM inst_visits WHERE id=?`, id) || {}).job_id
    : r.attached_type === 'job_event' ? (q.get(`SELECT job_id FROM inst_job_events WHERE id=?`, id) || {}).job_id
    : r.attached_type === 'msg' ? (q.get(`SELECT job_id FROM inst_job_msgs WHERE id=?`, id) || {}).job_id
    : r.attached_type === 'check' ? (q.get(`SELECT v.job_id FROM inst_visit_checks c JOIN inst_visits v ON v.id=c.visit_id WHERE c.id=?`, id) || {}).job_id : null;
  return jid ? q.get(`SELECT * FROM inst_jobs WHERE id=?`, jid) || null : null;
}
// A person no longer in Installation who was booked on, or went to, a visit at this clinic in the last 14 days (canSendLateReport's
// 'left_installation'): they may add the photos of the report they are still sending (Task 11 fix round 1 M-6)
function leftSender(u, clinicId) {
  if (!u || !u.active || isOversight(u) || !instOn() || u.department_id === instHomeId()) return false;
  return !!q.get(`SELECT 1 FROM inst_visit_people p JOIN inst_visits v ON v.id=p.visit_id JOIN inst_jobs j ON j.id=v.job_id WHERE p.user_id=? AND p.role IN ('booked','went')
    AND j.clinic_id=? AND v.planned_date>=?`, u.id, clinicId, localDay(new Date(Date.now() - 14 * 864e5)));
}
// instPhotoView(u, row): unattached -> its uploader (while they still have an Installation tool) and oversight; on a device -> engineers and
// oversight; on a job, visit, check, job event or message -> canSeeJobFull, and Reception only the intake photos it took on its department's
// calls; a check photo also for canSeeTag on the project. Nobody while the tools are off.
function instPhotoView(u, r) {
  if (!u || !instOn()) return false;
  if (r.attached_type == null) return instAdmin(u) || (r.uploaded_by === u.id && (instPhotoPeople(u) || isRec(u) || leftSender(u, r.clinic_id)));
  if (r.attached_type === 'device') { // review M-1: exactly the device page's rule (Clinics & devices; a voided device for oversight only)
    const dv = q.get(`SELECT voided_at FROM inst_devices WHERE id=?`, r.attached_id);
    return dv ? regAccess(u) && (!dv.voided_at || instAdmin(u)) : instAdmin(u);
  }
  const j = instPhotoJob(r);
  if (!j) return instAdmin(u);
  if (canSeeJobFull(u, j)) return true;
  if (r.step === 'intake' && r.uploaded_by === u.id && isRec(u, j)) return true;
  if (r.attached_type === 'check') {
    // Task 13 fix round 1 M-6: the project's own department sees only what its tag shows: the photos of Site's points of a done visit
    const c = q.get(`SELECT c.responsible, v.status FROM inst_visit_checks c JOIN inst_visits v ON v.id=c.visit_id WHERE c.id=?`, r.attached_id);
    if (!c || c.responsible !== 'site' || c.status !== 'done') return false;
    const p = r.project_id || j.project_id ? q.get(`SELECT * FROM projects WHERE id=?`, r.project_id || j.project_id) : null; return !!p && canSeeTag(u, p);
  }
  return false;
}
// Task 12 replaced Task 8's stand-in: a photo of a signed visit (visitSigned, the sign-off rule of 4.4 with Q6's doctor only), whether it is a
// before, after or nameplate photo of the visit or the photo of one of its site points, tells the CEO when it is removed.
const photoVisitId = (r) => (r.attached_type === 'visit' ? r.attached_id : r.attached_type === 'check' ? (q.get(`SELECT visit_id FROM inst_visit_checks WHERE id=?`, r.attached_id) || {}).visit_id : null);
const INST_PHOTOS = photoStore({
  table: 'inst_photos', scopeCol: 'clinic_id', scopeParam: 'clinic', target: 'inst_photo', entity: 'inst_photo', removedAction: 'inst_photo_removed', params: INST_PHOTO_PARAMS,
  canUpload(u, clinicId, qp) {
    const full = instPhotoPeople(u);
    // Task 11 fix round 1 M-6 (ruling): someone who left Installation may still add the photos of the visit report they are sending (the
    // canSendLateReport 'left_installation' rule: booked on or went to a visit at this clinic in the last 14 days)
    if (!full && clinicId != null && ['before', 'after', 'nameplate', 'check'].includes(qp.step) && leftSender(u, clinicId)) return clinicForWrite(clinicId).id;
    if (!full && !isRec(u)) forbid(INST_NO_TOOL);
    if (!INST_PHOTO_STEPS.includes(qp.step)) bad('Choose what the photo shows.');
    if (!full && qp.step !== 'intake') forbid('Reception adds photos to a call only.');
    if (clinicId == null) bad('Choose the clinic.');
    const c = clinicForWrite(clinicId);
    if (!full && !recSawClinic(u, clinicId) && !recSawClinic(u, c.id)) forbid('Look the clinic up first.');
    return c.id;
  },
  canView: instPhotoView,
  isOver: instAdmin,
  canDelete: (u) => instAdmin(u) && u.role === 'admin',
  extraCols: (qp, clinicId) => ({
    step: qp.step, source: qp.source === 'camera' || qp.source === 'gallery' ? qp.source : 'unknown', taken_at: photoWhen(qp.taken_at), exif_taken_at: photoWhen(qp.exif_taken_at),
    width: photoSide(qp.w), height: photoSide(qp.h), compressed: qp.compressed === '0' ? 0 : 1, project_id: projectRefOk(qp.project, clinicId),
  }),
  // a photo of a signed visit removed: the CEO is told (spec 4.8)
  afterDelete(r, u, reason, mails) {
    const vid = photoVisitId(r);
    if (!vid || !visitSigned(vid)) return;
    const v = q.get(`SELECT job_id FROM inst_visits WHERE id=?`, vid);
    const ceos = q.all(`SELECT id FROM users WHERE active=1 AND role='ceo'`).map((x) => x.id);
    const m = instNotify(ceos, 'inst_visit', `${u.name} removed a photo from a signed visit (${jobNo(v.job_id)})`, reason, instLink.job(v.job_id), u.id, { deferEmail: true, entity: ['inst_job', v.job_id] });
    if (typeof m === 'function') mails.push(m);
  },
});
CLEANUPS.push(function instPhotos(now) { INST_PHOTOS.cleanup(now); });
// The photos of an item for its page: never a file name; a removed photo says who removed it (the coordinator, or Roots after 30 days) and why.
function instPhotoList(where, params) {
  return q.all(`SELECT p.*, u.name AS by_name, x.name AS deleted_by_name FROM inst_photos p LEFT JOIN users u ON u.id=p.uploaded_by LEFT JOIN users x ON x.id=p.deleted_by
    WHERE ${where} ORDER BY p.id`, ...params).map((p) => ({ id: p.id, step: p.step, source: p.source, taken_at: p.taken_at, created_at: p.created_at, by_name: p.by_name || '',
    thumb: !!p.thumb_name && !p.deleted_at, removed: p.deleted_at ? { by_name: p.deleted_by_name || '', at: p.deleted_at, reason: p.delete_reason || '' } : null }));
}
route('POST', '/api/inst/photos', (ctx) => INST_PHOTOS.upload(ctx), { raw: true });
route('POST', '/api/inst/photos/:id/thumb', (ctx) => INST_PHOTOS.thumb(ctx), { raw: true });
for (const mode of ['view', 'thumb', 'download']) route('GET', `/api/inst/photos/:id/${mode}`, (ctx) => INST_PHOTOS.serve(ctx, mode));
route('DELETE', '/api/inst/photos/:id', (ctx) => INST_PHOTOS.del(ctx));
// photo_ids on an item: an array of at most `max` (the route's own limit, spec 10.3), else 400 with the limit
const photoIdsAtMost = (ids, max) => { if (ids !== undefined && ids !== null && (!Array.isArray(ids) || ids.length > max)) bad(`Attach at most ${max} photo${max === 1 ? '' : 's'}.`); };

// ---- the register, part II (Task 7; spec 3.3 with R-6, 4.4 inst_project_links and inst_links, 4.7 step 5, 4.8, 5.11, 5.22, 11.3 1.2 changes
// 2, 4, 5, 6 and 9): project links, the project summary Installation may read, and Installation's own papers. Nothing is deleted here: an
// unlink is the link row with who and when; the coordinator's delete of a file leaves its link row, which keeps the name (file_title).
const ONLY_OVER = 'Only the coordinator or CEO can do this.';
// -- project links
// The clinic of a new project is made from its name and doctor, unless the duplicate guard (4.4) finds a possible match; then the link stays
// without a clinic and oversight links it (PUT …/link). When the clinic is first set on a fit-out, every engineer is told once.
function linkClinicSet(p, clinicId, user, mails, { event = true } = {}) {
  q.run(`UPDATE inst_project_links SET clinic_id=? WHERE project_id=?`, clinicId, p.id);
  if (event) clinicEvent(clinicId, 'linked_project', { user, project_id: p.id, note: p.name, source: user ? 'manual' : 'project' });
  const l = q.get(`SELECT devices_prompted_at FROM inst_project_links WHERE project_id=?`, p.id);
  if (l.devices_prompted_at || p.job_type === 'lab') return;
  q.run(`UPDATE inst_project_links SET devices_prompted_at=? WHERE project_id=?`, now(), p.id);
  const m = instNotify(instPeople(), 'inst_device', `List the devices for ${p.name}`, [deptName(p.department_id), p.doctor].filter(Boolean).join(' · '),
    instLink.register(`project=${p.id}`), user ? user.id : undefined, { deferEmail: true });
  if (mails && typeof m === 'function') mails.push(m);
}
// instLinkProject(p, { user, mails, clinic }) -> { clinic_id, created }. INSERT OR IGNORE: a project already linked is left as it is. armed_at
// is now, or (a sweep finding a project made while 1.6 was not running, 4.7 step 5; review I-3) the project's own created_at, but only for a
// project created after both inst_first_start and inst_on_since: a project made while the tools were simply off is armed now. A lab job's
// visits are off. started_at is stamped when the project has already started. clinic: false (the sweep, for a delivered project; review I-2)
// writes the row only: no clinic, no "List the devices". mails: a list the caller sends after its COMMIT (none at start-up).
function instLinkProject(p, { user = null, mails = null, clinic = true } = {}) {
  return tx(() => {
    const t = now(), first = getSet('inst_first_start'), onSince = getSet('inst_on_since'), lab = p.job_type === 'lab';
    const armed = !user && first && onSince && p.created_at > first && p.created_at > onSince ? p.created_at : t;
    const ins = q.run(`INSERT OR IGNORE INTO inst_project_links (project_id, visits, visits_off_reason, armed_at, started_at, linked_by, linked_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?)`,
      p.id, lab ? 'off' : 'on', lab ? 'Lab job: no site visits' : '', armed, projectStarted(p.id) ? t : null, user ? user.id : null, t, user ? user.id : null, t);
    if (!Number(ins.changes)) return { clinic_id: q.get(`SELECT clinic_id FROM inst_project_links WHERE project_id=?`, p.id).clinic_id, created: false };
    if (!clinic) return { clinic_id: null, created: true };
    const cand = { name: cleanName(p.name).slice(0, 200) || `Project ${p.id}`, doctor: cleanName(p.doctor).slice(0, 200), phone: '', phone2: '', city: '' };
    if (possibleClinics(cand).length) return { clinic_id: null, created: true };
    const id = insertRow('inst_clinics', { kind: 'clinic', name: cand.name, doctor: cand.doctor, check_details: 1, source: 'project',
      created_by: user ? user.id : null, created_at: t, updated_by: user ? user.id : null, updated_at: t });
    clinicEvent(id, 'added', { user, source: 'project', project_id: p.id, note: `Made from the project ${p.name}` });
    linkClinicSet(p, id, user, mails);
    return { clinic_id: id, created: true };
  });
}
// POST /api/projects (spec 11.3 1.2 change 2), next to mktOnProjectCreated: a live, non-lab project of a visit department, while Installation is on.
// A failure here never fails the project: it is written already, and the next start's sweep links it.
function instOnProjectCreated(p, user) {
  if (!instOn() || p.archived || p.job_type === 'lab' || !instVisitDepts().includes(p.department_id)) return;
  const mails = [];
  try { instLinkProject(p, { user, mails }); } catch (e) { console.error('  Linking the project for Installation failed:', e.message); return; }
  sendLater(mails);
}
// The sweep (4.7 step 5): at every start, after a department save and when the visit departments change. Returns the mail functions.
// Review I-2: every live non-lab project of the visit departments gets its link row; only those not yet delivered get a clinic made from
// them and the engineers' "List the devices" (a delivered fit-out's devices come in through the import, and oversight links it if wanted).
function instLinkAll() {
  const mails = [], depts = instVisitDepts();
  if (!instOn() || !depts.length) return mails;
  for (const p of q.all(`SELECT * FROM projects WHERE archived=0 AND COALESCE(job_type,'')<>'lab' AND department_id IN (${depts.map(() => '?').join(',')})
      AND id NOT IN (SELECT project_id FROM inst_project_links) ORDER BY id`, ...depts)) {
    try { instLinkProject(p, { mails, clinic: p.phase !== 'delivered' }); } catch (e) { console.error('  Linking a project for Installation failed:', e.message); }
  }
  return mails;
}
// The two site visits as the summary and the By project tab show them (Task 13): on or off (with the reason), "Not needed" (with the reason), the
// job's own status word once it exists, otherwise where the visit stands; for visit 2 the stage it follows and how it was found (5.18 words),
// level_id (the per-project choice) and choose (the per-project choice is open: only while Setup's stages find none). tone: the word's colour.
function visitsOf(l, p) {
  const off = !l || l.visits === 'off', cfg = visitConfig();
  const r = p ? resolveVisit2Stage(p, cfg[2], l || null) : { how: 'no_match', level: null };
  const HOW = { template: 'from template', name: 'matched by name', project: 'chosen for this project' };
  const one = (n) => {
    const c = cfg[n], j = l && p ? svJob(p.id, n) : null, skip = l ? l[`visit${n}_skip`] : '';
    let word, tone = 'blue-grey';
    if (!l) word = 'No site visits';
    else if (off) { word = 'Site visits switched off'; tone = 'amber'; }
    else if (skip && !(j && !['cancelled', 'declined'].includes(j.status))) word = 'Not needed';
    else if (j) { word = JOB_WORD(j, jobExtras(j)); tone = JOB_TONE[j.status] || 'blue-grey'; }
    else if (!c) word = 'Not chosen yet';
    else if (!c.on) word = 'Switched off in Setup';
    else if (n === 1) {
      const started = !!l.started_at || projectStarted(p.id), setAt = getSet('inst_visit_stages_set_at', '');
      word = !started ? 'Due when the project starts' : l.started_at && (l.started_at < setAt || l.started_at <= l.armed_at) ? 'Started before visits were switched on' : 'Not made yet';
      if (word !== 'Due when the project starts') tone = 'amber';
    } else if (r.how === 'none_template') word = 'Not for this template';
    else if (r.how === 'no_match') { word = 'No stage matched — choose one'; tone = 'red'; }
    else word = `Due after ${r.level.name} (${r.level.progress}%)`;
    const o = { on: !off, word, tone, reason: off ? (l ? l.visits_off_reason : '') : skip || '', job: j ? { id: j.id, no: jobNo(j.id), status: j.status } : null };
    if (n === 2) Object.assign(o, { level_id: l ? l.visit2_level_id : null, how: r.how, follows: r.level ? `${r.level.name} (${HOW[r.how]})` : '', choose: ['no_match', 'project'].includes(r.how) });
    return o;
  };
  return { 1: one(1), 2: one(2) };
}
// GET /api/inst/projects/:id (canSeeInstProject; 3.3 with R-6): the summary view only. Never the project's team, members, submissions, requests,
// problems or money; its papers read-only (opening one goes through fileAccess and serveFile, which records Seen by).
route('GET', '/api/inst/projects/:id', (ctx) => {
  const u = ctx.user;
  if (!instAdmin(u) && !isEngineer(u, 'inst_register') && !isEngineer(u, 'inst_jobs')) forbid(INST_NO_TOOL);
  const p = q.get(`SELECT * FROM projects WHERE id=?`, int(ctx.params.id)) || notFound('Project not found.');
  if (!canSeeInstProject(u, p)) forbid();
  const l = q.get(`SELECT * FROM inst_project_links WHERE project_id=?`, p.id);
  const c = l && l.clinic_id ? clinicById(l.clinic_id) : null;
  const today = localDay(), alertDays = alertDaysNow(), cats = instCategories();
  const devs = q.all(`SELECT * FROM inst_devices WHERE project_id=? AND ${LIVE_DEVICE} ORDER BY room COLLATE NOCASE, COALESCE(parent_id, id), id`, p.id);
  const ws = warrantiesOf(devs.map((x) => x.id));
  return {
    id: p.id, name: p.name, doctor: p.doctor, phase: p.phase, department_name: deptName(p.department_id), job_type: p.job_type, details: instReadsAll(p) ? p.details : '',
    stages: q.all(`SELECT id, name, progress, start_date, end_date, sort FROM levels WHERE project_id=? ORDER BY sort, id`, p.id),
    visits: visitsOf(l, p),
    clinic: c ? { id: c.id, name: c.name } : null,
    devices: devs.map((dv) => ({ ...deviceCard(dv, ws.get(dv.id), cats, today, alertDays), expected_delivery_date: dv.expected_delivery_date, delivery_date: dv.delivery_date,
      expected_install_date: dv.expected_install_date, install_date: dv.install_date, handover_date: dv.handover_date,
      install_job: openInstallJob(dv.id) })), // Task 9: the open installation job it is on (Plan installation leaves it out), or null
    jobs: q.all(`SELECT id, kind, title, status, created_at FROM inst_jobs WHERE project_id=? ORDER BY id DESC LIMIT 100`, p.id).map((j) => ({ ...j, no: jobNo(j.id) })),
    papers: instReadsAll(p) ? q.all(`SELECT id, title, original_name, created_at FROM files WHERE kind='paper' AND project_id=? ORDER BY created_at DESC, id DESC`, p.id) : [],
  };
});
// PUT /api/inst/projects/:id/link (oversight): the clinic, the site visits on or off (off needs a reason; a lab job's are always off) and visit
// 2's stage. Makes the row for a project of any department. Every change: a log row old -> new, a link_changed clinic event, and a note to the
// other oversight person.
route('PUT', '/api/inst/projects/:id/link', (ctx) => {
  const u = ctx.user, b = ctx.body || {}; instOver(u);
  const p = liveProject(int(ctx.params.id)), lab = p.job_type === 'lab';
  const cur = q.get(`SELECT * FROM inst_project_links WHERE project_id=?`, p.id);
  let visits = b.visits === undefined ? (cur ? cur.visits : 'on') : b.visits;
  if (visits !== 'on' && visits !== 'off') bad('Choose whether the site visits are on or off.');
  let reason = visits === 'off' ? (b.visits_off_reason !== undefined ? str(b.visits_off_reason, 300) : cur && cur.visits === 'off' ? cur.visits_off_reason : '') : '';
  if (lab) { visits = 'off'; reason = reason || 'Lab job: no site visits'; } else if (visits === 'off' && !reason) bad('Say why the site visits are switched off.');
  const clinicId = b.clinic_id !== undefined && b.clinic_id !== null && b.clinic_id !== '' ? clinicForWrite(int(b.clinic_id)).id : cur ? cur.clinic_id : null;
  let v2 = cur ? cur.visit2_level_id : null;
  if (b.visit2_level_id !== undefined) {
    // Task 13 (2.2, 14.6.11): a stage is picked for one project only while Setup's stages find none in it ("No stage matched"); clearing is free
    if (b.visit2_level_id === null || b.visit2_level_id === '') v2 = null;
    else {
      const lv = q.get(`SELECT id FROM levels WHERE id=? AND project_id=?`, int(b.visit2_level_id), p.id); if (!lv) bad('Choose a stage of this project.');
      if (lv.id !== v2 && resolveVisit2Stage(p, visitConfig()[2], cur || null, { own: false }).how !== 'no_match') throw new HttpError(409, 'Visit 2 already follows a stage of this project.');
      v2 = lv.id;
    }
  }
  const before = cur || { clinic_id: null, visits: 'on', visits_off_reason: '', visit2_level_id: null };
  const next = { clinic_id: clinicId, visits, visits_off_reason: reason, visit2_level_id: v2 };
  const changes = diffOf(before, next, ['clinic_id', 'visits', 'visits_off_reason', 'visit2_level_id']);
  if (cur && !Object.keys(changes).length) return { ok: true };
  const parts = [];
  if (changes.visits || changes.visits_off_reason) parts.push(visits === 'off' ? `switched off (${reason})` : 'switched on');
  if (changes.clinic_id) { const cl = clinicById(clinicId); parts.push(`linked to ${clinicNo(cl.id)} ${cl.name}`); } // a clinic is set or changed, never cleared (review M-3)
  if (changes.visit2_level_id) parts.push(v2 ? `visit 2 follows ${q.get(`SELECT name FROM levels WHERE id=?`, v2).name}` : 'visit 2 stage cleared');
  const what = parts.join('; ') || 'linked';
  const mails = [];
  tx(() => {
    const t = now();
    if (!cur) q.run(`INSERT INTO inst_project_links (project_id, visits, visits_off_reason, visit2_level_id, armed_at, started_at, linked_by, linked_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      p.id, visits, reason, v2, t, projectStarted(p.id) ? t : null, u.id, t, u.id, t);
    else q.run(`UPDATE inst_project_links SET visits=?, visits_off_reason=?, visit2_level_id=?, updated_by=?, updated_at=? WHERE project_id=?`, visits, reason, v2, u.id, t, p.id);
    if (clinicId && clinicId !== before.clinic_id) linkClinicSet(p, clinicId, u, mails, { event: false }); // the engineers are told once
    for (const cid of new Set([clinicId, before.clinic_id].filter(Boolean))) clinicEvent(cid, 'link_changed', { user: u, project_id: p.id, note: `${p.name}: ${what}`, detail: changes });
    log(u, 'inst_project_link', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id,
      detail: `${p.name}: ${Object.entries(changes).map(([k, v]) => `${k} ${v.old ?? '—'} → ${v.new ?? '—'}`).join('; ')}` });
    const m = instNotify(oversightIds(), 'inst_device', `${u.name} changed the site visits of ${p.name}: ${what}`, '', instLink.register(`project=${p.id}`), u.id, { deferEmail: true });
    if (typeof m === 'function') mails.push(m);
  });
  sendLater(mails);
  return { ok: true };
});

// -- Installation's own papers (inst_links). A paper belongs to a clinic, a device, a job, a visit of a job, or an import.
const INST_PAPER_TYPES = { warranty_card: 'Warranty card', invoice: 'Invoice', delivery_note: 'Delivery note', manual: 'Manual', install_report: 'Installation report',
  xray_licence: 'X-ray licence', qa_report: 'QA report', quote: 'Quotation', service_report: 'Service report', spreadsheet: 'Spreadsheet', whatsapp_media: 'WhatsApp media', other: 'Other' };
const INST_LINK_ENTITIES = ['clinic', 'device', 'job', 'visit', 'import'];
// The people who open Installation's papers (spec 11.3 change 4): the coordinator and CEO while Installation is on, and the engineers with either
// tool (canSeeJobFull's people). The one rule for fileAccess, the papers list and every paper route.
const paperPeople = (u) => instAdmin(u) || isEngineer(u, 'inst_register') || isEngineer(u, 'inst_jobs');
// The Installation department, where Installation's own papers are kept; while the tools are off there is none, and nothing is filed
const instHomeIdOrBad = () => { const h = instHomeId(); if (h == null) forbid(INST_NO_TOOL); return h; };
const liveLinkOf = (fileId) => q.get(`SELECT * FROM inst_links WHERE file_id=? AND unlinked_at IS NULL ORDER BY id LIMIT 1`, fileId);
// D-1043, C-12, J-87, "J-87 · visit 2", "Import 3": what a refused delete names
function instEntityLabel(type, id) {
  if (type === 'device') return deviceNo(id);
  if (type === 'clinic') return clinicNo(id);
  if (type === 'job') return jobNo(id);
  if (type === 'visit') { const v = q.get(`SELECT job_id, seq FROM inst_visits WHERE id=?`, id); return v ? `${jobNo(v.job_id)} · visit ${v.seq}` : `visit ${id}`; }
  return `Import ${id}`;
}
// The record a paper is attached to, checked for a write: { type, id, job? }. A clinic merged since gives way to the one it went into.
function linkTarget(type, rawId) {
  if (!INST_LINK_ENTITIES.includes(type)) bad('Choose what the paper belongs to.');
  const id = int(rawId);
  if (type === 'clinic') return { type, id: clinicForWrite(id).id };
  if (type === 'device') return { type, id: deviceForWrite(id).id };
  if (type === 'job') return { type, id, job: q.get(`SELECT * FROM inst_jobs WHERE id=?`, id) || notFound('Job not found.') };
  if (type === 'visit') { const v = q.get(`SELECT v.id, v.job_id FROM inst_visits v WHERE v.id=?`, id) || notFound('Visit not found.'); return { type, id, job: q.get(`SELECT * FROM inst_jobs WHERE id=?`, v.job_id) }; }
  return { type, id: (q.get(`SELECT id FROM inst_imports WHERE id=?`, id) || notFound('Import not found.')).id };
}
// Who may attach a paper to the target: Installation's people anything; Reception (Service calls) only to a call its own department sent.
function canAttach(u, target) {
  if (paperPeople(u)) return true;
  return target.type === 'job' && isRec(u, target.job);
}
// The line in the record's own history (the timeline shows the paper; there is no "paper uploaded" broadcast)
function paperEvent(target, action, user, note) {
  if (target.type === 'device') deviceEvent(target.id, action, { user, note });
  else if (target.type === 'clinic') clinicEvent(target.id, action, { user, note });
  else if (target.type === 'job' || target.type === 'visit') {
    const jobId = target.type === 'job' ? target.id : (q.get(`SELECT job_id FROM inst_visits WHERE id=?`, target.id) || {}).job_id;
    if (jobId) q.run(`INSERT INTO inst_job_events (job_id, visit_id, user_id, action, note, created_at) VALUES (?,?,?,?,?,?)`, jobId, target.type === 'visit' ? target.id : null, user ? user.id : null, action, note, now());
  }
}
const paperNote = (title, paperType) => `${INST_PAPER_TYPES[paperType] || 'Paper'}: ${title}`;
// The scope of a papers list: every live link, or those of one record (a clinic's own and its devices', jobs' and visits'; a job's own and its visits').
function papersScope(scope) {
  if (!scope) return ['1=1', []];
  const { type, id } = scope;
  if (type === 'clinic') return [`((l.entity_type='clinic' AND l.entity_id=?) OR (l.entity_type='device' AND l.entity_id IN (SELECT id FROM inst_devices WHERE clinic_id=?))
    OR (l.entity_type='job' AND l.entity_id IN (SELECT id FROM inst_jobs WHERE clinic_id=?))
    OR (l.entity_type='visit' AND l.entity_id IN (SELECT v.id FROM inst_visits v JOIN inst_jobs j ON j.id=v.job_id WHERE j.clinic_id=?)))`, [id, id, id, id]];
  if (type === 'job') return [`((l.entity_type='job' AND l.entity_id=?) OR (l.entity_type='visit' AND l.entity_id IN (SELECT id FROM inst_visits WHERE job_id=?)))`, [id, id]];
  return [`(l.entity_type=? AND l.entity_id=?)`, [type, id]];
}
// The papers of a scope, 50 per page, newest link first, with Seen by for the people who get it. A file deleted since reads "(removed)".
function instPapers(u, scope, page) {
  const [where, params] = papersScope(scope);
  const total = q.get(`SELECT COUNT(*) n FROM inst_links l WHERE l.unlinked_at IS NULL AND ${where}`, ...params).n;
  const rows = q.all(`SELECT l.id AS link_id, l.file_id, l.file_title, l.entity_type, l.entity_id, l.paper_type, l.linked_at, lu.name AS linked_by_name,
      f.original_name, f.title, f.size, f.created_at, f.uploaded_by, f.department_id, uu.name AS uploaded_by_name
    FROM inst_links l LEFT JOIN files f ON f.id=l.file_id LEFT JOIN users lu ON lu.id=l.linked_by LEFT JOIN users uu ON uu.id=f.uploaded_by
    WHERE l.unlinked_at IS NULL AND ${where} ORDER BY l.linked_at DESC, l.id DESC LIMIT 50 OFFSET ?`, ...params, (page - 1) * 50)
    .map((r) => ({ id: r.file_id && r.original_name != null ? r.file_id : null, link_id: r.link_id, title: r.original_name != null ? r.title || r.original_name : r.file_title,
      original_name: r.original_name ?? r.file_title, size: r.size ?? null, removed: r.original_name == null, paper_type: r.paper_type, paper_type_label: INST_PAPER_TYPES[r.paper_type] || r.paper_type,
      entity_type: r.entity_type, entity_id: r.entity_id, entity_label: instEntityLabel(r.entity_type, r.entity_id), linked_at: r.linked_at, linked_by_name: r.linked_by_name || '',
      uploaded_by: r.uploaded_by ?? null, uploaded_by_name: r.uploaded_by_name || '', department_id: r.department_id ?? null, created_at: r.created_at || r.linked_at }));
  // Task 7 review M-2 (Task 13): can_unlink says what POST /api/inst/links/:id/unlink will allow, so the page never offers a refused Unlink
  for (const r of rows) r.can_unlink = linkUnlinkable(u, r.entity_type, r.entity_id);
  const seen = new Map(withSeen(u, 'file', rows.filter((r) => r.id), fileSeen).map((r) => [r.link_id, r]));
  return { papers: rows.map((r) => seen.get(r.link_id) || r), total, page, pages: Math.max(1, Math.ceil(total / 50)) };
}
// GET /api/inst/papers?entity=&id=&page= (Eng, Over): "Clinic & device papers" (5.22), and the papers of one record.
route('GET', '/api/inst/papers', (ctx) => {
  const u = ctx.user; if (!paperPeople(u)) forbid(INST_NO_TOOL);
  const sp = new URL(ctx.req.url, 'http://x').searchParams, type = sp.get('entity');
  let scope = null;
  if (type) { if (!INST_LINK_ENTITIES.includes(type)) bad('Choose what the papers belong to.'); scope = { type, id: int(sp.get('id')) }; if (!scope.id) bad('Choose what the papers belong to.'); }
  return instPapers(u, scope, pageOf(sp.get('page')));
});
// POST /api/inst/files?entity=&id=&paper_type=&title= (raw body): Installation's people upload a paper (kind paper in the Installation department,
// no project); Reception a file for a call its department sent (kind submission in its own department). The file row and the link row are
// written together; there is no "paper uploaded" broadcast (the record's history shows it). Size and type follow the 1.2 upload rules.
route('POST', '/api/inst/files', async (ctx) => {
  const u = ctx.user, full = paperPeople(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  const sp = new URL(ctx.req.url, 'http://x').searchParams;
  const paperType = sp.get('paper_type') || 'other'; if (!Object.hasOwn(INST_PAPER_TYPES, paperType)) bad('Choose the kind of paper.');
  const target = linkTarget(sp.get('entity'), sp.get('id'));
  if (!canAttach(u, target)) forbid(INST_NO_TOOL);
  // Task 11 (spec 6.6 item 6): ?line= files the paper for a paper line of this job, which turns it Ready (Installation's people only)
  const lineId = sp.get('line') ? int(sp.get('line')) : null;
  if (lineId != null && (!full || target.type !== 'job')) bad('Choose a paper line of this job.');
  if (lineId != null) paperLineFor(lineId, target.id);
  const kind = full ? 'paper' : 'submission', did = full ? instHomeIdOrBad() : u.department_id;
  const original = uploadName(ctx.req, 'file'), title = str(sp.get('title'), 200);
  assertUploadSize(declaredSize(ctx.req), MAX_UPLOAD_MB);
  const stored = storedName({ target: 'file', ext: path.extname(original).toLowerCase().slice(0, 12) }), dest = path.join(UPLOAD_DIR, stored);
  const size = await saveUpload(ctx, dest, MAX_UPLOAD, `File is larger than ${MAX_UPLOAD_MB} MB.`); if (size === null) return null;
  if (!size) { fs.rm(dest, () => {}); bad('The file is empty.'); }
  const mails = [];
  try {
    const out = tx(() => {
      const t2 = linkTarget(target.type, target.id); // the record may have been voided while the file arrived
      const t = now();
      const fid = Number(q.run(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,project_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,NULL,?,?)`,
        original, stored, mimeOf(original), size, kind, title || original, did, u.id, t).lastInsertRowid);
      const lid = Number(q.run(`INSERT INTO inst_links (file_id,file_title,entity_type,entity_id,paper_type,linked_by,linked_at) VALUES (?,?,?,?,?,?,?)`, fid, title || original, t2.type, t2.id, paperType, u.id, t).lastInsertRowid);
      paperEvent(t2, 'paper_linked', u, paperNote(title || original, paperType));
      if (lineId != null) paperLineReady(paperLineFor(lineId, t2.id), lid, u, mails);
      return { id: fid, link_id: lid, name: original, size };
    });
    sendLater(mails);
    return out;
  } catch (e) { fs.rm(dest, () => {}); throw e; } // all or nothing: no row without its file
}, { raw: true });
// POST /api/inst/links (the uploader; for a big file sent in pieces through /api/uploads): {file_id, entity_type, entity_id, paper_type}. A7: the
// caller's own upload, of no project, not a submission's or a request's done file, not linked already; one answer for all of these.
route('POST', '/api/inst/links', (ctx) => {
  const u = ctx.user, b = ctx.body || {}, full = paperPeople(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  const paperType = b.paper_type === undefined || b.paper_type === null || b.paper_type === '' ? 'other' : b.paper_type;
  if (!Object.hasOwn(INST_PAPER_TYPES, paperType)) bad('Choose the kind of paper.');
  const target = linkTarget(b.entity_type, b.entity_id);
  if (!canAttach(u, target)) forbid(INST_NO_TOOL);
  const f = q.get(`SELECT * FROM files WHERE id=? AND uploaded_by=? AND project_id IS NULL AND (kind='submission' OR (kind='paper' AND department_id IS ?))
      AND id NOT IN (SELECT file_id FROM submissions WHERE file_id IS NOT NULL) AND id NOT IN (SELECT done_file_id FROM requests WHERE done_file_id IS NOT NULL)
      AND id NOT IN (SELECT file_id FROM inst_links WHERE unlinked_at IS NULL AND file_id IS NOT NULL)`, int(b.file_id), u.id, instHomeId());
  if (!f || (!full && f.kind !== 'submission')) bad('Attached file not found.');
  // Task 11: line_id files a big paper for a paper line of this job (as ?line= does on /api/inst/files)
  const lineId = b.line_id === undefined || b.line_id === null || b.line_id === '' ? null : int(b.line_id);
  if (lineId != null && (!full || target.type !== 'job')) bad('Choose a paper line of this job.');
  const mails = [];
  const id = tx(() => {
    const t = now(), title = f.title || f.original_name;
    const lid = Number(q.run(`INSERT INTO inst_links (file_id,file_title,entity_type,entity_id,paper_type,linked_by,linked_at) VALUES (?,?,?,?,?,?,?)`, f.id, title, target.type, target.id, paperType, u.id, t).lastInsertRowid);
    paperEvent(target, 'paper_linked', u, paperNote(title, paperType));
    if (lineId != null) paperLineReady(paperLineFor(lineId, target.id), lid, u, mails);
    return lid;
  });
  sendLater(mails);
  return { id };
});
// POST /api/inst/links/:id/unlink (Eng, Over): the row stays, with who and when. A paper of a reported visit or of an import is oversight's.
// The one rule for the route and the papers list's can_unlink (Task 7 review M-2)
function linkUnlinkable(u, type, id) {
  if (instAdmin(u)) return true;
  return !(type === 'import' || (type === 'visit' && q.get(`SELECT 1 FROM inst_visits WHERE id=? AND reported_at IS NOT NULL`, id)));
}
route('POST', '/api/inst/links/:id/unlink', (ctx) => {
  const u = ctx.user; if (!paperPeople(u)) forbid(INST_NO_TOOL);
  const l = q.get(`SELECT * FROM inst_links WHERE id=?`, int(ctx.params.id)) || notFound('Paper not found.');
  if (l.unlinked_at) throw new HttpError(409, 'This paper is already unlinked.');
  if (!linkUnlinkable(u, l.entity_type, l.entity_id)) forbid(ONLY_OVER);
  tx(() => {
    q.run(`UPDATE inst_links SET unlinked_by=?, unlinked_at=? WHERE id=? AND unlinked_at IS NULL`, u.id, now(), l.id);
    paperEvent({ type: l.entity_type, id: l.entity_id }, 'paper_unlinked', u, paperNote(l.file_title, l.paper_type));
  });
  return { ok: true };
});

// ---- Jobs (Task 9; spec 3.3, 4.4 inst_jobs, inst_job_devices, inst_job_lines (the doctor's requests), inst_job_msgs, 4.8 Jobs, 5.1, 5.2, 5.8,
// 5.9, 6.1-6.3, 6.12 Plan installation, 9.2, 9.3, 14.6.1-14.6.3, with R-8 and R-10): a doctor's call becomes a job, an engineer takes it, asks
// questions, puts it back; oversight declines or cancels it; Reception follows the calls its department sent, as the summary view only (C11).
// Every move is checked here (moveJob); nothing is deleted (a cancel or a decline is the status with the reason, who and when). Urgent alerts
// (C7) use the entity inst_job and are cleared for everyone with clearMajor when the job is taken, cancelled or declined, always before the
// next alert for it (R1 order). The plan, the visits and the sign-off arrive with Tasks 10-12; they use moveJob, jobEvent, JOB_WORD and visitWhen.
const JOB_STATUS = Object.freeze(['new', 'checking', 'awaiting_approval', 'returned', 'approved', 'scheduled', 'on_site', 'signoff_wait', 'follow_up', 'done', 'closed_unsigned', 'declined', 'cancelled']);
const JOB_FINAL = ['done', 'closed_unsigned', 'declined', 'cancelled'];
// 14.6.1 the allowed moves (R-8: no with_coordinator); anything else answers 409
const JOB_MOVES = Object.freeze({
  new: ['checking', 'declined', 'cancelled'],
  checking: ['new', 'awaiting_approval', 'approved', 'cancelled'],
  awaiting_approval: ['approved', 'scheduled', 'done', 'returned', 'declined', 'checking', 'cancelled'],
  returned: ['awaiting_approval', 'cancelled'],
  // Task 11 fix round 1 M-4 (ruling): an approved job that already has a done visit (its next visit was cancelled or could not happen) may still
  // be closed as "No more visits needed" (done when every done visit is signed, else signoff_wait)
  approved: ['scheduled', 'cancelled', 'done', 'signoff_wait'],
  scheduled: ['scheduled', 'on_site', 'done', 'signoff_wait', 'follow_up', 'approved', 'cancelled'],
  on_site: ['done', 'signoff_wait', 'follow_up', 'approved'],
  signoff_wait: ['done', 'follow_up', 'closed_unsigned'],
  follow_up: ['scheduled', 'done', 'signoff_wait', 'cancelled'],
  done: [], closed_unsigned: [], declined: [], cancelled: [],
});
// The status words of 6.1 without their details (the 409 messages use these; JOB_WORD adds who, when and the visit)
const JOB_BASE = { new: 'New — to check', checking: 'Being checked', awaiting_approval: 'Waiting for approval', returned: 'Returned — see note', approved: 'Approved — to book',
  scheduled: 'Visit booked', on_site: 'On site', signoff_wait: 'Waiting for sign-off', follow_up: 'Needs another visit', done: 'Done', closed_unsigned: 'Closed — not signed',
  declined: 'Declined', cancelled: 'Cancelled' };
// 6.1 the colour of each word: amber waiting, gold tint in progress, red returned, green done, blue-grey final
const JOB_TONE = { new: 'amber', checking: 'gold', awaiting_approval: 'amber', returned: 'red', approved: 'gold', scheduled: 'gold', on_site: 'gold', signoff_wait: 'amber',
  follow_up: 'amber', done: 'green', closed_unsigned: 'blue-grey', declined: 'blue-grey', cancelled: 'blue-grey' };
const JOB_KINDS = { repair: 'Repair', service: 'Service', install: 'Install', site_visit: 'Site visit', warranty_check: 'Warranty check', other: 'Other' };
const URGENCY_WORD = Object.freeze({ 1: 'Can wait', 3: 'Partly working', 5: 'Clinic stopped' });
const UNSIGNED_WORD = { refused: 'refused', unreachable: 'could not reach the doctor', not_on_site: 'doctor not on site', disputed: 'disputes the work', other: 'other' };
const ASK_HOW = { intake: '', check: 'added during the check', later: 'added later', after_approval: 'added after approval', on_site: 'added on site' };
const JOB_ASKS_NEEDED = ['repair', 'service', 'install']; // the doctor's words are required for these (6.2 step 4)
const MSG_KINDS = ['question', 'answer', 'note'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// "Thu 15 Oct 10:00" (a visit's day and its start; the start may be missing)
const visitWhen = (day, from) => {
  if (!instRealDay(day)) return '';
  const d = new Date(instDayMs(day)), t = /^\d{2}:\d{2}/.test(String(from || '')) ? ' ' + String(from).slice(0, 5) : '';
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${INST_MONTHS[d.getUTCMonth()]}${t}`;
};
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const clockOf = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }; // local time
const whoName = (id) => (id ? (q.get(`SELECT name FROM users WHERE id=?`, id) || {}).name || '' : '');
// What JOB_WORD needs beyond the job row: who checks it, the booked (or started) visit, who signed. first: first names only (Reception, 3.3).
function jobExtras(j, first = false) {
  const x = {};
  if (j.taken_by) x.checker = first ? firstName(whoName(j.taken_by)) : whoName(j.taken_by);
  const v = q.get(`SELECT * FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site') ORDER BY (status='on_site') DESC, planned_date, seq LIMIT 1`, j.id);
  if (v) {
    x.visit = { day: v.planned_date, from: v.time_from || '', people: q.all(`SELECT u.name FROM inst_visit_people p JOIN users u ON u.id=p.user_id WHERE p.visit_id=? AND p.role='booked'
      AND p.removed_at IS NULL ORDER BY p.added_at, u.id`, v.id).map((r) => firstName(r.name)) };
    if (v.status === 'on_site') x.on_site_since = v.started_at;
  }
  if (j.status === 'done') {
    const pl = j.approved_plan_id ? q.get(`SELECT no_visit FROM inst_plans WHERE id=?`, j.approved_plan_id) : null;
    if (pl && pl.no_visit) x.by_phone = true;
    else {
      const s = q.get(`SELECT s.signer_name FROM inst_signoffs s JOIN inst_visits v ON v.id=s.visit_id WHERE v.job_id=? AND s.signature IS NOT NULL AND s.signature<>'' ORDER BY v.seq DESC LIMIT 1`, j.id);
      if (s) x.signer = s.signer_name;
    }
  }
  return x;
}
// The status word of 6.1: "Being checked by Tarek", "Visit booked: Thu 15 Oct 10:00 · Tarek", "On site since 10:12", "Done — signed by Dr Hany (doctor)"…
function JOB_WORD(job, x = {}) {
  switch (job.status) {
    case 'checking': return x.checker ? `Being checked by ${x.checker}` : JOB_BASE.checking;
    case 'scheduled': return x.visit ? `Visit booked: ${visitWhen(x.visit.day, x.visit.from)}${x.visit.people && x.visit.people.length ? ' · ' + x.visit.people.join(', ') : ''}` : JOB_BASE.scheduled;
    case 'on_site': return x.on_site_since ? `On site since ${clockOf(x.on_site_since)}` : JOB_BASE.on_site;
    case 'done': return x.by_phone ? 'Done — solved by phone' : x.signer ? `Done — signed by ${x.signer} (doctor)` : JOB_BASE.done;
    case 'closed_unsigned': return `Closed — not signed (${UNSIGNED_WORD[job.unsigned_reason] || job.unsigned_reason || 'no reason given'})`;
    default: return JOB_BASE[job.status] || job.status;
  }
}
// moveJob(job, to, { guardFrom, set }): the one way a job's status changes. A move not in 14.6.1 is 409 "This job cannot move from <word> to
// <word>."; the UPDATE is guarded by the status it was read with (guardFrom), so of two people acting at once only one moves it. set: other
// columns written with the move. Sets status_at (the start of the new waiting period). Returns false when someone else moved it first.
function moveJob(job, to, { guardFrom = job.status, set = {} } = {}) {
  if (!JOB_STATUS.includes(to)) bad('Unknown job status.');
  if (!(JOB_MOVES[guardFrom] || []).includes(to)) throw new HttpError(409, `This job cannot move from ${JOB_BASE[guardFrom] || guardFrom} to ${JOB_BASE[to]}.`);
  const t = now(), cols = { ...set, status: to, status_at: t, updated_at: t }, k = Object.keys(cols);
  return Number(q.run(`UPDATE inst_jobs SET ${k.map((c) => c + '=?').join(',')} WHERE id=? AND status=?`, ...k.map((c) => cols[c]), job.id, guardFrom).changes) > 0;
}
// A line in the job's own history (History on the job page)
const jobEvent = (jobId, action, o = {}) => Number(q.run(`INSERT INTO inst_job_events (job_id,visit_id,user_id,action,note,detail,client_created_at,created_at) VALUES (?,?,?,?,?,?,?,?)`,
  jobId, o.visit_id ?? null, o.user ? o.user.id : null, action, o.note || '', o.detail == null ? null : JSON.stringify(o.detail), o.client_created_at || null, now()).lastInsertRowid);
const instJob = (id) => (id ? q.get(`SELECT * FROM inst_jobs WHERE id=?`, id) : null) || notFound('Job not found.');
// The job routes: the engineers with Jobs, and the coordinator and CEO (Reception's routes say so themselves)
const jobsAccess = (u) => instAdmin(u) || isEngineer(u, 'inst_jobs');
const instJobs = (u) => { if (!jobsAccess(u)) forbid(INST_NO_TOOL); };
const keepMail = (mails, m) => { if (typeof m === 'function') mails.push(m); };
// The open installation job a device is on (4.4: an install job, or an install site visit, not finished), or null
function openInstallJob(deviceId) {
  const r = q.get(`SELECT j.id FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id WHERE jd.device_id=? AND jd.removed_at IS NULL
    AND (j.kind='install' OR (j.kind='site_visit' AND j.site_mode='install')) AND j.${OPEN_JOB} ORDER BY j.id LIMIT 1`, deviceId);
  return r ? { id: r.id, no: jobNo(r.id) } : null;
}
// The engineers working on a job, who hear its questions (review M1): its checker, and (Task 11) the engineers booked on its open visits.
const jobWorkers = (j) => [...new Set([...(j.taken_by ? [j.taken_by] : []), ...q.all(`SELECT p.user_id FROM inst_visit_people p JOIN inst_visits v ON v.id=p.visit_id
  WHERE v.job_id=? AND v.status IN ('booked','on_site') AND p.role='booked' AND p.removed_at IS NULL`, j.id).map((r) => r.user_id)])];
// 4.4: a device is on at most one open installation job. Every path that puts devices on an install job (an Install call, Plan installation;
// later the install site visit and adding a device to a job) calls this inside its transaction: 409 "D-n is already on J-m."
function assertNoInstallJob(deviceIds) {
  for (const id of deviceIds) { const on = openInstallJob(id); if (on) throw new HttpError(409, `${deviceNo(id)} is already on ${on.no}.`); }
}
// A repeat fault (5.2): another repair of this device finished within the 90 days before THIS job was made (review M2: measured to the job's
// own creation, so the tag never drifts with the calendar). The warning text says how long ago that repair was, counted to today.
function repeatFault(deviceId, j, today) {
  const r = q.get(`SELECT x.id, x.at FROM (SELECT j.id, COALESCE(j.done_at, j.closed_at, j.updated_at) AS at FROM inst_job_devices jd JOIN inst_jobs j ON j.id=jd.job_id
    WHERE jd.device_id=? AND j.id<>? AND j.kind='repair' AND j.status IN ('done','closed_unsigned')) x WHERE x.at<=? ORDER BY x.at DESC, x.id DESC LIMIT 1`, deviceId, j.id, j.created_at);
  if (!r) return null;
  const gap = daysBetween(localDay(new Date(r.at)), localDay(new Date(j.created_at)));
  if (gap < 0 || gap > 90) return null;
  const days = Math.max(0, daysBetween(localDay(new Date(r.at)), today));
  return { job_id: r.id, word: `Repaired ${days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`} — ${jobNo(r.id)}` };
}
// Who sent the job (the person who typed the call), and the link that person opens: Reception its Service calls tab, everyone else the job.
function senderOf(j) { return j.created_by ? q.get(`SELECT * FROM users WHERE id=?`, j.created_by) || null : null; }
const linkFor = (person, j) => (person && !canSeeJobFull(person, j) && j.from_department_id != null && isRec(person, j) ? instLink.call(j.from_department_id, j.id) : instLink.job(j.id));
function tellSender(j, title, body, actor, mails) {
  const s = senderOf(j); if (!s || (actor && s.id === actor.id)) return;
  keepMail(mails, instNotify([s.id], 'inst_job', title, body, linkFor(s, j), actor ? actor.id : undefined, { deferEmail: true, entity: ['inst_job', j.id] }));
}
// The coordinator's note about a call another department sent; the cancel finds it again by this exact title (review N3)
const intakeNoteTitle = (deptId, jobId, clinicName) => `Service call from ${deptName(deptId)}: ${jobNo(jobId)} ${clinicName}`;
// The alert of a new job (9.2): every engineer, urgent; for a call Reception sent, the coordinator too (normal). An engineer's own call (R-8): he
// is checking it, and the coordinator gets the urgent alert, with Cancel on the job page.
function tellNewJob(u, j, clinic, firstAsk, mails, { engineer, rec }) {
  const link = instLink.job(j.id), entity = ['inst_job', j.id];
  if (engineer) { keepMail(mails, instNotify(coordinatorIds(), 'inst_job', `${u.name} opened ${jobNo(j.id)} himself: ${clinic.name}`, firstAsk, link, u.id, { major: true, deferEmail: true, entity })); return; }
  keepMail(mails, instNotify(instPeople(), 'inst_job', `New job ${jobNo(j.id)}: ${clinic.name} · ${URGENCY_WORD[j.urgency]}`, firstAsk, link, u.id, { major: true, deferEmail: true, entity }));
  if (rec) keepMail(mails, instNotify(coordinatorIds(), 'inst_job', intakeNoteTitle(u.department_id, j.id, clinic.name), firstAsk, link, u.id, { deferEmail: true, entity }));
}
// The doctor's requests of a form: 0-10 lines of 1-500 characters; `need`: at least one (repair, service, install)
function readAsks(v, need) {
  if (v !== undefined && v !== null && !Array.isArray(v)) bad('Write what the doctor said.');
  const list = (v || []).map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean);
  if (need && !list.length) bad('Write what the doctor said.');
  if (list.length > 10) bad('Add at most 10 requests.');
  if (list.some((x) => x.length > 500)) bad('Each request can be at most 500 characters.');
  return list;
}
function readUrgency(v, def) {
  if ((v === undefined || v === null || v === '') && def) return def;
  const n = typeof v === 'number' || (typeof v === 'string' && /^\d$/.test(v.trim())) ? Number(v) : NaN;
  if (![1, 3, 5].includes(n)) bad('Choose how urgent it is.');
  return n;
}
// The devices ticked on a call: live devices of this clinic (or none: "Not sure which device")
function readJobDevices(v, clinicId) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || v.length > 40) bad('Choose devices of this clinic.');
  const ids = [...new Set(v.map(int))];
  for (const id of ids) if (!id || !q.get(`SELECT 1 FROM inst_devices WHERE id=? AND clinic_id=? AND ${LIVE_DEVICE}`, id, clinicId)) bad('Choose devices of this clinic.');
  return ids;
}
// The job, its devices and its requests, in the caller's transaction. Every job is made here, so the 4.4 rule (one open installation job per
// device) is checked here once for every path (a call, Plan installation, Same problem again; Task 13's install site visit too): review I1, N1.
// u: the person, or null for a job Roots makes by itself (a site visit, Task 13).
function insertJob(u, row, deviceIds, asks) {
  if (row.kind === 'install' || (row.kind === 'site_visit' && row.site_mode === 'install')) assertNoInstallJob(deviceIds);
  const t = now(), uid = u ? u.id : null;
  const id = insertRow('inst_jobs', { ...row, status_at: t, created_at: t, updated_at: t });
  for (const d of deviceIds) q.run(`INSERT INTO inst_job_devices (job_id,device_id,added_by,added_at) VALUES (?,?,?,?)`, id, d, uid, t);
  asks.forEach((text, i) => q.run(`INSERT INTO inst_job_lines (job_id,kind,text,added_how,sort,created_by,created_at) VALUES (?,'ask',?,'intake',?,?,?)`, id, text, i, uid, t));
  return id;
}

// -- the two shapes Reception reads (F16). callRow: one line of its list, exactly these 11 fields (3.3). callSummary: one call: callRow plus its
// "for the caller" thread and, for the sender and its department's lead (and oversight), Seen by (C8). Never plans, prices, serials, decline
// reasons, internal messages, papers, visit photos or the doctor's signature.
function callRow(j) {
  const c = clinicById(j.clinic_id) || {}, x = jobExtras(j, true);
  return { clinic: c.name || '', doctor: c.doctor || '', engineers: [...new Set([x.checker, ...(x.visit ? x.visit.people : [])].filter(Boolean))], id: j.id,
    kind: JOB_KINDS[j.kind] || j.kind, no: jobNo(j.id), sender_note: j.sender_note || '', status_word: JOB_WORD(j, x), updated_at: j.updated_at,
    urgency_word: URGENCY_WORD[j.urgency] || '', visit_when: x.visit ? visitWhen(x.visit.day, x.visit.from) : '' };
}
function callSummary(j, u) {
  const msgs = q.all(`SELECT m.id, m.kind, m.body, m.author_id, m.created_at, u.name FROM inst_job_msgs m JOIN users u ON u.id=m.author_id WHERE m.job_id=? AND m.audience='sender' ORDER BY m.id`, j.id)
    .map((m) => ({ id: m.id, kind: m.kind, body: m.body, by: firstName(m.name), mine: m.author_id === u.id, at: m.created_at }));
  const out = { ...callRow(j), msgs };
  const [seen] = withSeen(u, 'inst_job', [j], instJobSeen);
  if (seen.seen_by) out.seen_by = seen.seen_by;
  return out;
}
// The text of a note to Reception about its call (14.9): the status word and "What to tell the doctor", nothing else
const callNoteText = (j) => { const r = callRow(j); return [r.status_word, r.sender_note].filter(Boolean).join(' · '); };

// -- the job as Installation and oversight read it (5.2)
const STEPS = ['Call', 'Check', 'Approval', 'Visit', 'Signed'];
const stepOf = (s) => ({ new: 1, checking: 1, returned: 1, awaiting_approval: 2, approved: 3, scheduled: 3, on_site: 3, follow_up: 3, signoff_wait: 4, done: 5 }[s] ?? null);
function jobDeviceCards(j, today) {
  const alertDays = alertDaysNow(), cats = instCategories();
  const rows = q.all(`SELECT d.*, jd.note AS job_note FROM inst_job_devices jd JOIN inst_devices d ON d.id=jd.device_id WHERE jd.job_id=? AND jd.removed_at IS NULL ORDER BY d.room COLLATE NOCASE, d.id`, j.id);
  const ws = warrantiesOf(rows.map((d) => d.id));
  return rows.map((dv) => {
    const w = ws.get(dv.id) || [], cat = cats.get(dv.category) || {}, needs = String(dv.site_needs || cat.needs || '').split(',');
    const warnings = [], rf = repeatFault(dv.id, j, today);
    if (rf) warnings.push(rf.word);
    if (needs.includes('power') && dv.power_protection === 'none') warnings.push('No stabiliser recorded');
    if (needs.includes('water') && dv.water_source === 'mains') warnings.push('Tap water recorded');
    return { ...deviceCard(dv, w, cats, today, alertDays), install_date: dv.install_date, installed_by: dv.installed_by, delivery_date: dv.delivery_date,
      expected_delivery_date: dv.expected_delivery_date, expected_install_date: dv.expected_install_date, last_service_date: dv.last_service_date, next_service_date: dv.next_service_date,
      agent_only: w.some((x) => x.agent_only), agent_name: dv.agent_name, agent_phone: dv.agent_phone, job_note: dv.job_note, warnings, repeat_fault: !!rf,
      history: q.all(`SELECT action, note, event_date, created_at FROM inst_device_events WHERE device_id=? ORDER BY created_at DESC, id DESC LIMIT 5`, dv.id) };
  });
}
const waitingQuestion = (msgs) => { let qi = -1, ai = -1; msgs.forEach((m, i) => { if (m.kind === 'question') qi = i; else if (m.kind === 'answer') ai = i; }); return qi > ai; };
function jobFull(u, j) {
  const today = localDay(), x = jobExtras(j), c = clinicById(j.clinic_id) || {};
  const devices = jobDeviceCards(j, today);
  const asks = q.all(`SELECT l.*, u.name AS by_name FROM inst_job_lines l LEFT JOIN users u ON u.id=l.created_by WHERE l.job_id=? AND l.kind='ask' ORDER BY l.sort, l.id`, j.id)
    .map((a) => ({ id: a.id, text: a.text, added_how: a.added_how, added_word: ASK_HOW[a.added_how] || '', plan_answer: a.plan_answer, plan_note: a.plan_note, by_name: a.by_name || '', created_at: a.created_at }));
  const msgs = q.all(`SELECT m.*, u.name AS by_name FROM inst_job_msgs m JOIN users u ON u.id=m.author_id WHERE m.job_id=? ORDER BY m.id`, j.id)
    .map((m) => ({ id: m.id, kind: m.kind, audience: m.audience, body: m.body, by_name: m.by_name, mine: m.author_id === u.id, created_at: m.created_at,
      photos: instPhotoList(`p.attached_type='msg' AND p.attached_id=?`, [m.id]) }));
  const events = q.all(`SELECT e.*, u.name AS by_name FROM inst_job_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.job_id=? ORDER BY e.created_at DESC, e.id DESC LIMIT 100`, j.id)
    .map((e) => ({ id: e.id, action: e.action, note: e.note, by_name: e.by_name || '', created_at: e.created_at }));
  let project = null;
  if (j.project_id) {
    const p = q.get(`SELECT * FROM projects WHERE id=?`, j.project_id);
    if (p && canSeeInstProject(u, p)) project = { id: p.id, name: p.name, doctor: p.doctor, phase: p.phase, archived: !!p.archived, department_name: deptName(p.department_id),
      stages: q.all(`SELECT id, name, progress FROM levels WHERE project_id=? ORDER BY sort, id`, p.id), visits: visitsOf(q.get(`SELECT * FROM inst_project_links WHERE project_id=?`, p.id), p),
      papers: instReadsAll(p) ? q.all(`SELECT id, title, original_name, created_at FROM files WHERE kind='paper' AND project_id=? ORDER BY created_at DESC, id DESC LIMIT 50`, p.id) : [] };
  }
  // the plan (Task 10): every version, newest first; the live tools, parts and papers (the approved plan's); the approval card for an approver
  const planRows = q.all(`SELECT * FROM inst_plans WHERE job_id=? ORDER BY version DESC`, j.id), waitingPlan = planRows.find((p) => p.status === 'sent') || null;
  const lines = q.all(`SELECT * FROM inst_job_lines WHERE job_id=? AND kind IN ('tool','part','paper') ORDER BY (state='not_needed'), sort, id`, j.id)
    .map((l) => ({ id: l.id, kind: l.kind, text: l.text, qty: l.qty, unit: l.unit, part_no: l.part_no, device_id: l.device_id, source: l.source, state: l.state,
      state_word: STATE_WORD[l.state] || l.state, state_note: l.state_note, supplier: l.supplier, expected_date: l.expected_date, request_id: l.request_id, plan_id: l.plan_id }));
  const tags = [];
  if (j.urgency === 5 && !JOB_FINAL.includes(j.status)) tags.push('Clinic stopped');
  if (waitingQuestion(msgs)) tags.push('Question waiting');
  if (devices.some((dv) => dv.repeat_fault)) tags.push('Repeat fault');
  if (asks.some((a) => a.added_how === 'after_approval')) tags.push('Request added after approval');
  if (j.approved_plan_id && waitingPlan) tags.push('Plan change waiting for approval');
  // Task 11: a booked visit whose day passed without a start; a part used outside the approved plan (6.1 tags)
  const overdue = q.get(`SELECT MIN(planned_date) d FROM inst_visits WHERE job_id=? AND status='booked' AND planned_date<?`, j.id, today).d;
  if (overdue && !JOB_FINAL.includes(j.status)) { const n = daysBetween(overdue, today); tags.push(`Visit overdue by ${n} day${n === 1 ? '' : 's'}`); }
  if (q.get(`SELECT 1 FROM inst_visit_parts p JOIN inst_visits v ON v.id=p.visit_id WHERE v.job_id=? AND v.status='done' AND p.in_plan=0`, j.id)) tags.push('Part used outside the plan');
  const over = instAdmin(u), eng = isEngineer(u, 'inst_jobs'), open = !JOB_FINAL.includes(j.status), checker = j.taken_by ? q.get(`SELECT id, name, active, department_id FROM users WHERE id=?`, j.taken_by) : null;
  const card = over && waitingPlan && waitingPlan.author_id !== u.id && open ? planCard(u, j, waitingPlan) : null;
  // the other approver was faster (5.4): who decided the newest decided version, and when
  const lastDecided = planRows.find((p) => p.decided_by && ['approved', 'returned', 'declined'].includes(p.status));
  const decidedLine = over && !waitingPlan && lastDecided && lastDecided.decided_by !== u.id && lastDecided.author_id !== u.id
    ? `Already ${lastDecided.status} by ${whoName(lastDecided.decided_by)} at ${whenAt(lastDecided.decided_at)}` : '';
  const writesPlan = (eng || over) && !planRefusal(u, j);
  const checkerAway = !!checker && !(checker.active && checker.department_id === instHomeId());
  const [seen] = withSeen(u, 'inst_job', [j], instJobSeen);
  const from = j.from_department_id ? deptName(j.from_department_id) : '';
  return {
    view: 'full',
    job: { id: j.id, no: jobNo(j.id), kind: j.kind, kind_word: JOB_KINDS[j.kind] || j.kind, title: j.title, origin: j.origin, status: j.status, status_word: JOB_WORD(j, x),
      tone: JOB_TONE[j.status] || 'blue-grey', urgency: j.urgency, urgency_word: URGENCY_WORD[j.urgency] || '', details: j.details, intake_note: j.intake_note,
      step: stepOf(j.status), steps: STEPS, status_at: j.status_at, created_at: j.created_at, updated_at: j.updated_at, created_by_name: whoName(j.created_by), from_department_name: from,
      taken_by: j.taken_by, taken_by_name: checker ? checker.name : '', follow_up_of: j.follow_up_of, project_id: j.project_id, cancel_reason: j.cancel_reason, sender_note: j.sender_note,
      cancelled_by_name: whoName(j.cancelled_by), cancelled_at: j.cancelled_at, site_mode: j.site_mode, due_by: j.due_by, due_reason: j.due_reason,
      due_word: j.due_by ? `${j.due_reason === 'warranty_end' ? 'Check before' : 'Visit by'} ${fmtDmy(j.due_by).slice(0, 5)}` : '' },
    plan_state: { current_plan_id: j.current_plan_id, approved_plan_id: j.approved_plan_id, waiting_plan_id: waitingPlan ? waitingPlan.id : null },
    plans: planRows.map(planOut), lines, card, decided_line: decidedLine,
    engineers: instPeople().map((id) => ({ id, name: whoName(id) })),
    clinic_devices: writesPlan ? q.all(`SELECT * FROM inst_devices WHERE clinic_id=? AND ${LIVE_DEVICE} AND status NOT IN ('removed','replaced') ORDER BY room COLLATE NOCASE, id`, j.clinic_id)
      .map((dv) => ({ id: dv.id, no: deviceNo(dv.id), label: [(instCategories().get(dv.category) || {}).label || dv.category, `${dv.brand} ${dv.model}`.trim()].filter(Boolean).join(' · '), room: dv.room })) : [],
    units: UNITS, outcomes: outcomesFor(j).map((k) => [k, PLAN_OUTCOMES[k]]), covers: Object.entries(PLAN_COVER), part_sources: Object.entries(PART_SOURCES), paper_sources: Object.entries(PAPER_SOURCES),
    clinic: { id: c.id, no: clinicNo(c.id), name: c.name, doctor: c.doctor, phone: c.phone, phone2: c.phone2, area: c.area, address: c.address, map_link: c.map_link, check_details: c.check_details },
    caller: { name: j.caller_name, phone: j.caller_phone, best_time: j.best_time, log_id: j.log_id, from_department_id: j.from_department_id },
    devices, asks, msgs, events, project, tags, photos: instPhotoList(`p.attached_type='job' AND p.attached_id=?`, [j.id]),
    // Task 11: the visits (each with its report and what this person may do), the approved visits left, and what the report screen fills itself from
    visits: q.all(`SELECT * FROM inst_visits WHERE job_id=? ORDER BY seq`, j.id).map((v) => visitOut(u, j, v)), visits_left: visitsLeft(j),
    // Task 12 fix round 1 M-3: "Add a device found here" only for someone who may add devices (Clinics & devices, or oversight)
    report_form: ((f) => (instAdmin(u) || isEngineer(u, 'inst_register') ? f : { ...f, categories: [] }))(reportForm(j)),
    ...(seen.seen_by ? { seen_by: seen.seen_by } : {}),
    can: { take: j.status === 'new', put_back: j.status === 'checking' && (j.taken_by === u.id || over), take_over: j.taken_by !== u.id && (j.status === 'returned' || (j.status === 'checking' && checkerAway)),
      ask: open && (over || (eng && j.taken_by === u.id && (j.status === 'checking' || j.status === 'returned'))), cancel: over && (JOB_MOVES[j.status] || []).includes('cancelled'),
      decline: over && j.status === 'new', again: !open, for_caller: j.from_department_id != null, oversee: over,
      plan: writesPlan, first_plan: writesPlan && !j.approved_plan_id, withdraw: !!(waitingPlan && waitingPlan.author_id === u.id),
      lines: (eng || over) && open && !!j.approved_plan_id, order: (eng || over) && open && !!j.approved_plan_id && !!instOrderDept() && deptMods(instHomeId()).includes('requests'),
      book: over && ['approved', 'follow_up'].includes(j.status) && visitsLeft(j) > 0, close: over && (j.status === 'follow_up' || (j.status === 'approved' && hasDoneVisit(j.id))),
      // Task 12 (Q13 a): Close — not signed, on a job waiting for sign-off, for the coordinator or the CEO (the CEO only when Setup says so)
      close_unsigned: over && j.status === 'signoff_wait' && (instSetting('inst_close_unsigned_by') !== 'ceo' || u.role === 'ceo') },
    unsigned_reasons: Object.entries(UNSIGNED_WORD),
  };
}
// Opening the job page records "opened" for this person's unread notifications of the job and of its plans, bookings, visits and lines
// (14.9), so their banners clear for this viewer only.
function markJobRead(u, j) {
  const plans = q.all(`SELECT id FROM inst_plans WHERE job_id=?`, j.id).map((r) => r.id), visits = q.all(`SELECT id FROM inst_visits WHERE job_id=?`, j.id).map((r) => r.id);
  const lines = q.all(`SELECT id FROM inst_job_lines WHERE job_id=?`, j.id).map((r) => r.id), t = now();
  for (const [type, list] of [['inst_job', [j.id]], ['inst_plan', plans], ['inst_book', plans], ['inst_visit', visits], ['inst_line', lines]]) {
    if (list.length) q.run(`UPDATE notifications SET read=1, read_at=COALESCE(read_at, ?) WHERE user_id=? AND read=0 AND entity_type=? AND entity_id IN (SELECT value FROM json_each(?))`, t, u.id, type, JSON.stringify(list));
  }
}
// A job as a card (the Jobs home, the list): the urgency word, the clinic and doctor, kind, devices, how long ago, the first two requests
function jobCard(j, cats) {
  const c = clinicById(j.clinic_id) || {};
  const devs = q.all(`SELECT d.id, d.category, d.brand, d.model, d.room FROM inst_job_devices jd JOIN inst_devices d ON d.id=jd.device_id WHERE jd.job_id=? AND jd.removed_at IS NULL ORDER BY d.id LIMIT 6`, j.id);
  return { id: j.id, no: jobNo(j.id), title: j.title, kind: j.kind, kind_word: JOB_KINDS[j.kind] || j.kind, status: j.status, status_word: JOB_WORD(j, jobExtras(j)), tone: JOB_TONE[j.status] || 'blue-grey',
    urgency: j.urgency, urgency_word: URGENCY_WORD[j.urgency] || '', clinic_id: j.clinic_id, clinic: c.name || '', doctor: c.doctor || '', project_id: j.project_id,
    devices: devs.map((d) => [deviceNo(d.id), (cats.get(d.category) || {}).label || d.category, `${d.brand} ${d.model}`.trim(), d.room].filter(Boolean).join(' · ')),
    asks: q.all(`SELECT text FROM inst_job_lines WHERE job_id=? AND kind='ask' ORDER BY sort, id LIMIT 2`, j.id).map((r) => r.text),
    created_at: j.created_at, status_at: j.status_at, updated_at: j.updated_at };
}

// GET /api/inst/home (5.1, Eng; the coordinator and CEO see it too): the Jobs screen's sections. Every list is sent (empty ones too); the page hides
// the empty ones. "Site visits coming up" is Task 13's list; there is no "Snags for us" (R-10).
route('GET', '/api/inst/home', (ctx) => {
  const u = ctx.user; instTool(u, 'inst_jobs');
  const today = localDay(), cats = instCategories(), card = (j) => jobCard(j, cats), week = addDays(today, 7);
  const recent = new Date(Date.now() - 2 * 864e5).toISOString();
  const myVisits = (from, to) => q.all(`SELECT j.*, v.id AS visit_id, v.planned_date, v.time_from FROM inst_visits v JOIN inst_jobs j ON j.id=v.job_id
    JOIN inst_visit_people p ON p.visit_id=v.id AND p.user_id=? AND p.role='booked' AND p.removed_at IS NULL WHERE v.status IN ('booked','on_site') AND v.planned_date BETWEEN ? AND ?
    ORDER BY v.planned_date, v.time_from, v.id LIMIT 100`, u.id, from, to);
  const visit = (r) => ({ ...card(r), visit_id: r.visit_id, day: r.planned_date, when: visitWhen(r.planned_date, r.time_from) });
  const needs = [
    ...myVisits(today, today).map((r) => ({ ...visit(r), why: 'Visit today' })),
    ...q.all(`SELECT * FROM inst_jobs WHERE status='returned' AND taken_by=? ORDER BY status_at LIMIT 50`, u.id).map((r) => ({ ...card(r), why: 'Returned' })),
    // an answer to my question in the last two days, on an open job
    ...q.all(`SELECT * FROM inst_jobs j WHERE j.${OPEN_JOB} AND EXISTS (SELECT 1 FROM inst_job_msgs mq JOIN inst_job_msgs ma ON ma.job_id=mq.job_id AND ma.id>mq.id AND ma.kind='answer'
      AND ma.author_id<>? AND ma.created_at>=? WHERE mq.job_id=j.id AND mq.kind='question' AND mq.author_id=?) ORDER BY j.updated_at DESC LIMIT 50`, u.id, recent, u.id).map((r) => ({ ...card(r), why: 'Answer to your question' })),
  ];
  const linkDepts = instVisitDepts();
  const toList = linkDepts.length ? q.all(`SELECT p.id, p.name, p.doctor, l.clinic_id FROM inst_project_links l JOIN projects p ON p.id=l.project_id WHERE l.clinic_id IS NOT NULL AND p.archived=0
      AND COALESCE(p.job_type,'')<>'lab' AND p.phase<>'delivered' AND p.department_id IN (${linkDepts.map(() => '?').join(',')})
      AND NOT EXISTS (SELECT 1 FROM inst_devices d WHERE d.project_id=p.id AND d.voided_at IS NULL AND d.merged_into IS NULL) ORDER BY p.id DESC LIMIT 50`, ...linkDepts)
    .map((p) => ({ ...p, quotation: q.get(`SELECT id, title, original_name FROM files WHERE kind='paper' AND project_id=? ORDER BY created_at DESC, id DESC LIMIT 1`, p.id) || null })) : [];
  // planned or delivered devices to be installed within 14 days (or already late) and on no installation job, by project
  const toInstall = new Map();
  for (const dv of q.all(`SELECT d.id, d.project_id, d.expected_install_date FROM inst_devices d JOIN projects p ON p.id=d.project_id WHERE d.status IN ('planned','delivered')
      AND d.voided_at IS NULL AND d.merged_into IS NULL AND p.archived=0 AND d.expected_install_date IS NOT NULL AND d.expected_install_date<=? ORDER BY d.expected_install_date, d.id`, addDays(today, 14))) {
    if (openInstallJob(dv.id)) continue;
    if (!toInstall.has(dv.project_id)) {
      const p = q.get(`SELECT p.id, p.name, l.clinic_id, c.name AS clinic FROM projects p LEFT JOIN inst_project_links l ON l.project_id=p.id LEFT JOIN inst_clinics c ON c.id=l.clinic_id WHERE p.id=?`, dv.project_id);
      toInstall.set(dv.project_id, { project_id: p.id, name: p.name, clinic_id: p.clinic_id, clinic: p.clinic || '', devices: 0, earliest: dv.expected_install_date, passed: false });
    }
    const g = toInstall.get(dv.project_id); g.devices++; if (dv.expected_install_date < today) g.passed = true;
  }
  const alertEnd = addDays(today, alertDaysNow()), serviceEnd = addDays(today, Number(instSetting('inst_service_lead_days')) || 0);
  return { sections: {
    needs_you: needs,
    new_jobs: q.all(`SELECT * FROM inst_jobs WHERE status='new' ORDER BY (urgency=5) DESC, created_at, id LIMIT 100`).map(card),
    my_jobs: q.all(`SELECT * FROM inst_jobs WHERE (taken_by=? AND status IN ('checking','awaiting_approval','approved')) OR (created_by=? AND status='new') ORDER BY status_at, id LIMIT 100`, u.id, u.id).map(card),
    coming_up: myVisits(addDays(today, 1), week).map(visit),
    follow_up: q.all(`SELECT * FROM inst_jobs WHERE status='follow_up' ORDER BY status_at, id LIMIT 100`).map(card),
    devices_to_list: toList,
    devices_to_install: [...toInstall.values()],
    site_visits: siteVisitsBoard().coming_up, // Task 13 (5.1, 6.11 step 5): projects whose visit stage is at the Coming up % or ends within 7 days, no alert
    due_soon: {
      warranties: q.get(`SELECT COUNT(*) n FROM inst_warranties w JOIN inst_devices d ON d.id=w.device_id WHERE w.status='active' AND w.end_date BETWEEN ? AND ? AND d.voided_at IS NULL
        AND d.merged_into IS NULL AND d.status IN ('delivered','in_use','out_of_service','at_agent')`, today, alertEnd).n,
      service: q.get(`SELECT COUNT(*) n FROM inst_devices WHERE ${LIVE_DEVICE} AND status='in_use' AND next_service_date IS NOT NULL AND next_service_date<=?`, serviceEnd).n,
    },
  } };
});

// GET /api/inst/jobs?status=&kind=&clinic=&mine=&page= (Eng, Over): 50 per page, newest first. status: a code, "open" or "final".
route('GET', '/api/inst/jobs', (ctx) => {
  const u = ctx.user; instJobs(u);
  const sp = new URL(ctx.req.url, 'http://x').searchParams, where = ['1=1'], ps = [];
  const st = sp.get('status') || '';
  if (st === 'open') where.push(OPEN_JOB); else if (st === 'final') where.push(`NOT (${OPEN_JOB})`);
  else if (st) { if (!JOB_STATUS.includes(st)) bad('Choose a status from the list.'); where.push('status=?'); ps.push(st); }
  const kind = sp.get('kind') || ''; if (kind) { if (!Object.hasOwn(JOB_KINDS, kind)) bad('Choose a kind from the list.'); where.push('kind=?'); ps.push(kind); }
  if (sp.get('clinic')) { where.push('clinic_id=?'); ps.push(int(sp.get('clinic'))); }
  if (sp.get('mine') === '1') { where.push('(taken_by=? OR created_by=?)'); ps.push(u.id, u.id); }
  const page = pageOf(sp.get('page')), total = q.get(`SELECT COUNT(*) n FROM inst_jobs WHERE ${where.join(' AND ')}`, ...ps).n, cats = instCategories();
  return { jobs: q.all(`SELECT * FROM inst_jobs WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 50 OFFSET ?`, ...ps, (page - 1) * 50).map((j) => jobCard(j, cats)),
    total, page, pages: Math.max(1, Math.ceil(total / 50)) };
});

// GET /api/inst/jobs/:id: Installation and oversight read the job in full (canSeeJobFull); Reception a call its department sent, as the summary
// view (canSeeCall). Records Seen by and "opened" for this viewer.
route('GET', '/api/inst/jobs/:id', (ctx) => {
  const u = ctx.user, full = jobsAccess(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  const j = instJob(int(ctx.params.id));
  if (!full && !canSeeCall(u, j)) forbid();
  tx(() => { recordView('inst_job', j.id, u.id); markJobRead(u, j); });
  if (full) return jobFull(u, j);
  const call = callSummary(j, u);
  return { view: 'call', call, msgs: call.msgs };
});

// GET /api/inst/calls (Rec; oversight with ?department=): the calls a department sent, as callRow. calls: the open ones; finished: those that
// ended in the last 30 days (so the result, or "What to tell the doctor", can still be read out to the doctor).
route('GET', '/api/inst/calls', (ctx) => {
  const u = ctx.user;
  let dep = null;
  if (isRec(u)) dep = u.department_id;
  else if (instAdmin(u)) { dep = int(new URL(ctx.req.url, 'http://x').searchParams.get('department')); if (!dep || !activeDept(dep)) bad('Choose a department.'); }
  else forbid(INST_NO_TOOL);
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  return {
    calls: q.all(`SELECT * FROM inst_jobs WHERE from_department_id=? AND ${OPEN_JOB} ORDER BY (urgency=5) DESC, id DESC LIMIT 200`, dep).map(callRow),
    finished: q.all(`SELECT * FROM inst_jobs WHERE from_department_id=? AND NOT (${OPEN_JOB}) AND updated_at>=? ORDER BY updated_at DESC, id DESC LIMIT 100`, dep, since).map(callRow),
  };
});

// POST /api/inst/jobs (Over, Rec, Eng; Idem; 4.8, 6.2, 14.6.2): a doctor's call. R-8: an engineer's own call starts "Being checked" by him.
// R-10: snag_id is refused. A site visit has its own route (Task 13); a fit-out's planned devices use Plan installation.
route('POST', '/api/inst/jobs', (ctx) => {
  const u = ctx.user, eng = isEngineer(u, 'inst_jobs'), over = instAdmin(u), rec = !eng && !over && isRec(u);
  if (!eng && !over && !rec) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_job', () => {
    const b = ctx.body || {};
    if (b.kind === 'site_visit') bad('Site visits are planned from the project.');
    if (!Object.hasOwn(JOB_KINDS, b.kind || '')) bad('Choose what kind of job it is.');
    if (b.snag_id !== undefined && b.snag_id !== null && b.snag_id !== '') bad('Snags arrive with the Site update.');
    if (b.clinic_id === undefined || b.clinic_id === null || b.clinic_id === '') bad('Choose the clinic.');
    const cl = clinicForWrite(int(b.clinic_id));
    if (rec && !recSawClinic(u, cl.id)) forbid('Look the clinic up first.');
    const urgency = readUrgency(b.urgency);
    const asks = readAsks(b.asks, JOB_ASKS_NEEDED.includes(b.kind));
    const deviceIds = readJobDevices(b.device_ids, cl.id);
    let projectId = null;
    if (b.project_id !== undefined && b.project_id !== null && b.project_id !== '') {
      if (rec) bad('Choose a project linked to this clinic.');
      projectId = projectRefOk(b.project_id, cl.id);
      if (b.kind === 'install') liveProject(projectId); // 4.1: install jobs need a live project
    }
    let logId = null;
    if (b.log_id !== undefined && b.log_id !== null && b.log_id !== '') {
      const l = q.get(`SELECT id, department_id FROM logs WHERE id=?`, int(b.log_id));
      if (!l || (!over && l.department_id !== u.department_id)) bad('Choose a calls & visits entry of your department.');
      logId = l.id;
    }
    photoIdsAtMost(b.photo_ids, 6);
    const t = now();
    const row = { kind: b.kind, origin: eng ? 'engineer' : 'call', clinic_id: cl.id, project_id: projectId, log_id: logId, title: `${JOB_KINDS[b.kind]} — ${cl.name}`,
      details: str(b.details, 2000), urgency, caller_name: cleanName(str(b.caller_name, 240)).slice(0, 120), caller_phone: westernDigits(str(b.caller_phone, 40)),
      best_time: str(b.best_time, 200), intake_note: str(b.intake_note, 2000), from_department_id: rec ? u.department_id : null, created_by: u.id,
      client_created_at: str(b.client_created_at, 40) || null, status: eng ? 'checking' : 'new', ...(eng ? { taken_by: u.id, taken_at: t } : {}) };
    const id = insertJob(u, row, deviceIds, asks);
    INST_PHOTOS.attach(b.photo_ids, u.id, cl.id, 'job', id);
    jobEvent(id, 'created', { user: u, note: rec ? `Sent by ${deptName(u.department_id)}` : eng ? 'Opened by the engineer, who is checking it' : '' });
    log(u, 'inst_job_created', { entity_type: 'inst_job', entity_id: id, department_id: instHomeId(), detail: `${jobNo(id)} ${row.title}` });
    const mails = [];
    tellNewJob(u, { id, urgency }, cl, asks[0] || '', mails, { engineer: eng, rec });
    return { body: { id, no: jobNo(id), status: row.status }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/projects/:id/plan-installation (Eng, Over; Idem; 6.12, 14.6.2): one installation job for a project's planned or delivered
// devices. No doctor's words needed. The "not on an open installation job" check runs inside the transaction, so of two people ticking the
// same device at once one gets the job and the other 409 naming it.
route('POST', '/api/inst/projects/:id/plan-installation', (ctx) => {
  const u = ctx.user; instJobs(u);
  return idem(ctx, 'inst_job', () => {
    const p = liveProject(int(ctx.params.id));
    const l = q.get(`SELECT clinic_id FROM inst_project_links WHERE project_id=?`, p.id);
    if (!l || !l.clinic_id) throw new HttpError(409, 'Link this project to a clinic first.');
    const cl = clinicForWrite(l.clinic_id), b = ctx.body || {};
    if (!Array.isArray(b.device_ids) || !b.device_ids.length) bad('Tick the devices to install.');
    if (b.device_ids.length > 60) bad('Tick at most 60 devices.');
    const ids = [...new Set(b.device_ids.map(int))];
    if (ids.some((x) => !x || x < 1)) bad('Tick the devices to install.');
    for (const id of ids) {
      const dv = q.get(`SELECT * FROM inst_devices WHERE id=?`, id);
      if (!dv || dv.project_id !== p.id || dv.clinic_id !== cl.id || dv.voided_at || dv.merged_into || !['planned', 'delivered'].includes(dv.status))
        throw new HttpError(409, `${deviceNo(id)} is not a planned or delivered device of this project.`);
      assertNoInstallJob([id]);
    }
    const asks = readAsks(b.asks, false), urgency = readUrgency(b.urgency, 1), eng = isEngineer(u, 'inst_jobs'), t = now();
    const title = `Install — ${cl.name} (${ids.length} device${ids.length === 1 ? '' : 's'})`;
    const id = insertJob(u, { kind: 'install', origin: 'project', clinic_id: cl.id, project_id: p.id, title, details: str(b.details, 2000), urgency, created_by: u.id,
      status: eng ? 'checking' : 'new', ...(eng ? { taken_by: u.id, taken_at: t } : {}) }, ids, asks);
    jobEvent(id, 'created', { user: u, note: `Plan installation: ${p.name}` });
    log(u, 'inst_job_created', { entity_type: 'inst_job', entity_id: id, department_id: instHomeId(), project_id: p.id, detail: `${jobNo(id)} ${title}` });
    // 9.2: by an engineer, the coordinator; by oversight, every engineer (normal)
    const mails = [];
    keepMail(mails, instNotify(eng ? coordinatorIds() : instPeople(), 'inst_job', `Installation job ${jobNo(id)}: ${title}`, p.name, instLink.job(id), u.id, { deferEmail: true, entity: ['inst_job', id] }));
    return { body: { id, no: jobNo(id), status: eng ? 'checking' : 'new' }, after: () => sendLater(mails) };
  });
});

// ---- the two project site visits (Task 13; spec R-2, R-3, 2.2 site-visit rows, 2.3 owner answers Q1 and Q14, 3.3, 4.4 inst_project_links, 4.8 Site
// visits, 5.18, 6.11 as rewritten by R-2, 9.2, 12.4 risk 2, 14.6.11). Owner's Q1: visit 1 is the site handover (as-is survey, planning the device
// points), made when the project STARTS (ruling F20: it leaves brief, or a first stage goes above 0%); visit 2 follows the stage that completes the
// services connections ("MEP rough-in"), made when that stage first reaches 100%. Q14: a "Visit by" date and a warning on Site's later stages,
// never a hold; the early-plan switch stays off. Nothing happens while Setup says "Not chosen yet". Nothing is retroactive: a project that started
// (or finished the stage) before the visits were switched on for it is listed for oversight to decide, and the 07:00 safety net creates only what
// a failed hook missed after the project was armed and the stages chosen. A cancelled or declined visit is never made again by Roots (a job of ANY
// status for (project, n) stops it); oversight can still plan one by hand. The hooks may run again (Task 1 M3: back to brief and started again,
// two people saving at once): every path checks first and the partial unique index ux_inst_site_visit makes a second live job impossible.
const SV_LIVE = `status NOT IN ('cancelled','declined')`;
const linkRow = (pid) => q.get(`SELECT * FROM inst_project_links WHERE project_id=?`, pid);
const svJob = (pid, n) => q.get(`SELECT * FROM inst_jobs WHERE project_id=? AND site_visit_no=? ORDER BY (${SV_LIVE}) DESC, id DESC LIMIT 1`, pid, n) || null;
const laterOf = (a, b) => ((a || '') > (b || '') ? a : b) || '';
// visitConfig(): Setup's choice per visit, or null = "Not chosen yet" (5.17). Task 3 carry: with no live visit department the choice is not set;
// a chosen template stage of a department that is no longer a visit department is left out; a chosen stage whose template line is gone keeps
// matching by its stored name (14.6.11).
function visitConfig() {
  const none = { 1: null, 2: null }, raw = instSetting('inst_visit_stages');
  if (!raw) return none;
  let o; try { o = JSON.parse(raw); } catch { return none; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return none;
  const depts = instVisitDepts().filter((id) => activeDept(id));
  if (!depts.length) return none;
  const tplOk = (tid) => { const t = q.get(`SELECT department_id FROM stage_templates WHERE id=?`, tid); return !!t && depts.includes(t.department_id); };
  const out = { 1: null, 2: null };
  for (const n of [1, 2]) {
    const s = o[n]; if (!s || typeof s !== 'object') continue;
    const base = { on: s.on !== false && s.on !== 0, label: typeof s.label === 'string' ? s.label : '', mode: s.mode === 'install' || s.mode === 'check' ? s.mode : n === 1 ? 'check' : 'install' };
    if (n === 1) { out[1] = base; continue; }
    const items = (Array.isArray(s.items) ? s.items : []).filter((it) => it && typeof it === 'object' && Number.isInteger(it.id))
      .filter((it) => { const i = q.get(`SELECT template_id FROM stage_template_items WHERE id=?`, it.id); return !i || tplOk(i.template_id); })
      .map((it) => ({ id: it.id, name: String(it.name || '') }));
    out[2] = { ...base, items, names: (Array.isArray(s.names) ? s.names : []).map(String), none: (Array.isArray(s.none) ? s.none : []).filter((t) => Number.isInteger(t) && tplOk(t)) };
  }
  return out;
}
// resolveVisit2Stage(p, cfg, link) -> { level_id, how, level } (14.6.11, first match wins). none_template: every stage made from a template comes
// from a template ticked "No visit 2" (checked first, so a short job's "MEP rough-in" is not matched by name); 1 'template': a stage made from a
// chosen template line; 2 'name': a stage whose nameKey equals a chosen line's stored name or an extra name (the first by sort, then id); 3
// 'project': oversight's choice for this project, while that stage exists (own: false leaves rule 3 out, for the "only while No stage matched"
// guard); else 'no_match'. Without a choice in Setup only rule 3 can answer.
function resolveVisit2Stage(p, cfg = visitConfig()[2], link = undefined, { own = true } = {}) {
  const levels = q.all(`SELECT l.id, l.name, l.sort, l.progress, l.start_date, l.end_date, l.template_item_id, l.completed_at, l.updated_at, i.template_id
    FROM levels l LEFT JOIN stage_template_items i ON i.id=l.template_item_id WHERE l.project_id=? ORDER BY l.sort, l.id`, p.id);
  const hit = (lv, how) => ({ level_id: lv.id, how, level: lv });
  if (cfg) {
    const made = levels.filter((lv) => lv.template_item_id && lv.template_id != null);
    if (made.length && made.every((lv) => cfg.none.includes(lv.template_id))) return { level_id: null, how: 'none_template', level: null };
    const ids = new Set(cfg.items.map((i) => i.id)), byItem = levels.find((lv) => lv.template_item_id && ids.has(lv.template_item_id));
    if (byItem) return hit(byItem, 'template');
    const keys = new Set([...cfg.items.map((i) => nameKey(i.name)), ...cfg.names.map(nameKey)].filter(Boolean));
    const byName = levels.find((lv) => keys.has(nameKey(lv.name)));
    if (byName) return hit(byName, 'name');
  }
  if (own) {
    const l = link === undefined ? linkRow(p.id) : link, mine = l && l.visit2_level_id ? levels.find((lv) => lv.id === l.visit2_level_id) : null;
    if (mine) return hit(mine, 'project');
  }
  return { level_id: null, how: 'no_match', level: null };
}
const firstStage = (pid) => q.get(`SELECT id, name FROM levels WHERE project_id=? ORDER BY sort, id LIMIT 1`, pid) || null;
// started_at (R-7): the moment the project started for Installation, written once (C14: the one place that stamps a start after the link row exists)
const stampStart = (pid, t = now()) => q.run(`UPDATE inst_project_links SET started_at=? WHERE project_id=? AND started_at IS NULL`, t, pid);
// Setup's save of the visit stages (14.6.11 "no bursts"): every linked project that has already started gets its start now, before the stages are
// stored, so it counts as started before the visits were switched on (listed, never made). Returns the moment written.
function stampStarts() {
  const t = now();
  for (const r of q.all(`SELECT project_id FROM inst_project_links WHERE started_at IS NULL`)) if (projectStarted(r.project_id)) stampStart(r.project_id, t);
  return t;
}
// Is visit 1 still to come (5.18, Q14 a)? Setup has it on, the project's visits are on and not "Not needed", and it is not done: no job of it is
// finished, cancelled or declined ("its job is closed") and none of its visits is reported.
function visit1Pending(p, l = linkRow(p.id), cfg = visitConfig()[1]) {
  if (!cfg || !cfg.on || !l || l.visits !== 'on' || l.visit1_skip) return false;
  const j = svJob(p.id, 1);
  if (!j) return true;
  if (JOB_FINAL.includes(j.status)) return false;
  return !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status='done'`, j.id);
}
// createSiteVisit(p, n, {user, mode, mails, manual}) -> job id, or null when a live one exists. Inside SAVEPOINT inst_sv (inside a hook's
// savepoint, a tx() or none); a duplicate the unique index refuses rolls back to it and tells nobody. The job: kind and origin site_visit, urgency 3,
// created_by NULL (Roots made it), the stage it follows (visit 2) or the project's first stage (visit 1), the clinic's planned and delivered
// devices of the project (an install visit leaves out any already on an open installation job, 4.4), and for visit 1 its Visit by. Who is told
// (9.2): every engineer (urgent), the coordinator (normal), the project's department heads (normal, linking the project's Levels tab).
function createSiteVisit(p, n, { user = null, mode = null, mails = [], manual = false } = {}) {
  const cfg = visitConfig()[n], l = linkRow(p.id);
  if (!l || !l.clinic_id) { if (manual) throw new HttpError(409, 'Link this project to a clinic first.'); return null; }
  const m = mode || (cfg && cfg.mode) || (n === 1 ? 'check' : 'install');
  const lv = n === 1 ? firstStage(p.id) : (resolveVisit2Stage(p, cfg, l).level || null);
  const title = n === 1 ? `Site visit 1 — ${p.name} (site handover)` : `Site visit 2 — ${p.name}${lv ? ` (after ${lv.name})` : ''}`;
  try {
    return savepoint('inst_sv', () => {
      if (q.get(`SELECT 1 FROM inst_jobs WHERE project_id=? AND site_visit_no=? AND ${SV_LIVE}`, p.id, n)) return null;
      const devs = q.all(`SELECT id FROM inst_devices WHERE project_id=? AND clinic_id=? AND ${LIVE_DEVICE} AND status IN ('planned','delivered') ORDER BY id`, p.id, l.clinic_id)
        .map((r) => r.id).filter((id) => m !== 'install' || !openInstallJob(id));
      let due = null;
      if (n === 1) {
        const start = l.started_at ? localDay(new Date(l.started_at)) : localDay(), setAt = getSet('inst_visit_stages_set_at', '');
        due = visitByDay(manual ? laterDay(start, localDay()) : start, setAt ? localDay(new Date(setAt)) : '', Number(instSetting('inst_visit1_by_days')) || 3, workDays());
      }
      const id = insertJob(null, { kind: 'site_visit', origin: 'site_visit', clinic_id: l.clinic_id, project_id: p.id, site_visit_no: n, site_mode: m, level_id: lv ? lv.id : null,
        title, urgency: 3, created_by: null, status: 'new', due_by: due, due_reason: due ? 'visit1' : '' }, devs, []);
      jobEvent(id, 'created', { user, note: manual ? `Site visit ${n} planned by hand` : n === 1 ? 'Made by Roots when the project started' : `Made by Roots when ${lv ? lv.name : 'its stage'} reached 100%` });
      log(user, 'inst_site_visit_created', { entity_type: 'inst_job', entity_id: id, department_id: instHomeId(), project_id: p.id, detail: `${jobNo(id)} ${title}` });
      const link = instLink.job(id), entity = ['inst_job', id], except = user ? user.id : undefined, what = `Site visit ${n} is due: ${p.name}`;
      keepMail(mails, instNotify(instPeople(), 'inst_job', what, title, link, except, { major: true, deferEmail: true, entity }));
      keepMail(mails, instNotify(coordinatorIds(), 'inst_job', what, title, link, except, { deferEmail: true, entity }));
      keepMail(mails, instNotify(deptHeads(p.department_id), 'inst_visit', `Installation visit ${n} is due: ${p.name}`, (cfg && cfg.label) || '', instLink.stages(p.id), except, { deferEmail: true }));
      return id;
    });
  } catch (e) { if (/UNIQUE constraint failed: inst_jobs/.test(String(e && e.message))) return null; throw e; }
}
// Visit 1 for a project whose start is recorded: only when it started after it was armed (a project already running when the tools came on is
// listed, not made) and not before the stages were chosen, and Roots never made one for it before (any status).
function tryVisit1(p, mails) {
  const cfg = visitConfig()[1], l = linkRow(p.id), setAt = getSet('inst_visit_stages_set_at', '');
  if (!cfg || !cfg.on || !l || l.visits !== 'on' || l.visit1_skip || !l.started_at) return null;
  if (l.started_at < setAt || l.started_at <= l.armed_at) return null;
  if (q.get(`SELECT 1 FROM inst_jobs WHERE project_id=? AND site_visit_no=1`, p.id)) return null;
  return createSiteVisit(p, 1, { mode: cfg.mode, mails });
}
// The link row a hook needs: a project of a visit department made while it could not be linked gets it now, armed from its own creation (it
// was a visit-department project all along).
function hookLink(p, user, mails) {
  let l = linkRow(p.id);
  if (!l && instVisitDepts().includes(p.department_id)) {
    instLinkProject(p, { user, mails });
    q.run(`UPDATE inst_project_links SET armed_at=? WHERE project_id=? AND armed_at>?`, p.created_at, p.id, p.created_at);
    l = linkRow(p.id);
  }
  return l;
}
// Visit 2 when "the" stage reached 100% (levelId: the stage that did; null: whichever it is, for the safety net)
function tryVisit2(p, levelId, mails, user = null) {
  const cfg = visitConfig()[2]; if (!cfg || !cfg.on) return null;
  const l = hookLink(p, user, mails);
  if (!l || l.visits !== 'on' || l.visit2_skip) return null;
  const r = resolveVisit2Stage(p, cfg, l);
  if (!r.level || (levelId != null && r.level_id !== levelId)) return null;
  if (q.get(`SELECT 1 FROM inst_jobs WHERE project_id=? AND site_visit_no=2`, p.id)) return null;
  return createSiteVisit(p, 2, { mode: cfg.mode, mails });
}
// START_HOOKS (registered with the hooks): the project started. Its start is recorded once; visit 1 is made when it may be.
function instOnProjectStart(p0, user) {
  if (!instOn()) return undefined;
  const p = q.get(`SELECT * FROM projects WHERE id=?`, p0.id);
  if (!p || p.archived || p.job_type === 'lab') return undefined;
  const mails = [], l = hookLink(p, user, mails);
  if (!l) return undefined;
  stampStart(p.id);
  tryVisit1(p, mails);
  return mails.length ? () => sendLater(mails) : undefined;
}
// PROGRESS_HOOKS: visit 2 when its stage first reaches 100%; and a later stage moved off 0% while visit 1 is still to come is recorded (the board's
// "Site stages started before Installation visit 1"; Site was asked "Save anyway?" and the save is never refused).
function instOnProgress(l, p0, prev, next, user) {
  if (!instOn()) return undefined;
  const p = q.get(`SELECT * FROM projects WHERE id=?`, p0.id);
  if (!p || p.archived || p.job_type === 'lab') return undefined;
  const mails = [];
  if (prev < 100 && next >= 100) tryVisit2(p, l.id, mails, user);
  if (prev === 0 && next > 0) {
    const f = firstStage(p.id);
    if (f && f.id !== l.id && visit1Pending(p)) log(user, 'inst_stage_before_visit1', { entity_type: 'level', entity_id: l.id, department_id: p.department_id, project_id: p.id, detail: `${l.name} — ${p.name}` });
  }
  return mails.length ? () => sendLater(mails) : undefined;
}
// The 07:00 safety net (14.6.11, 14.7 last step): a project whose start was missed (its start hook failed, so its stamp was rolled back) gets
// its start now and visit 1; "the" stage at 100% whose completed_at (else updated_at) is on or after the later of armed_at and the day the
// stages were chosen gets visit 2. Each project in its own transaction and try/catch; the emails after each COMMIT.
function instSafetyNet() {
  if (!instOn()) return 0;
  const cfg = visitConfig(), on1 = !!(cfg[1] && cfg[1].on), on2 = !!(cfg[2] && cfg[2].on);
  if (!on1 && !on2) return 0;
  const setAt = getSet('inst_visit_stages_set_at', '');
  let made = 0;
  for (const r of q.all(`SELECT l.project_id FROM inst_project_links l JOIN projects p ON p.id=l.project_id WHERE l.visits='on' AND p.archived=0 AND COALESCE(p.job_type,'')<>'lab' ORDER BY l.project_id`)) {
    const mails = [];
    try {
      tx(() => {
        const p = q.get(`SELECT * FROM projects WHERE id=?`, r.project_id);
        if (on1 && !linkRow(p.id).started_at && projectStarted(p.id)) stampStart(p.id);
        if (on1 && tryVisit1(p, mails)) made++;
        if (on2) {
          const l = linkRow(p.id), x = resolveVisit2Stage(p, cfg[2], l);
          if (!l.visit2_skip && x.level && x.level.progress >= 100 && (x.level.completed_at || x.level.updated_at || '') >= laterOf(l.armed_at, setAt) && tryVisit2(p, x.level_id, mails)) made++;
        }
      });
      sendLater(mails);
    } catch (e) {
      console.error(`  Site-visit safety net: project ${r.project_id}: ${e.message}`);
      try { log(null, 'hook_failed', { detail: `instSafetyNet: ${e.message}`, project_id: r.project_id }); } catch { /* the console has it */ }
    }
  }
  return made;
}
// The morning job (spec 14.7): Task 14 adds its other steps before this one, each in its own try/catch. Nothing while the tools are off.
function instMorning(now) {
  if (!instOn()) return;
  try { const n = instSafetyNet(now); if (n) console.log(`  Site-visit safety net: ${n} visit(s) made.`); } catch (e) { console.error(`  Site-visit safety net failed: ${e.message}`); }
}
registerJob('inst_morning', { at: () => instSetting('inst_morning_time'), days: 'work', run: instMorning });

// The site-visit list (4.8, 5.16): per linked project how each visit stands, and the lists the board shows.
const SV_RESULT = (k, outcome) => (outcome === 'points_to_fix' ? (k ? `${k} point${k === 1 ? '' : 's'} to fix` : 'No points for Site') : outcome === 'checked_ok' ? 'All OK'
  : outcome === 'installed' ? 'Installed' : outcome ? 'Needs another visit' : '');
function siteVisitsBoard() {
  const cfg = visitConfig(), setAt = getSet('inst_visit_stages_set_at', ''), today = localDay(), pct = Number(instSetting('inst_coming_up_pct')) || 80;
  const on1 = !!(cfg[1] && cfg[1].on), on2 = !!(cfg[2] && cfg[2].on), week = addDays(today, 7);
  const out = { chosen: { 1: !!cfg[1], 2: !!cfg[2] }, projects: [], coming_up: [], stage_not_found: [], started_before_on: [], finished_before_on: [], no_devices: [], visit_by_passed: [], stages_before_visit1: [] };
  const rows = q.all(`SELECT l.*, p.name, p.doctor, p.phase, p.department_id, p.created_at AS p_created_at FROM inst_project_links l JOIN projects p ON p.id=l.project_id
    WHERE p.archived=0 AND COALESCE(p.job_type,'')<>'lab' ORDER BY p.id DESC LIMIT 500`);
  for (const l of rows) {
    const p = { id: l.project_id, name: l.name, department_id: l.department_id }, on = l.visits === 'on', base = { project_id: p.id, name: l.name };
    const j1 = svJob(p.id, 1), j2 = svJob(p.id, 2), r = resolveVisit2Stage(p, cfg[2], l), started = !!l.started_at || projectStarted(p.id);
    const devices = q.get(`SELECT COUNT(*) n FROM inst_devices WHERE project_id=? AND ${LIVE_DEVICE}`, p.id).n;
    const before1 = !!l.started_at && (l.started_at < setAt || l.started_at <= l.armed_at);
    const s1 = j1 ? j1.status : !cfg[1] ? 'not_chosen' : !cfg[1].on ? 'setup_off' : !on ? 'off' : l.visit1_skip ? 'not_needed' : !started ? 'not_started' : before1 ? 'started_before_on' : 'missing';
    out.projects.push({ ...base, doctor: l.doctor, phase: l.phase, department_name: deptName(l.department_id), clinic_id: l.clinic_id, visits: l.visits, visits_off_reason: l.visits_off_reason, devices,
      visit1: { status: s1, job_id: j1 ? j1.id : null, job_no: j1 ? jobNo(j1.id) : '', due_by: j1 ? j1.due_by : null, skip: l.visit1_skip },
      visit2: { how: r.how, level: r.level ? { id: r.level.id, name: r.level.name } : null, progress: r.level ? r.level.progress : null, job_id: j2 ? j2.id : null, job_no: j2 ? jobNo(j2.id) : '', skip: l.visit2_skip } });
    if (!on) continue;
    const live = l.phase !== 'delivered';
    if (live && !devices) out.no_devices.push(base);
    if (on1 && !l.visit1_skip && !j1) {
      if (before1) out.started_before_on.push({ ...base, started_at: l.started_at });
      const f = firstStage(p.id), fs = f ? q.get(`SELECT start_date FROM levels WHERE id=?`, f.id).start_date : null;
      if (live && !started && fs && fs <= week) out.coming_up.push({ ...base, visit: 1, level: f, progress: 0, start_date: fs, devices, no_devices: !devices });
    }
    if (on2 && !l.visit2_skip && !j2) {
      if (live && r.how === 'no_match') out.stage_not_found.push(base);
      if (r.level && r.level.progress >= 100 && (r.level.completed_at || r.level.updated_at || '') < laterOf(l.armed_at, setAt)) out.finished_before_on.push({ ...base, level_id: r.level.id, level: r.level.name, completed_at: r.level.completed_at || r.level.updated_at });
      if (live && r.level && comingUpDue(r.level.progress, pct, r.level.end_date, today)) out.coming_up.push({ ...base, visit: 2, level: { id: r.level.id, name: r.level.name }, progress: r.level.progress, end_date: r.level.end_date, devices, no_devices: !devices });
    }
    if (j1 && !JOB_FINAL.includes(j1.status) && j1.due_by && j1.due_by < today && !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status='done'`, j1.id)) out.visit_by_passed.push({ ...base, job_id: j1.id, no: jobNo(j1.id), due_by: j1.due_by });
    if (visit1Pending(p, l, cfg[1])) {
      const seen = new Set();
      for (const a of q.all(`SELECT a.entity_id, a.created_at, u.name AS by_name, v.name AS level FROM activity a LEFT JOIN users u ON u.id=a.user_id JOIN levels v ON v.id=a.entity_id
          WHERE a.action='inst_stage_before_visit1' AND a.project_id=? ORDER BY a.id`, p.id)) {
        if (seen.has(a.entity_id)) continue; seen.add(a.entity_id);
        out.stages_before_visit1.push({ ...base, level_id: a.entity_id, level: a.level, at: a.created_at, by_name: a.by_name || '' });
      }
    }
  }
  return out;
}
route('GET', '/api/inst/site-visits', (ctx) => {
  const u = ctx.user; if (!jobsAccess(u) && !isEngineer(u, 'inst_register')) forbid(INST_NO_TOOL);
  return siteVisitsBoard();
});
// GET /api/inst/stage-choices (Over; Setup's pickers, 5.17): the active templates of the visit departments with their lines, and the 50 most
// used stage names (for name matching)
route('GET', '/api/inst/stage-choices', (ctx) => {
  instOver(ctx.user);
  const depts = instVisitDepts().filter((id) => activeDept(id)), inList = depts.length ? depts.map(() => '?').join(',') : 'NULL';
  const templates = q.all(`SELECT id, department_id, name, sort FROM stage_templates WHERE active=1 AND department_id IN (${inList}) ORDER BY department_id, sort, id`, ...depts);
  return { templates: templates.map((t) => ({ ...t, department_name: deptName(t.department_id), items: q.all(`SELECT id, name, sort FROM stage_template_items WHERE template_id=? ORDER BY sort, id`, t.id) })),
    names: q.all(`SELECT name, COUNT(*) n FROM levels GROUP BY name ORDER BY n DESC, name LIMIT 50`).map((r) => r.name) };
});
const visitNo = (v) => { const n = Number(v); if (n !== 1 && n !== 2) bad('Choose site visit 1 or 2.'); return n; };
// POST /api/inst/projects/:id/site-visits/:n (Over): plan visit n by hand, {mode} (default: Setup's). The project must be live; a lab job has none.
route('POST', '/api/inst/projects/:id/site-visits/:n', (ctx) => {
  const u = ctx.user; instOver(u);
  const n = visitNo(ctx.params.n), p = liveProject(int(ctx.params.id)), b = ctx.body || {};
  if (p.job_type === 'lab') throw new HttpError(409, 'A lab job has no site visits.');
  if (b.mode !== undefined && b.mode !== null && b.mode !== '' && b.mode !== 'check' && b.mode !== 'install') bad('Choose Check or Install for each site visit.');
  const mails = [];
  const id = tx(() => {
    const live = q.get(`SELECT id FROM inst_jobs WHERE project_id=? AND site_visit_no=? AND ${SV_LIVE} ORDER BY id DESC LIMIT 1`, p.id, n);
    if (live) throw new HttpError(409, `Site visit ${n} already exists: ${jobNo(live.id)}`);
    if (!linkRow(p.id)) instLinkProject(p, { user: u, mails });
    const made = createSiteVisit(p, n, { user: u, mode: b.mode || null, mails, manual: true });
    if (!made) throw new HttpError(409, 'This project changed; reload.');
    return made;
  });
  sendLater(mails);
  return { id, no: jobNo(id) };
});
// POST /api/inst/projects/:id/site-visits/:n/not-needed (Over): {reason}. The visit stays listed as Not needed; the other of you is told (9.2).
route('POST', '/api/inst/projects/:id/site-visits/:n/not-needed', (ctx) => {
  const u = ctx.user; instOver(u);
  const n = visitNo(ctx.params.n), p = liveProject(int(ctx.params.id)), reason = str((ctx.body || {}).reason, 300);
  if (!reason) bad('Say why this visit is not needed.');
  const live = q.get(`SELECT id FROM inst_jobs WHERE project_id=? AND site_visit_no=? AND ${SV_LIVE} ORDER BY id DESC LIMIT 1`, p.id, n);
  if (live) throw new HttpError(409, `Site visit ${n} already exists: ${jobNo(live.id)}. Cancel it first.`);
  const mails = [];
  tx(() => {
    const t = now();
    if (!linkRow(p.id)) instLinkProject(p, { user: u, mails });
    const was = linkRow(p.id)[`visit${n}_skip`];
    q.run(`UPDATE inst_project_links SET visit${n}_skip=?, updated_by=?, updated_at=? WHERE project_id=?`, reason, u.id, t, p.id);
    log(u, 'inst_site_visit_not_needed', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: `${p.name}: visit ${n} not needed ${was ? `(was: ${was}) ` : ''}— ${reason}` });
    keepMail(mails, instNotify(oversightIds(), 'inst_device', `${u.name} marked site visit ${n} not needed: ${p.name}`, reason, instLink.register(`project=${p.id}`), u.id, { deferEmail: true }));
  });
  sendLater(mails);
  return { ok: true };
});
// GET /api/inst/project-tags?project=ID (canSeeTag: the project's own department and oversight, projects of the visit departments; 3.3, 5.18).
// Exactly the tag fields: per visit the stage it sits on, the visit's name, the status word, the booked day and time (or the day it was done), the
// engineers' first names, the result word and the points to fix for Site (text, location, photos, the request that carries them). Plus
// visit1_pending and the stages after visit 1's stage, for Site's warning. Oversight also gets visit2_choice (how visit 2's stage was found), for
// the per-project control while "No stage matched".
function svTag(n, j, levelId, c, skip) {
  const t = { level_id: levelId, visit: n, label: (c && c.label) || '', status_word: '', when: '', engineers: [], result_word: '', points: [] };
  if (!j) { t.status_word = skip ? 'Not needed' : n === 1 ? 'Not planned yet' : 'Not due yet'; return t; }
  const done = q.get(`SELECT * FROM inst_visits WHERE job_id=? AND status='done' ORDER BY seq DESC LIMIT 1`, j.id);
  const names = (vid, role) => q.all(`SELECT u.name FROM inst_visit_people p JOIN users u ON u.id=p.user_id WHERE p.visit_id=? AND p.role=? AND p.removed_at IS NULL ORDER BY p.added_at, u.id`, vid, role).map((r) => firstName(r.name));
  if (done) {
    const pts = q.all(`SELECT c.* FROM inst_visit_checks c JOIN inst_visits v ON v.id=c.visit_id WHERE v.job_id=? AND v.status='done' AND c.result='needs_fix' AND c.responsible='site' ORDER BY v.seq, c.id`, j.id);
    t.status_word = 'Done'; t.when = visitWhen(done.visit_day || done.planned_date, ''); t.engineers = names(done.id, 'went');
    t.result_word = SV_RESULT(pts.filter((c) => c.visit_id === done.id).length, done.outcome);
    t.points = pts.map((c) => ({ text: pointText(c), location: c.location, photo_ids: q.all(`SELECT id FROM inst_photos WHERE attached_type='check' AND attached_id=? AND deleted_at IS NULL ORDER BY id`, c.id).map((r) => r.id), request_id: c.request_id }));
    return t;
  }
  if (j.status === 'cancelled' || j.status === 'declined') { t.status_word = skip ? 'Not needed' : 'Cancelled'; return t; }
  if (JOB_FINAL.includes(j.status)) { t.status_word = 'Closed'; return t; }
  const v = q.get(`SELECT * FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site') ORDER BY (status='on_site') DESC, planned_date, seq LIMIT 1`, j.id);
  if (v) { t.status_word = v.status === 'on_site' ? 'On site' : 'Booked'; t.when = visitWhen(v.planned_date, v.time_from); t.engineers = names(v.id, 'booked'); return t; }
  t.status_word = 'Being planned';
  return t;
}
route('GET', '/api/inst/project-tags', (ctx) => {
  const u = ctx.user, p = q.get(`SELECT * FROM projects WHERE id=?`, int(new URL(ctx.req.url, 'http://x').searchParams.get('project'))) || notFound('Project not found.');
  if (!canSeeTag(u, p)) forbid();
  const cfg = visitConfig(), l = linkRow(p.id), levels = q.all(`SELECT id FROM levels WHERE project_id=? ORDER BY sort, id`, p.id).map((r) => r.id);
  const tags = [], r = resolveVisit2Stage(p, cfg[2], l || null);
  if (l && l.visits === 'on' && p.job_type !== 'lab') {
    const j1 = svJob(p.id, 1), j2 = svJob(p.id, 2);
    if (j1 || (cfg[1] && cfg[1].on)) tags.push(svTag(1, j1, levels[0] ?? null, cfg[1], l.visit1_skip));
    if (j2 || (cfg[2] && cfg[2].on && r.how !== 'none_template')) tags.push(svTag(2, j2, j2 && j2.level_id ? j2.level_id : r.level_id, cfg[2], l.visit2_skip));
  }
  const out = { tags, visit1_pending: !!l && p.job_type !== 'lab' && visit1Pending(p, l, cfg[1]), later_stage_ids: levels.slice(1) };
  if (instAdmin(u)) out.visit2_choice = { how: r.how, level_id: r.level_id };
  return out;
});
// Findings (6.11 step 8, 14.6.11; F3): the points to fix of a reported site visit. Site's points: ONE ordinary request from Installation to the
// project's department, sent as the reporting engineer (requests.created_by is a real person) with system:true (never refused because a Requests
// tool is off) and project_id NULL (the project's name is in the title); each point keeps the request's id. The clinic's points: the coordinator,
// a normal note, to call the doctor. Sent once: a point that already has its request, or a visit whose clinic note was sent, is not sent again.
const pointText = (c) => `${c.need === 'other' ? '' : (NEED_WORD[c.need] || c.need) + ': '}${c.note}`;
const pointLine = (c, i) => `${i + 1}. ${pointText(c)}${c.location ? ' — ' + c.location : ''}`;
function sendFindings(j, v, reporter, mails) {
  if (j.kind !== 'site_visit' || !j.project_id) return;
  const p = q.get(`SELECT * FROM projects WHERE id=?`, j.project_id), home = instHomeId();
  if (!p || home == null) return;
  const site = q.all(`SELECT * FROM inst_visit_checks WHERE visit_id=? AND result='needs_fix' AND responsible='site' AND request_id IS NULL ORDER BY id`, v.id);
  if (site.length && p.department_id !== home && activeDept(p.department_id)) {
    const k = site.length, title = `Installation site visit ${j.site_visit_no} at ${p.name}: ${k} point${k === 1 ? '' : 's'} to fix`;
    const r = sendRequest({ ...reporter, department_id: home }, { from: home, to: p.department_id, title, details: site.map(pointLine).join('\n'), urgency: 4 }, { system: true, deferEmail: true });
    keepMail(mails, r.mail);
    q.run(`UPDATE inst_visit_checks SET request_id=? WHERE id IN (SELECT value FROM json_each(?))`, Number(r.id), JSON.stringify(site.map((c) => c.id)));
    jobEvent(j.id, 'points_sent', { user: reporter, visit_id: v.id, note: `${title} (request ${r.id})` });
  }
  const clinic = q.all(`SELECT * FROM inst_visit_checks WHERE visit_id=? AND result='needs_fix' AND responsible='clinic' ORDER BY id`, v.id);
  if (clinic.length && !q.get(`SELECT 1 FROM inst_job_events WHERE job_id=? AND visit_id=? AND action='clinic_points_sent'`, j.id, v.id)) {
    keepMail(mails, instNotify(coordinatorIds(), 'inst_job', `Points for the clinic to fix: ${p.name}`, clinic.map(pointLine).join('\n'), instLink.job(j.id), reporter.id, { deferEmail: true, entity: ['inst_job', j.id] }));
    jobEvent(j.id, 'clinic_points_sent', { user: reporter, visit_id: v.id, note: `${clinic.length} point${clinic.length === 1 ? '' : 's'} for the clinic, told to the coordinator` });
  }
}

// POST /api/inst/jobs/:id/take (Eng, Over; Idem; 14.6.3): the guarded new -> checking. The first wins; the second reads who has it. Taking it
// again (the same person) is the same answer. Then every "new job" alert of the job clears (clearMajor) and the sender is told.
route('POST', '/api/inst/jobs/:id/take', (ctx) => {
  const u = ctx.user; instJobs(u);
  return idem(ctx, 'inst_job', () => {
    const j = instJob(int(ctx.params.id));
    if (j.status === 'checking' && j.taken_by === u.id) return { id: j.id, ok: true };
    if (j.status === 'checking') throw new HttpError(409, `Already being checked by ${whoName(j.taken_by)}.`);
    const t = now();
    if (!moveJob(j, 'checking', { set: { taken_by: u.id, taken_at: t } })) {
      const n = instJob(j.id);
      throw new HttpError(409, n.status === 'checking' ? `Already being checked by ${whoName(n.taken_by)}.` : 'This job changed; reload.');
    }
    clearMajor('inst_job', j.id);
    jobEvent(j.id, 'taken', { user: u });
    const mails = [], nj = instJob(j.id);
    tellSender(nj, `${u.name} is checking ${jobNo(j.id)}`, callNoteText(nj), u, mails);
    return { body: { id: j.id, ok: true }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/jobs/:id/take-over (Eng, Over): {note}. A returned job, or one whose checker is switched off or has left Installation.
route('POST', '/api/inst/jobs/:id/take-over', (ctx) => {
  const u = ctx.user; instJobs(u);
  const j = instJob(int(ctx.params.id));
  if (j.status !== 'checking' && j.status !== 'returned') throw new HttpError(409, 'Only a job being checked or returned can be taken over.');
  if (j.taken_by === u.id) return { id: j.id, ok: true };
  const was = j.taken_by ? q.get(`SELECT id, name, active, department_id FROM users WHERE id=?`, j.taken_by) : null;
  if (j.status === 'checking' && was && was.active && was.department_id === instHomeId()) throw new HttpError(409, `${was.name} is still checking this job.`);
  const note = str(ctx.body.note, 1000); if (!note) bad('Say why you take it over.');
  const mails = [];
  tx(() => {
    const t = now();
    if (!Number(q.run(`UPDATE inst_jobs SET taken_by=?, taken_at=?, updated_at=? WHERE id=? AND status=? AND taken_by IS ?`, u.id, t, t, j.id, j.status, j.taken_by).changes)) throw new HttpError(409, 'This job changed; reload.');
    jobEvent(j.id, 'taken_over', { user: u, note, detail: { from: j.taken_by, to: u.id } });
    log(u, 'inst_job_taken_over', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} from ${was ? was.name : '—'}: ${note}` });
    if (was && was.active) keepMail(mails, instNotify([was.id], 'inst_job', `${u.name} took over ${jobNo(j.id)}`, note, instLink.job(j.id), u.id, { deferEmail: true, entity: ['inst_job', j.id] }));
  });
  sendLater(mails);
  return { id: j.id, ok: true };
});

// POST /api/inst/jobs/:id/put-back (the checker, Over): {note}. checking -> new; the other engineers are alerted again (urgent).
route('POST', '/api/inst/jobs/:id/put-back', (ctx) => {
  const u = ctx.user; instJobs(u);
  const j = instJob(int(ctx.params.id));
  if (j.taken_by !== u.id && !instAdmin(u)) forbid('Only the engineer checking this job can put it back.');
  if (j.status !== 'checking') throw new HttpError(409, 'Only a job being checked can be put back.');
  const note = str(ctx.body.note, 1000);
  if (!note) bad('Say why you put it back.');
  const mails = [];
  tx(() => {
    if (!moveJob(j, 'new', { set: { taken_by: null, taken_at: null } })) throw new HttpError(409, 'This job changed; reload.');
    jobEvent(j.id, 'put_back', { user: u, note });
    clearMajor('inst_job', j.id);
    const cl = clinicById(j.clinic_id);
    keepMail(mails, instNotify(instPeople(), 'inst_job', `${jobNo(j.id)} is back to check: ${cl.name}`, note, instLink.job(j.id), u.id, { major: true, deferEmail: true, entity: ['inst_job', j.id] }));
  });
  sendLater(mails);
  return { id: j.id, ok: true };
});

// POST /api/inst/jobs/:id/asks (Idem; one rule, 14.6.2): oversight and the sending department while the job is not finished; the checker while
// checking or returned ("added during the check", nobody is told). Before an approved plan: "added later", the checker is told. After: "added
// after approval", the engineers and the approver are told. On site, the engineers add requests in the visit report (Task 11).
route('POST', '/api/inst/jobs/:id/asks', (ctx) => {
  const u = ctx.user, full = jobsAccess(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_job_ask', () => {
    const j = instJob(int(ctx.params.id)), over = instAdmin(u), rec = !full && isRec(u, j);
    if (!full && !rec) forbid();
    if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished. Use "Same problem again" for a new one.');
    const checker = isEngineer(u, 'inst_jobs') && j.taken_by === u.id && (j.status === 'checking' || j.status === 'returned');
    if (!over && !rec && !checker) forbid('Only the engineer checking this job, the coordinator or the CEO can add a request now.');
    const text = typeof ctx.body.text === 'string' ? ctx.body.text.trim() : '';
    if (!text) bad('Write what the doctor asked for.');
    if (text.length > 500) bad('A request can be at most 500 characters.');
    if (q.get(`SELECT COUNT(*) n FROM inst_job_lines WHERE job_id=? AND kind='ask'`, j.id).n >= 30) bad('A job can hold at most 30 requests.');
    const how = checker ? 'check' : j.approved_plan_id ? 'after_approval' : 'later', t = now();
    const sort = (q.get(`SELECT MAX(sort) m FROM inst_job_lines WHERE job_id=? AND kind='ask'`, j.id).m ?? -1) + 1;
    const id = Number(q.run(`INSERT INTO inst_job_lines (job_id,kind,text,added_how,sort,created_by,created_at) VALUES (?,'ask',?,?,?,?,?)`, j.id, text, how, sort, u.id, t).lastInsertRowid);
    q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
    jobEvent(j.id, 'ask_added', { user: u, note: text, detail: { line_id: id, added_how: how } });
    const mails = [], link = instLink.job(j.id), entity = ['inst_job', j.id];
    if (how === 'later' && j.taken_by) keepMail(mails, instNotify([j.taken_by], 'inst_job', `Request added: ${jobNo(j.id)}`, text, link, u.id, { deferEmail: true, entity }));
    if (how === 'after_approval') {
      const approver = (q.get(`SELECT decided_by FROM inst_plans WHERE id=?`, j.approved_plan_id) || {}).decided_by;
      keepMail(mails, instNotify([...instPeople(), approver], 'inst_job', `Request added after approval: ${jobNo(j.id)}`, text, link, u.id, { deferEmail: true, entity }));
    }
    return { body: { id, ok: true, added_how: how }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/jobs/:id/messages (Eng, Over, Rec; Idem): {kind, body 1-2000, audience, photo_ids 0-4}. Installation and oversight write
// internal messages by default; "for the caller" (sender) reaches the department that sent the call, which reads and writes only those.
// A question tells the coordinator (and, for the caller, the caller's department heads); an answer tells whoever asked.
route('POST', '/api/inst/jobs/:id/messages', (ctx) => {
  const u = ctx.user, full = jobsAccess(u);
  if (!full && !isRec(u)) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_job_msg', () => {
    const j = instJob(int(ctx.params.id)), b = ctx.body || {};
    if (!full && !canSeeCall(u, j)) forbid();
    const kind = b.kind === undefined || b.kind === null || b.kind === '' ? (full ? 'note' : 'answer') : b.kind;
    if (!MSG_KINDS.includes(kind)) bad('Choose a question, an answer or a note.');
    const audience = b.audience === undefined || b.audience === null || b.audience === '' ? (full ? 'internal' : 'sender') : b.audience;
    if (audience !== 'internal' && audience !== 'sender') bad('Choose who the message is for.');
    if (!full && (audience !== 'sender' || kind === 'note')) forbid('Reception writes only the questions and answers for the caller.');
    if (full && audience === 'sender' && j.from_department_id == null) bad('This job was not sent by another department.');
    const body = typeof b.body === 'string' ? b.body.trim() : '';
    if (!body) bad('Write the message.');
    if (body.length > 2000) bad('A message can be at most 2000 characters.');
    photoIdsAtMost(b.photo_ids, 4);
    const t = now();
    const id = Number(q.run(`INSERT INTO inst_job_msgs (job_id,author_id,kind,audience,body,client_created_at,created_at) VALUES (?,?,?,?,?,?,?)`, j.id, u.id, kind, audience, body, str(b.client_created_at, 40) || null, t).lastInsertRowid);
    INST_PHOTOS.attach(b.photo_ids, u.id, j.clinic_id, 'msg', id);
    q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
    const mails = [], entity = ['inst_job', j.id], opts = { deferEmail: true, entity };
    // Review C1 (C11): an internal message reaches only people who read the whole job (canSeeJobFull), never the caller's department.
    const fullOnly = (ids) => ids.filter((x) => { const p = x == null ? null : q.get(`SELECT * FROM users WHERE id=?`, x); return !!p && canSeeJobFull(p, j); });
    if (kind === 'question') {
      // the coordinator, and (review M1) the engineers working on the job: its checker; Task 11 adds the engineers booked on its visits here
      const inside = fullOnly([...coordinatorIds(), ...jobWorkers(j)]);
      keepMail(mails, instNotify(inside, 'inst_job', `Question on ${jobNo(j.id)}`, body, instLink.job(j.id), u.id, opts));
      if (audience === 'sender' && j.from_department_id != null) keepMail(mails, instNotify(deptHeads(j.from_department_id), 'inst_job', `Question on ${jobNo(j.id)}`, body, instLink.call(j.from_department_id, j.id), u.id, opts));
    } else if (kind === 'answer') {
      // the answer goes to whoever asked the last question of the same audience; an internal answer only to someone who reads the whole job
      const asked = q.get(`SELECT author_id FROM inst_job_msgs WHERE job_id=? AND kind='question' AND id<? AND audience=? ORDER BY id DESC LIMIT 1`, j.id, id, audience);
      const who = asked ? q.get(`SELECT * FROM users WHERE id=?`, asked.author_id) : null;
      if (who && (audience === 'sender' || canSeeJobFull(who, j))) keepMail(mails, instNotify([who.id], 'inst_job', `Answer on ${jobNo(j.id)}`, body, linkFor(who, j), u.id, opts));
    }
    return { body: { id, ok: true }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/jobs/:id/decline (Over): {reason, sender_note?}. Only from New ("not our job"). The caller sees only sender_note.
route('POST', '/api/inst/jobs/:id/decline', (ctx) => {
  const u = ctx.user; if (!instAdmin(u)) { if (jobsAccess(u)) forbid(ONLY_OVER); forbid(INST_NO_TOOL); }
  const j = instJob(int(ctx.params.id)), b = ctx.body || {};
  if (!(JOB_MOVES[j.status] || []).includes('declined') || j.status !== 'new') throw new HttpError(409, `This job cannot move from ${JOB_BASE[j.status] || j.status} to Declined.`);
  const reason = str(b.reason, 1000); if (!reason) bad('Say why the job is declined.');
  const note = str(b.sender_note, 500), mails = [];
  tx(() => {
    if (!moveJob(j, 'declined', { set: { cancel_reason: reason, sender_note: note, cancelled_by: u.id, cancelled_at: now() } })) throw new HttpError(409, 'This job changed; reload.');
    clearMajor('inst_job', j.id);
    jobEvent(j.id, 'declined', { user: u, note: reason });
    log(u, 'inst_job_declined', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)}: ${reason}` });
    tellSender(instJob(j.id), `Call declined: ${jobNo(j.id)}`, note, u, mails);
  });
  sendLater(mails);
  return { id: j.id, ok: true };
});

// POST /api/inst/jobs/:id/cancel (Over; Rec for its department's call while New): {reason, sender_note?}. Booked visits that have not started
// are cancelled with it; every urgent alert of the job (its plans, bookings, visits and lines too) clears.
route('POST', '/api/inst/jobs/:id/cancel', (ctx) => {
  const u = ctx.user, over = instAdmin(u);
  if (!over && !isRec(u)) { if (jobsAccess(u)) forbid(ONLY_OVER); forbid(INST_NO_TOOL); }
  const j = instJob(int(ctx.params.id)), b = ctx.body || {};
  if (!over) {
    if (!isRec(u, j)) forbid();
    if (j.status !== 'new') throw new HttpError(409, 'Only a call that is still New can be cancelled here. Ask the coordinator.');
  }
  if (!(JOB_MOVES[j.status] || []).includes('cancelled')) throw new HttpError(409, `This job cannot move from ${JOB_BASE[j.status] || j.status} to Cancelled.`);
  const reason = str(b.reason, 1000); if (!reason) bad('Say why the job is cancelled.');
  const note = str(b.sender_note, 500), mails = [];
  tx(() => {
    const t = now();
    if (!moveJob(j, 'cancelled', { set: { cancel_reason: reason, sender_note: note || j.sender_note, cancelled_by: u.id, cancelled_at: t } })) throw new HttpError(409, 'This job changed; reload.');
    q.run(`UPDATE inst_visits SET status='cancelled', cancel_reason=?, updated_at=? WHERE job_id=? AND status='booked' AND started_at IS NULL AND reported_at IS NULL`, `Job cancelled: ${reason}`, t, j.id);
    clearMajor('inst_job', j.id);
    // Task 10 review M5: a plan still waiting for approval ends with the job (withdrawn, "Job cancelled"); its alerts clear just below
    q.run(`UPDATE inst_plans SET status='withdrawn', decided_at=?, decision_note='Job cancelled' WHERE job_id=? AND status='sent'`, t, j.id);
    for (const p of q.all(`SELECT id FROM inst_plans WHERE job_id=?`, j.id)) { clearMajor('inst_plan', p.id); clearMajor('inst_book', p.id); }
    for (const v of q.all(`SELECT id FROM inst_visits WHERE job_id=?`, j.id)) clearMajor('inst_visit', v.id);
    for (const l of q.all(`SELECT id FROM inst_job_lines WHERE job_id=?`, j.id)) clearMajor('inst_line', l.id);
    jobEvent(j.id, 'cancelled', { user: u, note: reason });
    log(u, 'inst_job_cancelled', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)}: ${reason}` });
    const nj = instJob(j.id), cl = clinicById(j.clinic_id);
    if (j.taken_by && j.taken_by !== u.id) keepMail(mails, instNotify([j.taken_by], 'inst_job', `${jobNo(j.id)} was cancelled: ${cl.name}`, reason, instLink.job(j.id), u.id, { deferEmail: true, entity: ['inst_job', j.id] }));
    tellSender(nj, `Call cancelled: ${jobNo(j.id)}`, note, u, mails);
    // Review M4 (ruling): Reception cancelled its own call. Its "Service call from …" note to the coordinator is no longer news (marked read;
    // clearMajor above covers it were it urgent), and the coordinator gets a normal note instead.
    if (!over && j.from_department_id != null) {
      q.run(`UPDATE notifications SET read=1, read_at=COALESCE(read_at, ?) WHERE read=0 AND entity_type='inst_job' AND entity_id=? AND title=?`, t, j.id, intakeNoteTitle(j.from_department_id, j.id, cl.name));
      keepMail(mails, instNotify(coordinatorIds(), 'inst_job', `Call cancelled by ${deptName(j.from_department_id)}: ${jobNo(j.id)} ${cl.name}`, reason, instLink.job(j.id), u.id, { deferEmail: true, entity: ['inst_job', j.id] }));
    }
  });
  sendLater(mails);
  return { id: j.id, ok: true };
});

// POST /api/inst/jobs/:id/again (Eng, Over; Idem): "Same problem again" on a finished job: a new job with follow_up_of, the same clinic and
// devices, and an empty request list to fill. Made by an engineer it is his to check (R-8); by oversight it is New for every engineer.
route('POST', '/api/inst/jobs/:id/again', (ctx) => {
  const u = ctx.user; instJobs(u);
  return idem(ctx, 'inst_job', () => {
    const old = instJob(int(ctx.params.id));
    if (!JOB_FINAL.includes(old.status)) throw new HttpError(409, 'This job is still open. Add the request to it instead.');
    const cl = clinicForWrite(old.clinic_id), eng = isEngineer(u, 'inst_jobs'), t = now(), kind = old.kind === 'site_visit' ? 'repair' : old.kind;
    const devs = q.all(`SELECT jd.device_id FROM inst_job_devices jd JOIN inst_devices d ON d.id=jd.device_id WHERE jd.job_id=? AND jd.removed_at IS NULL AND d.voided_at IS NULL
      AND d.merged_into IS NULL AND d.clinic_id=? ORDER BY jd.device_id`, old.id, cl.id).map((r) => r.device_id);
    const projectId = old.project_id && q.get(`SELECT 1 FROM inst_project_links WHERE project_id=? AND clinic_id=?`, old.project_id, cl.id) ? old.project_id : null;
    const id = insertJob(u, { kind, origin: 'follow_up', clinic_id: cl.id, project_id: projectId, follow_up_of: old.id, title: `${JOB_KINDS[kind]} — ${cl.name}`, urgency: old.urgency,
      caller_name: old.caller_name, caller_phone: old.caller_phone, best_time: old.best_time, created_by: u.id, status: eng ? 'checking' : 'new', ...(eng ? { taken_by: u.id, taken_at: t } : {}) }, devs, []);
    jobEvent(id, 'created', { user: u, note: `Same problem again as ${jobNo(old.id)}` });
    jobEvent(old.id, 'followed_up', { user: u, note: `Same problem again: ${jobNo(id)}` });
    log(u, 'inst_job_created', { entity_type: 'inst_job', entity_id: id, department_id: instHomeId(), detail: `${jobNo(id)} same problem again as ${jobNo(old.id)}` });
    const mails = [];
    tellNewJob(u, { id, urgency: old.urgency }, cl, `Same problem again as ${jobNo(old.id)}`, mails, { engineer: eng, rec: false });
    return { body: { id, no: jobNo(id), status: eng ? 'checking' : 'new' }, after: () => sendLater(mails) };
  });
});

// ---- Plans (Task 10; spec 4.4 inst_job_lines and inst_plans, 4.8 …/plans, …/withdraw, …/decide, PATCH /api/inst/job-lines/:id, …/order-request,
// 5.3, 5.4, 6.4, 6.5, 9.2 plan rows, 11.3 1.2 change 3, 12.4 risk 1, 14.6.4, 14.6.5, Appendix A). A version is immutable once sent: sending writes
// its own row and snapshots only. Its lines and answers (and, once a plan is approved, its devices) reach the live list (inst_job_lines,
// inst_job_devices) only inside the transaction that approves it; returning, declining, withdrawing or superseding a version writes nothing
// there (review R12). The owner's answer (2.3): the coordinator OR the CEO approves, whoever acts first; one guarded UPDATE … WHERE
// status='sent' decides, so of two deciders at once exactly one counts and the other reads who did. Nobody decides a plan they wrote.
const UNITS = Object.freeze(['piece', 'm', 'm2', 'm3', 'kg', 't', 'bag', 'box', 'roll', 'l', 'set', 'sheet', 'length', 'other']); // Site's list (R-1)
const PLAN_OUTCOMES = Object.freeze({ fully_working: 'Fully working', temporary: 'Working with a temporary fix until a part arrives', assessment: 'Assessment only',
  to_agent: 'Handed to the agent', installed: 'Installed and working', checked: 'Checked', other: 'Other' });
const PLAN_COVER = Object.freeze({ agent_warranty_agent: "Agent's warranty — agent does it", agent_warranty_us: "Agent's warranty — we do it with the agent's OK",
  mkroots_warranty: 'MK Roots warranty', contract: 'Service contract', chargeable: 'Chargeable', goodwill: 'Goodwill', unknown: 'Not known yet' });
const PLAN_ANSWERS = Object.freeze({ will_do: 'Will do on this visit', cannot: "Can't do", later: 'Later' });
const PLAN_WORD = { sent: 'Waiting for approval', approved: 'Approved', returned: 'Returned', declined: 'Declined', withdrawn: 'Withdrawn', superseded: 'Replaced by a newer version' };
const LINE_NOUN = { tool: ['tool', 'tools'], part: ['part', 'parts'], paper: ['paper', 'papers'] };
const PART_SOURCES = { stock: 'Our stock', to_order: 'To order', agent: 'From the agent', clinic: 'The doctor provides' };
const PAPER_SOURCES = { have: 'We have it', office: 'Office to prepare' };
// what a line's state may be (4.4), and what PATCH may set (logistics only: anything that changes what was approved is a new version)
const LINE_STATES = Object.freeze({ tool: ['needed', 'packed', 'not_needed'], part: ['needed', 'to_order', 'ordered', 'in_hand', 'unavailable', 'used', 'not_needed'], paper: ['have', 'to_prepare', 'ready', 'not_needed'] });
const LINE_LOGISTICS = Object.freeze({ tool: ['needed', 'packed'], part: ['needed', 'to_order', 'ordered', 'in_hand', 'unavailable'], paper: ['have', 'to_prepare', 'ready'] });
const STATE_WORD = { needed: 'Needed', packed: 'Packed', to_order: 'To order', ordered: 'Ordered', in_hand: 'In hand', unavailable: 'Not available', used: 'Used', not_needed: 'Not needed',
  have: 'We have it', to_prepare: 'Office to prepare', ready: 'Ready' };
const firstLineState = (kind, source) => (kind === 'tool' ? 'needed' : kind === 'paper' ? (source === 'office' ? 'to_prepare' : 'have') : source === 'to_order' ? 'to_order' : 'needed');
const QTY_RULE = 'Quantities are above 0, at most 10,000,000, with up to 3 decimals.';
const ANSWER_ALL = 'Answer every request of the doctor.';
const PLAN_CHANGED = 'The plan changed — reload.';
// Appendix A: the one seam to purchasing. The department of inst_order_department while it is active and has Requests; null means "not set"
// (Task 3 carry: a missing or hidden department in a setting counts as not set).
const instOrderDept = () => { const id = Number(instSetting('inst_order_department')); return Number.isInteger(id) && id > 0 && activeDept(id) && deptMods(id).includes('requests') ? id : null; };
// "09:05 PM": the app's 12-hour clock (format.js fmtTime), in the server's local time, Western digits
const clock12 = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const h = d.getHours(), two = (n) => String(n).padStart(2, '0'); return `${two(((h + 11) % 12) + 1)}:${two(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`; };
// "10:42 AM" today, "20/10/2026 10:42 AM" on another day
const whenAt = (iso) => (iso ? (localDay(new Date(iso)) === localDay() ? clock12(iso) : `${fmtDmy(localDay(new Date(iso)))} ${clock12(iso)}`) : '');
const ROLE_WORD = { admin: 'coordinator', ceo: 'CEO' };
const userRow = (id) => (id ? q.get(`SELECT id, name, role, active, department_id, email FROM users WHERE id=?`, id) || null : null);
const parseList = (s) => { try { const v = JSON.parse(s || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const planOf = (id) => (id ? q.get(`SELECT * FROM inst_plans WHERE id=?`, id) : null);
// one quantity of the plan form: > 0, at most 1e7, at most 3 decimals (Arabic-Indic digits read as Western)
function planQty(v) {
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : typeof v === 'string' ? westernDigits(v).trim() : '';
  if (!/^\d+(\.\d+)?$/.test(s)) bad(QTY_RULE);
  const n = Number(s);
  if (!(n > 0) || n > 1e7 || (s.split('.')[1] || '').length > 3) bad(QTY_RULE);
  return n;
}
const planTime = (v) => { if (v === undefined || v === null || v === '') return null; const s = typeof v === 'string' ? westernDigits(v).trim() : ''; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) bad('Times are like 10:00.'); return s; };
// The engineers who should go: 1-6 active people of Installation
function readPeople(v) {
  if (!Array.isArray(v) || !v.length) bad('Choose who should go.');
  if (v.length > 6) bad('Choose at most 6 engineers.');
  const ids = [...new Set(v.map(int))], home = instHomeId();
  for (const id of ids) if (!id || !q.get(`SELECT 1 FROM users WHERE id=? AND active=1 AND department_id=?`, id, home)) bad('Choose engineers of Installation.');
  return ids;
}
// The tools, parts and papers of a version (4.4). line_id: the live line it continues (a change), or none for a new line.
function readLines(v, j, deviceIds) {
  if (v === undefined || v === null) v = [];
  if (!Array.isArray(v) || v.length > 60) bad('Add at most 60 tools, parts and papers.');
  const seen = new Set();
  return v.map((l) => {
    if (!l || typeof l !== 'object' || !Object.hasOwn(LINE_NOUN, l.kind)) bad('Choose tools, parts or papers.');
    const text = str(l.text, 200); if (!text) bad('Name every tool, part and paper.');
    let lineId = null;
    if (l.line_id !== undefined && l.line_id !== null && l.line_id !== '') {
      lineId = int(l.line_id);
      const cur = lineId && q.get(`SELECT kind FROM inst_job_lines WHERE id=? AND job_id=? AND kind IN ('tool','part','paper')`, lineId, j.id);
      if (!cur || cur.kind !== l.kind || seen.has(lineId)) bad('A line of this plan is not on this job. Reload.');
      seen.add(lineId);
    }
    const out = { line_id: lineId, kind: l.kind, text, qty: null, unit: null, part_no: '', device_id: null, source: '' };
    if (l.kind !== 'paper') out.qty = planQty(l.qty);
    if (l.kind === 'tool' && l.unit !== undefined && l.unit !== null && l.unit !== '') { if (!UNITS.includes(l.unit)) bad('Choose a unit from the list.'); out.unit = l.unit; }
    if (l.kind === 'part') {
      out.unit = l.unit === undefined || l.unit === null || l.unit === '' ? 'piece' : l.unit;
      if (!UNITS.includes(out.unit)) bad('Choose a unit from the list.');
      if (!Object.hasOwn(PART_SOURCES, l.source)) bad('Choose where each part comes from.');
      out.source = l.source; out.part_no = westernDigits(str(l.part_no, 80));
      if (l.device_id !== undefined && l.device_id !== null && l.device_id !== '') { const dv = int(l.device_id); if (!deviceIds.includes(dv)) bad('A part can only be for a device of this plan.'); out.device_id = dv; }
    }
    if (l.kind === 'paper') { if (!Object.hasOwn(PAPER_SOURCES, l.source)) bad('Choose "we have it" or "office to prepare" for each paper.'); out.source = l.source; }
    return out;
  });
}
// An answer to every request of the doctor on the job: Will do, Can't do (why) or Later (why)
function readAnswers(v, j) {
  const asks = q.all(`SELECT id, text FROM inst_job_lines WHERE job_id=? AND kind='ask' ORDER BY sort, id`, j.id), by = new Map();
  for (const a of Array.isArray(v) ? v : []) {
    const id = a && typeof a === 'object' ? int(a.id) : null;
    if (!id || !asks.some((x) => x.id === id) || by.has(id)) bad(ANSWER_ALL);
    by.set(id, a);
  }
  return asks.map((ask) => {
    const a = by.get(ask.id);
    if (!a || !Object.hasOwn(PLAN_ANSWERS, a.plan_answer)) bad(ANSWER_ALL);
    const note = str(a.plan_note, 500);
    if (a.plan_answer !== 'will_do' && !note) bad('Say why for each request that cannot be done now.');
    return { id: ask.id, text: ask.text, plan_answer: a.plan_answer, plan_note: note };
  });
}
// The outcomes a job's plan may name (4.4): a check site visit only Checked, an install job or install site visit only Installed
function outcomesFor(j) {
  if (j.kind === 'site_visit') return [j.site_mode === 'install' ? 'installed' : 'checked'];
  if (j.kind === 'install') return ['installed'];
  return ['fully_working', 'temporary', 'assessment', 'to_agent', 'other'];
}
// The plan form's body, checked (5.3, 4.8): the columns of the version, and its devices, lines and answers
function readPlan(b, j, first) {
  const found = str(b.found, 2000), cause = str(b.cause, 2000), fix = str(b.fix, 2000);
  if (!found && !fix) bad('Write what you found and the fix.');
  if (!outcomesFor(j).includes(b.outcome)) bad('Choose the expected outcome from the list.');
  const cover = b.cover === undefined || b.cover === null || b.cover === '' ? 'unknown' : b.cover;
  if (!Object.hasOwn(PLAN_COVER, cover)) bad('Choose who pays from the list.');
  const noVisit = flag(b.no_visit);
  if (noVisit && !first) bad('"Solved by phone" is for a first plan only.');
  const visits = b.visits_needed === undefined || b.visits_needed === null || b.visits_needed === '' ? 1 : Number(westernDigits(String(b.visits_needed)));
  if (!Number.isInteger(visits) || visits < 1 || visits > 5) bad('The number of visits is 1 to 5.');
  const row = { found, cause, fix, outcome: b.outcome, outcome_note: str(b.outcome_note, 1000), cover, price_note: str(b.price_note, 500),
    price_agreed: b.price_agreed === undefined || b.price_agreed === null || b.price_agreed === '' ? null : flag(b.price_agreed), no_visit: noVisit,
    visit_date: null, time_from: null, time_to: null, duration_hours: null, visits_needed: noVisit ? 1 : visits, fix_by: optDate(b.fix_by, 'Fully working by'),
    people: '[]', note_to_approver: str(b.note_to_approver, 2000) };
  if (!noVisit) {
    row.visit_date = optDate(b.visit_date, 'Visit date');
    if (row.visit_date && row.visit_date < localDay()) bad('The visit date is in the past.');
    row.time_from = planTime(b.time_from); row.time_to = planTime(b.time_to);
    if (row.time_from && row.time_to && row.time_to <= row.time_from) bad('The visit ends before it starts.');
    if (b.duration_hours !== undefined && b.duration_hours !== null && b.duration_hours !== '') {
      const h = Number(westernDigits(String(b.duration_hours)));
      if (!(h > 0) || h > 24 || Math.round(h * 100) / 100 !== h) bad('Expected hours on site are above 0 and at most 24.');
      row.duration_hours = h;
    }
    row.people = JSON.stringify(readPeople(b.people));
  }
  return row;
}
// The devices on the job, as a sorted list of ids
const liveDeviceIds = (jobId) => q.all(`SELECT device_id FROM inst_job_devices WHERE job_id=? AND removed_at IS NULL ORDER BY device_id`, jobId).map((r) => r.device_id);
const installJobOf = (j) => j.kind === 'install' || (j.kind === 'site_visit' && j.site_mode === 'install');
// Make the job's live devices exactly `ids` (rows are never deleted: removed_at; a device back on the job gets its row again). A device going onto
// an installation job is checked against every other open installation job (4.4).
function setJobDevices(j, ids, u, t, why) {
  const live = liveDeviceIds(j.id), want = new Set(ids);
  for (const id of ids) {
    if (live.includes(id)) continue;
    if (installJobOf(j)) assertNoInstallJob([id]);
    if (q.get(`SELECT 1 FROM inst_job_devices WHERE job_id=? AND device_id=?`, j.id, id)) q.run(`UPDATE inst_job_devices SET removed_at=NULL, removed_by=NULL, added_by=?, added_at=? WHERE job_id=? AND device_id=?`, u.id, t, j.id, id);
    else q.run(`INSERT INTO inst_job_devices (job_id,device_id,added_by,added_at) VALUES (?,?,?,?)`, j.id, id, u.id, t);
    jobEvent(j.id, 'device_added', { user: u, note: `${deviceNo(id)}${why ? ' · ' + why : ''}` });
  }
  for (const id of live) {
    if (want.has(id)) continue;
    q.run(`UPDATE inst_job_devices SET removed_at=?, removed_by=? WHERE job_id=? AND device_id=? AND removed_at IS NULL`, t, u.id, j.id, id);
    jobEvent(j.id, 'device_removed', { user: u, note: `${deviceNo(id)}${why ? ' · ' + why : ''}` });
  }
}
// warrantySnapshot(deviceIds): Roots' own reading of each device's warranty (7.2) when a plan is sent: the warranty that gives the device its word.
function warrantySnapshot(deviceIds) {
  const today = localDay(), alertDays = alertDaysNow(), ws = warrantiesOf(deviceIds);
  return deviceIds.map((id) => {
    const dv = deviceById(id) || {}, list = ws.get(id) || [], w = pickWarranty(list, today), word = deviceWarrantyWord(list, today, alertDays, notCheckedOf(dv));
    return { device_id: id, warranty_id: w ? w.id : null, word: word.word, tone: word.tone };
  });
}
// Two readings are the same state when the same warranty gives the same colour and kind of word (a countdown "Ends in 12 days" → "11 days" is not
// a change; "In warranty" → "Ends in 10 days", another warranty, or a start removed is)
const warrantyKey = (s) => `${s.warranty_id ?? ''}|${s.tone}|${(/^(Start date missing|Not activated|No warranty recorded|Ended|Ends|In warranty|Voided)/.exec(s.word) || [''])[0]}`;
function warrantyChanges(p) {
  const was = new Map(parseList(p.warranty_snapshot).map((s) => [s.device_id, s])), out = [];
  for (const s of warrantySnapshot(parseList(p.devices_snapshot))) {
    const o = was.get(s.device_id);
    if (!o) { out.push(`${deviceNo(s.device_id)}: ${s.word}`); continue; }
    if (warrantyKey(o) !== warrantyKey(s)) out.push(`${deviceNo(s.device_id)}: ${o.word} → ${s.word}`);
  }
  return out;
}
const W_FIELD_WORD = { kind: 'Kind', provider: 'Provider', basis: 'Counts from', start_date: 'Start', months: 'Months', end_date: 'End', scope: 'Covers', terms: 'Terms',
  agent_only: 'Agent only', needs_activation: 'Needs activation', activated_on: 'Activated on', reference: 'Reference' };
const wValue = (f, v) => (v === null || v === undefined || v === '' ? '—' : f === 'agent_only' || f === 'needs_activation' ? (Number(v) ? 'Yes' : 'No') : /_date$|^activated_on$/.test(f) ? fmtDmy(v) || String(v) : String(v));
// Warranty details edited since the device's last approved plan (or since it was added): the warranty_changed lines of its history (14.6.5 step 4)
function warrantyEdits(p) {
  const out = [], today = localDay();
  for (const id of parseList(p.devices_snapshot)) {
    const dv = deviceById(id); if (!dv) continue;
    const last = q.get(`SELECT MAX(decided_at) at FROM inst_plans WHERE status='approved' AND decided_at IS NOT NULL AND id<>? AND EXISTS (SELECT 1 FROM json_each(devices_snapshot) WHERE value=?)`, p.id, id).at || dv.created_at;
    for (const e of q.all(`SELECT e.*, u.name AS by_name FROM inst_device_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.device_id=? AND e.action='warranty_changed' AND e.created_at>? ORDER BY e.created_at, e.id`, id, last)) {
      let detail = {}; try { detail = JSON.parse(e.detail || '{}') || {}; } catch { /* a line with no details */ }
      const fields = Object.keys(detail).filter((f) => Object.hasOwn(W_FIELD_WORD, f) && detail[f] && typeof detail[f] === 'object');
      const what = fields.length ? fields.map((f) => `${W_FIELD_WORD[f]} ${wValue(f, detail[f].old)} → ${wValue(f, detail[f].new)}`).join('; ') : e.note;
      const days = daysBetween(localDay(new Date(e.created_at)), today);
      out.push({ device_id: id, at: e.created_at, by: e.by_name || 'Roots',
        text: `${deviceNo(id)}: Warranty edited ${days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`} by ${e.by_name || 'Roots'}: ${what}` });
    }
  }
  return out;
}
// The devices with an active agent-only manufacturer warranty that MK Roots would open (Who pays is not "Agent's warranty — agent does it")
function agentOnlyDevices(p) {
  if (p.cover === 'agent_warranty_agent') return [];
  const ids = parseList(p.devices_snapshot); if (!ids.length) return [];
  return q.all(`SELECT DISTINCT device_id FROM inst_warranties WHERE status='active' AND kind='manufacturer' AND agent_only=1 AND device_id IN (SELECT value FROM json_each(?)) ORDER BY device_id`, JSON.stringify(ids))
    .map((r) => deviceNo(r.device_id));
}
// The devices check (14.6.5 step 2): no device was added to or taken off the job after the version was sent, and a first plan's devices are the
// job's devices (a change brings its own list, applied when it is approved)
function devicesChanged(p, j) {
  if (q.get(`SELECT 1 FROM inst_job_devices WHERE job_id=? AND (added_at>? OR removed_at>?) LIMIT 1`, j.id, p.created_at, p.created_at)) return true;
  if (j.approved_plan_id) return false;
  return JSON.stringify(liveDeviceIds(j.id)) !== JSON.stringify([...parseList(p.devices_snapshot)].sort((a, b) => a - b));
}
const planChecks = (p, j) => ({ devices_changed: devicesChanged(p, j), warranty_changes: warrantyChanges(p), warranty_edits: warrantyEdits(p), agent_only: agentOnlyDevices(p) });
// The version a plan is read against: the approved plan before it, else the version just before it
function planBase(p) {
  return q.get(`SELECT * FROM inst_plans WHERE job_id=? AND version<? AND status='approved' ORDER BY version DESC LIMIT 1`, p.job_id, p.version)
    || q.get(`SELECT * FROM inst_plans WHERE job_id=? AND version<? ORDER BY version DESC LIMIT 1`, p.job_id, p.version) || null;
}
const peopleNames = (ids) => ids.map((id) => firstName(whoName(id))).filter(Boolean);
const whenWord = (p) => (p.no_visit ? 'solved by phone' : p.visit_date ? `${visitWhen(p.visit_date)}${p.time_from ? ' ' + p.time_from + (p.time_to ? '–' + p.time_to : '') : ''}` : 'when the parts arrive');
// planDiff(prev, next): what changed from one version to the next, in words ("Added: 1 part", "Removed: 1 tool", "Quantity up: Door seal 1 → 2")
function planDiff(prev, next) {
  if (!prev) return [];
  const out = [], pDev = parseList(prev.devices_snapshot), nDev = parseList(next.devices_snapshot);
  for (const id of nDev) if (!pDev.includes(id)) out.push(`Device added: ${deviceNo(id)}`);
  for (const id of pDev) if (!nDev.includes(id)) out.push(`Device removed: ${deviceNo(id)}`);
  const key = (l) => `${l.kind}|${String(l.text || '').trim().toLowerCase()}`, pl = parseList(prev.lines_snapshot), nl = parseList(next.lines_snapshot);
  const pm = new Map(pl.map((l) => [key(l), l])), nm = new Map(nl.map((l) => [key(l), l]));
  const count = (list) => ['tool', 'part', 'paper'].map((k) => [k, list.filter((l) => l.kind === k).length]).filter(([, n]) => n).map(([k, n]) => `${n} ${LINE_NOUN[k][n === 1 ? 0 : 1]}`).join(', ');
  const added = nl.filter((l) => !pm.has(key(l))), removed = pl.filter((l) => !nm.has(key(l)));
  if (added.length) out.push(`Added: ${count(added)}`);
  if (removed.length) out.push(`Removed: ${count(removed)}`);
  for (const l of nl) { const o = pm.get(key(l)); if (o && o.qty != null && l.qty != null && o.qty !== l.qty) out.push(`Quantity ${l.qty > o.qty ? 'up' : 'down'}: ${l.text} ${o.qty} → ${l.qty}`); }
  if (prev.cover !== next.cover) out.push(`Who pays: ${PLAN_COVER[prev.cover] || prev.cover} → ${PLAN_COVER[next.cover] || next.cover}`);
  if (prev.outcome !== next.outcome) out.push(`Expected outcome: ${PLAN_OUTCOMES[prev.outcome] || prev.outcome} → ${PLAN_OUTCOMES[next.outcome] || next.outcome}`);
  if (whenWord(prev) !== whenWord(next)) out.push(`Visit: ${whenWord(prev)} → ${whenWord(next)}`);
  if (prev.visits_needed !== next.visits_needed) out.push(`Visits: ${prev.visits_needed} → ${next.visits_needed}`);
  if ((prev.fix_by || null) !== (next.fix_by || null)) out.push(`Fully working by: ${fmtDmy(prev.fix_by) || '—'} → ${fmtDmy(next.fix_by) || '—'}`);
  const pp = peopleNames(parseList(prev.people)).join(' + '), np = peopleNames(parseList(next.people)).join(' + ');
  if (pp !== np) out.push(`Who goes: ${pp || '—'} → ${np || '—'}`);
  const pa = new Map(parseList(prev.asks_snapshot).map((a) => [a.id, a]));
  for (const a of parseList(next.asks_snapshot)) {
    const o = pa.get(a.id);
    if (!o) out.push(`New request answered: “${a.text}” ${PLAN_ANSWERS[a.plan_answer]}`);
    else if (o.plan_answer !== a.plan_answer) out.push(`Answer: “${a.text}” ${PLAN_ANSWERS[o.plan_answer]} → ${PLAN_ANSWERS[a.plan_answer]}`);
  }
  return out;
}
// "Approved by Mohamed (coordinator) · 10:42 AM", or the shortcut's note (5.2 item 6)
function approvalLine(p) {
  if (p.approval_mode === 'not_needed') return p.decision_note;
  if (!p.decided_by) return '';
  const who = userRow(p.decided_by) || {};
  return `${PLAN_WORD[p.status] || p.status} by ${who.name || ''}${ROLE_WORD[who.role] ? ` (${ROLE_WORD[who.role]})` : ''} · ${whenAt(p.decided_at)}`;
}
// One version as the job page shows it
function planOut(p) {
  const author = userRow(p.author_id) || {};
  return { id: p.id, version: p.version, status: p.status, status_word: PLAN_WORD[p.status] || p.status, author_id: p.author_id, author_name: author.name || '', created_at: p.created_at,
    decided_by_name: whoName(p.decided_by), decided_at: p.decided_at, decision_note: p.decision_note, approval_mode: p.approval_mode, approval_line: approvalLine(p),
    found: p.found, cause: p.cause, fix: p.fix, outcome: p.outcome, outcome_word: PLAN_OUTCOMES[p.outcome] || p.outcome, outcome_note: p.outcome_note, cover: p.cover,
    cover_word: PLAN_COVER[p.cover] || p.cover, price_note: p.price_note, price_agreed: p.price_agreed, no_visit: !!p.no_visit, visit_date: p.visit_date, time_from: p.time_from,
    time_to: p.time_to, duration_hours: p.duration_hours, visits_needed: p.visits_needed, fix_by: p.fix_by, when_word: whenWord(p),
    people: parseList(p.people).map((id) => ({ id, name: whoName(id) })), note_to_approver: p.note_to_approver, devices: parseList(p.devices_snapshot),
    lines: parseList(p.lines_snapshot), asks: parseList(p.asks_snapshot), warranty: parseList(p.warranty_snapshot), changes: planDiff(planBase(p), p) };
}
// The state each part of a version would have: its live line's, or a new line's first state
function versionParts(p) {
  const live = new Map(q.all(`SELECT id, state FROM inst_job_lines WHERE job_id=?`, p.job_id).map((l) => [l.id, l.state]));
  return parseList(p.lines_snapshot).map((l) => ({ ...l, state: l.line_id && live.has(l.line_id) && live.get(l.line_id) !== 'not_needed' ? live.get(l.line_id) : firstLineState(l.kind, l.source) }));
}
// The approval card (5.4): everything an approver needs in one scroll, the three ticks, and whether there is anything to approve
function planCard(u, j, p) {
  const today = localDay(), cats = instCategories(), alertDays = alertDaysNow(), c = clinicById(j.clinic_id) || {};
  const devIds = parseList(p.devices_snapshot), ws = warrantiesOf(devIds);
  const devices = devIds.map((id) => deviceById(id)).filter(Boolean).map((dv) => { const w = ws.get(dv.id) || []; return { ...deviceCard(dv, w, cats, today, alertDays), agent_only: w.some((x) => x.agent_only && x.kind === 'manufacturer') }; });
  const lines = versionParts(p), parts = lines.filter((l) => l.kind === 'part'), papers = lines.filter((l) => l.kind === 'paper');
  const waitingParts = parts.filter((l) => ['to_order', 'ordered', 'unavailable'].includes(l.state));
  const inHand = parts.filter((l) => l.state === 'in_hand' || l.state === 'used').length;
  const office = papers.filter((l) => l.source === 'office' && l.state !== 'ready').length;
  const people = peopleNames(parseList(p.people));
  const when = p.no_visit ? 'Solved by phone — no visit' : `${p.visit_date ? visitWhen(p.visit_date) : 'When the parts arrive'}${p.time_from ? ' ' + p.time_from + (p.time_to ? '–' + p.time_to : '') : ''}${p.duration_hours ? ` (${p.duration_hours} h)` : ''}${people.length ? ' · ' + people.join(' + ') : ''} · Visits approved: ${p.visits_needed}`;
  const due = j.due_by ? `${j.due_reason === 'warranty_end' ? 'Check before' : 'Visit by'} ${fmtDmy(j.due_by).slice(0, 5)}` : '';
  const others = q.all(`SELECT v.user_id, v.first_at, u.name, u.role FROM item_views v JOIN users u ON u.id=v.user_id WHERE v.entity_type='inst_job' AND v.entity_id=? AND v.user_id<>? AND u.role IN ('admin','ceo') ORDER BY v.first_at`, j.id, u.id);
  const checks = planChecks(p, j), a = userRow(p.author_id) || {};
  return { plan_id: p.id, version: p.version, change: !!j.approved_plan_id, author_name: a.name || '', sent_at: p.created_at,
    head: [jobNo(j.id), URGENCY_WORD[j.urgency], c.name, c.doctor].filter(Boolean).join(' · '), devices, asks: parseList(p.asks_snapshot),
    found: p.found, cause: p.cause, fix: p.fix, when_word: when, due_word: due, due_late: !!(due && p.visit_date && p.visit_date > j.due_by),
    parts_word: parts.length ? `Parts: ${inHand} of ${parts.length} in hand${waitingParts.length ? ` (${waitingParts.map((l) => `${l.text} — ${STATE_WORD[l.state].toLowerCase()}`).join(', ')})` : ''}` : 'Parts: none',
    tools_word: `Tools: ${lines.filter((l) => l.kind === 'tool').length}`, papers_word: `Papers: ${papers.length}${office ? ` (${office} for the office to prepare)` : ''}`,
    outcome_word: PLAN_OUTCOMES[p.outcome] || p.outcome, outcome_note: p.outcome_note, cover_word: PLAN_COVER[p.cover] || p.cover, price_note: p.price_note,
    price_word: p.cover === 'chargeable' ? `Price agreed with the doctor: ${p.price_agreed === 1 ? 'Yes' : 'No'}` : '', note_to_approver: p.note_to_approver,
    changes: planDiff(planBase(p), p), also_opened: others.map((o) => ({ name: o.name, role_word: ROLE_WORD[o.role] || '', at: o.first_at })), checks,
    can_approve: !checks.devices_changed, book_hint: u.role === 'ceo' && !p.no_visit && !j.approved_plan_id ? `The coordinator will book the visit (suggested: ${whenWord(p)}${people.length ? ' · ' + people.join(' + ') : ''})` : '' };
}
// "No approval needed (Setup, set by Mohamed on 15/10/2026)": who switched "Site visits need approval" off, and when (the settings log)
function noApprovalNote() {
  const r = q.get(`SELECT a.created_at, u.name FROM activity a LEFT JOIN users u ON u.id=a.user_id WHERE a.action='inst_settings' AND a.detail LIKE 'inst_visit_needs_approval:%' ORDER BY a.id DESC LIMIT 1`);
  return r ? `No approval needed (Setup, set by ${r.name || 'Roots'} on ${fmtDmy(localDay(new Date(r.created_at)))})` : 'No approval needed (Setup)';
}
// Apply a version to the live list (14.6.5 step 7), inside the approving transaction: its devices, its new lines (plan_id = the version), the
// changed quantity, unit, source, device, name or part number of the lines it continues (state, supplier and dates are logistics and stay), the
// lines it left out ("Not needed", "Removed by version n"), and its answers on the requests of the doctor. Each change writes a job event.
function applyVersion(p, j, u, t) {
  setJobDevices(j, parseList(p.devices_snapshot), u, t, `version ${p.version}`);
  const live = q.all(`SELECT * FROM inst_job_lines WHERE job_id=? AND kind IN ('tool','part','paper') ORDER BY id`, j.id), kept = new Set();
  const base = (q.get(`SELECT MAX(sort) m FROM inst_job_lines WHERE job_id=? AND kind<>'ask'`, j.id).m ?? -1) + 1;
  parseList(p.lines_snapshot).forEach((l, i) => {
    const cur = l.line_id ? live.find((x) => x.id === l.line_id) : null;
    if (cur) {
      kept.add(cur.id);
      const set = {};
      for (const f of ['text', 'qty', 'unit', 'part_no', 'device_id', 'source']) if ((cur[f] ?? null) !== (l[f] ?? (f === 'part_no' || f === 'source' ? '' : null))) set[f] = l[f] ?? (f === 'part_no' || f === 'source' ? '' : null);
      const changed = Object.keys(set).length > 0;
      if (cur.state === 'not_needed') { set.state = firstLineState(l.kind, l.source); set.state_note = ''; }
      // review M2 (ruling, §14.9) with the Task 10 re-review N1 ruling (Task 11): the alert of a kept "Not available" line clears on every newly
      // approved version, but the line stays Not available (with its note) unless this version changed it; a changed line starts again
      if (cur.state === 'unavailable' && changed) { set.state = firstLineState(l.kind, l.source); set.state_note = ''; }
      clearMajor('inst_line', cur.id);
      if (!Object.keys(set).length) return;
      updateRow('inst_job_lines', cur.id, { ...set, plan_id: p.id, updated_by: u.id, updated_at: t });
      const said = Object.keys(set).filter((f) => f !== 'state_note').map((f) => `${f === 'qty' ? 'quantity' : f.replace('_', ' ')} ${cur[f] ?? '—'} → ${set[f] ?? '—'}`).join(', ');
      jobEvent(j.id, set.state ? 'line_state' : 'line_changed', { user: u, note: `${cur.text}: ${said} (version ${p.version})` });
      return;
    }
    const id = insertRow('inst_job_lines', { job_id: j.id, kind: l.kind, text: l.text, qty: l.qty, unit: l.unit, part_no: l.part_no || '', device_id: l.device_id, source: l.source || '',
      state: firstLineState(l.kind, l.source), plan_id: p.id, added_how: 'plan', sort: base + i, created_by: p.author_id, created_at: t });
    jobEvent(j.id, 'line_added', { user: u, note: `${LINE_NOUN[l.kind][0]}: ${l.text}${l.qty != null ? ` · ${l.qty}${l.unit ? ' ' + l.unit : ''}` : ''} (version ${p.version})`, detail: { line_id: id } });
  });
  for (const cur of live) {
    if (kept.has(cur.id) || cur.state === 'not_needed') continue;
    const note = `Removed by version ${p.version}`;
    q.run(`UPDATE inst_job_lines SET state='not_needed', state_note=?, updated_by=?, updated_at=? WHERE id=?`, note, u.id, t, cur.id);
    clearMajor('inst_line', cur.id);
    const already = cur.state === 'ordered' || cur.state === 'in_hand' ? ` — it was already ${STATE_WORD[cur.state].toLowerCase()}` : '';
    jobEvent(j.id, 'line_state', { user: u, note: `${cur.text}: ${STATE_WORD[cur.state] || '—'} → Not needed · ${note}${already}` });
  }
  for (const a of parseList(p.asks_snapshot)) {
    const cur = q.get(`SELECT * FROM inst_job_lines WHERE id=? AND job_id=? AND kind='ask'`, a.id, j.id); if (!cur) continue;
    if (cur.plan_answer === a.plan_answer && cur.plan_note === a.plan_note && cur.plan_id === p.id) continue;
    q.run(`UPDATE inst_job_lines SET plan_answer=?, plan_note=?, plan_id=?, updated_by=?, updated_at=? WHERE id=?`, a.plan_answer, a.plan_note, p.id, u.id, t, cur.id);
    if (cur.plan_answer !== a.plan_answer || cur.plan_note !== a.plan_note) jobEvent(j.id, 'ask_answered', { user: u, note: `“${cur.text}”: ${PLAN_ANSWERS[a.plan_answer]}${a.plan_note ? ' · ' + a.plan_note : ''} (version ${p.version})` });
  }
}
// Who may write the job's next version: the first plan, its checker (or oversight) while the job is being checked, returned or waiting; a change,
// any engineer (or oversight) while the job is approved, booked or needs another visit. null when allowed, else the refusal.
function planRefusal(u, j) {
  if (JOB_FINAL.includes(j.status)) return [409, 'This job is finished.'];
  if (!j.approved_plan_id) {
    if (j.status === 'new') return [409, 'Take the job first.'];
    if (!['checking', 'returned', 'awaiting_approval'].includes(j.status)) return [409, `A plan cannot be sent while the job is ${JOB_BASE[j.status]}.`];
    if (!instAdmin(u) && j.taken_by !== u.id) return [403, 'Only the engineer checking this job can write its plan.'];
    return null;
  }
  if (!['approved', 'scheduled', 'follow_up'].includes(j.status)) return [409, `A plan cannot be changed while the job is ${JOB_BASE[j.status]}.`];
  return null;
}

// POST /api/inst/jobs/:id/plans (the checker; any engineer on approved, scheduled or follow_up; Over; Idem): version n+1 (4.8, 6.4, 14.6.4)
route('POST', '/api/inst/jobs/:id/plans', (ctx) => {
  const u = ctx.user; instJobs(u);
  return idem(ctx, 'inst_plan', () => {
    const j = instJob(int(ctx.params.id)), b = ctx.body || {}, first = !j.approved_plan_id;
    const no = planRefusal(u, j); if (no) throw new HttpError(no[0], no[1]);
    // a version is written on top of the newest one: while another waits, only a version based on it may replace it
    const waiting = q.get(`SELECT * FROM inst_plans WHERE job_id=? AND status='sent' ORDER BY version DESC LIMIT 1`, j.id);
    const base = b.base_plan_id === undefined || b.base_plan_id === null || b.base_plan_id === '' ? null : int(b.base_plan_id);
    if (waiting && base !== waiting.id) throw new HttpError(409, 'Another version of this plan is waiting for approval.');
    const row = readPlan(b, j, first);
    const deviceIds = b.device_ids === undefined || b.device_ids === null ? liveDeviceIds(j.id) : readJobDevices(b.device_ids, j.clinic_id).sort((x, y) => x - y);
    const lines = readLines(b.lines, j, deviceIds), asks = readAnswers(b.asks, j);
    const t = now(), version = (q.get(`SELECT MAX(version) v FROM inst_plans WHERE job_id=?`, j.id).v || 0) + 1;
    // 14.6.4: before a plan is approved the devices are the job's own (checking, returned, or a first plan waiting that this one replaces); after
    // that the list travels inside the version and is applied when it is approved
    if (first) setJobDevices(j, deviceIds, u, t, `plan version ${version}`);
    else if (installJobOf(j)) for (const id of deviceIds) if (!liveDeviceIds(j.id).includes(id)) assertNoInstallJob([id]);
    if (waiting) { q.run(`UPDATE inst_plans SET status='superseded' WHERE id=? AND status='sent'`, waiting.id); clearMajor('inst_plan', waiting.id); }
    const shortcut = first && j.kind === 'site_visit' && instSetting('inst_visit_needs_approval') === '0';
    const id = insertRow('inst_plans', { ...row, job_id: j.id, version, author_id: u.id, devices_snapshot: JSON.stringify(deviceIds), lines_snapshot: JSON.stringify(lines),
      asks_snapshot: JSON.stringify(asks), warranty_snapshot: JSON.stringify(warrantySnapshot(deviceIds)), status: shortcut ? 'approved' : 'sent',
      approval_mode: shortcut ? 'not_needed' : 'decided', decided_at: shortcut ? t : null, decision_note: shortcut ? noApprovalNote() : '',
      client_created_at: str(b.client_created_at, 40) || null, created_at: t });
    const p = planOf(id), cl = clinicById(j.clinic_id), link = instLink.job(j.id), mails = [];
    if (shortcut) {
      // 14.6.5 site-visit shortcut: approved at once ("No approval needed"), its lines live, and the coordinator books
      if (!moveJob(j, 'approved', { set: { current_plan_id: id, approved_plan_id: id } })) throw new HttpError(409, 'This job changed; reload.');
      applyVersion(p, instJob(j.id), u, t);
      jobEvent(j.id, 'plan_approved', { user: u, note: `Version ${version}: ${p.decision_note}` });
      keepMail(mails, instNotify(coordinatorIds(), 'inst_book', `Book the visit: ${jobNo(j.id)}`, `Suggested: ${whenWord(p)}${peopleNames(parseList(p.people)).length ? ' · ' + peopleNames(parseList(p.people)).join(' + ') : ''}`,
        link, u.id, { major: true, deferEmail: true, entity: ['inst_book', id] }));
    } else {
      if (first && j.status !== 'awaiting_approval') { if (!moveJob(j, 'awaiting_approval', { set: { current_plan_id: id } })) throw new HttpError(409, 'This job changed; reload.'); }
      else if (!Number(q.run(`UPDATE inst_jobs SET current_plan_id=?, updated_at=? WHERE id=? AND status=?`, id, t, j.id, j.status).changes)) throw new HttpError(409, 'This job changed; reload.');
      jobEvent(j.id, 'plan_sent', { user: u, note: `Version ${version}${first ? '' : ' (a change to the approved plan)'}` });
      // 9.2: the coordinator and the CEO, except the author, urgent (one alert per version; the version it replaces was cleared above)
      keepMail(mails, instNotify(oversightIds(), 'inst_plan', `Plan to approve: ${jobNo(j.id)} · ${cl.name}`, `Version ${version}${first ? '' : ' (a change)'} by ${u.name} · ${URGENCY_WORD[j.urgency]}`,
        link, u.id, { major: true, deferEmail: true, entity: ['inst_plan', id] }));
    }
    log(u, 'inst_plan_sent', { entity_type: 'inst_plan', entity_id: id, department_id: instHomeId(), detail: `${jobNo(j.id)} version ${version}${shortcut ? ' (no approval needed)' : ''}` });
    return { body: { id, version, status: p.status }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/plans/:id/withdraw (the author, while it waits): a first plan takes the job back to checking; a change only ends itself
route('POST', '/api/inst/plans/:id/withdraw', (ctx) => {
  const u = ctx.user; instJobs(u);
  const p = planOf(int(ctx.params.id)) || notFound('Plan not found.');
  if (p.author_id !== u.id) forbid('Only the engineer who wrote this plan can withdraw it.');
  tx(() => {
    if (!Number(q.run(`UPDATE inst_plans SET status='withdrawn', decided_at=? WHERE id=? AND status='sent'`, now(), p.id).changes)) throw new HttpError(409, 'Only a plan waiting for approval can be withdrawn.');
    const j = instJob(p.job_id);
    if (!j.approved_plan_id) { if (!moveJob(j, 'checking', { guardFrom: 'awaiting_approval' })) throw new HttpError(409, 'This job changed; reload.'); }
    else q.run(`UPDATE inst_jobs SET current_plan_id=approved_plan_id, updated_at=? WHERE id=?`, now(), j.id);
    clearMajor('inst_plan', p.id);
    jobEvent(j.id, 'plan_withdrawn', { user: u, note: `Version ${p.version}` });
    log(u, 'inst_plan_withdrawn', { entity_type: 'inst_plan', entity_id: p.id, department_id: instHomeId(), detail: `${jobNo(j.id)} version ${p.version}` });
  });
  return { id: p.id, ok: true };
});

// POST /api/inst/plans/:id/decide (canDecidePlan): approve, return or decline, the transaction of 14.6.5 steps 1-9. The first decision wins; the
// second decider reads "Already approved by Mohamed at 10:42 AM." and nothing of theirs is written or sent.
route('POST', '/api/inst/plans/:id/decide', (ctx) => {
  const u = ctx.user, b = ctx.body || {};
  if (!instAdmin(u)) { if (jobsAccess(u)) forbid(ONLY_OVER); forbid(INST_NO_TOOL); }
  // review M6: with an item key, a retried decision gets its first answer back (idem); everything below runs in idem's transaction
  return idem(ctx, 'inst_plan', () => {
    const p0 = planOf(int(ctx.params.id)) || notFound('Plan not found.');
    const decision = b.decision;
    if (!['approve', 'return', 'decline'].includes(decision)) bad('Choose approve, return or decline.');
    if (p0.author_id === u.id) forbid(decision === 'approve' ? 'You cannot approve your own plan.' : 'You cannot return or decline your own plan. Withdraw it instead.');
    // decided already (or replaced): say so before asking for anything more; the time carries its date once it is not today (review M3)
    const lost = (p) => { const who = p.decided_by ? whoName(p.decided_by) : ''; return new HttpError(409, ['approved', 'returned', 'declined'].includes(p.status) && who ? `Already ${p.status} by ${who} at ${whenAt(p.decided_at)}.` : PLAN_CHANGED); };
    if (p0.status !== 'sent') throw lost(p0);
    const note = str(b.note, 1000), senderNote = str(b.sender_note, 500);
    if (decision === 'return' && !note) bad('Write a note for the engineer.');
    if (decision === 'decline' && !note) bad('Say why the plan is declined.');
    // review M7: only a real booking (true, or the booking's own object) asks to book; 0, "1", null and the like approve only. "Approve and book"
    // (5.4, Task 11): the coordinator's booking is made in this same transaction (bookVisit), so a refused booking refuses the approval too.
    const wantsBook = decision === 'approve' && (b.book === true || (b.book !== null && typeof b.book === 'object' && !Array.isArray(b.book)));
    if (wantsBook && u.role !== 'admin') bad('Only the coordinator books the visit.');
    const mails = [];
    const t = now(), status = { approve: 'approved', return: 'returned', decline: 'declined' }[decision];
    // step 1: exactly one decision counts
    const won = Number(q.run(`UPDATE inst_plans SET status=?, decided_by=?, decided_at=?, decision_note=?, sender_note=?, warranty_changed_ack=?, warranty_edits_ack=?, agent_only_ack=?
      WHERE id=? AND status='sent'`, status, u.id, t, note, decision === 'decline' ? senderNote : '', flag(b.warranty_changed_ack), flag(b.warranty_edits_ack), flag(b.agent_only_ack), p0.id).changes);
    if (!won) throw lost(planOf(p0.id));
    // the R1 order (review M4): both approvers' alerts for this plan clear before any notification of this decision (a refused tick rolls it back)
    clearMajor('inst_plan', p0.id);
    const done = () => ({ body: { id: p0.id, ok: true, status: planOf(p0.id).status }, after: () => sendLater(mails) });
    const j = instJob(p0.job_id), p = planOf(p0.id), first = !j.approved_plan_id, cl = clinicById(j.clinic_id), link = instLink.job(j.id);
    if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished.');
    if (j.current_plan_id !== p.id) throw new HttpError(409, PLAN_CHANGED);
    const author = userRow(p.author_id);
    if (decision === 'approve') {
      // steps 2-5: the devices, the warranty readings, the warranty edits and agent only (each a 409 that rolls the approval back)
      if (devicesChanged(p, j)) throw new HttpError(409, 'The devices on this job changed — the engineer must send the plan again.', { code: 'devices_changed' });
      const changes = warrantyChanges(p);
      if (changes.length && !flag(b.warranty_changed_ack)) throw new HttpError(409, 'A warranty changed since this plan was written. Tick that you saw it.', { code: 'warranty_changed', changes });
      const edits = warrantyEdits(p);
      if (edits.length && !flag(b.warranty_edits_ack)) throw new HttpError(409, 'A warranty was edited since the last approval. Tick that you saw it.', { code: 'warranty_edited', edits });
      const agent = agentOnlyDevices(p);
      if (agent.length && !flag(b.agent_only_ack)) throw new HttpError(409, "Under the agent's warranty: only the agent may open it. Tick that you accept this may affect the manufacturer's warranty.", { code: 'agent_only', devices: agent });
      // step 6: the job (a first plan: Approved — to book, or Done — solved by phone; a change keeps its status)
      if (first) {
        const to = p.no_visit ? 'done' : 'approved';
        if (!moveJob(j, to, { guardFrom: 'awaiting_approval', set: { approved_plan_id: p.id, current_plan_id: p.id, ...(to === 'done' ? { done_at: t } : {}) } })) throw new HttpError(409, 'This job changed; reload.');
      } else {
        const was = planOf(j.approved_plan_id);
        if (!Number(q.run(`UPDATE inst_jobs SET approved_plan_id=?, current_plan_id=?, updated_at=? WHERE id=? AND approved_plan_id=?`, p.id, p.id, t, j.id, j.approved_plan_id).changes)) throw new HttpError(409, 'This job changed; reload.');
        if (was && (was.visit_date || null) !== (p.visit_date || null) && p.visit_date && q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status='booked'`, j.id))
          keepMail(mails, instNotify(coordinatorIds(), 'inst_job', `Move the visit to ${visitWhen(p.visit_date, p.time_from)}? ${jobNo(j.id)}`, `The approved change moved the date (version ${p.version}).`,
            link, u.id, { deferEmail: true, entity: ['inst_job', j.id] }));
      }
      // step 7: the version reaches the live list, in this transaction
      applyVersion(p, instJob(j.id), u, t);
      // Approve and book (the coordinator, a first plan with a visit): the booking of the card's sheet, or the plan's own suggestion for `book: true`
      let booked = null;
      if (wantsBook) {
        if (!first || p.no_visit) bad('There is no visit to book with this approval.');
        const bk = b.book === true ? { date: p.visit_date, time_from: p.time_from, time_to: p.time_to, people: parseList(p.people), duration_hours: p.duration_hours, note: '' } : b.book;
        booked = bookVisit(u, instJob(j.id), bk, mails);
      }
      // step 8: the news (the plan's alerts were cleared right after the decision won)
      const nj = instJob(j.id), sender = senderOf(nj);
      if (author) keepMail(mails, instNotify([author.id], 'inst_plan', `Plan approved: ${jobNo(j.id)}`, `Approved by ${u.name} · ${nj.status === 'done' ? 'Done — solved by phone' : JOB_BASE[nj.status]}`, link, u.id, { deferEmail: true, entity: ['inst_plan', p.id] }));
      if (sender && (!author || sender.id !== author.id)) tellSender(nj, `Plan approved: ${jobNo(j.id)}`, callNoteText(nj), u, mails);
      if (first && u.role === 'ceo' && nj.status === 'approved') {
        const ppl = peopleNames(parseList(p.people));
        keepMail(mails, instNotify(coordinatorIds(), 'inst_book', `Book the visit: ${jobNo(j.id)}`, `Suggested: ${whenWord(p)}${ppl.length ? ' · ' + ppl.join(' + ') : ''}`, link, u.id,
          { major: true, deferEmail: true, entity: ['inst_book', p.id] }));
      }
      // step 9
      jobEvent(j.id, 'plan_approved', { user: u, note: `Version ${p.version}${first ? '' : ' (a change)'}` });
      log(u, 'inst_plan_approved', { entity_type: 'inst_plan', entity_id: p.id, department_id: instHomeId(), detail: `${jobNo(j.id)} version ${p.version}` });
      if (booked) { const r = done(); r.body.visit_id = booked.visit; r.body.warnings = booked.warnings; return r; }
      return done();
    }
    // return or decline: only this version (a first plan moves the job); the live list is never touched
    if (first) {
      const set = decision === 'decline' ? { cancel_reason: note, sender_note: senderNote, cancelled_by: u.id, cancelled_at: t } : {};
      if (!moveJob(j, decision === 'return' ? 'returned' : 'declined', { guardFrom: 'awaiting_approval', set })) throw new HttpError(409, 'This job changed; reload.');
    } else q.run(`UPDATE inst_jobs SET current_plan_id=approved_plan_id, updated_at=? WHERE id=?`, t, j.id);
    if (decision === 'return') {
      // the author (urgent); every engineer when the author is no longer active in Installation
      const here = author && author.active && (isOversight(author) || author.department_id === instHomeId());
      keepMail(mails, instNotify(here ? [author.id] : instPeople(), 'inst_plan', `Plan returned: ${jobNo(j.id)}`, note, link, u.id, { major: true, deferEmail: true, entity: ['inst_plan', p.id] }));
    } else {
      if (author) keepMail(mails, instNotify([author.id], 'inst_plan', `Plan declined: ${jobNo(j.id)}`, note, link, u.id, { deferEmail: true, entity: ['inst_plan', p.id] }));
      if (first) { clearMajor('inst_job', j.id); const nj = instJob(j.id), s = senderOf(nj); if (s && (!author || s.id !== author.id)) tellSender(nj, `Call declined: ${jobNo(j.id)}`, senderNote, u, mails); }
    }
    jobEvent(j.id, decision === 'return' ? 'plan_returned' : 'plan_declined', { user: u, note: `Version ${p.version}: ${note}` });
    log(u, decision === 'return' ? 'inst_plan_returned' : 'inst_plan_declined', { entity_type: 'inst_plan', entity_id: p.id, department_id: instHomeId(), detail: `${jobNo(j.id)} version ${p.version}: ${note}` });
    return done();
  });
});

// PATCH /api/inst/job-lines/:id (Eng, Over): logistics only (state, supplier, expected date, note). "Not available" needs a reason and alerts the
// plan's author and the coordinator (urgent when the clinic is stopped); in hand clears that alert. A job event per state change.
route('PATCH', '/api/inst/job-lines/:id', (ctx) => {
  const u = ctx.user; instJobs(u);
  const l = q.get(`SELECT * FROM inst_job_lines WHERE id=?`, int(ctx.params.id)) || notFound('Line not found.');
  const b = ctx.body || {};
  if (Object.keys(b).some((k) => !['state', 'supplier', 'expected_date', 'state_note'].includes(k))) bad('Anything that changes the approved plan needs a new plan version.');
  if (!Object.hasOwn(LINE_LOGISTICS, l.kind)) bad('Only tools, parts and papers have a state.');
  const j = instJob(l.job_id);
  if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished.');
  if (l.state === 'not_needed') throw new HttpError(409, 'This line was removed from the plan.');
  let state = l.state;
  if (b.state !== undefined) { if (!LINE_LOGISTICS[l.kind].includes(b.state)) bad('Choose a state from the list.'); state = b.state; }
  const note = b.state_note !== undefined ? str(b.state_note, 500) : state !== l.state ? '' : l.state_note;
  if (state === 'unavailable' && !note) bad('Say why it is not available.');
  const set = { state, state_note: note };
  if (b.supplier !== undefined) set.supplier = str(b.supplier, 200);
  if (b.expected_date !== undefined) set.expected_date = optDate(b.expected_date, 'Expected date');
  const mails = [];
  tx(() => {
    const t = now();
    if (!Number(q.run(`UPDATE inst_job_lines SET ${Object.keys(set).map((k) => k + '=?').join(',')}, updated_by=?, updated_at=? WHERE id=? AND state=?`, ...Object.values(set), u.id, t, l.id, l.state).changes)) throw new HttpError(409, 'This line changed; reload.');
    q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
    if (state !== l.state) jobEvent(j.id, 'line_state', { user: u, note: `${l.text}: ${STATE_WORD[l.state] || '—'} → ${STATE_WORD[state]}${note ? ' · ' + note : ''}`, detail: { line_id: l.id, from: l.state, to: state } });
    if (l.state === 'unavailable' && state !== 'unavailable') clearMajor('inst_line', l.id);
    if (state === 'unavailable' && l.state !== 'unavailable') {
      clearMajor('inst_line', l.id);
      const author = (planOf(l.plan_id) || {}).author_id;
      keepMail(mails, instNotify([author, ...coordinatorIds()], 'inst_line', `Part not available: ${jobNo(j.id)} · ${l.text}`, note, instLink.job(j.id), u.id,
        { major: j.urgency === 5, deferEmail: true, entity: ['inst_line', l.id] }));
    }
  });
  sendLater(mails);
  return { id: l.id, ok: true, state };
});

// POST /api/inst/jobs/:id/order-request (Eng, Over): {line_ids}. One ordinary Roots request to inst_order_department through sendRequest (11.3,
// Appendix A), sent as the engineer who wrote the approved plan (F3); the parts are "To order" with its id. Its alerts, Seen by and 12 h reminder
// are those of every request.
route('POST', '/api/inst/jobs/:id/order-request', (ctx) => {
  const u = ctx.user; instJobs(u);
  // review M6: with an item key a retried order gets its first answer back, and one request is sent
  return idem(ctx, 'inst_order', () => {
    const j = instJob(int(ctx.params.id)), b = ctx.body || {};
    if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished.');
    if (!j.approved_plan_id) throw new HttpError(409, 'Order parts once the plan is approved.');
    // review M1: the order is an ordinary request from Installation, so Installation's own Requests tool must be on
    if (!deptMods(instHomeId()).includes('requests')) forbid('Switch on Requests for Installation in Setup to order parts.');
    if (!Array.isArray(b.line_ids) || !b.line_ids.length || b.line_ids.length > 60) bad('Choose the parts to order.');
    const ids = [...new Set(b.line_ids.map(int))];
    const lines = ids.map((id) => (id ? q.get(`SELECT * FROM inst_job_lines WHERE id=? AND job_id=? AND kind='part'`, id, j.id) : null));
    if (lines.some((l) => !l || l.request_id || !['needed', 'to_order', 'unavailable'].includes(l.state))) bad('Choose parts of this job that are not ordered yet.');
    const to = instOrderDept(); if (!to) throw new HttpError(409, 'Choose where parts orders go in Setup → Installation.');
    const author = userRow(planOf(j.approved_plan_id).author_id), home = instHomeId();
    const sender = author && author.active && (isOversight(author) || author.department_id === home) ? q.get(`SELECT * FROM users WHERE id=?`, author.id) : u;
    const cl = clinicById(j.clinic_id), n = lines.length;
    const title = `Parts for ${jobNo(j.id)} (${cl.name}): ${n} item${n === 1 ? '' : 's'}`;
    const details = lines.map((l) => [l.text, l.part_no, `${l.qty ?? ''} ${l.unit || ''}`.trim(), l.device_id ? `for ${deviceNo(l.device_id)}` : ''].filter(Boolean).join(' · ')).join('\n');
    const pr = j.project_id ? q.get(`SELECT id, department_id, archived FROM projects WHERE id=?`, j.project_id) : null;
    const r = sendRequest(sender, { from: home, to, title, details, urgency: j.urgency, project_id: pr && pr.department_id === home && !pr.archived ? pr.id : null }, { deferEmail: true });
    const mail = r.mail, t = now(), id = Number(r.id);
    for (const l of lines) {
      q.run(`UPDATE inst_job_lines SET state='to_order', request_id=?, updated_by=?, updated_at=? WHERE id=?`, id, u.id, t, l.id);
      if (l.state !== 'to_order') jobEvent(j.id, 'line_state', { user: u, note: `${l.text}: ${STATE_WORD[l.state]} → To order`, detail: { line_id: l.id, from: l.state, to: 'to_order' } });
      if (l.state === 'unavailable') clearMajor('inst_line', l.id);
    }
    q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
    jobEvent(j.id, 'parts_ordered', { user: u, note: `${title} → ${deptName(to)}${sender.id !== u.id ? ` (sent as ${sender.name})` : ''}`, detail: { request_id: id, line_ids: ids } });
    return { body: { id, ok: true, request_id: id }, after: () => sendLater([mail]) };
  });
});

// "Office to prepare" papers (spec 6.6 item 6, 9.2; Task 10 review I2, carried here): attaching the paper to its plan line (an upload with
// ?line=, or a paper already on the job or its clinic picked for it) turns the line Ready; when the office prepared it, the plan's author is told.
function paperLineFor(lineId, jobId) {
  const l = q.get(`SELECT * FROM inst_job_lines WHERE id=?`, lineId) || notFound('Line not found.');
  if (l.kind !== 'paper') bad('Only a paper line takes a paper.');
  if (jobId != null && l.job_id !== jobId) bad('Choose a paper line of this job.');
  if (l.state === 'not_needed') throw new HttpError(409, 'This line was removed from the plan.');
  if (JOB_FINAL.includes(instJob(l.job_id).status)) throw new HttpError(409, 'This job is finished.');
  return l;
}
function paperLineReady(l, linkId, u, mails) {
  const t = now();
  q.run(`UPDATE inst_job_lines SET state='ready', link_id=?, updated_by=?, updated_at=? WHERE id=?`, linkId, u.id, t, l.id);
  q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, l.job_id);
  if (l.state !== 'ready') jobEvent(l.job_id, 'line_state', { user: u, note: `${l.text}: ${STATE_WORD[l.state] || '—'} → Ready (paper attached)`, detail: { line_id: l.id, from: l.state, to: 'ready' } });
  if (l.source === 'office') {
    const author = (planOf(l.plan_id) || {}).author_id;
    if (author) keepMail(mails, instNotify([author], 'inst_job', `Paper ready: ${jobNo(l.job_id)} · ${l.text}`, 'Attached by ' + u.name, instLink.job(l.job_id), u.id, { deferEmail: true, entity: ['inst_job', l.job_id] }));
  }
}
// POST /api/inst/job-lines/:id/paper (Eng, Over): {link_id}. A paper already attached to this job (or one of its visits), its clinic or a device
// of its clinic is picked for the line.
route('POST', '/api/inst/job-lines/:id/paper', (ctx) => {
  const u = ctx.user; instJobs(u);
  const mails = [];
  tx(() => {
    const l = paperLineFor(int(ctx.params.id), null), j = instJob(l.job_id);
    const k = q.get(`SELECT * FROM inst_links WHERE id=? AND unlinked_at IS NULL`, int((ctx.body || {}).link_id));
    const mine = k && ((k.entity_type === 'job' && k.entity_id === j.id) || (k.entity_type === 'visit' && q.get(`SELECT 1 FROM inst_visits WHERE id=? AND job_id=?`, k.entity_id, j.id))
      || (k.entity_type === 'clinic' && k.entity_id === j.clinic_id) || (k.entity_type === 'device' && q.get(`SELECT 1 FROM inst_devices WHERE id=? AND clinic_id=?`, k.entity_id, j.clinic_id)));
    if (!mine) bad('Choose a paper of this job or its clinic.');
    paperLineReady(l, k.id, u, mails);
  });
  sendLater(mails);
  return { ok: true };
});

// ---- Visits (Task 11; spec 4.4 inst_visits and the visit tables, 4.8 Visits (not the sign-off rows), 5.5, 5.6, 6.1 visit moves, 6.6, 6.7, 6.9,
// 6.13, 9.2, 10.3, 14.6.6, 14.6.7, 14.6.13; R-10: no snag effects). The owner's answer (2.3): the coordinator books every visit (the CEO as a
// stand-in, the coordinator then told). Only an engineer booked on a visit starts it or sends its report; a late, unbooked or left-Installation
// report is kept and waits for the coordinator ("Needs decision"), never lost. A report is ONE item (a JSON body and photo ids; Idem), so the
// phone's outbox (Task 17) can send it again later; it is checked in full first (400 naming the first missing item), then written at once. The
// doctor's sign-off is Task 12: until then a report carries why the doctor could not sign. Nothing is deleted; every visit move is checked here.
const VISIT_WORD = { booked: 'Booked', on_site: 'On site', done: 'Done', could_not: 'Could not do visit', cancelled: 'Cancelled', needs_decision: 'Needs decision' };
const VISIT_TONE = { booked: 'gold', on_site: 'gold', done: 'green', could_not: 'amber', cancelled: 'blue-grey', needs_decision: 'red' };
// 14.6.7: a check site visit, an install visit (an install job or an install site visit), or ordinary work
const visitMode = (j) => (j.kind === 'site_visit' && j.site_mode === 'check' ? 'check' : installJobOf(j) ? 'install' : 'work');
const ALLOWED_OUTCOMES = Object.freeze({ work: ['fixed', 'temporary', 'waiting_parts', 'to_agent', 'not_fixed', 'more_work'], install: ['installed', 'waiting_parts', 'more_work'], check: ['checked_ok', 'points_to_fix'] });
const OUTCOME_WORD = { fixed: 'Fixed or checked — job done', temporary: 'Temporary fix — needs another visit', waiting_parts: 'Needs another visit — waiting for parts',
  to_agent: 'Handed to the agent', not_fixed: 'Not fixed — needs another visit', more_work: 'Needs another visit — more work', installed: 'Installed — job done',
  checked_ok: 'Checked — all OK', points_to_fix: 'Points to fix' };
const FINISHED_OUTCOMES = ['fixed', 'installed', 'checked_ok', 'points_to_fix'];
const NEXT_STEPS_OUTCOMES = ['temporary', 'waiting_parts', 'not_fixed', 'more_work'];
const WORK_RESULTS = { working: 'Working', checked_ok: 'Checked OK', fixed: 'Fixed', temporary: 'Temporary fix', not_fixed: 'Not fixed', removed: 'Removed' };
const SERVICED_RESULTS = ['working', 'checked_ok', 'fixed', 'temporary']; // these set the last service and need the next one (when the device has an interval)
const INSTALL_RESULTS = { installed: 'Installed', not_installed: 'Not installed' };
const NOT_INSTALLED = { not_delivered: 'Not delivered', site_not_ready: 'Site not ready', doctor_asked: 'The doctor asked to wait', other: 'Other' };
const ASK_RESULTS = { done: 'Done', partly: 'Partly', not_done: 'Not done', later: 'Later' };
const OLD_PART = { returned_to_agent: 'Returned to the agent', with_engineer: 'With the engineer', left_at_clinic: 'Left at the clinic', scrapped: 'Scrapped' };
const PART_COVER = { warranty: 'Warranty', contract: 'Service contract', charged: 'Charged', goodwill: 'Goodwill' };
const VISIT_TESTS = { works_normally: 'Works normally', leak_test: 'Leak test', electrical_safety: 'Electrical safety', steriliser_cycle: 'Steriliser cycle', xray_test_exposure: 'X-ray test exposure', calibration: 'Calibration' };
const CHECK_RESULTS = { ok: 'OK', needs_fix: 'Needs fixing', not_applicable: 'Not applicable' };
const CHECK_WHO = { site: 'Site', clinic: 'The clinic', installation: 'Installation', other: 'Other' };
const NEED_WORD = { power: 'Power and phase', circuit: 'Dedicated circuit', earthing: 'Earthing', water: 'Water', drain: 'Drain', air: 'Compressed air', suction: 'Suction', data: 'Data point',
  floor_box: 'Floor box position', wall_fixing: 'Wall fixing', shielding: 'X-ray shielding', ventilation: 'Ventilation', other: 'Other' };
const COULD_NOT = { clinic_closed: 'Clinic closed', doctor_absent: 'Doctor not available', no_access: 'No access', parts_missing: 'Parts missing', other: 'Other' };
const NO_SIGN = { doctor_absent: 'Doctor not here', refused: 'Refused to sign', other: 'Other' };
const DECISION_WORD = { late: 'The job was finished or cancelled meanwhile', conflict: 'A conflicting report', not_booked: 'Sent by an engineer not booked on the visit',
  left_installation: 'Sent by someone no longer in Installation', summary_mismatch: 'The signed summary does not match the report', signer_is_user: 'The signer is a Roots user' };
const STATEMENT_KIND = { work: 'visit', check: 'site', install: 'handover' };
const NOT_BOOKED = 'You are not booked on this visit — ask the coordinator to add you';
const KEPT = 'Kept as history — the coordinator will look at it';

// ---- Task 12: the doctor's sign-off (4.4 inst_signoffs, 4.5, 5.7, 6.8, 14.6.8). Owner's answer Q6: the doctor only. No stand-in role, no site
// engineer's confirmation and no phone confirmation exist: signer_role is always 'doctor'. A visit counts as signed when its row holds a valid
// typed signature, or a later visit's signature covers it.
// INST-SUMMARY-START
// 4.5 the sign-off statements: a versioned list, newest first; the server accepts any listed version of the right kind (an older cached app never
// loses a doctor's signature). kind: visit (repairs, services, warranty checks, other jobs), site (a check site visit), handover (installations).
const INST_SIGNOFF_STATEMENTS = Object.freeze([
  { version: 1, kind: 'visit', en: 'I confirm that the work described above was carried out at my clinic today.', ar: 'أؤكد أن العمل الموضح أعلاه قد تم تنفيذه في عيادتي اليوم.' },
  { version: 1, kind: 'site', en: 'I confirm that the checks described above were carried out at this site today.', ar: 'أؤكد أن الفحوصات الموضحة أعلاه قد تمت في هذا الموقع اليوم.' },
  { version: 1, kind: 'handover', en: 'I confirm that the devices listed above as installed were installed and handed over to my clinic today.',
    ar: 'أؤكد أن الأجهزة المذكورة أعلاه على أنها مركبة قد تم تركيبها وتسليمها لعيادتي اليوم.' },
]);
const signoffDmy = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day ?? '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
// statementText(kind, version, covers [{seq, day}]): the English line, the Arabic line, then one pair of lines per earlier visit it also confirms;
// '' for a version or kind that is not listed
const statementText = (kind, version, covers = []) => {
  const s = INST_SIGNOFF_STATEMENTS.find((x) => x.kind === kind && x.version === Number(version));
  if (!s) return '';
  return s.en + '\n' + s.ar + (Array.isArray(covers) ? covers : []).map((c) => `\nThis also confirms visit ${c.seq} of ${signoffDmy(c.day)} shown above.\nويشمل هذا التأكيد أيضاً الزيارة ${c.seq} بتاريخ ${signoffDmy(c.day)} الموضحة أعلاه.`).join('');
};
// why a device was not installed, in words (the server's NOT_INSTALLED list; fix round 1 M-1b: the doctor never reads a raw key)
const SIGNOFF_NOT_INSTALLED = Object.freeze({ not_delivered: 'Not delivered', site_not_ready: 'Site not ready', doctor_asked: 'The doctor asked to wait', other: 'Other' });
// canonical JSON: keys sorted at every level, no whitespace
const signoffCanon = (v) => (Array.isArray(v) ? `[${v.map(signoffCanon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${signoffCanon(v[k])}`).join(',')}}` : JSON.stringify(v === undefined ? null : v));
// signoffSummary(report, display) -> the canonical JSON of 14.6.8: {v, job, visit, clinic, day, engineers, devices:[{ref, label, serial, result, note}],
// parts:[{part, qty, unit, in_plan}], asks:[{ref, text, result, note}], checks:[{ref, need, result, note, location}], outcome,
// next_service:[{ref, date}], photos:{before, after, gallery}}. ref: the D-number or the job-line id; the phone's client_key for what was added on site.
const signoffSummary = (report, display) => {
  const r = report && typeof report === 'object' ? report : {}, d = display && typeof display === 'object' ? display : {};
  const t = (s) => cleanName(s === undefined || s === null ? '' : String(s)), list = (x) => (Array.isArray(x) ? x.filter((o) => o !== null && o !== undefined) : []);
  const devs = d.devices && typeof d.devices === 'object' ? d.devices : {}, askText = d.asks && typeof d.asks === 'object' ? d.asks : {};
  const refOf = (id) => t((devs[id] || {}).ref) || `D-${id}`;
  const devices = [], next = [];
  for (const x of list(r.devices)) {
    if (typeof x !== 'object') continue;
    const k = String(x.device_id), dd = devs[k] || {}, inst = x.install && typeof x.install === 'object' ? x.install : null, ref = refOf(k);
    const note = x.result === 'not_installed' ? [SIGNOFF_NOT_INSTALLED[x.not_installed_reason] || '', x.not_installed_note || ''].filter(Boolean).join(' — ') : x.work_note;
    devices.push({ ref, label: t(dd.label), serial: t(inst && inst.serial ? inst.serial : dd.serial), result: t(x.result), note: t(note) });
    if (x.next_service_date) next.push({ ref, date: t(x.next_service_date) });
  }
  for (const x of list(r.new_devices)) {
    if (typeof x !== 'object') continue;
    const ref = t(x.client_key);
    devices.push({ ref, label: t(`${x.brand || ''} ${x.model || ''}`), serial: t(x.serial), result: t(x.result), note: t(x.work_note) });
    if (x.next_service_date) next.push({ ref, date: t(x.next_service_date) });
  }
  const parts = list(r.parts).filter((p) => typeof p === 'object').map((p) => {
    const n = Number(p.qty === undefined || p.qty === null || p.qty === '' ? 1 : p.qty);
    return { part: t(p.part), qty: Number.isFinite(n) ? n : 0, unit: t(p.unit) || 'piece', in_plan: p.job_line_id !== undefined && p.job_line_id !== null && p.job_line_id !== '' };
  });
  const asks = [...list(r.asks).filter((a) => typeof a === 'object').map((a) => ({ ref: String(a.line_id), text: t(askText[a.line_id]), result: t(a.result), note: t(a.note) })),
    ...list(r.new_asks).filter((a) => typeof a === 'object').map((a, i) => ({ ref: t(a.client_key) || `new-${i + 1}`, text: t(a.text), result: t(a.result), note: t(a.note) }))];
  const checks = list(r.checks).filter((x) => typeof x === 'object').map((x) => ({ ref: x.device_id ? refOf(String(x.device_id)) : '', need: t(x.need), result: t(x.result), note: t(x.note), location: t(x.location) }));
  const outcome = t(r.outcome) || (checks.length ? (checks.some((x) => x.result === 'needs_fix') ? 'points_to_fix' : 'checked_ok') : '');
  const ids = [...list(r.before), ...list(r.after)].map(String), gallery = list(d.gallery).map(String).filter((id) => ids.includes(id)).length;
  return signoffCanon({ v: 1, job: t(d.job), visit: Number(d.visit) || 0, clinic: t(d.clinic), day: t(d.day), engineers: list(d.engineers).map(t), devices, parts, asks, checks, outcome,
    next_service: next, photos: { before: list(r.before).length, after: list(r.after).length, gallery } });
};
// the soft "is this the doctor on file?" key (5.7, 14.6.8 step 5): nameKey without punctuation and without a title (Dr, Doctor, Prof, د., دكتور…)
const DOC_TITLES = new Set(['dr', 'doctor', 'prof', 'professor', 'د', 'دكتور', 'دكتوره', 'الدكتور', 'الدكتوره', 'ا', 'ا.د']);
const docKey = (s) => nameKey(s).replace(/[.,'"()\-–—_/]/g, ' ').split(' ').filter((w) => w && !DOC_TITLES.has(w)).join(' ');
// INST-SUMMARY-END
const SIGN_WORD = { name_mismatch: 'Not the doctor on file', signed_later: 'Signed later', late_report: 'Report arrived more than a day after the visit',
  fast_report: 'Report finished within 15 minutes of the start', drift: 'Details changed since the doctor signed', same_name: 'The same signer name at three or more clinics',
  fast_sign: 'Signed within seconds of the hand-over screen opening', summary_mismatch: 'The signed summary does not match the report', signer_is_user: 'The signer is a Roots user' };
const FAST_REPORT_MS = 15 * 60e3, FAST_SIGN_MS = 15e3, SAME_NAME_CLINICS = 3;
// countsAsSigned(row) (4.4, doctor only): the row holds a valid typed signature, or a later visit's signature covers it
const countsAsSigned = (s) => !!s && ((typeof s.signature === 'string' && validSig(s.signature)) || s.covered_by != null);
const visitSigned = (vid) => countsAsSigned(q.get(`SELECT signature, covered_by FROM inst_signoffs WHERE visit_id=?`, vid));
// jobSignedOut(jobId): the job has done visits and every one of them counts as signed (a job is Done only then)
const jobSignedOut = (jobId) => { const done = q.all(`SELECT id FROM inst_visits WHERE job_id=? AND status='done'`, jobId); return done.length > 0 && done.every((x) => visitSigned(x.id)); };
const statementKind = (j) => STATEMENT_KIND[visitMode(j)];
// The register's display values for a visit (Sign later, earlier unsigned visits): clinic, D-numbers with labels and serials, request texts,
// the engineers who went, the visit's day, the gallery photos of its report
function registerDisplay(j, v) {
  const cats = instCategories(), cl = clinicById(j.clinic_id) || {};
  const devices = {};
  for (const r of q.all(`SELECT device_id FROM inst_visit_devices WHERE visit_id=? ORDER BY id`, v.id)) {
    const dv = deviceById(r.device_id) || {};
    devices[String(r.device_id)] = { ref: deviceNo(r.device_id), label: [(cats.get(dv.category) || {}).label || dv.category, `${dv.brand || ''} ${dv.model || ''}`.trim()].filter(Boolean).join(' · '), serial: dv.serial || '' };
  }
  const asks = Object.fromEntries(q.all(`SELECT a.line_id, l.text FROM inst_visit_asks a JOIN inst_job_lines l ON l.id=a.line_id WHERE a.visit_id=?`, v.id).map((a) => [String(a.line_id), a.text]));
  const went = visitPeople(v.id, 'went'), people = went.length ? went : visitPeople(v.id);
  const gallery = q.all(`SELECT id FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step IN ('before','after') AND source='gallery' AND deleted_at IS NULL`, v.id).map((p) => p.id);
  return { job: jobNo(j.id), visit: v.seq, clinic: cl.name || '', day: v.visit_day || '', engineers: people.map((p) => p.name), devices, asks, gallery };
}
// the display values kept with the sign-off row (what the phone showed), over the register's for anything they did not hold
function storedDisplay(j, v, row) {
  const reg = registerDisplay(j, v);
  let st = null; try { st = row && row.display ? JSON.parse(row.display) : null; } catch { st = null; }
  if (!st || typeof st !== 'object') return reg;
  return { ...reg, ...['clinic', 'engineers'].reduce((o, k) => (st[k] !== undefined ? { ...o, [k]: st[k] } : o), {}), devices: { ...reg.devices, ...(st.devices || {}) }, asks: { ...reg.asks, ...(st.asks || {}) } };
}
// The stored report of a done visit, in the shape the phone sends (so signoffSummary reads it the same way)
function storedReport(v) {
  const photos = (step) => q.all(`SELECT id FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step=? AND deleted_at IS NULL ORDER BY id`, v.id, step).map((p) => p.id);
  return { before: photos('before'), after: photos('after'), outcome: v.outcome,
    devices: q.all(`SELECT * FROM inst_visit_devices WHERE visit_id=? ORDER BY id`, v.id).map((r) => {
      let inst = null; try { inst = r.install_detail ? JSON.parse(r.install_detail) : null; } catch { inst = null; }
      // stored as "<reason key>: <note>" (fix round 1 M-1b: the summary reads the reason in words)
      const ni = /^([a-z_]+): ([\s\S]*)$/.exec(r.not_installed_reason || '');
      return { device_id: r.device_id, result: r.result, work_note: r.work_note, not_installed_reason: ni ? ni[1] : '', not_installed_note: ni ? ni[2] : r.not_installed_reason,
        next_service_date: r.next_service_date, ...(inst ? { install: { serial: inst.serial } } : {}) };
    }),
    parts: q.all(`SELECT * FROM inst_visit_parts WHERE visit_id=? ORDER BY id`, v.id).map((p) => ({ part: p.part, qty: p.qty, unit: p.unit, job_line_id: p.in_plan ? p.job_line_id : null })),
    asks: q.all(`SELECT a.* FROM inst_visit_asks a JOIN inst_job_lines l ON l.id=a.line_id WHERE a.visit_id=? ORDER BY l.sort, l.id`, v.id).map((a) => ({ line_id: a.line_id, result: a.result, note: a.note })),
    checks: q.all(`SELECT * FROM inst_visit_checks WHERE visit_id=? ORDER BY id`, v.id).map((c) => ({ device_id: c.device_id, need: c.need, result: c.result, note: c.note, location: c.location })) };
}
// The summary of a done visit rebuilt from what Roots stored (Sign later; the earlier unsigned visits on a later hand-over screen)
const storedSummary = (j, v) => signoffSummary(storedReport(v), storedDisplay(j, v, q.get(`SELECT display FROM inst_signoffs WHERE visit_id=?`, v.id)));
// The earlier visits of a job still waiting for a sign-off (done, not signed, not covered), oldest first: a later hand-over screen shows each one
const unsignedVisits = (j, beforeSeq = Infinity) => q.all(`SELECT * FROM inst_visits WHERE job_id=? AND status='done' ORDER BY seq`, j.id).filter((w) => w.seq < beforeSeq && !visitSigned(w.id));
// The covers of a report: earlier done visits of this job, not signed, each shown on the hand-over screen -> [{id, seq, day}] by seq
function readCovers(j, v, list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > 10) bad('An earlier visit shown to the doctor is not waiting for sign-off. Reload.');
  const open = new Map(unsignedVisits(j, v.seq).map((w) => [w.id, w])), out = [];
  for (const x of list) {
    const w = open.get(int(x));
    if (!w || out.some((o) => o.id === w.id)) bad('An earlier visit shown to the doctor is not waiting for sign-off. Reload.');
    out.push({ id: w.id, seq: w.seq, day: w.visit_day || w.planned_date });
  }
  return out.sort((a, b) => a.seq - b.seq);
}
// The signer, the drawing and the statement (14.6.8 step 4; doctor only): a 400 for anything the phone should have caught first
function checkSigner(s, kind, covers) {
  const name = cleanName(typeof s.signer_name === 'string' ? s.signer_name : '');
  if (name.length < 2 || name.length > 120) bad("The signer's name must be 2 to 120 characters.");
  if (s.signer_role !== 'doctor') bad('Only the doctor signs (Setup).');
  const sig = typeof s.signature === 'string' ? s.signature : '';
  if (!typedSigOk(sig)) bad('The signature could not be read.');
  const stmt = typeof s.statement === 'string' ? s.statement.replace(/\r\n/g, '\n') : '';
  const mine = INST_SIGNOFF_STATEMENTS.find((x) => x.kind === kind && statementText(kind, x.version, covers) === stmt);
  if (!mine) {
    if (INST_SIGNOFF_STATEMENTS.some((x) => x.kind !== kind && statementText(x.kind, x.version, covers) === stmt)) bad('This statement is for another kind of visit.');
    bad('The statement is not one Roots knows.');
  }
  return { name, sig, stmt, version: mine.version };
}
const signerIsUser = (name) => { const k = nameKey(name); return !!k && q.all(`SELECT name FROM users WHERE active=1`).some((x) => nameKey(x.name) === k); };
// name_matches: the soft check against the clinic's and the project's doctor (null when neither has a doctor on file)
function nameMatches(j, name) {
  const docs = [(clinicById(j.clinic_id) || {}).doctor, j.project_id ? (q.get(`SELECT doctor FROM projects WHERE id=?`, j.project_id) || {}).doctor : ''].map(docKey).filter(Boolean);
  if (!docs.length) return null;
  return docs.includes(docKey(name)) ? 1 : 0;
}
// the second-look checks (6.8 step 5, 12.4 risk 5): never a block, a reason for the board's "Sign-offs to check"
function signoffChecks(j, v, { name, matches, later = false, day, startedAt, reportedAt, shownAt, signedAt, drift }) {
  const out = [];
  if (matches === 0) out.push('name_mismatch');
  if (later) out.push('signed_later');
  if (day && localDay() > addDays(day, 1)) out.push('late_report');
  const a = msOf(startedAt), b = msOf(reportedAt);
  if (a != null && b != null && b - a < FAST_REPORT_MS) out.push('fast_report');
  if (drift) out.push('drift');
  // fix round 1 M-7: the same person however the name was typed (titles, dots, spacing): docKey
  const key = docKey(name), clinics = new Set([j.clinic_id]);
  for (const r of q.all(`SELECT s.signer_name, jj.clinic_id FROM inst_signoffs s JOIN inst_visits w ON w.id=s.visit_id JOIN inst_jobs jj ON jj.id=w.job_id
    WHERE s.signature IS NOT NULL AND s.signature<>'' AND s.visit_id<>? AND s.signed_at>=?`, v.id, new Date(Date.now() - 365 * 864e5).toISOString())) if (key && docKey(r.signer_name) === key) clinics.add(r.clinic_id);
  if (clinics.size >= SAME_NAME_CLINICS) out.push('same_name');
  const x = msOf(shownAt), y = msOf(signedAt);
  if (x != null && y != null && y >= x && y - x < FAST_SIGN_MS) out.push('fast_sign');
  return out;
}
// drift (14.6.8 step 3): display values that differ from the register when the report arrived; never a refusal. Fix round 1 I-1: also the
// visit's day (as recorded) and the engineers' names (6.8 step 3 "an engineer's name was changed").
function signoffDrift(j, v, display, day) {
  const out = [], cl = clinicById(j.clinic_id) || {}, t = (s) => cleanName(s == null ? '' : String(s));
  if (display.clinic !== undefined && t(display.clinic) !== t(cl.name)) out.push(`clinic name: ${t(display.clinic)} → ${t(cl.name)}`);
  if (display.day !== undefined && day && t(display.day) !== day) out.push(`visit day: ${signoffDmy(t(display.day)) || t(display.day) || '—'} → ${signoffDmy(day)}`);
  if (Array.isArray(display.engineers)) {
    const shown = display.engineers.map(t).filter(Boolean), people = [...new Map([...visitPeople(v.id), ...visitPeople(v.id, 'went')].map((p) => [p.id, t(p.name)])).values()];
    if (shown.some((n) => !people.includes(n))) out.push(`engineers: ${shown.join(', ') || '—'} → ${visitPeople(v.id).map((p) => t(p.name)).join(', ') || '—'}`);
  }
  for (const [id, dd] of Object.entries(display.devices && typeof display.devices === 'object' ? display.devices : {})) {
    const dv = deviceById(int(id)); if (!dv || !dd || typeof dd !== 'object') continue;
    if (dd.serial !== undefined && t(dd.serial) !== t(dv.serial)) out.push(`serial of ${deviceNo(dv.id)}: ${t(dd.serial) || '—'} → ${t(dv.serial) || '—'}`);
  }
  return out.length ? out.join('; ') : null;
}
// checkSignoff(job, visit, body, user, {day}) -> { row, decision_reason, covers } (14.6.8 server steps 1-6). row: the inst_signoffs columns of a
// counted signature; decision_reason: 'summary_mismatch' or 'signer_is_user' (stored, the visit goes to the coordinator, the signature does not count).
function checkSignoff(j, v, b, u, { day } = {}) {
  const s = b.signoff, kind = statementKind(j);
  const covers = readCovers(j, v, b.covers);
  const { name, sig, stmt, version } = checkSigner(s, kind, covers);
  const display = b.display && typeof b.display === 'object' && !Array.isArray(b.display) ? b.display : {};
  const summary = typeof b.summary === 'string' ? b.summary : '';
  let decision = signoffSummary(b, display) === summary && summary ? null : 'summary_mismatch';
  // fix round 1 I-1: a sign-off is tied to ONE visit: a signed summary naming another job or visit number is not this visit's (needs decision)
  if (!decision && (cleanName(display.job == null ? '' : String(display.job)) !== jobNo(j.id) || Number(display.visit) !== v.seq)) decision = 'summary_mismatch';
  if (!decision && signerIsUser(name)) decision = 'signer_is_user';
  const drift = signoffDrift(j, v, display, day), matches = nameMatches(j, name);
  const checks = signoffChecks(j, v, { name, matches, day, startedAt: str(b.client_started_at, 40) || v.client_started_at, reportedAt: str(b.client_reported_at, 40), shownAt: str(s.client_shown_at, 40),
    signedAt: str(s.client_signed_at, 40), drift });
  if (decision) checks.push(decision);
  const dj = JSON.stringify(display);
  const row = { statement_kind: kind, statement_version: version, statement: stmt, signer_name: name, signer_role: 'doctor', signature: sig, summary: summary.slice(0, 100000),
    summary_hash: crypto.createHash('sha256').update(summary).digest('hex'), drift, checks: JSON.stringify(checks), name_matches: matches, remark: str(s.remark, 500),
    client_signed_at: str(s.client_signed_at, 40) || null, covers: covers.length ? JSON.stringify(covers.map((c) => c.id)) : null, display: dj.length <= 100000 ? dj : null };
  return { row, decision_reason: decision, covers };
}
// startHandoverWarranties(job, visit, day, user): the hand-over was signed (on the visit, by Sign later, or covered by a later visit's sign-off):
// each device installed on the visit gets its handover date, and its handover-based warranties start (6.7 "Installs", 7.1). Never by close-unsigned.
function startHandoverWarranties(j, v, day, user) {
  if (visitMode(j) !== 'install') return;
  const tag = `${jobNo(j.id)} visit ${v.seq}`, ev = { job_id: j.id, visit_id: v.id, user, source: 'visit', event_date: day };
  for (const r of q.all(`SELECT device_id FROM inst_visit_devices WHERE visit_id=? AND result='installed' ORDER BY id`, v.id)) {
    const dv = deviceById(r.device_id); if (!dv || dv.voided_at) continue;
    if (dv.handover_date !== day) {
      updateRow('inst_devices', dv.id, { handover_date: day, updated_by: user ? user.id : null, updated_at: stampAfter(dv.updated_at) });
      deviceEvent(dv.id, 'edited', { ...ev, note: `Handed over on ${tag} (the doctor signed)`, detail: diffOf(dv, { ...dv, handover_date: day }, ['handover_date']) });
    }
    for (const w of q.all(`SELECT * FROM inst_warranties WHERE device_id=? AND status='active' AND basis='handover' ORDER BY id`, dv.id)) {
      const end = w.months ? warrantyEnd(day, w.months) : w.end_date;
      if (w.start_date === day && w.end_date === end) continue;
      q.run(`UPDATE inst_warranties SET start_date=?, end_date=?, updated_by=?, updated_at=? WHERE id=?`, day, end, user ? user.id : null, stampAfter(w.updated_at), w.id);
      deviceEvent(dv.id, 'warranty_started', { ...ev, note: `Warranty started ${fmtDay(day)}${end ? `, ends ${fmtDay(end)}` : ''} (handed over on ${tag})`, detail: { warranty_id: w.id, ...diffOf(w, { start_date: day, end_date: end }, ['start_date', 'end_date']) } });
    }
  }
}
const instVisit = (id) => (id ? q.get(`SELECT * FROM inst_visits WHERE id=?`, id) : null) || notFound('Visit not found.');
// the people of a visit: role 'booked' (the coordinator's choice) or 'went' (who arrived and reported), in the order they were added
const visitPeople = (vid, role = 'booked') => q.all(`SELECT p.user_id AS id, u.name FROM inst_visit_people p JOIN users u ON u.id=p.user_id WHERE p.visit_id=? AND p.role=? AND p.removed_at IS NULL
  ORDER BY p.added_at, p.rowid`, vid, role);
const visitWhenOf = (v) => visitWhen(v.planned_date, v.time_from);
// visitsLeft(job) (14.6.6): the approved plan's visits minus its visits that ended done; could-not, cancelled and kept-cancelled ones do not count
function visitsLeft(j) {
  const p = planOf(j.approved_plan_id); if (!p || p.no_visit) return 0;
  return Math.max(0, p.visits_needed - q.get(`SELECT COUNT(*) n FROM inst_visits WHERE plan_id=? AND status='done'`, p.id).n);
}
// visitDay(planned, clientDay) (14.6.7): the phone's day is kept from the day before the booking up to today; otherwise today, flagged
function visitDay(planned, clientDay) {
  const today = localDay(), d = typeof clientDay === 'string' ? westernDigits(clientDay).trim() : '';
  if (instRealDay(d) && instRealDay(planned) && d >= addDays(planned, -1) && d <= today) return { day: d, flag: 0 };
  return { day: today, flag: 1 };
}
// checklistFor(job) (6.11 step 7): one point per device of the job and each of its site needs (the device's own, else its category's), in order.
// Free lines are the engineer's own (device_id null, or need 'other').
function checklistFor(j) {
  const cats = instCategories(), out = [];
  for (const dv of q.all(`SELECT d.* FROM inst_job_devices jd JOIN inst_devices d ON d.id=jd.device_id WHERE jd.job_id=? AND jd.removed_at IS NULL ORDER BY d.id`, j.id)) {
    const needs = String(dv.site_needs || (cats.get(dv.category) || {}).needs || '').split(',').map((x) => x.trim()).filter((x) => SITE_NEEDS.includes(x));
    for (const need of [...new Set(needs)]) out.push({ device_id: dv.id, need });
  }
  return out;
}
const pointLabel = (c) => `${c.need === 'other' && c.note ? c.note : NEED_WORD[c.need] || c.need}${c.device_id ? ` (${deviceNo(c.device_id)})` : ''}`;
// (a job is signed when every done visit is: jobSignedOut, with the sign-off code above)
const hasDoneVisit = (jobId) => !!q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status='done'`, jobId);
// Requests of the doctor still needing a result: every ask line of the job with no Done result on an earlier done visit (6.7 step 2)
function asksOpen(j) {
  const done = new Set(q.all(`SELECT a.line_id FROM inst_visit_asks a JOIN inst_visits w ON w.id=a.visit_id WHERE w.job_id=? AND w.status='done' AND a.result='done'`, j.id).map((r) => r.line_id));
  return q.all(`SELECT * FROM inst_job_lines WHERE job_id=? AND kind='ask' ORDER BY sort, id`, j.id).filter((l) => !done.has(l.id));
}
// The parts of the approved plan an engineer may quick-pick (the live part lines, not removed and not used up)
// (fix round 1 M-8: a line already Used can be picked again on a later visit; validateReport counts it in the plan up to the planned quantity)
const planPartLines = (j) => q.all(`SELECT * FROM inst_job_lines WHERE job_id=? AND kind='part' AND state<>'not_needed' ORDER BY sort, id`, j.id);
const dateIn = (v) => { const s = typeof v === 'string' ? westernDigits(v).trim() : ''; return instRealDay(s) ? s : null; };
const msOf = (s) => { if (!s) return null; const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s); if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(); const t = Date.parse(s); return Number.isFinite(t) ? t : null; };

// validateReport(job, visit, body, user) -> { clean, errors }: every rule of 14.6.7 for the job's mode, in the order of the report screen (before
// photos, after photos, the device part, the requests, the parts, the outcome, the sign-off). errors lists the missing items, first first; a body of
// the wrong shape is refused at once (400).
function validateReport(j, v, b0, u) {
  const b = b0 && typeof b0 === 'object' ? b0 : {}, mode = visitMode(j), errors = [], err = (m) => { errors.push(m); };
  const today = localDay(), vd = visitDay(v.planned_date, b.client_visit_day);
  const minB = Number(instSetting('inst_photo_min_before')) || 1, minA = Number(instSetting('inst_photo_min_after')) || 1;
  photoIdsAtMost(b.before, 8); photoIdsAtMost(b.after, 8);
  const before = (b.before || []).map(int), after = (b.after || []).map(int);
  const startBefore = q.get(`SELECT COUNT(*) n FROM inst_photos WHERE attached_type='visit' AND attached_id=? AND step='before' AND deleted_at IS NULL`, v.id).n;
  const noBefore = str(b.no_before_reason, 300) || v.no_before_reason || '';
  if (before.length + startBefore < minB && !noBefore) err(`Add at least ${minB} before photo${minB === 1 ? '' : 's'}, or say why there is none.`);
  if (after.length < minA) err(`Add at least ${minA} after photo${minA === 1 ? '' : 's'}.`);
  // the device part (5.6): results per device (work), Installed / Not installed (install), or none at all (check)
  if (b.devices !== undefined && b.devices !== null && !Array.isArray(b.devices)) bad('Give a result for each device.');
  const jobDevs = liveDeviceIds(j.id), byDev = new Map();
  for (const r of b.devices || []) {
    const id = r && typeof r === 'object' ? int(r.device_id) : 0;
    const dv = id ? q.get(`SELECT * FROM inst_devices WHERE id=? AND clinic_id=? AND ${LIVE_DEVICE}`, id, j.clinic_id) : null;
    if (!dv || byDev.has(id) || (mode === 'install' && !jobDevs.includes(id))) bad('A device of this report is not on this job. Reload.');
    byDev.set(id, { r, dv });
  }
  const devices = [];
  const nextOf = (id, dv, r) => {
    if (!dv.service_months) return { next: null, why: '' };
    const next = dateIn(r.next_service_date);
    if (!next) { err(`Set the next service date for ${deviceNo(id)}.`); return null; }
    if (next <= vd.day) { err(`The next service date for ${deviceNo(id)} must be after the visit.`); return null; }
    const why = str(r.next_service_reason, 300);
    if (next > addMonths(today, 2 * dv.service_months) && !why) { err(`Say why the next service date for ${deviceNo(id)} is so far away.`); return null; }
    return { next, why };
  };
  if (mode === 'check') {
    if (byDev.size) err('A check visit records no device results');
  } else if (mode === 'work') {
    for (const id of [...jobDevs, ...[...byDev.keys()].filter((x) => !jobDevs.includes(x))]) {
      const x = byDev.get(id), r = x ? x.r : null;
      if (!r || !Object.hasOwn(WORK_RESULTS, r.result)) { err(`Give a result for ${deviceNo(id)}.`); continue; }
      // fix round 1 M-2 (6.12): Removed needs a reason, and a removed device is never "left switched off" (Removed wins)
      if (r.result === 'removed' && !str(r.work_note, 1000)) { err(`Say why ${deviceNo(id)} was removed.`); continue; }
      const ns = SERVICED_RESULTS.includes(r.result) ? nextOf(id, x.dv, r) : { next: null, why: '' }; if (!ns) continue;
      let counter = null;
      if (r.counter_value !== undefined && r.counter_value !== null && r.counter_value !== '') { counter = Number(westernDigits(String(r.counter_value))); if (!Number.isFinite(counter) || counter < 0 || counter > 1e9) bad('The counter reading is a number.'); }
      devices.push({ device_id: id, result: r.result, work_note: str(r.work_note, 1000), counter_value: counter, counter_unit: x.dv.counter_kind || null, next_service_date: ns.next,
        next_service_reason: ns.why, verified_on_site: flag(r.verified_on_site), firmware_after: str(r.firmware_after, 80), left_off_unsafe: r.result === 'removed' ? 0 : flag(r.left_off_unsafe), install_detail: null, not_installed_reason: '', not_installed_note: '' });
    }
  }
  // Task 12 (Task 11 carry): "Add a device found here". A device found on site goes to the clinic and to this job in one step, by the rules of
  // Add device (validateDevice), with its result from this visit; its client_key is the summary's ref. A serial already in the register is a flag
  // (possible duplicate), never a refusal, as for a serial read on site (14.6.7).
  if (b.new_devices !== undefined && b.new_devices !== null && (!Array.isArray(b.new_devices) || b.new_devices.length > 10)) bad('Add at most 10 devices found on site.');
  const newDevices = [];
  if ((b.new_devices || []).length) {
    if (mode !== 'work') bad('A device found on site is added on a repair, service or check visit only.');
    if (!instAdmin(u) && !isEngineer(u, 'inst_register')) forbid('Adding a device needs Clinics & devices for your department.');
    const cl = clinicById(j.clinic_id), keys = new Set();
    for (const nd of b.new_devices) {
      if (!nd || typeof nd !== 'object') bad('Fill in the device found on site.');
      const key = str(nd.client_key, 40);
      if (!key || keys.has(key)) bad('Each device found on site needs its own key. Reload.');
      keys.add(key);
      const { row } = validateDevice({ ...nd, status: 'in_use', next_service_date: undefined, last_service_date: undefined, service_months: undefined, project_id: undefined }, { mode: 'manual', clinic: cl });
      const label = `${row.brand} ${row.model}`.trim();
      if (!Object.hasOwn(WORK_RESULTS, nd.result)) { err(`Give a result for ${label}.`); continue; }
      if (nd.result === 'removed' && !str(nd.work_note, 1000)) { err(`Say why ${label} was removed.`); continue; }
      let next = null, why = '';
      if (row.service_months && SERVICED_RESULTS.includes(nd.result)) {
        next = dateIn(nd.next_service_date); why = str(nd.next_service_reason, 300);
        if (!next) { err(`Set the next service date for ${label}.`); continue; }
        if (next <= vd.day) { err(`The next service date for ${label} must be after the visit.`); continue; }
        if (next > addMonths(today, 2 * row.service_months) && !why) { err(`Say why the next service date for ${label} is so far away.`); continue; }
      }
      newDevices.push({ client_key: key, row, result: nd.result, work_note: str(nd.work_note, 1000), next_service_date: next, next_service_reason: why, left_off_unsafe: nd.result === 'removed' ? 0 : flag(nd.left_off_unsafe) });
    }
  }
  if (mode === 'install') {
    for (const id of jobDevs) {
      const x = byDev.get(id), r = x ? x.r : null;
      if (!r || !Object.hasOwn(INSTALL_RESULTS, r.result)) { err(`Give a result for ${deviceNo(id)}.`); continue; }
      if (r.result === 'not_installed') {
        const why = Object.hasOwn(NOT_INSTALLED, r.not_installed_reason) ? r.not_installed_reason : '', note = str(r.not_installed_note, 500);
        if (!why || !note) { err(`Say why ${deviceNo(id)} was not installed.`); continue; }
        devices.push({ device_id: id, result: 'not_installed', work_note: '', counter_value: null, counter_unit: null, next_service_date: null, next_service_reason: '', verified_on_site: 0,
          firmware_after: '', left_off_unsafe: 0, install_detail: null, not_installed_reason: why, not_installed_note: note });
        continue;
      }
      const inst = r.install && typeof r.install === 'object' ? r.install : {}, pid = int(inst.photo_id);
      if (!pid) { err(`Add the nameplate photo for ${deviceNo(id)}.`); continue; }
      const detail = { photo_id: pid, serial: westernDigits(str(inst.serial, 120)), firmware: str(inst.firmware, 80) };
      if (!detail.serial) { err(`Write the serial from the nameplate for ${deviceNo(id)}.`); continue; } // fix round 1 M-3 (14.6.7 "the serial as read")
      for (const k of ['power_protection', 'earthing_checked', 'water_source']) {
        const val = inst[k] === undefined || inst[k] === null || inst[k] === '' ? 'unknown' : inst[k];
        if (!DEVICE_ENUMS[k].includes(val)) bad('Choose from the list for ' + k.replace(/_/g, ' ') + '.');
        detail[k] = val;
      }
      const ns = nextOf(id, x.dv, r); if (!ns) continue;
      devices.push({ device_id: id, result: 'installed', work_note: str(r.work_note, 1000), counter_value: null, counter_unit: null, next_service_date: ns.next, next_service_reason: ns.why,
        verified_on_site: 1, firmware_after: detail.firmware, left_off_unsafe: flag(r.left_off_unsafe), install_detail: detail, not_installed_reason: '', not_installed_note: '' });
    }
  }
  // the site checklist (check visits: every point; install visits: optional, for points still open) and the engineer's own free lines
  if (b.checks !== undefined && b.checks !== null && (!Array.isArray(b.checks) || b.checks.length > 200)) bad('A site point of this report is not on this job. Reload.');
  const checks = [];
  if (mode !== 'work') {
    const gen = checklistFor(j), key = (dev, need) => `${dev || 0}:${need}`, genKeys = new Set(gen.map((g) => key(g.device_id, g.need))), given = new Map(), free = [];
    for (const c of b.checks || []) {
      const dev = c && typeof c === 'object' && c.device_id !== undefined && c.device_id !== null && c.device_id !== '' ? int(c.device_id) : null;
      if (!c || typeof c !== 'object' || !(SITE_NEEDS.includes(c.need) || c.need === 'other') || (dev && !jobDevs.includes(dev))) bad('A site point of this report is not on this job. Reload.');
      const k = key(dev, c.need);
      if (genKeys.has(k)) { if (given.has(k)) bad('A site point of this report is not on this job. Reload.'); given.set(k, { ...c, device_id: dev }); } else free.push({ ...c, device_id: dev });
    }
    const point = (c, required) => {
      const label = pointLabel({ ...c, note: str(c.note, 1000) });
      if (!Object.hasOwn(CHECK_RESULTS, c.result)) { if (required) err(`Give a result for the site point: ${label}.`); return; }
      photoIdsAtMost(c.photo_ids, 4);
      const row = { device_id: c.device_id, need: c.need, result: c.result, note: str(c.note, 1000), location: str(c.location, 200), responsible: Object.hasOwn(CHECK_WHO, c.responsible) ? c.responsible : 'site',
        photo_ids: (c.photo_ids || []).map(int) };
      if (c.result === 'needs_fix') {
        if (!row.photo_ids.length) { err(`Add a photo of the point to fix: ${label}.`); return; }
        if (!row.note) { err(`Write what needs fixing: ${label}.`); return; }
        if (!row.location) { err(`Say where the point to fix is: ${label}.`); return; }
        if (!Object.hasOwn(CHECK_WHO, c.responsible)) { err(`Say who fixes it: ${label}.`); return; }
      }
      checks.push(row);
    };
    for (const g of gen) { const c = given.get(key(g.device_id, g.need)); if (c) point(c, true); else if (mode === 'check') err(`Give a result for the site point: ${pointLabel(g)}.`); }
    for (const c of free) { if (c.need === 'other' && !str(c.note, 1000)) bad('Write what each extra point is.'); point(c, true); }
  }
  // the requests of the doctor: every one not done on an earlier visit, and any the doctor added today
  if (b.asks !== undefined && b.asks !== null && !Array.isArray(b.asks)) bad('A request of this report is not on this job. Reload.');
  const given = new Map();
  for (const a of b.asks || []) {
    const id = a && typeof a === 'object' ? int(a.line_id) : 0;
    if (!id || given.has(id) || !q.get(`SELECT 1 FROM inst_job_lines WHERE id=? AND job_id=? AND kind='ask'`, id, j.id)) bad('A request of this report is not on this job. Reload.');
    given.set(id, a);
  }
  const asks = [];
  for (const l of asksOpen(j)) {
    const a = given.get(l.id);
    if (!a || !Object.hasOwn(ASK_RESULTS, a.result)) { err(`Give a result for the request: ${l.text}`); continue; }
    asks.push({ line_id: l.id, result: a.result, note: str(a.note, 500) });
  }
  if (b.new_asks !== undefined && b.new_asks !== null && (!Array.isArray(b.new_asks) || b.new_asks.length > 10)) bad('Add at most 10 requests.');
  const newAsks = [];
  for (const a of b.new_asks || []) {
    const text = a && typeof a === 'object' && typeof a.text === 'string' ? a.text.trim() : '';
    if (!text) bad('Write what the doctor asked for.');
    if (text.length > 500) bad('A request can be at most 500 characters.');
    if (!Object.hasOwn(ASK_RESULTS, a.result)) { err(`Give a result for the request: ${text}`); continue; }
    newAsks.push({ text, result: a.result, note: str(a.note, 500) });
  }
  // parts used: a quick-picked part of the approved plan is "in the plan"; any other needs why it was not
  if (b.parts !== undefined && b.parts !== null && (!Array.isArray(b.parts) || b.parts.length > 30)) bad('Add at most 30 parts.');
  const picks = new Map(planPartLines(j).map((l) => [l.id, l])), parts = [];
  for (const p of b.parts || []) {
    if (!p || typeof p !== 'object') bad('Name every part used.');
    let lineRow = null;
    if (p.job_line_id !== undefined && p.job_line_id !== null && p.job_line_id !== '') { lineRow = picks.get(int(p.job_line_id)); if (!lineRow) bad('A part of this report is not in the plan any more. Reload.'); }
    const text = str(p.part, 200) || (lineRow ? lineRow.text : '');
    if (!text) bad('Name every part used.');
    const qty = p.qty === undefined || p.qty === null || p.qty === '' ? 1 : planQty(p.qty);
    const unit = p.unit === undefined || p.unit === null || p.unit === '' ? (lineRow && lineRow.unit) || 'piece' : p.unit;
    if (!UNITS.includes(unit)) bad('Choose a unit from the list.');
    let dev = null;
    if (p.device_id !== undefined && p.device_id !== null && p.device_id !== '') { dev = int(p.device_id); if (!jobDevs.includes(dev) && !byDev.has(dev)) bad('A part can only be for a device of this visit.'); }
    const oldPart = p.old_part === undefined || p.old_part === null || p.old_part === '' ? '' : p.old_part;
    if (oldPart && !Object.hasOwn(OLD_PART, oldPart)) bad('Choose what happened to the old part.');
    const covered = p.covered === undefined || p.covered === null || p.covered === '' ? 'warranty' : p.covered;
    if (!Object.hasOwn(PART_COVER, covered)) bad('Choose who covers each part.');
    let months = null;
    if (p.part_warranty_months !== undefined && p.part_warranty_months !== null && p.part_warranty_months !== '') {
      months = Number(westernDigits(String(p.part_warranty_months)));
      if (!Number.isInteger(months) || months < 1 || months > 120) bad('A part warranty is 1 to 120 months.');
    }
    const outside = str(p.outside_reason, 300);
    if (!lineRow && !outside) { err(`Say why this part was not in the plan: ${text}`); continue; }
    if (months && !dev) { err(`Choose the device for the part with a warranty: ${text}`); continue; }
    // fix round 1 M-8 (ruling): a planned line counts "in the plan" only up to its planned quantity, across every done visit and this report;
    // beyond that the rest is "not in the plan" (and needs why)
    let inPlanQty = 0;
    if (lineRow) {
      const before = q.get(`SELECT COALESCE(SUM(p.qty),0) n FROM inst_visit_parts p JOIN inst_visits w ON w.id=p.visit_id WHERE p.job_line_id=? AND p.in_plan=1 AND w.status='done' AND w.id<>?`, lineRow.id, v.id).n;
      const here = parts.filter((x) => x.job_line_id === lineRow.id && x.in_plan).reduce((s, x) => s + x.qty, 0);
      inPlanQty = Math.max(0, Math.min(qty, (lineRow.qty ?? qty) - before - here));
      if (inPlanQty < qty && !outside) { err(`Say why this part was not in the plan: ${text} (more than planned)`); continue; }
    }
    const row = { part: text, part_no: westernDigits(str(p.part_no, 80)) || (lineRow ? lineRow.part_no : ''), unit, device_id: dev, new_serial: westernDigits(str(p.new_serial, 120)),
      old_serial: westernDigits(str(p.old_serial, 120)), old_part: oldPart, covered, part_warranty_months: months, note: str(p.note, 500) };
    if (inPlanQty > 0) parts.push({ ...row, job_line_id: lineRow.id, qty: inPlanQty, in_plan: 1, outside_reason: '' });
    if (qty - inPlanQty > 0) parts.push({ ...row, job_line_id: null, qty: Math.round((qty - inPlanQty) * 1000) / 1000, in_plan: 0, outside_reason: outside, part_warranty_months: inPlanQty > 0 ? null : months });
  }
  // the outcome: one allowed for the mode (a check visit's is worked out from its checklist), the agent's ticket, the next steps
  let outcome = b.outcome;
  if (mode === 'check') outcome = checks.some((x) => x.result === 'needs_fix') ? 'points_to_fix' : 'checked_ok';
  else if (!ALLOWED_OUTCOMES[mode].includes(outcome)) err('Choose an outcome allowed for this visit.');
  else if (outcome === 'installed' && !devices.some((x) => x.result === 'installed')) err('At least one device must be installed.');
  const ticket = str(b.agent_ticket, 80), nextSteps = str(b.next_steps, 2000);
  if (outcome === 'to_agent' && !ticket) err("Write the agent's ticket number.");
  if (NEXT_STEPS_OUTCOMES.includes(outcome) && !nextSteps) err('Write the next steps.');
  // the doctor's sign-off (Task 12, 14.6.8) or why the doctor could not sign. The signature's own checks (a 400 each) run once everything
  // else of the report is complete, so the first missing item is still named in the order of the screen.
  const hasSign = !!b.signoff && typeof b.signoff === 'object' && !Array.isArray(b.signoff);
  const noSign = Object.hasOwn(NO_SIGN, b.no_sign_reason) ? b.no_sign_reason : '', noSignNote = str(b.no_sign_note, 500);
  if (!hasSign && !noSign) err("Get the doctor's sign-off, or say why the doctor could not sign.");
  else if (!hasSign && noSign === 'other' && !noSignNote) err('Say why the doctor could not sign.');
  if (!hasSign && b.covers !== undefined && b.covers !== null && (!Array.isArray(b.covers) || b.covers.length)) bad('Only a signature covers an earlier visit.');
  const signoff = hasSign && !errors.length ? checkSignoff(j, v, b, u, { day: vd.day }) : null;
  // the rest: tests done, who else went, the phone's own times
  if (b.tests !== undefined && b.tests !== null && (!Array.isArray(b.tests) || b.tests.some((x) => !Object.hasOwn(VISIT_TESTS, x)))) bad('Choose the tests from the list.');
  if (b.went !== undefined && b.went !== null && (!Array.isArray(b.went) || b.went.length > 6)) bad('Choose who went, at most 6.');
  const home = instHomeId(), went = [...new Set((b.went || []).map(int))];
  for (const id of went) if (!id || !q.get(`SELECT 1 FROM users WHERE id=? AND active=1 AND department_id=?`, id, home)) bad('Choose engineers of Installation.');
  const display = b.display && typeof b.display === 'object' && !Array.isArray(b.display) ? JSON.stringify(b.display) : null;
  const clean = { mode, before, after, no_before_reason: noBefore, devices, new_devices: newDevices, checks, asks, new_asks: newAsks, parts, tests: [...new Set(b.tests || [])].join(','),
    work_done: str(b.work_done, 4000), findings: str(b.findings, 4000), outcome, next_steps: nextSteps, agent_ticket: ticket, went, visit_day: vd.day, visit_day_flag: vd.flag,
    client_reported_at: str(b.client_reported_at, 40) || null, client_started_at: str(b.client_started_at, 40) || null, no_sign_reason: signoff ? '' : noSign, no_sign_note: signoff ? '' : noSignNote,
    summary: typeof b.summary === 'string' ? b.summary.slice(0, 100000) : '', display: display && display.length <= 100000 ? display : null, signoff };
  return { clean, errors };
}
// Photos attached by a visit's start or report (the A7 way: the caller's own, of the job's clinic, not attached yet), each of the step it was taken for
function attachStep(ids, u, j, type, itemId, step) {
  if (!ids || !ids.length) return [];
  for (const id of ids) { const p = q.get(`SELECT step FROM inst_photos WHERE id=?`, id); if (!p || p.step !== step) bad(PHOTO_NOT_FOUND); }
  return INST_PHOTOS.attach(ids, u.id, j.clinic_id, type, itemId);
}
// The soft flags of 10.3 on every photo of a visit (warnings only, never a refusal): outside_window when taken (the camera's time, else the
// phone's) more than 12 hours from the visit (its start to its report); received_late when it arrived on a day after visit_day + 1.
function flagVisitPhotos(vid) {
  const v = instVisit(vid), t = Date.now();
  const start = msOf(v.client_started_at) ?? msOf(v.started_at) ?? t, end = msOf(v.client_reported_at) ?? msOf(v.reported_at) ?? t;
  const lo = Math.min(start, end) - 12 * 3600e3, hi = Math.max(start, end) + 12 * 3600e3, lateAfter = addDays(v.visit_day || localDay(), 1);
  for (const p of q.all(`SELECT * FROM inst_photos WHERE (attached_type='visit' AND attached_id=?) OR (attached_type='check' AND attached_id IN (SELECT id FROM inst_visit_checks WHERE visit_id=?))`, v.id, v.id)) {
    const taken = msOf(p.exif_taken_at) ?? msOf(p.taken_at);
    q.run(`UPDATE inst_photos SET outside_window=?, received_late=? WHERE id=?`, taken != null && (taken < lo || taken > hi) ? 1 : 0, localDay(new Date(p.created_at)) > lateAfter ? 1 : 0, p.id);
  }
}
// The report written down (every row of 4.4, in the caller's transaction), whatever happens next: done at once, or kept for the coordinator.
function storeReport(j, v, c, u, { status, reason = '', late = 0, signedAt = null }) {
  const t = now(), set = { status, reported_by: u.id, reported_at: t, client_reported_at: c.client_reported_at, visit_day: c.visit_day, visit_day_flag: c.visit_day_flag,
    work_done: c.work_done, findings: c.findings, tests: c.tests, outcome: c.outcome, next_steps: c.next_steps, agent_ticket: c.agent_ticket, no_before_reason: c.no_before_reason,
    late, decision_reason: reason, updated_at: t };
  if (!v.started_at) Object.assign(set, { started_by: u.id, started_at: t, client_started_at: c.client_started_at || c.client_reported_at });
  const k = Object.keys(set);
  if (!Number(q.run(`UPDATE inst_visits SET ${k.map((x) => x + '=?').join(',')} WHERE id=? AND status=?`, ...k.map((x) => set[x]), v.id, v.status).changes)) throw new HttpError(409, 'This visit changed; reload.');
  for (const id of [u.id, ...c.went]) q.run(`INSERT OR IGNORE INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,'went',?,?)`, v.id, id, u.id, t);
  const beforeIds = attachStep(c.before, u, j, 'visit', v.id, 'before'), afterIds = attachStep(c.after, u, j, 'visit', v.id, 'after');
  // Task 12: the devices found on site: added to the clinic and to this job, then reported like the others (their client_key kept on the row)
  for (const nd of c.new_devices || []) {
    const twin = serialTwin(nd.row);
    const id = insertRow('inst_devices', { ...nd.row, clinic_id: j.clinic_id, project_id: null, possible_dup_of: twin ? twin.id : null, possible_dup_reason: twin ? `Found on site on ${jobNo(j.id)} visit ${v.seq}` : '',
      source: 'manual', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
    deviceEvent(id, 'added', { user: u, job_id: j.id, visit_id: v.id, source: 'visit', event_date: c.visit_day, client_created_at: c.client_reported_at, note: `Found on site on ${jobNo(j.id)} visit ${v.seq}` });
    q.run(`INSERT INTO inst_job_devices (job_id, device_id, note, added_by, added_at) VALUES (?,?,?,?,?)`, j.id, id, `Found on site on visit ${v.seq}`, u.id, t);
    jobEvent(j.id, 'device_added', { user: u, visit_id: v.id, note: `${deviceNo(id)} · found on site on visit ${v.seq}` });
    insertRow('inst_visit_devices', { visit_id: v.id, device_id: id, client_key: nd.client_key, result: nd.result, work_note: nd.work_note, counter_value: null, counter_unit: nd.row.counter_kind || null,
      next_service_date: nd.next_service_date, next_service_reason: nd.next_service_reason, verified_on_site: 1, firmware_after: '', left_off_unsafe: nd.left_off_unsafe, install_detail: null, not_installed_reason: '' });
  }
  for (const r of c.devices) {
    if (r.install_detail) attachStep([r.install_detail.photo_id], u, j, 'visit', v.id, 'nameplate');
    insertRow('inst_visit_devices', { visit_id: v.id, device_id: r.device_id, result: r.result, work_note: r.work_note, counter_value: r.counter_value, counter_unit: r.counter_unit,
      next_service_date: r.next_service_date, next_service_reason: r.next_service_reason, verified_on_site: r.verified_on_site, firmware_after: r.firmware_after,
      left_off_unsafe: r.left_off_unsafe, install_detail: r.install_detail ? JSON.stringify(r.install_detail) : null, not_installed_reason: r.not_installed_reason ? `${r.not_installed_reason}: ${r.not_installed_note}` : '' });
  }
  for (const p of c.parts) insertRow('inst_visit_parts', { visit_id: v.id, device_id: p.device_id, job_line_id: p.job_line_id, part: p.part, part_no: p.part_no, qty: p.qty, unit: p.unit,
    new_serial: p.new_serial, old_serial: p.old_serial, old_part: p.old_part, covered: p.covered, part_warranty_months: p.part_warranty_months, in_plan: p.in_plan, outside_reason: p.outside_reason, note: p.note });
  for (const a of c.asks) q.run(`INSERT INTO inst_visit_asks (visit_id,line_id,result,note) VALUES (?,?,?,?)`, v.id, a.line_id, a.result, a.note);
  let sort = (q.get(`SELECT MAX(sort) m FROM inst_job_lines WHERE job_id=? AND kind='ask'`, j.id).m ?? -1) + 1;
  for (const a of c.new_asks) {
    const lid = insertRow('inst_job_lines', { job_id: j.id, kind: 'ask', text: a.text, added_how: 'on_site', added_visit_id: v.id, sort: sort++, created_by: u.id, created_at: t });
    q.run(`INSERT INTO inst_visit_asks (visit_id,line_id,result,note) VALUES (?,?,?,?)`, v.id, lid, a.result, a.note);
    jobEvent(j.id, 'ask_added', { user: u, visit_id: v.id, note: a.text, detail: { line_id: lid, added_how: 'on_site' } });
  }
  for (const ch of c.checks) {
    const cid = insertRow('inst_visit_checks', { visit_id: v.id, device_id: ch.device_id, need: ch.need, result: ch.result, note: ch.note, location: ch.location, responsible: ch.responsible });
    attachStep(ch.photo_ids, u, j, 'check', cid, 'check');
  }
  if (!q.get(`SELECT 1 FROM inst_signoffs WHERE visit_id=?`, v.id)) {
    const so = c.signoff;
    if (so && !so.decision_reason) {
      // the doctor's signature (14.6.8): the stored summary, its hash and the signer are the record; covered earlier visits point at it
      const sid = insertRow('inst_signoffs', { visit_id: v.id, ...so.row, collected_by: u.id, signed_at: signedAt || t, late, created_at: t, updated_at: t });
      for (const cv of so.covers || []) {
        if (Number(q.run(`UPDATE inst_signoffs SET covered_by=?, updated_at=? WHERE visit_id=? AND covered_by IS NULL AND (signature IS NULL OR signature='')`, sid, t, cv.id).changes))
          jobEvent(j.id, 'visit_covered', { user: u, visit_id: cv.id, note: `Visit ${cv.seq} confirmed by the doctor's signature on visit ${v.seq}`, detail: { by_visit: v.id, signoff_id: sid } });
      }
      jobEvent(j.id, 'visit_signed', { user: u, visit_id: v.id, client_created_at: so.row.client_signed_at, note: `Visit ${v.seq}: signed by ${so.row.signer_name} (doctor)` });
    } else if (so) {
      // a summary that does not match, or a signer who is a Roots user: the report is kept for the coordinator and the signature does not count.
      // Nothing is lost: the typed signature, the statement and the summary the phone showed stay on the job's history.
      const why = DECISION_WORD[so.decision_reason] || so.decision_reason;
      insertRow('inst_signoffs', { visit_id: v.id, statement_kind: so.row.statement_kind, statement_version: so.row.statement_version, statement: so.row.statement, signer_name: so.row.signer_name,
        signer_role: 'doctor', summary: so.row.summary, summary_hash: so.row.summary_hash, drift: so.row.drift, checks: so.row.checks, name_matches: so.row.name_matches, display: so.row.display,
        no_sign_reason: 'other', no_sign_note: `Not counted: ${why.toLowerCase()}`, collected_by: u.id, client_signed_at: so.row.client_signed_at, late, created_at: t, updated_at: t });
      jobEvent(j.id, 'signoff_held', { user: u, visit_id: v.id, note: `Visit ${v.seq}: the signature of ${so.row.signer_name} is kept, not counted (${why.toLowerCase()})`,
        detail: { reason: so.decision_reason, signer_name: so.row.signer_name, signature: so.row.signature, statement: so.row.statement, summary: so.row.summary } });
    } else {
      insertRow('inst_signoffs', { visit_id: v.id, statement_kind: STATEMENT_KIND[c.mode], summary: c.summary, summary_hash: crypto.createHash('sha256').update(c.summary).digest('hex'),
        display: c.display, no_sign_reason: c.no_sign_reason, no_sign_note: c.no_sign_note, collected_by: u.id, late, created_at: t, updated_at: t });
    }
  }
  flagVisitPhotos(v.id);
  jobEvent(j.id, 'visit_reported', { user: u, visit_id: v.id, client_created_at: c.client_reported_at, note: `Visit ${v.seq}: ${OUTCOME_WORD[c.outcome] || c.outcome}${status === 'needs_decision' ? ' — kept for the coordinator' : ''}` });
  q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
  return { before_ids: beforeIds, after_ids: afterIds };
}
// A report that waits for the coordinator (late, not booked, no longer in Installation; 6.13) is kept as ONE job event 'report_kept' holding
// the checked report and its sender, with its photos attached to that event. Nothing of it reaches the visit's rows until it is accepted
// (then storeReport writes it as the sender's), so a booked engineer's own report can still be the visit's report (fix round 1 I-3), and
// nothing is ever deleted.
// Fix round 2 N-1 (ruling): a report from someone not booked, or no longer in Installation, never changes the visit (the booked engineer keeps
// start, report and could-not, and his report replaces the waiting one). Only a late report (the job finished or cancelled meanwhile, or the
// visit cancelled or could not happen) puts the visit into "Needs decision".
const ARRIVAL_ONLY = ['not_booked', 'left_installation'];
function keepReport(j, v, c, u, { reason, late }) {
  const t = now();
  if (!ARRIVAL_ONLY.includes(reason) && !Number(q.run(`UPDATE inst_visits SET status='needs_decision', decision_reason=?, late=?, updated_at=? WHERE id=? AND status=?`, reason, late, t, v.id, v.status).changes))
    throw new HttpError(409, 'This visit changed; reload.');
  const eid = jobEvent(j.id, 'report_kept', { user: u, visit_id: v.id, client_created_at: c.client_reported_at, note: `Visit ${v.seq}: report from ${u.name} kept for the coordinator (${(DECISION_WORD[reason] || reason).toLowerCase()})`,
    detail: { reporter: u.id, reason, clean: c } });
  const beforeIds = attachStep(c.before, u, j, 'job_event', eid, 'before'), afterIds = attachStep(c.after, u, j, 'job_event', eid, 'after');
  for (const r of c.devices) if (r.install_detail) attachStep([r.install_detail.photo_id], u, j, 'job_event', eid, 'nameplate');
  for (const ch of c.checks) attachStep(ch.photo_ids, u, j, 'job_event', eid, 'check');
  q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
  return { before_ids: beforeIds, after_ids: afterIds };
}
// The kept report still waiting for a decision: the newest 'report_kept' event of the visit that no 'report_kept_closed' event closed (closed
// when accepted, kept cancelled, or replaced by the booked engineer's own report)
const keptReport = (vid) => {
  const e = q.get(`SELECT * FROM inst_job_events e WHERE e.visit_id=? AND e.action='report_kept' AND NOT EXISTS (SELECT 1 FROM inst_job_events x WHERE x.visit_id=e.visit_id
    AND x.action='report_kept_closed' AND json_extract(x.detail,'$.kept')=e.id) ORDER BY e.id DESC LIMIT 1`, vid);
  if (!e) return null; try { return { id: e.id, created_at: e.created_at, detail: JSON.parse(e.detail) }; } catch { return null; }
};
const closeKept = (j, v, k, u, how) => jobEvent(j.id, 'report_kept_closed', { user: u, visit_id: v.id, note: `Report from ${whoName(k.detail.reporter)}: ${how}`, detail: { kept: k.id, how } });
// applyReport(job, visit, clean, user, mails): every effect of 14.6.7 in the caller's transaction, read from the stored report rows (so the
// coordinator's later "Accept" applies exactly what was sent). user: the one whose action this is (the reporter, or the coordinator accepting).
// The sign-off part is Task 12's: no visit is signed here, so a finished job waits for sign-off.
function applyReport(j0, v, _clean, user, mails) {
  const t = now(), j = instJob(j0.id), mode = visitMode(j), day = v.visit_day || localDay(), cl = clinicById(j.clinic_id) || {}, reporter = userRow(v.reported_by) || user;
  const ev = { job_id: j.id, visit_id: v.id, user: reporter, source: 'visit', event_date: day }, tag = `${jobNo(j.id)} visit ${v.seq}`;
  const went = visitPeople(v.id, 'went').map((p) => p.name);
  // R1: this visit's alerts (booked for you, ask to move, could not, needs decision) clear before anything is told
  clearMajor('inst_visit', v.id);
  const serviced = [];
  for (const r of q.all(`SELECT * FROM inst_visit_devices WHERE visit_id=? ORDER BY id`, v.id)) {
    const dv = deviceById(r.device_id); if (!dv) continue;
    const upd = {}; let action = null, note = '';
    if (mode === 'work') {
      if (SERVICED_RESULTS.includes(r.result)) { upd.last_service_date = day; if (r.next_service_date) upd.next_service_date = r.next_service_date; serviced.push(dv.id); }
      if (r.counter_value != null) upd.last_counter = r.counter_value;
      if (r.firmware_after) upd.firmware = r.firmware_after;
      if (r.verified_on_site) Object.assign(upd, { verified_by: reporter.id, verified_at: t, verified_how: 'visit', verified_visit_id: v.id });
      // fix round 1 M-2 (6.12): Removed, with its reason; its open device alert stops (as the status route clears it)
      if (r.result === 'removed') { Object.assign(upd, { status: 'removed', status_note: `Removed on ${tag}: ${r.work_note}` }); clearMajor('inst_device', dv.id); }
      action = r.result === 'fixed' || r.result === 'temporary' ? 'repaired' : r.result === 'removed' ? 'status' : j.kind === 'service' && SERVICED_RESULTS.includes(r.result) ? 'serviced' : 'checked';
      note = `${WORK_RESULTS[r.result]} on ${tag}${r.work_note ? ': ' + r.work_note : ''}`;
    } else if (mode === 'install' && r.result === 'installed') {
      const x = (() => { try { return JSON.parse(r.install_detail || '{}') || {}; } catch { return {}; } })();
      Object.assign(upd, { status: 'in_use', install_date: day, installed_by: 'mkroots', installer_names: went.join(', '), power_protection: x.power_protection || dv.power_protection,
        earthing_checked: x.earthing_checked || dv.earthing_checked, water_source: x.water_source || dv.water_source, verified_by: reporter.id, verified_at: t, verified_how: 'visit', verified_visit_id: v.id });
      if (x.firmware) upd.firmware = x.firmware;
      if (r.next_service_date) upd.next_service_date = r.next_service_date;
      if (x.serial && serialKey(x.serial) !== dv.serial_key) {
        Object.assign(upd, { serial: x.serial, serial_key: serialKey(x.serial), serial_unknown: 0 });
        const twin = serialTwin({ serial_key: upd.serial_key, brand: dv.brand }, dv.id); // the duplicate guard as a flag, never a refusal (14.6.7)
        if (twin) Object.assign(upd, { possible_dup_of: twin.id, possible_dup_reason: `Serial read on site on ${tag}` });
        deviceEvent(dv.id, 'edited', { ...ev, note: `Serial read from the nameplate on ${tag}`, detail: diffOf(dv, upd, ['serial']) });
      }
      action = 'installed'; note = `Installed on ${tag}${went.length ? ' by ' + went.join(', ') : ''}`;
    } else if (mode === 'install' && r.result === 'not_installed' && v.outcome === 'installed') {
      // 4.4: an install visit reported Installed releases each device it did not install, so it can go on a later installation (6.12)
      q.run(`UPDATE inst_job_devices SET removed_at=?, removed_by=?, note=? WHERE job_id=? AND device_id=? AND removed_at IS NULL`, t, reporter.id, `Not installed on visit ${v.seq}: ${r.not_installed_reason}`, j.id, dv.id);
      jobEvent(j.id, 'device_removed', { user: reporter, visit_id: v.id, note: `${deviceNo(dv.id)} · not installed on visit ${v.seq}: ${r.not_installed_reason}` });
      action = 'not_installed'; note = `Not installed on ${tag}: ${r.not_installed_reason}`;
    }
    if (r.left_off_unsafe) Object.assign(upd, { status: 'out_of_service', status_note: `Left switched off — not safe (${tag})` });
    if (Object.keys(upd).length) updateRow('inst_devices', dv.id, { ...upd, updated_by: reporter.id, updated_at: stampAfter(dv.updated_at) });
    if (action) deviceEvent(dv.id, action, { ...ev, note, detail: diffOf(dv, { ...dv, ...upd }, ['status', 'last_service_date', 'next_service_date', 'install_date', 'last_counter', 'firmware']) });
    if (upd.status === 'in_use' || (mode === 'install' && r.result === 'installed')) {
      // install-based warranties start on the visit's day (7.1); handover-based ones when the hand-over is signed (Task 12)
      for (const w of q.all(`SELECT * FROM inst_warranties WHERE device_id=? AND status='active' AND basis='install' ORDER BY id`, dv.id)) {
        const end = w.months ? warrantyEnd(day, w.months) : w.end_date;
        if (w.start_date === day && w.end_date === end) continue;
        q.run(`UPDATE inst_warranties SET start_date=?, end_date=?, updated_by=?, updated_at=? WHERE id=?`, day, end, reporter.id, stampAfter(w.updated_at), w.id);
        deviceEvent(dv.id, 'warranty_started', { ...ev, note: `Warranty started ${fmtDay(day)}${end ? `, ends ${fmtDay(end)}` : ''} (installed on ${tag})`, detail: { warranty_id: w.id, ...diffOf(w, { start_date: day, end_date: end }, ['start_date', 'end_date']) } });
      }
    }
    if (r.left_off_unsafe) {
      deviceEvent(dv.id, 'status', { ...ev, note: `Left switched off — not safe (${tag})` });
      clearMajor('inst_device', dv.id);
      keepMail(mails, instNotify(coordinatorIds(), 'inst_device', `Left switched off — not safe: ${deviceNo(dv.id)} at ${cl.name}`, `${tag}${r.work_note ? ' · ' + r.work_note : ''}`, instLink.register(`device=${dv.id}`), user.id,
        { major: true, deferEmail: true, entity: ['inst_device', dv.id] }));
    }
  }
  // a check site visit: one history line per device with points, nothing else on the device changes
  if (mode === 'check') {
    for (const g of q.all(`SELECT device_id, SUM(result='ok') ok, SUM(result='needs_fix') fix FROM inst_visit_checks WHERE visit_id=? AND device_id IS NOT NULL GROUP BY device_id ORDER BY device_id`, v.id))
      deviceEvent(g.device_id, 'site_checked', { ...ev, note: `Site points checked: ${g.ok} OK, ${g.fix} to fix` });
  }
  // Task 13: the points to fix go back at once, signed or not (6.11 step 8): Site's as one request, the clinic's to the coordinator
  sendFindings(j, v, reporter, mails);
  // parts: plan lines used; part warranties; parts outside the plan told to whoever approved it
  const outside = [];
  for (const p of q.all(`SELECT * FROM inst_visit_parts WHERE visit_id=? ORDER BY id`, v.id)) {
    if (p.job_line_id) {
      const l = q.get(`SELECT * FROM inst_job_lines WHERE id=?`, p.job_line_id);
      if (l && l.state !== 'used') {
        q.run(`UPDATE inst_job_lines SET state='used', updated_by=?, updated_at=? WHERE id=?`, reporter.id, t, l.id);
        clearMajor('inst_line', l.id);
        jobEvent(j.id, 'line_state', { user: reporter, visit_id: v.id, note: `${l.text}: ${STATE_WORD[l.state] || '—'} → Used (visit ${v.seq})`, detail: { line_id: l.id, from: l.state, to: 'used' } });
      }
    } else outside.push(p);
    if (p.device_id) deviceEvent(p.device_id, 'part_replaced', { ...ev, note: `${p.part} × ${p.qty} ${p.unit}${p.new_serial ? ' · new serial ' + p.new_serial : ''}${p.in_plan ? '' : ' (not in the plan: ' + p.outside_reason + ')'}` });
    if (p.part_warranty_months && p.device_id) {
      const wid = insertRow('inst_warranties', { device_id: p.device_id, kind: 'part', provider: '', basis: 'manual', start_date: day, months: p.part_warranty_months,
        end_date: warrantyEnd(day, p.part_warranty_months), scope: 'parts_only', terms: p.part, visit_part_id: p.id, status: 'active', created_by: reporter.id, created_at: t, updated_by: reporter.id, updated_at: t });
      deviceEvent(p.device_id, 'warranty_added', { ...ev, note: `Part warranty: ${p.part}, ${p.part_warranty_months} months`, detail: { warranty_id: wid } });
    }
  }
  if (outside.length) {
    const decider = (planOf(v.plan_id || j.approved_plan_id) || {}).decided_by;
    keepMail(mails, instNotify(decider ? [decider] : coordinatorIds(), 'inst_job', `Part used outside the plan: ${jobNo(j.id)}`, outside.map((p) => `${p.part} — ${p.outside_reason}`).join('\n'),
      instLink.job(j.id), user.id, { deferEmail: true, entity: ['inst_job', j.id] }));
  }
  // open service-due reminders whose every device was serviced on this visit close as "already done" (7.4)
  if (serviced.length) {
    for (const a of q.all(`SELECT DISTINCT a.* FROM inst_alerts a JOIN inst_alert_items i ON i.alert_id=a.id WHERE a.kind='service_due' AND a.status='open' AND i.device_id IN (SELECT value FROM json_each(?))`, JSON.stringify(serviced))) {
      if (!q.all(`SELECT device_id FROM inst_alert_items WHERE alert_id=?`, a.id).every((x) => serviced.includes(x.device_id))) continue;
      if (Number(q.run(`UPDATE inst_alerts SET status='handled', outcome='already_done', outcome_note=?, job_id=?, handled_by=?, handled_at=? WHERE id=? AND status='open'`, `Serviced on ${tag}`, j.id, reporter.id, t, a.id).changes)) clearMajor('inst_alert', a.id);
    }
  }
  // Task 12: a signed hand-over sets the handover date and starts handover-based warranties (on the visit's day); the earlier visits this
  // signature covers count as signed now: their alerts clear, the coordinator is told, and a covered install visit is handed over too (today)
  if (visitSigned(v.id)) startHandoverWarranties(j, v, day, reporter);
  const own = q.get(`SELECT id FROM inst_signoffs WHERE visit_id=?`, v.id);
  for (const w of own ? q.all(`SELECT w.* FROM inst_signoffs s JOIN inst_visits w ON w.id=s.visit_id WHERE s.covered_by=? ORDER BY w.seq`, own.id) : []) {
    clearMajor('inst_visit', w.id);
    startHandoverWarranties(j, w, day, reporter);
    keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Covered by the sign-off of visit ${v.seq}: ${jobNo(j.id)} visit ${w.seq}`, `${(q.get(`SELECT signer_name FROM inst_signoffs WHERE visit_id=?`, v.id) || {}).signer_name || ''} (doctor)`,
      instLink.job(j.id), user.id, { deferEmail: true, entity: ['inst_visit', w.id] }));
  }
  // the job: Done when the work is finished and every done visit is signed; Waiting for sign-off when finished but unsigned; else Needs another visit
  const finished = FINISHED_OUTCOMES.includes(v.outcome), signed = jobSignedOut(j.id);
  const target = finished ? (signed ? 'done' : 'signoff_wait') : 'follow_up';
  const busy = q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND id<>? AND status IN ('booked','on_site')`, j.id, v.id);
  if (!JOB_FINAL.includes(j.status) && j.status !== target && !busy && (JOB_MOVES[j.status] || []).includes(target)) {
    if (!moveJob(j, target, { set: target === 'done' ? { done_at: t } : {} })) throw new HttpError(409, 'This job changed; reload.');
  }
  const nj = instJob(j.id), link = instLink.job(j.id), opts = { deferEmail: true, entity: ['inst_job', j.id] }, so = q.get(`SELECT * FROM inst_signoffs WHERE visit_id=?`, v.id) || {};
  const missing = !visitSigned(v.id), why = so.no_sign_reason ? `Sign-off missing — ${NO_SIGN[so.no_sign_reason]}` : '';
  if (nj.status === 'done') {
    const word = JOB_WORD(nj, jobExtras(nj)), title = `${jobNo(j.id)} ${word.replace(/^Done/, 'done')}`;
    keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', title, OUTCOME_WORD[v.outcome], link, user.id, opts));
    // Task 12 fix round 1 M-8: a coordinator who also sent the job has just been told; one note, not two
    if (!coordinatorIds().includes((senderOf(nj) || {}).id)) tellSender(nj, title, callNoteText(nj), user, mails);
    if (j.kind === 'site_visit' && j.project_id) { const pr = q.get(`SELECT id, name, department_id FROM projects WHERE id=?`, j.project_id); if (pr) keepMail(mails, instNotify(deptHeads(pr.department_id), 'inst_visit', `Installation visit ${j.site_visit_no} done: ${pr.name}`, '', instLink.stages(pr.id), user.id, opts)); }
  } else if (nj.status === 'signoff_wait') keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Waiting for sign-off: ${jobNo(j.id)}`, [OUTCOME_WORD[v.outcome], why].filter(Boolean).join(' · '), link, user.id, opts));
  else if (nj.status === 'follow_up') keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Needs another visit: ${jobNo(j.id)}${missing ? ' · Sign-off missing' : ''}`, [OUTCOME_WORD[v.outcome], v.next_steps].filter(Boolean).join(' · '), link, user.id, opts));
  log(user, 'inst_visit_reported', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${tag}: ${OUTCOME_WORD[v.outcome] || v.outcome}` });
}

// bookVisit(user, job, {date, time_from, time_to, people, note, duration_hours}, mails) -> {visit, warnings, mail} (14.6.6), in the caller's
// transaction: the coordinator's sheet and "Approve and book". Warnings never refuse: parts not in hand, an engineer already booked that day,
// a date after the job's Visit by / Check before.
function bookVisit(u, j, b0, mails = []) {
  const b = b0 && typeof b0 === 'object' ? b0 : {};
  if (!['approved', 'follow_up'].includes(j.status)) throw new HttpError(409, `A visit cannot be booked while the job is ${JOB_BASE[j.status] || j.status}.`);
  const p = planOf(j.approved_plan_id);
  if (!p) throw new HttpError(409, 'Approve a plan first.');
  if (p.no_visit) throw new HttpError(409, 'This job was solved by phone: there is no visit to book.');
  if (visitsLeft(j) < 1) throw new HttpError(409, 'Every visit of the approved plan is used. Send a plan for the next visit.');
  const date = optDate(b.date, 'Visit date'); if (!date) bad('Choose the visit date.');
  if (date < localDay()) bad('The visit date is in the past.');
  const from = planTime(b.time_from), to = planTime(b.time_to);
  if (from && to && to <= from) bad('The visit ends before it starts.');
  const people = readPeople(b.people), note = str(b.note, 1000);
  let hours = p.duration_hours;
  if (b.duration_hours !== undefined && b.duration_hours !== null && b.duration_hours !== '') {
    hours = Number(westernDigits(String(b.duration_hours)));
    if (!(hours > 0) || hours > 24 || Math.round(hours * 100) / 100 !== hours) bad('Expected hours on site are above 0 and at most 24.');
  }
  const t = now(), seq = (q.get(`SELECT MAX(seq) m FROM inst_visits WHERE job_id=?`, j.id).m || 0) + 1;
  const vid = insertRow('inst_visits', { job_id: j.id, seq, plan_id: p.id, status: 'booked', planned_date: date, time_from: from, time_to: to, duration_hours: hours, book_note: note,
    booked_by: u.id, booked_at: t, created_at: t, updated_at: t });
  for (const id of people) q.run(`INSERT INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,'booked',?,?)`, vid, id, u.id, t);
  if (!moveJob(j, 'scheduled')) throw new HttpError(409, 'This job changed; reload.');
  // R1: "Book the visit" (and the alerts of a visit that could not happen) clear before anyone is told of the booking
  clearMajor('inst_book', p.id);
  for (const w of q.all(`SELECT id FROM inst_visits WHERE job_id=? AND status='could_not'`, j.id)) clearMajor('inst_visit', w.id);
  const warnings = [], names = peopleNames(people);
  const waiting = q.all(`SELECT state FROM inst_job_lines WHERE job_id=? AND kind='part' AND (state IN ('to_order','ordered','unavailable') OR (state='needed' AND source IN ('to_order','agent'))) ORDER BY sort, id`, j.id);
  if (waiting.length) warnings.push(`Parts not in hand: ${waiting.length} line${waiting.length === 1 ? '' : 's'} (${[...new Set(waiting.map((r) => STATE_WORD[r.state].toLowerCase()))].join(', ')})`);
  for (const id of people) {
    const n = q.get(`SELECT COUNT(*) n FROM inst_visit_people p JOIN inst_visits v ON v.id=p.visit_id WHERE p.user_id=? AND p.role='booked' AND p.removed_at IS NULL AND v.status IN ('booked','on_site')
      AND v.planned_date=? AND v.id<>?`, id, date, vid).n;
    if (n) warnings.push(`${firstName(whoName(id))} already has ${n} visit${n === 1 ? '' : 's'} that day`);
  }
  if (j.due_by && date > j.due_by) warnings.push(`Visit date is after ${j.due_reason === 'warranty_end' ? 'Check before' : 'Visit by'} (${fmtDmy(j.due_by)})`);
  const cl = clinicById(j.clinic_id), when = visitWhen(date, from), link = instLink.job(j.id), nj = instJob(j.id);
  keepMail(mails, instNotify(people, 'inst_visit', `Visit booked for you: ${cl.name}, ${when}`, `${jobNo(j.id)} · ${j.title}${note ? ' · ' + note : ''}`, link, u.id, { major: true, deferEmail: true, entity: ['inst_visit', vid] }));
  tellSender(nj, `Visit booked — tell the doctor: ${when} (${names.join(', ')})`, callNoteText(nj), u, mails);
  if (j.kind === 'site_visit' && j.project_id) {
    const pr = q.get(`SELECT id, name, department_id FROM projects WHERE id=?`, j.project_id);
    if (pr) keepMail(mails, instNotify(deptHeads(pr.department_id), 'inst_visit', `Installation visit ${j.site_visit_no} booked: ${pr.name}, ${when}`, 'Please have the site ready.', instLink.stages(pr.id), u.id, { deferEmail: true, entity: ['inst_visit', vid] }));
  }
  if (u.role === 'ceo') keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Booked by the CEO (as a stand-in): ${jobNo(j.id)}, ${when}, ${names.join(', ')}`, cl.name, link, u.id, { deferEmail: true, entity: ['inst_visit', vid] }));
  jobEvent(j.id, 'visit_booked', { user: u, visit_id: vid, note: `Visit ${seq}: ${when}${to ? '–' + to : ''} · ${names.join(', ')}${note ? ' · ' + note : ''}` });
  log(u, 'inst_visit_booked', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} visit ${seq}: ${when}` });
  return { visit: vid, warnings, mail: () => sendLater(mails) };
}
const overOnly = (u) => { if (!instAdmin(u)) { if (jobsAccess(u)) forbid(ONLY_OVER); forbid(INST_NO_TOOL); } };
// a visit's own neighbours to tell: the sender (Reception) and, for a site visit, the project's department heads
function tellAround(j, title, u, mails, entity) {
  const nj = instJob(j.id); tellSender(nj, title, callNoteText(nj), u, mails);
  if (j.kind === 'site_visit' && j.project_id) {
    const pr = q.get(`SELECT id, name, department_id FROM projects WHERE id=?`, j.project_id);
    if (pr) keepMail(mails, instNotify(deptHeads(pr.department_id), 'inst_visit', `${title} (${pr.name})`, '', instLink.stages(pr.id), u.id, { deferEmail: true, entity }));
  }
}

// POST /api/inst/jobs/:id/visits (canBook): book a visit (5.5, 6.6)
route('POST', '/api/inst/jobs/:id/visits', (ctx) => {
  const u = ctx.user; overOnly(u);
  const mails = [];
  const r = tx(() => bookVisit(u, instJob(int(ctx.params.id)), ctx.body || {}, mails));
  sendLater(mails);
  return { id: r.visit, visit_id: r.visit, warnings: r.warnings };
});

// GET /api/inst/visits?mine=1&from=&to=&job=&id= (Eng, Over): the visits, by day
route('GET', '/api/inst/visits', (ctx) => {
  const u = ctx.user; instJobs(u);
  const sp = new URL(ctx.req.url, 'http://x').searchParams, where = ['1=1'], ps = [];
  if (sp.get('id')) { where.push('v.id=?'); ps.push(int(sp.get('id'))); }
  if (sp.get('job')) { where.push('v.job_id=?'); ps.push(int(sp.get('job'))); }
  if (sp.get('mine') === '1') { where.push(`EXISTS (SELECT 1 FROM inst_visit_people p WHERE p.visit_id=v.id AND p.user_id=? AND p.removed_at IS NULL)`); ps.push(u.id); }
  const from = dateIn(sp.get('from')), to = dateIn(sp.get('to'));
  if (from) { where.push('v.planned_date>=?'); ps.push(from); }
  if (to) { where.push('v.planned_date<=?'); ps.push(to); }
  return { visits: q.all(`SELECT v.*, j.clinic_id, j.title FROM inst_visits v JOIN inst_jobs j ON j.id=v.job_id WHERE ${where.join(' AND ')} ORDER BY v.planned_date, v.time_from, v.id LIMIT 300`, ...ps)
    .map((v) => ({ id: v.id, job_id: v.job_id, job_no: jobNo(v.job_id), title: v.title, clinic: (clinicById(v.clinic_id) || {}).name || '', seq: v.seq, status: v.status, status_word: VISIT_WORD[v.status],
      planned_date: v.planned_date, time_from: v.time_from, time_to: v.time_to, when: visitWhenOf(v), people: visitPeople(v.id), went: visitPeople(v.id, 'went') })) };
});

// PATCH /api/inst/visits/:id (canBook, while booked): move or re-assign {date, time_from, time_to, people, reason}; or keep it as it is
// ({keep:true, reason}: the engineer's "ask to move" answered no). A move needs a reason and counts ("Moved 2×").
route('PATCH', '/api/inst/visits/:id', (ctx) => {
  const u = ctx.user; overOnly(u);
  const b = ctx.body || {}, mails = [];
  const out = tx(() => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id);
    if (v.status !== 'booked') throw new HttpError(409, `This visit is ${VISIT_WORD[v.status].toLowerCase()}: it cannot be moved.`);
    if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished.');
    const link = instLink.job(j.id), entity = ['inst_visit', v.id], booked = visitPeople(v.id).map((p) => p.id), tag = `${jobNo(j.id)} visit ${v.seq}`;
    if (flag(b.keep)) {
      const note = str(b.reason, 500);
      clearMajor('inst_visit', v.id);
      jobEvent(j.id, 'visit_kept', { user: u, visit_id: v.id, note: `Visit ${v.seq} stays ${visitWhenOf(v)}${note ? ' · ' + note : ''}` });
      keepMail(mails, instNotify(booked, 'inst_visit', `Visit kept: ${tag} · ${visitWhenOf(v)}`, note, link, u.id, { deferEmail: true, entity }));
      return { id: v.id, ok: true };
    }
    const date = b.date === undefined ? v.planned_date : optDate(b.date, 'Visit date'); if (!date) bad('Choose the visit date.');
    if (date !== v.planned_date && date < localDay()) bad('The visit date is in the past.');
    const from = b.time_from === undefined ? v.time_from : planTime(b.time_from), to = b.time_to === undefined ? v.time_to : planTime(b.time_to);
    if (from && to && to <= from) bad('The visit ends before it starts.');
    const people = b.people === undefined ? booked : readPeople(b.people);
    const moved = date !== v.planned_date || (from || null) !== (v.time_from || null) || (to || null) !== (v.time_to || null);
    const reason = str(b.reason, 500);
    if (moved && !reason) bad('Say why the visit moves.');
    const added = people.filter((x) => !booked.includes(x)), removed = booked.filter((x) => !people.includes(x));
    if (!moved && !added.length && !removed.length) return { id: v.id, ok: true };
    const t = now();
    if (!Number(q.run(`UPDATE inst_visits SET planned_date=?, time_from=?, time_to=?, move_count=move_count+?, move_reason=?, updated_at=? WHERE id=? AND status='booked'`,
      date, from, to, moved ? 1 : 0, moved ? reason : v.move_reason, t, v.id).changes)) throw new HttpError(409, 'This visit changed; reload.');
    for (const id of removed) q.run(`UPDATE inst_visit_people SET removed_at=?, removed_by=? WHERE visit_id=? AND user_id=? AND role='booked' AND removed_at IS NULL`, t, u.id, v.id, id);
    for (const id of added) {
      if (q.get(`SELECT 1 FROM inst_visit_people WHERE visit_id=? AND user_id=? AND role='booked'`, v.id, id)) q.run(`UPDATE inst_visit_people SET removed_at=NULL, removed_by=NULL, added_by=?, added_at=? WHERE visit_id=? AND user_id=? AND role='booked'`, u.id, t, v.id, id);
      else q.run(`INSERT INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,'booked',?,?)`, v.id, id, u.id, t);
    }
    q.run(`UPDATE inst_jobs SET updated_at=? WHERE id=?`, t, j.id);
    // R1: the ask-to-move and the old booking alerts clear, then the new news goes out
    clearMajor('inst_visit', v.id);
    const nv = instVisit(v.id), when = visitWhenOf(nv), cl = clinicById(j.clinic_id), names = peopleNames(people);
    keepMail(mails, instNotify(added, 'inst_visit', `Visit booked for you: ${cl.name}, ${when}`, `${jobNo(j.id)} · ${j.title}`, link, u.id, { major: true, deferEmail: true, entity }));
    if (moved) {
      keepMail(mails, instNotify(people.filter((x) => !added.includes(x)), 'inst_visit', `Visit moved: ${jobNo(j.id)} → ${when}`, reason, link, u.id, { deferEmail: true, entity }));
      tellAround(j, `Visit moved: ${jobNo(j.id)} → ${when}`, u, mails, entity);
    }
    keepMail(mails, instNotify(removed, 'inst_visit', `Taken off the visit: ${tag} (${visitWhenOf(v)})`, reason, link, u.id, { deferEmail: true, entity }));
    if (u.role === 'ceo') keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `${moved ? 'Moved' : 'Re-assigned'} by the CEO (as a stand-in): ${jobNo(j.id)} → ${when}, ${names.join(', ')}`, reason, link, u.id, { deferEmail: true, entity }));
    jobEvent(j.id, moved ? 'visit_moved' : 'visit_reassigned', { user: u, visit_id: v.id, note: `Visit ${v.seq}: ${moved ? `${visitWhenOf(v)} → ${when} · ${reason}` : names.join(', ')}` });
    log(u, 'inst_visit_moved', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${tag}: ${when} · ${names.join(', ')}${reason ? ' · ' + reason : ''}` });
    return { id: v.id, ok: true, move_count: nv.move_count };
  });
  sendLater(mails);
  return out;
});

// POST /api/inst/visits/:id/ask-move (a booked engineer): {reason, suggested_date}. The coordinator gets an urgent alert, cleared when the visit is
// moved or kept.
route('POST', '/api/inst/visits/:id/ask-move', (ctx) => {
  const u = ctx.user; instJobs(u);
  const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {};
  if (!isEngineer(u, 'inst_jobs') || !bookedOn(u.id, v.id)) forbid('Only an engineer booked on this visit can ask to move it.');
  if (v.status !== 'booked' || JOB_FINAL.includes(j.status)) throw new HttpError(409, 'Only a booked visit can be moved.');
  const reason = str(b.reason, 500); if (!reason) bad('Say why the visit should move.');
  const sug = optDate(b.suggested_date, 'Suggested date');
  const mails = [];
  tx(() => {
    jobEvent(j.id, 'visit_move_asked', { user: u, visit_id: v.id, note: `${reason}${sug ? ' · suggested ' + visitWhen(sug) : ''}` });
    clearMajor('inst_visit', v.id);
    keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Asked to move: ${jobNo(j.id)} visit ${v.seq}`, `${u.name}: ${reason}${sug ? ` · suggested ${visitWhen(sug)}` : ''}`, instLink.job(j.id), u.id,
      { major: true, deferEmail: true, entity: ['inst_visit', v.id] }));
  });
  sendLater(mails);
  return { id: v.id, ok: true };
});

// POST /api/inst/visits/:id/cancel (canBook): {reason}. Only a booked visit that has not started or been reported; the job goes back to
// "Approved — to book" (when no other visit of it is booked).
route('POST', '/api/inst/visits/:id/cancel', (ctx) => {
  const u = ctx.user; overOnly(u);
  const mails = [];
  tx(() => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id);
    if (v.status !== 'booked' || v.started_at || v.reported_at) throw new HttpError(409, 'Only a booked visit that has not started can be cancelled.');
    const reason = str((ctx.body || {}).reason, 500); if (!reason) bad('Say why the visit is cancelled.');
    const t = now(), booked = visitPeople(v.id).map((p) => p.id);
    if (!Number(q.run(`UPDATE inst_visits SET status='cancelled', cancel_reason=?, updated_at=? WHERE id=? AND status='booked'`, reason, t, v.id).changes)) throw new HttpError(409, 'This visit changed; reload.');
    if (j.status === 'scheduled' && !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site')`, j.id)) { if (!moveJob(j, 'approved')) throw new HttpError(409, 'This job changed; reload.'); }
    clearMajor('inst_visit', v.id);
    const link = instLink.job(j.id), entity = ['inst_visit', v.id], title = `Visit cancelled: ${jobNo(j.id)}`;
    keepMail(mails, instNotify(booked, 'inst_visit', title, `${visitWhenOf(v)} · ${reason}`, link, u.id, { deferEmail: true, entity }));
    tellAround(j, title, u, mails, entity);
    if (u.role === 'ceo') keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Cancelled by the CEO (as a stand-in): ${jobNo(j.id)}, ${visitWhenOf(v)}`, reason, link, u.id, { deferEmail: true, entity }));
    jobEvent(j.id, 'visit_cancelled', { user: u, visit_id: v.id, note: `Visit ${v.seq} (${visitWhenOf(v)}): ${reason}` });
    log(u, 'inst_visit_cancelled', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} visit ${v.seq}: ${reason}` });
  });
  sendLater(mails);
  return { ok: true };
});

// POST /api/inst/visits/:id/start (canWorkVisit; Idem): {photo_ids (before), no_before_reason, client_created_at}. booked -> on_site, "went".
// Online, an engineer not booked gets 409 NOT_BOOKED. Fix round 1 I-1 (ruling): an unbooked Start never changes the visit. An offline one
// (offline:true, the outbox) is honoured only when its sender was booked on this visit at the phone's time (client_created_at) and taken off
// later (6.13 "re-booked to someone else"): it is kept as a needs-decision arrival (a job event with its photos; the coordinator is told) and
// the visit stays as it is, so the booked engineer's Start still works.
route('POST', '/api/inst/visits/:id/start', (ctx) => {
  const u = ctx.user; if (!jobsAccess(u)) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_visit', () => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {}, t = now();
    const allowed = canWorkVisit(u, v), client = str(b.client_created_at, 40) || null, mails = [];
    if (!allowed) {
      const removedAt = (q.get(`SELECT removed_at FROM inst_visit_people WHERE visit_id=? AND user_id=? AND role='booked' AND removed_at IS NOT NULL`, v.id, u.id) || {}).removed_at;
      const phoneMs = msOf(client);
      if (!flag(b.offline) || !removedAt || phoneMs == null || phoneMs >= Date.parse(removedAt)) throw new HttpError(409, NOT_BOOKED);
      photoIdsAtMost(b.photo_ids, 8);
      const eid = jobEvent(j.id, 'visit_start_kept', { user: u, visit_id: v.id, client_created_at: client, note: `Visit ${v.seq}: started offline by ${u.name}, who had been taken off it — kept for the coordinator` });
      attachStep((b.photo_ids || []).map(int), u, j, 'job_event', eid, 'before');
      keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Report needs your decision: ${jobNo(j.id)} visit ${v.seq}`, `${u.name} started it offline after being taken off the visit`, instLink.job(j.id), u.id,
        { major: true, deferEmail: true, entity: ['inst_visit', v.id] }));
      return { body: { id: v.id, ok: true, status: v.status, message: KEPT }, after: () => sendLater(mails) };
    }
    if (JOB_FINAL.includes(j.status)) throw new HttpError(409, 'This job is finished.');
    if (j.kind === 'site_visit' && j.project_id) liveProject(j.project_id);
    photoIdsAtMost(b.photo_ids, 8);
    const ids = (b.photo_ids || []).map(int), reason = str(b.no_before_reason, 300), minB = Number(instSetting('inst_photo_min_before')) || 1;
    if (ids.length < minB && !reason && !(v.status === 'on_site')) bad(`Add at least ${minB} before photo${minB === 1 ? '' : 's'}, or say why there is none.`);
    if (v.status === 'booked') {
      if (!Number(q.run(`UPDATE inst_visits SET status='on_site', started_by=?, started_at=?, client_started_at=?, no_before_reason=?, updated_at=? WHERE id=? AND status='booked'`, u.id, t, client, reason, t, v.id).changes)) throw new HttpError(409, 'This visit changed; reload.');
      if (j.status === 'scheduled' && !moveJob(j, 'on_site')) throw new HttpError(409, 'This job changed; reload.');
    } else if (v.status !== 'on_site') throw new HttpError(409, `This visit is ${VISIT_WORD[v.status].toLowerCase()}.`);
    q.run(`INSERT OR IGNORE INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,'went',?,?)`, v.id, u.id, u.id, t);
    attachStep(ids, u, j, 'visit', v.id, 'before');
    jobEvent(j.id, 'visit_started', { user: u, visit_id: v.id, client_created_at: client, note: `Visit ${v.seq}` });
    return { body: { id: v.id, ok: true, status: instVisit(v.id).status }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/visits/:id/report (canWorkVisit, or canSendLateReport; Idem): the visit report (5.6, 6.7, 14.6.7). One item: everything checked
// first, then written at once. A second report for a visit already reported becomes a note after signature (6.13).
route('POST', '/api/inst/visits/:id/report', (ctx) => {
  const u = ctx.user;
  return idem(ctx, 'inst_visit', () => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {};
    let reason = null;
    if (!canWorkVisit(u, v)) {
      reason = canSendLateReport(u, v); // Task 4 carry: 'tools_off' is a refusal
      if (!reason || reason === 'tools_off') forbid(INST_NO_TOOL);
    }
    const mails = [];
    // M-9 (ruling): a site visit of an archived project, or a voided clinic, takes no report (6.13); a merged clinic gives way to the kept one
    clinicForWrite(j.clinic_id);
    if (j.kind === 'site_visit' && j.project_id) liveProject(j.project_id);
    // a report kept for the coordinator from someone not booked (or no longer in Installation) waits beside a live visit (N-1: the visit is not
    // changed by it); the booked engineer's own report replaces it (I-3)
    const kept = ['booked', 'on_site'].includes(v.status) && !JOB_FINAL.includes(j.status) ? keptReport(v.id) : null;
    const replaces = !!kept && !reason;
    // two reports for one visit: the first counts; this one is kept as a note after signature, with its photos (6.13). Also a second report
    // from someone not booked while one already waits.
    if (v.status === 'done' || v.status === 'needs_decision' || (kept && reason)) {
      photoIdsAtMost(b.before, 8); photoIdsAtMost(b.after, 8);
      const eid = jobEvent(j.id, 'note_after_signoff', { user: u, visit_id: v.id, client_created_at: str(b.client_reported_at, 40) || null,
        note: `A second report from ${u.name}${str(b.work_done, 2000) ? ': ' + str(b.work_done, 2000) : ''}`, detail: { second_report: true, outcome: typeof b.outcome === 'string' ? b.outcome.slice(0, 40) : null } });
      for (const step of ['before', 'after']) attachStep((b[step] || []).map(int), u, j, 'job_event', eid, step);
      return { id: v.id, ok: true, status: v.status, message: 'Kept as a note after the sign-off' };
    }
    const { clean, errors } = validateReport(j, v, b, u);
    if (errors.length) bad(errors[0]);
    const late = JOB_FINAL.includes(j.status) || !['booked', 'on_site', 'needs_decision'].includes(v.status);
    if (late) reason = 'late';
    if (reason) {
      // kept as history (one JSON job event with its photos): the coordinator accepts it (it is written and applied then) or keeps the visit
      // cancelled; the report stays either way
      const r = keepReport(j, v, clean, u, { reason, late: late ? 1 : 0 });
      clearMajor('inst_visit', v.id);
      keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Report needs your decision: ${jobNo(j.id)} visit ${v.seq}`, DECISION_WORD[reason] || '', instLink.job(j.id), u.id,
        { major: true, deferEmail: true, entity: ['inst_visit', v.id] }));
      return { body: { id: v.id, ok: true, status: instVisit(v.id).status, message: KEPT, ...r }, after: () => sendLater(mails) };
    }
    // Task 12 (14.6.8 steps 2 and 4): a summary that does not match the report, or a signer who is a Roots user: the report is stored and the
    // visit goes to the coordinator to decide; the signature does not count (the job is not signed by it). Nothing is refused, nothing is lost.
    const decision = clean.signoff ? clean.signoff.decision_reason : null;
    const r = storeReport(j, v, clean, u, decision ? { status: 'needs_decision', reason: decision } : { status: 'done' });
    if (decision) {
      // Task 13: a site visit's points to fix never wait for the coordinator's decision about the sign-off (6.11 step 8)
      sendFindings(j, instVisit(v.id), u, mails);
      clearMajor('inst_visit', v.id);
      keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Report needs your decision: ${jobNo(j.id)} visit ${v.seq}`, DECISION_WORD[decision], instLink.job(j.id), u.id,
        { major: true, deferEmail: true, entity: ['inst_visit', v.id] }));
    }
    if (replaces) {
      // the waiting report becomes a note after signature (its photos move under the note); its own event stays as history, closed
      const who = userRow(kept.detail.reporter) || {};
      const eid = jobEvent(j.id, 'note_after_signoff', { user: who.id ? who : null, visit_id: v.id, note: `The report from ${who.name || 'someone'} (${(DECISION_WORD[kept.detail.reason] || '').toLowerCase()}), kept as a note: ${kept.detail.clean.work_done || OUTCOME_WORD[kept.detail.clean.outcome] || ''}`,
        detail: { superseded_report_event: kept.id } });
      q.run(`UPDATE inst_photos SET attached_id=? WHERE attached_type='job_event' AND attached_id=?`, eid, kept.id);
      closeKept(j, v, kept, u, `replaced by the report of ${u.name}, booked on the visit`);
    }
    if (decision) return { body: { id: v.id, ok: true, status: 'needs_decision', message: KEPT, job_status: instJob(j.id).status, ...r }, after: () => sendLater(mails) };
    applyReport(j, instVisit(v.id), clean, u, mails);
    return { body: { id: v.id, ok: true, status: 'done', job_status: instJob(j.id).status, ...r }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/visits/:id/decide (Over): {decision: accept | keep_cancelled, note} for a report kept as "Needs decision". Accept applies it
// (14.6.7 effects, now); keep cancelled leaves it as history. Either way its alert clears.
route('POST', '/api/inst/visits/:id/decide', (ctx) => {
  const u = ctx.user; overOnly(u);
  const b = ctx.body || {};
  if (!['accept', 'keep_cancelled', 'needs_visit'].includes(b.decision)) bad('Choose Accept report or Keep cancelled.');
  const mails = [];
  tx(() => {
    const v = instVisit(int(ctx.params.id)), k = keptReport(v.id);
    // a late report puts the visit into Needs decision; a not-booked (or left-Installation) one waits beside the live visit (N-1)
    const arrival = !!k && ['booked', 'on_site'].includes(v.status);
    if (v.status !== 'needs_decision' && !arrival) throw new HttpError(409, 'This visit has no report waiting for a decision.');
    // Task 12 fix round 1 (M-9 ruling): a report already written to the visit (a summary that does not match, a signer who is a Roots user) is
    // never cancelled: its rows (and any device found on site) are in the register. The coordinator accepts it, or says the job needs another
    // visit (the work is recorded, the job waits for that visit, whose sign-off can cover this one).
    const held = !k && v.status === 'needs_decision' && !!v.reported_at;
    if (held && b.decision === 'keep_cancelled') throw new HttpError(409, 'This report is already written: accept it, or say the job needs another visit.');
    if (!held && b.decision === 'needs_visit') bad('Choose Accept report or Keep cancelled.');
    const note = str(b.note, 1000), t = now(), accept = b.decision === 'accept' || b.decision === 'needs_visit', j = instJob(v.job_id);
    if (accept && held) {
      // Task 12: a report stored at once for the coordinator (a summary that does not match, a signer who is a Roots user): accepted, it counts
      // as the visit's report; its signature still does not count, so the job waits for a sign-off (Sign later, or the next visit covers it)
      if (!Number(q.run(`UPDATE inst_visits SET status='done', decision_note=?, decided_by=?, decided_at=?, updated_at=? WHERE id=? AND status='needs_decision'`, note, u.id, t, t, v.id).changes))
        throw new HttpError(409, 'This visit changed; reload.');
    } else if (accept) {
      // the kept report (one JSON job event) is written now as the visit's report, by its sender, with its photos, then applied
      if (!k) throw new HttpError(409, 'The report has not arrived yet.');
      const reporter = q.get(`SELECT * FROM users WHERE id=?`, k.detail.reporter);
      q.run(`UPDATE inst_photos SET attached_type=NULL, attached_id=NULL WHERE attached_type='job_event' AND attached_id=?`, k.id);
      // fix round 1 M-9: a signature in it was given when the report arrived, not when it is accepted
      storeReport(j, v, k.detail.clean, reporter, { status: 'done', reason: k.detail.reason, late: v.late, signedAt: k.created_at });
      closeKept(j, v, k, u, 'accepted');
      q.run(`UPDATE inst_visits SET decision_note=?, decided_by=?, decided_at=?, updated_at=? WHERE id=?`, note, u.id, t, t, v.id);
    } else if (arrival) closeKept(j, v, k, u, `not accepted${note ? ': ' + note : ''}`); // the visit itself goes on as booked
    else if (!Number(q.run(`UPDATE inst_visits SET status='cancelled', decision_note=?, decided_by=?, decided_at=?, updated_at=? WHERE id=? AND status='needs_decision'`, note, u.id, t, t, v.id).changes))
      throw new HttpError(409, 'This visit changed; reload.');
    if (!accept && !arrival && k) closeKept(j, v, k, u, 'kept cancelled');
    clearMajor('inst_visit', v.id);
    if (accept) applyReport(j, instVisit(v.id), null, u, mails);
    // I-2: kept cancelled, the job is "Approved — to book" again when no other visit of it is booked or under way (as could-not does)
    else if (!arrival && ['scheduled', 'on_site'].includes(j.status) && !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site')`, j.id)) { if (!moveJob(j, 'approved')) throw new HttpError(409, 'This job changed; reload.'); }
    if (b.decision === 'needs_visit') { const nj = instJob(j.id); if (nj.status === 'signoff_wait' && !moveJob(nj, 'follow_up')) throw new HttpError(409, 'This job changed; reload.'); }
    jobEvent(j.id, 'visit_decided', { user: u, visit_id: v.id, note: `Visit ${v.seq}: ${b.decision === 'needs_visit' ? 'report accepted — the job needs another visit' : accept ? 'report accepted' : 'kept cancelled'}${note ? ' · ' + note : ''}` });
    log(u, 'inst_visit_decided', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} visit ${v.seq}: ${b.decision}` });
  });
  sendLater(mails);
  return { ok: true };
});

// POST /api/inst/visits/:id/could-not (canWorkVisit; Idem): {reason, note, photo_ids 0-2}. The visit could not happen: it uses up no approved
// visit and needs no sign-off; the job is "Approved — to book" again; the coordinator gets an urgent alert.
route('POST', '/api/inst/visits/:id/could-not', (ctx) => {
  const u = ctx.user; if (!jobsAccess(u)) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_visit', () => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {};
    if (!canWorkVisit(u, v)) throw new HttpError(409, NOT_BOOKED);
    if (!['booked', 'on_site'].includes(v.status) || JOB_FINAL.includes(j.status)) throw new HttpError(409, `This visit is ${VISIT_WORD[v.status].toLowerCase()}.`);
    if (!Object.hasOwn(COULD_NOT, b.reason)) bad('Choose why the visit could not happen.');
    const note = str(b.note, 1000); if (b.reason === 'other' && !note) bad('Say why the visit could not happen.');
    photoIdsAtMost(b.photo_ids, 2);
    const t = now(), mails = [];
    if (!Number(q.run(`UPDATE inst_visits SET status='could_not', could_not_reason=?, updated_at=? WHERE id=? AND status=?`, b.reason, t, v.id, v.status).changes)) throw new HttpError(409, 'This visit changed; reload.');
    q.run(`INSERT OR IGNORE INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,'went',?,?)`, v.id, u.id, u.id, t);
    if (['scheduled', 'on_site'].includes(j.status) && !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site')`, j.id)) { if (!moveJob(j, 'approved')) throw new HttpError(409, 'This job changed; reload.'); }
    const eid = jobEvent(j.id, 'visit_could_not', { user: u, visit_id: v.id, client_created_at: str(b.client_created_at, 40) || null, note: `Visit ${v.seq}: ${COULD_NOT[b.reason]}${note ? ' · ' + note : ''}` });
    INST_PHOTOS.attach((b.photo_ids || []).map(int), u.id, j.clinic_id, 'job_event', eid);
    clearMajor('inst_visit', v.id);
    keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Could not do the visit: ${jobNo(j.id)}`, `${u.name}: ${COULD_NOT[b.reason]}${note ? ' · ' + note : ''}`, instLink.job(j.id), u.id,
      { major: true, deferEmail: true, entity: ['inst_visit', v.id] }));
    log(u, 'inst_visit_could_not', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} visit ${v.seq}: ${COULD_NOT[b.reason]}` });
    return { body: { id: v.id, ok: true }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/visits/:id/notes (Eng, Over; Idem): a note after signature {note 1-2000, photo_ids 0-4}, shown as "Added after the doctor signed"
route('POST', '/api/inst/visits/:id/notes', (ctx) => {
  const u = ctx.user; instJobs(u);
  return idem(ctx, 'inst_visit_note', () => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {};
    if (!((v.status === 'done' && v.reported_at) || v.status === 'needs_decision')) throw new HttpError(409, 'Notes after signature are for a reported visit.');
    const note = str(b.note, 2000); if (!note) bad('Write the note.');
    photoIdsAtMost(b.photo_ids, 4);
    const eid = jobEvent(j.id, 'note_after_signoff', { user: u, visit_id: v.id, client_created_at: str(b.client_created_at, 40) || null, note });
    INST_PHOTOS.attach((b.photo_ids || []).map(int), u.id, j.clinic_id, 'job_event', eid);
    return { id: eid, ok: true };
  });
});

// POST /api/inst/jobs/:id/close (Over): {note}. "No more visits needed" on a job that needs another visit: Done when every done visit is signed,
// otherwise Waiting for sign-off.
route('POST', '/api/inst/jobs/:id/close', (ctx) => {
  const u = ctx.user; overOnly(u);
  const note = str((ctx.body || {}).note, 1000); if (!note) bad('Say why no more visits are needed.');
  const mails = [];
  tx(() => {
    const j = instJob(int(ctx.params.id));
    // fix round 1 M-4 (ruling): also an "Approved — to book" job that already has a done visit (its next visit was cancelled or could not happen)
    if (!(j.status === 'follow_up' || (j.status === 'approved' && hasDoneVisit(j.id)))) throw new HttpError(409, `Only a job that needs another visit can be closed here; this one is ${JOB_BASE[j.status]}.`);
    if (q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site','needs_decision')`, j.id)) throw new HttpError(409, 'A visit of this job is still booked or waiting for a decision.');
    const t = now(), to = jobSignedOut(j.id) ? 'done' : 'signoff_wait';
    if (!moveJob(j, to, { set: { close_note: note, ...(to === 'done' ? { done_at: t } : {}) } })) throw new HttpError(409, 'This job changed; reload.');
    jobEvent(j.id, 'closed', { user: u, note: `No more visits needed: ${note}${to === 'signoff_wait' ? ' — waiting for sign-off' : ''}` });
    log(u, 'inst_job_closed', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)}: ${note}` });
    const nj = instJob(j.id);
    if (to === 'done') { keepMail(mails, instNotify(oversightIds(), 'inst_job', `${jobNo(j.id)} closed: no more visits needed`, note, instLink.job(j.id), u.id, { deferEmail: true, entity: ['inst_job', j.id] })); tellSender(nj, `${jobNo(j.id)} done`, callNoteText(nj), u, mails); }
  });
  sendLater(mails);
  return { ok: true, status: instJob(int(ctx.params.id)).status };
});

// ---- Task 12: Sign later and Closed — not signed (4.8, 6.8 step 7, 14.6.8)
const SIGN_LATER_DAYS = 7;
// who may collect a signature later: an engineer recorded as "went" on the visit, or the coordinator or the CEO (4.8)
const canSignLater = (u, v) => instAdmin(u) || (isEngineer(u, 'inst_jobs') && bookedOn(u.id, v.id, ['went']));
const signLaterOpen = (v) => !!v.visit_day && localDay() <= addDays(v.visit_day, SIGN_LATER_DAYS);
// POST /api/inst/visits/:id/signoff (went or Over; Idem): Sign later. The summary is rebuilt from the stored report and the stored display values;
// signed_later=1, the reason why the doctor could not sign is kept; the coordinator is told; the job is Done when every done visit then counts as
// signed. A signed hand-over starts its handover-based warranties today (the day the doctor signs).
route('POST', '/api/inst/visits/:id/signoff', (ctx) => {
  const u = ctx.user; if (!jobsAccess(u)) forbid(INST_NO_TOOL);
  return idem(ctx, 'inst_visit', () => {
    const v = instVisit(int(ctx.params.id)), j = instJob(v.job_id), b = ctx.body || {};
    if (!canSignLater(u, v)) forbid('Only someone who went on this visit can collect the signature later.');
    if (v.status !== 'done') throw new HttpError(409, 'Only a reported visit can be signed later.');
    if (!signLaterOpen(v)) throw new HttpError(409, `Sign later closed ${SIGN_LATER_DAYS} days after the visit.`);
    const so = q.get(`SELECT * FROM inst_signoffs WHERE visit_id=?`, v.id);
    if (!so || countsAsSigned(so)) throw new HttpError(409, 'This visit is already signed.');
    if (['closed_unsigned', 'declined', 'cancelled'].includes(j.status)) throw new HttpError(409, `This job is ${JOB_BASE[j.status].toLowerCase()}: it can no longer be signed.`);
    const { name, sig, stmt, version } = checkSigner(b, statementKind(j), []);
    if (signerIsUser(name)) bad("This is the name of an MK Roots user. The doctor or the clinic's staff must sign.");
    const display = storedDisplay(j, v, so), summary = signoffSummary(storedReport(v), display);
    // fix round 1 M-2: the summary the doctor read is required, and must be the one Roots rebuilds from the stored report
    if (typeof b.summary !== 'string' || !b.summary) bad('The summary the doctor read is missing. Reload.');
    if (b.summary !== summary) throw new HttpError(409, 'This visit changed; reload.');
    const matches = nameMatches(j, name), t = now(), today = localDay();
    const checks = signoffChecks(j, v, { name, matches, later: true, shownAt: str(b.client_shown_at, 40), signedAt: str(b.client_signed_at, 40) });
    const set = { statement_kind: statementKind(j), statement_version: version, statement: stmt, signer_name: name, signer_role: 'doctor', signature: sig, summary,
      summary_hash: crypto.createHash('sha256').update(summary).digest('hex'), checks: JSON.stringify(checks), name_matches: matches, remark: str(b.remark, 500), signed_later: 1,
      collected_by: u.id, signed_at: t, client_signed_at: str(b.client_signed_at, 40) || null, display: JSON.stringify(display), updated_at: t };
    const k = Object.keys(set);
    // the row had no signature: what it held before (the summary the phone showed at the report) stays on the job's history
    if (!Number(q.run(`UPDATE inst_signoffs SET ${k.map((x) => x + '=?').join(',')} WHERE id=? AND (signature IS NULL OR signature='') AND covered_by IS NULL`, ...k.map((x) => set[x]), so.id).changes))
      throw new HttpError(409, 'This visit is already signed.');
    const mails = [];
    jobEvent(j.id, 'visit_signed_later', { user: u, visit_id: v.id, client_created_at: set.client_signed_at, note: `Visit ${v.seq}: signed later by ${name} (doctor), collected by ${u.name}`,
      detail: { earlier_summary_hash: so.summary_hash, earlier_no_sign_reason: so.no_sign_reason } });
    startHandoverWarranties(j, v, today, u);
    clearMajor('inst_visit', v.id);
    if (j.status === 'signoff_wait' && jobSignedOut(j.id) && !q.get(`SELECT 1 FROM inst_visits WHERE job_id=? AND status IN ('booked','on_site','needs_decision')`, j.id)) {
      if (!moveJob(j, 'done', { set: { done_at: t } })) throw new HttpError(409, 'This job changed; reload.');
    }
    const nj = instJob(j.id), link = instLink.job(j.id);
    keepMail(mails, instNotify(coordinatorIds(), 'inst_visit', `Signature collected later: ${jobNo(j.id)} visit ${v.seq}`, `${name} (doctor) · collected by ${u.name}`, link, u.id, { deferEmail: true, entity: ['inst_visit', v.id] }));
    if (nj.status === 'done' && !coordinatorIds().includes((senderOf(nj) || {}).id)) tellSender(nj, `${jobNo(j.id)} ${JOB_WORD(nj, jobExtras(nj)).replace(/^Done/, 'done')}`, callNoteText(nj), u, mails);
    log(u, 'inst_visit_signed_later', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)} visit ${v.seq}: ${name} (doctor)` });
    return { body: { id: v.id, ok: true, job_status: nj.status }, after: () => sendLater(mails) };
  });
});

// POST /api/inst/jobs/:id/close-unsigned (the coordinator or the CEO; the CEO only when inst_close_unsigned_by='ceo'; owner's answer Q13 (a)):
// {reason, note}. Only from Waiting for sign-off. Closed — not signed is final and never Done; unsigned visits keep "Sign-off missing";
// handover-based warranties stay "Start date missing". The other of the two is told, and the engineers who went; the sender gets the word.
route('POST', '/api/inst/jobs/:id/close-unsigned', (ctx) => {
  const u = ctx.user; overOnly(u);
  if (instSetting('inst_close_unsigned_by') === 'ceo' && u.role !== 'ceo') forbid('Only the CEO can close a job without sign-off (Setup).');
  const b = ctx.body || {};
  if (!Object.hasOwn(UNSIGNED_WORD, b.reason)) bad('Choose why the doctor did not sign.');
  const note = str(b.note, 1000); if (!note) bad('Write a note.');
  const mails = [];
  tx(() => {
    const j = instJob(int(ctx.params.id));
    if (j.status !== 'signoff_wait') throw new HttpError(409, 'Only a job waiting for sign-off can be closed without it.');
    const t = now();
    if (!moveJob(j, 'closed_unsigned', { set: { unsigned_reason: b.reason, close_note: note, closed_by: u.id, closed_at: t } })) throw new HttpError(409, 'This job changed; reload.');
    // its sign-off reminders end (inst_visit)
    for (const w of q.all(`SELECT id FROM inst_visits WHERE job_id=?`, j.id)) clearMajor('inst_visit', w.id);
    jobEvent(j.id, 'closed_unsigned', { user: u, note: `Closed — not signed (${UNSIGNED_WORD[b.reason]}): ${note}` });
    log(u, 'inst_job_closed_unsigned', { entity_type: 'inst_job', entity_id: j.id, department_id: instHomeId(), detail: `${jobNo(j.id)}: ${UNSIGNED_WORD[b.reason]} · ${note}` });
    const nj = instJob(j.id), other = u.role === 'ceo' ? coordinatorIds() : q.all(`SELECT id FROM users WHERE active=1 AND role='ceo'`).map((r) => r.id);
    const went = q.all(`SELECT DISTINCT p.user_id FROM inst_visit_people p JOIN inst_visits w ON w.id=p.visit_id WHERE w.job_id=? AND p.role='went'`, j.id).map((r) => r.user_id);
    keepMail(mails, instNotify([...new Set([...other, ...went])], 'inst_job', `Closed — not signed: ${jobNo(j.id)}`, `${UNSIGNED_WORD[b.reason]} · ${note}`, instLink.job(j.id), u.id,
      { deferEmail: true, entity: ['inst_job', j.id] }));
    tellSender(nj, `${jobNo(j.id)}: ${JOB_WORD(nj)}`, callNoteText(nj), u, mails);
  });
  sendLater(mails);
  return { ok: true, status: instJob(int(ctx.params.id)).status };
});
// A visit's sign-off on the job page: "Signed by Dr Hany (doctor)" with the drawing and the statement, or "Covered by Dr Hany's signature on
// visit 2"; the second-look reasons and the details changed since the doctor signed
function signoffOut(so) {
  const here = typeof so.signature === 'string' && validSig(so.signature);
  let checks = []; try { checks = JSON.parse(so.checks || '[]') || []; } catch { checks = []; }
  let word = '';
  if (here) word = `Signed by ${so.signer_name} (doctor)${so.signed_later ? ' · signed later' : ''}`;
  else if (so.covered_by) { const c = q.get(`SELECT s.signer_name, w.seq FROM inst_signoffs s JOIN inst_visits w ON w.id=s.visit_id WHERE s.id=?`, so.covered_by) || {}; word = `Covered by ${c.signer_name}'s signature on visit ${c.seq}`; }
  const words = checks.map((k) => SIGN_WORD[k] || k);
  return { word, signer_name: here ? so.signer_name : '', role_word: here ? 'Doctor' : '', signature: here ? so.signature : '', statement: here ? so.statement : '', signed_at: here ? so.signed_at : null,
    remark: so.remark, signed_later: !!so.signed_later, collected_by_name: whoName(so.collected_by), checks: words, checks_word: words.length ? `Sign-off to check: ${words.join(' · ')}` : '',
    drift_word: so.drift ? `Details changed since the doctor signed: ${so.drift}` : '', no_sign_note: so.no_sign_note || '' };
}

// The job page's visits (5.2 item 7): each with its people, its report, its photos and their soft warnings (10.3), and what this person may do
function photoWarnings(j, v) {
  const rows = q.all(`SELECT * FROM inst_photos WHERE deleted_at IS NULL AND ((attached_type='visit' AND attached_id=?) OR (attached_type='check' AND attached_id IN (SELECT id FROM inst_visit_checks WHERE visit_id=?)))`, v.id, v.id);
  const out = new Set();
  if (rows.some((p) => p.source === 'gallery')) out.add('From gallery');
  if (rows.some((p) => p.outside_window)) out.add('Taken outside the visit time');
  for (const p of rows) {
    if (!p.sha256) continue;
    for (const o of q.all(`SELECT * FROM inst_photos WHERE sha256=? AND id<>? AND attached_type IS NOT NULL ORDER BY id LIMIT 20`, p.sha256, p.id)) { const oj = instPhotoJob(o); if (oj && oj.id !== j.id) out.add(`Same photo already used in ${jobNo(oj.id)}`); }
  }
  if (rows.some((p) => p.received_late)) out.add('Received more than a day after the visit');
  return [...out];
}
function visitOut(u, j, v) {
  const over = instAdmin(u), eng = isEngineer(u, 'inst_jobs'), booked = bookedOn(u.id, v.id), open = !JOB_FINAL.includes(j.status), work = canWorkVisit(u, v);
  const so = q.get(`SELECT * FROM inst_signoffs WHERE visit_id=?`, v.id), signed = visitSigned(v.id);
  const later = v.status === 'done' && !signed && !!so && signLaterOpen(v) && canSignLater(u, v) && !['closed_unsigned', 'declined', 'cancelled'].includes(j.status);
  const kept = ['booked', 'on_site', 'needs_decision'].includes(v.status) ? keptReport(v.id) : null;
  const cats = instCategories();
  const devLabel = (id) => { const dv = deviceById(id) || {}; return [deviceNo(id), (cats.get(dv.category) || {}).label || dv.category, `${dv.brand || ''} ${dv.model || ''}`.trim()].filter(Boolean).join(' · '); };
  return { id: v.id, seq: v.seq, status: v.status, status_word: VISIT_WORD[v.status], tone: VISIT_TONE[v.status], planned_date: v.planned_date, time_from: v.time_from, time_to: v.time_to,
    when: visitWhenOf(v), duration_hours: v.duration_hours, book_note: v.book_note, booked_by_name: whoName(v.booked_by), move_count: v.move_count,
    moved_word: v.move_count ? `Moved ${v.move_count}×` : '', move_reason: v.move_reason, people: visitPeople(v.id), went: visitPeople(v.id, 'went'), started_at: v.started_at,
    started_by_name: whoName(v.started_by), reported_at: v.reported_at, reported_by_name: whoName(v.reported_by), visit_day: v.visit_day, visit_day_flag: v.visit_day_flag,
    work_done: v.work_done, findings: v.findings, tests: String(v.tests || '').split(',').filter(Boolean).map((k) => VISIT_TESTS[k] || k), outcome: v.outcome,
    outcome_word: OUTCOME_WORD[v.outcome] || '', next_steps: v.next_steps, agent_ticket: v.agent_ticket, no_before_reason: v.no_before_reason,
    could_not_word: v.could_not_reason ? COULD_NOT[v.could_not_reason] || v.could_not_reason : '', cancel_reason: v.cancel_reason, late: !!v.late,
    decision_word: v.decision_reason ? DECISION_WORD[v.decision_reason] || v.decision_reason : '', decision_note: v.decision_note, decided_by_name: whoName(v.decided_by),
    // Task 12 fix round 1 (M-9): a report already written to the visit and waiting for the coordinator: Accept, or Needs another visit (never cancelled)
    held: v.status === 'needs_decision' && !!v.reported_at && !kept,
    devices: q.all(`SELECT * FROM inst_visit_devices WHERE visit_id=? ORDER BY id`, v.id).map((r) => ({ device_id: r.device_id, label: devLabel(r.device_id), result: r.result,
      result_word: WORK_RESULTS[r.result] || INSTALL_RESULTS[r.result] || r.result, work_note: r.work_note, counter_value: r.counter_value, counter_unit: r.counter_unit,
      next_service_date: r.next_service_date, next_service_reason: r.next_service_reason, verified_on_site: !!r.verified_on_site, left_off_unsafe: !!r.left_off_unsafe,
      not_installed_reason: r.not_installed_reason, install: (() => { try { return r.install_detail ? JSON.parse(r.install_detail) : null; } catch { return null; } })() })),
    parts: q.all(`SELECT * FROM inst_visit_parts WHERE visit_id=? ORDER BY id`, v.id).map((p) => ({ part: p.part, part_no: p.part_no, qty: p.qty, unit: p.unit, in_plan: !!p.in_plan,
      outside_reason: p.outside_reason, device_id: p.device_id, covered_word: PART_COVER[p.covered] || p.covered, old_part_word: OLD_PART[p.old_part] || '', part_warranty_months: p.part_warranty_months })),
    asks: q.all(`SELECT a.*, l.text, l.added_how FROM inst_visit_asks a JOIN inst_job_lines l ON l.id=a.line_id WHERE a.visit_id=? ORDER BY l.sort, l.id`, v.id)
      .map((a) => ({ line_id: a.line_id, text: a.text, result: a.result, result_word: ASK_RESULTS[a.result], note: a.note, added_word: ASK_HOW[a.added_how] || '' })),
    checks: q.all(`SELECT * FROM inst_visit_checks WHERE visit_id=? ORDER BY id`, v.id).map((c) => ({ id: c.id, label: pointLabel(c), result: c.result, result_word: CHECK_RESULTS[c.result],
      note: c.note, location: c.location, responsible_word: CHECK_WHO[c.responsible] || c.responsible, photos: instPhotoList(`p.attached_type='check' AND p.attached_id=?`, [c.id]) })),
    photos: instPhotoList(`p.attached_type='visit' AND p.attached_id=?`, [v.id]), photo_warnings: v.reported_at || v.started_at ? photoWarnings(j, v) : [],
    signed, sign_word: v.status === 'done' && !signed ? `Sign-off missing — ${(NO_SIGN[(so || {}).no_sign_reason] || 'not signed').toLowerCase()}` : '',
    signoff: so ? signoffOut(so) : null,
    // Task 12: Sign later (within 7 days, by someone who went or oversight), with the summary rebuilt from the stored report
    sign_later: later ? { kind: statementKind(j), summary: storedSummary(j, v), until: addDays(v.visit_day, SIGN_LATER_DAYS), doctor: (clinicById(j.clinic_id) || {}).doctor || '' } : null,
    notes: q.all(`SELECT e.*, u.name AS by_name FROM inst_job_events e LEFT JOIN users u ON u.id=e.user_id WHERE e.visit_id=? AND e.action='note_after_signoff' ORDER BY e.id`, v.id)
      .map((e) => ({ id: e.id, note: e.note, by_name: e.by_name || '', created_at: e.created_at, photos: instPhotoList(`p.attached_type='job_event' AND p.attached_id=?`, [e.id]) })),
    can: { start: open && work && v.status === 'booked', report: work && ['booked', 'on_site'].includes(v.status) && open, ask_move: open && eng && booked && v.status === 'booked',
      could_not: open && work && ['booked', 'on_site'].includes(v.status), move: open && over && v.status === 'booked', cancel: open && over && v.status === 'booked' && !v.started_at,
      decide: over && (v.status === 'needs_decision' || (['booked', 'on_site'].includes(v.status) && !!kept)), note: (eng || over) && ((v.status === 'done' && !!v.reported_at) || v.status === 'needs_decision'), booked,
      sign_later: later },
    // the report waiting for the coordinator (one job event until accepted), beside a live visit (N-1) or on a late one
    kept: kept ? (() => { const c = kept.detail.clean || {};
      return { by_name: whoName(kept.detail.reporter), at: kept.created_at, reason_word: DECISION_WORD[kept.detail.reason] || '', outcome_word: OUTCOME_WORD[c.outcome] || '', work_done: c.work_done || '',
        devices: (c.devices || []).length, asks: (c.asks || []).length, photos: instPhotoList(`p.attached_type='job_event' AND p.attached_id=?`, [kept.id]) }; })() : null };
}
// What the report screen fills itself from (5.6): the mode, the devices with their next service date pre-filled from the interval, the requests
// still needing a result, the plan's parts to quick-pick, the checklist, the choices and the photo minimums
function reportForm(j) {
  const mode = visitMode(j), today = localDay(), cats = instCategories();
  const devices = mode === 'check' ? [] : q.all(`SELECT d.* FROM inst_job_devices jd JOIN inst_devices d ON d.id=jd.device_id WHERE jd.job_id=? AND jd.removed_at IS NULL ORDER BY d.room COLLATE NOCASE, d.id`, j.id)
    .map((dv) => ({ id: dv.id, no: deviceNo(dv.id), label: [(cats.get(dv.category) || {}).label || dv.category, `${dv.brand} ${dv.model}`.trim()].filter(Boolean).join(' · '), room: dv.room,
      serial: dv.serial, status: dv.status, service_months: dv.service_months, counter_kind: dv.counter_kind, next_default: dv.service_months ? addMonths(today, dv.service_months) : null,
      far_after: dv.service_months ? addMonths(today, 2 * dv.service_months) : null, power_protection: dv.power_protection, earthing_checked: dv.earthing_checked, water_source: dv.water_source }));
  return { mode, mode_word: { work: 'Each device', install: 'Installing', check: 'The checklist' }[mode], outcomes: ALLOWED_OUTCOMES[mode].map((k) => [k, OUTCOME_WORD[k]]),
    results: Object.entries(mode === 'install' ? INSTALL_RESULTS : WORK_RESULTS), not_installed: Object.entries(NOT_INSTALLED), ask_results: Object.entries(ASK_RESULTS),
    old_part: Object.entries(OLD_PART), part_cover: Object.entries(PART_COVER), tests: Object.entries(VISIT_TESTS), check_results: Object.entries(CHECK_RESULTS), check_who: Object.entries(CHECK_WHO),
    no_sign: Object.entries(NO_SIGN), units: UNITS, enums: { power_protection: DEVICE_ENUMS.power_protection, earthing_checked: DEVICE_ENUMS.earthing_checked, water_source: DEVICE_ENUMS.water_source },
    next_steps_outcomes: NEXT_STEPS_OUTCOMES, devices,
    asks: asksOpen(j).map((a) => ({ id: a.id, text: a.text, added_word: ASK_HOW[a.added_how] || '', plan_answer: a.plan_answer, plan_note: a.plan_note, start: a.plan_answer === 'cannot' ? 'not_done' : '' })),
    plan_parts: planPartLines(j).map((l) => ({ line_id: l.id, text: l.text, qty: l.qty, unit: l.unit, part_no: l.part_no, device_id: l.device_id, state_word: STATE_WORD[l.state] || l.state })),
    checklist: checklistFor(j).map((l) => ({ ...l, need_word: NEED_WORD[l.need], device_no: deviceNo(l.device_id) })), needs: Object.entries(NEED_WORD),
    min_before: Number(instSetting('inst_photo_min_before')) || 1, min_after: Number(instSetting('inst_photo_min_after')) || 1, today,
    // Task 12, the hand-over screen (5.7): the statement's kind, the earlier visits still waiting for a sign-off (each with its own summary, so the
    // doctor's signature can cover it), the doctor on file (the soft name check) and the name keys of Roots' people (a Roots user cannot sign)
    statement_kind: STATEMENT_KIND[mode], doctor: (clinicById(j.clinic_id) || {}).doctor || '',
    // "Add a device found here" (work visits): the device categories with their service interval
    categories: mode === 'work' ? [...cats.values()].filter((c) => c.active).map((c) => [c.key, c.label, c.service_months]) : [],
    project_doctor: j.project_id ? (q.get(`SELECT doctor FROM projects WHERE id=?`, j.project_id) || {}).doctor || '' : '',
    unsigned: unsignedVisits(j).map((w) => ({ id: w.id, seq: w.seq, day: w.visit_day || w.planned_date, summary: storedSummary(j, w) })),
    user_keys: [...new Set(q.all(`SELECT name FROM users WHERE active=1`).map((r) => nameKey(r.name)).filter(Boolean))] };
}

// ---- the Installation demo (spec 12.2 T3, R-5, R-13): only with `--demo --inst-demo`, once (inst_demo_v1). Plain --demo and every 1.2 test see none
// of it. Order matters (Task 4 rules): Jobs goes on for Installation first, then Clinics & devices, then Service calls for Reception.
// Later tasks append their rows below, each under a comment "// Task N demo rows".
const instDemoNewProjects = []; // ids made by the demo seed; the Marketing section (defined further down) gives them their capture plans
// Task 12 demo rows: a 600x200 PNG holding only the signature line (the size typedSigOk accepts), made with zlib, for the demo's signed visits
function demoSignaturePng() {
  const zlib = require('zlib'), W = 600, H = 200, rows = [];
  for (let y = 0; y < H; y++) {
    const r = Buffer.alloc(1 + W * 4);
    if (y === 140) for (let x = 24; x < W - 24; x++) { r[1 + x * 4] = 163; r[2 + x * 4] = 154; r[3 + x * 4] = 140; r[4 + x * 4] = 255; }
    rows.push(r);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  return 'data:image/png;base64,' + png.toString('base64');
}
function seedInstDemo() {
  const dep = Object.fromEntries(q.all(`SELECT key, id FROM departments`).map((r) => [r.key, r.id]));
  if (!dep.installation || !dep.site || !dep.reception || !q.get(`SELECT id FROM users WHERE department_id=? AND role='lead'`, dep.installation)) return; // no 1.2 demo people to build on (Mona stays the lead)
  tx(() => {
    const mk = (name, email, role, depId) => { if (!q.get(`SELECT id FROM users WHERE email=?`, email)) q.run(`INSERT INTO users (name,email,password,role,department_id,created_at) VALUES (?,?,?,?,?,?)`, name, email, hashPassword('demo1234'), role, depId, now()); };
    mk('Tarek (Installation)', 'tarek@dentflow.local', 'member', dep.installation);
    mk('Hossam (Installation)', 'hossam@dentflow.local', 'member', dep.installation);
    addTool(dep.installation, 'inst_jobs');
    addTool(dep.installation, 'inst_register');
    addTool(dep.reception, 'inst_intake');
    instAfterDeptSave();
    const admin = q.get(`SELECT id FROM users WHERE role='admin'`).id;
    const p = (name, doctor, details, jobType, phase, archived) => { if (!q.get(`SELECT id FROM projects WHERE name=?`, name)) instDemoNewProjects.push(Number(q.run(`INSERT INTO projects (name,doctor,details,department_id,phase,archived,created_by,created_at,job_type) VALUES (?,?,?,?,?,?,?,?,?)`, name, doctor, details, dep.site, phase, archived, admin, now(), jobType).lastInsertRowid)); };
    p('عيادة النيل — توسعة', 'د. منى عادل', 'توسعة العيادة: غرفتان إضافيتان.', 'clinic', 'brief', 0);
    p('Lab case — Dr Salwa', 'Dr. Salwa', 'One lab case, no site visit.', 'lab', 'in_progress', 0);
    p('Old fit-out — Dr Adel', 'Dr. Adel', 'Finished fit-out, kept for the record.', 'clinic', 'delivered', 1);
    q.run(`UPDATE levels SET progress=90 WHERE name='MEP rough-in' AND project_id=(SELECT id FROM projects WHERE name='Nile Dental Center — Fit-out')`);
    // Task 6 demo rows
    // Task 7 demo rows: four clinics (Capital Dental with Installation's own project linked; Nile Dental Center linked to the Site fit-out, with a
    // quotation paper on that project; the Arabic extension with its Arabic doctor; an old clinic with no project), about 25 devices with
    // handpieces under their chairs, planned devices on Nile with expected dates, warranties ending in 12 and 40 days and one with no start date,
    // devices due for service, and one warranty card attached to a device.
    {
      // localDay() is defined further down the file (it cannot be called this early at start-up): the same local day, written out
      const t = now(), dd = new Date(), today = `${dd.getFullYear()}-${String(dd.getMonth() + 1).padStart(2, '0')}-${String(dd.getDate()).padStart(2, '0')}`;
      const sLead = (q.get(`SELECT id FROM users WHERE department_id=? AND role='lead' ORDER BY id LIMIT 1`, dep.site) || {}).id || admin;
      const proj = (name) => (q.get(`SELECT id FROM projects WHERE name=?`, name) || {}).id || null;
      const cl = (name, doctor, phone, area) => {
        const id = insertRow('inst_clinics', { kind: 'clinic', name, doctor, phone, phone_key: phoneKey(phone), area, city: 'Cairo', created_by: admin, created_at: t, updated_by: admin, updated_at: t });
        clinicEvent(id, 'added', { note: 'Demo clinic' }); return id;
      };
      const capital = cl('Capital Dental', 'Dr. Yara Fathy', '0100 555 1201', 'Heliopolis');
      const nile = cl('Nile Dental Center', 'Dr. Mona Adel', '0100 555 1202', 'Zamalek');
      const nileAr = cl('عيادة النيل — توسعة', 'د. منى عادل', '0100 555 1203', 'المعادي');
      const oldc = cl('Old Clinic — Dr Adel', 'Dr. Adel', '0100 555 1204', 'Dokki');
      const link = (pid, clinicId) => {
        if (!pid) return;
        q.run(`INSERT OR IGNORE INTO inst_project_links (project_id, clinic_id, visits, armed_at, started_at, devices_prompted_at, linked_by, linked_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
          pid, clinicId, 'on', t, projectStarted(pid) ? t : null, t, admin, t, admin, t);
        clinicEvent(clinicId, 'linked_project', { project_id: pid, note: (q.get(`SELECT name FROM projects WHERE id=?`, pid) || {}).name || '' });
      };
      const pCapital = proj('Capital Dental — Chairs & Imaging'), pNile = proj('Nile Dental Center — Fit-out');
      link(pCapital, capital); link(pNile, nile); link(proj('عيادة النيل — توسعة'), nileAr);
      let n = 0;
      const dvc = (clinicId, o) => {
        const serial = o.serial === undefined ? `DEMO-${String(++n).padStart(4, '0')}` : o.serial;
        const id = insertRow('inst_devices', { clinic_id: clinicId, project_id: o.project || null, parent_id: o.parent || null, category: o.category, brand: o.brand, model: o.model,
          serial, serial_key: serialKey(serial), serial_unknown: serial ? 0 : 1, room: o.room, status: o.status || 'in_use', delivery_date: o.delivery || null, install_date: o.install || null,
          handover_date: o.handover || null, expected_delivery_date: o.expDelivery || null, expected_install_date: o.expInstall || null, service_months: o.service ?? null,
          last_service_date: o.last || null, next_service_date: o.next || null, site_needs: o.needs || '', supplied_by: 'mkroots', source: 'manual',
          created_by: admin, created_at: t, updated_by: admin, updated_at: t });
        deviceEvent(id, 'added', { note: 'Demo device', event_date: today }); return id;
      };
      const war = (deviceId, o) => insertRow('inst_warranties', { device_id: deviceId, kind: o.kind || 'manufacturer', provider: o.provider || '', basis: o.start === null ? 'install' : 'manual',
        start_date: o.start ?? null, months: o.months ?? null, end_date: o.end ?? null, status: 'active', created_by: admin, created_at: t, updated_by: admin, updated_at: t });
      const ago = (days) => addDays(today, -days), ahead = (days) => addDays(today, days);
      // Capital Dental: four chairs with their handpieces, compressor, suction and the OPG (Installation's own project)
      for (let i = 1; i <= 4; i++) {
        const chair = dvc(capital, { category: 'chair_unit', brand: 'Planmeca', model: 'Compact i5', room: `Operatory ${i}`, project: pCapital, install: ago(400), handover: ago(398), service: 6, last: ago(150), next: ago(-30 + i * 10) });
        war(chair, { start: ago(400), months: 24, end: warrantyEnd(ago(400), 24), provider: 'Planmeca Egypt' });
        dvc(capital, { category: 'handpiece', brand: 'W&H', model: 'Synea TK-98', room: `Operatory ${i}`, parent: chair, project: pCapital, install: ago(400) });
      }
      const comp = dvc(capital, { category: 'compressor', brand: 'Cattani', model: 'AC 200', room: 'Plant room', project: pCapital, install: ago(380), service: 6, last: ago(200), next: ago(20) });
      war(comp, { start: ago(353), months: 12, end: ahead(12) }); // ends in 12 days
      const suction = dvc(capital, { category: 'suction', brand: 'Cattani', model: 'Turbo-Smart', room: 'Plant room', project: pCapital, install: ago(380), service: 6, last: ago(170), next: ahead(10) });
      war(suction, { start: ago(325), months: 12, end: ahead(40) }); // ends in 40 days
      const opg = dvc(capital, { category: 'opg', brand: 'Planmeca', model: 'ProMax 2D', room: 'X-ray room', project: pCapital, install: ago(380), service: 12, last: ago(300), next: ahead(65) });
      war(opg, { start: null, months: 24 }); // the warranty with no start date
      // Nile Dental Center: devices planned for the fit-out with their expected dates (one already passed), two delivered
      for (let i = 1; i <= 6; i++) dvc(nile, { category: 'chair_unit', brand: 'Sirona', model: 'Intego', room: `Operatory ${i}`, project: pNile, status: 'planned', serial: '', expDelivery: ahead(5 + i), expInstall: ahead(20 + i) });
      dvc(nile, { category: 'autoclave', brand: 'W&H', model: 'Lisa 22', room: 'Sterilisation', project: pNile, status: 'planned', serial: '', expDelivery: ago(3), expInstall: ahead(14) });
      dvc(nile, { category: 'compressor', brand: 'Durr', model: 'Tornado 2', room: 'Plant room', project: pNile, status: 'delivered', delivery: ago(6), expInstall: ahead(15) });
      dvc(nile, { category: 'suction', brand: 'Durr', model: 'VS 600', room: 'Plant room', project: pNile, status: 'delivered', delivery: ago(6), expInstall: ahead(15) });
      // the Arabic extension: two chairs planned
      for (let i = 1; i <= 2; i++) dvc(nileAr, { category: 'chair_unit', brand: 'Anthos', model: 'A3', room: `Operatory ${i}`, project: proj('عيادة النيل — توسعة'), status: 'planned', serial: '', expDelivery: ahead(30), expInstall: ahead(45) });
      // the old clinic (no project): an autoclave due for service and a sensor
      const auto = dvc(oldc, { category: 'autoclave', brand: 'Melag', model: 'Vacuklav 23', room: 'Sterilisation', install: ago(900), service: 12, last: ago(380), next: ago(15) });
      war(auto, { start: ago(900), months: 24, end: warrantyEnd(ago(900), 24) });
      dvc(oldc, { category: 'sensor', brand: 'Carestream', model: 'RVG 6200', room: 'Operatory 1', install: ago(700) });
      // papers: a quotation on the Nile fit-out (Site's own paper, which Installation reads) and a warranty card attached to the compressor
      const pdf = (name) => { const stored = crypto.randomBytes(12).toString('hex') + '.pdf'; try { fs.writeFileSync(path.join(UPLOAD_DIR, stored), `%PDF-1.4\n% Roots demo: ${name}\n%%EOF\n`); } catch (e) { console.error('  Demo paper not written:', e.message); } return stored; };
      if (pNile) q.run(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,project_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        'nile-quotation.pdf', pdf('Nile quotation'), 'application/pdf', 40, 'paper', 'Quotation — six chairs and plant room', dep.site, pNile, sLead, t);
      const card = Number(q.run(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,project_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,NULL,?,?)`,
        'compressor-warranty.pdf', pdf('Compressor warranty card'), 'application/pdf', 40, 'paper', 'Compressor warranty card', dep.installation, admin, t).lastInsertRowid);
      q.run(`INSERT INTO inst_links (file_id,file_title,entity_type,entity_id,paper_type,linked_by,linked_at) VALUES (?,?,?,?,?,?,?)`, card, 'Compressor warranty card', 'device', comp, 'warranty_card', admin, t);
      // Task 12 demo rows (pre-flight F13): one past service visit on Capital Dental signed by its doctor on file, Dr. Yara Fathy (doctor), which
      // Task 16's print view reads (`signed_by === 'Dr. Yara Fathy (doctor)'`), and an Arabic doctor's sign-off (spec 12.2 T3): the Arabic
      // extension's clinic, whose doctor on file is د. منى عادل, has its existing autoclave serviced and signed by her. Fix round 1 M-5: both
      // match the doctor on file, so no demo sign-off is flagged (Task 16's board test checks the list keys only). Real statements and summaries;
      // the drawings are plain signature lines (the server has no handwriting font).
      {
        // Tarek: the first Installation member the demo made (above)
        const tarek = (q.get(`SELECT id FROM users WHERE department_id=? AND role='member' ORDER BY id LIMIT 1`, dep.installation) || {}).id || admin, sig = demoSignaturePng(), catsNow = instCategories();
        const past = (clinicId, deviceId, daysAgo, signer, title) => {
          const day = ago(daysAgo), at = new Date(Date.now() - daysAgo * 864e5).toISOString(), cl0 = clinicById(clinicId), dv = deviceById(deviceId);
          const jid = insertRow('inst_jobs', { kind: 'service', origin: 'call', clinic_id: clinicId, title, status: 'done', status_at: at, urgency: 1, taken_by: tarek, taken_at: at, created_by: admin,
            created_at: at, updated_at: at, done_at: at });
          q.run(`INSERT INTO inst_job_devices (job_id, device_id, added_by, added_at) VALUES (?,?,?,?)`, jid, deviceId, admin, at);
          const vid = insertRow('inst_visits', { job_id: jid, seq: 1, status: 'done', planned_date: day, time_from: '10:00', booked_by: admin, booked_at: at, started_by: tarek, started_at: at,
            reported_by: tarek, reported_at: at, visit_day: day, outcome: 'fixed', work_done: 'Yearly service', created_at: at, updated_at: at });
          for (const role of ['booked', 'went']) q.run(`INSERT INTO inst_visit_people (visit_id,user_id,role,added_by,added_at) VALUES (?,?,?,?,?)`, vid, tarek, role, admin, at);
          insertRow('inst_visit_devices', { visit_id: vid, device_id: deviceId, result: 'working', work_note: 'Serviced' });
          const display = { job: jobNo(jid), visit: 1, clinic: cl0.name, day, engineers: [whoName(tarek)], gallery: [], asks: {},
            devices: { [String(deviceId)]: { ref: deviceNo(deviceId), label: [(catsNow.get(dv.category) || {}).label || dv.category, `${dv.brand} ${dv.model}`].join(' · '), serial: dv.serial } } };
          const summary = signoffSummary({ before: [], after: [], outcome: 'fixed', devices: [{ device_id: deviceId, result: 'working', work_note: 'Serviced' }] }, display);
          const matches = docKey(signer) === docKey(cl0.doctor) ? 1 : 0;
          insertRow('inst_signoffs', { visit_id: vid, statement_kind: 'visit', statement_version: 1, statement: statementText('visit', 1, []), signer_name: signer, signer_role: 'doctor', signature: sig,
            summary, summary_hash: crypto.createHash('sha256').update(summary).digest('hex'), checks: JSON.stringify(matches ? [] : ['name_mismatch']), name_matches: matches, collected_by: tarek,
            signed_at: at, client_signed_at: at, display: JSON.stringify(display), created_at: at, updated_at: at });
          jobEvent(jid, 'created', { note: 'Demo job' });
          jobEvent(jid, 'visit_signed', { visit_id: vid, note: `Visit 1: signed by ${signer} (doctor)` });
        };
        past(capital, comp, 200, 'Dr. Yara Fathy', 'Service — Capital Dental');
        const arAuto = dvc(nileAr, { category: 'autoclave', brand: 'Melag', model: 'Vacuklav 31', room: 'Sterilisation', install: ago(800), service: 12, last: ago(120), next: ahead(245) });
        past(nileAr, arAuto, 120, 'د. منى عادل', 'Service — عيادة النيل — توسعة');
      }
    }
    putSet('inst_demo_v1', now());
  });
  console.log('  Installation demo loaded: tarek@ and hossam@ (all @dentflow.local) - password: demo1234');
}
if (DEMO && process.argv.includes('--inst-demo') && !getSet('inst_demo_v1')) seedInstDemo();
// 4.7 step 5, every start (after the demo, which links its own projects first): live, non-lab projects of the visit departments get their link
// row. No email from start-up (the notes are written; the mail code further down has not run yet). A database whose tools went on before
// inst_on_since existed gets it now (no back-dating for what came before).
if (instOn() && !getSet('inst_on_since')) putSet('inst_on_since', now());
instLinkAll();

// ---------------------------------------------------------------- files: papers, documents, attachments
function fileAccess(user, f) {
  if (isOversight(user)) return true;
  if (f.kind === 'document') return deptMods(user.department_id).includes('documents') && (f.department_id == null || f.department_id === user.department_id); // A5
  // >>> inst-edit
  // Installation 1.6 (spec 11.3 change 4, R-6), before the department rule: (a) a paper attached to an Installation record opens for Installation's
  // people (the coordinator and CEO above, the engineers), and for Reception only its own upload to its own call (the department rule); (b) a
  // project paper opens, read-only, for the engineers who may read that project's summary (serveFile records the opening in Seen by).
  if (liveLinkOf(f.id)) return paperPeople(user) || (f.kind === 'submission' && f.department_id != null && f.department_id === user.department_id);
  if (f.kind === 'paper' && f.project_id) { const p = q.get(`SELECT * FROM projects WHERE id=?`, f.project_id); if (p && instReadsAll(p) && canSeeInstProject(user, p)) return true; }
  // <<< inst-edit
  if (f.department_id === user.department_id) return true;
  // 17.11: the done file of a request is also open to both departments of that request (and to no one else)
  return f.kind === 'submission' && user.department_id != null && !!q.get(`SELECT id FROM requests WHERE done_file_id=? AND status='done' AND (from_department_id=? OR to_department_id=?)`, f.id, user.department_id, user.department_id);
}
// The rules of an upload live in one place each (17.18 "Pieces"): checkFileUpload / checkMediaUpload decide who may upload what and how
// big, and finishFileUpload / finishMediaUpload record it (row, activity, notifications) and give the reply. The direct routes and the
// pieces of /api/uploads (at the start and again at complete) both call them, so the two ways can never drift apart.
// params: the route's own values as text (pickParams); name: the cleaned file name, or a function that gives it (the direct routes read
// it from a header, at the same point as before); size: the announced size in bytes, or null when unknown.
const FILE_PARAMS = ['kind', 'project', 'department', 'title'], MEDIA_PARAMS = ['line', 'project', 'shot', 'device', 'episode', 'title'];
function pickParams(src, keys) {
  const out = {};
  for (const k of keys) {
    const v = src instanceof URLSearchParams ? (src.has(k) ? src.get(k) : undefined) : (src && typeof src === 'object' && Object.prototype.hasOwnProperty.call(src, k) ? src[k] : undefined);
    if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
  }
  return out;
}
// The stored name is always made here, never from the sender's name (only its extension, lower-cased and cut short, is kept).
const storedName = (plan) => crypto.randomBytes(plan.target === 'media' ? 14 : 12).toString('hex') + plan.ext;
function checkFileUpload(ctx, params, name, size) {
  const kind = params.kind;
  if (!['paper', 'document', 'submission'].includes(kind)) bad('Unknown upload kind.');
  const pid = int(params.project); const rawDid = params.department;
  let did = rawDid == null || rawDid === '' || rawDid === 'all' ? null : (/^\d+$/.test(rawDid) ? Number(rawDid) : bad('Unknown department.')); // A15: a typo is refused, never "everyone"
  const title = str(params.title, 200);
  if (kind === 'document') {
    if (!isOversight(ctx.user)) forbid('Only the coordinator or CEO can upload shared documents.'); if (did != null && !dept(did)) bad('Unknown department.');
    if (pid) liveProject(pid); // A6 (Task 10 carry): a document tied to a project needs that project live too
  }
  else if (kind === 'paper') {
    const p = pid ? project(pid) : null;
    if (p) { assertDept(ctx.user, p.department_id); did = p.department_id; }
    else { if (!did || !dept(did)) bad('Choose a department.'); assertDept(ctx.user, did); }
    requireModule(ctx.user, did, 'papers');
    if (p) assertLive(p); // permission (403) before archived (409), as everywhere else
  }
  else { const sp = pid ? project(pid) : null; did = sp ? sp.department_id : ctx.user.department_id; if (did != null) assertDept(ctx.user, did); if (sp) assertLive(sp); }
  const original = typeof name === 'function' ? name() : name;
  assertUploadSize(size, MAX_UPLOAD_MB);
  // the type always comes from the extension (FILE_MIME), never from the browser's Content-Type
  return { target: 'file', kind, pid, did, title, original, mime: mimeOf(original), ext: path.extname(original).toLowerCase().slice(0, 12) };
}
function finishFileUpload(ctx, plan, stored, size) {
  const { kind, pid, did, title, original, mime } = plan;
  const r = q.run(`INSERT INTO files (original_name,stored_name,mime,size,kind,title,department_id,project_id,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    original, stored, mime, size, kind, title || original, did, kind === 'submission' ? null : pid || null, ctx.user.id, now());
  const fid = r.lastInsertRowid;
  // C7 (Task A4): several files sent together to the same place are one notification that counts them (notifyBatch)
  const same = { table: 'files', etype: 'file', id: Number(fid), same: `x.kind=? AND x.department_id IS ? AND x.project_id IS ?`, params: [kind, did, pid || null] };
  if (kind === 'paper') {
    const p = pid ? project(pid) : null;
    log(ctx.user, 'paper_uploaded', { entity_type: 'file', entity_id: fid, department_id: did, project_id: pid || null, detail: `${title || original}${p ? ' — ' + p.name : ''}` });
    notifyBatch([...oversightIds(), ...deptHeads(did)], 'paper', `${ctx.user.name} uploaded ${title || original}`, `${p ? p.name + ' · ' : ''}${deptName(did)}`, paperLink(did, pid), ctx.user.id,
      { ...same, many: (n) => `${ctx.user.name} uploaded ${n} papers` });
  } else if (kind === 'document') {
    log(ctx.user, 'document_uploaded', { entity_type: 'file', entity_id: fid, department_id: did, detail: title || original });
    notifyBatch(docPeople(did), 'document', `New document: ${title || original}`, did == null ? 'Shared with all departments' : `Shared with ${deptName(did)}`, docLink(did), ctx.user.id,
      { ...same, many: (n) => `${n} new documents` });
  }
  return { id: fid, name: original, size };
}
// C10 (Task A8): links into the one Papers place. A project paper opens in its project; a department paper on its department's Papers
// tab with the Project papers filter. A document opens the Papers page with its filter. Fix round M1: every stored link is also an
// address 1.1 knows (1.1 drops the ?query), so a rollback never leaves a dead link: '#/documents?show=…' is 1.1's Documents page, and in 1.2
// the router moves it to '#/papers?show=…' (the company-wide page for the coordinator and CEO, everyone else's own department's Papers tab),
// so one link fits every recipient. '#/dept/<id>/papers' and '#/project/<id>/papers' are 1.1's Papers tabs.
const paperLink = (did, pid) => (pid ? `#/project/${pid}/papers` : `#/dept/${did}/papers?show=projects`);
const docLink = (did) => `#/documents?show=${did == null ? 'company' : 'department'}`;
// A5: only people who can open documents are told about them (the coordinator and CEO always can). did null = shared with everyone.
const docPeople = (did) => (did == null ? q.all(`SELECT id, role, department_id FROM users WHERE active=1`) : q.all(`SELECT id, role, department_id FROM users WHERE active=1 AND (department_id=? OR role IN ('admin','ceo'))`, did))
  .filter((x) => isOversight(x) || deptMods(x.department_id).includes('documents')).map((x) => x.id);
route('POST', '/api/upload', async (ctx) => {
  const plan = checkFileUpload(ctx, pickParams(new URL(ctx.req.url, 'http://x').searchParams, FILE_PARAMS), () => uploadName(ctx.req, 'file'), declaredSize(ctx.req));
  const stored = storedName(plan); const dest = path.join(UPLOAD_DIR, stored);
  const size = await saveUpload(ctx, dest, MAX_UPLOAD, `File is larger than ${MAX_UPLOAD_MB} MB.`); if (size === null) return null;
  if (!size) { fs.rm(dest, () => {}); bad('The file is empty.'); }
  try { return tx(() => finishFileUpload(ctx, plan, stored, size)); } catch (e) { fs.rm(dest, () => {}); throw e; } // all or nothing: no row without its file
}, { raw: true });

const recentAccess = new Map();
setInterval(() => { try { const cut = Date.now() - 120000; for (const [k, t] of recentAccess) if (t < cut) recentAccess.delete(k); } catch (e) { console.error(e); } }, 300000).unref();
function serveFile(ctx, mode) {
  const f = q.get(`SELECT * FROM files WHERE id=?`, int(ctx.params.id)) || notFound('File not found.');
  if (!fileAccess(ctx.user, f)) forbid();
  const full = path.join(UPLOAD_DIR, f.stored_name);
  if (!fs.existsSync(full)) notFound('The file is missing from disk.');
  recordView('file', f.id, ctx.user.id, f.created_at); // C8 "Seen by": viewing or downloading is opening a file (only the first time is kept)
  const akey = `${ctx.user.id}:${f.id}:${mode}`, last = recentAccess.get(akey) || 0;
  if (Date.now() - last > 60000) {
    recentAccess.set(akey, Date.now());
    const label = f.title || f.original_name, pr = f.project_id ? q.get(`SELECT name FROM projects WHERE id=?`, f.project_id) : null;
    const kindLabel = { document: 'Shared document', paper: 'Paper', submission: 'Submission file' }[f.kind];
    log(ctx.user, mode === 'download' ? 'document_downloaded' : 'document_viewed', { entity_type: 'file', entity_id: f.id, department_id: f.department_id, project_id: f.project_id, detail: label });
    notify(overviewIds(), 'file', `${ctx.user.name} ${mode === 'download' ? 'downloaded' : 'opened'} ${label}`,
      [kindLabel, pr && pr.name, f.department_id ? deptName(f.department_id) : 'All departments'].filter(Boolean).join(' · '), '#/activity?documents=1', ctx.user.id);
  }
  // type from the stored original name (older rows may hold whatever the browser claimed), size from disk
  ctx.res.writeHead(200, { ...fileHeaders(mimeOf(f.original_name), f.original_name, mode), 'Content-Length': fs.statSync(full).size, 'Cache-Control': 'private, no-store' });
  streamTo(fs.createReadStream(full), ctx.res);
  return null; // handled
}
route('GET', '/api/files/:id/view', (ctx) => serveFile(ctx, 'view'));
route('GET', '/api/files/:id/download', (ctx) => serveFile(ctx, 'download'));
route('DELETE', '/api/files/:id', (ctx) => {
  const f = q.get(`SELECT * FROM files WHERE id=?`, int(ctx.params.id)) || notFound('File not found.');
  if (!(isOversight(ctx.user) || f.uploaded_by === ctx.user.id)) forbid();
  if (ctx.user.role !== 'admin' && q.get(`SELECT id FROM submissions WHERE file_id=? AND status='verified'`, f.id)) throw new HttpError(409, 'This file is evidence for a verified submission and cannot be deleted. Ask the coordinator if it really must go.');
  // >>> inst-edit
  // Installation 1.6 (spec 11.3 change 5): a paper attached to an Installation record is the coordinator's to delete (its link row stays, with the name)
  const inst = liveLinkOf(f.id);
  if (inst && ctx.user.role !== 'admin') throw new HttpError(409, `This paper is attached to ${instEntityLabel(inst.entity_type, inst.entity_id)}. Unlink it first, or ask the coordinator.`);
  // review M-4: the coordinator's delete of such a paper links its note to the record it was attached to (no department Papers tab lists it);
  // with the tools off, no link
  const instHref = inst ? (instLink.register(inst.entity_type === 'device' || inst.entity_type === 'clinic' ? `${inst.entity_type}=${inst.entity_id}` : 'papers=all') || '') : null;
  // <<< inst-edit
  q.run(`DELETE FROM files WHERE id=?`, f.id); fs.rm(path.join(UPLOAD_DIR, f.stored_name), () => {});
  log(ctx.user, 'file_deleted', { entity_type: 'file', entity_id: f.id, department_id: f.department_id, project_id: f.project_id, detail: f.title || f.original_name });
  // C7 (Task A4): the person who uploaded it (when someone else removed it) and the people who were told about the upload. A submission's or
  // request's own file is the uploader's own business: only they are told, and only when someone else removed it.
  const label = f.title || f.original_name, by = `by ${ctx.user.name}`;
  // >>> inst-edit
  if (instHref !== null) notify([f.uploaded_by, ...oversightIds(), ...instPeople()], 'paper', `Paper removed: ${label}`, `${by} · it was attached to ${instEntityLabel(inst.entity_type, inst.entity_id)}`, instHref, ctx.user.id);
  // <<< inst-edit
  else if (f.kind === 'paper') notify([f.uploaded_by, ...oversightIds(), ...deptHeads(f.department_id)], 'paper', `Paper removed: ${label}`, by, paperLink(f.department_id, f.project_id), ctx.user.id);
  else if (f.kind === 'document') notify([f.uploaded_by, ...docPeople(f.department_id)], 'document', `Document removed: ${label}`, by, docLink(f.department_id), ctx.user.id);
  else notify([f.uploaded_by], 'file_removed', `Your file was removed: ${label}`, by, f.project_id ? `#/project/${f.project_id}/tasks` : '#/', ctx.user.id);
  return { ok: true };
});

// ---------------------------------------------------------------- cross-department requests
// >>> inst-edit (Installation code outside its section: tests/unit/inst-section.test.mjs checks that no such block touches an accounting table)
// sendRequest(user, {from, to, title, details, urgency, project_id, tag}, {deferEmail, system}) -> {id, mail?}: the one way a request is sent
// (Installation spec 11.3, 1.2 change 3; ruling F30). POST /api/requests calls it with {} and keeps exactly its 1.2 checks, writes and
// notifications (tests/api/requests.test.mjs, pinned by tests/unit/inst-section.test.mjs). Installation sends its parts orders through it as an
// ordinary request (spec Appendix A); `user` is always a real person (F3: requests.created_by is NOT NULL and every list joins users on it).
// opts.deferEmail: the notifications are written now and their email is returned as mail(), for the caller to send after its COMMIT.
// opts.system: only for what Roots sends inside a signed report: it skips requireModule(from,'requests') and the project-department check, so
// project_id must then be NULL. Nothing else changes.
function sendRequest(user, o = {}, opts = {}) {
  const to = int(o.to); if (!dept(to)) bad('Choose the department you need help from.');
  const from = isOversight(user) ? (int(o.from) || null) : user.department_id;
  if (!from || !dept(from)) bad('Choose the requesting department.');
  if (from === to) bad('Send the request to a different department.');
  if (!opts.system) requireModule(user, from, 'requests');
  const title = str(o.title, 200); if (!title) bad('Give the request a title.');
  const pid = int(o.project_id) || null;
  if (pid && opts.system) bad('A request Roots sends by itself links no project.');
  if (pid) { // A13: one answer for "no such project" and "someone else's project", so the request cannot be used to look up another department's project names
    const lp = q.get(`SELECT * FROM projects WHERE id=?`, pid);
    if (!lp || (!isOversight(user) && lp.department_id !== from)) bad("Link one of the requesting department's projects.");
    assertLive(lp);
  }
  const tag = int(o.tag) || null;
  if (tag && !q.get(`SELECT id FROM users WHERE id=? AND active=1 AND department_id=?`, tag, to)) bad('The tagged person is not in that department.');
  const urgency = clampUrgency(o.urgency);
  const r = q.run(`INSERT INTO requests (from_department_id,to_department_id,project_id,title,details,tagged_user_id,urgency,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    from, to, pid, title, str(o.details), tag, urgency, user.id, now());
  log(user, 'request_sent', { entity_type: 'request', entity_id: r.lastInsertRowid, department_id: from, project_id: pid, detail: `${title} → ${deptName(to)}` });
  // C7: urgent for the receiving lead(s) and the tagged person (R2: no lead, the department's members; nobody there, the coordinator and CEO,
  // who then answer it). Everyone else told about it gets a normal one.
  const rid = Number(r.lastInsertRowid), alerted = requestActors({ to_department_id: to, tagged_user_id: tag }, user.id), defer = opts.deferEmail ? { deferEmail: true } : {};
  const m1 = notify([...oversightIds(), ...alerted], 'request', `Request from ${deptName(from)}: ${title}`, `Urgency ${urgency}/5 · ${user.name}`, `#/dept/${to}/requests`, user.id,
    { major: alerted, entity: ['request', rid], ...defer });
  // C7 (Task A4): the sending department's lead(s) see what their department asks of others
  const m2 = notify(deptHeads(from).filter((x) => !alerted.includes(x)), 'request', `Request sent to ${deptName(to)}: ${title}`, `Urgency ${urgency}/5 · ${user.name}`, `#/dept/${from}/requests`, user.id, { entity: ['request', rid], ...defer });
  return opts.deferEmail ? { id: r.lastInsertRowid, mail: () => { m1(); m2(); } } : { id: r.lastInsertRowid };
}
// <<< inst-edit
route('POST', '/api/requests', (ctx) => {
  const b = ctx.body;
  return { id: sendRequest(ctx.user, { from: b.from_department_id, to: b.to_department_id, title: b.title, details: b.details, urgency: b.urgency, project_id: b.project_id, tag: b.tagged_user_id }, {}).id };
});
// A13: what a request can move to. Only the coordinator or CEO can reopen one (status 'open').
const NEXT = { open: ['accepted', 'done', 'declined'], accepted: ['done', 'declined'], done: [], declined: [] };
route('PATCH', '/api/requests/:id', (ctx) => {
  const r = q.get(`SELECT * FROM requests WHERE id=?`, int(ctx.params.id)) || notFound('Request not found.');
  const u = ctx.user; const status = ctx.body.status;
  if (!['accepted', 'done', 'declined', 'open'].includes(status)) bad('Unknown status.');
  if (!canHandleRequest(u, r)) forbid('Only the receiving department lead (or, in a department with no lead, its members), the tagged person, the coordinator or the CEO can respond to a request.'); // R3
  if (!(NEXT[r.status] || []).includes(status) && !(status === 'open' && isOversight(u))) throw new HttpError(409, 'This request is already ' + r.status + '.');
  const response = str(ctx.body.response, 1000);
  if (status === 'declined' && !response) bad('Say why you are declining.');
  // 17.11: the optional done file. Only the handler (checked above) may link it, only when marking done, and only a submission-kind file they
  // uploaded themselves that is not attached anywhere yet (no submission, no other request, no project). Anything else gets the same answer.
  let doneFile = null; const rawFid = ctx.body.done_file_id;
  if (rawFid != null && rawFid !== '') {
    if (status !== 'done') bad('A file can only be attached when marking a request done.');
    const fid = int(rawFid);
    doneFile = fid && q.get(`SELECT id, original_name FROM files WHERE id=? AND uploaded_by=? AND kind='submission' AND project_id IS NULL
      AND id NOT IN (SELECT file_id FROM submissions WHERE file_id IS NOT NULL) AND id NOT IN (SELECT done_file_id FROM requests WHERE done_file_id IS NOT NULL AND id<>?)
      AND id NOT IN (SELECT file_id FROM inst_links WHERE unlinked_at IS NULL AND file_id IS NOT NULL)`, fid, u.id, r.id); // 1.6 (11.3 change 6): not a paper attached in Installation
    if (!doneFile) bad('Attached file not found.');
  }
  const finished = status === 'done' || status === 'declined', stamp = now();
  // accepted_* say who took it on (kept when it is finished, cleared when it is reopened); resolved_* only describe done or declined.
  q.run(`UPDATE requests SET status=?, response=?, accepted_by=?, accepted_at=?, resolved_by=?, resolved_at=?, done_file_id=? WHERE id=?`, status, response,
    status === 'accepted' ? u.id : status === 'open' ? null : r.accepted_by, status === 'accepted' ? stamp : status === 'open' ? null : r.accepted_at,
    finished ? u.id : null, finished ? stamp : null, doneFile ? doneFile.id : null, r.id);
  if (status !== 'open') clearMajor('request', r.id); // R1: accepted, declined or done: nobody is still alerted about it
  // C4: a reopen (accepted, done or declined back to open) starts a new 12 h clock and a new open period for the reminder
  const reopened = status === 'open' && r.status !== 'open';
  if (reopened) q.run(`UPDATE requests SET reopened_at=?, reminded_at=NULL WHERE id=?`, stamp, r.id);
  log(u, 'request_' + status, { entity_type: 'request', entity_id: r.id, department_id: r.to_department_id, project_id: r.project_id, detail: r.title + (response ? ': ' + response : '') + (doneFile ? ` (file: ${doneFile.original_name})` : '') });
  // ...and the people who must answer it are alerted again (major), exactly like a new request; they get no second, normal copy below
  const alerted = reopened ? requestActors(r, u.id) : [];
  if (reopened) notify(alerted, 'request', `Request reopened: ${r.title}`, `From ${deptName(r.from_department_id)} · urgency ${r.urgency}/5 · ${u.name}`, `#/dept/${r.to_department_id}/requests`, u.id,
    { major: true, entity: ['request', r.id] });
  const word = reopened ? 'reopened' : status, said = `${u.name}${response ? ' — ' + response : ''}`;
  const asking = [r.created_by, ...deptHeads(r.from_department_id), ...oversightIds()].filter((id) => !alerted.includes(id));
  notify(asking, 'request', `Request ${word}: ${r.title}`, said, `#/dept/${r.from_department_id}/requests`, u.id, { entity: ['request', r.id] });
  // C7 (Task A4): the receiving side (its lead(s) and the tagged person) learns who took it on or finished it, on its own Requests page
  if (!reopened) notify(requestActors(r, u.id, false).filter((id) => !asking.includes(id)), 'request', `Request ${word}: ${r.title}`, said, `#/dept/${r.to_department_id}/requests`, u.id, { entity: ['request', r.id] });
  return { ok: true };
});

// ---------------------------------------------------------------- problems & escalations
// Where a problem's notification takes the people of a department (A2 M3, Task A4): its Problems tab; without that tool, its Requests page
// (which then lists the problems sent to it); with neither, nowhere (null: that department is not told). The problem's own department
// opens the project's Problems tab when the problem is on a project.
const problemDeptLink = (d) => { const m = deptMods(d); return m.includes('problems') ? `#/dept/${d}/problems` : m.includes('requests') ? `#/dept/${d}/requests` : null; };
const problemLink = (did, pid) => (pid ? `#/project/${pid}${deptMods(did).includes('problems') ? '/problems' : ''}` : problemDeptLink(did) || `#/dept/${did}`);
route('POST', '/api/escalations', (ctx) => {
  const b = ctx.body; const u = ctx.user;
  const pid = int(b.project_id) || null; const p = pid ? project(pid) : null;
  let did = p ? p.department_id : (isOversight(u) ? int(b.department_id) : u.department_id);
  if (!did || !dept(did)) bad('Choose a department.'); assertDept(u, did); requireModule(u, did, 'problems');
  if (p) assertLive(p); // after the department and tool checks: another department must get 403, never a 409 that reveals the project is archived
  const title = str(b.title, 200); if (!title) bad('Describe the problem in a title.');
  const to = int(b.escalated_to_department_id) || null; if (to && !dept(to)) bad('Unknown department.');
  if (to && to === did) bad('Escalate to a different department, or leave it blank.'); // A14
  if (to && !problemDeptLink(to)) bad("That department can't receive problems."); // fix round M4: no Problems or Requests tool, so no page there would show it
  const urgency = clampUrgency(b.urgency, 3); // A19: a problem with no urgency is a 3
  const r = q.run(`INSERT INTO escalations (department_id,project_id,title,details,urgency,escalated_to_department_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`,
    did, pid, title, str(b.details), urgency, to, u.id, now());
  log(u, 'problem_reported', { entity_type: 'escalation', entity_id: r.lastInsertRowid, department_id: did, project_id: pid, detail: `${title} (urgency ${urgency}/5)` });
  // C7: urgent for the leads of the problem's department and of the department it is escalated to (R2: a department without a lead, its
  // members; nobody in either, the coordinator and CEO). The escalated-to department cannot open another department's project, so its link
  // is its own Problems tab, or (A2 M3) its Requests page when it has no Problems tool: that page then lists the problems sent to it.
  const pTitle = `Problem (${urgency}/5): ${title}`, pBody = `${deptName(did)}${p ? ' · ' + p.name : ''}${to ? ' · escalated to ' + deptName(to) : ''}`;
  const toLink = to ? problemDeptLink(to) : null, entity = ['problem', Number(r.lastInsertRowid)];
  const toHeads = toLink ? deptHeads(to).filter((id) => id !== u.id) : []; // no page there that shows problems: that department is not told
  const major = actors([...deptHeads(did), ...toHeads], u.id);
  notify([...oversightIds(), ...deptHeads(did)], 'problem', pTitle, pBody, problemLink(did, pid), u.id, { major, entity });
  if (toHeads.length) notify(toHeads, 'problem', toLink.endsWith('/requests') ? `Problem escalated to ${deptName(to)} (${urgency}/5): ${title}` : pTitle, pBody, toLink, u.id, { major: true, entity });
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/escalations/:id', (ctx) => {
  const e = q.get(`SELECT * FROM escalations WHERE id=?`, int(ctx.params.id)) || notFound('Problem not found.');
  const u = ctx.user;
  if (!canResolveProblem(u, e)) forbid('Only a lead of the departments involved (or, in a department with no lead, its members), the reporter, the coordinator or the CEO can resolve this.'); // I1
  const status = ctx.body.status; if (!['open', 'resolved'].includes(status)) bad('Unknown status.');
  if (status === e.status) return { ok: true }; // fix round M3: already in that status: nothing is written, logged or told
  const resolution = str(ctx.body.resolution, 1000);
  if (status === 'resolved' && !resolution) bad('Write how it was resolved.');
  q.run(`UPDATE escalations SET status=?, resolution=?, resolved_by=?, resolved_at=? WHERE id=?`, status, resolution, status === 'resolved' ? u.id : null, status === 'resolved' ? now() : null, e.id);
  if (status === 'resolved') clearMajor('problem', e.id); // R1
  log(u, status === 'resolved' ? 'problem_resolved' : 'problem_reopened', { entity_type: 'escalation', entity_id: e.id, department_id: e.department_id, project_id: e.project_id, detail: e.title + (resolution ? ': ' + resolution : '') });
  const t = `Problem ${status === 'resolved' ? 'resolved' : 'reopened'}: ${e.title}`, said = `${u.name}${resolution ? ' — ' + resolution : ''}`, entity = ['problem', e.id];
  const own = [e.created_by, ...oversightIds(), ...deptHeads(e.department_id)];
  notify(own, 'problem', t, said, problemLink(e.department_id, e.project_id), u.id, { entity });
  // C7 (Task A4): the department it was escalated to hears it too, at the same place it was told about it
  const toLink = e.escalated_to_department_id ? problemDeptLink(e.escalated_to_department_id) : null;
  if (toLink) notify(deptHeads(e.escalated_to_department_id).filter((id) => !own.includes(id)), 'problem', t, said, toLink, u.id, { entity });
  return { ok: true };
});

// ---------------------------------------------------------------- notifications & activity
// Can this person open the page a notification points to? Links to a project (#/project/<id>, #/mkt/<id>) that they cannot see are
// answered with false, so the app can say so instead of leading to a dead end (spec 7.1). Other links, and a project that no longer
// exists, are left to the app (its own "not found" page). Task 23 uses this too.
// projDepts (optional): a Map project id -> department id already loaded for a whole list (projectDepts), so a list costs one query.
const LINK_PROJECT = /^#\/(project|mkt)\/(\d+)(?:[/?]|$)/;
function projectDepts(links) {
  const ids = [...new Set(links.map((l) => LINK_PROJECT.exec(String(l || ''))).filter(Boolean).map((m) => Number(m[2])))];
  return new Map(ids.length ? q.all(`SELECT id, department_id FROM projects WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids).map((r) => [r.id, r.department_id]) : []);
}
function canOpenLink(u, link, projDepts) {
  const m = LINK_PROJECT.exec(String(link || ''));
  if (!m) return true;
  const p = projDepts ? (projDepts.has(Number(m[2])) ? { department_id: projDepts.get(Number(m[2])) } : null) : q.get(`SELECT department_id FROM projects WHERE id=?`, Number(m[2]));
  if (!p) return true;
  if (m[1] === 'project') return canAccessDept(u, p.department_id);
  return canMkt(u) && (isOversight(u) || inFeed(p.department_id)); // the same test as mktProject()
}
route('GET', '/api/notifications', (ctx) => {
  const unreadOnly = new URL(ctx.req.url, 'http://x').searchParams.get('unread') === '1'; // asked of the database, so old unread rows are never hidden behind newer read ones
  const rows = q.all(`SELECT * FROM notifications WHERE user_id=? ${unreadOnly ? 'AND read=0' : ''} ORDER BY created_at DESC, id DESC LIMIT 60`, ctx.user.id);
  // C7: the unread major ones (the red banner and the menu count), newest first, each with the department its item lives in
  const major = q.all(`SELECT * FROM notifications WHERE user_id=? AND read=0 AND major=1 ORDER BY id DESC LIMIT 50`, ctx.user.id);
  const pd = projectDepts([...rows, ...major].map((n) => n.link)); // one query for every project link in both lists (fix round M6)
  return {
    notifications: rows.map((n) => ({ ...n, can_open: canOpenLink(ctx.user, n.link, pd) })),
    unread: q.get(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0`, ctx.user.id).n,
    major: major.map((n) => ({ ...n, can_open: canOpenLink(ctx.user, n.link, pd), department_id: linkDept(n.link, pd) })),
    major_unread: q.get(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0 AND major=1`, ctx.user.id).n,
    // fix round N1: this person's newest notification id now (0 with none). Ids can go down (a restored backup, or SQLite reusing ids after
    // the newest rows were deleted), so the app lowers its "highest urgent id heard" mark to this instead of staying silent below it.
    max_id: q.get(`SELECT COALESCE(MAX(id), 0) m FROM notifications WHERE user_id=?`, ctx.user.id).m,
  };
});
// The department a notification's item lives in, read from its link (#/dept/<id>/… or a project's department), or null.
function linkDept(link, projDepts) {
  const m = /^#\/(dept|project)\/(\d+)(?:[/?]|$)/.exec(String(link || '')); if (!m) return null;
  if (m[1] === 'dept') return Number(m[2]);
  return projDepts.get(Number(m[2])) ?? null;
}
const OPEN_TYPES = ['request', 'problem', 'submission', 'entry', ...INST_ENTITY_TYPES]; // 'entry': a journal entry waiting to be posted (ruling R4); inst_*: Installation (spec 14.9)
route('POST', '/api/notifications/read', (ctx) => {
  // C7: { entity_type, entity_id } = the person opened that request, problem or submission: its major notifications are read
  if (ctx.body.entity_type !== undefined) {
    const t = ctx.body.entity_type, id = int(ctx.body.entity_id);
    if (!OPEN_TYPES.includes(t) || !id || typeof ctx.body.entity_id === 'boolean') bad('Name the item that was opened.');
    return { ok: true, marked: Number(q.run(`UPDATE notifications SET read=1, read_at=? WHERE user_id=? AND read=0 AND major=1 AND entity_type=? AND entity_id=?`, now(), ctx.user.id, t, id).changes) };
  }
  // C4: read_at is set once, when the row is first read; marking an already read row again never makes it younger.
  // Ruling F2 (final review): "all" never marks an urgent (major) row read. It stays until its item is opened or dealt with, so a page left open
  // from 1.1 (its bell marks everything read when opened) or a quick "Mark all read" cannot silently drop an urgent alert. unread: what is left.
  if (ctx.body.all) {
    q.run(`UPDATE notifications SET read=1, read_at=COALESCE(read_at, ?) WHERE user_id=? AND read=0 AND major IS NOT 1`, now(), ctx.user.id);
    return { ok: true, unread: q.get(`SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0`, ctx.user.id).n };
  }
  if (Array.isArray(ctx.body.ids)) for (const id of ctx.body.ids) q.run(`UPDATE notifications SET read=1, read_at=COALESCE(read_at, ?) WHERE user_id=? AND id=?`, now(), ctx.user.id, int(id));
  else if (ctx.body.ids !== undefined) bad('ids must be a list.');
  return { ok: true };
});

// ---------------------------------------------------------------- C8 "Seen by" (acceptance round 1, Task A5)
// Opening an item records (item, person, first time) in item_views, once per person. "Opened" means the person really looked at it (ruling
// R5), the same moment that clears its urgent alerts (C7): at least half of a request, problem or submission row on screen for 1 s in a visible
// tab, or an explicit Open (the banner, a notification in the bell). The app then sends POST /api/seen. A file (paper or document) is opened
// only when it is viewed or downloaded, which serveFile records itself (fix round M1: POST /api/seen does not take files). Only items the
// person may open are recorded, by the same rules as the pages that list them (never the app's word).
const SEEN_TYPES = ['request', 'problem', 'submission', 'inst_job'];
const SEEN_MAX = 500; // items in one POST /api/seen (the app sends at most 200)
const idsJson = (ids) => JSON.stringify([...new Set(ids)]);
// Which of these ids (all of one type) may this person open? A Map id -> since (the item's own start: a submission's submitted_at; '' for
// requests and problems, which are never removed, so their ids are never reused). One query per call, whatever the number of ids.
// request: the coordinator and CEO; its two departments (their Requests pages); the department of its project (the project drawer).
// problem: the coordinator and CEO; its department and the one it was escalated to; the department of its project.
// submission: whoever may open its project (canAccessDept).
// inst_job (Installation, spec 14.9): whoever the Installation helpers let see the job, in full or as a call (canSeeJobFull, canSeeCall), so
// the off state and the tool rules are decided in one place.
function openableIds(u, type, ids) {
  const ok = new Map(); if (!ids.length) return ok;
  const list = `(SELECT value FROM json_each(?))`;
  // >>> inst-edit
  if (type === 'inst_job') {
    for (const j of q.all(`SELECT id, from_department_id FROM inst_jobs WHERE id IN ${list}`, idsJson(ids)))
      if (canSeeJobFull(u, j) || canSeeCall(u, j)) ok.set(j.id, '');
    return ok;
  }
  // <<< inst-edit
  if (type === 'submission') {
    for (const s of q.all(`SELECT s.id, s.submitted_at, p.department_id FROM submissions s JOIN projects p ON p.id=s.project_id WHERE s.id IN ${list}`, idsJson(ids)))
      if (canAccessDept(u, s.department_id)) ok.set(s.id, s.submitted_at || '');
    return ok;
  }
  const [tbl, a, b] = type === 'request' ? ['requests', 'from_department_id', 'to_department_id'] : ['escalations', 'department_id', 'escalated_to_department_id'];
  for (const r of q.all(`SELECT x.id, x.${a} AS a, x.${b} AS b, p.department_id AS pd FROM ${tbl} x LEFT JOIN projects p ON p.id=x.project_id WHERE x.id IN ${list}`, idsJson(ids)))
    if (isOversight(u) || (u.department_id != null && [r.a, r.b, r.pd].includes(u.department_id))) ok.set(r.id, '');
  return ok;
}
// The first open is kept (a second open changes nothing), except over a row older than the item itself: that row belongs to an older item
// whose id SQLite gave to this one (a removed submission or file) and is never shown, so it is refreshed to now (fix round I1). Nothing is
// deleted. .changes is 1 when a row was written (new or refreshed), 0 when the first open was already there.
const seenUpsert = db.prepare(`INSERT INTO item_views (entity_type,entity_id,user_id,first_at) VALUES (?,?,?,?)
  ON CONFLICT(entity_type,entity_id,user_id) DO UPDATE SET first_at=excluded.first_at WHERE item_views.first_at < ?`);
const recordView = (type, id, uid, since = '', at = now()) => Number(seenUpsert.run(type, id, uid, at, since || '').changes); // access already checked by the caller
// Who receives an item's seen_by list (C8): the sender or uploader, the lead(s) of the departments involved, the coordinator and the CEO.
// A department with no lead adds nobody (its members never get the list; the coordinator and CEO always do).
const seenAudience = (u, m) => isOversight(u) || u.id === m.author || (u.role === 'lead' && u.department_id != null && m.depts.includes(u.department_id));
// meta(row) for each kind of row: author (sender, reporter, submitter, uploader), depts (the departments involved), since (opens before this
// time belong to an older item that had the same id, e.g. a removed submission or file whose id SQLite gave to a new one: never shown).
const requestSeen = (r) => ({ author: r.created_by, depts: [r.from_department_id, r.to_department_id] });
const problemSeen = (e) => ({ author: e.created_by, depts: [e.department_id, e.escalated_to_department_id] });
const fileSeen = (f) => ({ author: f.uploaded_by, depts: [f.department_id], since: f.created_at });
// Adds seen_by: [{ name, at }] (newest first; without the viewer and without the item's own author) to the rows this person may see it on,
// and nothing at all to the others. One query for the whole list, never one per row.
function withSeen(u, type, rows, meta) {
  const metas = new Map(); for (const r of rows) { const m = meta(r); if (seenAudience(u, m)) metas.set(r.id, m); }
  if (!metas.size) return rows;
  const by = new Map();
  for (const v of q.all(`SELECT v.entity_id AS id, v.user_id AS uid, v.first_at AS at, u.name FROM item_views v JOIN users u ON u.id=v.user_id
      WHERE v.entity_type=? AND v.entity_id IN (SELECT value FROM json_each(?)) AND v.user_id<>? ORDER BY v.first_at DESC, v.user_id DESC`, type, idsJson([...metas.keys()]), u.id)) {
    if (!by.has(v.id)) by.set(v.id, []); by.get(v.id).push(v);
  }
  return rows.map((r) => {
    const m = metas.get(r.id); if (!m) return r;
    return { ...r, seen_by: (by.get(r.id) || []).filter((v) => v.uid !== m.author && !(m.since && v.at < m.since)).map((v) => ({ name: v.name, at: v.at })) };
  });
}
// The app says which items were opened: { entity_type, entity_id } for one, or { items: [{ entity_type, entity_id }, …] } for a page.
// Every item is checked first (a bad one: 400, nothing written). Items this person may not open (or that do not exist) are not recorded;
// a single one gets 403 (the same answer either way, so ids cannot be probed), a list counts them in refused.
const posId = (v) => (Number.isInteger(v) && v > 0 ? v : typeof v === 'string' && /^[1-9]\d{0,15}$/.test(v) ? Number(v) : null);
route('POST', '/api/seen', (ctx) => {
  const b = ctx.body || {}, one = b.items === undefined, items = one ? [b] : b.items;
  if (!Array.isArray(items) || !items.length || items.length > SEEN_MAX) bad(`Send the items that were opened (1 to ${SEEN_MAX}).`);
  const byType = new Map();
  for (const it of items) {
    const t = it && typeof it === 'object' ? it.entity_type : undefined, id = it && typeof it === 'object' ? posId(it.entity_id) : null;
    if (!SEEN_TYPES.includes(t) || !id) bad('Name the item that was opened.');
    if (!byType.has(t)) byType.set(t, new Set()); byType.get(t).add(id);
  }
  let recorded = 0, refused = 0; // recorded: rows actually written (a first open, or a refreshed stale one)
  tx(() => {
    const at = now();
    for (const [t, set] of byType) {
      const ok = openableIds(ctx.user, t, [...set]);
      for (const [id, since] of ok) recorded += recordView(t, id, ctx.user.id, since, at);
      refused += set.size - ok.size;
    }
  });
  if (one && refused) forbid();
  return { ok: true, recorded, refused };
});
function activityRows(where, limit, ...params) {
  return q.all(`SELECT a.*, u.name AS user_name, u.role AS user_role, d.name AS department_name, p.name AS project_name
    FROM activity a LEFT JOIN users u ON u.id=a.user_id LEFT JOIN departments d ON d.id=a.department_id LEFT JOIN projects p ON p.id=a.project_id
    WHERE ${where} ORDER BY a.created_at DESC LIMIT ${Number(limit) || 100}`, ...params);
}
route('GET', '/api/activity', (ctx) => {
  if (!seesOverview(ctx.user)) forbid('Only the coordinator can see the activity feed.');
  const u = new URL(ctx.req.url, 'http://x'); const wh = []; const ps = [];
  if (u.searchParams.get('department')) { wh.push('a.department_id=?'); ps.push(int(u.searchParams.get('department'))); }
  if (u.searchParams.get('user')) { wh.push('a.user_id=?'); ps.push(int(u.searchParams.get('user'))); }
  if (u.searchParams.get('project')) { wh.push('a.project_id=?'); ps.push(int(u.searchParams.get('project'))); }
  if (u.searchParams.get('documents') === '1') wh.push(`a.action IN ('document_viewed','document_downloaded','document_uploaded','paper_uploaded')`);
  return { activity: activityRows(wh.length ? wh.join(' AND ') : '1=1', Math.min(500, int(u.searchParams.get('limit')) || 200), ...ps) };
});

// ---------------------------------------------------------------- people, templates, departments (admin)
route('GET', '/api/users', (ctx) => {
  const u = new URL(ctx.req.url, 'http://x'); const did = int(u.searchParams.get('department'));
  if (isOversight(ctx.user) && !did) return { users: q.all(`SELECT id,name,email,COALESCE(phone,'') AS phone,role,department_id,active,email_notify,created_at FROM users ORDER BY active DESC, role='admin' DESC, role='ceo' DESC, department_id, role='lead' DESC, name`).map((r) => ({ ...r, email_allowed: emailAllowed(r.email) })), email_domains: emailDomains().join(',') }; // C5: false = outside the company domains (cannot sign in unless admin)
  // Members may look up names in any department, so they can tag people on requests.
  return { users: q.all(`SELECT id,name,role,department_id FROM users WHERE active=1 AND department_id=? ORDER BY role='lead' DESC, name`, did || ctx.user.department_id) };
});
const ROLE_NAME = { admin: 'Coordinator', ceo: 'CEO', lead: 'Lead', member: 'Member' };
route('POST', '/api/users', async (ctx) => {
  requireAdmin(ctx.user); const b = ctx.body;
  const name = str(b.name, 120), email = str(b.email, 200).toLowerCase(), role = b.role, did = int(b.department_id) || null;
  if (!name || !email.includes('@')) bad('Name and a valid email are required.');
  checkDomain(email);
  if (!['admin', 'ceo', 'lead', 'member'].includes(role)) bad('Choose a role.');
  if ((role === 'lead' || role === 'member') && !activeDept(did)) bad('Leads and members must belong to an active department.');
  const password = String(b.password || '') || crypto.randomBytes(6).toString('base64url');
  if (password.length < 8) bad('Password must be at least 8 characters.');
  const hash = await hashPasswordAsync(password); // before the duplicate check, so the check and the insert below run with no await between them
  if (q.get(`SELECT id FROM users WHERE lower(email)=?`, email)) bad('That email is already in use.');
  const r = q.run(`INSERT INTO users (name,email,password,role,department_id,must_change_password,created_at,phone) VALUES (?,?,?,?,?,1,?,?)`, name, email, hash, role, (role === 'admin' || role === 'ceo') ? null : did, now(), str(b.phone, 40));
  log(ctx.user, 'user_created', { entity_type: 'user', entity_id: r.lastInsertRowid, department_id: did, detail: `${name} (${role})` });
  let emailed = false, emailError = null;
  if (b.send_email) {
    const base = getSet('public_url', '').replace(/\/+$/, '');
    const text = `Hello ${name},\n\nAn account was created for you on Roots at MK Roots.\n\nSign in with:\nEmail: ${email}\nTemporary password: ${password}\n\nYou will be asked to choose your own password the first time you sign in.\n${base ? '\nOpen Roots: ' + base + '\n' : ''}\nRoots · MK Roots`;
    const cfg = mailCfg();
    if (TEST_COPY) emailError = TEST_COPY_NO_EMAIL;
    else if (!cfg.host || !cfg.from) emailError = 'Set up the mail server in Setup → Email first.';
    else { try { await smtpSend(cfg, [email], 'Your Roots account', text); emailed = true; } catch (e) { emailError = e.message; } }
  }
  return { id: r.lastInsertRowid, password, emailed, emailError };
});
route('POST', '/api/users/:id/send-login', async (ctx) => {
  requireAdmin(ctx.user); const u = q.get(`SELECT * FROM users WHERE id=?`, int(ctx.params.id)) || notFound('Person not found.');
  const cfg = mailCfg(); if (!TEST_COPY && (!cfg.host || !cfg.from)) bad('Set up the mail server in Setup → Email first.');
  if (!TEST_COPY && !emailAllowed(u.email)) bad(emailRule()); // C5: a new password is only ever emailed to a company address, and nothing changes if it cannot be
  const password = String(ctx.body.password || '') || crypto.randomBytes(6).toString('base64url');
  if (password.length < 8) bad('Password must be at least 8 characters.');
  const hash = await hashPasswordAsync(password);
  q.run(`UPDATE users SET password=?, must_change_password=1 WHERE id=?`, hash, u.id); q.run(`DELETE FROM sessions WHERE user_id=?`, u.id);
  if (TEST_COPY) { // a test copy sends no email: the coordinator reads the new password from the screen
    log(ctx.user, 'login_reset', { entity_type: 'user', entity_id: u.id, detail: u.name });
    return { ok: true, password, emailed: false };
  }
  const base = getSet('public_url', '').replace(/\/+$/, '');
  const text = `Hello ${u.name},\n\nHere is your Roots sign-in.\n\nEmail: ${u.email}\nTemporary password: ${password}\n\nYou will be asked to choose your own password the first time you sign in.\n${base ? '\nOpen Roots: ' + base + '\n' : ''}\nRoots · MK Roots`;
  try { await smtpSend(cfg, [u.email], 'Your Roots sign-in', text); } catch (e) { bad('Could not send the email: ' + e.message); }
  log(ctx.user, 'login_emailed', { entity_type: 'user', entity_id: u.id, detail: u.name });
  return { ok: true, sent_to: u.email };
});
route('PATCH', '/api/users/:id', async (ctx) => {
  requireAdmin(ctx.user); const b = ctx.body;
  // A new password is checked and hashed first; everything below then runs without waiting, so it works on the row as it is now.
  let newHash = null;
  if (b.password) { if (String(b.password).length < 8) bad('Password must be at least 8 characters.'); newHash = await hashPasswordAsync(String(b.password)); }
  const u = q.get(`SELECT * FROM users WHERE id=?`, int(ctx.params.id)) || notFound('User not found.');
  const role = b.role ?? u.role; if (!['admin', 'ceo', 'lead', 'member'].includes(role)) bad('Choose a role.');
  const did = (role === 'admin' || role === 'ceo') ? null : (int(b.department_id) ?? u.department_id);
  if ((role === 'lead' || role === 'member') && !activeDept(did)) bad('Leads and members must belong to an active department.');
  if (u.id === ctx.user.id && (role !== 'admin' || b.active === 0 || b.active === false)) bad('You cannot remove your own admin access.');
  let email = u.email;
  if (b.email !== undefined && str(b.email, 200).toLowerCase() !== u.email.toLowerCase()) {
    email = str(b.email, 200).toLowerCase(); if (!email.includes('@')) bad('Enter a valid email.'); checkDomain(email);
    if (q.get(`SELECT id FROM users WHERE lower(email)=? AND id<>?`, email, u.id)) bad('That email is already in use.');
  }
  q.run(`UPDATE users SET name=?, email=?, role=?, department_id=?, active=?, email_notify=? WHERE id=?`, str(b.name ?? u.name, 120) || u.name, email, role, did,
    b.active === undefined ? u.active : (b.active ? 1 : 0), b.email_notify === undefined ? u.email_notify : (b.email_notify ? 1 : 0), u.id);
  if (b.phone !== undefined) q.run(`UPDATE users SET phone=? WHERE id=?`, str(b.phone, 40), u.id);
  if (newHash) { q.run(`UPDATE users SET password=?, must_change_password=1 WHERE id=?`, newHash, u.id); q.run(`DELETE FROM sessions WHERE user_id=?`, u.id); }
  if (b.active === 0 || b.active === false) q.run(`DELETE FROM sessions WHERE user_id=?`, u.id);
  log(ctx.user, 'user_updated', { entity_type: 'user', entity_id: u.id, department_id: did, detail: `${u.name} → ${role}${b.active === 0 || b.active === false ? ', deactivated' : ''}` });
  // C7 (Task A4): a Setup change that affects the person (department, role, switched off or on) is told to them, and to nobody else (fix
  // round M2). A name, email, phone, password or email-alert change is not announced.
  const after = q.get(`SELECT name, active, role, department_id FROM users WHERE id=?`, u.id), what = [];
  if (after.department_id !== u.department_id && after.department_id != null) what.push(`You moved to ${deptName(after.department_id)}`);
  if (after.role !== u.role) what.push(`Your role is now ${ROLE_NAME[after.role]}`);
  if (after.active !== u.active) what.push(after.active ? 'Your account was switched on again' : 'Your account was switched off');
  if (what.length) notify([u.id], 'account', 'Your account was updated', what.join(' · '), '#/', ctx.user.id);
  const saved = q.get(`SELECT active, role, email FROM users WHERE id=?`, u.id); // C5: the save worked, but say so if this person now cannot sign in
  return { ok: true, cannot_sign_in: saved.active === 1 && saved.role !== 'admin' && !emailAllowed(saved.email) };
});
route('POST', '/api/templates', (ctx) => {
  if (!isOversight(ctx.user)) forbid('Only the coordinator or CEO can define checklist items.');
  const did = int(ctx.body.department_id); if (!dept(did)) bad('Choose a department.');
  const name = str(ctx.body.name, 120); if (!name) bad('Name the checklist item.');
  const sort = (q.get(`SELECT COALESCE(MAX(sort),-1) m FROM task_templates WHERE department_id=?`, did).m) + 1;
  const r = q.run(`INSERT INTO task_templates (department_id,name,sort) VALUES (?,?,?)`, did, name, sort);
  log(ctx.user, 'task_defined', { entity_type: 'template', entity_id: r.lastInsertRowid, department_id: did, detail: name });
  notify(deptUserIds(did), 'checklist', `New checklist item for ${deptName(did)}: ${name}`, `by ${ctx.user.name}`, `#/dept/${did}`, ctx.user.id); // C7 (Task A4): every project of theirs now asks for it
  return { id: r.lastInsertRowid };
});
route('DELETE', '/api/templates/:id', (ctx) => {
  if (!isOversight(ctx.user)) forbid();
  const t = q.get(`SELECT * FROM task_templates WHERE id=?`, int(ctx.params.id)) || notFound('Checklist item not found.');
  q.run(`DELETE FROM task_templates WHERE id=?`, t.id);
  log(ctx.user, 'task_removed', { entity_type: 'template', entity_id: t.id, department_id: t.department_id, detail: t.name });
  notify(deptUserIds(t.department_id), 'checklist', `Checklist item removed from ${deptName(t.department_id)}: ${t.name}`, `by ${ctx.user.name}`, `#/dept/${t.department_id}`, ctx.user.id); // C7 (Task A4)
  return { ok: true };
});
// The checked new values of one department from a request body (name, colour, tools, active). Throws a 400 for a bad entry.
// Shared by the one-department route and the whole-page batch, so both follow exactly the same rules.
// The Installation tool rules look at the whole save at once, so the two routes check them after this (instToolRules).
function deptChanges(d, b) {
  let mods = d.modules;
  if (Array.isArray(b.modules)) { const m = b.modules.filter((x) => ALL_MODULES.includes(x)); if (!m.length) bad('Give the department at least one tool.'); mods = ALL_MODULES.filter((x) => m.includes(x)).join(','); }
  return { name: str(b.name ?? d.name, 80) || d.name, color: /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : d.color, modules: mods, active: b.active === undefined ? d.active : (b.active ? 1 : 0) };
}
function saveDept(user, d, c) {
  q.run(`UPDATE departments SET name=?, color=?, modules=?, active=? WHERE id=?`, c.name, c.color, c.modules, c.active, d.id);
  log(user, 'department_updated', { entity_type: 'department', entity_id: d.id, department_id: d.id, detail: d.name });
  instAfterDeptSave();
}
route('PATCH', '/api/departments/:id', (ctx) => {
  requireAdmin(ctx.user); const d = dept(int(ctx.params.id)) || notFound('Department not found.');
  const c = deptChanges(d, ctx.body);
  const refused = instToolRules([[d, c]]); if (refused) bad(refused[0] === d.id ? refused[2] : `${refused[1]}: ${refused[2]}`); // another department named when it is the one left wrong
  saveDept(ctx.user, d, c);
  sendLater(instLinkAll()); // Installation 1.6 (4.7 step 5): tools switched on, or the projects made while they were off, are linked now
  return { ok: true };
});
// Setup → Departments & tools saves the whole page at once (spec 17.16): every entry is checked first, then all are written in one
// transaction, so either every department is saved or none is. The reply names the first department with a problem.
route('PATCH', '/api/departments', (ctx) => {
  requireAdmin(ctx.user);
  const list = ctx.body.departments;
  if (!Array.isArray(list) || !list.length) bad('Send the departments to save.');
  const seen = new Set();
  const checked = list.map((b) => {
    if (!b || typeof b !== 'object' || int(b.id) == null) bad('Each department needs its id.');
    const id = int(b.id);
    const fail = (msg) => { throw new HttpError(400, msg, { department_id: id }); };
    const d = dept(id); if (!d) fail(`Department ${id}: Department not found.`);
    if (seen.has(id)) fail(`${d.name}: listed twice.`); seen.add(id);
    try { return [d, deptChanges(d, b)]; } catch (e) { if (e instanceof HttpError) fail(`${d.name}: ${e.message}`); throw e; }
  });
  const refused = instToolRules(checked); // on the batch's final state (Installation tools, Task 4 review M-1 / I-2)
  if (refused) { const [rid, name, msg] = refused; throw new HttpError(400, `${name}: ${msg}`, { department_id: rid }); }
  tx(() => { for (const [d, c] of checked) saveDept(ctx.user, d, c); });
  sendLater(instLinkAll()); // Installation 1.6 (4.7 step 5), as above
  return { ok: true, saved: checked.length };
});
route('DELETE', '/api/departments/:id', (ctx) => {
  requireAdmin(ctx.user); const d = dept(int(ctx.params.id)) || notFound('Department not found.');
  if (deptUsage(d.id)) {
    q.run(`UPDATE departments SET active=0 WHERE id=?`, d.id);
    const where = deptSettingsUse(d.id); // Installation settings that name it: said plainly, so Setup can tell the coordinator where
    log(ctx.user, 'department_removed', { entity_type: 'department', entity_id: d.id, detail: d.name + ' (hidden, its history is kept)' + (where.length ? '; still named in Setup → Installation: ' + where.join(', ') : '') });
    return where.length ? { hidden: true, named_in: where } : { hidden: true };
  }
  // review I-2: its stage templates are setup data like its checklist items; they go in the same tx (items cascade, levels.template_item_id
  // becomes NULL). 1.2 does not know the table, so on a rolled-back install it cannot delete such a department (Task 21 rollback notes).
  tx(() => { q.run(`DELETE FROM task_templates WHERE department_id=?`, d.id); q.run(`DELETE FROM stage_templates WHERE department_id=?`, d.id); q.run(`DELETE FROM departments WHERE id=?`, d.id); });
  log(ctx.user, 'department_removed', { entity_type: 'department', entity_id: d.id, detail: d.name });
  return { deleted: true };
});
route('POST', '/api/departments', (ctx) => {
  requireAdmin(ctx.user); const name = str(ctx.body.name, 80); if (!name) bad('Department name is required.');
  const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || ('dept-' + Date.now());
  if (q.get(`SELECT id FROM departments WHERE key=?`, key)) bad('A department with that name already exists.');
  const sort = (q.get(`SELECT COALESCE(MAX(sort),-1) m FROM departments`).m) + 1;
  const r = q.run(`INSERT INTO departments (key,name,color,sort,modules) VALUES (?,?,?,?,?)`, key, name, /^#[0-9a-fA-F]{6}$/.test(ctx.body.color || '') ? ctx.body.color : '#A89F8C', sort, DEFAULT_MODULES);
  return { id: r.lastInsertRowid };
});

// ---------------------------------------------------------------- calls & visits log (reception)
const LOG_KINDS = { call_in: 'Incoming call', call_out: 'Outgoing call', visit: 'Visit', paper: 'Paper received', other: 'Other' };
route('POST', '/api/logs', (ctx) => {
  const b = ctx.body; const did = isOversight(ctx.user) ? int(b.department_id) : ctx.user.department_id;
  if (!did || !dept(did)) bad('Choose a department.'); assertDept(ctx.user, did); requireModule(ctx.user, did, 'log');
  const subject = str(b.subject, 200); if (!subject) bad('Write what it was about.');
  const kind = Object.hasOwn(LOG_KINDS, b.kind) ? b.kind : 'other'; // own keys only: "__proto__" and "constructor" are not kinds
  const r = q.run(`INSERT INTO logs (department_id,kind,contact,phone,subject,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`, did, kind, str(b.contact, 120), str(b.phone, 40), subject, str(b.notes), ctx.user.id, now());
  log(ctx.user, 'log_added', { entity_type: 'log', entity_id: r.lastInsertRowid, department_id: did, detail: `${LOG_KINDS[kind]}: ${subject}${b.contact ? ' — ' + str(b.contact, 120) : ''}` });
  return { id: r.lastInsertRowid };
});
// Calls & visits: search (the full history, newest 300 matches) and edit. `%`, `_` and `\` in what the person types are escaped, so they are searched as plain characters.
const likeEsc = (s) => s.replace(/[\\%_]/g, '\\$&');
const LOG_FIELDS = ['contact', 'phone', 'subject', 'notes'];
route('GET', '/api/logs', (ctx) => {
  const sp = new URL(ctx.req.url, 'http://x').searchParams; const did = int(sp.get('department')) || ctx.user.department_id;
  if (!did) bad('Choose a department.'); assertDept(ctx.user, did); requireModule(ctx.user, did, 'log'); if (!dept(did)) notFound('Department not found.');
  const text = str(sp.get('q'), 100); const where = ['l.department_id=?']; const ps = [did];
  if (text) {
    const conds = LOG_FIELDS.map((f) => `l.${f} LIKE ? ESCAPE '\\'`); const pat = '%' + likeEsc(text) + '%'; ps.push(...LOG_FIELDS.map(() => pat));
    // A number typed with spaces, dashes or brackets also finds the same number written another way ("100 000" finds 0100000…, "555 1212" finds 0100-555-1212).
    // Only a phone-like query of 6+ digits, compared with the phone column alone: words never match digits, and a short run such as "(100)" is not joined across the groups of another number.
    const digits = text.replace(/\D/g, '');
    if (/^[\d\s+()-]+$/.test(text) && digits.length >= 6) { conds.push(`REPLACE(REPLACE(REPLACE(REPLACE(l.phone,' ',''),'-',''),'(',''),')','') LIKE ? ESCAPE '\\'`); ps.push('%' + likeEsc(text.replace(/[\s()-]/g, '')) + '%'); }
    where.push('(' + conds.join(' OR ') + ')');
  }
  return { logs: q.all(`SELECT l.*, u.name AS created_by_name, e.name AS edited_by_name FROM logs l JOIN users u ON u.id=l.created_by LEFT JOIN users e ON e.id=l.edited_by
    WHERE ${where.join(' AND ')} ORDER BY l.created_at DESC, l.id DESC LIMIT 300`, ...ps) };
});
route('PATCH', '/api/logs/:id', (ctx) => {
  const l = q.get(`SELECT * FROM logs WHERE id=?`, int(ctx.params.id)) || notFound(); requireModule(ctx.user, l.department_id, 'log');
  if (!(isOversight(ctx.user) || l.created_by === ctx.user.id || (ctx.user.role === 'lead' && ctx.user.department_id === l.department_id))) forbid();
  const b = ctx.body; const has = (k) => b[k] !== undefined;
  if (has('kind') && !Object.hasOwn(LOG_KINDS, b.kind)) bad('Choose a type.');
  const subject = has('subject') ? str(b.subject, 200) : l.subject; if (!subject) bad('Subject is required.');
  const next = { kind: has('kind') ? b.kind : l.kind, contact: has('contact') ? str(b.contact, 120) : l.contact, phone: has('phone') ? str(b.phone, 40) : l.phone, subject, notes: has('notes') ? str(b.notes) : l.notes };
  q.run(`UPDATE logs SET kind=?, contact=?, phone=?, subject=?, notes=?, edited_at=?, edited_by=? WHERE id=?`, next.kind, next.contact, next.phone, next.subject, next.notes, now(), ctx.user.id, l.id);
  log(ctx.user, 'log_edited', { entity_type: 'log', entity_id: l.id, department_id: l.department_id, detail: `${LOG_KINDS[next.kind]}: ${next.subject}${next.contact ? ' — ' + next.contact : ''}` });
  // C7 (Task A4): someone else changed an entry this person logged (their own edits tell nobody)
  notify([l.created_by], 'log', `Your calls & visits entry was edited: ${next.subject}`, `by ${ctx.user.name}`, `#/dept/${l.department_id}/log`, ctx.user.id);
  return { ok: true };
});
route('DELETE', '/api/logs/:id', (ctx) => {
  const l = q.get(`SELECT * FROM logs WHERE id=?`, int(ctx.params.id)) || notFound(); requireModule(ctx.user, l.department_id, 'log');
  if (!(isOversight(ctx.user) || l.created_by === ctx.user.id)) forbid();
  q.run(`DELETE FROM logs WHERE id=?`, l.id);
  notify([l.created_by], 'log', `Your calls & visits entry was removed: ${l.subject}`, `by ${ctx.user.name}`, `#/dept/${l.department_id}/log`, ctx.user.id); // C7 (Task A4)
  return { ok: true };
});

// ---------------------------------------------------------------- login activity (coordinator)
route('GET', '/api/logins', (ctx) => {
  if (!seesOverview(ctx.user)) forbid('Only the coordinator can see login activity.');
  const u = new URL(ctx.req.url, 'http://x'); const uid = int(u.searchParams.get('user'));
  return {
    logins: q.all(`SELECT l.*, us.name AS user_name, us.role AS user_role, d.name AS department_name FROM logins l LEFT JOIN users us ON us.id=l.user_id
      LEFT JOIN departments d ON d.id=us.department_id ${uid ? 'WHERE l.user_id=?' : ''} ORDER BY l.created_at DESC LIMIT 500`, ...(uid ? [uid] : [])),
    sessions: q.all(`SELECT s.rowid AS sid, s.created_at, s.last_seen, s.ip, s.device, s.user_id, u.name AS user_name, u.role AS user_role, d.name AS department_name
      FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN departments d ON d.id=u.department_id WHERE s.expires_at > ? ORDER BY s.last_seen DESC`, now()),
  };
});
route('DELETE', '/api/sessions/:sid', (ctx) => {
  if (!seesOverview(ctx.user)) forbid();
  const s = q.get(`SELECT s.rowid AS sid, s.user_id, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.rowid=?`, int(ctx.params.sid)) || notFound('Session not found.');
  q.run(`DELETE FROM sessions WHERE rowid=?`, s.sid);
  q.run(`INSERT INTO logins (user_id,email,event,ip,device,created_at) VALUES (?,?,?,?,?,?)`, s.user_id, s.email, 'signed_out_by_admin', '', ctx.user.name, now());
  return { ok: true };
});

// ---------------------------------------------------------------- email (company mail server, SMTP)
const tls = require('tls');
const EMAIL_CATS = { request: 'requests', problem: 'problems', security: 'problems', submission: 'submissions', verified: 'submissions', returned: 'submissions', file: 'file_access',
  project: 'updates', signed: 'updates', phase: 'updates', level: 'updates', progress: 'updates', paper: 'updates', document: 'updates',
  // Installation 1.6 (spec 14.9): jobs and visits go with Requests, warranty and service reminders have their own category, the rest is "everything else"
  inst_job: 'requests', inst_visit: 'requests', inst_warranty: 'service', inst_service: 'service', inst_import: 'updates', inst_device: 'updates', inst_settings: 'updates' };
const mailCfg = () => ({ host: getSet('smtp_host'), port: int(getSet('smtp_port', '')) || (getSet('smtp_secure', 'starttls') === 'ssl' ? 465 : 587), secure: getSet('smtp_secure', 'starttls'), user: getSet('smtp_user'),
  pass: getSet('smtp_pass'), from: getSet('smtp_from'), strict: getSet('smtp_strict', '1') === '1' });
function smtpSend(cfg, to, subject, text) {
  if (TEST_COPY) return Promise.reject(new Error(TEST_COPY_NO_EMAIL)); // belt and braces: no caller can send mail from a test copy
  // second guard (C5): one address per recipient, never a line break (SMTP command injection) or a comma (a second mailbox in To:)
  if (to.some((t) => /[\r\n,]/.test(String(t)))) return Promise.reject(new Error('That is not a single valid email address.'));
  return new Promise((resolve, reject) => {
    let sock, buf = '', waiting = [], replies = [], finished = false;
    const fail = (e) => { if (finished) return; finished = true; clearTimeout(timer); try { sock.destroy(); } catch { /* */ } reject(e); };
    const timer = setTimeout(() => fail(new Error('The mail server did not answer in time.')), 25000);
    const onData = (d) => { buf += d.toString('utf8'); let m;
      while ((m = buf.match(/^((?:\d{3}-[^\r\n]*\r?\n)*)(\d{3})(?: ([^\r\n]*))?\r?\n/))) { buf = buf.slice(m[0].length); const r = { code: +m[2], text: (m[3] || '').trim() }; if (waiting.length) waiting.shift()(r); else replies.push(r); } };
    const read = () => new Promise((res) => (replies.length ? res(replies.shift()) : waiting.push(res)));
    const hook = (so) => { so.on('data', onData); so.on('error', (e) => fail(new Error('Could not reach the mail server: ' + e.message))); };
    const opts = { host: cfg.host, port: cfg.port, servername: cfg.host, rejectUnauthorized: cfg.strict };
    sock = cfg.secure === 'ssl' ? tls.connect(opts) : net.connect({ host: cfg.host, port: cfg.port }); hook(sock);
    const send = (l) => sock.write(l + '\r\n');
    const expect = async (codes, what) => { const r = await read(); if (!codes.includes(r.code)) throw new Error(`The mail server refused ${what} (${r.code} ${r.text}).`); return r; };
    const b64 = (x) => Buffer.from(String(x), 'utf8').toString('base64');
    const fromAddr = (cfg.from.match(/<([^>]+)>/) || [null, cfg.from])[1].trim();
    (async () => {
      await expect([220], 'the connection'); send('EHLO dentflow'); await expect([250], 'the greeting');
      if (cfg.secure === 'starttls') {
        send('STARTTLS'); await expect([220], 'STARTTLS');
        sock.removeListener('data', onData); sock = tls.connect({ socket: sock, servername: cfg.host, rejectUnauthorized: cfg.strict }); hook(sock);
        await new Promise((res) => sock.once('secureConnect', res)); send('EHLO dentflow'); await expect([250], 'the greeting');
      }
      if (cfg.user) { send('AUTH LOGIN'); await expect([334], 'sign-in'); send(b64(cfg.user)); await expect([334], 'the user name'); send(b64(cfg.pass)); await expect([235], 'the password'); }
      send(`MAIL FROM:<${fromAddr}>`); await expect([250], 'the sender address');
      for (const t of to) { send(`RCPT TO:<${t}>`); await expect([250, 251], 'the address ' + t); }
      send('DATA'); await expect([354], 'the message');
      const body = b64(text).replace(/.{1,76}/g, '$&\r\n');
      const msg = [`From: ${cfg.from.includes('<') ? cfg.from : `Roots <${fromAddr}>`}`, `To: ${to.join(', ')}`, `Subject: =?UTF-8?B?${b64(subject)}?=`, `Date: ${new Date().toUTCString()}`,
        `Message-ID: <${crypto.randomBytes(12).toString('hex')}@dentflow>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n');
      sock.write(msg + '\r\n.\r\n'); await expect([250], 'the message'); send('QUIT');
      finished = true; clearTimeout(timer); try { sock.end(); } catch { /* */ } resolve();
    })().catch(fail);
  });
}
// majorIds (C7): the recipients for whom this is an urgent alert. They are emailed whatever the Setup → Email categories say (the owner's
// decision: urgent alerts always email); everyone else only when the notification's category is ticked. Either way only people with
// email on, at an allowed company address. Sending never holds up the request: it runs after it, one email at a time, and a failure is logged.
function queueEmail(userIds, type, title, body, link, majorIds = []) {
  if (TEST_COPY) return;
  const cfg = mailCfg(); if (!cfg.host || !cfg.from || !userIds.length) return;
  const cats = getSet('email_types', EMAIL_TYPES_DEFAULT).split(',');
  const ids = cats.includes(EMAIL_CATS[type] || 'updates') ? userIds : userIds.filter((id) => majorIds.includes(id)); if (!ids.length) return;
  const rows = q.all(`SELECT id, email FROM users WHERE active=1 AND email_notify=1 AND id IN (${ids.map(() => '?').join(',')})`, ...ids).filter((r) => !/@dentflow\.local$/.test(r.email) && emailAllowed(r.email)); // C5: alert emails only go to company addresses
  if (!rows.length) return;
  const base = getSet('public_url', '').replace(/\/+$/, '');
  // The screen travels as ?go=<hash> (17.19): a #fragment never reaches a server, so a sign-in step in front of DentFlow (Stage 2) would lose it.
  const text = `${title}\n${body || ''}\n\n${base ? 'Open Roots: ' + base + (link ? '/?go=' + encodeURIComponent(link) : '/') + '\n\n' : ''}Roots · MK Roots`;
  (async () => { for (const r of rows) { try { await smtpSend(cfg, [r.email], (majorIds.includes(r.id) ? 'Roots · Urgent: ' : 'Roots · ') + title, text); putSet('email_last_ok', now()); } catch (e) { putSet('email_last_error', now() + ' — ' + e.message); console.error('  Email failed:', e.message); } } })();
}

// ---------------------------------------------------------------- automatic backups
async function copyDirNew(src, dst) { // async so the server keeps answering while gigabytes of uploads are copied
  const fsp = fs.promises; let n = 0; if (!fs.existsSync(src)) return 0; await fsp.mkdir(dst, { recursive: true });
  for (const f of await fsp.readdir(src)) { const a = path.join(src, f), b = path.join(dst, f); const st = await fsp.stat(a);
    if (st.isDirectory()) n += await copyDirNew(a, b); else { const ex = await fsp.stat(b).catch(() => null); if (!ex || ex.size !== st.size) { await fsp.copyFile(a, b); n++; } } }
  return n;
}
// >>> backup-schedule (pure, no server state: tests/unit/backup-schedule.test.mjs runs this block from the source with a fake clock)
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
// The local day a scheduled check is due for, or null. A run belongs to the day it STARTED on: that day is what it records as done
// (backup_last_day) and as alerted (backup_alert_day), so a run that ends after midnight never makes the next night skip or stay quiet.
function nightlyDueDay(d, s) {
  const hs = String(s.backup_hour == null ? '' : s.backup_hour).trim(); const n = hs === '' ? NaN : Number(hs); // '' (Off) must not mean midnight
  if (!Number.isFinite(n) || !s.backup_dir || d.getHours() !== Math.trunc(n)) return null;
  const day = localDay(d); return s.backup_last_day === day ? null : day;
}
// A failure on `day` is told to people only when that day has not been alerted yet (pre-flight F20: once a day, not once per check).
const alertDue = (day, alertedDay) => alertedDay !== day;
// Plan D11: tests shorten the scheduler's check. Missing, non-finite or <= 0 means the default; the rest is kept within 100 ms .. 1 h
// (a larger value would overflow Node's timer and fire every millisecond).
const backupCheckMs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(3600000, Math.max(100, n)) : 300000; };
// <<< backup-schedule
let backupRunning = false;
// Starts a backup for `day` (the local day it belongs to) and returns the promise of its result. Everything that can be refused at once
// (test copy, already running, no folder) throws here, synchronously, so "Run backup now" can still answer 400 or 409. The copying itself
// starts on the next turn of the event loop, after the 202 has gone out (spec 17.19).
function startBackup(day = localDay()) {
  if (TEST_COPY) throw new HttpError(400, TEST_COPY_NO_BACKUP);
  if (backupRunning) throw new HttpError(409, 'A backup is already running. Try again in a minute.');
  const dir = getSet('backup_dir', '').trim(); if (!dir) throw new HttpError(400, 'Choose a backup folder first.');
  if (!fs.existsSync(dir)) throw new HttpError(400, 'That backup folder does not exist on the server computer.');
  backupRunning = true;
  return new Promise((r) => setImmediate(r)).then(() => runBackup(dir, day)).finally(() => { backupRunning = false; });
}
async function runBackup(dir, day) {
  const target = path.join(dir, 'DentFlow-backup'); fs.mkdirSync(path.join(target, 'database'), { recursive: true });
  const d = new Date(), stamp = `${localDay(d)}-${hhmm(d)}`; // local time, as the owner reads the clock
  const dbOut = path.join(target, 'database', `dentflow-${stamp}.db`); if (fs.existsSync(dbOut)) fs.rmSync(dbOut);
  db.exec(`VACUUM INTO '${dbOut.replace(/'/g, "''")}'`); // a consistent copy of the live database, WAL included
  const files = await copyDirNew(UPLOAD_DIR, path.join(target, 'uploads')) + await copyDirNew(path.join(DATA_DIR, 'branding'), path.join(target, 'branding'));
  const keep = Math.max(1, int(getSet('backup_keep', '30')) || 30);
  const snaps = fs.readdirSync(path.join(target, 'database')).filter((f) => /^dentflow-.*\.db$/.test(f)).sort();
  for (const old of snaps.slice(0, Math.max(0, snaps.length - keep))) fs.rmSync(path.join(target, 'database', old));
  const msg = `${now()} — database saved, ${files} new file(s) copied`; putSet('backup_last', msg); putSet('backup_last_day', day); // the day it started for
  return msg;
}
const backupFailed = (e) => { putSet('backup_last', now() + ' — FAILED: ' + e.message); console.error('  Backup failed:', e.message); };
// A failed scheduled backup is tried again on every check within the hour, but the coordinator (and the CEO with the Overview) is told
// at most once for that night (F20). The alerted day is kept in settings, so a restart does not repeat it.
function nightlyFailed(e, day) {
  backupFailed(e);
  if (!alertDue(day, getSet('backup_alert_day'))) return;
  putSet('backup_alert_day', day);
  notify(overviewIds(), 'security', 'Nightly backup failed', e.message, '#/setup');
}
const BACKUP_CHECK_MS = backupCheckMs(process.env.BACKUP_CHECK_MS);
if (!TEST_COPY) setInterval(() => { // a test copy never backs up (it would write into a folder the owner thinks of as the live backup)
  let day = null;
  try {
    if (backupRunning) return;
    day = nightlyDueDay(new Date(), { backup_hour: getSet('backup_hour', ''), backup_dir: getSet('backup_dir', ''), backup_last_day: getSet('backup_last_day', '') });
    if (day) startBackup(day).catch((e) => nightlyFailed(e, day));
  } catch (e) { try { nightlyFailed(e, day || localDay()); } catch (e2) { console.error('  Backup failed:', e2.message); } }
}, BACKUP_CHECK_MS).unref();

// ---------------------------------------------------------------- hourly clean-up and the 12 h request reminder (acceptance round 1, C4)
// >>> sweep-schedule (pure, no server state: tests/unit/sweep-schedule.test.mjs runs this block from the source)
// SWEEP_MS (tests only, like BACKUP_CHECK_MS): missing, non-finite or <= 0 means one hour; the rest is kept within 100 ms .. 1 h.
const sweepMs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(3600000, Math.max(100, n)) : 3600000; };
const REMIND_AFTER_MS = 12 * 3600e3;
// The start of a request's current open period: when it was sent, when 1.2 last reopened it (reopened_at) or, after a rollback, when 1.1
// last changed it (1.1 writes resolved_at on every change, a reopen included; 1.2 keeps resolved_at NULL on an open request). ISO times sort as text.
const remindFrom = (r) => [r.created_at, r.reopened_at, r.resolved_at].filter(Boolean).sort().pop();
// A reminder is due when the request is still open, 12 h into its open period, and nobody was reminded since that period started.
const reminderDue = (r, nowMs) => {
  if (r.status !== 'open') return false;
  const from = remindFrom(r);
  return !!from && Date.parse(from) <= nowMs - REMIND_AFTER_MS && !(r.reminded_at && r.reminded_at >= from);
};
// <<< sweep-schedule
const SWEEP_MS = sweepMs(process.env.SWEEP_MS);
const READ_KEEP_MS = 24 * 3600e3, NOTIF_CAP = 300, LOGIN_KEEP_MS = 180 * 864e5;
const ISO_TIME = '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*'; // only a real timestamp can be "older than": a blank or odd value is never deleted
// The ONLY rows this deletes: notifications read more than 24 h ago; notifications over 300 for one person (their oldest read ones first,
// then their oldest unread, but never an unread urgent one: ruling F20, its item still waits and R1 reads it once the item is dealt with);
// sessions past expiry; sign-in records (logins) older than 180 days. Nothing else, ever: activity, requests,
// problems, submissions, files, media and accounting are records and stay.
// Notifications are deleted only once nothing from before 1.2 is left to protect (fix I2): the backup-gated one-time clean-up has run
// (CLEANUP_FLAG) or 1.2 created this database (FRESH_DB_FLAG). Until then only sessions and sign-in records are tidied.
// Each kind is its own transaction with its own error report, so one failing kind never holds back the others (fix M4).
const notificationSweepAllowed = () => !!(getSet(CLEANUP_FLAG) || getSet(FRESH_DB_FLAG));
function sweepOld(t = Date.now()) {
  const stamp = new Date(t).toISOString(), before = (ms) => new Date(t - ms).toISOString();
  const out = {}, step = (name, fn) => { try { out[name] = tx(fn); } catch (e) { out[name] = null; console.error(`  Clean-up (${name}) failed:`, e.message); } };
  // a read row without read_at (read before 1.2, or by 1.1) ages from now; this only fills empty values, it deletes nothing
  step('read_at', () => Number(q.run(`UPDATE notifications SET read_at=? WHERE read_at IS NULL AND read=1`, stamp).changes));
  if (notificationSweepAllowed()) {
    step('read', () => Number(q.run(`DELETE FROM notifications WHERE read=1 AND read_at < ? AND read_at GLOB ?`, before(READ_KEEP_MS), ISO_TIME).changes));
    step('capped', () => {
      let n = 0;
      for (const r of q.all(`SELECT user_id, COUNT(*) n FROM notifications GROUP BY user_id HAVING COUNT(*) > ?`, NOTIF_CAP)) {
        n += Number(q.run(`DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE user_id=? AND (read=1 OR major IS NOT 1)
          ORDER BY CASE WHEN read=0 THEN 1 ELSE 0 END, created_at, id LIMIT ?)`, r.user_id, r.n - NOTIF_CAP).changes);
      }
      return n;
    });
  }
  step('sessions', () => Number(q.run(`DELETE FROM sessions WHERE expires_at < ? AND expires_at GLOB ?`, stamp, ISO_TIME).changes));
  step('logins', () => Number(q.run(`DELETE FROM logins WHERE created_at < ? AND created_at GLOB ?`, before(LOGIN_KEEP_MS), ISO_TIME).changes));
  return out;
}
// Who is reminded: the people who must answer it (requestActors, as for a new request) and always the coordinator.
const coordinatorIds = () => q.all(`SELECT id FROM users WHERE active=1 AND role='admin'`).map((r) => r.id);
// One urgent reminder per open period. reminded_at is written in the same transaction as the notifications, guarded by the value just
// read, so a reminder can never go out twice. Its earlier urgent alerts are read first (R1), so the banner shows the reminder once.
// The email goes out only after COMMIT (fix M6), and each request has its own try/catch, so one bad request never stops the rest (fix M3).
function remindUnanswered(t = Date.now()) {
  let sent = 0;
  for (const r of q.all(`SELECT * FROM requests WHERE status='open'`)) {
    try {
      if (!reminderDue(r, t)) continue;
      const mail = tx(() => {
        if (!q.run(`UPDATE requests SET reminded_at=? WHERE id=? AND status='open' AND reminded_at IS ?`, new Date(t).toISOString(), r.id, r.reminded_at).changes) return null;
        clearMajor('request', r.id);
        return notify([...requestActors(r), ...coordinatorIds()], 'request', `No answer for 12 hours: ${r.title}`,
          `Request from ${deptName(r.from_department_id)} to ${deptName(r.to_department_id)} · urgency ${r.urgency}/5`, `#/dept/${r.to_department_id}/requests`,
          { major: true, entity: ['request', r.id], deferEmail: true });
      });
      if (mail) { sent++; mail(); }
    } catch (e) { console.error(`  Request reminder failed (request ${r.id}):`, e.message); }
  }
  return sent;
}
// Backups (Task 31): VACUUM INTO is synchronous, so a snapshot is always one consistent moment and no sweep can run inside it. The deletions
// still wait while a backup is running (the next sweep does them), so nothing is removed while the uploads of that backup are being copied.
// Reminders are ordinary writes, like anyone's work during a backup, and are not held back.
setInterval(() => {
  if (!backupRunning) { try { sweepOld(); } catch (e) { console.error('  Clean-up failed:', e.message); } }
  try { remindUnanswered(); } catch (e) { console.error('  Request reminders failed:', e.message); }
}, SWEEP_MS).unref();

// ---------------------------------------------------------------- settings (coordinator)
const SETTING_KEYS = ['ceo_overview', 'public_url', 'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_from', 'smtp_strict', 'email_types', 'backup_dir', 'backup_hour', 'backup_keep'];
route('GET', '/api/settings', (ctx) => {
  requireAdmin(ctx.user);
  const o = {}; for (const k of SETTING_KEYS) o[k] = getSet(k, '');
  if (!q.get(`SELECT 1 FROM settings WHERE key='email_types'`)) o.email_types = EMAIL_TYPES_DEFAULT; o.smtp_secure = o.smtp_secure || 'starttls'; o.smtp_strict = o.smtp_strict || '1'; o.backup_keep = o.backup_keep || '30'; // email_types: nothing stored = the default; a stored empty list is "email nothing", shown unticked (M-8)
  o.has_smtp_pass = !!getSet('smtp_pass'); o.email_last_ok = getSet('email_last_ok'); o.email_last_error = getSet('email_last_error'); o.backup_last = getSet('backup_last');
  o.email_domains = emailDomains().join(','); // C5: always at least one
  o.data_dir = DATA_DIR; o.hidden_departments = q.all(`SELECT id,name FROM departments WHERE active=0 ORDER BY sort`);
  return o;
});
route('PATCH', '/api/settings', (ctx) => {
  requireAdmin(ctx.user); const b = ctx.body;
  // C5: the allowed email domains are checked first, so a refused list changes nothing at all; the list is stored normalised and is never empty
  let domainList = null;
  if (b.email_domains !== undefined) {
    domainList = parseDomains(b.email_domains);
    if (!domainList.length) bad(`Enter at least one company email domain, for example ${DEFAULT_EMAIL_DOMAIN}.`);
    const wrong = domainList.find((x) => !DOMAIN_RE.test(x)); if (wrong) bad(`“${wrong.slice(0, 60)}” is not an email domain. Write it like ${DEFAULT_EMAIL_DOMAIN}.`);
  }
  // Ruling F22 (final review): dry_run: true saves nothing and answers how many active people (not coordinators) who can sign in now the new
  // list would shut out. They are signed out at their next click, so Setup asks "N accounts will be signed out" before the real save.
  if (b.dry_run === true) {
    const cur = emailDomains(), next = domainList || cur;
    const wouldSignOut = q.all(`SELECT email FROM users WHERE active=1 AND role<>'admin'`).filter((u) => emailAllowedIn(u.email, cur) && !emailAllowedIn(u.email, next)).length;
    return { ok: true, dry_run: true, would_sign_out: wouldSignOut };
  }
  for (const k of SETTING_KEYS) if (b[k] !== undefined) putSet(k, str(b[k], 500));
  if (domainList) putSet('email_domains', domainList.join(','));
  if (b.smtp_pass) putSet('smtp_pass', String(b.smtp_pass).slice(0, 200));
  if (b.clear_smtp_pass) putSet('smtp_pass', '');
  log(ctx.user, 'settings_changed', { detail: Object.keys(b).filter((k) => k !== 'smtp_pass').join(', ') });
  return { ok: true, blocked: blockedCount() }; // blocked: active people (not coordinators) whose email is outside the list
});
route('POST', '/api/settings/test-email', async (ctx) => {
  requireAdmin(ctx.user); if (TEST_COPY) bad(TEST_COPY_NO_EMAIL);
  const cfg = mailCfg(); if (!cfg.host || !cfg.from) bad('Fill in the mail server and the From address, then save.');
  const to = str(ctx.body.to, 200) || ctx.user.email;
  try { await smtpSend(cfg, [to], 'Roots · test email', 'This is a test from Roots at MK Roots. Email notifications are working.'); putSet('email_last_ok', now()); }
  catch (e) { putSet('email_last_error', now() + ' — ' + e.message); bad(e.message); }
  return { ok: true, to };
});
// 202 at once; the Setup screen polls /api/settings until backup_last changes (a large uploads folder can take minutes to copy).
route('POST', '/api/backup/run', (ctx) => { requireAdmin(ctx.user); startBackup().catch(backupFailed); send(ctx.res, 202, { started: true }); return null; });


// ================================================================ ACCOUNTING MODULE (Phase 1)
// Chart of accounts, cost centers tied to DentFlow projects, double-entry journal with lead verification, reports.
db.exec(`
CREATE TABLE IF NOT EXISTS acc_accounts (id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
  parent_number TEXT, level TEXT NOT NULL CHECK(level IN ('main','sub','detail')), nature TEXT NOT NULL CHECK(nature IN ('debit','credit','both')),
  cc_type TEXT NOT NULL DEFAULT 'none' CHECK(cc_type IN ('none','devices','project','any')), note TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS acc_cost_centers (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('sector','project')), name TEXT NOT NULL,
  project_id INTEGER UNIQUE REFERENCES projects(id) ON DELETE SET NULL, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS acc_entries (id INTEGER PRIMARY KEY, entry_no INTEGER, date TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '',
  source_type TEXT NOT NULL DEFAULT 'manual', source_id INTEGER, status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','posted','void')),
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, posted_by INTEGER REFERENCES users(id), posted_at TEXT, return_note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS acc_lines (id INTEGER PRIMARY KEY, entry_id INTEGER NOT NULL REFERENCES acc_entries(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES acc_accounts(id), debit REAL NOT NULL DEFAULT 0, credit REAL NOT NULL DEFAULT 0,
  cost_center_id INTEGER REFERENCES acc_cost_centers(id), memo TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_acc_lines_entry ON acc_lines(entry_id);
CREATE INDEX IF NOT EXISTS idx_acc_lines_acct ON acc_lines(account_id);
`);
addCol('acc_entries', 'edited_by', 'INTEGER REFERENCES users(id)'); // last person who changed a draft; they cannot post it either

// Seeded exactly from the accountant's "شجرة الحسابات" sheet. Numbers, names and nature unchanged.
const COA = [
  ['1','الأصول (Assets)','Assets',null,'main','debit','none','إجمالي ممتلكات واستثمارات الشركة'],
  ['11','الأصول غير المتداولة (Fixed Assets)','Fixed assets','1','sub','debit','none','الأصول طويلة الأجل للشركة'],
  ['1111','السيارات ووسائل النقل','Vehicles','11','detail','debit','none','نقل الأجهزة الطبية ومعاينة مواقع التشطيب'],
  ['1121','أعداد وعدد مهندسي التركيب والصيانة','Installation tools & equipment','11','detail','debit','none','أدوات ومعدات الفنيين'],
  ['1131','أنظمة الحاسب الآلي وبرامج الـ ERP','IT systems & ERP software','11','detail','debit','none','البنية التكنولوجية للبرمجيات'],
  ['12','الأصول المتداولة (Current Assets)','Current assets','1','sub','debit','none','الأصول قصيرة الأجل والحركة'],
  ['121','المخزون (Inventory)','Inventory','12','sub','debit','none','حسابات مستودعات الشركة'],
  ['1211','مخزون الأجهزة الطبية والمعدات','Medical devices inventory','121','detail','debit','devices','ارتباط الزامي بخاصية الأرقام المسلسلة (Serial Numbers)'],
  ['1212','مخزون قطع غيار الأجهزة الطبية','Spare parts inventory','121','detail','debit','devices','مخصص لعقود الصيانة وخدمة ما بعد البيع'],
  ['1213','مخزون مواد ومستلزمات التشطيبات','Finishing materials inventory','121','detail','debit','project','سيراميك، دهانات، خامات ديكور ومقاولات'],
  ['122','العملاء والذمم المدينة','Customers & receivables','12','sub','debit','none','حسابات العملاء بالمشروعات والقطاعات'],
  ['1221','عملاء الأجهزة الطبية والمستشفيات','Medical device customers','122','detail','debit','devices','ارتباط بمركز تكلفة: قطاع الأجهزة الطبية'],
  ['1222','عملاء مشاريع التشطيبات والديكور','Finishing project customers','122','detail','debit','project','ارتباط بمركز تكلفة: مشروع التشطيب المخصص'],
  ['123','النقدية وما في حكمها','Cash & equivalents','12','sub','debit','none','السيولة النقدية والبنكية'],
  ['1231','الصندوق / الخزينة الرئيسية','Cash on hand','123','detail','debit','none','العهد النقدية اليومية للمصاريف النثرية'],
  ['1232','البنوك (الحسابات الجارية والاعتمادات)','Banks','123','detail','debit','none','حسابات التحويلات والشيكات والاعتمادات البنكية'],
  ['2','الخصوم والالتزامات (Liabilities)','Liabilities',null,'main','credit','none','التزامات الشركة تجاه الغير'],
  ['21','الخصوم المتداولة','Current liabilities','2','sub','credit','none','الالتزامات قصيرة الأجل'],
  ['2111','الموردون / الدائنون (محلي وخارجي)','Suppliers & creditors','21','detail','credit','none','موردي الأجهزة الطبية ومواد التشطيبات'],
  ['2112','أوراق الدفع (الشيكات المسحوبة)','Notes payable','21','detail','credit','none','أوراق تجارية وشيكات آجلة للموردين'],
  ['2113','دفعات مقدمة من العملاء (عربون وتعاقدات)','Customer advances','21','detail','credit','any','مقدمات عقود التشطيب وحجوزات الأجهزة'],
  ['2114','مصلحة الضرائب (قيمة مضافة مستحقة)','VAT payable','21','detail','credit','none','حساب تسوية ضريبة القيمة المضافة مدين/دائن'],
  ['3','حقوق الملكية (Equity)','Equity',null,'main','credit','none','رأس المال وأرباح الشركة'],
  ['3111','رأس المال','Capital','3','detail','credit','none','رأس مال الشركاء والمساهمين'],
  ['3112','الأرباح المحتجزة / المرحلة','Retained earnings','3','detail','credit','none','أرباح السنوات المالية السابقة'],
  ['3113','جاري الشركاء','Partners current account','3','detail','both','none','سحوبات وإضافات الشركاء الشخصية'],
  ['4','الإيرادات (Revenues)','Revenues',null,'main','credit','none','عوائد وأرباح الأنشطة'],
  ['41','إيرادات المبيعات والخدمات','Sales & service revenue','4','sub','credit','none','إجمالي إيرادات الشركة'],
  ['4111','إيرادات مبيعات الأجهزة الطبية','Medical device sales','41','detail','credit','devices','ارتباط بمركز تكلفة: قطاع الأجهزة الطبية'],
  ['4112','إيرادات عقود ومشاريع التشطيبات','Finishing project revenue','41','detail','credit','project','ارتباط بمركز تكلفة: مشروع التشطيب المخصص'],
  ['4113','إيرادات عقود الصيانة والخدمات الطبية','Maintenance & service revenue','41','detail','credit','devices','عقود الصيانة الدورية وخدمة ما بعد البيع'],
  ['5','المصروفات وتكلفة البضاعة المباعة (Expenses)','Expenses & cost of sales',null,'main','debit','none','إجمالي التكاليف والمصروفات'],
  ['51','تكلفة البضاعة المباعة والمشروعات','Cost of sales & projects','5','sub','debit','none','التكلفة المباشرة للإيراد'],
  ['5111','تكلفة الأجهزة الطبية المباعة','Cost of devices sold','51','detail','debit','devices','تطفأ مخزونياً فور إذن خروج الجهاز للعميل'],
  ['5112','تكلفة عقود ومشاريع التشطيبات','Cost of finishing projects','51','detail','debit','project','إجمالي الخامات والعمالة المباشرة للمشروع'],
  ['52','المصروفات العمومية والإدارية','General & administrative','5','sub','debit','none','مصروفات التشغيل العامة'],
  ['5211','رواتب وأجور الموظفين والمهندسين','Salaries & wages','52','detail','debit','none','المرتبات والأجور الشهرية'],
  ['5212','الإيجارات ومصاريف المقار والمعارض','Rent & premises','52','detail','debit','none','إيجار المعرض والمخزن الرئيسي'],
  ['5213','مصاريف التسويق والإعلانات الطبية','Marketing & advertising','52','detail','debit','none','الحملات الترويجية ومصاريف المؤتمرات'],
  ['5214','مصاريف النقل والشحن والتركيب','Transport, shipping & installation','52','detail','debit','none','تكاليف لوجستيات نقل الأجهزة لمواقع التركيب'],
];
if (!q.get(`SELECT id FROM acc_accounts LIMIT 1`)) {
  COA.forEach((a, i) => q.run(`INSERT INTO acc_accounts (number,name,name_en,parent_number,level,nature,cc_type,note,sort) VALUES (?,?,?,?,?,?,?,?,?)`, ...a, i));
}
if (!q.get(`SELECT id FROM acc_cost_centers WHERE kind='sector'`)) q.run(`INSERT INTO acc_cost_centers (kind,name,created_at) VALUES ('sector','قطاع الأجهزة الطبية — Medical Devices',?)`, now());
function ensureProjectCostCenter(pid) {
  const p = q.get(`SELECT id,name,doctor FROM projects WHERE id=?`, pid); if (!p) return null;
  const ex = q.get(`SELECT id FROM acc_cost_centers WHERE project_id=?`, pid); if (ex) return ex.id;
  return q.run(`INSERT INTO acc_cost_centers (kind,name,project_id,created_at) VALUES ('project',?,?,?)`, p.name + (p.doctor ? ' — ' + p.doctor : ''), pid, now()).lastInsertRowid;
}
q.all(`SELECT id FROM projects WHERE archived=0`).forEach((r) => ensureProjectCostCenter(r.id));

const accDeptIds = () => q.all(`SELECT id FROM departments WHERE active=1 AND (','||modules||',') LIKE '%,accounting,%'`).map((r) => r.id);
const canAcc = (u) => isOversight(u) || accDeptIds().includes(u.department_id);
const canPost = (u) => isOversight(u) || (u.role === 'lead' && accDeptIds().includes(u.department_id));
const bi = (ar, en) => `${ar} — ${en}`; // accounting messages are "<Arabic> — <English>"; the screen shows the part that matches its language
const NO_ACCESS = bi('ليس لديك صلاحية لهذا الإجراء', 'You do not have access to this.');
const NO_ENTRY = bi('القيد غير موجود', 'Entry not found.');
const NO_ACCOUNT = bi('الحساب غير موجود', 'Account not found.');
const NOT_ACC = bi('المحاسبة غير مفعّلة لقسمك', 'Accounting is not switched on for your department.');
const requireAcc = (u) => { if (!canAcc(u)) forbid(NOT_ACC); };
const money = (v) => Math.round((Number(v) || 0) * 100) / 100;
const MAX_AMOUNT = 1e12; // money() overflows to Infinity above about 1.8e306 and the reports would then show 0.00
// Ruling R4 (fix round 1): posting (verifying) an entry stays with the accounting leads, the coordinator and the CEO, so "awaiting
// verification" goes to accPosterIds (with nobody there, the coordinator and CEO, urgently). The books changing (a void, a budget) is told to
// accHeadIds: every accounting department's leads, or with no lead its members (R2).
const accPosterIds = () => accDeptIds().flatMap(leadIds);
const accHeadIds = () => accDeptIds().flatMap(deptHeads);
// The accounting journal a person's journal notification opens: their own accounting department, else the first one ('' when there is none).
const accLink = (userId) => { const ids = accDeptIds(), u = q.get(`SELECT department_id FROM users WHERE id=?`, userId); const id = u && ids.includes(u.department_id) ? u.department_id : ids[0]; return id ? `#/dept/${id}/accounting` : ''; };
// I2 (fix round 1): each recipient of a journal notification gets their own journal's link, so the people of a second accounting
// department are not dropped by the link guard. opts as for notify().
function notifyJournal(ids, title, body, actorId, opts = {}) {
  const groups = new Map();
  for (const id of new Set(ids.filter((x) => x != null && x !== actorId))) { const l = accLink(id); if (!groups.has(l)) groups.set(l, []); groups.get(l).push(id); }
  for (const [link, l] of groups) notify(l, 'entry', title, body, link, actorId, opts);
}
// "Journal entry #N awaiting verification" (a new draft, or one corrected after a return): urgent for the people who can post it, entity
// 'entry' so opening the journal or posting, returning, voiding or deleting it clears it (R1). Everyone else told gets a normal one.
function entryWaiting(e, title, body, actorId) {
  const posters = accPosterIds(), alerted = actors(posters, actorId);
  notifyJournal([...oversightIds(), ...posters], title, body, actorId, { major: alerted, entity: ['entry', Number(e.id)] });
}

route('GET', '/api/acc/accounts', (ctx) => { requireAcc(ctx.user); return { accounts: q.all(`SELECT * FROM acc_accounts ORDER BY number`), cost_centers: q.all(`SELECT c.*, p.department_id FROM acc_cost_centers c LEFT JOIN projects p ON p.id=c.project_id WHERE c.active=1 ORDER BY c.kind, c.name`) }; });
route('POST', '/api/acc/accounts', (ctx) => {
  if (!canPost(ctx.user)) forbid(bi('يمكن لرئيس المحاسبة أو المنسق أو الرئيس التنفيذي فقط إضافة الحسابات', 'Only the accounting lead, the coordinator or the CEO can add accounts.'));
  const b = ctx.body; const number = str(b.number, 12).replace(/\D/g, ''); const name = str(b.name, 160);
  if (!number || !name) bad(bi('رقم الحساب واسمه مطلوبان', 'Account number and name are required.'));
  if (q.get(`SELECT id FROM acc_accounts WHERE number=?`, number)) bad(bi('رقم الحساب موجود بالفعل', 'That account number already exists.'));
  const parent = number.length > 1 ? (q.get(`SELECT number FROM acc_accounts WHERE number=? `, number.slice(0, -1)) || q.get(`SELECT number FROM acc_accounts WHERE number=?`, number.slice(0, 2)) || q.get(`SELECT number FROM acc_accounts WHERE number=?`, number.slice(0, 1)) || {}).number || null : null;
  const level = number.length === 1 ? 'main' : number.length >= 4 ? 'detail' : 'sub';
  const nature = ['debit', 'credit', 'both'].includes(b.nature) ? b.nature : (q.get(`SELECT nature FROM acc_accounts WHERE number=?`, number[0]) || { nature: 'debit' }).nature;
  const cc = ['none', 'devices', 'project', 'any'].includes(b.cc_type) ? b.cc_type : 'none';
  const r = q.run(`INSERT INTO acc_accounts (number,name,name_en,parent_number,level,nature,cc_type,note,sort) VALUES (?,?,?,?,?,?,?,?,?)`, number, name, str(b.name_en, 160), parent, level, nature, cc, str(b.note, 300), 999);
  log(ctx.user, 'account_added', { entity_type: 'account', entity_id: r.lastInsertRowid, detail: `${number} ${name}` });
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/acc/accounts/:id', (ctx) => {
  if (!canPost(ctx.user)) forbid(NO_ACCESS);
  const a = q.get(`SELECT * FROM acc_accounts WHERE id=?`, int(ctx.params.id)) || notFound(NO_ACCOUNT); const b = ctx.body;
  if (b.active !== undefined && !b.active && a.active && q.get(`SELECT l.id FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id WHERE l.account_id=? AND e.status='posted' LIMIT 1`, a.id))
    bad(bi(`لا يمكن إيقاف الحساب ${a.number} لأن عليه قيود مرحّلة`, `Account ${a.number} has posted entries and cannot be deactivated.`));
  q.run(`UPDATE acc_accounts SET name=?, name_en=?, note=?, cc_type=?, active=? WHERE id=?`, str(b.name ?? a.name, 160) || a.name, str(b.name_en ?? a.name_en, 160), str(b.note ?? a.note, 300),
    ['none', 'devices', 'project', 'any'].includes(b.cc_type) ? b.cc_type : a.cc_type, b.active === undefined ? a.active : (b.active ? 1 : 0), a.id);
  return { ok: true };
});

function entryRows(where, ...params) {
  const entries = q.all(`SELECT e.*, u.name AS created_by_name, v.name AS posted_by_name FROM acc_entries e JOIN users u ON u.id=e.created_by LEFT JOIN users v ON v.id=e.posted_by WHERE ${where} ORDER BY e.date DESC, e.id DESC LIMIT 300`, ...params);
  const lines = entries.length ? q.all(`SELECT l.*, a.number, a.name AS account_name, c.name AS cost_center_name FROM acc_lines l JOIN acc_accounts a ON a.id=l.account_id LEFT JOIN acc_cost_centers c ON c.id=l.cost_center_id WHERE l.entry_id IN (${entries.map(() => '?').join(',')}) ORDER BY l.sort, l.id`, ...entries.map((e) => e.id)) : [];
  for (const e of entries) { e.lines = lines.filter((l) => l.entry_id === e.id); e.total = money(e.lines.reduce((s, l) => s + l.debit, 0)); }
  return entries;
}
route('GET', '/api/acc/entries', (ctx) => { requireAcc(ctx.user); const u = new URL(ctx.req.url, 'http://x'); const st = u.searchParams.get('status');
  const wh = []; const ps = []; if (st) { wh.push('e.status=?'); ps.push(st); }
  if (u.searchParams.get('cost_center')) { wh.push('e.id IN (SELECT entry_id FROM acc_lines WHERE cost_center_id=?)'); ps.push(int(u.searchParams.get('cost_center'))); }
  return { entries: entryRows(wh.length ? wh.join(' AND ') : '1=1', ...ps) }; });

// A real calendar day between 2000 and 2100 (the round trip through Date rejects 2026-02-30; the bounds reject 0000-01-01 and 9999-12-31)
const entryDate = (v) => {
  const d = str(v, 10); const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00Z') : null;
  if (!t || isNaN(t) || t.toISOString().slice(0, 10) !== d || d < '2000-01-01' || d > '2100-12-31') bad(bi('أدخل تاريخ قيد صحيحًا', 'Enter a valid entry date.'));
  return d;
};
function validateLines(rawLines) {
  const lines = (Array.isArray(rawLines) ? rawLines : []).filter((l) => l && typeof l === 'object').map((l, i) => ({ account_id: int(l.account_id), debit: money(l.debit), credit: money(l.credit), cost_center_id: int(l.cost_center_id) || null, memo: str(l.memo, 200), sort: i }))
    .filter((l) => l.account_id || l.debit || l.credit); // blank form rows are ignored; anything half-filled is checked below
  if (lines.length < 2) bad(bi('يحتاج القيد إلى سطر مدين وسطر دائن على الأقل', 'An entry needs at least one debit line and one credit line.'));
  let dr = 0, cr = 0;
  for (const l of lines) {
    if (!l.account_id) bad(bi('اختر حسابًا لكل سطر فيه مبلغ', 'Choose an account for every line that has an amount.'));
    if (!Number.isFinite(l.debit) || !Number.isFinite(l.credit) || l.debit > MAX_AMOUNT || l.credit > MAX_AMOUNT) bad(bi('المبلغ كبير جدًا', 'Amount is too large.'));
    if (l.debit < 0 || l.credit < 0) bad(bi('لا يمكن أن يكون المبلغ سالبًا. ضعه في الجانب الآخر بدلًا من ذلك', 'Amounts cannot be negative. Put the amount on the other side instead.'));
    if (l.debit > 0 && l.credit > 0) bad(bi('السطر إما مدين أو دائن وليس الاثنين معًا', 'A line is either a debit or a credit, not both.'));
    if (!(l.debit > 0) && !(l.credit > 0)) bad(bi('كل سطر يحتاج إلى مبلغ مدين أو دائن', 'Every line needs a debit or a credit amount.'));
    const a = q.get(`SELECT * FROM acc_accounts WHERE id=?`, l.account_id) || bad(bi('أحد الحسابات غير موجود', 'One of the accounts does not exist.'));
    if (!a.active) bad(bi(`الحساب ${a.number} موقوف. اختر حسابًا نشطًا`, `Account ${a.number} is inactive. Choose an active account.`));
    if (a.level !== 'detail') bad(bi(`الحساب ${a.number} حساب رئيسي. رحّل على حساب تفصيلي تحته`, `Account ${a.number} is a heading. Post to a detail account under it.`));
    const c = l.cost_center_id ? (q.get(`SELECT * FROM acc_cost_centers WHERE id=?`, l.cost_center_id) || bad(bi('مركز التكلفة غير موجود', 'Cost center not found.'))) : null;
    if (c && !c.active) bad(bi('مركز التكلفة هذا موقوف. اختر مركز تكلفة آخر', 'That cost center is inactive. Choose another one.'));
    if (a.cc_type !== 'none') {
      if (!c) bad(bi(`الحساب ${a.number} ${a.name} يجب ربطه بمركز تكلفة (${a.cc_type === 'devices' ? 'قطاع الأجهزة الطبية' : a.cc_type === 'project' ? 'مشروع' : 'قطاع أو مشروع'})`, `Account ${a.number} ${a.name} must be tied to a cost center (${a.cc_type === 'devices' ? 'the Medical Devices sector' : a.cc_type === 'project' ? 'a project' : 'sector or project'}).`));
      if (a.cc_type === 'devices' && c.kind !== 'sector') bad(bi(`الحساب ${a.number} يخص قطاع الأجهزة الطبية وليس مشروعًا`, `Account ${a.number} belongs to the Medical Devices sector, not a project.`));
      if (a.cc_type === 'project' && c.kind !== 'project') bad(bi(`الحساب ${a.number} يجب ربطه بمشروع محدد`, `Account ${a.number} must be tied to a specific project.`));
    }
    dr += l.debit; cr += l.credit;
  }
  if (money(dr) !== money(cr)) bad(bi(`القيد غير متوازن: المدين ${money(dr)} مقابل الدائن ${money(cr)}`, `Entry does not balance: debits ${money(dr)} vs credits ${money(cr)}.`));
  return { lines, total: money(dr) };
}
route('POST', '/api/acc/entries', (ctx) => {
  requireAcc(ctx.user); const b = ctx.body; const date = entryDate(b.date);
  const { lines, total } = validateLines(b.lines);
  const { r, no } = tx(() => {
    const no = (q.get(`SELECT COALESCE(MAX(entry_no),0) m FROM acc_entries`).m) + 1;
    const r = q.run(`INSERT INTO acc_entries (entry_no,date,memo,created_by,created_at) VALUES (?,?,?,?,?)`, no, date, str(b.memo, 300), ctx.user.id, now());
    const st = db.prepare(`INSERT INTO acc_lines (entry_id,account_id,debit,credit,cost_center_id,memo,sort) VALUES (?,?,?,?,?,?,?)`);
    lines.forEach((l) => st.run(r.lastInsertRowid, l.account_id, l.debit, l.credit, l.cost_center_id, l.memo, l.sort));
    return { r, no };
  });
  log(ctx.user, 'entry_drafted', { entity_type: 'entry', entity_id: r.lastInsertRowid, detail: `#${no} ${str(b.memo, 300)} (${total})` });
  entryWaiting({ id: r.lastInsertRowid }, `Journal entry #${no} awaiting verification`, `${str(b.memo, 120)} · ${total}`, ctx.user.id); // R4
  return { id: r.lastInsertRowid, entry_no: no };
});
route('PATCH', '/api/acc/entries/:id', (ctx) => {
  requireAcc(ctx.user); const e = q.get(`SELECT * FROM acc_entries WHERE id=?`, int(ctx.params.id)) || notFound(NO_ENTRY);
  if (e.status !== 'draft') bad(bi('لا يمكن تعديل القيد المرحّل. ألغِه وأنشئ قيدًا جديدًا', 'Posted entries cannot be edited. Void it and create a new one.'));
  if (e.created_by !== ctx.user.id && !canPost(ctx.user)) forbid(NO_ACCESS);
  const b = ctx.body; const date = entryDate(b.date ?? e.date); const { lines } = validateLines(b.lines);
  tx(() => {
    q.run(`UPDATE acc_entries SET date=?, memo=?, return_note='', edited_by=? WHERE id=?`, date, str(b.memo ?? e.memo, 300), ctx.user.id, e.id);
    q.run(`DELETE FROM acc_lines WHERE entry_id=?`, e.id);
    const st = db.prepare(`INSERT INTO acc_lines (entry_id,account_id,debit,credit,cost_center_id,memo,sort) VALUES (?,?,?,?,?,?,?)`);
    lines.forEach((l) => st.run(e.id, l.account_id, l.debit, l.credit, l.cost_center_id, l.memo, l.sort));
  });
  // C7 (Task A4): a draft corrected by its writer after a return is ready to be checked again; a draft changed by someone else is told to its
  // writer. The writer's other edits of their own draft tell nobody.
  if (e.created_by !== ctx.user.id) notifyJournal([e.created_by], `Journal entry #${e.entry_no} was changed by ${ctx.user.name}`, str(b.memo ?? e.memo, 120), ctx.user.id, { entity: ['entry', e.id] });
  else if (e.return_note) entryWaiting(e, `Journal entry #${e.entry_no} corrected, awaiting verification`, str(b.memo ?? e.memo, 120), ctx.user.id); // R4: waiting again
  return { ok: true };
});
route('POST', '/api/acc/entries/:id/post', (ctx) => {
  if (!canPost(ctx.user)) forbid(bi('يمكن لرئيس المحاسبة أو المنسق أو الرئيس التنفيذي فقط ترحيل القيد', 'Only the accounting lead, the coordinator or the CEO can post an entry.'));
  const e = q.get(`SELECT * FROM acc_entries WHERE id=?`, int(ctx.params.id)) || notFound(NO_ENTRY);
  if (e.status !== 'draft') bad(bi(`هذا القيد ${e.status === 'void' ? 'ملغي' : 'مرحّل'} بالفعل`, 'This entry is already ' + e.status + '.'));
  if (e.created_by === ctx.user.id || e.edited_by === ctx.user.id) forbid(bi('لا يمكنك ترحيل قيد كتبته أو عدّلته. يجب أن يراجعه رئيس محاسبة آخر أو المنسق أو الرئيس التنفيذي', 'You cannot post an entry you wrote or edited. Another accounting lead, the coordinator or the CEO must verify it.'));
  entryDate(e.date); // a draft stored before the date and amount limits existed must not reach the books
  validateLines(q.all(`SELECT * FROM acc_lines WHERE entry_id=?`, e.id));
  q.run(`UPDATE acc_entries SET status='posted', posted_by=?, posted_at=? WHERE id=?`, ctx.user.id, now(), e.id);
  log(ctx.user, 'entry_posted', { entity_type: 'entry', entity_id: e.id, detail: `#${e.entry_no} ${e.memo}` });
  clearMajor('entry', e.id); // R1 / R4: posted, so nobody is still asked to post it
  notifyJournal([e.created_by, ...oversightIds()], `Journal entry #${e.entry_no} posted`, `verified by ${ctx.user.name}`, ctx.user.id, { entity: ['entry', e.id] });
  return { ok: true };
});
route('POST', '/api/acc/entries/:id/return', (ctx) => {
  if (!canPost(ctx.user)) forbid(NO_ACCESS); const e = q.get(`SELECT * FROM acc_entries WHERE id=?`, int(ctx.params.id)) || notFound(NO_ENTRY);
  if (e.status !== 'draft') bad(bi('يمكن إرجاع القيود المسودة فقط', 'Only draft entries can be returned.')); const note = str(ctx.body.note, 300); if (!note) bad(bi('اكتب ما الذي يحتاج إلى تعديل', 'Say what needs to change.'));
  q.run(`UPDATE acc_entries SET return_note=? WHERE id=?`, note, e.id);
  clearMajor('entry', e.id); // R1 / R4: back with its writer; it waits again once corrected
  notifyJournal([e.created_by], `Journal entry #${e.entry_no} needs changes`, note, ctx.user.id, { entity: ['entry', e.id] });
  return { ok: true };
});
route('POST', '/api/acc/entries/:id/void', (ctx) => {
  if (!canPost(ctx.user)) forbid(NO_ACCESS); const e = q.get(`SELECT * FROM acc_entries WHERE id=?`, int(ctx.params.id)) || notFound(NO_ENTRY);
  if (e.source_type.startsWith('inventory_')) bad('This entry is linked to Inventory and cannot be voided in the journal.');
  if (e.status !== 'posted') bad(e.status === 'void' ? bi('القيد ملغي بالفعل', 'Already void.') : bi('يمكن إلغاء القيود المرحّلة فقط. احذف المسودة أو أرجعها بدلًا من ذلك', 'Only posted entries can be voided. Delete or return a draft instead.'));
  const note = str(ctx.body.note, 300); if (!note) bad(bi('اكتب سبب الإلغاء', 'Give a reason for voiding.'));
  q.run(`UPDATE acc_entries SET status='void', return_note=? WHERE id=?`, note, e.id);
  log(ctx.user, 'entry_voided', { entity_type: 'entry', entity_id: e.id, detail: `#${e.entry_no} ${e.memo}: ${note}` });
  // C7 (Task A4): the books changed: the writer, the person who posted it, Accounting's lead(s) and the coordinator and CEO
  clearMajor('entry', e.id);
  notifyJournal([e.created_by, e.posted_by, ...accHeadIds(), ...oversightIds()], `Journal entry #${e.entry_no} voided`, `${note} · by ${ctx.user.name}`, ctx.user.id, { entity: ['entry', e.id] });
  return { ok: true };
});
route('DELETE', '/api/acc/entries/:id', (ctx) => {
  requireAcc(ctx.user); const e = q.get(`SELECT * FROM acc_entries WHERE id=?`, int(ctx.params.id)) || notFound(NO_ENTRY);
  if (e.status !== 'draft') bad(bi('يمكن حذف المسودات فقط، أما القيود المرحّلة فتُلغى', 'Only drafts can be deleted; posted entries are voided instead.'));
  if (e.created_by !== ctx.user.id && !canPost(ctx.user)) forbid(NO_ACCESS);
  q.run(`DELETE FROM acc_entries WHERE id=?`, e.id);
  clearMajor('entry', e.id); // R1: no urgent banner for an entry that is gone
  notifyJournal([e.created_by], `Journal entry #${e.entry_no} was deleted`, `${e.memo ? e.memo.slice(0, 120) + ' · ' : ''}by ${ctx.user.name}`, ctx.user.id); // C7 (Task A4): someone else's draft only
  return { ok: true };
});

// reports — posted entries only
function balances(from, to, cc) {
  const wh = [`e.status='posted'`]; const ps = [];
  if (from) { wh.push('e.date>=?'); ps.push(from); } if (to) { wh.push('e.date<=?'); ps.push(to); } if (cc) { wh.push('l.cost_center_id=?'); ps.push(cc); }
  return q.all(`SELECT a.id, a.number, a.name, a.name_en, a.level, a.nature, a.parent_number, COALESCE(x.debit,0) AS debit, COALESCE(x.credit,0) AS credit
    FROM acc_accounts a LEFT JOIN (SELECT l.account_id, SUM(l.debit) AS debit, SUM(l.credit) AS credit FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id WHERE ${wh.join(' AND ')} GROUP BY l.account_id) x ON x.account_id=a.id
    WHERE a.active=1 OR a.level<>'detail' OR x.account_id IS NOT NULL ORDER BY a.number`, ...ps).map((r) => ({ ...r, debit: money(r.debit), credit: money(r.credit), balance: money(r.debit - r.credit) }));
}
function rollup(rows) { // add children's totals into their heading accounts
  const byNum = Object.fromEntries(rows.map((r) => [r.number, r]));
  for (const r of rows) if (r.level === 'detail') { let p = r.parent_number; while (p && byNum[p]) { byNum[p].debit = money(byNum[p].debit + r.debit); byNum[p].credit = money(byNum[p].credit + r.credit); byNum[p].balance = money(byNum[p].debit - byNum[p].credit); p = byNum[p].parent_number; } }
  return rows;
}
route('GET', '/api/acc/reports/trial-balance', (ctx) => { requireAcc(ctx.user); const u = new URL(ctx.req.url, 'http://x');
  const rows = rollup(balances(str(u.searchParams.get('from'), 10), str(u.searchParams.get('to'), 10), int(u.searchParams.get('cost_center'))));
  const det = rows.filter((r) => r.level === 'detail');
  return { rows, totals: { debit: money(det.reduce((s, r) => s + r.debit, 0)), credit: money(det.reduce((s, r) => s + r.credit, 0)) } }; });
route('GET', '/api/acc/reports/pnl', (ctx) => { requireAcc(ctx.user); const u = new URL(ctx.req.url, 'http://x');
  const rows = rollup(balances(str(u.searchParams.get('from'), 10), str(u.searchParams.get('to'), 10), int(u.searchParams.get('cost_center'))));
  const rev = rows.filter((r) => r.number.startsWith('4') && r.level === 'detail').map((r) => ({ ...r, amount: money(r.credit - r.debit) }));
  const exp = rows.filter((r) => r.number.startsWith('5') && r.level === 'detail').map((r) => ({ ...r, amount: money(r.debit - r.credit) }));
  const revenue = money(rev.reduce((s, r) => s + r.amount, 0)), expenses = money(exp.reduce((s, r) => s + r.amount, 0));
  return { revenue: rev, expenses: exp, totals: { revenue, expenses, net: money(revenue - expenses) } }; });
route('GET', '/api/acc/accounts/:id/ledger', (ctx) => { requireAcc(ctx.user); const a = q.get(`SELECT * FROM acc_accounts WHERE id=?`, int(ctx.params.id)) || notFound(NO_ACCOUNT);
  const rows = q.all(`SELECT e.entry_no, e.date, e.memo AS entry_memo, l.debit, l.credit, l.memo, c.name AS cost_center_name FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id LEFT JOIN acc_cost_centers c ON c.id=l.cost_center_id
    WHERE l.account_id=? AND e.status='posted' ORDER BY e.date, e.id`, a.id);
  let run = 0; for (const r of rows) { run = money(run + r.debit - r.credit); r.running = run; }
  return { account: a, rows }; });
route('GET', '/api/projects/:id/finance', (ctx) => {
  const p = project(int(ctx.params.id)); if (!canAcc(ctx.user)) forbid(NOT_ACC);
  const ccid = ensureProjectCostCenter(p.id); const rows = balances(null, null, ccid).filter((r) => r.level === 'detail' && (r.debit || r.credit));
  const revenue = money(rows.filter((r) => r.number.startsWith('4')).reduce((s, r) => s + r.credit - r.debit, 0));
  const costs = money(rows.filter((r) => r.number.startsWith('5')).reduce((s, r) => s + r.debit - r.credit, 0));
  return { cost_center_id: ccid, rows, revenue, costs, net: money(revenue - costs), entries: entryRows('e.id IN (SELECT entry_id FROM acc_lines WHERE cost_center_id=?)', ccid) };
});


// ================================================================ MARKETING MODULE
// Content pipeline tied to DentFlow projects and site levels, shot requests to Design/Site/Installation with marketing review,
// photo + video library with streaming playback, trading devices, podcast episodes.
db.exec(`
CREATE TABLE IF NOT EXISTS mkt_project (project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, permission TEXT NOT NULL DEFAULT 'pending' CHECK(permission IN ('pending','granted','declined')), note TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS mkt_devices (id INTEGER PRIMARY KEY, name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', in_stock INTEGER NOT NULL DEFAULT 0,
  stock_note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','shooting','live')), notes TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mkt_episodes (id INTEGER PRIMARY KEY, title TEXT NOT NULL, guest TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'idea' CHECK(status IN ('idea','scheduled','recorded','editing','published')),
  record_date TEXT, notes TEXT NOT NULL DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mkt_shots (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, level_id INTEGER REFERENCES levels(id) ON DELETE CASCADE,
  title TEXT NOT NULL, stage TEXT NOT NULL DEFAULT 'other', kind TEXT NOT NULL DEFAULT 'photo' CHECK(kind IN ('photo','video')), assigned_department_id INTEGER REFERENCES departments(id),
  required INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','submitted','approved','reshoot')), note TEXT NOT NULL DEFAULT '', review_note TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS mkt_media (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('photo','video','audio')), line TEXT NOT NULL CHECK(line IN ('turnkey','trading','podcast')),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL, shot_id INTEGER REFERENCES mkt_shots(id) ON DELETE SET NULL, device_id INTEGER REFERENCES mkt_devices(id) ON DELETE CASCADE,
  episode_id INTEGER REFERENCES mkt_episodes(id) ON DELETE CASCADE, title TEXT NOT NULL DEFAULT '', original_name TEXT NOT NULL, stored_name TEXT NOT NULL, thumb_name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL, size INTEGER NOT NULL, uploaded_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_mkt_shots_project ON mkt_shots(project_id);
CREATE INDEX IF NOT EXISTS idx_mkt_media_project ON mkt_media(project_id);
`);
addCol('mkt_episodes', 'link', 'TEXT'); // 1.2 C9: where the episode can be heard (http/https, at most 500 characters); NULL = none. 1.1 ignores the column

const mktDeptIds = () => q.all(`SELECT id FROM departments WHERE active=1 AND (','||modules||',') LIKE '%,marketing,%'`).map((r) => r.id);
const canMkt = (u) => isOversight(u) || mktDeptIds().includes(u.department_id);
const requireMkt = (u) => { if (!canMkt(u)) forbid('Marketing content is not switched on for your department.'); };
const mktIds = () => mktDeptIds().flatMap(deptUserIds);
// departments that feed the content pipeline: those with the Photo requests tool (Design, Site, Installation by default) — never Sales or Accounting
const mktFeedSql = () => { const ids = q.all(`SELECT id FROM departments WHERE active=1 AND (','||modules||',') LIKE '%,shots,%'`).map((r) => r.id).filter((id) => !mktDeptIds().includes(id)); return ids.length ? ids.join(',') : '0'; };
const inFeed = (did) => mktFeedSql().split(',').map(Number).includes(did);
const mktProject = (u, id) => { const p = project(id); if (!isOversight(u) && !inFeed(p.department_id)) notFound('Project not found.'); return p; };
// C11 (Task A4): where a photo request takes each person. The project's Photos tab for its own department (and the coordinator and CEO);
// the content page for Marketing; the department's Photo requests page for a department asked for a shot on another department's project
// (it cannot open that project). Anyone else is not told.
function notifyShot(ids, title, body, p, assigned, actorId) {
  const groups = new Map();
  for (const [uid, u] of readers(ids)) {
    if (uid === actorId) continue;
    const link = canAccessDept(u, p.department_id) ? `#/project/${p.id}/shots` : canMkt(u) ? `#/mkt/${p.id}` : (assigned && u.department_id === assigned) ? `#/dept/${assigned}/shots` : null;
    if (link) { if (!groups.has(link)) groups.set(link, []); groups.get(link).push(uid); }
  }
  for (const [link, l] of groups) notify(l, 'shots', title, body, link, actorId);
}
// Marketing's own work (devices, episodes, its library): the rest of Marketing, each on their own department's content page.
function notifyMkt(type, title, body, actorId) {
  for (const d of mktDeptIds()) notify(deptUserIds(d), type, title, body, `#/dept/${d}/marketing`, actorId);
}
const shotDeptLink = (p, assigned) => (assigned === p.department_id ? `#/project/${p.id}/shots` : `#/dept/${assigned}/shots`);
const STAGES = ['before', 'during', 'after', 'vests', 'design', 'other'];
// decision 16 / 17.14: NULL (a project made before 1.2) is a clinic fit-out; only 'lab' switches the site photo requests off
const isLab = (p) => p.job_type === 'lab';
const JOB_TYPE_MSG = 'Choose Clinic fit-out or Lab / case job.';
const validJobType = (v) => { if (v !== 'clinic' && v !== 'lab') bad(JOB_TYPE_MSG); return v; };

function addShot(pid, o) {
  if (q.get(`SELECT id FROM mkt_shots WHERE project_id=? AND title=? AND COALESCE(level_id,0)=COALESCE(?,0)`, pid, o.title, o.level_id || null)) return null;
  return q.run(`INSERT INTO mkt_shots (project_id,level_id,title,stage,kind,assigned_department_id,required,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    pid, o.level_id || null, o.title, o.stage || 'other', o.kind || 'photo', o.assigned || null, o.required === 0 ? 0 : 1, o.note || '', o.by || null, now()).lastInsertRowid;
}
function defaultPlan(deptKey) {
  return ({
    design: [['As-is space before design work', 'before', 'photo', 1, 'Photograph the empty/existing space before any design changes.'], ['Approved 3D render or design board', 'design', 'photo', 1, 'Export the approved visual for marketing use.']],
    site: [['Team in MK Roots vests on site', 'vests', 'photo', 0, 'Whole crew wearing the branded vests, in action. Ask before shooting faces close-up.']],
    installation: [['Devices installed and running', 'after', 'photo', 1, 'Each device in place, powered on, screens showing.'], ['Team in MK Roots vests installing', 'vests', 'photo', 0, 'Crew in branded vests during installation.']],
  })[deptKey] || [];
}
function levelPlan(lvl) { const started = Number(lvl.progress) > 0; return [[`${lvl.name} — before`, 'before', started ? 0 : 1, started ? 'Work had already started when this plan was created — upload an earlier photo if one exists.' : 'Take this BEFORE work starts — it cannot be retaken afterwards.'], [`${lvl.name} — during`, 'during', 0, 'Work in progress: crew, tools, process.'], [`${lvl.name} — after`, 'after', 1, 'Finished result, same angle as the before shot.']]; }
// The department's standard plan; a lab / case job keeps only the design-stage request (the approved 3D render is an export, not a site photo). addShot() skips a title that already exists.
function mktAddPlan(p, d, user) {
  let n = 0; for (const [title, stage, kind, req, note] of defaultPlan(d.key)) if ((!isLab(p) || stage === 'design') && addShot(p.id, { title, stage, kind, assigned: d.id, required: req, note, by: user && user.id })) n++;
  return n;
}
function mktAddHandover(p, user) {
  const md = mktDeptIds()[0];
  if (md && addShot(p.id, { title: 'Handover walkthrough video', stage: 'after', kind: 'video', assigned: md, required: 1, note: 'Final walkthrough of the finished clinic.', by: user.id })) { notify(mktIds(), 'shots', `Delivered: ${p.name}`, 'Handover walkthrough video added to your capture plan', `#/mkt/${p.id}`, user.id); return true; }
  return false;
}
// Lab / case job switched to Clinic fit-out: the standard requests are added (nothing is duplicated), including the level shots and, on a Delivered project, the walkthrough video.
function mktStandardPlan(p, user) {
  const d = dept(p.department_id); if (!d || !inFeed(d.id) || isLab(p)) return;
  db.prepare(`INSERT OR IGNORE INTO mkt_project (project_id) VALUES (?)`).run(p.id);
  const count = () => q.get(`SELECT COUNT(*) n FROM mkt_shots WHERE project_id=?`, p.id).n, n0 = count();
  mktAddPlan(p, d, user); for (const l of q.all(`SELECT * FROM levels WHERE project_id=? ORDER BY sort, id`, p.id)) mktOnLevelAdded(l, p, user, true);
  if (p.phase === 'delivered') mktAddHandover(p, user);
  const n = count() - n0;
  if (n) notify(deptUserIds(d.id), 'shots', `Marketing needs ${n} photo${n === 1 ? '' : 's'} for ${p.name}`, 'Open the Photos tab on the project', `#/project/${p.id}/shots`, user.id);
}
function mktOnProjectCreated(p, user, silent) {
  const d = dept(p.department_id); if (!d || !inFeed(d.id)) return; // A4: only content-pipeline departments feed Marketing
  db.prepare(`INSERT OR IGNORE INTO mkt_project (project_id) VALUES (?)`).run(p.id);
  const n = mktAddPlan(p, d, user);
  if (silent) return;
  notify(mktIds(), 'project', `New project for content: ${p.name}`, `${d.name}${p.doctor ? ' · ' + p.doctor : ''}${n ? ` · ${n} shot${n === 1 ? '' : 's'} requested` : ''}`, `#/mkt/${p.id}`, user && user.id);
  if (n) notify(deptUserIds(d.id), 'shots', `Marketing needs ${n} photo${n === 1 ? '' : 's'} for ${p.name}`, 'Open the Photos tab on the project', `#/project/${p.id}/shots`, user && user.id);
}
function mktOnLevelAdded(lvl, p, user, silent) {
  if (!inFeed(p.department_id) || isLab(p)) return; db.prepare(`INSERT OR IGNORE INTO mkt_project (project_id) VALUES (?)`).run(p.id); // lab / case job: no level photos
  let n = 0; for (const [title, stage, req, note] of levelPlan(lvl)) if (addShot(p.id, { level_id: lvl.id, title, stage, kind: 'photo', assigned: p.department_id, required: req, note, by: user && user.id })) n++;
  if (silent || !n) return;
  // Task A4: Marketing cannot open the project itself; it gets the content page (notifyShot picks each person's link)
  notifyShot([...mktIds(), ...deptUserIds(p.department_id)], `Level added: ${lvl.name} — ${p.name}`, 'Before, during and after photos are now requested', p, p.department_id, user && user.id);
}
function mktOnProgress(l, p, prev, next, user) {
  if (!inFeed(p.department_id) || isLab(p)) return; // lab / case job: no before/during/after prompts
  const before = q.get(`SELECT * FROM mkt_shots WHERE level_id=? AND stage='before'`, l.id);
  if (prev === 0 && next > 0) {
    if (before && ['open', 'reshoot'].includes(before.status)) notifyShot([...mktIds(), ...deptUserIds(p.department_id)], `BEFORE photo still missing — work started on ${l.name}`, `${p.name}: upload it now, the original state is being lost`, p, p.department_id, user.id);
    else notify(mktIds(), 'shots', `Work started: ${l.name} — ${p.name}`, 'Time for the "during" shots', `#/mkt/${p.id}`, user.id);
  }
  if (prev < 100 && next >= 100) {
    const after = q.get(`SELECT * FROM mkt_shots WHERE level_id=? AND stage='after'`, l.id);
    notifyShot([...mktIds(), ...deptUserIds(p.department_id)], `AFTER photo due — ${l.name} is complete`, `${p.name}${after && ['open', 'reshoot'].includes(after.status) ? ': please upload it' : ''}`, p, p.department_id, user.id);
  }
}
function mktOnPhase(p, phase, user) {
  if (!inFeed(p.department_id)) return;
  const label = phase.replace('_', ' '); notify(mktIds(), 'project', `${p.name} moved to ${label}`, dept(p.department_id).name, `#/mkt/${p.id}`, user.id);
  if (phase === 'delivered' && !isLab(p)) mktAddHandover(p, user); // the moved-to note above stays for a lab job; the walkthrough video does not

}
// existing projects get their capture plan once, silently (no notification flood)
if (!getSet('mkt_backfill_v1')) {
  for (const p of q.all(`SELECT * FROM projects WHERE archived=0`)) { mktOnProjectCreated(p, null, true); for (const l of q.all(`SELECT * FROM levels WHERE project_id=?`, p.id)) mktOnLevelAdded(l, p, null, true); }
  putSet('mkt_backfill_v1', '1');
}
// the Installation demo's projects (made earlier in this start): on a folder whose backfill already ran they would have no capture plan
for (const id of instDemoNewProjects) { const p = q.get(`SELECT * FROM projects WHERE id=? AND archived=0`, id); if (p) { mktOnProjectCreated(p, null, true); for (const l of q.all(`SELECT * FROM levels WHERE project_id=?`, p.id)) mktOnLevelAdded(l, p, null, true); } }

// ---- pipeline & project content page
const shotStats = `(SELECT COUNT(*) FROM mkt_shots s WHERE s.project_id=p.id AND s.required=1) AS shots_required,
  (SELECT COUNT(*) FROM mkt_shots s WHERE s.project_id=p.id AND s.required=1 AND s.status='approved') AS shots_done,
  (SELECT COUNT(*) FROM mkt_shots s WHERE s.project_id=p.id AND s.status='submitted') AS to_review,
  (SELECT COUNT(*) FROM mkt_shots s WHERE s.project_id=p.id AND s.status IN ('open','reshoot')) AS open_shots,
  (SELECT COUNT(*) FROM mkt_shots s JOIN levels l ON l.id=s.level_id WHERE s.project_id=p.id AND s.stage='before' AND s.required=1 AND s.status IN ('open','reshoot') AND l.progress>0) AS missed_before,
  (SELECT COUNT(*) FROM mkt_media m WHERE m.project_id=p.id AND m.kind='photo') AS photos, (SELECT COUNT(*) FROM mkt_media m WHERE m.project_id=p.id AND m.kind='video') AS videos`;
route('GET', '/api/mkt/pipeline', (ctx) => {
  requireMkt(ctx.user);
  const projects = q.all(`SELECT p.id, p.name, p.doctor, p.phase, p.job_type, p.created_at, d.id AS department_id, d.name AS department_name, d.color AS department_color, COALESCE(m.permission,'pending') AS permission,
    (SELECT ROUND(AVG(progress)) FROM levels WHERE project_id=p.id) AS progress, (SELECT COUNT(*) FROM levels WHERE project_id=p.id) AS levels, ${shotStats}
    FROM projects p JOIN departments d ON d.id=p.department_id LEFT JOIN mkt_project m ON m.project_id=p.id
    WHERE p.archived=0 AND d.active=1 AND p.department_id IN (${mktFeedSql()}) ORDER BY missed_before DESC, to_review DESC, p.created_at DESC`);
  return { projects, totals: { projects: projects.length, to_review: projects.reduce((a, r) => a + r.to_review, 0), missed_before: projects.reduce((a, r) => a + r.missed_before, 0), permission_pending: projects.filter((r) => r.permission === 'pending').length, media_bytes: q.get(`SELECT COALESCE(SUM(size),0) n FROM mkt_media`).n } };
});
const mediaOut = (rows) => rows.map((m) => ({ id: m.id, uploaded_by: m.uploaded_by, kind: m.kind, title: m.title, original_name: m.original_name, size: m.size, has_thumb: !!m.thumb_name, shot_id: m.shot_id, created_at: m.created_at, uploaded_by_name: m.uploaded_by_name }));
function attachShotMedia(shots, user) { // each shot gets the files uploaded for it (the Photo requests list shows them as thumbnails, Task 26)
  // with a user: only the files that person could open (mediaAccess, the rule of the media routes); a shot can be asked of a department other than its project's own
  let media = shots.length ? q.all(`SELECT m.*, u.name AS uploaded_by_name FROM mkt_media m JOIN users u ON u.id=m.uploaded_by WHERE m.shot_id IN (${shots.map(() => '?').join(',')}) ORDER BY m.created_at`, ...shots.map((x) => x.id)) : [];
  if (user) media = media.filter((m) => mediaAccess(user, m));
  for (const sh of shots) sh.media = mediaOut(media.filter((m) => m.shot_id === sh.id));
  return shots;
}
function shotsWithMedia(pid) {
  return attachShotMedia(q.all(`SELECT s.*, d.name AS department_name, l.name AS level_name, l.progress AS level_progress FROM mkt_shots s LEFT JOIN departments d ON d.id=s.assigned_department_id LEFT JOIN levels l ON l.id=s.level_id
    WHERE s.project_id=? ORDER BY COALESCE(l.sort, -1), s.level_id, CASE s.stage WHEN 'before' THEN 1 WHEN 'during' THEN 2 WHEN 'after' THEN 3 ELSE 0 END, s.id`, pid));
}
route('GET', '/api/mkt/projects/:id', (ctx) => {
  requireMkt(ctx.user); const p = mktProject(ctx.user, int(ctx.params.id)); db.prepare(`INSERT OR IGNORE INTO mkt_project (project_id) VALUES (?)`).run(p.id);
  return {
    project: { id: p.id, name: p.name, doctor: p.doctor, phase: p.phase, job_type: p.job_type, department_id: p.department_id, department_name: deptName(p.department_id), department_color: dept(p.department_id).color },
    permission: q.get(`SELECT permission, note FROM mkt_project WHERE project_id=?`, p.id),
    levels: q.all(`SELECT id,name,progress,start_date,end_date,updated_at FROM levels WHERE project_id=? ORDER BY sort,id`, p.id), // read-only view of the site phases
    deliverables: q.all(`SELECT t.name, (SELECT s.status FROM submissions s WHERE s.project_id=? AND s.template_id=t.id ORDER BY s.submitted_at DESC LIMIT 1) AS status FROM task_templates t WHERE t.department_id=? ORDER BY t.sort,t.id`, p.id, p.department_id), // names + status only
    shots: shotsWithMedia(p.id),
    library: mediaOut(q.all(`SELECT m.*, u.name AS uploaded_by_name FROM mkt_media m JOIN users u ON u.id=m.uploaded_by WHERE m.project_id=? AND m.shot_id IS NULL ORDER BY m.created_at DESC`, p.id)),
    departments: q.all(`SELECT id,name FROM departments WHERE active=1 ORDER BY sort`).filter((d) => deptMods(d.id).includes('shots') || mktDeptIds().includes(d.id)), // A17: only departments that can answer a photo request
  };
});
route('GET', '/api/projects/:id/shots', (ctx) => { // the owning department's view: what marketing asked them to capture
  const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id); requireModule(ctx.user, p.department_id, 'shots'); // A4: Marketing gets no bypass here; it uses /api/mkt/projects/:id
  return { project: { id: p.id, name: p.name, phase: p.phase }, shots: shotsWithMedia(p.id), library: mediaOut(q.all(`SELECT m.*, u.name AS uploaded_by_name FROM mkt_media m JOIN users u ON u.id=m.uploaded_by WHERE m.project_id=? AND m.shot_id IS NULL ORDER BY m.created_at DESC`, p.id)) };
});
route('GET', '/api/mkt/my-shots', (ctx) => {
  const did = int(new URL(ctx.req.url, 'http://x').searchParams.get('department')) || ctx.user.department_id; assertDept(ctx.user, did); requireModule(ctx.user, did, 'shots');
  return { shots: attachShotMedia(q.all(`SELECT s.*, p.name AS project_name, p.doctor, l.name AS level_name FROM mkt_shots s JOIN projects p ON p.id=s.project_id LEFT JOIN levels l ON l.id=s.level_id
    WHERE s.assigned_department_id=? AND p.archived=0 ORDER BY CASE s.status WHEN 'reshoot' THEN 0 WHEN 'open' THEN 1 WHEN 'submitted' THEN 2 ELSE 3 END, s.created_at DESC LIMIT 300`, did), ctx.user) };
});
route('POST', '/api/mkt/projects/:id/shots', (ctx) => {
  requireMkt(ctx.user); const p = assertLive(mktProject(ctx.user, int(ctx.params.id))); const b = ctx.body; const title = str(b.title, 160); if (!title) bad('Name the shot.');
  const did = int(b.assigned_department_id) || null; if (did && !(activeDept(did) && (deptMods(did).includes('shots') || mktDeptIds().includes(did)))) bad('That department does not have the Photo requests tool.'); // A17
  const id = addShot(p.id, { title, stage: STAGES.includes(b.stage) ? b.stage : 'other', kind: b.kind === 'video' ? 'video' : 'photo', assigned: did, required: b.required ? 1 : 0, note: str(b.note, 300), by: ctx.user.id });
  if (!id) bad('A shot with that name already exists on this project.');
  if (did) notifyShot(deptUserIds(did), `Marketing asks for: ${title}`, p.name, p, did, ctx.user.id); // Task A4: another department's project: their Photo requests page
  log(ctx.user, 'shot_added', { entity_type: 'shot', entity_id: id, department_id: p.department_id, project_id: p.id, detail: title });
  return { id };
});
route('DELETE', '/api/mkt/shots/:id', (ctx) => {
  requireMkt(ctx.user); const sh = q.get(`SELECT * FROM mkt_shots WHERE id=?`, int(ctx.params.id)) || notFound(); const p = mktProject(ctx.user, sh.project_id); /* the project must be one this person may see (Task 9) */
  q.run(`UPDATE mkt_media SET shot_id=NULL WHERE shot_id=?`, sh.id); q.run(`DELETE FROM mkt_shots WHERE id=?`, sh.id);
  // C7 (Task A4): the department that was asked for it no longer needs to take it
  if (sh.assigned_department_id && sh.status !== 'approved' && !mktDeptIds().includes(sh.assigned_department_id)) notifyShot(deptUserIds(sh.assigned_department_id), `Photo request withdrawn: ${sh.title}`, `${p.name} · by ${ctx.user.name}`, p, sh.assigned_department_id, ctx.user.id);
  return { ok: true };
});
route('PATCH', '/api/mkt/projects/:id/permission', (ctx) => {
  requireMkt(ctx.user); const p = assertLive(mktProject(ctx.user, int(ctx.params.id))); const perm = ['pending', 'granted', 'declined'].includes(ctx.body.permission) ? ctx.body.permission : bad('Choose pending, granted or declined.');
  const was = (q.get(`SELECT permission FROM mkt_project WHERE project_id=?`, p.id) || { permission: 'pending' }).permission;
  db.prepare(`INSERT INTO mkt_project (project_id,permission,note) VALUES (?,?,?) ON CONFLICT(project_id) DO UPDATE SET permission=excluded.permission, note=excluded.note`).run(p.id, perm, str(ctx.body.note, 300));
  log(ctx.user, 'permission_set', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: `${p.name}: publishing permission ${perm}` });
  if (was !== perm) notify(mktIds(), 'shots', `Publishing permission ${perm}: ${p.name}`, `by ${ctx.user.name}`, `#/mkt/${p.id}`, ctx.user.id); // C7 (Task A4): the rest of Marketing
  return { ok: true };
});
route('POST', '/api/mkt/shots/:id/review', (ctx) => {
  requireMkt(ctx.user); const sh = q.get(`SELECT * FROM mkt_shots WHERE id=?`, int(ctx.params.id)) || notFound(); const p = assertLive(mktProject(ctx.user, sh.project_id));
  if (sh.status !== 'submitted') bad('Nothing to review on this shot.'); const dec = ctx.body.decision; const note = str(ctx.body.note, 300);
  if (!['approve', 'reshoot'].includes(dec)) bad('Choose approve or reshoot.'); if (dec === 'reshoot' && !note) bad('Say what to fix (lighting, angle, missing area…).');
  q.run(`UPDATE mkt_shots SET status=?, review_note=?, reviewed_by=?, reviewed_at=? WHERE id=?`, dec === 'approve' ? 'approved' : 'reshoot', note, ctx.user.id, now(), sh.id);
  const last = q.get(`SELECT uploaded_by FROM mkt_media WHERE shot_id=? ORDER BY created_at DESC LIMIT 1`, sh.id);
  log(ctx.user, dec === 'approve' ? 'shot_approved' : 'shot_reshoot', { entity_type: 'shot', entity_id: sh.id, department_id: p.department_id, project_id: p.id, detail: `${sh.title} — ${p.name}${note ? ': ' + note : ''}` });
  notifyShot([last && last.uploaded_by, ...(dec === 'reshoot' ? deptUserIds(sh.assigned_department_id) : [])], dec === 'approve' ? `Approved: ${sh.title}` : `Reshoot needed: ${sh.title}`, `${p.name}${note ? ' — ' + note : ''}`, p, sh.assigned_department_id, ctx.user.id);
  return { ok: true };
});

// ---- media: upload (streamed to disk), thumbnails, playback with Range support, download
const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'], VID_EXT = ['.mp4', '.mov', '.m4v', '.webm', '.mkv'], AUD_EXT = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'];
const mediaKindOf = (name) => { const e = path.extname(name).toLowerCase(); return IMG_EXT.includes(e) ? 'photo' : VID_EXT.includes(e) ? 'video' : AUD_EXT.includes(e) ? 'audio' : null; };
const MEDIA_MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.heic': 'image/heic', '.heif': 'image/heif', '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };
// Who may open a file: its uploader; oversight; Marketing for its own lines (no project) and for projects of the content pipeline; anyone for their own department's project.
function mediaAccess(u, m) {
  if (m.uploaded_by === u.id || isOversight(u)) return true;
  if (!m.project_id) return canMkt(u); // trading and podcast files belong to Marketing
  const p = q.get(`SELECT department_id FROM projects WHERE id=?`, m.project_id); if (!p) return false;
  return (canMkt(u) && inFeed(p.department_id)) || canAccessDept(u, p.department_id);
}
function dropMediaFiles(rows) { for (const m of rows) { fs.rm(path.join(UPLOAD_DIR, m.stored_name), () => {}); if (m.thumb_name) fs.rm(path.join(UPLOAD_DIR, m.thumb_name), () => {}); } }
// The media twin of checkFileUpload (same arguments): the photo/video/audio allow-list (mediaKindOf), the size and who may add to what.
function checkMediaUpload(ctx, params, name, size) {
  const line = ['turnkey', 'trading', 'podcast'].includes(params.line) ? params.line : bad('Unknown content line.');
  const original = typeof name === 'function' ? name() : name; const kind = mediaKindOf(original) || bad('Upload a photo, video or audio file (jpg, png, mp4, mov, webm, mp3, wav, m4a…).');
  const ext = path.extname(original).toLowerCase(); let pid = int(params.project) || null, shot = null, did = int(params.device) || null, eid = int(params.episode) || null;
  assertUploadSize(size, MAX_MEDIA_MB);
  if (line === 'turnkey') {
    const sid = int(params.shot); if (sid) { shot = q.get(`SELECT * FROM mkt_shots WHERE id=?`, sid) || notFound('Shot not found.'); pid = shot.project_id; }
    const p = pid ? project(pid) : bad('Choose a project.');
    if (canMkt(ctx.user) && !canAccessDept(ctx.user, p.department_id)) mktProject(ctx.user, p.id); // A4: Marketing uploads only to content-pipeline projects
    if (!(canMkt(ctx.user) || canAccessDept(ctx.user, p.department_id) || (shot && canAccessDept(ctx.user, shot.assigned_department_id)))) forbid('This project belongs to another department.');
    if (!canMkt(ctx.user)) requireModule(ctx.user, ctx.user.department_id, 'shots'); // A17: the uploader's own department needs the tool
    assertLive(p); // A6: no new photos or videos for an archived project (after the permission checks: 403 before 409)
    if (shot && shot.kind !== kind) bad(`This shot needs a ${shot.kind}, not a ${kind}.`); if (kind === 'audio') bad('Audio belongs to the podcast.');
  } else { requireMkt(ctx.user); if (line === 'trading' && !q.get(`SELECT id FROM mkt_devices WHERE id=?`, did)) bad('Choose a device.'); if (line === 'podcast' && !q.get(`SELECT id FROM mkt_episodes WHERE id=?`, eid)) bad('Choose an episode.'); pid = null; if (line === 'trading') eid = null; else did = null; }
  return { target: 'media', line, kind, ext, pid, shot, did, eid, original, title: str(params.title, 200) };
}
function finishMediaUpload(ctx, plan, stored, size) {
  const { line, kind, ext, pid, shot, did, eid, original, title } = plan;
  const r = q.run(`INSERT INTO mkt_media (kind,line,project_id,shot_id,device_id,episode_id,title,original_name,stored_name,mime,size,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    kind, line, pid, shot ? shot.id : null, did, eid, title || original, original, stored, MEDIA_MIME[ext] || 'application/octet-stream', size, ctx.user.id, now());
  const mine = canMkt(ctx.user), mid = Number(r.lastInsertRowid), me = ctx.user.name;
  // C7 (Task A4): several files sent together for the same shot (or the same project's extras) are one notification that counts them
  const batch = (same, params, many) => ({ table: 'mkt_media', etype: 'media', id: mid, same, params, many });
  if (shot) {
    q.run(`UPDATE mkt_shots SET status=?, review_note=CASE WHEN ?=1 THEN '' ELSE review_note END WHERE id=?`, mine ? 'approved' : 'submitted', mine ? 1 : 0, shot.id);
    const p = project(pid), asked = shot.assigned_department_id;
    if (!mine) notifyBatch(mktIds(), 'shots', `${me} uploaded: ${shot.title}`, `${p.name} · awaiting your review`, `#/mkt/${pid}`, ctx.user.id,
      batch('x.shot_id=?', [shot.id], (n) => `${me} uploaded ${n} files for: ${shot.title}`));
    // Marketing filled a request it had asked of a department itself: that department no longer needs to take it
    else if (asked && !mktDeptIds().includes(asked)) notifyBatch(deptUserIds(asked), 'shots', `Marketing added the ${shot.kind} for: ${shot.title}`, p.name, shotDeptLink(p, asked), ctx.user.id,
      batch('x.shot_id=?', [shot.id], (n) => `Marketing added ${n} files for: ${shot.title}`));
  } else if (pid && !mine) notifyBatch(mktIds(), 'shots', `${me} added ${kind === 'video' ? 'a video' : 'a photo'} to ${project(pid).name}`, 'Extra upload — see the library', `#/mkt/${pid}`, ctx.user.id,
    batch('x.project_id=? AND x.shot_id IS NULL', [pid], (n) => `${me} added ${n} photos or videos to ${project(pid).name}`));
  log(ctx.user, 'media_uploaded', { entity_type: 'media', entity_id: r.lastInsertRowid, department_id: pid ? project(pid).department_id : null, project_id: pid, detail: `${original}${shot ? ' → ' + shot.title : ''} (${(size / 1048576).toFixed(1)} MB)` });
  return { id: r.lastInsertRowid, kind, size };
}
route('POST', '/api/mkt/upload', async (ctx) => {
  const plan = checkMediaUpload(ctx, pickParams(new URL(ctx.req.url, 'http://x').searchParams, MEDIA_PARAMS), () => uploadName(ctx.req, 'file'), declaredSize(ctx.req));
  const stored = storedName(plan); const dest = path.join(UPLOAD_DIR, stored);
  const size = await saveUpload(ctx, dest, MAX_MEDIA, `File is larger than ${MAX_MEDIA_MB} MB.`); if (size === null) return null;
  if (!size) { fs.rm(dest, () => {}); bad('The file is empty.'); }
  try { return tx(() => finishMediaUpload(ctx, plan, stored, size)); } catch (e) { fs.rm(dest, () => {}); throw e; } // all or nothing: no row without its file
}, { raw: true });
route('POST', '/api/mkt/media/:id/thumb', async (ctx) => {
  const m = q.get(`SELECT * FROM mkt_media WHERE id=?`, int(ctx.params.id)) || notFound(); if (!(m.uploaded_by === ctx.user.id || (canMkt(ctx.user) && mediaAccess(ctx.user, m)))) forbid(); // the same rule as viewing the file
  const buf = await readBody(ctx.req, 3 * 1024 * 1024); if (!buf.length || !(buf[0] === 0xff && buf[1] === 0xd8)) bad('Thumbnail must be a JPEG.');
  const name = 'th-' + m.stored_name.replace(/\.[^.]+$/, '') + '.jpg'; fs.writeFileSync(path.join(UPLOAD_DIR, name), buf); q.run(`UPDATE mkt_media SET thumb_name=? WHERE id=?`, name, m.id); return { ok: true };
}, { raw: true });
function serveMedia(ctx, mode) {
  const m = q.get(`SELECT * FROM mkt_media WHERE id=?`, int(ctx.params.id)) || notFound(); if (!mediaAccess(ctx.user, m)) forbid('This belongs to another department.');
  const isThumb = mode === 'thumb'; const file = isThumb ? m.thumb_name : m.stored_name; if (!file) notFound('No preview.');
  const full = path.join(UPLOAD_DIR, file); if (!fs.existsSync(full)) notFound('The file is missing from disk.'); const st = fs.statSync(full);
  if (!isThumb) {
    const akey = `m:${ctx.user.id}:${m.id}:${mode}`, last = recentAccess.get(akey) || 0;
    if (Date.now() - last > 60000) { recentAccess.set(akey, Date.now());
      log(ctx.user, mode === 'download' ? 'media_downloaded' : 'media_viewed', { entity_type: 'media', entity_id: m.id, project_id: m.project_id, detail: m.title || m.original_name });
      // previews are the marketing team's daily work, so only downloads notify the coordinator (every view is still in the activity feed)
      if (mode === 'download') notify(overviewIds(), 'file', `${ctx.user.name} downloaded ${m.title || m.original_name}`, `Marketing ${m.kind}${m.project_id ? ' · ' + project(m.project_id).name : ''}`, '#/activity?documents=1', ctx.user.id); }
  }
  let start = 0, end = st.size - 1, status = 200; const rg = ctx.req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(ctx.req.headers.range);
  if (rg && !isThumb) { if (rg[1] !== '') { start = Number(rg[1]); if (rg[2] !== '') end = Math.min(Number(rg[2]), st.size - 1); } else if (rg[2] !== '') start = Math.max(0, st.size - Number(rg[2]));
    if (start > end || start >= st.size) { ctx.res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); ctx.res.end(); return null; } status = 206; }
  const h = { ...(isThumb ? fileHeaders('image/jpeg', 'preview.jpg', 'view') : fileHeaders(MEDIA_MIME[path.extname(m.original_name).toLowerCase()] || 'application/octet-stream', m.original_name, mode)),
    'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': isThumb ? 'private, max-age=86400' : 'private, no-store' };
  if (status === 206) h['Content-Range'] = `bytes ${start}-${end}/${st.size}`; ctx.res.writeHead(status, h); streamTo(fs.createReadStream(full, { start, end }), ctx.res); return null;
}
route('GET', '/api/mkt/media/:id/thumb', (ctx) => serveMedia(ctx, 'thumb')); route('GET', '/api/mkt/media/:id/view', (ctx) => serveMedia(ctx, 'view')); route('GET', '/api/mkt/media/:id/download', (ctx) => serveMedia(ctx, 'download'));
route('DELETE', '/api/mkt/media/:id', (ctx) => {
  const m = q.get(`SELECT * FROM mkt_media WHERE id=?`, int(ctx.params.id)) || notFound(); if (!(m.uploaded_by === ctx.user.id || (canMkt(ctx.user) && mediaAccess(ctx.user, m)))) forbid(); // the same rule as viewing the file
  q.run(`DELETE FROM mkt_media WHERE id=?`, m.id); dropMediaFiles([m]);
  const reopened = m.shot_id && !q.get(`SELECT id FROM mkt_media WHERE shot_id=?`, m.shot_id) && q.run(`UPDATE mkt_shots SET status='open' WHERE id=? AND status!='open'`, m.shot_id).changes > 0;
  log(ctx.user, 'media_deleted', { entity_type: 'media', entity_id: m.id, project_id: m.project_id, detail: m.title || m.original_name });
  // C7 (Task A4): the person who took it (when someone else removed it), and the department asked for the shot when it is open again
  const label = m.title || m.original_name, by = `by ${ctx.user.name}`, p = m.project_id ? q.get(`SELECT * FROM projects WHERE id=?`, m.project_id) : null;
  const sh = m.shot_id ? q.get(`SELECT * FROM mkt_shots WHERE id=?`, m.shot_id) : null;
  if (p) notifyShot([m.uploaded_by], `Your ${m.kind} was removed: ${label}`, `${p.name} · ${by}`, p, sh && sh.assigned_department_id, ctx.user.id);
  else { // trading and podcast files are Marketing's own: the uploader's content page
    const up = q.get(`SELECT department_id FROM users WHERE id=?`, m.uploaded_by), d = up && mktDeptIds().includes(up.department_id) ? up.department_id : mktDeptIds()[0];
    notify([m.uploaded_by], 'shots', `Your ${m.kind} was removed: ${label}`, by, d ? `#/dept/${d}/marketing` : '#/', ctx.user.id);
  }
  if (reopened && p && sh && sh.assigned_department_id && !mktDeptIds().includes(sh.assigned_department_id)) notifyShot(deptUserIds(sh.assigned_department_id), `${sh.kind === 'video' ? 'Video' : 'Photo'} needed again: ${sh.title}`, `${p.name} · ${by}`, p, sh.assigned_department_id, ctx.user.id);
  return { ok: true };
});

// ---------------------------------------------------------------- big files in pieces (decision 18, 17.18 "Pieces")
// A file over PIECE bytes goes up as pieces of at most PIECE, so no request is ever over Cloudflare's 100 MB limit (Stage 2), and a
// dropped connection costs one piece, not the whole file. Each open upload is two files in DATA_DIR/upload-partials, beside uploads/
// and never inside it (backups copy uploads/ and branding/ only, so they never copy a partial):
//   <id>            the bytes received so far (its size IS "received")
//   <id>.json       who started it, the target ('file' | 'media'), its params, the cleaned name, the announced size, when
//   <id>.done.json  after complete, for 1 h: who, the size and the reply, so a complete whose answer was lost gets the same reply
//                   again instead of "start again" (and the person never uploads the same file twice)
// All survive a restart. <id> is 32 random hex characters and is checked before any path is built from it. Another person's id is a
// 404 everywhere, exactly like an id that does not exist.
const PIECE = 52428800; // 50 MiB, the same value as PIECE in public/js/upload.js
const PARTIAL_DIR = path.join(DATA_DIR, 'upload-partials'); fs.mkdirSync(PARTIAL_DIR, { recursive: true });
const PARTIAL_MAX_AGE_MS = 24 * 3600e3, DONE_KEEP_MS = 3600e3, MAX_OPEN_UPLOADS = 3;
// An upload of the caller's own with nothing written for 30 min (a closed tab, a crash) no longer holds one of their 3 places.
const ABANDONED_MS = 30 * 60e3;
const DISK_SPARE = 2 * 1024 * 1048576; // POST /api/uploads needs the file's size plus 2 GiB free (507 otherwise)
// PIECE_IDLE_MS (tests only, like BACKUP_CHECK_MS): a piece with no bytes for this long is cut off, so a connection that died without
// a word (a phone changing network) never holds the upload. Missing, non-finite or <= 0: 60 s; otherwise kept within 1 s .. 10 min.
const pieceIdleMs = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(600000, Math.max(1000, n)) : 60000; };
const PIECE_IDLE_MS = pieceIdleMs(process.env.PIECE_IDLE_MS);
const UPLOAD_ID = /^[0-9a-f]{32}$/, PARTIAL_NAME = /^([0-9a-f]{32})(\.json|\.done\.json|\.done\.json\.tmp)?$/;
const NOT_NEXT = 'This piece does not continue the upload.', UPLOAD_GONE = 'This upload is no longer there. Start it again.';
const PIECE_BUSY = 'Another piece of this upload is still arriving. Try again in a moment.';
// The uploads a piece is being written to right now (id -> { cancelled }). One piece at a time per upload: a second one is refused with
// 409 {busy}, and nothing (DELETE, complete, the sweeps) removes or moves a partial while its piece is written.
const pieceBusy = new Map();
const partialFile = (id) => path.join(PARTIAL_DIR, id), partialMeta = (id) => path.join(PARTIAL_DIR, id + '.json'), partialDone = (id) => path.join(PARTIAL_DIR, id + '.done.json');
const readJsonFile = (f) => { try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); return m && typeof m === 'object' ? m : null; } catch { return null; } };
const readPartialMeta = (id) => readJsonFile(partialMeta(id));
const partialSize = (id) => { try { return fs.statSync(partialFile(id)).size; } catch { return null; } };
// "Parked": a finish failed after the file was moved into uploads/ and it could not be moved back. The record then names it (stored),
// and the next complete records it where it is. The size of that file, or null.
const PARKED_NAME = /^[0-9a-f]{24,28}(\.[^\\/]{0,12})?$/;
const parkedSize = (meta) => { if (!meta || typeof meta.stored !== 'string' || !PARKED_NAME.test(meta.stored) || path.basename(meta.stored) !== meta.stored) return null; try { return fs.statSync(path.join(UPLOAD_DIR, meta.stored)).size; } catch { return null; } };
const mtimeOf = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return null; } };
const rmQuiet = (f) => { try { fs.rmSync(f, { force: true }); } catch (e) { console.error('  Could not remove an unfinished upload:', e.message); } };
function dropPartial(id) { rmQuiet(partialFile(id)); rmQuiet(partialMeta(id)); }
// Task 8: a photo store's target (inst_photo) goes through that store's own check and finish, the same as its direct route
const checkUpload = (ctx, m) => (PHOTO_TARGETS[m.target] ? PHOTO_TARGETS[m.target].check : m.target === 'media' ? checkMediaUpload : checkFileUpload)(ctx, m.params || {}, m.name, m.size);
const finishUpload = (plan) => (PHOTO_TARGETS[plan.target] ? PHOTO_TARGETS[plan.target].finish : plan.target === 'media' ? finishMediaUpload : finishFileUpload);
// The caller's own upload, or 404: { id, meta, received } while open, { id, done } after complete (done: { user_id, size, result }).
function ownUpload(ctx) {
  const id = String(ctx.params.uid || '');
  if (!UPLOAD_ID.test(id)) notFound(UPLOAD_GONE);
  const done = readJsonFile(partialDone(id));
  if (done) { if (done.user_id !== ctx.user.id) notFound(UPLOAD_GONE); return { id, done }; }
  const meta = readPartialMeta(id); if (!meta || meta.user_id !== ctx.user.id) notFound(UPLOAD_GONE);
  let received = partialSize(id), parked = false;
  if (received == null) { received = parkedSize(meta); parked = received != null; }
  if (received == null) notFound(UPLOAD_GONE);
  return { id, meta, received, parked };
}
// Deletes the partials (and their records) last written more than 24 h before nowMs, any half of a pair whose other half is gone, and
// finished records older than 1 h. A partial whose piece is being written is never touched. Files with other names are left alone.
// Runs at start-up and hourly.
function sweepPartials(nowMs = Date.now()) {
  let names; try { names = fs.readdirSync(PARTIAL_DIR); } catch { return 0; }
  const ids = new Set(); for (const f of names) { const m = PARTIAL_NAME.exec(f); if (m) ids.add(m[1]); }
  let n = 0;
  for (const id of ids) {
    if (pieceBusy.has(id)) continue;
    const doneAt = mtimeOf(partialDone(id)); if (doneAt != null && nowMs - doneAt > DONE_KEEP_MS) { rmQuiet(partialDone(id)); n++; }
    // a kept reply's temp file exists only inside one synchronous complete, so any the sweep sees is left over from a crash
    if (mtimeOf(partialDone(id) + '.tmp') != null) { rmQuiet(partialDone(id) + '.tmp'); n++; }
    const meta = readPartialMeta(id), parked = parkedSize(meta);
    let at = mtimeOf(partialFile(id));
    if (at == null && parked != null) at = mtimeOf(partialMeta(id)); // the bytes are parked in uploads/ (see complete): aged by the record
    if (at == null && !meta) continue; // nothing open under this id (a finished record alone)
    if (at == null || !meta || nowMs - at > PARTIAL_MAX_AGE_MS) {
      if (parked != null) console.error(`  An unfinished upload's file was left in uploads as ${meta.stored} (it could not be put back after a failed finish); it is not deleted.`);
      dropPartial(id); n++;
    }
  }
  return n;
}
sweepPartials(Date.now());
setInterval(() => { try { sweepPartials(Date.now()); } catch (e) { console.error('  Clearing unfinished uploads failed:', e.message); } }, 3600e3).unref();
// Writes one piece at byte `start` of the partial, at most `room` bytes. Resolves with the bytes written. More than `room` (no or a false
// Content-Length) stops the writing, cuts the partial back to `start` and rejects with 413. A sender that goes away, or sends nothing for
// PIECE_IDLE_MS, keeps what arrived: those bytes are the start of the piece, so GET received and a resend from there carry on correctly.
function appendPiece(req, file, start, room) {
  return new Promise((resolve, reject) => {
    let n = 0, stop = null; // why writing stopped early: 'over' | 'gone' | an Error
    const ws = fs.createWriteStream(file, { flags: 'r+', start });
    const halt = (why) => { if (stop) return; stop = why; req.resume(); ws.end(); };
    const idle = setTimeout(() => { halt('gone'); req.destroy(); }, PIECE_IDLE_MS); // restarted by every chunk
    req.on('data', (c) => { if (stop) return; idle.refresh(); if (n + c.length > room) return halt('over'); n += c.length; if (!ws.write(c)) req.pause(); });
    ws.on('drain', () => { if (!stop) { idle.refresh(); req.resume(); } }); // a slow disk is not a silent sender
    req.on('end', () => { clearTimeout(idle); if (!stop) ws.end(); }); // all of it arrived: a slow flush to disk is not a silent sender
    req.on('close', () => { if (!req.complete) halt('gone'); });
    req.on('error', () => halt('gone'));
    ws.on('error', (e) => { if (!stop) stop = e; }); // the stream closes itself next
    ws.on('close', () => { // the file is closed: only now may anything else touch it
      clearTimeout(idle);
      if (stop === 'over' || stop instanceof Error) { try { fs.truncateSync(file, start); } catch (e) { console.error('  Could not cut back an unfinished upload:', e.message); } }
      if (!stop) resolve(n);
      else if (stop === 'over') reject(new HttpError(413, 'This piece goes past the end of the file.'));
      else if (stop === 'gone') reject(new HttpError(499, 'Upload cancelled.'));
      else reject(stop);
    });
  });
}
// Start: the same checks as the direct route, in its order (permission, archived project, allow-list, size limit), then the size itself,
// then at most 3 open uploads per person (after clearing their own abandoned ones), then room on the disk.
route('POST', '/api/uploads', (ctx) => {
  const b = ctx.body, target = b.target;
  if (target !== 'file' && target !== 'media' && !(typeof target === 'string' && PHOTO_TARGETS[target])) bad('Unknown upload target.');
  const size = Number.isSafeInteger(b.size) ? b.size : null;
  const keys = PHOTO_TARGETS[target] ? PHOTO_TARGETS[target].params : target === 'media' ? MEDIA_PARAMS : FILE_PARAMS;
  const meta = { user_id: ctx.user.id, target, name: safeName(typeof b.name === 'string' ? b.name : ''), size, params: pickParams(b.params, keys), created_at: now() };
  checkUpload(ctx, meta);
  if (size == null || size < 0) bad('Say how big the file is.');
  if (size === 0) bad('The file is empty.');
  const mine = fs.readdirSync(PARTIAL_DIR).filter((f) => /^[0-9a-f]{32}\.json$/.test(f)).map((f) => f.slice(0, 32)).filter((id) => { const m = readPartialMeta(id); return m && m.user_id === ctx.user.id; });
  let open = 0;
  for (const id of mine) {
    let at = mtimeOf(partialFile(id)); if (at == null && parkedSize(readPartialMeta(id)) != null) at = mtimeOf(partialMeta(id));
    if (!pieceBusy.has(id) && (at == null || Date.now() - at > ABANDONED_MS)) dropPartial(id); else open++;
  }
  if (open >= MAX_OPEN_UPLOADS) throw new HttpError(429, 'You already have 3 uploads in progress. Wait for one to finish.');
  let free = null; try { const s = fs.statfsSync(PARTIAL_DIR); free = Number(s.bavail) * Number(s.bsize); } catch { /* unknown: not refused */ }
  if (free != null && free < size + DISK_SPARE) throw new HttpError(507, 'The server is short of space for this file. Tell the coordinator.');
  const id = crypto.randomBytes(16).toString('hex');
  fs.writeFileSync(partialFile(id), '', { flag: 'wx' });
  fs.writeFileSync(partialMeta(id), JSON.stringify(meta), { flag: 'wx' });
  return { id, piece_size: PIECE };
});
route('GET', '/api/uploads/:uid', (ctx) => {
  const u = ownUpload(ctx);
  return u.done ? { received: u.done.size, size: u.done.size, done: true } : { received: u.received, size: u.meta.size };
});
// One piece, appended at ?offset=N. N must be what has arrived so far, so a piece resent after a lost answer is refused, never doubled.
route('PUT', '/api/uploads/:uid', async (ctx) => {
  const { id, meta, received, done, parked } = ownUpload(ctx);
  if (done || parked) throw new HttpError(409, NOT_NEXT); // already complete (or every byte is parked): the app asks GET and completes
  if (pieceBusy.has(id)) throw new HttpError(409, PIECE_BUSY, { busy: true });
  const raw = new URL(ctx.req.url, 'http://x').searchParams.get('offset');
  if (raw == null || !/^\d{1,16}$/.test(raw)) bad('This piece does not say where it belongs in the file.');
  if (Number(raw) !== received) throw new HttpError(409, NOT_NEXT);
  const room = Math.min(PIECE, meta.size - received), announced = declaredSize(ctx.req);
  if (announced != null && announced > PIECE) throw new HttpError(413, `A piece can be at most ${PIECE / 1048576} MB.`);
  if (announced != null && announced > room) throw new HttpError(413, 'This piece goes past the end of the file.');
  const slot = { cancelled: false }; pieceBusy.set(id, slot);
  let n;
  try { n = await appendPiece(ctx.req, partialFile(id), received, room); }
  finally { pieceBusy.delete(id); if (slot.cancelled) dropPartial(id); }
  if (slot.cancelled) notFound(UPLOAD_GONE);
  return { received: received + n };
}, { raw: true });
route('DELETE', '/api/uploads/:uid', (ctx) => {
  const { id, done } = ownUpload(ctx);
  if (done) { rmQuiet(partialDone(id)); return { ok: true }; } // the saved file stays; only the record of its reply goes
  const busy = pieceBusy.get(id);
  if (busy) { busy.cancelled = true; rmQuiet(partialMeta(id)); } // the piece being written removes the bytes when it ends
  else dropPartial(id);
  return { ok: true };
});
// Finish: every byte is there, the checks are run again (the project may have been archived or the person moved meanwhile), the file
// is moved into uploads/ under a name made here (one rename on the same disk), and the direct route's own finish code records it in one
// transaction. If that fails, nothing is recorded and the file goes back to being the partial, so complete can simply be tried again.
// The reply is kept for 1 h: the same person asking complete again gets the same reply, never a second row.
// After a failed finish: move the file back to its partial, trying a few times (Windows can hold a file for a moment). While it tries, the
// upload counts as busy, so no PUT, complete or sweep touches it. If it still cannot be moved, it is never deleted: it stays in uploads/
// ("parked") and the record names it, so the next complete records it where it is, and the 24 h sweep clears only the record.
async function unpark(id, meta, dest, stored) {
  const slot = { cancelled: false }; pieceBusy.set(id, slot);
  try {
    for (const wait of [0, 50, 200, 500]) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      try { fs.renameSync(dest, partialFile(id)); return; } catch (e) { if (wait === 500) console.error(`  Could not put an unfinished upload back (${e.message}); it stays in uploads as ${stored}.`); }
    }
    try { fs.writeFileSync(partialMeta(id), JSON.stringify({ ...meta, stored })); } catch (e) { console.error('  Could not note where an unfinished upload is:', e.message); }
  } finally { pieceBusy.delete(id); if (slot.cancelled) dropPartial(id); } // cancelled meanwhile: the put-back bytes go (a parked file in uploads/ stays)
}
route('POST', '/api/uploads/:uid/complete', async (ctx) => {
  const { id, meta, received, done, parked } = ownUpload(ctx);
  if (done) return done.result;
  if (pieceBusy.has(id)) throw new HttpError(409, PIECE_BUSY, { busy: true });
  if (received !== meta.size) throw new HttpError(409, 'The upload is not finished yet. Try again in a moment.', { busy: true }); // the app asks GET received and carries on
  const plan = checkUpload(ctx, meta);
  const stored = parked ? meta.stored : storedName(plan), dest = path.join(UPLOAD_DIR, stored);
  if (!parked) fs.renameSync(partialFile(id), dest);
  let out;
  try { out = tx(() => finishUpload(plan)(ctx, plan, stored, received)); }
  catch (e) { // the transaction rolled back, so no row points at the file: put the file back (never delete it), then answer the error
    if (!parked) await unpark(id, meta, dest, stored);
    throw e;
  }
  try { // the finished record is in place (written whole, then renamed) before the open one goes, so the upload is never "gone" in between
    const tmp = partialDone(id) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify({ user_id: ctx.user.id, size: received, result: out, at: now() })); fs.renameSync(tmp, partialDone(id));
  } catch (e) { console.error('  Could not keep the reply of a finished upload:', e.message); }
  rmQuiet(partialMeta(id));
  return out;
});

// ---- trading devices & podcast
const DEV_STATUS = ['planned', 'shooting', 'live'], EP_STATUS = ['idea', 'scheduled', 'recorded', 'editing', 'published'];
route('GET', '/api/mkt/devices', (ctx) => { requireMkt(ctx.user);
  const devices = q.all(`SELECT * FROM mkt_devices ORDER BY in_stock DESC, name`); const media = q.all(`SELECT m.*, u.name AS uploaded_by_name FROM mkt_media m JOIN users u ON u.id=m.uploaded_by WHERE m.device_id IS NOT NULL ORDER BY m.created_at`);
  for (const d of devices) d.media = mediaOut(media.filter((m) => m.device_id === d.id)); return { devices }; });
route('POST', '/api/mkt/devices', (ctx) => { requireMkt(ctx.user); const b = ctx.body; const name = str(b.name, 160); if (!name) bad('Device name is required.');
  const r = q.run(`INSERT INTO mkt_devices (name,brand,model,category,in_stock,stock_note,status,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)`, name, str(b.brand, 80), str(b.model, 80), str(b.category, 80), b.in_stock ? 1 : 0, str(b.stock_note, 120), DEV_STATUS.includes(b.status) ? b.status : 'planned', str(b.notes, 600), ctx.user.id, now());
  log(ctx.user, 'device_added', { entity_type: 'device', entity_id: r.lastInsertRowid, detail: name });
  notifyMkt('device', `New device: ${name}`, `by ${ctx.user.name}`, ctx.user.id); // C7 (Task A4): the rest of Marketing
  return { id: r.lastInsertRowid }; });
// C7 (Task A4): the rest of Marketing hears when a device or an episode moves to another stage; edits of the text tell nobody
const DEV_LABEL = { planned: 'Content planned', shooting: 'Shooting', live: 'Live' }, EP_LABEL = { idea: 'Idea', scheduled: 'Scheduled', recorded: 'Recorded', editing: 'Editing', published: 'Published' };
route('PATCH', '/api/mkt/devices/:id', (ctx) => { requireMkt(ctx.user); const d = q.get(`SELECT * FROM mkt_devices WHERE id=?`, int(ctx.params.id)) || notFound(); const b = ctx.body;
  q.run(`UPDATE mkt_devices SET name=?,brand=?,model=?,category=?,in_stock=?,stock_note=?,status=?,notes=? WHERE id=?`, str(b.name ?? d.name, 160) || d.name, str(b.brand ?? d.brand, 80), str(b.model ?? d.model, 80), str(b.category ?? d.category, 80),
    b.in_stock === undefined ? d.in_stock : (b.in_stock ? 1 : 0), str(b.stock_note ?? d.stock_note, 120), DEV_STATUS.includes(b.status) ? b.status : d.status, str(b.notes ?? d.notes, 600), d.id);
  if (DEV_STATUS.includes(b.status) && b.status !== d.status) notifyMkt('device', `Device ${str(b.name ?? d.name, 160) || d.name}: ${DEV_LABEL[b.status]}`, `by ${ctx.user.name}`, ctx.user.id);
  return { ok: true }; });
route('DELETE', '/api/mkt/devices/:id', (ctx) => { requireMkt(ctx.user); const d = q.get(`SELECT * FROM mkt_devices WHERE id=?`, int(ctx.params.id)) || notFound(); dropMediaFiles(q.all(`SELECT * FROM mkt_media WHERE device_id=?`, d.id)); q.run(`DELETE FROM mkt_devices WHERE id=?`, d.id);
  notifyMkt('device', `Device removed: ${d.name}`, `by ${ctx.user.name}`, ctx.user.id); return { ok: true }; });
route('GET', '/api/mkt/episodes', (ctx) => { requireMkt(ctx.user);
  const eps = q.all(`SELECT * FROM mkt_episodes ORDER BY CASE status WHEN 'published' THEN 1 ELSE 0 END, COALESCE(record_date,'9999') , id DESC`); const media = q.all(`SELECT m.*, u.name AS uploaded_by_name FROM mkt_media m JOIN users u ON u.id=m.uploaded_by WHERE m.episode_id IS NOT NULL ORDER BY m.created_at`);
  for (const e of eps) e.media = mediaOut(media.filter((m) => m.episode_id === e.id)); return { episodes: eps }; });
// C9 (Task A7): the link of an episode. Empty (or null) clears it. Anything else must be a web address that new URL() accepts and whose scheme is
// http or https, at most 500 characters as typed (after trimming, before encoding). It is stored as the parsed address, so it carries no spaces or
// control characters; encoding can make that form longer (an Arabic path grows about six times), so the stored form may be up to 2000 characters.
// javascript:, data:, file: and the like never get in, so no page ever has to trust a stored link.
const EP_LINK_MAX = 500, EP_LINK_STORED_MAX = 2000;
function epLink(v) {
  if (v == null) return null;
  if (typeof v !== 'string') bad('Enter the link as a web address that starts with http:// or https://.');
  const s = v.trim(); if (!s) return null;
  if (s.length > EP_LINK_MAX) bad(`The link is too long (${EP_LINK_MAX} characters at most).`);
  let u = null; try { u = new URL(s); } catch { /* reported below */ }
  if (!u) bad('Enter a full web address that starts with http:// or https://.');
  if (u.protocol !== 'http:' && u.protocol !== 'https:') bad('The link must start with http:// or https://.');
  if (u.href.length > EP_LINK_STORED_MAX) bad('This link is too long.');
  return u.href;
}
route('POST', '/api/mkt/episodes', (ctx) => { requireMkt(ctx.user); const b = ctx.body; const title = str(b.title, 200); if (!title) bad('Episode title is required.');
  const link = epLink(b.link);
  const r = q.run(`INSERT INTO mkt_episodes (title,guest,status,record_date,notes,link,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)`, title, str(b.guest, 120), EP_STATUS.includes(b.status) ? b.status : 'idea', optDate(b.record_date, 'Recording date'), str(b.notes, 600), link, ctx.user.id, now());
  log(ctx.user, 'episode_added', { entity_type: 'episode', entity_id: r.lastInsertRowid, detail: title });
  notifyMkt('episode', `New podcast episode: ${title}`, `by ${ctx.user.name}`, ctx.user.id); // C7 (Task A4): the rest of Marketing
  return { id: r.lastInsertRowid }; });
route('PATCH', '/api/mkt/episodes/:id', (ctx) => { requireMkt(ctx.user); const e = q.get(`SELECT * FROM mkt_episodes WHERE id=?`, int(ctx.params.id)) || notFound(); const b = ctx.body;
  const link = b.link === undefined ? e.link : epLink(b.link); // a save that does not mention the link (the status drop-down) leaves it alone
  q.run(`UPDATE mkt_episodes SET title=?,guest=?,status=?,record_date=?,notes=?,link=? WHERE id=?`, str(b.title ?? e.title, 200) || e.title, str(b.guest ?? e.guest, 120), EP_STATUS.includes(b.status) ? b.status : e.status, b.record_date === undefined ? e.record_date : optDate(b.record_date, 'Recording date'), str(b.notes ?? e.notes, 600), link, e.id);
  if (EP_STATUS.includes(b.status) && b.status !== e.status) notifyMkt('episode', `Podcast episode ${str(b.title ?? e.title, 200) || e.title}: ${EP_LABEL[b.status]}`, `by ${ctx.user.name}`, ctx.user.id);
  return { ok: true }; });
route('DELETE', '/api/mkt/episodes/:id', (ctx) => { requireMkt(ctx.user); const e = q.get(`SELECT * FROM mkt_episodes WHERE id=?`, int(ctx.params.id)) || notFound(); dropMediaFiles(q.all(`SELECT * FROM mkt_media WHERE episode_id=?`, e.id)); q.run(`DELETE FROM mkt_episodes WHERE id=?`, e.id);
  notifyMkt('episode', `Podcast episode removed: ${e.title}`, `by ${ctx.user.name}`, ctx.user.id); return { ok: true }; });


// ================================================================ FINANCE BOARD (animated dashboard on top of the ledger)
addCol('acc_cost_centers', 'budget', 'REAL NOT NULL DEFAULT 0');
const fPad = (n) => String(n).padStart(2, '0');
const fYmd = (d) => `${d.getFullYear()}-${fPad(d.getMonth() + 1)}-${fPad(d.getDate())}`;
const fAdd = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function finPeriod(range, now) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate()); const buckets = []; let prevFrom, prevTo;
  if (range === '12m') {
    for (let i = 11; i >= 0; i--) { const st = new Date(t.getFullYear(), t.getMonth() - i, 1), en = new Date(t.getFullYear(), t.getMonth() - i + 1, 0); buckets.push({ from: fYmd(st), to: fYmd(en > t ? t : en), kind: 'month' }); }
    // same span one year earlier: from the 1st of the month 23 months back to today's date last year (29 Feb → 28 Feb)
    prevFrom = fYmd(new Date(t.getFullYear(), t.getMonth() - 23, 1)); prevTo = fYmd(new Date(t.getFullYear() - 1, t.getMonth(), Math.min(t.getDate(), new Date(t.getFullYear() - 1, t.getMonth() + 1, 0).getDate())));
  } else {
    const n = range === '7d' ? 7 : range === '12w' ? 12 : 4, size = range === '7d' ? 1 : 7;
    for (let i = 0; i < n; i++) { const en = fAdd(t, -(n - 1 - i) * size); buckets.push({ from: fYmd(fAdd(en, -(size - 1))), to: fYmd(en), kind: size === 1 ? 'day' : 'week' }); }
    prevTo = fYmd(fAdd(t, -n * size)); prevFrom = fYmd(fAdd(t, -2 * n * size + 1));
  }
  return { from: buckets[0].from, to: buckets[buckets.length - 1].to, prevFrom, prevTo, buckets, today: fYmd(t) };
}
function finProjects() {
  q.all(`SELECT id FROM projects WHERE archived=0`).forEach((r) => ensureProjectCostCenter(r.id));
  // last_activity: the latest of the project's activity rows and of the entries (any status) with a line on its cost center; newest first, none last.
  // Two grouped scans joined once, so the cost does not grow with one query per project.
  const projs = q.all(`SELECT p.id, p.name, p.doctor, p.phase, p.created_at, d.name AS department_name, d.color AS department_color, c.id AS cc_id, c.budget, (SELECT ROUND(AVG(progress)) FROM levels WHERE project_id=p.id) AS progress,
      NULLIF(MAX(COALESCE(act.t, ''), COALESCE(ent.t, '')), '') AS last_activity
    FROM projects p JOIN departments d ON d.id=p.department_id JOIN acc_cost_centers c ON c.project_id=p.id
    LEFT JOIN (SELECT project_id, MAX(created_at) AS t FROM activity WHERE project_id IS NOT NULL GROUP BY project_id) act ON act.project_id=p.id
    LEFT JOIN (SELECT l.cost_center_id AS cc, MAX(MAX(e.created_at, COALESCE(e.posted_at, ''))) AS t FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id WHERE l.cost_center_id IS NOT NULL GROUP BY l.cost_center_id) ent ON ent.cc=c.id
    WHERE p.archived=0 AND d.active=1 ORDER BY last_activity IS NULL, last_activity DESC, p.created_at DESC, p.id DESC`);
  const rows = q.all(`SELECT l.cost_center_id AS cc, a.number, SUM(l.debit) d, SUM(l.credit) c FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id JOIN acc_accounts a ON a.id=l.account_id WHERE e.status='posted' AND l.cost_center_id IS NOT NULL GROUP BY l.cost_center_id, a.number`);
  for (const pr of projs) {
    let revenue = 0, costs = 0, deposits = 0, receivable = 0;
    for (const r of rows) if (r.cc === pr.cc_id) { if (r.number[0] === '4') revenue += r.c - r.d; else if (r.number[0] === '5') costs += r.d - r.c; else if (r.number === '2113') deposits += r.c - r.d; else if (r.number === '1222') receivable += r.d - r.c; }
    Object.assign(pr, { revenue: money(revenue), costs: money(costs), net: money(revenue - costs), deposits: money(deposits), receivable: money(receivable), budget: money(pr.budget),
      used_pct: pr.budget > 0 ? Math.round(costs / pr.budget * 100) : null, margin: revenue > 0 ? Math.round((revenue - costs) / revenue * 1000) / 10 : null });
  }
  return projs;
}
route('GET', '/api/fin/overview', (ctx) => {
  requireAcc(ctx.user); const u = new URL(ctx.req.url, 'http://x'); const range = ['7d', '4w', '12w', '12m'].includes(u.searchParams.get('range')) ? u.searchParams.get('range') : '12w';
  const cc = int(u.searchParams.get('cost_center')) || null; const P = finPeriod(range, new Date());
  const wh = [`e.status='posted'`, 'e.date>=?', 'e.date<=?']; const ps = [P.prevFrom, P.to]; if (cc) { wh.push('l.cost_center_id=?'); ps.push(cc); }
  const rows = q.all(`SELECT e.date, a.number, a.name, a.name_en, SUM(l.debit) d, SUM(l.credit) c FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id JOIN acc_accounts a ON a.id=l.account_id
    WHERE ${wh.join(' AND ')} AND (a.number LIKE '4%' OR a.number LIKE '5%') GROUP BY e.date, a.number, a.name, a.name_en`, ...ps);
  const sum = (from, to) => { let income = 0, expenses = 0, cogs = 0; const rev = {}, exp = {};
    for (const r of rows) if (r.date >= from && r.date <= to) {
      if (r.number[0] === '4') { const v = r.c - r.d; income += v; (rev[r.number] = rev[r.number] || { number: r.number, name: r.name, name_en: r.name_en, amount: 0 }).amount += v; }
      else { const v = r.d - r.c; expenses += v; if (r.number.startsWith('51')) cogs += v; (exp[r.number] = exp[r.number] || { number: r.number, name: r.name, name_en: r.name_en, amount: 0 }).amount += v; } }
    return { income: money(income), expenses: money(expenses), net: money(income - expenses), cogs: money(cogs), rev, exp }; };
  const series = P.buckets.map((b) => { const t = sum(b.from, b.to); return { ...b, income: t.income, expenses: t.expenses, net: t.net }; });
  const cur = sum(P.from, P.to), prev = sum(P.prevFrom, P.prevTo);
  const mix = (o, total) => { const list = Object.values(o).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).map((x) => ({ ...x, amount: money(x.amount), pct: total > 0 ? Math.round(x.amount / total * 1000) / 10 : 0 }));
    if (list.length <= 5) return list; const rest = list.slice(4); return [...list.slice(0, 4), { number: '', name: '', other: true, amount: money(rest.reduce((a, x) => a + x.amount, 0)), pct: Math.round(rest.reduce((a, x) => a + x.pct, 0) * 10) / 10 }]; };
  const balAt = (op, date) => { const m = {}; for (const r of q.all(`SELECT a.number, COALESCE(SUM(l.debit),0) d, COALESCE(SUM(l.credit),0) c FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id JOIN acc_accounts a ON a.id=l.account_id WHERE e.status='posted' AND e.date${op}? GROUP BY a.number`, date)) m[r.number] = r.d - r.c; return m; };
  const nowB = balAt('<=', P.today), startB = balAt('<', P.from); const dr = (m, ...ns) => money(ns.reduce((a, n) => a + (m[n] || 0), 0)); const cr = (m, ...ns) => money(-ns.reduce((a, n) => a + (m[n] || 0), 0));
  const balances = { bank: dr(nowB, '1232'), cash: dr(nowB, '1231'), receivables: dr(nowB, '1221', '1222'), payables: cr(nowB, '2111', '2112'), advances: cr(nowB, '2113'), vat: cr(nowB, '2114') };
  const projects = finProjects();
  const budgeted = projects.filter((x) => x.budget > 0).sort((a, b) => b.used_pct - a.used_pct);
  const drafts = q.get(`SELECT COUNT(*) n FROM acc_entries WHERE status='draft' AND return_note=''`).n, returned = q.get(`SELECT COUNT(*) n FROM acc_entries WHERE status='draft' AND return_note<>''`).n;
  const tb = q.get(`SELECT COALESCE(SUM(l.debit),0) d, COALESCE(SUM(l.credit),0) c FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id WHERE e.status='posted'`);
  const attention = [];
  if (returned) attention.push({ type: 'returned', n: returned, to: 'journal' }); if (drafts) attention.push({ type: 'verify', n: drafts, to: 'journal' });
  if (money(tb.d) !== money(tb.c)) attention.push({ type: 'imbalance', to: 'trial' });
  for (const x of budgeted) { if (x.used_pct >= 90) attention.push({ type: 'budget', name: x.name, pct: x.used_pct, id: x.id, to: 'projects' }); else if (x.progress != null && x.used_pct - x.progress >= 25) attention.push({ type: 'burn', name: x.name, used: x.used_pct, progress: x.progress, id: x.id, to: 'projects' }); }
  for (const x of projects) if (x.costs > 0 && x.revenue === 0 && x.phase !== 'brief') attention.push({ type: 'norevenue', name: x.name, id: x.id, to: 'projects' });
  if (balances.vat > 0) attention.push({ type: 'vat', amount: balances.vat, to: 'trial' });
  const recent = q.all(`SELECT e.id, e.entry_no, e.date, e.memo, (SELECT SUM(debit) FROM acc_lines WHERE entry_id=e.id) AS total, (SELECT c.name FROM acc_lines l JOIN acc_cost_centers c ON c.id=l.cost_center_id WHERE l.entry_id=e.id LIMIT 1) AS cost_center FROM acc_entries e WHERE e.status='posted' ORDER BY e.date DESC, e.id DESC LIMIT 8`).map((r) => ({ ...r, total: money(r.total) }));
  return { currency: getSet('currency', 'EGP'), range, from: P.from, to: P.to, prev: { from: P.prevFrom, to: P.prevTo }, scope: cc, series,
    totals: { income: cur.income, expenses: cur.expenses, net: cur.net, prev_income: prev.income, prev_expenses: prev.expenses, prev_net: prev.net, margin: cur.income > 0 ? Math.round((cur.income - cur.cogs) / cur.income * 1000) / 10 : null },
    cash: { now: money(balances.bank + balances.cash), start: money(dr(startB, '1231', '1232')) }, balances: { ...balances, as_of: P.today },
    mix: { revenue: mix(cur.rev, cur.income), expenses: mix(cur.exp, cur.expenses) }, drafts, attention, recent, budgets: budgeted.slice(0, 5), unbudgeted: projects.length - budgeted.length, projects: projects.slice(0, 8) };
});
route('GET', '/api/fin/projects', (ctx) => { requireAcc(ctx.user); const projects = finProjects();
  const sec = q.get(`SELECT id FROM acc_cost_centers WHERE kind='sector'`); const rows = sec ? balances(null, null, sec.id).filter((r) => r.level === 'detail') : [];
  return { currency: getSet('currency', 'EGP'), projects, sector: { revenue: money(rows.filter((r) => r.number[0] === '4').reduce((s, r) => s + r.credit - r.debit, 0)), costs: money(rows.filter((r) => r.number[0] === '5').reduce((s, r) => s + r.debit - r.credit, 0)) },
    totals: { budget: money(projects.reduce((a, x) => a + x.budget, 0)), revenue: money(projects.reduce((a, x) => a + x.revenue, 0)), costs: money(projects.reduce((a, x) => a + x.costs, 0)) } }; });
route('PATCH', '/api/fin/projects/:id/budget', (ctx) => {
  if (!canPost(ctx.user)) forbid(bi('يمكن لرئيس المحاسبة أو المنسق أو الرئيس التنفيذي فقط تحديد الميزانيات', 'Only the accounting lead, the coordinator or the CEO can set budgets.')); const p = project(int(ctx.params.id)); const b = Number(ctx.body.budget);
  const mb = money(b); if (!Number.isFinite(b) || b < 0 || !Number.isFinite(mb) || mb > MAX_AMOUNT) bad(bi('أدخل الميزانية كرقم (0 لإلغائها)', 'Enter the budget as a number (0 clears it).'));
  const cc = ensureProjectCostCenter(p.id); const prev = money((q.get(`SELECT budget FROM acc_cost_centers WHERE id=?`, cc) || {}).budget); q.run(`UPDATE acc_cost_centers SET budget=? WHERE id=?`, mb, cc);
  log(ctx.user, 'budget_set', { entity_type: 'project', entity_id: p.id, department_id: p.department_id, project_id: p.id, detail: `${p.name}: budget ${mb}` });
  // C7 (Task A4): budgets are Accounting's and the coordinator's and CEO's business (the project's department does not see Finance)
  if (prev !== mb) notify([...accHeadIds(), ...oversightIds()], 'budget', mb ? `Budget set for ${p.name}: ${mb.toLocaleString('en-US')}` : `Budget cleared for ${p.name}`, `by ${ctx.user.name}`, '#/finance', ctx.user.id);
  return { ok: true }; });

// demo data so try-demo shows a living board (only when started with --demo on an empty ledger)
function seedDemoAccounting() {
  const uid = (em) => (q.get(`SELECT id FROM users WHERE email=?`, em) || {}).id; const by = uid('accounting@dentflow.local') || 1, poster = uid('admin@dentflow.local') || 1;
  const acc = Object.fromEntries(q.all(`SELECT id, number FROM acc_accounts`).map((a) => [a.number, a.id])); const sector = q.get(`SELECT id FROM acc_cost_centers WHERE kind='sector'`).id;
  const projCC = q.all(`SELECT c.id, p.name FROM acc_cost_centers c JOIN projects p ON p.id=c.project_id WHERE c.kind='project' ORDER BY p.id`); let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const day = (ago) => fYmd(fAdd(new Date(), -ago)); const post = (ago, memo, lines, st = 'posted', note = '') => {
    const no = (q.get(`SELECT COALESCE(MAX(entry_no),0) m FROM acc_entries`).m) + 1;
    const r = q.run(`INSERT INTO acc_entries (entry_no,date,memo,status,created_by,created_at,posted_by,posted_at,return_note) VALUES (?,?,?,?,?,?,?,?,?)`, no, day(ago), memo, st, by, now(), st === 'posted' ? poster : null, st === 'posted' ? now() : null, note);
    lines.forEach(([n, d, c, cc], i) => q.run(`INSERT INTO acc_lines (entry_id,account_id,debit,credit,cost_center_id,sort) VALUES (?,?,?,?,?,?)`, r.lastInsertRowid, acc[n], money(d), money(c), cc || null, i)); };
  post(125, 'Opening capital', [['1232', 2000000, 0], ['3111', 0, 2000000]]);
  for (let w = 17; w >= 0; w--) {
    const A = Math.round((120000 + rnd() * 420000) / 100) * 100, vat = money(A * 0.14), cg = money(A * (0.6 + rnd() * 0.08));
    post(w * 7 + 5, `Device sale — clinic order W${18 - w}`, [['1221', A + vat, 0, sector], ['4111', 0, A, sector], ['2114', 0, vat]]);
    post(w * 7 + 5, 'Cost of devices sold', [['5111', cg, 0, sector], ['1211', 0, cg, sector]]);
    if (w < 17) { const B = Math.round(A * 0.9 / 100) * 100; post(w * 7 + 1, 'Customer collection', [['1232', B, 0], ['1221', 0, B, sector]]); }
    if (w % 3 === 0) { const M = Math.round((20000 + rnd() * 60000) / 100) * 100; post(w * 7 + 3, 'Maintenance contract billing', [['1232', M, 0], ['4113', 0, M, sector]]); }
    post(w * 7 + 2, 'Transport and installation logistics', [['5214', Math.round((12000 + rnd() * 20000) / 100) * 100, 0], ['1232', 0, Math.round((12000 + rnd() * 20000) / 100) * 100]].map((l, i, a) => i ? [l[0], 0, a[0][1]] : l));
    if (w % 2 === 0) { const K = Math.round((15000 + rnd() * 35000) / 100) * 100; post(w * 7 + 4, 'Marketing campaign and social media', [['5213', K, 0], ['1232', 0, K]]); }
    if (w % 4 === 0) { post(w * 7 + 6, 'Monthly salaries', [['5211', 215000, 0], ['1232', 0, 215000]]); post(w * 7 + 6, 'Showroom and warehouse rent', [['5212', 68000, 0], ['1232', 0, 68000]]); }
  }
  projCC.forEach((pc, i) => { const budget = [1200000, 640000, 900000, 520000, 780000][i % 5]; q.run(`UPDATE acc_cost_centers SET budget=? WHERE id=?`, budget, pc.id);
    const target = budget * [0.86, 0.5, 0.35, 0.2, 0.62][i % 5]; const inv = Math.round(budget * [1.1, 0.7, 0.55, 0.3, 0.9][i % 5] / 100) * 100, dep = Math.round(inv * 0.35 / 100) * 100, vat = money(inv * 0.14);
    post(100 - i * 6, `Deposit — ${pc.name}`, [['1232', dep, 0], ['2113', 0, dep, pc.id]]);
    for (let k = 0; k < 4; k++) { const c = Math.round(target / 4 / 100) * 100; post(85 - i * 5 - k * 14, `Materials and labour — ${pc.name}`, [['5112', c, 0, pc.id], ['2111', 0, c]]); if (k % 2) post(80 - i * 5 - k * 14, 'Supplier payment', [['2111', c, 0], ['1232', 0, c]]); }
    if (i !== 3) post(30 - i * 3, `Tax invoice — ${pc.name}`, [['1222', inv - dep + vat, 0, pc.id], ['2113', dep, 0, pc.id], ['4112', 0, inv, pc.id], ['2114', 0, vat]]); });
  post(1, 'Site survey vendor invoice (awaiting)', [['5112', 18500, 0, (projCC[0] || {}).id], ['2111', 0, 18500]], 'draft'); post(0, 'Trade show booth deposit', [['5213', 42000, 0], ['1232', 0, 42000]], 'draft');
  post(2, 'Fuel and delivery van repairs', [['5214', 9800, 0], ['1231', 0, 9800]], 'draft', 'Please split fuel and repairs into two lines');
}
if (DEMO && !q.get(`SELECT id FROM acc_entries LIMIT 1`) && q.get(`SELECT id FROM projects LIMIT 1`)) seedDemoAccounting();

// Ruling F21 (final review): only 1.2 reads an item's urgent alerts when the item is dealt with (R1). Work handled while 1.2 was not running
// (a day on 1.1 after a rollback) left them unread, and they would come back as red banners. So every start reads the unread urgent alerts
// whose item no longer waits: a request or problem that is not open; a submission no longer waiting for verification, or gone; a return
// whose submission is no longer returned (sent again, or gone); a journal entry no longer a draft waiting to be posted, or gone. Only the
// read flag and read_at of those rows change; nothing is deleted, and a second start finds nothing to do.
const handledMajors = Number(q.run(`UPDATE notifications SET read=1, read_at=? WHERE read=0 AND major=1 AND (
  (entity_type='request' AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.id=notifications.entity_id AND r.status='open'))
  OR (entity_type='problem' AND NOT EXISTS (SELECT 1 FROM escalations e WHERE e.id=notifications.entity_id AND e.status='open'))
  OR (entity_type='submission' AND type='returned' AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.id=notifications.entity_id AND s.status='returned'
    AND NOT EXISTS (SELECT 1 FROM submissions s2 WHERE s2.project_id=s.project_id AND s2.template_id IS s.template_id AND s.template_id IS NOT NULL AND s2.id>s.id)))
  OR (entity_type='submission' AND type<>'returned' AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.id=notifications.entity_id AND s.status='submitted'))
  OR (entity_type='entry' AND NOT EXISTS (SELECT 1 FROM acc_entries j WHERE j.id=notifications.entity_id AND j.status='draft' AND j.return_note=''))
)`, now()).changes);
if (handledMajors) console.log(`  ${handledMajors} urgent ${handledMajors === 1 ? 'alert' : 'alerts'} about work already dealt with marked read`);

// ---------------------------------------------------------------- CSP violation reports
// The browser itself posts these (report-uri in CSP_REPORT_ONLY), so the route is public and skips the Origin check. Nothing is stored:
// one line per directive per minute goes to the window, with a running total, as evidence for Stage 2's enforcing policy.
const CSP_REPORT_MAX = 8192;
const cspSeen = new Map(); let cspTotal = 0;
const CSP_DIRECTIVES = new Set(['default-src', 'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem', 'style-src-attr', 'img-src',
  'media-src', 'font-src', 'connect-src', 'manifest-src', 'frame-src', 'child-src', 'worker-src', 'object-src', 'prefetch-src', 'fenced-frame-src', 'base-uri',
  'form-action', 'frame-ancestors', 'navigate-to', 'sandbox', 'plugin-types', 'require-trusted-types-for', 'trusted-types', 'upgrade-insecure-requests',
  'block-all-mixed-content', 'require-sri-for', 'webrtc', 'report-uri', 'report-to']);
const cspClean = (v, n = 200) => String(v == null ? '' : v).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ').trim().slice(0, n);
const cspPath = (v) => { const s = cspClean(v, 2000); try { return cspClean(new URL(s).pathname); } catch { return cspClean(s.split(/[?#]/)[0]); } }; // a path only: queries can carry tokens
const cspUri = (v) => { const s = cspClean(v, 2000); return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? cspClean(s.split(/[?#]/)[0]) : cspClean(s); }; // "inline", "data" or "eval" stay as they are
function cspParse(raw) { // the report-uri shape {"csp-report":{...}} or the Reporting API shape [{type:"csp-violation",body:{...}}]; null when it is neither
  let v; try { v = JSON.parse(raw.toString('utf8')); } catch { return null; }
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  if (isObj(v) && isObj(v['csp-report'])) { const r = v['csp-report']; return { directive: r['effective-directive'] || r['violated-directive'], blocked: r['blocked-uri'], doc: r['document-uri'] }; }
  const item = Array.isArray(v) ? v.find((x) => isObj(x) && x.type === 'csp-violation' && isObj(x.body)) : null;
  return item ? { directive: item.body.effectiveDirective || item.body.violatedDirective, blocked: item.body.blockedURL, doc: item.body.documentURL } : null;
}
route('POST', '/api/csp-report', (ctx) => new Promise((resolve) => {
  const { req, res } = ctx; let size = 0, over = false; const chunks = [];
  // the rest of an oversized body is read and thrown away for a few seconds, so the sender sees the 413 and not a reset connection
  const tooBig = () => { if (over) return; over = true; send(res, 413, { error: 'Report too large.' }, { Connection: 'close' }); req.resume(); setTimeout(() => req.destroy(), 5000).unref(); resolve(null); };
  if (Number(req.headers['content-length']) > CSP_REPORT_MAX) return tooBig();
  req.on('data', (c) => { size += c.length; if (size > CSP_REPORT_MAX) tooBig(); else if (!over) chunks.push(c); });
  req.on('error', () => resolve(null));
  req.on('end', () => {
    if (over) return;
    try {
      const rep = cspParse(Buffer.concat(chunks)); const raw = rep && cspClean(rep.directive, 80);
      if (!rep || !raw) { send(res, 400, { error: 'Not a CSP report.' }); return resolve(null); }
      cspTotal++;
      // Only real directive names get their own line per minute; anything else (anyone can post here) shares the one "other" bucket,
      // so invented names can neither grow memory nor crowd out a real directive's first report.
      const name = raw.split(' ')[0].toLowerCase(); const known = CSP_DIRECTIVES.has(name);
      const key = known ? name : 'other';
      const t = Date.now(), last = cspSeen.get(key);
      if (last === undefined || t - last >= 60e3) {
        cspSeen.set(key, t);
        console.log(`CSP report: ${known ? name : `other (${cspClean(raw, 40)})`} ${cspUri(rep.blocked) || '-'} ${cspPath(rep.doc) || '-'} (${cspTotal} total)`);
      }
      res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end();
    } catch (e) { console.error('  CSP report could not be read:', e.message); if (!res.headersSent) send(res, 400, { error: 'Not a CSP report.' }); }
    resolve(null);
  });
}), { public: true, raw: true });

// ---------------------------------------------------------------- team tasks, content calendar and expenses (1.3)
// Every department that runs projects also gets a Tasks & time board: the lead sends a task to one member, that member runs a clock on it and
// submits it, and only the lead (or the coordinator and CEO) completes it as done or returns it with a note. The whole department sees the list,
// and every task on a project sits on that project's own Tasks tab.
db.exec(`
CREATE TABLE IF NOT EXISTS team_tasks (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '',
  assigned_to INTEGER REFERENCES users(id), created_by INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'assigned' CHECK(status IN ('assigned','in_progress','submitted','done','returned')),
  est_minutes INTEGER NOT NULL DEFAULT 0, due_date TEXT,
  seconds INTEGER NOT NULL DEFAULT 0, running_since TEXT,
  created_at TEXT NOT NULL, updated_at TEXT, submitted_at TEXT, completed_at TEXT,
  reviewed_by INTEGER REFERENCES users(id), reviewed_at TEXT, review_note TEXT NOT NULL DEFAULT '', submitted_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_task_dept ON team_tasks(department_id, status);
CREATE INDEX IF NOT EXISTS idx_task_project ON team_tasks(project_id);
CREATE TABLE IF NOT EXISTS content_items (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  title TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'instagram', scheduled_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idea' CHECK(status IN ('idea','drafting','scheduled','published')),
  notes TEXT NOT NULL DEFAULT '', shared INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_content_date ON content_items(scheduled_date);
CREATE TABLE IF NOT EXISTS dept_expenses (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  task_id INTEGER REFERENCES team_tasks(id) ON DELETE SET NULL,
  product TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Other',
  amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'EGP', spent_on TEXT NOT NULL,
  vendor TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_expense_dept ON dept_expenses(department_id, spent_on);
`);
addCol('team_tasks', 'submitted_note', "TEXT NOT NULL DEFAULT ''"); // a task database from before this column
addCol('dept_expenses', 'task_id', 'INTEGER REFERENCES team_tasks(id) ON DELETE SET NULL'); // an expense booked against a task (and so its project)
// Existing databases: switch the board on wherever Projects is on. The coordinator can switch it off again in Setup → Departments & tools.
for (const d of q.all(`SELECT id, modules FROM departments`)) {
  const mods = (d.modules || '').split(',').filter(Boolean);
  if (mods.includes('projects') && !mods.includes('tasks_board')) q.run(`UPDATE departments SET modules=? WHERE id=?`, [...mods, 'tasks_board'].join(','), d.id);
}

const canManageTasks = (u, deptId) => isOversight(u) || (u.role === 'lead' && u.department_id === deptId);
const taskRows = (where, ...params) => q.all(`SELECT t.*, a.name AS assigned_name, c.name AS created_name, r.name AS reviewer_name, p.name AS project_name,
  CAST(ROUND(t.seconds + (CASE WHEN t.running_since IS NOT NULL THEN MAX(0, (julianday('now') - julianday(t.running_since)) * 86400) ELSE 0 END)) AS INTEGER) AS seconds_live
  FROM team_tasks t LEFT JOIN users a ON a.id=t.assigned_to LEFT JOIN users c ON c.id=t.created_by LEFT JOIN users r ON r.id=t.reviewed_by
  LEFT JOIN projects p ON p.id=t.project_id WHERE ${where}
  ORDER BY (t.status IN ('submitted','returned','assigned','in_progress')) DESC, CASE t.status WHEN 'submitted' THEN 0 WHEN 'returned' THEN 1 ELSE 2 END, t.created_at DESC, t.id DESC`, ...params);
const taskById = (id) => q.get(`SELECT * FROM team_tasks WHERE id=?`, id) || notFound('Task not found.');
// The clock: seconds only counts finished stretches; running_since is the one open stretch. Stopping folds it in.
function closeTaskTimer(t) {
  if (!t.running_since) return;
  const secs = Math.max(0, Math.round((Date.now() - Date.parse(t.running_since)) / 1000));
  q.run(`UPDATE team_tasks SET seconds=seconds+?, running_since=NULL, updated_at=?, status=CASE WHEN status='assigned' THEN 'in_progress' ELSE status END WHERE id=?`, secs, now(), t.id);
}
// One clock per person: starting another task stops the one that was running.
const stopOtherTimers = (uid, exceptId) => { if (uid == null) return; for (const t of q.all(`SELECT * FROM team_tasks WHERE assigned_to=? AND running_since IS NOT NULL AND id<>?`, uid, exceptId || 0)) closeTaskTimer(t); };

route('GET', '/api/departments/:id/tasks', (ctx) => {
  const id = int(ctx.params.id); if (!activeDept(id)) notFound('Department not found.');
  assertDept(ctx.user, id);
  return {
    tasks: taskRows('t.department_id=?', id),
    members: q.all(`SELECT id, name, role FROM users WHERE active=1 AND department_id=? ORDER BY role='lead' DESC, name`, id),
    projects: q.all(`SELECT id, name FROM projects WHERE department_id=? AND archived=0 ORDER BY created_at DESC, id DESC`, id),
    can_manage: canManageTasks(ctx.user, id),
  };
});

route('POST', '/api/tasks', (ctx) => {
  const did = int(ctx.body.department_id); if (!activeDept(did)) bad('Choose a department.');
  if (!canManageTasks(ctx.user, did)) forbid('Only the department lead can send tasks.');
  requireModule(ctx.user, did, 'tasks_board');
  const title = str(ctx.body.title, 200); if (!title) bad('Give the task a name.');
  const assigned = int(ctx.body.assigned_to);
  if (assigned && !q.get(`SELECT id FROM users WHERE id=? AND active=1 AND department_id=?`, assigned, did)) bad('Choose someone from this department.');
  const pid = int(ctx.body.project_id) || null;
  if (pid && project(pid).department_id !== did) bad('That project belongs to another department.');
  const due = optDate(ctx.body.due_date, 'Due date');
  const est = Math.min(100000, Math.max(0, int(ctx.body.est_minutes) || 0));
  const r = q.run(`INSERT INTO team_tasks (department_id,project_id,title,details,assigned_to,created_by,est_minutes,due_date,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    did, pid, title, str(ctx.body.details), assigned || null, ctx.user.id, est, due, now());
  const tid = r.lastInsertRowid;
  log(ctx.user, 'task_created', { entity_type: 'task', entity_id: tid, department_id: did, project_id: pid, detail: title });
  if (assigned) notify([assigned], 'task', `New task from ${ctx.user.name}: ${title}`, [due ? `Due ${due}` : '', pid ? project(pid).name : ''].filter(Boolean).join(' · '), `#/dept/${did}/tasks_board`, ctx.user.id, { entity: ['task', tid] });
  return { id: tid };
});

route('PATCH', '/api/tasks/:id', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (!canManageTasks(ctx.user, t.department_id)) forbid('Only the department lead can change tasks.');
  const b = ctx.body; let assigned = t.assigned_to;
  if (b.assigned_to !== undefined) {
    assigned = int(b.assigned_to) || null;
    if (assigned && !q.get(`SELECT id FROM users WHERE id=? AND active=1 AND department_id=?`, assigned, t.department_id)) bad('Choose someone from this department.');
  }
  let pid = t.project_id;
  if (b.project_id !== undefined) {
    pid = int(b.project_id) || null;
    if (pid && project(pid).department_id !== t.department_id) bad('That project belongs to another department.');
  }
  const title = b.title !== undefined ? str(b.title, 200) : t.title; if (!title) bad('Give the task a name.');
  const due = b.due_date !== undefined ? optDate(b.due_date, 'Due date') : t.due_date;
  const est = b.est_minutes !== undefined ? Math.min(100000, Math.max(0, int(b.est_minutes) || 0)) : t.est_minutes;
  q.run(`UPDATE team_tasks SET title=?, details=?, assigned_to=?, project_id=?, est_minutes=?, due_date=?, updated_at=? WHERE id=?`,
    title, b.details !== undefined ? str(b.details) : t.details, assigned, pid, est, due, now(), t.id);
  log(ctx.user, 'task_edited', { entity_type: 'task', entity_id: t.id, department_id: t.department_id, project_id: pid, detail: title });
  if (assigned && assigned !== t.assigned_to) notify([assigned], 'task', `Task sent to you: ${title}`, `from ${ctx.user.name}`, `#/dept/${t.department_id}/tasks_board`, ctx.user.id, { entity: ['task', t.id] });
  return { ok: true };
});

route('DELETE', '/api/tasks/:id', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (!canManageTasks(ctx.user, t.department_id)) forbid('Only the department lead can remove tasks.');
  q.run(`DELETE FROM team_tasks WHERE id=?`, t.id);
  log(ctx.user, 'task_removed', { entity_type: 'task', entity_id: t.id, department_id: t.department_id, detail: t.title });
  return { ok: true };
});

route('POST', '/api/tasks/:id/start', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (t.assigned_to !== ctx.user.id && !canManageTasks(ctx.user, t.department_id)) forbid('This task was not sent to you.');
  if (['submitted', 'done'].includes(t.status)) bad('This task is waiting for review or already done.');
  stopOtherTimers(t.assigned_to || ctx.user.id, t.id);
  q.run(`UPDATE team_tasks SET running_since=?, status=CASE WHEN status='assigned' THEN 'in_progress' ELSE status END, updated_at=? WHERE id=? AND running_since IS NULL`, now(), now(), t.id);
  return { ok: true };
});

route('POST', '/api/tasks/:id/stop', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (t.assigned_to !== ctx.user.id && !canManageTasks(ctx.user, t.department_id)) forbid('This task was not sent to you.');
  closeTaskTimer(t);
  return { ok: true };
});

route('POST', '/api/tasks/:id/submit', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (t.assigned_to !== ctx.user.id) forbid('Only the person the task was sent to can submit it.');
  if (!['assigned', 'in_progress', 'returned'].includes(t.status)) bad('This task is already submitted or done.');
  closeTaskTimer(t);
  q.run(`UPDATE team_tasks SET status='submitted', submitted_at=?, submitted_note=?, review_note='', updated_at=? WHERE id=?`, now(), str(ctx.body.note), now(), t.id); // the note never replaces the task's details
  log(ctx.user, 'task_submitted', { entity_type: 'task', entity_id: t.id, department_id: t.department_id, project_id: t.project_id, detail: t.title });
  const where = [t.project_id ? (q.get(`SELECT name FROM projects WHERE id=?`, t.project_id) || {}).name : '', 'Waiting for the lead to check it'].filter(Boolean).join(' · ');
  notify([...deptHeads(t.department_id), ...oversightIds()], 'task', `${ctx.user.name} submitted a task: ${t.title}`, where, `#/dept/${t.department_id}/tasks_board`, ctx.user.id,
    { major: true, entity: ['task', t.id] });
  return { ok: true };
});

route('POST', '/api/tasks/:id/verify', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (!canManageTasks(ctx.user, t.department_id)) forbid('Only the department lead can complete a task.');
  if (t.assigned_to === ctx.user.id) forbid('You cannot complete a task you worked on yourself.');
  if (t.status !== 'submitted') bad('This task is not waiting for review.');
  closeTaskTimer(t);
  const note = str(ctx.body.note);
  q.run(`UPDATE team_tasks SET status='done', reviewed_by=?, reviewed_at=?, review_note=?, completed_at=?, updated_at=? WHERE id=?`, ctx.user.id, now(), note, now(), now(), t.id);
  clearMajor('task', t.id);
  log(ctx.user, 'task_done', { entity_type: 'task', entity_id: t.id, department_id: t.department_id, project_id: t.project_id, detail: t.title });
  if (t.assigned_to) notify([t.assigned_to], 'task_verified', `Task completed: ${t.title}`, note ? `Approved by ${ctx.user.name} · ${note}` : `Approved by ${ctx.user.name}`, `#/dept/${t.department_id}/tasks_board`, ctx.user.id);
  return { ok: true };
});

route('POST', '/api/tasks/:id/return', (ctx) => {
  const t = taskById(int(ctx.params.id)); assertDept(ctx.user, t.department_id);
  if (!canManageTasks(ctx.user, t.department_id)) forbid('Only the department lead can return a task.');
  if (t.status !== 'submitted') bad('This task is not waiting for review.');
  const note = str(ctx.body.note); if (!note) bad('Say what needs to change.');
  q.run(`UPDATE team_tasks SET status='returned', reviewed_by=?, reviewed_at=?, review_note=?, updated_at=? WHERE id=?`, ctx.user.id, now(), note, now(), t.id);
  clearMajor('task', t.id);
  log(ctx.user, 'task_returned', { entity_type: 'task', entity_id: t.id, department_id: t.department_id, project_id: t.project_id, detail: t.title });
  if (t.assigned_to) notify([t.assigned_to], 'task_returned', `Task returned: ${t.title}`, note, `#/dept/${t.department_id}/tasks_board`, ctx.user.id, { major: true, entity: ['task', t.id] });
  return { ok: true };
});

// ---------------------------------------------------------------- Marketing content calendar
const CAL_CHANNELS = ['instagram', 'facebook', 'tiktok', 'linkedin', 'youtube', 'email', 'other'];
const CAL_STATUSES = ['idea', 'drafting', 'scheduled', 'published'];
const mktDeptFor = (u, asked) => { const ids = mktDeptIds(); if (!ids.length) bad('Marketing has no department yet.');
  if (isOversight(u)) { const a = int(asked); return a && ids.includes(a) ? a : ids[0]; }
  return ids.includes(u.department_id) ? u.department_id : forbid('Only Marketing has a content calendar.'); };
const canEditCal = (u, deptId) => isOversight(u) || (u.role === 'lead' && u.department_id === deptId);
const calendarRows = (u, deptId, month) => q.all(`SELECT c.*, a.name AS created_name FROM content_items c JOIN users a ON a.id=c.created_by
  WHERE c.department_id=? AND c.scheduled_date LIKE ? ${canEditCal(u, deptId) ? '' : 'AND c.shared=1'} ORDER BY c.scheduled_date, c.id`, deptId, month + '%');

route('GET', '/api/marketing/calendar', (ctx) => {
  const did = mktDeptFor(ctx.user, ctx.query.department);
  const month = /^\d{4}-\d{2}$/.test(String(ctx.query.month || '')) ? ctx.query.month : new Date().toISOString().slice(0, 7);
  return { month, department_id: did, can_edit: canEditCal(ctx.user, did), items: calendarRows(ctx.user, did, month) };
});

route('POST', '/api/marketing/calendar', (ctx) => {
  const did = mktDeptFor(ctx.user, ctx.body.department_id);
  if (!canEditCal(ctx.user, did)) forbid('Only the Marketing lead can add to the calendar.');
  const title = str(ctx.body.title, 200); if (!title) bad('Give the post a title.');
  const date = optDate(ctx.body.scheduled_date, 'Date'); if (!date) bad('Choose a date.');
  const channel = CAL_CHANNELS.includes(ctx.body.channel) ? ctx.body.channel : 'instagram';
  const status = CAL_STATUSES.includes(ctx.body.status) ? ctx.body.status : 'idea';
  const r = q.run(`INSERT INTO content_items (department_id,title,channel,scheduled_date,status,notes,shared,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    did, title, channel, date, status, str(ctx.body.notes), ctx.body.shared ? 1 : 0, ctx.user.id, now());
  log(ctx.user, 'content_added', { entity_type: 'content', entity_id: r.lastInsertRowid, department_id: did, detail: `${title} · ${date}` });
  if (ctx.body.shared) notify(deptUserIds(did), 'content', 'Content calendar: ' + title, `${date} · ${channel}`, `#/dept/${did}/marketing`, ctx.user.id);
  return { id: r.lastInsertRowid };
});

route('PATCH', '/api/marketing/calendar/:id', (ctx) => {
  const c = q.get(`SELECT * FROM content_items WHERE id=?`, int(ctx.params.id)) || notFound('Calendar item not found.');
  if (!canEditCal(ctx.user, c.department_id)) forbid('Only the Marketing lead can change the calendar.');
  const b = ctx.body;
  const title = b.title !== undefined ? str(b.title, 200) : c.title; if (!title) bad('Give the post a title.');
  const date = b.scheduled_date !== undefined ? (optDate(b.scheduled_date, 'Date') || bad('Choose a date.')) : c.scheduled_date;
  const channel = b.channel !== undefined ? (CAL_CHANNELS.includes(b.channel) ? b.channel : c.channel) : c.channel;
  const status = b.status !== undefined ? (CAL_STATUSES.includes(b.status) ? b.status : c.status) : c.status;
  const shared = b.shared !== undefined ? (b.shared ? 1 : 0) : c.shared;
  q.run(`UPDATE content_items SET title=?, channel=?, scheduled_date=?, status=?, notes=?, shared=?, updated_at=? WHERE id=?`,
    title, channel, date, status, b.notes !== undefined ? str(b.notes) : c.notes, shared, now(), c.id);
  log(ctx.user, 'content_edited', { entity_type: 'content', entity_id: c.id, department_id: c.department_id, detail: title });
  if (shared && !c.shared) notify(deptUserIds(c.department_id), 'content', 'Shared with you: ' + title, `${date} · ${channel}`, `#/dept/${c.department_id}/marketing`, ctx.user.id);
  return { ok: true };
});

route('DELETE', '/api/marketing/calendar/:id', (ctx) => {
  const c = q.get(`SELECT * FROM content_items WHERE id=?`, int(ctx.params.id)) || notFound('Calendar item not found.');
  if (!canEditCal(ctx.user, c.department_id)) forbid('Only the Marketing lead can change the calendar.');
  q.run(`DELETE FROM content_items WHERE id=?`, c.id);
  log(ctx.user, 'content_removed', { entity_type: 'content', entity_id: c.id, department_id: c.department_id, detail: c.title });
  return { ok: true };
});

// ---------------------------------------------------------------- expenses (the lead's spending board)
// A member sends an expense for their department; the department lead sees every expense of the department, grouped by product. The
// coordinator and CEO see every department. Members only ever see their own entries.
const canSeeExpenses = (u, deptId) => isOversight(u) || (u.role === 'lead' && u.department_id === deptId);
const EXPENSE_CATS = ['Materials', 'Devices', 'Media & ads', 'Transport', 'Labour', 'Rent', 'Software', 'Other'];
route('GET', '/api/expenses', (ctx) => {
  const ids = q.all(`SELECT id, name FROM departments WHERE active=1 ORDER BY sort`);
  const asked = int(ctx.query.department);
  const did = isOversight(ctx.user) ? (asked && ids.some((d) => d.id === asked) ? asked : (ids[0] || {}).id) : ctx.user.department_id;
  if (!did) bad('Choose a department.');
  const projects = q.all(`SELECT id, name FROM projects WHERE department_id=? AND archived=0 ORDER BY created_at DESC, id DESC`, did);
  const tasks = q.all(`SELECT id, title, project_id FROM team_tasks WHERE department_id=? ORDER BY created_at DESC, id DESC`, did);
  const cols = `e.*, p.name AS project_name, t.title AS task_title, u.name AS created_name FROM dept_expenses e
    LEFT JOIN projects p ON p.id=e.project_id LEFT JOIN team_tasks t ON t.id=e.task_id JOIN users u ON u.id=e.created_by`;
  const currency = getSet('currency', 'EGP');
  if (!canSeeExpenses(ctx.user, did)) {
    return { department_id: did, can_manage: false, rows: q.all(`SELECT ${cols} WHERE e.department_id=? AND e.created_by=? ORDER BY e.spent_on DESC, e.id DESC`, did, ctx.user.id),
      products: [], by_project: [], totals: { amount: 0, count: 0 }, departments: ids, categories: EXPENSE_CATS, projects, tasks, currency };
  }
  const rows = q.all(`SELECT ${cols} WHERE e.department_id=? ORDER BY e.spent_on DESC, e.id DESC`, did);
  const by = new Map();
  for (const r of rows) { const k = r.product.trim() || 'Unnamed'; const x = by.get(k) || { product: k, amount: 0, count: 0, last: r.spent_on }; x.amount += Number(r.amount) || 0; x.count++; if (r.spent_on > x.last) x.last = r.spent_on; by.set(k, x); }
  const products = [...by.values()].map((x) => ({ ...x, amount: Math.round(x.amount * 100) / 100 })).sort((a, b) => b.amount - a.amount);
  // the same rows added up for each project, so a project's spending (and how much of it sits on tasks) is read at a glance
  const byP = new Map();
  for (const r of rows) { const k = r.project_id || 0; const x = byP.get(k) || { project: r.project_name || 'No project', amount: 0, count: 0, tasks: new Set() };
    x.amount += Number(r.amount) || 0; x.count++; if (r.task_id) x.tasks.add(r.task_id); byP.set(k, x); }
  const by_project = [...byP.values()].map((x) => ({ project: x.project, amount: Math.round(x.amount * 100) / 100, count: x.count, tasks: x.tasks.size }))
    .sort((a, b) => b.amount - a.amount);
  return { department_id: did, can_manage: true, rows, products, by_project, departments: ids, categories: EXPENSE_CATS, projects, tasks, currency,
    totals: { amount: Math.round(rows.reduce((a, r) => a + (Number(r.amount) || 0), 0) * 100) / 100, count: rows.length } };
});
route('POST', '/api/expenses', (ctx) => {
  const did = isOversight(ctx.user) ? int(ctx.body.department_id) : ctx.user.department_id;
  if (!activeDept(did)) bad('Choose a department.');
  if (!isOversight(ctx.user) && ctx.user.department_id !== did) forbid('You can only send expenses for your own department.');
  const product = str(ctx.body.product, 200); if (!product) bad('Say what the expense was for (the product or service).');
  const amount = Math.round(Number(ctx.body.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e9) bad('Enter the amount as a number above zero.');
  const date = optDate(ctx.body.spent_on, 'Date') || new Date().toISOString().slice(0, 10);
  let pid = int(ctx.body.project_id) || null;
  const tid = int(ctx.body.task_id) || null;
  if (tid) { // a task's expense belongs to the task's project, so the project totals stay right
    const t = q.get(`SELECT id, project_id FROM team_tasks WHERE id=? AND department_id=?`, tid, did) || bad('That task belongs to another department.');
    if (t.project_id) pid = t.project_id;
  }
  if (pid && project(pid).department_id !== did) bad('That project belongs to another department.');
  const cat = EXPENSE_CATS.includes(ctx.body.category) ? ctx.body.category : 'Other';
  const r = q.run(`INSERT INTO dept_expenses (department_id,project_id,task_id,product,category,amount,currency,spent_on,vendor,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    did, pid, tid, product, cat, amount, getSet('currency', 'EGP'), date, str(ctx.body.vendor, 200), str(ctx.body.notes), ctx.user.id, now());
  log(ctx.user, 'expense_added', { entity_type: 'expense', entity_id: r.lastInsertRowid, department_id: did, project_id: pid, detail: `${product}: ${amount}` });
  notify([...leadIds(did), ...oversightIds()], 'expense', `New expense sent: ${product}`, `${amount.toLocaleString('en-US')} ${getSet('currency', 'EGP')} · ${ctx.user.name}`, '#/expenses', ctx.user.id);
  return { id: r.lastInsertRowid };
});
route('DELETE', '/api/expenses/:id', (ctx) => {
  const e = q.get(`SELECT * FROM dept_expenses WHERE id=?`, int(ctx.params.id)) || notFound('Expense not found.');
  assertDept(ctx.user, e.department_id);
  if (e.created_by !== ctx.user.id && !canSeeExpenses(ctx.user, e.department_id)) forbid('Only the person who sent it or the lead can remove it.');
  if (q.get(`SELECT id FROM acc_entries WHERE source_type='department_expense' AND source_id=? AND status='posted'`, e.id)) bad('Finance has recorded this expense. Ask Finance to correct it.');
  q.run(`DELETE FROM dept_expenses WHERE id=?`, e.id);
  log(ctx.user, 'expense_removed', { entity_type: 'expense', entity_id: e.id, department_id: e.department_id, detail: e.product });
  return { ok: true };
});

// ================================================================ FINANCE AND INVENTORY
db.exec(`
CREATE TABLE IF NOT EXISTS inventory_items (
  id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('device','spare','material')), unit TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '', reorder_qty INTEGER NOT NULL CHECK(reorder_qty>=0),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity>=0), value_cents INTEGER NOT NULL DEFAULT 0 CHECK(value_cents>=0)
);
CREATE TABLE IF NOT EXISTS inventory_orders (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES inventory_items(id), quantity INTEGER NOT NULL CHECK(quantity>0),
  requested_cents INTEGER NOT NULL CHECK(requested_cents>0), approved_cents INTEGER CHECK(approved_cents>0),
  currency TEXT NOT NULL, supplier TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', decision_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','received','paid','declined','cancelled')),
  created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
  decided_by INTEGER REFERENCES users(id), decided_at TEXT, received_by INTEGER REFERENCES users(id), received_at TEXT,
  paid_by INTEGER REFERENCES users(id), paid_at TEXT, payment_entry_id INTEGER REFERENCES acc_entries(id)
);
CREATE TABLE IF NOT EXISTS inventory_movements (
  id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES inventory_items(id), quantity INTEGER NOT NULL CHECK(quantity<>0),
  value_cents INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('opening','received','issued')),
  reference TEXT NOT NULL DEFAULT '', order_id INTEGER UNIQUE REFERENCES inventory_orders(id),
  entry_id INTEGER UNIQUE REFERENCES acc_entries(id), created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS finance_inventory_submissions (
  user_id INTEGER NOT NULL REFERENCES users(id), operation TEXT NOT NULL, token TEXT NOT NULL, result TEXT NOT NULL,
  PRIMARY KEY (user_id,operation,token)
);
CREATE INDEX IF NOT EXISTS idx_inventory_order_status ON inventory_orders(status,id);
CREATE INDEX IF NOT EXISTS idx_inventory_move_item ON inventory_movements(item_id,id);
CREATE INDEX IF NOT EXISTS idx_acc_entry_source ON acc_entries(source_type,source_id,status);
`);

// Historical material allocated to projects keeps its account. Shared warehouse stock has its own account.
for (const account of [
  ['1214','مخزون خامات المستودع','Warehouse materials inventory','121','debit'],
  ['4191','إيرادات أخرى','Other income','41','credit'],
  ['5191','تكلفة خامات المستودع المصروفة','Warehouse materials used','51','debit'],
  ['5291','مصاريف تشغيل أخرى','Other operating expenses','52','debit'],
]) q.run(`INSERT OR IGNORE INTO acc_accounts (number,name,name_en,parent_number,nature,level) VALUES (?,?,?,?,?,'detail')`, ...account);

const QUICK_ACCOUNTS = {
  income: { '4111': 'Device sales', '4112': 'Project income', '4113': 'Service income', '4191': 'Other income' },
  expense: { '5211': 'Payroll', '5212': 'Rent & premises', '5213': 'Marketing', '5214': 'Transport & installation', '5112': 'Project costs', '5291': 'Other expenses' },
};
const DEPT_EXPENSE_ACCOUNTS = { 'Media & ads': '5213', Transport: '5214', Rent: '5212', Labour: '5211' };
const STOCK_ACCOUNTS = { device: ['1211', '5111'], spare: ['1212', '5111'], material: ['1214', '5191'] };
const companyCurrency = () => getSet('currency', 'EGP');
const inventoryDeptIds = () => q.all(`SELECT id FROM departments WHERE active=1 AND (','||modules||',') LIKE '%,inventory,%'`).map((r) => r.id);
const canInventory = (u) => isOversight(u) || inventoryDeptIds().includes(u.department_id);
const requireInventory = (u) => { if (!canInventory(u)) forbid('Inventory is not available to your department.'); };
const canManageInventory = (u) => isOversight(u) || (u.role === 'lead' && canInventory(u));
const paymentAccount = (method) => {
  if (method === 'cash') return '1231';
  if (method === 'bank') return '1232';
  bad('Choose Cash or Bank.');
};
const checkedDay = (raw, label) => {
  const date = optDate(raw, label) || localDay();
  if (date < '2000-01-01' || date > localDay()) bad(label + ' must be between 2000 and today.');
  return date;
};
// Quantities use thousandths and currency uses cents. Inputs with excess precision are rejected.
function scaledNumber(raw, places, max, label, zeroAllowed = false) {
  const s = typeof raw === 'number' || typeof raw === 'string' ? String(raw).trim() : '';
  const parts = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!parts || (parts[2] || '').length > places) bad(`${label} must be a number with at most ${places} decimal places.`);
  const value = Number(parts[1]) * 10 ** places + Number((parts[2] || '').padEnd(places, '0') || '0');
  if (!Number.isSafeInteger(value) || value > max || value < (zeroAllowed ? 0 : 1)) bad(`Enter a valid ${label.toLowerCase()}.`);
  return value;
}
const stockQty = (raw, kind, zeroAllowed = false) => kind === 'device'
  ? 1000 * scaledNumber(raw, 0, 1e6, 'Quantity', zeroAllowed)
  : scaledNumber(raw, 3, 1e9, 'Quantity', zeroAllowed);
const cents = (v, label = 'Amount', zeroAllowed = false) => scaledNumber(v, 2, MAX_AMOUNT * 100, label, zeroAllowed);
const stockItem = (id) => q.get(`SELECT * FROM inventory_items WHERE id=?`, int(id)) || notFound('Inventory item not found.');
const stockOrder = (id) => q.get(`SELECT o.*, i.name AS item_name, i.sku, i.unit FROM inventory_orders o JOIN inventory_items i ON i.id=o.item_id WHERE o.id=?`, int(id)) || notFound('Purchase order not found.');

function recordOnce(ctx, operation, fn) {
  const token = ctx.body.token;
  if (token != null && (typeof token !== 'string' || !/^[\w-]{12,100}$/.test(token))) bad('Invalid submission token.');
  return tx(() => {
    const earlier = token && q.get(`SELECT result FROM finance_inventory_submissions WHERE user_id=? AND operation=? AND token=?`, ctx.user.id, operation, token);
    if (earlier) return { result: JSON.parse(earlier.result), fresh: false };
    const result = fn();
    if (token) q.run(`INSERT INTO finance_inventory_submissions VALUES (?,?,?,?)`, ctx.user.id, operation, token, JSON.stringify(result));
    return { result, fresh: true };
  });
}

function autoJournal(user, { source, sourceId = null, date, memo, amount, debit, credit, projectId = null }) {
  const center = projectId && ensureProjectCostCenter(projectId);
  if (projectId && !center) bad('Choose an existing project.');
  const line = (number, dr) => {
    const account = q.get(`SELECT id, cc_type FROM acc_accounts WHERE number=?`, number) || bad('The selected account is unavailable.');
    const cc = account.cc_type === 'devices' ? q.get(`SELECT id FROM acc_cost_centers WHERE kind='sector' AND active=1 ORDER BY id LIMIT 1`)?.id : center;
    return { account_id: account.id, cost_center_id: cc, debit: dr ? amount / 100 : 0, credit: dr ? 0 : amount / 100 };
  };
  const { lines } = validateLines([line(debit, true), line(credit, false)]);
  const no = q.get(`SELECT COALESCE(MAX(entry_no),0)+1 AS n FROM acc_entries`).n;
  const at = now();
  const { lastInsertRowid: id } = q.run(`INSERT INTO acc_entries (entry_no,date,memo,source_type,source_id,status,created_by,created_at,posted_by,posted_at)
    VALUES (?,?,?,?,?,'posted',?,?,?,?)`, no, date, memo, source, sourceId, user.id, at, user.id, at);
  for (const l of lines) q.run(`INSERT INTO acc_lines (entry_id,account_id,debit,credit,cost_center_id,sort) VALUES (?,?,?,?,?,?)`,
    id, l.account_id, l.debit, l.credit, l.cost_center_id, l.sort);
  log(user, 'entry_posted', { entity_type: 'entry', entity_id: id, detail: `#${no} ${memo}` });
  return Number(id);
}

function stockMovement(user, item, { kind, quantity, value, reference, orderId = null }) {
  const newQty = item.quantity + quantity;
  const newValue = item.value_cents + value;
  if (newQty < 0) bad('There is not enough stock to issue that quantity.');
  if (newQty > 1e9 || newValue > MAX_AMOUNT * 100) bad('The stock balance exceeds the supported limit.');
  const { lastInsertRowid: id } = q.run(`INSERT INTO inventory_movements (item_id,quantity,value_cents,kind,reference,order_id,created_by,created_at)
    VALUES (?,?,?,?,?,?,?,?)`, item.id, quantity, value, kind, reference, orderId, user.id, now());
  if (value) {
    const [asset, cost] = STOCK_ACCOUNTS[item.kind];
    const offset = kind === 'opening' ? '3112' : kind === 'received' ? '2111' : cost;
    const entry = autoJournal(user, { source: `inventory_${kind}`, sourceId: Number(id), date: localDay(),
      memo: `${kind === 'issued' ? 'Stock issued' : kind === 'received' ? 'Stock received' : 'Opening stock'} · ${item.sku} · ${reference}`,
      amount: Math.abs(value), debit: value > 0 ? asset : offset, credit: value > 0 ? offset : asset });
    q.run(`UPDATE inventory_movements SET entry_id=? WHERE id=?`, entry, id);
  }
  q.run(`UPDATE inventory_items SET quantity=?,value_cents=? WHERE id=?`, newQty, newValue, item.id);
  return Number(id);
}

function inventoryOrderRows() {
  return q.all(`SELECT o.*, i.name AS item_name, i.sku, i.unit, u.name AS requested_by
    FROM inventory_orders o JOIN inventory_items i ON i.id=o.item_id JOIN users u ON u.id=o.created_by
    WHERE o.status IN ('pending','approved','received')
       OR o.id IN (SELECT id FROM inventory_orders WHERE status IN ('paid','declined','cancelled') ORDER BY id DESC LIMIT 60)
    ORDER BY CASE o.status WHEN 'pending' THEN 0 WHEN 'received' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END,o.id DESC`);
}

route('GET', '/api/finance/dashboard', ({ user, query }) => {
  requireAcc(user);
  const today = localDay();
  const from = optDate(query.from, 'Start date') || today.slice(0, 7) + '-01';
  const to = checkedDay(query.to, 'End date');
  if (from > to) bad('Start date must be before or on the end date.');
  const rows = q.all(`SELECT a.number, a.name_en AS name, SUM(l.debit-l.credit) AS amount
    FROM acc_lines l JOIN acc_entries e ON e.id=l.entry_id JOIN acc_accounts a ON a.id=l.account_id
    WHERE e.status='posted' AND e.date BETWEEN ? AND ? AND (a.number LIKE '4%' OR a.number LIKE '5%')
    GROUP BY a.id ORDER BY a.number`, from, to);
  const income = money(rows.filter((r) => r.number.startsWith('4')).reduce((sum, r) => sum - r.amount, 0));
  const expenses = money(rows.filter((r) => r.number.startsWith('5')).reduce((sum, r) => sum + r.amount, 0));
  const balance = (numbers) => money(q.get(`SELECT SUM(l.debit-l.credit) AS amount FROM acc_lines l
    JOIN acc_entries e ON e.id=l.entry_id JOIN acc_accounts a ON a.id=l.account_id
    WHERE e.status='posted' AND e.date<=? AND a.number IN (${numbers.map(() => '?').join(',')})`, to, ...numbers).amount);
  const activity = q.all(`SELECT e.id,e.entry_no,e.date,e.memo,e.source_type,
    SUM(CASE WHEN a.number LIKE '4%' THEN l.credit-l.debit ELSE 0 END) AS income,
    SUM(CASE WHEN a.number LIKE '5%' THEN l.debit-l.credit ELSE 0 END) AS expense,
    SUM(CASE WHEN a.number IN ('1231','1232') THEN l.debit-l.credit ELSE 0 END) AS cash_change
    FROM acc_entries e JOIN acc_lines l ON l.entry_id=e.id JOIN acc_accounts a ON a.id=l.account_id
    WHERE e.status='posted' AND e.date BETWEEN ? AND ? GROUP BY e.id
    ORDER BY e.date DESC,e.id DESC LIMIT 80`, from, to);
  const unbooked = q.all(`SELECT e.id,e.product,e.category,e.amount,e.currency,e.spent_on,e.vendor,e.notes,d.name AS department,p.name AS project_name
    FROM dept_expenses e JOIN departments d ON d.id=e.department_id LEFT JOIN projects p ON p.id=e.project_id
    WHERE NOT EXISTS (SELECT 1 FROM acc_entries j WHERE j.source_type='department_expense' AND j.source_id=e.id AND j.status='posted')
    ORDER BY e.spent_on DESC,e.id DESC`);
  return { currency: companyCurrency(), today, from, to, totals: { income, expenses, profit: money(income - expenses),
    cash: balance(['1231','1232']), payable: -balance(['2111']), stock_value: balance(['1211','1212','1213','1214']) },
    expense_categories: rows.filter((r) => r.number.startsWith('5') && money(r.amount)).map((r) => ({ ...r, amount: money(r.amount) })),
    activity, unbooked, orders: inventoryOrderRows(), categories: QUICK_ACCOUNTS,
    projects: q.all(`SELECT id,name FROM projects WHERE archived=0 ORDER BY name,id`), can_void: canPost(user) };
});
route('POST', '/api/finance/transactions', (ctx) => {
  requireAcc(ctx.user);
  return recordOnce(ctx, 'transaction', () => {
    const b = ctx.body;
    if (b.kind !== 'income' && b.kind !== 'expense') bad('Choose income or expense.');
    if (!Object.hasOwn(QUICK_ACCOUNTS[b.kind], b.account)) bad('Choose a category.');
    const memo = str(b.memo, 200);
    if (!memo) bad('Enter a description.');
    const projectId = int(b.project_id) || null;
    if (projectId && !q.get(`SELECT id FROM projects WHERE id=? AND archived=0`, projectId)) bad('Choose an active project.');
    if (projectId && ['4111','4113'].includes(b.account)) bad('Device and service income use the Medical Devices sector. Clear the project selection.');
    const paidVia = paymentAccount(b.payment);
    const entry = autoJournal(ctx.user, { source: 'finance_quick', date: checkedDay(b.date, 'Date'), memo, amount: cents(b.amount), projectId,
      debit: b.kind === 'income' ? paidVia : b.account, credit: b.kind === 'income' ? b.account : paidVia });
    return { id: entry };
  }).result;
});
route('POST', '/api/finance/department-expenses/:id/record', (ctx) => {
  requireAcc(ctx.user);
  return tx(() => {
    const e = q.get(`SELECT * FROM dept_expenses WHERE id=?`, int(ctx.params.id)) || notFound('Expense not found.');
    const existing = q.get(`SELECT id FROM acc_entries WHERE source_type='department_expense' AND source_id=? AND status='posted'`, e.id);
    if (existing) return existing;
    if (e.currency !== companyCurrency()) bad('The submitted expense uses a different currency. Review it in the journal.');
    const debit = Object.hasOwn(DEPT_EXPENSE_ACCOUNTS, e.category) ? DEPT_EXPENSE_ACCOUNTS[e.category] : '5291';
    const id = autoJournal(ctx.user, { source: 'department_expense', sourceId: e.id, date: checkedDay(e.spent_on, 'Expense date'),
      memo: str(`Department expense · ${e.product}${e.vendor ? ' · ' + e.vendor : ''}`, 300), amount: cents(e.amount), debit,
      credit: paymentAccount(ctx.body.payment), projectId: e.project_id });
    return { id };
  });
});

route('GET', '/api/inventory', ({ user, query }) => {
  requireInventory(user);
  const item = query.item ? stockItem(query.item) : null;
  const moves = q.all(`SELECT m.id,m.item_id,m.quantity,m.kind,m.reference,m.order_id,m.created_at,i.name,i.sku,i.unit,u.name AS recorded_by
    FROM inventory_movements m JOIN inventory_items i ON i.id=m.item_id JOIN users u ON u.id=m.created_by
    ${item ? 'WHERE m.item_id=?' : ''} ORDER BY m.id DESC LIMIT 100`, ...(item ? [item.id] : []));
  return { currency: companyCurrency(), can_manage: canManageInventory(user), can_finance: canAcc(user),
    items: q.all(`SELECT * FROM inventory_items ORDER BY name COLLATE NOCASE,sku`), orders: inventoryOrderRows(), moves };
});
route('POST', '/api/inventory/items', (ctx) => {
  requireInventory(ctx.user);
  return recordOnce(ctx, 'new_item', () => {
    const b = ctx.body, sku = str(b.sku, 64), name = str(b.name, 160), unit = str(b.unit, 32);
    if (!sku || !name || !unit) bad('Enter the item code, name and unit.');
    if (!Object.hasOwn(STOCK_ACCOUNTS, b.kind)) bad('Choose an item type.');
    if (q.get(`SELECT id FROM inventory_items WHERE sku=?`, sku)) bad('This item code is already in use.');
    const qty = stockQty(b.opening_quantity || '0', b.kind, true);
    const value = cents(b.opening_value || '0', 'Opening value', true);
    if ((qty || value) && !canManageInventory(ctx.user)) forbid('Only the Inventory lead, coordinator or CEO can set opening stock.');
    if (value && !qty) bad('Enter the opening quantity for this value.');
    const r = q.run(`INSERT INTO inventory_items (sku,name,kind,unit,location,reorder_qty) VALUES (?,?,?,?,?,?)`, sku, name, b.kind, unit,
      str(b.location, 100), stockQty(b.reorder_qty || '0', b.kind, true));
    if (qty) stockMovement(ctx.user, stockItem(r.lastInsertRowid), { kind: 'opening', quantity: qty, value, reference: 'Opening balance' });
    return { id: Number(r.lastInsertRowid) };
  }).result;
});
route('PATCH', '/api/inventory/items/:id', (ctx) => {
  if (!canManageInventory(ctx.user)) forbid('Only the Inventory lead, coordinator or CEO can edit item details.');
  const item = stockItem(ctx.params.id), b = ctx.body, name = str(b.name, 160);
  if (!name) bad('Enter an item name.');
  q.run(`UPDATE inventory_items SET name=?, location=?, reorder_qty=? WHERE id=?`, name, str(b.location, 100),
    stockQty(b.reorder_qty, item.kind, true), item.id);
  return { id: item.id };
});
route('POST', '/api/inventory/items/:id/issue', (ctx) => {
  requireInventory(ctx.user);
  return recordOnce(ctx, 'issue_stock', () => {
    const item = stockItem(ctx.params.id), qty = stockQty(ctx.body.quantity, item.kind);
    const reference = str(ctx.body.reference, 160);
    if (!reference) bad('Enter the job, recipient or reason for the issue.');
    if (qty > item.quantity) bad('There is not enough stock to issue that quantity.');
    // Moving-average cost. The last issue absorbs any residual cent so an empty item always has zero value.
    const value = Number((BigInt(item.value_cents) * BigInt(qty) + BigInt(item.quantity) / 2n) / BigInt(item.quantity));
    return { id: stockMovement(ctx.user, item, { kind: 'issued', quantity: -qty, value: -value, reference }) };
  }).result;
});
route('POST', '/api/inventory/orders', (ctx) => {
  requireInventory(ctx.user);
  const { result, fresh } = recordOnce(ctx, 'purchase_order', () => {
    const b = ctx.body, item = stockItem(b.item_id), supplier = str(b.supplier, 160);
    if (!supplier) bad('Enter the supplier.');
    if (!accDeptIds().length) bad('Finance is unavailable. Ask the coordinator to enable Finance.');
    const r = q.run(`INSERT INTO inventory_orders (item_id,quantity,requested_cents,currency,supplier,reason,created_by,created_at)
      VALUES (?,?,?,?,?,?,?,?)`, item.id, stockQty(b.quantity, item.kind), cents(b.amount, 'Estimated total'), companyCurrency(),
      supplier, str(b.reason, 300), ctx.user.id, now());
    return { id: Number(r.lastInsertRowid) };
  });
  if (fresh) notify([...accDeptIds().flatMap(deptUserIds), ...oversightIds()], 'purchase_order',
    `Purchase order #${result.id} needs approval`, 'Inventory sent a purchase order to Finance.', '#/finance/orders', ctx.user.id);
  return result;
});

const ORDER_STEPS = {
  approve: ['pending','approved'], decline: ['pending','declined'], cancel: ['pending','cancelled'],
  receive: ['approved','received'], pay: ['received','paid'],
};
function advanceOrder(ctx, order, action, next) {
  const b = ctx.body, by = ctx.user.id, at = now();
  if (action === 'receive' || action === 'pay') {
    if (order.currency !== companyCurrency()) bad('The order uses a different currency from the company ledger.');
    if (action === 'receive') {
      stockMovement(ctx.user, stockItem(order.item_id), { kind: 'received', quantity: order.quantity, value: order.approved_cents,
        reference: `Order #${order.id} · ${order.supplier}`, orderId: order.id });
      q.run(`UPDATE inventory_orders SET status=?,received_by=?,received_at=? WHERE id=?`, next, by, at, order.id);
    } else {
      const date = checkedDay(b.date, 'Payment date');
      const movementDate = q.get(`SELECT e.date FROM inventory_movements m JOIN acc_entries e ON e.id=m.entry_id WHERE m.order_id=?`, order.id).date;
      if (date < movementDate) bad('Payment date must be on or after the stock receipt date.');
      const entry = autoJournal(ctx.user, { source: 'inventory_payment', sourceId: order.id, date,
        memo: `Supplier payment · Order #${order.id} · ${order.supplier}`, amount: order.approved_cents, debit: '2111', credit: paymentAccount(b.payment) });
      q.run(`UPDATE inventory_orders SET status=?,paid_by=?,paid_at=?,payment_entry_id=? WHERE id=?`, next, by, at, entry, order.id);
    }
  } else {
    const note = str(b.note, 300);
    if (action === 'decline' && !note) bad('Enter a reason for declining the order.');
    const amount = action === 'approve' ? cents(b.amount ?? order.requested_cents / 100, 'Approved total') : null;
    q.run(`UPDATE inventory_orders SET status=?,approved_cents=?,decision_note=?,decided_by=?,decided_at=? WHERE id=?`, next, amount, note, by, at, order.id);
  }
}
route('POST', '/api/inventory/orders/:id/:action', (ctx) => {
  const action = ctx.params.action;
  if (!Object.hasOwn(ORDER_STEPS, action)) notFound('Purchase order action not found.');
  const isFinanceAction = ['approve','decline','pay'].includes(action);
  if (isFinanceAction) requireAcc(ctx.user);
  else requireInventory(ctx.user);
  const [before, next] = ORDER_STEPS[action];
  const { id, changed, requester } = tx(() => {
    const order = stockOrder(ctx.params.id);
    if (action === 'cancel' && order.created_by !== ctx.user.id && !canManageInventory(ctx.user)) forbid('Only the requester or Inventory lead can cancel this order.');
    if (order.status === next || (action === 'approve' && order.approved_cents) || (action === 'receive' && order.received_at)) return { id: order.id, changed: false };
    if (order.status !== before) bad(`This order is ${order.status}. Reload it before taking another action.`);
    advanceOrder(ctx, order, action, next);
    return { id: order.id, changed: true, requester: order.created_by };
  });
  if (changed && action !== 'cancel') {
    const to = isFinanceAction ? [requester, ...inventoryDeptIds().flatMap(leadIds)] : [...accDeptIds().flatMap(deptUserIds), ...oversightIds()];
    notify(to, 'purchase_order', `Purchase order #${id} ${next}`, '', isFinanceAction ? '#/inventory' : '#/finance/orders', ctx.user.id);
  }
  return { id, status: stockOrder(id).status };
});

// ================================================================ SALES CRM AND THE ENGINEERS' DEVICES (1.7)
// Sales keeps its own records: an account (the clinic and its doctor), the leads that come in (a pipeline with stages and a value) and the
// devices a lead registers for that clinic. Installation gets a short dashboard over the device register it already keeps (inst_clinics,
// inst_devices, inst_warranties): the engineer enters a device at a doctor's clinic here, and logs its services. Nothing is stored twice —
// the dashboard writes the same rows the Clinics & devices register shows.
db.exec(`
CREATE TABLE IF NOT EXISTS crm_accounts (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  name TEXT NOT NULL, doctor TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', phone2 TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_crm_account_dept ON crm_accounts(department_id, name);
CREATE TABLE IF NOT EXISTS crm_leads (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  account_id INTEGER REFERENCES crm_accounts(id) ON DELETE SET NULL,
  contact TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'other',
  stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','contacted','quoted','won','lost')),
  value REAL NOT NULL DEFAULT 0, next_follow_up TEXT, notes TEXT NOT NULL DEFAULT '',
  owner_id INTEGER REFERENCES users(id), created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_crm_lead_dept ON crm_leads(department_id, stage);
CREATE TABLE IF NOT EXISTS crm_devices (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id),
  account_id INTEGER REFERENCES crm_accounts(id) ON DELETE SET NULL, lead_id INTEGER REFERENCES crm_leads(id) ON DELETE SET NULL,
  name TEXT NOT NULL, brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  serial TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL DEFAULT 1, price REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','quoted','won','delivered')),
  notes TEXT NOT NULL DEFAULT '', created_by INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_crm_device_dept ON crm_devices(department_id);
`);
// The two tools start switched on for their own department, once: Sales gets its CRM, Installation the devices dashboard. A tool switched
// off afterwards in Setup → Departments & tools stays off (the flag is written once).
if (!getSet('crm_eng_v1')) {
  const addMod = (key, mod) => { const d = q.get(`SELECT id, modules FROM departments WHERE key=?`, key); if (!d) return;
    const mods = (d.modules || '').split(',').filter(Boolean); if (!mods.includes(mod)) q.run(`UPDATE departments SET modules=? WHERE id=?`, [...mods, mod].join(','), d.id); };
  addMod('sales', 'sales_crm'); addMod('installation', 'eng_devices');
  putSet('crm_eng_v1', '1');
}

// ---------------------------------------------------------------- the CRM (Sales)
const CRM_STAGES = ['new', 'contacted', 'quoted', 'won', 'lost'];
const CRM_SOURCES = ['walk_in', 'call', 'referral', 'social', 'website', 'exhibition', 'other'];
const CRM_DEVICE_STATES = ['registered', 'quoted', 'won', 'delivered'];
const salesDeptId = () => ((q.get(`SELECT id FROM departments WHERE key='sales' AND active=1`) || {}).id
  || (q.get(`SELECT id FROM departments WHERE active=1 AND (','||modules||',') LIKE '%,sales_crm,%' ORDER BY sort`) || {}).id || null);
const crmDept = (u, asked) => (isOversight(u) ? (int(asked) && activeDept(int(asked)) ? int(asked) : salesDeptId()) : u.department_id);
const crmEnter = (u, asked) => { const did = crmDept(u, asked); if (!did || !activeDept(did)) bad('Choose a department.'); assertDept(u, did); requireModule(u, did, 'sales_crm'); return did; };
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
function crmLeadCheck(b, did, old = null) {
  const contact = b.contact !== undefined ? str(b.contact, 200) : (old ? old.contact : '');
  if (!contact) bad('Say who the lead is.');
  const stage = b.stage !== undefined ? b.stage : (old ? old.stage : 'new');
  if (!CRM_STAGES.includes(stage)) bad('Choose a stage from the list.');
  const source = b.source !== undefined ? b.source : (old ? old.source : 'other');
  if (!CRM_SOURCES.includes(source)) bad('Choose where the lead came from.');
  const account = b.account_id !== undefined ? (int(b.account_id) || null) : (old ? old.account_id : null);
  if (account && !q.get(`SELECT id FROM crm_accounts WHERE id=? AND department_id=?`, account, did)) bad('That account belongs to another department.');
  const owner = b.owner_id !== undefined ? (int(b.owner_id) || null) : (old ? old.owner_id : null);
  if (owner && !q.get(`SELECT id FROM users WHERE id=? AND active=1 AND department_id=?`, owner, did)) bad('Choose a person from this department.');
  const value = b.value !== undefined ? Number(b.value) : (old ? old.value : 0);
  if (!Number.isFinite(value) || value < 0 || value > 1e9) bad('Enter the value as a number.');
  return { contact, stage, source, account, owner, value: round2(value),
    phone: b.phone !== undefined ? str(b.phone, 40) : (old ? old.phone : ''),
    follow: b.next_follow_up !== undefined ? optDate(b.next_follow_up, 'Next follow-up') : (old ? old.next_follow_up : null),
    notes: b.notes !== undefined ? str(b.notes) : (old ? old.notes : '') };
}
function crmAccountCheck(b, old = null) {
  const name = b.name !== undefined ? str(b.name, 200) : (old ? old.name : '');
  if (!name) bad('Fill in the clinic name.');
  const pick = (k, max) => (b[k] !== undefined ? str(b[k], max) : (old ? old[k] : ''));
  return { name, doctor: pick('doctor', 200), phone: pick('phone', 40), phone2: pick('phone2', 40), email: pick('email', 200), area: pick('area', 120), address: pick('address', 500), notes: pick('notes', 4000) };
}
function crmDeviceCheck(b, did, old = null) {
  const name = b.name !== undefined ? str(b.name, 200) : (old ? old.name : '');
  if (!name) bad('Say which device it is.');
  const lead = b.lead_id !== undefined ? (int(b.lead_id) || null) : (old ? old.lead_id : null);
  let account = b.account_id !== undefined ? (int(b.account_id) || null) : (old ? old.account_id : null);
  if (lead) { const l = q.get(`SELECT id, account_id FROM crm_leads WHERE id=? AND department_id=?`, lead, did) || bad('That lead belongs to another department.'); if (!account) account = l.account_id; }
  if (account && !q.get(`SELECT id FROM crm_accounts WHERE id=? AND department_id=?`, account, did)) bad('That account belongs to another department.');
  const status = b.status !== undefined ? b.status : (old ? old.status : 'registered');
  if (!CRM_DEVICE_STATES.includes(status)) bad('Choose the device status from the list.');
  const price = b.price !== undefined ? Number(b.price) : (old ? old.price : 0);
  if (!Number.isFinite(price) || price < 0 || price > 1e9) bad('Enter the price as a number.');
  const pick = (k, max) => (b[k] !== undefined ? str(b[k], max) : (old ? old[k] : ''));
  return { name, lead, account, status, price: round2(price), brand: pick('brand', 120), model: pick('model', 120), category: pick('category', 80), serial: pick('serial', 120),
    qty: b.qty !== undefined ? Math.max(1, Math.min(999, int(b.qty) || 1)) : (old ? old.qty : 1), notes: pick('notes', 4000) };
}
route('GET', '/api/sales/crm', (ctx) => {
  const did = crmEnter(ctx.user, ctx.query.department);
  const accounts = q.all(`SELECT a.*,
      (SELECT COUNT(*) FROM crm_leads l WHERE l.account_id=a.id) AS lead_count,
      (SELECT COUNT(*) FROM crm_devices d WHERE d.account_id=a.id) AS device_count
    FROM crm_accounts a WHERE a.department_id=? ORDER BY a.name COLLATE NOCASE, a.id`, did);
  const leads = q.all(`SELECT l.*, a.name AS account_name, o.name AS owner_name FROM crm_leads l
      LEFT JOIN crm_accounts a ON a.id=l.account_id LEFT JOIN users o ON o.id=l.owner_id WHERE l.department_id=?
    ORDER BY CASE l.stage WHEN 'new' THEN 0 WHEN 'contacted' THEN 1 WHEN 'quoted' THEN 2 WHEN 'won' THEN 3 ELSE 4 END,
      l.next_follow_up IS NULL, l.next_follow_up, l.id DESC`, did)
    // a follow-up counts in days from today (negative once the day has passed), so the list can say "in 5 days" or "3 days ago"
    .map((l) => ({ ...l, follow_up_days: instRealDay(l.next_follow_up) ? daysBetween(localDay(), l.next_follow_up) : null }));
  const devices = q.all(`SELECT d.*, a.name AS account_name, l.contact AS lead_contact FROM crm_devices d
      LEFT JOIN crm_accounts a ON a.id=d.account_id LEFT JOIN crm_leads l ON l.id=d.lead_id WHERE d.department_id=? ORDER BY d.id DESC`, did);
  const open = leads.filter((l) => !['won', 'lost'].includes(l.stage));
  return { department_id: did, can_manage: canManageTasks(ctx.user, did), accounts, leads, devices,
    members: q.all(`SELECT id, name FROM users WHERE active=1 AND department_id=? ORDER BY name`, did),
    totals: { open: open.length, pipeline: round2(open.reduce((a, l) => a + (Number(l.value) || 0), 0)), won: leads.filter((l) => l.stage === 'won').length,
      accounts: accounts.length, devices: devices.length } };
});
route('POST', '/api/sales/leads', (ctx) => {
  const did = crmEnter(ctx.user, ctx.body.department_id);
  const v = crmLeadCheck(ctx.body, did);
  const r = q.run(`INSERT INTO crm_leads (department_id,account_id,contact,phone,source,stage,value,next_follow_up,notes,owner_id,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    did, v.account, v.contact, v.phone, v.source, v.stage, v.value, v.follow, v.notes, v.owner, ctx.user.id, now());
  log(ctx.user, 'crm_lead_added', { entity_type: 'crm_lead', entity_id: r.lastInsertRowid, department_id: did, detail: v.contact });
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/sales/leads/:id', (ctx) => {
  const l = q.get(`SELECT * FROM crm_leads WHERE id=?`, int(ctx.params.id)) || notFound('Lead not found.');
  const did = crmEnter(ctx.user, l.department_id);
  const v = crmLeadCheck(ctx.body, did, l);
  q.run(`UPDATE crm_leads SET account_id=?,contact=?,phone=?,source=?,stage=?,value=?,next_follow_up=?,notes=?,owner_id=?,updated_at=? WHERE id=?`,
    v.account, v.contact, v.phone, v.source, v.stage, v.value, v.follow, v.notes, v.owner, now(), l.id);
  log(ctx.user, 'crm_lead_edited', { entity_type: 'crm_lead', entity_id: l.id, department_id: did, detail: `${v.contact} · ${v.stage}` });
  return { ok: true };
});
route('DELETE', '/api/sales/leads/:id', (ctx) => {
  const l = q.get(`SELECT * FROM crm_leads WHERE id=?`, int(ctx.params.id)) || notFound('Lead not found.');
  const did = crmEnter(ctx.user, l.department_id);
  if (l.created_by !== ctx.user.id && !canManageTasks(ctx.user, did)) forbid('Only the person who added it or the lead can remove a lead.');
  q.run(`DELETE FROM crm_leads WHERE id=?`, l.id);
  log(ctx.user, 'crm_lead_removed', { entity_type: 'crm_lead', entity_id: l.id, department_id: did, detail: l.contact });
  return { ok: true };
});
route('POST', '/api/sales/accounts', (ctx) => {
  const did = crmEnter(ctx.user, ctx.body.department_id);
  const v = crmAccountCheck(ctx.body);
  const r = q.run(`INSERT INTO crm_accounts (department_id,name,doctor,phone,phone2,email,area,address,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    did, v.name, v.doctor, v.phone, v.phone2, v.email, v.area, v.address, v.notes, ctx.user.id, now());
  log(ctx.user, 'crm_account_added', { entity_type: 'crm_account', entity_id: r.lastInsertRowid, department_id: did, detail: v.name });
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/sales/accounts/:id', (ctx) => {
  const a = q.get(`SELECT * FROM crm_accounts WHERE id=?`, int(ctx.params.id)) || notFound('Account not found.');
  const did = crmEnter(ctx.user, a.department_id);
  const v = crmAccountCheck(ctx.body, a);
  q.run(`UPDATE crm_accounts SET name=?,doctor=?,phone=?,phone2=?,email=?,area=?,address=?,notes=?,updated_at=? WHERE id=?`,
    v.name, v.doctor, v.phone, v.phone2, v.email, v.area, v.address, v.notes, now(), a.id);
  log(ctx.user, 'crm_account_edited', { entity_type: 'crm_account', entity_id: a.id, department_id: did, detail: v.name });
  return { ok: true };
});
route('DELETE', '/api/sales/accounts/:id', (ctx) => {
  const a = q.get(`SELECT * FROM crm_accounts WHERE id=?`, int(ctx.params.id)) || notFound('Account not found.');
  const did = crmEnter(ctx.user, a.department_id);
  if (a.created_by !== ctx.user.id && !canManageTasks(ctx.user, did)) forbid('Only the person who added it or the lead can remove an account.');
  q.run(`DELETE FROM crm_accounts WHERE id=?`, a.id);
  log(ctx.user, 'crm_account_removed', { entity_type: 'crm_account', entity_id: a.id, department_id: did, detail: a.name });
  return { ok: true };
});
route('POST', '/api/sales/devices', (ctx) => {
  const did = crmEnter(ctx.user, ctx.body.department_id);
  const v = crmDeviceCheck(ctx.body, did);
  const r = q.run(`INSERT INTO crm_devices (department_id,account_id,lead_id,name,brand,model,category,serial,qty,price,status,notes,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    did, v.account, v.lead, v.name, v.brand, v.model, v.category, v.serial, v.qty, v.price, v.status, v.notes, ctx.user.id, now());
  log(ctx.user, 'crm_device_added', { entity_type: 'crm_device', entity_id: r.lastInsertRowid, department_id: did, detail: v.name });
  return { id: r.lastInsertRowid };
});
route('PATCH', '/api/sales/devices/:id', (ctx) => {
  const d = q.get(`SELECT * FROM crm_devices WHERE id=?`, int(ctx.params.id)) || notFound('Device not found.');
  const did = crmEnter(ctx.user, d.department_id);
  const v = crmDeviceCheck(ctx.body, did, d);
  q.run(`UPDATE crm_devices SET account_id=?,lead_id=?,name=?,brand=?,model=?,category=?,serial=?,qty=?,price=?,status=?,notes=?,updated_at=? WHERE id=?`,
    v.account, v.lead, v.name, v.brand, v.model, v.category, v.serial, v.qty, v.price, v.status, v.notes, now(), d.id);
  log(ctx.user, 'crm_device_edited', { entity_type: 'crm_device', entity_id: d.id, department_id: did, detail: `${v.name} · ${v.status}` });
  return { ok: true };
});
route('DELETE', '/api/sales/devices/:id', (ctx) => {
  const d = q.get(`SELECT * FROM crm_devices WHERE id=?`, int(ctx.params.id)) || notFound('Device not found.');
  const did = crmEnter(ctx.user, d.department_id);
  if (d.created_by !== ctx.user.id && !canManageTasks(ctx.user, did)) forbid('Only the person who added it or the lead can remove a device.');
  q.run(`DELETE FROM crm_devices WHERE id=?`, d.id);
  log(ctx.user, 'crm_device_removed', { entity_type: 'crm_device', entity_id: d.id, department_id: did, detail: d.name });
  return { ok: true };
});

// ---------------------------------------------------------------- the engineers' devices dashboard (Installation)
// One short screen over the register: every installed device with its clinic, doctor, install date, warranty and next service, an Add form
// that creates the clinic (once) and the device, and Log service. The device rows are the register's own, so Clinics & devices sees them too.
// The register's own day arithmetic, so the board and Clinics & devices can never read a different date: a warranty ends the day before its
// anniversary, and an interval that lands on a short month stops at that month's last day (31 January + 1 month = 28 February).
const engDays = (from, to) => (instRealDay(to) ? daysBetween(from, to) : null);
const engEnter = (u) => { requireModule(u, u.department_id, 'eng_devices'); };
route('GET', '/api/eng/devices', (ctx) => {
  engEnter(ctx.user);
  const cats = instCategories(), today = localDay();
  const rows = q.all(`SELECT d.id, d.category, d.brand, d.model, d.serial, d.serial_unknown, d.room, d.status, d.install_date, d.last_service_date,
      d.next_service_date, d.service_months, d.notes, c.id AS clinic_id, c.name AS clinic_name, c.doctor, c.phone, c.area,
      (SELECT w.start_date FROM inst_warranties w WHERE w.device_id=d.id AND w.status='active' AND w.end_date IS NOT NULL ORDER BY w.end_date, w.id LIMIT 1) AS warranty_start,
      (SELECT MIN(w.end_date) FROM inst_warranties w WHERE w.device_id=d.id AND w.status='active' AND w.end_date IS NOT NULL) AS warranty_end
    FROM inst_devices d JOIN inst_clinics c ON c.id=d.clinic_id
    WHERE d.voided_at IS NULL AND d.merged_into IS NULL AND c.voided_at IS NULL AND c.active=1
    ORDER BY d.install_date IS NULL, d.install_date DESC, d.id DESC LIMIT 500`);
  // the last few history lines of each device (added, serviced, repaired, warranty changed…), so the dashboard shows its timeline too
  const ids = rows.map((d) => d.id);
  const evs = ids.length ? q.all(`SELECT device_id, event_date, action, note FROM inst_device_events
    WHERE device_id IN (${ids.map(() => '?').join(',')}) ORDER BY event_date DESC, id DESC`, ...ids) : [];
  const history = new Map();
  for (const e of evs) { const list = history.get(e.device_id) || []; if (list.length < 5) list.push({ date: e.event_date, action: e.action, note: e.note }); history.set(e.device_id, list); }
  const devices = rows.map((d) => ({ ...d, no: deviceNo(d.id), category_label: (cats.get(d.category) || {}).label || d.category,
    warranty_days: engDays(today, d.warranty_end), service_days: engDays(today, d.next_service_date), history: history.get(d.id) || [] }));
  const active = devices.filter((d) => d.status === 'in_use');
  return { devices, today, categories: [...cats.values()].filter((c) => c.active).map((c) => ({ key: c.key, label: c.label, service_months: c.service_months })),
    rooms: INST_ROOMS,
    totals: { devices: devices.length, in_use: active.length, clinics: new Set(devices.map((d) => d.clinic_id)).size,
      warranty_soon: active.filter((d) => d.warranty_days != null && d.warranty_days >= 0 && d.warranty_days <= 60).length,
      service_due: active.filter((d) => d.service_days != null && d.service_days <= 30).length } };
});
route('POST', '/api/eng/devices', (ctx) => {
  const u = ctx.user; engEnter(u);
  const b = ctx.body, clinicName = str(b.clinic_name, 200);
  if (!clinicName) bad('Fill in the clinic or doctor name.');
  const phone = westernDigits(str(b.phone, 40));
  const t = now();
  const out = tx(() => {
    let clinic = phone ? q.get(`SELECT * FROM inst_clinics WHERE active=1 AND voided_at IS NULL AND merged_into IS NULL AND (phone_key=? OR phone2_key=?) ORDER BY id LIMIT 1`, phoneKey(phone), phoneKey(phone)) : null;
    if (!clinic) clinic = q.get(`SELECT * FROM inst_clinics WHERE active=1 AND voided_at IS NULL AND merged_into IS NULL AND lower(name)=lower(?) ORDER BY id LIMIT 1`, clinicName);
    if (!clinic) {
      const row = validateClinic({ name: clinicName, doctor: str(b.doctor, 200), phone, area: str(b.area, 120) });
      const cid = insertRow('inst_clinics', { ...row, phone_key: phoneKey(row.phone), phone2_key: phoneKey(row.phone2), created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
      clinicEvent(cid, 'added', { user: u, note: 'Added on the Devices dashboard' });
      clinic = clinicById(cid);
    }
    const { row } = validateDevice({ category: b.category, brand: b.brand, model: b.model, serial: b.serial, serial_unknown: !str(b.serial, 120),
      room: str(b.room, 60) || 'Other', status: 'in_use', install_date: b.install_date, service_months: b.service_months, notes: b.notes }, { mode: 'manual', clinic });
    const dup = dupDecision(b, row);
    const id = insertRow('inst_devices', { ...row, clinic_id: clinic.id, ...dup, source: 'manual', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
    deviceEvent(id, 'added', { user: u, note: 'Added on the Devices dashboard' });
    const months = Math.min(120, Math.max(0, int(b.warranty_months) || 0));
    if (months) {
      const start = row.install_date || localDay();
      insertRow('inst_warranties', { device_id: id, kind: 'manufacturer', provider: str(b.warranty_provider, 200), basis: 'install', start_date: start,
        months, end_date: warrantyEnd(start, months), scope: 'parts_labour', terms: '', agent_only: 0, needs_activation: 0, reference: '', status: 'active',
        created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
      deviceEvent(id, 'warranty_added', { user: u, detail: { basis: 'install', start_date: start, months } });
    }
    log(u, 'eng_device_added', { entity_type: 'inst_device', entity_id: id, detail: `${deviceNo(id)} ${row.brand} ${row.model} at ${clinic.name}` });
    return { id, no: deviceNo(id), clinic_id: clinic.id };
  });
  return { ok: true, ...out };
});
route('POST', '/api/eng/devices/:id/service', (ctx) => {
  const u = ctx.user; engEnter(u);
  const dv = deviceForWrite(int(ctx.params.id));
  const day = instDate(ctx.body.date, 'Service date') || localDay(); // a service is something that happened: never ahead of today
  const next = serviceNext(day, dv.service_months) || dv.next_service_date;
  const t = now();
  tx(() => {
    updateRow('inst_devices', dv.id, { last_service_date: day, next_service_date: next, updated_by: u.id, updated_at: stampAfter(dv.updated_at) });
    deviceEvent(dv.id, 'serviced', { user: u, event_date: day, note: str(ctx.body.note) });
    log(u, 'eng_device_serviced', { entity_type: 'inst_device', entity_id: dv.id, detail: `${deviceNo(dv.id)} serviced ${day}` });
  });
  return { ok: true, next_service_date: next };
});
route('PATCH', '/api/eng/devices/:id', (ctx) => {
  const u = ctx.user, b = ctx.body; engEnter(u);
  const dv = deviceForWrite(int(ctx.params.id));
  const input = {}; for (const k of ['brand', 'model', 'serial', 'room', 'install_date', 'service_months', 'notes']) if (b[k] !== undefined) input[k] = b[k];
  if (input.serial !== undefined && str(input.serial, 120)) input.serial_unknown = 0;
  const clinic = clinicById(dv.clinic_id);
  const { row } = validateDevice({ ...dv, ...input }, { mode: 'manual', clinic, current: dv });
  const t = stampAfter(dv.updated_at);
  tx(() => {
    updateRow('inst_devices', dv.id, { ...row, updated_by: u.id, updated_at: t });
    deviceEvent(dv.id, 'edited', { user: u, detail: diffOf(dv, { ...dv, ...row }, ['brand', 'model', 'serial', 'room', 'install_date', 'service_months', 'notes']) });
    const months = b.warranty_months === undefined ? null : Math.min(120, Math.max(0, int(b.warranty_months) || 0));
    if (months) {
      const start = row.install_date || localDay(), end = warrantyEnd(start, months);
      const w = q.get(`SELECT * FROM inst_warranties WHERE device_id=? AND kind='manufacturer' AND status='active' ORDER BY id DESC`, dv.id);
      if (w) updateRow('inst_warranties', w.id, { start_date: start, months, end_date: end, updated_by: u.id, updated_at: t });
      else insertRow('inst_warranties', { device_id: dv.id, kind: 'manufacturer', basis: 'install', start_date: start, months, end_date: end, scope: 'parts_labour',
        status: 'active', created_by: u.id, created_at: t, updated_by: u.id, updated_at: t });
      deviceEvent(dv.id, 'warranty_changed', { user: u, detail: { start_date: start, months, end_date: end } });
    }
    log(u, 'eng_device_edited', { entity_type: 'inst_device', entity_id: dv.id, detail: deviceNo(dv.id) });
  });
  return { ok: true };
});

// ---------------------------------------------------------------- server
function serveStatic(req, res) {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, 'Bad request'); }
  if (p === '/' || !path.extname(p)) p = '/index.html'; // no extension: a screen of the single-page app
  const full = path.normalize(path.join(PUBLIC_DIR, p));
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, 'Not found');
  const ext = path.extname(full).toLowerCase();
  if (!Object.hasOwn(MIME, ext)) return send(res, 404, 'Not found'); // unknown types are never served
  let st; try { st = fs.statSync(full); } catch { return send(res, 404, 'Not found'); }
  if (!st.isFile()) return send(res, 404, 'Not found');
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const h = { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff', ETag: etag, 'Last-Modified': new Date(st.mtimeMs).toUTCString(),
    // only fonts are immutable (a changed font gets a new name); everything else is re-checked and answered 304 when unchanged
    'Cache-Control': p.startsWith('/fonts/') ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (ext === '.html') { h['X-Frame-Options'] = 'DENY'; h['Referrer-Policy'] = 'same-origin'; h['Content-Security-Policy-Report-Only'] = CSP_REPORT_ONLY; }
  const wanted = String(req.headers['if-none-match'] || '').split(',').map((t) => t.trim().replace(/^W\//, ''));
  if (wanted.includes(etag.slice(2)) || wanted.includes('*')) { res.writeHead(304, h); return res.end(); }
  h['Content-Length'] = st.size;
  res.writeHead(200, h);
  if (req.method === 'HEAD') return res.end();
  streamTo(fs.createReadStream(full), res);
}
// while a temporary password is in use, only these work (plus public routes such as sign-in and branding)
const PW_CHANGE_OK = ['GET /api/me', 'POST /api/me/password', 'POST /api/logout'];
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res);
    // Every /api reply is marked as DentFlow's own (17.19 "Access expiry"): JSON from send(), errors, file and media downloads and thumbnails,
    // 204/206/416 alike (set here, every later writeHead keeps it). A 401 or 403 without it came from something in front (Cloudflare Access).
    res.setHeader('X-DentFlow', '1');
    // CSRF: a write from another site's page is refused (a CSP report is posted by the browser itself and changes nothing, so it is exempt)
    if (req.method !== 'GET' && req.method !== 'HEAD' && url.pathname !== '/api/csp-report' && !sameSiteWrite(req)) return send(res, 403, { error: 'This request came from another website and was blocked.' });
    const r = routes.find((rt) => rt.method === req.method && rt.re.test(url.pathname));
    if (!r) return send(res, 404, { error: 'Unknown endpoint.' });
    const params = url.pathname.match(r.re).groups || {};
    const user = currentUser(req);
    if (!r.opts.public && !user) return send(res, 401, { error: 'Please sign in.' });
    if (user && user.must_change_password && !r.opts.public && !PW_CHANGE_OK.includes(`${req.method} ${url.pathname}`)) return send(res, 403, { error: 'Choose a new password first.' });
    // ids in a route are whole positive numbers (1.5, 1e2, -1, 01 are no such record); checked after sign-in so strangers still get 401
    for (const k of ['id', 'sid']) if (k in params && !/^[1-9]\d{0,14}$/.test(params[k])) return send(res, 404, { error: 'Not found.' });
    const body = r.opts.raw ? null : (req.method === 'GET' ? {} : await readJson(req));
    const out = await r.handler({ req, res, params, user, body, query: Object.fromEntries(url.searchParams), route: `${r.method} ${r.pattern}` }); // route: the pattern, for idem() (Site spec 17.9.4)
    if (out !== null) send(res, 200, out);
  } catch (e) {
    if (res.headersSent) { if (!(e instanceof HttpError)) console.error(e); return res.destroy(); }
    if (e instanceof HttpError) {
      // A 413 refused before the body was read: the connection is closed after the answer. The rest of the body is drained for at most
      // 5 s first, so the sender reads the 413 instead of a reset connection (as for /api/csp-report).
      if (e.status === 413 && !req.complete) { res.on('finish', () => { req.resume(); setTimeout(() => req.destroy(), 5000).unref(); }); return send(res, 413, { ...e.extra, error: e.message }, { Connection: 'close' }); }
      return send(res, e.status, { ...e.extra, error: e.message });
    }
    console.error(e);
    send(res, 500, { error: 'Something went wrong on the server.' });
  }
});
// one bad request must never take the server down for everyone: log and keep running (installed after start-up, so a broken start still exits)
process.on('uncaughtException', (e) => console.error('  Unexpected error (Roots keeps running):', e));
process.on('unhandledRejection', (e) => console.error('  Unexpected error (Roots keeps running):', e));
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`\n  Port ${PORT} is already in use. Roots may already be running, or another program uses this port.\n  Close it, or start with a different port, e.g.  PORT=8090 node server.js\n`);
  else console.error(e);
  process.exit(1);
});
server.requestTimeout = 45 * 60 * 1000; // large videos over mobile data need far longer than Node's 5-minute default
// Idle keep-alive connections stay open longer than cloudflared's 90 s (17.19), so the tunnel never reuses one DentFlow has just closed.
// headersTimeout must stay above keepAliveTimeout and below requestTimeout.
server.keepAliveTimeout = 95000;
server.headersTimeout = 100000;
// HOST=127.0.0.1 (the demo, the test copies, Stage 2 behind the tunnel) cannot be reached from the network, so there is nothing to share.
const LOOPBACK_HOST = /^(127\.\d+\.\d+\.\d+|localhost|::1|::ffff:127\.\d+\.\d+\.\d+)$/i.test(HOST);
server.listen(PORT, HOST, () => {
  const nets = require('os').networkInterfaces();
  const lan = !LOOPBACK_HOST && Object.values(nets).flat().find((n) => n && n.family === 'IPv4' && !n.internal);
  console.log(`  Roots ${APP_VERSION} is running.`);
  console.log(`  Time zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  console.log(`  On this computer:  http://localhost:${PORT}`);
  if (lan) console.log(`  On your network:   http://${lan.address}:${PORT}   (share this with your team)`);
  console.log(`  Data folder:       ${DATA_DIR}   (back this folder up)`);
  if (TEST_COPY) console.log('  TEST COPY:         email and backups are switched off.');
  // The scheduler starts here, after every section has registered its jobs and every helper (localDay) exists (pre-flight ruling F1).
  // QA mode: no interval and no start-up tick; tests drive time through POST /api/test/site-jobs.
  if (QA) console.log('  Scheduler: off (QA mode)');
  else {
    console.log(`  Scheduler: on (every ${schedEvery(SCHED_MS)})`);
    setInterval(() => schedulerTick(), SCHED_MS).unref();
  }
  console.log(`  Scheduler jobs: ${Object.keys(SCHED_JOBS).join(', ')}`);
  console.log('');
  if (!QA) { try { schedulerTick(); } catch (e) { console.error('  Scheduler start-up check failed:', e.message); } } // catch-up, today only
});

// Clean shutdown (Ctrl+C, stop, the console window being closed): finish the requests in progress, fold the write-ahead log into
// dentflow.db and close it. This is extra safety, never a substitute for a snapshot (tools/backup-before-update.bat).
let shuttingDown = false, finished = false;
function shutdown(signal) {
  if (shuttingDown) return; shuttingDown = true;
  console.log(`\n  ${signal}: closing Roots...`);
  const finish = () => {
    if (finished) return; finished = true;
    try { db.exec('PRAGMA busy_timeout = 1000; PRAGMA wal_checkpoint(TRUNCATE)'); } catch (e) { console.error('  Could not checkpoint the database:', e.message); }
    try { db.close(); } catch { /* already closed */ }
    process.exit(0);
  };
  setTimeout(() => process.exit(0), 5000).unref(); // hard stop, whatever happens above
  setTimeout(finish, 3000).unref(); // a long transfer is still running: stop anyway, but still close the database properly
  try { server.close(finish); if (server.closeIdleConnections) server.closeIdleConnections(); } catch { finish(); }
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(sig, () => shutdown(sig));
