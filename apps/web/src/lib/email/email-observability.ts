import type { Locale } from '@/i18n/index';

export type EmailProviderId = 'brevo' | 'resend';

export type EmailCategory = 'transactional_essential' | 'marketing_optional';

export type EmailCountry = 'AR' | 'BR' | 'UNKNOWN';

export type EmailQaScope = 'real_only' | 'all' | 'qa_only';

export type EmailPeriodDays = 7 | 30 | 90 | 'all';

export type NormalizedEmailEventType =
  | 'sent'
  | 'delivered'
  | 'delayed'
  | 'opened'
  | 'clicked'
  | 'soft_bounce'
  | 'hard_bounce'
  | 'complained'
  | 'unsubscribed'
  | 'failed'
  | 'unknown';

export type DeliveryLifecycleState =
  | 'pending'
  | 'processing'
  | 'sent'
  | 'delivered'
  | 'delayed'
  | 'bounced'
  | 'complained'
  | 'failed'
  | 'suppressed'
  | 'cancelled';

export interface EmailProviderPolicyEntry {
  jobType: string;
  category: EmailCategory;
  primaryProvider: EmailProviderId;
  fallbackProvider: EmailProviderId;
  allowMarketingOptOut: boolean;
  allowResend: boolean;
  discreetClinicalByDefault: boolean;
  templateVersion: string;
  owner: string;
}

