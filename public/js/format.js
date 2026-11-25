/* DentFlow: pure helpers (text, dates, money, labels). No DOM here, so every one of them can be tested in Node. */

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeHref = (u) => (/^(#|\/(?!\/))/.test(String(u || '')) ? esc(u) : '#'); // in-app links only (no javascript:, no other sites)
// A project's name on a request, problem or paper row: a link to its page, or just the name when the server says this person cannot open it
// (another department's project, `project_visible: false`). No link means no dead end (spec 7.1).
export const projectLink = (name, id, tab, visible) => (visible === false ? `<span dir="auto">${esc(name)}</span>` : `<a href="#/project/${id}/${tab}" dir="auto">${esc(name)}</a>`);
// The app's name (spec C12: it was DentFlow; the company is MK Roots). The browser tab reads "Roots · <company name>", with "TEST · "
// in front on a test copy, and just "Roots" when the company name is empty or is Roots itself (never "MK Roots · Roots").
export const APP_NAME = 'Roots';
export const appTitle = (company, test = false) => {
  const c = String(company ?? '').trim();
  return (test ? 'TEST · ' : '') + (c && c.toLowerCase() !== APP_NAME.toLowerCase() ? `${APP_NAME} · ${c}` : APP_NAME);
};
export const sigSrc = (s) => (/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/.test(String(s || '')) ? esc(s) : ''); // signatures are image data URLs (drawn PNGs; SVG in demo data); anything else is dropped
// C1 typed signatures (Task A6). nameKey(s) -> the form of a name that is compared with the account name: curly and other apostrophes and quotes
// read as ', hyphen and dash variants as -, compatibility forms unfolded (NFKC: fullwidth letters, Arabic presentation forms and ligatures),
// lower case, Latin accents and invisible direction marks dropped, Arabic diacritics and tatweel dropped, أ إ آ ٱ read as ا,
// ى and Persian ی as ي, Persian ک as ك, ة as ه, spaces collapsed and trimmed. server.js holds the very same code between the
// same markers (tests/unit/typed-signature.test.mjs compares them), so the page and the server agree.
// NAME-KEY-START
export const nameKey = (s) => String(s ?? '').replace(/[\u2018-\u201f\u2032\u2033\u02bc`\u00b4"]/g, "'").replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g, '-')
  .normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFKC')
  .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e8\u06ea-\u06ed\u0640]/g, '')
  .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627').replace(/[\u0649\u06cc]/g, '\u064a').replace(/\u06a9/g, '\u0643').replace(/\u0629/g, '\u0647')
  .replace(/\s+/g, ' ').trim();
// cleanName(s) -> the typed name as it is stored and drawn (A10, A6 review N1): invisible direction and zero-width marks removed, compatibility
// letters unfolded (NFKC: fullwidth, presentation forms), spaces collapsed and trimmed. Case, accents and Arabic diacritics stay as typed.
export const cleanName = (s) => String(s ?? '').replace(/[​-‏‪-‮⁠-⁤⁦-⁩﻿]/g, '').normalize('NFKC').replace(/\s+/g, ' ').trim();
// NAME-KEY-END
// signedBy(typed, account) -> 'Signed by <bdi>name</bdi>' printed under every signature image (C1 fix round 1, I1): the name the server stored
// with the signature (the typed one), or the account name for a drawn 1.1 or demo signature. Text from the server, never read from the image.
export const signedBy = (typed, account) => { const n = typed || account; return n ? `Signed by <bdi>${esc(n)}</bdi>` : ''; };
// hasArabic(s) -> true when the text has Arabic letters (the typed signature then uses the Arabic handwriting font)
export const hasArabic = (s) => /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(String(s ?? ''));
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// clockText(d) -> { date: 'Tuesday, 6 October 2026', time: '09:05:07 PM' } in the device's local time: the sign-in footer clock (spec 6.2).
// Built by hand (not toLocale…) so every browser shows exactly the same text: 12-hour, two digits each, AM/PM.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const clockText = (d) => { const two = (n) => String(n).padStart(2, '0'), h = d.getHours();
  return { date: `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`, time: `${two(((h + 11) % 12) + 1)}:${two(d.getMinutes())}:${two(d.getSeconds())} ${h < 12 ? 'AM' : 'PM'}` }; };
// fmtTime(dateOrIso) -> '09:05 PM': the same hand-built 12-hour text as the clock (no toLocale…), Western digits in every browser language.
export const fmtTime = (v) => { const t = clockText(v instanceof Date ? v : new Date(v)).time; return t.slice(0, 5) + t.slice(8); };
// fmtDate(iso) -> '6 Oct 2026'; fmtDayTime(iso) -> '6 Oct 09:05 PM' (Login activity "When"). Built by hand like the clock (not toLocale…), so an
// Arabic phone shows Western digits and English month names too (final review I1). A 'YYYY-MM-DD' date is that local day; '' for nothing or not a date.
const toDate = (iso) => { if (!iso) return null; const s = String(iso), d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T00:00:00' : s); return isNaN(d) ? null : d; };
const dayMonth = (d) => `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
export const fmtDate = (iso) => { const d = toDate(iso); return d ? `${dayMonth(d)} ${d.getFullYear()}` : ''; };
export const fmtDayTime = (iso) => { const d = toDate(iso); return d ? `${dayMonth(d)} ${fmtTime(d)}` : ''; };
// countdown(days, warnWithin) -> the days from today to a date, as inline text: red "3 days ago" once it has passed, amber "today" and
// "in 4 days" up to the warning window, plain "in 40 days" after it, '' when there is no day. The devices board counts a warranty and a
// service with it; Sales counts a lead's follow-up.
export const countdown = (days, warnWithin = 0) => {
  const n = days == null ? null : Math.round(Number(days));
  if (n === null || !Number.isFinite(n)) return '';
  const word = (k) => `${k} day${k === 1 ? '' : 's'}`;
  return n < 0 ? `<span class="red">${word(Math.abs(n))} ago</span>` : n === 0 ? '<span class="waiting">today</span>'
    : n <= warnWithin ? `<span class="waiting">in ${word(n)}</span>` : `in ${word(n)}`;
};
// Accounting dates: DD/MM/YYYY with Western digits, isolated so the slashes keep their order inside Arabic text (U10). accDate(iso) -> html string; ''/null/not a date -> ''.
export const accDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? '')); return m ? `<bdi dir="ltr">${m[3]}/${m[2]}/${m[1]}</bdi>` : ''; };
// stripBidi(s) -> s without the left-to-right and right-to-left marks (U+200E, U+200F). Arabic day/month dates carry an RLM that scrambles 22/7 inside the left-to-right axis (U6).
export const stripBidi = (s) => String(s ?? '').replace(/[\u200E\u200F]/g, '');
// Accounting messages from the server are "<Arabic> — <English>". pickLang(msg, ar) -> the part for the screen: split on the FIRST " — " that has Arabic letters on its left
// (the English part, or a name inside it, may contain more separators). A message with no such separator is returned whole.
export const pickLang = (msg, ar) => { const s = String(msg ?? ''); for (let i = s.indexOf(' — '); i !== -1; i = s.indexOf(' — ', i + 3)) { if (/[؀-ۿ]/.test(s.slice(0, i))) return ar ? s.slice(0, i) : s.slice(i + 3); } return s; };
export const ago = (iso) => { const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 7 * 86400) return Math.floor(s / 86400) + ' d ago'; return fmtDate(iso); };
// C8 "Seen by" (Task A5): the one line under a request, problem, submission or paper/document, reused by Task A8's Papers. The server sends
// item.seen_by ([{ name, at }], newest first, without the viewer) only to the people allowed to see it; anyone else, or nobody yet, gets ''.
// "Seen by Nour, Karim · 2 h ago" (the newest open). With two or more names a disclosure button (data-act="seen-more", requests.js) shows
// everyone with their own time, "Nour · 2 h ago" (fix round M4: no time is reachable only by hovering): "+3 more" when names are left out,
// "Show times" when all are already named. key ('type:id') names the line, so an open list stays open when the page is redrawn (fix round
// M3); open: draw it open. Each name is in its own <bdi> (Arabic and Latin names mix in one line); its date and time are also its title.
export const seenLine = (item, key = '', open = false, shown = 2) => {
  const l = item && Array.isArray(item.seen_by) ? item.seen_by : []; if (!l.length) return '';
  const name = (v) => `<bdi title="${esc(fmtDayTime(v.at))}">${esc(v.name)}</bdi>`, rest = l.length - shown;
  const sum = `${l.slice(0, shown).map(name).join(', ')} · ${ago(l[0].at)}`, attr = key ? ` data-seen="${esc(key)}"` : '';
  if (l.length < 2) return `<div class="small muted mt-4 seen-line"${attr}>Seen by ${sum}</div>`;
  const label = rest > 0 ? `+${rest} more` : 'Show times';
  return `<div class="small muted mt-4 seen-line"${attr}>Seen by <span class="seen-sum"${open ? ' hidden' : ''}>${sum}</span> <button type="button" class="seen-more" data-act="seen-more" data-label="${label}" aria-expanded="${open}">${open ? (rest > 0 ? 'Show fewer' : 'Hide times') : label}</button>`
    + `<ul class="seen-list"${open ? '' : ' hidden'}>${l.map((v) => `<li>${name(v)} · ${ago(v.at)}</li>`).join('')}</ul></div>`;
};
export const fmtSize = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
export const ext = (name) => ((name || '').split('.').pop() || 'file').slice(0, 4).toUpperCase();
export const fmtMoney = (n) => (Number(n) || 0).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const PHASES = [['brief', 'Brief'], ['in_progress', 'In progress'], ['review', 'Review'], ['delivered', 'Delivered']];
export const phaseLabel = (p) => (PHASES.find((x) => x[0] === p) || [])[1] || p;
// icon(name, {dir}) -> one Lucide outline icon from /icons.svg. dir: a directional icon (back, next, open) that mirrors on right-to-left screens.
export const icon = (name, { dir = false } = {}) => `<svg class="i${dir ? ' dir' : ''}" aria-hidden="true"><use href="/icons.svg#i-${name}"/></svg>`;
export const URGENCY = ['', 'Low', 'Moderate', 'High', 'Urgent', 'Critical'];
// the meter plus the level as a word ("High"), so the level is not told by bar height and colour alone (spec 7.3)
export const urgencyMeter = (u) => `<span class="urgency" data-u="${u}" title="${URGENCY[u] || ''}"><i></i><i></i><i></i><i></i><i></i></span><span class="urgency-word">${URGENCY[u] || ''}</span>`;
// A labelled progress bar (spec 7.3: progress bars have labels). pct is clamped to 0-100; the label says what it measures. cls: extra classes ("mb-4").
export const progressBar = (pct, label, cls = '') => { const n = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  return `<div class="progress${cls ? ' ' + cls : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${n}" aria-label="${esc(label)}"><i style="width:${n}%"></i></div>`; };
export const ROLE = { admin: 'Coordinator', ceo: 'CEO', lead: 'Department lead', member: 'Member' };
export const STATUS = { open: 'Open', accepted: 'Accepted', done: 'Done', declined: 'Declined', resolved: 'Resolved', submitted: 'Awaiting verification', verified: 'Verified', returned: 'Returned' };
export const ACTION = {
  login: 'signed in', project_created: 'created project', project_edited: 'edited project', project_archived: 'archived project', project_restored: 'restored project',
  phase_changed: 'changed phase', project_signed: 'signed onto project', project_unsigned: 'removed signature from', submission_added: 'submitted', submission_verified: 'verified',
  submission_returned: 'returned', submission_deleted: 'removed submission', level_added: 'added level', progress_updated: 'updated progress', timeline_changed: 'changed timeline',
  level_deleted: 'removed level', stages_set_up: 'set up stages', hook_failed: 'automatic step failed', paper_uploaded: 'uploaded paper', document_uploaded: 'uploaded document', document_viewed: 'opened file', document_downloaded: 'downloaded file',
  file_deleted: 'deleted file', request_sent: 'sent request', request_accepted: 'accepted request', request_done: 'completed request', request_declined: 'declined request', request_open: 'reopened request',
  problem_reported: 'reported problem', problem_resolved: 'resolved problem', problem_reopened: 'reopened problem', user_created: 'added person', user_updated: 'updated person', login_emailed: 'emailed a new password', login_reset: 'made a new password',
  task_defined: 'added checklist item', task_removed: 'removed checklist item', log_added: 'logged', log_edited: 'edited a call or visit', media_uploaded: 'uploaded media', media_viewed: 'opened media', media_downloaded: 'downloaded media', media_deleted: 'deleted media', shot_added: 'requested a shot', shot_approved: 'approved a shot', shot_reshoot: 'asked for a reshoot', permission_set: 'set publishing permission', device_added: 'added a device', episode_added: 'added an episode', entry_drafted: 'drafted journal entry', entry_posted: 'posted journal entry', entry_voided: 'voided journal entry', account_added: 'added account', department_updated: 'changed department', department_removed: 'removed department', settings_changed: 'changed settings', inst_settings: 'changed Installation settings', inst_email_restored: 'switched Service & warranty emails back on', inst_tools_restored: 'switched the Installation tools back on', inst_tools_left_off: 'left the Installation tools switched off',
  inst_clinic_forced: 'added a clinic that looked like another one', inst_clinic_merged: 'merged two clinics', inst_clinic_voided: 'voided a clinic', inst_device_voided: 'voided a device',
  inst_device_merged: 'merged two devices', inst_warranty_voided: 'voided a warranty', inst_categories: 'changed the device categories',
  inst_project_link: 'changed a project\'s clinic or site visits', inst_photo_removed: 'removed an Installation photo',
};
// Login activity: what each logins.event means (spec 17.6 names the My account one). The cell's first letter is capitalised by CSS only.
export const LOGIN_EVENT = { login: 'Signed in', logout: 'Signed out', failed: 'Wrong password', pw_change_failed: 'wrong current password (My account)', signed_out_by_admin: 'Signed out by coordinator', blocked_email: 'Refused: not a company email' };
export const WRONG_PASSWORD_EVENTS = ['failed', 'pw_change_failed', 'blocked_email']; // what "Wrong passwords and refused only" keeps (C5: a refused company-email sign-in is the other row the coordinator acts on)
// One meaning of "verified" everywhere (U4). With checklist items: "N of M checklist items verified · K waiting for verification · X extra verified" (zero parts hidden).
// Without them: "N verified submissions" (or "1 verified submission"), plus the waiting part.
export function progressLine({ templates = 0, verifiedTemplates = 0, waiting = 0, extraVerified = 0, verifiedSubmissions = 0 } = {}) {
  const wait = waiting > 0 ? ` · ${waiting} waiting for verification` : '';
  if (templates > 0) return `${verifiedTemplates} of ${templates} checklist items verified${wait}${extraVerified > 0 ? ` · ${extraVerified} extra verified` : ''}`;
  return `${verifiedSubmissions} verified submission${verifiedSubmissions === 1 ? '' : 's'}${wait}`;
}
