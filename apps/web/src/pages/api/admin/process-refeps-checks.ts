import type { APIRoute } from 'astro';
import { jsonOk, serviceUnavailable, unauthorized } from '@/lib/api-helpers';
import { runRefepsBatch } from '@/lib/doctors/services/refeps-checks';
import { resolveBusDomainUrl, resolveBusTokenSecret } from '@/lib/runtime-env';
import { createAstroAdminClient } from '@/lib/supabase';

export const prerender = false;

const encoder = new TextEncoder();

async function sha256(value: string): Promise<Uint8Array> {
  const bytes = encoder.encode(value);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
}

async function constantTimeEqual(received: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(received), sha256(expected)]);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export const POST: APIRoute = async ({ request, locals }) => {
  const env = locals.runtime?.env;
  const cronSecret = env?.CRON_SECRET || import.meta.env.CRON_SECRET;
  const triggerKey = env?.TRIGGER_KEY || import.meta.env.TRIGGER_KEY;
  const secrets = [cronSecret, triggerKey].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  const triggerHeader = request.headers.get('x-trigger-key');
  const authHeader = request.headers.get('authorization');

  if (secrets.length === 0 || (!triggerHeader && !authHeader)) {
    return unauthorized();
  }

  let authorized = false;
  for (const secret of secrets) {
    if (triggerHeader && (await constantTimeEqual(triggerHeader, secret))) {
      authorized = true;
    }
    if (authHeader && (await constantTimeEqual(authHeader, `Bearer ${secret}`))) {
      authorized = true;
    }
  }
  if (!authorized) {
    return unauthorized();
  }
  try {
    const batch = await runRefepsBatch(createAstroAdminClient(env), resolveBusDomainUrl(env), resolveBusTokenSecret(env));
    return jsonOk(batch);
  } catch {
    return serviceUnavailable('REFEPS_BATCH_INCOMPLETE');
  }
};
