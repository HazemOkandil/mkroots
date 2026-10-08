/* DentFlow shell: the rail, the top bar, the tab edge fades, the brand, the TEST COPY strip, and the sign-in and
   choose-a-password pages (registered as UI.shellHtml, UI.testStripHtml, UI.signinView and UI.passwordView). */
import { S, UI, HOOKS, ACT, FORM, api, $, $$, render, setMe, toast, isOversight, seesOv, modsOf, deptOf, canFinUI } from './core.js';
import { esc, cssUrl, ROLE, icon } from './format.js';
import { bellLabel } from './notifications.js';

const ROOTS_ART = `<svg class="roots" viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <path d="M420 -20 C 380 120, 520 200, 470 330 S 300 480, 360 620 S 560 760, 520 940"/>
  <path d="M470 330 C 560 380, 640 360, 700 470 S 640 640, 720 760"/>
  <path d="M360 620 C 280 640, 220 700, 190 800 S 120 900, 60 940"/>
  <path d="M420 -20 C 300 80, 200 180, 160 320 S 240 520, 120 640"/>
</svg>`;

export const brandHtml = () => { const w = S.branding.name.trim().split(/\s+/); const first = w[0] || 'MK', rest = w.slice(1).join(' ');
  return `<a class="brand" href="#/" aria-label="${esc(S.branding.name)}">${S.branding.logo || S.branding.name.trim().toLowerCase() === 'mk roots' ? `<img src="${esc(S.branding.logo || 'logo.png')}" alt="${esc(S.branding.name)}">` : `<span class="mark"><span class="mk">${esc(first.toUpperCase())}</span>${rest ? `<span class="roots">${esc(rest.toUpperCase())}</span>` : ''}<span class="tk">${esc((S.branding.tagline || 'DentFlow').toUpperCase())}</span></span>`}</a>`; };
export const testStripHtml = () => (S.test ? '<div id="test-strip" role="note">TEST COPY</div>' : '');

export function shellHtml(out, parts) {
  const me = S.me; const nav = (to, label, active, dot, count, alert) =>
    `<a class="nav ${active ? 'active' : ''}" href="${to}" ${active ? 'aria-current="page"' : ''}>${dot ? `<i class="dot" style="background:${esc(dot)}"></i>` : ''}<span class="grow ellipsis">${label}</span>${count ? `<span class="count ${alert ? 'alert' : ''}">${count}</span>` : ''}</a>`;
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
        <button class="btn ghost menu-btn" data-act="rail-open" aria-label="Menu">${icon('menu')}</button>
        <div class="top-title">${out.eyebrow ? `<div class="eyebrow">${out.eyebrow}</div>` : ''}<h1>${out.title}</h1>${out.sub ? `<div class="sub">${out.sub}</div>` : ''}</div>
        <div class="top-actions">${out.actions || ''}
        <button class="btn bell" data-act="notif-toggle" aria-label="${bellLabel()}" aria-haspopup="true" aria-expanded="false" aria-controls="notif-panel">Notifications${S.unread ? `<span class="badge" aria-hidden="true">${S.unread}</span>` : ''}</button></div>
        <div id="notif-panel" class="panel notif-panel hide"></div>
      </header>
      <div class="content">${out.html}</div>
    </div></div>`;
}
function gate(inner) {
  const photo = S.branding.photo;
  return `${testStripHtml()}<div class="gate"><div class="gate-art ${photo ? '' : 'logo-hero'}" ${photo ? `style="background-image:url('${cssUrl(photo)}')"` : ''}>${photo ? '' : ROOTS_ART + `<div class="hero-logo"><img src="${esc(S.branding.logo || 'logo.png')}" alt="${esc(S.branding.name)}"></div>`}<div class="tag"><div class="eyebrow">Smart medical turnkey projects</div><h2>Every project, every department, <em>one place.</em></h2><p>From concept and design to installation — submitted, verified and tracked step by step.</p></div></div>
    <div class="gate-form"><div class="gate-card">${photo ? brandHtml() : ''}${inner}</div></div></div>`;
}
export function signinView() {
  return gate(`<h1>Welcome back</h1><p class="lead">Sign in with your company email.</p>
    <form data-form="login"><label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="username" required></label>
    <label class="field"><span>Password</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
    <div class="form-error"></div><button class="btn primary block" type="submit">Sign in</button></form>`);
}
export function passwordView() {
  return gate(`<h1>Welcome, ${esc(S.me.name.split(' ')[0])}</h1><p class="lead">Choose your own password to continue.</p>
    <form data-form="set-password"><label class="field"><span>New password (8+ characters)</span><input class="input" name="next" type="password" autocomplete="new-password" minlength="8" required></label>
    <label class="field"><span>Repeat it</span><input class="input" name="again" type="password" autocomplete="new-password" required></label>
    <div class="form-error"></div><button class="btn primary block" type="submit">Save password</button></form>`);
}

// horizontal tab strips scroll without a bar; tabFades() marks the clipped edges (.fade-l / .fade-r). Since 1.2 the CSS draws no
// fade for them (tabs are never faded out); visible edge arrows replace this in Task 17.
export function tabFades() { $$('.tabs, .top-actions > .row').forEach((t) => { const max = t.scrollWidth - t.clientWidth; t.classList.toggle('fade-r', max > 2 && t.scrollLeft < max - 2); t.classList.toggle('fade-l', max > 2 && t.scrollLeft > 2); }); }
document.addEventListener('scroll', (ev) => { if (ev.target.matches && ev.target.matches('.tabs, .top-actions > .row')) tabFades(); }, true);
window.addEventListener('resize', () => tabFades());
// same-page links fire no hashchange, so a tap on a rail link closes the phone menu here
document.addEventListener('click', (ev) => { if (ev.target.closest('.urgency-pick button')) return; if (S.railOpen && ev.target.closest('.rail a')) ACT['rail-close'](); });

Object.assign(UI, { shellHtml, testStripHtml, signinView, passwordView });
HOOKS.afterRender = tabFades;

Object.assign(ACT, {
  logout: async () => { await api.post('/api/logout'); S.me = null; location.hash = ''; render(); },
  'rail-open': () => { S.railOpen = true; $('.rail')?.classList.add('open'); $('.rail-back')?.classList.remove('hide'); $('.rail .nav.active, .rail .nav')?.focus(); },
  'rail-close': () => { S.railOpen = false; $('.rail')?.classList.remove('open'); $('.rail-back')?.classList.add('hide'); },
});
Object.assign(FORM, {
  login: async (f, d) => { await api.post('/api/login', d); location.hash = ''; setMe(await api.get('/api/me')); S.lastUnread = S.unread; render(); },
  'set-password': async (f, d) => { if (d.next !== d.again) throw new Error('The two passwords do not match.'); await api.post('/api/me/password', { next: d.next }); S.me.must_change_password = 0; toast('Password saved'); render(); },
});
