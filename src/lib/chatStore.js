// Simple pub/sub store for chat dock + minimised state
let docked = false;
let minimised = true;
const listeners = new Set();

const notify = () => listeners.forEach(fn => fn({ docked, minimised }));

export const chatStore = {
  isDocked: () => docked,
  isMinimised: () => minimised,
  setDocked: (val) => { docked = val; notify(); },
  setMinimised: (val) => { minimised = val; notify(); },
  subscribe: (fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};