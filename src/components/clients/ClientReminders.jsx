import { useState } from "react";
import { base44 } from "@/api/base44Client";
import { Bell, Plus, Trash2, Check, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Client-level reminders, stored in client.custom_fields.reminders
 */
export default function ClientReminders({ client, onClientUpdated }) {
  const reminders = client?.custom_fields?.reminders || [];
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ text: "", due_date: "", due_time: "" });
  const [saving, setSaving] = useState(false);

  const persist = async (next) => {
    setSaving(true);
    await base44.entities.Client.update(client.id, {
      custom_fields: { ...(client.custom_fields || {}), reminders: next },
    });
    onClientUpdated({ custom_fields: { ...(client.custom_fields || {}), reminders: next } });
    setSaving(false);
  };

  const save = async () => {
    if (!form.text.trim()) return;
    const due = form.due_date
      ? `${form.due_date}${form.due_time ? "T" + form.due_time : ""}`
      : null;
    const next = [
      ...reminders,
      { id: Date.now().toString(), text: form.text.trim(), due, done: false, created_at: new Date().toISOString() },
    ];
    await persist(next);
    setForm({ text: "", due_date: "", due_time: "" });
    setShowForm(false);
  };

  const toggle = async (id) => {
    await persist(reminders.map(r => r.id === id ? { ...r, done: !r.done } : r));
  };

  const remove = async (id) => {
    await persist(reminders.filter(r => r.id !== id));
  };

  const isOverdue = (r) => !r.due || r.done ? false : new Date(r.due) < new Date();

  const pending = reminders.filter(r => !r.done);
  const done = reminders.filter(r => r.done);

  return (
    <div className="space-y-3">
      {pending.length === 0 && !showForm && (
        <p className="text-xs text-muted-foreground py-1">No reminders set for this client.</p>
      )}

      <div className="space-y-2">
        {pending.map(r => (
          <div key={r.id} className={`flex items-start gap-3 rounded-lg border px-3 py-2.5 ${isOverdue(r) ? "bg-red-50 border-red-200" : "bg-card border-border"}`}>
            <button
              onClick={() => toggle(r.id)}
              className="mt-0.5 flex-shrink-0 h-4 w-4 rounded border-2 border-muted-foreground hover:border-green-500 transition-colors"
              title="Mark done"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm text-foreground">{r.text}</p>
              {r.due && (
                <p className={`text-xs mt-0.5 flex items-center gap-1 ${isOverdue(r) ? "text-red-500" : "text-muted-foreground"}`}>
                  <Clock className="h-3 w-3" />
                  {new Date(r.due).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                  {isOverdue(r) && " — Overdue"}
                </p>
              )}
            </div>
            <button onClick={() => remove(r.id)} className="text-muted-foreground hover:text-red-500 transition-colors flex-shrink-0">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {showForm ? (
        <div className="border border-border rounded-lg p-3 space-y-2 bg-muted/30">
          <Input
            value={form.text}
            onChange={e => setForm(f => ({ ...f, text: e.target.value }))}
            placeholder="Reminder text..."
            className="h-8 text-sm"
            autoFocus
            onKeyDown={e => { if (e.key === "Enter") save(); if (e.key === "Escape") setShowForm(false); }}
          />
          <div className="flex gap-2">
            <Input type="date" value={form.due_date} onChange={e => setForm(f => ({ ...f, due_date: e.target.value }))} className="h-8 text-xs flex-1" />
            <Input type="time" value={form.due_time} onChange={e => setForm(f => ({ ...f, due_time: e.target.value }))} className="h-8 text-xs w-28" disabled={!form.due_date} />
          </div>
          <div className="flex gap-2 justify-end">
            <Button size="sm" variant="outline" onClick={() => setShowForm(false)} className="h-7 text-xs">Cancel</Button>
            <Button size="sm" onClick={save} disabled={!form.text.trim() || saving} className="h-7 text-xs bg-blue-600 hover:bg-blue-700">
              {saving ? "Saving..." : "Add"}
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setShowForm(true)} className="gap-1.5 text-xs h-7">
          <Plus className="h-3 w-3" /> Add Reminder
        </Button>
      )}

      {done.length > 0 && (
        <details className="mt-1">
          <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground select-none">
            {done.length} completed reminder{done.length !== 1 ? "s" : ""}
          </summary>
          <div className="mt-2 space-y-1.5">
            {done.map(r => (
              <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <button onClick={() => toggle(r.id)} className="flex-shrink-0">
                  <Check className="h-4 w-4 text-green-500" />
                </button>
                <p className="text-xs text-muted-foreground line-through flex-1">{r.text}</p>
                <button onClick={() => remove(r.id)} className="text-muted-foreground hover:text-red-500 transition-colors">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}