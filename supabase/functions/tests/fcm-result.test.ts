import { assertEquals } from "jsr:@std/assert";
import {
  classifyFcmResponse,
  clearFcmTokenIfUnchanged,
  isLocallyValidFcmMessage,
  noFcmTokenOutcome,
} from "../_shared/fcm-result.ts";

const invalidRegistration = {
  error: {
    code: 400,
    status: "INVALID_ARGUMENT",
    details: [{
      "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
      errorCode: "INVALID_ARGUMENT",
    }],
  },
};

const invalidPayload = {
  error: {
    code: 400,
    status: "INVALID_ARGUMENT",
    details: [{
      "@type": "type.googleapis.com/google.rpc.BadRequest",
      fieldViolations: [{ field: "message.data", description: "Invalid payload" }],
    }],
  },
};

Deno.test("FCM 2xx is provider acceptance, not a delivery receipt", () => {
  assertEquals(classifyFcmResponse(200, { name: "projects/demo/messages/1" }, true), {
    status: "accepted_by_fcm",
    providerHttpStatus: 200,
    providerErrorCode: null,
    clearToken: false,
  });
});

Deno.test("UNREGISTERED invalidates the token", () => {
  const result = classifyFcmResponse(404, {
    error: {
      code: 404,
      status: "UNREGISTERED",
      details: [{
        "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
        errorCode: "UNREGISTERED",
      }],
    },
  }, true);
  assertEquals(result.status, "token_invalid");
  assertEquals(result.clearToken, true);
});

Deno.test("INVALID_ARGUMENT clears only a locally valid message with FCM-specific evidence", () => {
  const result = classifyFcmResponse(400, invalidRegistration, true);
  assertEquals(result.status, "token_invalid");
  assertEquals(result.clearToken, true);
});

Deno.test("INVALID_ARGUMENT for BadRequest payload violations never clears the token", () => {
  const result = classifyFcmResponse(400, invalidPayload, false);
  assertEquals(result.status, "permanent_error");
  assertEquals(result.providerErrorCode, "INVALID_ARGUMENT");
  assertEquals(result.clearToken, false);
});

Deno.test("INVALID_ARGUMENT without local payload validation never clears the token", () => {
  const result = classifyFcmResponse(400, invalidRegistration, false);
  assertEquals(result.status, "permanent_error");
  assertEquals(result.clearToken, false);
});

Deno.test("429 and 5xx are transient and retain the token", () => {
  for (const [status, providerStatus] of [[429, "QUOTA_EXCEEDED"], [503, "UNAVAILABLE"], [500, "INTERNAL"]] as const) {
    const result = classifyFcmResponse(status, {
      error: { code: status, status: providerStatus },
    }, true);
    assertEquals(result.status, "transient_error");
    assertEquals(result.clearToken, false);
  }
});

Deno.test("credential and sender mismatch errors are permanent but do not clear token", () => {
  for (const [status, providerStatus] of [[401, "THIRD_PARTY_AUTH_ERROR"], [403, "SENDER_ID_MISMATCH"]] as const) {
    const result = classifyFcmResponse(status, {
      error: { code: status, status: providerStatus },
    }, true);
    assertEquals(result.status, "permanent_error");
    assertEquals(result.clearToken, false);
  }
});

Deno.test("missing token is recorded distinctly", () => {
  assertEquals(noFcmTokenOutcome().status, "no_token");
});

Deno.test("local FCM payload validation rejects reserved keys, non-string data and oversized data", () => {
  assertEquals(isLocallyValidFcmMessage({
    token: "synthetic-token",
    data: { type: "pharmacy_dispatch_incoming", offer_id: "synthetic-id" },
  }), true);
  assertEquals(isLocallyValidFcmMessage({
    token: "synthetic-token",
    data: { from: "reserved" },
  }), false);
  assertEquals(isLocallyValidFcmMessage({
    token: "synthetic-token",
    data: { message_type: "reserved" },
  }), false);
  assertEquals(isLocallyValidFcmMessage({
    token: "synthetic-token",
    data: { payload: { nested: true } },
  }), false);
  assertEquals(isLocallyValidFcmMessage({
    token: "synthetic-token",
    data: { payload: "x".repeat(5000) },
  }), false);
});

Deno.test("conditional cleanup preserves a token rotated while the FCM send was in flight", async () => {
  let storedToken = "old-token-used-by-request";
  const equalityFilters: Array<[string, unknown]> = [];
  const fakeClient = {
    from(table: "profiles") {
      assertEquals(table, "profiles");
      return {
        update(values: Record<string, unknown>) {
          assertEquals(values, { fcm_token: null, device_platform: null });
          return {
            eq(column1: string, value1: unknown) {
              equalityFilters.push([column1, value1]);
              return {
                eq(column2: string, value2: unknown) {
                  equalityFilters.push([column2, value2]);
                  return {
                    select(columns: string) {
                      assertEquals(columns, "user_id");
                      return {
                        async maybeSingle() {
                          if (storedToken === value2) {
                            storedToken = "";
                            return { data: { user_id: "synthetic-user" }, error: null };
                          }
                          return { data: null, error: null };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  // The client rotates the token after the send used the old one.
  storedToken = "new-token-registered-during-send";
  const result = await clearFcmTokenIfUnchanged(
    fakeClient,
    "synthetic-user",
    "old-token-used-by-request",
  );

  assertEquals(result.cleared, false);
  assertEquals(storedToken, "new-token-registered-during-send");
  assertEquals(equalityFilters, [
    ["user_id", "synthetic-user"],
    ["fcm_token", "old-token-used-by-request"],
  ]);
});

Deno.test("conditional cleanup clears only the exact token that failed", async () => {
  let storedToken = "failed-token";
  const fakeClient = {
    from() {
      return {
        update() {
          return {
            eq(_column1: string, _value1: unknown) {
              return {
                eq(_column2: string, value2: unknown) {
                  return {
                    select() {
                      return {
                        async maybeSingle() {
                          if (storedToken !== value2) return { data: null, error: null };
                          storedToken = "";
                          return { data: { user_id: "synthetic-user" }, error: null };
                        },
                      };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  const result = await clearFcmTokenIfUnchanged(fakeClient, "synthetic-user", "failed-token");
  assertEquals(result.cleared, true);
  assertEquals(storedToken, "");
});
