# Appendix A: verified bug list (2026-10-06)

Every item was reproduced on a disposable QA copy, then challenged by an independent reviewer. Verdicts: confirmed / partly (real but smaller than first reported). None were refuted. Line numbers refer to the v1.1 code that is live today.

## HTTP robustness

### A1 (confirmed, medium)

**In plain words:** If the browser holds one oddly formatted cookie, for example one left by another program on the same computer or address, DentFlow keeps showing the sign-in page and every sign-in fails with 'Something went wrong' until that person clears their browser cookies. This is unlikely to happen, but it fully locks that person out when it does.

**Root cause:** server.js:342 cookies() runs decodeURIComponent on every cookie value with no try/catch. It is called by currentUser() (server.js:346) for every matched API route at server.js:1724, before the public/auth check at 1725, and by /api/logout (server.js:432). A URIError from any cookie, even one that isn't DentFlow's, reaches the generic 500 at server.js:1733-1734. Static files (1715) and unknown endpoints (1721-1722) are unaffected. Cookies are shared across ports on the same host name (RFC 6265), and across subdomains for parent-domain cookies. Realistic triggers are another app on the same host that stores escape()-encoded values (common with Arabic text: %uXXXX), a raw '%', or a value cut off in the middle of an escape. Likelihood is low: live is reached by bare LAN IP (192.168.100.136:8080), and the planned Cloudflare domain's own cookies (CF_Authorization JWT, __cf_bm) contain no '%'. Impact when it happens is total: that browser cannot use DentFlow at all, an admin cannot fix it from the server side, and a non-technical user cannot work out the cause.

**Fix:** Fix it once at server.js:342. The same helper also covers logout at 432:
(req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) { const raw = p.slice(i + 1).trim(); let v = raw; try { v = decodeURIComponent(raw); } catch { /* keep raw */ } out[p.slice(0, i).trim()] = v; } });
The dfsession token is 64 hex characters (server.js:356), so decoding never changes it. Keeping the raw value is safe, because it is only used as an SQL parameter.

### A8 (confirmed, low)

**In plain words:** A deliberately malformed request gets 'something went wrong' instead of 'bad request'. Nothing is saved or damaged, and the app itself never sends this.

**Root cause:** server.js:335-338 readJson returns whatever JSON.parse produces, including null. JSON.parse('null') does not throw, so ctx.body = null (server.js:1727). Handlers then destructure or dereference it: 415, 465, 542 (destructuring), 461, 579-580, 780, 812, 845, 967, 1095-1096, 1252, 1574, and others. The TypeError ends up as the generic 500 at 1733-1734, and every route throws before writing anything. Raw upload routes get body=null on purpose (1727 r.opts.raw), but they never read ctx.body, so they are unaffected.

**Fix:** server.js:338:
let v; try { v = JSON.parse(raw.toString('utf8')); } catch { bad('Invalid JSON body.'); }
if (v === null || typeof v !== 'object' || Array.isArray(v)) bad('Request body must be a JSON object.');
return v;
No regression: no route reads ctx.body as an array or a primitive (no Array.isArray(ctx.body) or ctx.body.length anywhere), and the client always sends an object or no body. A missing body still becomes {} at line 337.

### A9 (confirmed, low)

**In plain words:** A hand-made 'mark notifications read' request with the wrong kind of data gets a server error instead of a polite refusal. The app never sends this, and nothing is damaged.

**Root cause:** server.js:846 `for (const id of (ctx.body.ids || []))`: a truthy value that can't be iterated (number, boolean, plain object) throws 'is not iterable' and ends up as the 500 at 1733-1734. A string is iterated character by character, but every update is limited to the caller's own notifications (`user_id=?`), so that case is harmless.

**Fix:** server.js:846: `else if (Array.isArray(ctx.body.ids)) for (const id of ctx.body.ids) q.run(...)`. To reject instead, add `else if (ctx.body.ids !== undefined) bad('ids must be a list.')`. Either way, the client's {all:true} call is unaffected.

### A10 (confirmed, low)

**In plain words:** A deliberately broken journal-entry request gets a server error instead of a clear message. The accounting screens never send this, and no accounting data is touched.

**Root cause:** server.js:1229 validateLines maps every array element with `l.account_id`, `l.debit` and so on, without checking that it is an object, so a null element throws TypeError and that becomes a 500 at 1733-1734. The function is shared by POST (1253) and PATCH (1269) /api/acc/entries. It is also called with database rows at 1283 (posting), which are always objects and so unaffected.

**Fix:** server.js:1229: `(Array.isArray(rawLines) ? rawLines : []).filter((l) => l && typeof l === 'object').map((l, i) => ({ ... }))`. The existing check at 1231 then returns a clean 400. The sort index is renumbered after filtering, which is harmless, and the posting call at 1283 is unaffected.

### A11 (confirmed, low)

**In plain words:** Typing a web address with a stray % sign, or sending a hand-made upload with a garbled file name, shows a server error instead of 'not found' or 'bad request'. Normal uploads from the app work fine, and nothing is lost.

