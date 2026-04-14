import { useState, useCallback } from "react";

/**
 * Manages column visibility and widths for a list view, persisted per user.
 * @param {string} storageKey - unique key for this view
 * @param {Array} defaultColumns - array of { key, label, width?, visible? }
 * @param {string} userId - user id to scope settings per user
 */
export function useColumnConfig(storageKey, defaultColumns, userId) {
  const key = userId ? `${userId}:${storageKey}` : storageKey;

  const load = () => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Merge saved config with defaults (in case new columns were added)
        return defaultColumns.map(def => {
          const saved_col = parsed.find(c => c.key === def.key);
          return saved_col ? { ...def, ...saved_col } : def;
        });
      }
    } catch {}
    return defaultColumns;
  };

  const [columns, setColumns] = useState(load);

  const save = useCallback((cols) => {
    setColumns(cols);
    localStorage.setItem(key, JSON.stringify(cols));
  }, [key]);

  const toggleColumn = useCallback((colKey) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === colKey ? { ...c, visible: !c.visible } : c);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, [key]);

  const setWidth = useCallback((colKey, width) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === colKey ? { ...c, width } : c);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, [key]);

  const resetColumns = useCallback(() => {
    localStorage.removeItem(key);
    setColumns(defaultColumns);
  }, [key, defaultColumns]);

  const reorderColumns = useCallback((fromIndex, toIndex) => {
    setColumns(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }, [key]);

  const visibleColumns = columns.filter(c => c.visible !== false);

  return { columns, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns, save };
}