# Stage 2 runbook: moving DentFlow from the laptop to the cloud server

Status: ready to use once the Stage 2 spec
(`docs/specs/2026-10-07-stage-2-cloud-and-stage-3-two-step-design.md`) is approved and version 1.3
is built and tested. The spec explains **why**; this runbook says **what to do, who does it, how to
check it, and where to stop or go back**.

Every step comes from the go-live rehearsal (WAL copy tests, proxy tests, Access-expiry simulation,
the snapshot tool) and from the independent check of those findings. Where the two disagreed, this
runbook follows the checked, corrected version.

---

## 0. Before you start

### 0.1 Roles

| Role | Who | Does |
|---|---|---|
| **OWNER** | MK Roots owner and DentFlow coordinator | Signs up for and pays every account; types all passwords and codes; clicks in the Cloudflare, Hetzner and Backblaze dashboards; sends staff messages; decides GO, NO-GO and rollback |
| **IT** | The person who runs server commands | Runs the commands; guides the OWNER in dashboards; never keeps the OWNER's passwords |
| **PILOT-D** | One office lead, on a desktop | First real user at cut-over |
| **PILOT-P** | One site engineer, on a phone using mobile data | First real phone user at cut-over |

### 0.2 Words used

- **CHECK:** the result you must see before going on.
- **STOP:** do not go on. Fix the cause, or follow the rollback named there.
- **ROLLBACK POINT:** from here on, going back means the rollback named there.
- `<LIKE-THIS>`: a value from the values sheet (0.3). Type the real value when running the command.
- "Laptop PowerShell" means Windows PowerShell on the laptop. "Server" means an SSH session on the
  cloud server as user `admin`.

### 0.3 Values sheet

Fill this in once and keep it in the owner's password manager, not in chat, email or tickets.

| Value | Example form | Filled in at |
|---|---|---|
| `NEW-DOMAIN` | the domain bought at Cloudflare | P3 |
| `TEAM` | Zero Trust team name (`<TEAM>.cloudflareaccess.com`) | P4 |
| `SERVER-IP` | the server's public IPv4 address | B2 |
| `OFFICE-IP`, `IT-IP` | public addresses that may use SSH until T+7 | P14 |
| `OWNER-EMAIL`, `IT-EMAIL`, `PILOT-D-EMAIL`, `PILOT-P-EMAIL` | @mkroots.net addresses (IT's may be external) | P8, P15 |
| `ACCESS-AUD`, `TEST-AUD` | the "Application Audience (AUD) tag" of the DentFlow and DentFlow test apps | C4 |
| `BUCKET` | Backblaze bucket name | P6 |
| `ZOHO-SMTP-HOST` | `smtppro.zoho.com` (organisation mailboxes, .com data centre) | P9 |
| Secrets (password manager only, never on screen-shares) | tunnel token, service-token ID and secret, Healthchecks ping URLs, B2 keys, backup encryption passwords | C5, C6, P7, I4 |

### 0.4 Rules for every step

1. **Never copy `dentflow.db` on its own.** Recent changes live in `dentflow.db-wal`. A copy of the
   `.db` alone looked complete in tests (integrity "ok") but was missing rows. Database copies are
   made only with `dbcheck.js snapshot`.
2. **On the server, delete database files by their exact names** (`dentflow.db`, `dentflow.db-wal`,
   `dentflow.db-shm`). A wildcard such as `dentflow.db*` does not work inside the locked data folder.
   A stale `-wal` left next to a new database makes SQLite show the wrong data, and integrity still
   says "ok".
3. **On the server, every command that opens the database runs as the `dentflow` user**
   (`sudo -u dentflow …`). Run as root, it can leave files that DentFlow cannot open.
4. In Windows PowerShell, use `curl.exe`, not `curl`, which is a different command there.
5. On the laptop, start DentFlow by **double-clicking in Explorer**, never from a terminal window,
   so it keeps running when the terminal closes.
6. Do not paste the tunnel token, passwords, keys or Healthchecks URLs into chat, email, tickets or
   screenshots.

### 0.5 Gates

| Gate | When | Must be true |
|---|---|---|
| **Gate 0** | Before phase R (real data) | The lawyer's written answer on PDPL (spec §10), with its required steps done or scheduled in writing. 1.3 runs on the laptop. Phase S passed |
| **Gate 1** | T−1 at 18:00 | Everything in G1 (after phase K) |
| **Gate 2 = GO** | T0 + 90 min | The GO list in X13 |
| **Exit** | T+7 | Spec §12.1 |

### 0.6 Timeline

| When | What |
|---|---|
| As early as possible, no later than the day Stage 1 goes live (T−14 or earlier) | P: accounts, lawyer, staff sheet, server availability |
| T−10 | B: server built; B6 packs the 1.3 release (not yet on the laptop) |
| T−9 | C: Cloudflare set up |
| T−8 | I: server software installed |
| T−7 to T−6 | S: smoke tests and security review on the demo copy. K1: first staff message |
| T−7 (Thursday, after hours) | 1.3 installed on the laptop (P12), once 1.2 has run 7 days with no open blocker. It then runs Sunday to Wednesday, 4 working days, before Gate 1 |
| T−5 to T−4 | R: dress rehearsal with a real copy (needs Gate 0) |
| T−2 | K5: "check your password" message |
| T−1, 18:00 | G1: Gate 1 decision |
| **T0 = Thursday 18:00** | X: cut-over. GO/NO-GO at 19:30 |
| T0 evening to T+3 | M: new desktop icons and phone icons. Help desk Sunday (T+3) 09:00–13:00 |
| T+7 | D: switch to "enforce", close SSH, remove the demo copy |
| T+14 | "Moved" page off; Stage 3 planning |
| T+30 | Rollback window closes |

If 1.3 is a separate build from 1.2, T0 is at least 14 days after Stage 1 went live (Stage 1 live on
a Thursday at T−14): 1.2 runs for 7 days, then 1.3 for at least 3 working days. If 1.2 already
contains the 1.3 changes, skip P12; T0 can then be as early as 7 days after Stage 1 if phases B to R
fit.

---

## P. Preparation (from Stage 1 go-live or earlier, to T−10; P12 at T−7)

**P1 — OWNER — Lawyer (Gate 0).** Send the questions in spec §10, with the "what DentFlow holds" and
"who would process it" paragraphs, to the lawyer in writing. Note the date.
CHECK: a written answer arrives before T−5.
STOP: no answer by T−6 means phase R and T0 move later. Phases B, C, I and S go ahead with demo data only.

**P2 — OWNER — Cloudflare account.** Sign up at `dash.cloudflare.com` with your own @mkroots.net
mailbox. Turn on two-step login (My Profile → Authentication). Save the recovery codes in the password
manager and on the key sheet. Invite IT (Manage Account → Members → Invite, role Administrator); IT
turns on their own two-step login.

**P3 — OWNER — Domain.** Cloudflare → Domain Registration → Register Domains. Choose a short name that
is clearly MK Roots, preferably `.com`, and not one letter away from mkroots.net. Pay.
CHECK: status Active, auto-renew on, registrar lock on. Write it down as `NEW-DOMAIN`.

**P4 — OWNER — Zero Trust.** Cloudflare → Zero Trust. Choose a team name (`TEAM`), the Free plan, and
add a payment card (nothing is charged on Free).
CHECK: the Zero Trust dashboard opens.

**P5 — OWNER — Hetzner.** Sign up at `accounts.hetzner.com`. Complete the identity check and any
prepayment; this can take days. Turn on two-step login. In the Cloud console create the project
"DentFlow" and invite IT as **Member**. Check which 8 GB plans can be ordered today in Falkenstein or
Nuremberg (Germany) and write them down.
STOP: if no 8 GB plan in Germany can be ordered by T−14, the OWNER decides as described in spec §13.

**P6 — OWNER — Backblaze** (if spec §7 or its minimum §7.8 is approved). Sign up at `backblaze.com`.
On the sign-up page choose region **EU Central**; it cannot be changed later. Turn on two-step login.
Then: Buckets → Create a Bucket. Name it `BUCKET` (it must be unique worldwide; add a few digits),
set it **Private**, Object Lock **Enable**. Open the bucket's settings:
- Object Lock → Default retention: **Compliance**, **30 days**.
- Lifecycle Settings → custom rules: prefix `db/hourly/`: hide after 35 days, delete 1 day after
  hiding. Prefix `db/daily/`: hide after 400 days, delete 1 day after hiding. Prefix `files/`: no rule.
  Cancel unfinished large files after 7 days.
CHECK: the bucket page shows Object Lock "Enabled" with "Compliance, 30 days".

**P7 — OWNER — Healthchecks.io.** Sign up (free). Invite IT to the project. Create these checks
(name / period / grace): `dentflow-health` 5 min / 10 min; `offsite-db` 1 hour / 1 hour;
`offsite-files` 1 day / 6 hours; `restore-test` 31 days / 2 days; `onedrive-weekly` 7 days / 3 days.
Email alerts go to OWNER and IT. Save each ping URL in the password manager.

**P8 — OWNER — People (in DentFlow on the laptop).**
1. Setup → People: change the coordinator account's email from `admin@dentflow.local` to your own
   @mkroots.net mailbox. Sign out, then sign in with it.
2. Setup → Email: company email domain = `mkroots.net`.
3. Make the **staff sheet**, one row per active DentFlow account: name; DentFlow email; is it a real
   @mkroots.net Zoho mailbox that only this person reads (Y/N); can they read it on every device they
   use (Y/N); devices (office PC name, phone Android or iPhone, laptop); Zoho Mail app on the phone
   (Y/N). Fix any shared, personal or `@dentflow.local` address in Setup → People now. No account is
   shared.
4. Count the active people.
CHECK: 50 or fewer (Zero Trust Free).
STOP: more than 50 needs the OWNER's decision on a paid plan.

**P9 — OWNER — Zoho.**
1. Zoho Mail Admin Console → Spam Control → Allowlist: add the email `noreply@notify.cloudflare.com`.
2. Choose the mailbox DentFlow sends from (for example a dedicated `dentflow@mkroots.net` user, or an
   alias on a paid seat). Confirm in the admin console that this mailbox's plan allows SMTP access;
   Zoho's free plan does not.
3. If that mailbox uses Zoho two-step login, create an app-specific password (Zoho Accounts →
   Security → App Passwords) and keep it in the password manager.
4. SMTP host: `smtppro.zoho.com` for organisation mailboxes in Zoho's .com data centre (mkroots.net's
   mail goes to `mx.zoho.com`). `smtp.zoho.com` is only for personal Zoho accounts.

