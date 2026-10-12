/* DentFlow notifications: the bell, the panel (Unread / All, mark one, mark all), the 15-second polling, and (acceptance round 1, C7)
   the urgent alerts: the red banner, the red count beside the department in the menu (a red dot on the phone menu button), and the short sound. */
import { S, ACT, HOOKS, api, $, $$, toast, errToast, reload, refreshNote, busyEditing, syncMe, syncModal, go, isOversight } from './core.js';
import { esc, safeHref, ago, icon } from './format.js';

const OTHER_DEPT = 'This project belongs to another department';
let filter = 'unread'; // 'unread' | 'all': what the open panel shows
let busy = false;      // one write at a time: an impatient second click sends nothing

const head = (extra = '') => `<div class="panel-head"><h3>Notifications</h3><div class="row gap-8">${extra}<button class="btn sm quiet" data-act="notif-close">Close</button></div></div>`;
// A notification that points to a page this person cannot open has no address at all (nothing to middle-click or open in a new tab): it is a
// focusable link-like row that marks itself read and says "This project belongs to another department" (spec 7.1, no dead ends).
const item = (n) => `<a class="notif ${n.read ? '' : 'unread'}${n.major === 1 ? ' major' : ''}" ${n.can_open === false ? 'role="link" tabindex="0"' : `href="${safeHref(n.link)}"`} data-act="notif-open" data-id="${Number(n.id)}"${n.major === 1 && n.entity_type ? ` data-entity="${esc(n.entity_type)}:${Number(n.entity_id)}"` : ''}${n.entity_type && n.entity_id ? ` data-item="${esc(n.entity_type)}:${Number(n.entity_id)}"` : ''} data-open="${n.can_open === false ? '0' : '1'}"><span class="t" dir="auto">${n.major === 1 ? '<span class="urgent-tag">Urgent</span>' : ''}${esc(n.title)}</span>${n.body ? `<span class="b" dir="auto">${esc(n.body)}</span>` : ''}<span class="ago">${ago(n.created_at)}</span></a>`;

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
  if (!open) { panel.classList.add('hide'); HOOKS.coverChanged(); return; }
  panel.classList.remove('hide'); HOOKS.coverChanged(); panel.innerHTML = '<div class="empty">Loading…</div>';
  filter = 'unread'; // opening the panel marks nothing as read (7.1); it opens on Unread
  await loadPanel({ opening: true });
}
export const bellLabel = (n = S.unread) => (n ? `Notifications, ${n} unread` : 'Notifications');
function setBell(n) { const bell = $('.bell'); if (!bell) return; const b = bell.querySelector('.badge'); bell.setAttribute('aria-label', bellLabel(n));
  if (n) { if (b) b.textContent = n; else bell.insertAdjacentHTML('beforeend', `<span class="badge" aria-hidden="true">${n}</span>`); } else if (b) b.remove(); }
const lessUnread = (n) => { if (!n) return; S.unread = Math.max(0, S.unread - n); if (S.lastUnread !== null) S.lastUnread = Math.max(0, S.lastUnread - n); setBell(S.unread); };

// Clicking one notification marks it read, then goes to its page; a page this person may not open gets a plain word instead. An urgent one
// marks its whole item opened (every urgent notification about that request, problem or submission, fix round M2).
async function openOne(el, ev) {
  ev.preventDefault();
  if (busy) return; busy = true;
  const id = Number(el.dataset.id), canOpen = el.dataset.open === '1', link = el.getAttribute('href') || '', wasUnread = el.classList.contains('unread');
  try {
    if (wasUnread) {
      const [t, eid] = (el.dataset.entity || '').split(':');
      try {
        if (el.classList.contains('major') && t && Number(eid)) await markOpened(t, Number(eid), id);
        else { await api.post('/api/notifications/read', { ids: [id] }); lessUnread(1); dropMajor((n) => n.id === id); }
      } catch { /* stays unread; the next poll shows it again */ }
    }
    // R5: clicking a notification about a request, problem or submission is an explicit Open of that item (sent before the page moves on)
    if (canOpen && el.dataset.item) { const [t, eid] = el.dataset.item.split(':'); openedNow(t, Number(eid)); }
    if (canOpen) { await toggleNotifs(false); go(link); }
    else { toast(OTHER_DEPT); if (!$('#notif-panel').classList.contains('hide')) await loadPanel(); }
  } finally { busy = false; }
}
async function readAll() {
  if (busy) return; busy = true;
  try { await api.post('/api/notifications/read', { all: true }); S.unread = 0; S.lastUnread = 0; setBell(0); dropMajor(() => true); await loadPanel({ refocus: true }); }
  catch (e) { errToast(e); }
  finally { busy = false; }
}

