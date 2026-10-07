// QA-VERIFY A5: a department WITHOUT the Documents tool still sees/downloads shared documents via workspace + file routes
import fs from 'node:fs';
import { req, login, upload, show, loginAll, ADMIN_PW } from './QA-VERIFY-access-lib.mjs';
const CRED = new URL('./QA-VERIFY-access-users.json', import.meta.url);
const TMP = 'QaVerifyTmp!2026', PW = 'QaVerify!2026c'; // throwaway QA-only test values
fs.writeFileSync(CRED, JSON.stringify({ note: 'QA-VERIFY throwaway test user on 127.0.0.1:8099 only', email: 'qa-verify.nodocs@dentflow.local', password: PW }, null, 1));
await loginAll({ admin: ['admin@dentflow.local', ADMIN_PW] });
let r = await req('admin', 'POST', '/api/departments', { name: 'QA-VERIFY NoDocs ' + Date.now().toString(36) }); show('create dept', r); const did = r.json.id;
show('set modules [projects,tasks]', await req('admin', 'PATCH', `/api/departments/${did}`, { modules: ['projects', 'tasks'] }));
const dep = (await req('admin', 'GET', '/api/me')).json.all_departments.find((d) => d.id === did); console.log('dept modules now:', dep.modules.join(','));
r = await req('admin', 'POST', '/api/users', { name: 'QA-VERIFY NoDocs Member', email: 'qa-verify.nodocs@dentflow.local', role: 'member', department_id: did, password: TMP });
show('create user', r, r.status === 200 ? '{"id":' + r.json.id + '}' : r.text);
let uid = r.json && r.json.id;
if (!uid) { // already exists from an earlier run: move it into the new department and reset
  const u = (await req('admin', 'GET', '/api/users')).json.users.find((x) => x.email === 'qa-verify.nodocs@dentflow.local'); uid = u.id;
  show('move existing user', await req('admin', 'PATCH', `/api/users/${uid}`, { department_id: did, role: 'member', active: true }));
}
r = await login('nd', 'qa-verify.nodocs@dentflow.local', TMP);
if (r.status === 200) show('change temp pw', await req('nd', 'POST', '/api/me/password', { next: PW }));
else show('login (final pw)', await login('nd', 'qa-verify.nodocs@dentflow.local', PW));
const meNd = (await req('nd', 'GET', '/api/me')).json.user; console.log('nodocs user', meNd.id, 'dept', meNd.department_id);

r = await upload('admin', `/api/upload?kind=document&department=all&title=${encodeURIComponent('QA-VERIFY A5 all-depts doc')}`, 'QA-VERIFY-A5-all.pdf', '%PDF-1.4 qa all'); show('admin uploads doc for ALL', r); const docAll = r.json.id;
r = await upload('admin', `/api/upload?kind=document&department=${did}&title=${encodeURIComponent('QA-VERIFY A5 dept doc')}`, 'QA-VERIFY-A5-dept.pdf', '%PDF-1.4 qa dept'); show('admin uploads doc for the NoDocs dept', r); const docDept = r.json.id;

const list = await req('nd', 'GET', '/api/documents'); show('nodocs GET /api/documents', list);
const ws = await req('nd', 'GET', `/api/departments/${did}/workspace`);
console.log(`nodocs GET /api/departments/${did}/workspace: HTTP ${ws.status} modules=${ws.json.department.modules.join(',')} documents=${JSON.stringify(ws.json.documents.filter((d) => /QA-VERIFY A5/.test(d.title)).map((d) => ({ id: d.id, title: d.title, department_id: d.department_id })))} (total ${ws.json.documents.length})`);
for (const id of [docAll, docDept]) {
  show(`nodocs GET /api/files/${id}/download`, await req('nd', 'GET', `/api/files/${id}/download`, undefined, { binary: true }));
  show(`nodocs GET /api/files/${id}/view`, await req('nd', 'GET', `/api/files/${id}/view`, undefined, { binary: true }));
}
const an = (await req('admin', 'GET', '/api/notifications')).json.notifications.filter((n) => /QA-VERIFY A5/.test(n.title) && /NoDocs Member/.test(n.title));
console.log('admin notified of nodocs access:', JSON.stringify(an.map((n) => n.title)));
const nn = (await req('nd', 'GET', '/api/notifications')).json.notifications.filter((n) => /QA-VERIFY A5/.test(n.title)); console.log('nodocs user was notified of new docs:', JSON.stringify(nn.map((n) => n.title + ' | ' + n.body)));

// cleanup
for (const id of [docAll, docDept]) show('cleanup DELETE file ' + id, await req('admin', 'DELETE', `/api/files/${id}`));
show('cleanup deactivate user', await req('admin', 'PATCH', `/api/users/${uid}`, { active: false }));
show('cleanup remove dept', await req('admin', 'DELETE', `/api/departments/${did}`));
