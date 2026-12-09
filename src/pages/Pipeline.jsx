import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { AlertTriangle, ArrowLeft, CalendarClock, Loader2, MapPin, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SEGMENTS, LEAD_SOURCES, SCORE_BANDS, LOST_REASONS, bandClass, stageClass } from "@/lib/prospects";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const money = (n) => `£${Number(n || 0).toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const label = (n) => (Number.isInteger(Number(n)) ? String(n) : `${Math.floor(n)} to ${Math.ceil(n)}`);
const COLUMN_TITLE = { Won: "Won (this month)", Lost: "Lost (this month)" };
const MEASURES = [["prospects", "New prospects"], ["meetings", "First meetings"], ["proposals", "Proposals sent"], ["won", "Clients won"]];
const today = () => new Date().toISOString().slice(0, 10);

function Progress({ progress }) {
  if (!progress) return null;
  const { targets: t, actual: a } = progress;
  // How far through the month we are, to judge "on track".
  const d = new Date(); const dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); const through = d.getDate() / dim;
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {MEASURES.map(([k, name]) => {
        const target = Number(t[k]) || 0; const actual = a[k] || 0;
        const p = target ? Math.min(100, Math.round((actual / target) * 100)) : 0;
        const onTrack = target ? actual / target >= through - 0.1 : true;
        const colour = actual >= target && target ? "bg-green-500" : onTrack ? "bg-cyan-500" : "bg-amber-500";
        return (
          <div key={k} className="bg-card border border-border rounded-xl p-3">
            <div className="flex items-baseline justify-between">
              <p className="text-xs text-muted-foreground">{name} this month</p>
              <p className="text-sm"><span className="font-bold text-foreground">{actual}</span><span className="text-muted-foreground"> / {label(target)}</span></p>
            </div>
            <div className="h-2 rounded bg-muted mt-2"><div className={`h-2 rounded ${colour}`} style={{ width: `${p}%` }} /></div>
          </div>
        );
      })}
    </div>
  );
}

function Card({ c, index, disabled }) {
  const overdue = c.next_task && c.next_task.due_date < today();
  return (
    <Draggable draggableId={c.id} index={index} isDragDisabled={disabled}>
      {(p) => (
        <div ref={p.innerRef} {...p.draggableProps} {...p.dragHandleProps}
          className={`bg-card border rounded-lg p-2.5 mb-2 text-xs space-y-1 shadow-sm ${c.stale ? "border-amber-400" : "border-border"}`}>
          <div className="flex items-start justify-between gap-2">
            <Link to={`/clients/${c.id}`} className="font-semibold text-sm text-foreground hover:underline leading-tight">{c.company}</Link>
            {c.band && <span className={`shrink-0 px-1.5 rounded border text-[10px] ${bandClass[c.band] || ""}`}>{c.band}</span>}
          </div>
          <p className="text-muted-foreground flex items-center gap-1">{c.town && <><MapPin className="h-3 w-3" />{c.town} · </>}{c.segment || "No segment"}</p>
          <p className="text-muted-foreground">{c.lead_source || "No source"}{c.owner ? ` · ${c.owner.split("@")[0]}` : ""}</p>
          <div className="flex items-center justify-between gap-2">
            <span className={c.stale ? "text-amber-600 font-medium flex items-center gap-1" : "text-muted-foreground"}>
              {c.stale && <AlertTriangle className="h-3 w-3" />}{c.days_in_stage != null ? `${c.days_in_stage}d in stage` : ""}
            </span>
            {c.monthly_value > 0 && <span className="font-medium text-foreground">{money(c.monthly_value)}/mo</span>}
          </div>
          {c.lost_reason && <p className="text-red-600">Lost: {c.lost_reason}</p>}
          {c.next_task
            ? <p className={`flex items-center gap-1 ${overdue ? "text-red-600" : "text-muted-foreground"}`} title={c.next_task.title}><CalendarClock className="h-3 w-3 shrink-0" /><span className="truncate">{c.next_task.due_date}: {c.next_task.title}</span></p>
            : <p className="text-muted-foreground/70">No open task</p>}
        </div>
      )}
    </Draggable>
  );
}

/** What a drop needs before it happens: Lost needs a reason, Won a confirmation, Meeting booked a date. */
function MoveDialog({ move, onCancel, onDone }) {
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true); setError("");
    try {
      if (move.to === "Won") await base44.functions.invoke("prospects", { action: "mark_won", client_id: move.card.id });
      else await base44.functions.invoke("prospects", {
        action: "set_stage", client_id: move.card.id, stage: move.to,
        ...(move.to === "Lost" ? { lost_reason: reason } : {}),
        ...(move.to === "Meeting booked" && when ? { meeting_at: new Date(when).toISOString() } : {}),
      });
      onDone();
    } catch (e) { setError(errOf(e)); setBusy(false); }
  };
  const blocked = move.to === "Lost" && !reason;
  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">{move.card.company}: {move.to}</h2>
          <button onClick={onCancel}><X className="h-4 w-4" /></button>
        </div>
        {move.to === "Won" && <p className="text-sm text-muted-foreground">Mark as won? They become an active client and show in billing and client counts. Google review and referral tasks are added for 30 and 60 days on.</p>}
        {move.to === "Lost" && (
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Why was it lost? "Timing" brings them back to Targeted in 6 months for the nurture newsletter.</p>
            <select className="h-9 w-full rounded-md bg-background border border-input text-sm px-2" value={reason} onChange={e => setReason(e.target.value)}>
              <option value="">Choose a reason…</option>
              {LOST_REASONS.map(r => <option key={r}>{r}</option>)}
            </select>
          </div>
        )}
        {move.to === "Meeting booked" && (
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">When is the meeting? The "Prepare for meeting" task is due the working day before. You can leave it blank and add it later.</p>
            <Input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} />
          </div>
        )}
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={go} disabled={busy || blocked}>{busy && <Loader2 className="h-4 w-4 animate-spin mr-1" />}{move.to === "Won" ? "Mark as won" : "Move"}</Button>
        </div>
      </div>
    </div>
  );
}

function ListView({ column, onBack }) {
  return (
    <div className="bg-card border border-border rounded-xl">
      <div className="p-4 border-b border-border flex items-center gap-3">
        <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"><ArrowLeft className="h-4 w-4" /> Board</button>
        <h2 className="font-semibold">{column.stage} · {column.count}</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-muted-foreground border-b border-border text-left">
            {["Company", "Town", "Segment", "Score", "Source", "Days in stage", "Next task"].map(h => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}
          </tr></thead>
          <tbody>
            {column.cards.map(c => (
              <tr key={c.id} className="border-b border-border hover:bg-muted/40">
                <td className="px-3 py-2"><Link className="hover:underline font-medium" to={`/clients/${c.id}`}>{c.company}</Link></td>
                <td className="px-3 py-2 text-muted-foreground">{c.town}</td>
                <td className="px-3 py-2 text-muted-foreground">{c.segment}</td>
                <td className="px-3 py-2">{c.lead_score ?? "—"} {c.band && <span className={`ml-1 px-1.5 rounded border text-[10px] ${bandClass[c.band] || ""}`}>{c.band}</span>}</td>
                <td className="px-3 py-2 text-muted-foreground">{c.lead_source}</td>
                <td className={`px-3 py-2 ${c.stale ? "text-amber-600 font-medium" : "text-muted-foreground"}`}>{c.days_in_stage ?? "—"}</td>
                <td className="px-3 py-2 text-muted-foreground text-xs">{c.next_task ? `${c.next_task.due_date}: ${c.next_task.title}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Sales pipeline: a column per stage, drag to move, progress against this month's targets. */
