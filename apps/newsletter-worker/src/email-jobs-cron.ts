export const EMAIL_JOBS_CRON_USER_AGENT = "AutaMedica-EmailJobs-Cron/1.0";

export interface EmailJobsCronEnv {
  AUTAMEDICA_EMAIL_JOBS_URL?: string;
  TRIGGER_KEY?: string;
}

export interface EmailJobsFetchInit {
  method: "POST";
  redirect: "manual";
  headers: Record<string, string>;
  body: string;
}

export interface EmailJobsFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type EmailJobsFetch = (
  url: string,
  init: EmailJobsFetchInit,
) => Promise<EmailJobsFetchResponse>;

export interface CentralizedEmailJobsResult {
  ok: boolean;
  status: number;
  data?: Record<string, unknown>;
  error?: string;
}

/**
 * Invokes the centralized Astro `/api/admin/process-email-jobs` endpoint using
 * authenticated POST execution (never GET without `?run=true`, which silently
 * stays in dry_run mode). Uses the existing `TRIGGER_KEY` secret without
 * exposing it in URLs, request bodies, or error messages.
 */
export async function triggerCentralizedEmailJobs(
  env: EmailJobsCronEnv,
  fetchImpl: EmailJobsFetch = fetch,
): Promise<CentralizedEmailJobsResult> {
  const endpointUrl = env.AUTAMEDICA_EMAIL_JOBS_URL?.trim();
  if (!endpointUrl) {
    return { ok: false, status: 0, error: "EMAIL_JOBS_URL_MISSING" };
  }

  const triggerKey = env.TRIGGER_KEY?.trim();
  if (!triggerKey) {
    return { ok: false, status: 0, error: "EMAIL_JOBS_CRON_AUTH_MISSING" };
  }

  const response = await fetchImpl(endpointUrl, {
    method: "POST",
    redirect: "manual",
    headers: {
      "x-trigger-key": triggerKey,
      Authorization: `Bearer ${triggerKey}`,
      "Content-Type": "application/json",
      "User-Agent": EMAIL_JOBS_CRON_USER_AGENT,
    },
    body: "{}",
  });

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: `EMAIL_JOBS_CRON_FAILED_${response.status}`,
    };
  }

  const parsed = await response.json().catch(() => null);
  const data =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};

  return {
    ok: true,
    status: response.status,
    data,
  };
}