**Root cause:** decodeURIComponent runs without a try/catch on input the client controls: server.js:402 (branding upload, after requireAdmin), 726 (/api/upload, after its permission checks), 1514 (/api/mkt/upload, before requireMkt at 1523) and 1700 (serveStatic path, no login required). A malformed escape throws URIError and becomes the generic 500 at 1733-1734. The decode happens before saveUpload, so no partial file is written, and the server stays up.

**Fix:** Add `const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };` and use it at 402, 726 and 1514, e.g. `safeName(safeDecode(ctx.req.headers['x-file-name'] || 'file'))`. safeName already strips path and control characters from the raw text. In serveStatic (1700): `let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, 'Bad request'); }`. Optionally move the 1514 decode below the line-specific permission checks so non-marketing users always get 403.

### A20 (confirmed, cosmetic)

**In plain words:** Someone who is already allowed to name projects can, with a hand-made request, save a project called '[object Object]'. They could just as easily type that name in the normal form, so it's only an untidy-input issue, not a risk.

**Root cause:** server.js:136 `str = (v, max) => (v == null ? '' : String(v)).trim().slice(0, max)` turns objects into "[object Object]" and arrays into comma-joined text, so emptiness checks such as server.js:545 pass. I checked every str() call: the shipped client only ever sends strings to these fields, because forms use Object.fromEntries(FormData) (app.js:830) and email_types is joined client-side (app.js:964). The only array fields are modules (942) and lines (1229), and neither goes through str().

**Fix:** server.js:136: `const str = (v, max = 4000) => (v == null || typeof v === 'object' ? '' : String(v)).trim().slice(0, max);`. This causes no regression for the shipped client. Numbers and booleans are still accepted as text (e.g. name 12345), which is fine because a user could type that anyway. Required-field checks then return 400, and PATCH keeps the old name via `|| p.name` (589).

### U9 (confirmed, cosmetic)

**In plain words:** A project given a junk name through a hand-made request shows that junk name on the finance board and in the cost-center picker. It looks messy, but no figures are affected, and fixing the name rule (A20) fixes this too.

**Root cause:** Same as A20 (server.js:136). The coerced name is copied into acc_cost_centers.name by ensureProjectCostCenter (1181) and the PATCH sync (591). It is served by finProjects (1612) and /api/acc/accounts (1192, filtered only by c.active=1). Archiving (594-597) never touches the cost center. That is arguably intended, because accounting still needs to book late invoices to a finished project.

**Fix:** Use the one-line str() fix from A20; no separate fix is needed. Do NOT adopt the optional idea of deactivating the cost center on archive as part of this fix. validateLines requires an active cost center (server.js:1240) and runs again when an entry is posted (1283). Draft entries tagged to an archived project could then no longer be edited or posted ('Cost center not found.'), late costs or revenue could not be booked to it, and restoring the project would not reactivate the cost center, because ensureProjectCostCenter (1180) returns the existing row whatever its active flag. If that clean-up is wanted, it is a separate accounting design decision.

### A23 (partly, low)

**In plain words:** Each sign-in or password change briefly pauses the server for everyone, for about a twentieth of a second. That only becomes noticeable, at around half a second, when 10 or more happen at once, which is unlikely for a team this size. A signed-in insider could cause it deliberately.

**Root cause:** server.js:121-131: hashPassword and verifyPassword use crypto.scryptSync (128), which blocks the single event loop for about 50-75 ms per call. Callers: login (421), password change (466 and 468), user create/reset (881, 898, 918). Login is limited to 8 failures per email per 15 minutes (418-419) and skips scrypt for unknown emails (`!u ||` at 421), which leaks whether an account exists and is active. /api/me/password has no limit, so a signed-in insider can stall the server on purpose. For an office-sized team, accidental bursts of 10+ simultaneous logins are unlikely.

**Fix:** `const scryptAsync = require('util').promisify(crypto.scrypt);` then make verifyPassword async (`const h = await scryptAsync(pw, salt, 64);`). CRITICAL: await it at BOTH callers, 421 and 466, and make the 466 route handler async. With a missing await, `!verifyPassword(...)` becomes `!Promise`, which is false, so the current-password check would be silently skipped for everyone. Optionally make hashPassword async at 468, 881, 898 and 918; the start-up seeding at 269 and 279 can stay sync. Async scrypt runs on libuv's 4-thread pool, which also handles file streaming, so a login burst would slow file downloads instead of freezing the API. That is still a net gain. For constant timing, run scrypt against a fixed dummy hash when `u` is missing. Also consider counting failed current-password attempts on /api/me/password.

## Accounting and finance

### A2 (confirmed, low)

**In plain words:** If someone deliberately types an absurd amount (a 1 followed by about 307 zeros), the system lets the entry through even when it doesn't balance. If another person then approved it, the reports would quietly show 0.00 and 'balanced'. Nobody types this by accident, and an approved entry can be cancelled to undo it.

**Root cause:** server.js:1189 `money = (v) => Math.round((Number(v) || 0) * 100) / 100` overflows to Infinity for any value above about 1.797e306, and nothing checks for that. server.js:1229 runs money() on every line. The guards at 1235-1237 only test sign (Infinity > 0 passes), so the check at 1248, `money(dr) !== money(cr)`, compares Infinity with Infinity and passes. /post (1283) re-runs the same validateLines, so a lead can post such an entry. server.js:1665 checks Number.isFinite(b) on the raw value and then stores money(b) = Infinity. The reproducer's line numbers are all correct.

