import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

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
      // 1. Try to find a matching WorkflowTemplate
      let workflowSteps = null;
      try {
        let ws = await base44.entities.WorkflowTemplate.filter({ ticket_type: ticketType, is_active: true });
        if (!ws[0]?.steps?.length) {
          // Try name-based match
          const all = await base44.entities.WorkflowTemplate.filter({ is_active: true });
          const nameMatch = all.find(w => w.name?.toLowerCase().includes(ticketType.toLowerCase()) && w.steps?.length);
          if (nameMatch) ws = [nameMatch];
        }
        if (ws[0]?.steps?.length) {
          workflowSteps = ws[0].steps.map(s => s.name);
        }
      } catch (_) {}

      if (workflowSteps) {
        if (!workflowSteps.includes("Resolved")) workflowSteps.push("Resolved");
        return workflowSteps;
      }

      // 2. Fall back to StatusConfig
      try {
        const category = TICKET_TYPE_TO_STATUS_CATEGORY[ticketType];
        if (category) {
          const configs = await base44.entities.StatusConfig.filter({ category });
          if (configs.length > 0) {
            const sorted = [...configs].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
            return sorted.map(s => s.name);
          }
        }
      } catch (_) {}

      // 3. Hardcoded fallback
      return ticketType === "Workshop Repair" ? WORKSHOP_STATUSES_FALLBACK : RMM_STATUSES_FALLBACK;
    };

    load().then(list => {
      setStatuses(list);
      setLoading(false);
    }).catch(() => {
      const fallback = ticketType === "Workshop Repair" ? WORKSHOP_STATUSES_FALLBACK : RMM_STATUSES_FALLBACK;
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