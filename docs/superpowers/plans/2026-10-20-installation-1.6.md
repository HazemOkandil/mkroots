# Roots Installation Engineers (1.6 "Installation") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Roots an Installation Engineers department (clinics and devices, warranties and service reminders, jobs from the doctor's call to the doctor's signed visit, the two project site visits, and the old-device import), switched off by default so the branch merges without changing anything for departments that do not use it.

**Architecture:** One marked `// ===== SITE 1.3 SUBSET =====` section and one marked `// ===== INSTALLATION =====` section in `server.js` (node:sqlite, new `inst_*` tables only, statuses checked in code), plus vanilla ES modules under `public/js` and one stylesheet. Every Installation effect (hooks, morning job, reminders, notifications, link rows) is gated by `instOn()` = "some active department holds the Jobs tool"; after the upgrade no department holds it. Site 1.3 is not built, so Task 1 builds the minimal Site pieces (stage templates, set-up from a template, the progress and project-start hooks) in Site's own names, and Tasks 2, 6, 8 and 17 build the shared field pieces (scheduler, `idem()`, photo store, signature drawing, offline engine) in Site's names so Site 1.3 extends them.

**Tech Stack:** Node.js ≥ 22.13 (tests on Node 24), `node:sqlite`, `node:zlib` (the `.xlsx` reader), `node:test`; plain browser ES modules, IndexedDB, a server-generated service worker; no npm packages, no build step, no downloads.

**Spec:** `docs/specs/2026-10-12-installation-engineers-design.md` (v3 plus the owner's answers of 2026-10-15 at the top of §2.3, binding). Also binding: `.superpowers/sdd/2026-10-07-dentflow-1.2-stage1/global-constraints.md`, `docs/specs/2026-10-10-acceptance-changes-1.2.md` (C1–C12), and for the Site pieces `C:\Users\MK\Desktop\dentflow\docs\specs\2026-10-07-site-engineers-design.md` §5, §17.2–17.9 (read-only; never edit anything in that folder).

## Global Constraints

Workspace and safety
- Work only in `C:\Users\MK\dentflow-dev`, branch `installation-1.6` (based on Roots 1.2, commit `385db1e`). Never edit `C:\Users\MK\Desktop\dentflow` or `C:\Users\MK\DentFlow-design-test`. Never bind or probe ports 8080, 8090 or 8091.
- If `git` is not on PATH: `$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')`, or call `C:\Program Files\Git\cmd\git.exe`.
- Test servers start only through `tests/helpers/demo-server.mjs` (`startDemo`): 127.0.0.1, a free port, a temp `DATA_DIR`. Demo data only. Browser checks run one file at a time with `--test-concurrency=1`.
- Downloading anything (fonts, icons, libraries) needs the owner's explicit yes in chat first. The `.xlsx` reader uses `node:zlib` only.

Runtime and code
- Node.js ≥ 22.13 floor unchanged; every test runs on Node 24. No npm packages, no build step, no framework.
- All public file names lower-case kebab-case; every reference uses the exact case. ES module imports relative, lower-case, ending `.js`, never `?v=`. `core.js` never imports an area module. Shared mutable state lives on `S`.
- `APP_VERSION` stays `'1.2.0'` in `server.js` and `public/js/core.js` until Task 21 (ruling R-4 below).
- `server.js` is not split. Edits outside the two new sections are surgical and listed per task. `reset-password.js` is unchanged.

Data and migrations
- New columns on existing tables only through idempotent `addCol` next to the existing `addCol` lines; every new column nullable. No UNIQUE, CHECK or NOT NULL-without-default on existing tables; no table rebuilt or renamed; no new `files.kind`, `users.role` or `requests.status`.
- Backfills are `UPDATE … WHERE col IS NULL` and run on **every** start, never behind a once-only flag.
- New tables: statuses, kinds and codes are checked against constant lists in code, never with CHECK. Any other value answers 400; any other move answers 409 with a plain message.
- No `inst_*` row is ever deleted. Only two deletions exist, both of photo **files** (rows kept): the coordinator's photo delete, and the 30-day cleanup of never-attached photos.
- Every new reference to a row the app hard-deletes (`files`, `logs`, `levels`, `departments`) is nullable with `ON DELETE SET NULL`.
- R1: Roots 1.2.0 (commit `385db1e`) must start and pass its suite on a database that this branch has upgraded (Task 20).

Behaviour rules
- C11: every notification goes through `notify()` (its `linkGate` drops anyone who cannot open the link); nobody is told about their own action; other departments receive only their summary-view fields.
- C7: urgent = `major`; `clearMajor(type, id)` only for the decided entity, always **before** the next `notify` for that entity (R1 order). One decision, one alert.
- C8: Seen by only to the sender, the coordinator, the CEO and leads of the departments involved (`seenAudience`).
- C1: signatures are typed names drawn as a PNG data URL that passes `validSig` and `typedSigOk` (600×200 or 1200×400), with a stamp line.
- C5: allowed email domains come from `emailDomains()`; never hard-code `@mk-roots.com`. C12: every visible text says **Roots**; technical names keep "dentflow".
- Ruling 3 (controller): after the upgrade the three new tools (`inst_jobs`, `inst_register`, `inst_intake`) are on for **no** department. Until the coordinator switches Jobs on, no Installation hook, morning job, reminder, link row or notification runs (`instOn()` gate), and every existing screen, tab, landing page and test is unchanged.
- Dates: days are local `YYYY-MM-DD` text from `localDay()` (server time zone, Cairo), compared as text; timestamps from `now()`. The Installation section never uses `toISOString().slice(0, 10)`.
- Digits: every phone, serial and search input passes through `westernDigits()`; only Western digits are stored and shown.

Visual system (global constraints, verbatim values)
- Tokens: page `#141312`, panel `#1B1A18`, raised `#211F1C`, hairline `#2C2925`, strong line `#3A352E`, text `#ECE6DC`, muted `#A39A8C`, gold `#C9A46C` (hover `#D3B07A`, pressed `#B8935C`).
- The gold rule: solid gold only on the one main button per screen (always the next step), the active tab or menu item, focus rings and the MK Roots logo.
- Status badges always carry a word: blue-grey (brief/final-neutral), gold tint (in progress), amber (waiting), green (done), red (overdue, problem, returned). Text ≥ 4.5:1 on panel.
- IBM Plex Sans and IBM Plex Sans Arabic; sizes 12, 13, 14, 16, 20, 28 px only; weights 400 and 600; Western digits; spacing 4, 8, 12, 16, 24, 32; flat cards, 1 px hairline, 8 px corners; Lucide subset in `/icons.svg`.
- CSP-ready: no inline `<script>`, `<style>`, `on*=`; no new `style=""`; JS styles only through CSSOM; no third-party origin.
- Phones: 44 px touch targets, 16 px side margins, no sideways page scroll at 360, 390, 768, 1280 and 1440 px; sticky bars never cover a field or the title at 360×640. Names sit in `<bdi>`; 300-character unbroken names wrap.
- Double clicks: every `data-act` button goes through `runAct`'s in-flight guard; one tap = one write and one set of notifications.
- Installation screens are English. Any message touching accounting is bilingual `"<Arabic> — <English>"` (none is expected in 1.6; see Appendix A).
- Every message quoted in a task below is copied verbatim, including `…`, `·`, `—`, `–` and `→`.

Commands used in every task
- One test file: `node --test tests/api/<file>.test.mjs` (browser: `node --test --test-concurrency=1 tests/browser/<file>.check.mjs`).
- **The 1.2 suite:** `node server-setup/check-assets.js; node --test --test-concurrency=1 "tests/unit/*.test.mjs" "tests/api/*.test.mjs"; node tests/run-qa.mjs`. Expected: zero failures and zero server errors. Every task ends with it green.

## Review Focus

The five input classes the spec implies but no spec test exercises, most likely to bite a person first. Each is pinned by a test in its owning task.

1. **Egyptian phone numbers written differently** (`+20 100 123 4567`, `0020…`, `0100-123-4567`, Arabic-Indic digits, a landline `02 2345 6789` vs `+20 2 2345 6789`): the duplicate guard, search and Reception's lookup treat them as one number. Pinned in Task 6, test `RF1 phone formats are one phone`.
2. **Arabic text with invisible marks, decomposed letters or trailing spaces** in report notes, request results and the doctor's typed name: the phone's summary and the server's rebuilt summary still match, so an honest report is never sent to "needs decision". Pinned in Task 12, test `RF2 Arabic marks and spacing never make a summary mismatch`.
3. **Real Excel sheets**: 12-digit serials stored as numbers or in `1.23E+11` form, leading-zero serials stored as text, thousands of formatted but empty trailing rows, and one date column mixing Excel serials and typed `15/3/2023` text. Serials read exactly, empty rows never count toward 5,000, both date kinds read. Pinned in Task 15, test `RF3 Excel quirks: serials, empty rows and mixed date cells`.
4. **Projects whose stages do not follow a template** (no stages at all, stages typed by hand before 1.6, `"mep  Rough-In "`, two stages with the same name, the matched stage deleted later): visit 1 is still created at the project's start; visit 2 matches by name (first by sort) or shows "No stage matched" on the board, never silently skipped. Pinned in Task 13, test `RF4 hand-made stages still get both visits or a visible "No stage matched"`.
5. **Day and night boundaries** (19:59 vs 20:00, a Thursday-evening reminder, Friday, 29 February and 31st month ends, a report sent at 00:20 about yesterday's visit): reminders wait for the next working morning, warranty ends clamp to the month, and the visit's day is yesterday's local day. Pinned in Task 14, test `RF5 boundaries: quiet hours, Fridays, month ends and the visit's local day`.

---

## Controller rulings and spec contradictions (decided for this plan)

These override the spec where they differ. Each is referenced as R-n in the tasks.

- **R-1 Site 1.3 subset (controller ruling 1).** Built in Task 1, in Site's own names so Site 1.3 extends them: tables `stage_templates` and `stage_template_items` (Site §17.2 DDL), `levels.template_item_id` and `levels.completed_at` (nullable `addCol`), the two seeded templates of Site §5.2 (flag `stage_templates_v1`), `site_work_days` read with default `6,0,1,2,3,4`, `GET /api/stage-templates`, `POST /api/projects/:id/stages/preview`, `PUT /api/projects/:id/stages` (coordinator and CEO only in 1.6), the `afterProgress()` and `afterProjectStart()` hook points with `PROGRESS_HOOKS` / `START_HOOKS`, and a "Set up stages" form on the existing Levels tab. **Left to Site 1.3:** template create/edit routes and Setup → Stage templates, the `stage_setup` tool for leads, the word "Stages" replacing "Levels", stage status words and overdue notices, `levels.created_by/created_at/notes/overdue_notified`, daily reports, snags and "Snags for us", materials, subcontractors, the Delivered snag block. Tasks 2, 6, 8 and 17 additionally build Site's shared field pieces (60 s scheduler and `POST /api/test/site-jobs`, `idem()` with `idem_keys`, a parameterised photo store, `sign-pad.js`, `offline.js`, `photo.js`, `/sw.js`, `/api/site/pack`); Site 1.3 adds its own branches to them.
- **R-2 Visit triggers (owner's Q1 answer).** Visit 1 (as-is survey, mode `check` pre-selected) is created **when the project starts**: the first time its phase moves to `in_progress` or any of its stages first moves above 0%, whichever comes first. Visit 2 is created when the stage that completes the connections ("MEP rough-in", matched per template or by name) first reaches 100%. Visit 1's **Visit by** is `inst_visit1_by_days` working days after the start. The Q14 warning ("Installation visit 1 not done yet", "Save anyway?") applies to every stage after the project's first stage (lowest `sort`). The spec's §6.11 stage rules now apply to visit 2 only; Q14(c) early creation (`inst_visit1_early`) is moot and not built.
- **R-3 Visit 2 mode.** Spec default `install`; visit 2 now happens before finishing, so Setup pre-selects `check` for both visits (whoever saves confirms; `install` stays selectable). Devices are installed with **Plan installation** unless Setup sets visit 2 to `install`.
- **R-4 Version.** No 1.3–1.5 exists. `APP_VERSION` stays `'1.2.0'` on the branch and is set at release (Task 21). The rollback target is 1.2.0 (`385db1e`); the spec's "1.5" traps (§4.9) are 1.2's. The offline re-queue after a rollback keys on `/api/me` → `features` containing `'inst'`, not a version number.
- **R-5 Tools off by default (controller ruling 3; spec §4.7 step 2 and Q12(b)).** No tool is seeded on. The go-live runbook (Task 21) switches Jobs and Clinics & devices on for Installation Engineers and Service calls on for Admin & Reception (the owner's Q12(b) answer). The rollback catch "tools switched off" fires only after `inst_tools_on_at` was written by a save that switched Jobs on.
- **R-6 Q10 recommended answer applies** ("All other questions: the recommended answers apply"): Installation reads a visit-department project's summary **plus its details text and all its papers**, read-only, each opening recorded in Seen by. The "Shared with Installation" tick, `inst_shared_files` and `POST /api/inst/projects/:id/share` are not built.
- **R-7 Q6 doctor only.** Only `signer_role='doctor'` is accepted. `inst_signer_roles`, `inst_phone_confirm`, `POST /api/inst/visits/:id/site-confirm` and `…/phone-confirm` are not built; their columns stay NULL.
- **R-8 Q11 recommended answer.** An engineer's own call becomes a job **Being checked** by him; the coordinator gets an urgent alert with **Cancel**. `with_coordinator`, `POST /api/inst/jobs/:id/release` and `inst_engineer_new_jobs` are not built.
- **R-9 Q9 recommended answer.** No automatic service jobs; `inst_service_auto_jobs` is not built. **Make a service job** stays one tap.
- **R-10 Snags.** Site 1.3's snags do not exist: `snag_id`, origin `snag`, "Snags for us" on the Jobs home and `markSnagFixed` are left to Site 1.3; `inst_jobs.snag_id` stays NULL and `POST /api/inst/jobs` refuses `snag_id` with 400 "Snags arrive with the Site update.".
- **R-11 Import (controller ruling 2).** `.xlsx` is read with the built-in `node:zlib` zip/XML reader (spec §14.8) **and** CSV (comma, semicolon, tab; UTF-8 or Windows-1256 with confirmation) is accepted. All fixtures are made-up files written by the tests.
- **R-12 Tests.** The spec's QA files 22–31 become `tests/api/inst-*.test.mjs` (node:test, the 1.2 pattern), unit tests under `tests/unit/inst-*.test.mjs`, browser checks under `tests/browser/inst-*.check.mjs`, and the rollback check `tests/tools/compat-1-2.mjs`. `DENTFLOW_QA=1` is the QA switch (spec §11.3 change 5).
- **R-13 Demo.** The Installation demo rows are seeded only with `--demo --inst-demo` (guard `inst_demo_v1`), so plain `--demo` and every 1.2 test stay exactly as today.
- **R-14 Two-step.** 1.5's fresh-code step-up does not exist; the risky routes are listed in `INST_STEP_UP` (void device or clinic, merge, undo import, delete photo, `inst_close_unsigned_by`) for 1.5 to wire. No fresh-code check in 1.6.
- **R-15 IndexedDB.** Spec says version 2 (an upgrade of 1.3's version 1). 1.6 creates `dentflow-offline` **version 1** with `photoPath`, `clinic_id` and `scope` already in the item shape; Site 1.3 uses it as is.

## File Structure

Server (one file, two new marked sections)
- `server.js`
  - small surgical edits: `PATCH /api/levels/:id` (calls `afterProgress`), `PATCH /api/projects/:id` (calls `afterProjectStart`), `POST /api/projects` (calls `instOnProjectCreated`), `POST /api/requests` (body moved into `sendRequest`), `fileAccess`, `DELETE /api/files/:id`, the A7 checks, the workspace and `/api/papers` paper queries, `deptUsage`, `deptChanges`/`saveDept`, `OPEN_TYPES`, `SEEN_TYPES`, `openableIds`, `EMAIL_CATS`, `queueEmail` and `GET /api/settings` email defaults, `GET /api/me` (`features`, `offline_app`), `GET /api/overview` (tile), the demo block (`--inst-demo` call), the start-up log line.
  - `// ===== SITE 1.3 SUBSET =====` (after the levels routes): templates, preview, stages PUT, hooks, `QA`, scheduler, `idem()`, photo store core, `/sw.js`, `/api/site/pack` shell.
  - `// ===== INSTALLATION =====` (after the finance section, before `// ---- server`): tables, settings, helpers, register, jobs, plans, visits, sign-off, site visits, morning job, reminders, import, board, print, pack branch, demo seed.

Browser
- `public/js/stages.js` — "Set up stages" form (Site 1.3 moves the rest of the Levels code here later).
- `public/js/sign-pad.js` — `drawSignature(name, stamp, colors)`; used by `projects.js` and the sign-off.
- `public/js/installation.js` — Jobs home, job page, plan form, approval card, booking, New service call, Service calls tab, board, Overview tile renderer.
- `public/js/inst-visit.js` — visit report and the hand-over (sign-off) screen.
- `public/js/inst-summary.js` — the sign-off summary builder, mirrored in `server.js` between `// INST-SUMMARY-START` / `// INST-SUMMARY-END`.
- `public/js/inst-register.js` — clinics, devices, warranties, Warranties & service, project summary, print view, Setup → Installation tab, Devices drawer tab.
- `public/js/inst-import.js` — the import screens.
- `public/js/offline.js`, `public/js/photo.js` — outbox, pack cache, status chip, photo shrinking (Site's names).
- `public/css/installation.css` — all Installation styles including `@media print`.
- `public/js/main.js` imports the new modules after `core.js`; `public/index.html` links `installation.css`.

Tests
- `tests/helpers/inst.mjs` (new, grows per task), `tests/helpers/xlsx-writer.mjs` (Task 15), `tests/helpers/client.mjs` (demo keys `ieng1`, `ieng2`), `tests/helpers/demo-server.mjs` (`DENTFLOW_QA` scrubbed).
- `tests/api/site-stages.test.mjs`, `scheduler.test.mjs`, `inst-setup.test.mjs`, `inst-tools.test.mjs`, `inst-demo.test.mjs`, `inst-register.test.mjs`, `inst-projects.test.mjs`, `inst-photos.test.mjs`, `inst-jobs.test.mjs`, `inst-plans.test.mjs`, `inst-visits.test.mjs`, `inst-signoff.test.mjs`, `inst-site-visits.test.mjs`, `inst-reminders.test.mjs`, `inst-import.test.mjs`, `inst-board.test.mjs`, `inst-pack.test.mjs`, `inst-permissions.test.mjs`.
- `tests/unit/sign-pad.test.mjs`, `inst-schedule.test.mjs`, `inst-summary.test.mjs`, `inst-csv.test.mjs`, `inst-xlsx.test.mjs`, `inst-section.test.mjs`.
- `tests/browser/stages-setup.check.mjs`, `inst-register.check.mjs`, `inst-jobs.check.mjs`, `inst-visit.check.mjs`, `inst-board.check.mjs`, `inst-offline.check.mjs`, `inst-setup.check.mjs`, `inst-screens.check.mjs`.
- `tests/tools/compat-1-2.mjs`.

---

### Task 1: Site 1.3 subset — stage templates, set-up from a template, and the progress and project-start hooks

**Spec:** R-1, R-2; Site spec §5.2, §5.3, §17.2 (templates, `template_item_id`, `completed_at`), §17.3 steps 4 and 7, §17.5 (stages routes); Installation spec §11.3 change 1.

**Files:**
- Modify: `server.js` (schema `addCol` lines near 445–487; `PATCH /api/levels/:id` 1218–1254; `PATCH /api/projects/:id` 1076–1088; new section `// ===== SITE 1.3 SUBSET =====` after line 1267)
- Modify: `tests/helpers/demo-server.mjs` (`SCRUB` gains `'DENTFLOW_QA'`)
- Create: `public/js/stages.js`; Modify: `public/js/projects.js` (Levels tab: "Set up stages"), `public/js/main.js`
- Test: `tests/api/site-stages.test.mjs`, `tests/browser/stages-setup.check.mjs`

**Interfaces:**
- Consumes: 1.2 `levels`, `mktOnLevelAdded(lvl, p, user, silent)`, `mktOnProgress(l, p, prev, next, user)`, `notify`, `log`, `optDate`, `localDay`.
- Produces:
  - `const QA = process.env.DENTFLOW_QA === '1'` (test-only routes exist only when true).
  - `workDays(): number[]` (JS day numbers from `getSet('site_work_days', '6,0,1,2,3,4')`), `isWorkDay(day: string): boolean`, `addWorkDays(day: string, n: number): string` (the n-th working day after `day`; `n=0` → `day` itself if a working day, else the next one).
  - `stagePreview(templateId: number, startDay: string): Array<{name, start_date, end_date, template_item_id, days}>`.
  - `PROGRESS_HOOKS: Array<(l, p, prev, next, user) => (void | (() => void))>`, `START_HOOKS: Array<(p, user, how: 'phase'|'progress') => (void | (() => void))>`; a returned function is an email sender run after the caller's write.
  - `runHook(name: string, fn: () => any): any` — runs `fn` inside `SAVEPOINT hook`; on error `ROLLBACK TO hook`, `console.error`, `log(null, 'hook_failed', {detail: name + ': ' + message})`, returns `undefined`. Works inside or outside a `tx()`.
  - `afterProgress(l, p, prev: number, next: number, user): void` — sets/clears `completed_at`, calls `mktOnProgress`, then every `PROGRESS_HOOKS` entry through `runHook`, then fires `afterProjectStart(p, user, 'progress')` when `prev === 0 && next > 0`.
  - `afterProjectStart(p, user, how): void` — every `START_HOOKS` entry through `runHook`. Hooks are responsible for once-only behaviour.
  - `projectStarted(pid: number): boolean` — `phase <> 'brief'` or any level with `progress > 0`.
  - Routes `GET /api/stage-templates?department=ID`, `POST /api/projects/:id/stages/preview`, `PUT /api/projects/:id/stages`; QA-only `GET/POST /api/test/hook-log`.

- [ ] **Step 1: Write the failing tests** in `tests/api/site-stages.test.mjs` (server: `startDemo({ env: { DENTFLOW_QA: '1' } })`; `SITE = 2`).

```js
test('two templates are seeded once for Site Engineers, with the stages and days of the Site spec', async () => {
  const r = await slead.req('GET', `/api/stage-templates?department=${SITE}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.templates.map((t) => t.name), ['Standard clinic fit-out', 'Short job (4 stages)']);
  assert.deepEqual(r.json.templates[0].items.map((i) => [i.name, i.days]), [
    ['Survey and handover of the space', 3], ['Demolition and clearing', 5], ['MEP rough-in (electrical, plumbing, HVAC, medical gas)', 10],
    ['Partitions and gypsum ceilings', 8], ['Flooring and wall finishes', 8], ['Painting', 5], ['Doors, joinery and fixtures', 5],
    ['Final MEP and device points', 5], ['Cleaning and handover preparation', 2]]);
  assert.deepEqual(r.json.templates[1].items.map((i) => [i.name, i.days]), [['Survey', 2], ['Demolition', 4], ['MEP rough-in', 7], ['Finishing', 7]]);
  await restart(); // same DATA_DIR, second start
  assert.equal(sql((d) => d.prepare('SELECT COUNT(*) n FROM stage_templates').get().n), 2);
});
test('a department without access gets 403 on its templates', async () => {
  assert.equal((await dmem.req('GET', `/api/stage-templates?department=${SITE}`)).status, 403);
});
test('preview skips Fridays and saves nothing', async () => {
  const before = sql((d) => d.prepare('SELECT COUNT(*) n FROM levels').get().n);
  const r = await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-15' });
  assert.deepEqual(r.json.stages.map((s) => [s.name, s.start_date, s.end_date]), [
    ['Survey', '2026-10-15', '2026-10-17'], ['Demolition', '2026-10-18', '2026-10-21'],
    ['MEP rough-in', '2026-10-22', '2026-10-29'], ['Finishing', '2026-10-31', '2026-11-07']]);
  assert.equal(sql((d) => d.prepare('SELECT COUNT(*) n FROM levels').get().n), before);
});
test('PUT stages sets up a project from the template: template_item_id kept, one note to the department, one to Marketing', async () => {
  const pv = (await admin.req('POST', `/api/projects/${pid}/stages/preview`, { template_id: shortId, start_date: '2026-10-15' })).json.stages;
  const r = await admin.req('PUT', `/api/projects/${pid}/stages`, { stages: pv });
  assert.equal(r.status, 200);
  const lv = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  assert.equal(lv.length, 4); assert.ok(lv.every((l) => l.template_item_id > 0));
  assert.equal(notes(smemId, `Stages set up on ${pname}: 4 stages`).length, 1);
  assert.equal(notes(mktId, `Photo requests for 4 new stages on ${pname}`).length, 1);
});
test('PUT stages: renames and dates update in place (ids kept), an omitted stage is removed', async () => {
  const lv = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  const next = lv.slice(0, 3).map((l, i) => ({ id: l.id, name: i === 0 ? 'Survey and handover' : l.name, start_date: l.start_date, end_date: l.end_date }));
  assert.equal((await ceo.req('PUT', `/api/projects/${pid}/stages`, { stages: next })).status, 200);
  const after = (await admin.req('GET', `/api/projects/${pid}`)).json.levels;
  assert.deepEqual(after.map((l) => l.id), lv.slice(0, 3).map((l) => l.id)); assert.equal(after[0].name, 'Survey and handover');
  assert.equal((await admin.req('PUT', `/api/projects/${pid}/stages`, { stages: [{ name: 'X', start_date: '2026-10-20', end_date: '2026-10-19' }] })).json.error, 'The end date is before the start date.');
});
test('PUT stages is for the coordinator and CEO in 1.6', async () => {
  const r = await slead.req('PUT', `/api/projects/${pid}/stages`, { stages: [] });
  assert.equal(r.status, 403); assert.equal(r.json.error, 'Only the coordinator or CEO add levels and set timelines.');
});
test('completed_at follows 100%: set on reaching it, cleared below, backfilled on every start', async () => {
  await smem.req('PATCH', `/api/levels/${lid}`, { progress: 100 }); assert.ok(level(lid).completed_at);
  await smem.req('PATCH', `/api/levels/${lid}`, { progress: 90 }); assert.equal(level(lid).completed_at, null);
  sql((d) => d.prepare('UPDATE levels SET progress=100, completed_at=NULL, updated_at=? WHERE id=?').run('2026-10-01T09:00:00.000Z', lid));
  await restart(); assert.equal(level(lid).completed_at, '2026-10-01T09:00:00.000Z');
});
test('the hooks: start once per crossing from progress and from the phase; a failing hook never fails the save', async () => {
  await admin.req('POST', '/api/test/hook-log', { clear: true });
  await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 40 });
  await slead.req('PATCH', `/api/projects/${p2}`, { phase: 'in_progress' });
  const log1 = (await admin.req('GET', '/api/test/hook-log')).json.calls;
  assert.deepEqual(log1.map((c) => [c.hook, c.how ?? null, c.prev ?? null, c.next ?? null]),
    [['progress', null, 0, 40], ['start', 'progress', null, null], ['start', 'phase', null, null]]);
  await admin.req('POST', '/api/test/hook-log', { fail: true });
  const r = await smem.req('PATCH', `/api/levels/${firstLevel}`, { progress: 60 });
  assert.equal(r.status, 200); assert.equal(level(firstLevel).progress, 60);
  assert.ok(sql((d) => d.prepare(`SELECT 1 FROM activity WHERE action='hook_failed'`).get()));
});
test('the test hook log is QA-only', async () => { /* a second server without DENTFLOW_QA: GET /api/test/hook-log → 404 "Unknown endpoint." */ });
```

`restart()`, `sql()`, `level()`, `notes(uid, title)` are local helpers in the file (stop and `startDemo({ dataDir })` on the same folder; `withDb`; read one level; notifications of a user with that exact title).

- [ ] **Step 2: Run** `node --test tests/api/site-stages.test.mjs`. Expected: FAIL — 404 "Unknown endpoint." on `/api/stage-templates`.

- [ ] **Step 3: Implement in `server.js`.**
  - Tables and columns exactly as Site §17.2 (`stage_templates`, `stage_template_items`; `addCol('levels','template_item_id','INTEGER REFERENCES stage_template_items(id) ON DELETE SET NULL')`, `addCol('levels','completed_at','TEXT')`). Every-start backfill `UPDATE levels SET completed_at=updated_at WHERE progress>=100 AND completed_at IS NULL`.
  - Seed once (flag `stage_templates_v1`, only while `stage_templates` is empty) the two templates of the test, for `departments.key='site'`, `created_by` NULL.
  - `GET /api/stage-templates?department=ID`: `assertDept`; active templates with items ordered by `sort`.
  - `POST /api/projects/:id/stages/preview`: oversight only (403 "Only the coordinator or CEO add levels and set timelines."); `liveProject`; `start_date` via `optDate`; stage *k* starts on `addWorkDays(prevEnd, 1)` (the first on `addWorkDays(start, 0)`) and ends on `addWorkDays(start_k, days − 1)`.
  - `PUT /api/projects/:id/stages`: oversight only, `liveProject`, `{stages:[{id?, name 1–120, start_date, end_date, template_item_id?}]}` 1–40 items; in one `tx()`: insert new (sort = position), update changed name/dates/sort in place (ids kept), delete omitted levels (as `DELETE /api/levels/:id` does: shots cascade). Then `log(user,'stages_set_up')`, `notify(deptUserIds(p.department_id), 'level', \`Stages set up on ${p.name}: ${n} stages\`, …, \`#/project/${p.id}/levels\`, user.id)` when at least one stage was inserted, `mktOnLevelAdded(…, silent=true)` per new stage and one `notify(mktIds(), 'shots', \`Photo requests for ${n} new stages on ${p.name}\`, …)` when `inFeed` and not lab.
  - `PATCH /api/levels/:id`: replace the direct `mktOnProgress(...)` call with `afterProgress(l, p, l.progress, prog, ctx.user)`.
  - `PATCH /api/projects/:id`: after a phase change into `'in_progress'`, call `afterProjectStart(project(p.id), ctx.user, 'phase')`.
  - QA hook log: when `QA`, push a recording hook onto both arrays that appends `{hook, how?, prev?, next?, project_id}` to an in-memory list and throws when `fail` is set; `GET /api/test/hook-log` returns `{calls}`, `POST` takes `{clear?, fail?, fail_hook?}` (oversight only). `fail_hook: '<name>'` makes `runHook` throw for that hook name before running it (QA only; Task 13 uses `fail_hook: 'instOnProgress'`), `fail_hook: ''` clears it.

- [ ] **Step 4: Implement the "Set up stages" form** (`public/js/stages.js`, imported by `main.js`): on the Levels tab of a live project with no levels, oversight sees the gold **Set up stages** (the tab's one main button); the modal picks a template (`GET /api/stage-templates?department=`) and a start date, shows the preview table (name, start, end; editable names and dates), and **Save stages** sends `PUT …/stages`. Registered as `FORM.stagesSetup` and `ACT.stagesPreview`; no inline handlers, no `style=""`.

- [ ] **Step 5: Browser check** `tests/browser/stages-setup.check.mjs`: test `set up stages from a template at 390 px` — sign in as the coordinator, open a new Site project's Levels tab, choose "Short job (4 stages)" and 2026-10-15, Save; the tab lists 4 levels; no sideways scroll at 390 and 1440 (`noHorizontalScroll`); zero console errors.

- [ ] **Step 6: Run** the new API and browser files, then the 1.2 suite. Expected: PASS; in particular `tests/api/mkt-access.test.mjs`, `tests/api/phase-delivered.test.mjs` and `tests/qa` stay green (Marketing's progress alerts unchanged).

- [ ] **Step 7: Commit**

```bash
git add server.js public/js/stages.js public/js/projects.js public/js/main.js tests/helpers/demo-server.mjs tests/api/site-stages.test.mjs tests/browser/stages-setup.check.mjs
git commit -m "feat(site-subset): stage templates, set-up from a template, progress and project-start hooks"
```

---

### Task 2: Scheduler, the test job route, and the shared signature drawing

**Spec:** §11.3 (60 s scheduler with catch-up, test-only job route, change 5 `DENTFLOW_QA`, change 10 signature module); Site §17.8; C1.

**Files:**
- Modify: `server.js` (SITE 1.3 SUBSET section; start-up log in `server.listen`)
- Create: `public/js/sign-pad.js`; Modify: `public/js/projects.js` (`signaturePng` → `drawSignature`)
- Test: `tests/api/scheduler.test.mjs`, `tests/unit/sign-pad.test.mjs`

**Interfaces:**
- Consumes: `QA` (Task 1), `getSet`, `putSet`, `localDay`.
- Produces:
  - `registerJob(name: string, spec: {at: () => string /* 'HH:MM' */, days?: 'all'|'work', run: (now: Date) => void}): void`; `SCHED_JOBS` (object by name).
  - `schedulerTick(now: Date = new Date()): string[]` — runs each job whose `at` has passed today, whose `site_job_<name>_last` is before `localDay(now)` and (for `days:'work'`) on a working day; writes `site_job_<name>_last = localDay(now)` before running; each job in its own try/catch; returns the names it ran. On start-up one tick runs (catch-up for today only).
  - `CLEANUPS: Array<(now: Date) => void>` run by the registered job `cleanup` at `'03:30'`, `days:'all'`.
  - Interval: `setInterval(schedulerTick, 60000).unref()` only when `!QA`. Start-up log line exactly `  Scheduler: on (every 60 s)` or `  Scheduler: off (QA mode)`, followed by `  Scheduler jobs: <names in registration order, comma-separated>` printed in the `server.listen` callback (after every section has registered its jobs).
  - QA-only `POST /api/test/site-jobs` (oversight): `{job, now}` runs `SCHED_JOBS[job].run(new Date(now))` and answers `{ok:true, job}`; `{tick: now}` runs `schedulerTick(new Date(now))` and answers `{ran:[…]}`; an unknown job → 400 "Unknown job.". Later tasks register jobs `inst_morning`, and Task 14 adds `{job:'inst_remind'}` to the same route.
  - `public/js/sign-pad.js`: `export const SIG_W = 600, SIG_H = 200, SIG_MAX = 200000;` and `export async function drawSignature(name: string, stamp: string, { ink: string, muted: string }): Promise<string>` (the 1.2 `signaturePng` drawing moved verbatim: font loading, size step-down, rtl rule, line, stamp, 2× then 1×).

- [ ] **Step 1: Write the failing tests.**

```js
// tests/api/scheduler.test.mjs
test('QA mode: the scheduler is off and the test route runs one job', async () => {
  const d = await startDemo({ env: { DENTFLOW_QA: '1' } }); const admin = await as(d, 'admin');
  assert.ok(d.logs.includes('  Scheduler: off (QA mode)'));
  const r = await admin.req('POST', '/api/test/site-jobs', { job: 'cleanup', now: '2026-10-20T04:00:00' });
  assert.deepEqual([r.status, r.json], [200, { ok: true, job: 'cleanup' }]);
  const bad = await admin.req('POST', '/api/test/site-jobs', { job: 'nope', now: '2026-10-20T04:00:00' });
  assert.deepEqual([bad.status, bad.json.error], [400, 'Unknown job.']);
  assert.equal((await (await as(d, 'smem')).req('POST', '/api/test/site-jobs', { job: 'cleanup' })).status, 403);
});
test('a test copy without QA: the scheduler runs and the test route answers 404', async () => {
  const d = await startDemo(); // DENTFLOW_TEST=1 only
  assert.ok(d.logs.includes('  Scheduler: on (every 60 s)'));
  assert.equal((await (await as(d, 'admin')).req('POST', '/api/test/site-jobs', { job: 'cleanup' })).status, 404);
});
test('a job runs once per day, after its time, and catches up once for today', async () => {
  const t = async (iso) => (await admin.req('POST', '/api/test/site-jobs', { tick: iso })).json.ran.filter((n) => n === 'cleanup'); // later tasks register more jobs
  assert.deepEqual(await t('2026-10-20T03:00:00'), []);
  assert.deepEqual(await t('2026-10-20T04:00:00'), ['cleanup']);
  assert.deepEqual(await t('2026-10-20T23:00:00'), []);
  assert.deepEqual(await t('2026-10-22T09:00:00'), ['cleanup']); // missed day 21: only today runs, once
});
// tests/unit/sign-pad.test.mjs
test('sign-pad.js is the one signature drawing: projects.js imports drawSignature and draws no canvas itself', () => {
  const pj = read('public/js/projects.js'), sp = read('public/js/sign-pad.js');
  assert.match(pj, /import \{[^}]*drawSignature[^}]*\} from '\.\/sign-pad\.js'/);
  assert.doesNotMatch(pj, /getContext\('2d'\)/);
  assert.match(sp, /export async function drawSignature\(name, stamp, \{ ink, muted \}\)/);
});
```

- [ ] **Step 2: Run** both files. Expected: FAIL (log line missing; 404 on the route; `sign-pad.js` missing).
- [ ] **Step 3: Implement** the interfaces above. `projects.js` keeps `signaturePng(box, name)` as a thin wrapper that reads the colours from the box and calls `drawSignature`.
- [ ] **Step 4: Run** both files, `node --test tests/api/typed-signature.test.mjs tests/unit/typed-signature.test.mjs`, `node --test --test-concurrency=1 tests/browser/typed-signature.check.mjs tests/browser/sign-once.check.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(site-subset): 60 s scheduler, QA test route, shared sign-pad.js"` (files: `server.js public/js/sign-pad.js public/js/projects.js tests/api/scheduler.test.mjs tests/unit/sign-pad.test.mjs`).

---

### Task 3: Installation tables, settings and the "Service & warranty" email category

**Spec:** §4.1, §4.3 (with R-6, R-7, R-8 deltas below), §4.5 categories, §4.6 (with R-2, R-7, R-8, R-9 deltas), §4.7 steps 1, 3, 4, 5, 6 (email), §11.3 1.2 change 7 and 8 (email part), §14.9 email.

**Files:**
- Modify: `server.js` (new `// ===== INSTALLATION =====` section; `deptUsage` line 512; `EMAIL_CATS` 1890; `queueEmail` default 1937; `GET /api/settings` default 2094)
- Modify: `public/js/setup.js` (Setup → Email: a **Service & warranty** checkbox; the save list keeps every type it does not show, including `site_digest` and `service`)
- Create: `tests/helpers/inst.mjs`; Modify: `tests/helpers/client.mjs` (`DEMO.ieng1 = 'tarek@dentflow.local'`, `DEMO.ieng2 = 'hossam@dentflow.local'`, `NAMES.ieng1 = 'Tarek (Installation)'`, `NAMES.ieng2 = 'Hossam (Installation)'`)
- Test: `tests/api/inst-setup.test.mjs`

**Interfaces:**
- Consumes: `getSet`, `putSet`, `log`, `notify`, `oversightIds`, `coordinatorIds`.
- Produces:
  - The tables of spec §4.3 **with these deltas**: `inst_shared_files` not created (R-6); `inst_project_links` without `visit1_level_id` and with `started_at TEXT` added; `inst_clinics` gains `phone_key TEXT NOT NULL DEFAULT ''` and `phone2_key TEXT NOT NULL DEFAULT ''` (indexed); `inst_jobs` keeps every column (`snag_id` stays NULL, R-10). `idem_keys` arrives in Task 6.
  - `INST_CATEGORIES` (the 22 rows of §4.5: key, label, `service_months`, `needs` comma codes, `counter_kind`, `xray`), seeded once (flag `inst_categories_v1`). `SITE_NEEDS` (12 codes), `INST_ROOMS`.
  - `INST_SETTINGS`: `{ [key]: { def: string, check: (v) => string /* normalised or throws HttpError 400 */, label: string, ceoOnly?: true } }` for exactly these keys and defaults: `inst_visit_stages` (`''`), `inst_visit_departments` (the `site` department id), `inst_visit_needs_approval` (`'1'`), `inst_coming_up_pct` (`'80'`, 50–99), `inst_visit1_by_days` (`'3'`, 1–10), `inst_warranty_alert_days` (`'30'`, 7–120), `inst_warranty_final_days` (`'7'`, 0–30), `inst_mkroots_warranty_months` (`'0'`, 0–60), `inst_service_lead_days` (`'14'`, 0–60), `inst_close_unsigned_by` (`'oversight'` | `'ceo'`, ceoOnly), `inst_stopped_reminder_hours` (`'2'`, 1–12), `inst_morning_time` (`'07:00'`), `inst_quiet_from` (`'20:00'`), `inst_quiet_to` (`'08:00'`), `inst_photo_min_before` (`'1'`, 1–3), `inst_photo_min_after` (`'1'`, 1–3), `inst_order_department` (the `reception` department id; must be an active department with the `requests` tool), `site_offline_app` (`'1'`, 0/1; Site's key, R-1).
  - `inst_visit_stages` JSON (≤ 8000 chars): `{"1":{"on":true,"label":"…","mode":"check"|"install"},"2":{"on":true,"label":"…","mode":"check"|"install","items":[{"id":12,"name":"MEP rough-in"}],"names":["…"],"none":[3]}}`; labels 0–80; item ids live `stage_template_items` of templates of the visit departments (each item stores its name); up to 10 extra names of 1–120 characters; `none` = template ids ticked **No visit 2 for this template**. Saving it also writes `inst_visit_stages_set_at = now()`.
  - `instSetting(key): string` (stored or default). `GET /api/inst/settings` (oversight): every key, plus `stages_set_at`, `email_off: boolean`, `tools_off: boolean` (Task 4 fills the latter). `PUT /api/inst/settings` (oversight; ceoOnly keys CEO only): validate every sent key first, save all or nothing, one `log(user,'inst_settings', {detail: 'key: old → new'})` per changed key, and one normal notification per changed key to the **other** oversight people: `${user.name} changed Setup → Installation: ${label} ${old} → ${new}`, link `#/setup?tab=installation`, type `inst_settings`.
  - Every start: write `inst_first_start` if missing; fill `inst_warranties.end_date` where NULL and `start_date` and `months` are known; fill `inst_devices.next_service_date` where NULL and `service_months` and a last service, handover or install date are known (functions from Task 6's schedule block are hoisted: Task 3 adds the block's first two functions, `addMonths` and `warrantyEnd`).
  - Email: once (flag `inst_email_v1`) append `service` to a stored `email_types` that lacks it; the default when nothing is stored becomes `requests,problems,submissions,service` in `queueEmail` and `GET /api/settings`. `EMAIL_CATS` gains `inst_job: 'requests'`, `inst_visit: 'requests'`, `inst_warranty: 'service'`, `inst_service: 'service'`, `inst_import: 'updates'`, `inst_device: 'updates'`, `inst_settings: 'updates'`. `instEmailOff(): boolean` = flag set and stored `email_types` lacks `service`. `POST /api/inst/restore-email` (oversight) appends it and logs.
  - `deptUsage` adds `+ (SELECT COUNT(*) FROM inst_jobs WHERE from_department_id=?)`.
  - `tests/helpers/inst.mjs`: `startInst(o = {}) → startDemo({ args: ['--demo', '--inst-demo'], ...o, env: { DENTFLOW_QA: '1', ...(o.env || {}) } })`; `crew(demo) → {admin, ceo, mona, t1, t2, rec, slead, smem, acc, mkt, sales}` (`t1`, `t2` only once Task 5 seeds them; until then `null`); `idsOf(crew) → {name: userId}`; `sql(demo, fn)`; `turnOnInst(admin, { intake = [] } = {})` (PATCH the Installation department's modules + `inst_jobs`,`inst_register`, and `inst_intake` on the listed department keys); `runJob(c, job, now)`; `SIG` (the 600×200 PNG constant moved from `tests/tools/compat-1-1.mjs`, which then imports it); `notes(demo, userId, title)` (rows with that exact title); `row(demo, table, id)` (one row). Every test file defines its one-line readers from `row` (`dev`, `war`, `clinic`, `job`, `plan`, `line`, `visit`, `sign`, `alert`, `ph`) and its own fixture builders (`progress`, `siteProject`, `startedProject`, `mep`, `first`, `stageNamed`, `jobsOf`, `backdateStatus`, …) at the top of the file; a builder used by two files moves into `tests/helpers/inst.mjs`.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-setup.test.mjs`, `startInst()`).

```js
test('the Installation tables exist and a second start changes nothing', async () => {
  const names = sql(d, (x) => x.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'inst_%' ORDER BY name`).all().map((r) => r.name));
  assert.deepEqual(names, ['inst_alert_items','inst_alerts','inst_categories','inst_clinic_events','inst_clinics','inst_device_events','inst_devices',
    'inst_import_layouts','inst_import_rows','inst_imports','inst_job_devices','inst_job_events','inst_job_lines','inst_job_msgs','inst_jobs','inst_links',
    'inst_photos','inst_plans','inst_project_links','inst_signoffs','inst_visit_asks','inst_visit_checks','inst_visit_devices','inst_visit_parts',
    'inst_visit_people','inst_visits','inst_warranties']);
  const schema = () => sql(d, (x) => x.prepare(`SELECT group_concat(sql, ';') s FROM sqlite_master`).get().s);
  const a = schema(); await restart(); assert.equal(schema(), a);
});
test('22 device categories are seeded once with their intervals', async () => {
  const c = sql(d, (x) => x.prepare('SELECT key, service_months FROM inst_categories ORDER BY sort').all());
  assert.equal(c.length, 22);
  assert.deepEqual(Object.fromEntries(c.map((r) => [r.key, r.service_months])).chair_unit, 6);
  assert.equal(c.find((r) => r.key === 'autoclave').service_months, 12);
  assert.equal(c.find((r) => r.key === 'handpiece').service_months, null);
});
test('settings: the defaults', async () => {
  const s = (await admin.req('GET', '/api/inst/settings')).json;
  assert.deepEqual(pick(s, ['inst_visit_stages','inst_visit_needs_approval','inst_coming_up_pct','inst_visit1_by_days','inst_warranty_alert_days',
    'inst_warranty_final_days','inst_mkroots_warranty_months','inst_service_lead_days','inst_close_unsigned_by','inst_stopped_reminder_hours',
    'inst_morning_time','inst_quiet_from','inst_quiet_to','inst_photo_min_before','inst_photo_min_after','site_offline_app']),
    { inst_visit_stages: '', inst_visit_needs_approval: '1', inst_coming_up_pct: '80', inst_visit1_by_days: '3', inst_warranty_alert_days: '30',
      inst_warranty_final_days: '7', inst_mkroots_warranty_months: '0', inst_service_lead_days: '14', inst_close_unsigned_by: 'oversight',
      inst_stopped_reminder_hours: '2', inst_morning_time: '07:00', inst_quiet_from: '20:00', inst_quiet_to: '08:00', inst_photo_min_before: '1',
      inst_photo_min_after: '1', site_offline_app: '1' });
  assert.equal(s.inst_visit_departments, String(SITE)); assert.equal(s.inst_order_department, String(RECEPTION));
});
test('settings: every key is checked; one bad value saves nothing', async () => {
  const r = await admin.req('PUT', '/api/inst/settings', { inst_service_lead_days: '20', inst_warranty_alert_days: '6' });
  assert.deepEqual([r.status, r.json.error], [400, 'Warranty alert days must be a whole number from 7 to 120.']);
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.inst_service_lead_days, '14');
});
test('PATCH /api/settings cannot touch inst_* keys', async () => {
  await admin.req('PATCH', '/api/settings', { inst_warranty_alert_days: '45' });
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.inst_warranty_alert_days, '30');
});
test('a coordinator change tells the CEO with old → new; who may close without sign-off is the CEO's alone', async () => {
  await admin.req('PUT', '/api/inst/settings', { inst_warranty_alert_days: '45' });
  assert.equal(notes(d, ids.ceo, 'Coordinator changed Setup → Installation: warranty alert days 30 → 45').length, 1);
  assert.equal(notes(d, ids.admin, 'Coordinator changed Setup → Installation: warranty alert days 30 → 45').length, 0);
  const r = await admin.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' });
  assert.deepEqual([r.status, r.json.error], [403, 'Only the CEO can change who may close a job without sign-off.']);
  assert.equal((await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' })).status, 200);
});
test('visit stages: unknown template item → 400, saving writes stages_set_at', async () => {
  const bad = await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: JSON.stringify({ 2: { on: true, label: 'x', mode: 'check', items: [{ id: 99999, name: 'X' }], names: [], none: [] } }) });
  assert.deepEqual([bad.status, bad.json.error], [400, 'Choose stages from the active stage templates.']);
  const ok = await admin.req('PUT', '/api/inst/settings', { inst_visit_stages: JSON.stringify(VISITS_DEFAULT) });
  assert.equal(ok.status, 200); assert.ok((await admin.req('GET', '/api/inst/settings')).json.stages_set_at);
});
test('the email category: service appended once, the default includes it, a 1.2-style save that drops it is offered back', async () => {
  sql(d, (x) => x.prepare(`DELETE FROM settings WHERE key IN ('inst_email_v1')`).run());
  sql(d, (x) => x.prepare(`INSERT OR REPLACE INTO settings (key,value) VALUES ('email_types','requests,problems')`).run());
  await restart(); assert.equal(setting('email_types'), 'requests,problems,service');
  await admin.req('PATCH', '/api/settings', { email_types: 'requests,problems' });
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.email_off, true);
  await admin.req('POST', '/api/inst/restore-email'); assert.equal(setting('email_types'), 'requests,problems,service');
});
test('deptUsage counts Installation calls: such a department is hidden, never deleted', async () => { /* insert a dept + an inst_jobs row from it with withDb; DELETE /api/departments/:id → {hidden:true} */ });
```

- [ ] **Step 2: Run** `node --test tests/api/inst-setup.test.mjs`. Expected: FAIL (no tables; 404 on `/api/inst/settings`).
- [ ] **Step 3: Implement** the Produces list. Messages: each numeric key `"<Label> must be a whole number from <min> to <max>."` with labels `Visit by days`, `Coming up %`, `Warranty alert days`, `Final reminder days`, `MK Roots warranty months`, `Service reminder days`, `Clinic stopped reminder hours`, `Minimum before photos`, `Minimum after photos`; times `"<Label> must be a time like 07:00."`; `inst_order_department` "Choose a department that has Requests.". Notification `label` values in sentence case (`warranty alert days`).
- [ ] **Step 4: Setup → Email checkbox** in `setup.js` (label "Service & warranty", help "Warranty and service-due emails"); the save sends the union of shown boxes and any stored type it does not show.
- [ ] **Step 5: Run** the file and the 1.2 suite (`tests/api/notify-catalogue.test.mjs` and `tests/browser/setup.check.mjs` included). Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): tables, settings API, Service & warranty email category"`.

