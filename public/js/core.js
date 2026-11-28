/* DentFlow core: shared state, the server API, routing, the registries every area fills in, modal/toast/drawer helpers,
   the global delegated event wiring and boot(). core.js never imports an area module: areas register into
   VIEWS (pages), ACT (data-act buttons), FORM (data-form submits), UI (shell and drawer builders) and HOOKS. */
import { esc, pickLang, icon, appTitle } from './format.js';

export const APP_VERSION = '1.2.0';

// ---------------------------------------------------------------- registries
export const VIEWS = {}; // VIEWS[name] = async (a, b) => ({ title, html, actions?, after?, fullPage?, eyebrow?, sub?, topClass? })
export const ACT = {}; // ACT[name] = (el, ev) => …   for [data-act=name]
export const FORM = {}; // FORM[name] = async (form, data) => …   for form[data-form=name]
export const UI = {}; // shellHtml(out, parts), testStripHtml(), signinView(), passwordView(), tabArrows(root) (shell.js); openProject(id, tab, silent) (projects.js)
export const HOOKS = {}; // leaveFinance() (finance.js), afterRender() (shell.js), signinUnmount() (signin.js: stops the sign-in page's clock, streak and listeners),
// isCloudExpiry(res, err), handleExpiry(kind), clearExpiry() (access.js: sign-in loss, see sessionEnded),
// majorAlerts(root) (notifications.js, C7: called after every drawing of the page or the drawer with what was drawn, and with null when
// nobody is signed in; it watches the rows now drawn, which count as opened once really looked at (ruling R5), and keeps the banner and menu count current),
// watchOpened(el, type, id) (notifications.js, R5: the shared "opened" helper), seenRedrawn(root) (requests.js, C8: focus back on an open "Seen by" button),
// bgMotion() (background.js, C6: the "Background animation" switch changed; the light moves or stands still at once)

// ---------------------------------------------------------------- utilities
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const TOOTH = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M20 10 C 12 10, 8 18, 9 27 C 10 36, 16 40, 17 50 C 17.5 56, 22 58, 24 52 L 27 40 C 28 36, 36 36, 37 40 L 40 52 C 42 58, 46.5 56, 47 50 C 48 40, 54 36, 55 27 C 56 18, 52 10, 44 10 C 38 10, 36 13, 32 13 C 28 13, 26 10, 20 10 Z"/></svg>`;
export const empty = (title, sub) => `<div class="empty">${TOOTH}<div class="empty-title">${title}</div>${sub ? `<div>${sub}</div>` : ''}</div>`;

// ---------------------------------------------------------------- state
// Shared mutable state lives here and only here (modules never reassign an imported binding).
export const S = { branding: { name: 'MK Roots', tagline: 'Medical turnkey projects', logo: '' }, me: null, leaveWarn: '', dirtyForms: new Set(), depts: [], allDepts: [], templates: [], unread: 0, lastUnread: null, baseParts: null, ws: null, proj: null, projTab: 'overview', railOpen: false, notifOpen: false, scrollMap: {}, popNav: false, navSeq: 0, expired: null, otherUser: false, uploading: 0, seenOpen: new Set(), seenFocus: null }; // expired: 'cloud' | 'session' while the sign-in banner shows (polling pauses); otherUser: see otherUserBlock; uploading: big uploads in progress (upload.js); seenOpen / seenFocus: the open "Seen by" lists ('type:id') and the one whose button had the focus (requests.js, C8 fix round M3)
export const isOversight = () => !!S.me && (S.me.role === 'admin' || S.me.role === 'ceo');
export const seesOv = () => !!S.me && !!S.me.sees_overview;
export const isAdmin = () => !!S.me && S.me.role === 'admin';
export const MODULE_INFO = { projects: ['Projects', 'Project cards; the team signs on to each one'], tasks_board: ['Tasks & time', 'The lead sends tasks to the team; each has a clock, a submit and a lead review'], tasks: ['Submissions', 'The verified checklist inside each project'], levels: ['Levels & timelines', 'Progress % per stage, with dates you set'],
  papers: ['Papers', 'Project papers: PDFs, photos and site papers, under Papers'], requests: ['Requests', 'Ask other departments for things, with urgency'], problems: ['Problems', 'Report and escalate blockers'],
  log: ['Calls & visits', 'Log phone calls, visits and papers received'], documents: ['Shared documents', 'Department and company documents from the coordinator and CEO, under Papers'], team: ['Team', 'Who is in the department; shown once two people work there'],
  accounting: ['Finance', 'Company income, expenses, profit and purchase orders'],
  inventory: ['Inventory', 'Stock levels, stock movements and orders sent to Finance'],
  marketing: ['Content', 'Project pipeline, capture plans with review, photo and video library, trading devices and podcast'],
  shots: ['Photo requests', 'Photos and videos Marketing asks your team to capture on your projects'],
  sales_crm: ['Sales CRM', 'Clinic accounts, the leads that come in, and the devices each lead registers'],
  eng_devices: ['Devices', 'Every device installed at a clinic: doctor, specifications, install date, warranty, service and support'],
  // Installation 1.6 (spec 3.6): switched on for no department until the coordinator does it in Setup → Departments & tools
  inst_jobs: ['Jobs', 'Service, repair, installation, warranty-check and site-visit jobs: checks, plans for approval, visits and the doctor\'s sign-off'],
  inst_register: ['Clinics & devices', 'Clinics, devices, warranties, service due, histories, papers and the import of old devices'],
  inst_intake: ['Service calls', 'Pass a doctor\'s call to Installation and follow the calls your department sent'] };
