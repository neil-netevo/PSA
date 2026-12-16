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
APP_URL=https://psa.netevo.co.uk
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

Caddy already sends `psa.netevo.co.uk` to `app:3000`. Open **https://psa.netevo.co.uk**, sign in, and check the dashboard.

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
   - Resend inbound email: `https://portal.netevo.co.uk/functions/receiveInboundEmail`
   - Twilio SMS: `https://portal.netevo.co.uk/functions/receiveSMS?secret=…`
   - Phone system: `https://portal.netevo.co.uk/functions/incomingCall?secret=…`
3. The internet-facing parts go through the Cloudflare Tunnel (build guide, Reverse proxy section). Set `PUBLIC_HOSTS=portal.netevo.co.uk` in `.env`. That host then serves only the customer portal, quote view, ticket status, health check, their functions and the webhooks. Staff screens stay LAN or Tailscale only.

## Campaign reply capture

Replies to campaign and sequence emails stop the sequence, move a prospect to Engaged and make a
follow-up task (Campaigns → Replies lists them). Each marketing email can carry a Reply-To with its own
token, so every reply is matched to the exact email it answers:

1. In Resend, **Receiving → add a domain** on a subdomain that has no mailboxes, e.g. `reply.netevo.co.uk`,
   and add the MX record Resend shows for it. Using a subdomain leaves netevo.co.uk's own mail (Microsoft 365) untouched.
   Resend receives every address on that domain, so `replies+<token>@reply.netevo.co.uk` arrives with its token intact.
2. Add an `email.received` webhook pointing at `https://portal.netevo.co.uk/functions/receiveInboundEmail`
   (the same one psa@ mail uses), and put its signing secret in `RESEND_WEBHOOK_SECRET`. Anything without a valid signature is refused.
3. Set `MARKETING_REPLY_TO=replies+{token}@reply.netevo.co.uk` in `.env` and run `docker compose up -d app`.

Without `MARKETING_REPLY_TO`, replies go to the From address as before and are matched only when they come
back through psa@ as "Re: <campaign subject>" from the address the email went to. Out-of-office replies are
logged without stopping the sequence; "unsubscribe" / "remove me" replies withdraw marketing consent; replies
that can't be matched to a client wait on the Replies tab for someone to match by hand.

## Company details (ClickIT → Netevo)

Nothing in the app hard-codes the company any more. Everything comes from
**Settings → Company Details**:

- **Current company:** used on every new invoice, quote, contract, ticket, receipt, report,
  email and SMS. Empty fields fall back to Netevo's name, phone, email and website.
- **Previous company:** ClickIT Group Ltd. Only used when an invoice, quote, contract or
  ticket **dated before the cutover date** (default 1 Nov 2026) is reprinted or re-sent,
  so old documents still show who issued them.

On first start the server moves the imported ClickIT settings into "Previous company"
and clears them from "Current company" (log line `rebrand: ...`). Re-running the Base44
import after that leaves the company settings alone.

Templates stored as data (email, SMS, contract and campaign templates, invoice text)
were copied from Base44 as they are. Check them for ClickIT wording:

```bash
docker compose exec db psql -U psa -d psa -c "select entity, id, left(data::text, 120) from records
  where entity in ('EmailTemplate','SMSTemplate','ContractTemplate','CampaignTemplate','ReportTemplate','WorkflowTemplate','AppSetting')
  and data->>'category' is distinct from 'company_legacy' and data::text ~* 'click ?it|brook square'"
```

## Business mobile (texts and calls on the EE number)

The Android business phone sends and receives the PSA's texts and reports calls, so
customers only ever deal with one number. Set up in **Settings → Phone, SMS & Caller ID**:

- **SMS Gateway for Android** (cloud mode) sends texts from the SIM and posts incoming
  texts and delivery reports to `/functions/receiveSMS`. Login goes in `.env` as
  `SMS_GATEWAY_USERNAME` / `SMS_GATEWAY_PASSWORD`; **Connect phone** registers the webhooks.
- **MacroDroid** reports calls to `/functions/incomingCall?action=phone&event=ringing|outgoing|missed`
  (pop-up, call log, missed-call alert) and dials numbers clicked in the PSA
  (`MACRODROID_DIAL_URL`).
- The phone reaches the PSA over **Tailscale**, so nothing is opened to the internet.
- Bulk texts use Twilio when it's set up (`SMS_BULK_PROVIDER`), otherwise the phone.

Test against a mock gateway: `server/tests/phone.mjs`.

## Sales assistant (Claude, Spec 7)

Needs `ANTHROPIC_API_KEY` in `.env` (the same key as the other AI features). It always uses `claude-opus-5-5`, whatever `LLM_MODEL` says.

- **Replies to approve** (CRM page): each reply to a prospect email is read by Claude, which does the routine step (stage, call task, re-contact date, unsubscribe) and drafts an answer. Nothing goes to the prospect until someone presses Send. Unsubscribes and out-of-office replies never get a draft.
- **Call list** (CRM page): built at 06:30 on call-block days (Tuesday and Thursday by default), up to 12 calls, each with a brief. The printable list is emailed at 07:30; a short summary goes out at 07:00.
- **Opening lines**: the Opening lines button on Lead Finder writes one for each ticked company with a trigger. CSV imports get draft lines to approve in Replies to approve.
- **Settings → Sales Assistant**: call days, calls per block, the monthly Claude cap (opening lines and the weekly paragraph pause when it's reached; replies and call briefs don't), the call scripts, every Claude call with its prompt, tokens and cost, and **Add starter email templates** (the four sequences, switched off for review).

## Lead Finder contact check (website, phone, email, social pages)