---

### Task 4: Tools, permission helpers, landing, the Installation renderer skeleton and the alert registries

**Spec:** §3.2, §3.6, §14.3 (tools, helpers), §14.5 (renderer), §14.9 (entity types, Seen by, links), §4.7 step 6 (tools catch), R-5, R-8.

**Files:**
- Modify: `server.js` (`ALL_MODULES` 501; `deptChanges`/`saveDept` 1771–1779; `OPEN_TYPES` 1554 and its 400 message; `SEEN_TYPES` 1580 and `openableIds`; INSTALLATION section)
- Modify: `public/js/core.js` (`MODULE_INFO`, `TAB_ORDER`), `public/js/dept.js` (`viewDept` hands `inst_*` tabs to `UI.instTab`), `public/js/notifications.js` (opened-item handling and Arabic-free text for the new entity types), `public/js/main.js`, `public/index.html` (stylesheet link)
- Create: `public/js/installation.js`, `public/js/inst-register.js`, `public/css/installation.css`
- Test: `tests/api/inst-tools.test.mjs`, `tests/browser/inst-screens.check.mjs` (first two tests; later tasks add more)

**Interfaces:**
- Consumes: Task 3 tables and settings; 1.2 `deptMods`, `isOversight`, `canAccessDept`, `requireModule`'s message, `notify`, `recordView`, `withSeen`.
- Produces:
  - `ALL_MODULES` gains `'inst_jobs','inst_register','inst_intake'`. Client `MODULE_INFO`: `inst_jobs: ['Jobs', 'Service, repair, installation, warranty-check and site-visit jobs: checks, plans for approval, visits and the doctor\'s sign-off']`, `inst_register: ['Clinics & devices', 'Clinics, devices, warranties, service due, histories, papers and the import of old devices']`, `inst_intake: ['Service calls', 'Pass a doctor\'s call to Installation and follow the calls your department sent']`. `TAB_ORDER = ['inst_jobs','inst_register','projects','accounting','marketing','shots','log','inst_intake','requests','problems','papers','team']` (`LANDING_ORDER` stays derived).
  - `deptChanges` refuses 400 "Jobs and Clinics & devices can be on in one department only." when the save would leave `inst_jobs` or `inst_register` on a department other than the one already holding it (or on two in one batch). `saveDept` writes `inst_tools_on_at` (once) and `inst_tools_home` (the department key) when `inst_jobs` is on after the save, and `inst_intake_depts` (comma keys) on every save.
  - Helpers (exact rules of §14.3): `instHomeId(): number|null`, `instOn(): boolean`, `instPeople(): number[]` (active users of `instHomeId()`, any role, filtered by `canSignInIds`), `hasTool(u, tool)`, `instTool(u, tool)` (403 "This tool is not switched on for your department."), `isEngineer(u, tool)`, `isRec(u, j?)`, `canSeeJobFull(u, j)`, `canSeeCall(u, j)`, `canDecidePlan(u, plan)`, `canBook(u)`, `canWorkVisit(u, v)`, `canSendLateReport(u, v): 'not_booked'|'left_installation'|null`, `canSeeInstProject(u, p)` (R-6: live, not lab, in `inst_visit_departments`, with a link row; or referenced by a validated `project_id`), `canSeeTag(u, p)`.
  - `OPEN_TYPES` gains `inst_job, inst_plan, inst_book, inst_visit, inst_device, inst_line, inst_alert`; its 400 message becomes "Name the item that was opened.". `SEEN_TYPES` gains `inst_job`; `openableIds` branch: oversight; `instHomeId()` with `inst_jobs`; and for a job with `from_department_id`, that department while it holds `inst_intake`. `instJobSeen(j) = { author: j.created_by, depts: [j.from_department_id, instHomeId()] }`.
  - Tools catch (every start and `GET /api/inst/settings.tools_off`): `instToolsOff()` = `inst_tools_on_at` set and no active department holds `inst_jobs`. Then, once (flag `inst_tools_off_told` cleared when tools are on again), a normal notification to `coordinatorIds()`: "Installation tools are switched off for every department — switch them back on?", link `#/setup?tab=departments`. `POST /api/inst/restore-tools` (oversight) appends `inst_jobs,inst_register` to the department with key `inst_tools_home` and `inst_intake` to each `inst_intake_depts` key; `POST /api/inst/tools-leave-off` clears `inst_tools_on_at`.
  - `GET /api/inst/home` (Eng with `inst_jobs`): `{ sections: {} }` skeleton (Task 9 fills).
  - `GET /api/me` gains `features: instOn() ? ['inst'] : []` (read by the client and, in Task 17, by the offline re-queue). Client `UI.instTab(dep, tab)` in `installation.js` renders the `inst_jobs` and `inst_intake` tabs and `inst-register.js` the `inst_register` tab **without** calling `/api/departments/<id>/workspace`; other tabs keep `viewDept`.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-tools.test.mjs`; one server on plain `startDemo({ env: { DENTFLOW_QA: '1' } })`).

```js
test('after the upgrade every Installation tool is off for every department', async () => {
  const deps = (await admin.req('GET', '/api/me')).json.all_departments;
  assert.ok(deps.every((x) => !x.modules.some((m) => m.startsWith('inst_'))));
  const r = await mona.req('GET', '/api/inst/home');
  assert.deepEqual([r.status, r.json.error], [403, 'This tool is not switched on for your department.']);
});
test('Jobs and Clinics & devices can be on in one department only', async () => {
  await turnOnInst(admin);
  const one = await admin.req('PATCH', `/api/departments/${SALES}`, { modules: ['projects', 'inst_jobs'] });
  assert.deepEqual([one.status, one.json.error], [400, 'Jobs and Clinics & devices can be on in one department only.']);
  const batch = await admin.req('PATCH', '/api/departments', { departments: [{ id: SALES, modules: ['projects', 'inst_register'] }] });
  assert.deepEqual([batch.status, batch.json.error], [400, 'Sales: Jobs and Clinics & devices can be on in one department only.']);
});
test('register routes need Clinics & devices: with only Jobs on, the clinic list is 403 and Jobs answers', async () => {
  await admin.req('PATCH', `/api/departments/${INST}`, { modules: [...BASE_INST_MODS, 'inst_jobs'] });
  assert.equal((await mona.req('GET', '/api/inst/clinics')).status, 403);
  assert.equal((await mona.req('GET', '/api/inst/home')).status, 200);
});
test('the tools-off catch: switched on once, dropped by a 1.2-style save, offered back and told to the coordinator once', async () => {
  await turnOnInst(admin, { intake: ['reception'] });
  sql(d, (x) => x.prepare(`UPDATE departments SET modules=replace(replace(replace(modules, ',inst_jobs',''), ',inst_register',''), ',inst_intake','')`).run());
  await restart(); await restart();
  assert.equal(notes(d, ids.admin, 'Installation tools are switched off for every department — switch them back on?').length, 1);
  assert.equal((await admin.req('GET', '/api/inst/settings')).json.tools_off, true);
  await admin.req('POST', '/api/inst/restore-tools');
  assert.ok(mods(INST).includes('inst_jobs') && mods(INST).includes('inst_register') && mods(RECEPTION).includes('inst_intake'));
});
test('opening an Installation item is accepted by the read route; Seen by accepts inst_job', async () => {
  assert.equal((await mona.req('POST', '/api/notifications/read', { entity_type: 'inst_plan', entity_id: 1 })).status, 200);
  assert.equal((await mona.req('POST', '/api/notifications/read', { entity_type: 'inst_nope', entity_id: 1 })).json.error, 'Name the item that was opened.');
  assert.equal((await mona.req('POST', '/api/seen', { entity_type: 'inst_job', entity_id: 999 })).status, 403);
});
```

`tests/browser/inst-screens.check.mjs`: `landing: Installation lands on Jobs once switched on; Reception's first tab is unchanged with Service calls on` (before switching: Installation lead lands on Projects, Reception on Calls & visits; after `turnOnInst(admin,{intake:['reception']})`: Mona lands on `#/dept/<inst>/inst_jobs`, Rania still on `#/dept/<rec>/log`); `the Jobs tab never calls the department workspace` (network log of the Jobs tab has no `/workspace` request).

