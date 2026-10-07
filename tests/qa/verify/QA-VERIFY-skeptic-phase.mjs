// QA-VERIFY: does a phase change on a Sales project notify Marketing (non-pipeline leak in normal UI flow)? 127.0.0.1:8099 only.
import { req, show, loginAll, QA_PW, DEMO_PW, ADMIN_PW } from './QA-VERIFY-access-lib.mjs';
await loginAll({ admin: ['admin@dentflow.local', ADMIN_PW], mkt: ['marketing@dentflow.local', DEMO_PW], saleslead: ['qa-api.saleslead@dentflow.local', QA_PW] });
const name = 'QA-VERIFY skeptic phase ' + Date.now();
let r = await req('saleslead', 'POST', '/api/projects', { name, doctor: 'Dr QA-VERIFY', department_id: 5 }); show('create Sales project', r);
const pid = r.json.id;
show('saleslead PATCH phase delivered', await req('saleslead', 'PATCH', `/api/projects/${pid}`, { phase: 'delivered' }));
const n = (await req('mkt', 'GET', '/api/notifications')).json.notifications.filter((x) => x.title.includes(name) || x.body.includes(name));
console.log('marketing notifications:', JSON.stringify(n.map((x) => ({ title: x.title, body: x.body, link: x.link }))));
const s = await req('admin', 'GET', `/api/projects/${pid}/shots`); console.log('shots auto-added on Sales project:', JSON.stringify(s.json.shots.map((x) => ({ id: x.id, title: x.title, dept: x.department_name }))));
for (const sh of s.json.shots) await req('admin', 'DELETE', `/api/mkt/shots/${sh.id}`);
show('cleanup archive', await req('admin', 'PATCH', `/api/projects/${pid}`, { archived: true }));