export interface EmailJobSourceRow {
  id: string;
  job_type: string;
  status: string;
  recipient_email: string;
  recipient_name?: string | null;
  user_id?: string | null;
  patient_id?: string | null;
  appointment_id?: string | null;
  dedupe_key: string;
  template_data?: Record<string, unknown> | null;
  scheduled_for?: string | null;
  attempts?: number | null;
  max_attempts?: number | null;
  last_error?: string | null;
  provider?: string | null;
  provider_message_id?: string | null;
  sent_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface EmailEventSourceRow {
  id: string | number;
  provider: string;
  provider_event_id?: string | null;
  event_type: string;
  message_id?: string | null;
  broadcast_id?: string | null;
  subject?: string | null;
  from_email?: string | null;
  recipient_email?: string | null;
  occurred_at?: string | null;
  received_at?: string | null;
  created_at?: string | null;
  payload?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  source_table: 'growth_os.email_events' | 'public.email_events_log';
}

export interface ProfileEmailPreferenceRow {
  user_id?: string | null;
  email: string | null;
  newsletter_subscribed?: boolean | null;
  care_country?: string | null;
  country_code?: string | null;
}

export interface EmailEnvSnapshot {
  brevoApiKeyConfigured: boolean;
  brevoWebhookSecretConfigured: boolean;
  resendApiKeyConfigured: boolean;
  resendWebhookSecretConfigured: boolean;
  fromEmail: string;
  fromDomain: string;
  environment: 'production' | 'staging' | 'qa' | 'development';
  safeMode: boolean;
  qaAllowlistCount: number;
  dnsAuth: {
    spf: 'verified' | 'unverified' | 'failed';
    dkim: 'verified' | 'unverified' | 'failed';
    dmarc: 'verified' | 'unverified' | 'failed';
  };
}

export interface ProviderHealthCard {
  provider: EmailProviderId;
  environment: 'production' | 'staging' | 'qa' | 'development';
  credentialsConfigured: boolean;
  webhookSecretConfigured: boolean;
  webhookEndpoint: string;
  senderEmail: string;
  senderDomain: string;
  dnsAuth: {
    spf: 'verified' | 'unverified' | 'failed';
    dkim: 'verified' | 'unverified' | 'failed';
    dmarc: 'verified' | 'unverified' | 'failed';
  };
  ownedPrimaryTypes: string[];
  ownedFallbackTypes: string[];
  owner: string;
  totalSends: number;
  totalEvents: number;
  deliveredEvents: number;
  bounceEvents: number;
  complaintEvents: number;
  lastSentAt: string | null;
  lastEventAt: string | null;
  lastError: string | null;
  status: 'healthy' | 'degraded' | 'unconfigured' | 'silent_webhooks';
  whyZero: ZeroEventReason | null;
}

export type ZeroEventReason =
  | 'no_sends_in_period'
  | 'sent_without_webhooks_returning'
  | 'webhook_secret_missing'
  | 'provider_not_configured'
  | 'filtered_as_qa'
  | 'events_only_in_other_provider';

export interface EmailTimelineStep {
  stage: 'created' | 'sent' | 'delivered' | 'delayed' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'failed' | 'suppressed' | 'cancelled';
  at: string;
  provider: string | null;
  detail: string | null;
}

export interface EmailResendEligibility {
  allowed: boolean;
  reason:
    | 'eligible'
    | 'expiring_auth_code_blocked'
    | 'permanently_suppressed'
    | 'marketing_unsubscribed'
    | 'already_delivered'
    | 'missing_job_record'
    | 'processing_in_flight';
}

export interface EmailDeliveryRecord {
  id: string;
  source: 'outbox' | 'webhook_only';
  jobType: string;
  category: EmailCategory;
  recipientEmail: string;
  recipientMasked: string;
  subject: string | null;
  locale: Locale;
  country: EmailCountry;
  templateVersion: string;
  state: DeliveryLifecycleState;
  provider: EmailProviderId | 'unknown';
  providerMessageId: string | null;
  attempts: number;
  maxAttempts: number;
  correlationId: string | null;
  dedupeKey: string | null;
  lastError: string | null;
  isQa: boolean;
  qaSignal: string | null;
  createdAt: string;
  sentAt: string | null;
  lastEventAt: string | null;
  timeline: EmailTimelineStep[];
  resendEligibility: EmailResendEligibility;
}

export interface EmailSuppressionRecord {
  email: string;
  emailMasked: string;
  reason: 'hard_bounce' | 'complained' | 'marketing_opt_out';
  severity: 'permanent_suppression' | 'marketing_only';
  blocksMarketing: boolean;
  blocksTransactional: boolean;
  requiresAddressCorrection: boolean;
  provider: string | null;
  detectedAt: string;
  detail: string | null;
}

export interface EmailOperationalAlert {
  id: string;
  code:
    | 'webhook_silence'
    | 'send_failure_rate_high'
    | 'bounce_or_complaint_spike'
    | 'outbox_backlog'
    | 'provider_credentials_missing'
    | 'webhook_secret_missing'
    | 'domain_auth_warning';
  severity: 'critical' | 'warning' | 'info';
  provider: EmailProviderId | 'all';
  count: number;
  threshold: number | null;
  detail: string;
}

export interface EmailFilterState {
  days: EmailPeriodDays;
  provider: 'all' | EmailProviderId;
  jobType: 'all' | string;
  state: 'all' | DeliveryLifecycleState;
  country: 'all' | EmailCountry;
  locale: 'all' | Locale;
  qaScope: EmailQaScope;
  subject?: string;
  search?: string;
}

export interface NormalizedEmailEventRecord {
  id: string;
  provider: EmailProviderId | 'unknown';
  providerEventId: string | null;
  rawEventType: string;
  eventType: NormalizedEmailEventType;
  messageId: string | null;
  email: string;
  emailMasked: string;
  subject: string | null;
  at: string;
  isQa: boolean;
  qaSignal: string | null;
  detail: string | null;
  sourceTable: 'growth_os.email_events' | 'public.email_events_log';
}

export interface EmailObservabilitySummary {
  totalDeliveries: number;
  pending: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  complained: number;
  failed: number;
  suppressed: number;
  qaExcludedDeliveries: number;
  qaExcludedEvents: number;
  totalNormalizedEvents: number;
  byProvider: Record<EmailProviderId, { sends: number; events: number; delivered: number; bounced: number }>;
  byType: Record<string, number>;
  byCountry: Record<EmailCountry, number>;
  byLocale: Record<Locale, number>;
}

export interface EmailObservabilitySnapshot {
  generatedAt: string;
  environment: EmailEnvSnapshot['environment'];
  safeMode: boolean;
  zeroReason: ZeroEventReason | null;
  summary: EmailObservabilitySummary;
  providers: ProviderHealthCard[];
  routingPolicy: readonly EmailProviderPolicyEntry[];
  alerts: EmailOperationalAlert[];
  deliveries: EmailDeliveryRecord[];
  events: NormalizedEmailEventRecord[];
  suppressions: EmailSuppressionRecord[];
  availableSubjects: string[];
  availableJobTypes: string[];
}

export const DEFAULT_EMAIL_OWNER = 'Platform & Growth Ops (AutaMedica)';
export const CURRENT_EMAIL_TEMPLATE_VERSION = '2.0.0';

/**
 * Canonical Brevo × Resend routing map.
 * - Essential transactional notifications default to Brevo with Resend fallback.
 * - Broadcasts, newsletters, nurturing & community digests default to Resend with Brevo fallback.
 */
export const EMAIL_PROVIDER_POLICY: readonly EmailProviderPolicyEntry[] = [
  {
    jobType: 'account_verification',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: false,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'password_recovery',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: false,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'welcome',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'appointment_reminder',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_new_appointment',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_appointment_reminder_2h',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_appointment_reminder_15m',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_patient_waiting_room',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_agenda_reconfirm_warning',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_appointment_cancelled',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_appointment_cancelled',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'doctor_anamnesis_ready',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_prescription_ready',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_medical_order_ready',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_certificate_ready',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_wallet_credit_receipt',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'patient_wallet_reversal_receipt',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'admin_manual',
    category: 'transactional_essential',
    primaryProvider: 'brevo',
    fallbackProvider: 'resend',
    allowMarketingOptOut: false,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'anamnesis_reminder',
    category: 'marketing_optional',
    primaryProvider: 'resend',
    fallbackProvider: 'brevo',
    allowMarketingOptOut: true,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'nurturing',
    category: 'marketing_optional',
    primaryProvider: 'resend',
    fallbackProvider: 'brevo',
    allowMarketingOptOut: true,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'newsletter',
    category: 'marketing_optional',
    primaryProvider: 'resend',
    fallbackProvider: 'brevo',
    allowMarketingOptOut: true,
    allowResend: false,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'community_new_topic',
    category: 'marketing_optional',
    primaryProvider: 'resend',
    fallbackProvider: 'brevo',
    allowMarketingOptOut: true,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
  {
    jobType: 'community_new_comment',
    category: 'marketing_optional',
    primaryProvider: 'resend',
    fallbackProvider: 'brevo',
    allowMarketingOptOut: true,
    allowResend: true,
    discreetClinicalByDefault: true,
    templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
    owner: DEFAULT_EMAIL_OWNER,
  },
] as const;

const POLICY_BY_TYPE = new Map<string, EmailProviderPolicyEntry>(
  EMAIL_PROVIDER_POLICY.map((entry) => [entry.jobType, entry]),
);

const DEFAULT_POLICY_ENTRY: EmailProviderPolicyEntry = {
  jobType: 'transactional_generic',
  category: 'transactional_essential',
  primaryProvider: 'brevo',
  fallbackProvider: 'resend',
  allowMarketingOptOut: false,
  allowResend: true,
  discreetClinicalByDefault: true,
  templateVersion: CURRENT_EMAIL_TEMPLATE_VERSION,
  owner: DEFAULT_EMAIL_OWNER,
};

export function getEmailPolicyForType(jobType: string): EmailProviderPolicyEntry {
  return POLICY_BY_TYPE.get(jobType) ?? { ...DEFAULT_POLICY_ENTRY, jobType };
}

export function isEssentialTransactionalType(jobType: string): boolean {
  return getEmailPolicyForType(jobType).category === 'transactional_essential';
}

export function resolveProviderRoute(
  jobType: string,
  availability: { brevo: boolean; resend: boolean },
): {
  primary: EmailProviderId | null;
  fallback: EmailProviderId | null;
  policy: EmailProviderPolicyEntry;
} {
  const policy = getEmailPolicyForType(jobType);
  const candidates: EmailProviderId[] = [policy.primaryProvider, policy.fallbackProvider];
  const enabled = candidates.filter((provider) => availability[provider]);

  return {
    primary: enabled[0] ?? null,
    fallback: enabled[1] ?? null,
    policy,
  };
}

export function normalizeProvider(value: string | null | undefined): EmailProviderId | 'unknown' {
  const lower = (value ?? '').trim().toLowerCase();
  if (lower === 'brevo' || lower === 'email_brevo' || lower === 'sendinblue') return 'brevo';
  if (lower === 'resend' || lower === 'email_resend') return 'resend';
  return 'unknown';
}

/**
 * Strips angle brackets and whitespace from SMTP/webhook message IDs so Brevo
 * `<abc@smtp-relay.mailin.fr>` matches `abc@smtp-relay.mailin.fr`.
 */
export function normalizeMessageId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim().replace(/^<+|>+$/g, '').trim();
  return trimmed.length > 0 ? trimmed.toLowerCase() : null;
}

export function normalizeEmailEventType(raw: string | null | undefined): NormalizedEmailEventType {
  const lower = (raw ?? '').trim().toLowerCase();
  if (!lower) return 'unknown';

  if (lower === 'sent' || lower === 'email.sent' || lower === 'request' || lower === 'accepted') {
    return 'sent';
  }
  if (lower === 'delivered' || lower === 'email.delivered') {
    return 'delivered';
  }
  if (lower === 'deferred' || lower === 'delayed' || lower === 'email.delivery_delayed') {
    return 'delayed';
  }
  if (
    lower === 'opened' ||
    lower === 'openings' ||
    lower === 'unique_opened' ||
    lower === 'proxy_open' ||
    lower === 'email.opened'
  ) {
    return 'opened';
  }
  if (lower === 'click' || lower === 'clicks' || lower === 'clicked' || lower === 'email.clicked') {
    return 'clicked';
  }
  if (lower === 'soft_bounce' || lower === 'softbounces' || lower === 'soft_bounced') {
    return 'soft_bounce';
  }
  if (
    lower === 'hard_bounce' ||
    lower === 'hardbounces' ||
    lower === 'bounced' ||
    lower === 'email.bounced' ||
    lower === 'invalid_email' ||
    lower === 'blocked'
  ) {
    return 'hard_bounce';
  }
  if (lower === 'spam' || lower === 'complaint' || lower === 'complained' || lower === 'email.complained') {
    return 'complained';
  }
  if (lower === 'unsubscribed' || lower === 'unsubscribe' || lower === 'opt_out') {
    return 'unsubscribed';
  }
  if (lower === 'error' || lower === 'failed' || lower === 'email.failed' || lower === 'suppressed' || lower === 'email.suppressed') {
    return 'failed';
  }
  return 'unknown';
}

export function maskEmailAddress(email: string | null | undefined): string {
  const normalized = (email ?? '').trim().toLowerCase();
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0) return '***';
  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function sanitizeProviderError(message: string | null | undefined): string | null {
  if (!message) return null;
  const cleaned = message
    .replace(/re_[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/xkeysib-[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/whsec_[A-Za-z0-9+/=_-]{8,}/g, '[REDACTED_SECRET]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 280) : null;
}

const QA_EMAIL_DOMAIN_PATTERNS = [
  '@autamedica.test',
  '@example.com',
  '@example.org',
  '@example.net',
  '@mailinator.com',
  '@test.local',
] as const;

const QA_LOCAL_PART_REGEX = /(^|[._+-])(qa|test|demo|codex|sandbox|bounced)([._+-]|$)/i;

export function detectEmailQaSignal(input: {
  email?: string | null;
  subject?: string | null;
  dedupeKey?: string | null;
  templateData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}): { isQa: boolean; signal: string | null } {
  const email = (input.email ?? '').trim().toLowerCase();
  if (email) {
    for (const suffix of QA_EMAIL_DOMAIN_PATTERNS) {
      if (email.endsWith(suffix)) {
        return { isQa: true, signal: `qa_domain:${suffix.slice(1)}` };
      }
    }
    const localPart = email.split('@')[0] ?? '';
    if (QA_LOCAL_PART_REGEX.test(localPart)) {
      return { isQa: true, signal: 'qa_recipient_pattern' };
    }
  }

  if (input.templateData?.qa_mode === true || input.templateData?.environment === 'qa') {
    return { isQa: true, signal: 'template_qa_flag' };
  }
  if (input.metadata?.qa_mode === true || input.metadata?.environment === 'qa') {
    return { isQa: true, signal: 'metadata_qa_flag' };
  }
  if (input.dedupeKey && /(^|:)(qa|test|demo)(:|$)/i.test(input.dedupeKey)) {
    return { isQa: true, signal: 'qa_dedupe_key' };
  }
  if (input.subject && /\[(qa|test|staging)\]/i.test(input.subject)) {
    return { isQa: true, signal: 'qa_subject_tag' };
  }

  return { isQa: false, signal: null };
}

/**
 * In QA or safe mode, only explicitly allowlisted addresses or @autamedica.test
 * sinks can receive outgoing mail, preventing accidental delivery to real users.
 */
export function isQaAllowedRecipient(email: string, allowlistRaw: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes('@')) return false;
  if (normalized.endsWith('@autamedica.test')) return true;

  const entries = allowlistRaw
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);

  return entries.some((entry) =>
    entry.startsWith('@') ? normalized.endsWith(entry) : normalized === entry,
  );
}

export function resolveEmailCountry(input: {
  templateData?: Record<string, unknown> | null;
  profileCountry?: string | null;
  locale?: Locale;
}): EmailCountry {
  const candidates = [
    input.templateData?.country,
    input.templateData?.country_code,
    input.profileCountry,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const upper = candidate.trim().toUpperCase();
      if (upper === 'BR' || upper === 'BRAZIL' || upper === 'BRASIL') return 'BR';
      if (upper === 'AR' || upper === 'ARGENTINA') return 'AR';
    }
  }
  if (input.locale === 'pt') return 'BR';
  if (input.locale === 'es') return 'AR';
  return 'UNKNOWN';
}

export function resolveEmailLocale(input: {
  templateData?: Record<string, unknown> | null;
  profileCountry?: string | null;
}): Locale {
  const explicit = input.templateData?.locale ?? input.templateData?.lang ?? input.templateData?.language;
  if (typeof explicit === 'string') {
    const lower = explicit.trim().toLowerCase();
    if (lower.startsWith('pt')) return 'pt';
    if (lower.startsWith('es')) return 'es';
  }
  const country = resolveEmailCountry({
    templateData: input.templateData,
    profileCountry: input.profileCountry,
  });
  return country === 'BR' ? 'pt' : 'es';
}

export function evaluateResendEligibility(input: {
  source: 'outbox' | 'webhook_only';
  jobType: string;
  state: DeliveryLifecycleState;
  suppression: EmailSuppressionRecord | null;
}): EmailResendEligibility {
  if (input.source !== 'outbox') {
    return { allowed: false, reason: 'missing_job_record' };
  }
  const policy = getEmailPolicyForType(input.jobType);
  if (!policy.allowResend && (input.jobType === 'account_verification' || input.jobType === 'password_recovery')) {
    return { allowed: false, reason: 'expiring_auth_code_blocked' };
  }
  if (input.state === 'processing') {
    return { allowed: false, reason: 'processing_in_flight' };
  }
  if (input.suppression?.severity === 'permanent_suppression') {
    return { allowed: false, reason: 'permanently_suppressed' };
  }
  if (
    policy.category === 'marketing_optional' &&
    input.suppression?.blocksMarketing
  ) {
    return { allowed: false, reason: 'marketing_unsubscribed' };
  }
  if (input.state === 'delivered') {
    return { allowed: false, reason: 'already_delivered' };
  }
  return { allowed: true, reason: 'eligible' };
}

function eventTimestamp(row: EmailEventSourceRow): string {
  return row.occurred_at ?? row.received_at ?? row.created_at ?? new Date(0).toISOString();
}

function extractEventDetail(row: EmailEventSourceRow): string | null {
  const payload = row.payload ?? row.metadata ?? {};
  const candidates = [
    payload.reason,
    payload.bounce_reason,
    payload.error,
    (payload.data as Record<string, unknown> | undefined)?.bounce,
    payload.tag,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      return sanitizeProviderError(candidate);
    }
    if (candidate && typeof candidate === 'object') {
      const nestedMessage = (candidate as Record<string, unknown>).message;
      if (typeof nestedMessage === 'string' && nestedMessage.trim()) {
        return sanitizeProviderError(nestedMessage);
      }
    }
  }
  return null;
}

