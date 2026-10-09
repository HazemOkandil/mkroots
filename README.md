# DentFlow

DentFlow is your company's own operations system: every department works inside its own space, nothing leaves the company network, and the coordinator and CEO see everything.

It runs on one ordinary computer in your office. Everyone else uses it from their browser or phone over the office Wi-Fi/LAN. It does not use Claude, Base44 or any cloud service, and it has no monthly cost.

---

## 1. What you need

- One computer that stays on during working hours (a normal office PC, Windows or Mac, is fine). This is the "server".
- **Node.js** installed on that computer. It is free: download the **LTS** version from https://nodejs.org and install it with the default options. (Node.js 22.13 or newer is required; `install.bat` installs or upgrades it for you.)
- Everyone else only needs a browser (Chrome, Edge, Safari) on the same network.

## 2. The one-click way (Windows 10/11)

1. Extract `dentflow.zip` into a permanent folder, e.g. `C:\DentFlow`.
2. Double-click **`install.bat`**. It installs or upgrades Node.js if needed (click *Yes* if Windows asks), sets DentFlow to start whenever you sign in to this computer, opens the firewall for your team, and starts the system. Your browser opens on the sign-in page.
   - Opening the firewall needs administrator rights, so Windows asks *"Do you want to allow this app to make changes?"* — click **Yes** (on an account without admin rights, ask your IT person to type the admin password). The port is opened for **private** (office) networks only; if teammates still cannot connect, set this network to *Private* in Windows Settings → Network.
3. After the first time, DentFlow starts by itself **when this Windows user signs in** (not before — see section 7 for a server nobody signs into). If it is ever closed, double-click `start.bat`.

Mac/Linux: run `sh install.sh` from a terminal in the folder (it installs or upgrades Node.js if needed).

If you prefer to do each step yourself, or `install.bat` cannot install Node.js on your machine, follow the manual steps below.

## 2b. Start it manually (2 minutes)

