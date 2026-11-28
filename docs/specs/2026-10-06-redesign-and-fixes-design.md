# DentFlow 1.2: redesign, sign-in page, usability and bug fixes (Stage 1, on the laptop)

Spec v2 · 7 October 2026 · Owner: MK Roots (coordinator) · Status: **awaiting owner approval (v2)**

This replaces spec v1 of 6 October 2026. The bug reference is Appendix A
(`docs/specs/2026-10-06-appendix-a-verified-bugs.md`), reconciled in section 18. Stages 2 and 3
(the cloud move and the security work) are covered by a separate spec, "DentFlow Stages 2–3:
cloud move and security" (planned file `docs/specs/2026-10-07-stage-2-cloud-and-stage-3-two-step-design.md`, still being
written), called **the Stage 2–3 spec** below.

**How to read this.** Sections 1–16 are for the owner and use plain words. Section 17 has the
technical details for whoever builds 1.2 (called **the builder**). A **test copy** is a private copy
of DentFlow on the laptop that staff cannot reach, cannot send emails and cannot touch backups.

### What changed since v1

- The rollout now has three stages, and this spec covers only Stage 1, on the laptop (section 2).
- All your decisions of 6–7 October are recorded in one table (section 3).
- The 54 review findings on v1 are resolved. The main ones: a checked backup before go-live; a test copy
  that cannot email anyone or touch real backups; a sign-in page that switches itself off completely once
  you are in; and code-split rules that keep the Finance board working.
- Small things the cloud will need are built into 1.2 now but switched off on the laptop. Stage 2 then
  moves exactly the same version, so going back is only ever a data move.
- Every tester item is covered (section 7.10). None was dropped.

---

## 1. Goal, and what "done" means

The goal is to make DentFlow feel like MK Roots' own polished ERP: one calm, consistent look, a signature
sign-in page, screens that fit how each role really works, and every verified bug fixed. What already works
does not change (department isolation, verification, accounting rules), except for the two rule changes
you approved: signing once per project (7.3) and who may change a Delivered project (7.4).

Stage 1 is done when:

1. Every screen uses the visual system in section 5.
2. The locked sign-in page is live, with the vector logo everywhere (unless you upload your own logo
   in Setup → Branding).
3. All 37 items in Appendix A are fixed. Every server item has an automated test, every screen item has
   a scripted browser check, and every text-only item has a line in the checklist (section 12).
4. The usability changes are in place for every role, and every tester item is covered.
5. Going live keeps all existing data. A checked backup is taken first, and the way back has been rehearsed.
6. 1.2 has run on the laptop for at least 7 days with no open blocker. Only then may Stage 2 start.

## 2. The three stages

| Stage | What | Where | When | Described in |
|---|---|---|---|---|
| **1** | Redesign, sign-in page, usability changes, all bug fixes, safety tools, big-file uploads in pieces, cloud switches (off) | The laptop, on the office network, as today | After you approve this spec and accept the test copy | This spec |
| **2** | Move the same 1.2 to Hetzner Cloud (Germany) behind Cloudflare Tunnel and Cloudflare Access. The laptop server is retired, with a way back | Cloud | 1–2 weeks after Stage 1, once 1.2 has run 7 days with no open blocker and the lawyer has answered the PDPL question | Stage 2–3 spec |
| **3** | Two-step sign-in codes (TOTP) inside DentFlow, plus the remaining security items | Cloud | Once everyone is settled after Stage 2 | Stage 2–3 spec |

Why three stages: a new look, a new address and a new weekly email code on the same morning would multiply
support calls, and nobody could tell what broke. Because the laptop and the cloud run the same version
during Stage 2, rolling back is only a matter of moving data.

## 3. Decisions

### 3.1 Owner decisions (final)

