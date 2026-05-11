import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save, GripVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULTS = ["Cash", "BACS", "Cheque", "Square", "Klarna", "PayPal", "SumUp", "On Account"];

export default function PaymentMethodsSettings() {
  const [methods, setMethods] = useState(DEFAULTS);
  const [newMethod, setNewMethod] = useState("");
  const [settingId, setSettingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [draggedItem, setDraggedItem] = useState(null);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "payment_methods" }).then(res => {
      if (res?.length) {
        setSettingId(res[0].id);
        try { setMethods(JSON.parse(res[0].value)); } catch {}
      }
    }).catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify(methods);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { key: "payment_methods", value, category: "payments" });
    } else {
      const r = await base44.entities.AppSetting.create({ key: "payment_methods", value, category: "payments" });
      setSettingId(r.id);
    }
    setSaving(false);
    alert("Payment methods saved!");
  };

  const add = () => {
    if (!newMethod.trim() || methods.includes(newMethod.trim())) return;
    setMethods(m => [...m, newMethod.trim()]);
    setNewMethod("");
  };

  const remove = (m) => setMethods(prev => prev.filter(x => x !== m));

  const handleDragStart = (e, index) => {
    setDraggedItem(index);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedItem === null || draggedItem === targetIndex) return;
    const newMethods = [...methods];
    const [draggedMethod] = newMethods.splice(draggedItem, 1);
    newMethods.splice(targetIndex, 0, draggedMethod);
    setMethods(newMethods);
    setDraggedItem(null);
  };

  const handleDragEnd = () => setDraggedItem(null);

  return (
    <div>
      <h2 className="text-lg font-semibold text-foreground mb-4">Payment Methods</h2>
      <div className="bg-card border border-border rounded-xl p-4 mb-4 space-y-2">
        {methods.map((m, index) => (
          <div
            key={m}
            draggable
            onDragStart={(e) => handleDragStart(e, index)}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, index)}
            onDragEnd={handleDragEnd}
            className={`flex items-center justify-between p-3 bg-muted rounded-lg cursor-move transition-opacity ${draggedItem === index ? "opacity-50" : ""}`}
          >
            <div className="flex items-center gap-2">
              <GripVertical className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              <span className="text-sm text-foreground">{m}</span>
            </div>
            <button onClick={() => remove(m)} className="text-muted-foreground hover:text-red-500">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex gap-2 mb-4">
        <Input value={newMethod} onChange={e => setNewMethod(e.target.value)}
          onKeyDown={e => e.key === "Enter" && add()}
          placeholder="Add payment method..." className="flex-1" />
        <Button onClick={add} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white">
          <Plus className="h-4 w-4 mr-1" /> Add
        </Button>
      </div>
      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
        <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Methods"}
      </Button>
    </div>
  );
}