/* DentFlow shell: the rail, the top bar, the tab edge arrows, the brand, the TEST COPY strip, and the sign-in and
   choose-a-password pages (registered as UI.shellHtml, UI.testStripHtml, UI.signinView, UI.passwordView and UI.tabArrows). */
import { S, UI, HOOKS, ACT, FORM, api, $, $$, render, setMe, toast, confirmModal, isOversight, seesOv, deptOf, canFinUI, canExpensesUI } from './core.js';
import { esc, ROLE, icon, clockText, localDate } from './format.js';
import { bellLabel } from './notifications.js';

export const brandHtml = () => { const w = S.branding.name.trim().split(/\s+/); const first = w[0] || 'MK', rest = w.slice(1).join(' ');
  return `<a class="brand" href="#/" aria-label="${esc(S.branding.name)}">${S.branding.logo || S.branding.name.trim().toLowerCase() === 'mk roots' ? `<img src="${esc(S.branding.logo || '/mk-roots-logo.svg')}" alt="${esc(S.branding.name)}">` : `<span class="mark"><span class="mk">${esc(first.toUpperCase())}</span>${rest ? `<span class="roots">${esc(rest.toUpperCase())}</span>` : ''}<span class="tk">${esc((S.branding.tagline || 'Roots').toUpperCase())}</span></span>`}</a>`; };
export const testStripHtml = () => (S.test ? '<div id="test-strip" role="note">TEST COPY</div>' : '');

