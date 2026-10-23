/* Installation 1.6 Task 12: the doctor's sign-off summary (spec 6.8 step 1, 14.6.8). The phone builds the summary the doctor reads on the hand-over
   screen from exactly what the engineer recorded, and that same text is what Roots keeps as the record of what was signed. The server builds it again
   from the report it received and compares: the code between the INST-SUMMARY markers is the very same text in server.js
   (tests/unit/inst-summary.test.mjs compares the two blocks, as the NAME-KEY pattern does). Every text goes through cleanName() (RF2: invisible
   direction marks and doubled spaces never make a mismatch); photo counts come from the report's own lists, so a photo that failed to upload never
   changes it. Also the statements of 4.5 (English and Arabic, versioned) and their "also confirms" line per earlier unsigned visit.
   Outside the block (the page only): handoverDisplay() — the display values the phone used — and summaryView() — the plain lines the doctor reads. */
import { cleanName, nameKey } from './format.js';

// INST-SUMMARY-START
// 4.5 the sign-off statements: a versioned list, newest first; the server accepts any listed version of the right kind (an older cached app never
// loses a doctor's signature). kind: visit (repairs, services, warranty checks, other jobs), site (a check site visit), handover (installations).
export const INST_SIGNOFF_STATEMENTS = Object.freeze([
  { version: 1, kind: 'visit', en: 'I confirm that the work described above was carried out at my clinic today.', ar: 'أؤكد أن العمل الموضح أعلاه قد تم تنفيذه في عيادتي اليوم.' },
  { version: 1, kind: 'site', en: 'I confirm that the checks described above were carried out at this site today.', ar: 'أؤكد أن الفحوصات الموضحة أعلاه قد تمت في هذا الموقع اليوم.' },
  { version: 1, kind: 'handover', en: 'I confirm that the devices listed above as installed were installed and handed over to my clinic today.',
    ar: 'أؤكد أن الأجهزة المذكورة أعلاه على أنها مركبة قد تم تركيبها وتسليمها لعيادتي اليوم.' },
]);
const signoffDmy = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day ?? '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
// statementText(kind, version, covers [{seq, day}]): the English line, the Arabic line, then one pair of lines per earlier visit it also confirms;
// '' for a version or kind that is not listed
export const statementText = (kind, version, covers = []) => {
  const s = INST_SIGNOFF_STATEMENTS.find((x) => x.kind === kind && x.version === Number(version));
  if (!s) return '';
  return s.en + '\n' + s.ar + (Array.isArray(covers) ? covers : []).map((c) => `\nThis also confirms visit ${c.seq} of ${signoffDmy(c.day)} shown above.\nويشمل هذا التأكيد أيضاً الزيارة ${c.seq} بتاريخ ${signoffDmy(c.day)} الموضحة أعلاه.`).join('');
};
// why a device was not installed, in words (the server's NOT_INSTALLED list; fix round 1 M-1b: the doctor never reads a raw key)
const SIGNOFF_NOT_INSTALLED = Object.freeze({ not_delivered: 'Not delivered', site_not_ready: 'Site not ready', doctor_asked: 'The doctor asked to wait', other: 'Other' });
// canonical JSON: keys sorted at every level, no whitespace
const signoffCanon = (v) => (Array.isArray(v) ? `[${v.map(signoffCanon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${signoffCanon(v[k])}`).join(',')}}` : JSON.stringify(v === undefined ? null : v));
// signoffSummary(report, display) -> the canonical JSON of 14.6.8: {v, job, visit, clinic, day, engineers, devices:[{ref, label, serial, result, note}],
// parts:[{part, qty, unit, in_plan}], asks:[{ref, text, result, note}], checks:[{ref, need, result, note, location}], outcome,
// next_service:[{ref, date}], photos:{before, after, gallery}}. ref: the D-number or the job-line id; the phone's client_key for what was added on site.
export const signoffSummary = (report, display) => {
  const r = report && typeof report === 'object' ? report : {}, d = display && typeof display === 'object' ? display : {};
  const t = (s) => cleanName(s === undefined || s === null ? '' : String(s)), list = (x) => (Array.isArray(x) ? x.filter((o) => o !== null && o !== undefined) : []);
  const devs = d.devices && typeof d.devices === 'object' ? d.devices : {}, askText = d.asks && typeof d.asks === 'object' ? d.asks : {};
  const refOf = (id) => t((devs[id] || {}).ref) || `D-${id}`;
  const devices = [], next = [];
  for (const x of list(r.devices)) {
    if (typeof x !== 'object') continue;
    const k = String(x.device_id), dd = devs[k] || {}, inst = x.install && typeof x.install === 'object' ? x.install : null, ref = refOf(k);
    const note = x.result === 'not_installed' ? [SIGNOFF_NOT_INSTALLED[x.not_installed_reason] || '', x.not_installed_note || ''].filter(Boolean).join(' — ') : x.work_note;
    devices.push({ ref, label: t(dd.label), serial: t(inst && inst.serial ? inst.serial : dd.serial), result: t(x.result), note: t(note) });
    if (x.next_service_date) next.push({ ref, date: t(x.next_service_date) });
  }
  for (const x of list(r.new_devices)) {
    if (typeof x !== 'object') continue;
    const ref = t(x.client_key);
    devices.push({ ref, label: t(`${x.brand || ''} ${x.model || ''}`), serial: t(x.serial), result: t(x.result), note: t(x.work_note) });
    if (x.next_service_date) next.push({ ref, date: t(x.next_service_date) });
  }
  const parts = list(r.parts).filter((p) => typeof p === 'object').map((p) => {
    const n = Number(p.qty === undefined || p.qty === null || p.qty === '' ? 1 : p.qty);
    return { part: t(p.part), qty: Number.isFinite(n) ? n : 0, unit: t(p.unit) || 'piece', in_plan: p.job_line_id !== undefined && p.job_line_id !== null && p.job_line_id !== '' };
  });
  const asks = [...list(r.asks).filter((a) => typeof a === 'object').map((a) => ({ ref: String(a.line_id), text: t(askText[a.line_id]), result: t(a.result), note: t(a.note) })),
    ...list(r.new_asks).filter((a) => typeof a === 'object').map((a, i) => ({ ref: t(a.client_key) || `new-${i + 1}`, text: t(a.text), result: t(a.result), note: t(a.note) }))];
  const checks = list(r.checks).filter((x) => typeof x === 'object').map((x) => ({ ref: x.device_id ? refOf(String(x.device_id)) : '', need: t(x.need), result: t(x.result), note: t(x.note), location: t(x.location) }));
  const outcome = t(r.outcome) || (checks.length ? (checks.some((x) => x.result === 'needs_fix') ? 'points_to_fix' : 'checked_ok') : '');
  const ids = [...list(r.before), ...list(r.after)].map(String), gallery = list(d.gallery).map(String).filter((id) => ids.includes(id)).length;
  return signoffCanon({ v: 1, job: t(d.job), visit: Number(d.visit) || 0, clinic: t(d.clinic), day: t(d.day), engineers: list(d.engineers).map(t), devices, parts, asks, checks, outcome,
    next_service: next, photos: { before: list(r.before).length, after: list(r.after).length, gallery } });
};
// the soft "is this the doctor on file?" key (5.7, 14.6.8 step 5): nameKey without punctuation and without a title (Dr, Doctor, Prof, د., دكتور…)
const DOC_TITLES = new Set(['dr', 'doctor', 'prof', 'professor', 'د', 'دكتور', 'دكتوره', 'الدكتور', 'الدكتوره', 'ا', 'ا.د']);
export const docKey = (s) => nameKey(s).replace(/[.,'"()\-–—_/]/g, ' ').split(' ').filter((w) => w && !DOC_TITLES.has(w)).join(' ');
// INST-SUMMARY-END

// The display values the hand-over screen used (14.6.8 "What the phone sends"): the job page (GET /api/inst/jobs/:id), the visit (its seq and
// booked people) and the visit's day. gallery: the ids of the report's photos picked from the phone's gallery.
export function handoverDisplay(page, visit, day, gallery = []) {
  const f = page.report_form || {};
  return { job: page.job.no, visit: visit.seq, clinic: page.clinic.name, day, engineers: (visit.people || []).map((p) => p.name),
    devices: Object.fromEntries((f.devices || []).map((dv) => [String(dv.id), { ref: dv.no, label: dv.label, serial: dv.serial || '' }])),
    asks: Object.fromEntries((f.asks || []).map((a) => [String(a.id), a.text])), gallery };
}

// What the doctor reads (5.7), in plain words, from a stored or freshly built summary: null when it cannot be read.
const RESULT_WORD = { working: 'Working', checked_ok: 'Checked OK', fixed: 'Fixed', temporary: 'Temporary fix', not_fixed: 'Not fixed', removed: 'Removed',
  installed: 'Installed', not_installed: 'Not installed', ok: 'OK', needs_fix: 'Needs fixing', not_applicable: 'Not applicable',
  done: 'Done', partly: 'Partly', not_done: 'Not done', later: 'Later' };
const OUTCOME_WORD = { fixed: 'Fixed — job done', temporary: 'Temporary fix', waiting_parts: 'Waiting for parts', to_agent: 'Handed to the agent', not_fixed: 'Not fixed',
  more_work: 'Needs more work', installed: 'Installed — job done', checked_ok: 'Checked — all OK', points_to_fix: 'Points to fix' };
const NEED_WORD = { power: 'Power and phase', circuit: 'Dedicated circuit', earthing: 'Earthing', water: 'Water', drain: 'Drain', air: 'Compressed air', suction: 'Suction',
  data: 'Data point', floor_box: 'Floor box position', wall_fixing: 'Wall fixing', shielding: 'X-ray shielding', ventilation: 'Ventilation', other: 'Other' };
const word = (k) => RESULT_WORD[k] || k;
const dmy = (day) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
export function summaryView(summary) {
  let s; try { s = typeof summary === 'string' ? JSON.parse(summary) : summary; } catch { return null; }
  if (!s || typeof s !== 'object' || !Array.isArray(s.devices)) return null;
  const ok = s.checks.filter((c) => c.result === 'ok').length, fix = s.checks.filter((c) => c.result === 'needs_fix');
  const g = s.photos.gallery;
  return {
    head: `${s.clinic} · ${dmy(s.day)} · ${s.engineers.join(', ')}`, job: `${s.job} · visit ${s.visit}`,
    devices: s.devices.map((x) => `${x.label || x.ref}${x.serial ? ` (serial ${x.serial})` : ''}: ${word(x.result)}${x.note ? ` — ${x.note}` : ''}`),
    checks: s.checks.length ? [`${ok} point${ok === 1 ? '' : 's'} OK, ${fix.length} to fix`, ...fix.map((c) => `To fix: ${NEED_WORD[c.need] || c.need}${c.ref ? ` (${c.ref})` : ''}${c.note ? ` — ${c.note}` : ''}${c.location ? ` · ${c.location}` : ''}`)] : [],
    parts: s.parts.map((p) => `${p.part} × ${p.qty} ${p.unit}`),
    asks: s.asks.map((a) => `“${a.text}”: ${word(a.result)}${a.note ? ` — ${a.note}` : ''}`),
    outcome: OUTCOME_WORD[s.outcome] || s.outcome,
    next: s.next_service.map((n) => `${(s.devices.find((x) => x.ref === n.ref) || {}).label || n.ref}: ${dmy(n.date)}`),
    photos: `${s.photos.before} before, ${s.photos.after} after${g ? `; ${g} from the phone's gallery` : ''}`,
  };
}
