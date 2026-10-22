/* Installation 1.6 (docs/specs/2026-10-12-installation-engineers-design.md): the renderer of the Installation tabs of a department page:
   Jobs (inst_jobs) and Service calls (inst_intake) here, Clinics & devices (inst_register) in inst-register.js. dept.js hands these tabs over
   before it would fetch /api/departments/<id>/workspace (spec 14.5), so they never load the department's logs, projects, requests and papers.
   The server decides who may see what; this page only leaves out what the person cannot use. Task 9 fills Jobs and Service calls:
     #/dept/<inst>/inst_jobs                 the Jobs home (5.1)            gold: I'll take this (the first job of New — to check)
     #/dept/<inst>/inst_jobs?item=<id>       the job page (5.2)             gold: I'll take this while it is New; Write the plan for its checker;
                                                                            for an approver, Approve on the approval card (5.4, Task 10)
     #/dept/<dept>/inst_intake               Service calls (5.9)            gold: New service call
     #/dept/<dept>/inst_intake?item=<id>     one call (the summary view)    gold: Send the answer, while a question for the caller waits
   The New service call (5.8) and Plan installation (6.12) open as dialogs from here, the device page, By project and Calls & visits.
   Names (clinics, doctors, people) sit in a box of their own direction (dir="auto" or <bdi>), so Arabic reads right to left; long ones wrap. */
import { UI, ACT, FORM, S, api, empty, modal, closeModal, confirmModal, toast, go, reload, isOversight, $ } from './core.js';
import { esc, fmtDate, fmtTime, fmtDayTime, ago, icon, seenLine, phaseLabel } from './format.js';
import { deptTabs } from './dept.js';
import { photoField, sendPhotos, formKey, photoTile } from './photo.js';

// The page frame every Installation tab shares: the department's title and its tab strip, then the tab's own body.
// dep: the department as /api/me lists it (S.allDepts), never the workspace.
export const instPage = (dep, tab, body, actions = '') => ({
  eyebrow: 'Department', title: esc(dep.name), actions,
  html: `${deptTabs(dep, tab)}<div class="inst-page" data-tab="${esc(tab)}">${body}</div>`,
});

const TONE = { amber: 'st-waiting', gold: 'st-progress', red: 'st-problem', green: 'st-done', 'blue-grey': 'st-brief' };
const URG_TONE = { 5: 'st-problem', 3: 'st-waiting', 1: 'st-brief' };
const URGENCY = [[5, 'Clinic stopped — can\'t treat patients'], [3, 'Partly working'], [1, 'Can wait']];
const KINDS = [['repair', 'Repair — something is wrong'], ['service', 'Service — routine maintenance'], ['install', 'Install a device (one the doctor asks for)'], ['warranty_check', 'Warranty check'], ['other', 'Other']];
const EVENT = { created: 'Job made', taken: 'Taken', taken_over: 'Taken over', put_back: 'Put back', ask_added: 'Request added', declined: 'Declined', cancelled: 'Cancelled',
  followed_up: 'Same problem again', paper_linked: 'Paper attached', paper_unlinked: 'Paper unlinked', plan_sent: 'Plan sent', plan_approved: 'Plan approved',
  plan_returned: 'Plan returned', plan_declined: 'Plan declined', plan_withdrawn: 'Plan withdrawn', device_added: 'Device added', device_removed: 'Device removed',
  line_added: 'Added to the plan', line_changed: 'Plan line changed', line_state: 'Tools, parts and papers', ask_answered: 'Request answered', parts_ordered: 'Parts ordered' };
const MSG_WORD = { question: 'Question', answer: 'Answer', note: 'Note' };
const FINAL_WORD = /^(Done|Closed|Declined|Cancelled)/;

const badge = (text, cls) => `<span class="badge ${cls}">${esc(text)}</span>`;
const urgBadge = (j) => (j.urgency_word ? badge(j.urgency_word, URG_TONE[j.urgency] || 'st-brief') : '');
const statusBadge = (j) => badge(j.status_word, TONE[j.tone] || 'st-brief');
const txt = (s) => (s ? `<span dir="auto">${esc(s)}</span>` : '');
const day = (s) => (s ? esc(fmtDate(s)) : '');
const tel = (p) => { const n = String(p || '').replace(/[^\d+]/g, ''); return /\d/.test(n) ? `<a href="tel:${esc(n)}" dir="ltr">${esc(p)}</a>` : `<span dir="ltr">${esc(p || '')}</span>`; };
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const sec = (title, inner, extra = '') => `<div class="section-title spaced"><h2>${title}</h2>${extra}</div>${inner}`;
const actionsOf = (...b) => `<div class="row wrap">${b.filter(Boolean).join('')}</div>`;
const formActions = (label, cls = 'primary') => `<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn ${cls}" type="submit">${label}</button></div>`;
// The Installation home department (the one with Jobs): every job link points there (spec 14.9)
export const instHome = () => (S.allDepts.find((d) => (d.modules || []).includes('inst_jobs')) || {}).id;
const jobsBase = () => `#/dept/${instHome()}/inst_jobs`;
const regBase = () => `#/dept/${instHome()}/inst_register`;
const iAmEngineer = () => !!S.me && !isOversight() && S.me.department_id === instHome();

// ---------------------------------------------------------------- the Jobs home (5.1)
const jobCard = (j, { take = false, gold = false, why = '', extra = '' } = {}) => `<div class="item inst-job-card" data-job="${j.id}">
  <div class="row between wrap"><a class="inst-job-link" href="${jobsBase()}?item=${j.id}"><b>${esc(j.no)}</b> · ${esc(j.kind_word)}</a><span class="row wrap inst-tags">${why ? badge(why, why === 'Returned' ? 'st-problem' : 'st-waiting') : ''}${urgBadge(j)}</span></div>
  <div class="inst-name" dir="auto">${esc(j.clinic)}</div>
  <div class="small muted inst-meta">${j.doctor ? txt(j.doctor) + ' · ' : ''}${esc(ago(j.created_at))}${extra}</div>
  ${j.devices.length ? `<div class="small inst-meta">${j.devices.map(txt).join('<br>')}</div>` : ''}
  ${j.asks.length ? `<ul class="inst-asks-short">${j.asks.map((a) => `<li dir="auto">“${esc(a)}”</li>`).join('')}</ul>` : ''}
  <div class="row wrap mt-8">${statusBadge(j)}${take ? `<button class="btn${gold ? ' primary' : ''}" data-act="inst-take" data-id="${j.id}">I'll take this</button>` : ''}</div></div>`;
const group = (title, items, extra = '') => (items ? sec(title, `<div class="panel list">${items}</div>`, extra) : '');
async function homeView(dep) {
  const h = (await api.get('/api/inst/home')).sections || {};
  const list = (arr, f) => (arr && arr.length ? arr.map(f).join('') : '');
  const find = `<form class="filters inst-filters" data-form="inst-job-find" role="search">
    <input class="input" name="q" type="search" placeholder="Find a clinic, doctor, phone or serial" aria-label="Find a clinic, doctor, phone or serial" dir="auto">
    <button class="btn" type="submit">${icon('search')} Find</button></form><div class="panel list hide mb-12" data-find-results></div>`;
  const due = h.due_soon || { warranties: 0, service: 0 };
  const body = find
    + group('Needs you now', list(h.needs_you, (j) => jobCard(j, { why: j.why, extra: j.when ? ' · ' + esc(j.when) : '' })))
    + group('New — to check', list(h.new_jobs, (j, i) => jobCard(j, { take: true, gold: i === 0 })), h.new_jobs && h.new_jobs.length ? `<span class="muted">${plural(h.new_jobs.length, 'job')}</span>` : '')
    + group('My jobs', list(h.my_jobs, (j) => jobCard(j)))
    + group('Coming up', list(h.coming_up, (j) => jobCard(j, { extra: ' · ' + esc(j.when) })))
    + group('Needs another visit', list(h.follow_up, (j) => jobCard(j)))
    + group('Devices to list', list(h.devices_to_list, (p) => `<div class="item row between wrap"><div class="inst-row-main"><a class="inst-name" dir="auto" href="${regBase()}?project=${p.id}">${esc(p.name)}</a>
        <div class="small muted">${txt(p.doctor)}${p.quotation ? ` · <a href="/api/files/${p.quotation.id}/view" target="_blank" rel="noopener"><bdi>${esc(p.quotation.title || p.quotation.original_name)}</bdi></a>` : ''}</div></div>
        <a class="btn sm quiet" href="${regBase()}?add=device&clinic=${p.clinic_id}&project=${p.id}">${icon('plus')} Add device</a></div>`))
    + group('Devices to install', list(h.devices_to_install, (p) => `<div class="item row between wrap"><div class="inst-row-main"><a class="inst-name" dir="auto" href="${regBase()}?project=${p.project_id}">${esc(p.name)}</a>
        <div class="small ${p.passed ? 'inst-passed' : 'muted'}">${plural(p.devices, 'device')} · expected from ${day(p.earliest)}${p.passed ? ' — passed' : ''}</div></div>
        <button class="btn sm quiet" data-act="inst-plan-install" data-project="${p.project_id}">Plan installation</button></div>`))
    + (due.warranties || due.service ? sec('Due soon', `<a class="panel panel-body inst-due" href="${regBase()}">${plural(due.warranties, 'warranty ends', 'warranties end')} within 30 days · ${plural(due.service, 'device')} due for service</a>`) : '');
  const nothing = !['needs_you', 'new_jobs', 'my_jobs', 'coming_up', 'follow_up', 'devices_to_list', 'devices_to_install'].some((k) => h[k] && h[k].length) && !due.warranties && !due.service;
  return instPage(dep, 'inst_jobs', body + (nothing ? `<div class="panel">${empty('No jobs yet', 'Doctors\' calls, service jobs and site visits for Installation will appear here.')}</div>` : ''),
    `<button class="btn" data-act="inst-new-call">${icon('plus')} New job</button>`);
}
// Find (the most-used action when a doctor rings an engineer): clinics, devices and jobs, from the register's search
FORM['inst-job-find'] = async (f, data) => {
  const box = $('#app [data-find-results]'); if (!box) return;
  const qtext = String(data.q || '').trim(); if (!qtext) { box.classList.add('hide'); return; }
  const r = await api.get('/api/inst/search?q=' + encodeURIComponent(qtext));
  const href = (x) => (x.type === 'job' ? `${jobsBase()}?item=${x.id}` : `${regBase()}?${x.type}=${x.id}`);
  box.innerHTML = r.results.length ? r.results.map((x) => `<a class="item clickable inst-row" href="${href(x)}"><div class="inst-row-main"><div class="inst-name" dir="auto">${esc(x.title)}</div><div class="small muted inst-meta" dir="auto">${esc(x.sub || '')}</div></div><span class="small muted">${esc(x.no)}</span></a>`).join('')
    : empty('Nothing found', 'Try a clinic name, a doctor, 6 digits of a phone or a serial.');
  box.classList.remove('hide');
  return false;
};

