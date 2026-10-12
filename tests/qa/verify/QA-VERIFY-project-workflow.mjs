// QA-VERIFY: reproduce A6, A7, U4, U5 against the disposable QA server (127.0.0.1:8099 only).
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
const show = (label, r) => console.log(`${label}: HTTP ${r.status} ${r.text.length > 300 ? r.text.slice(0, 300) + '…' : r.text}`);
const notifs = async (u) => (await req(u, 'GET', '/api/notifications')).json.notifications;

const creds = {
  admin: ['admin@dentflow.local', 'QaAdmin!2026x'],
  dlead: ['design.lead@dentflow.local', 'demo1234'],
  dmem: ['designer@dentflow.local', 'demo1234'],
  slead: ['site.lead@dentflow.local', 'demo1234'],
};
for (const [k, [e, p]] of Object.entries(creds)) { const r = await req(k, 'POST', '/api/login', { email: e, password: p }); console.log('login', k, r.status); }
const me = (await req('dmem', 'GET', '/api/me')).json; console.log('dmem =', me.user.name, 'role', me.user.role, 'dept', me.user.department_id);

const which = process.argv[2] || 'all';
const stamp = Date.now().toString(36);

// ------------------------------------------------------------------ A6
if (which === 'all' || which === 'A6') {
  console.log('\n===== A6: archived project still accepts sign + submissions =====');
  let r = await req('admin', 'POST', '/api/projects', { name: `QA-VERIFY A6 archived ${stamp}`, doctor: 'QA-VERIFY Dr', details: 'a6', department_id: 1, job_type: 'clinic' }); show('admin creates project', r); const pid = r.json.id;
  r = await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: 1 }); show('admin archives project', r);
  let pj = (await req('admin', 'GET', `/api/projects/${pid}`)).json; console.log('project.archived =', pj.project.archived);
  const ws = (await req('dmem', 'GET', '/api/departments/1/workspace')).json; console.log('archived project in design workspace list?', ws.projects.some((x) => x.id === pid));
  const beforeLead = (await notifs('dlead')).length;
  r = await req('dmem', 'POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: NAMES.dmem }); show('member signs ARCHIVED project', r);
  r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-VERIFY A6 work on archived', details: 'should be rejected', signature: SIG, signature_name: NAMES.dmem }); show('member submits on ARCHIVED project', r); const sid = r.json && r.json.id;
  r = await upload('dmem', `/api/upload?kind=paper&project=${pid}&title=QA-VERIFY%20A6%20paper`, 'QA-VERIFY a6.pdf', '%PDF-1.4 a6'); show('member uploads paper to ARCHIVED project', r);
  r = await req('dmem', 'PATCH', `/api/projects/${pid}`, { phase: 'review' }); show('member changes phase of ARCHIVED project', r);
  pj = (await req('admin', 'GET', `/api/projects/${pid}`)).json;
  console.log('archived project now: members =', pj.members.map((m) => m.name), '| submissions =', pj.submissions.map((s) => `${s.id}:${s.name}:${s.status}`), '| papers =', pj.papers.length, '| phase =', pj.project.phase, '| archived =', pj.project.archived);
  const ln = (await notifs('dlead')).slice(0, 6).map((n) => n.title); console.log('design lead latest notifications:', ln);
  if (sid) { r = await req('dlead', 'POST', `/api/submissions/${sid}/verify`, {}); show('lead verifies submission on ARCHIVED project', r); }
}

// ------------------------------------------------------------------ A7
if (which === 'all' || which === 'A7') {
  console.log('\n===== A7: submission with file_id of a paper from another project moves the file =====');
  let r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY A7 project A ${stamp}`, doctor: 'QA-VERIFY Dr A', department_id: 1, job_type: 'clinic' }); const A = r.json.id;
  r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY A7 project B ${stamp}`, doctor: 'QA-VERIFY Dr B', department_id: 1, job_type: 'clinic' }); const B = r.json.id;
  console.log('project A =', A, ' project B =', B);
  r = await upload('dmem', `/api/upload?kind=paper&project=${A}&title=QA-VERIFY%20A7%20permit%20for%20A`, 'QA-VERIFY a7-permit.pdf', '%PDF-1.4 permit A'); show('member uploads paper to A', r); const fid = r.json.id;
  let pa = (await req('dmem', 'GET', `/api/projects/${A}`)).json; console.log('A papers before:', pa.papers.map((f) => `${f.id}:${f.title}`));
  r = await req('dmem', 'POST', `/api/projects/${B}/submissions`, { name: 'QA-VERIFY A7 submission on B', details: 'reusing paper of A', file_id: fid, signature: SIG, signature_name: NAMES.dmem }); show('member submits on B with file_id of A paper', r);
  pa = (await req('dmem', 'GET', `/api/projects/${A}`)).json; const pb = (await req('dmem', 'GET', `/api/projects/${B}`)).json;
  console.log('A papers after :', pa.papers.map((f) => `${f.id}:${f.title}`));
  console.log('B papers after :', pb.papers.map((f) => `${f.id}:${f.title} (project_id=${f.project_id}, kind=${f.kind})`));
  console.log('B submissions  :', pb.submissions.map((s) => `${s.name} file_id=${s.file_id} file_name=${s.file_name}`));
  // cross-department variant: oversight user moves a Design paper into a Site project -> Design loses access
  r = await upload('admin', `/api/upload?kind=paper&project=${A}&title=QA-VERIFY%20A7%20admin%20design%20paper`, 'QA-VERIFY a7-admin.pdf', '%PDF-1.4 admin'); const fid2 = r.json.id; show('admin uploads paper to Design project A', r);
  r = await req('dmem', 'GET', `/api/files/${fid2}/view`); console.log('design member views it before:', r.status);
  r = await req('admin', 'GET', '/api/departments/2/workspace'); const siteProj = r.json.projects[0].id;
  r = await req('admin', 'POST', `/api/projects/${siteProj}/submissions`, { name: 'QA-VERIFY A7 cross-dept', file_id: fid2, signature: SIG, signature_name: NAMES.admin }); show(`admin submits on SITE project ${siteProj} with Design paper file_id`, r);
  r = await req('dmem', 'GET', `/api/files/${fid2}/view`); console.log('design member views it after :', r.status, r.text.slice(0, 80));
  pa = (await req('dmem', 'GET', `/api/projects/${A}`)).json; console.log('A papers after cross-dept move:', pa.papers.map((f) => `${f.id}:${f.title}`));
  // shared document variant: a document shared with ALL departments becomes Site-only
  r = await upload('admin', `/api/upload?kind=document&department=all&title=QA-VERIFY%20A7%20handbook`, 'QA-VERIFY a7-handbook.pdf', '%PDF hb'); const doc = r.json.id;
  r = await req('admin', 'POST', `/api/projects/${siteProj}/submissions`, { name: 'QA-VERIFY A7 doc reuse', file_id: doc, signature: SIG, signature_name: NAMES.admin }); show('admin submits with a shared-with-all document file_id', r);
  r = await req('dmem', 'GET', '/api/documents'); console.log('design member still sees the all-dept document?', r.json.documents.some((d) => d.id === doc));
}

