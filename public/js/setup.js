/* DentFlow Setup (people, checklist items, departments and tools, email, backup, access, branding) and My account. */
import { S, VIEWS, ACT, FORM, api, modal, confirmModal, closeModal, toast, reload, after, refreshMe, loadBranding, isAdmin, deptOf, MODULE_INFO } from './core.js';
import { esc, ago, ROLE, icon } from './format.js';
import { deptOptions } from './dept.js';
import { dropzone } from './upload.js';

async function viewSetup(section) {
  const admin = S.me.role === 'admin';
  const tabs = [...(admin ? [['people', 'People']] : []), ['tasks', 'Submission tasks'], ...(admin ? [['departments', 'Departments & tools'], ['email', 'Email'], ['backup', 'Backup'], ['access', 'Access'], ['branding', 'Branding']] : [])];
  let body = '';
  const st = admin && ['departments', 'email', 'backup', 'access'].includes(section) ? await api.get('/api/settings') : null;
  if (section === 'people' && admin) {
    const { users } = await api.get('/api/users');
    body = `<div class="row between" style="margin-bottom:14px"><p class="muted small">Everyone signs in with their email. New people are asked to set their own password on first sign-in.</p><button class="btn primary" data-act="new-user">Add person</button></div>
      <div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th></th></tr></thead><tbody>
      ${users.map((x) => `<tr class="${x.active ? '' : 'inactive'}"><td>${esc(x.name)}${x.active ? '' : ' <span class="tiny">(deactivated)</span>'}</td><td>${esc(x.email)}</td><td>${ROLE[x.role]}</td><td>${x.department_id ? esc(deptOf(x.department_id).name) : '—'}</td><td class="right"><button class="btn sm ghost" data-act="email-login" data-id="${x.id}" data-name="${esc(x.name)}" data-email="${esc(x.email)}">Email login</button> <button class="btn sm" data-act="edit-user" data-id="${x.id}" data-user='${esc(JSON.stringify(x))}'>Edit</button></td></tr>`).join('')}</tbody></table></div>`;
  } else if (section === 'tasks') {
    body = `<p class="muted small" style="margin-bottom:16px">These are the standard submissions each department must complete on every project — for example Design: 2D Layout, 3D Model, Mood Board, MEP Submission. Ask each department what their steps are and add them here.</p>
      <div class="grid">${S.allDepts.map((dp) => `<div class="panel"><div class="panel-head"><div class="row"><i class="dot" style="background:${esc(dp.color)}"></i><h3>${esc(dp.name)}</h3></div></div>
        <div class="list">${S.templates.filter((t) => t.department_id === dp.id).map((t) => `<div class="item row"><span class="grow">${esc(t.name)}</span><button class="btn sm ghost danger" data-act="del-template" data-id="${t.id}" aria-label="Remove">${icon('x')}</button></div>`).join('') || '<div class="empty small">No standard tasks yet.</div>'}</div>
        <form class="row" style="padding:10px 14px;border-top:1px solid var(--hairline)" data-form="add-template"><input type="hidden" name="department_id" value="${dp.id}"><input class="input grow" name="name" placeholder="New task, e.g. Site survey" required><button class="btn sm" type="submit">Add</button></form></div>`).join('')}</div>`;
  } else if (section === 'departments' && admin) {
    body = `<p class="muted small" style="margin-bottom:16px">Each department only sees the tools switched on here. Change them any time — people see the change on their next click.</p>
      <div class="stack">${S.allDepts.map((dp) => `<form class="panel" data-form="edit-department"><input type="hidden" name="id" value="${dp.id}">
        <div class="panel-head"><div class="row grow"><input type="color" name="color" value="${esc(dp.color)}" class="swatch" aria-label="Colour"><input class="input" name="name" value="${esc(dp.name)}" required style="max-width:320px"></div>
        <div class="row"><button class="btn sm ghost danger" type="button" data-act="del-department" data-id="${dp.id}" data-name="${esc(dp.name)}">Remove</button><button class="btn sm primary" type="submit">Save</button></div></div>
        <div class="panel-body mods">${Object.entries(MODULE_INFO).map(([k, [l, h]]) => `<label class="mod"><input type="checkbox" name="mod_${k}" ${dp.modules.includes(k) ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div></form>`).join('')}</div>
      <form class="row" style="margin-top:16px" data-form="add-department"><input class="input" name="name" placeholder="New department name" required style="max-width:320px"><button class="btn" type="submit">Add department</button></form>
      ${st.hidden_departments.length ? `<div class="panel" style="margin-top:22px"><div class="panel-head"><h3>Removed departments</h3><span class="muted small">Hidden because they still hold people or history</span></div><div class="list">${st.hidden_departments.map((h) => `<div class="item row"><span class="grow">${esc(h.name)}</span><button class="btn sm" data-act="restore-department" data-id="${h.id}">Restore</button></div>`).join('')}</div></div>` : ''}`;
  } else if (section === 'email' && admin) {
    const types = st.email_types.split(',');
    body = `<div class="cols half"><form class="panel" data-form="settings-email"><div class="panel-head"><h3>Company mail server (cPanel)</h3><span class="muted small">From cPanel › Email Accounts › Connect Devices</span></div><div class="panel-body">
        <p class="hint" style="margin:0 0 14px">In cPanel, open the mailbox you want DentFlow to send from (e.g. dentflow@mk-roots.com) › <b>Connect Devices</b> › copy the <b>Secure SSL/TLS Settings</b> shown there. Use that exact outgoing server name — it usually is not just “mail.mk-roots.com”.</p>
        <div class="two"><label class="field"><span>Outgoing server (SMTP)</span><input class="input" name="smtp_host" value="${esc(st.smtp_host)}" placeholder="e.g. server123.yourhost.com"></label>
        <label class="field"><span>Port</span><input class="input" name="smtp_port" value="${esc(st.smtp_port || '587')}" placeholder="587"></label></div>
        <label class="field"><span>Security</span><select class="select" name="smtp_secure">${[['ssl', 'SSL/TLS — port 465 (cPanel default)'], ['starttls', 'STARTTLS — port 587'], ['none', 'None (not recommended)']].map(([v, l]) => `<option value="${v}" ${st.smtp_secure === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="two"><label class="field"><span>Mailbox address (full email)</span><input class="input" name="smtp_user" value="${esc(st.smtp_user)}" placeholder="dentflow@mk-roots.com" autocomplete="off"></label>
        <label class="field"><span>That mailbox's password</span><input class="input" name="smtp_pass" type="password" placeholder="${st.has_smtp_pass ? '•••••••• saved — type to change' : ''}" autocomplete="new-password"></label></div>
        <p class="hint" style="margin:-6px 0 14px">This is the cPanel mailbox's own password — separate from anyone's DentFlow password.</p>
        <label class="field"><span>Send as</span><input class="input" name="smtp_from" value="${esc(st.smtp_from)}" placeholder="MK Roots DentFlow &lt;dentflow@mk-roots.com&gt;"></label>
        <label class="switch" style="margin-bottom:12px"><input type="checkbox" name="smtp_strict" ${st.smtp_strict === '1' ? '' : 'checked'}> Allow an unverified certificate (tick this if the test email fails mentioning a certificate)</label>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="test-email">Send a test email</button><button class="btn primary" type="submit">Save</button></div>
        ${st.email_last_ok ? `<p class="hint">Last email sent ${ago(st.email_last_ok)}.</p>` : ''}${st.email_last_error ? `<p class="hint red">Last problem: ${esc(st.email_last_error)}</p>` : ''}</div></form>
      <form class="panel" data-form="settings-email2"><div class="panel-head"><h3>Company accounts</h3></div><div class="panel-body">
        <label class="field"><span>Company email domain</span><input class="input" name="email_domain" value="${esc(st.email_domain)}" placeholder="mk-roots.com"></label>
        <p class="hint" style="margin:-6px 0 14px">When set, every new person must have an address ending in this domain — they sign in with their company email.</p>
        <label class="field"><span>DentFlow address for links in emails</span><input class="input" name="public_url" value="${esc(st.public_url)}" placeholder="https://flow.mk-roots.com"></label>
        <p class="field" style="margin-bottom:8px"><span class="muted small">Email people about</span></p>
        <div class="mods">${[['requests', 'Requests', 'Asked of them, answered for them'], ['problems', 'Problems', 'Reported, escalated, resolved; security alerts'], ['submissions', 'Submissions', 'Submitted, verified, returned'], ['file_access', 'File access', 'Someone opened or downloaded a file (coordinator only)'], ['updates', 'Everything else', 'Projects, signatures, phases, progress, uploads']].map(([k, l, h]) => `<label class="mod"><input type="checkbox" name="type_${k}" ${types.includes(k) ? 'checked' : ''}><span><b>${l}</b><small>${h}</small></span></label>`).join('')}</div>
        <p class="hint">Each person can turn emails off for themselves in My account.</p>
        <div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Save</button></div></div></form></div>`;
  } else if (section === 'backup' && admin) {
    body = `<div class="cols half"><form class="panel" data-form="settings-backup"><div class="panel-head"><h3>Automatic backup</h3></div><div class="panel-body">
        <label class="field"><span>Backup folder on the server computer</span><input class="input" name="backup_dir" value="${esc(st.backup_dir)}" placeholder="D:\\Backups  or  C:\\Users\\MK\\OneDrive\\DentFlow"></label>
        <p class="hint" style="margin:-6px 0 14px">Use a OneDrive, Google Drive or Dropbox folder and every backup is copied to the cloud automatically. An external drive or network drive works too.</p>
        <div class="two"><label class="field"><span>Every day at</span><select class="select" name="backup_hour"><option value="">Off</option>${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${String(st.backup_hour) === String(h) ? 'selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select></label>
        <label class="field"><span>Keep database copies for</span><select class="select" name="backup_keep">${[7, 14, 30, 60, 90, 365].map((n) => `<option value="${n}" ${String(st.backup_keep) === String(n) ? 'selected' : ''}>${n} days</option>`).join('')}</select></label></div>
        <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="run-backup">Back up now</button><button class="btn primary" type="submit">Save</button></div>
        <p class="hint">${st.backup_last ? 'Last backup: ' + esc(st.backup_last) : 'No backup has run yet.'}</p></div></form>
      <div class="panel"><div class="panel-head"><h3>What is saved</h3></div><div class="panel-body stack small">
        <p>Each run saves a complete copy of the database (projects, submissions, signatures, requests, people, history) and copies every new uploaded file.</p>
        <p class="muted">Live data folder: <b>${esc(st.data_dir)}</b></p>
        <p class="muted">To restore, stop DentFlow, put the saved <b>.db</b> file back as <b>data\\dentflow.db</b> and the <b>uploads</b> folder back into <b>data</b>, then start it again.</p></div></div></div>`;
  } else if (section === 'access' && admin) {
    body = `<form class="panel" data-form="settings-access" style="max-width:720px"><div class="panel-head"><h3>Who sees the Overview</h3></div><div class="panel-body">
      <p class="muted small" style="margin-bottom:14px">The Overview, the activity feed, login activity and file-access alerts are for coordinators — anyone with the Coordinator role. Add a second coordinator in People if you need one.</p>
      <label class="switch"><input type="checkbox" name="ceo_overview" ${st.ceo_overview === '1' ? 'checked' : ''}> Also let the CEO see them</label>
      <div class="form-actions"><button class="btn primary" type="submit">Save</button></div></div></form>`;
  }
  else if (section === 'branding' && admin) {
    body = `<div class="cols half"><div class="panel"><div class="panel-head"><h3>Company name</h3></div><form class="panel-body" data-form="branding">
        <label class="field"><span>Name shown in the app</span><input class="input" name="name" value="${esc(S.branding.name)}" required></label>
        <label class="field"><span>Tagline (sign-in page)</span><input class="input" name="tagline" value="${esc(S.branding.tagline || '')}" placeholder="e.g. Medical turn-key projects"></label>
        <div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Save</button></div></form></div>
      <div class="panel"><div class="panel-head"><h3>Logo</h3><span class="muted small">PNG with transparent background works best</span></div><form class="panel-body" data-form="branding-logo">
        <div class="row" style="margin-bottom:14px">${S.branding.logo ? `<img class="logo-preview" src="${esc(S.branding.logo)}" alt="Current logo"><button class="btn sm ghost danger" type="button" data-act="logo-remove">Remove</button>` : `<span class="muted small">No logo uploaded — the MK Roots logo is shown.</span>`}</div>
        ${dropzone('Drop your logo here or click to choose', true)}<div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Upload logo</button></div></form></div>
      <div class="panel"><div class="panel-head"><h3>Sign-in photo</h3><span class="muted small">A wide photo of one of your projects</span></div><form class="panel-body" data-form="branding-photo">
        <div class="row" style="margin-bottom:14px">${S.branding.photo ? `<img class="logo-preview" style="height:90px" src="${esc(S.branding.photo)}" alt="Current sign-in photo">` : ''}${S.branding.photo ? `<button class="btn sm ghost danger" type="button" data-act="photo-remove">Remove photo</button>` : `<span class="muted small">No photo — the sign-in page shows the gold line art.</span>`}</div>
        ${dropzone('Drop a JPG or PNG here or click to choose', true)}<div class="form-error"></div><div class="form-actions"><button class="btn primary" type="submit">Upload photo</button></div></form></div></div>`;
  }
  return { eyebrow: 'Administration', title: 'Setup', sub: 'People, departments and their tools, email, backups and branding.', html: `<div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${section === k ? 'active' : ''}" href="#/setup/${k}">${l}</a>`).join('')}</div>${body}` };
}
function userForm(u) {
  const isNew = !u; u = u || { role: 'member', department_id: S.allDepts[0]?.id, active: 1 }; const self = !isNew && u.id === S.me.id;
  return `<h2>${isNew ? 'Add person' : 'Edit ' + esc(u.name)}</h2><p class="lead">${isNew ? 'They will sign in with this email and be asked to choose their own password.' : self ? 'This is your own account.' : 'Change their role or department, reset their password, or deactivate them.'}</p>${self ? `<div class="note-box">You can’t change your own role or switch yourself off — that protects you from locking everyone out. To change it, make a second coordinator first and sign in as them.</div>` : ''}
    <form data-form="${isNew ? 'add-user' : 'edit-user'}">${isNew ? '' : `<input type="hidden" name="id" value="${u.id}">`}
    <label class="field"><span>Full name</span><input class="input" name="name" value="${esc(u.name || '')}" required></label>
    <label class="field"><span>Company email</span><input class="input" name="email" type="email" value="${esc(u.email || '')}" required></label>
    <div class="two"><label class="field"><span>Role</span><select class="select" name="role" ${self ? 'disabled' : ''}>${['member', 'lead', 'ceo', 'admin'].map((r) => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE[r]}</option>`).join('')}</select></label>
    <label class="field ${u.role === 'admin' || u.role === 'ceo' ? 'hide' : ''}" data-dept-field><span>Department</span><select class="select" name="department_id">${deptOptions(u.department_id)}</select></label></div>
    <label class="field"><span>${isNew ? 'Temporary password (leave empty to make one up)' : 'New temporary password (leave empty to keep)'}</span><input class="input" name="temp_pw" minlength="8" autocomplete="off" data-lpignore="true" placeholder="${isNew ? 'e.g. changeme123' : ''}"></label>
    ${isNew ? `<label class="switch" style="margin-bottom:14px"><input type="checkbox" name="send_email" checked> Email them this password now</label>` : ''}
    ${isNew ? '' : `<div class="row wrap" style="gap:22px;margin-bottom:10px"><label class="switch"><input type="checkbox" name="active" ${u.active ? 'checked' : ''} ${self ? 'disabled' : ''}> Active (can sign in)</label><label class="switch"><input type="checkbox" name="email_notify" ${u.email_notify ? 'checked' : ''}> Email notifications</label></div>`}
    <p class="hint">Coordinators and the CEO see every department (so no department is needed). Leads verify their department's work and answer its requests. Members see only their own department. Changes reach the person’s screen within about 15 seconds.</p>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${isNew ? 'Add person' : 'Save changes'}</button></div></form>`;
}

VIEWS.setup = (a) => viewSetup(a || (isAdmin() ? 'people' : 'tasks'));

Object.assign(ACT, {
  'change-password': () => modal(`<h2>Change password</h2><form data-form="change-password"><label class="field"><span>Current password</span><input class="input" name="current" type="password" required></label><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" minlength="8" required></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  'photo-remove': () => confirmModal('Use the default photo?', 'Your uploaded sign-in photo will be removed.', 'Use default', async () => { await api.del('/api/branding/photo'); await loadBranding(); toast('Photo removed'); reload(); }, true),
  'logo-remove': () => confirmModal('Remove the logo?', 'The company initials will be shown instead until you upload another.', 'Remove', async () => { await api.del('/api/branding/logo'); await loadBranding(); toast('Logo removed'); reload(); }, true),
  'new-user': () => modal(userForm(null)),
  'my-account': () => modal(`<h2>My account</h2><p class="lead">${esc(S.me.name)} · ${esc(S.me.email)}</p>
    <form data-form="my-prefs" style="margin-bottom:18px"><label class="switch"><input type="checkbox" name="email_notify" ${S.me.email_notify ? 'checked' : ''}> Email me my notifications</label></form>
    <form data-form="change-password"><h3 style="margin-bottom:12px">Change password</h3><label class="field"><span>Current password</span><input class="input" name="current" type="password" required></label><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" minlength="8" required></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  'del-department': (el) => confirmModal(`Remove ${esc(el.dataset.name)}?`, 'If it has no people or history it is deleted. Otherwise it is hidden from everyone and its history is kept — you can restore it later.', 'Remove', async () => { const r = await api.del(`/api/departments/${el.dataset.id}`); await refreshMe(); toast(r.hidden ? 'Department hidden' : 'Department removed'); reload(); }, true),
  'restore-department': async (el) => { try { await api.patch(`/api/departments/${el.dataset.id}`, { active: 1 }); await refreshMe(); toast('Department restored'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'test-email': async (el) => { el.disabled = true; try { const r = await api.post('/api/settings/test-email', {}); toast('Test email sent to ' + r.to); } catch (e) { toast(e.message, 'err'); } finally { el.disabled = false; } }, // no reload: it would wipe SMTP fields typed but not saved yet
  'run-backup': async (el) => { el.disabled = true; try { const r = await api.post('/api/backup/run'); toast('Backup done'); reload(); } catch (e) { toast(e.message, 'err'); el.disabled = false; } },
  'email-login': (el) => confirmModal(S.test ? `Make a new password for ${esc(el.dataset.name)}?` : `Email a new password to ${esc(el.dataset.name)}?`,
    S.test ? 'This is a test copy, so no email is sent. A new temporary password is made and shown on screen. Their old password stops working and they will choose a new one at sign-in.' : `A new temporary password is generated and sent to ${esc(el.dataset.email)}. Their old password stops working and they will choose a new one at sign-in.`,
    S.test ? 'Make password' : 'Send', async () => { const r = await api.post(`/api/users/${el.dataset.id}/send-login`, {});
      if (r.emailed === false && r.password) setTimeout(() => modal(`<h2>New password for ${esc(el.dataset.name)}</h2><p class="lead">No email was sent because this is a test copy. Give them this temporary password yourself:</p><p class="lead"><strong>${esc(r.password)}</strong></p><div class="form-actions"><button class="btn primary" data-act="modal-close">Done</button></div>`), 0); // opens after confirmModal has closed itself
      else toast('Sent to ' + r.sent_to); }), // a button, so it belongs in ACT (it sat in FORM and never ran)
  'edit-user': (el) => modal(userForm(JSON.parse(el.dataset.user))),
  'del-template': (el) => confirmModal('Remove this task?', 'Existing submissions keep their record; the task no longer appears on new checklists.', 'Remove', async () => { await api.del(`/api/templates/${el.dataset.id}`); await refreshMe(); toast('Task removed'); reload(); }, true),
});
Object.assign(FORM, {
  'change-password': async (f, d) => { await api.post('/api/me/password', d); after('Password changed', () => {}); },
  'my-prefs': async (f) => { const v = f.querySelector('[name=email_notify]').checked; await api.patch('/api/me', { email_notify: v ? 1 : 0 }); S.me.email_notify = v ? 1 : 0; toast(v ? 'Emails on' : 'Emails off'); },
  'settings-email': async (f, d) => { d.smtp_strict = f.querySelector('[name=smtp_strict]').checked ? '0' : '1'; if (!d.smtp_pass) delete d.smtp_pass; await api.patch('/api/settings', d); toast('Saved'); reload(); },
  'settings-email2': async (f, d) => { const types = ['requests', 'problems', 'submissions', 'file_access', 'updates'].filter((k) => f.querySelector(`[name=type_${k}]`).checked); await api.patch('/api/settings', { email_domain: d.email_domain.replace(/^@/, ''), public_url: d.public_url, email_types: types.join(',') }); toast('Saved'); reload(); },
  'settings-backup': async (f, d) => { await api.patch('/api/settings', d); toast('Saved'); reload(); },
  'settings-access': async (f) => { await api.patch('/api/settings', { ceo_overview: f.querySelector('[name=ceo_overview]').checked ? '1' : '0' }); toast('Saved'); },
  branding: async (f, d) => { await api.patch('/api/branding', d); await loadBranding(); toast('Saved'); reload(); },
  'branding-photo': async (f) => { const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose an image first.'); await api.upload(file, null, '/api/branding/photo'); await loadBranding(); toast('Photo updated'); reload(); },
  'branding-logo': async (f) => { const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose an image first.'); await api.upload(file, null, '/api/branding/logo'); await loadBranding(); toast('Logo updated'); reload(); },
  'add-user': async (f, d) => { d.password = d.temp_pw || ''; delete d.temp_pw; d.send_email = f.querySelector('[name=send_email]').checked ? 1 : 0; const r = await api.post('/api/users', d);
    closeModal(); await refreshMe();
    if (d.send_email && r.emailed) toast(`Person added — login emailed to ${d.email}`);
    else if (d.send_email && r.emailError) toast(`Person added, but the email failed: ${r.emailError}`, 'err');
    else toast(`Person added — temporary password: ${r.password}`);
    reload(); },
  'edit-user': async (f, d) => { d.password = d.temp_pw || ''; delete d.temp_pw; d.active = f.querySelector('[name=active]').checked ? 1 : 0; d.email_notify = f.querySelector('[name=email_notify]').checked ? 1 : 0; await api.patch(`/api/users/${d.id}`, d); await refreshMe(); after('Saved'); },
  'add-template': async (f, d) => { await api.post('/api/templates', d); await refreshMe(); toast('Task added'); reload(); },
  'edit-department': async (f, d) => { d.modules = Object.keys(MODULE_INFO).filter((k) => f.querySelector(`[name=mod_${k}]`).checked); await api.patch(`/api/departments/${d.id}`, d); await refreshMe(); toast('Department saved'); reload(); },
  'add-department': async (f, d) => { await api.post('/api/departments', d); await refreshMe(); toast('Department added'); reload(); },
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  // My account: the email switch saves at once (a delegated listener; no inline handler, so a strict CSP allows it)
  if (t.matches('form[data-form="my-prefs"] input[name="email_notify"]')) t.form.requestSubmit();
  // a coordinator or the CEO needs no department
  if (t.matches('form select[name=role]')) { const wrap = t.closest('form').querySelector('[data-dept-field]'); if (wrap) wrap.classList.toggle('hide', t.value === 'admin' || t.value === 'ceo'); }
});
