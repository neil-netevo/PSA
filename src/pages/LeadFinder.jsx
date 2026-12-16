import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Download, ExternalLink, Loader2, RefreshCw, Save, Search, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SEGMENTS, bandClass } from "@/lib/prospects";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const call = (action, extra = {}) => base44.functions.invoke("leadFinder", { action, ...extra }).then(r => r.data);
const chUrl = (n) => `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(n)}`;
const webSearch = (r) => `https://www.google.com/search?q=${encodeURIComponent(`${r.company_name} ${r.town || ""}`)}`;
const title = (t) => String(t || "").toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase());
const pct = (r) => (r == null ? "not enough data" : `${Math.round(r * 100)}%`);
const REJECT_REASONS = ["Too small", "Too big", "Wrong sector", "Already has IT support we can't beat", "Not a real trading business", "Other"];

function staffText(r) {
  if (r.staff_count != null) return `${r.staff_count}${r.staff_from ? "" : ""}`;
  if (r.staff_estimated) return "5–25 (est.)";
  return "—";
}

function Row({ r, checked, onCheck, disabled, line, info, onLine }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr className="border-b border-border hover:bg-muted/40 align-top">
        <td className="px-3 py-2"><input type="checkbox" checked={checked} disabled={disabled && !checked} onChange={e => onCheck(e.target.checked)} /></td>
        <td className="px-3 py-2">
          <button onClick={() => setOpen(o => !o)} className="flex items-start gap-1 text-left font-medium text-foreground hover:underline">
            {open ? <ChevronDown className="h-4 w-4 mt-0.5 shrink-0" /> : <ChevronRight className="h-4 w-4 mt-0.5 shrink-0" />}{title(r.company_name)}
          </button>
          <div className="pl-5 flex gap-3 text-xs">
            <a href={chUrl(r.company_number)} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">Companies House <ExternalLink className="h-3 w-3" /></a>
            <a href={webSearch(r)} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">Web search <Search className="h-3 w-3" /></a>
          </div>
        </td>
        <td className="px-3 py-2 text-muted-foreground">{title(r.town)}</td>
        <td className="px-3 py-2 text-muted-foreground">{r.distance_miles} mi</td>
        <td className="px-3 py-2 text-muted-foreground">{r.segment}</td>
        <td className="px-3 py-2 text-muted-foreground">{staffText(r)}</td>
        <td className="px-3 py-2"><span className="font-bold">{r.score}</span> {r.band && <span className={`ml-1 px-1.5 rounded border text-[10px] ${bandClass[r.band] || ""}`}>{r.band}</span>}</td>
        <td className="px-3 py-2 text-xs">{r.last_trigger ? <span className="text-violet-600 font-medium">{r.last_trigger} <span className="text-muted-foreground font-normal">{r.last_trigger_at}</span></span> : <span className="text-muted-foreground">—</span>}
          {line !== undefined && (
            <div className="mt-1.5 min-w-[220px]">
              <textarea rows={2} className="w-full rounded-md border border-input bg-background px-2 py-1 text-xs" placeholder="No opening line (the email's normal opening is used)" value={line} onChange={e => onLine(e.target.value)} />
              {info?.status === "rejected" && <p className="text-[10px] text-amber-600">Claude's line was dropped: {info.reason}</p>}
              {(info?.status === "error" || info?.status === "paused") && <p className="text-[10px] text-red-600">{info.reason}</p>}
            </div>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-border bg-muted/20">
          <td />
          <td colSpan={7} className="px-3 py-3 text-xs space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {(r.score_breakdown || []).map(b => <span key={b.factor} className="px-2 py-0.5 rounded bg-card border border-border">{b.label}{b.note ? ` (${b.note})` : ""} <b>+{b.points}</b></span>)}
              {!(r.score_breakdown || []).length && <span className="text-muted-foreground">No scoring factors.</span>}
            </div>
            <p className="text-muted-foreground">{r.company_number} · {r.company_type} · {[r.address_line1, r.address_line2, title(r.town), r.postcode].filter(Boolean).join(", ")}</p>
            <p className="text-muted-foreground">SIC: {(r.sic_text || r.sic_codes || []).join("; ")}</p>
            <p className="text-muted-foreground">Incorporated {r.incorporated_on || "?"} · accounts {title(r.accounts_category) || "?"}{r.last_accounts_date ? ` to ${r.last_accounts_date}` : ""}
              {r.staff_from ? ` · staff from ${r.staff_from}` : ""}{r.growth ? " · growing" : ""}</p>
            {(r.triggers || []).length > 0 && <p className="text-muted-foreground">Triggers: {r.triggers.map(t => `${t.type} ${t.date}`).join(", ")}</p>}
          </td>
        </tr>
      )}
    </>
  );
}

