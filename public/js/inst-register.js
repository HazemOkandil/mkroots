/* Installation 1.6: the Clinics & devices tab (inst_register; spec 5.10-5.13). installation.js hands it over (UI.instRegister); like the other
   Installation tabs it never loads the department workspace. One tab, four screens chosen by the address:
     #/dept/<id>/inst_register                                   the clinic list (5.10)    gold: Add clinic
     …?clinic=<id>[&tab=devices|projects|jobs|timeline|papers]   the clinic page (5.11)    gold: Add device
     …?device=<id>                                               the device page (5.12)    gold: Details checked on site (while not checked)
     …?add=device&clinic=<id>[&project=<id>]                     Add device (5.13)         gold: Save device, then Add another like this
     …?project=<id>                                              the project summary (3.3) gold: Add device (when it has a clinic)
     …?papers=all[&page=n]                                       Clinic & device papers (5.22)
   The server decides who may do what; this page only leaves out what the person cannot use. Names sit in a box of their own direction
   (dir="auto"), so an Arabic clinic or doctor reads right to left without turning the page; long names wrap. Task 6 builds these; Task 7
   adds By project, Papers and the project summary; Tasks 8 (photos), 9 (Jobs, New job) and 15 (Import) fill the rest. */
import { UI, ACT, FORM, S, api, empty, modal, closeModal, toast, go, after, isOversight, isAdmin, $ } from './core.js';
import { photoField, sendPhotos, photoTile, formKey } from './photo.js';
import { esc, fmtDate, fmtDayTime, fmtSize, ext, icon, phaseLabel } from './format.js';
import { instPage, instHome } from './installation.js';
import { seenOf } from './requests.js';
import { xhrUpload, uploadFile, PIECE, checkSize, dropzone, upShow, upHide } from './upload.js';

const TONE = { green: 'st-done', amber: 'st-waiting', red: 'st-problem', 'blue-grey': 'st-brief', grey: 'st-brief' };
const STATUS_TONE = { planned: 'st-brief', delivered: 'st-brief', in_use: 'st-done', out_of_service: 'st-problem', at_agent: 'st-waiting', removed: 'st-brief', replaced: 'st-brief' };
const STATUS_WORD = { planned: 'Planned', delivered: 'Delivered', in_use: 'In use', out_of_service: 'Out of service', at_agent: 'At the agent', removed: 'Removed', replaced: 'Replaced' };
// the moves a device may make (spec 14.6.1, the server's DEVICE_MOVES); any status may also go to Removed or Replaced by…
const MOVES = { planned: ['delivered', 'in_use'], delivered: ['in_use'], in_use: ['out_of_service', 'at_agent'], out_of_service: ['in_use'], at_agent: ['in_use'] };
const W_KIND = { manufacturer: 'Manufacturer (through the agent)', mkroots: 'MK Roots', contract: 'Service contract', extended: 'Extension', part: 'Replaced part' };
const W_BASIS = { install: 'Install date', handover: 'Handover date', invoice: 'Invoice date', delivery: 'Delivery date', activation: 'Activation date', manual: 'A date I type' };
const W_SCOPE = { parts_labour: 'Parts and labour', parts_only: 'Parts only', labour_only: 'Labour only', unknown: 'Unknown' };
const ENUM = {
  supplied_by: { unknown: 'Unknown', mkroots: 'MK Roots', other_company: 'Another company', clinic: 'The clinic' },
  channel: { unknown: 'Unknown', agent: 'Through the agent', direct: 'Direct from the maker', second_hand: 'Second hand' },
  installed_by: { unknown: 'Unknown', mkroots: 'MK Roots', agent: 'The agent', other: 'Someone else' },
  power_protection: { unknown: 'Unknown', stabiliser: 'Stabiliser', ups: 'UPS', both: 'Stabiliser and UPS', none: 'None' },
  earthing_checked: { unknown: 'Unknown', yes: 'Yes', no: 'No' },
  water_source: { unknown: 'Unknown', mains: 'Mains', distilled: 'Distilled', ro: 'RO (water filter)', bottle: 'Bottle', none: 'None' },
  service_by: { either: 'MK Roots or the agent', mkroots: 'MK Roots', agent: 'The agent', other_company: 'Another company', unknown: 'Unknown' },
};
const NEEDS = { power: 'Power', circuit: 'Own circuit', earthing: 'Earthing', water: 'Water', drain: 'Drain', air: 'Air', suction: 'Suction', data: 'Data', floor_box: 'Floor box', wall_fixing: 'Wall fixing', shielding: 'Shielding', ventilation: 'Ventilation' };
const KINDS = { clinic: 'Clinic', lab: 'Lab', hospital: 'Hospital', other: 'Other' };
const EVENT = { added: 'Added', edited: 'Edited', merged_in: 'Another clinic merged in', merged_away: 'Merged into another clinic', voided: 'Voided', linked_project: 'Project linked',
  link_changed: 'Project link changed', devices_listed: 'Devices listed', imported: 'Imported', planned: 'Planned', delivered: 'Delivered', installed: 'Installed',
  warranty_added: 'Warranty added', warranty_changed: 'Warranty changed', warranty_started: 'Warranty started', warranty_void: 'Warranty voided', serviced: 'Serviced',
  repaired: 'Repaired', checked: 'Checked', checked_no_visit: 'Checked (no visit)', site_checked: 'Site points checked', not_installed: 'Not installed',
  part_replaced: 'Part replaced', moved: 'Moved', status: 'Status changed', replaced: 'Replaced', verified: 'Details checked on site', service_changed: 'Service interval changed',
  merged: 'Merged', alert: 'Alert', note: 'Note', paper_linked: 'Paper attached', paper_unlinked: 'Paper unlinked' };
const PAPER_TYPES = { warranty_card: 'Warranty card', invoice: 'Invoice', delivery_note: 'Delivery note', manual: 'Manual', install_report: 'Installation report',
  xray_licence: 'X-ray licence', qa_report: 'QA report', quote: 'Quotation', service_report: 'Service report', spreadsheet: 'Spreadsheet', whatsapp_media: 'WhatsApp media', other: 'Other' };
const FIELD = { room: 'Room', doctor: 'Doctor', phone: 'Phone', phone2: 'Second phone', name: 'Name', status: 'Status', clinic_id: 'Clinic', start_date: 'Start', end_date: 'End',
  months: 'Months', service_months: 'Service interval (months)', next_service_date: 'Next service', install_date: 'Install date', handover_date: 'Handover date',
  check_details: 'Check details', serial: 'Serial', serial_unknown: 'Serial unknown', replaced_by_id: 'Replaced by' };