// ---------------------------------------------------------------- urgent alerts (C7)
// The server marks a notification major (urgent) for a request to your department or to you, a problem on your department's project or
// escalated to it, a submission or (ruling R4) a journal entry waiting for your verification, the return of your own submission and the
// 12 h request reminder.
// Each one names its item (entity_type, entity_id). While any is unread:
//  - a red banner (role=alert) sits at the top of the app: the newest one and Open, or "N urgent alerts" with Open and Show all;
//  - the department (where the item lives) carries a red count in the menu, and the phone menu button a red dot;
//  - a new one plays a short two-tone sound, once, and never for those already there when the page loaded or the person signed in.
// It goes when the person opens the item: Open in the banner, the notification in the panel, or the item's row really looked at (ruling R5:
// at least half on screen for 1 s, see "opened" below; the rows carry data-entity="type:id"). One write per item. It also goes for everyone
// once the item is dealt with (the server, ruling R1); the next poll brings that.
// Everything below belongs to one person: it all starts again when someone signs out or another person signs in (fix round I2).
let majors = [];         // the unread urgent notifications, newest first
let majorTotal = 0;      // how many there are (the list holds the newest 50)
let majorUser = null;    // whose they are
let primed = false;      // false until the first answer for this person (that answer never makes a sound)
let markMem = 0;         // the highest urgent id this person has heard (a copy of the shared mark below, for when storage is off)
let loading = null;      // the first load, while it runs
const cleared = new Map(); // 'type:id' -> the newest notification id marked read for that item (a poll answer sent before the write is ignored)
const entityKey = (n) => `${n.entity_type}:${n.entity_id}`;
const stale = (n) => n.entity_type && cleared.has(entityKey(n)) && n.id <= cleared.get(entityKey(n));
function resetMajors(uid) { majors = []; majorTotal = 0; majorUser = uid; primed = false; markMem = 0; cleared.clear(); }

// The sound plays only for an urgent id above the highest one this person has heard (fix round I3). The mark is kept per person in
// localStorage, so every DentFlow tab of theirs shares it (a second tab does not chime again for the same alert), and an older alert that
// slides into the newest-50 window after another is opened is below the mark (no sound for an old alert). Storage that is off or full is
// not an error: the in-memory copy is used.
const MARK_KEY = (uid) => 'df-major-heard-' + uid;
function heardMark(uid) { let v = 0; try { v = Number(localStorage.getItem(MARK_KEY(uid))) || 0; } catch { /* storage off */ } return Math.max(v, markMem); }
function raiseMark(uid, v) { markMem = Math.max(markMem, v); try { if ((Number(localStorage.getItem(MARK_KEY(uid))) || 0) < v) localStorage.setItem(MARK_KEY(uid), String(v)); } catch { /* storage off */ } }
// Ids can go down (fix round N1: a restored backup, or ids reused after the newest rows were deleted). A mark above this person's newest
// notification id (max_id) would keep every new alert silent, so it is lowered to max_id, quietly; a new alert above it then sounds as usual.
function lowerMark(uid, maxId) { if (!Number.isFinite(maxId) || maxId < 0 || heardMark(uid) <= maxId) return; markMem = maxId; try { localStorage.setItem(MARK_KEY(uid), String(maxId)); } catch { /* storage off */ } }

