import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Smartphone, RefreshCw, Send, Link2, Copy, Check, X, AlertTriangle } from "lucide-react";

// Settings → Phone, SMS & Caller ID (replaces the old HiHi caller-ID page): the business Android phone sends and receives the PSA's texts
// (SMS Gateway for Android) and reports calls (MacroDroid). Secrets live in .env; this
// page shows what's set up, connects the phone's webhooks and sends a test text.

function Row({ ok, label, detail }) {
  return (
    <div className="flex items-start gap-2 text-sm">
      {ok ? <Check className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" /> : <X className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />}
      <div><span className="font-medium">{label}</span>{detail ? <span className="text-muted-foreground"> — {detail}</span> : null}</div>
    </div>
  );
}

function CopyLine({ label, value, hint }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  };
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs bg-muted/40" onFocus={(e) => e.target.select()} />
        <Button type="button" variant="outline" size="sm" onClick={copy} className="shrink-0">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </Button>
      </div>
      {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export default function PhoneGatewaySettings() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [testTo, setTestTo] = useState("");
  const [testCaller, setTestCaller] = useState("");

  const load = async () => {
    setLoading(true); setError(null);
    try {
      const r = await base44.functions.invoke("phoneGateway", { action: "status" });
      setStatus(r.data);
    } catch (e) {
      setError(e?.response?.data?.error || e.message);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const connect = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await base44.functions.invoke("phoneGateway", { action: "register_webhooks" });
      setResult(r.data.ok
        ? { ok: true, text: "Phone connected: incoming texts and delivery reports will now come into the PSA." }
        : { ok: false, text: r.data.error || r.data.results?.filter((x) => !x.ok).map((x) => `${x.event}: ${x.error}`).join("; ") });
      load();
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const testSms = async () => {
    setBusy(true); setResult(null);
    try {
      const r = await base44.functions.invoke("phoneGateway", { action: "test_sms", to: testTo });
      setResult(r.data.ok
        ? { ok: true, text: `Test text sent to ${r.data.to} via ${r.data.provider === "phone" ? "your mobile" : "Twilio"}.` }
        : { ok: false, text: r.data.error });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  const testPopup = async () => {
    setBusy(true); setResult(null);
    try {
      await base44.functions.invoke("incomingCall", { action: "simulate", from: testCaller.trim() });
      setResult({ ok: true, text: `Pretend call from ${testCaller.trim()} sent: the caller pop-up should appear in a few seconds.` });
    } catch (e) { setResult({ ok: false, text: e.message }); }
    setBusy(false);
  };

  if (loading) return <div className="text-sm text-muted-foreground p-4">Checking the phone set-up…</div>;
  if (error) return <div className="text-sm text-red-600 p-4">Couldn't load: {error}</div>;
  const s = status || {};
  const providerName = (p) => (p === "phone" ? "Mobile phone (EE number)" : p === "twilio" ? "Twilio" : "Not set up");
  const lastSeen = s.device?.last_seen ? new Date(s.device.last_seen).toLocaleString("en-GB") : null;
  const goodHooks = new Set((s.webhooks || []).filter((w) => !w.stale).map((w) => w.event));
  const allHooks = ["sms:received", "sms:sent", "sms:delivered", "sms:failed"].every((e) => goodHooks.has(e));
  const staleHooks = (s.webhooks || []).some((w) => w.stale);

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2"><Smartphone className="h-5 w-5" /> Phone, SMS &amp; Caller ID</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Your Android business phone sends and receives the PSA's texts and tells the PSA about calls, so customers only
          ever see one number. Usernames, passwords and secrets go in <code>.env</code> on the server.
        </p>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</p>
          <Button variant="ghost" size="sm" onClick={load}><RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh</Button>
        </div>
        <Row ok={s.phone_configured} label="SMS Gateway login" detail={s.phone_configured ? "set" : "add SMS_GATEWAY_USERNAME and SMS_GATEWAY_PASSWORD to .env"} />
        <Row ok={!!s.device} label="Phone online"
          detail={s.device ? `${s.device.name || s.device.model || "phone"}, last seen ${lastSeen}` : (s.device_error || "the SMS Gateway app hasn't connected yet")} />
        <Row ok={allHooks} label="Incoming texts and delivery reports" detail={allHooks ? `connected via ${s.hook_base}` : staleHooks ? `the phone is sending texts to an old address — press Connect phone below to send them to ${s.hook_base}` : "press Connect phone below"} />
        <Row ok={s.webhook_secret} label="Webhook secret" detail={s.webhook_secret ? "set" : "add INBOUND_WEBHOOK_SECRET to .env (any long random text)"} />
        <Row ok={s.dial_configured} label="Click-to-call" detail={s.dial_configured ? "phone numbers in the PSA ring out from your mobile" : "add MACRODROID_DIAL_URL to .env"} />
        <div className="text-sm pt-1">
          Everyday texts go via <strong>{providerName(s.sms_provider)}</strong>; bulk texts via <strong>{providerName(s.bulk_provider)}</strong>.
        </div>
        {s.app_url && !s.app_url.startsWith("https://") && (
          <div className="flex gap-2 text-xs text-amber-700"><AlertTriangle className="h-4 w-4" /> APP_URL should be https://psa.netevo.co.uk</div>
        )}
        <div className="flex flex-wrap gap-2 pt-2">
          <Button onClick={connect} disabled={busy || !s.phone_configured || !s.webhook_secret}><Link2 className="h-4 w-4 mr-1.5" /> Connect phone</Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Send a test text</p>
        <div className="flex gap-2">
          <Input value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Mobile number, e.g. 07700 900123" className="max-w-xs" />
          <Button onClick={testSms} disabled={busy || !testTo}><Send className="h-4 w-4 mr-1.5" /> Send test</Button>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Test the caller pop-up</p>
        <p className="text-sm text-muted-foreground">Pretends a call is coming in from this number, without ringing anything.</p>
        <div className="flex gap-2">
          <Input value={testCaller} onChange={(e) => setTestCaller(e.target.value)} placeholder="A client's number" className="max-w-xs"
            onKeyDown={(e) => e.key === "Enter" && testCaller.trim() && testPopup()} />
          <Button variant="outline" onClick={testPopup} disabled={busy || !testCaller.trim()}>Simulate call</Button>
        </div>
      </div>

      {result && (
        <div className={`text-sm rounded-lg p-3 ${result.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{result.text}</div>
      )}

      {s.urls && (
        <div className="bg-card border border-border rounded-xl p-5 space-y-4">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">MacroDroid web addresses</p>
          <p className="text-sm text-muted-foreground">
            Paste each into the matching MacroDroid macro's <em>HTTP Request</em> action. Then, with the
            cursor at the very end, tap the <em>…</em> (Magic Text) button and pick <em>Call number</em>.
          </p>
          <CopyLine label="Incoming call (trigger: Call Incoming)" value={s.urls.call_ringing} />
          <CopyLine label="Outgoing call (trigger: Call Outgoing)" value={s.urls.call_outgoing} />
          <CopyLine label="Missed call (trigger: Call Missed)" value={s.urls.call_missed} />
          <p className="text-xs text-muted-foreground">These contain your webhook secret. Don't share them.</p>
        </div>
      )}

      <ContactsOnPhone />
    </div>
  );
}

/** Managed Services clients as a read-only address book the phone keeps in sync (CardDAV, via DAVx⁵). */
function ContactsOnPhone() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const call = async (action) => {
    setBusy(action); setErr("");
    try {
      const r = await base44.functions.invoke("contactsSync", { action });
      if (r.data?.error) throw new Error(r.data.error);
      setD(r.data);
    } catch (e) { setErr(e?.response?.data?.error || e.message); }
    setBusy("");
  };
  useEffect(() => { call("get"); }, []);
  if (!d) return err ? <p className="text-sm text-red-600">{err}</p> : null;
  const when = (t) => t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-1">Contacts on your phone</p>
        <span className={`text-xs px-2 py-0.5 rounded-full border ${d.enabled ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-muted text-muted-foreground border-border"}`}>{d.enabled ? "On" : "Off"}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        Puts your {d.clients} Managed Services clients and their {d.contacts} other contacts on the phone, in their own
        "Netevo clients" address book. The phone checks for new and changed contacts by itself, and removes ones that
        stop being Managed Services. It's read-only: change contacts here in the PSA.
      </p>
      {d.enabled && (
        <div className="space-y-3">
          <CopyLine label="Base URL" value={d.server} />
          <CopyLine label="User name" value={d.username} />
          {d.password
            ? <CopyLine label="Password (shown once: put it in DAVx⁵ now)" value={d.password} hint="Copy it into DAVx⁵ now. It isn't shown again; make a new one if you lose it." />
            : <p className="text-xs text-muted-foreground">Password: set {when(d.set_up_at)}{d.set_up_by ? ` by ${d.set_up_by}` : ""}. Make a new one if you've lost it; the phone then needs the new one.</p>}
          <p className="text-xs text-muted-foreground">{d.last_sync_at ? `Phone last synced ${when(d.last_sync_at)}.` : "No phone has synced yet."}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!!busy} onClick={() => { if (!d.enabled || window.confirm("Make a new password? The phone will stop syncing until you enter the new one in DAVx⁵.")) call("setup"); }}>
          {busy === "setup" ? <RefreshCw className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}{d.enabled ? "Make a new password" : "Turn on"}
        </Button>
        {d.enabled && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { if (window.confirm("Turn off? The phone can no longer sync, and DAVx⁵ will say the login failed.")) call("disable"); }}>Turn off</Button>}
      </div>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium text-foreground">Set up on the phone (about 3 minutes)</summary>
        <ol className="list-decimal ml-5 mt-2 space-y-1">
          <li>Install <strong>DAVx⁵</strong> from the Play Store (free from F-Droid; small one-off fee on Play).</li>
          <li>Open it, tap <strong>+</strong>, choose <strong>Login with URL and user name</strong>.</li>
          <li>Paste the Base URL, user name and password above, then tap <strong>Login</strong>.</li>
          <li>Leave <em>Contact group method</em> as it is and tap <strong>Create account</strong>.</li>
          <li>On the <strong>CardDAV</strong> tab, tick <strong>Netevo clients</strong>, then tap the sync button.</li>
          <li>In DAVx⁵ settings, set the sync interval (e.g. every hour). Allow it to run in the background when asked.</li>
        </ol>
        <p className="mt-2">The contacts appear in the phone's Contacts app under the DAVx⁵ account, so caller ID shows the client's name.</p>
      </details>
    </div>
  );
}
