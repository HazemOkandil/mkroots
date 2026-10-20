// Installation 1.6 Task 3: the Installation tables, the settings API and the "Service & warranty" email category
// (spec 4.1, 4.3 with R-6/R-7/R-8, 4.5, 4.6, 4.7 steps 1, 3, 4, 5, 6; 11.3 changes 7 and 8; 14.9; pre-flight F12, F15, F19).
// Run: node --test tests/api/inst-setup.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO_ROOT } from '../helpers/demo-server.mjs';
import { createProject } from '../helpers/client.mjs';
import { startInst, crew, rebase, idsOf, sql, notes } from '../helpers/inst.mjs';

// this file owns its data folder, so a restart (stop, then start on the same folder) keeps the data
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-inst-setup-'));
let d, c, admin, ceo, ids, SITE, RECEPTION, INSTALLATION, VISITS_DEFAULT;

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
const setting = (k) => sql(d, (x) => x.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value);
const putRaw = (k, v) => sql(d, (x) => x.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, v));
const dropRaw = (k) => sql(d, (x) => x.prepare('DELETE FROM settings WHERE key=?').run(k));
const getSettings = async (who = admin) => (await who.req('GET', '/api/inst/settings')).json;
const dept = (key) => sql(d, (x) => x.prepare('SELECT id FROM departments WHERE key=?').get(key).id);
const start = () => startInst({ dataDir: DIR });
async function signIn() { c = await crew(d); admin = c.admin; ceo = c.ceo; ids = await idsOf(c); }
async function restart() { const errs = d.errors(); await d.stop(); assert.deepEqual(errs, []); d = await start(); rebase(c, d); }
const stages = (o) => JSON.stringify(o);
const clone = (o) => JSON.parse(JSON.stringify(o));

