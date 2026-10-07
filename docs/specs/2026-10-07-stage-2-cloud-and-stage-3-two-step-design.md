# DentFlow on the secure cloud server (Stage 2) and two-step sign-in (Stage 3)

Date: 7 October 2026 · Owner: MK Roots (coordinator) · Status: **awaiting owner approval**

Builds on the Stage 1 spec (`2026-10-06-redesign-and-fixes-design.md`) and its Appendix A.
The Stage 1 spec calls this document "the Stage 2–3 spec" and refers to it by its planned file name
`2026-10-07-cloud-move-and-security-design.md`; this file is that document.
The move itself is written step by step in `docs/runbooks/stage-2-move-to-cloud-runbook.md`.

**What needs the owner's answer:** section 7 (Backups) and section 8 (Server hardening and
monitoring) are marked **FOR APPROVAL**. They are proposals the owner has not approved yet. Section 3.3
lists a few smaller proposals made in this spec. Everything else follows decisions the owner has
already made (section 3.1).

**How to read it:** each section starts in plain words. Lines that begin with **Builder:** give the
exact technical rules for whoever builds and installs it.

---

## 1. Goal

**Stage 2:** move DentFlow from the coordinator's laptop to a rented server in a German data centre.
DentFlow is then always on and reachable from the office, from sites and from home, while staying
closed to everyone outside MK Roots. Staff lose nothing they entered. Three things change for them:
a new web address, an email code from Cloudflare about once a week per device, and large uploads that
keep working through the new route.

**Stage 3:** once everyone is settled, DentFlow's own sign-in gets a second step: a 6-digit code from
an authenticator app on each person's phone. A short list of risky actions asks for a fresh code.

Success means:
- Staff open `https://app.<new-domain>` from anywhere, pass the email-code gate, then sign in to
  DentFlow as before. Nobody without an @mkroots.net mailbox gets past the gate, and the server
  answers on no internet port at all.
- Every record and every file from the laptop is on the server. This is proven by matching counts
  before anyone uses it.
- 200 MB papers and 1 GB videos still upload, and a dropped connection carries on where it stopped.
- Backups are encrypted, kept off the server and tested, and someone is alerted when one fails.
- The laptop no longer runs DentFlow. There is a tested, timed way back to it that keeps everything
  typed on the cloud.
- Stage 3: every active person signs in with a code. Risky actions ask for a fresh code. A lost phone
  can be recovered.

## 2. Scope, order and versions

| Stage | What | Where it runs | Version |
|---|---|---|---|
| 1 | Redesign and the 37 fixes (Stage 1 spec) | Laptop, office network | 1.2 |
| 2 | Cloud-ready changes (section 5), then the move | First on the laptop, then moved | 1.3 |
| 3 | Two-step sign-in and the other sign-in rules (section 9) | Cloud server | 1.4 |

- **Same build on both machines.** 1.3 is installed on the laptop at least 3 working days before
  the move and runs there unchanged. Each 1.3 change is switched on by a server setting that only the
  cloud server has, so on the laptop it does nothing. On move day the laptop and the cloud therefore
  run the identical build, and moving (or moving back) is only a data move. Anything below that
  Stage 1 already delivered is only checked, not rebuilt.
- **Why a 1.3 at all.** The Stage 1 spec builds most cloud switches into 1.2 (its section 9 and
  17.19) and says Stage 2 moves "the same 1.2". A few things the cloud needs are not in 1.2: virus
  scanning, DentFlow's check of Cloudflare's pass, the health check, the server-fixed backup folder
  and off-site status, and the extra `dbcheck` lines the move relies on (section 5.1 lists them). They
  go into 1.3. The rule "the same version on both machines" is kept, because 1.3 runs on the laptop
  first. If the builder can fit these items into 1.2 before Stage 1 goes live, there is no 1.3 and
  the move can be up to a week earlier.
- **Timing.** The move (called T0) is on a Thursday at 18:00 Cairo time, with Friday as the buffer.
  With a separate 1.3 it is at least 14 days after Stage 1 goes live: 1.2 first runs 7 days with no
  open blocker (Stage 1 rule), then 1.3 runs at least 3 working days. That is the far end of the
  owner's "1–2 weeks", so any slip moves the date (section 13). Preparation starts no later than the
  day Stage 1 goes live, because accounts, the lawyer's answer and the server order can take days.
  The lawyer's letter and the Hetzner availability check are best started now, during Stage 1.
- Stage 3 starts no earlier than 14 days after the move (section 9.8).
- **Out of scope:** the mkroots.net website and Zoho email (both untouched), new ERP features, and
  hosting anything else on this server.

**Stage 1 items this spec relies on.** If any of them is missing from 1.2, it is added to 1.3.

| Stage 1 item (Stage 1 spec section) | Why the cloud needs it |
|---|---|
| A1 and A11 (an odd cookie or an odd address never causes a server error) | The new address also carries Cloudflare's own cookies |
| U1 cookie-name rules, `SESSION_COOKIE`, `COOKIE_SECURE` (17.7) | The cloud uses its own cookie name (section 5.5) |
| Test-copy switch `DENTFLOW_TEST=1` (no emails, no backups, "TEST COPY" strip) (17.20) | The rehearsal with a real copy must not email staff or write backups |
| Self-hosted fonts; no inline scripts, styles or event handlers; sign-in mount/unmount (17.3–17.5) | Needed for the strict Content-Security-Policy (section 5.12) |
| Vector icons, regenerated `dentflow.ico`, manifest colours (17.5) | Used when desktop and phone icons are re-made after the move |
| The one-time clean-up of old read notifications, guarded by a stored "done" flag (17.9) | The flag travels with the data, so the clean-up never runs again on the cloud |
| File types, ETag, nosniff, CSP in report-only mode, `/api/csp-report` (17.4) | Sections 5.11 and 5.12 |
| Big files in pieces (17.18) | Section 5.2. Stage 2 never starts without it |
| Weekly Access expiry handling, email links with `?go=` (17.19) | Sections 5.3 and 5.4 |
| `TRUST_PROXY`, `PUBLIC_ORIGIN`, Fetch Metadata check, keep-alive 95 s, `MOVED-TO-CLOUD.txt` guard, Run now answers at once, failed nightly backup notifies (17.19) | Sections 5.5, 5.7 and 5.9 |
| `dbcheck.js`, data guard, `REQUIRE_EXISTING_DB`, clean shutdown (17.20); `check-assets.js` (17.22) | Sections 5.7 and 5.13 |

## 3. Decisions

### 3.1 Already approved by the owner

| # | Decision | Stage |
|---|---|---|
| 1 | Three stages: (1) redesign and fixes on the laptop; (2) Hetzner + Cloudflare 1–2 weeks later; (3) in-app two-step codes once everyone is settled | All |
| 2 | Server: Hetzner Cloud in Germany, 8 GB memory, with ClamAV checking every upload for viruses | 2 |
| 3 | A new, separate domain bought at Cloudflare. The mkroots.net website and Zoho email stay untouched | 2 |
| 4 | Cloudflare Access email-code gate: only @mkroots.net addresses (everyone has a Zoho mailbox); a device is remembered for 7 days | 2 |
| 5 | Cloudflare Tunnel (cloudflared): the server has zero open inbound ports. Admin SSH also goes through Access | 2 |
| 6 | Big uploads are sent in pieces (resumable, each request under 100 MB), so 200 MB papers and 1 GB videos keep working behind Cloudflare. It may be built in Stage 1 | 2 (or 1) |
| 7 | Node.js 24 LTS on the server (the laptop already runs 24) | 2 |
| 8 | Email goes through Zoho SMTP on port 587 with STARTTLS (Hetzner blocks 25 and 465) | 2 |
| 9 | Once the move is done, the laptop stops being the server (Startup shortcut removed, `start.bat` disabled), with a rollback plan | 2 |
| 10 | Dress rehearsal on the real server, with a copy of real data, before the move | 2 |
| 11 | Replace `admin@dentflow.local` with a real address. No shared accounts | 2 (preparation) |
| 12 | In-app two-step codes (TOTP) for everyone, with 10 backup codes. The coordinator can reset a person's codes; every reset is logged and raises an alert | 3 |
| 13 | DentFlow sessions last 7 days | 3 (see P1) |
| 14 | A fresh code ("step-up") for risky actions: people, roles and access; posting or voiding entries; email, backup and security settings; deleting files or projects | 3 |
| 15 | Breached and common passwords are refused. Minimum 10 characters, no forced periodic change | 3 (see P1) |
| 16 | An email alert when someone signs in from a new device | 3 (see P1) |
| 17 | Egypt PDPL (Law 151/2020) cross-border question goes to the owner's lawyer. It is a gate before any real data leaves for Germany | 2 |
| H | Hosting facts to honour: Node 24 LTS; Zoho on 587 STARTTLS; the verified list of Cloudflare features kept off (5.15); the weekly Access expiry handled gracefully (5.3); visitor address from `CF-Connecting-IP` only (5.5); keep-alive above cloudflared's (5.7); refuse to start on missing data when the note says data should exist (5.7); WAL-safe read-only snapshot plus a check tool (5.13); laptop retired with a way back (runbook L, R1, R2); backup folder and email settings from the laptop reset on the cloud (5.9, runbook X11); staff shortcuts and phone icons moved (runbook M); dress rehearsal on the real server (runbook R) | 2 |

### 3.2 For approval in this spec

| # | Proposal | Section |
|---|---|---|
| 18 | Backups 3-2-1: hourly database and nightly files to Backblaze B2 Amsterdam, encrypted before they leave, 30-day object lock, keys held by the owner (printed and in a password manager); a weekly copy to OneDrive `DentFlow-backups`; a monthly automatic restore test; a full restore drill before go-live | 7 |
| 19 | Server hardening and monitoring: automatic security updates, minimal packages, service lock-down, alerts for uptime, tunnel, disk and backups, and a security review before staff use it | 8 |

### 3.3 Smaller proposals made in this spec (approve or change)

