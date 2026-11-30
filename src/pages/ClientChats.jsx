// NetLock tray chat requests, with standard replies ready to copy into the NetLock chat window.
// NetLock has no API for the chat itself: requests are read from its database (function
// netlockChat) and have to be accepted and answered in the NetLock console.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { currentCompany } from "@/lib/company";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { replyContext, fillReply } from "@/lib/cannedReplies";
import { sortReplies } from "@/components/settings/CannedReplyManager";
import { Loader2, RefreshCw, ExternalLink, Copy, Check, MessagesSquare, Monitor, Building2, Settings2 } from "lucide-react";

const DEFAULT_CONSOLE_URL = "https://nl-webconsole.netevo.co.uk";
const fmt = (iso) => iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
const OPEN = ["pending", "offered"];

const STATE = {
  pending: { label: "Waiting", tone: "bg-amber-500/15 text-amber-700 border-amber-500/40" },
  offered: { label: "Waiting", tone: "bg-amber-500/15 text-amber-700 border-amber-500/40" },
  accepted: { label: "Accepted", tone: "bg-emerald-500/15 text-emerald-700 border-emerald-500/40" },
  declined: { label: "Declined", tone: "bg-slate-500/15 text-slate-700 border-slate-500/40" },
  timeout: { label: "Missed", tone: "bg-red-500/15 text-red-700 border-red-500/40" },
  no_admin_available: { label: "Missed (no one online)", tone: "bg-red-500/15 text-red-700 border-red-500/40" },
  cancelled: { label: "Cancelled", tone: "bg-slate-500/15 text-slate-700 border-slate-500/40" },
};

