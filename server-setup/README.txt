RUNNING ROOTS ON A CLOUD SERVER (recommended)
=============================================
(The app used to be called DentFlow. The service, its user and its folders keep the old name on
purpose: dentflow.service, the "dentflow" user, /opt/dentflow.)

Why: the server must be ON and REACHABLE all the time. A cloud server is always on,
has datacenter power (no load-shedding cuts), and everyone reaches it from anywhere —
the office, site engineers on site, and the coordinator's laptop while travelling.

What you need
- A small cloud server running Ubuntu 22.04 or 24.04 (2 CPU, 4 GB RAM, 40+ GB disk is
  plenty to start). Hetzner, DigitalOcean, Vultr or AWS Lightsail all work.
- A name under your company domain, e.g. flow.mk-roots.com. In your domain's DNS,
  add an "A record" for "flow" pointing to the server's IP address.

Setup (your IT person, about 20 minutes)
1. Copy this whole dentflow folder to the server (e.g. with WinSCP), then connect by SSH.
2. cd dentflow
3. sudo bash server-setup/install-on-cloud-server.sh flow.mk-roots.com
   The script installs Node.js 22 (22.13 or newer), creates the "dentflow" service,
   gives the coordinator account a RANDOM one-time password, and only then installs
   Caddy (HTTPS) and opens the firewall for SSH, 80 and 443.
4. At the end it prints:  admin@dentflow.local  /  <random password>.
   Write it down. Open https://flow.mk-roots.com, sign in with it, and choose your
   own password straight away (Roots insists before anything else works).
5. Setup > Backup: folder /opt/dentflow/backups, every day at 02:00.
   (The service is locked down: it can only write to /opt/dentflow/data and
   /opt/dentflow/backups, so another backup folder on the server will fail.)
6. Turn on the provider's own daily server backups/snapshots as a second layer.
7. Keep a third copy off the provider: e.g. a scheduled job (rclone) that copies
   /opt/dentflow/backups to Google Drive / OneDrive / another provider.

What the script sets up
- Program files in /opt/dentflow/app, owned by root (the service cannot change them).
- Data in /opt/dentflow/data and backups in /opt/dentflow/backups, owned by the
  "dentflow" user, readable by nobody else (folder mode 700, service UMask 0077).
- Service hardening: NoNewPrivileges, ProtectSystem=strict, ProtectHome, PrivateTmp.
  Time zone for the service: Africa/Cairo (backup hour and dates follow Cairo time).
- Roots listens only on 127.0.0.1:8080; Caddy serves it over HTTPS.
- An existing /etc/caddy/Caddyfile is kept as /etc/caddy/Caddyfile.before-dentflow-<date>.
  If Caddy already served other sites, copy their blocks back into /etc/caddy/Caddyfile
  and run: sudo systemctl reload caddy
- Firewall (ufw): the port SSH actually uses (detected, not assumed to be 22), 80 and 443.

Forgot the coordinator password?
cd /opt/dentflow/app && sudo -u dentflow env DATA_DIR=/opt/dentflow/data node reset-password.js admin@dentflow.local NewPassword123
(Run it as the dentflow user as shown, so the database files keep the right owner.)

Moving from the office PC to the cloud later
Run the setup above first. Then stop Roots on the PC and on the server
(sudo systemctl stop dentflow), copy the PC's "data" folder contents into
/opt/dentflow/data on the server, and run:
sudo chown -R dentflow:dentflow /opt/dentflow/data && sudo chmod 700 /opt/dentflow/data && sudo systemctl start dentflow
Everyone then signs in with their existing passwords.

Updating Roots on the server
Copy the new dentflow folder to the server and run the same command again from inside it:
sudo bash server-setup/install-on-cloud-server.sh flow.mk-roots.com
It replaces the program files, keeps /opt/dentflow/data untouched (passwords are NOT
reset when data already exists) and restarts the service. It also rewrites the service
file and the Caddyfile, so re-apply any change you made to them by hand (e.g. MAX_MEDIA_MB).
After the update from 1.1 to 1.2, everyone closes Roots or presses F5 once, the first morning:
a page left open from 1.1 cannot show the "New updates" note, and signing on it answers
"Roots was updated. Press F5 to reload this page, then sign again." From 1.2 on, the note
appears by itself.