- [ ] **Step 2: Run** both files. Expected: FAIL.
- [ ] **Step 3: Implement** the Produces list. All three keys and the client lists go in **one commit** (a Setup save keeps only keys present in both lists).
- [ ] **Step 4: Run** both files and the 1.2 suite (`tests/api/access-tools.test.mjs`, `departments-batch.test.mjs`, `tests/unit/module-rules.test.mjs`, `tests/qa/11-modules.mjs` must stay green; if `module-rules` pins the old `TAB_ORDER` literal, update that pin in the same commit with the new list). Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(installation): three tools (off by default), permission helpers, landing, renderer skeleton, alert registries"`.

---

### Task 5: Installation demo people and switches (`--inst-demo`)

**Spec:** §12.2 T3, §3.1 (Mona stays lead), R-5, R-13.

**Files:**
- Modify: `server.js` (`seedInstDemo()` at the end of the INSTALLATION section, called when `DEMO && process.argv.includes('--inst-demo') && !getSet('inst_demo_v1')`)
- Test: `tests/api/inst-demo.test.mjs`

**Interfaces:**
- Consumes: Task 4 tool wiring; the 1.2 demo block.
- Produces: `seedInstDemo(): void` — this task adds: users `Tarek (Installation)` `tarek@dentflow.local` and `Hossam (Installation)` `hossam@dentflow.local` (members of Installation, password `demo1234`); Mona stays lead; `inst_jobs,inst_register` on for Installation and `inst_intake` on for Admin & Reception (writes `inst_tools_on_at`, `inst_tools_home`, `inst_intake_depts`); projects `عيادة النيل — توسعة` (Site, doctor `د. منى عادل`, `job_type 'clinic'`, phase `brief`), `Lab case — Dr Salwa` (Site, `job_type 'lab'`), `Old fit-out — Dr Adel` (Site, archived); Nile Dental Center's "MEP rough-in" set to 90. Later tasks append their rows to this function, each under a comment `// Task N demo rows`.

- [ ] **Step 1: Write the failing tests.**

```js
test('plain --demo is unchanged: no Installation people, tools or rows', async () => {
  const d = await startDemo(); // no --inst-demo
  assert.equal(withDb(d.dataDir, (x) => x.prepare('SELECT COUNT(*) n FROM users').get().n), 11);
  assert.equal(withDb(d.dataDir, (x) => x.prepare(`SELECT COUNT(*) n FROM departments WHERE modules LIKE '%inst_%'`).get().n), 0);
  assert.equal(withDb(d.dataDir, (x) => x.prepare('SELECT COUNT(*) n FROM inst_clinics').get().n), 0);
});
test('--inst-demo: Tarek and Hossam in Installation, Mona still lead, Jobs and Clinics & devices on for Installation, Service calls on for Admin & Reception', async () => {
  const c = await crew(d);
  assert.equal((await c.t1.req('GET', '/api/me')).json.user.role, 'member');
  assert.equal((await c.mona.req('GET', '/api/me')).json.user.role, 'lead');
  assert.ok(mods(INST).includes('inst_jobs') && mods(INST).includes('inst_register') && mods(RECEPTION).includes('inst_intake'));
});
test('a second --inst-demo start adds nothing', async () => { /* restart; users count unchanged */ });
```

- [ ] **Step 2: Run.** Expected: FAIL (`t1` sign-in fails).
- [ ] **Step 3: Implement** `seedInstDemo`.
- [ ] **Step 4: Run** the file and the 1.2 suite — in particular `tests/qa/03-matrix.mjs`, `04-workflow.mjs`, `tests/api/seen-by.test.mjs`, `requests.test.mjs`, `verify-visibility.test.mjs` (they use the Installation lead and plain `--demo`). Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(installation): --inst-demo seed (people, switches, extra projects)"`.

---

### Task 6: Register I — clinics, devices, warranties, history, search and lookup, `idem()`

**Spec:** §3.2–3.3 (Reception lookup), §4.1, §4.4 (clinics, devices, warranties, events), §4.8 Register rows (except projects, papers, files), §5.10–5.13, §6.12, §7.1–7.2, §8.7 (manual entry), §14.6.12, §14.7 (pure date functions); Site §17.9.4 server `idem`; R-1.

**Files:**
- Modify: `server.js` (SITE 1.3 SUBSET: `idem_keys`, `idem()`, cleanup entry; INSTALLATION: register helpers and routes; `>>> inst-schedule` block)
- Modify: `public/js/inst-register.js`, `public/css/installation.css`
- Test: `tests/api/inst-register.test.mjs`, `tests/unit/inst-schedule.test.mjs`, `tests/browser/inst-register.check.mjs`