// C10: Documents lives inside Papers. Installation (14.3): Jobs and Clinics & devices first, so Installation lands on Jobs; Service calls after
// Calls & visits, so Reception's landing tab stays Calls & visits once Service calls is on.
export const TAB_ORDER = ['inst_jobs', 'inst_register', 'inventory', 'projects', 'sales_crm', 'eng_devices', 'tasks_board', 'accounting', 'marketing', 'shots', 'log', 'inst_intake', 'requests', 'problems', 'papers', 'team'];
export const modsOf = (id) => (S.allDepts.find((d) => d.id === Number(id)) || {}).modules || [];
export const deptOf = (id) => S.allDepts.find((d) => d.id === id) || { name: 'Unknown', color: '#888' };
export const canFinUI = () => !!S.me && (isOversight() || modsOf(S.me.department_id).includes('accounting'));
export const canInventoryUI = () => !!S.me && (isOversight() || modsOf(S.me.department_id).includes('inventory'));
// expenses: everyone may send one; the dashboard inside it (all expenses, totals by product) is the lead's and the coordinator's
// (the server decides: a member only ever receives their own entries).
export const canExpensesUI = () => !!S.me;
export const canMktUI = () => !!S.me && (isOversight() || modsOf(S.me.department_id).includes('marketing'));
// Where each person lands (spec 7.2): the coordinator on the Overview, everyone else on their department's main tool. Accounting and Marketing
// come first (their department's main tool is its own page), then the standard tab order; a department added later follows the same rule.
export const LANDING_ORDER = ['accounting', 'marketing', ...TAB_ORDER.filter((m) => m !== 'accounting' && m !== 'marketing')];
// C3 (Task A7): the Team tool shows only in a department with two or more active people. The server counts them (team_count, leads plus
// members) and sends the number with the department; the coordinator and CEO see the same rule, and the coordinator manages people in Setup → People.
// `modules` itself stays as saved in Setup. toolsOf() is the list of tools a department actually shows, and landing never picks a hidden one.
export const teamShown = (dep) => !!dep && (dep.modules || []).includes('team') && Number(dep.team_count) > 1;
// C10 (Task A8): Documents and Papers are one place called Papers. Its tab shows when the Papers tool (project papers) or the Documents tool
// (department and company documents) is on; the two switches stay separate in Setup and in the stored list (1.1 reads them), and decide
// which filters the Papers page offers (papersPage, dept.js).
// Installation (Task 4 review I-2): its tools show only while the server says Installation is on (features 'inst': Jobs on in a department).
export const toolsOf = (dep) => { const inst = (S.features || []).includes('inst'); const l = ((dep && dep.modules) || []).filter((m) => (m !== 'team' || teamShown(dep)) && (inst || !m.startsWith('inst_')));
  return l.includes('documents') && !l.includes('papers') ? l.map((m) => (m === 'documents' ? 'papers' : m)) : l.filter((m) => m !== 'documents'); };
export const firstToolOf = (dep) => LANDING_ORDER.find((m) => toolsOf(dep).includes(m)) || ''; // '' = nothing to show yet
export const firstTool = (deptId) => {
  const tool = firstToolOf(S.allDepts.find((d) => d.id === Number(deptId)));
  return tool === 'accounting' ? 'finance' : tool;
};
// a department with the Levels tool opens its projects on Levels (site and installation work is tracked there), the others on Overview
export const projectDefaultTab = (deptId) => (modsOf(deptId).includes('levels') ? 'levels' : 'overview');
export const homeParts = () => {
  if (seesOv()) return ['overview'];
  const id = isOversight() ? (S.depts[0] || {}).id : S.me.department_id;
  return id == null ? ['papers'] : ['dept', String(id), firstTool(id)].filter(Boolean);
};
// C10 (Task A8): the addresses that moved. The old Documents page and a department's Documents tab (also stored in notification links)
// become Papers with show=documents (the page picks Department or Company documents); '#/papers' is the company-wide page for the
// coordinator and CEO and everyone else's own department's Papers tab. Returns the address to show instead, or null.
export function movedAddress(parts, query) {
  const qs = new URLSearchParams(query); const docs = () => { if (!qs.has('show')) qs.set('show', 'documents'); };
  const tail = () => (String(qs) ? '?' + qs : '');
  if (parts[0] === 'documents') { docs(); return '#/papers' + tail(); }
  if (parts[0] === 'dept' && parts[2] === 'documents') { docs(); return `#/dept/${parts[1]}/papers${tail()}`; }
  if (parts[0] === 'papers' && !isOversight() && S.me.department_id != null) return `#/dept/${S.me.department_id}/papers${tail()}`;
  return null;
}
export const parseHash = () => (location.hash || '').split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean);
export const hashQuery = () => (location.hash || '').split('?')[1] || '';
export const basePath = () => '#/' + (S.baseParts || []).join('/') + (S.baseQ ? '?' + S.baseQ : '');
export const go = (hash) => { if (location.hash === hash) render(); else if (leaveGuarded()) askLeave(hash); else location.hash = hash; }; // unsaved changes: ask first (see leaveGuard)
// True when the screen in front of the person is an Arabic accounting screen (journal, accounts, reports, the Finance page in Arabic, the project Finance tab, or an accounting dialog).
export const onAccountingScreen = () => !!document.querySelector('.ar, .fin[dir="rtl"]');

