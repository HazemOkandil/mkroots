'use strict';
/* DentFlow front-end — plain JavaScript, no build step. */

// ---------------------------------------------------------------- utilities
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeHref = (u) => (/^(#|\/(?!\/))/.test(String(u || '')) ? esc(u) : '#'); // in-app links only (no javascript:, no other sites)
const cssUrl = (u) => esc(String(u || '').replace(/["'()\\\s<>]/g, encodeURIComponent)); // safe inside style="…url('…')"
const sigSrc = (s) => (/^data:image\/(png|jpeg|webp|svg\+xml)[;,]/.test(String(s || '')) ? esc(s) : ''); // signatures are image data URLs (drawn PNGs; SVG in demo data); anything else is dropped
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
// Accounting dates: DD/MM/YYYY with Western digits, isolated so the slashes keep their order inside Arabic text (U10). accDate(iso) -> html string; ''/null/not a date -> ''.
const accDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? '')); return m ? `<bdi dir="ltr">${m[3]}/${m[2]}/${m[1]}</bdi>` : ''; };
// Accounting messages from the server are "<Arabic> — <English>". pickLang(msg, ar) -> the part for the screen: split on the FIRST " — " that has Arabic letters on its left
// (the English part, or a name inside it, may contain more separators). A message with no such separator is returned whole.
const pickLang = (msg, ar) => { const s = String(msg ?? ''); for (let i = s.indexOf(' — '); i !== -1; i = s.indexOf(' — ', i + 3)) { if (/[؀-ۿ]/.test(s.slice(0, i))) return ar ? s.slice(0, i) : s.slice(i + 3); } return s; };
// True when the screen in front of the person is an Arabic accounting screen (journal, accounts, reports, the Finance page in Arabic, the project Finance tab, or an accounting dialog).
const onAccountingScreen = () => parseHash()[0] === 'finance' || !!document.querySelector('.ar, .fin[dir="rtl"]');
const ago = (iso) => { const s = (Date.now() - new Date(iso)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago'; if (s < 7 * 86400) return Math.floor(s / 86400) + ' d ago'; return fmtDate(iso); };
const fmtSize = (n) => (n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
const ext = (name) => ((name || '').split('.').pop() || 'file').slice(0, 4).toUpperCase();
const PHASES = [['brief', 'Brief'], ['in_progress', 'In progress'], ['review', 'Review'], ['delivered', 'Delivered']];
const phaseLabel = (p) => (PHASES.find((x) => x[0] === p) || [])[1] || p;
const URGENCY = ['', 'Low', 'Moderate', 'High', 'Urgent', 'Critical'];
const ROLE = { admin: 'Coordinator', ceo: 'CEO', lead: 'Department lead', member: 'Member' };
const STATUS = { open: 'Open', accepted: 'Accepted', done: 'Done', declined: 'Declined', resolved: 'Resolved', submitted: 'Awaiting verification', verified: 'Verified', returned: 'Returned' };
const ACTION = {
  login: 'signed in', project_created: 'created project', project_edited: 'edited project', project_archived: 'archived project', project_restored: 'restored project',
  phase_changed: 'changed phase', project_signed: 'signed onto project', project_unsigned: 'removed signature from', submission_added: 'submitted', submission_verified: 'verified',
  submission_returned: 'returned', submission_deleted: 'removed submission', level_added: 'added level', progress_updated: 'updated progress', timeline_changed: 'changed timeline',
  level_deleted: 'removed level', paper_uploaded: 'uploaded paper', document_uploaded: 'uploaded document', document_viewed: 'opened file', document_downloaded: 'downloaded file',
  file_deleted: 'deleted file', request_sent: 'sent request', request_accepted: 'accepted request', request_done: 'completed request', request_declined: 'declined request', request_open: 'reopened request',
  problem_reported: 'reported problem', problem_resolved: 'resolved problem', problem_reopened: 'reopened problem', user_created: 'added person', user_updated: 'updated person', login_emailed: 'emailed a new password', login_reset: 'made a new password',
  task_defined: 'defined submission task', task_removed: 'removed submission task', log_added: 'logged', media_uploaded: 'uploaded media', media_viewed: 'opened media', media_downloaded: 'downloaded media', media_deleted: 'deleted media', shot_added: 'requested a shot', shot_approved: 'approved a shot', shot_reshoot: 'asked for a reshoot', permission_set: 'set publishing permission', device_added: 'added a device', episode_added: 'added an episode', entry_drafted: 'drafted journal entry', entry_posted: 'posted journal entry', entry_voided: 'voided journal entry', account_added: 'added account', department_updated: 'changed department', department_removed: 'removed department', settings_changed: 'changed settings',
};
const urgencyMeter = (u) => `<span class="urgency" data-u="${u}" title="${URGENCY[u]}"><i></i><i></i><i></i><i></i><i></i></span>`;
const urgencyPicker = (v = 2) => `<div class="urgency-pick" data-pick="urgency">${[1, 2, 3, 4, 5].map((u) => `<button type="button" data-u="${u}" class="${u === v ? 'on' : ''}">${URGENCY[u]}</button>`).join('')}</div><input type="hidden" name="urgency" value="${v}">`;
const sigPad = () => `<div class="sigpad"><canvas></canvas><div class="placeholder">Draw your signature here</div><button type="button" class="btn sm ghost clear">Clear</button></div>`;
const dropzone = (label = 'Drop a file here or click to choose', required = false) => `<label class="dropzone"><input type="file" name="file" ${required ? 'required' : ''}><span class="txt">${label}</span></label>`;
const TOOTH = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 10 C 12 10, 8 18, 9 27 C 10 36, 16 40, 17 50 C 17.5 56, 22 58, 24 52 L 27 40 C 28 36, 36 36, 37 40 L 40 52 C 42 58, 46.5 56, 47 50 C 48 40, 54 36, 55 27 C 56 18, 52 10, 44 10 C 38 10, 36 13, 32 13 C 28 13, 26 10, 20 10 Z"/></svg>`;
const ROOTS_ART = `<svg class="roots" viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path d="M420 -20 C 380 120, 520 200, 470 330 S 300 480, 360 620 S 560 760, 520 940"/>
  <path d="M470 330 C 560 380, 640 360, 700 470 S 640 640, 720 760"/>
  <path d="M360 620 C 280 640, 220 700, 190 800 S 120 900, 60 940"/>
  <path d="M420 -20 C 300 80, 200 180, 160 320 S 240 520, 120 640"/>
</svg>`;
const empty = (title, sub) => `<div class="empty">${TOOTH}<div class="serif">${title}</div>${sub ? `<div>${sub}</div>` : ''}</div>`;
const deptOptions = (selected, includeAll) => (includeAll ? `<option value="all" ${selected === 'all' ? 'selected' : ''}>All departments</option>` : '') + S.allDepts.map((d) => `<option value="${d.id}" ${String(selected) === String(d.id) ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
const deptOf = (id) => S.allDepts.find((d) => d.id === id) || { name: 'Unknown', color: '#888' };

// ---------------------------------------------------------------- api
const api = {
  async req(method, url, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(url, opt);
    let data = null; try { data = await r.json(); } catch { /* not json */ }
    if (r.status === 401 && !url.endsWith('/login')) { S.me = null; render(); throw new Error('Please sign in.'); }
    if (!r.ok) { const e = new Error(data && data.error ? pickLang(data.error, !S.accEn && onAccountingScreen()) : 'Something went wrong.'); e.status = r.status; throw e; }
    return data;
  },
  get: (u) => api.req('GET', u), post: (u, b) => api.req('POST', u, b ?? {}), patch: (u, b) => api.req('PATCH', u, b), del: (u) => api.req('DELETE', u),
  // every upload goes through XHR so the person sees a progress bar (files can be 200 MB)
  async upload(file, params, url = '/api/upload?' + new URLSearchParams(params)) {
    try { return await xhrUpload(url, file, (pct) => upShow(`${file.name} · ${pct}%`, pct)); } finally { upHide(); }
  },
};
const upShow = (t, pct) => { let p = $('#upload-panel'); if (!p) { p = document.createElement('div'); p.id = 'upload-panel'; p.setAttribute('role', 'status'); document.body.appendChild(p); } p.innerHTML = `<div class="up-t">${esc(t)}</div><div class="up-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>`; };
const upHide = () => { const p = $('#upload-panel'); if (p) p.remove(); };

// ---------------------------------------------------------------- state & routing
const S = { branding: { name: 'MK Roots', tagline: 'Medical turnkey projects', logo: '', photo: '' }, me: null, depts: [], allDepts: [], templates: [], unread: 0, baseParts: null, ws: null, proj: null, projTab: 'overview', railOpen: false, notifOpen: false, scrollMap: {}, popNav: false, navSeq: 0 };
const isOversight = () => !!S.me && (S.me.role === 'admin' || S.me.role === 'ceo');
const seesOv = () => !!S.me && !!S.me.sees_overview;
const isAdmin = () => !!S.me && S.me.role === 'admin';
const MODULE_INFO = { projects: ['Projects', 'Project cards; the team signs on to each one'], tasks: ['Submissions', 'The verified checklist inside each project'], levels: ['Levels & timelines', 'Progress % per stage, with dates you set'],
  papers: ['Papers', 'Upload PDFs, photos and site papers'], requests: ['Requests', 'Ask other departments for things, with urgency'], problems: ['Problems', 'Report and escalate blockers'],
  log: ['Calls & visits', 'Log phone calls, visits and papers received'], documents: ['Documents', 'Vendor lists and files you share'], team: ['Team', 'Who is in the department'],
  accounting: ['Accounting', 'Chart of accounts, journal entries with verification, trial balance and P&L per project'],
  marketing: ['Content', 'Project pipeline, capture plans with review, photo and video library, trading devices and podcast'],
  shots: ['Photo requests', 'Photos and videos Marketing asks your team to capture on your projects'] };
const TAB_ORDER = ['projects', 'accounting', 'marketing', 'shots', 'log', 'requests', 'problems', 'papers', 'documents', 'team'];
const canFinUI = () => !!S.me && (isOversight() || modsOf(S.me.department_id).includes('accounting'));
const canMktUI = () => !!S.me && (isOversight() || modsOf(S.me.department_id).includes('marketing'));
const mktHome = () => { const dp = S.allDepts.find((x) => x.modules.includes('marketing') && (isOversight() || x.id === S.me.department_id)); return dp ? `#/dept/${dp.id}/marketing` : '#/'; };
const fmtMoney = (n) => (Number(n) || 0).toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rtl = (html) => (S.accEn ? `<div class="ar-en">${html}</div>` : `<div dir="rtl" lang="ar" class="ar">${html}</div>`);
const L = (ar, en) => (S.accEn ? en : ar); // ledger-screen strings added after finance.js's AR_EN table
const accById = (id) => ((S.acc && S.acc.accounts) || []).find((a) => a.id === Number(id)) || {};
const accName = (a) => (S.accEn && (a.name_en || a.account_name_en || accById(a.account_id).name_en)) || a.name || a.account_name || ''; // English mode shows name_en where the accountant gave one
const AR = {
  journal: 'دفتر اليومية', accounts: 'شجرة الحسابات', trial: 'ميزان المراجعة', pnl: 'قائمة الدخل',
  newEntry: 'قيد جديد', addAccount: 'إضافة حساب', ledger: 'كشف الحساب', edit: 'تعديل', deleteW: 'حذف', cancel: 'إلغاء', close: 'إغلاق',
  verifyPost: 'ترحيل واعتماد', returnW: 'إرجاع', voidW: 'إلغاء القيد', addLine: 'إضافة سطر', submit: 'إرسال للمراجعة', saveChanges: 'حفظ التغييرات', save: 'حفظ',
  date: 'التاريخ', desc: 'البيان', account: 'الحساب', costCenter: 'مركز التكلفة', debit: 'مدين', credit: 'دائن', balance: 'الرصيد',
  awaiting: 'في انتظار المراجعة', posted: 'مرحّل', voidStatus: 'ملغي', wholeCompany: 'الشركة بالكامل', from: 'من', to: 'إلى',
  totalDetail: 'الإجمالي (الحسابات التفصيلية)', balanced: 'متوازن', outOfBalance: 'غير متوازن', revenue: 'الإيرادات', expenses: 'المصروفات وتكلفة المبيعات',
  net: 'صافي', netProfit: 'صافي الربح', netLoss: 'صافي الخسارة', noCC: '— بدون مركز تكلفة —', verifiedBy: 'تم الترحيل بواسطة', by: 'بواسطة',
  awaitingSection: 'في انتظار المراجعة', postedSection: 'القيود المرحّلة', noEntries: 'لا توجد قيود بعد', noEntriesSub: 'كل دفعة أو فاتورة أو تكلفة تبدأ كقيد هنا. يعتمدها المسؤول قبل أن تُحتسب.',
  seededNote: 'شجرة الحسابات كما وردت من المحاسب. لا يمكن الترحيل إلا على الحسابات التفصيلية.', number: 'الرقم', nature: 'الطبيعة',
  entryTitle: (e) => e ? `تعديل القيد رقم ${e.entry_no}` : 'قيد يومية جديد', entryLead: 'المدين يجب أن يساوي الدائن. الحسابات المرتبطة بقطاع أو مشروع تحتاج مركز تكلفة. يعتمد القيد مسؤول قبل احتسابه.',
  offBy: (n) => `غير متوازن بمقدار ${n}`, nothingRange: 'لا توجد حركة في هذا المدى.', nothingBooked: 'لم يُسجَّل شيء على هذا المشروع بعد', nothingBookedSub: 'أي قيد يومية يحدد هذا المشروع كمركز تكلفة يظهر هنا.',
  revenueBooked: 'الإيرادات المسجلة', costsBooked: 'التكاليف المسجلة', netProject: 'صافي هذا المشروع', entriesTitle: 'القيود', costCenterNote: (id) => `هذا المشروع هو مركز التكلفة رقم ${id}. لا يُحتسب إلا القيود المرحّلة.`,
  ledgerLead: 'الحركة المرحّلة، من الأقدم إلى الأحدث.', entryCol: 'القيد', running: 'الرصيد الجاري', noMovements: 'لا توجد حركة.',
  addAcctLead: 'الرقم يحدد موضعه: رقم واحد = رئيسي، رقمان أو ثلاثة = فرعي، أربعة فأكثر = تفصيلي (قابل للترحيل).', numberLbl: 'الرقم', natureLbl: 'الطبيعة', sameAsGroup: 'نفس طبيعة المجموعة',
  nameAr: 'الاسم (عربي)', nameEn: 'الاسم (إنجليزي، اختياري)', ccRule: 'ربط مركز التكلفة', ccNone: 'بدون', ccDevices: 'قطاع الأجهزة الطبية', ccProject: 'لكل مشروع', ccAny: 'قطاع أو مشروع', add: 'إضافة',
  returnTitle: 'إرجاع هذا القيد', whatChange: 'ما الذي يحتاج إلى تعديل؟', voidTitle: 'إلغاء قيد مرحّل', voidLead: 'يبقى في السجل بحالة ملغي ولا يُحتسب في التقارير.', reason: 'السبب',
  postConfirmTitle: 'ترحيل واعتماد هذا القيد؟', postConfirmLead: 'بعد الترحيل يُحتسب في كل التقارير ولا يمكن إلا إلغاؤه، لا تعديله.',
  deleteDraftTitle: 'حذف هذا القيد؟', deleteDraftLead: 'لم يُرحَّل، فلا شيء آخر يتأثر.',
};

const canAccPost = () => isOversight() || (S.me.role === 'lead' && modsOf(S.me.department_id).includes('accounting'));
const modsOf = (id) => (S.allDepts.find((d) => d.id === Number(id)) || {}).modules || [];
const homeParts = () => seesOv() ? ['overview'] : ['dept', String(isOversight() ? (S.depts[0] || {}).id : S.me.department_id)];
const parseHash = () => (location.hash || '').split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean);
const hashQuery = () => (location.hash || '').split('?')[1] || '';
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const meSig = (d) => JSON.stringify([d.user.role, d.user.department_id, d.user.sees_overview, d.user.active, d.departments.map((x) => [x.id, x.modules.join(',')])]);
async function syncMe() { try { const d = await api.get('/api/me'); if (S.meSig && meSig(d) !== S.meSig) { setMe(d); toast('Your access was updated by the coordinator'); render(); } } catch { /* offline, or signed out */ } }
function setMe(d) { S.meSig = meSig(d); S.me = d.user; S.depts = d.departments; S.allDepts = d.all_departments; S.templates = d.templates; S.unread = d.unread; S.mediaLimitMB = d.media_limit_mb || 1024; }
async function refreshMe() { try { setMe(await api.get('/api/me')); } catch { /* ignore */ } }

async function render() {
  const app = $('#app');
  const popped = S.popNav; S.popNav = false; // Back/Forward restores the scroll position saved for that page; a link or a typed address starts at the top
  if (!S.me) { closeDrawer(); closeModal(); app.innerHTML = loginView(); $('#app input')?.focus(); return; }
  if (S.me.must_change_password) { app.innerHTML = passwordView(); return; }
  const parts = parseHash();
  const home = homeParts();
  if (parts[0] === 'project') {
    if (!$('#app .shell')) await renderView(S.baseParts || home);
    openProject(Number(parts[1]), parts[2] || 'overview');
    return;
  }
  closeDrawer();
  let p = parts.length ? parts : home;
  if (!isOversight()) {
    const ok = (p[0] === 'dept' && Number(p[1]) === S.me.department_id) || p[0] === 'documents' || (p[0] === 'mkt' && canMktUI()) || (p[0] === 'finance' && canFinUI());
    if (!ok) { p = home; history.replaceState(null, '', '#/' + home.join('/')); }
  } else if (!seesOv() && ['overview', 'activity', 'logins'].includes(p[0])) { p = home; history.replaceState(null, '', '#/' + home.join('/')); }
  else if (p[0] === 'setup' && !isAdmin() && p[1] && p[1] !== 'tasks') p = ['setup'];
  const moved = (S.baseParts || []).join('/') !== p.join('/'); // a different page or tab; opening or closing the drawer keeps the place
  S.baseParts = p; S.baseQ = parts.length ? hashQuery() : '';
  await renderView(p);
  if (popped) window.scrollTo(0, S.scrollMap[location.hash] || 0); else if (moved) window.scrollTo(0, 0);
  tagEntry(); // a redirect above replaced the entry's state
}
async function renderView(parts) {
  const [view, a, b] = parts;
  let out;
  const meP = api.get('/api/me').catch(() => null); // fresh department counts for the rail and the Overview strip, fetched alongside the page
  if (view !== 'finance') { delete document.documentElement.dataset.fin; if (typeof finApplyAccLang === 'function') finApplyAccLang('ar'); }
  try {
    if (view === 'finance') { for (let i = 0; i < 100 && typeof viewFinance !== 'function'; i++) await new Promise((r) => setTimeout(r, 30)); out = await viewFinance(a || 'overview'); }
    else
    if (view === 'overview') out = await viewOverview();
    else if (view === 'dept') out = await viewDept(Number(a), b || TAB_ORDER.find((m) => modsOf(a).includes(m)) || 'team');
    else if (view === 'logins') out = await viewLogins(a || 'signins');
    else if (view === 'documents') out = await viewDocuments();
    else if (view === 'mkt') out = await viewMktProject(Number(a));
    else if (view === 'activity') out = await viewActivity();
    else if (view === 'setup') out = await viewSetup(a || (isAdmin() ? 'people' : 'tasks'));
    else out = { title: 'Not found', html: empty('That page does not exist.') };
  } catch (e) { out = { title: 'Could not load', html: empty('Could not load this page.', esc(e.message)) }; }
  const md = await meP; if (!S.me) return;
  if (md) { if (S.meSig && meSig(md) !== S.meSig) { setMe(md); toast('Your access was updated by the coordinator'); return render(); } setMe(md); }
  $('#app').innerHTML = out.fullPage ? testStripHtml() + out.html : shellHtml(out, parts);
  if (out.after) out.after();
  tabFades();
  if (S.refocusTo) { $(`#app [data-to="${CSS.escape(S.refocusTo)}"]`)?.focus(); S.refocusTo = null; } // back to the card the drawer was opened from
}
async function reload() { if (S.me && !$('#modal-root').firstChild) { S.dirty = false; refreshNote(false); if ($('#drawer-root').firstChild && S.proj) openProject(S.proj.project.id, S.projTab, true); if (S.baseParts) renderView(S.baseParts); } }
try { history.scrollRestoration = 'manual'; } catch { /* older browsers keep their own restoring */ }
// Browsers fire popstate for Back/Forward and also for a followed link or a typed #address. Every history entry we have shown carries a tag
// in its state, so only a return to a tagged entry counts as Back/Forward.
const tagEntry = () => { try { if (!(history.state && history.state.df)) history.replaceState({ df: ++S.navSeq }, ''); } catch { /* the address bar is not ours to tag */ } };
window.addEventListener('popstate', (ev) => { S.popNav = !!(ev.state && ev.state.df); });
window.addEventListener('hashchange', (ev) => { try { S.scrollMap[new URL(ev.oldURL).hash] = window.scrollY; } catch { /* no old address to remember */ }
  tagEntry(); S.dirty = false; refreshNote(false); if (S.railOpen) ACT['rail-close'](); render(); });
// horizontal tab strips scroll without a bar; a soft fade on the edge shows there is more
function tabFades() { $$('.tabs, .top-actions > .row').forEach((t) => { const max = t.scrollWidth - t.clientWidth; t.classList.toggle('fade-r', max > 2 && t.scrollLeft < max - 2); t.classList.toggle('fade-l', max > 2 && t.scrollLeft > 2); }); }
document.addEventListener('scroll', (ev) => { if (ev.target.matches && ev.target.matches('.tabs, .top-actions > .row')) tabFades(); }, true);
window.addEventListener('resize', () => tabFades());
// "New updates" note shown instead of re-rendering while someone is typing in a form
function refreshNote(show) { let el = $('#refresh-note'); if (!show) { if (el) el.remove(); return; } if (el) return; el = document.createElement('div'); el.id = 'refresh-note'; el.className = 'toast action';
  el.innerHTML = '<span>New updates</span><button type="button" class="btn sm" data-act="apply-refresh">Refresh</button><button type="button" class="btn sm ghost" data-act="dismiss-refresh" aria-label="Dismiss">✕</button>'; $('#toast-root').appendChild(el); }

// ---------------------------------------------------------------- shell
function shellHtml(out, parts) {
  const me = S.me; const nav = (to, label, active, dot, count, alert) =>
    `<a class="nav ${active ? 'active' : ''}" href="${to}" ${active ? 'aria-current="page"' : ''}>${dot ? `<i class="dot" style="background:${esc(dot)}"></i>` : ''}<span class="grow ellipsis">${label}</span>${count ? `<span class="count ${alert ? 'alert' : ''}">${count}</span>` : ''}</a>`;
  const cur = parts.join('/');
  let links = '';
  if (isOversight()) {
    if (seesOv()) {
      links += nav('#/overview', 'Overview', parts[0] === 'overview');
      links += nav('#/activity', 'Activity feed', parts[0] === 'activity');
      links += nav('#/logins', 'Login activity', parts[0] === 'logins');
    }
    links += nav('#/documents', 'Documents', parts[0] === 'documents');
    links += nav('#/finance', 'Finance', parts[0] === 'finance');
    links += nav('#/setup', 'Setup', parts[0] === 'setup');
    links += `<div class="rail-group">Departments</div>` + S.depts.map((d) => nav(`#/dept/${d.id}`, esc(d.name), parts[0] === 'dept' && Number(parts[1]) === d.id, d.color, d.open_issues ? d.open_issues + ' open' : d.projects || '', !!d.open_issues)).join('');
  } else {
    const d = S.depts[0] || deptOf(me.department_id);
    links += nav(`#/dept/${me.department_id}`, esc(d.name), parts[0] === 'dept', d.color);
    if (modsOf(me.department_id).includes('documents')) links += nav('#/documents', 'Documents', parts[0] === 'documents');
    if (canFinUI()) links += nav('#/finance', 'Finance', parts[0] === 'finance');
  }
  return `${testStripHtml()}<div class="shell">
    <div class="rail-back ${S.railOpen ? '' : 'hide'}" data-act="rail-close"></div>
    <aside class="rail ${S.railOpen ? 'open' : ''}">
      ${brandHtml()}
      ${links}
      <div class="rail-foot"><div class="name">${esc(me.name)}</div><div class="role">${ROLE[me.role]}${me.department_id ? ' · ' + esc(deptOf(me.department_id).name) : ''}</div>
        <div class="row" style="margin-top:10px"><button class="btn sm ghost" data-act="my-account">My account</button><button class="btn sm ghost" data-act="logout">Sign out</button></div></div>
    </aside>
    <div class="main">
      <header class="topbar${out.topClass ? ' ' + out.topClass : ''}">
        <button class="btn ghost menu-btn" data-act="rail-open" aria-label="Menu">☰</button>
        <div class="top-title">${out.eyebrow ? `<div class="eyebrow">${out.eyebrow}</div>` : ''}<h1>${out.title}</h1>${out.sub ? `<div class="sub">${out.sub}</div>` : ''}</div>
        <div class="top-actions">${out.actions || ''}
        <button class="btn bell" data-act="notif-toggle" aria-label="${bellLabel()}" aria-haspopup="true" aria-expanded="false" aria-controls="notif-panel">Notifications${S.unread ? `<span class="badge" aria-hidden="true">${S.unread}</span>` : ''}</button></div>
        <div id="notif-panel" class="panel notif-panel hide"></div>
      </header>
      <div class="content">${out.html}</div>
    </div></div>`;
}
const testStripHtml = () => (S.test ? '<div id="test-strip" role="note">TEST COPY</div>' : '');
function gate(inner) {
  const photo = S.branding.photo;
  return `${testStripHtml()}<div class="gate"><div class="gate-art ${photo ? '' : 'logo-hero'}" ${photo ? `style="background-image:url('${cssUrl(photo)}')"` : ''}>${photo ? '' : ROOTS_ART + `<div class="hero-logo"><img src="${esc(S.branding.logo || 'logo.png')}" alt="${esc(S.branding.name)}"></div>`}<div class="tag"><div class="eyebrow">Smart medical turnkey projects</div><h2>Every project, every department, <em>one place.</em></h2><p>From concept and design to installation — submitted, verified and tracked step by step.</p></div></div>
    <div class="gate-form"><div class="gate-card">${photo ? brandHtml() : ''}${inner}</div></div></div>`;
}
function loginView() {
  return gate(`<h1>Welcome back</h1><p class="lead">Sign in with your company email.</p>
    <form data-form="login"><label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
    <div class="form-error"></div><button class="btn primary block" type="submit">Sign in</button></form>`);
}
function passwordView() {
  return gate(`<h1>Welcome, ${esc(S.me.name.split(' ')[0])}</h1><p class="lead">Choose your own password to continue.</p>
    <form data-form="set-password"><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Repeat it</span><input class="input" name="again" type="password" autocomplete="new-password" required></label>
    <div class="form-error"></div><button class="btn primary block" type="submit">Save password</button></form>`);
}

// ---------------------------------------------------------------- modal, toast, drawer
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const focusBack = (el) => { if (el && el.isConnected && el.focus) try { el.focus(); } catch { /* gone */ } };
function modal(html, wide) {
  const root = $('#modal-root'); if (!root.firstChild) S.modalOpener = document.activeElement;
  root.innerHTML = `<div class="modal-back" data-act="modal-back"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div></div>`;
  const m = $('.modal', root), h = $('h2', m); if (h) { h.id = 'modal-title'; m.setAttribute('aria-labelledby', 'modal-title'); }
  initSigPads(root); setTimeout(() => ($('input:not([type=hidden]),textarea,select', m) || $(FOCUSABLE, m) || m).focus(), 30);
}
function closeModal() { const was = !!$('#modal-root').firstChild; $('#modal-root').innerHTML = ''; if (was) { focusBack(S.modalOpener); S.modalOpener = null; } }
function closeDrawer() { const was = !!$('#drawer-root').firstChild; $('#drawer-root').innerHTML = ''; S.proj = null; if (was) { const o = S.drawerOpener; S.refocusTo = o && o.dataset ? o.dataset.to : null; focusBack(o); S.drawerOpener = null; } }
function toast(msg, kind = 'ok') { const el = document.createElement('div'); el.className = 'toast ' + kind; if (kind === 'err') el.setAttribute('role', 'alert'); el.textContent = msg; $('#toast-root').appendChild(el); setTimeout(() => el.remove(), kind === 'err' ? 5000 : 2800); }
// keep Tab inside the open dialog (modal first, then the project drawer)
function trapTab(ev) { const box = $('#modal-root .modal') || $('#drawer-root .drawer'); if (!box) return; const f = $$(FOCUSABLE, box).filter((x) => x.offsetParent !== null); if (!f.length) { ev.preventDefault(); box.focus(); return; }
  const first = f[0], last = f[f.length - 1], a = document.activeElement;
  if (!box.contains(a)) { ev.preventDefault(); first.focus(); } else if (ev.shiftKey && (a === first || a === box)) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && a === last) { ev.preventDefault(); first.focus(); } }
function confirmModal(title, lead, okLabel, onOk, danger, opts = {}) { // title and lead are HTML: callers esc() anything a person typed
  const body = `<h2>${title}</h2><p class="lead">${lead}</p><div class="form-actions"><button class="btn" data-act="modal-close">${opts.cancel || 'Cancel'}</button><button class="btn ${danger ? 'danger' : 'primary'}" id="confirm-ok">${okLabel}</button></div>`;
  modal(opts.rtl ? rtl(body) : body);
  $('#confirm-ok').onclick = async (ev) => { ev.currentTarget.disabled = true; try { await onOk(); closeModal(); reload(); } catch (e) { toast(e.message, 'err'); const b = $('#confirm-ok'); if (b) b.disabled = false; } }; // reload after closing: reload() is a no-op while a modal is open
}

// ---------------------------------------------------------------- signature pad
function initSigPads(root) {
  $$('.sigpad', root).forEach((el) => {
    if (el._pad) return;
    const c = el.querySelector('canvas'), ph = el.querySelector('.placeholder'), ctx = c.getContext('2d');
    const dpr = window.devicePixelRatio || 1; let w = 0, h = 0, drawing = false, isEmpty = true;
    const size = () => { const r = c.getBoundingClientRect(); w = r.width || 500; h = r.height || 160; c.width = w * dpr; c.height = h * dpr; ctx.scale(dpr, dpr); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#d4af37'; };
    size();
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', (e) => { drawing = true; c.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); e.preventDefault(); });
    c.addEventListener('pointermove', (e) => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke();
      if (isEmpty) { const er = el.closest('form')?.querySelector('.form-error'); if (er && /signature|Sign the submission/i.test(er.textContent)) er.textContent = ''; } // only the "no signature" message; a server error stays
      isEmpty = false; ph.classList.add('hide'); });
    const up = () => { drawing = false; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    el.querySelector('.clear').addEventListener('click', () => { ctx.clearRect(0, 0, w, h); isEmpty = true; ph.classList.remove('hide'); });
    el._pad = { isEmpty: () => isEmpty, dataURL: () => { const o = document.createElement('canvas'); o.width = 360; o.height = Math.round(360 * h / w); o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o.toDataURL('image/png'); } };
  });
}

// ---------------------------------------------------------------- shared row renderers
// One meaning of "verified" everywhere (U4). With checklist items: "N of M checklist items verified · K waiting for verification · X extra verified" (zero parts hidden).
// Without them: "N verified submissions" (or "1 verified submission"), plus the waiting part.
function progressLine({ templates = 0, verifiedTemplates = 0, waiting = 0, extraVerified = 0, verifiedSubmissions = 0 } = {}) {
  const wait = waiting > 0 ? ` · ${waiting} waiting for verification` : '';
  if (templates > 0) return `${verifiedTemplates} of ${templates} checklist items verified${wait}${extraVerified > 0 ? ` · ${extraVerified} extra verified` : ''}`;
  return `${verifiedSubmissions} verified submission${verifiedSubmissions === 1 ? '' : 's'}${wait}`;
}
// the same counts from a project card/row (projectRows) and from the open project (GET /api/projects/:id)
const rowProgress = (p) => progressLine({ templates: p.tpl_total, verifiedTemplates: p.tpl_verified, waiting: p.added, extraVerified: p.extra_verified, verifiedSubmissions: p.done });
function projectProgress(d) {
  const latest = (t) => d.submissions.find((s) => s.template_id === t.id); // submissions arrive newest first
  return progressLine({ templates: d.templates.length, verifiedTemplates: d.templates.filter((t) => (latest(t) || {}).status === 'verified').length,
    waiting: d.submissions.filter((s) => s.status === 'submitted').length, verifiedSubmissions: d.submissions.filter((s) => s.status === 'verified').length,
    extraVerified: d.submissions.filter((s) => s.status === 'verified' && !d.templates.some((t) => t.id === s.template_id)).length });
}
const goAttrs = (to, label) => `data-act="go" data-to="${esc(to)}" tabindex="0" role="link" aria-label="${esc(label)}"`; // clickable cards/rows: focusable, Enter/Space open them
const projectCard = (p) => `<div class="card" style="--c:${esc(p.department_color)}" ${goAttrs('#/project/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} data-q="${esc((p.name + ' ' + (p.doctor || '')).toLowerCase())}">
  <div class="row between"><span class="phase ${esc(p.phase)}"><i></i>${esc(phaseLabel(p.phase))}</span>${isOversight() ? `<span class="muted tiny">${esc(p.department_name)}</span>` : ''}</div>
  <h3>${esc(p.name)}</h3><div class="doctor">${esc(p.doctor)}</div>
  <div class="sigs">${p.first_signature ? `<img src="${sigSrc(p.first_signature)}" alt="Signature">` : ''}${p.members ? `<span class="muted tiny">${p.members} signed on</span>` : '<span class="none">No one has signed on yet</span>'}</div>
  <div class="progress-text">${esc(rowProgress(p))}</div>
  <div class="meta"><span class="${p.open_issues ? 'warn' : ''}">Issues <b>${p.open_issues}</b></span>${p.progress != null ? `<span>Progress <b>${p.progress}%</b></span>` : ''}</div>
  ${p.progress != null ? `<div class="mini-bar"><i style="width:${p.progress}%"></i></div>` : ''}</div>`;

const projectRow = (p) => `<div class="item clickable" ${goAttrs('#/project/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} style="box-shadow:inset 3px 0 0 ${esc(p.department_color)}">
  <div class="row between wrap"><div class="grow"><div class="row"><span class="serif pname">${esc(p.name)}</span><span class="phase ${p.phase}"><i></i>${phaseLabel(p.phase)}</span></div>
  <div class="muted small">${esc(p.doctor)} · ${esc(p.department_name)}${p.members ? ` · ${p.members} signed on` : ''}</div><div class="progress-text muted small">${esc(rowProgress(p))}</div></div>
  <div class="counts"><span>Issues <b class="${p.open_issues ? 'red' : ''}">${p.open_issues}</b></span>${p.progress != null ? `<span>Progress <b>${p.progress}%</b></span>` : ''}</div></div></div>`;

// quick client-side search over a project grid (name or doctor); the text survives auto-refresh
const PQ = {};
const projSearch = (key, n) => (n > 1 ? `<div class="filters proj-search"><input class="input" type="search" data-filter="projects" data-key="${esc(key)}" value="${esc(PQ[key] || '')}" placeholder="Search by project or doctor" aria-label="Search projects by name or doctor" autocomplete="off"><span class="muted small" data-proj-count aria-live="polite"></span></div>` : '');
function projFilter() { const inp = $('#app [data-filter=projects]'); if (!inp) return; const v = inp.value.trim().toLowerCase(); PQ[inp.dataset.key] = inp.value; const cards = $$('#app .grid > .card[data-q]'); let shown = 0;
  cards.forEach((c) => { const hit = !v || c.dataset.q.includes(v); c.classList.toggle('hide', !hit); if (hit) shown++; });
  const cnt = $('#app [data-proj-count]'); if (cnt) cnt.textContent = v ? (shown ? `${shown} of ${cards.length}` : 'No projects match') : ''; }
function reqRow(r) {
  const canHandle = isOversight() || (S.me.role === 'lead' && S.me.department_id === r.to_department_id) || S.me.id === r.tagged_user_id;
  const active = r.status === 'open' || r.status === 'accepted';
  return `<div class="item"><div class="row between wrap"><div class="grow">
    <div class="row wrap">${urgencyMeter(r.urgency)}<span class="serif ttl">${esc(r.title)}</span><span class="status ${r.status}">${STATUS[r.status]}</span></div>
    <div class="muted small">${esc(r.from_name)} asked ${esc(r.to_name)}${r.tagged_name ? ` (${esc(r.tagged_name)})` : ''}${r.project_name ? ` · <a href="#/project/${r.project_id}/requests">${esc(r.project_name)}</a>` : ''} · ${esc(r.created_by_name)}, ${ago(r.created_at)}</div>
    ${r.details ? `<div class="small" style="margin-top:6px;color:var(--ink-2)">${esc(r.details)}</div>` : ''}${r.response ? `<div class="small muted" style="margin-top:4px">Response: ${esc(r.response)}</div>` : ''}</div>
    ${canHandle && active ? `<div class="row">${r.status === 'open' ? `<button class="btn sm" data-act="req-status" data-id="${r.id}" data-status="accepted">Accept</button>` : ''}<button class="btn sm primary" data-act="req-status" data-id="${r.id}" data-status="done">Mark done</button><button class="btn sm ghost danger" data-act="req-decline" data-id="${r.id}">Decline</button></div>` : ''}
  </div></div>`;
}
function escRow(e, showDept) {
  const can = isOversight() || (S.me.role === 'lead' && (S.me.department_id === e.department_id || S.me.department_id === e.escalated_to_department_id)) || S.me.id === e.created_by;
  return `<div class="item"><div class="row between wrap"><div class="grow">
    <div class="row wrap">${urgencyMeter(e.urgency)}<span class="serif ttl">${esc(e.title)}</span><span class="status ${e.status}">${STATUS[e.status]}</span></div>
    <div class="muted small">${showDept && e.department_name ? esc(e.department_name) + ' · ' : ''}${e.project_name ? `<a href="#/project/${e.project_id}/problems">${esc(e.project_name)}</a> · ` : ''}${e.escalated_to_name ? `escalated to ${esc(e.escalated_to_name)} · ` : ''}${esc(e.created_by_name)}, ${ago(e.created_at)}</div>
    ${e.details ? `<div class="small" style="margin-top:6px;color:var(--ink-2)">${esc(e.details)}</div>` : ''}${e.resolution ? `<div class="small muted" style="margin-top:4px">Resolution: ${esc(e.resolution)}</div>` : ''}</div>
    ${can ? `<div class="row">${e.status === 'open' ? `<button class="btn sm primary" data-act="esc-resolve" data-id="${e.id}">Resolve</button>` : `<button class="btn sm ghost" data-act="esc-reopen" data-id="${e.id}">Reopen</button>`}</div>` : ''}
  </div></div>`;
}
function fileRow(f, o = {}) {
  const canDelete = isOversight() || f.uploaded_by === S.me.id;
  return `<div class="item file-row"><div class="icon">${ext(f.original_name)}</div><div class="grow"><div class="ellipsis">${esc(f.title || f.original_name)}</div>
    <div class="muted small ellipsis">${esc(f.original_name)} · ${fmtSize(f.size)} · ${esc(f.uploaded_by_name)}, ${ago(f.created_at)}${o.project && f.project_name ? ` · <a href="#/project/${f.project_id}/papers">${esc(f.project_name)}</a>` : ''}${o.scope ? ` · ${f.department_id ? esc(f.department_name) : 'All departments'}` : ''}</div></div>
    <div class="row"><a class="btn sm" href="/api/files/${f.id}/view" target="_blank" rel="noopener">View</a><a class="btn sm" href="/api/files/${f.id}/download">Download</a>${canDelete ? `<button class="btn sm ghost danger" data-act="file-del" data-id="${f.id}" aria-label="Delete">✕</button>` : ''}</div></div>`;
}
const LOG_KIND = { call_in: 'Incoming call', call_out: 'Outgoing call', visit: 'Visit', paper: 'Paper received', other: 'Other' };
const logRow = (l) => `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="log-kind">${LOG_KIND[l.kind] || l.kind}</span><span class="serif ttl">${esc(l.subject)}</span></div>
  <div class="muted small">${l.contact ? esc(l.contact) : ''}${l.phone ? ' · ' + esc(l.phone) : ''}${l.contact || l.phone ? ' · ' : ''}${esc(l.created_by_name)}, ${ago(l.created_at)}</div>${l.notes ? `<div class="small" style="margin-top:6px;color:var(--ink-2)">${esc(l.notes)}</div>` : ''}</div>
  ${isOversight() || l.created_by === S.me.id ? `<button class="btn sm ghost danger" data-act="del-log" data-id="${l.id}" aria-label="Delete">✕</button>` : ''}</div></div>`;
const actRow = (a) => `<div class="act ${/^document_|^paper_/.test(a.action) ? 'doc' : ''}"><div class="when" title="${a.created_at}">${ago(a.created_at)}</div>
  <div class="who">${esc(a.user_name || 'System')}<small>${a.user_role ? ROLE[a.user_role] : ''}</small></div>
  <div class="what"><b>${ACTION[a.action] || esc(a.action.replace(/_/g, ' '))}</b> <span class="d">${esc(a.detail)}</span>${a.project_name && !(a.detail || '').includes(a.project_name) ? `<a class="ctx" href="#/project/${a.project_id}">${esc(a.project_name)}</a>` : ''}${a.department_name && !a.project_name ? `<span class="ctx">${esc(a.department_name)}</span>` : ''}</div></div>`;
const stat = (n, l, cls = '') => `<div class="stat"><div class="n ${cls}">${n}</div><div class="l">${l}</div></div>`;

// ---------------------------------------------------------------- overview (coordinator & CEO)
async function viewOverview() {
  const d = await api.get('/api/overview');
  return {
    eyebrow: `${S.me.role === 'ceo' ? 'CEO' : 'Coordinator'} oversight`, title: 'Overview', sub: 'Every department, every project, at a glance',
    html: `<div class="stats">${stat(d.stats.projects, 'Active projects')}${stat(d.stats.added, 'Awaiting verification', 'gold')}${stat(d.stats.done, 'Verified submissions')}${stat(d.stats.open_issues, 'Open problems', d.stats.open_issues ? 'red' : '')}${stat(d.stats.open_requests, 'Open requests')}</div>
    <div class="dept-strip">${S.depts.map((dp) => { const tot = (dp.done || 0) + (dp.added || 0); const pct = tot ? dp.done / tot : 0; const C = 2 * Math.PI * 18; return `<div class="dept-chip" ${goAttrs('#/dept/' + dp.id, `${dp.name}: ${dp.projects} projects, ${dp.done || 0} of ${tot} submissions verified${dp.open_issues ? `, ${dp.open_issues} open problems` : ''}`)} title="${dp.done || 0} verified of ${tot} submissions">
      <svg class="ring" viewBox="0 0 42 42" aria-hidden="true"><circle class="track" cx="21" cy="21" r="18"></circle><circle class="val" cx="21" cy="21" r="18" style="stroke:${esc(dp.color)};stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - pct)).toFixed(1)}"></circle></svg>
      <div class="grow"><div class="name ellipsis">${esc(dp.name)}</div><div class="l">${dp.projects} ${dp.projects === 1 ? 'project' : 'projects'}${dp.open_issues ? ` · <span class="red">${dp.open_issues} open</span>` : ''}</div></div></div>`; }).join('')}</div>
    <div class="cols"><div>
      <div class="section-title"><div><div class="eyebrow">Across all departments</div><h2>Projects</h2></div><span class="muted">${d.projects.length} active</span></div>
      <div class="panel list">${d.projects.length ? d.projects.map(projectRow).join('') : empty('No projects yet', 'Open a department and create the first one.')}</div>
    </div><div class="stack">
      <div class="panel"><div class="panel-head"><h3>Open problems</h3><span class="muted small">${d.escalations.length}</span></div><div class="list">${d.escalations.length ? d.escalations.map((e) => escRow(e, true)).join('') : '<div class="empty">Nothing open.</div>'}</div></div>
      <div class="panel"><div class="panel-head"><h3>Open requests</h3><span class="muted small">${d.requests.length}</span></div><div class="list">${d.requests.length ? d.requests.map(reqRow).join('') : '<div class="empty">Nothing open.</div>'}</div></div>
      <div class="panel"><div class="panel-head"><h3>Latest activity</h3><a class="more" href="#/activity">Full feed</a></div><div class="list">${d.activity.length ? d.activity.map(actRow).join('') : '<div class="empty">Nothing yet.</div>'}</div></div>
    </div></div>`,
  };
}

// ---------------------------------------------------------------- department workspace
async function viewDept(id, tab) {
  const d = await api.get(`/api/departments/${id}/workspace`); S.ws = d;
  const dep = d.department, leads = d.members.filter((m) => m.role === 'lead');
  const canCreate = isOversight() || (S.me.role === 'lead' && S.me.department_id === dep.id);
  const incoming = d.requests.filter((r) => r.to_department_id === dep.id), sent = d.requests.filter((r) => r.from_department_id === dep.id);
  const openIn = incoming.filter((r) => r.status === 'open' || r.status === 'accepted').length;
  const openProb = d.escalations.filter((e) => e.status === 'open').length;
  const mods = dep.modules || [];
  const counts = { projects: d.projects.length, requests: openIn, problems: openProb, papers: d.papers.length, log: d.logs.length, documents: d.documents.length, team: d.members.length, shots: d.shots_open, marketing: d.mkt_to_review };
  const tabs = TAB_ORDER.filter((m) => mods.includes(m)).map((m) => [m, m === 'log' ? 'Calls & visits' : MODULE_INFO[m][0], counts[m]]);
  if (!tabs.some((t) => t[0] === tab)) tab = tabs.length ? tabs[0][0] : 'team';
  let body = '';
  if (tab === 'projects') body = d.projects.length ? projSearch('dept' + dep.id, d.projects.length) + `<div class="grid">${d.projects.map(projectCard).join('')}</div>` : `<div class="panel">${empty('No projects in ' + esc(dep.name) + ' yet', canCreate ? 'Create the first project so the team can sign on and submit work.' : 'Your lead or the coordinator will add projects here.')}</div>`;
  else if (tab === 'requests') body = `<div class="cols half">
      <div><div class="section-title"><h2>Asked of ${esc(dep.name)}</h2><span class="muted">${openIn} open</span></div><div class="panel list">${incoming.length ? incoming.map(reqRow).join('') : empty('No requests yet', 'Other departments will appear here when they need something from you.')}</div></div>
      <div><div class="section-title"><h2>Sent by ${esc(dep.name)}</h2></div><div class="panel list">${sent.length ? sent.map(reqRow).join('') : empty('Nothing sent yet', 'Use “New request” to ask another department for what you need.')}</div></div></div>`;
  else if (tab === 'problems') body = `<div class="panel list">${d.escalations.length ? d.escalations.map((e) => escRow(e, false)).join('') : empty('No problems reported', 'Use “Report a problem” when something blocks the work.')}</div>`;
  else if (tab === 'papers') body = `<div class="panel list">${d.papers.length ? d.papers.map((f) => fileRow(f, { project: true })).join('') : empty('No papers uploaded', 'Upload PDFs, photos and site papers from inside a project, or with the button above.')}</div>`;
  else if (tab === 'documents') body = `<div class="panel list">${d.documents.length ? d.documents.map((f) => fileRow(f, { scope: true })).join('') : empty('No documents shared with ' + esc(dep.name))}</div><p class="hint" style="margin-top:10px">Vendor lists and resources shared by the coordinator or CEO. Every view and download is recorded.</p>`;
  else if (tab === 'accounting') body = `<a class="fin-door" href="#/finance"><span><b>Finance board</b><small>Live income, expenses, cash, budgets and project margins — animated, in Arabic or English</small></span><span class="btn primary sm">Open</span></a>` + await accountingView(dep, S.accSub || 'journal');
  else if (tab === 'marketing') body = await marketingView(dep, S.mktSub || 'pipeline');
  else if (tab === 'shots') body = await shotsTabView(dep);
  else if (tab === 'log') body = `<div class="panel list">${d.logs.length ? d.logs.map(logRow).join('') : empty('Nothing logged yet', 'Log every client call, visit and paper received, so nothing is lost on a desk.')}</div>`;
  else if (tab === 'team') body = `<div class="panel list">${d.members.map((m) => `<div class="item row"><span class="grow">${esc(m.name)}</span><span class="muted small">${ROLE[m.role]}</span></div>`).join('') || empty('No one in this department yet')}</div>`;
  const has = (m) => mods.includes(m);
  const actions = `<div class="row">${canCreate && has('projects') ? `<button class="btn primary" data-act="new-project" data-dept="${dep.id}">New project</button>` : ''}${tab === 'log' ? `<button class="btn primary" data-act="new-log" data-dept="${dep.id}">Log a call or visit</button>` : ''}${tab === 'accounting' ? `<button class="btn primary" data-act="new-entry">New journal entry</button>` : ''}${has('requests') ? `<button class="btn" data-act="new-request" data-from="${dep.id}">New request</button>` : ''}${has('problems') ? `<button class="btn" data-act="new-problem" data-dept="${dep.id}">Report a problem</button>` : ''}${tab === 'papers' ? `<button class="btn" data-act="upload-paper" data-dept="${dep.id}">Upload paper</button>` : ''}</div>`;
  return { after: projFilter,
    eyebrow: 'Department', title: esc(dep.name), sub: leads.length ? 'Lead: ' + leads.map((l) => esc(l.name)).join(', ') : 'No lead assigned yet', actions,
    html: `<div class="tabs">${tabs.map(([k, l, n]) => `<a class="tab ${tab === k ? 'active' : ''}" href="#/dept/${dep.id}/${k}">${l}${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</div>${body}`,
  };
}

// ---------------------------------------------------------------- project drawer
async function openProject(id, tab, silent) {
  let d;
  try { d = await api.get(`/api/projects/${id}`); } catch (e) {
    if (e.status === 403 && !silent) { // a link to another department's project (e.g. a photo request Marketing assigned to us)
      if (canMktUI()) { history.replaceState(null, '', `#/mkt/${id}`); return render(); }
      if (tab === 'shots' && modsOf(S.me.department_id).includes('shots')) { toast('That project belongs to another department — your photo requests are here.'); history.replaceState(null, '', `#/dept/${S.me.department_id}/shots`); return render(); }
    }
    toast(e.message, 'err'); go(basePath()); return;
  }
  const wasOpen = !!$('#drawer-root').firstChild; if (!wasOpen) S.drawerOpener = document.activeElement;
  S.proj = d; S.projTab = tab || 'overview';
  const p = d.project, inDept = S.me.department_id === p.department_id, canVer = isOversight() || (S.me.role === 'lead' && inDept), canEdit = canVer;
  const archived = !!p.archived; // an archived project takes no new work: no Sign, Submit or phase stepper (A6)
  const progress = projectProgress(d);
  const pm = d.modules || [];
  const tabsAll = [['overview', 'Overview'], ['tasks', 'Checklist', progress], ['levels', 'Levels', d.levels.length || ''], ['papers', 'Papers', d.papers.length || ''], ['problems', 'Problems', d.escalations.filter((e) => e.status === 'open').length || ''], ['requests', 'Requests', d.requests.filter((r) => r.status === 'open' || r.status === 'accepted').length || ''], ['shots', 'Photos'], ['finance', 'Finance']];
  const tabs = tabsAll.filter(([k]) => k === 'overview' || pm.includes(k) || (k === 'finance' && (isOversight() || modsOf(S.me.department_id).includes('accounting'))));
  if (!tabs.some((t) => t[0] === S.projTab)) S.projTab = 'overview';
  const phaseIdx = PHASES.findIndex((x) => x[0] === p.phase);
  const root = $('#drawer-root'); const prevScroll = silent && root.querySelector('.drawer-body') ? root.querySelector('.drawer-body').scrollTop : 0;
  root.innerHTML = `<div class="drawer-back" data-act="drawer-close"></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" tabindex="-1">
    <button class="btn ghost close" data-act="drawer-close" aria-label="Close">✕</button>
    <div class="drawer-head"><div class="row"><i class="dot" style="background:${esc(p.department_color)}"></i><span class="muted small">${esc(p.department_name)}</span></div>
      <h1 id="drawer-title">${esc(p.name)}</h1><div class="doctor">${esc(p.doctor)}</div>
      <div class="progress-text muted small">${esc(progress)}</div>
      ${archived ? `<div class="archived-banner" role="status">Archived</div>` : `<div class="stepper" style="margin-top:16px" role="group" aria-label="Phase">${PHASES.map(([k, l], i) => {
        // Delivered is guarded both ways (into it and back out of it): only the lead, coordinator or CEO. The step the project is on does nothing.
        const off = k === p.phase || !(inDept || isOversight()) || ((k === 'delivered' || p.phase === 'delivered') && !canEdit);
        return `<button class="step ${i < phaseIdx ? 'done' : ''} ${k === p.phase ? 'current' : ''}" ${off ? 'aria-disabled="true"' : 'data-act="set-phase"'} data-phase="${k}"${k === p.phase ? ' aria-current="step"' : ''}>${l}</button>`; }).join('')}</div>`}
      <div class="tabs">${tabs.map(([k, l, n]) => `<a class="tab ${S.projTab === k ? 'active' : ''}" href="#/project/${p.id}/${k}" ${S.projTab === k ? 'aria-current="page"' : ''}>${l}${n ? `<span class="count">${n}</span>` : ''}</a>`).join('')}</div></div>
    <div class="drawer-body">${drawerBody(d, S.projTab, { inDept, canVer, canEdit, archived })}</div></aside>`;
  if (silent) root.querySelector('.drawer-body').scrollTop = prevScroll;
  else if (wasOpen) $('.drawer .tab.active', root)?.focus(); else $('.drawer', root).focus();
  tabFades();
  if (S.projTab === 'finance') loadFinance(p.id);
  if (S.projTab === 'shots') loadShots(p.id);
}
async function loadFinance(pid) {
  const el = $('#fin-tab'); if (!el) return;
  try { const f = await api.get(`/api/projects/${pid}/finance`);
    el.innerHTML = rtl(`<div class="kv"><div><div class="n num">${fmtMoney(f.revenue)}</div><div class="l">${AR.revenueBooked}</div></div><div><div class="n num">${fmtMoney(f.costs)}</div><div class="l">${AR.costsBooked}</div></div><div><div class="n num ${f.net < 0 ? 'red' : 'gold'}">${fmtMoney(f.net)}</div><div class="l">${AR.netProject}</div></div></div>
      <p class="muted small" style="margin-bottom:14px">${AR.costCenterNote(f.cost_center_id)}</p>
      ${f.rows.length ? `<div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th></tr></thead><tbody>${f.rows.map((r) => `<tr><td>${esc(r.number)} · ${esc(accName(r))}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel">${empty(AR.nothingBooked, AR.nothingBookedSub)}</div>`}
      ${f.entries.length ? `<div class="section-title" style="margin-top:22px"><h2>${AR.entriesTitle}</h2></div><div class="panel list">${f.entries.map(entryRow).join('')}</div>` : ''}`);
  } catch (e) { el.innerHTML = empty('Could not load', esc(e.message)); }
}
function drawerBody(d, tab, o) {
  const p = d.project;
  if (tab === 'overview') {
    const mine = d.members.find((m) => m.user_id === S.me.id);
    return `<div class="kv"><div><div class="n gold">${d.submissions.filter((s) => s.status === 'submitted').length}</div><div class="l">Awaiting verification</div></div><div><div class="n">${d.submissions.filter((s) => s.status === 'verified').length}</div><div class="l">Verified submissions</div></div><div><div class="n ${d.escalations.some((e) => e.status === 'open') ? 'red' : ''}">${d.escalations.filter((e) => e.status === 'open').length}</div><div class="l">Open problems</div></div></div>
    <div class="section-title"><h2>Project details</h2>${o.canEdit ? `<button class="btn sm" data-act="edit-project">Edit</button>` : ''}</div>
    <div class="detail-box"><dl><dt>Doctor</dt><dd>${esc(p.doctor) || '—'}</dd><dt>Department</dt><dd>${esc(p.department_name)}</dd><dt>Phase</dt><dd>${phaseLabel(p.phase)}</dd><dt>Created</dt><dd>${fmtDate(p.created_at)}${p.created_by_name ? ' by ' + esc(p.created_by_name) : ''}</dd><dt>Details</dt><dd>${esc(p.details) || '<span class="muted">No details yet.</span>'}</dd></dl></div>
    <div class="section-title" style="margin-top:26px"><h2>Working on this project</h2>${o.inDept || isOversight() ? `<div class="row">${mine ? `<button class="btn sm ghost" data-act="unsign">Remove my signature</button>` : ''}${o.archived ? '' : `<button class="btn sm ${mine ? '' : 'primary'}" data-act="sign">${mine ? 'Sign again' : 'Sign onto this project'}</button>`}</div>` : ''}</div>
    <div class="panel" style="padding:4px 18px">${d.members.length ? d.members.map((m) => `<div class="member"><img class="sig-img" src="${sigSrc(m.signature)}" alt="Signature of ${esc(m.name)}"><div><div>${esc(m.name)}</div><div class="muted small">${ROLE[m.role]} · signed on ${fmtDate(m.signed_at)}</div></div></div>`).join('') : `<div class="empty">No one has signed on yet.${o.inDept ? ' Your signature here tells the coordinator you are working on it.' : ''}</div>`}</div>`;
  }
  if (tab === 'tasks') {
    const latest = (t) => d.submissions.find((s) => s.template_id === t.id);
    const custom = d.submissions.filter((s) => !s.template_id || !d.templates.some((t) => t.id === s.template_id));
    const total = d.templates.length, done = d.templates.filter((t) => (latest(t) || {}).status === 'verified').length;
    const pct = total ? Math.round(done / total * 100) : 0;
    return `${total ? `<div class="progress-line"><div class="progress"><i style="width:${pct}%"></i></div><div class="pct">${pct}%</div></div><p class="muted small" style="margin-bottom:14px">${esc(projectProgress(d))}. A box only fills once a lead, the coordinator or the CEO has checked the work.</p>` : `<p class="muted small" style="margin-bottom:14px">${esc(projectProgress(d))}. No checklist items are defined for ${esc(p.department_name)} yet${isOversight() ? ' — add them in Setup' : ''}. You can still add submissions below.</p>`}
      <div class="panel" style="padding:2px 18px">${d.templates.map((t) => checkRow(t.name, latest(t), t.id, o)).join('')}${custom.map((s) => checkRow(s.name, s, null, o)).join('')}</div>
      ${(o.inDept || isOversight()) && !o.archived ? `<div style="margin-top:14px"><button class="btn" data-act="submit-task" data-name="">Add another submission</button></div>` : ''}`;
  }
  if (tab === 'levels') {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const rows = d.levels.map((l) => {
      const s = l.start_date ? new Date(l.start_date + 'T00:00:00') : null, e = l.end_date ? new Date(l.end_date + 'T00:00:00') : null;
      const late = e && l.progress < 100 && e < today; let todayPos = null;
      if (s && e && e > s) todayPos = Math.min(100, Math.max(0, (today - s) / (e - s) * 100));
      return `<div class="level ${late ? 'late' : ''}"><div class="row between wrap"><div class="grow"><h3>${esc(l.name)}</h3><div class="muted small">${l.updated_by_name ? `Updated by ${esc(l.updated_by_name)}, ${ago(l.updated_at)}` : (l.progress ? 'Progress set by the coordinator' : 'Not started')}${late ? ` · <span class="late-tag">past its end date</span>` : ''}</div></div><div class="pct serif" style="font-size:24px">${l.progress}%</div></div>
        <div class="timeline"><div class="span" style="left:0;right:0"></div><div class="fill" style="width:${l.progress}%"></div>${todayPos != null ? `<div class="today" style="left:${todayPos}%" title="Today"></div>` : ''}</div>
        <div class="timeline-dates"><span>${s ? 'Start ' + fmtDate(l.start_date) : 'No start date'}</span><span>${e ? 'End ' + fmtDate(l.end_date) : 'No end date'}</span></div>
        ${o.inDept || isOversight() ? `<div class="row" style="margin-top:10px"><input class="slider grow" type="range" min="0" max="100" step="5" value="${l.progress}" data-level="${l.id}" aria-label="Progress"><button class="btn sm primary hide" data-act="save-progress" data-id="${l.id}">Save</button></div>` : ''}
        ${isOversight() ? `<div class="row" style="margin-top:8px"><button class="btn sm ghost" data-act="edit-level" data-id="${l.id}">Edit timeline</button><button class="btn sm ghost danger" data-act="del-level" data-id="${l.id}">Remove</button></div>` : ''}</div>`;
    }).join('');
    return `${d.levels.length ? `<div class="panel" style="padding:2px 18px">${rows}</div>` : `<div class="panel">${empty('No levels yet', isOversight() ? 'Add the stages of this project with a start and end date. Engineers will update the progress of each one.' : 'The coordinator or CEO will set the levels and timelines for this project.')}</div>`}
      ${isOversight() ? `<div style="margin-top:14px"><button class="btn primary" data-act="add-level">Add level</button></div>` : ''}`;
  }
  if (tab === 'papers') return `${o.inDept || isOversight() ? `<div style="margin-bottom:14px"><button class="btn primary" data-act="upload-paper" data-project="${p.id}">Upload paper</button></div>` : ''}<div class="panel list">${d.papers.length ? d.papers.map((f) => fileRow(f)).join('') : empty('No papers on this project', 'PDFs, photos and site papers uploaded here are visible to your department, the coordinator and the CEO.')}</div>`;
  if (tab === 'problems') return `${o.inDept || isOversight() ? `<div style="margin-bottom:14px"><button class="btn primary" data-act="new-problem" data-project="${p.id}" data-dept="${p.department_id}">Report a problem</button></div>` : ''}<div class="panel list">${d.escalations.length ? d.escalations.map((e) => escRow(e, false)).join('') : empty('No problems on this project')}</div>`;
  if (tab === 'shots') return `<div id="shots-tab">${empty('Loading…')}</div>`;
  if (tab === 'finance') return `<div id="fin-tab">${empty('Loading…')}</div>`;
  if (tab === 'requests') return `${o.inDept || isOversight() ? `<div style="margin-bottom:14px"><button class="btn primary" data-act="new-request" data-project="${p.id}" data-from="${p.department_id}">New request</button></div>` : ''}<div class="panel list">${d.requests.length ? d.requests.map(reqRow).join('') : empty('No requests on this project')}</div>`;
  return '';
}
function checkRow(name, s, templateId, o) {
  const st = s ? s.status : 'none'; const canSubmit = (o.inDept || isOversight()) && !o.archived && (st === 'none' || st === 'returned');
  let who = 'Not submitted yet';
  if (st === 'submitted') who = `Submitted by <b>${esc(s.submitted_by_name)}</b>, ${ago(s.submitted_at)} · awaiting verification`;
  if (st === 'verified') who = `Verified by <b>${esc(s.verified_by_name)}</b>, ${fmtDate(s.verified_at)} · submitted by ${esc(s.submitted_by_name)}`;
  if (st === 'returned') who = `Returned by <b>${esc(s.verified_by_name)}</b>, ${ago(s.verified_at)} · submitted by ${esc(s.submitted_by_name)}`;
  return `<div class="check"><div class="box ${st}" aria-label="${STATUS[st] || 'Not submitted'}"></div><div class="grow">
    <div class="name ${st}">${esc(name)}</div><div class="who">${who}</div>
    ${s && s.details ? `<div class="details">${esc(s.details)}</div>` : ''}${st === 'returned' && s.note ? `<div class="note">${esc(s.note)}</div>` : ''}${st === 'verified' && s.note ? `<div class="muted small" style="margin-top:4px">${esc(s.note)}</div>` : ''}
    ${s && s.file_id ? `<div class="small" style="margin-top:6px"><a href="/api/files/${s.file_id}/view" target="_blank" rel="noopener">${esc(s.file_name)}</a> <span class="muted">(${fmtSize(s.file_size)})</span></div>` : ''}
    ${s && s.signature && st !== 'returned' ? `<img class="sig" src="${sigSrc(s.signature)}" alt="Signature">` : ''}
    <div class="actions">${canSubmit ? `<button class="btn sm ${st === 'returned' ? 'primary' : ''}" data-act="submit-task" data-template="${templateId || ''}" data-name="${esc(name)}">${st === 'returned' ? 'Submit again' : 'Submit'}</button>` : ''}
      ${o.canVer && st === 'submitted' ? `<button class="btn sm primary" data-act="verify" data-id="${s.id}">Verify</button><button class="btn sm" data-act="return" data-id="${s.id}">Return</button>` : ''}
      ${s && (isOversight() || (s.submitted_by === S.me.id && st !== 'verified')) ? `<button class="btn sm ghost danger" data-act="del-submission" data-id="${s.id}">Remove</button>` : ''}</div></div></div>`;
}

// ---------------------------------------------------------------- marketing: content pipeline, media, trading, podcast
const regMedia = (list) => { S.media = S.media || {}; (list || []).forEach((m) => { S.media[m.id] = m; }); };
const mediaCell = (m) => { regMedia([m]); return m.kind === 'audio'
  ? `<div class="aud"><audio controls preload="none" src="/api/mkt/media/${m.id}/view"></audio><span class="tiny muted">${esc(m.title || m.original_name)}</span></div>`
  : `<button type="button" class="mthumb" data-act="media-open" data-id="${m.id}" title="${esc(m.title || m.original_name)}">${m.has_thumb ? `<img src="/api/mkt/media/${m.id}/thumb" loading="lazy" alt="">` : `<span class="mph">${m.kind === 'video' ? 'VIDEO' : 'PHOTO'}</span>`}${m.kind === 'video' ? '<i class="play">▶</i>' : ''}</button>`; };
const mediaGrid = (list) => (list && list.length ? `<div class="mgrid">${list.map(mediaCell).join('')}</div>` : '');
const SHOT_ST = { open: ['Waiting for photo', 'open'], submitted: ['Awaiting review', 'accepted'], approved: ['Approved', 'verified'], reshoot: ['Reshoot needed', 'declined'] };
const PHASE_HINT = { brief: 'Brief', in_progress: 'In progress', review: 'Review', delivered: 'Delivered' };
const uploadBtn = (s, primary, label) => `<button class="btn sm ${primary ? 'primary' : ''}" data-act="mkt-upload" data-line="turnkey" data-shot="${s.id}" data-accept="${s.kind === 'video' ? 'video/*' : 'image/*'}" data-multi="0">${label || (s.kind === 'video' ? 'Upload video' : 'Upload photo')}</button>`;

async function marketingView(dep, sub) {
  const subs = [['pipeline', 'Project pipeline'], ['trading', 'Trading · devices'], ['podcast', 'Podcast']];
  const nav = `<div class="row wrap" style="margin-bottom:16px">${subs.map(([k, l]) => `<button class="btn sm ${sub === k ? 'primary' : ''}" data-act="mkt-sub" data-sub="${k}">${l}</button>`).join('')}</div>`;
  if (sub === 'trading') return nav + await tradingView();
  if (sub === 'podcast') return nav + await podcastView();
  const d = await api.get('/api/mkt/pipeline'); const t = d.totals;
  const card = (p) => `<div class="card pcard" style="--c:${esc(p.department_color)}" ${goAttrs('#/mkt/' + p.id, p.name + (p.doctor ? ' — ' + p.doctor : ''))} data-q="${esc((p.name + ' ' + (p.doctor || '')).toLowerCase())}">
    <div class="row between"><span class="phase ${p.phase}"><i></i>${PHASE_HINT[p.phase]}</span><span class="muted tiny">${esc(p.department_name)}</span></div>
    <h3>${esc(p.name)}</h3><div class="doctor">${esc(p.doctor)}</div>
    <div class="bars">${p.levels ? `<div class="barrow"><span style="width:74px">Site work</span><div class="progress"><i style="width:${p.progress || 0}%"></i></div><b>${p.progress || 0}%</b></div>` : ''}
      <div class="barrow"><span style="width:74px">Content</span><div class="progress"><i style="width:${p.shots_required ? Math.round(p.shots_done / p.shots_required * 100) : 0}%"></i></div><b>${p.shots_done}/${p.shots_required}</b></div></div>
    <div class="badges">${p.missed_before ? `<span class="badge2 red">${p.missed_before} before photo${p.missed_before > 1 ? 's' : ''} missed</span>` : ''}${p.to_review ? `<span class="badge2 gold">${p.to_review} to review</span>` : ''}${p.open_shots ? `<span class="badge2">${p.open_shots} waiting</span>` : ''}
      <span class="badge2 ${p.permission === 'granted' ? 'gold' : p.permission === 'declined' ? 'red' : ''}">${p.permission === 'granted' ? 'Cleared to publish' : p.permission === 'declined' ? 'Not for publishing' : 'Permission pending'}</span></div>
    <div class="meta"><span>Photos <b>${p.photos}</b></span><span>Videos <b>${p.videos}</b></span></div></div>`;
  return nav + `<div class="stats"><div class="stat"><div class="n">${t.projects}</div><div class="l">Projects tracked</div></div><div class="stat"><div class="n gold">${t.to_review}</div><div class="l">Waiting for your review</div></div>
    <div class="stat"><div class="n ${t.missed_before ? 'red' : ''}">${t.missed_before}</div><div class="l">Before photos missed</div></div><div class="stat"><div class="n">${t.permission_pending}</div><div class="l">Publishing permission pending</div></div><div class="stat"><div class="n">${fmtSize(t.media_bytes)}</div><div class="l">Library size on the server</div></div></div>
    ${d.projects.length ? `${projSearch('mkt', d.projects.length)}<div class="grid">${d.projects.map(card).join('')}</div>` : `<div class="panel">${empty('No projects yet', 'Every new project in Design, Site and Installation appears here automatically with its capture plan.')}</div>`}`;
}
async function viewMktProject(id) {
  const d = await api.get(`/api/mkt/projects/${id}`); const p = d.project; regMedia(d.shots.flatMap((x) => x.media)); regMedia(d.library);
  const shotRow = (s) => `<div class="shot"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="serif ttl">${esc(s.title)}</span>${s.required ? '' : '<span class="tiny muted">optional</span>'}</div>
      <div class="muted small">${s.kind === 'video' ? 'Video' : 'Photo'} · from ${esc(s.department_name || 'anyone')}</div>${s.note ? `<div class="small" style="color:var(--ink-2);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Reshoot: ${esc(s.review_note)}</div>` : ''}${mediaGrid(s.media)}</div>
      <div class="shot-side"><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span><div class="row wrap" style="justify-content:flex-end">${s.status === 'submitted' ? `<button class="btn sm primary" data-act="shot-approve" data-id="${s.id}">Approve</button><button class="btn sm" data-act="shot-reshoot" data-id="${s.id}">Reshoot</button>` : ''}${uploadBtn(s, false, s.media.length ? 'Add' : 'Upload')}<button class="btn sm ghost danger" data-act="shot-del" data-id="${s.id}" aria-label="Remove shot">✕</button></div></div></div>`;
  const gen = d.shots.filter((x) => !x.level_id); const blocks = [];
  if (gen.length) blocks.push(`<div class="level-head"><h3>General</h3></div>${gen.map(shotRow).join('')}`);
  d.levels.forEach((l) => { const ss = d.shots.filter((x) => x.level_id === l.id); if (ss.length) blocks.push(`<div class="level-head"><h3>${esc(l.name)}</h3><span class="muted small">${l.progress}%${l.start_date ? ' · ' + fmtDate(l.start_date) : ''}${l.end_date ? ' → ' + fmtDate(l.end_date) : ''}</span></div><div class="progress" style="margin-bottom:2px"><i style="width:${l.progress}%"></i></div>${ss.map(shotRow).join('')}`); });
  const perm = d.permission; const DELIV = { verified: ['✓', 'gold'], submitted: ['…', ''], returned: ['↺', 'red'] };
  const html = `<div class="cols"><div>
    <div class="section-title"><h2>Capture plan</h2><button class="btn sm" data-act="shot-add" data-project="${p.id}">Add a shot</button></div>
    <div class="panel" style="padding:2px 18px">${blocks.join('') || empty('No shots planned', 'Add the photos and videos you want from this project.')}</div>
    <div class="section-title" style="margin-top:26px"><h2>Library</h2><button class="btn sm primary" data-act="mkt-upload" data-line="turnkey" data-project="${p.id}" data-accept="image/*,video/*" data-multi="1">Add photos or videos</button></div>
    <div class="panel"><div class="panel-body">${d.library.length ? mediaGrid(d.library) : '<span class="muted small">Anything uploaded to this project outside a planned shot lands here.</span>'}</div></div></div>
    <div class="stack">
      <div class="panel"><div class="panel-head"><h3>Publishing permission</h3></div><form class="panel-body" data-form="mkt-perm"><input type="hidden" name="project" value="${p.id}">
        <div class="seg">${[['pending', 'Pending'], ['granted', 'Granted'], ['declined', 'Declined']].map(([k, l]) => `<label class="${perm.permission === k ? 'on' : ''}"><input type="radio" name="permission" value="${k}" ${perm.permission === k ? 'checked' : ''}>${l}</label>`).join('')}</div>
        <input class="input" name="note" value="${esc(perm.note)}" placeholder="e.g. Dr agreed by WhatsApp on 12 Oct" style="margin-top:10px"><div class="form-error"></div><div class="form-actions" style="margin-top:10px"><button class="btn sm primary" type="submit">Save</button></div>
        <p class="hint">Get the doctor’s OK before publishing a clinic, and check with anyone recognisable on camera.</p></form></div>
      ${d.levels.length ? `<div class="panel"><div class="panel-head"><h3>Site progress</h3><span class="muted tiny">live, read-only</span></div><div class="panel-body stack">${d.levels.map((l) => `<div><div class="row between small"><span>${esc(l.name)}</span><b>${l.progress}%</b></div><div class="progress" style="margin-top:4px"><i style="width:${l.progress}%"></i></div></div>`).join('')}</div></div>` : ''}
      ${d.deliverables.length ? `<div class="panel"><div class="panel-head"><h3>${esc(p.department_name)} deliverables</h3><span class="muted tiny">status only</span></div><div class="panel-body stack small">${d.deliverables.map((x) => `<div class="row between"><span>${esc(x.name)}</span><span class="${(DELIV[x.status] || ['', 'muted'])[1]}">${x.status ? { verified: 'Verified ✓', submitted: 'Submitted', returned: 'Returned' }[x.status] : 'Not started'}</span></div>`).join('')}</div></div>` : ''}
    </div></div>`;
  return { eyebrow: `Content · ${esc(p.department_name)}`, title: esc(p.name), sub: `${esc(p.doctor)} · ${PHASE_HINT[p.phase]}`, actions: `<div class="row"><a class="btn" href="${mktHome()}">← Pipeline</a></div>`, topClass: 'title-wide', html };
}
async function tradingView() {
  const { devices } = await api.get('/api/mkt/devices'); devices.forEach((x) => regMedia(x.media));
  const panel = (x) => { const { media, ...rest } = x; return `<div class="panel"><div class="panel-head"><div><h3>${esc(x.name)}</h3><div class="muted small">${[x.brand, x.model, x.category].filter(Boolean).map(esc).join(' · ')}</div></div>
      <div class="row wrap"><span class="badge2 ${x.in_stock ? 'gold' : ''}">${x.in_stock ? 'In stock' + (x.stock_note ? ' — ' + esc(x.stock_note) : '') : 'Out of stock'}</span>
      <select class="select" data-mkt-status="dev" data-id="${x.id}" style="width:auto">${['planned', 'shooting', 'live'].map((k) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${{ planned: 'Content planned', shooting: 'Shooting', live: 'Live' }[k]}</option>`).join('')}</select></div></div>
      <div class="panel-body">${x.notes ? `<p class="small" style="color:var(--ink-2)">${esc(x.notes)}</p>` : ''}${mediaGrid(media)}<div class="row wrap" style="margin-top:12px"><button class="btn sm primary" data-act="mkt-upload" data-line="trading" data-device="${x.id}" data-accept="image/*,video/*" data-multi="1">Upload photos or videos</button>
      <button class="btn sm ghost" data-act="dev-edit" data-dev='${esc(JSON.stringify(rest))}'>Edit</button><button class="btn sm ghost danger" data-act="dev-del" data-id="${x.id}" data-name="${esc(x.name)}">Delete</button></div></div></div>`; };
  return `<div class="row between wrap" style="margin-bottom:14px"><p class="muted small" style="max-width:660px">The devices Marketing promotes. Stock is entered by hand for now; it will read from the real inventory once the ERP purchasing module is connected.</p><button class="btn primary" data-act="dev-add">Add device</button></div>
    ${devices.length ? `<div class="stack">${devices.map(panel).join('')}</div>` : `<div class="panel">${empty('No devices yet', 'Add the devices you market, then attach their photos and videos.')}</div>`}`;
}
async function podcastView() {
  const { episodes } = await api.get('/api/mkt/episodes'); episodes.forEach((x) => regMedia(x.media));
  const ES = { idea: 'Idea', scheduled: 'Scheduled', recorded: 'Recorded', editing: 'Editing', published: 'Published' };
  const row = (x) => { const { media, ...rest } = x; return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="serif ttl">${esc(x.title)}</span></div><div class="muted small">${x.guest ? 'Guest: ' + esc(x.guest) : 'No guest yet'}${x.record_date ? ' · ' + fmtDate(x.record_date) : ''}</div>${x.notes ? `<div class="small" style="color:var(--ink-2);margin-top:4px">${esc(x.notes)}</div>` : ''}${mediaGrid(media)}</div>
      <div class="row wrap"><select class="select" data-mkt-status="ep" data-id="${x.id}" style="width:auto">${Object.entries(ES).map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn sm" data-act="mkt-upload" data-line="podcast" data-episode="${x.id}" data-accept="audio/*,video/*,image/*" data-multi="1">Upload</button><button class="btn sm ghost" data-act="ep-edit" data-ep='${esc(JSON.stringify(rest))}'>Edit</button><button class="btn sm ghost danger" data-act="ep-del" data-id="${x.id}" data-name="${esc(x.title)}">✕</button></div></div></div>`; };
  return `<div class="row between wrap" style="margin-bottom:14px"><p class="muted small" style="max-width:660px">Podcast episodes live on their own, separate from projects and devices.</p><button class="btn primary" data-act="ep-add">New episode</button></div>
    <div class="panel list">${episodes.length ? episodes.map(row).join('') : empty('No episodes yet', 'Add an episode, then upload the recording, cover and clips.')}</div>`;
}
async function shotsTabView(dep) {
  const { shots } = await api.get(`/api/mkt/my-shots?department=${dep.id}`);
  if (!shots.length) return `<div class="panel">${empty('No photo requests', 'When Marketing needs photos or videos of your projects they appear here, with a one-tap upload.')}</div>`;
  const row = (s) => `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="serif ttl">${esc(s.title)}</span><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span></div>
      <div class="muted small"><a href="#/project/${s.project_id}/shots">${esc(s.project_name)}</a>${s.level_name ? ' · ' + esc(s.level_name) : ''}</div>${s.note && s.status === 'open' ? `<div class="small" style="color:var(--ink-2);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Marketing: ${esc(s.review_note)}</div>` : ''}</div>
      ${['open', 'reshoot'].includes(s.status) ? uploadBtn(s, true) : s.status === 'submitted' ? uploadBtn(s, false, 'Add another') : ''}</div></div>`;
  const todo = shots.filter((s) => ['open', 'reshoot'].includes(s.status)), rest = shots.filter((s) => !['open', 'reshoot'].includes(s.status));
  return `${todo.length ? `<div class="section-title"><h2>To capture</h2><span class="muted">${todo.length}</span></div><div class="panel list" style="margin-bottom:22px">${todo.map(row).join('')}</div>` : `<div class="panel" style="margin-bottom:22px">${empty('All caught up', 'Nothing waiting for a photo.')}</div>`}
    ${rest.length ? `<div class="section-title"><h2>Sent to Marketing</h2><span class="muted">${rest.length}</span></div><div class="panel list">${rest.map(row).join('')}</div>` : ''}`;
}
async function loadShots(pid) {
  const el = $('#shots-tab'); if (!el) return;
  try { const d = await api.get(`/api/projects/${pid}/shots`); regMedia(d.shots.flatMap((x) => x.media)); regMedia(d.library);
    const row = (s) => `<div class="shot"><div class="grow"><div class="row wrap"><span class="stage-chip ${s.stage}">${s.stage}</span><span class="serif ttl">${esc(s.title)}</span></div>${s.level_name ? `<div class="muted small">${esc(s.level_name)}</div>` : ''}${s.note && s.status === 'open' ? `<div class="small" style="color:var(--ink-2);margin-top:4px">${esc(s.note)}</div>` : ''}${s.review_note && s.status === 'reshoot' ? `<div class="small red" style="margin-top:4px">Marketing: ${esc(s.review_note)}</div>` : ''}${mediaGrid(s.media)}</div>
      <div class="shot-side"><span class="status ${SHOT_ST[s.status][1]}">${SHOT_ST[s.status][0]}</span>${s.status !== 'approved' ? uploadBtn(s, ['open', 'reshoot'].includes(s.status), s.media.length ? 'Add another' : '') : ''}</div></div>`;
    el.innerHTML = `<p class="muted small" style="margin-bottom:14px">Photos and videos Marketing has asked for on this project. Take the <b>before</b> shot first — it cannot be retaken once the work starts.</p>
      <div class="panel" style="padding:2px 18px">${d.shots.length ? d.shots.map(row).join('') : empty('Nothing requested yet')}</div>
      <div class="section-title" style="margin-top:22px"><h2>Extra</h2><button class="btn sm" data-act="mkt-upload" data-line="turnkey" data-project="${pid}" data-accept="image/*,video/*" data-multi="1">Add photos or videos</button></div>
      <div class="panel"><div class="panel-body">${d.library.length ? mediaGrid(d.library) : '<span class="muted small">Anything else worth showing: the crew at work, a detail, the finished result.</span>'}</div></div>`;
  } catch (e) { el.innerHTML = empty('Could not load', esc(e.message)); }
}
// browser-side helpers: pick files, make a small preview before uploading, upload with a progress bar
const pickFiles = (accept, multiple) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept || ''; i.multiple = !!multiple; i.onchange = () => res([...i.files]); i.click(); });
async function makeThumb(file) {
  try {
    const draw = (src, w, h) => { const sc = Math.min(1, 520 / Math.max(w, h)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * sc)); c.height = Math.max(1, Math.round(h * sc)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.78)); };
    if (file.type.startsWith('image/')) { const bmp = await createImageBitmap(file); return await draw(bmp, bmp.width, bmp.height); }
    if (file.type.startsWith('video/')) { const url = URL.createObjectURL(file); try { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
      await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = rej; setTimeout(rej, 8000); }); v.currentTime = Math.min(1.5, (v.duration || 1) / 3); await new Promise((res) => { v.onseeked = res; setTimeout(res, 3000); }); return await draw(v, v.videoWidth, v.videoHeight); } finally { URL.revokeObjectURL(url); } }
  } catch { /* no preview for this file; the upload still goes ahead */ }
  return null;
}
function xhrUpload(url, file, onProgress) {
  return new Promise((resolve, reject) => { const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('x-file-name', encodeURIComponent(file.name)); x.setRequestHeader('content-type', file.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* not json */ } if (x.status === 401) { S.me = null; render(); } x.status >= 200 && x.status < 300 ? resolve(d) : reject(new Error(d.error || `Upload failed (${x.status})`)); };
    x.onerror = () => reject(new Error('Connection lost during the upload — check your signal and try again.')); x.send(file); });
}
async function mktUpload(el) {
  const d = el.dataset; const files = await pickFiles(d.accept || 'image/*,video/*', d.multi === '1'); if (!files.length) return;
  const big = files.find((f) => f.size > (S.mediaLimitMB || 1024) * 1048576);
  if (big) return toast(`${big.name} is ${(big.size / 1048576).toFixed(0)} MB — the limit is ${S.mediaLimitMB} MB. Export a smaller version.`, 'err');
  const params = { line: d.line }; ['project', 'shot', 'device', 'episode'].forEach((k) => { if (d[k]) params[k] = d[k]; });
  const show = upShow;
  let ok = 0;
  for (let i = 0; i < files.length; i++) { const f = files[i], label = `${i + 1} of ${files.length} · ${f.name}`; show(label, 0);
    try { const thumb = await makeThumb(f); const r = await xhrUpload('/api/mkt/upload?' + new URLSearchParams(params), f, (pct) => show(label + ` · ${pct}%`, pct));
      if (thumb) await fetch(`/api/mkt/media/${r.id}/thumb`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: thumb }); ok++; } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); } }
  upHide(); if (ok) { toast(`${ok} file${ok > 1 ? 's' : ''} uploaded`); reload(); }
}

function devForm(x) { x = x || {}; return `<h2>${x.id ? 'Edit device' : 'Add device'}</h2><form data-form="dev"><input type="hidden" name="id" value="${x.id || ''}">
  <label class="field"><span>Device name</span><input class="input" name="name" value="${esc(x.name || '')}" placeholder="e.g. Medit i600 intraoral scanner" required></label>
  <div class="two"><label class="field"><span>Brand</span><input class="input" name="brand" value="${esc(x.brand || '')}"></label><label class="field"><span>Model</span><input class="input" name="model" value="${esc(x.model || '')}"></label></div>
  <div class="two"><label class="field"><span>Category</span><input class="input" name="category" value="${esc(x.category || '')}" placeholder="Scanner, chair, compressor…"></label><label class="field"><span>Content status</span><select class="select" name="status">${['planned', 'shooting', 'live'].map((k) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${{ planned: 'Content planned', shooting: 'Shooting', live: 'Live' }[k]}</option>`).join('')}</select></label></div>
  <div class="two"><label class="switch" style="align-self:end;margin-bottom:14px"><input type="checkbox" name="in_stock" ${x.in_stock ? 'checked' : ''}> In stock</label><label class="field"><span>Stock note</span><input class="input" name="stock_note" value="${esc(x.stock_note || '')}" placeholder="e.g. 3 units, next shipment Nov"></label></div>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes">${esc(x.notes || '')}</textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Add device'}</button></div></form>`; }
function epForm(x) { x = x || {}; return `<h2>${x.id ? 'Edit episode' : 'New episode'}</h2><form data-form="ep"><input type="hidden" name="id" value="${x.id || ''}">
  <label class="field"><span>Title</span><input class="input" name="title" value="${esc(x.title || '')}" required></label>
  <div class="two"><label class="field"><span>Guest</span><input class="input" name="guest" value="${esc(x.guest || '')}"></label><label class="field"><span>Recording date</span><input class="input" type="date" name="record_date" value="${x.record_date || ''}"></label></div>
  <label class="field"><span>Status</span><select class="select" name="status">${[['idea', 'Idea'], ['scheduled', 'Scheduled'], ['recorded', 'Recorded'], ['editing', 'Editing'], ['published', 'Published']].map(([k, l]) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="field"><span>Notes</span><textarea class="textarea" name="notes">${esc(x.notes || '')}</textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">${x.id ? 'Save' : 'Add episode'}</button></div></form>`; }
// ---------------------------------------------------------------- accounting (Phase 1)
function entryRow(e) {
  const st = { draft: [AR.awaiting, 'open'], posted: [AR.posted, 'verified'], void: [AR.voidStatus, 'declined'] }[e.status];
  const mine = e.created_by === S.me.id;
  return `<div class="item"><div class="row between wrap"><div class="grow"><div class="row wrap"><span class="muted small">#${e.entry_no}</span><span class="serif ttl">${esc(e.memo) || AR.newEntry}</span><span class="status ${st[1]}">${st[0]}</span></div>
    <div class="muted small">${accDate(e.date)} · ${fmtMoney(e.total)} · ${esc(e.created_by_name)}${e.posted_by_name ? ` · ${AR.verifiedBy} ${esc(e.posted_by_name)}` : ''}${e.return_note ? ` · <span class="red">${esc(e.return_note)}</span>` : ''}</div>
    <table class="tbl lines"><tbody>${e.lines.map((l) => `<tr><td>${esc(l.number)} · ${esc(accName(l))}${l.cost_center_name ? `<span class="muted"> — ${esc(l.cost_center_name)}</span>` : ''}${l.memo ? `<div class="tiny muted">${esc(l.memo)}</div>` : ''}</td><td class="right num">${l.debit ? fmtMoney(l.debit) : ''}</td><td class="right num">${l.credit ? fmtMoney(l.credit) : ''}</td></tr>`).join('')}</tbody></table></div>
    <div class="row">${e.status === 'draft' && canAccPost() && !mine && e.edited_by !== S.me.id ? `<button class="btn sm primary" data-act="entry-post" data-id="${e.id}">${AR.verifyPost}</button>` : ''}${e.status === 'draft' && canAccPost() && !mine ? `<button class="btn sm" data-act="entry-return" data-id="${e.id}">${AR.returnW}</button>` : ''}
      ${e.status === 'draft' && (mine || canAccPost()) ? `<button class="btn sm ghost" data-act="entry-edit" data-id="${e.id}">${AR.edit}</button><button class="btn sm ghost danger" data-act="entry-delete" data-id="${e.id}">${AR.deleteW}</button>` : ''}
      ${e.status === 'posted' && canAccPost() ? `<button class="btn sm ghost danger" data-act="entry-void" data-id="${e.id}">${AR.voidW}</button>` : ''}</div></div></div>`;
}
async function accountingView(dep, sub) {
  const subs = [['journal', AR.journal], ['accounts', AR.accounts], ['trial', AR.trial], ['pnl', AR.pnl]];
  const nav = `<div class="row wrap acc-nav" style="margin-bottom:16px">${subs.map(([k, l]) => `<button class="btn sm ${sub === k ? 'primary' : ''}" data-act="acc-sub" data-sub="${k}">${l}</button>`).join('')}</div>`;
  if (sub === 'journal') {
    if (S.accEn && !S.acc) try { S.acc = await api.get('/api/acc/accounts'); } catch { /* names fall back to Arabic */ }
    const d = await api.get('/api/acc/entries'); const drafts = d.entries.filter((e) => e.status === 'draft'), rest = d.entries.filter((e) => e.status !== 'draft');
    return rtl(nav + `${drafts.length ? `<div class="section-title"><h2>${AR.awaitingSection}</h2><span class="muted">${drafts.length}</span></div><div class="panel list" style="margin-bottom:22px">${drafts.map(entryRow).join('')}</div>` : ''}
      <div class="section-title"><h2>${AR.postedSection}</h2><span class="muted">${rest.length}</span></div><div class="panel list">${rest.length ? rest.map(entryRow).join('') : empty(AR.noEntries, AR.noEntriesSub)}</div>`);
  }
  const A = await api.get('/api/acc/accounts'); S.acc = A;
  if (sub === 'accounts') {
    const CC = { none: '', devices: AR.ccDevices, project: AR.ccProject, any: AR.ccAny };
    return rtl(nav + `<div class="row between" style="margin-bottom:12px"><p class="muted small">${AR.seededNote}</p>${canAccPost() ? `<button class="btn sm" data-act="new-account">${AR.addAccount}</button>` : ''}</div>
      <div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th>${AR.nature}</th><th>${AR.costCenter}</th><th></th></tr></thead><tbody>${A.accounts.map((a) => `<tr class="lvl-${esc(a.level)} ${a.active ? '' : 'inactive'}"><td>${esc(a.number)}</td><td style="padding-inline-start:${a.level === 'main' ? 12 : a.level === 'sub' ? 28 : 46}px">${S.accEn && a.name_en ? `${esc(a.name_en)}<div class="tiny muted" dir="rtl" lang="ar">${esc(a.name)}</div>` : `${esc(a.name)}${a.name_en ? `<div class="tiny muted">${esc(a.name_en)}</div>` : ''}`}</td><td class="muted">${a.nature === 'debit' ? AR.debit : a.nature === 'credit' ? AR.credit : AR.debit + ' / ' + AR.credit}</td><td class="muted small">${CC[a.cc_type]}</td><td class="right">${a.level === 'detail' ? `<button class="btn sm ghost" data-act="acc-ledger" data-id="${a.id}">${AR.ledger}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`);
  }
  const ccSel = `<select class="select" data-acc-cc style="min-width:260px"><option value="">${AR.wholeCompany}</option>${A.cost_centers.map((c) => `<option value="${c.id}" ${String(S.accCC || '') === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
  const range = `<input class="input" type="date" data-acc-from value="${S.accFrom || ''}" style="width:auto"><input class="input" type="date" data-acc-to value="${S.accTo || ''}" style="width:auto">`;
  const qs = `?cost_center=${S.accCC || ''}&from=${S.accFrom || ''}&to=${S.accTo || ''}`;
  if (sub === 'trial') {
    const t = await api.get('/api/acc/reports/trial-balance' + qs);
    // one cost center is only part of each entry (VAT, bank and cash lines carry none), so a filtered view never has to balance
    const ok = Math.abs(t.totals.debit - t.totals.credit) < 0.005, ccNote = S.accCC ? `<p class="note-box">${L('عرض مركز تكلفة واحد: السطور التي ليس لها مركز تكلفة (ضريبة القيمة المضافة، البنوك، الخزينة) مستبعدة، لذلك لا يلزم أن يتساوى المدين والدائن هنا.', 'Showing one cost center: lines without a cost center (VAT, bank, cash) are left out, so debits and credits are not expected to match here.')}</p>` : '';
    return rtl(nav + `<div class="filters">${ccSel}${range}</div>${ccNote}<div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>${AR.number}</th><th>${AR.account}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.balance}</th></tr></thead><tbody>
      ${t.rows.filter((r) => r.debit || r.credit).map((r) => `<tr class="lvl-${esc(r.level)}"><td>${esc(r.number)}</td><td style="padding-inline-start:${r.level === 'main' ? 12 : r.level === 'sub' ? 28 : 46}px">${esc(accName(r))}</td><td class="right num">${fmtMoney(r.debit)}</td><td class="right num">${fmtMoney(r.credit)}</td><td class="right"><span class="num">${fmtMoney(Math.abs(r.balance))}</span> ${r.balance ? (r.balance > 0 ? AR.debit : AR.credit) : ''}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.nothingRange}</td></tr>`}
      </tbody><tfoot><tr class="total"><td></td><td>${AR.totalDetail}</td><td class="right num">${fmtMoney(t.totals.debit)}</td><td class="right num">${fmtMoney(t.totals.credit)}</td><td class="right ${S.accCC ? 'muted' : ok ? 'gold' : 'red'}">${S.accCC ? '—' : ok ? AR.balanced : AR.outOfBalance}</td></tr></tfoot></table></div>`);
  }
  if (sub === 'pnl') {
    const r = await api.get('/api/acc/reports/pnl' + qs);
    const block = (title, rows) => `<div class="panel" style="margin-bottom:16px"><div class="panel-head"><h3>${title}</h3></div><table class="tbl"><tbody>${rows.filter((x) => x.amount).map((x) => `<tr><td>${esc(x.number)} · ${esc(accName(x))}</td><td class="right num">${fmtMoney(x.amount)}</td></tr>`).join('') || `<tr><td class="muted">${AR.nothingRange}</td><td></td></tr>`}</tbody></table></div>`;
    return rtl(nav + `<div class="filters">${ccSel}${range}</div><div class="stats"><div class="stat"><div class="n num">${fmtMoney(r.totals.revenue)}</div><div class="l">${AR.revenue}</div></div><div class="stat"><div class="n num">${fmtMoney(r.totals.expenses)}</div><div class="l">${AR.expenses}</div></div><div class="stat"><div class="n num ${r.totals.net < 0 ? 'red' : 'gold'}">${fmtMoney(r.totals.net)}</div><div class="l">${r.totals.net < 0 ? AR.netLoss : AR.netProfit}</div></div></div>${block(AR.revenue, r.revenue)}${block(AR.expenses, r.expenses)}`);
  }
  return rtl(nav);
}
function entryForm(e) {
  const A = S.acc; const opts = A.accounts.filter((a) => a.level === 'detail' && a.active).map((a) => `<option value="${a.id}" data-cc="${esc(a.cc_type)}">${esc(a.number)} · ${esc(accName(a))}</option>`).join('');
  const line = (l = {}) => `<tr class="jl"><td><select class="select" name="account" aria-label="${AR.account}">${'<option value="">' + AR.account + '…</option>' + opts}</select></td><td><select class="select" name="cc" aria-label="${AR.costCenter}">${ccOptions('')}</select></td><td><input class="input" name="lmemo" value="${esc(l.memo || '')}" maxlength="200" placeholder="${L('اختياري', 'optional')}" aria-label="${L('بيان السطر', 'Line note')}"></td><td><input class="input num" name="debit" type="number" step="0.01" min="0" value="${l.debit || ''}" placeholder="0.00" aria-label="${AR.debit}"></td><td><input class="input num" name="credit" type="number" step="0.01" min="0" value="${l.credit || ''}" placeholder="0.00" aria-label="${AR.credit}"></td><td><button type="button" class="btn sm ghost danger" data-act="jl-del" aria-label="${L('حذف السطر', 'Remove line')}">✕</button></td></tr>`;
  const lines = (e ? e.lines : [{}, {}]).map(line).join('');
  return rtl(`<h2>${AR.entryTitle(e)}</h2><p class="lead">${AR.entryLead}</p>
    <form data-form="entry" data-id="${e ? e.id : ''}"><div class="two"><label class="field"><span>${AR.date}</span><input class="input" name="date" type="date" value="${e ? esc(e.date) : localDate()}" required></label><label class="field"><span>${AR.desc}</span><input class="input" name="memo" value="${e ? esc(e.memo) : ''}" placeholder="${AR.memoPh || ''}" required></label></div>
    <div class="jwrap"><table class="tbl jtable"><thead><tr><th>${AR.account}</th><th>${AR.costCenter}</th><th>${L('بيان السطر', 'Line note')}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th></th></tr></thead><tbody>${lines}</tbody><tfoot><tr><td colspan="3"><button type="button" class="btn sm" data-act="jl-add">${AR.addLine}</button></td><td class="right num" id="jl-dr">0.00</td><td class="right num" id="jl-cr">0.00</td><td id="jl-ok"></td></tr></tfoot></table></div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${e ? AR.saveChanges : AR.submit}</button></div></form>`);
}
// cost-center choices follow the account's rule: devices → the Medical Devices sector, project → projects, any → both, none → no cost center
const CC_KINDS = { devices: ['sector'], project: ['project'], any: ['sector', 'project'], none: [] };
const ccOptions = (type, sel) => { const kinds = type ? CC_KINDS[type] || [] : ['sector', 'project']; const list = S.acc.cost_centers.filter((c) => kinds.includes(c.kind));
  return (type === 'devices' ? '' : type === 'project' ? `<option value="">${L('— اختر مشروعاً —', '— choose a project —')}</option>` : `<option value="">${AR.noCC}</option>`) + list.map((c) => `<option value="${c.id}" ${String(sel) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join(''); };
function jlCC(row, keep) { const a = row.querySelector('[name=account]'), cc = row.querySelector('[name=cc]'); const type = a.value ? a.selectedOptions[0].dataset.cc : ''; const cur = keep ?? cc.value;
  cc.innerHTML = type === 'none' ? `<option value="">${AR.noCC}</option>` : ccOptions(type, cur); cc.disabled = type === 'none'; }
function jlRefresh() { const f = $('form[data-form=entry]'); if (!f) return; let dr = 0, cr = 0; $$('.jl', f).forEach((r) => { dr += Number(r.querySelector('[name=debit]').value) || 0; cr += Number(r.querySelector('[name=credit]').value) || 0; });
  $('#jl-dr').textContent = fmtMoney(dr); $('#jl-cr').textContent = fmtMoney(cr); const ok = $('#jl-ok'); ok.textContent = dr && Math.abs(dr - cr) < 0.005 ? AR.balanced : dr || cr ? AR.offBy(fmtMoney(Math.abs(dr - cr))) : ''; ok.className = dr && Math.abs(dr - cr) < 0.005 ? 'gold small' : 'red small'; }
function jlFill(form, e) { $$('.jl', form).forEach((r, i) => { const l = e.lines[i]; if (!l) return; r.querySelector('[name=account]').value = l.account_id; jlCC(r, l.cost_center_id || ''); }); jlRefresh(); }

// ---------------------------------------------------------------- documents, activity, setup
async function viewDocuments() {
  const d = await api.get('/api/documents');
  const upload = isOversight() ? `<div class="panel" style="margin-bottom:22px"><div class="panel-head"><h3>Share a document</h3><span class="muted small">Vendor lists, price sheets, resources</span></div>
    <form class="panel-body" data-form="upload-document"><div class="two"><label class="field"><span>Title</span><input class="input" name="title" placeholder="e.g. Approved vendor list 2026" required></label>
    <label class="field"><span>Who can see it</span><select class="select" name="department">${deptOptions('all', true)}</select></label></div>${dropzone('Drop the file here or click to choose', true)}<div class="form-error"></div>
    <div class="form-actions"><button class="btn primary" type="submit">Share document</button></div></form></div>` : '';
  return { eyebrow: 'Shared resources', title: 'Documents', sub: isOversight() ? 'Everything shared with the departments. Every view and download is recorded in the activity feed.' : 'Shared with your department by the coordinator and CEO.',
    html: `${upload}<div class="panel list">${d.documents.length ? d.documents.map((f) => fileRow(f, { scope: true })).join('') : empty('No documents shared yet')}</div>` };
}
async function viewActivity() {
  const u = new URLSearchParams(S.baseQ || ''); // the page's own ?query (kept while a project drawer is open over it)
  const dep = u.get('department') || '', docs = u.get('documents') === '1';
  const d = await api.get(`/api/activity?limit=300${dep ? '&department=' + dep : ''}${docs ? '&documents=1' : ''}`);
  return { eyebrow: 'Oversight', title: 'Activity feed', sub: 'Who did what, when — including every document opened or downloaded.',
    html: `<div class="filters"><select class="select" data-filter="department" aria-label="Department"><option value="">All departments</option>${deptOptions(dep)}</select>
      <label class="switch"><input type="checkbox" data-filter="documents" ${docs ? 'checked' : ''}> Document access only</label>
      <input class="input" data-filter="text" placeholder="Filter by name or text" aria-label="Filter by name or text"></div>
      <div class="panel list" id="activity-list">${d.activity.length ? d.activity.map(actRow).join('') : empty('Nothing recorded yet')}</div>` };
}
async function viewLogins(tab) {
  const d = await api.get('/api/logins');
  const EV = { login: ['Signed in', ''], logout: ['Signed out', 'muted'], failed: ['Wrong password', 'red'], pw_change_failed: ['Wrong current password', 'red'], signed_out_by_admin: ['Signed out by coordinator', 'muted'] };
  const online = d.sessions.filter((x) => x.last_seen && Date.now() - Date.parse(x.last_seen) < 5 * 60000).length;
  const tabs = [['signins', 'Sign-ins', d.logins.length], ['sessions', 'Signed in now', d.sessions.length]];
  const body = tab === 'sessions'
    ? `<div class="panel" style="overflow-x:auto"><table class="tbl"><thead><tr><th>Person</th><th>Device</th><th>Address</th><th>Signed in</th><th>Last active</th><th></th></tr></thead><tbody>
      ${d.sessions.map((x) => { const live = x.last_seen && Date.now() - Date.parse(x.last_seen) < 5 * 60000; return `<tr><td><span class="live ${live ? 'on' : ''}"></span>${esc(x.user_name)}<div class="tiny muted">${ROLE[x.user_role]}${x.department_name ? ' · ' + esc(x.department_name) : ''}</div></td><td>${esc(x.device || '—')}</td><td>${esc(x.ip || '—')}</td><td>${x.created_at ? ago(x.created_at) : '—'}</td><td>${live ? '<span class="gold">Online now</span>' : x.last_seen ? ago(x.last_seen) : '—'}</td><td class="right">${x.user_id === S.me.id ? '<span class="tiny muted">You</span>' : `<button class="btn sm ghost danger" data-act="kill-session" data-id="${esc(x.sid)}">Sign out</button>`}</td></tr>`; }).join('') || '<tr><td colspan="6" class="muted">No one is signed in.</td></tr>'}</tbody></table></div>`
    : `<div class="filters"><input class="input" data-filter="login-text" placeholder="Filter by name, device or address"><label class="switch"><input type="checkbox" data-filter="login-failed"> Wrong passwords only</label></div>
      <div class="panel" style="overflow-x:auto"><table class="tbl" id="login-table"><thead><tr><th>When</th><th>Person</th><th>What</th><th>Device</th><th>Address</th></tr></thead><tbody>
      ${d.logins.map((l) => `<tr data-ev="${esc(l.event)}"><td title="${l.created_at}">${new Date(l.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}<div class="tiny muted">${ago(l.created_at)}</div></td><td>${esc(l.user_name || l.email)}<div class="tiny muted">${l.user_name ? esc(l.email) : 'unknown account'}${l.department_name ? ' · ' + esc(l.department_name) : ''}</div></td><td class="${(EV[l.event] || [])[1] || ''}">${esc((EV[l.event] || [l.event])[0])}</td><td>${esc(l.device || '—')}</td><td>${esc(l.ip || '—')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No sign-ins recorded yet.</td></tr>'}</tbody></table></div>`;
  return { eyebrow: 'Oversight', title: 'Login activity', sub: `Who signed in, from which device and address — ${online} online now.`,
    html: `<div class="tabs">${tabs.map(([k, l, n]) => `<a class="tab ${tab === k ? 'active' : ''}" href="#/logins/${k}">${l}<span class="count">${n}</span></a>`).join('')}</div>${body}` };
}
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
        <div class="list">${S.templates.filter((t) => t.department_id === dp.id).map((t) => `<div class="item row"><span class="grow">${esc(t.name)}</span><button class="btn sm ghost danger" data-act="del-template" data-id="${t.id}" aria-label="Remove">✕</button></div>`).join('') || '<div class="empty small">No standard tasks yet.</div>'}</div>
        <form class="row" style="padding:10px 14px;border-top:1px solid var(--line)" data-form="add-template"><input type="hidden" name="department_id" value="${dp.id}"><input class="input grow" name="name" placeholder="New task, e.g. Site survey" required><button class="btn sm" type="submit">Add</button></form></div>`).join('')}</div>`;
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
    body = `<div class="cols half"><form class="panel" data-form="settings-email"><div class="panel-head"><h3>Company mail server (cPanel)</h3><span class="muted small">From cPanel → Email Accounts → Connect Devices</span></div><div class="panel-body">
        <p class="hint" style="margin:0 0 14px">In cPanel, open the mailbox you want DentFlow to send from (e.g. dentflow@mk-roots.com) → <b>Connect Devices</b> → copy the <b>Secure SSL/TLS Settings</b> shown there. Use that exact outgoing server name — it usually is not just “mail.mk-roots.com”.</p>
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

// ---------------------------------------------------------------- notifications
async function toggleNotifs(force) {
  const panel = $('#notif-panel'); if (!panel) return;
  const open = force !== undefined ? force : panel.classList.contains('hide');
  $('.bell')?.setAttribute('aria-expanded', String(open));
  if (!open) { panel.classList.add('hide'); return; }
  panel.classList.remove('hide'); panel.innerHTML = '<div class="empty">Loading…</div>';
  let d;
  try { d = await api.get('/api/notifications'); } catch (e) { panel.innerHTML = `<div class="panel-head"><h3>Notifications</h3><button class="btn sm ghost" data-act="notif-close">Close</button></div><div class="empty">Could not load notifications.<div class="small">${esc(e.message)}</div><button class="btn sm" style="margin-top:10px" data-act="notif-retry">Try again</button></div>`; return; }
  if (panel.classList.contains('hide')) return; // closed while loading
  panel.innerHTML = `<div class="panel-head"><h3>Notifications</h3><button class="btn sm ghost" data-act="notif-close">Close</button></div><div class="list">${d.notifications.length ? d.notifications.map((n) => `<a class="notif ${n.read ? '' : 'unread'}" href="${safeHref(n.link)}" data-act="notif-open"><span class="t">${esc(n.title)}</span>${n.body ? `<span class="b">${esc(n.body)}</span>` : ''}<span class="ago">${ago(n.created_at)}</span></a>`).join('') : '<div class="empty">You are all caught up.</div>'}</div>`;
  if (d.unread) { try { await api.post('/api/notifications/read', { all: true }); S.unread = 0; lastUnread = 0; setBell(0); } catch { /* stays unread; the next poll shows it again */ } }
}
const bellLabel = (n = S.unread) => (n ? `Notifications, ${n} unread` : 'Notifications');
function setBell(n) { const bell = $('.bell'); if (!bell) return; const b = bell.querySelector('.badge'); bell.setAttribute('aria-label', bellLabel(n));
  if (n) { if (b) b.textContent = n; else bell.insertAdjacentHTML('beforeend', `<span class="badge" aria-hidden="true">${n}</span>`); } else if (b) b.remove(); }
let lastUnread = null;
// someone is mid-edit: a typed-in form inside the page or the drawer, or the cursor sits in a field
const busyEditing = () => S.dirty || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);
function startPolling() {
  setInterval(async () => {
    if (!S.me || S.me.must_change_password || document.hidden) return;
    try {
      const d = await api.get('/api/notifications');
      if (lastUnread !== null && d.unread > lastUnread) { const n = d.notifications[0]; if (n) toast(n.title); if (busyEditing() || $('#modal-root').firstChild) refreshNote(true); else reload(); }
      lastUnread = d.unread; S.unread = d.unread; await syncMe();
      setBell(d.unread);
    } catch { /* offline; try again later */ }
  }, 15000);
}

// ---------------------------------------------------------------- actions (data-act) 
const fd = (form) => Object.fromEntries(new FormData(form).entries());
const basePath = () => '#/' + (S.baseParts || []).join('/') + (S.baseQ ? '?' + S.baseQ : '');
const wsProjects = () => (S.ws ? S.ws.projects : []).concat(S.proj && !(S.ws && S.ws.projects.some((p) => p.id === S.proj.project.id)) ? [S.proj.project] : []);
const projectOptions = (selected) => wsProjects().map((p) => `<option value="${p.id}" ${Number(selected) === p.id ? 'selected' : ''}>${esc(p.name)} — ${esc(p.doctor)}</option>`).join('');

const ACT = {
  go: (el) => go(el.dataset.to),
  logout: async () => { await api.post('/api/logout'); S.me = null; location.hash = ''; render(); },
  'rail-open': () => { S.railOpen = true; $('.rail')?.classList.add('open'); $('.rail-back')?.classList.remove('hide'); $('.rail .nav.active, .rail .nav')?.focus(); },
  'rail-close': () => { S.railOpen = false; $('.rail')?.classList.remove('open'); $('.rail-back')?.classList.add('hide'); },
  'notif-toggle': () => toggleNotifs(), 'notif-close': () => toggleNotifs(false), 'notif-open': () => toggleNotifs(false), 'notif-retry': () => toggleNotifs(true),
  'apply-refresh': () => { refreshNote(false); S.dirty = false; reload(); }, 'dismiss-refresh': () => refreshNote(false),
  'modal-close': () => closeModal(),
  'modal-back': (el, ev) => { if (ev.target === el) closeModal(); },
  'drawer-close': () => go(basePath()),
  'change-password': () => modal(`<h2>Change password</h2><form data-form="change-password"><label class="field"><span>Current password</span><input class="input" name="current" type="password" required></label><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" minlength="8" required></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  'new-project': (el) => modal(`<h2>New project</h2><p class="lead">Once created, the team can sign onto it and submit their work against it.</p><form data-form="add-project"><input type="hidden" name="department_id" value="${el.dataset.dept}">
    <label class="field"><span>Project name</span><input class="input" name="name" placeholder="e.g. Smile Clinic #204" required></label><label class="field"><span>Doctor</span><input class="input" name="doctor" placeholder="Dr. …"></label>
    <label class="field"><span>Details</span><textarea class="textarea" name="details" placeholder="Scope, materials, site address, anything the team needs to know"></textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Create project</button></div></form>`),
  'edit-project': () => { const p = S.proj.project; modal(`<h2>Edit project</h2><form data-form="edit-project"><label class="field"><span>Project name</span><input class="input" name="name" value="${esc(p.name)}" required></label><label class="field"><span>Doctor</span><input class="input" name="doctor" value="${esc(p.doctor)}"></label><label class="field"><span>Details</span><textarea class="textarea" name="details">${esc(p.details)}</textarea></label>
    <div class="form-error"></div><div class="form-actions">${isOversight() ? `<button class="btn ghost danger" type="button" data-act="archive-project">Archive</button>` : ''}<span class="grow"></span><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); },
  'archive-project': () => confirmModal('Archive this project?', 'It disappears from every list. The coordinator can restore it from the database later.', 'Archive', async () => { await api.patch(`/api/projects/${S.proj.project.id}`, { archived: 1 }); toast('Project archived'); go(basePath()); }, true),
  'set-phase': async (el) => { if (el.getAttribute('aria-disabled') === 'true' || el.classList.contains('current')) return; const pid = S.proj.project.id, phase = el.dataset.phase;
    const save = async () => { await api.patch(`/api/projects/${pid}`, { phase }); toast('Phase updated'); reload(); };
    if (phase === 'delivered') { // warns, never blocks: lists the checklist items whose latest submission is not verified
      const latest = (t) => S.proj.submissions.find((s) => s.template_id === t.id);
      const open = S.proj.templates.filter((t) => (latest(t) || {}).status !== 'verified').map((t) => esc(t.name));
      return confirmModal(`Mark ${esc(S.proj.project.name)} as Delivered?`, `${open.length ? `These checklist items are not verified yet: ${open.join(', ')}. ` : ''}Marketing is notified straight away and a walkthrough video is requested for this project.`, 'Mark delivered', save);
    }
    try { await save(); } catch (e) { toast(e.message, 'err'); } },
  sign: () => modal(`<h2>Sign onto ${esc(S.proj.project.name)}</h2><p class="lead">Your signature tells the coordinator and CEO you are working on this project.</p><form data-form="sign">${sigPad()}<div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Sign</button></div></form>`),
  unsign: () => confirmModal('Remove your signature?', 'You will no longer be listed as working on this project.', 'Remove', async () => { await api.del(`/api/projects/${S.proj.project.id}/sign`); toast('Signature removed'); reload(); }),
  'submit-task': (el) => { const name = el.dataset.name, tid = el.dataset.template; modal(`<h2>${name ? 'Submit ' + esc(name) : 'Add a submission'}</h2><p class="lead">${esc(S.proj.project.name)} · ${esc(S.proj.project.doctor)}. Sign to confirm this is your work; a lead will verify it.</p>
    <form data-form="submission"><input type="hidden" name="template_id" value="${tid || ''}">${name ? '' : `<label class="field"><span>What are you submitting?</span><input class="input" name="name" placeholder="e.g. Revised occlusal scheme" required></label>`}
    <label class="field"><span>Details for this submission</span><textarea class="textarea" name="details" placeholder="Material, shade, version, dimensions, notes"></textarea></label>
    <div class="field"><span>Attach a file (optional)</span>${dropzone('CAD, scan, PDF or photo')}</div><div class="field"><span>Your signature</span>${sigPad()}</div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Submit for verification</button></div></form>`, true); },
  verify: (el) => modal(`<h2>Verify this submission</h2><p class="lead">Confirm you have checked the actual work. The box turns gold and it counts as done.</p><form data-form="verify"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Note (optional)</span><input class="input" name="note" placeholder="e.g. Checked against the scan"></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Verify</button></div></form>`),
  return: (el) => modal(`<h2>Return for re-work</h2><form data-form="return"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>What needs to change?</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Return</button></div></form>`),
  'del-submission': (el) => confirmModal('Remove this submission?', 'This cannot be undone.', 'Remove', async () => { await api.del(`/api/submissions/${el.dataset.id}`); toast('Submission removed'); reload(); }, true),
  'add-level': () => modal(`<h2>Add level</h2><p class="lead">A stage of the work with its own progress bar and timeline.</p><form data-form="add-level"><label class="field"><span>Level name</span><input class="input" name="name" placeholder="e.g. MEP rough-in, Floor 2" required></label><div class="two"><label class="field"><span>Start date</span><input class="input" name="start_date" type="date"></label><label class="field"><span>End date</span><input class="input" name="end_date" type="date"></label></div><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Add level</button></div></form>`),
  'edit-level': (el) => { const l = S.proj.levels.find((x) => x.id === Number(el.dataset.id)); modal(`<h2>Edit timeline</h2><form data-form="edit-level"><input type="hidden" name="id" value="${l.id}"><label class="field"><span>Level name</span><input class="input" name="name" value="${esc(l.name)}" required></label><div class="two"><label class="field"><span>Start date</span><input class="input" name="start_date" type="date" value="${l.start_date || ''}"></label><label class="field"><span>End date</span><input class="input" name="end_date" type="date" value="${l.end_date || ''}"></label></div><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`); },
  'del-level': (el) => confirmModal('Remove this level?', 'Its progress history is removed with it.', 'Remove', async () => { await api.del(`/api/levels/${el.dataset.id}`); toast('Level removed'); reload(); }, true),
  'save-progress': async (el) => { const v = $(`input[data-level="${el.dataset.id}"]`).value; try { await api.patch(`/api/levels/${el.dataset.id}`, { progress: Number(v) }); toast('Progress saved'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'upload-paper': (el) => { const pid = el.dataset.project; modal(`<h2>Upload paper</h2><p class="lead">PDFs, photos, permits and site papers. Visible to your department, the coordinator and the CEO.</p><form data-form="upload-paper">
    <input type="hidden" name="department_id" value="${el.dataset.dept || ''}">
    ${pid ? `<input type="hidden" name="project_id" value="${pid}">` : `<label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions()}</select></label>`}
    <label class="field"><span>Title</span><input class="input" name="title" placeholder="e.g. Floor 2 electrical drawing, rev B" required></label>${dropzone('Drop the file here or click to choose', true)}
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Upload</button></div></form>`); },
  'new-request': (el) => { const from = Number(el.dataset.from), pid = el.dataset.project; const others = S.allDepts.filter((d) => d.id !== from); modal(`<h2>Request from another department</h2><p class="lead">Their lead and anyone you tag are notified. They accept, complete or decline it, and you are told either way.</p>
    <form data-form="add-request"><input type="hidden" name="from_department_id" value="${from}">
    <div class="two"><label class="field"><span>Ask</span><select class="select" name="to_department_id" data-load-users>${others.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Tag someone (optional)</span><select class="select" name="tagged_user_id" id="tag-select"><option value="">Anyone in the department</option></select></label></div>
    <label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions(pid)}</select></label>
    <label class="field"><span>What do you need?</span><input class="input" name="title" placeholder="e.g. Updated chair layout for floor 2" required></label>
    <label class="field"><span>Details</span><textarea class="textarea" name="details"></textarea></label><div class="field"><span>Urgency</span>${urgencyPicker(2)}</div>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Send request</button></div></form>`, true); loadTagUsers(); },
  'req-status': async (el) => { try { await api.patch(`/api/requests/${el.dataset.id}`, { status: el.dataset.status }); toast('Request ' + el.dataset.status); reload(); } catch (e) { toast(e.message, 'err'); } },
  'req-decline': (el) => modal(`<h2>Decline this request</h2><form data-form="req-decline"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>Why?</span><textarea class="textarea" name="response" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Decline</button></div></form>`),
  'new-problem': (el) => { const pid = el.dataset.project, did = el.dataset.dept; modal(`<h2>Report a problem</h2><p class="lead">The coordinator, the CEO and your lead are notified immediately. Set how urgent it is.</p><form data-form="add-problem">${pid ? `<input type="hidden" name="project_id" value="${pid}">` : `<input type="hidden" name="department_id" value="${did}"><label class="field"><span>Project (optional)</span><select class="select" name="project_id"><option value="">Not tied to a project</option>${projectOptions()}</select></label>`}
    <label class="field"><span>Problem</span><input class="input" name="title" placeholder="e.g. Compressor delivery delayed two weeks" required></label><label class="field"><span>Details</span><textarea class="textarea" name="details"></textarea></label>
    <div class="field"><span>Urgency</span>${urgencyPicker(3)}</div><label class="field"><span>Escalate to another department (optional)</span><select class="select" name="escalated_to_department_id"><option value="">No</option>${S.allDepts.filter((x) => String(x.id) !== String(did)).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Report</button></div></form>`); },
  'esc-resolve': (el) => modal(`<h2>Resolve this problem</h2><form data-form="esc-resolve"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>How was it resolved?</span><textarea class="textarea" name="resolution" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Mark resolved</button></div></form>`),
  'esc-reopen': async (el) => { try { await api.patch(`/api/escalations/${el.dataset.id}`, { status: 'open' }); toast('Problem reopened'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'file-del': (el) => confirmModal('Delete this file?', 'It is removed from the system for everyone.', 'Delete', async () => { await api.del(`/api/files/${el.dataset.id}`); toast('File deleted'); reload(); }, true),
  'photo-remove': () => confirmModal('Use the default photo?', 'Your uploaded sign-in photo will be removed.', 'Use default', async () => { await api.del('/api/branding/photo'); await loadBranding(); toast('Photo removed'); reload(); }, true),
  'logo-remove': () => confirmModal('Remove the logo?', 'The company initials will be shown instead until you upload another.', 'Remove', async () => { await api.del('/api/branding/logo'); await loadBranding(); toast('Logo removed'); reload(); }, true),
  'mkt-sub': (el) => { S.mktSub = el.dataset.sub; reload(); },
  'mkt-upload': (el) => mktUpload(el),
  'media-open': (el) => { const m = (S.media || {})[el.dataset.id]; if (!m) return; const src = `/api/mkt/media/${m.id}/view`;
    const player = m.kind === 'video' ? `<video controls autoplay preload="metadata" src="${src}" class="lb"></video>` : `<img src="${src}" class="lb" alt="">`;
    modal(`<div class="lbbox">${player}</div><div class="row between wrap" style="margin-top:12px"><div><div>${esc(m.title || m.original_name)}</div><div class="muted small">${esc(m.uploaded_by_name)} · ${ago(m.created_at)} · ${fmtSize(m.size)}</div></div><div class="row"><a class="btn sm" href="/api/mkt/media/${m.id}/download">Download</a>${canMktUI() || m.uploaded_by === S.me.id ? `<button class="btn sm ghost danger" data-act="media-del" data-id="${m.id}">Delete</button>` : ''}<button class="btn sm" data-act="modal-close">Close</button></div></div>`, true); $('#modal-root .modal').classList.add('lbmodal'); },
  'media-del': (el) => confirmModal('Delete this file?', 'It is removed for everyone. If it was the only file for a requested shot, the shot goes back to waiting.', 'Delete', async () => { await api.del(`/api/mkt/media/${el.dataset.id}`); toast('File deleted'); reload(); }, true),
  'shot-approve': async (el) => { try { await api.post(`/api/mkt/shots/${el.dataset.id}/review`, { decision: 'approve' }); toast('Approved'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'shot-reshoot': (el) => modal(`<h2>Ask for a reshoot</h2><p class="lead">The uploader and their department are told what to fix.</p><form data-form="shot-reshoot"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>What should change?</span><textarea class="textarea" name="note" placeholder="e.g. Too dark; shoot from the doorway so the whole wall is in frame" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Send request</button></div></form>`),
  'shot-del': (el) => confirmModal('Remove this shot?', 'Anything already uploaded for it moves to the project library.', 'Remove', async () => { await api.del(`/api/mkt/shots/${el.dataset.id}`); toast('Shot removed'); reload(); }, true),
  'shot-add': async (el) => { const d = await api.get(`/api/mkt/projects/${el.dataset.project}`); modal(`<h2>Add a shot</h2><p class="lead">Ask a department to capture something specific for ${esc(d.project.name)}.</p><form data-form="shot-add"><input type="hidden" name="project" value="${d.project.id}">
    <label class="field"><span>What do you need?</span><input class="input" name="title" placeholder="e.g. Reception desk from the entrance" required></label>
    <div class="two"><label class="field"><span>Type</span><select class="select" name="kind"><option value="photo">Photo</option><option value="video">Video</option></select></label><label class="field"><span>Moment</span><select class="select" name="stage">${['before', 'during', 'after', 'vests', 'design', 'other'].map((k) => `<option value="${k}" ${k === 'other' ? 'selected' : ''}>${{ before: 'Before', during: 'During', after: 'After', vests: 'Team in vests', design: 'Design', other: 'Other' }[k]}</option>`).join('')}</select></label></div>
    <label class="field"><span>Who captures it</span><select class="select" name="assigned_department_id"><option value="${d.project.department_id}">${esc(d.project.department_name)} (project team)</option>${d.departments.filter((x) => x.id !== d.project.department_id).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
    <label class="field"><span>Notes for them</span><textarea class="textarea" name="note" placeholder="Angle, what to include, what to avoid"></textarea></label><label class="switch" style="margin-bottom:6px"><input type="checkbox" name="required" checked> Required (counts toward the content progress)</label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Add shot</button></div></form>`); },
  'dev-add': () => modal(devForm(null)), 'dev-edit': (el) => modal(devForm(JSON.parse(el.dataset.dev))),
  'dev-del': (el) => confirmModal(`Delete ${esc(el.dataset.name)}?`, 'Its photos and videos are deleted with it.', 'Delete', async () => { await api.del(`/api/mkt/devices/${el.dataset.id}`); toast('Device deleted'); reload(); }, true),
  'ep-add': () => modal(epForm(null)), 'ep-edit': (el) => modal(epForm(JSON.parse(el.dataset.ep))),
  'ep-del': (el) => confirmModal(`Delete “${esc(el.dataset.name)}”?`, 'Its recordings and clips are deleted with it.', 'Delete', async () => { await api.del(`/api/mkt/episodes/${el.dataset.id}`); toast('Episode deleted'); reload(); }, true),
  'acc-sub': (el) => { S.accSub = el.dataset.sub; reload(); },
  'new-entry': async () => { if (!S.acc) S.acc = await api.get('/api/acc/accounts'); modal(entryForm(null), true); $('#modal-root .modal').classList.add('acc'); jlRefresh(); },
  'new-account': () => modal(rtl(`<h2>${AR.addAccount}</h2><p class="lead">${AR.addAcctLead}</p><form data-form="add-account"><div class="two"><label class="field"><span>${AR.numberLbl}</span><input class="input" name="number" placeholder="${AR.numPh || ''}" required></label><label class="field"><span>${AR.natureLbl}</span><select class="select" name="nature"><option value="">${AR.sameAsGroup}</option><option value="debit">${AR.debit}</option><option value="credit">${AR.credit}</option><option value="both">${AR.debit} / ${AR.credit}</option></select></label></div><label class="field"><span>${AR.nameAr}</span><input class="input" name="name" required></label><label class="field"><span>${AR.nameEn}</span><input class="input" name="name_en"></label><label class="field"><span>${AR.ccRule}</span><select class="select" name="cc_type"><option value="none">${AR.ccNone}</option><option value="devices">${AR.ccDevices}</option><option value="project">${AR.ccProject}</option><option value="any">${AR.ccAny}</option></select></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${AR.add}</button></div></form>`)),
  'acc-ledger-ar': async (el) => { const d = await api.get(`/api/acc/accounts/${el.dataset.id}/ledger`); modal(rtl(`<h2>${esc(d.account.number)} · ${esc(accName(d.account))}</h2><p class="lead">${AR.ledgerLead}</p><div class="panel" style="overflow-x:auto;max-height:60vh;overflow-y:auto"><table class="tbl"><thead><tr><th>${AR.date}</th><th>${AR.entryCol}</th><th class="right">${AR.debit}</th><th class="right">${AR.credit}</th><th class="right">${AR.running}</th></tr></thead><tbody>${d.rows.map((r) => `<tr><td>${accDate(r.date)}</td><td>#${r.entry_no} ${esc(r.entry_memo)}${r.cost_center_name ? `<div class="tiny muted">${esc(r.cost_center_name)}</div>` : ''}</td><td class="right num">${r.debit ? fmtMoney(r.debit) : ''}</td><td class="right num">${r.credit ? fmtMoney(r.credit) : ''}</td><td class="right num">${fmtMoney(r.running)}</td></tr>`).join('') || `<tr><td colspan="5" class="muted">${AR.noMovements}</td></tr>`}</tbody></table></div><div class="form-actions"><button class="btn" data-act="modal-close">${AR.close}</button></div>`), true); },
  'entry-return-ar': (el) => modal(rtl(`<h2>${AR.returnTitle}</h2><form data-form="entry-return"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>${AR.whatChange}</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn primary" type="submit">${AR.returnW}</button></div></form>`)),
  'entry-void-ar': (el) => modal(rtl(`<h2>${AR.voidTitle}</h2><p class="lead">${AR.voidLead}</p><form data-form="entry-void"><input type="hidden" name="id" value="${el.dataset.id}"><label class="field"><span>${AR.reason}</span><textarea class="textarea" name="note" required></textarea></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">${AR.cancel}</button><button class="btn danger" type="submit">${AR.voidW}</button></div></form>`)),
  'entry-edit': async (el) => { if (!S.acc) S.acc = await api.get('/api/acc/accounts'); const { entries } = await api.get('/api/acc/entries?status=draft'); const e = entries.find((x) => x.id === Number(el.dataset.id)); if (!e) return toast(L('القيد غير موجود', 'Entry not found'), 'err'); modal(entryForm(e), true); $('#modal-root .modal').classList.add('acc'); jlFill($('form[data-form=entry]'), e); },
  'jl-add': (el) => { const tb = el.closest('table').querySelector('tbody'); const row = tb.lastElementChild.cloneNode(true); row.querySelectorAll('input').forEach((i) => (i.value = '')); row.querySelector('[name=account]').value = ''; jlCC(row, ''); tb.appendChild(row); row.querySelector('[name=account]').focus(); },
  'jl-del': (el) => { const tb = el.closest('tbody'); if (tb.children.length > 2) el.closest('tr').remove(); jlRefresh(); },
  'entry-post': (el) => confirmModal(AR.postConfirmTitle, AR.postConfirmLead, AR.verifyPost, async () => { await api.post(`/api/acc/entries/${el.dataset.id}/post`); toast(L('تم ترحيل القيد', 'Entry posted')); reload(); }, false, { cancel: AR.cancel, rtl: true }),
  'entry-return': (el) => ACT['entry-return-ar'](el),
  'entry-void': (el) => ACT['entry-void-ar'](el),
  'entry-delete': (el) => confirmModal(AR.deleteDraftTitle, AR.deleteDraftLead, AR.deleteW, async () => { await api.del(`/api/acc/entries/${el.dataset.id}`); toast(L('تم حذف المسودة', 'Draft deleted')); reload(); }, true, { cancel: AR.cancel, rtl: true }),
  'acc-ledger': async (el) => ACT['acc-ledger-ar'](el),
  'new-user': () => modal(userForm(null)),
  'my-account': () => modal(`<h2>My account</h2><p class="lead">${esc(S.me.name)} · ${esc(S.me.email)}</p>
    <form data-form="my-prefs" style="margin-bottom:18px"><label class="switch"><input type="checkbox" name="email_notify" ${S.me.email_notify ? 'checked' : ''} onchange="this.form.requestSubmit()"> Email me my notifications</label></form>
    <form data-form="change-password"><h3 style="margin-bottom:12px">Change password</h3><label class="field"><span>Current password</span><input class="input" name="current" type="password" required></label><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" minlength="8" required></label><div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Close</button><button class="btn primary" type="submit">Save password</button></div></form>`),
  'new-log': (el) => modal(`<h2>Log a call or visit</h2><p class="lead">Recorded with your name and the time. The coordinator can see every entry.</p><form data-form="add-log"><input type="hidden" name="department_id" value="${el.dataset.dept}">
    <label class="field"><span>Type</span><select class="select" name="kind">${Object.entries(LOG_KIND).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
    <div class="two"><label class="field"><span>Who</span><input class="input" name="contact" placeholder="e.g. Dr. Mona Adel"></label><label class="field"><span>Phone</span><input class="input" name="phone" placeholder="+20 …"></label></div>
    <label class="field"><span>About</span><input class="input" name="subject" placeholder="e.g. Asked about the floor 2 timeline" required></label>
    <label class="field"><span>Notes</span><textarea class="textarea" name="notes" placeholder="What was said, what you did next"></textarea></label>
    <div class="form-error"></div><div class="form-actions"><button class="btn" type="button" data-act="modal-close">Cancel</button><button class="btn primary" type="submit">Save</button></div></form>`),
  'del-log': (el) => confirmModal('Delete this entry?', 'It is removed from the log.', 'Delete', async () => { await api.del(`/api/logs/${el.dataset.id}`); toast('Entry deleted'); reload(); }, true),
  'del-department': (el) => confirmModal(`Remove ${esc(el.dataset.name)}?`, 'If it has no people or history it is deleted. Otherwise it is hidden from everyone and its history is kept — you can restore it later.', 'Remove', async () => { const r = await api.del(`/api/departments/${el.dataset.id}`); await refreshMe(); toast(r.hidden ? 'Department hidden' : 'Department removed'); reload(); }, true),
  'restore-department': async (el) => { try { await api.patch(`/api/departments/${el.dataset.id}`, { active: 1 }); await refreshMe(); toast('Department restored'); reload(); } catch (e) { toast(e.message, 'err'); } },
  'test-email': async (el) => { el.disabled = true; try { const r = await api.post('/api/settings/test-email', {}); toast('Test email sent to ' + r.to); } catch (e) { toast(e.message, 'err'); } finally { el.disabled = false; } }, // no reload: it would wipe SMTP fields typed but not saved yet
  'run-backup': async (el) => { el.disabled = true; try { const r = await api.post('/api/backup/run'); toast('Backup done'); reload(); } catch (e) { toast(e.message, 'err'); el.disabled = false; } },
  'kill-session': (el) => confirmModal('Sign this device out?', 'They will need to sign in again on it.', 'Sign out', async () => { await api.del(`/api/sessions/${el.dataset.id}`); toast('Signed out'); reload(); }, true),
  'email-login': (el) => confirmModal(S.test ? `Make a new password for ${esc(el.dataset.name)}?` : `Email a new password to ${esc(el.dataset.name)}?`,
    S.test ? 'This is a test copy, so no email is sent. A new temporary password is made and shown on screen. Their old password stops working and they will choose a new one at sign-in.' : `A new temporary password is generated and sent to ${esc(el.dataset.email)}. Their old password stops working and they will choose a new one at sign-in.`,
    S.test ? 'Make password' : 'Send', async () => { const r = await api.post(`/api/users/${el.dataset.id}/send-login`, {});
      if (r.emailed === false && r.password) setTimeout(() => modal(`<h2>New password for ${esc(el.dataset.name)}</h2><p class="lead">No email was sent because this is a test copy. Give them this temporary password yourself:</p><p class="lead"><strong>${esc(r.password)}</strong></p><div class="form-actions"><button class="btn primary" data-act="modal-close">Done</button></div>`), 0); // opens after confirmModal has closed itself
      else toast('Sent to ' + r.sent_to); }), // a button, so it belongs in ACT (it sat in FORM and never ran)
  'edit-user': (el) => modal(userForm(JSON.parse(el.dataset.user))),
  'del-template': (el) => confirmModal('Remove this task?', 'Existing submissions keep their record; the task no longer appears on new checklists.', 'Remove', async () => { await api.del(`/api/templates/${el.dataset.id}`); await refreshMe(); toast('Task removed'); reload(); }, true),
};
async function loadTagUsers() {
  const sel = $('select[data-load-users]'), tag = $('#tag-select'); if (!sel || !tag) return;
  tag.innerHTML = '<option value="">Anyone in the department</option>';
  try { const { users } = await api.get('/api/users?department=' + sel.value); users.forEach((u) => tag.insertAdjacentHTML('beforeend', `<option value="${u.id}">${esc(u.name)} · ${ROLE[u.role]}</option>`)); } catch { /* ignore */ }
}

// ---------------------------------------------------------------- forms (data-form)
async function withFile(form, params) { const f = form.querySelector('input[type=file]'); const file = f && f.files[0]; if (!file) return null; return api.upload(file, params); }
const after = (msg, extra) => { closeModal(); if (msg) toast(msg); return extra ? extra() : reload(); };
const FORM = {
  login: async (f, d) => { await api.post('/api/login', d); location.hash = ''; setMe(await api.get('/api/me')); lastUnread = S.unread; render(); },
  'set-password': async (f, d) => { if (d.next !== d.again) throw new Error('The two passwords do not match.'); await api.post('/api/me/password', { next: d.next }); S.me.must_change_password = 0; toast('Password saved'); render(); },
  'change-password': async (f, d) => { await api.post('/api/me/password', d); after('Password changed', () => {}); },
  'my-prefs': async (f) => { const v = f.querySelector('[name=email_notify]').checked; await api.patch('/api/me', { email_notify: v ? 1 : 0 }); S.me.email_notify = v ? 1 : 0; toast(v ? 'Emails on' : 'Emails off'); },
  'add-log': async (f, d) => { await api.post('/api/logs', d); after('Saved to the log'); },
  'settings-email': async (f, d) => { d.smtp_strict = f.querySelector('[name=smtp_strict]').checked ? '0' : '1'; if (!d.smtp_pass) delete d.smtp_pass; await api.patch('/api/settings', d); toast('Saved'); reload(); },
  'settings-email2': async (f, d) => { const types = ['requests', 'problems', 'submissions', 'file_access', 'updates'].filter((k) => f.querySelector(`[name=type_${k}]`).checked); await api.patch('/api/settings', { email_domain: d.email_domain.replace(/^@/, ''), public_url: d.public_url, email_types: types.join(',') }); toast('Saved'); reload(); },
  'settings-backup': async (f, d) => { await api.patch('/api/settings', d); toast('Saved'); reload(); },
  'settings-access': async (f) => { await api.patch('/api/settings', { ceo_overview: f.querySelector('[name=ceo_overview]').checked ? '1' : '0' }); toast('Saved'); },
  'add-project': async (f, d) => { const r = await api.post('/api/projects', d); closeModal(); toast('Project created'); go(`#/project/${r.id}`); },
  'edit-project': async (f, d) => { await api.patch(`/api/projects/${S.proj.project.id}`, d); after('Project updated'); },
  sign: async (f) => { const pad = f.querySelector('.sigpad')._pad; if (pad.isEmpty()) throw new Error('Draw your signature first.'); await api.post(`/api/projects/${S.proj.project.id}/sign`, { signature: pad.dataURL() }); after('Signed on'); },
  submission: async (f, d) => {
    const pad = f.querySelector('.sigpad')._pad; if (pad.isEmpty()) throw new Error('Sign the submission before sending it.');
    const pid = S.proj.project.id; const up = await withFile(f, { kind: 'submission', project: pid });
    await api.post(`/api/projects/${pid}/submissions`, { template_id: d.template_id || null, name: d.name, details: d.details, file_id: up ? up.id : null, signature: pad.dataURL() });
    after('Submitted for verification');
  },
  verify: async (f, d) => { await api.post(`/api/submissions/${d.id}/verify`, { note: d.note }); after('Verified'); },
  return: async (f, d) => { await api.post(`/api/submissions/${d.id}/return`, { note: d.note }); after('Returned for re-work'); },
  'add-level': async (f, d) => { await api.post(`/api/projects/${S.proj.project.id}/levels`, d); after('Level added'); },
  'edit-level': async (f, d) => { await api.patch(`/api/levels/${d.id}`, d); after('Timeline saved'); },
  'upload-paper': async (f, d) => { const up = await withFile(f, { kind: 'paper', project: d.project_id || '', department: d.department_id || (S.proj ? S.proj.project.department_id : ''), title: d.title }); if (!up) throw new Error('Choose a file to upload.'); after('Paper uploaded'); },
  'upload-document': async (f, d) => { const up = await withFile(f, { kind: 'document', department: d.department, title: d.title }); if (!up) throw new Error('Choose a file to upload.'); f.reset(); toast('Document shared'); reload(); },
  'add-request': async (f, d) => { await api.post('/api/requests', d); after('Request sent'); },
  'req-decline': async (f, d) => { await api.patch(`/api/requests/${d.id}`, { status: 'declined', response: d.response }); after('Request declined'); },
  'add-problem': async (f, d) => { await api.post('/api/escalations', d); after('Problem reported'); },
  'esc-resolve': async (f, d) => { await api.patch(`/api/escalations/${d.id}`, { status: 'resolved', resolution: d.resolution }); after('Problem resolved'); },
  branding: async (f, d) => { await api.patch('/api/branding', d); await loadBranding(); toast('Saved'); reload(); },
  'branding-photo': async (f) => { const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose an image first.'); await api.upload(file, null, '/api/branding/photo'); await loadBranding(); toast('Photo updated'); reload(); },
  'branding-logo': async (f) => { const file = f.querySelector('input[type=file]').files[0]; if (!file) throw new Error('Choose an image first.'); await api.upload(file, null, '/api/branding/logo'); await loadBranding(); toast('Logo updated'); reload(); },
  entry: async (f, d) => { const lines = $$('.jl', f).map((r) => ({ account_id: r.querySelector('[name=account]').value, cost_center_id: r.querySelector('[name=cc]').value, memo: r.querySelector('[name=lmemo]').value.trim(), debit: r.querySelector('[name=debit]').value, credit: r.querySelector('[name=credit]').value }));
    const body = { date: d.date, memo: d.memo, lines }; const id = f.dataset.id;
    if (id) await api.patch(`/api/acc/entries/${id}`, body); else await api.post('/api/acc/entries', body);
    after(id ? L('تم تحديث القيد', 'Entry updated') : L('تم إرسال القيد للمراجعة', 'Entry submitted for verification')); },
  'entry-return': async (f, d) => { await api.post(`/api/acc/entries/${d.id}/return`, { note: d.note }); after(L('تم إرجاع القيد', 'Entry returned')); },
  'entry-void': async (f, d) => { await api.post(`/api/acc/entries/${d.id}/void`, { note: d.note }); after(L('تم إلغاء القيد', 'Entry voided')); },
  'add-account': async (f, d) => { await api.post('/api/acc/accounts', d); S.acc = null; after(L('تمت إضافة الحساب', 'Account added')); },
  'shot-add': async (f, d) => { await api.post(`/api/mkt/projects/${d.project}/shots`, { title: d.title, kind: d.kind, stage: d.stage, assigned_department_id: d.assigned_department_id, note: d.note, required: f.querySelector('[name=required]').checked ? 1 : 0 }); after('Shot added'); },
  'shot-reshoot': async (f, d) => { await api.post(`/api/mkt/shots/${d.id}/review`, { decision: 'reshoot', note: d.note }); after('Reshoot requested'); },
  'mkt-perm': async (f, d) => { await api.patch(`/api/mkt/projects/${d.project}/permission`, { permission: d.permission, note: d.note }); toast('Saved'); reload(); },
  dev: async (f, d) => { d.in_stock = f.querySelector('[name=in_stock]').checked ? 1 : 0; if (d.id) await api.patch(`/api/mkt/devices/${d.id}`, d); else await api.post('/api/mkt/devices', d); after(d.id ? 'Device saved' : 'Device added'); },
  ep: async (f, d) => { if (d.id) await api.patch(`/api/mkt/episodes/${d.id}`, d); else await api.post('/api/mkt/episodes', d); after(d.id ? 'Episode saved' : 'Episode added'); },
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
};

// ---------------------------------------------------------------- global event wiring
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  // A click on a button, link or field inside a clickable container (card, backdrop) belongs to that control, not the container.
  if (el !== ev.target && !el.matches('button,a') && ev.target.closest('button,a,input,select,textarea,label,form')) return;
  const fn = ACT[el.dataset.act]; if (!fn) return;
  if (el.tagName !== 'A') ev.preventDefault();
  fn(el, ev);
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('.urgency-pick button'); if (b) { const wrap = b.parentElement; $$('button', wrap).forEach((x) => x.classList.toggle('on', x === b)); wrap.nextElementSibling.value = b.dataset.u; return; }
  if (!ev.target.closest('#notif-panel, .bell') && $('#notif-panel') && !$('#notif-panel').classList.contains('hide')) toggleNotifs(false);
  if (S.railOpen && ev.target.closest('.rail a')) ACT['rail-close'](); // same-page links fire no hashchange
});
document.addEventListener('submit', async (ev) => {
  const f = ev.target; const name = f.dataset.form; if (!name || !FORM[name]) return; ev.preventDefault();
  const btn = f.querySelector('[type=submit]'), err = f.querySelector('.form-error'); if (err) err.textContent = '';
  try { if (btn) btn.disabled = true; await FORM[name](f, fd(f)); S.dirty = false; } catch (e) { if (err) { err.textContent = e.message; err.classList.remove('shake'); void err.offsetWidth; err.classList.add('shake'); err.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else toast(e.message, 'err'); } finally { if (btn) btn.disabled = false; }
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.matches('form select[name=role]')) { const wrap = t.closest('form').querySelector('[data-dept-field]'); if (wrap) wrap.classList.toggle('hide', t.value === 'admin' || t.value === 'ceo'); }
  if (t.matches('.dropzone input')) { const z = t.closest('.dropzone'), f = t.files[0]; z.querySelector('.txt').innerHTML = f ? `<span class="picked">${esc(f.name)}</span> · ${fmtSize(f.size)}` : 'Drop a file here or click to choose'; }
  if (t.matches('select[data-load-users]')) loadTagUsers();
  if (t.matches('form[data-form=entry] select[name=account]')) jlCC(t.closest('.jl'));
  if (t.matches('[data-filter=login-failed]')) { const v = ($('[data-filter=login-text]').value || '').toLowerCase(); $$('#login-table tbody tr').forEach((r) => r.classList.toggle('hide', (v && !r.textContent.toLowerCase().includes(v)) || (t.checked && r.dataset.ev !== 'failed'))); }
  if (t.matches('[data-mkt-status]')) { (async () => { try { await api.patch(`/api/mkt/${t.dataset.mktStatus === 'dev' ? 'devices' : 'episodes'}/${t.dataset.id}`, { status: t.value }); toast('Status updated'); } catch (e) { toast(e.message, 'err'); reload(); } })(); }
  if (t.matches('.seg input')) { $$('.seg label').forEach((l) => l.classList.toggle('on', l.contains(t) && t.checked)); }
  if (t.matches('[data-acc-cc]')) { S.accCC = t.value; reload(); }
  if (t.matches('[data-acc-from]')) { S.accFrom = t.value; reload(); }
  if (t.matches('[data-acc-to]')) { S.accTo = t.value; reload(); }
  if (t.matches('[data-filter=department]')) location.hash = `#/activity?department=${t.value}${$('[data-filter=documents]').checked ? '&documents=1' : ''}`;
  if (t.matches('[data-filter=documents]')) location.hash = `#/activity?department=${$('[data-filter=department]').value}${t.checked ? '&documents=1' : ''}`;
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.closest('form[data-form=entry]')) jlRefresh();
  if (t.matches('[data-filter=projects]')) projFilter();
  if (t.matches('input[data-level]')) { const btn = t.parentElement.querySelector('[data-act=save-progress]'); if (btn) btn.classList.remove('hide'); }
  if (t.matches('[data-filter=login-text]') || t.matches('[data-filter=login-failed]')) { const v = ($('[data-filter=login-text]').value || '').toLowerCase(), f = $('[data-filter=login-failed]').checked; $$('#login-table tbody tr').forEach((r) => r.classList.toggle('hide', (v && !r.textContent.toLowerCase().includes(v)) || (f && r.dataset.ev !== 'failed'))); }
  if (t.matches('[data-filter=text]')) { const v = t.value.toLowerCase(); $$('#activity-list .act').forEach((r) => r.classList.toggle('hide', v && !r.textContent.toLowerCase().includes(v))); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Tab') return trapTab(ev);
  // clickable cards and rows (role=link) open with Enter or Space, like a link
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[data-act][role=link]')) { ev.preventDefault(); const fn = ACT[ev.target.dataset.act]; if (fn) fn(ev.target, ev); return; }
  if (ev.key === 'Escape') { if ($('#modal-root').firstChild) closeModal(); else if ($('#notif-panel') && !$('#notif-panel').classList.contains('hide')) { toggleNotifs(false); $('.bell')?.focus(); } else if (S.railOpen) { ACT['rail-close'](); $('.menu-btn')?.focus(); } else if ($('#drawer-root').firstChild) go(basePath()); }
});
// edits not yet saved: auto-refresh waits (see startPolling) instead of wiping them
const markDirty = (ev) => { const t = ev.target; if (t.closest && (t.closest('#app form, #drawer-root form') || t.matches('input[data-level]'))) S.dirty = true; };
document.addEventListener('input', markDirty); document.addEventListener('change', markDirty);
['dragover', 'dragleave', 'drop'].forEach((t) => document.addEventListener(t, (ev) => { const z = ev.target.closest && ev.target.closest('.dropzone'); if (!z) return; ev.preventDefault(); z.classList.toggle('over', t === 'dragover'); if (t === 'drop' && ev.dataTransfer.files[0]) { const inp = z.querySelector('input'); inp.files = ev.dataTransfer.files; inp.dispatchEvent(new Event('change', { bubbles: true })); } }));

// ---------------------------------------------------------------- boot
// On a test copy the server says so (test: true). The page then carries a fixed TEST COPY strip and "TEST · " before the title.
async function loadBranding() { try { S.branding = await api.get('/api/branding'); S.test = !!S.branding.test; document.title = `${S.test ? 'TEST · ' : ''}${S.branding.name} · DentFlow`; document.body.classList.toggle('has-test-strip', S.test); } catch { /* keep defaults */ } }
const initials = () => { const w = S.branding.name.trim().split(/\s+/); return (w[0].length <= 3 && w[0] === w[0].toUpperCase() ? w[0] : w.map((x) => x[0]).join('').slice(0, 2)).toUpperCase() || 'MK'; };
const brandHtml = () => { const w = S.branding.name.trim().split(/\s+/); const first = w[0] || 'MK', rest = w.slice(1).join(' ');
  return `<a class="brand" href="#/" aria-label="${esc(S.branding.name)}">${S.branding.logo || S.branding.name.trim().toLowerCase() === 'mk roots' ? `<img src="${esc(S.branding.logo || 'logo.png')}" alt="${esc(S.branding.name)}">` : `<span class="mark"><span class="mk">${esc(first.toUpperCase())}</span>${rest ? `<span class="roots">${esc(rest.toUpperCase())}</span>` : ''}<span class="tk">${esc((S.branding.tagline || 'DentFlow').toUpperCase())}</span></span>`}</a>`; };
(async function boot() {
  await loadBranding();
  try { setMe(await api.get('/api/me')); lastUnread = S.unread; } catch { S.me = null; }
  tagEntry(); render(); startPolling();
})();
