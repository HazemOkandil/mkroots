/* DentFlow projects: the project drawer (stepper, checklist, levels, papers, problems, requests), signing on, submissions and the typed signature. */
import { S, UI, HOOKS, ACT, FORM, modalAria, api, $, $$, modal, confirmModal, closeModal, toast, errToast, reload, after, go, basePath, render, empty, isOversight, modsOf, canMktUI, projectDefaultTab } from './core.js';
import { esc, sigSrc, fmtDate, fmtTime, ago, fmtSize, PHASES, phaseLabel, progressLine, progressBar, STATUS, ROLE, icon, nameKey, cleanName, hasArabic, signedBy } from './format.js';
import { fileRow } from './dept.js';
import { reqRow, escRow, seenOf } from './requests.js';
import { loadFinance, finTabLoading } from './accounting.js';
import { loadShots } from './marketing.js';
import { dropzone, withFile } from './upload.js';
import { drawSignature } from './sign-pad.js';
import { projectTasksTab } from './tasks.js';

// the verified counts of the open project (GET /api/projects/:id)
function projectProgress(d) {
  const latest = (t) => d.submissions.find((s) => s.template_id === t.id); // submissions arrive newest first
  return progressLine({ templates: d.templates.length, verifiedTemplates: d.templates.filter((t) => (latest(t) || {}).status === 'verified').length,
    waiting: d.submissions.filter((s) => s.status === 'submitted').length, verifiedSubmissions: d.submissions.filter((s) => s.status === 'verified').length,
    extraVerified: d.submissions.filter((s) => s.status === 'verified' && !d.templates.some((t) => t.id === s.template_id)).length });
}
// C1 typed signature (Task A6): one box for the full name, the account name as its hint, and a live preview of the name in the handwriting font
// with the stamp line "<name> · <email> · <date> <time>". The preview is a copy of what is typed, so it is hidden from screen readers.
let sigSeq = 0;
const sigStamp = () => { const now = new Date(); return `${S.me.name} · ${S.me.email} · ${fmtDate(now.toISOString())} ${fmtTime(now)}`; };
const sigType = () => { const id = `sig-${++sigSeq}`;
  return `<div class="sig-type"><label class="field"><span>Type your full name to sign</span><input class="input" name="signature_name" type="text" dir="auto" autocomplete="off" autocapitalize="words" spellcheck="false" maxlength="200" aria-describedby="${id}-hint"></label>
    <div class="hint under sig-hint" id="${id}-hint">Your name on Roots: <bdi>${esc(S.me.name)}</bdi></div>
    <div class="sig-preview-live" aria-hidden="true"><div class="sig-name" dir="auto"></div><div class="sig-stamp" dir="auto">${esc(sigStamp())}</div></div></div>`; };
// a signature preview: at least 240x80, and a click shows it larger (spec §5). Under it, "Signed by <name>" from the server (C1 fix round 1, I1):
// typed = the stored typed name (signature_name), account = the account name it falls back to for a drawn 1.1 or demo signature.
const sigPreview = (sig, name, typed) => `<div class="sig-block"><button type="button" class="sig-preview" data-act="sig-view" data-name="${esc(name || '')}" data-by="${esc(typed || name || '')}" aria-label="${name ? 'Show the signature of ' + esc(name) + ' larger' : 'Show the signature larger'}"><img src="${sigSrc(sig)}" alt="${name ? 'Signature of ' + esc(name) : 'Signature'}"></button><div class="sig-by muted tiny">${signedBy(typed, name)}</div></div>`;
// the stored signature inside the submit form: the same box as sigPreview, but not clickable (a click would replace the open form with the large view)
const sigStored = (sig, typed, name) => `<div class="sig-block"><div class="sig-preview static"><img src="${sigSrc(sig)}" alt="Your signature for this project"></div><div class="sig-by muted tiny">${signedBy(typed, name)}</div></div>`;
// "Confirmed with stored signature · <name>, <date> <time>" (decision 12); empty for a drawn signature
const confirmedLine = (s) => (s.signature_source === 'stored' ? `<div class="muted small mt-4">Confirmed with stored signature · <bdi>${esc(s.submitted_by_name)}</bdi>, ${fmtDate(s.submitted_at)} ${fmtTime(s.submitted_at)}</div>` : '');
// the Checklist tab badge: a short count to look at ("3/4"), the full sentence for screen readers and on hover
function checklistBadge(d, full) {
  const latest = (t) => d.submissions.find((s) => s.template_id === t.id);
  const short = d.templates.length ? `${d.templates.filter((t) => (latest(t) || {}).status === 'verified').length}/${d.templates.length}` : String(d.submissions.filter((s) => s.status === 'verified').length);
  return `<span class="count" title="${esc(full)}"><span aria-hidden="true">${short}</span><span class="sr-only">${esc(full)}</span></span>`;
}

