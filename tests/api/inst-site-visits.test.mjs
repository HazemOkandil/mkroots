// Installation 1.6 Task 13: the two project site visits (spec R-2, R-3, 2.2 site-visit rows, 2.3 owner answers Q1 and Q14, 3.3 the project's own
// department, 4.4 inst_project_links, 4.8 Site visits rows, 5.17 data, 5.18, 6.11 as rewritten by R-2, 9.2, 12.4 risk 2, 14.6.11). Visit 1 is
// created when a fit-out project STARTS (site handover, before any modification); visit 2 when the stage that completes the services connections
// ("MEP rough-in") reaches 100%. Nothing happens while the stages are "Not chosen yet"; nothing is retroactive; the 07:00 safety net creates a
// missed visit only after the project was armed and the stages chosen; a cancelled or declined visit is never re-created automatically. Points to
// fix go to Site as one ordinary request (F3: from the reporting engineer, system:true, project_id NULL). Site sees only the tag (C11).
// Pre-flight F1 (no start-up tick under QA), F10 (the job's `now` is the real clock here), F15, F17 (hook_failed names the hook), F20 (start =
// any move out of brief or a first stage above 0%); Task 1 M3 (the start hook re-fires after back-to-brief: one visit 1, ever); Task 2 M1 (the
// scheduler tick around the morning job).
// Run: node --test tests/api/inst-site-visits.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../helpers/client.mjs';
import { startInst, crew, sql, row, idsOf, notes, runJob, mkDevice, take, sendPlan, dayPlus, book, report, photo } from '../helpers/inst.mjs';

let d, c, ids, admin, ceo, t1, slead, smem, acc, SITE, INST, STD, SHORT, MEP_STD, MEP_SHORT, VISITS_DEFAULT, NILE, LAB, OLD;
const TODAY = dayPlus(0);
const MORNING = () => new Date().toISOString(); // F10: the safety net compares stored moments with each other, the job's own clock is today
// Site's working days by default: Saturday to Thursday (spec 1.5 "Working day")
const WORK = [6, 0, 1, 2, 3, 4];
function addWorkDaysLocal(day, n) {
  let t = Date.parse(day + 'T00:00:00Z');
  for (let i = 0; i < n; i++) { do t += 864e5; while (!WORK.includes(new Date(t).getUTCDay())); }
  return new Date(t).toISOString().slice(0, 10);
}
const ok = (r) => { assert.equal(r.status, 200, r.text); return r.json; };
const jobsOf = (p) => sql(d, (x) => x.prepare('SELECT * FROM inst_jobs WHERE project_id=? ORDER BY id').all(p));
const visitJobs = (p, n) => jobsOf(p).filter((j) => j.site_visit_no === n);
const levelsOf = (p) => sql(d, (x) => x.prepare('SELECT * FROM levels WHERE project_id=? ORDER BY sort, id').all(p));
const first = (p) => levelsOf(p)[0].id;
const mep = (p) => levelsOf(p).find((l) => /^mep rough-in/i.test(l.name)).id;
const stageNamed = (p, name) => levelsOf(p).find((l) => l.name === name.trim()).id;
const pname = (p) => row(d, 'projects', p).name;
const linkOf = (p) => sql(d, (x) => x.prepare('SELECT * FROM inst_project_links WHERE project_id=?').get(p));
const jobDevices = (j) => sql(d, (x) => x.prepare('SELECT device_id FROM inst_job_devices WHERE job_id=? AND removed_at IS NULL ORDER BY device_id').all(j).map((r) => r.device_id));
const plannedOf = (p) => sql(d, (x) => x.prepare(`SELECT id FROM inst_devices WHERE project_id=? AND status='planned' ORDER BY id`).all(p).map((r) => r.id));
const siteVisits = async () => ok(await admin.req('GET', '/api/inst/site-visits'));
const has = (list, p) => list.some((x) => x.project_id === p);
async function setVisits(who, cfg) { return ok(await who.req('PUT', '/api/inst/settings', { inst_visit_stages: typeof cfg === 'string' ? cfg : JSON.stringify(cfg) })); }
const progress = (levelId, n, who = slead) => who.req('PATCH', `/api/levels/${levelId}`, { progress: n });
const phase = async (p, ph, who = slead) => ok(await who.req('PATCH', `/api/projects/${p}`, { phase: ph }));
let seq = 0;
// A fit-out project of Site Engineers, made by its lead (so Installation links it and makes its clinic): its stages from a template (the
// coordinator's Set up stages), or hand-made ones (`stages`, possibly none), and `planned` planned devices of the project at its clinic.
async function siteProject({ template = 'standard', stages, planned = 0 } = {}) {
  const nm = `Visit fixture ${Date.now().toString(36)}${++seq}`;
  const p = ok(await createProject(slead, { name: nm, doctor: `Dr. ${nm}`, department_id: SITE })).id;
  if (stages) for (const s of stages) ok(await admin.req('POST', `/api/projects/${p}/levels`, { name: s }));
  else {
    const pv = ok(await admin.req('POST', `/api/projects/${p}/stages/preview`, { template_id: template === 'short' ? SHORT : STD, start_date: TODAY })).stages;
    ok(await admin.req('PUT', `/api/projects/${p}/stages`, { stages: pv.map((s) => ({ name: s.name, start_date: s.start_date, end_date: s.end_date, template_item_id: s.template_item_id })) }));
  }
  for (let i = 0; i < planned; i++) await mkDevice(t1, { clinic_id: linkOf(p).clinic_id, project_id: p, status: 'planned', room: `Operatory ${i + 1}` });
  return p;
}
async function startedProject(o) { const p = await siteProject(o); await phase(p, 'in_progress'); return p; }
const hookLog = async (body) => ok(await admin.req('POST', '/api/test/hook-log', body));

