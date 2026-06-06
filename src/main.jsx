import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

async function boot() {
  // Unregister any stale service workers first (they can cache old React chunks)
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(reg => reg.unregister()));
  }

  // Always clear ALL caches to prevent stale React module issues
  if ('caches' in window) {
    const names = await caches.keys();
    await Promise.all(names.map(name => caches.delete(name)));
  }

  // If React or its hooks are not available, the module cache is stale — hard reload once
  const reactBroken = !React || typeof React.useState !== 'function' || typeof React.useEffect !== 'function';
  if (reactBroken) {
    const alreadyReloaded = sessionStorage.getItem('__react_reload');
    if (!alreadyReloaded) {
      sessionStorage.setItem('__react_reload', '1');
      // Force bypass cache on reload
      window.location.href = window.location.href.split('?')[0] + '?_cb=' + Date.now();
      return;
    }
    // If still broken after reload, clear the flag and log — don't infinite loop
    sessionStorage.removeItem('__react_reload');
    console.error('React is still broken after forced reload. Possible duplicate React instance.');
  } else {
    sessionStorage.removeItem('__react_reload');
  }

  restoreUserPreferences();

  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}

boot();