| # | Topic | Decision |
|---|---|---|
| 1 | Visual direction | "Refined dark": charcoal and MK Roots gold, cleaned up |
| 2 | Typeface | IBM Plex Sans and IBM Plex Sans Arabic, stored inside DentFlow (no Google request) |
| 3 | Type sizes | Six sizes on every app screen |
| 4 | Icons | One outline icon set everywhere |
| 5 | Decoration | No gradients, glow, serif headings or uppercase "eyebrow" labels on app screens. The logo keeps its metallic gold and the sign-in page keeps its "katchow" glow, as you asked |
| 6 | Finance board | Restyled to match the rest of DentFlow; the Neon theme is removed |
| 7 | Sign-in page | Locked prototype (section 6): giant engraved MK, with a semi-transparent M and a bright gold K. A light sweep at the start, then the "katchow" streak from M to K every 5 s, lasting 1.9 s with one smooth ease, paused while typing, while the tab is hidden and for reduced motion. Clinic floor plans at the sides and softly behind the form, corner marks, one logo only |
| 8 | Footer and clock | Left: "MK Roots · Medical turnkey projects". Right: "DentFlow · Tuesday, 6 October 2026 \| 09:05:07 PM": a live 12-hour clock with two-digit hours, minutes and seconds and AM/PM, taken from the viewer's own device |
| 9 | Helper line | "Every project, from design to delivery, in one system." |
| 10 | Logo | The vector redraw replaces the PNG everywhere: in the app, the browser tab icon, phone home-screen icons and the desktop shortcut icon |
| 11 | Branding | The sign-in **photo** option is removed from Setup → Branding. Logo upload stays. Photos already uploaded stay on disk, unused. README and Guide are updated |
| 12 | Signatures | Sign once per project. Later submissions on that project use the stored signature through a "Confirm with my signature" step (you can still draw a new one). Each submission still records who confirmed it and when. This deliberately replaces today's rule of a fresh signature on every submission |
| 13 | Delivered | Only that department's lead, the coordinator or the CEO may mark a project Delivered, and only they may move it back out of Delivered |
| 14 | Project budgets | Coordinator, CEO and accounting lead (the guide is corrected) |
| 15 | Old notifications | Old **read** notifications are cleared once at go-live, after a checked backup, with a stored note so it can never run twice. Unread ones are kept |
| 16 | Lab / case jobs | When creating a project, the lead chooses "Clinic fit-out" (photo requests created as today) or "Lab / case job" (no site photo requests) |
| 17 | Rollout | Three stages (section 2) |
| 18 | Big uploads | Big files are sent in pieces (resumable, each piece under 100 MB), so 200 MB papers and 1 GB videos keep working behind Cloudflare. Needed for Stage 2; planned for Stage 1 (section 9). If they are late they follow as 1.2.1 on the laptop, and Stage 2 never starts without them (3.2) |
| 19 | Cloud server (Stage 2) | Hetzner Cloud, Germany, 8 GB RAM, with ClamAV virus scanning of uploads |
| 20 | Security design (Stages 2–3, approved) | A new separate domain bought at Cloudflare (mkroots.net website and Zoho email untouched). Cloudflare Access lets in only @mkroots.net addresses and remembers a device for 7 days. Cloudflare Tunnel, so the server has no open inbound ports, with admin SSH also through Access. TOTP two-step codes for everyone, with 10 backup codes; the coordinator can reset them (logged and alerted). 7-day DentFlow sessions. A step-up code for risky actions: people, roles and access; posting or voiding accounting entries; email, backup and security settings; deleting files or projects. Breached or common passwords blocked (minimum 10 characters, no forced changes). New-device sign-in emails. admin@dentflow.local replaced by a real address. No shared accounts |
| 21 | Hosting facts (Stage 2) | Node.js 24 LTS. Zoho mail through port 587 with STARTTLS (Hetzner blocks 25 and 465). The verified list of Cloudflare features kept off on the DentFlow address: Rocket Loader, Email Address Obfuscation, Speed Brain, automatic Web Analytics, Bot Fight Mode, Early Hints, Cloudflare Fonts, Zaraz, Hotlink Protection, Always Online, 0-RTT and "I'm Under Attack"; no caching of app files (a "bypass cache" rule). Auto Minify no longer exists at Cloudflare. 1.2 already handles the weekly Access expiry, the real visitor address (CF-Connecting-IP only), the connection timing (DentFlow keeps idle connections open longer than Cloudflare's tunnel does), refusing to start on missing data, and the checked snapshot tool (section 9). Retiring the laptop server after the move (Startup shortcut removed, `start.bat` disabled, with a way back), resetting the settings that came from the laptop (backup folder, email), moving staff shortcuts and home-screen icons, and a dress rehearsal on the real server are covered in the Stage 2–3 spec |

### 3.2 Choices the builder made for you (you may overrule any of them)

| Topic | Choice | Why |
|---|---|---|
| Version history | See open question 1 | Your call |
| "In progress" colour | A gold-tinted badge, never solid gold. Solid gold stays only on the one main button, the active tab or menu item, focus rings and the logo | Removes v1's contradiction and keeps your approved colour meanings |
| One word for "verified" | "Checklist items" everywhere. Setup → "Submission tasks" is renamed "Checklist items" | One meaning on cards, drawer and tabs |
| Accounting dates | 06/10/2026 (day/month/year, Western digits) in Arabic and English | Clear for accountants; no reordering in Arabic |
| Arabic chart labels (U6) | Hidden direction marks are removed, so dates read 22/7 | Simplest, and reads as expected |
| Arabic messages from the server (U10) | Every accounting message is sent in both languages, and the screen shows the right one | Same pattern DentFlow already uses in one place |
| Back and Forward buttons (U3) | They return you to where you were; new pages open at the top | Natural browser behaviour |
| Delivered with unverified checklist items (U4) | A warning that lists them; never blocked | Your rule is about who delivers, not when |
| Notification ids (A9) | A wrong format is refused with a clear message | Clean, and the app never sends it |
| Repeated "before photo missing" alert (A12) | Kept; the alert is accurate. The new Save bar for levels (7.3) stops accidental repeats | No information is hidden |
| Projects tool switched off (A16) | Leads and members are blocked; the coordinator and CEO keep their override, as for every other tool | Consistent with all other tools |
| Big-file pieces | Built in Stage 1 (pieces of up to 50 MB). If they are late, Stage 1 goes live without them and they follow as 1.2.1 on the laptop. Stage 2 never starts without them | Stage 2 must move the same version that ran on the laptop |
| Security header | 1.2 sends the planned Stage 2 security policy in "report only" mode, which blocks nothing. Any problem shows in the browser console during testing and, from staff devices, as a line in the DentFlow window | Proves Stage 2's strict policy will work on every device, at no risk |
| Fonts | One "variable" IBM Plex Sans file (all weights in one file) plus Arabic 400 and 600. If IBM's release has no variable file, three ordinary files (400, 500, 600) are used instead | The sign-in page keeps its locked medium-weight (500) labels exactly; app screens use only 400 and 600 |
| Icon set | Lucide (free, ISC licence), only the icons used, stored inside DentFlow | One clean outline set |
| "Mark done" note on requests | Stored in the request's reply field; the screen labels it by status ("Done note" or "Decline reason") | A request is either done or declined, never both |
| Lab / case job | Keeps the "Approved 3D render or design board" request (an export, not a site photo). All site photos and the handover video are skipped | Matches "no site photo requests" |
| Levels on screen | The "Save 60%?" bar is used on every screen size, not only phones | One behaviour to learn |
| Calls & visits edits | The person who logged it, their lead, the coordinator or the CEO; edited entries show "edited" | Same rule as other records |
| Team contact | Work email always; phone only if entered (new optional field in Setup → People and My account) | No phone number exists in DentFlow today |
| Pages left open during go-live | A "New updates · Refresh" note appears by itself; nobody needs Ctrl+F5 | Works on phones and home-screen apps too |
| Offline app ("service worker") | Not added in 1.2 | Avoids stale copies of the app |

### 3.3 Still waiting for your approval, plus one legal gate (all in the Stage 2–3 spec, not part of this approval)

- **Backups, "3-2-1":** hourly database and nightly files to Backblaze B2 Amsterdam, encrypted before
  they leave the server, with a 30-day lock against deletion. Keys are held by you, printed and in a password
  manager. A weekly encrypted copy goes to OneDrive "DentFlow-backups", a restore test runs automatically
  every month, and a full restore drill happens before go-live.
- **Server hardening and monitoring:** automatic security updates, minimal packages, a locked-down service,
  uptime, tunnel and disk alerts, and a security review (pentest) before staff use the server.
- **Legal gate before Stage 2:** your lawyer's written answer on Egypt's PDPL (Law 151/2020) for moving
  personal data to Germany. No real data, not even a rehearsal copy, goes to Germany before it. (Open question 3 asks
  whether the same question should cover the OneDrive backup folder used in Stage 1.)

## 4. In scope and out of scope

**In scope (Stage 1):** everything in sections 5–10: the visual system, the sign-in page and logo, the usability
changes for every role, the lab / case job choice, all 37 Appendix A items plus the two side findings of A23,
big-file uploads in pieces, the safety tools (checked snapshot, test copy, data guard), the cloud switches
(off on the laptop), the documentation, and go-live and rollback on the laptop.

**Out of scope:**

| Item | Where it is handled |
|---|---|
| Hetzner server, Cloudflare domain, Tunnel and Access; the installer rewrite (no Caddy, no open ports); Cloudflare settings; ClamAV; settings reset after the move; laptop retirement; staff shortcuts; dress rehearsal on the real server | Stage 2, Stage 2–3 spec |
| TOTP two-step codes, backup codes, step-up codes, 7-day sessions, the new password rules (minimum 10 characters and breached-password block), new-device emails, replacing admin@dentflow.local | Stage 3, Stage 2–3 spec |
| Off-site encrypted backups and server monitoring | For approval, Stage 2–3 spec |
| Strict (enforced) security header; moving the remaining small style attributes into stylesheets | Stage 2. 1.2 prepares for it (section 9) |
| New features: comment threads on requests, calls linked to projects, Sales tools (clients, quotes, leads), ERP phases 2–4 | Later roadmap |
| Splitting server.js into several files | Roadmap part 2. The server fixes in 1.2 are surgical |

## 5. Look and feel

**Colours.**

| Token | Value | Use |
|---|---|---|
| page | `#141312` | page background (also the browser and phone bar colour) |
| panel | `#1B1A18` | cards, panels |
| raised | `#211F1C` | menus, dialogs |
| hairline | `#2C2925` | borders |
| strong line | `#3A352E` | dividers, inputs |
| text | `#ECE6DC` | main text |
| muted | `#A39A8C` | secondary text |
| gold | `#C9A46C` (hover `#D3B07A`, pressed `#B8935C`) | see the gold rule below |

**The gold rule.** Solid gold is used only for the one main button on each screen, the active tab or menu
item, focus rings and the MK Roots logo.

**Status colours** have fixed meanings and always come with a word, so colour is never the only signal:

| Status | Look |
|---|---|
| Brief | blue-grey badge |
| In progress | gold-tinted badge (tint and gold text, never solid gold) |
| Waiting for verification | amber badge |
| Done / verified | green badge |
| Overdue, problem, returned | red badge |

Each badge's text passes the WCAG AA contrast check on the panel colour. The exact tints are tuned in the browser check.

**Type.** IBM Plex Sans and Plex Sans Arabic, stored inside DentFlow. App screens use six sizes (12, 13, 14, 16,
20 and 28 px) and two weights (400 and 600). Numbers use lining, tabular figures, so money columns line up
and "0" never looks like "O". Digits are Western, as today. The sign-in page is a fixed piece of artwork and
keeps the locked prototype's exact type, including its medium-weight labels.

**Components** (one version of each, used everywhere):
- **Buttons:** primary (solid gold, one per screen), secondary (outlined), quiet (text only) and danger. No decorative
  arrows. Directional icons (back, next, open) come from the icon set and flip automatically on Arabic screens.
- **Tabs:** an underline style with a muted count ("Requests 3"). On screens wider than 960 px, tabs that don't fit
  wrap onto a second line. On phones and tablets they scroll sideways, with visible edge arrows. Tabs are never
  faded out or silently cut off. The pill style for sub-tabs is removed.
- **Cards:** flat, with a 1 px hairline border, 8 px corners, and no shadow or glow. A project card shows the phase,
  name, doctor, one progress line ("3 of 4 checklist items verified · 1 waiting for verification") and a progress
  bar whose fill is clearly visible.
- **Tables, forms, dialogs, the project drawer:** one spacing scale (4, 8, 12, 16, 24 and 32 px) and one field style,
  with labels above fields and checkboxes lined up with their labels.
  This also fixes the Papers rows and the "Add device" dialog.
- **Toasts:** bottom-right (bottom-centre on phones), stacking upwards, at most 3 at a time, and never covering the
  page title. Success messages fade after 4 s; errors stay until closed.
- **Signature previews:** at least 240×80 px, and a click enlarges them.
- **Phone layout:** stat tiles sit in an even 2-column grid, and panels (including notifications) keep 16 px side
  margins.
- **Icons:** one outline set (Lucide) replaces ☰, ✕, → and other text symbols.
- **Motion:** only 150–200 ms fades and slides. The drawer animates once when it opens, not on every tab change.
  There is no full-page fade after actions, and reduced motion is respected. The only exceptions are the sign-in
  page's reveal, light sweep and streak.

**Removed:** gradient and glowing buttons, Playfair serif headings, uppercase eyebrow labels, the swirl art and
tagline block on the sign-in page, the Finance "credit card" account tiles with masked numbers, hatched pill bars,
the GitHub-style heatmap, and the Neon theme.

## 6. Sign-in page and logo

**Reference:** `docs/design/signin/signin-prototype.html`, with screenshots `v4_1920.png` and `v4_390.png` next to it.
The production page is rebuilt from it inside the app (section 17.3) and must look the same side by side.

### 6.1 What it looks like (locked)

- A giant engraved MK. The M is semi-transparent with a thin gold outline; the K is bright folded gold.
- A band of light sweeps across the K once at load. From then on, every 5 s, the "katchow" plays: a soft-edged
  streak runs along the M's gold outline, speeds up, and settles across the K with a soft bright glint. It takes
  1.9 s with one continuous ease.
- Faint architectural clinic floor plans on both sides (treatment rooms with dental chairs, sterilisation, X-ray,
  office, WC), also softly behind the form. Fields stay solid. Corner marks frame the sheet.
- The form sits in the open mouth of the K: "Sign in to DentFlow", the helper line "Every project, from design to
  delivery, in one system.", "Company email", a password with Show/Hide, one gold "Sign in" button, and
  "Forgot your password? Ask your coordinator."
- Footer: "MK Roots · Medical turnkey projects" on the left (the company name and tagline from Setup → Branding;
  these are the defaults), and the live date and clock on the right (decision 8).
- There is one logo only. With a mouse on a wide screen, the M and K drift a few pixels with the pointer, as in the
  prototype.

### 6.2 How it behaves

- **Clock:** "09:05:07 PM": always two digits for hours, minutes and seconds, 12-hour with AM/PM, in the device's
  local time. It ticks every second and rolls the date over at midnight. It is exact again the moment a hidden tab
  comes back.
- **Usable at once:** any key press shows the whole form straight away. On computers with a mouse the email field
  already has the cursor. On phones it does not, so the keyboard doesn't jump up.
- **The streak rests** while someone is typing (and for 3 s after), while the tab is hidden, and always for people
  who turned on "reduce motion". With reduced motion everything appears in its final state and only the clock moves.
- **Phones:** the MK sits above the form, the plans are hidden, and there is no scrolling on a 375×667 screen.
- **Same frame, other screens:** the first-time "Choose your password" screen uses the same frame (no intro replay,
  password asked twice). In Stage 3 the two-step code screen will too.
- **Errors:** "Enter your email and password." for empty fields. The server's message for a wrong password.
  "Signing in…" while waiting. The faulty field is marked for screen readers too.

### 6.3 If you upload your own logo

Your logo (from Setup → Branding) replaces the monogram on this page and in the menu. It is shown centred above a
centred form, at most 160×96 px, keeping its proportions. The floor plans and footer stay as they are; there is no
monogram, sweep or streak. Today no logo is uploaded, so the monogram shows.

### 6.4 Built so it never slows anything down

- **After sign-in it is switched off completely:** clock, streak, mouse drift and every listener. Signing out and in
  again never starts a second copy.
- After loading it makes **no** requests to the server. It was measured at 60 frames per second with no long pauses,
  at 1920×1080, 1366×768 and phone size.
- The streak redraws only the monogram (it has its own graphics layer), never the form or the plans. Its glow is
  limited to the area it actually covers, which is about 38% less work per frame.
- Fonts come from DentFlow itself. The page has no inline code, so Stage 2's strict security policy will work
  unchanged.
- A missing or broken animation file never stops anyone signing in.

### 6.5 Logo files

`mk-roots-logo.svg` (full lockup) and `mk-monogram.svg` (MK only) replace `logo.png` in the menu, the start-up
screen and Setup. The browser tab icon (`favicon.svg`), the phone home-screen icons (`icon-192.png`,
`icon-512.png`), the app manifest and the desktop shortcut icon (`for-each-computer/dentflow.ico`) are made from
the vector monogram. The page colour in the manifest becomes `#141312`. Phones and PCs that already have a
DentFlow icon keep the old picture until it is added again. That happens anyway in Stage 2, when every device gets
the new address.

## 7. Usability changes

### 7.1 Everyone

- **Opening page:** people land on their department's main tool (table in 7.2).
- **Headers:** one layout. The title is on the left, actions in a fixed place, and at most one gold button.
- **New pages open at the top.** Back and Forward return you to where you were.
- **Notifications:** a bell icon. The panel opens on "Unread", with a filter for all. Clicking one marks only that
  one as read, and "Mark all read" is a button. The Unread filter asks the server for unread items directly, so older
  unread items are never hidden behind newer read ones. Opening the panel no longer marks everything as read. New staff start with a clean list:
  when someone chooses their first password, the notifications that built up before are marked read.
- **No dead ends:** a link to a project you can't open (another department's) is shown as plain text. If an old
  notification still points to one, DentFlow says "This project belongs to another department" and stays where you
  are, instead of showing "not found".
- **Sidebar badges mean one thing:** the number of open problems (red). Project counts move to the Overview.
- **"Your access was updated"** shows only when your role, department, tools or Overview access really changed.
  It never shows on first sign-in or after choosing a password.
- **Long words and links wrap**, so nothing widens the page. Tables keep their columns and scroll sideways inside
  their panel.
- **Delete is set apart** from Download, Upload and Add.
- **At 1280 px wide,** Overview department tiles and sidebar names never get cut off.
- **Team tab:** each person's work email (click to write) and phone, if entered.
- **Pages left open** during an update show "New updates · Refresh" by themselves.

### 7.2 Where each person lands

| Who | Opens on | A project opens on |
|---|---|---|
| Coordinator | Overview | Overview tab |
| CEO | Overview if allowed in Setup → Access, otherwise the first department | Overview tab |
| Design | Projects | Overview tab |
| Site Engineers | Projects | **Levels** tab (every screen size) |
| Installation Engineers | Projects | **Levels** tab |
| Marketing | Content | the Marketing project page |
| Sales | Projects | Overview tab |
| Accounting | Accounting → Journal | Overview tab (with the Finance tab) |
| Admin & Reception | Calls & visits | none |

Any department added later opens on its first tool in the standard order, and its projects open on Levels if it
has the Levels tool.

### 7.3 Members

- **Sign once per project.** Signing onto a project stores your signature, as today. Later submissions on that
  project show it with a "Confirm with my signature" button and a "Draw a new signature instead" link. Each
  submission records who confirmed it, when, and whether the stored signature or a fresh drawing was used. If you
  never signed onto the project, or removed your signature, you draw as today. Drawing a new signature on one
  submission does not replace the stored one.
- **Buttons you can't use are not shown:** Verify on your own submission, and "Submit again" on someone else's item.
- **Phase steps:** the stepper always shows all four phases. Steps you can't change, including the current one,
  are shown but cannot be clicked.
- **Levels:** while you drag, the % follows your finger or mouse. When you let go, a bar asks "Save 60%?" with
  Save and Undo. Nothing is saved, and nobody is notified, until you press Save. Touching the track without dragging
  changes nothing. The timeline and progress bars have labels.
- **Photo requests:** grouped by project and level, with a project filter and a thumbnail of the photo you sent.
- **Requests:** "Accept" records who accepted and when. "Mark done" takes an optional note and an optional file,
  which the requesting department can open. The card shows who accepted and who finished.
- **Problems** show urgency as a word ("High") as well as the meter.