**Interfaces:**
- Consumes: Task 3 tables, Task 4 helpers (`isEngineer(u,'inst_register')`, `isRec`), `cleanName`, `nameKey`, `optDate`, `CLEANUPS`.
- Produces:
  - `idem_keys` (Site §17.2 DDL) and `idem(ctx, entityType: string, fn: () => (body | {body, after: () => void})): body` exactly as Site §17.9.4: key regex `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$` (400 "The item key is not valid."); same key + user + route → replay status and body, write nothing, notify nobody; same key otherwise → 409 "This item was already sent differently."; only 2xx stored; `after()` runs after COMMIT; no key → plain `tx(fn)`. `CLEANUPS` entry deletes `idem_keys` older than 30 days.
  - `// >>> inst-schedule` … `// <<< inst-schedule` (pure, no server state; unit-tested from source like `backup-schedule`): `addMonths(day, n): string` (clamped to the month's last day), `warrantyEnd(start, months): string` (= `addMonths(start, months)` minus one day), `serviceNext(last, months): string`, `warrantyWord(w: {status, start_date, end_date, needs_activation, activated_on}, today, alertDays, notChecked: boolean): {word, tone}` with words `In warranty — N months left` (green; whole months, "1 month left" singular), `Ends in N days` (amber), `Ended on DD/MM/YYYY` (red), `Start date missing` (red), `Not activated` (amber), and the suffix ` (from import, not checked)`; `deviceWarrantyWord(warranties, …)` → `No warranty recorded` (blue-grey) when none active. Task 14 adds `nextAllowed`, `instReminderDue` and the alert-window functions to the same block.
  - `westernDigits(s): string` (Arabic-Indic U+0660–0669 and Persian U+06F0–06F9 → 0–9), `phoneKey(s): string` (westernDigits, digits only; leading `0020` → `0`; leading `20` with ≥ 11 digits → `0` + rest; empty when < 6 digits), `serialKey(s)` (westernDigits, upper-case, without spaces, `-`, `.`, `/`), `clinicNo(id) = 'C-' + id`, `deviceNo(id) = 'D-' + id`, `jobNo(id) = 'J-' + id`.
  - `validateClinic(b, mode: 'manual'|'call'): object`, `possibleClinics(c): Array<{id,name,doctor,phone}>` (same `nameKey(name)`; same `phoneKey` of phone or phone2 against either; or same `nameKey(doctor)` + `nameKey(city)`), `clinicEvent(clinicId, action, o)`, `validateDevice(b, {mode:'manual'|'import', fixed?, clinic}): {row, warnings}`, `validateWarranty(b, device, {mode}): row`, `deviceEvent(deviceId, action, o: {note, detail, job_id, visit_id, import_id, user, source, event_date, client_created_at})`, `recomputeBasis(device, changedDates: string[], user): void` (writes `warranty_changed` events with notes like `Warranty end moved from 14 Nov 2026 to 2 Dec 2026 because the install date changed`), `projectRefOk(projectId, clinicId, {origin}): void` (400 "Choose a project linked to this clinic."), `INST_STEP_UP` (R-14).
  - Routes (spec §4.8 Register, minus files/papers/projects, which are Task 7): `GET /api/inst/search`, `GET /api/inst/lookup`, `GET /api/inst/clinics`, `GET /api/inst/clinics/:id`, `POST /api/inst/clinics`, `PATCH /api/inst/clinics/:id`, `POST /api/inst/clinics/:id/merge`, `POST /api/inst/clinics/:id/void`, `GET /api/inst/devices/:id`, `POST /api/inst/devices` (**Idem**), `PATCH /api/inst/devices/:id`, `POST /api/inst/devices/:id/verify` (**Idem**), `…/status`, `…/move`, `…/notes` (**Idem**), `…/void`, `…/merge`, `POST /api/inst/devices/:id/warranties`, `PATCH /api/inst/warranties/:id`, `POST /api/inst/warranties/:id/void`, `GET/PUT /api/inst/categories`, and `GET /api/inst/devices/new-defaults?clinic=&category=` (Add device's pre-fill: the category's interval and site needs, and `warranties: [{kind:'mkroots', basis:'handover', months}]` only while `inst_mkroots_warranty_months > 0`, else `[]`).
  - Test helpers added to `tests/helpers/inst.mjs`: `mkClinic(c, over) → id`, `mkDevice(c, over) → id` (valid defaults: category `chair_unit`, brand `Planmeca`, model `Compact i5`, serial unique, room `Operatory 1`, status `in_use`), `uuid()`.

- [ ] **Step 1: Write the failing unit tests** (`tests/unit/inst-schedule.test.mjs`, running the block from `server.js` source):

```js
test('warrantyEnd: the day before the same date n months later, clamped to the month', () => {
  assert.equal(warrantyEnd('2027-01-31', 1), '2027-02-27');
  assert.equal(warrantyEnd('2026-03-15', 24), '2028-03-14');
  assert.equal(warrantyEnd('2028-02-29', 12), '2029-02-27');
  assert.equal(addMonths('2026-10-31', 1), '2026-11-30');
});
test('warrantyWord: the words of §7.2', () => {
  const T = '2026-10-20';
  assert.deepEqual(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-12-31' }, T, 30, false), { word: 'In warranty — 14 months left', tone: 'green' });
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2026-11-12' }, T, 30, false).word, 'Ends in 23 days');
  assert.equal(warrantyWord({ status: 'active', start_date: '2025-01-01', end_date: '2026-03-12' }, T, 30, false).word, 'Ended on 12/03/2026');
  assert.equal(warrantyWord({ status: 'active', start_date: null, end_date: null }, T, 30, true).word, 'Start date missing (from import, not checked)');
  assert.equal(warrantyWord({ status: 'active', start_date: '2026-01-01', end_date: '2027-01-01', needs_activation: 1, activated_on: null }, T, 30, false).word, 'Not activated');
});
```

- [ ] **Step 2: Write the failing API tests** (`tests/api/inst-register.test.mjs`, `startInst()`):

```js
test('clinics: the duplicate guard by name, phone and doctor + city; force:true saves and is logged', async () => {
  const a = await mkClinic(t1, { name: 'Capital Dental', doctor: 'Dr Hany Fawzy', phone: '0100 123 4567', city: 'Cairo' });
  const r = await t1.req('POST', '/api/inst/clinics', { name: 'capital  dental', doctor: 'x', phone: '' });
  assert.equal(r.status, 409); assert.equal(r.json.error, `Possible same clinic: C-${a} Capital Dental`);
  assert.deepEqual(r.json.possible.map((p) => p.id), [a]);
  assert.equal((await t1.req('POST', '/api/inst/clinics', { name: 'capital  dental', force: true })).status, 200);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_clinic_forced'`).get()));
});
test('RF1 phone formats are one phone', async () => {
  const a = await mkClinic(t1, { name: 'Phone Test', phone: '0100 123 4567', phone2: '02 2345 6789' });
  for (const p of ['+20 100 123 4567', '00201001234567', '0100-123-4567', '٠١٠٠١٢٣٤٥٦٧', '+20 2 2345 6789'])
    assert.equal((await t1.req('POST', '/api/inst/clinics', { name: 'Other ' + p, phone: p })).status, 409, p);
  for (const q of ['+201001234567', '1234567', '۲۲۳۴۵۶۷۸۹'])
    assert.ok((await rec.req('GET', `/api/inst/lookup?q=${encodeURIComponent(q)}`)).json.clinics.some((c) => c.id === a), q);
});
test('devices: a serial already in the register → 409 naming it; possible_duplicate saves with a reason and is flagged', async () => {
  const c = await mkClinic(t1, { name: 'Nile Dental Center' }); const d1 = await mkDevice(t1, { clinic_id: c, serial: 'AB-12 34' });
  const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c, serial: 'ab1234' });
  assert.deepEqual([r.status, r.json.error, r.json.duplicate_id], [409, `This serial is already D-${d1} at Nile Dental Center.`, d1]);
  const ok = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c, serial: 'ab1234', possible_duplicate: true, possible_duplicate_reason: 'Second unit, same batch' });
  assert.equal(ok.status, 200); assert.equal(dev(ok.json.id).possible_dup_of, d1);
});
test('manual entry: category, brand, model, room and status required; serial or "Serial unknown"', async () => {
  const r = await t1.req('POST', '/api/inst/devices', { clinic_id: c1, category: 'chair_unit', brand: 'A', model: '', serial: 'S1', room: 'Operatory 1', status: 'in_use' });
  assert.deepEqual([r.status, r.json.error], [400, 'Fill in the model.']);
  const u = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, serial: '', serial_unknown: true });
  assert.equal(u.status, 200);
});
test('a stale edit → 409 "This device changed; reload."; every save writes one event with old → new', async () => {
  const x = (await t1.req('GET', `/api/inst/devices/${d1}`)).json.device;
  assert.equal((await t1.req('PATCH', `/api/inst/devices/${d1}`, { room: 'Operatory 2', base_updated_at: x.updated_at })).status, 200);
  const stale = await t2.req('PATCH', `/api/inst/devices/${d1}`, { room: 'Operatory 3', base_updated_at: x.updated_at });
  assert.deepEqual([stale.status, stale.json.error], [409, 'This device changed; reload.']);
  const ev = lastEvent(d1); assert.equal(ev.action, 'edited'); assert.deepEqual(JSON.parse(ev.detail), { room: { old: 'Operatory 1', new: 'Operatory 2' } });
});
test('a clinic edit keeps the old doctor and phone in its history', async () => { /* PATCH clinic doctor; inst_clinic_events 'edited' detail {doctor:{old,new}} */ });
test('warranties: end computed; months and end disagree → 400; end before start → 400; a start a year ahead → 400', async () => {
  const w = await t1.req('POST', `/api/inst/devices/${d1}/warranties`, { kind: 'manufacturer', basis: 'manual', start_date: '2026-03-15', months: 24 });
  assert.equal(war(w.json.id).end_date, '2028-03-14');
  const e = async (b) => (await t1.req('POST', `/api/inst/devices/${d1}/warranties`, { kind: 'manufacturer', basis: 'manual', ...b })).json.error;
  assert.equal(await e({ start_date: '2026-03-15', months: 24, end_date: '2028-06-01' }), 'Months and end date disagree');
  assert.equal(await e({ start_date: '2026-03-15', end_date: '2026-03-01' }), 'The warranty end is before its start.');
  assert.equal(await e({ start_date: '2027-12-01', months: 12 }), 'The warranty start is more than a year away.');
});
test('basis recompute: a new install date moves an install-based warranty and writes the history line', async () => {
  // device install_date 2025-11-15, warranty basis install 12 months → end 2026-11-14; PATCH install_date 2025-12-03
  assert.equal(war(wid).end_date, '2026-12-02');
  assert.equal(lastEvent(dev3, 'warranty_changed').note, 'Warranty end moved from 14 Nov 2026 to 2 Dec 2026 because the install date changed');
});
test('a basis date that is empty leaves "Start date missing", never guessed', async () => { /* basis handover, no handover_date → start_date NULL, end_date NULL */ });
test('project_id: one message for "no such project" and "not linked"', async () => {
  for (const pid of [999999, ACC_PROJECT]) {
    const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, project_id: pid });
    assert.deepEqual([r.status, r.json.error], [400, 'Choose a project linked to this clinic.']);
  }
});
test('verify from the office records "Checked (no visit)" only; a camera nameplate photo of today verifies (Task 8 adds the photo case)', async () => {
  await t1.req('POST', `/api/inst/devices/${imported}/verify`, { note: 'Called the clinic' });
  assert.equal(dev(imported).verified_by, null); assert.equal(lastEvent(imported).action, 'checked_no_visit');
});
test('status: removed and replaced need a reason; replaced points to the new device', async () => { /* 400 "Say why." ; replaced_by_id set; event 'replaced' */ });
test('moving an X-ray device answers the warning', async () => {
  const r = await t1.req('POST', `/api/inst/devices/${opg}/move`, { to_clinic_id: c2, room: 'X-ray room', reason: 'Clinic moved' });
  assert.equal(r.json.warning, 'Moving X-ray equipment usually needs the agent to recalibrate it, may affect the warranty, and may need a new Ministry of Health licence.');
});
test('void and merge are for oversight; rows stay with who and why', async () => {
  assert.equal((await t1.req('POST', `/api/inst/devices/${d2}/void`, { reason: 'Typo' })).status, 403);
  await admin.req('POST', `/api/inst/devices/${d2}/void`, { reason: 'Typo' });
  const v = dev(d2); assert.ok(v.voided_by && v.voided_at); assert.equal(v.void_reason, 'Typo');
  assert.ok(!(await t1.req('GET', `/api/inst/clinics/${c1}`)).json.devices.some((x) => x.id === d2));
  await admin.req('POST', `/api/inst/clinics/${dupClinic}/merge`, { into_id: c1, reason: 'Same clinic' });
  assert.deepEqual([clinic(dupClinic).merged_into, clinic(dupClinic).active], [c1, 0]);
  assert.equal(dev(dupClinicDevice).clinic_id, c1);
  assert.deepEqual(clinicEvents(dupClinic).map((e) => e.action).slice(-1), ['merged_away']);
  assert.deepEqual(clinicEvents(c1).map((e) => e.action).slice(-1), ['merged_in']);
});
test('Add device pre-fills an MK Roots warranty only once Setup holds a length', async () => {
  assert.equal((await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}&category=chair_unit`)).json.warranties.length, 0);
  await admin.req('PUT', '/api/inst/settings', { inst_mkroots_warranty_months: '12' });
  assert.deepEqual((await t1.req('GET', `/api/inst/devices/new-defaults?clinic=${c1}&category=chair_unit`)).json.warranties, [{ kind: 'mkroots', basis: 'handover', months: 12 }]);
});
test('search and lookup: Western digits; lookup needs 3 letters or 6 digits, gives at most 10, refuses an unseen ?clinic= and the 61st call in a minute', async () => {
  assert.equal((await rec.req('GET', '/api/inst/lookup?q=ca')).status, 400);
  assert.ok((await rec.req('GET', '/api/inst/lookup?q=cli')).json.clinics.length <= 10);
  assert.equal((await rec.req('GET', `/api/inst/lookup?clinic=${neverReturned}`)).status, 404);
  const seen = []; for (let i = 0; i < 61; i++) seen.push((await rec.req('GET', '/api/inst/lookup?q=capital')).status);
  assert.equal(seen.at(-1), 429);
});
test('lookup fields are exactly the Reception summary of §3.3', async () => {
  const c = (await rec.req('GET', '/api/inst/lookup?q=capital')).json.clinics[0];
  assert.deepEqual(Object.keys(c).sort(), ['area', 'devices', 'doctor', 'id', 'name', 'phone']);
  assert.deepEqual(Object.keys(c.devices[0]).sort(), ['brand', 'category', 'in_warranty', 'model', 'room']);
});
test('idem: same key twice → one device and the same answer; 20 in parallel → one; another user → 409; a refused request is not stored', async () => {
  const k = uuid(), body = { ...DEVICE, clinic_id: c1, serial: 'IDEM-1' };
  const a = await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } });
  const b = await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } });
  assert.deepEqual(b.json, a.json);
  const k2 = uuid(); const many = await Promise.all(Array.from({ length: 20 }, () => t1.req('POST', '/api/inst/devices', { ...body, serial: 'IDEM-2' }, { headers: { 'idempotency-key': k2 } })));
  assert.equal(new Set(many.map((m) => m.json.id)).size, 1);
  assert.equal((await t2.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': k } })).json.error, 'This item was already sent differently.');
  const k3 = uuid(); assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, model: '' }, { headers: { 'idempotency-key': k3 } })).status, 400);
  assert.equal((await t1.req('POST', '/api/inst/devices', { ...body, serial: 'IDEM-3' }, { headers: { 'idempotency-key': k3 } })).status, 200);
  assert.equal((await t1.req('POST', '/api/inst/devices', body, { headers: { 'idempotency-key': 'nope' } })).json.error, 'The item key is not valid.');
});
test('idem keys older than 30 days are cleaned up at 03:30', async () => { /* backdate created_at; runJob(admin,'cleanup',…); row gone */ });
test('access: Sales, Accounting and Site get 403 on every register route', async () => { /* GET /api/inst/clinics, /api/inst/devices/:id, POST /api/inst/devices */ });
```

- [ ] **Step 3: Run** both files. Expected: FAIL (404 on `/api/inst/clinics`; schedule block missing).
- [ ] **Step 4: Implement** the Produces list. Messages pinned above plus: required fields "Fill in the <field>." (`clinic`, `category`, `brand`, `model`, `serial`, `room`, `status`); dates "<Label> is not a real date." and "<Label> cannot be before 1990." and "<Label> cannot be in the future." (expected dates, warranty ends and next service dates may be future); status moves of §14.6.1 Device, others 409 "This device cannot move from <from> to <to>."; `next_service_date` later than today + 2 × interval needs `reason` ("Say why the next service date is so far away."); void with an open job 409 "This device is on an open job (J-n)." (Task 9 fixture adds the case); clinic void with a live device or open job 409 "This clinic still has devices or open jobs.".
- [ ] **Step 5: Screens** (`inst-register.js`): Clinics & devices list (5.10), clinic page with tabs Devices / By project (Task 7) / Jobs (Task 9) / Timeline / Papers (Task 7) (5.11), device page (5.12), Add device with **Add another like this** (5.13). Gold buttons exactly as the spec names them. Names in `<bdi>`.
- [ ] **Step 6: Browser check** `tests/browser/inst-register.check.mjs`: `add device, then "Add another like this" keeps category, brand, model and room at 390 px`; `clinic page tabs at 360 px: no sideways scroll, gold button "Add device" only`; `Arabic clinic and doctor names read right to left in their box; a 300-character name wraps`.
- [ ] **Step 7: Run** the three files and the 1.2 suite. Expected: PASS.
- [ ] **Step 8: Commit** — `git commit -m "feat(installation): register I — clinics, devices, warranties, history, search, idem"`.

---

### Task 7: Register II — project links, the project summary view, papers

**Spec:** §3.3 (Installation looking at another department's project, with R-6), §4.4 `inst_project_links` and `inst_links`, §4.8 rows `PUT …/projects/:id/link`, `GET …/projects/:id`, `POST /api/inst/files`, `POST /api/inst/links`, `…/unlink`, `GET /api/inst/papers`, §5.11 By project, §5.22, §11.3 1.2 changes 2, 4, 5, 6, 9; §14.5 Papers.

**Files:**
- Modify: `server.js` (`POST /api/projects` 1009–1025 calls `instOnProjectCreated`; `fileAccess` 1270; `DELETE /api/files/:id` 1377; A7 checks 1155 and 1437–1438; workspace papers query 979–980; `/api/papers` 1001–1003; INSTALLATION section)
- Modify: `public/js/inst-register.js` (By project tab, Papers tab, project summary), `public/js/projects.js` (nothing for Installation users: they never open `#/project/<id>`)
- Test: `tests/api/inst-projects.test.mjs`

**Interfaces:**
- Consumes: Task 6 helpers, `canSeeInstProject`, `recordView`, `withSeen`, `checkFileUpload`, `saveUpload`, `storedName`, `fileSeen`.
- Produces:
  - `instLinkProject(p, {user|null}): {clinic_id|null, created: boolean}` — `INSERT OR IGNORE` link row (`armed_at = now()`, or the project's `created_at` when that is after `inst_first_start` and the project was created while 1.6 was not running, §4.7 step 5); `visits='off'` for lab jobs; creates the clinic from `p.name`/`p.doctor` (`source='project'`, `check_details=1`) unless `possibleClinics` finds one (then `clinic_id` NULL); stamps `started_at = now()` when `projectStarted(p.id)`; when `clinic_id` is first set on a fit-out, one normal notification to `instPeople()`: `List the devices for ${p.name}`, link `#/dept/<instHomeId>/inst_register?project=<id>`, and `devices_prompted_at`.
  - `instOnProjectCreated(p, user)` (called next to `mktOnProjectCreated`) and an every-start + `saveDept`-on sweep `instLinkAll()`: both run only when `instOn()`, for live non-lab projects of `inst_visit_departments`.
  - `PUT /api/inst/projects/:id/link` (Over): `{clinic_id?, visits, visits_off_reason?, visit2_level_id?}`; `visits='off'` needs a reason (400 "Say why the site visits are switched off."); `visit2_level_id` must be a level of the project and is accepted only while visit 2 shows "No stage matched" (409 "Visit 2 already follows a stage of this project." — Task 13 adds the resolver; until then it always accepts); every change logs old → new, writes a `link_changed` clinic event and notifies the other oversight people: `${user.name} changed the site visits of ${p.name}: ${what}`.
  - `GET /api/inst/projects/:id` (`canSeeInstProject`): exactly `{id, name, doctor, phase, department_name, job_type, details, stages:[{id,name,progress,start_date,end_date,sort}], visits:{1:{…},2:{…}}, clinic:{id,name}|null, devices:[…], jobs:[…], papers:[{id,title,original_name,created_at}]}` — never team, members, submissions, requests, problems, money.
  - `fileAccess(user, f)` gains, before the department rule: (a) a file with a live `inst_links` row → `canSeeJobFull`-people (`isOversight || isEngineer(u,'inst_register') || isEngineer(u,'inst_jobs')`) and, for Reception, only its own `submission` uploads (the existing department branch); (b) a `paper` with a `project_id` whose project `canSeeInstProject(user, p)` → true (view and download only; `serveFile` already records Seen by).
  - `DELETE /api/files/:id`: a file with a live `inst_links` row → 409 `This paper is attached to ${label}. Unlink it first, or ask the coordinator.` (label = `D-n`, `C-n`, `J-n` or `J-n · visit n`) for everyone except the coordinator (`role='admin'`).
  - A7: the submission and request-done-file checks add `AND id NOT IN (SELECT file_id FROM inst_links WHERE unlinked_at IS NULL AND file_id IS NOT NULL)`; the same clause goes into the workspace papers and `/api/papers` queries before their limits.
  - `instHomeIdOrBad()`, `POST /api/inst/files?entity=&id=&paper_type=` (raw; Eng/Over: kind `paper`, department `instHomeId()`, `project_id` NULL; Rec for a call its department sent: kind `submission`), `POST /api/inst/links`, `POST /api/inst/links/:id/unlink`, `GET /api/inst/papers?entity=&id=&page=`. Upload + `inst_links` insert in one `tx()`, without the paper broadcast.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-projects.test.mjs`, `startInst()`).

```js
test('tools on: link rows for live non-lab Site projects, a clinic made from each, the engineers told once', async () => {
  const p = (await createProject(slead, { name: 'Zamalek Smile', doctor: 'Dr Lina', department_id: SITE })).json.id;
  const link = sql(d, (x) => x.prepare('SELECT * FROM inst_project_links WHERE project_id=?').get(p));
  assert.ok(link.clinic_id && link.devices_prompted_at);
  assert.equal(clinic(link.clinic_id).check_details, 1);
  assert.equal(notes(d, ids.t1, 'List the devices for Zamalek Smile').length, 1);
  assert.equal(sql(d, (x) => x.prepare('SELECT visits FROM inst_project_links WHERE project_id=?').get(LAB)).visits, 'off');
});
test('with the tools off nothing is linked and nobody is told', async () => { /* plain startDemo + QA: createProject in Site → no inst_project_links row, no 'List the devices' note */ });
test('a possible duplicate clinic leaves the link without a clinic', async () => { /* mkClinic named like the project first; link.clinic_id === null */ });
test('summary view: exactly the listed fields, with the details text and the papers (R-6)', async () => {
  const s = (await t1.req('GET', `/api/inst/projects/${NILE}`)).json;
  assert.deepEqual(Object.keys(s).sort(), ['clinic','department_name','details','devices','doctor','id','job_type','jobs','name','papers','phase','stages','visits']);
});
test('Installation opens a Site project paper read-only, recorded in Seen by; the project itself stays 403', async () => {
  const f = await slead.upload(`/api/upload?kind=paper&project=${NILE}`, 'quotation.pdf', PDF);
  assert.equal((await t1.req('GET', `/api/files/${f.json.id}/view`)).status, 200);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM item_views WHERE entity_type='file' AND entity_id=? AND user_id=?`).get(f.json.id, ids.t1)));
  assert.equal((await t1.req('DELETE', `/api/files/${f.json.id}`)).status, 403);
  assert.equal((await t1.req('GET', `/api/projects/${NILE}`)).status, 403);
});
test('an engineer POSTing a device with an Accounting project id gets 400, and that project stays 403', async () => {
  const r = await t1.req('POST', '/api/inst/devices', { ...DEVICE, clinic_id: c1, project_id: ACC_PROJECT });
  assert.equal(r.json.error, 'Choose a project linked to this clinic.');
  assert.equal((await t1.req('GET', `/api/inst/projects/${ACC_PROJECT}`)).status, 403);
});
test('device papers: upload, link, unlink; deleting a linked paper is refused except for the coordinator', async () => {
  const up = await t1.upload(`/api/inst/files?entity=device&id=${d1}&paper_type=warranty_card`, 'card.pdf', PDF);
  const del = await t1.req('DELETE', `/api/files/${up.json.id}`);
  assert.deepEqual([del.status, del.json.error], [409, `This paper is attached to D-${d1}. Unlink it first, or ask the coordinator.`]);
  assert.equal((await admin.req('DELETE', `/api/files/${up.json.id}`)).status, 200);
});
test('250 device papers never push the department\'s own papers out of its list or the company list', async () => {
  // 1 own Installation paper, then 250 linked device papers via withDb (files + inst_links rows)
  const ws = (await mona.req('GET', `/api/departments/${INST}/workspace`)).json.papers;
  assert.ok(ws.some((f) => f.id === ownPaper)); assert.ok(!ws.some((f) => linkedIds.has(f.id)));
  assert.ok((await admin.req('GET', '/api/papers')).json.papers.some((f) => f.id === ownPaper));
  assert.equal((await t1.req('GET', `/api/inst/papers?page=1`)).json.papers.length, 50);
});
test('A7: a linked file cannot become a submission file or a request\'s done file', async () => { /* 400 "Attached file not found." both ways */ });
test('PUT link: visits off needs a reason and tells the other oversight person', async () => {
  const r = await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off' });
  assert.deepEqual([r.status, r.json.error], [400, 'Say why the site visits are switched off.']);
  await admin.req('PUT', `/api/inst/projects/${NILE}/link`, { visits: 'off', visits_off_reason: 'Doctor brings own installer' });
  assert.equal(notes(d, ids.ceo, `Coordinator changed the site visits of Nile Dental Center — Fit-out: switched off (Doctor brings own installer)`).length, 1);
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the Produces list; append demo rows to `seedInstDemo` (`// Task 7 demo rows`): 4 clinics (Capital Dental with the Installation project linked; Nile Dental Center linked to the Site project with a quotation paper; `عيادة النيل — توسعة` with Arabic doctor; `Old Clinic — Dr Adel` with no project), about 25 devices with sub-devices (handpieces under chairs), some `planned` devices on Nile with expected dates, warranties ending in 12 and 40 days and one with no start date, devices due for service.
- [ ] **Step 4: Screens:** the clinic page's **By project** and **Papers** tabs, and the project summary panel (5.11, 5.22).
- [ ] **Step 5: Run** the file, `tests/api/papers-merge.test.mjs`, `tests/api/requests.test.mjs`, `tests/api/uploads-limits.test.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): register II — project links, summary view, Installation papers"`.

---

### Task 8: Installation photos (the shared photo store)

**Spec:** §4.4 `inst_photos`, §4.8 Photos, §10.3, §11.3 Site changes 1 and 9; Site §17.5 Photos and §17.8 cleanup.

**Files:**
- Modify: `server.js` (SITE 1.3 SUBSET: `photoStore()`; INSTALLATION: `INST_PHOTOS` store, routes)
- Test: `tests/api/inst-photos.test.mjs`

**Interfaces:**
- Consumes: `idem` (Task 6), `saveUpload`, `safeName`, `fileHeaders`, `CLEANUPS`, `canSeeJobFull`, `isRec`.
- Produces:
  - `photoStore(cfg: {table, scopeCol, maxMB, canUpload(u, scopeId, query): void /* throws */, canView(u, row): boolean, extraCols(query): object}) → {upload(ctx), thumb(ctx), serve(ctx, mode), del(ctx), attach(ids: number[], userId, scopeId, type, id): void /* throws 400 "Photo not found." */, cleanup(now)}` — the Site-spec rules: types `.jpg .jpeg .png .webp .heic .heif`, magic bytes for JPEG/PNG/WebP, `SITE_PHOTO_MB` (env, default 15), sha256, file written first then the row inside `idem`, replay deletes the new file; thumb JPEG ≤ 300 KB, **once only** (409 "The thumbnail is already there." when `thumb_name` is set or the photo is attached); serve with `fileHeaders` and `Cache-Control: private, no-store`, 404 for deleted rows except oversight; `del` (coordinator, `{reason}` 1–300) removes the file and keeps the row (`deleted_by`, `deleted_at`, `delete_reason`); cleanup removes files of rows unattached after 30 days and sets `deleted_at`, `deleted_by` NULL, `delete_reason` "Never attached (30 days)".
  - `INST_PHOTOS = photoStore({table:'inst_photos', scopeCol:'clinic_id', …})` with the extra columns `step` (`before|after|check|nameplate|intake|note`), `source` (`camera|gallery|unknown`), `taken_at`, `exif_taken_at`, `project_id`; Rec may upload only `step=intake` for a clinic its lookup returned or a call its department sent.
  - Routes `POST /api/inst/photos?clinic=&step=&source=&taken_at=&exif_taken_at=&w=&h=&compressed=` (**Idem**), `POST /api/inst/photos/:id/thumb`, `GET /api/inst/photos/:id/(view|thumb|download)`, `DELETE /api/inst/photos/:id`.
  - `instPhotoView(u, row)`: unattached → uploader and oversight; attached to `visit|check|job|job_event|msg` → `canSeeJobFull` (Rec: only `intake` photos it uploaded on its department's calls); `device` → engineers and oversight; `check` also `canSeeTag` on the project (Task 13).
  - Test helper `photo(c, clinicId, step, o) → id` (a tiny valid JPEG with `Idempotency-Key`), `thumb(c, id)`.

- [ ] **Step 1: Write the failing tests.**

```js
test('types, size and magic bytes', async () => {
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.gif', GIF)).json.error, 'Use a JPEG, PNG, WebP or HEIC photo.');
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.jpg', PNG_BYTES)).json.error, 'This file is not the photo it says it is.');
  assert.equal((await t1.upload(`/api/inst/photos?clinic=${c1}&step=before&source=camera`, 'a.jpg', big(16))).status, 413);
});
test('a second thumbnail → 409; a gallery photo is marked; sha256 is stored', async () => {
  const id = await photo(t1, c1, 'nameplate', { source: 'gallery' });
  assert.equal((await thumb(t1, id)).status, 200);
  const r = await thumb(t1, id); assert.deepEqual([r.status, r.json.error], [409, 'The thumbnail is already there.']);
  const row = ph(id); assert.equal(row.source, 'gallery'); assert.match(row.sha256, /^[0-9a-f]{64}$/);
});
test('attach rules: someone else\'s photo, another clinic\'s photo or an attached one → 400 "Photo not found."', async () => {
  const other = await photo(t2, c1, 'note'), far = await photo(t1, c2, 'note');
  for (const pid of [other, far]) assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'x', photo_ids: [pid] })).json.error, 'Photo not found.');
  const mine = await photo(t1, c1, 'note');
  await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'x', photo_ids: [mine] });
  assert.equal((await t1.req('POST', `/api/inst/devices/${d1}/notes`, { note: 'y', photo_ids: [mine] })).json.error, 'Photo not found.');
});
test('a camera nameplate photo of today verifies a device from the office', async () => {
  const p = await photo(t1, c1, 'nameplate', { source: 'camera' });
  await t1.req('POST', `/api/inst/devices/${imported}/verify`, { note: 'Nameplate', photo_ids: [p] });
  assert.equal(dev(imported).verified_how, 'nameplate');
});
test('the coordinator deletes a photo with a reason: the file goes, the row stays', async () => {
  const p = await photo(t1, c1, 'note');
  assert.equal((await ceo.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' })).status, 403);
  await admin.req('DELETE', `/api/inst/photos/${p}`, { reason: 'Patient in picture' });
  assert.equal(ph(p).delete_reason, 'Patient in picture'); assert.equal(fileExists(ph(p).stored_name), false);
  assert.equal((await t1.req('GET', `/api/inst/photos/${p}/view`)).status, 404);
});
test('a photo never attached for 30 days: its file is removed at 03:30, its row stays', async () => {
  const p = await photo(t1, c1, 'note'); backdate('inst_photos', p, 31);
  await runJob(admin, 'cleanup', '2026-10-20T03:31:00');
  const r = ph(p); assert.equal(r.delete_reason, 'Never attached (30 days)'); assert.equal(r.deleted_by, null);
});
test('Reception uploads only intake photos for a clinic it looked up', async () => { /* step=before → 403; step=intake for an unlooked clinic → 403; after lookup → 200 */ });
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Device notes route (`…/notes`) attaches with `INST_PHOTOS.attach(…, 'device', id)`.
- [ ] **Step 4: Run** the file and the 1.2 suite. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(installation): Installation photos on a shared photo store"`.

---

### Task 9: Jobs — intake, Plan installation, asks, taking, questions, cancel and decline, Reception's calls, Seen by

**Spec:** §3.3 Reception, §4.4 `inst_jobs`, `inst_job_devices`, `inst_job_lines` (asks), `inst_job_msgs`, §4.8 Jobs rows (with R-8, R-10), §5.1, §5.2 (top, requests, clinic, devices, linked project, questions, history, Seen by), §5.8, §5.9, §6.1 job statuses (minus `with_coordinator`), §6.2, §6.3, §6.12 Plan installation, §9.2 rows for these events, §9.3, §14.6.2, §14.6.3.

**Files:**
- Modify: `server.js` (INSTALLATION section)
- Modify: `public/js/installation.js`, `public/css/installation.css`
- Test: `tests/api/inst-jobs.test.mjs`, `tests/browser/inst-jobs.check.mjs`

**Interfaces:**
- Consumes: Tasks 4, 6, 7, 8.
- Produces:
  - `JOB_STATUS` (codes of §14.6.1 without `with_coordinator`), `JOB_WORD(job, extras): string` (`New — to check`, `Being checked by <name>`, `Waiting for approval`, `Returned — see note`, `Approved — to book`, `Visit booked: Thu 15 Oct 10:00 · Tarek`, `On site since 10:12`, `Waiting for sign-off`, `Needs another visit`, `Done — signed by <name> (doctor)`, `Done — solved by phone`, `Closed — not signed (<reason>)`, `Declined`, `Cancelled`), `URGENCY_WORD = {1:'Can wait', 3:'Partly working', 5:'Clinic stopped'}`, `visitWhen(day, from): string` (`Thu 15 Oct 10:00`), `moveJob(job, to, {guardFrom}): boolean` (guarded `UPDATE … WHERE status=?`, sets `status_at`; refuses any move not in the table with 409 `This job cannot move from <word> to <word>.`).
  - `jobEvent(jobId, action, o)`, `instJob(id)`, `jobFull(u, j)` and `callSummary(j)` (exact keys `['clinic','doctor','engineers','id','kind','no','sender_note','status_word','updated_at','urgency_word','visit_when','msgs','seen_by']` — `seen_by` only for the sending department's lead and oversight per C8), `callNoteText(j)`.
  - Routes `GET /api/inst/home`, `GET /api/inst/jobs`, `GET /api/inst/jobs/:id` (records "opened" for the viewer's unread rows of the job and its plans, bookings, visits and lines, and `recordView('inst_job', …)`), `GET /api/inst/calls`, `POST /api/inst/jobs` (**Idem**), `POST /api/inst/projects/:id/plan-installation` (**Idem**), `POST /api/inst/jobs/:id/take`, `…/take-over`, `…/put-back`, `…/messages` (**Idem**), `…/asks` (**Idem**), `…/decline`, `…/cancel`, `…/again`.
  - Test helpers `mkCall(c, over) → jobId` (`kind 'repair'`, urgency 3, one ask), `take(c, id)`.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-jobs.test.mjs`, `startInst()`).

```js
test('a call from Reception becomes J-n: every engineer urgent, the coordinator normal, the sender sees Seen by fill in', async () => {
  const j = await mkCall(rec, { clinic_id: c1, device_ids: [d1], asks: ['Chair 2 not spraying water'], urgency: 5 });
  for (const who of ['t1', 't2', 'mona']) assert.equal(major(ids[who], 'inst_job', j), 1, who);
  assert.equal(notes(d, ids.admin, `Service call from Admin & Reception: J-${j} Capital Dental`).length, 1);
  await t1.req('GET', `/api/inst/jobs/${j}`);
  assert.deepEqual((await rec.req('GET', `/api/inst/jobs/${j}`)).json.call.seen_by.map((s) => s.name), ['Tarek (Installation)']);
});
test('instPeople reaches every engineer with no lead (Mona demoted for this test)', async () => {
  sql(d, (x) => x.prepare(`UPDATE users SET role='member' WHERE email='installation@dentflow.local'`).run());
  const j = await mkCall(admin, { clinic_id: c1 });
  for (const who of ['t1', 't2', 'mona']) assert.equal(major(ids[who], 'inst_job', j), 1, who);
  sql(d, (x) => x.prepare(`UPDATE users SET role='lead' WHERE email='installation@dentflow.local'`).run());
});
test('intake rules: doctor\'s words required for repair, service and install; urgency 1, 3 or 5; devices of this clinic; site visits refused; snags arrive with Site', async () => {
  const e = async (b) => (await admin.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: c1, urgency: 3, asks: ['x'], ...b })).json.error;
  assert.equal(await e({ asks: [] }), 'Write what the doctor said.');
  assert.equal(await e({ urgency: 4 }), 'Choose how urgent it is.');
  assert.equal(await e({ device_ids: [deviceOfC2] }), 'Choose devices of this clinic.');
  assert.equal(await e({ kind: 'site_visit' }), 'Site visits are planned from the project.');
  assert.equal(await e({ snag_id: 1 }), 'Snags arrive with the Site update.');
});
test('an engineer\'s own call starts "Being checked" by him; the coordinator gets an urgent alert (R-8)', async () => {
  const j = await mkCall(t1, { clinic_id: c1 });
  assert.equal(job(j).status, 'checking'); assert.equal(job(j).taken_by, ids.t1);
  assert.equal(notes(d, ids.admin, `Tarek (Installation) opened J-${j} himself: Capital Dental`)[0].major, 1);
});
test('take: first wins; the second reads who; the others\' banners clear; the sender is told', async () => {
  const j = await mkCall(rec, { clinic_id: c1 });
  const [a, b] = await Promise.all([t1.req('POST', `/api/inst/jobs/${j}/take`), t2.req('POST', `/api/inst/jobs/${j}/take`)]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const winner = a.status === 200 ? 'Tarek (Installation)' : 'Hossam (Installation)';
  assert.equal((a.status === 409 ? a : b).json.error, `Already being checked by ${winner}.`);
  assert.equal(major(ids.mona, 'inst_job', j), 0);
  assert.equal(notes(d, ids.rec, `${winner} is checking J-${j}`).length, 1);
});
test('take over: refused while the checker is active; allowed once the checker is switched off, and recorded', async () => {
  const j = await mkCall(rec, { clinic_id: c1 }); await take(t1, j);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/take-over`, { note: 'x' })).json.error, 'Tarek (Installation) is still checking this job.');
  sql(d, (x) => x.prepare('UPDATE users SET active=0 WHERE id=?').run(ids.t1));
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/take-over`, { note: 'Tarek is away' })).status, 200);
  assert.equal(job(j).taken_by, ids.t2); assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE job_id=? AND action='taken_over'`).get(j)));
  sql(d, (x) => x.prepare('UPDATE users SET active=1 WHERE id=?').run(ids.t1));
});
test('put back: New again, the other engineers alerted again', async () => { /* status 'new'; mona and t2 have an unread major inst_job; t1 none */ });
test('asks — one rule: the checker\'s ask is "added during the check" and tells nobody; Reception before approval tells the checker; final jobs refuse', async () => {
  await t1.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'Also the light' });
  assert.equal(lastAsk(j).added_how, 'check');
  await rec.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'And the suction' });
  assert.equal(lastAsk(j).added_how, 'later'); assert.equal(notes(d, ids.t1, `Request added: J-${j}`).length, 1);
  assert.equal((await t2.req('POST', `/api/inst/jobs/${j}/asks`, { text: 'not the checker' })).status, 403);
});
test('questions: internal by default; Reception reads and writes only "for the caller"', async () => {
  await admin.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Internal?' });
  await t1.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'question', body: 'Which room?', audience: 'sender' });
  const msgs = (await rec.req('GET', `/api/inst/jobs/${j}`)).json.msgs;
  assert.deepEqual(msgs.map((m) => m.body), ['Which room?']);
  assert.equal((await rec.req('POST', `/api/inst/jobs/${j}/messages`, { kind: 'answer', body: 'x', audience: 'internal' })).status, 403);
});
test('Reception sees only its own calls, as the summary view', async () => {
  const calls = (await rec.req('GET', '/api/inst/calls')).json.calls;
  assert.ok(calls.every((c) => c.from_department_id === undefined));
  assert.deepEqual(Object.keys(calls[0]).sort(), ['clinic','doctor','engineers','id','kind','no','sender_note','status_word','updated_at','urgency_word','visit_when']);
  assert.equal((await rec.req('GET', `/api/inst/jobs/${adminMadeJob}`)).status, 403);
});
test('cancel: Reception only while New; decline from New with "What to tell the doctor"; the caller sees only that line', async () => {
  assert.equal((await rec.req('POST', `/api/inst/jobs/${taken}/cancel`, { reason: 'x' })).status, 409);
  await admin.req('POST', `/api/inst/jobs/${j}/decline`, { reason: 'Not ours (internal)', sender_note: 'Please call the agent.' });
  const c = (await rec.req('GET', `/api/inst/jobs/${j}`)).json.call;
  assert.equal(c.sender_note, 'Please call the agent.'); assert.ok(!JSON.stringify(c).includes('Not ours'));
});
test('Plan installation: no doctor\'s words needed; a device already on an open install job → 409 naming it; two at once → one job', async () => {
  const r = await t1.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p1, p2] });
  assert.equal(job(r.json.id).title, 'Install — Nile Dental Center (2 devices)'); assert.equal(job(r.json.id).status, 'checking');
  const again = await t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p2] });
  assert.deepEqual([again.status, again.json.error], [409, `D-${p2} is already on J-${r.json.id}.`]);
  const [x, y] = await Promise.all([t1.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p3] }), t2.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [p3] })]);
  assert.deepEqual([x.status, y.status].sort(), [200, 409]);
});
test('Plan installation on an archived project → 409; a repair for that project\'s clinic is still accepted (after-sales)', async () => {
  const r = await t1.req('POST', `/api/inst/projects/${ARCHIVED}/plan-installation`, { device_ids: [archivedPlanned] });
  assert.deepEqual([r.status, r.json.error], [409, 'This project is archived. Ask the coordinator to restore it first.']);
  assert.equal((await admin.req('POST', '/api/inst/jobs', { kind: 'repair', clinic_id: archivedClinic, urgency: 3, asks: ['Noise'] })).status, 200);
});
test('a call made from a Calls & visits row keeps the link (log_id) and pre-fills the caller', async () => {
  const j = await mkCall(rec, { clinic_id: c1, log_id: LOG_ROW, caller_name: 'Dr Mona Adel', caller_phone: '+20 100 000 0000' });
  assert.equal(job(j).log_id, LOG_ROW); assert.equal(job(j).caller_phone, '+20 100 000 0000');
});
test('same problem again: a new job linked to the old one; a fault on the same device within 90 days shows "Repeat fault"', async () => { /* follow_up_of set; GET job → devices[0].warnings includes 'Repaired N days ago — J-x' and tags include 'Repeat fault' */ });
test('opening the job marks only this viewer\'s alerts for the job as opened', async () => { /* t2 opens; t2 major count 0, mona still 1 */ });
test('a device on an open job cannot be voided', async () => {
  const r = await admin.req('POST', `/api/inst/devices/${d1}/void`, { reason: 'x' });
  assert.deepEqual([r.status, r.json.error], [409, `This device is on an open job (J-${j}).`]);
});
```

`major(uid, type, id)` counts unread major rows for that user and entity.

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Notification titles exactly: new job `New job J-${id}: ${clinic} · ${urgencyWord}` (urgent, `instPeople()`, entity `inst_job`); Reception-sent `Service call from ${deptName}: J-${id} ${clinic}` (coordinator, normal); engineer-opened `${name} opened J-${id} himself: ${clinic}` (coordinator, urgent, entity `inst_job`); taken `${name} is checking J-${id}` (sender, normal); put back `J-${id} is back to check: ${clinic}` (urgent, `instPeople()` except the actor); asks `Request added: J-${id}` (checker) and `Request added after approval: J-${id}` (engineers and the approver; Task 10 makes "after approval" reachable); question `Question on J-${id}` (coordinator, plus the caller's department heads for `sender` messages), answer `Answer on J-${id}` (the asker); Plan installation `Installation job J-${id}: ${title}` (by an engineer: coordinator; by oversight: `instPeople()`, status `new`); declined `Call declined: J-${id}` (sender, body = `sender_note`). Links per §14.9: engineers and oversight `#/dept/<instHomeId>/inst_jobs?item=<id>`, Reception `#/dept/<their id>/inst_intake?item=<id>`.
- [ ] **Step 4: Screens:** Jobs home sections (5.1: Needs you now, New — to check, My jobs, Coming up, Needs another visit, Devices to list, Devices to install, Due soon; "Site visits coming up" arrives in Task 13; no Snags for us, R-10), job page top line, step tracker, requests, clinic, devices, linked project, questions, history, Seen by (5.2), New service call (5.8), Service calls tab (5.9), and on every Calls & visits row (`dept.js`) a quiet **Make a service call** for people with `inst_intake` or oversight, which opens 5.8 with the caller, phone and subject filled and sends `log_id`. The gold button follows 5.1/5.2.
- [ ] **Step 5: Browser check** `tests/browser/inst-jobs.check.mjs`: `New service call in under a minute: pick the clinic, tick a device, type the words, send — "Sent as J-n"`; `Jobs home at 360 px: "Clinic stopped" first, one gold "I'll take this"`; `a double tap on "I'll take this" sends one request`.
- [ ] **Step 6: Run** the files and the 1.2 suite. Expected: PASS.
- [ ] **Step 7: Commit** — `git commit -m "feat(installation): jobs — intake, Plan installation, asks, taking, questions, Reception calls"`.

---

### Task 10: Plans, approval, plan lines and the parts order

**Spec:** §4.4 `inst_job_lines`, `inst_plans`, §4.8 `…/plans`, `…/withdraw`, `…/decide`, `PATCH /api/inst/job-lines/:id`, `…/order-request`, §5.3, §5.4, §6.4, §6.5, §9.2 plan rows, §11.3 1.2 change 3 (`sendRequest`), §12.4 risk 1, §14.6.4, §14.6.5; Appendix A.

**Files:**
- Modify: `server.js` (`POST /api/requests` body → `sendRequest`; INSTALLATION section)
- Modify: `public/js/installation.js` (plan form, approval card)
- Test: `tests/api/inst-plans.test.mjs`, `tests/unit/inst-section.test.mjs`

**Interfaces:**
- Consumes: Task 9.
- Produces:
  - `UNITS = ['piece','m','m2','m3','kg','t','bag','box','roll','l','set','sheet','length','other']` (Site's list, R-1), `PLAN_OUTCOMES`, `PLAN_COVER`, `planDiff(prev, next): string[]` (words: `Added: 1 part`, `Removed: 1 tool`, `Quantity up: Door seal 1 → 2`, …), `warrantySnapshot(deviceIds): Array<{device_id, warranty_id, word}>`.
  - `sendRequest(user, {from, to, title, details, urgency, project_id, tag}, {deferEmail, system}) → {id, mail?}` extracted from `POST /api/requests` with exactly its checks, writes and notifications (the route calls it). `system:true` skips `requireModule(from,'requests')` and the project-department check (`project_id` must then be NULL).
  - `instOrderDept(): number` — the one seam to purchasing (Appendix A).
  - A first plan's `device_ids` add or remove `inst_job_devices` rows (`removed_at`, never deleted) while the job is `checking` or `returned`; once a plan is approved the device list travels inside each new version and is applied only on its approval (§14.6.4).
  - Routes `POST /api/inst/jobs/:id/plans` (**Idem**), `POST /api/inst/plans/:id/withdraw`, `POST /api/inst/plans/:id/decide`, `PATCH /api/inst/job-lines/:id`, `POST /api/inst/jobs/:id/order-request`.
  - Approval transaction exactly §14.6.5 steps 1–9, including the R1 order `clearMajor('inst_plan', plan.id)` before any notify and the CEO's `['inst_book', plan.id]` alert. Coordinator `book` in the same step uses Task 11's `bookVisit()` — until Task 11 lands, `book` answers 400 "Booking arrives with visits." and the test for Approve-and-book lives in Task 11.
  - Test helpers `sendPlan(c, jobId, over) → planId` (valid default plan for the job's kind: one tool line, one `to_order` part, one `office` paper, every ask answered `will_do`, visit tomorrow 10:00–12:00, people [author]), `decide(c, planId, body)`.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-plans.test.mjs`).

```js
test('the approval race: coordinator and CEO at once — one 200, one 409 naming the first, one set of notifications', async () => {
  const pl = await sendPlan(t1, j);
  const [a, b] = await Promise.all([decide(admin, pl, { decision: 'approve' }), decide(ceo, pl, { decision: 'approve' })]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const winner = a.status === 200 ? 'Coordinator' : 'Chief Executive';
  assert.match((a.status === 409 ? a : b).json.error, new RegExp(`^Already approved by ${winner} at \\d{2}:\\d{2}\\.$`));
  assert.equal(major(ids.admin, 'inst_plan', pl) + major(ids.ceo, 'inst_plan', pl), 0);
  assert.equal(notes(d, ids.t1, `Plan approved: J-${j}`).length, 1);
});
test('the author cannot approve; a superseded version → "The plan changed — reload."', async () => {
  const pl = await sendPlan(admin, j2);
  assert.deepEqual([(await decide(admin, pl, { decision: 'approve' })).status, (await decide(admin, pl, { decision: 'approve' })).json.error], [403, 'You cannot approve your own plan.']);
  const v2 = await sendPlan(admin, j2, { fix: 'v2' });
  assert.equal((await decide(ceo, pl, { decision: 'approve' })).json.error, 'The plan changed — reload.');
});
test('a CEO approval never books: the coordinator has exactly one unread urgent "Book the visit: J-n"', async () => {
  const pl = await sendPlan(t1, j3); await decide(ceo, pl, { decision: 'approve' });
  assert.equal(job(j3).status, 'approved');
  const rows = notes(d, ids.admin, `Book the visit: J-${j3}`).filter((n) => n.read === 0 && n.major === 1);
  assert.equal(rows.length, 1); assert.equal(sql(d, (x) => x.prepare('SELECT COUNT(*) n FROM inst_visits WHERE job_id=?').get(j3).n), 0);
});
test('devices changed after sending → 409 devices_changed; nothing approved', async () => {
  const pl = await sendPlan(t1, j4); sql(d, (x) => x.prepare(`UPDATE inst_job_devices SET removed_at=? WHERE job_id=?`).run(new Date().toISOString(), j4));
  const r = await decide(admin, pl, { decision: 'approve' });
  assert.deepEqual([r.status, r.json.code, r.json.error], [409, 'devices_changed', 'The devices on this job changed — the engineer must send the plan again.']);
  assert.equal(plan(pl).status, 'sent');
});
test('the three ticks: warranty status changed, warranty edited since the last approval, agent only', async () => {
  // agent_only manufacturer warranty on the device, cover 'chargeable'
  assert.equal((await decide(admin, pl, { decision: 'approve' })).json.code, 'agent_only');
  // edit the warranty (PATCH) after sending → warranty_edited; change its end into the window → warranty_changed
  const ok = await decide(admin, pl, { decision: 'approve', agent_only_ack: true, warranty_edits_ack: true, warranty_changed_ack: true });
  assert.equal(ok.status, 200);
});
test('a change that is returned, declined or withdrawn leaves every live line and answer exactly as approved; an approved change applies them in the same transaction', async () => {
  const pl = await sendPlan(t1, j5); await decide(ceo, pl, { decision: 'approve' });
  const live = () => sql(d, (x) => x.prepare('SELECT id, kind, text, qty, state, plan_answer, plan_note FROM inst_job_lines WHERE job_id=? ORDER BY id').all(j5));
  const approved = live();
  for (const how of ['return', 'decline', 'withdraw']) {
    const ch = await sendPlan(t1, j5, { addPart: 'RO cartridge', answer: 'later' });
    if (how === 'withdraw') await t1.req('POST', `/api/inst/plans/${ch}/withdraw`); else await decide(admin, ch, { decision: how, note: 'n' });
    assert.deepEqual(live(), approved, how); assert.equal(job(j5).approved_plan_id, pl);
  }
  const ch = await sendPlan(t1, j5, { addPart: 'RO cartridge', answer: 'later' }); await decide(admin, ch, { decision: 'approve' });
  assert.ok(live().some((l) => l.text === 'RO cartridge' && l.state === 'to_order'));
  assert.ok(live().filter((l) => l.kind === 'ask').every((l) => l.plan_answer === 'later'));
});
test('declining a change keeps the job and its status; only declining the first plan ends the job', async () => { /* change declined → status unchanged; first plan declined → 'declined' and sender told */ });
test('return: the author gets an urgent "Plan returned: J-n" (every engineer when the author is inactive)', async () => {
  const pl = await sendPlan(t1, j8); await decide(admin, pl, { decision: 'return', note: 'Add the RO cartridge' });
  assert.equal(job(j8).status, 'returned'); const n = notes(d, ids.t1, `Plan returned: J-${j8}`)[0];
  assert.deepEqual([n.major, n.body], [1, 'Add the RO cartridge']);
  assert.equal((await decide(admin, pl, { decision: 'return' })).status, 409);
  const pl2 = await sendPlan(t2, j9); sql(d, (x) => x.prepare('UPDATE users SET active=0 WHERE id=?').run(ids.t2));
  await decide(admin, pl2, { decision: 'return', note: 'x' }); assert.equal(notes(d, ids.t1, `Plan returned: J-${j9}`).length, 1);
  sql(d, (x) => x.prepare('UPDATE users SET active=1 WHERE id=?').run(ids.t2));
});
test('every ask must be answered; a quantity must be > 0, ≤ 1e7, at most 3 decimals; units from the list', async () => {
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j6}/plans`, planBody({ asks: [] }))).json.error, 'Answer every request of the doctor.');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j6}/plans`, planBody({ qty: 0.0001 }))).json.error, 'Quantities are above 0, at most 10,000,000, with up to 3 decimals.');
});
test('a plan arriving with a stale base while another version waits → 409 "Another version of this plan is waiting for approval."', async () => {
  const first = await sendPlan(t1, j10);
  const r = await t1.req('POST', `/api/inst/jobs/${j10}/plans`, planBody({ base_plan_id: null }));
  assert.deepEqual([r.status, r.json.error], [409, 'Another version of this plan is waiting for approval.']);
  assert.equal(plan(first).status, 'sent');
});
test('with "Site visits need approval" off, a repair plan still waits for approval', async () => {
  await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '0' });
  await sendPlan(t1, j7); assert.equal(job(j7).status, 'awaiting_approval');
});
test('logistics need no approval; "Not available" needs a reason and alerts the author and the coordinator (urgent when Clinic stopped)', async () => {
  assert.equal((await t1.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'unavailable' })).json.error, 'Say why it is not available.');
  await t1.req('PATCH', `/api/inst/job-lines/${part}`, { state: 'unavailable', state_note: 'Discontinued' });
  assert.equal(notes(d, ids.admin, `Part not available: J-${stoppedJob} · RO cartridge`)[0].major, 1);
});
test('parts order: one ordinary Roots request to Admin & Reception, lines "to order" with the request id; the 1.2 request tests stay green', async () => {
  const r = await t1.req('POST', `/api/inst/jobs/${j5}/order-request`, { line_ids: [part] });
  const req = sql(d, (x) => x.prepare('SELECT * FROM requests WHERE id=?').get(r.json.request_id));
  assert.equal(req.to_department_id, RECEPTION); assert.equal(req.title, `Parts for J-${j5} (Capital Dental): 1 item`);
  assert.equal(line(part).request_id, req.id);
});
// tests/unit/inst-section.test.mjs
test('the Installation section never reads or writes accounting tables', () => {
  const sec = between(read('server.js'), '// ===== INSTALLATION =====', '// ---------------------------------------------------------------- server');
  assert.doesNotMatch(sec, /\bacc_[a-z_]+/);
});
test('no UTC day in the Installation section', () => {
  assert.doesNotMatch(sectionText(), /toISOString\(\)\.slice\(0,\s*10\)/);
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Notifications: plan sent `Plan to approve: J-${id} · ${clinic}` (urgent, oversight except the author, entity `inst_plan`); approved `Plan approved: J-${id}` (author and sender, normal); CEO approval `Book the visit: J-${id}` (coordinator, urgent, `['inst_book', plan.id]`, body "Suggested: <visitWhen> · <names>"); returned `Plan returned: J-${id}` (urgent, body = note); declined `Plan declined: J-${id}` (author, normal); a change that moved the date while a visit is booked `Move the visit to ${visitWhen}? J-${id}` (coordinator, normal); site-visit shortcut `Book the visit: J-${id}` with `approval_mode='not_needed'` and `decision_note` `No approval needed (Setup, set by ${who} on ${dd/mm/yyyy})` (who and when from the latest `inst_settings` log row for `inst_visit_needs_approval`). Parts request title `Parts for J-${id} (${clinic}): ${n} item(s)` ("1 item"/"n items"), details one line per part `Part · part no · qty unit · for D-n`.
- [ ] **Step 4: Screens:** plan form (5.3) with warnings (agent-only, price not agreed, Check before, Visit by), approval card (5.4: one scroll, the three ticks, "Already approved by …", devices-changed state), the job page's plan, approval line and "Plan change waiting for approval" tag.
- [ ] **Step 5: Browser check** in `tests/browser/inst-jobs.check.mjs`: `approval card at 390 px: two taps from the banner; the second approver sees "Already approved by …"`; `a double tap on Approve sends one request`.
- [ ] **Step 6: Run** the files, `tests/api/requests.test.mjs`, `tests/api/major-alerts.test.mjs`, `tests/api/sweep-reminders.test.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 7: Commit** — `git commit -m "feat(installation): plans, first-wins approval, live plan lines, parts order via sendRequest"`.

---

### Task 11: Booking and visit reports

**Spec:** §4.4 `inst_visits`, `inst_visit_people`, `inst_visit_devices`, `inst_visit_parts`, `inst_visit_asks`, `inst_visit_checks`, §4.8 Visits rows (except sign-off ones), §5.5, §5.6, §6.1 visit moves, §6.6, §6.7, §6.9, §6.13, §14.6.6, §14.6.7, §14.6.13 (R-10: no snag effects).

**Files:**
- Modify: `server.js`, `public/js/installation.js` (booking), `public/js/inst-visit.js` (report)
- Test: `tests/api/inst-visits.test.mjs`, `tests/browser/inst-visit.check.mjs`

**Interfaces:**
- Consumes: Tasks 8–10.
- Produces:
  - `visitMode(job): 'work'|'install'|'check'` (§14.6.7), `ALLOWED_OUTCOMES[mode]`, `bookVisit(user, job, {date, time_from, time_to, people, note}): {visit, warnings, mail}` (used by `…/visits` and Approve-and-book), `visitsLeft(job): number`, `validateReport(job, visit, body, user): {clean, errors}` (400 naming the **first** missing item), `applyReport(job, visit, clean, user): {mail}` (all effects of §14.6.7 in one transaction; sign-off part from Task 12 is a no-op stub until then: a report without `signoff` must carry `no_sign_reason`), `visitDay(planned, clientDay): {day, flag}`, `checklistFor(job): Array<{device_id|null, need}>` (from the job's planned devices and their category needs; free lines allowed). Photos attached by a start or report get the soft flags of §10.3: `outside_window = 1` when `taken_at`/`exif_taken_at` is more than 12 hours from the visit, `received_late = 1` when received on a local day after `visit_day + 1`; the job page shows "From gallery", "Taken outside the visit time", "Same photo already used in J-n" (same `sha256`) and "Received more than a day after the visit" as warnings only.
  - Routes `GET /api/inst/visits`, `POST /api/inst/jobs/:id/visits`, `PATCH /api/inst/visits/:id`, `POST /api/inst/visits/:id/ask-move`, `…/cancel`, `…/start` (**Idem**), `…/report` (**Idem**), `…/could-not` (**Idem**), `…/notes` (**Idem**), `…/decide`, `POST /api/inst/jobs/:id/close`.
  - `decide` on Task 10 now accepts `book` for the coordinator.
  - Test helpers `book(c, jobId, over) → visitId`, `report(c, visitId, over) → response` (builds a valid report from `GET /api/inst/jobs/:id` for the job's mode, with `no_sign_reason:'doctor_absent'` until Task 12 adds `signed: true`).

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-visits.test.mjs`). Site-visit jobs do not exist until Task 13, so this file makes its check and install site-visit jobs with a fixture `siteVisitJob(d, projectId, n, mode)` that inserts the `inst_jobs` row (`kind 'site_visit'`, `origin 'site_visit'`, `status 'checking'`, `taken_by` t1) and its `inst_job_devices` through `withDb`; plans, approval and booking then go through the API. Reports here carry `no_sign_reason: 'doctor_absent'` (the sign-off arrives in Task 12).

```js
test('Approve and book: the booked engineers get an urgent "Visit booked for you: Capital Dental, <when>"; the sender is told to call the doctor', async () => {
  const pl = await sendPlan(t1, j); await decide(admin, pl, { decision: 'approve', book: { date: TOMORROW, time_from: '10:00', time_to: '12:00', people: [ids.t1, ids.t2] } });
  assert.equal(job(j).status, 'scheduled');
  const when = visitWhenOf(TOMORROW, '10:00');
  assert.equal(notes(d, ids.t2, `Visit booked for you: Capital Dental, ${when}`)[0].major, 1);
  assert.equal(notes(d, ids.rec, `Visit booked — tell the doctor: ${when} (Tarek, Hossam)`).length, 1);
});
test('the CEO books as a stand-in: the coordinator is told', async () => {
  // CEO-approved job; ceo books
  assert.equal(notes(d, ids.admin, `Booked by the CEO (as a stand-in): J-${j2}, ${visitWhenOf(TOMORROW, '09:00')}, Tarek`).length, 1);
  assert.equal(major(ids.admin, 'inst_book', pl2), 0);
});
test('booking warns, never refuses: parts not in hand, an engineer already booked that day, a date after due_by', async () => {
  const r = await admin.req('POST', `/api/inst/jobs/${j3}/visits`, { date: TOMORROW, time_from: '10:00', time_to: '11:00', people: [ids.t1] });
  assert.equal(r.status, 200); assert.ok(r.json.warnings.includes('Parts not in hand: 1 line (to order)'));
});
test('only a booked engineer starts: someone else → 409 "You are not booked on this visit — ask the coordinator to add you"', async () => {
  const r = await t2.req('POST', `/api/inst/visits/${v}/start`, { no_before_reason: 'x' }, { headers: { 'idempotency-key': uuid() } });
  assert.deepEqual([r.status, r.json.error], [409, 'You are not booked on this visit — ask the coordinator to add you']);
});
test('report validation per mode: each missing item → 400 naming it', async () => {
  const miss = async (o) => (await report(t1, v, o)).json.error;
  assert.equal(await miss({ before: [], no_before_reason: '' }), 'Add at least 1 before photo, or say why there is none.');
  assert.equal(await miss({ after: [] }), 'Add at least 1 after photo.');
  assert.equal(await miss({ dropAsk: 0 }), 'Give a result for the request: Chair 2 not spraying water');
  assert.equal(await miss({ outsidePart: { part: 'Fuse', reason: '' } }), 'Say why this part was not in the plan: Fuse');
  assert.equal(await miss({ dropDevice: 0 }), `Give a result for D-${d1}.`);
  assert.equal(await miss({ nextService: null }), `Set the next service date for D-${d1}.`);
  assert.equal(await miss({ nextService: FAR, nextReason: '' }), `Say why the next service date for D-${d1} is so far away.`);
  assert.equal(await miss({ outcome: 'installed' }), 'Choose an outcome allowed for this visit.');
  assert.equal(await miss({ outcome: 'to_agent', agent_ticket: '' }), "Write the agent's ticket number.");
});
test('a check site visit refuses device results and service dates: 400 "A check visit records no device results"', async () => {
  assert.equal((await report(t1, checkVisit, { devices: [{ device_id: p1, result: 'working' }] })).json.error, 'A check visit records no device results');
});
test('install rows: Installed needs its nameplate photo; Not installed needs why; Installed — job done needs one installed', async () => {
  assert.equal((await report(t1, instVisit, { installNoPhoto: p1 })).json.error, `Add the nameplate photo for D-${p1}.`);
  assert.equal((await report(t1, instVisit, { notInstalled: p2, reason: '' })).json.error, `Say why D-${p2} was not installed.`);
  assert.equal((await report(t1, instVisit, { allNotInstalled: true, outcome: 'installed' })).json.error, 'At least one device must be installed.');
});
test('device updates: last service = the visit\'s day, next service, counter, history; "left switched off" → Out of service and an urgent alert', async () => {
  const r = await report(t1, v, { leftOff: d1 }); assert.equal(r.status, 200);
  assert.equal(dev(d1).last_service_date, TODAY); assert.equal(dev(d1).status, 'out_of_service');
  assert.equal(notes(d, ids.admin, `Left switched off — not safe: D-${d1} at Capital Dental`)[0].major, 1);
});
test('a check site visit changes no device\'s service dates, status or verification', async () => {
  const before = devs([p1, p2]); await report(t1, checkVisit, { checks: 'all_ok' });
  assert.deepEqual(devs([p1, p2]), before);
  assert.equal(lastEvent(p1).action, 'site_checked'); assert.match(lastEvent(p1).note, /^Site points checked: \d+ OK, \d+ to fix$/);
});
test('installs: In use with the visit\'s day, install-based warranties start; a Not installed device is released and listed as Expected dates passed once its date passes (Task 14 runs the list)', async () => {
  await report(t1, instVisit, { installed: [p1], notInstalled: p2, reason: 'not_delivered', note: 'Truck late' });
  assert.equal(dev(p1).status, 'in_use'); assert.equal(dev(p1).install_date, TODAY);
  assert.equal(war(installWarranty).start_date, TODAY);
  assert.ok(sql(d, (x) => x.prepare('SELECT removed_at FROM inst_job_devices WHERE job_id=? AND device_id=?').get(instJob, p2)).removed_at);
  assert.equal(dev(p2).status, 'planned');
});
test('parts: in the plan → line Used; outside the plan → reason, listed, the approver told; part warranties created', async () => {
  await report(t1, v2, { planPart: line1, outsidePart: { part: 'Fuse', reason: 'Blown on arrival', warranty_months: 3 } });
  assert.equal(line(line1).state, 'used');
  assert.equal(notes(d, ids.ceo, `Part used outside the plan: J-${j2}`).length, 1);
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_warranties WHERE kind='part' AND months=3`).get()));
});
test('visit_day: the phone\'s day is kept from the day before the booking to today; otherwise today, flagged', async () => {
  setPlanned(v10, YESTERDAY); await report(t1, v10, { client_visit_day: YESTERDAY });
  assert.deepEqual([visit(v10).visit_day, visit(v10).visit_day_flag], [YESTERDAY, 0]); assert.equal(dev(d10).last_service_date, YESTERDAY);
  setPlanned(v11, YESTERDAY); await report(t1, v11, { client_visit_day: TEN_DAYS_AGO });
  assert.deepEqual([visit(v11).visit_day, visit(v11).visit_day_flag], [TODAY, 1]);
});
test('photo soft flags: a gallery photo, one taken 2 days before the visit and one reused from another job are marked, never refused', async () => {
  const r = await report(t1, v12, { before: [await photo(t1, c1, 'before', { source: 'gallery', taken_at: TWO_DAYS_AGO_ISO })], afterSameAs: reusedPhotoBytes });
  assert.equal(r.status, 200); assert.equal(ph(r.json.before_ids[0]).outside_window, 1);
  assert.ok((await admin.req('GET', `/api/inst/jobs/${j12}`)).json.visits[0].photo_warnings.includes(`Same photo already used in J-${otherJob}`));
});
test('a could-not visit leaves the approved visit count unchanged and puts the job back to "Approved — to book"', async () => {
  await t1.req('POST', `/api/inst/visits/${v3}/could-not`, { reason: 'clinic_closed', note: 'Closed for Eid' }, { headers: { 'idempotency-key': uuid() } });
  assert.equal(job(j3).status, 'approved'); assert.equal((await admin.req('GET', `/api/inst/jobs/${j3}`)).json.visits_left, 1);
  assert.equal(notes(d, ids.admin, `Could not do the visit: J-${j3}`)[0].major, 1);
});
test('late, unbooked and left-Installation reports are kept and wait for the coordinator ("needs decision")', async () => {
  const r = await report(t2, v4); // t2 not booked
  assert.equal(r.status, 200); assert.equal(visit(v4).status, 'needs_decision'); assert.equal(visit(v4).decision_reason, 'not_booked');
  assert.equal(r.json.message, 'Kept as history — the coordinator will look at it');
  assert.equal(notes(d, ids.admin, `Report needs your decision: J-${j4} visit 1`)[0].major, 1);
  await admin.req('POST', `/api/inst/visits/${v4}/decide`, { decision: 'accept', note: 'He went' });
  assert.equal(visit(v4).status, 'done');
});
test('two reports for one visit: the first counts, the second becomes a note after signature', async () => {
  await report(t1, v5); const r = await report(t2b, v5); // t2b: Hossam, also booked
  assert.equal(r.status, 200); assert.equal(visitDevices(v5).length, deviceCount(j5));
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE action='note_after_signoff' AND visit_id=?`).get(v5)));
});
test('move: a reason, "Moved 2×"; ask to move alerts the coordinator; cancel puts the job back to approved', async () => {
  assert.equal((await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: NEXT_WEEK, time_from: '09:00', time_to: '10:00', people: [ids.t1] })).json.error, 'Say why the visit moves.');
  for (const day of [NEXT_WEEK, NEXT_WEEK_2]) await admin.req('PATCH', `/api/inst/visits/${v6}`, { date: day, time_from: '09:00', time_to: '10:00', people: [ids.t1], reason: 'Doctor asked' });
  assert.equal(visit(v6).move_count, 2);
  await t1.req('POST', `/api/inst/visits/${v6}/ask-move`, { reason: 'Part late', suggested_date: NEXT_WEEK_3 });
  assert.equal(notes(d, ids.admin, `Asked to move: J-${j6} visit 1`)[0].major, 1);
  await admin.req('POST', `/api/inst/visits/${v6}/cancel`, { reason: 'Clinic closed' });
  assert.equal(job(j6).status, 'approved'); assert.equal(major(ids.admin, 'inst_visit', v6), 0);
});
test('close a "Needs another visit" job: oversight only; with an unsigned done visit it waits for sign-off (Task 12 adds the signed → Done case)', async () => {
  await report(t1, v7, { outcome: 'to_agent', agent_ticket: 'AG-55' }); assert.equal(job(j7).status, 'follow_up');
  assert.equal((await t1.req('POST', `/api/inst/jobs/${j7}/close`, { note: 'x' })).status, 403);
  await admin.req('POST', `/api/inst/jobs/${j7}/close`, { note: 'Back from the agent, working' }); assert.equal(job(j7).status, 'signoff_wait');
});
test('service alerts for the reported devices close as "already done"', async () => {
  const a = await serviceAlertFor(d1); await report(t1, v9);
  assert.deepEqual([alert(a).status, alert(a).outcome], ['handled', 'already_done']);
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Notifications per §9.2 rows for booking, moving, cancelling, ask to move (`Asked to move: J-${id} visit ${seq}`, urgent), could not, needs decision, visit moved (`Visit moved: J-${id} → ${when}`), visit saved (`J-${id} done — signed by ${name} (doctor)` / `Waiting for sign-off: J-${id}` / `Needs another visit: J-${id}` + ` · Sign-off missing` when unsigned), part outside the plan, unsafe device (entity `inst_device`). `clearMajor('inst_book', plan_id)` on booking; `clearMajor('inst_visit', v.id)` on move/keep, decision and report.
- [ ] **Step 4: Screens:** booking sheet (5.5), visit report (5.6) with the sticky bottom bar and progress saved per section (localStorage only in this task; Task 17 moves it to the outbox).
- [ ] **Step 5: Browser check** `tests/browser/inst-visit.check.mjs`: `visit report at 360×640: the sticky bar never covers a field or the title`; `the first missing item is named`; `a double tap on Save visit sends one report`.
- [ ] **Step 6: Run** the files and the 1.2 suite. Expected: PASS.
- [ ] **Step 7: Commit** — `git commit -m "feat(installation): booking, visit reports by mode, needs-decision arrivals"`.

---

### Task 12: The doctor's sign-off

**Spec:** §4.4 `inst_signoffs` (R-7), §4.5 statements, §4.8 `…/signoff`, `…/close-unsigned`, §5.7, §6.8, §9.2 sign-off rows, §12.4 risk 5, §14.6.8, Q6 and Q13 answers.

**Files:**
- Create: `public/js/inst-summary.js`; Modify: `server.js` (`// INST-SUMMARY-START` … `// INST-SUMMARY-END` mirrored block; sign-off code), `public/js/inst-visit.js` (hand-over screen, uses `sign-pad.js`)
- Test: `tests/api/inst-signoff.test.mjs`, `tests/unit/inst-summary.test.mjs`

**Interfaces:**
- Consumes: Task 2 `drawSignature`, Task 11 `applyReport`, 1.2 `validSig`, `typedSigOk`, `cleanName`, `nameKey`.
- Produces:
  - `INST_SIGNOFF_STATEMENTS = [{version: 1, kind: 'visit'|'site'|'handover', en, ar}]` with the exact texts of §4.5, and `statementText(kind, version, covers: Array<{seq, day}>): string` = `en + '\n' + ar` + per covered visit `\nThis also confirms visit ${seq} of ${dd/mm/yyyy} shown above.\nويشمل هذا التأكيد أيضاً الزيارة ${seq} بتاريخ ${dd/mm/yyyy} الموضحة أعلاه.`.
  - Mirrored block `signoffSummary(report, display): string` — canonical JSON (keys sorted, no whitespace) of §14.6.8, every text field passed through `cleanName()` (RF2), photo counts from the report's own lists. Exported from `public/js/inst-summary.js`; the same text between the markers in `server.js`.
  - `checkSignoff(job, visit, body, user): {row, decision_reason|null}` (§14.6.8 server steps 1–6; role must be `doctor`, R-7), `countsAsSigned(signoffRow): boolean` (signature valid or `covered_by` set), `jobSignedOut(jobId): boolean` (every `done` visit counts as signed), `startHandoverWarranties(job, visit, day)`.
  - Routes `POST /api/inst/visits/:id/signoff` (**Idem**, Sign later), `POST /api/inst/jobs/:id/close-unsigned`.
  - Test helper `signed(over)` adds `{signoff:{signer_name, signer_role:'doctor', signature: SIG, statement, statement_version:1, summary, display}}` to `report()` with `summary = signoffSummary(...)` imported from `public/js/inst-summary.js`.

- [ ] **Step 1: Write the failing unit test** (`tests/unit/inst-summary.test.mjs`): `the server and the page build the summary with the very same code (between the INST-SUMMARY markers)` (byte-equal blocks after normalising line endings, the `NAME-KEY` pattern), and `canonical JSON: keys sorted, no whitespace, counts from the report's own photo lists`.

- [ ] **Step 2: Write the failing API tests** (`tests/api/inst-signoff.test.mjs`).

```js
test('signature checks: a bad PNG, a wrong size, an unknown statement, a statement of another kind → 400; an older listed version is accepted', async () => {
  assert.equal((await report(t1, v, signed({ signature: 'data:image/png;base64,AAAA' }))).json.error, 'The signature could not be read.');
  assert.equal((await report(t1, v, signed({ statement: 'I agree.' }))).json.error, 'The statement is not one Roots knows.');
  assert.equal((await report(t1, instVisit, signed({ kind: 'visit' }))).json.error, 'This statement is for another kind of visit.');
});
test('doctor only (Q6): any other role → 400 "Only the doctor signs (Setup)."; the phone-confirm and site-confirm routes do not exist', async () => {
  assert.equal((await report(t1, v, signed({ signer_role: 'nurse_assistant', signer_reason: 'busy' }))).json.error, 'Only the doctor signs (Setup).');
  assert.equal((await admin.req('POST', `/api/inst/visits/${v}/phone-confirm`, { name: 'Dr Hany' })).status, 404);
});
test('names: 2–120 characters; Arabic accepted; a 300-character name refused', async () => {
  assert.equal((await report(t1, v, signed({ signer_name: 'x'.repeat(300) }))).json.error, "The signer's name must be 2 to 120 characters.");
  assert.equal((await report(t1, v5, signed({ signer_name: 'د. هاني فوزي' }))).status, 200);
});
test('an offline report that adds a device found on site, with the clinic renamed meanwhile, is accepted with drift recorded', async () => {
  const r = await report(t1, v6, signed({ addDevice: { client_key: 'new-1', category: 'autoclave', brand: 'Melag', model: 'Vacuklav', serial: 'MG-9' }, displayClinic: 'Capital Dental' }));
  // clinic renamed to 'Capital Dental Center' before sending
  assert.equal(r.status, 200); assert.equal(job(j6).status, 'done');
  assert.match(sign(v6).drift, /clinic name: Capital Dental → Capital Dental Center/);
});
test('a summary that does not match the report → needs decision, nothing lost', async () => {
  const r = await report(t1, v7, signed({ tamperSummary: true }));
  assert.equal(r.status, 200); assert.equal(visit(v7).decision_reason, 'summary_mismatch'); assert.notEqual(job(j7).status, 'done');
});
test('a signer named like a Roots user → needs decision (signer_is_user)', async () => {
  assert.equal((await report(t1, v8, signed({ signer_name: 'chief  executive' }))).status, 200);
  assert.equal(visit(v8).decision_reason, 'signer_is_user');
});
test('RF2 Arabic marks and spacing never make a summary mismatch', async () => {
  const r = await report(t1, v9, signed({ work_done: 'تم تغيير\u200F الفلتر  ', askNote: 'تم\u200E', signer_name: 'هاني\u0640 فوزي ' }));
  assert.equal(r.status, 200); assert.equal(visit(v9).status, 'done'); assert.equal(visit(v9).decision_reason, '');
});
test('no sign-off: Waiting for sign-off, never Done; the visit carries "Sign-off missing"', async () => {
  await report(t1, v10, { no_sign_reason: 'doctor_absent' }); assert.equal(job(j10).status, 'signoff_wait');
});
test('a two-visit job is Done only when every done visit counts as signed, or the second sign-off covers the first', async () => {
  // visit 1 unsigned (follow_up), visit 2 signed without covers → signoff_wait; with covers:[visit1] → done and visit1.covered_by set
});
test('close a "Needs another visit" job whose visits are all signed → Done', async () => {
  await report(t1, v13, signed({ outcome: 'to_agent', agent_ticket: 'AG-56' })); assert.equal(job(j13).status, 'follow_up');
  await admin.req('POST', `/api/inst/jobs/${j13}/close`, { note: 'Back from the agent' }); assert.equal(job(j13).status, 'done');
});
test('Sign later: only someone who went, within 7 days', async () => {
  assert.deepEqual([(await signLater(t2, v10)).status, (await signLater(t2, v10)).json.error], [403, 'Only someone who went on this visit can collect the signature later.']);
  backdateVisitDay(v10, 8); assert.equal((await signLater(t1, v10)).json.error, 'Sign later closed 7 days after the visit.');
});
test('a signed install sets the handover date and starts handover-based warranties; close-unsigned leaves them "Start date missing"', async () => {
  await report(t1, instVisit, signed({ kind: 'handover', installed: [p1] }));
  assert.equal(dev(p1).handover_date, TODAY); assert.equal(war(handoverW1).start_date, TODAY);
  await report(t1, instVisit2, { installed: [p2], no_sign_reason: 'doctor_absent' });
  await admin.req('POST', `/api/inst/jobs/${instJob2}/close-unsigned`, { reason: 'not_on_site', note: 'Doctor abroad' });
  assert.equal(dev(p2).handover_date, null); assert.equal(war(handoverW2).start_date, null);
  assert.match((await t1.req('GET', `/api/inst/devices/${p2}`)).json.warranties[0].word, /^Start date missing/);
});
test('the report cannot change after signing; a later remark is a note after signature', async () => {
  assert.equal((await report(t1, signedVisit)).status, 200); // second report → note_after_signoff event, rows unchanged
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM inst_job_events WHERE action='note_after_signoff' AND visit_id=?`).get(signedVisit)));
});
test('close-unsigned: only from Waiting for sign-off; with inst_close_unsigned_by=ceo the coordinator is refused; the other oversight person is told', async () => {
  assert.equal((await admin.req('POST', `/api/inst/jobs/${doneJob}/close-unsigned`, { reason: 'refused', note: 'x' })).json.error, 'Only a job waiting for sign-off can be closed without it.');
  await admin.req('POST', `/api/inst/jobs/${j10}/close-unsigned`, { reason: 'unreachable', note: 'Tried 3 times' });
  assert.equal(job(j10).status, 'closed_unsigned');
  assert.equal(notes(d, ids.ceo, `Closed — not signed: J-${j10}`).length, 1);
  await ceo.req('PUT', '/api/inst/settings', { inst_close_unsigned_by: 'ceo' });
  assert.equal((await admin.req('POST', `/api/inst/jobs/${j11}/close-unsigned`, { reason: 'refused', note: 'x' })).json.error, 'Only the CEO can close a job without sign-off (Setup).');
});
test('sign-offs to check: name not on file, signed later, late report, a report within 15 minutes of the start', async () => {
  await report(t1, v12, signed({ signer_name: 'Dr Someone Else', client_started_at: minutesAgo(10), client_reported_at: minutesAgo(1) }));
  assert.deepEqual(JSON.parse(sign(v12).checks).sort(), ['fast_report', 'name_mismatch']);
  assert.equal(sign(v12).name_matches, 0);
  await signLater(t1, v10); assert.ok(JSON.parse(sign(v10).checks).includes('signed_later'));
});
```

- [ ] **Step 3: Run** both files. Expected: FAIL.
- [ ] **Step 4: Implement.** The hand-over screen (5.7): full screen, no menu; summary in large type; "Type your full name"; I am: **Doctor** (the only choice); live preview through `drawSignature(name, stamp)` with stamp `<name> (doctor) · <clinic> · <dd/mm/yyyy> <HH:MM> · collected by <engineer>`; soft note `Not the doctor on file (<doctor>) — please check the spelling.`; refusal `This is the name of an MK Roots user. The doctor or the clinic's staff must sign.` (client checks `nameKey` against the pack's people list; the server keeps its own check); gold **Sign**, then "Thank you. Please hand the phone back." and gold **Save visit**; quiet link for no signature (Doctor not here / Refused to sign / Other).
- [ ] **Step 5: Run** both files, `tests/api/typed-signature.test.mjs`, `tests/browser/typed-signature.check.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): doctor-only typed sign-off, mirrored summary, sign later, close not signed"`.

