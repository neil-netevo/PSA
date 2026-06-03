import { useState } from "react";
import StockReorder from "@/components/stock/StockReorder";
import StockTake from "@/components/stock/StockTake";
import { PackageSearch, ClipboardList, ShoppingCart } from "lucide-react";

const TABS = [
  { id: "reorder", label: "Re-Order Report", icon: ShoppingCart },
  { id: "stocktake", label: "Stock Take", icon: ClipboardList },
];

export default function StockControl() {
  const [tab, setTab] = useState("reorder");

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex-shrink-0 px-6 pt-6 pb-0">
        <div className="flex items-center gap-3 mb-4">
          <PackageSearch className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">Stock Control</h1>
        </div>
        <div className="flex border-b border-border gap-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)}
              className={`flex items-center gap-2 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
                tab === id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}>
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        {tab === "reorder" && <StockReorder />}
        {tab === "stocktake" && <StockTake />}
      </div>
    </div>
  );
}