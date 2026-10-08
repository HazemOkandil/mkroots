// QA-VERIFY: HTTP robustness reproductions (A1, A8, A9, A10, A11, A20/U9). Self-contained; does not write to server-issues.jsonl.
// Target: 127.0.0.1:8099 only.
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
async function req(who, method, path, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (who && jar[who] && !opts.noCookie) headers.cookie = (opts.cookiePrefix || '') + (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who] + (opts.cookieSuffix || '');
  if (opts.cookie !== undefined) headers.cookie = opts.cookie;
  let payload;
  if (opts.raw !== undefined) payload = opts.raw;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = opts.rawJson ? body : JSON.stringify(body); }
  const t0 = performance.now();
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text();
  const ms = Math.round(performance.now() - t0);
  const sc = res.headers.get('set-cookie'); if (sc && who) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m && m[1]) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 160), ms };
}
const line = (id, label, r) => console.log(`[${id}] ${label.padEnd(70)} -> ${r.status} ${r.text}`);

// --- logins
let r = await req('admin', 'POST', '/api/login', { email: 'admin@dentflow.local', password: 'QaAdmin!2026x' }); console.log('admin login', r.status);
r = await req('designer', 'POST', '/api/login', { email: 'designer@dentflow.local', password: 'demo1234' }); console.log('designer login', r.status);
const me = (await req('admin', 'GET', '/api/me')).json;
const depts = me.all_departments; const design = depts.find((d) => d.key === 'design') || depts[0];
console.log('design dept', design.id, design.name);

// ================= A1 malformed cookie
console.log('\n===== A1 malformed Cookie header');
line('A1', 'GET /api/branding  (no cookie, control)', await req(null, 'GET', '/api/branding'));
line('A1', 'GET /api/branding  Cookie: x=%', await req(null, 'GET', '/api/branding', undefined, { cookie: 'x=%' }));
line('A1', 'GET /api/branding  Cookie: dfsession=%E0%A4%A', await req(null, 'GET', '/api/branding', undefined, { cookie: 'dfsession=%E0%A4%A' }));
line('A1', 'POST /api/login (valid admin creds) Cookie: x=%', await req(null, 'POST', '/api/login', { email: 'admin@dentflow.local', password: 'QaAdmin!2026x' }, { cookie: 'x=%' }));
line('A1', 'POST /api/logout Cookie: x=%', await req(null, 'POST', '/api/logout', undefined, { cookie: 'x=%' }));
line('A1', 'GET /api/me  valid admin session (control)', await req('admin', 'GET', '/api/me'));
line('A1', 'GET /api/me  valid admin session + "; other=50%" (stray cookie)', await req('admin', 'GET', '/api/me', undefined, { cookieSuffix: '; other=50%' }));
line('A1', 'GET /api/overview  "theme=a%zz; " + valid session', await req('admin', 'GET', '/api/overview', undefined, { cookiePrefix: 'theme=a%zz; ' }));
line('A1', 'GET /api/nope (unknown endpoint) Cookie: x=%', await req(null, 'GET', '/api/nope', undefined, { cookie: 'x=%' }));
line('A1', 'GET / (static index) Cookie: x=%', await req(null, 'GET', '/', undefined, { cookie: 'x=%' }));
line('A1', 'GET /js/core.js (static) Cookie: x=%', await req(null, 'GET', '/js/core.js', undefined, { cookie: 'x=%' }));

// ================= A8 JSON body literally null
console.log('\n===== A8 JSON body `null`');
const anyProject = (await req('admin', 'GET', '/api/overview')).json.projects[0];
const A8 = [
  [null, 'POST', '/api/login'], ['admin', 'POST', '/api/projects'], ['admin', 'POST', '/api/requests'], ['admin', 'POST', '/api/escalations'],
  ['admin', 'POST', '/api/logs'], ['admin', 'POST', '/api/me/password'], ['admin', 'POST', '/api/notifications/read'], ['admin', 'POST', '/api/acc/entries'],
  ['admin', 'PATCH', '/api/me'], ['admin', 'PATCH', `/api/projects/${anyProject.id}`],
  ['admin', 'PATCH', '/api/branding'], ['admin', 'PATCH', '/api/settings'], ['admin', 'POST', '/api/departments'], ['admin', 'POST', '/api/mkt/devices'],
];
for (const [who, m, p] of A8) {
  const rn = await req(who, m, p, 'null', { rawJson: true });
  line('A8', `${m} ${p}  body=null`, rn);
}
console.log('-- controls (other non-object JSON bodies) on POST /api/login and POST /api/projects');
for (const raw of ['{}', '5', '"str"', 'true', '[]']) {
  line('A8', `POST /api/login body=${raw}`, await req(null, 'POST', '/api/login', raw, { rawJson: true }));
  line('A8', `POST /api/projects body=${raw}`, await req('admin', 'POST', '/api/projects', raw, { rawJson: true }));
}

// ================= A9 notifications/read ids type
console.log('\n===== A9 POST /api/notifications/read');
for (const b of [{ ids: 5 }, { ids: {} }, { ids: true }, { ids: [] }, { ids: '12' }, { ids: null }]) line('A9', `body=${JSON.stringify(b)}`, await req('designer', 'POST', '/api/notifications/read', b));

// ================= A10 acc entries lines with null
console.log('\n===== A10 POST /api/acc/entries');
for (const lines of [[null, null], [null], [undefined, 5], [1, 2], ['a', 'b'], []]) {
  line('A10', `lines=${JSON.stringify(lines)}`, await req('admin', 'POST', '/api/acc/entries', { date: '2026-10-06', memo: 'QA-VERIFY A10', lines }));
}
const draft = ((await req('admin', 'GET', '/api/acc/entries?status=draft')).json.entries || [])[0];
if (draft) line('A10', `PATCH /api/acc/entries/${draft.id} (existing draft) lines=[null,null]`, await req('admin', 'PATCH', `/api/acc/entries/${draft.id}`, { lines: [null, null] }));