### 7.4 Leads

- **Delivered:** only the project department's lead, the coordinator or the CEO can mark a project Delivered, and only
  they can move it back out. Confirming Delivered warns, and lists any checklist items not yet verified. It never
  blocks. Choosing the phase a project is already in does nothing and notifies nobody.
- **One meaning of "verified":** "3 of 4 checklist items verified · 1 waiting for verification · 1 extra verified".
  Parts that are zero are hidden. A department with no checklist items shows "5 verified submissions". The same
  words appear on the card, in the drawer and on the tab.
- **Archived projects** show an "Archived" banner and hide Sign, Submit and the phase stepper (section 8, A6).

### 7.5 Accounting

- **Arabic screens are fully Arabic:** messages from the server, pop-ups and dates (06/10/2026), with icons flipped
  for right-to-left.
- **Journal form:** Debit and Credit headings, a wider account picker, a searchable cost-centre picker with the
  Medical Devices sector first, the balance warning on one line, and From/To labels on the Profit & loss dates.
- **Approve buttons:** "Verify & post" is not shown on your own entries. "Return" stays for leads who edited someone
  else's draft (U15).
- **Finance board:** restyled to the DentFlow look, with the Neon theme removed. Anyone who had picked Neon gets the
  gold look automatically. Arabic chart dates are fixed. The project board is sorted by most recent activity. The
  "jump to project" control shows names, not initials. Phone navigation has labels.
- **The entry banner** reads "Finance board: income, expenses, cash, budgets and project margins".

### 7.6 Coordinator and CEO (Overview and Setup)

- **Overview:** the rings have a legend (label and number), and the phone layout uses an even 2-column grid.
- **Setup → Departments & tools:** one Save for the page, and a warning if you leave with unsaved changes. Every
  department is saved together or not at all; the one with a problem is highlighted.
- **Setup → People:** the generated temporary password stays visible, with a working Copy button, until you close
  the window. This works from any office PC, not only the laptop. There is a new optional Phone field.
- **Setup → Branding:** company name, tagline and logo. The sign-in photo option is gone (decision 11).
- **Setup → Checklist items** (renamed from "Submission tasks"). The "Moat Board" typo is fixed.
- **My account:** a password change asks for the new password twice. After 5 wrong current passwords in 15 minutes
  it waits 15 minutes.

### 7.7 Marketing

- On phones the header is compact and does not stick to the top, so the photo under review is never covered.
- On phones the 5 stat tiles become one summary line.
- "Library size on the server" becomes "Storage used by photos & videos".

### 7.8 Admin & Reception

- **Calls & visits** can be searched (contact, phone, subject, notes, across the full history) and edited by the
  person who logged them, their lead, the coordinator or the CEO. Edited entries show "edited".

### 7.9 Lab / case jobs (new)

When creating a project in a department that receives photo requests (Design, Site, Installation by default), the
form asks for one choice, with nothing pre-selected:

| Choice | What happens |
|---|---|
| **Clinic fit-out** | Exactly as today: the standard photo requests, before/during/after photos per level, and the handover walkthrough video on Delivered |
| **Lab / case job** | No site photo requests: no "as-is space", vests, devices or level photos, and no handover video. The "Approved 3D render or design board" request stays. The project still appears in Marketing's pipeline, marked "Lab / case job" |

The lead, coordinator or CEO can change the choice later in "Edit details". Changing to Clinic fit-out adds the
standard requests. Changing to Lab / case job stops new automatic requests; requests that already exist stay, and
Marketing can remove them as today. Projects created before 1.2 count as clinic fit-outs.

### 7.10 Tester items: where each is covered

| Tester item | Covered in |
|---|---|
| Wrong landing page per department | 7.2 |
| New page opens mid-scroll | 7.1, U3 |
| Notifications: no unread filter; opening marks everything; backlog for new staff | 7.1 |
| Long words widen the page | 7.1, U8 |
| Delete next to Download | 7.1 |
| Overview tiles and sidebar names cut off at 1280 px | 7.1 |
| Signing every submission is tedious | 7.3 |
| Verify / Submit again shown when unusable; phase step "does nothing" | 7.3, U5 |
| Levels hard to use on phones | 7.2, 7.3 |
| Photo requests hard to find; no thumbnail | 7.3 |
| Request card doesn't show who accepted; "Mark done" can't carry a file | 7.3 |
| Urgency only as a meter | 7.3 |
| "Verified" means two things | 7.4, U4 |
| Arabic screens partly English; arrows wrong way | 7.5, U10 |
| Journal form: headings, pickers, warning, P&L labels | 7.5 |
| Finance: Arabic chart dates, sorting, jump control, phone labels | 7.5, U6 |
| Finance entry banner wording ("animated, in Arabic or English") | 7.5 |
| Departments & tools: one save per department | 7.6 |
| Temporary password disappears | 7.6 |
| Password change asked once | 7.6 |
| Marketing phone header covers the photo; 5 tiles on phones | 7.7, U2 |
| "Library size on the server" jargon | 7.7 |
| As-is photos requested on lab cases | 7.9 |
| Dead-end links to other departments' projects | 7.1, A4, A17 |
| Calls can't be searched or edited | 7.8 |
| Team tab has no contact details | 7.1 |
| Sidebar badges mix meanings | 7.1 |
| "Your access was updated" on first sign-in | 7.1 |
| Uneven phone Overview stats; notifications panel touching the edge | 5 (phone layout), 7.6 |
| Misaligned Papers rows; Add device dialog spacing and checkbox | 5 (components) |
| Tiny signature thumbnail | 5 (signature previews) |
| Overview rings without a legend | 7.6 |
| Toasts piling up over the page title | 5 (toasts) |

**Tester items left for later: none.**

## 8. Bug fixes (Appendix A)

All 37 items are fixed, with the root causes and fixes as in Appendix A. The choices and additions are in section 18.

| Group | Items | In plain words |
|---|---|---|
| Server robustness | A1, A8, A9, A10, A11 | Odd cookies, bodies, lists and file names get a polite "bad request" instead of a server error. A strange cookie can never lock a browser out |
| Access and tools | A4, A5, A15, A16, A17, U1 | Marketing only sees pipeline projects. Tool switches are enforced everywhere (Documents, Projects, Photo requests). Unknown departments are refused. The demo and the live system no longer sign each other out |
| Project workflow | A6, A7, A12, A13, A14 (with U12), A18, A19, A20 (with U9), A21, U4, U5, U11 | Archived projects accept no new work. Files can't be moved between projects. Levels, dates, requests, problems, podcast dates and urgency are checked. Junk names are refused. Only approved entries can be cancelled. Counts and phase rules are consistent. The signature warning clears when you start drawing |
| Accounting | A2, A3, U6, U10, U15 | Absurd amounts and impossible dates are refused. Arabic charts, messages and dates are fixed. The CEO's budget right is documented. "Approve" is hidden on your own entries |
| Layout | U2, U3, U7, U8, U13, U14 | The Marketing phone header, the scroll position, the Finance tab in the drawer, long words, the "Moat Board" typo, and no background requests on the password screen |
| Sign-in speed and safety | A23 and its two side findings | Password checks no longer pause the server for everyone. Wrong-password lockout stays exact even with many attempts at once. Sign-in no longer reveals whether an email has an account. Wrong current passwords in My account are limited too |
| Guide | A22, U15 text | The guide's lines on the CEO's activity feed and budgets are corrected |

**Archived projects (A6), exactly.** These are refused with "This project is archived. Ask the coordinator to restore it
first.": signing on, submissions, uploads, verify and return, phase and detail changes, levels (adding, editing,
progress), requests and problems on the project, and Marketing uploads to it. Still allowed: removing your own
submission or signature, viewing and downloading, and the coordinator or CEO restoring it.

## 9. Safety work and cloud preparation included in 1.2

| Item | What it does | On the laptop |
|---|---|---|
| **Checked snapshot tool** (`dbcheck`) | Makes a one-file copy of the database, safely even while DentFlow runs, without changing the original. It then checks it: integrity, rows in every table, and that every uploaded file exists. It can compare two checks line by line | Used at go-live, for the test copy and for rollback |
| **Go-live backup tool** | One double-click: refuses to run while DentFlow is open, takes the snapshot, copies uploads, branding and the current program files, and prints "BACKUP VERIFIED" only if every check passed | Section 13 |
| **Data guard** | DentFlow keeps a small note in its data folder. If that note says data should be there but the database is missing or empty (for example, only part of the folder was copied), DentFlow refuses to start instead of quietly creating an empty system with the default password | On |
| **Clean shutdown** | Closing the window or pressing Ctrl+C saves the database fully before exiting | On |
| **Test copy mode** | A copy started in test mode cannot send email, cannot run or schedule backups, only answers on the laptop itself, and shows "TEST COPY" on every page. The copied settings are blanked as well, so even the old 1.1 code is safe on it | Section 12.5 |
| **Big files in pieces** | Files over 50 MB are sent in pieces of up to 50 MB. A dropped connection resumes instead of starting again. The limits stay at 200 MB per paper and 1 GB per video. The size is checked before anything is sent | On (needed for Cloudflare in Stage 2) |
| **Version check** | The server reports its version. A page left open on an older version shows "New updates · Refresh" | On |
| **File serving** | Correct file types (including fonts), version stamps so browsers only re-download what changed, and unknown file types refused | On |
| **Security headers, report only** | Stage 2's planned policy is sent in a mode that only reports problems, plus the basic safe-page headers. Browsers send any report back to DentFlow, which notes it in the DentFlow window, so the 7 days on the laptop prove the strict policy works on every staff device | On (reports only) |
| **Weekly cloud sign-in expiry** | When Cloudflare's 7-day sign-in runs out, DentFlow shows "Your secure sign-in has expired" and reloads safely. If you are typing, it offers a new tab to sign in again, so your work stays | Never triggers on the laptop |
| **Email links** | Links in emails survive the Cloudflare sign-in step and open the right item | Same links work on the laptop |
| **Real visitor address, secure cookie, own-address check, connection timing, "moved to cloud" guard, "data must already exist" switch, upload size switches** | Switches the cloud server turns on in Stage 2 | Off |
| **Backup "Run now"** | Starts and answers at once, and the Setup screen shows the result when finished. Backup files are named in Cairo time. A failed nightly backup notifies the coordinator | On |
| **Start-up window** | Shows the version and the time zone. The "share this address" line appears only when DentFlow is open to the network | On |
| **Demo copy** | `try-demo` answers only on the laptop itself (it has known demo passwords) | On |

## 10. Your data: what changes

**Added (new, optional fields; older records simply leave them empty):**

| Where | Added | For |
|---|---|---|
| Requests | who accepted, when, and the "done" file | 7.3 |
| Submissions | whether the stored signature was used | 7.3 |
| Projects | Clinic fit-out or Lab / case job | 7.9 |
| People | phone (optional) | 7.1 |
| Calls & visits | edited when and by whom | 7.8 |
| Settings | a note that the one-time clean-up has run | decision 15 |
| Data folder | the data-guard note and the "verified backup" note | section 9 |

**One approved deletion:** read notifications, once, at the first start of 1.2. It runs only if the go-live backup
tool has left its "verified backup" note in the data folder, and it then stores a note in the database that it ran,
so it never runs twice on the same data: not after an update is repeated, not after rollback R1, and not on the cloud,
which receives this same database. (Your test copy is a separate copy of the data; it runs there once too, so you can
see the result before go-live.) Unread notifications are kept. This deletion is permanent: going back to the old
program files (R1) does not bring them back, but restoring the snapshot (R2) does. After R2 the database is the one
from before the clean-up, so if 1.2 is installed again later, the full go-live steps are repeated and the clean-up
runs once on that occasion.

**Never:** no project, accounting, file or people data is deleted or rewritten. No table is rebuilt. No rule is added
that the old 1.1 program could trip over. That is why going back to 1.1 program files works (rehearsed, section 12.6).

## 11. How it is built

**Approach (unchanged from v1): improve in place, in safe steps, with no new tools.** DentFlow keeps its shape: one
Node.js server, plain browser code, no build step, no packages. Two alternatives were rejected in v1 and stay rejected.
A rewrite in a framework would add a build step, dependencies and risk. A CSS-only reskin can't fix the many items that
need code changes.

