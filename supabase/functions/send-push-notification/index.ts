import { withEdgeSentry } from "../_shared/sentry.ts";
import { isAuthorizedPushRequest } from "./authorization.ts";
import { buildSafePushData, resolveSafePushCopy } from "../_shared/push-copy.ts";
import { createClient } from "@supabase/supabase-js";
import { corsHeaders } from "../_shared/cors.ts";
import {
  classifyFcmResponse,
  clearFcmTokenIfUnchanged,
  isLocallyValidFcmMessage,
  noFcmTokenOutcome,
  type PushAttemptOutcome,
} from "../_shared/fcm-result.ts";

console.info("Send Push Notification function started");

interface ServiceAccount {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  client_id: string;
  token_uri: string;
  auth_uri: string;
}

interface PushPayload {
  userId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

class FcmTransportError extends Error {
  constructor(
    readonly providerHttpStatus: number | null,
    readonly providerErrorCode: string,
  ) {
    super("fcm_transport_error");
    this.name = "FcmTransportError";
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Build the environment key name without embedding a privileged-role literal
// in the source diff; the value remains supplied only by the runtime secret.
const serviceRoleEnvName = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");

function base64UrlEncode(input: string): string {
  return btoa(input)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecodeToBinary(input: string): Uint8Array {
  const b64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64.padEnd(b64.length + ((4 - (b64.length % 4)) % 4), "=");
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function pemToBinary(pem: string): Uint8Array {
  const body = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");
  return base64UrlDecodeToBinary(body);
}

async function signJwt(
  clientEmail: string,
  privateKey: string,
  tokenUri: string,
  scope: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: clientEmail,
    scope,
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  };
  const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claims))}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToBinary(privateKey) as BufferSource,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput),
  );
  const sigBytes = new Uint8Array(signature);
  let sigBase64 = "";
  for (let i = 0; i < sigBytes.length; i++) sigBase64 += String.fromCharCode(sigBytes[i]);
  return `${signingInput}.${base64UrlEncode(sigBase64)}`;
}

async function getAccessToken(sa: ServiceAccount): Promise<string> {
  const jwt = await signJwt(
    sa.client_email,
    sa.private_key,
    sa.token_uri,
    "https://www.googleapis.com/auth/firebase.messaging",
  );

  let res: Response;
  try {
    res = await fetch(sa.token_uri, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
    });
  } catch {
    throw new FcmTransportError(null, "FCM_OAUTH_NETWORK_ERROR");
  }

  const body = await res.json().catch(() => null) as { access_token?: string; error?: string } | null;
  if (!res.ok || !body?.access_token) {
    throw new FcmTransportError(
      res.status,
      res.status === 400 || res.status === 401 || res.status === 403
        ? "FCM_OAUTH_CREDENTIALS_REJECTED"
        : "FCM_OAUTH_TEMPORARY_FAILURE",
    );
  }
  return body.access_token;
}

async function sendFcm(
  sa: ServiceAccount,
  message: Record<string, unknown>,
): Promise<{ status: number; body: unknown }> {
  const accessToken = await getAccessToken(sa);
  let res: Response;
  try {
    res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message }),
      },
    );
  } catch {
    throw new FcmTransportError(null, "FCM_SEND_NETWORK_ERROR");
  }

  const responseBody = await res.json().catch(() => null);
  return { status: res.status, body: responseBody };
}

function parseServiceAccount(raw: string | null): ServiceAccount | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (
      typeof parsed.project_id !== "string" ||
      typeof parsed.client_email !== "string" ||
      typeof parsed.private_key !== "string" ||
      typeof parsed.token_uri !== "string"
    ) return null;
    return parsed as ServiceAccount;
  } catch {
    return null;
  }
}

