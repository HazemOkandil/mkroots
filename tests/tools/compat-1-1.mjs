// Task 36 (spec 12.4): DentFlow 1.1 still works on a database that 1.2 has upgraded, and 1.2 picks up what 1.1 wrote.
//   1. 1.2 --demo on a temp folder D, then a 1.2 API smoke: every demo person and the coordinator sign in; a request is
//      accepted; a submission is confirmed with the stored signature; a lab job is created; a phone is saved.
//   2. Stop. DentFlow 1.1 (`git archive 6c70258`, in its own temp folder) starts on D: sign in, open 3 projects,
//      /api/fin/overview, accept a request, submit with a drawn signature. Stop.
//   3. 1.2 starts on D again: the request accepted by 1.1 now has accepted_by (the every-start backfill), and its urgent alert is read
//      (final review F21: every start reads the urgent alerts of work already dealt with).
//   `dbcheck report D` must say RESULT: OK after each phase. Prints COMPAT OK only when every check passed; exits 1 otherwise.
//
// SAFETY (pre-flight F1, F40): D and the 1.1 copy are temp folders under os.tmpdir(); every server is started through
// startDemo()/buildEnv() on a free port on 127.0.0.1 (8080 and 8091 refused) and is stopped in finally. No DF_* variable is used:
// any in the caller's shell is removed first. Data is --demo data only.
// Run: node tests/tools/compat-1-1.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { REPO_ROOT, startDemo, freePort } from '../helpers/demo-server.mjs';
import { as, createProject, DEMO } from '../helpers/client.mjs';

const V11_COMMIT = '6c70258';
const TMP = path.resolve(os.tmpdir());
const FORBIDDEN_PORTS = new Set([8080, 8091]);
// 1.2 takes a new signature only as the page's typed-name PNG (600x200 or 1200x400); 1.1 drew a pad, here a 1x1 PNG
const SIG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAlgAAADICAYAAAA0n5+2AAAB6ElEQVR4nO3BMQEAAADCoPVPbQhfoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgMVDEAAW1GqkEAAAAASUVORK5CYII=';
const SIG11 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const DEMO_REQUEST = 'Need updated chair layout for floor 2';
const SMILE = 'Smile Clinic #204', IMPLANT = 'Implant Bridge #118';
const DESIGN = 1;

