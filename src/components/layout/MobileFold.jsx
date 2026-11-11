import { useState } from "react";
import { Search, SlidersHorizontal, X, Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useCompactScreen } from "@/hooks/useCompactScreen";

// Phones: a page's toolbars fold behind a "Filters" button so the content gets the screen.
//   const fold = useMobileFold("clients");
//   {fold.compact && <FoldBar fold={fold} icon={...} count={n} search={q} onSearch={setQ} onNew={...} active={k} />}
//   {!fold.folded && <...toolbars...>}
// Whether the toolbars are open is remembered per page on the device.
export function useMobileFold(key) {
  const compact = useCompactScreen();
  const storeKey = `fold:${key}`;
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(storeKey) === "1"; } catch { return false; } });
  const toggle = () => setOpen((o) => { try { localStorage.setItem(storeKey, o ? "0" : "1"); } catch { /* */ } return !o; });
  return { compact, open, folded: compact && !open, toggle };
}

export function FoldBar({ fold, icon: Icon, count, search, onSearch, placeholder = "Search…", onNew, newTitle = "New", active = 0, children }) {
  return (
    <div className="flex items-center gap-1.5">
      {Icon && (
        <span className="text-base font-bold text-foreground flex items-center gap-1 flex-shrink-0">
          <Icon className="h-4 w-4 text-primary" />{count != null && count}
        </span>
      )}
      {onSearch ? (
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={placeholder} className="pl-8 h-8 text-sm" />
        </div>
      ) : <div className="flex-1 min-w-0 flex items-center gap-1.5">{children}</div>}
      {onSearch && children}
      <Button variant={fold.open ? "default" : "outline"} size="sm" className="h-8 px-2.5 gap-1 flex-shrink-0" onClick={fold.toggle}
        title={fold.open ? "Hide filters" : "Filters and options"}>
        {fold.open ? <X className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
        {!fold.open && active > 0 && <span className="text-xs font-semibold">{active}</span>}
      </Button>
      {onNew && <Button size="sm" className="h-8 w-8 p-0 flex-shrink-0" onClick={onNew} title={newTitle}><Plus className="h-4 w-4" /></Button>}
    </div>
  );
}
