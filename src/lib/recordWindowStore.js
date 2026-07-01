// Global store for record windows - supports multiple entity types
// Windows are shown in the taskbar; opening navigates to the detail view

const listeners = new Set();

function getStorageKey() {
  try {
    const raw = localStorage.getItem('base44_current_user');
    const userId = raw ? JSON.parse(raw)?.id : 'guest';
    return `taskbar_records_${userId || 'guest'}`;
  } catch {
    return 'taskbar_records_guest';
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem(getStorageKey());
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveToStorage(wins) {
  try {
    // Always restore as minimised so the taskbar isn't overwhelming on login
    const toSave = wins.map(w => ({
      id: w.id,
      entityName: w.entityName,
      record: w.record,
      minimised: true,
      pulsing: false, // never persist pulse — fresh sessions are calm
    }));
    localStorage.setItem(getStorageKey(), JSON.stringify(toSave));
  } catch {}
}

let windows = loadFromStorage();

function notify() {
  listeners.forEach(fn => fn([...windows]));
}

export const recordWindowStore = {
  subscribe(fn) {
    listeners.add(fn);
    fn([...windows]);
    return () => listeners.delete(fn);
  },

  getWindows() {
    return [...windows];
  },

  // Call this after user info is available so the correct storage key is used
  rehydrate() {
    windows = loadFromStorage();
    notify();
  },

  // Open a record — returns window id. Prevents duplicates for same entity+recordId
  open(entityName, record = null, { minimised = false, pulsing = false } = {}) {
    // Check if this record is already open
    const existing = windows.find(w =>
      w.entityName === entityName &&
      w.record?.id === record?.id
    );
    if (existing) {
      // If requesting a pulse on an already-open window, apply it
      windows = windows.map(w => w.id === existing.id ? {
        ...w,
        minimised: minimised !== undefined ? minimised : w.minimised,
        pulsing: pulsing ? true : w.pulsing,
      } : w);
      saveToStorage(windows);
      notify();
      return existing.id;
    }

    const id = Date.now() + Math.random();
    windows = [...windows, { id, entityName, record, minimised, pulsing }];
    saveToStorage(windows);
    notify();
    return id;
  },

  close(id) {
    windows = windows.filter(w => w.id !== id);
    saveToStorage(windows);
    notify();
  },

  minimize(id) {
    windows = windows.map(w => w.id === id ? { ...w, minimised: true } : w);
    saveToStorage(windows);
    notify();
  },

  restore(id) {
    // Restoring also clears the pulse — user has seen it
    windows = windows.map(w => w.id === id ? { ...w, minimised: false, pulsing: false } : w);
    saveToStorage(windows);
    notify();
  },

  clearPulse(id) {
    windows = windows.map(w => w.id === id ? { ...w, pulsing: false } : w);
    saveToStorage(windows);
    notify();
  },

  // Minimize the most recently added window (used right after open())
  minimizeLatest() {
    if (windows.length === 0) return;
    windows = windows.map((w, idx) => idx === windows.length - 1 ? { ...w, minimised: true } : w);
    saveToStorage(windows);
    notify();
  },

  updateRecord(id, record) {
    windows = windows.map(w => w.id === id ? { ...w, record } : w);
    saveToStorage(windows);
    notify();
  },

  // Called when navigating to a record page to mark it as active
  setActive(entityName, recordId) {
    windows = windows.map(w => w.entityName === entityName && w.record?.id === recordId ? { ...w, minimised: false } : w);
    saveToStorage(windows);
    notify();
  },
};