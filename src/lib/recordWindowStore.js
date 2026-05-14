// Global store for record windows - supports multiple entity types
// Windows are shown in the taskbar; opening navigates to the detail view

const listeners = new Set();
let windows = []; // [{id, entityName, record, minimised}]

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

  // Open a record — returns the navigate path and adds to taskbar
  open(entityName, record = null) {
    const id = Date.now() + Math.random();
    windows = [...windows, { id, entityName, record, minimised: false }];
    notify();
    return id;
  },

  close(id) {
    windows = windows.filter(w => w.id !== id);
    notify();
  },

  minimize(id) {
    windows = windows.map(w => w.id === id ? { ...w, minimised: true } : w);
    notify();
  },

  restore(id) {
    windows = windows.map(w => w.id === id ? { ...w, minimised: false } : w);
    notify();
  },

  updateRecord(id, record) {
    windows = windows.map(w => w.id === id ? { ...w, record } : w);
    notify();
  },

  // Called when navigating to a record page to mark it as active
  setActive(entityName, recordId) {
    windows = windows.map(w => w.entityName === entityName && w.record?.id === recordId ? { ...w, minimised: false } : w);
    notify();
  },
};