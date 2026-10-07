// QA-VERIFY reproducer: accounting & finance items A2, A3, A21, U15 (API side). Own cookie jar; 127.0.0.1:8099 only.
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
const out = [];
const log = (...a) => { const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); out.push(s); console.log(s); };
async function req(who, method, path, body) {
  const headers = {}; if (jar[who]) headers.cookie = (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who];
  let payload; if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text(); const sc = res.headers.get('set-cookie'); if (sc) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, text, json };
}
const QA_PW = 'QaUser!2026b', PW = 'demo1234';
for (const [k, e, p] of [['admin', 'admin@dentflow.local', 'QaAdmin!2026x'], ['acc', 'accounting@dentflow.local', PW], ['acclead', 'qa-api.acclead@dentflow.local', QA_PW], ['acclead2', 'qa-api.acclead2@dentflow.local', QA_PW], ['ceo', 'ceo@dentflow.local', PW]]) {
  const r = await req(k, 'POST', '/api/login', { email: e, password: p }); log(`login ${k}: ${r.status}`);
}
const me = await req('ceo', 'GET', '/api/me'); log('ceo role:', me.json && me.json.user && me.json.user.role);
const A = (await req('acc', 'GET', '/api/acc/accounts')).json; const acct = Object.fromEntries(A.accounts.map((a) => [a.number, a.id]));
const today = '2026-10-06';
const L = (n, d, c) => ({ account_id: acct[n], debit: d, credit: c });
const E = (memo, lines, date = today) => ({ date, memo, lines });
const cleanup = [];
const getDraft = async (id) => (await req('acc', 'GET', '/api/acc/entries?status=draft')).json.entries.find((x) => x.id === id);
const getAny = async (id) => (await req('acc', 'GET', '/api/acc/entries')).json.entries.find((x) => x.id === id);

log('\n===== A2: huge amounts');
log('money(1e307) in JS =', Math.round((Number(1e307) || 0) * 100) / 100, '; money(1e306) =', Math.round(1e306 * 100) / 100, '; money(1e308) =', Math.round(1e308 * 100) / 100);
let r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A2 huge 1e307', [L('1232', 1e307, 0), L('3111', 0, 1e307)]));
log(`POST entry debit=credit=1e307 -> ${r.status} ${r.text}`);
if (r.json && r.json.id) { cleanup.push(r.json.id); const raw = await req('acc', 'GET', '/api/acc/entries?status=draft'); const m = raw.text.match(new RegExp(`\\{"id":${r.json.id},[^]*?"total":[^,}]*`)); const e = await getDraft(r.json.id);
  log('  stored draft: total =', e.total, '| line debits =', e.lines.map((l) => l.debit), '| line credits =', e.lines.map((l) => l.credit)); }
