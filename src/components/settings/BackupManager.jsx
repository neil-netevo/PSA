import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { AlertTriangle, CheckCircle2, Database, HardDrive, RefreshCw, ShieldCheck, Clock, FolderOpen, Terminal } from "lucide-react";

// Settings → Backups: the nightly server backup to the NAS (deploy/psa-backup.sh on netevo-psa).
// The page only reads what the backup and restore-test scripts report; it changes nothing.

const fmt = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const fromName = (n) => { const m = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})/.exec(n || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
const fmtName = (n) => { const d = fromName(n); return d ? d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : n; };
const ago = (h) => (h == null ? "" : h < 1 ? "under an hour ago" : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`);

function nextRun() {
  const n = new Date(); const t = new Date(n); t.setHours(2, 30, 0, 0);
  if (t <= n) t.setDate(t.getDate() + 1);
  return t;
}

function Section({ icon: Icon, title, children }) {
  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Icon className="h-4 w-4 text-primary" /> {title}</h3>
      {children}
    </div>
  );
}

function StoredList({ label, items, keep }) {
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground mb-1">{label} <span className="font-normal">({items.length} of {keep} kept)</span></p>
      {items.length === 0 ? <p className="text-xs text-muted-foreground italic">None yet</p> : (
        <ul className="text-sm divide-y divide-border border border-border rounded-lg">
          {items.map((b) => (
            <li key={b.name} className="flex justify-between px-3 py-1.5">
              <span className="text-foreground">{fmtName(b.name)}</span>
              <span className="text-muted-foreground tabular-nums">{b.size_mb} MB</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function BackupManager() {
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(true);
  const load = () => {
    setLoading(true);
    base44.functions.invoke("backupStatus", {}).then((r) => setD(r.data)).catch((e) => setD({ error: e?.response?.data?.error || e.message })).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const s = d?.status;
  const r = d?.restore;
  const keep = s?.keep || { daily: 14, weekly: 8, monthly: 12 };
  const stored = s?.stored;
  const tone = !s ? "border-amber-300 bg-amber-50 dark:bg-amber-950/30"
    : d.problem ? (d.problem.severity === "critical" ? "border-red-300 bg-red-50 dark:bg-red-950/30" : "border-amber-300 bg-amber-50 dark:bg-amber-950/30")
    : "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30";

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2 mb-1"><Database className="h-5 w-5 text-primary" /> Backups</h2>
          <p className="text-sm text-muted-foreground">Every night the server backs up the whole PSA to the NAS (Netevo-RS001, shared folder <strong>PSA</strong>), checks the copy, and reports here.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5 flex-shrink-0"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
      </div>

      {d?.error && <p className="text-sm text-red-600">{d.error}</p>}
      {d && !d.error && !d.self_hosted && <p className="text-sm text-muted-foreground">Backups are reported by the self-hosted server only.</p>}

      {d && !d.error && d.self_hosted && (
        <>
          {/* Last backup */}
          <div className={`border rounded-xl p-4 ${tone}`}>
            <div className="flex items-center gap-2 font-semibold text-sm text-foreground">
              {s && !d.problem ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
              {!s ? "No backup has run yet" : d.problem ? d.problem.title : "Last backup succeeded"}
            </div>
            {s ? (
              <div className="text-sm mt-1.5 space-y-0.5 text-foreground">
                <p>{fmt(s.at)} <span className="text-muted-foreground">({ago(s.age_hours)})</span>{s.ok && s.size_mb ? ` · ${s.size_mb} MB` : ""}</p>
                <p className="text-muted-foreground">{s.message}</p>
              </div>
            ) : (
              <p className="text-sm mt-1 text-muted-foreground">Set it up on netevo-psa: <code>sudo bash /srv/netevo-psa/app/deploy/setup-nas-backup.sh &lt;NAS IP&gt;</code></p>
            )}
            <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1"><Clock className="h-3 w-3" /> Next backup {fmt(nextRun().toISOString())}</p>
          </div>

          {/* Restore test */}
          <Section icon={ShieldCheck} title="Restore test">
            {r ? (
              <div className="text-sm">
                <p className={r.ok ? "text-emerald-600 font-medium" : "text-red-600 font-medium"}>{r.ok ? "Passed" : "Failed"} — {fmt(r.at)} <span className="text-muted-foreground font-normal">({ago(r.age_hours)})</span></p>
                <p className="text-muted-foreground">{r.message}{r.backup && r.backup !== "none" ? ` from the backup of ${fmtName(r.backup)}` : ""}{r.ok && r.live_records ? ` (live database: ${r.live_records} records)` : ""}.</p>
                {r.ok && r.age_hours > 24 * 31 && <p className="text-amber-600 text-xs mt-1">Over a month since the last test — worth running it again.</p>}
              </div>
            ) : <p className="text-sm text-amber-600">Not run yet. A backup only counts once it's been restored.</p>}
            <p className="text-xs text-muted-foreground">Restores the newest backup into a throwaway database and compares it with the live one. The live PSA isn't touched. Run monthly: <code>sudo psa-restore-test</code></p>
          </Section>

          {/* What and where */}
          <Section icon={HardDrive} title="What's backed up, and where">
            <ul className="text-sm text-foreground space-y-1 list-disc pl-5">
              <li><strong>Database</strong> — every client, ticket, invoice, quote, contract, setting and user (<code>db.dump</code>)</li>
              <li><strong>Uploaded files</strong> — attachments, logos, PDFs (<code>uploads.tar.gz</code>)</li>
              <li><strong>Server settings</strong> — <code>.env</code> (passwords and API keys), Caddy config and certificates (<code>config.tar.gz</code>)</li>
            </ul>
            <p className="text-sm text-muted-foreground">On the NAS: <code>{s?.nas || "//<NAS>/PSA"}</code> → <code>daily</code>, <code>weekly</code> (Sundays) and <code>monthly</code> (1st of the month). Keeps {keep.daily} daily, {keep.weekly} weekly and {keep.monthly} monthly. Each copy is checked against its checksums after it's written. The last 3 also stay on the server in <code>/srv/netevo-psa/backups</code>.</p>
            <p className="text-xs text-amber-700 dark:text-amber-500">The backups contain <code>.env</code>, so keep the PSA share limited to the backup account and yourself. The NAS is in the same building as the server: an off-site copy (e.g. Hyper Backup to the cloud) protects against fire or theft.</p>
          </Section>

          {/* Stored */}
          <Section icon={FolderOpen} title="Backups on the NAS">
            {stored ? (
              <div className="grid gap-4">
                <StoredList label="Daily" items={stored.daily || []} keep={keep.daily} />
                <StoredList label="Weekly" items={stored.weekly || []} keep={keep.weekly} />
                <StoredList label="Monthly" items={stored.monthly || []} keep={keep.monthly} />
              </div>
            ) : <p className="text-sm text-muted-foreground">The list appears after the next successful backup.</p>}
          </Section>

          {/* Commands */}
          <Section icon={Terminal} title="Commands (on netevo-psa)">
            <div className="text-sm space-y-2">
              <div><code className="block bg-muted rounded px-2 py-1">sudo psa-backup</code><p className="text-xs text-muted-foreground mt-0.5">Back up now (e.g. before an update). Log: <code>/var/log/psa-backup.log</code></p></div>
              <div><code className="block bg-muted rounded px-2 py-1">sudo psa-restore-test</code><p className="text-xs text-muted-foreground mt-0.5">Prove the newest backup restores.</p></div>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-primary">Restoring for real</summary>
              <div className="mt-2 space-y-1.5 text-muted-foreground">
                <p>Pick the backup folder on the NAS (<code>B</code> below, e.g. <code>/mnt/psa-nas/daily/2026-11-12_0230</code>). This replaces the live database, so take a fresh <code>sudo psa-backup</code> first if the server still runs.</p>
                <pre className="bg-muted rounded p-2 text-xs text-foreground whitespace-pre-wrap">{`cd /srv/netevo-psa && docker compose stop app
docker compose exec -T db dropdb -U psa psa
docker compose exec -T db createdb -U psa psa
docker compose exec -T db pg_restore -U psa -d psa --no-owner < B/db.dump
sudo tar -C /srv/netevo-psa -xzf B/uploads.tar.gz
docker compose start app`}</pre>
                <p>On a rebuilt server, also unpack <code>config.tar.gz</code> into <code>/srv/netevo-psa</code> first to get <code>.env</code> back.</p>
              </div>
            </details>
          </Section>
        </>
      )}
    </div>
  );
}
