import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Activity, RefreshCw, Plus, Mail, Eye, Send, Pencil, Trash2, X, ExternalLink, Loader2, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";
import { PlanBadge } from "@/components/clients/ClientStatusEmailCard";

const LOOK = {
  ok: { label: "Running normally", cls: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30", dot: "bg-emerald-500" },
  minor: { label: "Issues reported", cls: "bg-amber-500/15 text-amber-700 border-amber-500/30", dot: "bg-amber-500" },
  major: { label: "Major outage", cls: "bg-red-500/15 text-red-600 border-red-500/30", dot: "bg-red-500" },
  unknown: { label: "Couldn't check", cls: "bg-slate-500/15 text-slate-600 border-slate-500/30", dot: "bg-slate-400" },
};
const KINDS = [
  ["statuspage", "Statuspage site (most providers)"],
  ["google_workspace", "Google Workspace"],
  ["aws", "AWS Health"],
  ["microsoft365", "Microsoft 365 public status"],
  ["azure", "Microsoft Azure"],
];
const when = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const clientLabel = (c) => c?.company_name || [c?.first_name, c?.last_name].filter(Boolean).join(" ") || "Client";
const call = async (payload) => {
  const r = await base44.functions.invoke("serviceStatus", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};

function Pill({ status, text }) {
  const l = LOOK[status] || LOOK.unknown;
  return <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${l.cls}`}><span className={`h-2 w-2 rounded-full ${l.dot}`} />{text || l.label}</span>;
}

export default function ServiceStatus() {
  const [user, setUser] = useState(null);
  const [sources, setSources] = useState([]);
  const [subs, setSubs] = useState([]);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [editSub, setEditSub] = useState(null);
  const [editSource, setEditSource] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(null);
  const [manage, setManage] = useState(false);
  const canEdit = ["admin", "manager"].includes(user?.role);

  const [managed, setManaged] = useState([]);
  const loadSubs = () => base44.entities.StatusReportSubscription.list("client_name", 500).then(setSubs).catch(() => setSubs([]));
  const loadManaged = () => base44.entities.Client.filter({ status: "Active", client_type: "Managed Services" }, "company_name", 2000).then(setManaged).catch(() => setManaged([]));
  const check = async (force) => {
    setChecking(true); setError("");
    try { const d = await call({ action: "check", force }); setSources(d.sources || []); }
    catch (e) { setError(e.message); }
    setChecking(false);
  };

  useEffect(() => { base44.auth.me().then(setUser).catch(() => {}); check(false); loadSubs(); loadManaged(); }, []);

  const subClients = new Set(subs.map(s => s.client_id));
  const managedMissing = managed.filter(c => !subClients.has(c.id));
  const managedNoEmail = managedMissing.filter(c => !String(c.email || "").trim());
  const includeManaged = async () => {
    const n = managedMissing.length - managedNoEmail.length;
    if (!confirm(`Turn on the daily status email for ${n} managed services client${n !== 1 ? "s" : ""}? It goes to each client's main email address from the next 8am run.${managedNoEmail.length ? ` ${managedNoEmail.length} have no email address and will be skipped.` : ""}`)) return;
    setBusy("bulk");
    try { const d = await call({ action: "include_managed" }); alert(`${d.created} turned on.${d.no_email?.length ? ` No email address: ${d.no_email.join(", ")}.` : ""}`); }
    catch (e) { alert(e.message); }
    setBusy(null); loadSubs();
  };

  const enabled = sources.filter(s => s.enabled !== false);
  const lastChecked = enabled.map(s => s.last_checked).filter(Boolean).sort().pop();
  const bad = enabled.filter(s => s.status === "minor" || s.status === "major");
  const nameOf = useMemo(() => Object.fromEntries(sources.map(s => [s.id, s.name])), [sources]);

  const doPreview = async (sub) => {
    setBusy(`p${sub.id}`);
    try { setPreview(await call({ action: "preview", subscription_id: sub.id })); } catch (e) { alert(e.message); }
    setBusy(null);
  };
  const sendNow = async (sub) => {
    if (!confirm(`Send today's status email to ${(sub.recipients || []).join(", ")} now?`)) return;
    setBusy(`s${sub.id}`);
    try { await call({ action: "send", subscription_id: sub.id }); } catch (e) { alert(`Not sent: ${e.message}`); }
    setBusy(null); loadSubs();
  };
  const removeSub = async (sub) => {
    if (!confirm(`Stop the daily status email for ${sub.client_name}?`)) return;
    await base44.entities.StatusReportSubscription.delete(sub.id); loadSubs();
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Activity className="h-6 w-6" /> Service Status</h1>
          <p className="text-muted-foreground text-sm mt-0.5">Outages at Microsoft, Google, Xero, Sage and other providers, from their official status pages. Clients who ask get a summary by email at 8am each working day.</p>
        </div>
        <div className="flex gap-2 items-center">
          <span className="text-xs text-muted-foreground">Checked {when(lastChecked)}</span>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => check(true)} disabled={checking}>
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} /> Check now
          </Button>
        </div>
      </div>

      {error && <div className="text-sm text-red-600 bg-red-500/10 border border-red-500/30 rounded-lg p-3">{error}</div>}

      <div className={`rounded-xl border p-4 text-sm font-medium ${bad.length ? (bad.some(s => s.status === "major") ? LOOK.major.cls : LOOK.minor.cls) : LOOK.ok.cls}`}>
        {!sources.length ? "Checking…" : bad.length ? `${bad.length} of ${enabled.length} services have issues: ${bad.map(s => s.name).join(", ")}` : `All ${enabled.length} services are running normally`}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {enabled.map(s => {
          const active = (s.issues || []).filter(i => i.state === "active");
          const fixed = (s.issues || []).filter(i => i.state === "resolved");
          return (
            <div key={s.id} className="bg-card border border-border rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-foreground">{s.name}</p>
                <Pill status={s.status} text={s.status === "ok" ? undefined : s.summary} />
              </div>
              {s.last_error && <p className="text-xs text-muted-foreground">Last check failed: {s.last_error}</p>}
              {active.map(i => (
                <div key={i.key} className={`text-xs border-l-2 pl-2 ${i.impact === "major" ? "border-red-500" : "border-amber-500"}`}>
                  <p className="font-medium text-foreground">{i.title}</p>
                  <p className="text-muted-foreground">Since {when(i.started)}{i.updated ? ` · updated ${when(i.updated)}` : ""}</p>
                  {i.detail && <p className="text-muted-foreground mt-0.5 line-clamp-3">{i.detail}</p>}
                  {i.url && <a href={i.url} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-1 mt-0.5">Details <ExternalLink className="h-3 w-3" /></a>}
                </div>
              ))}
              {fixed.length > 0 && <p className="text-xs text-emerald-700">Fixed in the last 24 hours: {fixed.map(i => i.title).join("; ")}</p>}
              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <span>Checked {when(s.last_checked)}</span>
                {s.status_url && <a href={s.status_url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1">Status page <ExternalLink className="h-3 w-3" /></a>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-card border border-border rounded-xl">
        <div className="flex items-center justify-between p-4 border-b border-border flex-wrap gap-2">
          <div>
            <h2 className="font-semibold text-foreground flex items-center gap-2"><Mail className="h-4 w-4" /> Daily email to clients</h2>
            <p className="text-xs text-muted-foreground">Sent at 8:00am Monday to Friday, except bank holidays.</p>
          </div>
          {canEdit && <Button size="sm" className="gap-1.5" onClick={() => setEditSub({ enabled: true, recipients: [], source_ids: [], only_when_issues: false })}><Plus className="h-3.5 w-3.5" /> Add client</Button>}
        </div>
        {canEdit && managedMissing.length > managedNoEmail.length && (
          <div className="mx-4 mt-4 flex items-center justify-between gap-3 flex-wrap rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
            <span>Managed services include this email. <strong>{managedMissing.length - managedNoEmail.length}</strong> managed client{managedMissing.length - managedNoEmail.length !== 1 ? "s don't" : " doesn't"} have it turned on yet. New managed clients get it automatically.</span>
            <Button size="sm" variant="outline" disabled={busy === "bulk"} onClick={includeManaged}>{busy === "bulk" ? "Turning on…" : "Turn on for all managed clients"}</Button>
          </div>
        )}
        {subs.length === 0 ? <p className="p-6 text-sm text-muted-foreground text-center">No clients receive the status email yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-border bg-muted/50">
                {["Client", "Plan", "Send to", "Services", "Last sent", ""].map(h => <th key={h} className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground whitespace-nowrap">{h}</th>)}
              </tr></thead>
              <tbody>
                {subs.map(sub => (
                  <tr key={sub.id} className={`border-b border-border ${sub.enabled === false ? "opacity-50" : ""}`}>
                    <td className="px-3 py-2.5 text-xs font-medium"><Link to={`/clients/${sub.client_id}`} className="hover:underline">{sub.client_name}</Link>{sub.enabled === false && <span className="text-muted-foreground"> (paused)</span>}</td>
                    <td className="px-3 py-2.5 text-xs"><PlanBadge plan={sub.plan} /></td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{(sub.recipients || []).join(", ") || <span className="text-red-600">No address</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">{sub.source_ids?.length ? sub.source_ids.map(id => nameOf[id]).filter(Boolean).join(", ") : "All standard services"}{sub.only_when_issues && <span className="block">Only when there are issues</span>}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{when(sub.last_sent_at)}{sub.last_result && <span className={`block ${/^Failed/.test(sub.last_result) ? "text-red-600" : ""}`}>{sub.last_result}</span>}</td>
                    <td className="px-3 py-2.5 text-xs whitespace-nowrap text-right">
                      <button title="Preview" onClick={() => doPreview(sub)} className="p-1.5 text-muted-foreground hover:text-foreground">{busy === `p${sub.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}</button>
                      {canEdit && <>
                        <button title="Send now" onClick={() => sendNow(sub)} className="p-1.5 text-muted-foreground hover:text-foreground">{busy === `s${sub.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}</button>
                        <button title="Edit" onClick={() => setEditSub(sub)} className="p-1.5 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                        <button title="Remove" onClick={() => removeSub(sub)} className="p-1.5 text-muted-foreground hover:text-red-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {canEdit && (
        <div className="bg-card border border-border rounded-xl">
          <button onClick={() => setManage(m => !m)} className="w-full flex items-center justify-between p-4 text-left">
            <span className="font-semibold text-foreground flex items-center gap-2"><Settings2 className="h-4 w-4" /> Services checked</span>
            <span className="text-xs text-muted-foreground">{manage ? "Hide" : `${sources.length} services · manage`}</span>
          </button>
          {manage && (
            <div className="border-t border-border p-4 space-y-2">
              {sources.map(s => (
                <div key={s.id} className={`flex items-center gap-3 text-xs ${s.enabled === false ? "opacity-50" : ""}`}>
                  <span className="font-medium text-foreground w-56 truncate">{s.name}</span>
                  <span className="text-muted-foreground flex-1 truncate" title={s.url}>{s.url}{s.filter ? ` · only: ${s.filter}` : ""}</span>
                  {s.enabled === false && <span className="text-muted-foreground">off</span>}
                  <button onClick={() => setEditSource(s)} className="p-1 text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              <Button variant="outline" size="sm" className="gap-1.5 mt-2" onClick={() => setEditSource({ kind: "statuspage", enabled: true, sort_order: sources.length + 1 })}><Plus className="h-3.5 w-3.5" /> Add a service</Button>
              <p className="text-xs text-muted-foreground">Most providers' status pages (anything at status.something.com showing "Powered by Atlassian Statuspage") can be added as a Statuspage site.</p>
            </div>
          )}
        </div>
      )}

      {editSub && <SubscriptionModal sub={editSub} sources={sources} onClose={() => setEditSub(null)} onSaved={() => { setEditSub(null); loadSubs(); }} />}
      {editSource && <SourceModal source={editSource} onClose={() => setEditSource(null)} onSaved={() => { setEditSource(null); check(true); }} />}
      {preview && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setPreview(null)}>
          <div className="bg-card border border-border rounded-xl w-full max-w-3xl h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-3 border-b border-border gap-3">
              <p className="text-sm font-medium text-foreground truncate">{preview.subject}</p>
              <button onClick={() => setPreview(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
            </div>
            <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="flex-1 w-full bg-white rounded-b-xl" />
          </div>
        </div>
      )}
    </div>
  );
}

function SubscriptionModal({ sub, sources, onClose, onSaved }) {
  const [client, setClient] = useState(sub.client_id ? { id: sub.client_id, company_name: sub.client_name } : null);
  const [form, setForm] = useState({ ...sub });
  const [recipientText, setRecipientText] = useState((sub.recipients || []).join(", "));
  const [suggest, setSuggest] = useState([]);
  const [isManaged, setIsManaged] = useState(sub.plan === "included");
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!client?.id) { setSuggest([]); return; }
    Promise.all([
      base44.entities.Client.filter({ id: client.id }).catch(() => []),
      base44.entities.ClientContact.filter({ client_id: client.id }).catch(() => []),
    ]).then(([[c], contacts]) => {
      setIsManaged(c?.status === "Active" && c?.client_type === "Managed Services");
      const list = [c?.email, ...contacts.map(x => x.email)].map(e => String(e || "").trim()).filter(Boolean);
      setSuggest([...new Set(list)]);
      if (!sub.id && !recipientText && c?.email) setRecipientText(c.email);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id]);

  const recipients = recipientText.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
  const invalid = recipients.filter(e => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  const addRecipient = (e) => { if (!recipients.includes(e)) setRecipientText([...recipients, e].join(", ")); };
  const toggleSource = (id) => set("source_ids", (form.source_ids || []).includes(id) ? form.source_ids.filter(x => x !== id) : [...(form.source_ids || []), id]);

  const save = async () => {
    if (!client?.id || !recipients.length || invalid.length) return;
    setSaving(true);
    const data = { client_id: client.id, client_name: clientLabel(client), recipients, source_ids: form.source_ids || [], enabled: form.enabled !== false, only_when_issues: !!form.only_when_issues, notes: form.notes || "", plan: isManaged ? "included" : "addon" };
    try {
      if (sub.id) await base44.entities.StatusReportSubscription.update(sub.id, data);
      else await base44.entities.StatusReportSubscription.create(data);
      onSaved();
    } catch (e) { alert(e.message); setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg text-foreground">{sub.id ? "Edit status email" : "Add a client"}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium mb-1 block">Client</label>
          {sub.id ? <p className="text-sm font-medium text-foreground">{sub.client_name}</p> : <ClientSearchPicker selectedClient={client} onSelect={setClient} />}
          {client?.id && <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-2"><PlanBadge plan={isManaged ? "included" : "addon"} />{isManaged ? "Part of their managed services." : "Not a managed services client, so this is an add-on."}</p>}
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium mb-1 block">Send to (separate addresses with commas)</label>
          <Input value={recipientText} onChange={e => setRecipientText(e.target.value)} placeholder="name@client.co.uk" />
          {invalid.length > 0 && <p className="text-xs text-red-600 mt-1">Not a valid address: {invalid.join(", ")}</p>}
          {suggest.filter(e => !recipients.includes(e)).length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
              {suggest.filter(e => !recipients.includes(e)).map(e => <button key={e} onClick={() => addRecipient(e)} className="text-xs px-2 py-0.5 rounded-full border border-border hover:bg-muted">+ {e}</button>)}
            </div>
          )}
        </div>
        <div>
          <label className="text-xs text-muted-foreground font-medium mb-1 block">Services in their email</label>
          <p className="text-xs text-muted-foreground mb-2">Leave all unticked to include every service, including any added later.</p>
          <div className="grid grid-cols-2 gap-1.5">
            {sources.filter(s => s.enabled !== false).map(s => (
              <label key={s.id} className="flex items-center gap-2 text-sm cursor-pointer">
                <input type="checkbox" checked={(form.source_ids || []).includes(s.id)} onChange={() => toggleSource(s.id)} className="rounded" />{s.name}
              </label>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={!!form.only_when_issues} onChange={e => set("only_when_issues", e.target.checked)} className="rounded" /> Only send on days when something has a problem</label>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={form.enabled !== false} onChange={e => set("enabled", e.target.checked)} className="rounded" /> Sending is on</label>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !client?.id || !recipients.length || invalid.length > 0}>{saving ? "Saving…" : "Save"}</Button>
        </div>
      </div>
    </div>
  );
}

function SourceModal({ source, onClose, onSaved }) {
  const [form, setForm] = useState({ ...source });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  let filterOk = true;
  try { if (form.filter) new RegExp(form.filter, "i"); } catch { filterOk = false; }

  const save = async () => {
    if (!form.name || !form.url || !filterOk) return;
    setSaving(true);
    const data = { name: form.name, kind: form.kind, url: form.url.trim(), status_url: (form.status_url || form.url).trim(), filter: form.filter || "", enabled: form.enabled !== false, in_default_report: form.in_default_report !== false, sort_order: Number(form.sort_order) || 99 };
    try {
      if (source.id) await base44.entities.StatusSource.update(source.id, data);
      else await base44.entities.StatusSource.create({ ...data, status: "unknown" });
      onSaved();
    } catch (e) { alert(e.message); setSaving(false); }
  };
  const remove = async () => {
    if (!confirm(`Remove ${source.name}? Clients who chose only this service will get all services instead.`)) return;
    await base44.entities.StatusSource.delete(source.id); onSaved();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-lg p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-lg text-foreground">{source.id ? `Edit ${source.name}` : "Add a service"}</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div><label className="text-xs text-muted-foreground font-medium mb-1 block">Name shown to clients</label><Input value={form.name || ""} onChange={e => set("name", e.target.value)} placeholder="e.g. Cloudflare" /></div>
        <div>
          <label className="text-xs text-muted-foreground font-medium mb-1 block">Type of feed</label>
          <select value={form.kind} onChange={e => set("kind", e.target.value)} className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
            {KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div><label className="text-xs text-muted-foreground font-medium mb-1 block">Feed address</label><Input value={form.url || ""} onChange={e => set("url", e.target.value)} placeholder="https://status.example.com" /></div>
        <div><label className="text-xs text-muted-foreground font-medium mb-1 block">Status page link for clients (optional)</label><Input value={form.status_url || ""} onChange={e => set("status_url", e.target.value)} /></div>
        <div>
          <label className="text-xs text-muted-foreground font-medium mb-1 block">Only include parts matching (optional)</label>
          <Input value={form.filter || ""} onChange={e => set("filter", e.target.value)} placeholder="e.g. United Kingdom|Europe" />
          <p className={`text-xs mt-1 ${filterOk ? "text-muted-foreground" : "text-red-600"}`}>{filterOk ? "Words separated by | . Keeps out other countries' problems. Empty includes everything." : "That pattern isn't valid."}</p>
        </div>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={form.enabled !== false} onChange={e => set("enabled", e.target.checked)} className="rounded" /> Check this service</label>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={form.in_default_report !== false} onChange={e => set("in_default_report", e.target.checked)} className="rounded" /> Include in client emails set to "All services" (otherwise only in the morning briefing, or when a client picks it)</label>
        <div className="flex justify-between pt-1">
          {source.id ? <Button variant="outline" className="text-red-600" onClick={remove}>Remove</Button> : <span />}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving || !form.name || !form.url || !filterOk}>{saving ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
