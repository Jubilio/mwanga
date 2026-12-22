import { ui } from './utils/uiTranslation';
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { registerSW } from 'virtual:pwa-register'
import { GoogleOAuthProvider } from '@react-oauth/google'
import './i18n'
import * as Sentry from '@sentry/react'
import { Capacitor } from '@capacitor/core'
import { loadToken } from './utils/authToken'
import { scheduleSplashFallback } from './utils/splash'
import { MotionConfig } from 'framer-motion'
import { applySeasonalIcons } from './utils/seasonalIcon'

// ── Sentry: Monitorização de erros em tempo real ───────────────────────────
// Activo apenas em produção para evitar ruído em desenvolvimento.
if (import.meta.env.PROD && import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.MODE,
    // Captura 20% das sessões para análise de performance (production)
    tracesSampleRate: 0.2,
    // Captura replays de sessão apenas quando há erro
    replaysOnErrorSampleRate: 1.0,
    integrations: [
      Sentry.browserTracingIntegration(),
    ],
    // Ignora erros conhecidos e não accionáveis
    ignoreErrors: [
      'ResizeObserver loop limit exceeded',
      'Non-Error promise rejection captured',
      'NetworkError',
    ],
  });
}

// Register PWA service worker (web only: the Android app ships its files in the APK,
// and a service worker there would keep serving the previous version after an update)
if (!Capacitor.isNativePlatform()) {
  registerSW({ immediate: true })
} else {
  // Remove a worker left by earlier builds that still registered one.
  navigator.serviceWorker?.getRegistrations().then(regs => regs.forEach(r => r.unregister())).catch(() => {})
}

// Favicon com gorro do Pai Natal de 1 de dezembro a 1 de janeiro.
applySeasonalIcons()

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function renderApp() {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <Sentry.ErrorBoundary
        fallback={
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', minHeight: '100vh',
            background: '#040e1f', color: '#e2e8f0', fontFamily: 'Inter, sans-serif',
            gap: '16px', padding: '24px', textAlign: 'center'
          }}>
            <img src="/splash-premium.png" alt="Mwanga" style={{ width: 64, height: 64, borderRadius: 16 }} />
            <h2 style={{ fontSize: '20px', fontWeight: 700, margin: 0 }}>{ui("Algo correu mal")}</h2>
            <p style={{ color: '#94a3b8', fontSize: '14px', margin: 0 }}> {ui("O Mwanga encontrou um erro inesperado. A equipa já foi notificada.")} </p>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: '12px 24px', borderRadius: '12px', border: 'none',
                background: 'linear-gradient(135deg, #0a4d68, #1a8fa8)',
                color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '14px'
              }}
            > {ui("Recarregar")} </button>
          </div>
        }
      >
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
          {/* reducedMotion="user": with the system's reduce-motion setting on, Framer Motion
              skips movement and keeps only fades. */}
          <MotionConfig reducedMotion="user">
            <App />
          </MotionConfig>
        </GoogleOAuthProvider>
      </Sentry.ErrorBoundary>
    </StrictMode>,
  )

  // AppSplash replaces the static native splash with the animated one on first render.
  scheduleSplashFallback()
}

// The Android app reads the session from secure storage before the first render.
loadToken().finally(renderApp)