export async function openProject(id, tab, silent) {
  // final review F1: only the newest opening draws. An older one still loading (a refresh of the project that was open, say) never puts its
  // project back in the drawer after another was asked for, and the drawer closing (S.projSeq moves, core.js closeDrawer) drops it too.
  const seq = S.projSeq = (S.projSeq || 0) + 1;
  let d;
  try { d = await api.get(`/api/projects/${id}`); } catch (e) {
    if (seq !== S.projSeq) return;
    if (e.status === 403 && !silent) { // a link to another department's project (e.g. a photo request Marketing assigned to us)
      if (canMktUI()) { history.replaceState(null, '', `#/mkt/${id}`); return render(); }
      if (tab === 'shots' && modsOf(S.me.department_id).includes('shots')) { toast('That project belongs to another department — your photo requests are here.'); history.replaceState(null, '', `#/dept/${S.me.department_id}/shots`); return render(); }
    }
    errToast(e); go(basePath()); return;
  }
  if (seq !== S.projSeq) return;
  d.instTags = await instTagsFor(d); // Installation 1.6 Task 13: the site-visit tags (null when there are none to show)
  if (seq !== S.projSeq) return;
  const wasOpen = !!$('#drawer-root').firstChild; if (!wasOpen) S.drawerOpener = document.activeElement;
  // no tab in the address: the coordinator and CEO open on Overview; a department with the Levels tool (Site, Installation, or one added later) on Levels (spec 7.2)
  S.proj = d; S.projTab = tab || (isOversight() ? 'overview' : projectDefaultTab(d.project.department_id));
  const p = d.project, inDept = S.me.department_id === p.department_id, canVer = isOversight() || (S.me.role === 'lead' && inDept), canEdit = canVer;
  const archived = !!p.archived; // an archived project takes no new work: no Sign, Submit or phase stepper (A6)
  const progress = projectProgress(d);
  const pm = d.modules || [];
  const tabsAll = [['overview', 'Overview'], ['work', 'Tasks', (d.tasks || []).filter((t) => t.status !== 'done').length || ''], ['tasks', 'Checklist', '', checklistBadge(d, progress)], ['levels', 'Levels', d.levels.length || ''], ['papers', 'Papers', d.papers.length || ''], ['problems', 'Problems', d.escalations.filter((e) => e.status === 'open').length || ''], ['requests', 'Requests', d.requests.filter((r) => r.status === 'open' || r.status === 'accepted').length || ''], ['shots', 'Photos'], ['finance', 'Finance']];
  const tabs = tabsAll.filter(([k]) => k === 'overview' || (k === 'work' ? pm.includes('tasks_board') : (pm.includes(k) || (k === 'finance' && (isOversight() || modsOf(S.me.department_id).includes('accounting'))))));
  if (!tabs.some((t) => t[0] === S.projTab)) S.projTab = 'overview';
  const phaseIdx = PHASES.findIndex((x) => x[0] === p.phase);
  const root = $('#drawer-root'); const prevScroll = silent && root.querySelector('.drawer-body') ? root.querySelector('.drawer-body').scrollTop : 0;
  const opening = wasOpen ? '' : ' is-opening'; // the drawer slides in once, when it opens; a tab change or a refresh redraws it in place
  root.innerHTML = `<div class="drawer-back${opening}" data-act="drawer-close"></div><aside class="drawer${opening}" role="dialog" aria-modal="${modalAria()}" aria-labelledby="drawer-title" tabindex="-1">
    <button class="btn quiet close" data-act="drawer-close" aria-label="Close">${icon('x')}</button>
    <div class="drawer-head"><div class="row"><i class="dot" style="background:${esc(p.department_color)}"></i><span class="muted small" dir="auto">${esc(p.department_name)}</span></div>
      <h1 id="drawer-title" dir="auto">${esc(p.name)}</h1><div class="doctor" dir="auto">${esc(p.doctor)}</div>
      <div class="progress-text muted small">${esc(progress)}</div>
      ${archived ? `<div class="archived-row"><div class="archived-banner" role="status">Archived</div>${isOversight() ? '<button class="btn sm" data-act="restore-project">Restore</button>' : ''}</div>` : `<div class="stepper" role="group" aria-label="Phase">${PHASES.map(([k, l], i) => {
        // Delivered is guarded both ways (into it and back out of it): only the lead, coordinator or CEO. The step the project is on does nothing.
        const off = k === p.phase || !(inDept || isOversight()) || ((k === 'delivered' || p.phase === 'delivered') && !canEdit);
        return `<button class="step ${i < phaseIdx ? 'done' : ''} ${k === p.phase ? 'current' : ''}" ${off ? 'aria-disabled="true"' : 'data-act="set-phase"'} data-phase="${k}"${k === p.phase ? ' aria-current="step"' : ''}>${l}</button>`; }).join('')}</div>`}
      <div class="tabs">${tabs.map(([k, l, n, badge]) => `<a class="tab ${S.projTab === k ? 'active' : ''}" href="#/project/${p.id}/${k}" ${S.projTab === k ? 'aria-current="page"' : ''}>${l}${badge || (n ? `<span class="count">${n}</span>` : '')}</a>`).join('')}</div></div>
    <div class="drawer-body">${drawerBody(d, S.projTab, { inDept, canVer, canEdit, archived })}</div></aside>`;
  if (silent) root.querySelector('.drawer-body').scrollTop = prevScroll;
  else if (wasOpen) $('.drawer .tab.active', root)?.focus(); else $('.drawer', root).focus();
  UI.tabArrows?.(root);
  HOOKS.majorAlerts?.(root); // C7/C8 (R5): the submissions, problems and requests now drawn are watched; each counts as opened after 1 s in view
  if (S.projTab === 'finance') loadFinance(p.id);
  if (S.projTab === 'shots') loadShots(p.id);
}
function drawerBody(d, tab, o) {
  const p = d.project;
  if (tab === 'work') return projectTasksTab(d, o);
  if (tab === 'overview') {
    const mine = d.members.find((m) => m.user_id === S.me.id);
    return `<div class="kv"><div><div class="n waiting">${d.submissions.filter((s) => s.status === 'submitted').length}</div><div class="l">Awaiting verification</div></div><div><div class="n">${d.submissions.filter((s) => s.status === 'verified').length}</div><div class="l">Verified submissions</div></div><div><div class="n ${d.escalations.some((e) => e.status === 'open') ? 'red' : ''}">${d.escalations.filter((e) => e.status === 'open').length}</div><div class="l">Open problems</div></div></div>
    <div class="section-title"><h2>Project details</h2>${o.canEdit ? `<button class="btn sm" data-act="edit-project">Edit</button>` : ''}</div>
    <div class="detail-box"><dl><dt>Doctor</dt><dd dir="auto">${esc(p.doctor) || '—'}</dd><dt>Department</dt><dd dir="auto">${esc(p.department_name)}</dd><dt>Phase</dt><dd>${phaseLabel(p.phase)}</dd>${feedsMarketing(d.modules) ? `<dt>Job type</dt><dd>${p.job_type === 'lab' ? 'Lab / case job' : 'Clinic fit-out'}</dd>` : ''}<dt>Created</dt><dd>${fmtDate(p.created_at)}${p.created_by_name ? ' by ' + esc(p.created_by_name) : ''}</dd><dt>Details</dt><dd>${esc(p.details) || '<span class="muted">No details yet.</span>'}</dd></dl></div>
    <div class="section-title spaced"><h2>Working on this project</h2>${o.inDept || isOversight() ? `<div class="row">${mine ? `<button class="btn sm quiet" data-act="unsign">Remove my signature</button>` : ''}${o.archived ? '' : `<button class="btn sm ${mine ? '' : 'primary'}" data-act="sign">${mine ? 'Sign again' : 'Sign onto this project'}</button>`}</div>` : ''}</div>
    <div class="panel rows">${d.members.length ? d.members.map((m) => `<div class="member">${sigPreview(m.signature, m.name, m.signature_name)}<div class="grow"><div dir="auto">${esc(m.name)}</div><div class="muted small">${ROLE[m.role]} · signed on ${fmtDate(m.signed_at)}</div></div></div>`).join('') : `<div class="empty">No one has signed on yet.${o.inDept ? ' Your signature here tells the coordinator you are working on it.' : ''}</div>`}</div>`;
  }
  if (tab === 'tasks') {
    const latest = (t) => d.submissions.find((s) => s.template_id === t.id);
    const custom = d.submissions.filter((s) => !s.template_id || !d.templates.some((t) => t.id === s.template_id));
    const total = d.templates.length, done = d.templates.filter((t) => (latest(t) || {}).status === 'verified').length;
    const pct = total ? Math.round(done / total * 100) : 0;
    return `${total ? `<div class="progress-line">${progressBar(pct, `Checklist items verified: ${done} of ${total}`)}<div class="pct">${pct}%</div></div><p class="muted small mb-16">${esc(projectProgress(d))}. A box only fills once a lead, the coordinator or the CEO has checked the work.</p>` : `<p class="muted small mb-16">${esc(projectProgress(d))}. No checklist items are defined for ${esc(p.department_name)} yet${isOversight() ? ' — add them in Setup' : ''}. You can still add submissions below.</p>`}
      <div class="panel rows" data-opens>${d.templates.map((t) => checkRow(t.name, latest(t), t.id, o)).join('')}${custom.map((s) => checkRow(s.name, s, null, o)).join('')}</div>
      ${(o.inDept || isOversight()) && !o.archived ? `<div class="mt-16"><button class="btn primary" data-act="submit-task" data-name="">Add another submission</button></div>` : ''}`;
  }
  if (tab === 'levels') {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    // ruling F9: with no levels yet and a stage template to use (review I-3), the next step is Set up stages (stages.js), the tab's one gold
    // button, and Add level stays, quiet; a department without templates keeps 1.2's gold Add level
    const setup = isOversight() && !o.archived && !d.levels.length && d.stage_templates > 0;
    const rows = d.levels.map((l) => {
      const s = l.start_date ? new Date(l.start_date + 'T00:00:00') : null, e = l.end_date ? new Date(l.end_date + 'T00:00:00') : null;
      const late = e && l.progress < 100 && e < today; let todayPos = null;
      if (s && e && e > s) todayPos = Math.min(100, Math.max(0, (today - s) / (e - s) * 100));
      const tlLabel = `${l.name}: ${l.progress}% done. ${s ? 'Starts ' + fmtDate(l.start_date) : 'No start date'}, ${e ? 'ends ' + fmtDate(l.end_date) : 'no end date'}.${late ? ' Past its end date.' : ''}`;
      // The slider only moves a number on screen. Nothing is sent until Save is pressed on the bar (17.15), so there is no Save button in the row.
      // An archived project takes no new work: the slider and the oversight buttons are not shown (the server answers 409 for them).
      return `<div class="level ${late ? 'late' : ''}"><div class="row between wrap"><div class="grow"><h3 dir="auto">${esc(l.name)}</h3><div class="muted small">${l.updated_by_name ? `Updated by ${esc(l.updated_by_name)}, ${ago(l.updated_at)}` : (l.progress ? 'Progress set by the coordinator' : 'Not started')}${late ? ` · <span class="late-tag">past its end date</span>` : ''}</div></div><div class="pct">${l.progress}%</div></div>
        <div class="timeline" role="img" aria-label="${esc(tlLabel)}"><div class="span"></div><div class="fill" style="width:${l.progress}%"></div>${todayPos != null ? `<div class="today" style="left:${todayPos}%" title="Today"></div>` : ''}</div>
        <div class="timeline-dates"><span>${s ? 'Start ' + fmtDate(l.start_date) : 'No start date'}</span><span>${e ? 'End ' + fmtDate(l.end_date) : 'No end date'}</span></div>
        ${instStageHtml(d, l, o)}
        ${(o.inDept || isOversight()) && !o.archived ? `<div class="row mt-12"><input class="slider grow" type="range" min="0" max="100" step="5" value="${l.progress}" data-level="${l.id}" data-saved="${l.progress}" aria-label="${esc(l.name)} progress"></div>` : ''}
        ${isOversight() && !o.archived ? `<div class="row mt-8"><button class="btn sm quiet" data-act="edit-level" data-id="${l.id}">Edit timeline</button><button class="btn sm quiet danger" data-act="del-level" data-id="${l.id}">Remove</button></div>` : ''}</div>`;
    }).join('');
    // a visit 1 tag with no stage to sit on (a project with no stages yet) shows above the list
    const loose = d.instTags ? (d.instTags.tags || []).filter((t) => t.level_id == null && t.visit === 1).map((t) => instTagBox(t, d)).join('') : '';
    return `${loose ? `<div class="mb-16">${loose}</div>` : ''}${d.levels.length ? `<div class="panel rows">${rows}</div>` : `<div class="panel">${empty('No levels yet', isOversight() ? 'Add the stages of this project with a start and end date. Engineers will update the progress of each one.' : 'The coordinator or CEO will set the levels and timelines for this project.')}</div>`}
      ${isOversight() && !o.archived ? `<div class="row wrap mt-16">${setup ? '<button class="btn primary" data-act="stagesSetup">Set up stages</button>' : ''}<button class="btn ${setup ? 'quiet' : 'primary'}" data-act="add-level">Add level</button></div>` : ''}`;
  }
  // an archived project takes no new papers, problems or requests (A6): the buttons are not shown, the lists stay readable
  if (tab === 'papers') return `${(o.inDept || isOversight()) && !o.archived ? `<div class="mb-16"><button class="btn primary" data-act="upload-paper" data-project="${p.id}">Upload paper</button></div>` : ''}<div class="panel list">${d.papers.length ? d.papers.map((f) => fileRow(f)).join('') : empty('No papers on this project', 'PDFs, photos and site papers uploaded here are visible to your department, the coordinator and the CEO.')}</div>`;
  if (tab === 'problems') return `${(o.inDept || isOversight()) && !o.archived ? `<div class="mb-16"><button class="btn primary" data-act="new-problem" data-project="${p.id}" data-dept="${p.department_id}">Report a problem</button></div>` : ''}<div class="panel list" data-opens>${d.escalations.length ? d.escalations.map((e) => escRow(e, false)).join('') : empty('No problems on this project')}</div>`;
  if (tab === 'shots') return `<div id="shots-tab">${empty('Loading…')}</div>`;
  if (tab === 'finance') return finTabLoading(); // in the accounting language, marked data-loading until loaded
  if (tab === 'requests') return `${(o.inDept || isOversight()) && !o.archived ? `<div class="mb-16"><button class="btn primary" data-act="new-request" data-project="${p.id}" data-from="${p.department_id}">New request</button></div>` : ''}<div class="panel list" data-opens>${d.requests.length ? d.requests.map(reqRow).join('') : empty('No requests on this project')}</div>`;
  return '';
}
// ---------------------------------------------------------------- Installation 1.6 Task 13: the site-visit tag (spec 3.3, 5.18)
// Asked for only while Installation is on and the project belongs to a visit department, and only when the project has the Levels tab. What
// comes back is the tag and nothing else of Installation (C11). A refusal or an error shows no tag: the Levels tab works as before.
async function instTagsFor(d) {
  const p = d.project;
  // oversight knows the departments whose projects may carry it; everyone else only whether their own department's do (fix round 1 M-3)
  const may = isOversight() ? (S.instVisitDepts || []).includes(p.department_id) : !!S.instVisitOwn && p.department_id === S.me.department_id;
  if (!(S.features || []).includes('inst') || !may || !(d.modules || []).includes('levels')) return null;
  try { return await api.get(`/api/inst/project-tags?project=${p.id}`); } catch { return null; }
}
// "Installation visit 1 at site handover (Site handover survey) · Booked Thu 15 Oct 10:00 (Tarek)", "… · Done Thu 15 Oct (Tarek) · 2 points to
// fix", then the points with their location, photos and the request that carries them
function instTagBox(t, d) {
  const head = `Installation visit ${t.visit} ${t.visit === 1 ? 'at site handover' : 'after this stage'}${t.label ? ` (<bdi>${esc(t.label)}</bdi>)` : ''}`;
  const state = [t.status_word, t.when].filter(Boolean).join(' ');
  const line = `${head} · ${esc(state)}${t.engineers.length ? ` (${t.engineers.map((n) => `<bdi>${esc(n)}</bdi>`).join(', ')})` : ''}${t.result_word ? ' · ' + esc(t.result_word) : ''}`;
  const pts = t.points.length ? `<ol class="inst-tag-points">${t.points.map((x) => `<li><span dir="auto">${esc(x.text)}</span>${x.location ? ` — <span dir="auto">${esc(x.location)}</span>` : ''}${x.request_id ? ` · <a href="#/dept/${d.project.department_id}/requests">Request R-${x.request_id}</a>` : ''}
    ${x.photo_ids.length ? `<div class="inst-tag-photos">${x.photo_ids.map((id) => `<a href="/api/inst/photos/${id}/view" target="_blank" rel="noopener"><img class="inst-tag-photo" src="/api/inst/photos/${id}/view" alt="Photo of the point to fix" loading="lazy"></a>`).join('')}</div>` : ''}</li>`).join('')}</ol>` : '';
  return `<div class="inst-tag" role="note">${line}${pts}</div>`;
}
// On one stage: its tags; on the stages after visit 1's stage while visit 1 is still to come, the warning; for oversight only, while the project
// shows "No stage matched" (or its own choice), the per-project control for visit 2 (spec 5.18). No gold: the tag is information.
function instStageHtml(d, l, o) {
  const T = d.instTags; if (!T) return '';
  let h = (T.tags || []).filter((t) => t.level_id === l.id).map((t) => instTagBox(t, d)).join('');
  if (T.visit1_pending && (T.later_stage_ids || []).includes(l.id)) h += '<div class="inst-warn">Installation visit 1 not done yet</div>';
  const ch = T.visit2_choice;
  if (ch && isOversight() && !o.archived && ['no_match', 'project'].includes(ch.how) && ch.level_id !== l.id && (T.tags || []).some((t) => t.visit === 2))
    h += `<div class="row mt-8"><button class="btn sm quiet" data-act="inst-visit2-stage" data-id="${l.id}">Installation visit 2: this stage</button></div>`;
  return h;
}
// Site's warning before it starts a later stage (Q14 a): from 0% to more while visit 1 is still to come. Never a hold: Save anyway saves.
const instWarnsStart = (id, from, to) => { const T = S.proj && S.proj.instTags; return !!T && T.visit1_pending && (T.later_stage_ids || []).includes(Number(id)) && from === 0 && to > 0; };
// The Delivered confirmation's warning (5.18): visit 2 is expected and not done
const instVisit2Open = () => (((S.proj && S.proj.instTags) || {}).tags || []).some((t) => t.visit === 2 && !['Done', 'Not needed'].includes(t.status_word));

