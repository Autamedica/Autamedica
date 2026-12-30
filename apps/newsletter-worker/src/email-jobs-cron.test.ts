import { describe, expect, it, vi } from "vitest";
import {
  EMAIL_JOBS_CRON_USER_AGENT,
  triggerCentralizedEmailJobs,
  type EmailJobsFetch,
} from "./email-jobs-cron";

const SYNTHETIC_TRIGGER_KEY = "synthetic-email-jobs-trigger-secret";
const ENDPOINT_URL = "https://www.autamedica.com/api/admin/process-email-jobs";

describe("centralized email-jobs worker cron trigger (Ref #1429)", () => {
  it("invokes process-email-jobs with POST and existing trigger secret headers (never GET dry_run)", async () => {
    const fetchMock = vi.fn<EmailJobsFetch>(async () => ({
      ok: true,
      status: 200,
      async json() {
        return { processed: 2, sent: 1, expired: 1 };
      },
    }));

    const outcome = await triggerCentralizedEmailJobs(
      {
        AUTAMEDICA_EMAIL_JOBS_URL: ENDPOINT_URL,
        TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY,
      },
      fetchMock,
    );

    expect(outcome).toEqual({
      ok: true,
      status: 200,
      data: { processed: 2, sent: 1, expired: 1 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe(ENDPOINT_URL);
    expect(url).not.toContain(SYNTHETIC_TRIGGER_KEY);
    expect(init).toEqual({
      method: "POST",
      redirect: "manual",
      headers: {
        "x-trigger-key": SYNTHETIC_TRIGGER_KEY,
        Authorization: `Bearer ${SYNTHETIC_TRIGGER_KEY}`,
        "Content-Type": "application/json",
        "User-Agent": EMAIL_JOBS_CRON_USER_AGENT,
      },
      body: "{}",
    });
  });

  it("fails closed without calling fetch when TRIGGER_KEY is missing or blank", async () => {
    const fetchMock = vi.fn<EmailJobsFetch>();

    for (const key of [undefined, "", "   "]) {
      const outcome = await triggerCentralizedEmailJobs(
        { AUTAMEDICA_EMAIL_JOBS_URL: ENDPOINT_URL, TRIGGER_KEY: key },
        fetchMock,
      );
      expect(outcome).toEqual({
        ok: false,
        status: 0,
        error: "EMAIL_JOBS_CRON_AUTH_MISSING",
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns sanitized status error without leaking upstream payloads or secrets", async () => {
    const fetchMock = vi.fn<EmailJobsFetch>(async () => ({
      ok: false,
      status: 503,
      async json() {
        return { detail: `secret=${SYNTHETIC_TRIGGER_KEY}` };
      },
    }));

    const outcome = await triggerCentralizedEmailJobs(
      { AUTAMEDICA_EMAIL_JOBS_URL: ENDPOINT_URL, TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY },
      fetchMock,
    );

    expect(outcome).toEqual({
      ok: false,
      status: 503,
      error: "EMAIL_JOBS_CRON_FAILED_503",
    });
    expect(JSON.stringify(outcome)).not.toContain(SYNTHETIC_TRIGGER_KEY);
  });
});