before(async () => {
  d = await start(); await signIn();
  SITE = dept('site'); RECEPTION = dept('reception'); INSTALLATION = dept('installation');
  // two real template lines of the Site department's templates, for the visit stages
  const templates = (await admin.req('GET', `/api/stage-templates?department=${SITE}`)).json.templates;
  const std = templates.find((t) => t.name === 'Standard clinic fit-out'), short = templates.find((t) => t.name === 'Short job (4 stages)');
  const mep = std.items.find((i) => /^MEP rough-in/.test(i.name)), fin = std.items.find((i) => /^Final MEP/.test(i.name));
  VISITS_DEFAULT = {
    1: { on: true, label: 'Rough-in check', mode: 'check', items: [{ id: mep.id, name: mep.name }], names: [], none: [short.id] },
    2: { on: true, label: 'Handover install', mode: 'install', items: [{ id: fin.id, name: fin.name }], names: ['Device points'], none: [] },
  };
});
after(async () => {
  try { await d.stop(); assert.deepEqual(d.errors(), []); } finally { fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('the Installation tables exist and a second start changes nothing', async () => {
  const names = sql(d, (x) => x.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'inst_%' ORDER BY name`).all().map((r) => r.name));
  assert.deepEqual(names, ['inst_alert_items', 'inst_alerts', 'inst_categories', 'inst_clinic_events', 'inst_clinics', 'inst_device_events', 'inst_devices',
    'inst_import_layouts', 'inst_import_rows', 'inst_imports', 'inst_job_devices', 'inst_job_events', 'inst_job_lines', 'inst_job_msgs', 'inst_jobs', 'inst_links',
    'inst_photos', 'inst_plans', 'inst_project_links', 'inst_signoffs', 'inst_visit_asks', 'inst_visit_checks', 'inst_visit_devices', 'inst_visit_parts',
    'inst_visit_people', 'inst_visits', 'inst_warranties']);
  const schema = () => sql(d, (x) => x.prepare(`SELECT group_concat(sql, ';') s FROM sqlite_master`).get().s);
  const a = schema(); await restart(); assert.equal(schema(), a);
});

test('the deltas of the plan: no shared-files table, links without visit1_level_id but with started_at, clinic phone keys indexed, jobs keep snag_id', async () => {
  const cols = (t) => sql(d, (x) => x.prepare(`PRAGMA table_info(${t})`).all().map((r) => r.name));
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM sqlite_master WHERE name='inst_shared_files'`).get().n), 0, 'R-6');
  const links = cols('inst_project_links');
  assert.ok(!links.includes('visit1_level_id'), 'R-7'); assert.ok(links.includes('visit2_level_id')); assert.ok(links.includes('started_at'));
  const clinics = sql(d, (x) => x.prepare(`PRAGMA table_info(inst_clinics)`).all());
  for (const k of ['phone_key', 'phone2_key']) {
    const col = clinics.find((r) => r.name === k);
    assert.ok(col, k); assert.equal(col.notnull, 1); assert.equal(col.dflt_value, "''");
  }
  const idx = sql(d, (x) => x.prepare(`SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='inst_clinics'`).all().map((r) => r.sql).join(' '));
  assert.match(idx, /phone_key/); assert.match(idx, /phone2_key/);
  assert.ok(cols('inst_jobs').includes('snag_id'), 'R-10: the column stays, and stays NULL');
  assert.ok(cols('inst_devices').includes('next_service_date')); assert.ok(cols('inst_warranties').includes('end_date'));
});

test('22 device categories are seeded once with their intervals', async () => {
  const cats = sql(d, (x) => x.prepare('SELECT * FROM inst_categories ORDER BY sort').all());
  assert.equal(cats.length, 22);
  assert.equal(cats.find((r) => r.key === 'chair_unit').service_months, 6);
  assert.equal(cats.find((r) => r.key === 'autoclave').service_months, 12);
  assert.equal(cats.find((r) => r.key === 'handpiece').service_months, null);
  assert.equal(cats.find((r) => r.key === 'autoclave').counter_kind, 'cycles');
  assert.equal(cats.find((r) => r.key === 'compressor').counter_kind, 'hours');
  assert.equal(cats.find((r) => r.key === 'opg').counter_kind, 'exposures');
  assert.equal(cats.find((r) => r.key === 'opg').xray, 1); assert.equal(cats.find((r) => r.key === 'chair_unit').xray, 0);
  assert.equal(cats.find((r) => r.key === 'chair_unit').needs, 'power,water,drain,air,suction,data,floor_box');
  assert.ok(cats.every((r) => r.active === 1));
  // seeded once: a category switched off, renamed and re-timed in Setup survives a restart, and a deleted one is not brought back
  sql(d, (x) => { x.prepare(`UPDATE inst_categories SET active=0, label='My label', service_months=3 WHERE key='sensor'`).run(); x.prepare(`DELETE FROM inst_categories WHERE key='other'`).run(); });
  assert.equal(setting('inst_categories_v1'), '1');
  await restart();
  const after2 = sql(d, (x) => x.prepare('SELECT * FROM inst_categories').all());
  assert.equal(after2.length, 21); assert.deepEqual(pick(after2.find((r) => r.key === 'sensor'), ['active', 'label', 'service_months']), { active: 0, label: 'My label', service_months: 3 });
});

test('inst_first_start is written once, at the first start', async () => {
  const first = setting('inst_first_start'); assert.ok(first);
  await restart(); assert.equal(setting('inst_first_start'), first);
});

test('settings: the defaults', async () => {
  const s = await getSettings();
  assert.deepEqual(pick(s, ['inst_visit_stages', 'inst_visit_needs_approval', 'inst_coming_up_pct', 'inst_visit1_by_days', 'inst_warranty_alert_days',
    'inst_warranty_final_days', 'inst_mkroots_warranty_months', 'inst_service_lead_days', 'inst_close_unsigned_by', 'inst_stopped_reminder_hours',
    'inst_morning_time', 'inst_quiet_from', 'inst_quiet_to', 'inst_photo_min_before', 'inst_photo_min_after', 'site_offline_app']),
  { inst_visit_stages: '', inst_visit_needs_approval: '1', inst_coming_up_pct: '80', inst_visit1_by_days: '3', inst_warranty_alert_days: '30',
    inst_warranty_final_days: '7', inst_mkroots_warranty_months: '0', inst_service_lead_days: '14', inst_close_unsigned_by: 'oversight',
    inst_stopped_reminder_hours: '2', inst_morning_time: '07:00', inst_quiet_from: '20:00', inst_quiet_to: '08:00', inst_photo_min_before: '1',
    inst_photo_min_after: '1', site_offline_app: '1' });
  assert.equal(s.inst_visit_departments, String(SITE)); assert.equal(s.inst_order_department, String(RECEPTION));
  assert.equal(s.stages_set_at, ''); assert.equal(s.email_off, false); assert.equal(s.tools_off, false);
  assert.equal(Object.keys(s).filter((k) => /^(inst_|site_)/.test(k)).length, 18, 'exactly the 18 keys of the brief');
  assert.ok(s.preview && typeof s.preview.in_progress === 'number' && typeof s.preview.started === 'number', 'F12');
});

test('settings: only oversight reads or writes them', async () => {
  for (const who of [c.mona, c.slead, c.smem, c.rec, c.sales]) {
    assert.equal((await who.req('GET', '/api/inst/settings')).status, 403);
    assert.equal((await who.req('PUT', '/api/inst/settings', { inst_coming_up_pct: '70' })).status, 403);
  }
  assert.equal((await ceo.req('GET', '/api/inst/settings')).status, 200);
  assert.equal(await getSettings().then((s) => s.inst_coming_up_pct), '80');
  assert.equal((await fetch(d.base + '/api/inst/settings')).status, 401, 'signed out');
});

test('settings: every key is checked; one bad value saves nothing', async () => {
  const r = await admin.req('PUT', '/api/inst/settings', { inst_service_lead_days: '20', inst_warranty_alert_days: '6' });
  assert.deepEqual([r.status, r.json.error], [400, 'Warranty alert days must be a whole number from 7 to 120.']);
  assert.equal((await getSettings()).inst_service_lead_days, '14');
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: service reminder days 14 → 20').length, 0, 'nobody is told about a save that failed');
});

test('settings: each numeric key has its own range and message; edges pass, one beyond fails', async () => {
  const t = [['inst_coming_up_pct', 'Coming up %', 50, 99], ['inst_visit1_by_days', 'Visit by days', 1, 10], ['inst_warranty_alert_days', 'Warranty alert days', 7, 120],
    ['inst_warranty_final_days', 'Final reminder days', 0, 30], ['inst_mkroots_warranty_months', 'MK Roots warranty months', 0, 60],
    ['inst_service_lead_days', 'Service reminder days', 0, 60], ['inst_stopped_reminder_hours', 'Clinic stopped reminder hours', 1, 12],
    ['inst_photo_min_before', 'Minimum before photos', 1, 3], ['inst_photo_min_after', 'Minimum after photos', 1, 3]];
  for (const [key, label, lo, hi] of t) {
    const msg = `${label} must be a whole number from ${lo} to ${hi}.`;
    for (const v of [String(lo - 1), String(hi + 1), 'abc', '', '1.5', '-0', ' ', null, [], {}]) {
      const r = await admin.req('PUT', '/api/inst/settings', { [key]: v });
      assert.deepEqual([r.status, r.json.error], [400, msg], `${key} = ${JSON.stringify(v)}`);
    }
    for (const v of [lo, hi]) assert.equal((await admin.req('PUT', '/api/inst/settings', { [key]: String(v) })).status, 200, `${key} = ${v}`);
    assert.equal((await getSettings())[key], String(hi));
  }
  // a number may be sent as a number and is stored as plain text
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_coming_up_pct: 85 })).status, 200);
  assert.equal(setting('inst_coming_up_pct'), '85');
  // put the defaults back for the tests below
  const back = { inst_coming_up_pct: '80', inst_visit1_by_days: '3', inst_warranty_alert_days: '30', inst_warranty_final_days: '7', inst_mkroots_warranty_months: '0',
    inst_service_lead_days: '14', inst_stopped_reminder_hours: '2', inst_photo_min_before: '1', inst_photo_min_after: '1' };
  assert.equal((await admin.req('PUT', '/api/inst/settings', back)).status, 200);
});

