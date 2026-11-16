import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ArrowLeft, CheckCircle2, Eye, Loader2, Plus, RefreshCw, Send, Trash2, X } from "lucide-react";
import { ScoreBadge, Pct, Tile, NameList, RAG, PART_LABELS, fmtWhen } from "@/components/security/securityUi";
import { STATUS, periodLabel } from "@/components/security/ReportsTab";

// Review one monthly Executive Security & Performance Report: the figures are frozen; the
// summary, key messages, recommendations and recipients are edited here, then Approve → Send.

const call = async (action, args = {}) => {
  try {
    const r = await base44.functions.invoke("securityReports", { action, ...args });
    return r.data;
  } catch (e) {
    return { success: false, error: e?.response?.data?.error || e.message };
  }
};
const LEVELS = ["High", "Medium", "Low"];

function Section({ title, children, hidden }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-foreground">{title}{hidden && <span className="ml-2 text-xs font-normal text-muted-foreground">left out of the report: no data</span>}</h3>
      {!hidden && children}
    </div>
  );
}

export default function SecurityReportReview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [form, setForm] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState({ text: "", error: false });

  const apply = (r) => {
    setReport(r);
    setForm({
      summary_text: r.summary_text || "",
      key_messages: [0, 1, 2].map((i) => r.key_messages?.[i] || ""),
      recommendations: (r.recommendations || []).map((x) => ({ ...x })),
      recipients: r.recipients || "",
    });
    setDirty(false);
  };
  useEffect(() => {
    call("get", { id }).then((d) => (d?.success ? apply(d.report) : setMsg({ text: d?.error || "Not found", error: true })));
  }, [id]);

  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setDirty(true); };
  const setRec = (i, patch) => set({ recommendations: form.recommendations.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const run = async (label, fn) => {
    setBusy(label); setMsg({ text: "", error: false });
    try { await fn(); } finally { setBusy(""); }
  };
  const save = async () => {
    const d = await call("update", { id, ...form, key_messages: form.key_messages.map((k) => k.trim()).filter(Boolean) });
    if (!d?.success) { setMsg({ text: d?.error || "Could not save", error: true }); return false; }
    apply(d.report); return true;
  };
  const preview = () => run("preview", async () => {
    if (dirty && !(await save())) return;
    const d = await call("pdf", { id });
    if (!d?.success) { setMsg({ text: d?.error || "Could not make the PDF", error: true }); return; }
    if (d.url) { window.open(d.url, "_blank", "noopener"); return; }
    const bytes = Uint8Array.from(atob(d.base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  });
  const approve = () => run("approve", async () => {
    if (dirty && !(await save())) return;
    const d = await call("approve", { id });
    if (!d?.success) { setMsg({ text: d?.error || "Could not approve", error: true }); return; }
    apply(d.report); setMsg({ text: "Approved. Check the recipients, then send.", error: false });
  });
  const send = () => run("send", async () => {
    if (!window.confirm(`Send this report to ${form.recipients}?`)) return;
    if (dirty) {
      if (!(await save())) return;
      const g = await call("get", { id });
      if (g?.report?.status !== "reviewed") { setMsg({ text: "The wording changed, so the report is back to draft. Approve it again before sending.", error: true }); return; }
    }
    const d = await call("send", { id, recipients: form.recipients });
    if (!d?.success) { setMsg({ text: d?.error || "Could not send", error: true }); return; }
    const g = await call("get", { id }); if (g?.success) apply(g.report);
    setMsg({ text: `Sent to ${d.report.sent_to.join(", ")}.`, error: false });
  });
  const regenerate = () => run("regenerate", async () => {
    if (!window.confirm("Regenerate this report? The figures are refreshed and the AI redrafts the text, replacing your edits.")) return;
    const d = await call("generate", { client_id: report.client_id, period: report.period });
    if (!d?.success) { setMsg({ text: d?.error || "Could not regenerate", error: true }); return; }
    apply(d.report); setMsg({ text: "Regenerated.", error: false });
  });
  const remove = () => run("delete", async () => {
    if (!window.confirm("Delete this report?")) return;
    const d = await call("delete", { id });
    if (d?.success) navigate("/security-posture?tab=reports");
    else setMsg({ text: d?.error || "Could not delete", error: true });
  });

  if (!report || !form) {
    return <div className="p-6">{msg.text ? <p className="text-sm text-red-600">{msg.text}</p> : <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}</div>;
  }
  const d = report.data || {};
  const sent = report.status === "sent";
  const sc = d.score || {}, sv = d.service || {}, pr = d.protection || {}, pt = d.patching || {}, vu = d.vulnerabilities || {};

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => navigate("/security-posture?tab=reports")} className="p-1.5 rounded-md hover:bg-muted" title="Back to reports"><ArrowLeft className="h-4 w-4" /></button>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-foreground truncate">{report.client_name}: {periodLabel(report.period)}</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className={`px-2 py-0.5 rounded-full ${STATUS[report.status]?.cls}`}>{STATUS[report.status]?.label}</span>
              <span>Drafted {fmtWhen(report.generated_at)}</span>
              {report.reviewed_at && <span>· approved by {report.reviewed_by} {fmtWhen(report.reviewed_at)}</span>}
              {sent && <span>· sent {fmtWhen(report.sent_at)} to {(report.sent_to || []).join(", ")}</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!sent && <Button variant="ghost" size="sm" onClick={remove} disabled={!!busy}><Trash2 className="h-4 w-4 mr-1" /> Delete</Button>}
          {!sent && <Button variant="outline" size="sm" onClick={regenerate} disabled={!!busy}>{busy === "regenerate" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />} Regenerate</Button>}
          {!sent && dirty && <Button variant="outline" size="sm" onClick={() => run("save", save)} disabled={!!busy}>Save</Button>}
          <Button variant="outline" size="sm" onClick={preview} disabled={!!busy}>{busy === "preview" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Eye className="h-4 w-4 mr-1" />} {sent ? "View sent PDF" : "Preview PDF"}</Button>
          {report.status === "draft" && <Button size="sm" onClick={approve} disabled={!!busy}>{busy === "approve" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />} Approve</Button>}
          {report.status === "reviewed" && <Button size="sm" onClick={send} disabled={!!busy}>{busy === "send" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />} Send</Button>}
        </div>
      </div>

      {msg.text && <p className={`text-sm ${msg.error ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}>{msg.text}</p>}
      {report.ai_error && !sent && <p className="text-sm text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">The AI draft failed ({report.ai_error}). Write the summary and key messages yourself, or press Regenerate.</p>}
      {report.send_error && !sent && <p className="text-sm text-red-600 dark:text-red-400">Last send failed: {report.send_error}</p>}
      {report.status === "reviewed" && dirty && <p className="text-xs text-muted-foreground">Changing the wording returns the report to draft; approve it again before sending. Changing only the recipients doesn't.</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-4 items-start">
        {/* Editable text */}
        <div className="space-y-4">
          <Section title="Key messages (3 short sentences)">
            {form.key_messages.map((k, i) => (
              <Input key={i} value={k} disabled={sent} onChange={(e) => set({ key_messages: form.key_messages.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={`Key message ${i + 1}`} />
            ))}
          </Section>

          <Section title="Summary">
            <textarea value={form.summary_text} disabled={sent} onChange={(e) => set({ summary_text: e.target.value })} rows={9}
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed" />
          </Section>

          <Section title="Recommendations">
            {form.recommendations.map((r, i) => (
              <div key={i} className="border border-border rounded-lg p-3 space-y-2">
                <div className="flex gap-2">
                  <Input value={r.title} disabled={sent} onChange={(e) => setRec(i, { title: e.target.value })} placeholder="Title" className="font-medium" />
                  {!sent && <button onClick={() => set({ recommendations: form.recommendations.filter((_, j) => j !== i) })} className="p-2 text-muted-foreground hover:text-red-600" title="Remove"><X className="h-4 w-4" /></button>}
                </div>
                <textarea value={r.detail} disabled={sent} onChange={(e) => setRec(i, { detail: e.target.value })} rows={2}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm" placeholder="Why it matters and what we'd do" />
                <div className="flex flex-wrap gap-2 text-xs items-center">
                  {[["priority", "Priority"], ["effort", "Effort"]].map(([k, label]) => (
                    <label key={k} className="flex items-center gap-1 text-muted-foreground">{label}
                      <select value={r[k]} disabled={sent} onChange={(e) => setRec(i, { [k]: e.target.value })} className="h-8 rounded border border-border bg-background px-1 text-foreground">
                        {(k === "priority" ? LEVELS : ["Low", "Medium", "High"]).map((l) => <option key={l}>{l}</option>)}
                      </select>
                    </label>
                  ))}
                  <label className="flex items-center gap-1 text-muted-foreground flex-1 min-w-[12rem]">Cost
                    <Input value={r.cost} disabled={sent} onChange={(e) => setRec(i, { cost: e.target.value })} className="h-8 text-xs" />
                  </label>
                </div>
              </div>
            ))}
            {!sent && form.recommendations.length < 8 && (
              <Button variant="outline" size="sm" onClick={() => set({ recommendations: [...form.recommendations, { title: "", detail: "", priority: "Medium", effort: "Medium", cost: "To be quoted" }] })}>
                <Plus className="h-4 w-4 mr-1" /> Add recommendation
              </Button>
            )}
          </Section>

          <Section title="Send to">
            <Input value={form.recipients} disabled={sent} onChange={(e) => set({ recipients: e.target.value })} placeholder="name@client.co.uk, other@client.co.uk" />
            <p className="text-xs text-muted-foreground">Separate addresses with commas. The list is remembered for this client when the report is sent.</p>
          </Section>
        </div>

        {/* Frozen figures */}
        <div className="space-y-4">
          <Section title="Score (frozen)">
            <div className="flex items-center gap-3">
              <ScoreBadge score={sc.score ?? null} rating={sc.rating} size="lg" />
              <div className="text-sm">
                <div className={`font-semibold ${RAG[sc.rating]?.text || "text-muted-foreground"}`}>{RAG[sc.rating]?.label || "Not enough data"}</div>
                {sc.change != null && <div className="text-xs text-muted-foreground">{sc.change >= 0 ? "Up" : "Down"} {Math.abs(sc.change)} from last month</div>}
              </div>
            </div>
            {sc.parts && Object.entries(PART_LABELS).map(([k, label]) => (
              <div key={k} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{label}</span>
                {sc.parts[k]?.used ? <Pct value={sc.parts[k].value} /> : <span className="text-xs text-muted-foreground">not measured</span>}
              </div>
            ))}
          </Section>

          <Section title="Service">
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Raised">{sv.tickets_raised ?? 0}</Tile>
              <Tile label="Resolved">{sv.tickets_resolved ?? 0}</Tile>
              <Tile label="Within SLA"><Pct value={sv.sla_pct ?? null} /></Tile>
              <Tile label="Hours logged">{sv.hours_logged ?? 0}</Tile>
            </div>
          </Section>

          <Section title="Endpoint protection" hidden={!pr.show}>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Coverage" hint={`${pr.coverage_matched} of ${pr.psa_computers}`}><Pct value={pr.coverage_pct ?? null} /></Tile>
              <Tile label="Detections">{pr.detections ?? 0}</Tile>
            </div>
            <div className="text-xs text-muted-foreground">Without protection</div>
            <NameList items={pr.coverage_gaps} />
          </Section>

          <Section title="Vulnerabilities" hidden={!vu.show}>
            <div className="grid grid-cols-3 gap-2">
              <Tile label="Critical">{vu.by_severity?.critical ?? 0}</Tile>
              <Tile label="High">{vu.by_severity?.high ?? 0}</Tile>
              <Tile label="Medium">{vu.by_severity?.medium ?? 0}</Tile>
            </div>
          </Section>

          <Section title="Patching" hidden={!pt.show}>
            <div className="grid grid-cols-2 gap-2">
              <Tile label="Up to date"><Pct value={pt.up_to_date_pct ?? null} /></Tile>
              <Tile label="Restart needed">{pt.reboot_required?.length ?? 0}</Tile>
            </div>
            <div className="text-xs text-muted-foreground">Missing security updates</div>
            <NameList items={pt.missing_security} />
          </Section>

          <p className="text-xs text-muted-foreground px-1">Identity/MFA, external exposure and compliance are left out until there's a source for them (RoboShadow, NIS records).</p>
        </div>
      </div>
    </div>
  );
}
