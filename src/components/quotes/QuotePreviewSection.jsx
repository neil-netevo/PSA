import { useState, useEffect } from "react";
import { useVat } from "@/lib/vat";
import RichTextEditor from "@/components/quotes/RichTextEditor";
import { ChevronDown, ChevronUp, Info, CheckCircle2, Pencil, Plus, Columns, LayoutGrid, Square, List, Trash2, Image, ImageOff } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import ItemCard from "@/components/quotes/ItemCard";
import ItemEditModal from "@/components/quotes/ItemEditModal";
import SectionApprovalPanel from "@/components/quotes/SectionApprovalPanel";
import ProductPickerForQuote from "@/components/quotes/ProductPickerForQuote";

const categoryIcon = { hardware: "🖥️", software: "💿", networking: "🌐", services: "🔧", licensing: "📋" };

const stripHtml = (html) => {
  if (!html) return "";
  return String(html).replace(/<[^>]*>/g, "");
};

// Basic HTML sanitizer: strips script/svg/iframe tags and event-handler attributes
// to prevent stored XSS in the public quote view.
const sanitizeHtml = (html) => {
  if (!html) return "";
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?<\/embed>/gi, '')
    .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
    .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, '');
};

const r2 = (n) => parseFloat((Number(n) || 0).toFixed(2));

// vatRate is 0 when the company isn't VAT registered: the "inc. VAT" figures then equal
// the plain prices and the quote shows no VAT.
export function recalcTotals(sections, vatRate = 0) {
  const k = 1 + vatRate / 100;
  const updated = sections.map(s => {
    const items = (s.items || []).map(i => ({
      ...i,
      unit_price_inc_vat: r2(Number(i.unit_price || 0) * k),
      total_price_inc_vat: r2(Number(i.total_price || 0) * k),
    }));
    return {
      ...s,
      items,
      section_total: r2(items.reduce((sum, i) => sum + (Number(i.total_price) || 0), 0)),
      section_total_inc_vat: r2(items.reduce((sum, i) => sum + (Number(i.total_price_inc_vat) || 0), 0)),
      layout: s.layout,
      compact_mode: s.compact_mode
    };
  });
  const subtotal = updated.reduce((sum, s) => sum + (Number(s.section_total) || 0), 0);
  const vat_amount = r2(subtotal * (vatRate / 100));
  const total = r2(subtotal + vat_amount);
  return { sections: updated, subtotal: r2(subtotal), vat_rate: vatRate, vat_amount, total };
}

