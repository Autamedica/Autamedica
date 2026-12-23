import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import { logger } from '@autamedica/shared';
import { isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, conflict, internalError, jsonFail, jsonOk, notFound } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  buildSuppressionMap,
  deduplicateEmailEvents,
  evaluateResendEligibility,
  normalizeMessageId,
  type DeliveryLifecycleState,
  type EmailEventSourceRow,
  type EmailJobSourceRow,
  type ProfileEmailPreferenceRow,
} from '@/lib/email/email-observability';

export const prerender = false;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await withAuthRole(request, ['admin', 'platform_admin'], locals);
  if (!isAuthed(auth)) return auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return badRequest('invalid_json');
  }

  const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

  if (!jobId || !UUID_REGEX.test(jobId)) {
    return badRequest('valid_job_id_required');
  }
  if (reason.length < 5 || reason.length > 300) {
    return badRequest('audit_reason_required_5_to_300_chars');
  }

  try {
    const db = createAstroAdminClient(locals.runtime?.env) as unknown as SupabaseClient;
    const growth = db.schema('growth_os');

    const { data: jobData, error: jobError } = await growth
      .from('email_jobs')
      .select(
        'id, job_type, status, recipient_email, recipient_name, user_id, patient_id, appointment_id, dedupe_key, template_data, attempts, max_attempts, last_error, provider, provider_message_id, sent_at, created_at, updated_at',
      )
      .eq('id', jobId)
      .maybeSingle();

    if (jobError) {
      return internalError('job_lookup_failed', { details: jobError.message });
    }
    if (!jobData) {
      return notFound('email_job_not_found');
    }

    const job = jobData as unknown as EmailJobSourceRow;
    const recipient = job.recipient_email.trim().toLowerCase();

    const [growthEventsRes, logEventsRes, profileRes] = await Promise.all([
      growth
        .from('email_events')
        .select('id, provider, provider_event_id, event_type, message_id, recipient_email, subject, occurred_at, received_at, payload')
        .eq('recipient_email', recipient)
        .limit(200),
      db
        .from('email_events_log')
        .select('id, provider, event_type, provider_message_id, email, subject, metadata, created_at')
        .ilike('email', recipient)
        .limit(200),
      db
        .from('profiles')
        .select('user_id, email, newsletter_subscribed, care_country')
        .ilike('email', recipient)
        .maybeSingle(),
    ]);

    const rawEvents: EmailEventSourceRow[] = [
      ...((growthEventsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id ?? ''),
        provider: String(row.provider ?? 'unknown'),
        provider_event_id: typeof row.provider_event_id === 'string' ? row.provider_event_id : null,
        event_type: String(row.event_type ?? 'unknown'),
        message_id: typeof row.message_id === 'string' ? row.message_id : null,
        recipient_email: typeof row.recipient_email === 'string' ? row.recipient_email : null,
        subject: typeof row.subject === 'string' ? row.subject : null,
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
        recipient_email: typeof row.email === 'string' ? row.email : null,
        subject: typeof row.subject === 'string' ? row.subject : null,
        created_at: typeof row.created_at === 'string' ? row.created_at : null,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        source_table: 'public.email_events_log' as const,
      })),
    ];

    const normalizedEvents = deduplicateEmailEvents(rawEvents);
    const profiles: ProfileEmailPreferenceRow[] = profileRes.data
      ? [profileRes.data as unknown as ProfileEmailPreferenceRow]
      : [];
    const suppression = buildSuppressionMap(normalizedEvents, profiles).get(recipient) ?? null;

    const normalizedMid = normalizeMessageId(job.provider_message_id);
    const linkedDelivered = normalizedMid
      ? normalizedEvents.some(
          (ev) => ev.messageId === normalizedMid && ev.eventType === 'delivered',
        )
      : false;

    const state: DeliveryLifecycleState = linkedDelivered
      ? 'delivered'
      : job.status === 'processing'
        ? 'processing'
        : job.status === 'failed'
          ? 'failed'
          : job.status === 'cancelled'
            ? 'cancelled'
            : job.status === 'sent'
              ? 'sent'
              : 'pending';

    const eligibility = evaluateResendEligibility({
      source: 'outbox',
      jobType: job.job_type,
      state,
      suppression,
    });

    if (!eligibility.allowed) {
      if (eligibility.reason === 'already_delivered' || eligibility.reason === 'processing_in_flight') {
        return conflict(eligibility.reason);
      }
      return jsonFail('VALIDATION', eligibility.reason, 422, { reason: eligibility.reason });
    }

    // Queue a new idempotent resend job (5-minute bucket prevents accidental double-click duplicates)
    const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
    const dedupeKey = `resend:${job.id}:${bucket}`;
    const existingTemplateData =
      job.template_data && typeof job.template_data === 'object' ? job.template_data : {};

    const { data: inserted, error: insertError } = await growth
      .from('email_jobs')
      .insert({
        job_type: job.job_type,
        status: 'pending',
        recipient_email: recipient,
        recipient_name: job.recipient_name ?? null,
        user_id: job.user_id ?? null,
        patient_id: job.patient_id ?? null,
        appointment_id: job.appointment_id ?? null,
        dedupe_key: dedupeKey,
        scheduled_for: new Date().toISOString(),
        template_data: {
          ...existingTemplateData,
          resend_of_job_id: job.id,
          resend_actor_id: auth.user.id,
          resend_reason: reason,
        },
      })
      .select('id')
      .maybeSingle();

    if (insertError) {
      const code = (insertError as { code?: string }).code;
      if (code === '23505') {
        return conflict('resend_already_queued_recently');
      }
      return internalError('resend_enqueue_failed', { details: insertError.message });
    }

    const newJobId = (inserted as { id?: string } | null)?.id ?? null;

    const { error: auditError } = await db.from('audit_logs').insert({
      user_id: auth.user.id,
      action: 'email_job_resend_queued',
      resource_type: 'email_job',
      resource_id: job.id,
      metadata: {
        job_type: job.job_type,
        new_job_id: newJobId,
        dedupe_key: dedupeKey,
        reason,
      },
    });

    if (auditError) {
      logger.warn('[admin/email/resend] Resend queued but audit log insert failed', {
        jobId: job.id,
        newJobId,
        auditError,
      });
    }

    return jsonOk({
      queued: true,
      originalJobId: job.id,
      newJobId,
      dedupeKey,
      auditLogged: !auditError,
    });
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[admin/email/resend] Unexpected error queueing resend', { details });
    return internalError('email_resend_failed', { details });
  }
};
