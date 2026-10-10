/* DentFlow oversight pages: the Overview, the Activity feed and Login activity. */
import { S, VIEWS, ACT, api, $, $$, confirmModal, toast, reload, empty } from './core.js';
import { esc, ago, fmtDayTime, ROLE, ACTION, LOGIN_EVENT, WRONG_PASSWORD_EVENTS, progressLine } from './format.js';
import { goAttrs, projectRow, deptOptions } from './dept.js';
import { reqRow, escRow } from './requests.js';

const actRow = (a) => `<div class="act ${/^document_|^paper_/.test(a.action) ? 'doc' : ''}"><div class="when" title="${a.created_at}">${ago(a.created_at)}</div>
  <div class="who"><bdi>${esc(a.user_name || 'System')}</bdi><small>${a.user_role ? ROLE[a.user_role] : ''}</small></div>
  <div class="what"><b>${ACTION[a.action] || esc(a.action.replace(/_/g, ' '))}</b> <span class="d" dir="auto">${esc(a.detail)}</span>${a.project_name && !(a.detail || '').includes(a.project_name) ? `<a class="ctx" href="#/project/${a.project_id}" dir="auto">${esc(a.project_name)}</a>` : ''}${a.department_name && !a.project_name ? `<span class="ctx" dir="auto">${esc(a.department_name)}</span>` : ''}</div></div>`;
const stat = (n, l, cls = '') => `<div class="stat"><div class="n ${cls}">${n}</div><div class="l">${l}</div></div>`;
// One department on the Overview strip (spec 7.6, U4). The ring is the share of its checklist items verified across its active projects
// (with no checklist items: verified out of verified and waiting submissions). Its legend item gives the number and the label in the U4
// wording; the other non-zero parts of the line follow underneath, and the whole line is the chip's title and spoken name.
// A department with checklist items but no active project says "N checklist items · no active projects".
function deptChip(dp, projects) {
  const mine = projects.filter((p) => p.department_id === dp.id), sum = (k) => mine.reduce((n, p) => n + (Number(p[k]) || 0), 0);
  const t = { templates: sum('tpl_total'), verifiedTemplates: sum('tpl_verified'), waiting: sum('added'), extraVerified: sum('extra_verified'), verifiedSubmissions: sum('done') };
  // checklist items are defined but no project is running: say so, rather than "0 verified submissions"
  const items = S.templates.filter((x) => x.department_id === dp.id).length, idle = items > 0 && !mine.length;
  const idleLabel = `checklist ${items === 1 ? 'item' : 'items'} · no active projects`;
  const line = idle ? `${items} ${idleLabel}` : progressLine(t), rest = idle ? [] : line.split(' · ').slice(1);
  const [n, label] = idle ? [String(items), idleLabel]
    : t.templates > 0 ? [`${t.verifiedTemplates} of ${t.templates}`, 'checklist items verified'] : [String(t.verifiedSubmissions), t.verifiedSubmissions === 1 ? 'verified submission' : 'verified submissions'];
  const of = t.templates > 0 ? t.templates : t.verifiedSubmissions + t.waiting, pct = of ? (t.templates > 0 ? t.verifiedTemplates : t.verifiedSubmissions) / of : 0;
  const C = 2 * Math.PI * 18, projectsWord = `${dp.projects} ${dp.projects === 1 ? 'project' : 'projects'}`;
  return `<div class="dept-chip" ${goAttrs('#/dept/' + dp.id, `${dp.name}: ${projectsWord}, ${line}${dp.open_issues ? `, ${dp.open_issues} open problems` : ''}`)} title="${esc(line)}">
      <svg class="ring" viewBox="0 0 42 42" aria-hidden="true"><circle class="track" cx="21" cy="21" r="18"></circle><circle class="val" cx="21" cy="21" r="18" style="stroke:${esc(dp.color)};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - pct)).toFixed(1)}"></circle></svg>
      <div class="grow"><div class="name" dir="auto">${esc(dp.name)}</div><div class="legend-item"><b class="lg-n">${esc(n)}</b> <span class="lg-label">${esc(label)}</span></div>
      <div class="l">${[projectsWord, ...rest.map(esc)].join(' · ')}${dp.open_issues ? ` · <span class="red">${dp.open_issues} open</span>` : ''}</div></div></div>`;
}