before(async () => {
  d = await startInst();
  c = await crew(d);
  ({ admin, ceo, t1, slead, smem, acc } = c);
  ids = await idsOf(c);
  const dep = (k) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(k).id);
  SITE = dep('site'); INST = dep('installation');
  const templates = ok(await admin.req('GET', `/api/stage-templates?department=${SITE}`)).templates;
  const std = templates.find((t) => t.name === 'Standard clinic fit-out'), short = templates.find((t) => t.name === 'Short job (4 stages)');
  STD = std.id; SHORT = short.id;
  MEP_STD = std.items.find((i) => /^MEP rough-in/.test(i.name)); MEP_SHORT = short.items.find((i) => /^MEP rough-in/.test(i.name));
  VISITS_DEFAULT = {
    1: { on: true, label: 'Site handover survey', mode: 'check' },
    2: { on: true, label: 'Connections check', mode: 'check', items: [{ id: MEP_STD.id, name: MEP_STD.name }, { id: MEP_SHORT.id, name: MEP_SHORT.name }], names: ['MEP rough-in'], none: [] },
  };
  const proj = (name) => sql(d, (x) => x.prepare('SELECT id FROM projects WHERE name=?').get(name).id);
  NILE = proj('Nile Dental Center — Fit-out'); LAB = proj('Lab case — Dr Salwa'); OLD = proj('Old fit-out — Dr Adel');
});
const EXPECTED_ERRORS = /Hook instOn(Progress|ProjectStart) failed: made to fail by the QA switch fail_hook|Scheduled job cleanup failed: made to fail by the QA switch fail_job/;
after(async () => { await d.stop(); assert.deepEqual(d.errors().filter((l) => !EXPECTED_ERRORS.test(l)), []); });

test('not chosen yet: a project starts and reaches 100% on MEP rough-in, and nothing is created', async () => {
  const p = await siteProject();
  await phase(p, 'in_progress'); ok(await progress(mep(p), 100));
  assert.equal(jobsOf(p).length, 0);
  // the start is still recorded (so a later Setup save lists it as started before visits were switched on)
  assert.ok(linkOf(p).started_at);
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(jobsOf(p).length, 0, 'the safety net creates nothing either');
  const sv = await siteVisits();
  assert.ok(!has(sv.stage_not_found, p) && !has(sv.started_before_on, p) && !has(sv.finished_before_on, p), 'nothing is listed while Not chosen yet');
});

test('visit 1 is created when the project starts, once, with Visit by 3 working days later (skipping Friday)', async () => {
  await setVisits(admin, VISITS_DEFAULT);
  const p = await siteProject({ template: 'short' });
  await phase(p, 'in_progress'); ok(await progress(first(p), 10)); ok(await progress(first(p), 0)); ok(await progress(first(p), 20));
  // Task 1 M3: back to brief and started again: still one visit 1, ever
  await phase(p, 'brief'); ok(await progress(first(p), 0)); await phase(p, 'in_progress');
  const v1 = visitJobs(p, 1);
  assert.equal(v1.length, 1); assert.equal(v1[0].title, `Site visit 1 — ${pname(p)} (site handover)`);
  assert.equal(v1[0].due_by, addWorkDaysLocal(TODAY, 3)); assert.equal(v1[0].due_reason, 'visit1'); assert.equal(v1[0].site_mode, 'check');
  assert.deepEqual([v1[0].kind, v1[0].origin, v1[0].urgency, v1[0].created_by, v1[0].status, v1[0].level_id], ['site_visit', 'site_visit', 3, null, 'new', first(p)]);
  assert.equal(notes(d, ids.t1, `Site visit 1 is due: ${pname(p)}`)[0].major, 1);
  assert.ok(!notes(d, ids.admin, `Site visit 1 is due: ${pname(p)}`)[0].major, 'the coordinator: normal');
  const heads = notes(d, ids.slead, `Installation visit 1 is due: ${pname(p)}`);
  assert.equal(heads.length, 1); assert.equal(heads[0].link, `#/project/${p}/levels`); assert.ok(!heads[0].major);
  assert.equal(visitJobs(p, 2).length, 0);
});

