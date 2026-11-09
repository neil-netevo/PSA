import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { nlTest } from "@/lib/netlock";
import { Plus, Trash2, CheckCircle, XCircle, Loader2, Server, Wifi, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_SERVER = { name: "", url: "", username: "", password: "", type: "NetLock" };

export default function RMMSettings() {
  const [servers, setServers] = useState([]);
  const [form, setForm] = useState(DEFAULT_SERVER);
  const [testing, setTesting] = useState({});
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [syncInterval, setSyncInterval] = useState(30);
  const [pollInterval, setPollInterval] = useState(5);
  const [lastSync, setLastSync] = useState(null);
  const [lastPoll, setLastPoll] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [polling, setPolling] = useState(false);
  const [consoleUrl, setConsoleUrl] = useState("https://nl-webconsole.netevo.co.uk");
  const [savingConsoleUrl, setSavingConsoleUrl] = useState(false);
  const [testingApi, setTestingApi] = useState(false);
  const [apiTestResult, setApiTestResult] = useState(null);

  useEffect(() => {
    Promise.all([
      base44.entities.AppSetting.filter({ category: "rmm_server" }),
      base44.entities.AppSetting.filter({ key: "rmm_sync_interval" }),
      base44.entities.AppSetting.filter({ key: "rmm_last_sync" }),
      base44.entities.AppSetting.filter({ key: "rmm_poll_interval" }),
      base44.entities.AppSetting.filter({ key: "rmm_last_poll" }),
      base44.entities.AppSetting.filter({ key: "netlock_console_url" }),
    ]).then(([s, interval, lastSyncSetting, pollIntervalSetting, lastPollSetting, consoleUrlSetting]) => {
      setServers(s.map(r => ({ ...r, ...(r.value ? JSON.parse(r.value) : {}) })));
      if (interval[0]) setSyncInterval(parseInt(interval[0].value) || 30);
      if (lastSyncSetting[0]) setLastSync(lastSyncSetting[0].value);
      if (pollIntervalSetting[0]) setPollInterval(parseInt(pollIntervalSetting[0].value) || 5);
      if (lastPollSetting[0]) setLastPoll(lastPollSetting[0].value);
      if (consoleUrlSetting[0]?.value) setConsoleUrl(consoleUrlSetting[0].value);
      setLoading(false);
    });
  }, []);

  const saveConsoleUrl = async () => {
    setSavingConsoleUrl(true);
    const existing = await base44.entities.AppSetting.filter({ key: "netlock_console_url" });
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value: consoleUrl });
    } else {
      await base44.entities.AppSetting.create({ key: "netlock_console_url", category: "rmm", value: consoleUrl });
    }
    setSavingConsoleUrl(false);
  };

  const testApiConnection = async () => {
    setTestingApi(true);
    setApiTestResult(null);
    try {
      const r = await nlTest();
      setApiTestResult({ ok: true, message: `${r.message}${r.expires_at ? ` · token expires ${new Date(r.expires_at).toLocaleDateString("en-GB")}` : ""}` });
    } catch (err) {
      setApiTestResult({ ok: false, message: err.message || "Connection failed" });
    }
    setTestingApi(false);
  };

  const save = async () => {
    if (!form.name || !form.url) return;
    const record = await base44.entities.AppSetting.create({
      key: `rmm_server_${Date.now()}`,
      category: "rmm_server",
      value: JSON.stringify({ name: form.name, url: form.url, username: form.username, password: form.password, type: form.type })
    });
    setServers(prev => [...prev, { ...record, ...form }]);
    setForm(DEFAULT_SERVER);
  };

  const remove = async (id) => {
    await base44.entities.AppSetting.delete(id);
    setServers(prev => prev.filter(s => s.id !== id));
  };

  const startEdit = (server) => {
    setEditingId(server.id);
    setEditForm({ name: server.name, url: server.url, username: server.username || "", password: "" });
  };

  const saveEdit = async (server) => {
    const updated = { name: editForm.name, url: editForm.url, username: editForm.username, type: server.type };
    if (editForm.password) updated.password = editForm.password;
    await base44.entities.AppSetting.update(server.id, { value: JSON.stringify(updated) });
    setServers(prev => prev.map(s => s.id === server.id ? { ...s, ...updated } : s));
    setEditingId(null);
  };

  const saveSyncInterval = async (val) => {
    const v = parseInt(val);
    setSyncInterval(v);
    const existing = await base44.entities.AppSetting.filter({ key: "rmm_sync_interval" });
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value: String(v) });
    } else {
      await base44.entities.AppSetting.create({ key: "rmm_sync_interval", category: "rmm", value: String(v) });
    }
  };

  const savePollInterval = async (val) => {
    const v = parseInt(val);
    setPollInterval(v);
    const existing = await base44.entities.AppSetting.filter({ key: "rmm_poll_interval" });
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value: String(v) });
    } else {
      await base44.entities.AppSetting.create({ key: "rmm_poll_interval", category: "rmm", value: String(v) });
    }
  };

  const runManualSync = async () => {
    setSyncing(true);
    try {
      await base44.functions.invoke("netlockAutoSync", { force: true });
      setLastSync(new Date().toISOString());
    } catch (_) {}
    setSyncing(false);
  };

  const runManualPoll = async () => {
    setPolling(true);
    try {
      await base44.functions.invoke("netlockPoll", { force: true });
      setLastPoll(new Date().toISOString());
    } catch (_) {}
    setPolling(false);
  };

  const testConnectivity = async (server) => {
    setTesting(t => ({ ...t, [server.id]: true }));
    setResults(r => ({ ...r, [server.id]: null }));
    const res = await base44.functions.invoke("testRMMConnectivity", { url: server.url });
    setResults(r => ({ ...r, [server.id]: res.data }));
    setTesting(t => ({ ...t, [server.id]: false }));
  };

  if (loading) return <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-foreground">RMM Server Connections</h2>

      {/* Console URL */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Server className="h-4 w-4 text-primary" />
          <p className="text-sm font-medium text-foreground">NetLock Console URL</p>
        </div>
        <p className="text-xs text-muted-foreground">The URL opened by the "Console" button on the RMM page.</p>
        <div className="flex items-center gap-2">
          <Input
            value={consoleUrl}
            onChange={e => setConsoleUrl(e.target.value)}
            placeholder="https://nl-webconsole.netevo.co.uk"
            className="flex-1"
          />
          <Button size="sm" onClick={saveConsoleUrl} disabled={savingConsoleUrl}>
            {savingConsoleUrl ? "Saving..." : "Save"}
          </Button>
        </div>
      </div>

      {/* API Connection */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Wifi className="h-4 w-4 text-green-500" />
          <p className="text-sm font-medium text-foreground">NetLock RMM API Connection</p>
        </div>
        <p className="text-xs text-muted-foreground">
          Uses the <code className="text-xs bg-muted px-1 py-0.5 rounded">NETLOCK_RMM_API_TOKEN</code> secret (Bearer token, format <code className="text-xs bg-muted px-1 py-0.5 rounded">nlk_…</code>) against the <code className="text-xs bg-muted px-1 py-0.5 rounded">/v1</code> Public API.
          Create a token in NetLock Console → Settings → API tokens.
        </p>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={testApiConnection} disabled={testingApi}>
            {testingApi ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Wifi className="h-3.5 w-3.5 mr-1" />}
            {testingApi ? "Testing..." : "Test API Connection"}
          </Button>
          {apiTestResult && (
            <div className={`flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg ${apiTestResult.ok ? "bg-green-500/10 text-green-600" : "bg-red-500/10 text-red-500"}`}>
              {apiTestResult.ok
                ? <><CheckCircle className="h-3.5 w-3.5" /> {apiTestResult.message}{apiTestResult.devices != null ? ` (${apiTestResult.devices} devices)` : ""}</>
                : <><XCircle className="h-3.5 w-3.5" /> {apiTestResult.message}</>
              }
            </div>
          )}
        </div>
      </div>

      {/* Auto-Sync Settings */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Clock className="h-4 w-4 text-primary" />
          <p className="text-sm font-medium text-foreground">NetLock Auto-Sync</p>
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Sync Interval</label>
            <select
              value={syncInterval}
              onChange={e => saveSyncInterval(e.target.value)}
              className="border border-input bg-background text-sm rounded-md px-3 py-2"
            >
              <option value={0}>Disabled</option>
              <option value={15}>Every 15 mins</option>
              <option value={30}>Every 30 mins</option>
              <option value={60}>Every hour</option>
              <option value={120}>Every 2 hours</option>
              <option value={360}>Every 6 hours</option>
            </select>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Last Sync</p>
            <p className="text-sm text-foreground">{lastSync ? new Date(lastSync).toLocaleString("en-GB") : "Never"}</p>
          </div>
          <div className="flex items-end">
            <Button size="sm" variant="outline" className="gap-2" onClick={runManualSync} disabled={syncing}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Now"}
            </Button>
          </div>
        </div>
        {syncInterval > 0 && (
          <p className="text-xs text-muted-foreground">Tenants and devices will sync automatically every {syncInterval} minutes.</p>
        )}
      </div>

      {/* Live Device Polling */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 mb-1">
          <Wifi className="h-4 w-4 text-green-500" />
          <p className="text-sm font-medium text-foreground">Live Device Polling</p>
        </div>
        <p className="text-xs text-muted-foreground">Collects live device status, CPU, RAM, disk usage and health metrics from NetLock. Stored in RMM Nodes and metric history for trending.</p>
        <div className="flex items-center gap-4 flex-wrap">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Poll Interval</label>
            <select
              value={pollInterval}
              onChange={e => savePollInterval(e.target.value)}
              className="border border-input bg-background text-sm rounded-md px-3 py-2"
            >
              <option value={0}>Disabled</option>
              <option value={5}>Every 5 mins</option>
              <option value={10}>Every 10 mins</option>
              <option value={15}>Every 15 mins</option>
              <option value={30}>Every 30 mins</option>
              <option value={60}>Every hour</option>
            </select>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">Last Poll</p>
            <p className="text-sm text-foreground">{lastPoll ? new Date(lastPoll).toLocaleString("en-GB") : "Never"}</p>
          </div>
          <div className="flex items-end">
            <Button size="sm" variant="outline" className="gap-2" onClick={runManualPoll} disabled={polling}>
              <RefreshCw className={`h-3.5 w-3.5 ${polling ? "animate-spin" : ""}`} />
              {polling ? "Polling..." : "Poll Now"}
            </Button>
          </div>
        </div>
        {pollInterval > 0 && (
          <p className="text-xs text-muted-foreground">Live device metrics collected every {pollInterval} minutes. Automation runs every 5 mins and skips if interval not reached.</p>
        )}
      </div>

      {/* Add Server Form */}
      <div className="bg-card border border-border rounded-xl p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">Add RMM Server</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Name</label>
            <Input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. NetLock RMM" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground mb-1 block">Server URL</label>
            <Input value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://rmm.yourdomain.com" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Username (optional)</label>
            <Input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="admin" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-1 block">Password (optional)</label>
            <Input type="password" value={form.password || ""} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="••••••••" />
          </div>
        </div>
        <Button onClick={save} className="bg-primary hover:bg-primary/90" size="sm">
          <Plus className="h-4 w-4 mr-1" /> Add Server
        </Button>
      </div>

      {/* Server List */}
      {servers.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground text-sm">No RMM servers configured yet.</div>
      ) : (
        <div className="space-y-3">
          {servers.map(server => {
            const result = results[server.id];
            const isTesting = testing[server.id];
            return (
              <div key={server.id} className="bg-card border border-border rounded-xl p-4 space-y-3">
                {editingId === server.id ? (
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-foreground">Edit Server</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Name</label>
                        <Input value={editForm.name} onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))} />
                      </div>
                      <div className="md:col-span-2">
                        <label className="text-xs text-muted-foreground mb-1 block">Server URL</label>
                        <Input value={editForm.url} onChange={e => setEditForm(f => ({ ...f, url: e.target.value }))} />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Username</label>
                        <Input value={editForm.username} onChange={e => setEditForm(f => ({ ...f, username: e.target.value }))} placeholder="admin" />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Password</label>
                        <Input type="password" value={editForm.password} onChange={e => setEditForm(f => ({ ...f, password: e.target.value }))} placeholder="Leave blank to keep current" />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" className="bg-primary hover:bg-primary/90" onClick={() => saveEdit(server)}>Save</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                        <Server className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{server.name}</p>
                        <p className="text-xs text-muted-foreground font-mono truncate">{server.url}</p>
                        {server.username && <p className="text-xs text-muted-foreground">User: {server.username}</p>}
                      </div>
                      <span className="flex-shrink-0 px-2 py-0.5 rounded bg-muted text-xs text-muted-foreground">{server.type}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {result && (
                        <div className={`flex items-center gap-1 text-xs px-2 py-1 rounded-lg ${result.reachable ? "bg-green-500/10 text-green-600" : "bg-red-500/10 text-red-500"}`}>
                          {result.reachable
                            ? <><CheckCircle className="h-3.5 w-3.5" /> Online ({result.latency_ms}ms)</>
                            : <><XCircle className="h-3.5 w-3.5" /> Unreachable</>
                          }
                        </div>
                      )}
                      <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => testConnectivity(server)} disabled={isTesting}>
                        {isTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                        {isTesting ? "Testing..." : "Test"}
                      </Button>
                      <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => startEdit(server)}>Edit</Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-red-500" onClick={() => remove(server.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}