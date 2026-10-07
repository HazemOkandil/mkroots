// QA-VERIFY: A4, A15, A16, A17, U1 reproductions against 127.0.0.1:8099
import { req, login, upload, show, JPG, loginAll, QA_PW, DEMO_PW, ADMIN_PW, jar } from './QA-VERIFY-access-lib.mjs';

await loginAll({
  admin: ['admin@dentflow.local', ADMIN_PW],
  mkt: ['marketing@dentflow.local', DEMO_PW],
  mktlead: ['qa-api.mktlead@dentflow.local', QA_PW],
  sales: ['sales@dentflow.local', DEMO_PW],
  acc: ['accounting@dentflow.local', DEMO_PW],
  rec: ['reception@dentflow.local', DEMO_PW],
  reclead: ['qa-api.reclead@dentflow.local', QA_PW],
  dmem: ['designer@dentflow.local', DEMO_PW],
});
const me = {}; for (const w of Object.keys(jar)) { const r = await req(w, 'GET', '/api/me'); me[w] = r.json && r.json.user; }
console.log('users:', Object.entries(me).map(([k, u]) => `${k}=${u && u.id}/${u && u.role}/dept${u && u.department_id}`).join(' '));
const depts = (await req('admin', 'GET', '/api/me')).json.all_departments;
console.log('depts:', depts.map((d) => `${d.id}:${d.name}[${d.modules.join(',')}]`).join(' | '));
const ov = (await req('admin', 'GET', '/api/overview')).json.projects;
const byDept = {}; for (const p of ov) if (!byDept[p.department_id]) byDept[p.department_id] = p;
console.log('one project per dept:', Object.values(byDept).map((p) => `${p.department_id}->#${p.id} "${p.name}"`).join(' | '));

// ======================= A4
console.log('\n===== A4 marketing reach into non-pipeline projects');
const pl = (await req('mkt', 'GET', '/api/mkt/pipeline')).json.projects.map((p) => p.id);
for (const did of [5, 6, 7]) {
  const p = byDept[did]; if (!p) { console.log('no project for dept', did); continue; }
  console.log(`-- project #${p.id} (${p.department_name}), in mkt pipeline: ${pl.includes(p.id)}`);
  show('  mkt GET /api/mkt/projects/' + p.id, await req('mkt', 'GET', `/api/mkt/projects/${p.id}`));
  show('  mkt GET /api/projects/' + p.id, await req('mkt', 'GET', `/api/projects/${p.id}`));
  const s = await req('mkt', 'GET', `/api/projects/${p.id}/shots`);
  show('  mkt GET /api/projects/' + p.id + '/shots', s, JSON.stringify(s.json && s.json.shots && { project: s.json.project, shots: s.json.shots.length, library: s.json.library.length }));
}
const sp = byDept[5];
let r = await upload('mkt', `/api/mkt/upload?line=turnkey&project=${sp.id}&title=QA-VERIFY%20A4%20upload`, 'QA-VERIFY-A4.jpg', JPG);
show(`  mkt POST /api/mkt/upload?line=turnkey&project=${sp.id} (Sales)`, r);
const a4media = r.json && r.json.id;
if (a4media) {
  const s2 = await req('mkt', 'GET', `/api/projects/${sp.id}/shots`); console.log('  library of Sales project now has QA-VERIFY media:', s2.json.library.some((m) => m.id === a4media));
  show('  sales (owning dept) GET /api/mkt/media/' + a4media + '/view', await req('sales', 'GET', `/api/mkt/media/${a4media}/view`, undefined, { binary: true }));
  show('  sales GET /api/projects/' + sp.id + '/shots', await req('sales', 'GET', `/api/projects/${sp.id}/shots`));
  show('  mktlead POST /api/mkt/upload line=turnkey project=' + byDept[6].id + ' (Accounting)', await upload('mktlead', `/api/mkt/upload?line=turnkey&project=${byDept[6].id}&title=QA-VERIFY%20A4b`, 'QA-VERIFY-A4b.jpg', JPG));
}
// cleanup A4 media
{ const all = [];
  for (const did of [5, 6]) { const s = await req('mkt', 'GET', `/api/projects/${byDept[did].id}/shots`); for (const m of (s.json.library || [])) if (/^QA-VERIFY/.test(m.title)) all.push(m.id); }
  for (const id of all) show('  cleanup DELETE media ' + id, await req('mkt', 'DELETE', `/api/mkt/media/${id}`)); }