test('visit 2: template match; 100 → 90 → 100 and parallel saves → exactly one job', async () => {
  const p = await startedProject({ template: 'standard' });
  const [a, b] = await Promise.all([progress(mep(p), 100, slead), progress(mep(p), 100, smem)]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  ok(await progress(mep(p), 90)); ok(await progress(mep(p), 100));
  const v2 = visitJobs(p, 2);
  assert.equal(v2.length, 1); assert.equal(v2[0].title, `Site visit 2 — ${pname(p)} (after MEP rough-in (electrical, plumbing, HVAC, medical gas))`);
  assert.deepEqual([v2[0].level_id, v2[0].site_mode, v2[0].due_by], [mep(p), 'check', null]);
  assert.equal(notes(d, ids.slead, `Installation visit 2 is due: ${pname(p)}`).length, 1);
  const sv = await siteVisits(), mine = sv.projects.find((x) => x.project_id === p);
  assert.deepEqual([mine.visit2.how, mine.visit2.level.id, mine.visit2.progress, mine.visit2.job_id], ['template', mep(p), 100, v2[0].id]);
  assert.equal(mine.visit1.job_id, visitJobs(p, 1)[0].id);
});

test('after a template item is replaced, visit 2 still matches by the stored name', async () => {
  const p = await startedProject({ template: 'standard' });
  // a template edit gives the stage a new item id with the same name; the level now points to it
  const fresh = sql(d, (x) => Number(x.prepare('INSERT INTO stage_template_items (template_id,name,days,sort) VALUES (?,?,?,?)').run(STD, MEP_STD.name, 10, 99).lastInsertRowid));
  sql(d, (x) => x.prepare('UPDATE levels SET template_item_id=? WHERE id=?').run(fresh, mep(p)));
  ok(await progress(mep(p), 100));
  assert.equal(visitJobs(p, 2).length, 1);
  assert.equal((await siteVisits()).projects.find((x) => x.project_id === p).visit2.how, 'name');
  sql(d, (x) => x.prepare('DELETE FROM stage_template_items WHERE id=?').run(fresh));
});

let tplProject;
test('per-project choice only while "No stage matched"', async () => {
  tplProject = await startedProject({ template: 'standard' });
  const someLevel = first(tplProject);
  const r = await admin.req('PUT', `/api/inst/projects/${tplProject}/link`, { visit2_level_id: someLevel });
  assert.deepEqual([r.status, r.json.error], [409, 'Visit 2 already follows a stage of this project.']);
  // hand-made stages that match nothing: oversight picks one, and it is followed
  const hand = await siteProject({ stages: ['Survey', 'Walls and services'] });
  await phase(hand, 'in_progress');
  let sv = await siteVisits();
  assert.ok(has(sv.stage_not_found, hand)); assert.equal(sv.projects.find((x) => x.project_id === hand).visit2.how, 'no_match');
  ok(await admin.req('PUT', `/api/inst/projects/${hand}/link`, { visit2_level_id: stageNamed(hand, 'Walls and services') }));
  sv = await siteVisits();
  assert.ok(!has(sv.stage_not_found, hand)); assert.equal(sv.projects.find((x) => x.project_id === hand).visit2.how, 'project');
  assert.equal(notes(d, ids.ceo, `Coordinator changed the site visits of ${pname(hand)}: visit 2 follows Walls and services`).length, 1, 'the other of you is told');
  // and while it is the project's own choice it can still be changed
  assert.equal((await admin.req('PUT', `/api/inst/projects/${hand}/link`, { visit2_level_id: stageNamed(hand, 'Survey') })).status, 200);
  ok(await admin.req('PUT', `/api/inst/projects/${hand}/link`, { visit2_level_id: stageNamed(hand, 'Walls and services') }));
  ok(await progress(stageNamed(hand, 'Walls and services'), 100));
  assert.equal(visitJobs(hand, 2).length, 1);
  assert.equal(visitJobs(hand, 2)[0].title, `Site visit 2 — ${pname(hand)} (after Walls and services)`);
});

test('Site visits coming up: from the Coming up % (80), or ending within 7 days, with no alert; no devices listed shows', async () => {
  const p = await startedProject({ template: 'standard' });
  ok(await progress(mep(p), 70));
  assert.ok(!(await siteVisits()).coming_up.some((x) => x.project_id === p && x.visit === 2), 'at 70% and ending weeks away: not yet');
  ok(await progress(mep(p), 80));
  const e = (await siteVisits()).coming_up.find((x) => x.project_id === p && x.visit === 2);
  assert.ok(e); assert.deepEqual([e.level.id, e.progress, e.no_devices], [mep(p), 80, true]);
  assert.ok(ok(await t1.req('GET', '/api/inst/home')).sections.site_visits.some((x) => x.project_id === p), 'on the engineers\' Jobs home');
  assert.equal(visitJobs(p, 2).length, 0);
  assert.equal(notes(d, ids.t1, `Site visit 2 is due: ${pname(p)}`).length, 0, 'no alert');
  // a stage that ends within 7 days is coming up whatever its %
  sql(d, (x) => x.prepare('UPDATE levels SET end_date=? WHERE id=?').run(dayPlus(5), mep(p)));
  ok(await progress(mep(p), 10));
  assert.ok((await siteVisits()).coming_up.some((x) => x.project_id === p && x.visit === 2));
});

test('RF4 hand-made stages still get both visits or a visible "No stage matched"', async () => {
  const none = await siteProject({ stages: [] }); await phase(none, 'in_progress');
  assert.equal(visitJobs(none, 1).length, 1);
  assert.equal(visitJobs(none, 1)[0].level_id, null, 'no stage to hang it on');
  let sv = await siteVisits();
  assert.ok(has(sv.stage_not_found, none));
  const twin = await siteProject({ stages: ['Survey', 'mep  Rough-In ', 'MEP rough-in'] }); ok(await progress(stageNamed(twin, 'mep  Rough-In'), 100));
  assert.equal(visitJobs(twin, 2).length, 1); // the first by sort
  assert.equal(visitJobs(twin, 2)[0].level_id, stageNamed(twin, 'mep  Rough-In'));
  ok(await progress(stageNamed(twin, 'MEP rough-in'), 100));
  assert.equal(visitJobs(twin, 2).length, 1, 'the other one is not "the" stage');
  const gone = await siteProject({ stages: ['Survey', 'MEP rough-in'] }); ok(await admin.req('DELETE', `/api/levels/${stageNamed(gone, 'MEP rough-in')}`));
  sv = await siteVisits();
  assert.ok(sv.stage_not_found.some((x) => x.project_id === gone));
});

let pending;
test('Site saves a later stage from 0% while visit 1 is pending: it succeeds and is listed', async () => {
  pending = await startedProject({ template: 'standard' });
  const demo = stageNamed(pending, 'Demolition and clearing');
  const tags = ok(await slead.req('GET', `/api/inst/project-tags?project=${pending}`));
  assert.equal(tags.visit1_pending, true);
  assert.ok(tags.later_stage_ids.includes(demo) && !tags.later_stage_ids.includes(first(pending)));
  const r = await progress(demo, 10); assert.equal(r.status, 200);
  const sv = await siteVisits();
  assert.ok(sv.stages_before_visit1.some((x) => x.project_id === pending && x.level_id === demo));
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_stage_before_visit1' AND project_id=? AND entity_id=?`).get(pending, demo)));
  // the first stage is visit 1's own: moving it is no warning
  ok(await progress(first(pending), 10));
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE action='inst_stage_before_visit1' AND project_id=?`).get(pending).n), 1);
});

test('a cancelled or declined visit is never re-created automatically, but can be planned by hand', async () => {
  const p = await startedProject({ template: 'standard' });
  const v1job = visitJobs(p, 1)[0].id;
  ok(await admin.req('POST', `/api/inst/jobs/${v1job}/cancel`, { reason: 'Wrong project' }));
  await runJob(admin, 'inst_morning', MORNING()); assert.equal(visitJobs(p, 1).length, 1);
  await phase(p, 'brief'); await phase(p, 'in_progress'); assert.equal(visitJobs(p, 1).length, 1, 'a re-start does not bring it back');
  const made = await admin.req('POST', `/api/inst/projects/${p}/site-visits/1`, {});
  assert.equal(made.status, 200, made.text);
  const dup = await admin.req('POST', `/api/inst/projects/${p}/site-visits/1`, {});
  assert.equal(dup.status, 409); assert.match(dup.json.error, /^Site visit 1 already exists: J-\d+$/);
  assert.equal(dup.json.error, `Site visit 1 already exists: J-${made.json.id}`);
  // engineers do not plan site visits by hand
  assert.equal((await t1.req('POST', `/api/inst/projects/${p}/site-visits/2`, {})).status, 403);
  // a declined visit 2 is not made again when the stage goes 100 → 90 → 100
  ok(await progress(mep(p), 100));
  const v2 = visitJobs(p, 2)[0].id;
  ok(await admin.req('POST', `/api/inst/jobs/${v2}/decline`, { reason: 'Doctor brings own installer' }));
  ok(await progress(mep(p), 90)); ok(await progress(mep(p), 100));
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(visitJobs(p, 2).length, 1);
  // "Not needed" with a reason; the other of you is told; a visit with a live job cannot be marked so
  assert.equal((await admin.req('POST', `/api/inst/projects/${p}/site-visits/1/not-needed`, { reason: 'Already checked' })).status, 409);
  const q = await startedProject({ template: 'standard' });
  ok(await admin.req('POST', `/api/inst/jobs/${visitJobs(q, 1)[0].id}/cancel`, { reason: 'Doctor surveyed it himself' }));
  assert.equal((await admin.req('POST', `/api/inst/projects/${q}/site-visits/2/not-needed`, {})).json.error, 'Say why this visit is not needed.');
  ok(await admin.req('POST', `/api/inst/projects/${q}/site-visits/2/not-needed`, { reason: 'Short job, devices installed later' }));
  assert.equal(linkOf(q).visit2_skip, 'Short job, devices installed later');
  assert.equal(notes(d, ids.ceo, `Coordinator marked site visit 2 not needed: ${pname(q)}`).length, 1);
  ok(await progress(mep(q), 100)); assert.equal(visitJobs(q, 2).length, 0);
  assert.equal(sv2(await siteVisits(), q).visit2.skip, 'Short job, devices installed later');
});
const sv2 = (sv, p) => sv.projects.find((x) => x.project_id === p);

test('lab, archived and visits-off projects get no visits', async () => {
  // the lab job: a stage, back to brief and started again, finished
  ok(await admin.req('POST', `/api/projects/${LAB}/levels`, { name: 'MEP rough-in' }));
  await phase(LAB, 'brief'); await phase(LAB, 'in_progress'); ok(await progress(stageNamed(LAB, 'MEP rough-in'), 100));
  // visits switched off for one project (with a reason)
  const offProject = await siteProject();
  ok(await admin.req('PUT', `/api/inst/projects/${offProject}/link`, { visits: 'off', visits_off_reason: 'Doctor brings own installer' }));
  await phase(offProject, 'in_progress'); ok(await progress(mep(offProject), 100));
  // archived: it started and finished while the hooks failed, then it was archived; the safety net makes nothing for it
  const arch = await siteProject();
  await hookLog({ fail_hook: 'instOnProjectStart' }); await phase(arch, 'in_progress');
  await hookLog({ fail_hook: 'instOnProgress' }); ok(await progress(mep(arch), 100));
  await hookLog({ fail_hook: '' });
  ok(await admin.req('PATCH', `/api/projects/${arch}`, { archived: 1 }));
  await runJob(admin, 'inst_morning', MORNING());
  for (const p of [LAB, offProject, arch]) assert.equal(jobsOf(p).length, 0, String(p));
  assert.equal((await admin.req('POST', `/api/inst/projects/${OLD}/site-visits/1`, {})).json.error, 'This project is archived. Ask the coordinator to restore it first.');
  assert.equal((await admin.req('POST', `/api/inst/projects/${LAB}/site-visits/1`, {})).status, 409);
});

test('an install site visit leaves out devices already on an install job', async () => {
  await setVisits(admin, { ...VISITS_DEFAULT, 2: { ...VISITS_DEFAULT[2], mode: 'install' } });
  const p = await startedProject({ template: 'standard', planned: 3 }); const [a] = plannedOf(p);
  assert.equal(jobDevices(visitJobs(p, 1)[0].id).length, 3, 'visit 1 (a check) lists every planned device');
  ok(await t1.req('POST', `/api/inst/projects/${p}/plan-installation`, { device_ids: [a] })); ok(await progress(mep(p), 100));
  const v2 = jobsOf(p).find((j) => j.site_visit_no === 2);
  assert.equal(v2.site_mode, 'install'); assert.ok(!jobDevices(v2.id).includes(a)); assert.equal(jobDevices(v2.id).length, 2);
  await setVisits(admin, VISITS_DEFAULT);
});

test('a template ticked "No visit 2" gets no visit 2 and no "No stage matched"', async () => {
  await setVisits(admin, { ...VISITS_DEFAULT, 2: { ...VISITS_DEFAULT[2], items: [{ id: MEP_STD.id, name: MEP_STD.name }], names: [], none: [SHORT] } });
  const p = await startedProject({ template: 'short' }); ok(await progress(mep(p), 100));
  assert.equal(jobsOf(p).filter((j) => j.site_visit_no === 2).length, 0);
  const sv = await siteVisits();
  assert.ok(!sv.stage_not_found.some((x) => x.project_id === p));
  assert.equal(sv.projects.find((x) => x.project_id === p).visit2.how, 'none_template');
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(visitJobs(p, 2).length, 0, 'nor by the safety net');
  // the Delivered warning knows there is no visit 2 for it
  const tags = ok(await slead.req('GET', `/api/inst/project-tags?project=${p}`));
  assert.ok(!tags.tags.some((t) => t.visit === 2));
  await setVisits(admin, VISITS_DEFAULT);
});

test('nothing retroactive: projects already started or past MEP rough-in when visits are switched on are listed, never created; the safety net creates only after "armed"', async () => {
  // demo Nile: Demolition 100%, MEP 90% before setVisits
  let sv = await siteVisits();
  assert.ok(sv.started_before_on.some((x) => x.project_id === NILE)); assert.equal(jobsOf(NILE).length, 0);
  await runJob(admin, 'inst_morning', MORNING()); assert.equal(jobsOf(NILE).filter((j) => j.site_visit_no === 1).length, 0);
  ok(await progress(mep(NILE), 100)); assert.equal(jobsOf(NILE).filter((j) => j.site_visit_no === 2).length, 1);
  // a project that started and finished MEP rough-in while the stages were "Not chosen yet"
  await setVisits(admin, '');
  const p = await startedProject({ template: 'standard' }); ok(await progress(mep(p), 100));
  await setVisits(admin, VISITS_DEFAULT);
  sv = await siteVisits();
  assert.ok(has(sv.started_before_on, p) && has(sv.finished_before_on, p));
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(jobsOf(p).length, 0, 'no burst');
  // the coordinator decides: Create the visit
  ok(await admin.req('POST', `/api/inst/projects/${p}/site-visits/2`, {}));
  assert.equal(visitJobs(p, 2).length, 1);
  assert.ok(!has((await siteVisits()).finished_before_on, p));
});

test('a stage reached 100% while the hook failed: the 07:00 safety net creates the visit', async () => {
  const p = await startedProject({ template: 'standard' });
  await hookLog({ fail_hook: 'instOnProgress' });
  ok(await progress(mep(p), 100));
  await hookLog({ fail_hook: '' });
  assert.equal(visitJobs(p, 2).length, 0);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='hook_failed' AND project_id=? AND detail LIKE 'instOnProgress:%'`).get(p)), 'F17: the failure names the hook');
  assert.equal(row(d, 'levels', mep(p)).progress, 100, 'the stage is saved');
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(visitJobs(p, 2).length, 1);
  // the same for visit 1: the start hook failed (its writes rolled back), the morning stamps the start and creates it
  const q = await siteProject();
  await hookLog({ fail_hook: 'instOnProjectStart' }); await phase(q, 'in_progress'); await hookLog({ fail_hook: '' });
  assert.deepEqual([visitJobs(q, 1).length, linkOf(q).started_at], [0, null]);
  await runJob(admin, 'inst_morning', MORNING());
  assert.equal(visitJobs(q, 1).length, 1);
  assert.equal(visitJobs(q, 1)[0].due_by, addWorkDaysLocal(TODAY, 3));
  await runJob(admin, 'inst_morning', MORNING());
  assert.deepEqual([visitJobs(q, 1).length, visitJobs(p, 2).length], [1, 1], 'a second run makes nothing more');
});

