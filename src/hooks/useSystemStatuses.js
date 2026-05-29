import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

export function useSystemStatuses(category) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Initial load
    base44.entities.StatusConfig.list("-updated_date").then(allStatuses => {
      setStatuses(category ? allStatuses.filter(s => s.category === category) : allStatuses);
      setLoading(false);
    }).catch(err => {
      console.error("Error loading statuses:", err);
      setLoading(false);
    });

    // Real-time subscription — push updates to all users instantly
    const unsubscribe = base44.entities.StatusConfig.subscribe((event) => {
      base44.entities.StatusConfig.list("-updated_date").then(allStatuses => {
        setStatuses(category ? allStatuses.filter(s => s.category === category) : allStatuses);
      });
    });

    return () => unsubscribe();
  }, [category]);

  return { statuses, loading };
}

// Helper to get status styling by name
export function getStatusStyle(statusName, statuses) {
  if (!statuses || !statusName) return { color: "#94a3b8", backgroundColor: "#f1f5f9" };
  
  const status = statuses.find(s => s.name?.toLowerCase() === statusName.toLowerCase());
  if (!status) return { color: "#94a3b8", backgroundColor: "#f1f5f9" };
  
  const hex = status.color || "#3b82f6";
  return {
    backgroundColor: `${hex}20`,
    color: hex,
    borderColor: hex
  };
}