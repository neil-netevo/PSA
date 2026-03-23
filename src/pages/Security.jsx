import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldCheck, Plus, Eye, EyeOff, Lock, Key, Search, AlertTriangle, Play, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Security() {
  const [tab, setTab] = useState("credentials");
  const [credentials, setCredentials] = useState([]);
  const [penTests, setPenTests] = useState([]);
  const [clients, setClients] = useState([]);
  const [showPasswordId, setShowPasswordId] = useState(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ name: "", credential_type: "Login", username: "", encrypted_password: "", url: "", notes: "" });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.SecureCredential.list(),
      base44.entities.PenTestResult.list("-created_date"),
      base44.entities.Client.list()
    ]).then(([c, p, cl]) => { setCredentials(c); setPenTests(p); setClients(cl); setLoading(false); });
  }, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const saveCredential = async () => {
    await base44.entities.SecureCredential.create(form);
    const creds = await base44.entities.SecureCredential.list();
    setCredentials(creds);
    setShowModal(false);
    setForm({ name: "", credential_type: "Login", username: "", encrypted_password: "", url: "", notes: "" });
  };

  const startPenTest = async () => {
    const clientId = prompt("Client ID (or leave blank):") || "";
    const target = prompt("Target IP/Domain:");
    if (!target) return;
    const type = prompt("Test type (Port Scan/Vulnerability Scan/Web App Scan/Network Audit/Full Assessment):") || "Port Scan";
    await base44.entities.PenTestResult.create({ client_id: clientId, target, test_type: type, status: "Scheduled", findings: [] });
    const tests = await base44.entities.PenTestResult.list("-created_date");
    setPenTests(tests);
  };

  const filteredCreds = credentials.filter(c => c.name?.toLowerCase().includes(search.toLowerCase()) || c.username?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-white flex items-center gap-2"><ShieldCheck className="h-6 w-6 text-blue-400" /> Security</h1>

      <div className="flex gap-1 border-b border-slate-800">
        {[["credentials", "Credentials Vault"], ["pentest", "Pen Testing"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm transition-colors border-b-2 ${tab === k ? "border-blue-500 text-blue-400" : "border-transparent text-slate-400 hover:text-white"}`}>{l}</button>
        ))}
      </div>

      {tab === "credentials" && (
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search credentials..." className="pl-9 bg-slate-900 border-slate-700 text-white" />
            </div>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700" onClick={() => setShowModal(true)}>
              <Plus className="h-4 w-4 mr-1" /> Add Credential
            </Button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-800">
                  <th className="px-4 py-3 text-left text-xs text-slate-400">Name</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">Type</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">Username</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">URL/Host</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">Password</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={6} className="text-center py-12 text-slate-500">Loading...</td></tr>
                  : filteredCreds.length === 0 ? <tr><td colSpan={6} className="text-center py-12 text-slate-500">No credentials found</td></tr>
                    : filteredCreds.map(c => (
                      <tr key={c.id} className="border-b border-slate-800/50 hover:bg-slate-800/50">
                        <td className="px-4 py-3 font-medium text-white">{c.name}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-slate-700 text-slate-300 text-xs">{c.credential_type}</span></td>
                        <td className="px-4 py-3 text-slate-400 font-mono text-xs">{c.username}</td>
                        <td className="px-4 py-3 text-slate-400 text-xs">{c.url}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-slate-400">
                              {showPasswordId === c.id ? c.encrypted_password : "••••••••••••"}
                            </span>
                            <button onClick={() => setShowPasswordId(showPasswordId === c.id ? null : c.id)} className="text-slate-500 hover:text-white">
                              {showPasswordId === c.id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Button variant="ghost" size="sm" className="h-7 text-xs text-slate-400 hover:text-white" onClick={() => {
                            navigator.clipboard.writeText(c.encrypted_password);
                            alert("Password copied!");
                          }}>Copy</Button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "pentest" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button size="sm" className="bg-red-600 hover:bg-red-700" onClick={startPenTest}>
              <Play className="h-4 w-4 mr-1" /> New Pen Test
            </Button>
          </div>
          <div className="space-y-3">
            {penTests.length === 0 ? (
              <div className="text-center py-12 text-slate-500 bg-slate-900 border border-slate-800 rounded-xl">
                <ShieldCheck className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No penetration tests recorded</p>
              </div>
            ) : penTests.map(t => (
              <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-3">
                      <AlertTriangle className={`h-5 w-5 ${t.risk_score > 7 ? "text-red-400" : t.risk_score > 4 ? "text-yellow-400" : "text-green-400"}`} />
                      <div>
                        <p className="font-medium text-white">{t.target}</p>
                        <p className="text-xs text-slate-400">{t.test_type} • {getClientName(t.client_id)} • {new Date(t.created_date).toLocaleDateString("en-GB")}</p>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {t.risk_score && (
                      <div className="text-center">
                        <p className="text-xs text-slate-400">Risk</p>
                        <p className={`text-xl font-bold ${t.risk_score > 7 ? "text-red-400" : t.risk_score > 4 ? "text-yellow-400" : "text-green-400"}`}>{t.risk_score}/10</p>
                      </div>
                    )}
                    <span className={`px-2 py-0.5 rounded text-xs ${t.status === "Completed" ? "bg-green-500/20 text-green-400" : t.status === "Running" ? "bg-blue-500/20 text-blue-400" : "bg-slate-700 text-slate-400"}`}>{t.status}</span>
                  </div>
                </div>
                {(t.findings || []).length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-800 space-y-1">
                    {t.findings.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <span className={`w-2 h-2 rounded-full ${f.severity === "high" ? "bg-red-400" : f.severity === "medium" ? "bg-yellow-400" : "bg-green-400"}`} />
                        <span className="text-slate-300">{f.description || f.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl w-full max-w-lg">
            <div className="flex items-center justify-between p-4 border-b border-slate-800">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2"><Lock className="h-5 w-5 text-blue-400" /> Add Credential</h2>
              <Button variant="ghost" size="icon" onClick={() => setShowModal(false)}><span className="text-slate-400">×</span></Button>
            </div>
            <div className="p-4 space-y-3">
              {[["name", "Credential Name *"], ["username", "Username"], ["encrypted_password", "Password"], ["url", "URL / Host"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-slate-400 mb-1 block">{l}</label>
                  <Input type={k === "encrypted_password" ? "password" : "text"} value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="bg-slate-800 border-slate-700 text-white text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))} className="w-full rounded-md bg-slate-800 border border-slate-700 text-white text-sm px-3 py-2">
                  {["Login", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-slate-800">
              <Button variant="outline" onClick={() => setShowModal(false)} className="border-slate-700 text-slate-300">Cancel</Button>
              <Button onClick={saveCredential} disabled={!form.name} className="bg-blue-600 hover:bg-blue-700">Save</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}