test('settings: times, flags, choices, departments and unknown keys', async () => {
  for (const [key, label] of [['inst_morning_time', 'Morning alert time'], ['inst_quiet_from', 'Quiet hours start'], ['inst_quiet_to', 'Quiet hours end']]) {
    for (const v of ['7:00', '24:00', '07:60', 'noon', '', '07:00:00']) {
      const r = await admin.req('PUT', '/api/inst/settings', { [key]: v });
      assert.deepEqual([r.status, r.json.error], [400, `${label} must be a time like 07:00.`], `${key} = ${v}`);
    }
    assert.equal((await admin.req('PUT', '/api/inst/settings', { [key]: '09:30' })).status, 200);
  }
  assert.deepEqual(pick(await getSettings(), ['inst_morning_time', 'inst_quiet_from', 'inst_quiet_to']), { inst_morning_time: '09:30', inst_quiet_from: '09:30', inst_quiet_to: '09:30' });
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_morning_time: '07:00', inst_quiet_from: '20:00', inst_quiet_to: '08:00' })).status, 200);
  for (const key of ['inst_visit_needs_approval', 'site_offline_app']) {
    for (const v of ['2', 'yes', '', 'true']) assert.equal((await admin.req('PUT', '/api/inst/settings', { [key]: v })).status, 400, `${key} = ${v}`);
    assert.equal((await admin.req('PUT', '/api/inst/settings', { [key]: '0' })).status, 200);
    assert.equal((await getSettings())[key], '0');
    assert.equal((await admin.req('PUT', '/api/inst/settings', { [key]: 1 })).status, 200);
    assert.equal((await getSettings())[key], '1');
  }
  // unknown keys and keys that are written only by the server
  for (const k of ['inst_nothing', 'stages_set_at', 'inst_visit_stages_set_at', 'inst_first_start', 'email_types', 'public_url', '__proto__']) {
    const r = await admin.req('PUT', '/api/inst/settings', JSON.parse(`{"${k}": "x"}`));
    assert.equal(r.status, 400, k);
  }
  assert.equal((await admin.req('PUT', '/api/inst/settings', {})).status, 200, 'sending nothing is allowed and changes nothing');
  assert.equal(setting('email_types') === 'x', false);
  // the order department must be an active department that has Requests
  const noReq = (await admin.req('POST', '/api/departments', { name: 'Without Requests' })).json.id;
  assert.equal((await admin.req('PATCH', `/api/departments/${noReq}`, { modules: ['projects'] })).status, 200);
  for (const v of [String(noReq), '99999', 'abc', '']) {
    const r = await admin.req('PUT', '/api/inst/settings', { inst_order_department: v });
    assert.deepEqual([r.status, r.json.error], [400, 'Choose a department that has Requests.'], v);
  }
  const hidden = (await admin.req('POST', '/api/departments', { name: 'Hidden With Requests' })).json.id;
  assert.equal((await admin.req('PATCH', `/api/departments/${hidden}`, { active: false })).status, 200);
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(hidden) })).status, 400, 'a hidden department');
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(INSTALLATION) })).status, 200);
  assert.equal((await getSettings()).inst_order_department, String(INSTALLATION));
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(RECEPTION) })).status, 200);
  // the visit departments: a list of active departments
  for (const v of ['', '99999', `${SITE},abc`, String(hidden)]) assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_departments: v })).status, 400, `visit departments = ${v}`);
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_departments: `${INSTALLATION}, ${SITE},${SITE}` })).status, 200);
  assert.equal((await getSettings()).inst_visit_departments, `${Math.min(SITE, INSTALLATION)},${Math.max(SITE, INSTALLATION)}`, 'sorted, no repeats');
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_departments: String(SITE) })).status, 200);
});

test('PATCH /api/settings cannot touch inst_* keys', async () => {
  const r = await admin.req('PATCH', '/api/settings', { inst_warranty_alert_days: '45', inst_visit_stages: '{}', site_offline_app: '0' });
  assert.equal(r.status, 200);
  const s = await getSettings();
  assert.deepEqual(pick(s, ['inst_warranty_alert_days', 'inst_visit_stages', 'site_offline_app']), { inst_warranty_alert_days: '30', inst_visit_stages: '', site_offline_app: '1' });
  assert.equal((await admin.req('GET', '/api/settings')).json.inst_warranty_alert_days, undefined, 'and GET /api/settings does not show them');
});