**P10 — OWNER — Router.** Reserve the laptop's address `192.168.100.136` in the router (a DHCP
reservation) until T+30. The laptop is the rollback target.

**P11 — OWNER — Measure uploads and upload speed.** Laptop PowerShell (this only reads):
```powershell
$u = Get-ChildItem C:\Users\MK\Desktop\dentflow\data\uploads -Recurse -File | Measure-Object Length -Sum
'{0} files, {1:N1} GB' -f $u.Count, ($u.Sum/1GB)
```
Run a speed test on the office connection and note the upload speed in Mbit/s.
- Transfer hours = GB × 8000 ÷ (Mbit/s × 3600) × 1.2.
- Server disk needed = 2 × GB + 30. For example, the 80 GB plan fits up to 25 GB of uploads and the
  160 GB plan up to 65 GB. Above that, the OWNER orders a bigger plan or a Volume (spec 6.4).

**P12 — OWNER + IT — 1.3 on the laptop** (skip if 1.2 already contains the 1.3 changes). At T−7
(Thursday) after working hours, and only once 1.2 has run 7 days with no open blocker (Stage 1 rule).
Use exactly the package checked in B6:
1. Close the black DentFlow window: press Ctrl+C, answer Y, close the window.
   CHECK: `Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue` prints nothing.
2. Make a safe backup. Laptop PowerShell, with the new version extracted to
   `C:\Users\MK\Downloads\dentflow`:
   ```powershell
   New-Item -ItemType Directory -Force C:\DentFlow-backup-pre-1.3 | Out-Null
   cd C:\Users\MK\Desktop\dentflow
   node --disable-warning=ExperimentalWarning C:\Users\MK\Downloads\dentflow\server-setup\dbcheck.js snapshot data C:\DentFlow-backup-pre-1.3\dentflow.db --out C:\DentFlow-backup-pre-1.3\report.txt
   robocopy data\uploads C:\DentFlow-backup-pre-1.3\uploads /E
   robocopy data\branding C:\DentFlow-backup-pre-1.3\branding /E
   ```
   CHECK: `report.txt` shows `integrity: ok`, `missing=0` and `RESULT: OK`, and both `robocopy`
   lines end without errors.
3. Copy the new files in, as in `UPDATE-HOW-TO.txt`. Start DentFlow by double-clicking `start.bat` in
   Explorer.
   CHECK: Setup shows version 1.3.x. `node --version` shows v24. Sign in, and the newest Activity entry
   is there.

**P13 — IT and OWNER — SSH keys.** Two keys are needed, because the data copies (R3, X5) and the
rollback downloads (R2) run on the laptop, where the data is.
1. On IT's PC: `ssh-keygen -t ed25519 -C "dentflow-admin-it"`, with a passphrase.
2. On the laptop, in Laptop PowerShell (Windows has the `ssh`, `scp` and `ssh-keygen` commands
   built in): `ssh-keygen -t ed25519 -C "dentflow-admin-laptop"`, with a passphrase the OWNER keeps in
   the password manager.
Each sends only the **public** key (`id_ed25519.pub`) to the OWNER, who adds both in the Hetzner
console under Security → SSH keys. Private keys never leave their computers. The laptop key is removed
at T+30 (L4).

**P14 — OWNER — Addresses.** From the office network, look up the office's public address (for
example on whatismyip.com) and write it down as `OFFICE-IP`. IT does the same for `IT-IP`. If the
office address changes from time to time, write that down: an SSH lock-out is then fixed in the
Hetzner console.

**P15 — OWNER — Date and people.** Fix T0 (a Thursday). Choose PILOT-D and PILOT-P and book the
Sunday (T+3) help desk.

---

## B. Build the server base (T−10)

**B1 — OWNER — Hetzner Cloud Firewall.** Project DentFlow → Firewalls → Create Firewall named
`dentflow-fw`. Inbound: **one** rule, TCP port 22, sources `<OFFICE-IP>/32` and `<IT-IP>/32`. No other
inbound rule, ever. Outbound: no rules, which means everything outgoing is allowed.

**B2 — OWNER — Create the server.** Servers → Add Server.
- Location: Falkenstein or Nuremberg (Germany).
- Image: Ubuntu 24.04.
- Type: the 8 GB plan chosen in P5 and P11.
- Networking: public IPv4 and IPv6.
- SSH keys: both keys from P13 (IT's and the laptop's).
- Firewalls: `dentflow-fw`.
- Backups: **on**.
- Name: `dentflow-1`.

Write down the IPv4 address as `SERVER-IP`.

**B3 — IT — First login, admin user, SSH lock-down.** On IT's PC: `ssh root@<SERVER-IP>`. Then on
the server:
```bash
adduser --gecos "" admin          # choose a sudo password; keep it in IT's password manager
usermod -aG sudo admin
install -d -m 700 -o admin -g admin /home/admin/.ssh
install -m 600 -o admin -g admin /root/.ssh/authorized_keys /home/admin/.ssh/authorized_keys
cat > /etc/ssh/sshd_config.d/10-dentflow.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
AllowUsers admin
EOF
sshd -t && systemctl reload ssh
```
The file is named `10-…` so that it is read before Ubuntu's own `50-cloud-init.conf`. For SSH
settings, the first value read wins.
CHECK: in a **second** window, `ssh admin@<SERVER-IP>` works and `sudo -v` accepts the password.
Also from the laptop (in the office): `ssh admin@<SERVER-IP> exit` works.
STOP: if the second login fails, fix it from the still-open root window (or the Hetzner console).
Never close the root window first.

**B4 — IT — Updates.**
```bash
sudo apt-get update && sudo apt-get -y full-upgrade && sudo reboot
```

**B5 — IT — Check the base.** Log in again.
```bash
timedatectl | grep -E 'synchronized|Time zone'
free -g | head -2
df -h /
```
CHECK: "System clock synchronized: yes"; total memory 7 GB or more; disk size as ordered.

**B6 — OWNER — Release package.** Laptop PowerShell. It packs the 1.3 program as delivered by the
builder and extracted to `C:\Users\MK\Downloads\dentflow` (P12 installs the very same folder on the
laptop at T−7), without data, so the server and the laptop get exactly the same build. If 1.2 already
contains the 1.3 changes (no P12), use `C:\Users\MK\Desktop` instead of `C:\Users\MK\Downloads` in the
`tar` and `VERSION` lines, which packs the live program.
```powershell
New-Item -ItemType Directory -Force C:\DentFlow-move | Out-Null
tar -czf C:\DentFlow-move\dentflow-release.tgz --exclude=dentflow/data --exclude=dentflow/data-demo --exclude=dentflow/tests --exclude=dentflow/docs -C C:\Users\MK\Downloads dentflow
(Get-FileHash C:\DentFlow-move\dentflow-release.tgz).Hash.ToLower()
Get-Content C:\Users\MK\Downloads\dentflow\VERSION
```
Write down the hash and the version. Gate 1 later proves the laptop runs the same `server.js`.

**B7 — IT — Copy and check the package.** From the laptop (the package is there):
`scp C:\DentFlow-move\dentflow-release.tgz admin@<SERVER-IP>:~/`. Then on the server:
```bash
sha256sum ~/dentflow-release.tgz
mkdir -p ~/release && tar -xzf ~/dentflow-release.tgz -C ~/release
cat ~/release/dentflow/VERSION
grep -c $'\r' ~/release/dentflow/server-setup/*.sh
```
CHECK: the hash equals B6's; the version equals B6's; every `grep` line ends with `:0` (no Windows line
endings).
STOP: any difference means making the package again.

---

## C. Cloudflare set-up (T−9) — the OWNER clicks, IT guides

Menu names differ slightly in newer dashboards. Where known, the newer name is given in brackets.

**C1 — Zone settings** for `NEW-DOMAIN`, all before anyone uses the address (spec 5.15):
- Turn **off** (they are on by default): Speed → Speed Brain; Scrape Shield → Email Address
  Obfuscation; Analytics → Web Analytics → automatic setup for this site.
- Check they are **off**: Security → Bots → Bot Fight Mode; Speed → Rocket Loader, Early Hints,
  Cloudflare Fonts; Zaraz; Scrape Shield → Hotlink Protection; Caching → Always Online;
  Network → 0-RTT. Never switch on "I'm Under Attack".
- Caching → Cache Rules → create a rule "DentFlow no cache": hostname equals `app.<NEW-DOMAIN>` **or**
  hostname equals `test.<NEW-DOMAIN>`, action **Bypass cache**. Caching → Configuration → Browser
  Cache TTL: "Respect existing headers".
- SSL/TLS: Full; Edge Certificates → Always Use HTTPS on; Minimum TLS 1.2. HSTS stays off until T+7.
- Leave Browser Integrity Check and the Free Managed Ruleset on.

**C2 — DNS.** Add TXT `@` `v=spf1 -all` and TXT `_dmarc` `v=DMARC1; p=reject`. These say the domain
never sends email.
CHECK: there is no A or AAAA record for `app`, `test` or `ssh`.

**C3 — Login method.** Zero Trust → Settings → Authentication (Integrations → Identity providers):
One-time PIN is listed. Nothing else is needed.

**C4 — Service token, then Access applications** (Zero Trust → Access (Access controls)):
1. Service Auth → Service Tokens (Service credentials): **Create** `dentflow-health`, duration
   non-expiring. Copy the Client ID and Client Secret into the password manager; the secret is shown
   only once.
