import { useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { X, Users, MailCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import TagInput from "@/components/shared/TagInput";
import { BASIS_LABELS, BLOCK_LABELS } from "@/lib/marketingConsent";
import { SEGMENTS, SCORE_BANDS, LEGAL_FORMS, SALES_STAGES, LEAD_SOURCES } from "@/lib/prospects";

const CLIENT_TYPES = ["Managed Services", "Break/Fix", "Retail", "Prospect"];
const CATEGORIES = ["Business", "Residential", "Both"];
const STATUSES = ["Active", "Inactive", "Prospect", "On Hold"];
const ASSET_TYPES = ["Desktop", "Laptop", "Server", "Printer", "Network Device", "Mobile", "Tablet"];
const OS_SUGGESTIONS = ["Windows 10", "Windows 11", "Windows 7", "Server 2012", "Server 2016"];

function Chips({ options, value = [], onChange }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter(v => v !== o) : [...value, o]);
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(o => (
        <button key={o} type="button" onClick={() => toggle(o)}
          className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${value.includes(o) ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:text-foreground"}`}>
          {o}
        </button>
      ))}
    </div>
  );
}

const Field = ({ label, hint, children }) => (
  <div>
    <label className="text-xs font-medium text-muted-foreground mb-1.5 block">{label}{hint && <span className="font-normal text-muted-foreground/70"> · {hint}</span>}</label>
    {children}
  </div>
);

