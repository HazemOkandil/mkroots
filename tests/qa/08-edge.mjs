import { req, jar, load, save, check, expectStatus, SIG, NAMES, upload, BASE, COOKIE } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const P = load('qa-projects.json'); const W = load('wf.json');
const NASTY = { long: 'QA-API ' + 'x'.repeat(5000), arabic: 'QA-API مشروع عيادة الأسنان — د. أحمد', emoji: 'QA-API 🦷✨👩‍⚕️', html: 'QA-API <script>alert(1)</script><img src=x onerror=alert(2)>', empty: '', spaces: '   ', sqlish: "QA-API '); DROP TABLE users;--", nul: 'QA-API a\u0000b' };

// --- raw / malformed request bodies
const raw = async (who, method, path, rawBody, headers = {}) => req(who, method, path, undefined, { raw: rawBody, headers: { 'content-type': 'application/json', ...headers } });
for (const [m, p] of [['POST', '/api/projects'], ['PATCH', '/api/me'], ['POST', '/api/requests'], ['POST', '/api/escalations'], ['POST', '/api/logs'], ['POST', '/api/notifications/read'], ['POST', '/api/me/password'], ['PATCH', `/api/projects/${W.pid}`], ['POST', '/api/acc/entries'], ['POST', '/api/login']]) {
  const r = await raw(m === 'POST' && p === '/api/logs' ? 'rec' : p.startsWith('/api/acc') ? 'acc' : 'admin', m, p, 'null');
  check(`JSON body "null" on ${m} ${p} -> 4xx`, r.status >= 400 && r.status < 500, `got ${r.status} ${r.text.slice(0, 80)}`);
}
expectStatus('invalid JSON -> 400', await raw('admin', 'POST', '/api/projects', '{bad'), 400);
check('notifications/read ids:5 -> not 500', (await req('dmem', 'POST', '/api/notifications/read', { ids: 5 })).status < 500, '');
check('notifications/read ids:{} -> not 500', (await req('dmem', 'POST', '/api/notifications/read', { ids: {} })).status < 500, '');
let r = await req(null, 'GET', '/api/me', undefined, { headers: { cookie: COOKIE + '=%E0%A4%A' } }); check('malformed cookie -> 401 not 500', r.status === 401, `got ${r.status}`);
r = await req(null, 'GET', '/api/branding', undefined, { headers: { cookie: 'x=%' } }); check('malformed unrelated cookie on public endpoint -> 200', r.status === 200, `got ${r.status}`);
r = await req('dmem', 'POST', `/api/upload?kind=paper&project=${W.pid}`, undefined, { raw: Buffer.from('x'), headers: { 'x-file-name': '%E0%A4%A.pdf' } }); check('malformed x-file-name -> 4xx', r.status >= 400 && r.status < 500, `got ${r.status}`);
r = await req(null, 'GET', '/%E0%A4%A'); check('malformed static path -> 4xx', r.status >= 400 && r.status < 500, `got ${r.status}`);
r = await req('admin', 'POST', '/api/projects', { name: 'QA-API csrf', department_id: 1, job_type: 'clinic' }, { headers: { origin: 'http://evil.example' } }); expectStatus('cross-origin write blocked', r, 403);

// --- invalid ids
for (const id of ['abc', '-1', '0', '1e400', '99999999999999999999', '1.5', '%20']) {
  const a = await req('admin', 'GET', `/api/projects/${id}`); check(`GET /api/projects/${id} -> 404`, a.status === 404, `got ${a.status}`);
}
for (const [m, p, b] of [['POST', '/api/submissions/abc/verify', {}], ['PATCH', '/api/levels/abc', { progress: 1 }], ['PATCH', '/api/requests/999999', { status: 'done' }], ['PATCH', '/api/escalations/x', { status: 'open' }], ['DELETE', '/api/files/0'], ['GET', '/api/files/abc/view'], ['GET', '/api/mkt/media/abc/view'], ['DELETE', '/api/logs/abc'], ['POST', '/api/acc/entries/abc/post'], ['GET', '/api/acc/accounts/abc/ledger'], ['PATCH', '/api/fin/projects/abc/budget', { budget: 1 }], ['GET', '/api/departments/abc/workspace'], ['PATCH', '/api/users/abc', {}], ['DELETE', '/api/sessions/abc']])
  { const a = await req('admin', m, p, b); check(`${m} ${p} -> 404`, a.status === 404, `got ${a.status}`); }

