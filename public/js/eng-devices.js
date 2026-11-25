/* Roots 1.7: Installation's devices dashboard (inst_devices). One short screen over the device register Installation already keeps: every
   device with its clinic and doctor, what it is, the day it was installed, its warranty and its next service. Add device creates the clinic
   once (found again by name or phone) and writes the register's own rows, so Clinics & devices sees the same device; Log service records the
   visit and moves the next service on. */
import { S, UI, ACT, FORM, api, modal, after, empty, modsOf } from './core.js';
import { esc, fmtDate, icon } from './format.js';
import { instPage } from './installation.js';

const STATUS = { in_use: ['In use', 'verified'], out_of_service: ['Out of service', 'declined'], at_agent: ['At the agent', 'waiting'], delivered: ['Delivered', ''], planned: ['Planned', ''] };
const HIST = { added: 'Added', edited: 'Edited', serviced: 'Serviced', repaired: 'Repaired', checked: 'Checked', checked_no_visit: 'Checked', warranty_added: 'Warranty added',
  warranty_changed: 'Warranty changed', warranty_started: 'Warranty started', warranty_void: 'Warranty voided', moved: 'Moved', status: 'Status changed', part_replaced: 'Part replaced',
  verified: 'Details checked', note: 'Note', replaced: 'Replaced', site_checked: 'Site points checked', not_installed: 'Not installed' };
const doc = (x) => (!x.doctor ? '' : /^dr\.?\s/i.test(x.doctor) ? x.doctor : `Dr ${x.doctor}`); // a saved "Dr X" is never doubled
const soon = (days, days2) => (days == null ? '' : days < 0 ? `<span class="red">${Math.abs(days)} days ago</span>` : days <= days2 ? `<span class="waiting">in ${days} days</span>` : `${days} days`);

function deviceRow(x, regDept) {
  const [word, cls] = STATUS[x.status] || ['', ''];
  const hist = (x.history || []).map((h) => `${fmtDate(h.date)} ${HIST[h.action] || h.action}`).join(' · ');
  const warranty = x.warranty_end ? `${x.warranty_start ? `${fmtDate(x.warranty_start)} to ` : 'until '}${fmtDate(x.warranty_end)} (${soon(x.warranty_days, 60)})` : 'not recorded';
  return `<div class="item"><div class="row between wrap"><div class="grow">
    <div class="row wrap gap-8"><span class="ttl" dir="auto">${esc(`${x.brand} ${x.model}`.trim() || x.category_label)}</span><span class="status ${cls}">${word}</span><span class="badge2">${esc(x.category_label)}</span></div>
    <div class="muted small"><bdi>${esc(x.clinic_name)}</bdi>${x.doctor ? ` · <bdi>${esc(doc(x))}</bdi>` : ''}${x.phone ? ` · <span dir="ltr">${esc(x.phone)}</span>` : ''}${x.area ? ` · ${esc(x.area)}` : ''} · ${esc(x.no)}</div>
    <div class="muted small">Installed ${x.install_date ? fmtDate(x.install_date) : 'date not recorded'} · ${esc(x.room || 'No room')}${x.serial && !x.serial_unknown ? ` · serial ${esc(x.serial)}` : ' · serial not recorded'}</div>
    <div class="muted small">Warranty ${warranty} · Service ${x.next_service_date ? `${fmtDate(x.next_service_date)} (${soon(x.service_days, 30)})` : 'not scheduled'}${x.last_service_date ? ` · last serviced ${fmtDate(x.last_service_date)}` : ''}</div>
    ${hist ? `<div class="muted tiny mt-4">${hist}</div>` : ''}
    ${x.notes ? `<div class="small text-main mt-4" dir="auto">${esc(x.notes)}</div>` : ''}</div>
    <div class="row wrap end">${regDept ? `<a class="btn sm quiet" href="#/dept/${regDept}/inst_register?device=${x.id}">Full record</a>` : ''}<button class="btn sm" data-act="eng-service" data-id="${x.id}">Log service</button>
      <button class="btn sm quiet" data-act="eng-edit" data-id="${x.id}">Edit</button></div></div></div>`;
}