/**
 * Deduplicates events across `growth_os.email_events` and `public.email_events_log`
 * so mirroring never double-counts metrics.
 */
export function deduplicateEmailEvents(rows: EmailEventSourceRow[]): NormalizedEmailEventRecord[] {
  const seenKeys = new Set<string>();
  const normalized: NormalizedEmailEventRecord[] = [];

  // Prefer canonical growth_os.email_events first when both tables contain the same event.
  const ordered = [...rows].sort((left, right) => {
    if (left.source_table !== right.source_table) {
      return left.source_table === 'growth_os.email_events' ? -1 : 1;
    }
    return eventTimestamp(right).localeCompare(eventTimestamp(left));
  });

  for (const row of ordered) {
    const provider = normalizeProvider(row.provider);
    const eventType = normalizeEmailEventType(row.event_type);
    const messageId = normalizeMessageId(row.message_id);
    const email = (row.recipient_email ?? '').trim().toLowerCase() || 'desconocido';
    const at = eventTimestamp(row);
    const minuteBucket = at.slice(0, 16);

    const providerEventId =
      typeof row.provider_event_id === 'string' && row.provider_event_id.trim()
        ? row.provider_event_id.trim()
        : typeof row.metadata?.provider_event_id === 'string' && row.metadata.provider_event_id.trim()
          ? row.metadata.provider_event_id.trim()
          : null;

    const dedupeKey = providerEventId
      ? `pid:${provider}:${providerEventId}`
      : messageId
        ? `mid:${provider}:${messageId}:${eventType}:${minuteBucket}`
        : `fallback:${provider}:${email}:${eventType}:${minuteBucket}`;

    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    const qa = detectEmailQaSignal({
      email,
      subject: row.subject,
      metadata: row.metadata ?? row.payload ?? null,
    });

    normalized.push({
      id: `${row.source_table}:${row.id}`,
      provider,
      providerEventId,
      rawEventType: row.event_type,
      eventType,
      messageId,
      email,
      emailMasked: maskEmailAddress(email),
      subject: row.subject ?? null,
      at,
      isQa: qa.isQa,
      qaSignal: qa.signal,
      detail: extractEventDetail(row),
      sourceTable: row.source_table,
    });
  }

  return normalized.sort((left, right) => right.at.localeCompare(left.at));
}

