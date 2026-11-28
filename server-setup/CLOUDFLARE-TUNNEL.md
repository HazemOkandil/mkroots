# Putting Roots online with Cloudflare (private, no open ports)

Roots is one Node.js process with a SQLite database and its uploads on disk. It cannot run on Cloudflare Workers or Pages —
those run stateless JavaScript and have no Node.js, no SQLite file and no filesystem. "Hosting on Cloudflare" therefore means
**Cloudflare in front of the machine that runs Roots**, not Roots inside Cloudflare.

Two setups do that. Both use **Cloudflare Tunnel** (`cloudflared`), which makes an outbound connection from the Roots machine
to Cloudflare: no port forwarding, no public IP, nothing open on the router. **Cloudflare Access** then decides who may even
reach the sign-in page.

| | Office PC + Tunnel | Small cloud server + Tunnel (**recommended**) |
|---|---|---|
| Always on | Only while the PC is on and signed in | Yes |
| Cost | Free | ~€5–12 / month |
| Survives power/internet cuts at the office | No | Yes |
| Your data | Stays in the office | Stays on the server you rent |
| Setup time | ~20 minutes | ~1 hour (copy `data/`, install Node, then the same tunnel steps) |

Choose the **cloud server** if "online at all times" is the goal (the office PC stops for power cuts, Windows updates and
sign-outs). Choose the **office PC** if the data must never leave the building.

---

## 1. Install `cloudflared` on the Roots computer (Windows)

1. Download `cloudflared-windows-amd64.exe` from
   <https://github.com/cloudflare/cloudflared/releases/latest> and save it as `C:\Cloudflared\cloudflared.exe`.
2. Open Command Prompt **as Administrator** and run:

   ```
   cd C:\Cloudflared
   cloudflared.exe tunnel login
   ```

   A browser opens. Sign in to the Cloudflare account that holds the domain and pick the domain (for example `mk-roots.com`).
   This writes `C:\Users\<you>\.cloudflared\cert.pem`.

3. Create the tunnel and note the **tunnel token** it prints:

   ```
   cloudflared.exe tunnel create roots
   ```

4. Point a hostname at it (replace the domain with yours):

   ```
   cloudflared.exe tunnel route dns roots roots.mk-roots.com
   ```

## 2. Tell the tunnel where Roots is

Create `C:\Cloudflared\config.yml`:

```yaml
tunnel: roots
credentials-file: C:\Users\<you>\.cloudflared\<tunnel-id>.json

ingress:
  - hostname: roots.mk-roots.com
    service: http://127.0.0.1:8080
    originRequest:
      # Roots serves large papers (200 MB) and videos (1 GB); the tunnel must not cut them off.
      connectTimeout: 30s
      noTLSVerify: true
  - service: http_status:404
```

`<tunnel-id>` is the UUID printed by `tunnel create` (the `.json` file in `C:\Users\<you>\.cloudflared\`).

Roots must listen on loopback only when it is behind the tunnel:

```
set HOST=127.0.0.1
set PORT=8080
set TRUST_PROXY=cloudflare
set COOKIE_SECURE=1
set PUBLIC_ORIGIN=https://roots.mk-roots.com
node server.js
```

Add those five `set` lines to `start.bat` just above the `node …` line (keep the quotes exactly as written there), so the
autostart uses them too. `TRUST_PROXY=cloudflare` makes Roots read the visitor's real address from `CF-Connecting-IP`;
`COOKIE_SECURE=1` keeps the session cookie off plain HTTP; `PUBLIC_ORIGIN` is the address writes must come from.

## 3. Run the tunnel as a Windows service

```
cloudflared.exe service install
```

It starts with Windows and reconnects by itself after a network drop. Check it with `cloudflared.exe tunnel info roots`.

## 4. Lock it down with Cloudflare Access (do not skip this)

In the Cloudflare dashboard: **Zero Trust → Access → Applications → Add an application → Self-hosted**.

- Application name: `Roots`
- Domain: `roots.mk-roots.com`
- Session duration: 24 hours
- Policy: **Allow**, action *Allow*, rule **Emails** — list every `@mk-roots.com` address that may use Roots
  (or *Emails ending in* `@mk-roots.com`).

Now a visitor must pass Cloudflare's email one-time-PIN before they see the Roots sign-in page, and Roots' own password
is still required after that: two locks, and the second one is the one that knows who is a lead and who is a member.
The app already recognises this setup: `TRUST_PROXY=cloudflare` plus the `/api` replies marked `X-DentFlow` make an expired
Access session show *"Your secure sign-in has expired"* instead of a broken page.

## 5. Turn on the nightly backup

**Setup → Backup** in Roots, pointing at a folder that is copied somewhere else (OneDrive/Drive on the PC, or a second
volume on the server). The tunnel does not back anything up.

## 6. Moving Roots to a cloud server (if you chose that)

1. Rent a small Ubuntu server (2 GB RAM is plenty) at any provider. Point `roots.mk-roots.com` at Cloudflare as usual.
2. Install Node.js 22 LTS, copy the Roots folder (program files **and** the `data` folder, with Roots closed), and start it
   once by hand to confirm `http://127.0.0.1:8080` answers.
3. Install `cloudflared` on that server (`cloudflared service install <token>`) and use the same `config.yml` ingress.
4. Keep the office PC's copy as a read-only spare; do not run both against the same database. If you move permanently,
   write the new address in `data/MOVED-TO-CLOUD.txt` on the old machine so it refuses to start by accident.
5. Set `TZ` to `Africa/Cairo` on the server so dates, reminders and backups follow office time.

## What this does not do

- It does not make Roots multi-tenant or safe to hand to strangers: it is still one private system for your company.
- It does not remove the need for the machine to be running. A tunnel is a door, not a server.
- It does not put the database in Cloudflare. D1/R2 would require rewriting Roots' storage layer; there is no reason to.