2. Applications → Add → **Self-hosted**, named **DentFlow**:
   - Domain `app.<NEW-DOMAIN>`, no path.
   - Session duration **7 days**.
   - Policy "Pilots": Action **Allow**, Include → Emails: `<OWNER-EMAIL>`, `<IT-EMAIL>`.
   - Settings: Instant Auth **on**; Cookies: SameSite **Lax**, HTTP Only **on**, Binding Cookie **on**.
   - Save, then write down the **Application Audience (AUD) tag** as `ACCESS-AUD`.
3. Add → Self-hosted, named **DentFlow test**: domain `test.<NEW-DOMAIN>`; session 24 hours; Allow
   Emails `<OWNER-EMAIL>`, `<IT-EMAIL>`; same cookie settings. Write down `TEST-AUD`.
4. Add → Self-hosted, named **DentFlow health**: domain `app.<NEW-DOMAIN>`, path `api/health`. Policy
   "Monitor": Action **Service Auth**, Include → Service Token `dentflow-health`.
5. Add → Self-hosted, named **DentFlow test health**: domain `test.<NEW-DOMAIN>`, path `api/health`,
   with the same "Monitor" policy.

**C5 — Tunnel.** Zero Trust → Networks → Tunnels → **Create a tunnel** → Cloudflared, named
`dentflow-hetzner`. On the "install connector" page choose Debian. Copy **only** the long token (the
text after `--token`, or after `service install`) into the password manager as "Tunnel token". **Do
not run the command shown on that page, anywhere.** Next → Public hostnames (Published application
routes):
- `app.<NEW-DOMAIN>`, service type **HTTP**, URL **`127.0.0.1:8080`**.
- `test.<NEW-DOMAIN>`, type HTTP, URL **`127.0.0.1:8090`**.
- For both: Additional application settings → HTTP Settings → **HTTP Host Header: empty**.

The Access applications (C4) were created first, so these addresses are protected from the first second.
CHECK: DNS shows `app` and `test` as proxied CNAMEs to `…cfargotunnel.com`.

**C6 — Alerts.** Cloudflare → Notifications → Add. If "Tunnel health alert" is offered, send it to
OWNER and IT.

**C7 — Code delivery test.** For this test only, add two staff mailboxes to the **DentFlow test**
policy. Each person opens `https://test.<NEW-DOMAIN>` on their phone and enters their email.
CHECK: the code arrives within 1 minute and not in spam, for all three mailboxes. After the code, a
Cloudflare error page (a tunnel error or "Bad gateway") is expected, because nothing runs yet. Remove the two mailboxes from the
policy again.

---

## I. Install the server software (T−8) — IT

**I1 — Installer.** On the server:
```bash
cd ~/release/dentflow
sudo bash server-setup/install-on-cloud-server.sh
```
It asks for the public address (`https://app.<NEW-DOMAIN>`), the team domain
(`<TEAM>.cloudflareaccess.com`), `ACCESS-AUD`, and the tunnel token. The OWNER pastes the token; it is
not shown on screen.
CHECK: the last lines say cloudflared is running and that the DentFlow service is "installed, not
started: no data yet (expected)".

**I2 — Demo copy (P5).**
```bash
sudo bash server-setup/install-on-cloud-server.sh --test-instance
```
It asks for `TEST-AUD`. It starts `dentflow-test` with demo data and prints the demo sign-in:
`admin@dentflow.local` / `admin1234` (changed at first sign-in); the demo users use `demo1234`. Only
OWNER and IT can pass the test gate.

**I3 — Checks.** On the server:
```bash
node --version                     # v24.x
cloudflared --version              # 2025.4.0 or newer
systemctl is-active cloudflared dentflow-test clamav-daemon clamav-freshclam   # active x4
systemctl is-enabled dentflow      # disabled (expected until T0)
curl -s http://127.0.0.1:8090/api/health        # {"ok":true,"version":"1.3..."}
sudo ss -tlnp
sudo ufw status verbose
sudo systemd-analyze security dentflow-test | tail -1
```
CHECK `ss`: only `sshd` listens on `0.0.0.0:22` and `[::]:22`. Everything else is on 127.0.0.x only:
node on `127.0.0.1:8090`, cloudflared on `127.0.0.1:2024x`, and systemd-resolved on `127.0.0.53:53`
and `127.0.0.54:53`, which is normal. CHECK `ufw`: incoming denied, only the SSH port allowed. Write
the `systemd-analyze` score into the server notes.

From IT's PC (outside), in PowerShell:
```powershell
curl.exe -m 5 http://<SERVER-IP>:8090/
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" https://test.<NEW-DOMAIN>/
```
CHECK: the first times out ("curl: (28)"). The second prints `302 https://<TEAM>.cloudflareaccess.com/…`,
never `200`. From a phone hotspot (a network that is not allow-listed), `ssh admin@<SERVER-IP>`
times out.
STOP: anything listening on `0.0.0.0` other than sshd, or a `200` from outside.

**I4 — Off-site backups** (if spec §7 or §7.8 is approved).
1. Server key that cannot delete. In the B2 web console the OWNER generates a **Master Application
   Key**. On IT's PC, IT installs the official B2 command-line tool and runs:
   ```powershell
   b2 account authorize        # the OWNER types the master key ID and key
   b2 key create --bucket <BUCKET> dentflow-server listBuckets,listFiles,readFiles,writeFiles
   b2 account clear
   ```
   (Older tool versions: `b2 authorize-account`, `b2 create-key`, `b2 clear-account`.) The OWNER
   stores the new key ID and key in the password manager, then **regenerates the master key** in the
   web console, so the one typed on IT's PC no longer works.
2. On the server: `sudo bash ~/release/dentflow/server-setup/setup-backups.sh`. It asks for
   `BUCKET`, the server key ID and key (hidden), and the Healthchecks ping URLs for `offsite-db`,
   `offsite-files` and `restore-test`. It then shows the two **backup encryption passwords once**. The
   OWNER copies them into the password manager and writes them on the key sheet, then types `SAVED`.
   CHECK: "Self-test: wrote and read back a test object — OK". The jobs say they will wait until
   DentFlow has data.

**I5 — Monitoring.**
```bash
sudo bash ~/release/dentflow/server-setup/setup-monitoring.sh --url https://test.<NEW-DOMAIN>/api/health
```
It asks for the `dentflow-health` ping URL and the service-token ID and secret.
CHECK: Healthchecks shows `dentflow-health` as **up** within 10 minutes.
Alert test: `sudo systemctl stop dentflow-test`.
CHECK: OWNER and IT get an alert email within 15 minutes. Then `sudo systemctl start dentflow-test`.

**I6 — Reboot test.** `sudo reboot`, wait 2 minutes, log in again:
```bash
systemctl is-active cloudflared dentflow-test clamav-daemon
```
CHECK: active ×3, and `https://test.<NEW-DOMAIN>` works after the code.

---

## S. Smoke tests and security review on the demo copy (T−7 to T−6)

**S0 — IT — Regression suite on the server's Node.** It runs on a throw-away demo copy on port 8099,
started exactly as the Stage 1 test harness does (demo data, test mode, no emails, no backups), so the
demo copy at `test.<NEW-DOMAIN>` is not touched. From the laptop:
`scp -r C:\Users\MK\Desktop\dentflow\tests admin@<SERVER-IP>:~/`. Then on the server:
```bash
QA_DATA=$(mktemp -d)
cd ~/release/dentflow
DATA_DIR=$QA_DATA PORT=8099 HOST=127.0.0.1 TZ=Africa/Cairo DENTFLOW_TEST=1 SESSION_COOKIE=dfsession_demo node --disable-warning=ExperimentalWarning server.js --demo > ~/qa-server.log 2>&1 &
QA_PID=$!
sleep 5
cd ~/tests/qa && rm -f server-issues.jsonl
for f in 0*.mjs 1*.mjs; do QA_BASE=http://127.0.0.1:8099 SESSION_COOKIE=dfsession_demo node "$f"; done 2>&1 | tee ~/qa-run.txt
grep -c '^FAIL' ~/qa-run.txt
grep -c '"5xx"' server-issues.jsonl 2>/dev/null || echo 0
kill $QA_PID; rm -rf "$QA_DATA"
```
CHECK: both counts print `0`.

Then the OWNER and IT work through this list at `https://test.<NEW-DOMAIN>`. Tick each line.
**STOP on any failure:** fix it, then re-test that line.

