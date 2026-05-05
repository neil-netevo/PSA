import { useState, useEffect, useRef, useCallback } from "react";
import { recordWindowStore } from "@/lib/recordWindowStore";
import { X, Minus, LayoutPanelLeft, Move, Building2, Package, Monitor, FileText, PoundSterling } from "lucide-react";

// Lazy-load form modals
import ClientFormModal from "@/components/clients/ClientFormModal";
import ProductFormModal from "@/components/products/ProductFormModal";
import AssetFormModal from "@/components/assets/AssetFormModal";
import ContractFormModal from "@/components/contracts/ContractFormModal";
import InvoiceFormModal from "@/components/invoices/InvoiceFormModal";

const ENTITY_META = {
  Client:   { icon: Building2,    color: "text-blue-500",   label: (r) => r?.company_name || r?.first_name || "New Client" },
  Product:  { icon: Package,      color: "text-purple-500", label: (r) => r?.name || "New Product" },
  Asset:    { icon: Monitor,      color: "text-cyan-500",   label: (r) => r?.name || "New Asset" },
  Contract: { icon: FileText,     color: "text-green-500",  label: (r) => r?.title || r?.contract_number || "New Contract" },
  Invoice:  { icon: PoundSterling,color: "text-orange-500", label: (r) => r?.invoice_number ? `Invoice #${r.invoice_number}` : "New Invoice" },
};

