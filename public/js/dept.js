/* DentFlow department workspace: its tool tabs, the shared project/file/log rows, Papers (papers and documents, C10), Team, and Calls & visits. */
import { S, VIEWS, ACT, FORM, UI, api, $, $$, modal, confirmModal, toast, reload, after, empty, isOversight, isAdmin, firstTool, firstToolOf, toolsOf, TAB_ORDER, MODULE_INFO } from './core.js';
import { esc, sigSrc, ago, fmtDate, fmtTime, fmtSize, ext, phaseLabel, progressLine, progressBar, ROLE, icon, projectLink, signedBy } from './format.js';
import { reqRow, escRow, projectOptions, seenOf } from './requests.js';
import { accountingView } from './accounting.js';
import { marketingView, shotsTabView } from './marketing.js'; // import cycle with marketing.js, accepted: neither module uses the other's exports at load time
import { dropzone, withFile } from './upload.js';
import { tasksBoardView } from './tasks.js';
import { salesView } from './sales.js';

export const goAttrs = (to, label) => `data-act="go" data-to="${esc(to)}" tabindex="0" role="link" aria-label="${esc(label)}"`; // clickable cards/rows: focusable, Enter/Space open them
export const deptOptions = (selected, includeAll) => (includeAll ? `<option value="all" ${selected === 'all' ? 'selected' : ''}>All departments</option>` : '') + S.allDepts.map((d) => `<option value="${d.id}" ${String(selected) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
// the verified counts of a project card/row (projectRows)
const rowProgress = (p) => progressLine({ templates: p.tpl_total, verifiedTemplates: p.tpl_verified, waiting: p.added, extraVerified: p.extra_verified, verifiedSubmissions: p.done });
const projectCard = (p) => `<div class="card" style="--c:${esc(p.department_color)}" ${goAttrs('#/project/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} data-q="${esc((p.name + ' ' + (p.doctor || '')).toLowerCase())}">
  <div class="row between"><span class="phase ${esc(p.phase)}">${esc(phaseLabel(p.phase))}</span>${isOversight() ? `<span class="muted tiny" dir="auto">${esc(p.department_name)}</span>` : ''}</div>
  <h3 dir="auto">${esc(p.name)}</h3><div class="doctor" dir="auto">${esc(p.doctor)}</div>
  <div class="sigs">${p.first_signature ? `<img src="${sigSrc(p.first_signature)}" alt="Signature of ${esc(p.first_signature_name || p.first_signer || '')}">` : ''}${p.members ? `<span class="muted tiny">${p.first_signature ? signedBy(p.first_signature_name, p.first_signer) + ' · ' : ''}${p.members} signed on</span>` : '<span class="none">No one has signed on yet</span>'}</div>
  <div class="progress-text">${esc(rowProgress(p))}</div>
  <div class="meta"><span class="${p.open_issues ? 'warn' : ''}">Issues <b>${p.open_issues}</b></span>${p.progress != null ? `<span>Progress <b>${p.progress}%</b></span>` : ''}</div>
  ${p.progress != null ? progressBar(p.progress, `Site progress of ${p.name}`) : ''}</div>`;

export const projectRow = (p) => `<div class="item clickable proj-row" ${goAttrs('#/project/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} style="--c:${esc(p.department_color)}">
  <div class="row between wrap"><div class="grow"><div class="row"><span class="pname" dir="auto">${esc(p.name)}</span><span class="phase ${esc(p.phase)}">${esc(phaseLabel(p.phase))}</span></div>
  <div class="muted small"><bdi>${esc(p.doctor)}</bdi> · <bdi>${esc(p.department_name)}</bdi>${p.members ? ` · ${p.members} signed on` : ''}</div><div class="progress-text muted small">${esc(rowProgress(p))}</div></div>
  <div class="counts"><span>Issues <b class="${p.open_issues ? 'red' : ''}">${p.open_issues}</b></span>${p.progress != null ? `<span>Progress <b>${p.progress}%</b></span>` : ''}</div></div></div>`;

// Archived projects (A6 restore): the coordinator and CEO can show them under the grid, open one and restore it from its drawer.
// The server sends archived_projects to them only; the list stays hidden until "Show archived" is pressed (remembered per department).
const SHOW_ARCH = {};
const archivedRow = (p) => `<div class="item clickable proj-row" ${goAttrs('#/project/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : '') + ' (archived)')}>
  <div class="row wrap"><span class="pname" dir="auto">${esc(p.name)}</span><span class="phase ${esc(p.phase)}">${esc(phaseLabel(p.phase))}</span></div>${p.doctor ? `<div class="muted small" dir="auto">${esc(p.doctor)}</div>` : ''}</div>`;
const archivedSection = (dep, rows) => {
  if (!isOversight() || !rows || !rows.length) return '';
  const open = !!SHOW_ARCH[dep];
  return `<div class="row mt-16"><button class="btn sm quiet" data-act="toggle-archived" data-dept="${dep}" aria-expanded="${open}">${open ? 'Hide archived' : 'Show archived'} (${rows.length})</button></div>`
    + (open ? `<div class="section-title spaced"><h2>Archived projects</h2><span class="muted small">Open one to restore it</span></div><div class="panel list archived-list">${rows.map(archivedRow).join('')}</div>` : '');
};
// quick client-side search over a project grid (name or doctor); the text survives auto-refresh
const PQ = {};
export const projSearch = (key, n) => (n > 1 ? `<div class="filters proj-search"><input class="input" type="search" data-filter="projects" data-key="${esc(key)}" value="${esc(PQ[key] || '')}" placeholder="Search by project or doctor" aria-label="Search projects by name or doctor" autocomplete="off"><span class="muted small" data-proj-count aria-live="polite"></span></div>` : '');
export function projFilter() { const inp = $('#app [data-filter=projects]'); if (!inp) return; const v = inp.value.trim().toLowerCase(); PQ[inp.dataset.key] = inp.value; const cards = $$('#app .grid > .card[data-q]'); let shown = 0;
  cards.forEach((c) => { const hit = !v || c.dataset.q.includes(v); c.classList.toggle('hide', !hit); if (hit) shown++; });
  const cnt = $('#app [data-proj-count]'); if (cnt) cnt.textContent = v ? (shown ? `${shown} of ${cards.length}` : 'No projects match') : ''; }
export function fileRow(f, o = {}) {
  const canDelete = isOversight() || f.uploaded_by === S.me.id;
  return `<div class="item file-row"><div class="icon">${ext(f.original_name)}</div><div class="grow"><div class="ellipsis" dir="auto">${esc(f.title || f.original_name)}</div>
    <div class="muted small ellipsis"><bdi>${esc(f.original_name)}</bdi> · ${fmtSize(f.size)} · <bdi>${esc(f.uploaded_by_name)}</bdi>, ${ago(f.created_at)}${o.project && f.project_name ? ` · ${projectLink(f.project_name, f.project_id, 'papers', f.project_visible)}` : ''}${o.scope ? ` · ${f.department_id ? `<bdi>${esc(f.department_name)}</bdi>` : 'All departments'}` : ''}</div>${seenOf('file', f)}</div>
    <div class="row"><a class="btn sm" href="/api/files/${f.id}/view" target="_blank" rel="noopener">View</a><a class="btn sm" href="/api/files/${f.id}/download">Download</a>${canDelete ? `<button class="btn sm quiet danger" data-act="file-del" data-id="${f.id}" aria-label="Delete">${icon('trash')}</button>` : ''}</div></div>`;
}
const LOG_KIND = { call_in: 'Incoming call', call_out: 'Outgoing call', visit: 'Visit', paper: 'Paper received', other: 'Other' };
// Calls & visits rows. LOGS remembers every row drawn (the workspace list and search results), so Edit can fill its form from it.
const LOGS = {};
const canEditLog = (l) => isOversight() || l.created_by === S.me.id || (S.me.role === 'lead' && S.me.department_id === l.department_id);
const editedMark = (l) => (l.edited_at ? ` · <span class="log-edited" title="Edited${l.edited_by_name ? ' by ' + esc(l.edited_by_name) : ''}, ${esc(fmtDate(l.edited_at))} ${esc(fmtTime(l.edited_at))}">edited</span>` : '');
// Installation 1.6 (Task 9, spec 5.8): "Make a service call" on a row, for people with Service calls (and the coordinator and CEO) while
// Installation is on: it opens the New service call with the caller, the phone and the subject filled, and keeps the link (installation.js).
const canCallInst = () => (S.features || []).includes('inst') && (isOversight() || (S.allDepts.find((d) => d.id === S.me.department_id)?.modules || []).includes('inst_intake'));
const instCallBtn = (l) => (canCallInst() ? `<button class="btn sm quiet" data-act="inst-call-from-log" data-log="${l.id}" data-contact="${esc(l.contact || '')}" data-phone="${esc(l.phone || '')}" data-subject="${esc(l.subject || '')}">Make a service call</button>` : '');
const logRow = (l) => { LOGS[l.id] = l; return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="log-kind">${Object.hasOwn(LOG_KIND, l.kind) ? LOG_KIND[l.kind] : esc(l.kind)}</span><span class="ttl" dir="auto">${esc(l.subject)}</span></div>
  <div class="muted small">${l.contact ? esc(l.contact) : ''}${l.phone ? ' · ' + esc(l.phone) : ''}${l.contact || l.phone ? ' · ' : ''}${esc(l.created_by_name)}, ${ago(l.created_at)}${editedMark(l)}</div>${l.notes ? `<div class="small text-main mt-8" dir="auto">${esc(l.notes)}</div>` : ''}</div>
  <div class="row">${instCallBtn(l)}${canEditLog(l) ? `<button class="btn sm quiet" data-act="edit-log" data-id="${l.id}">Edit</button>` : ''}${isOversight() || l.created_by === S.me.id ? `<button class="btn sm quiet danger" data-act="del-log" data-id="${l.id}" aria-label="Delete">${icon('trash')}</button>` : ''}</div></div></div>`; };
const logRows = (rows, searching) => (rows.length ? rows.map(logRow).join('') : searching ? empty('No entries match', 'Try a name, a phone number or a word from the subject or notes.') : empty('Nothing logged yet', 'Log every client call, visit and paper received, so nothing is lost on a desk.'));
// The search box asks the server, so the whole history is searched, not only the 300 newest on screen. The text survives auto-refresh;
// typing waits 250 ms, and an answer that arrives after a newer question was sent is dropped.
const LQ = {}; let logSeq = 0, logTimer = 0;
const logSearchBox = (dep, n) => (n || LQ[dep] ? `<div class="filters log-search"><input class="input" type="search" data-log-q data-dept="${dep}" value="${esc(LQ[dep] || '')}" placeholder="Search calls &amp; visits" aria-label="Search calls and visits by contact, phone, subject or notes" autocomplete="off"><span class="muted small" data-log-count aria-live="polite"></span></div>` : '');
async function logSearch(dep, text) {
  const seq = ++logSeq; let r;
  try { r = await api.get(`/api/logs?department=${dep}&q=${encodeURIComponent(text)}`); } catch (e) { if (seq === logSeq) { const c = $('#app [data-log-count]'); if (c) c.textContent = 'Search failed. Try again.'; } return; }
  const list = $('#app [data-log-list]'), inp = $('#app [data-log-q]');
  if (seq !== logSeq || !list || !inp || inp.value.trim() !== text) return; // an older answer, or the page has moved on
  list.innerHTML = logRows(r.logs, !!text);
  const c = $('#app [data-log-count]'); if (c) c.textContent = text ? (r.logs.length ? `${r.logs.length}${r.logs.length === 300 ? '+' : ''} found` : 'No entries match') : '';
}
export const logInit = (dep) => { const t = (LQ[dep] || '').trim(); if (t) logSearch(dep, t); };
// Team tab: the person, their role, their work email (click to write) and their phone, when entered (click to call on a phone)
const telHref = (p) => { const n = String(p || '').replace(/[^\d+]/g, ''); return /\d/.test(n) ? n : ''; };
const teamRow = (m) => `<div class="item team-row"><span class="who grow" dir="auto">${esc(m.name)}</span><span class="muted small role">${ROLE[m.role]}</span>
  <span class="contact">${m.email ? `<a href="mailto:${esc(m.email)}" dir="ltr">${esc(m.email)}</a>` : ''}${m.phone ? (telHref(m.phone) ? `<a href="tel:${esc(telHref(m.phone))}" dir="ltr">${esc(m.phone)}</a>` : `<span dir="ltr">${esc(m.phone)}</span>`) : ''}</span></div>`;
// A department without the Problems tool still gets problems escalated to it (A2 M3, Task A4): its Requests page lists them, so the urgent
// notification that links there always shows its item (and opening the page marks it read, like the Problems tab does). Fix round M6: the
// problems sent TO it by other departments, and apart from them its own (reported for it by the coordinator or CEO, or from before the tool
// was switched off). Returns '' for a department with the Problems tool, or with no problems at all.
const problemsHere = (dep, mods, list) => {
  if (mods.includes('problems') || !list.length) return '';
  const group = (key, title, rows) => (rows.length ? `<div class="section-title spaced"><h2>${title}</h2><span class="muted">${rows.filter((e) => e.status === 'open').length} open</span></div>
  <div class="panel list" data-opens data-problems="${key}">${rows.map((e) => escRow(e, true)).join('')}</div>` : '');
  const sentTo = list.filter((e) => e.escalated_to_department_id === dep.id);
  return group('sent', `Problems sent to ${esc(dep.name)}`, sentTo) + group('own', `Problems in ${esc(dep.name)}`, list.filter((e) => e.escalated_to_department_id !== dep.id));
};
// The department's tab strip: the tools it shows, in TAB_ORDER, with their counts (none on the Installation tabs, which never load the workspace).
export const deptTabs = (dep, tab, counts = {}) => `<div class="tabs">${TAB_ORDER.filter((m) => toolsOf(dep).includes(m)).map((k) => [k, k === 'log' ? 'Calls & visits' : MODULE_INFO[k][0], counts[k]])
  .map(([k, l, n]) => `<a class="tab ${tab === k || (tab === 'finance' && k === 'accounting') ? 'active' : ''}" href="#/dept/${dep.id}/${k === 'accounting' ? 'finance' : k}">${l}${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</div>`;
async function viewDept(id, tab) {
  // Installation 1.6 (spec 14.5): the Jobs, Clinics & devices and Service calls tabs have their own renderer (installation.js), which never
  // fetches /api/departments/<id>/workspace. Handed over before that fetch, also when the address names no tab (or a tab not shown) and the
  // department's main tool is one of them.
  const known = S.allDepts.find((x) => x.id === Number(id));
  if (known && UI.instTab) {
    const shown = toolsOf(known), t = shown.includes(tab) ? tab : firstToolOf(known);
    if (/^inst_/.test(t || '') || (t === 'eng_devices' && UI.engTab)) {
      if (t !== tab && location.hash.split('?')[0].split('/')[2] === String(known.id)) { history.replaceState(null, '', `#/dept/${known.id}/${t}`); S.baseParts = ['dept', String(known.id), t]; S.baseQ = ''; }
      if (t === 'eng_devices') return UI.engTab(known); // 1.7: the engineers' devices dashboard (eng-devices.js)
      return UI.instTab(known, t);
    }
  }
  const d = await api.get(`/api/departments/${id}/workspace`); S.ws = d;
  const dep = d.department, leads = d.members.filter((m) => m.role === 'lead');
  const canCreate = isOversight() || (S.me.role === 'lead' && S.me.department_id === dep.id);
  const incoming = d.requests.filter((r) => r.to_department_id === dep.id), sent = d.requests.filter((r) => r.from_department_id === dep.id);
  const openIn = incoming.filter((r) => r.status === 'open' || r.status === 'accepted').length;
  const openProb = d.escalations.filter((e) => e.status === 'open').length;
  const mods = toolsOf(dep); // C3: the tools shown. Team only with two or more active people (dep.team_count), for everyone including the coordinator and CEO
  // M6: without the Problems tool, the open problems shown on the Requests tab count there
  const counts = { projects: d.projects.length, tasks_board: d.tasks_to_review || 0, requests: openIn + ((dep.modules || []).includes('problems') ? 0 : openProb), problems: openProb, papers: paperTabCount(dep, d), log: d.logs.length, team: d.members.length, shots: d.shots_open, marketing: d.mkt_to_review };
  const tabs = TAB_ORDER.filter((m) => mods.includes(m)).map((m) => [m, m === 'log' ? 'Calls & visits' : MODULE_INFO[m][0], counts[m]]);
  const allowedTab = tab === 'finance' ? 'accounting' : tab;
  if (!tabs.some((t) => t[0] === allowedTab)) { // a tab this department does not show (an old #/dept/<id>/team address, or a tool since switched off): its main tool, and the address says so
    const wanted = tab; tab = firstToolOf(dep);
    if (tab === 'accounting') tab = 'finance';
    if (tab && location.hash.split('?')[0] === `#/dept/${dep.id}/${wanted}`) { history.replaceState(null, '', `#/dept/${dep.id}/${tab}`); S.baseParts = ['dept', String(dep.id), tab]; S.baseQ = ''; }
  }
  let body = '', paper = null; // paper: the Papers tab's filter, list and main action (C10)
  // People and Departments & tools are the coordinator's tabs in Setup (final review F19: the CEO has neither, so is told who does it)
  if (!tab) body = `<div class="panel">${empty('Nothing to show in ' + esc(dep.name) + ' yet', (dep.modules || []).includes('team')
    ? 'The Team list appears when a second person joins. ' + (isAdmin() ? 'Add people in Setup, under People.' : 'The coordinator adds people.')
    : (isAdmin() ? 'Switch tools on in Setup, under Departments & tools.' : 'The coordinator switches tools on.'))}</div>`; // also when only project-level tools (Levels, Submissions) are on: they have no tab here
  else if (tab === 'projects') body = (d.projects.length ? projSearch('dept' + dep.id, d.projects.length) + `<div class="grid">${d.projects.map(projectCard).join('')}</div>` : `<div class="panel">${empty('No projects in ' + esc(dep.name) + ' yet', canCreate ? 'Create the first project so the team can sign on and submit work.' : 'Your lead or the coordinator will add projects here.')}</div>`) + archivedSection(dep.id, d.archived_projects);
  else if (tab === 'tasks_board') body = await tasksBoardView(dep);
  else if (tab === 'requests') body = `<div class="cols half">
      <div><div class="section-title"><h2>Asked of ${esc(dep.name)}</h2><span class="muted">${openIn} open</span></div><div class="panel list" data-opens>${incoming.length ? incoming.map(reqRow).join('') : empty('No requests yet', 'Other departments will appear here when they need something from you.')}</div></div>
      <div><div class="section-title"><h2>Sent by ${esc(dep.name)}</h2></div><div class="panel list">${sent.length ? sent.map(reqRow).join('') : empty('Nothing sent yet', 'Use “New request” to ask another department for what you need.')}</div></div></div>${problemsHere(dep, mods, d.escalations)}`;
  else if (tab === 'problems') body = `<div class="panel list" data-opens>${d.escalations.length ? d.escalations.map((e) => escRow(e, false)).join('') : empty('No problems reported', 'Use “Report a problem” when something blocks the work.')}</div>`;
  else if (tab === 'papers') { paper = papersPage(`#/dept/${dep.id}/papers`, { papers: d.papers, papers_limit: d.papers_limit, documents: d.documents }, PAPER_FILTERS.map(([k]) => k).filter((k) => (dep.modules || []).includes(k === 'projects' ? 'papers' : 'documents')), dep); body = paper.html; }
  else if (tab === 'finance') body = (await UI.financeDesk()).html;
  else if (tab === 'accounting') body = `<a class="fin-door" href="#/finance"><span class="fin-door-t">Open the Finance dashboard</span><span class="btn sm">Open ${icon('arrow-right', { dir: true })}</span></a>` + await accountingView(dep, S.accSub || 'journal');
  else if (tab === 'inventory') body = (await UI.inventoryDesk()).html;
  else if (tab === 'marketing') body = await marketingView(dep, S.mktSub || 'pipeline');
  else if (tab === 'sales_crm') body = await salesView(dep);
  else if (tab === 'shots') body = await shotsTabView(dep);
  else if (tab === 'log') body = logSearchBox(dep.id, d.logs.length) + `<div class="panel list" data-log-list>${logRows(d.logs, false)}</div>`;
  else if (tab === 'team') body = `<div class="panel list">${d.members.map(teamRow).join('') || empty('No one in this department yet')}</div>`;
  const has = (m) => mods.includes(m);
  const actions = `<div class="row">${canCreate && has('projects') ? `<button class="btn ${tab === 'projects' ? 'primary' : ''}" data-act="new-project" data-dept="${dep.id}">New project</button>` : ''}${tab === 'log' ? `<button class="btn primary" data-act="new-log" data-dept="${dep.id}">Log a call or visit</button>` : ''}${tab === 'accounting' ? `<button class="btn primary" data-act="new-entry">New journal entry</button>` : ''}${has('requests') ? `<button class="btn ${tab === 'requests' ? 'primary' : ''}" data-act="new-request" data-from="${dep.id}">New request</button>` : ''}${has('problems') ? `<button class="btn ${tab === 'problems' ? 'primary' : ''}" data-act="new-problem" data-dept="${dep.id}">Report a problem</button>` : ''}${paper ? paper.action : ''}</div>`;
  return { after: () => { projFilter(); logInit(dep.id); }, topClass: tab === 'marketing' ? 'compact' : '',
    eyebrow: 'Department', title: esc(dep.name), sub: leads.length ? 'Lead: ' + leads.map((l) => esc(l.name)).join(', ') : 'No lead assigned yet', actions,
    html: `${deptTabs(dep, tab, counts)}${body}`,
  };
}
// C10 (Task A8): Papers, the one place for papers and documents (the data stays in its own kinds: files of kind 'paper' and 'document').
// Its filter: Project papers (papers: the department's own, or every department's on the company-wide page; a department paper not tied to
// a project is listed here too), Department documents and Company documents (documents with and without a department). A department offers
// Project papers with the Papers tool and the two documents filters with the Documents tool; the company-wide page offers all three.
// The address names the filter (?show=). Without one (fix round I1), Project papers opens whenever it is offered, so Upload paper is always
// on the first screen; otherwise the first documents filter with items, otherwise the first offered. show=documents (an old Documents
// address) opens Department documents, or Company documents when only those have items. A show= that is not offered (an old bookmark, a
// tool since switched off) opens the default, and the address is corrected without a new history entry (fix M3). Upload rules are unchanged:
// Upload paper (the Papers tool, in a department) on Project papers; Share a document (the coordinator and CEO only) on the documents filters
// and on the company-wide page, where it is the main (gold) button only on the documents filters (fix M5).
const PAPER_FILTERS = [['projects', 'Project papers'], ['department', 'Department documents'], ['company', 'Company documents']];
// fix M2: a papers list holds the newest papers_limit (server.js); a full list says so, and its count reads "500+"
const papersFull = (d) => !!d.papers_limit && d.papers.length >= d.papers_limit;
const papersCount = (d) => (papersFull(d) ? `${d.papers_limit}+` : d.papers.length);
// the department's Papers tab counts what its filters list: papers with the Papers tool, documents with the Documents tool
const paperTabCount = (dep, d) => { const m = dep.modules || [], p = m.includes('papers'), n = (p ? d.papers.length : 0) + (m.includes('documents') ? d.documents.length : 0);
  return p && papersFull(d) ? `${n}+` : n; };
function papersPage(base, d, offered, dep) {
  const lists = { projects: d.papers, department: d.documents.filter((f) => f.department_id != null), company: d.documents.filter((f) => f.department_id == null) };
  const want = new URLSearchParams(S.baseQ || '').get('show');
  let show = offered.includes(want) ? want : null;
  if (want === 'documents') show = ['department', 'company'].find((k) => offered.includes(k) && lists[k].length) || (offered.includes('department') ? 'department' : null);
  show = show || (offered.includes('projects') ? 'projects' : offered.find((k) => lists[k].length)) || offered[0] || 'projects';
  if (want && want !== show && location.hash.split('?')[0] === base) { history.replaceState(null, '', `${base}?show=${show}`); S.baseQ = `show=${show}`; }
  const strip = offered.length > 1 ? `<div class="tabs sub papers-filter" role="group" aria-label="Show">${offered.map((k) => { const on = k === show, n = k === 'projects' ? papersCount(d) : lists[k].length;
    return `<a class="tab ${on ? 'active' : ''}" href="${esc(base)}?show=${k}"${on ? ' aria-current="true"' : ''}>${PAPER_FILTERS.find((x) => x[0] === k)[1]}${n ? `<span class="count">${n}</span>` : ''}</a>`; }).join('')}</div>` : '';
  const rows = lists[show] || [];
  const list = show === 'projects'
    ? (rows.length ? rows.map((f) => fileRow(f, { project: true, scope: !dep })).join('') : empty('No papers uploaded', dep ? 'Upload PDFs, photos and site papers from inside a project, or with the button above.' : 'Papers uploaded in the departments and their projects appear here.'))
    : (rows.length ? rows.map((f) => fileRow(f, { scope: true })).join('') : empty(show === 'company' ? 'No company documents yet' : dep ? `No documents for ${esc(dep.name)} yet` : 'No department documents yet', 'The coordinator and CEO share vendor lists and resources here.'));
  const hint = (show !== 'projects' ? '<p class="hint mt-12">Shared by the coordinator or CEO. Every view and download is recorded.</p>'
    : papersFull(d) ? `<p class="hint mt-12 papers-cap">Showing the newest ${Number(d.papers_limit)} papers. Older papers that belong to a project are on that project's Papers tab.</p>` : '')
    // Installation 1.6 (5.22): papers attached to clinics and devices are listed apart, page by page, so they never crowd these out
    + (dep && show === 'projects' && (dep.modules || []).includes('inst_register') ? `<p class="hint mt-12"><a href="#/dept/${dep.id}/inst_register?papers=all">Clinic &amp; device papers</a> are listed on their own.</p>` : '');
  // Share a document starts with the scope of the filter it is opened from: this department, all departments, or (company-wide page,
  // Department documents) a department still to choose
  const scope = show === 'company' ? 'all' : show === 'department' ? (dep ? dep.id : 'choose') : 'all';
  const action = isOversight() && (!dep || show !== 'projects') ? `<button class="btn ${show === 'projects' ? '' : 'primary'}" data-act="share-document" data-dept="${scope}">Share a document</button>`
    : dep && show === 'projects' && (dep.modules || []).includes('papers') ? `<button class="btn primary" data-act="upload-paper" data-dept="${dep.id}">Upload paper</button>` : '';
  return { show, action, html: `${strip}<div class="panel list">${list}</div>${hint}` };
}
// The company-wide Papers page: the coordinator's and CEO's menu link (anyone else is sent to their own department's Papers tab, core.js).
async function viewPapers() {
  const d = await api.get('/api/papers');
  const page = papersPage('#/papers', d, isOversight() ? PAPER_FILTERS.map(([k]) => k) : ['department', 'company'], null);
  return { title: 'Papers', sub: isOversight() ? 'Project papers from every department, and the documents shared with them. Every view and download is recorded in the activity feed.' : 'Documents shared by the coordinator and CEO.',
    actions: page.action ? `<div class="row">${page.action}</div>` : '', html: page.html };
}

VIEWS.dept = (a, b) => viewDept(Number(a), b || firstTool(a));
VIEWS.papers = () => viewPapers();

Object.assign(ACT, {
  'toggle-archived': (el) => { SHOW_ARCH[el.dataset.dept] = !SHOW_ARCH[el.dataset.dept]; reload(); },
  'upload-paper': (el) => { const pid = el.dataset.project; modal(`<h2>Upload paper</h2><p class="lead">PDFs, photos, permits and site papers. Visible to your department, the coordinator and the CEO.</p><form data-form="upload-paper">
    <input type="hidden" name="department_id" value="${el.dataset.dept || ''}">
    ${pid ? `<input type="hidden" name="project_id" value="${pid}">` : `<label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions()}</select></label>`}
    <label class="field"><span>Title</span><input class="input" name="title" placeholder="e.g. Floor 2 electrical drawing, rev B" required></label>${dropzone('Drop the file here or click to choose', true)}
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Upload</button></div></form>`); },
  // C10: sharing a document (the coordinator and CEO; the server refuses anyone else) from the Papers page. Who can see it starts as the
  // filter it was opened from: this department, all departments, or (fix M5: the company-wide page's Department documents) a department
  // still to choose, which must be chosen before anything is sent (an empty choice would otherwise mean everyone).
  'share-document': (el) => { const sel = el.dataset.dept || 'all'; modal(`<h2>Share a document</h2><p class="lead">Vendor lists, price sheets and resources. Every view and download is recorded.</p><form data-form="upload-document">
    <label class="field"><span>Title</span><input class="input" name="title" placeholder="e.g. Approved vendor list 2026" required></label>
    <label class="field"><span>Who can see it</span><select class="select" name="department">${sel === 'choose' ? '<option value="" selected>Choose a department</option>' : ''}${deptOptions(sel, true)}</select></label>${dropzone('Drop the file here or click to choose', true)}
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Share document</button></div></form>`); },
  'file-del': (el) => confirmModal('Delete this file?', 'It is removed from the system for everyone.', 'Delete', async () => { await api.del(`/api/files/${el.dataset.id}`); toast('File deleted'); reload(); }, true),
  'new-log': (el) => modal(`<h2>Log a call or visit</h2><p class="lead">Recorded with your name and the time. The coordinator can see every entry.</p><form data-form="add-log"><input type="hidden" name="department_id" value="${el.dataset.dept}">
    <label class="field"><span>Type</span><select class="select" name="kind">${Object.entries(LOG_KIND).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <div class="two"><label class="field"><span>Who</span><input class="input" name="contact" placeholder="e.g. Dr. Mona Adel"></label><label class="field"><span>Phone</span><input class="input" name="phone" placeholder="+20 …"></label></div>
    <label class="field"><span>About</span><input class="input" name="subject" placeholder="e.g. Asked about the floor 2 timeline" required></label>
    <label class="field"><span>Notes</span><textarea class="textarea" name="notes" placeholder="What was said, what you did next"></textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`),
  'edit-log': (el) => { const l = LOGS[el.dataset.id]; if (!l) return; modal(`<h2>Edit this entry</h2><p class="lead">The entry is marked as edited.</p><form data-form="edit-log"><input type="hidden" name="id" value="${l.id}">
    <label class="field"><span>Type</span><select class="select" name="kind">${Object.entries(LOG_KIND).map(([k, t]) => `<option value="${k}" ${l.kind === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div class="two"><label class="field"><span>Who</span><input class="input" name="contact" value="${esc(l.contact)}"></label><label class="field"><span>Phone</span><input class="input" name="phone" value="${esc(l.phone)}"></label></div>
    <label class="field"><span>About</span><input class="input" name="subject" value="${esc(l.subject)}" required></label>
    <label class="field"><span>Notes</span><textarea class="textarea" name="notes">${esc(l.notes)}</textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); },
  'del-log': (el) => confirmModal('Delete this entry?', 'It is removed from the log.', 'Delete', async () => { await api.del(`/api/logs/${el.dataset.id}`); toast('Entry deleted'); reload(); }, true),
});
Object.assign(FORM, {
  'add-log': async (f, d) => { await api.post('/api/logs', d); after('Saved to the log'); },
  'edit-log': async (f, d) => { await api.patch(`/api/logs/${d.id}`, { kind: d.kind, contact: d.contact, phone: d.phone, subject: d.subject, notes: d.notes }); after('Entry updated'); },
  'upload-paper': async (f, d) => { const up = await withFile(f, { kind: 'paper', project: d.project_id || '', department: d.department_id || (S.proj ? S.proj.project.department_id : ''), title: d.title }); if (!up) throw new Error('Choose a file to upload.'); after('Paper uploaded'); },
  'upload-document': async (f, d) => { if (!d.department) throw new Error('Choose who can see it.'); const up = await withFile(f, { kind: 'document', department: d.department, title: d.title }); if (!up) throw new Error('Choose a file to upload.'); after('Document shared'); },
});
document.addEventListener('input', (ev) => { if (ev.target.matches('[data-filter=projects]')) projFilter();
  if (ev.target.matches('[data-log-q]')) { const dep = ev.target.dataset.dept; LQ[dep] = ev.target.value; clearTimeout(logTimer); logTimer = setTimeout(() => logSearch(dep, ev.target.value.trim()), 250); } });
