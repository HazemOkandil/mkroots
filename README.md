# DentFlow

DentFlow is your company's own operations system: every department works inside its own space, nothing leaves the company network, and the coordinator and CEO see everything.

It runs on one ordinary computer in your office. Everyone else uses it from their browser or phone over the office Wi-Fi/LAN. It does not use Claude, Base44 or any cloud service, and it has no monthly cost.

This is version **1.2.0**. What changed since 1.1 is listed in `docs/release/1.2.0-release-notes.md`. The sections below have the same numbers as the *DentFlow Guide* (.docx and .pdf), which explains the same things at more length.

---

## 1. What you need

- One computer that stays on during working hours (a normal office PC, Windows or Mac, is fine). This is the "server".
- **Node.js** installed on that computer. It is free: download the **LTS** version from https://nodejs.org and install it with the default options. (Node.js 22.13 or newer is required; `install.bat` installs or upgrades it for you.)
- Everyone else only needs a browser (Chrome, Edge, Safari) on the same network.

## 2. Installing on the office computer

### The one-click way (Windows 10/11)

1. Extract `dentflow.zip` into a permanent folder, e.g. `C:\DentFlow`.
2. Double-click **`install.bat`**. It installs or upgrades Node.js if needed (click *Yes* if Windows asks), sets DentFlow to start whenever you sign in to this computer, opens the firewall for your team, and starts the system. Your browser opens on the sign-in page.
   - Opening the firewall needs administrator rights, so Windows asks *"Do you want to allow this app to make changes?"* — click **Yes** (on an account without admin rights, ask your IT person to type the admin password). The port is opened for **private** (office) networks only; if teammates still cannot connect, set this network to *Private* in Windows Settings → Network.
3. After the first time, DentFlow starts by itself **when this Windows user signs in** (not before — see "Run automatically" below for a server nobody signs into). If it is ever closed, double-click `start.bat`.

**A brand-new installation is always started the first time with `install.bat`.** `start.bat` refuses to start when there is no database in the `data` folder, because on a computer that already used DentFlow a missing database means the data was lost or moved, and it must be restored from a backup instead of starting empty. The window then says so in plain words.

Mac/Linux: run `sh install.sh` from a terminal in the folder (it installs or upgrades Node.js if needed).

### Start it by hand (2 minutes)

If you prefer to do each step yourself, or `install.bat` cannot install Node.js on your machine:

1. Copy the whole `dentflow` folder somewhere permanent on the server computer, for example `C:\DentFlow` or `Documents/DentFlow`.
2. **The very first time only:** open a command prompt in that folder and type `node server.js`. This creates the database. (Or simply double-click `install.bat` once.)
3. From then on, double-click **`start.bat`** (Windows) or run **`./start.sh`** (Mac/Linux, from a terminal).
4. A black window opens. It says "DentFlow 1.2.0 is running" and the time zone, and shows two addresses:
   - `http://localhost:8080` — for use on the server computer itself
   - `http://192.168.x.x:8080` — **share this one with your team** (it is the server's address on your network)
5. Keep that window open. Closing it stops the system for everyone. Closing the black window, or pressing Ctrl+C in it, saves the database fully before DentFlow stops.

### Run automatically (Windows)

`install.bat` already does this for you: it puts a DentFlow shortcut in the Startup folder of the Windows user who ran it. To do it by hand:

1. Press `Win + R`, type `shell:startup`, press Enter.
2. Right-click `start.bat` → *Create shortcut*, and move that shortcut into the folder that opened.

DentFlow then starts whenever **that user signs in** to the computer — not when the computer is switched on and sitting at the sign-in screen. For a server that nobody logs into, use Task Scheduler: *Create Basic Task → When the computer starts → Start a program →* browse to `start.bat`.

### Reaching it from other computers

If teammates cannot open the `http://192.168.x.x:8080` address:

- Make sure they are on the same network (office Wi-Fi/LAN, not mobile data).
- Allow DentFlow through the Windows firewall: `install.bat` does this (click *Yes* when Windows asks). Otherwise, when you first run `start.bat` Windows usually asks — click *Allow access* (private networks). If you missed it: *Windows Security → Firewall → Allow an app through firewall → Node.js*. Make sure Windows calls the office network *Private*, not *Public*.
- The address can change if the server gets a new IP from the router. Ask your IT person to give the server a fixed (static) IP, or reserve its address in the router.

### Changing the port

If port 8080 is taken, start with another port:

- Windows: open `start.bat` in Notepad and add the line `set "PORT=8081"` just above the `node …` line (keep the quotes exactly like that). If you used `install.bat`, run it again with that port so the firewall matches: open a command prompt in the folder and type `set "PORT=8081"` then `install.bat`.
- Mac/Linux: `PORT=8081 sh start.sh`

(8090 is used by the demo and 8091 by the test copy, so pick another number such as 8081.)

## 3. Trying it with sample data first

Want to look around first? Double-click **`try-demo.bat`** (or `sh try-demo.sh`) instead of `start.bat`. It starts DentFlow with sample projects, a demo CEO, demo leads and members, in a separate `data-demo` folder, at **http://127.0.0.1:8090** — a different port, so it can run next to your real DentFlow on 8080. The demo only opens on the server computer itself, because its passwords are public. Your real data is untouched. Demo users all use the password `demo1234`, e.g. `design.lead@dentflow.local`, `designer@dentflow.local`, `site.lead@dentflow.local`, `site.engineer@dentflow.local`, `ceo@dentflow.local`.

## 4. Setting it up for the company

On first start DentFlow creates one coordinator (admin) account:

- Email: `admin@dentflow.local`
- Password: `admin1234`

You will be asked to choose your own password immediately (you type it twice). Then:

1. **Setup → Checklist items** — for each department, list the standard things they must submit on every project. Design already has: 2D Layout, 3D Model, Mood Board, MEP Submission. Ask each department for their own list (site survey, device test report, delivery note, installation checklist…) and add them here. These become the verified checklist inside every project of that department.
2. **Setup → People** — add everyone. Each person gets a role and a department, and an optional phone number. They sign in with their email and a temporary password you give them, and must choose their own password before anything else works. The temporary password stays on screen, with a **Copy** button, until you close the window.
3. **Setup → Departments & tools** — rename departments or add new ones if your structure is different. Make your changes, then press the page's one **Save**: every department is saved together, or, if one has a problem, none is saved and that one is highlighted. If you try to leave with unsaved changes, DentFlow asks first.
4. **Setup → Branding** — type your company name and tagline, and upload your logo (PNG with a transparent background looks best). Without a logo, DentFlow shows the MK Roots monogram.
5. **Setup → Backup** — choose a backup folder and an hour (section 7).
6. Open a department and create its first projects (project name, doctor, details). In Design, Site Engineers and Installation Engineers you also choose **Clinic fit-out** or **Lab / case job** (see "Lab / case jobs" in section 5). Staff never type project names themselves; they pick from projects you (or their lead) created.

### How roles work

| Role | Sees | Can do |
|---|---|---|
| **Coordinator (admin)** | Everything, including the Overview, activity feed, login activity and file-access alerts | Everything: people, departments and their tools, email, backups, archiving and restoring projects |
| **CEO** | Every department (the Overview only if you allow it in Setup → Access) | Verify, set timelines, share documents, set project budgets, mark projects Delivered, archive and restore projects |
| **Department lead** | Only their own department | Create projects in it, **verify or return** submissions, mark its projects Delivered, answer requests sent to the department, resolve problems |
| **Member** | Only their own department | Sign onto projects, submit work (confirmed with their signature), update progress, upload papers, send requests, report problems |

Departments are isolated: a designer cannot open the Site department, its projects, its papers or its requests. The only way work crosses departments is a **request**, which the receiving department's lead (or a person you tagged) has to accept. A link to another department's project shows as plain text; an old notification that points to one says "This project belongs to another department" and leaves you where you are.

### Departments and their tools

The seven departments are Design, Site Engineers, Installation Engineers, Marketing, Sales, Accounting, and Admin & Reception. In **Setup → Departments & tools**, tick which tools each department gets:

| Tool | What it gives the department |
|---|---|
| Projects | Project cards; the team signs on to each one |
| Submissions | The verified checklist inside each project |
| Levels & timelines | Progress % per stage, with dates set by the coordinator |
| Papers | Upload PDFs, photos and site papers |
| Requests | Ask other departments for things, with urgency |
| Problems | Report and escalate blockers |
| Calls & visits | Log phone calls, visits and papers received; search and edit them |
| Documents | Vendor lists and files the coordinator shares |
| Team | Who is in the department, with work email and phone |
| Accounting | Chart of accounts, journal entries with verification, trial balance and profit & loss (the Accounting department) |
| Content | Marketing's project pipeline, photo and video library, trading devices and podcast (the Marketing department) |
| Photo requests | The photos and videos Marketing asks the team to take on its projects (Design, Site, Installation) |

People only ever see their own department's tools. A tool that is switched off is switched off everywhere: for example, a department without the Projects tool cannot create projects, and one without Documents does not see shared documents. The coordinator and CEO keep their access.

The numbers next to department names in the menu mean one thing only: **open problems** (in red).

### Where each person lands

After signing in, people open on their department's main tool:

| Who | Opens on | A project opens on |
|---|---|---|
| Coordinator | Overview | Overview tab |
| CEO | Overview if allowed in Setup → Access, otherwise the first department | Overview tab |
| Design, Sales | Projects | Overview tab |
| Site Engineers, Installation Engineers | Projects | **Levels** tab |
| Marketing | Content | the Marketing project page |
| Accounting | Accounting → Journal | Overview tab (with the Finance tab) |
| Admin & Reception | Calls & visits | — |

A department you add later opens on its first tool; its projects open on Levels if it has the Levels tool. New pages open at the top, and the browser's Back button returns you to where you were.

## 5. Day-to-day use

### The sign-in page

Everyone signs in on the MK Roots page: the large MK monogram, "Sign in to DentFlow", **Company email**, **Password** (with Show/Hide) and one gold **Sign in** button. The live date and clock are at the bottom right. If you forget your password, ask your coordinator.

Pressing any key shows the form at once. The moving light on the K pauses while you type. On a phone the monogram sits above the form.

### The work, by department

**Every project** has: an overview (details, doctor, phase Brief → In progress → Review → Delivered, and the signatures of everyone working on it), a Checklist, Levels, Papers, Problems and Requests.

- **Signing onto a project.** A member opens the project and draws their signature once. The coordinator, CEO and lead are notified. The signature shows on the project card so you can see at a glance who is on it.
- **Checklist (submissions).** A member submits a checklist item (e.g. 3D Model) with details and an optional file. If they already signed onto the project, the form shows their signature and a **Confirm with my signature** button (there is also a "Draw a new signature instead" link). If they have not signed on, they draw their signature as before. The item then shows *waiting for verification*. It only becomes verified when the lead, coordinator or CEO **verifies** it after checking the real work. A lead can instead **return** it with a note, and the member submits again. Nobody can verify their own submission — that includes the coordinator and the CEO — so the Verify button is not shown on your own work. The card, the project and the tab all use the same words, for example "3 of 4 checklist items verified · 1 waiting for verification".
- **Phases and Delivered.** The step bar always shows the four phases; steps you are not allowed to change cannot be clicked. Only the department's lead, the coordinator or the CEO can mark a project Delivered, and only they can move it back out of Delivered. Before it is marked Delivered, DentFlow lists any checklist items that are not verified yet; it warns, but never blocks.
- **Levels (Site and similar).** The coordinator or CEO adds the levels of a project with a start and end date. Engineers move the slider; when they let go, a bar asks **"Save 60%?"** with **Save** and **Undo**. Nothing is saved, and nobody is notified, until you press **Save**. If you leave without saving, the slider goes back and a short "Not saved" note says so. Each level shows a timeline bar and turns red when it passes its end date unfinished.
- **Papers.** Members upload PDFs, photos, permits and site papers to a project. The lead, coordinator and CEO are notified.
- **Documents.** The coordinator or CEO shares vendor lists and resources with one department or with everyone. **Every view and every download is recorded** in the activity feed with the person's name and time.
- **Requests.** Any department asks another for something, optionally tagging a specific person and setting urgency (Low → Critical). The receiving lead and tagged person are notified. **Accept** records who accepted and when. **Mark done** takes an optional note and an optional file, which the requesting department can open. **Decline** takes a reason. The card shows who accepted and who finished, and the requester is told.
- **Problems.** Anyone reports a problem on a project or department with an urgency meter and a word ("High"), optionally escalating it to another department. The coordinator, CEO and the leads involved are notified until it is resolved.
- **Archived projects.** The coordinator or CEO archives a project from **Project details → Edit → Archive**. It disappears from the lists and takes no new work: no signing, no submissions, no uploads, no phase changes. Everything on it can still be read and downloaded, and it shows an "Archived" banner. To bring one back, the coordinator or CEO opens the department's **Projects** tab, presses **Show archived**, opens the project and presses **Restore**.
- **Team.** The Team tab shows each person's work email (click to write) and phone, if entered.
- **Calls & visits** (Admin & Reception). Search by contact, phone, subject or notes, across the whole history. The person who logged an entry, their lead, the coordinator or the CEO can edit it; edited entries show "edited".
- **Notifications.** The bell shows everything addressed to you. The panel opens on **Unread**, with **All** next to it. Clicking one marks only that one as read; **Mark all read** is a button. Opening the panel no longer marks everything as read. New staff start with a clean list.
- **New updates.** When something new arrives, the page refreshes itself. If you are typing in a form, a small "New updates · Refresh" note appears instead, so nothing you typed is lost. After DentFlow is updated, pages that were left open show the same note; press **Refresh**. Nobody needs to force a reload.
- **Activity feed** (coordinator; also the CEO if you tick *Also let the CEO see them* in Setup → Access). Who did what, when. Tick *Document access only* to see just who opened or downloaded which document.

**Big files.** Papers can be up to 200 MB and videos up to 1 GB. Files over 50 MB are sent in pieces, with one progress bar. If the connection drops, the upload says "Paused, resuming…" and carries on where it stopped instead of starting again. A file that is too big is refused before anything is sent.

### Lab / case jobs

When a lead, the coordinator or the CEO creates a project in Design, Site Engineers or Installation Engineers, the form asks for one choice (nothing is pre-selected):

- **Clinic fit-out** — as before: the standard photo requests, *before / during / after* photos per level, and the walkthrough video on Delivered.
- **Lab / case job** — no site photo requests and no walkthrough video. Only the "Approved 3D render or design board" request stays. The project still appears in Marketing's pipeline, marked "Lab / case job".

The lead, coordinator or CEO can change the choice later with **Project details → Edit**. Projects from before 1.2 count as clinic fit-outs.

### Accounting (Phase 1 of the ERP module)

The Accounting screens (Journal, Chart of accounts, Trial balance, Profit & loss, and the Finance tab on every project) are in **Arabic, right-to-left** — matching how the accountant actually works. Messages, pop-ups and dates are fully Arabic too, and arrows point the right way. Dates are written 06/10/2026 (day/month/year) in both languages. Every other part of DentFlow stays in English. Numbers are written with Western digits (123), which is standard for Egyptian business software; tell me if you'd rather have Eastern Arabic numerals (١٢٣).

The Accounting department has an **Accounting** tool with four screens: **Journal**, **Chart of accounts**, **Trial balance** and **Profit & loss**. The chart of accounts is loaded exactly from the accountant's specification (numbers, Arabic names and nature unchanged). Every DentFlow project is automatically a cost center, plus one fixed cost center for the Medical Devices sector.

- Accountants write journal entries; the entry must balance, can only use detail accounts, and accounts marked for a sector or project must name one. The system refuses anything else, including absurd amounts and impossible dates.
- In the entry form, choose the cost center from the list (you can type to search it; the Medical Devices sector is first). A name that was typed but not chosen from the list is refused.
- An entry is a **draft** until the accounting lead, the coordinator or the CEO **verifies and posts** it — nobody can post their own, not even the coordinator or CEO. "Verify & post" is not shown on entries you wrote or last edited; "Return" stays. Only posted entries count in reports. Posted entries are voided, never edited; a draft is deleted or returned instead.
- An account in the chart of accounts that already has posted entries cannot be deactivated; DentFlow refuses.
- Every project drawer has a **Finance** tab showing revenue, costs and net for that project from posted entries only.
- Phases 2–4 (purchasing, sales cycle documents, serial numbers, maintenance alerts) build on this — see *MK Roots - ERP Accounting Breakdown.docx*.

### Finance board (an app inside DentFlow)

Coordinator, CEO and the Accounting department get a **Finance** link in the menu, and a banner on the Accounting tab that reads "Finance board: income, expenses, cash, budgets and project margins". It opens its own full-screen board built from the **posted** ledger, in the same calm DentFlow look as every other screen.

- **Overview:** net result with a main chart (income vs expenses; bars or a line; last 7 days, 4 weeks, 12 weeks or 12 months; whole company, the Medical Devices sector, or any single project), income / expenses / cash with the change against the previous period, account balances (bank, cash box, customers owe you, you owe suppliers), project budgets, where income comes from and where money goes, gross margin, ledger activity, a "needs attention" list, and recent entries. Hover a bar for exact figures.
- **Project board:** every DentFlow project as a cost center with revenue, costs, margin, deposits held and what the client still owes, newest activity first. The coordinator, CEO or accounting lead sets a budget; the bar shows costs against it and a marker shows **site progress** from DentFlow, so you can see when spending runs ahead of the work. "Jump to a project" lists the project names.
- **Journal, chart of accounts, trial balance, profit & loss** are the same working screens, inside the finance board.
- **Arabic or English:** switch at the bottom of the menu; the accountant starts in Arabic. Chart dates read correctly in Arabic (22/7).
- Only posted (verified) entries count. Drafts never move a number.

`try-demo` loads a year-shaped set of sample entries so the board is alive. Your real data starts empty.

### Marketing (Content)

The Marketing department's **Content** tool has three parts:

- **Project pipeline** — every project from Design, Site and Installation appears automatically with a **capture plan**: the photos Marketing wants, who must take them, and whether they are done. Cards show site progress, content progress, shots waiting for review, missed *before* photos, and whether the doctor has given **permission to publish**. A lab / case job is marked "Lab / case job".
- **Trading · devices** — the devices Marketing promotes, with photos and videos each. Stock is typed in by hand until the ERP purchasing module is connected.
- **Podcast** — episodes with a status (idea → scheduled → recorded → editing → published) and their recordings.

How the follow-up works: when a clinic fit-out project is created, Design, Site and Installation get **Photo requests** (a tab, and a Photos tab inside the project). Photo requests are grouped by project and level, can be filtered by project, and show a small picture of the photo you sent. When the coordinator adds a level with dates to a Site project, *before*, *during* and *after* shots are requested for it. If work starts on a level while its *before* photo is missing, Marketing and the site team are alerted straight away; when a level reaches 100% the *after* photo is requested; when a project is Delivered, a walkthrough video is added for Marketing. Engineers upload from their phone; Marketing **approves or asks for a reshoot** with a note.

Marketing sees other departments' projects only as a read-only pipeline: name, doctor, phase, site levels and progress, and the names and status of deliverables. Never papers, submissions, problems or requests.

On a phone, the Marketing project header is compact and does not stick to the top, so the photo under review is never covered, and the five numbers become a short summary. The pipeline shows **Storage used by photos & videos**.

Videos: up to 1 GB each by default. Uploads show a progress bar. Previews of photos and videos are logged in the activity feed; **downloads also notify the coordinator**.

## 6. Where the data lives

Everything is inside the **`data`** folder next to `server.js`:

- `data/dentflow.db` — the database (projects, submissions, signatures, requests, users…), together with `dentflow.db-wal` and `dentflow.db-shm` next to it. Recent work often sits in the `-wal` file, so these files always belong together: never copy dentflow.db on its own.
- `data/uploads/` — every uploaded file
- `data/branding/` — your logo
- `data/upload-partials/` — big files (over 50 MB) that are still on their way up, in pieces. Unfinished uploads are cleared by DentFlow itself after 24 hours. Never back this folder up and never copy it to another computer.
- `data/dentflow-data.txt` — a small note DentFlow writes so it knows this folder holds real data. Do not delete it. If the note is there but the database is missing or empty (for example, only part of the folder was copied), DentFlow refuses to start instead of quietly starting an empty system with the default password. The note is written at the first start of 1.2, so this check only protects after the first start of 1.2.

Nothing is sent outside your network. Passwords are stored hashed (scrypt), never in plain text.

## 7. Backup and restore

- **The easy way: Setup → Backup.** Choose a folder (a OneDrive, Google Drive or Dropbox folder, an external drive or a network drive) and an hour. Every night DentFlow saves a complete, safe copy of the database and copies every new uploaded file, keeping the number of days you choose. **Run backup now** starts one at once; the page shows the result ("database saved, N new file(s) copied") when it is finished. If a nightly backup fails, the coordinator gets a notification.
- **By hand:** close DentFlow first (click the black window, press Ctrl+C, answer Y), then copy the whole `data` folder (you may leave out `upload-partials`).
- **Never copy dentflow.db on its own**, and never copy it while DentFlow runs: recent work lives in the `-wal` file next to it. Use Setup → Backup or the tools in section 11; they handle this for you.

To restore, close DentFlow, put the folder back, and start DentFlow. The Guide (section 7) has the step-by-step restore for both kinds of backup.

## 7b. Where DentFlow should run

DentFlow is one server that everyone opens in a browser. The server must be **on and reachable all day**. That rules out a laptop that travels. Two options:

- **Cloud server (recommended for MK Roots).** Always on, datacenter power, reachable from the office, from sites and from the coordinator's laptop anywhere. A small server costs roughly €6–20 a month depending on provider and plan (prices changed twice in 2026 — check before ordering). Setup script and steps: `server-setup/README.txt`.
- **An office PC that never leaves and never turns off.** Free, but it stops for everyone during power or internet cuts, and reaching it from outside needs a VPN.

Either way, turn on **Setup → Backup** so a full copy is saved every night to a second place.

### Putting it on every computer

Nothing is installed on staff computers. Put the address in `for-each-computer/address.txt`, copy that folder to a USB stick, and on each computer double-click `add-dentflow-to-this-computer.bat` — it adds an **MK Roots DentFlow** icon that opens like a program. Phones: open the address, then *Add to Home screen*. (Computers and phones that already had the icon keep the old picture until the icon is added again.)

### Email (Zoho Mail)

MK Roots' company mail is **Zoho Mail**. To let DentFlow send emails, open **Setup → Email** and fill in:

- **Outgoing server (SMTP):** `smtp.zoho.com`
- **Port:** `587`
- **Security:** choose **STARTTLS — port 587**
- **Mailbox address:** the full Zoho address DentFlow sends from, for example `dentflow@mk-roots.com`
- **That mailbox's password:** the Zoho password of that mailbox. If the mailbox uses Zoho's two-step sign-in, create an *application-specific password* in Zoho and paste that here instead.
- **Send as:** for example `MK Roots DentFlow <dentflow@mk-roots.com>`

Press **Save**, then **Send a test email**. Set **Company email domain** (e.g. `mk-roots.com`) so every new account must use a company address. The mailbox password is separate from anyone's DentFlow password: changing one never changes the other.

### Login activity and file alerts

**Login activity** shows every sign-in, sign-out and wrong password with device and address, and who is signed in right now (you can sign any device out). After 8 wrong passwords in 15 minutes an account is locked for 15 minutes and you are alerted. The sign-in page gives the same answer whether or not an email has an account. In **My account**, a password change asks for the new password twice, and after **5 wrong current passwords** in 15 minutes it waits 15 minutes; these show in Login activity as "wrong current password (My account)". Every time anyone opens or downloads any file, you get a notification (and an email, if you tick *File access* in Setup → Email).

Files that could run code inside a browser (web pages such as `.html`, and `.svg` drawings) are never opened in DentFlow: clicking them **downloads** the file instead of previewing it. Photos, PDFs and videos preview as usual.

### Fonts and internet

The screens use the IBM Plex Sans and IBM Plex Sans Arabic typefaces, which are built into DentFlow, so no internet is needed: everything looks the same with or without internet. DentFlow loads nothing from Google or any other website.

## 8. Looking after it

Check every day that last night's backup ran (Setup → Backup shows "Last backup:"). The Guide (section 8) has the daily, weekly and monthly list.

### Forgot the coordinator password?

On the server computer, open a terminal/command prompt in the DentFlow folder and run:

```
node reset-password.js admin@dentflow.local NewPassword123
```

Works for any user's email. They will be asked to choose a new password at sign-in.

## 9. Troubleshooting

- **"Port 8080 is already in use"** — DentFlow is probably already running in another window. Close one, or change the port (section 2, "Changing the port").
- **The window closes immediately** — Node.js is not installed, or an old version. Double-click `install.bat` (it installs or upgrades it), or install the LTS from https://nodejs.org (22.13 or newer), then run `start.bat` again. The window now tells you which of the two it is.
- **"There is no DentFlow database in the data folder here"** — on a brand-new installation, double-click `install.bat` once. If DentFlow was already in use on this computer, do not continue: restore the `data` folder from your backup, or call the builder.
- **"DentFlow will not start: this data folder should hold DentFlow's data…"** — part of the `data` folder is missing. Restore the whole folder from your backup.
- **A file will not upload** — papers are limited to 200 MB and videos to 1 GB each. DentFlow says so before sending.
- **A page looks old after an update** — press **Refresh** on the "New updates" note. On phones, close DentFlow and open it again.
- **A project disappeared** — it was probably archived. The coordinator or CEO can bring it back: department → Projects → **Show archived** → open it → **Restore**.
- **I want to start over** — stop DentFlow, rename the `data` folder (for example to `data-old`), then double-click `install.bat`. A fresh admin account is created.

## 10. Security and access from outside

**Access from outside the office** (home, site visits): the simplest safe options are your company VPN, or a tunnel service such as Cloudflare Tunnel or Tailscale pointed at port 8080. Do not open port 8080 directly on the internet router. Turn off the accounts of people who leave the same day (Setup → People → Edit).

## 11. Updating DentFlow, the test copy and the safety tools

The `tools` folder holds three double-click helpers for update day. Run them as the same Windows user who runs DentFlow. Step by step instructions are in `UPDATE-HOW-TO.txt`.

- **`tools\backup-before-update.bat`** — run it in your live DentFlow folder **with DentFlow closed**. It refuses while DentFlow is open. It saves the database (checked), your uploads, your logo and the current program files to `C:\DentFlow-backups\before-1.2-<date-time>\` and ends with **BACKUP VERIFIED** only when every check passed. If it shows anything else, do not update.
- **`tools\check-after-update.bat`** — run it after the update. It checks the data (**RESULT: OK**) and compares it with the backup. On update evening it must end with **ALL SAME**.
- **`tools\make-test-copy.bat`** — run it from the extracted new package (for example `Downloads\dentflow-1.2`). Your live DentFlow can keep running. It makes `C:\DentFlow-test`, a private copy of your real data with email and backups switched off, plus `start-test-1.2.bat` and `start-test-1.1.bat`. Open the test copy at **http://127.0.0.1:8091**. Every page says **TEST COPY**, and nothing you do there reaches staff, email or backups.

**If you must go back to the old version** after an update, follow the section "IF YOU MUST GO BACK TO THE OLD VERSION" in `UPDATE-HOW-TO.txt` (also in the Guide, section 11). In short: close DentFlow, copy the kept old program files (`code-1.1` in the backup folder) back over the DentFlow folder, start it, and run `tools\check-after-update.bat`. Your data stays as it is. Restoring the database itself is only done together with the builder.

---

## For your IT person

- Single process: `node server.js`. No npm packages, no build step. Node.js ≥ 22.13 (uses the built-in `node:sqlite` without a flag).
- Files: `server.js` (API + static hosting), `public/` (front-end, fonts and icons self-hosted), `reset-password.js`, `server-setup/` (`dbcheck.js`, `check-assets.js`, cloud installer), `tools/` (go-live helpers), `data/` (SQLite DB in WAL mode + uploads).
- `data/upload-partials/` holds unfinished resumable uploads (50 MiB pieces); anything older than 24 h is swept. Exclude it from backups and never copy it between machines. The built-in backup already leaves it out.
- `start.bat` sets `REQUIRE_EXISTING_DB=1`, so it refuses a missing database; first start of a new install is `install.bat` (or `node server.js`). The data guard (`data/dentflow-data.txt`) is written at the first start of 1.2, so it only protects after the first start of 1.2.
- Windows autostart = a shortcut to `start.bat` in the installing user's Startup folder (runs at that user's sign-in). Firewall = inbound rule "DentFlow", TCP `PORT`, private profile, added elevated by `install.bat`.
- Auth: cookie sessions (HttpOnly, SameSite=Lax, 14 days), scrypt password hashes. Serve behind a reverse proxy (nginx/Caddy) with TLS if exposed beyond the LAN.
- Every write goes through role checks server-side; the front-end only hides what the API refuses anyway. Writes from another website are refused (`Origin` and `Sec-Fetch-Site` checks). A report-only Content-Security-Policy is sent; reports appear as a line in the DentFlow window.
- Clean shutdown on Ctrl+C or closing the window: the WAL is checkpointed before exit.

**Environment switches.** None of these are set on the office laptop; the defaults are right there.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `8080` | Port to listen on (`try-demo` uses 8090, the test copy 8091). |
| `HOST` | `0.0.0.0` | Address to listen on. The "share this with your team" line prints only when this is not loopback. |
| `DATA_DIR` | `./data` | Where the database, uploads and partial uploads live. |
| `TRUST_PROXY` | empty | Empty: the client address is the socket address. `1`: behind one reverse proxy, use the **last** `X-Forwarded-For` entry (and `X-Forwarded-Host` for the origin check). `cloudflare`: use `CF-Connecting-IP` only. Any other value is ignored with a warning. |
| `COOKIE_SECURE` | off | `1`: the session cookie is `Secure` and named `__Host-dfsession` (needs HTTPS). |
| `PUBLIC_ORIGIN` | empty | Comma-separated list of the addresses DentFlow is opened at (e.g. `https://dentflow.example.com`). When set, a write's `Origin` must be in the list; when empty, it must match the request's host. |
| `MAX_UPLOAD_MB` | `200` | Size limit in MB for papers, documents and submissions (minimum 10). A missing or invalid value keeps the default. |
| `MAX_MEDIA_MB` | `1024` | Size limit in MB for marketing photos, videos and audio (minimum 50). |
| `BACKUP_CHECK_MS` | `300000` | How often (ms) the nightly-backup timer looks at the clock; kept between 100 ms and 1 h. For tests only. |
| `PIECE_IDLE_MS` | `60000` | A resumable upload piece that receives no bytes for this long (ms) is cut off so it can resume; kept between 1 s and 10 min. For tests only. |
| `REQUIRE_EXISTING_DB` | off | `1`: refuse to start if `dentflow.db` is missing or has no users table. `start.bat`, `start.sh` and the test-copy start files set it. |
| `SESSION_COOKIE` | `dfsession` | Name of the session cookie (the demo uses `dfsession_demo`, the test copy `dfsession_test`). |
| `DENTFLOW_TEST` | off | `1`: test copy. No email, no backups, a TEST COPY strip on every page. Set by `start-test-1.2.bat`. |
| `DENTFLOW_ALLOW_AFTER_MOVE` | off | `1`: start even though `DATA_DIR/MOVED-TO-CLOUD.txt` exists (Stage 2 only). |