1. Copy the whole `dentflow` folder somewhere permanent on the server computer, for example `C:\DentFlow` or `Documents/DentFlow`.
2. Open the folder and double-click **`start.bat`** (Windows) or run **`./start.sh`** (Mac/Linux, from a terminal).
3. A black window opens and shows two addresses:
   - `http://localhost:8080` — for use on the server computer itself
   - `http://192.168.x.x:8080` — **share this one with your team** (it is the server's address on your network)
4. Keep that window open. Closing it stops the system for everyone. (See "Run automatically" below.)

Want to look around first? Double-click **`try-demo.bat`** (or `sh try-demo.sh`) instead. It starts DentFlow with sample projects, a demo CEO, demo leads and members, in a separate `data-demo` folder, at **http://localhost:8090** — a different port, so it can run next to your real DentFlow on 8080. Your real data is untouched. Demo users all use the password `demo1234`, e.g. `design.lead@dentflow.local`, `designer@dentflow.local`, `site.lead@dentflow.local`, `site.engineer@dentflow.local`, `ceo@dentflow.local`.

## 3. First sign-in

On first start DentFlow creates one coordinator (admin) account:

- Email: `admin@dentflow.local`
- Password: `admin1234`

You will be asked to choose your own password immediately. Then:

1. **Setup → Submission tasks** — for each department, list the standard things they must submit on every project. Design already has: 2D Layout, 3D Model, Mood Board, MEP Submission. Ask each department for their own list (site survey, device test report, delivery note, installation checklist…) and add them here. These become the verified checklist inside every project of that department.
2. **Setup → People** — add everyone. Each person gets a role and a department. They sign in with their email and a temporary password you give them, and must choose their own password before anything else works.
3. **Setup → Departments** — rename departments or add new ones if your structure is different.
4. **Setup → Branding** — type your company name, upload your logo (PNG with a transparent background looks best) and a wide photo of one of your projects for the sign-in page.
5. Open a department and create its first projects (project name, doctor, details). Staff never type project names themselves; they pick from projects you (or their lead) created.

## Where DentFlow should run (read this first)

DentFlow is one server that everyone opens in a browser. The server must be **on and reachable all day**. That rules out a laptop that travels. Two options:

- **Cloud server (recommended for MK Roots).** Always on, datacenter power, reachable from the office, from sites and from the coordinator's laptop anywhere. A small server costs roughly €6–20 a month depending on provider and plan (prices changed twice in 2026 — check before ordering). Setup script and steps: `server-setup/README.txt`.
- **An office PC that never leaves and never turns off.** Free, but it stops for everyone during power or internet cuts, and reaching it from outside needs a VPN.

Either way, turn on **Setup → Backup** so a full copy is saved every night to a second place.

## Putting it on every computer

Nothing is installed on staff computers. Put the address in `for-each-computer/address.txt`, copy that folder to a USB stick, and on each computer double-click `add-dentflow-to-this-computer.bat` — it adds an **MK Roots DentFlow** icon that opens like a program. Phones: open the address, then *Add to Home screen*.

## 4. How roles work

| Role | Sees | Can do |
|---|---|---|
| **Coordinator (admin)** | Everything, including the Overview, activity feed, login activity and file-access alerts | Everything: people, departments and their tools, email, backups |
| **CEO** | Every department (the Overview only if you allow it in Setup → Access) | Verify, set timelines, share documents |
| **Department lead** | Only their own department | Create projects in it, **verify or return** submissions, answer requests sent to the department, resolve problems |
| **Member** | Only their own department | Sign onto projects, submit work with a signature, update progress, upload papers, send requests, report problems |

Departments are isolated: a designer cannot open the Site department, its projects, its papers or its requests. The only way work crosses departments is a **request**, which the receiving department's lead (or a person you tagged) has to accept.

## Departments and their tools

The seven departments are Design, Site Engineers, Installation Engineers, Marketing, Sales, Accounting, and Admin & Reception. In **Setup → Departments & tools**, tick which tools each department gets: Projects, Submissions, Levels & timelines, Papers, Requests, Problems, Calls & visits, Documents, Team. People only ever see their own department's tools.

## Accounting (Phase 1 of the ERP module)

The Accounting screens (Journal, Chart of accounts, Trial balance, Profit & loss, and the Finance tab on every project) are in **Arabic, right-to-left** — matching how the accountant actually works. Every other part of DentFlow stays in English. Numbers are written with Western digits (123), which is standard for Egyptian business software; tell me if you'd rather have Eastern Arabic numerals (١٢٣).

The Accounting department has an **Accounting** tool with four screens: **Journal**, **Chart of accounts**, **Trial balance** and **Profit & loss**. The chart of accounts is loaded exactly from the accountant's specification (numbers, Arabic names and nature unchanged). Every DentFlow project is automatically a cost center, plus one fixed cost center for the Medical Devices sector.

- Accountants write journal entries; the entry must balance, can only use detail accounts, and accounts marked for a sector or project must name one. The system refuses anything else.
- An entry is a **draft** until the accounting lead or the coordinator **verifies and posts** it — nobody can post their own, not even the coordinator or CEO. Only posted entries count in reports. Posted entries are voided, never edited.
- An account in the chart of accounts that already has posted entries cannot be deactivated; DentFlow refuses.
- Every project drawer has a **Finance** tab showing revenue, costs and net for that project from posted entries only.
- Phases 2–4 (purchasing, sales cycle documents, serial numbers, maintenance alerts) build on this — see *MK Roots - ERP Accounting Breakdown.docx*.

## Finance board (an app inside DentFlow)

Coordinator, CEO and the Accounting department get a **Finance** link in the menu (and a banner on the Accounting tab). It opens its own full-screen app with its own look: a live board built from the **posted** ledger.

- **Overview:** net result with a hero chart (income vs expenses; bars or a drawn line; last 7 days, 4 weeks, 12 weeks or 12 months; whole company, the Medical Devices sector, or any single project), income / expenses / cash with the change against the previous period, a deck of account cards (bank, cash box, customers owe you, you owe suppliers), project budgets, where income comes from and where money goes, gross margin, ledger activity, a "needs attention" list, and recent entries. Hover a bar for exact figures.
- **Project board:** every DentFlow project as a cost center with revenue, costs, margin, deposits held and what the client still owes. The coordinator or accounting lead sets a **budget**; the bar shows costs against it and a marker shows **site progress** from DentFlow, so you can see when spending runs ahead of the work.
- **Journal, chart of accounts, trial balance, profit & loss** are the same working screens, inside the finance shell.
- **Arabic or English** (switch at the bottom of the menu; the accountant starts in Arabic) and **two themes**: MK Roots gold, or Neon.
- Only posted (verified) entries count. Drafts never move a number.

`try-demo` loads a year-shaped set of sample entries so the board is alive. Your real data starts empty.

## Marketing (Content)

The Marketing department's **Content** tool has three parts:

- **Project pipeline** — every project from Design, Site and Installation appears automatically with a **capture plan**: the photos Marketing wants, who must take them, and whether they are done. Cards show site progress, content progress, shots waiting for review, missed *before* photos, and whether the doctor has given **permission to publish**.
- **Trading · devices** — the devices Marketing promotes, with photos and videos each. Stock is typed in by hand until the ERP purchasing module is connected.
- **Podcast** — episodes with a status (idea → scheduled → recorded → editing → published) and their recordings.

How the follow-up works: when a project is created, Design, Site and Installation get **Photo requests** (a tab, and a Photos tab inside the project). When the coordinator adds a level with dates to a Site project, *before*, *during* and *after* shots are requested for it. If work starts on a level while its *before* photo is missing, Marketing and the site team are alerted straight away; when a level reaches 100% the *after* photo is requested; when a project is Delivered, a walkthrough video is added for Marketing. Engineers upload from their phone; Marketing **approves or asks for a reshoot** with a note.

Marketing sees other departments' projects only as a read-only pipeline: name, doctor, phase, site levels and progress, and the names and status of deliverables. Never papers, submissions, problems or requests.

Videos: up to 1 GB each by default. Uploads show a progress bar. Previews of photos and videos are logged in the activity feed; **downloads also notify the coordinator**.

## Email (your company mail server)

**Setup → Email**, for a cPanel mailbox: open that mailbox in cPanel → **Email Accounts → Connect Devices**, and copy the **Secure SSL/TLS Settings** shown there for the outgoing server name — it's usually not simply `mail.yourdomain.com`. Port 465 with SSL/TLS is cPanel's default; 587 with STARTTLS also works. If the test email fails mentioning a certificate, tick *Allow an unverified certificate*. Set **Company email domain** (e.g. `mk-roots.com`) so every new account must use a company address.

## Login activity and file alerts

**Login activity** shows every sign-in, sign-out and wrong password with device and address, and who is signed in right now (you can sign any device out). After 8 wrong passwords in 15 minutes an account is locked for 15 minutes and you are alerted. Every time anyone opens or downloads any file, you get a notification (and an email, if you tick *File access* in Setup → Email).

Files that could run code inside a browser (web pages such as `.html`, and `.svg` drawings) are never opened in DentFlow: clicking them **downloads** the file instead of previewing it. Photos, PDFs and videos preview as usual.

## 5. Daily use, by department

**Every project** has: an overview (details, doctor, phase Brief → In progress → Review → Delivered, and the signatures of everyone working on it), a Submissions checklist, Levels, Papers, Problems and Requests.

- **Signing onto a project.** A member opens the project and draws their signature. The coordinator, CEO and lead are notified. The signature shows on the project card so you can see at a glance who is on it.
- **Submissions (the checklist).** A member submits a task (e.g. 3D Model) with details, an optional file and their signature. The box shows a gold dot: *awaiting verification*. It only becomes a full gold check when the lead, coordinator or CEO **verifies** it after checking the real work. A lead can instead **return** it with a note, and the member submits again. Nobody can verify their own submission — that includes the coordinator and the CEO. The overview counts these per project as *Added* (awaiting) and *Done* (verified).
- **Levels (Site and similar).** The coordinator or CEO adds the levels of a project with a start and end date. Engineers move the slider to update the percentage. Each level shows a timeline bar and turns red when it passes its end date unfinished.
- **Papers.** Members upload PDFs, photos, permits and site papers to a project. The lead, coordinator and CEO are notified.
- **Documents.** The coordinator or CEO shares vendor lists and resources with one department or with everyone. **Every view and every download is recorded** in the activity feed with the person's name and time.
- **Requests.** Any department asks another for something, optionally tagging a specific person and setting urgency (Low → Critical). The receiving lead and tagged person are notified; they accept, mark done, or decline with a reason; the requester is told.
- **Problems.** Anyone reports a problem on a project or department with an urgency meter, optionally escalating it to another department. The coordinator, CEO and the leads involved are notified until it is resolved.
- **Notifications.** The bell shows everything addressed to you. The page also refreshes itself when something new arrives.
- **Activity feed** (coordinator; also the CEO if you tick *Also let the CEO see them* in Setup → Access). Who did what, when. Tick *Document access only* to see just who opened or downloaded which document.

## Fonts and internet

The screens use two typefaces (Cormorant Garamond and Manrope) that load from Google Fonts when the browser has internet. Without internet they fall back to Georgia and Segoe UI automatically — everything still works, it just looks a little plainer.

## 6. Where the data lives and how to back it up

Everything is inside the **`data`** folder next to `server.js`:

- `data/dentflow.db` — the database (projects, submissions, signatures, requests, users…)
- `data/uploads/` — every uploaded file
- `data/upload-partials/` — big files (over 50 MB) that are still on their way up, in pieces. They are not needed in a backup, and anything left there for a day is cleared by DentFlow itself

**Backup = copy the `data` folder** somewhere safe (an external drive, a network share, OneDrive/Google Drive folder). Do it daily or weekly with a scheduled copy. To restore, put the folder back and start DentFlow.

Nothing is sent outside your network. Passwords are stored hashed (scrypt), never in plain text.

## 7. Run automatically (Windows)

`install.bat` already does this for you: it puts a DentFlow shortcut in the Startup folder of the Windows user who ran it. To do it by hand:

1. Press `Win + R`, type `shell:startup`, press Enter.
2. Right-click `start.bat` → *Create shortcut*, and move that shortcut into the folder that opened.

DentFlow then starts whenever **that user signs in** to the computer — not when the computer is switched on and sitting at the sign-in screen. For a server that nobody logs into, use Task Scheduler: *Create Basic Task → When the computer starts → Start a program →* browse to `start.bat`.

## 8. Reaching it from other computers

If teammates cannot open the `http://192.168.x.x:8080` address:

- Make sure they are on the same network (office Wi-Fi/LAN, not mobile data).
- Allow DentFlow through the Windows firewall: `install.bat` does this (click *Yes* when Windows asks). Otherwise, when you first run `start.bat` Windows usually asks — click *Allow access* (private networks). If you missed it: *Windows Security → Firewall → Allow an app through firewall → Node.js*. Make sure Windows calls the office network *Private*, not *Public*.
- The address can change if the server gets a new IP from the router. Ask your IT person to give the server a fixed (static) IP, or reserve its address in the router.

**Access from outside the office** (home, site visits): the simplest safe options are your company VPN, or a tunnel service such as Cloudflare Tunnel or Tailscale pointed at port 8080. Do not open port 8080 directly on the internet router.

## 9. Changing the port

If port 8080 is taken, start with another port:

- Windows: open `start.bat` in Notepad and add the line `set "PORT=8081"` just above the `node …` line (keep the quotes exactly like that). If you used `install.bat`, run it again with that port so the firewall matches: open a command prompt in the folder and type `set "PORT=8081"` then `install.bat`.
- Mac/Linux: `PORT=8081 sh start.sh`

(8090 is used by the demo, so pick another number such as 8081.)

## 10. Forgot the coordinator password?

On the server computer, open a terminal/command prompt in the DentFlow folder and run:

```
node reset-password.js admin@dentflow.local NewPassword123
```

Works for any user's email. They will be asked to choose a new password at sign-in.

## 11. Troubleshooting

- **"Port 8080 is already in use"** — DentFlow is probably already running in another window. Close one, or change the port (section 9).
- **The window closes immediately** — Node.js is not installed, or an old version. Double-click `install.bat` (it installs or upgrades it), or install the LTS from https://nodejs.org (22.13 or newer), then run `start.bat` again. The window now tells you which of the two it is.
- **A file will not upload** — files are limited to 200 MB each.
- **I want to start over** — stop DentFlow, rename or delete the `data` folder, start again. A fresh admin account is created.

---

## For your IT person

- Single process: `node server.js`. No npm packages, no build step. Node.js ≥ 22.13 (uses the built-in `node:sqlite` without a flag).
- Files: `server.js` (API + static hosting), `public/` (front-end), `reset-password.js`, `data/` (SQLite DB in WAL mode + uploads).
- Environment: `PORT` (default 8080; `try-demo` uses 8090), `HOST` (default 0.0.0.0), `DATA_DIR` (default `./data`), `TRUST_PROXY=1` behind a reverse proxy, `MAX_MEDIA_MB` (default 1024).
- Windows autostart = a shortcut to `start.bat` in the installing user's Startup folder (runs at that user's sign-in). Firewall = inbound rule "DentFlow", TCP `PORT`, private profile, added elevated by `install.bat`.
- Auth: cookie sessions (HttpOnly, SameSite=Lax, 14 days), scrypt password hashes. Serve behind a reverse proxy (nginx/Caddy) with TLS if exposed beyond the LAN.
- Every write goes through role checks server-side; the front-end only hides what the API refuses anyway.