| # | Proposal |
|---|---|
| P1 | Items 13, 15 and 16 go live with the two-step codes in Stage 3, not on move day, so that move day changes only the address and the gate. Item 11 is done during Stage 2 preparation, earlier than the Stage 1 spec's out-of-scope table suggests (it lists it under Stage 3): the coordinator must pass the @mkroots.net gate on move day, and DentFlow never emails an `@dentflow.local` address, so security alerts would not reach the coordinator. |
| P2 | Cut-over on a Thursday at 18:00. GO/NO-GO 90 minutes later. Friday is the buffer. A help desk runs on Sunday 09:00–13:00. |
| P3 | SSH (port 22) is open only to the office's and the IT person's internet addresses, from the server build until 7 days after the move. Then it is closed for good and SSH goes only through Access. This temporary exception makes the large file copy fast and gives a way in while SSH-through-Access is being tested. |
| P4 | The strict Content-Security-Policy and DentFlow's check of the Cloudflare pass both start in "report only" mode. They switch to "enforce" 7 days after the move if they have reported nothing wrong. |
| P5 | A demo copy at `test.<new-domain>`, behind its own gate, is used for the smoke tests and removed 7 days after the move. |
| P6 | For 14 days the old laptop address shows a "DentFlow has moved" page with the new link. |
| P7 | Besides the bundled list of common passwords, new passwords are also checked online against the "Have I Been Pwned" breached-password service. Only the first 5 characters of a hash leave the server, never the password. |
| P8 | Stage 3 starts no earlier than 14 days after the move. |

## 4. The architecture in plain words

```
 Staff device (office PC, laptop at home, phone on site)
        |  https://app.<new-domain>
        v
 CLOUDFLARE  - Gate 1, "Access": "Type your @mkroots.net email"; a 6-digit code arrives by email.
        |      Anyone else is stopped here, before anything of ours is reached.
        |      A device that passed is remembered for 7 days.
        v
 CLOUDFLARE TUNNEL - an encrypted link that the SERVER opened outwards to Cloudflare.
        |            Nothing on the internet can open a connection into the server.
        v
 HETZNER SERVER, Germany - firewall: no open inbound ports
     cloudflared --> DentFlow on 127.0.0.1:8080 (reachable only from inside the server)
                       |-- Gate 2: DentFlow's own sign-in (password; from Stage 3 also a code)
                       |-- data: database + uploaded files on the server's disk
                       '-- ClamAV checks every uploaded file
     encrypted backups --> Backblaze B2 (Amsterdam) --> weekly copy --> OneDrive (owner)
```

- **Two gates.** Gate 1 (Cloudflare Access) decides who may even see DentFlow: only people who
  can read an @mkroots.net mailbox. Gate 2 is DentFlow's own sign-in, which also decides what each
  person may see, as today.
- **Zero open ports.** The server's firewall accepts no incoming connections. The only way to reach
  DentFlow is through the tunnel, and the tunnel only carries traffic that passed Gate 1. DentFlow
  itself listens only on the server's internal address (127.0.0.1), so even a firewall mistake would
  not expose it.
- **What leaves the server:** the tunnel to Cloudflare; emails to Zoho (port 587); encrypted backups
  to Backblaze; software updates from Ubuntu, NodeSource, Cloudflare and ClamAV; health pings to the
  alert service. Nothing else.
- **Admin access** to the server also goes through Cloudflare Access (from 7 days after the move, P3).
  Hetzner's web console, protected by the Hetzner account's two-step login, is the emergency way in.
- **Cloudflare sees the traffic.** To check the gate, Cloudflare decrypts traffic at its edge and
  re-encrypts it through the tunnel. This is how Access works, and it is part of the legal question
  in section 10.
- **The sign-in animation costs the server nothing.** Measured: after the page has loaded it sends
  no requests at all.

## 5. What must change in DentFlow for the cloud (version 1.3)

### 5.1 Overview

"Built in" says which version delivers it. **1.2** means the Stage 1 spec already builds it: Stage 2
only checks it on the server. **1.3** is new work in this spec.

| # | Change | Why, in plain words | Built in | Does anything change on the laptop? |
|---|---|---|---|---|
| 5.2 | Big uploads in pieces, resumable | Cloudflare refuses any single request over 100 MB | 1.2; 1.3 adds the cloud size cap and the free-disk check | Yes, harmless: big files go up in pieces there too |
| 5.3 | Handle the weekly Cloudflare sign-in running out | Otherwise the app looks alive but every save fails silently | 1.2 | No (never triggers on the office network) |
| 5.4 | Phone icons and email links behind the gate | Home-screen icons and email links would break behind Access | 1.2 | No |
| 5.5 | Real visitor addresses, secure cookie, cross-site check | The audit trail must not be fakeable, and cookies must be HTTPS-only | 1.2; 1.3 adds one start-up guard | No (cloud settings only) |
| 5.6 | DentFlow checks Cloudflare's signed pass | A second lock if a tunnel setting is ever changed by mistake | 1.3 | No |
| 5.7 | Start-up safety | Never start empty on the server; the laptop can't come back by accident | 1.2; 1.3 adds the exit code for the server and the "moved" page | Yes: the "moved" guard |
| 5.8 | Email on port 587, warnings | Hetzner blocks 25 and 465 | 1.3 | No |
| 5.9 | In-app backups fit the server | Cloudflare's 100-second limit; disk use; Cairo-time names | 1.2 (Run now, names); 1.3 (server-fixed folder, off-site status) | Partly (Run now returns at once) |
| 5.10 | Virus scanning of uploads (ClamAV) | Owner decision | 1.3 | No (scanning is off without the setting) |
| 5.11 | Correct file types and caching | Linux is strict; mobile data | 1.2 | Yes, harmless |
| 5.12 | Strict Content-Security-Policy and security headers | Only DentFlow's own code may run in its pages | 1.2 (report only); 1.3 (switch to enforce, two extra headers) | Report-only, harmless |
| 5.13 | Release and data tools | Safe snapshot, exact checks, same-build proof | 1.2; 1.3 adds report lines and options | Tools only |
| 5.14 | Health check and "Sign out everyone else" | Monitoring; clean start after the move | 1.3 | Yes, harmless |

If an item marked 1.2 turns out to be missing from the final 1.2, 1.3 builds it exactly as the Stage 1
spec describes it, not as a new design.

### 5.2 Big uploads in pieces (owner decision 6)

**Plain words:** Cloudflare accepts at most 100 MB in one request. Stage 1 already makes DentFlow send
any file bigger than 50 MB in pieces of up to 50 MB and join them on the server. If the connection
drops, the upload pauses and carries on from the last piece instead of starting again. The limits stay
at 200 MB for papers and documents and 1 GB for marketing videos, and the size is checked before
anything is sent. Stage 2 adds two safety catches on the server: no single request may ever be large
enough to hit Cloudflare's wall, and an upload is refused at the start if the server's disk could not
hold it.

**Builder:** the design is the Stage 1 spec's 17.18 (routes `POST /api/uploads`,
`PUT /api/uploads/:id?offset=N`, `GET`, `DELETE`, `POST /api/uploads/:id/complete`; 50 MiB pieces;
partials in `DATA_DIR/upload-partials/`; at most 3 open uploads per person; 24-hour clean-up; NaN-safe
`envMB` limits). 1.3 adds only:
- `MAX_SINGLE_REQUEST_MB` (cloud: `90`): any single request body larger than this gets 413 with a
  clear message, on the direct upload routes and on a piece. With 50 MiB pieces and the direct route
  used only up to 50 MiB, this never triggers in normal use; it is a guard against a future change
  pushing a request over Cloudflare's 100 MB.
- `POST /api/uploads` also refuses (507, "The server is short of space; tell the coordinator") when
  free disk is below the file size plus 2 GB.
- `complete` queues the virus scan (5.10) instead of making the file available at once. It still
  answers within seconds, well under Cloudflare's 100-second limit.
- On an expired Cloudflare session (5.3) during an upload, the upload pauses and resumes from
  `GET /api/uploads/:id` once the person has signed in again in the new tab.

### 5.3 When the weekly Cloudflare sign-in runs out

**Plain words:** the Cloudflare code lasts 7 days per device. When it runs out while DentFlow is open,
DentFlow notices at the next save, poll or upload. If nobody is typing, it reloads the page and the
code screen appears. If the person is in the middle of typing, nothing is lost: a bar says "Your
weekly secure sign-in has expired" with a button "Sign in again (opens a new tab)". They enter the
code in that tab, close it, and press Save again in the original tab. Before any upload DentFlow first
checks that the sign-in is still valid, so a big file is never sent into a dead end.

**Builder** (built in 1.2, Stage 1 spec 17.19; listed here so the server test knows what to expect):
- `send()` adds `X-DentFlow: 1` to every `/api` response. Browser requests (`api.req`, the XHR
  uploader, the thumbnail fetch at app.js:594) send `X-Requested-With: XMLHttpRequest` and use
  `redirect: 'manual'`. With that header, Cloudflare answers an expired session with 401 instead of a
  redirect (Cloudflare documents this behaviour).
- Expired gate = any of: response type `opaqueredirect`; a 401 or 403 without `X-DentFlow: 1`; a
  TypeError from fetch followed by a probe `fetch('/api/me', { redirect: 'manual', cache: 'no-store' })`
  that shows either of the first two. A 401 **with** `X-DentFlow: 1` stays today's "DentFlow signed
  you out". Without this distinction, DentFlow would show its own sign-in page, whose POST also gets
  Cloudflare's 401, and the person would loop on "Something went wrong".
- On expiry: stop polling. Reload automatically only if `!busyEditing()`, no dialog is open, and the
  last automatic reload was more than 60 s ago (tracked in sessionStorage). Otherwise show the sticky
  bar with a button that runs `window.open('/', '_blank')`. The next successful request hides the bar
  and restarts polling.
- The XHR `onerror` message no longer blames the phone signal when the probe shows an expired gate.

### 5.4 Phone icons and email links behind the gate

**Plain words:** phones can still "Add to Home screen" with DentFlow's name and icon. Links in
notification emails open the right item even when the phone first has to pass the code screen.

**Builder** (built in 1.2, Stage 1 spec 17.2 and 17.19):
- `index.html`: `<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">`.
  Browsers fetch the manifest without cookies unless told otherwise, and Access would redirect that
  request. Icon paths inside the manifest are root-absolute (`/icon-192.png`). There is no `?v=`
  anywhere; every file except fonts is `no-cache` with an ETag (Stage 1 spec 17.4).
- Fallback, only if the phone test in the runbook fails: one extra Access application with a
  **Bypass** policy for exactly `/manifest.webmanifest`, `/icon-192.png`, `/icon-512.png` and
  `/favicon.svg`. These are public branding images and nothing else.
- Email links become `<PUBLIC_ORIGIN>/?go=<encoded '#/...'>`. The part after `#` is lost during the
  Access sign-in, but the `?go=` part survives. At start-up the app accepts `go` only if it starts
  with `#/`, so it cannot become an open redirect. It replaces the address with that route and opens it.

### 5.5 Real visitor addresses, secure cookie and cross-site protection

