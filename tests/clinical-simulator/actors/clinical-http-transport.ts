import { assertOperationAllowed } from '../engine/safety-guard'
import type { CountryCode, SimulatorConfig } from '../fixtures/config'

export interface ClinicalHttpResponse {
  readonly ok: boolean
  readonly status: number
  json(): Promise<unknown>
}

export type ClinicalHttpFetchLike = (
  _url: string,
  _init?: {
    method?: string
    headers?: Record<string, string>
    body?: string
    signal?: AbortSignal
  },
) => Promise<ClinicalHttpResponse>

export interface DispatchRequestPayload {
  readonly careCountry: CountryCode
  readonly patientDni?: string
  readonly patientCpf?: string
  readonly patientGenderCode?: 'F' | 'M' | 'X'
  readonly lgpdConsent?: boolean
  readonly telemedicineConsent?: boolean
  readonly patientPhone: string
  readonly patientName: string
  readonly referralCode?: string
  readonly qrSourceCode?: string
  readonly symptomSummary: string
  readonly actorEmail: string
  readonly bearerToken?: string
  readonly cookieHeader?: string
}

export interface DispatchRequestHttpResult {
  readonly ok: boolean
  readonly status: number
  readonly requestId: string | null
  readonly recoveryToken: string | null
  readonly error?: string
}

export interface DispatchClaimHttpResult {
  readonly ok: boolean
  readonly status: number
  readonly code: 'CLAIMED' | 'CONFLICT' | 'ERROR'
  readonly roomId: string | null
  readonly error?: string
}

export interface QueueRecoveryHttpResult {
  readonly ok: boolean
  readonly status: number
  readonly requestId: string | null
  readonly preservedStatus: string | null
  readonly error?: string
}

/**
 * Authenticated HTTP transport targeting AutaMedica's real Astro/Cloudflare API routes:
 * - POST /api/pharmacy/dispatch/request
 * - POST /api/pharmacy/dispatch/claim
 * - POST /api/pharmacy/dispatch/recover-queue
 *
 * Active only when `executionMode` is not `dry-run` AND `liveHttpEnabled` is true
 * (or a custom `fetchImpl` is injected for contract tests). Always enforces
 * `assertOperationAllowed` before issuing any write request.
 */
export class ClinicalHttpTransport {
  readonly enabled: boolean
  private readonly config: SimulatorConfig
  private readonly correlationHeaders: Record<string, string>
  private readonly fetchImpl: ClinicalHttpFetchLike
  private readonly timeoutMs: number

  constructor(
    config: SimulatorConfig,
    correlationHeaders: Record<string, string>,
    options?: {
      readonly enabled?: boolean
      readonly fetchImpl?: ClinicalHttpFetchLike
      readonly timeoutMs?: number
    },
  ) {
    this.config = config
    this.correlationHeaders = correlationHeaders
    this.enabled =
      options?.enabled ??
      (config.executionMode === 'local-full' || config.executionMode === 'staging-full')
    this.fetchImpl = options?.fetchImpl ?? (globalThis.fetch as unknown as ClinicalHttpFetchLike)
    this.timeoutMs = options?.timeoutMs ?? 15_000
  }

