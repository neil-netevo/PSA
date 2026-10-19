import { useState, useEffect, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { X, Plus, Mail, MessageSquare, User } from "lucide-react";

// Reusable multi-recipient selector.
// channel: "email" | "sms" — determines which contact fields are suggested and how manual entries validate.
// value: string[] of addresses; onChange(string[]) called on every change.
// client: optional client record (its email/mobile are suggested).
// contacts: optional preloaded ClientContact[] (avoids a duplicate fetch).
export default function MultiRecipientPicker({ channel = "email", value = [], onChange, client, contacts: initialContacts, placeholder, compact }) {
  const [contacts, setContacts] = useState(initialContacts || []);
  const [draft, setDraft] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (initialContacts) { setContacts(initialContacts); return; }
    if (client?.id) {
      base44.entities.ClientContact.filter({ client_id: client.id })
        .then(setContacts).catch(() => {});
    }
  }, [client?.id, initialContacts]);

  const isValid = (val) => {
    if (!val) return false;
    if (channel === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
    // Permissive phone validation: digits, +, spaces, dashes, parentheses, at least 7 digits
    return /^[+\d][\d\s\-()]{6,}$/.test(val);
  };

  const addRecipient = (raw) => {
    const val = raw.trim().replace(/,$/, "").trim();
    if (!val) return;
    // Allow pasting multiple comma/semicolon/space separated addresses at once
    const parts = val.split(/[,;]\s*|\s+/).filter(Boolean);
    const next = [...value];
    for (const p of parts) {
      if (isValid(p) && !next.includes(p)) next.push(p);
    }
    if (next.length !== value.length) onChange(next);
    setDraft("");
  };

  const removeRecipient = (addr) => {
    onChange(value.filter(v => v !== addr));
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === "," || e.key === ";" || e.key === " " || e.key === "Tab") {
      if (draft.trim()) {
        e.preventDefault();
        addRecipient(draft);
      }
    } else if (e.key === "Backspace" && !draft && value.length) {
      e.preventDefault();
      removeRecipient(value[value.length - 1]);
    }
  };

  // Build suggestion list: client's own address + each contact's address for this channel
  const suggestions = [];
  const seen = new Set(value);
  const pushSuggestion = (addr, label, sub) => {
    if (!addr || seen.has(addr) || suggestions.some(s => s.address === addr)) return;
    suggestions.push({ address: addr, label, sub });
  };
  if (client) {
    if (channel === "email") {
      pushSuggestion(client.email, client.company_name || `${client.first_name || ""} ${client.last_name || ""}`.trim() || "Client", "Client email");
    } else {
      pushSuggestion(client.mobile, client.company_name || "Client", "Client mobile");
      pushSuggestion(client.phone, client.company_name || "Client", "Client phone");
    }
  }
  for (const c of contacts) {
    const name = `${c.first_name || ""} ${c.last_name || ""}`.trim() || c.job_title || "Contact";
    if (channel === "email") {
      pushSuggestion(c.email, name, "Contact");
    } else {
      pushSuggestion(c.mobile, name, "Contact mobile");
      pushSuggestion(c.phone, name, "Contact phone");
    }
  }

  const Icon = channel === "email" ? Mail : MessageSquare;

  return (
    <div className={`w-full rounded-md border border-input bg-background ${compact ? "text-xs" : "text-sm"}`}>
      {/* Selected recipients */}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2 border-b border-border/60">
          {value.map(addr => (
            <span key={addr} className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-800 rounded-full pl-2 pr-1 py-0.5 text-xs font-medium">
              <Icon className="h-3 w-3 flex-shrink-0" />
              <span className="truncate max-w-[220px]">{addr}</span>
              <button type="button" onClick={() => removeRecipient(addr)} className="ml-0.5 rounded-full hover:bg-blue-100 p-0.5">
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      {/* Manual entry */}
      <div className="flex items-center gap-1.5 p-2">
        <input
          ref={inputRef}
          value={draft}
          onChange={e => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => draft.trim() && addRecipient(draft)}
          placeholder={placeholder || (channel === "email" ? "Add email address…" : "Add mobile number…")}
          className="flex-1 bg-transparent border-0 outline-none text-foreground placeholder:text-muted-foreground text-sm"
        />
        {draft.trim() && (
          <button type="button" onClick={() => addRecipient(draft)} className="text-muted-foreground hover:text-foreground">
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>
      {/* Suggestions */}
      {suggestions.length > 0 && (
        <div className="px-2 pb-2 flex flex-wrap gap-1.5">
          {suggestions.map(s => (
            <button key={s.address} type="button"
              onClick={() => { onChange([...value, s.address]); inputRef.current?.focus(); }}
              className="inline-flex items-center gap-1 bg-muted border border-border text-muted-foreground hover:bg-blue-50 hover:text-blue-700 hover:border-blue-300 rounded-full pl-2 pr-2 py-0.5 text-xs transition-colors">
              <User className="h-3 w-3" />
              <span className="truncate max-w-[160px]">{s.label}</span>
              <span className="text-muted-foreground/70 hidden sm:inline">· {s.address}</span>
              <Plus className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}