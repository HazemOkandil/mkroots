/* DentFlow notifications: the bell, the panel (Unread / All, mark one, mark all), and the 15-second polling. */
import { S, ACT, api, $, toast, reload, refreshNote, busyEditing, syncMe, go } from './core.js';
import { esc, safeHref, ago } from './format.js';

const OTHER_DEPT = 'This project belongs to another department';
let filter = 'unread'; // 'unread' | 'all': what the open panel shows
let busy = false;      // one write at a time: an impatient second click sends nothing

const head = (extra = '') => `<div class="panel-head"><h3>Notifications</h3><div class="row gap-8">${extra}<button class="btn sm quiet" data-act="notif-close">Close</button></div></div>`;
// A notification that points to a page this person cannot open has no address at all (nothing to middle-click or open in a new tab): it is a
// focusable link-like row that marks itself read and says "This project belongs to another department" (spec 7.1, no dead ends).
const item = (n) => `<a class="notif ${n.read ? '' : 'unread'}" ${n.can_open === false ? 'role="link" tabindex="0"' : `href="${safeHref(n.link)}"`} data-act="notif-open" data-id="${Number(n.id)}" data-open="${n.can_open === false ? '0' : '1'}"><span class="t" dir="auto">${esc(n.title)}</span>${n.body ? `<span class="b" dir="auto">${esc(n.body)}</span>` : ''}<span class="ago">${ago(n.created_at)}</span></a>`;

function drawPanel(panel, d) {
  const tab = (f, label, count) => `<button type="button" class="tab ${filter === f ? 'active' : ''}" data-act="notif-filter" data-filter="${f}" aria-pressed="${filter === f}">${label}${count !== undefined ? `<span class="count">${count}</span>` : ''}</button>`;
  const empty = filter === 'unread' ? 'You are all caught up.' : 'No notifications yet.';
  panel.innerHTML = `${head(`<button class="btn sm quiet" data-act="notif-read-all" ${d.unread ? '' : 'disabled'}>Mark all read</button>`)}
    <div class="tabs sub notif-filter" role="group" aria-label="Show">${tab('unread', 'Unread', d.unread)}${tab('all', 'All')}</div>
    <div class="list">${d.notifications.length ? d.notifications.map(item).join('') : `<div class="empty">${empty}</div>`}</div>`;
}
// Loads the list for the current filter into the open panel. The Unread list is asked of the server (?unread=1), so an old unread
// item is never hidden behind newer read ones. Opening on Unread falls back to All when nothing is unread.
async function loadPanel({ opening = false, refocus = false } = {}) {
  const panel = $('#notif-panel'); if (!panel) return;
  let d;
  try {
    d = await api.get(filter === 'unread' ? '/api/notifications?unread=1' : '/api/notifications');
    if (opening && filter === 'unread' && !d.unread) { filter = 'all'; d = await api.get('/api/notifications'); }
  } catch (e) { if (panel.classList.contains('hide')) return; panel.innerHTML = `${head()}<div class="empty">Could not load notifications.<div class="small">${esc(e.message)}</div><button class="btn sm mt-12" data-act="notif-retry">Try again</button></div>`; return; }
  if (panel.classList.contains('hide')) return; // closed while loading
  if (d.unread !== S.unread) { S.unread = d.unread; S.lastUnread = d.unread; setBell(d.unread); }
  drawPanel(panel, d);
  if (refocus) panel.querySelector('.tab.active')?.focus();
}
async function toggleNotifs(force) {
  const panel = $('#notif-panel'); if (!panel) return;
  const open = force !== undefined ? force : panel.classList.contains('hide');
  $('.bell')?.setAttribute('aria-expanded', String(open));
  if (!open) { panel.classList.add('hide'); return; }
  panel.classList.remove('hide'); panel.innerHTML = '<div class="empty">Loading…</div>';
  filter = 'unread'; // opening the panel marks nothing as read (7.1); it opens on Unread
  await loadPanel({ opening: true });
}
export const bellLabel = (n = S.unread) => (n ? `Notifications, ${n} unread` : 'Notifications');
function setBell(n) { const bell = $('.bell'); if (!bell) return; const b = bell.querySelector('.badge'); bell.setAttribute('aria-label', bellLabel(n));
  if (n) { if (b) b.textContent = n; else bell.insertAdjacentHTML('beforeend', `<span class="badge" aria-hidden="true">${n}</span>`); } else if (b) b.remove(); }

// Clicking one notification marks only that one read, then goes to its page; a page this person may not open gets a plain word instead.
async function openOne(el, ev) {
  ev.preventDefault();
  if (busy) return; busy = true;
  const id = Number(el.dataset.id), canOpen = el.dataset.open === '1', link = el.getAttribute('href') || '', wasUnread = el.classList.contains('unread');
  try {
    if (wasUnread) {
      try { await api.post('/api/notifications/read', { ids: [id] }); S.unread = Math.max(0, S.unread - 1); if (S.lastUnread !== null) S.lastUnread = Math.max(0, S.lastUnread - 1); setBell(S.unread); } catch { /* stays unread; the next poll shows it again */ }
    }
    if (canOpen) { await toggleNotifs(false); go(link); }
    else { toast(OTHER_DEPT); if (!$('#notif-panel').classList.contains('hide')) await loadPanel(); }
  } finally { busy = false; }
}
async function readAll() {
  if (busy) return; busy = true;
  try { await api.post('/api/notifications/read', { all: true }); S.unread = 0; S.lastUnread = 0; setBell(0); await loadPanel({ refocus: true }); }
  catch (e) { toast(e.message, 'err'); }
  finally { busy = false; }
}
// Polls only while someone is signed in with their own password and the page is visible (U14), and never while the sign-in banner
// shows (S.expired, access.js): it resumes on the next tick once the person has signed in again in another tab.
export function startPolling() {
  setInterval(async () => {
    if (!S.me || S.me.must_change_password || document.hidden || S.expired) return;
    try {
      const d = await api.get('/api/notifications'); // the newest one is the news
      if (S.lastUnread !== null && d.unread > S.lastUnread) { const n = d.notifications[0]; if (n) toast(n.title); if (busyEditing() || $('#modal-root').firstChild) refreshNote(true); else reload(); }
      S.lastUnread = d.unread; S.unread = d.unread; await syncMe();
      setBell(d.unread);
    } catch { /* offline; try again later */ }
  }, 15000);
}

Object.assign(ACT, {
  'notif-toggle': () => toggleNotifs(), 'notif-close': () => toggleNotifs(false), 'notif-retry': () => toggleNotifs(true),
  'notif-open': (el, ev) => openOne(el, ev), 'notif-read-all': () => readAll(),
  'notif-filter': (el) => { if (el.dataset.filter === filter) return; filter = el.dataset.filter === 'all' ? 'all' : 'unread'; return loadPanel({ refocus: true }); },
});
// a click anywhere outside the open panel closes it (a tap on an urgency button inside a dialog is left alone, as before)
document.addEventListener('click', (ev) => {
  if (ev.target.closest('.urgency-pick button')) return;
  if (!ev.target.closest('#notif-panel, .bell') && $('#notif-panel') && !$('#notif-panel').classList.contains('hide')) toggleNotifs(false);
});