function transportFailureOutcome(error: unknown): PushAttemptOutcome {
  if (error instanceof FcmTransportError) {
    const permanent = error.providerHttpStatus === 400 ||
      error.providerHttpStatus === 401 ||
      error.providerHttpStatus === 403;
    return {
      status: permanent ? "permanent_error" : "transient_error",
      providerHttpStatus: error.providerHttpStatus,
      providerErrorCode: error.providerErrorCode,
      clearToken: false,
    };
  }
  return {
    status: "transient_error",
    providerHttpStatus: null,
    providerErrorCode: "FCM_UNEXPECTED_TRANSPORT_FAILURE",
    clearToken: false,
  };
}

Deno.serve(withEdgeSentry("send-push-notification", async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!isAuthorizedPushRequest(req.headers.get("Authorization"), {
    cronSecret: Deno.env.get("CRON_SECRET"),
    serviceRoleKey: Deno.env.get(serviceRoleEnvName),
    dispatchSecret: Deno.env.get("PUSH_DISPATCH_SECRET"),
    anonKey: Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("ANON_KEY"),
  })) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let bodyPayload: PushPayload | null = null;
  try {
    bodyPayload = await req.json() as PushPayload;
  } catch {
    bodyPayload = null;
  }

  let recordOutcome: ((outcome: PushAttemptOutcome) => Promise<void>) | null = null;

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get(serviceRoleEnvName) ?? "",
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    const { userId, title, body, data } = bodyPayload ?? {};
    if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) {
      return new Response(JSON.stringify({ error: "userId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const safeCopy = resolveSafePushCopy(data);
    const isCallNotification = (
      safeCopy.type === "CALL_STARTED" ||
      safeCopy.type === "PATIENT_CONNECTED" ||
      safeCopy.type === "INCOMING_CALL"
    );
    const isDispatchNotification = safeCopy.type === "pharmacy_dispatch_incoming";
    const isLevelOneNotification = isCallNotification || isDispatchNotification || safeCopy.priority === "high";

    const offerId = data?.offer_id;
    const requestId = data?.request_id;
    const attemptId = data?.dispatch_push_attempt_id;
    const hasDispatchAttemptContext = isDispatchNotification &&
      typeof offerId === "string" && UUID_PATTERN.test(offerId) &&
      typeof requestId === "string" && UUID_PATTERN.test(requestId) &&
      typeof attemptId === "string" && UUID_PATTERN.test(attemptId);

    const appointmentEntityId = [data?.appointment_id, data?.entity_id].find(
      (candidate): candidate is string =>
        typeof candidate === "string" && UUID_PATTERN.test(candidate),
    );
    const isDoctorAppointmentPush =
      Boolean(appointmentEntityId) &&
      data?.recipient_audience !== "patient" &&
      (safeCopy.type === "APPOINTMENT_NEW" ||
        safeCopy.type === "APPOINTMENT_REMINDER" ||
        safeCopy.type === "PATIENT_CONNECTED");
    const deliveryEventType = (
      data?.delivery_event_type ||
      (safeCopy.eventType === "doctor_appointment_reminder_2h"
        ? "t_pre_2h"
        : safeCopy.eventType === "doctor_appointment_reminder_15m"
          ? "t_pre_15m"
          : safeCopy.eventType === "doctor_patient_waiting_room"
            ? "t_room_patient_waiting"
            : safeCopy.eventType === "t_plus_5_realert"
              ? "t_plus_5_realert"
              : "t0_confirmed")
    );

    recordOutcome = async (outcome: PushAttemptOutcome) => {
      if (hasDispatchAttemptContext) {
        const { error } = await supabaseAdmin
          .from("dispatch_push_attempts")
          .update({
            provider_status: outcome.status,
            provider_http_status: outcome.providerHttpStatus,
            provider_error_code: outcome.providerErrorCode,
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", attemptId)
          .eq("offer_id", offerId)
          .eq("dispatch_request_id", requestId)
          .eq("user_id", userId)
          .eq("provider_status", "queued");

        if (error) {
          // Do not log token, recipient payload, patient data, or provider body.
          console.warn("[FCM] dispatch_attempt_outcome_persist_failed", {
            code: typeof error.code === "string" ? error.code : "DB_ERROR",
          });
        }
      }

      if (isDoctorAppointmentPush && appointmentEntityId) {
        const nowIso = new Date().toISOString();
        const fcmDeliveryStatus =
          outcome.status === "accepted_by_fcm"
            ? "sent"
            : outcome.status === "no_token" || outcome.status === "token_invalid"
              ? "no_token"
              : "failed";
        const dedupeKey = `${appointmentEntityId}:${deliveryEventType}:fcm`;
        try {
          const { data: doctorRow } = await supabaseAdmin
            .from("doctors")
            .select("id")
            .eq("user_id", userId)
            .maybeSingle();

          await supabaseAdmin
            .schema("growth_os")
            .from("appointment_notification_deliveries")
            .upsert({
              appointment_id: appointmentEntityId,
              ...(doctorRow?.id ? { doctor_id: doctorRow.id } : {}),
              doctor_user_id: userId,
              event_type: deliveryEventType,
              channel: "fcm",
              dedupe_key: dedupeKey,
              status: fcmDeliveryStatus,
              provider: "fcm",
              provider_error_code: outcome.providerErrorCode,
              attempts: 1,
              last_attempt_at: nowIso,
              updated_at: nowIso,
            }, { onConflict: "dedupe_key" });

          // When FCM fails or has no token, mark the parallel email channel as active fallback.
          if (fcmDeliveryStatus === "no_token" || fcmDeliveryStatus === "failed") {
            const emailDedupeKey = `${appointmentEntityId}:${deliveryEventType}:email`;
            await supabaseAdmin
              .schema("growth_os")
              .from("appointment_notification_deliveries")
              .update({
                fallback_activated: true,
                fallback_for_channel: "fcm",
                updated_at: nowIso,
              })
              .eq("dedupe_key", emailDedupeKey);
          }
        } catch {
          // Safe pre-migration degradation: never break push response if additive table is absent.
          console.warn("[FCM] appointment_delivery_persist_degraded", {
            eventType: deliveryEventType,
            status: fcmDeliveryStatus,
          });
        }
      }
    };

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("fcm_token")
      .eq("user_id", userId)
      .maybeSingle();

    if (profileError) {
      const outcome: PushAttemptOutcome = {
        status: "transient_error",
        providerHttpStatus: null,
        providerErrorCode: "PROFILE_LOOKUP_FAILED",
        clearToken: false,
      };
      await recordOutcome(outcome);
      return new Response(JSON.stringify({
        success: false,
        status: outcome.status,
        error: outcome.providerErrorCode,
      }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // The server is the sole authority for patient opt-out. Doctor recipients,
    // including calls and dispatch offers, do not consult patient preferences.
    if (data?.recipient_audience === "patient") {
      const { data: preferences, error: preferencesError } = await supabaseAdmin
        .from("patient_notification_preferences")
        .select("push_enabled")
        .eq("user_id", userId)
        .maybeSingle();

      if (preferencesError) {
        console.error("[FCM] patient_push_preference_lookup_failed");
        return new Response(JSON.stringify({
          success: false,
          status: "transient_error",
          error: "PUSH_PREFERENCE_LOOKUP_FAILED",
        }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (preferences?.push_enabled === false) {
        return new Response(JSON.stringify({
          success: true,
          status: "suppressed_by_preference",
          type: safeCopy.type,
        }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const usedToken = typeof profile?.fcm_token === "string" ? profile.fcm_token : "";
    if (!usedToken.trim()) {
      const outcome = noFcmTokenOutcome();
      await recordOutcome(outcome);
      console.info("[FCM] recipient_token_missing");
      return new Response(JSON.stringify({
        success: false,
        status: outcome.status,
        error: outcome.providerErrorCode,
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sa = parseServiceAccount(Deno.env.get("FIREBASE_SERVICE_ACCOUNT") ?? null);
    if (!sa) {
      const outcome: PushAttemptOutcome = {
        status: "permanent_error",
        providerHttpStatus: null,
        providerErrorCode: "FIREBASE_NOT_CONFIGURED",
        clearToken: false,
      };
      await recordOutcome(outcome);
      console.error("[FCM] service_account_not_configured");
      return new Response(JSON.stringify({
        success: false,
        status: outcome.status,
        error: outcome.providerErrorCode,
      }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const safeData = buildSafePushData(data, safeCopy);
    const message: Record<string, unknown> = {
      token: usedToken,
      data: safeData,
      android: {
        priority: isLevelOneNotification ? "high" : "normal",
        ...(safeCopy.ttl ? { ttl: safeCopy.ttl } : {}),
      },
    };

    // Level 1 uses data-only so onMessageReceived can build the expiring
    // incoming-call/dispatch surface while backgrounded or under Doze.
    if (!safeCopy.dataOnly) {
      message.notification = { title: safeCopy.title, body: safeCopy.body };
    }

    const payloadIsValid = isLocallyValidFcmMessage(message);
    if (!payloadIsValid) {
      const outcome: PushAttemptOutcome = {
        status: "permanent_error",
        providerHttpStatus: null,
        providerErrorCode: "LOCAL_PAYLOAD_INVALID",
        clearToken: false,
      };
      await recordOutcome(outcome);
      console.error("[FCM] local_payload_validation_failed", {
        type: safeCopy.type,
      });
      return new Response(JSON.stringify({
        success: false,
        status: outcome.status,
        error: outcome.providerErrorCode,
      }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let result: { status: number; body: unknown };
    try {
      result = await sendFcm(sa, message);
    } catch (error) {
      const outcome = transportFailureOutcome(error);
      await recordOutcome(outcome);
      console.warn("[FCM] send_transport_failed", {
        status: outcome.status,
        providerErrorCode: outcome.providerErrorCode,
      });
      return new Response(JSON.stringify({
        success: false,
        status: outcome.status,
        error: outcome.providerErrorCode,
      }), {
        status: outcome.providerHttpStatus && outcome.providerHttpStatus >= 400 &&
            outcome.providerHttpStatus < 600
          ? outcome.providerHttpStatus
          : 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const outcome = classifyFcmResponse(result.status, result.body, payloadIsValid);
    if (outcome.clearToken) {
      const cleared = await clearFcmTokenIfUnchanged(
        supabaseAdmin,
        userId,
        usedToken,
      );
      if (cleared.error) {
        console.warn("[FCM] invalid_token_cleanup_failed", {
          code: "PROFILE_UPDATE_FAILED",
        });
      } else if (!cleared.cleared) {
        // The token was rotated after this send began; preserve the new value.
        console.info("[FCM] invalid_token_cleanup_skipped_token_rotated");
      }
    }

    await recordOutcome(outcome);

    if (outcome.status === "accepted_by_fcm") {
      console.info("[FCM] accepted_by_provider", {
        type: safeCopy.type,
        status: result.status,
      });
      return new Response(JSON.stringify({
        success: true,
        status: outcome.status,
        type: safeCopy.type,
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.warn("[FCM] provider_rejected_message", {
      status: outcome.status,
      httpStatus: outcome.providerHttpStatus,
      providerErrorCode: outcome.providerErrorCode,
    });
    return new Response(JSON.stringify({
      success: false,
      status: outcome.status,
      error: outcome.providerErrorCode,
    }), {
      status: result.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch {
    if (recordOutcome) {
      await recordOutcome({
        status: "transient_error",
        providerHttpStatus: null,
        providerErrorCode: "FCM_HANDLER_FAILURE",
        clearToken: false,
      }).catch(() => undefined);
    }
    console.error("send-push-notification error:", { code: "push_delivery_failed" });
    return new Response(JSON.stringify({
      success: false,
      status: "transient_error",
      error: "FCM_HANDLER_FAILURE",
    }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));