export default function QuotePreviewSection({ quote, editing, onUpdate, isStaff = false, approvedSections = [], approvedItems = {}, sectionNotes = {}, onSectionApprovalChange, pickerRequest = null }) {
  const [expanded, setExpanded] = useState({});
  const [editingItem, setEditingItem] = useState(null);
  // { sectionId, tab }. sectionId "__new__" adds a new section with whatever is picked first.
  const [addingToSection, setAddingToSection] = useState(null);
  useEffect(() => { if (pickerRequest) setAddingToSection({ sectionId: "__new__", tab: pickerRequest.tab || "db", title: pickerRequest.title }); }, [pickerRequest]);

  const q = quote;
  const sections = q.sections || [];
  const vat = useVat(q);
  const rate = vat.on ? (q.vat_rate ?? vat.rate) : 0;
  // Gross figure for display: the stored inc-VAT value when VAT applies, else the plain price.
  const inc = (ex, storedInc) => (vat.on ? Number(storedInc || (Number(ex) || 0) * (1 + rate / 100)) : Number(ex) || 0);

  const toggle = (id) => setExpanded(p => ({ ...p, [id]: !p[id] }));

  const updateSectionField = (sectionId, field, value) => {
    const newSections = sections.map(s => s.id === sectionId ? { ...s, [field]: value } : s);
    onUpdate && onUpdate({ sections: newSections });
  };

  const setSectionLayout = (sectionId, layout) => {
    const newSections = sections.map(s => s.id === sectionId ? { ...s, layout } : s);
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  const toggleCompactMode = (sectionId) => {
    const newSections = sections.map(s => s.id === sectionId ? { ...s, compact_mode: !s.compact_mode } : s);
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  const toggleShowImages = (sectionId) => {
    const newSections = sections.map(s => s.id === sectionId ? { ...s, show_images: s.show_images === false ? true : false } : s);
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  const handleItemSave = (sectionId, updatedItem) => {
    const newSections = sections.map(s =>
      s.id !== sectionId ? s : { ...s, items: s.items.map(i => i.id === updatedItem.id ? updatedItem : i) }
    );
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
    setEditingItem(null);
  };

  const handleAddItemToSection = (sectionId, newItems) => {
    const list = Array.isArray(newItems) ? newItems : [newItems];
    let newSections;
    if (sectionId === "__new__") {
      const id = `section_${Date.now()}`;
      newSections = [...sections, { id, title: addingToSection?.title || "New Section", description: "", category: "hardware", layout: "lines", items: list }];
      // Further adds from the same picker go into the section just made.
      setAddingToSection(a => ({ ...a, sectionId: id }));
    } else {
      newSections = sections.map(s => s.id !== sectionId ? s : { ...s, items: [...(s.items || []), ...list] });
    }
    onUpdate && onUpdate(recalcTotals(newSections, rate));
  };

  const handleRemoveItem = (sectionId, itemId) => {
    const newSections = sections.map(s =>
      s.id !== sectionId ? s : { ...s, items: (s.items || []).filter(i => i.id !== itemId) }
    );
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  const handleRemoveSection = (sectionId) => {
    if (!window.confirm("Remove this section and all its items?")) return;
    const newSections = sections.filter(s => s.id !== sectionId);
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  const handleAddSection = () => {
    const newSection = {
      id: `section_${Date.now()}`,
      title: "New Section",
      description: "",
      category: "services",
      items: [],
      section_total: 0,
      section_total_inc_vat: 0,
    };
    const newSections = [...sections, newSection];
    const recalc = recalcTotals(newSections, rate);
    onUpdate && onUpdate(recalc);
  };

  // Local buffer so section title/description inputs don't lose cursor on every keystroke
  const [sectionDrafts, setSectionDrafts] = useState({});

  useEffect(() => {
    // Sync drafts when sections change externally (e.g. initial load)
    setSectionDrafts(prev => {
      const next = {};
      sections.forEach(s => {
        next[s.id] = {
          title: prev[s.id]?.title ?? s.title ?? "",
          description: prev[s.id]?.description ?? s.description ?? "",
        };
      });
      return next;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections.length]);

  const getDraft = (sectionId, field, fallback) =>
    sectionDrafts[sectionId]?.[field] ?? fallback ?? "";

  const setDraft = (sectionId, field, value) =>
    setSectionDrafts(prev => ({ ...prev, [sectionId]: { ...prev[sectionId], [field]: value } }));

  const flushDraft = (sectionId, field) => {
    const value = getDraft(sectionId, field, "");
    updateSectionField(sectionId, field, value);
  };

  const getColClass = (layout) => {
    if (layout === 1) return "grid-cols-1";
    if (layout === 3) return "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";
    return "grid-cols-1 md:grid-cols-2";
  };

  const editingItemData = editingItem
    ? sections.find(s => s.id === editingItem.sectionId)?.items?.find(i => i.id === editingItem.itemId)
    : null;

  let approvedIncVat = 0;
  let totalItemCount = 0;
  let approvedItemCount = 0;
  sections.forEach(section => {
    const ids = approvedItems[section.id] || [];
    (section.items || []).forEach(item => {
      totalItemCount++;
      if (ids.includes(item.id)) { approvedItemCount++; approvedIncVat += inc(item.total_price, item.total_price_inc_vat); }
    });
  });

  return (
    <div className="keep-light space-y-6 bg-white text-slate-900" style={{ colorScheme: 'light' }}>

      {/* Intro */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-1 h-6 bg-primary rounded-full" />
          <h3 className="font-bold text-base">Overview</h3>
        </div>
        {editing ? (
          <RichTextEditor value={q.intro_text || ""} onChange={v => onUpdate && onUpdate({ intro_text: v })} />
        ) : (
          <div className="text-slate-600 leading-relaxed text-sm prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeHtml(q.intro_text || "") }} />
        )}
      </div>

      {/* Sections */}
      {sections.map(section => {
        const isOpen = expanded[section.id] !== false;
        const sectionApprovedItems = approvedItems[section.id] || [];
        const isApproved = approvedSections.includes(section.id);

        return (
          <div key={section.id} className={`bg-white border rounded-2xl overflow-hidden shadow-sm transition-all ${isApproved ? "border-green-400 ring-1 ring-green-400/30" : "border-slate-200"}`}>
            <div className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-slate-50 transition-colors" onClick={() => toggle(section.id)}>
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <span className="text-2xl">{categoryIcon[section.category] || "📦"}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {editing ? (
                      <Input
                        value={getDraft(section.id, "title", section.title)}
                        onClick={e => e.stopPropagation()}
                        onChange={e => setDraft(section.id, "title", e.target.value)}
                        onBlur={() => flushDraft(section.id, "title")}
                        className="h-7 text-sm font-bold w-48"
                      />
                    ) : (
                      <h3 className="font-bold text-base">{section.title}</h3>
                    )}
                    {section.is_optional && <span className="text-xs text-amber-600 border border-amber-300 bg-amber-50 rounded-full px-2 py-0.5">Optional</span>}
                    {sectionApprovedItems.length > 0 && (
                      <span className={`text-xs rounded-full px-2 py-0.5 flex items-center gap-1 ${sectionApprovedItems.length === (section.items || []).length ? "bg-green-500 text-white" : "bg-amber-400 text-white"}`}>
                        <CheckCircle2 className="w-3 h-3" />
                        {sectionApprovedItems.length === (section.items || []).length ? "Approved" : `${sectionApprovedItems.length}/${(section.items || []).length}`}
                      </span>
                    )}
                  </div>
                  {!editing && <p className="text-xs text-slate-500 mt-0.5 truncate">{section.description}</p>}
                </div>
              </div>
              <div className="flex items-center gap-3 ml-4 flex-shrink-0">
                <div className="text-right hidden sm:block">
                  {vat.on && <p className="text-xs text-slate-500">inc. VAT</p>}
                  <p className="font-bold text-primary">£{inc(section.section_total, section.section_total_inc_vat).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</p>
                </div>
                {editing && (
                  <button onClick={e => { e.stopPropagation(); handleRemoveSection(section.id); }}
                    className="p-1.5 rounded-lg text-destructive hover:bg-destructive/10 transition-colors" title="Remove section">
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                {isOpen ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />}
              </div>
            </div>

            {isOpen && (
              <div className="px-6 pb-6">
                {editing ? (
                  <Textarea
                    value={getDraft(section.id, "description", section.description)}
                    onClick={e => e.stopPropagation()}
                    onChange={e => setDraft(section.id, "description", e.target.value)}
                    onBlur={() => flushDraft(section.id, "description")}
                    className="mb-4 text-sm min-h-[60px]"
                    placeholder="Section description..."
                  />
                ) : section.description ? (
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-4 flex gap-2">
                    <Info className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-blue-700">{stripHtml(section.description)}</p>
                  </div>
                ) : null}

                {editing && (
                   <div className="mb-3 flex items-center gap-2 flex-wrap">
                     {isStaff && <Button size="sm" variant="outline" className="gap-2 text-xs"
                       onClick={() => setAddingToSection({ sectionId: section.id, tab: "db" })}>
                       <Plus className="w-3.5 h-3.5" /> Add items
                     </Button>}
                     <Button size="sm" variant={section.compact_mode ? "default" : "outline"} className="text-xs"
                        onClick={() => toggleCompactMode(section.id)}>
                        {section.compact_mode ? "Compact: ON" : "Compact: OFF"}
                      </Button>
                      <Button size="sm" variant={section.show_images === false ? "outline" : "default"} className="text-xs gap-1"
                        onClick={() => toggleShowImages(section.id)}>
                        {section.show_images === false ? <><ImageOff className="w-3 h-3" /> Images: OFF</> : <><Image className="w-3 h-3" /> Images: ON</>}
                      </Button>
                     <div className="flex items-center gap-1 ml-auto">
                      <span className="text-xs text-slate-500 mr-1">Layout:</span>
                      {[
                        { n: 1, icon: Square, label: "1 col" },
                        { n: 2, icon: LayoutGrid, label: "2 col" },
                        { n: 3, icon: Columns, label: "3 col" },
                        { n: "lines", icon: List, label: "Lines" },
                      ].map(({ n, icon: Icon, label }) => {
                        const isSelected = String(section.layout ?? 2) === String(n);
                        return (
                          <button key={n} onClick={() => setSectionLayout(section.id, n)} title={label}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs border transition-colors ${isSelected ? "bg-primary text-white border-primary" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"}`}>
                            <Icon className="w-3 h-3" /> {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {(section.layout ?? 2) === "lines" ? (
                  <div className="border border-border rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-100 text-xs text-slate-500">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-semibold">Item</th>
                          <th className="text-right px-4 py-2.5 font-semibold w-16">Qty</th>
                          <th className="text-right px-4 py-2.5 font-semibold w-28">{vat.on ? "Unit (ex.VAT)" : "Unit"}</th>
                          <th className="text-right px-4 py-2.5 font-semibold w-28">{vat.on ? "Total (inc.VAT)" : "Total"}</th>
                          {editing && <th className="w-20 px-2 py-2.5" />}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(section.items || []).map(item => {
                          const qty = Number(item.quantity || 1);
                          const unitEx = Number(item.unit_price || 0);
                          const totalInc = inc(item.total_price || unitEx * qty, item.total_price_inc_vat);
                          return (
                            <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-800 leading-snug">{stripHtml(item.name)}</p>
                                  {item.description && <p className="text-xs text-slate-500 mt-0.5 break-words whitespace-normal">{stripHtml(item.description)}</p>}
                              </td>
                              <td className="px-4 py-3 text-right text-slate-500">{qty}</td>
                              <td className="px-4 py-3 text-right font-medium">£{unitEx.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</td>
                              <td className="px-4 py-3 text-right font-bold text-primary">£{totalInc.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</td>
                              {editing && (
                                <td className="px-2 py-3 text-right">
                                  <div className="flex items-center gap-1 justify-end">
                                    <button onClick={() => setEditingItem({ sectionId: section.id, itemId: item.id })}
                                      className="bg-primary text-white rounded-lg px-2 py-1 text-xs flex items-center gap-1 shadow-sm">
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button onClick={() => handleRemoveItem(section.id, item.id)}
                                      className="bg-destructive text-white rounded-lg px-2 py-1 text-xs shadow-sm">
                                      ✕
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                   <div className={`grid ${getColClass(section.layout ?? 2)} gap-4`}>
                     {(section.items || []).map(item => (
                       <div key={item.id} className="relative group">
                         <ItemCard item={item} vat={vat} rate={rate} isStaff={isStaff} compact={section.compact_mode} showImage={section.show_images !== false} />
                        {editing && (
                          <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button onClick={() => setEditingItem({ sectionId: section.id, itemId: item.id })}
                              className="bg-primary text-white rounded-lg px-2 py-1 text-xs flex items-center gap-1 shadow-md">
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button onClick={() => handleRemoveItem(section.id, item.id)}
                              className="bg-destructive text-white rounded-lg px-2 py-1 text-xs shadow-md">
                              ✕
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4 pt-4 border-t border-slate-200 space-y-1">
                  {vat.on && <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">Section Total (ex. VAT)</span>
                    <span className="font-semibold text-slate-800">£{Number(section.section_total || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
                  </div>}
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">{vat.on ? "Section Total (inc. VAT)" : "Section Total"}</span>
                    <span className="font-bold text-lg text-primary">£{inc(section.section_total, section.section_total_inc_vat).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                {!isStaff && onSectionApprovalChange && (
                  <SectionApprovalPanel section={section} approvedItemIds={sectionApprovedItems}
                    note={sectionNotes[section.id] || ""}
                    onApprovalChange={(change) => onSectionApprovalChange(section.id, change)} />
                )}
              </div>
            )}
          </div>
        );
      })}

      {/* Add Section */}
      {editing && (
        <button onClick={handleAddSection}
          className="w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-border rounded-2xl text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors">
          <Plus className="w-4 h-4" /> Add Section
        </button>
      )}

      {/* Pricing Summary */}
      <div className="bg-slate-100 rounded-2xl p-6 text-slate-900 shadow-lg border border-slate-200">
        <h3 className="font-bold text-base mb-4 text-slate-900">Pricing Summary</h3>
        <div className="space-y-2.5">
          {vat.on && <div className="flex justify-between text-sm">
            <span className="text-slate-600">Subtotal (ex. VAT)</span>
            <span className="font-medium">£{Number(q.subtotal || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
          </div>}
          {vat.on && <div className="flex justify-between text-sm">
            <span className="text-slate-600">VAT ({rate}%)</span>
            <span className="font-medium">£{Number(q.vat_amount || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
          </div>}
          <div className={`${vat.on ? "border-t border-slate-300 pt-2.5 " : ""}flex justify-between items-center`}>
            <p className="font-bold text-lg text-slate-900">{vat.on ? "Total (inc. VAT)" : "Total"}</p>
            <span className="font-bold text-2xl text-blue-600">£{Number(q.total || 0).toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
          </div>
          {!isStaff && approvedItemCount > 0 && (
           <div className="border-t border-green-300 pt-2.5 flex justify-between items-center bg-green-50 -mx-2 px-2 py-2 rounded-xl mt-1">
             <div>
               <p className="font-bold text-base text-green-700">Your Approved Total{vat.on ? " (inc. VAT)" : ""}</p>
               <p className="text-xs text-green-600">{approvedItemCount} of {totalItemCount} items selected</p>
             </div>
             <span className="font-bold text-2xl text-green-700">£{approvedIncVat.toLocaleString("en-GB", { minimumFractionDigits: 2 })}</span>
           </div>
          )}
        </div>
        {q.valid_until && (
          <p className="text-xs text-slate-600 mt-4">
            Valid until {new Date(q.valid_until).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        )}
        {(editing || q.notes) && (
          <div className="mt-4 pt-4 border-t border-slate-300">
            <p className="text-xs text-slate-600 font-medium uppercase tracking-wider mb-1.5">Notes</p>
            {editing ? (
              <Textarea value={q.notes || ""} onChange={e => onUpdate && onUpdate({ notes: e.target.value })}
                className="bg-white border-slate-300 text-slate-900 placeholder:text-slate-500 text-sm min-h-[80px]"
                placeholder="Add notes, warranty info, support terms..." />
            ) : (
              <p className="text-sm text-slate-700 leading-relaxed">{stripHtml(q.notes)}</p>
            )}
          </div>
        )}
      </div>

      {editingItem && editingItemData && (
        <ItemEditModal item={editingItemData} vat={vat} rate={rate}
          onSave={(updated) => handleItemSave(editingItem.sectionId, updated)}
          onClose={() => setEditingItem(null)} />
      )}

      {addingToSection && (
        <ProductPickerForQuote vat={vat} rate={rate} clientId={quote?.client_id} initialTab={addingToSection.tab}
          onAdd={(items) => handleAddItemToSection(addingToSection.sectionId, items)}
          onClose={() => setAddingToSection(null)} />
      )}
    </div>
  );
}