test('a coordinator change tells the CEO with old → new; who may close without sign-off is the CEO\'s alone', async () => {
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_warranty_alert_days: '45' })).status, 200);
  const mine = notes(d, ids.ceo, 'Coordinator changed Setup → Installation: warranty alert days 30 → 45');
  assert.equal(mine.length, 1);
  assert.deepEqual(pick(mine[0], ['type', 'link', 'read']), { type: 'inst_settings', link: '#/setup/installation', read: 0 });
  assert.equal(notes(d, ids.admin, 'Coordinator changed Setup → Installation: warranty alert days 30 → 45').length, 0);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE action='inst_settings' AND detail='inst_warranty_alert_days: 30 → 45' AND user_id=?`).get(ids.admin).n), 1, 'one log row');
  // the same value again changes nothing: no second note, no second log row
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_warranty_alert_days: '45' })).status, 200);
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: warranty alert days 30 → 45').length, 1);
  // the CEO changing it tells the coordinator, not the CEO
  assert.equal((await ceo.req('PUT', '/api/inst/settings', { inst_warranty_alert_days: '30' })).status, 200);
  assert.equal(notes(d, ids.admin, 'Chief Executive changed Setup → Installation: warranty alert days 45 → 30').length, 1);
  assert.equal(notes(d, ids.ceo, 'Chief Executive changed Setup → Installation: warranty alert days 45 → 30').length, 0);
  // the CEO-only key: a change by the coordinator is 403 and saves nothing, a resend of the stored value is fine
  const r = await admin.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' });
  assert.deepEqual([r.status, r.json.error], [403, 'Only the CEO can change who may close a job without sign-off.']);
  assert.equal((await getSettings()).inst_close_unsigned_by, 'oversight');
  const mixed = await admin.req('PUT', '/api/inst/settings', { inst_coming_up_pct: '70', inst_close_unsigned_by: 'ceo' });
  assert.equal(mixed.status, 403); assert.equal((await getSettings()).inst_coming_up_pct, '80', 'all or nothing');
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'oversight', inst_coming_up_pct: '70' })).status, 200, 'the stored value sent again is not a change');
  const bad = await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'everyone' });
  assert.deepEqual([bad.status, bad.json.error], [400, 'Who may close without sign-off must be oversight or ceo.']);
  assert.equal((await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' })).status, 200);
  assert.equal(notes(d, ids.admin, 'Chief Executive changed Setup → Installation: who may close without sign-off the coordinator or the CEO → the CEO only').length, 1);
  assert.equal((await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'oversight', inst_coming_up_pct: '80' })).status, 200);
});

test('F19: every key has its own error label and notification label (MK Roots must read right in both)', async () => {
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '24' })).status, 200);
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: MK Roots warranty months 0 → 24').length, 1);
  const bad = await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '61' });
  assert.equal(bad.json.error, 'MK Roots warranty months must be a whole number from 0 to 60.');
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '0' })).status, 200);
  // a few more labels as notified (sentence case, no lower-casing tricks on names)
  const titles = ['clinic stopped reminder hours 2 → 4', 'morning alert time 07:00 → 06:45', 'site visits need approval on → off'].map((t) => `Coordinator changed Setup → Installation: ${t}`);
  const had = titles.map((t) => notes(d, ids.ceo, t).length);
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_stopped_reminder_hours: '4', inst_morning_time: '06:45', inst_visit_needs_approval: '0' })).status, 200);
  titles.forEach((t, i) => assert.equal(notes(d, ids.ceo, t).length, had[i] + 1, t));
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_stopped_reminder_hours: '2', inst_morning_time: '07:00', inst_visit_needs_approval: '1' })).status, 200);
});

test('visit stages: unknown template item → 400, saving writes stages_set_at, the value is normalised', async () => {
  const bad = await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: stages({ 2: { on: true, label: 'x', mode: 'check', items: [{ id: 99999, name: 'X' }], names: [], none: [] } }) });
  assert.deepEqual([bad.status, bad.json.error], [400, 'Choose stages from the active stage templates.']);
  assert.equal((await getSettings()).stages_set_at, '');
  const ok = await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: stages(VISITS_DEFAULT) });
  assert.equal(ok.status, 200, ok.text);
  const s = await getSettings();
  assert.ok(s.stages_set_at && /^\d{4}-\d\d-\d\d/.test(s.stages_set_at));
  assert.deepEqual(JSON.parse(s.inst_visit_stages), VISITS_DEFAULT);
  assert.equal(setting('inst_visit_stages_set_at'), s.stages_set_at);
  // the item's name is the live name, whatever the sender wrote
  const renamed = clone(VISITS_DEFAULT); renamed[1].items[0].name = 'Something else';
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: stages(renamed) })).status, 200);
  assert.deepEqual(JSON.parse((await getSettings()).inst_visit_stages), VISITS_DEFAULT);
  // sending the same stages again does not move stages_set_at
  const at = (await getSettings()).stages_set_at;
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: stages(VISITS_DEFAULT) })).status, 200);
  assert.equal((await getSettings()).stages_set_at, at);
  // empty again = Not chosen yet
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: '' })).status, 200);
  assert.equal((await getSettings()).inst_visit_stages, ''); assert.ok((await getSettings()).stages_set_at >= at);
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: stages(VISITS_DEFAULT) })).status, 200);
});

test('visit stages: every rule of the value', async () => {
  const put = (v) => admin.req('PUT', '/api/inst/settings', { inst_visit_stages: typeof v === 'string' ? v : stages(v) });
  const err = async (v, msg) => { const r = await put(v); assert.deepEqual([r.status, r.json.error], [400, msg], JSON.stringify(v).slice(0, 80)); };
  const STAGE_MSG = 'Choose stages from the active stage templates.';
  const mk = (over = {}, n = 1) => ({ [n]: { on: true, label: 'L', mode: 'check', items: [], names: [], none: [], ...over } });
  await err('not json', 'The visit stages could not be read. Save them again from Setup.');
  await err('[]', 'The visit stages could not be read. Save them again from Setup.');
  await err('"text"', 'The visit stages could not be read. Save them again from Setup.');
  await err(stages({ 3: mk()[1] }), 'The visit stages could not be read. Save them again from Setup.');
  await err(mk({ mode: 'other' }), 'Choose Check or Install for each site visit.');
  await err(mk({ label: 'x'.repeat(81) }), 'A visit name can be at most 80 characters.');
  assert.equal((await put(mk({ label: 'x'.repeat(80) }))).status, 200);
  assert.equal((await put(mk({ label: '' }))).status, 200, 'a label of 0 characters is allowed');
  await err(mk({ names: Array.from({ length: 11 }, (_, i) => 'Name ' + i) }), 'Add at most 10 extra stage names to a visit.');
  assert.equal((await put(mk({ names: Array.from({ length: 10 }, (_, i) => 'Name ' + i) }))).status, 200);
  await err(mk({ names: [''] }), 'An extra stage name must be 1 to 120 characters.');
  await err(mk({ names: ['y'.repeat(121)] }), 'An extra stage name must be 1 to 120 characters.');
  assert.equal((await put(mk({ names: ['y'.repeat(120)] }))).status, 200);
  await err(mk({ items: [{ id: 'abc', name: 'x' }] }), STAGE_MSG);
  await err(mk({ none: [99999] }), STAGE_MSG);
  await err(mk({ items: 'x' }), STAGE_MSG);
  // an item of an inactive template is not a live choice
  const tid = sql(d, (x) => x.prepare(`SELECT id FROM stage_templates WHERE department_id=? AND name='Short job (4 stages)'`).get(SITE).id);
  const item = sql(d, (x) => x.prepare(`SELECT id, name FROM stage_template_items WHERE template_id=? ORDER BY id LIMIT 1`).get(tid));
  assert.equal((await put(mk({ items: [{ id: item.id, name: item.name }], none: [] }))).status, 200);
  sql(d, (x) => x.prepare('UPDATE stage_templates SET active=0 WHERE id=?').run(tid));
  await err(mk({ items: [{ id: item.id, name: item.name }] }), STAGE_MSG);
  await err(mk({ none: [tid] }), STAGE_MSG);
  sql(d, (x) => x.prepare('UPDATE stage_templates SET active=1 WHERE id=?').run(tid));
  // a template of another department is not a choice either
  const other = sql(d, (x) => { const t = x.prepare(`INSERT INTO stage_templates (department_id,name,active,sort,created_at) VALUES (?,?,1,9,'2026-10-20')`).run(INSTALLATION, 'Other dept template').lastInsertRowid;
    return x.prepare(`INSERT INTO stage_template_items (template_id,name,days,sort) VALUES (?,?,1,0)`).run(t, 'Elsewhere').lastInsertRowid; });
  await err(mk({ items: [{ id: Number(other), name: 'Elsewhere' }] }), STAGE_MSG);
  // the same item or the same name may not be in both visits
  const both = { ...mk({ items: [{ id: item.id, name: item.name }] }), ...mk({ items: [{ id: item.id, name: item.name }] }, 2) };
  await err(both, 'The same stage cannot be in both visits.');
  await err({ ...mk({ names: ['Painting'] }), ...mk({ names: [' painting '] }, 2) }, 'The same stage cannot be in both visits.');
  assert.equal((await put({ ...mk({ names: ['Painting'] }), ...mk({ names: ['Flooring'] }, 2) })).status, 200);
  // 8000 characters at most
  await err(stages(mk({ names: ['z'.repeat(120)] })) + ' '.repeat(8000), 'The visit stages are too long.');
  // defaults: a missing mode takes check for visit 1 and install for visit 2, "on" defaults to true
  const dflt = await put({ 1: { label: 'A' }, 2: { label: 'B' } });
  assert.equal(dflt.status, 200, dflt.text);
  assert.deepEqual(JSON.parse((await getSettings()).inst_visit_stages), { 1: { on: true, label: 'A', mode: 'check', items: [], names: [], none: [] }, 2: { on: true, label: 'B', mode: 'install', items: [], names: [], none: [] } });
  assert.equal((await put(VISITS_DEFAULT)).status, 200);
});

test('the email category: service appended once, the default includes it, a 1.2-style save that drops it is offered back', async () => {
  dropRaw('inst_email_v1'); putRaw('email_types', 'requests,problems');
  await restart(); assert.equal(setting('email_types'), 'requests,problems,service');
  assert.equal(setting('inst_email_v1'), '1');
  // once: the owner drops it again, a restart does not put it back
  putRaw('email_types', 'requests,problems'); await restart(); assert.equal(setting('email_types'), 'requests,problems');
  assert.equal((await getSettings()).email_off, true, 'the flag is set and service is missing');
  // the same save from a 1.2 Setup (no service, and no knowledge of it)
  assert.equal((await admin.req('PATCH', '/api/settings', { email_types: 'requests,problems' })).status, 200);
  assert.equal((await getSettings()).email_off, true);
  const r = await admin.req('POST', '/api/inst/restore-email'); assert.equal(r.status, 200, r.text);
  assert.equal(setting('email_types'), 'requests,problems,service'); assert.equal((await getSettings()).email_off, false);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE action='inst_email_restored'`).get().n), 1);
  assert.equal((await admin.req('POST', '/api/inst/restore-email')).status, 200, 'pressing it again is harmless');
  assert.equal(setting('email_types'), 'requests,problems,service', 'and does not repeat the word');
  assert.equal((await c.mona.req('POST', '/api/inst/restore-email')).status, 403); assert.equal((await c.smem.req('POST', '/api/inst/restore-email')).status, 403);
  // a stored list that already has it is left alone by the one-time step
  dropRaw('inst_email_v1'); putRaw('email_types', 'service,updates'); await restart(); assert.equal(setting('email_types'), 'service,updates');
  // nothing stored: nothing is written, and the default holds it
  dropRaw('inst_email_v1'); dropRaw('email_types'); await restart();
  assert.equal(setting('email_types'), undefined); assert.equal(setting('inst_email_v1'), '1');
  assert.equal((await getSettings()).email_off, false, 'default includes service');
  assert.equal((await admin.req('GET', '/api/settings')).json.email_types, 'requests,problems,submissions,service');
  // other stored types are kept in order
  dropRaw('inst_email_v1'); putRaw('email_types', 'updates,file_access,site_digest'); await restart();
  assert.equal(setting('email_types'), 'updates,file_access,site_digest,service');
});

