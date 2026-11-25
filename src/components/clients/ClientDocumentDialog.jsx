import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Loader2, Save, Printer, Download, Mail, Lock, Unlock, Trash2, Plus, X } from "lucide-react";

export const docCall = async (payload) => {
  const r = await base44.functions.invoke("clientDocuments", payload);
  if (r.data?.error) throw new Error(r.data.error);
  return r.data;
};
const msg = (e) => e?.response?.data?.error || e?.message || String(e);
const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export const DOC_STATUS = {
  draft: "bg-amber-50 text-amber-700 border-amber-200",
  final: "bg-blue-50 text-blue-700 border-blue-200",
  sent: "bg-emerald-50 text-emerald-700 border-emerald-200",
};
const LEVEL = {
  good: "bg-emerald-50 text-emerald-700 border-emerald-300",
  fair: "bg-amber-50 text-amber-700 border-amber-300",
  poor: "bg-orange-50 text-orange-700 border-orange-300",
  critical: "bg-red-50 text-red-700 border-red-300",
};
const TAGS = ["", "Urgent", "Recommended", "Optional", "High", "Medium", "Low", "Done"];
const selectCls = "h-9 rounded-md border border-input bg-background px-2 text-sm";

/** PDF as a blob URL (draft: rendered now; final/sent: the stored copy). */
async function pdfUrl(id) {
  const r = await docCall({ action: "pdf", id });
  if (r.url) {
    const res = await fetch(r.url);
    return { url: URL.createObjectURL(await res.blob()), filename: "report.pdf" };
  }
  const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
  return { url: URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), filename: r.filename };
}

