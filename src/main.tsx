import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './app/App'
import { consumeAuthHash } from './lib/authHash'
import { reloadFresh } from './lib/reload'

// Every deploy replaces the hashed JS chunks. A tab still running the previous bundle fails to load
// a lazy route ("Failed to fetch dynamically imported module"); reload once to pick up the new build.
const CHUNK_RELOAD_KEY = 'krisna:chunk-reload-at'
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) ?? 0)
  if (Date.now() - last < 30_000) return
  sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
  event.preventDefault()
  reloadFresh()
})

void consumeAuthHash().finally(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
})
