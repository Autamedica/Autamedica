/* eslint-disable @typescript-eslint/no-explicit-any */
import type { APIRoute } from 'astro';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@autamedica/types';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import { isUndefinedColumnError, resolveQaEmailRouting } from '@/lib/admin/country-qa-governance';
import { runDoctorAgendaLifecycleSweep } from '@/lib/doctors/services/doctor-agenda-lifecycle.service';
import { AUTAMEDICA_FROM, type RenderedEmail } from '@/lib/email/autamedica-template';
import {
  buildSuppressionMap,
  deduplicateEmailEvents,
  isEssentialTransactionalType,
  isQaAllowedRecipient,
  resolveEmailCountry,
  resolveEmailLocale,
  resolveEnvSnapshot,
  resolveProviderRoute,
  sanitizeProviderError,
  type EmailEventSourceRow,
  type EmailProviderId,
  type EmailSuppressionRecord,
  type ProfileEmailPreferenceRow,
} from '@/lib/email/email-observability';
import {
  renderEmailTemplateByType,
  type BrevoTemplateParams,
} from '@/lib/email/email-templates-catalog';
import { evaluateEmailJobExpiration } from '@/lib/email/email-job-expiration';
import {
  hasChannelDeliveryAlreadySucceeded,
  recordAppointmentNotificationDelivery,
  resolveDoctorNotificationEventFromJob,
} from '@/lib/notifications/delivery-tracker';
import { enqueueDueDoctorAppointmentReminders } from '@/lib/notifications/doctor-external-notifications';

export const prerender = false;

const JSON_HEADERS = { 'Content-Type': 'application/json' } as const;
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;

type RuntimeEnv = Record<string, unknown> | null | undefined;
type AdminClient = SupabaseClient<Database>;

type EmailJob = {
  id: string;
  job_type: string;
  recipient_email: string;
  recipient_name: string | null;
  user_id?: string | null;
  patient_id?: string | null;
  appointment_id?: string | null;
  dedupe_key?: string | null;
  template_data: Record<string, unknown> | null;
  attempts: number;
  max_attempts: number;
  created_at?: string | null;
  scheduled_for?: string | null;
};

type AppointmentExpirationRow = {
  id: string;
  status?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  doctor_id?: string | null;
};

function json(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function readEnv(runtimeEnv: RuntimeEnv, key: string): string {
  const runtimeValue = runtimeEnv?.[key];
  if (typeof runtimeValue === 'string' && runtimeValue.length > 0) return runtimeValue;

  const importValue = (import.meta.env as Record<string, unknown>)[key];
  return typeof importValue === 'string' ? importValue : '';
}

function mergedEnv(runtimeEnv: RuntimeEnv): Record<string, unknown> {
  return {
    ...(import.meta.env as unknown as Record<string, unknown>),
    ...(runtimeEnv ?? {}),
  };
}

function isAuthorized(request: Request, runtimeEnv: RuntimeEnv): boolean {
  if (import.meta.env.DEV && import.meta.env.AUTH_BYPASS === 'true') {
    logger.info('[process-email-jobs] Bypassing authorization check due to DEV + AUTH_BYPASS=true');
    return true;
  }

  // #1429: accept either configured secret. The newsletter cron worker sends
  // TRIGGER_KEY while Pages also carries CRON_SECRET for other consumers;
  // picking only the first silently 401s every minute cron invocation.
  const secrets = [readEnv(runtimeEnv, 'CRON_SECRET'), readEnv(runtimeEnv, 'TRIGGER_KEY')].filter(
    (value) => value.length > 0,
  );
  if (secrets.length === 0) return false;

  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const triggerKey = request.headers.get('x-trigger-key');
  return secrets.some((secret) => bearer === secret || triggerKey === secret);
}

function numberParam(url: URL, name: string, fallback: number): number {
  const raw = url.searchParams.get(name);
  const parsed = raw ? Number(raw) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), 1), MAX_LIMIT);
}

