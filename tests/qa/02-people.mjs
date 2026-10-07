import { req, login, jar, PW, save, load, check, expectStatus } from './lib.mjs';
// QA test accounts (local throwaway QA DB only). Temporary pw then changed to QA_PW.
export const QA_TMP = 'QaTemp!2026a', QA_PW = 'QaUser!2026b';
await login('admin', 'admin@dentflow.local', 'QaAdmin!2026x');
const set = await req('admin', 'GET', '/api/settings'); console.log('settings', set.status, JSON.stringify(set.json));
const want = [
  ['acclead', 'QA-API Acc Lead', 'qa-api.acclead@dentflow.local', 'lead', 6],
  ['acclead2', 'QA-API Acc Lead2', 'qa-api.acclead2@dentflow.local', 'lead', 6],
  ['mktlead', 'QA-API Mkt Lead', 'qa-api.mktlead@dentflow.local', 'lead', 4],
  ['saleslead', 'QA-API Sales Lead', 'qa-api.saleslead@dentflow.local', 'lead', 5],
  ['reclead', 'QA-API Rec Lead', 'qa-api.reclead@dentflow.local', 'lead', 7],
  ['instmem', 'QA-API Inst Member', 'qa-api.instmem@dentflow.local', 'member', 3],
  ['desmem2', 'QA-API Design Member2', 'qa-api.desmem2@dentflow.local', 'member', 1],
  ['throwaway', 'QA-API Throwaway', 'qa-api.throwaway@dentflow.local', 'member', 1],
  ['lockout', 'QA-API Lockout', 'qa-api.lockout@dentflow.local', 'member', 5],
];
const qaUsers = load('qa-users.json') || {};
for (const [k, name, email, role, did] of want) {
  if (qaUsers[k]) continue;
  const r = await req('admin', 'POST', '/api/users', { name, email, role, department_id: did, password: QA_TMP });
  console.log('create', k, r.status, r.text);
  if (r.status === 200) qaUsers[k] = { id: r.json.id, email };
}
save('qa-users.json', qaUsers);
for (const [k, v] of Object.entries(qaUsers)) {
  let r = await login(k, v.email, QA_TMP);
  if (r.status === 200) {
    const blocked = await req(k, 'GET', '/api/departments/1/workspace');
    if (k === 'acclead') expectStatus('must_change_password blocks other endpoints', blocked, 403);
    r = await req(k, 'POST', '/api/me/password', { next: QA_PW }); console.log('pwchange', k, r.status);
  } else { r = await login(k, v.email, QA_PW); console.log('login', k, r.status); }
}
const demo = { ceo: 'ceo', dlead: 'design.lead', dmem: 'designer', slead: 'site.lead', smem: 'site.engineer', ilead: 'installation', sales: 'sales', mkt: 'marketing', acc: 'accounting', rec: 'reception' };
for (const [k, e] of Object.entries(demo)) { const r = await login(k, e + '@dentflow.local', PW); console.log('login', k, r.status, r.text); }
save('jar.json', jar);
const u = await req('admin', 'GET', '/api/users'); save('users.json', u.json.users);
