import { useState, useRef, useEffect } from "react";
import { Settings2, Eye, EyeOff, RotateCcw, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Dropdown panel to show/hide and reorder columns.
 */
export default function ColumnCustomizer({ columns, onToggle, onReset, onReorder }) {
  const [open, setOpen] = useState(false);
  const ref = useRef();

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const visible = columns.filter(c => c.visible !== false).length;

  const moveLeft = (e, index) => {
    e.stopPropagation();
    if (index === 0) return;
    onReorder(index, index - 1);
  };

  const moveRight = (e, index) => {
    e.stopPropagation();
    if (index === columns.length - 1) return;
    onReorder(index, index + 1);
  };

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
        <div className="absolute right-0 top-10 z-50 bg-card border border-border rounded-xl shadow-xl w-64 p-2">
          <div className="flex items-center justify-between px-2 py-1 mb-1">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Columns</span>
            <button onClick={onReset} className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
          <div className="space-y-0.5 max-h-80 overflow-y-auto">
            {columns.map((col, index) => {
              const isVisible = col.visible !== false;
              return (
                <div
                  key={col.key}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-muted transition-colors"
                >
                  {/* Visibility toggle */}
                  <button
                    onClick={() => onToggle(col.key)}
                    className="flex-shrink-0"
                    title={isVisible ? "Hide column" : "Show column"}
                  >
                    {isVisible
                      ? <Eye className="h-3.5 w-3.5 text-blue-500" />
                      : <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />}
                  </button>

                  {/* Column label */}
                  <span className={`text-sm flex-1 min-w-0 truncate ${isVisible ? "text-foreground" : "text-muted-foreground"}`}>
                    {col.label}
                  </span>

                  {/* Reorder buttons */}
                  <div className="flex gap-0.5 flex-shrink-0">
                    <button
                      onClick={(e) => moveLeft(e, index)}
                      disabled={index === 0}
                      className="p-0.5 rounded hover:bg-accent disabled:opacity-20"
                      title="Move left"
                    >
                      <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                    <button
                      onClick={(e) => moveRight(e, index)}
                      disabled={index === columns.length - 1}
                      className="p-0.5 rounded hover:bg-accent disabled:opacity-20"
                      title="Move right"
                    >
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}