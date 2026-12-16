import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { httpTransport, TransportProvider } from './api/transport'
import { createWasmTransport } from './api/wasmTransport'
import '@fontsource-variable/inter/wght.css'
import App from './App'
import './index.css'

const transport = new URLSearchParams(location.search).get('transport') === 'http' ? httpTransport : createWasmTransport()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TransportProvider value={transport}>
      <App />
    </TransportProvider>
  </StrictMode>,
)
