export type PushAttemptStatus =
  | "queued"
  | "accepted_by_fcm"
  | "token_invalid"
  | "transient_error"
  | "permanent_error"
  | "no_token";

export interface PushAttemptOutcome {
  status: PushAttemptStatus;
  providerHttpStatus: number | null;
  providerErrorCode: string | null;
  clearToken: boolean;
}

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function fcmErrorDetails(body: unknown): {
  status: string | null;
  fcmCode: string | null;
  hasBadRequestViolations: boolean;
} {
  const root = asRecord(body);
  const error = asRecord(root?.error);
  const details = Array.isArray(error?.details) ? error.details : [];
  const fcm = details
    .map(asRecord)
    .find((item) => String(item?.["@type"] ?? "").endsWith("google.firebase.fcm.v1.FcmError"));
  const badRequest = details
    .map(asRecord)
    .find((item) => String(item?.["@type"] ?? "").endsWith("google.rpc.BadRequest"));
  const violations = Array.isArray(badRequest?.fieldViolations)
    ? badRequest.fieldViolations
    : [];

  const rawStatus = typeof error?.status === "string" ? error.status : null;
  const rawFcmCode = typeof fcm?.errorCode === "string" ? fcm.errorCode : null;
  return {
    status: rawStatus,
    fcmCode: rawFcmCode,
    hasBadRequestViolations: violations.length > 0,
  };
}

function normalizedProviderCode(code: string | null): string | null {
  if (!code) return null;
  return /^[A-Z][A-Z0-9_]{0,79}$/.test(code) ? code : "FCM_PROVIDER_ERROR";
}

/**
 * Validate the portion of the FCM message that can make HTTP 400 INVALID_ARGUMENT
 * ambiguous. An INVALID_ARGUMENT response only invalidates the registration when
 * our own payload passed these checks and Firebase returned an FCM-specific error.
 */
export function isLocallyValidFcmMessage(message: unknown): boolean {
  const root = asRecord(message);
  if (!root || typeof root.token !== "string" || root.token.trim().length === 0) return false;

  const data = root.data === undefined ? {} : asRecord(root.data);
  if (!data) return false;

  for (const [key, value] of Object.entries(data)) {
    if (typeof value !== "string" || key.length === 0) return false;
    const normalized = key.toLowerCase();
    if (
      normalized === "from" ||
      normalized === "message_type" ||
      normalized === "gcm" ||
      normalized.startsWith("gcm.") ||
      normalized.startsWith("google.")
    ) return false;
  }

  // FCM limits the data payload to 4096 bytes for a normal device message.
  const dataBytes = new TextEncoder().encode(JSON.stringify(data)).byteLength;
  if (dataBytes > 4096) return false;

  const notification = root.notification;
  if (notification !== undefined) {
    const fields = asRecord(notification);
    if (!fields) return false;
    if (fields.title !== undefined && typeof fields.title !== "string") return false;
    if (fields.body !== undefined && typeof fields.body !== "string") return false;
  }

  return true;
}

/** Classifies only provider evidence. FCM acceptance is not handset delivery. */
export function classifyFcmResponse(
  httpStatus: number,
  body: unknown,
  locallyValidPayload: boolean,
): PushAttemptOutcome {
  if (httpStatus >= 200 && httpStatus < 300) {
    return {
      status: "accepted_by_fcm",
      providerHttpStatus: httpStatus,
      providerErrorCode: null,
      clearToken: false,
    };
  }

  const details = fcmErrorDetails(body);
  const providerCode = normalizedProviderCode(details.fcmCode ?? details.status);

  if (details.status === "UNREGISTERED" || details.fcmCode === "UNREGISTERED") {
    return {
      status: "token_invalid",
      providerHttpStatus: httpStatus,
      providerErrorCode: "UNREGISTERED",
      clearToken: true,
    };
  }

  // INVALID_ARGUMENT can mean a malformed message, invalid package name, or
  // invalid token. Clear only when the payload is locally valid and Firebase
  // identifies the failure as an FCM registration error (not BadRequest).
  if (
    details.status === "INVALID_ARGUMENT" &&
    details.fcmCode === "INVALID_ARGUMENT" &&
    locallyValidPayload &&
    !details.hasBadRequestViolations
  ) {
    return {
      status: "token_invalid",
      providerHttpStatus: httpStatus,
      providerErrorCode: "INVALID_ARGUMENT",
      clearToken: true,
    };
  }

  if (
    httpStatus === 408 ||
    httpStatus === 429 ||
    httpStatus >= 500 ||
    details.status === "QUOTA_EXCEEDED" ||
    details.status === "UNAVAILABLE" ||
    details.status === "INTERNAL"
  ) {
    return {
      status: "transient_error",
      providerHttpStatus: httpStatus,
      providerErrorCode: providerCode ?? "FCM_TRANSIENT_ERROR",
      clearToken: false,
    };
  }

  return {
    status: "permanent_error",
    providerHttpStatus: httpStatus,
    providerErrorCode: providerCode ?? "FCM_PERMANENT_ERROR",
    clearToken: false,
  };
}

export function noFcmTokenOutcome(): PushAttemptOutcome {
  return {
    status: "no_token",
    providerHttpStatus: null,
    providerErrorCode: "NO_TOKEN",
    clearToken: false,
  };
}

/**
 * Deletes a token only when the database still contains the exact token used by
 * the failed send. A concurrent registerFcmToken() rotation therefore survives.
 */
export async function clearFcmTokenIfUnchanged(
  supabaseAdmin: {
    from: (table: "profiles") => {
      update: (values: Record<string, unknown>) => {
        eq: (column: string, value: unknown) => {
          eq: (column: string, value: unknown) => {
            select: (columns: string) => {
              maybeSingle: () => PromiseLike<{ data: unknown; error: unknown }>;
            };
          };
        };
      };
    };
  },
  userId: string,
  usedToken: string,
): Promise<{ cleared: boolean; error: unknown }> {
  const result = await supabaseAdmin
    .from("profiles")
    .update({ fcm_token: null, device_platform: null })
    .eq("user_id", userId)
    .eq("fcm_token", usedToken)
    .select("user_id")
    .maybeSingle();

  return { cleared: Boolean(result.data), error: result.error };
}