**Fix:** server.js near 1189: add `const MAX_AMOUNT = 1e12;`.

In validateLines' per-line loop (after line 1235):
`if (!Number.isFinite(l.debit) || !Number.isFinite(l.credit) || l.debit > MAX_AMOUNT || l.credit > MAX_AMOUNT) bad('Amount is too large.');`
This also stops /post from accepting any Infinity draft already stored, because /post re-runs validateLines.

server.js:1665:
`const mb = money(b); if (!Number.isFinite(b) || b < 0 || !Number.isFinite(mb) || mb > MAX_AMOUNT) bad('Enter the budget as a number (0 clears it).');`
and store mb.

Optionally add `max="1000000000000"` to the debit and credit inputs at app.js:655. Do not change money() itself, because the reports depend on it.

### A3 (confirmed, low)

**In plain words:** Through the back door (not the normal screen), someone can save a journal entry dated a day that doesn't exist, like 30 February. That entry would then be missing from the monthly charts and show 'Invalid Date' or the wrong date.

**Root cause:** server.js:1227 `entryDate` validates the format (/^\d{4}-\d{2}-\d{2}$/) but not whether the calendar date exists. It is used by POST (1252) and PATCH (1269). /post (1278-1288) never re-checks the date. Reports compare dates as text (1313, 1626-1630).

**Fix:** server.js:1227:
`const entryDate = (v) => { const d = str(v, 10); const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(d + 'T00:00:00Z') : null; if (!t || isNaN(t) || t.toISOString().slice(0, 10) !== d || d < '2000-01-01' || d > '2100-12-31') bad('Enter a valid entry date.'); return d; };`
The year bounds are optional but also stop 0000-01-01 and 9999-12-31, which the round-trip check alone still accepts.

### A21 (confirmed, low)

**In plain words:** Through the back door, a lead can 'cancel' an entry that was never approved. It then gets stuck as cancelled and listed with the approved entries. No money figures are affected, and the lead could have deleted it anyway.

**Root cause:** server.js:1298 `if (e.status === 'void') bad('Already void.');` blocks only entries that are already void. It never requires status === 'posted', so drafts can move straight from draft to void.

**Fix:** server.js:1298:
`if (e.status !== 'posted') bad(e.status === 'void' ? 'Already void.' : 'Only posted entries can be voided. Delete or return a draft instead.');`
No UI change is needed, because app.js:618 already offers void only on posted entries. Optionally make the 1267 message status-aware ('Only drafts can be edited.').

### U15 (partly, low)

**In plain words:** The CEO really can set project budgets and approve other people's entries. The guide mentions the CEO for approving but not for budgets, so the guide or the app needs to change. Separately, the CEO and coordinator see an 'approve' button on their own entries that always fails when clicked.

**Root cause:** server.js:1187 `canPost = isOversight(u) || accounting lead` (isOversight = admin or CEO, server.js:156). The same check gates budgets (1664), post (1279), return (1290), void (1297) and accounts (1194). The client mirrors it: app.js:106 canAccPost, finance.js:211 canSet. The wording is inconsistent: README:97 and the error strings at server.js:1194, 1279, 1282 and 1664 omit the CEO. The UI bug is at app.js:616, where an oversight exception survives from before the 'nobody posts their own' rule (server.js:1282, README:87).

**Fix:** The owner should decide the policy first. If the CEO keeps these powers (most consistent with README:87 and :94), it is a text change: README:97 becomes 'The coordinator, CEO or accounting lead sets a budget', and the error strings at server.js:1194, 1279, 1282 and 1664 say 'the accounting lead, the coordinator or the CEO'.
If the CEO should not set budgets, gate server.js:1664 with `u.role === 'admin' || (u.role === 'lead' && accDeptIds().includes(u.department_id))` and mirror it at finance.js:211.

For the UI, split the button condition at app.js:616 so the Return button is not lost for a lead who edited someone else's draft (the server allows that return):
- Verify & post: `e.status === 'draft' && canAccPost() && !mine && e.edited_by !== S.me.id`
- Return: `e.status === 'draft' && canAccPost() && !mine`

### U10 (confirmed, low)

**In plain words:** The accounting screens are supposed to be in Arabic, but some error messages, 'saved/approved' pop-ups and dates appear in English, and the arrow on Arabic buttons points the wrong way. Everything still works; it just looks unfinished.

**Root cause:** - Server: accounting bad()/forbid() strings at server.js:1194-1307 (e.g. 1227, 1231-1248, 1279-1282) are English-only. Only 1210 is bilingual. app.js:53 shows data.error as-is. - Client toasts: hard-coded English at app.js:920, 923, 926 and 992-995, even though the L(ar, en) helper exists at app.js:82. - Dates: app.js:12 fmtDate calls toLocaleDateString(undefined, …), and the accounting screens use it at app.js:614 and 917. - Arrow: app.css:135-136 has no `.ar` override.