| # | Test | CHECK |
|---|---|---|
| S1 | Open the address on a desktop | Cloudflare code page; the code arrives within 1 minute; then the DentFlow sign-in page. In the browser's developer tools (Network tab) there is no request to `fonts.googleapis.com` |
| S2 | Sign in as the demo coordinator; choose a new password when asked | It works (this POST proves the cross-site check passes through the tunnel). Developer tools → Application → Cookies: a cookie starting with `__Host-dfsession` with Secure and HttpOnly ticked |
| S3 | On the server: `curl -sI http://127.0.0.1:8090/` plus one font, one `.js`, one `.svg` and the manifest URL | The headers show `text/html` with `Content-Security-Policy-Report-Only`, `font/woff2`, `text/javascript`, `image/svg+xml`, `application/manifest+json`, and `X-Content-Type-Options: nosniff` on each |
| S4 | With the console open, visit every screen in English and Arabic, on desktop and on a phone, as coordinator, a lead, a member, Accounting (Finance board) and Marketing | Zero CSP messages and zero 404s. On the server, `sudo journalctl -u dentflow-test --since -2h \| grep -c 'CSP report'` gives 0 |
| S5 | Uploads. Make test files on the laptop (the folder `C:\DentFlow-move` exists there since B6): `$f=[IO.File]::Create('C:\DentFlow-move\test-150mb.zip'); $f.SetLength(150MB); $f.Close()` and `test-250mb.zip` (250MB). Upload: a real 5 MB PDF; the 150 MB zip as a paper; a large video with no people in it (for example a screen recording, 500 MB to 1 GB) to Marketing; the 250 MB zip as a paper | The PDF opens. The 150 MB zip and the video upload (in pieces) and download or play. The 250 MB zip is refused **before** sending, with the 200 MB limit message |
| S6 | Resume: during the video upload, switch the PC's Wi-Fi off for 20 seconds, then on | The upload pauses and carries on by itself; the file is complete |
| S7 | Phone on mobile data: upload a 60 MB video | It arrives and plays |
| S8 | Setup → Security → "Test scanning" | "Caught and quarantined". The coordinator gets the security notification |
| S9 | Gate expiry. Set the DentFlow test app's session to **15 minutes**. Wait 16 minutes, then click around | The page reloads to the code screen. No "Failed to fetch" |
| S10 | Again after expiry, but first start typing in a form | A bar "Your weekly secure sign-in has expired" with "Sign in again (opens a new tab)". After signing in in that tab and pressing Save in the first tab, the save works and the typed text is kept. Then set the session back to 24 hours |
| S11 | Revoke: Zero Trust → Users (Team & Resources → Users) → OWNER → Revoke session, then click in DentFlow | Same behaviour as S9 |
| S12 | Android (Chrome) and iPhone (Safari), on mobile data: sign in, then Add to Home screen, close, reopen | The icon shows the DentFlow name and logo and opens without a sign-in loop. On iPhone, sign in once more inside the icon. If the icon or name is missing, add the Bypass app for the four icon paths (spec 5.4) and repeat |
| S13 | Login activity | The phone's real public address appears (compare with whatismyip on the phone) |
| S14 | Setup → Email on the demo copy: host `<ZOHO-SMTP-HOST>`, port **587**, security **STARTTLS**, user and From = the sender mailbox, the (app-specific) password, strict certificate check on. Save, then "Send test email" | It arrives. Choosing port 465 shows the Hetzner warning |
| S15 | Email link. Change the demo coordinator's email to `<OWNER-EMAIL>`. As a demo member, report a problem on a project. On a phone signed out of the gate, open the email link | After the code screen it lands on that project's Problems tab |
| S16 | Setup → Backup → Run now | It answers at once. The result appears within a minute, and the file name uses Cairo time |
| S16b | Setup → Security (the new tab) | Shows scanning on and today's virus-list date |
| S17 | Security review (spec 8.4, items 1–8). From a network that is not allow-listed, IT runs `nmap -Pn -p- <SERVER-IP>` and `nmap -6 -Pn -p- <server IPv6>` | All ports filtered (22 too, from that network). Every other item as listed in the spec. Results written into the server notes |
| S18 | Throughout S1–S17, Cloudflare → Analytics for the zone | No 502 or 524 errors |

Optional external test (spec 8.4): add the tester's email to the **DentFlow test** policy for the
testing window. Use demo data only.

---

## R. Dress rehearsal with a real copy (T−5 to T−4) — needs Gate 0

ROLLBACK POINT: nothing in phase R affects staff. The laptop stays live and staff keep working on it.

**R1 — OWNER — Gate 0 check.** The lawyer's written answer is in hand.
STOP: if not, skip phase R and move T0.

**R2 — OWNER — Snapshot of the live laptop.** DentFlow keeps running: the snapshot opens the database
read-only and is safe while it is in use. Laptop PowerShell:
```powershell
cd C:\Users\MK\Desktop\dentflow
node --disable-warning=ExperimentalWarning server-setup\dbcheck.js snapshot data C:\DentFlow-move\rehearsal.db --out C:\DentFlow-move\rehearsal-report.txt
Select-String -Path C:\DentFlow-move\rehearsal-report.txt -Pattern '^(integrity|files|RESULT)'
```
CHECK: `integrity: ok`, `missing=0`, `RESULT: OK`.