**Plain words:** Login activity records each person's real internet address from Cloudflare's own
header, which visitors cannot fake. On the cloud the DentFlow sign-in cookie is only ever sent over
HTTPS, and no other website or subdomain can set or replace it. Changes are accepted only from
DentFlow's own pages.

**Builder** (built in 1.2, Stage 1 spec 17.7 and 17.19, except the last line):
- `TRUST_PROXY` takes `''` (laptop, as today), `'1'` (a generic proxy: use the **last**
  X-Forwarded-For entry) or `'cloudflare'`. In `cloudflare` mode the client address is
  `CF-Connecting-IP`; if that header is absent (local health checks), the socket address is used.
  X-Forwarded-For and X-Forwarded-Host are ignored in this mode.
- `COOKIE_SECURE=1`: the cookie always carries `Secure` and is named `__Host-dfsession`, unless
  `SESSION_COOKIE` names it. Attributes: `Secure; HttpOnly; SameSite=Lax; Path=/`, no Domain. The
  reader and the logout clearer use the same name. The cookie parser reads only DentFlow's own cookie
  and ignores all others (A1). Everyone signs in once after the move anyway. The demo copy on the
  server sets `SESSION_COOKIE=__Host-dfsession_demo` in its own settings file (6.4), so its cookie can
  never be confused with the real one in tests or in the browser's developer tools.
- Cross-site check for every request other than GET and HEAD (except `/api/csp-report`): if
  `Sec-Fetch-Site` is present and not `same-origin`, the answer is 403. If `Origin` is present, it must
  equal one of `PUBLIC_ORIGIN` (comma-separated) when that setting exists; otherwise today's Host
  comparison applies (laptop).
- New in 1.3, start-up guard: with `TRUST_PROXY=cloudflare`, DentFlow refuses to start unless
  `HOST=127.0.0.1`.

### 5.6 DentFlow checks Cloudflare's signed pass (defence in depth)

**Plain words:** Cloudflare attaches a signed pass to every request it lets through. DentFlow
checks that pass. Even if a tunnel setting were ever changed by mistake, nobody could reach DentFlow
without first passing the email-code gate. For the first 7 days DentFlow only logs problems (P4).

**Builder:** settings `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ACCESS_JWT=off|log|enforce`. At start
and then hourly, DentFlow fetches `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` and keeps
the last good keys in `DATA_DIR/access-certs.json`, so a restart without internet still works. It
imports them with `crypto.createPublicKey({ key: jwk, format: 'jwk' })` and checks the RS256
signature, `aud`, `exp`, `nbf` and `iss` of `Cf-Access-Jwt-Assertion` on every request except
`GET /api/health`. In `log` mode a failure is logged as one line
`access-jwt: <reason> <method> <path>` (at most 60 lines a minute) and the request goes ahead; in
`enforce` mode the answer is 403. The runbook counts these lines before switching to `enforce`. At sign-in DentFlow also logs (and only logs) when the Access email differs from
the DentFlow account email. Emergency path: the IT person's SSH tunnel to `127.0.0.1:8080` carries
no pass, so while `enforce` is on, using it needs `ACCESS_JWT=log` set temporarily.

### 5.7 Start-up safety

**Plain words:** on the server, DentFlow refuses to start if its data is missing, instead of quietly
creating a new empty system with the default password. Once moved, the laptop's DentFlow refuses to
run on its old data whatever starts it, and says where DentFlow has moved. For two weeks the laptop
can show a "DentFlow has moved" page on the old address. Stopping DentFlow always leaves the database
in one clean file.

**Builder.** Already in 1.2 (Stage 1 spec 17.19 and 17.20), checked here:
- **Data guard.** Once the users table has a row, DentFlow writes `DATA_DIR/dentflow-data.txt`. If
  that note exists but `dentflow.db` is missing, has no users table or has no users, DentFlow refuses
  to start before creating anything. This catches a partial copy on any machine.
- `REQUIRE_EXISTING_DB=1` (set by the installer on the server) adds the same refusal for a missing
  database even without the note.
- **`MOVED-TO-CLOUD.txt` guard.** If `DATA_DIR/MOVED-TO-CLOUD.txt` exists (and
  `DENTFLOW_ALLOW_AFTER_MOVE` is not `1`), DentFlow prints "DentFlow has moved to <address in file>"
  and stops without opening the database. This covers every way the laptop could start DentFlow
  (Startup folder, Task Scheduler, a double-click), and the frozen data stays untouched byte for byte.
- **Clean stop.** SIGINT, SIGTERM, SIGHUP (closing the Windows window) and SIGBREAK close the listener,
  run `PRAGMA wal_checkpoint(TRUNCATE)`, close the database and exit 0, with a 5-second hard stop.
- Connection timing: `server.keepAliveTimeout = 95000; server.headersTimeout = 100000`. Both are
  above cloudflared's 90-second idle connections and far below the 45-minute request timeout. This
  prevents rare random "Bad gateway" errors on saves.
- The start-up log shows the version and the time zone.

New in 1.3:
- Both refusals (data guard and `REQUIRE_EXISTING_DB`) exit with code **78** instead of 1. The unit
  has `RestartPreventExitStatus=78`, so systemd does not restart it every 3 seconds, and the health
  check raises an alert. On the laptop the exit code makes no difference.
- **Moved page.** With `MOVED-TO-CLOUD.txt` present **and** `DENTFLOW_MOVED_PAGE=1`, DentFlow does
  not stop: it still never opens the database, but answers every page with a small "DentFlow has moved
  to <address>" page with the link, and every `/api` call with 410 and the same text. The address must
  start with `https://`. Only `server-setup\windows\show-moved-page.bat` sets this switch (P6).
- At start DentFlow also logs the Node version, the local time and the active cloud settings (never
  secret values), and warns when `TZ` is unset on Linux.

### 5.8 Email from the cloud server

**Plain words:** Hetzner blocks mail ports 25 and 465, so DentFlow sends through Zoho on port 587
with STARTTLS (DentFlow's default). Setup warns if someone picks a blocked port. Failed backups,
including the off-site copies, raise a notification and an email instead of failing silently.

**Builder** (new in 1.3, unless noted):
- With `TRUST_PROXY=cloudflare`, Setup → Email shows a warning when the port is 25 or 465 or the
  security is "SSL". The test-email error message says "Hetzner blocks ports 25 and 465; use 587 with
  STARTTLS".
- A failed nightly in-app backup already notifies the coordinator in 1.2. 1.3 does the same when an
  off-site job reports a failure or is overdue (7.2), at most once per day per kind of failure.
- Today a `security` notification is emailed only if the "problems" email type is ticked in Setup and
  the person has their own email switch on (server.js `EMAIL_CATS` and `queueEmail`). From 1.3,
  `security` notifications are always emailed, whatever those settings.
- Email links use `PUBLIC_ORIGIN` when it is set, ahead of the `public_url` setting (5.16).

### 5.9 In-app backups fit the server

**Plain words:** "Run now" starts the backup and comes back at once; the Setup screen shows the
result when it finishes. Cloudflare cuts any request that takes longer than 100 seconds. On the server
the backup folder and the address in emails are fixed by the server and shown read-only. Backup file
names use Cairo time. Section 7.7 describes the full change.

**Builder:**
- Already in 1.2 (Stage 1 spec 17.19): `POST /api/backup/run` keeps the `backupRunning` guard and
  answers 202 `{ started: true }` straight away; Setup polls `GET /api/settings` every 5 s until
  `backup_last` changes. The file stamp is `localDay` plus `HH-MM` in server time (Cairo), for example
  `dentflow-2026-10-15-02-00.db`.
- New in 1.3: `BACKUP_DIR` (environment) overrides the `backup_dir` setting. `PUBLIC_ORIGIN` overrides
  `public_url` for email links. Setup shows both as "set by the server". The values stored in the
  database are not changed, so after a rollback the laptop simply uses its own values again.
- `BACKUP_COPY_FILES=0` makes the in-app backup save the database only. Files are protected
  off-site instead (section 7), which avoids keeping a second copy of every upload on the same disk.
- Setup → Backup shows the off-site status read from `BACKUP_DIR/status/*.json` (last hourly
  database copy, last nightly files copy, last restore test), each with OK/FAILED and a time.

### 5.10 Virus scanning of uploads (ClamAV, owner decision 2)

**Plain words:** every uploaded paper, document, photo, video and logo is checked by ClamAV on the
server. The upload finishes normally. The file shows "Checking…" for a few
seconds and can be opened once it is clean. A file with a virus is moved to quarantine, shows "Removed:
a virus was found", and the coordinator is told. Videos over 200 MB are too large for a full scan;
they open normally and are labelled "Not scanned (large video)". A new Setup tab, **Security**
(coordinator only; in 1.2 Setup has People, Checklist items, Departments & tools, Email, Backup,
Access and Branding), shows whether scanning is on, the date of the latest virus list, and a "Test scanning"
button. The button sends the harmless
standard EICAR test text through the same path and confirms it is caught.

**Builder:**
- `SCAN_UPLOADS=clamav` switches scanning on. Without it (the laptop), new files are recorded as
  unscanned and open as today.
- A new nullable column `scan TEXT` on `files` and `mkt_media` takes the values NULL (uploaded before
  scanning, or scanning off), `pending`, `clean`, `infected`, `too_large` or `error`. Opening or
  downloading a `pending` file returns 423 "Being checked for viruses — try again in a minute", but only
  while scanning is on. With scanning off (for example after a rollback to the laptop), `pending` files
  open normally.
- The scan runs in the background after the upload completes (never inside the request). It connects
  to clamd's local socket `/run/clamav/clamd.ctl` with the `zINSTREAM` command (4-byte big-endian
  length-prefixed chunks, then a zero chunk). This needs no file permissions and works under the
  service lock-down. Files are scanned one at a time, with a 120-second timeout each.
- `infected`: the file is moved to `DATA_DIR/quarantine/` (not under `uploads/`, so it is never
  backed up) and the row is kept with that status, so the uploader sees why. The coordinator gets a
  security notification and an email.
- If clamd is unavailable (it takes 30–60 s to start after a reboot), the file stays `pending` and is
  retried every minute. A file is never marked clean without a scan. Branding logos (8 MB at most)
  are scanned before they replace the current logo; if clamd is down, that upload is refused with
  "try again in a few minutes". Marketing thumbnails are scanned like any other file, and the
  placeholder shows until they are clean.
- A file over 200 MiB is recorded as `too_large` and is not scanned. Only marketing media can be
  that large, because papers and documents are limited to 200 MB.
- After the move, the files copied from the laptop are scanned once by the IT person
  (`clamdscan --fdpass`, report only; runbook).