async function sendViaResend(
  runtimeEnv: RuntimeEnv,
  job: EmailJob,
  email: RenderedEmail,
): Promise<string> {
  const apiKey = readEnv(runtimeEnv, 'RESEND_API_KEY');
  if (!apiKey) throw new Error('RESEND_API_KEY no configurada');

  const fromEmail = readEnv(runtimeEnv, 'FROM_EMAIL') || AUTAMEDICA_FROM.email;
  const fromName = readEnv(runtimeEnv, 'FROM_NAME') || AUTAMEDICA_FROM.name;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: `${fromName} <${fromEmail}>`,
      to: [job.recipient_email],
      subject: email.subject,
      html: email.html,
      text: email.text,
      tags: [
        { name: 'source', value: 'autamedica_email_jobs' },
        { name: 'job_type', value: job.job_type },
      ],
    }),
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Resend ${response.status}: ${body}`);
  }

  const parsed = JSON.parse(body) as { id?: string };
  return parsed.id ?? '';
}

async function sendViaBrevo(
  runtimeEnv: RuntimeEnv,
  job: EmailJob,
  rendered: RenderedEmail,
  params: BrevoTemplateParams,
): Promise<string> {
  const apiKey = readEnv(runtimeEnv, 'BREVO_API_KEY');
  if (!apiKey) throw new Error('BREVO_API_KEY no configurada');

  const fromEmail = readEnv(runtimeEnv, 'FROM_EMAIL') || AUTAMEDICA_FROM.email;
  const fromName = readEnv(runtimeEnv, 'FROM_NAME') || AUTAMEDICA_FROM.name;

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: { name: fromName, email: fromEmail },
      to: [{ email: job.recipient_email, name: job.recipient_name || job.recipient_email }],
      subject: rendered.subject,
      htmlContent: rendered.html,
      textContent: rendered.text,
      params,
      tags: ['transactional', 'autamedica', job.job_type],
    }),
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Brevo SMTP ${response.status}: ${body}`);
  }

  const parsed = JSON.parse(body) as { messageId?: string };
  return parsed.messageId ?? '';
}

async function enqueueDueReminders(admin: AdminClient, limit: number): Promise<number> {
  const { data, error } = await (admin as any)
    .schema('growth_os')
    .rpc('enqueue_anamnesis_reminders', { batch_limit: limit, min_profile_age: '2 hours' });

  if (error) {
    logger.error('[email-jobs] Failed to enqueue anamnesis reminders', { error });
    throw new Error(error.message);
  }

  return typeof data === 'number' ? data : 0;
}

async function loadPendingJobs(admin: AdminClient, limit: number): Promise<EmailJob[]> {
  const { data, error } = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .select(
      'id, job_type, recipient_email, recipient_name, user_id, patient_id, appointment_id, dedupe_key, template_data, attempts, max_attempts, created_at, scheduled_for',
    )
    .eq('status', 'pending')
    .lte('scheduled_for', new Date().toISOString())
    .order('scheduled_for', { ascending: true })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data ?? []) as EmailJob[];
}

async function loadAppointmentsForJobs(
  admin: AdminClient,
  jobs: EmailJob[],
): Promise<Map<string, AppointmentExpirationRow>> {
  const map = new Map<string, AppointmentExpirationRow>();
  const appointmentIds = Array.from(
    new Set(
      jobs
        .map((job) => {
          if (typeof job.appointment_id === 'string' && job.appointment_id.trim()) {
            return job.appointment_id.trim();
          }
          const fromData = job.template_data?.appointment_id;
          return typeof fromData === 'string' && fromData.trim() ? fromData.trim() : '';
        })
        .filter(Boolean),
    ),
  );

  if (appointmentIds.length === 0) return map;

  try {
    const { data, error } = await (admin as any)
      .from('appointments')
      .select('id, status, start_time, end_time, doctor_id')
      .in('id', appointmentIds)
      .limit(Math.max(appointmentIds.length, 100));

    if (!error && Array.isArray(data)) {
      for (const row of data as AppointmentExpirationRow[]) {
        if (row.id) map.set(row.id, row);
      }
    }
  } catch (err) {
    logger.warn('[email-jobs] Appointment expiration lookup degraded (non-blocking)', {
      count: appointmentIds.length,
      error: err instanceof Error ? err.message : 'lookup_failed',
    });
  }

  return map;
}

