import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ConvexAuthProvider } from '@convex-dev/auth/react'
import { registerSW } from 'virtual:pwa-register'
import '@fontsource-variable/archivo'
import '@fontsource/archivo-black'
import '@fontsource/lexend/latin-800.css'
import { api } from '../convex/_generated/api'
import './i18n'
import './index.css'
import App from './App'
import { convex } from './lib/convex'
import { whenNoUploads } from './lib/uploads'

// An installed PWA resumed from the background never re-navigates, so the browser
// would not look for a new deploy on its own. Check on resume and once a day;
// with autoUpdate, a new service worker takes over and the page reloads itself.
registerSW({
  immediate: true,
  // Not while a client's video is being sent, or waits to be: it would be lost. Then at a quiet moment.
  onNeedReload: () => whenNoUploads(() => window.location.reload()),
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return
    const check = () => registration.update()
    setInterval(check, 24 * 60 * 60 * 1000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {convex ? (
      <ConvexAuthProvider
        client={convex}
        api={{
          refreshSession: api.auth.refreshSession,
          signOut: api.auth.signOut,
          isAuthenticated: api.auth.isAuthenticated,
        }}
      >
        <App online />
      </ConvexAuthProvider>
    ) : (
      <App online={false} />
    )}
  </StrictMode>,
)
