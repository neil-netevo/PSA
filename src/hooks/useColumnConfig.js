import { useState, useCallback } from "react";

/**
 * Manages column visibility and widths for a list view.
 * @param {string} storageKey - unique localStorage key
 * @param {Array} defaultColumns - array of { key, label, width?, visible? }
 */
export function useColumnConfig(storageKey, defaultColumns) {
  const load = () => {
    try {
      const saved = localStorage.getItem(storageKey);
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
    localStorage.setItem(storageKey, JSON.stringify(cols));
  }, [storageKey]);

  const toggleColumn = useCallback((key) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === key ? { ...c, visible: !c.visible } : c);
      localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
  }, [storageKey]);

  const setWidth = useCallback((key, width) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === key ? { ...c, width } : c);
      localStorage.setItem(storageKey, JSON.stringify(next));
      return next;
    });
  }, [storageKey]);

  const resetColumns = useCallback(() => {
    localStorage.removeItem(storageKey);
    setColumns(defaultColumns);
  }, [storageKey, defaultColumns]);

  const visibleColumns = columns.filter(c => c.visible !== false);

  return { columns, visibleColumns, toggleColumn, setWidth, resetColumns, save };
}