// Taskbar button
function TaskbarItem({ win, onRestore, onClose }) {
  const meta = ENTITY_META[win.entityType] || ENTITY_META.Client;
  const Icon = meta.icon;
  const label = meta.label(win.record);

  return (
    <div
      className={`flex items-center gap-1.5 max-w-[200px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors select-none
        ${win.minimised
          ? "bg-card border-border text-foreground hover:bg-muted"
          : "bg-blue-600/15 border-blue-500/40 text-blue-600 hover:bg-blue-600/25"
        }`}
      onClick={onRestore}
    >
      <Icon className={`h-3 w-3 flex-shrink-0 ${meta.color}`} />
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

// Single floating record window
function RecordWindow({ win, appData, onRefresh }) {
  const dragRef = useRef(null);
  const posRef = useRef(null);
  const resizeRef = useRef(null);
  const [pos, setPos] = useState(win.pos);
  const [size, setSize] = useState({ width: null, height: null });
  const cascadeStep = useRef(((win.zIndex - 200) % 8) * 24).current;

  const onMouseDown = useCallback((e) => {
    if (e.target.closest("button, input, select, textarea, a")) return;
    const rect = dragRef.current?.getBoundingClientRect();
    if (!rect) return;
    posRef.current = { startX: e.clientX, startY: e.clientY, origX: rect.left, origY: rect.top };
    const onMove = (ev) => {
      const dx = ev.clientX - posRef.current.startX;
      const dy = ev.clientY - posRef.current.startY;
      const newPos = { x: posRef.current.origX + dx, y: Math.max(0, posRef.current.origY + dy) };
      setPos(newPos);
      recordWindowStore.setPos(win.id, newPos);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, [win.id]);

  const onResizeMouseDown = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = dragRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX, startY = e.clientY;
    const startW = rect.width, startH = rect.height;
    const onMove = (ev) => {
      setSize({ width: Math.max(500, startW + (ev.clientX - startX)), height: Math.max(400, startH + (ev.clientY - startY)) });
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  }, []);

  const sizeStyle = size.width ? { width: size.width, height: size.height, maxWidth: "none" } : {};
  const modalStyle = pos
    ? { position: "fixed", left: pos.x, top: pos.y, transform: "none", zIndex: win.zIndex }
    : { position: "fixed", left: `calc(50% + ${cascadeStep}px)`, top: `calc(10% + ${cascadeStep}px)`, transform: "translateX(-50%)", zIndex: win.zIndex };

  if (win.minimised) return null;

  const meta = ENTITY_META[win.entityType] || ENTITY_META.Client;
  const Icon = meta.icon;

  const handleClose = () => recordWindowStore.close(win.id);
  const handleSave = () => { recordWindowStore.close(win.id); onRefresh(win.entityType); };

  // Render the appropriate embedded form
  const renderForm = () => {
    const commonProps = { onClose: handleClose, onSave: handleSave };

    switch (win.entityType) {
      case "Client":
        return (
          <ClientFormModal
            client={win.record}
            allClients={appData.clients || []}
            {...commonProps}
          />
        );
      case "Product":
        return (
          <ProductFormModal
            product={win.record}
            categories={appData.categories || []}
            onClose={handleClose}
            onSave={handleSave}
          />
        );
      case "Asset":
        return (
          <AssetFormModal
            asset={win.record}
            clients={appData.clients || []}
            products={appData.products || []}
            {...commonProps}
          />
        );
      case "Contract":
        return (
          <ContractFormModal
            contract={win.record}
            clients={appData.clients || []}
            templates={appData.contractTemplates || []}
            {...commonProps}
          />
        );
      case "Invoice":
        return (
          <InvoiceFormModal
            invoice={win.record}
            clients={appData.clients || []}
            {...commonProps}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="fixed inset-0 pointer-events-none" style={{ zIndex: win.zIndex - 1 }}>
      <div
        ref={dragRef}
        style={{ ...modalStyle, ...sizeStyle, pointerEvents: "all" }}
        className="bg-background border border-border rounded-xl w-[96vw] max-w-5xl h-[90vh] flex flex-col overflow-hidden shadow-2xl"
        onMouseDown={() => recordWindowStore.bringToFront(win.id)}
      >
        {/* Window chrome header */}
        <div
          onMouseDown={onMouseDown}
          className="flex items-center justify-between px-4 py-2 border-b border-border bg-card flex-shrink-0 cursor-grab active:cursor-grabbing select-none hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground min-w-0">
            <Icon className={`h-4 w-4 flex-shrink-0 ${meta.color}`} />
            <span className="truncate">{win.entityType}: {meta.label(win.record)}</span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => recordWindowStore.minimize(win.id)}
              title="Minimise"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={handleClose}
              title="Close"
              className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-100 text-muted-foreground hover:text-red-600 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Embedded form — rendered without its own backdrop */}
        <div className="flex-1 overflow-hidden relative">
          {renderForm()}
        </div>

        {/* Resize handle */}
        <div
          ref={resizeRef}
          onMouseDown={onResizeMouseDown}
          className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize z-10"
          style={{ touchAction: "none" }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" className="absolute bottom-1 right-1 text-muted-foreground/50">
            <path d="M10 2 L10 10 L2 10" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
            <path d="M6 6 L10 6 L10 10 L6 10 Z" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
          </svg>
        </div>
      </div>
    </div>
  );
}

const TASKBAR_MAX = 8;

export default function RecordWindowManager({ appData, onRefresh, userId }) {
  const [windows, setWindows] = useState([]);
  const [showAll, setShowAll] = useState(false);
  const modeKey = userId ? `${userId}:recordWindowMode` : "recordWindowMode";
  const [windowMode, setWindowMode] = useState(() => localStorage.getItem(modeKey) || "floating");

  useEffect(() => {
    return recordWindowStore.subscribe(setWindows);
  }, []);

  const toggleMode = () => {
    const next = windowMode === "floating" ? "fixed" : "floating";
    setWindowMode(next);
    localStorage.setItem(modeKey, next);
  };

  const openWindows = windows.filter(w => !w.minimised);
  const visibleItems = showAll ? windows : windows.slice(0, TASKBAR_MAX);
  const hiddenCount = windows.length - TASKBAR_MAX;

  if (windows.length === 0) return null;

  return (
    <>
      {windowMode === "floating" && openWindows.map(win => (
        <RecordWindow key={win.id} win={win} appData={appData} onRefresh={onRefresh} />
      ))}

      {/* Taskbar — sits above ticket taskbar (z-[210]) */}
      <div className="fixed bottom-10 left-0 right-0 z-[210] flex items-center gap-2 px-4 py-2 bg-card/95 backdrop-blur border-t border-border/50 shadow-md flex-wrap">
        <span className="text-xs text-muted-foreground font-medium mr-1 flex-shrink-0">Records:</span>
        {visibleItems.map(win => (
          <TaskbarItem key={win.id} win={win}
            onRestore={() => recordWindowStore.restore(win.id)}
            onClose={() => recordWindowStore.close(win.id)} />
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
        <div className="ml-auto flex-shrink-0">
          <button onClick={toggleMode} title={windowMode === "floating" ? "Switch to fixed" : "Switch to floating"}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors">
            {windowMode === "floating" ? <><LayoutPanelLeft className="h-3 w-3" /> Fixed</> : <><Move className="h-3 w-3" /> Floating</>}
          </button>
        </div>
      </div>
    </>
  );
}