**Where the work happens.** The builder works in a separate folder (`Desktop\dentflow-1.2`) with demo data only. The
live `dentflow` folder and its `data` folder are not touched until the go-live evening, and the builder never opens
live data. Your real-data test copy is made by you with one double-click (section 12.5).

**Code structure.** After the bug fixes, the large `app.js` and `finance.js` are split into smaller browser modules
(core, shell, projects, requests, accounting, finance, marketing, setup, sign-in…), and `app.css` into tokens,
components and per-area files. Strict rules keep the Finance board and every screen working (section 17.2).

**Order of work.**

| Step | Work | Ends with |
|---|---|---|
| 0 | Safety net: working folder, version history (open question 1), the test suite running on a fresh demo copy, reference screenshots of every screen, and the snapshot tool, test mode, data guard and clean shutdown (everything later is tested with them) | Suite runs on 1.1. Its result is recorded as the starting point, and every failing check is one of the Appendix A items (several QA checks were written to expect the fixed behaviour) |
| 1 | All Appendix A fixes, server and browser, made on the 1.1 files **before** any restructuring (Appendix A line numbers refer to 1.1), plus the A23 side findings, the file-serving fixes and the cookie handling. Each fix gets a test | Suite green, every item closed |
| 2 | Code split into modules (no visual change) | Every role opens every screen, including Finance in Arabic and English, with zero console errors |
| 3 | Visual system: tokens, fonts, icons, components; Finance restyled; Neon removed | Screenshot comparison reviewed |
| 4 | Sign-in page and logo files | Side-by-side match with the prototype; speed check |
| 5 | Usability changes, role by role, each with the server change, data addition and tests it needs | Suite and browser checks green |
| 6 | Cloud preparation switches; big files in pieces | Tests green. Only the big-file pieces may slip to 1.2.1 (3.2) |
| 7 | README, Guide (.docx and .pdf), UPDATE-HOW-TO | Your review |
| 8 | Full re-test: suite, scripted browser pass, rollback rehearsal, speed check on real devices, then your acceptance on the test copy | Section 15, points 1–7 |
| 9 | Go live on the laptop | Section 13 |
| 10 | At least 7 days of normal use | Stage 2 may start |

## 12. Testing

### 12.1 Automated tests (no screen needed)

The QA scripts in `tests/qa` (01–11 plus `verify/`) become the regression suite. They run against a fresh demo copy in
test mode after every step, on Node.js 24 (the laptop's version, and the one the cloud will use). They cover
permissions per role and department, workflows, accounting totals, every server item of Appendix A, and every new rule
in 1.2. The full list is in section 17.21. A run passes only with zero failures and zero server errors logged.

### 12.2 Scripted browser checks (for what tests can't see)

The builder runs a scripted pass in the browser against the demo test copy, and keeps a written checklist that you can
repeat. Each line below is checked on screen:

| Item | What is checked |
|---|---|
| Sign-in page | Matches the prototype side by side (except clock and date). Clock format "09:05:07 PM". Streak every 5 s and pausing while typing, hidden or with reduced motion. Any key shows the form. Email focused on desktop only. No scrolling at 375×667. Your-own-logo variant. Password screen |
| Sign-in switches off | Sign in and out three times and let a session expire: exactly one clock and streak while signed out, none once signed in. Typed email survives a sign-out in another tab. Sign-in still works with the animation file missing |
| A6 | Archived banner; Sign, Submit and stepper hidden |
| A14 | The escalate list leaves out your own department |
| U2 | Marketing project header on a phone |
| U3 | New pages at the top; Back and Forward restore the position |
| U4 | Wording on card, drawer and tab; Delivered warning lists unverified items |
| U5 | Steps you can't change aren't clickable (including the current one) |
| U6 | Arabic 12-week chart reads 22/7 |
| U7 | Drawer tabs wrap above 960 px and scroll with arrows below |
| U8 | A 300-character word in device name, call notes and request title: no sideways page scroll |
| U10 | Arabic toasts, server messages, dates 06/10/2026, icons flipped |
| U11 | The signature warning clears on the first stroke |
| U13 | "Mood Board" |
| U14 | No notification requests while on the password screen (network log) |
| U15 | "Verify & post" hidden on your own entries; "Return" kept |
| 7.1–7.9 | Every usability line, including the Copy button tested **from another office PC** over the network, the Levels Save bar on a phone, the leave-without-saving warning, Neon fallback (with "neon" stored in the browser), the version-mismatch note, and the expired-cloud-sign-in banner (simulated) |
| Whole app | On every screen, for every role: no horizontal scroll, no cut-off tabs, zero console errors, zero security-policy reports, zero missing files |

**Screen sizes:** 1920, 1440, 1280, 1024, 768 and 390 px wide, plus 375×667 (sign-in) and 360×640. Screenshots are
compared with the reference set from step 0.

**Text-only items** (checked in the click-through and the documentation review): A22, U13 wording, U15 README text.

### 12.3 Speed check on real devices

Open the sign-in page on the weakest staff laptop, on one phone, and once over remote desktop if anyone uses it. In the
browser's GPU page, drawing should say "Hardware accelerated", and the streak must not stutter. Only if it does is the
streak switched to a "compositor-only" version that looks the same (section 17.3).

### 12.4 Old and new versions on the same data

The builder proves on demo data that 1.1 still works after 1.2 has upgraded the database: run 1.2 and its tests, stop,
start 1.1 on the same data and run the 1.1 tests, then start 1.2 again and run its tests.

The builder also rehearses both ways back on a demo copy set up like the live folder, following sections 13.2 and 13.4
word for word: run the go-live backup tool, update to 1.2, then do R1 (1.1 starts and the check tool shows ALL SAME), and
then R2 (after restoring the snapshot, 1.1 starts and the check tool shows ALL SAME against the go-live report).

### 12.5 Your test copy (acceptance)

1. Double-click `tools\make-test-copy.bat` in the 1.2 package folder (`Downloads\dentflow-1.2`, the same package you will
   install at go-live). Live DentFlow can keep running. It makes
   `C:\DentFlow-test` with a checked snapshot of your real data, copies of uploads and branding (it shows the size and
   asks first), the current 1.1 program and the new 1.2 program. It blanks the copy's email and backup settings, and it
   creates `start-test-1.2.bat` and `start-test-1.1.bat`.
2. Double-click `start-test-1.2.bat`, then open **http://127.0.0.1:8091** (a different address from live, so the two
   never sign each other out). Every page says "TEST COPY". Nothing you do reaches staff, email or backups.
3. Work through the acceptance checklist the builder gives you: one line per change in sections 6–7, with
   Accounting in Arabic and a phone.
4. Way-back check: close it, double-click `start-test-1.1.bat`, and open http://127.0.0.1:8091 in an InPrivate window.
   Sign in, open 3 projects and the Finance board, then accept a request. Close it, start 1.2 again, and check that the
   request shows who accepted it.

### 12.6 Rollback rehearsal: pass conditions

The rehearsal passes when all of these are true:

- 12.4 passes, including R1 and R2 on the demo copy.
- Step 4 of 12.5 passes on your test copy.
- Each time `start-test-1.2.bat` or `start-test-1.1.bat` starts, it first checks the test data and shows
  **DATA CHECK OK** (integrity and row counts) before DentFlow opens. It never shows anything else during the switches.

## 13. Go-live on the laptop

### 13.1 Before the evening (all must be true)

- [ ] Section 15, points 1–7 are met (tests, browser checks, speed check, rehearsal, your acceptance, documents).
- [ ] Setup → Backup is set up (folder `C:\Users\MK\OneDrive\DentFlow-backups`, 02:00, keep 30) and "Run backup now"
      has shown "database saved" at least once.
- [ ] Setup → People checked: every department that delivers projects has a lead, or you have agreed that you and the
      CEO mark its projects Delivered.
- [ ] The 1.2 package is extracted to `Downloads\dentflow-1.2`. The builder confirms its file check is clean, and its
      checksum (noted in the release notes) is the same as the package you accepted on your test copy. Any later
      change means a new test copy and a new acceptance.
- [ ] Staff were told the day before (Arabic and English) what changes, that DentFlow closes on Thursday 18:00–18:45,
      and that afterwards they just reload (on phones, close DentFlow and open it again). A Thursday leaves Friday and
      Saturday as a buffer.

### 13.2 The evening, step by step (target 45 minutes)

1. **17:50** Take screenshots of the Trial balance totals, the Overview, and the newest 5 Activity entries.
2. Copy the `tools` and `server-setup` folders from `Downloads\dentflow-1.2` into the live DentFlow folder. These are
   helper files; the running DentFlow does not notice them.
3. **18:00** Setup → Backup → "Run backup now". Wait for "database saved". This is an extra copy.
4. **Close DentFlow:** click the black DentFlow window, press Ctrl+C, answer Y, and close it. Check that
   http://localhost:8080 now says it can't be reached.
