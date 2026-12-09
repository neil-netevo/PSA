import { useEffect, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const errOf = (e) => e?.response?.data?.error || e?.message || "Something went wrong";
const join = (a) => (a || []).join(", ");

/** Settings → Lead Finder: scoring weights, SIC-to-segment mapping, exclusions, sequence tags. */
export default function LeadFinderSettings() {
  const [d, setD] = useState(null);
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    base44.functions.invoke("leadFinder", { action: "settings" }).then(r => {
      setD(r.data);
      const x = r.data.settings;
      setS({ ...x, areas: join(x.areas), exclude_sics: join(x.exclude_sics), ce_sics: join(x.ce_sics), segment_sics: Object.fromEntries(Object.entries(x.segment_sics).map(([k, v]) => [k, join(v)])) });
    }).catch(e => setMsg({ error: true, text: errOf(e) }));
  }, []);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await base44.functions.invoke("leadFinder", { action: "save_settings", settings: s });
      const x = r.data.settings;
      setS({ ...x, areas: join(x.areas), exclude_sics: join(x.exclude_sics), ce_sics: join(x.ce_sics), segment_sics: Object.fromEntries(Object.entries(x.segment_sics).map(([k, v]) => [k, join(v)])) });
      setMsg({ text: "Saved. Every company has been rescored with these weights." });
    } catch (e) { setMsg({ error: true, text: errOf(e) }); }
    setBusy(false);
  };
  if (!s) return msg ? <p className="text-sm text-red-600">{msg.text}</p> : <Loader2 className="h-4 w-4 animate-spin" />;
  const w = (k, v) => setS({ ...s, weights: { ...s.weights, [k]: v } });
  return (
    <div className="space-y-5 max-w-3xl">
      <div className="bg-card border border-border rounded-xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="font-semibold text-foreground">Lead Finder scoring</h2><p className="text-sm text-muted-foreground">Points for each factor (score is capped at 100; Hot 70+, Warm 45 to 69). Check Lead Finder → Learning once 30 deals have closed.</p></div>
          <Button variant="outline" size="sm" onClick={() => setS({ ...s, weights: d.defaults.weights })}><RotateCcw className="h-3.5 w-3.5 mr-1" />Defaults</Button>
        </div>
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2">
          {Object.entries(d.factors).map(([k, label]) => (
            <div key={k} className="grid grid-cols-[1fr_80px] gap-2 items-center">
              <span className="text-sm text-foreground">{label}</span>
              <Input type="number" min="0" max="100" className="h-8" value={s.weights[k]} onChange={e => w(k, e.target.value)} />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h2 className="font-semibold text-foreground">Which companies</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="text-sm">Radius (miles from Hixon)<Input type="number" className="h-9 mt-1" value={s.radius_miles} onChange={e => setS({ ...s, radius_miles: e.target.value })} /></label>
          <label className="text-sm">Approve up to (a week)<Input type="number" className="h-9 mt-1" value={s.weekly_cap} onChange={e => setS({ ...s, weekly_cap: e.target.value })} /></label>
          <label className="text-sm">Postcode areas scanned<Input className="h-9 mt-1" value={s.areas} onChange={e => setS({ ...s, areas: e.target.value })} /></label>
        </div>
        <p className="text-xs text-muted-foreground">SIC codes per segment: 5-digit codes or ranges like 10000-33200, separated by commas. The first code that matches decides the segment. Changes apply at the next import.</p>
        {d.segments.map(seg => (
          <div key={seg} className="grid sm:grid-cols-[180px_1fr_170px] gap-2 items-start">
            <span className="text-sm font-medium pt-2">{seg}</span>
            <textarea rows={2} className="w-full rounded-md bg-background border border-input text-xs px-2 py-1.5" value={s.segment_sics[seg]} onChange={e => setS({ ...s, segment_sics: { ...s.segment_sics, [seg]: e.target.value } })} />
            <label className="text-xs text-muted-foreground">Sequence tag<Input className="h-8 mt-0.5" value={s.segment_tags[seg]} onChange={e => setS({ ...s, segment_tags: { ...s.segment_tags, [seg]: e.target.value } })} /></label>
          </div>
        ))}
        <label className="text-sm block">Never include (IT and telecoms competitors, dormant, holding companies)
          <textarea rows={2} className="w-full mt-1 rounded-md bg-background border border-input text-xs px-2 py-1.5" value={s.exclude_sics} onChange={e => setS({ ...s, exclude_sics: e.target.value })} /></label>
        <label className="text-sm block">SIC codes suggesting public-sector supply (Cyber Essentials factor, besides manufacturing and trades)
          <textarea rows={2} className="w-full mt-1 rounded-md bg-background border border-input text-xs px-2 py-1.5" value={s.ce_sics} onChange={e => setS({ ...s, ce_sics: e.target.value })} /></label>
        <p className="text-xs text-muted-foreground">An approved company with an email gets its segment's tag, which enrols it in the sequence with that enrolment tag (Campaigns → Sequences).</p>
      </div>
      {msg && <p className={`text-sm ${msg.error ? "text-red-600" : "text-green-600"}`}>{msg.text}</p>}
      <Button onClick={save} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Save className="h-4 w-4 mr-1" />}Save Lead Finder settings</Button>
    </div>
  );
}