// ================= A11 malformed X-File-Name & static path
console.log('\n===== A11 malformed X-File-Name / static path');
const tiny = Buffer.from('QA-VERIFY A11');
line('A11', 'POST /api/upload?kind=document  x-file-name: %E0%A4%A.pdf', await req('admin', 'POST', '/api/upload?kind=document&title=QA-VERIFY%20A11', undefined, { raw: tiny, headers: { 'x-file-name': '%E0%A4%A.pdf', 'content-type': 'application/octet-stream' } }));
line('A11', 'POST /api/branding/logo  x-file-name: %E0%A4%A.png', await req('admin', 'POST', '/api/branding/logo', undefined, { raw: tiny, headers: { 'x-file-name': '%E0%A4%A.png', 'content-type': 'application/octet-stream' } }));
line('A11', 'POST /api/mkt/upload?line=podcast  x-file-name: %E0%A4%A.mp3 (as designer!)', await req('designer', 'POST', '/api/mkt/upload?line=podcast&episode=1', undefined, { raw: tiny, headers: { 'x-file-name': '%E0%A4%A.mp3', 'content-type': 'application/octet-stream' } }));
line('A11', 'POST /api/upload x-file-name: 100%.pdf (raw % in a real-looking name)', await req('admin', 'POST', '/api/upload?kind=document&title=QA-VERIFY%20A11', undefined, { raw: tiny, headers: { 'x-file-name': '100%.pdf', 'content-type': 'application/octet-stream' } }));
line('A11', 'GET /%E0%A4%A  (static, no cookie)', await req(null, 'GET', '/%E0%A4%A'));
line('A11', 'GET /%  (static)', await req(null, 'GET', '/%'));
line('A11', 'GET /%E0%A4%A.js  (static)', await req(null, 'GET', '/%E0%A4%A.js'));
line('A11', 'GET /api/branding (server still alive)', await req(null, 'GET', '/api/branding'));

// ================= A20/U9 non-string fields coerced
console.log('\n===== A20/U9 non-string coercion');
const mk = async (name, doctor) => { const rr = await req('admin', 'POST', '/api/projects', { name, doctor, details: 'QA-VERIFY A20 coercion test', department_id: design.id, job_type: 'clinic' }); return rr; };
const p1 = await mk({ a: 1 }, 'QA-VERIFY A20 object'); line('A20', 'POST /api/projects name={a:1}', p1);
const p2 = await mk(['QA-VERIFY', 'A20 array'], 'QA-VERIFY A20 array'); line('A20', 'POST /api/projects name=["QA-VERIFY","A20 array"]', p2);
const p3 = await mk(12345, 'QA-VERIFY A20 number'); line('A20', 'POST /api/projects name=12345', p3);
const p4 = await mk(true, 'QA-VERIFY A20 bool'); line('A20', 'POST /api/projects name=true', p4);
for (const p of [p1, p2, p3, p4]) if (p.json && p.json.id) { const g = (await req('admin', 'GET', `/api/projects/${p.json.id}`)).json; console.log(`[A20]   project ${p.json.id} stored name=${JSON.stringify(g.project.name)} doctor=${JSON.stringify(g.project.doctor)}`); }
const fin = (await req('admin', 'GET', '/api/fin/projects')).json;
console.log('[A20] /api/fin/projects names containing coerced values:', fin.projects.filter((x) => /QA-VERIFY A20/.test(x.doctor || '')).map((x) => `${x.id}:${JSON.stringify(x.name)}`).join(' | '));
const acc = (await req('admin', 'GET', '/api/acc/accounts')).json;
console.log('[A20] /api/acc/accounts cost_centers (finance dropdown):', acc.cost_centers.filter((c) => /QA-VERIFY A20/.test(c.name)).map((c) => JSON.stringify(c.name)).join(' | '));
const ov = (await req('admin', 'GET', '/api/overview')).json;
console.log('[A20] /api/overview projects:', ov.projects.filter((x) => /QA-VERIFY A20/.test(x.doctor || '')).map((x) => JSON.stringify(x.name)).join(' | '));
// PATCH coercion
if (p3.json && p3.json.id) { line('A20', `PATCH /api/projects/${p3.json.id} name={x:1}`, await req('admin', 'PATCH', `/api/projects/${p3.json.id}`, { name: { x: 1 } }));
  console.log('[A20]   after PATCH name =', JSON.stringify((await req('admin', 'GET', `/api/projects/${p3.json.id}`)).json.project.name)); }
// other str() fields
const rq = await req('admin', 'POST', '/api/logs', { department_id: depts.find((d) => d.key === 'reception')?.id || design.id, subject: { evil: 1 }, contact: ['QA-VERIFY', 'A20'], kind: 'other' });
line('A20', 'POST /api/logs subject={evil:1} contact=[..]', rq);
// archive the QA-VERIFY projects so they do not clutter boards
const ids = [p1, p2, p3, p4].map((p) => p.json && p.json.id).filter(Boolean);
console.log('[A20] created project ids', ids.join(','));
for (const id of ids) await req('admin', 'PATCH', `/api/projects/${id}`, { archived: true });
console.log('[A20] archived', ids.join(','));
if (rq.json && rq.json.id) { await req('admin', 'DELETE', `/api/logs/${rq.json.id}`); console.log('[A20] deleted log', rq.json.id); }

await req('designer', 'POST', '/api/logout'); await req('admin', 'POST', '/api/logout');
