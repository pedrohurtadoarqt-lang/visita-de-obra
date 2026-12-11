import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import './lib/install'
import App from './App.tsx'

registerSW({ immediate: true })

// Sin StrictMode: el doble montaje en desarrollo abriría dos grabaciones.
createRoot(document.getElementById('root')!).render(<App />)