export async function engDevicesView(dep) {
  const d = await api.get('/api/eng/devices'); S.eng = d;
  const t = d.totals;
  const stats = `<div class="stats"><div class="stat"><div class="n">${t.in_use}</div><div class="l">Devices in use</div></div>
    <div class="stat"><div class="n">${t.clinics}</div><div class="l">Clinics</div></div>
    <div class="stat"><div class="n ${t.warranty_soon ? 'waiting' : ''}">${t.warranty_soon}</div><div class="l">Warranty ending soon</div></div>
    <div class="stat"><div class="n ${t.service_due ? 'waiting' : ''}">${t.service_due}</div><div class="l">Service due</div></div></div>`;
  const regDept = modsOf(dep.id).includes('inst_register') ? dep.id : null;
  // the same records, seen in full: the register (warranties, papers, per-project summaries) and the jobs with their requests and approvals
  const links = `<div class="row wrap gap-8 mb-12">${regDept ? `<a class="btn sm quiet" href="#/dept/${regDept}/inst_register">Clinics &amp; devices</a>` : ''}${modsOf(dep.id).includes('inst_jobs') ? `<a class="btn sm quiet" href="#/dept/${dep.id}/inst_jobs">Service &amp; installation jobs</a>` : ''}</div>`;
  const body = `${stats}${links}<p class="muted small measure mb-16">Every device the engineers installed, with the doctor and clinic it belongs to, its install date, warranty and service dates, and its last history lines. Add a device here and it appears in Clinics &amp; devices too; log a service to move its next date on.</p>
    <div class="panel list">${d.devices.length ? d.devices.map((x) => deviceRow(x, regDept)).join('') : empty('No devices yet', 'Add the first device: the clinic, the doctor, what was installed and when, and its warranty.')}</div>`;
  return instPage(dep, 'eng_devices', body, `<button class="btn primary" data-act="eng-add" data-dep="${dep.id}">${icon('plus')} Add device</button>`);
}

// ---------------------------------------------------------------- the forms
const catOptions = (value) => `<option value="">Choose…</option>${((S.eng || {}).categories || []).map((c) => `<option value="${esc(c.key)}" ${value === c.key ? 'selected' : ''}>${esc(c.label)}${c.service_months ? ` · every ${c.service_months} months` : ''}</option>`).join('')}`;
const roomOptions = (value) => ((S.eng || {}).rooms || []).map((r) => `<option value="${esc(r)}" ${value === r ? 'selected' : ''}>${esc(r)}</option>`).join('');
const clinics = () => [...new Set(((S.eng || {}).devices || []).map((x) => x.clinic_name))].slice(0, 60);
const addForm = () => `<h2>Add a device</h2><p class="lead">The clinic and doctor, what was installed, the day it was installed and its warranty. A clinic already in the register is found by its name or phone.</p>
  <form data-form="eng-device"><input type="hidden" name="id" value="">
  <label class="field"><span>Clinic</span><input class="input" name="clinic_name" list="eng-clinics" maxlength="200" required dir="auto"><datalist id="eng-clinics">${clinics().map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist></label>
  <div class="two"><label class="field"><span>Doctor</span><input class="input" name="doctor" maxlength="200" dir="auto"></label>
    <label class="field"><span>Phone</span><input class="input" name="phone" maxlength="40" inputmode="tel" dir="ltr"></label></div>
  <div class="two"><label class="field"><span>Device category</span><select class="select" name="category" required>${catOptions('')}</select></label>
    <label class="field"><span>Room</span><select class="select" name="room">${roomOptions('Operatory 1')}</select></label></div>
  <div class="two"><label class="field"><span>Brand</span><input class="input" name="brand" maxlength="120" required dir="auto"></label>
    <label class="field"><span>Model</span><input class="input" name="model" maxlength="120" required dir="auto"></label></div>
  <div class="two"><label class="field"><span>Serial</span><input class="input" name="serial" maxlength="120" dir="ltr" autocomplete="off"></label>
    <label class="field"><span>Installed on</span><input class="input" type="date" name="install_date" value="${(S.eng || {}).today || ''}"></label></div>
  <div class="two"><label class="field"><span>Warranty (months)</span><input class="input" name="warranty_months" inputmode="numeric" placeholder="12"></label>
    <label class="field"><span>Warranty from</span><input class="input" name="warranty_provider" maxlength="200" placeholder="The agent, the maker…" dir="auto"></label></div>
  <div class="two"><label class="field"><span>Service every (months)</span><input class="input" name="service_months" inputmode="numeric" placeholder="6"></label><span></span></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto"></textarea></label>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save device</button></div></form>`;
