# DentFlow 1.2 — changes from the owner's first look (acceptance round 1)

Date: 2026-10-10. Source: the owner's review of the 1.2 test copy (Task 37). These changes ship in 1.2.0, before go-live.
Binding: everything in the Stage 1 spec (2026-10-06-redesign-and-fixes-design.md) and its Global Constraints still holds:
nullable columns, backfills on every start, 1.1 must still run on an upgraded database (R1), the gold rule, CSP (no inline styles),
Western digits, plain words.

## Owner decisions (2026-10-10)

| # | Decision |
|---|----------|
| C1 | Signing is by **typed name only**. The drawing pad is removed. |
| C2 | Verification stays **lead of the department, coordinator or CEO** (already enforced; add tests that members never see Verify). |
| C3 | The **Team** section is not shown in a department that has only one active person (today Admin and Reception). |
| C4 | Notifications: unanswered requests get an **URGENT reminder after 12 h**; **read notifications are deleted after 24 h**. Requests themselves are never deleted. |
| C5 | Only **@mk-roots.com** email addresses can sign in and be used for accounts. |
| C6 | A **subtle background animation**: the owner picks one of three previews first (A clinic plans, B warm light, C blueprint grid). |
| C7 | **Notifications for every kind of event**, and **major notifications** for requests, problems and submissions that come from another department: red banner until opened, email, sound, red count on the menu. |
| C8 | **"Seen by"** on requests, problems, submissions and papers/files: shown to the sender, the leads of the departments involved, the coordinator and the CEO. |
| C9 | Marketing can add the **link of a podcast episode**. |
| C10 | **Documents and Papers merge** into one section called **Papers**. |
| C12 | (2026-10-12) The app is renamed **Roots** (was DentFlow) everywhere people see it. Technical names (folders, file names, cookies, headers, env vars, package file name) stay. |
| C11 | Visibility is unchanged: a department sees its own work and what is requested of it; the coordinator and CEO see everything. Every new feature above follows this. |

## C1 Typed signature

- The sign-on modal and the submit form show one text box: "Type your full name to sign", prefilled empty, with the account's
  name shown underneath as a hint ("Your name on DentFlow: Nour Hassan").
- The typed name must match the account's name, ignoring case, extra spaces and Arabic/Latin diacritics differences listed in
  the plan. Mismatch: "Type your name exactly as it is on your account: <name>." (no request sent).
- Preview: the name rendered live in a handwriting font, with a stamp line under it: `<name> · <email> · <date> <time>`
  (fmtDate/fmtTime, Western digits). Arabic names use an Arabic handwriting font.
- On submit the client renders the signature (name in the handwriting font + the stamp line) onto a canvas and sends it as the
  existing PNG data URL, so the stored format, validSig and 1.1 rollback are unchanged. The server additionally stores
  `signature_name` (the typed text) and checks it against the account name the same way (never trust the client).
- Sign once per project (decision 12) keeps working: the stored project signature is the typed-name PNG.
- Old drawn signatures (1.1 data, demo SVGs) still display as before.
- Fonts: two free, open-licence handwriting fonts (one Latin, one Arabic), self-hosted under public/fonts like IBM Plex,
  downloaded only from their official source after the owner approves. No Google Fonts link.

## C3 Team section

- The department's Team tab/section is hidden when the department has at most one active member (leads + members).
  The coordinator and CEO still manage people in Setup → People. It reappears automatically when a second person joins.
- No setting, no migration.

## C4 Clean-up and reminders

- Hourly sweep (same timer style as the backup check, clamped env knob for tests): delete notifications that were read
  more than 24 h ago. Unread notifications are kept until read.
- Safety cap: at most 300 notifications per person; beyond that the oldest READ ones go first, then the oldest unread.
- Requests still `open` (not accepted, declined or done) 12 h after creation get ONE urgent reminder (a major notification,
  see C7) to the receiving department's lead and the tagged person (if any), and to the coordinator. Never repeated for the
  same request; reopening a request starts a new 12 h clock.
- Sessions past expiry and logins older than 180 days are deleted by the same sweep. Activity (the audit trail) is kept.
- Nothing else is deleted. Requests, problems, submissions, papers and media are records and stay.

## C5 Company email only

- Setting `email_domains`, default `mk-roots.com` (comma-separated list; the demo seeds `mk-roots.com,dentflow.local`
  so the sample accounts keep working in test copies).
- Creating or editing a person with an email outside the list: 400 "Use a company email address (@mk-roots.com)."
- Sign-in with an account outside the list: refused with the same wording, EXCEPT `admin` accounts, so the coordinator can
  never lock everyone out. Setup → People shows a warning list "These accounts can't sign in until their email is changed".
- Go-live checklist (Task 38): fix every listed account before letting staff in.
- Password reset links and alert emails only ever go to allowed addresses.

## C6 Background

- Built only after the owner picks A, B or C (or none). Rules from the previews: behind the panels only, transform/opacity
  animation only, paused when the tab is hidden, still with prefers-reduced-motion, still or half as busy at ≤ 760 px,
  a personal on/off switch in My account (stored on the account), no effect on the gold rule or text contrast.

## C7 Notifications

- Event catalogue: every action that changes something another person cares about notifies them, following C11
  visibility. The plan lists every route and its recipients; anything the 1.1/1.2 code already notifies stays.
- Major notifications (`major = 1` on the notification row): a request to your department or to you, a problem reported on
  your department's project or tagged to your department, a submission waiting for your verification, the 12 h urgent
  request reminder, and returns of your own submission.
  - Red banner at the top of the app until the person opens that item (one banner listing the count if several).
  - Email to the person's address when email is set up and the person has email alerts on (existing setting).
  - A short sound when it arrives while DentFlow is open (generated in the browser, no audio file; after the person's first
    click on the page; a "Sound for urgent alerts" on/off in My account).
  - A red count next to the department (or Requests) in the menu.
- Normal notifications keep the bell behaviour from Task 22.

## C8 Seen by

- Opening a request, problem, submission or paper/file records (item, person, first opened time) once per person.
- Shown as "Seen by Nour, Karim · 2 hours ago" (newest first, "+3 more" expands) only to: the sender/uploader, leads of the
  departments involved, the coordinator and the CEO. Others never receive the list from the API.
- The person's own opens are not listed to themselves.

## C9 Podcast link

- Podcast episodes get an optional `link` (http/https only, max 500 characters), editable by Marketing; shown as
  "Listen" opening in a new tab with rel="noopener noreferrer".

## C10 Papers

- One "Papers" section replaces the separate Documents and Papers places. Inside a project: that project's papers.
  At department/company level: a filter "This project / Department / Company documents". Uploading company or department
  documents stays coordinator/CEO only; project papers keep their current rules.
- Data stays where it is (no table merge), so 1.1 still reads it after a rollback. Old links/routes to Documents redirect.
