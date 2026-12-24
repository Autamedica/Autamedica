import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REFEPS_CRON_EXPRESSION,
  REFEPS_CRON_USER_AGENT,
  REFEPS_PROCESS_CHECKS_URL,
  processRefepsChecks,
  scheduleMonthlyRefepsChecks,
  shouldTriggerMonthlyRefepsChecks,
  type RefepsFetch,
} from "./refeps-cron";

const SYNTHETIC_TRIGGER_KEY = "synthetic-refeps-cron-trigger-value";
const MINUTE_TEN_UTC = Date.UTC(2026, 11, 23, 14, 10, 0);

describe("monthly ReFePS worker cron gate", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not trigger or call fetch when REFEPS_MONTHLY_ENABLED is missing or not exactly true", () => {
    const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
    const fetchMock = vi.fn<RefepsFetch>(async () => ({ ok: true, status: 200 }));

    for (const flag of [undefined, "", "false", "TRUE", "1", "true "]) {
      const scheduled = scheduleMonthlyRefepsChecks(
        { cron: REFEPS_CRON_EXPRESSION, scheduledTime: MINUTE_TEN_UTC },
        { REFEPS_MONTHLY_ENABLED: flag, TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY },
        waitUntil,
        fetchMock,
      );
      expect(scheduled).toBe(false);
    }

    expect(waitUntil).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("only triggers on the per-minute cron expression, ignoring the daily newsletter cron even at minute 10 UTC", () => {
    const env = { REFEPS_MONTHLY_ENABLED: "true", TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY };
    const waitUntil = vi.fn<(promise: Promise<unknown>) => void>();
    const fetchMock = vi.fn<RefepsFetch>(async () => ({ ok: true, status: 200 }));

    for (const cron of ["10 11 * * *", "*/10 * * * *", "0 * * * *", ""]) {
      expect(
        shouldTriggerMonthlyRefepsChecks(
          { cron, scheduledTime: Date.UTC(2026, 11, 23, 11, 10, 0) },
          env,
        ),
      ).toBe(false);
      expect(
        scheduleMonthlyRefepsChecks(
          { cron, scheduledTime: Date.UTC(2026, 11, 23, 11, 10, 0) },
          env,
          waitUntil,
          fetchMock,
        ),
      ).toBe(false);
    }

    expect(waitUntil).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("only triggers when the UTC minute is a multiple of 10 and rejects non-multiples or invalid timestamps", () => {
    const env = { REFEPS_MONTHLY_ENABLED: "true", TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY };

    for (const minute of [0, 10, 20, 30, 40, 50]) {
      expect(
        shouldTriggerMonthlyRefepsChecks(
          { cron: REFEPS_CRON_EXPRESSION, scheduledTime: Date.UTC(2026, 11, 23, 9, minute, 15) },
          env,
        ),
      ).toBe(true);
    }

    for (const minute of [1, 5, 9, 11, 19, 25, 31, 49, 59]) {
      expect(
        shouldTriggerMonthlyRefepsChecks(
          { cron: REFEPS_CRON_EXPRESSION, scheduledTime: Date.UTC(2026, 11, 23, 9, minute, 0) },
          env,
        ),
      ).toBe(false);
    }

    expect(
      shouldTriggerMonthlyRefepsChecks(
        { cron: REFEPS_CRON_EXPRESSION, scheduledTime: Number.NaN },
        env,
      ),
    ).toBe(false);
  });

  it("sends POST with x-trigger-key header, JSON body and manual redirects without exposing the key", async () => {
    const tasks: Array<Promise<unknown>> = [];
    const fetchMock = vi.fn<RefepsFetch>(async () => ({ ok: true, status: 200 }));
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const scheduled = scheduleMonthlyRefepsChecks(
      { cron: REFEPS_CRON_EXPRESSION, scheduledTime: Date.UTC(2026, 11, 23, 14, 20, 0) },
      { REFEPS_MONTHLY_ENABLED: "true", TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY },
      (promise) => {
        tasks.push(promise);
      },
      fetchMock,
    );

    expect(scheduled).toBe(true);
    expect(tasks).toHaveLength(1);
    await Promise.all(tasks);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) return;

    const [url, init] = firstCall;
    expect(url).toBe(REFEPS_PROCESS_CHECKS_URL);
    expect(url).not.toContain(SYNTHETIC_TRIGGER_KEY);
    expect(init).toEqual({
      method: "POST",
      redirect: "manual",
      headers: {
        "x-trigger-key": SYNTHETIC_TRIGGER_KEY,
        "Content-Type": "application/json",
        "User-Agent": REFEPS_CRON_USER_AGENT,
      },
      body: "{}",
    });
    expect(init.body).not.toContain(SYNTHETIC_TRIGGER_KEY);
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("fails closed with a sanitized error without calling fetch when TRIGGER_KEY is missing or blank", async () => {
    const fetchMock = vi.fn<RefepsFetch>(async () => ({ ok: true, status: 200 }));

    for (const missingKey of [undefined, "", "   "]) {
      await expect(
        processRefepsChecks({ REFEPS_MONTHLY_ENABLED: "true", TRIGGER_KEY: missingKey }, fetchMock),
      ).rejects.toThrow(/^REFEPS_CRON_AUTH_MISSING$/);
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws a sanitized status error without leaking response payloads or TRIGGER_KEY on non-OK responses", async () => {
    const sensitivePayload = `private-doctor-dni-${SYNTHETIC_TRIGGER_KEY}-upstream-trace`;

    for (const status of [302, 401, 403, 500, 503]) {
      const fetchMock = vi.fn<RefepsFetch>(async () =>
        new Response(JSON.stringify({ detail: sensitivePayload }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );

      let caught: unknown;
      try {
        await processRefepsChecks(
          { REFEPS_MONTHLY_ENABLED: "true", TRIGGER_KEY: SYNTHETIC_TRIGGER_KEY },
          fetchMock,
        );
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(Error);
      const message = caught instanceof Error ? caught.message : String(caught);
      expect(message).toBe(`REFEPS_CRON_FAILED_${status}`);
      expect(message).not.toContain(SYNTHETIC_TRIGGER_KEY);
      expect(message).not.toContain("private-doctor-dni");
      expect(message).not.toContain("upstream-trace");
    }
  });
});
