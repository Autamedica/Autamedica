'use client'

import { useCallback, useEffect, useState } from 'react'
import type { CallSessionBootstrap } from '@autamedica/telemedicine'
import { logger } from '@autamedica/shared'
import { z } from 'zod'
import { fetchApi } from '@/lib/api-client'

interface UseGuestCallSessionResult {
  session: CallSessionBootstrap | null
  loading: boolean
  error: string | null
  retry: () => void
}

const CallSessionBootstrapSchema = z.object({
  callId: z.string().min(1),
  roomId: z.string().min(1),
  user: z.object({
    id: z.string().min(1),
    role: z.string().min(1),
  }).passthrough(),
  permissions: z.object({}).passthrough(),
  mediaPolicy: z.object({}).passthrough(),
  transport: z.object({}).passthrough(),
  waitingRoom: z.object({}).passthrough(),
}).passthrough()

export function normalizeGuestCallError(message: string, language: 'pt' | 'es' = 'es'): string {
  const isPt = language === 'pt'
  switch (message) {
    case 'call_ended':
      return isPt ? 'Esta videochamada já terminou.' : 'Esta videollamada ya terminó.'
    case 'call_canceled':
      return isPt ? 'Esta videochamada foi cancelada.' : 'Esta videollamada fue cancelada.'
    case 'call_declined':
      return isPt ? 'A videochamada foi recusada.' : 'La videollamada fue rechazada.'
    case 'call_not_found':
      return isPt
        ? 'Não encontramos a videochamada. O link pode estar inválido.'
        : 'No se encontró la videollamada. El enlace puede ser inválido.'
    case 'dispatch_not_ready':
      return isPt
        ? 'A sala médica ainda está sendo preparada. Tente novamente em alguns segundos.'
        : 'La sala médica todavía se está preparando. Volvé a intentar en unos segundos.'
    case 'brazil_pharmacy_payment_required':
    case 'pharmacy_payment_required':
      return isPt
        ? 'Confirmando o pagamento da consulta. Tente novamente em instantes.'
        : 'Confirmando el pago de la consulta. Volvé a intentar en unos instantes.'
    case 'guest_calls_unavailable':
      return isPt
        ? 'A videochamada não está disponível no momento. Tente novamente em alguns segundos.'
        : 'Las llamadas de invitado no están disponibles en este momento.'
    case 'invite_already_used':
      return isPt ? 'Este convite já foi utilizado.' : 'Esta invitación ya fue utilizada.'
    case 'invite_expired':
      return isPt ? 'Este convite expirou.' : 'Esta invitación ha expirado.'
    case 'invite_not_found':
      return isPt ? 'O convite não existe ou é inválido.' : 'La invitación no existe o es inválida.'
    default:
      return isPt
        ? 'Não foi possível conectar à videochamada. Tente novamente.'
        : 'No se pudo conectar a la videollamada. Verificá que el enlace sea correcto e intentá nuevamente.'
  }
}

export async function loadGuestCallBootstrap(roomId: string, token: string): Promise<CallSessionBootstrap> {
  const data = await fetchApi<CallSessionBootstrap>(`/api/calls/${encodeURIComponent(roomId)}/bootstrap`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  const parsed = CallSessionBootstrapSchema.safeParse(data)
  if (!parsed.success) {
    throw new Error('invalid_call_session')
  }

  return parsed.data as unknown as CallSessionBootstrap
}

export function useGuestCallSession(
  roomId: string,
  initialToken: string | null,
  inviteId: string | null,
  language: 'pt' | 'es' = 'es',
): UseGuestCallSessionResult {
  const [session, setSession] = useState<CallSessionBootstrap | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchBootstrap = useCallback(async () => {
    if (!roomId || (!initialToken && !inviteId)) {
      setError(language === 'pt' ? 'Link inválido ou expirado.' : 'Enlace inválido o expirado.')
      return
    }

    try {
      setLoading(true)
      setError(null)

      let token = initialToken

      // Flujo de Invitación Opaca (Redeem)
      if (!token && inviteId) {
        const cachedKey = `am_guest_token_${inviteId}`
        const cachedToken = sessionStorage.getItem(cachedKey)
        
        if (cachedToken) {
          token = cachedToken
        } else {
          // Canjear el inviteId por el Token Real WebRTC
          const resp = await fetchApi<{ token: string }>(`/api/calls/${encodeURIComponent(roomId)}/redeem-invite`, {
            method: 'POST',
            body: { invite: inviteId },
          })
          token = resp.token
          sessionStorage.setItem(cachedKey, token) // Guardamos para sobrevivir a refresh
        }
      }

      if (!token) throw new Error('invalid_call_session')

      const data = await loadGuestCallBootstrap(roomId, token)
      setSession(data)
    } catch (err) {
      const message = err instanceof Error ? err.message : (err as { payload?: { error?: { code?: string } } })?.payload?.error?.code || 'unknown'
      // Guest bootstrap failures for 401/403/404 are expected user-facing conditions
      // (invalid link, expired token, already used invite). The fetchApi layer logs
      // them at warn level; here we avoid a second error-level log for the same cause.
      const status = (err as { status?: number } | null)?.status
      const isExpectedClientError = status === 401 || status === 403 || status === 404
      if (isExpectedClientError) {
        logger.warn('[useGuestCallSession] bootstrap/redeem failed', { status, message })
      } else {
        logger.error('[useGuestCallSession] bootstrap/redeem failed', err)
      }
      setError(normalizeGuestCallError(message, language))
    } finally {
      setLoading(false)
    }
  }, [roomId, initialToken, inviteId, language])

  const retry = useCallback(() => {
    void fetchBootstrap()
  }, [fetchBootstrap])

  useEffect(() => {
    void fetchBootstrap()
  }, [fetchBootstrap])

  return { session, loading, error, retry }
}
