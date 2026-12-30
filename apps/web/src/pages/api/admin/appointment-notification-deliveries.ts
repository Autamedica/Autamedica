/* eslint-disable @typescript-eslint/no-explicit-any */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { badRequest, jsonOk } from '@/lib/api-helpers';
import { createAstroAdminClient } from '@/lib/supabase';
import { isMissingDeliveryTableError } from '@/lib/notifications/delivery-tracker';

export const prerender = false;

type RuntimeEnv = Record<string, unknown> | null | undefined;

interface DeliverySummary {
  total: number;
  queued: number;
  sent: number;
  delivered: number;
  failed: number;
  no_token: number;
  fallback_activated: number;
  fallback_activated_count: number;
  expired: number;
  suppressed: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readEnv(runtimeEnv: RuntimeEnv, key: string): string {
  const runtimeValue = runtimeEnv?.[key];
  if (typeof runtimeValue === 'string' && runtimeValue.length > 0) return runtimeValue;
  const importValue = (import.meta.env as Record<string, unknown>)[key];
  return typeof importValue === 'string' ? importValue : '';
}

function isCronAuthorized(request: Request, runtimeEnv: RuntimeEnv): boolean {
  const secret = readEnv(runtimeEnv, 'CRON_SECRET') || readEnv(runtimeEnv, 'TRIGGER_KEY');
  if (!secret) return false;
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const triggerKey = request.headers.get('x-trigger-key');
  return bearer === secret || triggerKey === secret;
}

/**
 * Read-only operational query endpoint for per-channel delivery status
 * (`sent`, `delivered`, `failed`, `no_token`, `fallback_activated`, `expired`, `suppressed`)
 * by appointment and event, strictly without PII.
 */
export const GET: APIRoute = async ({ request, locals }) => {
  const runtimeEnv = locals.runtime?.env;

  if (!isCronAuthorized(request, runtimeEnv)) {
    const auth = await withAuthRole(request, ADMIN_ROLES, locals);
    if (!isAuthed(auth)) return auth;
  }

  const url = new URL(request.url);
  const appointmentId = url.searchParams.get('appointmentId')?.trim() || null;
  const eventType = url.searchParams.get('eventType')?.trim() || null;
  const channel = url.searchParams.get('channel')?.trim() || null;
  const limitRaw = Number(url.searchParams.get('limit') ?? '50');
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.trunc(limitRaw), 1), 200) : 50;

  if (appointmentId && !UUID_RE.test(appointmentId)) {
    return badRequest('invalid_appointment_id');
  }

  try {
    const admin = createAstroAdminClient(runtimeEnv);
    let query = (admin as any)
      .schema('growth_os')
      .from('appointment_notification_deliveries')
      .select(
        'id, appointment_id, doctor_id, event_type, channel, status, provider, provider_error_code, fallback_activated, fallback_for_channel, attempts, last_attempt_at, delivered_at, created_at',
      )
      .order('created_at', { ascending: false })
      .limit(limit);

    if (appointmentId) query = query.eq('appointment_id', appointmentId);
    if (eventType) query = query.eq('event_type', eventType);
    if (channel) query = query.eq('channel', channel);

    const { data, error } = await query;
    if (error) {
      if (isMissingDeliveryTableError(error)) {
        return jsonOk({
          degraded: true,
          reason: 'migration_not_applied',
          summary: {
            total: 0,
            sent: 0,
            delivered: 0,
            failed: 0,
            no_token: 0,
            fallback_activated: 0,
            expired: 0,
            suppressed: 0,
          },
          deliveries: [],
        });
      }
      logger.error('[appointment-notification-deliveries] query failed', {
        code: (error as { code?: string }).code ?? 'DB_ERROR',
      });
      return jsonOk({ degraded: true, reason: 'query_failed', summary: { total: 0 }, deliveries: [] });
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const summary: DeliverySummary = {
      total: 0,
      queued: 0,
      sent: 0,
      delivered: 0,
      failed: 0,
      no_token: 0,
      fallback_activated: 0,
      fallback_activated_count: 0,
      expired: 0,
      suppressed: 0,
    };

    const statusKeys = new Set<keyof DeliverySummary>([
      'queued',
      'sent',
      'delivered',
      'failed',
      'no_token',
      'fallback_activated',
      'expired',
      'suppressed',
    ]);

    for (const row of rows) {
      summary.total += 1;
      const st = String(row.status ?? '') as keyof DeliverySummary;
      if (statusKeys.has(st)) {
        summary[st] += 1;
      }
      if (row.fallback_activated === true) {
        summary.fallback_activated_count += 1;
      }
    }

    return jsonOk({ degraded: false, summary, deliveries: rows });
  } catch (err) {
    logger.error('[appointment-notification-deliveries] GET error', {
      error: err instanceof Error ? err.message : 'unknown',
    });
    return jsonOk({ degraded: true, reason: 'endpoint_failed', summary: { total: 0 }, deliveries: [] });
  }
};