function checkRow(name, s, templateId, o) {
  const st = s ? s.status : 'none';
  // Buttons a person cannot use are not shown (spec 7.3): no Verify on your own submission, no "Submit again" on someone else's returned item, and
  // nothing that adds or checks work on an archived project (the server answers 409 for those, A6).
  const own = !!s && s.submitted_by === S.me.id;
  const canSubmit = (o.inDept || isOversight()) && !o.archived && (st === 'none' || (st === 'returned' && own));
  let who = 'Not submitted yet';
  if (st === 'submitted') who = `Submitted by <b>${esc(s.submitted_by_name)}</b>, ${ago(s.submitted_at)} · awaiting verification`;
  if (st === 'verified') who = `Verified by <b>${esc(s.verified_by_name)}</b>, ${fmtDate(s.verified_at)} · submitted by ${esc(s.submitted_by_name)}`;
  if (st === 'returned') who = `Returned by <b>${esc(s.verified_by_name)}</b>, ${ago(s.verified_at)} · submitted by ${esc(s.submitted_by_name)}`;
  return `<div class="cl-item"${s ? ` data-entity="submission:${Number(s.id)}"` : ''}><div class="box ${st}" aria-label="${STATUS[st] || 'Not submitted'}"></div><div class="grow">
    <div class="name ${st}" dir="auto">${esc(name)}</div><div class="who">${who}</div>
    ${s && s.details ? `<div class="details">${esc(s.details)}</div>` : ''}${st === 'returned' && s.note ? `<div class="note">${esc(s.note)}</div>` : ''}${st === 'verified' && s.note ? `<div class="muted small mt-4">${esc(s.note)}</div>` : ''}
    ${s && s.file_id ? `<div class="small mt-8"><a href="/api/files/${s.file_id}/view" target="_blank" rel="noopener" dir="auto">${esc(s.file_name)}</a> <span class="muted">(${fmtSize(s.file_size)})</span></div>` : ''}
    ${s && s.signature && st !== 'returned' ? confirmedLine(s) + sigPreview(s.signature, s.submitted_by_name, s.signature_name) : ''}${s ? seenOf('submission', s) : ''}
    <div class="actions">${canSubmit ? `<button class="btn sm" data-act="submit-task" data-template="${templateId || ''}" data-name="${esc(name)}">${st === 'returned' ? 'Submit again' : 'Submit'}</button>` : ''}
      ${o.canVer && st === 'submitted' && !o.archived ? `${own ? '' : `<button class="btn sm" data-act="verify" data-id="${s.id}">Verify</button>`}<button class="btn sm" data-act="return" data-id="${s.id}">Return</button>` : ''}
      ${s && (isOversight() || (s.submitted_by === S.me.id && st !== 'verified')) ? `<button class="btn sm quiet danger" data-act="del-submission" data-id="${s.id}">Remove</button>` : ''}</div></div></div>`;
}