// ---------------------------------------------------------------- api (api.upload is added by upload.js)
// Sign-in loss (17.19 "Access expiry", Review Focus 3). access.js (wired through HOOKS, never imported here) tells an expired cloud sign-in
// (Cloudflare Access in front answered instead of DentFlow) from DentFlow's own ended session, and shows the banner or reloads.
// expiredError(kind): runs HOOKS.handleExpiry(kind) and returns the error to throw. It is marked as already shown: the banner says it.
export const EXPIRED_TEXT = { cloud: 'Your secure sign-in has expired', session: 'You were signed out.' };
export function expiredError(kind) { HOOKS.handleExpiry?.(kind); return Object.assign(new Error(EXPIRED_TEXT[kind]), { toasted: true, expired: kind }); }
// A DentFlow 401: the session ended (the 14-day expiry, the coordinator ended it, or the server lost its sessions). Someone with a dialog open
// or in the middle of typing keeps everything: the sticky "You were signed out." banner shows instead of the sign-in page. Otherwise the
// 1.1 behaviour: the sign-in page. Returns the error to throw.
export function sessionEnded() {
  if (S.me && HOOKS.handleExpiry && (busyEditing() || $('#modal-root').firstChild)) return expiredError('session');
  HOOKS.clearExpiry?.(); S.me = null; render(); return new Error('Please sign in.');
}
// No answer at all (the connection dropped; not an expired sign-in): plain words instead of the browser's own "Failed to fetch" / "Load failed"
// (final review M4), in Arabic on an Arabic accounting screen. Anything else that was thrown is passed on as it is.
export const OFFLINE_TEXT = { en: 'Could not reach Roots. Check the connection and try again.', ar: 'تعذّر الوصول إلى Roots. تحقّق من الاتصال وحاول مرة أخرى.' };
export const offlineError = (e) => (e instanceof TypeError ? Object.assign(new Error(OFFLINE_TEXT[!S.accEn && onAccountingScreen() ? 'ar' : 'en']), { offline: true, cause: e }) : e);
// Another person signed in in another tab while the banner showed (access.js): until this page reloads, nothing is sent, so this screen
// never saves under their sign-in. Returns the error to throw, or null.
export const otherUserBlock = () => (S.otherUser ? Object.assign(new Error(EXPIRED_TEXT.session), { toasted: true, expired: 'session' }) : null);
export const api = {
  async req(method, url, body, headers) { // headers (optional): extra request headers, e.g. an Idempotency-Key (Installation 1.6)
    const blocked = otherUserBlock(); if (blocked) throw blocked;
    // redirect:'manual': a redirect (Access sending the request to its sign-in page) comes back as an opaqueredirect instead of being followed
    const opt = { method, headers: { ...(headers || {}), 'X-Requested-With': 'XMLHttpRequest' }, redirect: 'manual' };
    if (body !== undefined) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    let r;
    try { r = await fetch(url, opt); } catch (e) { if (HOOKS.isCloudExpiry && await HOOKS.isCloudExpiry(null, e)) throw expiredError('cloud'); throw offlineError(e); }
    if (HOOKS.isCloudExpiry && await HOOKS.isCloudExpiry(r)) throw expiredError('cloud');
    let data = null; try { data = await r.json(); } catch { /* not json */ }
    if (r.status === 401 && !url.endsWith('/login')) throw sessionEnded();
    if (!r.ok) { const e = new Error(data && data.error ? pickLang(data.error, !S.accEn && onAccountingScreen()) : 'Something went wrong.'); e.status = r.status; e.data = data; throw e; } // e.data: the whole reply (e.g. department_id)
    return data;
  },
  get: (u) => api.req('GET', u), post: (u, b, h) => api.req('POST', u, b ?? {}, h), patch: (u, b) => api.req('PATCH', u, b), del: (u) => api.req('DELETE', u),
};

