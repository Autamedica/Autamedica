import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { internalError, jsonOk } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildEmailObservabilitySnapshot,
  resolveEnvSnapshot,
  type DeliveryLifecycleState,
  type EmailCountry,
  type EmailEventSourceRow,
  type EmailFilterState,
  type EmailJobSourceRow,
  type EmailPeriodDays,
  type EmailProviderId,
  type EmailQaScope,
  type ProfileEmailPreferenceRow,
} from '@/lib/email/email-observability';
import { getEmailTemplateCatalogPreviews } from '@/lib/email/email-templates-catalog';
import type { Locale } from '@/i18n/index';

export const prerender = false;

interface AuditLogSummaryRow {
  id: string;
  user_id: string | null;
  action: string;
  resource_id: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

function parseDays(raw: string | null): EmailPeriodDays {
  if (raw === 'all') return 'all';
  if (raw === '7') return 7;
  if (raw === '90') return 90;
  return 30;
}

function parseProvider(raw: string | null): 'all' | EmailProviderId {
  if (raw === 'brevo' || raw === 'resend') return raw;
  return 'all';
}

function parseState(raw: string | null): 'all' | DeliveryLifecycleState {
  const valid: readonly DeliveryLifecycleState[] = [
    'pending',
    'processing',
    'sent',
    'delivered',
    'delayed',
    'bounced',
    'complained',
    'failed',
    'suppressed',
    'cancelled',
  ];
  if (raw && valid.includes(raw as DeliveryLifecycleState)) {
    return raw as DeliveryLifecycleState;
  }
  return 'all';
}

function parseCountry(raw: string | null): 'all' | EmailCountry {
  if (raw === 'AR' || raw === 'BR' || raw === 'UNKNOWN') return raw;
  return 'all';
}

function parseLocale(raw: string | null): 'all' | Locale {
  if (raw === 'es' || raw === 'pt') return raw;
  return 'all';
}

function parseQaScope(raw: string | null): EmailQaScope {
  if (raw === 'all' || raw === 'qa_only') return raw;
  return 'real_only';
}

function mergedEnv(runtimeEnv?: Record<string, unknown> | null): Record<string, unknown> {
  return {
    ...(import.meta.env as unknown as Record<string, unknown>),
    ...(runtimeEnv ?? {}),
  };
}

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ADMIN_ROLES, locals);
  if (!isAuthed(auth)) return auth;

  const url = new URL(request.url);
  const filters: EmailFilterState = {
    days: parseDays(url.searchParams.get('days')),
    provider: parseProvider(url.searchParams.get('provider')),
    jobType: url.searchParams.get('jobType')?.trim() || 'all',
    state: parseState(url.searchParams.get('state')),
    country: parseCountry(url.searchParams.get('country')),
    locale: parseLocale(url.searchParams.get('locale')),
    qaScope: parseQaScope(url.searchParams.get('qaScope')),
    subject: url.searchParams.get('subject')?.trim() || undefined,
    search: url.searchParams.get('search')?.trim() || undefined,
  };

  try {
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;
    const growth = db.schema('growth_os');

    const [jobsRes, growthEventsRes, logEventsRes, profilesRes, auditRes] = await Promise.all([
      growth
        .from('email_jobs')
        .select(
          'id, job_type, status, recipient_email, recipient_name, user_id, patient_id, appointment_id, dedupe_key, template_data, scheduled_for, attempts, max_attempts, last_error, provider, provider_message_id, sent_at, created_at, updated_at',
        )
        .order('created_at', { ascending: false })
        .limit(500),
      growth
        .from('email_events')
        .select(
          'id, provider, provider_event_id, event_type, message_id, broadcast_id, subject, from_email, recipient_email, occurred_at, received_at, payload',
        )
        .order('received_at', { ascending: false })
        .limit(1000),
      db
        .from('email_events_log')
        .select('id, email, event_type, provider, provider_message_id, subject, metadata, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
      db
        .from('profiles')
        .select('user_id, email, newsletter_subscribed, country_code:residence_country_code')
        .order('created_at', { ascending: false })
        .limit(500),
      db
        .from('audit_logs')
        .select('id, user_id, action, resource_id, metadata, created_at')
        .eq('resource_type', 'email_job')
        .order('created_at', { ascending: false })
        .limit(50),
    ]);

    if (jobsRes.error) {
      logger.warn('[admin/email/overview] Failed loading growth_os.email_jobs', { error: jobsRes.error });
    }
    if (growthEventsRes.error) {
      logger.warn('[admin/email/overview] Failed loading growth_os.email_events', {
        error: growthEventsRes.error,
      });
    }
    if (logEventsRes.error) {
      logger.warn('[admin/email/overview] Failed loading public.email_events_log', {
        error: logEventsRes.error,
      });
    }

    const jobs = ((jobsRes.data ?? []) as unknown as EmailJobSourceRow[]);
    const events: EmailEventSourceRow[] = [
      ...((growthEventsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id ?? ''),
        provider: String(row.provider ?? 'unknown'),
        provider_event_id: typeof row.provider_event_id === 'string' ? row.provider_event_id : null,
        event_type: String(row.event_type ?? 'unknown'),
        message_id: typeof row.message_id === 'string' ? row.message_id : null,
        broadcast_id: typeof row.broadcast_id === 'string' ? row.broadcast_id : null,
        subject: typeof row.subject === 'string' ? row.subject : null,
        from_email: typeof row.from_email === 'string' ? row.from_email : null,
        recipient_email: typeof row.recipient_email === 'string' ? row.recipient_email : null,
        occurred_at: typeof row.occurred_at === 'string' ? row.occurred_at : null,
        received_at: typeof row.received_at === 'string' ? row.received_at : null,
        payload: (row.payload as Record<string, unknown> | null) ?? null,
        source_table: 'growth_os.email_events' as const,
      })),
      ...((logEventsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id ?? ''),
        provider: String(row.provider ?? 'unknown'),
        event_type: String(row.event_type ?? 'unknown'),
        message_id: typeof row.provider_message_id === 'string' ? row.provider_message_id : null,
        subject: typeof row.subject === 'string' ? row.subject : null,
        recipient_email: typeof row.email === 'string' ? row.email : null,
        created_at: typeof row.created_at === 'string' ? row.created_at : null,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        source_table: 'public.email_events_log' as const,
      })),
    ];

    const profiles = (profilesRes.data ?? []) as unknown as ProfileEmailPreferenceRow[];
    const envSnapshot = resolveEnvSnapshot(mergedEnv(locals.runtime?.env));

    const snapshot = buildEmailObservabilitySnapshot({
      jobs,
      events,
      profiles,
      env: envSnapshot,
      filters,
    });

    const resendAudit = ((auditRes.data ?? []) as unknown as AuditLogSummaryRow[]).map((row) => ({
      id: row.id,
      actorId: row.user_id,
      action: row.action,
      jobId: row.resource_id,
      reason: typeof row.metadata?.reason === 'string' ? row.metadata.reason : null,
      jobType: typeof row.metadata?.job_type === 'string' ? row.metadata.job_type : null,
      newJobId: typeof row.metadata?.new_job_id === 'string' ? row.metadata.new_job_id : null,
      createdAt: row.created_at,
    }));

    return jsonOk({
      ...snapshot,
      templates: getEmailTemplateCatalogPreviews(),
      resendAudit,
      sourceStatus: {
        emailJobsOk: !jobsRes.error,
        growthEventsOk: !growthEventsRes.error,
        realtimeLogOk: !logEventsRes.error,
      },
    });
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[admin/email/overview] Failed to build email observability overview', { details });
    return internalError('email_overview_failed', { details });
  }
};
