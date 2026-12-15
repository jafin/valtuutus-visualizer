import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { httpTransport, TransportProvider } from './api/transport'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TransportProvider value={httpTransport}>
      <App />
    </TransportProvider>
  </StrictMode>,
)