function setMajors(d, uid) {
  if (!S.me || uid !== S.me.id) return; // an answer for someone who has since signed out
  if (uid !== majorUser) resetMajors(uid);
  const all = d.major || []; majors = all.filter((n) => !stale(n));
  majorTotal = Math.max(majors.length, (Number(d.major_unread) || 0) - (all.length - majors.length));
  const top = Math.max(0, ...all.map((n) => n.id));
  if (d.max_id !== undefined) lowerMark(uid, Number(d.max_id));
  if (primed && top > heardMark(uid)) chime(); // once, however many arrived together
  primed = true; raiseMark(uid, top);
  drawMajor();
}
function dropMajor(test) { const before = majors.length; majors = majors.filter((n) => !test(n)); majorTotal = Math.max(majors.length, majorTotal - (before - majors.length)); drawMajor(); }
function drawMajor() {
  let b = $('#major-alert');
  if (!majors.length || !S.me) { if (b) { b.remove(); document.body.classList.remove('has-major-alert'); syncModal(); } paintRail(); return; }
  const n = majors[0], many = majorTotal > 1, sig = `${majorTotal}:${n.id}`;
  // before #app (fix round M5): first in the page for a keyboard user, as it is first on screen
  if (!b) { b = document.createElement('div'); b.id = 'major-alert'; b.setAttribute('role', 'alert'); document.body.insertBefore(b, $('#app')); document.body.classList.add('has-major-alert'); syncModal(); }
  if (b.dataset.sig !== sig) { // unchanged text is not announced again
    b.dataset.sig = sig;
    b.innerHTML = `<span class="ma-icon">${icon('alert')}</span><div class="ma-text"><span class="ma-lead"></span> <span class="ma-title" dir="auto"></span></div><div class="ma-actions"><button type="button" class="btn sm" data-act="major-open">Open</button>${many ? '<button type="button" class="btn sm quiet" data-act="major-all">Show all</button>' : ''}</div>`;
    b.querySelector('.ma-lead').textContent = many ? `${majorTotal} urgent alerts · newest:` : 'Urgent:';
    b.querySelector('.ma-title').textContent = n.title;
  }
  paintRail();
}
// the red count beside each department in the menu: the coordinator and CEO see one per department, everyone else on their own department.
// On a phone the menu is closed: its button carries a red dot while any urgent alert is unread (fix round M8).
function paintRail() {
  const by = {};
  for (const n of majors) { const d = isOversight() ? n.department_id : S.me && S.me.department_id; if (d != null) by[d] = (by[d] || 0) + 1; }
  for (const a of $$('.rail .nav[href^="#/dept/"]')) {
    const n = by[Number(a.getAttribute('href').split('/')[2])] || 0; let c = a.querySelector('.count.urgent');
    if (!n) { if (c) c.remove(); continue; }
    if (!c) { c = document.createElement('span'); c.className = 'count urgent'; a.appendChild(c); }
    const words = `${n} urgent ${n === 1 ? 'alert' : 'alerts'}`;
    if (c.title !== words) { c.title = words; c.innerHTML = `${n}<span class="sr-only"> urgent ${n === 1 ? 'alert' : 'alerts'}</span>`; }
  }
  const menu = $('.menu-btn');
  if (menu) { const on = majors.length > 0; menu.classList.toggle('has-urgent', on); menu.setAttribute('aria-label', on ? 'Menu, urgent alerts waiting' : 'Menu'); }
}
// The person opened this request, problem or submission: its urgent notifications are read (one write per item). rowId: the urgent
// notification clicked in the panel, which may be older than the 50 the banner knows. Resolves when written.
function markOpened(type, id, rowId = 0) {
  const k = `${type}:${id}`, newest = Math.max(rowId, ...majors.filter((n) => entityKey(n) === k).map((n) => n.id));
  if (!newest || (cleared.get(k) || 0) >= newest) return Promise.resolve();
  cleared.set(k, newest); dropMajor((n) => entityKey(n) === k);
  return api.post('/api/notifications/read', { entity_type: type, entity_id: id }).then((r) => lessUnread(r && r.marked)).catch((e) => { cleared.delete(k); throw e; }); // not written: the next poll brings it back
}
function loadMajors() {
  const uid = S.me.id;
  // the items this person had already looked at before the list arrived are opened now (ruling R5: never what was merely drawn)
  if (!loading) loading = api.get('/api/notifications').then((d) => { setMajors(d, uid); if (majorUser === uid) for (const k of looked) { const [t, id] = k.split(':'); markOpened(t, Number(id)).catch(() => {}); } })
    .catch(() => { /* offline: the next drawing or poll tries again */ }).finally(() => { loading = null; });
  return loading;
}
function clearMajors() { resetMajors(null); drawMajor(); }

