// QA-VERIFY reproducer: A12, A13, A14/U12, A18, A19, A22 against http://127.0.0.1:8099 only.
import { req, login, PW } from '../lib.mjs';

const out = (...a) => console.log(...a);
const sh = (r) => `${r.status} ${r.text && r.text.length < 300 ? r.text : (r.text || '').slice(0, 300)}`;

// ---- logins (one cookie per user)
const creds = {
  admin: ['admin@dentflow.local', 'QaAdmin!2026x'],
  ceo: ['ceo@dentflow.local', PW],
  dlead: ['design.lead@dentflow.local', PW],
  slead: ['site.lead@dentflow.local', PW],
  seng: ['site.engineer@dentflow.local', PW],
  sales: ['sales@dentflow.local', PW],
  mkt: ['marketing@dentflow.local', PW],
};
for (const [k, [e, p]] of Object.entries(creds)) {
  const r = await login(k, e, p); out('login', k, r.status);
}
const me = (await req('admin', 'GET', '/api/me')).json;
out('departments+modules:', JSON.stringify(me.all_departments.map((d) => [d.id, d.name, d.modules.join('|')])));

const notifCount = async (who, needle) => {
  const r = await req(who, 'GET', '/api/notifications');
  return (r.json?.notifications || []).filter((n) => n.title.includes(needle)).length;
};
const stamp = Date.now().toString(36);

// ================================================================ A12 levels
out('\n===== A12 levels =====');
let r = await req('admin', 'POST', '/api/projects', { name: `QA-VERIFY A12 site ${stamp}`, doctor: 'QA-VERIFY', department_id: 2, job_type: 'clinic' });
out('create site project', sh(r)); const pid = r.json.id;
const LNAME = `QA-VERIFY L-${stamp}`;
r = await req('admin', 'POST', `/api/projects/${pid}/levels`, { name: LNAME, start_date: 'not-a-date', end_date: '2025-13-99' });
out('POST level with start_date=not-a-date end_date=2025-13-99 ->', sh(r)); let lid = r.json.id;
if (!lid) { lid = (await req('admin', 'POST', `/api/projects/${pid}/levels`, { name: LNAME })).json.id; out('  (refused, so the checks below use a plain level)'); } // fixed servers refuse bad dates (A12)
const lvl = async () => (await req('admin', 'GET', `/api/projects/${pid}`)).json.levels.find((l) => l.id === lid);
out('  stored level:', JSON.stringify((({ progress, start_date, end_date }) => ({ progress, start_date, end_date }))(await lvl())));
r = await req('seng', 'GET', `/api/projects/${pid}/shots`);
const before = (r.json?.shots || []).find((s) => s.level_id === lid && s.stage === 'before');
out('  BEFORE shot for level:', before ? `${before.id} status=${before.status}` : JSON.stringify(r.json).slice(0, 200));
const ALERT = `BEFORE photo still missing — work started on ${LNAME}`;
out('  BEFORE-alert count (site.lead, marketing):', await notifCount('slead', ALERT), await notifCount('mkt', ALERT));

r = await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: 30 });
out('seng PATCH progress=30 ->', sh(r), ' progress now', (await lvl()).progress);
out('  BEFORE-alert count (site.lead, marketing):', await notifCount('slead', ALERT), await notifCount('mkt', ALERT));

r = await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: 'abc' });
out('seng PATCH progress="abc" ->', sh(r), ' progress now', (await lvl()).progress);
for (const v of ['50%', null, '']) {
  await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: 30 });
  r = await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: v });
  out(`seng PATCH progress=${JSON.stringify(v)} (from 30) ->`, sh(r), ' progress now', (await lvl()).progress);
}
const alertsBeforeLast = await notifCount('slead', ALERT);
r = await req('seng', 'PATCH', `/api/levels/${lid}`, { progress: 40 });
out('seng PATCH progress=40 (back up from 0) ->', sh(r), ' progress now', (await lvl()).progress);
out('  BEFORE-alert count (site.lead, marketing) after all round-trips:', await notifCount('slead', ALERT), await notifCount('mkt', ALERT), `(was ${alertsBeforeLast} before last step)`);
const act = await req('admin', 'GET', `/api/activity?project=${pid}`);
out('  activity log progress_updated details:', JSON.stringify((act.json?.activity || []).filter((a) => a.action === 'progress_updated').map((a) => a.detail).reverse()));

