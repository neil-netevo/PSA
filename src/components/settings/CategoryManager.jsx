import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, ChevronRight, ChevronDown, FolderOpen, Folder, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";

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
  const [editing, setEditing] = useState({});

  const sorted = (items) => [...items].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
  const topLevel = sorted(categories.filter(c => !c.parent_id));
  const children = (parentId) => sorted(categories.filter(c => c.parent_id === parentId));

  const addCategory = async (parentId = null) => {
    const key = parentId || "root";
    const name = adding[key] || "";
    if (!name.trim()) return;
    const sibs = categories.filter(c => (c.parent_id || null) === (parentId || null));
    const sort_order = sibs.length;
    const created = await base44.entities.ProductCategory.create({ name: name.trim(), parent_id: parentId || undefined, sort_order });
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

  const persistOrder = async (reordered) => {
    for (let i = 0; i < reordered.length; i++) {
      const item = reordered[i];
      if (item.sort_order !== i) {
        base44.entities.ProductCategory.update(item.id, { sort_order: i });
      }
    }
  };

  const onDragEnd = (result) => {
    const { source, destination, draggableId, type } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId && source.index === destination.index) return;

    const parentId = type === "L1" ? null : source.droppableId.replace(/^(L2|L3)-/, "");
    const items = type === "L1" ? topLevel : children(parentId);

    const reordered = Array.from(items);
    const [moved] = reordered.splice(source.index, 1);
    reordered.splice(destination.index, 0, moved);

    const withOrder = reordered.map((item, i) => ({ ...item, sort_order: i }));
    setCategories(prev => {
      const ids = new Set(withOrder.map(x => x.id));
      return [...prev.filter(c => !ids.has(c.id)), ...withOrder];
    });
    persistOrder(withOrder);
  };

  // --- L3 list ---
  const renderL3List = (parentId) => {
    const subs = children(parentId);
    return (
      <Droppable droppableId={`L3-${parentId}`} type={`L3-${parentId}`}>
        {(provided) => (
          <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-0.5">
            {subs.map((cat, idx) => (
              <Draggable key={cat.id} draggableId={cat.id} index={idx}>
                {(provided, snapshot) => (
                  <div
                    ref={provided.innerRef}
                    {...provided.draggableProps}
                    className={`flex items-center justify-between py-1.5 px-3 rounded-lg group ${snapshot.isDragging ? "bg-accent shadow-md" : "hover:bg-muted"}`}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0">
                        <GripVertical className="h-3.5 w-3.5" />
                      </div>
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
                    </div>
                    <button onClick={() => deleteCategory(cat.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity ml-2 flex-shrink-0">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </Draggable>
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    );
  };

  // --- L2 list ---
  const renderL2List = (parentId) => {
    const subs = children(parentId);
    return (
      <Droppable droppableId={`L2-${parentId}`} type={`L2-${parentId}`}>
        {(provided) => (
          <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-1 ml-4">
            {subs.map((cat, idx) => {
              const l3 = children(cat.id);
              const open = expanded[cat.id];
              return (
                <Draggable key={cat.id} draggableId={cat.id} index={idx}>
                  {(provided, snapshot) => (
                    <div ref={provided.innerRef} {...provided.draggableProps} className={snapshot.isDragging ? "shadow-lg opacity-90" : ""}>
                      <div
                        className={`flex items-center justify-between py-1.5 px-3 rounded-lg group cursor-pointer ${snapshot.isDragging ? "bg-accent" : "hover:bg-muted"}`}
                        onClick={() => !editing[cat.id] && toggle(cat.id)}
                      >
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0" onClick={e => e.stopPropagation()}>
                            <GripVertical className="h-3.5 w-3.5" />
                          </div>
                          {editing[cat.id] !== undefined ? (
                            <input autoFocus value={editing[cat.id]} onChange={e => setEditing(p => ({ ...p, [cat.id]: e.target.value }))}
                              onBlur={() => saveEdit(cat.id)} onKeyDown={e => { if (e.key === "Enter") saveEdit(cat.id); if (e.key === "Escape") setEditing(p => { const n={...p}; delete n[cat.id]; return n; }); }}
                              className="flex-1 bg-background border border-blue-500 rounded px-2 py-0.5 text-sm text-foreground outline-none" onClick={e => e.stopPropagation()} />
                          ) : (
                            <span className="text-sm text-foreground flex items-center gap-2">
                              {open ? <ChevronDown className="h-3 w-3 text-muted-foreground" /> : <ChevronRight className="h-3 w-3 text-muted-foreground" />}
                              <Folder className="h-3.5 w-3.5 text-blue-500" />
                              <span className="cursor-text" onDoubleClick={e => { e.stopPropagation(); startEdit(cat); }}>{cat.name}</span>
                              {l3.length > 0 && <span className="text-xs text-muted-foreground">({l3.length})</span>}
                            </span>
                          )}
                        </div>
                        <button onClick={e => { e.stopPropagation(); deleteCategory(cat.id); }} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-red-500 transition-opacity flex-shrink-0">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {open && (
                        <div className="ml-4 mt-1 border-l border-border pl-2">
                          {renderL3List(cat.id)}
                          <AddRow
                            value={adding[cat.id] || ""}
                            onChange={v => setAdding(prev => ({ ...prev, [cat.id]: v }))}
                            onAdd={() => addCategory(cat.id)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </Draggable>
              );
            })}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    );
  };

  const expandAll = () => setExpanded(Object.fromEntries(categories.map(c => [c.id, true])));
  const collapseAll = () => setExpanded({});

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground mb-1">Product Categories</h2>
          <p className="text-sm text-muted-foreground">Organise products with up to 3 levels. Drag <GripVertical className="inline h-3.5 w-3.5" /> to reorder.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={expandAll}>Expand All</Button>
          <Button size="sm" variant="outline" onClick={collapseAll}>Collapse All</Button>
        </div>
      </div>

      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId="L1" type="L1">
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2">
              {topLevel.map((cat, idx) => {
                const subs = children(cat.id);
                const open = expanded[cat.id];
                return (
                  <Draggable key={cat.id} draggableId={cat.id} index={idx}>
                    {(provided, snapshot) => (
                      <div ref={provided.innerRef} {...provided.draggableProps} className={`bg-card border border-border rounded-xl overflow-hidden ${snapshot.isDragging ? "shadow-xl opacity-95" : ""}`}>
                        <div
                          className="flex items-center justify-between py-3 px-4 cursor-pointer hover:bg-muted/50"
                          onClick={() => !editing[cat.id] && toggle(cat.id)}
                        >
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <div {...provided.dragHandleProps} className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground flex-shrink-0" onClick={e => e.stopPropagation()}>
                              <GripVertical className="h-4 w-4" />
                            </div>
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
                          </div>
                          <button onClick={e => { e.stopPropagation(); deleteCategory(cat.id); }} className="text-muted-foreground hover:text-red-500 flex-shrink-0">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        {open && (
                          <div className="px-4 pb-3 border-t border-border">
                            <div className="mt-2">
                              {renderL2List(cat.id)}
                              <AddRow
                                value={adding[cat.id] || ""}
                                onChange={v => setAdding(prev => ({ ...prev, [cat.id]: v }))}
                                onAdd={() => addCategory(cat.id)}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Draggable>
                );
              })}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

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