import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

restoreUserPreferences()

// Force hard reload if React hooks are broken (stale cache detection)
if (import.meta.env.DEV && window.location.search.includes('hard-reload')) {
  caches.keys().then(names => names.forEach(name => caches.delete(name)));
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(reg => reg.unregister()));
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)