export function buildSuppressionMap(
  events: NormalizedEmailEventRecord[],
  profiles: ProfileEmailPreferenceRow[],
): Map<string, EmailSuppressionRecord> {
  const map = new Map<string, EmailSuppressionRecord>();

  for (const event of events) {
    if (!event.email || event.email === 'desconocido') continue;
    const key = event.email.toLowerCase();

    if (event.eventType === 'hard_bounce' || event.eventType === 'complained') {
      const existing = map.get(key);
      if (existing?.severity !== 'permanent_suppression') {
        map.set(key, {
          email: key,
          emailMasked: maskEmailAddress(key),
          reason: event.eventType === 'complained' ? 'complained' : 'hard_bounce',
          severity: 'permanent_suppression',
          blocksMarketing: true,
          blocksTransactional: true,
          requiresAddressCorrection: true,
          provider: event.provider,
          detectedAt: event.at,
          detail: event.detail,
        });
      }
    } else if (event.eventType === 'unsubscribed') {
      if (!map.has(key)) {
        map.set(key, {
          email: key,
          emailMasked: maskEmailAddress(key),
          reason: 'marketing_opt_out',
          severity: 'marketing_only',
          blocksMarketing: true,
          blocksTransactional: false,
          requiresAddressCorrection: false,
          provider: event.provider,
          detectedAt: event.at,
          detail: event.detail,
        });
      }
    }
  }

  for (const profile of profiles) {
    const email = (profile.email ?? '').trim().toLowerCase();
    if (!email || profile.newsletter_subscribed !== false) continue;
    if (!map.has(email)) {
      map.set(email, {
        email,
        emailMasked: maskEmailAddress(email),
        reason: 'marketing_opt_out',
        severity: 'marketing_only',
        blocksMarketing: true,
        blocksTransactional: false,
        requiresAddressCorrection: false,
        provider: 'supabase_profile',
        detectedAt: new Date().toISOString(),
        detail: 'newsletter_subscribed = false',
      });
    }
  }

  return map;
}

function inferDeliveryState(
  jobStatus: string,
  events: NormalizedEmailEventRecord[],
  lastError: string | null,
): DeliveryLifecycleState {
  if (lastError?.includes('suppressed')) return 'suppressed';
  if (events.some((event) => event.eventType === 'complained')) return 'complained';
  if (events.some((event) => event.eventType === 'hard_bounce')) return 'bounced';
  if (events.some((event) => event.eventType === 'delivered' || event.eventType === 'opened' || event.eventType === 'clicked')) {
    return 'delivered';
  }
  if (events.some((event) => event.eventType === 'delayed' || event.eventType === 'soft_bounce')) {
    return 'delayed';
  }
  if (events.some((event) => event.eventType === 'failed')) return 'failed';
  if (jobStatus === 'failed') return 'failed';
  if (jobStatus === 'cancelled') return 'cancelled';
  if (jobStatus === 'processing') return 'processing';
  if (jobStatus === 'sent' || events.some((event) => event.eventType === 'sent')) return 'sent';
  return 'pending';
}