// What "your access" means: role, department, tools (each department's switched-on modules) and Overview access. Nothing else: names, counts,
// the notification number or a password change must never raise the "access updated" message.
export const meSig = (d) => JSON.stringify([d.user.role, d.user.department_id, !!d.user.sees_overview, d.departments.map((x) => [x.id, x.modules.join(',')]), (d.features || []).join(',')]);
// A page left open through an update: /api/me names the running version. When it differs from this page's own, the "New updates" note
// appears once (Refresh then reloads the whole page, so the new files are fetched).
function checkVersion(d) { if (d && d.version && d.version !== APP_VERSION && S.staleSeen !== d.version) { S.staleSeen = d.version; S.stale = true; refreshNote(true); } }
// Someone typing or with a dialog open is not redrawn under (final review M1): the "New updates" note shows instead, and its Refresh redraws
// the whole screen (S.accessStale), so a page the new access no longer allows is left the usual way.
export async function syncMe() { try { const d = await api.get('/api/me'); checkVersion(d); S.instVisitDepts = d.inst_visit_depts || []; S.instVisitOwn = !!d.inst_visit_dept; if (S.meSig && meSig(d) !== S.meSig) { setMe(d); toast('Your access was updated by the coordinator');
  if (busyEditing() || $('#modal-root').firstChild) { S.accessStale = true; refreshNote(true); }
  else { S.autoDraw = { at: performance.now(), hash: location.hash }; render(); } } } catch { /* offline, or signed out */ } } // re-review 4: nobody asked for this drawing (notifications.js, F7)
export function setMe(d) { S.meSig = meSig(d); S.me = d.user; S.depts = d.departments; S.allDepts = d.all_departments; S.templates = d.templates; S.unread = d.unread; S.uploadLimitMB = d.upload_limit_mb || 200; S.mediaLimitMB = d.media_limit_mb || 1024; S.features = d.features || []; S.instVisitDepts = d.inst_visit_depts || []; S.instVisitOwn = !!d.inst_visit_dept; } // features: ['inst'] while Installation is switched on; instVisitDepts: the departments whose projects carry the site-visit tag (Task 13)
export async function refreshMe() { try { setMe(await api.get('/api/me')); } catch { /* ignore */ } }

