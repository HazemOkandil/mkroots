// Every screen each demo role can open, and the code that photographs them all at every size.
// The screen list relies on the fixed ids of the --demo data: departments 1..7 in the order Design, Site Engineers,
// Installation Engineers, Marketing, Sales, Accounting, Admin & Reception; projects 1..3 Design, 4 Installation, 5 Site.
import fs from 'node:fs';
import path from 'node:path';
import { launchEdge } from './cdp.mjs';
import { signIn } from './ui.mjs';
import { DEMO } from '../helpers/client.mjs';

export const SIZES = [[1920, 1080], [1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [360, 640]];
export const SIGNIN_SIZES = [[1920, 1080], [1366, 768], [390, 844], [375, 667]];

export const DEPTS = { design: 1, site: 2, installation: 3, marketing: 4, sales: 5, accounting: 6, reception: 7 };
// the tool tabs each department shows (its tools, in the app's own tab order). C3 (acceptance round 1): the Team tab shows only in a
// department with two or more active people, and the demo has two only in Design and Site, so every other department lists no Team screen.
// C10 (Task A8): Documents is part of Papers, so there is no Documents tab; Marketing (Documents tool, no Papers tool) shows Papers.
export const DEPT_TABS = { // harness.check.mjs asserts the Team entries below match team_count from the API
  design: ['projects', 'shots', 'requests', 'problems', 'papers', 'team'],
  site: ['projects', 'shots', 'requests', 'problems', 'papers', 'team'],
  installation: ['projects', 'shots', 'requests', 'problems', 'papers'],
  marketing: ['projects', 'marketing', 'requests', 'problems', 'papers'],
  sales: ['projects', 'requests', 'problems', 'papers'],
  accounting: ['projects', 'accounting', 'requests', 'problems', 'papers'],
  reception: ['log', 'requests', 'papers'],
};
const ACC_SUBS = ['journal', 'accounts', 'trial', 'pnl'];
const MKT_SUBS = ['pipeline', 'trading', 'podcast'];
const FIN_SUBS = ['overview', 'projects', 'journal', 'accounts', 'trial', 'pnl'];
const SETUP_SECTIONS = ['people', 'tasks', 'departments', 'email', 'backup', 'access', 'branding'];

const click = (sel) => `document.querySelector(${JSON.stringify(sel)}).click()`;

// the page-wide screens
const overviewScreens = () => [
  { name: 'overview', hash: '#/overview' },
  { name: 'activity', hash: '#/activity' },
  { name: 'logins-signins', hash: '#/logins/signins' },
  { name: 'logins-sessions', hash: '#/logins/sessions' },
];
// C10: the company-wide Papers page (the coordinator and CEO; everyone else has Papers as a department tab, in deptScreens)
const papersScreen = () => ({ name: 'papers', hash: '#/papers' });
// fix round M7: the documents filters of Papers, opened by address (the company-wide page, and a department's Papers tab)
const papersFilterScreens = () => ['department', 'company'].map((s) => ({ name: `papers-${s}`, hash: `#/papers?show=${s}` }));
const deptPapersFilters = (key) => ['department', 'company'].map((s) => ({ name: `dept-${key}-papers-${s}`, hash: `#/dept/${DEPTS[key]}/papers?show=${s}` }));
const financeScreens = () => FIN_SUBS.flatMap((sub) => ['ar', 'en'].map((lang) => ({
  name: `finance-${sub}-${lang}`, hash: `#/finance/${sub}`, setup: click(`[data-act=fin-lang][data-v=${lang}]`), ready: `document.querySelector('.fin')?.getAttribute('lang') === '${lang}'`,
})));
const setupScreens = (sections) => sections.map((s) => ({ name: `setup-${s}`, hash: `#/setup/${s}` }));

// one department: its tool tabs, with the sub-pages of Accounting and Marketing
function deptScreens(key) {
  const id = DEPTS[key];
  return DEPT_TABS[key].flatMap((tab) => {
    const hash = `#/dept/${id}/${tab}`;
    if (tab === 'accounting') return ACC_SUBS.map((sub) => ({ name: `dept-${key}-accounting-${sub}`, hash, setup: click(`[data-act=acc-sub][data-sub=${sub}]`), ready: `document.querySelector('[data-act=acc-sub][data-sub=${sub}]')?.classList.contains('active')` }));
    if (tab === 'marketing') return MKT_SUBS.map((sub) => ({ name: `dept-${key}-marketing-${sub}`, hash, setup: click(`[data-act=mkt-sub][data-sub=${sub}]`), ready: `document.querySelector('[data-act=mkt-sub][data-sub=${sub}]')?.classList.contains('active')` }));
    return [{ name: `dept-${key}-${tab}`, hash }];
  });
}
const drawerScreens = (project, tabs) => tabs.map((tab) => ({ name: `project-${project}-${tab}`, hash: `#/project/${project}/${tab}` }));
const mktProject = () => ({ name: 'mkt-project-1', hash: '#/mkt/1' });

const ALL_DEPTS = Object.keys(DEPTS).flatMap(deptScreens);
const OVERSIGHT_DRAWERS = [...drawerScreens(1, ['overview', 'tasks', 'papers', 'problems', 'requests', 'shots', 'finance']), ...drawerScreens(5, ['levels'])];
const SITE_DRAWER_TABS = ['overview', 'tasks', 'levels', 'papers', 'problems', 'requests', 'shots'];

// The 1.2 screens that open from a button rather than an address (pre-flight F24): the new-project form with the job-type radios,
// Mark done on a request, signing onto a project, a submission confirmed with the stored signature (sign once), and the Calls & visits
// search. They have no 1.1 counterpart, so a comparison with the 1.1 reference set skips them. Each comes last in its role's list.
// (The Team tab, Setup → Checklist items and the Finance waiting-entries banner are ordinary screens above: the banner shows on
// Finance → Overview because the demo has draft entries.)
const formOpen = (form) => `!!document.querySelector('#modal-root form[data-form=${form}]')`;
const newProjectForm = (key) => ({ name: `dept-${key}-new-project`, hash: `#/dept/${DEPTS[key]}/projects`, setup: click('#app [data-act=new-project]'), ready: `${formOpen('add-project')} && document.querySelectorAll('#modal-root input[name=job_type]').length === 2` });
const markDoneForm = () => ({ name: 'dept-design-requests-mark-done', hash: '#/dept/1/requests', setup: click('#app [data-act=req-done]'), ready: formOpen('req-done') });
const signForm = () => ({ name: 'project-1-sign-form', hash: '#/project/1/overview', setup: click('#drawer-root [data-act=sign]'), ready: formOpen('sign') });
// the designer signed onto project 1 in the demo, so this form offers "Confirm with my signature" (sign once); the lead types a name (C1)
const submitForm = () => ({ name: 'project-1-submit-form', hash: '#/project/1/tasks', setup: click('#drawer-root [data-act=submit-task]'), ready: formOpen('submission') });
const logSearchScreen = () => ({ name: 'dept-reception-log-search', hash: '#/dept/7/log',
  setup: `(() => { const i = document.querySelector('#app [data-log-q]'); i.value = 'Mona'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`,
  ready: `/ found$|^No entries match$/.test((document.querySelector('#app [data-log-count]')?.textContent || '').trim())` });

export const ROLE_SCREENS = {
  admin: [...overviewScreens(), papersScreen(), ...papersFilterScreens(), ...financeScreens(), ...setupScreens(SETUP_SECTIONS), ...ALL_DEPTS, ...deptPapersFilters('design'), ...OVERSIGHT_DRAWERS, mktProject(),
    newProjectForm('design'), markDoneForm(), signForm(), logSearchScreen()],
  // the CEO does not see the Overview, Activity or Login activity unless the coordinator allows it, and Setup shows only the standard tasks
  ceo: [papersScreen(), ...papersFilterScreens(), ...financeScreens(), ...setupScreens(['tasks']), ...ALL_DEPTS, ...deptPapersFilters('design'), ...OVERSIGHT_DRAWERS, mktProject(), newProjectForm('design'), markDoneForm()],
  dlead: [...deptScreens('design'), ...drawerScreens(1, ['overview', 'tasks', 'papers', 'problems', 'requests', 'shots']), newProjectForm('design'), markDoneForm(), signForm(), submitForm()],
  dmem: [...deptScreens('design'), ...deptPapersFilters('design'), ...drawerScreens(1, ['overview', 'tasks', 'papers', 'problems', 'requests', 'shots']), signForm(), submitForm()],
  slead: [...deptScreens('site'), ...drawerScreens(5, SITE_DRAWER_TABS), newProjectForm('site')],
  smem: [...deptScreens('site'), ...drawerScreens(5, SITE_DRAWER_TABS)],
  ilead: [...deptScreens('installation'), ...drawerScreens(4, SITE_DRAWER_TABS), newProjectForm('installation')],
  sales: [...deptScreens('sales')],
  mkt: [...deptScreens('marketing'), mktProject()],
  acc: [...deptScreens('accounting'), ...financeScreens()],
  rec: [...deptScreens('reception'), logSearchScreen()],
};
for (const who of Object.keys(DEMO)) if (!ROLE_SCREENS[who]) throw new Error(`ROLE_SCREENS has no entry for ${who}`);

// ---------------------------------------------------------------- photographing

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isPhone = (w) => w <= 430;
const esc = (s) => JSON.stringify(s);

// What the page must show before the screen counts as open (derived from the hash, written for the 1.1 markup).
export function readyExpr(hash) {
  let m;
  if (/\?show=\w+$/.test(hash)) return `!!document.querySelector('.papers-filter .tab.active[href=${esc(hash)}]')`; // a Papers filter (C10): that filter is the active one
  if ((m = /^#\/dept\/(\d+)\/(\w+)/.exec(hash))) return `!!document.querySelector('.shell .tabs .tab.active[href=${esc(`#/dept/${m[1]}/${m[2]}`)}]')`;
  if ((m = /^#\/setup\/(\w+)/.exec(hash)) || (m = /^#\/logins\/(\w+)/.exec(hash))) return `!!document.querySelector('.shell .tabs .tab.active[href=${esc(hash)}]')`;
  if ((m = /^#\/project\/(\d+)\/(\w+)/.exec(hash))) return `!!document.querySelector('#drawer-root .tab.active[href=${esc(hash)}]')`;
  if ((m = /^#\/finance\/(\w+)/.exec(hash))) return `!!document.querySelector('.fin-nav .nav.active[href=${esc(hash)}]') || !!document.querySelector('.fin')`;
  if (hash === '#/overview') return `!!document.querySelector('.shell .stats .stat')`;
  if (hash === '#/activity') return `!!document.querySelector('#activity-list')`;
  return `!!document.querySelector('.shell h1')`;
}
export const PROBLEM_EXPR =`!!document.querySelector('.toast.err') || /Could not load|That page does not exist|Not found/.test(document.querySelector('.content, .fin-main, #drawer-root')?.innerText || '')`;

export async function openScreen(page, screen) {
  // a dialog left open by the screen before (the form screens above) is closed first, the way its Cancel button closes it
  await page.eval(`(() => { const m = document.querySelector('#modal-root'); if (m && m.firstChild) { m.querySelector('[data-act=modal-close]')?.click(); if (m.firstChild) m.innerHTML = ''; } return true; })()`);
  const here = await page.eval('location.hash');
  // A drawer opens over the home page, never over whatever was shot before; a screen shot again from the same hash starts from home too.
  const fromHome = (screen.hash.startsWith('#/project/') && !here.startsWith('#/project/')) || (here === screen.hash && !screen.setup);
  if (fromHome && here !== '#/') { await page.eval(`location.hash = '#/'`); await page.waitFor(`!!document.querySelector('.shell, .fin')`); await page.settle(); await sleep(120); }
  if ((await page.eval('location.hash')) !== screen.hash) await page.eval(`location.hash = ${esc(screen.hash)}`);
  let ready = true;
  try { await page.waitFor(readyExpr(screen.hash), 10000); } catch { ready = false; }
  await page.settle();
  if (screen.setup) {
    await page.eval(screen.setup); await sleep(120);
    try { await page.waitFor(screen.ready || readyExpr(screen.hash), 10000); } catch { ready = false; }
    await page.settle();
  }
  await page.eval('document.fonts.ready.then(() => true)');
  await sleep(200);
  return ready;
}

// Photograph every screen of every role at every size. Returns the index (also written to <outDir>/index.json).
//   who: only these roles. match: only screens whose name matches this RegExp. concurrency: sizes shot at the same time.
export async function shootAll(demo, outDir, { sizes = SIZES, who = null, match = null, concurrency = 1, edgePath, log = () => {} } = {}) {
  const roles = (who || Object.keys(ROLE_SCREENS)).map((w) => { if (!ROLE_SCREENS[w]) throw new Error(`Unknown role "${w}"`); return w; });
  const browser = await launchEdge(edgePath ? { edgePath } : {});
  const shots = [];
  try {
    for (const role of roles) {
      const screens = ROLE_SCREENS[role].filter((s) => !match || match.test(s.name));
      if (!screens.length) continue;
      const queue = [...sizes];
      const worker = async () => {
        for (let size; (size = queue.shift());) {
          const [w, h] = size;
          const page = await browser.newPage({ width: w, height: h, mobile: isPhone(w), reducedMotion: true });
          try {
            await page.block(['*fonts.googleapis.com*', '*fonts.gstatic.com*']); // stay offline: nothing leaves this computer
            await page.goto(demo.base + '/'); await signIn(page, demo, role);
            for (const s of screens) {
              const errorsBefore = page.consoleErrors.length;
              let ready = false, problem = false, error = null;
              try { ready = await openScreen(page, s); problem = await page.eval(PROBLEM_EXPR); } catch (e) { error = e.message; }
              const rel = `${role}/${s.name}-${w}x${h}.png`;
              await page.screenshot(path.join(outDir, rel));
              shots.push({ who: role, name: s.name, hash: s.hash, width: w, height: h, file: rel, ready, problem, consoleErrors: page.consoleErrors.length - errorsBefore, ...(error ? { error } : {}) });
              log(`${role} ${s.name} ${w}x${h}${ready && !problem && !error ? '' : '  [!] ' + (error || (problem ? 'error shown on the page' : 'did not finish opening'))}`);
            }
          } finally { await page.close(); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, sizes.length) }, worker));
    }
  } finally { await browser.close(); }
  const order = (s) => roles.indexOf(s.who) * 1e6 + ROLE_SCREENS[s.who].findIndex((x) => x.name === s.name) * 100 + sizes.findIndex(([w, h]) => w === s.width && h === s.height);
  shots.sort((a, b) => order(a) - order(b));
  const index = { generated: new Date().toISOString(), sizes: sizes.map(([w, h]) => `${w}x${h}`), count: shots.length, shots };
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(index, null, 2));
  return index;
}
