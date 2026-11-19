import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, GripVertical } from "lucide-react";

/** Drag handle and roll-up arrow shown at the left of a card's header. */
export function CardControls({ collapsed, onToggle, onGrip }) {
  return (
    <span className="flex items-center -ml-1.5 mr-0.5 text-muted-foreground">
      <span
        role="button"
        title="Drag to move"
        onMouseDown={onGrip}
        onTouchStart={onGrip}
        className="cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-muted hover:text-foreground"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </span>
      <button type="button" title={collapsed ? "Expand" : "Roll up"} onClick={onToggle} className="p-0.5 rounded hover:bg-muted hover:text-foreground">
        {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

/** A plain card with a header (icon + title) that can be rolled up. */
export function DetailCard({ icon: Icon, title, controls, collapsed, children }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 h-full">
      <div className={`flex items-center gap-2 ${collapsed ? "" : "mb-3"}`}>
        {controls}
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      {!collapsed && children}
    </div>
  );
}

/**
 * Cards in a grid that each person can roll up and drag into their own order (saved per user).
 * cards: [{ id, wide?, render: ({ controls, collapsed }) => node }]
 * layout: { order: [ids], collapsed: [ids] }; onLayout(patch) saves it.
 * forceOpen: show every card expanded (e.g. while editing the client).
 */
export default function DetailCardGrid({ cards, layout, onLayout, forceOpen = false, className = "" }) {
  const [dragId, setDragId] = useState(null);   // card picked up by its handle
  const [overId, setOverId] = useState(null);
  const gripRef = useRef(null);

  const ids = cards.map(c => c.id);
  const order = useMemo(() => {
    const saved = (layout?.order || []).filter(id => ids.includes(id));
    return [...saved, ...ids.filter(id => !saved.includes(id))];
  }, [layout?.order, ids.join(",")]);
  const collapsedSet = new Set(layout?.collapsed || []);
  const byId = Object.fromEntries(cards.map(c => [c.id, c]));

  const toggle = (id) => {
    const next = collapsedSet.has(id) ? [...collapsedSet].filter(x => x !== id) : [...collapsedSet, id];
    onLayout({ collapsed: next });
  };
  const move = (from, to) => {
    if (!from || !to || from === to) return;
    const next = order.filter(id => id !== from);
    const at = next.indexOf(to);
    // Dropping on a card further down places it after that card, further up places it before.
    next.splice(order.indexOf(from) < order.indexOf(to) ? at + 1 : at, 0, from);
    onLayout({ order: next });
  };
  const customised = (layout?.order?.length || 0) > 0 || (layout?.collapsed?.length || 0) > 0;

  return (
    <>
      <div className={className}>
        {order.map(id => {
          const card = byId[id];
          const collapsed = !forceOpen && collapsedSet.has(id);
          const controls = (
            <CardControls
              collapsed={collapsed}
              onToggle={() => toggle(id)}
              onGrip={() => { gripRef.current = id; setDragId(id); }}
            />
          );
          return (
            <div
              key={id}
              draggable={dragId === id}
              onDragStart={(e) => { if (gripRef.current !== id) return; e.stopPropagation(); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); }}
              onDragEnd={() => { setDragId(null); setOverId(null); gripRef.current = null; }}
              onMouseUp={() => { if (dragId === id) { setDragId(null); gripRef.current = null; } }}
              onDragOver={(e) => { if (!dragId) return; e.preventDefault(); e.stopPropagation(); if (overId !== id) setOverId(id); }}
              onDragLeave={() => { if (overId === id) setOverId(null); }}
              onDrop={(e) => { if (!dragId) return; e.preventDefault(); e.stopPropagation(); move(dragId, id); setDragId(null); setOverId(null); gripRef.current = null; }}
              className={`${card.wide ? "md:col-span-2" : ""} self-start rounded-xl transition-shadow ${dragId === id ? "opacity-50" : ""} ${overId === id && dragId !== id ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}`}
            >
              {card.render({ controls, collapsed })}
            </div>
          );
        })}
      </div>
      {customised && (
        <div className="flex justify-end mt-2">
          <button type="button" onClick={() => onLayout({ order: [], collapsed: [] })} className="text-xs text-muted-foreground hover:text-foreground hover:underline">Reset card layout</button>
        </div>
      )}
    </>
  );
}
