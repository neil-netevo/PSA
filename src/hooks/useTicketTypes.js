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

export function useTicketTypes() {
  const [ticketTypes, setTicketTypes] = useState(DEFAULT_TICKET_TYPES);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.AppSetting.filter({ key: "ticket_types" })
      .then(settings => {
        if (settings.length > 0) {
          const parsed = JSON.parse(settings[0].value || "[]");
          if (parsed.length > 0) {
            // "Incident" is a system-defined type (NIS2) — always present
            let merged = parsed.includes("Incident") ? parsed : [...parsed, "Incident"];
            // "Refurbish" is a standard type — ensure present for purchase/resale workflows
            if (!merged.includes("Refurbish")) merged = [...merged, "Refurbish"];
            setTicketTypes(merged);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return { ticketTypes, loading };
}