async function loadSuppressionContext(
  admin: AdminClient,
  emails: string[],
): Promise<{
  suppressions: Map<string, EmailSuppressionRecord>;
  profilesByEmail: Map<string, ProfileEmailPreferenceRow>;
}> {
  const uniqueEmails = Array.from(new Set(emails.map((email) => email.trim().toLowerCase()).filter(Boolean)));
  if (uniqueEmails.length === 0) {
    return { suppressions: new Map(), profilesByEmail: new Map() };
  }

  const [growthEventsRes, logEventsRes, profilesRes] = await Promise.all([
    (admin as any)
      .schema('growth_os')
      .from('email_events')
      .select('id, provider, provider_event_id, event_type, message_id, recipient_email, subject, occurred_at, received_at, payload')
      .in('recipient_email', uniqueEmails)
      .limit(500),
    (admin as any)
      .from('email_events_log')
      .select('id, provider, event_type, provider_message_id, email, subject, metadata, created_at')
      .in('email', uniqueEmails)
      .limit(500),
    (admin as any)
      .from('profiles')
      .select('user_id, email, newsletter_subscribed, country_code:residence_country_code')
      .in('email', uniqueEmails)
      .limit(200),
  ]);

  const rawEvents: EmailEventSourceRow[] = [
    ...((growthEventsRes?.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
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
    ...((logEventsRes?.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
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

  const profiles = (profilesRes?.data ?? []) as ProfileEmailPreferenceRow[];
  const profilesByEmail = new Map<string, ProfileEmailPreferenceRow>();
  for (const profile of profiles) {
    const email = (profile.email ?? '').trim().toLowerCase();
    if (email) profilesByEmail.set(email, profile);
  }

  const normalizedEvents = deduplicateEmailEvents(rawEvents);
  const suppressions = buildSuppressionMap(normalizedEvents, profiles);
  return { suppressions, profilesByEmail };
}

async function claimJob(
  admin: AdminClient,
  job: EmailJob,
  provider: EmailProviderId,
): Promise<boolean> {
  const { data, error } = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .update({
      status: 'processing',
      attempts: job.attempts + 1,
      last_error: null,
      provider,
    })
    .eq('id', job.id)
    .eq('status', 'pending')
    .select('id')
    .maybeSingle();

  if (error) throw new Error(error.message);
  return Boolean((data as { id?: string } | null)?.id);
}

async function markSent(
  admin: AdminClient,
  job: EmailJob,
  providerMessageId: string,
  provider: EmailProviderId,
  subject: string,
  fromEmail: string,
): Promise<void> {
  const sentAt = new Date().toISOString();
  const { error } = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .update({
      status: 'sent',
      provider,
      provider_message_id: providerMessageId || null,
      sent_at: sentAt,
      last_error: null,
    })
    .eq('id', job.id);

  if (error) throw new Error(error.message);

  // Immediately record canonical `sent` observability event so admin never sees 0 events after sending.
  const providerEventId = `job:${job.id}:sent:${job.attempts + 1}`;
  try {
    await (admin as any)
      .schema('growth_os')
      .from('email_events')
      .upsert(
        {
          provider,
          provider_event_id: providerEventId,
          event_type: provider === 'resend' ? 'email.sent' : 'sent',
          message_id: providerMessageId || null,
          subject,
          from_email: fromEmail,
          recipient_email: job.recipient_email.trim().toLowerCase(),
          recipient_emails: [job.recipient_email.trim().toLowerCase()],
          tags: { source: 'autamedica_email_jobs', job_type: job.job_type },
          occurred_at: sentAt,
          payload: {
            source: 'outbox_dispatch',
            job_id: job.id,
            job_type: job.job_type,
            dedupe_key: job.dedupe_key ?? null,
          },
          processed_at: sentAt,
          processing_error: null,
        },
        { onConflict: 'provider,provider_event_id', ignoreDuplicates: true },
      );

    await (admin as any).from('email_events_log').insert({
      email: job.recipient_email.trim().toLowerCase(),
      event_type: 'sent',
      provider,
      provider_message_id: providerMessageId || null,
      subject,
      metadata: {
        source: 'outbox_dispatch',
        job_id: job.id,
        job_type: job.job_type,
        provider_event_id: providerEventId,
      },
    });
  } catch (telemetryErr) {
    logger.warn('[email-jobs] Sent telemetry mirror failed (non-blocking)', {
      jobId: job.id,
      telemetryErr,
    });
  }
}

async function markCancelled(admin: AdminClient, jobId: string, reason: string): Promise<void> {
  const { error } = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .update({
      status: 'cancelled',
      last_error: sanitizeProviderError(reason),
    })
    .eq('id', jobId);

  if (error) throw new Error(error.message);
}

async function markFailed(
  admin: AdminClient,
  job: EmailJob,
  errorMessage: string,
  forceTerminal = false,
): Promise<void> {
  const nextStatus = forceTerminal || job.attempts + 1 >= job.max_attempts ? 'failed' : 'pending';
  const { error } = await (admin as any)
    .schema('growth_os')
    .from('email_jobs')
    .update({
      status: nextStatus,
      last_error: sanitizeProviderError(errorMessage) ?? errorMessage.slice(0, 2000),
    })
    .eq('id', job.id);

  if (error) throw new Error(error.message);
}

async function dispatchWithFallback(
  runtimeEnv: RuntimeEnv,
  job: EmailJob,
  rendered: RenderedEmail & { brevoParams: BrevoTemplateParams },
  route: { primary: EmailProviderId; fallback: EmailProviderId | null },
): Promise<{ provider: EmailProviderId; messageId: string; usedFallback: boolean }> {
  const sendWith = async (provider: EmailProviderId): Promise<string> => {
    if (provider === 'brevo') {
      return sendViaBrevo(runtimeEnv, job, rendered, rendered.brevoParams);
    }
    return sendViaResend(runtimeEnv, job, rendered);
  };

  try {
    const messageId = await sendWith(route.primary);
    return { provider: route.primary, messageId, usedFallback: false };
  } catch (primaryError) {
    if (!route.fallback) throw primaryError;
    const primaryMsg = primaryError instanceof Error ? primaryError.message : String(primaryError);
    logger.warn('[email-jobs] Primary provider failed; attempting fallback provider', {
      jobId: job.id,
      primary: route.primary,
      fallback: route.fallback,
      primaryMsg: sanitizeProviderError(primaryMsg),
    });
    const messageId = await sendWith(route.fallback);
    return { provider: route.fallback, messageId, usedFallback: true };
  }
}

async function handle(request: Request, runtimeEnv: RuntimeEnv, dryRunOverride?: boolean): Promise<Response> {
  if (!isAuthorized(request, runtimeEnv)) {
    return json({ error: 'unauthorized' }, 401);
  }

  const url = new URL(request.url);
  const limit = numberParam(url, 'limit', DEFAULT_LIMIT);
  const dryRun = dryRunOverride ?? url.searchParams.get('dry_run') === 'true';
  const admin = createAstroAdminClient(runtimeEnv);
  const envSnapshot = resolveEnvSnapshot(mergedEnv(runtimeEnv));
  const qaAllowlist = readEnv(runtimeEnv, 'EMAIL_QA_ALLOWLIST');

  if (dryRun) {
    const jobs = await loadPendingJobs(admin, limit);
    return json({
      dry_run: true,
      environment: envSnapshot.environment,
      safe_mode: envSnapshot.safeMode,
      pending: jobs.length,
      jobs: jobs.map((job) => {
        const locale = resolveEmailLocale({ templateData: job.template_data });
        const country = resolveEmailCountry({ templateData: job.template_data, locale });
        const route = resolveProviderRoute(job.job_type, {
          brevo: envSnapshot.brevoApiKeyConfigured,
          resend: envSnapshot.resendApiKeyConfigured,
        });
        const rendered = renderEmailTemplateByType({
          jobType: job.job_type,
          locale,
          country,
          recipientName: job.recipient_name,
          templateData: job.template_data,
        });
        return {
          id: job.id,
          job_type: job.job_type,
          locale,
          country,
          primary_provider: route.primary,
          fallback_provider: route.fallback,
          recipient_email: job.recipient_email,
          subject: rendered.subject,
        };
      }),
    });
  }

  // #1429: anamnesis reminder enqueue must never block doctor T-pre alerts,
  // the agenda presence sweep or transactional email processing. Production
  // cron returned 500 every minute after auth was fixed, before any of those
  // ran; keep the failure visible in the response instead of throwing.
  let enqueued = 0;
  let anamnesisError: string | null = null;
  try {
    enqueued = await enqueueDueReminders(admin, limit);
  } catch (anamnesisErr) {
    anamnesisError =
      anamnesisErr instanceof Error ? anamnesisErr.message : 'anamnesis_enqueue_failed';
    logger.warn('[email-jobs] Anamnesis reminder enqueue failed (non-blocking)', {
      error: anamnesisError,
    });
  }

  const stageErrors: Record<string, string> = {};
  let nurturingEnqueued = 0;
  try {
    const { data: nData, error: nRpcError } = await (admin as any)
      .schema('growth_os')
      .rpc('enqueue_nurturing_emails', { batch_limit: limit });
    if (nRpcError) stageErrors.nurturing = nRpcError.message ?? 'nurturing_rpc_error';
    nurturingEnqueued = typeof nData === 'number' ? nData : 0;
  } catch (nErr) {
    stageErrors.nurturing = nErr instanceof Error ? nErr.message : 'nurturing_enqueue_failed';
    logger.error('[email-jobs] Failed to enqueue nurturing emails', { error: nErr });
  }

  let doctorRemindersDispatched = 0;
  if (readEnv(runtimeEnv, 'DOCTOR_EXTERNAL_ALERTS_ENABLED') === 'true') {
    try {
      const doctorReminders = await enqueueDueDoctorAppointmentReminders(admin, runtimeEnv, {
        limit,
      });
      doctorRemindersDispatched = doctorReminders.dispatched;
    } catch (docErr) {
      stageErrors.doctor_reminders = docErr instanceof Error ? docErr.message : 'doctor_reminder_sweep_failed';
      logger.warn('[email-jobs] Doctor pre-appointment reminder sweep failed (non-blocking)', {
        error: docErr instanceof Error ? docErr.message : 'doctor_reminder_sweep_failed',
      });
    }
  }

  // #1429: schedule the doctor agenda presence sweep from this existing
  // authenticated minute cron (worker -> POST with TRIGGER_KEY/CRON_SECRET),
  // so no separate cron/secret is needed. Runs only when an activation flag
  // is on; enqueue/reinforce stay gated by their own flags inside the sweep,
  // which is idempotent (dedupe keys) and never cancels confirmed turns.
  let doctorAgendaSweep: Record<string, unknown> | null = null;
  const agendaEnqueueEnabled =
    readEnv(runtimeEnv, 'DOCTOR_AGENDA_RECONFIRM_ENQUEUE_ENABLED') === 'true';
  const externalAlertsEnabled =
    readEnv(runtimeEnv, 'DOCTOR_EXTERNAL_ALERTS_ENABLED') === 'true';
  if (agendaEnqueueEnabled || externalAlertsEnabled) {
    try {
      const report = await runDoctorAgendaLifecycleSweep(admin, runtimeEnv, {
        dryRun: false,
        enqueueEnabled: agendaEnqueueEnabled,
        reinforcePausedAppointmentsEnabled: externalAlertsEnabled,
        limit: 200,
      });
      doctorAgendaSweep = { ...report.summary };
    } catch (sweepErr) {
      stageErrors.doctor_agenda_sweep = sweepErr instanceof Error ? sweepErr.message : 'doctor_agenda_sweep_failed';
      logger.warn('[email-jobs] Doctor agenda presence sweep failed (non-blocking)', {
        error: sweepErr instanceof Error ? sweepErr.message : 'doctor_agenda_sweep_failed',
      });
    }
  }

  const jobs = await loadPendingJobs(admin, limit);
  const appointmentsById = await loadAppointmentsForJobs(admin, jobs);
  const now = new Date();
  const { suppressions, profilesByEmail } = await loadSuppressionContext(
    admin,
    jobs.map((job) => job.recipient_email),
  );
  const results: Array<Record<string, unknown>> = [];
  const qaSinkEmail = readEnv(runtimeEnv, 'QA_EMAIL_SINK') || null;

  // Lookup explicit DB is_qa flags for recipient emails in one batch (gracefully falls back if not migrated yet).
  const qaProfileByEmail = new Map<string, { is_qa?: boolean | null; qa_marked_at?: string | null }>();
  const recipientEmails = [...new Set(jobs.map((j) => j.recipient_email?.trim().toLowerCase()).filter(Boolean))];
  if (recipientEmails.length > 0) {
    const qaLookup = await (admin as any)
      .from('profiles')
      .select('email, is_qa, qa_marked_at')
      .in('email', recipientEmails)
      .limit(Math.max(recipientEmails.length, 200));
    if (!qaLookup.error && Array.isArray(qaLookup.data)) {
      for (const row of qaLookup.data) {
        if (typeof row.email === 'string') {
          qaProfileByEmail.set(row.email.trim().toLowerCase(), row);
        }
      }
    } else if (qaLookup.error && !isUndefinedColumnError(qaLookup.error)) {
      logger.warn('[email-jobs] QA profile lookup failed, falling back to email signal detection', { error: qaLookup.error });
    }
  }

  for (const job of jobs) {
    const recipient = job.recipient_email.trim().toLowerCase();
    const profile = profilesByEmail.get(recipient);
    const resolvedAppointmentId =
      (typeof job.appointment_id === 'string' && job.appointment_id.trim()) ||
      (typeof job.template_data?.appointment_id === 'string' && job.template_data.appointment_id.trim()) ||
      null;
    const linkedAppointment = resolvedAppointmentId
      ? appointmentsById.get(resolvedAppointmentId) ?? null
      : null;
    const doctorEvent = resolvedAppointmentId
      ? resolveDoctorNotificationEventFromJob(job.job_type, job.template_data)
      : null;

    // 0. Historical / past-appointment expiration guardrail (Ref #1429):
    // NEVER dispatch stale historical jobs or reminders for appointments that already passed.
    const expiration = evaluateEmailJobExpiration({
      job,
      appointment: linkedAppointment,
      now,
    });
    if (expiration.expired && expiration.reason) {
      await markCancelled(admin, job.id, expiration.reason);
      if (resolvedAppointmentId && doctorEvent) {
        await recordAppointmentNotificationDelivery(admin, {
          appointmentId: resolvedAppointmentId,
          doctorId: linkedAppointment?.doctor_id ?? null,
          doctorUserId: job.user_id ?? null,
          eventType: doctorEvent,
          channel: 'email',
          status: 'expired',
          provider: 'outbox',
          providerErrorCode: expiration.reason,
          attempts: job.attempts,
        });
      }
      results.push({
        id: job.id,
        job_type: job.job_type,
        status: 'expired',
        reason: expiration.reason,
      });
      continue;
    }

    // 0b. Idempotency guardrail per (appointment, event, channel='email')
    if (resolvedAppointmentId && doctorEvent) {
      const alreadySent = await hasChannelDeliveryAlreadySucceeded(admin, {
        appointmentId: resolvedAppointmentId,
        eventType: doctorEvent,
        channel: 'email',
      });
      if (alreadySent) {
        await markCancelled(admin, job.id, 'duplicate_already_sent');
        results.push({
          id: job.id,
          job_type: job.job_type,
          status: 'cancelled',
          reason: 'duplicate_already_sent',
        });
        continue;
      }
    }

    const locale = resolveEmailLocale({
      templateData: job.template_data,
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
    });
    const country = resolveEmailCountry({
      templateData: job.template_data,
      profileCountry: profile?.care_country ?? profile?.country_code ?? null,
      locale,
    });
    const essential = isEssentialTransactionalType(job.job_type);
    const suppression = suppressions.get(recipient) ?? null;

    // 1. QA / safe mode protection: never send to real external inboxes in QA mode
    const jobIsQa = job.template_data?.qa_mode === true;
    if ((envSnapshot.safeMode || jobIsQa) && !isQaAllowedRecipient(recipient, qaAllowlist)) {
      await markCancelled(admin, job.id, 'qa_guard_blocked_real_recipient');
      results.push({
        id: job.id,
        job_type: job.job_type,
        status: 'cancelled',
        reason: 'qa_guard_blocked_real_recipient',
      });
      continue;
    }

    // 2. Suppression & opt-out enforcement
    if (suppression?.severity === 'permanent_suppression') {
      if (essential) {
        await markFailed(
          admin,
          job,
          `suppressed_${suppression.reason}: recipient_address_requires_correction`,
          true,
        );
        results.push({
          id: job.id,
          job_type: job.job_type,
          status: 'suppressed',
          reason: `suppressed_${suppression.reason}`,
        });
      } else {
        await markCancelled(admin, job.id, `suppressed_${suppression.reason}_marketing_blocked`);
        results.push({
          id: job.id,
          job_type: job.job_type,
          status: 'cancelled',
          reason: `suppressed_${suppression.reason}_marketing_blocked`,
        });
      }
      continue;
    }

    if (!essential && suppression?.blocksMarketing) {
      await markCancelled(admin, job.id, 'unsubscribed_marketing_opt_out');
      results.push({
        id: job.id,
        job_type: job.job_type,
        status: 'cancelled',
        reason: 'unsubscribed_marketing_opt_out',
      });
      continue;
    }

    // 3. Provider routing + fallback resolution
    const route = resolveProviderRoute(job.job_type, {
      brevo: envSnapshot.brevoApiKeyConfigured,
      resend: envSnapshot.resendApiKeyConfigured,
    });
    if (!route.primary) {
      const errorMsg = 'no_email_provider_configured';
      await markFailed(admin, job, errorMsg);
      results.push({ id: job.id, job_type: job.job_type, status: 'error', error: errorMsg });
      continue;
    }

    try {
      const claimed = await claimJob(admin, job, route.primary);
      if (!claimed) continue;

      const profileQa = qaProfileByEmail.get(recipient);
      const qaRouting = resolveQaEmailRouting({
        recipientEmail: job.recipient_email,
        isQaFlag: profileQa?.is_qa,
        qaMarkedAt: profileQa?.qa_marked_at,
        qaSinkEmail,
      });

      if (qaRouting.action === 'suppress_qa') {
        const reason = `qa_email_suppressed:${qaRouting.signal ?? 'qa_account'}`;
        await markCancelled(admin, job.id, reason);
        results.push({ id: job.id, job_type: job.job_type, status: 'qa_suppressed', reason });
        continue;
      }

      const routedJob: EmailJob =
        qaRouting.action === 'reroute_qa_sink' && qaRouting.effectiveRecipient
          ? { ...job, recipient_email: qaRouting.effectiveRecipient }
          : job;

      const rendered = renderEmailTemplateByType({
        jobType: routedJob.job_type,
        locale,
        country,
        recipientName: routedJob.recipient_name,
        templateData: routedJob.template_data,
      });

      const effectiveRendered = qaRouting.subjectPrefix
        ? {
            ...rendered,
            subject: `${qaRouting.subjectPrefix}${rendered.subject}`,
            brevoParams: {
              ...rendered.brevoParams,
              subject: `${qaRouting.subjectPrefix}${rendered.brevoParams.subject}`,
            },
          }
        : rendered;

      const dispatch = await dispatchWithFallback(runtimeEnv, routedJob, effectiveRendered, {
        primary: route.primary,
        fallback: route.fallback,
      });

      await markSent(
        admin,
        routedJob,
        dispatch.messageId,
        dispatch.provider,
        effectiveRendered.subject,
        envSnapshot.fromEmail,
      );

      if (resolvedAppointmentId && doctorEvent) {
        const isFallback = job.template_data?.fallback_for_fcm === true;
        await recordAppointmentNotificationDelivery(admin, {
          appointmentId: resolvedAppointmentId,
          doctorId: linkedAppointment?.doctor_id ?? null,
          doctorUserId: job.user_id ?? null,
          eventType: doctorEvent,
          channel: 'email',
          status: 'sent',
          provider: dispatch.provider,
          providerMessageId: dispatch.messageId,
          fallbackActivated: isFallback,
          fallbackForChannel: isFallback ? 'fcm' : null,
          attempts: job.attempts + 1,
        });
      }

      results.push({
        id: job.id,
        job_type: job.job_type,
        status: qaRouting.action === 'reroute_qa_sink' ? 'qa_rerouted' : 'sent',
        provider: dispatch.provider,
        used_fallback: dispatch.usedFallback,
        locale,
        country,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('[email-jobs] Failed job', {
        jobId: job.id,
        jobType: job.job_type,
        message: sanitizeProviderError(message),
      });
      await markFailed(admin, job, message);
      if (resolvedAppointmentId && doctorEvent) {
        await recordAppointmentNotificationDelivery(admin, {
          appointmentId: resolvedAppointmentId,
          doctorId: linkedAppointment?.doctor_id ?? null,
          doctorUserId: job.user_id ?? null,
          eventType: doctorEvent,
          channel: 'email',
          status: 'failed',
          provider: route.primary,
          providerErrorCode: sanitizeProviderError(message),
          attempts: job.attempts + 1,
        });
      }
      results.push({
        id: job.id,
        job_type: job.job_type,
        status: 'error',
        error: sanitizeProviderError(message),
      });
    }
  }

  return json({
    environment: envSnapshot.environment,
    safe_mode: envSnapshot.safeMode,
    enqueued,
    anamnesis_error: anamnesisError,
    nurturing_enqueued: nurturingEnqueued,
    doctor_reminders_dispatched: doctorRemindersDispatched,
    doctor_agenda_sweep: doctorAgendaSweep,
    stage_errors: stageErrors,
    processed: results.length,
    sent: results.filter((result) => result.status === 'sent' || result.status === 'qa_rerouted').length,
    expired: results.filter((result) => result.status === 'expired').length,
    suppressed: results.filter(
      (result) =>
        result.status === 'suppressed' ||
        result.status === 'cancelled' ||
        result.status === 'qa_suppressed',
    ).length,
    errors: results.filter((result) => result.status === 'error').length,
    results,
  });
}

async function handleSafely(
  request: Request,
  runtimeEnv: RuntimeEnv,
  dryRunOverride?: boolean,
): Promise<Response> {
  try {
    return await handle(request, runtimeEnv, dryRunOverride);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'email_jobs_failed';
    logger.error('[email-jobs] Unhandled failure', { error: sanitizeProviderError(message) });
    return json({ error: 'email_jobs_failed', detail: sanitizeProviderError(message) }, 500);
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  return handleSafely(request, locals.runtime?.env);
};

export const GET: APIRoute = async ({ request, locals }) => {
  const url = new URL(request.url);
  return handleSafely(request, locals.runtime?.env, url.searchParams.get('run') !== 'true');
};
