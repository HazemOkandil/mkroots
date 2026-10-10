/* DentFlow requests and problems: their rows, and accept, done, decline, report, escalate, resolve and reopen. */
import { S, ACT, FORM, HOOKS, api, $, $$, modal, toast, errToast, reload, after } from './core.js';
import { esc, ago, fmtDate, fmtTime, urgencyMeter, URGENCY, STATUS, ROLE, projectLink, icon, seenLine } from './format.js';
import { dropzone } from './upload.js';

// "Accepted by <name> · 8 Oct 2026 09:05 PM" (spec 17.11). Names go inside <bdi>, the date and time are the fixed Western-digit text.
const stamp = (iso) => (iso ? ` · ${fmtDate(iso)} ${fmtTime(iso)}` : '');
const NOTE_LABEL = { done: 'Done note', declined: 'Decline reason' }; // the note is labelled by the status it was written for
export function reqRow(r) {
  const canHandle = !!r.can_handle; // R3: the server's answer (canHandleRequest); in a department with no lead its members may answer too
  const active = r.status === 'open' || r.status === 'accepted';
  const who = [r.accepted_by_name ? `Accepted by <bdi>${esc(r.accepted_by_name)}</bdi>${stamp(r.accepted_at)}` : '',
    r.done_by_name && (r.status === 'done' || r.status === 'declined') ? `${r.status === 'done' ? 'Done' : 'Declined'} by <bdi>${esc(r.done_by_name)}</bdi>${stamp(r.resolved_at)}` : ''].filter(Boolean);
  return `<div class="item" data-entity="request:${Number(r.id)}"><div class="row between wrap"><div class="grow">
    <div class="row wrap">${urgencyMeter(r.urgency)}<span class="ttl" dir="auto">${esc(r.title)}</span><span class="status ${r.status}">${STATUS[r.status]}</span></div>
    <div class="muted small"><bdi>${esc(r.from_name)}</bdi> asked <bdi>${esc(r.to_name)}</bdi>${r.tagged_name ? ` (<bdi>${esc(r.tagged_name)}</bdi>)` : ''}${r.project_name ? ` · ${projectLink(r.project_name, r.project_id, 'requests', r.project_visible)}` : ''} · <bdi>${esc(r.created_by_name)}</bdi>, ${ago(r.created_at)}</div>
    ${r.details ? `<div class="small text-main mt-8" dir="auto">${esc(r.details)}</div>` : ''}${who.length ? `<div class="small muted mt-4">${who.join(' · ')}</div>` : ''}${r.response ? `<div class="small muted mt-4" dir="auto">${NOTE_LABEL[r.status] || 'Response'}: ${esc(r.response)}</div>` : ''}${r.status === 'done' && r.done_file ? `<div class="small mt-4">${icon('file')} ${r.done_file.can_open ? `<a href="/api/files/${r.done_file.id}/download" dir="auto">${esc(r.done_file.original_name)}</a>` : `<span dir="auto">${esc(r.done_file.original_name)}</span>`}</div>` : ''}${seenOf('request', r)}</div>
    ${canHandle && active ? `<div class="row">${r.status === 'open' ? `<button class="btn sm" data-act="req-status" data-id="${r.id}" data-status="accepted">Accept</button>` : ''}<button class="btn sm" data-act="req-done" data-id="${r.id}">Mark done</button><button class="btn sm quiet danger" data-act="req-decline" data-id="${r.id}">Decline</button></div>` : ''}
  </div></div>`;
}
export function escRow(e, showDept) {
  const can = !!e.can_resolve; // I1: the server's answer (canResolveProblem); in a department with no lead its members may resolve too
  return `<div class="item" data-entity="problem:${Number(e.id)}"><div class="row between wrap"><div class="grow">
    <div class="row wrap">${urgencyMeter(e.urgency)}<span class="ttl" dir="auto">${esc(e.title)}</span><span class="status ${e.status} problem">${STATUS[e.status]}</span></div>
    <div class="muted small">${showDept && e.department_name ? '<bdi>' + esc(e.department_name) + '</bdi> · ' : ''}${e.project_name ? `${projectLink(e.project_name, e.project_id, 'problems', e.project_visible)} · ` : ''}${e.escalated_to_name ? `escalated to <bdi>${esc(e.escalated_to_name)}</bdi> · ` : ''}<bdi>${esc(e.created_by_name)}</bdi>, ${ago(e.created_at)}</div>
    ${e.details ? `<div class="small text-main mt-8" dir="auto">${esc(e.details)}</div>` : ''}${e.resolution ? `<div class="small muted mt-4" dir="auto">Resolution: ${esc(e.resolution)}</div>` : ''}${seenOf('problem', e)}</div>
    ${can ? `<div class="row">${e.status === 'open' ? `<button class="btn sm" data-act="esc-resolve" data-id="${e.id}">Resolve</button>` : `<button class="btn sm quiet" data-act="esc-reopen" data-id="${e.id}">Reopen</button>`}</div>` : ''}
  </div></div>`;
}
const urgencyPicker = (v = 2) => `<div class="urgency-pick" data-pick="urgency">${[1, 2, 3, 4, 5].map((u) => `<button type="button" data-u="${u}" class="${u === v ? 'on' : ''}">${URGENCY[u]}</button>`).join('')}</div><input type="hidden" name="urgency" value="${v}">`;
// the projects of the department page on screen, plus the open project
const wsProjects = () => (S.ws ? S.ws.projects : []).concat(S.proj && !(S.ws && S.ws.projects.some((p) => p.id === S.proj.project.id)) ? [S.proj.project] : []);
export const projectOptions = (selected) => wsProjects().map((p) => `<option value="${p.id}" ${Number(selected) === p.id ? 'selected' : ''}>${esc(p.name)} — ${esc(p.doctor)}</option>`).join('');
async function loadTagUsers() {
  const sel = $('select[data-load-users]'), tag = $('#tag-select'); if (!sel || !tag) return;
  tag.innerHTML = '<option value="">Anyone in the department</option>';
  try { const { users } = await api.get('/api/users?department=' + sel.value); users.forEach((u) => tag.insertAdjacentHTML('beforeend', `<option value="${u.id}">${esc(u.name)} · ${ROLE[u.role]}</option>`)); } catch { /* ignore */ }
}

