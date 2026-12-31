import React, { Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { env } from '@/config/env'
import { LanguageProvider } from '@/hooks/services/useLanguage'
import { AuthProvider } from '@/stores/AuthContext'
import { ThemeProvider } from '@/stores/ThemeContext'
import { TooltipProvider } from '@/components/atoms/tooltip'
import { Toaster } from '@/components/atoms/sonner'
import { PageSpinner } from '@/components/skeletons'
import '@/i18n'
import './index.css'

// Development only: warns when changed files still have text to translate.
if (env.isDev) void import('@/lib/i18nPendingNotice')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          {/* LanguageProvider sits inside AuthProvider so it can read the
              current user via useAuth() and force English for staff roles. */}
          <LanguageProvider>
            <TooltipProvider>
              <Suspense fallback={<PageSpinner />}>
                <App />
              </Suspense>
              <Toaster />
            </TooltipProvider>
          </LanguageProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