for (const body of [{ start_date: 'not-a-date' }, { start_date: '2025-13-99' }, { start_date: '2026-12-31', end_date: '2026-01-01' }, { end_date: 'xx-yy-zz-ww-longer' }]) {
  r = await req('admin', 'PATCH', `/api/levels/${lid}`, body);
  const l = await lvl();
  out(`admin PATCH ${JSON.stringify(body)} ->`, sh(r), ` stored start=${JSON.stringify(l.start_date)} end=${JSON.stringify(l.end_date)}`);
}
// what the UI shows for such values (same expression as app.js:12 fmtDate)
const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
out('  UI fmtDate("not-a-date") =', fmtDate('not-a-date'), '| fmtDate("2025-13-99") =', fmtDate('2025-13-99'), '| fmtDate("xx-yy-zz-w") =', fmtDate('xx-yy-zz-w'));

// ================================================================ A13 requests
out('\n===== A13 requests =====');
const salesProj = (await req('admin', 'GET', '/api/projects/10')).json?.project;
out('project 10:', salesProj && `${salesProj.name} dept=${salesProj.department_id} (${salesProj.department_name})`);
r = await req('dlead', 'GET', '/api/projects/10');
out('design.lead GET /api/projects/10 (sales project) ->', r.status, r.json?.error || '');
r = await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: `QA-VERIFY A13 Design->Site linked to Sales project ${stamp}`, project_id: 10, urgency: 3 });
out('design.lead POST request Design->Site with project_id=10 (Sales) ->', sh(r)); let rid = r.json?.id;
if (!rid) { rid = (await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: `QA-VERIFY A13 plain request ${stamp}`, urgency: 3 })).json.id; out('  (refused, so the checks below use a plain request)'); } // fixed servers refuse it (A13)
r = await req('dlead', 'POST', '/api/requests', { to_department_id: 2, title: 'QA-VERIFY A13 probe', project_id: 999999 });
out('design.lead POST request with project_id=999999 ->', sh(r), '(existence oracle: 404 vs 200)');
r = await req('sales', 'GET', '/api/projects/10');
const inSales = (r.json?.requests || []).find((x) => x.id === rid);
out('sales member GET /api/projects/10 -> request visible in Sales project:', inSales ? `yes: "${inSales.title}" from=${inSales.from_name} to=${inSales.to_name}` : 'no');
r = await req('dlead', 'GET', '/api/departments/1/workspace');
const wsRow = (r.json?.requests || []).find((x) => x.id === rid);
out('design workspace row project_name (Sales project name leaked to Design):', wsRow && JSON.stringify(wsRow.project_name));
r = await req('slead', 'GET', '/api/departments/2/workspace');
const wsRow2 = (r.json?.requests || []).find((x) => x.id === rid);
out('site workspace row project_name (Sales project name leaked to Site):', wsRow2 && JSON.stringify(wsRow2.project_name));

const getReq = async () => (await req('slead', 'GET', '/api/departments/2/workspace')).json.requests.find((x) => x.id === rid);
for (const body of [{ status: 'done' }, { status: 'declined', response: 'QA-VERIFY declining after done' }, { status: 'open' }, { status: 'done' }, { status: 'accepted' }]) {
  r = await req('slead', 'PATCH', `/api/requests/${rid}`, body);
  const x = await getReq();
  out(`site.lead PATCH ${JSON.stringify(body)} ->`, sh(r), ` stored status=${x.status} response=${JSON.stringify(x.response)} resolved_by=${x.resolved_by} resolved_at=${x.resolved_at}`);
}
const reqNotes = (await req('dlead', 'GET', '/api/notifications')).json.notifications.filter((n) => n.title.includes(`QA-VERIFY A13 Design->Site linked to Sales project ${stamp}`)).map((n) => n.title);
out('  notifications the requester (design.lead) got:', JSON.stringify(reqNotes));

// ================================================================ A14/U12 escalation to own dept
out('\n===== A14/U12 escalations =====');
r = await req('seng', 'POST', '/api/escalations', { title: `QA-VERIFY A14 escalated to own dept ${stamp}`, escalated_to_department_id: 2, urgency: 3 });
out('site.engineer (dept 2) POST escalation escalated_to_department_id=2 ->', sh(r)); const eid = r.json?.id;
r = await req('slead', 'GET', '/api/departments/2/workspace');
const er = (r.json?.escalations || []).find((x) => x.id === eid);
out('  stored:', er && `department=${er.department_name} escalated_to=${er.escalated_to_name} (dept_id=${er.department_id}, to=${er.escalated_to_department_id})`);
r = await req('admin', 'POST', '/api/escalations', { department_id: 1, title: `QA-VERIFY A14 admin Design->Design ${stamp}`, escalated_to_department_id: 1 });
out('admin POST escalation department_id=1 escalated_to=1 ->', sh(r));
const sme = (await req('seng', 'GET', '/api/me')).json;
out('site.engineer /api/me all_departments (feeds deptOptions() in the escalate dropdown):', JSON.stringify(sme.all_departments.map((d) => d.id + ':' + d.name)), ' own dept =', sme.user.department_id);

