/* DentFlow Setup (people, checklist items, departments and tools, email, backup, access, branding) and My account. */
import { S, VIEWS, ACT, FORM, HOOKS, api, modal, confirmModal, confirmLeave, discardEdits, formDirty, toast, errToast, reload, renderView, after, refreshMe, loadBranding, isAdmin, deptOf, MODULE_INFO } from './core.js';
import { esc, ago, ROLE, icon } from './format.js';
import { deptOptions } from './dept.js';
import { dropzone } from './upload.js';

// "Run backup now" (spec 17.19): the server answers 202 at once and copies in the background. While the Backup page is open,
// /api/settings is asked every 5 s until backup_last changes; then the result is shown in place (no redraw, so typing in the form
// is kept). Leaving the page stops the asking.
const BACKUP_POLL_MS = 5000;
const EMAIL_SHOWN = ['requests', 'problems', 'submissions', 'file_access', 'service', 'updates']; // the Email categories this page shows; any other stored one is kept on save
let backupPoll = null;
const onBackupPage = () => /^#\/setup\/backup(\?|$)/.test(location.hash);
function stopBackupPoll() { if (backupPoll) { clearTimeout(backupPoll); backupPoll = null; } }
async function pollBackup(before) {
  backupPoll = null; if (!onBackupPage()) return;
  // signed out, or the sign-in banner shows (access.js): nothing is asked, the next turn looks again (polling pauses, spec 17.19)
  if (S.expired || !S.me) { backupPoll = setTimeout(() => pollBackup(before), BACKUP_POLL_MS); return; }
  let last = null; try { last = (await api.get('/api/settings')).backup_last || ''; } catch { /* offline for a moment: ask again */ }
  if (!onBackupPage() || backupPoll) return;
  if (last === null || last === before) { backupPoll = setTimeout(() => pollBackup(before), BACKUP_POLL_MS); return; }
  const hint = document.getElementById('backup-last'); if (hint) hint.textContent = 'Last backup: ' + last;
  const btn = document.querySelector('[data-act=run-backup]'); if (btn) { btn.disabled = false; btn.dataset.last = last; }
  const failed = / — FAILED: /.exec(last);
  if (failed) toast('Backup failed: ' + last.slice(failed.index + failed[0].length), 'err'); else toast('Backup done');
}
window.addEventListener('hashchange', () => { if (!onBackupPage()) stopBackupPoll(); });