const base = (dep) => `#/dept/${dep.id}/inst_register`;
const badge = (text, cls) => `<span class="badge ${cls}">${esc(text)}</span>`;
const word = (w) => (w ? badge(w.word, TONE[w.tone] || 'st-brief') : '');
const nameBox = (s, cls = 'inst-name') => `<div class="${cls}" dir="auto">${esc(s)}</div>`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${esc(k)}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const western = (s) => String(s ?? '').replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
const numOf = (s) => { const m = /(\d+)/.exec(western(s)); return m ? Number(m[1]) : null; }; // "C-12", "d 1043", "١٢" -> the number
const dl = (rows) => { const r = rows.filter(([, v]) => v !== '' && v != null); return r.length ? `<dl class="inst-kv">${r.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '<p class="muted small">Nothing recorded yet.</p>'; };
const txt = (s) => (s ? `<span dir="auto">${esc(s)}</span>` : '');
const day = (s) => (s ? esc(fmtDate(s)) : '');
const formActions = (label) => `<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${label}</button></div>`;

// ---------------------------------------------------------------- the clinic list (5.10)
async function listView(dep, qs) {
  const p = new URLSearchParams(); for (const k of ['q', 'area', 'filter', 'page']) if (qs.get(k)) p.set(k, qs.get(k));
  const d = await api.get('/api/inst/clinics' + (String(p) ? '?' + p : ''));
  const filters = { '': 'All clinics', check: 'Check details', unverified: 'Not checked on site yet', imported: 'Imported', warranty: 'Warranty ending', no_start: 'Warranty with no start date', service: 'Service due', ...(d.can_oversee ? { voided: 'Voided' } : {}) };
  const find = `<form class="filters inst-filters" data-form="inst-clinic-find" data-base="${base(dep)}" role="search">
    <input class="input" name="q" type="search" value="${esc(qs.get('q') || '')}" placeholder="Clinic, doctor or phone" aria-label="Search clinics" dir="auto">
    <select class="select" name="area" aria-label="Area"><option value="">Every area</option>${d.areas.map((a) => `<option value="${esc(a)}"${a === qs.get('area') ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select>
    <select class="select" name="filter" aria-label="Show">${opts(filters, qs.get('filter') || '')}</select>
    <button class="btn" type="submit">${icon('search')} Search</button></form>`;
  const counts = (c) => [badge(plural(c.devices, 'device'), 'st-brief'), c.warranties_ending ? badge(plural(c.warranties_ending, 'warranty ending', 'warranties ending'), 'st-waiting') : '',
    c.service_due ? badge(`${c.service_due} due for service`, 'st-waiting') : '', c.open_jobs ? badge(plural(c.open_jobs, 'open job'), 'st-progress') : '',
    c.not_checked ? badge(`${c.not_checked} not checked on site`, 'st-waiting') : '', c.no_start ? badge(plural(c.no_start, 'warranty with no start date', 'warranties with no start date'), 'st-problem') : '',
    c.check_details ? badge('Check details', 'st-waiting') : '', c.voided ? badge('Voided', 'st-problem') : ''].join('');
  const rows = d.clinics.map((c) => `<a class="item clickable inst-row" href="${base(dep)}?clinic=${c.id}">
      <div class="inst-row-main">${nameBox(c.name)}<div class="small muted inst-meta">${c.doctor ? txt(c.doctor) + ' · ' : ''}${c.area ? txt(c.area) + ' · ' : ''}${esc(c.no)}</div></div>
      <div class="inst-counts">${counts(c)}</div></a>`).join('');
  const searching = [...p.keys()].some((k) => k !== 'page');
  const page = (n, label) => { const x = new URLSearchParams(p); x.set('page', String(n)); return `<a class="btn sm quiet" href="${base(dep)}?${x}">${label}</a>`; };
  const pager = d.pages > 1 ? `<div class="row between wrap mt-12 inst-pager"><span class="muted small">Page ${d.page} of ${d.pages} · ${plural(d.total, 'clinic')}</span><span class="row">${d.page > 1 ? page(d.page - 1, 'Previous') : ''}${d.page < d.pages ? page(d.page + 1, 'Next') : ''}</span></div>` : '';
  const body = find + `<div class="row mb-12"><a class="btn sm quiet" href="${base(dep)}?papers=all">${icon('file')} Clinic & device papers</a></div><div class="panel list">${rows || empty(searching ? 'No clinics match' : 'No clinics yet', searching ? 'Try another name, phone or filter.' : 'Add the first clinic, then its devices and their warranties.')}</div>${pager}`;
  return instPage(dep, 'inst_register', body, `<button class="btn primary" data-act="inst-add-clinic" data-base="${base(dep)}">${icon('plus')} Add clinic</button>`);
}
FORM['inst-clinic-find'] = (f, data) => {
  const p = new URLSearchParams(); for (const k of ['q', 'area', 'filter']) if (data[k]) p.set(k, data[k]);
  go(f.dataset.base + (String(p) ? '?' + p : ''));
};

// ---------------------------------------------------------------- clinics: add, edit, merge, void
const clinicFields = (c = {}) => `
  <label class="field"><span>Clinic name</span><input class="input" name="name" maxlength="200" required dir="auto" value="${esc(c.name || '')}"></label>
  <div class="two"><label class="field"><span>Doctor</span><input class="input" name="doctor" dir="auto" value="${esc(c.doctor || '')}"></label>
    <label class="field"><span>Kind</span><select class="select" name="kind">${opts(KINDS, c.kind || 'clinic')}</select></label></div>
  <div class="two"><label class="field"><span>Phone</span><input class="input" name="phone" type="tel" inputmode="tel" dir="ltr" value="${esc(c.phone || '')}"></label>
    <label class="field"><span>Second phone</span><input class="input" name="phone2" type="tel" inputmode="tel" dir="ltr" value="${esc(c.phone2 || '')}"></label></div>
  <div class="two"><label class="field"><span>Area</span><input class="input" name="area" dir="auto" value="${esc(c.area || '')}"></label>
    <label class="field"><span>City</span><input class="input" name="city" dir="auto" value="${esc(c.city || '')}"></label></div>
  <label class="field"><span>Address</span><input class="input" name="address" dir="auto" value="${esc(c.address || '')}"></label>
  <div class="two"><label class="field"><span>Map link</span><input class="input" name="map_link" type="url" dir="ltr" placeholder="https://" value="${esc(c.map_link || '')}"></label>
    <label class="field"><span>Hours</span><input class="input" name="hours" dir="auto" value="${esc(c.hours || '')}"></label></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(c.notes || '')}</textarea></label>`;
ACT['inst-add-clinic'] = (el) => modal(`<h2>Add clinic</h2><form data-form="inst-clinic-add" data-base="${esc(el.dataset.base)}">${clinicFields()}
  <input type="hidden" name="force" value=""><div class="inst-possible hide" role="status"></div>${formActions('Add clinic')}</form>`, true);
FORM['inst-clinic-add'] = async (f, data) => {
  try {
    const r = await api.post('/api/inst/clinics', { ...data, force: data.force === '1' });
    closeModal(); toast(`Added ${r.no}`); go(`${f.dataset.base}?clinic=${r.id}`);
  } catch (e) {
    if (e.status !== 409 || !e.data || !Array.isArray(e.data.possible)) throw e;
    // the duplicate guard (4.4): Use this one, or It is a different clinic (sent again with force, and logged)
    const box = f.querySelector('.inst-possible');
    box.innerHTML = `<p class="small">${esc(e.message)}</p><div class="list">${e.data.possible.map((c) => `<div class="item row between wrap">
      <div class="inst-row-main">${nameBox(c.name)}<div class="small muted">${txt(c.doctor)}${c.phone ? ' · <bdi dir="ltr">' + esc(c.phone) + '</bdi>' : ''} · C-${c.id}</div></div>
      <a class="btn sm" href="${f.dataset.base}?clinic=${c.id}" data-act="modal-close">Use this one</a></div>`).join('')}</div>
      <button class="btn sm mt-8" type="button" data-act="inst-force-clinic">It is a different clinic</button>`;
    box.classList.remove('hide');
    return false;
  }
};
ACT['inst-force-clinic'] = (el) => { const f = el.closest('form'); f.querySelector('[name=force]').value = '1'; f.requestSubmit(); };
ACT['inst-edit-clinic'] = () => {
  const c = S.instClinic; if (!c) return;
  modal(`<h2>Edit ${esc(c.no)}</h2><form data-form="inst-clinic-edit" data-id="${c.id}" data-at="${esc(c.updated_at)}">${clinicFields(c)}
    <label class="check mb-12"><input type="checkbox" name="check_details"${c.check_details ? ' checked' : ''}> The details still need checking</label>${formActions('Save')}</form>`, true);
};
FORM['inst-clinic-edit'] = async (f, data) => {
  await api.patch(`/api/inst/clinics/${f.dataset.id}`, { ...data, check_details: data.check_details === 'on', base_updated_at: f.dataset.at });
  after('Clinic saved');
};
const reasonModal = (title, form, id, extra = '', label = 'Save') => modal(`<h2>${title}</h2><form data-form="${form}" data-id="${id}">${extra}
  <label class="field"><span>Why?</span><textarea class="textarea" name="reason" required dir="auto"></textarea></label>${formActions(label)}</form>`);
ACT['inst-merge-clinic'] = (el) => reasonModal('Merge with another clinic', 'inst-clinic-merge', el.dataset.id,
  `<p class="lead">This clinic's devices, open jobs and project links move to the clinic you keep. This clinic stays in the records as merged.</p>
  <label class="field"><span>Clinic to keep (C-number)</span><input class="input" name="into" required placeholder="C-12" dir="ltr"></label>`, 'Merge');
FORM['inst-clinic-merge'] = async (f, data) => { const r = await api.post(`/api/inst/clinics/${f.dataset.id}/merge`, { into_id: numOf(data.into), reason: data.reason }); closeModal(); toast('Clinics merged'); go(location.hash.replace(/clinic=\d+/, `clinic=${r.id}`)); };
ACT['inst-void-clinic'] = (el) => reasonModal('Void this clinic (wrong entry)', 'inst-clinic-void', el.dataset.id, '<p class="lead">Nothing is deleted: the clinic is kept with who voided it and why.</p>', 'Void');
FORM['inst-clinic-void'] = async (f, data) => { await api.post(`/api/inst/clinics/${f.dataset.id}/void`, { reason: data.reason }); after('Clinic voided'); };

// ---------------------------------------------------------------- history lines (clinic Timeline, device History)
const show = (v) => (v === null || v === undefined || v === '' ? '—' : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? fmtDate(v) : String(v));
// photos (the device page): the device's photos by id, so a note shows its own photos under it; elsewhere a line says how many
function timelineHtml(rows, more, moreHref, photos = null) {
  if (!rows.length) return empty('Nothing recorded yet');
  const item = (e) => {
    const changes = e.detail && typeof e.detail === 'object' ? Object.entries(e.detail).filter(([, v]) => v && typeof v === 'object' && 'old' in v && 'new' in v) : [];
    const pids = e.detail && Array.isArray(e.detail.photo_ids) ? e.detail.photo_ids : [];
    const pics = !pids.length ? '' : photos ? `<div class="photo-list photo-list-sm">${pids.map((id) => photos.get(id)).filter(Boolean).map((p) => photoTile(p)).join('')}</div>`
      : `<div class="small muted">${plural(pids.length, 'photo')}</div>`;
    const who = e.user_name ? `<bdi>${esc(e.user_name)}</bdi>` : 'Roots';
    const from = e.source === 'import' ? ' · from the import' : e.source === 'visit' ? ' · from a visit' : e.source === 'system' ? '' : ' · by hand';
    return `<li class="inst-tl-item"><div class="row between wrap"><b>${esc(EVENT[e.action] || e.action)}${e.kind === 'device' && e.device_id ? ` · D-${e.device_id}` : ''}</b>
      <span class="small muted">${esc(fmtDayTime(e.at))} · ${who}${from}</span></div>
      ${e.note ? `<div class="small" dir="auto">${esc(e.note)}</div>` : ''}
      ${changes.length ? `<ul class="inst-changes small muted">${changes.map(([k, v]) => `<li>${esc(FIELD[k] || k.replace(/_/g, ' '))}: from <span dir="auto">${esc(show(v.old))}</span> to <span dir="auto">${esc(show(v.new))}</span></li>`).join('')}</ul>` : ''}${pics}</li>`;
  };
  return `<ul class="inst-tl">${rows.map(item).join('')}</ul>${more ? `<div class="mt-12"><a class="btn sm quiet" href="${moreHref}">Older</a></div>` : ''}`;
}

// ---------------------------------------------------------------- the clinic page (5.11)
const statusBadge = (dv) => badge(dv.status_word || STATUS_WORD[dv.status] || dv.status, STATUS_TONE[dv.status] || 'st-brief');
const deviceRow = (dep, dv, sub = false) => `<a class="item clickable inst-row inst-dev${sub ? ' inst-sub' : ''}" href="${base(dep)}?device=${dv.id}">
  <div class="inst-row-main">${nameBox(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}<div class="small muted inst-meta">${esc(dv.category_label)} · ${esc(dv.no)} · ${dv.serial ? `SN <bdi dir="ltr">${esc(dv.serial)}</bdi>` : 'Serial unknown'}</div></div>
  <div class="inst-counts">${statusBadge(dv)}${word(dv.word)}${dv.not_checked ? badge('Not checked on site yet', 'st-waiting') : ''}${dv.possible_dup_of ? badge(`Possible duplicate of D-${dv.possible_dup_of}`, 'st-waiting') : ''}${dv.voided ? badge('Voided', 'st-problem') : ''}</div></a>`;
function devicesByRoom(dep, devices) {
  if (!devices.length) return `<div class="panel">${empty('No devices yet', 'Add the devices at this clinic, room by room.')}</div>`;
  const ids = new Set(devices.map((x) => x.id)), rooms = new Map();
  for (const dv of devices) if (!dv.parent_id || !ids.has(dv.parent_id)) { if (!rooms.has(dv.room)) rooms.set(dv.room, []); rooms.get(dv.room).push(dv); }
  return [...rooms].map(([room, list]) => `<div class="section-title spaced"><h2 dir="auto">${esc(room)}</h2><span class="muted">${plural(list.length, 'device')}</span></div>
    <div class="panel list">${list.map((dv) => deviceRow(dep, dv) + devices.filter((x) => x.parent_id === dv.id).map((x) => deviceRow(dep, x, true)).join('')).join('')}</div>`).join('');
}
async function clinicView(dep, id, tab, qs) {
  const tp = Number(qs.get('tpage')) || 1;
  const d = await api.get(`/api/inst/clinics/${id}${tab === 'timeline' && tp > 1 ? '?tpage=' + tp : ''}`);
  const back = `<a class="btn quiet sm mb-12" href="${base(dep)}">${icon('arrow-left', { dir: true })} Clinics & devices</a>`;
  if (d.merged_into) return instPage(dep, 'inst_register', `${back}<div class="panel panel-body">This clinic was merged into <a href="${base(dep)}?clinic=${d.merged_into}">C-${d.merged_into}</a>.</div>`);
  const c = d.clinic; S.instClinic = c;
  const contact = [c.doctor ? txt(c.doctor) : '',
    [c.phone, c.phone2].filter(Boolean).map((ph) => `<a href="tel:${esc(ph.replace(/[^\d+]/g, ''))}" dir="ltr">${esc(ph)}</a>`).join(' · '),
    [c.address, c.area, c.city].filter(Boolean).map(txt).join(' · '), c.hours ? `Hours: ${txt(c.hours)}` : '',
    c.map_link ? `<a href="${esc(c.map_link)}" target="_blank" rel="noopener noreferrer">Open the map ${icon('external')}</a>` : ''].filter(Boolean).map((x) => `<div class="small">${x}</div>`).join('');
  S.instLinkable = d.linkable_projects || [];
  const over = d.can_oversee && !c.voided_at ? `<span class="inst-apart row wrap"><button class="btn sm quiet" data-act="inst-link-project" data-id="${c.id}">Link a project</button><button class="btn sm quiet" data-act="inst-merge-clinic" data-id="${c.id}">Merge with…</button><button class="btn sm quiet danger" data-act="inst-void-clinic" data-id="${c.id}">Void (wrong entry)</button></span>` : '';
  const head = `<div class="panel panel-body inst-head">
    <div class="row between wrap"><h2 class="inst-title" dir="auto">${esc(c.name)}</h2><span class="muted small">${esc(c.no)} · ${esc(KINDS[c.kind] || c.kind)}</span></div>
    ${contact}${c.notes ? `<div class="small muted mt-8" dir="auto">${esc(c.notes)}</div>` : ''}
    <div class="row wrap mt-8">${c.check_details ? badge('Check details', 'st-waiting') : ''}${c.voided_at ? badge(`Voided: ${c.void_reason}`, 'st-problem') : ''}</div>
    <div class="row wrap mt-12">${c.voided_at ? '' : '<button class="btn sm quiet" data-act="inst-edit-clinic">Edit</button>'}${over}</div></div>`;
  const tabs = [['devices', 'Devices', d.devices.length], ['projects', 'By project', d.projects.length], ['jobs', 'Jobs', d.jobs.length], ['timeline', 'Timeline'], ['papers', 'Papers', d.papers_total]];
  const strip = `<div class="tabs sub">${tabs.map(([k, l, n]) => `<a class="tab ${k === tab ? 'active' : ''}" href="${base(dep)}?clinic=${c.id}&tab=${k}">${l}${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</div>`;
  let body;
  if (tab === 'projects') {
    // By project (5.11): each linked project's summary (3.3): its devices with expected and actual dates and warranties, the two site visits, its
    // jobs and its installation timeline. A project Installation may not read (an archived one with no record of its own) shows its name only.
    const sums = await Promise.all(d.projects.map((p) => api.get(`/api/inst/projects/${p.id}`).catch(() => null)));
    body = d.projects.length ? d.projects.map((p, i) => (sums[i] ? projectBlock(dep, sums[i]) : `<div class="panel panel-body mb-12">${nameBox(p.name)}<div class="small muted">${txt(p.doctor)}${p.archived ? ' · archived' : ''}</div></div>`)).join('')
      : `<div class="panel">${empty('No linked projects', 'Projects linked to this clinic appear here with their devices and site visits.')}</div>`;
  } else if (tab === 'papers') {
    const pg = Number(qs.get('page')) || 1;
    const pp = pg > 1 ? await api.get(`/api/inst/papers?entity=clinic&id=${c.id}&page=${pg}`) : { papers: d.papers, total: d.papers_total, page: 1, pages: Math.max(1, Math.ceil((d.papers_total || 0) / 50)) };
    S.instPaperTargets = [[`clinic:${c.id}`, `${c.no} ${c.name} (the clinic)`], ...d.devices.filter((x) => !x.voided).map((x) => [`device:${x.id}`, `${x.no} ${x.brand} ${x.model} (${x.room})`.replace(/\s+/g, ' ')])];
    body = (c.voided_at ? '' : `<div class="row mb-12"><button class="btn sm quiet" data-act="inst-add-paper">${icon('plus')} Add paper</button></div>`)
      + papersList(pp, `${base(dep)}?clinic=${c.id}&tab=papers`, 'No papers yet', 'Warranty cards, invoices and reports for this clinic and its devices appear here.');
  } else if (tab === 'jobs') body = `<div class="panel list">${d.jobs.length ? d.jobs.map((j) => `<a class="item clickable row between wrap" href="#/dept/${instHome()}/inst_jobs?item=${j.id}"><span>${esc(j.no)} · <span dir="auto">${esc(j.title)}</span></span><span class="small muted">${day(j.created_at)}</span></a>`).join('') : empty('No jobs yet', 'Repairs, services and site visits at this clinic appear here.')}</div>`;
  else if (tab === 'timeline') body = `<div class="panel panel-body">${timelineHtml(d.timeline, d.timeline_more, `${base(dep)}?clinic=${c.id}&tab=timeline&tpage=${tp + 1}`)}</div>`;
  else body = devicesByRoom(dep, d.devices);
  const gold = c.voided_at ? '' : `<a class="btn primary" href="${base(dep)}?add=device&clinic=${c.id}">${icon('plus')} Add device</a>`;
  return instPage(dep, 'inst_register', back + head + strip + body, gold);
}

// ---------------------------------------------------------------- the device page (5.12)
async function deviceView(dep, id, qs) {
  const tp = Number(qs.get('tpage')) || 1;
  const d = await api.get(`/api/inst/devices/${id}${tp > 1 ? '?tpage=' + tp : ''}`);
  if (d.merged_into) return instPage(dep, 'inst_register', `<div class="panel panel-body">This device was merged into <a href="${base(dep)}?device=${d.merged_into}">D-${d.merged_into}</a>.</div>`);
  const dv = d.device, cl = d.clinic; S.instDevice = d;
  const back = cl ? `<a class="btn quiet sm mb-12" href="${base(dep)}?clinic=${cl.id}">${icon('arrow-left', { dir: true })} <bdi>${esc(cl.name)}</bdi></a>` : '';
  const over = d.can_oversee && !dv.voided_at ? `<span class="inst-apart row wrap"><button class="btn sm quiet" data-act="inst-merge-device" data-id="${dv.id}">Merge with…</button><button class="btn sm quiet danger" data-act="inst-void-device" data-id="${dv.id}">Void</button></span>` : '';
  const live = !dv.voided_at;
  const head = `<div class="panel panel-body inst-head">
    <div class="row between wrap"><h2 class="inst-title" dir="auto">${esc(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}</h2><span class="muted small">${esc(dv.no)}</span></div>
    <div class="small muted">${esc(dv.category_label)}${cl ? ` · <a href="${base(dep)}?clinic=${cl.id}"><bdi>${esc(cl.name)}</bdi></a> (${esc(cl.no)})` : ''} · <span dir="auto">${esc(dv.room)}</span></div>
    <div class="row wrap mt-8">${statusBadge(dv)}${word(dv.word)}${dv.not_checked ? badge('Not checked on site yet', 'st-waiting') : ''}${d.duplicate_of ? badge(`Possible duplicate of ${d.duplicate_of.no}`, 'st-waiting') : ''}${dv.voided_at ? badge(`Voided: ${dv.void_reason}`, 'st-problem') : ''}</div>
    ${live ? `<div class="row wrap mt-12"><button class="btn sm quiet" data-act="inst-edit-device">Edit</button><button class="btn sm quiet" data-act="inst-add-warranty" data-id="${dv.id}">Add warranty</button>
      <button class="btn sm quiet" data-act="inst-add-note" data-id="${dv.id}">Add note</button><button class="btn sm quiet" data-act="inst-device-status">Change status</button>
      ${cl && dv.status !== 'replaced' ? `<a class="btn sm quiet" href="${base(dep)}?add=device&clinic=${cl.id}&replaces=${dv.id}">Replaced by…</a>` : ''}${over}</div>` : ''}</div>`;
  S.instPaperTargets = [[`device:${dv.id}`, `${dv.no} ${dv.brand} ${dv.model}`.replace(/\s+/g, ' ')]];
  const vs = (exp, act) => (exp || act ? `${act ? day(act) : 'not yet'}${exp ? ` <span class="muted">(expected ${day(exp)}${!act && exp < today() ? ' — passed' : ''})</span>` : ''}` : '');
  const sec = (title, inner) => `<div class="section-title spaced"><h2>${title}</h2></div><div class="panel panel-body">${inner}</div>`;
  const wRow = (w) => `<div class="item inst-w${w.status !== 'active' ? ' inst-void' : ''}"><div class="row between wrap"><b>${esc(W_KIND[w.kind] || w.kind)}${w.provider ? ` · <span dir="auto">${esc(w.provider)}</span>` : ''}</b>${w.status === 'active' ? word(w.word) : badge(`Voided: ${w.void_reason}`, 'st-brief')}</div>
    <div class="small muted">Counts from: ${esc(W_BASIS[w.basis] || w.basis)} · ${w.start_date ? day(w.start_date) : 'start missing'} to ${w.end_date ? day(w.end_date) : '—'}${w.months ? ` (${plural(w.months, 'month')})` : ''} · ${esc(W_SCOPE[w.scope] || w.scope)}${w.agent_only ? ' · ' + badge('Agent only', 'st-waiting') : ''}${w.needs_activation ? ` · ${w.activated_on ? 'activated ' + day(w.activated_on) : 'needs activation'}` : ''}${w.reference ? ` · ref <bdi>${esc(w.reference)}</bdi>` : ''}</div>
    ${w.status === 'active' && live ? `<div class="row wrap mt-4"><button class="btn sm quiet" data-act="inst-edit-warranty" data-id="${w.id}">Edit</button>${d.can_oversee ? `<button class="btn sm quiet danger" data-act="inst-void-warranty" data-id="${w.id}">Void</button>` : ''}</div>` : ''}</div>`;
  const body = back + head
    + sec('Identity', dl([['Category', esc(dv.category_label)], ['Brand', txt(dv.brand)], ['Model', txt(dv.model)], ['Serial', dv.serial ? `<bdi dir="ltr">${esc(dv.serial)}</bdi>` : 'Serial unknown'],
      ['Device ID (UDI)', txt(dv.udi)], ['Year made', dv.year_made ? esc(dv.year_made) : ''], ['Room', txt(dv.room)], ['Main device', d.parent ? `<a href="${base(dep)}?device=${d.parent.id}">${esc(d.parent.no)} <bdi>${esc(`${d.parent.brand} ${d.parent.model}`)}</bdi></a>` : ''],
      ['Project', d.project ? txt(d.project.name) : ''], ['Replaced by', d.replaced_by ? `<a href="${base(dep)}?device=${d.replaced_by.id}">${esc(d.replaced_by.no)}</a>` : ''],
      ['Replaces', d.replaces.map((r) => `<a href="${base(dep)}?device=${r.id}">${esc(r.no)}</a>`).join(', ')], ['Status note', txt(dv.status_note)],
      ['Checked on site', dv.verified_by ? `${day(dv.verified_at)} · <bdi>${esc(dv.verified_by_name)}</bdi>` : '']]))
    + sec('Supply', dl([['Supplied by', esc(ENUM.supplied_by[dv.supplied_by] || dv.supplied_by)], ['Channel', esc(ENUM.channel[dv.channel] || dv.channel)], ['Agent', txt(dv.agent_name)],
      ['Agent phone', dv.agent_phone ? `<bdi dir="ltr">${esc(dv.agent_phone)}</bdi>` : ''], ['Invoice', txt(dv.invoice_no)], ['Invoice date', day(dv.invoice_date)],
      ['Delivery', vs(dv.expected_delivery_date, dv.delivery_date)]]))
    + sec('Installation', dl([['Install', vs(dv.expected_install_date, dv.install_date)], ['Handover', day(dv.handover_date)], ['Installed by', esc(ENUM.installed_by[dv.installed_by] || dv.installed_by)],
      ['Installers', txt(dv.installer_names)], ['Firmware', txt(dv.firmware)], ['Power protection', esc(ENUM.power_protection[dv.power_protection] || '')],
      ['Earthing checked', esc(ENUM.earthing_checked[dv.earthing_checked] || '')], ['Water', esc(ENUM.water_source[dv.water_source] || '')], ['IT note', txt(dv.it_note)]]))
    + `<div class="section-title spaced"><h2>Warranties</h2></div><div class="panel list">${d.warranties.length ? d.warranties.map(wRow).join('') : empty('No warranty recorded', 'Add the manufacturer\'s warranty from its card or invoice.')}</div>`
    + sec('Service', dl([['Interval', dv.service_months ? plural(dv.service_months, 'month') : 'No regular service'], ['Last service', day(dv.last_service_date)], ['Next service', day(dv.next_service_date)],
      ['Serviced by', esc(ENUM.service_by[dv.service_by] || dv.service_by)], ['Counter', dv.counter_kind ? esc(`${dv.last_counter ?? '—'} ${dv.counter_kind}`) : '']]))
    + sec('Site needs', dv.site_needs ? `<div class="row wrap">${dv.site_needs.split(',').map((n) => badge(NEEDS[n] || n, 'st-brief')).join('')}</div>` : '<p class="muted small">None recorded.</p>')
    + (dv.xray ? sec('X-ray licence', dl([['Licence', txt(dv.xray_licence_no)], ['Expires', day(dv.xray_licence_expiry)], ['Last X-ray check', day(dv.xray_last_qa)]])) : '')
    + (d.subs.length ? `<div class="section-title spaced"><h2>Sub-devices</h2></div><div class="panel list">${d.subs.map((s) => deviceRow(dep, s)).join('')}</div>` : '')
    + (dv.notes ? sec('Notes', `<div dir="auto">${esc(dv.notes)}</div>`) : '')
    // Task 8: the device's photos (nameplate, and the photos of its notes); the coordinator may remove one, with a reason
    + `<div class="section-title spaced"><h2>Photos</h2></div><div class="panel panel-body">${d.photos.length ? `<div class="photo-list">${d.photos.map((p) => photoTile(p, { remove: isAdmin() })).join('')}</div>`
      : '<p class="muted small">No photos yet. Add a note with photos, or a nameplate photo when you check the details.</p>'}</div>`
    + `<div class="section-title spaced"><h2>Papers</h2>${live ? `<button class="btn sm quiet" data-act="inst-add-paper">${icon('plus')} Add paper</button>` : ''}</div>`
    + papersList({ papers: d.papers, page: 1, pages: 1 }, '', 'No papers yet', 'The warranty card, the invoice and the delivery note belong here.')
    + sec('History', timelineHtml(d.timeline, d.timeline_more, `${base(dep)}?device=${dv.id}&tpage=${tp + 1}`, new Map(d.photos.map((p) => [p.id, p]))));
  // the gold button: Details checked on site while an imported device is "Not checked on site yet" (review M2); otherwise New job for this
  // device (Task 9: the New service call with this clinic and device ticked), quiet beside the check while that one is gold
  const jobOk = live && cl && !['removed', 'replaced'].includes(dv.status);
  const newJob = (cls) => `<button class="btn${cls}" data-act="inst-new-call-device" data-clinic="${cl.id}" data-device="${dv.id}">${icon('plus')} New job for this device</button>`;
  const gold = live && dv.not_checked ? `${jobOk ? newJob('') : ''}<button class="btn primary" data-act="inst-verify" data-id="${dv.id}">${icon('check')} Details checked on site</button>` : jobOk ? newJob(' primary') : '';
  return instPage(dep, 'inst_register', body, gold);
}
// The device's clinic, for its photos (a photo belongs to one clinic: spec 4.8)
const deviceClinic = () => (S.instDevice && S.instDevice.device ? S.instDevice.device.clinic_id : 0);
ACT['inst-verify'] = (el) => modal(`<h2>Details checked on site</h2><form data-form="inst-verify" data-id="${el.dataset.id}">
  <p class="lead">At the clinic during your visit this marks the device as checked. From the office it records only "Checked (no visit)" and the device stays "Not checked on site yet", unless you take a photo of its nameplate with the camera now.</p>
  ${photoField('nameplate', { max: 2, label: 'Nameplate photo (optional)' })}
  <label class="field"><span>Note (optional)</span><textarea class="textarea" name="note" dir="auto"></textarea></label>${formActions('Record the check')}</form>`);
FORM['inst-verify'] = async (f, data) => {
  const photo_ids = await sendPhotos(f, deviceClinic());
  const r = await api.post(`/api/inst/devices/${f.dataset.id}/verify`, { note: data.note, photo_ids }, formKey(f));
  after(r.verified ? 'Details checked on site' : 'Recorded: Checked (no visit)');
};
ACT['inst-add-note'] = (el) => modal(`<h2>Add note</h2><form data-form="inst-note" data-id="${el.dataset.id}"><label class="field"><span>Note</span><textarea class="textarea" name="note" maxlength="2000" required dir="auto"></textarea></label>
  ${photoField('note', { max: 4, label: 'Photos (optional)' })}${formActions('Add note')}</form>`);
FORM['inst-note'] = async (f, data) => { const photo_ids = await sendPhotos(f, deviceClinic()); await api.post(`/api/inst/devices/${f.dataset.id}/notes`, { note: data.note, photo_ids }, formKey(f)); after('Note added'); };
// The coordinator removes a photo (a patient in the picture, the wrong clinic): the file goes, Roots keeps who removed it and why (spec 1.3)
ACT['inst-photo-remove'] = (el) => modal(`<h2>Remove this photo?</h2><form data-form="inst-photo-remove" data-id="${el.dataset.id}">
  <p class="lead">The photo file is deleted. Roots keeps a note that it existed, with who removed it and why.</p>
  <label class="field"><span>Why</span><textarea class="textarea" name="reason" maxlength="300" required dir="auto"></textarea></label>${formActions('Remove photo')}</form>`);
FORM['inst-photo-remove'] = async (f, data) => { await api.req('DELETE', `/api/inst/photos/${f.dataset.id}`, { reason: data.reason }); after('Photo removed'); };
ACT['inst-void-device'] = (el) => reasonModal('Void this device (wrong entry)', 'inst-device-void', el.dataset.id, '<p class="lead">Nothing is deleted: the device is kept with who voided it and why. Signed visit reports keep showing it.</p>', 'Void');
FORM['inst-device-void'] = async (f, data) => { await api.post(`/api/inst/devices/${f.dataset.id}/void`, { reason: data.reason }); after('Device voided'); };
ACT['inst-merge-device'] = (el) => reasonModal('Merge with another device', 'inst-device-merge', el.dataset.id,
  `<p class="lead">For a duplicate: its warranties, open jobs and alerts move to the device you keep.</p><label class="field"><span>Device to keep (D-number)</span><input class="input" name="into" required placeholder="D-1043" dir="ltr"></label>`, 'Merge');
FORM['inst-device-merge'] = async (f, data) => { const r = await api.post(`/api/inst/devices/${f.dataset.id}/merge`, { into_id: numOf(data.into), reason: data.reason }); closeModal(); toast('Devices merged'); go(location.hash.replace(/device=\d+/, `device=${r.id}`)); };

// Change status (6.12): Out of service, At the agent, Moved, Replaced by…, Removed, each with a reason; Delivered and In use with a date.
const roomList = () => `<datalist id="inst-rooms">${(S.instRooms || []).map((r) => `<option value="${esc(r)}">`).join('')}</datalist>`;
const statusFields = (f) => { if (!f) return; const v = f.querySelector('[name=status]').value; for (const b of f.querySelectorAll('[data-for]')) b.classList.toggle('hide', !b.dataset.for.split(' ').includes(v)); };
ACT['inst-device-status'] = () => {
  const dv = S.instDevice && S.instDevice.device; if (!dv) return;
  const next = [...(MOVES[dv.status] || []), 'moved', 'replaced', 'removed'];
  const label = { ...STATUS_WORD, moved: 'Moved to another room or clinic', replaced: 'Replaced: pick a device already in Roots' }; // a new device: Replaced by… on the page
  modal(`<h2>Change status</h2><form data-form="inst-status" data-id="${dv.id}"><p class="lead">Now: ${esc(dv.status_word)}</p>
    <label class="field"><span>New status</span><select class="select" name="status" data-inst-status>${next.map((k) => `<option value="${k}">${esc(label[k])}</option>`).join('')}</select></label>
    <div data-for="delivered in_use"><label class="field"><span>Date (optional)</span><input class="input" type="date" name="date" max="${today()}"></label></div>
    <div data-for="replaced"><label class="field"><span>New device (D-number)</span><input class="input" name="replaced_by" placeholder="D-1102" dir="ltr"></label></div>
    <div data-for="moved"><div class="two"><label class="field"><span>To clinic (C-number)</span><input class="input" name="to_clinic" value="C-${dv.clinic_id}" dir="ltr"></label>
      <label class="field"><span>Room</span><input class="input" name="room" value="${esc(dv.room)}" dir="auto" list="inst-rooms"></label></div></div>
    <label class="field"><span>Why?</span><textarea class="textarea" name="reason" dir="auto"></textarea></label>${roomList()}${formActions('Save')}</form>`);
  statusFields($('#modal-root form'));
};
FORM['inst-status'] = async (f, data) => {
  if (data.status === 'moved') {
    const r = await api.post(`/api/inst/devices/${f.dataset.id}/move`, { to_clinic_id: numOf(data.to_clinic), room: data.room, reason: data.reason });
    if (r.warning) toast(r.warning, 'err');
    return after('Device moved');
  }
  await api.post(`/api/inst/devices/${f.dataset.id}/status`, { status: data.status, reason: data.reason, date: data.date || undefined, replaced_by_id: data.status === 'replaced' ? numOf(data.replaced_by) : undefined });
  return after('Status changed');
};

// Warranties: add and edit (7.1). The end is worked out from the start and the months, or typed to match the certificate.
const warrantyFields = (w = {}) => `<div class="two"><label class="field"><span>Kind</span><select class="select" name="kind">${opts(W_KIND, w.kind || 'manufacturer')}</select></label>
    <label class="field"><span>Provider</span><input class="input" name="provider" dir="auto" value="${esc(w.provider || '')}"></label></div>
  <div class="two"><label class="field"><span>Counts from</span><select class="select" name="basis" data-inst-basis>${opts(W_BASIS, w.basis || 'install')}</select></label>
    <label class="field inst-start${w.basis === 'manual' ? '' : ' hide'}"><span>Start</span><input class="input" type="date" name="start_date" value="${esc(w.basis === 'manual' ? w.start_date || '' : '')}"></label></div>
  <div class="two"><label class="field"><span>Months</span><input class="input" name="months" inputmode="numeric" value="${esc(w.months ?? '')}"></label>
    <label class="field"><span>End (only to match the certificate)</span><input class="input" type="date" name="end_date" value="${esc(w.months ? '' : w.end_date || '')}"></label></div>
  <div class="two"><label class="field"><span>Covers</span><select class="select" name="scope">${opts(W_SCOPE, w.scope || 'parts_labour')}</select></label>
    <label class="field"><span>Reference</span><input class="input" name="reference" dir="auto" value="${esc(w.reference || '')}"></label></div>
  <div class="row wrap mb-12"><label class="check"><input type="checkbox" name="agent_only"${w.agent_only ? ' checked' : ''}> Agent only</label>
    <label class="check"><input type="checkbox" name="needs_activation"${w.needs_activation ? ' checked' : ''}> Needs activation</label></div>
  <label class="field"><span>Activated on</span><input class="input" type="date" name="activated_on" max="${today()}" value="${esc(w.activated_on || '')}"></label>
  <label class="field"><span>Terms</span><textarea class="textarea" name="terms" dir="auto">${esc(w.terms || '')}</textarea></label>`;
// a start is sent only with "A date I type" (review M5: the server refuses one for any other basis)
const warrantyBody = (data) => ({ kind: data.kind, provider: data.provider, basis: data.basis, start_date: data.basis === 'manual' ? data.start_date || null : null, months: data.months === '' ? null : data.months,
  end_date: data.end_date || null, scope: data.scope, reference: data.reference, agent_only: data.agent_only === 'on', needs_activation: data.needs_activation === 'on', activated_on: data.activated_on || null, terms: data.terms });
ACT['inst-add-warranty'] = (el) => modal(`<h2>Add warranty</h2><form data-form="inst-warranty" data-device="${el.dataset.id}">${warrantyFields()}${formActions('Add warranty')}</form>`, true);
ACT['inst-edit-warranty'] = (el) => {
  const w = ((S.instDevice && S.instDevice.warranties) || []).find((x) => x.id === Number(el.dataset.id)); if (!w) return;
  modal(`<h2>Edit warranty</h2><form data-form="inst-warranty" data-id="${w.id}" data-at="${esc(w.updated_at)}">${warrantyFields(w)}${formActions('Save')}</form>`, true);
};
FORM['inst-warranty'] = async (f, data) => {
  const body = warrantyBody(data);
  if (f.dataset.id) await api.patch(`/api/inst/warranties/${f.dataset.id}`, { ...body, base_updated_at: f.dataset.at });
  else await api.post(`/api/inst/devices/${f.dataset.device}/warranties`, body);
  after(f.dataset.id ? 'Warranty saved' : 'Warranty added');
};
ACT['inst-void-warranty'] = (el) => reasonModal('Void this warranty', 'inst-warranty-void', el.dataset.id, '<p class="lead">The warranty stays in the device\'s history, marked voided.</p>', 'Void');
FORM['inst-warranty-void'] = async (f, data) => { await api.post(`/api/inst/warranties/${f.dataset.id}/void`, { reason: data.reason }); after('Warranty voided'); };

// ---------------------------------------------------------------- the device form (Add device 5.13, and Edit)
const sel = (name, map, cur) => `<select class="select" name="${name}">${opts(map, cur)}</select>`;
const dateIn = (name, v, label, { future = false } = {}) => `<label class="field"><span>${label}</span><input class="input" type="date" name="${name}" value="${esc(v || '')}"${future ? '' : ` max="${today()}"`}></label>`;
const textIn = (name, v, label, extra = '') => `<label class="field"><span>${label}</span><input class="input" name="${name}" value="${esc(v ?? '')}" ${extra}></label>`;
// v: the values to show (a device, or the last one for "Add another like this"); nd: GET /api/inst/devices/new-defaults
function deviceFormFields(v, nd, { edit = false } = {}) {
  const cats = nd.categories, cat = cats.find((c) => c.key === v.category);
  const needs = String(v.site_needs ?? (cat ? cat.needs : '')).split(',').filter(Boolean);
  const main = `<div class="two"><label class="field"><span>Category</span><select class="select" name="category" required data-inst-cat><option value="">Choose…</option>${cats.map((c) => `<option value="${esc(c.key)}"${c.key === v.category ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
      ${edit ? '' : `<label class="field"><span>Status</span><select class="select" name="status" required data-inst-planned>${nd.statuses.map((s) => `<option value="${s.key}"${s.key === (v.status || 'in_use') ? ' selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>`}</div>
    <div class="two">${textIn('brand', v.brand, 'Brand', 'required dir="auto" maxlength="120"')}${textIn('model', v.model, 'Model', 'required dir="auto" maxlength="120"')}</div>
    <div class="two"><div>${textIn('serial', v.serial, 'Serial', 'dir="ltr" maxlength="120" autocomplete="off"')}<label class="check mb-12"><input type="checkbox" name="serial_unknown"${v.serial_unknown && !v.serial ? ' checked' : ''}> Serial unknown</label></div>
      ${textIn('room', v.room, 'Room', 'required dir="auto" maxlength="60" list="inst-rooms"')}</div>
    <div class="inst-dup hide"><label class="check mb-12"><input type="checkbox" name="possible_duplicate"> It is another device with the same serial</label>
      <label class="field"><span>Why is it not the same device?</span><input class="input" name="possible_duplicate_reason" dir="auto" maxlength="300"></label></div>`;
  const planned = edit ? '' : `<div class="inst-planned${['planned', 'delivered'].includes(v.status) ? '' : ' hide'}">
      ${nd.projects.length ? `<label class="field"><span>Project</span><select class="select" name="project_id"><option value="">Not for a project</option>${nd.projects.map((p) => `<option value="${p.id}"${Number(v.project_id) === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''}
      <div class="two">${dateIn('expected_delivery_date', v.expected_delivery_date, 'Expected delivery', { future: true })}${dateIn('expected_install_date', v.expected_install_date, 'Expected install', { future: true })}</div></div>`;
  const mk = !edit && nd.warranties.length ? nd.warranties[0] : null;
  const warranties = edit ? '' : `<h3 class="inst-h3">Warranties</h3>
      <div class="two"><label class="field"><span>Manufacturer warranty counts from</span><select class="select" name="w1_basis" data-inst-basis>${opts(W_BASIS, 'install')}</select></label>${textIn('w1_months', '', 'Months', 'inputmode="numeric"')}</div>
      <div class="two"><label class="field inst-start hide"><span>Start</span><input class="input" type="date" name="w1_start_date"></label>${textIn('w1_provider', '', 'Provider (the agent)', 'dir="auto"')}</div>
      ${mk ? `<label class="check mb-12"><input type="checkbox" name="w2_on" checked> MK Roots warranty: ${esc(String(mk.months))} months from the handover</label>
        <input type="hidden" name="w2_months" value="${esc(String(mk.months))}">` : ''}`;
  // review M4: a sub-device (a handpiece, a sensor) hangs under a main device of the same clinic
  const mains = (nd.main_devices || []).filter((m) => m.id !== v.id);
  if (v.parent_id && !mains.some((m) => m.id === v.parent_id)) mains.push({ id: v.parent_id, label: `D-${v.parent_id}` }); // kept as it is
  const parent = mains.length || v.parent_id ? `<label class="field"><span>Main device (for a part such as a handpiece)</span><select class="select" name="parent_id"><option value="">None: this is a main device</option>${mains.map((m) => `<option value="${m.id}"${Number(v.parent_id) === m.id ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></label>` : '';
  const more = `<details class="inst-more"${edit || v.parent_id ? ' open' : ''}><summary>More details</summary>
    ${parent}
    <h3 class="inst-h3">Supply</h3>
    <div class="two"><label class="field"><span>Supplied by</span>${sel('supplied_by', ENUM.supplied_by, v.supplied_by || 'unknown')}</label><label class="field"><span>Channel</span>${sel('channel', ENUM.channel, v.channel || 'unknown')}</label></div>
    <div class="two">${textIn('agent_name', v.agent_name, 'Agent', 'dir="auto"')}${textIn('agent_phone', v.agent_phone, 'Agent phone', 'type="tel" dir="ltr"')}</div>
    <div class="two">${textIn('invoice_no', v.invoice_no, 'Invoice number', 'dir="auto"')}${dateIn('invoice_date', v.invoice_date, 'Invoice date')}</div>
    <div class="two">${dateIn('delivery_date', v.delivery_date, 'Delivery date')}${textIn('udi', v.udi, 'Device ID (UDI)', 'dir="ltr"')}</div>
    <h3 class="inst-h3">Installation</h3>
    <div class="two">${dateIn('install_date', v.install_date, 'Install date')}${dateIn('handover_date', v.handover_date, 'Handover date')}</div>
    <div class="two"><label class="field"><span>Installed by</span>${sel('installed_by', ENUM.installed_by, v.installed_by || 'unknown')}</label>${textIn('installer_names', v.installer_names, 'Installers', 'dir="auto"')}</div>
    <div class="two">${textIn('firmware', v.firmware, 'Firmware', 'dir="ltr"')}${textIn('year_made', v.year_made ?? '', 'Year made', 'inputmode="numeric"')}</div>
    <div class="two"><label class="field"><span>Power protection</span>${sel('power_protection', ENUM.power_protection, v.power_protection || 'unknown')}</label><label class="field"><span>Earthing checked</span>${sel('earthing_checked', ENUM.earthing_checked, v.earthing_checked || 'unknown')}</label></div>
    <div class="two"><label class="field"><span>Water</span>${sel('water_source', ENUM.water_source, v.water_source || 'unknown')}</label>${textIn('it_note', v.it_note, 'IT note', 'dir="auto"')}</div>
    ${warranties}
    <h3 class="inst-h3">Service</h3>
    <div class="two">${textIn('service_months', edit ? v.service_months ?? '' : (cat ? cat.service_months ?? '' : ''), 'Service every (months, empty for none)', 'inputmode="numeric" data-inst-months')}<label class="field"><span>Serviced by</span>${sel('service_by', ENUM.service_by, v.service_by || 'either')}</label></div>
    <div class="two">${dateIn('last_service_date', v.last_service_date, 'Last service')}${dateIn('next_service_date', v.next_service_date, 'Next service', { future: true })}</div>
    ${edit ? textIn('reason', '', 'Why (when you take the interval away or set a far next service)', 'dir="auto"') : ''}
    <fieldset class="inst-needs"><legend>Site needs</legend><div class="row wrap">${Object.entries(NEEDS).map(([k, l]) => `<label class="check"><input type="checkbox" name="site_needs" value="${k}"${needs.includes(k) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></fieldset>
    <div class="inst-xray${cat && cat.xray ? '' : ' hide'}"><h3 class="inst-h3">X-ray licence</h3>
      <div class="two">${textIn('xray_licence_no', v.xray_licence_no, 'Licence number', 'dir="ltr"')}${dateIn('xray_licence_expiry', v.xray_licence_expiry, 'Licence expires', { future: true })}</div>
      ${dateIn('xray_last_qa', v.xray_last_qa, 'Last X-ray check')}</div>
    <label class="field"><span>Notes</span><textarea class="textarea" name="notes" dir="auto">${esc(v.notes || '')}</textarea></label></details>`;
  return main + planned + more + roomList();
}
// the device fields of a submitted form (text as typed; the server checks everything)
const DEVICE_KEYS = ['category', 'brand', 'model', 'serial', 'room', 'udi', 'year_made', 'supplied_by', 'channel', 'agent_name', 'agent_phone', 'invoice_no', 'invoice_date', 'delivery_date',
  'install_date', 'handover_date', 'installed_by', 'installer_names', 'firmware', 'it_note', 'power_protection', 'earthing_checked', 'water_source', 'service_months', 'service_by',
  'last_service_date', 'next_service_date', 'xray_licence_no', 'xray_licence_expiry', 'xray_last_qa', 'notes'];
function deviceBody(f, data) {
  const b = {}; for (const k of DEVICE_KEYS) if (data[k] !== undefined) b[k] = data[k];
  b.serial_unknown = data.serial_unknown === 'on' && !String(data.serial || '').trim();
  b.site_needs = new FormData(f).getAll('site_needs');
  if (data.possible_duplicate === 'on') { b.possible_duplicate = true; b.possible_duplicate_reason = data.possible_duplicate_reason; }
  if (data.parent_id !== undefined) b.parent_id = data.parent_id ? Number(data.parent_id) : null;
  return b;
}
// a category chosen in the form brings its interval, site needs and the X-ray part; a planned device shows the project and expected dates
document.addEventListener('change', (ev) => {
  const t = ev.target; if (!t || !t.matches) return;
  if (t.matches('[data-inst-status]')) statusFields(t.closest('form'));
  if (t.matches('[data-inst-basis]')) t.closest('form').querySelector('.inst-start')?.classList.toggle('hide', t.value !== 'manual'); // review M5
  if (t.matches('[data-inst-planned]')) t.closest('form').querySelector('.inst-planned')?.classList.toggle('hide', !['planned', 'delivered'].includes(t.value));
  if (t.matches('[data-inst-cat]')) {
    const f = t.closest('form'), cat = (S.instCats || []).find((c) => c.key === t.value); if (!cat) return;
    const m = f.querySelector('[data-inst-months]'); if (m) m.value = cat.service_months ?? '';
    const needs = String(cat.needs || '').split(',');
    for (const box of f.querySelectorAll('[name=site_needs]')) box.checked = needs.includes(box.value);
    f.querySelector('.inst-xray')?.classList.toggle('hide', !cat.xray);
  }
});
async function addView(dep, qs) {
  const clinicId = Number(qs.get('clinic')) || 0, saved = Number(qs.get('saved')) || 0;
  const back = `<a class="btn quiet sm mb-12" href="${base(dep)}?clinic=${clinicId}">${icon('arrow-left', { dir: true })} Back to the clinic</a>`;
  if (saved && S.instSaved && S.instSaved.id === saved) {
    const s = S.instSaved;
    return instPage(dep, 'inst_register', `${back}<div class="panel panel-body inst-saved" role="status"><h2>Saved ${esc(s.no)}</h2>
      <p class="muted">${esc(s.label)} at <bdi>${esc(s.clinicName)}</bdi>. For the next unit of the same kind, only the serial is left to type.</p>
      <div class="row wrap mt-12"><a class="btn" href="${base(dep)}?device=${s.id}">Open ${esc(s.no)}</a></div></div>`,
    `<button class="btn primary" data-act="inst-add-like" data-base="${base(dep)}">${icon('plus')} Add another like this</button>`);
  }
  const like = S.instLike && S.instLike.clinic === clinicId ? S.instLike.values : null; S.instLike = null;
  const replacesId = Number(qs.get('replaces')) || 0;
  const nd = await api.get(`/api/inst/devices/new-defaults?clinic=${clinicId}${like && like.category ? '&category=' + encodeURIComponent(like.category) : ''}${replacesId ? '&replaces=' + replacesId : ''}`);
  S.instCats = nd.categories; S.instRooms = nd.rooms;
  // review M3 (6.12): Replaced by… opens Add device pre-filled from the old device; saving links the two
  const old = nd.replaces;
  // from a project's summary ("List the devices for …"): planned devices of that project
  const forProject = Number(qs.get('project')) || 0;
  const v = like ? { ...like } : old ? { category: old.category, brand: old.brand, model: old.model, room: old.room, status: 'in_use' }
    : forProject && nd.projects.some((p) => p.id === forProject) ? { status: 'planned', project_id: forProject } : { status: 'in_use' };
  const replaceBox = old ? `<input type="hidden" name="replaces_id" value="${old.id}"><label class="field"><span>Why was ${esc(old.no)} replaced?</span><textarea class="textarea" name="replace_reason" required dir="auto"></textarea></label>` : '';
  const body = `${back}<form class="panel panel-body inst-device-form" data-form="inst-device-add" data-clinic="${clinicId}" data-base="${base(dep)}">
    <h2 class="mb-12">${old ? `The device that replaces ${esc(old.no)} at` : 'Add device to'} <bdi>${esc(nd.clinic ? nd.clinic.name : '')}</bdi></h2>${replaceBox}${deviceFormFields(v, nd)}
    ${photoField('nameplate', { max: 2, label: 'Nameplate photos (optional)' })}<div class="form-error" role="alert"></div>
    <div class="form-actions"><a class="btn" href="${base(dep)}?clinic=${clinicId}">Cancel</a><button class="btn primary" type="submit">Save device</button></div></form>`;
  return { ...instPage(dep, 'inst_register', body), after: like ? () => $('.inst-device-form [name=serial]')?.focus() : undefined };
}
FORM['inst-device-add'] = async (f, data) => {
  const clinic = Number(f.dataset.clinic), body = { ...deviceBody(f, data), clinic_id: clinic, status: data.status };
  if (data.project_id) body.project_id = Number(data.project_id);
  for (const k of ['expected_delivery_date', 'expected_install_date']) if (data[k]) body[k] = data[k];
  const ws = [];
  const w1Start = data.w1_basis === 'manual' ? data.w1_start_date || null : null; // a typed start only with "A date I type" (review M5)
  if (data.w1_months || w1Start) ws.push({ kind: 'manufacturer', basis: data.w1_basis, months: data.w1_months || null, start_date: w1Start, provider: data.w1_provider });
  if (data.replaces_id) { body.replaces_id = Number(data.replaces_id); body.replace_reason = data.replace_reason; }
  if (data.w2_on === 'on') ws.push({ kind: 'mkroots', basis: 'handover', months: data.w2_months });
  body.warranties = ws;
  body.photo_ids = await sendPhotos(f, clinic);
  let r;
  try { r = await api.post('/api/inst/devices', body, formKey(f)); } catch (e) {
    if (e.status === 409 && e.data && e.data.duplicate_id) f.querySelector('.inst-dup')?.classList.remove('hide'); // a serial already in the register: say it is another device, with a reason
    throw e;
  }
  const cat = (S.instCats || []).find((c) => c.key === data.category);
  S.instSaved = { id: r.id, no: r.no, clinic, clinicName: f.querySelector('h2 bdi')?.textContent || '', label: `${cat ? cat.label : ''} · ${data.brand} ${data.model}`.trim(),
    values: { category: data.category, brand: data.brand, model: data.model, room: data.room, status: data.status, project_id: data.project_id, parent_id: data.parent_id ? Number(data.parent_id) : null, expected_delivery_date: data.expected_delivery_date, expected_install_date: data.expected_install_date } };
  toast(`Saved ${r.no}`);
  go(`${f.dataset.base}?add=device&clinic=${clinic}&saved=${r.id}`);
};
// Add another like this (5.13): category, brand, model, room and the expected dates are kept; only the serial is new.
ACT['inst-add-like'] = (el) => { const s = S.instSaved; if (!s) return; S.instLike = { clinic: s.clinic, values: s.values }; go(`${el.dataset.base}?add=device&clinic=${s.clinic}`); };
ACT['inst-edit-device'] = async () => {
  const d = S.instDevice; if (!d) return; const dv = d.device;
  const nd = await api.get(`/api/inst/devices/new-defaults?clinic=${dv.clinic_id}&category=${encodeURIComponent(dv.category)}`);
  S.instCats = nd.categories; S.instRooms = nd.rooms;
  modal(`<h2>Edit ${esc(dv.no)}</h2><form data-form="inst-device-edit" data-id="${dv.id}" data-at="${esc(dv.updated_at)}">${deviceFormFields(dv, nd, { edit: true })}${formActions('Save')}</form>`, true);
};
FORM['inst-device-edit'] = async (f, data) => {
  const body = { ...deviceBody(f, data), base_updated_at: f.dataset.at };
  if (data.reason) body.reason = data.reason;
  try { await api.patch(`/api/inst/devices/${f.dataset.id}`, body); } catch (e) {
    if (e.status === 409 && e.data && e.data.duplicate_id) f.querySelector('.inst-dup')?.classList.remove('hide');
    throw e;
  }
  after('Device saved');
};

// ---------------------------------------------------------------- papers (5.22): Installation's own papers, attached to a clinic, a device, a job
// or an import. View and Download open through the server's file rules (each opening is in Seen by); Unlink keeps the record of the link.
function paperRow(p) {
  // the server says whether its Unlink would be allowed (Task 7 review M-2: a reported visit's or an import's papers are oversight's)
  const unlink = p.can_unlink !== undefined ? !!p.can_unlink : p.entity_type !== 'import' || isOversight();
  return `<div class="item file-row inst-paper"><div class="icon">${esc(ext(p.original_name))}</div><div class="grow">
    ${nameBox(p.title + (p.removed ? ' (removed)' : ''), 'inst-name inst-paper-title')}
    <div class="muted small inst-meta">${esc(p.paper_type_label || PAPER_TYPES[p.paper_type] || p.paper_type)} · ${esc(p.entity_label)}${p.size != null ? ' · ' + esc(fmtSize(p.size)) : ''}${p.linked_by_name ? ` · <bdi>${esc(p.linked_by_name)}</bdi>` : ''} · ${day(p.linked_at)}</div>${p.id ? seenOf('file', p) : ''}</div>
    <div class="row wrap">${p.id ? `<a class="btn sm" href="/api/files/${p.id}/view" target="_blank" rel="noopener">View</a><a class="btn sm" href="/api/files/${p.id}/download">Download</a>` : ''}${unlink ? `<button class="btn sm quiet" data-act="inst-unlink" data-id="${p.link_id}">Unlink</button>` : ''}</div></div>`;
}
function papersList(pp, pageHref, title, sub) {
  const rows = pp.papers || [];
  const page = (n, label) => `<a class="btn sm quiet" href="${pageHref}&page=${n}">${label}</a>`;
  const pager = pageHref && pp.pages > 1 ? `<div class="row between wrap mt-12 inst-pager"><span class="muted small">Page ${pp.page} of ${pp.pages} · ${plural(pp.total, 'paper')}</span><span class="row">${pp.page > 1 ? page(pp.page - 1, 'Previous') : ''}${pp.page < pp.pages ? page(pp.page + 1, 'Next') : ''}</span></div>` : '';
  return `<div class="panel list">${rows.length ? rows.map(paperRow).join('') : empty(title, sub)}</div>${pager}`;
}
ACT['inst-add-paper'] = () => {
  const targets = S.instPaperTargets || []; if (!targets.length) return;
  modal(`<h2>Add paper</h2><form data-form="inst-paper">
    ${targets.length > 1 ? `<label class="field"><span>Belongs to</span><select class="select" name="target">${targets.map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('')}</select></label>` : `<input type="hidden" name="target" value="${esc(targets[0][0])}"><p class="lead"><bdi>${esc(targets[0][1])}</bdi></p>`}
    <div class="two"><label class="field"><span>Kind of paper</span><select class="select" name="paper_type">${opts(PAPER_TYPES, 'warranty_card')}</select></label>
      <label class="field"><span>Title (optional)</span><input class="input" name="title" maxlength="200" dir="auto"></label></div>
    ${dropzone('Drop the paper here or click to choose', true)}${formActions('Add paper')}</form>`);
};
FORM['inst-paper'] = async (f, data) => {
  const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose a file.');
  checkSize(file);
  const [entity, id] = String(data.target).split(':');
  const show = (pct, note) => upShow(`${file.name} · ${note || pct + '%'}`, pct);
  try {
    // up to one piece: one request that saves the file and attaches it together; a bigger file goes in pieces as the person's own file, then is attached
    if (file.size <= PIECE) await xhrUpload(`/api/inst/files?${new URLSearchParams({ entity, id, paper_type: data.paper_type, title: data.title || '' })}`, file, show);
    else {
      const up = await uploadFile(file, 'file', { kind: 'submission', title: data.title || '' }, show);
      // review M-1: if the attaching fails (the record was voided meanwhile, the signal dropped), the uploaded copy is removed again, so no
      // unattached file is left behind and a second try does not keep two copies; the error is shown and the person can simply try again
      try { await api.post('/api/inst/links', { file_id: up.id, entity_type: entity, entity_id: Number(id), paper_type: data.paper_type }); }
      catch (e) { await api.del(`/api/files/${up.id}`).catch(() => {}); throw e; }
    }
  } finally { upHide(); }
  after('Paper added');
};
ACT['inst-unlink'] = (el) => modal(`<h2>Unlink this paper?</h2><form data-form="inst-unlink" data-id="${el.dataset.id}"><p class="lead">The paper leaves this record. Roots keeps a note of the link, with who unlinked it and when.</p>${formActions('Unlink')}</form>`);
FORM['inst-unlink'] = async (f) => { await api.post(`/api/inst/links/${f.dataset.id}/unlink`); after('Paper unlinked'); };

// ---------------------------------------------------------------- the project summary (3.3, R-6) and By project (5.11)
// Installation never opens another department's project itself: it reads this summary (name, doctor, phase, stages, the details text and the
// papers, read-only), and its own clinic, devices and jobs for it.
// Task 13: the server sends each visit's word with its colour (tone) and, for visit 2, the stage it follows and how it was found
const VISIT_TONE = { amber: 'st-waiting', gold: 'st-progress', red: 'st-problem', green: 'st-done', 'blue-grey': 'st-brief' };
const visitBadge = (v) => (v.job ? `<a href="#/dept/${instHome()}/inst_jobs?item=${v.job.id}">${badge(`${v.job.no} · ${v.word}`, VISIT_TONE[v.tone] || 'st-brief')}</a>` : badge(v.word, VISIT_TONE[v.tone] || 'st-brief'));
const visitsLine = (s) => `<div class="row wrap">${['1', '2'].map((n) => `<span class="small">Visit ${n}: ${visitBadge(s.visits[n])}</span>`).join('')}
  ${s.visits['2'].follows ? `<span class="small muted">Visit 2 follows: <bdi>${esc(s.visits['2'].follows)}</bdi></span>` : ''}
  ${s.visits['1'].reason ? `<span class="small muted" dir="auto">${esc(s.visits['1'].reason)}</span>` : ''}</div>`;
// expected against actual (5.11): "12/10/2026 (expected 10/10/2026)", or "not yet (expected 12/10/2026 — passed)" in red
const expVsAct = (exp, act) => (exp || act ? `${act ? day(act) : 'not yet'}${exp ? ` <span class="${!act && exp < today() ? 'inst-passed' : 'muted'}">(expected ${day(exp)}${!act && exp < today() ? ' — passed' : ''})</span>` : ''}` : '—');
function projectDevices(dep, s) {
  if (!s.devices.length) return `<p class="muted small">No devices listed for this project yet.</p>`;
  return `<div class="list">${s.devices.map((dv) => `<a class="item clickable inst-row inst-dev${dv.parent_id ? ' inst-sub' : ''}" href="${base(dep)}?device=${dv.id}">
    <div class="inst-row-main">${nameBox(`${dv.brand} ${dv.model}`.trim() || dv.category_label)}<div class="small muted inst-meta">${esc(dv.category_label)} · ${esc(dv.no)} · <span dir="auto">${esc(dv.room)}</span></div>
      <div class="small inst-meta">Delivery: ${expVsAct(dv.expected_delivery_date, dv.delivery_date)} · Install: ${expVsAct(dv.expected_install_date, dv.install_date)}</div></div>
    <div class="inst-counts">${statusBadge(dv)}${word(dv.word)}</div></a>`).join('')}</div>`;
}
// The installation timeline (5.11): what is planned beside what happened, in date order.
function projectTimeline(s) {
  const items = [];
  for (const dv of s.devices) {
    const what = `${dv.no} ${`${dv.brand} ${dv.model}`.trim() || dv.category_label}`;
    for (const [exp, act, verb] of [[dv.expected_delivery_date, dv.delivery_date, 'delivered'], [dv.expected_install_date, dv.install_date, 'installed']]) {
      if (act) items.push({ at: act, text: `${what} ${verb}`, tone: 'st-done', label: 'Done', exp });
      else if (exp) items.push({ at: exp, text: `${what} to be ${verb}`, tone: exp < today() ? 'st-problem' : 'st-brief', label: exp < today() ? 'Passed' : 'Planned' });
    }
  }
  if (!items.length) return '';
  items.sort((a, b) => a.at.localeCompare(b.at));
  return `<ul class="inst-tl">${items.map((x) => `<li class="inst-tl-item"><div class="row between wrap"><span><b>${day(x.at)}</b> · <span dir="auto">${esc(x.text)}</span></span>${badge(x.label, x.tone)}</div>${x.exp && x.exp !== x.at ? `<div class="small muted">Expected ${day(x.exp)}</div>` : ''}</li>`).join('')}</ul>`;
}
const jobsList = (s) => (s.jobs.length ? `<div class="list">${s.jobs.map((j) => `<a class="item row between wrap" href="#/dept/${instHome()}/inst_jobs?item=${j.id}"><span>${esc(j.no)} · <span dir="auto">${esc(j.title)}</span></span><span class="small muted">${day(j.created_at)}</span></a>`).join('')}</div>` : '<p class="muted small">No jobs for this project yet.</p>');
// Task 9: Plan installation (6.12) while the project has planned or delivered devices on no installation job (a quiet button: the gold stays Add device)
const planInstallBtn = (s) => (s.clinic && s.devices.some((dv) => !dv.voided && (dv.status === 'planned' || dv.status === 'delivered') && !dv.install_job)
  ? `<button class="btn sm quiet" data-act="inst-plan-install" data-project="${s.id}">Plan installation</button>` : '');
// one project on the clinic's By project tab
const projectBlock = (dep, s) => `<div class="panel panel-body mb-12 inst-project">
  <div class="row between wrap"><a class="inst-name" dir="auto" href="${base(dep)}?project=${s.id}">${esc(s.name)}</a><span class="small muted">${esc(s.department_name)} · ${esc(phaseLabel(s.phase))}</span></div>
  ${s.doctor ? `<div class="small muted">${txt(s.doctor)}</div>` : ''}<div class="mt-8">${visitsLine(s)}</div>
  <div class="row between wrap"><h3 class="inst-h3">Devices</h3>${planInstallBtn(s)}</div>${projectDevices(dep, s)}
  ${projectTimeline(s) ? `<h3 class="inst-h3">Installation timeline</h3>${projectTimeline(s)}` : ''}
  <h3 class="inst-h3">Jobs</h3>${jobsList(s)}</div>`;
async function projectView(dep, id) {
  const s = await api.get(`/api/inst/projects/${id}`); S.instProject = s;
  const back = s.clinic ? `<a class="btn quiet sm mb-12" href="${base(dep)}?clinic=${s.clinic.id}&tab=projects">${icon('arrow-left', { dir: true })} <bdi>${esc(s.clinic.name)}</bdi></a>`
    : `<a class="btn quiet sm mb-12" href="${base(dep)}">${icon('arrow-left', { dir: true })} Clinics & devices</a>`;
  const sec = (title, inner) => `<div class="section-title spaced"><h2>${title}</h2></div><div class="panel panel-body">${inner}</div>`;
  const head = `<div class="panel panel-body inst-head">
    <div class="row between wrap"><h2 class="inst-title" dir="auto">${esc(s.name)}</h2><span class="muted small">${esc(s.department_name)} · ${esc(phaseLabel(s.phase))}${s.job_type === 'lab' ? ' · Lab / case job' : ''}</span></div>
    ${s.doctor ? `<div class="small">${txt(s.doctor)}</div>` : ''}
    <div class="small mt-8">${s.clinic ? `Clinic: <a href="${base(dep)}?clinic=${s.clinic.id}"><bdi>${esc(s.clinic.name)}</bdi></a> (C-${s.clinic.id})` : badge('Not linked to a clinic yet', 'st-waiting')}</div>
    <div class="mt-8">${visitsLine(s)}</div>
    <p class="small muted mt-8">Read-only: this is Installation's summary of the project. Opening a paper is recorded in its Seen by.</p>
    ${isOversight() ? `<div class="row wrap mt-12"><button class="btn sm quiet" data-act="inst-project-link">Clinic and site visits</button></div>` : ''}</div>`;
  const stages = s.stages.length ? `<div class="list">${s.stages.map((st) => `<div class="item row between wrap"><span dir="auto">${esc(st.name)}</span>
    <span class="small muted">${esc(String(st.progress))}%${st.start_date || st.end_date ? ` · ${st.start_date ? day(st.start_date) : '—'} to ${st.end_date ? day(st.end_date) : '—'}` : ''}</span></div>`).join('')}</div>` : '<p class="muted small">No stages yet.</p>';
  const papers = s.papers.length ? `<div class="list">${s.papers.map((p) => `<div class="item file-row"><div class="icon">${esc(ext(p.original_name))}</div><div class="grow">${nameBox(p.title || p.original_name, 'inst-name inst-paper-title')}<div class="small muted">${day(p.created_at)}</div></div>
    <div class="row wrap"><a class="btn sm" href="/api/files/${p.id}/view" target="_blank" rel="noopener">View</a><a class="btn sm" href="/api/files/${p.id}/download">Download</a></div></div>`).join('')}</div>` : '<p class="muted small">No papers on this project.</p>';
  const body = back + head
    + (s.details ? sec('Details', `<div class="inst-details" dir="auto">${esc(s.details)}</div>`) : '')
    + sec('Stages', stages)
    + `<div class="section-title spaced"><h2>Devices</h2>${planInstallBtn(s)}</div><div class="panel panel-body">${projectDevices(dep, s)}</div>`
    + (projectTimeline(s) ? sec('Installation timeline', projectTimeline(s)) : '')
    + sec('Jobs', jobsList(s))
    + sec('Project papers', papers);
  const gold = s.clinic ? `<a class="btn primary" href="${base(dep)}?add=device&clinic=${s.clinic.id}&project=${s.id}">${icon('plus')} Add device</a>` : '';
  return instPage(dep, 'inst_register', body, gold);
}
// Oversight: the clinic, the site visits on or off (off needs a reason) and visit 2's stage (PUT /api/inst/projects/:id/link)
ACT['inst-project-link'] = () => {
  const s = S.instProject; if (!s) return;
  const off = !s.visits['1'].on && s.visits['1'].word !== 'No site visits';
  modal(`<h2>Clinic and site visits</h2><form data-form="inst-project-link" data-id="${s.id}"><p class="lead"><bdi>${esc(s.name)}</bdi></p>
    <label class="field"><span>Clinic (C-number)</span><input class="input" name="clinic" dir="ltr" placeholder="C-12" value="${s.clinic ? 'C-' + s.clinic.id : ''}"></label>
    <div class="two"><label class="field"><span>Site visits</span><select class="select" name="visits">${opts({ on: 'On', off: 'Switched off' }, off ? 'off' : 'on')}</select></label>
      ${s.visits['2'].choose ? `<label class="field"><span>Visit 2 follows (no stage matched Setup's)</span><select class="select" name="visit2"><option value="">Not chosen</option>${s.stages.map((st) => `<option value="${st.id}"${s.visits['2'].level_id === st.id ? ' selected' : ''}>${esc(st.name)}</option>`).join('')}</select></label>`
        : `<div class="field"><span>Visit 2 follows</span><div class="small muted">${s.visits['2'].follows ? `<bdi>${esc(s.visits['2'].follows)}</bdi>` : esc(s.visits['2'].word)}</div></div>`}</div>
    <label class="field"><span>Why are the site visits switched off? (needed when off)</span><textarea class="textarea" name="reason" dir="auto">${esc(off ? s.visits['1'].reason : '')}</textarea></label>${formActions('Save')}</form>`);
};
FORM['inst-project-link'] = async (f, data) => {
  // visit 2's stage is sent only while it may be chosen for this project (Task 13: the server refuses it otherwise)
  const body = { visits: data.visits, ...(data.visit2 !== undefined ? { visit2_level_id: data.visit2 ? Number(data.visit2) : null } : {}) };
  if (data.visits === 'off') body.visits_off_reason = data.reason;
  if (numOf(data.clinic)) body.clinic_id = numOf(data.clinic);
  await api.req('PUT', `/api/inst/projects/${f.dataset.id}/link`, body);
  after('Saved');
};
// Oversight on the clinic page: Link a project (a live project not linked to a clinic yet)
ACT['inst-link-project'] = (el) => {
  const list = S.instLinkable || [];
  modal(`<h2>Link a project</h2><form data-form="inst-link-project" data-clinic="${el.dataset.id}">
    ${list.length ? `<label class="field"><span>Project</span><select class="select" name="project" required><option value="">Choose…</option>${list.map((p) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.department_name)}</option>`).join('')}</select></label>
    <p class="small muted">Its devices, jobs and site visits then belong to this clinic.</p>${formActions('Link')}` : `<p class="lead">Every live project is linked to a clinic already.</p><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button></div>`}</form>`);
};
FORM['inst-link-project'] = async (f, data) => { await api.req('PUT', `/api/inst/projects/${data.project}/link`, { clinic_id: Number(f.dataset.clinic) }); after('Project linked'); };

// ---------------------------------------------------------------- Clinic & device papers (5.22): every Installation paper, page by page
async function papersAllView(dep, qs) {
  const pg = Number(qs.get('page')) || 1;
  const pp = await api.get(`/api/inst/papers?page=${pg}`);
  const back = `<a class="btn quiet sm mb-12" href="${base(dep)}">${icon('arrow-left', { dir: true })} Clinics & devices</a>`;
  return instPage(dep, 'inst_register', `${back}<div class="section-title"><h2>Clinic & device papers</h2><span class="muted small">${plural(pp.total, 'paper')}</span></div>`
    + papersList(pp, `${base(dep)}?papers=all`, 'No papers yet', 'Warranty cards, invoices and reports attached to clinics and devices appear here.'));
}

UI.instRegister = async (dep) => {
  const qs = new URLSearchParams(S.baseQ || '');
  if (qs.get('add') === 'device' && qs.get('clinic')) return addView(dep, qs);
  if (qs.get('project')) return projectView(dep, Number(qs.get('project')));
  if (qs.get('papers') === 'all') return papersAllView(dep, qs);
  if (qs.get('device')) return deviceView(dep, Number(qs.get('device')), qs);
  if (qs.get('clinic')) return clinicView(dep, Number(qs.get('clinic')), ['devices', 'projects', 'jobs', 'timeline', 'papers'].includes(qs.get('tab')) ? qs.get('tab') : 'devices', qs);
  return listView(dep, qs);
};
