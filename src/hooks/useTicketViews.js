import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";

const SETTING_KEY_PREFIX = "ticket_views_";

export function useTicketViews(userId) {
  const [savedViews, setSavedViews] = useState([]);
  const [defaultViewId, setDefaultViewId] = useState(null);
  const [settingId, setSettingId] = useState(null);

  const settingKey = userId ? `${SETTING_KEY_PREFIX}${userId}` : null;

  useEffect(() => {
    if (!settingKey) return;
    base44.entities.AppSetting.filter({ name: settingKey }).then(results => {
      if (results[0]) {
        setSettingId(results[0].id);
        try {
          const parsed = JSON.parse(results[0].value);
          setSavedViews(parsed.views || []);
          setDefaultViewId(parsed.defaultViewId || null);
        } catch (_) {}
      }
    }).catch(() => {});
  }, [settingKey]);

  const persist = async (views, defId) => {
    const payload = { name: settingKey, value: JSON.stringify({ views, defaultViewId: defId }) };
    if (settingId) {
      await base44.entities.AppSetting.update(settingId, payload);
    } else {
      const created = await base44.entities.AppSetting.create(payload);
      setSettingId(created.id);
    }
  };

  const saveView = async (name, config) => {
    const id = `view_${Date.now()}`;
    const newView = { id, name, config };
    const updated = [...savedViews, newView];
    setSavedViews(updated);
    await persist(updated, defaultViewId);
    return newView;
  };

  const deleteView = async (id) => {
    const updated = savedViews.filter(v => v.id !== id);
    const newDefault = defaultViewId === id ? null : defaultViewId;
    setSavedViews(updated);
    setDefaultViewId(newDefault);
    await persist(updated, newDefault);
  };

  const setDefault = async (id) => {
    setDefaultViewId(id);
    await persist(savedViews, id);
  };

  const getDefaultView = () => {
    if (!defaultViewId) return null;
    return savedViews.find(v => v.id === defaultViewId) || null;
  };

  return { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView };
}