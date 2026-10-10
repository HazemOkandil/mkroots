import { req, jar, load, save, check, expectStatus, SIG, NAMES, upload } from './lib.mjs';
Object.assign(jar, load('jar.json'));
const P = load('qa-projects.json');
const notifs = async (u) => (await req(u, 'GET', '/api/notifications')).json;
const lastN = async (u, n = 5) => (await notifs(u)).notifications.slice(0, n).map((x) => x.title);
const has = async (u, frag) => (await notifs(u)).notifications.some((x) => x.title.includes(frag));

// ---- project creation rights
let r = await req('dlead', 'POST', '/api/projects', { name: 'QA-API Design WF', doctor: 'QA-API Dr', details: 'wf', department_id: 1, job_type: 'clinic' });
expectStatus('design lead creates project in own dept', r, 200); const pid = r.json.id;
expectStatus('design lead cannot create in Site', await req('dlead', 'POST', '/api/projects', { name: 'QA-API x', department_id: 2, job_type: 'clinic' }), 403);
expectStatus('design member cannot create project', await req('dmem', 'POST', '/api/projects', { name: 'QA-API x', department_id: 1, job_type: 'clinic' }), 403);
expectStatus('CEO creates project in Sales', await req('ceo', 'POST', '/api/projects', { name: 'QA-API CEO sales', department_id: 5 }), 200);
check('design member notified of new project', await has('dmem', 'QA-API Design WF'));
check('marketing notified of new design project', await has('mkt', 'QA-API Design WF'));