async function viewOverview() {
  const d = await api.get('/api/overview');
  return {
    eyebrow: `${S.me.role === 'ceo' ? 'CEO' : 'Coordinator'} oversight`, title: 'Overview', sub: 'Every department, every project, at a glance',
    html: `${d.blocked_accounts ? `<div class="note-box" data-blocked-notice>${d.blocked_accounts} ${d.blocked_accounts === 1 ? 'account' : 'accounts'} can't sign in until ${d.blocked_accounts === 1 ? 'its' : 'their'} email is changed. <a href="#/setup/people">Open People in Setup</a></div>` : ''}<div class="stats">${stat(d.stats.projects, 'Active projects')}${stat(d.stats.added, 'Awaiting verification', 'waiting')}${stat(d.stats.done, 'Verified submissions')}${stat(d.stats.open_issues, 'Open problems', d.stats.open_issues ? 'red' : '')}${stat(d.stats.open_requests, 'Open requests')}</div>
    <div class="dept-strip">${S.depts.map((dp) => deptChip(dp, d.projects)).join('')}</div>
    <div class="cols"><div>
      <div class="section-title"><div><div class="eyebrow">Across all departments</div><h2>Projects</h2></div><span class="muted">${d.projects.length} active</span></div>
      <div class="panel list">${d.projects.length ? d.projects.map(projectRow).join('') : empty('No projects yet', 'Open a department and create the first one.')}</div>
    </div><div class="stack">
      <div class="panel"><div class="panel-head"><h3>Open problems</h3><span class="muted small">${d.escalations.length}</span></div><div class="list">${d.escalations.length ? d.escalations.map((e) => escRow(e, true)).join('') : '<div class="empty">Nothing open.</div>'}</div></div>
      <div class="panel"><div class="panel-head"><h3>Open requests</h3><span class="muted small">${d.requests.length}</span></div><div class="list">${d.requests.length ? d.requests.map(reqRow).join('') : '<div class="empty">Nothing open.</div>'}</div></div>
      <div class="panel"><div class="panel-head"><h3>Latest activity</h3><a class="more" href="#/activity">Full feed</a></div><div class="list">${d.activity.length ? d.activity.map(actRow).join('') : '<div class="empty">Nothing yet.</div>'}</div></div>
    </div></div>`,
  };
}
async function viewActivity() {
  const u = new URLSearchParams(S.baseQ || ''); // the page's own ?query (kept while a project drawer is open over it)
  const dep = u.get('department') || '', docs = u.get('documents') === '1';
  const d = await api.get(`/api/activity?limit=300${dep ? '&department=' + dep : ''}${docs ? '&documents=1' : ''}`);
  return { eyebrow: 'Oversight', title: 'Activity feed', sub: 'Who did what, when — including every document opened or downloaded.',
    html: `<div class="filters"><select class="select" data-filter="department" aria-label="Department"><option value="">All departments</option>${deptOptions(dep)}</select>
      <label class="check"><input type="checkbox" data-filter="documents" ${docs ? 'checked' : ''}> Document access only</label>
      <input class="input" data-filter="text" placeholder="Filter by name or text" aria-label="Filter by name or text"></div>
      <div class="panel list" id="activity-list">${d.activity.length ? d.activity.map(actRow).join('') : empty('Nothing recorded yet')}</div>` };
}
async function viewLogins(tab) {
  const d = await api.get('/api/logins');
  const EV_CLASS = { logout: 'muted', signed_out_by_admin: 'muted', failed: 'red', pw_change_failed: 'red', blocked_email: 'red' };
  const online = d.sessions.filter((x) => x.last_seen && Date.now() - Date.parse(x.last_seen) < 5 * 60000).length;
  const tabs = [['signins', 'Sign-ins', d.logins.length], ['sessions', 'Signed in now', d.sessions.length]];
  const body = tab === 'sessions'
    ? `<div class="panel tbl-wrap"><table class="tbl"><thead><tr><th>Person</th><th>Device</th><th>Address</th><th>Signed in</th><th>Last active</th><th></th></tr></thead><tbody>
      ${d.sessions.map((x) => { const live = x.last_seen && Date.now() - Date.parse(x.last_seen) < 5 * 60000; return `<tr><td><span class="live ${live ? 'on' : ''}"></span><bdi>${esc(x.user_name)}</bdi><div class="tiny muted">${ROLE[x.user_role]}${x.department_name ? ' · <bdi>' + esc(x.department_name) + '</bdi>' : ''}</div></td><td>${esc(x.device || '—')}</td><td>${esc(x.ip || '—')}</td><td>${x.created_at ? ago(x.created_at) : '—'}</td><td>${live ? '<span class="positive">Online now</span>' : x.last_seen ? ago(x.last_seen) : '—'}</td><td class="right">${x.user_id === S.me.id ? '<span class="tiny muted">You</span>' : `<button class="btn sm quiet danger" data-act="kill-session" data-id="${esc(x.sid)}">Sign out</button>`}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No one is signed in.</td></tr>'}</tbody></table></div>`
    : `<div class="filters"><input class="input" data-filter="login-text" placeholder="Filter by name, device or address" aria-label="Filter by name, device or address"><label class="check"><input type="checkbox" data-filter="login-failed"> Wrong passwords and refused only</label></div>
      <div class="panel tbl-wrap"><table class="tbl" id="login-table"><thead><tr><th>When</th><th>Person</th><th>What</th><th>Device</th><th>Address</th></tr></thead><tbody>
      ${d.logins.map((l) => `<tr data-ev="${esc(l.event)}"><td title="${l.created_at}">${fmtDayTime(l.created_at)}<div class="tiny muted">${ago(l.created_at)}</div></td><td><bdi>${esc(l.user_name || l.email)}</bdi><div class="tiny muted">${l.user_name ? esc(l.email) : 'unknown account'}${l.department_name ? ' · <bdi>' + esc(l.department_name) + '</bdi>' : ''}</div></td><td class="ev ${EV_CLASS[l.event] || ''}">${esc(LOGIN_EVENT[l.event] || l.event)}</td><td>${esc(l.device || '—')}</td><td>${esc(l.ip || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No sign-ins recorded yet.</td></tr>'}</tbody></table></div>`;
  return { eyebrow: 'Oversight', title: 'Login activity', sub: `Who signed in, from which device and address — ${online} online now.`,
    html: `<div class="tabs">${tabs.map(([k, l, n]) => `<a class="tab ${tab === k ? 'active' : ''}" href="#/logins/${k}">${l}<span class="count">${n}</span></a>`).join('')}</div>${body}` };
}

VIEWS.overview = () => viewOverview();
VIEWS.activity = () => viewActivity();
VIEWS.logins = (a) => viewLogins(a || 'signins');

ACT['kill-session'] = (el) => confirmModal('Sign this device out?', 'They will need to sign in again on it.', 'Sign out', async () => { await api.del(`/api/sessions/${el.dataset.id}`); toast('Signed out'); reload(); }, true);

// the filters of Login activity and the Activity feed. "Wrong passwords and refused only" keeps wrong sign-ins, wrong current passwords (My account) and refused non-company emails.
function filterLogins() {
  const v = ($('[data-filter=login-text]').value || '').toLowerCase(), f = $('[data-filter=login-failed]').checked;
  $$('#login-table tbody tr').forEach((r) => r.classList.toggle('hide', (v && !r.textContent.toLowerCase().includes(v)) || (f && !WRONG_PASSWORD_EVENTS.includes(r.dataset.ev))));
}
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('[data-filter=login-failed]')) filterLogins();
  if (t.matches('[data-filter=department]')) location.hash = `#/activity?department=${t.value}${$('[data-filter=documents]').checked ? '&documents=1' : ''}`;
  if (t.matches('[data-filter=documents]')) location.hash = `#/activity?department=${$('[data-filter=department]').value}${t.checked ? '&documents=1' : ''}`;
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.matches('[data-filter=login-text]') || t.matches('[data-filter=login-failed]')) filterLogins();
  if (t.matches('[data-filter=text]')) { const v = t.value.toLowerCase(); $$('#activity-list .act').forEach((r) => r.classList.toggle('hide', v && !r.textContent.toLowerCase().includes(v))); }
});