// ---------------------------------------------------------------- routing
export async function render() {
  const app = $('#app');
  const popped = S.popNav; S.popNav = false; // Back/Forward restores the scroll position saved for that page; a link or a typed address starts at the top
  // Signed out (or the first sign-in's choose-a-password page). When that page is already showing, nothing happens: boot renders
  // twice, sign-out renders and then fires a hashchange, a late 401 renders again, and none of them may wipe what was typed.
  if (!S.me || S.me.must_change_password) {
    HOOKS.majorAlerts?.(null); // no urgent banner on the sign-in pages
    const view = S.me ? 'password' : 'login';
    if ($(`#app .signin-page[data-view="${view}"]`)) return;
    closeDrawer(); closeModal();
    app.innerHTML = S.me ? UI.passwordView() : UI.signinView();
    const page = $('#app .signin-page');
    // with a mouse the first field has the cursor; on a touch phone it does not, so the keyboard stays down (spec 6.2)
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) page.querySelector('input:not([type=hidden]):not([hidden])')?.focus({ preventScroll: true });
    // the clock, the light sweep and the streak are decoration: a missing or broken signin.js never stops anyone signing in.
    // mount() stops any earlier copy first; a signed-in render stops it through HOOKS.signinUnmount.
    import('./signin.js').then((m) => { HOOKS.signinUnmount = m.unmount; m.mount(page, { skipIntro: view === 'password' }); }).catch(() => {});
    return;
  }
  HOOKS.signinUnmount?.(); // signed in: the sign-in page's clock, streak and listeners stop
  // C10: an old Documents address (a bookmark, or a notification link stored before 1.2) is replaced by its Papers address, so Back and
  // Reload show the new one. At most twice: '#/documents' -> '#/papers?show=documents' -> a member's own department's Papers tab.
  for (let i = 0, to; i < 2 && (to = movedAddress(parseHash(), hashQuery())); i++) history.replaceState(null, '', to);
  const parts = parseHash();
  const home = homeParts();
  if (parts[0] === 'project') {
    if (!$('#app .shell') || S.accessStale) await renderView(S.baseParts || home);
    UI.openProject(Number(parts[1]), parts[2]); // no tab in the address: the drawer picks its own opening tab (Levels for departments with that tool)
    return;
  }
  closeDrawer();
  let p = parts.length ? parts : home;
  if (!parts.length) history.replaceState(null, '', '#/' + home.join('/')); // the opening page shows its own address (Back never returns to a bare "#/")
  if (!isOversight()) {
    const ok = (p[0] === 'dept' && Number(p[1]) === S.me.department_id) || p[0] === 'papers' || p[0] === 'expenses' || (p[0] === 'mkt' && canMktUI()) || (p[0] === 'finance' && canFinUI()) || (p[0] === 'inventory' && canInventoryUI()); // '#/papers' stays only for someone without a department
    if (!ok) { p = home; history.replaceState(null, '', '#/' + home.join('/')); }
  } else if (!seesOv() && ['overview', 'activity', 'logins'].includes(p[0])) { p = home; history.replaceState(null, '', '#/' + home.join('/')); }
  else if (p[0] === 'setup' && !isAdmin() && p[1] && p[1] !== 'tasks') p = ['setup'];
  const moved = (S.baseParts || []).join('/') !== p.join('/'); // a different page or tab; opening or closing the drawer keeps the place
  S.baseParts = p; S.baseQ = parts.length ? hashQuery() : '';
  await renderView(p);
  if (popped) window.scrollTo(0, S.scrollMap[location.hash] || 0); else if (moved) window.scrollTo(0, 0);
  tagEntry(); // a redirect above replaced the entry's state
}
export async function renderView(parts) {
  const [view, a, b] = parts;
  let out;
  const seq = S.viewSeq = (S.viewSeq || 0) + 1; // final review F1: only the newest drawing is put on screen (an older one still loading is dropped)
  const meP = api.get('/api/me').catch(() => null); // fresh department counts for the rail and the Overview strip, fetched alongside the page
  if (view !== 'finance') HOOKS.leaveFinance?.();
  try {
    out = Object.hasOwn(VIEWS, view) ? await VIEWS[view](a, b) : { title: 'Not found', html: empty('That page does not exist.') };
  } catch (e) { out = { title: 'Could not load', html: empty('Could not load this page.', esc(e.message)) }; }
  const md = await meP; if (!S.me || seq !== S.viewSeq) return;
  if (md) { checkVersion(md); if (S.meSig && meSig(md) !== S.meSig) { setMe(md); toast('Your access was updated by the coordinator'); return render(); } setMe(md); }
  S.leaveWarn = out.leaveWarn || ''; // a page that saves as a whole names itself here; unsaved changes on it are guarded (see leaveGuard)
  S.accessStale = false; // the shell and the page are drawn with the current access
  $('#app').innerHTML = out.fullPage ? UI.testStripHtml() + out.html : UI.shellHtml(out, parts);
  if (out.after) out.after();
  HOOKS.afterRender?.();
  HOOKS.majorAlerts?.($('#app'));
  if (S.refocusTo) { $(`#app [data-to="${CSS.escape(S.refocusTo)}"]`)?.focus(); S.refocusTo = null; } // back to the card the drawer was opened from
}
export async function reload() { if (S.me && !$('#modal-root').firstChild) { discardEdits(); if (!S.stale) refreshNote(false); if ($('#drawer-root').firstChild && S.proj) UI.openProject(S.proj.project.id, S.projTab, true); if (S.baseParts) renderView(S.baseParts); } }
try { history.scrollRestoration = 'manual'; } catch { /* older browsers keep their own restoring */ }
// Browsers fire popstate for Back/Forward and also for a followed link or a typed #address. Every history entry we have shown carries a tag
// in its state, so only a return to a tagged entry counts as Back/Forward.
export const tagEntry = () => { try { if (!(history.state && history.state.df)) history.replaceState({ df: ++S.navSeq }, ''); } catch { /* the address bar is not ours to tag */ } };
window.addEventListener('popstate', (ev) => { S.popNav = !!(ev.state && ev.state.df); });
// Leaving a page that saves as a whole (it returned leaveWarn, e.g. Setup → Departments & tools) with unsaved changes (S.dirty) asks first
// (spec 17.16). Nothing ever moves history by itself:
//  - an in-app link or go() is held back before it happens (no history entry is made) and the question opens;
//  - the browser's Back or Forward (or a typed #address) has already moved: the guarded address is pushed back once, without redrawing,
//    so everything typed stays and the page behind keeps its entry; then the question opens.
// Leave goes to the address the person was heading to. Closing or reloading the tab gets the browser's own prompt.
// Only typing in a form of that page counts (final review M11): a Levels change in a project drawer opened over it is the drawer's own
// (dropped with its "Not saved" note, as on every page), so it never asks about the page underneath.
export const leaveGuarded = () => !!(S.me && S.dirty && S.leaveWarn && [...S.dirtyForms].some((f) => f.isConnected && !!f.closest('#app')));
// The one wording of the question, also asked by on-page actions that would redraw the page (Remove, Restore, Add department).
export const confirmLeave = (onOk, okLabel = 'Leave') => confirmModal('Unsaved changes', `You have unsaved changes in ${esc(S.leaveWarn || 'this page')}. Leave without saving?`, okLabel, onOk, true, { cancel: 'Stay' });
export const discardEdits = () => { S.dirty = false; S.dirtyForms.clear(); };
const askLeave = (to) => confirmLeave(() => {
  discardEdits(); S.baseParts = null; // the confirm's own reload() then has no page to redraw; the move below draws the new one
  location.hash = to;
});
function leaveGuard(ev) {
  if (!leaveGuarded()) return false;
  const to = location.hash;
  S.popNav = false;
  try { history.pushState({ df: ++S.navSeq }, '', ev.oldURL); } catch { /* the address could not be put back: still ask, and stay on this page */ }
  askLeave(to);
  return true;
}
// in-app links: asked about before the browser moves, so no history entry is made for a move that does not happen
document.addEventListener('click', (ev) => {
  if (!leaveGuarded() || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
  const a = ev.target.closest && ev.target.closest('a[href^="#"]'); if (!a || a.target) return;
  const to = a.getAttribute('href'); if (to === location.hash) return;
  ev.preventDefault(); askLeave(to); // only the move is held back; other handlers (closing the phone menu, say) still run
}, true);
window.addEventListener('beforeunload', (ev) => { if (leaveGuarded() || S.uploading > 0) { ev.preventDefault(); ev.returnValue = ''; } }); // a big upload in pieces would be lost too
window.addEventListener('hashchange', (ev) => { if (leaveGuard(ev)) return;
  try { S.scrollMap[new URL(ev.oldURL).hash] = window.scrollY; } catch { /* no old address to remember */ }
  tagEntry(); discardEdits(); if (!S.stale) refreshNote(false); if (S.railOpen) ACT['rail-close'](); render(); }); // a "new version" note stays: moving about does not fetch the new files
// "New updates" note shown instead of re-rendering while someone is typing in a form
export function refreshNote(show) { let el = $('#refresh-note'); if (!show) { if (el) el.remove(); return; } if (el) return; el = document.createElement('div'); el.id = 'refresh-note'; el.className = 'toast action';
  el.innerHTML = '<span>New updates</span><button type="button" class="btn sm" data-act="apply-refresh">Refresh</button><button type="button" class="btn sm quiet" data-act="dismiss-refresh" aria-label="Dismiss">' + icon('x') + '</button>'; $('#toast-root').appendChild(el); }
// someone is mid-edit: a typed-in form inside the page or the drawer, the cursor sits in a field, or a big upload is going up in pieces
// (so an ended sign-in shows the banner and the upload waits, instead of a reload or the sign-in page dropping it)
export const busyEditing = () => S.dirty || S.uploading > 0 || /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName);

