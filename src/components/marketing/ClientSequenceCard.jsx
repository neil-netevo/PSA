import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { ListOrdered, Reply, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EnrollmentActions } from "@/components/campaigns/SequencesTab";

const call = async (action, payload = {}) => (await base44.functions.invoke("sequences", { action, ...payload })).data;
const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const fmt = (d) => d ? new Date(d).toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** The client's email sequence: current enrolment, next step, Pause / Resume / Stop, enrol, and Replied. */
export default function ClientSequenceCard({ client, onChanged }) {
  const [rows, setRows] = useState(null);
  const [seqs, setSeqs] = useState([]);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const load = () => call("enrollments", { client_id: client.id }).then(r => setRows(r.enrollments)).catch(() => setRows([]));
  useEffect(() => { load(); call("list").then(r => setSeqs((r.sequences || []).filter(s => s.is_active))).catch(() => {}); }, [client.id]);
  const done = () => { load(); onChanged?.(); };
  const live = (rows || []).find(e => ["Active", "Paused"].includes(e.status));
  const last = (rows || [])[0];

  const enrol = async () => {
    setBusy("enrol"); setError("");
    try { await call("enrol", { sequence_id: pick, client_id: client.id }); setPick(""); done(); } catch (e) { setError(errOf(e)); }
    setBusy(null);
  };
  const replied = async () => {
    if (!confirm("Record that they replied to a campaign email? This stops any sequence, moves a prospect to Engaged and makes a follow-up task for the next working day.")) return;
    setBusy("replied"); setError("");
    try { await call("replied", { client_id: client.id }); done(); } catch (e) { setError(errOf(e)); }
    setBusy(null);
  };

  return (
    <div className="rounded-lg border border-border p-3 space-y-2">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5">
          <ListOrdered className="h-5 w-5 text-violet-600 mt-0.5" />
          <div className="text-sm">
            {rows === null ? <p className="text-muted-foreground">Loading sequence…</p> : live ? (
              <>
                <p className="font-medium">In "{live.sequence_name}" · <span className={live.status === "Paused" ? "text-amber-700" : "text-green-700"}>{live.status}</span></p>
                <p className="text-xs text-muted-foreground">
                  {live.waiting ? `Step ${live.waiting.step_index + 1} of ${live.steps_total}: email queued for ${fmt(live.waiting.send_after)}`
                    : `Next: step ${live.step_index + 1} of ${live.steps_total}, ${live.next_step || ""}, ${fmt(live.next_due_at)}`}
                  {live.status === "Paused" && live.stop_note ? ` · ${live.stop_note}` : ""}
                </p>
              </>
            ) : (
              <>
                <p className="font-medium">Not in a sequence</p>
                {last && <p className="text-xs text-muted-foreground">Last: "{last.sequence_name}", {last.status.toLowerCase()}{last.stop_reason ? ` (${last.stop_reason})` : ""} {fmt(last.ended_at)}</p>}
              </>
            )}
          </div>
        </div>
        <div className="flex gap-1.5 flex-wrap items-center">
          {live ? <EnrollmentActions e={{ ...live, client_name: client.company_name }} onDone={done} /> : (
            <>
              <select value={pick} onChange={e => setPick(e.target.value)} className="rounded-md bg-background border border-input text-xs px-2 h-8">
                <option value="">Enrol in a sequence…</option>
                {seqs.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!pick || !!busy} onClick={enrol}>{busy === "enrol" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Enrol"}</Button>
              <Button size="sm" variant="outline" className="h-8 text-xs text-emerald-700 border-emerald-200" disabled={!!busy} onClick={replied}>
                {busy === "replied" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Reply className="h-3 w-3 mr-1" />} Replied
              </Button>
            </>
          )}
        </div>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
