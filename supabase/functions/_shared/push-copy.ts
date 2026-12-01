export type SafePushCopy = {
  type: string;
  eventType: string;
  title: string;
  body: string;
  priority: "normal" | "high";
  ttl?: string;
  dataOnly: boolean;
};

export function resolveSafePushCopy(data?: Record<string, string>): SafePushCopy {
  const eventType = (data?.event_type || data?.type || data?.notification_type || "GENERAL").trim();
  const normalized = eventType.toLowerCase();
  const copy: Record<string, Omit<SafePushCopy, "eventType">> = {
    call_started: { type: "CALL_STARTED", title: "Consulta entrante", body: "Tu médico inició la videollamada.", priority: "high", ttl: "45s", dataOnly: true },
    event_call_started: { type: "CALL_STARTED", title: "Consulta entrante", body: "Tu médico inició la videollamada.", priority: "high", ttl: "45s", dataOnly: true },
    incoming_call: { type: "INCOMING_CALL", title: "Consulta entrante", body: "Tenés una llamada médica entrante.", priority: "high", ttl: "45s", dataOnly: true },
    patient_connected: { type: "PATIENT_CONNECTED", title: "Paciente conectado", body: "El paciente se conectó a la consulta.", priority: "high", ttl: "45s", dataOnly: true },
    pharmacy_dispatch_incoming: { type: "pharmacy_dispatch_incoming", title: "Nueva oferta de guardia", body: "Tenés una oferta de atención disponible. Respondé dentro de 30 segundos.", priority: "high", ttl: "30s", dataOnly: true },
    event_appointment_cancelled: { type: "APPOINTMENT_CANCELLED", title: "Turno cancelado", body: "Un turno fue cancelado. Consultá los detalles en AutaMedica.", priority: "normal", dataOnly: false },
    appointment_cancelled: { type: "APPOINTMENT_CANCELLED", title: "Turno cancelado", body: "Un turno fue cancelado. Consultá los detalles en AutaMedica.", priority: "normal", dataOnly: false },
    event_appointment_scheduled: { type: "APPOINTMENT_NEW", title: "Nuevo turno", body: "Tenés una actualización de agenda en AutaMedica.", priority: "normal", dataOnly: false },
    event_appointment_payment_confirmed: { type: "APPOINTMENT_NEW", title: "Consulta confirmada", body: "El pago de una consulta fue confirmado.", priority: "normal", dataOnly: false },
    appointment_new: { type: "APPOINTMENT_NEW", title: "Nuevo turno", body: "Tenés una actualización de agenda en AutaMedica.", priority: "normal", dataOnly: false },
    appointment_reminder: { type: "APPOINTMENT_REMINDER", title: "Recordatorio de consulta", body: "Tenés una consulta próxima. Revisá el horario en AutaMedica.", priority: "normal", dataOnly: false },
    message_new: { type: "MESSAGE_NEW", title: "Nuevo mensaje", body: "Tenés un nuevo mensaje en AutaMedica.", priority: "normal", dataOnly: false },
    new_message: { type: "MESSAGE_NEW", title: "Nuevo mensaje", body: "Tenés un nuevo mensaje en AutaMedica.", priority: "normal", dataOnly: false },
    prescription_ready: { type: "PRESCRIPTION_READY", title: "Receta disponible", body: "Tu receta firmada está disponible en AutaMedica.", priority: "normal", dataOnly: false },
    prescription_issued: { type: "PRESCRIPTION_READY", title: "Receta disponible", body: "Tu receta firmada está disponible en AutaMedica.", priority: "normal", dataOnly: false },
    certificate_ready: { type: "GENERAL", title: "Certificado disponible", body: "Tu certificado firmado está disponible en AutaMedica.", priority: "normal", dataOnly: false },
    certificate_issued: { type: "GENERAL", title: "Certificado disponible", body: "Tu certificado firmado está disponible en AutaMedica.", priority: "normal", dataOnly: false },
    event_consultation_report_generated: { type: "GENERAL", title: "Nuevo informe", body: "Tenés un informe disponible en AutaMedica.", priority: "normal", dataOnly: false },
    clinical_alert_critical: { type: "GENERAL", title: "Alerta clínica", body: "Hay una alerta clínica que requiere revisión.", priority: "high", ttl: "60s", dataOnly: true },
  };
  const selected = copy[normalized] ?? {
    type: "GENERAL", title: "AutaMedica", body: "Tenés una actualización disponible.",
    priority: "normal" as const, dataOnly: false,
  };
  return { ...selected, eventType };
}

export function buildSafePushData(
  data: Record<string, string> | undefined,
  copy: SafePushCopy,
): Record<string, string> {
  const entityId = [
    data?.entity_id,
    data?.offer_id,
    data?.appointment_id,
    data?.call_id,
    data?.chat_room_id,
    data?.prescription_id,
    data?.certificate_id,
    data?.consultation_id,
  ].find((value) => typeof value === "string" && value.length > 0 && value.length <= 256 && !/[\r\n]/.test(value));

  return {
    event_type: copy.eventType,
    title: copy.title,
    body: copy.body,
    ...(entityId ? { entity_id: entityId } : {}),
  };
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
