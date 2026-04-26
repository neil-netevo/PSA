// Global store for ticket windows - persists across navigation
// Uses a simple event-emitter pattern so any component can subscribe

const listeners = new Set();
let windows = []; // [{id, ticket, minimised, zIndex, pos}]
let nextZ = 100;

function notify() {
  listeners.forEach(fn => fn([...windows]));
}

export const ticketWindowStore = {
  subscribe(fn) {
    listeners.add(fn);
    fn([...windows]);
    return () => listeners.delete(fn);
  },

  getWindows() {
    return [...windows];
  },

  open(ticket = null) {
    const id = Date.now() + Math.random();
    nextZ++;
    windows = [...windows, { id, ticket, minimised: false, zIndex: nextZ, pos: null }];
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
    // Don't notify — we don't want re-renders on every drag pixel
  },

  updateTicket(id, ticket) {
    windows = windows.map(w => w.id === id ? { ...w, ticket } : w);
    notify();
  },
};