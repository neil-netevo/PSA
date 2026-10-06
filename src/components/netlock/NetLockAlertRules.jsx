import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Play, Bell, CheckCircle, AlertTriangle, X, RefreshCw } from "lucide-react";

const METRICS = [
  { value: "cpu_usage", label: "CPU Usage (%)" },
  { value: "ram_usage", label: "RAM Usage (%)" },
  { value: "disk_usage", label: "Disk Usage (%)" },
  { value: "device_offline", label: "Device Offline" },
  { value: "event_keyword", label: "Event Contains Keyword" },
];

const CONDITIONS = [
  { value: "gt", label: "Greater than (>)" },
  { value: "lt", label: "Less than (<)" },
  { value: "eq", label: "Equals (=)" },
  { value: "contains", label: "Contains" },
];

export default function NetLockAlertRules({ tenants = [] }) {
  const [rules, setRules] = useState([]);
  const [fired, setFired] = useState([]);
  const [tab, setTab] = useState("rules");
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const r = await base44.entities.NetLockAlertRule.list("-created_date");
      await new Promise(resolve => setTimeout(resolve, 500));
      const f = await base44.entities.NetLockAlertFired.list("-created_date", 100);
      setRules(r);
      setFired(f);
    } catch (err) {
      console.error("Failed to load NetLock alerts:", err);
    }
    setLoading(false);
  };

  useEffect(() => { loadData(); }, []);

  const deleteRule = async (id) => {
    if (!confirm("Delete this alert rule?")) return;
    await base44.entities.NetLockAlertRule.delete(id);
    loadData();
  };

  const toggleRule = async (rule) => {
    await base44.entities.NetLockAlertRule.update(rule.id, { enabled: !rule.enabled });
    loadData();
  };

  const acknowledgeAlert = async (id) => {
    await base44.entities.NetLockAlertFired.update(id, { acknowledged: true });
    loadData();
  };

  const runCheck = async () => {
    setRunning(true);
    setRunResult(null);
    const res = await base44.functions.invoke("netlockCheckAlerts", {});
    setRunResult(res.data);
    setRunning(false);
    loadData();
  };

  const openCount = fired.filter(f => !f.acknowledged).length;

  return (
    <div className="p-6 space-y-4 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">NetLock Alert Rules</h2>
          <p className="text-sm text-muted-foreground">Configure rules to detect issues and receive email notifications.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={runCheck} disabled={running}>
            <Play className={`h-3.5 w-3.5 ${running ? "animate-spin" : ""}`} />
            {running ? "Checking..." : "Run Check Now"}
          </Button>
          <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)} disabled={adding}>
            <Plus className="h-3.5 w-3.5" /> Add Rule
          </Button>
        </div>
      </div>

      {runResult && (
        <div className={`flex items-center gap-2 p-3 rounded-lg text-sm border ${runResult.error ? "bg-red-50 border-red-200 text-red-700" : "bg-green-50 border-green-200 text-green-700"}`}>
          {runResult.error ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle className="h-4 w-4" />}
          {runResult.error ? runResult.error : `Check complete: ${runResult.fired} alert(s) fired across ${runResult.devices} devices.`}
          <button onClick={() => setRunResult(null)} className="ml-auto"><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex border-b border-border gap-4">
        <button onClick={() => setTab("rules")} className={`pb-2 text-sm font-medium border-b-2 transition-colors ${tab === "rules" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          Rules ({rules.length})
        </button>
        <button onClick={() => setTab("fired")} className={`pb-2 text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 ${tab === "fired" ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
          Fired Alerts
          {openCount > 0 && <span className="bg-red-500 text-white text-xs px-1.5 py-0.5 rounded-full">{openCount}</span>}
        </button>
      </div>

      {tab === "rules" && (
        <div className="space-y-3">
          {adding && (
            <AddRuleForm
              tenants={tenants}
              onSave={async (data) => {
                await base44.entities.NetLockAlertRule.create(data);
                setAdding(false);
                loadData();
              }}
              onCancel={() => setAdding(false)}
            />
          )}

          {loading && <p className="text-sm text-muted-foreground py-4">Loading...</p>}

          {!loading && rules.length === 0 && !adding && (
            <div className="text-center py-10 text-muted-foreground text-sm">
              No alert rules yet. Add one to start monitoring your devices.
            </div>
          )}

          {rules.map(rule => (
            <div key={rule.id} className={`border rounded-xl p-4 flex items-start gap-3 ${rule.enabled ? "border-border bg-card" : "border-border/50 bg-muted/30 opacity-60"}`}>
              <Bell className={`h-4 w-4 mt-0.5 flex-shrink-0 ${rule.enabled ? "text-primary" : "text-muted-foreground"}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm">{rule.name}</span>
                  <Badge variant="outline" className="text-xs">{METRICS.find(m => m.value === rule.metric)?.label || rule.metric}</Badge>
                  <Badge variant="outline" className="text-xs">{CONDITIONS.find(c => c.value === rule.condition)?.label || rule.condition} {rule.threshold}</Badge>
                  {rule.tenant_id && <Badge variant="outline" className="text-xs text-purple-600 border-purple-300">{tenants.find(t => String(t.id) === rule.tenant_id)?.name_decoded || "Specific tenant"}</Badge>}
                </div>
                <p className="text-xs text-muted-foreground mt-1">Notify: {rule.notify_email}{rule.last_checked ? ` · Last checked: ${new Date(rule.last_checked).toLocaleString("en-GB")}` : ""}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <Button size="sm" variant="outline" className={`h-7 text-xs ${rule.enabled ? "text-amber-600 border-amber-300" : "text-green-600 border-green-300"}`} onClick={() => toggleRule(rule)}>
                  {rule.enabled ? "Disable" : "Enable"}
                </Button>
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive" onClick={() => deleteRule(rule.id)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "fired" && (
        <div className="space-y-2">
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" onClick={loadData}>
              <RefreshCw className="h-3 w-3" /> Refresh
            </Button>
          </div>
          {fired.length === 0 && <p className="text-center py-10 text-muted-foreground text-sm">No alerts fired yet.</p>}
          {fired.map(alert => (
            <div key={alert.id} className={`border rounded-xl p-4 flex items-start gap-3 ${alert.acknowledged ? "opacity-50 bg-muted/20" : "bg-red-50 border-red-200 dark:bg-red-900/10 dark:border-red-800"}`}>
              <AlertTriangle className={`h-4 w-4 mt-0.5 flex-shrink-0 ${alert.acknowledged ? "text-muted-foreground" : "text-red-500"}`} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{alert.rule_name}</span>
                  <Badge variant="outline" className="text-xs">{alert.device_name}</Badge>
                  {alert.tenant_name && <span className="text-xs text-muted-foreground">{alert.tenant_name}</span>}
                </div>
                <p className="text-sm mt-1 text-foreground">{alert.message}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{new Date(alert.created_date).toLocaleString("en-GB")} · Value: {alert.value}</p>
              </div>
              {!alert.acknowledged && (
                <Button size="sm" variant="outline" className="h-7 text-xs text-green-600 border-green-300 flex-shrink-0" onClick={() => acknowledgeAlert(alert.id)}>
                  <CheckCircle className="h-3 w-3 mr-1" /> Ack
                </Button>
              )}
              {alert.acknowledged && <Badge variant="outline" className="text-xs text-muted-foreground flex-shrink-0">Acknowledged</Badge>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AddRuleForm({ tenants, onSave, onCancel }) {
  const [form, setForm] = useState({ name: "", metric: "cpu_usage", condition: "gt", threshold: "80", notify_email: "", tenant_id: "", enabled: true });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div className="border border-primary/20 rounded-xl p-4 bg-primary/10 dark:bg-primary/5 space-y-3">
      <p className="text-sm font-medium">New Alert Rule</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <label className="text-xs text-muted-foreground mb-1 block">Rule Name *</label>
          <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="e.g. High CPU Alert" value={form.name} onChange={e => set("name", e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Metric</label>
          <select className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={form.metric} onChange={e => set("metric", e.target.value)}>
            {METRICS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Condition</label>
          <select className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={form.condition} onChange={e => set("condition", e.target.value)}>
            {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Threshold</label>
          <input className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="e.g. 80 or keyword" value={form.threshold} onChange={e => set("threshold", e.target.value)} />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Tenant (optional)</label>
          <select className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" value={form.tenant_id} onChange={e => set("tenant_id", e.target.value)}>
            <option value="">All tenants</option>
            {tenants.map(t => <option key={t.id} value={String(t.id)}>{t.name_decoded || t.name}</option>)}
          </select>
        </div>
        <div className="col-span-2">
          <label className="text-xs text-muted-foreground mb-1 block">Notify Email *</label>
          <input type="email" className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="alerts@yourcompany.com" value={form.notify_email} onChange={e => set("notify_email", e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onSave(form)} disabled={!form.name || !form.notify_email}>Save Rule</Button>
        <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}