// ---------------------------------------------------------------- typed signature (C1, Task A6)
// The typed text as it is previewed, checked, drawn and sent: cleanName (format.js, the same code the server stores with) drops invisible
// direction and zero-width marks, unfolds compatibility letters and tidies the spaces (A10, A6 review N1).
const tidy = cleanName;
// The messages about the signature itself: typing again clears them (an unrelated server error stays, U11).
const SIG_MSG = /^Type your (full name|name exactly)|^The signature could not be|^Sign onto this project first/;
function syncSigPreview(input) {
  const box = input.closest('.sig-type'); if (!box) return;
  const name = tidy(input.value), n = box.querySelector('.sig-name');
  n.textContent = name; n.classList.toggle('ar', hasArabic(name));
  box.querySelector('.sig-stamp').textContent = sigStamp();
  input.removeAttribute('aria-invalid');
  const er = input.closest('form')?.querySelector('.form-error'); if (er && SIG_MSG.test(er.textContent)) er.textContent = '';
}
document.addEventListener('input', (ev) => { const t = ev.target; if (t.matches && t.matches('.sig-type input[name=signature_name]')) syncSigPreview(t); });

// The signature PNG (600x200 at 2x, transparent, drawn only once its fonts have loaded) is drawn by sign-pad.js, the one signature
// drawing (Installation spec 11.3 change 10). This wrapper stamps the preview box and passes the box's own colours (pre-flight F2).
async function signaturePng(box, name) {
  const stampEl = box.querySelector('.sig-stamp'), stamp = sigStamp(); stampEl.textContent = stamp;
  return drawSignature(name, stamp, { ink: getComputedStyle(box.querySelector('.sig-name')).color, muted: getComputedStyle(stampEl).color });
}
// The proof for a sign-on or a submission: the typed name, checked against the account name first (nothing is sent on a mismatch), and its PNG.
async function typedSignature(f) {
  const input = f.querySelector('.sig-type input[name=signature_name]'), name = tidy(input.value);
  const refuse = (msg) => { input.setAttribute('aria-invalid', 'true'); throw new Error(msg); };
  if (!nameKey(name)) refuse('Type your full name to sign.');
  if (nameKey(name) !== nameKey(S.me.name)) refuse(`Type your name exactly as it is on your account: ${S.me.name}.`);
  return { signature: await signaturePng(input.closest('.sig-type'), name), signature_name: name };
}