test('the email category: Installation notifications are filed under the categories of the brief', async () => {
  // The mail server is not reachable in a test; the category of each type is read from the source of the table, which is where it is decided
  const src = fs.readFileSync(path.join(REPO_ROOT, 'server.js'), 'utf8');
  const m = src.match(/const EMAIL_CATS = (\{[\s\S]*?\});/); assert.ok(m, 'EMAIL_CATS found');
  const cats = new Function(`return ${m[1]}`)();
  assert.deepEqual(pick(cats, ['inst_job', 'inst_visit', 'inst_warranty', 'inst_service', 'inst_import', 'inst_device', 'inst_settings']),
    { inst_job: 'requests', inst_visit: 'requests', inst_warranty: 'service', inst_service: 'service', inst_import: 'updates', inst_device: 'updates', inst_settings: 'updates' });
  assert.equal(cats.request, 'requests', '1.2 types are untouched'); assert.equal(cats.problem, 'problems');
  assert.equal(src.match(/const EMAIL_TYPES_DEFAULT = '([^']*)'/)?.[1], 'requests,problems,submissions,service');
  assert.match(src, /const cats = getSet\('email_types', EMAIL_TYPES_DEFAULT\)\.split/, 'queueEmail uses the default');
  assert.match(src, /o\.email_types = EMAIL_TYPES_DEFAULT;/, 'GET /api/settings uses the default when nothing is stored');
});