// ================================================================ A18 podcast record_date
out('\n===== A18 episodes =====');
r = await req('mkt', 'POST', '/api/mkt/episodes', { title: `QA-VERIFY A18 ep ${stamp}`, record_date: 'garbage-date' });
out('marketing POST episode record_date="garbage-date" ->', sh(r)); let epid = r.json?.id;
if (!epid) { epid = (await req('mkt', 'POST', '/api/mkt/episodes', { title: `QA-VERIFY A18 plain ep ${stamp}` })).json.id; out('  (refused, so the checks below use a plain episode)'); } // fixed servers refuse it (A18)
const ep = async () => (await req('mkt', 'GET', '/api/mkt/episodes')).json.episodes.find((e) => e.id === epid);
out('  stored record_date =', JSON.stringify((await ep()).record_date), '| UI fmtDate ->', fmtDate((await ep()).record_date));
for (const v of ['2026-02-30', '31/12/2026', '2026-12-01T10:00']) {
  r = await req('mkt', 'PATCH', `/api/mkt/episodes/${epid}`, { record_date: v });
  out(`marketing PATCH record_date=${JSON.stringify(v)} ->`, sh(r), ' stored =', JSON.stringify((await ep()).record_date));
}

// ================================================================ A19 urgency coercion
out('\n===== A19 urgency =====');
for (const u of [0, -5, '0', '', null, undefined, 99, 4.9, 'abc']) {
  const body = { to_department_id: 1, title: `QA-VERIFY A19 urgency ${JSON.stringify(u)} ${stamp}` }; if (u !== undefined) body.urgency = u;
  r = await req('seng', 'POST', '/api/requests', body);
  const x = (await req('slead', 'GET', '/api/departments/2/workspace')).json.requests.find((y) => y.id === r.json?.id);
  out(`request urgency=${u === undefined ? '(omitted)' : JSON.stringify(u)} -> ${r.status} stored urgency=${x && x.urgency}`);
}
for (const u of [0, undefined]) {
  const body = { title: `QA-VERIFY A19 problem urgency ${JSON.stringify(u)} ${stamp}` }; if (u !== undefined) body.urgency = u;
  r = await req('seng', 'POST', '/api/escalations', body);
  const x = (await req('slead', 'GET', '/api/departments/2/workspace')).json.escalations.find((y) => y.id === r.json?.id);
  out(`problem urgency=${u === undefined ? '(omitted)' : JSON.stringify(u)} -> ${r.status} stored urgency=${x && x.urgency} (escalations column DEFAULT is 3)`);
}

// ================================================================ A22 activity feed for CEO
out('\n===== A22 activity feed / CEO =====');
const st = (await req('admin', 'GET', '/api/settings')).json;
const orig = st?.settings?.ceo_overview ?? st?.ceo_overview;
out('ceo_overview setting currently =', JSON.stringify(orig));
const ceoCheck = async (label) => {
  const a = await req('ceo', 'GET', '/api/activity'); const m = (await req('ceo', 'GET', '/api/me')).json;
  out(`  [${label}] CEO GET /api/activity -> ${a.status} ${a.json?.error || ('rows=' + (a.json?.activity || []).length)} | /api/me sees_overview=${m.user.sees_overview}`);
};
if (orig !== '0') { r = await req('admin', 'PATCH', '/api/settings', { ceo_overview: '0' }); out('temporarily set ceo_overview=0 ->', r.status); }
await ceoCheck('ceo_overview=0 (default)');
r = await req('admin', 'PATCH', '/api/settings', { ceo_overview: '1' }); out('set ceo_overview=1 ->', r.status);
await ceoCheck('ceo_overview=1');
r = await req('admin', 'PATCH', '/api/settings', { ceo_overview: orig === '1' ? '1' : '0' }); out('restored ceo_overview to', JSON.stringify(orig === '1' ? '1' : '0'), '->', r.status);
const fin = (await req('admin', 'GET', '/api/settings')).json; out('ceo_overview after restore =', JSON.stringify(fin?.settings?.ceo_overview ?? fin?.ceo_overview));
