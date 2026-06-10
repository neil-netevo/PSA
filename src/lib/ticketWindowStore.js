// Global store for ticket windows - persists across navigation and login sessions
// Windows are now just taskbar entries; opening navigates to /tickets/:id

const listeners = new Set();

function getStorageKey() {
  try {
    const raw = localStorage.getItem('base44_current_user');
    const userId = raw ? JSON.parse(raw)?.id : 'guest';
    return `taskbar_tickets_${userId || 'guest'}`;
  } catch {
    return 'taskbar_tickets_guest';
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
    // Only persist the essential fields (not draft notes — those are ephemeral)
    const toSave = wins.map(w => ({
      id: w.id,
      ticket: w.ticket,
      minimised: true, // always restore as minimised
    }));
    localStorage.setItem(getStorageKey(), JSON.stringify(toSave));
  } catch {}
}

let windows = loadFromStorage();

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

  // Call this after user info is available so the correct storage key is used
  rehydrate() {
    windows = loadFromStorage();
    notify();
  },

  // Open a ticket — returns the navigate path and adds to taskbar
  open(ticket = null) {
    const id = Date.now() + Math.random();
    windows = [...windows, { id, ticket, minimised: false, draftNote: "" }];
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
    windows = windows.map(w => w.id === id ? { ...w, minimised: false } : w);
    saveToStorage(windows);
    notify();
  },

  updateTicket(id, ticket) {
    windows = windows.map(w => w.id === id ? { ...w, ticket } : w);
    saveToStorage(windows);
    notify();
  },

  saveDraftNote(ticketId, draft) {
    windows = windows.map(w => w.ticket?.id === ticketId ? { ...w, draftNote: draft } : w);
    // draft notes are not persisted to storage — ephemeral only
  },

  getDraftNote(ticketId) {
    const win = windows.find(w => w.ticket?.id === ticketId);
    return win?.draftNote || "";
  },

  // Called when navigating to a ticket page to mark it as active
  setActive(ticketId) {
    windows = windows.map(w => w.ticket?.id === ticketId ? { ...w, minimised: false } : w);
    saveToStorage(windows);
    notify();
  },
};