// ======================= A15
console.log('\n===== A15 document upload with invalid department');
const users = (await req('admin', 'GET', '/api/users')).json.users;
console.log('active users (all @dentflow.local, so no real email):', users.filter((u) => u.active).length, users.filter((u) => u.active && !/@dentflow\.local$/.test(u.email)).map((u) => u.email));
const notifCount = async (who, frag) => (await req(who, 'GET', '/api/notifications')).json.notifications.filter((n) => n.title.includes(frag));
for (const dep of ['abc', '0', '99999', '-3', '1.9', ' ']) {
  const t = `QA-VERIFY A15 dept=${dep.trim() || 'space'}`;
  r = await upload('admin', `/api/upload?kind=document&department=${encodeURIComponent(dep)}&title=${encodeURIComponent(t)}`, 'QA-VERIFY-A15.pdf', '%PDF-1.4 qa');
  let detail = '';
  if (r.status === 200) {
    const docs = (await req('admin', 'GET', '/api/documents')).json.documents; const d = docs.find((x) => x.id === r.json.id);
    detail = `stored department_id=${d.department_id} department_name=${d.department_name}`;
  }
  show(`  admin upload kind=document department=${JSON.stringify(dep)}`, r, `${r.text.slice(0, 120)} ${detail}`);
  if (r.status === 200) {
    for (const w of ['sales', 'rec', 'dmem', 'acc']) { const n = await notifCount(w, `New document: ${t}`); console.log(`     ${w} notified: ${n.length ? JSON.stringify({ title: n[0].title, body: n[0].body }) : 'no'}`); }
    const vis = (await req('rec', 'GET', '/api/documents')).json.documents.some((x) => x.id === r.json.id); console.log('     reception sees it in /api/documents:', vis);
    show('     cleanup DELETE file', await req('admin', 'DELETE', `/api/files/${r.json.id}`));
  }
}

// ======================= A16
console.log('\n===== A16 lead creates project in a department without the Projects tool');
console.log('  Reception modules:', depts.find((d) => d.id === 7).modules.join(','));
r = await req('reclead', 'POST', '/api/projects', { name: 'QA-VERIFY A16 reception project', doctor: 'Dr QA', department_id: 7 });
show('  reclead POST /api/projects {department_id:7}', r);
if (r.status === 200) {
  const pid = r.json.id; const g = await req('reclead', 'GET', `/api/projects/${pid}`);
  show('  reclead GET /api/projects/' + pid, g, JSON.stringify({ modules: g.json.modules, name: g.json.project.name, dept: g.json.project.department_name }));
  const ws = (await req('reclead', 'GET', '/api/departments/7/workspace')).json; console.log('  in reception workspace projects:', ws.projects.some((p) => p.id === pid));
  const mn = (await req('mkt', 'GET', '/api/notifications')).json.notifications.filter((n) => n.title.includes('QA-VERIFY A16')); console.log('  marketing notified about it:', JSON.stringify(mn.map((n) => n.title)));
  console.log('  in marketing pipeline:', (await req('mkt', 'GET', '/api/mkt/pipeline')).json.projects.some((p) => p.id === pid));
  show('  cleanup: admin archives project', await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: true }));
}
show('  reception member POST /api/projects {department_id:7} (control)', await req('rec', 'POST', '/api/projects', { name: 'QA-VERIFY A16 member', department_id: 7 }));

// ======================= A17
console.log('\n===== A17 shot assigned to a department without the Photo requests tool');
const pipeProj = byDept[1]; console.log('  pipeline project', pipeProj.id, pipeProj.name, 'in pipeline:', pl.includes(pipeProj.id));
const title = 'QA-VERIFY A17 shot for reception ' + Date.now();
r = await req('mkt', 'POST', `/api/mkt/projects/${pipeProj.id}/shots`, { title, stage: 'other', kind: 'photo', assigned_department_id: 7, required: true });
show('  mkt POST /api/mkt/projects/' + pipeProj.id + '/shots {assigned_department_id:7}', r);
const shotId = r.json && r.json.id;
const rn = (await req('rec', 'GET', '/api/notifications')).json.notifications.find((n) => n.title.includes(title));
console.log('  reception notified:', rn ? JSON.stringify({ title: rn.title, body: rn.body, link: rn.link }) : 'no');
show('  rec GET /api/mkt/my-shots', await req('rec', 'GET', '/api/mkt/my-shots'));
show('  rec GET /api/projects/' + pipeProj.id + '/shots (the notification link)', await req('rec', 'GET', `/api/projects/${pipeProj.id}/shots`));
if (shotId) show('  rec upload to the shot', await upload('rec', `/api/mkt/upload?line=turnkey&shot=${shotId}`, 'QA-VERIFY-A17.jpg', JPG));
// sales too (assigned to sales)
r = await req('mkt', 'POST', `/api/mkt/projects/${pipeProj.id}/shots`, { title: title + ' sales', assigned_department_id: 5 }); show('  mkt assigns shot to Sales (no shots tool)', r);
const shot2 = r.json && r.json.id; show('  sales GET /api/mkt/my-shots', await req('sales', 'GET', '/api/mkt/my-shots'));
for (const id of [shotId, shot2].filter(Boolean)) show('  cleanup DELETE shot ' + id, await req('mkt', 'DELETE', `/api/mkt/shots/${id}`));

// ======================= U1
console.log('\n===== U1 session cookie attributes');
r = await login('u1', 'sales@dentflow.local', DEMO_PW); console.log('  login Set-Cookie:', r.setCookie.replace(/dfsession=[0-9a-f]+/, 'dfsession=<64 hex>'));
r = await req('u1', 'POST', '/api/logout'); console.log('  logout Set-Cookie:', r.setCookie);
