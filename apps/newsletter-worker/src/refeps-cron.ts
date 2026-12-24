export const REFEPS_CRON_EXPRESSION = "* * * * *";
export const REFEPS_CRON_INTERVAL_MINUTES = 10;
export const REFEPS_PROCESS_CHECKS_URL = "https://www.autamedica.com/api/admin/process-refeps-checks";
export const REFEPS_CRON_USER_AGENT = "AutaMedica-REFEPS-Cron/1.0";

export interface RefepsCronEnv {
  REFEPS_MONTHLY_ENABLED?: string;
  TRIGGER_KEY?: string;
}

export interface RefepsScheduledTrigger {
  cron: string;
  scheduledTime: number;
}

export interface RefepsFetchInit {
  method: "POST";
  redirect: "manual";
  headers: Record<string, string>;
  body: string;
}

export interface RefepsFetchResponse {
  ok: boolean;
  status: number;
}

export type RefepsFetch = (
  url: string,
  init: RefepsFetchInit,
) => Promise<RefepsFetchResponse>;

export function shouldTriggerMonthlyRefepsChecks(
  controller: RefepsScheduledTrigger,
  env: RefepsCronEnv,
): boolean {
  if (env.REFEPS_MONTHLY_ENABLED !== "true") return false;
  if (controller.cron !== REFEPS_CRON_EXPRESSION) return false;
  const scheduledDate = new Date(controller.scheduledTime);
  if (Number.isNaN(scheduledDate.getTime())) return false;
  return scheduledDate.getUTCMinutes() % REFEPS_CRON_INTERVAL_MINUTES === 0;
}

export async function processRefepsChecks(
  env: RefepsCronEnv,
  fetchImpl: RefepsFetch = fetch,
): Promise<void> {
  const triggerKey = env.TRIGGER_KEY?.trim();
  if (!triggerKey) throw new Error("REFEPS_CRON_AUTH_MISSING");
  const response = await fetchImpl(REFEPS_PROCESS_CHECKS_URL, {
    method: "POST",
    redirect: "manual",
    headers: {
      "x-trigger-key": triggerKey,
      "Content-Type": "application/json",
      "User-Agent": REFEPS_CRON_USER_AGENT,
    },
    body: "{}",
  });
  if (!response.ok) throw new Error(`REFEPS_CRON_FAILED_${response.status}`);
}

export function scheduleMonthlyRefepsChecks(
  controller: RefepsScheduledTrigger,
  env: RefepsCronEnv,
  waitUntil: (promise: Promise<unknown>) => void,
  fetchImpl: RefepsFetch = fetch,
): boolean {
  if (!shouldTriggerMonthlyRefepsChecks(controller, env)) return false;
  waitUntil(processRefepsChecks(env, fetchImpl));
  return true;
}