Object.assign(UI, { openProject });

// Final review F1: a project dialog belongs to the project it was opened for (data-project on its form, or the id kept by a confirm). It
// writes to that project only, and only while that project is still the one in the drawer behind it: if another opened there (Back,
// Forward, a typed address), nothing is written and the dialog says so, keeping what was typed.
// Re-review 1: a button inside a project dialog (Archive or Restore in Edit project) belongs to that dialog's project, not to whatever the
// drawer behind it shows now; anywhere else, to the project in the drawer.
const projOfDialog = (el) => { const f = el && el.closest && el.closest('form[data-project]');
  return f ? { id: Number(f.dataset.project), name: f.dataset.projectName } : { id: S.proj.project.id, name: S.proj.project.name }; };
function sameProject(id, name) {
  if (!S.proj || S.proj.project.id !== Number(id)) throw new Error(`Nothing was saved: another project opened behind this window. Press Back to return to ${name}, then save again.`);
  return Number(id);
}
const formProject = (f) => sameProject(f.dataset.project, f.dataset.projectName);

// Clinic fit-out or Lab / case job (decision 16). Only departments that feed Marketing (Photo requests, not Marketing itself) ask; a project with no value counts as a clinic.
const feedsMarketing = (mods) => (mods || []).includes('shots') && !(mods || []).includes('marketing');
const jobTypeField = (selected) => `<div class="field" role="radiogroup" aria-labelledby="jt-label"><span id="jt-label">Job type</span>
    <label class="check"><input type="radio" name="job_type" value="clinic" ${selected === 'clinic' ? 'checked' : ''}>Clinic fit-out</label>
    <label class="check"><input type="radio" name="job_type" value="lab" ${selected === 'lab' ? 'checked' : ''}>Lab / case job</label>
    <div class="hint">A lab / case job gets no site photo requests.</div></div>`;

