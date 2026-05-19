import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

restoreUserPreferences()

// Detect and recover from stale React module cache
if (typeof React?.useState !== 'function') {
  sessionStorage.setItem('stale-cache-detected', 'true');
  console.error('React hooks not available - clearing caches and reloading');
  caches.keys().then(names => names.forEach(name => caches.delete(name)));
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(reg => reg.unregister()));
  }
  window.location.reload(true);
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)