**Fix:** 1. app.css, after line 136:
`.ar .btn.primary::after { content: "\2190"; margin-left: 0; margin-right: 2px; } .ar .btn.primary:hover::after { transform: translateX(-3px); }`
2. Toasts: use the existing helper, e.g. toast(L('تم ترحيل القيد', 'Entry posted')), and do the same at app.js:920, 923, 926 and 992-995 (L follows the Arabic/English switch).
3. Dates: add `const accDate = (iso) => iso ? new Date(iso + 'T00:00:00').toLocaleDateString(S.accEn ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' }) : '';` and use it at app.js:614 and 917 in place of fmtDate.
4. Server: make the accounting error strings bilingual like server.js:1210, or return an error code the client maps through L().

### U6 (confirmed, cosmetic)

**In plain words:** On the Arabic finance board's 12-week chart, the small dates under the bars come out scrambled (for example '227/' instead of 22/7). Hovering over a bar still shows the correct dates, and none of the figures are affected.

**Root cause:** finance.js:68 finBucketLabel calls finDate(b.from, {day:'numeric', month:'numeric'}) with locale 'ar-EG-u-nu-latn' (finance.js:66). ICU inserts U+200F (RLM) after the day. Inside the LTR .fxaxis (finance.css:64 and 78), that strong RTL mark reorders the '/month' part, so '22‏/7' displays as '227/'.

**Fix:** finance.js:68: strip the bidi marks from the numeric form, written with escapes rather than invisible literal characters:
`n > 6 ? finDate(b.from, { day: 'numeric', month: 'numeric' }).replace(/[‎‏]/g, '') : finDate(b.from)`
Alternative (CSS only): `.fin[dir="rtl"] .fxaxis i { unicode-bidi: isolate; direction: rtl; }`, which displays the date in Arabic reading order (shows as 7/22, read right to left as 22/7).

## Access control and tools

### A4 (confirmed, medium)

**In plain words:** Marketing is told the name, doctor and stage of every Sales and Accounting project, and can look up or add photos to Sales, Accounting and Reception projects, even though those are meant to stay out of Marketing's view; the alerts it gets about them lead to 'not found' pages.

**Root cause:** server.js:1466: `if (!canMkt(ctx.user)) {...}` skips every check for Marketing, so any project id returns its name, phase, shots and library. It never applies the pipeline filter that mktProject() (1374) uses. server.js:1519-1521: the upload loads the project with project(pid) and lets canMkt pass, so Marketing can attach media to non-pipeline projects. Main channel in everyday use: the hooks at server.js:1391 (mktOnProjectCreated), 1417 (mktOnPhase), 1399 and 1405 only skip Marketing's own department. They do not skip departments outside the feed (mktFeedSql, 1373), so every Sales or Accounting project pushes its name, doctor and phase to all Marketing users, with dead #/mkt links.

**Fix:** (1) Line 1466: remove the bypass entirely: `const p = project(int(ctx.params.id)); assertDept(ctx.user, p.department_id); requireModule(ctx.user, p.department_id, 'shots');`. No UI caller depends on the bypass. app.js:380-382 redirects Marketing to #/mkt/:id on the 403 before loadShots (app.js:559) runs. Marketing's own department (4) has no 'shots' tool, so it never shows a Photos tab. Oversight users still pass both checks. The reproducer's viaMkt version also works but is more complex.
(2) After line 1519: `if (canMkt(ctx.user) && !canAccessDept(ctx.user, p.department_id)) mktProject(ctx.user, p.id);`.
(3) Add `const inFeed = (did) => mktFeedSql().split(',').map(Number).includes(did);`. Replace `mktDeptIds().includes(p.department_id)` / `mktDeptIds().includes(d.id)` with `!inFeed(...)` at 1391, 1399, 1405 and 1417. mktFeedSql already excludes Marketing itself.

### A5 (confirmed, low)

**In plain words:** If you switch off the Documents tool for a department, its staff still get 'new document' alerts and can still open company-wide documents by going around the menu.

**Root cause:** server.js:529: the workspace returns documents without the 'documents' module check that /api/documents (538) applies. server.js:710: fileAccess() for kind 'document' ignores the user's department tools. server.js:741: 'all departments' document notifications go to every active user, whatever tools their department has.

