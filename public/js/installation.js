/* Installation 1.6 (docs/specs/2026-10-12-installation-engineers-design.md): the renderer of the Installation tabs of a department page:
   Jobs (inst_jobs) and Service calls (inst_intake) here, Clinics & devices (inst_register) in inst-register.js. dept.js hands these tabs over
   before it would fetch /api/departments/<id>/workspace (spec 14.5), so they never load the department's logs, projects, requests and papers.
   The server decides who may see what; this page only leaves out what the person cannot use. Task 9 fills Jobs and Service calls:
     #/dept/<inst>/inst_jobs                 the Jobs home (5.1)            gold: I'll take this (the first job of New — to check)
     #/dept/<inst>/inst_jobs?item=<id>       the job page (5.2)             gold: I'll take this while it is New (the plan arrives with Task 10)
     #/dept/<dept>/inst_intake               Service calls (5.9)            gold: New service call
     #/dept/<dept>/inst_intake?item=<id>     one call (the summary view)    gold: Send the answer, while a question for the caller waits
   The New service call (5.8) and Plan installation (6.12) open as dialogs from here, the device page, By project and Calls & visits.
   Names (clinics, doctors, people) sit in a box of their own direction (dir="auto" or <bdi>), so Arabic reads right to left; long ones wrap. */
import { UI, ACT, FORM, S, api, empty, modal, closeModal, toast, go, reload, isOversight, $ } from './core.js';
import { esc, fmtDate, fmtDayTime, ago, icon, seenLine, phaseLabel } from './format.js';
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
  followed_up: 'Same problem again', paper_linked: 'Paper attached', paper_unlinked: 'Paper unlinked' };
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
  const asks = d.asks.length ? `<ol class="inst-asks">${d.asks.map((a) => `<li><span dir="auto">“${esc(a.text)}”</span>${a.added_word ? ` <span class="small muted">— ${esc(a.added_word)}</span>` : ''}${a.plan_answer ? `<div class="small muted">Plan: ${esc(a.plan_answer.replace(/_/g, ' '))}${a.plan_note ? ' · ' + txt(a.plan_note) : ''}</div>` : ''}</li>`).join('')}</ol>`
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
  const body = back + head
    + sec('The doctor\'s requests', `<div class="panel panel-body">${asks}</div>`, can.ask ? `<button class="btn sm quiet" data-act="inst-add-ask" data-id="${j.id}">${icon('plus')} Add a request</button>` : '')
    + sec('Clinic', clinic) + sec('Devices', devices) + project
    + sec('Questions', thread) + sec('History', history)
    + (d.seen_by ? `<div class="panel panel-body mt-16">${seenLine(d, `inst_job:${j.id}`) || '<div class="small muted">Seen by: nobody yet</div>'}</div>` : '');
  // the gold button follows the step (5.2): I'll take this while New. Write the plan, Start visit and the sign-off arrive with Tasks 10-12.
  const gold = can.take ? `<button class="btn primary" data-act="inst-take" data-id="${j.id}">I'll take this</button>` : '';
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
