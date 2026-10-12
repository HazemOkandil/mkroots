/* DentFlow background, acceptance round 1 C6: the owner's option B, "Warm light" (styles in /css/background.css).
   One layer, made once and kept for the whole visit, so a page change never restarts the light. It is on the page only while the signed-in
   app is: the app shell (#app > .shell) or Finance's own full page (#app > .fin, the same look; fix round 1, I1), never the sign-in or
   choose-a-password page. #app is redrawn as a whole on every page change, so one MutationObserver on its direct children (not its subtree)
   follows every way in and out, sign-out included; going to and from Finance keeps the same layer, so the light carries on there too.
   Motion, as two classes on <html> (no style="" anywhere, so a strict CSP allows it):
     bg-anim   - the light may move. Added once motion is wanted, never removed: switching it off freezes the light where it is.
     bg-paused - frozen right now: "Background animation" is off in My account (users.bg_motion = 0), or the tab is hidden.
   With prefers-reduced-motion it never gets bg-anim (and components.css stops every animation anyway): a still picture, not nothing. */
import { S, HOOKS } from './core.js';

const root = document.documentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let layer = null;

function build() {
  const el = document.createElement('div');
  el.className = 'app-bg';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="bg-field"></div><div class="bg-window"><div class="bg-panes"><i></i><i></i><i></i><i></i><i></i><i></i></div></div>';
  return el;
}

// moving, unless the person switched it off or the system asks for less motion; paused while the tab is hidden
function applyMotion() {
  const want = !!S.me && S.me.bg_motion !== 0 && !reduce.matches;
  if (want) root.classList.add('bg-anim');
  root.classList.toggle('bg-paused', !want || document.hidden);
}

function sync() {
  const app = document.getElementById('app');
  const shown = !!(S.me && app && app.querySelector(':scope > .shell, :scope > .fin'));
  if (shown && !(layer && layer.isConnected)) { layer = layer || build(); document.body.appendChild(layer); }
  else if (!shown && layer && layer.isConnected) layer.remove();
  applyMotion();
}

const app = document.getElementById('app');
if (app) new MutationObserver(sync).observe(app, { childList: true });
document.addEventListener('visibilitychange', applyMotion);
if (reduce.addEventListener) reduce.addEventListener('change', applyMotion);
HOOKS.bgMotion = applyMotion;
sync();