---

### Task 13: Project site visits — visit 1 at the project's start, visit 2 after MEP rough-in

**Spec:** R-2, R-3; §2.2 rows on site visits, §3.3 the project's own department, §4.4 `inst_project_links`, §4.8 Site visits rows, §5.17 (data only; screen in Task 18), §5.18, §6.11 (rewritten by R-2), §9.2 site-visit rows, §12.4 risk 2, §14.6.11.

**Files:**
- Modify: `server.js` (INSTALLATION: hooks registered on `START_HOOKS` and `PROGRESS_HOOKS`, resolver, lists, tags, findings); `public/js/projects.js` (Levels tab: tag, the visit 1 warning with "Save anyway?", oversight's per-project visit 2 control, the Delivered warning)
- Test: `tests/api/inst-site-visits.test.mjs`

**Interfaces:**
- Consumes: Task 1 hooks and `addWorkDays`, Task 7 `instLinkProject`, Tasks 9–12, `sendRequest(…, {system:true, deferEmail:true})`.
- Produces:
  - `visitConfig(): {1: {on, label, mode}|null, 2: {on, label, mode, items, names, none}|null}` from `inst_visit_stages`; `null` = **Not chosen yet**.
  - `resolveVisit2Stage(p): {level_id|null, how: 'template'|'name'|'project'|'none_template'|'no_match'}` — rule 1 `levels.template_item_id` in the chosen item ids; rule 2 `nameKey(level.name)` equals `nameKey` of a chosen item's stored name or an extra name, first by `sort`, then `id`; rule 3 `visit2_level_id` if it still exists; `none_template` when every level with a `template_item_id` comes from a template listed in `none`.
  - `instOnProjectStart(p, user, how)` (START_HOOKS): when `instOn()`, the project is live, not lab, in a visit department: link the project if needed; if `started_at` is NULL set it to `now()`; create visit 1 when visit 1 is configured `on`, `visits='on'`, no `visit1_skip`, `started_at ≥ inst_visit_stages_set_at` and `started_at ≥ armed_at`, and no job of **any** status exists for `(project, 1)`.
  - `instOnProgress(l, p, prev, next, user)` (PROGRESS_HOOKS): visit 2 when `prev < 100 ≤ next`, `resolveVisit2Stage(p).level_id === l.id`, visit 2 configured `on`, `visits='on'`, no `visit2_skip`, no job of any status for `(project, 2)`. Also when `prev === 0 < next`, visit 1 is pending and `l` is not the project's first stage: `log(user, 'inst_stage_before_visit1', {project_id, entity_id: l.id})`.
  - `createSiteVisit(p, n, {user|null, mode?}): jobId|null` — inside `SAVEPOINT inst_sv … RELEASE` (works inside the hook's savepoint and inside `tx()`); the partial unique index makes a duplicate a no-op; title `Site visit 1 — ${p.name} (site handover)` or `Site visit 2 — ${p.name} (after ${stageName})`; kind `site_visit`, origin `site_visit`, urgency 3, `created_by` NULL, `site_mode` from the config (or the manual choice), `level_id` (visit 2) or the first stage (visit 1); devices = the project's `planned`/`delivered` devices of the linked clinic (for an `install` visit, leaving out devices on an open install job); visit 1 gets `due_by = addWorkDays(localDay(started_at), inst_visit1_by_days)`, `due_reason='visit1'`. Notifications (deferred email): `instPeople()` urgent `Site visit ${n} is due: ${p.name}` (entity `inst_job`), coordinator normal the same title, the project department heads normal `Installation visit ${n} is due: ${p.name}` linking `#/project/<id>/levels`.
  - `instSafetyNet(now)`: links with `started_at` NULL whose project is started → stamp `now` and try visit 1; stages at 100 whose `completed_at` (else `updated_at`) ≥ later of `armed_at` and `inst_visit_stages_set_at` with no `(project, 2)` job → try visit 2. This task registers the morning job `registerJob('inst_morning', {at: () => instSetting('inst_morning_time'), days: 'work', run: instMorning})` with `instMorning(now)` holding only this step (skipped unless `instOn()`); Task 14 adds its other steps before it.
  - Setup save of `inst_visit_stages` (Task 3 route) first runs `stampStarts()` (fill `started_at = now()` for every started linked project with NULL), so projects already started are listed, never auto-created (§6.11 "no bursts").
  - Findings (Task 11 `applyReport`, check points with `needs_fix`): one request per responsible `site` group: `sendRequest(null-user-as-system, {from: instHomeId(), to: p.department_id, title: \`Installation site visit ${n} at ${p.name}: ${k} point(s) to fix\` ("1 point to fix" / "n points to fix"), details: numbered points with locations, urgency 4, project_id: NULL}, {system:true, deferEmail:true})`; `clinic` points → coordinator normal `Points for the clinic to fix: ${p.name}`; `inst_visit_checks.request_id` stored.
  - Routes `GET /api/inst/site-visits` (lists: per linked project `{visit1:{status, job_id, due_by}, visit2:{how, level, progress, job_id}}` plus `coming_up`, `stage_not_found`, `started_before_on`, `finished_before_on`, `no_devices`, `visit_by_passed`, `stages_before_visit1`), `GET /api/inst/stage-choices`, `POST /api/inst/projects/:id/site-visits/:n` (manual; 409 `Site visit ${n} already exists: J-${id}` while a live one exists), `POST /api/inst/projects/:id/site-visits/:n/not-needed` (`{reason}`; the other oversight person told), `GET /api/inst/project-tags?project=ID` (`canSeeTag`; exactly `{tags:[{level_id, visit, label, status_word, when, engineers, result_word, points:[{text, location, photo_ids, request_id}]}], visit1_pending, later_stage_ids}`).
  - `PUT …/projects/:id/link` (Task 7) now refuses `visit2_level_id` with 409 "Visit 2 already follows a stage of this project." unless `resolveVisit2Stage` answers `no_match`.

- [ ] **Step 1: Write the failing tests** (`tests/api/inst-site-visits.test.mjs`; `setVisits(c, cfg)` helper PUTs `inst_visit_stages`; `VISITS_DEFAULT = {1:{on:true,label:'Site handover survey',mode:'check'}, 2:{on:true,label:'Connections check',mode:'check',items:[<both MEP rough-in items>],names:['MEP rough-in'],none:[]}}`).

```js
test('not chosen yet: a project starts and reaches 100% on MEP rough-in, and nothing is created', async () => {
  const p = await siteProject(); await slead.req('PATCH', `/api/projects/${p}`, { phase: 'in_progress' }); await progress(mep(p), 100);
  assert.equal(jobsOf(p).length, 0);
});
test('visit 1 is created when the project starts, once, with Visit by 3 working days later (skipping Friday)', async () => {
  await setVisits(admin, VISITS_DEFAULT);
  const p = await siteProject({ template: 'short' });
  await slead.req('PATCH', `/api/projects/${p}`, { phase: 'in_progress' }); await progress(first(p), 10); await progress(first(p), 0); await progress(first(p), 20);
  const v1 = jobsOf(p).filter((j) => j.site_visit_no === 1);
  assert.equal(v1.length, 1); assert.equal(v1[0].title, `Site visit 1 — ${pname(p)} (site handover)`);
  assert.equal(v1[0].due_by, addWorkDaysLocal(TODAY, 3)); assert.equal(v1[0].site_mode, 'check');
  assert.equal(notes(d, ids.t1, `Site visit 1 is due: ${pname(p)}`)[0].major, 1);
  assert.equal(notes(d, ids.slead, `Installation visit 1 is due: ${pname(p)}`).length, 1);
});
test('visit 2: template match; 100 → 90 → 100 and parallel saves → exactly one job', async () => {
  const p = await startedProject({ template: 'standard' });
  await Promise.all([progress(mep(p), 100, slead), progress(mep(p), 100, smem)]); await progress(mep(p), 90); await progress(mep(p), 100);
  const v2 = jobsOf(p).filter((j) => j.site_visit_no === 2);
  assert.equal(v2.length, 1); assert.equal(v2[0].title, `Site visit 2 — ${pname(p)} (after MEP rough-in (electrical, plumbing, HVAC, medical gas))`);
});
test('after a template item is replaced, visit 2 still matches by the stored name', async () => { /* sql: point level.template_item_id to a new item id with the same name; 100% → visit 2 created */ });
test('a template ticked "No visit 2" gets no visit 2 and no "No stage matched"', async () => {
  await setVisits(admin, { ...VISITS_DEFAULT, 2: { ...VISITS_DEFAULT[2], none: [SHORT_TEMPLATE] } });
  const p = await startedProject({ template: 'short' }); await progress(mep(p), 100);
  assert.equal(jobsOf(p).filter((j) => j.site_visit_no === 2).length, 0);
  const sv = (await admin.req('GET', '/api/inst/site-visits')).json;
  assert.ok(!sv.stage_not_found.some((x) => x.project_id === p));
  assert.equal(sv.projects.find((x) => x.project_id === p).visit2.how, 'none_template');
});
test('per-project choice only while "No stage matched"', async () => {
  const r = await admin.req('PUT', `/api/inst/projects/${tplProject}/link`, { visit2_level_id: someLevel });
  assert.deepEqual([r.status, r.json.error], [409, 'Visit 2 already follows a stage of this project.']);
});
test('RF4 hand-made stages still get both visits or a visible "No stage matched"', async () => {
  const none = await siteProject({ stages: [] }); await slead.req('PATCH', `/api/projects/${none}`, { phase: 'in_progress' });
  assert.equal(jobsOf(none).filter((j) => j.site_visit_no === 1).length, 1);
  const sv = (await admin.req('GET', '/api/inst/site-visits')).json;
  assert.ok(sv.stage_not_found.some((x) => x.project_id === none));
  const twin = await siteProject({ stages: ['Survey', 'mep  Rough-In ', 'MEP rough-in'] }); await progress(stageNamed(twin, 'mep  Rough-In '), 100);
  assert.equal(jobsOf(twin).filter((j) => j.site_visit_no === 2).length, 1); // the first by sort
  const gone = await siteProject({ stages: ['Survey', 'MEP rough-in'] }); await admin.req('DELETE', `/api/levels/${stageNamed(gone, 'MEP rough-in')}`);
  assert.ok((await admin.req('GET', '/api/inst/site-visits')).json.stage_not_found.some((x) => x.project_id === gone));
});
test('nothing retroactive: projects already started or past MEP rough-in when visits are switched on are listed, never created; the safety net creates only after "armed"', async () => {
  // demo Nile: Demolition 100%, MEP 90% before setVisits
  const sv = (await admin.req('GET', '/api/inst/site-visits')).json;
  assert.ok(sv.started_before_on.some((x) => x.project_id === NILE)); assert.equal(jobsOf(NILE).length, 0);
  await runJob(admin, 'inst_morning', MORNING); assert.equal(jobsOf(NILE).filter((j) => j.site_visit_no === 1).length, 0);
  await progress(mep(NILE), 100); assert.equal(jobsOf(NILE).filter((j) => j.site_visit_no === 2).length, 1);
});
test('a stage reached 100% while the hook failed: the 07:00 safety net creates the visit', async () => { /* QA hook-log fail:true only for the inst hook; then runJob inst_morning */ });
test('a cancelled or declined visit is never re-created automatically, but can be planned by hand', async () => {
  await admin.req('POST', `/api/inst/jobs/${v1job}/cancel`, { reason: 'Wrong project' });
  await runJob(admin, 'inst_morning', MORNING); assert.equal(jobsOf(p).filter((j) => j.site_visit_no === 1).length, 1);
  assert.equal((await admin.req('POST', `/api/inst/projects/${p}/site-visits/1`, {})).status, 200);
  const dup = await admin.req('POST', `/api/inst/projects/${p}/site-visits/1`, {});
  assert.match(dup.json.error, /^Site visit 1 already exists: J-\d+$/);
});
test('lab, archived and visits-off projects get no visits', async () => {
  for (const p of [LAB, ARCHIVED_STARTED, offProject]) { await startAndFinish(p); assert.equal(jobsOf(p).length, 0, String(p)); }
  assert.equal((await admin.req('POST', `/api/inst/projects/${ARCHIVED}/site-visits/1`, {})).json.error, 'This project is archived. Ask the coordinator to restore it first.');
});
test('an install site visit leaves out devices already on an install job', async () => {
  await setVisits(admin, { ...VISITS_DEFAULT, 2: { ...VISITS_DEFAULT[2], mode: 'install' } });
  const p = await startedProject({ template: 'standard', planned: 3 }); const [a] = plannedOf(p);
  await t1.req('POST', `/api/inst/projects/${p}/plan-installation`, { device_ids: [a] }); await progress(mep(p), 100);
  const v2 = jobsOf(p).find((j) => j.site_visit_no === 2);
  assert.equal(v2.site_mode, 'install'); assert.ok(!jobDevices(v2.id).includes(a)); assert.equal(jobDevices(v2.id).length, 2);
});
test('the site visit shortcut: with "Site visits need approval" off, a site-visit plan is approved as "No approval needed (Setup, set by Coordinator on dd/mm/yyyy)"', async () => {
  await admin.req('PUT', '/api/inst/settings', { inst_visit_needs_approval: '0' });
  const pl = await sendPlan(t1, v1job);
  assert.deepEqual([plan(pl).status, plan(pl).approval_mode, plan(pl).decided_by], ['approved', 'not_needed', null]);
  assert.match(plan(pl).decision_note, /^No approval needed \(Setup, set by Coordinator on \d{2}\/\d{2}\/\d{4}\)$/);
  assert.equal(job(v1job).status, 'approved'); assert.equal(notes(d, ids.admin, `Book the visit: J-${v1job}`)[0].major, 1);
});
test('Site saves a later stage from 0% while visit 1 is pending: it succeeds and is listed', async () => {
  const r = await progress(stageNamed(p, 'Demolition'), 10); assert.equal(r.status, 200);
  assert.ok((await admin.req('GET', '/api/inst/site-visits')).json.stages_before_visit1.some((x) => x.project_id === p));
});
test('findings: one request per department with project_id NULL, even with Installation\'s Requests tool off; clinic points to the coordinator', async () => {
  await admin.req('PATCH', `/api/departments/${INST}`, { modules: modsWithout(INST, 'requests') });
  await report(t1, v1visit, signed({ checks: [{ need: 'power', result: 'needs_fix', note: 'No dedicated circuit', location: 'Operatory 2', responsible: 'site', photos: 1 }, { need: 'water', result: 'needs_fix', note: 'Valve', location: 'Op 3', responsible: 'clinic', photos: 1 }] }));
  const req = sql(d, (x) => x.prepare(`SELECT * FROM requests WHERE title=?`).get(`Installation site visit 1 at ${pname(p)}: 1 point to fix`));
  assert.ok(req); assert.equal(req.project_id, null); assert.equal(req.to_department_id, SITE);
  assert.equal(notes(d, ids.admin, `Points for the clinic to fix: ${pname(p)}`).length, 1);
});
test('Site sees only the tag fields; Installation never opens the Site project', async () => {
  const t = (await slead.req('GET', `/api/inst/project-tags?project=${p}`)).json;
  assert.deepEqual(Object.keys(t).sort(), ['later_stage_ids', 'tags', 'visit1_pending']);
  assert.deepEqual(Object.keys(t.tags[0]).sort(), ['engineers', 'label', 'level_id', 'points', 'result_word', 'status_word', 'visit', 'when']);
  assert.equal((await acc.req('GET', `/api/inst/project-tags?project=${p}`)).status, 403);
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the Produces list. Register `instOnProjectStart` on `START_HOOKS` and `instOnProgress` on `PROGRESS_HOOKS`, each returning its deferred email function.
- [ ] **Step 4: Levels tab for Site** (`projects.js`): the tag on visit 1's first stage ("Installation visit 1 at site handover · <status word> <when> (<first names>)") and on visit 2's stage; on stages listed in `later_stage_ids` while `visit1_pending`, the line "Installation visit 1 not done yet" and, when the slider goes from 0 to more, `confirmModal` "Installation has not checked the device points yet. Save anyway?"; the Delivered confirmation gains "Installation visit 2 not done yet" when visit 2 is configured and not done; oversight sees "Installation visit 2: this stage" only when the project shows "No stage matched". Fetches `/api/inst/project-tags` only when `instOn` is reported by `/api/me.features` and the project's department is a visit department.
- [ ] **Step 5: Run** the file, `tests/api/phase-delivered.test.mjs`, `tests/api/site-stages.test.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): two site visits — at the project's start and after MEP rough-in"`.

---

### Task 14: Morning job, reminders, quiet hours, and the Warranties & service page

**Spec:** §2.2 quiet hours, warranty alert, service due, "Clinic stopped"; §6.6 step 4, §6.10, §6.12 Expected dates passed, §7.3–7.7, §9.1–9.2 timed rows, §12.4 risk 3, §14.7; R-9.

**Files:**
- Modify: `server.js` (`>>> inst-schedule` additions; `instMorning`; `remindInst` added to the sweep interval next to `remindUnanswered`; due routes; the test route gains `inst_remind`)
- Modify: `public/js/inst-register.js` (Warranties & service page 5.14)
- Test: `tests/api/inst-reminders.test.mjs`, `tests/unit/inst-schedule.test.mjs` (additions), `tests/unit/inst-csv.test.mjs`

**Interfaces:**
- Consumes: Tasks 2, 6, 9–13.
- Produces:
  - In `>>> inst-schedule`: `nextAllowed(now: Date, {quietFrom, quietTo, workDays, stopped: boolean}): Date` (inside quiet hours or on a non-working day → the next working morning at `quietTo`; `stopped` waits only for the night), `instReminderDue(job, nowMs, hours): boolean`, `inWarrantyWindow(end, today, days): boolean`.
  - `instMorning(now: Date)` (registered in Task 13) gains these steps, in order, before Task 13's safety net, each in its own try/catch and each clinic in its own transaction: warranty alerts (one `inst_alerts` row per clinic, `alerted_for = end_date`, urgent to `instPeople()`, coordinator and CEO: `Warranties ending within ${days} days at ${clinic}: ${list}` with `list` = `<brand> <model> (<dd/mm/yyyy>)` joined by `, `, entity `['inst_alert', id]`, link `#/dept/<instHomeId>/inst_register?view=warranties&alert=<id>`), final reminders (`Warranty ends in ${n} days, not answered: ${clinic}`, coordinator, urgent, once), auto-close (`auto_closed`, note "Every device left the window" or "Ended — not answered"), service due (one `service_due` alert per clinic, normal `Service due at ${clinic}: ${n} devices`), expected dates passed (one normal note per project: `${p.name}: ${n} device(s) past their expected install date` / `… delivery date` / `… expected dates`, once per `expected_alerted_for` key), today's visits (`Today: ${clinic} ${HH:MM} (J-${id})` joined by `; `), missing reports (`Visit report missing: J-${id} (${dd/mm})`), unsigned visits (morning after and day 6: `Sign-off missing: J-${id} visit ${seq}`), visits to reassign (`Visits to reassign: ${n}`), `instSafetyNet` (Task 13). Stores `inst_job_morning_last`; catch-up once for today (Task 2 scheduler).
  - `remindInst(t)`: job still New → `No one has taken J-${id} for ${h} hours` (urgent, `instPeople()` + coordinator, entity `inst_job`); plan waiting → `Plan waiting ${h} hours: J-${id}` (urgent, oversight except the author, `inst_plan`); approved not booked → `Not booked for ${h} hours: J-${id}` (urgent, coordinator, `inst_book`) and for urgency 5 the CEO normal `You can book J-${id} as a stand-in`; `h` = 12, or `inst_stopped_reminder_hours` for urgency 5; due time passed through `nextAllowed`; `clearMajor` of the reminder's own entity first; guarded `remind_key` write.
  - `POST /api/inst/alerts/:id/handle` (`book_check` → warranty-check job with `due_by` = the day before the earliest end, `due_reason='warranty_end'`; `make_job` → service job titled `Service due — ${clinic} (${n} devices)`, urgency 1; `reviewed`/`skip` need a reason and, from an engineer, notify the coordinator and the CEO: `Warranty alert reviewed by ${name}: ${clinic}` / `Service skipped by ${name}: ${clinic}`; `already_done` with a date; every answer `clearMajor('inst_alert', id)`), `POST /api/inst/service-jobs` (one job per clinic), `GET /api/inst/due`, `GET /api/inst/due.csv` (UTF-8 BOM; every cell through `csvCell`; one activity row with who and the filter).
  - `csvCell(v): string` — quote every cell, double inner quotes, prefix `'` when the value starts with `=`, `+`, `-`, `@`, tab or carriage return.
  - QA route: `{job: 'inst_remind', now}` runs `remindInst(Date.parse(now))`.

- [ ] **Step 1: Write the failing unit tests.**

```js
test('RF5 boundaries: quiet hours, Fridays, month ends and the visit\'s local day', () => {
  const o = { quietFrom: '20:00', quietTo: '08:00', workDays: [6, 0, 1, 2, 3, 4] };
  assert.equal(fmt(nextAllowed(local('2026-10-21 19:59'), { ...o, stopped: false })), '2026-10-21 19:59'); // Wednesday
  assert.equal(fmt(nextAllowed(local('2026-10-21 20:00'), { ...o, stopped: false })), '2026-10-22 08:00');
  assert.equal(fmt(nextAllowed(local('2026-10-22 21:00'), { ...o, stopped: false })), '2026-10-24 08:00'); // Thursday night → Saturday
  assert.equal(fmt(nextAllowed(local('2026-10-22 21:00'), { ...o, stopped: true })), '2026-10-23 08:00');  // Clinic stopped: Friday morning
  assert.equal(fmt(nextAllowed(local('2026-10-23 11:00'), { ...o, stopped: false })), '2026-10-24 08:00'); // Friday daytime
  assert.equal(warrantyEnd('2028-02-29', 12), '2029-02-27'); assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
});
// tests/unit/inst-csv.test.mjs
test('csvCell: every risky start is made safe; quotes doubled', () => {
  for (const s of ['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx']) assert.equal(csvCell(s), `"'${s.replace(/"/g, '""')}"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""'); assert.equal(csvCell('عيادة'), '"عيادة"');
});
```

The visit's local day half of RF5 is pinned in Task 11 (`visit_day` test) and by `tests/unit/inst-section.test.mjs` › `no UTC day in the Installation section` (Task 10).

- [ ] **Step 2: Write the failing API tests** (`tests/api/inst-reminders.test.mjs`, dates backdated through `withDb`, `runJob(admin, 'inst_morning', '<date>T07:05:00')` on a Saturday–Thursday date).

```js
test('one warranty alert per clinic per morning, never twice for the same end date, again after an extension', async () => {
  await runJob(admin, 'inst_morning', SAT); await runJob(admin, 'inst_morning', SUN);
  const t = `Warranties ending within 30 days at Capital Dental: Planmeca OPG (${END1}), Melag Vacuklav (${END2})`;
  for (const who of ['t1', 't2', 'mona', 'admin', 'ceo']) assert.equal(notes(d, ids[who], t).length, 1, who);
  extend(w1, 60); await runJob(admin, 'inst_morning', MON);
  assert.equal(alertsFor(CAPITAL).length, 2);
});
test('answering clears the banner for everyone; an engineer\'s "Reviewed" tells the coordinator and the CEO with the reason', async () => {
  await t1.req('POST', `/api/inst/alerts/${a}/handle`, { outcome: 'reviewed', note: 'Agent will inspect' });
  for (const who of ['t2', 'admin', 'ceo']) assert.equal(major(ids[who], 'inst_alert', a), 0, who);
  assert.equal(notes(d, ids.ceo, 'Warranty alert reviewed by Tarek (Installation): Capital Dental')[0].body, 'Agent will inspect');
});
test('a check booked from an alert carries Check before = the day before the earliest end', async () => {
  const r = await t1.req('POST', `/api/inst/alerts/${a}/handle`, { outcome: 'book_check' });
  assert.deepEqual([job(r.json.job_id).kind, job(r.json.job_id).due_by, job(r.json.job_id).due_reason], ['warranty_check', dayBefore(EARLIEST_END), 'warranty_end']);
});
test('the final reminder goes once to the coordinator; an alert whose devices all left the window closes by itself', async () => {
  await runJob(admin, 'inst_morning', SEVEN_DAYS_BEFORE_END); await runJob(admin, 'inst_morning', SIX_DAYS_BEFORE_END);
  assert.equal(notes(d, ids.admin, 'Warranty ends in 7 days, not answered: Nile Dental Center').length, 1);
  extend(wNile, 365); await runJob(admin, 'inst_morning', NEXT_MORNING);
  assert.deepEqual([alert(aNile).status, alert(aNile).outcome], ['auto_closed', 'auto_closed']);
});
test('service reminders: once per due date, per clinic, normal, never urgent', async () => {
  await runJob(admin, 'inst_morning', SAT); await runJob(admin, 'inst_morning', SUN);
  const n = notes(d, ids.t1, 'Service due at Capital Dental: 3 devices'); assert.equal(n.length, 1); assert.notEqual(n[0].major, 1);
});
test('expected dates passed: once per date and per project, re-armed by a new date, never for a device on an open install job', async () => {
  await runJob(admin, 'inst_morning', SAT); await runJob(admin, 'inst_morning', SUN);
  assert.equal(notes(d, ids.t1, 'Nile Dental Center — Fit-out: 2 devices past their expected install date').length, 1);
  await t1.req('PATCH', `/api/inst/devices/${late1}`, { expected_install_date: YESTERDAY_OF(MON), base_updated_at: upd(late1) });
  await runJob(admin, 'inst_morning', MON); assert.equal(notes(d, ids.t1, 'Nile Dental Center — Fit-out: 1 device past their expected install date').length, 1);
  await t1.req('POST', `/api/inst/projects/${NILE}/plan-installation`, { device_ids: [late2] }); await runJob(admin, 'inst_morning', TUE);
  assert.ok(!(await admin.req('GET', '/api/inst/board')).json.needs.find((n) => n.key === 'expected_passed')?.items.some((i) => i.device_id === late2));
});
test('Friday: the morning job sends nothing; Saturday sends it once; catch-up runs once for today only', async () => {
  const ran = async (iso) => (await admin.req('POST', '/api/test/site-jobs', { tick: iso })).json.ran.filter((n) => n === 'inst_morning');
  assert.deepEqual(await ran(FRI_0705), []);
  assert.deepEqual(await ran(SAT_0705), ['inst_morning']);
  assert.deepEqual(await ran(SAT_1500), []);
});
test('the 12 h / 2 h reminders: once per waiting period, held back in quiet hours and on Friday, Clinic stopped only at night', async () => {
  backdateStatus(jNew, 13); await runJob(admin, 'inst_remind', '2026-10-21T21:00:00');
  assert.equal(notes(d, ids.t1, `No one has taken J-${jNew} for 12 hours`).length, 0);
  await runJob(admin, 'inst_remind', '2026-10-22T08:01:00');
  assert.equal(notes(d, ids.t1, `No one has taken J-${jNew} for 12 hours`).length, 1);
  await runJob(admin, 'inst_remind', '2026-10-22T09:00:00');
  assert.equal(notes(d, ids.t1, `No one has taken J-${jNew} for 12 hours`).length, 1);
  backdateStatus(jStopped, 3); await runJob(admin, 'inst_remind', '2026-10-23T09:00:00'); // Friday daytime
  assert.equal(notes(d, ids.t1, `No one has taken J-${jStopped} for 2 hours`).length, 1);
});
test('approved not booked: the coordinator reminded; for Clinic stopped the CEO hears "You can book J-n as a stand-in"', async () => {
  backdateStatus(jApprovedStopped, 3); await runJob(admin, 'inst_remind', WED_1000);
  assert.equal(notes(d, ids.admin, `Not booked for 2 hours: J-${jApprovedStopped}`)[0].major, 1);
  const c = notes(d, ids.ceo, `You can book J-${jApprovedStopped} as a stand-in`); assert.equal(c.length, 1); assert.notEqual(c[0].major, 1);
  assert.equal(notes(d, ids.admin, `Book the visit: J-${jApprovedStopped}`).filter((n) => n.read === 0).length, 0); // the earlier alert of the same entity was read first (R1)
});
test('a reminder clears only its own earlier alert; an unsafe-device alert on the same job survives', async () => {
  // job with an unread urgent inst_device alert (left switched off) and an approved plan not booked for 13 h
  await runJob(admin, 'inst_remind', WED_1000);
  assert.equal(major(ids.admin, 'inst_device', unsafeDevice), 1);
});
test('the noise budget: about 40 clinics, nobody gets the same alert twice, never one per device, no urgent alert for routine service', async () => {
  // fixture: 40 clinics × 3 devices, half with warranties ending, all due for service
  await runJob(admin, 'inst_morning', SAT); await runJob(admin, 'inst_morning', SAT);
  const rows = sql(d, (x) => x.prepare(`SELECT user_id, title, major FROM notifications WHERE type IN ('inst_warranty','inst_service')`).all());
  assert.equal(new Set(rows.map((r) => r.user_id + '|' + r.title)).size, rows.length);
  assert.ok(rows.filter((r) => r.title.startsWith('Service due')).every((r) => r.major !== 1));
  assert.ok(rows.filter((r) => r.title.startsWith('Warranties ending')).length <= 40 * 5);
});
test('Warranties & service: windows, voided and removed left out, start date missing listed apart; the CSV starts with a BOM and is formula-safe; each download is logged', async () => {
  const r = await t1.req('GET', '/api/inst/due.csv?type=warranty&within=30&group=clinic');
  assert.equal(r.text.charCodeAt(0), 0xfeff); assert.ok(!/\n=|,=/.test(r.text));
  assert.ok(sql(d, (x) => x.prepare(`SELECT 1 FROM activity WHERE action='inst_due_csv'`).get()));
});
test('a test copy without QA runs the morning job by itself (acceptance 7)', async () => { /* startDemo({ testCopy:true, args:['--demo','--inst-demo'] }) without DENTFLOW_QA; logs include "  Scheduler: on (every 60 s)" and SCHED_JOBS lists inst_morning via a start-up log line "  Scheduler jobs: cleanup, inst_morning" */ });
```

- [ ] **Step 3: Run** the three files. Expected: FAIL.
- [ ] **Step 4: Implement** the Produces list; Warranties & service page (5.14) with Group by Clinic | Project and the per-group buttons.
- [ ] **Step 5: Run** the files, `tests/api/sweep-reminders.test.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): morning job, reminders with quiet hours, Warranties & service page and CSV"`.