// unbalanced but both sides overflow -> still "balances"
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A2 unbalanced 1e307 vs 5e307', [L('1232', 1e307, 0), L('3111', 0, 5e307)]));
log(`POST UNBALANCED debit=1e307 credit=5e307 -> ${r.status} ${r.text}`);
if (r.json && r.json.id) cleanup.push(r.json.id);
// finite per line but sum overflows
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A2 1.5e306 x2', [L('1232', 1.5e306, 0), L('1231', 1.5e306, 0), L('3111', 0, 3e306)]));
log(`POST 1.5e306+1.5e306 vs 3e306 -> ${r.status} ${r.text}`);
if (r.json && r.json.id) { cleanup.push(r.json.id); const e = await getDraft(r.json.id); log('  stored draft total =', e.total, 'lines', e.lines.map((l) => [l.debit, l.credit])); }
// budget
const pid = 13;
const before = (await req('acclead', 'GET', '/api/fin/projects')).json; const p0 = before.projects.find((x) => x.id === pid); log(`project ${pid} budget before = ${p0.budget}; totals.budget before = ${before.totals.budget}`);
r = await req('acclead', 'PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1e308 }); log(`PATCH budget 1e308 -> ${r.status} ${r.text}`);
let after = await req('acclead', 'GET', '/api/fin/projects'); const p1 = after.json.projects.find((x) => x.id === pid);
log(`  board: project budget = ${p1.budget}, used_pct = ${p1.used_pct}, totals.budget = ${after.json.totals.budget}`);
const ov = await req('acclead', 'GET', '/api/fin/overview?range=12w'); const ob = ov.json.budgets.find((x) => x.id === pid); log(`  overview budgets entry: ${JSON.stringify(ob && { budget: ob.budget, used_pct: ob.used_pct })}; status ${ov.status}`);
r = await req('acclead', 'PATCH', `/api/fin/projects/${pid}/budget`, { budget: p0.budget }); log(`restore budget ${p0.budget} -> ${r.status}`);

log('\n===== A3: impossible dates');
for (const d of ['2026-13-45', '2026-02-30', '0000-00-00']) {
  r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A3 date ' + d, [L('1232', 1, 0), L('3111', 0, 1)], d));
  log(`POST date=${d} -> ${r.status} ${r.text}`);
  if (r.json && r.json.id) { cleanup.push(r.json.id); const e = await getDraft(r.json.id); log(`  stored date = ${e.date}; JS new Date(date+'T00:00:00') -> ${String(new Date(e.date + 'T00:00:00'))}`); }
}
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A3 date garbage', [L('1232', 1, 0), L('3111', 0, 1)], '2026-1-5')); log(`POST date=2026-1-5 (control) -> ${r.status} ${r.text}`);

log('\n===== A21: void a DRAFT');
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY A21 draft to void', [L('1232', 2, 0), L('3111', 0, 2)])); const dv = r.json.id; log(`acc creates draft #${r.json.entry_no} id=${dv} -> ${r.status}`);
log('  status before:', (await getAny(dv)).status);
r = await req('acclead', 'POST', `/api/acc/entries/${dv}/void`, { note: 'QA-VERIFY void a draft' }); log(`acclead POST /void on draft -> ${r.status} ${r.text}`);
let ev = await getAny(dv); log(`  status after: ${ev.status}; posted_by=${ev.posted_by}; return_note=${ev.return_note}`);
r = await req('acc', 'DELETE', `/api/acc/entries/${dv}`); log(`  creator tries to delete it now -> ${r.status} ${r.text}`);
r = await req('acc', 'PATCH', `/api/acc/entries/${dv}`, E('x', [L('1232', 2, 0), L('3111', 0, 2)])); log(`  creator tries to edit it now -> ${r.status} ${r.text}`);
// creator-lead voids their own draft (self, no second person)
r = await req('acclead', 'POST', '/api/acc/entries', E('QA-VERIFY A21 lead own draft', [L('1232', 3, 0), L('3111', 0, 3)])); const dv2 = r.json.id;
r = await req('acclead', 'POST', `/api/acc/entries/${dv2}/void`, { note: 'QA-VERIFY own draft' }); log(`acclead voids OWN draft -> ${r.status} ${r.text}`);

log('\n===== U15: CEO powers');
r = await req('ceo', 'GET', '/api/fin/projects'); log(`ceo GET /api/fin/projects -> ${r.status}`);
const b0 = r.json.projects.find((x) => x.id === pid).budget;
r = await req('ceo', 'PATCH', `/api/fin/projects/${pid}/budget`, { budget: 12345 }); log(`ceo PATCH budget 12345 -> ${r.status} ${r.text}`);
log('  board budget now =', (await req('ceo', 'GET', '/api/fin/projects')).json.projects.find((x) => x.id === pid).budget);
r = await req('acclead', 'PATCH', `/api/fin/projects/${pid}/budget`, { budget: b0 }); log(`  restored budget ${b0} -> ${r.status}`);
r = await req('acc', 'PATCH', `/api/fin/projects/${pid}/budget`, { budget: 1 }); log(`control: accounting MEMBER PATCH budget -> ${r.status} ${r.text}`);
// CEO verify & post someone else's draft
r = await req('acc', 'POST', '/api/acc/entries', E('QA-VERIFY U15 ceo posts', [L('1232', 1, 0), L('3111', 0, 1)])); const dc = r.json.id; log(`acc drafts id=${dc} #${r.json.entry_no}`);
r = await req('ceo', 'POST', `/api/acc/entries/${dc}/post`); log(`ceo POST /post on acc member's draft -> ${r.status} ${r.text}`);
ev = await getAny(dc); log(`  status=${ev.status} posted_by_name=${ev.posted_by_name}`);
r = await req('ceo', 'POST', `/api/acc/entries/${dc}/void`, { note: 'QA-VERIFY cleanup U15' }); log(`ceo voids it (cleanup, also proves ceo can void) -> ${r.status} ${r.text}`);
r = await req('ceo', 'POST', '/api/acc/entries', E('QA-VERIFY U15 ceo own draft', [L('1232', 1, 0), L('3111', 0, 1)])); const dco = r.json && r.json.id; log(`ceo creates own draft -> ${r.status}`);
if (dco) { r = await req('ceo', 'POST', `/api/acc/entries/${dco}/post`); log(`ceo posts OWN draft -> ${r.status} ${r.text}`); cleanup.push(dco); }
const logs = await req('admin', 'GET', '/api/logs?limit=20'); log('admin logs status', logs.status);

log('\n===== cleanup');
for (const id of cleanup) { const e = await getAny(id); if (e && e.status === 'draft') { const d = await req('acclead2', 'DELETE', `/api/acc/entries/${id}`); log(`delete draft ${id} -> ${d.status}`); } }
const fin = (await req('acclead', 'GET', '/api/fin/projects')).json.projects.find((x) => x.id === pid); log(`final project ${pid} budget = ${fin.budget}`);
import fs from 'node:fs'; fs.writeFileSync(new URL('./QA-VERIFY-acc-finance.out.txt', import.meta.url), out.join('\n'));
