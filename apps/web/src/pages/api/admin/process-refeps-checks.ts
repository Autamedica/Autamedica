import type { APIRoute } from 'astro';
import { jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers';
import { runRefepsBatch } from '@/lib/doctors/services/refeps-checks';
import { resolveBusDomainUrl, resolveBusTokenSecret } from '@/lib/runtime-env';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime?.env;
  const secret = env?.CRON_SECRET || import.meta.env.CRON_SECRET || env?.TRIGGER_KEY || import.meta.env.TRIGGER_KEY;
  if (typeof secret !== 'string' || !secret ||
      (request.headers.get('x-trigger-key') !== secret && request.headers.get('authorization') !== `Bearer ${secret}`)) {
    return unauthorized();
  }
  try {
    const batch = await runRefepsBatch(createAstroAdminClient(env), resolveBusDomainUrl(env), resolveBusTokenSecret(env));
    return jsonOk(batch);
  } catch {
    return serviceUnavailable('REFEPS_BATCH_INCOMPLETE');
  }
};