**R3 — IT — Copy the uploads in advance (the long part).** On the server first: `df -h /`.
CHECK: free space is at least 2 × the uploads size from P11.
Then, on the laptop, copy with WinSCP (SFTP, user `admin`, the laptop's key from P13): local `C:\Users\MK\Desktop\dentflow\data\uploads` to
remote `/home/admin/move/uploads`, and `data\branding` to `/home/admin/move/branding`, with "preserve
timestamp" on. Write down the GB, the start and end times, and the real speed.
Command-line alternative: `scp -r C:\Users\MK\Desktop\dentflow\data\uploads C:\Users\MK\Desktop\dentflow\data\branding admin@<SERVER-IP>:move/`.
Also copy the snapshot: `scp C:\DentFlow-move\rehearsal.db C:\DentFlow-move\rehearsal-report.txt admin@<SERVER-IP>:move/`.

**R4 — IT — Put the copy in place, as a test copy.** On the server:
```bash
sudo mkdir -p /etc/systemd/system/dentflow.service.d
printf '[Service]\nEnvironment=DENTFLOW_TEST=1\n' | sudo tee /etc/systemd/system/dentflow.service.d/rehearsal.conf
sudo systemctl daemon-reload
sudo systemctl stop dentflow
sudo rm -f /opt/dentflow/data/dentflow.db /opt/dentflow/data/dentflow.db-wal /opt/dentflow/data/dentflow.db-shm
sudo ls -la /opt/dentflow/data
sudo install -o dentflow -g dentflow -m 600 ~/move/rehearsal.db /opt/dentflow/data/dentflow.db
sudo rsync -a --remove-source-files ~/move/uploads/ /opt/dentflow/data/uploads/
sudo rsync -a ~/move/branding/ /opt/dentflow/data/branding/
sudo chown -R dentflow:dentflow /opt/dentflow/data
sudo find /opt/dentflow/data -type d -exec chmod 700 {} +
sudo find /opt/dentflow/data -type f -exec chmod 600 {} +
sudo find /opt/dentflow/data ! -user dentflow
cd /opt/dentflow/app && sudo -u dentflow node server-setup/dbcheck.js report /opt/dentflow/data/dentflow.db /opt/dentflow/data | tee ~/move/rehearsal-server-report.txt
node /opt/dentflow/app/server-setup/dbcheck.js compare ~/move/rehearsal-report.txt ~/move/rehearsal-server-report.txt
```
CHECK: `ls` lists no `dentflow.db*` before the install line. The `find … ! -user dentflow` line prints
nothing. The server report ends `RESULT: OK` and `compare` ends **ALL SAME**.
STOP: if it is not ALL SAME, the copy procedure has a fault. Find it before going on, because the same
procedure is used at T0.

`DENTFLOW_TEST=1` makes this copy send no emails, make no in-app backups and show a "TEST COPY" strip.

**R5 — IT — Start it.**
```bash
sudo touch /opt/dentflow/REHEARSAL-MARKER
sudo systemctl start dentflow
sudo journalctl -u dentflow -n 40 --no-pager
```
CHECK: "DentFlow is running", time zone Africa/Cairo, the cloud settings listed, no error trace.

**R6 — OWNER — Look, but do not work in it.** At `https://app.<NEW-DOMAIN>` (only OWNER and IT can
pass), sign in with your own account. Open 3 projects, 1 PDF and 1 video. Compare figures that do not
change during the day, such as last month's trial balance and P&L, with the laptop.
CHECK: identical. Open Setup → Email and Setup → Backup: the folder and the address are shown as
"set by the server".

**R7 — IT + OWNER — Off-site copy and full restore drill with the printed keys** (spec 7.6).
1. On the server:
   ```bash
   sudo systemctl start dentflow-offsite-db.service
   sudo systemctl start dentflow-offsite-files.service
   systemctl status dentflow-offsite-db.service dentflow-offsite-files.service --no-pager | grep -E 'Active|OK|FAIL'
   ```
   The files job uploads every file once; from a data centre this is quick. These copies are real
   data under B2's 30-day lock, which is why phase R needs Gate 0.
2. On the **laptop** (not the server), IT installs rclone (`winget install --id Rclone.Rclone -e`), then
   runs `rclone config` and creates:
   - `b2raw`: type b2, with a **read-only** key the OWNER creates now in the B2 web console (Add a New
     Application Key, bucket `BUCKET`, Read Only). Keep it: the weekly OneDrive copy uses it (D-T+3).
   - `b2crypt`: type crypt, remote `b2raw:<BUCKET>`, filename encryption **off**, directory name
     encryption **false**, password and password2 typed **from the printed key sheet** (choose "type in
     my own password").
3. Restore and check:
   ```powershell
   New-Item -ItemType Directory -Force C:\DentFlow-drill | Out-Null
   rclone lsf -R b2crypt:db/hourly | Select-Object -Last 1
   rclone copyto "b2crypt:db/hourly/<path shown above>" C:\DentFlow-drill\drill.db.gz
   node -e "require('fs').createReadStream('C:/DentFlow-drill/drill.db.gz').pipe(require('zlib').createGunzip()).pipe(require('fs').createWriteStream('C:/DentFlow-drill/drill.db'))"
   cd C:\Users\MK\Desktop\dentflow
   node --disable-warning=ExperimentalWarning server-setup\dbcheck.js report C:\DentFlow-drill\drill.db --out C:\DentFlow-drill\drill-report.txt
   node server-setup\dbcheck.js compare C:\DentFlow-move\rehearsal-report.txt C:\DentFlow-drill\drill-report.txt --db-only --ignore sessions,logins,activity,notifications,settings
   ```
   CHECK: **ALL SAME**. (The ignored tables changed when the OWNER signed in to the rehearsal copy in
   R6; every business table must match.)
4. Pick three file names from `rclone lsf b2crypt:files/uploads | Select-Object -First 3`, then for each:
   `rclone copy b2crypt:files/uploads/<name> C:\DentFlow-drill\` and compare
   `(Get-FileHash C:\DentFlow-drill\<name>).Hash` with
   `(Get-FileHash C:\Users\MK\Desktop\dentflow\data\uploads\<name>).Hash`.
   CHECK: equal.
5. Clean up: `Remove-Item -Recurse C:\DentFlow-drill` and `rclone config delete b2crypt`. Keep
   `b2raw` (read-only, needed later).
STOP: if the printed keys cannot decrypt, the key sheet is wrong. Make a new one before going on.

**R8 — IT — Rollback rehearsal (R2 dry run, about 45 minutes).**
1. Make a test change on the rehearsal copy: as OWNER, create a request titled "Rollback test" and
   attach a small file.
2. On the server: `sudo systemctl stop dentflow`, then run rollback blocks 2 and 3 (section
   "Rollback", R2) **with `REHEARSAL-MARKER` in place of `CUTOVER-MARKER`**. Download as in block 4,
   but into a separate folder:
   `New-Item -ItemType Directory -Force C:\DentFlow-rollback-test | Out-Null`, then
   `scp "admin@<SERVER-IP>:rollback*" C:\DentFlow-rollback-test\`. Check the hash as there.
3. On the laptop, make a separate test copy. **Never touch the live folder.**
   ```powershell
   New-Item -ItemType Directory -Force C:\DentFlow-rollback-test\data | Out-Null
   robocopy C:\Users\MK\Desktop\dentflow C:\DentFlow-rollback-test\app /E /XD data data-demo tests docs
   Copy-Item C:\DentFlow-rollback-test\rollback.db C:\DentFlow-rollback-test\data\dentflow.db
   tar -xf C:\DentFlow-rollback-test\rollback-files.tar -C C:\DentFlow-rollback-test\data
   cd C:\DentFlow-rollback-test\app
   $env:DATA_DIR='C:\DentFlow-rollback-test\data'; $env:PORT='8091'; $env:HOST='127.0.0.1'; $env:SESSION_COOKIE='dfsession_rbtest'; $env:DENTFLOW_TEST='1'
   node --disable-warning=ExperimentalWarning server.js
   ```
4. Open `http://localhost:8091` on the laptop and sign in.
   CHECK: the "Rollback test" request exists and its file opens. Older files show as missing in this
   test copy; that is expected, because only the new files were copied. Press Ctrl+C, then
   `Remove-Item -Recurse C:\DentFlow-rollback-test`.
5. Write down how long R2-1 to R2-4 took.

**R9 — Timings.** Write down: snapshot, the copy speed from R3, placement, checks and start. The target
is freeze-to-reopen within 2 hours at T0. If the files expected by T0 (uploads per day × days since
R3) would take more than 30 minutes at the measured speed, repeat the R3 copy for the new files on
T−1 (using the X5 method).

**R10 — IT — Clean up, keeping the copied files.**
```bash
sudo systemctl stop dentflow
sudo find /opt/dentflow/data/uploads /opt/dentflow/data/branding -type f -newer /opt/dentflow/REHEARSAL-MARKER -delete
sudo rm -f /opt/dentflow/data/dentflow.db /opt/dentflow/data/dentflow.db-wal /opt/dentflow/data/dentflow.db-shm
sudo rm -f /opt/dentflow/REHEARSAL-MARKER /etc/systemd/system/dentflow.service.d/rehearsal.conf
sudo systemctl daemon-reload
sudo sh -c 'rm -f /opt/dentflow/backups/rollback-*'
rm -f ~/move/rehearsal.db ~/rollback.db ~/rollback-report.txt ~/rollback-files.tar
sudo ls /opt/dentflow/data/uploads | wc -l
systemctl is-enabled dentflow
```
CHECK: the count equals the laptop's file count from P11, give or take files uploaded since. The
service is `disabled` and stopped: no one can type into it before T0, and it would refuse to start
without data anyway. The Access policy stays OWNER and IT only.

---

## K. Staff readiness (T−7 to T−1) — OWNER

**K1 — T−7: first message**, in Arabic and English (Appendix A.1).

**K2 — Device inventory sheet:** every office PC (name, user, done?) and every phone (owner, Android
or iPhone, done?). Take it from the staff sheet (P8).

**K3 — Two USB sticks:**
- `for-each-computer\` with `address.txt` = `https://app.<NEW-DOMAIN>` and the new `dentflow.ico`
  (from 1.2).
- `for-each-computer-ROLLBACK\` with `address.txt` = `http://192.168.100.136:8080`.

**K4 — Pilots briefed:** PILOT-D and PILOT-P are free from 19:10 to 19:30 on T0.

**K5 — T−2: "check your password"** (Appendix A.2). DentFlow sessions last 14 days, so many people
have not typed their password for weeks, and everyone types it once after the move. Eight wrong tries
lock an account for 15 minutes.

**K6 — T−1:** if R9 said so, copy the new files to the server now (X5 method, without the database).

## G1. Gate 1 (T−1, 18:00) — OWNER decides, IT advises

All of these must be true. Otherwise T0 moves.
- [ ] Phases I and S fully ticked; the security review is recorded.
- [ ] Phase R gave ALL SAME and RESULT: OK. The restore drill with the printed keys passed. The rollback rehearsal worked.
  Timings fit.
- [ ] The off-site jobs and the alert test (I5) work. Hetzner Backups are on. The key sheet is printed
  and stored.
- [ ] The staff sheet is complete (every account is a real @mkroots.net mailbox; 50 or fewer people),
  and K1 and K5 were sent.
- [ ] The laptop runs 1.3 with no open problem (3 working days or more), and its `VERSION` and
  `server.js` hash equal the server's:
  `(Get-FileHash C:\Users\MK\Desktop\dentflow\server.js).Hash.ToLower()` on the laptop and
  `sha256sum /opt/dentflow/app/server.js` on the server.
- [ ] Both USB sticks are ready. The router reservation is in place.

---

## X. Cut-over (T0 = Thursday 18:00)

| Time | # | Who | Step |
|---|---|---|---|
| 17:45 | X0 | OWNER | On the laptop, screenshot: the trial balance totals, the Overview tiles, the 5 newest Activity entries, and Login activity. Send the "closing at 18:00" message (A.3) |
| 18:00 | X1 | OWNER | **Freeze.** In the black DentFlow window press Ctrl+C, answer Y, close it. Close any other DentFlow window (demo or test copies) |
| 18:02 | X2 | OWNER | Prove it is stopped (below) |
| 18:04 | X3 | OWNER | Make sure the laptop cannot start DentFlow again (below) |
| 18:08 | X4 | OWNER | Snapshot and proof that the frozen files did not change (below) |
| 18:12 | X5 | IT + OWNER | Copy only the files not yet on the server (below) |
| ~18:30 | X6–X8 | IT | Put the data in place and compare (below) |
| ~18:45 | X9–X10 | IT | Mark the cut-over time, then first start |
| ~18:50 | X11 | OWNER | Checks and settings on the cloud |
| ~19:10 | X12 | Pilots | First real use |
| 19:30 | X13 | OWNER | **GO / NO-GO** |

**X2 — Laptop PowerShell:**
```powershell
Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId, CommandLine
```
CHECK: the first prints nothing. The second shows no `server.js` from `C:\Users\MK\Desktop\dentflow`.

**X3 — Laptop PowerShell:**
```powershell
Set-Content -Path C:\Users\MK\Desktop\dentflow\data\MOVED-TO-CLOUD.txt -Value "https://app.<NEW-DOMAIN>" -Encoding ascii
New-Item -ItemType Directory -Force C:\DentFlow-move\removed | Out-Null
Move-Item "$([Environment]::GetFolderPath('Startup'))\DentFlow.lnk" C:\DentFlow-move\removed\ -ErrorAction SilentlyContinue
Get-ChildItem 'C:\Users\*\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup\*DentFlow*','C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\*DentFlow*' -ErrorAction SilentlyContinue
Get-ScheduledTask | Where-Object { $_.TaskName -like '*DentFlow*' }
cd C:\Users\MK\Desktop\dentflow
Rename-Item start.bat start.bat.MOVED-TO-CLOUD
Rename-Item install.bat install.bat.MOVED-TO-CLOUD
Rename-Item try-demo.bat try-demo.bat.MOVED-TO-CLOUD
```
CHECK: the two `Get-…` lines print nothing. If they do, move or disable what they show. From now on,
anything that starts DentFlow on the laptop only prints "DentFlow has moved to …" and stops; the data
is never opened. (Only `show-moved-page.bat`, L2, keeps a "moved" page running.)

**X4 — Laptop PowerShell:**
```powershell
cd C:\Users\MK\Desktop\dentflow
(Get-FileHash data\dentflow.db).Hash | Out-File -Encoding utf8 C:\DentFlow-move\frozen-before.txt
node --disable-warning=ExperimentalWarning server-setup\dbcheck.js snapshot data C:\DentFlow-move\final.db --out C:\DentFlow-move\final-report.txt
(Get-FileHash data\dentflow.db).Hash | Out-File -Encoding utf8 C:\DentFlow-move\frozen-after.txt
Compare-Object (Get-Content C:\DentFlow-move\frozen-before.txt) (Get-Content C:\DentFlow-move\frozen-after.txt)
Select-String -Path C:\DentFlow-move\final-report.txt -Pattern '^(sha256|integrity|files|RESULT)'
```
CHECK: `Compare-Object` prints nothing (the database file is untouched, so the laptop stays a perfect
rollback copy). Only `dentflow.db` is compared: the read-only open may leave a new, empty
`dentflow.db-wal` or `-shm` next to it, which is harmless. `integrity: ok`; `missing=0`; `RESULT: OK`.
STOP: otherwise go to **R1** (nothing has changed yet).

**X5 — Copy the new files.**
1. IT, on the server: `sudo ls -1 /opt/dentflow/data/uploads > ~/move/present-uploads.txt`
2. Laptop PowerShell:
   ```powershell
   scp admin@<SERVER-IP>:move/present-uploads.txt C:\DentFlow-move\
   $have = [System.Collections.Generic.HashSet[string]]::new([string[]](Get-Content C:\DentFlow-move\present-uploads.txt))
   New-Item -ItemType Directory -Force C:\DentFlow-move\delta\uploads, C:\DentFlow-move\delta\branding | Out-Null
   Get-ChildItem C:\Users\MK\Desktop\dentflow\data\uploads -File | Where-Object { -not $have.Contains($_.Name) } | Copy-Item -Destination C:\DentFlow-move\delta\uploads
   Copy-Item C:\Users\MK\Desktop\dentflow\data\branding\* C:\DentFlow-move\delta\branding -ErrorAction SilentlyContinue
   Get-ChildItem C:\DentFlow-move\delta -Recurse -File | Measure-Object Length -Sum
   tar -cf C:\DentFlow-move\delta.tar -C C:\DentFlow-move\delta uploads branding
   scp C:\DentFlow-move\delta.tar C:\DentFlow-move\final.db C:\DentFlow-move\final-report.txt admin@<SERVER-IP>:move/
   ```
   Uploads are stored flat (one folder), so comparing names is exact. If anything were missed, X8's
   `missing=` would show it.

**X6 — IT — Check the copy arrived intact.**
```bash
cd ~/move
sha256sum final.db
grep '^sha256' final-report.txt
```
CHECK: the same value.
STOP: if not, copy `final.db` again.

ROLLBACK POINT: from X7 until GO, going back means **R1**.

**X7 — IT — Put the data in place.**
```bash
sudo systemctl stop dentflow
sudo rm -f /opt/dentflow/data/dentflow.db /opt/dentflow/data/dentflow.db-wal /opt/dentflow/data/dentflow.db-shm
sudo ls -la /opt/dentflow/data
sudo install -o dentflow -g dentflow -m 600 ~/move/final.db /opt/dentflow/data/dentflow.db
sudo tar -xf ~/move/delta.tar -C /opt/dentflow/data
sudo chown -R dentflow:dentflow /opt/dentflow/data
sudo find /opt/dentflow/data -type d -exec chmod 700 {} +
sudo find /opt/dentflow/data -type f -exec chmod 600 {} +
sudo find /opt/dentflow/data ! -user dentflow
```
CHECK: no `dentflow.db*` is listed before the `install` line (**mandatory**). The last line prints
nothing.

**X8 — IT — Compare before the first start.**
```bash
cd /opt/dentflow/app && sudo -u dentflow node server-setup/dbcheck.js report /opt/dentflow/data/dentflow.db /opt/dentflow/data | tee ~/move/final-server-report.txt
node /opt/dentflow/app/server-setup/dbcheck.js compare ~/move/final-report.txt ~/move/final-server-report.txt
```
CHECK: **ALL SAME**, and the server report shows `missing=0` and ends `RESULT: OK`. The report also
lists the Stage 1 clean-up flag among the settings, so the clean-up will not run again.
STOP: anything else is NO-GO; go to **R1**. Never start DentFlow on the cloud while this is not ALL SAME.

**X9 — IT — Mark the cut-over time** (after the copy and ownership fix, immediately before the first
start; the rollback uses it to find files added on the cloud):
```bash
sudo touch /opt/dentflow/CUTOVER-MARKER
```

**X10 — IT — First start.**
```bash
sudo systemctl enable --now dentflow
sudo journalctl -u dentflow -n 40 --no-pager
curl -s http://127.0.0.1:8080/api/health
sudo bash /opt/dentflow/app/server-setup/setup-monitoring.sh --url https://app.<NEW-DOMAIN>/api/health
sudo systemctl start dentflow-offsite-db.service
sudo systemctl start --no-block dentflow-offsite-files.service
```
CHECK: "DentFlow is running", "Africa/Cairo", no error trace; `{"ok":true,…}`; the
`dentflow-offsite-db` run ends OK.

**X11 — OWNER — At `https://app.<NEW-DOMAIN>`** (only OWNER and IT can pass the gate):
1. Sign in with your own account. Compare with the 17:45 screenshots: trial balance totals, Overview
   tiles, the 5 newest Activity entries.
   CHECK: identical.
2. Setup → Email: host `<ZOHO-SMTP-HOST>`, port **587**, security **STARTTLS**, user and From = the
   sender mailbox, its (app-specific) password, strict check on. Save, then **Send test email** to
   yourself.
   CHECK: it arrives. The "address for links in emails" shows `https://app.<NEW-DOMAIN>` (set by the
   server).
3. Setup → Backup: folder `/opt/dentflow/backups` (set by the server), 02:00, keep 30, "copy uploaded
   files: off". Press **Run now**.
   CHECK: within a minute, "database saved". The off-site line shows OK with the time from X10.
4. Login activity → **Sign out everyone else**. The old office sessions cannot be used on the new
   address anyway; this clears the list.

**X12 — OWNER + pilots.** Add `<PILOT-D-EMAIL>` and `<PILOT-P-EMAIL>` to the DentFlow Access policy.
Each pilot opens the address, enters the email code, then their DentFlow password, and makes one
harmless real entry: a request titled "Move test", with one photo under 20 MB. PILOT-P does this on a
phone using mobile data.
CHECK: the coordinator receives both the in-app notification and the email; the photo shows "Checking…"
and then opens.

**X13 — GO / NO-GO (19:30). The OWNER decides.** GO only if **all** of these hold:
- [ ] X8 printed ALL SAME, `missing=0` and `RESULT: OK`.
- [ ] The journal is clean (`sudo journalctl -u dentflow --since -2h | grep -iE 'error|fail'` shows
  nothing unexplained).
- [ ] The OWNER's checks match the screenshots.
- [ ] The pilots' entries worked on a desktop and on a phone.
- [ ] The test email arrived.
- [ ] The in-app backup and the off-site database copy show OK.

**GO:**
1. In the DentFlow Access app, replace the policy's Include with **Emails ending in `@mkroots.net`**,
   and keep `<IT-EMAIL>` if it is not @mkroots.net.
2. Send the "We are live" message (A.4).
3. Optional: start the "moved" page on the laptop (L2).
4. Start phase M.

ROLLBACK POINT: from GO onward, going back means **R2**.

**NO-GO:** go to **R1**.

---

## M. New desktop icons and phone icons (T0 evening to T+3)

**M1 — IT — Office PCs** (inventory sheet in hand). On each PC, from the USB stick with the **new**
`address.txt`, double-click `for-each-computer\add-dentflow-to-this-computer.bat`. It replaces the "MK
Roots DentFlow" desktop icon. Also:
- unpin old DentFlow pins from the taskbar and the Start menu (they keep the old address);
- remove old entries in `edge://apps`;
- delete old DentFlow bookmarks.

Open the new icon with the person, who enters the code and their password. Tick the sheet.

**M2 — Each person — Phones** (help desk on Sunday):
1. Delete the old DentFlow home-screen icon.
2. Open `https://app.<NEW-DOMAIN>` in Chrome (Android) or Safari (iPhone), enter the email code,
   then the DentFlow password.
3. Add to Home screen.
4. **iPhone:** open the new icon and sign in once more (home-screen apps keep their own sign-in).

Tick the sheet.

**M3 — Laptops used at home:** the same as M1, from the USB stick.

**M4 — T+3, end of the help desk:** every row on the sheet is ticked. Login activity shows that every
active person has signed in on the cloud. The OWNER chases anyone missing.

## L. Retiring the laptop server

**L1 — T0 (done in X3).** On T+3, check again: no Startup shortcut; no scheduled task;
`start.bat.MOVED-TO-CLOUD` still renamed; `Get-NetTCPConnection -LocalPort 8080 -State Listen` shows
only the moved page (if running).

**L2 — Optional "moved" page, T0 to T+14.** Double-click
`C:\Users\MK\Desktop\dentflow\server-setup\windows\show-moved-page.bat` in Explorer. Anyone opening the
old address sees "DentFlow has moved to https://app.<NEW-DOMAIN>". The database is never opened.

**L3 — T+14:** close the moved-page window.

**L4 — T+30, the rollback window closes:**
1. In an administrator PowerShell: `netsh advfirewall firewall delete rule name=DentFlow`.
2. Keep the frozen data in an encrypted archive: install 7-Zip from 7-zip.org, right-click
   `C:\Users\MK\Desktop\dentflow\data` → 7-Zip → Add to archive → format 7z, encryption AES-256, with
   a password the OWNER keeps in the password manager. Store the archive with the OneDrive backups.
   The OWNER then decides whether to delete the plain `data` folder from the laptop.
3. The router reservation can go.
4. IT removes the laptop's key (the line ending `dentflow-admin-laptop`) from
   `/home/admin/.ssh/authorized_keys` on the server, and the OWNER removes it in the Hetzner console.
5. After this, R2 is no longer possible. Recovery is from the backups (spec §7).

---

## D. After go-live

**Rule until T+30:** any DentFlow update installed on the server (spec 6.8) is also copied into the
laptop's program folder `C:\Users\MK\Desktop\dentflow` (program files only, never `data`), and its
package is kept in `C:\DentFlow-move\releases\`. R2 block 5 depends on it.

**T0 night (IT, from home):**
- [ ] Setup → Backup shows today's "database saved".
- [ ] `sudo journalctl -u dentflow --since -6h | grep -iE 'error|fail'` shows nothing new.
- [ ] `df -h /` is below 70 %.
- [ ] Healthchecks is all green.

**T+1, Friday (IT):**
- [ ] The 02:00 backup and the 03:00 files copy show OK.
- [ ] One-time virus scan of the files copied from the laptop:
  ```bash
  sudo clamdscan --fdpass --multiscan --infected /opt/dentflow/data/uploads /opt/dentflow/data/branding | tee ~/move/clamscan-migrated.txt
  ```
  CHECK: "Infected files: 0". If any are found, nothing is deleted automatically: the OWNER looks at
  them with IT, and IT marks them in DentFlow.

**T+3, Sunday (OWNER):**
- [ ] Help desk 09:00–13:00; M4 completed.
- [ ] Laptop check (L1).
- [ ] Weekly OneDrive copy, on the laptop (spec 7.5), using the read-only `b2raw` remote from R7:
  ```powershell
  $rc = (Get-Command rclone).Source
  $arg = '/c ""' + $rc + '" copy b2raw:<BUCKET> "C:\Users\MK\OneDrive\DentFlow-backups\cloud" --exclude "db/hourly/**" --log-file "C:\Users\MK\OneDrive\DentFlow-backups\last-copy.log" --log-level NOTICE && curl.exe -fsS -m 10 <onedrive-weekly ping URL>"'
  $a = New-ScheduledTaskAction -Execute cmd.exe -Argument $arg
  $t = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 13:00
  $s = New-ScheduledTaskSettingsSet -StartWhenAvailable
  Register-ScheduledTask -TaskName 'DentFlow weekly backup copy' -Action $a -Trigger $t -Settings $s
  Start-ScheduledTask -TaskName 'DentFlow weekly backup copy'
  ```
  The doubled quote after `/c` is deliberate: `cmd.exe` removes the first and the last quote of the
  line, so without it the command breaks. The hourly database copies are left out on purpose (spec 7.5).
  CHECK: files appear under `DentFlow-backups\cloud` (`files\` and `db\daily\`, no `db\hourly\`), and
  Healthchecks `onedrive-weekly` turns green.

**T+3 to T+6, daily (OWNER, 5 minutes):**
- [ ] Healthchecks all green; Setup → Backup lines OK.
- [ ] Zoho spam folders checked for Cloudflare codes.
- [ ] Support questions noted.

**Daily (IT):** Cloudflare analytics show no 502 or 524 errors, and these counts are noted:
```bash
sudo journalctl -u dentflow --since -24h | grep -c 'CSP report'
sudo journalctl -u dentflow --since -24h | grep -c 'access-jwt:'
```

**T+7 (IT, with the OWNER for dashboard clicks):**
1. Run the restore test once by hand: `sudo systemctl start dentflow-restore-test.service`.
   CHECK: OK in Setup → Backup.
2. **CSP enforce:** if the week showed no `CSP report` lines, set `CSP_MODE=enforce` in
   `/etc/dentflow/dentflow.env` (reports caused by browser extensions are already filtered out). If no
   `access-jwt:` lines appeared, set `ACCESS_JWT=enforce`. Otherwise leave that one switch in its
   report/log mode, find the cause with IT, and repeat this check a week later.
   Then, after working hours, `sudo systemctl restart dentflow`, and click through every screen once.
   CHECK: no console errors.
3. **HSTS** on in Cloudflare (6 months, include subdomains, no preload).
4. **SSH through Access** (spec 8.2):
   1. Add the tunnel route `ssh.<NEW-DOMAIN>` → type SSH → `127.0.0.1:22`, and a self-hosted Access
      app "DentFlow SSH" (Allow `<IT-EMAIL>`, `<OWNER-EMAIL>`; session 24 h; **Binding Cookie off**).
   2. On IT's PC: `winget install --id Cloudflare.cloudflared -e`, then add to `~\.ssh\config`:
      ```
      Host dentflow
        HostName ssh.<NEW-DOMAIN>
        User admin
        ProxyCommand cloudflared access ssh --hostname %h
      ```
      For WinSCP: Advanced → Connection → Proxy → Local, command
      `cloudflared access ssh --hostname %host`.
   3. Do the same on the **laptop** (it needs this for rollback R2 until T+30), with the laptop's key.
      CHECK: `ssh dentflow` works from IT's PC **and** from the laptop.
   4. Only then: delete the port-22 rule in `dentflow-fw` (Hetzner), and on the server run
      `sudo ufw delete allow 22/tcp` (and any other SSH port the installer allowed).
   5. CHECK: `nmap -Pn -p- <SERVER-IP>` from anywhere shows **no** open port. The Hetzner web console
      remains the emergency way in.
5. Remove the demo copy: `sudo bash /opt/dentflow/app/server-setup/install-on-cloud-server.sh --remove-test-instance`.
   Delete the `test` route in the tunnel, the "DentFlow test" and "DentFlow test health" Access apps,
   and `test.<NEW-DOMAIN>` from the cache rule.
6. Delete the staging files:
   - on the server, `rm -rf ~/move/*.db ~/move/delta.tar ~/release ~/dentflow-release.tgz ~/tests`
     (keep the `.txt` reports);
   - on the laptop, `C:\DentFlow-move\final.db`, `delta.tar` and `delta\` (keep the reports and
     `removed\`).
7. Repeat the security review (spec 8.4) and record it. Check the Stage 2 exit criteria (spec §12.1).

**T+14:** L3 (moved page off). Plan Stage 3 (spec §9) if §12.1 has held for 7 days.

**T+30:** L4.

---

## Rollback

The OWNER decides; IT advises. Write down the time of the decision and the reason.

### R1 — Before GO (only OWNER, IT and the pilots have used the cloud) — about 15 minutes

| # | Who | Step |
|---|---|---|
| 1 | IT | `sudo systemctl disable --now dentflow` (if it was started). Remove the pilots from the Access policy. In Healthchecks, pause `dentflow-health` (the public check now fails on purpose) |
| 2 | OWNER | Prove the laptop data was never changed (block below) |
| 3 | OWNER | Undo the laptop lock-down (block below), then double-click `start.bat` **in Explorer** |
| 4 | OWNER | Sign in at `http://192.168.100.136:8080`. CHECK: the newest Activity equals the 17:45 screenshot |
| 5 | OWNER | Send "The move is postponed — use DentFlow as before" (A.6). Desktop icons have not been changed yet. Any PC already done in M gets the ROLLBACK USB |
| 6 | IT | Leave the cloud data in place for the investigation. The pilots' test entries there are discarded |

Step 2:
```powershell
cd C:\Users\MK\Desktop\dentflow
(Get-FileHash data\dentflow.db).Hash | Out-File -Encoding utf8 C:\DentFlow-move\frozen-r1.txt
Compare-Object (Get-Content C:\DentFlow-move\frozen-before.txt) (Get-Content C:\DentFlow-move\frozen-r1.txt)
```
CHECK: `Compare-Object` prints nothing, so there is nothing to merge.

Step 3:
```powershell
cd C:\Users\MK\Desktop\dentflow
Move-Item data\MOVED-TO-CLOUD.txt C:\DentFlow-move\removed\ -Force
Rename-Item start.bat.MOVED-TO-CLOUD start.bat
Rename-Item install.bat.MOVED-TO-CLOUD install.bat
Rename-Item try-demo.bat.MOVED-TO-CLOUD try-demo.bat
Move-Item C:\DentFlow-move\removed\DentFlow.lnk "$([Environment]::GetFolderPath('Startup'))\" -ErrorAction SilentlyContinue
```

### R2 — After GO (staff have written on the cloud) — about 50 minutes plus download time

**Possible until T+30 only.** Typical triggers:
- DentFlow unreachable for more than 30 minutes in working hours, with no fix in sight;
- data missing or wrong that cannot be fixed in place;
- staff blocked at the gate for more than a morning.

Nothing written on the cloud is lost.

**Which SSH address to use:** before T+7, `admin@<SERVER-IP>` as written below. From T+7 (port 22
closed, D T+7 step 4), replace `admin@<SERVER-IP>` with `dentflow` everywhere in this section: for
example `scp "dentflow:rollback*" C:\DentFlow-move\rollback\`. The laptop was set up for this at T+7.

| # | Time | Who | Step |
|---|---|---|---|
| 1 | 0–5 min | OWNER, IT | Send "pause" (A.5). IT: `sudo systemctl stop dentflow`. OWNER: set the DentFlow Access policy to `<OWNER-EMAIL>` and `<IT-EMAIL>` only |
| 2 | 5–10 | IT | Snapshot of the cloud (block 2) |
| 3 | 10–15 | IT | Pack the files added on the cloud (block 3) |
| 4 | 15 + download time (size ÷ office download speed) | IT, OWNER | Download and check (block 4) |
| 5 | +5 | IT | Same build on both (block 5) |
| 6 | +5 | OWNER | Put the cloud data in place on the laptop (block 6) |
| 7 | +5 | OWNER | Compare (block 7) |
| 8 | +10 | OWNER | Start the laptop (block 8) |
| 9 | +10 (in parallel) | IT | Office PCs: run the **ROLLBACK** USB stick's `add-dentflow-to-this-computer.bat`. Phones: use the old address on the office Wi-Fi. Remote staff have no access, as before the move |
| 10 | +5 | OWNER | Send "back at the old address" (A.6) |
| 11 | after | IT | Keep the cloud stopped and its data for the investigation (block 11) |

**Block 2 — server:**
```bash
STAMP=$(date +%Y%m%d-%H%M)
cd /opt/dentflow/app && sudo -u dentflow node server-setup/dbcheck.js snapshot /opt/dentflow/data /opt/dentflow/backups/rollback-$STAMP.db --out /opt/dentflow/backups/rollback-$STAMP-report.txt
sudo cp /opt/dentflow/backups/rollback-$STAMP.db /home/admin/rollback.db
sudo cp /opt/dentflow/backups/rollback-$STAMP-report.txt /home/admin/rollback-report.txt
sudo chown admin:admin /home/admin/rollback.db /home/admin/rollback-report.txt
grep -E '^(integrity|files|RESULT)' ~/rollback-report.txt
```
CHECK: `integrity: ok`, `missing=0`, `RESULT: OK`.

**Block 3 — server** (uploads **and** branding newer than the cut-over mark, including thumbnails made
later):
```bash
sudo sh -c 'cd /opt/dentflow/data && find uploads branding -type f -newer /opt/dentflow/CUTOVER-MARKER -print0 | tar --null -T - -cf /home/admin/rollback-files.tar'
sudo chown admin:admin /home/admin/rollback-files.tar
tar -tf ~/rollback-files.tar | wc -l
ls -lh ~/rollback-files.tar
```

**Only if Stage 3 (two-step codes) is already live:**
```bash
sudo install -o admin -m 600 /etc/dentflow/totp.key /home/admin/totp.key
```
On the laptop, after block 4:
```powershell
New-Item -ItemType Directory -Force C:\DentFlow-secrets | Out-Null
scp admin@<SERVER-IP>:totp.key C:\DentFlow-secrets\totp.key
```
Then run `rm ~/totp.key` on the server. 1.4's `start.bat` finds the key there by itself (spec 9.7).
Never put it inside the `dentflow` folder.

**Block 4 — laptop PowerShell:**
```powershell
New-Item -ItemType Directory -Force C:\DentFlow-move\rollback | Out-Null
scp "admin@<SERVER-IP>:rollback*" C:\DentFlow-move\rollback\
(Get-FileHash C:\DentFlow-move\rollback\rollback.db).Hash.ToLower()
Select-String -Path C:\DentFlow-move\rollback\rollback-report.txt -Pattern '^sha256'
```
CHECK: the two values are equal.

**Block 5:**
- Server: `sha256sum /opt/dentflow/app/server.js; cat /opt/dentflow/app/VERSION`
- Laptop: `(Get-FileHash C:\Users\MK\Desktop\dentflow\server.js).Hash.ToLower(); Get-Content C:\Users\MK\Desktop\dentflow\VERSION`

CHECK: equal.
STOP: if not, first put the cloud's version on the laptop, from the newest package in
`C:\DentFlow-move\releases\` (spec 6.8 step 6), or `C:\DentFlow-move\dentflow-release.tgz` if the server
was never updated after the move. Program files only, never `data`. Then repeat this block.

**Block 6 — laptop PowerShell.** First close the moved-page window if it is running.
```powershell
Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue
cd C:\Users\MK\Desktop\dentflow
New-Item -ItemType Directory -Force C:\DentFlow-move\laptop-frozen | Out-Null
Move-Item data\dentflow.db, data\dentflow.db-wal, data\dentflow.db-shm C:\DentFlow-move\laptop-frozen\ -ErrorAction SilentlyContinue
Get-ChildItem data\dentflow.db*
Copy-Item C:\DentFlow-move\rollback\rollback.db data\dentflow.db
tar -xf C:\DentFlow-move\rollback\rollback-files.tar -C data
Move-Item data\MOVED-TO-CLOUD.txt C:\DentFlow-move\removed\ -Force
```
CHECK: the first line prints nothing (port free). `Get-ChildItem data\dentflow.db*` prints nothing
before the copy: the frozen files are moved aside and **kept**, never deleted. A stale `-wal` next to
the new database would show old data.

**Block 7 — laptop PowerShell:**
```powershell
node --disable-warning=ExperimentalWarning server-setup\dbcheck.js report data\dentflow.db data --out C:\DentFlow-move\rollback\laptop-report.txt
node server-setup\dbcheck.js compare C:\DentFlow-move\rollback\rollback-report.txt C:\DentFlow-move\rollback\laptop-report.txt
```
CHECK: **ALL SAME**, `missing=0`, `RESULT: OK`.
STOP: if not, do not start; investigate with IT. The cloud still holds everything.

**Block 8 — laptop:**
```powershell
Rename-Item start.bat.MOVED-TO-CLOUD start.bat
Rename-Item install.bat.MOVED-TO-CLOUD install.bat
Rename-Item try-demo.bat.MOVED-TO-CLOUD try-demo.bat
Move-Item C:\DentFlow-move\removed\DentFlow.lnk "$([Environment]::GetFolderPath('Startup'))\" -ErrorAction SilentlyContinue
netsh advfirewall firewall show rule name=DentFlow
```
If the last command says "No rules match", run this in an **administrator** PowerShell:
`netsh advfirewall firewall add rule name=DentFlow dir=in action=allow protocol=TCP localport=8080 profile=private`.
Then double-click `start.bat` **in Explorer**.

CHECK:
- The window says "DentFlow is running" (not the moved page).
- At `http://192.168.100.136:8080` the OWNER signs in and the newest Activity entries are the ones
  made on the cloud.
- Setup → Backup shows the laptop's own folder again (the server-set values do not apply on the
  laptop). Press Run now; the result is OK.
- Setup → Email still works (port 587 also works from the office).

**Block 11 — server:**
```bash
sudo systemctl disable dentflow
sudo systemctl disable --now dentflow-offsite-db.timer dentflow-offsite-files.timer
```
In Healthchecks, pause `dentflow-health`, `offsite-db` and `offsite-files`. Leave the Access policy as
OWNER and IT only.

**Trying the move again later:** fix the cause, then repeat phase X from X0 with a fresh snapshot.
The files already on the server still count (X5 copies only what is missing). X7 deletes the old cloud
database files by name, and X9 makes a new cut-over mark.

---

## Appendix A — Messages (Arabic and English)

The OWNER checks the wording before sending.

**A.1 — T−7**

EN: "DentFlow is moving. On Thursday <date> at 18:00, DentFlow moves to a secure online address:
https://app.<NEW-DOMAIN>. It will work in the office, on site and at home. What changes: (1) First
screen (Cloudflare): type your @mkroots.net email. You get a 6-digit code by email from
noreply@notify.cloudflare.com. Type it in. This happens about once a week on each device. (2) Second
screen: DentFlow, with your usual email and password. Nothing you entered before is lost. Nobody from
MK Roots will ever ask you for these codes by phone or chat. DentFlow is closed from Thursday 18:00
until we say it is open again (by Friday at the latest)."

AR: «ينتقل DentFlow إلى عنوان آمن على الإنترنت. يوم الخميس <التاريخ> الساعة 6 مساءً ينتقل DentFlow إلى العنوان: https://app.<NEW-DOMAIN> وسيعمل من المكتب ومن الموقع ومن المنزل. ما الذي سيتغير: (1) الشاشة الأولى (Cloudflare): اكتب بريدك الإلكتروني الخاص بالعمل @mkroots.net، وسيصلك رمز من 6 أرقام على بريدك من noreply@notify.cloudflare.com، اكتبه. يتكرر هذا تقريبًا مرة كل أسبوع على كل جهاز. (2) الشاشة الثانية: DentFlow كالمعتاد بنفس البريد وكلمة المرور. لن يضيع أي شيء أدخلته من قبل. لن يطلب منك أحد من MK Roots هذه الرموز بالهاتف أو بالرسائل أبدًا. سيتوقف DentFlow من يوم الخميس الساعة 6 مساءً حتى نعلن عودته (يوم الجمعة على الأكثر).»

**A.2 — T−2**

EN: "Please sign out of DentFlow today and sign in again, to check that you remember your password.
After the move everyone types it once. If you can't sign in, tell <coordinator> before Thursday."

AR: «من فضلك سجّل الخروج من DentFlow اليوم ثم سجّل الدخول مرة أخرى للتأكد من أنك تتذكر كلمة المرور، فبعد الانتقال سيكتبها الجميع مرة واحدة. إذا لم تستطع الدخول، أخبر <المنسق> قبل يوم الخميس.»

**A.3 — T0, 17:45**

EN: "DentFlow closes for the move at 18:00 today. Please save your work before then."

AR: «سيُغلق DentFlow اليوم الساعة 6 مساءً للانتقال. من فضلك احفظ عملك قبل ذلك.»

**A.4 — GO**

EN: "DentFlow is open at its new address: https://app.<NEW-DOMAIN>. The old address no longer works.
IT will put a new icon on office computers. On your phone: delete the old DentFlow icon, open the new
address in Chrome (Android) or Safari (iPhone), enter the email code and then your password, then
choose 'Add to Home screen'. On iPhone, sign in once more from the new icon. Help: <coordinator>,
Sunday 09:00–13:00 in the office."

AR: «DentFlow يعمل الآن على عنوانه الجديد: https://app.<NEW-DOMAIN> . العنوان القديم لم يعد يعمل. سيضع قسم تقنية المعلومات أيقونة جديدة على أجهزة المكتب. على هاتفك: احذف أيقونة DentFlow القديمة، وافتح العنوان الجديد في Chrome (أندرويد) أو Safari (آيفون)، واكتب رمز البريد ثم كلمة المرور، ثم اختر «إضافة إلى الشاشة الرئيسية». على الآيفون سجّل الدخول مرة أخرى من الأيقونة الجديدة. للمساعدة: <المنسق>، يوم الأحد من 9 صباحًا حتى 1 ظهرًا في المكتب.»

**A.5 — Pause (R2 step 1)**

EN: "DentFlow pauses for about one hour for maintenance. Please don't enter anything until we say it
is back."

AR: «سيتوقف DentFlow لمدة ساعة تقريبًا للصيانة. من فضلك لا تُدخل أي بيانات حتى نعلن عودته.»

**A.6 — Back at the old address (R1 or R2)**

EN: "DentFlow is back at its old office address for now: http://192.168.100.136:8080 (office network
only). Nothing you entered is lost. IT will restore the old icon on office computers."

AR: «عاد DentFlow مؤقتًا إلى عنوانه القديم في المكتب: http://192.168.100.136:8080 (من شبكة المكتب فقط). لم يضع أي شيء أدخلته. سيعيد قسم تقنية المعلومات الأيقونة القديمة على أجهزة المكتب.»

## Appendix B — Reading `dbcheck` output

The exact format is fixed in spec 5.13. The numbers below are made up for illustration.

```
dbcheck 1.3.0 snapshot
db: C:\DentFlow-move\final.db
sha256: 3f5c0e…            <- must equal the server's sha256sum of the copied file (X6)
integrity: ok              <- anything else: STOP
table acc_accounts rows=212 max_id=212
table activity rows=5321 max_id=5321
…                          <- one line per table; compare prints any line that differs
files referenced=812 present=812 missing=0 size_mismatch=0 quarantined=0
setting backup_dir=C:/Users/MK/OneDrive/DentFlow-backups   <- stays; the server's fixed folder overrides it
setting smtp_pass=(hidden)
…
RESULT: OK                 <- the one line to look for first
```

| You see | Do |
|---|---|
| `RESULT: OK` | The report is clean. For a cut-over or rollback, `compare` must also end `ALL SAME` |
| `integrity:` anything but `ok` | STOP. Make a new snapshot. If it repeats, the laptop database needs IT before any move |
| `missing=N` above 0 | The missing names are listed under the line (`missing-file …`). Find them in the laptop's `data\uploads`, copy them over, and re-run `report` |
| `size_mismatch=N` above 0 | That file was copied incompletely. Copy it again |
| `compare` does not end `ALL SAME` | STOP (X8 means R1). The lines show which table or setting differs. Usually a wrong file was copied, or a stale `-wal` was left on the server |
| Read-only open failed, fell back to a normal open | Fine for the cut-over copy, but the frozen laptop files may have changed. X4's `Compare-Object` would show it; R1 and R2 still work, because block 6 moves the frozen files aside without using them |
