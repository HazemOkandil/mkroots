// Installation 1.6 Task 5: the --inst-demo seed (people, switches, extra projects). Plain --demo must stay exactly as 1.2 made it (R-13).
// Run: node --test tests/api/inst-demo.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDemo } from '../helpers/demo-server.mjs';
import { startInst, crew, sql, rebase } from '../helpers/inst.mjs';
import { DEMO, INST_DEMO } from '../helpers/client.mjs';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-inst-demo-'));
const live = [];
after(async () => { for (const s of live) await s.stop().catch(() => {}); fs.rmSync(DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

const deptMods = (d, key) => sql(d, (x) => x.prepare('SELECT modules FROM departments WHERE key=?').get(key).modules).split(',');
const setting = (d, k) => sql(d, (x) => x.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value);
const count = (d, t) => sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM ' + t).get().n);

test('plain --demo is unchanged: no Installation people, tools or rows', async () => {
  const d = await startDemo(); live.push(d);
  assert.equal(count(d, 'users'), 11);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM departments WHERE modules LIKE '%inst_%'`).get().n), 0);
  assert.equal(count(d, 'inst_clinics'), 0);
  assert.equal(count(d, 'projects'), 5);
  assert.equal(setting(d, 'inst_demo_v1'), undefined);
  assert.equal(setting(d, 'inst_tools_on_at'), undefined);
  assert.deepEqual(Object.keys(DEMO).filter((k) => /^ieng/.test(k)), [], 'the 1.2 suites iterate DEMO: the Installation engineers live in INST_DEMO');
  assert.deepEqual(Object.keys(INST_DEMO), ['ieng1', 'ieng2']);
  await d.stop(); assert.deepEqual(d.errors(), []);
});

let d, c;
test('--inst-demo: Tarek and Hossam in Installation, Mona still lead, Jobs and Clinics & devices on for Installation, Service calls on for Admin & Reception', async () => {
  d = await startInst({ dataDir: DIR }); live.push(d);
  c = await crew(d);
  assert.ok(c.t1 && c.t2, 'both engineers sign in with demo1234');
  assert.equal((await c.t1.req('GET', '/api/me')).json.user.role, 'member');
  assert.equal((await c.t2.req('GET', '/api/me')).json.user.role, 'member');
  assert.equal((await c.mona.req('GET', '/api/me')).json.user.role, 'lead');
  const me = (await c.t1.req('GET', '/api/me')).json;
  assert.equal(me.user.name, 'Tarek (Installation)');
  assert.equal(me.user.email, 'tarek@dentflow.local');
  assert.equal((await c.t2.req('GET', '/api/me')).json.user.email, 'hossam@dentflow.local');
  const inst = sql(d, (x) => x.prepare(`SELECT id FROM departments WHERE key='installation'`).get().id);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM users WHERE department_id=? AND role='lead'`).get(inst).n), 1, 'Mona is the only lead');
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM users WHERE department_id=?`).get(inst).n), 3);
  assert.ok(deptMods(d, 'installation').includes('inst_jobs') && deptMods(d, 'installation').includes('inst_register'));
  assert.ok(deptMods(d, 'reception').includes('inst_intake'));
  // the one-department rule and the Jobs-first rule hold: nobody else holds a home tool, nobody else has Service calls
  for (const k of ['design', 'site', 'marketing', 'sales', 'accounting', 'reception']) assert.ok(!deptMods(d, k).some((m) => m === 'inst_jobs' || m === 'inst_register'), k);
  assert.ok(!deptMods(d, 'installation').includes('inst_intake'));
  assert.ok(setting(d, 'inst_tools_on_at'));
  assert.equal(setting(d, 'inst_tools_home'), 'installation');
  assert.equal(setting(d, 'inst_intake_depts'), 'reception');
  assert.equal((await c.t1.req('GET', '/api/inst/home')).status, 200);
  assert.equal((await c.rec.req('GET', '/api/inst/home')).status, 403);
  assert.ok(me.features.length > 0);
});

test('the extra projects and the Nile stage', () => {
  const p = (name) => sql(d, (x) => x.prepare('SELECT p.*, dd.key dkey FROM projects p JOIN departments dd ON dd.id=p.department_id WHERE p.name=?').get(name));
  const a = p('عيادة النيل — توسعة');
  assert.ok(a); assert.equal(a.dkey, 'site'); assert.equal(a.doctor, 'د. منى عادل'); assert.equal(a.job_type, 'clinic'); assert.equal(a.phase, 'brief'); assert.equal(a.archived, 0);
  const b = p('Lab case — Dr Salwa');
  assert.ok(b); assert.equal(b.dkey, 'site'); assert.equal(b.job_type, 'lab'); assert.equal(b.archived, 0);
  const o = p('Old fit-out — Dr Adel');
  assert.ok(o); assert.equal(o.dkey, 'site'); assert.equal(o.archived, 1);
  assert.equal(sql(d, (x) => x.prepare(`SELECT l.progress FROM levels l JOIN projects p ON p.id=l.project_id WHERE p.name='Nile Dental Center — Fit-out' AND l.name='MEP rough-in'`).get().progress), 90);
  assert.equal(count(d, 'projects'), 8);
});

test('over an existing plain-demo folder, the new projects get their capture plans (F-2) and match a fresh --inst-demo start', async () => {
  const shots = (dd, name) => sql(dd, (x) => x.prepare(`SELECT COUNT(*) n FROM mkt_shots WHERE project_id=(SELECT id FROM projects WHERE name=?)`).get(name).n);
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'dentflow-inst-demo2-'));
  try {
    let e = await startDemo({ dataDir: dir2 }); live.push(e);
    await e.stop();
    e = await startInst({ dataDir: dir2 }); live.push(e);
    assert.ok(setting(e, 'inst_demo_v1'));
    assert.ok(shots(d, 'عيادة النيل — توسعة') > 0, 'a fresh start gives the clinic project a plan');
    for (const n of ['عيادة النيل — توسعة', 'Lab case — Dr Salwa']) assert.equal(shots(e, n), shots(d, n), n + ': same capture plan as a fresh start');
    assert.equal(sql(e, (x) => x.prepare(`SELECT COUNT(*) n FROM mkt_project`).get().n), sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM mkt_project`).get().n));
    await e.stop(); assert.deepEqual(e.errors(), []);
  } finally { fs.rmSync(dir2, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});

test('a second --inst-demo start adds nothing', async () => {
  const before = { users: count(d, 'users'), projects: count(d, 'projects'), flag: setting(d, 'inst_demo_v1') };
  assert.ok(before.flag);
  await d.stop(); assert.deepEqual(d.errors(), []);
  d = await startInst({ dataDir: DIR }); live.push(d); rebase(c, d);
  assert.deepEqual({ users: count(d, 'users'), projects: count(d, 'projects'), flag: setting(d, 'inst_demo_v1') }, before);
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM users WHERE email='tarek@dentflow.local'`).get().n), 1);
  assert.equal(sql(d, (x) => x.prepare(`SELECT progress FROM levels WHERE name='MEP rough-in' AND project_id=(SELECT id FROM projects WHERE name='Nile Dental Center — Fit-out')`).get().progress), 90);
});
