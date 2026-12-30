import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  isEssentialTransactionalType,
  resolveProviderRoute,
} from '@/lib/email/email-observability'
import { renderEmailTemplateByType } from '@/lib/email/email-templates-catalog'
import {
  buildWalletReceiptCode,
  buildWalletReceiptDedupeKey,
  buildWalletReceiptEmailJobPayload,
  classifyWalletReceiptOrigin,
  enqueueWalletMovementReceiptIdempotent,
  getWalletReceiptDeliveryByLedgerId,
  resolveWalletReceiptDeliveryStatus,
} from './wallet-receipt-email.service'

const FORBIDDEN_COPY_TERMS = [
  /webhook/i,
  /\bfalla\b/i,
  /\berror\b/i,
  /\bbug\b/i,
  /culpa/i,
  /incidente/i,
  /mercadopago/i,
]

describe('wallet-receipt-email.service & templates (Ref #1428)', () => {
  it('classifies every credit_grant origin (unattended appointment, topup, admin, dispatch) and credit_reversal cleanly', () => {
    expect(
      classifyWalletReceiptOrigin({
        kind: 'credit_grant',
        ref: 'unattended_appointment_wallet_credit:pay-1',
      }),
    ).toBe('unattended_appointment')

    expect(
      classifyWalletReceiptOrigin({
        kind: 'credit_grant',
        ref: 'wallet_topup:123456789',
        metadataSource: 'mercadopago_topup',
      }),
    ).toBe('wallet_topup')

    expect(
      classifyWalletReceiptOrigin({
        kind: 'credit_grant',
        ref: 'patient_credit:pat-1:manual:500000:ajuste',
        metadataSource: 'admin_credit',
      }),
    ).toBe('admin_credit')

    expect(
      classifyWalletReceiptOrigin({
        kind: 'credit_grant',
        ref: 'unattended_dispatch_wallet_credit:dp-1',
      }),
    ).toBe('unattended_dispatch')

    expect(
      classifyWalletReceiptOrigin({
        kind: 'credit_reversal',
        ref: 'unattended_appointment_wallet_reversal:pay-1',
        metadataSource: 'unattended_appointment_psp_reversal',
      }),
    ).toBe('external_refund_reversal')
  })

  it('renders sober ES (ARS/ART) and PT (BRL/BRT) receipts for unattended credit, topup, admin, and reversal without fault/webhook leaks', () => {
    const cases = [
      {
        label: 'AR unattended appointment',
        kind: 'credit_grant' as const,
        ref: 'unattended_appointment_wallet_credit:pay-ar',
        currency: 'ARS' as const,
        amountCents: 2000000,
        balanceAfterCents: 2500000,
        expectedSnippet: 'Consulta programada no realizada',
        expectedTz: 'Hora de Argentina (ART)',
      },
      {
        label: 'BR wallet topup',
        kind: 'credit_grant' as const,
        ref: 'wallet_topup:99887766',
        currency: 'BRL' as const,
        amountCents: 7900,
        balanceAfterCents: 7900,
        expectedSnippet: 'Recarga de saldo na carteira',
        expectedTz: 'Horário de Brasília (BRT)',
      },
      {
        label: 'AR admin credit',
        kind: 'credit_grant' as const,
        ref: 'admin_wallet_credit:manual:001',
        currency: 'ARS' as const,
        amountCents: 500000,
        balanceAfterCents: 2500000,
        expectedSnippet: 'Acreditación de saldo en tu billetera AutaMedica',
        expectedTz: 'Hora de Argentina (ART)',
      },
      {
        label: 'AR credit reversal',
        kind: 'credit_reversal' as const,
        ref: 'unattended_appointment_wallet_reversal:pay-ar',
        currency: 'ARS' as const,
        amountCents: 2000000,
        balanceAfterCents: 0,
        expectedSnippet: 'devolución procesada en tu medio de pago original',
        expectedTz: 'Hora de Argentina (ART)',
      },
      {
        label: 'BR credit reversal',
        kind: 'credit_reversal' as const,
        ref: 'unattended_appointment_wallet_reversal:pay-br',
        currency: 'BRL' as const,
        amountCents: 7900,
        balanceAfterCents: 0,
        expectedSnippet: 'estorno processado no seu meio de pagamento original',
        expectedTz: 'Horário de Brasília (BRT)',
      },
    ]

    for (const c of cases) {
      const payload = buildWalletReceiptEmailJobPayload({
        ledgerId: 'a1b2c3d4-0000-4000-8000-000000000001',
        patientId: 'pat-0001',
        userId: 'usr-0001',
        appointmentId: null,
        recipientEmail: 'paciente@dominio-real.com',
        recipientName: 'Paciente Ficticio',
        kind: c.kind,
        amountCents: c.amountCents,
        balanceAfterCents: c.balanceAfterCents,
        currency: c.currency,
        ref: c.ref,
        occurredAt: '2026-12-29T18:30:00.000Z',
        expiresAt: null,
      })

      expect(isEssentialTransactionalType(payload.job_type)).toBe(true)
      const route = resolveProviderRoute(payload.job_type, { brevo: true, resend: true })
      expect(route.primary).toBe('brevo')
      expect(route.fallback).toBe('resend')

      const rendered = renderEmailTemplateByType({
        jobType: payload.job_type,
        locale: payload.template_data.locale,
        country: payload.template_data.country,
        recipientName: payload.recipient_name,
        templateData: payload.template_data,
      })

      expect(rendered.html).toContain(c.expectedSnippet)
      expect(rendered.html).toContain(c.expectedTz)
      expect(rendered.html).toContain(payload.template_data.receipt_code)
      expect(rendered.html).toContain('soporte@autamedica.com')
      expect(rendered.html).toContain('https://patients.autamedica.com/patients/payments')
      expect(rendered.html).not.toContain('/unsubscribe')
      expect(rendered.text).not.toContain('/unsubscribe')
      expect(rendered.html).not.toContain('undefined')
      expect(rendered.html).not.toContain('NaN')

      for (const forbidden of FORBIDDEN_COPY_TERMS) {
        expect(rendered.subject, `${c.label} subject matched ${forbidden}`).not.toMatch(forbidden)
        expect(rendered.text, `${c.label} text matched ${forbidden}`).not.toMatch(forbidden)
      }
    }
  })

  it('enforces idempotency per ledger movement (retries do not duplicate emails) and degrades safely pre-migration', async () => {
    const insertedKeys = new Set<string>()
    const insert = vi.fn(async (row: Record<string, unknown>) => {
      const key = String(row.dedupe_key)
      if (insertedKeys.has(key)) {
        return { error: { code: '23505', message: 'duplicate key value violates unique constraint' } }
      }
      insertedKeys.add(key)
      return { error: null }
    })

    const admin = {
      schema: () => ({ from: () => ({ insert }) }),
    } as unknown as SupabaseClient

    const input = {
      ledgerId: '11223344-5566-4777-8888-999900001111',
      patientId: 'pat-1',
      recipientEmail: 'paciente@dominio-real.com',
      kind: 'credit_grant' as const,
      amountCents: 2000000,
      balanceAfterCents: 2000000,
      currency: 'ARS' as const,
      ref: 'unattended_appointment_wallet_credit:pay-1',
      occurredAt: '2026-12-29T18:30:00.000Z',
    }

    const first = await enqueueWalletMovementReceiptIdempotent(admin, input)
    const second = await enqueueWalletMovementReceiptIdempotent(admin, input)

    expect(first).toEqual({
      enqueued: true,
      alreadyExists: false,
      dedupeKey: buildWalletReceiptDedupeKey(input.ledgerId, 'credit_grant'),
    })
    expect(second).toEqual({
      enqueued: false,
      alreadyExists: true,
      dedupeKey: buildWalletReceiptDedupeKey(input.ledgerId, 'credit_grant'),
    })
    expect(insertedKeys.size).toBe(1)
    expect(buildWalletReceiptCode(input.ledgerId, 'credit_grant')).toBe('AM-CR-11223344')
    expect(buildWalletReceiptCode(input.ledgerId, 'credit_reversal')).toBe('AM-RV-11223344')

    // Pre-migration schema degradation
    const preMigrationAdmin = {
      schema: () => ({
        from: () => ({
          insert: async () => ({ error: { code: '42703', message: 'column "wallet_ledger_id" does not exist' } }),
        }),
      }),
    } as unknown as SupabaseClient
    const degraded = await enqueueWalletMovementReceiptIdempotent(preMigrationAdmin, input)
    expect(degraded.schemaDegraded).toBe(true)
    expect(degraded.enqueued).toBe(false)
  })

  it('tracks delivery lifecycle across enviado, entregado, rebotado, and fallido reintentable', () => {
    expect(resolveWalletReceiptDeliveryStatus({ jobStatus: 'pending', attempts: 0, maxAttempts: 3 })).toEqual({
      status: 'pendiente',
      retryable: false,
    })
    expect(resolveWalletReceiptDeliveryStatus({ jobStatus: 'pending', attempts: 1, maxAttempts: 3 })).toEqual({
      status: 'fallido_reintentable',
      retryable: true,
    })
    expect(resolveWalletReceiptDeliveryStatus({ jobStatus: 'sent', attempts: 1, maxAttempts: 3 })).toEqual({
      status: 'enviado',
      retryable: false,
    })
    expect(
      resolveWalletReceiptDeliveryStatus({
        jobStatus: 'sent',
        providerEventTypes: ['email.sent', 'email.delivered'],
      }),
    ).toEqual({
      status: 'entregado',
      retryable: false,
    })
    expect(
      resolveWalletReceiptDeliveryStatus({
        jobStatus: 'sent',
        providerEventTypes: ['hard_bounce'],
      }),
    ).toEqual({
      status: 'rebotado',
      retryable: false,
    })
    expect(
      resolveWalletReceiptDeliveryStatus({
        jobStatus: 'failed',
        attempts: 3,
        maxAttempts: 3,
        lastError: 'Brevo 503 timeout',
      }),
    ).toEqual({
      status: 'fallido',
      retryable: true,
    })
  })

  it('resolves persisted receipt delivery status by ledger id from email_jobs and email_events', async () => {
    const ledgerId = '22334455-6677-4888-9999-000011112222'
    const admin = {
      schema: () => ({
        from: (table: string) => ({
          select: () => ({
            eq: (_col: string, val: string) => ({
              maybeSingle: async () =>
                table === 'email_jobs' && val === `wallet_receipt:credit_grant:${ledgerId}`
                  ? {
                      data: {
                        id: 'job-wallet-1',
                        job_type: 'patient_wallet_credit_receipt',
                        status: 'sent',
                        provider: 'brevo',
                        provider_message_id: '<msg-wallet-1@brevo>',
                        sent_at: '2026-12-29T18:31:00.000Z',
                        attempts: 1,
                        max_attempts: 3,
                        last_error: null,
                      },
                      error: null,
                    }
                  : { data: null, error: null },
              limit: async () =>
                table === 'email_events' && val === 'msg-wallet-1@brevo'
                  ? { data: [{ event_type: 'email.delivered' }], error: null }
                  : { data: [], error: null },
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient

    const delivered = await getWalletReceiptDeliveryByLedgerId(admin, ledgerId, 'credit_grant')
    expect(delivered).toEqual({
      ledgerId,
      jobId: 'job-wallet-1',
      jobType: 'patient_wallet_credit_receipt',
      status: 'entregado',
      retryable: false,
      provider: 'brevo',
      sentAt: '2026-12-29T18:31:00.000Z',
      attempts: 1,
    })

    const missing = await getWalletReceiptDeliveryByLedgerId(admin, '00000000-0000-4000-8000-000000000099')
    expect(missing.status).toBe('sin_comprobante')
    expect(missing.jobId).toBeNull()
  })
})