function NeedsContact() {
  const [rows, setRows] = useState(null);
  const [edits, setEdits] = useState({});
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => call("needs_contact").then(d => setRows(d.rows)).catch(e => setMsg({ error: true, text: errOf(e) }));
  useEffect(() => { load(); }, []);
  const set = (id, k, v) => setEdits(e => ({ ...e, [id]: { ...(e[id] || {}), [k]: v } }));
  const save = async (r) => {
    setBusy(r.id); setMsg(null);
    try {
      const d = await call("set_contact", { client_id: r.id, fields: { ...r, ...(edits[r.id] || {}) } });
      setMsg({ text: d.sequence_tag ? `${r.company}: saved, sequence started (${d.sequence_tag}).` : `${r.company}: saved.` });
      setEdits(e => { const n = { ...e }; delete n[r.id]; return n; });
      load();
    } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  if (!rows) return <Loader2 className="h-5 w-5 animate-spin" />;
  return (
    <div className="bg-card border border-border rounded-xl">
      <div className="p-4 border-b border-border">
        <p className="text-sm text-muted-foreground">Approved prospects with no email yet. Companies House gives director names but no email or phone: add the website, phone and email (a generic info@ address is fine for limited companies). Adding an email starts the segment's sequence.</p>
        {msg && <p className={`text-sm mt-2 ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nothing waiting.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted-foreground border-b border-border text-left">{["Company", "Website", "Phone", "Email", ""].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map(r => {
                const v = { ...r, ...(edits[r.id] || {}) };
                return (
                  <tr key={r.id} className="border-b border-border">
                    <td className="px-3 py-2"><Link to={`/clients/${r.id}`} className="font-medium hover:underline">{r.company}</Link>
                      <div className="text-xs flex gap-3"><span className="text-muted-foreground">{r.town} · {r.segment}</span>
                        <a className="text-primary hover:underline" target="_blank" rel="noreferrer" href={webSearch({ company_name: r.company, town: r.town })}>Web search</a>
                        {r.company_number && <a className="text-primary hover:underline" target="_blank" rel="noreferrer" href={chUrl(r.company_number)}>Companies House</a>}</div></td>
                    <td className="px-3 py-2"><Input className="h-8" value={v.website} onChange={e => set(r.id, "website", e.target.value)} placeholder="example.co.uk" /></td>
                    <td className="px-3 py-2"><Input className="h-8" value={v.phone} onChange={e => set(r.id, "phone", e.target.value)} /></td>
                    <td className="px-3 py-2"><Input className="h-8" type="email" value={v.email} onChange={e => set(r.id, "email", e.target.value)} placeholder="info@…" /></td>
                    <td className="px-3 py-2"><Button size="sm" className="h-8" disabled={!edits[r.id] || busy === r.id} onClick={() => save(r)}>{busy === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const STATE_TEXT = { missing: "Not in the PSA", different: "Different" };
const fmtWhen = (t) => (t ? new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const linkFor = (f, v) => (f === "email" ? `mailto:${v}` : f === "phone" ? `tel:${String(v).replace(/\s+/g, "")}` : /^https?:/i.test(v) ? v : `https://${v}`);

/** Contact check: found website, phone, email and social pages that differ from (or are missing in) the PSA. */
function ContactCheck({ manager }) {
  const [d, setD] = useState(null);
  const [picked, setPicked] = useState({});
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const load = () => call("contact_differences").then(setD).catch(e => setMsg({ error: true, text: errOf(e) }));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!d?.running) return; const t = setInterval(load, 15000); return () => clearInterval(t); }, [d?.running]);
  const pickedFor = (r) => picked[r.id] ?? r.fields.map(f => f.field);
  const toggle = (r, field) => setPicked(p => { const cur = new Set(pickedFor(r)); cur.has(field) ? cur.delete(field) : cur.add(field); return { ...p, [r.id]: [...cur] }; });
  const act = async (r, action) => {
    const fields = pickedFor(r);
    if (!fields.length) return;
    setBusy(r.id + action); setMsg(null);
    try {
      const x = await call(action, { check_id: r.id, fields });
      setMsg({ text: action === "contact_keep" ? `${r.company}: kept the PSA's details.` : `${r.company}: updated ${x.updated.length} detail${x.updated.length === 1 ? "" : "s"}${x.sequence_tag ? `, sequence started (${x.sequence_tag})` : ""}.` });
      load();
    } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  const runAll = async () => {
    setBusy("all"); setMsg(null);
    try { const x = await call("contact_check", { all: true }); setMsg({ text: x.already_running ? "A check is already running." : "Checking every open prospect. It takes about a minute each; this list fills in as it goes." }); load(); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  if (!d) return <Loader2 className="h-5 w-5 animate-spin" />;
  const c = d.counts || {};
  return (
    <div className="bg-card border border-border rounded-xl">
      <div className="p-4 border-b border-border space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="text-sm text-muted-foreground max-w-3xl">Website, phone, email and Facebook / LinkedIn pages found on each prospect's own website (and Companies House for status), shown only where they differ from the PSA or the PSA has nothing. Untick anything you don't want, then <b>Use found</b> or <b>Keep PSA</b>. New prospects are checked automatically each hour, and everyone again after {30} days.</p>
          {manager && <Button size="sm" variant="outline" onClick={runAll} disabled={!!busy || d.running}>{d.running || busy === "all" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}{d.running ? "Checking…" : "Check all prospects"}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">{c.checked ? `${c.checked} checked · ${c.differences} with differences · ${c.matches} match · ${c.nothing} nothing found${c.errors ? ` · ${c.errors} failed` : ""} · last ${fmtWhen(c.last_checked)}` : "Nothing checked yet."}
          {!d.api_key && " · No Companies House key, so company status isn't checked."}{!d.web_search && " · Web search is off (needs ANTHROPIC_API_KEY), so sites are only found from the stored website or the company name."}</p>
        <p className="text-xs text-muted-foreground">Facebook and LinkedIn pages are never opened (their terms forbid it): their links come from the company's own site or a web search. Emails prefer generic business addresses; a named person's address at a sole trader or partnership needs consent before marketing.</p>
        {d.error && <p className="text-xs text-red-600">Last run failed: {d.error}</p>}
        {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}
      </div>
      {d.rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{c.checked ? "No differences: everything found matches the PSA." : "Run a check to compare."}</p> : (
        <div className="divide-y divide-border">
          {d.rows.map(r => {
            const sel = new Set(pickedFor(r));
            return (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <Link to={`/clients/${r.client_id}`} className="font-medium hover:underline">{r.company}</Link>
                    <span className="text-xs text-muted-foreground ml-2">{[r.town, r.segment, r.legal_form].filter(Boolean).join(" · ")} · checked {fmtWhen(r.checked_at)}</span>
                    {r.website_confidence === "likely" && <span className="ml-2 text-xs text-amber-600">website matched on name and town only</span>}
                    {r.website_confidence === "unverified" && <span className="ml-2 text-xs text-amber-600">stored website doesn't show the company's number or postcode</span>}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="h-8" disabled={!sel.size || !!busy} onClick={() => act(r, "contact_keep")}>{busy === r.id + "contact_keep" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <X className="h-3.5 w-3.5 mr-1" />}Keep PSA</Button>
                    <Button size="sm" className="h-8" disabled={!sel.size || !!busy} onClick={() => act(r, "contact_apply")}>{busy === r.id + "contact_apply" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : <Check className="h-3.5 w-3.5 mr-1" />}Use found</Button>
                  </div>
                </div>
                {r.notes?.length > 0 && <p className="text-xs text-amber-600 flex items-center gap-1"><AlertTriangle className="h-3 w-3" />{r.notes.join(" · ")}</p>}
                <table className="w-full text-sm">
                  <thead><tr className="text-xs text-muted-foreground text-left">{["", "Detail", "In the PSA", "Found", "Source"].map(h => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
                  <tbody>
                    {r.fields.map(f => (
                      <tr key={f.field} className="border-t border-border align-top">
                        <td className="py-1.5 pr-2 w-6"><input type="checkbox" checked={sel.has(f.field)} onChange={() => toggle(r, f.field)} /></td>
                        <td className="py-1.5 pr-3">{f.label} <span className={`ml-1 px-1.5 rounded border text-[10px] ${f.state === "missing" ? "border-sky-300 text-sky-700" : "border-amber-300 text-amber-700"}`}>{STATE_TEXT[f.state]}</span></td>
                        <td className="py-1.5 pr-3 text-muted-foreground break-all">{f.stored || "—"}</td>
                        <td className="py-1.5 pr-3 break-all"><a href={linkFor(f.field, f.found)} target="_blank" rel="noreferrer" className="text-primary hover:underline">{f.found}</a>
                          {f.personal && f.field === "email" && <span className="block text-xs text-amber-600">{r.corporate ? "A named person's address: fine for a limited company, but offer opt-out." : "A named person's address: needs consent before marketing (not a limited company)."}</span>}
                          {f.alternatives?.length > 0 && <span className="block text-xs text-muted-foreground">Also on the site: {f.alternatives.join(", ")}</span>}
                          {f.note && <span className="block text-xs text-muted-foreground">{f.note}</span>}</td>
                        <td className="py-1.5 pr-3 text-xs">{f.source_url ? <a href={f.source_url} target="_blank" rel="noreferrer" className="text-primary hover:underline inline-flex items-center gap-0.5">{f.source} <ExternalLink className="h-3 w-3" /></a> : f.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Learning() {
  const [d, setD] = useState(null);
  useEffect(() => { call("learning").then(setD).catch(() => setD({ error: true })); }, []);
  if (!d) return <Loader2 className="h-5 w-5 animate-spin" />;
  if (!d.ready) return <div className="bg-card border border-border rounded-xl p-5 text-sm text-muted-foreground">Win rates show once {d.needed} Lead Finder prospects have been closed as Won or Lost ({d.closed || 0} so far). Then you can see which score bands and factors actually win, and adjust the weights in Settings → Lead Finder.</div>;
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="font-semibold text-sm mb-2">Win rate by score band ({d.closed} closed)</h3>
        <table className="w-full text-sm">{d.by_band.map(b => <tr key={b.group} className="border-b border-border"><td className="py-1.5">{b.group}</td><td>{b.won} / {b.closed}</td><td className="text-right font-medium">{pct(b.rate)}</td></tr>)}</table>
      </div>
      <div className="bg-card border border-border rounded-xl p-4">
        <h3 className="font-semibold text-sm mb-2">Win rate with and without each factor</h3>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-muted-foreground text-left"><th className="py-1">Factor</th><th>With</th><th>Without</th></tr></thead>
          <tbody>{d.by_factor.map(f => <tr key={f.factor} className="border-b border-border"><td className="py-1.5">{f.label}</td><td>{pct(f.with_rate)} <span className="text-xs text-muted-foreground">({f.with})</span></td><td>{pct(f.without_rate)} <span className="text-xs text-muted-foreground">({f.without})</span></td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

/** Lead Finder: this week's best local companies, approved into Prospects. */
export default function LeadFinder() {
  const { user } = useAuth();
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get("tab") || "approve");
  const [status, setStatus] = useState(null);
  const [filters, setFilters] = useState({ segment: "", band: "", town: "", max_distance: "", search: "" });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [cap, setCap] = useState(75);
  const [lines, setLines] = useState({}); // lead id → opening line shown beside it (Spec 7)
  const [lineInfo, setLineInfo] = useState({});

  const loadStatus = () => call("status").then(setStatus).catch(() => {});
  const load = useCallback(async () => {
    if (!["approve", "rejected"].includes(tab)) return;
    setLoading(true);
    try { setData(await call("list", { filters: { ...filters, status: tab === "rejected" ? "Rejected" : "New" } })); } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setLoading(false);
  }, [filters, tab]);
  useEffect(() => { loadStatus(); call("settings").then(d => setCap(d.settings.weekly_cap)).catch(() => {}); }, []);
  useEffect(() => { load(); setPicked(new Set()); }, [load]);
  useEffect(() => { if (!status?.importing && !status?.state?.bulk_running) return; const t = setInterval(loadStatus, 10000); return () => clearInterval(t); }, [status?.importing, status?.state?.bulk_running]);

  if (user && !["admin", "manager", "sales"].includes(user.role)) return <div className="p-6 text-sm text-muted-foreground">Lead Finder is for sales, managers and admins.</div>;
  const manager = ["admin", "manager"].includes(user?.role);

  const pick = (id, on) => setPicked(p => { const n = new Set(p); on ? n.add(id) : n.delete(id); return n; });
  const pickTop = () => setPicked(new Set((data?.rows || []).slice(0, cap).map(r => r.id)));
  const doApprove = async () => {
    if (!window.confirm(`Approve ${picked.size} compan${picked.size === 1 ? "y" : "ies"} as Prospects (Outbound, Targeted)?`)) return;
    setBusy("approve"); setMsg(null);
    try {
      const opening_lines = Object.fromEntries([...picked].filter(id => (lines[id] || "").trim()).map(id => [id, lines[id].trim()]));
      const r = await call("approve", { ids: [...picked], opening_lines });
      const parts = [`${r.approved.length} approved`];
      if (r.in_sequence) parts.push(`${r.in_sequence} started a sequence`);
      if (r.needs_contact) parts.push(`${r.needs_contact} need contact details`);
      if (r.already.length) parts.push(`${r.already.length} already in the PSA`);
      if (r.skipped.length) parts.push(`${r.skipped.length} skipped (${r.skipped.map(s => s.reason).slice(0, 2).join("; ")})`);
      setMsg({ text: parts.join(", ") + "." });
      setPicked(new Set()); load(); loadStatus();
    } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  // Opening lines for the ticked companies that have a trigger (Claude, checked against the data; edit before approving).
  const writeLines = async () => {
    const ids = (data?.rows || []).filter(r => picked.has(r.id) && r.last_trigger).map(r => r.id);
    if (!ids.length) { setMsg({ text: "None of the ticked companies has a trigger, so they'll use the email's normal opening." }); return; }
    setBusy("lines"); setMsg(null);
    try {
      const r = await base44.functions.invoke("salesAssistant", { action: "opening_lines", ids }).then(x => x.data);
      setLines(l => ({ ...l, ...Object.fromEntries(Object.entries(r.lines).map(([id, x]) => [id, x.line || ""])) }));
      setLineInfo(l => ({ ...l, ...r.lines }));
      const n = Object.values(r.lines).filter(x => x.line).length;
      setMsg({ text: `${n} opening line${n === 1 ? "" : "s"} written. Check and edit them, then approve.` });
    } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  const doReject = async () => {
    setBusy("reject"); setMsg(null);
    try { const r = await call("reject", { ids: [...picked], reason: reason || null }); setMsg({ text: `${r.rejected} hidden until ${r.until}.` }); setPicked(new Set()); setRejecting(false); setReason(""); load(); loadStatus(); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };
  const runImport = async () => {
    setBusy("import"); setMsg(null);
    try { await call("import", { force: true }); setMsg({ text: "Import started. It takes a few minutes; this page updates when it's done." }); setTimeout(loadStatus, 1500); }
    catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(null);
  };

  const st = status?.state || {};
  const c = status?.counts;
  const running = status?.importing || st.bulk_running;
  const sel = (k, opts, all) => (
    <select className="h-9 rounded-md bg-background border border-input text-sm px-2" value={filters[k]} onChange={e => setFilters(f => ({ ...f, [k]: e.target.value }))}>
      <option value="">{all}</option>{opts.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
  const TABS = [["approve", `To approve${c ? ` (${c.waiting})` : ""}`], ["contact", "Needs contact details"], ["check", "Contact check"], ["rejected", "Rejected"], ["learning", "Learning"]];

  return (
    <div className="p-4 lg:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Lead Finder</h1>
          <p className="text-sm text-muted-foreground">Limited companies within 20 miles of Hixon from Companies House, best first. Tick up to {cap} a week and approve them into Prospects.</p>
          <p className="text-xs text-muted-foreground mt-1">
            {running ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Importing the Companies House file…</span>
              : st.bulk_date ? `Companies House data from ${st.bulk_date}` : "Not imported yet"}
            {c ? ` · ${c.total.toLocaleString("en-GB")} companies · ${c.hot} Hot, ${c.warm} Warm waiting` : ""}
            {st.checks_last_run ? ` · triggers last checked ${new Date(st.checks_last_run).toLocaleString("en-GB")}` : ""}
          </p>
          {st.bulk_error && !running && <p className="text-xs text-red-600 mt-1">Last import failed: {st.bulk_error}</p>}
          {status && !status.api_key && <p className="text-xs text-amber-600 mt-1 flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> No Companies House API key yet, so triggers and staff counts from accounts aren't checked. The list itself comes from the free bulk file.</p>}
        </div>
        {manager && <Button variant="outline" size="sm" onClick={runImport} disabled={!!busy || running}>{busy === "import" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />}Import now</Button>}
      </div>

      <div className="flex gap-1 border-b border-border">
        {TABS.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-sm border-b-2 -mb-px ${tab === k ? "border-primary text-foreground font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{l}</button>)}
      </div>
      {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}

      {tab === "contact" && <NeedsContact />}
      {tab === "check" && <ContactCheck manager={manager} />}
      {tab === "learning" && <Learning />}
      {["approve", "rejected"].includes(tab) && (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            <Input className="h-9 w-48" placeholder="Search name or number" value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} />
            {sel("segment", SEGMENTS.filter(s => s !== "Other"), "All segments")}
            {sel("band", ["Hot", "Warm", "Cold"], "All bands")}
            {sel("town", data?.towns || [], "All towns")}
            <select className="h-9 rounded-md bg-background border border-input text-sm px-2" value={filters.max_distance} onChange={e => setFilters(f => ({ ...f, max_distance: e.target.value }))}>
              <option value="">Any distance</option>{[5, 10, 12, 15].map(n => <option key={n} value={n}>Within {n} miles</option>)}
            </select>
            <Button variant="outline" size="sm" className="h-9" onClick={load} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>
            {tab === "approve" && (
              <div className="flex gap-2 ml-auto items-center">
                <span className="text-sm text-muted-foreground">{picked.size} / {cap} ticked</span>
                <Button variant="outline" size="sm" onClick={pickTop} disabled={!data?.rows?.length}>Tick top {cap}</Button>
                <Button variant="outline" size="sm" onClick={writeLines} disabled={!picked.size || !!busy} title="A personal first line for each ticked company with a trigger, shown beside it to edit">{busy === "lines" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Sparkles className="h-4 w-4 mr-1" />}Opening lines</Button>
                <Button variant="outline" size="sm" onClick={() => setRejecting(true)} disabled={!picked.size || !!busy}><X className="h-4 w-4 mr-1" />Reject</Button>
                <Button size="sm" onClick={doApprove} disabled={!picked.size || !!busy}>{busy === "approve" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Check className="h-4 w-4 mr-1" />}Approve</Button>
              </div>
            )}
          </div>
          {rejecting && (
            <div className="bg-card border border-border rounded-xl p-3 flex flex-wrap gap-2 items-center text-sm">
              <span>Hide {picked.size} for 12 months. Reason (optional):</span>
              <select className="h-9 rounded-md bg-background border border-input text-sm px-2" value={reason} onChange={e => setReason(e.target.value)}>
                <option value="">No reason</option>{REJECT_REASONS.map(r => <option key={r}>{r}</option>)}
              </select>
              <Button size="sm" variant="destructive" onClick={doReject} disabled={!!busy}>{busy === "reject" && <Loader2 className="h-4 w-4 animate-spin mr-1" />}Reject</Button>
              <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
            </div>
          )}
          {!data ? <Loader2 className="h-5 w-5 animate-spin" /> : (
            <div className="bg-card border border-border rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-muted-foreground border-b border-border text-left">
                  <th className="px-3 py-2 w-8" />{["Company", "Town", "Distance", "Segment", "Staff", "Score", "Trigger"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
                </tr></thead>
                <tbody>
                  {data.rows.map(r => {
                    const saved = r.opening_line_trigger && r.opening_line_trigger === r.last_trigger ? r.opening_line_suggestion || "" : undefined;
                    const line = tab === "approve" && picked.has(r.id) ? (lines[r.id] ?? saved) : undefined;
                    return <Row key={r.id} r={r} checked={picked.has(r.id)} onCheck={on => pick(r.id, on)} disabled={tab !== "approve" || picked.size >= cap}
                      line={line} info={lineInfo[r.id]} onLine={v => setLines(l => ({ ...l, [r.id]: v }))} />;
                  })}
                </tbody>
              </table>
              {data.rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">{tab === "rejected" ? "Nothing rejected." : st.bulk_date ? "No companies match." : "Run the import to build the list."}</p>}
              {data.total > data.rows.length && <p className="p-3 text-xs text-muted-foreground border-t border-border">Showing the top {data.rows.length} of {data.total.toLocaleString("en-GB")}. Narrow it with the filters.</p>}
              {tab === "rejected" && data.rows.length > 0 && <p className="p-3 text-xs text-muted-foreground border-t border-border">Rejected companies come back as New after 12 months.</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
