import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

async function boot() {
  // Last-resort: if React hooks are still broken despite cache clearing in index.html, force a hard reload
  const reactBroken = !React || typeof React.useState !== 'function' || typeof React.useEffect !== 'function';
  if (reactBroken) {
    const attempts = parseInt(sessionStorage.getItem('__react_reload_attempts') || '0', 10);
    if (attempts < 2) {
      sessionStorage.setItem('__react_reload_attempts', String(attempts + 1));
      if ('caches' in window) {
        const names = await caches.keys().catch(() => []);
        await Promise.all(names.map(n => caches.delete(n))).catch(() => {});
      }
      window.location.href = window.location.href.split('?')[0] + '?_cb=' + Date.now();
      return;
    }
    sessionStorage.removeItem('__react_reload_attempts');
    document.getElementById('root').innerHTML =
      '<div style="display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;color:#64748b;">' +
      '<div style="text-align:center"><p style="font-size:18px;margin-bottom:12px;">Something went wrong loading the app.</p>' +
      '<button onclick="sessionStorage.clear();caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k)))).finally(()=>{window.location.href=window.location.href.split(\'?\')[0]+\'?_cb=\'+Date.now()})" ' +
      'style="padding:10px 20px;background:#1d4ed8;color:white;border:none;border-radius:6px;cursor:pointer;font-size:14px;">' +
      'Reload App</button></div></div>';
    return;
  }
  sessionStorage.removeItem('__react_reload_attempts');

  restoreUserPreferences();

  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}

boot();