let v1job, v1p;
test('the site visit shortcut: with "Site visits need approval" off, a site-visit plan is approved as "No approval needed (Setup, set by Coordinator on dd/mm/yyyy)"', async () => {
  v1p = await startedProject({ template: 'standard' });
  v1job = visitJobs(v1p, 1)[0].id;
  ok(await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '0' }));
  await take(t1, v1job);
  const pl = await sendPlan(t1, v1job);
  const plan = row(d, 'inst_plans', pl);
  assert.deepEqual([plan.status, plan.approval_mode, plan.decided_by], ['approved', 'not_needed', null]);
  assert.match(plan.decision_note, /^No approval needed \(Setup, set by Coordinator on \d{2}\/\d{2}\/\d{4}\)$/);
  assert.equal(row(d, 'inst_jobs', v1job).status, 'approved'); assert.equal(notes(d, ids.admin, `Book the visit: J-${v1job}`)[0].major, 1);
  ok(await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '1' }));
});

let reqId;
test('findings: one request per department with project_id NULL, even with Installation\'s Requests tool off; clinic points to the coordinator', async () => {
  const mods = ok(await admin.req('GET', '/api/me')).departments.find((x) => x.id === INST).modules;
  ok(await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods.filter((m) => m !== 'requests') }));
  const v = await book(admin, v1job, { people: [ids.t1] });
  const clinic = linkOf(v1p).clinic_id;
  const r = await report(t1, v, { checks: [
    { device_id: null, need: 'power', result: 'needs_fix', note: 'No dedicated circuit', location: 'Operatory 2', responsible: 'site', photo_ids: [await photo(t1, clinic, 'check')] },
    { device_id: null, need: 'water', result: 'needs_fix', note: 'Valve', location: 'Op 3', responsible: 'clinic', photo_ids: [await photo(t1, clinic, 'check')] },
    { device_id: null, need: 'drain', result: 'ok', note: '', location: '', responsible: 'site', photo_ids: [] }] });
  assert.equal(r.status, 200, r.text);
  const req = sql(d, (x) => x.prepare(`SELECT * FROM requests WHERE title=?`).get(`Installation site visit 1 at ${pname(v1p)}: 1 point to fix`));
  assert.ok(req); assert.equal(req.project_id, null); assert.equal(req.to_department_id, SITE);
  assert.deepEqual([req.from_department_id, req.created_by, req.urgency], [INST, ids.t1, 4], 'F3: from the reporting engineer, for Installation');
  assert.equal(req.details, '1. Power and phase: No dedicated circuit — Operatory 2');
  reqId = req.id;
  assert.equal(notes(d, ids.admin, `Points for the clinic to fix: ${pname(v1p)}`).length, 1);
  const checks = sql(d, (x) => x.prepare('SELECT * FROM inst_visit_checks WHERE visit_id=? ORDER BY id').all(v));
  assert.deepEqual(checks.map((x) => x.request_id), [req.id, null, null]);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM requests WHERE title LIKE ?`).get(`Installation site visit 1 at ${pname(v1p)}%`).n), 1, 'one request');
  // the Site lead hears it as any request: urgent
  assert.ok(sql(d, (x) => x.prepare(`SELECT major FROM notifications WHERE user_id=? AND entity_type='request' AND entity_id=?`).get(ids.slead, req.id)).major);
  ok(await admin.req('PATCH', `/api/departments/${INST}`, { modules: mods }));
});

test('Site sees only the tag fields; Installation never opens the Site project', async () => {
  const p = v1p;
  const t = (await slead.req('GET', `/api/inst/project-tags?project=${p}`)).json;
  assert.deepEqual(Object.keys(t).sort(), ['later_stage_ids', 'tags', 'visit1_pending']);
  assert.deepEqual(Object.keys(t.tags[0]).sort(), ['engineers', 'label', 'level_id', 'points', 'result_word', 'status_word', 'visit', 'when']);
  assert.equal((await acc.req('GET', `/api/inst/project-tags?project=${p}`)).status, 403);
  assert.equal((await t1.req('GET', `/api/inst/project-tags?project=${p}`)).status, 403);
  assert.equal((await t1.req('GET', `/api/projects/${p}`)).status, 403);
  // what the tag says: visit 1 on the first stage, done, one point to fix with its photo and the request that carries it
  const v1 = t.tags.find((x) => x.visit === 1);
  assert.deepEqual([v1.level_id, v1.label, v1.status_word, v1.result_word, v1.engineers], [first(p), 'Site handover survey', 'Done', '1 point to fix', ['Tarek']]);
  assert.equal(v1.points.length, 1);
  assert.deepEqual([v1.points[0].location, v1.points[0].request_id, v1.points[0].photo_ids.length], ['Operatory 2', reqId, 1]);
  assert.equal(v1.points[0].text, 'Power and phase: No dedicated circuit');
  assert.equal(t.visit1_pending, false, 'visit 1 is done: no more warning');
  const v2 = t.tags.find((x) => x.visit === 2);
  assert.deepEqual([v2.level_id, v2.status_word, v2.points], [mep(p), 'Not due yet', []]);
  // the Site lead may open the point's photo; Accounting may not
  const ph = v1.points[0].photo_ids[0];
  assert.equal((await slead.req('GET', `/api/inst/photos/${ph}/view`)).status, 200);
  assert.equal((await acc.req('GET', `/api/inst/photos/${ph}/view`)).status, 403);
  // the oversight view adds the visit 2 choice; Site's view never has it
  const o = ok(await admin.req('GET', `/api/inst/project-tags?project=${p}`));
  assert.deepEqual(o.visit2_choice, { how: 'template', level_id: mep(p) });
});

test('Task 7 M-2: Unlink is offered only where the server allows it (a reported visit\'s papers are oversight\'s)', async () => {
  const v = sql(d, (x) => x.prepare('SELECT id FROM inst_visits WHERE job_id=? ORDER BY id DESC LIMIT 1').get(v1job).id);
  ok(await t1.upload(`/api/inst/files?entity=visit&id=${v}&paper_type=other`, 'visit-note.pdf', Buffer.from('%PDF-1.4\n%%EOF\n')));
  const list = ok(await t1.req('GET', `/api/inst/papers?entity=visit&id=${v}`)).papers;
  assert.equal(list[0].can_unlink, false);
  assert.equal((await t1.req('POST', `/api/inst/links/${list[0].link_id}/unlink`)).status, 403, 'the server agrees');
  const o = ok(await admin.req('GET', `/api/inst/papers?entity=visit&id=${v}`)).papers;
  assert.equal(o[0].can_unlink, true);
  // a clinic's paper: the engineer may unlink it
  ok(await t1.upload(`/api/inst/files?entity=clinic&id=${linkOf(v1p).clinic_id}&paper_type=other`, 'clinic-note.pdf', Buffer.from('%PDF-1.4\n%%EOF\n')));
  assert.equal(ok(await t1.req('GET', `/api/inst/papers?entity=clinic&id=${linkOf(v1p).clinic_id}`)).papers.find((x) => x.entity_type === 'clinic').can_unlink, true);
});

test('stage choices: the active templates of the visit departments with their items, and the names in use', async () => {
  const s = ok(await admin.req('GET', '/api/inst/stage-choices'));
  assert.ok(s.templates.some((t) => t.id === STD && t.items.some((i) => i.id === MEP_STD.id)));
  assert.ok(s.names.includes('MEP rough-in'));
  assert.equal((await t1.req('GET', '/api/inst/stage-choices')).status, 403);
  assert.equal((await slead.req('GET', '/api/inst/site-visits')).status, 403);
});

test('the scheduler: the morning job runs on working days only, after another job\'s error, and while the clean-up is held', async () => {
  const tick = async (iso) => ok(await admin.req('POST', '/api/test/site-jobs', { tick: iso })).ran;
  const setting = (k) => sql(d, (x) => x.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value);
  // 1 January 2027 is a Friday: not a working day
  assert.deepEqual(await tick('2027-01-01T07:30:00'), ['cleanup']);
  assert.equal(setting('site_job_inst_morning_last'), undefined);
  // Saturday, with the clean-up made to fail: the morning job still runs (and its safety net still works)
  const p = await startedProject({ template: 'standard' });
  await hookLog({ fail_hook: 'instOnProgress' }); ok(await progress(mep(p), 100)); await hookLog({ fail_hook: '' });
  await hookLog({ fail_job: 'cleanup' });
  assert.deepEqual(await tick('2027-01-02T07:30:00'), ['cleanup', 'inst_morning']);
  await hookLog({ fail_job: '' });
  assert.equal(setting('site_job_inst_morning_last'), '2027-01-02');
  assert.equal(visitJobs(p, 2).length, 1);
  // Sunday, with a backup running: the clean-up waits, the morning job does not
  await hookLog({ backup: true });
  assert.deepEqual(await tick('2027-01-03T07:30:00'), ['inst_morning']);
  await hookLog({ backup: false });
  assert.deepEqual(await tick('2027-01-03T08:00:00'), ['cleanup']);
  // before its time (07:00, Setup) the morning job does not run; the 03:30 clean-up has
  assert.deepEqual(await tick('2027-01-04T06:59:00'), ['cleanup']);
  assert.deepEqual(await tick('2027-01-04T07:00:00'), ['inst_morning']);
});