// ---- sign on
expectStatus('sign with garbage signature -> 400', await req('dmem', 'POST', `/api/projects/${pid}/sign`, { signature: 'hello', signature_name: NAMES.dmem }), 400);
expectStatus('sign with svg data url -> 400', await req('dmem', 'POST', `/api/projects/${pid}/sign`, { signature: 'data:image/svg+xml;base64,PHN2Zz4=', signature_name: NAMES.dmem }), 400);
expectStatus('design member signs', await req('dmem', 'POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: NAMES.dmem }), 200);
expectStatus('site member cannot sign design project', await req('smem', 'POST', `/api/projects/${pid}/sign`, { signature: SIG, signature_name: NAMES.smem }), 403);
check('design lead notified of signature', await has('dlead', 'signed onto QA-API Design WF'));
check('admin notified of signature', await has('admin', 'signed onto QA-API Design WF'));

// ---- submission with file
const me = (await req('dmem', 'GET', '/api/me')).json; const tpl = Object.fromEntries(me.templates.filter((t) => t.department_id === 1).map((t) => [t.name, t.id]));
r = await upload('dmem', `/api/upload?kind=submission&project=${pid}`, 'QA-API model.pdf', '%PDF-1.4 qa');
expectStatus('upload submission file', r, 200); const fid = r.json.id;
expectStatus('submit w/o signature -> 400', await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { template_id: tpl['3D Model'], details: 'x', file_id: fid }), 400);
r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { template_id: tpl['3D Model'], details: 'QA-API v1', file_id: fid, signature: SIG, signature_name: NAMES.dmem });
expectStatus('submit 3D model with file+signature', r, 200); const sid1 = r.json.id;
expectStatus('duplicate submit same task -> 400', await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { template_id: tpl['3D Model'], signature: SIG, signature_name: NAMES.dmem }), 400);
check('design lead notified of submission', await has('dlead', '3D Model submitted on QA-API Design WF'));
expectStatus('member cannot verify', await req('dmem', 'POST', `/api/submissions/${sid1}/verify`, {}), 403);
expectStatus('site lead cannot verify design work', await req('slead', 'POST', `/api/submissions/${sid1}/verify`, {}), 403);
expectStatus('return without note -> 400', await req('dlead', 'POST', `/api/submissions/${sid1}/return`, {}), 400);
expectStatus('lead returns with note', await req('dlead', 'POST', `/api/submissions/${sid1}/return`, { note: 'QA-API fix the chairs' }), 200);
check('member notified of return', await has('dmem', '3D Model returned on QA-API Design WF'));
expectStatus('verify a returned submission -> 409', await req('dlead', 'POST', `/api/submissions/${sid1}/verify`, {}), 409);
r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { template_id: tpl['3D Model'], details: 'QA-API v2', file_id: fid, signature: SIG, signature_name: NAMES.dmem });
expectStatus('resubmit after return', r, 200); const sid2 = r.json.id;
expectStatus('lead verifies resubmission', await req('dlead', 'POST', `/api/submissions/${sid2}/verify`, { note: 'ok' }), 200);
expectStatus('double verify -> 409', await req('dlead', 'POST', `/api/submissions/${sid2}/verify`, {}), 409);
check('member notified of verification', await has('dmem', '3D Model verified on QA-API Design WF'));
// self-verify by lead / admin
r = await req('dlead', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-API lead own', signature: SIG, signature_name: NAMES.dlead }); const sidL = r.json.id;
expectStatus('lead cannot verify own submission', await req('dlead', 'POST', `/api/submissions/${sidL}/verify`, {}), 403);
r = await req('admin', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-API admin own', signature: SIG, signature_name: NAMES.admin }); const sidA = r.json.id;
expectStatus('admin cannot verify own submission', await req('admin', 'POST', `/api/submissions/${sidA}/verify`, {}), 403);
expectStatus('CEO verifies admin submission', await req('ceo', 'POST', `/api/submissions/${sidA}/verify`, {}), 200);
// race: verify twice in parallel on lead's own (by ceo)
const [v1, v2] = await Promise.all([req('ceo', 'POST', `/api/submissions/${sidL}/verify`, {}), req('admin', 'POST', `/api/submissions/${sidL}/verify`, {})]);
check('parallel double-verify: exactly one 200', [v1.status, v2.status].filter((s) => s === 200).length === 1, `${v1.status}/${v2.status}`);
// file access
expectStatus('member downloads own submission file', await req('dmem', 'GET', `/api/files/${fid}/download`, undefined, { binary: true }), 200);
expectStatus('site member cannot download design file', await req('smem', 'GET', `/api/files/${fid}/download`, undefined, { binary: true }), 403);
expectStatus('marketing cannot download design submission file', await req('mkt', 'GET', `/api/files/${fid}/view`, undefined, { binary: true }), 403);
expectStatus('member cannot delete file evidence of verified submission', await req('dmem', 'DELETE', `/api/files/${fid}`), 409);
// counts
const pj = (await req('admin', 'GET', `/api/projects/${pid}`)).json;
const ws = (await req('dlead', 'GET', `/api/departments/1/workspace`)).json; const row = ws.projects.find((x) => x.id === pid);
check('workspace counts: added 0, done 3, returned 1', row.added === 0 && row.done === 3 && row.returned === 1, JSON.stringify({ added: row.added, done: row.done, returned: row.returned, members: row.members }));
const ov = (await req('admin', 'GET', '/api/overview')).json; const orow = ov.projects.find((x) => x.id === pid);
check('overview row matches workspace', orow && orow.done === row.done && orow.added === row.added, JSON.stringify(orow && { added: orow.added, done: orow.done }));
// submission delete rules
r = await req('dmem', 'POST', `/api/projects/${pid}/submissions`, { name: 'QA-API to delete', signature: SIG, signature_name: NAMES.dmem }); const sidD = r.json.id;
expectStatus('other member cannot delete my submission', await req('desmem2', 'DELETE', `/api/submissions/${sidD}`), 403);
expectStatus('member deletes own pending submission', await req('dmem', 'DELETE', `/api/submissions/${sidD}`), 200);
expectStatus('member cannot delete verified submission', await req('dmem', 'DELETE', `/api/submissions/${sid2}`), 403);

// ---- papers
r = await upload('dmem', `/api/upload?kind=paper&project=${pid}&title=QA-API%20permit`, 'QA-API permit.pdf', '%PDF-1.4 permit');
expectStatus('member uploads paper', r, 200); const paper = r.json.id;
check('lead notified of paper', await has('dlead', 'uploaded QA-API permit'));
expectStatus('paper to other dept project -> 403', await upload('dmem', `/api/upload?kind=paper&project=${P.site}`, 'QA-API x.pdf', 'x'), 403);
expectStatus('reception paper w/o project (dept)', await upload('rec', `/api/upload?kind=paper&department=7`, 'QA-API rec.pdf', 'x'), 200);
expectStatus('marketing paper (no papers module) -> 403', await upload('mkt', `/api/upload?kind=paper&department=4`, 'QA-API m.pdf', 'x'), 403);
expectStatus('empty file -> 400', await upload('dmem', `/api/upload?kind=paper&project=${pid}`, 'QA-API empty.pdf', ''), 400);
expectStatus('lead views paper', await req('dlead', 'GET', `/api/files/${paper}/view`, undefined, { binary: true }), 200);
const vh = await req('dlead', 'GET', `/api/files/${paper}/view`, undefined, { binary: true }); check('pdf inline', /inline/.test(vh.headers.get('content-disposition')), vh.headers.get('content-disposition'));
check('admin notified of file view', await has('admin', 'opened QA-API permit'));
expectStatus('sales cannot view paper', await req('sales', 'GET', `/api/files/${paper}/view`, undefined, { binary: true }), 403);
r = await upload('dmem', `/api/upload?kind=paper&project=${pid}`, 'QA-API evil.html', '<script>alert(1)</script>'); const evil = r.json.id;
const eh = await req('dmem', 'GET', `/api/files/${evil}/view`, undefined, { binary: true }); check('html served as attachment + sandbox', /attachment/.test(eh.headers.get('content-disposition')) && /sandbox/.test(eh.headers.get('content-security-policy') || ''), eh.headers.get('content-type'));
expectStatus('other member cannot delete my paper', await req('desmem2', 'DELETE', `/api/files/${paper}`), 403);
expectStatus('lead cannot delete member paper', await req('dlead', 'DELETE', `/api/files/${paper}`), 403);
expectStatus('member deletes own paper', await req('dmem', 'DELETE', `/api/files/${evil}`), 200);
expectStatus('deleted file -> 404', await req('dmem', 'GET', `/api/files/${evil}/view`), 404);

// ---- levels
const sp = P.site;
expectStatus('site lead cannot add level', await req('slead', 'POST', `/api/projects/${sp}/levels`, { name: 'QA-API L' }), 403);
r = await req('admin', 'POST', `/api/projects/${sp}/levels`, { name: 'QA-API Demolition', start_date: '2026-01-01', end_date: '2026-02-01' }); expectStatus('admin adds level', r, 200); const lv = r.json.id;
r = await req('ceo', 'POST', `/api/projects/${sp}/levels`, { name: 'QA-API Bad dates', start_date: 'not-a-date', end_date: '2025-13-99' }); check('level with invalid dates is rejected', r.status === 400, `got ${r.status}`); const lvBad = r.json && r.json.id;
r = await req('ceo', 'POST', `/api/projects/${sp}/levels`, { name: 'QA-API End before start', start_date: '2026-05-01', end_date: '2026-01-01' }); check('level with end before start is rejected', r.status === 400, `got ${r.status}`);
check('site member notified of level', await has('smem', 'New level on QA-API site project'));
check('marketing notified of level shots', await has('mkt', 'Level added: QA-API Demolition'));
expectStatus('site member sets progress 40', await req('smem', 'PATCH', `/api/levels/${lv}`, { progress: 40 }), 200);
check('BEFORE-photo-missing alert to marketing', await has('mkt', 'BEFORE photo still missing'));
expectStatus('design member cannot update site level', await req('dmem', 'PATCH', `/api/levels/${lv}`, { progress: 10 }), 403);
expectStatus('site member cannot rename level', await req('smem', 'PATCH', `/api/levels/${lv}`, { name: 'QA-API x' }), 403);
await req('smem', 'PATCH', `/api/levels/${lv}`, { progress: 150 }); let L = (await req('smem', 'GET', `/api/projects/${sp}`)).json.levels.find((x) => x.id === lv);
check('progress clamps to 100', L.progress === 100, String(L.progress));
check('AFTER-photo-due alert goes to Marketing and the site lead (not the member who finished the level)', (await has('mkt', 'AFTER photo due')) && (await has('slead', 'AFTER photo due')) && !(await has('smem', 'AFTER photo due')));
await req('smem', 'PATCH', `/api/levels/${lv}`, { progress: 'abc' }); L = (await req('smem', 'GET', `/api/projects/${sp}`)).json.levels.find((x) => x.id === lv);
check('non-numeric progress is rejected (not reset to 0)', L.progress === 100, `progress now ${L.progress}`);
await req('smem', 'PATCH', `/api/levels/${lv}`, { progress: 55 });
const sws = (await req('slead', 'GET', `/api/departments/2/workspace`)).json.projects.find((x) => x.id === sp); console.log('   site project avg progress', sws.progress);
r = await req('admin', 'POST', `/api/projects/${P.design}/levels`, { name: 'QA-API level on design' }); console.log('   admin adds level to Design project (no levels tool):', r.status);
if (r.status === 200) { expectStatus('design member progress on level in dept without levels tool', await req('dmem', 'PATCH', `/api/levels/${r.json.id}`, { progress: 10 }), 403); }

// ---- requests
const users = load('users.json'); const uid = (e) => users.find((x) => x.email === e).id;
expectStatus('tag person outside target dept -> 400', await req('dmem', 'POST', '/api/requests', { to_department_id: 2, title: 'QA-API req', tagged_user_id: uid('designer@dentflow.local') }), 400);
expectStatus('request to own dept -> 400', await req('dmem', 'POST', '/api/requests', { to_department_id: 1, title: 'QA-API req' }), 400);
r = await req('dmem', 'POST', '/api/requests', { to_department_id: 2, title: 'QA-API need survey', details: 'pls', tagged_user_id: uid('site.engineer@dentflow.local'), urgency: 9, project_id: pid });
expectStatus('design member sends request to Site tagging engineer', r, 200); const rq = r.json.id;
check('site lead notified', await has('slead', 'Request from Design: QA-API need survey'));
check('tagged engineer notified', await has('smem', 'Request from Design: QA-API need survey'));
check('installation lead NOT notified', !(await has('ilead', 'QA-API need survey')));
const wsReq = (await req('slead', 'GET', '/api/departments/2/workspace')).json.requests.find((x) => x.id === rq); check('urgency clamped to 5', wsReq.urgency === 5, String(wsReq.urgency));
expectStatus('installation lead cannot respond', await req('ilead', 'PATCH', `/api/requests/${rq}`, { status: 'accepted' }), 403);
expectStatus('requester (member) cannot accept own request', await req('dmem', 'PATCH', `/api/requests/${rq}`, { status: 'accepted' }), 403);
expectStatus('tagged engineer accepts', await req('smem', 'PATCH', `/api/requests/${rq}`, { status: 'accepted', response: 'on it' }), 200);
check('requester notified of accept', await has('dmem', 'Request accepted: QA-API need survey'));
check('requester dept lead notified', await has('dlead', 'Request accepted: QA-API need survey'));
expectStatus('decline without reason -> 400', await req('slead', 'PATCH', `/api/requests/${rq}`, { status: 'declined' }), 400);
expectStatus('site lead marks done', await req('slead', 'PATCH', `/api/requests/${rq}`, { status: 'done', response: 'QA-API done' }), 200);
r = await req('slead', 'PATCH', `/api/requests/${rq}`, { status: 'declined', response: 'changed mind' }); check('a done request cannot be declined afterwards', r.status >= 400, `got ${r.status}`);
r = await req('sales', 'POST', '/api/requests', { to_department_id: 6, title: 'QA-API invoice please', project_id: P.acc }); console.log('   sales request linked to an Accounting project it cannot open:', r.status);
r = await req('dmem', 'POST', '/api/requests', { to_department_id: 2, title: 'QA-API req link sales proj', project_id: P.sales }); check('request cannot link a project of an uninvolved department', r.status >= 400, `got ${r.status}`);
r = await req('dmem', 'POST', '/api/requests', { to_department_id: 99999, title: 'QA-API bad' }); expectStatus('request to unknown dept -> 400', r, 400);
r = await req('mkt', 'POST', '/api/requests', { to_department_id: 1, title: 'QA-API mkt->design' }); expectStatus('marketing member sends request', r, 200);
r = await req('rec', 'POST', '/api/requests', { to_department_id: 5, title: 'QA-API rec->sales' }); expectStatus('reception sends request', r, 200);

// ---- problems
r = await req('smem', 'POST', '/api/escalations', { project_id: sp, title: 'QA-API compressor late', urgency: 4, escalated_to_department_id: 3 }); expectStatus('site member reports problem escalated to Installation', r, 200); const esc = r.json.id;
check('installation lead notified', await has('ilead', 'QA-API compressor late'));
check('site lead notified', await has('slead', 'QA-API compressor late'));
expectStatus('installation member cannot resolve', await req('instmem', 'PATCH', `/api/escalations/${esc}`, { status: 'resolved', resolution: 'x' }), 403);
expectStatus('design lead cannot resolve', await req('dlead', 'PATCH', `/api/escalations/${esc}`, { status: 'resolved', resolution: 'x' }), 403);
expectStatus('resolve without text -> 400', await req('ilead', 'PATCH', `/api/escalations/${esc}`, { status: 'resolved' }), 400);
expectStatus('installation lead resolves', await req('ilead', 'PATCH', `/api/escalations/${esc}`, { status: 'resolved', resolution: 'QA-API arrived' }), 200);
check('reporter notified of resolution', await has('smem', 'Problem resolved: QA-API compressor late'));
expectStatus('reporter reopens', await req('smem', 'PATCH', `/api/escalations/${esc}`, { status: 'open' }), 200);
expectStatus('design member problem on site project -> 403', await req('dmem', 'POST', '/api/escalations', { project_id: sp, title: 'QA-API x' }), 403);
expectStatus('reception problem (no problems tool) -> 403', await req('rec', 'POST', '/api/escalations', { title: 'QA-API x' }), 403);
r = await req('dmem', 'POST', '/api/escalations', { title: 'QA-API escalate to self', escalated_to_department_id: 1 }); check('escalating to own department is rejected', r.status === 400, `got ${r.status}`);

// ---- calls & visits
r = await req('rec', 'POST', '/api/logs', { kind: 'call_in', contact: 'QA-API Dr. Caller', phone: '+20 1', subject: 'QA-API asked about timeline', notes: 'n' }); expectStatus('reception logs a call', r, 200); const logId = r.json.id;
expectStatus('log without subject -> 400', await req('rec', 'POST', '/api/logs', { kind: 'visit' }), 400);
expectStatus('design member cannot log calls', await req('dmem', 'POST', '/api/logs', { subject: 'QA-API x' }), 403);
r = await req('rec', 'POST', '/api/logs', { kind: 'weird', subject: 'QA-API weird kind' }); const wk = (await req('rec', 'GET', '/api/departments/7/workspace')).json.logs.find((x) => x.id === r.json.id); check('unknown kind stored as other', wk.kind === 'other', wk.kind);
expectStatus('reception lead cannot delete member log', await req('reclead', 'DELETE', `/api/logs/${logId}`), 403);
expectStatus('design lead cannot delete reception log', await req('dlead', 'DELETE', `/api/logs/${logId}`), 403);
expectStatus('creator deletes log', await req('rec', 'DELETE', `/api/logs/${r.json.id}`), 200);

// ---- documents
r = await upload('admin', `/api/upload?kind=document&department=1&title=QA-API%20design%20vendors`, 'QA-API vendors.pdf', '%PDF vendors'); expectStatus('admin shares doc with Design', r, 200); const docD = r.json.id;
r = await upload('ceo', `/api/upload?kind=document&department=all&title=QA-API%20all%20handbook`, 'QA-API handbook.pdf', '%PDF hb'); expectStatus('CEO shares doc with all', r, 200); const docAll = r.json.id;
expectStatus('lead cannot share document', await upload('dlead', `/api/upload?kind=document&department=1`, 'QA-API x.pdf', 'x'), 403);
const dD = (await req('dmem', 'GET', '/api/documents')).json.documents.map((x) => x.id); const sD = (await req('smem', 'GET', '/api/documents')).json.documents.map((x) => x.id);
check('design sees design doc + all doc', dD.includes(docD) && dD.includes(docAll));
check('site sees all doc but not design doc', sD.includes(docAll) && !sD.includes(docD));
expectStatus('site member cannot download design doc', await req('smem', 'GET', `/api/files/${docD}/download`, undefined, { binary: true }), 403);
expectStatus('reception downloads all-doc', await req('rec', 'GET', `/api/files/${docAll}/download`, undefined, { binary: true }), 200);
check('admin notified of reception download', await has('admin', 'downloaded QA-API all handbook'));
check('design member notified of new doc', await has('dmem', 'New document: QA-API design vendors'));
check('site member NOT notified of design doc', !(await has('smem', 'New document: QA-API design vendors')));
const act = (await req('admin', 'GET', '/api/activity?documents=1')).json.activity; check('activity has document_downloaded by reception', act.some((a) => a.action === 'document_downloaded' && a.detail.includes('QA-API all handbook')));

save('wf.json', { pid, fid, sid2, paper, lv, rq, esc, docD, docAll });