5. Double-click `tools\backup-before-update.bat` in the live folder. Wait for **BACKUP VERIFIED**. It saves everything to
   `C:\DentFlow-backups\before-1.2-<yyyy-mm-dd-hhmm>\` (the tool fills in the date and time, for example `before-1.2-2026-10-15-1805`). If it shows anything else, stop: double-click `start.bat` (still 1.1) and
   call the builder.
6. **Copy the new files in:** open `Downloads\dentflow-1.2`, press Ctrl+A, then Ctrl+C. Open the live DentFlow folder,
   press Ctrl+V and choose "Replace the files in the destination". The package contains no `data` folder, so your data is
   never touched.
7. **Start DentFlow by double-clicking `start.bat` in File Explorer**, not from a terminal or another program, so it keeps
   running when other windows close. The window must show "DentFlow 1.2.0 is running", "Time zone: Africa/Cairo", and
   "One-time clean-up: N read notifications removed (unread kept)", with no error text.
8. Double-click `tools\check-after-update.bat`. It must show **RESULT: OK** and end with **ALL SAME**. Notifications,
   settings, sessions, sign-ins, activity and "Seen by" records (item_views, acceptance round 1) and the reference lists 1.6 fills at its first start (inst_categories, stage_templates, stage_template_items) are allowed to differ. If it shows anything else, close DentFlow, don't let
   staff in, and call the builder; together you choose R1 or R2 (13.4). Nothing has been entered since the backup, so R2
   loses no work tonight.
9. Sign in on the new page. Compare the Trial balance, Overview and Activity with your screenshots. Open one project and one
   paper, and the Finance board in Arabic and English.
10. On your phone, close DentFlow, open it again, sign in, and open a project.
11. Post "DentFlow is back" to staff.

### 13.3 The next days

The builder checks the DentFlow window for errors and security-policy reports the next morning, and again before Stage 2.
Small problems are fixed and the update repeated (the clean-up never runs twice). Staff questions are noted. Stage 2 may
start after at least 7 days with no open blocker and no unexplained security-policy report.

### 13.4 Rollback

**When:** someone can't sign in and it can't be fixed within an hour; numbers or records look missing or wrong; or a department
can't do its daily work and there is no fix by the next morning. You decide; the builder advises.

**R1, the usual way back (keeps all work since go-live, about 10 minutes):**
1. Close DentFlow (Ctrl+C, Y, close the window).
2. Copy everything inside `C:\DentFlow-backups\before-1.2-<yyyy-mm-dd-hhmm>\code-1.1` over the DentFlow folder and choose "Replace".
   The new 1.2-only files stay behind unused.
3. Double-click `start.bat` in File Explorer. Staff reload.
4. Double-click `tools\check-after-update.bat`. It must show **RESULT: OK** (the database is healthy and every file is
   there). Differences from the go-live report are normal here, because staff have worked since go-live.
The data stays as it is: 1.1 works with the upgraded database (rehearsed in 12.4 and 12.5). The new screens are gone, and the
cleared read notifications stay cleared. While on 1.1, everyone signs every submission again, and lab / case jobs are treated
like clinic fit-outs (new photo requests may appear on them). Both come back when 1.2 is installed again.

**R2, the last resort (only if the database itself is damaged; loses everything entered since go-live):**
1. Close DentFlow.
2. Move `data\dentflow.db`, `data\dentflow.db-wal` and `data\dentflow.db-shm` into a new folder `data-set-aside` (keep it).
3. Copy `dentflow.db` from the backup folder into `data`.
4. Do R1 steps 2 and 3.
5. Double-click `tools\check-after-update.bat`. It must show **RESULT: OK** and end with **ALL SAME**: the data is now
   exactly the go-live snapshot.
Files uploaded since go-live stay on disk but are no longer linked. Keep the backup folder for at least 30 days.

**Never** copy only `dentflow.db` while DentFlow runs, or without its `-wal` file. Today most of your recent work lives in the
`-wal` file. The backup tool handles this for you.

## 14. Documentation delivered with 1.2

| Document | Changes |
|---|---|
| `README.md` | New sign-in page. Branding without the photo (line 49). Opening page per department. Notifications. Sign once per project. The Delivered rule. Lab / case jobs. Archived banner. Requests (who accepted, done note and file). Levels Save bar. Team contact. Calls search and edit. Budgets include the CEO (line 97). Neon removed (line 99). Videos and papers in pieces (lines 116, 199). Email section for **Zoho** (port 587, STARTTLS) instead of cPanel (line 120). Lockout and the My-account limit (line 124). Activity feed wording (A22, line 140). Fonts are built in, so no internet is needed (lines 142–144). Backups: never copy `dentflow.db` alone; use Setup → Backup or the tools (lines 146–153). "Checklist items" naming. Test copy and tools. New settings for the IT person (section "For your IT person") |
| `DentFlow Guide.docx` and `.pdf` | Updated section by section to match README, with new screenshots; the PDF is exported from the .docx |
| `UPDATE-HOW-TO.txt` | Run the backup tool before copying. No Ctrl+F5 needed. On phones, close DentFlow and open it again. Never copy `dentflow.db` alone |
| Release notes | What changed, the intentionally changed test expectations (17.21), and the version and checksum of the package |

## 15. Acceptance criteria

1. The automated suite passes on a fresh demo copy on Node.js 24: zero failures, zero server errors.
2. The scripted browser pass passes for every role, every screen and every size in 12.2.
3. Every Appendix A item is closed by its test or check (12.2 and 17.21).
4. The sign-in page matches the prototype side by side, switches off fully after sign-in, works without its animation file,
   and passes the speed check on real devices (12.3).
5. The rollback rehearsal passes (12.6).
6. You have signed off the acceptance checklist on your test copy.
7. The file check is clean: exact file names, no Google Fonts, no inline scripts or event handlers, matching versions.
   README, Guide and UPDATE-HOW-TO are updated.
8. Go-live shows BACKUP VERIFIED, ALL SAME, and figures that match your screenshots.
9. After at least 7 days of use there is no open blocker. Stage 2 may then start.

## 16. Open questions for you

1. **Version history.** Installing Git (free, from git-scm.com) on the laptop lets every change be tracked and undone line by
   line. Without it, the builder keeps a dated copy of the working folder after every step. *Recommended: Git. If there is no
   answer before work starts, dated copies are used.*
2. **Sign-in streak at rest.** Reception screens may sit on the sign-in page all day. Should the streak rest after 2 minutes with
   nobody touching the computer, and start again at the next mouse move or key press? Nothing else changes. *Recommended: yes.
   Without an answer, it stays exactly as locked.*
3. **OneDrive backup folder and the lawyer.** Before go-live, Setup → Backup points at your OneDrive folder (13.1). OneDrive
   copies those backups, unencrypted, to Microsoft's servers, normally outside Egypt. Should the PDPL question to your lawyer
   (3.3) also cover this OneDrive copy? *Recommended: yes. Until the lawyer answers, the folder is used as you planned, because
   a working backup before go-live matters more. If the lawyer says no, Setup → Backup moves to a folder outside OneDrive
   (for example an external drive).*

---

## 17. Implementation notes (for the builder)

Line numbers refer to v1.1 (live today).

### 17.1 Files

- Work in `C:\Users\MK\Desktop\dentflow-1.2` (program files only). Demo data lives in its `data-demo`. The builder's test
  servers use 127.0.0.1:8099 (other free ports for rehearsals); the owner's test copy uses 127.0.0.1:8091. Never touch
  port 8080 or the live `data\`. Never start the live server from a shell (launch `start.bat` through Explorer).
- New or changed files. All public file names are lower-case kebab-case, and every reference uses the exact same case:
  - `public/index.html`: no inline `<script>` or `<style>`. It loads `/css/*.css`, the classic `/js/boot-guard.js`, then
    `<script type="module" src="/js/main.js">`. It also has `<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">`,
    theme-color `#141312`, `favicon.svg`, `apple-touch-icon` `icon-512.png`, and the boot image `/mk-monogram.svg`.
  - `public/css/`: `tokens.css` (tokens and `@font-face`), `components.css`, `shell.css`, `projects.css`, `accounting.css`,
    `finance.css` (restyled), `marketing.css`, `setup.css`, `signin.css`.
  - `public/js/`: `boot-guard.js` (classic), `main.js`, `core.js`, `shell.js`, `notifications.js`, `overview.js`,
    `dept.js`, `projects.js`, `requests.js`, `accounting.js`, `finance.js`, `marketing.js`, `setup.js`, `upload.js`,
    `access.js`, `signin.js`.
  - `public/fonts/`: `ibm-plex-sans-var-latin-v1.woff2`, `ibm-plex-sans-arabic-400-v1.woff2`,
    `ibm-plex-sans-arabic-600-v1.woff2`, `ofl.txt`. Fonts come from the official IBM Plex release (OFL). If that release has
    no variable IBM Plex Sans file, use static `ibm-plex-sans-400-latin-v1.woff2`, `-500-` and `-600-` instead (500 is used
    only by `signin.css`), each with its own `@font-face` (17.5).
  - `public/icons.svg` (the Lucide subset, with its licence note), `public/mk-roots-logo.svg`, `public/mk-monogram.svg`
    (from `docs/design/logo/`), `favicon.svg`, `icon-192.png`, `icon-512.png`, `manifest.webmanifest`.
  - `for-each-computer/dentflow.ico`.
  - `server.js`. `reset-password.js` is unchanged (synchronous, same hash format).
  - `server-setup/dbcheck.js` and `server-setup/check-assets.js`, shared with Stage 2.
  - `tools/backup-before-update.bat`, `tools/check-after-update.bat`, `tools/make-test-copy.bat`.
  - `try-demo.bat` (adds `set "HOST=127.0.0.1"`), `README.md`, `UPDATE-HOW-TO.txt`, the Guide, and `tests/qa/*`.
- `public/app.js`, `finance.js`, `app.css`, `finance.css`, `logo.png` and `login.jpg` are not in the 1.2 package. On the laptop the copy-merge
  update leaves the 1.1 versions on disk, unreferenced, which keeps rollback R1 complete.
- The release zip excludes `data`, `data-demo` and `tests`.

### 17.2 Module split rules

1. `finance.js` is converted in the same step as `app.js`. No classic script depends on a module, and no module depends on a
   classic script. Today `finance.js` uses `app.js` globals at load (`AR_SAVED = {...AR}` at :36, `ACT[...]`/`FORM[...]` at
   :96-99, :226, :229, and `S`, `api`, `esc`, `$`, `$$`, `reload`, `after`, `toast`, `modal`, `isOversight`), and `app.js`
   polls `typeof viewFinance` / `finApplyAccLang` (:142, :144). Both directions become imports and registries.
2. `index.html` loads one module entry, `/js/main.js`. `main.js` imports `core.js` first, then each area module, then calls
   `boot()`. `core.js` never imports an area module. Areas register into registries exported by core
   (`VIEWS.finance = viewFinance`, `Object.assign(ACT, {...})`, `Object.assign(FORM, {...})`), and the polling is removed.
3. Import specifiers are relative, lower-case, end in `.js`, and never carry `?v=` (code is served `no-cache` with an ETag, 17.4).
   `?v=` would create duplicate module instances with two `S` objects.
4. No module reassigns an imported binding. Shared mutable state lives on `S` (`lastUnread` → `S.lastUnread`, written at :809,
   :822-823, :958, :1073).
5. Module files use `.js` (served as `text/javascript`).
6. `/js/boot-guard.js` (classic, external, so CSP-safe) starts an 8 s timer. If `window.DF_BOOTED` is not set by then, it replaces
   the boot logo with "DentFlow could not start. Press Ctrl+F5; if this keeps happening, tell the coordinator." `boot()` sets
   `DF_BOOTED`.
7. No inline event handlers. The one at :930 (`onchange="this.form.requestSubmit()"`) becomes a delegated `change` listener on
   `form[data-form="my-prefs"] input[name="email_notify"]`. New markup adds no `style=""` attributes; existing ones stay for
   now (allowed by `style-src-attr` in Stage 2).
8. `core.js` exports `APP_VERSION = '1.2.0'`, and `server.js` has the same constant (checked by `check-assets.js`).

Checkpoint: every role opens every screen, including Finance in Arabic and English, with zero console errors.

### 17.3 Sign-in integration (prototype → app)

- Rebuild as `signinView()` / `passwordView()` in core/shell. The root is `<div class="signin-page" data-view="login|password">`
  wrapping the sheet, the stage and the footer, with `position:relative; min-height:100svh`.
- **CSS** goes in `/css/signin.css`. The prototype's `:root` token block (lines 21-58) and its media-query `:root` overrides
  (`--m`, `--W`, `--mk`, `--reveal-at`) move onto `.signin-page`, renamed `--si-*`. This is required: a custom property that uses
  `var()` resolves where it is declared, so writing `--fh` on the wrapper does nothing while `--d`/`--mh`/`--u` live on `:root`.
  No rule targets a bare `h1`, `form`, `label`, `.field`, `.input`, `.primary`, `.error` or `.mark`; all are prefixed `si-`.
  Nothing is written to `<html>`: `--fh`, `--sw` and `is-ready` go on the page element.
- **SVG ids** are prefixed `si-` (`si-wm-gold`, `si-flash-glow`, `si-dental-chair`…). The logo files are only ever used through
  `<img>`; they share ids `mk-m1`…`mk-ku`. An uploaded branding logo is only ever `<img src="/api/branding/logo?v=…">`.
- **Forms:** keep `data-form="login"` / `data-form="set-password"` and an error element with class `form-error`
  (`role="alert"`). Sign-in goes only through `FORM.login` and the shared delegated submit handler (:1027-1030), which disables
  the button. `FORM.login` throws "Enter your email and password." for empty fields. The shared handler adds "Signing in…",
  `aria-busy` and `aria-invalid`. `signin.js` has **no** submit handler: a second one would double-POST and double-count lockout
  failures.
- **`signin.js`** is decorative only, and loaded with a guarded dynamic import:
  `import('./signin.js').then((m) => m.mount(page, opts)).catch(() => {})`. Sign-in must work with the file deleted (tested).
  - `mount(page, {skipIntro})`: calls `unmount()` first, returns if `!page.isConnected`, and assigns `stop` **before** any setup,
    so a throw half-way can still be torn down. One `AbortController` signal goes on every window/document listener. The ids of
    the clock timeout, start timeout, interval and rAF are kept. `ResizeObserver` is created only if present. Focus goes to the
    first input only when `(hover: hover) and (pointer: fine)` matches. The Show/Hide listener sits on an element inside the page.
    The streak and parallax start only if the `.si-wall` exists (no wall when a logo is uploaded). Parallax runs only for a fine
    pointer, no reduced motion, and 2 layers.
  - `unmount()`: aborts, clears every timer, cancels rAF, disconnects the observer, and sets `live = 0`. The module exposes
    `window.DFSignin = { live }` for the lifecycle test.
- **`render()`:**
  - If `!S.me` and `#app .signin-page[data-view="login"]` exists, return. This covers the double render on boot (:52 then
    :1073-1074), on logout (:837 and hashchange :163), and a late 401, and it keeps typed text.
  - Otherwise close the drawer and modal, render, and mount.
  - On any signed-in render, `unmount()` first.
  - For `must_change_password`: the same guard with `data-view="password"`, then mount with `{skipIntro:true}`.
  - Remove `$('#app input')?.focus()` (:119).
- **Clock:** builds `hh:mm:ss AM/PM` by hand with `padStart(2,'0')` (hour `((h+11)%12)+1`), not `toLocaleTimeString`, so every
  browser shows the same text. It has tabular figures, one `setTimeout` chain aligned to the next second, an immediate re-tick on
  `visibilitychange`, a date roll at midnight, and the date as `en-GB` weekday, day, month, year.
- **Streak:**
  - Restart with the Web Animations API, with no forced layout: `band.animate([{transform:'translateX(-200px)'},{transform:'translateX(190px)'}], {duration:1900, easing:'cubic-bezier(.45,.05,.25,1)'})`.
  - First run at 3.2 s, then every 5 s.
  - Skip while `document.hidden` or within 3 s of `input`.
  - Clear the interval when hidden and restart it when visible.
  - A `reduce` media `change` listener re-mounts.
  - Delete the dead idle-band code (`.k-idle`, `#wk-band-idle`, the "every 22 s" comment) and the CSS `@keyframes katchow`.
- **GPU:** `.si-wall-layer { will-change: transform }` from the start (`auto` under reduced motion). The glow filter becomes
  `x="-5%" y="-5%" width="110%" height="110%"`, which is about 38% less blur per frame with no visible change.
- **CSP-ready:**
  - The reveal order uses classes `.r0`…`.r5` (`--i:0…5`, the six reveal items at prototype lines 716-737), not `style="--i:N"`.
  - The error icon moves into `icons.svg`, so there is no `data:` URL.
  - JS writes only through CSSOM (`style.setProperty`, `style.transform`).
- **Fallback, only if 12.3 shows jank:** the compositor-only streak. Each `.flash` group goes into its own small SVG that is
  rasterised once, and a masked window and an inverse transform slide over it with the same easing. Adopt it only after a pixel
  diff against the current page. Never fake the glow with stacked strokes or lower the resolution.
- **Idle rest:** only if open question 2 is answered yes. After 120 s without pointer or key activity the interval stops, and it
  restarts on the next `pointermove` or `keydown`.

### 17.4 Static serving and headers (`serveStatic`, :1699-1709)

- Decode inside try/catch, with `400 Bad request` on failure (A11). An extension-less path maps to `/index.html` (the SPA).
- `ext = path.extname(full).toLowerCase()`. The MIME map: `.html .css .js .mjs .json .webmanifest .svg .png .jpg .jpeg .webp
  .avif .ico .woff2 .woff .txt`, with `.ico` listed once. An unknown extension returns 404. `check-assets.js` asserts that every
  file in `public/` has a MIME entry.
- `fs.statSync`, and 404 if the path is not a file. Weak ETag `W/"<size hex>-<mtimeMs hex>"` and `Last-Modified`.
  `If-None-Match` equal gives 304. `Content-Length`. `HEAD` gets headers only.
- Cache: `/fonts/*` gets `public, max-age=31536000, immutable` (a changed font gets a new `-vN` name). **Everything else**,
  including images, SVG and the manifest, gets `no-cache` (a 304 when unchanged), so the logo swap shows at once. No `?v=`
  anywhere.
- Every static response carries `X-Content-Type-Options: nosniff`.
- HTML responses only (`.html`, including the index fallback) also carry `X-Frame-Options: DENY`,
  `Referrer-Policy: same-origin` and
  `Content-Security-Policy-Report-Only: default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report`.
  The CSP never goes on file or media routes (Chrome's PDF viewer). Enforcement, COOP and HSTS belong to Stage 2.
- `POST /api/csp-report` (public, and exempt from the Origin and Fetch Metadata checks, because the browser sends these reports
  itself, not the page's code): body at most
  8 KB (413 above), never 500. It prints one line `CSP report: <directive> <blocked-uri> <document path>` in the window, at most
  one line per directive per minute, plus a running total. It stores nothing. The 7-day laptop run (13.3) uses these lines as
  evidence that Stage 2 can switch to enforcement.
- The branding route (:387-393) is unchanged.

### 17.5 Fonts, icons, logos and PWA

- `@font-face`:
  - `IBM Plex Sans` → the variable Latin file, `font-weight: 100 700`, Latin `unicode-range` (or the static 400/500/600
    fallback of 17.1).
  - `IBM Plex Sans Arabic` → static 400 and 600, Arabic `unicode-range` (fetched only when Arabic is shown).
  - `font-display: swap`, and `<link rel="preload" … as="font" type="font/woff2" crossorigin>` for the Latin file only.
- Delete every Google Fonts link and preconnect. Acceptance: `Manrope`, `Tajawal`, `Playfair`, `Cormorant`, `fonts.googleapis`
  and `fonts.gstatic` appear nowhere in `public/`, and the `--serif`/`--sans` references all point at Plex.
- Icons: `<svg class="i"><use href="/icons.svg#i-name"/></svg>`. Directional icons carry class `dir` and get `scaleX(-1)` under
  `[dir="rtl"]`. This supersedes U10 fix 1 and the U2 "←" text.
- PNG icons are rendered once from `mk-monogram.svg` with Edge headless (`--screenshot`) at 192 and 512, and at 16, 32, 48 and
  256 for the `.ico`. A small Node script packs the PNGs into `dentflow.ico` (ICO entries may hold PNG data). The generated files
  are committed.
- The manifest has `theme_color` and `background_color` `#141312`. Root-absolute paths everywhere.

### 17.6 Passwords, lockout and the side findings of A23

- The hash format and parameters do not change: `salt:hex(scrypt(pw, salt, 64))` with Node defaults. Async helpers use
  `util.promisify(crypto.scrypt)`. Sync versions stay for start-up seeding (:269, :279) and `reset-password.js`. Test: a hash
  made by 1.2 verifies with 1.1's `verifyPassword` and with `reset-password.js`, and the reverse.
- Every caller awaits: login (:421); `POST /api/me/password` (:466, :468; the handler becomes `async`); `POST /api/users` (:881);
  `send-login` (:898); `PATCH /api/users/:id` (:918; `async`). Hashing happens **before** `tx()`, and nothing awaits inside `tx()`
  (:139).
- Lockout stays exact under concurrency:
  - A per-email in-flight counter in memory is incremented before the await and decremented in `finally`.
  - `429` when `stored failures + in-flight >= 8`.
  - After inserting a `failed` row, recount synchronously and alert only when the count `=== 8` (exactly once).
- Unknown or inactive email: verify against a fixed dummy hash made at start-up, so timing doesn't reveal accounts.
- `POST /api/me/password`, when not a first-time change:
  - At most 5 wrong current passwords per user per 15 minutes, counted from `logins` rows with `event='pw_change_failed'` plus an
    in-flight counter, giving 429 "Too many wrong passwords. Wait 15 minutes."
  - A wrong current password gives 400 and a `pw_change_failed` row. Login activity labels it "wrong current password (My account)".
  - On a successful first-time change: `UPDATE notifications SET read=1 WHERE user_id=?`.
- Tests:
  - 20 parallel wrong logins for one email give at most 8 `failed` rows, the rest 429, and exactly one alert.
  - A wrong current password gives 400 (this catches a missing await).
  - Unknown versus known-but-wrong email timing is similar (no shortcut).

### 17.7 Session cookie (U1, A1)

- `const COOKIE = process.env.SESSION_COOKIE || (process.env.COOKIE_SECURE === '1' ? '__Host-dfsession' : (DEMO ? 'dfsession_demo' : 'dfsession'))`.
  Live stays `dfsession` on every port, so **nobody is signed out by the update**. Demo users sign in once. The test copy uses
  `dfsession_test`. Stage 2's `COOKIE_SECURE=1` gives `__Host-dfsession` (everyone signs in once at the move anyway).
- `cookies(req)` reads **only** `COOKIE`, and decodes it inside try/catch, keeping the raw value on failure. Other cookies
  (another app's, Cloudflare's) are ignored. Set and clear (:360, :438) use the same name.
- `Secure` is added when `COOKIE_SECURE=1`, or when `TRUST_PROXY` is set and `x-forwarded-proto` is `https`.
- QA `lib.mjs`:
  - `const COOKIE = process.env.SESSION_COOKIE || 'dfsession'` for the header (:11), and a regex built from it (:28).
  - `BASE = process.env.QA_BASE || 'http://127.0.0.1:8099'`.
  - An extra test starts `--demo` without an override, checks that it sets `dfsession_demo` and ignores a `dfsession` cookie.

### 17.8 Data additions and rollback compatibility

These are idempotent `addCol` calls at start-up, next to :196-201:

| Table.column | Definition |
|---|---|
| `requests.accepted_by` | `INTEGER REFERENCES users(id)` |
| `requests.accepted_at` | `TEXT` |
| `requests.done_file_id` | `INTEGER REFERENCES files(id) ON DELETE SET NULL` |
| `submissions.signature_source` | `TEXT` (`'stored'`; NULL = drawn) |
| `projects.job_type` | `TEXT` (`'lab'`; NULL or `'clinic'` = clinic fit-out) |
| `users.phone` | `TEXT` |
| `logs.edited_at` | `TEXT` |
| `logs.edited_by` | `INTEGER REFERENCES users(id)` |

Rules:
- Every new column is nullable. There are no new UNIQUE, CHECK or NOT NULL-without-default constraints, no table is rebuilt or
  renamed, and no new `files.kind`.
- Backfills are `UPDATE … WHERE new_col IS NULL` and run on **every** start, never behind a once-only flag, so rows written by 1.1
  during a rollback window are filled after re-upgrade. Concretely:
  - `UPDATE requests SET accepted_by=resolved_by, accepted_at=resolved_at WHERE status='accepted' AND accepted_by IS NULL AND resolved_by IS NOT NULL`;
  - for `done`/`declined` rows, from `activity` rows with `action='request_accepted' AND entity_type='request' AND entity_id=requests.id`
    (latest), when present.
- The one deliberate once-only step is the notification clean-up (17.9), guarded by a settings flag.
- Rehearsal: 12.4 and 12.5.

### 17.9 Notifications

- `GET /api/notifications?unread=1` gives unread only (latest 60) plus the count. Each row gets `can_open`: false when `link`
  matches `#/project/<id>` (or `#/mkt/<id>`) and the viewer can't open it.
- `POST /api/notifications/read`: `{ids:[…]}` must be an array, otherwise 400 "ids must be a list." (A9); or `{all:true}`.
- Client:
  - Opening the panel no longer posts `{all:true}` (:809).
  - Clicking an item posts `{ids:[id]}`, then navigates if `can_open`, otherwise shows the toast.
  - The panel opens on Unread when there are unread items.
  - Polling (:818-826) skips while `must_change_password` is set (U14).
- **One-time clean-up**, at start-up after migrations: if `settings.cleanup_read_notifications_v12` is absent **and**
  `DATA_DIR/verified-backup-before-1.2.txt` exists:
  - `DELETE FROM notifications WHERE read=1`;
  - store the flag value as `<timestamp> · <n> removed`;
  - write an activity row (`settings_changed`, detail "one-time clean-up: n read notifications removed");
  - print the line in the window.
  - Otherwise print "One-time clean-up waiting for the go-live backup".
  - The demo tests create the note file to exercise it.

### 17.10 Sign once per project

- `POST /api/projects/:id/submissions` accepts `{use_project_signature:true}` instead of `signature`:
  - It loads `project_members.signature` for (project, user). If there is none, it returns 400 "Sign onto this project first, or
    draw your signature."
  - It copies the stored value **without** re-running `validSig`, so older and demo SVG signatures work.
  - It sets `signature_source='stored'`, and the activity detail adds "(confirmed with stored signature)".
- A drawn signature is validated as today, leaves `signature_source` NULL, and never replaces the stored one. "Remove my signature"
  deletes the row (:613), so the next submission asks for a drawing.
- UI: the stored signature is shown at a readable size, with a primary "Confirm with my signature" button and a "Draw a new
  signature instead" link. Submission details show "Confirmed with stored signature · <name>, <date time>".

### 17.11 Requests

- Accept writes `accepted_by`/`accepted_at`. Per A13, `resolved_by`/`resolved_at` are written only for `done` and `declined`
  (NULL otherwise). The client never reads `resolved_by`. The status transitions follow A13's `NEXT` table, and 409 otherwise.
- Done:
  - The optional note goes in `response` (labelled by status).
  - The optional file is uploaded as kind `submission` (no new kind) and linked through `done_file_id`. Only the request's handler
    may link it, and only a file they uploaded that is not yet attached elsewhere.
  - `fileAccess()` also allows a file that is the `done_file_id` of a request whose `from_department_id` or `to_department_id` is
    the viewer's.
  - The A7 check (:626) also excludes files referenced by any `requests.done_file_id`.
- `GET` request lists return `project_visible` (whether the viewer can open the linked project), so the client renders plain text
  otherwise.

### 17.12 Phase and Delivered (U5, decision 13)

In the phase block of `PATCH /api/projects/:id` (:580-586):
- `b.phase === p.phase` → no update, no activity, no notifications.
- If `b.phase === 'delivered' || p.phase === 'delivered'` and the user is not admin, CEO, or a lead of `p.department_id`, then 403
  "Only the lead, coordinator or CEO can change a Delivered project."
- Notifications and `mktOnPhase` run only on a real change.

Client: every step is rendered; steps the user can't change get `aria-disabled="true"`, no pointer, and no action (including the
current step). `ACT['set-phase']` (:855) lists templates without a verified latest submission in the Delivered confirm, and keeps
the Marketing note.

Tests:
- member → Delivered: 403;
- lead → Delivered: 200, with exactly one "Handover walkthrough video" shot;
- the same again: no new shot, no notifications;
- member Delivered → Review: 403;
- `06-marketing.mjs:47` uses the design lead.

### 17.13 Archived projects (A6, extended)

`liveProject(id)` (409 when archived) is used in:
- `POST /sign` (:603), `POST /submissions` (:620), `/api/upload` when a project is given (:721, :725);
- verify and return (inside :641/:651, **not** in `submissionCtx`, so `DELETE /api/submissions` still works);
- `POST /api/escalations` (:813) and `POST /api/requests` (:786) when `project_id` is set;
- `POST /api/projects/:id/levels` (:668) and `PATCH /api/levels/:id` for **all** fields (:679);
- the phase and details blocks of `PATCH /api/projects` (so `{archived:0}` still restores);
- `/api/mkt/upload` for shots of an archived project, and the chunked-upload `complete` step (re-checked).

`GET` and `DELETE /sign` stay on `project()`. The client shows the "Archived" banner and hides Sign, Submit and the stepper when
`p.archived`.

### 17.14 Lab / case job

- `POST /api/projects` accepts `job_type` (`'clinic'|'lab'`). It is required when the target department is in the Marketing feed
  (has `shots` and is not Marketing), and ignored otherwise.
- `PATCH` details accepts it (lead, coordinator or CEO). `mktOnProjectCreated` (:1390):
  - for `lab`, only the plan rows with stage `design` are added (the 3D render);
  - for `clinic`, as today.
- `mktOnLevelAdded`, `mktOnProgress` and the Delivered walkthrough in `mktOnPhase` return early for `lab`. The "moved to" note to
  Marketing stays.
- Switching `lab` → `clinic` runs the standard plan (`addShot` deduplicates by title). Switching `clinic` → `lab` deletes nothing.
- The pipeline card shows "Lab / case job".

### 17.15 Levels Save bar

The `input` event updates the % label only. On `change` / `pointerup`, if the value differs from the saved value, a bar shows
"Save N%?" with Save and Undo. Only Save sends `PATCH /api/levels/:id` (one PATCH, so one set of notifications). A tap without
movement (`pointerdown`/`pointerup` within 4 px and without `input`) restores the saved value. The bar is announced to screen
readers. Server-side progress validation follows A12.

### 17.16 Other usability mechanics

- **Departments batch:**
  - `PATCH /api/departments` with `[{id, name?, modules?, …}]` validates every entry first, then applies all of them in one `tx()`.
  - On error nothing is saved, and the reply names the department.
  - The client keeps a dirty flag and adds a `beforeunload` listener plus an in-app route guard while dirty.
  - `PATCH /api/departments/:id` stays for compatibility.
- **Copy button:**
  - `navigator.clipboard.writeText` when `window.isSecureContext` is true;
  - else select the text in a read-only field and `document.execCommand('copy')`;
  - else leave it selected and show "Select and copy the password".
- **Calls & visits:**
  - `GET /api/logs?department=<id>&q=<text>` searches with `LIKE`, with `%`, `_` and `\` escaped and `ESCAPE '\'`, over contact,
    phone, subject and notes, up to 300 rows, behind the same department and module checks as the workspace (:515).
  - `PATCH /api/logs/:id` (author, their lead, admin or CEO; fields `kind`, `contact`, `phone`, `subject`, `notes` through `str()`)
    sets `edited_at`/`edited_by`, with activity `log_edited`.
- **Team:** the workspace team rows include `email` and `phone`. `PATCH /api/users/:id` and `PATCH /api/me` accept `phone`
  (`str(v, 40)`).
- **Badges:** the oversight rail (:187) shows only `open_issues`, in red with a title "open problems". The project count is removed.
- **Access toast:** `S.meSig` is reset after `FORM.login` and after `set-password`, so the next `/api/me` is the new baseline.
  `meSig` keeps role, department, tools and Overview access only.
- **Scroll (U3):**
  - `moved` = the base route changed, then `scrollTo(0,0)`;
  - a `popstate` flag plus a map of `scrollY` per hash restores the position on Back and Forward.
- **Version check:** `/api/me` returns `version`. If `syncMe` sees a version different from `APP_VERSION`, it shows `refreshNote(true)`.

### 17.17 Accounting specifics

- Server messages in `server.js:1194-1307` use the bilingual pattern of :1210. The client shows the part for the current language.
- Client toasts at :920, :923, :926 and :992-995 use `L(ar, en)`.
- `accDate(iso)` gives `DD/MM/YYYY` with Western digits, wrapped in `<bdi dir="ltr">`, and is used at :614 and :917 and in the
  journal and ledger lists.
- Bidi marks are stripped in `finBucketLabel` (U6).
- Neon:
  - `finTheme()` always returns `'gold'` and calls `localStorage.removeItem('df_fin_theme')` inside try/catch;
  - the switch and the neon rules are deleted;
  - test: with `df_fin_theme='neon'` stored, the charts use the gold colours.
- `MAX_AMOUNT = 1e12` (A2). `entryDate` checks real calendar dates (A3). Void only when posted (A21).

### 17.18 Uploads: limits and pieces

- Limits (NaN-safe):
  - `const envMB = (k, d, min) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? Math.max(min, n) : d; }`;
  - `MAX_UPLOAD_MB = envMB('MAX_UPLOAD_MB', 200, 10)`, `MAX_MEDIA_MB = envMB('MAX_MEDIA_MB', 1024, 50)`;
  - the 413 text uses the configured value (:730);
  - `/api/upload` gets the same `Content-Length` pre-check as :1516;
  - `/api/me` returns `upload_limit_mb` next to `media_limit_mb`;
  - `api.upload` checks `file.size` before sending, for papers, documents and submissions.
- Pieces (files over 50 MiB; smaller ones keep the single request):
  - `POST /api/uploads` `{target:'file'|'media', name, size, params}` runs the **same** permission and size checks as the direct
    route (shared function), allows at most 3 open uploads per user, and returns `{id, piece_size: 52428800}`.
  - `PUT /api/uploads/:id?offset=N` takes a raw body of at most 50 MiB. It is accepted only from the owner and only when `offset`
    equals the current partial size, so a retried piece is safe. It appends to `DATA_DIR/upload-partials/<id>`, **outside**
    `uploads/`, so backups never copy partial files.
  - `GET /api/uploads/:id` returns `{received}` for resume. `DELETE` cancels.
  - `POST /api/uploads/:id/complete`:
    - checks size;
    - re-checks permissions and the archived state;
    - renames the file into `uploads/` (same disk);
    - runs the shared "finish" code of the direct route (DB row, thumbnails, activity, notifications);
    - answers within seconds.
    Stage 2 adds a background ClamAV "scanning" state here.
  - Partials older than 24 h are deleted hourly.
- Client: a `file.slice` loop, with each piece retried up to 3 times with back-off. On a network drop it shows "Paused, resuming…"
  and resumes from `GET` `received`. One progress bar covers the whole file.

### 17.19 Cloud switches (environment; none are set on the laptop)

| Variable | Effect |
|---|---|
| `TRUST_PROXY` | `''` (default): socket address. `'1'`: the **last** `X-Forwarded-For` entry. `'cloudflare'`: `CF-Connecting-IP` only, ignoring `X-Forwarded-For` |
| `COOKIE_SECURE=1` | `Secure` cookie, named `__Host-dfsession` (17.7) |
| `PUBLIC_ORIGIN` | Comma-separated allowed origins for writes. If set, `Origin` must be in the list. If unset, today's Host comparison (:1716-1719). `X-Forwarded-Host` is used only in `TRUST_PROXY='1'` mode, never in `'cloudflare'` mode. Stage 2 sets `TRUST_PROXY=cloudflare` and `PUBLIC_ORIGIN` to DentFlow's new address (Stage 2–3 spec) |
| `REQUIRE_EXISTING_DB=1` | Refuse to start if `dentflow.db` is missing or has no users table (also set by the test-copy start files) |
| `MAX_UPLOAD_MB`, `MAX_MEDIA_MB` | 17.18 |
| `DENTFLOW_TEST=1` | 17.20 |
| `SESSION_COOKIE` | 17.7 |

The rest is always on and harmless on the laptop:
- **Fetch Metadata:** for every write (not GET/HEAD) except `/api/csp-report`, if `Sec-Fetch-Site` is present and is not
  `same-origin`, 403 "This request came from another website and was blocked." DentFlow's own pages always send `same-origin`.
- **Timing and start-up output:**
  - `server.keepAliveTimeout = 95000` and `server.headersTimeout = 100000` (above cloudflared's 90 s, below `requestTimeout`);
  - the start-up log prints the version and `Intl.DateTimeFormat().resolvedOptions().timeZone`;
  - the "share this address" line prints only when `HOST` is not loopback.
- **`MOVED-TO-CLOUD.txt` guard:** if `DATA_DIR/MOVED-TO-CLOUD.txt` exists and `DENTFLOW_ALLOW_AFTER_MOVE` is not `1`, DentFlow
  prints "DentFlow has moved to <address in file>" and exits (used in Stage 2).
- **Access expiry (`access.js`):**
  - `send()` adds `X-DentFlow: 1` to every `/api` reply, and `api.req` and `xhrUpload` send `X-Requested-With: XMLHttpRequest`.
  - `fetch` uses `redirect:'manual'`. An `opaqueredirect`, a 401 or 403 without `X-DentFlow`, or a `TypeError` confirmed by a
    `fetch('/api/me', {redirect:'manual'})` probe all count as an expired cloud sign-in.
  - On expiry, it reloads only if `!busyEditing()` and no modal is open, at most once per 60 s (tracked in `sessionStorage`).
    Otherwise it shows a sticky banner whose "Sign in again (opens a new tab)" button runs `window.open('/')`.
  - Polling pauses while the banner shows. The same probe runs before every upload, after an XHR `onerror`, and for the thumbnail
    fetch (:594).
- **Email links:** `base + '/?go=' + encodeURIComponent(link)`. At start-up the app turns `?go=` into the hash route and cleans the
  URL with `history.replaceState`.
- **Backups:**
  - `POST /api/backup/run` answers `202 {started:true}` (409 if one is running), and the Setup screen polls `/api/settings` every
    5 s until `backup_last` changes;
  - the backup file stamp uses local time (`localDay` plus `HH-MM`);
  - when the scheduled backup fails, it calls `notify(overviewIds(), 'security', 'Nightly backup failed', e.message, '#/setup')`.

### 17.20 Data safety tools

- **`server-setup/dbcheck.js`** (uses only `node:sqlite` APIs from 22.13 on). Reports are written by the tool itself as UTF-8 with
  LF (`--out file`), never through PowerShell `>`.
  - **`snapshot <data-dir> <out.db> [--out report]`:**
    - refuses if `out.db` exists;
    - opens `<data-dir>/dentflow.db` with `{readOnly: true}` (falling back to a normal open with a printed warning), so the live
      `db`/`-wal`/`-shm` stay byte-identical;
    - runs `VACUUM INTO`, closes, prints the sha256 of `out.db`, then runs `report`.
  - **`report <db> [data-dir] [--out report]`:**
    - `PRAGMA integrity_check`, and `COUNT(*)` and `MAX(rowid)` for every table;
    - presence and size of every `files.stored_name` and `mkt_media.stored_name`/`thumb_name` (non-empty), and the branding
      `logo_file`/`photo_file`;
    - prints `backup_dir`, `public_url`, `smtp_host`/`port`/`secure` (never passwords);
    - ends with `RESULT: OK` or `RESULT: PROBLEM (<reasons>)`.
  - **`compare <reportA> <reportB> [--ignore t1,t2]`** prints `SAME`/`DIFFERENT` per table and a final `ALL SAME` or a list.
  - **`neutralise <db> <snapshot-report>`** blanks `smtp_host`, `smtp_user`, `smtp_pass`, `smtp_from`, `backup_dir`, `backup_hour`
    and `public_url` in a **copy**. It refuses unless the file's sha256 equals the one in the snapshot report made a moment
    before, no `-wal` file sits next to it, and its folder has no `dentflow-data.txt`. That way it can never touch live data.
  - The tests cover a database whose recent rows sit only in the `-wal`. Note for Stage 2: on Linux, run it as the `dentflow` user.
- **Data guard:**
  - Once the users table has a row, start-up writes `DATA_DIR/dentflow-data.txt` ("This folder holds DentFlow's data. Do not
    delete." plus the first-seen date).
  - If that file exists but `dentflow.db` is missing, has no users table, or has zero users, DentFlow prints a clear message and
    exits 1 **before** creating anything. The check runs before the `uploads` folder is created (:26) and before
    `new DatabaseSync` (:27) creates a file.
  - `REQUIRE_EXISTING_DB=1` adds the check for a missing database even without the note.
- **Clean shutdown:** `SIGINT`, `SIGTERM`, `SIGHUP` (console window closed) and `SIGBREAK` run `server.close()`, then
  `PRAGMA wal_checkpoint(TRUNCATE)` and `db.close()` in try/catch, then `exit(0)`, with `setTimeout(exit, 5000).unref()` as a hard
  stop. This is extra safety, never a substitute for the snapshot.
- **`DENTFLOW_TEST=1`:**
  - `queueEmail` returns at once; `smtpSend` and the test-email route reply "Email is switched off on a test copy."; `send-login`
    only shows the password on screen;
  - the backup scheduler is not started and "Run backup now" gives 400 "Backups are switched off on a test copy.";
  - `/api/me` returns `test: true`, and the client shows a fixed "TEST COPY" strip on every page (including sign-in) and prefixes
    the title with "TEST ·".
- **`tools/backup-before-update.bat`** (runs in the live folder):
  1. Refuses if anything listens on 8080 (`Get-NetTCPConnection`) or `node.exe` runs this folder's `server.js`.
  2. Checks free space (uploads + database + 1 GB) and creates `C:\DentFlow-backups\before-1.2-<yyyy-mm-dd-hhmm>\`.
  3. Runs `dbcheck snapshot data <dir>\dentflow.db --out <dir>\report.txt`.
  4. Robocopies `data\uploads` and `data\branding`.
  5. Copies the program files (everything except `data`, `data-demo`, `tests`) to `<dir>\code-1.1`.
  6. Only if the report says `RESULT: OK` and robocopy succeeded, writes `data\verified-backup-before-1.2.txt` (path, time, sha256)
     and prints **BACKUP VERIFIED**. Otherwise it prints "BACKUP NOT VERIFIED – do not continue".
- **`tools/check-after-update.bat`:** `dbcheck report data` (readOnly while running), printing its `RESULT:` line, then
  `compare` against the newest `C:\DentFlow-backups\before-1.2-*\report.txt` with
  `--ignore notifications,settings,sessions,logins,activity,item_views,inst_categories,stage_templates,stage_template_items` (item_views added in acceptance round 1, A11 fix round 1; the last three are reference lists 1.6 seeds at its first start), printing ALL SAME or the differences.
- **`tools/make-test-copy.bat`** (runs in the extracted 1.2 folder):
  1. Asks for the live folder (default `C:\Users\MK\Desktop\dentflow`). It always builds a fresh `C:\DentFlow-test`; an existing
     one is first renamed `C:\DentFlow-test-<yyyy-mm-dd-hhmm>`.
  2. Snapshots into `C:\DentFlow-test\data\dentflow.db` (with its report), then runs `neutralise` on it with that report.
  3. Shows the upload size and robocopies uploads and branding after a Y/N question.
  4. Copies the live program files to `code-1.1` and this package to `code-1.2`, and writes the verified-backup note into the test
     data (so the clean-up is exercised there).
  5. Creates `start-test-1.2.bat` (`DATA_DIR`, `PORT=8091`, `HOST=127.0.0.1`, `SESSION_COOKIE=dfsession_test`, `DENTFLOW_TEST=1`,
     `REQUIRE_EXISTING_DB=1`) and `start-test-1.1.bat` (same address; 1.1 ignores the new switches but is safe because the
     settings are blanked: with no `smtp_host` it sends nothing (:1041) and with no `backup_dir`/`backup_hour` it never backs up
     (:1078-1079)). Both first run `code-1.2\server-setup\dbcheck.js report` on the test data and print **DATA CHECK OK**
     only for `RESULT: OK`; otherwise they print the reasons and do not start DentFlow (12.6).
  The builder never runs this tool and never opens its output.

### 17.21 Tests

- **Harness:** a fresh `--demo` copy on 127.0.0.1:8099 with `DENTFLOW_TEST=1` and `QA_BASE`/`SESSION_COOKIE` (17.7), on Node 24.
- **Intentionally changed expectations** (listed in the release notes):
  - `06-marketing.mjs:47` (design member → Delivered is now 403; it uses the design lead);
  - `09-writes.mjs:18` (today it only logs the status; it now asserts 400, A7);
  - the `lib.mjs` cookie name and `BASE` (:3, :11, :28);
  - any check that opening notifications marks everything read;
  - voiding a draft (now 400, A21);
  - Projects tool off (now 403, A16);
  - the photo-request department list (A17).
- **Already expecting the fix:** `08-edge.mjs` malformed cookie (401), unrelated bad cookie on `/api/branding` (200), bad
  `x-file-name` and bad `%` path (4xx), and `notifications/read` with a non-list `ids` (now 400) fail on 1.1 today and must pass
  on 1.2 unchanged. They are part of the step 0 baseline (section 11).
- **New API tests:**
  - every Appendix A server item (A1–A21, A23 with concurrency, U1, U5 server side, U15 permissions and messages);
  - Delivered in both directions and the same-phase no-op;
  - notification unread filter, mark one or all, the ids-type 400, first-password mark-read, and the clean-up running once and only
    with the note file;
  - sign once (stored PNG, demo SVG, none → 400, after removal → 400, drawn does not replace stored);
  - requests (`accepted_by`, done note and file, requester can open the file, A7 exclusion, backfill after a 1.1 run);
  - lab jobs (shots created or skipped, switching);
  - archived (every route in 17.13 refused, the allowed ones still pass);
  - departments batch (all or nothing), logs search and edit permissions, phone;
  - uploads (limits, NaN env, pieces: offset rule, resume, 3-open limit, cancel, 24 h clean-up, partials not in backups, complete
    re-checks archive);
  - static files (MIME for every public file, nosniff, ETag 304, unknown type 404, fonts immutable, CSP report-only on HTML only,
    bad `%` → 400); `/api/csp-report` (accepts a report, 413 above 8 KB, never 500);
  - `/api/me` version, `DENTFLOW_TEST` blocks email and backup, data guard, `REQUIRE_EXISTING_DB`, `MOVED-TO-CLOUD.txt`;
  - `TRUST_PROXY` modes (`'cloudflare'` ignores a forged `X-Forwarded-For`), `PUBLIC_ORIGIN`, `Sec-Fetch-Site: cross-site` on a
    write → 403 with no environment set, the keep-alive values;
  - backup run returns 202 with a local-time stamp, and a failed nightly backup notifies;
  - `dbcheck` snapshot of a WAL-only database (source files unchanged), report and compare;
  - hash compatibility both ways.
- **Browser pass:** 12.2, run in the browser pane against the demo test copy. Access expiry is simulated with a tiny test proxy that
  answers `/api/*` with a 302 to another origin.

### 17.22 Release checks (before every package)

- `node server-setup/check-assets.js` must exit 0. It:
  - walks `public/` and extracts `href=`, `src=`, `url()`, `import … from`, `import()` and manifest `src` references;
  - resolves each one and compares it against the exact names from `fs.readdirSync`, never `existsSync`;
  - checks that every file has a MIME entry;
  - finds no Google Fonts and no `Manrope`/`Tajawal`/`Playfair`/`Cormorant`;
  - finds no inline `<script>`/`<style>` or `on*=` attributes in `index.html` or the sign-in templates;
  - checks that `APP_VERSION` is equal in client and server.
- `.sh` files contain no `\r`. If Git is used, `.gitattributes` has `* text=auto eol=lf` and `*.bat text eol=crlf`.
- The package excludes `data`, `data-demo` and `tests`. Its sha256 is recorded in the release notes.

---

## 18. Appendix A notes (reconciliation)

| Item | Note |
|---|---|
| U12 | Not missing: the tester's "escalate list includes own department" was merged into **A14** and is fixed there (server 400 plus the UI list leaving out the reporter's department) |
| U9 | Fixed by **A20**'s `str()` change, with no separate change. Existing names are not modified. The cost centre is not deactivated on archive |
| A9 | Chosen: **reject** a non-list `ids` with 400 "ids must be a list." |
| A12 | Chosen: progress validation and `optDate` with end ≥ start, validating only the fields sent. **No throttle** on the repeated "before photo missing" alert (it is accurate), and **no** `started_at` column. The Levels Save bar (17.15) removes accidental 0 → >0 flips |
| A16 | Chosen: `requireModule(ctx.user, did, 'projects')`. Leads and members are blocked; the coordinator and CEO keep the override, as for every tool. The Marketing notification uses A4's `inFeed` |
| A23 | Async scrypt with the lockout kept exact (17.6). Side findings fixed in Stage 1: **account-existence timing** (dummy hash) and the **password-change attempt limit** (5 per 15 min) |
| A6 | Scope extended beyond the appendix to `POST /levels`, every `PATCH /levels` field, Marketing uploads and the chunked-upload complete step (17.13) |
| A7 | Also excludes files linked as a request's done file. `09-writes.mjs:18` now expects 400 |
| A13 | `resolved_by`/`resolved_at` only for done or declined. Who accepted is kept in the new `accepted_by`/`accepted_at`, with a backfill (17.8, 17.11) |
| U1 | The live cookie name is unchanged (`dfsession`), so nobody is signed out. `--demo` uses `dfsession_demo`, `SESSION_COOKIE` overrides both, and the test copy uses `dfsession_test`. The port-based variant is rejected. The QA helper takes the name from `SESSION_COOKIE` |
| U2 | `<div class="row"><a class="btn">[back icon] Pipeline</a></div>`. The "←" text is replaced by the icon set |
| U3 | Chosen: Back and Forward restore the scroll position (popstate flag plus a map per hash); new pages open at the top |
| U4 | Wording: "N of M checklist items verified · K waiting for verification · X extra verified" (zero parts hidden), and "N verified submissions" when a department has no checklist items, including the tab badge. Setup is renamed "Checklist items". Delivered: **warn only** |
| U5 | The CSS fix is folded into the stepper rule (every step visible; ones you can't change are not clickable). Delivered is restricted **in both directions** to that department's lead, the coordinator or the CEO (decision 13) |
| U6 | Chosen: strip the bidi marks (reads 22/7). The CSS isolate option is not used |
| U7 | Wrap at 961 px and wider; scroll with edge arrows below that (section 5 tabs rule) |
| U10 | Fix 1 (the `::after` arrow) is **superseded** by the icon rule (17.5). Server strings become bilingual. Dates use DD/MM/YYYY, replacing the appendix's `month:'short'` |
| U15 | The CEO keeps the budget right (decision 14): README line 97 and the error strings at :1194, :1279, :1282 and :1664 name the accounting lead, the coordinator or the CEO. The button split is applied as in the appendix |
| A1 / A11 | A1 goes further than the appendix: DentFlow reads and decodes **only** its own cookie (17.7). A11 uses `safeDecode` at :402, :726 and :1514, and a 400 in `serveStatic` |
| Line numbers | All appendix line numbers refer to v1.1. Step 1 (section 11) is done on the 1.1 files before the split, so they still match |
