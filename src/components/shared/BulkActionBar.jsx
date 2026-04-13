import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function BulkActionBar({ count, actions, onClear }) {
  if (count === 0) return null;
  return (
    <div className="flex items-center gap-3 px-4 py-2 bg-blue-600/10 border border-blue-600/30 rounded-lg flex-wrap">
      <span className="text-sm font-medium text-blue-600">{count} selected</span>
      {actions.map(({ label, icon: Icon, onClick, className }) => (
        <Button key={label} size="sm" variant="outline" className={`h-7 text-xs ${className || ""}`} onClick={onClick}>
          {Icon && <Icon className="h-3.5 w-3.5 mr-1" />}{label}
        </Button>
      ))}
      <button className="ml-auto text-xs text-muted-foreground hover:text-foreground flex items-center gap-1" onClick={onClear}>
        <X className="h-3 w-3" /> Clear
      </button>
    </div>
  );
}