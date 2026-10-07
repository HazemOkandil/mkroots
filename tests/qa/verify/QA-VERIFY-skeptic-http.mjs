// QA-VERIFY skeptic re-check for HTTP robustness verdicts (A1, A8, A9, A10, A11, A20/U9). Target 127.0.0.1:8099 only.
// Writes nothing except login/logout rows: every probe below fails before any insert.
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
async function req(who, method, path, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (who && jar[who]) headers.cookie = (opts.pre || '') + (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who] + (opts.post || '');
  if (opts.cookie !== undefined) headers.cookie = opts.cookie;
  let payload;
  if (opts.raw !== undefined) payload = opts.raw;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text();
  const sc = res.headers.get('set-cookie'); if (sc && who) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m && m[1]) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text: text.slice(0, 120) };
}
const show = (id, label, r) => console.log(`[${id}] ${label.padEnd(66)} -> ${r.status} ${r.text}`);

console.log('admin login', (await req('admin', 'POST', '/api/login', { email: 'admin@dentflow.local', password: 'QaAdmin!2026x' })).status);
console.log('designer login', (await req('designer', 'POST', '/api/login', { email: 'designer@dentflow.local', password: 'demo1234' })).status);

console.log('\n== A1');
show('A1', 'GET /api/branding cookie lang=%u0627 (legacy escape() of Arabic)', await req(null, 'GET', '/api/branding', undefined, { cookie: 'lang=%u0627' }));
show('A1', 'GET /api/branding cookie name=Jos%E9 (legacy escape() of e-acute)', await req(null, 'GET', '/api/branding', undefined, { cookie: 'name=Jos%E9' }));
show('A1', 'GET /api/branding cookie x=%41 (valid escape, control)', await req(null, 'GET', '/api/branding', undefined, { cookie: 'x=%41' }));
show('A1', 'GET /api/branding cookie x=%7B%22a%22%3A1%7D (valid JSON-encoded, control)', await req(null, 'GET', '/api/branding', undefined, { cookie: 'x=%7B%22a%22%3A1%7D' }));
show('A1', 'GET /api/me admin + "; lang=%u0627"', await req('admin', 'GET', '/api/me', undefined, { post: '; lang=%u0627' }));
show('A1', 'POST /api/login designer creds, cookie x=%', await req(null, 'POST', '/api/login', { email: 'designer@dentflow.local', password: 'demo1234' }, { cookie: 'x=%' }));
show('A1', 'GET /index.html cookie x=% (static, control)', await req(null, 'GET', '/index.html', undefined, { cookie: 'x=%' }));

console.log('\n== A8');
show('A8', 'POST /api/login body=null', await req(null, 'POST', '/api/login', 'null'));
show('A8', 'PATCH /api/me body=null (admin)', await req('admin', 'PATCH', '/api/me', 'null'));
show('A8', 'POST /api/acc/entries body=null (admin)', await req('admin', 'POST', '/api/acc/entries', 'null'));
show('A8', 'POST /api/login body=[] (control)', await req(null, 'POST', '/api/login', '[]'));
show('A8', 'POST /api/login body= (empty, control)', await req(null, 'POST', '/api/login', ''));

console.log('\n== A9');
for (const b of [{ ids: 5 }, { ids: true }, { ids: {} }, { ids: [] }]) show('A9', 'designer POST /api/notifications/read ' + JSON.stringify(b), await req('designer', 'POST', '/api/notifications/read', b));

console.log('\n== A10');
for (const lines of [[null, null], [null, { account_id: 1 }], [5, 6]]) show('A10', 'admin POST /api/acc/entries lines=' + JSON.stringify(lines), await req('admin', 'POST', '/api/acc/entries', { date: '2026-10-06', memo: 'QA-VERIFY skeptic A10', lines }));

console.log('\n== A11');
const tiny = Buffer.from('QA-VERIFY skeptic');
show('A11', 'GET /%', await req(null, 'GET', '/%'));
show('A11', 'GET /50%25 (valid escape, control)', await req(null, 'GET', '/50%25'));
show('A11', 'GET /reports/100%-done (no ext -> index fallback)', await req(null, 'GET', '/reports/100%-done'));
show('A11', 'designer POST /api/mkt/upload podcast name=a.mp3 (control)', await req('designer', 'POST', '/api/mkt/upload?line=podcast&episode=1', undefined, { raw: tiny, headers: { 'x-file-name': 'a.mp3', 'content-type': 'application/octet-stream' } }));
show('A11', 'designer POST /api/mkt/upload podcast name=%E0%A4%A.mp3', await req('designer', 'POST', '/api/mkt/upload?line=podcast&episode=1', undefined, { raw: tiny, headers: { 'x-file-name': '%E0%A4%A.mp3', 'content-type': 'application/octet-stream' } }));
show('A11', 'designer POST /api/upload kind=document name=%E0%A4%A.pdf', await req('designer', 'POST', '/api/upload?kind=document', undefined, { raw: tiny, headers: { 'x-file-name': '%E0%A4%A.pdf', 'content-type': 'application/octet-stream' } }));

console.log('\n== A20/U9 (read-only)');
for (const id of [26, 27, 28, 29]) { const g = await req('admin', 'GET', `/api/projects/${id}`); console.log(`[A20] project ${id}:`, g.status, g.json && g.json.project ? JSON.stringify({ name: g.json.project.name, archived: g.json.project.archived, doctor: g.json.project.doctor }) : g.text); }
const acc = (await req('admin', 'GET', '/api/acc/accounts')).json;
console.log('[U9] active cost centers for archived QA projects:', acc.cost_centers.filter((c) => [26, 27, 28, 29].includes(c.project_id)).map((c) => `${c.id}:${JSON.stringify(c.name)}`).join(' | '));

await req('designer', 'POST', '/api/logout'); await req('admin', 'POST', '/api/logout');
console.log('\nlogged out');