// ------------------------------------------------------------------ U4
if (which === 'all' || which === 'U4') {
  console.log('\n===== U4: Submissions tab counter ignores extra submissions; Delivered with nothing submitted =====');
  let r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY U4 counters ${stamp}`, doctor: 'QA-VERIFY Dr', department_id: 1, job_type: 'clinic' }); const pid = r.json.id;
  let d = (await req('dmem', 'GET', `/api/projects/${pid}`)).json; console.log('design standard tasks:', d.templates.map((t) => t.name));
  const t0 = d.templates[0];
  const ids = [];
  r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { template_id: t0.id, details: 'QA-VERIFY std', signature: SIG, signature_name: NAMES.dmem }); ids.push(r.json.id);
  r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-VERIFY U4 extra 1', signature: SIG, signature_name: NAMES.dmem }); ids.push(r.json.id);
  r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-VERIFY U4 extra 2', signature: SIG, signature_name: NAMES.dmem }); ids.push(r.json.id);
  for (const id of ids) { r = await req('dlead', 'POST', `/api/submissions/${id}/verify`, {}); console.log('lead verifies', id, r.status); }
  d = (await req('dmem', 'GET', `/api/projects/${pid}`)).json;
  // replicate app.js:390-392 (tab counter), 423 (overview), 432-433 (progress line)
  const verifiedT = d.templates.filter((t) => d.submissions.some((s) => s.template_id === t.id && s.status === 'verified')).length;
  const tabCounter = d.templates.length ? `${verifiedT}/${d.templates.length}` : d.submissions.length;
  const pct = Math.round(verifiedT / d.templates.length * 100);
  const overviewVerified = d.submissions.filter((s) => s.status === 'verified').length;
  const row = (await req('dmem', 'GET', '/api/departments/1/workspace')).json.projects.find((x) => x.id === pid);
  console.log(`UI Submissions tab counter = "${tabCounter}", progress line = "${pct}%  ${verifiedT} of ${d.templates.length} verified"`);
  console.log(`UI Overview "Verified" = ${overviewVerified}; card/list "Done" (workspace row.done) = ${row.done}`);
  r = await req('dlead', 'PATCH', `/api/projects/${pid}`, { phase: 'delivered' }); show('lead marks project Delivered with ' + (d.templates.length - verifiedT) + ' standard tasks never submitted', r);
  d = (await req('dmem', 'GET', `/api/projects/${pid}`)).json; console.log('phase now =', d.project.phase);
  r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY U4 empty delivered ${stamp}`, department_id: 1, job_type: 'clinic' }); const p2 = r.json.id;
  r = await req('dlead', 'PATCH', `/api/projects/${p2}`, { phase: 'delivered' }); show('lead marks a project with ZERO submissions Delivered', r);
}

// ------------------------------------------------------------------ U5
if (which === 'all' || which === 'U5') {
  console.log('\n===== U5: who can change phase =====');
  let r = await req('dlead', 'POST', '/api/projects', { name: `QA-VERIFY U5 phase ${stamp}`, department_id: 1, job_type: 'clinic' }); const pid = r.json.id;
  r = await req('dmem', 'PATCH', `/api/projects/${pid}`, { phase: 'in_progress' }); show('design MEMBER sets phase in_progress', r);
  r = await req('dmem', 'PATCH', `/api/projects/${pid}`, { phase: 'delivered' }); show('design MEMBER sets phase delivered', r);
  let d = (await req('dmem', 'GET', `/api/projects/${pid}`)).json; console.log('phase now =', d.project.phase);
  r = await req('dmem', 'PATCH', `/api/projects/${pid}`, { name: 'QA-VERIFY renamed by member' }); show('design MEMBER edits name (control: lead-only)', r);
  r = await req('slead', 'PATCH', `/api/projects/${pid}`, { phase: 'brief' }); show('SITE lead sets phase on design project', r);
  const act = (await req('admin', 'GET', `/api/activity?project=${pid}`)).json; if (act && act.activity) console.log('activity:', act.activity.filter((a) => a.action === 'phase_changed').map((a) => `${a.user_name || a.user_id}: ${a.detail}`));
}