export function shellHtml(out, parts) {
  const me = S.me; const nav = (to, label, active, dot, problems) =>
    `<a class="nav ${active ? 'active' : ''}" href="${to}" ${active ? 'aria-current="page"' : ''}>${dot ? `<i class="dot" style="background:${esc(dot)}"></i>` : ''}<span class="grow label" dir="auto">${label}</span>${problems ? `<span class="count alert" title="${problems} open ${problems === 1 ? 'problem' : 'problems'}">${problems}<span class="sr-only"> open ${problems === 1 ? 'problem' : 'problems'}</span></span>` : ''}</a>`;
  let links = '';
  if (isOversight()) {
    if (seesOv()) {
      links += nav('#/overview', 'Overview', parts[0] === 'overview');
      links += nav('#/activity', 'Activity feed', parts[0] === 'activity');
      links += nav('#/logins', 'Login activity', parts[0] === 'logins');
    }
    links += nav('#/papers', 'Papers', parts[0] === 'papers'); // C10: Documents and Papers are one place (every department's papers and documents)
    links += nav('#/expenses', 'Expenses', parts[0] === 'expenses');
    links += nav('#/finance', 'Finance', parts[0] === 'finance');
    links += nav('#/setup', 'Setup', parts[0] === 'setup');
    links += `<div class="rail-group">Departments</div>` + S.depts.map((d) => nav(`#/dept/${d.id}`, esc(d.name), parts[0] === 'dept' && Number(parts[1]) === d.id, d.color, d.open_issues)).join(''); // the one number on a rail link is open problems (red); project counts live on the Overview
  } else {
    const d = S.depts[0] || deptOf(me.department_id);
    links += nav(`#/dept/${me.department_id}`, esc(d.name), parts[0] === 'dept', d.color);
    if (me.department_id == null) links += nav('#/papers', 'Papers', parts[0] === 'papers'); // C10: everyone else finds Papers (documents included) in their department
    if (canExpensesUI()) links += nav('#/expenses', 'Expenses', parts[0] === 'expenses');
    if (canFinUI()) links += nav('#/finance', 'Finance', parts[0] === 'finance');
  }
  return `${testStripHtml()}<div class="shell">
    <div class="rail-back ${S.railOpen ? '' : 'hide'}" data-act="rail-close"></div>
    <aside class="rail ${S.railOpen ? 'open' : ''}">
      ${brandHtml()}
      ${links}
      <div class="rail-foot"><div class="name" dir="auto">${esc(me.name)}</div><div class="role">${ROLE[me.role]}${me.department_id ? ' · <bdi>' + esc(deptOf(me.department_id).name) + '</bdi>' : ''}</div>
        <div class="row"><button class="btn sm quiet" data-act="my-account">My account</button><button class="btn sm quiet" data-act="logout">Sign out</button></div></div>
    </aside>
    <div class="main">
      <header class="topbar${out.topClass ? ' ' + out.topClass : ''}">
        <button class="btn quiet menu-btn" data-act="rail-open" aria-label="Menu">${icon('menu')}</button>
        <div class="top-title">${out.eyebrow ? `<div class="eyebrow">${out.eyebrow}</div>` : ''}<h1 dir="auto"${out.titleText ? ` title="${esc(out.titleText)}"` : ''}>${out.title}</h1>${out.sub ? `<div class="sub">${out.sub}</div>` : ''}</div>
        <div class="top-actions">${out.actions || ''}
        <button class="btn bell" data-act="notif-toggle" aria-label="${bellLabel()}" aria-haspopup="true" aria-expanded="false" aria-controls="notif-panel">${icon('bell')}${S.unread ? `<span class="badge" aria-hidden="true">${S.unread}</span>` : ''}</button></div>
        <div id="notif-panel" class="panel notif-panel hide"></div>
      </header>
      <div class="content">${out.html}</div>
    </div></div>`;
}
// ---------------------------------------------------------------- sign-in and choose-a-password (spec 6, 17.3)
// The owner's locked artwork (docs/design/signin/signin-prototype.html), styled by /css/signin.css. Every class and SVG id
// starts with si-. The template region below has no style="" and no on…= handler (check-assets scans it), so Stage 2's strict
// Content-Security-Policy works unchanged. signin.js (loaded by render() with a guarded dynamic import) only decorates it.
/* SIGNIN-TEMPLATE-START */
// the drawing sheet: a clinic floor plan at each side, the softened clearing behind the form, the corner marks
const SI_SHEET = `<div class="si-sheet" aria-hidden="true">
    <svg class="si-plan si-plan-l" viewBox="0 0 520 860" focusable="false">
      <defs>
        <g id="si-dental-chair">
          <rect x="0" y="-13" width="22" height="26" rx="8"/>
          <rect x="24" y="-25" width="66" height="50" rx="10"/>
          <rect x="92" y="-27" width="46" height="54" rx="7"/>
          <path d="M140,-22L198,-15Q204,-14 204,-8V8Q204,14 198,15L140,22Z"/>
          <rect x="96" y="-35" width="38" height="6" rx="3"/>
          <rect x="96" y="29" width="38" height="6" rx="3"/>
          <path d="M118,-27L124,-58"/>
          <rect x="100" y="-88" width="48" height="30" rx="5"/>
          <circle cx="40" cy="-62" r="15"/>
          <circle cx="40" cy="62" r="13"/>
          <circle cx="104" cy="50" r="9"/>
          <ellipse class="si-overhead" cx="58" cy="0" rx="40" ry="26"/>
        </g>
      </defs>
      <path class="si-w si-w3" pathLength="1" d="M520,0H0V860H520"/>
      <path class="si-w si-w3" pathLength="1" d="M520,10H10V850H520"/>
      <path class="si-w si-w1" pathLength="1" d="M400,10V180M400,270V460M400,550V750M400,840V850"/>
      <path class="si-w si-w1" pathLength="1" d="M406,10V180M406,270V460M406,550V750M406,840V850"/>
      <path class="si-w si-w2" pathLength="1" d="M400,283H10M400,289H10"/>
      <path class="si-w si-w2" pathLength="1" d="M400,571H10M400,577H10"/>
      <path class="si-dr" pathLength="1" d="M400,270H310A90,90 0 0 1 400,180"/>
      <path class="si-dr" pathLength="1" d="M400,550H310A90,90 0 0 1 400,460"/>
      <path class="si-dr" pathLength="1" d="M400,840H310A90,90 0 0 1 400,750"/>
      <g class="si-fx">
        <path d="M3.5,90V200M6.5,90V200M3.5,375V485M6.5,375V485M3.5,660V770M6.5,660V770"/>
        <path d="M400,180H406M400,270H406M400,460H406M400,550H406M400,750H406M400,840H406"/>
        <rect x="10" y="38" width="52" height="217"/><rect x="18" y="66" width="36" height="44" rx="8"/>
        <rect x="10" y="317" width="52" height="226"/><rect x="18" y="345" width="36" height="44" rx="8"/>
        <rect x="10" y="605" width="52" height="217"/><rect x="18" y="633" width="36" height="44" rx="8"/>
        <use href="#si-dental-chair" transform="translate(135 146)"/>
        <use href="#si-dental-chair" transform="translate(135 430)"/>
        <use href="#si-dental-chair" transform="translate(135 713)"/>
      </g>
    </svg>
    <svg class="si-plan si-plan-r" viewBox="0 0 520 860" focusable="false">
      <path class="si-w si-w3" pathLength="1" d="M0,0H520V860H0"/>
      <path class="si-w si-w3" pathLength="1" d="M0,10H510V850H0"/>
      <path class="si-w si-w1" pathLength="1" d="M120,10V140M120,230V340M120,430V556M120,646V760M120,840V850"/>
      <path class="si-w si-w1" pathLength="1" d="M114,10V140M114,230V340M114,430V556M114,646V760M114,840V850"/>
      <path class="si-w si-w2" pathLength="1" d="M120,240H510M120,246H510"/>
      <path class="si-w si-w2" pathLength="1" d="M120,440H510M120,446H510"/>
      <path class="si-w si-w2" pathLength="1" d="M120,660H510M120,666H510"/>
      <path class="si-dr" pathLength="1" d="M120,230H210A90,90 0 0 0 120,140"/>
      <path class="si-dr" pathLength="1" d="M120,430H210A90,90 0 0 0 120,340"/>
      <path class="si-dr" pathLength="1" d="M120,646H210A90,90 0 0 0 120,556"/>
      <path class="si-dr" pathLength="1" d="M120,840H200A80,80 0 0 0 120,760"/>
      <g class="si-fx">
        <path d="M513.5,70V200M516.5,70V200M513.5,480V620M516.5,480V620M513.5,760V800M516.5,760V800"/>
        <path d="M114,140H120M114,230H120M114,340H120M114,430H120M114,556H120M114,646H120M114,760H120M114,840H120"/>
        <path d="M230,10V62H458V240"/>
        <rect x="270" y="18" width="46" height="36" rx="8"/><rect x="336" y="18" width="46" height="36" rx="8"/>
        <rect x="466" y="120" width="36" height="44" rx="3"/><circle cx="484" cy="142" r="11"/>
        <path d="M124,340V250H506V436H124V430"/>
        <rect x="380" y="300" width="76" height="76" rx="4"/><circle cx="418" cy="338" r="24"/>
        <rect x="300" y="520" width="140" height="64" rx="3"/><path d="M345,532H395"/>
        <circle cx="370" cy="614" r="18"/>
        <rect x="320" y="474" width="32" height="30" rx="6"/><rect x="388" y="474" width="32" height="30" rx="6"/>
        <rect x="488" y="730" width="22" height="56" rx="3"/><ellipse cx="462" cy="758" rx="26" ry="17"/>
        <rect x="250" y="666" width="70" height="40" rx="6"/><ellipse cx="285" cy="684" rx="24" ry="12"/>
      </g>
    </svg>
    <div class="si-clearing"></div>
    <span class="si-mark si-tl"></span><span class="si-mark si-tr"></span>
    <span class="si-mark si-bl"></span><span class="si-mark si-br"></span>
  </div>`;