Lead Finder → **Contact check** lists only the prospects whose website, phone, email, Facebook or
LinkedIn page found online differs from the PSA, or is missing from it. Tick what to use, then
**Use found** (saved on the client with the page it came from, in `contact_sources`) or **Keep PSA**.

- Where details come from: the company's own website (home page plus up to 3 contact/about pages,
  robots.txt respected, one request at a time). No website on file → it tries domains from the name
  (allett.co.uk) and keeps one only if it shows the company number, postcode or town; then an AI web
  search if `ANTHROPIC_API_KEY` is set (`CONTACT_CHECK_WEB_SEARCH=off` turns that off).
- Companies House (`COMPANIES_HOUSE_API_KEY`) adds company status and registered office notes; it has
  no phone, email or website.
- Facebook and LinkedIn are never fetched (their terms forbid scraping): their links come from the
  company's site or the web search.
- Runs: new prospects a few at a time in the hourly "Lead Finder - Refresh", everyone again after
  30 days, or **Check all prospects** (about a minute each). The server needs outbound HTTPS to the web.

## Updating

```bash
cd /srv/netevo-psa/app && git pull && cd ..
sudo /usr/local/bin/psa-backup
docker compose build app && docker compose up -d app
```

## Backups (to the NAS)

Every night at 02:30 `psa-backup` copies the database, uploaded files and server settings to the
`PSA` shared folder on Netevo-RS001 (14 daily, 8 weekly, 12 monthly copies), checks the copy, and
reports the result in Settings → Backups and on the dashboard. Set it up once with:

```bash
sudo bash /srv/netevo-psa/app/deploy/setup-nas-backup.sh <NAS IP address>
```

Run a backup now: `sudo psa-backup`. After updating these scripts, run the set-up again (it keeps the saved NAS login). Prove the latest one restores (into a throwaway database,
the live PSA isn't touched): `sudo psa-restore-test`. Log: `/var/log/psa-backup.log`.

To restore for real, from a backup folder `B` on the NAS:

```bash
cd /srv/netevo-psa && docker compose stop app
docker compose exec -T db dropdb -U psa psa && docker compose exec -T db createdb -U psa psa
docker compose exec -T db pg_restore -U psa -d psa --no-owner < B/db.dump
tar -C /srv/netevo-psa -xzf B/uploads.tar.gz          # and config.tar.gz if the server was rebuilt
docker compose start app
```

## Useful commands

```bash
docker compose exec -it app deno task create-admin you@netevo.co.uk   # new admin / reset a password
docker compose logs -f app                                            # live log (functions, workflows, logins)
curl -s https://psa.netevo.co.uk/api/health                             # {"ok":true}
```

As an admin, `https://psa.netevo.co.uk/api/admin/status` shows each workflow's last run and any functions that failed to load.

## Lead Finder (Companies House)

Lead Finder (in the menu, for sales, managers and admins) lists limited companies within 20 miles of Hixon from the free Companies House data, scores them, and lets you approve up to 75 a week into Prospects.

1. **List of companies.** This comes from the free monthly "Basic Company Data" file and needs no key. The **Lead Finder - Refresh** workflow (hourly) imports a new month's file automatically. For the first import, open Lead Finder and click **Import now** (admins and managers). It streams about 5 million records, so allow 10 to 20 minutes. Distances use postcodes.io and are cached in `PostcodeLocation`.
2. **Triggers and staff counts.** New director or owner, moved premises, and staff and growth from accounts need a free API key. Register at https://developer.company-information.service.gov.uk/, create an application, then add a **REST** API key (live). Put it in `.env` as `COMPANIES_HOUSE_API_KEY=...` and run `docker compose up -d`. The refresh checks each company once a week at about one request every 0.5 seconds (inside the 600 per 5 minutes limit). Accounts are only read for Warm and Hot companies.
3. **Weekly task.** **Lead Finder - Monday Task** creates the CRM task "Approve this week's targets" at 07:00 each Monday.
4. **Settings → Lead Finder** holds the radius, postcode areas, SIC codes per segment, excluded codes, sequence tags and scoring weights. Saving rescores every company straight away.

Approved companies with no email are tagged `needs-contact` and listed under **Needs contact details**. Adding an email there, or on the client page, swaps the tag for the segment's sequence tag so the sequence starts.

## Known limits

- **NetLock MySQL functions** (`netlockMySQL`, `netlockSync` and others) connect to NetLock's MySQL on Netevo-AIO (`192.168.0.115`). That port must be reachable from netevo-psa only. Use a read-only MySQL user and a firewall rule for `192.168.0.42`.
- **Private files** uploaded on Base44 with `UploadPrivateFile` can't be copied. Their references point at Base44's private storage.
- **Five logo images** in `src/` are still loaded from `media.base44.com`. Copy the logo into `public/` and change those links before closing the Base44 account.
- **AI features** need `ANTHROPIC_API_KEY`; audio transcription needs `OPENAI_API_KEY`.
- Not implemented, because the app doesn't use them: entity `aggregate`/`import`, `GenerateImage`, OAuth/MCP consent, social logins.
- **Schedules** run in UTC, exactly as they were set on Base44. Scheduled jobs run as the first admin (or `WORKFLOW_RUN_AS`), as Base44 runs them as the app owner. Entity-triggered jobs run as the person who made the change.

## Testing

```bash
EMAIL=you@netevo.co.uk PASSWORD=... BASE=https://psa.netevo.co.uk node server/tests/smoke.mjs
```

This needs `npm install` in the repo. It signs in with the real `@base44/sdk`, creates, queries and deletes test records, and checks realtime, functions, uploads and access rules.