function mapEventToTimelineStage(eventType: NormalizedEmailEventType): EmailTimelineStep['stage'] | null {
  switch (eventType) {
    case 'sent':
      return 'sent';
    case 'delivered':
      return 'delivered';
    case 'delayed':
    case 'soft_bounce':
      return 'delayed';
    case 'opened':
      return 'opened';
    case 'clicked':
      return 'clicked';
    case 'hard_bounce':
      return 'bounced';
    case 'complained':
      return 'complained';
    case 'failed':
      return 'failed';
    default:
      return null;
  }
}

export function resolveEnvSnapshot(env: Record<string, unknown> | null | undefined): EmailEnvSnapshot {
  const read = (key: string): string => {
    const val = env?.[key];
    return typeof val === 'string' ? val.trim() : '';
  };

  const fromEmail = read('FROM_EMAIL') || 'contacto@autamedica.com';
  const fromDomain = fromEmail.split('@')[1]?.toLowerCase() || 'autamedica.com';
  const rawEnv = read('EMAIL_ENVIRONMENT').toLowerCase();
  const environment: EmailEnvSnapshot['environment'] =
    rawEnv === 'qa' || rawEnv === 'staging' || rawEnv === 'development'
      ? rawEnv
      : 'production';
  const safeMode = read('EMAIL_SAFE_MODE').toLowerCase() === 'true' || environment === 'qa';
  const qaAllowlistCount = read('EMAIL_QA_ALLOWLIST')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean).length;

  const parseDns = (key: string): 'verified' | 'unverified' | 'failed' => {
    const val = read(key).toLowerCase();
    if (val === 'true' || val === 'verified' || val === 'pass') return 'verified';
    if (val === 'false' || val === 'failed' || val === 'fail') return 'failed';
    return 'unverified';
  };

  return {
    brevoApiKeyConfigured: read('BREVO_API_KEY').length > 0,
    brevoWebhookSecretConfigured: read('BREVO_WEBHOOK_SECRET').length > 0,
    resendApiKeyConfigured: read('RESEND_API_KEY').length > 0,
    resendWebhookSecretConfigured: read('RESEND_WEBHOOK_SECRET').length > 0,
    fromEmail,
    fromDomain,
    environment,
    safeMode,
    qaAllowlistCount,
    dnsAuth: {
      spf: parseDns('EMAIL_DNS_VERIFIED_SPF'),
      dkim: parseDns('EMAIL_DNS_VERIFIED_DKIM'),
      dmarc: parseDns('EMAIL_DNS_VERIFIED_DMARC'),
    },
  };
}

function withinPeriod(isoDate: string, days: EmailPeriodDays, nowMs: number): boolean {
  if (days === 'all') return true;
  const time = new Date(isoDate).getTime();
  if (!Number.isFinite(time)) return false;
  return time >= nowMs - days * 24 * 60 * 60 * 1000;
}

function explainProviderZero(
  provider: EmailProviderId,
  credentialsConfigured: boolean,
  webhookSecretConfigured: boolean,
  sends: number,
  webhookDeliveryEvents: number,
  otherProviderEvents: number,
  qaExcludedEvents: number,
): ZeroEventReason | null {
  if (webhookDeliveryEvents > 0) return null;
  if (!credentialsConfigured) return 'provider_not_configured';
  if (sends > 0 && !webhookSecretConfigured) return 'webhook_secret_missing';
  if (sends > 0 && webhookDeliveryEvents === 0) return 'sent_without_webhooks_returning';
  if (qaExcludedEvents > 0) return 'filtered_as_qa';
  if (otherProviderEvents > 0) return 'events_only_in_other_provider';
  return 'no_sends_in_period';
}