Marketing videos and disk space
-------------------------------
Clinic videos are what will fill the disk, not papers or signatures. Roots accepts up to 1 GB per marketing
video (change with MAX_MEDIA_MB in /etc/systemd/system/dentflow.service, then sudo systemctl daemon-reload &&
sudo systemctl restart dentflow). Marketing > Content > Project pipeline shows the total "Storage used by
photos & videos". Keep raw camera footage on Marketing's own drives and upload the exported, web-quality version.
Attach a bigger Hetzner Volume before the disk passes about 70% full.

Big uploads in pieces
Files over 50 MB are sent in pieces of up to 50 MiB, so they pass through proxies with a 100 MB limit.
While they arrive, the pieces wait in <DATA_DIR>/upload-partials/. Unfinished uploads are removed by
Roots itself after 24 hours. Never back up this folder and never copy it to another server; the
built-in backup already leaves it out. Check free disk space: a new upload needs its size plus 2 GB free.

Email
The company mail is Zoho Mail: Setup > Email, server smtp.zoho.com, port 587, Security "STARTTLS - port 587".
(Many cloud providers, Hetzner included, block ports 25 and 465; 587 with STARTTLS works.)
Only company addresses (Setup > Email > Company email domains, default mk-roots.com) can be used for
accounts and sign in; coordinator accounts always can. Before a shorter list is saved, Setup says how many
accounts it would sign out and asks first.

Switches (environment variables)
--------------------------------
None of these are set on the office laptop. On a server, set them in /etc/systemd/system/dentflow.service
(Environment=NAME=value lines), then: sudo systemctl daemon-reload && sudo systemctl restart dentflow
- PORT (default 8080), HOST (default 0.0.0.0; the cloud script uses 127.0.0.1), DATA_DIR (default ./data).
- TRUST_PROXY (default empty): empty = client address from the connection; 1 = behind one reverse proxy,
  use the LAST X-Forwarded-For entry (and X-Forwarded-Host for the origin check); cloudflare = use
  CF-Connecting-IP only. Any other value is ignored with a warning in the log.
- COOKIE_SECURE (default off): 1 = the session cookie is Secure and named __Host-dfsession (needs HTTPS).
- PUBLIC_ORIGIN (default empty): comma-separated addresses Roots is opened at, e.g.
  https://flow.mk-roots.com. When set, a write's Origin must be in the list; when empty, it must
  match the request's host.
- MAX_UPLOAD_MB (default 200, minimum 10): limit for papers, documents and submissions.
- MAX_MEDIA_MB (default 1024, minimum 50): limit for marketing photos, videos and audio.
- BACKUP_CHECK_MS (default 300000 = 5 minutes, kept between 100 ms and 1 hour): how often the nightly
  backup timer looks at the clock. For tests only.
- SWEEP_MS (default 3600000 = 1 hour, kept between 100 ms and 1 hour): how often the clean-up runs
  (notifications read over 24 h ago, more than 300 per person, expired sessions, sign-ins over
  180 days) and open requests are checked for the 12 h reminder. For tests only.
- SCHED_MS (default 60000 = 60 s, kept between 100 ms and 1 hour): how often the scheduler looks at the
  clock for its daily jobs (the 03:30 clean-up and, later, the morning jobs). For tests only.
- PIECE_IDLE_MS (default 60000 = 60 s, kept between 1 s and 10 minutes): an upload piece that receives
  nothing for this long is cut off so it can resume. For tests only.
- REQUIRE_EXISTING_DB (default off): 1 = refuse to start when dentflow.db is missing or has no users
  table. start.bat and start.sh set it; a brand-new install starts once without it (install.bat).
- SESSION_COOKIE (default dfsession), DENTFLOW_TEST (1 = test copy: no email, no backups),
  DENTFLOW_ALLOW_AFTER_MOVE (1 = start even if DATA_DIR/MOVED-TO-CLOUD.txt exists).
