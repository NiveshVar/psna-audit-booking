// PSNA Auditorium Booking - frontend entry point
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { BookingProvider } from './context/BookingContext'
import { NotificationProvider } from './context/NotificationContext'
import { registerServiceWorker } from './pwa/registerSW'
import { initInstallPromptCapture } from './pwa/installPrompt'

initInstallPromptCapture()
registerServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <BookingProvider>
        <NotificationProvider>
          <App />
        </NotificationProvider>
      </BookingProvider>
    </BrowserRouter>
  </StrictMode>,
)