**Fix:** Line 529: `documents: (!isOversight(ctx.user) && !deptMods(id).includes('documents')) ? [] : documentRows(ctx.user, id),`. Line 710: `if (f.kind === 'document') return deptMods(user.department_id).includes('documents') && (f.department_id == null || f.department_id === user.department_id);`. Line 741: build the recipient list from `SELECT id, role, department_id FROM users WHERE active=1` (or the department's users plus oversight). Filter it with `(u) => isOversight(u) || deptMods(u.department_id).includes('documents')`, then map to ids.

### A15 (confirmed, low)

**In plain words:** If a document upload names a department that does not exist (a typo, or a name instead of a number), the document is shared with the whole company and everyone is alerted, instead of the upload being refused.

**Root cause:** server.js:717: `did = did === 'all' || did === '' || did == null ? null : int(did);`. int() returns null for non-numeric input, and null means 'all departments', so the `did != null && !dept(did)` guard on line 719 never sees it. int() also truncates '1.9' to 1.

**Fix:** Lines 716-717: `const rawDid = u.searchParams.get('department'); let did = rawDid == null || rawDid === '' || rawDid === 'all' ? null : (/^\d+$/.test(rawDid) ? Number(rawDid) : bad('Unknown department.'));`. Keep the existing check on line 719. No regression for papers: app.js:980 always sends a numeric id or '' for `department`, and submissions overwrite `did` anyway.

### A16 (confirmed, low)

**In plain words:** A Reception lead can create a project through a direct request even though the Projects tool is switched off for Reception.

**Root cause:** server.js:541-544: POST /api/projects never checks that the target department has the 'projects' tool. The Marketing notification side effect comes from server.js:1391 (see A4).

**Fix:** After line 544 add `requireModule(ctx.user, did, 'projects');`. This blocks leads and keeps the admin/CEO override. If admins should be blocked too, to match the UI, use `if (!deptMods(did).includes('projects')) bad('The Projects tool is not switched on for that department.');`. Fix the Marketing notification at 1391 as described in A4 (return when `!inFeed(d.id)`).

### A17 (confirmed, medium)

**In plain words:** Marketing can send a photo request to Reception, Sales or Accounting; those teams get an alert but cannot open the request, so it quietly stalls.

**Root cause:** server.js:1476 `if (did && !activeDept(did)) bad(...)` checks only that the department is active, not that it has 'shots' (or is Marketing). server.js:1479 then notifies that department. server.js:1462 sends every active department to the dropdown, and app.js:907 renders d.departments as-is. Upload hole: server.js:1521 `requireModule(ctx.user, p.department_id, 'shots')` checks the project's department, which always has shots for pipeline projects, instead of the uploader's.

**Fix:** Line 1476: `if (did && !(activeDept(did) && (deptMods(did).includes('shots') || mktDeptIds().includes(did)))) bad('That department does not have the Photo requests tool.');`. Line 1462: `departments: q.all(`SELECT id,name FROM departments WHERE active=1 ORDER BY sort`).filter((d) => deptMods(d.id).includes('shots') || mktDeptIds().includes(d.id)),`. No app.js change is needed, because app.js:907 just renders this list and the project's own department is always a feed department. Line 1521: `if (!canMkt(ctx.user)) requireModule(ctx.user, ctx.user.department_id, 'shots');`. Owners uploading to their own projects get the same result, and cross-department shot uploads such as Site on a Design shot still work.

### U1 (confirmed, low)

**In plain words:** If the owner opens the demo copy and the live system in the same browser on the server computer, signing in or out of one signs them out of the other.

**Root cause:** server.js:360 (setSession) and 438 (logout) set a fixed cookie name `dfsession`, and 346/432 read it. Nothing varies the name per instance, although the server knows it is the demo (DEMO flag, line 24; try-demo must pass --demo because only that seeds sample data, line 276).

**Fix:** Add near line 24: `const COOKIE = process.env.SESSION_COOKIE || (DEMO ? 'dfsession_demo' : 'dfsession');`. Use `cookies(req)[COOKIE]` at 346 and 432, and `${COOKIE}=` in the Set-Cookie strings at 360 and 438. This keeps the live cookie name unchanged on every port, so nobody on live is signed out by the deploy. The reproducer's port-based variant also works but would rename the cookie for live installs on non-8080 ports.

## Project workflow

### A6 (confirmed, low)

**In plain words:** Someone who opens an archived project from an old notification can still sign onto it and add work, because nothing on the screen says it is archived; the lead and coordinator are still notified, so nothing is lost, but the activity lands on a project that no longer shows in any list.

**Root cause:** server.js:192: project() never checks archived, and no write route checks it. Affected routes: sign (603), submissions (620), phase (580), paper and submission uploads (721/725), verify and return (641/651 through submissionCtx 637), problems (813), requests (786), and level progress (681). Archive only filters lists (server.js:482, 444-447, 1442, 1472). Client side: GET /api/projects/:id returns archived=1, but openProject/drawerBody (app.js:389-436) ignore it. The drawer shows no 'Archived' marker and still offers Sign, Submit and the phase stepper, so a member who follows an old link cannot tell the project is archived.

**Fix:** 1) Server: add a helper next to server.js:192: const liveProject = (id) => { const p = project(id); if (p.archived) throw new HttpError(409, 'This project is archived. Ask the coordinator to restore it first.'); return p; }. Use it in POST /sign (603), POST /submissions (620), the upload routes when a project is given (721, 725), POST /api/escalations (813) and POST /api/requests (786) when project_id is set, and PATCH /api/levels progress (681). For verify and return, check p.archived inside those two routes (641/651). Do not put the check in submissionCtx, because DELETE /api/submissions (660) shares it. In PATCH /api/projects (578), check p.archived only inside the phase and details blocks, so that {archived:0} can still restore the project. GET and DELETE /sign stay on project(). 2) Client: in openProject, when p.archived is set, show an 'Archived' banner and hide the stepper, Sign and Submit buttons.

### A7 (confirmed, low)

**In plain words:** A staff member who hand-crafts a request can move one of their own uploaded papers from one project to another; the normal screens cannot do it, and since they could simply delete their own paper anyway, this is a tidiness problem rather than a security risk.

**Root cause:** server.js:626 only checks ownership (SELECT id FROM files WHERE id=? AND uploaded_by=?). It does not check the file kind or whether the file already belongs to a project. server.js:630 then always runs UPDATE files SET project_id=?, department_id=? WHERE id=?, which moves papers and documents to the new project and department.

