// Generic floating window store for Clients, Products, Assets, Contracts, Invoices
// Same pattern as ticketWindowStore

const listeners = new Set();
let windows = []; // [{id, entityType, record, minimised, zIndex, pos}]
let nextZ = 200; // Start higher than ticket windows (100)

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

  // entityType: 'Client' | 'Product' | 'Asset' | 'Contract' | 'Invoice'
  open(entityType, record = null) {
    const id = Date.now() + Math.random();
    nextZ++;
    windows = [...windows, { id, entityType, record, minimised: false, zIndex: nextZ, pos: null }];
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
    nextZ++;
    windows = windows.map(w => w.id === id ? { ...w, minimised: false, zIndex: nextZ } : w);
    notify();
  },

  bringToFront(id) {
    nextZ++;
    windows = windows.map(w => w.id === id ? { ...w, zIndex: nextZ } : w);
    notify();
  },

  setPos(id, pos) {
    windows = windows.map(w => w.id === id ? { ...w, pos } : w);
    // No notify — avoids re-renders on every drag pixel
  },

  updateRecord(id, record) {
    windows = windows.map(w => w.id === id ? { ...w, record } : w);
    notify();
  },
};