---

### Task 15: Old-device import (`.xlsx` via `node:zlib`, and CSV)

**Spec:** R-11; §4.4 `inst_imports`, rows, layouts; §4.8 Import rows; §5.15; §7.7; §8 (all); §12.4 risks 3 and 5; §14.8.

**Files:**
- Modify: `server.js` (`// >>> inst-xlsx` … `// <<< inst-xlsx` reader block; import routes)
- Create: `public/js/inst-import.js`, `tests/helpers/xlsx-writer.mjs`
- Test: `tests/unit/inst-xlsx.test.mjs`, `tests/api/inst-import.test.mjs`

**Interfaces:**
- Consumes: Task 6 `validateDevice`/`validateWarranty` in `import` mode, `possibleClinics`, `serialKey`, `westernDigits`, Task 14 alert functions (quiet alerts), `csvCell`.
- Produces:
  - Reader block (pure, unit-tested from source): `readXlsx(buf: Buffer, {maxEntries: 2000, maxTotal: 50 * 1048576}): {sheets: [{name, rows: string[][] /* raw cell text */, merges: string[], date1904: boolean, dateCells: Set<string>}]}` — central directory only, zip64 refused, `inflateRawSync` with `maxOutputLength` per entry, `<!DOCTYPE` refused, shared and inline strings, numbers as their shortest exact text, booleans, a formula's cached value (none → cell error), date styles from `styles.xml`; `readCsv(buf): {rows, encoding: 'utf-8'|'windows-1256', delimiter}` (BOM removed; `new TextDecoder('utf-8', {fatal:true})`, else `windows-1256`); `excelDate(serial: number, date1904: boolean): string` (1900 leap-year bug at serial 60, 1904 system); `parseMonths(text): number|null` ("2 years", "24 months", "سنتين", "سنة", "18 شهر"); `columnDateOrder(values: string[]): 'dmy'|'mdy'|'conflict'|'none'`; `READER_VERSION = 1`. Errors: `.xls` and encrypted (`D0 CF 11 E0`) → "Save it as Excel Workbook (.xlsx) or CSV UTF-8 and upload again." / "Save the file without a password."; `.xlsm` → "Macro workbooks are not accepted. Save it as Excel Workbook (.xlsx)."; damaged → "This file could not be read. Save it again from Excel and upload it."
  - `INST_IMPORT_FIELDS` (the field list of §8.3), `HEADER_SYNONYMS` (English and Arabic of §8.3), `VALUE_MAPS` (categories, statuses, suppliers of §8.3), `checkImport(imp, file): {rows: Array<{row_no, raw, parsed, result, messages, clinic_ref, device_id}>, totals}`, `previewToken(imp)` (sha256 of §14.8), `commitImport(imp, user)`, `undoImport(imp, user, reason, includeIds)`.
  - Routes (spec §4.8 Import): `POST /api/inst/imports` (raw, ≤ 10 MB, `.xlsx` or `.csv`; stored as an Installation paper with an `inst_links` row `entity_type='import'`), `PATCH /api/inst/imports/:id` (`{sheet, header_row, mapping, options, clinic_decisions, encoding_ok?}`; clears the token), `POST …/check`, `GET …/rows`, `GET …/check.csv`, `POST …/commit` (Over, **Idem**), `POST …/undo` (Over), `POST …/abandon`, `GET /api/inst/imports`, `GET/POST/PATCH /api/inst/import-layouts`.
  - `tests/helpers/xlsx-writer.mjs`: `xlsx({sheets: [{name, rows, merges?, styles?}], date1904?, sharedStrings?: boolean, doctype?: boolean}): Buffer` (a tiny STORE/DEFLATE zip writer with `zlib.deflateRawSync`), `csv(rows, {delimiter, encoding})`, `zipBomb()`, `oleHeader()`.

