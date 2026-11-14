import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { BellRing, Smartphone, Trash2, Send, AlertTriangle, CheckCircle2, Share, PlusSquare } from "lucide-react";
import {
  currentSubscription, deviceName, disablePush, enablePush, isIOS, listDevices, pushSupport, removeDevice, savePrefs, sendTest,
} from "@/lib/push";

// Settings → Phone Notifications: PSA alerts on this phone/computer even when the PSA isn't open.

const KINDS = [
  { key: "calls", label: "Incoming calls", hint: "Who's calling, their open tickets — Open client / New ticket" },
  { key: "messages", label: "Texts and emails from clients", hint: "Inbound SMS and email — Open / New ticket / Mark read" },
  { key: "travel", label: "Appointment reminders and traffic", hint: "Leave-by reminders, traffic changes, running late, tight schedules" },
  { key: "other", label: "Everything else in the bell", hint: "Assignments, approvals, reminders, alerts — Open / Mark read" },
];
const DEFAULT = { calls: true, messages: true, travel: true, other: true };
const when = (d) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never");

export default function PushSettings() {
  const [support, setSupport] = useState(pushSupport());
  const [sub, setSub] = useState(null);
  const [devices, setDevices] = useState([]);
  const [prefs, setPrefs] = useState(DEFAULT);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = async () => {
    setSupport(pushSupport());
    const s = await currentSubscription().catch(() => null);
    const list = await listDevices().catch(() => []);
    setDevices(list);
    const mine = s && list.find((d) => d.endpoint === s.endpoint);
    setSub(mine ? s : null);
    if (mine) setPrefs(mine.prefs);
  };
  useEffect(() => { load(); }, []);

  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: e.message }); }
    await load(); setBusy(false);
  };

  const toggle = async (k, v) => {
    const next = { ...prefs, [k]: v };
    setPrefs(next);
    if (sub) await savePrefs(sub.endpoint, next).catch((e) => setMsg({ ok: false, text: e.message }));
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2"><BellRing className="h-5 w-5 text-primary" /> Phone Notifications</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Get the PSA's pop-ups on this phone or computer even when the PSA isn't open — with buttons to act on them
          straight from the notification. Turn it on separately on each device you use.
        </p>
      </div>

      {/* This device */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Smartphone className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate">This device: {deviceName()}</p>
              <p className={`text-xs ${sub ? "text-emerald-600" : "text-muted-foreground"}`}>{sub ? "Notifications on" : "Notifications off"}</p>
            </div>
          </div>
          {support === "ok" && (sub
            ? <Button variant="outline" size="sm" disabled={busy} onClick={() => run(disablePush, "Turned off on this device.")}>Turn off</Button>
            : <Button size="sm" disabled={busy} onClick={() => run(() => enablePush(prefs), "Turned on. Send a test to check.")}><BellRing className="h-4 w-4 mr-1.5" /> Turn on</Button>)}
        </div>

        {support === "needs-home-screen" && (
          <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3 text-sm space-y-1.5 text-foreground">
            <p className="font-medium">On iPhone, add the PSA to your Home Screen first</p>
            <p className="flex items-center gap-1.5">1. In Safari, tap <Share className="h-4 w-4 inline" /> Share</p>
            <p className="flex items-center gap-1.5">2. Tap <PlusSquare className="h-4 w-4 inline" /> Add to Home Screen, then Add</p>
            <p>3. Open the PSA from the new Home Screen icon, come back here and tap Turn on.</p>
            <p className="text-xs text-muted-foreground">iPhones show the notification and open the right page when tapped, but don't show the extra buttons.</p>
          </div>
        )}
        {support === "blocked" && (
          <p className="text-sm text-red-600 flex gap-1.5"><AlertTriangle className="h-4 w-4 flex-shrink-0 mt-0.5" /> Notifications are blocked for this site. Allow them in the browser's site settings (padlock icon → Permissions → Notifications), then reload.</p>
        )}
        {support === "unsupported" && <p className="text-sm text-muted-foreground">This browser can't receive notifications. On Android use Chrome; on iPhone use Safari (iOS 16.4 or later).</p>}
        {support === "insecure" && <p className="text-sm text-muted-foreground">Notifications need the secure address: open the PSA at https://psa.netevo.co.uk.</p>}

        {support === "ok" && (
          <div className="space-y-3 pt-1">
            {KINDS.map((k) => (
              <label key={k.key} className="flex items-start justify-between gap-4 cursor-pointer">
                <span>
                  <span className="text-sm text-foreground block">{k.label}</span>
                  <span className="text-xs text-muted-foreground">{k.hint}</span>
                </span>
                <Switch checked={!!prefs[k.key]} onCheckedChange={(v) => toggle(k.key, v)} />
              </label>
            ))}
            {!sub && <p className="text-xs text-muted-foreground">Pick what you want, then Turn on.</p>}
          </div>
        )}

        {sub && (
          <Button variant="outline" size="sm" disabled={busy} onClick={() => run(async () => {
            const r = await sendTest();
            if (!r.ok) throw new Error(`Couldn't deliver: ${(r.results || []).map((x) => x.error).filter(Boolean).join("; ") || "no devices"}`);
          }, "Test sent — it should arrive in a few seconds.")}>
            <Send className="h-4 w-4 mr-1.5" /> Send a test
          </Button>
        )}

        {msg && (
          <p className={`text-sm flex gap-1.5 ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>
            {msg.ok ? <CheckCircle2 className="h-4 w-4 mt-0.5" /> : <AlertTriangle className="h-4 w-4 mt-0.5" />} {msg.text}
          </p>
        )}
      </div>

      {/* All devices */}
      <div className="bg-card border border-border rounded-xl p-5 space-y-2">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your devices</p>
        {devices.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <ul className="divide-y divide-border">
            {devices.map((d) => (
              <li key={d.endpoint} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm text-foreground truncate">{d.device || "Device"}{sub?.endpoint === d.endpoint ? " (this one)" : ""}</p>
                  <p className="text-xs text-muted-foreground">
                    Added {when(d.created_date)} · last delivered {when(d.last_ok)}
                    {d.last_error ? <span className="text-red-600"> · {d.last_error}</span> : null}
                  </p>
                </div>
                <Button variant="ghost" size="icon" title="Remove" disabled={busy} onClick={() => run(() => removeDevice(d.endpoint))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        {isIOS() ? "" : "On Android, if notifications arrive late, set Chrome's battery use to Unrestricted (Settings → Apps → Chrome → Battery). "}
        Tapping a notification opens the PSA; if Cloudflare asks you to sign in, do so once and it remembers the device for the session length set in Cloudflare Access.
      </p>
    </div>
  );
}