export function buildEmailObservabilitySnapshot(input: {
  jobs: EmailJobSourceRow[];
  events: EmailEventSourceRow[];
  profiles: ProfileEmailPreferenceRow[];
  env: EmailEnvSnapshot;
  filters: EmailFilterState;
  now?: Date;
}): EmailObservabilitySnapshot {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const allNormalizedEvents = deduplicateEmailEvents(input.events);
  const suppressionMap = buildSuppressionMap(allNormalizedEvents, input.profiles);

  const profileByEmail = new Map<string, ProfileEmailPreferenceRow>();
  for (const profile of input.profiles) {
    const email = (profile.email ?? '').trim().toLowerCase();
    if (email) profileByEmail.set(email, profile);
  }

  // Index events by normalized messageId to reconcile with outbox jobs
  const eventsByMessageId = new Map<string, NormalizedEmailEventRecord[]>();
  for (const event of allNormalizedEvents) {
    if (!event.messageId) continue;
    const list = eventsByMessageId.get(event.messageId) ?? [];
    list.push(event);
    eventsByMessageId.set(event.messageId, list);
  }

  const matchedEventIds = new Set<string>();
  const allDeliveries: EmailDeliveryRecord[] = [];

  for (const job of input.jobs) {
    const email = job.recipient_email.trim().toLowerCase();
    const profile = profileByEmail.get(email);
    const normalizedMid = normalizeMessageId(job.provider_message_id);
    const linkedEvents = normalizedMid ? (eventsByMessageId.get(normalizedMid) ?? []) : [];
    for (const ev of linkedEvents) matchedEventIds.add(ev.id);

    const locale = resolveEmailLocale({
      templateData: job.template_data,
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
    });
    const country = resolveEmailCountry({
      templateData: job.template_data,
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
      locale,
    });
    const policy = getEmailPolicyForType(job.job_type);
    const qa = detectEmailQaSignal({
      email,
      subject: typeof job.template_data?.subject === 'string' ? job.template_data.subject : null,
      dedupeKey: job.dedupe_key,
      templateData: job.template_data,
    });

    const sanitizedError = sanitizeProviderError(job.last_error);
    const state = inferDeliveryState(job.status, linkedEvents, sanitizedError);
    const provider = normalizeProvider(job.provider ?? linkedEvents[0]?.provider);

    const timeline: EmailTimelineStep[] = [
      { stage: 'created', at: job.created_at, provider: null, detail: `Outbox (${job.dedupe_key})` },
    ];
    if (job.sent_at) {
      timeline.push({
        stage: 'sent',
        at: job.sent_at,
        provider: provider === 'unknown' ? null : provider,
        detail: normalizedMid ? `Message ID: ${normalizedMid}` : null,
      });
    }
    for (const ev of [...linkedEvents].reverse()) {
      const stage = mapEventToTimelineStage(ev.eventType);
      if (!stage) continue;
      if (stage === 'sent' && job.sent_at) continue;
      timeline.push({
        stage,
        at: ev.at,
        provider: ev.provider === 'unknown' ? null : ev.provider,
        detail: ev.detail ?? ev.rawEventType,
      });
    }
    if (state === 'failed' && sanitizedError && !timeline.some((step) => step.stage === 'failed')) {
      timeline.push({
        stage: 'failed',
        at: job.updated_at ?? job.created_at,
        provider: provider === 'unknown' ? null : provider,
        detail: sanitizedError,
      });
    }
    if (state === 'suppressed' || state === 'cancelled') {
      timeline.push({
        stage: state,
        at: job.updated_at ?? job.created_at,
        provider: provider === 'unknown' ? null : provider,
        detail: sanitizedError ?? job.status,
      });
    }
    timeline.sort((left, right) => left.at.localeCompare(right.at));

    const correlationId =
      (typeof job.template_data?.correlation_id === 'string' && job.template_data.correlation_id) ||
      job.appointment_id ||
      job.patient_id ||
      job.user_id ||
      job.dedupe_key;

    const suppression = suppressionMap.get(email) ?? null;

    allDeliveries.push({
      id: job.id,
      source: 'outbox',
      jobType: job.job_type,
      category: policy.category,
      recipientEmail: email,
      recipientMasked: maskEmailAddress(email),
      subject:
        (typeof job.template_data?.subject === 'string' ? job.template_data.subject : null) ??
        linkedEvents[0]?.subject ??
        null,
      locale,
      country,
      templateVersion:
        typeof job.template_data?.template_version === 'string'
          ? job.template_data.template_version
          : policy.templateVersion,
      state,
      provider,
      providerMessageId: normalizedMid,
      attempts: job.attempts ?? 0,
      maxAttempts: job.max_attempts ?? 3,
      correlationId,
      dedupeKey: job.dedupe_key,
      lastError: sanitizedError ?? linkedEvents.find((ev) => ev.detail)?.detail ?? null,
      isQa: qa.isQa,
      qaSignal: qa.signal,
      createdAt: job.created_at,
      sentAt: job.sent_at ?? null,
      lastEventAt: linkedEvents[0]?.at ?? job.sent_at ?? job.updated_at ?? job.created_at,
      timeline,
      resendEligibility: evaluateResendEligibility({
        source: 'outbox',
        jobType: job.job_type,
        state,
        suppression,
      }),
    });
  }

  // Group unmatched webhook events (e.g. direct admin Brevo sends, Resend broadcasts, auth emails)
  const unmatchedByKey = new Map<string, NormalizedEmailEventRecord[]>();
  for (const event of allNormalizedEvents) {
    if (matchedEventIds.has(event.id)) continue;
    const groupKey = event.messageId
      ? `${event.provider}:${event.messageId}`
      : `${event.provider}:${event.email}:${event.subject ?? 'no-subject'}:${event.at.slice(0, 13)}`;
    const group = unmatchedByKey.get(groupKey) ?? [];
    group.push(event);
    unmatchedByKey.set(groupKey, group);
  }

  for (const [groupKey, groupEvents] of unmatchedByKey.entries()) {
    const newest = groupEvents[0];
    const oldest = groupEvents[groupEvents.length - 1];
    if (!newest || !oldest) continue;
    const email = newest.email;
    const profile = profileByEmail.get(email);
    const isNewsletterSubject = (newest.subject ?? '').toLowerCase().includes('salud digital');
    const inferredType = isNewsletterSubject ? 'newsletter' : 'admin_manual';
    const policy = getEmailPolicyForType(inferredType);
    const locale = resolveEmailLocale({
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
    });
    const country = resolveEmailCountry({
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
      locale,
    });
    const state = inferDeliveryState('sent', groupEvents, null);
    const timeline: EmailTimelineStep[] = [...groupEvents]
      .reverse()
      .map((ev) => {
        const stage = mapEventToTimelineStage(ev.eventType);
        if (!stage) return null;
        return {
          stage,
          at: ev.at,
          provider: ev.provider === 'unknown' ? null : ev.provider,
          detail: ev.detail ?? ev.rawEventType,
        };
      })
      .filter((step) => step !== null);

    allDeliveries.push({
      id: `wh:${groupKey}`,
      source: 'webhook_only',
      jobType: inferredType,
      category: policy.category,
      recipientEmail: email,
      recipientMasked: newest.emailMasked,
      subject: newest.subject,
      locale,
      country,
      templateVersion: policy.templateVersion,
      state,
      provider: newest.provider,
      providerMessageId: newest.messageId,
      attempts: 1,
      maxAttempts: 1,
      correlationId: newest.messageId,
      dedupeKey: null,
      lastError: groupEvents.find((ev) => ev.eventType === 'hard_bounce' || ev.eventType === 'failed')?.detail ?? null,
      isQa: newest.isQa,
      qaSignal: newest.qaSignal,
      createdAt: oldest.at,
      sentAt: oldest.at,
      lastEventAt: newest.at,
      timeline,
      resendEligibility: evaluateResendEligibility({
        source: 'webhook_only',
        jobType: inferredType,
        state,
        suppression: suppressionMap.get(email) ?? null,
      }),
    });
  }

  allDeliveries.sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  // Period filtering first so QA exclusion count is accurate for the selected window
  const deliveriesInPeriod = allDeliveries.filter((item) => withinPeriod(item.createdAt, input.filters.days, nowMs));
  const eventsInPeriod = allNormalizedEvents.filter((item) => withinPeriod(item.at, input.filters.days, nowMs));

  const qaExcludedDeliveries =
    input.filters.qaScope === 'real_only'
      ? deliveriesInPeriod.filter((item) => item.isQa).length
      : 0;
  const qaExcludedEvents =
    input.filters.qaScope === 'real_only'
      ? eventsInPeriod.filter((item) => item.isQa).length
      : 0;

  const matchesQaScope = (isQa: boolean): boolean => {
    if (input.filters.qaScope === 'real_only') return !isQa;
    if (input.filters.qaScope === 'qa_only') return isQa;
    return true;
  };

  const searchLower = (input.filters.search ?? '').trim().toLowerCase();

  const filteredDeliveries = deliveriesInPeriod.filter((item) => {
    if (!matchesQaScope(item.isQa)) return false;
    if (input.filters.provider !== 'all' && item.provider !== input.filters.provider) return false;
    if (input.filters.jobType !== 'all' && item.jobType !== input.filters.jobType) return false;
    if (input.filters.state !== 'all' && item.state !== input.filters.state) return false;
    if (input.filters.country !== 'all' && item.country !== input.filters.country) return false;
    if (input.filters.locale !== 'all' && item.locale !== input.filters.locale) return false;
    if (input.filters.subject && item.subject !== input.filters.subject) return false;
    if (searchLower) {
      const haystack = [
        item.recipientEmail,
        item.recipientMasked,
        item.subject ?? '',
        item.correlationId ?? '',
        item.providerMessageId ?? '',
        item.jobType,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchLower)) return false;
    }
    return true;
  });

  const filteredEvents = eventsInPeriod.filter((item) => {
    if (!matchesQaScope(item.isQa)) return false;
    if (input.filters.provider !== 'all' && item.provider !== input.filters.provider) return false;
    if (input.filters.subject && item.subject !== input.filters.subject) return false;
    if (searchLower) {
      const haystack = [item.email, item.subject ?? '', item.messageId ?? '', item.rawEventType]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchLower)) return false;
    }
    return true;
  });

  const summary: EmailObservabilitySummary = {
    totalDeliveries: filteredDeliveries.length,
    pending: 0,
    sent: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    complained: 0,
    failed: 0,
    suppressed: 0,
    qaExcludedDeliveries,
    qaExcludedEvents,
    totalNormalizedEvents: filteredEvents.length,
    byProvider: {
      brevo: { sends: 0, events: 0, delivered: 0, bounced: 0 },
      resend: { sends: 0, events: 0, delivered: 0, bounced: 0 },
    },
    byType: {},
    byCountry: { AR: 0, BR: 0, UNKNOWN: 0 },
    byLocale: { es: 0, pt: 0 },
  };

  for (const delivery of filteredDeliveries) {
    if (delivery.state === 'pending' || delivery.state === 'processing') summary.pending += 1;
    if (delivery.state === 'sent') summary.sent += 1;
    if (delivery.state === 'delivered') summary.delivered += 1;
    if (delivery.state === 'bounced') summary.bounced += 1;
    if (delivery.state === 'complained') summary.complained += 1;
    if (delivery.state === 'failed') summary.failed += 1;
    if (delivery.state === 'suppressed') summary.suppressed += 1;

    summary.byType[delivery.jobType] = (summary.byType[delivery.jobType] ?? 0) + 1;
    summary.byCountry[delivery.country] += 1;
    summary.byLocale[delivery.locale] += 1;

    if (delivery.provider === 'brevo' || delivery.provider === 'resend') {
      summary.byProvider[delivery.provider].sends += 1;
    }
  }

  for (const ev of filteredEvents) {
    if (ev.eventType === 'opened') summary.opened += 1;
    if (ev.eventType === 'clicked') summary.clicked += 1;
    if (ev.provider === 'brevo' || ev.provider === 'resend') {
      summary.byProvider[ev.provider].events += 1;
      if (ev.eventType === 'delivered') summary.byProvider[ev.provider].delivered += 1;
      if (ev.eventType === 'hard_bounce' || ev.eventType === 'soft_bounce') {
        summary.byProvider[ev.provider].bounced += 1;
      }
    }
  }

  // Build provider health cards
  const providers: ProviderHealthCard[] = (['brevo', 'resend'] as const).map((providerId) => {
    const otherProvider: EmailProviderId = providerId === 'brevo' ? 'resend' : 'brevo';
    const credentialsConfigured =
      providerId === 'brevo' ? input.env.brevoApiKeyConfigured : input.env.resendApiKeyConfigured;
    const webhookSecretConfigured =
      providerId === 'brevo' ? input.env.brevoWebhookSecretConfigured : input.env.resendWebhookSecretConfigured;

    const providerDeliveries = deliveriesInPeriod.filter(
      (item) => item.provider === providerId && matchesQaScope(item.isQa),
    );
    const providerEvents = eventsInPeriod.filter(
      (item) => item.provider === providerId && matchesQaScope(item.isQa),
    );
    const otherProviderEventsCount = eventsInPeriod.filter(
      (item) => item.provider === otherProvider && matchesQaScope(item.isQa),
    ).length;

    const webhookReturnEvents = providerEvents.filter((ev) =>
      ['delivered', 'delayed', 'opened', 'clicked', 'soft_bounce', 'hard_bounce', 'complained', 'unsubscribed'].includes(ev.eventType),
    );
    const deliveredEvents = providerEvents.filter((ev) => ev.eventType === 'delivered').length;
    const bounceEvents = providerEvents.filter(
      (ev) => ev.eventType === 'hard_bounce' || ev.eventType === 'soft_bounce',
    ).length;
    const complaintEvents = providerEvents.filter((ev) => ev.eventType === 'complained').length;

    const lastSentAt =
      providerDeliveries.find((item) => item.sentAt)?.sentAt ??
      providerEvents.find((ev) => ev.eventType === 'sent')?.at ??
      null;
    const lastEventAt = providerEvents[0]?.at ?? null;
    const lastError =
      providerDeliveries.find((item) => item.lastError)?.lastError ??
      providerEvents.find((ev) => ev.eventType === 'hard_bounce' || ev.eventType === 'failed')?.detail ??
      null;

    const dnsAuth = { ...input.env.dnsAuth };
    if (lastError && /spf/i.test(lastError)) dnsAuth.spf = 'failed';
    if (lastError && /dkim/i.test(lastError)) dnsAuth.dkim = 'failed';
    if (lastError && /dmarc/i.test(lastError)) dnsAuth.dmarc = 'failed';

    const whyZero = explainProviderZero(
      providerId,
      credentialsConfigured,
      webhookSecretConfigured,
      providerDeliveries.length,
      webhookReturnEvents.length,
      otherProviderEventsCount,
      qaExcludedEvents,
    );

    let status: ProviderHealthCard['status'] = 'healthy';
    if (!credentialsConfigured) {
      status = 'unconfigured';
    } else if (providerDeliveries.length > 0 && webhookReturnEvents.length === 0) {
      status = 'silent_webhooks';
    } else if (
      !webhookSecretConfigured ||
      dnsAuth.spf === 'failed' ||
      dnsAuth.dkim === 'failed' ||
      dnsAuth.dmarc === 'failed' ||
      complaintEvents > 0
    ) {
      status = 'degraded';
    }

    return {
      provider: providerId,
      environment: input.env.environment,
      credentialsConfigured,
      webhookSecretConfigured,
      webhookEndpoint:
        providerId === 'brevo' ? '/api/webhooks/brevo' : '/api/webhooks/resend',
      senderEmail: input.env.fromEmail,
      senderDomain: input.env.fromDomain,
      dnsAuth,
      ownedPrimaryTypes: EMAIL_PROVIDER_POLICY.filter((p) => p.primaryProvider === providerId).map((p) => p.jobType),
      ownedFallbackTypes: EMAIL_PROVIDER_POLICY.filter((p) => p.fallbackProvider === providerId).map((p) => p.jobType),
      owner: DEFAULT_EMAIL_OWNER,
      totalSends: providerDeliveries.length,
      totalEvents: providerEvents.length,
      deliveredEvents,
      bounceEvents,
      complaintEvents,
      lastSentAt,
      lastEventAt,
      lastError,
      status,
      whyZero,
    };
  });

  // Global zero explanation
  let zeroReason: ZeroEventReason | null = null;
  if (filteredEvents.length === 0) {
    if (!input.env.brevoApiKeyConfigured && !input.env.resendApiKeyConfigured) {
      zeroReason = 'provider_not_configured';
    } else if (filteredDeliveries.some((d) => d.sentAt !== null)) {
      zeroReason = !input.env.brevoWebhookSecretConfigured && !input.env.resendWebhookSecretConfigured
        ? 'webhook_secret_missing'
        : 'sent_without_webhooks_returning';
    } else if (qaExcludedEvents > 0 || qaExcludedDeliveries > 0) {
      zeroReason = 'filtered_as_qa';
    } else {
      zeroReason = 'no_sends_in_period';
    }
  }

  // Operational alerts
  const alerts: EmailOperationalAlert[] = [];

  for (const card of providers) {
    if (!card.credentialsConfigured) {
      alerts.push({
        id: `missing-creds-${card.provider}`,
        code: 'provider_credentials_missing',
        severity: 'warning',
        provider: card.provider,
        count: 0,
        threshold: null,
        detail: `${card.provider.toUpperCase()} API key not configured in runtime environment`,
      });
    }
    if (card.credentialsConfigured && !card.webhookSecretConfigured) {
      alerts.push({
        id: `missing-webhook-secret-${card.provider}`,
        code: 'webhook_secret_missing',
        severity: 'critical',
        provider: card.provider,
        count: 0,
        threshold: null,
        detail: `${card.provider.toUpperCase()} webhook verification secret is missing; signed webhooks cannot be validated`,
      });
    }
    if (card.status === 'silent_webhooks') {
      alerts.push({
        id: `silent-webhooks-${card.provider}`,
        code: 'webhook_silence',
        severity: 'critical',
        provider: card.provider,
        count: card.totalSends,
        threshold: 1,
        detail: `${card.totalSends} sends recorded for ${card.provider.toUpperCase()} with 0 delivery/bounce webhooks returning`,
      });
    }
    if (
      card.dnsAuth.spf !== 'verified' ||
      card.dnsAuth.dkim !== 'verified' ||
      card.dnsAuth.dmarc !== 'verified'
    ) {
      const missing = (['spf', 'dkim', 'dmarc'] as const).filter((k) => card.dnsAuth[k] !== 'verified');
      const hasFailed = (['spf', 'dkim', 'dmarc'] as const).some((k) => card.dnsAuth[k] === 'failed');
      alerts.push({
        id: `dns-auth-${card.provider}`,
        code: 'domain_auth_warning',
        severity: hasFailed ? 'critical' : 'warning',
        provider: card.provider,
        count: missing.length,
        threshold: 0,
        detail: `${card.senderDomain}: ${missing.map((m) => m.toUpperCase()).join('/')} ${hasFailed ? 'failed' : 'pending verification'}`,
      });
    }
  }

  const backlogThresholdMs = 15 * 60 * 1000;
  const stalePendingCount = filteredDeliveries.filter((item) => {
    if (item.source !== 'outbox' || item.state !== 'pending') return false;
    const createdMs = new Date(item.createdAt).getTime();
    return Number.isFinite(createdMs) && nowMs - createdMs >= backlogThresholdMs;
  }).length;
  if (stalePendingCount > 0) {
    alerts.push({
      id: 'outbox-backlog',
      code: 'outbox_backlog',
      severity: stalePendingCount >= 10 ? 'critical' : 'warning',
      provider: 'all',
      count: stalePendingCount,
      threshold: 1,
      detail: `${stalePendingCount} outbox jobs waiting more than 15 minutes`,
    });
  }

  const failedTotal = summary.failed;
  const totalProcessed = Math.max(1, filteredDeliveries.length);
  const failureRate = failedTotal / totalProcessed;
  if (failedTotal >= 3 || (filteredDeliveries.length >= 5 && failureRate >= 0.1)) {
    alerts.push({
      id: 'send-failure-rate',
      code: 'send_failure_rate_high',
      severity: 'critical',
      provider: 'all',
      count: failedTotal,
      threshold: 3,
      detail: `${failedTotal} failed sends (${Math.round(failureRate * 100)}% of period volume)`,
    });
  }

  const badDeliveryCount = summary.bounced + summary.complained;
  if (badDeliveryCount >= 2 || summary.complained >= 1) {
    alerts.push({
      id: 'bounce-complaint-spike',
      code: 'bounce_or_complaint_spike',
      severity: summary.complained >= 1 ? 'critical' : 'warning',
      provider: 'all',
      count: badDeliveryCount,
      threshold: 2,
      detail: `${summary.bounced} bounces and ${summary.complained} spam complaints detected`,
    });
  }

  const availableSubjects = Array.from(
    new Set(
      [...deliveriesInPeriod.map((d) => d.subject), ...eventsInPeriod.map((e) => e.subject)].filter(
        (value): value is string => typeof value === 'string' && value.trim().length > 0,
      ),
    ),
  ).sort();

  const availableJobTypes = Array.from(
    new Set([
      ...EMAIL_PROVIDER_POLICY.map((p) => p.jobType),
      ...deliveriesInPeriod.map((d) => d.jobType),
    ]),
  ).sort();

  const suppressions = Array.from(suppressionMap.values()).sort((left, right) => {
    if (left.severity !== right.severity) {
      return left.severity === 'permanent_suppression' ? -1 : 1;
    }
    return right.detectedAt.localeCompare(left.detectedAt);
  });

  return {
    generatedAt: now.toISOString(),
    environment: input.env.environment,
    safeMode: input.env.safeMode,
    zeroReason,
    summary,
    providers,
    routingPolicy: EMAIL_PROVIDER_POLICY,
    alerts,
    deliveries: filteredDeliveries,
    events: filteredEvents,
    suppressions,
    availableSubjects,
    availableJobTypes,
  };
}