// ---------------------------------------------------------------- modal, toast, drawer
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const focusBack = (el) => { if (el && el.isConnected && el.focus) try { el.focus(); } catch { /* gone */ } };
// aria-modal of the open dialog and drawer: "false" while a banner outside them must stay reachable for assistive tech (the sign-in banner,
// access.js, or the urgent-alert banner, notifications.js); syncModal() applies it to whatever is open when a banner comes or goes.
export const modalAria = () => String(!(S.expired || $('#major-alert')));
export function syncModal() { for (const d of $$('#modal-root [role=dialog], #drawer-root [role=dialog]')) d.setAttribute('aria-modal', modalAria()); }
export function modal(html, wide) {
  const root = $('#modal-root'); if (!root.firstChild) S.modalOpener = document.activeElement;
  root.innerHTML = `<div class="modal-back" data-act="modal-back"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="${modalAria()}" tabindex="-1">${html}</div></div>`; // not modal to assistive tech while a banner shows, so the banner stays reachable
  const m = $('.modal', root), h = $('h2', m); if (h) { h.id = 'modal-title'; m.setAttribute('aria-labelledby', 'modal-title'); }
  setTimeout(() => ($('input:not([type=hidden]),textarea,select', m) || $(FOCUSABLE, m) || m).focus(), 30);
}
export function closeModal() { const was = !!$('#modal-root').firstChild; $('#modal-root').innerHTML = ''; if (was) { focusBack(S.modalOpener); S.modalOpener = null; } }
export function closeDrawer() { const was = !!$('#drawer-root').firstChild; $('#drawer-root').innerHTML = ''; S.proj = null; S.projSeq = (S.projSeq || 0) + 1; /* a project still loading is not drawn after this (projects.js openProject) */ if (was) { const o = S.drawerOpener; S.refocusTo = o && o.dataset ? o.dataset.to : null; focusBack(o); S.drawerOpener = null; } }
// toast(msg, kind) -> the toast element. Bottom-right (bottom-centre on phones), newest on top, at most 3 at once: the oldest success
// goes first and an error is never pushed out unread; the "New updates" note is not counted and never pushed out (ruling F19).
// A success fades after 4 s; an error stays until closed, and closing it puts the focus back where it was (or on the page).
const TOAST_MAX = 3, TOAST_MS = 4000;
const dropToast = (el) => { if (!el.isConnected) return; el.classList.add('leaving'); setTimeout(() => el.remove(), 150); };
export function toast(msg, kind = 'ok') {
  const root = $('#toast-root'), el = document.createElement('div'); el.className = 'toast ' + kind; el.dir = 'auto';
  if (kind === 'err') { el._back = document.activeElement; el.setAttribute('role', 'alert'); el.innerHTML = `<span></span><button type="button" class="btn sm quiet" data-act="toast-close" aria-label="Close">${icon('x')}</button>`; el.firstChild.textContent = msg; }
  else { el.textContent = msg; setTimeout(() => dropToast(el), TOAST_MS - 150); } // the fade ends at 4 s
  root.appendChild(el);
  const shown = $$('.toast:not(#refresh-note)', root), oks = shown.filter((t) => !t.classList.contains('err'));
  for (let n = shown.length; n > TOAST_MAX && oks.length; n--) oks.shift().remove();
  return el;
}
// The error toast for a caught error. An error already shown (e.toasted: the sign-in banner, api.upload's size check) is not shown twice.
export function errToast(e) { if (e && e.toasted) return; toast((e && e.message) || 'Something went wrong.', 'err'); }
// keep Tab inside the open dialog (modal first, then the project drawer). While the sign-in banner (access.js) or the urgent-alert banner
// (notifications.js, C7) shows, their buttons join the cycle: the sign-in banner first, then the dialog, then the urgent banner, so a keyboard
// user reaches "Sign in again" or "Open" without closing the dialog. From the dialog itself (a drawer holds the focus when it opens) or from
// outside the cycle, Tab goes to the dialog's first control; an urgent alert never changes where a dialog's Tab order starts.
const visible = (x) => x.offsetParent !== null;
function trapTab(ev) { const box = $('#modal-root .modal') || $('#drawer-root .drawer'); if (!box) return;
  const ab = $('#access-banner'), ma = $('#major-alert');
  if (ab || ma) {
    const inBox = $$(FOCUSABLE, box).filter(visible);
    const f = [...(ab ? $$(FOCUSABLE, ab).filter(visible) : []), ...inBox, ...(ma ? $$(FOCUSABLE, ma).filter(visible) : [])], a = document.activeElement; if (!f.length) return;
    const i = f.indexOf(a); ev.preventDefault();
    (i < 0 ? (ev.shiftKey ? f[f.length - 1] : (inBox[0] || f[0])) : f[(i + (ev.shiftKey ? -1 : 1) + f.length) % f.length]).focus();
    return;
  }
  const f = $$(FOCUSABLE, box).filter((x) => x.offsetParent !== null); if (!f.length) { ev.preventDefault(); box.focus(); return; }
  const first = f[0], last = f[f.length - 1], a = document.activeElement;
  if (!box.contains(a)) { ev.preventDefault(); first.focus(); } else if (ev.shiftKey && (a === first || a === box)) { ev.preventDefault(); last.focus(); } else if (!ev.shiftKey && a === last) { ev.preventDefault(); first.focus(); } }
