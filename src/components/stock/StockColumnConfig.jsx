import { useState } from "react";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import { GripVertical, Settings2, X, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export const DEFAULT_COLUMNS = [
  { id: "supplier",   label: "Supplier",    width: "w-20"  },
  { id: "stock",      label: "In Stock",    width: "w-16"  },
  { id: "reorder_at", label: "Reorder At",  width: "w-16"  },
  { id: "target",     label: "Target",      width: "w-14"  },
  { id: "order_qty",  label: "Order Qty",   width: "w-16"  },
  { id: "sold30",     label: "Sold 30d",    width: "w-14"  },
  { id: "sold90",     label: "Sold 90d",    width: "w-14"  },
  { id: "days_left",  label: "Days Left",   width: "w-16"  },
  { id: "priority",   label: "Priority",    width: "w-16"  },
  { id: "cost_val",   label: "Cost Value",  width: "w-20"  },
];

const LS_KEY = "stock_reorder_columns_v1";

export function loadColumns() {
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (!saved) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(saved);
    // Merge: keep saved order/visibility, add any new defaults
    const savedIds = parsed.map(c => c.id);
    const merged = [
      ...parsed,
      ...DEFAULT_COLUMNS.filter(c => !savedIds.includes(c.id)),
    ];
    return merged;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

export function saveColumns(cols) {
  localStorage.setItem(LS_KEY, JSON.stringify(cols));
}

export default function StockColumnConfig({ columns, onChange }) {
  const [open, setOpen] = useState(false);

  const handleDragEnd = (result) => {
    if (!result.destination) return;
    const next = [...columns];
    const [moved] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, moved);
    onChange(next);
    saveColumns(next);
  };

  const toggleVisible = (id) => {
    const next = columns.map(c => c.id === id ? { ...c, hidden: !c.hidden } : c);
    onChange(next);
    saveColumns(next);
  };

  const resetDefaults = () => {
    onChange(DEFAULT_COLUMNS);
    saveColumns(DEFAULT_COLUMNS);
  };

  return (
    <div className="relative">
      <Button variant="outline" size="sm" onClick={() => setOpen(v => !v)} className="gap-1.5 h-8" title="Configure columns">
        <Settings2 className="h-3.5 w-3.5" /> Columns
      </Button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-10 z-50 w-56 bg-card border border-border rounded-xl shadow-xl p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-foreground">Column Order & Visibility</span>
              <button onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[10px] text-muted-foreground mb-2">Drag to reorder · click eye to hide</p>

            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="stock-cols">
                {(provided) => (
                  <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-1">
                    {columns.map((col, idx) => (
                      <Draggable key={col.id} draggableId={col.id} index={idx}>
                        {(drag, snapshot) => (
                          <div
                            ref={drag.innerRef}
                            {...drag.draggableProps}
                            className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-xs select-none transition-colors
                              ${snapshot.isDragging ? "bg-blue-50 border-blue-300 shadow-md dark:bg-blue-900/20" : "bg-muted/40 border-border hover:bg-muted"}
                              ${col.hidden ? "opacity-50" : ""}`}
                          >
                            <span {...drag.dragHandleProps} className="text-muted-foreground cursor-grab active:cursor-grabbing">
                              <GripVertical className="h-3.5 w-3.5" />
                            </span>
                            <span className="flex-1 font-medium text-foreground">{col.label}</span>
                            <button onClick={() => toggleVisible(col.id)}
                              className={`transition-colors ${col.hidden ? "text-muted-foreground/40" : "text-primary"}`}
                              title={col.hidden ? "Show column" : "Hide column"}>
                              {col.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            </button>
                          </div>
                        )}
                      </Draggable>
                    ))}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>

            <button onClick={resetDefaults} className="mt-2 text-[10px] text-muted-foreground hover:text-primary w-full text-center">
              Reset to defaults
            </button>
          </div>
        </>
      )}
    </div>
  );
}