async function viewSetup(section) {
  const admin = S.me.role === 'admin';
  const tabs = [...(admin ? [['people', 'People']] : []), ['tasks', 'Checklist items'], ...(admin ? [['departments', 'Departments & tools'], ['email', 'Email'], ['backup', 'Backup'], ['access', 'Access'], ['branding', 'Branding']] : [])];
  let body = '';
  const st = admin && ['departments', 'email', 'backup', 'access'].includes(section) ? await api.get('/api/settings') : null;
  if (section === 'people' && admin) {
    const { users, email_domains } = await api.get('/api/users');
    // C5: accounts outside the company domains cannot sign in (coordinators can, so they are not listed). Each one gets a button to change the email.
    const stuck = users.filter((x) => x.active && x.role !== 'admin' && x.email_allowed === false);
    const warn = stuck.length ? `<div class="note-box" data-blocked-accounts><p class="mb-8"><b>These accounts can't sign in until their email is changed</b></p><p class="muted small mb-8">Only ${email_domains.split(',').map((x) => '@' + esc(x)).join(', ')} addresses can sign in. Change the address, or switch the account off.</p>
      <div class="list">${stuck.map((x) => `<div class="item row"><span class="grow" dir="auto"><bdi>${esc(x.name)}</bdi> · ${esc(x.email)}</span><button class="btn sm" data-act="edit-user" data-id="${x.id}" data-user='${esc(JSON.stringify(x))}'>Change email</button></div>`).join('')}</div></div>` : '';
    body = `${warn}<div class="row between mb-16"><p class="muted small">Everyone signs in with their email. New people are asked to set their own password on first sign-in.</p><button class="btn primary" data-act="new-user">Add person</button></div>
      <div class="panel tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th></th></tr></thead><tbody>
      ${users.map((x) => `<tr class="${x.active ? '' : 'inactive'}"><td><bdi>${esc(x.name)}</bdi>${x.active ? '' : ' <span class="tiny">(deactivated)</span>'}</td><td>${esc(x.email)}${x.active && x.role !== 'admin' && x.email_allowed === false ? ' <span class="tiny red">can\'t sign in</span>' : ''}${x.active && x.role === 'admin' && x.email_allowed === false ? '<div class="tiny muted">Alerts and password resets are not sent to this address.</div>' : ''}</td><td>${ROLE[x.role]}</td><td>${x.department_id ? `<bdi>${esc(deptOf(x.department_id).name)}</bdi>` : '—'}</td><td class="right"><button class="btn sm quiet" data-act="email-login" data-id="${x.id}" data-name="${esc(x.name)}" data-email="${esc(x.email)}">Email login</button> <button class="btn sm" data-act="edit-user" data-id="${x.id}" data-user='${esc(JSON.stringify(x))}'>Edit</button></td></tr>`).join('')}</tbody></table></div>`;
  } else if (section === 'tasks') {
    body = `<p class="muted small mb-16">Checklist items are what each department must submit and have verified on every project — for example Design: 2D Layout, 3D Model, Mood Board, MEP Submission. Ask each department what their steps are and add them here. They become the checklist inside every project of that department.</p>
      <div class="grid">${S.allDepts.map((dp) => `<div class="panel"><div class="panel-head"><div class="row"><i class="dot" style="background:${esc(dp.color)}"></i><h3 dir="auto">${esc(dp.name)}</h3></div></div>
        <div class="list">${S.templates.filter((t) => t.department_id === dp.id).map((t) => `<div class="item row"><span class="grow" dir="auto">${esc(t.name)}</span><button class="btn sm quiet danger" data-act="del-template" data-id="${t.id}" aria-label="Remove ${esc(t.name)}">${icon('x')}</button></div>`).join('') || '<div class="empty small">No checklist items yet.</div>'}</div>
        <form class="row panel-foot" data-form="add-template"><input type="hidden" name="department_id" value="${dp.id}"><input class="input grow" name="name" placeholder="New checklist item, e.g. Site survey" aria-label="New checklist item for ${esc(dp.name)}" required><button class="btn sm" type="submit">Add</button></form></div>`).join('')}</div>`;
  } else if (section === 'departments' && admin) {
    // one form and one Save for the whole page (spec 7.6, 17.16): every department is saved together or not at all
    body = `<p class="muted small mb-16">Each department only sees the tools switched on here. Change any of them, then press Save once — every department is saved together. People see the change on their next click.</p>
      <form data-form="save-departments"><div class="stack">${S.allDepts.map((dp) => `<section class="panel dept-row" data-dept-id="${dp.id}">
        <div class="panel-head"><div class="row grow"><input type="color" name="color" value="${esc(dp.color)}" class="swatch" aria-label="Colour of ${esc(dp.name)}"><input class="input narrow" name="name" value="${esc(dp.name)}" required aria-label="Department name" dir="auto"></div>
        <div class="row"><button class="btn sm quiet danger" type="button" data-act="del-department" data-id="${dp.id}" data-name="${esc(dp.name)}">Remove</button></div></div>
        <div class="panel-body mods">${Object.entries(MODULE_INFO).map(([k, [l, h]]) => `<label class="mod"><input type="checkbox" data-mod="${k}" ${dp.modules.includes(k) ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div></section>`).join('')}</div>
        <div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Save</button></div></form>
      <form class="row mt-16" data-form="add-department"><input class="input narrow" name="name" placeholder="New department name" required aria-label="New department name"><button class="btn" type="submit">Add department</button></form>
      ${st.hidden_departments.length ? `<div class="panel mt-24"><div class="panel-head"><h3>Removed departments</h3><span class="muted small">Hidden because they still hold people or history</span></div><div class="list">${st.hidden_departments.map((h) => `<div class="item row"><span class="grow" dir="auto">${esc(h.name)}</span><button class="btn sm" data-act="restore-department" data-id="${h.id}">Restore</button></div>`).join('')}</div></div>` : ''}`;
  } else if (section === 'email' && admin) {
    const types = st.email_types.split(',');
    body = `<div class="cols half"><form class="panel" data-form="settings-email"><div class="panel-head"><h3>Company mail server (Zoho Mail)</h3><span class="muted small">smtp.zoho.com · port 587 · STARTTLS</span></div><div class="panel-body">
        <p class="hint mb-16">For Zoho Mail use the outgoing server <b>smtp.zoho.com</b>, port <b>587</b> and Security <b>STARTTLS — port 587</b>, with the Zoho mailbox Roots sends from (e.g. dentflow@mk-roots.com) and its password. If that mailbox uses Zoho’s two-step sign-in, create an application-specific password in Zoho and use that instead.</p>
        <div class="two"><label class="field"><span>Outgoing server (SMTP)</span><input class="input" name="smtp_host" value="${esc(st.smtp_host)}" placeholder="smtp.zoho.com"></label>
        <label class="field"><span>Port</span><input class="input" name="smtp_port" value="${esc(st.smtp_port || '587')}" placeholder="587"></label></div>
        <label class="field"><span>Security</span><select class="select" name="smtp_secure">${[['ssl', 'SSL/TLS — port 465'], ['starttls', 'STARTTLS — port 587'], ['none', 'None (not recommended)']].map(([v, l]) => `<option value="${v}" ${st.smtp_secure === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="two"><label class="field"><span>Mailbox address (full email)</span><input class="input" name="smtp_user" value="${esc(st.smtp_user)}" placeholder="dentflow@mk-roots.com" autocomplete="off"></label>
        <label class="field"><span>That mailbox's password</span><input class="input" name="smtp_pass" type="password" placeholder="${st.has_smtp_pass ? '•••••••• saved — type to change' : ''}" autocomplete="new-password"></label></div>
        <p class="hint under">This is the Zoho mailbox's own password (or its application-specific password) — separate from anyone's Roots password.</p>
        <label class="field"><span>Send as</span><input class="input" name="smtp_from" value="${esc(st.smtp_from)}" placeholder="Roots &lt;dentflow@mk-roots.com&gt;"></label>
        <label class="check mb-12"><input type="checkbox" name="smtp_strict" ${st.smtp_strict === '1' ? '' : 'checked'}> Allow an unverified certificate (tick this if the test email fails mentioning a certificate)</label>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="test-email">Send a test email</button><button class="btn primary" type="submit">Save</button></div>
        ${st.email_last_ok ? `<p class="hint">Last email sent ${ago(st.email_last_ok)}.</p>` : ''}${st.email_last_error ? `<p class="hint red">Last problem: ${esc(st.email_last_error)}</p>` : ''}</div></form>
      <form class="panel" data-form="settings-email2"><div class="panel-head"><h3>Company accounts</h3></div><div class="panel-body">
        <label class="field"><span>Company email domains</span><input class="input" name="email_domains" value="${esc(st.email_domains)}" placeholder="mk-roots.com" autocomplete="off" required></label>
        <p class="hint under">Only addresses on these domains can sign in or be added. Write several with commas between them. At least one is needed. Coordinator accounts can always sign in, so this can never lock everyone out.</p>
        <label class="field"><span>Roots address for links in emails</span><input class="input" name="public_url" value="${esc(st.public_url)}" placeholder="https://flow.mk-roots.com"></label>
        <p class="field mb-8"><span>Email people about</span></p>
        <div class="mods">${[['requests', 'Requests', 'Asked of them, answered for them'], ['problems', 'Problems', 'Reported, escalated, resolved; security alerts'], ['submissions', 'Submissions', 'Submitted, verified, returned'], ['file_access', 'File access', 'Someone opened or downloaded a file (coordinator only)'], ['service', 'Service & warranty', 'Warranty and service-due emails'], ['updates', 'Everything else', 'Projects, signatures, phases, progress, uploads']].map(([k, l, h]) => `<label class="mod"><input type="checkbox" name="type_${k}" ${types.includes(k) ? 'checked' : ''}><span><b>${esc(l)}</b><small>${h}</small></span></label>`).join('')}<input type="hidden" name="type_keep" value="${esc(types.filter((k) => k && !EMAIL_SHOWN.includes(k)).join(','))}"></div><p class="hint under" data-urgent-hint>Urgent alerts are always emailed to people who have email on, whatever is ticked here.</p>
        <p class="hint">Each person can turn emails off for themselves in My account.</p>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="submit">Save</button></div></div></form></div>`;
  } else if (section === 'backup' && admin) {
    body = `<div class="cols half"><form class="panel" data-form="settings-backup"><div class="panel-head"><h3>Automatic backup</h3></div><div class="panel-body">
        <label class="field"><span>Backup folder on the server computer</span><input class="input" name="backup_dir" value="${esc(st.backup_dir)}" placeholder="D:\\Backups  or  C:\\Users\\MK\\OneDrive\\Roots"></label>
        <p class="hint under">Use a OneDrive, Google Drive or Dropbox folder and every backup is copied to the cloud automatically. An external drive or network drive works too.</p>
        <div class="two"><label class="field"><span>Every day at</span><select class="select" name="backup_hour"><option value="">Off</option>${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${String(st.backup_hour) === String(h) ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select></label>
        <label class="field"><span>Keep database copies for</span><select class="select" name="backup_keep">${[7, 14, 30, 60, 90, 365].map((n) => `<option value="${n}" ${String(st.backup_keep) === String(n) ? 'selected' : ''}>${n} days</option>`).join('')}</select></label></div>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="run-backup" data-last="${esc(st.backup_last || '')}" ${backupPoll ? 'disabled' : ''}>Run backup now</button><button class="btn primary" type="submit">Save</button></div>
        <p class="hint" id="backup-last">${st.backup_last ? 'Last backup: ' + esc(st.backup_last) : 'No backup has run yet.'}</p></div></form>
      <div class="panel"><div class="panel-head"><h3>What is saved</h3></div><div class="panel-body stack small">
        <p>Each run saves a complete copy of the database (projects, submissions, signatures, requests, people, history) and copies every new uploaded file.</p>
        <p class="muted">Live data folder: <b>${esc(st.data_dir)}</b></p>
        <p class="muted">To restore, stop Roots, put the saved <b>.db</b> file back as <b>data\\dentflow.db</b> and the <b>uploads</b> folder back into <b>data</b>, then start it again.</p></div></div></div>`;
  } else if (section === 'access' && admin) {
    body = `<form class="panel narrow" data-form="settings-access"><div class="panel-head"><h3>Who sees the Overview</h3></div><div class="panel-body">
      <p class="muted small mb-16">The Overview, the activity feed, login activity and file-access alerts are for coordinators — anyone with the Coordinator role. Add a second coordinator in People if you need one.</p>
      <label class="check"><input type="checkbox" name="ceo_overview" ${st.ceo_overview === '1' ? 'checked' : ''}> Also let the CEO see them</label>
      <div class="form-actions"><button class="btn primary" type="submit">Save</button></div></div></form>`;
  }
  else if (section === 'branding' && admin) {
    body = `<div class="cols half"><div class="panel"><div class="panel-head"><h3>Company name</h3></div><form class="panel-body" data-form="branding">
        <label class="field"><span>Name shown in the app</span><input class="input" name="name" value="${esc(S.branding.name)}" required></label>
        <label class="field"><span>Tagline (sign-in page)</span><input class="input" name="tagline" value="${esc(S.branding.tagline || '')}" placeholder="e.g. Medical turn-key projects"></label>
        <div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Save</button></div></form></div>
      <div class="panel"><div class="panel-head"><h3>Logo</h3><span class="muted small">PNG with transparent background works best</span></div><form class="panel-body" data-form="branding-logo">
        <div class="row mb-16"><img class="logo-preview" src="${esc(S.branding.logo || '/mk-roots-logo.svg')}" alt="Current logo">${S.branding.logo ? `<button class="btn sm quiet danger" type="button" data-act="logo-remove">Remove</button>` : `<span class="muted small">No logo uploaded — the MK Roots logo is shown.</span>`}</div>
        ${dropzone('Drop your logo here or click to choose', true)}<div class="form-error"></div><div class="form-actions"><button class="btn" type="submit">Upload logo</button></div></form></div></div>`;
    // (1.2: the sign-in page is the MK artwork, so the sign-in photo option is gone; a photo uploaded in 1.1 stays on disk, unused)
  }
  return { eyebrow: 'Administration', title: 'Setup', sub: 'People, departments and their tools, email, backups and branding.', leaveWarn: section === 'departments' && admin ? 'Departments & tools' : '', html: `<div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${section === k ? 'active' : ''}" href="#/setup/${k}">${l}</a>`).join('')}</div>${body}` };
}
function userForm(u) {
  const isNew = !u; u = u || { role: 'member', department_id: S.allDepts[0]?.id, active: 1 }; const self = !isNew && u.id === S.me.id;
  return `<h2>${isNew ? 'Add person' : 'Edit ' + esc(u.name)}</h2><p class="lead">${isNew ? 'They will sign in with this email and be asked to choose their own password.' : self ? 'This is your own account.' : 'Change their role or department, reset their password, or deactivate them.'}</p>${self ? `<div class="note-box">You can’t change your own role or switch yourself off — that protects you from locking everyone out. To change it, make a second coordinator first and sign in as them.</div>` : ''}
    <form data-form="${isNew ? 'add-user' : 'edit-user'}">${isNew ? '' : `<input type="hidden" name="id" value="${u.id}">`}
    <label class="field"><span>Full name</span><input class="input" name="name" value="${esc(u.name || '')}" required></label>
    <label class="field"><span>Company email</span><input class="input" name="email" type="email" value="${esc(u.email || '')}" required></label>
    <label class="field"><span>Phone (optional)</span><input class="input" name="phone" type="tel" maxlength="40" value="${esc(u.phone || '')}" placeholder="+20 …" autocomplete="off"></label>
    <div class="two"><label class="field"><span>Role</span><select class="select" name="role" ${self ? 'disabled' : ''}>${['member', 'lead', 'ceo', 'admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select></label>
    <label class="field ${u.role === 'admin' || u.role === 'ceo' ? 'hide' : ''}" data-dept-field><span>Department</span><select class="select" name="department_id">${deptOptions(u.department_id)}</select></label></div>
    <label class="field"><span>${isNew ? 'Temporary password (leave empty to make one up)' : 'New temporary password (leave empty to keep)'}</span><input class="input" name="temp_pw" minlength="8" autocomplete="off" data-lpignore="true" placeholder="${isNew ? 'e.g. changeme123' : ''}"></label>
    ${isNew ? `<label class="check mb-12"><input type="checkbox" name="send_email" checked> Email them this password now</label>` : ''}
    ${isNew ? '' : `<div class="row wrap gap-24 mb-12"><label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''} ${self ? 'disabled' : ''}> Active (can sign in)</label><label class="check"><input type="checkbox" name="email_notify" ${u.email_notify ? 'checked' : ''}> Email notifications</label></div>`}
    <p class="hint">Coordinators and the CEO see every department (so no department is needed). Leads verify their department's work and answer its requests. Members see only their own department. Changes reach the person’s screen within about 15 seconds.</p>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${isNew ? 'Add person' : 'Save changes'}</button></div></form>`;
}

VIEWS.setup = (a) => viewSetup(a || (isAdmin() ? 'people' : 'tasks'));

const unsavedDepts = () => formDirty('save-departments'); // department changes typed but not saved yet

// My account: the new password is asked for twice (spec 7.6); a mismatch is caught here and nothing is sent.
const PW_FIELDS = `<label class="field"><span>Current password</span><input class="input" name="current" type="password" autocomplete="current-password" required></label>
  <label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" minlength="8" autocomplete="new-password" required></label>
  <label class="field"><span>New password again</span><input class="input" name="next2" type="password" minlength="8" autocomplete="new-password" required></label>`;

// Copies a temporary password (spec 17.16 "Copy button"): the Clipboard API where the page is a secure context; otherwise the selected
// read-only field and execCommand('copy') (an office PC opening DentFlow over plain http); otherwise the text is left selected for the person
// to copy, with a hint next to the field. Returns the way that worked. The password is never logged, put in an address or shown in a toast.
export async function copyText(text, field) {
  if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return 'clipboard'; } catch { /* refused (no permission or no focus): try the next way */ }
  }
  const select = () => { if (field) { field.focus(); field.select(); field.setSelectionRange(0, field.value.length); } };
  select();
  try { if (field && document.execCommand('copy')) return 'execCommand'; } catch { /* not supported */ }
  select();
  const hint = field && field.closest('.copy-box')?.querySelector('.copy-hint');
  if (hint) hint.textContent = 'Select and copy the password';
  return 'manual';
}
// The read-only temporary password with its Copy button. It stays until the dialog is closed.
const copyBox = (pw) => `<div class="field copy-box"><span id="temp-pw-label">Temporary password</span><div class="copy-row"><input class="input" readonly value="${esc(pw)}" data-copy-field aria-labelledby="temp-pw-label" autocomplete="off" spellcheck="false" data-lpignore="true"><button class="btn" type="button" data-act="copy-pw">Copy</button></div><p class="hint copy-hint" aria-live="polite"></p></div>`;
const tempPwModal = (title, lead, pw) => `<h2>${title}</h2><p class="lead">${lead}</p>${copyBox(pw)}<div class="form-actions"><button class="btn primary" type="button" data-act="modal-close">Done</button></div>`;

Object.assign(ACT, {
  'change-password': () => modal(`<h2>Change password</h2><form data-form="change-password">${PW_FIELDS}<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  'logo-remove': () => confirmModal('Remove the logo?', 'The MK monogram will be shown instead until you upload another.', 'Remove', async () => { await api.del('/api/branding/logo'); await loadBranding(); toast('Logo removed'); reload(); }, true),
  'new-user': () => modal(userForm(null)),
  'my-account': () => modal(`<h2>My account</h2><p class="lead">${esc(S.me.name)} · ${esc(S.me.email)}</p>
    <form data-form="my-prefs" class="mb-16 row wrap gap-24"><label class="check"><input type="checkbox" name="email_notify" ${S.me.email_notify ? 'checked' : ''}> Email me my notifications</label>
      <label class="check"><input type="checkbox" name="sound_alerts" ${S.me.sound_alerts === 0 ? '' : 'checked'}> Sound for urgent alerts</label>
      <label class="check"><input type="checkbox" name="bg_motion" ${S.me.bg_motion === 0 ? '' : 'checked'}> Background animation</label></form>
    <form data-form="my-phone" class="mb-16"><label class="field"><span>Phone (shown to your team)</span><input class="input" name="phone" type="tel" maxlength="40" value="${esc(S.me.phone || '')}" placeholder="+20 …" autocomplete="tel"></label><div class="form-error"></div><div class="form-actions"><button class="btn sm" type="submit">Save phone</button></div></form>
    <form data-form="change-password"><h3 class="mb-12">Change password</h3>${PW_FIELDS}<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  // Remove, Restore and Add department redraw the page, so unsaved department changes are asked about first (the leave question)
  'del-department': (el) => { const ask = () => confirmModal(`Remove ${esc(el.dataset.name)}?`, 'If it has no people or history it is deleted. Otherwise it is hidden from everyone and its history is kept — you can restore it later.', 'Remove', async () => { const r = await api.del(`/api/departments/${el.dataset.id}`); await refreshMe(); toast(r.hidden ? 'Department hidden' : 'Department removed'); reload(); }, true);
    if (unsavedDepts()) confirmLeave(() => { discardEdits(); setTimeout(ask, 0); }, 'Discard changes'); else ask(); }, // the Remove question opens after this one has closed
  'restore-department': async (el) => { const restore = async () => { await api.patch(`/api/departments/${el.dataset.id}`, { active: 1 }); await refreshMe(); toast('Department restored'); };
    if (unsavedDepts()) { confirmLeave(async () => { discardEdits(); await restore(); }, 'Discard changes and restore'); return; }
    try { await restore(); reload(); } catch (e) { errToast(e); } },
  'test-email': async (el) => { el.disabled = true; try { const r = await api.post('/api/settings/test-email', {}); toast('Test email sent to ' + r.to); } catch (e) { errToast(e); } finally { el.disabled = false; } }, // no reload: it would wipe SMTP fields typed but not saved yet
  'run-backup': async (el) => {
    const before = el.dataset.last || ''; el.disabled = true;
    try { await api.post('/api/backup/run'); } catch (e) { errToast(e); el.disabled = false; return; }
    toast('Backup started');
    stopBackupPoll(); backupPoll = setTimeout(() => pollBackup(before), BACKUP_POLL_MS);
  },
  'email-login': (el) => confirmModal(S.test ? `Make a new password for ${esc(el.dataset.name)}?` : `Email a new password to ${esc(el.dataset.name)}?`,
    S.test ? 'This is a test copy, so no email is sent. A new temporary password is made and shown on screen. Their old password stops working and they will choose a new one at sign-in.' : `A new temporary password is generated and sent to ${esc(el.dataset.email)}. Their old password stops working and they will choose a new one at sign-in.`,
    S.test ? 'Make password' : 'Send', async () => { const r = await api.post(`/api/users/${el.dataset.id}/send-login`, {});
      if (r.emailed === false && r.password) setTimeout(() => modal(tempPwModal(`New password for ${esc(el.dataset.name)}`, 'No email was sent because this is a test copy. Give them this temporary password yourself. It stays here until you close this window.', r.password)), 0); // opens after confirmModal has closed itself
      else toast('Sent to ' + r.sent_to); }), // a button, so it belongs in ACT (it sat in FORM and never ran)
  'edit-user': (el) => modal(userForm(JSON.parse(el.dataset.user))),
  'del-template': (el) => confirmModal('Remove this checklist item?', 'Existing submissions keep their record; the item no longer appears on new checklists.', 'Remove', async () => { await api.del(`/api/templates/${el.dataset.id}`); await refreshMe(); toast('Checklist item removed'); reload(); }, true),
  'copy-pw': async (el) => {
    const box = el.closest('.copy-box'), field = box.querySelector('[data-copy-field]');
    const how = await copyText(field.value, field);
    el.dataset.result = how;
    if (how !== 'manual') { box.querySelector('.copy-hint').textContent = ''; toast('Password copied'); }
  },
});
// My account switches: [name, toast when on, toast when off]; email_notify is 1/0, the other two NULL (on) or 0/1
const PREFS = [['email_notify', 'Emails on', 'Emails off'], ['sound_alerts', 'Sound on for urgent alerts', 'Sound off for urgent alerts'], ['bg_motion', 'Background animation on', 'Background animation off']];
const prefOf = (k) => (k === 'email_notify' ? (S.me.email_notify ? 1 : 0) : (S.me[k] === 0 ? 0 : 1));
const PREF_QUEUE = { last: Promise.resolve() }; // switch saves, one at a time in click order
Object.assign(FORM, {
  'change-password': async (f, d) => { if (d.next !== d.next2) throw new Error('The two passwords are not the same.'); await api.post('/api/me/password', { current: d.current, next: d.next }); after('Password changed', () => {}); },
  'my-phone': async (f, d) => { const v = String(d.phone || '').trim().slice(0, 40); await api.patch('/api/me', { phone: v }); S.me.phone = v; toast(v ? 'Phone saved' : 'Phone removed'); },
  // My account switches save at once; only the one that changed is sent (C7 added "Sound for urgent alerts" beside the email switch, C6
  // "Background animation": off leaves the background as a still picture, at once and on every later visit).
  // Fix round 1 (M4): the page's own copy (S.me) and the light follow the click at once, before the request, so a second click inside one round
  // trip compares with the new value; the requests go out one after another in click order (PREF_QUEUE), so the last click is what is stored;
  // a refused save puts the switch, S.me and the light back (unless a later click has already changed them again).
  'my-prefs': async (f) => {
    for (const [k, on, off] of PREFS) {
      const box = f.querySelector(`[name=${k}]`); if (!box) continue;
      const v = box.checked ? 1 : 0, was = prefOf(k);
      if (v === was) continue;
      S.me[k] = v; if (k === 'bg_motion') HOOKS.bgMotion?.();
      const send = PREF_QUEUE.last.then(() => api.patch('/api/me', { [k]: v }));
      PREF_QUEUE.last = send.catch(() => {});
      try { await send; toast(v ? on : off); }
      catch (e) { if (prefOf(k) === v) { S.me[k] = was; if (box.isConnected) box.checked = !!was; if (k === 'bg_motion') HOOKS.bgMotion?.(); } throw e; }
    }
  },
  'settings-email': async (f, d) => { d.smtp_strict = f.querySelector('[name=smtp_strict]').checked ? '0' : '1'; if (!d.smtp_pass) delete d.smtp_pass; await api.patch('/api/settings', d); toast('Saved'); reload(); },
  // F22 (final review): a slip in the domain list signs people out at their next click. The server first says how many people who can sign in
  // now the new list would shut out (a dry run that saves nothing); when that is anyone, the page asks before saving.
  // The save sends the ticked boxes AND every stored type this page does not show (type_keep, for example site_digest), so a save never drops one.
  'settings-email2': async (f, d) => { const types = [...EMAIL_SHOWN.filter((k) => f.querySelector(`[name=type_${k}]`).checked), ...String(d.type_keep || '').split(',').filter((k) => k && !EMAIL_SHOWN.includes(k))];
    const body = { email_domains: d.email_domains, public_url: d.public_url, email_types: types.join(',') };
    const save = async () => { const r = await api.patch('/api/settings', body);
      toast(r && r.blocked ? `Saved. ${r.blocked} ${r.blocked === 1 ? 'account' : 'accounts'} can't sign in until the email is changed (see People).` : 'Saved'); };
    const n = Number((await api.patch('/api/settings', { email_domains: d.email_domains, dry_run: true })).would_sign_out) || 0;
    if (!n) { await save(); reload(); return; }
    confirmModal('Save the new email domains?', `${n} ${n === 1 ? 'account' : 'accounts'} will be signed out and can't sign in until ${n === 1 ? 'its' : 'their'} email is changed or this list is corrected.`, 'Save anyway', save, true); // confirmModal reloads after saving
    return false; }, // re-review 5: nothing is saved yet, so the typed list keeps its unsaved-changes guard until Save anyway has saved it
  'settings-backup': async (f, d) => { await api.patch('/api/settings', d); toast('Saved'); reload(); },
  'settings-access': async (f) => { await api.patch('/api/settings', { ceo_overview: f.querySelector('[name=ceo_overview]').checked ? '1' : '0' }); toast('Saved'); },
  branding: async (f, d) => { await api.patch('/api/branding', d); await loadBranding(); toast('Saved'); reload(); },
  'branding-logo': async (f) => { const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose an image first.'); await api.upload(file, null, '/api/branding/logo'); await loadBranding(); toast('Logo updated'); reload(); },
  // The new person's temporary password stays on screen, read-only with a Copy button, until the dialog is closed (spec 7.6); the People list
  // behind it is redrawn at once. The password never goes into a toast.
  'add-user': async (f, d) => { d.password = d.temp_pw || ''; delete d.temp_pw; d.send_email = f.querySelector('[name=send_email]').checked ? 1 : 0; const r = await api.post('/api/users', d);
    const sent = d.send_email && r.emailed ? `Their sign-in was emailed to ${esc(d.email)}. ` : '';
    modal(tempPwModal(`${esc(d.name)} was added`, `${sent}They sign in with ${esc(d.email)} and this temporary password, then choose their own. It stays here until you close this window.`, r.password));
    if (d.send_email && r.emailError) toast(`Person added, but the email failed: ${r.emailError}`, 'err');
    await refreshMe(); if (S.baseParts) renderView(S.baseParts); },
  'edit-user': async (f, d) => { d.password = d.temp_pw || ''; delete d.temp_pw; d.active = f.querySelector('[name=active]').checked ? 1 : 0; d.email_notify = f.querySelector('[name=email_notify]').checked ? 1 : 0; const r = await api.patch(`/api/users/${d.id}`, d); await refreshMe(); after('Saved');
    if (r && r.cannot_sign_in) toast(`${d.name} can't sign in until their email is changed.`, 'err'); }, // C5: the save worked; the warning stays until closed
  'add-template': async (f, d) => { await api.post('/api/templates', d); await refreshMe(); toast('Checklist item added'); reload(); },
  // Departments & tools: the departments that changed go in one PATCH; the server saves all of them or none and names the one with a problem
  'save-departments': async (f) => {
    f.querySelectorAll('.dept-row.has-error').forEach((r) => r.classList.remove('has-error'));
    const changed = [...f.querySelectorAll('.dept-row')].map((row) => {
      const id = Number(row.dataset.deptId), was = S.allDepts.find((x) => x.id === id) || {};
      const e = { id, name: row.querySelector('[name=name]').value.trim(), color: row.querySelector('[name=color]').value, modules: [...row.querySelectorAll('[data-mod]')].filter((c) => c.checked).map((c) => c.dataset.mod) };
      return e.name !== was.name || e.color.toLowerCase() !== String(was.color || '').toLowerCase() || e.modules.join(',') !== Object.keys(MODULE_INFO).filter((k) => (was.modules || []).includes(k)).join(',') ? e : null;
    }).filter(Boolean);
    if (!changed.length) { toast('Nothing to save'); return; }
    try { await api.patch('/api/departments', { departments: changed }); }
    catch (e) { const row = e.data && e.data.department_id && f.querySelector(`.dept-row[data-dept-id="${Number(e.data.department_id)}"]`); if (row) row.classList.add('has-error'); throw e; } // the message (with the department's name) shows next to Save
    S.dirty = false; await refreshMe(); toast('Departments saved'); reload(); },
  'add-department': async (f, d) => { const add = async () => { await api.post('/api/departments', d); await refreshMe(); toast('Department added'); };
    if (unsavedDepts()) { confirmLeave(async () => { discardEdits(); await add(); }, 'Discard changes and add'); return; } // the typed name stays if they choose Stay
    await add(); reload(); },
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  // My account: the email switch saves at once (a delegated listener; no inline handler, so a strict CSP allows it)
  if (t.matches('form[data-form="my-prefs"] input[name="email_notify"], form[data-form="my-prefs"] input[name="sound_alerts"], form[data-form="my-prefs"] input[name="bg_motion"]')) t.form.requestSubmit();
  // a coordinator or the CEO needs no department
  if (t.matches('form select[name=role]')) { const wrap = t.closest('form').querySelector('[data-dept-field]'); if (wrap) wrap.classList.toggle('hide', t.value === 'admin' || t.value === 'ceo'); }
});
