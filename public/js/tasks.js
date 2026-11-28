/* Roots 1.3: the team's tasks and time board, each project's own Tasks tab, Marketing's content calendar, and the lead's expenses board.
   A department lead sends a task to one person; that person runs the clock on it and submits it; only the lead (or the coordinator and CEO)
   completes it as done or returns it with a note. Nothing here shows another department's work: the server decides what each person gets. */
import { S, VIEWS, ACT, FORM, api, $, modal, confirmModal, toast, reload, after, empty, isOversight, modsOf } from './core.js';
import { esc, ago, fmtDate, icon } from './format.js';

// ---------------------------------------------------------------- shared bits
const ST = {
  assigned: ['Assigned', 'open'], in_progress: ['Working', 'run'], submitted: ['Waiting for review', 'waiting'],
  returned: ['Returned', 'declined'], done: ['Completed', 'verified'],
};
const OPEN = ['assigned', 'in_progress', 'returned'];
const TASKS = {}; // department id -> the last list the server sent (Edit fills its form from it)
const CAL = { month: new Date().toISOString().slice(0, 7) };
const EXP = { dept: '' }; // the department the coordinator is looking at on the expenses board
// a department picker on the expenses board is a <select> with data-act; clicks alone never fire for it
document.addEventListener('change', (ev) => { const el = ev.target.closest && ev.target.closest('select[data-act]'); if (el && ACT[el.dataset.act]) ACT[el.dataset.act](el, ev); });