// the engraved monogram: layer 1 the M (a dark letter with a thin gold outline), layer 2 the K (folded brass that catches
// the light once at load). The "katchow" streak runs through both layers with the same band, so it reads as one stroke.
const SI_WALL = `<div class="si-wall" aria-hidden="true">
      <div class="si-wall-layer si-wall-m">
        <svg viewBox="-2 -2 249 152.45" focusable="false">
          <defs>
            <linearGradient id="si-wm-gold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="172" y2="150">
              <stop offset="0" stop-color="#F6D998"/>
              <stop offset=".5" stop-color="#E7BC76"/>
              <stop offset="1" stop-color="#B07535"/>
            </linearGradient>
            <linearGradient id="si-flash-band-grad">
              <stop offset="0" stop-color="#fff" stop-opacity="0"/>
              <stop offset=".22" stop-color="#fff" stop-opacity=".18"/>
              <stop offset=".38" stop-color="#fff" stop-opacity=".62"/>
              <stop offset=".5" stop-color="#fff" stop-opacity=".95"/>
              <stop offset=".62" stop-color="#fff" stop-opacity=".62"/>
              <stop offset=".78" stop-color="#fff" stop-opacity=".18"/>
              <stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </linearGradient>
            <mask id="si-wm-flash" maskUnits="userSpaceOnUse" x="-40" y="-40" width="330" height="240">
              <g transform="rotate(22 124 74)">
                <rect class="si-flash-band" x="92" y="-120" width="64" height="390" fill="url(#si-flash-band-grad)"/>
              </g>
            </mask>
            <filter id="si-flash-glow" x="-5%" y="-5%" width="110%" height="110%">
              <feGaussianBlur stdDeviation="1.1" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>
          <path class="si-m-fill" fill="#141312" fill-opacity=".5" d="M2.2 147.5V1.45H35.13L83.22 111.55 132.75 1.45H165.1V147.5H132.5V73.78L99.27 147.5H67.05L34.5 74.19V147.5Z"/>
          <g stroke="url(#si-wm-gold)">
            <path class="si-ln si-draw si-m-edge" pathLength="1" d="M83.22 111.55 35.13 1.45H2.2V147.5H34.5V74.19L67.05 147.5H83.16"/>
            <path class="si-ln si-draw si-m-edge" pathLength="1" d="M83.22 111.55 132.75 1.45H165.1V147.5H132.5V73.78L99.27 147.5H83.16"/>
            <path class="si-ln si-draw si-m-fold" pathLength="1" d="M2.2 1.45 34.5 74.19"/>
            <path class="si-ln si-draw si-m-fold" pathLength="1" d="M83.22 111.55 67.05 147.5"/>
            <path class="si-ln si-draw si-m-fold" pathLength="1" d="M165.1 1.45 132.5 73.78"/>
          </g>
          <g class="si-flash" mask="url(#si-wm-flash)" filter="url(#si-flash-glow)" fill="none" stroke="#FFF2D6" stroke-width=".85" stroke-linejoin="miter">
            <path d="M83.22 111.55 35.13 1.45H2.2V147.5H34.5V74.19L67.05 147.5H83.16"/>
            <path d="M83.22 111.55 132.75 1.45H165.1V147.5H132.5V73.78L99.27 147.5H83.16"/>
            <path d="M2.2 1.45 34.5 74.19M83.22 111.55 67.05 147.5M165.1 1.45 132.5 73.78" stroke-opacity=".7"/>
          </g>
        </svg>
      </div>
      <div class="si-wall-layer si-wall-k">
        <svg viewBox="-2 -2 249 152.45" focusable="false">
          <defs>
            <linearGradient id="si-wk-kl" gradientUnits="userSpaceOnUse" x1="159.82" y1="79.12" x2="229.14" y2="150.72">
              <stop offset="0.071" stop-color="#9C621E"/>
              <stop offset="0.214" stop-color="#B57A31"/>
              <stop offset="0.357" stop-color="#CB9144"/>
              <stop offset="0.5" stop-color="#DAA253"/>
              <stop offset="0.643" stop-color="#E5AE5F"/>
              <stop offset="0.786" stop-color="#EDBA6B"/>
              <stop offset="0.929" stop-color="#F5C87B"/>
            </linearGradient>
            <linearGradient id="si-wk-ku" gradientUnits="userSpaceOnUse" x1="200.96" y1="-7.43" x2="171.68" y2="85.59">
              <stop offset="0.071" stop-color="#C78D41"/>
              <stop offset="0.214" stop-color="#CA8E41"/>
              <stop offset="0.357" stop-color="#D49A4C"/>
              <stop offset="0.5" stop-color="#E2AC5E"/>
              <stop offset="0.643" stop-color="#EDBD6F"/>
              <stop offset="0.786" stop-color="#F5C97B"/>
              <stop offset="0.929" stop-color="#F9D07F"/>
            </linearGradient>
            <linearGradient id="si-wk-band">
              <stop offset="0" stop-color="#fff" stop-opacity="0"/>
              <stop offset=".5" stop-color="#fff" stop-opacity=".52"/>
              <stop offset="1" stop-color="#fff" stop-opacity="0"/>
            </linearGradient>
            <mask id="si-wk-flash" maskUnits="userSpaceOnUse" x="-40" y="-40" width="330" height="240">
              <g transform="rotate(22 124 74)">
                <rect class="si-flash-band" x="92" y="-120" width="64" height="390" fill="url(#si-flash-band-grad)"/>
              </g>
            </mask>
            <mask id="si-wk-sweep" maskUnits="userSpaceOnUse" x="140" y="-10" width="115" height="170">
              <g transform="rotate(22 196 74)">
                <rect class="si-band si-band-intro" x="-32" y="-110" width="64" height="370" fill="url(#si-wk-band)"/>
              </g>
            </mask>
          </defs>
          <g class="si-k-fill">
            <path fill="#141312" d="M150 55.5 151.25 54.28 243.11 148.45H209.8L183 120.5 150 87.3Z"/>
            <path fill="url(#si-wk-kl)" fill-opacity=".84" d="M150 55.5 151.25 54.28 243.11 148.45H209.8L183 120.5 150 87.3Z"/>
          </g>
          <path class="si-ln si-draw si-k-edge" pathLength="1" stroke="url(#si-wk-kl)" d="M150 87.3V55.5L151.25 54.28 243.11 148.45H209.8L183 120.5Z"/>
          <g class="si-k-fill">
            <path fill="#141312" d="M205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36 150 87.3V55.5Z"/>
            <path fill="url(#si-wk-ku)" fill-opacity=".84" d="M205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36 150 87.3V55.5Z"/>
          </g>
          <path class="si-ln si-draw si-k-edge" pathLength="1" stroke="url(#si-wk-ku)" d="M150 87.3V55.5L205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36Z"/>
          <g mask="url(#si-wk-sweep)">
            <path fill="url(#si-wk-kl)" d="M150 55.5 151.25 54.28 243.11 148.45H209.8L183 120.5 150 87.3Z"/>
            <path fill="url(#si-wk-ku)" d="M205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36 150 87.3V55.5Z"/>
            <path fill="#FFF1D2" fill-opacity=".38" d="M150 55.5 151.25 54.28 243.11 148.45H209.8L183 120.5 150 87.3Z"/>
            <path fill="#FFF1D2" fill-opacity=".38" d="M205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36 150 87.3V55.5Z"/>
          </g>
          <g class="si-flash" mask="url(#si-wk-flash)" filter="url(#si-flash-glow)">
            <path fill="#FFF6E4" fill-opacity=".72" d="M150 55.5 151.25 54.28 243.11 148.45H209.8L183 120.5 150 87.3Z"/>
            <path fill="#FFF6E4" fill-opacity=".72" d="M205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36 150 87.3V55.5Z"/>
            <path fill="none" stroke="#FFF2D6" stroke-width=".85" d="M150 87.3V55.5L205.16 0H239.3L184.6 55 167.5 70.95 166.94 70.36ZM150 87.3V55.5L151.25 54.28 243.11 148.45H209.8L183 120.5Z"/>
          </g>
        </svg>
      </div>
    </div>`;

