import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './index.css'
import App from './App'
import {
  clearSearchRouteQueryIfNeeded,
  consumeClientReleaseChange,
} from './lib/releaseBootstrap'
import {
  clearPersistedSearchStates,
  clearSearchResultCaches,
} from './lib/searchResultCache'
import { requestParquetForceRefresh } from './lib/setlistSearchDb/parquetStorage'

if (
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  window.location.protocol === 'http:' &&
  window.location.hostname === 'localhost'
) {
  const redirectedUrl = new URL(window.location.href)
  redirectedUrl.hostname = '127.0.0.1'
  window.location.replace(redirectedUrl.toString())
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  clearSearchResultCaches()
  clearPersistedSearchStates()
  // Localhost checks the parquet manifest on every load, so unchanged data can
  // reuse its cache while a newly generated manifest still invalidates it.
}

if (typeof window !== 'undefined' && consumeClientReleaseChange()) {
  clearSearchResultCaches()
  clearPersistedSearchStates()
  requestParquetForceRefresh()
  clearSearchRouteQueryIfNeeded()
}

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => registration.update())
      .catch((error: unknown) => {
        console.error("service worker registration failed", error)
      })
  })
}