Object.assign(ACT, {
  'new-project': (el) => modal(`<h2>New project</h2><p class="lead">Once created, the team can sign onto it and submit their work against it.</p><form data-form="add-project"><input type="hidden" name="department_id" value="${el.dataset.dept}">
    <label class="field"><span>Project name</span><input class="input" name="name" placeholder="e.g. Smile Clinic #204" required></label><label class="field"><span>Doctor</span><input class="input" name="doctor" placeholder="Dr. …"></label>
    <label class="field"><span>Details</span><textarea class="textarea" name="details" placeholder="Scope, materials, site address, anything the team needs to know"></textarea></label>
    ${feedsMarketing(modsOf(el.dataset.dept)) ? jobTypeField('') : ''}
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Create project</button></div></form>`),
  'edit-project': () => { const p = S.proj.project; modal(`<h2>Edit project</h2><form data-form="edit-project" data-project="${p.id}" data-project-name="${esc(p.name)}"><label class="field"><span>Project name</span><input class="input" name="name" value="${esc(p.name)}" required></label><label class="field"><span>Doctor</span><input class="input" name="doctor" value="${esc(p.doctor)}"></label><label class="field"><span>Details</span><textarea class="textarea" name="details">${esc(p.details)}</textarea></label>
    ${feedsMarketing(S.proj.modules) ? jobTypeField(p.job_type === 'lab' ? 'lab' : 'clinic') : ''}
    <div class="form-error"></div><div class="form-actions">${isOversight() ? (p.archived ? '<button class="btn" type="button" data-act="restore-project">Restore</button>' : '<button class="btn quiet danger" type="button" data-act="archive-project">Archive</button>') : ''}<span class="grow"></span><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); },
  'archive-project': (el) => { const { id, name } = projOfDialog(el); confirmModal('Archive this project?', 'It disappears from every list. The coordinator or CEO can restore it: Show archived on the department’s Projects tab, open it, then Restore.', 'Archive', async () => { await api.patch(`/api/projects/${sameProject(id, name)}`, { archived: 1 }); toast('Project archived'); go(basePath()); }, true); },
  // A6 restore (coordinator and CEO): the project comes back in the lists and takes new work again
  'restore-project': (el) => { const { id, name } = projOfDialog(el); confirmModal('Restore this project?', 'It comes back in its department’s lists and takes new work again.', 'Restore', async () => { await api.patch(`/api/projects/${sameProject(id, name)}`, { archived: false }); toast('Project restored'); }); },
  'set-phase': async (el) => { if (el.getAttribute('aria-disabled') === 'true' || el.classList.contains('current')) return; const pid = S.proj.project.id, phase = el.dataset.phase;
    const save = async () => { await api.patch(`/api/projects/${pid}`, { phase }); toast('Phase updated'); reload(); };
    if (phase === 'delivered') { // warns, never blocks: lists the checklist items whose latest submission is not verified
      const latest = (t) => S.proj.submissions.find((s) => s.template_id === t.id);
      const open = S.proj.templates.filter((t) => (latest(t) || {}).status !== 'verified').map((t) => esc(t.name));
      return confirmModal(`Mark ${esc(S.proj.project.name)} as Delivered?`, `${instVisit2Open() ? 'Installation visit 2 not done yet. ' : ''}${open.length ? `These checklist items are not verified yet: ${open.join(', ')}. ` : ''}Marketing is notified straight away${S.proj.project.job_type === 'lab' ? '.' : ' and a walkthrough video is requested for this project.'}`, 'Mark delivered', save);
    }
    try { await save(); } catch (e) { errToast(e); } },
  sign: () => modal(`<h2>Sign onto ${esc(S.proj.project.name)}</h2><p class="lead">Your signature tells the coordinator and CEO you are working on this project.</p><form data-form="sign" data-project="${S.proj.project.id}" data-project-name="${esc(S.proj.project.name)}">${sigType()}<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Sign</button></div></form>`),
  unsign: () => { const { id, name } = projOfDialog(); confirmModal('Remove your signature?', 'You will no longer be listed as working on this project.', 'Remove', async () => { await api.del(`/api/projects/${sameProject(id, name)}/sign`); toast('Signature removed'); reload(); }); },
  'submit-task': (el) => { const name = el.dataset.name, tid = el.dataset.template;
    // signed onto this project already: show that signature to confirm with; otherwise (or on request) the typed-name box (C1)
    const mine = (S.proj.members || []).find((m) => m.user_id === S.me.id), stored = mine && sigSrc(mine.signature) ? mine.signature : '';
    modal(`<h2>${name ? 'Submit ' + esc(name) : 'Add a submission'}</h2><p class="lead">${esc(S.proj.project.name)} · ${esc(S.proj.project.doctor)}. ${stored ? 'Confirm with your signature that this is your work; a lead will verify it.' : 'Sign to confirm this is your work; a lead will verify it.'}</p>
    <form data-form="submission" data-sig="${stored ? 'stored' : 'type'}" data-project="${S.proj.project.id}" data-project-name="${esc(S.proj.project.name)}"><input type="hidden" name="template_id" value="${tid || ''}">${name ? '' : `<label class="field"><span>What are you submitting?</span><input class="input" name="name" placeholder="e.g. Revised occlusal scheme" required></label>`}
    <label class="field"><span>Details for this submission</span><textarea class="textarea" name="details" placeholder="Material, shade, version, dimensions, notes"></textarea></label>
    <div class="field"><span>Attach a file (optional)</span>${dropzone('CAD, scan, PDF or photo')}</div>
    <div class="field"><span>Your signature</span>${stored ? `<div class="sig-stored">${sigStored(stored, mine.signature_name, mine.name)}<div class="muted small mt-4">The signature you gave when you signed onto this project.</div></div><div class="sig-slot"></div><div class="mt-8"><button class="btn sm quiet" type="button" data-act="sig-type" data-alt-label="Use my stored signature instead">Type a new signature instead</button></div>` : sigType()}</div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${stored ? 'Confirm with my signature' : 'Submit for verification'}</button></div></form>`, true); },
  // swap between the stored signature and a new typed one (C1); the name box is only there while it is the one being used
  'sig-type': (el) => { const f = el.closest('form'), slot = f.querySelector('.sig-slot'), stored = f.querySelector('.sig-stored'), toType = f.dataset.sig === 'stored'; const other = el.dataset.altLabel;
    f.dataset.sig = toType ? 'type' : 'stored'; stored.classList.toggle('hide', toType);
    slot.innerHTML = toType ? sigType() : '';
    el.dataset.altLabel = el.textContent; el.textContent = other;
    f.querySelector('[type=submit]').textContent = toType ? 'Submit for verification' : 'Confirm with my signature';
    const er = f.querySelector('.form-error'); if (er) er.textContent = '';
    if (toType) slot.querySelector('input[name=signature_name]').focus(); },
  verify: (el) => modal(`<h2>Verify this submission</h2><p class="lead">Confirm you have checked the actual work. The box turns green and it counts as done.</p><form data-form="verify"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Note (optional)</span><input class="input" name="note" placeholder="e.g. Checked against the scan"></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Verify</button></div></form>`),
  return: (el) => modal(`<h2>Return for re-work</h2><form data-form="return"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>What needs to change?</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Return</button></div></form>`),
  'del-submission': (el) => confirmModal('Remove this submission?', 'This cannot be undone.', 'Remove', async () => { await api.del(`/api/submissions/${el.dataset.id}`); toast('Submission removed'); reload(); }, true),
  'add-level': () => modal(`<h2>Add level</h2><p class="lead">A stage of the work with its own progress bar and timeline.</p><form data-form="add-level" data-project="${S.proj.project.id}" data-project-name="${esc(S.proj.project.name)}"><label class="field"><span>Level name</span><input class="input" name="name" placeholder="e.g. MEP rough-in, Floor 2" required></label><div class="two"><label class="field"><span>Start date</span><input class="input" name="start_date" type="date"></label><label class="field"><span>End date</span><input class="input" name="end_date" type="date"></label></div><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Add level</button></div></form>`),
  'edit-level': (el) => { const l = S.proj.levels.find((x) => x.id === Number(el.dataset.id)); modal(`<h2>Edit timeline</h2><form data-form="edit-level"><input type="hidden" name="id" value="${l.id}"><label class="field"><span>Level name</span><input class="input" name="name" value="${esc(l.name)}" required></label><div class="two"><label class="field"><span>Start date</span><input class="input" name="start_date" type="date" value="${l.start_date || ''}"></label><label class="field"><span>End date</span><input class="input" name="end_date" type="date" value="${l.end_date || ''}"></label></div><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); },
  'del-level': (el) => confirmModal('Remove this level?', 'Its progress history is removed with it.', 'Remove', async () => { await api.del(`/api/levels/${el.dataset.id}`); toast('Level removed'); reload(); }, true),
  'sig-view': (el) => { const src = el.querySelector('img')?.getAttribute('src'), name = el.dataset.name; if (!src) return;
    modal(`<h2>${name ? 'Signature of ' + esc(name) : 'Signature'}</h2><img class="sig-large" src="${sigSrc(src)}" alt="${name ? 'Signature of ' + esc(name) : 'Signature'}"><div class="sig-by muted small mt-4">${signedBy(el.dataset.by, name)}</div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button></div>`, true); },
  // The Levels Save bar (17.15). Only Save sends a PATCH (one PATCH, so one set of notifications); runAct ignores a second click while it is in flight.
  'level-save': async () => {
    const input = saveBarInput(); if (!input) { hideSaveBar(); return; }
    const id = input.dataset.level;
    // Installation 1.6 Task 13 (Q14 a): starting a later stage before Installation visit 1 asks first; Save anyway saves it as usual
    if (instWarnsStart(id, Number(input.dataset.saved), Number(input.value))) {
      return confirmModal('Installation has not checked the device points yet. Save anyway?', 'Installation visit 1 is not done yet. Saving is never blocked; the coordinator sees that this stage started first.',
        'Save anyway', () => saveLevel(input, id, false));
    }
    return saveLevel(input, id, true);
  },
  'level-undo': () => { const input = saveBarInput(); if (input) restoreLevel(input); hideSaveBar(); S.dirty = false; input?.focus(); }, // the Undo button disappears: the cursor goes back to the slider
  // Installation 1.6 Task 13 (5.18): oversight picks the stage visit 2 follows on this project, only while "No stage matched"
  'inst-visit2-stage': async (el) => {
    await api.req('PUT', `/api/inst/projects/${S.proj.project.id}/link`, { visit2_level_id: Number(el.dataset.id) });
    toast('Installation visit 2 now follows this stage'); reload();
  },
});
// One PATCH for the Save bar's level; focus: put the cursor back on the redrawn slider (not when a dialog asked first: it closes and redraws itself)
async function saveLevel(input, id, focus) {
  if (pending) pending.saving = true; // while the PATCH is in flight, leaving the tab is not "dropping" the change: no "Not saved" toast
  try { await api.patch(`/api/levels/${id}`, { progress: Number(input.value) }); } // a refusal throws: runAct shows it and the bar stays for another try
  catch (e) { if (pending) pending.saving = false; throw e; }
  hideSaveBar(); S.dirty = false; toast('Progress saved');
  if (!focus) return;
  reload(); // the drawer is redrawn a moment later: the cursor then goes back to the same slider, so a keyboard user is not dropped on the page
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 50));
    const fresh = $(`input[data-level="${id}"]`); if (!fresh || fresh === input) continue; // not redrawn yet (or the tab was left)
    const a = document.activeElement; if (!a || a === document.body) fresh.focus(); // only when nothing else has the cursor
    break;
  }
}
Object.assign(FORM, {
  'add-project': async (f, d) => { const r = await api.post('/api/projects', d); closeModal(); toast('Project created'); go(`#/project/${r.id}`); },
  'edit-project': async (f, d) => { await api.patch(`/api/projects/${formProject(f)}`, d); after('Project updated'); },
  sign: async (f) => { const pid = formProject(f); const proof = await typedSignature(f); await api.post(`/api/projects/${pid}/sign`, proof); after('Signed on'); },
  submission: async (f, d) => {
    const pid = formProject(f); // F1: the project this dialog was opened for, and still the one behind it
    // the stored project signature (the server copies it) or a signature typed now; a wrong name stops here, before the file goes up
    const proof = f.dataset.sig === 'stored' ? { use_project_signature: true } : await typedSignature(f);
    const up = await withFile(f, { kind: 'submission', project: pid });
    await api.post(`/api/projects/${pid}/submissions`, { template_id: d.template_id || null, name: d.name, details: d.details, file_id: up ? up.id : null, ...proof });
    after('Submitted for verification');
  },
  verify: async (f, d) => { await api.post(`/api/submissions/${d.id}/verify`, { note: d.note }); after('Verified'); },
  return: async (f, d) => { await api.post(`/api/submissions/${d.id}/return`, { note: d.note }); after('Returned for re-work'); },
  'add-level': async (f, d) => { await api.post(`/api/projects/${formProject(f)}/levels`, d); after('Level added'); },
  'edit-level': async (f, d) => { await api.patch(`/api/levels/${d.id}`, d); after('Timeline saved'); },
});