const pad = (n) => String(n).padStart(2, '0');
const fmtDur = (s) => { s = Math.max(0, Math.round(Number(s) || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${pad(m)}m` : m ? `${m}m` : `${s}s`; };
const fmtClock = (s) => { s = Math.max(0, Math.round(Number(s) || 0)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`; };
const isLeadOf = (deptId) => !!S.me && (isOversight() || (S.me.role === 'lead' && S.me.department_id === deptId));

// the clock on screen: a running task counts up from when it was started (the server keeps the truth)
setInterval(() => {
  for (const el of document.querySelectorAll('[data-task-run]')) {
    const since = Date.parse(el.dataset.taskRun || '');
    if (!Number.isFinite(since)) continue;
    el.textContent = fmtClock(Number(el.dataset.taskSec) + (Date.now() - since) / 1000);
  }
}, 1000);

// ---------------------------------------------------------------- task rows
function taskRow(t, deptId) {
  const lead = isLeadOf(deptId);
  const mine = t.assigned_to === S.me.id;
  const running = !!t.running_since;
  const [label, cls] = ST[t.status] || ['', ''];
  const act = (name, extra, text, klass) => `<button class="btn sm${klass ? ' ' + klass : ''}" data-act="${name}" data-id="${t.id}"${extra || ''}>${text}</button>`;
  const time = running
    ? `<span class="task-timer run" title="Running"><b data-task-run="${esc(t.running_since)}" data-task-sec="${Number(t.seconds) || 0}">${fmtClock(t.seconds)}</b> <i class="pulse" aria-hidden="true"></i></span>`
    : `<span class="task-timer" title="Time tracked">${fmtDur(t.seconds_live != null ? t.seconds_live : t.seconds)}</span>`;
  const controls = [];
  if (mine && OPEN.includes(t.status)) {
    controls.push(running ? act('task-stop', '', 'Stop') : act('task-start', '', 'Start'));
    controls.push(act('task-submit-one', '', t.status === 'returned' ? 'Submit again' : 'Submit', 'primary'));
  }
  if (lead && t.status === 'submitted') {
    if (!mine) controls.push(act('task-verify', '', 'Complete', 'primary'));
    controls.push(act('task-return', '', 'Return'));
  }
  if (lead) controls.push(act('task-edit', '', 'Edit', 'quiet'), act('task-del', ' aria-label="Remove"', icon('trash'), 'quiet danger'));
  return `<div class="task-row st-${t.status}">
    <div class="task-state" aria-hidden="true"></div>
    <div class="grow">
      <div class="row wrap gap-8"><span class="task-status ${cls}">${label}</span><span class="ttl" dir="auto">${esc(t.title)}</span></div>
      <div class="muted small">${t.assigned_name ? `Sent to <bdi>${esc(t.assigned_name)}</bdi>` : 'Not sent to anyone yet'} · by <bdi>${esc(t.created_name || '')}</bdi>, ${ago(t.created_at)}${t.due_date ? ` · due ${fmtDate(t.due_date)}` : ''}${t.project_name ? ` · <bdi>${esc(t.project_name)}</bdi>` : ''}${t.est_minutes ? ` · planned ${fmtDur(t.est_minutes * 60)}` : ''}</div>
      ${t.details ? `<div class="small text-main mt-4" dir="auto">${esc(t.details)}</div>` : ''}
      ${t.submitted_note ? `<div class="small text-main mt-4" dir="auto"><span class="muted">From ${esc(t.assigned_name || 'the person')}:</span> ${esc(t.submitted_note)}</div>` : ''}
      ${t.status === 'returned' && t.review_note ? `<div class="task-note">Returned${t.reviewer_name ? ' by ' + esc(t.reviewer_name) : ''}: ${esc(t.review_note)}</div>` : ''}
      ${t.status === 'done' ? `<div class="small positive mt-4">Completed${t.reviewer_name ? ' by ' + esc(t.reviewer_name) : ''}, ${fmtDate(t.completed_at || t.reviewed_at)}${t.review_note ? ' · ' + esc(t.review_note) : ''}</div>` : ''}
      ${t.status === 'submitted' ? `<div class="small muted mt-4">Submitted ${ago(t.submitted_at)} and waiting for a lead to check it.</div>` : ''}
    </div>
    <div class="task-side">${time}<div class="row wrap end">${controls.join('')}</div></div></div>`;
}

const group = (title, rows, deptId, note) => rows.length ? `<div class="section-title spaced"><h2>${title}</h2><span class="muted">${rows.length}</span></div>
  <div class="panel rows task-list">${note ? `<p class="muted small task-hint">${note}</p>` : ''}${rows.map((t) => taskRow(t, deptId)).join('')}</div>` : '';

export async function tasksBoardView(dep) {
  const d = await api.get(`/api/departments/${dep.id}/tasks`); TASKS[dep.id] = d;
  const lead = d.can_manage;
  const waiting = d.tasks.filter((t) => t.status === 'submitted');
  const open = d.tasks.filter((t) => ['assigned', 'in_progress'].includes(t.status));
  const back = d.tasks.filter((t) => t.status === 'returned');
  const done = d.tasks.filter((t) => t.status === 'done');
  const secs = d.tasks.reduce((a, t) => a + (Number(t.seconds_live) || 0), 0);
  const head = `<div class="stats task-summary"><div class="stat"><div class="n waiting">${waiting.length}</div><div class="l">Waiting for review</div></div>
    <div class="stat"><div class="n">${open.length}</div><div class="l">Being worked on</div></div>
    <div class="stat"><div class="n ${back.length ? 'red' : ''}">${back.length}</div><div class="l">Returned</div></div>
    <div class="stat"><div class="n">${fmtDur(secs)}</div><div class="l">Time tracked</div></div></div>`;
  const actions = lead ? `<div class="row mb-16"><button class="btn primary" data-act="task-new" data-dept="${dep.id}">Send a task</button></div>` : '';
  return `${head}${actions}${d.tasks.length ? '' : `<div class="panel">${empty('No tasks yet', lead ? 'Send the first task to someone in your team. They will see it here and can start the clock on it.' : 'Your lead will send tasks here. You can start the clock and submit them when they are done.')}</div>`}
    ${group('Waiting for your review', waiting, dep.id, lead ? 'Check the work, then Complete it — or Return it with a note saying what needs to change.' : 'Your lead is checking these.')}
    ${group('To do', open, dep.id)}
    ${group('Returned to the team', back, dep.id)}
    ${group('Completed', done, dep.id)}`;
}

// the project drawer's own Tasks tab: the same rows, only this project's, so the work stays inside its project box
export function projectTasksTab(d, o) {
  const p = d.project, lead = isLeadOf(p.department_id);
  const tasks = d.tasks || [];
  const done = tasks.filter((t) => t.status === 'done').length;
  const secs = tasks.reduce((a, t) => a + (Number(t.seconds_live) || 0), 0);
  const open = tasks.filter((t) => t.status !== 'done');
  return `<div class="row between wrap mb-16"><div class="muted small">${tasks.length ? `${done} of ${tasks.length} completed · ${fmtDur(secs)} tracked` : 'No tasks on this project yet.'}</div>
      ${lead && !o.archived ? `<button class="btn primary" data-act="task-new" data-dept="${p.department_id}" data-project="${p.id}">Send a task</button>` : ''}</div>
    ${open.length ? `<div class="panel rows task-list">${open.map((t) => taskRow(t, p.department_id)).join('')}</div>` : ''}
    ${tasks.filter((t) => t.status === 'done').length ? `<div class="section-title spaced"><h2>Completed</h2><span class="muted">${done}</span></div>
      <div class="panel rows task-list">${tasks.filter((t) => t.status === 'done').map((t) => taskRow(t, p.department_id)).join('')}</div>` : ''}
    ${!tasks.length ? `<div class="panel">${empty('Nothing sent on this project yet', lead ? 'Send a task and it stays here, inside the project, until it is completed.' : 'Your lead sends the work for this project here.')}</div>` : ''}`;
}

// ---------------------------------------------------------------- task dialogs
const taskData = (id) => { for (const d of Object.values(TASKS)) { const t = (d.tasks || []).find((x) => x.id === Number(id)); if (t) return { t, d }; }
  const t = ((S.proj && S.proj.tasks) || []).find((x) => x.id === Number(id)); return t ? { t, d: { members: [], projects: [], can_manage: isLeadOf(t.department_id) } } : null; };
const memberOptions = (members, sel) => '<option value="">Not sent to anyone yet</option>' + members.map((m) => `<option value="${m.id}" ${Number(sel) === m.id ? 'selected' : ''}>${esc(m.name)}${m.role === 'lead' ? ' (lead)' : ''}</option>`).join('');
const projectOptions = (projects, sel) => '<option value="">No project</option>' + projects.map((p) => `<option value="${p.id}" ${Number(sel) === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');

function taskForm(x, o) { x = x || {}; return `<h2>${x.id ? 'Edit task' : 'Send a task'}</h2><p class="lead">${x.id ? 'Change what was asked, who it is for, or when it is due.' : 'The person you choose sees it on their department’s Tasks board and can start the clock on it.'}</p>
  <form data-form="task" data-dept="${o.dept}"${x.id ? ` data-id="${x.id}"` : ''}>
    <label class="field"><span>What is the task?</span><input class="input" name="title" value="${esc(x.title || '')}" placeholder="e.g. Cut the reel for the Nile Dental opening" required></label>
    <label class="field"><span>Details</span><textarea class="textarea" name="details" placeholder="What exactly is expected, and anything they need to know">${esc(x.details || '')}</textarea></label>
    <div class="two"><label class="field"><span>Send to</span><select class="select" name="assigned_to">${memberOptions(o.members, x.assigned_to)}</select></label>
      <label class="field"><span>Project (optional)</span><select class="select" name="project_id">${projectOptions(o.projects, x.project_id)}</select></label></div>
    <div class="two"><label class="field"><span>Due date</span><input class="input" type="date" name="due_date" value="${x.due_date || ''}"></label>
      <label class="field"><span>Planned time (minutes)</span><input class="input" type="number" min="0" step="15" name="est_minutes" value="${x.est_minutes || ''}" placeholder="e.g. 90"></label></div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Send task'}</button></div></form>`;
}

Object.assign(ACT, {
  'task-new': async (el) => {
    // always read the list fresh: the cached one may predate a project or a person added during this session, and the dialog must offer them
    const d = await api.get(`/api/departments/${el.dataset.dept}/tasks`); TASKS[el.dataset.dept] = d;
    modal(taskForm({ project_id: el.dataset.project ? Number(el.dataset.project) : null }, { dept: el.dataset.dept, members: d.members, projects: d.projects }));
  },
  'task-edit': async (el) => { const o = taskData(el.dataset.id); if (!o) return;
    let d = o.d;
    if (!(d.members || []).length) { d = await api.get(`/api/departments/${o.t.department_id}/tasks`); TASKS[o.t.department_id] = d; }
    modal(taskForm(o.t, { dept: o.t.department_id, members: d.members || [], projects: d.projects || [] })); },
  'task-del': (el) => confirmModal('Remove this task?', 'Its tracked time and notes go with it. This cannot be undone.', 'Remove', async () => { await api.del(`/api/tasks/${el.dataset.id}`); toast('Task removed'); }, true),
  'task-start': async (el) => { await api.post(`/api/tasks/${el.dataset.id}/start`); toast('Clock started'); reload(); },
  'task-stop': async (el) => { await api.post(`/api/tasks/${el.dataset.id}/stop`); toast('Clock stopped'); reload(); },
  'task-submit-one': (el) => modal(`<h2>Submit this task</h2><p class="lead">The lead who sent it will check the work and then complete it or return it with a note.</p>
    <form data-form="task-submit"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Note for the lead (optional)</span><textarea class="textarea" name="note" placeholder="Where the file is, what changed, anything to look at"></textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Submit for review</button></div></form>`),
  'task-verify': (el) => modal(`<h2>Complete this task</h2><p class="lead">Confirm you have checked the work. It is marked completed and the person who did it is told.</p>
    <form data-form="task-verify"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Note (optional)</span><input class="input" name="note" placeholder="e.g. Approved, published on Instagram"></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Complete</button></div></form>`),
  'task-return': (el) => modal(`<h2>Return for changes</h2><p class="lead">The person who submitted it is alerted with your comment.</p>
    <form data-form="task-return"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>What needs to change?</span><textarea class="textarea" name="note" required></textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Return</button></div></form>`),
});

Object.assign(FORM, {
  task: async (f, d) => { const id = f.dataset.id; if (id) await api.patch(`/api/tasks/${id}`, d); else await api.post('/api/tasks', { ...d, department_id: f.dataset.dept }); after(id ? 'Task updated' : 'Task sent'); },
  'task-submit': async (f, d) => { await api.post(`/api/tasks/${d.id}/submit`, { note: d.note }); after('Submitted for review'); },
  'task-verify': async (f, d) => { await api.post(`/api/tasks/${d.id}/verify`, { note: d.note }); after('Task completed'); },
  'task-return': async (f, d) => { await api.post(`/api/tasks/${d.id}/return`, { note: d.note }); after('Returned for changes'); },
});

// ---------------------------------------------------------------- Marketing content calendar
const CHANNEL = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', youtube: 'YouTube', email: 'Email', other: 'Other' };
const CSTAT = { idea: 'Idea', drafting: 'Drafting', scheduled: 'Scheduled', published: 'Published' };
const mktDept = () => S.allDepts.find((d) => (d.modules || []).includes('marketing') && (isOversight() || d.id === S.me.department_id));

export async function calendarView() {
  const dep = mktDept(); if (!dep) return `<div class="panel">${empty('No content calendar', 'The Marketing department has not been set up yet.')}</div>`;
  const d = await api.get(`/api/marketing/calendar?department=${dep.id}&month=${encodeURIComponent(CAL.month)}`); CAL.canEdit = !!d.can_edit;
  const [y, m] = CAL.month.split('-').map(Number); const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // Monday first
  const byDay = {}; (d.items || []).forEach((x) => { const day = Number(String(x.scheduled_date).slice(8, 10)); (byDay[day] = byDay[day] || []).push(x); });
  const monthName = first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const again = (dir) => { const t = new Date(y, m - 1 + dir, 1); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`; };
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<div class="cal-cell blank"></div>');
  const today = new Date();
  for (let day = 1; day <= days; day++) {
    const items = byDay[day] || [];
    const isToday = today.getFullYear() === y && today.getMonth() === m - 1 && today.getDate() === day;
    cells.push(`<div class="cal-cell${isToday ? ' today' : ''}"><span class="cal-day">${day}</span>${items.map((x) => `<button type="button" class="cal-item ${x.status}${x.shared ? '' : ' private'}" data-act="cal-open" data-id="${x.id}" title="${esc(x.title)} — ${CSTAT[x.status]}${x.shared ? '' : ' · only the lead'}">${esc(x.title)}</button>`).join('')}</div>`);
  }
  while (cells.length % 7) cells.push('<div class="cal-cell blank"></div>');
  const legend = Object.entries(CSTAT).map(([k, l]) => `<span class="cal-key"><i class="${k}"></i>${l}</span>`).join('');
  return `<div class="row between wrap mb-16"><div class="row wrap gap-8"><button class="btn sm quiet" data-act="cal-month" data-m="${again(-1)}" aria-label="Previous month">${icon('chevron-left', { dir: true })}</button><b class="cal-month">${monthName}</b><button class="btn sm quiet" data-act="cal-month" data-m="${again(1)}" aria-label="Next month">${icon('chevron-right', { dir: true })}</button></div>
      ${d.can_edit ? `<button class="btn primary" data-act="cal-new">Plan a post</button>` : ''}</div>
    <div class="cal-legend">${legend}<span class="cal-key"><i class="private-dot"></i>Not shared (lead only)</span></div>
    <div class="cal-grid" role="grid" aria-label="Content calendar, ${monthName}"><div class="cal-head" role="row">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => `<span role="columnheader">${x}</span>`).join('')}</div>${cells.join('')}</div>
    ${d.can_edit ? `<p class="hint mt-12">${isOversight() ? 'You see every post here, including the ones not shared with the team.' : 'Only you (the lead) see everything here. A post is shown to the team once you press <b>Share</b> on it.'}</p>` : `<p class="hint mt-12">These are the posts your lead has shared with the team.</p>`}
    ${(d.items || []).length ? `<div class="section-title spaced"><h2>This month</h2><span class="muted">${d.items.length}</span></div><div class="panel list">${d.items.map(calRow).join('')}</div>` : ''}`;
}
const CAL_ITEMS = {}; // id -> item, for the dialogs
function calRow(x) { CAL_ITEMS[x.id] = x; return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap gap-8"><span class="cal-status ${x.status}">${CSTAT[x.status]}</span><span class="ttl" dir="auto">${esc(x.title)}</span>${x.shared ? '' : '<span class="badge2">Not shared</span>'}</div>
      <div class="muted small">${fmtDate(x.scheduled_date)} · ${CHANNEL[x.channel] || esc(x.channel)} · added by <bdi>${esc(x.created_name)}</bdi></div>${x.notes ? `<div class="small text-main mt-4" dir="auto">${esc(x.notes)}</div>` : ''}</div>
    <button class="btn sm quiet" data-act="cal-open" data-id="${x.id}">Open</button></div></div>`; }

function calForm(x, canEdit) { x = x || {}; const ro = canEdit ? '' : ' disabled'; return `<h2>${x.id ? (canEdit ? 'Edit post' : 'Post') : 'Plan a post'}</h2>
  <form data-form="cal"${x.id ? ` data-id="${x.id}"` : ''}>
    <label class="field"><span>Title</span><input class="input" name="title" value="${esc(x.title || '')}" required${ro}></label>
    <div class="two"><label class="field"><span>Date</span><input class="input" type="date" name="scheduled_date" value="${x.scheduled_date || new Date().toISOString().slice(0, 10)}" required${ro}></label>
      <label class="field"><span>Channel</span><select class="select" name="channel"${ro}>${Object.entries(CHANNEL).map(([k, l]) => `<option value="${k}" ${x.channel === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label class="field"><span>Stage</span><select class="select" name="status"${ro}>${Object.entries(CSTAT).map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="field"><span>Notes</span><textarea class="textarea" name="notes"${ro}>${esc(x.notes || '')}</textarea></label>
    ${canEdit ? `<label class="check"><input type="checkbox" name="shared" ${x.shared ? 'checked' : ''}> Share with the team</label>` : '<p class="hint">Only the lead can change this post.</p>'}
    <div class="form-error"></div><div class="form-actions">${canEdit && x.id ? `<button class="btn danger" type="button" data-act="cal-del" data-id="${x.id}">Remove</button>` : ''}<button class="btn" type="button" data-act="modal-close">${canEdit ? 'Cancel' : 'Close'}</button>${canEdit ? `<button class="btn primary" type="submit">${x.id ? 'Save' : 'Add to calendar'}</button>` : ''}</div></form>`; }

Object.assign(ACT, {
  'cal-month': (el) => { CAL.month = el.dataset.m; reload(); },
  'cal-new': () => modal(calForm({}, true)),
  'cal-open': (el) => { const x = CAL_ITEMS[el.dataset.id]; if (!x) return; modal(calForm(x, !!CAL.canEdit)); },
  'cal-del': (el) => confirmModal('Remove this post?', 'It disappears from the calendar for everyone.', 'Remove', async () => { await api.del(`/api/marketing/calendar/${el.dataset.id}`); toast('Post removed'); }, true),
  'exp-dept': (el) => { EXP.dept = el.value; reload(); },
  'exp-del': (el) => confirmModal('Remove this expense?', 'It is removed from the totals.', 'Remove', async () => { await api.del(`/api/expenses/${el.dataset.id}`); toast('Expense removed'); }, true),
});

Object.assign(FORM, {
  cal: async (f, d) => { const id = f.dataset.id; d.shared = !!d.shared; if (id) await api.patch(`/api/marketing/calendar/${id}`, d); else await api.post('/api/marketing/calendar', d); after(id ? 'Post saved' : 'Added to the calendar'); },
  expense: async (f, d) => { await api.post('/api/expenses', d); after('Expense sent'); },
});

// ---------------------------------------------------------------- expenses (the lead's spending board)
// One board, two doors: the Expenses page and the Marketing page's Finance tab. The lead (and the coordinator/CEO) sees the
// department's spending with its totals by product and by project; a member only sends an expense and sees her own rows.
const expMoney = (cur) => (n) => `${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${cur}`;
const expForm = (d) => {
  const cur = d.currency || 'EGP', tasks = d.tasks || [];
  return `<div class="panel"><div class="panel-head"><h3>Add an expense</h3></div><form class="panel-body" data-form="expense">
      ${isOversight() ? `<input type="hidden" name="department_id" value="${d.department_id}">` : ''}
      <div class="two"><label class="field"><span>Product or service</span><input class="input" name="product" placeholder="e.g. Meta ads — October" required></label>
        <label class="field"><span>Amount (${esc(cur)})</span><input class="input" type="number" name="amount" min="0.01" step="0.01" required></label></div>
      <div class="two"><label class="field"><span>Category</span><select class="select" name="category">${(d.categories || ['Other']).map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
        <label class="field"><span>Task (optional)</span><select class="select" name="task_id"><option value="">No task</option>${tasks.map((t) => `<option value="${t.id}">${esc(t.title)}</option>`).join('')}</select></label></div>
      <div class="two"><label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">No project</option>${(d.projects || []).map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Paid to</span><input class="input" name="vendor" placeholder="Vendor or person"></label></div>
      <div class="two"><label class="field"><span>Date</span><input class="input" type="date" name="spent_on" value="${new Date().toISOString().slice(0, 10)}"></label>
        <label class="field"><span>Notes</span><input class="input" name="notes" placeholder="Invoice number, what it covered…"></label></div>
      <p class="hint">Pick a task and the spend is booked to that task and its project.</p>
      <div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Add expense</button></div></form></div>`;
};
const expRows = (rows, money, canDel) => `<div class="panel list">${rows.length ? rows.map((e) => expRow(e, money, canDel)).join('') : empty('No expenses yet', 'Add the first one above.')}</div>`;
const expBars = (title, note, list, money) => {
  const max = Math.max(1, ...list.map((x) => x.amount));
  return `<div class="panel"><div class="panel-head"><h3>${title}</h3><span class="muted tiny">${note}</span></div>
    <div class="panel-body exp-bars">${list.map((x) => `<div class="exp-bar"><div class="row between small"><span dir="auto">${esc(x.name)}</span><b>${money(x.amount)} <span class="muted">(${x.count})</span></b></div>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round(x.amount / max * 100)}%"></div></div>${x.sub ? `<div class="muted tiny">${x.sub}</div>` : ''}</div>`).join('')}</div></div>`;
};
const expBoard = (d) => {
  const money = expMoney(d.currency || 'EGP'), form = expForm(d);
  if (!d.can_manage) {
    return `<div class="cols"><div>${form}</div><div><div class="section-title"><h2>What I sent</h2><span class="muted">${d.rows.length}</span></div>${expRows(d.rows, money, false)}</div></div>`;
  }
  const top = d.products[0];
  const stats = `<div class="stats"><div class="stat"><div class="n">${money(d.totals.amount)}</div><div class="l">Total spent</div></div>
    <div class="stat"><div class="n">${d.totals.count}</div><div class="l">Expenses</div></div>
    <div class="stat"><div class="n">${(d.by_project || []).length}</div><div class="l">Projects charged</div></div>
    <div class="stat"><div class="n">${top ? esc(top.product) : '—'}</div><div class="l">Biggest spend${top ? ' · ' + money(top.amount) : ''}</div></div></div>`;
  const projects = (d.by_project || []).map((x) => ({ name: x.project, amount: x.amount, count: x.count, sub: x.tasks ? `${x.tasks} task${x.tasks > 1 ? 's' : ''} booked` : '' }));
  return `${stats}${projects.length ? expBars('Spending by project', 'each project, and what sits on its tasks', projects, money) : ''}
    ${d.products.length ? expBars('Spending by product', 'every expense in this department', d.products.map((x) => ({ name: x.product, amount: x.amount, count: x.count })), money) : ''}
    <div class="section-title spaced"><h2>All expenses</h2><span class="muted">${d.rows.length}</span></div>${expRows(d.rows, money, true)}
    <div class="section-title spaced"><h2>Add one</h2></div>${form}`;
};
export async function expensesBoard(deptId) {
  const qs = deptId ? `?department=${deptId}` : isOversight() && EXP.dept ? `?department=${EXP.dept}` : '';
  const d = await api.get('/api/expenses' + qs);
  return { d, html: expBoard(d) };
}
VIEWS.expenses = async () => {
  const { d, html } = await expensesBoard();
  const dept = (d.departments || []).find((x) => Number(x.id) === Number(d.department_id)) || {};
  const deptPick = isOversight() ? `<label class="field w-auto"><span>Department</span><select class="select" data-act="exp-dept" aria-label="Department">${(d.departments || []).map((x) => `<option value="${x.id}" ${Number(d.department_id) === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '';
  return { title: 'Expenses', eyebrow: d.can_manage ? 'Spending' : 'My department',
    sub: d.can_manage ? `${dept.name || 'Department'} · the lead adds expenses and tracks them by project and task.` : 'Send what you spent; your lead sees the totals.',
    actions: deptPick, html };
};
const expRow = (e, money, canDel) => `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap gap-8"><span class="ttl" dir="auto">${esc(e.product)}</span><span class="badge2">${esc(e.category)}</span></div>
  <div class="muted small">${money(e.amount)} · ${fmtDate(e.spent_on)} · <bdi>${esc(e.created_name)}</bdi>${e.vendor ? ' · ' + esc(e.vendor) : ''}${e.project_name ? ' · <bdi>' + esc(e.project_name) + '</bdi>' : ''}${e.task_title ? ' · <bdi>' + esc(e.task_title) + '</bdi>' : ''}</div>
  ${e.notes ? `<div class="small text-main mt-4" dir="auto">${esc(e.notes)}</div>` : ''}</div>
  ${canDel ? `<button class="btn sm quiet danger" data-act="exp-del" data-id="${e.id}" aria-label="Remove">${icon('trash')}</button>` : ''}</div></div>`;