**Fix:** Use the reproducer's fix. At server.js:626: if (fid && !q.get(`SELECT id FROM files WHERE id=? AND uploaded_by=? AND kind='submission' AND (project_id IS NULL OR project_id=?)`, fid, ctx.user.id, p.id)) bad('Attached file not found.'); A fresh submission upload is stored with project_id NULL (server.js:733), and a resubmission that reuses the same file on the same project passes (04-workflow.mjs:40). The UI is not affected. The only test that changes outcome is 09-writes.mjs:18 ('reuse paper'), which will now get 400, as it should.

### U4 (partly, low)

**In plain words:** Two screens use the word 'verified' for different counts (standard checklist items versus all checked submissions), which looks like a contradiction, and the Delivered button does not warn when checklist items are still missing; both counts are correct, the labels are not.

**Root cause:** Both use the word 'verified' for different things. app.js:390/392 and 432-434 count verified standard tasks (templates). app.js:423 and server.js:476 (used by the card at app.js:276 and the row at 282) count all verified submissions. Delivered: app.js:855 always shows the same marketing-only confirm, and server.js:580-586 does not look at task status. Minor extra: when a department has no templates, the tab badge (app.js:392) shows the total number of submissions, not the verified ones.

**Fix:** Labels only. Keep both measures but name them clearly. At app.js:434, render `${done} of ${total} standard tasks verified` and add ` · ${extraV} extra verified` when there are verified non-template submissions. At app.js:423, rename the 'Verified' label to 'Verified submissions'. Optionally, in ACT['set-phase'] at app.js:855, when phase === 'delivered', compute the templates without a verified latest submission from S.proj and add 'N standard task(s) not verified yet: …' to the confirm text. Do not add server-side blocking unless the owner wants it, because it is not in the spec.

### U5 (partly, low)

**In plain words:** The phase button that 'does nothing' is just the stage the project is already in (it looks clickable but there is nothing to change), while every other stage works; separately, ordinary staff can mark a project Delivered, which alerts Marketing, and the owner should decide whether only leads should be allowed to do that.

**Root cause:** Reported symptom: app.js:853 silently ignores a click on the current step, and app.css:47 'button { cursor: pointer; }' is reset only for .step[disabled] (app.css:327), so the current step looks clickable. Permission question: server.js:580-586 only checks assertDept (578). The disabled branch at app.js:401 can never apply, because GET /api/projects/:id (server.js:557) already returns 403 to anyone outside the department.

**Fix:** For the reported symptom, a CSS-only fix: add .step.current { cursor: default; } to app.css, and optionally put aria-disabled="true" on the current step at app.js:401. Separately, ask the owner whether ordinary members should be able to mark a project Delivered. If not, make the smallest change: in server.js inside `if (b.phase !== undefined) {` add `if (b.phase === 'delivered' && !canEdit) forbid('Only the lead, coordinator or CEO can mark a project Delivered.');`, and in app.js:401 disable the 'delivered' step when !canEdit. Members keep Brief, In progress and Review.

### U11 (confirmed, cosmetic)

**In plain words:** If someone presses Sign before drawing, the red 'Draw your signature first' message stays on screen even after they draw, until they press Sign again, which is confusing.

**Root cause:** app.js:263: the pointermove handler updates isEmpty and the placeholder but not the enclosing form's .form-error. The error is cleared only at app.js:1029, on the next submit.

**Fix:** In initSigPads at app.js:263, clear the error on the first stroke, and only when it is the signature message, so an unrelated server error stays visible: c.addEventListener('pointermove', (e) => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); if (isEmpty) { const er = el.closest('form')?.querySelector('.form-error'); if (er && /signature|Sign the submission/i.test(er.textContent)) er.textContent = ''; } isEmpty = false; ph.classList.add('hide'); });

## Requests, problems, levels, misc

### A12 (partly, low)

**In plain words:** Bad progress values or impossible dates can only be saved by bypassing the normal screens. On the screens, the only real gap is that the coordinator can save an end date earlier than the start date. The repeated 'before photo missing' alert only happens when progress is put back to 0 and raised again, and the photo really is still missing then.

**Root cause:** server.js:685 `Math.min(100, Math.max(0, int(b.progress) || 0))` turns "abc", "50%", null and "" into 0 and never returns a 400. server.js:673 (POST) and :693 (PATCH) store dates as `str(v,10) || null`. This cuts the value to 10 characters, with no format, real-date or start-before-end check. server.js:1407 fires the alert on every `prev === 0 && next > 0`. That trigger is defensible, since the alert is still accurate, so it is noise rather than a defect.