// ---------------------------------------------------------------- Levels slider and Save bar (spec 17.15)
// While a slider moves, only its % label follows (the `input` event). When it is let go with a value different from the saved one, a bar asks
// "Save N%?" with Save and Undo. A tap with no movement (pointerdown and pointerup within 4 px) puts the saved value back. Nothing is sent, and nobody
// is notified, until Save. data-saved on the slider holds the value the server has.
const saveBarInput = () => { const b = $('#level-save'); return b && b._input && b._input.isConnected ? b._input : null; };
const showPct = (input) => { const p = input.closest('.level')?.querySelector('.pct'); if (p) p.textContent = input.value + '%'; };
const restoreLevel = (input, value = input.dataset.saved) => { input.value = value; showPct(input); };
const levelName = (input) => (input.closest('.level')?.querySelector('h3')?.textContent || 'This level').trim();
// The bar lives inside the open drawer (the last child of .drawer, fixed to its bottom), so it is part of the dialog's focus trap and reading order: a
// keyboard user reaches Undo and Save with Tab. `pending` remembers the unsaved change even after the drawer has been redrawn or closed.
let barWatch = null, barSize = null, pending = null; // the observers that keep --savebar-h right and notice a redraw; the change waiting for Save
const sizeBar = () => { const b = $('#level-save'); if (b) document.documentElement.style.setProperty('--savebar-h', b.offsetHeight + 'px'); };
export function hideSaveBar() {
  if (barWatch) { barWatch.disconnect(); barWatch = null; } if (barSize) { barSize.disconnect(); barSize = null; }
  pending = null; $('#level-save')?.remove(); document.documentElement.style.removeProperty('--savebar-h');
}
// A pending change that goes away by anything other than Save or Undo (another tab, Close, Escape, a refresh, another level) is never lost silently:
// the slider goes back to its saved value and a short toast says so (Task 26 fix round 1, ruling on I2). No confirm dialog: this happens often.
const notSaved = (p) => { if (S.me) toast(`Not saved: ${p.name} is back to ${p.saved}%`, 'info'); };
function dropPending() {
  const p = pending; if (!p) return;
  if (p.input.isConnected) restoreLevel(p.input);
  hideSaveBar(); S.dirty = false; if (!p.saving) notSaved(p);
}
export function showSaveBar(input, saved) {
  let bar = $('#level-save');
  if (pending && pending.input !== input) { // one pending change at a time: the earlier slider goes back to its saved value, with a notice
    const p = pending; if (p.input.isConnected) restoreLevel(p.input); notSaved(p);
  }
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'level-save'; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
    bar.innerHTML = `<span class="msg"></span><button type="button" class="btn sm quiet" data-act="level-undo">Undo</button><button type="button" class="btn sm" data-act="level-save">Save</button>`;
    (input.closest('.drawer') || document.body).appendChild(bar);
    barSize = new ResizeObserver(sizeBar); barSize.observe(bar);
    barWatch = new MutationObserver(() => { if (pending && !pending.input.isConnected) dropPending(); }); barWatch.observe(document.body, { childList: true, subtree: true }); // the drawer closed or redrew
  }
  const name = levelName(input);
  bar._input = input; bar._saved = saved; pending = { input, name, saved };
  bar.querySelector('.msg').textContent = `Save ${input.value}%?`; // the visible words are fixed; the buttons' names carry the level for a screen reader
  bar.querySelector('[data-act=level-save]').setAttribute('aria-label', `Save ${name} at ${input.value}%`);
  bar.querySelector('[data-act=level-undo]').setAttribute('aria-label', `Undo the change to ${name}`);
  // gold only on one main button per screen: Save is the main button only when nothing else on this screen is
  const scope = input.closest('#drawer-root') || $('#app');
  bar.querySelector('[data-act=level-save]').classList.toggle('primary', !$$('.btn.primary', scope).some((b) => !b.closest('#level-save') && b.getClientRects().length > 0));
  sizeBar(); input.scrollIntoView({ block: 'nearest' });
}
// is the slider's value different from the saved one? then ask; otherwise there is nothing to save
const settleLevel = (input) => {
  const saved = Number(input.dataset.saved);
  if (Number(input.value) !== saved) showSaveBar(input, saved);
  else { if (pending && pending.input === input) hideSaveBar(); if (!pending) S.dirty = false; } // back at the saved value: nothing is waiting, so the page may refresh again
};
const press = {}; // the slider being pressed, where the pointer went down and what the slider held then
document.addEventListener('input', (ev) => { const t = ev.target; if (t.matches && t.matches('input[data-level]')) showPct(t); });
document.addEventListener('pointerdown', (ev) => { const t = ev.target; if (t.matches && t.matches('input[data-level]')) { press.input = t; press.x = ev.clientX; press.y = ev.clientY; press.start = t.value; } }, true); // capture: before the browser moves the thumb
const endPress = (ev) => {
  const t = press.input; press.input = null; if (!t || !t.isConnected) return;
  // A tap (pointerup within 4 px) or a cancelled touch (a scroll the browser took over) changes nothing: the slider goes back to what it held when the
  // pointer went down, which is the saved value, or the still-pending value when a change is waiting on the bar (so a tap never throws that away).
  if (ev.type === 'pointercancel' || Math.hypot(ev.clientX - press.x, ev.clientY - press.y) <= 4) { restoreLevel(t, press.start); settleLevel(t); return; }
  settleLevel(t);
};
document.addEventListener('pointerup', endPress, true); document.addEventListener('pointercancel', endPress, true);
document.addEventListener('change', (ev) => { const t = ev.target; if (t.matches && t.matches('input[data-level]')) settleLevel(t); }); // the keyboard
window.addEventListener('hashchange', () => dropPending()); // another page or tab, or the drawer closing: a pending change is dropped with a notice
