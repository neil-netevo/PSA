import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import ClientSearchPicker from "@/components/clients/ClientSearchPicker";

const call = async (action, payload = {}) => (await base44.functions.invoke("sequences", { action, ...payload })).data;
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const KIND = { reply: ["Reply", "bg-emerald-100 text-emerald-700"], manual: ["Replied (staff)", "bg-emerald-50 text-emerald-700"], auto_reply: ["Automatic reply", "bg-slate-100 text-slate-600"], unsubscribe: ["Unsubscribe", "bg-red-100 text-red-700"] };

function ReplyModal({ id, onClose, onChanged }) {
  const [r, setR] = useState(null);
  const [client, setClient] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { call("reply", { reply_id: id }).then(x => setR(x.reply)).catch(e => setError(errOf(e))); }, [id]);
  const act = async (action, payload) => {
    setBusy(true); setError("");
    try { await call(action, { reply_id: id, ...payload }); onChanged(); onClose(); } catch (e) { setError(errOf(e)); }
    setBusy(false);
  };
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h2 className="font-semibold truncate">{r?.subject || "Reply"}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-sm">
          {error && <p className="text-red-600">{error}</p>}
          {!r ? <Loader2 className="h-4 w-4 animate-spin" /> : (
            <>
              <p className="text-xs text-muted-foreground">From {r.from} · {fmt(r.received_at)}{r.template_name ? ` · in reply to "${r.template_name}"` : ""}{r.matched_by ? ` · matched by ${r.matched_by}` : ""}</p>
              {r.client_id && <Link to={`/clients/${r.client_id}`} className="text-primary text-xs hover:underline">{r.client_name}</Link>}
              <pre className="whitespace-pre-wrap font-sans text-sm bg-muted/40 rounded-lg p-3">{r.text || r.snippet || "(no text)"}</pre>
              {r.status === "unmatched" && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                  <p className="text-xs font-medium text-amber-800">Couldn't tell which client this is from. Pick the client: it's then handled as a reply (sequence stopped, follow-up task).</p>
                  <ClientSearchPicker selectedClient={client} onSelect={setClient} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!client || busy} onClick={() => act("match_reply", { client_id: client.id })}>Match to {client?.company_name || "client"}</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => act("ignore_reply")}>Ignore</Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function RepliesTab() {
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("all");
  const openId = params.get("reply");
  const load = () => call("replies").then(r => setRows(r.replies)).catch(() => setRows([]));
  useEffect(() => { load(); }, []);
  const shown = (rows || []).filter(r => filter === "all" ? r.status !== "ignored" : filter === "unmatched" ? r.status === "unmatched" : r.kind === filter);
  const open = (id) => { const p = new URLSearchParams(params); if (id) p.set("reply", id); else p.delete("reply"); setParams(p, { replace: true }); };
  return (
    <div className="space-y-3">
      <div className="flex gap-1">
        {[["all", "All"], ["unmatched", `Unmatched${rows ? ` (${rows.filter(r => r.status === "unmatched").length})` : ""}`], ["reply", "Replies"], ["auto_reply", "Automatic"], ["unsubscribe", "Unsubscribes"]].map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} className={`text-xs px-2.5 py-1 rounded ${filter === k ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
      {!rows ? <p className="text-sm text-muted-foreground">Loading…</p> : shown.length === 0 ? <div className="text-center py-12 text-muted-foreground">No replies here.</div> : (
        <div className="bg-card border border-border rounded-xl divide-y divide-border">
          {shown.map(r => {
            const [label, cls] = KIND[r.kind] || [r.kind, ""];
            return (
              <button key={r.id} onClick={() => open(r.id)} className="w-full text-left flex items-start gap-3 p-3 hover:bg-muted/30">
                <span className="text-xs text-muted-foreground w-32 flex-shrink-0">{fmt(r.received_at)}</span>
                <span className={`text-xs px-1.5 py-0.5 rounded flex-shrink-0 ${r.status === "unmatched" ? "bg-amber-100 text-amber-800" : cls}`}>{r.status === "unmatched" ? "Unmatched" : label}</span>
                <span className="flex-1 min-w-0">
                  <span className="text-sm font-medium block truncate">{r.client_name || r.from}{r.subject ? ` · ${r.subject}` : ""}</span>
                  <span className="text-xs text-muted-foreground block truncate">{r.snippet}</span>
                </span>
                <span className="text-xs text-muted-foreground flex-shrink-0">{r.template_name || ""}{r.step_index != null ? ` · step ${r.step_index + 1}` : ""}</span>
              </button>
            );
          })}
        </div>
      )}
      {openId && <ReplyModal id={openId} onClose={() => open(null)} onChanged={load} />}
    </div>
  );
}