// ---------------------------------------------------------------- "opened" (ruling R5): the person really looked at the item
// One moment, used by both the urgent alerts (C7: the item's urgent notifications are read) and "Seen by" (C8: POST /api/seen):
//  - a row (a request, problem, submission or journal entry, data-entity="type:id", anywhere: department lists, Sent by, Overview, the
//    project drawer's tabs) at least half on screen for 1 s without a break, while the tab is visible and the row is not behind the project
//    drawer or a dialog (watchOpened);
//  - at once, on an explicit Open: the urgent banner's Open, or a notification clicked in the bell (openedNow).
// Drawing a list alone never counts. Files are opened only by View or Download, which the server records itself.
const ROWS = '.item[data-entity], .cl-item[data-entity]';
const DWELL_MS = 1000;
const SEEN_TYPES = ['request', 'problem', 'submission']; // what "Seen by" records (journal entries only clear urgent alerts)
const SEEN_BATCH = 200, SEEN_WAIT = 300; // one POST per 300 ms of new opens, at most 200 items each
const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20); // every 5 %, so a row taller than the screen is measured too
let openedUser = null;            // whose the sets below are
const looked = new Set();         // 'type:id' this person has opened since the page loaded or they signed in
const seenSent = new Set();       // 'type:id' sent (or on the way) to POST /api/seen
let seenQueue = [], seenTimer = 0;
const watched = new Map();        // row element -> { type, id, ok (half on screen), timer }
let io = null;
function resetOpened(uid) {
  openedUser = uid; looked.clear(); seenSent.clear(); seenQueue = []; clearTimeout(seenTimer); seenTimer = 0;
  for (const el of [...watched.keys()]) unwatch(el);
}
function flushSeen() {
  clearTimeout(seenTimer); seenTimer = 0;
  const items = seenQueue; seenQueue = []; const uid = openedUser;
  for (let i = 0; i < items.length; i += SEEN_BATCH) {
    const part = items.slice(i, i + SEEN_BATCH);
    api.post('/api/seen', { items: part }).catch(() => { if (openedUser === uid) for (const x of part) seenSent.delete(`${x.entity_type}:${x.entity_id}`); }); // not written: the next look sends it again
  }
}
function opened(type, id, now = false) {
  if (!S.me || openedUser !== S.me.id) return;
  const k = `${type}:${id}`; looked.add(k);
  markOpened(type, id).catch(() => {});
  if (SEEN_TYPES.includes(type) && !seenSent.has(k)) { seenSent.add(k); seenQueue.push({ entity_type: type, entity_id: id }); }
  if (now) flushSeen(); else if (seenQueue.length && !seenTimer) seenTimer = setTimeout(flushSeen, SEEN_WAIT);
}
const openedNow = (type, id) => { if (type && Number.isInteger(Number(id)) && Number(id) > 0) opened(type, Number(id), true); };
// Can this row count right now? Half on screen (from the observer), the tab visible, and nothing covering it: a dialog covers everything,
// the project drawer covers the page behind it, and so do the open bell panel and the open phone menu (its dark backdrop is showing).
const panelOpen = () => { const p = $('#notif-panel'); return !!p && !p.classList.contains('hide'); };
const phoneMenuOpen = () => { const b = $('.rail-back'); return !!b && !b.classList.contains('hide') && b.getClientRects().length > 0; };
function counts(el, w) {
  if (!w.ok || document.visibilityState !== 'visible' || !el.isConnected) return false;
  if ($('#modal-root')?.firstChild || panelOpen() || phoneMenuOpen()) return false;
  return !($('#drawer-root')?.firstChild && !el.closest('#drawer-root'));
}
function judge(el) {
  const w = watched.get(el); if (!w) return;
  if (!el.isConnected) { unwatch(el); return; }
  if (counts(el, w)) {
    if (!w.timer) w.timer = setTimeout(() => { w.timer = 0; if (watched.get(el) === w && counts(el, w)) { unwatch(el); opened(w.type, w.id); } }, DWELL_MS);
  } else if (w.timer) { clearTimeout(w.timer); w.timer = 0; } // the 1 s starts again from zero
}
function unwatch(el) { const w = watched.get(el); if (w && w.timer) clearTimeout(w.timer); watched.delete(el); io?.unobserve(el); }
const judgeAll = () => { for (const el of [...watched.keys()]) judge(el); };
function observer() {
  if (io || typeof IntersectionObserver !== 'function') return io;
  io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const w = watched.get(e.target); if (!w) continue;
      const screen = (e.rootBounds && e.rootBounds.height) || window.innerHeight;
      w.ok = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= 0.5 * screen); // a very tall row: half the screen
      judge(e.target);
    }
  }, { threshold: THRESHOLDS });
  document.addEventListener('visibilitychange', judgeAll); // a hidden tab stops every count; back in view, they start again from zero
  const mo = new MutationObserver(judgeAll); // a dialog or the drawer opening or closing covers or uncovers rows
  for (const sel of ['#modal-root', '#drawer-root']) { const n = $(sel); if (n) mo.observe(n, { childList: true }); }
  return io;
}
// The shared helper: watch one row of one item; it is opened after 1 s at least half on screen (see above). Rows are found by watchRows
// after every drawing; anything else that shows an item in a row can call it too (HOOKS.watchOpened).
function watchOpened(el, type, id) {
  if (!el || watched.has(el) || !type || !Number.isInteger(id) || id < 1) return;
  const o = observer(); if (!o) return;
  watched.set(el, { type, id, ok: false, timer: 0 }); o.observe(el);
}
HOOKS.watchOpened = watchOpened;
HOOKS.coverChanged = () => { if (io) judgeAll(); }; // the bell panel or the phone menu opened or closed (shell.js): rows under it stop or start counting
function watchRows(root) {
  for (const el of [...watched.keys()]) if (!el.isConnected) unwatch(el); // rows gone with the last drawing
  for (const el of root.querySelectorAll(ROWS)) { const [t, raw] = el.dataset.entity.split(':'); watchOpened(el, t, Number(raw)); }
}

