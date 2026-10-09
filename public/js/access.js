/* DentFlow sign-in loss (spec 9, 17.19 "Access expiry", Review Focus 3). Two ways to lose the sign-in while the app is open:
   - cloud: from Stage 2 Cloudflare Access sits in front of DentFlow and its 7-day sign-in runs out. Access then answers instead of DentFlow
     (a redirect to its sign-in page, or a 401/403). DentFlow marks every one of its own /api replies with X-DentFlow: 1, so a reply
     without it, or an opaqueredirect, is Access. A failed connection counts only when a small probe of /api/me confirms it.
     It never happens on the laptop (nothing sits in front there).
   - session: DentFlow's own session ended (core.js sessionEnded()).
   Nobody loses what they typed. A page at rest reloads (Access then shows its sign-in), at most once a minute (sessionStorage
   df_expiry_reload_at). With a dialog open or typing under way, a sticky banner shows instead; its "Sign in again (opens a new tab)"
   button opens DentFlow in a new tab. Notification polling pauses while the banner shows (S.expired). Coming back to this tab (focus,
   or the tab becoming visible) asks /api/me again: once the person is signed in again the banner goes and polling resumes, and the
   dialog is still there to send.
   Wired into core.js through HOOKS (core.js never imports this module); upload.js and marketing.js import it directly. */
import { S, ACT, HOOKS, $, busyEditing, render, setMe, EXPIRED_TEXT, expiredError, sessionEnded, otherUserBlock, offlineError } from './core.js';

const RELOAD_KEY = 'df_expiry_reload_at', RELOAD_GAP_MS = 60000;
const HELP = 'What you typed is still here.';

const ours = (res) => res.headers.get('X-DentFlow') === '1';
// Access answered, not DentFlow: a redirect (fetch with redirect:'manual' sees an opaqueredirect), or a 401/403 DentFlow did not mark.
const cloudReply = (res) => res.type === 'opaqueredirect' || ((res.status === 401 || res.status === 403) && !ours(res));

// The one probe: GET /api/me without following redirects. It passes the same-origin checks (a GET). Every upload asks it first
// (upload.js gateUpload), and so do a failed connection, a failed XHR upload and every piece of a big upload that got no answer.
// -> { state: 'ok', data } signed in | 'signed-out' DentFlow's 401 | 'cloud' Access answered | 'offline' no answer at all | 'other'
export async function probe() {
  let r;
  try { r = await fetch('/api/me', { redirect: 'manual', cache: 'no-store', headers: { 'X-Requested-With': 'XMLHttpRequest' } }); } catch { return { state: 'offline' }; }
  if (cloudReply(r)) return { state: 'cloud' };
  if (r.status === 401) return { state: 'signed-out' };
  if (r.ok) { let data = null; try { data = await r.json(); } catch { /* not json */ } return data && data.user ? { state: 'ok', data } : { state: 'other' }; }
  return { state: 'other' };
}

// True for an opaqueredirect, a 401 or 403 without X-DentFlow, or a TypeError (a failed fetch) that the probe confirms.
export async function isCloudExpiry(res, err) {
  if (res) return cloudReply(res);
  return err instanceof TypeError && (await probe()).state === 'cloud';
}

const editing = () => busyEditing() || !!$('#modal-root').firstChild;
// One reload per 60 s at most. sessionStorage can throw (private mode, storage off): then no reload at all, the banner instead.
function mayReload() {
  try {
    const now = Date.now(), at = Number(sessionStorage.getItem(RELOAD_KEY)) || 0;
    if (at && Math.abs(now - at) < RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(now));
    return true;
  } catch { return false; }
}

export function handleExpiry(kind) {
  if (kind === 'cloud' && !editing() && mayReload()) { location.reload(); return; }
  showBanner(kind);
}