  private async postJson(
    baseUrl: string,
    path: string,
    body: Record<string, unknown>,
    auth?: { readonly bearerToken?: string; readonly cookieHeader?: string },
  ): Promise<{ readonly ok: boolean; readonly status: number; readonly data: Record<string, unknown> }> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...this.correlationHeaders,
        ...(auth?.bearerToken ? { Authorization: `Bearer ${auth.bearerToken}` } : {}),
        ...(auth?.cookieHeader ? { Cookie: auth.cookieHeader } : {}),
      }
      const response = await this.fetchImpl(`${baseUrl.replace(/\/+$/, '')}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const raw = await response.json().catch(() => ({}))
      const data =
        raw !== null && typeof raw === 'object' && !Array.isArray(raw)
          ? (raw as Record<string, unknown>)
          : {}
      return { ok: response.ok, status: response.status, data }
    } finally {
      clearTimeout(timer)
    }
  }

  async createDispatchRequest(input: DispatchRequestPayload): Promise<DispatchRequestHttpResult> {
    assertOperationAllowed(this.config, 'enqueue_consultation', {
      actorEmail: input.actorEmail,
    })

    const payload: Record<string, unknown> = {
      careCountry: input.careCountry,
      patientPhone: input.patientPhone,
      patientName: input.patientName,
      symptomSummary: input.symptomSummary,
      tier: 'general',
      ...(input.careCountry === 'AR'
        ? {
            patientDni: input.patientDni ?? '',
            patientGenderCode: input.patientGenderCode ?? 'M',
          }
        : {
            patientCpf: input.patientCpf ?? '',
            lgpdConsent: input.lgpdConsent ?? true,
            telemedicineConsent: input.telemedicineConsent ?? true,
          }),
      ...(input.referralCode ? { referralCode: input.referralCode } : {}),
      ...(input.qrSourceCode ? { qrSourceCode: input.qrSourceCode } : {}),
    }

    const res = await this.postJson(
      this.config.endpoints.patientsUrl,
      '/api/pharmacy/dispatch/request',
      payload,
      {
        ...(input.bearerToken ? { bearerToken: input.bearerToken } : {}),
        ...(input.cookieHeader ? { cookieHeader: input.cookieHeader } : {}),
      },
    )

    const inner = (res.data.data ?? res.data) as Record<string, unknown>
    const requestId =
      typeof inner.requestId === 'string'
        ? inner.requestId
        : typeof inner.id === 'string'
          ? inner.id
          : null
    const recoveryToken =
      typeof inner.recoveryToken === 'string'
        ? inner.recoveryToken
        : typeof inner.queueRecoveryToken === 'string'
          ? inner.queueRecoveryToken
          : null

    return {
      ok: res.ok && Boolean(requestId),
      status: res.status,
      requestId,
      recoveryToken,
      ...(res.ok ? {} : { error: String(res.data.error ?? `HTTP ${res.status}`) }),
    }
  }

  async claimDispatchRequest(input: {
    readonly requestId: string
    readonly actorEmail: string
    readonly cookieHeader?: string
    readonly bearerToken?: string
  }): Promise<DispatchClaimHttpResult> {
    assertOperationAllowed(this.config, 'claim_consultation', {
      actorEmail: input.actorEmail,
    })

    const res = await this.postJson(
      this.config.endpoints.doctorsUrl,
      '/api/pharmacy/dispatch/claim',
      { requestId: input.requestId },
      {
        ...(input.bearerToken ? { bearerToken: input.bearerToken } : {}),
        ...(input.cookieHeader ? { cookieHeader: input.cookieHeader } : {}),
      },
    )

    const inner = (res.data.data ?? res.data) as Record<string, unknown>
    const roomId =
      typeof inner.cloudflare_room_id === 'string'
        ? inner.cloudflare_room_id
        : typeof inner.roomId === 'string'
          ? inner.roomId
          : null

    if (res.status === 409) {
      return { ok: false, status: 409, code: 'CONFLICT', roomId }
    }

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        code: 'ERROR',
        roomId: null,
        error: String(res.data.error ?? `HTTP ${res.status}`),
      }
    }

    return { ok: true, status: res.status, code: 'CLAIMED', roomId }
  }

  async recoverQueueSession(input: {
    readonly document: string
    readonly phone: string
    readonly country: CountryCode
  }): Promise<QueueRecoveryHttpResult> {
    assertOperationAllowed(this.config, 'read_only_probe')

    const res = await this.postJson(
      this.config.endpoints.patientsUrl,
      '/api/pharmacy/dispatch/recover-queue',
      {
        document: input.document,
        phone: input.phone,
        careCountry: input.country,
      },
    )

    const inner = (res.data.data ?? res.data) as Record<string, unknown>
    const requestId =
      typeof inner.requestId === 'string'
        ? inner.requestId
        : typeof inner.request_id === 'string'
          ? inner.request_id
          : null
    const preservedStatus = typeof inner.status === 'string' ? inner.status : null

    return {
      ok: res.ok && Boolean(requestId),
      status: res.status,
      requestId,
      preservedStatus,
      ...(res.ok ? {} : { error: String(res.data.error ?? `HTTP ${res.status}`) }),
    }
  }
}
