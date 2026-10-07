import { req, login, jar, PW, save } from './lib.mjs';
let r = await login('admin', 'admin@dentflow.local', 'admin1234');
console.log('admin login (old pw)', r.status, r.text);
if (r.status === 200) {
  const me = await req('admin', 'GET', '/api/me'); console.log('must_change', me.json?.user?.must_change_password);
  const blocked = await req('admin', 'GET', '/api/users'); console.log('users before change', blocked.status, blocked.text);
  if (me.json?.user?.must_change_password) { r = await req('admin', 'POST', '/api/me/password', { next: 'QaAdmin!2026x' }); console.log('pw change', r.status, r.text); }
} else {
  r = await login('admin', 'admin@dentflow.local', 'QaAdmin!2026x'); console.log('admin login new pw', r.status, r.text);
}
const u = await req('admin', 'GET', '/api/users');
console.log(u.status);
const me = await req('admin', 'GET', '/api/me');
console.log(JSON.stringify(me.json.all_departments));
console.log(JSON.stringify(me.json.departments.map(d => ({ id: d.id, name: d.name, projects: d.projects, added: d.added, done: d.done, open_issues: d.open_issues }))));
for (const x of u.json.users) console.log(x.id, x.role, x.department_id, x.active, x.email, x.name);
save('users.json', u.json.users); save('depts.json', me.json.all_departments); save('jar.json', jar);