const SI_ERROR = `<div class="si-error"><p class="form-error" id="si-error" role="alert"></p><svg class="si-error-icon" aria-hidden="true"><use href="/icons.svg#i-alert"/></svg></div>`;

// The frame both pages share: the sheet, the stage with the monogram (or the uploaded logo, spec 6.3) above or beside the
// column, and the title-block footer with the company line and the live date and clock (pre-filled here; signin.js ticks it).
function signinFrame(view, column, { ready = false } = {}) {
  const b = S.branding, now = new Date(), c = clockText(now), two = (n) => String(n).padStart(2, '0');
  const mark = b.logo ? `<div class="si-brand"><img class="si-brand-logo" src="${esc(b.logo)}" alt="${esc(b.name)}"></div>` : SI_WALL;
  return `${testStripHtml()}<div class="signin-page${b.logo ? ' si-has-logo' : ''}${ready ? ' is-ready si-no-intro' : ''}" data-view="${view}">
  ${SI_SHEET}
  <main class="si-stage"><div class="si-signin">${mark}${column}</div></main>
  <footer class="si-foot"><span><b>${esc(b.name)}</b>${b.tagline ? ` · ${esc(b.tagline)}` : ''}</span>
    <span class="si-stamp"><span>Roots · <time class="si-clock-date" datetime="${localDate(now)}">${c.date}</time></span> <span class="si-sep" aria-hidden="true">|</span> <span class="si-clock"><svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5.2"/><path d="M6 3.2V6l1.9 1.3"/></svg><time class="si-clock-time" datetime="${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}">${c.time}</time></span></span>
  </footer></div>`;
}