const underTmp = (p) => { const rel = path.relative(TMP, path.resolve(p)); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
const say = (line) => console.log(line);

function git(...args) {
  for (const exe of ['git', 'C:\\Program Files\\Git\\cmd\\git.exe']) {
    try { return execFileSync(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
  throw new Error('git was not found');
}

// DentFlow from `root` on folder D, on a free port on 127.0.0.1 (buildEnv refuses 8080 and any non-loopback HOST).
async function start(root, dataDir, args) {
  assert.ok(underTmp(root) || root === REPO_ROOT, `${root}: servers run from this checkout or a temp copy only`);
  assert.ok(underTmp(dataDir), `${dataDir} must be inside ${TMP}`);
  const port = await freePort();
  assert.ok(!FORBIDDEN_PORTS.has(port), `port ${port} is reserved`);
  const s = await startDemo({ root, dataDir, args, port, timeoutMs: 30000 });
  assert.equal(s.port, port); assert.ok(s.base.startsWith('http://127.0.0.1:'), s.base);
  return s;
}

function dbcheck(dataDir) {
  const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(REPO_ROOT, 'server-setup', 'dbcheck.js'), 'report', dataDir], { encoding: 'utf8', windowsHide: true });
  const last = r.stdout.trimEnd().split(/\r?\n/).at(-1);
  assert.equal(r.status, 0, `dbcheck report exited ${r.status}:\n${r.stdout}${r.stderr}`);
  assert.equal(last, 'RESULT: OK', r.stdout);
  return last;
}

const readDb = (dataDir, fn) => { const db = new DatabaseSync(path.join(dataDir, 'dentflow.db'), { readOnly: true }); try { return fn(db); } finally { db.close(); } };
const ok = (r, what) => { assert.equal(r.status, 200, `${what}: ${r.status} ${r.text}`); return r.json; };

async function main() {
  for (const k of Object.keys(process.env)) if (k.toUpperCase().startsWith('DF_')) delete process.env[k];
  assert.deepEqual(Object.keys(process.env).filter((k) => k.toUpperCase().startsWith('DF_')), [], 'no DF_* variable reaches anything started here');
  const BASE = fs.mkdtempSync(path.join(TMP, 'dentflow-compat-'));
  assert.ok(underTmp(BASE));
  const D = path.join(BASE, 'data'), V11 = path.join(BASE, 'dentflow-1.1');
  fs.mkdirSync(D);
  let server = null;
  try {
    // ---------------------------------------------------------------- phase 1: 1.2 with --demo
    server = await start(REPO_ROOT, D, ['--demo']);
    assert.ok(server.logs.some((l) => l.includes('Roots 1.2.0 is running.')), server.logs.join('\n'));
    const people = { admin: await as(server, 'admin') };
    for (const who of Object.keys(DEMO)) people[who] = await as(server, who);
    for (const [who, c] of Object.entries(people)) { const me = ok(await c.req('GET', '/api/me'), `${who} /api/me`); assert.equal(me.version, '1.2.0'); assert.equal(me.user.email, who === 'admin' ? 'admin@dentflow.local' : DEMO[who]); }
    const { admin, dlead, dmem, smem } = people;
    const dleadId = ok(await dlead.req('GET', '/api/me'), 'dlead').user.id;
    const projects = ok(await admin.req('GET', '/api/overview'), 'overview').projects;
    const smile = projects.find((p) => p.name === SMILE), implant = projects.find((p) => p.name === IMPLANT);
    assert.ok(smile && implant, 'the demo projects are there');
    // accept a request (the demo one: Site asked Design)
    const demoReq = ok(await dlead.req('GET', `/api/departments/${DESIGN}/workspace`), 'workspace').requests.find((r) => r.title === DEMO_REQUEST);
    assert.ok(demoReq, 'the demo request is there');
    ok(await dlead.req('PATCH', `/api/requests/${demoReq.id}`, { status: 'accepted' }), 'accept in 1.2');
    const accepted12 = ok(await dlead.req('GET', `/api/departments/${DESIGN}/workspace`), 'workspace').requests.find((r) => r.id === demoReq.id);
    assert.equal(accepted12.accepted_by_name, 'Taher (Design lead)');
    // a second request, left open for 1.1 to accept
    const forV11 = ok(await smem.req('POST', '/api/requests', { to_department_id: DESIGN, title: 'Compat: accepted in 1.1' }), 'new request').id;
    // confirm with the stored signature (the designer signed onto Smile Clinic in the demo)
    const stored = ok(await dmem.req('POST', `/api/projects/${smile.id}/submissions`, { name: 'Compat: confirmed with the stored signature', use_project_signature: true }), 'stored-signature submission').id;
    // C1 (Task A6): a typed signature is the same PNG data URL, with the typed name beside it in its own (nullable) column
    ok(await dlead.req('POST', `/api/projects/${implant.id}/sign`, { signature: SIG, signature_name: dlead.name }), 'typed sign-on');
    const typed = ok(await dlead.req('POST', `/api/projects/${implant.id}/submissions`, { name: 'Compat: typed signature', signature: SIG, signature_name: dlead.name }), 'typed-signature submission').id;
    // a lab job
    const lab = ok(await createProject(dlead, { name: 'Compat lab job', doctor: 'Dr. Compat', department_id: DESIGN, job_type: 'lab' }), 'lab job').id;
    assert.equal(ok(await dlead.req('GET', `/api/projects/${lab}`), 'lab job').project.job_type, 'lab');
    // a phone
    ok(await dmem.req('PATCH', '/api/me', { phone: '+20 100 555 0101' }), 'phone');
    assert.equal(ok(await dmem.req('GET', '/api/me'), 'me').user.phone, '+20 100 555 0101');
    assert.deepEqual(server.errors(), []);
    await server.stop(); server = null;
    assert.equal(readDb(D, (db) => db.prepare(`SELECT signature_source FROM submissions WHERE id=?`).get(stored).signature_source), 'stored');
    say(`Phase 1 - DentFlow 1.2.0 on the demo folder: ${Object.keys(people).length} people signed in; request accepted (accepted_by set); submission confirmed with the stored signature; lab job created; phone saved.`);
    say(`dbcheck after phase 1: ${dbcheck(D)}`);

    // ---------------------------------------------------------------- phase 2: 1.1 on the same folder
    const tar = path.join(BASE, 'v11.tar');
    git('-C', REPO_ROOT, 'archive', '--format=tar', '-o', tar, V11_COMMIT);
    fs.mkdirSync(V11);
    execFileSync('tar', ['-xf', tar, '-C', V11], { stdio: 'ignore' });
    fs.rmSync(tar);
    assert.ok(fs.existsSync(path.join(V11, 'server.js')) && !fs.existsSync(path.join(V11, 'public', 'js', 'core.js')), 'the 1.1 copy is 1.1');
    server = await start(V11, D, []);
    assert.ok(server.logs.some((l) => l.trim() === 'DentFlow is running.'), '1.1 (still named DentFlow) says it is running:\n' + server.logs.join('\n'));
    assert.ok(!server.logs.some((l) => l.includes('1.2.0')), 'this is not 1.2');
    const v11 = { admin: await as(server, 'admin'), ceo: await as(server, 'ceo'), dlead: await as(server, 'dlead'), dmem: await as(server, 'dmem') };
    for (const [who, c] of Object.entries(v11)) { const me = ok(await c.req('GET', '/api/me'), `1.1 ${who} /api/me`); assert.equal(me.version, undefined, '1.1 has no version in /api/me'); }
    for (const id of [smile.id, implant.id, lab]) assert.ok(ok(await v11.admin.req('GET', `/api/projects/${id}`), `1.1 opens project ${id}`).project, `project ${id}`);
    const implant11 = ok(await v11.admin.req('GET', `/api/projects/${implant.id}`), '1.1 opens the typed-signature project');
    assert.equal(implant11.members.find((m) => m.user_id === dleadId).signature, SIG, '1.1 reads the typed sign-on as the PNG it is');
    assert.equal(implant11.submissions.find((s) => s.id === typed).signature, SIG, '1.1 reads the typed-signature submission');
    const fin = ok(await v11.admin.req('GET', '/api/fin/overview'), '1.1 /api/fin/overview');
    assert.ok(fin && typeof fin === 'object');
    ok(await v11.dlead.req('PATCH', `/api/requests/${forV11}`, { status: 'accepted' }), '1.1 accepts a request');
    const drawn = ok(await v11.dmem.req('POST', `/api/projects/${smile.id}/submissions`, { name: 'Compat: drawn in 1.1', signature: SIG11 }), '1.1 drawn-signature submission').id;
    // fix round 1 (M3): 1.1 still signs onto a project on the upgraded database. It replaces the typed PNG with its drawn one and knows
    // nothing of signature_name; phase 3 checks that 1.2 then treats the old typed name as no longer belonging to the signature (M2).
    ok(await v11.dlead.req('POST', `/api/projects/${implant.id}/sign`, { signature: SIG11 }), '1.1 re-signs onto a project');
    assert.deepEqual(server.errors(), []);
    await server.stop(); server = null;
    assert.deepEqual(readDb(D, (db) => ({ ...db.prepare(`SELECT status, accepted_by FROM requests WHERE id=?`).get(forV11) })), { status: 'accepted', accepted_by: null }, '1.1 does not write accepted_by');
    // final review F21: 1.1 knows nothing of urgent alerts, so the one about the request it accepted is still unread
    const urgentFor = (id) => readDb(D, (db) => db.prepare(`SELECT COUNT(*) n FROM notifications WHERE read=0 AND major=1 AND entity_type='request' AND entity_id=?`).get(id).n);
    assert.ok(urgentFor(forV11) > 0, '1.1 left the urgent alert of the request it accepted unread');
    const resigned = readDb(D, (db) => ({ ...db.prepare(`SELECT signature, signed_at, signature_name, signature_name_at FROM project_members WHERE project_id=? AND user_id=?`).get(implant.id, dleadId) }));
    assert.equal(resigned.signature, SIG11, '1.1 replaced the signature');
    assert.equal(resigned.signature_name, dlead.name, '1.1 left the old typed name behind');
    assert.notEqual(resigned.signature_name_at, resigned.signed_at, 'but signed_at moved on, so the name no longer belongs to the signature');
    say('Phase 2 - DentFlow 1.1 (6c70258) on the same folder: 4 people signed in; 3 projects opened (typed signatures read as PNGs); /api/fin/overview answered; request accepted; submission with a drawn signature saved; a project re-signed.');
    say(`dbcheck after phase 2: ${dbcheck(D)}`);

    // ---------------------------------------------------------------- phase 3: 1.2 again
    server = await start(REPO_ROOT, D, []);
    assert.ok(server.logs.some((l) => l.includes('Roots 1.2.0 is running.')), server.logs.join('\n'));
    const back = { admin: await as(server, 'admin') };
    for (const who of Object.keys(DEMO)) back[who] = await as(server, who);
    for (const [who, c] of Object.entries(back)) assert.equal(ok(await c.req('GET', '/api/me'), `${who} /api/me`).version, '1.2.0');
    const row = readDb(D, (db) => ({ ...db.prepare(`SELECT accepted_by, accepted_at FROM requests WHERE id=?`).get(forV11) }));
    assert.equal(row.accepted_by, dleadId, 'the request accepted by 1.1 now has accepted_by (backfill)');
    assert.ok(row.accepted_at, 'and accepted_at');
    const seen = ok(await back.dlead.req('GET', `/api/departments/${DESIGN}/workspace`), 'workspace').requests.find((r) => r.id === forV11);
    assert.equal(seen.accepted_by_name, 'Taher (Design lead)', 'the request shows who accepted it');
    // final review F21: the start read the urgent alert of the request 1.1 accepted, so the lead's banner does not bring it back
    assert.equal(urgentFor(forV11), 0, 'the urgent alert of work 1.1 dealt with is read (every-start backfill)');
    assert.ok(!ok(await back.dlead.req('GET', '/api/notifications'), 'notifications').major.some((n) => n.entity_type === 'request' && n.entity_id === forV11), 'and it is not in the lead\'s banner');
    const subs = ok(await back.dmem.req('GET', `/api/projects/${smile.id}`), 'project').submissions;
    assert.equal(subs.find((s) => s.id === stored).signature_source, 'stored');
    assert.ok(subs.some((s) => s.id === drawn && !s.signature_source), 'the 1.1 submission is there, with a drawn signature');
    assert.equal(ok(await back.dlead.req('GET', `/api/projects/${lab}`), 'lab job').project.job_type, 'lab', 'the lab job is still a lab job');
    assert.equal(ok(await back.dmem.req('GET', '/api/me'), 'me').user.phone, '+20 100 555 0101', 'the phone is kept');
    // M3: the 1.1 re-sign shows in 1.2 with the account name only (the stale typed name is not sent), and confirming with it copies no typed name
    const mine = ok(await back.dlead.req('GET', `/api/projects/${implant.id}`), 'the re-signed project').members.find((m) => m.user_id === dleadId);
    assert.equal(mine.signature, SIG11, 'the drawer shows the 1.1 signature');
    assert.equal(mine.signature_name, null, 'the stale typed name is not sent');
    assert.equal(mine.name, 'Taher (Design lead)', '"Signed by" falls back to the account name');
    const confirmed = ok(await back.dlead.req('POST', `/api/projects/${implant.id}/submissions`, { name: 'Compat: confirmed after a 1.1 re-sign', use_project_signature: true }), 'stored-signature submission after a 1.1 re-sign').id;
    assert.deepEqual(readDb(D, (db) => ({ ...db.prepare(`SELECT signature, signature_name, signature_source FROM submissions WHERE id=?`).get(confirmed) })), { signature: SIG11, signature_name: null, signature_source: 'stored' });
    assert.deepEqual(server.errors(), []);
    await server.stop(); server = null;
    say(`Phase 3 - DentFlow 1.2.0 again: ${Object.keys(back).length} people signed in; the request accepted in 1.1 has accepted_by (backfill) and its urgent alert is read (F21); 1.1's submission, the lab job and the phone are kept; the 1.1 re-sign carries no stale typed name.`);
    say(`dbcheck after phase 3: ${dbcheck(D)}`);
  } catch (e) { failed = e; throw e; } finally {
    // a failing clean-up fails the run, unless it has already failed (then the first reason is the one reported)
    try {
      try { if (server) await server.stop(); } finally { fs.rmSync(BASE, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
      assert.ok(!fs.existsSync(BASE), `${BASE} was removed`);
    } catch (c) { if (!failed) throw new Error(`the clean-up failed: ${c.message}`); console.error(`(the clean-up also failed: ${c.message})`); }
  }
}
let failed = null;

// COMPAT OK is printed only once every check passed AND the clean-up has finished
main().then(() => { console.log('COMPAT OK'); process.exit(0); }, (e) => { console.error(`COMPAT FAILED: ${e.stack || e.message}`); process.exit(1); });
