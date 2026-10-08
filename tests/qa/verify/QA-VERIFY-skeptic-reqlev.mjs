// QA-VERIFY skeptic re-check for A12, A13, A14, A18, A19, A22 (127.0.0.1:8099 only, read-mostly).
import { req, login, PW } from '../lib.mjs';
const out = (...a) => console.log(...a);
const creds = {
  admin: ['admin@dentflow.local', 'QaAdmin!2026x'], ceo: ['ceo@dentflow.local', PW], dlead: ['design.lead@dentflow.local', PW],
  slead: ['site.lead@dentflow.local', PW], seng: ['site.engineer@dentflow.local', PW], sales: ['sales@dentflow.local', PW], mkt: ['marketing@dentflow.local', PW],
};
for (const [k, [e, p]] of Object.entries(creds)) { const r = await login(k, e, p); out('login', k, r.status); }
const stamp = 'S' + Date.now().toString(36);
const cnt = async (who, needle) => ((await req(who, 'GET', '/api/notifications')).json?.notifications || []).filter((n) => n.title.includes(needle)).length;

// ---- A12
out('\n== A12');
let r = await req('admin', 'POST', '/api/projects', { name: `QA-VERIFY skeptic A12 ${stamp}`, doctor: 'QA-VERIFY', department_id: 2, job_type: 'clinic' }); const pid = r.json.id; out('project', r.status, pid);
const LN = `QA-VERIFY SL-${stamp}`;
r = await req('admin', 'POST', `/api/projects/${pid}/levels`, { name: LN, start_date: '2026-13-45', end_date: 'abcdefghijklmnop' }); let lid = r.json?.id; out('POST level bad dates', r.status);
if (!lid) lid = (await req('admin', 'POST', `/api/projects/${pid}/levels`, { name: LN })).json.id; // fixed servers refuse bad dates (A12); carry on with a plain level
const lvl = async () => (await req('admin', 'GET', `/api/projects/${pid}`)).json.levels.find((l) => l.id === lid);
out(' stored', JSON.stringify(await lvl()));
const AL = `BEFORE photo still missing — work started on ${LN}`;
for (const v of [25, 'abc', 25, 0, 25]) { r = await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: v }); out(` seng progress=${JSON.stringify(v)} -> ${r.status} now=${(await lvl()).progress} alerts(slead,mkt)=${await cnt('slead', AL)},${await cnt('mkt', AL)}`); }
r = await req('admin', 'PATCH', `/api/levels/${lid}`, { start_date: '2026-12-31', end_date: '2026-01-01' }); out(' admin reversed dates ->', r.status, JSON.stringify((({ start_date, end_date }) => ({ start_date, end_date }))(await lvl())));
// Does a name-only edit keep the existing values (regression guard for the proposed fix)?
r = await req('admin', 'PATCH', `/api/levels/${lid}`, { name: LN + ' renamed' }); out(' admin name-only PATCH ->', r.status, JSON.stringify((({ name, start_date, end_date }) => ({ name, start_date, end_date }))(await lvl())));

// ---- A13
out('\n== A13');
const p10 = (await req('admin', 'GET', '/api/projects/10')).json?.project; out('project 10', p10?.name, p10?.department_id);
out(' dlead GET /api/projects/10 ->', (await req('dlead', 'GET', '/api/projects/10')).status);
const T = `QA-VERIFY skeptic A13 ${stamp}`;
r = await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: T, project_id: 10 }); let rid = r.json?.id; out(' dlead POST req linked to project 10 ->', r.status, rid);
if (!rid) rid = (await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: T + ' plain' })).json.id; // fixed servers refuse it (A13)
out(' dlead POST req project_id=999999 ->', (await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: T + ' probe', project_id: 999999 })).status);
const dws = (await req('dlead', 'GET', '/api/departments/1/workspace')).json?.requests?.find((x) => x.id === rid); out(' design ws project_name:', JSON.stringify(dws?.project_name));
const sp = (await req('sales', 'GET', '/api/projects/10')); out(' sales GET project 10 status', sp.status, 'shows request:', !!sp.json?.requests?.find((x) => x.id === rid));
const reqRow = async () => (await req('slead', 'GET', '/api/departments/2/workspace')).json.requests.find((x) => x.id === rid);
for (const b of [{ status: 'done' }, { status: 'declined', response: 'QA-VERIFY skeptic' }, { status: 'open' }, { status: 'accepted' }]) {
  r = await req('slead', 'PATCH', `/api/requests/${rid}`, b); const x = await reqRow(); out(` slead ${JSON.stringify(b)} -> ${r.status} status=${x.status} resp=${JSON.stringify(x.response)} resolved_by=${x.resolved_by} resolved_at=${x.resolved_at}`);
}
out(' requester notif count:', await cnt('dlead', T));

// ---- A14
out('\n== A14');
r = await req('seng', 'POST', '/api/escalations', { title: `QA-VERIFY skeptic A14 ${stamp}`, escalated_to_department_id: 2, urgency: 3 }); const eid = r.json?.id; out(' seng escalate to own dept ->', r.status);
const ws2 = (await req('slead', 'GET', '/api/departments/2/workspace')).json; const er = ws2.escalations.filter((x) => x.id === eid);
out(' rows in Site workspace for it:', er.length, er[0] && `${er[0].department_name} -> ${er[0].escalated_to_name}`);
out(' slead notif count for it:', await cnt('slead', `QA-VERIFY skeptic A14 ${stamp}`));

// ---- A18
out('\n== A18');
r = await req('mkt', 'POST', '/api/mkt/episodes', { title: `QA-VERIFY skeptic A18 ${stamp}`, record_date: 'garbage-date' }); let epid = r.json?.id; out(' POST garbage ->', r.status);
if (!epid) epid = (await req('mkt', 'POST', '/api/mkt/episodes', { title: `QA-VERIFY skeptic A18 plain ${stamp}` })).json.id; // fixed servers refuse it (A18)
const ep = async () => (await req('mkt', 'GET', '/api/mkt/episodes')).json.episodes.find((e) => e.id === epid);
out(' stored', JSON.stringify((await ep()).record_date));
r = await req('mkt', 'PATCH', `/api/mkt/episodes/${epid}`, { record_date: '2026-02-30' }); out(' PATCH 2026-02-30 ->', r.status, JSON.stringify((await ep()).record_date));

// ---- A19
out('\n== A19');
for (const u of [0, -5, 1, 5, 99]) {
  r = await req('seng', 'POST', '/api/requests', { to_department_id: 1, title: `QA-VERIFY skeptic A19 ${u} ${stamp}`, urgency: u });
  const x = (await req('slead', 'GET', '/api/departments/2/workspace')).json.requests.find((y) => y.id === r.json?.id); out(` req urgency ${u} -> ${r.status} stored ${x?.urgency}`);
}
r = await req('seng', 'POST', '/api/escalations', { title: `QA-VERIFY skeptic A19 problem omitted ${stamp}` });
out(' problem urgency omitted -> stored', (await req('slead', 'GET', '/api/departments/2/workspace')).json.escalations.find((y) => y.id === r.json?.id)?.urgency);

// ---- A22 (read-only: no settings change)
out('\n== A22');
const st = (await req('admin', 'GET', '/api/settings')).json; out(' ceo_overview =', JSON.stringify(st?.settings?.ceo_overview ?? st?.ceo_overview));
r = await req('ceo', 'GET', '/api/activity'); out(' CEO GET /api/activity ->', r.status, r.json?.error || '');
r = await req('ceo', 'GET', '/api/overview'); out(' CEO GET /api/overview ->', r.status, r.json?.error || '');