export function signinView() {
  return signinFrame('login', `<h1 id="si-title" class="si-title si-reveal r0">Sign in to Roots</h1>
    <p class="si-helper si-reveal r1">Every project, from design to delivery, in one system.</p>
    <form class="si-form" data-form="login" action="#" method="post" novalidate aria-labelledby="si-title">
      <div class="si-field si-reveal r2">
        <label class="si-label" for="si-email">Company email</label>
        <input class="si-input" id="si-email" name="email" type="email" autocomplete="username" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" required aria-describedby="si-error">
      </div>
      <div class="si-field si-reveal r3">
        <label class="si-label" for="si-password">Password</label>
        <div class="si-pw">
          <input class="si-input" id="si-password" name="password" type="password" autocomplete="current-password" required aria-describedby="si-error">
          <button class="si-toggle" type="button" data-act="si-show-password" aria-controls="si-password" aria-pressed="false">Show</button>
        </div>
      </div>
      <button class="si-primary si-reveal r4" type="submit">Sign in</button>
      ${SI_ERROR}
    </form>
    <p class="si-forgot si-reveal r5">Forgot your password? <span>Ask your coordinator.</span></p>`);
}

// The first sign-in: the same frame, already in its final state (no intro replay), the new password asked twice.
export function passwordView() {
  return signinFrame('password', `<h1 id="si-title" class="si-title si-reveal r0">Choose your password</h1>
    <p class="si-helper si-reveal r1">Welcome, <bdi>${esc(S.me.name.split(' ')[0])}</bdi>. Choose your own password to continue.</p>
    <form class="si-form" data-form="set-password" action="#" method="post" novalidate aria-labelledby="si-title">
      <input id="si-username" type="email" autocomplete="username" value="${esc(S.me.email || '')}" hidden>
      <div class="si-field si-reveal r2">
        <label class="si-label" for="si-next">New password (8+ characters)</label>
        <input class="si-input" id="si-next" name="next" type="password" autocomplete="new-password" minlength="8" required aria-describedby="si-error">
      </div>
      <div class="si-field si-reveal r3">
        <label class="si-label" for="si-again">Repeat it</label>
        <input class="si-input" id="si-again" name="again" type="password" autocomplete="new-password" minlength="8" required aria-describedby="si-error">
      </div>
      <button class="si-primary si-reveal r4" type="submit">Save password</button>
      ${SI_ERROR}
    </form>`, { ready: true });
}
/* SIGNIN-TEMPLATE-END */

