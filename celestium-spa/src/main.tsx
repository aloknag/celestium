import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App.tsx'

// registerType is 'autoUpdate': a new service worker takes over on its own, but nothing reloaded the page it took over
// from, so the first visit after a deploy kept showing the old app. This registers through workbox-window, which
// reloads once when the update takes control.
registerSW()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