Object.assign(ACT, {
  'new-request': (el) => { const from = Number(el.dataset.from), pid = el.dataset.project; const others = S.allDepts.filter((d) => d.id !== from); modal(`<h2>Request from another department</h2><p class="lead">Their lead and anyone you tag are notified. They accept, complete or decline it, and you are told either way.</p>
    <form data-form="add-request"><input type="hidden" name="from_department_id" value="${from}">
    <div class="two"><label class="field"><span>Ask</span><select class="select" name="to_department_id" data-load-users>${others.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Tag someone (optional)</span><select class="select" name="tagged_user_id" id="tag-select"><option value="">Anyone in the department</option></select></label></div>
    <label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions(pid)}</select></label>
    <label class="field"><span>What do you need?</span><input class="input" name="title" placeholder="e.g. Updated chair layout for floor 2" required></label>
    <label class="field"><span>Details</span><textarea class="textarea" name="details"></textarea></label><div class="field"><span>Urgency</span>${urgencyPicker(2)}</div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Send request</button></div></form>`, true); loadTagUsers(); },
  'req-status': async (el) => { try { await api.patch(`/api/requests/${el.dataset.id}`, { status: el.dataset.status }); toast('Request ' + el.dataset.status); reload(); } catch (e) { errToast(e); } },
  'req-done': (el) => modal(`<h2>Mark this request done</h2><p class="lead">The asking department is told. You can add a note and a file they can open.</p><form data-form="req-done"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Done note (optional)</span><textarea class="textarea" name="response" maxlength="1000"></textarea></label><div class="field"><span>Attach a file (optional)</span>${dropzone('Drop a file here or click to choose')}</div><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Mark done</button></div></form>`),
  'req-decline': (el) => modal(`<h2>Decline this request</h2><form data-form="req-decline"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Why?</span><textarea class="textarea" name="response" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Decline</button></div></form>`),
  'new-problem': (el) => { const pid = el.dataset.project, did = el.dataset.dept; modal(`<h2>Report a problem</h2><p class="lead">The coordinator, the CEO and your lead are notified immediately. Set how urgent it is.</p><form data-form="add-problem">${pid ? `<input type="hidden" name="project_id" value="${pid}">` : `<input type="hidden" name="department_id" value="${did}"><label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions()}</select></label>`}
    <label class="field"><span>Problem</span><input class="input" name="title" placeholder="e.g. Compressor delivery delayed two weeks" required></label><label class="field"><span>Details</span><textarea class="textarea" name="details"></textarea></label>
    <div class="field"><span>Urgency</span>${urgencyPicker(3)}</div><label class="field"><span>Escalate to another department (optional)</span><select class="select" name="escalated_to_department_id"><option value="">No</option>${S.allDepts.filter((x) => String(x.id) !== String(did) && (x.modules || []).some((m) => m === 'problems' || m === 'requests')).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Report</button></div></form>`); },
  'esc-resolve': (el) => modal(`<h2>Resolve this problem</h2><form data-form="esc-resolve"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>How was it resolved?</span><textarea class="textarea" name="resolution" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Mark resolved</button></div></form>`),
  'esc-reopen': async (el) => { try { await api.patch(`/api/escalations/${el.dataset.id}`, { status: 'open' }); toast('Problem reopened'); reload(); } catch (e) { errToast(e); } },
  // C8: "+3 more" (or "Show times") on a Seen by line (format.js seenLine) shows everyone with their own time; "Show fewer" (or "Hide times")
  // goes back. The open lines are remembered in S.seenOpen, so a redraw (the 15 s poll) keeps them open (fix round M3). Nothing is sent.
  'seen-more': (el) => {
    const box = el.closest('.seen-line'), sum = box && box.querySelector('.seen-sum'), list = box && box.querySelector('.seen-list'); if (!sum || !list) return;
    const open = el.getAttribute('aria-expanded') !== 'true', label = el.dataset.label || '';
    sum.hidden = open; list.hidden = !open; el.setAttribute('aria-expanded', String(open));
    el.textContent = open ? (label.startsWith('+') ? 'Show fewer' : 'Hide times') : label;
    if (box.dataset.seen) { if (open) S.seenOpen.add(box.dataset.seen); else S.seenOpen.delete(box.dataset.seen); }
  },
});
// The Seen by line of one item (C8), drawn open when the person had opened it before this redraw (fix round M3).
export const seenOf = (type, x) => { const k = `${type}:${Number(x.id)}`; return seenLine(x, k, S.seenOpen.has(k)); };
// Fix round M3: the "+N more" that had the keyboard focus gets it back after a redraw. focusin remembers it; leaving it on purpose (focus
// moves elsewhere while it is still on the page) forgets it; a redraw takes it off the page, so it is remembered.
document.addEventListener('focusin', (ev) => { const b = ev.target.closest?.('.seen-more'); S.seenFocus = b ? b.closest('.seen-line')?.dataset.seen || null : null; });
document.addEventListener('focusout', (ev) => { const b = ev.target.closest?.('.seen-more'); if (!b) return; const k = b.closest('.seen-line')?.dataset.seen;
  setTimeout(() => { if (b.isConnected && document.activeElement !== b && S.seenFocus === k) S.seenFocus = null; }, 0); });