// Usable at once (spec 6.2): any key press or click shows the whole sign-in form straight away. It lives here, not in the
// decorative signin.js, so it works even when that file is missing.
const signinReady = () => $('#app .signin-page:not(.is-ready)')?.classList.add('is-ready');
document.addEventListener('keydown', signinReady, true);
document.addEventListener('pointerdown', signinReady, true);

// Tab strips (U7): at 961 px and wider they wrap onto a second line; narrower, they scroll sideways between two visible edge
// arrows. tabArrows(root) puts every .tabs strip under root into a .tabs-bar with a previous and a next arrow (once), marks the bar
// .overflows when the strip is wider than its box on a narrow screen, enables each arrow while there is more to see on its side,
// and brings the active tab into view. Strips are never faded out or silently cut off.
const NARROW = '(max-width: 960px)';
function syncArrows(bar) {
  const t = bar.querySelector(':scope > .tabs'); if (!t) return;
  const over = matchMedia(NARROW).matches && t.scrollWidth - t.clientWidth > 2;
  bar.classList.toggle('overflows', over);
  const max = t.scrollWidth - t.clientWidth, pos = Math.abs(t.scrollLeft); // right-to-left strips count scrollLeft down from 0
  bar.querySelector(':scope > .tabs-arrow.prev').disabled = !over || pos <= 2;
  bar.querySelector(':scope > .tabs-arrow.next').disabled = !over || pos >= max - 2;
}
export function tabArrows(root = document) {
  $$('.tabs', root).forEach((t) => {
    let bar = t.parentElement;
    if (!bar.classList.contains('tabs-bar')) {
      bar = document.createElement('div'); bar.className = 'tabs-bar' + [...t.classList].filter((c) => c !== 'tabs').map((c) => ' ' + c).join('');
      t.before(bar); bar.append(t);
      bar.insertAdjacentHTML('afterbegin', `<button type="button" class="tabs-arrow prev" data-act="tabs-scroll" data-step="-1" tabindex="-1" aria-label="Show earlier tabs">${icon('chevron-left', { dir: true })}</button>`);
      bar.insertAdjacentHTML('beforeend', `<button type="button" class="tabs-arrow next" data-act="tabs-scroll" data-step="1" tabindex="-1" aria-label="Show more tabs">${icon('chevron-right', { dir: true })}</button>`);
      t.addEventListener('scroll', () => syncArrows(bar), { passive: true });
    }
    syncArrows(bar);
    const a = t.querySelector('.tab.active');
    if (a && bar.classList.contains('overflows')) { const ar = a.getBoundingClientRect(), tr = t.getBoundingClientRect(); t.scrollLeft += (ar.left + ar.width / 2) - (tr.left + tr.width / 2); syncArrows(bar); }
  });
}
window.addEventListener('resize', () => $$('.tabs-bar').forEach(syncArrows));
// same-page links fire no hashchange, so a tap on a rail link closes the phone menu here
document.addEventListener('click', (ev) => { if (ev.target.closest('.urgency-pick button')) return; if (S.railOpen && ev.target.closest('.rail a')) ACT['rail-close'](); });

