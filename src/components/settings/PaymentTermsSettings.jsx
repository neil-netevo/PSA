import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const DEFAULT_TERMS = [
  { label: "Immediate", days: 0 },
  { label: "7 Days", days: 7 },
  { label: "14 Days", days: 14 },
  { label: "30 Days", days: 30 },
  { label: "60 Days", days: 60 },
  { label: "90 Days", days: 90 },
];

export default function PaymentTermsSettings() {
  const [terms, setTerms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newTerm, setNewTerm] = useState({ label: "", days: "" });

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "payment_terms" }).then(results => {
      if (results[0]) {
        try {
          setTerms(JSON.parse(results[0].value || "[]"));
        } catch {
          setTerms(DEFAULT_TERMS);
        }
      } else {
        setTerms(DEFAULT_TERMS);
      }
      setLoading(false);
    }).catch(() => { setTerms(DEFAULT_TERMS); setLoading(false); });
  }, []);

  const save = async () => {
    setSaving(true);
    const existing = await base44.entities.AppSetting.filter({ key: "payment_terms" });
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { key: "payment_terms", value: JSON.stringify(terms), category: "invoicing" });
    } else {
      await base44.entities.AppSetting.create({ key: "payment_terms", value: JSON.stringify(terms), category: "invoicing" });
    }
    setSaving(false);
    alert("Payment terms saved!");
  };

  const addTerm = () => {
    if (!newTerm.label || newTerm.days === "") return;
    setTerms(prev => [...prev, { label: newTerm.label, days: parseInt(newTerm.days) || 0 }]);
    setNewTerm({ label: "", days: "" });
  };

  const removeTerm = (idx) => setTerms(prev => prev.filter((_, i) => i !== idx));

  const updateTerm = (idx, field, val) => {
    setTerms(prev => prev.map((t, i) => i === idx ? { ...t, [field]: field === "days" ? parseInt(val) || 0 : val } : t));
  };

  if (loading) return <div className="animate-pulse h-40 bg-muted rounded-xl" />;

  return (
    <div>
      <h2 className="text-lg font-semibold text-foreground mb-1">Payment Terms</h2>
      <p className="text-sm text-muted-foreground mb-4">Define available payment terms. When selected on an invoice, the due date will be automatically calculated.</p>

      <div className="bg-card border border-border rounded-xl overflow-hidden mb-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Label</th>
              <th className="px-4 py-3 text-left text-xs text-muted-foreground">Days from Invoice Date</th>
              <th className="px-4 py-3 text-xs text-muted-foreground w-12"></th>
            </tr>
          </thead>
          <tbody>
            {terms.map((t, idx) => (
              <tr key={idx} className="border-b border-border/50">
                <td className="px-4 py-2">
                  <Input value={t.label} onChange={e => updateTerm(idx, "label", e.target.value)} className="h-7 text-sm" />
                </td>
                <td className="px-4 py-2">
                  <Input type="number" value={t.days} onChange={e => updateTerm(idx, "days", e.target.value)} className="h-7 text-sm w-24" min="0" />
                </td>
                <td className="px-4 py-2 text-center">
                  <button onClick={() => removeTerm(idx)} className="text-muted-foreground hover:text-red-500">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex gap-2 mb-4">
        <Input value={newTerm.label} onChange={e => setNewTerm(p => ({ ...p, label: e.target.value }))} placeholder="e.g. 45 Days" className="flex-1" />
        <Input type="number" value={newTerm.days} onChange={e => setNewTerm(p => ({ ...p, days: e.target.value }))} placeholder="Days" className="w-24" min="0" />
        <Button onClick={addTerm} size="sm" className="bg-blue-600 hover:bg-blue-700 text-white flex-shrink-0">
          <Plus className="h-4 w-4 mr-1" /> Add
        </Button>
      </div>

      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white">
        <Save className="h-4 w-4 mr-1" /> {saving ? "Saving..." : "Save Payment Terms"}
      </Button>
    </div>
  );
}