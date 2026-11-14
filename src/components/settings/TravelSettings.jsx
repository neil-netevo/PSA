import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Car, CheckCircle2, AlertTriangle, Loader2, Save } from "lucide-react";

// Settings → Travel & Traffic: where you start from, how early to arrive, when to warn.
// Stored as AppSetting records in category "travel" (read by shared/travel.ts).

const KEYS = ["home_address", "buffer_minutes", "warn_minutes", "watch"];

export default function TravelSettings() {
  const [rows, setRows] = useState({});
  const [form, setForm] = useState({ home_address: "", buffer_minutes: "10", warn_minutes: "10", watch: "true" });
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [to, setTo] = useState("");
  const [test, setTest] = useState(null);
  const [testing, setTesting] = useState(false);

  const load = async () => {
    const list = await base44.entities.AppSetting.filter({ category: "travel" }).catch(() => []);
    const byKey = Object.fromEntries(list.map((r) => [r.key, r]));
    setRows(byKey);
    const st = await base44.functions.invoke("appointmentTravel", { op: "status" }).then((r) => r.data).catch(() => null);
    setStatus(st);
    setForm((f) => ({
      ...f,
      ...Object.fromEntries(KEYS.filter((k) => byKey[k]).map((k) => [k, String(byKey[k].value ?? "")])),
      home_address: byKey.home_address?.value || st?.home || "",
    }));
  };
  useEffect(() => { load(); }, []);

  const save = async () => {
    setSaving(true);
    for (const k of KEYS) {
      const value = String(form[k] ?? "");
      if (rows[k]) await base44.entities.AppSetting.update(rows[k].id, { value });
      else await base44.entities.AppSetting.create({ category: "travel", key: k, value });
    }
    await load();
    setSaving(false); setSaved(true); setTimeout(() => setSaved(false), 2500);
  };

  const runTest = async () => {
    setTesting(true); setTest(null);
    const r = await base44.functions.invoke("appointmentTravel", { op: "test", to }).then((x) => x.data).catch((e) => ({ ok: false, error: e?.response?.data?.error || e.message }));
    setTest(r); setTesting(false);
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold flex items-center gap-2"><Car className="h-5 w-5 text-primary" /> Travel & Traffic</h2>
        <p className="text-sm text-muted-foreground mt-1">
          For on-site appointments the PSA works out the drive — from home, or from the previous appointment that day —
          with the traffic expected at that time, shows when to leave, and reminds you before then. On the day it watches
          live traffic and warns you if you need to leave earlier or will be late.
        </p>
      </div>

      <div className={`rounded-xl border p-4 text-sm flex gap-2 ${status?.provider ? "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30" : "border-amber-300 bg-amber-50 dark:bg-amber-950/30"}`}>
        {status?.provider ? <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 flex-shrink-0" /> : <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />}
        <div className="text-foreground">
          {status?.provider
            ? <>Traffic service: <strong>{status.provider === "tomtom" ? "TomTom" : "Google Maps"}</strong> — connected.</>
            : <>No traffic service yet. Get a free key from <strong>developer.tomtom.com</strong> (2,500 look-ups a day, no card needed), add <code>TOMTOM_API_KEY=…</code> to <code>/srv/netevo-psa/.env</code> and run <code>docker compose up -d app</code>. A Google Maps key (<code>GOOGLE_MAPS_API_KEY</code>, Routes API) works too.</>}
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div>
          <label className="text-sm font-medium text-foreground block mb-1">Home address (where your day starts)</label>
          <textarea value={form.home_address} onChange={(e) => set("home_address", e.target.value)} rows={3}
            className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2" placeholder="Include the postcode" />
          <p className="text-xs text-muted-foreground mt-1">Defaults to the company address. The postcode matters most.</p>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-medium text-foreground block mb-1">Arrive early by (minutes)</label>
            <Input type="number" min={0} max={60} value={form.buffer_minutes} onChange={(e) => set("buffer_minutes", e.target.value)} className="bg-background" />
            <p className="text-xs text-muted-foreground mt-1">Parking, finding the door, unloading.</p>
          </div>
          <div>
            <label className="text-sm font-medium text-foreground block mb-1">Warn me when traffic adds (minutes)</label>
            <Input type="number" min={3} max={60} value={form.warn_minutes} onChange={(e) => set("warn_minutes", e.target.value)} className="bg-background" />
            <p className="text-xs text-muted-foreground mt-1">Compared with the planned leave-by time.</p>
          </div>
        </div>
        <label className="flex items-start justify-between gap-4 cursor-pointer">
          <span>
            <span className="text-sm text-foreground block">Watch live traffic on the day</span>
            <span className="text-xs text-muted-foreground">From 3 hours before you need to leave: checks every 10 minutes (every 5 in the last 45).</span>
          </span>
          <Switch checked={form.watch !== "false"} onCheckedChange={(v) => set("watch", v ? "true" : "false")} />
        </label>
        <Button onClick={save} disabled={saving} size="sm">
          {saving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />} {saved ? "Saved" : "Save"}
        </Button>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <p className="text-sm font-medium text-foreground">Try it</p>
        <div className="flex gap-2">
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="A client's postcode, e.g. WS11 1DB" className="bg-background" />
          <Button variant="outline" onClick={runTest} disabled={testing || !to.trim()}>{testing ? <Loader2 className="h-4 w-4 animate-spin" /> : "Drive from home now"}</Button>
        </div>
        {test && <p className={`text-sm ${test.ok ? "text-foreground" : "text-red-600"}`}>{test.ok ? test.text : test.error}</p>}
      </div>

      <div className="text-xs text-muted-foreground space-y-1">
        <p><strong>How alerts reach you:</strong> in the bell, and on your phone if Phone Notifications are on ("Appointment reminders and traffic").</p>
        <p><strong>Per appointment:</strong> choose "Remind me" (5 minutes to 2 hours before you need to leave) and "Travelling from" in the appointment form.</p>
      </div>
    </div>
  );
}
