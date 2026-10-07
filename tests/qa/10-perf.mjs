import { req, jar, load, check, expectStatus } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const drafts = (await req('acc', 'GET', '/api/acc/entries?status=draft')).json.entries;
console.log('leftover QA drafts:', drafts.filter((e) => /QA-API (huge|impossible|float|double)/.test(e.memo)).map((e) => e.id + ':' + e.memo));
expectStatus('acc member cannot edit accounts', await req('acc', 'PATCH', '/api/acc/accounts/1', { name: 'x' }), 403);
const eps = [['admin', '/api/overview'], ['admin', '/api/me'], ['acc', '/api/fin/overview?range=12m'], ['acc', '/api/fin/projects'], ['acc', '/api/acc/entries'], ['acc', '/api/acc/reports/trial-balance'], ['mkt', '/api/mkt/pipeline'], ['dlead', '/api/departments/1/workspace'], ['admin', '/api/activity?limit=500'], ['admin', '/api/logins']];
for (const [u, p] of eps) { const t = []; for (let i = 0; i < 5; i++) t.push((await req(u, 'GET', p)).ms); console.log(p.padEnd(40), 'ms:', t.join(',')); }
// burst: 100 concurrent mixed GETs
const t0 = performance.now(); const rs = await Promise.all(Array.from({ length: 100 }, (_, i) => req(eps[i % eps.length][0], 'GET', eps[i % eps.length][1])));
console.log('burst 100 concurrent:', Math.round(performance.now() - t0), 'ms total; statuses', [...new Set(rs.map((r) => r.status))].join(','), 'max ms', Math.max(...rs.map((r) => r.ms)));
// 10 concurrent logins (scrypt is sync)
const t1 = performance.now(); const ls = await Promise.all(Array.from({ length: 10 }, (_, i) => req('tmp' + i, 'POST', '/api/login', { email: 'qa-api.acclead2@dentflow.local', password: 'QaUser!2026b' })));
console.log('10 concurrent logins:', Math.round(performance.now() - t1), 'ms; max single', Math.max(...ls.map((r) => r.ms)), 'statuses', [...new Set(ls.map((r) => r.status))].join(','));
for (let i = 0; i < 10; i++) await req('tmp' + i, 'POST', '/api/logout');
// 20 MB upload
const big = Buffer.alloc(20 * 1024 * 1024, 7); const t2 = performance.now();
const up = await req('dmem', 'POST', `/api/upload?kind=paper&project=${load('wf.json').pid}&title=QA-API%2020MB`, undefined, { raw: big, headers: { 'x-file-name': 'QA-API-20MB.pdf' } });
console.log('20MB upload', up.status, Math.round(performance.now() - t2), 'ms'); if (up.status === 200) await req('dmem', 'DELETE', `/api/files/${up.json.id}`);
const alive = await req(null, 'GET', '/api/branding'); console.log('server alive:', alive.status, alive.text);
