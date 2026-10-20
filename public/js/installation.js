/* Installation 1.6 (docs/specs/2026-10-12-installation-engineers-design.md): the renderer of the Installation tabs of a department page:
   Jobs (inst_jobs) and Service calls (inst_intake) here, Clinics & devices (inst_register) in inst-register.js. dept.js hands these tabs over
   before it would fetch /api/departments/<id>/workspace (spec 14.5), so they never load the department's logs, projects, requests and papers.
   The server decides who may see what; this page only leaves out what the person cannot use. Task 4 builds the frame; later tasks fill it. */
import { UI, api, empty } from './core.js';
import { esc } from './format.js';
import { deptTabs } from './dept.js';

// The page frame every Installation tab shares: the department's title and its tab strip, then the tab's own body.
// dep: the department as /api/me lists it (S.allDepts), never the workspace.
export const instPage = (dep, tab, body, actions = '') => ({
  eyebrow: 'Department', title: esc(dep.name), actions,
  html: `${deptTabs(dep, tab)}<div class="inst-page" data-tab="${esc(tab)}">${body}</div>`,
});

// Jobs (5.1): the engineer's home. GET /api/inst/home gives its sections; Task 9 fills them.
async function jobsTab(dep) {
  const home = await api.get('/api/inst/home');
  const sections = Object.entries((home && home.sections) || {});
  const body = sections.length ? '' : `<div class="panel">${empty('No jobs yet', 'Doctors\' calls, service jobs and site visits for Installation will appear here.')}</div>`;
  return instPage(dep, 'inst_jobs', body);
}

// Service calls (5.9): the calls this department passed to Installation. Task 9 lists them.
async function callsTab(dep) {
  return instPage(dep, 'inst_intake', `<div class="panel">${empty('No calls sent yet', 'When a doctor calls about a device, pass the call to Installation here and follow it until the visit is done.')}</div>`);
}

UI.instTab = (dep, tab) => {
  if (tab === 'inst_jobs') return jobsTab(dep);
  if (tab === 'inst_intake') return callsTab(dep);
  if (tab === 'inst_register' && UI.instRegister) return UI.instRegister(dep);
  return instPage(dep, tab, `<div class="panel">${empty('Nothing to show yet')}</div>`);
};
