import { useState, useEffect } from "react";
import { GripVertical, ChevronRight, ChevronDown } from "lucide-react";

/**
 * DraggableCollapsibleSection - A collapsible section with drag handle for reordering.
 * Section order and open/closed state are stored in user preferences.
 * 
 * @param {string} sectionId - Unique identifier for this section (e.g., "ticket_parts", "invoice_payments")
 * @param {string} preferenceKey - Key in user preferences to store section order (e.g., "ticket_detail_sections")
 * @param {string} userId - Current user's email for preferences
 * @param {function} onDragStart - Callback when drag starts
 * @param {function} onDragOver - Callback when dragging over
 * @param {function} onDrop - Callback when dropped
 * @param {boolean} isDragging - Whether this section is being dragged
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
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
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

  useEffect(() => {
    localStorage.setItem(`${preferenceKey}_${sectionId}_open`, JSON.stringify(open));
  }, [open, preferenceKey, sectionId]);

  // Listen for external "open this section" requests (e.g. from TicketSectionNav)
  useEffect(() => {
    const handler = (e) => {
      if (e.detail?.sectionId === sectionId) setOpen(true);
    };
    window.addEventListener("openSection", handler);
    return () => window.removeEventListener("openSection", handler);
  }, [sectionId]);

  return (
    <div 
      id={`section-${sectionId}`}
      className={`border-b border-border bg-background ${isDragging ? 'opacity-50 bg-muted/50' : ''}`}
      onDragOver={(e) => onDragOver && onDragOver(e, sectionId)}
      onDrop={(e) => onDrop && onDrop(e, sectionId)}
    >
      <div className="flex items-center">
        <div 
          className="w-8 h-8 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-grab active:cursor-grabbing"
          title="Drag to reorder"
          draggable
          onDragStart={(e) => onDragStart && onDragStart(e, sectionId)}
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