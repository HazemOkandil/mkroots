/* Installation 1.6 Task 11: the visit report on the engineer's phone (spec 5.6, 6.7, 14.6.7). One scrolling screen with a sticky bottom bar that
   holds the one gold button (Save visit) and names the first missing item; the bar never covers a field or the title (the page keeps room for it
   and fields scroll clear of it). What the screen shows depends on the job:
     work     (repairs, services, warranty checks, other jobs)  each device: result, what was done, counter, next service date, checked on site,
                                                                 left switched off
     install  (installation jobs, install site visits)           each device Installed (nameplate photo, serial, firmware, power, earthing, water,
                                                                 next service) or Not installed (why); the site points are optional
     check    (check site visits)                                the checklist only: no device results, no service dates
   Then the parts used ("In the plan" from a quick-pick, or "Not in the plan" with why), a result for every request of the doctor, the tests,
   after photos, the outcome, and (until Task 12 brings the hand-over screen) why the doctor could not sign. Progress is kept on this phone after
   every change (localStorage, per visit; Task 17 moves it to the outbox); photos are sent when the visit is saved. The report goes as ONE item
   with an item key, so a double tap or a retry is one report.
     #/dept/<inst>/inst_jobs?item=<job>&visit=<visit>   gold: Save visit */
import { UI, ACT, FORM, S, api, toast, go } from './core.js';
import { esc, fmtDate, icon } from './format.js';
import { instPage, instHome } from './installation.js';
import { photoField, sendPhotos, formKey } from './photo.js';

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
const newAskRow = (f, i) => `<div class="item inst-rask" data-new-ask="${i}"><div class="row between wrap"><label class="field inst-row-main"><span>The doctor also asked for (added on site)</span>
    <textarea class="textarea" name="nat_${i}" maxlength="500" dir="auto"></textarea></label><button class="btn sm quiet" type="button" data-act="inst-r-drop" aria-label="Remove this request">${icon('x')}</button></div>
  ${radios(`nar_${i}`, f.ask_results, '')}<label class="field"><span>Note</span><input class="input" name="nan_${i}" maxlength="500" dir="auto"></label></div>`;

// ---- the screen
async function reportView(dep, jobId, visitId) {
  const d = await api.get(`/api/inst/jobs/${jobId}`); S.instJob = d;
  const v = (d.visits || []).find((x) => x.id === visitId), f = d.report_form, j = d.job;
  const back = `<a class="btn quiet sm mb-12" href="#/dept/${instHome()}/inst_jobs?item=${jobId}">${icon('arrow-left', { dir: true })} ${esc(j.no)}</a>`;
  if (!v || !v.can.report) return instPage(dep, 'inst_jobs', back + `<div class="panel panel-body"><p>This visit cannot take a report now${v ? `: ${esc(v.status_word)}` : ''}.</p></div>`);
  S.instReport = { f, v, jobId, parts: 0, asks: 0, points: f.checklist.length };
  const startBefore = v.photos.filter((p) => p.step === 'before' && !p.removed).length;
  let n = 0;
  const s = [];
  s.push(sec(++n, 'Before photos', `${startBefore ? `<p class="small">${startBefore} before photo${startBefore === 1 ? '' : 's'} from the start of the visit.</p>` : ''}
    <div data-photos="before">${photoField('before', { max: 8, label: 'Before photos', hint: 'Don\'t photograph patients or patient screens.' })}</div>
    <label class="field"><span>No before photo? Say why</span><input class="input" name="no_before_reason" maxlength="300" dir="auto" placeholder="Device already opened by someone else" value="${esc(v.no_before_reason || '')}"></label>`));
  if (f.mode === 'work') s.push(sec(++n, 'Each device', f.devices.length ? `<div class="list">${f.devices.map((dv) => workDevice(f, dv)).join('')}</div>` : '<p class="small muted">No device on this job.</p>'));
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
  s.push(sec(++n, 'The doctor\'s sign-off', `<p class="small">The hand-over screen for the doctor's signature comes with the next update. Until then, say why the doctor could not sign; the visit is saved with "Sign-off missing" and the coordinator is told.</p>
    <label class="field"><span>Why?</span><select class="select" name="no_sign_reason">${opts(f.no_sign, '', 'Choose…')}</select></label>
    <label class="field"><span>Note (needed for Other)</span><input class="input" name="no_sign_note" maxlength="500" dir="auto"></label>`));
  const head = `<div class="panel panel-body inst-report-head"><h2 class="inst-title" data-report-title>Visit report · ${esc(j.no)} · visit ${esc(String(v.seq))}</h2>
    <div class="inst-name" dir="auto">${esc(d.clinic.name)}</div><div class="small muted">${esc(v.when)} · ${esc(f.mode_word)}${v.status === 'on_site' ? ' · on site' : ''}</div></div>`;
  const body = back + `<form class="inst-report" data-form="inst-report" data-job="${jobId}" data-visit="${visitId}" data-clinic="${d.clinic.id}" data-mode="${esc(f.mode)}" autocomplete="off" novalidate>
    ${head}${s.join('')}
    <div class="inst-report-bar" role="region" aria-label="Save the visit"><div class="form-error" role="alert"></div><button class="btn primary" type="submit">Save visit</button></div></form>`;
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
    asks: [...form.querySelectorAll('[data-new-ask]')].map((r) => Number(r.dataset.newAsk)), points: [...form.querySelectorAll('[data-point][data-free]')].map((r) => Number(r.dataset.point)) };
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
ACT['inst-r-drop'] = (el) => { const form = formOf(el); el.closest('[data-part], [data-new-ask], [data-point]')?.remove(); if (form) saveSoon(form); };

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
  const ns = val(form, 'no_sign_reason');
  if (!ns) return "Get the doctor's sign-off, or say why the doctor could not sign.";
  if (ns === 'other' && !val(form, 'no_sign_note')) return 'Say why the doctor could not sign.';
  return '';
}

// ---- Save visit: the photos go first (each kept once sent), then the report as one item with its item key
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
  const body = { before, no_before_reason: val(form, 'no_before_reason'), after, devices: mode === 'check' ? [] : devices, checks, asks, new_asks: newAsks, parts,
    tests: [...form.querySelectorAll('[name=test]:checked')].map((x) => x.value), work_done: val(form, 'work_done'), findings: val(form, 'findings'),
    outcome: mode === 'check' ? undefined : picked(form, 'outcome'), next_steps: val(form, 'next_steps'), agent_ticket: val(form, 'agent_ticket'),
    client_visit_day: localDay(), client_reported_at: new Date().toISOString(), no_sign_reason: val(form, 'no_sign_reason'), no_sign_note: val(form, 'no_sign_note'), summary: '' };
  const r = await api.post(`/api/inst/visits/${form.dataset.visit}/report`, body, formKey(form));
  keep.del(KEY(form.dataset.visit)); S.instReport = null;
  toast(r.message || 'Visit saved');
  go(`#/dept/${instHome()}/inst_jobs?item=${form.dataset.job}`);
};
// A refusal from the server (the same rules, checked again there) is shown in the bar too: the form's one .form-error.
