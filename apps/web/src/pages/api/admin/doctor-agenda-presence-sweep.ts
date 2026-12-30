import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { ADMIN_ROLES, isAuthed, withAuthRole } from '@/lib/api-auth';
import { internalError, jsonOk } from '@/lib/api-helpers';
import { runDoctorAgendaLifecycleSweep } from '@/lib/doctors/services/doctor-agenda-lifecycle.service';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

type RuntimeEnv = Record<string, unknown> | null | undefined;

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

async function handle(
  request: Request,
  locals: Parameters<APIRoute>[0]['locals'],
  forceDryRun: boolean,
): Promise<Response> {
  const runtimeEnv = locals.runtime?.env;

  if (!isCronAuthorized(request, runtimeEnv)) {
    const auth = await withAuthRole(request, ADMIN_ROLES, locals);
    if (!isAuthed(auth)) return auth;
  }

  const url = new URL(request.url);
  const dryRun = forceDryRun || url.searchParams.get('dry_run') === 'true';
  const limitParam = Number(url.searchParams.get('limit') ?? '200');
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(Math.trunc(limitParam), 1), 500) : 200;

  // Activation gates: both default to false so merging never triggers mass sends.
  const enqueueEnabled = readEnv(runtimeEnv, 'DOCTOR_AGENDA_RECONFIRM_ENQUEUE_ENABLED') === 'true';
  const reinforceEnabled = readEnv(runtimeEnv, 'DOCTOR_EXTERNAL_ALERTS_ENABLED') === 'true';

  try {
    const admin = createAstroAdminClient(runtimeEnv);
    const report = await runDoctorAgendaLifecycleSweep(admin, runtimeEnv, {
      dryRun,
      enqueueEnabled,
      reinforcePausedAppointmentsEnabled: reinforceEnabled,
      limit,
    });
    return jsonOk(report);
  } catch (err) {
    logger.error('[doctor-agenda-presence-sweep] failed', {
      error: err instanceof Error ? err.message : 'sweep_failed',
    });
    return internalError('doctor_agenda_presence_sweep_failed');
  }
}

export const GET: APIRoute = async ({ request, locals }) => handle(request, locals, true);

export const POST: APIRoute = async ({ request, locals }) => handle(request, locals, false);
