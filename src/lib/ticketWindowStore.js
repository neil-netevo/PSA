// Global store for ticket windows - persists across navigation
// Windows are now just taskbar entries; opening navigates to /tickets/:id

const listeners = new Set();
let windows = []; // [{id, ticket, minimised}]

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

  // Open a ticket — returns the navigate path and adds to taskbar
  open(ticket = null) {
    const id = Date.now() + Math.random();
    windows = [...windows, { id, ticket, minimised: false }];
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

  updateTicket(id, ticket) {
    windows = windows.map(w => w.id === id ? { ...w, ticket } : w);
    notify();
  },

  // Called when navigating to a ticket page to mark it as active
  setActive(ticketId) {
    windows = windows.map(w => w.ticket?.id === ticketId ? { ...w, minimised: false } : w);
    notify();
  },
};