// ---------------------------------------------------------------- the job page (5.2)
const STEP_HELP = { 1: 'Check', 2: 'Approval', 3: 'Visit', 4: 'Signed', 5: 'Signed' };
const tracker = (j) => `<ol class="inst-steps" aria-label="Steps">${j.steps.map((s, i) => `<li class="${j.step != null && i < j.step ? 'done' : ''}${j.step === i ? ' now' : ''}"${j.step === i ? ' aria-current="step"' : ''}>${esc(s)}</li>`).join('')}</ol>
  ${j.step != null ? `<div class="small muted">Now: <b>${esc(j.step >= 5 ? 'Done' : STEP_HELP[j.step] || j.steps[j.step])}</b></div>` : ''}`;
const deviceBlock = (dv) => `<div class="item inst-job-dev">
  <div class="row between wrap"><a class="inst-name" dir="auto" href="${regBase()}?device=${dv.id}">${esc(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}</a><span class="small muted">${esc(dv.no)}</span></div>
  <div class="small muted inst-meta">${esc(dv.category_label)} · <span dir="auto">${esc(dv.room)}</span>${dv.serial ? ` · <bdi dir="ltr">${esc(dv.serial)}</bdi>` : ' · serial unknown'}</div>
  <div class="row wrap mt-4">${dv.word ? badge(dv.word.word, TONE[dv.word.tone] || 'st-brief') : ''}${dv.agent_only ? badge('Agent only', 'st-waiting') : ''}${dv.not_checked ? badge('Not checked on site yet', 'st-waiting') : ''}${badge(dv.status_word, 'st-brief')}</div>
  <div class="small inst-meta mt-4">${dv.install_date ? `Installed ${day(dv.install_date)}` : dv.expected_install_date ? `Expected install ${day(dv.expected_install_date)}` : ''}${dv.agent_phone ? ` · Agent: ${tel(dv.agent_phone)}` : ''}
    ${dv.last_service_date || dv.next_service_date ? ` · Service: last ${dv.last_service_date ? day(dv.last_service_date) : '—'}, next ${dv.next_service_date ? day(dv.next_service_date) : '—'}` : ''}</div>
  ${dv.warnings.length ? `<ul class="inst-warn">${dv.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
  ${dv.history.length ? `<details class="inst-more"><summary>History</summary><ul class="inst-tl">${dv.history.map((e) => `<li class="inst-tl-item small"><b>${day(e.event_date)}</b> · ${esc(e.action.replace(/_/g, ' '))}${e.note ? ` · <span dir="auto">${esc(e.note)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}</div>`;
const msgRow = (m, { forCaller = false } = {}) => `<div class="item inst-msg${m.mine ? ' mine' : ''}"><div class="row between wrap"><span class="small"><b>${esc(MSG_WORD[m.kind] || m.kind)}</b> · <bdi>${esc(m.by_name || m.by || '')}</bdi>${m.audience === 'sender' && !forCaller ? ' · ' + badge('For the caller', 'st-waiting') : ''}</span><span class="small muted">${esc(fmtDayTime(m.created_at || m.at))}</span></div>
  <div class="inst-msg-body" dir="auto">${esc(m.body)}</div>${m.photos && m.photos.length ? `<div class="photo-list photo-list-sm">${m.photos.map((p) => photoTile(p)).join('')}</div>` : ''}</div>`;
async function jobView(dep, id) {
  const d = await api.get(`/api/inst/jobs/${id}`);
  const j = d.job, c = d.clinic, can = d.can; S.instJob = d;
  const back = `<a class="btn quiet sm mb-12" href="${jobsBase()}">${icon('arrow-left', { dir: true })} Jobs</a>`;
  const head = `<div class="panel panel-body inst-head">
    <div class="row between wrap"><h2 class="inst-title">${esc(j.no)} · ${esc(j.kind_word)} · ${esc(j.urgency_word)}</h2>${statusBadge(j)}</div>
    ${d.tags.length ? `<div class="row wrap mt-8">${d.tags.map((t) => badge(t, t === 'Clinic stopped' || t === 'Repeat fault' ? 'st-problem' : 'st-waiting')).join('')}</div>` : ''}
    <div class="mt-12">${tracker(j)}</div>
    ${j.status === 'cancelled' || j.status === 'declined' ? `<p class="small mt-8">${esc(j.status === 'cancelled' ? 'Cancelled' : 'Declined')} by <bdi>${esc(j.cancelled_by_name)}</bdi>: <span dir="auto">${esc(j.cancel_reason)}</span>${j.sender_note ? ` · Told the doctor: <span dir="auto">${esc(j.sender_note)}</span>` : ''}</p>` : ''}
    <div class="row wrap mt-12">${can.put_back ? `<button class="btn sm" data-act="inst-put-back" data-id="${j.id}">Put it back</button>` : ''}${can.take_over ? `<button class="btn sm" data-act="inst-take-over" data-id="${j.id}">Take over</button>` : ''}
      ${can.again ? `<button class="btn sm" data-act="inst-again" data-id="${j.id}">Same problem again</button>` : ''}
      ${can.cancel || can.decline ? `<span class="inst-apart row wrap">${can.decline ? `<button class="btn sm quiet danger" data-act="inst-decline" data-id="${j.id}">Decline</button>` : ''}${can.cancel ? `<button class="btn sm quiet danger" data-act="inst-cancel" data-id="${j.id}">Cancel job</button>` : ''}</span>` : ''}</div></div>`;
  // 1. the doctor's requests, always first, numbered and quoted
  const asks = d.asks.length ? `<ol class="inst-asks">${d.asks.map((a) => `<li><span dir="auto">“${esc(a.text)}”</span>${a.added_word ? ` <span class="small muted">— ${esc(a.added_word)}</span>` : ''}${a.plan_answer ? `<div class="small muted">Plan: ${esc(ANSWER_WORD[a.plan_answer] || a.plan_answer)}${a.plan_note ? ' · ' + txt(a.plan_note) : ''}</div>` : ''}</li>`).join('')}</ol>`
    : `<p class="muted small">${j.kind === 'install' ? 'No requests from the doctor: this installation comes from the project.' : 'No requests yet.'}</p>`;
  // 2. the clinic and the caller
  const clinic = `<div class="panel panel-body"><a class="inst-name" dir="auto" href="${regBase()}?clinic=${c.id}">${esc(c.name)}</a> <span class="small muted">${esc(c.no)}</span>
    <div class="small">${txt(c.doctor)}${c.area ? ' · ' + txt(c.area) : ''}${c.phone ? ' · ' + tel(c.phone) : ''}${c.map_link ? ` · <a href="${esc(c.map_link)}" target="_blank" rel="noopener noreferrer">Open map ${icon('external')}</a>` : ''}</div>
    ${c.check_details ? `<div class="mt-4">${badge('Check details', 'st-waiting')}</div>` : ''}
    ${d.caller.name || d.caller.phone || d.caller.best_time ? `<div class="small mt-8">Caller: ${txt(d.caller.name)}${d.caller.phone ? ' · ' + tel(d.caller.phone) : ''}${d.caller.best_time ? ` · Best time: ${txt(d.caller.best_time)}` : ''}</div>` : ''}
    ${j.from_department_name ? `<div class="small muted mt-4">Sent by <bdi>${esc(j.created_by_name)}</bdi> (${esc(j.from_department_name)})${d.caller.log_id ? ' · from a Calls & visits entry' : ''}</div>` : j.created_by_name ? `<div class="small muted mt-4">Made by <bdi>${esc(j.created_by_name)}</bdi></div>` : ''}
    ${j.intake_note ? `<div class="small mt-8" dir="auto">Note for the engineers: ${esc(j.intake_note)}</div>` : ''}${j.details ? `<div class="small mt-8 inst-details" dir="auto">${esc(j.details)}</div>` : ''}
    ${d.photos.length ? `<div class="photo-list photo-list-sm">${d.photos.map((p) => photoTile(p)).join('')}</div>` : ''}</div>`;
  const devices = d.devices.length ? `<div class="panel list">${d.devices.map(deviceBlock).join('')}</div>` : `<div class="panel panel-body"><p class="muted small">Not sure which device: the engineer finds out during the check.</p></div>`;
  const p = d.project;
  const project = p ? sec('Linked project', `<div class="panel panel-body"><a class="inst-name" dir="auto" href="${regBase()}?project=${p.id}">${esc(p.name)}</a>
    <div class="small muted">${esc(p.department_name)} · ${esc(phaseLabel(p.phase))}${p.archived ? ' · archived' : ''}</div>
    ${p.stages.length ? `<div class="list mt-8">${p.stages.map((st) => `<div class="item row between wrap small"><span dir="auto">${esc(st.name)}</span><span class="muted">${esc(String(st.progress))}%</span></div>`).join('')}</div>` : ''}
    ${p.papers.length ? `<div class="row wrap mt-8">${p.papers.map((f) => `<a class="btn sm quiet" href="/api/files/${f.id}/view" target="_blank" rel="noopener">${icon('file')} <bdi>${esc(f.title || f.original_name)}</bdi></a>`).join('')}</div>` : ''}</div>`) : '';
  // 8. questions: internal by default; "For the caller" reaches the department that sent the call
  // review C1/M5: the question waiting for this person is the newest question, not their own, with no answer after it in its own audience; the
  // composer then defaults to Answer, to that audience (an answer to the caller goes to the caller; internal is a choice made on purpose)
  const waitingQ = [...d.msgs].reverse().find((m, i, rev) => m.kind === 'question' && !m.mine && !rev.slice(0, i).some((x) => x.kind === 'answer' && x.audience === m.audience));
  const waiting = !!waitingQ, toCaller = !!(can.for_caller && waitingQ && waitingQ.audience === 'sender');
  const thread = `<div class="panel list">${d.msgs.length ? d.msgs.map((m) => msgRow(m)).join('') : '<div class="item muted small">No questions yet.</div>'}
    <form class="item inst-msg-form" data-form="inst-msg" data-id="${j.id}">
      <div class="two"><label class="field"><span>Kind</span><select class="select" name="kind"><option value="question">Question</option><option value="answer"${waiting ? ' selected' : ''}>Answer</option><option value="note">Note</option></select></label>
      ${can.for_caller ? `<label class="field"><span>For</span><select class="select" name="audience" data-audience><option value="internal">Internal — the caller never sees this</option><option value="sender"${toCaller ? ' selected' : ''}>The caller (${esc(j.from_department_name)})</option></select></label>` : '<span></span>'}</div>
      <label class="field"><span>Message</span><textarea class="textarea" name="body" required maxlength="2000" dir="auto"></textarea></label>
      <div class="form-error"></div><div class="row end"><button class="btn" type="submit">Send</button></div></form></div>`;
  const history = `<div class="panel panel-body"><ul class="inst-tl">${d.events.map((e) => `<li class="inst-tl-item small"><b>${esc(fmtDayTime(e.created_at))}</b> · ${esc(EVENT[e.action] || e.action.replace(/_/g, ' '))}${e.by_name ? ` · <bdi>${esc(e.by_name)}</bdi>` : ''}${e.note ? `<div dir="auto">${esc(e.note)}</div>` : ''}</li>`).join('')}</ul></div>`;
  // the approval card (5.4) sits right under the job's head, so it is one scroll from the red banner; when the other approver was faster, a calm line
  const approval = d.card ? approvalCard(d) : d.decided_line ? `<div class="panel panel-body mt-12 inst-decided" role="status">${esc(d.decided_line)}</div>` : '';
  const body = back + head + approval
    + sec('The doctor\'s requests', `<div class="panel panel-body">${asks}</div>`, can.ask ? `<button class="btn sm quiet" data-act="inst-add-ask" data-id="${j.id}">${icon('plus')} Add a request</button>` : '')
    + sec('Clinic', clinic) + sec('Devices', devices) + project
    + planSection(d)
    + sec('Questions', thread) + sec('History', history)
    + (d.seen_by ? `<div class="panel panel-body mt-16">${seenLine(d, `inst_job:${j.id}`) || '<div class="small muted">Seen by: nobody yet</div>'}</div>` : '');
  // the gold button follows the step (5.2): I'll take this while New; Write the plan for the engineer checking it; nothing while it waits (the
  // approver's one gold is Approve, on the card). Start visit and the sign-off arrive with Tasks 11-12.
  const mine = j.taken_by === (S.me && S.me.id);
  const gold = can.take ? `<button class="btn primary" data-act="inst-take" data-id="${j.id}">I'll take this</button>`
    : can.first_plan && !d.plan_state.waiting_plan_id && !d.card ? `<button class="btn${mine ? ' primary' : ''}" data-act="inst-plan-form" data-id="${j.id}">Write the plan</button>` : '';
  return instPage(dep, 'inst_jobs', body, gold);
}
const reasonForm = (form, id, { title, lead = '', label, reasonLabel = 'Why?', caller = false, cls = 'primary' }) => modal(`<h2>${title}</h2><form data-form="${form}" data-id="${id}">${lead ? `<p class="lead">${lead}</p>` : ''}
  <label class="field"><span>${reasonLabel}</span><textarea class="textarea" name="reason" required maxlength="1000" dir="auto"></textarea></label>
  ${caller ? '<label class="field"><span>What to tell the doctor (the caller sees only this line)</span><textarea class="textarea" name="sender_note" maxlength="500" dir="auto"></textarea></label>' : ''}${formActions(label, cls)}</form>`);
const forCaller = () => !!(S.instJob && S.instJob.can && S.instJob.can.for_caller);
ACT['inst-take'] = async (el) => {
  await api.post(`/api/inst/jobs/${el.dataset.id}/take`, {}, formKey(el)); // one item key per button: a double tap is one take (runAct also ignores it)
  toast('You are checking it'); go(`${jobsBase()}?item=${el.dataset.id}`);
};
ACT['inst-put-back'] = (el) => reasonForm('inst-put-back', el.dataset.id, { title: 'Put it back', lead: 'It becomes New again, and the other engineers are alerted.', label: 'Put it back', reasonLabel: 'Note for the others' });
FORM['inst-put-back'] = async (f, data) => { await api.post(`/api/inst/jobs/${f.dataset.id}/put-back`, { note: data.reason }); closeModal(); toast('Put back'); go(jobsBase()); };
ACT['inst-take-over'] = (el) => reasonForm('inst-take-over', el.dataset.id, { title: 'Take over this job', lead: 'You become the engineer checking it. This is recorded in its history.', label: 'Take over', reasonLabel: 'Why?' });
FORM['inst-take-over'] = async (f, data) => { await api.post(`/api/inst/jobs/${f.dataset.id}/take-over`, { note: data.reason }); closeModal(); toast('Taken over'); reload(); };
ACT['inst-cancel'] = (el) => reasonForm('inst-cancel', el.dataset.id, { title: 'Cancel this job', lead: 'Nothing is deleted: the job stays, with who cancelled it and why. Booked visits that have not started are cancelled with it.', label: 'Cancel the job', caller: forCaller() || el.dataset.call === '1', cls: 'danger' });
FORM['inst-cancel'] = async (f, data) => { await api.post(`/api/inst/jobs/${f.dataset.id}/cancel`, { reason: data.reason, sender_note: data.sender_note || '' }); closeModal(); toast('Job cancelled'); reload(); };
ACT['inst-decline'] = (el) => reasonForm('inst-decline', el.dataset.id, { title: 'Decline this job', lead: 'For a call that is not our job. The reason stays inside Installation.', label: 'Decline', caller: forCaller(), cls: 'danger' });
FORM['inst-decline'] = async (f, data) => { await api.post(`/api/inst/jobs/${f.dataset.id}/decline`, { reason: data.reason, sender_note: data.sender_note || '' }); closeModal(); toast('Job declined'); reload(); };
ACT['inst-add-ask'] = (el) => modal(`<h2>Add a request</h2><form data-form="inst-add-ask" data-id="${el.dataset.id}"><p class="lead">Type what the doctor asked for, in their words.</p>
  <label class="field"><span>The doctor's words</span><textarea class="textarea" name="text" required maxlength="500" dir="auto"></textarea></label>${formActions('Add the request')}</form>`);
FORM['inst-add-ask'] = async (f, data) => { await api.post(`/api/inst/jobs/${f.dataset.id}/asks`, { text: data.text }, formKey(f)); closeModal(); toast('Request added'); reload(); };
ACT['inst-again'] = async (el) => { const r = await api.post(`/api/inst/jobs/${el.dataset.id}/again`, {}, formKey(el)); toast(`Opened ${r.no}`); go(`${jobsBase()}?item=${r.id}`); };
FORM['inst-msg'] = async (f, data) => {
  await api.post(`/api/inst/jobs/${f.dataset.id}/messages`, { kind: data.kind, body: data.body, ...(data.audience ? { audience: data.audience } : {}) }, formKey(f));
  toast('Sent'); reload();
};

// ---------------------------------------------------------------- the plan (5.2 items 5-6), the approval card (5.4), the plan form (5.3)
const ANSWER_WORD = { will_do: 'Will do on this visit', cannot: 'Can\'t do', later: 'Later' };
const KIND_NOUN = { tool: 'Tool', part: 'Part', paper: 'Paper' };
const LINE_LOGISTICS = { tool: ['needed', 'packed'], part: ['needed', 'to_order', 'ordered', 'in_hand', 'unavailable'], paper: ['have', 'to_prepare', 'ready'] }; // what a tick may set
const STATE_WORD = { needed: 'Needed', packed: 'Packed', to_order: 'To order', ordered: 'Ordered', in_hand: 'In hand', unavailable: 'Not available', used: 'Used', not_needed: 'Not needed',
  have: 'We have it', to_prepare: 'Office to prepare', ready: 'Ready' };
const STATE_TONE = { in_hand: 'st-done', packed: 'st-done', ready: 'st-done', have: 'st-done', used: 'st-done', unavailable: 'st-problem', not_needed: 'st-brief', ordered: 'st-progress' };
const qtyText = (l) => (l.qty != null ? ` · ${esc(String(l.qty))}${l.unit ? ' ' + esc(l.unit) : ''}` : '');
const answerLine = (a) => `<li><span dir="auto">“${esc(a.text)}”</span><div class="small">${esc(ANSWER_WORD[a.plan_answer] || a.plan_answer)}${a.plan_note ? ' · ' + txt(a.plan_note) : ''}</div></li>`;
const planLines = (lines, sources) => (lines.length ? `<ul class="inst-plan-lines">${lines.map((l) => `<li><span class="small muted">${esc(KIND_NOUN[l.kind])}</span> <span dir="auto">${esc(l.text)}</span>${qtyText(l)}${l.part_no ? ` · <bdi dir="ltr">${esc(l.part_no)}</bdi>` : ''}${l.source ? ` · ${esc((sources[l.source] || l.source))}` : ''}</li>`).join('')}</ul>` : '<p class="small muted">No tools, parts or papers.</p>');
const SOURCE_WORD = { stock: 'Our stock', to_order: 'To order', agent: 'From the agent', clinic: 'The doctor provides', have: 'We have it', office: 'Office to prepare' };
// one version, read-only
function planBlock(p, { open = true } = {}) {
  return `<div class="inst-plan${open ? '' : ' muted'}">
    <div class="row between wrap"><b>Version ${esc(String(p.version))}</b>${badge(p.status_word, p.status === 'approved' ? 'st-done' : p.status === 'sent' ? 'st-waiting' : p.status === 'returned' ? 'st-problem' : 'st-brief')}</div>
    <div class="small muted">By <bdi>${esc(p.author_name)}</bdi> · ${esc(fmtDayTime(p.created_at))}</div>
    ${p.changes.length ? `<ul class="inst-changes small">${p.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    ${p.found ? `<p class="mt-8"><b>Found:</b> <span dir="auto">${esc(p.found)}</span>${p.cause ? ` · <b>Likely cause:</b> <span dir="auto">${esc(p.cause)}</span>` : ''}</p>` : ''}
    ${p.fix ? `<p><b>The fix:</b> <span dir="auto">${esc(p.fix)}</span></p>` : ''}
    <p class="small">${esc(p.outcome_word)}${p.outcome_note ? ' · ' + txt(p.outcome_note) : ''} · Who pays: ${esc(p.cover_word)}${p.price_note ? ' · ' + txt(p.price_note) : ''}</p>
    <p class="small">${p.no_visit ? 'Solved by phone — no visit' : `Visit: ${esc(p.when_word)}${p.duration_hours ? ` (${esc(String(p.duration_hours))} h)` : ''} · ${plural(p.visits_needed, 'visit')}${p.people.length ? ' · ' + p.people.map((x) => `<bdi>${esc(x.name)}</bdi>`).join(' + ') : ''}`}${p.fix_by ? ` · Fully working by ${day(p.fix_by)}` : ''}</p>
    ${planLines(p.lines, SOURCE_WORD)}
    ${p.asks.length ? `<ol class="inst-asks small">${p.asks.map(answerLine).join('')}</ol>` : ''}
    ${p.note_to_approver ? `<p class="small"><b>Note for the approver:</b> <span dir="auto">${esc(p.note_to_approver)}</span></p>` : ''}
    ${p.approval_line ? `<p class="small inst-approval-line">${esc(p.approval_line)}</p>` : ''}
    ${(p.status === 'returned' || p.status === 'declined') && p.decision_note ? `<p class="small"><b>${esc(p.status_word)}:</b> <span dir="auto">${esc(p.decision_note)}</span></p>` : ''}</div>`;
}
// The plan section of the job page: the plan that counts, the waiting change beside it (never instead of it), earlier versions folded, and the live
// tools, parts and papers with their logistics ticks and the parts order
function planSection(d) {
  const j = d.job, can = d.can, st = d.plan_state, plans = d.plans || [];
  if (!plans.length && !can.plan) return '';
  const counts = plans.find((p) => p.id === st.approved_plan_id), waiting = plans.find((p) => p.id === st.waiting_plan_id);
  const shown = counts || plans[0];
  const rest = plans.filter((p) => p !== shown && p !== waiting);
  const actions = [can.withdraw ? `<button class="btn sm quiet" data-act="inst-plan-withdraw" data-id="${st.waiting_plan_id}">Withdraw the plan</button>` : '',
    can.plan && !can.first_plan && !waiting ? `<button class="btn sm quiet" data-act="inst-plan-form" data-id="${j.id}">Change the plan</button>` : ''].join('');
  let html = shown ? `<div class="panel panel-body">${planBlock(shown)}</div>` : `<div class="panel panel-body"><p class="muted small">No plan yet.</p></div>`;
  if (counts && waiting) html += `<div class="panel panel-body mt-8 inst-plan-waiting"><div class="small"><b>Plan change waiting for approval</b></div>${planBlock(waiting)}</div>`;
  if (rest.length) html += `<details class="inst-more mt-8"><summary>Earlier versions (${rest.length})</summary>${rest.map((p) => `<div class="panel panel-body mt-8">${planBlock(p, { open: false })}</div>`).join('')}</details>`;
  const live = (d.lines || []).filter((l) => l.state !== 'not_needed'), gone = (d.lines || []).filter((l) => l.state === 'not_needed');
  const orderable = (l) => l.kind === 'part' && !l.request_id && ['needed', 'to_order', 'unavailable'].includes(l.state);
  if (live.length || gone.length) {
    const row = (l) => `<div class="item inst-line row between wrap">
      <label class="inst-row-main${can.order && orderable(l) ? ' check' : ''}">${can.order && orderable(l) ? `<input type="checkbox" name="order_line" value="${l.id}">` : ''}<span><span class="small muted">${esc(KIND_NOUN[l.kind])}</span> <span dir="auto">${esc(l.text)}</span>${qtyText(l)}${l.part_no ? ` · <bdi dir="ltr">${esc(l.part_no)}</bdi>` : ''}${l.source ? ` · ${esc(SOURCE_WORD[l.source] || l.source)}` : ''}
        ${l.state_note ? `<span class="small muted"> · <span dir="auto">${esc(l.state_note)}</span></span>` : ''}${l.supplier ? `<span class="small muted"> · <bdi>${esc(l.supplier)}</bdi></span>` : ''}${l.expected_date ? `<span class="small muted"> · expected ${day(l.expected_date)}</span>` : ''}${l.request_id ? '<span class="small muted"> · in a parts request</span>' : ''}</span></label>
      <span class="row wrap">${badge(l.state_word, STATE_TONE[l.state] || 'st-waiting')}${can.lines && l.state !== 'not_needed' && l.state !== 'used' ? `<button class="btn sm quiet" type="button" data-act="inst-line-edit" data-id="${l.id}">Update</button>` : ''}</span></div>`;
    const anyOrder = can.order && live.some(orderable);
    html += `<form class="panel list mt-8" data-form="inst-order" data-id="${j.id}"><div class="item"><b>Tools, parts and papers</b> <span class="small muted">of the approved plan</span></div>${live.map(row).join('')}
      ${gone.length ? `<details class="item inst-more"><summary class="small">Not needed (${gone.length})</summary>${gone.map(row).join('')}</details>` : ''}
      ${anyOrder ? '<div class="item"><div class="form-error"></div><div class="row end"><button class="btn sm" type="submit">Order the ticked parts</button></div></div>' : ''}</form>`;
  }
  return sec('The plan', html, actions ? `<span class="row wrap">${actions}</span>` : '');
}
// The approval card (5.4): one scroll, the three ticks, one gold Approve; Return, Ask and Decline are quiet
function approvalCard(d) {
  const k = d.card, ch = k.checks;
  const tick = (name, label, items) => `<label class="check inst-tick"><input type="checkbox" name="${name}"> <span>${esc(label)}${items.length ? `<ul class="small">${items.map((x) => `<li dir="auto">${esc(x)}</li>`).join('')}</ul>` : ''}</span></label>`;
  const devices = k.devices.map((dv) => `<li><span dir="auto">${esc(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}</span> <span class="small muted">${esc(dv.no)}</span> ${badge(dv.word.word, TONE[dv.word.tone] || 'st-brief')}${dv.agent_only ? badge('Agent only', 'st-waiting') : ''}</li>`).join('');
  return `<section class="panel panel-body mt-12 inst-card" data-card="${k.plan_id}" aria-label="Approve this plan">
    <div class="row between wrap"><h2 class="inst-title">${k.change ? 'Approve this change' : 'Approve this plan'}</h2><span class="small muted">Version ${esc(String(k.version))} by <bdi>${esc(k.author_name)}</bdi></span></div>
    <div class="inst-name mt-4" dir="auto">${esc(k.head)}</div>
    ${devices ? `<ul class="inst-card-list">${devices}</ul>` : '<p class="small muted">No device named.</p>'}
    ${k.asks.length ? `<ol class="inst-asks">${k.asks.map(answerLine).join('')}</ol>` : ''}
    ${k.found ? `<p class="mt-8"><b>Found:</b> <span dir="auto">${esc(k.found)}</span></p>` : ''}${k.fix ? `<p><b>The fix:</b> <span dir="auto">${esc(k.fix)}</span></p>` : ''}
    <p>${esc(k.when_word)}${k.due_word ? ` · <span class="${k.due_late ? 'inst-late' : 'muted'}">${esc(k.due_word)}</span>` : ''}</p>
    <p class="small">${esc(k.parts_word)} · ${esc(k.tools_word)} · ${esc(k.papers_word)}</p>
    <p class="small">${esc(k.outcome_word)}${k.outcome_note ? ' · ' + txt(k.outcome_note) : ''} · Who pays: ${esc(k.cover_word)}${k.price_note ? ' · ' + txt(k.price_note) : ''}${k.price_word ? ' · ' + esc(k.price_word) : ''}</p>
    ${k.changes.length ? `<div class="small"><b>What changed:</b> ${k.changes.map(esc).join(' · ')}</div>` : ''}
    ${k.note_to_approver ? `<p class="small"><b>Note:</b> <span dir="auto">${esc(k.note_to_approver)}</span></p>` : ''}
    ${k.also_opened.length ? `<p class="small muted">Also opened by: ${k.also_opened.map((o) => `<bdi>${esc(o.name)}</bdi>${o.role_word ? ` (${esc(o.role_word)})` : ''}, ${esc(fmtTime(o.at))}`).join('; ')}</p>` : ''}
    ${ch.devices_changed ? '<p class="inst-warn-line" role="status">The devices on this job changed — the engineer must send the plan again</p>' : ''}
    ${ch.warranty_changes.length ? tick('warranty_changed_ack', 'Warranty status changed since this plan was written:', ch.warranty_changes) : ''}
    ${ch.warranty_edits.length ? tick('warranty_edits_ack', 'Warranty edited since the last approval:', ch.warranty_edits.map((e) => e.text)) : ''}
    ${ch.agent_only.length ? tick('agent_only_ack', 'I accept this may affect the manufacturer\'s warranty', [`Under the agent's warranty: only the agent may open it (${ch.agent_only.join(', ')})`]) : ''}
    ${k.book_hint ? `<p class="small muted">${esc(k.book_hint)}</p>` : ''}
    <div class="row wrap mt-12 inst-card-actions">${k.can_approve ? `<button class="btn primary" data-act="inst-approve" data-id="${k.plan_id}">Approve</button>` : ''}
      <button class="btn quiet" data-act="inst-plan-return" data-id="${k.plan_id}">Return with a note</button>
      <button class="btn quiet" data-act="inst-plan-ask">Ask</button>
      <span class="inst-apart"><button class="btn quiet danger" data-act="inst-plan-decline" data-id="${k.plan_id}">Decline</button></span></div></section>`;
}
// A decision that came too late (the other approver was faster, or a newer version came): said calmly, then the page shows who decided
// (review M8) a refusal that carries a code (a warranty changed, the devices changed…) redraws the card too, so the tick it needs is there.
// key: the item key of the button or form (review M6: a retried decision gets its first answer back)
async function decidePlan(id, body, key) {
  try { await api.post(`/api/inst/plans/${id}/decide`, body, key); }
  catch (e) {
    if (e.status !== 409) throw e;
    closeModal(); toast(e.message, e.data && e.data.code ? 'err' : 'ok'); reload(); return false;
  }
  return true;
}
ACT['inst-approve'] = async (el) => {
  const card = el.closest('.inst-card'), ack = (n) => !!card.querySelector(`[name=${n}]`)?.checked;
  const missing = [...card.querySelectorAll('.inst-tick input[type=checkbox]')].filter((x) => !x.checked);
  if (missing.length) { missing[0].focus(); throw new Error('Tick each warning first: it says you saw it.'); }
  if (await decidePlan(el.dataset.id, { decision: 'approve', warranty_changed_ack: ack('warranty_changed_ack'), warranty_edits_ack: ack('warranty_edits_ack'), agent_only_ack: ack('agent_only_ack') }, formKey(el))) { toast('Approved'); reload(); }
};
ACT['inst-plan-return'] = (el) => modal(`<h2>Return with a note</h2><form data-form="inst-plan-return" data-id="${el.dataset.id}"><p class="lead">The engineer revises the plan and sends it again.</p>
  <label class="field"><span>Note for the engineer</span><textarea class="textarea" name="note" required maxlength="1000" dir="auto"></textarea></label>${formActions('Return the plan')}</form>`);
FORM['inst-plan-return'] = async (f, data) => { if (await decidePlan(f.dataset.id, { decision: 'return', note: data.note }, formKey(f))) { closeModal(); toast('Returned to the engineer'); reload(); } };
ACT['inst-plan-decline'] = (el) => modal(`<h2>Decline this plan</h2><form data-form="inst-plan-decline" data-id="${el.dataset.id}"><p class="lead">${S.instJob && S.instJob.plan_state.approved_plan_id ? 'Only this change is declined: the job carries on under the approved plan.' : 'The job ends as Declined.'} The reason stays inside Installation.</p>
  <label class="field"><span>Why?</span><textarea class="textarea" name="note" required maxlength="1000" dir="auto"></textarea></label>
  ${forCaller() && !(S.instJob && S.instJob.plan_state.approved_plan_id) ? '<label class="field"><span>What to tell the doctor (the caller sees only this line)</span><textarea class="textarea" name="sender_note" maxlength="500" dir="auto"></textarea></label>' : ''}${formActions('Decline', 'danger')}</form>`);
FORM['inst-plan-decline'] = async (f, data) => { if (await decidePlan(f.dataset.id, { decision: 'decline', note: data.note, sender_note: data.sender_note || '' }, formKey(f))) { closeModal(); toast('Declined'); reload(); } };
// Ask: the question goes in the job's Questions thread (it stays inside Installation unless marked for the caller)
ACT['inst-plan-ask'] = () => { const f = $('#app .inst-msg-form'); if (!f) return; f.querySelector('[name=kind]').value = 'question'; f.scrollIntoView({ block: 'center' }); f.querySelector('[name=body]').focus(); };
ACT['inst-plan-withdraw'] = (el) => confirmModal('Withdraw the plan?', 'It goes back to you to change. Nothing on the job changes.', 'Withdraw', async () => { await api.post(`/api/inst/plans/${el.dataset.id}/withdraw`, {}); toast('Plan withdrawn'); reload(); });
// the logistics of one line: no approval needed (ordered, in hand, packed, ready, not available with a reason)
ACT['inst-line-edit'] = (el) => {
  const l = (S.instJob.lines || []).find((x) => x.id === Number(el.dataset.id)); if (!l) return;
  modal(`<h2>${esc(KIND_NOUN[l.kind])}: <span dir="auto">${esc(l.text)}</span></h2><form data-form="inst-line" data-id="${l.id}">
    <label class="field"><span>State</span><select class="select" name="state">${LINE_LOGISTICS[l.kind].map((s) => `<option value="${s}"${s === l.state ? ' selected' : ''}>${esc(STATE_WORD[s])}</option>`).join('')}</select></label>
    ${l.kind === 'part' ? `<div class="two"><label class="field"><span>Supplier</span><input class="input" name="supplier" maxlength="200" dir="auto" value="${esc(l.supplier || '')}"></label>
      <label class="field"><span>Expected</span><input class="input" type="date" name="expected_date" value="${esc(l.expected_date || '')}"></label></div>` : ''}
    <label class="field"><span>Note (needed for "Not available")</span><input class="input" name="state_note" maxlength="500" dir="auto" value="${esc(l.state_note || '')}"></label>
    <p class="small muted">Anything that changes what was approved (a new line, a larger quantity) needs a new plan version.</p>${formActions('Save')}</form>`);
};
FORM['inst-line'] = async (f, data) => {
  const body = { state: data.state, state_note: data.state_note || '' };
  if (f.querySelector('[name=supplier]')) { body.supplier = data.supplier || ''; body.expected_date = data.expected_date || ''; }
  await api.patch(`/api/inst/job-lines/${f.dataset.id}`, body); closeModal(); toast('Saved'); reload();
};
// the parts order: one ordinary Roots request to the department Setup names (Admin & Reception unless changed)
FORM['inst-order'] = async (f) => {
  const line_ids = [...f.querySelectorAll('[name=order_line]:checked')].map((x) => Number(x.value));
  if (!line_ids.length) throw new Error('Tick the parts to order.');
  await api.post(`/api/inst/jobs/${f.dataset.id}/order-request`, { line_ids }, formKey(f)); toast('Parts request sent'); reload();
};

// The plan form (5.3), filled from the newest version (or the live lines of the approved plan). One gold button: Send plan for approval.
const lineRow = (d, l = {}) => {
  const kind = l.kind || 'tool', src = kind === 'part' ? d.part_sources : kind === 'paper' ? d.paper_sources : [];
  return `<div class="inst-line-row" data-kind="${kind}"${l.line_id ? ` data-line="${l.line_id}"` : ''}>
    <div class="row between wrap"><span class="small muted">${esc(KIND_NOUN[kind])}</span><button class="btn sm quiet" type="button" data-act="inst-plan-del-line" aria-label="Remove this line">${icon('x')}</button></div>
    <div class="two"><label class="field"><span>${kind === 'paper' ? 'The paper' : kind === 'part' ? 'Part' : 'Item'}</span><input class="input" data-f="text" maxlength="200" dir="auto" value="${esc(l.text || '')}"></label>
      ${kind !== 'paper' ? `<div class="two"><label class="field"><span>Quantity</span><input class="input" data-f="qty" inputmode="decimal" dir="ltr" value="${esc(l.qty != null ? String(l.qty) : '1')}"></label>
        <label class="field"><span>Unit</span><select class="select" data-f="unit">${kind === 'tool' ? '<option value="">—</option>' : ''}${d.units.map((u) => `<option${u === (l.unit || (kind === 'part' ? 'piece' : '')) ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select></label></div>` : '<span></span>'}</div>
    ${kind === 'part' ? `<div class="two"><label class="field"><span>Part number</span><input class="input" data-f="part_no" maxlength="80" dir="ltr" value="${esc(l.part_no || '')}"></label>
      <label class="field"><span>For device</span><select class="select" data-f="device_id"><option value="">—</option>${d.clinic_devices.map((dv) => `<option value="${dv.id}"${dv.id === l.device_id ? ' selected' : ''}>${esc(`${dv.no} · ${dv.label}`)}</option>`).join('')}</select></label></div>` : ''}
    ${src.length ? `<label class="field"><span>${kind === 'part' ? 'Comes from' : 'We have it, or the office prepares it'}</span><select class="select" data-f="source">${src.map(([k, w]) => `<option value="${k}"${k === l.source ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>` : ''}</div>`;
};
function openPlanForm(d) {
  const j = d.job, last = d.plans[0], counts = d.plans.find((p) => p.id === d.plan_state.approved_plan_id), first = !d.plan_state.approved_plan_id;
  const from = counts && last && last.status === 'returned' && last.version > counts.version ? last : counts || last || null; // a returned change is revised; else the plan that counts
  // review I1: a returned change is revised from its OWN lines (they keep the live line ids they continue); otherwise the plan that counts gives
  // the live lines; a returned first plan gives its own lines (as new ones: nothing is live yet)
  const lines = from && from !== counts ? from.lines.map((l) => ({ ...l, line_id: counts ? l.line_id : null }))
    : counts ? d.lines.filter((l) => l.state !== 'not_needed').map((l) => ({ ...l, line_id: l.id })) : [];
  const ans = new Map((from ? from.asks : []).map((a) => [a.id, a]));
  const devs = from ? from.devices : d.devices.map((dv) => dv.id), me = S.me.id;
  const people = from && from.people.length ? from.people.map((p) => p.id) : d.engineers.some((e) => e.id === me) ? [me] : [];
  const v = (k, def = '') => esc(from && from[k] != null ? String(from[k]) : def);
  const summary = d.devices.map((dv) => `<li>${esc(dv.no)} · <span dir="auto">${esc(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}</span> · ${esc(dv.word.word)}${dv.last_service_date ? ` · last service ${day(dv.last_service_date)}` : ''}${dv.warnings.length ? ' · ' + dv.warnings.map(esc).join(', ') : ''}</li>`).join('');
  modal(`<h2>${first ? 'The plan' : 'Change the plan'} · ${esc(j.no)}</h2><form data-form="inst-plan" class="inst-plan-form" data-id="${j.id}" data-base="${d.plan_state.current_plan_id || ''}" autocomplete="off">
    ${!first ? '<p class="lead">A change waits for approval beside the approved plan; the job keeps its status and its booked visit until it is approved.</p>' : ''}
    <fieldset class="inst-needs"><legend>What I found</legend>${summary ? `<ul class="small muted inst-plan-summary">${summary}</ul>` : ''}
      <label class="field"><span>What I found</span><textarea class="textarea" name="found" maxlength="2000" dir="auto">${v('found')}</textarea></label>
      <label class="field"><span>Likely cause</span><textarea class="textarea" name="cause" maxlength="2000" dir="auto">${v('cause')}</textarea></label></fieldset>
    <fieldset class="inst-needs"><legend>Devices</legend>${d.clinic_devices.length ? d.clinic_devices.map((dv) => `<label class="check inst-tick"><input type="checkbox" name="device" value="${dv.id}"${devs.includes(dv.id) ? ' checked' : ''}> <span>${esc(dv.no)} · <span dir="auto">${esc(dv.label)}</span>${dv.room ? ` · <span dir="auto">${esc(dv.room)}</span>` : ''}</span></label>`).join('') : '<p class="small muted">No devices recorded at this clinic.</p>'}</fieldset>
    <label class="field"><span>The fix</span><textarea class="textarea" name="fix" maxlength="2000" dir="auto">${v('fix')}</textarea></label>
    <fieldset class="inst-needs"><legend>Expected outcome</legend><div class="row wrap">${d.outcomes.map(([k, w], i) => `<label class="check"><input type="radio" name="outcome" value="${k}"${(from ? from.outcome === k : i === 0) || d.outcomes.length === 1 ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</div>
      <label class="field"><span>Note</span><input class="input" name="outcome_note" maxlength="1000" dir="auto" value="${v('outcome_note')}"></label></fieldset>
    <fieldset class="inst-needs"><legend>Who pays</legend><select class="select" name="cover" aria-label="Who pays">${d.covers.map(([k, w]) => `<option value="${k}"${(from ? from.cover : 'unknown') === k ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select>
      <div class="two"><label class="field"><span>Price note</span><input class="input" name="price_note" maxlength="500" dir="auto" value="${v('price_note')}"></label>
      <label class="field"><span>Price agreed with the doctor?</span><select class="select" name="price_agreed"><option value="">—</option><option value="1"${from && from.price_agreed === 1 ? ' selected' : ''}>Yes</option><option value="0"${from && from.price_agreed === 0 ? ' selected' : ''}>No</option></select></label></div></fieldset>
    <fieldset class="inst-needs"><legend>Timeline</legend>
      ${first ? `<label class="check"><input type="checkbox" name="no_visit"${from && from.no_visit ? ' checked' : ''}> Solved by phone — no visit</label>` : ''}
      <div class="two"><label class="field"><span>Visit date (empty: when the parts arrive)</span><input class="input" type="date" name="visit_date" value="${v('visit_date')}"></label>
        <div class="two"><label class="field"><span>From</span><input class="input" type="time" name="time_from" value="${v('time_from', '10:00')}"></label><label class="field"><span>To</span><input class="input" type="time" name="time_to" value="${v('time_to', '12:00')}"></label></div></div>
      <div class="two"><label class="field"><span>Hours on site</span><input class="input" name="duration_hours" inputmode="decimal" dir="ltr" value="${v('duration_hours', '2')}"></label>
        <label class="field"><span>Number of visits</span><select class="select" name="visits_needed">${[1, 2, 3, 4, 5].map((n) => `<option${(from ? from.visits_needed : 1) === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <label class="field"><span>Clinic fully working by</span><input class="input" type="date" name="fix_by" value="${esc(from && from.fix_by ? from.fix_by : (j.due_by || ''))}"></label></fieldset>
    <fieldset class="inst-needs"><legend>Who should go</legend><div class="row wrap">${d.engineers.map((e) => `<label class="check"><input type="checkbox" name="person" value="${e.id}"${people.includes(e.id) ? ' checked' : ''}> <bdi>${esc(e.id === me ? `${e.name} (me)` : e.name)}</bdi></label>`).join('')}</div></fieldset>
    <fieldset class="inst-needs"><legend>Tools, parts and papers</legend><div data-plan-lines>${lines.map((l) => lineRow(d, l)).join('')}</div>
      <div class="row wrap">${['tool', 'part', 'paper'].map((k) => `<button class="btn sm quiet" type="button" data-act="inst-plan-add-line" data-kind="${k}">${icon('plus')} ${KIND_NOUN[k]}</button>`).join('')}</div></fieldset>
    <fieldset class="inst-needs"><legend>The doctor's requests</legend><div data-plan-asks>${d.asks.map((a) => { const x = ans.get(a.id) || { plan_answer: a.plan_answer || 'will_do', plan_note: a.plan_note || '' };
      return `<div class="inst-plan-ask" data-ask="${a.id}"><div dir="auto">“${esc(a.text)}”${a.added_word ? ` <span class="small muted">— ${esc(a.added_word)}</span>` : ''}</div>
        <div class="row wrap">${Object.entries(ANSWER_WORD).map(([k, w]) => `<label class="check"><input type="radio" name="ans_${a.id}" value="${k}"${x.plan_answer === k ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</div>
        <label class="field"><span>Why (for Can't do and Later)</span><input class="input" name="note_${a.id}" maxlength="500" dir="auto" value="${esc(x.plan_note || '')}"></label></div>`; }).join('') || '<p class="small muted">No requests from the doctor.</p>'}</div>
      ${d.can.ask ? `<button class="btn sm quiet" type="button" data-act="inst-plan-more-ask">${icon('plus')} The doctor asked for something else</button>` : ''}</fieldset>
    <label class="field"><span>Note for the approver</span><textarea class="textarea" name="note_to_approver" maxlength="2000" dir="auto">${v('note_to_approver')}</textarea></label>
    <div class="inst-plan-warn" data-plan-warn role="status"></div>
    ${formActions('Send plan for approval')}</form>`, true);
  planWarnings();
}
// The warnings of 5.3: shown, never blocking
function planWarnings() {
  const f = $('#modal-root .inst-plan-form'), box = f && f.querySelector('[data-plan-warn]'), d = S.instJob; if (!box || !d) return;
  const cover = f.querySelector('[name=cover]').value, ticked = [...f.querySelectorAll('[name=device]:checked')].map((x) => Number(x.value));
  const out = [];
  if (cover !== 'agent_warranty_agent' && d.devices.some((dv) => dv.agent_only && ticked.includes(dv.id))) out.push('Under the agent\'s warranty: only the agent may open it');
  if (cover === 'chargeable' && f.querySelector('[name=price_agreed]').value !== '1') out.push('Price not agreed yet');
  const date = f.querySelector('[name=visit_date]').value, j = d.job;
  if (date && j.due_by && date > j.due_by) out.push(`Visit date is after ${j.due_reason === 'warranty_end' ? 'Check before' : 'Visit by'} (${fmtDate(j.due_by)})`);
  box.innerHTML = out.map((w) => `<p class="inst-warn-line">${esc(w)}</p>`).join('');
}
document.addEventListener('change', (ev) => { if (ev.target instanceof Element && ev.target.closest('#modal-root .inst-plan-form')) planWarnings(); });
ACT['inst-plan-form'] = async (el) => { const d = S.instJob && S.instJob.job.id === Number(el.dataset.id) ? S.instJob : await api.get(`/api/inst/jobs/${el.dataset.id}`); S.instJob = d; openPlanForm(d); };
ACT['inst-plan-add-line'] = (el) => { const box = $('#modal-root [data-plan-lines]'); if (!box || !S.instJob) return; box.insertAdjacentHTML('beforeend', lineRow(S.instJob, { kind: el.dataset.kind })); box.lastElementChild.querySelector('[data-f=text]').focus(); };
ACT['inst-plan-del-line'] = (el) => el.closest('.inst-line-row')?.remove();
ACT['inst-plan-more-ask'] = () => {
  const box = $('#modal-root [data-plan-asks]'); if (!box) return;
  box.insertAdjacentHTML('beforeend', `<div class="inst-plan-ask" data-new-ask><label class="field"><span>The doctor also asked for (added during the check)</span><textarea class="textarea" data-new-text maxlength="500" dir="auto"></textarea></label>
    <div class="row wrap">${Object.entries(ANSWER_WORD).map(([k, w], i) => `<label class="check"><input type="radio" name="ans_new_${box.children.length}" value="${k}"${i === 0 ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</div>
    <label class="field"><span>Why (for Can't do and Later)</span><input class="input" data-new-note maxlength="500" dir="auto"></label></div>`);
  box.lastElementChild.querySelector('textarea').focus();
};
FORM['inst-plan'] = async (f, data) => {
  const jobId = Number(f.dataset.id), val = (el, k) => (el.querySelector(`[data-f=${k}]`) ? el.querySelector(`[data-f=${k}]`).value.trim() : undefined);
  const lines = [...f.querySelectorAll('.inst-line-row')].map((r) => {
    const kind = r.dataset.kind, l = { kind, text: val(r, 'text') };
    if (r.dataset.line) l.line_id = Number(r.dataset.line);
    if (kind !== 'paper') { l.qty = val(r, 'qty'); l.unit = val(r, 'unit') || null; }
    if (kind === 'part') { l.part_no = val(r, 'part_no'); l.device_id = val(r, 'device_id') ? Number(val(r, 'device_id')) : null; }
    if (kind !== 'tool') l.source = val(r, 'source');
    return l;
  });
  // a request the doctor gave during the check call: written first (it is the doctor's own words, live at once), then answered by this plan;
  // its row then counts as an ordinary request, so a second try sends the plan without writing the request again (and its item key is its own)
  for (const n of f.querySelectorAll('[data-new-ask]')) {
    const text = n.querySelector('[data-new-text]').value.trim(); if (!text) { n.remove(); continue; }
    const r = await api.post(`/api/inst/jobs/${jobId}/asks`, { text }, formKey(n));
    n.removeAttribute('data-new-ask'); n.dataset.ask = r.id; n.querySelector('[data-new-text]').readOnly = true;
  }
  const asks = [...f.querySelectorAll('[data-ask]')].map((a) => ({ id: Number(a.dataset.ask), plan_answer: (a.querySelector('input[type=radio]:checked') || {}).value,
    plan_note: (a.querySelector(`[name=note_${a.dataset.ask}]`) || a.querySelector('[data-new-note]')).value.trim() }));
  const noVisit = !!(f.querySelector('[name=no_visit]') && f.querySelector('[name=no_visit]').checked);
  const body = { found: data.found, cause: data.cause, fix: data.fix, outcome: (f.querySelector('[name=outcome]:checked') || {}).value, outcome_note: data.outcome_note, cover: data.cover,
    price_note: data.price_note, price_agreed: data.price_agreed === '' ? null : Number(data.price_agreed), no_visit: noVisit, visit_date: noVisit ? null : data.visit_date || null,
    time_from: noVisit ? null : data.time_from || null, time_to: noVisit ? null : data.time_to || null, duration_hours: noVisit || !data.duration_hours ? null : data.duration_hours,
    visits_needed: Number(data.visits_needed), fix_by: data.fix_by || null, people: noVisit ? [] : [...f.querySelectorAll('[name=person]:checked')].map((x) => Number(x.value)),
    note_to_approver: data.note_to_approver, device_ids: [...f.querySelectorAll('[name=device]:checked')].map((x) => Number(x.value)), lines, asks,
    base_plan_id: f.dataset.base ? Number(f.dataset.base) : null };
  const r = await api.post(`/api/inst/jobs/${jobId}/plans`, body, formKey(f));
  closeModal(); toast(r.status === 'approved' ? 'Plan recorded: no approval needed' : 'Plan sent for approval'); reload();
};

// ---------------------------------------------------------------- Service calls (5.9): Reception's tab
const callBase = (dep) => `#/dept/${dep.id}/inst_intake`;
const callRow = (dep, c) => `<a class="item clickable inst-row" href="${callBase(dep)}?item=${c.id}"><div class="inst-row-main">
    <div class="row wrap"><b>${esc(c.no)}</b><span class="inst-name" dir="auto">${esc(c.clinic)}</span></div>
    <div class="small muted inst-meta">${txt(c.doctor)}${c.doctor ? ' · ' : ''}${esc(c.kind)}${c.visit_when ? ' · ' + esc(c.visit_when) : ''}${c.engineers.length ? ' · ' + c.engineers.map(txt).join(', ') : ''} · ${esc(ago(c.updated_at))}</div>
    ${c.sender_note ? `<div class="small mt-4" dir="auto">${esc(c.sender_note)}</div>` : ''}</div>
  <div class="inst-counts">${c.urgency_word ? badge(c.urgency_word, c.urgency_word === 'Clinic stopped' ? 'st-problem' : 'st-brief') : ''}${badge(c.status_word, FINAL_WORD.test(c.status_word) ? 'st-brief' : 'st-progress')}</div></a>`;
async function callsList(dep) {
  const r = await api.get('/api/inst/calls' + (isOversight() ? `?department=${dep.id}` : ''));
  const body = sec('Calls we sent', `<div class="panel list">${r.calls.length ? r.calls.map((c) => callRow(dep, c)).join('') : empty('No calls sent yet', 'When a doctor calls about a device, pass the call to Installation here and follow it until the visit is done.')}</div>`)
    + (r.finished.length ? sec('Finished (last 30 days)', `<div class="panel list">${r.finished.map((c) => callRow(dep, c)).join('')}</div>`) : '');
  return instPage(dep, 'inst_intake', body, isOversight() ? '' : `<button class="btn primary" data-act="inst-new-call">${icon('plus')} New service call</button>`);
}
async function callView(dep, id) {
  const d = await api.get(`/api/inst/jobs/${id}`);
  if (d.view === 'full') { go(`${jobsBase()}?item=${id}`); return instPage(dep, 'inst_intake', ''); } // oversight reads the job itself
  const c = d.call, open = !FINAL_WORD.test(c.status_word);
  const waiting = (() => { let qi = -1, ai = -1; c.msgs.forEach((m, i) => { if (m.kind === 'question') qi = i; else if (m.kind === 'answer') ai = i; }); return qi > ai; })();
  const back = `<a class="btn quiet sm mb-12" href="${callBase(dep)}">${icon('arrow-left', { dir: true })} Service calls</a>`;
  const head = `<div class="panel panel-body inst-head"><div class="row between wrap"><h2 class="inst-title">${esc(c.no)} · ${esc(c.kind)} · ${esc(c.urgency_word)}</h2>${badge(c.status_word, FINAL_WORD.test(c.status_word) ? 'st-brief' : 'st-progress')}</div>
    <div class="inst-name mt-8" dir="auto">${esc(c.clinic)}</div><div class="small muted">${txt(c.doctor)}</div>
    ${c.visit_when ? `<div class="small mt-8">Visit: ${esc(c.visit_when)}${c.engineers.length ? ' · ' + c.engineers.map(txt).join(', ') : ''}</div>` : c.engineers.length ? `<div class="small mt-8">Engineer: ${c.engineers.map(txt).join(', ')}</div>` : ''}
    ${c.sender_note ? `<div class="mt-8"><b>What to tell the doctor:</b> <span dir="auto">${esc(c.sender_note)}</span></div>` : ''}
    <div class="small muted mt-8">Last update ${esc(ago(c.updated_at))}</div>
    <div class="row wrap mt-12">${open ? `<button class="btn sm" data-act="inst-add-ask" data-id="${c.id}">${icon('plus')} Add a request</button>` : ''}${c.status_word === 'New — to check' ? `<span class="inst-apart"><button class="btn sm quiet danger" data-act="inst-cancel" data-id="${c.id}" data-call="1">Cancel the call</button></span>` : ''}</div></div>`;
  const thread = `<div class="panel list">${c.msgs.length ? c.msgs.map((m) => msgRow({ ...m, created_at: m.at }, { forCaller: true })).join('') : '<div class="item muted small">No questions for the caller.</div>'}
    <form class="item inst-msg-form" data-form="inst-msg" data-id="${c.id}"><input type="hidden" name="kind" value="${waiting ? 'answer' : 'question'}"><input type="hidden" name="audience" value="sender">
      <label class="field"><span>${waiting ? 'Your answer for the engineers' : 'A question for the engineers'}</span><textarea class="textarea" name="body" required maxlength="2000" dir="auto"></textarea></label>
      <div class="form-error"></div><div class="row end"><button class="btn${waiting ? ' primary' : ''}" type="submit">${waiting ? 'Send the answer' : 'Send'}</button></div></form></div>`;
  const body = back + head + sec('Questions for the caller', thread) + (c.seen_by ? `<div class="panel panel-body mt-16">${seenLine(c, `inst_job:${c.id}`) || '<div class="small muted">Seen by: nobody yet</div>'}</div>` : '');
  return instPage(dep, 'inst_intake', body);
}

// ---------------------------------------------------------------- New service call (5.8): one dialog for the coordinator, Reception and engineers
// opts: { clinic_id, device_id, log_id, caller_name, caller_phone, ask } (the device page, a Calls & visits row)
export function openNewCall(opts = {}) {
  const engineer = iAmEngineer();
  modal(`<h2>${engineer ? 'New job' : 'New service call'}</h2><form data-form="inst-new-call" class="inst-call-form" autocomplete="off">
    <input type="hidden" name="clinic_id" value=""><input type="hidden" name="log_id" value="${esc(opts.log_id || '')}">
    <div class="field"><span>Clinic</span><input class="input" type="search" data-call-q placeholder="Name, doctor or phone" aria-label="Find the clinic" dir="auto"></div>
    <div class="list inst-call-results" data-call-results></div>
    <div data-call-picked class="hide"></div>
    <button class="btn sm quiet mb-12" type="button" data-act="inst-call-new-clinic" data-call-newbtn>${icon('plus')} New clinic</button>
    <div class="inst-newclinic hide" data-call-newclinic>
      <div class="two"><label class="field"><span>Clinic name</span><input class="input" name="nc_name" maxlength="200" dir="auto"></label><label class="field"><span>Doctor</span><input class="input" name="nc_doctor" dir="auto"></label></div>
      <div class="two"><label class="field"><span>Phone</span><input class="input" name="nc_phone" type="tel" inputmode="tel" dir="ltr"></label><label class="field"><span>Area</span><input class="input" name="nc_area" dir="auto"></label></div>
      <div class="inst-possible hide" role="status"></div>
      <button class="btn sm" type="button" data-act="inst-call-add-clinic">Add this clinic</button></div>
    <div class="two"><label class="field"><span>Who called</span><input class="input" name="caller_name" dir="auto" value="${esc(opts.caller_name || '')}"></label>
      <label class="field"><span>Phone</span><input class="input" name="caller_phone" type="tel" inputmode="tel" dir="ltr" value="${esc(opts.caller_phone || '')}"></label></div>
    <fieldset class="inst-needs"><legend>What kind</legend><div class="row wrap">${KINDS.map(([k, l], i) => `<label class="check"><input type="radio" name="kind" value="${k}"${i === 0 ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>
    <fieldset class="inst-needs"><legend>How urgent</legend><div class="row wrap">${URGENCY.map(([n, l]) => `<label class="check"><input type="radio" name="urgency" value="${n}"${n === 3 ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>
    <fieldset class="inst-needs"><legend>Which device(s)</legend><div data-call-devices class="inst-call-devices"><p class="small muted">Choose the clinic first.</p></div></fieldset>
    <div data-call-asks><label class="field"><span>The doctor's words</span><textarea class="textarea" name="ask" maxlength="500" dir="auto" placeholder="Type what the doctor said, in their words">${esc(opts.ask || '')}</textarea></label></div>
    <button class="btn sm quiet mb-12" type="button" data-act="inst-call-more-ask">${icon('plus')} Another thing the doctor asked for</button>
    <label class="field"><span>Best time to visit</span><input class="input" name="best_time" maxlength="200" dir="auto"></label>
    ${photoField('intake', { max: 6, label: 'Photos the doctor sent' })}
    <label class="field"><span>Note for the engineers</span><textarea class="textarea" name="intake_note" maxlength="2000" dir="auto"></textarea></label>
    ${formActions(engineer ? 'Open the job and check it' : 'Send to Installation')}</form>`, true);
  if (opts.clinic_id) pickClinic(Number(opts.clinic_id), opts.device_id ? [Number(opts.device_id)] : []);
  setTimeout(() => $('#modal-root [data-call-q]')?.focus(), 0);
}
UI.instNewCall = openNewCall;
ACT['inst-new-call'] = () => openNewCall();
// "Make a service call" on a Calls & visits row (dept.js): the caller, phone and subject filled, and the link kept
ACT['inst-call-from-log'] = (el) => openNewCall({ log_id: el.dataset.log, caller_name: el.dataset.contact, caller_phone: el.dataset.phone, ask: el.dataset.subject });
let callTimer = 0, callSeq = 0;
document.addEventListener('input', (ev) => {
  const inp = ev.target; if (!(inp instanceof HTMLInputElement) || !inp.matches('[data-call-q]')) return;
  clearTimeout(callTimer); callTimer = setTimeout(() => findClinic(inp.value.trim()), 300);
});
async function findClinic(text) {
  const box = $('#modal-root [data-call-results]'); if (!box) return;
  const digits = text.replace(/\D/g, ''), letters = text.replace(/[\d\s\p{P}]/gu, '');
  if (digits.length < 6 && letters.length < 3) { box.innerHTML = ''; return; }
  const seq = ++callSeq; let r;
  try { r = await api.get('/api/inst/lookup?q=' + encodeURIComponent(text)); } catch (e) { if (seq === callSeq) box.innerHTML = `<div class="item small form-error">${esc(e.message)}</div>`; return; }
  if (seq !== callSeq || !box.isConnected) return;
  box.innerHTML = r.clinics.length ? r.clinics.map((c) => `<button type="button" class="item clickable inst-pick" data-act="inst-call-pick" data-id="${c.id}">
      <span class="inst-name" dir="auto">${esc(c.name)}</span><span class="small muted inst-meta">${txt(c.doctor)}${c.area ? ' · ' + txt(c.area) : ''}${c.phone ? ` · <bdi dir="ltr">${esc(c.phone)}</bdi>` : ''}</span></button>`).join('')
    : '<div class="item small muted">No clinic found. Add it with New clinic.</div>';
}
async function pickClinic(id, ticked = []) {
  const f = $('#modal-root .inst-call-form'); if (!f) return;
  const r = await api.get(`/api/inst/lookup?clinic=${id}`); const c = r.clinics[0];
  if (!f.isConnected || !c) return;
  f.querySelector('[name=clinic_id]').value = String(c.id);
  const picked = f.querySelector('[data-call-picked]');
  picked.innerHTML = `<div class="panel panel-body mb-12 inst-picked"><div class="row between wrap"><span class="inst-name" dir="auto">${esc(c.name)}</span><button type="button" class="btn sm quiet" data-act="inst-call-unpick">Change</button></div>
    <div class="small muted">${txt(c.doctor)}${c.area ? ' · ' + txt(c.area) : ''}${c.phone ? ` · <bdi dir="ltr">${esc(c.phone)}</bdi>` : ''}</div></div>`;
  picked.classList.remove('hide');
  f.querySelector('[data-call-results]').innerHTML = '';
  f.querySelector('[data-call-q]').closest('.field').classList.add('hide');
  f.querySelector('[data-call-newclinic]').classList.add('hide'); f.querySelector('[data-call-newbtn]').classList.add('hide');
  // who called: pre-filled from the clinic (5.8) when nothing was typed yet
  const nm = f.querySelector('[name=caller_name]'), ph = f.querySelector('[name=caller_phone]');
  if (!nm.value) nm.value = c.doctor || ''; if (!ph.value) ph.value = c.phone || '';
  const rooms = new Map(); for (const dv of c.devices) { if (!rooms.has(dv.room)) rooms.set(dv.room, []); rooms.get(dv.room).push(dv); }
  f.querySelector('[data-call-devices]').innerHTML = (c.devices.length ? [...rooms].map(([room, list]) => `<div class="inst-room"><div class="small muted" dir="auto">${esc(room || 'No room')}</div>${list.map((dv) => `<label class="check inst-tick"><input type="checkbox" name="device" value="${dv.id}"${ticked.includes(dv.id) ? ' checked' : ''}>
      <span><span dir="auto">${esc(`${dv.category} · ${dv.brand} ${dv.model}`.trim())}</span> <span class="small muted">· In warranty: ${dv.in_warranty ? 'yes' : 'no'}</span></span></label>`).join('')}</div>`).join('') : '<p class="small muted">No devices recorded at this clinic yet.</p>')
    + '<label class="check inst-tick"><input type="checkbox" name="not_sure"> Not sure which device</label>';
}
ACT['inst-call-pick'] = (el) => pickClinic(Number(el.dataset.id));
ACT['inst-call-unpick'] = () => {
  const f = $('#modal-root .inst-call-form'); if (!f) return;
  f.querySelector('[name=clinic_id]').value = ''; f.querySelector('[data-call-picked]').classList.add('hide');
  f.querySelector('[data-call-q]').closest('.field').classList.remove('hide'); f.querySelector('[data-call-newbtn]').classList.remove('hide'); f.querySelector('[data-call-devices]').innerHTML = '<p class="small muted">Choose the clinic first.</p>';
  f.querySelector('[data-call-q]').focus();
};
ACT['inst-call-new-clinic'] = () => { const b = $('#modal-root [data-call-newclinic]'); if (b) { b.classList.toggle('hide'); b.querySelector('[name=nc_name]').focus(); } };
async function addClinic(force) {
  const f = $('#modal-root .inst-call-form'); if (!f) return;
  const v = (n) => f.querySelector(`[name=${n}]`).value.trim(), box = f.querySelector('.inst-possible');
  if (!v('nc_name')) { box.innerHTML = '<p class="small">Fill in the clinic name.</p>'; box.classList.remove('hide'); return; }
  try {
    const r = await api.post('/api/inst/clinics', { name: v('nc_name'), doctor: v('nc_doctor'), phone: v('nc_phone'), area: v('nc_area'), force });
    box.classList.add('hide'); toast(`Added ${r.no}`); await pickClinic(r.id);
  } catch (e) {
    if (e.status !== 409 || !e.data || !Array.isArray(e.data.possible)) { box.innerHTML = `<p class="small">${esc(e.message)}</p>`; box.classList.remove('hide'); return; }
    // the duplicate guard (4.4): "Is it C-7 Capital Dental?" Use this one, or It is a different clinic
    box.innerHTML = `<p class="small">${esc(e.message)}</p><div class="list">${e.data.possible.map((c) => `<div class="item row between wrap"><div class="inst-row-main"><div class="inst-name" dir="auto">${esc(c.name)}</div><div class="small muted">${txt(c.doctor)}${c.phone ? ` · <bdi dir="ltr">${esc(c.phone)}</bdi>` : ''} · C-${c.id}</div></div>
      <button class="btn sm" type="button" data-act="inst-call-pick" data-id="${c.id}">Use this one</button></div>`).join('')}</div><button class="btn sm mt-8" type="button" data-act="inst-call-force-clinic">It is a different clinic</button>`;
    box.classList.remove('hide');
  }
}
ACT['inst-call-add-clinic'] = () => addClinic(false);
ACT['inst-call-force-clinic'] = () => addClinic(true);
ACT['inst-call-more-ask'] = () => {
  const box = $('#modal-root [data-call-asks]'); if (!box) return;
  if (box.querySelectorAll('[name=ask]').length >= 10) { toast('At most 10 requests', 'err'); return; }
  box.insertAdjacentHTML('beforeend', `<label class="field"><span>Another thing the doctor asked for</span><textarea class="textarea" name="ask" maxlength="500" dir="auto"></textarea></label>`);
  [...box.querySelectorAll('[name=ask]')].pop().focus();
};
FORM['inst-new-call'] = async (f, data) => {
  const clinicId = Number(data.clinic_id);
  if (!clinicId) throw new Error('Choose the clinic.');
  const asks = [...f.querySelectorAll('[name=ask]')].map((x) => x.value.trim()).filter(Boolean);
  const devices = f.querySelector('[name=not_sure]')?.checked ? [] : [...f.querySelectorAll('[name=device]:checked')].map((x) => Number(x.value));
  const photo_ids = await sendPhotos(f, clinicId);
  const r = await api.post('/api/inst/jobs', { kind: data.kind, clinic_id: clinicId, urgency: Number(data.urgency), device_ids: devices, asks, caller_name: data.caller_name, caller_phone: data.caller_phone,
    best_time: data.best_time, intake_note: data.intake_note, photo_ids, ...(data.log_id ? { log_id: Number(data.log_id) } : {}) }, formKey(f));
  // "Sent as J-87", and the Seen by line fills in as the engineers open it (asked again every 20 seconds while this stays open)
  const recv = !isOversight() && !iAmEngineer() && S.me.department_id;
  const link = recv ? `#/dept/${S.me.department_id}/inst_intake?item=${r.id}` : `${jobsBase()}?item=${r.id}`;
  const box = $('#modal-root .modal') || $('#modal-root [role=dialog]') || f.parentElement;
  box.innerHTML = `<h2>Sent as ${esc(r.no)}</h2><p class="lead">${iAmEngineer() ? 'You are checking it. The coordinator was told.' : 'Every engineer was alerted.'}</p>
    <div class="inst-sent-seen" data-sent-seen="${r.id}"><div class="small muted">Seen by: nobody yet</div></div>
    <div class="form-actions"><button class="btn" type="button" data-act="inst-sent-close">Close</button><a class="btn primary" href="${link}" data-act="modal-close">Open ${esc(r.no)}</a></div>`;
  watchSeen(r.id);
};
ACT['inst-sent-close'] = () => { closeModal(); reload(); }; // the list under the dialog shows the new call
function watchSeen(id) {
  const tick = async () => {
    if (!document.querySelector(`[data-sent-seen="${id}"]`)) return;
    try {
      const d = await api.get(`/api/inst/jobs/${id}`), line = seenLine(d.view === 'full' ? d : d.call), el = document.querySelector(`[data-sent-seen="${id}"]`);
      if (el && line) el.innerHTML = line;
    } catch { /* asked again later */ }
    if (document.querySelector(`[data-sent-seen="${id}"]`)) setTimeout(tick, 20000);
  };
  setTimeout(tick, 20000);
}
ACT['inst-new-call-device'] = (el) => openNewCall({ clinic_id: el.dataset.clinic, device_id: el.dataset.device }); // the device page's gold "New job for this device"

// ---------------------------------------------------------------- Plan installation (6.12): a project's planned or delivered devices -> one job
export async function openPlanInstall(projectId) {
  const s = await api.get(`/api/inst/projects/${projectId}`);
  const devs = s.devices.filter((dv) => !dv.voided && (dv.status === 'planned' || dv.status === 'delivered'));
  modal(`<h2>Plan installation</h2><form data-form="inst-plan-install" data-project="${s.id}"><p class="lead"><bdi>${esc(s.name)}</bdi>${s.clinic ? ` · <bdi>${esc(s.clinic.name)}</bdi>` : ''}</p>
    <p class="small muted">One installation job for the devices you tick. It needs no doctor's words: it comes from the project. The doctor's requests can still be added.</p>
    <fieldset class="inst-needs"><legend>Devices to install</legend>${devs.length ? devs.map((dv) => `<label class="check inst-tick"><input type="checkbox" name="device" value="${dv.id}"${dv.install_job ? ' disabled' : ' checked'}>
      <span><span dir="auto">${esc(`${dv.no} · ${dv.category_label} · ${dv.brand} ${dv.model}`.trim())}</span> <span class="small muted">· ${esc(dv.status_word)}${dv.expected_install_date ? ` · expected ${day(dv.expected_install_date)}` : ''}${dv.install_job ? ` · already on ${esc(dv.install_job.no)}` : ''}</span></span></label>`).join('') : '<p class="small muted">No planned or delivered devices on this project.</p>'}</fieldset>
    <fieldset class="inst-needs"><legend>How urgent</legend><div class="row wrap">${URGENCY.map(([n, l]) => `<label class="check"><input type="radio" name="urgency" value="${n}"${n === 1 ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>
    <label class="field"><span>The doctor's requests (optional, one per line)</span><textarea class="textarea" name="asks" dir="auto"></textarea></label>
    <label class="field"><span>Details (optional)</span><textarea class="textarea" name="details" maxlength="2000" dir="auto"></textarea></label>
    ${formActions('Make the installation job')}</form>`, true);
}
UI.instPlanInstall = openPlanInstall;
ACT['inst-plan-install'] = (el) => openPlanInstall(Number(el.dataset.project));
FORM['inst-plan-install'] = async (f, data) => {
  const device_ids = [...f.querySelectorAll('[name=device]:checked')].map((x) => Number(x.value));
  if (!device_ids.length) throw new Error('Tick the devices to install.');
  const asks = String(data.asks || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const r = await api.post(`/api/inst/projects/${f.dataset.project}/plan-installation`, { device_ids, asks, details: data.details, urgency: Number(data.urgency) }, formKey(f));
  closeModal(); toast(`Opened ${r.no}`); go(`${jobsBase()}?item=${r.id}`);
};

// ---------------------------------------------------------------- the tabs
async function jobsTab(dep) {
  const qs = new URLSearchParams(S.baseQ || '');
  if (qs.get('item')) return jobView(dep, Number(qs.get('item')));
  return homeView(dep);
}
async function callsTab(dep) {
  const qs = new URLSearchParams(S.baseQ || '');
  if (qs.get('item')) return callView(dep, Number(qs.get('item')));
  return callsList(dep);
}

UI.instTab = (dep, tab) => {
  if (tab === 'inst_jobs') return jobsTab(dep);
  if (tab === 'inst_intake') return callsTab(dep);
  if (tab === 'inst_register' && UI.instRegister) return UI.instRegister(dep);
  return instPage(dep, tab, `<div class="panel">${empty('Nothing to show yet')}</div>`);
};
