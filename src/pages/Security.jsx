import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { ShieldCheck, Plus, Eye, EyeOff, Lock, Search, AlertTriangle, Play, X, Package } from "lucide-react";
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
  const [contacts, setContacts] = useState([]);
  const [form, setForm] = useState({ name: "", credential_type: "Login", client_id: "", contact_id: "", username: "", encrypted_password: "", url: "", notes: "" });
  const [loading, setLoading] = useState(true);
  const [showPenTestModal, setShowPenTestModal] = useState(false);
  const [products, setProducts] = useState([]);
  const [penTestForm, setPenTestForm] = useState({ client_id: "", target: "", test_type: "Port Scan", product_id: "", scope_notes: "" });
  const [productSearch, setProductSearch] = useState("");
  const [savingPenTest, setSavingPenTest] = useState(false);

  useEffect(() => {
    Promise.all([
      base44.entities.SecureCredential.list(),
      base44.entities.PenTestResult.list("-created_date"),
      base44.entities.Client.list(),
      base44.entities.Product.filter({ product_type: "Service" }),
    ]).then(([c, p, cl, prods]) => { setCredentials(c); setPenTests(p); setClients(cl); setProducts(prods); setLoading(false); });
  }, []);

  const getClientName = (id) => clients.find(c => c.id === id)?.company_name || "-";

  const loadContactsForClient = async (clientId) => {
    if (clientId) {
      const c = await base44.entities.ClientContact.filter({ client_id: clientId });
      setContacts(c);
    } else {
      setContacts([]);
    }
  };

  const saveCredential = async () => {
    await base44.entities.SecureCredential.create(form);
    const creds = await base44.entities.SecureCredential.list();
    setCredentials(creds);
    setShowModal(false);
    setForm({ name: "", credential_type: "Login", client_id: "", contact_id: "", username: "", encrypted_password: "", url: "", notes: "" });
    setContacts([]);
  };

  const savePenTest = async () => {
    if (!penTestForm.target) return;
    setSavingPenTest(true);
    const selectedProduct = products.find(p => p.id === penTestForm.product_id);
    await base44.entities.PenTestResult.create({
      client_id: penTestForm.client_id || undefined,
      target: penTestForm.target,
      test_type: penTestForm.test_type,
      scope_notes: penTestForm.scope_notes || (selectedProduct ? `Product: ${selectedProduct.name}` : ""),
      status: "Scheduled",
      findings: [],
    });
    const tests = await base44.entities.PenTestResult.list("-created_date");
    setPenTests(tests);
    setSavingPenTest(false);
    setShowPenTestModal(false);
    setPenTestForm({ client_id: "", target: "", test_type: "Port Scan", product_id: "", scope_notes: "" });
    setProductSearch("");
  };

  const filteredProducts = products.filter(p =>
    p.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  );

  const filteredCreds = credentials.filter(c => c.name?.toLowerCase().includes(search.toLowerCase()) || c.username?.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><ShieldCheck className="h-6 w-6 text-blue-500" /> Security</h1>

      <div className="flex gap-1 border-b border-border">
        {[["credentials", "Credentials Vault"], ["pentest", "Pen Testing"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm transition-colors border-b-2 ${tab === k ? "border-blue-500 text-blue-500" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>
        ))}
      </div>

      {tab === "credentials" && (
        <div className="space-y-4">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search credentials..." className="pl-9" />
            </div>
            <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white" onClick={() => setShowModal(true)}>
              <Plus className="h-4 w-4 mr-1" /> Add Credential
            </Button>
          </div>

          <div className="bg-card border border-border rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="px-4 py-3 text-left text-xs text-muted-foreground">Name</th>
                  <th className="px-4 py-3 text-left text-xs text-muted-foreground">Type</th>
                  <th className="px-4 py-3 text-left text-xs text-muted-foreground">Username</th>
                  <th className="px-4 py-3 text-left text-xs text-muted-foreground">URL/Host</th>
                  <th className="px-4 py-3 text-left text-xs text-muted-foreground">Password</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {loading ? <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">Loading...</td></tr>
                  : filteredCreds.length === 0 ? <tr><td colSpan={6} className="text-center py-12 text-muted-foreground">No credentials found</td></tr>
                    : filteredCreds.map(c => (
                      <tr key={c.id} className="border-b border-border hover:bg-muted/50">
                        <td className="px-4 py-3 font-medium text-foreground">{c.name}</td>
                        <td className="px-4 py-3"><span className="px-2 py-0.5 rounded bg-muted text-muted-foreground text-xs">{c.credential_type}</span></td>
                        <td className="px-4 py-3 text-muted-foreground font-mono text-xs">{c.username}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">{c.url}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-muted-foreground">
                              {showPasswordId === c.id ? c.encrypted_password : "••••••••••••"}
                            </span>
                            <button onClick={() => setShowPasswordId(showPasswordId === c.id ? null : c.id)} className="text-muted-foreground hover:text-foreground">
                              {showPasswordId === c.id ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => {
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
            <Button size="sm" className="bg-red-600 hover:bg-red-700 text-white" onClick={() => setShowPenTestModal(true)}>
              <Play className="h-4 w-4 mr-1" /> New Pen Test
            </Button>
          </div>
          <div className="space-y-3">
            {penTests.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground bg-card border border-border rounded-xl">
                <ShieldCheck className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>No penetration tests recorded</p>
              </div>
            ) : penTests.map(t => (
              <div key={t.id} className="bg-card border border-border rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className={`h-5 w-5 ${t.risk_score > 7 ? "text-red-500" : t.risk_score > 4 ? "text-yellow-500" : "text-green-500"}`} />
                    <div>
                      <p className="font-medium text-foreground">{t.target}</p>
                      <p className="text-xs text-muted-foreground">{t.test_type} • {getClientName(t.client_id)} • {new Date(t.created_date).toLocaleDateString("en-GB")}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {t.risk_score && (
                      <div className="text-center">
                        <p className="text-xs text-muted-foreground">Risk</p>
                        <p className={`text-xl font-bold ${t.risk_score > 7 ? "text-red-500" : t.risk_score > 4 ? "text-yellow-500" : "text-green-500"}`}>{t.risk_score}/10</p>
                      </div>
                    )}
                    <span className={`px-2 py-0.5 rounded text-xs ${t.status === "Completed" ? "bg-green-500/20 text-green-600" : t.status === "Running" ? "bg-blue-500/20 text-blue-600" : "bg-muted text-muted-foreground"}`}>{t.status}</span>
                  </div>
                </div>
                {(t.findings || []).length > 0 && (
                  <div className="mt-3 pt-3 border-t border-border space-y-1">
                    {t.findings.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-sm">
                        <span className={`w-2 h-2 rounded-full ${f.severity === "high" ? "bg-red-500" : f.severity === "medium" ? "bg-yellow-500" : "bg-green-500"}`} />
                        <span className="text-foreground">{f.description || f.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showPenTestModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-red-500" /> New Pen Test
              </h2>
              <button onClick={() => setShowPenTestModal(false)}><X className="h-5 w-5 text-muted-foreground" /></button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <select value={penTestForm.client_id} onChange={e => setPenTestForm(f => ({ ...f, client_id: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">— Select Client —</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Target IP / Domain / CIDR *</label>
                <Input placeholder="e.g. 192.168.1.0/24 or example.com" value={penTestForm.target} onChange={e => setPenTestForm(f => ({ ...f, target: e.target.value }))} className="text-sm" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Test Type</label>
                <select value={penTestForm.test_type} onChange={e => setPenTestForm(f => ({ ...f, test_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Port Scan", "Vulnerability Scan", "Web App Scan", "Network Audit", "Full Assessment"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block flex items-center gap-1"><Package className="h-3 w-3" /> Link to Product / Service (optional)</label>
                <Input placeholder="Search products..." value={productSearch} onChange={e => { setProductSearch(e.target.value); setPenTestForm(f => ({ ...f, product_id: "" })); }} className="text-sm mb-1" />
                {productSearch && filteredProducts.length > 0 && !penTestForm.product_id && (
                  <div className="border border-border rounded-lg divide-y divide-border max-h-36 overflow-y-auto bg-background">
                    {filteredProducts.map(p => (
                      <button key={p.id} className="w-full text-left px-3 py-2 text-sm hover:bg-muted flex items-center justify-between" onClick={() => { setPenTestForm(f => ({ ...f, product_id: p.id })); setProductSearch(p.name); }}>
                        <span>{p.name}</span>
                        <span className="text-xs text-muted-foreground">£{(p.sell_price || 0).toFixed(2)}</span>
                      </button>
                    ))}
                  </div>
                )}
                {penTestForm.product_id && (
                  <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-sm text-blue-700">
                    <Package className="h-3.5 w-3.5" />
                    {products.find(p => p.id === penTestForm.product_id)?.name}
                    <button className="ml-auto" onClick={() => { setPenTestForm(f => ({ ...f, product_id: "" })); setProductSearch(""); }}><X className="h-3.5 w-3.5" /></button>
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Scope / Notes</label>
                <textarea rows={2} value={penTestForm.scope_notes} onChange={e => setPenTestForm(f => ({ ...f, scope_notes: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2 resize-none" placeholder="e.g. Exclude 192.168.1.1, authorised by client on 24/04/2026" />
              </div>
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowPenTestModal(false)}>Cancel</Button>
              <Button onClick={savePenTest} disabled={!penTestForm.target || savingPenTest} className="bg-red-600 hover:bg-red-700 text-white">
                {savingPenTest ? "Saving..." : "Create Test"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-card border border-border rounded-xl w-full max-w-lg shadow-xl">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h2 className="text-lg font-semibold text-foreground flex items-center gap-2"><Lock className="h-5 w-5 text-blue-500" /> Add Credential</h2>
              <Button variant="ghost" size="icon" onClick={() => setShowModal(false)}><span className="text-muted-foreground">×</span></Button>
            </div>
            <div className="p-4 space-y-3">
              {[["name", "Credential Name *"], ["username", "Username"], ["encrypted_password", "Password"], ["url", "URL / Host"]].map(([k, l]) => (
                <div key={k}>
                  <label className="text-xs text-muted-foreground mb-1 block">{l}</label>
                  <Input type={k === "encrypted_password" ? "password" : "text"} value={form[k] || ""} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} className="text-sm" />
                </div>
              ))}
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Type</label>
                <select value={form.credential_type} onChange={e => setForm(f => ({ ...f, credential_type: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  {["Login", "API Key", "Certificate", "SSH Key", "Router/Switch", "WiFi", "Other"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Client</label>
                <select value={form.client_id || ""} onChange={e => { setForm(f => ({ ...f, client_id: e.target.value, contact_id: "" })); loadContactsForClient(e.target.value); }} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">None</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.company_name}</option>)}
                </select>
              </div>
              {contacts.length > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Contact</label>
                  <select value={form.contact_id || ""} onChange={e => setForm(f => ({ ...f, contact_id: e.target.value }))} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">None</option>
                    {contacts.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}{c.job_title ? ` (${c.job_title})` : ""}</option>)}
                  </select>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 p-4 border-t border-border">
              <Button variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
              <Button onClick={saveCredential} disabled={!form.name} className="bg-blue-600 hover:bg-blue-700 text-white">Save</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}