/**
 * POST /api/webhooks/brevo
 * Signed, idempotent Brevo transactional/marketing webhook receiver.
 * - Verifies HMAC-SHA256 signature (`x-sib-signature` / `x-brevo-signature`)
 *   OR shared secret token (`Authorization: Bearer` / `x-brevo-webhook-token` / `x-webhook-token`).
 * - Stores normalized events idempotently in `growth_os.email_events` and mirrors
 *   non-duplicate events into `public.email_events_log`.
 * - Reconciles hard bounces / complaints against `growth_os.email_jobs` and
 *   updates marketing opt-out (`profiles.newsletter_subscribed = false`) on unsubscribe/spam.
 */
import type { APIRoute } from 'astro';
import { logger } from '@autamedica/shared';
import { createAstroAdminClient } from '@/lib/supabase';
import {
  normalizeEmailEventType,
  normalizeMessageId,
  sanitizeProviderError,
} from '@/lib/email/email-observability';

export const prerender = false;

const JSON_HEADERS = { 'Content-Type': 'application/json' } as const;

type BrevoWebhookEvent = Record<string, unknown>;

function json(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function resolveWebhookSecret(runtimeEnv?: Record<string, unknown> | null): string {
  const fromRuntime = runtimeEnv?.BREVO_WEBHOOK_SECRET;
  if (typeof fromRuntime === 'string' && fromRuntime.trim()) return fromRuntime.trim();
  const fromImport = import.meta.env.BREVO_WEBHOOK_SECRET;
  return typeof fromImport === 'string' ? fromImport.trim() : '';
}

function timingSafeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left[index] ^ right[index];
  }
  return diff === 0;
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64(bytes: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(bytes)) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

async function computeHmacSha256(secret: string, payload: string): Promise<{ hex: string; base64: string }> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return { hex: bytesToHex(signature), base64: bytesToBase64(signature) };
}

async function isValidBrevoRequest(request: Request, rawBody: string, secret: string): Promise<boolean> {
  if (!secret) return false;

  // 1. Token auth (Brevo Transactional Webhook Bearer / custom header)
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? '';
  if (bearer && timingSafeEqual(bearer, secret)) return true;

  const customToken =
    request.headers.get('x-brevo-webhook-token')?.trim() ??
    request.headers.get('x-webhook-token')?.trim() ??
    '';
  if (customToken && timingSafeEqual(customToken, secret)) return true;

  // 2. HMAC-SHA256 body signature (hex or base64, optional sha256= prefix)
  const signatureHeader =
    request.headers.get('x-brevo-signature')?.trim() ??
    request.headers.get('x-sib-signature')?.trim() ??
    '';
  if (!signatureHeader) return false;

  const normalizedSig = signatureHeader.replace(/^sha256=/i, '').trim();
  const { hex, base64 } = await computeHmacSha256(secret, rawBody);
  return timingSafeEqual(normalizedSig.toLowerCase(), hex) || timingSafeEqual(normalizedSig, base64);
}