- [ ] **Step 1: Write the failing unit tests** (`tests/unit/inst-xlsx.test.mjs`):

```js
test('shared and inline strings, numbers, booleans, a formula\'s cached value; a formula with none is a cell error', () => {});
test('dates: date-styled serials, the 1904 system, the serial-60 bug', () => {
  assert.equal(excelDate(45000, false), '2023-03-15'); assert.equal(excelDate(61, false), '1900-03-01'); assert.equal(excelDate(0, true), '1904-01-01');
});
test('merged cells are noted for fill-down; Arabic headers and Arabic-Indic digits are read', () => {});
test('a zip bomb, DOCTYPE, .xls, .xlsm and an encrypted file are refused with their messages', () => {});
test('RF3 Excel quirks: serials, empty rows and mixed date cells', () => {
  const buf = xlsx({ sheets: [{ name: 'Old', rows: [['Clinic', 'S/N', 'Install date'], ['Capital', 123456789012, 45000], ['Capital', '00123', '15/3/2023'], ['Capital', '1.23456789012E+11', 45001], ...emptyStyledRows(20000)] }] });
  const s = readXlsx(buf).sheets[0];
  assert.deepEqual(s.rows.slice(1, 4).map((r) => r[1]), ['123456789012', '00123', '123456789012']);
  assert.equal(dataRows(s.rows).length, 4); // the 20,000 styled empty rows never count
  assert.deepEqual(s.rows.slice(1, 3).map((r) => r[2]), ['45000', '15/3/2023']);
  assert.equal(columnDateOrder(['15/3/2023', '3/4/2023']), 'dmy');
  assert.equal(columnDateOrder(['15/3/2023', '3/14/2023']), 'conflict');
});
test('more than 15 significant digits in a numeric serial warns "Serial looks rounded by Excel — check it on site"', () => {});
test('parseMonths: "2 years", "24 months", "سنتين", "سنة", "18 شهر"', () => {
  assert.deepEqual(['2 years', '24 months', 'سنتين', 'سنة', '18 شهر'].map(parseMonths), [24, 24, 24, 12, 18]);
});
```

- [ ] **Step 2: Write the failing API tests** (`tests/api/inst-import.test.mjs`).

```js
test('the check writes nothing to the register', async () => {
  const before = registerCounts(); await uploadMapCheck(t1, sample()); assert.deepEqual(registerCounts(), before);
});
test('a sheet with no room, model or status column checks with warnings and defaults, not errors', async () => {
  const c = await uploadMapCheck(t1, xlsx({ sheets: [{ name: 'S', rows: [['Clinic', 'Doctor', 'Category', 'Brand', 'S/N'], ['Capital Dental', 'Dr Hany', 'كرسي', 'Sirona', 'X1']] }] }));
  assert.equal(c.totals.errors, 0); assert.deepEqual(c.rows[0].messages.sort(), ['Model missing — fill it in when checked on site', 'Room missing — saved as Other', 'Status missing — saved as In use']);
  assert.equal(c.rows[0].parsed.category, 'chair_unit');
});
test('row errors: no clinic, none of category/brand/model, an impossible date, an end before its start', async () => {
  const c = await uploadMapCheck(t1, badRows());
  assert.deepEqual(c.rows.filter((r) => r.result === 'error').map((r) => r.messages[0]), [
    'Row 2: no clinic name', 'Row 3: nothing says what the device is', "Row 4: install date '31/02/2023' is not a real date", 'Row 5: warranty end is before its start']);
});
test('a Windows-1256 Arabic CSV is detected and shown for confirmation, never read as UTF-8; "No" refuses it with the plain message', async () => {
  const up = await upload(t1, 'old.csv', csv(ARABIC_ROWS, { encoding: 'windows-1256' }));
  assert.equal(up.json.status, 'needs_confirm'); assert.equal(up.json.preview[1][0], 'عيادة النيل');
  const no = await t1.req('PATCH', `/api/inst/imports/${up.json.id}`, { encoding_ok: false });
  assert.equal(no.json.message, 'Please save the file as Excel Workbook (.xlsx), or as CSV UTF-8 (Save As → CSV UTF-8), and upload it again.');
});
test('only the coordinator or the CEO import; problem rows need the tick; a mapping change after the check clears the token', async () => {
  assert.equal((await commit(t1, imp)).status, 403);
  assert.equal((await commit(admin, imp, { leave_out_problem_rows: false })).json.error, 'Tick "Import the 214 good rows and leave the 11 problem rows out", or fix the sheet.'.replace('214', String(good)).replace('11', String(bad)));
  await t1.req('PATCH', `/api/inst/imports/${imp}`, { mapping: { ...map, room: 'ignore' } });
  assert.equal((await commit(admin, imp)).json.error, 'Run the check again.');
});
test('commit exactly once under 20 parallel requests; a stale register → 409 and nothing written', async () => {
  const k = uuid(); const all = await Promise.all(Array.from({ length: 20 }, () => commit(admin, imp, {}, k)));
  assert.equal(new Set(all.map((r) => JSON.stringify(r.json))).size, 1); assert.equal(importedDevices(imp), good);
  // second import: after the check, add a device with one of its serials → commit 409 "Something changed since the check. Run the check again."
});
test('never overwrite: a matched device gets only empty fields filled, each difference listed', async () => {
  // register device: serial X9, install_date 2021-03-01, invoice_no '' ; sheet row: X9, install 03/01/2021, invoice INV-7
  const c = await uploadMapCheck(t1, matchSheet());
  assert.equal(c.rows[0].result, 'match'); assert.ok(c.rows[0].messages.includes('Kept Roots value 01/03/2021; sheet says 03/01/2021'));
  await commit(admin, c.id);
  assert.deepEqual([dev(x9).install_date, dev(x9).invoice_no], ['2021-03-01', 'INV-7']);
  assert.deepEqual(JSON.parse(importRow(c.id, 2).filled), { invoice_no: { old: '', new: 'INV-7' } });
});
test('import quiet alerts and one summary to the engineers, the coordinator and the CEO (not the importer)', async () => {
  assert.equal(notes(d, ids.t1, summaryTitle).length, 1); assert.equal(notes(d, ids.admin, summaryTitle).length, 0);
  assert.ok(alertsOf(imp).every((a) => a.silent === 1));
});
test('undo voids untouched rows only, restores a filled field only if unchanged and lists the kept ones, never voids a device with an open job', async () => {
  // edit one imported device's room; fill-in field changed on a matched device; an open job on another imported device
  const r = await admin.req('POST', `/api/inst/imports/${imp}/undo`, { reason: 'Wrong sheet' });
  assert.ok(r.json.kept.some((k) => /^Kept: install date changed by Tarek \(Installation\) on \d{2}\/\d{2}$/.test(k)));
  assert.equal(dev(touched).voided_at, null); assert.ok(dev(untouched).voided_at); assert.equal(dev(onJob).voided_at, null);
});
test('project name: matched only among projects linked to the row\'s clinic; two matches → "choose"', async () => {
  const c = await uploadMapCheck(t1, projectSheet()); // rows naming "Nile Dental Center — Fit-out", an Accounting project name, and a name two linked projects share
  assert.equal(c.rows[0].parsed.project_id, NILE);
  assert.equal(c.rows[1].parsed.project_id, null); assert.ok(c.rows[1].messages.includes('Row 3: project not found among this clinic\'s projects'));
  assert.equal(c.rows[2].result, 'error'); assert.ok(c.rows[2].messages.includes('Row 4: two projects match — choose one'));
});
test('saved layouts: the next sheet with the same header row maps itself', async () => {
  const first = await uploadMapCheck(t1, sample(), { saveLayout: 'Old clinics 2024' });
  const up = await upload(t1, 'second.xlsx', sample({ rows: 3 }));
  assert.equal(up.json.layout_message, "Matched your saved layout 'Old clinics 2024'");
  assert.deepEqual(up.json.mapping, first.mapping);
});
```

- [ ] **Step 3: Run** both files. Expected: FAIL.
- [ ] **Step 4: Implement** the Produces list. Limits: 10 MB, 5,000 data rows ("This sheet has more than 5,000 rows. Split it and import each part."), 60 columns. Commit writes clinics (`check_details=1`), devices (`source='import'`, unverified), warranties, filled fields (`filled` JSON), one `imported` history line per device ("Imported from <file>, row <n>"), quiet alerts (`silent=1`), service marks, one activity row and the summary `Imported ${n} devices at ${k} clinics: ${a} warranties end within ${days} days (${c} clinics), ${o} devices are overdue for service, ${m} warranties have no start date and will not alert until it is filled in.`; undo needs a reason; `Import undone: ${file} — ${reason}` to the engineers, the coordinator and the CEO except the actor.
- [ ] **Step 5: Screens** (`inst-import.js`, 5.15): Upload → Choose sheet and header row → Match columns (synonyms, fixed values, "Not in this sheet: …", fill-down, value maps, per-column date order with three converted examples) → Check (totals, table by result, **Download the check (CSV)**) → Import; Imports history with **Undo this import**.
- [ ] **Step 6: Run** both files and the 1.2 suite. Expected: PASS.
- [ ] **Step 7: Commit** — `git commit -m "feat(installation): old-device import — node:zlib xlsx and CSV, dry-run check, exactly-once commit, compare-and-set undo"`.

---

### Task 16: Board, Overview tile and print view

**Spec:** §5.16, §5.20, §5.21, §11.3 1.2 change 12, §14.5 Board and tile, Print.

