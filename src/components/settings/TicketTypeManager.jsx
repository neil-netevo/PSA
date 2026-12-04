import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Plus, Trash2, GripVertical, Save, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loadTicketTypeAliases } from "@/hooks/useTicketTypes";

const SETTING_KEY = "ticket_types";

const DEFAULT_TYPES = [
  "Managed Services",
  "Break/Fix Onsite",
  "Workshop Repair",
  "Internal IT",
  "Projects",
  "Onboarding",
  "Incident",
  "Refurbish",
];

// System-defined types that cannot be removed or renamed (tied to NIS2 compliance)
const SYSTEM_TYPES = ["Incident"];

const token = () => { try { return localStorage.getItem("base44_access_token") || localStorage.getItem("token") || ""; } catch { return ""; } };

// Renames the type on the server: the saved list, every ticket, recurring schedule, workflow,
// campaign trigger and saved view that uses it. The old name keeps working as an alias.
async function renameOnServer(from, to) {
  const r = await fetch("/api/ticket-types/rename", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token() ? { authorization: `Bearer ${token()}` } : {}) },
    body: JSON.stringify({ from, to }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.message || data.error || `Server said ${r.status}`);
  return data;
}

export default function TicketTypeManager() {
  const [types, setTypes] = useState([]);
  const [savedTypes, setSavedTypes] = useState([]); // what the server has, so we know what a rename must update
  const [newType, setNewType] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settingId, setSettingId] = useState(null);
  const [editing, setEditing] = useState(null); // type being renamed
  const [editName, setEditName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [message, setMessage] = useState(null); // { ok, text }

  useEffect(() => {
    load();
  }, []);

  const load = async () => {
    setLoading(true);
    const [settings, aliases] = await Promise.all([
      base44.entities.AppSetting.filter({ key: SETTING_KEY }),
      loadTicketTypeAliases(true),
    ]);
    let list = DEFAULT_TYPES;
    if (settings.length > 0) {
      setSettingId(settings[0].id);
      const parsed = JSON.parse(settings[0].value || "[]");
      // Ensure system types are always present
      const merged = [...parsed];
      SYSTEM_TYPES.forEach(t => { if (!merged.includes(t)) merged.push(t); });
      // Ensure standard Refurbish type is present (unless it has been renamed)
      if (!merged.includes("Refurbish") && !aliases["Refurbish"]) merged.push("Refurbish");
      list = merged;
    }
    setTypes(list);
    setSavedTypes(list);
    setLoading(false);
  };

  const save = async () => {
    setSaving(true);
    const value = JSON.stringify(types);
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, { key: SETTING_KEY, value, category: "tickets" });
    } else {
      const created = await base44.entities.AppSetting.create({ key: SETTING_KEY, value, category: "tickets" });
      setSettingId(created.id);
    }
    setSavedTypes(types);
    setSaving(false);
    alert("Ticket types saved!");
  };

  const addType = () => {
    const trimmed = newType.trim();
    if (!trimmed || types.includes(trimmed)) return;
    setTypes(prev => [...prev, trimmed]);
    setNewType("");
  };

  const removeType = (type) => {
    setTypes(prev => prev.filter(t => t !== type));
  };

  const startRename = (type) => {
    setEditing(type);
    setEditName(type);
    setMessage(null);
  };

  const cancelRename = () => { setEditing(null); setEditName(""); };

  const confirmRename = async () => {
    const from = editing;
    const to = editName.trim();
    if (!to || to === from) { cancelRename(); return; }
    if (types.includes(to)) { setMessage({ ok: false, text: `There is already a ticket type called "${to}".` }); return; }

    // A type added here but not saved yet has nothing on the server to update.
    if (!savedTypes.includes(from)) {
      setTypes(prev => prev.map(t => (t === from ? to : t)));
      cancelRename();
      return;
    }

    if (!window.confirm(`Rename "${from}" to "${to}"?\n\nEvery ticket, recurring schedule, workflow, campaign trigger and saved view using "${from}" will be updated now. Anything that still uses the old name will be treated as "${to}".`)) return;
    setRenaming(true);
    try {
      const res = await renameOnServer(from, to);
      // Keep any unsaved changes to the list; just swap the name.
      setTypes(prev => prev.map(t => (t === from ? to : t)));
      setSavedTypes(prev => (prev.includes(from) ? prev.map(t => (t === from ? to : t)) : [...prev, to]));
      if (!settingId) {
        const s = await base44.entities.AppSetting.filter({ key: SETTING_KEY });
        if (s.length > 0) setSettingId(s[0].id);
      }
      await loadTicketTypeAliases(true);
      const u = res.updated || {};
      const n = u.tickets_and_templates || 0;
      const extras = [
        u.recurring_schedules ? `${u.recurring_schedules} recurring schedule${u.recurring_schedules === 1 ? "" : "s"}` : null,
        u.workflows ? `${u.workflows} workflow${u.workflows === 1 ? "" : "s"}` : null,
        u.campaign_templates ? `${u.campaign_templates} campaign trigger${u.campaign_templates === 1 ? "" : "s"}` : null,
        u.saved_views ? `${u.saved_views} saved view${u.saved_views === 1 ? "" : "s"}` : null,
      ].filter(Boolean);
      setMessage({ ok: true, text: `Renamed "${from}" to "${to}". Updated ${n} ticket${n === 1 ? "" : "s"}${extras.length ? `, ${extras.join(", ")}` : ""}.` });
      cancelRename();
    } catch (e) {
      setMessage({ ok: false, text: e.message || "Couldn't rename the ticket type." });
    } finally {
      setRenaming(false);
    }
  };

  const moveUp = (idx) => {
    if (idx === 0) return;
    const next = [...types];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    setTypes(next);
  };

  const moveDown = (idx) => {
    if (idx === types.length - 1) return;
    const next = [...types];
    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
    setTypes(next);
  };

  if (loading) return <div className="text-sm text-muted-foreground">Loading…</div>;

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-semibold text-foreground mb-1">Ticket Types</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Manage the ticket type options shown when creating or editing tickets.
        Renaming a type (<Pencil className="inline h-3 w-3" />) updates existing tickets straight away.
        Adding, removing and reordering apply when you save — existing tickets keep their current type.
      </p>

      {message && (
        <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${message.ok
          ? "border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950/40 dark:text-green-300"
          : "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"}`}>
          {message.text}
        </div>
      )}

      <div className="bg-card border border-border rounded-xl overflow-hidden mb-4">
        {types.length === 0 && (
          <div className="px-4 py-6 text-center text-sm text-muted-foreground">No ticket types defined.</div>
        )}
        {types.map((type, idx) => (
          <div key={type} className="flex items-center gap-2 px-4 py-2.5 border-b border-border last:border-0 hover:bg-muted/30">
            <div className="flex flex-col gap-0.5">
              <button onClick={() => moveUp(idx)} disabled={idx === 0}
                className="text-muted-foreground hover:text-foreground disabled:opacity-20 leading-none text-xs">▲</button>
              <button onClick={() => moveDown(idx)} disabled={idx === types.length - 1}
                className="text-muted-foreground hover:text-foreground disabled:opacity-20 leading-none text-xs">▼</button>
            </div>
            <GripVertical className="h-4 w-4 text-muted-foreground/40 flex-shrink-0" />
            {editing === type ? (
              <>
                <Input
                  autoFocus
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") confirmRename(); if (e.key === "Escape") cancelRename(); }}
                  disabled={renaming}
                  className="flex-1 h-8"
                  aria-label={`New name for ${type}`}
                />
                <button onClick={confirmRename} disabled={renaming} title="Rename"
                  className="text-muted-foreground hover:text-green-600 disabled:opacity-40 transition-colors">
                  <Check className="h-4 w-4" />
                </button>
                <button onClick={cancelRename} disabled={renaming} title="Cancel"
                  className="text-muted-foreground hover:text-foreground disabled:opacity-40 transition-colors">
                  <X className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <span className="flex-1 text-sm text-foreground">{type}</span>
                {SYSTEM_TYPES.includes(type) ? (
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium px-1.5 py-0.5 rounded bg-muted">System</span>
                ) : (
                  <>
                    <button onClick={() => startRename(type)} disabled={!!editing} title="Rename"
                      className="text-muted-foreground hover:text-blue-600 disabled:opacity-30 transition-colors">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => removeType(type)} disabled={!!editing} title="Remove"
                      className="text-muted-foreground hover:text-red-500 disabled:opacity-30 transition-colors">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-2 mb-4">
        <Input
          value={newType}
          onChange={e => setNewType(e.target.value)}
          onKeyDown={e => e.key === "Enter" && addType()}
          placeholder="New ticket type name…"
          className="flex-1"
        />
        <Button onClick={addType} size="sm" variant="outline" className="gap-1.5 flex-shrink-0">
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      </div>

      <Button onClick={save} disabled={saving} className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
        <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save Ticket Types"}
      </Button>
    </div>
  );
}
