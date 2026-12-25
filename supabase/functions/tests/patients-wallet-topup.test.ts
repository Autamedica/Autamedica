import { assertEquals } from "jsr:@std/assert";
import { handler } from "../patients-wallet-topup/index.ts";

Deno.test("patients-wallet-topup - OPTIONS preflight", async () => {
  const req = new Request("http://localhost/patients-wallet-topup", {
    method: "OPTIONS",
  });
  const res = await handler(req);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("patients-wallet-topup - Method Not Allowed (GET)", async () => {
  const req = new Request("http://localhost/patients-wallet-topup", {
    method: "GET",
  });
  const res = await handler(req);
  assertEquals(res.status, 405);
  const data = await res.json();
  assertEquals(data.error, "Method not allowed");
});

Deno.test("patients-wallet-topup - Missing Authorization Header", async () => {
  const req = new Request("http://localhost/patients-wallet-topup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount: 1500 }),
  });
  const res = await handler(req);
  assertEquals(res.status, 401);
  const data = await res.json();
  assertEquals(data.error, "Missing authorization header");
});

Deno.test("patients-wallet-topup - Invalid amount (negative or 0)", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "user-123", email: "patient@example.com" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return await originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/patients-wallet-topup", {
      method: "POST",
      headers: {
        Authorization: "Bearer dummy-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: -50 }),
    });
    const res = await handler(req);
    assertEquals(res.status, 400);
    const data = await res.json();
    assertEquals(data.error, "invalid_amount");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("patients-wallet-topup - Successful preference creation", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  Deno.env.set("MERCADOPAGO_ACCESS_TOKEN_BR", "mp_br_test_token");
  Deno.env.set("APP_URL", "https://www.autamedica.com");

  let mpPayloadSent: Record<string, unknown> | null = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({
          id: "user-123",
          email: "user@example.com",
          user_metadata: { role: "patient" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: "patient-123", user_id: "user-123", care_country: "BR", dni: "12345678" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response(JSON.stringify({ currency: "BRL" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({ email: "profile@example.com", role: "patient" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("api.mercadopago.com/checkout/preferences") && method === "POST") {
      mpPayloadSent = JSON.parse(init?.body as string);
      return new Response(
        JSON.stringify({
          id: "pref-topup-456",
          init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-topup-456",
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    }

    return await originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/patients-wallet-topup", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: 2500.5 }),
    });

    const res = await handler(req);
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.preferenceId, "pref-topup-456");
    assertEquals(data.checkoutUrl, "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-topup-456");
    assertEquals(data.amountCents, 250050);
    assertEquals(data.currency, "BRL");

    // Check payload sent to MP
    const sent = mpPayloadSent as Record<string, unknown> | null;
    assertEquals(sent?.payer, { email: "profile@example.com" });
    const metadata = sent?.metadata as Record<string, unknown>;
    assertEquals(metadata?.type, "wallet_topup");
    assertEquals(metadata?.patient_id, "patient-123");
    assertEquals(metadata?.amount_cents, 250050);
    assertEquals(sent?.notification_url, "https://dummy.supabase.co/functions/v1/mobile-payments-webhook?market=BR");
    const items = sent?.items as Array<{ currency_id?: string }>;
    assertEquals(items?.[0]?.currency_id, "BRL");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("patients-wallet-topup - Successful ARS preference creation routes via empresa.autamedica.com broker", async () => {
  const testBrokerSecret = "ab".repeat(32);
  const patientId = "22222222-2222-4222-8222-222222222222";
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  Deno.env.delete("MERCADOPAGO_ACCESS_TOKEN_AR");
  Deno.env.delete("MERCADOPAGO_ACCESS_TOKEN");
  Deno.env.set("GUEST_TOKEN_SECRET", testBrokerSecret);
  Deno.env.set("APP_URL", "https://paciente.autamedica.com");

  let brokerPayloadSent: Record<string, unknown> | null = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("sentry.io")) {
      return new Response(JSON.stringify({ id: "synthetic-sentry" }), { status: 200 });
    }
    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({
          id: "user-123",
          email: "user@example.com",
          user_metadata: { role: "patient" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: patientId, user_id: "user-123", care_country: "AR" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response(JSON.stringify({ currency: "ARS" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({ email: "profile@example.com", role: "patient" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("api.mercadopago.com")) {
      throw new Error("AR wallet topup must route through empresa.autamedica.com broker");
    }
    if (url === "https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker" && method === "POST") {
      const headers = new Headers(init?.headers);
      assertEquals(/^\d{10}$/.test(headers.get("x-autamedica-broker-timestamp") ?? ""), true);
      assertEquals(/^[0-9a-f]{64}$/.test(headers.get("x-autamedica-broker-signature") ?? ""), true);
      brokerPayloadSent = JSON.parse(init?.body as string);
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            id: "pref-topup-456",
            init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-topup-456",
            currency: "ARS",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return await originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/patients-wallet-topup", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: 2500.5 }),
    });

    const res = await handler(req);
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.preferenceId, "pref-topup-456");
    assertEquals(data.checkoutUrl, "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=pref-topup-456");
    assertEquals(data.amountCents, 250050);
    assertEquals(data.currency, "ARS");

    assertEquals(brokerPayloadSent, {
      action: "create_wallet_topup_preference",
      patientId,
      amountMinor: 250050,
      payerEmail: "profile@example.com",
      returnBaseUrl: "https://paciente.autamedica.com",
    });
  } finally {
    Deno.env.delete("GUEST_TOKEN_SECRET");
    globalThis.fetch = originalFetch;
  }
});

Deno.test("patients-wallet-topup - MercadoPago error returns 502", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  Deno.env.set("MERCADOPAGO_ACCESS_TOKEN_BR", "mp_br_test_token");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "user-123", email: "user@example.com" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: "patient-123", user_id: "user-123", care_country: "BR", dni: "12345678" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response(JSON.stringify({ currency: "BRL" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(
        JSON.stringify({ email: "user@example.com", role: "patient" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("api.mercadopago.com/checkout/preferences")) {
      return new Response(
        JSON.stringify({ message: "Invalid access token", error: "bad_request", status: 400 }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    return await originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/patients-wallet-topup", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: 1000 }),
    });

    const res = await handler(req);
    assertEquals(res.status, 502);
    const data = await res.json();
    assertEquals(data.error, "Failed to create MercadoPago preference");
  } finally {
    globalThis.fetch = originalFetch;
  }
});


Deno.test("patients-wallet-topup - forged user_metadata role cannot create wallet", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");

  let accessedPatientRecords = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({
        id: "unapproved-user",
        email: "attacker@example.com",
        user_metadata: { role: "patient" },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/profiles")) {
      return new Response(JSON.stringify({
        email: "attacker@example.com", role: "doctor",
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/patients")) {
      accessedPatientRecords = true;
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected request during unauthorized wallet operation: " + url);
  };

  try {
    const response = await handler(new Request("http://localhost/patients-wallet-topup", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 100 }),
    }));
    assertEquals(response.status, 403);
    const body = await response.json();
    assertEquals(body.error, "Forbidden: patient role required");
    assertEquals(accessedPatientRecords, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


Deno.test("patients-wallet-topup - Rejects non-finite and fractional minor-unit amounts", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(JSON.stringify({ id: "user-123", email: "patient@example.com" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    return await originalFetch(input, init);
  };
  try {
    for (const amount of [Number.POSITIVE_INFINITY, 1.001]) {
      const res = await handler(new Request("http://localhost/patients-wallet-topup", {
        method: "POST",
        headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
        body: JSON.stringify({ amount }),
      }));
      assertEquals(res.status, 400);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
