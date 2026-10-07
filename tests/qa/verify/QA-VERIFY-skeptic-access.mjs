// QA-VERIFY skeptic pass for A4, A5, A15, A16, A17, U1. 127.0.0.1:8099 only. Cleans up after itself.
import { req, login, upload, show, JPG, loginAll, QA_PW, DEMO_PW, ADMIN_PW, jar } from './QA-VERIFY-access-lib.mjs';

await loginAll({
  admin: ['admin@dentflow.local', ADMIN_PW],
  mkt: ['marketing@dentflow.local', DEMO_PW],
  sales: ['sales@dentflow.local', DEMO_PW],
  rec: ['reception@dentflow.local', DEMO_PW],
  reclead: ['qa-api.reclead@dentflow.local', QA_PW],
  saleslead: ['qa-api.saleslead@dentflow.local', QA_PW],
});
const me = {}; for (const w of Object.keys(jar)) { const r = await req(w, 'GET', '/api/me'); me[w] = r.json && r.json.user; }
console.log('users:', Object.entries(me).map(([k, u]) => `${k}=${u && u.id}/${u && u.role}/dept${u && u.department_id}`).join(' '));
const depts = (await req('admin', 'GET', '/api/me')).json.all_departments;
console.log('depts:', depts.map((d) => `${d.id}:${d.name}[${d.modules.join(',')}]`).join(' | '));
const ov = (await req('admin', 'GET', '/api/overview')).json.projects;
const byDept = {}; for (const p of ov) if (!byDept[p.department_id]) byDept[p.department_id] = p;
const pl = (await req('mkt', 'GET', '/api/mkt/pipeline')).json.projects.map((p) => p.id);
console.log('pipeline ids:', pl.join(','));

// ---- A4 re-check (read-only)
console.log('\n== A4');
for (const did of [5, 6, 7]) {
  const p = byDept[did]; if (!p) { console.log('no project for dept', did); continue; }
  const a = await req('mkt', 'GET', `/api/mkt/projects/${p.id}`), b = await req('mkt', 'GET', `/api/projects/${p.id}`), c = await req('mkt', 'GET', `/api/projects/${p.id}/shots`);
  console.log(`#${p.id} dept${did} inPipeline=${pl.includes(p.id)} mkt/projects=${a.status} projects=${b.status} projects/shots=${c.status} ${c.status === 200 ? JSON.stringify(c.json.project) : ''}`);
}
// own marketing dept project, if any (regression check for proposed fixes)
const mktDept = depts.find((d) => d.modules.includes('marketing'));
console.log('marketing dept', mktDept && mktDept.id, 'has shots module:', mktDept && mktDept.modules.includes('shots'), 'has projects module:', mktDept && mktDept.modules.includes('projects'), 'own project:', byDept[mktDept && mktDept.id] ? byDept[mktDept.id].id : 'none');

// ---- A16 + A4 side: normal UI flow (Sales lead creates a Sales project) -> marketing notified?
console.log('\n== A16 / marketing notification for non-pipeline projects');
let r = await req('saleslead', 'POST', '/api/projects', { name: 'QA-VERIFY skeptic sales project', doctor: 'Dr QA-VERIFY', department_id: 5 });
show('saleslead POST /api/projects dept5 (Sales has projects tool)', r);
const sp = r.json && r.json.id;
if (sp) {
  const n = (await req('mkt', 'GET', '/api/notifications')).json.notifications.filter((x) => x.title.includes('QA-VERIFY skeptic sales project'));
  console.log('marketing notified:', JSON.stringify(n.map((x) => ({ title: x.title, body: x.body, link: x.link }))));
  show(' mkt follows link GET /api/mkt/projects/' + sp, await req('mkt', 'GET', `/api/mkt/projects/${sp}`));
  show(' cleanup archive', await req('admin', 'PATCH', `/api/projects/${sp}`, { archived: true }));
}
r = await req('reclead', 'POST', '/api/projects', { name: 'QA-VERIFY skeptic reception project', department_id: 7 });
show('reclead POST /api/projects dept7 (Reception, no projects tool)', r);
if (r.json && r.json.id) show(' cleanup archive', await req('admin', 'PATCH', `/api/projects/${r.json.id}`, { archived: true }));

// ---- A15
console.log('\n== A15');
for (const dep of ['abc', 'Sales', '5abc']) {
  const t = `QA-VERIFY skeptic A15 ${dep}`;
  r = await upload('admin', `/api/upload?kind=document&department=${encodeURIComponent(dep)}&title=${encodeURIComponent(t)}`, 'QA-VERIFY-A15.pdf', '%PDF-1.4 qa');
  let detail = '';
  if (r.status === 200) { const d = (await req('admin', 'GET', '/api/documents')).json.documents.find((x) => x.id === r.json.id); detail = `department_id=${d.department_id}`;
    const n = (await req('rec', 'GET', '/api/notifications')).json.notifications.find((x) => x.title.includes(t)); detail += ` reception notified=${!!n}`; }
  show(`admin upload document department=${dep}`, r, detail);
  if (r.status === 200) show(' cleanup', await req('admin', 'DELETE', `/api/files/${r.json.id}`));
}

// ---- A5: which active departments lack the Documents tool, and what can a member there reach?
console.log('\n== A5');
const noDocs = depts.filter((d) => !d.modules.includes('documents'));
console.log('active depts without documents:', noDocs.map((d) => `${d.id}:${d.name}`).join(', ') || 'none');

// ---- A17
console.log('\n== A17');
const pipeProj = byDept[1];
const title = 'QA-VERIFY skeptic A17 ' + Date.now();
r = await req('mkt', 'GET', `/api/mkt/projects/${pipeProj.id}`); console.log('dropdown departments offered:', r.json.departments.map((d) => d.name).join(', '));
r = await req('mkt', 'POST', `/api/mkt/projects/${pipeProj.id}/shots`, { title, assigned_department_id: 7, required: true });
show('mkt assigns shot to Reception', r); const shotId = r.json && r.json.id;
const rn = (await req('rec', 'GET', '/api/notifications')).json.notifications.find((n) => n.title.includes(title));
console.log('reception notified:', rn ? rn.link : 'no');
show('rec GET /api/projects/' + pipeProj.id, await req('rec', 'GET', `/api/projects/${pipeProj.id}`));
show('rec GET /api/mkt/my-shots', await req('rec', 'GET', '/api/mkt/my-shots'));
let mid = null;
if (shotId) { r = await upload('rec', `/api/mkt/upload?line=turnkey&shot=${shotId}&title=QA-VERIFY`, 'QA-VERIFY-A17.jpg', JPG); show('rec uploads to shot via API', r); mid = r.json && r.json.id; }
if (mid) show(' cleanup media', await req('mkt', 'DELETE', `/api/mkt/media/${mid}`));
if (shotId) show(' cleanup shot', await req('mkt', 'DELETE', `/api/mkt/shots/${shotId}`));

// ---- U1
console.log('\n== U1');
r = await login('u1', 'sales@dentflow.local', DEMO_PW); console.log('login Set-Cookie:', (r.setCookie || '').replace(/dfsession=[0-9a-f]+/, 'dfsession=<hex>'));
r = await req('u1', 'POST', '/api/logout'); console.log('logout Set-Cookie:', r.setCookie);