// after every drawing (core.js renderView, projects.js openProject); null = signed out or the choose-a-password page
HOOKS.majorAlerts = (root) => {
  if (!root || !S.me || S.me.must_change_password) { clearMajors(); resetOpened(null); S.seenOpen.clear(); S.seenFocus = null; return; }
  if (openedUser !== S.me.id) resetOpened(S.me.id);
  watchRows(root); // R5: the rows now drawn are opened only once really looked at
  HOOKS.seenRedrawn?.(root); // C8 fix round M3: an expanded "Seen by" keeps its place and its focus (requests.js)
  if (majorUser !== S.me.id) { resetMajors(null); drawMajor(); loadMajors(); return; } // another person: nothing of the last one's is kept or shown
  paintRail();
};
function openMajor() {
  const n = majors[0]; if (!n) return;
  if (n.entity_type) { markOpened(n.entity_type, n.entity_id).catch(() => {}); if (n.can_open !== false) openedNow(n.entity_type, n.entity_id); } // R5: an explicit Open
  else { dropMajor((x) => x.id === n.id); api.post('/api/notifications/read', { ids: [n.id] }).then(() => lessUnread(1)).catch(() => {}); }
  if (n.can_open === false) toast(OTHER_DEPT); else go(n.link || '#/');
}

// The sound: generated here (Web Audio, no file), two short tones, 0.38 s in all. A browser lets a page make sound only after the person
// has clicked or pressed a key on it, so the AudioContext is made at the first click or key press; before that, nothing plays.
let audio = null;
function unlockAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume?.()?.catch?.(() => {}); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
  try { audio = new Ctx(); } catch { audio = null; }
}
document.addEventListener('pointerdown', unlockAudio, true); document.addEventListener('keydown', unlockAudio, true);
function chime() {
  if (!audio || !S.me || S.me.sound_alerts === 0) return; // "Sound for urgent alerts" off in My account
  try {
    const t0 = audio.currentTime;
    for (const [f, at] of [[880, 0], [660, 0.2]]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t0 + at);
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.25, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.17);
      o.connect(g).connect(audio.destination); o.start(t0 + at); o.stop(t0 + at + 0.18);
    }
  } catch { /* no sound is never an error */ }
}

// Polls only while someone is signed in with their own password and the page is visible (U14), and never while the sign-in banner
// shows (S.expired, access.js): it resumes on the next tick once the person has signed in again in another tab.
export function startPolling() {
  if (S.me && !S.me.must_change_password && majorUser !== S.me.id) loadMajors(); // the urgent banner at once, not after the first tick
  setInterval(async () => {
    if (!S.me || S.me.must_change_password || document.hidden || S.expired) return;
    try {
      const uid = S.me.id, d = await api.get('/api/notifications'); // the newest one is the news
      setMajors(d, uid); // before a redraw, so the redrawn page can open what is on it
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
  'major-open': () => openMajor(), 'major-all': async () => { await toggleNotifs(true); $('#notif-panel .tab.active')?.focus(); }, // a keyboard user lands in the list
});
// a click anywhere outside the open panel closes it (a tap on an urgency button inside a dialog is left alone, as before; so is the banner's Show all, which opens it)
document.addEventListener('click', (ev) => {
  if (ev.target.closest('.urgency-pick button, #major-alert [data-act=major-all]')) return;
  if (!ev.target.closest('#notif-panel, .bell') && $('#notif-panel') && !$('#notif-panel').classList.contains('hide')) toggleNotifs(false);
});
