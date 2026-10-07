RUNNING DENTFLOW ON A CLOUD SERVER (recommended)
================================================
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
   own password straight away (DentFlow insists before anything else works).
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
- DentFlow listens only on 127.0.0.1:8080; Caddy serves it over HTTPS.
- An existing /etc/caddy/Caddyfile is kept as /etc/caddy/Caddyfile.before-dentflow-<date>.
  If Caddy already served other sites, copy their blocks back into /etc/caddy/Caddyfile
  and run: sudo systemctl reload caddy
- Firewall (ufw): the port SSH actually uses (detected, not assumed to be 22), 80 and 443.

Forgot the coordinator password?
cd /opt/dentflow/app && sudo -u dentflow env DATA_DIR=/opt/dentflow/data node reset-password.js admin@dentflow.local NewPassword123
(Run it as the dentflow user as shown, so the database files keep the right owner.)

Moving from the office PC to the cloud later
Run the setup above first. Then stop DentFlow on the PC and on the server
(sudo systemctl stop dentflow), copy the PC's "data" folder contents into
/opt/dentflow/data on the server, and run:
sudo chown -R dentflow:dentflow /opt/dentflow/data && sudo chmod 700 /opt/dentflow/data && sudo systemctl start dentflow
Everyone then signs in with their existing passwords.

Updating DentFlow on the server
Copy the new dentflow folder to the server and run the same command again from inside it:
sudo bash server-setup/install-on-cloud-server.sh flow.mk-roots.com
It replaces the program files, keeps /opt/dentflow/data untouched (passwords are NOT
reset when data already exists) and restarts the service. It also rewrites the service
file and the Caddyfile, so re-apply any change you made to them by hand (e.g. MAX_MEDIA_MB).

Marketing videos and disk space
-------------------------------
Clinic videos are what will fill the disk, not papers or signatures. DentFlow accepts up to 1 GB per marketing
video (change with MAX_MEDIA_MB in /etc/systemd/system/dentflow.service, then sudo systemctl daemon-reload &&
sudo systemctl restart dentflow). Marketing > Content > Project pipeline shows the total "Library size on the
server". Keep raw camera footage on Marketing's own drives and upload the exported, web-quality version.
Attach a bigger Hetzner Volume before the disk passes about 70% full.
