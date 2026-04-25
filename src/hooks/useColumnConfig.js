import { useState, useCallback, useRef, useEffect } from "react";

/**
 * Manages column visibility and widths for a list view, persisted per user.
 * @param {string} storageKey - unique key for this view
 * @param {Array} defaultColumns - array of { key, label, width?, visible? }
 * @param {string} userId - user id to scope settings per user
 */
export function useColumnConfig(storageKey, defaultColumns, userId) {
  const key = userId ? `${userId}:${storageKey}` : storageKey;
  const saveTimeoutRef = useRef(null);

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

  // Debounced storage write to batch multiple changes
  const debouncedSave = useCallback((cols) => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      localStorage.setItem(key, JSON.stringify(cols));
    }, 300);
  }, [key]);

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, []);

  const toggleColumn = useCallback((colKey) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === colKey ? { ...c, visible: !c.visible } : c);
      debouncedSave(next);
      return next;
    });
  }, [debouncedSave]);

  const setWidth = useCallback((colKey, width) => {
    setColumns(prev => {
      const next = prev.map(c => c.key === colKey ? { ...c, width } : c);
      debouncedSave(next);
      return next;
    });
  }, [debouncedSave]);

  const resetColumns = useCallback(() => {
    localStorage.removeItem(key);
    setColumns(defaultColumns);
  }, [key, defaultColumns]);

  const reorderColumns = useCallback((fromIndex, toIndex) => {
    setColumns(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      debouncedSave(next);
      return next;
    });
  }, [debouncedSave]);

  const visibleColumns = columns.filter(c => c.visible !== false);

  const applyColumns = useCallback((cols) => {
    setColumns(cols);
    debouncedSave(cols);
  }, [debouncedSave]);

  return { columns, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns, applyColumns };
}