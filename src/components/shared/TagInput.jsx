import { useState, useRef, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { X, Tag } from "lucide-react";

/**
 * TagInput — reusable tag picker/creator.
 *
 * Props:
 *   entityType  string   e.g. "ticket", "invoice", "client", "product"
 *   value       string[] current tags on the record
 *   onChange    fn(string[]) called when tags change
 *   disabled    bool
 *   placeholder string
 */
export default function TagInput({ entityType, value = [], onChange, disabled = false, placeholder = "Add tag..." }) {
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const settingKey = `tags_${entityType}`;

  // Load all known tags for this entity type from AppSetting
  useEffect(() => {
    base44.entities.AppSetting.filter({ key: settingKey }).then(results => {
      if (results[0]) {
        try { setAllTags(JSON.parse(results[0].value || "[]")); } catch {}
      }
    }).catch(() => {});
  }, [entityType]);

  // Save a new tag to the global list
  const persistTag = async (tag) => {
    if (allTags.includes(tag)) return;
    const newAll = [...allTags, tag].sort();
    setAllTags(newAll);
    const existing = await base44.entities.AppSetting.filter({ key: settingKey }).catch(() => []);
    if (existing[0]) {
      await base44.entities.AppSetting.update(existing[0].id, { value: JSON.stringify(newAll) });
    } else {
      await base44.entities.AppSetting.create({ key: settingKey, value: JSON.stringify(newAll), category: "tags" });
    }
  };

  const addTag = (tag) => {
    const trimmed = tag.trim().toLowerCase();
    if (!trimmed || value.includes(trimmed)) { setInput(""); setOpen(false); return; }
    const next = [...value, trimmed];
    onChange(next);
    persistTag(trimmed);
    setInput("");
    setOpen(false);
  };

  const removeTag = (tag) => {
    onChange(value.filter(t => t !== tag));
  };

  const filtered = allTags.filter(t => !value.includes(t) && (!input || t.includes(input.toLowerCase())));

  useEffect(() => {
    setSuggestions(filtered);
  }, [input, allTags, value]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => { if (!wrapperRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={wrapperRef} className="relative">
      <div className={`flex flex-wrap gap-1 min-h-[34px] px-2 py-1 rounded-md border border-input bg-background focus-within:ring-1 focus-within:ring-ring ${disabled ? "opacity-60 pointer-events-none" : ""}`}>
        {value.map(tag => (
          <span key={tag} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-primary/10 text-primary border border-primary/20 font-medium">
            <Tag className="h-2.5 w-2.5" />
            {tag}
            {!disabled && (
              <button type="button" onClick={() => removeTag(tag)} className="hover:text-destructive ml-0.5">
                <X className="h-2.5 w-2.5" />
              </button>
            )}
          </span>
        ))}
        {!disabled && (
          <input
            value={input}
            onChange={e => { setInput(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (input.trim()) addTag(input); }
              if (e.key === "Backspace" && !input && value.length) removeTag(value[value.length - 1]);
              if (e.key === "Escape") setOpen(false);
            }}
            placeholder={value.length === 0 ? placeholder : ""}
            className="flex-1 min-w-[80px] bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none py-0.5"
          />
        )}
      </div>
      {open && !disabled && (input || suggestions.length > 0) && (
        <div className="absolute top-full left-0 mt-1 w-full z-50 bg-card border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {input.trim() && !allTags.includes(input.trim().toLowerCase()) && (
            <button
              type="button"
              onClick={() => addTag(input)}
              className="w-full text-left px-3 py-2 text-xs hover:bg-muted text-primary font-medium border-b border-border"
            >
              + Create "{input.trim().toLowerCase()}"
            </button>
          )}
          {suggestions.length > 0 ? suggestions.map(tag => (
            <button
              type="button"
              key={tag}
              onClick={() => addTag(tag)}
              className="w-full text-left px-3 py-2 text-xs hover:bg-muted text-foreground flex items-center gap-2"
            >
              <Tag className="h-3 w-3 text-muted-foreground" /> {tag}
            </button>
          )) : !input.trim() ? (
            <p className="px-3 py-2 text-xs text-muted-foreground">No existing tags — type to create one</p>
          ) : null}
        </div>
      )}
    </div>
  );
}