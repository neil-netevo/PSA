import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

const DEFAULT_TICKET_TYPES = [
  "Managed Services",
  "Break/Fix Onsite",
  "Workshop Repair",
  "Internal IT",
  "Projects",
  "Onboarding",
];

let cache = null;

export function useTicketTypes() {
  const [ticketTypes, setTicketTypes] = useState(cache || DEFAULT_TICKET_TYPES);
  const [loading, setLoading] = useState(!cache);

  useEffect(() => {
    if (cache) return;
    base44.entities.AppSetting.filter({ key: "ticket_types" })
      .then(settings => {
        if (settings.length > 0) {
          const parsed = JSON.parse(settings[0].value || "[]");
          if (parsed.length > 0) {
            cache = parsed;
            setTicketTypes(parsed);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return { ticketTypes, loading };
}