import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

async function boot() {
  // Step 1: Unregister stale service workers
  if ('serviceWorker' in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(reg => reg.unregister()));
  }

  // Step 2: Clear ALL caches and reload once if any existed (stale React chunks)
  if ('caches' in window) {
    const names = await caches.keys();
    if (names.length > 0) {
      await Promise.all(names.map(name => caches.delete(name)));
      const alreadyReloaded = sessionStorage.getItem('__cache_cleared');
      if (!alreadyReloaded) {
        sessionStorage.setItem('__cache_cleared', '1');
        window.location.reload();
        return;
      }
    }
  }
  sessionStorage.removeItem('__cache_cleared');

  // Step 3: If React hooks are broken, always force a hard reload (once per session)
  const reactBroken = !React || typeof React.useState !== 'function' || typeof React.useEffect !== 'function';
  if (reactBroken) {
    const alreadyReloaded = sessionStorage.getItem('__react_reload');
    sessionStorage.removeItem('__react_reload');
    if (!alreadyReloaded) {
      sessionStorage.setItem('__react_reload', '1');
      // Also nuke any remaining caches before reloading
      if ('caches' in window) {
        const remaining = await caches.keys();
        await Promise.all(remaining.map(n => caches.delete(n)));
      }
      window.location.href = window.location.href.split('?')[0] + '?_cb=' + Date.now();
      return;
    }
    console.error('React is still null after forced reload — possible duplicate React instance in bundle.');
  } else {
    sessionStorage.removeItem('__react_reload');
  }

  restoreUserPreferences();

  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}

boot();