HOOKS.seenRedrawn = (root) => {
  const k = S.seenFocus, a = document.activeElement; if (!k || (a && a !== document.body && a.isConnected)) return;
  [...root.querySelectorAll('.seen-line[data-seen]')].find((x) => x.dataset.seen === k)?.querySelector('.seen-more')?.focus({ preventScroll: true });
};
Object.assign(FORM, {
  'add-request': async (f, d) => { await api.post('/api/requests', d); after('Request sent'); },
  // the file is uploaded as kind "submission" with no project (17.11), then linked by the PATCH that marks the request done
  // The uploaded id stays on the form (f.dataset.upId), so a retry after a failed PATCH reuses it instead of uploading a second copy. If the dialog was
  // closed or cancelled while the file was going up, the request is NOT marked done and the new file is removed again (best effort).
  'req-done': async (f, d) => {
    const file = f.querySelector('input[type=file]')?.files[0]; let fid = null;
    if (file) {
      const key = `${file.name}|${file.size}|${file.lastModified}`;
      if (f.dataset.upId && f.dataset.upKey === key) fid = f.dataset.upId;
      else {
        const old = f.dataset.upId; delete f.dataset.upId; delete f.dataset.upKey;
        if (old) api.del(`/api/files/${old}`).catch(() => {}); // another file was chosen after a failed try: the first copy is not needed
        const up = await api.upload(file, { kind: 'submission' });
        if (!f.isConnected) { api.del(`/api/files/${up.id}`).catch(() => {}); return; }
        f.dataset.upKey = key; f.dataset.upId = up.id; fid = up.id;
      }
    }
    await api.patch(`/api/requests/${d.id}`, { status: 'done', response: d.response, ...(fid ? { done_file_id: Number(fid) } : {}) });
    after('Request done');
  },
  'req-decline': async (f, d) => { await api.patch(`/api/requests/${d.id}`, { status: 'declined', response: d.response }); after('Request declined'); },
  'add-problem': async (f, d) => { await api.post('/api/escalations', d); after('Problem reported'); },
  'esc-resolve': async (f, d) => { await api.patch(`/api/escalations/${d.id}`, { status: 'resolved', resolution: d.resolution }); after('Problem resolved'); },
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('.urgency-pick button'); if (b) { const wrap = b.parentElement; $$('button', wrap).forEach((x) => x.classList.toggle('on', x === b)); wrap.nextElementSibling.value = b.dataset.u; }
});
document.addEventListener('change', (ev) => { if (ev.target.matches('select[data-load-users]')) loadTagUsers(); });