test('deptUsage counts Installation calls: such a department is hidden, never deleted', async () => {
  const mk = async (name) => (await admin.req('POST', '/api/departments', { name })).json.id;
  const used = await mk('Sends Calls'), unused = await mk('Sends Nothing');
  sql(d, (x) => {
    const clinic = x.prepare(`INSERT INTO inst_clinics (name, created_at, updated_at) VALUES ('Dept usage clinic', '2026-10-20', '2026-10-20')`).run().lastInsertRowid;
    x.prepare(`INSERT INTO inst_jobs (kind, origin, clinic_id, title, status_at, from_department_id, created_at, updated_at) VALUES ('repair','call',?,'Chair is down','2026-10-20',?,'2026-10-20','2026-10-20')`).run(clinic, used);
  });
  const r = await admin.req('DELETE', `/api/departments/${used}`);
  assert.deepEqual([r.status, r.json], [200, { hidden: true }]);
  assert.equal(sql(d, (x) => x.prepare('SELECT active FROM departments WHERE id=?').get(used)?.active), 0, 'still there, switched off');
  assert.equal(sql(d, (x) => x.prepare('SELECT from_department_id f FROM inst_jobs WHERE title=?').get('Chair is down').f), used, 'and the call still names it');
  const u = await admin.req('DELETE', `/api/departments/${unused}`);
  assert.deepEqual([u.status, u.json], [200, { deleted: true }]);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM departments WHERE id=?').get(unused).n), 0);
  await restart(); // and a start with such a department in the data is clean
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM departments WHERE id=?').get(used).n), 1);
});

test('every start fills warranty end dates and next service dates, and only where they are empty', async () => {
  const ids2 = sql(d, (x) => {
    const clinic = x.prepare(`INSERT INTO inst_clinics (name, created_at, updated_at) VALUES ('Backfill clinic', '2026-10-20', '2026-10-20')`).run().lastInsertRowid;
    const dev = (cols) => {
      const keys = Object.keys(cols);
      return x.prepare(`INSERT INTO inst_devices (clinic_id, category, created_at, updated_at, ${keys.join(',')}) VALUES (?, 'chair_unit', '2026-10-20', '2026-10-20', ${keys.map(() => '?').join(',')})`).run(clinic, ...keys.map((k) => cols[k])).lastInsertRowid;
    };
    const war = (device, cols) => {
      const keys = Object.keys(cols);
      return x.prepare(`INSERT INTO inst_warranties (device_id, kind, created_at, updated_at, ${keys.join(',')}) VALUES (?, 'manufacturer', '2026-10-20', '2026-10-20', ${keys.map(() => '?').join(',')})`).run(device, ...keys.map((k) => cols[k])).lastInsertRowid;
    };
    const dv = {
      lastService: dev({ service_months: 6, last_service_date: '2026-03-31', handover_date: '2025-01-01', install_date: '2024-01-01' }),
      handover: dev({ service_months: 12, handover_date: '2026-01-31', install_date: '2024-01-01' }),
      install: dev({ service_months: 12, install_date: '2024-02-29' }),
      noInterval: dev({ install_date: '2024-02-29' }),
      noDate: dev({ service_months: 12 }),
      already: dev({ service_months: 12, install_date: '2024-02-29', next_service_date: '2030-01-01' }),
    };
    const w = {
      jan31: war(dv.install, { start_date: '2026-01-31', months: 1 }),
      year: war(dv.install, { start_date: '2026-03-15', months: 12 }),
      leap: war(dv.install, { start_date: '2024-02-29', months: 12 }),
      noStart: war(dv.install, { months: 12 }),
      noMonths: war(dv.install, { start_date: '2026-03-15' }),
      typed: war(dv.install, { start_date: '2026-03-15', months: 12, end_date: '2026-03-20' }),
      zero: war(dv.install, { start_date: '2026-03-15', months: 0 }),
    };
    return { dv, w };
  });
  await restart();
  const dev = (id) => sql(d, (x) => x.prepare('SELECT next_service_date n FROM inst_devices WHERE id=?').get(id).n);
  const war = (id) => sql(d, (x) => x.prepare('SELECT end_date e FROM inst_warranties WHERE id=?').get(id).e);
  assert.equal(dev(ids2.dv.lastService), '2026-09-30', 'last service + 6 months, clamped to the end of September');
  assert.equal(dev(ids2.dv.handover), '2027-01-31', 'no last service: the handover date');
  assert.equal(dev(ids2.dv.install), '2025-02-28', 'no handover: the install date, leap day clamped');
  assert.equal(dev(ids2.dv.noInterval), null); assert.equal(dev(ids2.dv.noDate), null);
  assert.equal(dev(ids2.dv.already), '2030-01-01', 'a date that is there is never rewritten');
  assert.equal(war(ids2.w.jan31), '2026-02-27', '1 month from 31 January runs to 27 February');
  assert.equal(war(ids2.w.year), '2027-03-14'); assert.equal(war(ids2.w.leap), '2025-02-27', '29 Feb 2024 + 12 months = 28 Feb 2025, less a day');
  assert.equal(war(ids2.w.noStart), null); assert.equal(war(ids2.w.noMonths), null);
  assert.equal(war(ids2.w.typed), '2026-03-20', 'a typed end date is never rewritten'); assert.equal(war(ids2.w.zero), null);
  // a later start does not change a filled date, and a row emptied by hand is filled again
  sql(d, (x) => x.prepare('UPDATE inst_warranties SET end_date=NULL WHERE id=?').run(ids2.w.year));
  await restart(); assert.equal(war(ids2.w.year), '2027-03-14');
});

