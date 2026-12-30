'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { getBrowserSupabaseClient } from '@/lib/supabase-browser'
import { UnifiedVideoCall, createCallProvider, createCallService, useTurnCredentials } from '@autamedica/telemedicine'
import type { CallStatus } from '@autamedica/telemedicine'
import { AuthProvider, useAuth } from '@autamedica/auth/react'
import type { UserProfile } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import { useCallSession } from '@/hooks/calls/useCallSession'
import { translateCallError } from '@/lib/calls/lib/call-error-messages'
import { persistCallStatusBrowserService } from '@/lib/calls/services/persist-call-status.browser'
import { respondCallBrowserService } from '@/lib/calls/services/respond-call.browser'
import { ApiError } from '@/lib/api-client'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { PatientAttendanceBanner } from './PatientAttendanceBanner'

export interface PatientCallPageProps {
  roomId: string
  locale?: Locale
}

export default function PatientCallPage({ roomId, locale }: PatientCallPageProps) {
  return (
    <AuthProvider onAuthStateChange={() => {}}>
      <PatientCallContent roomId={roomId} locale={locale} />
    </AuthProvider>
  )
}

function PatientCallContent({ roomId, locale }: { roomId: string; locale?: Locale }) {
  const effectiveLocale = resolveClientLocale(locale)
  const callCopy = getClientI18n(effectiveLocale).dict.patientPortal.call
  const { session, profile, loading } = useAuth()
  const [isReady, setIsReady] = useState(false)
  const [isCallAccepted, setIsCallAccepted] = useState(false)
  const remoteEndHandledRef = useRef(false)
  const {
    session: callSession,
    loading: callSessionLoading,
    error: callSessionError,
    refresh: refreshCallSession,
  } = useCallSession(roomId, isReady)

  // Client-side TURN fallback — if bootstrap didn't include TURN, fetch from API
  const { iceServers: clientTurnServers, loading: turnLoading } = useTurnCredentials('/api/patients/turn-credentials')

  const callServiceRef = useRef<ReturnType<typeof createCallService> | null>(null)

  const typedProfile = profile as (UserProfile & { role?: string; email?: string }) | null
  const getCallService = useCallback(() => {
    if (!callServiceRef.current) {
      callServiceRef.current = createCallService(getBrowserSupabaseClient())
    }

    return callServiceRef.current
  }, [])
  const effectiveRole = useMemo(() => {
    if (typeof typedProfile?.role === 'string' && typedProfile.role.length > 0) {
      return typedProfile.role
    }

    const sessionUser = session?.user
    if (typeof sessionUser?.user_metadata?.role === 'string' && sessionUser.user_metadata.role.length > 0) {
      return sessionUser.user_metadata.role
    }

    if (typeof sessionUser?.app_metadata?.role === 'string' && sessionUser.app_metadata.role.length > 0) {
      return sessionUser.app_metadata.role
    }

    return null
  }, [session?.user, typedProfile?.role])

  useEffect(() => {
    if (loading) return

    if (!session) {
      const authOrigin = window.location.origin
      const loginUrl = new URL('/auth/login', authOrigin)
      loginUrl.searchParams.set('portal', 'patients')
      loginUrl.searchParams.set('returnTo', `${window.location.origin}/patients/call/${roomId}`)
      window.location.href = loginUrl.toString()
      return
    }

    if (effectiveRole && effectiveRole !== 'patient') {
      window.location.href = '/'
      return
    }

    setIsReady(true)
  }, [effectiveRole, session, loading, roomId])

  const handleCallEnd = useCallback(() => {
    if (remoteEndHandledRef.current) return
    remoteEndHandledRef.current = true
    logger.info('[PatientCallPage] Call ended, redirecting to dashboard')
    window.location.href = '/dashboard'
  }, [])

  // Auto-accept the call when patient enters the room directly via URL.
  // UnifiedVideoCall autoStart persists "connecting" immediately, and that
  // transition is only valid from "accepted". Gate the room on this request
  // settling: run 52230488012 raced it, got 409 call_not_joinable from
  // ringing, and the 409 handler sent the patient back to the dashboard.
  useEffect(() => {
    if (!callSession?.callId) return
    const callId = callSession.callId
    let cancelled = false
    setIsCallAccepted(false)

    const accept = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await respondCallBrowserService.respond({ callId, action: 'accept' })
          if (!cancelled) setIsCallAccepted(true)
          return
        } catch (err: unknown) {
          if (err instanceof ApiError && err.status === 409) {
            logger.warn('[PatientCallPage] Call no longer accepting patients, redirecting', { code: err.message })
            window.location.href = '/dashboard?callEnded=1'
            return
          }
          logger.warn('[PatientCallPage] Auto-accept failed, retrying', err)
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
      }
      // Preserve the previous best-effort behavior after retries instead of
      // leaving the patient on the preparing screen forever.
      if (!cancelled) setIsCallAccepted(true)
    }

    void accept()
    return () => { cancelled = true }
  }, [callSession?.callId])

  // The doctor hangup persists "ended" and disconnects from the SFU, but
  // user-left alone only clears the remote tile: the patient stayed in the
  // room (run 52230488012, initial attempt). Watch the persisted call state
  // and leave when it turns terminal. Poll through the authenticated API:
  // reading `calls` directly from the browser depends on a Supabase session
  // on this origin, and runs 52235487345/52236469908 showed that path never
  // delivered the terminal state to the patient portal.
  useEffect(() => {
    if (!callSession?.callId || !isCallAccepted) return
    const callId = callSession.callId
    const service = getCallService()
    const terminal = new Set(['ended', 'canceled', 'declined'])
    const check = (status?: string | null) => {
      if (status && terminal.has(status)) handleCallEnd()
    }
    const unsubscribe = service.subscribeToCall(callId, (call) => check(call.status))
    const poll = window.setInterval(() => {
      persistCallStatusBrowserService.getStatus(callId)
        .then((call) => check(call.status))
        .catch((err: unknown) => logger.warn('[PatientCallPage] Remote-end poll failed', err))
    }, 3000)
    return () => {
      unsubscribe()
      window.clearInterval(poll)
    }
  }, [callSession?.callId, getCallService, handleCallEnd, isCallAccepted])

  const handlePersistCallStatus = useCallback(
    async (status: CallStatus, reason?: string) => {
      if (!callSession) {
        return
      }

      if (status !== 'connecting' && status !== 'connected' && status !== 'ended') {
        return
      }

      try {
        await persistCallStatusBrowserService.persist(callSession.callId, {
          status,
          ...(reason ? { reason } : {}),
        })
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          // Call was terminated remotely (canceled/ended) – stop the video session
          logger.warn('[PatientCallPage] Call no longer joinable, ending session', { status, code: err.message })
          handleCallEnd()
          return
        }
        // Network errors (ERR_NETWORK_CHANGED, etc.) are transient — log and continue
        logger.warn('[PatientCallPage] Failed to persist call status (transient?)', { status, error: err })
      }
    },
    [callSession, handleCallEnd]
  )

  const { userId, userName } = useMemo(() => {
    if (session && typedProfile) {
      return {
        userId: (session as { user: { id: string } }).user.id,
        userName: typedProfile.firstName && typedProfile.lastName
          ? `${typedProfile.firstName} ${typedProfile.lastName}`
          : 'Paciente'
      }
    }
    return { userId: '', userName: 'Paciente' }
  }, [session, typedProfile])

  // Must be before any early return — Rules of Hooks
  // Stabilize provider: only recreate if callId or runtime changes
  // IMPORTANT: Wait for turnLoading to be false to avoid destroying connection immediately after start
  const callProvider = useMemo(
    () => {
      if (!callSession || turnLoading) return null;
      return createCallProvider({
        bootstrap: callSession,
        supabase: getBrowserSupabaseClient(),
        iceServersOverride: clientTurnServers ?? undefined,
      });
    },
    [callSession?.callId, callSession?.runtime, turnLoading, clientTurnServers],
  )

  if (callSessionError) {
    const errorInfo = translateCallError(callSessionError, undefined, effectiveLocale)
    return (
      <div className="flex min-h-screen items-center justify-center bg-am-surface-900 px-4">
        <motion.div
          className="w-full max-w-md rounded-3xl border border-am-surface-700/50 bg-am-surface-900/[0.04] p-8 text-center shadow-2xl backdrop-blur"
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 14 }}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-am-surface-300">
            {callCopy.eyebrow}
          </p>
          <motion.div
            className="mx-auto mb-4 mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-red-500/20"
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', delay: 0.2 }}
          >
            <svg className="h-7 w-7 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-1.333-2.694-1.333-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </motion.div>
          <h1 className="text-xl font-semibold text-white">{errorInfo.title}</h1>
          <p className="mt-3 text-sm text-slate-300">{errorInfo.description}</p>
          {errorInfo.retryHint && (
            <p className="mt-2 text-sm text-amber-400">{errorInfo.retryHint}</p>
          )}
          <div className="mt-6 flex flex-col gap-3">
            <motion.button
              type="button"
              onClick={() => void refreshCallSession()}
              className="rounded-2xl bg-am-primary-600 px-4 py-3 text-sm font-semibold text-white hover:bg-am-primary-500"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
            >
              {callCopy.retryBtn}
            </motion.button>
            <motion.button
              type="button"
              onClick={() => { window.location.href = '/patients' }}
              className="rounded-2xl border border-am-surface-700/50 px-4 py-3 text-sm font-semibold text-slate-200 hover:bg-am-surface-900/5"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
            >
              {callCopy.backToPanel}
            </motion.button>
          </div>
        </motion.div>
      </div>
    )
  }

  if (loading || !isReady || callSessionLoading || !callSession || !isCallAccepted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-am-surface-900 px-4">
        <motion.div
          className="w-full max-w-md rounded-3xl border border-am-surface-700/50 bg-am-surface-900/[0.04] p-8 text-center shadow-2xl backdrop-blur"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 120, damping: 14 }}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-am-surface-300">
            {callCopy.eyebrow}
          </p>
          <motion.div
            className="mx-auto mb-4 mt-5 h-12 w-12 rounded-full border-b-2 border-am-primary-500"
            animate={{ rotate: 360 }}
            transition={{ duration: 1.5, repeat: Infinity, ease: 'linear' }}
          />
          <h1 className="text-xl font-semibold text-white">{callCopy.preparingTitle}</h1>
          <p className="mt-3 text-sm text-slate-300">
            {callCopy.preparingDesc}
          </p>
        </motion.div>
      </div>
    )
  }

  if (!callProvider) return null

  return (
    <>
      <PatientAttendanceBanner
        appointmentId={callSession.appointmentId}
        locale={effectiveLocale}
        onLeave={handleCallEnd}
      />
      <UnifiedVideoCall
        provider={callProvider}
        roomId={callSession.roomId}
        callId={callSession.callId}
        userId={callSession.user.id || userId}
        userType={callSession.user.role}
        userName={callSession.user.displayName || userName}
        iceServers={clientTurnServers ?? callSession.transport.iceServers}
        theme="patient"
        onCallEnd={handleCallEnd}
        persistCallStatus={handlePersistCallStatus}
        callService={getCallService()}
        autoStart
        runtime={callSession.runtime}
        className="h-screen"
      />
    </>
  )
}