function Preview({ c }) {
  return (
    <div className="bg-white text-slate-900 border rounded-lg p-5 space-y-4 text-sm">
      <div className="border-b pb-3">
        <h2 className="text-xl font-bold">{c.title}</h2>
        {c.subtitle && <p className="text-slate-600">{c.subtitle}</p>}
        {c.period_label && <p className="text-xs text-slate-500">{c.period_label}</p>}
      </div>
      {c.rating?.level && (
        <div className={`border rounded-md p-3 ${LEVEL[c.rating.level] || ""}`}>
          <p className="font-semibold">Overall network health: {c.rating.label}</p>
          {c.rating.note && <p className="text-slate-700">{c.rating.note}</p>}
        </div>
      )}
      {c.summary && <div><h3 className="font-semibold mb-1">Summary</h3>{c.summary.split(/\n+/).map((p, i) => <p key={i} className="mb-1.5">{p}</p>)}</div>}
      {c.stats?.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {c.stats.map((s, i) => <div key={i} className="bg-slate-100 rounded p-2"><p className="text-[11px] text-slate-500">{s.label}</p><p className="font-bold">{s.value}</p></div>)}
        </div>
      )}
      {(c.sections || []).map((s, i) => (
        <div key={i}>
          {s.heading && <h3 className="font-semibold mb-1">{s.heading}</h3>}
          {s.text && s.text.split(/\n+/).map((p, j) => <p key={j} className="mb-1.5">{p}</p>)}
          {(s.items || []).map((it, j) => (
            <div key={j} className="border-l-2 border-slate-300 pl-3 mb-2">
              <p className="font-medium flex gap-2 items-start">{it.title}{it.tag && <span className="ml-auto text-[10px] uppercase border rounded px-1.5 py-0.5 text-slate-600 whitespace-nowrap">{it.tag}</span>}</p>
              {it.detail && <p className="text-slate-700">{it.detail}</p>}
            </div>
          ))}
        </div>
      ))}
      {c.closing && <div className="pt-2 border-t">{c.closing.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
    </div>
  );
}

function Editor({ c, set }) {
  const upd = (k, v) => set({ ...c, [k]: v });
  const updSection = (i, patch) => upd("sections", c.sections.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const updItem = (i, k, patch) => updSection(i, { items: c.sections[i].items.map((it, j) => (j === k ? { ...it, ...patch } : it)) });
  return (
    <div className="space-y-4 text-sm">
      <div className="grid md:grid-cols-3 gap-2">
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Title</span><Input value={c.title || ""} onChange={(e) => upd("title", e.target.value)} /></label>
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Subtitle</span><Input value={c.subtitle || ""} onChange={(e) => upd("subtitle", e.target.value)} /></label>
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Period</span><Input value={c.period_label || ""} onChange={(e) => upd("period_label", e.target.value)} /></label>
      </div>
      <div className="grid md:grid-cols-[140px_160px_1fr] gap-2 items-end">
        <label className="space-y-1"><span className="text-xs text-muted-foreground">Health rating</span>
          <select className={`${selectCls} w-full`} value={c.rating?.level || ""} onChange={(e) => upd("rating", e.target.value ? { ...(c.rating || {}), level: e.target.value, label: c.rating?.label || e.target.value[0].toUpperCase() + e.target.value.slice(1) } : null)}>
            <option value="">None</option><option value="good">Good</option><option value="fair">Fair</option><option value="poor">Poor</option><option value="critical">Critical</option>
          </select>
        </label>
        {c.rating && <label className="space-y-1"><span className="text-xs text-muted-foreground">Rating label</span><Input value={c.rating.label || ""} onChange={(e) => upd("rating", { ...c.rating, label: e.target.value })} /></label>}
        {c.rating && <label className="space-y-1"><span className="text-xs text-muted-foreground">Rating note</span><Input value={c.rating.note || ""} onChange={(e) => upd("rating", { ...c.rating, note: e.target.value })} /></label>}
      </div>
      <label className="block space-y-1"><span className="text-xs text-muted-foreground">Summary</span><Textarea rows={5} value={c.summary || ""} onChange={(e) => upd("summary", e.target.value)} /></label>

      <div>
        <p className="text-xs text-muted-foreground mb-1">Figures</p>
        <div className="grid md:grid-cols-2 gap-1.5">
          {(c.stats || []).map((s, i) => (
            <div key={i} className="flex gap-1.5">
              <Input value={s.label} onChange={(e) => upd("stats", c.stats.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <Input className="w-40" value={s.value} onChange={(e) => upd("stats", c.stats.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => upd("stats", c.stats.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => upd("stats", [...(c.stats || []), { label: "", value: "" }])}><Plus className="h-4 w-4 mr-1" /> Figure</Button>
      </div>

      {(c.sections || []).map((s, i) => (
        <div key={i} className="border rounded-lg p-3 space-y-2">
          <div className="flex gap-1.5">
            <Input className="font-semibold" placeholder="Section heading" value={s.heading} onChange={(e) => updSection(i, { heading: e.target.value })} />
            <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" title="Remove section" onClick={() => upd("sections", c.sections.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
          </div>
          <Textarea rows={2} placeholder="Text (optional)" value={s.text || ""} onChange={(e) => updSection(i, { text: e.target.value })} />
          {(s.items || []).map((it, k) => (
            <div key={k} className="pl-3 border-l-2 space-y-1">
              <div className="flex gap-1.5">
                <Input placeholder="Point" value={it.title} onChange={(e) => updItem(i, k, { title: e.target.value })} />
                <select className={`${selectCls} w-36 shrink-0`} value={TAGS.includes(it.tag) ? it.tag : ""} onChange={(e) => updItem(i, k, { tag: e.target.value })}>
                  {TAGS.map((t) => <option key={t} value={t}>{t || "No label"}</option>)}
                </select>
                <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0" onClick={() => updSection(i, { items: s.items.filter((_, j) => j !== k) })}><X className="h-4 w-4" /></Button>
              </div>
              <Textarea rows={2} placeholder="Detail (optional)" value={it.detail || ""} onChange={(e) => updItem(i, k, { detail: e.target.value })} />
            </div>
          ))}
          <Button size="sm" variant="ghost" onClick={() => updSection(i, { items: [...(s.items || []), { title: "", detail: "", tag: "" }] })}><Plus className="h-4 w-4 mr-1" /> Point</Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => upd("sections", [...(c.sections || []), { heading: "", text: "", items: [] }])}><Plus className="h-4 w-4 mr-1" /> Section</Button>
      <label className="block space-y-1"><span className="text-xs text-muted-foreground">Closing</span><Textarea rows={2} value={c.closing || ""} onChange={(e) => upd("closing", e.target.value)} /></label>
    </div>
  );
}

/** View, edit, print, download and email a ClientDocument. */
export default function ClientDocumentDialog({ id, onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [content, setContent] = useState(null);
  const [recipients, setRecipients] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState("preview");
  const [emailing, setEmailing] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const take = (doc) => { setD(doc); setContent(doc.content || {}); setRecipients(doc.recipients || ""); };
  useEffect(() => {
    setD(null); setErr(""); setOk(""); setEmailing(false); setNote(""); setMode("preview");
    if (id) docCall({ action: "get", id }).then((r) => take(r.document)).catch((e) => setErr(msg(e)));
  }, [id]);

  const dirty = d && d.status === "draft" && (JSON.stringify(content) !== JSON.stringify(d.content || {}) || recipients !== (d.recipients || ""));
  const save = async () => { const r = await docCall({ action: "update", id: d.id, content, recipients }); take(r.document); onChanged?.(); };
  const run = async (key, fn, done) => {
    setBusy(key); setErr(""); setOk("");
    try { await fn(); if (done) setOk(done); } catch (e) { setErr(msg(e)); }
    setBusy("");
  };
  const withSaved = async (fn) => { if (dirty) await save(); return fn(); };

  const print = () => run("print", () => withSaved(async () => {
    const { url } = await pdfUrl(d.id);
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    f.src = url;
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { window.open(url, "_blank"); } setTimeout(() => f.remove(), 60_000); };
    document.body.appendChild(f);
  }));
  const download = () => run("download", () => withSaved(async () => {
    const { url, filename } = await pdfUrl(d.id);
    const a = document.createElement("a"); a.href = url;
    a.download = filename !== "report.pdf" ? filename : `${(d.title || "Report").replace(/[^A-Za-z0-9]+/g, "-")}.pdf`;
    a.click();
  }));
  const finalise = () => { if (confirm("Finalise this document? The PDF is stored on the client's record exactly as it is now.")) run("final", () => withSaved(async () => { const r = await docCall({ action: "finalise", id: d.id }); take(r.document); onChanged?.(); }), "Finalised and saved to the client's Documents."); };
  const reopen = () => run("reopen", async () => { const r = await docCall({ action: "reopen", id: d.id }); take(r.document); setMode("edit"); onChanged?.(); });
  const send = () => run("send", () => withSaved(async () => {
    const r = await docCall({ action: "send", id: d.id, recipients, message: note });
    take(r.document); setEmailing(false); onChanged?.();
  }), `Emailed to ${recipients}.`);
  const remove = () => { if (confirm(`Delete "${d.title}"? This cannot be undone.`)) run("delete", async () => { await docCall({ action: "delete", id: d.id }); onChanged?.(); onClose(); }); };

  const draft = d?.status === "draft";
  return (
    <Dialog open={!!id} onOpenChange={(o) => { if (!o) { if (dirty && !confirm("Close without saving your changes?")) return; onClose(); } }}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <span className="truncate">{d?.title || "Document"}</span>
            {d && <span className={`px-1.5 py-0.5 rounded border text-[11px] ${DOC_STATUS[d.status]}`}>{d.status}</span>}
          </DialogTitle>
          {d && <p className="text-xs text-muted-foreground">{d.client_name} · made {fmt(d.created_date)}{d.created_by ? ` by ${d.created_by}` : ""}{d.finalised_at ? ` · finalised ${fmt(d.finalised_at)}` : ""}{d.sent_at ? ` · emailed ${fmt(d.sent_at)} to ${(d.sent_to || []).join(", ")}` : ""}</p>}
        </DialogHeader>
        {!d ? (err ? <p className="text-sm text-red-600">{err}</p> : <Loader2 className="h-5 w-5 animate-spin" />) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {draft && <div className="inline-flex rounded-md border overflow-hidden mr-1">
                <button className={`px-3 text-sm h-8 ${mode === "preview" ? "bg-muted font-medium" : ""}`} onClick={() => setMode("preview")}>Preview</button>
                <button className={`px-3 text-sm h-8 ${mode === "edit" ? "bg-muted font-medium" : ""}`} onClick={() => setMode("edit")}>Edit</button>
              </div>}
              {draft && <Button size="sm" variant="outline" disabled={!dirty || !!busy} onClick={() => run("save", save, "Saved.")}>{busy === "save" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />} Save</Button>}
              <Button size="sm" variant="outline" disabled={!!busy} onClick={print}>{busy === "print" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Printer className="h-4 w-4 mr-1" />} Print</Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={download}>{busy === "download" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />} PDF</Button>
              <Button size="sm" variant="outline" disabled={!!busy} onClick={() => setEmailing((v) => !v)}><Mail className="h-4 w-4 mr-1" /> Email</Button>
              {draft && <Button size="sm" disabled={!!busy} onClick={finalise}>{busy === "final" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Lock className="h-4 w-4 mr-1" />} Finalise</Button>}
              {d.status === "final" && <Button size="sm" variant="outline" disabled={!!busy} onClick={reopen}><Unlock className="h-4 w-4 mr-1" /> Reopen to edit</Button>}
              <Button size="sm" variant="ghost" className="ml-auto text-red-600" disabled={!!busy} onClick={remove}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {emailing && (
              <div className="border rounded-lg p-3 space-y-2 bg-muted/30">
                <label className="block space-y-1"><span className="text-xs text-muted-foreground">To (separate several with commas)</span><Input value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="name@client.co.uk" /></label>
                <label className="block space-y-1"><span className="text-xs text-muted-foreground">Message (optional; a short standard covering note is used if left blank)</span><Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} /></label>
                <p className="text-xs text-muted-foreground">The PDF is attached. {draft ? "Sending finalises the document first. " : ""}It's logged in the client's Communications.</p>
                <Button size="sm" disabled={!!busy || !recipients.trim()} onClick={() => { if (confirm(`Email "${d.title}" to ${recipients}?`)) send(); }}>{busy === "send" ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Mail className="h-4 w-4 mr-1" />} Send</Button>
              </div>
            )}
            {err && <p className="text-sm text-red-600">{err}</p>}
            {ok && <p className="text-sm text-emerald-700">{ok}</p>}
            {d.send_error && !ok && <p className="text-sm text-amber-700">Last email failed: {d.send_error}</p>}
            {draft && mode === "edit" ? <Editor c={content} set={setContent} /> : <Preview c={content} />}
            {(d.send_log || []).length > 0 && (
              <div className="text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Email history</p>
                {d.send_log.slice().reverse().map((l, i) => <p key={i}>{fmt(l.at)} · {(l.to || []).join(", ")} · by {l.by}</p>)}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