function useNow(active) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export default function ClientChats() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [requests, setRequests] = useState([]);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [consoleUrl, setConsoleUrl] = useState(DEFAULT_CONSOLE_URL);
  const [companyName, setCompanyName] = useState("");
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState(null);
  const selectedId = params.get("request");

  const load = () => base44.entities.NetlockChatRequest.list("-requested_at", 200).then(setRequests).finally(() => setLoading(false));

  useEffect(() => {
    load();
    base44.entities.CannedReply.list("sort_order", 500).then((r) => setReplies(r.filter((x) => x.is_active !== false).sort(sortReplies))).catch(() => {});
    base44.entities.AppSetting.filter({ key: "netlock_console_url" }).then((s) => s[0]?.value && setConsoleUrl(s[0].value)).catch(() => {});
    currentCompany().then((c) => setCompanyName(c?.company_trading_name || c?.company_name || "")).catch(() => {});
    const unsub = base44.entities.NetlockChatRequest.subscribe(() => load());
    return () => unsub();
  }, []);

  const anyOpen = requests.some((r) => OPEN.includes(r.state));
  const now = useNow(anyOpen);
  const selected = requests.find((r) => r.id === selectedId) || requests[0] || null;
  const ctx = useMemo(() => replyContext({ request: selected, user, companyName }), [selected, user, companyName]);

  const checkNow = async () => {
    setChecking(true); setError("");
    try {
      const r = await base44.functions.invoke("netlockChat", { action: "refresh" });
      if (r.data?.error) throw new Error(r.data.error);
      await load();
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || String(e));
    } finally { setChecking(false); }
  };

  const openConsole = () => window.open(`${String(consoleUrl).replace(/\/$/, "")}/`, "netlock-console");

  const copy = async (key, text) => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
    }
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  };

  const shown = replies.filter((r) => !search || `${r.title} ${r.body} ${r.category}`.toLowerCase().includes(search.toLowerCase()));
  const cats = [...new Set(shown.map((r) => r.category || "General"))];

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><MessagesSquare className="h-6 w-6" />Client Chats</h1>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Chat requests from the NetLock tray icon. Accept them in the NetLock console within 2 minutes, then chat there. Copy a standard reply from the right.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={checkNow} disabled={checking}>
            {checking ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}Check now
          </Button>
          <Button onClick={openConsole}><ExternalLink className="h-4 w-4 mr-1" />Open NetLock</Button>
        </div>
      </div>
      {error && <div className="text-sm text-red-600 border border-red-500/40 bg-red-500/10 rounded-lg p-3">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] gap-4">
        <div className="bg-card border border-border rounded-xl divide-y divide-border">
          {loading ? <div className="p-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            : requests.length === 0 ? <div className="p-8 text-center text-sm text-muted-foreground">No chat requests yet. They appear here, and pop up, as soon as someone clicks chat in the NetLock tray icon.</div>
            : requests.map((r) => {
              const st = STATE[r.state] || { label: r.state, tone: "bg-muted" };
              const left = OPEN.includes(r.state) && r.expires_at ? Math.max(0, Math.round((new Date(r.expires_at).getTime() - now) / 1000)) : null;
              const isSel = selected?.id === r.id;
              return (
                <button key={r.id} onClick={() => setParams({ request: r.id })}
                  className={`w-full text-left p-3 flex gap-3 items-start hover:bg-accent/50 ${isSel ? "bg-accent/60" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{r.client_name || r.tenant_name || "Unknown client"}</span>
                      <span className={`text-[11px] px-1.5 py-0.5 rounded border ${st.tone}`}>
                        {st.label}{left != null && (left > 0 ? ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left` : " · expiring")}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {r.username || "User"} on {r.device_name || `device ${r.netlock_device_id}`} · {fmt(r.requested_at)}
                      {r.state === "accepted" && r.operator_name ? ` · answered by ${r.operator_name}` : ""}
                    </div>
                    {r.message && <div className="text-sm mt-1 italic break-words">"{r.message}"</div>}
                  </div>
                </button>
              );
            })}
        </div>

        <div className="space-y-3">
          {selected && (
            <div className="bg-card border border-border rounded-xl p-3 text-sm space-y-1">
              <div className="font-medium">{selected.client_name || selected.tenant_name || "Unknown client"}</div>
              <div className="flex flex-wrap gap-3 text-xs">
                {selected.client_id
                  ? <Link className="inline-flex items-center gap-1 text-primary hover:underline" to={`/clients/${selected.client_id}`}><Building2 className="h-3.5 w-3.5" />Client</Link>
                  : <span className="text-muted-foreground">No PSA client matched</span>}
                {selected.asset_id
                  ? <Link className="inline-flex items-center gap-1 text-primary hover:underline" to={`/assets?asset_id=${selected.asset_id}`}><Monitor className="h-3.5 w-3.5" />{selected.device_name || "Asset"}</Link>
                  : <span className="text-muted-foreground">No PSA asset matched</span>}
                <Link className="inline-flex items-center gap-1 text-primary hover:underline" to={`/tickets?new_ticket=1${selected.client_id ? `&client_id=${selected.client_id}` : ""}`}>New ticket</Link>
              </div>
            </div>
          )}
          <div className="bg-card border border-border rounded-xl p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-sm">Standard replies</div>
              <Link to="/settings?tab=chat_replies" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"><Settings2 className="h-3.5 w-3.5" />Manage</Link>
            </div>
            <Input placeholder="Search replies…" value={search} onChange={(e) => setSearch(e.target.value)} />
            {replies.length === 0 && <div className="text-xs text-muted-foreground">No standard replies yet. Add them in Settings → Chat Replies.</div>}
            <div className="space-y-3 max-h-[65vh] overflow-y-auto pr-1">
              {cats.map((cat) => (
                <div key={cat}>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">{cat}</div>
                  <div className="space-y-1.5">
                    {shown.filter((r) => (r.category || "General") === cat).map((r) => {
                      const text = fillReply(r.body, ctx);
                      return (
                        <button key={r.id} onClick={() => copy(r.id, text)} title="Copy to paste into the NetLock chat"
                          className="w-full text-left rounded-lg border border-border p-2 hover:bg-accent/50 group">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium">{r.title}</span>
                            {copied === r.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground" />}
                          </div>
                          <div className="text-xs text-muted-foreground whitespace-pre-wrap break-words">{text}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
