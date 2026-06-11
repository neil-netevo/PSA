import { useState } from "react";
import { format } from "date-fns";
import { History, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

function VersionRow({ version, index, total, onRestore }) {
  const [open, setOpen] = useState(false);
  const label = `v${total - index}`;
  const date = version.saved_at ? format(new Date(version.saved_at), "dd MMM yyyy, HH:mm") : "Unknown";
  const sectionCount = (version.sections || []).length;
  const itemCount = (version.sections || []).reduce((s, sec) => s + (sec.items || []).length, 0);

  return (
    <div className="border border-border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors"
        onClick={() => setOpen(o => !o)}>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full font-mono">{label}</span>
          <div>
            <p className="text-sm font-medium">{date}</p>
            <p className="text-xs text-muted-foreground">{sectionCount} sections · {itemCount} items · £{Number(version.total || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {onRestore && (
            <Button size="sm" variant="outline" className="text-xs h-7 gap-1" onClick={e => { e.stopPropagation(); onRestore(version); }}>
              <RotateCcw className="w-3 h-3" /> Restore
            </Button>
          )}
          {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
        </div>
      </div>
      {open && (
        <div className="px-4 py-3 space-y-2 bg-background text-xs text-muted-foreground">
          <p><span className="font-semibold text-foreground">Status at save:</span> {version.status_at_save || "—"}</p>
          <p><span className="font-semibold text-foreground">Subtotal:</span> £{Number(version.subtotal || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
          <p><span className="font-semibold text-foreground">Total:</span> £{Number(version.total || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
          {(version.sections || []).map(s => (
            <div key={s.id} className="pl-2 border-l-2 border-primary/20">
              <p className="font-semibold text-foreground">{s.title}</p>
              {(s.items || []).map(i => (
                <p key={i.id} className="pl-2">{i.name} — £{Number(i.unit_price || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })} × {i.quantity || 1}</p>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function QuoteVersionHistory({ quote, onRestore }) {
  const versions = (quote?.version_history || []).slice().reverse();

  if (versions.length === 0) {
    return (
      <div className="bg-card border border-border rounded-2xl p-6">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-5 h-5 text-primary" />
          <h3 className="font-bold">Version History</h3>
        </div>
        <p className="text-sm text-muted-foreground">No versions saved yet. Versions are captured automatically when you edit a sent or viewed quote.</p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-2xl p-6">
      <div className="flex items-center gap-2 mb-4">
        <History className="w-5 h-5 text-primary" />
        <h3 className="font-bold">Version History</h3>
        <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">{versions.length} saved</span>
      </div>
      <div className="space-y-2">
        {versions.map((v, i) => (
          <VersionRow key={i} version={v} index={i} total={versions.length} onRestore={onRestore} />
        ))}
      </div>
    </div>
  );
}