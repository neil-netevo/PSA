import { useState, useEffect } from "react";
import { GripVertical, ChevronRight, ChevronDown } from "lucide-react";
import { useDraggable } from "@/hooks/useDraggable";

/**
 * DraggableCollapsibleSection - A collapsible section with drag handle for visual reordering.
 * Section order is stored in user preferences.
 * 
 * @param {string} sectionId - Unique identifier for this section (e.g., "ticket_parts", "invoice_payments")
 * @param {string} preferenceKey - Key in user preferences to store section order (e.g., "ticket_detail_sections")
 * @param {string} userId - Current user's email for preferences
 * @param {function} onReorder - Callback when section order changes (optional, for future drag-and-drop)
 * @param {string} icon - Icon component
 * @param {string} title - Section title
 * @param {string} color - Icon color class
 * @param {boolean} defaultOpen - Whether section is open by default
 * @param {string|number} badge - Badge text
 * @param {boolean} badgeGreen - Whether badge is green
 * @param {ReactNode} children - Section content
 */
export default function DraggableCollapsibleSection({ 
  sectionId, 
  preferenceKey, 
  userId,
  onReorder,
  icon: IconComponent, 
  title, 
  color = "text-foreground", 
  defaultOpen = true, 
  badge, 
  badgeGreen = false, 
  children 
}) {
  const [open, setOpen] = useState(() => {
    const saved = localStorage.getItem(`${preferenceKey}_${sectionId}_open`);
    return saved !== null ? JSON.parse(saved) : defaultOpen;
  });
  const { dragHandleProps } = useDraggable();

  useEffect(() => {
    localStorage.setItem(`${preferenceKey}_${sectionId}_open`, JSON.stringify(open));
  }, [open, preferenceKey, sectionId]);

  return (
    <div className="border-b border-border bg-background">
      <div className="flex items-center">
        <div 
          className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing"
          {...dragHandleProps}
          title="Drag to reorder (coming soon)"
        >
          <GripVertical className="h-4 w-4" />
        </div>
        <button
          onClick={() => setOpen(v => !v)}
          className="flex-1 flex items-center gap-2 px-5 py-2 hover:bg-muted/40 transition-colors text-left"
        >
          <IconComponent className={`h-4 w-4 flex-shrink-0 ${color}`} />
          <h3 className="text-sm font-semibold text-foreground flex-1">{title}</h3>
          {badge && (
            <span className={`text-xs px-2 py-0.5 rounded-full mr-1 ${badgeGreen ? "text-green-600 bg-green-50 dark:bg-green-950/20 font-medium" : "text-muted-foreground bg-muted"}`}>{badge}</span>
          )}
          {open
            ? <ChevronDown className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />}
        </button>
      </div>
      {open && <div className="px-5 pb-1.5 pt-1.5 pl-12">{children}</div>}
    </div>
  );
}