// QA-VERIFY skeptic pass: accounting & finance (A2, A3, A21, U15, U10, U6). 127.0.0.1:8099 only, own cookie per user.
import { DatabaseSync } from 'node:sqlite';
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
const log = (...a) => console.log(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
async function req(who, method, path, body) {
  const headers = {}; if (jar[who]) headers.cookie = (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who];
  let payload; if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text(); const sc = res.headers.get('set-cookie'); if (sc) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}
const QA_PW = 'QaUser!2026b', PW = 'demo1234';
for (const [k, e, p] of [['acc', 'accounting@dentflow.local', PW], ['acclead', 'qa-api.acclead@dentflow.local', QA_PW], ['acclead2', 'qa-api.acclead2@dentflow.local', QA_PW], ['ceo', 'ceo@dentflow.local', PW]]) {
  const r = await req(k, 'POST', '/api/login', { email: e, password: p }); log(`login ${k}: ${r.status}`);
}
const A = (await req('acc', 'GET', '/api/acc/accounts')).json; const acct = Object.fromEntries(A.accounts.map((a) => [a.number, a.id]));
const L = (n, d, c, cc) => ({ account_id: acct[n], debit: d, credit: c, cost_center_id: cc });
const E = (memo, lines, date = '2026-10-06') => ({ date, memo, lines });
const cleanup = [];

log('\n== A2');
let r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic A2 unbalanced', [L('1232', 1e307, 0), L('3111', 0, 5e307)]));
log(`unbalanced 1e307 vs 5e307 -> ${r.status} ${r.text}`); if (r.json && r.json.id) cleanup.push(r.json.id);
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic A2 neg', [L('1232', -1e307, 0), L('3111', 0, -5e307)]));
log(`negative -1e307 -> ${r.status} ${r.text}`); if (r.json && r.json.id) cleanup.push(r.json.id);
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic A2 1e15', [L('1232', 1e15, 0), L('3111', 0, 1e15)]));
log(`balanced 1e15 (finite, absurd but valid today) -> ${r.status} ${r.text}`); if (r.json && r.json.id) cleanup.push(r.json.id);
// SQLite Infinity behaviour (in-memory, same node:sqlite driver as server.js)
const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE l (d REAL, c REAL)');
const ins = db.prepare('INSERT INTO l VALUES (?,?)'); ins.run(Infinity, 0); ins.run(0, Infinity); ins.run(5, 0);
log('sqlite SUM with Inf:', db.prepare('SELECT SUM(d) d, SUM(c) c, typeof(SUM(d)) t FROM l').get(), '| sqlite version', db.prepare('select sqlite_version() v').get().v);
const row = db.prepare('SELECT SUM(d) d, SUM(c) c FROM l').get(); log('JS money(d-c) =', JSON.stringify({ bal: Math.round((Number(row.d - row.c) || 0) * 100) / 100, d: row.d }));

log('\n== A3');
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic A3', [L('1232', 1, 0), L('3111', 0, 1)], '2026-02-30'));
log(`date 2026-02-30 -> ${r.status} ${r.text}`); if (r.json && r.json.id) cleanup.push(r.json.id);
const fixDate = (d) => { const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00Z') : null; return !!(t && !isNaN(t) && t.toISOString().slice(0, 10) === d); };
log('proposed entryDate fix accepts:', Object.fromEntries(['2026-10-06', '2024-02-29', '2026-02-29', '2026-02-30', '2026-13-45', '0000-00-00', '0000-01-01', '9999-12-31'].map((d) => [d, fixDate(d)])));
// finance month bucket boundary: Feb bucket ends 2026-02-28; Mar begins 2026-03-01
log("'2026-02-30' in Feb bucket?", '2026-02-30' >= '2026-02-01' && '2026-02-30' <= '2026-02-28', "in Mar bucket?", '2026-02-30' >= '2026-03-01');

log('\n== A21 (read-only)');
const all = (await req('acc', 'GET', '/api/acc/entries')).json.entries;
for (const id of [164, 165]) { const e = all.find((x) => x.id === id); log(`entry ${id}:`, e && { status: e.status, posted_by: e.posted_by, posted_at: e.posted_at, memo: e.memo, return_note: e.return_note }); }

log('\n== U15');
const pr = (await req('ceo', 'GET', '/api/fin/projects')).json.projects.find((x) => x.id === 13);
r = await req('ceo', 'PATCH', '/api/fin/projects/13/budget', { budget: pr.budget }); log(`ceo PATCH budget (same value ${pr.budget}) -> ${r.status} ${r.text}`);
r = await req('acc', 'PATCH', '/api/fin/projects/13/budget', { budget: pr.budget }); log(`acc member PATCH budget -> ${r.status} ${r.text}`);

log('\n== U10');
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic U10', [L('1232', 100, 0), L('3111', 0, 90)])); log(`unbalanced -> ${r.status} ${r.text}`);
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY skeptic U10 cc', [L('1232', 100, 0), L('4112', 0, 100)])); log(`no cost center -> ${r.status} ${r.text}`);
log("Node fmtDate default locale:", Intl.DateTimeFormat().resolvedOptions().locale, new Date('2026-10-06T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
log("ar-EG-u-nu-latn short date:", new Date('2026-10-06T00:00:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }));

log('\n== U6');
for (const d of ['2026-07-22', '2026-08-05']) { const s = new Date(d + 'T00:00:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'numeric' }); log(d, JSON.stringify(s), [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')).join(' '), '| stripped:', s.replace(/[‎‏]/g, '')); }
const tip = new Date('2026-07-22T00:00:00').toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }); log('tooltip form (finDate default):', JSON.stringify(tip), [...tip].map((c) => c.codePointAt(0).toString(16)).join(' '));

log('\n== cleanup');
for (const id of cleanup) { const d = await req('acclead2', 'DELETE', `/api/acc/entries/${id}`); log(`delete ${id} -> ${d.status}`); }
