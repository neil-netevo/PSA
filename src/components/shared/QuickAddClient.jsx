import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function QuickAddClient({ onAdded }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim()) return;
    setSaving(true);
    const client = await base44.entities.Client.create({
      company_name: name.trim(),
      status: "Active",
      client_type: "Break/Fix",
    });
    setSaving(false);
    setAdding(false);
    setName("");
    onAdded(client);
  };

  if (!adding) {
    return (
      <button onClick={() => setAdding(true)} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 mt-1">
        <Plus className="h-3 w-3" /> New Client
      </button>
    );
  }

  return (
    <div className="flex gap-1 mt-1 items-center">
      <Input
        value={name}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter") save(); if (e.key === "Escape") setAdding(false); }}
        placeholder="Company name..."
        className="bg-slate-800 border-slate-700 text-white text-xs h-7 flex-1"
        autoFocus
      />
      <Button size="icon" className="h-7 w-7 bg-green-600 hover:bg-green-700" onClick={save} disabled={saving}>
        <Check className="h-3 w-3" />
      </Button>
      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setAdding(false); setName(""); }}>
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}