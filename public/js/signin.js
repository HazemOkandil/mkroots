/* DentFlow sign-in decoration (spec 6.2, 6.4, 17.3): the live clock, the column measure, the "katchow" streak and the
   pointer drift. Decorative only. render() in core.js loads it with a guarded dynamic import, so sign-in works without it.
   It has no submit handler (the shared one in core.js is the only one), no Show/Hide (the delegated ACT si-show-password)
   and no "any key shows the form" (shell.js): adding any of them here would double them.

   Lifecycle: mount(page) always unmounts first, so the two renders on a signed-out load or a sign-out never start a
   second copy. `stop` is assigned before any setup, so even a throw half-way can be torn down. Every window, document and
   media listener hangs on one AbortController; the clock timeout, the streak's start timeout and interval and the drift's
   animation frame are kept by id; the ResizeObserver is disconnected; a running streak is cancelled. unmount() undoes all
   of it, and render() calls it (HOOKS.signinUnmount) on every signed-in render. window.DFSignin = { live, mounts } shows
   the state for the lifecycle check. After load nothing here makes a network request. */
import { clockText, localDate } from './format.js';

export const STREAK_FIRST_MS = 3200; // the first streak, once the intro has settled
export const STREAK_EVERY_MS = 5000; // then one every 5 s
export const STREAK_MS = 1900; // one streak, M to K, in one continuous ease
export const STREAK_EASE = 'cubic-bezier(.45,.05,.25,1)';
export const TYPING_REST_MS = 3000; // no streak while someone types, nor for 3 s after
const STREAK_KEYFRAMES = [{ transform: 'translateX(-200px)' }, { transform: 'translateX(190px)' }];
const DEPTH = [6, 11]; // drift in px at the window's edge: the M, then the K a little more
const two = (n) => String(n).padStart(2, '0');

const state = { live: 0, mounts: 0 };
window.DFSignin = state;
let stop = null;

export function unmount() {
  const s = stop; stop = null;
  state.live = 0;
  if (s) s();
}

