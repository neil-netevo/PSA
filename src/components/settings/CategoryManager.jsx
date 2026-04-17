import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, ChevronRight, ChevronDown, FolderOpen, Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// AddRow must be outside the component to avoid remounting on every render (which causes input focus loss)
function AddRow({ value, onChange, onAdd }) {
  return (
    <div className="flex gap-2 mt-2">
      <Input
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="New category name..."
        className="text-sm h-8"
        onKeyDown={e => e.key === "Enter" && onAdd()}
      />
      <Button size="sm" onClick={onAdd} disabled={!value?.trim()} className="bg-blue-600 hover:bg-blue-700 h-8 px-3 flex-shrink-0">
        <Plus className="h-3 w-3 mr-1" /> Add
      </Button>
    </div>
  );
}

export default function CategoryManager({ categories, setCategories }) {
  const [adding, setAdding] = useState({});
  const [expanded, setExpanded] = useState({});
  const [editing, setEditing] = useState({}); // { id: name }

  const topLevel = categories.filter(c => !c.parent_id);
  const children = (parentId) => categories.filter(c => c.parent_id === parentId);

  const addCategory = async (parentId = null) => {
    const key = parentId || "root";
    const name = adding[key] || "";
    if (!name.trim()) return;
    const created = await base44.entities.ProductCategory.create({ name: name.trim(), parent_id: parentId || undefined });
    setCategories(prev => [...prev, created]);
    setAdding(prev => ({ ...prev, [key]: "" }));
    if (parentId) setExpanded(prev => ({ ...prev, [parentId]: true }));
  };

  const startEdit = (cat) => setEditing(prev => ({ ...prev, [cat.id]: cat.name }));

  const saveEdit = async (id) => {
    const name = editing[id]?.trim();
    if (!name) return;
    await base44.entities.ProductCategory.update(id, { name });
    setCategories(prev => prev.map(c => c.id === id ? { ...c, name } : c));
    setEditing(prev => { const n = { ...prev }; delete n[id]; return n; });
  };

  const deleteCategory = async (id) => {
    const hasChildren = categories.some(c => c.parent_id === id);
    if (hasChildren) { alert("Remove sub-categories first."); return; }
    await base44.entities.ProductCategory.delete(id);
    setCategories(prev => prev.filter(c => c.id !== id));
  };

  const toggle = (id) => setExpanded(prev => ({ ...prev, [id]: !prev[id] }));

  const renderL3 = (cat) => (
    <div key={cat.id} className="flex items-center justify-between py-1.5 px-3 rounded-lg hover:bg-muted group">
      {editing[cat.id] !== undefined ? (
        <input autoFocus value={editing[cat.id]} onChange={e => setEditing(p => ({ ...p, [cat.id]: e.target.value }))}
          onBlur={() => saveEdit(cat.id)} onKeyDown={e => { if (e.key === "Enter") saveEdit(cat.id); if (e.key === "Escape") setEditing(p => { const n={...p}; delete n[cat.id]; return n; }); }}
          className="flex-1 bg-background border border-blue-500 rounded px-2 py-0.5 text-sm text-foreground outline-none" />
      ) : (
        <span className="text-sm text-muted-foreground flex items-center gap-2 flex-1 cursor-pointer" onDoubleClick={() => startEdit(cat)}>
          <span className="w-1.5 h-1.5 rounded-full bg-border flex-shrink-0" />
          {cat.name}
        </span>
      )}
      <button onClick={() => deleteCategory(cat.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity ml-2">
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const renderL2 = (cat) => {
    const subs = children(cat.id);
    const open = expanded[cat.id];
    return (
      <div key={cat.id} className="ml-4 mb-1">
        <div className="flex items-center justify-between py-1.5 px-3 rounded-lg hover:bg-muted group cursor-pointer" onClick={() => !editing[cat.id] && toggle(cat.id)}>
          {editing[cat.id] !== undefined ? (
            <input autoFocus value={editing[cat.id]} onChange={e => setEditing(p => ({ ...p, [cat.id]: e.target.value }))}
              onBlur={() => saveEdit(cat.id)} onKeyDown={e => { if (e.key === "Enter") saveEdit(cat.id); if (e.key === "Escape") setEditing(p => { const n={...p}; delete n[cat.id]; return n; }); }}
              className="flex-1 bg-background border border-blue-500 rounded px-2 py-0.5 text-sm text-foreground outline-none" onClick={e => e.stopPropagation()} />
          ) : (
            <span className="text-sm text-foreground flex items-center gap-2">
              {open ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 text-muted-foreground" />}
              <Folder className="h-3.5 w-3.5 text-blue-500" />
              <span className="cursor-text" onDoubleClick={e => { e.stopPropagation(); startEdit(cat); }}>{cat.name}</span>
              {subs.length > 0 && <span className="text-xs text-muted-foreground">({subs.length})</span>}
            </span>
          )}
          <button onClick={e => { e.stopPropagation(); deleteCategory(cat.id); }} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
        {open && (
          <div className="ml-4 mt-1 border-l border-border pl-2">
            {subs.map(renderL3)}
            <AddRow
              value={adding[cat.id] || ""}
              onChange={v => setAdding(prev => ({ ...prev, [cat.id]: v }))}
              onAdd={() => addCategory(cat.id)}
            />
          </div>
        )}
      </div>
    );
  };

  const renderL1 = (cat) => {
    const subs = children(cat.id);
    const open = expanded[cat.id];
    return (
      <div key={cat.id} className="bg-card border border-border rounded-xl mb-2 overflow-hidden">
        <div className="flex items-center justify-between py-3 px-4 cursor-pointer hover:bg-muted/50" onClick={() => !editing[cat.id] && toggle(cat.id)}>
          {editing[cat.id] !== undefined ? (
            <input autoFocus value={editing[cat.id]} onChange={e => setEditing(p => ({ ...p, [cat.id]: e.target.value }))}
              onBlur={() => saveEdit(cat.id)} onKeyDown={e => { if (e.key === "Enter") saveEdit(cat.id); if (e.key === "Escape") setEditing(p => { const n={...p}; delete n[cat.id]; return n; }); }}
              className="flex-1 bg-background border border-blue-500 rounded px-2 py-1 text-sm font-medium text-foreground outline-none" onClick={e => e.stopPropagation()} />
          ) : (
            <span className="font-medium text-foreground flex items-center gap-2">
              {open ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              <FolderOpen className="h-4 w-4 text-yellow-500" />
              <span onDoubleClick={e => { e.stopPropagation(); startEdit(cat); }}>{cat.name}</span>
              {subs.length > 0 && <span className="text-xs text-muted-foreground font-normal">({subs.length} sub)</span>}
            </span>
          )}
          <button onClick={e => { e.stopPropagation(); deleteCategory(cat.id); }} className="text-muted-foreground hover:text-red-500">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        {open && (
          <div className="px-4 pb-3 border-t border-border">
            <div className="mt-2">
              {subs.map(renderL2)}
              <AddRow
                value={adding[cat.id] || ""}
                onChange={v => setAdding(prev => ({ ...prev, [cat.id]: v }))}
                onAdd={() => addCategory(cat.id)}
              />
            </div>
          </div>
        )}
      </div>
    );
  };

  const expandAll = () => {
    const allIds = categories.map(c => c.id);
    setExpanded(Object.fromEntries(allIds.map(id => [id, true])));
  };

  const collapseAll = () => {
    setExpanded({});
  };

  return (
     <div className="space-y-4 max-w-2xl">
       <div className="flex items-start justify-between gap-4">
         <div>
           <h2 className="text-lg font-semibold text-foreground mb-1">Product Categories</h2>
           <p className="text-sm text-muted-foreground">Organise products with up to 3 levels: Category → Sub-category → Sub-sub-category.</p>
         </div>
         <div className="flex gap-2">
           <Button size="sm" variant="outline" onClick={expandAll}>Expand All</Button>
           <Button size="sm" variant="outline" onClick={collapseAll}>Collapse All</Button>
         </div>
       </div>

       <div>{topLevel.map(renderL1)}</div>

      <div className="bg-card border border-border rounded-xl p-4">
        <p className="text-xs text-muted-foreground mb-2 font-semibold uppercase tracking-wider">Add Top-Level Category</p>
        <AddRow
          value={adding["root"] || ""}
          onChange={v => setAdding(prev => ({ ...prev, root: v }))}
          onAdd={() => addCategory(null)}
        />
      </div>
    </div>
  );
}