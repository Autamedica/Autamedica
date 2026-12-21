'use client'

import { useEffect } from 'react'
import { initClientSentry, installClientErrorListeners } from '@/lib/observability/sentry'

export function SentryInit() {
  useEffect(() => {
    try {
      initClientSentry(window.__ENV, window.__SENTRY_CONTEXT)
      installClientErrorListeners(window.__SENTRY_CONTEXT)
    } catch {
      // App must continue operating even if Sentry is blocked or unavailable.
    }
  }, [])

  return null
}
