import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

restoreUserPreferences()

// Detect and recover from stale React module cache — guard before any render
if (typeof React?.useState !== 'function') {
  sessionStorage.setItem('stale-cache-detected', 'true');
  console.error('React hooks not available - clearing caches and reloading');
  Promise.all([
    caches.keys().then(names => Promise.all(names.map(name => caches.delete(name)))),
    'serviceWorker' in navigator
      ? navigator.serviceWorker.getRegistrations().then(regs => Promise.all(regs.map(reg => reg.unregister())))
      : Promise.resolve(),
  ]).then(() => window.location.reload(true));
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}