function readString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function parseOccurredAt(event: BrevoWebhookEvent): string {
  const tsEvent = event.ts_event ?? event.ts_epoch ?? event.ts;
  if (typeof tsEvent === 'number' && Number.isFinite(tsEvent)) {
    const ms = tsEvent > 1e12 ? tsEvent : tsEvent * 1000;
    return new Date(ms).toISOString();
  }
  const dateStr = readString(event.date);
  if (dateStr) {
    const parsed = new Date(dateStr);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

async function buildDeterministicEventId(
  event: BrevoWebhookEvent,
  email: string,
  rawEventType: string,
  messageId: string | null,
  occurredAt: string,
): Promise<string> {
  const explicitId =
    readString(event.uuid) ??
    readString(event.event_id) ??
    (readString(event.id) ? `${readString(event.id)}:${rawEventType}:${readString(event.ts_event ?? event.ts) ?? occurredAt}` : null);
  if (explicitId) return `brevo:${explicitId}`;

  const material = `${email}|${rawEventType}|${messageId ?? ''}|${readString(event.ts_event ?? event.ts_epoch ?? event.ts) ?? occurredAt}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(material));
  return `brevo:${bytesToHex(digest).slice(0, 32)}`;
}

async function reconcileJobFromEvent(
  admin: ReturnType<typeof createAstroAdminClient>,
  rawMessageId: string | null,
  normalizedEvent: ReturnType<typeof normalizeEmailEventType>,
  reason: string | null,
): Promise<void> {
  const normalizedMid = normalizeMessageId(rawMessageId);
  if (!normalizedMid) return;
  if (normalizedEvent !== 'hard_bounce' && normalizedEvent !== 'complained' && normalizedEvent !== 'failed') {
    return;
  }

  const candidateIds = Array.from(new Set([rawMessageId, normalizedMid, `<${normalizedMid}>`].filter(Boolean) as string[]));
  const errorLabel =
    normalizedEvent === 'complained'
      ? `webhook_complained: ${reason ?? 'spam_complaint'}`
      : normalizedEvent === 'hard_bounce'
        ? `webhook_hard_bounce: ${reason ?? 'permanent_bounce'}`
        : `webhook_failed: ${reason ?? 'delivery_error'}`;

  try {
    const growth = (admin as unknown as {
      schema(name: string): {
        from(table: string): {
          update(patch: Record<string, unknown>): {
            in(column: string, values: string[]): Promise<{ error: unknown }>;
          };
        };
      };
    }).schema('growth_os');

    await growth
      .from('email_jobs')
      .update({
        last_error: sanitizeProviderError(errorLabel),
      })
      .in('provider_message_id', candidateIds);
  } catch (err) {
    logger.warn('[Webhook Brevo] Non-blocking job reconciliation failed', { err });
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  const rawBody = await request.text();
  const secret = resolveWebhookSecret(locals.runtime?.env);

  if (!secret) {
    logger.error('[Webhook Brevo] Missing BREVO_WEBHOOK_SECRET');
    return json({ error: 'webhook_secret_not_configured' }, 500);
  }

  if (!(await isValidBrevoRequest(request, rawBody, secret))) {
    logger.warn('[Webhook Brevo] Invalid webhook signature or token');
    return json({ error: 'invalid_signature' }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }

  const events: BrevoWebhookEvent[] = Array.isArray(payload)
    ? payload.filter((item): item is BrevoWebhookEvent => Boolean(item && typeof item === 'object'))
    : payload && typeof payload === 'object'
      ? [payload as BrevoWebhookEvent]
      : [];

  if (events.length === 0) {
    return json({ error: 'empty_payload' }, 400);
  }

  try {
    const admin = createAstroAdminClient(locals.runtime?.env);
    const growth = (admin as unknown as {
      schema(name: string): {
        from(table: string): {
          select(cols: string): {
            eq(col: string, val: string): {
              eq(col: string, val: string): {
                maybeSingle(): Promise<{ data: { id?: unknown } | null; error: unknown }>;
              };
            };
          };
          upsert(
            row: Record<string, unknown>,
            options: { onConflict: string; ignoreDuplicates?: boolean },
          ): Promise<{ error: { message?: string } | null }>;
        };
      };
    }).schema('growth_os');

    let processed = 0;
    let duplicated = 0;

    for (const event of events) {
      const email = (readString(event.email) ?? 'desconocido').toLowerCase();
      const rawEventType = readString(event.event) ?? 'unknown';
      const normalizedType = normalizeEmailEventType(rawEventType);
      const rawMessageId = readString(event['message-id']) ?? readString(event.messageId);
      const subject = readString(event.subject);
      const occurredAt = parseOccurredAt(event);
      const providerEventId = await buildDeterministicEventId(
        event,
        email,
        rawEventType,
        normalizeMessageId(rawMessageId),
        occurredAt,
      );
      const reason = sanitizeProviderError(
        readString(event.reason) ?? readString(event.error) ?? readString(event.tag),
      );

      // Check idempotency first so duplicates never inflate public.email_events_log
      const { data: existing } = await growth
        .from('email_events')
        .select('id')
        .eq('provider', 'brevo')
        .eq('provider_event_id', providerEventId)
        .maybeSingle();

      if (existing?.id) {
        duplicated += 1;
        continue;
      }

      const { error: upsertError } = await growth.from('email_events').upsert(
        {
          provider: 'brevo',
          provider_event_id: providerEventId,
          event_type: rawEventType,
          message_id: rawMessageId,
          subject,
          from_email: readString(event.sender_email) ?? 'contacto@autamedica.com',
          recipient_email: email,
          recipient_emails: email !== 'desconocido' ? [email] : [],
          tags: Array.isArray(event.tags) ? { tags: event.tags } : event.tag ? { tag: event.tag } : {},
          occurred_at: occurredAt,
          payload: event,
          processed_at: new Date().toISOString(),
          processing_error: null,
        },
        { onConflict: 'provider,provider_event_id', ignoreDuplicates: true },
      );

      if (upsertError) {
        const details = upsertError.message ?? 'email_events_upsert_failed';
        logger.error('[Webhook Brevo] Failed to store canonical event', {
          providerEventId,
          rawEventType,
          details,
        });
        return json({ error: 'store_failed', details }, 500);
      }

      const metadata: Record<string, unknown> = {
        ...event,
        provider_event_id: providerEventId,
        normalized_event_type: normalizedType,
      };
      delete metadata.email;
      delete metadata.event;

      const { error: logError } = await (admin.from('email_events_log' as never) as unknown as {
        insert(row: Record<string, unknown>): Promise<{ error: unknown }>;
      }).insert({
        email,
        event_type: rawEventType,
        provider: 'brevo',
        provider_message_id: rawMessageId,
        subject,
        metadata,
      });

      if (logError) {
        logger.warn('[Webhook Brevo] Mirror insert into email_events_log failed', {
          providerEventId,
          logError,
        });
      }

      await reconcileJobFromEvent(admin, rawMessageId, normalizedType, reason);

      // Marketing opt-out / spam complaint updates newsletter preference only (transactional essential preserved)
      if ((normalizedType === 'unsubscribed' || normalizedType === 'complained') && email !== 'desconocido') {
        try {
          await (admin.from('profiles' as never) as unknown as {
            update(patch: Record<string, unknown>): {
              ilike(col: string, val: string): Promise<{ error: unknown }>;
            };
          })
            .update({ newsletter_subscribed: false })
            .ilike('email', email);
        } catch (optOutErr) {
          logger.warn('[Webhook Brevo] Could not update newsletter opt-out', { optOutErr });
        }
      }

      processed += 1;
    }

    return json({ received: true, processed, duplicated });
  } catch (error) {
    const details = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    logger.error('[Webhook Brevo] Error procesando payload', { error, details });
    return json({ error: 'internal_server_error', details }, 500);
  }
};

export const OPTIONS: APIRoute = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers':
        'Content-Type, Authorization, x-brevo-signature, x-sib-signature, x-brevo-webhook-token, x-webhook-token',
    },
  });
};
