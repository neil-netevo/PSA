import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

export function useSystemStatuses(category) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const allStatuses = await base44.entities.StatusConfig.list("-updated_date");
        if (category) {
          setStatuses(allStatuses.filter(s => s.category === category));
        } else {
          setStatuses(allStatuses);
        }
      } catch (err) {
        console.error("Error loading statuses:", err);
      }
      setLoading(false);
    };
    load();
  }, [category]);

  return { statuses, loading };
}

// Helper to get status styling by name
export function getStatusStyle(statusName, statuses) {
  if (!statuses || !statusName) return { color: "#94a3b8", backgroundColor: "#f1f5f9" };
  
  const status = statuses.find(s => s.name?.toLowerCase() === statusName.toLowerCase());
  if (!status) return { color: "#94a3b8", backgroundColor: "#f1f5f9" };
  
  // Parse hex color and create lighter background
  const hex = status.color || "#3b82f6";
  return {
    backgroundColor: `${hex}20`, // Add transparency
    color: hex,
    borderColor: hex
  };
}