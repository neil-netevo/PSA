import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'
import { restoreUserPreferences } from '@/components/settings/UserProfileSettings'

restoreUserPreferences()

ReactDOM.createRoot(document.getElementById('root')).render(
  <App />
)