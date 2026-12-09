import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const FIELDS = [
  ["prospects", "New prospects added", "per month"],
  ["meetings", "First meetings held", "per month"],
  ["proposals", "Proposals sent", "per month"],
  ["won", "Clients won", "per month; 1.5 shows as \"1 to 2\""],
];

/** Settings → Sales Targets: the monthly targets the Pipeline page and Sales weekly report measure against. */
export default function SalesTargetsSettings() {
  const [t, setT] = useState(null);
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    base44.functions.invoke("prospects", { action: "targets" }).then(r => setT(r.data.targets)).catch(e => setMsg({ error: true, text: errOf(e) }));
    base44.entities.User.list().then(u => setUsers((u || []).filter(x => ["admin", "manager", "sales"].includes(x.role)))).catch(() => {});
  }, []);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { const r = await base44.functions.invoke("prospects", { action: "save_targets", targets: t }); setT(r.data.targets); setMsg({ text: "Saved." }); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(false);
  };
  if (!t) return msg ? <p className="text-sm text-red-600">{msg.text}</p> : <Loader2 className="h-4 w-4 animate-spin" />;
  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-5 max-w-xl">
      <div>
        <h2 className="font-semibold text-foreground">Sales targets</h2>
        <p className="text-sm text-muted-foreground">Monthly targets for the Pipeline page progress bars and the Sales weekly email.</p>
      </div>
      <div className="space-y-3">
        {FIELDS.map(([k, label, hint]) => (
          <div key={k} className="grid grid-cols-[1fr_120px] gap-3 items-center">
            <div><p className="text-sm font-medium text-foreground">{label}</p><p className="text-xs text-muted-foreground">{hint}</p></div>
            <Input type="number" min="0" step={k === "won" ? "0.5" : "1"} value={t[k]} onChange={e => setT({ ...t, [k]: e.target.value })} />
          </div>
        ))}
        <div className="grid grid-cols-[1fr_220px] gap-3 items-center pt-2 border-t border-border">
          <div><p className="text-sm font-medium text-foreground">Default task owner</p><p className="text-xs text-muted-foreground">Automatic pipeline tasks go to the prospect's sales owner, or to this person</p></div>
          <select className="h-9 rounded-md bg-background border border-input text-sm px-2" value={t.default_owner || ""} onChange={e => setT({ ...t, default_owner: e.target.value || null })}>
            <option value="">Unassigned</option>
            {users.map(u => <option key={u.id} value={u.email}>{u.full_name || u.email}</option>)}
          </select>
        </div>
      </div>
      {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}
      <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}Save targets</Button>
    </div>
  );
}