// --- nasty strings in text fields (must store, never 500)
const ids = {};
for (const [k, v] of Object.entries(NASTY)) {
  r = await req('admin', 'POST', '/api/projects', { name: v, doctor: v, details: v, department_id: 5 });
  check(`project name [${k}]`, k === 'empty' || k === 'spaces' ? r.status === 400 : r.status === 200, `got ${r.status}`);
  if (r.status === 200) { ids[k] = r.json.id; const g = (await req('admin', 'GET', `/api/projects/${r.json.id}`)).json.project; if (k === 'long') check('long name truncated to 200, details to 4000', g.name.length === 200 && g.details.length === 4000, `${g.name.length}/${g.details.length}`); if (['arabic', 'emoji', 'html', 'sqlish'].includes(k)) check(`[${k}] stored verbatim`, g.name === v, JSON.stringify(g.name).slice(0, 60)); if (k === 'nul') console.log('   NUL char stored as', JSON.stringify(g.name)); }
}
for (const [k, v] of Object.entries(NASTY)) {
  const res = [
    await req('sales', 'POST', '/api/requests', { to_department_id: 1, title: v, details: v }),
    await req('sales', 'POST', '/api/escalations', { title: v, details: v }),
    await req('rec', 'POST', '/api/logs', { subject: v, contact: v, phone: v, notes: v }),
    await req('mkt', 'POST', `/api/mkt/projects/${W.pid}/shots`, { title: v + k, note: v }),
    await req('mkt', 'POST', '/api/mkt/devices', { name: v, brand: v, model: v, notes: v }),
    await req('mkt', 'POST', '/api/mkt/episodes', { title: v, guest: v, notes: v }),
    await req('acc', 'POST', '/api/acc/entries', { date: '2026-10-01', memo: v, lines: [{ account_id: 16, debit: 1, memo: v }, { account_id: 24, credit: 1, memo: v }] }),
    await req('dlead', 'POST', `/api/submissions/${W.sid2}/return`, { note: v }),
    await req('sales', 'POST', `/api/projects/${P.sales}/submissions`, { name: v, details: v, signature: SIG, signature_name: NAMES.sales }),
    await upload('sales', `/api/upload?kind=paper&project=${P.sales}&title=${encodeURIComponent(v.slice(0, 1500))}`, (v.slice(0, 100) || 'QA-API') + '.pdf', '%PDF'),
  ];
  const codes = res.map((x) => x.status); check(`[${k}] text fields: no 5xx`, codes.every((c) => c < 500), codes.join(','));
}
const tooLongUrl = await upload('sales', `/api/upload?kind=paper&project=${P.sales}&title=${'x'.repeat(70000)}`, 'QA-API big-url.pdf', '%PDF'); check('70KB URL -> clean 4xx', tooLongUrl.status >= 400 && tooLongUrl.status < 500, `got ${tooLongUrl.status}`);

// --- wrong types
r = await req('admin', 'POST', '/api/projects', { name: { a: 1 }, department_id: '5' }); check('object as project name rejected', r.status === 400, `got ${r.status} ${r.text}`); if (r.status === 200) { const g = (await req('admin', 'GET', `/api/projects/${r.json.id}`)).json.project; console.log('   stored name:', g.name); ids.obj = r.json.id; }
r = await req('admin', 'POST', '/api/projects', { name: ['QA-API arr'], department_id: [5] }); console.log('   array name+dept:', r.status, r.text);
r = await req('sales', 'POST', `/api/projects/${P.sales}/submissions`, { name: 'QA-API wt', signature: { x: 1 }, signature_name: NAMES.sales }); expectStatus('signature as object -> 400', r, 400); check('signature as object -> the image message', r.json?.error === 'The signature could not be read. Type your name again.', r.json?.error);
r = await req('smem', 'PATCH', `/api/levels/${W.lv}`, { progress: true }); console.log('   progress:true ->', r.status);
r = await req('acc', 'POST', '/api/acc/entries', { date: '2026-10-01', lines: 'abc' }); expectStatus('lines as string -> 400', r, 400);
r = await req('acc', 'POST', '/api/acc/entries', { date: 20261001, lines: [] }); expectStatus('date as number -> 400', r, 400);
r = await req('acc', 'POST', '/api/acc/entries', { date: '2026-10-01', lines: [{ account_id: 16, debit: '1,000' }, { account_id: 24, credit: '1,000' }] }); expectStatus("amount '1,000' -> 400", r, 400);
r = await req('admin', 'POST', '/api/me/password', { current: 'QaAdmin!2026x', next: ['QaAdmin!2026x'] }); console.log('   password as array ->', r.status, r.text);
if (r.status === 200) { const l = await req('admin', 'POST', '/api/login', { email: 'admin@dentflow.local', password: 'QaAdmin!2026x' }); console.log('   relogin with string after array pw:', l.status); }

