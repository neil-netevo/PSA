# Self-hosting ClickIT Support on netevo-psa

This branch runs the Base44 app on our own server. `server/` is a small Deno server that
answers the same API as Base44, so the existing React app (`src/`), its 112 backend
functions (`base44/functions`) and 33 workflows (`base44/workflows`) run unchanged.

| Piece | Where it runs |
|---|---|
| React app | Built into the image, served by the server |
| API (entities, auth, files, realtime, AI) | `server/main.ts` |
| Backend functions | Loaded into the same process (`deno task build-functions`) |
| Scheduled and entity-triggered workflows | Same process (`SCHEDULER_ENABLED`) |
| Data | PostgreSQL 18 (`db` container): one `records` table, `users` table |
| Files | `/srv/netevo-psa/uploads` |

## Install on netevo-psa

Everything below runs on **netevo-psa** as `psa-admin`, in `/srv/netevo-psa`.

### 1. Get the code (read-only deploy key)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/clickit_deploy -N "" -C "netevo-psa deploy"
cat ~/.ssh/clickit_deploy.pub
```

On GitHub: **neil-netevo/clickit-support → Settings → Deploy keys → Add deploy key**.
Paste the key and leave "Allow write access" **unticked**. Then:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-clickit
  HostName github.com
  User git
  IdentityFile ~/.ssh/clickit_deploy
EOF
cd /srv/netevo-psa
git clone -b self-host github-clickit:neil-netevo/clickit-support.git app
```

### 2. Compose file and settings

```bash
cd /srv/netevo-psa
cp compose.yaml compose.yaml.bak
cp app/deploy/compose.yaml compose.yaml        # app + db + caddy; the old "worker" is now inside app
mkdir -p uploads
```

Add the new settings to the existing `.env` (keep `DB_PASSWORD`, `DATABASE_URL`, `SESSION_SECRET`):

```bash
grep -q '^APP_ID=' .env || cat >> .env <<'EOF'
APP_ID=clickit-support
APP_NAME=ClickIT Support
APP_URL=https://psa.netevo.com
SCHEDULER_ENABLED=false
ADMIN_EMAIL=you@netevo.co.uk
ADMIN_PASSWORD=choose-a-long-password
RESEND_FROM_EMAIL=ClickIT Support <support@netevo.co.uk>
ANTHROPIC_API_KEY=
VAULT_ENCRYPTION_KEY=
EOF
nano .env
```

Then copy in the integration secrets the app uses, from the Base44 dashboard
(**app → Settings → Secrets**). `deploy/env.example` lists every name. Three matter most:

- `VAULT_ENCRYPTION_KEY` must be **exactly** the Base44 value, or every saved credential in the Vault is unreadable.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are needed for invites, password resets and every customer email.
- Leave `SCHEDULER_ENABLED=false` while Base44 is still live. Otherwise both systems send reminders, reports and invoices.

### 3. Build and start

```bash
docker compose build app          # first build: 5-10 minutes
docker compose up -d
docker compose run --rm --user root --no-deps app chown -R deno:deno /data/uploads
docker compose logs app | grep -E "loaded|failed|ready|admin"
```

You should see `loaded 69 entity definitions`, `loaded 112 backend functions`,
`loaded 33 workflows` and `ready`. Then remove `ADMIN_PASSWORD` from `.env`.

Caddy already sends `psa.netevo.com` to `app:3000`. Open **https://psa.netevo.com**, sign in, and check the dashboard.

### 4. Copy the data from Base44

1. Sign in to the live Base44 app as an admin.
2. Press F12, open the Console, and run `localStorage.getItem('base44_access_token')`. Copy the value without the quotes.
3. The app id is `VITE_BASE44_APP_ID`, the long id in the Base44 editor URL.

```bash
docker compose exec -it app deno task import-base44 --copy-files
```

It prints a table of record counts for each entity: Base44 versus copied. `--copy-files`
downloads files hosted on Base44 and rewrites their links. Re-running is safe.

Everyone then sets a new password with **Forgot password?** on the login page. Passwords can't be copied out of Base44.

### 5. Cut over (when you're happy)

1. Turn off the automations in Base44 and set `SCHEDULER_ENABLED=true` in `.env`, then run `docker compose up -d app`.
2. Point the webhooks at the new server:
   - Resend inbound email: `https://portal.netevo.com/functions/receiveInboundEmail`
   - Twilio SMS: `https://portal.netevo.com/functions/receiveSMS?secret=…`
   - Phone system: `https://portal.netevo.com/functions/incomingCall?secret=…`
3. The internet-facing parts go through the Cloudflare Tunnel (build guide, Reverse proxy section). Set `PUBLIC_HOSTS=portal.netevo.com` in `.env`. That host then serves only the customer portal, quote view, ticket status, health check, their functions and the webhooks. Staff screens stay LAN or Tailscale only.

## Updating

```bash
cd /srv/netevo-psa/app && git pull && cd ..
sudo /usr/local/bin/psa-backup
docker compose build app && docker compose up -d app
```

## Useful commands

```bash
docker compose exec -it app deno task create-admin you@netevo.co.uk   # new admin / reset a password
docker compose logs -f app                                            # live log (functions, workflows, logins)
curl -s https://psa.netevo.com/api/health                             # {"ok":true}
```

As an admin, `https://psa.netevo.com/api/admin/status` shows each workflow's last run and any functions that failed to load.

## Known limits

- **NetLock MySQL functions** (`netlockMySQL`, `netlockSync` and others) connect to NetLock's MySQL on Netevo-AIO (`192.168.0.115`). That port must be reachable from netevo-psa only. Use a read-only MySQL user and a firewall rule for `192.168.0.42`.
- **Private files** uploaded on Base44 with `UploadPrivateFile` can't be copied. Their references point at Base44's private storage.
- **Five logo images** in `src/` are still loaded from `media.base44.com`. Copy the logo into `public/` and change those links before closing the Base44 account.
- **AI features** need `ANTHROPIC_API_KEY`; audio transcription needs `OPENAI_API_KEY`.
- Not implemented, because the app doesn't use them: entity `aggregate`/`import`, `GenerateImage`, OAuth/MCP consent, social logins.
- **Schedules** run in UTC, exactly as they were set on Base44. Scheduled jobs run as the first admin (or `WORKFLOW_RUN_AS`), as Base44 runs them as the app owner. Entity-triggered jobs run as the person who made the change.

## Testing

```bash
EMAIL=you@netevo.co.uk PASSWORD=... BASE=https://psa.netevo.com node server/tests/smoke.mjs
```

This needs `npm install` in the repo. It signs in with the real `@base44/sdk`, creates, queries and deletes test records, and checks realtime, functions, uploads and access rules.
