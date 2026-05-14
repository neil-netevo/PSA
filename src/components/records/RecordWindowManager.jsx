import { useState, useEffect } from "react";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { X, FileText, Users, Package, Tag, ClipboardList, Ticket } from "lucide-react";
import { useNavigate } from "react-router-dom";

const ENTITY_CONFIG = {
  Invoice: { icon: FileText, color: "bg-green-600", label: "Invoice" },
  Client: { icon: Users, color: "bg-blue-600", label: "Client" },
  Asset: { icon: Package, color: "bg-purple-600", label: "Asset" },
  Product: { icon: Tag, color: "bg-orange-600", label: "Product" },
  Quote: { icon: ClipboardList, color: "bg-indigo-600", label: "Quote" },
  Ticket: { icon: Ticket, color: "bg-cyan-600", label: "Ticket" },
};

const TASKBAR_MAX = 8;

function TaskbarItem({ win, onRestore, onClose }) {
  const config = ENTITY_CONFIG[win.entityName] || { icon: FileText, color: "bg-slate-600", label: win.entityName };
  const Icon = config.icon;
  
  const label = win.record
    ? [
        win.record.invoice_number ? `#${win.record.invoice_number}` : null,
        win.record.quote_number ? `#${win.record.quote_number}` : null,
        win.record.ticket_number ? `#${win.record.ticket_number}` : null,
        win.record.company_name || win.record.name || win.record.title || config.label,
      ].filter(Boolean).join(" — ")
    : `New ${config.label}`;

  return (
    <div
      className={`flex items-center gap-1.5 max-w-[200px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors select-none
        ${win.minimised
          ? "bg-card border-border text-foreground hover:bg-muted"
          : "bg-blue-600/15 border-blue-500/40 text-blue-600 hover:bg-blue-600/25"
        }`}
      onClick={onRestore}
    >
      <Icon className="h-3 w-3 flex-shrink-0" />
      <span className="truncate">{label}</span>
      <button
        onClick={e => { e.stopPropagation(); onClose(); }}
        className="ml-1 text-muted-foreground hover:text-red-500 flex-shrink-0"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

export default function RecordWindowManager() {
  const [windows, setWindows] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    return recordWindowStore.subscribe(setWindows);
  }, []);

  const visibleItems = showAll ? windows : windows.slice(0, TASKBAR_MAX);
  const hiddenCount = windows.length - TASKBAR_MAX;

  const handleRestore = (win) => {
    recordWindowStore.restore(win.id);
    const routes = {
      Invoice: `/invoices`,
      Client: `/clients`,
      Asset: `/assets`,
      Product: `/products`,
      Quote: `/quotes`,
      Ticket: `/tickets`,
    };
    const basePath = routes[win.entityName] || "/";
    // Navigate to the detail page if record exists, otherwise list page
    if (win.record?.id) {
      const detailRoutes = {
        Invoice: `/invoices`,
        Client: `/clients`,
        Asset: `/assets`,
        Product: `/products`,
        Quote: `/quote`,
        Ticket: `/tickets`,
      };
      navigate(`${detailRoutes[win.entityName] || basePath}/${win.record.id}`);
    } else {
      navigate(basePath);
    }
  };

  if (windows.length === 0) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[200] flex items-center gap-2 px-4 py-2 bg-card/95 backdrop-blur border-t border-border shadow-lg flex-wrap">
      <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Open:</span>
      {visibleItems.map(win => (
        <TaskbarItem 
          key={win.id} 
          win={win}
          onRestore={() => handleRestore(win)}
          onClose={() => recordWindowStore.close(win.id)} 
        />
      ))}
      {!showAll && hiddenCount > 0 && (
        <button onClick={() => setShowAll(true)}
          className="px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-shrink-0">
          +{hiddenCount} more
        </button>
      )}
      {showAll && windows.length > TASKBAR_MAX && (
        <button onClick={() => setShowAll(false)}
          className="px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors flex-shrink-0">
          Show less
        </button>
      )}
    </div>
  );
}