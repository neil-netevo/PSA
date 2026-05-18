import { useState } from "react";
import { Draggable } from "@hello-pangea/dnd";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";

export default function DraggableCollapsibleSection({ 
  sectionId, 
  index, 
  icon: Icon, 
  title, 
  color = "text-foreground", 
  defaultOpen = true, 
  badge, 
  badgeGreen = false, 
  children 
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Draggable draggableId={sectionId} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          className={`border-b border-border bg-background ${snapshot.isDragging ? "shadow-lg opacity-90" : ""}`}
        >
          <div className="flex items-center">
            <div
              {...provided.dragHandleProps}
              className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </div>
            <button
              onClick={() => setOpen(v => !v)}
              className="flex-1 flex items-center gap-2 px-5 py-2 hover:bg-muted/40 transition-colors text-left"
            >
              <Icon className={`h-4 w-4 flex-shrink-0 ${color}`} />
              <h3 className="text-sm font-semibold text-foreground flex-1">{title}</h3>
              {badge && (
                <span className={`text-xs px-2 py-0.5 rounded-full mr-1 ${badgeGreen ? "text-green-600 bg-green-50 dark:bg-green-950/20 font-medium" : "text-muted-foreground bg-muted"}`}>{badge}</span>
              )}
              {open
                ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
            </button>
          </div>
          {open && <div className="px-5 pb-3 pt-3 pl-12">{children}</div>}
        </div>
      )}
    </Draggable>
  );
}