### 5.11 Correct file types and caching

**Plain words:** the server sends the correct type for every file, refuses to serve unknown kinds of
file, and lets browsers re-use unchanged files with a tiny "not modified" answer. Pages stay fast on
mobile data, and after an update a normal reload is enough.

**Builder** (built in 1.2, Stage 1 spec 17.4; checked on the server in runbook S3):
- File-type list: `.html .css .js .mjs .json .webmanifest .svg .png .jpg .jpeg .webp .avif .ico
  .woff2 .woff .txt`. The extension is lower-cased; an unknown type gets 404. Every static response
  carries `X-Content-Type-Options: nosniff`.
- Every static file gets an `ETag` (size + modification time) and `Last-Modified`, and a matching
  `If-None-Match` gets 304. Fonts are `public, max-age=31536000, immutable` (a changed font gets a new
  file name). Everything else, including `.mjs`, is `no-cache`.
- Every new public file is named in lower-case kebab-case. Linux treats `Core.js` and `core.js` as
  different files, while Windows does not.

### 5.12 Strict Content-Security-Policy and security headers

**Plain words:** DentFlow's pages may only run scripts and load styles, fonts and images from
DentFlow's own address. No outside code, no Google Fonts, no inline scripts. This blocks a whole
class of attacks. It starts in "report only" mode: during the laptop soak and the first week on the
cloud, any page that would break is logged instead of blocked. After 7 clean days it is enforced (P4).

**Builder.** 1.2 already sends this policy in report-only mode, with `X-Frame-Options`,
`Referrer-Policy`, `nosniff` and `/api/csp-report` (Stage 1 spec 17.4). 1.3 adds the `CSP_MODE` switch,
`Cross-Origin-Opener-Policy` and `Permissions-Policy`.
- Sent **only on HTML responses** (`serveStatic` for `.html`, which also covers the index fallback),
  never on file downloads, so PDFs still open in the browser's viewer:
  `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self';
  style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self';
  connect-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none';
  form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report`
- `CSP_MODE=report` (the default; sends `Content-Security-Policy-Report-Only`), `enforce` or `off`.
- `style-src-attr 'unsafe-inline'` is a deliberate, temporary allowance for the roughly 150
  `style="..."` attributes in app.js and finance.js templates (progress widths, colours). Style
  attributes cannot run code. The Stage 1 spec lists "moving the remaining small style attributes
  into stylesheets" under Stage 2. This spec deliberately **defers** it until after Stage 3: it adds no
  protection (style attributes cannot run code), it touches almost every screen, and doing it during
  the move would mix a large visual change into the move window. Once done, this allowance is removed.
- Also on HTML: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
  `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
  HSTS is set at Cloudflare, not in Node (5.15).
- `POST /api/csp-report` (from 1.2) is public, with a body of at most 8 KB, and logs one line
  `CSP report: <directive> <blocked-uri> <document path>` (at most one per directive per minute). 1.3
  makes it ignore reports caused by browser extensions (`chrome-extension:`, `moz-extension:`,
  `safari-web-extension:`), so only DentFlow-caused reports are counted.
- No `require-trusted-types-for`: the app renders with innerHTML throughout.

### 5.13 Release and data tools

**Plain words:** a small tool makes a safe one-file copy of the database and prints a checklist of
it: integrity, the number of rows in every table, and whether every file it refers to is present. The
laptop's printout and the server's printout must match before DentFlow is opened on the cloud.

**Builder.** `server-setup/dbcheck.js` comes from 1.2 (Stage 1 spec 17.20): `snapshot` opens the
source **read-only** and runs `VACUUM INTO` (a normal open would checkpoint and delete the laptop's
`-wal`, changing the frozen rollback copy); `report` checks integrity, rows per table and the files;
`compare … [--ignore t1,t2]` compares two reports; reports are written by the tool itself as UTF-8 with
LF (`--out`), never through PowerShell's `>`. 1.3 fixes the exact output, because the runbook's checks
read it:

```
dbcheck 1.3.0 report
db: /opt/dentflow/data/dentflow.db
sha256: <64 hex characters>                  (snapshot only)
integrity: ok
table <name> rows=<n> max_id=<m>             (one line per table, sorted by name)
files referenced=<n> present=<n> missing=<n> size_mismatch=<n> quarantined=<n>
missing-file <stored name>                   (one line per missing file, if any)
setting <key>=<value>                        (every setting; keys containing pass, secret or token show "(hidden)")
RESULT: OK                                   (or "RESULT: PROBLEM (<reasons>)")
```

- 1.3 additions to `report`: the `files` line counts rows whose `scan` is `infected` as quarantined,
  not missing; it also checks the branding `*_file` settings; **every** setting is printed (1.2 prints
  only the backup, link and mail settings), so the cut-over check can see the clean-up flag. Without a
  data folder the `files` line is left out and `RESULT` depends on integrity only.
- 1.3 additions to `compare`: it compares the integrity, table, files and setting lines, ignoring the
  `db:` and `sha256:` lines and tolerating CRLF. It prints `SAME` or `DIFFERENT` per line group and
  ends with `ALL SAME` (exit 0) or the list of differing lines (exit 1). `--ignore` (from 1.2) skips the
  named tables (ignoring `settings` also skips the `setting` lines); `--db-only` skips the files line.
- On Linux it always runs as `sudo -u dentflow`. Run as root on a WAL database, it can leave
  root-owned `-wal`/`-shm` files that the service then cannot open.
- `VERSION` file in the program folder (for example `1.3.0`), equal to `APP_VERSION`, shown in Setup
  and by `/api/health`. `check-assets.js` also checks that it matches.
- `server-setup/check-assets.js` (from 1.2, Stage 1 spec 17.22) checks every file reference with the
  exact case. It is part of the release package, so the installer's update mode can run it (6.8).
- `tests/qa/lib.mjs` reads `QA_BASE` (default `http://127.0.0.1:8099`) and `SESSION_COOKIE` (from
  1.2), so the suite can run on the server's own Node (runbook S0).
- Shell scripts keep LF line endings, and `.gitattributes` enforces it once Git is used. The
  installer refuses to run if it contains a carriage return.

### 5.14 Health check and "Sign out everyone else"

**Builder:**
- `GET /api/health` is public. After `SELECT 1` it returns `{"ok":true,"version":"1.3.0"}`, or 503
  `{"ok":false}`. It contains no data and is used by monitoring and by the installer.
- Login activity gets a "Sign out everyone else" button (coordinator only): `POST
  /api/sessions/sign-out-others` deletes every session except the caller's and logs
  `signed_out_by_admin` rows. It is used once after the move, and after any security incident.

### 5.15 Cloudflare settings for the new domain

These features rewrite pages, inject scripts, cache app files or challenge DentFlow's background
requests. Each one breaks DentFlow or conflicts with the strict CSP. All of them are set before
anyone uses the address, and checked again after any Cloudflare plan change, because new features
often arrive switched on.

| Setting | Value | Note |
|---|---|---|
| Speed Brain | **Off** | On by default; adds prefetching |
| Email Address Obfuscation | **Off** | On by default on Free; rewrites HTML and injects a script |
| Web Analytics automatic setup (RUM beacon) | **Off** for this hostname | Injects a script the CSP blocks |
| Bot Fight Mode | Off (check) | Can challenge background requests; cannot be skipped by rules |
| Rocket Loader | Off (check) | Rewrites script tags; breaks modules and the CSP |
| Early Hints, Cloudflare Fonts, Zaraz, Hotlink Protection | Off (check) | |
| Always Online | Off (check) | Would serve stale pages |
| 0-RTT | Off (check) | |
| "I'm Under Attack" | Never | Replaces API answers with a challenge page |
| Auto Minify | Nothing to do | Cloudflare removed it in 2024; if a dashboard still shows it, keep it off |
| Caching | One Cache Rule: hostname equals `app.<new-domain>` (and `test.<new-domain>`), Bypass cache. Browser Cache TTL: "Respect existing headers" | After an update everyone gets the new version at once |
| SSL/TLS | Full; Always Use HTTPS on; minimum TLS 1.2 | The mode does not affect tunnel traffic |
| HSTS | On after the first stable week: 6 months, include subdomains, **no** preload | |
| Browser Integrity Check, Free Managed Ruleset | Leave on | If a save ever returns a Cloudflare 403 page, check Security → Events and add a skip rule for `/api/*` |
| DNS | No A or AAAA record for app, test or ssh: the tunnel creates its own CNAMEs. Add TXT `v=spf1 -all` and `_dmarc` TXT `v=DMARC1; p=reject` | The new domain never sends email, so nobody can send phishing in its name |

Tunnel route for DentFlow: type HTTP, URL `127.0.0.1:8080` (not `localhost`, which can resolve to
the IPv6 `::1` where DentFlow does not listen). "HTTP Host Header" stays **empty**; rewriting it makes
every save fail with "This request came from another website".

Access application for DentFlow: covers the whole host `app.<new-domain>` (no path). Login method:
one-time PIN. Session duration 7 days. Instant Auth on. Cookies: SameSite Lax, HttpOnly on, Binding
Cookie on. The SSH application is separate, with Binding Cookie **off** (it does not work with
non-browser tools).

### 5.16 Server settings file

On the server, the site-specific values live in `/etc/dentflow/dentflow.env`, which the installer
creates once and never overwrites; it only adds keys that are missing. Values:

| Setting | Cloud value | Laptop |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `8080` | unset (0.0.0.0 / 8080) |
| `DATA_DIR` / `BACKUP_DIR` | `/opt/dentflow/data` / `/opt/dentflow/backups` | unset |
| `TZ` | `Africa/Cairo` | Windows time zone |
| `TRUST_PROXY` / `COOKIE_SECURE` | `cloudflare` / `1` | unset |
| `PUBLIC_ORIGIN` | `https://app.<new-domain>` | unset |
| `REQUIRE_EXISTING_DB` | `1` | unset |
| `SCAN_UPLOADS` | `clamav` | unset |
| `BACKUP_COPY_FILES` | `0` | unset (copy files, as today) |
| `CSP_MODE` | `report`, then `enforce` from T+7 | unset (report) |
| `ACCESS_JWT`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | `log`, then `enforce` from T+7; team; app AUD tag | unset |
| `MAX_UPLOAD_MB` / `MAX_MEDIA_MB` / `MAX_SINGLE_REQUEST_MB` | `200` / `1024` / `90` | defaults |

### 5.17 Tests for 1.3

