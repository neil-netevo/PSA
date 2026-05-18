import { useState, useEffect, useRef, useCallback } from "react";
import { base44 } from "@/api/base44Client";

/**
 * Persists a key-value preferences object to AppSetting (DB) per user.
 * Falls back to localStorage while the DB record hasn't loaded yet.
 *
 * Usage:
 *   const { prefs, setPref, prefsLoaded } = useUserPreferences("tickets_prefs", userId, defaults);
 */
export function useUserPreferences(settingKey, userId, defaults = {}) {
  const key = userId ? `${settingKey}_${userId}` : settingKey;
  const [prefs, setPrefs] = useState(() => {
    // Seed from localStorage for instant render while DB loads
    try {
      const raw = localStorage.getItem(key);
      if (raw) return { ...defaults, ...JSON.parse(raw) };
    } catch {}
    return { ...defaults };
  });
  const [settingId, setSettingId] = useState(null);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const saveTimerRef = useRef(null);
  const pendingRef = useRef(null);
  const settingIdRef = useRef(null);

  // Load from DB on mount
  useEffect(() => {
    if (!userId) { setPrefsLoaded(true); return; }
    base44.entities.AppSetting.filter({ key }).then(results => {
      if (results[0]) {
        setSettingId(results[0].id);
        settingIdRef.current = results[0].id;
        try {
          const parsed = JSON.parse(results[0].value);
          const merged = { ...defaults, ...parsed };
          setPrefs(merged);
          localStorage.setItem(key, JSON.stringify(merged));
        } catch {}
      }
      setPrefsLoaded(true);
    }).catch(() => setPrefsLoaded(true));
  }, [userId, key]);

  // Debounced DB persist
  const persist = useCallback((data) => {
    pendingRef.current = data;
    localStorage.setItem(key, JSON.stringify(data));
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const toSave = pendingRef.current;
      if (!toSave) return;
      const payload = { key, value: JSON.stringify(toSave) };
      if (settingIdRef.current) {
        await base44.entities.AppSetting.update(settingIdRef.current, payload).catch(() => {});
      } else {
        const created = await base44.entities.AppSetting.create(payload).catch(() => null);
        if (created) { setSettingId(created.id); settingIdRef.current = created.id; }
      }
    }, 800);
  }, [key]);

  // Update a single preference key
  const setPref = useCallback((prefKey, value) => {
    setPrefs(prev => {
      const next = { ...prev, [prefKey]: value };
      persist(next);
      return next;
    });
  }, [persist]);

  // Update multiple preferences at once
  const setPrefs2 = useCallback((patch) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      persist(next);
      return next;
    });
  }, [persist]);

  useEffect(() => () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); }, []);

  return { prefs, setPref, setPrefs: setPrefs2, prefsLoaded };
}