// --- numbers
r = await req('sales', 'POST', '/api/escalations', { title: 'QA-API urgency -5', urgency: -5 }); const esN = r.json.id; const ws5 = (await req('sales', 'GET', '/api/departments/5/workspace')).json.escalations.find((e) => e.id === esN); check('urgency -5 clamps to 1', ws5.urgency === 1, `stored ${ws5.urgency}`);
r = await req('sales', 'POST', '/api/escalations', { title: 'QA-API urgency 0', urgency: 0 }); const es0 = (await req('sales', 'GET', '/api/departments/5/workspace')).json.escalations.find((e) => e.id === r.json.id); check('urgency 0 clamps to 1', es0.urgency === 1, `stored ${es0.urgency}`);

// --- notifications counts
let n = (await req('dmem', 'GET', '/api/notifications')).json; const before = n.unread; const firstUnread = n.notifications.find((x) => !x.read);
if (firstUnread) { await req('dmem', 'POST', '/api/notifications/read', { ids: [firstUnread.id] }); n = (await req('dmem', 'GET', '/api/notifications')).json; check('mark one read -> unread -1', n.unread === before - 1, `${before} -> ${n.unread}`); }
const other = (await req('smem', 'GET', '/api/notifications')).json; const ou = other.unread; const oid = other.notifications.find((x) => !x.read);
if (oid) { await req('dmem', 'POST', '/api/notifications/read', { ids: [oid.id] }); check('cannot mark another user\'s notification', (await req('smem', 'GET', '/api/notifications')).json.unread === ou); }
await req('dmem', 'POST', '/api/notifications/read', { all: true }); n = (await req('dmem', 'GET', '/api/notifications')).json; const me = (await req('dmem', 'GET', '/api/me')).json;
// ruling F2 (final review): "all" leaves urgent alerts unread (they go when their item is opened), so only those are left
check('mark all read -> only urgent alerts left and /api/me agrees', n.unread === (n.major_unread ?? 0) && me.unread === n.unread, `${n.unread}/${n.major_unread}/${me.unread}`);

// --- archived projects
expectStatus('CEO archives QA sales project', await req('ceo', 'PATCH', `/api/projects/${P.sales}`, { archived: true }), 200);
expectStatus('lead cannot archive', await req('saleslead', 'PATCH', `/api/projects/${P.sales}`, { archived: true }), 403);
const sws = (await req('sales', 'GET', '/api/departments/5/workspace')).json; check('archived project hidden from workspace', !sws.projects.some((p) => p.id === P.sales));
r = await req('sales', 'GET', `/api/projects/${P.sales}`); console.log('   archived project direct GET by member:', r.status, 'archived flag', r.json && r.json.project.archived);
r = await req('sales', 'POST', `/api/projects/${P.sales}/submissions`, { name: 'QA-API on archived', signature: SIG, signature_name: NAMES.sales }); check('cannot submit work on archived project', r.status >= 400, `got ${r.status}`);
r = await req('sales', 'POST', `/api/projects/${P.sales}/sign`, { signature: SIG, signature_name: NAMES.sales }); check('cannot sign onto archived project', r.status >= 400, `got ${r.status}`);
r = await req('admin', 'PATCH', `/api/projects/${P.sales}`, { archived: false }); expectStatus('restore', r, 200);

// --- deactivated users
let tw = await req('throwaway', 'GET', '/api/me'); expectStatus('throwaway session works', tw, 200);
const qa = load('qa-users.json');
expectStatus('admin deactivates throwaway', await req('admin', 'PATCH', `/api/users/${qa.throwaway.id}`, { active: false }), 200);
expectStatus('deactivated session killed', await req('throwaway', 'GET', '/api/me'), 401);
expectStatus('deactivated cannot log in', await req('throwaway', 'POST', '/api/login', { email: qa.throwaway.email, password: 'QaUser!2026b' }), 401);
const tagDeact = await req('dmem', 'POST', '/api/requests', { to_department_id: 1 === 1 ? 2 : 2, title: 'QA-API tag inactive', tagged_user_id: qa.throwaway.id }); check('cannot tag deactivated user', tagDeact.status === 400, `got ${tagDeact.status}`);
expectStatus('admin cannot deactivate self', await req('admin', 'PATCH', `/api/users/1`, { active: false }), 400);
expectStatus('admin cannot demote self', await req('admin', 'PATCH', `/api/users/1`, { role: 'ceo' }), 400);
expectStatus('non-admin cannot edit users', await req('ceo', 'PATCH', `/api/users/${qa.throwaway.id}`, { active: true }), 403);
expectStatus('dup email (case) -> 400', await req('admin', 'POST', '/api/users', { name: 'QA-API dup', email: 'QA-API.ACCLEAD@dentflow.local', role: 'member', department_id: 1 }), 400);
expectStatus('lead w/o dept -> 400', await req('admin', 'POST', '/api/users', { name: 'QA-API nodept', email: 'qa-api.nodept@dentflow.local', role: 'lead' }), 400);

