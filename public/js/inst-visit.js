/* Installation 1.6 Task 11: the visit report on the engineer's phone (spec 5.6, 6.7, 14.6.7). One scrolling screen with a sticky bottom bar that
   holds the one gold button (Save visit) and names the first missing item; the bar never covers a field or the title (the page keeps room for it
   and fields scroll clear of it). What the screen shows depends on the job:
     work     (repairs, services, warranty checks, other jobs)  each device: result, what was done, counter, next service date, checked on site,
                                                                 left switched off
     install  (installation jobs, install site visits)           each device Installed (nameplate photo, serial, firmware, power, earthing, water,
                                                                 next service) or Not installed (why); the site points are optional
     check    (check site visits)                                the checklist only: no device results, no service dates
   Then the parts used ("In the plan" from a quick-pick, or "Not in the plan" with why), a result for every request of the doctor, the tests,
   after photos and the outcome. Work visits also take "Add a device found here" (added to the clinic and to the job with the report, Task 12).
   Progress is kept on this phone after every change (localStorage, per visit; Task 17 moves it to the outbox).
   Task 12, the hand-over screen (5.7, 6.8): the gold "Next: doctor's sign-off" sends the photos, then shows the doctor — full screen, no menu —
   the summary in large type (built by inst-summary.js, the same code the server checks with), any earlier visit of the job still unsigned, the
   statement in English and Arabic; the doctor types the name (I am: Doctor, the only choice, Q6), sees it drawn in handwriting with the stamp
   line (sign-pad.js, as Roots signatures) and taps the gold Sign; then "Thank you. Please hand the phone back." and the engineer's gold Save
   visit. A quiet link records why the doctor could not sign instead. The report and its sign-off go as ONE item with an item key, so a double
   tap or a retry is one report and one sign-off. The same screen collects a signature later (Sign later, from the job page).
     #/dept/<inst>/inst_jobs?item=<job>&visit=<visit>   gold: Next: doctor's sign-off; then Sign; then Save visit */
import { UI, ACT, FORM, S, api, toast, go } from './core.js';
import { esc, fmtDate, fmtTime, icon, cleanName, nameKey, hasArabic } from './format.js';
import { instPage, instHome } from './installation.js';
import { photoField, sendPhotos, formKey, galleryIds } from './photo.js';
import { drawSignature } from './sign-pad.js';
import { signoffSummary, statementText, handoverDisplay, summaryView, docKey } from './inst-summary.js';