Object.assign(UI, { shellHtml, testStripHtml, signinView, passwordView, tabArrows });
HOOKS.afterRender = () => tabArrows(document);

Object.assign(ACT, {
  'tabs-scroll': (el) => { const t = el.parentElement.querySelector(':scope > .tabs'); if (!t) return; const rtl = getComputedStyle(t).direction === 'rtl';
    t.scrollBy({ left: Math.max(120, t.clientWidth * 0.7) * Number(el.dataset.step) * (rtl ? -1 : 1), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
  // A big upload still going up (S.uploading, upload.js) would stop: ask first (final review M10), as closing the tab does.
  logout: async () => {
    const out = async () => { await api.post('/api/logout'); S.me = null; S.meSig = null; location.hash = ''; render(); };
    if (S.uploading > 0) confirmModal('Upload in progress', 'A file is still uploading. Signing out now stops it. Sign out anyway?', 'Sign out', out, true, { cancel: 'Keep uploading' });
    else await out();
  },
  // the open phone menu covers the page, so the rows under it stop counting as looked at (HOOKS.coverChanged, notifications.js)
  'rail-open': () => { S.railOpen = true; $('.rail')?.classList.add('open'); $('.rail-back')?.classList.remove('hide'); HOOKS.coverChanged?.(); $('.rail .nav.active, .rail .nav')?.focus(); },
  'rail-close': () => { S.railOpen = false; $('.rail')?.classList.remove('open'); $('.rail-back')?.classList.add('hide'); HOOKS.coverChanged?.(); },
  // the sign-in page's Show/Hide button beside the password (through the delegated click, so no listener to remove later)
  'si-show-password': (el) => { const pw = document.getElementById(el.getAttribute('aria-controls')); if (!pw) return; const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password'; el.textContent = show ? 'Hide' : 'Show'; el.setAttribute('aria-pressed', String(show)); },
});
Object.assign(FORM, {
  login: async (f, d) => { if (!String(d.email || '').trim() || !d.password) throw new Error('Enter your email and password.');
    // An in-app screen in the address (an email link's ?go=, or the page that was open when the session ended) is kept, so the person lands
    // on it (final review M3; render() still sends anyone to their home page when that screen is not theirs). Anything else is cleared.
    await api.post('/api/login', d); if (!/^#\/[^\s]*$/.test(location.hash)) location.hash = ''; setMe(await api.get('/api/me')); S.lastUnread = S.unread; S.meSig = null; S.accSub = S.mktSub = null; render(); }, // S.meSig = null: the next /api/me is the new baseline, never an "access updated" message
  'set-password': async (f, d) => { if (d.next !== d.again) throw new Error('The two passwords do not match.'); await api.post('/api/me/password', { next: d.next }); S.me.must_change_password = 0; S.meSig = null; toast('Password saved'); render(); },
});