- API suite: the 1.2 tests (Stage 1 spec 17.21) still pass, plus every 1.3 rule above, including: a
  request body over `MAX_SINGLE_REQUEST_MB` gets 413; a new upload with too little free disk gets 507;
  a completed upload is `pending` until scanned and an EICAR upload ends `infected` and quarantined;
  `REQUIRE_EXISTING_DB=1` with an empty folder exits 78 and creates no file; the data guard exits 78;
  with `MOVED-TO-CLOUD.txt` the server stops without opening the database, and with
  `DENTFLOW_MOVED_PAGE=1` it answers pages with the moved page and `/api` with 410; a missing or
  wrong `Cf-Access-Jwt-Assertion` is logged in `log` mode and refused in `enforce` mode;
  `TRUST_PROXY=cloudflare` with `HOST=0.0.0.0` refuses to start; `/api/health` answers without a
  session; `security` notifications are emailed even with "problems" unticked; `dbcheck report`
  counts an infected file as quarantined, prints every setting with secrets hidden and ends
  `RESULT:`; `dbcheck compare` reports a deliberately deleted row and exits 1.
- Rollback rule from Stage 1 applies: every new column is nullable or has a default; no new
  UNIQUE, CHECK or NOT NULL-without-default constraint; no table is rebuilt. 1.2 is started on a
  database migrated by 1.3 and the 1.2 suite passes.
- Browser pass on the test instance (runbook phase S) with the console open: zero CSP reports and
  zero 404s on every screen, in English and Arabic, on desktop and phone.

## 6. The new installer (replaces `install-on-cloud-server.sh`)

**Plain words:** one script sets up the server the approved way: Node 24, the locked-down DentFlow
service, the Cloudflare tunnel, ClamAV and automatic security updates. It installs no Caddy and opens
no web ports. The same script later installs updates safely: it saves a copy of the database first
and puts the old version back by itself if the new one does not start.

**Builder:** `server-setup/install-on-cloud-server.sh` is rewritten. The old Caddy mode, its domain
argument and its README instructions (A record, ports 80/443) are deleted.

**6.1 Modes**

| Command | Does |
|---|---|
| `sudo bash server-setup/install-on-cloud-server.sh` | First install, or update when `dentflow.service` already exists |
| `… --test-instance [--reset]` | Creates (or resets) the demo copy `dentflow-test` on `127.0.0.1:8090` (P5) |
| `… --remove-test-instance` | Removes the test unit, `/opt/dentflow/data-test` and `/opt/dentflow/backups-test` |
| `… --rollback` | Puts the previous program version (`app.prev`) back |

**6.2 Refuses to run when:** not root; the script contains a carriage return (Windows line
endings); the source folder is `/opt/dentflow/app` itself; the OS is not Ubuntu 24.04; memory is
under 7 GiB (the 8 GB plan, needed for ClamAV); `node` resolves under `/home` or `/root`; or
cloudflared is older than 2025.4.0 (needed for `--token-file`).

**6.3 First install, in order**
1. `timedatectl set-timezone Africa/Cairo`. Confirm the system clock is synchronised. Access needs
   correct time, and the Stage 3 codes do too.
2. `apt-get update` and `full-upgrade`. Install `ca-certificates curl gnupg ufw unattended-upgrades
   clamav-daemon clamav-freshclam rclone gzip`. Install Node from `deb.nodesource.com/setup_24.x`.
   Install cloudflared from Cloudflare's repository (as published on pkg.cloudflare.com, 7 Oct 2026):
   keyring `https://pkg.cloudflare.com/cloudflare-main.gpg` to `/usr/share/keyrings/cloudflare-main.gpg`;
   source `deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main`.
3. Leftovers from the old design, ignoring errors: `systemctl disable --now caddy`,
   `ufw delete allow 80/tcp`, `ufw delete allow 443/tcp`.
4. Firewall (ufw): deny incoming by default, allow outgoing, allow only the SSH ports actually in use
   (the existing detection code is kept), then enable. ufw always allows the server's internal
   (loopback) traffic, which the tunnel uses.
5. User `dentflow` (system account, no shell). Folders: `/opt/dentflow/app` (root-owned, read-only
   to the service), `/opt/dentflow/data` and `/opt/dentflow/backups` (dentflow, mode 700),
   `/etc/dentflow` (root:dentflow, 750).
6. Program files: `find /opt/dentflow/app -mindepth 1 -delete`, then copy the release, excluding
   `data`, `data-demo`, `tests` and `docs`. Old files from earlier versions never linger.
7. `/etc/dentflow/dentflow.env`: asks once for the public address, the Access team domain and the
   Access AUD tag, then writes the values from 5.16.
8. Tunnel token: asked for only if `/etc/cloudflared/tunnel-token` does not exist, with
   `read -rs TOKEN </dev/tty` (never echoed, never in the shell history, never on a command line).
   `CF_TUNNEL_TOKEN` is accepted only when given as `sudo CF_TUNNEL_TOKEN=… bash …`, because plain
   sudo drops the environment. It is written with `umask 077` to `/etc/cloudflared/tunnel-token`
   (root:root 0600). `cloudflared service install <token>` is **never** used: it puts the token into
   a world-readable service file and the process list.
9. Units (6.4, 6.5), `systemctl daemon-reload`, then enable and start `cloudflared`.
   `dentflow.service` is installed but **not enabled or started**, because there is no data yet. It is
   enabled at the cut-over. With `REQUIRE_EXISTING_DB=1`, it could not start on an empty folder anyway.
10. ClamAV (6.6), the OS settings (6.7), and a summary. The summary prints no secret.