test('F12: the preview counts the visit-department projects in progress and how many have started', async () => {
  const before = (await getSettings()).preview;
  const mkP = async (name, dept, extra = {}) => { const r = await createProject(admin, { name, doctor: 'Dr. Preview', department_id: dept, ...extra }); assert.equal(r.status, 200, r.text); return r.json.id; };
  const setPhase = (id, phase) => sql(d, (x) => x.prepare('UPDATE projects SET phase=? WHERE id=?').run(phase, id));
  await mkP('Preview brief', SITE);                                          // in progress, not started
  setPhase(await mkP('Preview phase', SITE), 'in_progress');                 // started by its phase
  const withStage = await mkP('Preview stage', SITE);                        // started by a stage above 0%
  const lvl = (await admin.req('POST', `/api/projects/${withStage}/levels`, { name: 'Survey' })).json.id;
  assert.equal((await admin.req('PATCH', `/api/levels/${lvl}`, { progress: 40 })).status, 200);
  setPhase(await mkP('Preview delivered', SITE), 'delivered');             // finished: not counted
  await mkP('Preview lab', SITE, { job_type: 'lab' });                       // a lab job: not counted
  await mkP('Preview design', dept('design'));                                // another department: not counted
  const arch = await mkP('Preview archived', SITE); sql(d, (x) => x.prepare('UPDATE projects SET archived=1 WHERE id=?').run(arch)); // not counted
  const now = (await getSettings()).preview;
  assert.deepEqual({ in_progress: now.in_progress - before.in_progress, started: now.started - before.started }, { in_progress: 3, started: 2 });
  // it follows the visit departments setting
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_departments: String(dept('design')) })).status, 200);
  const want = sql(d, (x) => x.prepare(`SELECT COUNT(*) a, COALESCE(SUM(CASE WHEN phase<>'brief' OR EXISTS (SELECT 1 FROM levels l WHERE l.project_id=p.id AND l.progress>0) THEN 1 ELSE 0 END),0) s
    FROM projects p WHERE department_id=? AND archived=0 AND COALESCE(job_type,'')<>'lab' AND phase<>'delivered'`).get(dept('design')));
  assert.deepEqual((await getSettings()).preview, { in_progress: want.a, started: want.s });
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_visit_departments: String(SITE) })).status, 200);
  assert.deepEqual((await getSettings()).preview, now);
});

test('I-1: the coordinator is told once when Service & warranty is dropped, told again after a restore and a second drop', async () => {
  const T = 'Service & warranty emails are switched off until the Email settings include them';
  const n = (who = ids.admin) => notes(d, who, T).length;
  assert.equal((await admin.req('POST', '/api/inst/restore-email')).status, 200);
  putRaw('email_types', 'requests,problems'); dropRaw('inst_email_off_told');
  const base = n();
  await restart();
  assert.equal(n(), base + 1); assert.ok(setting('inst_email_off_told'));
  const row = notes(d, ids.admin, T).at(-1); assert.deepEqual(pick(row, ['type', 'link', 'major']), { type: 'inst_settings', link: '#/setup/email', major: null });
  assert.equal(n(ids.ceo), 0, 'the coordinator only');
  await restart(); assert.equal(n(), base + 1, 'a second start says nothing');
  assert.equal((await admin.req('POST', '/api/inst/restore-email')).status, 200);
  assert.equal(setting('inst_email_off_told'), undefined, 'a restore clears the flag');
  putRaw('email_types', 'requests,problems'); await restart();
  assert.equal(n(), base + 2, 'dropped again: told again');
  putRaw('email_types', 'requests,problems,service'); await restart();
  assert.equal(setting('inst_email_off_told'), undefined, 'a start that finds the category back clears the flag too'); assert.equal(n(), base + 2);
  putRaw('email_types', 'requests,problems,submissions,service');
});

