// QA-VERIFY skeptic pass for Project workflow (A6, A7, U5). 127.0.0.1:8099 only.
const BASE = (process.env.QA_BASE || 'http://127.0.0.1:8099');
const jar = {};
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const NAMES = { admin: 'Coordinator', ceo: 'Chief Executive', dlead: 'Taher (Design lead)', dmem: 'Nour (Designer)', slead: 'Karim (Site lead)', smem: 'Omar (Site engineer)', ilead: 'Mona (Installation lead)', sales: 'Hana (Sales)', mkt: 'Salma (Marketing)', acc: 'Youssef (Accounting)', rec: 'Rania (Reception)' }; // C1 (Task A6): the typed name sent with a signature
async function req(who, method, path, body, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (who && jar[who]) headers.cookie = (process.env.SESSION_COOKIE || 'dfsession') + '=' + jar[who];
  let payload;
  if (opts.raw !== undefined) payload = opts.raw;
  else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
  const text = await res.text();
  const sc = res.headers.get('set-cookie'); if (sc && who) { const m = new RegExp((process.env.SESSION_COOKIE || 'dfsession') + '=([^;]*)').exec(sc); if (m) jar[who] = m[1]; }
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text };
}
const upload = (who, path, filename, content) => req(who, 'POST', path, undefined, { raw: Buffer.from(content), headers: { 'x-file-name': encodeURIComponent(filename), 'content-type': 'application/octet-stream' } });
const show = (label, r) => console.log(`${label}: HTTP ${r.status} ${r.text.length > 200 ? r.text.slice(0, 200) + '…' : r.text}`);
const creds = { admin: ['admin@dentflow.local', 'QaAdmin!2026x'], dlead: ['design.lead@dentflow.local', 'demo1234'], dmem: ['designer@dentflow.local', 'demo1234'] };
for (const [k, [e, p]] of Object.entries(creds)) { const r = await req(k, 'POST', '/api/login', { email: e, password: p }); console.log('login', k, r.status); }
const stamp = Date.now().toString(36);

console.log('\n== A6 skeptic ==');
let r = await req('admin', 'POST', '/api/projects', { name: `QA-VERIFY SK A6 ${stamp}`, department_id: 1, job_type: 'clinic' }); const pid = r.json.id;
r = await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: 1 }); show('archive', r);
r = await req('dmem', 'GET', `/api/projects/${pid}`); console.log('member GET archived project (old link opens drawer):', r.status, 'archived flag in payload =', r.json && r.json.project.archived);
r = await req('dmem', 'POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: NAMES.dmem }); show('member signs archived', r);
r = await req('dmem', 'POST', '/api/escalations', { project_id: pid, department_id: 1, title: 'QA-VERIFY SK A6 problem', urgency: 1 }); show('member reports problem on archived', r);
r = await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: 0 }); show('admin restore via API (no UI)', r);
r = await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: 1 }); show('re-archive', r);

console.log('\n== A7 skeptic ==');
r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY SK A7 A ${stamp}`, department_id: 1, job_type: 'clinic' }); const A = r.json.id;
r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY SK A7 B ${stamp}`, department_id: 1, job_type: 'clinic' }); const B = r.json.id;
r = await upload('dmem', `/api/upload?kind=paper&project=${A}&title=QA-VERIFY%20SK%20paper`, 'QA-VERIFY sk.pdf', '%PDF-1.4 sk'); const paper = r.json.id;
r = await req('dmem', 'DELETE', `/api/files/${paper}`); show('member deletes OWN paper outright (already allowed)', r);
// verified-evidence file moved to another project: does that bypass the delete guard or hide evidence?
r = await upload('dmem', `/api/upload?kind=submission&project=${A}`, 'QA-VERIFY sk-ev.pdf', '%PDF-1.4 ev'); const ev = r.json.id;
r = await req('dmem', 'POST', `/api/projects/${A}/submissions`, { name: 'QA-VERIFY SK evidence', file_id: ev, signature: SIG, signature_name: NAMES.dmem }); const sA = r.json.id;
r = await req('dlead', 'POST', `/api/submissions/${sA}/verify`, {}); show('lead verifies', r);
r = await req('dmem', 'DELETE', `/api/files/${ev}`); show('member delete verified evidence (guard)', r);
r = await req('dmem', 'POST', `/api/projects/${B}/submissions`, { name: 'QA-VERIFY SK reuse evidence on B', file_id: ev, signature: SIG, signature_name: NAMES.dmem }); show('member re-attaches verified evidence to B', r);
const pa = (await req('dmem', 'GET', `/api/projects/${A}`)).json; console.log('A submission still links file:', pa.submissions.map((s) => `${s.id}:${s.file_id}:${s.file_name}`));
r = await req('dmem', 'GET', `/api/files/${ev}/view`); console.log('evidence still viewable by dept:', r.status);
r = await req('dmem', 'DELETE', `/api/files/${ev}`); show('member delete evidence after move (guard still holds?)', r);

console.log('\n== U5 skeptic ==');
r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY SK U5 ${stamp}`, department_id: 1, job_type: 'clinic' }); const p5 = r.json.id;
r = await req('dmem', 'PATCH', `/api/projects/${p5}`, { phase: 'delivered' }); show('member -> delivered', r);
r = await req('dmem', 'PATCH', `/api/projects/${p5}`, { phase: 'brief' }); show('member -> back to brief (reversible?)', r);
const pj = (await req('admin', 'GET', `/api/projects/${p5}`)).json; console.log('phase now', pj.project.phase);
