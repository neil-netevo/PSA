import { useState, useEffect } from 'react';

export function useListViews(pageKey, userId) {
  const [savedViews, setSavedViews] = useState([]);
  const [defaultViewId, setDefaultViewId] = useState(null);

  const storageKey = `${pageKey}_views_${userId}`;
  const defaultViewKey = `${pageKey}_defaultView_${userId}`;

  // Load views from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) setSavedViews(JSON.parse(stored));
      const defaultId = localStorage.getItem(defaultViewKey);
      if (defaultId) setDefaultViewId(defaultId);
    } catch (e) {
      console.error('Failed to load views:', e);
    }
  }, [storageKey, defaultViewKey]);

  const saveView = async (name, config) => {
    const id = `view_${Date.now()}`;
    const newView = { id, name, config, createdAt: new Date().toISOString() };
    const updated = [...savedViews, newView];
    setSavedViews(updated);
    localStorage.setItem(storageKey, JSON.stringify(updated));
  };

  const deleteView = (id) => {
    const updated = savedViews.filter(v => v.id !== id);
    setSavedViews(updated);
    localStorage.setItem(storageKey, JSON.stringify(updated));
    if (defaultViewId === id) {
      setDefaultViewId(null);
      localStorage.removeItem(defaultViewKey);
    }
  };

  const setDefault = (id) => {
    setDefaultViewId(id);
    localStorage.setItem(defaultViewKey, id);
  };

  const getDefaultView = () => savedViews.find(v => v.id === defaultViewId);

  return { savedViews, defaultViewId, saveView, deleteView, setDefault, getDefaultView };
}