// --- lockout (QA user only)
for (let i = 0; i < 8; i++) await req(null, 'POST', '/api/login', { email: qa.lockout.email, password: 'wrong-' + i });
r = await req('lockout2', 'POST', '/api/login', { email: qa.lockout.email, password: 'QaUser!2026b' }); expectStatus('locked after 8 failures even with right password', r, 429);
r = await req(null, 'POST', '/api/login', { email: ' ' + qa.lockout.email.toUpperCase() + ' ', password: 'x' }); expectStatus('lockout applies case/space-insensitively', r, 429);
check('admin notified of lockout', (await req('admin', 'GET', '/api/notifications')).json.notifications.some((x) => x.title.includes('Account locked') && x.title.includes('qa-api.lockout')));
const lockedSession = await req('lockout', 'GET', '/api/me'); console.log('   existing session of locked account still valid:', lockedSession.status);

// --- logout
await req('desmem2', 'POST', '/api/logout'); const tok = load('jar.json').desmem2; r = await req(null, 'GET', '/api/me', undefined, { headers: { cookie: COOKIE + '=' + tok } }); expectStatus('old cookie invalid after logout', r, 401);

// --- departments
r = await req('admin', 'POST', '/api/departments', { name: 'QA-API Dept <b>x</b>' }); expectStatus('admin creates dept', r, 200); const qd = r.json.id;
expectStatus('ceo cannot create dept', await req('ceo', 'POST', '/api/departments', { name: 'QA-API no' }), 403);
expectStatus('dup dept -> 400', await req('admin', 'POST', '/api/departments', { name: 'QA-API Dept <b>x</b>' }), 400);
r = await req('admin', 'POST', '/api/departments', { name: 'مشتريات' }); console.log('   Arabic-only dept name:', r.status, r.text); const arD = r.json && r.json.id;
r = await req('admin', 'POST', '/api/departments', { name: 'مبيعات' }); console.log('   second Arabic-only dept name:', r.status, r.text); const arD2 = r.json && r.json.id;
expectStatus('modules [] -> 400', await req('admin', 'PATCH', `/api/departments/${qd}`, { modules: [] }), 400);
expectStatus('modules [bogus] -> 400', await req('admin', 'PATCH', `/api/departments/${qd}`, { modules: ['bogus'] }), 400);
r = await req('admin', 'POST', '/api/projects', { name: 'QA-API in qa dept', department_id: qd, job_type: 'clinic' }); const qdp = r.json.id;
r = await req('admin', 'DELETE', `/api/departments/${qd}`); check('delete dept with project -> hidden', r.status === 200 && r.json.hidden === true, r.text);
expectStatus('cannot create project in hidden dept', await req('admin', 'POST', '/api/projects', { name: 'QA-API x', department_id: qd, job_type: 'clinic' }), 400);
const ovp = (await req('admin', 'GET', '/api/overview')).json.projects; check('hidden dept project not in overview', !ovp.some((p) => p.id === qdp));
for (const id of [arD, arD2].filter(Boolean)) { r = await req('admin', 'DELETE', `/api/departments/${id}`); console.log('   delete empty dept', id, r.status, r.text); }
r = await req('admin', 'DELETE', '/api/projects/' + P.rec); console.log('   DELETE project route:', r.status, r.text);
r = await req('admin', 'DELETE', '/api/users/' + qa.throwaway.id); console.log('   DELETE user route:', r.status, r.text);
r = await req('admin', 'DELETE', '/api/acc/accounts/1'); console.log('   DELETE account route:', r.status, r.text);
// activity limit
r = await req('admin', 'GET', '/api/activity?limit=-1'); console.log('   activity?limit=-1 rows:', r.json.activity.length, ' (limit=500 cap) ; limit=100000 rows:', (await req('admin', 'GET', '/api/activity?limit=100000')).json.activity.length);
r = await upload('admin', `/api/upload?kind=document&department=abc&title=QA-API%20typo%20dept`, 'QA-API typo.pdf', '%PDF'); const dl = (await req('smem', 'GET', '/api/documents')).json.documents.some((d) => d.id === r.json.id); check('document with malformed department=abc is rejected (not shared with everyone)', r.status === 400, `got ${r.status}; visible to Site member: ${dl}`);
save('edge.json', { ids, qd, qdp });
