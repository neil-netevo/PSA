import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

const DEFAULT_TICKET_TYPES = [
  "Managed Services",
  "Break/Fix Onsite",
  "Workshop Repair",
  "Internal IT",
  "Projects",
  "Onboarding",
  "Incident",
  "Refurbish",
];

// Renamed ticket types: { "Old name": "Current name" } (Settings → Ticket Types → rename).
// Kept at module level so code that refers to a built-in type by its original name
// ("Workshop Repair" gets the workshop board, etc.) can find what it's called now.
let aliases = {};
let aliasesLoad = null;

export function loadTicketTypeAliases(force = false) {
  if (!aliasesLoad || force) {
    aliasesLoad = base44.entities.AppSetting.filter({ key: "ticket_type_aliases" })
      .then(s => {
        const parsed = s.length > 0 ? JSON.parse(s[0].value || "{}") : {};
        aliases = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        return aliases;
      })
      .catch(() => aliases);
  }
  return aliasesLoad;
}

/** The current name of a ticket type that may have been renamed since. */
export function currentTicketType(name) {
  return (name && aliases[name]) || name;
}

/** Every name a type has gone by, current name first (for lookups keyed by an original name). */
export function ticketTypeNames(name) {
  if (!name) return [];
  return [name, ...Object.keys(aliases).filter(k => aliases[k] === name)];
}

export function useTicketTypes() {
  const [ticketTypes, setTicketTypes] = useState(DEFAULT_TICKET_TYPES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([base44.entities.AppSetting.filter({ key: "ticket_types" }), loadTicketTypeAliases()])
      .then(([settings]) => {
        if (settings.length > 0) {
          const parsed = JSON.parse(settings[0].value || "[]");
          if (parsed.length > 0) {
            // "Incident" is a system-defined type (NIS2) — always present
            let merged = parsed.includes("Incident") ? parsed : [...parsed, "Incident"];
            // "Refurbish" is a standard type — ensure present for purchase/resale workflows (unless it was renamed)
            if (!merged.includes("Refurbish") && !aliases["Refurbish"]) merged = [...merged, "Refurbish"];
            setTicketTypes(merged);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return { ticketTypes, loading };
}
