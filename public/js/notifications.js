/* DentFlow notifications: the bell, the panel, mark as read, and the 15-second polling. */
import { S, ACT, api, $, toast, reload, refreshNote, busyEditing, syncMe } from './core.js';
import { esc, safeHref, ago } from './format.js';

async function toggleNotifs(force) {
  const panel = $('#notif-panel'); if (!panel) return;
  const open = force !== undefined ? force : panel.classList.contains('hide');
  $('.bell')?.setAttribute('aria-expanded', String(open));
  if (!open) { panel.classList.add('hide'); return; }
  panel.classList.remove('hide'); panel.innerHTML = '<div class="empty">Loading…</div>';
  let d;
  try { d = await api.get('/api/notifications'); } catch (e) { panel.innerHTML = `<div class="panel-head"><h3>Notifications</h3><button class="btn sm quiet" data-act="notif-close">Close</button></div><div class="empty">Could not load notifications.<div class="small">${esc(e.message)}</div><button class="btn sm mt-12" data-act="notif-retry">Try again</button></div>`; return; }
  if (panel.classList.contains('hide')) return; // closed while loading
  panel.innerHTML = `<div class="panel-head"><h3>Notifications</h3><button class="btn sm quiet" data-act="notif-close">Close</button></div><div class="list">${d.notifications.length ? d.notifications.map((n) => `<a class="notif ${n.read ? '' : 'unread'}" href="${safeHref(n.link)}" data-act="notif-open"><span class="t" dir="auto">${esc(n.title)}</span>${n.body ? `<span class="b" dir="auto">${esc(n.body)}</span>` : ''}<span class="ago">${ago(n.created_at)}</span></a>`).join('') : '<div class="empty">You are all caught up.</div>'}</div>`;
  if (d.unread) { try { await api.post('/api/notifications/read', { all: true }); S.unread = 0; S.lastUnread = 0; setBell(0); } catch { /* stays unread; the next poll shows it again */ } }
}
export const bellLabel = (n = S.unread) => (n ? `Notifications, ${n} unread` : 'Notifications');
function setBell(n) { const bell = $('.bell'); if (!bell) return; const b = bell.querySelector('.badge'); bell.setAttribute('aria-label', bellLabel(n));
  if (n) { if (b) b.textContent = n; else bell.insertAdjacentHTML('beforeend', `<span class="badge" aria-hidden="true">${n}</span>`); } else if (b) b.remove(); }
// Polls only while someone is signed in with their own password and the page is visible (U14).
export function startPolling() {
  setInterval(async () => {
    if (!S.me || S.me.must_change_password || document.hidden) return;
    try {
      const d = await api.get('/api/notifications');
      if (S.lastUnread !== null && d.unread > S.lastUnread) { const n = d.notifications[0]; if (n) toast(n.title); if (busyEditing() || $('#modal-root').firstChild) refreshNote(true); else reload(); }
      S.lastUnread = d.unread; S.unread = d.unread; await syncMe();
      setBell(d.unread);
    } catch { /* offline; try again later */ }
  }, 15000);
}

Object.assign(ACT, { 'notif-toggle': () => toggleNotifs(), 'notif-close': () => toggleNotifs(false), 'notif-open': () => toggleNotifs(false), 'notif-retry': () => toggleNotifs(true) });
// a click anywhere outside the open panel closes it (a tap on an urgency button inside a dialog is left alone, as before)
document.addEventListener('click', (ev) => {
  if (ev.target.closest('.urgency-pick button')) return;
  if (!ev.target.closest('#notif-panel, .bell') && $('#notif-panel') && !$('#notif-panel').classList.contains('hide')) toggleNotifs(false);
});