test('M-2/M-3/M-4/M-5: notes are in plain words, the log keeps old and new stages, new visit departments clear stages that no longer fit, a template cannot be both picked and "No visit"', async () => {
  const put = (o) => admin.req('PUT', '/api/inst/settings', o);
  // plain words (M-2): on/off and the people, never 1 → 0 or oversight → ceo
  await put({ inst_visit_needs_approval: '1', site_offline_app: '1' });
  assert.equal((await put({ site_offline_app: '0' })).status, 200);
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: site offline app on → off').length >= 1, true);
  await put({ site_offline_app: '1' });
  const titles = sql(d, (x) => x.prepare(`SELECT title FROM notifications WHERE type='inst_settings'`).all().map((r) => r.title));
  assert.ok(titles.length > 5);
  assert.deepEqual(titles.filter((t) => /oversight →|→ ceo| [01] → [01]$/.test(t)), [], 'no raw codes in any note');
  // stages: "changed" when both are chosen (M-2), the log holds the JSON of the old and the new (M-3)
  assert.equal((await put({ inst_visit_stages: stages(VISITS_DEFAULT) })).status, 200);
  const edited = clone(VISITS_DEFAULT); edited[1].label = 'Second look';
  const had = notes(d, ids.ceo, 'Coordinator changed Setup → Installation: visit stages changed').length;
  assert.equal((await put({ inst_visit_stages: stages(edited) })).status, 200);
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: visit stages changed').length, had + 1);
  const detail = sql(d, (x) => x.prepare(`SELECT detail FROM activity WHERE action='inst_settings' AND detail LIKE 'inst_visit_stages:%' ORDER BY id DESC LIMIT 1`).get().detail);
  assert.ok(detail.includes('"label":"Rough-in check"') && detail.includes('"label":"Second look"') && detail.includes(' → '), detail.slice(0, 120));
  // the same stages again: no new row and no new note
  const rows = () => sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE action='inst_settings'`).get().n);
  const r0 = rows(); assert.equal((await put({ inst_visit_stages: stages(edited) })).status, 200); assert.equal(rows(), r0);
  // M-5
  const short = sql(d, (x) => x.prepare(`SELECT t.id tid, i.id iid, i.name FROM stage_templates t JOIN stage_template_items i ON i.template_id=t.id WHERE t.department_id=? AND t.name='Short job (4 stages)' ORDER BY i.id LIMIT 1`).get(SITE));
  const both = { 1: { on: true, label: 'x', mode: 'check', items: [{ id: short.iid, name: short.name }], names: [], none: [short.tid] } };
  const bad = await put({ inst_visit_stages: stages(both) });
  assert.deepEqual([bad.status, bad.json.error], [400, 'A template cannot have both a stage and No visit.']);
  assert.equal(JSON.parse((await getSettings()).inst_visit_stages)[1].label, 'Second look', 'nothing saved');
  // M-4: stages that fit the new list stay; stages whose templates left it are cleared, with a note
  assert.equal((await put({ inst_visit_departments: `${SITE},${INSTALLATION}` })).status, 200);
  assert.notEqual((await getSettings()).inst_visit_stages, '', 'Site is still in the list');
  const CL = 'Coordinator changed Setup → Installation: visit stages cleared because the visit departments changed';
  const c0 = notes(d, ids.ceo, CL).length;
  assert.equal((await put({ inst_visit_departments: String(INSTALLATION) })).status, 200);
  const s = await getSettings();
  assert.equal(s.inst_visit_stages, ''); assert.equal(notes(d, ids.ceo, CL).length, c0 + 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE detail LIKE 'inst_visit_stages:%(visit departments changed)'`).get().n) >= 1);
  assert.equal((await put({ inst_visit_departments: String(SITE) })).status, 200, 'nothing stored, nothing to clear');
  assert.equal((await put({ inst_visit_stages: stages(VISITS_DEFAULT) })).status, 200);
});

test('M-6: a department named by the order or visit settings is hidden, never deleted, and the answer says where', async () => {
  const mk = async (name) => (await admin.req('POST', '/api/departments', { name })).json.id;
  const orders = await mk('Order Desk'), extra = await mk('Extra Visits');
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(orders), inst_visit_departments: `${SITE},${extra}` })).status, 200);
  let r = await admin.req('DELETE', `/api/departments/${orders}`);
  assert.deepEqual([r.status, r.json], [200, { hidden: true, named_in: ['Parts orders go to'] }]);
  r = await admin.req('DELETE', `/api/departments/${extra}`);
  assert.deepEqual([r.status, r.json], [200, { hidden: true, named_in: ['Visit departments'] }]);
  assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM departments WHERE id IN (?,?)').get(orders, extra).n), 2, 'both still there');
  assert.ok(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM activity WHERE action='department_removed' AND detail LIKE '%Setup → Installation: Parts orders go to'`).get().n) >= 1);
  assert.equal((await admin.req('PUT', '/api/inst/settings', { inst_order_department: String(RECEPTION), inst_visit_departments: String(SITE) })).status, 200);
  const free = await mk('Free Dept');
  assert.deepEqual((await admin.req('DELETE', `/api/departments/${free}`)).json, { deleted: true }, 'one nobody names is deleted as before');
});

test('M-8: a stored empty email list shows as empty, no stored list shows the default', async () => {
  assert.equal((await admin.req('PATCH', '/api/settings', { email_types: '' })).status, 200);
  assert.equal((await admin.req('GET', '/api/settings')).json.email_types, '');
  assert.equal((await getSettings()).email_off, true);
  dropRaw('email_types');
  assert.equal((await admin.req('GET', '/api/settings')).json.email_types, 'requests,problems,submissions,service');
  putRaw('email_types', 'requests,problems,submissions,service');
});

test('N-1: GET /api/settings still returns the 1.2 defaults when nothing is stored', async () => {
  for (const k of ['smtp_secure', 'smtp_strict', 'backup_keep']) dropRaw(k);
  const s = (await admin.req('GET', '/api/settings')).json;
  assert.deepEqual(pick(s, ['smtp_secure', 'smtp_strict', 'backup_keep']), { smtp_secure: 'starttls', smtp_strict: '1', backup_keep: '30' });
});

test('Setup keeps the 1.2 behaviour: PATCH /api/settings still saves its own keys and logs them', async () => {
  const r = await admin.req('PATCH', '/api/settings', { backup_keep: '31' });
  assert.equal(r.status, 200); assert.equal((await admin.req('GET', '/api/settings')).json.backup_keep, '31');
  assert.equal((await admin.req('PATCH', '/api/settings', { backup_keep: '30' })).status, 200);
});
