import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { loadTicketTypeAliases, ticketTypeNames } from "@/hooks/useTicketTypes";

const TICKET_TYPE_TO_STATUS_CATEGORY = {
  "Workshop Repair": "Workshop",
  "Managed Services": "RMM/Service",
  "Break/Fix Onsite": "RMM/Service",
  "Internal IT": "RMM/Service",
  "Projects": "RMM/Service",
  "Onboarding": "RMM/Service",
  "Quote": "Quote",
};

const WORKSHOP_STATUSES_FALLBACK = ["New", "Awaiting Device", "In Diagnosis", "Awaiting Parts", "Repair in Progress", "QC Testing", "Ready for Collection", "Resolved"];
const RMM_STATUSES_FALLBACK = ["New", "Assigned", "Waiting on Client", "Escalated", "Resolved"];

/**
 * Returns the ordered list of statuses for a given ticket type.
 * Priority: Workflow steps → StatusConfig → hardcoded fallback.
 * Always ensures "Resolved" is present and any currentStatus not in the list is prepended.
 */
export function useWorkflowStatuses(ticketType, currentStatus) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!ticketType) { setStatuses([]); return; }
    setLoading(true);

    const load = async () => {
      // 1. Try to find a matching WorkflowTemplate by ticket_type only
      // Pick the one with the most steps if multiple active workflows match
      let workflowSteps = null;
      try {
        const ws = await base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true });
        if (ws.length > 0) {
          const best = ws.reduce((a, b) => (b.steps?.length || 0) > (a.steps?.length || 0) ? b : a);
          if (best?.steps?.length) {
            workflowSteps = best.steps.map(s => s.name);
          }
        }
      } catch (_) {}

      if (workflowSteps) {
        if (!workflowSteps.includes("Resolved")) workflowSteps.push("Resolved");
        return workflowSteps;
      }

      // Built-in types are keyed by their original names, so look up any name this type has had.
      await loadTicketTypeAliases();
      const names = ticketTypeNames(ticketType);
      const isWorkshop = names.includes("Workshop Repair");

      // 2. Fall back to StatusConfig
      try {
        const category = names.map(n => TICKET_TYPE_TO_STATUS_CATEGORY[n]).find(Boolean);
        if (category) {
          const configs = await base44.entities.StatusConfig.filter({ category });
          if (configs.length > 0) {
            const sorted = [...configs].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
            return sorted.map(s => s.name);
          }
        }
      } catch (_) {}

      // 3. Hardcoded fallback
      return isWorkshop ? WORKSHOP_STATUSES_FALLBACK : RMM_STATUSES_FALLBACK;
    };

    load().then(list => {
      setStatuses(list);
      setLoading(false);
    }).catch(() => {
      const fallback = ticketTypeNames(ticketType).includes("Workshop Repair") ? WORKSHOP_STATUSES_FALLBACK : RMM_STATUSES_FALLBACK;
      setStatuses(fallback);
      setLoading(false);
    });
  }, [ticketType]);

  // Always ensure the current status is in the list (e.g. "At Third-Party" set automatically)
  const statusOptions = statuses.length > 0
    ? (currentStatus && !statuses.includes(currentStatus) ? [currentStatus, ...statuses] : statuses)
    : (currentStatus ? [currentStatus] : []);

  return { statusOptions, loading };
}