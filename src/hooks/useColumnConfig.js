import { useState, useCallback, useRef, useEffect } from "react";
import { base44 } from "@/api/base44Client";

/**
 * Manages column visibility, widths and order for a list view.
 * Persisted to AppSetting (DB) per user so settings survive logout/login.
 * Falls back to localStorage for instant first render.
 */
export function useColumnConfig(storageKey, defaultColumns, userId) {
  const key = userId ? `${userId}:${storageKey}` : storageKey;
  const settingIdRef = useRef(null);
  const saveTimerRef = useRef(null);
  const pendingRef = useRef(null);

  const loadLocal = () => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        return defaultColumns.map(def => {
          const savedCol = parsed.find(c => c.key === def.key);
          return savedCol ? { ...def, ...savedCol } : def;
        });
      }
    } catch {}
    return defaultColumns;
  };

  const [columns, setColumns] = useState(loadLocal);

  // Load from DB on mount
  useEffect(() => {
    if (!userId) return;
    const dbKey = `col_config_${key}`;
    base44.entities.AppSetting.filter({ key: dbKey }).then(results => {
      if (results[0]) {
        settingIdRef.current = results[0].id;
        try {
          const parsed = JSON.parse(results[0].value);
          const merged = defaultColumns.map(def => {
            const savedCol = parsed.find(c => c.key === def.key);
            return savedCol ? { ...def, ...savedCol } : def;
          });
          setColumns(merged);
          localStorage.setItem(key, JSON.stringify(merged));
        } catch {}
      }
    }).catch(() => {});
  }, [userId, key]);

  const debouncedSave = useCallback((cols) => {
    pendingRef.current = cols;
    localStorage.setItem(key, JSON.stringify(cols));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const toSave = pendingRef.current;
      if (!toSave || !userId) return;
      const dbKey = `col_config_${key}`;
      const payload = { key: dbKey, value: JSON.stringify(toSave) };
      if (settingIdRef.current) {
        await base44.entities.AppSetting.update(settingIdRef.current, payload).catch(() => {});
      } else {
        const created = await base44.entities.AppSetting.create(payload).catch(() => null);
        if (created) settingIdRef.current = created.id;
      }
    }, 800);
  }, [key, userId]);

  useEffect(() => () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); }, []);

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
    if (settingIdRef.current && userId) {
      const dbKey = `col_config_${key}`;
      base44.entities.AppSetting.update(settingIdRef.current, { key: dbKey, value: JSON.stringify(defaultColumns) }).catch(() => {});
    }
  }, [key, defaultColumns, userId]);

  const reorderColumns = useCallback((fromIndex, toIndex) => {
    setColumns(prev => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      debouncedSave(next);
      return next;
    });
  }, [debouncedSave]);

  const applyColumns = useCallback((cols) => {
    setColumns(cols);
    debouncedSave(cols);
  }, [debouncedSave]);

  const visibleColumns = columns.filter(c => c.visible !== false);

  return { columns, visibleColumns, toggleColumn, setWidth, resetColumns, reorderColumns, applyColumns };
}