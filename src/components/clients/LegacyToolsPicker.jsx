import { AlertTriangle } from "lucide-react";

const KIND = { rmm: "RMM", remote: "Remote access", av: "Antivirus" };

/**
 * Old tools from a previous provider: what to look for and whether to remove them.
 * mode: off | check | remove. Removal needs the client's authorisation to be confirmed.
 */
export default function LegacyToolsPicker({ tools = [], selected = [], onSelected, mode, onMode, authorised, onAuthorised, allowOff = true, compact = false }) {
  const toggle = (id) => onSelected(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  const modes = [...(allowOff ? [["off", "Leave alone"]] : []), ["check", "Check only"], ["remove", "Remove"]];
  return (
    <div className="rounded-lg border border-border p-3 space-y-2.5">
      <div className="flex items-center gap-2 flex-wrap">
        <p className="text-sm font-medium text-foreground mr-auto">Old tools from a previous provider</p>
        <div className="flex gap-1 bg-muted rounded-md p-0.5">
          {modes.map(([k, l]) => (
            <button key={k} type="button" onClick={() => onMode(k)}
              className={`px-2 py-1 rounded text-xs ${mode === k ? "bg-card shadow text-foreground font-medium" : "text-muted-foreground"}`}>{l}</button>
          ))}
        </div>
      </div>
      {mode !== "off" && (
        <>
          <div className={`grid ${compact ? "grid-cols-1" : "sm:grid-cols-2"} gap-x-4 gap-y-1`}>
            {tools.map(t => (
              <label key={t.id} className="flex items-start gap-2 text-sm cursor-pointer" title={t.note || ""}>
                <input type="checkbox" className="mt-0.5 h-4 w-4" checked={selected.includes(t.id)} onChange={() => toggle(t.id)} />
                <span>{t.label} <span className="text-[11px] text-muted-foreground">{KIND[t.kind]}</span>
                  {t.note && selected.includes(t.id) && <span className="block text-[11px] text-muted-foreground">{t.note}</span>}</span>
              </label>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {mode === "check"
              ? "Reports which PCs have these, without changing anything."
              : "NetLock goes on first and remote/RMM tools are only removed once it's running. Old antivirus is only removed when ThreatDown is going on straight after. Anything protected by a password is reported, not forced."}
          </p>
          {mode === "remove" && onAuthorised && (
            <label className="flex items-start gap-2 text-sm cursor-pointer rounded-md bg-amber-500/10 border border-amber-500/30 p-2">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!authorised} onChange={e => onAuthorised(e.target.checked)} />
              <span><AlertTriangle className="h-3.5 w-3.5 inline text-amber-600 mr-1" />The client has authorised removing their previous provider's tools, and we have the handover details we need (admin passwords, backups, licences).</span>
            </label>
          )}
        </>
      )}
    </div>
  );
}
