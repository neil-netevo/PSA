import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { FileText, Loader2, Plus } from "lucide-react";
import { ScoreBadge, fmtWhen } from "./securityUi";

// Security Posture → Reports: monthly Executive Security & Performance Reports by month and
// status, plus "Generate now" for testing or regenerating outside the 1st-of-month run.

export const STATUS = {
  draft: { label: "Draft – needs review", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  reviewed: { label: "Approved – ready to send", cls: "bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  sent: { label: "Sent", cls: "bg-green-500/15 text-green-700 dark:text-green-300" },
};

const ukPeriod = (d = new Date()) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit" }).formatToParts(d);
  return `${p.find((x) => x.type === "year").value}-${p.find((x) => x.type === "month").value}`;
};
const prevPeriod = (p) => { const [y, m] = p.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };
export const periodLabel = (p) => { const [y, m] = p.split("-").map(Number); return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }); };

export default function ReportsTab({ clientName, securityClientIds }) {
  const navigate = useNavigate();
  const [reports, setReports] = useState(null);
  const [pilot, setPilot] = useState([]);
  const [error, setError] = useState("");
  const thisMonth = ukPeriod(), lastMonth = prevPeriod(thisMonth);
  const [genClient, setGenClient] = useState("");
  const [genPeriod, setGenPeriod] = useState(thisMonth);
  const [generating, setGenerating] = useState(false);

  const load = () => Promise.all([
    base44.functions.invoke("securityReports", { action: "list" }).then((r) => r.data),
    base44.functions.invoke("securityReports", { action: "settings" }).then((r) => r.data),
  ]).then(([l, st]) => {
    if (!l?.success) throw new Error(l?.error || "Could not load reports");
    setReports(l.reports); setPilot(st?.pilot_client_ids || []);
  }).catch((e) => setError(e?.response?.data?.error || e.message));
  useEffect(() => { load(); }, []);

  // Pilot clients first, then any other client with security data.
  const choices = useMemo(() => {
    const ids = [...new Set([...pilot, ...securityClientIds])];
    return ids.map((id) => ({ id, name: clientName[id] || id, pilot: pilot.includes(id) }))
      .sort((a, b) => (b.pilot - a.pilot) || a.name.localeCompare(b.name));
  }, [pilot, securityClientIds, clientName]);
  useEffect(() => { if (!genClient && choices[0]) setGenClient(choices[0].id); }, [choices, genClient]);

  const generate = async () => {
    const existing = reports?.find((r) => r.client_id === genClient && r.period === genPeriod);
    if (existing?.status === "sent") { setError("That report has already been sent."); return; }
    if (existing && !window.confirm("A report for this client and month already exists. Regenerating replaces its figures and any edits to the text. Continue?")) return;
    setGenerating(true); setError("");
    try {
      const r = await base44.functions.invoke("securityReports", { action: "generate", client_id: genClient, period: genPeriod });
      if (!r.data?.success) throw new Error(r.data?.error || "Could not generate");
      navigate(`/security-reports/${r.data.report.id}`);
    } catch (e) { setError(e?.response?.data?.error || e.message); setGenerating(false); }
  };

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border rounded-xl p-4 flex flex-col md:flex-row md:items-end gap-3">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-foreground flex items-center gap-2"><Plus className="h-4 w-4 text-primary" /> Generate a report now</div>
          <p className="text-xs text-muted-foreground mt-0.5">Drafts are made automatically at 06:00 on the 1st for pilot clients (Settings → Security Integrations). Use this to test, or for another client. The AI draft takes about 30 seconds.</p>
        </div>
        <select value={genClient} onChange={(e) => setGenClient(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm max-w-xs">
          {choices.map((c) => <option key={c.id} value={c.id}>{c.name}{c.pilot ? " (pilot)" : ""}</option>)}
        </select>
        <select value={genPeriod} onChange={(e) => setGenPeriod(e.target.value)} className="h-9 rounded-md border border-border bg-background px-2 text-sm">
          <option value={thisMonth}>{periodLabel(thisMonth)} (so far)</option>
          <option value={lastMonth}>{periodLabel(lastMonth)}</option>
        </select>
        <Button onClick={generate} disabled={generating || !genClient}>
          {generating ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Drafting…</> : "Generate"}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {!reports ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : reports.length === 0 ? (
        <p className="text-sm text-muted-foreground py-8 text-center">No reports yet.</p>
      ) : (
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-muted-foreground text-xs">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Month</th>
                <th className="px-3 py-2 text-left font-medium">Client</th>
                <th className="px-3 py-2 text-left font-medium">Score</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2 text-left font-medium">Drafted</th>
                <th className="px-3 py-2 text-left font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {reports.map((r) => (
                <tr key={r.id} className="hover:bg-muted/50 cursor-pointer" onClick={() => navigate(`/security-reports/${r.id}`)}>
                  <td className="px-3 py-2 whitespace-nowrap"><FileText className="h-3.5 w-3.5 inline mr-1.5 text-muted-foreground" />{periodLabel(r.period)}</td>
                  <td className="px-3 py-2 font-medium text-foreground">{r.client_name}</td>
                  <td className="px-3 py-2"><ScoreBadge score={r.score} rating={r.rating} size="sm" /></td>
                  <td className="px-3 py-2"><span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS[r.status]?.cls}`}>{STATUS[r.status]?.label || r.status}</span></td>
                  <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">{fmtWhen(r.generated_at)}</td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">{r.sent_at ? `${fmtWhen(r.sent_at)} to ${(r.sent_to || []).join(", ")}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