**Fix:** (1) server.js:685: `const n = Number(b.progress); if (b.progress === null || b.progress === '' || !Number.isFinite(n)) bad('Progress must be a number from 0 to 100.'); const prog = Math.min(100, Math.max(0, Math.round(n)));`. The UI always sends a number, so this cannot affect it. (2) Add a helper near server.js:137: `const optDate = (v, label) => { const s = str(v, 32); if (!s) return null; const d = new Date(s + 'T00:00:00Z'); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(d) || d.toISOString().slice(0,10) !== s) bad(label + ' must be a real date (YYYY-MM-DD).'); return s; };`. In the PATCH, validate only the fields that were sent: `const sd = b.start_date === undefined ? l.start_date : optDate(b.start_date, 'Start date')`, and the same for the end date. The reproducer's version ran `optDate(b.start_date ?? l.start_date)`, which would make a name-only rename fail on rows that already hold bad dates. Then add `if (sd && ed && ed < sd) bad('The end date is before the start date.');`. Apply the same checks at line 673. (3) Do not add the proposed `started_at` column. If someone sets progress by mistake and puts it back to 0, the column would hide the alert when work really starts, which is exactly when it is needed. If the repeats are unwanted, skip the alert when the same alert for this level was already sent in the last 24 hours.

### A13 (confirmed, low)

**In plain words:** Through the raw API, staff can attach a request to another department's project, which reveals that project's name. People handling a request can also flip a finished request back and forth. The normal screens never do either, the only thing exposed is a project name, and every attempt leaves a permanent request that notifies the leads and the coordinator.

**Root cause:** server.js:786 `const pid = int(b.project_id) || null; if (pid) project(pid);` only checks that the project exists. It never checks that it belongs to the requesting department, unlike escalations at :813-815. server.js:800-804 checks the new status against a whitelist but never looks at the current r.status, and it stamps resolved_by and resolved_at for every status.

**Fix:** Line 786: `const pid = int(b.project_id) || null; if (pid) { const p = q.get('SELECT department_id FROM projects WHERE id=?', pid); if (!p || (!isOversight(ctx.user) && p.department_id !== from)) bad("Link one of the requesting department's projects."); }`. This uses one 400 for both cases, so it also removes the 404-versus-allowed signal. It exempts oversight because for admin and CEO the dropdown (wsProjects, app.js:832) can include projects from a previously viewed workspace. After line 801: `const NEXT = { open: ['accepted','done','declined'], accepted: ['done','declined'], done: [], declined: [] }; if (!NEXT[r.status].includes(status) && !(status === 'open' && isOversight(u))) throw new HttpError(409, 'This request is already ' + r.status + '.');`. Line 804: write resolved_by and resolved_at only for done and declined, and null otherwise. Every existing UI button (Accept, Mark done, Decline) stays valid.

### A14 (confirmed, cosmetic)

**In plain words:** The 'escalate to another department' menu also lists the reporter's own department. Choosing it does nothing beyond adding a misleading 'escalated to' label, and nobody is missed or double-notified.

**Root cause:** server.js:817 checks only that `to` is a real department and never compares it with `did`. The modal at app.js:888 uses deptOptions(), which lists every department (app.js:42). The project-page button at app.js:454 has no data-dept, while the workspace button at app.js:370 does.

**Fix:** Server, after line 817: `if (to === did) bad('Escalate to a different department, or leave it blank.');`. UI: add `data-dept="${p.department_id}"` to the button at app.js:454. At app.js:888, replace `${deptOptions()}` with `${S.allDepts.filter((x) => String(x.id) !== String(did)).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}`.

### A18 (confirmed, low)

**In plain words:** Only by bypassing the normal screen can a podcast recording date be saved as nonsense. It then shows as 'Invalid Date' and sorts in the wrong place.

**Root cause:** server.js:1585 (POST) and :1588 (PATCH) use `str(b.record_date, 10) || null`. This cuts any string to 10 characters and stores it with no format or real-date check.

**Fix:** Reuse the optDate helper from A12. Line 1585: `optDate(b.record_date, 'Recording date')`. Line 1588: `b.record_date === undefined ? e.record_date : optDate(b.record_date, 'Recording date')`. When the form clears the date it sends '', which still becomes null, so the UI keeps working.

### A19 (confirmed, low)

**In plain words:** Odd urgency values sent outside the normal screens are tidied up inconsistently: 0 becomes 'normal' while -5 becomes 'low'. Problems sent without an urgency also default to normal instead of the usual level 3. Normal users can never trigger this.

**Root cause:** server.js:138 `Math.min(5, Math.max(1, int(v) || 2))`: `|| 2` treats 0 as missing, so 0 becomes 2 while -5 becomes 1. A missing urgency always falls back to 2, even for problems. server.js:818 does not pass a different default.

**Fix:** `const clampUrgency = (v, def = 2) => { const n = (v === '' || v == null) ? null : int(v); return n == null ? def : Math.min(5, Math.max(1, n)); };` and call `clampUrgency(b.urgency, 3)` at server.js:818. Requests keep a default of 2, and the UI cannot tell the difference.

### A22 (confirmed, cosmetic)

**In plain words:** The user guide says the CEO can see the Activity feed, but the CEO only can once the coordinator turns that on in Setup. One line of the guide needs correcting.

**Root cause:** A documentation mismatch at README.md:140. The code gates the activity feed with seesOverview (server.js:163, used at :855), which lets the CEO in only when ceo_overview is '1'. The client hides the menu item the same way (app.js:68/133/181).

**Fix:** Change README.md line 140 to: "- **Activity feed** (coordinator; also the CEO if you tick *Also let the CEO see them* in Setup → Access). Who did what, when. Tick *Document access only* to see just who opened or downloaded which document." No code change.