**6.4 `dentflow.service`**
```
[Unit]
Description=MK Roots DentFlow
After=network-online.target
Wants=network-online.target
RequiresMountsFor=/opt/dentflow/data /opt/dentflow/backups

[Service]
User=dentflow
Group=dentflow
WorkingDirectory=/opt/dentflow/app
EnvironmentFile=/etc/dentflow/dentflow.env
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning /opt/dentflow/app/server.js
Restart=always
RestartSec=3
RestartPreventExitStatus=78
TimeoutStopSec=15
OOMScoreAdjust=-800
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/opt/dentflow/data /opt/dentflow/backups
InaccessiblePaths=-/etc/cloudflared -/etc/dentflow-backup
PrivateDevices=yes
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectControlGroups=yes
RestrictSUIDSGID=yes
LockPersonality=yes
RestrictNamespaces=yes
SystemCallArchitectures=native
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
```
- **Never add** `MemoryDenyWriteExecute` (Node's JIT needs it, so Node aborts), `PrivateNetwork`
  (cloudflared could no longer reach 127.0.0.1:8080), `IPAddressDeny=any` (it blocks Zoho and
  Backblaze) or `ProcSubset=pid`. Any extra line is first proven on the test instance with
  `systemd-analyze security` plus a full click-through.
- `RequiresMountsFor` matters only if data or backups ever move to a separate Hetzner Volume: the
  service then waits for that disk instead of starting on an empty folder. A Volume is mounted
  exactly at `/opt/dentflow/data` or `/opt/dentflow/backups`.
- Hand-made changes go in `/etc/systemd/system/dentflow.service.d/override.conf`, which the
  installer never touches.
- The test unit `dentflow-test.service` is the same, with `PORT=8090`, `DATA_DIR=/opt/dentflow/data-test`,
  `BACKUP_DIR=/opt/dentflow/backups-test`, `--demo`, its own env file (`PUBLIC_ORIGIN=https://test.<new-domain>`,
  the test Access AUD, `SESSION_COOKIE=__Host-dfsession_demo`) and no `REQUIRE_EXISTING_DB`.
- A Hetzner Volume is **not** covered by Hetzner's own server backups (layer 5 in 7.1). If data ever
  moves to a Volume, the off-site copies in section 7 are its only protection against losing the
  server.

**6.5 `cloudflared.service`** (written by the installer)
```
[Unit]
Description=Cloudflare Tunnel for DentFlow
After=network-online.target
Wants=network-online.target

[Service]
Type=notify
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel run --token-file /etc/cloudflared/tunnel-token
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```
cloudflared from apt does not update itself (`--no-autoupdate`). Its patches arrive through automatic
updates (6.7).

**6.6 ClamAV:** the installer sets these values in `/etc/clamav/clamd.conf`, idempotently:
`StreamMaxLength 210M`, `MaxFileSize 210M`, `MaxScanSize 400M`, `MaxThreads 2`, and keeps
`ConcurrentDatabaseReload yes` (8 GB is enough for two copies of the virus list during a reload).
It keeps the default local socket `/run/clamav/clamd.ctl` (readable by other users). It waits up to
5 minutes for freshclam's first download and for the socket to appear. Memory budget on 8 GB: system
0.3 GB, cloudflared 0.05 GB, DentFlow 0.25 GB, ClamAV about 1.5 GB (3 GB for a moment during a
reload). That leaves room for the file cache.

**6.7 Operating system**
- Automatic updates (`/etc/apt/apt.conf.d/52dentflow`): Ubuntu security, plus
  `site=deb.nodesource.com` (Node 24 patches only) and `site=pkg.cloudflare.com`.
  `Automatic-Reboot "true"` at `04:00`. `apt-daily-upgrade.timer` is moved to 03:30 Cairo time
  (`RandomizedDelaySec=10m`). DentFlow is therefore restarted only at night, never during work hours.
- 2 GB swap file, `vm.swappiness=10`. Journal kept on disk, capped at 1 GB (`SystemMaxUse=1G`).
- Nothing else runs: no web server, mail server, database server or Docker. The installer prints
  `systemctl list-units --type=service --state=running` for the go-live notes.

**6.8 Update mode** (an existing `dentflow.service` was found)
1. Run `server-setup/check-assets.js` from the release. Abort on any miss.
2. `systemctl stop dentflow`, then `sudo -u dentflow node server-setup/dbcheck.js snapshot
   /opt/dentflow/data /opt/dentflow/backups/pre-update-<stamp>/dentflow.db --out …/report.txt`.
3. Copy the release to `/opt/dentflow/app.new`, then `rm -rf app.prev; mv app app.prev; mv app.new app`.
   The new program files appear in one step.
4. Start the service and poll `http://127.0.0.1:8080/api/health` for up to 30 s. On failure: stop,
   `mv app app.failed; mv app.prev app`, start, and print "Update failed — the previous version is
   running again".
5. Updates are installed after working hours. The Cloudflare cache does not need purging (bypass
   rule, 5.15). Staff just reload.
6. Until the rollback window closes (30 days after the move), every update installed on the server is
   also copied into the laptop's program folder (program files only, never `data`), and its release
   package is kept in `C:\DentFlow-move\releases\`. Otherwise a rollback would put the data under an
   older program (runbook R2, block 5).

**6.9 Other scripts in `server-setup/`:** `setup-backups.sh` (section 7, if approved);
`setup-monitoring.sh` (section 8); `dbcheck.js`; `reset-two-step.js` (Stage 3);
`windows\show-moved-page.bat`; and `README.txt`, rewritten in plain words: what the server is, how to
update it, how to restore, where the logs are, the emergency way in, and who has access.

## 7. Backups — FOR APPROVAL

### 7.1 In plain words

Five layers, so that no single mistake, failure or attack can lose MK Roots' data:

| Layer | What | When | Kept | Protects against |
|---|---|---|---|---|
| 1 | Database copy on the server (in-app backup) | Nightly 02:00 | 30 nights | Mistakes: fast restore of yesterday |
| 2 | Encrypted database copy to Backblaze B2, Amsterdam | Every hour | 35 days hourly, 1 year daily | Losing the server, ransomware |
| 3 | Encrypted copy of every new uploaded file to B2 | Nightly 03:00 | Kept (reviewed yearly) | Losing the server, ransomware |
| 4 | Weekly copy of the B2 daily database copies and files to OneDrive `DentFlow-backups` (still encrypted) | Sundays | Kept | Losing the Backblaze account; a second company |
| 5 | Hetzner's own daily server backups (the server's own disk only, not a Volume) | Daily | 7 days | Fast rebuild of the whole server |

- **Encrypted before it leaves.** Backups are encrypted on the server. Backblaze and Microsoft only
  ever see scrambled data. The keys are printed on the owner's key sheet and stored in the owner's
  password manager, so the backups can be opened even if the server is gone.
- **30-day lock.** Nothing written to B2 can be deleted or changed by anyone for 30 days, not even
  with the server's key and not even by the owner. Ransomware that takes over the server still cannot
  destroy the last month of backups.
- **Tested.** Once a month the server restores the newest backup by itself and checks it. Before
  go-live, a full restore drill uses the printed key on a different computer.

This is "3-2-1": at least three copies, on two different kinds of storage (two different companies),
at least one off-site and locked.

### 7.2 How it works

**Builder:** `setup-backups.sh` installs three timer jobs. Each runs as user `dentflow` in its own
unit (`ProtectSystem=strict`; read access to the data; write access to `BACKUP_DIR` only). It reads
`/etc/dentflow-backup/rclone.conf` (root:dentflow 0640). The DentFlow web service itself cannot read
that folder (`InaccessiblePaths`).

| Job | Schedule | Steps |
|---|---|---|
| `dentflow-offsite-db` | Hourly at :15 | `dbcheck snapshot` (read-only `VACUUM INTO`) to `BACKUP_DIR/offsite/`, `gzip -6`, `rclone copyto` to `b2crypt:db/hourly/YYYY/MM/DD/dentflow-YYYYMMDD-HHMM.db.gz`. The 02:15 run also goes to `db/daily/`. Then delete the local file, write `status/offsite-db.json`, and ping its health check. It skips quietly while no database exists (before the move). |
| `dentflow-offsite-files` | Nightly 03:00 | `rclone copy /opt/dentflow/data/uploads b2crypt:files/uploads --immutable --transfers 4`, and the same for `branding`. This is copy, never sync, so deleting a file in DentFlow never deletes its backup. Quarantine and unfinished uploads are not included. |
| `dentflow-restore-test` | 1st of the month, 04:30 | Download and decrypt the newest hourly copy, then `dbcheck report`. Checks: the newest hourly copy is less than 2 hours old (by its name, so a quiet weekend is not a false alarm), `RESULT: OK`, all tables present, and at least one user. Download 20 random referenced files and compare their sha256 with the local files. Write `status/restore-test.json`, ping, then delete the test files. |

- Every job writes `{ ok, at, detail }` to `BACKUP_DIR/status/`. Setup → Backup shows it (5.9).
  DentFlow notifies the coordinator when the database copy is more than 3 hours old, the files copy
  more than 30 hours old, or the restore test more than 35 days old. Each job also pings its own
  health check (section 8.3), which emails the owner and the IT person when pings stop or report failure.
- rclone "crypt" encrypts the contents of every file (XSalsa20-Poly1305) with keys derived from two
  long random passwords. File names are left readable on purpose: DentFlow's stored names are random
  codes and the database copies are named by date. That is what lets the B2 clean-up rules work by
  folder.

### 7.3 Backblaze B2 settings

- **Region EU Central (Amsterdam).** Backblaze sets the region when the account is created and it
  cannot be changed, so the owner picks EU Central at sign-up.
- Private bucket, Object Lock **on**, default retention **Compliance, 30 days**.
- Lifecycle rules: `db/hourly/` hidden after 35 days and deleted 1 day later; `db/daily/` hidden
  after 400 days; `files/` no rule. Unfinished large uploads are cancelled after 7 days. The 30-day
  lock always wins over these rules.
- Server key, created with the B2 command-line tool so that it **cannot delete**:
  `b2 key create --bucket <bucket> dentflow-server listBuckets,listFiles,readFiles,writeFiles`
  (in older tool versions: `b2 create-key`).
- Laptop key for the weekly OneDrive copy: read-only, limited to the bucket (B2 web console,
  "Read Only").

### 7.4 Keys

| Secret | Where it lives | Printed key sheet | Owner's password manager |
|---|---|---|---|
| Backup encryption passwords 1 and 2 (rclone crypt) | Server: `/etc/dentflow-backup/rclone.conf` (0640) | Yes | Yes |
| B2 server key | Server, same file | No (can be re-made) | Yes |
| B2 laptop read-only key | Laptop: rclone config | No | Yes |
| B2, Cloudflare, Hetzner and Healthchecks account sign-ins and their two-step recovery codes | Owner only | Recovery codes: yes | Yes |
| Stage 3 code-encryption key (`/etc/dentflow/totp.key`) | Server | Yes | Yes |

`setup-backups.sh` generates the two encryption passwords with `openssl rand`. It shows them **once**
and continues only after someone types `SAVED`. The owner keeps the printed sheet in a sealed envelope
in the office safe and a second copy at another place.

### 7.5 Weekly copy to OneDrive

The owner's laptop pulls the encrypted B2 objects, exactly as they are, into
`C:\Users\MK\OneDrive\DentFlow-backups\cloud` every Sunday. A scheduled task runs `rclone copy` with
the read-only key and then pings a health check. The hourly database copies are left out
(`--exclude "db/hourly/**"`): OneDrive keeps everything it receives, and 24 copies a day would fill it
within months. The daily database copies and all files are copied. The laptop needs only the read-only key, never the
encryption passwords, and the server never holds a OneDrive login. OneDrive needs free space of about
twice the uploads. Once synced, the folder can be set to "Free up space" so it does not fill the
laptop's disk. If the laptop is off for more than 10 days, the health check alerts.

### 7.6 Restore tests

- **Monthly, automatic:** the `dentflow-restore-test` job (7.2).
- **Before go-live, full drill:** during the dress rehearsal the IT person restores, on a different
  computer, using only the **printed** keys: the newest database copy (whose `dbcheck` report must
  match the rehearsal copy) and three files (whose sha256 must match the laptop's originals). The keys
  are deleted from that computer afterwards.
- **Every 6 months:** the same drill, recorded in the server notes.

### 7.7 How the in-app backup changes

| | Laptop (today and after a rollback) | Cloud |
|---|---|---|
| Folder | The Setup value (OneDrive folder) | `/opt/dentflow/backups`, fixed by the server |
| What it saves | Database + all files | Database only (`BACKUP_COPY_FILES=0`); files are layer 3 |
| "Run now" | Starts and returns at once (5.9) | Same |
| File names | Local time | Cairo time |
| Off-site status | Not shown | Shown, with alerts |
| Failure | Notification to the coordinator | Same, plus a health-check email |

### 7.8 If section 7 is not approved

The move still needs a copy off the server before staff use it, and a proven restore. The minimum
acceptable alternative is layers 1, 2 (daily instead of hourly), 3 and 5: still encrypted, still with
the 30-day lock, but without the hourly copies or the OneDrive copy. There is no safe option without
an off-server copy. If neither is approved by 10 days before the move, the move date moves.

## 8. Server hardening and monitoring — FOR APPROVAL

### 8.1 Accounts and people

- The owner owns every account: Cloudflare (including the domain), Hetzner, Backblaze, Healthchecks.
  Each has two-step login. The IT person is invited with their own login and limited rights (Cloudflare
  Administrator; Hetzner project "Member"). No login is shared, so access can be removed at any time.
- The IT person's SSH key is protected by a passphrase. The server has one admin user (`admin`),
  key-only, with a sudo password kept in the IT person's password manager.
- **Leavers:** deactivate the DentFlow account (Setup → People, which signs out every session).
  Remove the Zoho mailbox, so no new Cloudflare code can arrive. Revoke the person's Cloudflare
  session (Zero Trust → Users → Revoke), because a gate session can last up to 7 days. If they had
  server or account access, remove it the same day.

### 8.2 Network and admin access

- Hetzner Cloud Firewall and ufw: no inbound rules at all from 7 days after the move. Until then, SSH
  is allowed only from the office's and the IT person's addresses (P3). If the office address changes,
  the IT person corrects it in the Hetzner console; nothing needs reinstalling.
- **SSH through Access (final state):** tunnel route `ssh.<new-domain>` to `ssh://127.0.0.1:22`. It
  has its own Access application: IT person and owner only, 24-hour session, Binding Cookie off. The
  IT person's computer uses `cloudflared access ssh` as the SSH ProxyCommand, and WinSCP uses it as a
  "local proxy". The port-22 rules are deleted only after this has worked from two machines.
- Emergency way in: the Hetzner web console (Hetzner two-step login), which works without any network
  port.

### 8.3 Monitoring and alerts

Alerts go by email to the owner and the IT person, through Healthchecks.io (free plan, up to 20
checks). A check alerts when its ping does not arrive on time or reports a failure, so a completely
dead server is also caught.

| Check | How | Every | Alerts when |
|---|---|---|---|
| `dentflow-health` | Timer on the server. (1) Local `/api/health` of every **enabled** DentFlow service (`dentflow` on 8080; before the move only `dentflow-test` on 8090). (2) The public address set with `setup-monitoring.sh --url` (the test address before the move, `app.` from the cut-over), called with a Cloudflare **service token**, which proves DNS, Cloudflare, the gate and the tunnel end to end. (3) Disk below 70 % on `/` and the data disk. (4) `cloudflared`, `clamav-daemon` and every enabled DentFlow service active. (5) Clock synchronised. (6) More than 500 MB memory free. (7) Virus list less than 3 days old. (8) No scan pending for over an hour | 5 min (grace 10) | Any part fails (the message says which) or no ping |
| `offsite-db` | Hourly job (7.2) | 1 h (grace 1 h) | Failure or missed |
| `offsite-files` | Nightly job | 1 day (grace 6 h) | Failure or missed |
| `restore-test` | Monthly job | 31 days (grace 2 days) | Failure or missed |
| `onedrive-weekly` | Laptop task | 7 days (grace 3 days) | Missed |
| Tunnel health | Cloudflare notification "Tunnel health" (if the plan offers it) | live | Tunnel down or degraded |
| DentFlow itself | Security notification to the coordinator | live | Backup failed, virus found, account locked |

The service token reaches only a separate Access application for exactly `/api/health`, which returns
nothing but `ok` and the version. It cannot open any other page. The alert path is tested before
go-live by stopping the test service and waiting for the email.

### 8.4 Security review before staff use it

Done on the test instance and the empty production setup (runbook phase S), and repeated at T+7:

1. From outside (a scan with `nmap` from a network that is not allow-listed): no open TCP port on
   the server's IPv4 or IPv6 address. Until T+7, only port 22 answers, and only from the allow-listed
   addresses.
2. `http://<server-ip>:8080` and `:8090` time out. Every DNS name under the domain answers with a
   redirect to Cloudflare's login (302 to `*.cloudflareaccess.com`), never with DentFlow.
3. A non-@mkroots.net email address receives no code.
4. Cookies: `__Host-…`, Secure, HttpOnly, SameSite=Lax. Headers: CSP, nosniff, frame DENY (and
   HSTS after week 1).
5. A write request with `Origin: https://example.com` gets 403. After eight wrong passwords, the next
   try is refused for 15 minutes (test with a demo account).
6. Virus test button: caught and quarantined. An uploaded `.html` file downloads as an attachment
   and never opens as a page.
7. `sudo -u dentflow cat /etc/cloudflared/tunnel-token` is refused. The token, `rclone.conf` and
   the env files have the permissions in 7.4. `systemd-analyze security dentflow` is recorded and must
   not get worse after later updates.
8. Every account (Cloudflare, Hetzner, Backblaze, Healthchecks, Zoho admin) has two-step login, and
   no login is shared.

**Optional external test:** a professional penetration test of `test.<new-domain>`, using demo data
only, never real data. The tester's email is added to the test gate for the testing window. It is a
one-off cost, priced by quote. The owner decides whether to order it before the move or after Stage 3.

### 8.5 Routine

- **Owner, weekly (5 minutes):** the Healthchecks dashboard is all green; Setup → Backup shows today's
  lines; no unknown names in Login activity.
- **IT, monthly:** `apt list --upgradable` is empty or explained; Node and cloudflared versions are
  current; the Cloudflare settings in 5.15 are unchanged; the Access user list matches the staff list;
  the `systemd-analyze` score is unchanged.
- **Every 6 months:** restore drill with the printed keys (7.6), and review who has any account access.

## 9. Stage 3: two-step sign-in (version 1.4)

### 9.1 What staff will see

- **Once:** after signing in with their password, "Set up two-step sign-in". They scan a QR code with
  an authenticator app on their phone (Microsoft Authenticator, Google Authenticator, Zoho OneAuth or
  any other code app), type the 6-digit code it shows, and get 10 backup codes to print or save away
  from the phone.
- **Every sign-in after that** (at most once a week per device, because sessions last 7 days):
  password, then the 6-digit code. The code screen uses the same frame as the new sign-in page.
- **Risky actions** (9.3) ask for a fresh code if none was entered in the last 10 minutes.
- **A sign-in from a new device** sends them an email ("New sign-in to DentFlow: Chrome on Android,
  Egypt, 10:42").
- **A new password** must be at least 10 characters and must not be a common or breached password.
  Nobody is forced to change a good password. Someone whose current password breaks the new rule is
  asked once, at their next sign-in, to choose a new one.

### 9.2 Rules

| Rule | Value |
|---|---|
| Codes | Standard TOTP (RFC 6238): SHA-1, 6 digits, 30 seconds. One step of clock drift (±30 s) is accepted. A code already used is never accepted again |
| Wrong codes | 5 wrong codes or backup codes within 15 minutes lock code entry for 15 minutes, and the coordinator is alerted (as with passwords) |
| Backup codes | 10 codes, each single-use, in the form `XXXX-XXXX` (40 bits of randomness). Stored only as keyed hashes. A new set replaces the old one. A banner suggests a new set when 3 or fewer are left |
| Sessions | 7 days from sign-in (`SESSION_DAYS = 7`). A session exists only after the code step |
| Step-up | A code (or backup code) entered within the last 10 minutes in this session covers further risky actions |
| Passwords | 10 to 128 characters. Refused if on the bundled list of the 100,000 most common passwords, or if it contains "dentflow", "mkroots", "mk roots" or the person's email name. P7: also refused if the Have I Been Pwned range service lists it (k-anonymity: only the first 5 characters of the SHA-1 hash leave the server; skipped silently if no answer within 3 s). No composition rules and no forced periodic change |
| New devices | A long-lived device cookie (`__Host-dfdevice`, random, HttpOnly, 400 days). A full sign-in from a device not seen before for that person sends them an in-app notice and an email (security emails always go out) and appears in Login activity. Devices used during a person's own enrolment are recorded silently |
| Grace period | From the release, each person may choose "Remind me at next sign-in" for up to 7 days. After that, no access without setting it up |

### 9.3 Risky actions that ask for a fresh code

| Group | Actions (routes) |
|---|---|
| People, roles and access | Add a person, change a person (role, department, email, active, password), email a sign-in, sign out a session, sign out everyone else, add/change/remove departments and their tools, reset someone's two-step sign-in |
| Own security | Change own password, move two-step to a new phone, new backup codes |
| Accounting | Post an entry, void an entry |
| Settings | Every change in Setup → Email (including the company email domain and the address for email links), Backup, Access (the CEO overview switch) and the new Security tab (5.10) |
| Deleting | Delete a file, a marketing photo or video, a device or an episode (both remove media files); archive or restore a project; delete a project, if that is ever added |

**Builder:** the server answers these routes with 403 `{ error, step_up: true }` when there is no
fresh code. The browser shows the code dialog and resends the request. `sessions.stepup_at` records
the time.

### 9.4 Lost phone and other recovery

| Situation | What happens |
|---|---|
| New phone, old one still works | My account → "Move two-step to a new phone": confirm with a current code, scan the new QR |
| Phone lost, backup codes available | Sign in with a backup code, then "Move two-step to a new phone" |
| Phone and backup codes lost | The coordinator checks it is really the person (in person or on a video call, never by email or chat alone), then Setup → People → "Reset two-step sign-in". This needs the coordinator's own fresh code. All the person's sessions end, they set up again at the next sign-in, the reset is logged, and the CEO and the person are emailed |
| The coordinator loses phone and codes | The IT person runs `sudo -u dentflow node /opt/dentflow/app/server-setup/reset-two-step.js <email>` on the server. It is logged, and the CEO and the coordinator are emailed |
| Server clock wrong, or a code fault blocks everyone | Emergency switch `TWO_STEP=off` in `/etc/dentflow/dentflow.env`, then restart. Code prompts stop. While it is off, a red bar shows to the coordinator and a security alert goes out daily. Used only until the fault is fixed |

### 9.5 Coordinator tools

Setup → People gets a column "Two-step: on / not set up (n days left) / reset pending". Login activity
shows code failures, lockouts, resets and new-device sign-ins.

### 9.6 Enrolment plan

| Day | What | Who |
|---|---|---|
| E−7 | 1.4 tested on a fresh test instance (`--test-instance --reset`). Owner, one lead and one site engineer enrol there as pilots. Message to staff in Arabic and English: what is coming, which apps to install, "keep your backup codes away from your phone", "nobody will ever ask for your code" | Owner, IT |
| E−2 | Reminder: install an authenticator app now | Owner |
| E−1 (Thursday, after hours) | 1.4 installed on the server (update mode, with automatic snapshot and revert). The coordinator enrols first, then checks one reset on a test account | IT, owner |
| E (Sunday) | Help desk 09:00–13:00 in the office. Leads enrol first, then everyone at their next sign-in. Site engineers get phone support | Owner |
| E+1 to E+6 | The coordinator follows the People column and chases anyone not enrolled | Owner |
| E+7 | Grace ends: everyone active is enrolled, or deactivated | Owner |
| E+14 | Review: lockouts, resets, new-device alerts, support questions | Owner, IT |

Shared office computers (for example at reception) are fine, because each person signs in with their
own account and their own phone. No account is ever shared.

### 9.7 Builder details

- Data, all additive: `users.totp_secret_enc`, `users.totp_enabled_at`, `users.totp_last_step`,
  `users.password_upgrade_needed`; table `backup_codes (id, user_id, code_hash, used_at, created_at)`;
  table `user_devices (id, user_id, device_hash, label, first_seen, last_seen, ip)`;
  `sessions.stepup_at`; table `pending_signin (token_hash, user_id, expires_at)`, single-use, 5 minutes,
  created by the password step and turned into a session by the code step.
- Secrets are encrypted with AES-256-GCM. The key lives in `/etc/dentflow/totp.key` (32 random bytes,
  root-only). The service receives it with `LoadCredential=totp-key:/etc/dentflow/totp.key`; on
  Windows (rollback only) DentFlow reads the file named by `TOTP_KEY_FILE`, and 1.4's `start.bat`
  sets `TOTP_KEY_FILE=C:\DentFlow-secrets\totp.key` when that file exists. The key never goes inside
  the `dentflow` folder, so it is never packed into a release or copied with the data. Without the key,
  1.4 refuses to start while any account has two-step sign-in on, with a clear message, instead of
  locking everyone out. Backup codes are HMAC-SHA256 hashed with a
  key derived from the same key.
- The QR code is drawn by a small self-hosted library (allowed by the CSP; no outside request) from
  `otpauth://totp/MK%20Roots%20DentFlow:<email>?secret=…&issuer=MK%20Roots%20DentFlow&digits=6&period=30`.
- The weak-password check happens at sign-in, while the typed password is briefly in memory. It sets
  `password_upgrade_needed`, and the person chooses a new one once after the code step.
- `reset-two-step.js` works like `reset-password.js`, logs, and emails the alerts.
- Tests: replayed code refused; ±1 step accepted, ±2 refused; lockout after 5 wrong codes; each backup
  code works once; step-up asked on each route in 9.3 and on no other; a 1.4 session expires after 7
  days; a new device emails, a known one does not; `TWO_STEP=off` shows the red bar; 1.3 starts on a
  database migrated by 1.4.

### 9.8 When Stage 3 starts, and going back

- Earliest 14 days after the move, and only once Stage 2's acceptance criteria (12.1) have held for
  7 days in a row.
- If Stage 3 goes live before the Stage 2 rollback window closes (30 days after the move), the
  laptop rollback (runbook R2) includes copying `totp.key` to `C:\DentFlow-secrets\` on the laptop,
  and 1.4's program files are already on the laptop (6.8 step 6). The runbook has both steps.
- Going back from 1.4 to 1.3: `install-on-cloud-server.sh --rollback`. 1.3 ignores the new columns
  and tables, so people then sign in with password only (behind the gate) until 1.4 is fixed.

## 10. Legal gate: Egypt Personal Data Protection Law 151/2020

**Rule:** no real DentFlow data, not even the rehearsal copy, goes to the server in Germany (or to
Backblaze in the Netherlands) until the owner has the lawyer's **written** answer, and any steps it
requires are done or scheduled in writing. The smoke tests with demo data are not affected.

**What DentFlow holds** (for the lawyer): staff names, work emails and phone numbers; sign-in records
with internet addresses and devices; handwritten signature images; doctors' and clinics' names and
project details; reception call logs (callers' names and phone numbers); clinic photos and videos,
which may show people; lab/case jobs, which may include patient case files (possibly health data);
and accounting entries with supplier and customer names and amounts.

**Who would process it:** Hetzner (Germany, hosting), Cloudflare (traffic passes through its network
and is decrypted at its edge; it sees staff emails at the gate), Backblaze (Netherlands region,
encrypted backups only), Microsoft OneDrive (encrypted backup copies), and Zoho (email, as today).

**Questions to send (in writing):**
1. Is keeping and processing this data on servers in Germany and the Netherlands, with Cloudflare in
   the path, a cross-border transfer under Law 151/2020 and its executive regulations?
2. If so, what must MK Roots have before the move: a licence or permit from the Personal Data
   Protection Centre, registration, consent or notice to staff and clients, and data-processing
   agreements with Hetzner, Cloudflare, Backblaze and Microsoft?
3. Do any of these categories count as sensitive data, for example health data in lab/case files or
   signatures, and what extra conditions apply?
4. Are the retention periods acceptable: sign-in records, 30-day locked backups, daily backups kept
   for one year?
5. What must staff be told about sign-in records and new-device alerts?

If the answer rules out hosting abroad, or needs a permit that takes months, the owner decides between
waiting and choosing a host in Egypt. That would be a new design, because this spec assumes Hetzner
Germany.

## 11. Costs

Prices exclude VAT and local taxes and must be checked on the order day. They changed several times
in 2026.

| Item | Cost | Note |
|---|---|---|
| Hetzner 8 GB server, Germany | **About €9–36 a month**, depending on which 8 GB plan can be ordered | Published September 2026 prices: CX33 (4 shared vCPU, 8 GB, 80 GB disk) €8.99; CPX32 (4 vCPU, 8 GB, 160 GB disk) €35.99. Hetzner raised cloud prices on 1 April and 15 June 2026. On 7 October 2026 its own plan pages showed the 8 GB plans as "currently unavailable" (see 13) |
| Hetzner Backups | +20 % of the server price (about €1.80–7.20) | Daily, 7 kept |
| Public IPv4 address | €0.50 a month | |
| Domain at Cloudflare | About US$10–11 a year for a `.com` (Cloudflare charges cost price; other endings differ) | Auto-renew on |
| Cloudflare (Free plan) + Zero Trust (Free, up to 50 users) | €0 | A payment card must be on file for Zero Trust. More than 50 users needs a paid plan per user |
| Backblaze B2 (if section 7 is approved) | US$6.95 per TB per month; first 10 GB free; downloads free up to 3× the stored amount | For example 200 GB of files plus database copies is about US$1.50 a month. Object Lock costs nothing extra |
| Healthchecks.io | €0 (free plan, up to 20 checks) | |
| OneDrive | Existing subscription | Needs free space of about twice the uploads |
| Optional external security test | One-off, by quote | Owner's decision (8.4) |

**Monthly total:** about **€11–44** for the server, its backups and its address (CX33: 8.99 + 1.80
+ 0.50; CPX32: 35.99 + 7.20 + 0.50), plus a few dollars for B2 and about US$0.90 a month for the
domain.

Sources: [Hetzner price increases 2026 (Findstack)](https://findstack.com/resources/hetzner-price-increase-2026),
[Hetzner cost-optimized unavailability (Vincent Schmalbach)](https://www.vincentschmalbach.com/hetzner-cheap-cloud-unavailable-price-increases/),
[Hetzner cloud plans](https://www.hetzner.com/cloud/regular-performance/),
[Backblaze B2 pricing](https://www.backblaze.com/cloud-storage/pricing),
[Cloudflare Registrar](https://www.cloudflare.com/products/registrar/),
[Cloudflare Zero Trust free plan](https://blog.cloudflare.com/teams-plans),
[Cloudflare Access session management](https://developers.cloudflare.com/cloudflare-one/identity/users/session-management/),
[cloudflared package repository](https://pkg.cloudflare.com/index.html).

## 12. Acceptance criteria

### 12.1 Stage 2 is done when

1. Gate 0 (the lawyer's written answer) was in hand before any real data reached the server.
2. The same 1.3 build ran on the laptop for at least 3 working days with no blocker. On move day
   `VERSION` and the sha256 of `server.js` match on both machines.
3. The rehearsal (runbook phase R) gave `ALL SAME` and `RESULT: OK`. Its timings fit the cut-over window,
   the restore drill with the printed keys passed, and the rollback rehearsal recovered the test entry
   and its file.
4. At cut-over, `dbcheck compare` of the laptop's and the server's reports printed `ALL SAME`, and
   the server's report ended `RESULT: OK`, **before** DentFlow was first started on the cloud.
5. From outside, the server answers on no port (from T+7; until then only SSH from the two allowed
   addresses). Every hostname under the domain sends visitors to the Cloudflare login. A
   non-@mkroots.net address receives no code.
6. A 200 MB PDF and a 1 GB video upload and open, from a desktop and from a phone on mobile data. An
   upload interrupted for 20 seconds carries on by itself. A file over the limit is refused **before**
   it is sent.
7. An expired gate session (tested with a 15-minute session and with "Revoke") never shows "Failed to
   fetch". Typed text survives.
8. Android and iPhone home-screen icons show DentFlow's name and icon and open without a sign-in loop.
   An email link lands on the right item after the code step.
9. Login activity shows real public addresses. The DentFlow cookie is `__Host-…`, Secure and HttpOnly.
10. The test email from Setup arrives through port 587.
11. In-app backup, hourly off-site copy, nightly files copy and Hetzner Backups all show OK. The
    monthly restore test has run once by hand.
12. A reboot brings everything back by itself. Stopping the test service produces an alert email
    within 15 minutes.
13. The strict CSP is enforced from T+7 after 7 days with no DentFlow-caused reports. The Access-pass
    check is enforced from T+7. SSH goes through Access and port 22 is closed.
14. The laptop cannot run DentFlow on the old data: no Startup shortcut, no scheduled task, start
    files renamed, moved mode in place. The old address shows the "moved" page until T+14.
15. Every PC and phone on the inventory sheet is ticked. Every active person has signed in on the cloud.
16. The security review (8.4) passed, with its results recorded.

### 12.2 Stage 3 is done when

1. By E+7, 100 % of active accounts have two-step sign-in on, or are deactivated.
2. Every test in 9.7 passes on the test instance and again on the server.
3. One real coordinator reset and one IT break-glass reset were tested on test accounts, each logged
   and alerted.
4. Each action in 9.3 asked for a fresh code in a click-through, and no other action did.
5. The emergency switch was tested on the test instance, and 1.4 → 1.3 rollback was tested there.
6. `totp.key` is on the printed key sheet and in the owner's password manager.

## 13. Risks and open points

| Risk or open point | How it is handled |
|---|---|
| **Hetzner 8 GB availability and price.** On 7 Oct 2026 Hetzner's pages marked the 8 GB plans as unavailable, and prices rose twice in 2026 | The owner opens the Hetzner account and checks availability now, during Stage 1, because identity checks take days and stock changes from day to day; the server can be ordered and left empty (it costs from the order day). If no 8 GB plan in Germany can be ordered by T−14, the owner decides: wait, use an 8 GB plan in Hetzner's Helsinki (Finland, EU) location (the lawyer's answer must then cover Finland), or another EU provider. The design does not depend on which. |
| Disk size depends on the uploads, which have not been measured (they are not read during this work, for privacy) | The owner measures them in preparation (runbook P11). Rule: disk ≥ 2 × uploads + 30 GB, otherwise a bigger plan or a Volume (7 and 6.4 apply) |
| Zoho plan may not allow sending from outside apps (Zoho's free plan offers no SMTP/IMAP access) | Checked in preparation. If needed, one paid Zoho seat (or an alias on a paid seat) for the DentFlow sender mailbox. App-specific password if that mailbox has Zoho two-step login |
| More than 50 people would need a paid Zero Trust plan | The staff sheet counts them in preparation |
| Cloudflare's dashboard names change over time | The runbook gives both the older and newer menu names where known. Behaviour is checked by tests, not by menu names |
| Stage 1 names assumed here (for example `DENTFLOW_TEST`, the clean-up flag) may differ in the final 1.2 | 1.3 adapts to the names 1.2 actually uses; the runbook checks the behaviour. Names were checked against the Stage 1 spec v2 of 7 October 2026 |
| The Stage 1 spec says Stage 2 moves "the same 1.2"; this spec moves 1.3 (section 2) | Same principle (one build on both machines). The Stage 1 spec's wording should be updated when it is next revised. If the 1.3 items fit into 1.2, there is no 1.3 |
| A separate 1.3 puts the move at least 14 days after Stage 1, the far end of "1–2 weeks" | Any slip in Stage 1, 1.3 or the lawyer's answer moves T0 by a week (always a Thursday). The owner decides at Gate 1 |
| Rehearsal data reaches Backblaze with a 30-day lock that nobody can lift | Covered by Gate 0 (the lawyer's answer covers Backblaze too). The rehearsal copies are the same data that goes there a few days later |
| Legal answer delayed | Phases B, C, I and S (no real data) go ahead. Phase R and the move wait |
