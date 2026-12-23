import { describe, expect, it } from 'vitest';
import {
  buildEmailObservabilitySnapshot,
  buildSuppressionMap,
  deduplicateEmailEvents,
  detectEmailQaSignal,
  evaluateResendEligibility,
  isEssentialTransactionalType,
  isQaAllowedRecipient,
  normalizeEmailEventType,
  normalizeMessageId,
  resolveEnvSnapshot,
  resolveProviderRoute,
  sanitizeProviderError,
  type EmailEventSourceRow,
  type EmailJobSourceRow,
  type ProfileEmailPreferenceRow,
} from './email-observability';

const FULL_ENV = resolveEnvSnapshot({
  BREVO_API_KEY: 'xkeysib-configured',
  BREVO_WEBHOOK_SECRET: 'brevo-secret',
  RESEND_API_KEY: 're_configured',
  RESEND_WEBHOOK_SECRET: 'whsec_configured',
  FROM_EMAIL: 'contacto@autamedica.com',
  EMAIL_ENVIRONMENT: 'production',
  EMAIL_DNS_VERIFIED_SPF: 'verified',
  EMAIL_DNS_VERIFIED_DKIM: 'verified',
  EMAIL_DNS_VERIFIED_DMARC: 'verified',
});

describe('email-observability domain contract (Ref #1071)', () => {
  it('routes essential transactional emails to Brevo primary + Resend fallback, and marketing to Resend primary + Brevo fallback', () => {
    const rxRoute = resolveProviderRoute('patient_prescription_ready', { brevo: true, resend: true });
    expect(rxRoute.primary).toBe('brevo');
    expect(rxRoute.fallback).toBe('resend');
    expect(isEssentialTransactionalType('patient_prescription_ready')).toBe(true);

    const newsletterRoute = resolveProviderRoute('newsletter', { brevo: true, resend: true });
    expect(newsletterRoute.primary).toBe('resend');
    expect(newsletterRoute.fallback).toBe('brevo');
    expect(isEssentialTransactionalType('newsletter')).toBe(false);

    // Automatic fallback when primary credentials are absent
    const fallbackOnly = resolveProviderRoute('welcome', { brevo: false, resend: true });
    expect(fallbackOnly.primary).toBe('resend');
    expect(fallbackOnly.fallback).toBeNull();
  });

  it('normalizes Brevo and Resend event types and strips angle brackets from message IDs', () => {
    expect(normalizeEmailEventType('email.delivered')).toBe('delivered');
    expect(normalizeEmailEventType('delivered')).toBe('delivered');
    expect(normalizeEmailEventType('hard_bounce')).toBe('hard_bounce');
    expect(normalizeEmailEventType('email.bounced')).toBe('hard_bounce');
    expect(normalizeEmailEventType('spam')).toBe('complained');
    expect(normalizeEmailEventType('email.complained')).toBe('complained');
    expect(normalizeEmailEventType('unique_opened')).toBe('opened');
    expect(normalizeEmailEventType('email.clicked')).toBe('clicked');
    expect(normalizeEmailEventType('brand_new_provider_event')).toBe('unknown');

    expect(normalizeMessageId('<abc-123@smtp-relay.mailin.fr>')).toBe('abc-123@smtp-relay.mailin.fr');
  });

  it('deduplicates mirrored events across growth_os.email_events and public.email_events_log', () => {
    const events: EmailEventSourceRow[] = [
      {
        id: 101,
        provider: 'brevo',
        provider_event_id: 'brevo:evt-1',
        event_type: 'delivered',
        message_id: '<msg-1@brevo>',
        recipient_email: 'paciente@demo.ar',
        subject: 'Consulta confirmada',
        occurred_at: '2026-12-20T12:00:00.000Z',
        source_table: 'growth_os.email_events',
      },
      {
        id: 'uuid-mirror-1',
        provider: 'brevo',
        event_type: 'delivered',
        message_id: 'msg-1@brevo',
        recipient_email: 'paciente@demo.ar',
        subject: 'Consulta confirmada',
        created_at: '2026-12-20T12:00:05.000Z',
        metadata: { provider_event_id: 'brevo:evt-1' },
        source_table: 'public.email_events_log',
      },
    ];

    const deduped = deduplicateEmailEvents(events);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].sourceTable).toBe('growth_os.email_events');
    expect(deduped[0].messageId).toBe('msg-1@brevo');
  });

  it('separates permanent suppression from marketing opt-out and blocks invalid resends', () => {
    const normalized = deduplicateEmailEvents([
      {
        id: 1,
        provider: 'brevo',
        provider_event_id: 'b-1',
        event_type: 'hard_bounce',
        recipient_email: 'bounced.user@clinic.ar',
        occurred_at: '2026-12-21T10:00:00.000Z',
        source_table: 'growth_os.email_events',
      },
    ]);
    const profiles: ProfileEmailPreferenceRow[] = [
      { email: 'optout.user@clinic.br', newsletter_subscribed: false },
    ];

    const map = buildSuppressionMap(normalized, profiles);
    const hardBounce = map.get('bounced.user@clinic.ar');
    expect(hardBounce?.severity).toBe('permanent_suppression');
    expect(hardBounce?.blocksMarketing).toBe(true);
    expect(hardBounce?.requiresAddressCorrection).toBe(true);

    const optOut = map.get('optout.user@clinic.br');
    expect(optOut?.severity).toBe('marketing_only');
    expect(optOut?.blocksMarketing).toBe(true);
    expect(optOut?.blocksTransactional).toBe(false);

    // Never allow resending expiring auth/recovery codes
    expect(
      evaluateResendEligibility({
        source: 'outbox',
        jobType: 'password_recovery',
        state: 'failed',
        suppression: null,
      }),
    ).toEqual({ allowed: false, reason: 'expiring_auth_code_blocked' });

    // Permanent bounce blocks resend
    expect(
      evaluateResendEligibility({
        source: 'outbox',
        jobType: 'patient_prescription_ready',
        state: 'bounced',
        suppression: hardBounce ?? null,
      }),
    ).toEqual({ allowed: false, reason: 'permanently_suppressed' });

    // Marketing opt-out blocks marketing resend, but NOT essential transactional retry
    expect(
      evaluateResendEligibility({
        source: 'outbox',
        jobType: 'nurturing',
        state: 'failed',
        suppression: optOut ?? null,
      }),
    ).toEqual({ allowed: false, reason: 'marketing_unsubscribed' });

    expect(
      evaluateResendEligibility({
        source: 'outbox',
        jobType: 'appointment_reminder',
        state: 'failed',
        suppression: optOut ?? null,
      }),
    ).toEqual({ allowed: true, reason: 'eligible' });
  });

  it('detects QA recipients and enforces QA allowlist isolation', () => {
    expect(detectEmailQaSignal({ email: 'doctor+qa@autamedica.com' }).isQa).toBe(true);
    expect(detectEmailQaSignal({ email: 'smoke@autamedica.test' }).isQa).toBe(true);
    expect(detectEmailQaSignal({ email: 'maria.silva@dominio-real.com.br' }).isQa).toBe(false);

    expect(isQaAllowedRecipient('qa@autamedica.test', '')).toBe(true);
    expect(isQaAllowedRecipient('real.patient@gmail.com', 'qa.sink@internal.org')).toBe(false);
    expect(isQaAllowedRecipient('qa.sink@internal.org', 'qa.sink@internal.org')).toBe(true);
  });

  it('explains silent webhooks, excludes QA from production metrics, and builds delivery timeline', () => {
    const now = new Date('2026-12-23T12:00:00.000Z');
    const jobs: EmailJobSourceRow[] = [
      {
        id: 'job-1',
        job_type: 'patient_prescription_ready',
        status: 'sent',
        recipient_email: 'camila@dominio-real.com.ar',
        dedupe_key: 'rx:1',
        provider: 'brevo',
        provider_message_id: '<msg-real-1@brevo>',
        sent_at: '2026-12-23T11:00:00.000Z',
        created_at: '2026-12-23T10:59:00.000Z',
        template_data: { locale: 'es', country: 'AR' },
      },
      {
        id: 'job-qa',
        job_type: 'welcome',
        status: 'sent',
        recipient_email: 'smoke@autamedica.test',
        dedupe_key: 'welcome:qa',
        provider: 'brevo',
        provider_message_id: '<msg-qa-1@brevo>',
        sent_at: '2026-12-23T11:05:00.000Z',
        created_at: '2026-12-23T11:04:00.000Z',
        template_data: { qa_mode: true },
      },
      {
        id: 'job-stale',
        job_type: 'appointment_reminder',
        status: 'pending',
        recipient_email: 'joao@dominio-real.com.br',
        dedupe_key: 'appt:stale',
        created_at: '2026-12-23T11:20:00.000Z',
        template_data: { locale: 'pt', country: 'BR' },
      },
    ];

    const snapshot = buildEmailObservabilitySnapshot({
      jobs,
      events: [],
      profiles: [],
      env: FULL_ENV,
      filters: {
        days: 30,
        provider: 'all',
        jobType: 'all',
        state: 'all',
        country: 'all',
        locale: 'all',
        qaScope: 'real_only',
      },
      now,
    });

    // QA job excluded from real_only production metrics
    expect(snapshot.summary.totalDeliveries).toBe(2);
    expect(snapshot.summary.qaExcludedDeliveries).toBe(1);
    expect(snapshot.zeroReason).toBe('sent_without_webhooks_returning');

    const brevoCard = snapshot.providers.find((p) => p.provider === 'brevo');
    expect(brevoCard?.status).toBe('silent_webhooks');
    expect(brevoCard?.whyZero).toBe('sent_without_webhooks_returning');

    // Operational alerts detect webhook silence AND stale outbox backlog (>15 min)
    const alertCodes = snapshot.alerts.map((a) => a.code);
    expect(alertCodes).toContain('webhook_silence');
    expect(alertCodes).toContain('outbox_backlog');

    // Timeline includes created -> sent
    const rxDelivery = snapshot.deliveries.find((d) => d.id === 'job-1');
    expect(rxDelivery?.timeline.map((step) => step.stage)).toEqual(['created', 'sent']);
  });

  it('redacts API keys and bearer tokens from provider errors', () => {
    const raw = 'Error with xkeysib-1234567890abcdef and re_abcdefgh123456 and Bearer secret.token.val';
    const sanitized = sanitizeProviderError(raw);
    expect(sanitized).not.toContain('xkeysib-1234567890abcdef');
    expect(sanitized).not.toContain('re_abcdefgh123456');
    expect(sanitized).not.toContain('secret.token.val');
  });
});
