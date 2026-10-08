import { req, jar, load, save } from './lib.mjs';
Object.assign(jar, load('jar.json'));
// create one QA project per department (admin)
let projs = load('qa-projects.json') || {};
const deptKeys = { design: 1, site: 2, inst: 3, mkt: 4, sales: 5, acc: 6, rec: 7 };
for (const [k, d] of Object.entries(deptKeys)) {
  if (projs[k]) continue;
  const r = await req('admin', 'POST', '/api/projects', { name: `QA-API ${k} project`, doctor: 'QA-API Dr. Test', details: 'QA-API', department_id: d, job_type: 'clinic' });
  console.log('create project', k, r.status, r.text); if (r.status === 200) projs[k] = r.json.id;
}
save('qa-projects.json', projs);
const users = ['admin', 'ceo', 'dlead', 'dmem', 'slead', 'smem', 'ilead', 'instmem', 'mktlead', 'mkt', 'saleslead', 'sales', 'acclead', 'acc', 'reclead', 'rec'];
const eps = [];
for (const [k, pid] of Object.entries(projs)) { eps.push(['GET', `/api/projects/${pid}`, `proj:${k}`]); }
for (const [k, d] of Object.entries(deptKeys)) eps.push(['GET', `/api/departments/${d}/workspace`, `ws:${k}`]);
for (const [k, pid] of Object.entries(projs)) eps.push(['GET', `/api/projects/${pid}/shots`, `shots:${k}`]);
for (const [k, pid] of Object.entries(projs)) eps.push(['GET', `/api/mkt/projects/${pid}`, `mktp:${k}`]);
eps.push(['GET', `/api/projects/${projs.design}/finance`, 'fin:design']);
for (const p of ['/api/overview', '/api/activity', '/api/logins', '/api/settings', '/api/users', '/api/documents', '/api/mkt/pipeline', '/api/mkt/my-shots', '/api/mkt/devices', '/api/mkt/episodes',
  '/api/acc/accounts', '/api/acc/entries', '/api/acc/reports/trial-balance', '/api/acc/reports/pnl', '/api/acc/accounts/1/ledger', '/api/fin/overview', '/api/fin/projects']) eps.push(['GET', p, p.replace('/api/', '')]);
const M = {};
for (const u of users) { M[u] = {}; for (const [m, p, label] of eps) { const r = await req(u, m, p); M[u][label] = r.status; } }
save('matrix.json', M);
const labels = eps.map((e) => e[2]);
console.log('endpoint'.padEnd(26) + users.map((u) => u.slice(0, 7).padStart(8)).join(''));
for (const l of labels) console.log(l.padEnd(26) + users.map((u) => String(M[u][l]).padStart(8)).join(''));
