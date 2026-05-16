// Simple pub/sub store for chat dock state
let docked = false;
const listeners = new Set();

export const chatStore = {
  isDocked: () => docked,
  setDocked: (val) => {
    docked = val;
    listeners.forEach(fn => fn(val));
  },
  subscribe: (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};