export function mount(page, { skipIntro = false } = {}) {
  unmount();
  if (!page || !page.isConnected) return;
  const ac = new AbortController(), signal = ac.signal;
  const ids = { clock: 0, start: 0, every: 0, raf: 0 };
  const wall = page.querySelector('.si-wall');
  const layers = wall ? [...wall.querySelectorAll('.si-wall-layer')] : [];
  let ro = null, anims = [];
  stop = () => {
    ac.abort();
    clearTimeout(ids.clock); clearTimeout(ids.start); clearInterval(ids.every); cancelAnimationFrame(ids.raf);
    ids.clock = ids.start = ids.every = ids.raf = 0;
    if (ro) { ro.disconnect(); ro = null; }
    const running = anims; anims = [];
    for (const a of running) a.cancel();
    if (wall) wall.classList.remove('si-katchow');
    for (const l of layers) l.style.transform = '';
  };
  state.live = 1; state.mounts++;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const wide = matchMedia('(min-width: 900px)');
  if (skipIntro) page.classList.add('is-ready', 'si-no-intro');
  // with a mouse the first field has the cursor (core.js already put it there; this never moves it off another field)
  if (fine.matches && !page.contains(document.activeElement)) page.querySelector('input:not([type=hidden]):not([hidden])')?.focus({ preventScroll: true });

  // ---- the clock: one setTimeout chain aligned to the next second; it rests while the tab is hidden
  const dateEl = page.querySelector('.si-clock-date'), timeEl = page.querySelector('.si-clock-time');
  const tick = () => {
    clearTimeout(ids.clock); ids.clock = 0;
    if (!timeEl) return;
    const now = new Date(), c = clockText(now);
    timeEl.textContent = c.time;
    timeEl.setAttribute('datetime', `${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`);
    if (dateEl && dateEl.textContent !== c.date) { dateEl.textContent = c.date; dateEl.setAttribute('datetime', localDate(now)); } // past midnight
    if (!document.hidden) ids.clock = setTimeout(tick, 1000 - now.getMilliseconds() + 20);
  };
  tick();

  // ---- the column's real height sets how far it sits from the K's fold; the engraved lines stay about 1.25 px wide
  const col = page.querySelector('.si-signin');
  const measure = () => {
    if (signal.aborted || !col) return;
    if (wide.matches) page.style.setProperty('--si-fh', col.offsetHeight + 'px');
    if (wall) { const u = wall.getBoundingClientRect().height / 152.45; if (u > 0) page.style.setProperty('--si-sw', (1.25 / u).toFixed(4)); }
  };
  measure();
  if (col && 'ResizeObserver' in window) { ro = new ResizeObserver(measure); ro.observe(col); }
  window.addEventListener('resize', measure, { signal });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure, () => {});

  // ---- "katchow": every 5 s a streak of light runs from the M into the K (Web Animations, no forced layout).
  // It rests while someone types (and for 3 s after), while the tab is hidden, and always under reduced motion.
  const bands = wall ? [...wall.querySelectorAll('.si-flash-band')] : [];
  const streak = !!wall && !reduce.matches && bands.length > 0 && typeof bands[0].animate === 'function';
  let lastInput = -Infinity, started = false;
  const katchow = () => {
    if (document.hidden || performance.now() - lastInput < TYPING_REST_MS) return;
    for (const a of anims) a.cancel();
    wall.classList.add('si-katchow');
    const mine = anims = bands.map((b) => b.animate(STREAK_KEYFRAMES, { duration: STREAK_MS, easing: STREAK_EASE }));
    mine[0].onfinish = () => { if (anims === mine) { anims = []; wall.classList.remove('si-katchow'); } };
  };
  const stopStreak = () => { clearTimeout(ids.start); clearInterval(ids.every); ids.start = ids.every = 0; };
  const startStreak = (delay) => {
    stopStreak();
    ids.start = setTimeout(() => { ids.start = 0; started = true; katchow(); ids.every = setInterval(katchow, STREAK_EVERY_MS); }, delay);
  };
  if (streak) {
    document.addEventListener('input', () => { lastInput = performance.now(); }, { capture: true, signal });
    if (!document.hidden) startStreak(STREAK_FIRST_MS);
  }

  // ---- a hidden tab does no work at all; coming back, the clock is exact at once and the streak finds its beat again
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { clearTimeout(ids.clock); ids.clock = 0; stopStreak(); cancelAnimationFrame(ids.raf); ids.raf = 0; return; }
    tick();
    if (streak) startStreak(started ? STREAK_EVERY_MS : STREAK_FIRST_MS);
  }, { signal });

  // ---- gentle drift on wide screens with a mouse: the M and the K move a few pixels with the pointer, the K a little more
  if (wall && fine.matches && !reduce.matches && layers.length === 2) {
    let tx = 0, ty = 0, cx = 0, cy = 0;
    const step = () => {
      cx += (tx - cx) * 0.06; cy += (ty - cy) * 0.06;
      layers.forEach((l, i) => { l.style.transform = `translate3d(${(cx * DEPTH[i]).toFixed(2)}px,${(cy * DEPTH[i]).toFixed(2)}px,0)`; });
      ids.raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 && !document.hidden ? requestAnimationFrame(step) : 0;
    };
    const aim = (x, y) => { tx = x; ty = y; if (!ids.raf && !document.hidden) ids.raf = requestAnimationFrame(step); };
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || !wide.matches) return aim(0, 0);
      aim(-(e.clientX / window.innerWidth - 0.5) * 2, -(e.clientY / window.innerHeight - 0.5) * 2);
    }, { passive: true, signal });
    document.documentElement.addEventListener('pointerleave', () => aim(0, 0), { signal });
  }

  // turning "reduce motion" on or off starts again in the right mode
  reduce.addEventListener('change', () => mount(page, { skipIntro }), { signal });
}