const KEY = (vid) => `inst-report-${vid}`;
// the phone's copy of the work so far: never required (a private window or a full store simply keeps nothing)
const keep = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* not kept on this phone; the report still sends */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* nothing kept */ } },
};
const localDay = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const opts = (list, sel, blank = '') => (blank ? `<option value="">${esc(blank)}</option>` : '') + list.map(([k, w]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(w)}</option>`).join('');
const radios = (name, list, sel) => `<div class="row wrap">${list.map(([k, w]) => `<label class="check"><input type="radio" name="${esc(name)}" value="${esc(k)}"${k === sel ? ' checked' : ''}> ${esc(w)}</label>`).join('')}</div>`;
const sec = (n, title, inner, lead = '') => `<section class="inst-report-sec" data-sec="${n}"><div class="section-title spaced"><h2>${n}. ${esc(title)}</h2></div>${lead ? `<p class="small muted">${lead}</p>` : ''}<div class="panel panel-body">${inner}</div></section>`;
const ENUM_WORD = { stabiliser: 'Stabiliser', ups: 'UPS', both: 'Stabiliser and UPS', none: 'None', unknown: 'Not known', yes: 'Yes', no: 'No', mains: 'Tap water', distilled: 'Distilled', ro: 'RO', bottle: 'Bottled', };
const enumOpts = (list, sel) => list.map((k) => [k, ENUM_WORD[k] || k]).map(([k, w]) => `<option value="${esc(k)}"${k === sel ? ' selected' : ''}>${esc(w)}</option>`).join('');

// ---- the rows
function workDevice(f, dv) {
  return `<div class="item inst-rdev" data-dev="${dv.id}">
    <div class="row between wrap"><b dir="auto">${esc(dv.label)}</b><span class="small muted">${esc(dv.no)}${dv.room ? ` · <span dir="auto">${esc(dv.room)}</span>` : ''}</span></div>
    <fieldset class="inst-needs"><legend>Result</legend>${radios(`res_${dv.id}`, f.results, '')}</fieldset>
    <label class="field"><span>What was done</span><textarea class="textarea" name="note_${dv.id}" maxlength="1000" dir="auto"></textarea></label>
    ${dv.counter_kind ? `<label class="field"><span>Counter reading (${esc(dv.counter_kind)})</span><input class="input" name="counter_${dv.id}" inputmode="decimal" dir="ltr"></label>` : ''}
    ${nextService(dv)}
    <label class="check"><input type="checkbox" name="verified_${dv.id}"> Details checked on site</label>
    <label class="check"><input type="checkbox" name="off_${dv.id}"> Leave it switched off — not safe</label></div>`;
}
const nextService = (dv) => (dv.service_months ? `<div class="two"><label class="field"><span>Next service date</span><input class="input" type="date" name="next_${dv.id}" value="${esc(dv.next_default || '')}"></label>
    <label class="field"><span>Why so far away? (a date after ${esc(fmtDate(dv.far_after))})</span><input class="input" name="nextwhy_${dv.id}" maxlength="300" dir="auto"></label></div>`
  : '<p class="small muted">No regular service</p>');
function installDevice(f, dv) {
  return `<div class="item inst-rdev" data-dev="${dv.id}">
    <div class="row between wrap"><b dir="auto">${esc(dv.label)}</b><span class="small muted">${esc(dv.no)}${dv.room ? ` · <span dir="auto">${esc(dv.room)}</span>` : ''}</span></div>
    <fieldset class="inst-needs"><legend>Installed?</legend>${radios(`res_${dv.id}`, f.results, '')}</fieldset>
    <div data-when="installed" data-for="res_${dv.id}" class="hide">
      <div data-photos="nameplate-${dv.id}">${photoField('nameplate', { max: 1, label: 'Nameplate photo', hint: 'The serial is read from it.' })}</div>
      <div class="two"><label class="field"><span>Serial (from the nameplate)</span><input class="input" name="serial_${dv.id}" maxlength="120" dir="ltr" value="${esc(dv.serial || '')}"></label>
        <label class="field"><span>Firmware</span><input class="input" name="fw_${dv.id}" maxlength="80" dir="ltr"></label></div>
      <div class="two"><label class="field"><span>Power protection</span><select class="select" name="pp_${dv.id}">${enumOpts(f.enums.power_protection, dv.power_protection)}</select></label>
        <label class="field"><span>Earthing checked</span><select class="select" name="earth_${dv.id}">${enumOpts(f.enums.earthing_checked, dv.earthing_checked)}</select></label></div>
      <label class="field"><span>Water source</span><select class="select" name="water_${dv.id}">${enumOpts(f.enums.water_source, dv.water_source)}</select></label>
      ${nextService(dv)}</div>
    <div data-when="not_installed" data-for="res_${dv.id}" class="hide">
      <label class="field"><span>Why not?</span><select class="select" name="nir_${dv.id}">${opts(f.not_installed, '', 'Choose…')}</select></label>
      <label class="field"><span>Note</span><input class="input" name="nin_${dv.id}" maxlength="500" dir="auto"></label></div>
    <label class="check"><input type="checkbox" name="off_${dv.id}"> Leave it switched off — not safe</label></div>`;
}
function pointRow(f, p, i, free = false) {
  return `<div class="item inst-rpoint" data-point="${i}" data-dev="${p.device_id || ''}" data-need="${esc(p.need)}"${free ? ' data-free="1"' : ''}>
    ${free ? `<div class="row between wrap"><label class="field inst-row-main"><span>Extra point</span><input class="input" name="ptn_${i}" maxlength="1000" dir="auto" placeholder="What is the point?"></label>
      <button class="btn sm quiet" type="button" data-act="inst-r-drop" aria-label="Remove this point">${icon('x')}</button></div>`
      : `<div><b>${esc(p.need_word)}</b> <span class="small muted">${esc(p.device_no || '')}</span></div>`}
    ${radios(`pt_${i}`, f.check_results, '')}
    <div data-when="needs_fix" data-for="pt_${i}" class="hide">
      <div data-photos="point-${i}">${photoField('check', { max: 4, label: 'Photo of the point' })}</div>
      ${free ? '' : `<label class="field"><span>What needs fixing</span><input class="input" name="ptn_${i}" maxlength="1000" dir="auto"></label>`}
      <div class="two"><label class="field"><span>Where</span><input class="input" name="ptl_${i}" maxlength="200" dir="auto"></label>
        <label class="field"><span>Who fixes it</span><select class="select" name="ptw_${i}">${opts(f.check_who, '', 'Choose…')}</select></label></div></div></div>`;
}
function partRow(f, l, i) {
  const devs = f.devices.map((dv) => [String(dv.id), `${dv.no} · ${dv.label}`]);
  return `<div class="item inst-rpart" data-part="${i}"${l.line_id ? ` data-line="${l.line_id}"` : ''}>
    <div class="row between wrap"><span>${l.line_id ? '<span class="badge st-done">In the plan</span>' : '<span class="badge st-waiting">Not in the plan</span>'}</span>
      <button class="btn sm quiet" type="button" data-act="inst-r-drop" aria-label="Remove this part">${icon('x')}</button></div>
    <div class="two"><label class="field"><span>Part</span><input class="input" name="pa_${i}" maxlength="200" dir="auto" value="${esc(l.text || '')}"></label>
      <label class="field"><span>Part number</span><input class="input" name="pno_${i}" maxlength="80" dir="ltr" value="${esc(l.part_no || '')}"></label></div>
    <div class="two"><label class="field"><span>Quantity</span><input class="input" name="pq_${i}" inputmode="decimal" dir="ltr" value="${esc(l.qty != null ? String(l.qty) : '1')}"></label>
      <label class="field"><span>Unit</span><select class="select" name="pu_${i}">${f.units.map((u) => `<option${u === (l.unit || 'piece') ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select></label></div>
    ${devs.length ? `<label class="field"><span>For device</span><select class="select" name="pd_${i}">${opts(devs, l.device_id ? String(l.device_id) : '', '—')}</select></label>` : ''}
    <div class="two"><label class="field"><span>New part's serial</span><input class="input" name="pns_${i}" maxlength="120" dir="ltr"></label>
      <label class="field"><span>Old part's serial</span><input class="input" name="pos_${i}" maxlength="120" dir="ltr"></label></div>
    <div class="two"><label class="field"><span>The old part</span><select class="select" name="pop_${i}">${opts(f.old_part, '', '—')}</select></label>
      <label class="field"><span>Who covers it</span><select class="select" name="pc_${i}">${opts(f.part_cover, 'warranty')}</select></label></div>
    <label class="field"><span>Part warranty (months, optional)</span><input class="input" name="pw_${i}" inputmode="numeric" dir="ltr"></label>
    ${l.line_id ? '' : `<label class="field"><span>Why was it not in the plan?</span><input class="input" name="pr_${i}" maxlength="300" dir="auto"></label>`}</div>`;
}
function askRow(f, a) {
  return `<div class="item inst-rask" data-ask="${a.id}"><div dir="auto">“${esc(a.text)}”${a.added_word ? ` <span class="small muted">— ${esc(a.added_word)}</span>` : ''}</div>
    ${a.plan_answer ? `<div class="small muted">Plan: ${esc({ will_do: 'Will do on this visit', cannot: 'Can\'t do', later: 'Later' }[a.plan_answer] || a.plan_answer)}${a.plan_note ? ' · ' + esc(a.plan_note) : ''}</div>` : ''}
    ${radios(`ask_${a.id}`, f.ask_results, a.start || '')}
    <label class="field"><span>Note</span><input class="input" name="asknote_${a.id}" maxlength="500" dir="auto" value="${esc(a.start === 'not_done' ? a.plan_note || '' : '')}"></label></div>`;
}
// Task 12 (Task 11 carry): a device found on site, added to the clinic and to this job with the report (the Add device rules)
function newDeviceRow(f, i) {
  return `<div class="item inst-rdev" data-new-dev="${i}">
    <div class="row between wrap"><b>Device found here</b><button class="btn sm quiet" type="button" data-act="inst-r-drop" aria-label="Remove this device">${icon('x')}</button></div>
    <div class="two"><label class="field"><span>Kind of device</span><select class="select" name="ndc_${i}">${opts((f.categories || []).map(([k, l]) => [k, l]), '', 'Choose…')}</select></label>
      <label class="field"><span>Room</span><input class="input" name="ndr_${i}" maxlength="60" dir="auto"></label></div>
    <div class="two"><label class="field"><span>Brand</span><input class="input" name="ndb_${i}" maxlength="120" dir="auto"></label>
      <label class="field"><span>Model</span><input class="input" name="ndm_${i}" maxlength="120" dir="auto"></label></div>
    <div class="two"><label class="field"><span>Serial</span><input class="input" name="nds_${i}" maxlength="120" dir="ltr"></label>
      <label class="check"><input type="checkbox" name="ndsu_${i}"> Serial unknown</label></div>
    <fieldset class="inst-needs"><legend>Result</legend>${radios(`ndres_${i}`, f.results, '')}</fieldset>
    <label class="field"><span>What was done</span><textarea class="textarea" name="ndnote_${i}" maxlength="1000" dir="auto"></textarea></label>
    <label class="field"><span>Next service date</span><input class="input" type="date" name="ndnext_${i}"></label></div>`;
}
const newAskRow = (f, i) => `<div class="item inst-rask" data-new-ask="${i}"><div class="row between wrap"><label class="field inst-row-main"><span>The doctor also asked for (added on site)</span>
    <textarea class="textarea" name="nat_${i}" maxlength="500" dir="auto"></textarea></label><button class="btn sm quiet" type="button" data-act="inst-r-drop" aria-label="Remove this request">${icon('x')}</button></div>
  ${radios(`nar_${i}`, f.ask_results, '')}<label class="field"><span>Note</span><input class="input" name="nan_${i}" maxlength="500" dir="auto"></label></div>`;

// ---- the screen
async function reportView(dep, jobId, visitId) {
  const d = await api.get(`/api/inst/jobs/${jobId}`); S.instJob = d;
  const v = (d.visits || []).find((x) => x.id === visitId), f = d.report_form, j = d.job;
  const back = `<a class="btn quiet sm mb-12" href="#/dept/${instHome()}/inst_jobs?item=${jobId}">${icon('arrow-left', { dir: true })} ${esc(j.no)}</a>`;
  if (!v || !v.can.report) return instPage(dep, 'inst_jobs', back + `<div class="panel panel-body"><p>This visit cannot take a report now${v ? `: ${esc(v.status_word)}` : ''}.</p></div>`);
  S.instReport = { f, v, jobId, parts: 0, asks: 0, points: f.checklist.length, newDevs: 0 };
  const startBefore = v.photos.filter((p) => p.step === 'before' && !p.removed).length;
  let n = 0;
  const s = [];
  s.push(sec(++n, 'Before photos', `${startBefore ? `<p class="small">${startBefore} before photo${startBefore === 1 ? '' : 's'} from the start of the visit.</p>` : ''}
    <div data-photos="before">${photoField('before', { max: 8, label: 'Before photos', hint: 'Don\'t photograph patients or patient screens.' })}</div>
    <label class="field"><span>No before photo? Say why</span><input class="input" name="no_before_reason" maxlength="300" dir="auto" placeholder="Device already opened by someone else" value="${esc(v.no_before_reason || '')}"></label>`));
  if (f.mode === 'work') s.push(sec(++n, 'Each device', `${f.devices.length ? `<div class="list">${f.devices.map((dv) => workDevice(f, dv)).join('')}</div>` : '<p class="small muted">No device on this job.</p>'}
    <div class="list mt-8" data-new-devs></div>
    ${(f.categories || []).length ? `<button class="btn sm quiet mt-8" type="button" data-act="inst-r-newdev">${icon('plus')} Add a device found here</button>` : ''}`));
  if (f.mode === 'install') s.push(sec(++n, 'Installing', `<div class="list">${f.devices.map((dv) => installDevice(f, dv)).join('')}</div>`, '"Installed — job done" needs at least one device installed; the others are taken off this job with their reason.'));
  if (f.mode !== 'work') {
    s.push(sec(++n, 'The checklist', `<div class="list" data-points>${f.checklist.map((p, i) => pointRow(f, p, i)).join('')}</div>
      <button class="btn sm quiet mt-8" type="button" data-act="inst-r-point">${icon('plus')} Add a point</button>`,
      f.mode === 'check' ? 'Every point needs a result. This visit records no device results and no service dates.' : 'Optional on an install visit: the points still open.'));
  }
  s.push(sec(++n, 'Parts used', `<div class="list" data-parts></div>
    <div class="row wrap mt-8">${f.plan_parts.map((l) => `<button class="btn sm quiet" type="button" data-act="inst-r-part" data-line="${l.line_id}">${icon('plus')} <span dir="auto">${esc(l.text)}</span></button>`).join('')}
      <button class="btn sm quiet" type="button" data-act="inst-r-part">${icon('plus')} A part not in the plan</button></div>`, f.plan_parts.length ? 'Tap a part of the approved plan, or add one that was not in it (it needs a reason).' : ''));
  s.push(sec(++n, 'The doctor\'s requests', `<div class="list" data-asks>${f.asks.map((a) => askRow(f, a)).join('') || '<p class="small muted">No requests from the doctor.</p>'}</div>
    <button class="btn sm quiet mt-8" type="button" data-act="inst-r-ask">${icon('plus')} The doctor asked for something else</button>`, 'Every request needs a result.'));
  s.push(sec(++n, 'Tests done', `<div class="row wrap">${f.tests.map(([k, w]) => `<label class="check"><input type="checkbox" name="test" value="${esc(k)}"> ${esc(w)}</label>`).join('')}</div>`));
  s.push(sec(++n, 'After photos', `<div data-photos="after">${photoField('after', { max: 8, label: 'After photos' })}</div>`));
  s.push(sec(++n, 'Outcome', `${f.mode === 'check' ? '<p>Worked out from the checklist: <b>Checked — all OK</b>, or <b>Points to fix</b>.</p>' : `<fieldset class="inst-needs"><legend>Outcome</legend>${radios('outcome', f.outcomes, '')}</fieldset>`}
    <label class="field"><span>Work done</span><textarea class="textarea" name="work_done" maxlength="4000" dir="auto"></textarea></label>
    <label class="field"><span>Found</span><textarea class="textarea" name="findings" maxlength="4000" dir="auto"></textarea></label>
    <label class="field"><span>Next steps (needed for "needs another visit")</span><textarea class="textarea" name="next_steps" maxlength="2000" dir="auto"></textarea></label>
    ${f.mode === 'work' ? '<label class="field"><span>Agent\'s ticket number (for "Handed to the agent")</span><input class="input" name="agent_ticket" maxlength="80" dir="ltr"></label>' : ''}`));
  const earlier = (f.unsigned || []).filter((u) => u.seq < v.seq);
  s.push(sec(++n, 'The doctor\'s sign-off', `<p class="small">Next, hand the phone to the doctor. The doctor reads a short summary of this visit, types their name and taps Sign; then you save the visit.
    If the doctor cannot sign, the next screen lets you say why.</p>${earlier.length ? `<p class="small muted">The doctor's signature also confirms ${earlier.map((u) => `visit ${esc(String(u.seq))}`).join(', ')}, still not signed.</p>` : ''}`));
  const head = `<div class="panel panel-body inst-report-head"><h2 class="inst-title" data-report-title>Visit report · ${esc(j.no)} · visit ${esc(String(v.seq))}</h2>
    <div class="inst-name" dir="auto">${esc(d.clinic.name)}</div><div class="small muted">${esc(v.when)} · ${esc(f.mode_word)}${v.status === 'on_site' ? ' · on site' : ''}</div></div>`;
  const body = back + `<form class="inst-report" data-form="inst-report" data-job="${jobId}" data-visit="${visitId}" data-clinic="${d.clinic.id}" data-mode="${esc(f.mode)}" autocomplete="off" novalidate>
    ${head}${s.join('')}
    <div class="inst-report-bar" role="region" aria-label="Save the visit"><div class="form-error" role="alert"></div><button class="btn primary" type="submit">Next: doctor's sign-off</button></div></form>`;
  restoreSoon(visitId);
  return instPage(dep, 'inst_jobs', body);
}
UI.instVisitReport = reportView;

// ---- show what each choice needs; keep the work so far on this phone after every change
function toggles(form) {
  for (const box of form.querySelectorAll('[data-when]')) {
    const picked = form.querySelector(`[name="${box.dataset.for}"]:checked`);
    box.classList.toggle('hide', !picked || picked.value !== box.dataset.when);
  }
}
function snapshot(form) {
  const fields = {};
  for (const el of form.querySelectorAll('input[name], select[name], textarea[name]')) {
    if (el.type === 'file') continue;
    if (el.type === 'radio') { if (el.checked) fields[el.name] = el.value; } else if (el.type === 'checkbox') { if (el.name === 'test') { if (el.checked) (fields.test = fields.test || []).push(el.value); } else fields[el.name] = el.checked; } else fields[el.name] = el.value;
  }
  return { fields, parts: [...form.querySelectorAll('[data-part]')].map((r) => ({ i: Number(r.dataset.part), line: r.dataset.line ? Number(r.dataset.line) : null })),
    asks: [...form.querySelectorAll('[data-new-ask]')].map((r) => Number(r.dataset.newAsk)), points: [...form.querySelectorAll('[data-point][data-free]')].map((r) => Number(r.dataset.point)),
    newDevs: [...form.querySelectorAll('[data-new-dev]')].map((r) => Number(r.dataset.newDev)) };
}
// kept at once after every change (a small copy: the phone may close the page any moment)
function saveSoon(form) { if (form.isConnected && form.dataset.restored) keep.set(KEY(form.dataset.visit), snapshot(form)); }
// once the screen is on the page (it is drawn right after this view returns; asked again every 50 ms for up to 10 s)
function restoreSoon(visitId, tries = 0) {
  setTimeout(() => {
    const form = document.querySelector(`#app .inst-report[data-visit="${visitId}"]`);
    if (!form) { if (tries < 200) restoreSoon(visitId, tries + 1); return; }
    if (form.dataset.restored) return;
    form.dataset.restored = '1';
    window.scrollTo(0, 0); // the screen opens at its title (the job page it came from may have been scrolled)
    const st = S.instReport, saved = keep.get(KEY(visitId));
    if (saved && st) {
      for (const p of saved.parts || []) addPart(form, p.line, p.i);
      for (const i of saved.asks || []) addAsk(form, i);
      for (const i of saved.points || []) addPoint(form, i);
      for (const i of saved.newDevs || []) addNewDev(form, i);
      for (const [name, val] of Object.entries(saved.fields || {})) {
        const els = form.querySelectorAll(`[name="${CSS.escape(name)}"]`);
        for (const el of els) {
          if (el.type === 'radio') el.checked = el.value === val;
          else if (el.type === 'checkbox') el.checked = name === 'test' ? (val || []).includes(el.value) : !!val;
          else el.value = val;
        }
      }
    }
    toggles(form);
  }, 0);
}
const formOf = (el) => (el && el.closest ? el.closest('#app .inst-report') : null);
for (const type of ['input', 'change']) document.addEventListener(type, (ev) => { const form = formOf(ev.target); if (!form) return; if (type === 'change') toggles(form); saveSoon(form); });
function addPart(form, lineId, i) {
  const st = S.instReport; if (!st) return;
  const idx = i ?? st.parts; st.parts = Math.max(st.parts, idx + 1);
  const l = lineId ? st.f.plan_parts.find((x) => x.line_id === lineId) || {} : {};
  form.querySelector('[data-parts]').insertAdjacentHTML('beforeend', partRow(st.f, { ...l, line_id: lineId || null }, idx));
}
function addAsk(form, i) { const st = S.instReport; if (!st) return; const idx = i ?? st.asks; st.asks = Math.max(st.asks, idx + 1); form.querySelector('[data-asks]').insertAdjacentHTML('beforeend', newAskRow(st.f, idx)); }
function addPoint(form, i) { const st = S.instReport; if (!st) return; const idx = i ?? st.points; st.points = Math.max(st.points, idx + 1); form.querySelector('[data-points]').insertAdjacentHTML('beforeend', pointRow(st.f, { device_id: null, need: 'other' }, idx, true)); }
ACT['inst-r-part'] = (el) => { const form = formOf(el); if (!form) return; addPart(form, el.dataset.line ? Number(el.dataset.line) : null); form.querySelector('[data-parts]').lastElementChild.querySelector('input').focus(); saveSoon(form); };
ACT['inst-r-ask'] = (el) => { const form = formOf(el); if (!form) return; addAsk(form); form.querySelector('[data-asks]').lastElementChild.querySelector('textarea').focus(); saveSoon(form); };
ACT['inst-r-point'] = (el) => { const form = formOf(el); if (!form) return; addPoint(form); form.querySelector('[data-points]').lastElementChild.querySelector('input').focus(); saveSoon(form); };
function addNewDev(form, i) { const st = S.instReport; if (!st) return; const idx = i ?? st.newDevs; st.newDevs = Math.max(st.newDevs, idx + 1); form.querySelector('[data-new-devs]').insertAdjacentHTML('beforeend', newDeviceRow(st.f, idx)); }
ACT['inst-r-newdev'] = (el) => { const form = formOf(el); if (!form) return; addNewDev(form); form.querySelector('[data-new-devs]').lastElementChild.querySelector('select').focus(); saveSoon(form); };
ACT['inst-r-drop'] = (el) => { const form = formOf(el); el.closest('[data-part], [data-new-ask], [data-point], [data-new-dev]')?.remove(); if (form) saveSoon(form); };
// a device found here: its kind gives the next service date from its interval (the engineer can change it)
const plusMonths = (n) => { const t = new Date(), d = t.getDate(); t.setDate(1); t.setMonth(t.getMonth() + n); t.setDate(Math.min(d, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); return localDay(t); };
document.addEventListener('change', (ev) => {
  const sel = ev.target; if (!(sel instanceof HTMLSelectElement) || !/^ndc_\d+$/.test(sel.name) || !formOf(sel)) return;
  const st = S.instReport, cat = st && (st.f.categories || []).find(([k]) => k === sel.value), next = sel.form.querySelector(`[name="ndnext_${sel.name.slice(4)}"]`);
  if (next && !next.value && cat && cat[2]) next.value = plusMonths(cat[2]);
});

// ---- the first missing item (the server checks the same, in the same order: 14.6.7)
const photoCount = (form, key) => form.querySelectorAll(`[data-photos="${key}"] .photo-item`).length;
const val = (form, name) => { const el = form.querySelector(`[name="${CSS.escape(name)}"]`); return el ? String(el.value || '').trim() : ''; };
const picked = (form, name) => (form.querySelector(`[name="${CSS.escape(name)}"]:checked`) || {}).value || '';
function firstMissing(form) {
  const st = S.instReport, f = st.f, v = st.v, mode = f.mode;
  const startBefore = v.photos.filter((p) => p.step === 'before' && !p.removed).length;
  if (photoCount(form, 'before') + startBefore < f.min_before && !val(form, 'no_before_reason')) return `Add at least ${f.min_before} before photo${f.min_before === 1 ? '' : 's'}, or say why there is none.`;
  if (photoCount(form, 'after') < f.min_after) return `Add at least ${f.min_after} after photo${f.min_after === 1 ? '' : 's'}.`;
  for (const dv of f.devices) {
    const res = picked(form, `res_${dv.id}`);
    if (!res) return `Give a result for ${dv.no}.`;
    if (mode === 'install' && res === 'not_installed' && (!val(form, `nir_${dv.id}`) || !val(form, `nin_${dv.id}`))) return `Say why ${dv.no} was not installed.`;
    if (mode === 'work' && res === 'removed' && !val(form, `note_${dv.id}`)) return `Say why ${dv.no} was removed.`;
    if (mode === 'install' && res === 'installed' && !photoCount(form, `nameplate-${dv.id}`)) return `Add the nameplate photo for ${dv.no}.`;
    if (mode === 'install' && res === 'installed' && !val(form, `serial_${dv.id}`)) return `Write the serial from the nameplate for ${dv.no}.`;
    const serviced = mode === 'install' ? res === 'installed' : ['working', 'checked_ok', 'fixed', 'temporary'].includes(res);
    if (dv.service_months && serviced) {
      const next = val(form, `next_${dv.id}`);
      if (!next) return `Set the next service date for ${dv.no}.`;
      if (dv.far_after && next > dv.far_after && !val(form, `nextwhy_${dv.id}`)) return `Say why the next service date for ${dv.no} is so far away.`;
    }
  }
  for (const r of form.querySelectorAll('[data-new-dev]')) {
    const i = r.dataset.newDev, cat = (f.categories || []).find(([k]) => k === val(form, `ndc_${i}`)), label = `${val(form, `ndb_${i}`)} ${val(form, `ndm_${i}`)}`.trim();
    if (!cat) return 'Fill in the category.';
    if (!val(form, `ndb_${i}`)) return 'Fill in the brand.';
    if (!val(form, `ndm_${i}`)) return 'Fill in the model.';
    if (!val(form, `nds_${i}`) && !form.querySelector(`[name="ndsu_${i}"]`)?.checked) return 'Fill in the serial.';
    if (!val(form, `ndr_${i}`)) return 'Fill in the room.';
    const res = picked(form, `ndres_${i}`);
    if (!res) return `Give a result for ${label}.`;
    if (res === 'removed' && !val(form, `ndnote_${i}`)) return `Say why ${label} was removed.`;
    if (cat[2] && ['working', 'checked_ok', 'fixed', 'temporary'].includes(res) && !val(form, `ndnext_${i}`)) return `Set the next service date for ${label}.`;
  }
  for (const r of form.querySelectorAll('[data-point]')) {
    const i = r.dataset.point, res = picked(form, `pt_${i}`), p = r.dataset.free ? null : f.checklist[Number(i)];
    const label = p ? `${p.need_word}${p.device_no ? ` (${p.device_no})` : ''}` : val(form, `ptn_${i}`) || 'Extra point';
    if (!res) { if (mode === 'check' || r.dataset.free) return `Give a result for the site point: ${label}.`; continue; }
    if (res === 'needs_fix') {
      if (!photoCount(form, `point-${i}`)) return `Add a photo of the point to fix: ${label}.`;
      if (!val(form, `ptn_${i}`)) return `Write what needs fixing: ${label}.`;
      if (!val(form, `ptl_${i}`)) return `Say where the point to fix is: ${label}.`;
      if (!val(form, `ptw_${i}`)) return `Say who fixes it: ${label}.`;
    }
  }
  for (const a of f.asks) if (!picked(form, `ask_${a.id}`)) return `Give a result for the request: ${a.text}`;
  for (const r of form.querySelectorAll('[data-new-ask]')) { const i = r.dataset.newAsk, t = val(form, `nat_${i}`); if (t && !picked(form, `nar_${i}`)) return `Give a result for the request: ${t}`; }
  for (const r of form.querySelectorAll('[data-part]')) { const i = r.dataset.part; if (!r.dataset.line && val(form, `pa_${i}`) && !val(form, `pr_${i}`)) return `Say why this part was not in the plan: ${val(form, `pa_${i}`)}`; }
  if (mode !== 'check') {
    const out = picked(form, 'outcome');
    if (!out) return 'Choose an outcome allowed for this visit.';
    if (out === 'installed' && !f.devices.some((dv) => picked(form, `res_${dv.id}`) === 'installed')) return 'At least one device must be installed.';
    if (out === 'to_agent' && !val(form, 'agent_ticket')) return "Write the agent's ticket number.";
    if (f.next_steps_outcomes.includes(out) && !val(form, 'next_steps')) return 'Write the next steps.';
  }
  return ''; // the sign-off, or why the doctor could not sign, comes on the hand-over screen
}

// ---- Next: doctor's sign-off. The photos go first (each kept once sent), then the hand-over screen; Save visit there sends the report and its
// sign-off as one item with the report form's item key.
FORM['inst-report'] = async (form) => {
  const st = S.instReport; if (!st) return false;
  const miss = firstMissing(form); if (miss) throw new Error(miss);
  const f = st.f, mode = f.mode, clinic = Number(form.dataset.clinic);
  const photos = async (key) => { const box = form.querySelector(`[data-photos="${key}"]`); return box ? sendPhotos(box, clinic) : []; };
  const num = (s) => (s === '' ? null : s);
  const before = await photos('before'), after = await photos('after');
  const devices = [];
  for (const dv of f.devices) {
    const res = picked(form, `res_${dv.id}`), row = { device_id: dv.id, result: res, left_off_unsafe: !!form.querySelector(`[name="off_${dv.id}"]`)?.checked,
      next_service_date: num(val(form, `next_${dv.id}`)), next_service_reason: val(form, `nextwhy_${dv.id}`) };
    if (mode === 'work') Object.assign(row, { work_note: val(form, `note_${dv.id}`), counter_value: num(val(form, `counter_${dv.id}`)), verified_on_site: !!form.querySelector(`[name="verified_${dv.id}"]`)?.checked });
    if (mode === 'install' && res === 'installed') row.install = { photo_id: (await photos(`nameplate-${dv.id}`))[0] || null, serial: val(form, `serial_${dv.id}`), firmware: val(form, `fw_${dv.id}`),
      power_protection: val(form, `pp_${dv.id}`), earthing_checked: val(form, `earth_${dv.id}`), water_source: val(form, `water_${dv.id}`) };
    if (mode === 'install' && res === 'not_installed') Object.assign(row, { not_installed_reason: val(form, `nir_${dv.id}`), not_installed_note: val(form, `nin_${dv.id}`), next_service_date: null });
    devices.push(row);
  }
  const checks = [];
  for (const r of form.querySelectorAll('[data-point]')) {
    const i = r.dataset.point, res = picked(form, `pt_${i}`); if (!res) continue;
    checks.push({ device_id: r.dataset.dev ? Number(r.dataset.dev) : null, need: r.dataset.need, result: res, note: val(form, `ptn_${i}`), location: val(form, `ptl_${i}`),
      responsible: val(form, `ptw_${i}`) || 'site', photo_ids: res === 'needs_fix' ? await photos(`point-${i}`) : [] });
  }
  const parts = [...form.querySelectorAll('[data-part]')].map((r) => { const i = r.dataset.part; return { job_line_id: r.dataset.line ? Number(r.dataset.line) : null, part: val(form, `pa_${i}`), part_no: val(form, `pno_${i}`),
    qty: val(form, `pq_${i}`) || 1, unit: val(form, `pu_${i}`), device_id: val(form, `pd_${i}`) ? Number(val(form, `pd_${i}`)) : null, new_serial: val(form, `pns_${i}`), old_serial: val(form, `pos_${i}`),
    old_part: val(form, `pop_${i}`), covered: val(form, `pc_${i}`), part_warranty_months: num(val(form, `pw_${i}`)), outside_reason: val(form, `pr_${i}`) }; }).filter((p) => p.part || p.job_line_id);
  const asks = f.asks.map((a) => ({ line_id: a.id, result: picked(form, `ask_${a.id}`), note: val(form, `asknote_${a.id}`) }));
  const newAsks = [...form.querySelectorAll('[data-new-ask]')].map((r) => { const i = r.dataset.newAsk; return { text: val(form, `nat_${i}`), result: picked(form, `nar_${i}`), note: val(form, `nan_${i}`) }; }).filter((a) => a.text);
  const newDevices = [...form.querySelectorAll('[data-new-dev]')].map((r) => { const i = r.dataset.newDev; return { client_key: `new-${Number(i) + 1}`, category: val(form, `ndc_${i}`),
    brand: val(form, `ndb_${i}`), model: val(form, `ndm_${i}`), serial: val(form, `nds_${i}`), serial_unknown: !!form.querySelector(`[name="ndsu_${i}"]`)?.checked, room: val(form, `ndr_${i}`),
    result: picked(form, `ndres_${i}`), work_note: val(form, `ndnote_${i}`), next_service_date: num(val(form, `ndnext_${i}`)) }; });
  const body = { before, no_before_reason: val(form, 'no_before_reason'), after, devices: mode === 'check' ? [] : devices, ...(newDevices.length ? { new_devices: newDevices } : {}),
    checks, asks, new_asks: newAsks, parts, tests: [...form.querySelectorAll('[name=test]:checked')].map((x) => x.value), work_done: val(form, 'work_done'), findings: val(form, 'findings'),
    outcome: mode === 'check' ? undefined : picked(form, 'outcome'), next_steps: val(form, 'next_steps'), agent_ticket: val(form, 'agent_ticket'),
    client_visit_day: localDay(), client_reported_at: new Date().toISOString() };
  // the hand-over screen: the summary is built from exactly this report and the names the phone shows (the server builds it again and compares)
  const d = S.instJob, v = (d.visits || []).find((x) => x.id === Number(form.dataset.visit)) || st.v;
  const display = handoverDisplay(d, v, body.client_visit_day, galleryIds(form));
  openHandover({ mode: 'report', form, body, display, summary: signoffSummary(body, display), covers: (f.unsigned || []).filter((u) => u.seq < v.seq), kind: f.statement_kind,
    doctors: [f.doctor, f.project_doctor].filter(Boolean), clinic: d.clinic.name, userKeys: f.user_keys || [], noSign: f.no_sign, jobId: Number(form.dataset.job), visitId: Number(form.dataset.visit) });
  return false; // nothing saved yet: Save visit on the hand-over screen sends it
};
// A refusal from the server (the same rules, checked again there) is shown in the bar too: the form's one .form-error.

// ---------------------------------------------------------------- the hand-over screen (5.7, 6.8)
const dmy = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const uuid = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80; const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
const hoBox = () => document.querySelector('body > .inst-handover');
// the stamp line under the drawn name: "<name> (doctor) · <clinic> · <date> <time> · collected by <engineer>". Fix round 1 M-4 (ruling): the
// date and time as Roots 1.2's own signature stamp writes them (fmtDate + fmtTime: "24 Oct 2026 09:05 PM", Western digits)
const stampFor = (st, name) => { const now = new Date(); return `${name} (doctor) · ${st.clinic} · ${fmtDate(now.toISOString())} ${fmtTime(now)} · collected by ${(S.me && S.me.name) || ''}`; };
// the summary as the doctor reads it: large type, plain words
function summaryHtml(summary, { short = false } = {}) {
  const w = summaryView(summary); if (!w) return '<p>The summary could not be shown.</p>';
  const list = (title, rows) => (rows.length ? `${title ? `<h3>${esc(title)}</h3>` : ''}<ul>${rows.map((x) => `<li dir="auto">${esc(x)}</li>`).join('')}</ul>` : '');
  return `${short ? '' : `<p class="inst-ho-meta" dir="auto">${esc(w.head)} · ${esc(w.job)}</p>`}
    ${list('Devices', w.devices)}${list('Site points', w.checks)}${list('Parts used', w.parts)}${list('Your requests', w.asks)}
    <p><b>Result:</b> ${esc(w.outcome)}</p>${list('Next service', w.next)}${short ? '' : `<p class="inst-ho-photos">Photos: ${esc(w.photos)}</p>`}`;
}
function openHandover(o) {
  closeHandover();
  const st = { ...o, stage: 'sign', shownAt: new Date().toISOString(), name: '', sig: '', remark: '', key: o.form ? null : uuid() };
  S.instHandover = st;
  const box = document.createElement('div');
  box.className = 'inst-handover'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'inst-ho-title');
  document.body.appendChild(box); document.body.classList.add('inst-handover-open');
  paintHandover();
}
function closeHandover() {
  const box = hoBox(); if (box) box.remove();
  document.body.classList.remove('inst-handover-open');
  S.instHandover = null;
}
window.addEventListener('hashchange', () => { if (S.instHandover) closeHandover(); });
function paintHandover() {
  const st = S.instHandover, box = hoBox(); if (!st || !box) return;
  const statement = statementText(st.kind, 1, st.covers.map((u) => ({ seq: u.seq, day: u.day })));
  let html = '';
  if (st.stage === 'sign') {
    html = `<form class="inst-ho" data-form="inst-handover" autocomplete="off" novalidate>
      <h1 class="inst-ho-title" id="inst-ho-title" tabindex="-1">Please check and sign</h1>
      <p class="inst-ho-lead">What was done at your clinic${st.mode === 'later' ? '' : ' today'}:</p>
      <section class="inst-ho-sum">${summaryHtml(st.summary)}</section>
      ${st.covers.map((u) => `<section class="inst-ho-sum inst-ho-earlier"><h2>Also visit ${esc(String(u.seq))} of ${esc(dmy(u.day))} — not signed yet</h2>${summaryHtml(u.summary, { short: true })}</section>`).join('')}
      <div class="inst-ho-statement">${statement.split('\n').map((l) => `<p dir="auto">${esc(l)}</p>`).join('')}</div>
      <label class="field inst-ho-name"><span>Type your full name</span><input class="input" name="signer_name" maxlength="120" dir="auto" autocomplete="off" spellcheck="false" value="${esc(st.name)}"></label>
      <fieldset class="inst-needs inst-ho-role"><legend>I am</legend><label class="check"><input type="radio" name="signer_role" value="doctor" checked> Doctor</label></fieldset>
      <div class="inst-ho-note" data-ho-note role="status"></div>
      <div class="inst-ho-preview" data-ho-preview><img alt="" class="hide" data-ho-img><span class="small muted hide" data-ho-stamp aria-hidden="true"></span><span class="inst-ho-ink" data-ho-ink aria-hidden="true"></span></div>
      <label class="field"><span>A remark (optional)</span><input class="input" name="remark" maxlength="500" dir="auto" value="${esc(st.remark)}"></label>
      <div class="form-error" role="alert"></div>
      <div class="inst-ho-actions"><button class="btn primary" type="button" data-act="inst-ho-sign">Sign</button>
        ${st.mode === 'report' ? '<button class="btn quiet" type="button" data-act="inst-ho-nosign">The doctor cannot sign</button>' : ''}
        <button class="btn quiet" type="button" data-act="inst-ho-back">${st.mode === 'report' ? 'Back to the report' : 'Cancel'}</button></div></form>`;
  } else if (st.stage === 'thanks') {
    html = `<form class="inst-ho" data-form="inst-handover" autocomplete="off" novalidate>
      <h1 class="inst-ho-title" id="inst-ho-title" tabindex="-1">Thank you. Please hand the phone back.</h1>
      <div class="sig-preview static inst-ho-signed"><img src="${esc(st.sig)}" alt="${esc(`Signature of ${st.name}`)}"></div>
      <p class="inst-ho-lead">Signed by <bdi>${esc(st.name)}</bdi> (doctor)</p>
      <div class="form-error" role="alert"></div>
      <div class="inst-ho-actions"><button class="btn primary" type="submit">${st.mode === 'report' ? 'Save visit' : 'Save the signature'}</button>
        <button class="btn quiet" type="button" data-act="inst-ho-resign">Sign again</button></div></form>`;
  } else {
    html = `<form class="inst-ho" data-form="inst-handover" autocomplete="off" novalidate>
      <h1 class="inst-ho-title" id="inst-ho-title" tabindex="-1">Why can the doctor not sign?</h1>
      <fieldset class="inst-needs"><legend>The reason</legend>${radios('no_sign_reason', st.noSign || [], st.reason || '')}</fieldset>
      <label class="field"><span>Note (needed for Other)</span><input class="input" name="no_sign_note" maxlength="500" dir="auto" value="${esc(st.note || '')}"></label>
      <p class="small">The visit is saved with "Sign-off missing" and the coordinator is told. An engineer who went can still collect the signature within 7 days, or the doctor signs at the next visit.</p>
      <div class="form-error" role="alert"></div>
      <div class="inst-ho-actions"><button class="btn primary" type="submit">Save visit</button><button class="btn quiet" type="button" data-act="inst-ho-tosign">Back to signing</button></div></form>`;
  }
  box.innerHTML = html;
  box.scrollTop = 0; window.scrollTo(0, 0);
  box.querySelector('#inst-ho-title').focus({ preventScroll: true });
  if (st.stage === 'sign' && st.name) preview(box.querySelector('form'));
}
// the live handwriting preview and the two name checks (5.7): a soft note when it is not the doctor on file; a refusal for a Roots user's name
let previewTimer = 0, previewSeq = 0;
const inkOf = (form) => ({ ink: getComputedStyle(form.querySelector('[data-ho-ink]')).color, muted: getComputedStyle(form.querySelector('[data-ho-stamp]')).color });
function nameCheck(st, name) {
  if (!name) return { refuse: '', note: '' };
  if (st.userKeys.includes(nameKey(name))) return { refuse: "This is the name of an MK Roots user. The doctor or the clinic's staff must sign.", note: '' };
  // fix round 1 M-1a: "check the spelling" only against a name on file in the same script (an Arabic name never matches a Latin one letter by
  // letter; the server still lists it for a second look)
  const on = st.doctors.filter(Boolean), same = on.filter((x) => hasArabic(x) === hasArabic(name));
  if (same.length && !on.some((x) => docKey(x) === docKey(name))) return { refuse: '', note: `Not the doctor on file (${same[0]}) — please check the spelling.` };
  return { refuse: '', note: '' };
}
async function preview(form) {
  const st = S.instHandover; if (!st || !form || !form.isConnected) return;
  const name = cleanName(form.querySelector('[name=signer_name]').value), my = ++previewSeq, img = form.querySelector('[data-ho-img]'), note = form.querySelector('[data-ho-note]');
  const c = nameCheck(st, name);
  note.textContent = c.refuse || c.note; note.classList.toggle('inst-ho-refuse', !!c.refuse);
  form.querySelector('[data-ho-stamp]').textContent = name ? stampFor(st, name) : '';
  if (!name || name.length < 2 || c.refuse) { img.classList.add('hide'); return; } // a Roots user's name is never drawn
  try {
    const url = await drawSignature(name, stampFor(st, name), inkOf(form));
    if (my !== previewSeq || !form.isConnected) return;
    img.src = url; img.alt = `Signature of ${name}`; img.classList.remove('hide');
  } catch { img.classList.add('hide'); }
}
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!(t instanceof HTMLInputElement) || t.name !== 'signer_name' || !t.closest('.inst-handover')) return;
  if (S.instHandover) S.instHandover.name = t.value;
  clearTimeout(previewTimer); previewTimer = setTimeout(() => preview(t.form), 250);
});
const hoError = (form, msg) => { const e = form.querySelector('.form-error'); if (e) e.textContent = msg; };
ACT['inst-ho-sign'] = async (el) => {
  const st = S.instHandover, form = el.closest('form'); if (!st || !form) return;
  hoError(form, '');
  const name = cleanName(form.querySelector('[name=signer_name]').value);
  if (name.length < 2 || name.length > 120) return hoError(form, "The signer's name must be 2 to 120 characters.");
  const c = nameCheck(st, name); if (c.refuse) return hoError(form, c.refuse);
  try { st.sig = await drawSignature(name, stampFor(st, name), inkOf(form)); } catch (e) { return hoError(form, e.message); }
  st.name = name; st.remark = form.querySelector('[name=remark]').value.trim(); st.signedAt = new Date().toISOString(); st.stage = 'thanks';
  paintHandover();
};
ACT['inst-ho-resign'] = () => { const st = S.instHandover; if (!st) return; st.sig = ''; st.stage = 'sign'; paintHandover(); };
ACT['inst-ho-nosign'] = () => { const st = S.instHandover; if (!st) return; st.stage = 'nosign'; paintHandover(); };
ACT['inst-ho-tosign'] = () => { const st = S.instHandover; if (!st) return; st.stage = 'sign'; paintHandover(); };
ACT['inst-ho-back'] = () => {
  const st = S.instHandover; closeHandover();
  if (st && st.form && st.form.isConnected) st.form.querySelector('.inst-report-bar [type=submit]')?.focus();
};
// Save visit (or Save the signature): one item with its item key, so a double tap or a retry is one report and one sign-off
FORM['inst-handover'] = async (form) => {
  const st = S.instHandover; if (!st) return false;
  if (st.stage === 'nosign') {
    st.reason = (form.querySelector('[name=no_sign_reason]:checked') || {}).value || ''; st.note = form.querySelector('[name=no_sign_note]').value.trim();
    if (!st.reason) throw new Error('Say why the doctor could not sign.');
    if (st.reason === 'other' && !st.note) throw new Error('Say why the doctor could not sign.');
  } else if (st.stage !== 'thanks' || !st.sig) throw new Error('The doctor signs first.');
  const signoff = st.stage === 'thanks' ? { signer_name: st.name, signer_role: 'doctor', signature: st.sig, statement: statementText(st.kind, 1, st.covers.map((u) => ({ seq: u.seq, day: u.day }))),
    statement_version: 1, remark: st.remark, client_shown_at: st.shownAt, client_signed_at: st.signedAt } : null;
  if (st.mode === 'later') {
    const r = await api.post(`/api/inst/visits/${st.visitId}/signoff`, { ...signoff, summary: st.summary }, { 'Idempotency-Key': st.key });
    closeHandover(); toast(r.job_status === 'done' ? 'Signed — the job is Done' : 'Signature saved'); go(`#/dept/${instHome()}/inst_jobs?item=${st.jobId}`);
    return;
  }
  const body = { ...st.body, summary: st.summary, display: st.display, ...(signoff ? { signoff, covers: st.covers.map((u) => u.id), no_sign_reason: '', no_sign_note: '' } : { covers: [], no_sign_reason: st.reason, no_sign_note: st.note }) };
  const r = await api.post(`/api/inst/visits/${st.visitId}/report`, body, formKey(st.form));
  keep.del(KEY(st.visitId)); S.instReport = null;
  closeHandover();
  toast(r.message || (signoff ? 'Visit saved — signed by the doctor' : 'Visit saved'));
  go(`#/dept/${instHome()}/inst_jobs?item=${st.jobId}`);
};
// Sign later (the job page's quiet button): the same screen, built from the stored report (the server sends its summary)
UI.instSignLater = (d, v) => {
  if (!v || !v.sign_later) return;
  openHandover({ mode: 'later', summary: v.sign_later.summary, covers: [], kind: v.sign_later.kind, doctors: [v.sign_later.doctor, (d.report_form || {}).project_doctor].filter(Boolean),
    clinic: d.clinic.name, userKeys: (d.report_form || {}).user_keys || [], noSign: [], jobId: d.job.id, visitId: v.id });
};
