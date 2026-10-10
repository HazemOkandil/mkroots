import { req, jar, load, save, check, expectStatus, SIG, NAMES, upload } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const P = load('qa-projects.json'); const W = load('wf.json'); const qa = load('qa-users.json');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
expectStatus('site member cannot change design phase', await req('smem', 'PATCH', `/api/projects/${P.design}`, { phase: 'review' }), 403);
expectStatus('design lead cannot edit site project', await req('dlead', 'PATCH', `/api/projects/${P.site}`, { name: 'QA-API hijack' }), 403);
expectStatus('design member cannot edit project details', await req('dmem', 'PATCH', `/api/projects/${P.design}`, { details: 'QA-API x' }), 403);
expectStatus('design lead edits own project details', await req('dlead', 'PATCH', `/api/projects/${P.design}`, { details: 'QA-API edited' }), 200);
expectStatus('marketing cannot change design phase', await req('mkt', 'PATCH', `/api/projects/${P.design}`, { phase: 'review' }), 403);
expectStatus('site lead cannot return design submission', await req('slead', 'POST', `/api/submissions/${W.sid2}/return`, { note: 'x' }), 403);
expectStatus('design member cannot delete level', await req('dmem', 'DELETE', `/api/levels/${W.lv}`), 403);
expectStatus('site lead cannot delete level', await req('slead', 'DELETE', `/api/levels/${W.lv}`), 403);
expectStatus('design member cannot upload submission file to site project', await upload('dmem', `/api/upload?kind=submission&project=${P.site}`, 'QA-API s.pdf', 'x'), 403);
let r = await upload('smem', `/api/upload?kind=submission&project=${P.site}`, 'QA-API s.pdf', 'x'); const smFile = r.json.id;
expectStatus("cannot attach someone else's file", await req('dmem', 'POST', `/api/projects/${P.design}/submissions`, { name: 'QA-API steal', file_id: smFile, signature: SIG, signature_name: NAMES.dmem }), 400);
// file re-homing: paper on project A attached to a submission on project B
r = await upload('dmem', `/api/upload?kind=paper&project=${P.design}&title=QA-API%20paperA`, 'QA-API paperA.pdf', '%PDF A'); const pa = r.json.id;
r = await req('dmem', 'POST', `/api/projects/${W.pid}/submissions`, { name: 'QA-API reuse paper', file_id: pa, signature: SIG, signature_name: NAMES.dmem }); expectStatus('reuse paper -> 400 (A7)', r, 400);
const papersA = (await req('dmem', 'GET', `/api/projects/${P.design}`)).json.papers.map((f) => f.id); const papersB = (await req('dmem', 'GET', `/api/projects/${W.pid}`)).json.papers.map((f) => f.id);
check('paper stays listed on its original project', papersA.includes(pa), `in A: ${papersA.includes(pa)}, now in B papers: ${papersB.includes(pa)}`);
// leads acting outside their department
expectStatus('installation lead cannot resolve design-only problem', await req('ilead', 'PATCH', `/api/escalations/${(await req('dmem', 'POST', '/api/escalations', { title: 'QA-API design-only' })).json.id}`, { status: 'resolved', resolution: 'x' }), 403);
const rq = (await req('dmem', 'POST', '/api/requests', { to_department_id: 5, title: 'QA-API to sales' })).json.id;
expectStatus('sales member (not tagged) cannot respond', await req('sales', 'PATCH', `/api/requests/${rq}`, { status: 'accepted' }), 403);
expectStatus('sales lead accepts', await req('saleslead', 'PATCH', `/api/requests/${rq}`, { status: 'accepted' }), 200);
expectStatus('lead cannot define submission tasks', await req('dlead', 'POST', '/api/templates', { department_id: 1, name: 'QA-API x' }), 403);
r = await req('reclead', 'POST', '/api/projects', { name: 'QA-API reception project', department_id: 7 }); check('project creation refused for dept without Projects tool (Reception)', r.status === 403 || r.status === 400, `got ${r.status}`);
r = await req('acclead', 'POST', `/api/projects/${P.acc}/levels`, { name: 'QA-API' }); expectStatus('accounting lead cannot add levels', r, 403);
r = await upload('mkt', `/api/mkt/upload?line=turnkey&project=${P.sales}`, 'QA-API onsales.jpg', JPG); check('marketing cannot upload content to a Sales project (outside pipeline)', r.status >= 400, `got ${r.status}`);
r = await upload('mkt', `/api/mkt/upload?line=turnkey&project=${P.acc}`, 'QA-API onacc.jpg', JPG); const accMedia = r.json && r.json.id; console.log('   mkt upload to Accounting project:', r.status);
// double-submit races
const tpl = (await req('dmem', 'GET', '/api/me')).json.templates.find((t) => t.department_id === 1 && t.name === 'Mood Board').id;
const [a, b] = await Promise.all([1, 2].map(() => req('dmem', 'POST', `/api/projects/${W.pid}/submissions`, { template_id: tpl, signature: SIG, signature_name: NAMES.dmem })));
check('double-submit same task: one 200 one 400', [a.status, b.status].sort().join() === '200,400', `${a.status}/${b.status}`);
const [s1, s2] = await Promise.all([1, 2].map(() => req('dmem', 'POST', `/api/projects/${W.pid}/sign`, { signature: SIG, signature_name: NAMES.dmem })));
check('double sign: both ok, one membership', s1.status === 200 && s2.status === 200 && (await req('dmem', 'GET', `/api/projects/${W.pid}`)).json.members.filter((m) => m.user_id === 4).length === 1);
const [x1, x2] = await Promise.all([1, 2].map(() => req('slead', 'PATCH', `/api/requests/${rq}`, { status: 'done', response: 'QA-API' })));
console.log('   parallel request done:', x1.status, x2.status, '(by sales? no: site lead)');
// admin signs a session out
const lg = (await req('admin', 'GET', `/api/logins?user=${qa.instmem.id}`)).json; const sess = lg.sessions.find((s) => s.user_id === qa.instmem.id);
if (sess) { expectStatus('admin signs out a device', await req('admin', 'DELETE', `/api/sessions/${sess.sid}`), 200); expectStatus('that session is dead', await req('instmem', 'GET', '/api/me'), 401); }
expectStatus('CEO cannot see login activity', await req('ceo', 'GET', '/api/logins'), 403);
// CEO activity feed vs README ("Activity feed (coordinator and CEO)")
r = await req('ceo', 'GET', '/api/activity'); console.log('   CEO /api/activity (ceo_overview off):', r.status);
// users list for members exposes emails?
r = await req('dmem', 'GET', '/api/users?department=6'); check('member user lookup has no emails', r.json.users.every((u) => !('email' in u)), Object.keys(r.json.users[0] || {}).join(','));
r = await req('dmem', 'GET', '/api/users?department=1'); check('member lookup hides deactivated users', !r.json.users.some((u) => u.id === qa.throwaway.id));
// workspace exposes global mkt review count to any dept
const wsS = (await req('sales', 'GET', '/api/departments/5/workspace')).json; console.log('   sales workspace mkt_to_review:', wsS.mkt_to_review, ' logs:', wsS.logs.length);
// escalation link to project of other dept via project_id: dept is the project's
r = await req('dmem', 'POST', '/api/escalations', { project_id: P.site, title: 'QA-API cross' }); expectStatus('design member cannot report on site project', r, 403);
save('w9.json', { accMedia });
