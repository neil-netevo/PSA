import { useState, useEffect } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, MessageSquare } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

export default function SectionApprovalPanel({ section, approvedItemIds = [], note = "", onApprovalChange }) {
  const items = section.items || [];
  const allItemIds = items.map(i => i.id);
  const allApproved = allItemIds.length > 0 && allItemIds.every(id => approvedItemIds.includes(id));
  const someApproved = approvedItemIds.length > 0;

  const [showItems, setShowItems] = useState(false);
  const [showNote, setShowNote] = useState(!!note);
  const [localNote, setLocalNote] = useState(note);

  useEffect(() => {
    setLocalNote(note);
    if (note) setShowNote(true);
  }, [note]);

  const toggleItem = (itemId) => {
    const next = approvedItemIds.includes(itemId)
      ? approvedItemIds.filter(id => id !== itemId)
      : [...approvedItemIds, itemId];
    onApprovalChange({ itemIds: next, note: localNote });
  };

  const toggleAll = () => {
    const next = allApproved ? [] : allItemIds;
    onApprovalChange({ itemIds: next, note: localNote });
  };

  const handleNoteChange = (val) => {
    setLocalNote(val);
    onApprovalChange({ itemIds: approvedItemIds, note: val });
  };

  return (
    <div className={`mt-3 rounded-xl border p-4 transition-all ${someApproved ? "border-green-300 bg-green-50" : "border-slate-300 bg-slate-50"}`}>
      <div className="flex items-center gap-3">
        <button onClick={toggleAll}
          className={`flex items-center gap-2 flex-1 text-left font-semibold text-sm rounded-lg px-3 py-2.5 transition-colors ${
            allApproved ? "bg-green-500 text-white hover:bg-green-600" : "bg-blue-600 text-white hover:bg-blue-700"
          }`}>
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
          {allApproved ? "✓ All Items Approved" : "Approve All Items in This Section"}
        </button>
      </div>

      {items.length > 1 && (
        <button className="mt-2 text-xs text-slate-600 font-medium underline underline-offset-2 hover:text-slate-900 transition-colors"
          onClick={() => setShowItems(v => !v)}>
          {showItems ? "Hide item selection" : "Or select specific items…"}
          {showItems ? <ChevronUp className="inline w-3 h-3 ml-1" /> : <ChevronDown className="inline w-3 h-3 ml-1" />}
        </button>
      )}

      {showItems && (
        <div className="mt-3 space-y-2 pl-1">
          {items.map(item => (
            <div key={item.id} className="flex items-center gap-2">
              <Checkbox id={`item-${item.id}`} checked={approvedItemIds.includes(item.id)}
                onCheckedChange={() => toggleItem(item.id)} />
              <Label htmlFor={`item-${item.id}`} className="text-sm cursor-pointer leading-snug text-slate-800">
                {item.name}
                {item.quantity > 1 && <span className="text-slate-500 ml-1">×{item.quantity}</span>}
              </Label>
            </div>
          ))}
        </div>
      )}

      <button className="mt-3 flex items-center gap-1.5 text-xs text-slate-600 font-medium hover:text-slate-900 transition-colors"
        onClick={() => setShowNote(v => !v)}>
        <MessageSquare className="w-3.5 h-3.5" />
        {showNote ? "Hide note" : "Add a note or request a change…"}
      </button>

      {showNote && (
        <Textarea className="mt-2 text-sm min-h-[72px] bg-white"
          placeholder="e.g. Can we swap the 16GB RAM for 32GB? Or any other amendments…"
          value={localNote} onChange={e => handleNoteChange(e.target.value)} />
      )}
    </div>
  );
}