import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Server, Eye, EyeOff, CheckCircle2, XCircle, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function MeshCentralSettings() {
  const [config, setConfig] = useState({ server_url: "", username: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null); // null | "success" | "error"
  const [testMessage, setTestMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ category: "meshcentral" }).then(settings => {
      const map = {};
      settings.forEach(s => { map[s.key] = s.value; });
      setConfig({
        server_url: map["meshcentral_server_url"] || "",
        username: map["meshcentral_username"] || "",
        password: map["meshcentral_password"] || "",
      });
      setLoading(false);
    });
  }, []);

  const saveSetting = async (key, value) => {
    const existing = await base44.entities.AppSetting.filter({ key, category: "meshcentral" });
    if (existing.length > 0) {
      await base44.entities.AppSetting.update(existing[0].id, { value });
    } else {
      await base44.entities.AppSetting.create({ key, value, category: "meshcentral" });
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setTestResult(null);
    await Promise.all([
      saveSetting("meshcentral_server_url", config.server_url),
      saveSetting("meshcentral_username", config.username),
      saveSetting("meshcentral_password", config.password),
    ]);
    setSaving(false);
  };

  const handleTest = async () => {
    if (!config.server_url) { setTestResult("error"); setTestMessage("Server URL is required."); return; }
    setTesting(true);
    setTestResult(null);
    setTestMessage("");
    try {
      const url = config.server_url.replace(/\/$/, "");
      const response = await fetch(`${url}/`, { method: "GET", mode: "no-cors", signal: AbortSignal.timeout(5000) });
      // no-cors will give opaque response — if we get here, server is reachable
      setTestResult("success");
      setTestMessage(`Server reachable at ${url}`);
    } catch (err) {
      setTestResult("error");
      setTestMessage(err.message || "Unable to reach MeshCentral server. Check the URL and ensure CORS is allowed.");
    }
    setTesting(false);
  };

  if (loading) return <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>;

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white flex items-center gap-2 mb-1">
          <Server className="h-5 w-5 text-blue-400" /> MeshCentral Server
        </h2>
        <p className="text-sm text-slate-400">Configure the connection to your MeshCentral RMM server.</p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div>
          <label className="text-xs text-slate-400 mb-1 block">Server URL</label>
          <Input
            value={config.server_url}
            onChange={e => setConfig(c => ({ ...c, server_url: e.target.value }))}
            placeholder="https://mesh.yourcompany.com"
            className="bg-slate-800 border-slate-700 text-white"
          />
          <p className="text-xs text-slate-500 mt-1">Include protocol (https://). No trailing slash needed.</p>
        </div>

        <div>
          <label className="text-xs text-slate-400 mb-1 block">Username</label>
          <Input
            value={config.username}
            onChange={e => setConfig(c => ({ ...c, username: e.target.value }))}
            placeholder="admin@meshcentral.com"
            className="bg-slate-800 border-slate-700 text-white"
          />
        </div>

        <div>
          <label className="text-xs text-slate-400 mb-1 block">Password</label>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              value={config.password}
              onChange={e => setConfig(c => ({ ...c, password: e.target.value }))}
              placeholder="••••••••"
              className="bg-slate-800 border-slate-700 text-white pr-10"
            />
            <button onClick={() => setShowPassword(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white">
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Test result */}
        {testResult && (
          <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${testResult === "success" ? "bg-green-500/20 text-green-400 border border-green-500/30" : "bg-red-500/20 text-red-400 border border-red-500/30"}`}>
            {testResult === "success" ? <CheckCircle2 className="h-4 w-4 flex-shrink-0" /> : <XCircle className="h-4 w-4 flex-shrink-0" />}
            {testMessage}
          </div>
        )}

        <div className="flex gap-3 pt-1">
          <Button onClick={handleTest} disabled={testing || !config.server_url} variant="outline" className="border-slate-600 text-slate-300">
            {testing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Testing...</> : "Test Connection"}
          </Button>
          <Button onClick={handleSave} disabled={saving} className="bg-blue-600 hover:bg-blue-700">
            {saving ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Saving...</> : <><Save className="h-4 w-4 mr-1" /> Save</>}
          </Button>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-slate-300 mb-2">Current Configuration</h3>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">Server URL</span>
            <span className="text-slate-300 font-mono text-xs">{config.server_url || <span className="text-slate-600 italic">not set</span>}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Username</span>
            <span className="text-slate-300">{config.username || <span className="text-slate-600 italic">not set</span>}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Password</span>
            <span className="text-slate-600 italic">{config.password ? "••••••••" : "not set"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}