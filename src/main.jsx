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

  // If React hooks are not available, the module cache is stale — clear and reload
  if (typeof React?.useState !== 'function') {
    const names = await caches.keys();
    await Promise.all(names.map(name => caches.delete(name)));
    window.location.reload(true);
    return;
  }

  restoreUserPreferences();

  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}

boot();