**Files:**
- Modify: `server.js` (`GET /api/inst/board`, `GET /api/inst/print`; `GET /api/overview` gains `inst` when `instOn()`; workspace counts), `public/js/installation.js`, `public/js/overview.js`, `public/js/inst-register.js` (print view), `public/css/installation.css` (`@media print`)
- Test: `tests/api/inst-board.test.mjs`, `tests/browser/inst-board.check.mjs`

**Interfaces:**
- Consumes: everything above.
- Produces: `instTopNumbers(): {open_jobs, waiting_approval, visits_week, warranties_ending, service_due, site_visits_due}` (one function for the board and the tile); `instNeedsYou(user): Array<{key, label, count, items}>` with every list of §5.16 (Needs you) that exists in 1.6 (R-7, R-8, R-10 lists dropped); `GET /api/inst/board` (Over); `GET /api/overview` → `inst: instTopNumbers()` only when `instOn()` and `seesOverview(user)`; `GET /api/inst/print?clinic=ID | ?project=ID` (Eng, Over; `canSeeInstProject` for a project).

- [ ] **Step 1: Write the failing tests.**

```js
test('the top numbers are the same on the board and the Overview tile', async () => {
  const b = (await admin.req('GET', '/api/inst/board')).json.top, o = (await admin.req('GET', '/api/overview')).json.inst;
  assert.deepEqual(o, b); assert.deepEqual(Object.keys(b).sort(), ['open_jobs','service_due','site_visits_due','visits_week','waiting_approval','warranties_ending']);
});
test('the CEO sees the tile only with ceo_overview on; with the tools off there is no tile', async () => {
  assert.equal((await ceo.req('GET', '/api/overview')).status, 403);
  await admin.req('PATCH', '/api/settings', { ceo_overview: '1' }); assert.ok((await ceo.req('GET', '/api/overview')).json.inst);
  await admin.req('PATCH', `/api/departments/${INST}`, { modules: modsWithout(INST, 'inst_jobs', 'inst_register') });
  assert.equal((await admin.req('GET', '/api/overview')).json.inst, undefined);
});
test('Needs you lists: plans to approve, approved to book, visits without sign-off, closed without sign-off (30 days), sign-offs to check, parts outside the plan, warranties with no start date, Visit by passed in red, Expected dates passed, possible duplicates, imports waiting', async () => {
  const keys = (await admin.req('GET', '/api/inst/board')).json.needs.map((n) => n.key);
  for (const k of ['plans_to_approve','to_book','unsigned_visits','closed_unsigned','signoffs_to_check','parts_outside_plan','no_start_date','visit_by_passed','expected_passed','possible_duplicates','imports_waiting']) assert.ok(keys.includes(k), k);
});
test('a warranty check not booked 7 days before Check before is red; "emails off" appears after a rollback-style save', async () => {
  backdateDueBy(checkJob, 6); const n = (await admin.req('GET', '/api/inst/board')).json.needs.find((x) => x.key === 'check_before_not_booked');
  assert.ok(n.items.some((i) => i.job_id === checkJob && i.tone === 'red'));
  await admin.req('PATCH', '/api/settings', { email_types: 'requests,problems' });
  assert.ok((await admin.req('GET', '/api/inst/board')).json.needs.some((x) => x.label === 'Service & warranty emails are switched off — switch them back on?'));
});
test('board and print are refused to engineers (board) and to other departments (both)', async () => {
  assert.equal((await t1.req('GET', '/api/inst/board')).status, 403);
  assert.equal((await acc.req('GET', `/api/inst/print?clinic=${c1}`)).status, 403);
});
test('print view: devices with full details, warranties, expected and actual dates, jobs and who signed (name and role)', async () => {
  const p = (await t1.req('GET', `/api/inst/print?clinic=${CAPITAL}`)).json;
  assert.deepEqual(Object.keys(p).sort(), ['clinic', 'devices', 'jobs', 'projects']);
  assert.ok(p.devices.every((x) => 'warranties' in x && 'expected_install_date' in x && 'install_date' in x && 'service_history' in x));
  assert.ok(p.jobs.some((j) => j.visits.some((v) => v.signed_by === 'Dr Hany Fawzy (doctor)')));
});
```

Browser (`tests/browser/inst-board.check.mjs`): `board at 1440 px: each line opens a side panel; gold "New service call" only`; `print view uses the print layout (emulated print media): no menu, no buttons`; `Overview tile numbers open their filters`.

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the files and the 1.2 suite (`tests/qa/05-check.mjs` for the Overview). Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(installation): board, Overview tile, print view"`.

---

### Task 17: Phones offline — outbox, pack, service worker

**Spec:** §4.9 (waiting phone items, with R-4), §10 (all), §11.3 Site changes 2, 4, 8, §14.10; Site §17.9 (all); R-15.

**Files:**
- Create: `public/js/offline.js`, `public/js/photo.js`
- Modify: `server.js` (`GET /sw.js`; `GET /api/site/pack` with the Installation branch; `GET /api/me` gains `offline_app`; `X-DentFlow-Batch` grouping keyed by `clinic:<id>`), `public/js/installation.js`, `public/js/inst-visit.js`, `public/js/inst-register.js` (offline reads and "Needs signal"), `server-setup/check-assets.js` (SHELL entries exist with exact case; `/sw.js` is not a file in `public/`)
- Test: `tests/api/inst-pack.test.mjs`, `tests/browser/inst-offline.check.mjs`

**Interfaces:**
- Consumes: `idem`, `INST_PHOTOS`, the routes marked **Idem**.
- Produces:
  - `GET /sw.js` (Site §17.9.2: generated, `VERSION = '<APP_VERSION>-<hash>'`, `SHELL`, network-first while online, offline-shell cache-first, kill switch when `site_offline_app='0'`).
  - `/api/me` gains `offline_app: site_offline_app === '1' && isEngineer(u,'inst_jobs')` (Site 1.3 widens this to its tools); `features` is Task 4's.
  - `GET /api/site/pack` — `{}` for everyone but Installation engineers; for them §14.10 Pack (visits next 7 days, my checking jobs, open jobs short list, engineers, compact clinic and device index, constants: statement versions, categories, outcomes, roles, units, photo minimums, people names for the signer check); weak ETag, `If-None-Match` → 304; above ~2 MB only the clinics of my jobs and visits.
  - `offline.js`: `enqueue(kind, method, path, body, photos, opts: {clinic_id, scope, depends_on, label}): Promise<itemId>` with kinds `inst_job_new, inst_plan, inst_msg, inst_visit_start, inst_visit_report, inst_visit_signoff, inst_visit_note, inst_visit_could_not, inst_device_new, inst_device_verify, inst_device_note`; IndexedDB `dentflow-offline` **version 1** (R-15) stores `outbox`, `photos`, `packs`, `sent`, `meta`; photo items carry `photoPath = /api/inst/photos?clinic=<id>&step=…&source=…` and `scope = 'clinic:<id>'`; sending protocol and answer classification of Site §17.9.4; status chip "All sent" / "Offline" / "N waiting to send" / "Sign in to send N items"; re-queue of `attention` items whose status was 404 or "Unknown endpoint." once `/api/me.features` includes `'inst'`; `navigator.storage.persist()`; storage cap `min(250 MB, 0.5 × quota)` with the 80% warning.
  - `photo.js`: `shrink(file): {data, thumb, w, h, mime, compressed, exif_taken_at}` (1600 px long edge JPEG 0.72, thumb 320 px; EXIF `DateTimeOriginal` read first, then dropped).
  - Conflict answers of §6.13 as `{already}` replies or 409s with the plain messages: "Needs your attention: <name> is checking this job", "This clinic was removed — ask the coordinator", "Another version of this plan is waiting for approval.".
  - Batch grouping (Site §17.7, keyed by entity scope `clinic:<id>` or `project:<id>`, R-1): items carrying the same `X-DentFlow-Batch` within the window (`INST_BATCH_MS`, default 20000, clamped 100–60000, QA tests use 300) give one notification per recipient and scope, e.g. `Tarek (Installation) opened 3 jobs himself: Capital Dental`; pending groups are flushed by the shutdown handler.
  - Signing out with unsent items shows a warning listing them; the iPhone Home Screen tip and the persistent-storage request as in Site 1.3.

- [ ] **Step 1: Write the failing API tests** (`tests/api/inst-pack.test.mjs`).

```js
test('the pack is empty for everyone but Installation engineers', async () => {
  for (const c of [slead, acc, rec]) assert.deepEqual((await c.req('GET', '/api/site/pack')).json, {});
});
test('an engineer\'s pack holds the listed parts only, and a second call with its ETag answers 304', async () => {
  const r = await t1.req('GET', '/api/site/pack');
  assert.deepEqual(Object.keys(r.json.inst).sort(), ['checking','clinics','constants','devices','engineers','open_jobs','people_names','visits']);
  assert.equal((await t1.req('GET', '/api/site/pack', undefined, { headers: { 'if-none-match': r.headers.get('etag') } })).status, 304);
});
test('/api/me: features and offline_app', async () => {
  assert.deepEqual((await t1.req('GET', '/api/me')).json.features, ['inst']); assert.equal((await t1.req('GET', '/api/me')).json.offline_app, true);
  assert.equal((await slead.req('GET', '/api/me')).json.offline_app, false);
});
test('/sw.js: generated with a version and the shell list; the kill switch when the offline app is off', async () => {
  const r = await t1.req('GET', '/sw.js'); assert.match(r.text, /const VERSION = '1\.2\.0-[0-9a-f]{12}'/);
  await admin.req('PUT', '/api/inst/settings', { site_offline_app: '0' });
  assert.match((await t1.req('GET', '/sw.js')).text, /unregister\(\)/);
});
test('a report sent while its start is still waiting also counts as the start; items in one batch notify once per clinic', async () => {
  const r = await report(t1, bookedVisit, signed()); // no start item was ever received
  assert.equal(r.status, 200); assert.equal(visit(bookedVisit).status, 'done'); assert.ok(visit(bookedVisit).started_at);
  const batch = uuid();
  for (let i = 0; i < 3; i++) await t1.req('POST', '/api/inst/jobs', { ...CALL, clinic_id: c1, asks: ['Call ' + i] }, { headers: { 'idempotency-key': uuid(), 'x-dentflow-batch': batch } });
  await wait(BATCH_FLUSH_MS); // the server's grouping window, lowered in QA by INST_BATCH_MS=300
  assert.equal(notes(d, ids.admin, 'Tarek (Installation) opened 3 jobs himself: Capital Dental').length, 1);
});
```

- [ ] **Step 2: Write the failing browser check** (`tests/browser/inst-offline.check.mjs`, DevTools network emulation through `cdp.mjs`):

```text
test 'cold open offline: after one online visit the Jobs tab and a booked job open with no network'
test 'airplane-mode script: a report with 8 photos, 2 parts, a request added on site and an Arabic doctor sign-off; a device with a nameplate photo; a check site visit with 2 points and no sign-off; an install visit with one Installed, one Not installed and the hand-over sign-off — then online: every item arrives exactly once (server rows counted)'
test 'the signal drops in the middle of a photo upload; the item still arrives once'
test 'the sign-in expires while offline: sending pauses and resumes for the same person only'
test 'a colleague finished the job meanwhile: the report is kept as "needs decision" and the phone shows "Kept as history — the coordinator will look at it"'
test 'an item answered 404 during a rollback is re-queued once /api/me reports features ["inst"]'
test 'offline buttons that need signal are greyed with "Needs signal — …"'
```

- [ ] **Step 3: Run** both. Expected: FAIL.
- [ ] **Step 4: Implement** the Produces list; move Task 11's localStorage progress into the outbox; register the service worker only when `isSecureContext && 'serviceWorker' in navigator && S.me.offline_app`; add `worker-src 'self'` to `CSP_REPORT_ONLY`.
- [ ] **Step 5: Run** both files, `node server-setup/check-assets.js`, `tests/api/static-files.test.mjs`, `tests/browser/smoke.check.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 6: Commit** — `git commit -m "feat(installation): offline outbox, pack, service worker (Site names, IndexedDB v1)"`.

---

### Task 18: Setup → Installation, the Devices drawer tab and the Papers lists in the browser

**Spec:** §5.17 (R-2, R-3, R-7, R-8, R-9 deltas), §5.19, §5.22, §11.3 1.2 change 8 (Setup → Email list), §12.2 T14.

**Files:**
- Modify: `public/js/setup.js` (new tab "Installation"; Departments & tools shows the three tools and the one-department refusal; the "tools switched off" and "emails switched off" offers), `public/js/inst-register.js` (Setup tab body; Devices drawer tab for Installation's own projects when `inst_register` is on; "Clinic & device papers" list on Installation's Papers tab), `public/js/projects.js` (drawer tab hook)
- Test: `tests/browser/inst-setup.check.mjs`

**Interfaces:**
- Consumes: `GET/PUT /api/inst/settings`, `GET /api/inst/stage-choices`, `GET/PUT /api/inst/categories`, `restore-tools`, `restore-email`, `GET /api/inst/papers`.
- Produces: Setup → Installation sections exactly as §5.17 minus the R-7/R-8/R-9 switches: **Project site visits** (Visit 1 "happens at the project's start", name, Check/Install pre-selected Check; Visit 2 "happens after: [stage per template]" pre-selecting the two "MEP rough-in" items, "No visit 2 for this template", extra names pre-filled `MEP rough-in`, name, Check/Install pre-selected Check; the preview line `Applies to N projects in progress. M of them have already started; they will be listed on the board for you to decide. No visit is created for them automatically.`; visit departments, Coming up %, **Site visits need approval**, **Visit 1 "Visit by"**), **Warranties**, **Service**, **Sign-off** ("Only the doctor signs" read-only line; **Who may close a job without sign-off**, CEO only), **Urgent**, **Quiet hours** (working days shown read-only: "Saturday to Thursday"), **Minimum photos**, **Morning check time**, **Offline app on phones**, **Device categories**, read-only statements; gold **Save**.

- [ ] **Step 1: Write the failing browser checks.**

```text
test 'Setup → Installation: Not chosen yet until saved; the preview line counts started projects; Save tells the other oversight person'
test 'Setup → Email: a save keeps service and site_digest (1.2 list + the new box)'
test 'Setup → Departments & tools: a second department for Jobs is refused with "Jobs and Clinics & devices can be on in one department only."'
test 'after a rollback-style save, Setup shows "Installation tools are switched off for every department — switch them back on?" and the button restores them'
test 'Devices drawer tab on an Installation project, shown only with Clinics & devices on'
test 'Installation Papers tab: own papers listed, "Clinic & device papers" page by page'
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the file, `tests/browser/setup.check.mjs`, `tests/browser/papers.check.mjs`, then the 1.2 suite. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(installation): Setup → Installation, Devices drawer tab, Clinic & device papers"`.

---

### Task 19: Permission matrix, every screen at every width, double taps

**Spec:** §1.4 item 7, §3 (all), §9.1, §12.3 items 2, 5, 9; §12.4 risk 4; global Review Focus items 1, 2, 4, 5.

**Files:**
- Test: `tests/api/inst-permissions.test.mjs`, `tests/browser/inst-screens.check.mjs` (completed)
- Modify: only the code a failing case points at (each fix in its own commit with the case named)

**Interfaces:**
- Consumes: every route above.
- Produces: a route table `ROUTES` in the test (method, path builder, tool) and a role table `ROLES = ['t1','t2','rec','recOff','slead','smem','acc','mkt','admin','ceo']` (`recOff` = a Reception person with `inst_intake` switched off), with the expected answer per cell taken from §3.2.

- [ ] **Step 1: Write the failing tests.**

```js
test('every new route × every role answers as §3.2 says', async () => {
  for (const r of ROUTES) for (const who of ROLES) assert.equal(await call(r, who), expected(r, who), `${r.method} ${r.path} as ${who}`);
});
test('a tool switched off → 403 on its routes, for engineers and Reception alike', async () => {
  await admin.req('PATCH', `/api/departments/${RECEPTION}`, { modules: modsWithout(RECEPTION, 'inst_intake') });
  for (const [m, p] of [['GET', '/api/inst/calls'], ['GET', '/api/inst/lookup?q=capital'], ['POST', '/api/inst/jobs']]) assert.equal((await rec.req(m, p, m === 'POST' ? CALL : undefined)).status, 403, p);
  await admin.req('PATCH', `/api/departments/${INST}`, { modules: modsWithout(INST, 'inst_register') });
  assert.equal((await t1.req('GET', `/api/inst/devices/${d1}`)).status, 403);
});
test('linkGate drops notifications for people who cannot open them', async () => {
  // a notify() to [acc, t1] with an inst_jobs link reaches t1 only
  const j = await mkCall(admin, { clinic_id: c1 });
  assert.equal(sql(d, (x) => x.prepare(`SELECT COUNT(*) n FROM notifications WHERE entity_type='inst_job' AND entity_id=? AND user_id IN (?,?,?)`).get(j, ids.acc, ids.slead, ids.mkt).n), 0);
});
test('summary views contain only the listed fields: Reception\'s call, Site\'s tag, Installation\'s project view', async () => {
  assert.deepEqual(Object.keys((await rec.req('GET', `/api/inst/jobs/${recJob}`)).json.call).sort(), CALL_KEYS);
  assert.deepEqual(Object.keys((await slead.req('GET', `/api/inst/project-tags?project=${NILE}`)).json).sort(), ['later_stage_ids', 'tags', 'visit1_pending']);
  assert.deepEqual(Object.keys((await t1.req('GET', `/api/inst/projects/${NILE}`)).json).sort(), PROJECT_KEYS);
});
test('as Reception: a linked quote → 403, a visit photo → 403, the thread leaves out internal messages, a declined call shows only "What to tell the doctor"', async () => {
  assert.equal((await rec.req('GET', `/api/files/${linkedQuote}/view`)).status, 403);
  assert.equal((await rec.req('GET', `/api/inst/photos/${visitPhoto}/view`)).status, 403);
  assert.ok((await rec.req('GET', `/api/inst/jobs/${recJob}`)).json.msgs.every((m) => m.audience === 'sender'));
  const c = (await rec.req('GET', `/api/inst/jobs/${declinedRecJob}`)).json.call; assert.equal(c.sender_note, 'Please call the agent.');
  assert.ok(!JSON.stringify(c).includes(DECLINE_REASON));
});
test('Installation: 403 on GET /api/projects/:id for Site projects; papers of visit-department projects open read-only (R-6); other departments\' papers 403', async () => {
  assert.equal((await t1.req('GET', `/api/projects/${NILE}`)).status, 403);
  assert.equal((await t1.req('GET', `/api/files/${nileQuote}/view`)).status, 200);
  assert.equal((await t1.req('GET', `/api/files/${designPaper}/view`)).status, 403);
});
test('each urgent alert survives decisions on other entities: an unsafe-device alert survives a plan approval and the job closing', async () => {
  await decide(ceo, changePlan, { decision: 'approve' }); await admin.req('POST', `/api/inst/jobs/${unsafeJob}/close`, { note: 'ok' });
  assert.equal(major(ids.admin, 'inst_device', unsafeDevice), 1);
});
test('Accounting, Marketing and Sales are refused on every Installation page and action', async () => {
  for (const who of [acc, mkt, sales]) for (const r of ROUTES) assert.ok([403, 404].includes(await call(r, who)), `${r.method} ${r.path}`);
});
```

Browser `tests/browser/inst-screens.check.mjs` (added): `every Installation screen for every role at 1440, 1280, 768, 390 and 360 px: zero console errors, zero CSP reports, no sideways scroll`; `Arabic doctor and clinic names in <bdi> without flipping the layout; 300-character names wrap`; `a double tap on every action (take, send plan, approve, book, start, save visit, sign, import, undo) gives one write and one set of notifications`; `the session ends while the visit report is open: "You were signed out." banner, nothing typed is lost`.

- [ ] **Step 2: Run.** Expected: FAIL on whatever is still missing.
- [ ] **Step 3: Fix** each failing cell surgically, one commit per fix (`fix(installation): <route> for <role> — <rule>`).
- [ ] **Step 4: Run** both files and the 1.2 suite. Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "test(installation): permission matrix, all widths, double taps"`.

---

### Task 20: Rollback to 1.2 (R1)

**Spec:** §4.9 (with R-4: "1.5" reads "1.2"), §12.2 T16, §12.3 item 4, global constraint R1.

**Files:**
- Create: `tests/tools/compat-1-2.mjs` (the `compat-1-1.mjs` pattern: `git archive 385db1e` into a temp folder)
- Modify: `server-setup/dbcheck.js` (files check includes `inst_photos.stored_name` and non-empty `thumb_name`, skipping `deleted_at` rows), `tools/check-after-update.bat` (the go-live `--ignore` list gains the new table names: `stage_templates`, `stage_template_items`, `idem_keys` and every `inst_*` table)

**Interfaces:**
- Consumes: everything.
- Produces: `compat-1-2.mjs` prints `COMPAT OK` only when every phase passed; exits 1 otherwise.

- [ ] **Step 1: Write the rollback script** with these phases, each asserting `dbcheck report D` → `RESULT: OK`:
  1. This branch `--demo --inst-demo` on temp folder D; an API smoke that creates a job through approval, booking, a signed report, an import and a site visit.
  2. Stop. 1.2.0 (`385db1e`) starts on D: every demo person signs in; its API suite subset (`requests`, `seen-by`, `major-alerts`, `typed-signature`, `papers-merge`, `phase-delivered`) passes against it; deleting a file, a Calls & visits row and a level works (`ON DELETE SET NULL`); a 1.2 Setup → Departments & tools save and a Setup → Email save run; "Mark all read" works with Installation banners present (they stay, as `major`, and opening the bell does not error); a project is created on 1.2.
  3. Stop. This branch starts on D again: the coordinator has the one "Installation tools are switched off for every department — switch them back on?" note and `email_off: true`; `restore-tools` and `restore-email` put both back; the project created on 1.2 has `armed_at` = its own `created_at`; a stage it finished on 1.2 is caught by the 07:00 safety net; a phone item queued while 1.2 ran (404) is delivered exactly once after the re-queue (API simulation: same `Idempotency-Key`).
  4. Start twice more: migrations change nothing (schema text identical).
- [ ] **Step 2: Run** `node tests/tools/compat-1-2.mjs`. Expected first run: FAIL until the dbcheck and any rollback gaps are fixed.
- [ ] **Step 3: Fix** what the script finds (surgical; one commit each).
- [ ] **Step 4: Run** it again, plus `node tests/tools/compat-1-1.mjs` and the 1.2 suite. Expected: `COMPAT OK` and PASS.
- [ ] **Step 5: Commit** — `git commit -m "test(installation): rollback to 1.2 on an upgraded database (compat-1-2)"`.

---

### Task 21: Documents, release and acceptance hand-over

**Spec:** §8.8, §10.7, §12.1 go-live checks, §12.2 T17–T18, §12.3; R-4, R-5, R-14.

**Files:**
- Modify: `README.md`, `UPDATE-HOW-TO.txt`, `DentFlow Guide.docx` (Installation chapter: the five steps, the sign-off, Add device, Warranties, "How to import your spreadsheets"), release notes, the go-live and rollback runbook lines, the PDPL list, `server.js` and `public/js/core.js` `APP_VERSION` (to the version the owner names at release), `tests/unit/readme-text.test.mjs` pins if the README wording it checks changes

- [ ] **Step 1: Runbook lines** (verbatim in UPDATE-HOW-TO and the go-live checklist): switch **Jobs** and **Clinics & devices** on for Installation Engineers and **Service calls** on for Admin & Reception in Setup → Departments & tools (R-5); enter the visit stages in Setup → Installation (MEP rough-in for visit 2, both templates) and save; change "Mona (Installation lead)" to member if the owner keeps "no lead"; the server time zone is Africa/Cairo; before rolling back: every engineer's phone shows **All sent**, switch **Offline app on phones** off, do not save Setup → Departments & tools or Setup → Email while on 1.2, use **Mark all read** for Installation banners; after acceptance remove the real spreadsheets from the test copy; the step-up list for 1.5 (`INST_STEP_UP`).
- [ ] **Step 2: Full re-test on Node 24**: the 1.2 suite, every `tests/api/inst-*.test.mjs`, every `tests/unit/inst-*.test.mjs`, the browser checks one file at a time, `node tests/tools/compat-1-2.mjs`, `node tests/tools/compat-1-1.mjs`. Expected: zero failures, zero server errors, zero console errors, zero CSP reports.
- [ ] **Step 3: Set `APP_VERSION`** to the release version in both files; `node server-setup/check-assets.js` passes; commit `release: Installation <version>`.
- [ ] **Step 4: Hand-over to the owner** (human steps, not automated): the real-phone script of §10.7 on Android and iPhone (zero duplicates, zero lost), the acceptance checklist (one line per section 5–10), the go-live checks of §12.1.
- [ ] **Step 5: Commit** — `git commit -m "docs(installation): README, Guide chapter, runbook lines, release notes"`.

---

## Appendix A — Where Installation touches Accounting (for the Accounting revision)

Installation moves no money in 1.6 and never reads or writes an `acc_*` table (pinned by `tests/unit/inst-section.test.mjs` › `the Installation section never reads or writes accounting tables`). The touch points are deliberately few, so Accounting can change under them:

| # | Touch point | Where | What Accounting may later do with it | Seam to keep stable |
|---|---|---|---|---|
| A1 | **Parts orders** | `POST /api/inst/jobs/:id/order-request` → `sendRequest()` to `instOrderDept()` (setting `inst_order_department`, default Admin & Reception; can be set to Accounting) | Turn the ordinary request into a purchase order in the ERP | `sendRequest(user, {from, to, title, details, urgency, project_id, tag}, opts)`, `inst_job_lines.request_id`, line `state` `to_order → ordered → in_hand` |
| A2 | **Parts used** | `inst_visit_parts` (`part`, `part_no`, `qty`, `unit`, `covered` = `warranty`/`contract`/`charged`/`goodwill`, `in_plan`) and plan part lines in `inst_job_lines` (`source` = `stock`/`to_order`/`agent`/`clinic`, `supplier`, `expected_date`) | Cost of parts per job, stock issues against 1212 Spare parts | Column names and code lists above; no prices are stored |
| A3 | **Who pays** | `inst_plans.cover` (`chargeable`, `mkroots_warranty`, `contract`, …), `price_note` (free text), `price_agreed` | Invoice chargeable visits to 4113 Maintenance and service revenue | `cover` code list; Installation never stores an amount |
| A4 | **Devices for inventory** | `inst_devices.item_code`, `serial`, `invoice_no`, `invoice_date`, `supplied_by`, `project_id` | Link devices to 1211 Medical devices inventory and the device customer accounts | Column names |
| A5 | **Cost centres** | None. Projects keep their existing cost centre from `ensureProjectCostCenter` (unchanged). Clinics without a project have none; the natural home is the existing sector centre "قطاع الأجهزة الطبية — Medical Devices" | Choose the cost centre per job (project centre when `project_id`, else the sector) | Accounting owns the mapping; Installation exposes `inst_jobs.project_id` and `inst_jobs.clinic_id` only |
| A6 | **Transport** | Visit dates, people and hours (`inst_visits`, `inst_visit_people`, `duration_hours`) | Allocate 5214 Transport, shipping and installation | Read-only use of these tables |

Any later Accounting screen that shows these values is Arabic when Arabic is chosen, with bilingual server messages `"<Arabic> — <English>"` and `DD/MM/YYYY` dates in `<bdi dir="ltr">`, per the global constraints.