// title and lead are HTML: callers esc() anything a person typed. opts: { cancel: label, wrap: (html) => html } (accounting passes its rtl wrapper)
export function confirmModal(title, lead, okLabel, onOk, danger, opts = {}) {
  const body = `<h2>${title}</h2><p class="lead">${lead}</p><div class="form-actions"><button class="btn" data-act="modal-close">${opts.cancel || 'Cancel'}</button><button class="btn ${danger ? 'danger' : 'primary'}" id="confirm-ok">${okLabel}</button></div>`;
  modal(opts.wrap ? opts.wrap(body) : body);
  $('#confirm-ok').onclick = async (ev) => { ev.currentTarget.disabled = true; try { await onOk(); closeModal(); reload(); } catch (e) { errToast(e); const b = $('#confirm-ok'); if (b) b.disabled = false; } }; // reload after closing: reload() is a no-op while a modal is open
}
// after a form: close the dialog, say what happened, then refresh (or run `extra` instead)
export const after = (msg, extra) => { closeModal(); if (msg) toast(msg); return extra ? extra() : reload(); };
export const fd = (form) => Object.fromEntries(new FormData(form).entries());

Object.assign(ACT, {
  go: (el) => go(el.dataset.to),
  // a new version needs the new files: a whole-page reload. Unsaved changes on a guarded page are asked about first.
  'apply-refresh': () => { const go = () => { discardEdits(); if (S.stale) { location.reload(); return; } refreshNote(false); if (S.accessStale) render(); else reload(); }; if (leaveGuarded()) confirmLeave(go); else go(); },
  'dismiss-refresh': () => { S.stale = false; refreshNote(false); },
  'modal-close': () => closeModal(),
  'modal-back': (el, ev) => { if (ev.target === el && !S.expired) closeModal(); }, // a stray click beside the dialog never drops it while the sign-in banner shows
  'drawer-close': (el) => { if (S.expired && el.classList.contains('drawer-back')) return; go(basePath()); }, // the backdrop is inert while the sign-in banner shows
  'toast-close': (el) => { const t = el.closest('.toast'); if (!t) return; const back = t._back; t.remove();
    const main = $('#app .content') || $('#app'); if (back && back.isConnected && back !== document.body) focusBack(back); else if (main) { if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1'); main.focus(); } },
});

// ---------------------------------------------------------------- global event wiring (areas add their own change/input listeners)
// Runs one data-act handler. While it is still working, a second click or tap on the same element is ignored (data-busy="1", aria-busy),
// so an impatient double-click on Accept, Mark all read, Verify & post and the like sends one request, never two (Review Focus 4).
// The handler starts in this same tick, so preventDefault() inside it still works. A thrown error becomes an error toast.
export async function runAct(name, el, ev) {
  const fn = ACT[name]; if (!fn) return;
  if (el.dataset.busy === '1') return;
  el.dataset.busy = '1'; el.setAttribute('aria-busy', 'true');
  try { await fn(el, ev); }
  catch (e) { console.error('[act]', name, e); if (S.me) errToast(e); } // e.toasted: already shown (e.g. api.upload's size check, the sign-in banner)
  finally { delete el.dataset.busy; el.removeAttribute('aria-busy'); }
}
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]'); if (!el) return;
  // A click on a button, link or field inside a clickable container (card, backdrop) belongs to that control, not the container.
  if (el !== ev.target && !el.matches('button,a') && ev.target.closest('button,a,input,select,textarea,label,form')) return;
  if (!ACT[el.dataset.act]) return;
  if (el.tagName !== 'A') ev.preventDefault();
  runAct(el.dataset.act, el, ev);
});
// The one submit handler (the sign-in page has no other, so a sign-in is never posted twice). The button is off while the form
// is sent (an impatient second Enter or click sends nothing), the form is aria-busy, and the sign-in button says "Signing in…".
// On a sign-in page or dialog error the empty required fields are marked aria-invalid, so screen readers hear which one is missing, and
// the cursor goes to the first of them (or back to the password after a refused password, even when the button was clicked).
const FIELD_PAGES = '.signin-page, #modal-root';
document.addEventListener('submit', async (ev) => {
  const f = ev.target; const name = f.dataset.form; if (!name || !FORM[name]) return; ev.preventDefault();
  const btn = f.querySelector('[type=submit]'), err = f.querySelector('.form-error');
  if (btn && btn.disabled) return; // still sending the first one
  if (err) err.textContent = '';
  const label = btn ? btn.textContent : '';
  try {
    if (btn) { btn.disabled = true; if (name === 'login') btn.textContent = 'Signing in…'; }
    f.setAttribute('aria-busy', 'true');
    if ((await FORM[name](f, fd(f))) !== false) settleDirty(f); // false: nothing saved yet (it asks first), so the typing stays guarded (re-review 5)
  } catch (e) {
    if (f.closest(FIELD_PAGES)) { // the sign-in pages and dialog forms: a refused form marks its empty required fields and the cursor goes to the first one
      for (const i of f.querySelectorAll('input[required], textarea[required], select[required]')) i.setAttribute('aria-invalid', String(!i.value.trim()));
      (f.querySelector('[aria-invalid="true"]') || f.querySelector('[name=password], [name=current], [name=next]'))?.focus();
    }
    if (e && e.toasted) { /* already shown as a toast */ } else if (err) { err.textContent = e.message; err.classList.remove('shake'); void err.offsetWidth; err.classList.add('shake'); err.scrollIntoView({ block: 'center', behavior: 'smooth' }); } else errToast(e);
  } finally { if (btn) { btn.disabled = false; if (name === 'login') btn.textContent = label; } f.removeAttribute('aria-busy'); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Tab') return trapTab(ev);
  // clickable cards and rows (role=link) open with Enter or Space, like a link
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('[data-act][role=link]')) { ev.preventDefault(); runAct(ev.target.dataset.act, ev.target, ev); return; }
  // While the sign-in banner shows, Escape never closes a dialog or the drawer: what was typed in it is the work the banner protects.
  if (ev.key === 'Escape' && S.expired && ($('#modal-root').firstChild || $('#drawer-root').firstChild)) return;
  if (ev.key === 'Escape') { if ($('#modal-root').firstChild) closeModal(); else if ($('#notif-panel') && !$('#notif-panel').classList.contains('hide')) { ACT['notif-close'](); $('.bell')?.focus(); } else if (S.railOpen) { ACT['rail-close'](); $('.menu-btn')?.focus(); } else if ($('#drawer-root').firstChild) go(basePath()); }
});
// edits not yet saved: auto-refresh waits (see startPolling) instead of wiping them
// S.dirtyForms remembers which page or drawer forms hold the typing, so saving one form (or a dialog such as My account) does not wipe out
// the unsaved state of another (the Departments page under it).
const markDirty = (ev) => { const t = ev.target; if (!t.closest) return; const f = t.closest('#app form, #drawer-root form'); if (f) S.dirtyForms.add(f); if (f || t.matches('input[data-level]')) S.dirty = true; };
function settleDirty(f) {
  S.dirtyForms.delete(f);
  for (const x of S.dirtyForms) if (!x.isConnected) S.dirtyForms.delete(x); // redrawn away
  if (!S.dirtyForms.size && !f.closest('#modal-root')) S.dirty = false; // a dialog's form never cleans the page under it
}
// True while a given page form holds unsaved typing.
export const formDirty = (name) => S.dirty && [...S.dirtyForms].some((x) => x.isConnected && x.dataset.form === name);
document.addEventListener('input', markDirty); document.addEventListener('change', markDirty);
// a field marked as missing is no longer missing once something is typed into it
document.addEventListener('input', (ev) => { const t = ev.target; if (t.matches && t.matches('[aria-invalid="true"]') && t.closest(FIELD_PAGES)) t.setAttribute('aria-invalid', 'false'); });

// ---------------------------------------------------------------- boot
// On a test copy the server says so (test: true). The page then carries a fixed TEST COPY strip and "TEST · " before the title.
export async function loadBranding() { try { S.branding = await api.get('/api/branding'); S.test = !!S.branding.test; document.title = appTitle(S.branding.name, S.test); document.body.classList.toggle('has-test-strip', S.test); } catch { /* keep defaults */ } }
// An email link opens /?go=<encoded hash> (spec 17.19). Only an in-app screen ('#/…') is followed; anything else (javascript:, //elsewhere)
// is ignored. Either way the address loses its ?go=, so Reload and Back show the plain screen address.
export function takeGo() {
  try {
    const p = new URLSearchParams(location.search); if (!p.has('go')) return;
    const h = p.get('go') || '';
    history.replaceState(null, '', location.pathname + (/^#\/[^\s]*$/.test(h) ? h : location.hash));
  } catch { /* leave the address as it is */ }
}
export async function boot() {
  window.DF_BOOTED = true; // every module loaded; /js/boot-guard.js stays quiet
  takeGo();
  await loadBranding();
  try { setMe(await api.get('/api/me')); S.lastUnread = S.unread; } catch { S.me = null; }
  tagEntry(); render();
}