// While the banner shows:
//  - body.has-access-banner moves the page, the rail, the topbar, the drawer and dialogs below it (shell.css), so it covers no title;
//  - an open dialog or drawer is not aria-modal, so assistive tech can reach the banner (core.js keeps Tab cycling through the banner's
//    button and the dialog, and Escape or a click beside the dialog does not close it);
//  - the line "What you typed is still here." shows only when something typed is there: a dialog is open or a form holds unsaved changes
//    (body.access-banner-help gives the banner its taller phone layout).
const setModal = (on) => { for (const d of document.querySelectorAll('#modal-root [role=dialog], #drawer-root [role=dialog]')) d.setAttribute('aria-modal', String(on)); };
function syncHelp() {
  const b = $('#access-banner'); if (!b) return;
  const show = !!($('#modal-root').firstChild || S.dirty);
  b.querySelector('.ab-help').hidden = !show; document.body.classList.toggle('access-banner-help', show);
}
function showBanner(kind) {
  S.expired = kind; // notifications.js and the Setup backup poll ask nothing while this is set
  let b = $('#access-banner');
  if (!b) {
    b = document.createElement('div'); b.id = 'access-banner'; b.setAttribute('role', 'alert');
    b.innerHTML = '<div class="ab-text"><span class="ab-msg"></span> <span class="ab-help"></span></div><button type="button" class="btn sm" data-act="access-signin">Sign in again (opens a new tab)</button>';
    b.querySelector('.ab-help').textContent = HELP;
    document.body.appendChild(b); document.body.classList.add('has-access-banner'); setModal(false);
  }
  if (b.dataset.kind !== kind) { b.dataset.kind = kind; b.querySelector('.ab-msg').textContent = EXPIRED_TEXT[kind]; } // unchanged text is not announced again
  syncHelp();
}
function clearExpiry() {
  S.expired = null; S.otherUser = false;
  const b = $('#access-banner'); if (!b) return;
  b.remove(); document.body.classList.remove('has-access-banner', 'access-banner-help'); setModal(true);
}
// a dialog opened or closed, or typing started, while the banner shows: the second line follows
new MutationObserver(syncHelp).observe($('#modal-root'), { childList: true });
document.addEventListener('input', syncHelp);

// Back in this tab: has the person signed in again (in the tab the button opened)?
let checking = false;
async function recheck() {
  if (!S.expired || checking) return;
  checking = true;
  try {
    const p = await probe();
    if (p.state === 'cloud') showBanner('cloud');
    else if (p.state === 'signed-out') {
      // Access is fine again but DentFlow's own session is gone: the same rule as any DentFlow 401
      if (S.expired === 'cloud') { clearExpiry(); sessionEnded(); }
    } else if (p.state === 'ok') {
      const was = S.me;
      // Someone else signed in: nothing typed here may be sent as them. The page reloads. The banner stays and every request stays
      // blocked (S.otherUser, core.js) until it does, so a reload cancelled at the browser's "Leave site?" never leaves this person's
      // screen saving under the other person's sign-in.
      if (was && p.data.user.id !== was.id) { S.otherUser = true; showBanner('session'); location.reload(); return; }
      clearExpiry(); setMe(p.data); // polling resumes on its next tick; an open dialog can now be sent
      if (!was) render(); // the sign-in page was showing: the app opens
    }
  } finally { checking = false; }
}
window.addEventListener('focus', recheck);
document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });

Object.assign(HOOKS, { isCloudExpiry, handleExpiry, clearExpiry });
Object.assign(ACT, { 'access-signin': () => { window.open('/'); } });

// For a fetch that cannot go through api.req (a raw body, such as a thumbnail): no redirects followed, and Access answering is handled.
export async function guardedFetch(url, opt = {}) {
  const blocked = otherUserBlock(); if (blocked) throw blocked;
  const o = { ...opt, redirect: 'manual', headers: { 'X-Requested-With': 'XMLHttpRequest', ...(opt.headers || {}) } };
  let r;
  try { r = await fetch(url, o); } catch (e) { if (await isCloudExpiry(null, e)) throw expiredError('cloud'); throw offlineError(e); }
  if (cloudReply(r)) throw expiredError('cloud');
  if (r.status === 401) throw sessionEnded();
  return r;
}
