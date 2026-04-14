import { useState, useRef, useEffect } from "react";
import { Settings2, GripVertical, Eye, EyeOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Dropdown panel to show/hide columns and drag-resize widths.
 */
export default function ColumnCustomizer({ columns, onToggle, onReset }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const visible = columns.filter(c => c.visible !== false).length;

  return (
    <div className="relative" ref={ref}>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(v => !v)}
        className={`gap-1.5 ${open ? "bg-accent" : ""}`}
        title="Customise columns"
      >
        <Settings2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline text-xs">Columns</span>
        <span className="text-xs text-muted-foreground">{visible}/{columns.length}</span>
      </Button>

      {open && (
        <div className="absolute right-0 top-10 z-50 bg-card border border-border rounded-xl shadow-xl w-56 p-2">
          <div className="flex items-center justify-between px-2 py-1 mb-1">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Columns</span>
            <button onClick={() => { onReset(); }} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
          <div className="space-y-0.5 max-h-80 overflow-y-auto">
            {columns.map(col => {
              const isVisible = col.visible !== false;
              return (
                <button
                  key={col.key}
                  onClick={() => onToggle(col.key)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted text-left transition-colors"
                >
                  {isVisible
                    ? <Eye className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />
                    : <EyeOff className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />}
                  <span className={`text-sm flex-1 ${isVisible ? "text-foreground" : "text-muted-foreground"}`}>
                    {col.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}