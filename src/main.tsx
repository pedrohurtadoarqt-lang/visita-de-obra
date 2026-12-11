import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import './lib/install'
import App from './App.tsx'
import { restoreSettings } from './lib/settings'

registerSW({ immediate: true })

// Sin StrictMode: el doble montaje en desarrollo abriría dos grabaciones.
restoreSettings().finally(() => createRoot(document.getElementById('root')!).render(<App />))
