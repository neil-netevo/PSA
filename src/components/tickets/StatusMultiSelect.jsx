import { useRef, useEffect, useState } from "react";
import { ChevronDown, Check } from "lucide-react";

export default function StatusMultiSelect({ statuses, selected, onChange, resolvedStatuses = [] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggle = (status) => {
    const cur = selected.filter(s => s !== "*"); // picking a status replaces "Every ticket"
    if (cur.includes(status)) {
      onChange(cur.filter(s => s !== status));
    } else {
      onChange([...cur, status]);
    }
  };

  const activeStatuses = statuses.filter(s => !resolvedStatuses.includes(s));
  const resolvedOnlyStatuses = statuses.filter(s => resolvedStatuses.includes(s));

  const label = selected.length === 0
    ? "Open tickets"
    : selected[0] === "*"
    ? "Every ticket"
    : selected.length === 1
    ? selected[0]
    : `${selected.length} Statuses`;

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1 bg-background border text-foreground text-xs rounded px-2 py-1 h-7 whitespace-nowrap transition-colors ${
          selected.length > 0 ? "border-primary text-primary" : "border-input"
        }`}
      >
        {label}
        <ChevronDown className="h-3 w-3 ml-0.5 flex-shrink-0" />
      </button>

      {open && (
        <div className="absolute z-50 top-full mt-1 left-0 bg-white dark:bg-slate-900 border border-border rounded-lg shadow-xl min-w-[170px] py-1 overflow-hidden">
          <button
            onClick={() => onChange([])}
            className={`w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-muted transition-colors ${selected.length === 0 ? "font-semibold text-primary" : "text-foreground"}`}
          >
            Open tickets <span className="text-muted-foreground font-normal ml-1">(hides {resolvedStatuses.join(", ")})</span>
            {selected.length === 0 && <Check className="h-3 w-3 text-primary" />}
          </button>
          <button
            onClick={() => onChange(["*"])}
            className={`w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-muted transition-colors ${selected[0] === "*" ? "font-semibold text-primary" : "text-foreground"}`}
          >
            Every ticket
            {selected[0] === "*" && <Check className="h-3 w-3 text-primary" />}
          </button>
          <div className="border-t border-border my-1" />
          {activeStatuses.map(status => (
            <button
              key={status}
              onClick={() => toggle(status)}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-muted transition-colors text-left text-foreground"
            >
              <span>{status}</span>
              {selected.includes(status) && <Check className="h-3 w-3 text-primary flex-shrink-0" />}
            </button>
          ))}
          {resolvedOnlyStatuses.length > 0 && (
            <>
              <div className="border-t border-border my-1" />
              <div className="px-3 py-1 text-xs text-muted-foreground bg-muted/40 font-medium">Resolved</div>
              {resolvedOnlyStatuses.map(status => (
                <button
                  key={status}
                  onClick={() => toggle(status)}
                  className="w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-muted transition-colors text-left text-muted-foreground"
                >
                  <span>{status}</span>
                  {selected.includes(status) && <Check className="h-3 w-3 text-primary flex-shrink-0" />}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}