export default function Pipeline() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ segment: "", band: "", lead_source: "", owner: "" });
  const [listStage, setListStage] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [move, setMove] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const r = await base44.functions.invoke("prospects", { action: "pipeline", filters: { ...filters, stage: listStage || undefined } });
      setData(r.data);
    } catch (e) { setError(errOf(e)); }
    setLoading(false);
  }, [filters, listStage]);
  useEffect(() => { load(); }, [load]);

  if (user && !["admin", "manager", "sales"].includes(user.role)) return <div className="p-6 text-sm text-muted-foreground">The pipeline is for sales, managers and admins.</div>;

  const onDragEnd = (r) => {
    if (!r.destination || r.destination.droppableId === r.source.droppableId) return;
    const card = data.columns.find(c => c.stage === r.source.droppableId)?.cards.find(c => c.id === r.draggableId);
    if (!card) return;
    const to = r.destination.droppableId;
    if (["Won", "Lost", "Meeting booked"].includes(to)) { setMove({ card, to }); return; }
    // Plain moves happen straight away; show the card in its new column while saving.
    setData(d => ({ ...d, columns: d.columns.map(c => c.stage === r.source.droppableId ? { ...c, count: c.count - 1, cards: c.cards.filter(x => x.id !== card.id) }
      : c.stage === to ? { ...c, count: c.count + 1, cards: [{ ...card, days_in_stage: 0, stale: false }, ...c.cards] } : c) }));
    base44.functions.invoke("prospects", { action: "set_stage", client_id: card.id, stage: to }).then(() => setTimeout(load, 600)).catch(e => { setError(errOf(e)); load(); });
  };

  const sel = (k, options, all) => (
    <select className="h-9 rounded-md bg-background border border-input text-sm px-2" value={filters[k]} onChange={e => setFilters(f => ({ ...f, [k]: e.target.value }))}>
      <option value="">{all}</option>
      {options.map(o => (typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
  const listColumn = listStage && data?.columns.find(c => c.stage === listStage);

  return (
    <div className="p-4 lg:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Pipeline</h1>
          <p className="text-sm text-muted-foreground">Drag a card to change its stage. Amber cards have sat in their stage over 14 days (21 for Proposal sent).</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {sel("segment", SEGMENTS, "All segments")}
          {sel("band", [...SCORE_BANDS, "No score"], "All bands")}
          {sel("lead_source", LEAD_SOURCES, "All sources")}
          {sel("owner", [...(data?.owners || []).map(o => ({ value: o, label: o.split("@")[0] })), { value: "(none)", label: "No owner" }], "All owners")}
          <Button variant="outline" size="sm" className="h-9" onClick={load} disabled={loading}>{loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}</Button>
        </div>
      </div>
      <Progress progress={data?.progress} />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!data ? <Loader2 className="h-5 w-5 animate-spin" /> : listColumn ? <ListView column={listColumn} onBack={() => setListStage(null)} /> : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-4">
            {data.columns.map(col => (
              <div key={col.stage} className="w-64 shrink-0 bg-muted/40 rounded-xl border border-border flex flex-col max-h-[calc(100vh-260px)]">
                <div className="p-3 border-b border-border">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded ${stageClass[col.stage] || ""}`}>{COLUMN_TITLE[col.stage] || col.stage}</span>
                    <span className="text-sm font-bold text-foreground">{col.count}</span>
                  </div>
                  {col.monthly_value !== undefined && <p className="text-xs text-muted-foreground mt-1">{money(col.monthly_value)} a month in open quotes</p>}
                  {col.truncated && <p className="text-xs text-muted-foreground mt-1">Top 20 by lead score · <button className="text-primary hover:underline" onClick={() => setListStage(col.stage)}>show all</button></p>}
                </div>
                <Droppable droppableId={col.stage}>
                  {(p, s) => (
                    <div ref={p.innerRef} {...p.droppableProps} className={`p-2 flex-1 overflow-y-auto min-h-[80px] ${s.isDraggingOver ? "bg-primary/5" : ""}`}>
                      {col.cards.map((c, i) => <Card key={c.id} c={c} index={i} disabled={col.stage === "Won"} />)}
                      {p.placeholder}
                      {col.cards.length === 0 && <p className="text-xs text-muted-foreground text-center py-4">None</p>}
                    </div>
                  )}
                </Droppable>
              </div>
            ))}
          </div>
        </DragDropContext>
      )}
      {move && <MoveDialog move={move} onCancel={() => setMove(null)} onDone={() => { setMove(null); setTimeout(load, 600); }} />}
    </div>
  );
}