export default function AudienceModal({ audience, onClose, onSave }) {
  const [name, setName] = useState(audience?.name || "");
  const [description, setDescription] = useState(audience?.description || "");
  const [rules, setRules] = useState({ statuses: ["Active"], ...(audience?.rules || {}) });
  const [postcodes, setPostcodes] = useState((audience?.rules?.postcode_prefixes || []).join(", "));
  const [preview, setPreview] = useState(null);
  const [counting, setCounting] = useState(false);
  const [saving, setSaving] = useState(false);
  const reqId = useRef(0);

  const set = (k, v) => setRules(r => ({ ...r, [k]: v }));
  const lt = rules.last_ticket || { mode: "", months: 12 };

  // Live count, debounced
  useEffect(() => {
    const id = ++reqId.current;
    setCounting(true);
    const t = setTimeout(async () => {
      try {
        const res = await base44.functions.invoke("campaignAudience", { action: "preview", rules: cleanRules() });
        if (id === reqId.current) setPreview(res.data);
      } catch (e) {
        if (id === reqId.current) setPreview({ error: e.message });
      } finally {
        if (id === reqId.current) setCounting(false);
      }
    }, 600);
    return () => clearTimeout(t);
  }, [JSON.stringify(rules), postcodes]);

  function cleanRules() {
    const r = { ...rules, postcode_prefixes: postcodes.split(/[,\s]+/).map(s => s.trim()).filter(Boolean) };
    if (!r.last_ticket?.mode) delete r.last_ticket;
    if (!r.asset_os_contains?.trim()) delete r.asset_os_contains;
    for (const k of Object.keys(r)) if (Array.isArray(r[k]) && r[k].length === 0) delete r[k];
    if (!r.contract) delete r.contract;
    for (const k of ["lead_score_min", "lead_score_max", "distance_max"]) {
      if (r[k] === "" || r[k] === null || r[k] === undefined || !Number.isFinite(Number(r[k]))) delete r[k]; else r[k] = Number(r[k]);
    }
    return r;
  }

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const data = {
      name: name.trim(), description, rules: cleanRules(),
      ...(preview && !preview.error ? { last_count: preview.total, last_contactable: preview.contactable, last_counted_at: new Date().toISOString() } : {}),
    };
    if (audience?.id) await base44.entities.Audience.update(audience.id, data);
    else await base44.entities.Audience.create(data);
    setSaving(false);
    onSave();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border flex-shrink-0">
          <h2 className="font-semibold text-foreground text-lg">{audience?.id ? "Edit Audience" : "New Audience"}</h2>
          <div className="flex gap-2 items-center">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={saving || !name.trim()}>{saving ? "Saving…" : "Save Audience"}</Button>
            <button onClick={onClose} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid md:grid-cols-[1fr_300px]">
          <div className="p-5 space-y-5">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Name *"><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Home users still on Windows 10" /></Field>
              <Field label="Description"><Input value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional" /></Field>
            </div>

            <Field label="Client type" hint="none ticked = all"><Chips options={CLIENT_TYPES} value={rules.client_types} onChange={v => set("client_types", v)} /></Field>
            <Field label="Business or home" hint="none ticked = all"><Chips options={CATEGORIES} value={rules.categories} onChange={v => set("categories", v)} /></Field>
            <Field label="Client status"><Chips options={STATUSES} value={rules.statuses} onChange={v => set("statuses", v)} /></Field>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Has any of these tags">
                <TagInput entityType="client" value={rules.tags_any || []} onChange={v => set("tags_any", v)} placeholder="Add tag…" />
              </Field>
              <Field label="Postcode starts with" hint="comma separated">
                <Input value={postcodes} onChange={e => setPostcodes(e.target.value)} placeholder="e.g. DN, S10, LN1" />
              </Field>
            </div>

            <div className="rounded-lg border border-border p-3 space-y-3">
              <p className="text-xs font-semibold text-foreground">Sales and prospects <span className="font-normal text-muted-foreground">· tick Prospect under Client status to target prospects</span></p>
              <Field label="Segment" hint="none ticked = all"><Chips options={SEGMENTS} value={rules.segments} onChange={v => set("segments", v)} /></Field>
              <Field label="Sales stage" hint="none ticked = all"><Chips options={SALES_STAGES} value={rules.sales_stages} onChange={v => set("sales_stages", v)} /></Field>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Score band" hint="Hot 70+, Warm 45-69, Cold under 45"><Chips options={SCORE_BANDS} value={rules.score_bands} onChange={v => set("score_bands", v)} /></Field>
                <Field label="Lead score">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    at least <Input type="number" min={0} max={100} className="w-16 h-8" value={rules.lead_score_min ?? ""} onChange={e => set("lead_score_min", e.target.value)} />
                    at most <Input type="number" min={0} max={100} className="w-16 h-8" value={rules.lead_score_max ?? ""} onChange={e => set("lead_score_max", e.target.value)} />
                  </div>
                </Field>
              </div>
              <Field label="Legal form" hint="none ticked = all; blank counts as Unknown"><Chips options={LEGAL_FORMS} value={rules.legal_forms} onChange={v => set("legal_forms", v)} /></Field>
              <Field label="Lead source" hint="none ticked = all"><Chips options={LEAD_SOURCES} value={rules.lead_sources} onChange={v => set("lead_sources", v)} /></Field>
              <Field label="Within" hint="miles of Hixon; clients with no distance are left out">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Input type="number" min={0} className="w-20 h-8" value={rules.distance_max ?? ""} onChange={e => set("distance_max", e.target.value)} /> miles
                </div>
              </Field>
            </div>

            <div className="rounded-lg border border-border p-3 space-y-3">
              <p className="text-xs font-semibold text-foreground">Devices</p>
              <Field label="Operating system contains">
                <Input value={rules.asset_os_contains || ""} onChange={e => set("asset_os_contains", e.target.value)} placeholder="e.g. Windows 10" list="os-suggestions" />
                <datalist id="os-suggestions">{OS_SUGGESTIONS.map(o => <option key={o} value={o} />)}</datalist>
              </Field>
              <Field label="Has a device of type"><Chips options={ASSET_TYPES} value={rules.asset_types} onChange={v => set("asset_types", v)} /></Field>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Last ticket">
                <div className="flex gap-2">
                  <select value={lt.mode || ""} onChange={e => set("last_ticket", e.target.value ? { ...lt, mode: e.target.value } : null)}
                    className="flex-1 rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                    <option value="">Any time</option>
                    <option value="within">Within the last…</option>
                    <option value="not_within">Not seen in…</option>
                    <option value="never">Never had a ticket</option>
                  </select>
                  {(lt.mode === "within" || lt.mode === "not_within") && (
                    <div className="flex items-center gap-1.5">
                      <Input type="number" min={1} className="w-16" value={lt.months || 12} onChange={e => set("last_ticket", { ...lt, months: Number(e.target.value) || 1 })} />
                      <span className="text-xs text-muted-foreground">months</span>
                    </div>
                  )}
                </div>
              </Field>
              <Field label="Contract">
                <select value={rules.contract || ""} onChange={e => set("contract", e.target.value || null)}
                  className="w-full rounded-md bg-background border border-input text-foreground text-sm px-3 py-2">
                  <option value="">Any</option>
                  <option value="active">Has an active contract</option>
                  <option value="none">No active contract</option>
                </select>
              </Field>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={!!rules.include_soft_opt_in} onChange={e => set("include_soft_opt_in", e.target.checked)} />
              <span className="text-sm">
                <span className="font-medium text-foreground">Include home customers by soft opt-in</span>
                <span className="block text-xs text-muted-foreground mt-0.5">
                  Home customers who have bought from us and never unsubscribed. Only use this for emails about services like the ones they bought,
                  and only if they were given a chance to opt out when they first gave their email.
                </span>
              </span>
            </label>
          </div>

          <aside className="border-t md:border-t-0 md:border-l border-border bg-muted/30 p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {counting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />} Live count
            </div>
            {preview?.error ? (
              <p className="text-sm text-red-600">{preview.error}</p>
            ) : preview ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-card border border-border rounded-lg p-3">
                    <p className="text-2xl font-bold text-foreground">{preview.total.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground">clients</p>
                  </div>
                  <div className="bg-card border border-border rounded-lg p-3">
                    <p className="text-2xl font-bold text-emerald-600">{preview.contactable.toLocaleString()}</p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1"><MailCheck className="h-3 w-3" /> may email</p>
                  </div>
                </div>
                {preview.summary_text && <p className="text-xs text-foreground">{preview.summary_text}</p>}
                <div className="space-y-1 text-xs">
                  {Object.entries(preview.basis || {}).map(([k, n]) => (
                    <div key={k} className="flex justify-between"><span className="text-emerald-700">{BASIS_LABELS[k] || k}</span><span>{n}</span></div>
                  ))}
                  {Object.entries(preview.reasons || {}).map(([k, n]) => (
                    <div key={k} className="flex justify-between text-muted-foreground"><span>{BLOCK_LABELS[k] || k}</span><span>{n}</span></div>
                  ))}
                </div>
                {preview.members?.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-1">First {preview.members.length}</p>
                    <ul className="text-xs space-y-0.5">
                      {preview.members.map(m => (
                        <li key={m.id} className="flex items-center gap-1.5 truncate">
                          <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${m.can_email ? "bg-emerald-500" : "bg-muted-foreground/40"}`} />
                          <span className="truncate">{m.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Counting…</p>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
