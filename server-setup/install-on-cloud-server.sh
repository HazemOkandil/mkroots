#!/bin/bash
# DentFlow — one-time setup on a fresh Ubuntu 22.04/24.04 cloud server.
# Run from inside the dentflow folder, as root:
#     sudo bash server-setup/install-on-cloud-server.sh flow.mk-roots.com
# Before running: point the name (flow.mk-roots.com) at this server's IP address in your domain's DNS.
set -euo pipefail
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then echo "Usage: sudo bash server-setup/install-on-cloud-server.sh flow.your-domain.com"; exit 1; fi
if ! printf '%s' "$DOMAIN" | grep -Eq '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$'; then
  echo "\"$DOMAIN\" does not look like a domain name (e.g. flow.mk-roots.com)."; exit 1
fi
if [ "$(id -u)" != "0" ]; then echo "Run with sudo."; exit 1; fi
SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/dentflow/app; DATA=/opt/dentflow/data; BACKUPS=/opt/dentflow/backups; PORT=8080

node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; }

echo "==> Installing Node.js 22 (DentFlow needs 22.13 or newer)"
apt-get update -y
apt-get install -y curl ca-certificates gnupg openssl debian-keyring debian-archive-keyring apt-transport-https ufw
if ! node_ok; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
if ! node_ok; then echo "Node.js 22.13 or newer could not be installed (found: $(node --version 2>/dev/null || echo none))."; exit 1; fi
NODE_BIN="$(command -v node)"
echo "    Node.js $(node --version) at $NODE_BIN"

echo "==> Copying DentFlow to $APP (program files owned by root; only the data folders are writable by the service)"
id dentflow >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /opt/dentflow --shell /usr/sbin/nologin dentflow
mkdir -p "$APP" "$DATA" "$BACKUPS"
cp -r "$SRC"/. "$APP"/
rm -rf "$APP/data" "$APP/data-demo"
chown root:root /opt/dentflow
chmod 755 /opt/dentflow
chown -R root:root "$APP"
chmod -R u=rwX,go=rX "$APP"
chown -R dentflow:dentflow "$DATA" "$BACKUPS"
chmod 700 "$DATA" "$BACKUPS"
FRESH=0; [ -f "$DATA/dentflow.db" ] || FRESH=1

echo "==> Creating the DentFlow service (starts on boot, restarts if it stops)"
cat > /etc/systemd/system/dentflow.service <<UNIT
[Unit]
Description=MK Roots DentFlow
After=network.target
[Service]
User=dentflow
Group=dentflow
WorkingDirectory=$APP
Environment=HOST=127.0.0.1
Environment=PORT=$PORT
Environment=TRUST_PROXY=1
Environment=DATA_DIR=$DATA
Environment=MAX_MEDIA_MB=1024
Environment=TZ=Africa/Cairo
ExecStart=$NODE_BIN --disable-warning=ExperimentalWarning $APP/server.js
Restart=always
RestartSec=3
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=$DATA $BACKUPS
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable dentflow
systemctl restart dentflow

echo "==> Waiting for DentFlow to create its database"
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/"; then break; fi
  sleep 1
done
if [ ! -f "$DATA/dentflow.db" ]; then echo "DentFlow did not start. See: journalctl -u dentflow -n 50"; exit 1; fi

ADMIN_PW=""
if [ "$FRESH" = "1" ]; then
  echo "==> Replacing the default coordinator password with a random one (before the server is reachable from the internet)"
  ADMIN_PW="$(openssl rand -base64 24 | tr -d '/+=\n' | cut -c1-20)"
  ( cd "$APP" && runuser -u dentflow -- env DATA_DIR="$DATA" TZ=Africa/Cairo "$NODE_BIN" --disable-warning=ExperimentalWarning reset-password.js admin@dentflow.local "$ADMIN_PW" )
else
  echo "==> Existing data found in $DATA: accounts and passwords are left as they are"
fi

echo "==> Installing Caddy (HTTPS certificate is issued and renewed automatically)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi
if [ -f /etc/caddy/Caddyfile ]; then
  cp -a /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-dentflow-$(date +%Y%m%d-%H%M%S)"
fi
cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
  encode gzip
  request_body {
    max_size 1100MB
  }
  reverse_proxy 127.0.0.1:$PORT
}
CADDY
systemctl reload caddy || systemctl restart caddy

echo "==> Firewall: only SSH and HTTPS are open"
# Allow the port(s) SSH really listens on (not only 22), so you are not locked out. Sources: this SSH session,
# sshd's effective config, the sshd_config files, the ssh.socket unit (Ubuntu 24.04) and the live listeners.
SSH_PORTS="$( {
  printf '%s\n' "${SSH_CONNECTION:-}" | awk 'NF>=4{print $4}'
  if command -v sshd >/dev/null 2>&1; then sshd -T 2>/dev/null | awk '$1=="port"{print $2}'; fi
  cat /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null | awk 'tolower($1)=="port"{print $2}'
  systemctl show -p Listen ssh.socket 2>/dev/null | grep -oE ':[0-9]+ \(Stream\)' | tr -dc '0-9\n'
  ss -Htlnp 2>/dev/null | awk '/"sshd"/{n=split($4,a,":"); print a[n]}'
} | grep -E '^[0-9]+$' | sort -un || true)"
[ -n "$SSH_PORTS" ] || SSH_PORTS=22
for p in $SSH_PORTS; do ufw allow "$p/tcp" >/dev/null; echo "    SSH port $p allowed"; done
ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw --force enable >/dev/null
sleep 2
echo
echo "  DentFlow is live at:  https://$DOMAIN"
if [ -n "$ADMIN_PW" ]; then
  echo "  First sign-in:        admin@dentflow.local  /  $ADMIN_PW"
  echo "                        (a one-time password: DentFlow makes you choose your own straight away."
  echo "                         Write it down now; it is not stored anywhere else. Lost it? On the server run:"
  echo "                         cd $APP && sudo -u dentflow env DATA_DIR=$DATA node reset-password.js admin@dentflow.local NewPassword123 )"
else
  echo "  Sign in with your existing accounts."
fi
echo "  Data folder:          $DATA"
echo "  In Setup > Backup, use $BACKUPS (the service may only write there and in $DATA)."
echo "  See server-setup/README.txt for copying backups off the server."
echo "  Logs:                 journalctl -u dentflow -f"