## UI layout (browser)

### U2 (confirmed, medium)

**In plain words:** On a phone, the header of a Marketing project page squeezes the project name into a thin column and covers about a third of the screen. When you scroll, it hides the photos you are supposed to review.

**Root cause:** public/app.js:526: viewMktProject returns `actions` as a bare <a class="btn">. At 960px wide or less, app.css:415 sets .top-actions{display:contents}, so the link and the bell become flex items of .topbar next to the menu button. app.css:414 gives .top-title flex:1 1 0 (with min-width:0 from :162), so the title gets only the leftover ~21px. The rule that gives page buttons their own full-width row (app.css:416, .top-actions > .row {order:5; width:100%}) only matches a .row wrapper.

**Fix:** app.js:526: actions: `<div class="row"><a class="btn" href="${mktHome()}">← Pipeline</a></div>` (the same pattern as viewDept at app.js:370). No other page needs this change. On desktop, .top-actions > .row (app.css:164) only adds wrap and right-alignment, so nothing changes there.

### U3 (confirmed, medium)

**In plain words:** When you move to another page, it opens at the same scroll position as the page you left, so you often land in the middle or at the bottom instead of at the top.

**Root cause:** public/app.js:135-136 (render) and :157 (renderView): the new page's HTML replaces the old page inside the same scrolling document, and the window scroll is never reset when the base route changes. The previous page's offset carries over, clamped to the new page's height.

**Fix:** In render(), just before line 135: `const moved = (S.baseParts || []).join('/') !== p.join('/');` then keep `S.baseParts = p; S.baseQ = …; await renderView(p);` and add `if (moved) window.scrollTo(0, 0);`. This keeps the place when the drawer opens or closes (base parts unchanged), on reload(), on go() to the same hash and on access-change re-renders. It resets on real page and tab changes. One caveat: browser Back/Forward between hash entries restores a saved scroll position, which this would override to the top. To keep that, set a flag in a 'popstate' listener and skip the reset when it is set (or keep a small map of scroll position per hash).

### U7 (confirmed, medium)

**In plain words:** On any computer screen, the 'Finance' tab inside a project is pushed past the edge and faded out, so managers may never notice it is there.

**Root cause:** app.js:392-393 builds up to 8 drawer tabs (Finance is shown to admin, CEO and accounting users). The tab strip is one line that cannot wrap: app.css:244 .tabs has overflow-x:auto with a hidden scrollbar, and app.css:250 .tab has white-space:nowrap and padding 10px 14px. It sits inside a drawer capped at min(780px,100%) (app.css:331) minus 2×30px of padding (app.css:332), which leaves 719px. app.css:247 fades out the clipped last 56px, so the 8th tab ends up invisible. A mouse user gets no scrollbar, and a normal wheel does not scroll sideways.

**Fix:** app.css, after line 335: `@media (min-width: 961px) { .drawer-head .tabs { flex-wrap: wrap; } }`. On wide screens the tabs wrap onto a second line. On phones and tablets the strip stays swipeable. Do not rely on trimming the tab padding: it fits with only 1px to spare and breaks again as soon as the counts grow.

### U8 (confirmed, medium)

**In plain words:** If someone types a very long word or pastes a long link with no spaces, for example as a device name or in call notes, the whole page becomes extremely wide and has to be scrolled sideways. The fix needs one extra line so that tables do not get squashed.

**Root cause:** public/app.css (body rule at :31/:38) has no overflow-wrap or word-break anywhere, so user text with no spaces cannot wrap. Inside flex and grid containers whose children keep min-width:auto (app.css:174 .panel-head, :200 .section-title, :374 .act, :340 .detail-box dl), the min-content width of such a string widens the box and then the whole document. The affected markup includes app.js:530 and :533 (device name, brand line, notes), app.js:316-317 (log subject and notes), and actRow and detail boxes for any other user-entered title or note.

**Fix:** app.css:38: add `overflow-wrap: anywhere;` to the body rule. Also add `table { overflow-wrap: normal; }` so data tables keep their natural column widths and keep scrolling sideways inside their overflow-x:auto panels, instead of breaking names and emails letter by letter. Elements with white-space:nowrap (.btn, .tab, .ellipsis, .num, .badge2) are not affected.

### U13 (confirmed, cosmetic)

**In plain words:** The help text on the Setup > Submission tasks page has a typo: it says 'Moat Board' instead of 'Mood Board'.

**Root cause:** public/app.js:717: a hard-coded typo in the viewSetup('tasks') intro text.

**Fix:** app.js:717: change 'Moat Board' to 'Mood Board'.

### U14 (partly, low)

**In plain words:** While a new employee is on the 'choose your password' screen, the app asks the server for notifications every 15 seconds and is refused each time. Users see nothing, but the browser console fills with errors. The separate sign-in check error on the login page is normal.

**Root cause:** public/app.js:819: the poll guard does not check S.me.must_change_password, so the notifications poll keeps running behind the forced set-password screen (app.js:120), and the server rejects every request (server.js:1711 and :1726).

**Fix:** app.js:819: `if (!S.me || S.me.must_change_password || document.hidden) return;`. Leave the /api/me 401 on the login page alone: it is the normal 'am I signed in?' check.