const editForm = (x) => `<h2>Edit ${esc(`${x.brand} ${x.model}`.trim() || x.no)}</h2><p class="lead"><bdi>${esc(x.clinic_name)}</bdi>${x.doctor ? ` · <bdi>${esc(doc(x))}</bdi>` : ''} · ${esc(x.no)}</p>
  <form data-form="eng-device"><input type="hidden" name="id" value="${x.id}">
  <div class="two"><div class="field"><span>Category</span><div class="small text-main">${esc(x.category_label)}</div></div>
    <label class="field"><span>Room</span><select class="select" name="room">${roomOptions(x.room)}</select></label></div>
  <div class="two"><label class="field"><span>Brand</span><input class="input" name="brand" value="${esc(x.brand)}" maxlength="120" required dir="auto"></label>
    <label class="field"><span>Model</span><input class="input" name="model" value="${esc(x.model)}" maxlength="120" required dir="auto"></label></div>
  <div class="two"><label class="field"><span>Serial</span><input class="input" name="serial" value="${esc(x.serial)}" maxlength="120" dir="ltr" autocomplete="off"></label>
    <label class="field"><span>Installed on</span><input class="input" type="date" name="install_date" value="${x.install_date || ''}"></label></div>
  <div class="two"><label class="field"><span>Service every (months)</span><input class="input" name="service_months" value="${x.service_months ?? ''}" inputmode="numeric"></label>
    <label class="field"><span>Warranty (months from install)</span><input class="input" name="warranty_months" inputmode="numeric" placeholder="Leave empty to keep it"></label></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(x.notes || '')}</textarea></label>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`;
const serviceForm = (x) => `<h2>Log a service</h2><p class="lead"><bdi>${esc(x.clinic_name)}</bdi> · ${esc(`${x.brand} ${x.model}`.trim() || x.no)}</p>
  <form data-form="eng-service"><input type="hidden" name="id" value="${x.id}">
  <label class="field"><span>Service date</span><input class="input" type="date" name="date" value="${(S.eng || {}).today || ''}"></label>
  <label class="field"><span>What was done</span><textarea class="textarea" name="note" dir="auto" placeholder="Routine service, parts changed, what the doctor said…"></textarea></label>
  <p class="hint">${x.service_months ? `The next service is set ${x.service_months} months after this date.` : 'This device has no service interval, so its next service date stays as it is.'}</p>
  <div class="form-error" role="alert"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save service</button></div></form>`;
const byId = (id) => (((S.eng || {}).devices || []).find((x) => x.id === Number(id)) || {});

Object.assign(ACT, {
  'eng-add': () => modal(addForm()),
  'eng-edit': (el) => modal(editForm(byId(el.dataset.id))),
  'eng-service': (el) => modal(serviceForm(byId(el.dataset.id))),
});
Object.assign(FORM, {
  'eng-device': async (f, d) => {
    if (d.id) await api.patch(`/api/eng/devices/${d.id}`, d);
    else await api.post('/api/eng/devices', d);
    after(d.id ? 'Device saved' : 'Device added');
  },
  'eng-service': async (f, d) => { await api.post(`/api/eng/devices/${d.id}/service`, { date: d.date, note: d.note }); after('Service logged'); },
});
UI.engTab = (dep) => engDevicesView(dep);
