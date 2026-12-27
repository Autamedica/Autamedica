import { assertEquals } from "jsr:@std/assert";
import { handler } from "../create-appointment-payment/index.ts";

Deno.test("create-appointment-payment - OPTIONS preflight", async () => {
  const req = new Request("http://localhost/create-appointment-payment", {
    method: "OPTIONS",
  });
  const res = await handler(req);
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("create-appointment-payment - Method Not Allowed", async () => {
  const req = new Request("http://localhost/create-appointment-payment", {
    method: "GET",
  });
  const res = await handler(req);
  assertEquals(res.status, 405);
  const data = await res.json();
  assertEquals(data.error, "Method not allowed");
});

Deno.test("create-appointment-payment - Missing Authorization Header", async () => {
  const req = new Request("http://localhost/create-appointment-payment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appointmentId: "appt-123" }),
  });
  const res = await handler(req);
  assertEquals(res.status, 401);
  const data = await res.json();
  assertEquals(data.error, "Missing authorization header");
});

Deno.test("create-appointment-payment - Missing appointmentId in body", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "user-123" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: "patient-123", user_id: "user-123" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: {
        Authorization: "Bearer dummy-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    const res = await handler(req);
    assertEquals(res.status, 400);
    const data = await res.json();
    assertEquals(data.error, "Missing required field: appointmentId");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("create-appointment-payment - Wallet payment when balance is sufficient", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "user-patient-1" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: "patient-1", user_id: "user-patient-1", care_country: "BR", dni: "12345678" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return new Response(
        JSON.stringify({
          id: "appt-999",
          patient_id: "patient-1",
          doctor_id: "doctor-1",
          status: "pending_payment",
          doctor: {
            care_country: "BR",
            id: "doctor-1",
            consultation_fee: 150000,
            payout_cbu: "1234567890123456789012",
            payout_alias: "DOCTOR.TEST",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return new Response("null", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response(JSON.stringify({ currency: "BRL" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rpc/patient_wallet_get_balance")) {
      return new Response(
        JSON.stringify([
          {
            patient_id: "patient-1",
            available_credit_cents: 200000,
            locked_credit_cents: 0,
            total_credit_cents: 200000,
            currency: "BRL",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rpc/pay_appointment_with_patient_wallet")) {
      return new Response(
        JSON.stringify([
          {
            success: true,
            appointment_payment_id: "payment-wallet-uuid",
            amount_cents: 150000,
            new_available_credit_cents: 50000,
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointments") && method === "PATCH") {
      return new Response(JSON.stringify({ status: "confirmed" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ appointmentId: "appt-999" }),
    });

    const res = await handler(req);
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.ok, true);
    assertEquals(data.status, "approved");
    assertEquals(data.payment_source, "patient_wallet");
    assertEquals(data.appointment_payment_id, "payment-wallet-uuid");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("create-appointment-payment - AR appointment routes through empresa.autamedica.com broker using GUEST_TOKEN_SECRET", async () => {
  const testBrokerSecret = "ab".repeat(32);
  const appointmentId = "11111111-1111-4111-8111-111111111111";
  const patientId = "22222222-2222-4222-8222-222222222222";
  const doctorId = "33333333-3333-4333-8333-333333333333";

  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  Deno.env.delete("MERCADOPAGO_ACCESS_TOKEN_AR");
  Deno.env.delete("MERCADOPAGO_ACCESS_TOKEN");
  Deno.env.set("GUEST_TOKEN_SECRET", testBrokerSecret);

  let calledBrokerUrl: string | null = null;
  let brokerBodySent: Record<string, unknown> | null = null;
  let upsertedPaymentRow: Record<string, unknown> | null = null;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("sentry.io")) {
      return new Response(JSON.stringify({ id: "synthetic-sentry" }), { status: 200 });
    }
    if (url.includes("/auth/v1/user")) {
      return new Response(
        JSON.stringify({ id: "user-patient-2" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/patients")) {
      return new Response(
        JSON.stringify({ id: patientId, user_id: "user-patient-2", care_country: "AR" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return new Response(
        JSON.stringify({
          id: appointmentId,
          patient_id: patientId,
          doctor_id: doctorId,
          status: "payment_pending",
          type: "telemedicine",
          doctor: {
            care_country: "AR",
            id: doctorId,
            consultation_fee: 1500000,
            payout_cbu: "1234567890123456789012",
            payout_alias: "DOC.ALIAS",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return new Response("null", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response(JSON.stringify({ currency: "ARS" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rpc/patient_wallet_get_balance")) {
      return new Response(
        JSON.stringify([
          {
            patient_id: patientId,
            available_credit_cents: 0,
            locked_credit_cents: 0,
            total_credit_cents: 0,
            currency: "ARS",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("api.mercadopago.com")) {
      throw new Error("AR appointment checkout must use empresa.autamedica.com broker, not direct MP API");
    }
    if (url === "https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker" && method === "POST") {
      calledBrokerUrl = url;
      const headers = new Headers(init?.headers);
      assertEquals(/^\d{10}$/.test(headers.get("x-autamedica-broker-timestamp") ?? ""), true);
      assertEquals(/^[0-9a-f]{64}$/.test(headers.get("x-autamedica-broker-signature") ?? ""), true);
      brokerBodySent = JSON.parse(String(init?.body));
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            id: "mla-pref-123456",
            init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-123456",
            currency: "ARS",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/rest/v1/appointment_payments") && (method === "POST" || method === "PUT")) {
      upsertedPaymentRow = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ id: "payment-row-id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/v1/appointments") && method === "PATCH") {
      return new Response(JSON.stringify({ status: "payment_pending" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return originalFetch(input, init);
  };

  try {
    const req = new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ appointmentId }),
    });

    const res = await handler(req);
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.ok, true);
    assertEquals(data.status, "pending");
    assertEquals(data.payment_source, "mercadopago");
    assertEquals(data.preference_id, "mla-pref-123456");
    assertEquals(data.checkout_url, "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-123456");
    assertEquals(data.currency, "ARS");

    assertEquals(calledBrokerUrl, "https://empresa.autamedica.com/api/ops/mercadopago/argentina-broker");
    assertEquals(brokerBodySent, {
      action: "create_appointment_preference",
      appointmentId,
      patientId,
      doctorId,
      amountMinor: 1500000,
      appointmentType: "telemedicine",
      returnBaseUrl: "https://paciente.autamedica.com",
    });
    const savedPaymentRow = upsertedPaymentRow as Record<string, unknown> | null;
    assertEquals(savedPaymentRow?.gross_amount, 1500000);
    assertEquals(savedPaymentRow?.currency, "ARS");
    assertEquals(savedPaymentRow?.idempotency_key, `appointment_payment:${appointmentId}`);
  } finally {
    Deno.env.delete("GUEST_TOKEN_SECRET");
    globalThis.fetch = originalFetch;
  }
});

Deno.test("create-appointment-payment - idempotent retry reuses pending AR preference without calling broker again", async () => {
  const appointmentId = "44444444-4444-4444-8444-444444444444";
  const patientId = "55555555-5555-4555-8555-555555555555";
  const doctorId = "66666666-6666-4666-8666-666666666666";

  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set(["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_"), "dummy_admin_key");
  Deno.env.delete("GUEST_TOKEN_SECRET");

  let brokerCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("/auth/v1/user")) return Response.json({ id: "user-ar-retry" });
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: patientId, user_id: "user-ar-retry", care_country: "AR" });
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return Response.json({
        id: appointmentId,
        patient_id: patientId,
        doctor_id: doctorId,
        status: "payment_pending",
        type: "telemedicine",
        doctor: { id: doctorId, consultation_fee: 1500000, care_country: "AR" },
      });
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return Response.json({
        id: "existing-payment-id",
        status: "pending",
        currency: "ARS",
        gross_amount: 1500000,
        checkout_url: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=existing-pref",
        provider_preference_id: "existing-pref",
      });
    }
    if (url.includes("argentina-broker") || url.includes("api.mercadopago.com")) {
      brokerCalls += 1;
      throw new Error("Retry must reuse existing pending preference without creating a second one");
    }
    return originalFetch(input, init);
  };

  try {
    const res = await handler(new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId }),
    }));
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.ok, true);
    assertEquals(data.status, "pending");
    assertEquals(data.preference_id, "existing-pref");
    assertEquals(data.checkout_url, "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=existing-pref");
    assertEquals(data.currency, "ARS");
    assertEquals(brokerCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("create-appointment-payment - missing GUEST_TOKEN_SECRET returns actionable 503 without creating orphan payment", async () => {
  const appointmentId = "77777777-7777-4777-8777-777777777777";
  const patientId = "88888888-8888-4888-8888-888888888888";
  const doctorId = "99999999-9999-4999-8999-999999999999";

  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set(["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_"), "dummy_admin_key");
  Deno.env.delete("GUEST_TOKEN_SECRET");

  let wrotePaymentRow = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("sentry.io")) return Response.json({ id: "synthetic-sentry" });
    if (url.includes("/auth/v1/user")) return Response.json({ id: "user-ar-missing" });
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: patientId, user_id: "user-ar-missing", care_country: "AR" });
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return Response.json({
        id: appointmentId,
        patient_id: patientId,
        doctor_id: doctorId,
        status: "payment_pending",
        doctor: { id: doctorId, consultation_fee: 1500000, care_country: "AR" },
      });
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/appointment_payments") && (method === "POST" || method === "PUT")) {
      wrotePaymentRow = true;
      return Response.json({ id: "unexpected" });
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(input, init);
  };

  try {
    const res = await handler(new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId }),
    }));
    assertEquals(res.status, 503);
    const data = await res.json();
    assertEquals(data.code, "mercadopago_broker_signing_secret_missing");
    assertEquals(data.market, "AR");
    assertEquals(data.currency, "ARS");
    assertEquals(data.retryable, false);
    assertEquals(wrotePaymentRow, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

Deno.test("create-appointment-payment - BR appointment keeps BRL direct MLB preference intact", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set(["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_"), "dummy_admin_key");
  Deno.env.set("MERCADOPAGO_ACCESS_TOKEN_BR", "APP_USR_BR_TEST_TOKEN");

  let mpAuthHeader: string | null = null;
  let mpBodySent: Record<string, unknown> | null = null;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("sentry.io")) return Response.json({ id: "synthetic-sentry" });
    if (url.includes("/auth/v1/user")) return Response.json({ id: "user-br-pay" });
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: "pat-br-pay", user_id: "user-br-pay", care_country: "BR" });
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return Response.json({
        id: "apt-br-pay",
        patient_id: "pat-br-pay",
        doctor_id: "doc-br-pay",
        status: "payment_pending",
        doctor: { id: "doc-br-pay", consultation_fee: 7900, care_country: "BR" },
      });
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("api.mercadopago.com/checkout/preferences") && method === "POST") {
      mpAuthHeader = new Headers(init?.headers).get("Authorization");
      mpBodySent = JSON.parse(String(init?.body));
      return Response.json({
        id: "mlb-pref-7900",
        init_point: "https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=mlb-pref-7900",
      }, { status: 201 });
    }
    if (url.includes("/rest/v1/appointment_payments") && (method === "POST" || method === "PUT")) {
      return Response.json({ id: "payment-br-row" });
    }
    if (url.includes("/rest/v1/appointments") && method === "PATCH") {
      return Response.json({ status: "payment_pending" });
    }
    return originalFetch(input, init);
  };

  try {
    const res = await handler(new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: { Authorization: "Bearer valid-token", "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: "apt-br-pay" }),
    }));
    assertEquals(res.status, 200);
    const data = await res.json();
    assertEquals(data.ok, true);
    assertEquals(data.currency, "BRL");
    assertEquals(data.preference_id, "mlb-pref-7900");
    assertEquals(mpAuthHeader, "Bearer APP_USR_BR_TEST_TOKEN");
    const sentMpBody = mpBodySent as Record<string, unknown> | null;
    assertEquals(sentMpBody?.notification_url, "https://dummy.supabase.co/functions/v1/mobile-payments-webhook?market=BR");
    const items = sentMpBody?.items as Array<{ currency_id?: string; unit_price?: number }>;
    assertEquals(items?.[0]?.currency_id, "BRL");
    assertEquals(items?.[0]?.unit_price, 79);
  } finally {
    Deno.env.delete("MERCADOPAGO_ACCESS_TOKEN_BR");
    globalThis.fetch = originalFetch;
  }
});


Deno.test("create-appointment-payment - rejects old ARS checkout for Brazilian patient before returning it", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  const previousFetch = globalThis.fetch;
  let touchedWallet = false;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/auth/v1/user")) return Response.json({ id: "user-br" });
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: "pat-br", user_id: "user-br", care_country: "BR", dni: "12345678" });
    }
    if (url.includes("/rest/v1/appointments")) return Response.json({
      id: "apt-br", patient_id: "pat-br", doctor_id: "doc-br", status: "payment_pending",
      doctor: { id: "doc-br", consultation_fee: 7900, care_country: "BR", refeps_id: null },
    });
    if (url.includes("/rest/v1/appointment_payments")) return Response.json({
      id: "old-payment", status: "pending", currency: "ARS", gross_amount: 7900,
      checkout_url: "https://mp.example/old-argentine-checkout", provider_preference_id: "pref-old",
    });
    if (url.includes("/rest/v1/rpc/patient_wallet_get_balance") ||
        url.includes("/rest/v1/patient_wallets")) touchedWallet = true;
    return previousFetch(input, init);
  };
  try {
    const req = new Request("http://localhost/create-appointment-payment", {
      method: "POST", headers: { Authorization: "Bearer valid", "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: "apt-br" }),
    });
    const res = await handler(req);
    assertEquals(res.status, 409);
    const body = await res.json();
    assertEquals(body.error, "billing_currency_conflict");
    assertEquals(touchedWallet, false);
  } finally { globalThis.fetch = previousFetch; }
});

Deno.test("create-appointment-payment - mixed wallet (ARS 20.000) + ARS 18.000 difference on ARS 38.000 appointment", async () => {
  Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
  Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
  Deno.env.set("GUEST_TOKEN_SECRET", "0123456789abcdef0123456789abcdef");

  const previousFetch = globalThis.fetch;
  let sentBrokerAmountMinor: number | null = null;
  let upsertedPaymentBody: Record<string, unknown> | null = null;

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? "GET";

    if (url.includes("/auth/v1/user")) return Response.json({ id: "user-ar-mixed" });
    if (url.includes("/rest/v1/patients")) {
      return Response.json({ id: "pat-ar-mixed", user_id: "user-ar-mixed", care_country: "AR" });
    }
    if (url.includes("/rest/v1/appointments") && method === "GET") {
      return Response.json({
        id: "apt-ar-mixed",
        patient_id: "pat-ar-mixed",
        doctor_id: "doc-ar-mixed",
        status: "payment_pending",
        type: "telemedicine",
        doctor: { id: "doc-ar-mixed", consultation_fee: 3_800_000, care_country: "AR" },
      });
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "GET") {
      return new Response("null", { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.includes("/rest/v1/patient_wallets")) {
      return Response.json({ currency: "ARS" });
    }
    if (url.includes("/rest/v1/rpc/patient_wallet_get_balance")) {
      return Response.json([{
        patient_id: "pat-ar-mixed",
        available_credit_cents: 2_000_000,
        locked_credit_cents: 0,
        total_credit_cents: 2_000_000,
        currency: "ARS",
      }]);
    }
    if (url.includes("/rest/v1/rpc/reserve_patient_wallet_for_payment")) {
      return Response.json({
        ok: true,
        mode: "mixed",
        idempotent: false,
        reservation_id: "res-mixed-edge-1",
        currency: "ARS",
        total_amount_cents: 3_800_000,
        wallet_applied_cents: 2_000_000,
        external_amount_cents: 1_800_000,
      });
    }
    if (url.includes("/api/ops/mercadopago/argentina-broker")) {
      const payload = JSON.parse(String(init?.body)) as { amountMinor?: number };
      sentBrokerAmountMinor = payload.amountMinor ?? null;
      return Response.json({
        success: true,
        data: {
          id: "mla-pref-mixed-18k",
          init_point: "https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=mla-pref-mixed-18k",
          currency: "ARS",
        },
      });
    }
    if (url.includes("/rest/v1/appointment_payments") && method === "POST") {
      upsertedPaymentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json({ id: "pay-ar-mixed" });
    }
    if (url.includes("/rest/v1/appointments") && method === "PATCH") {
      return Response.json({ status: "payment_pending" });
    }
    return previousFetch(input, init);
  };

  try {
    const res = await handler(new Request("http://localhost/create-appointment-payment", {
      method: "POST",
      headers: { Authorization: "Bearer valid", "Content-Type": "application/json" },
      body: JSON.stringify({ appointmentId: "apt-ar-mixed" }),
    }));
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.ok, true);
    assertEquals(body.payment_source, "mixed_wallet_mercadopago");
    assertEquals(body.amount_cents, 1_800_000);
    assertEquals(body.total_amount_cents, 3_800_000);
    assertEquals(body.wallet_applied_cents, 2_000_000);
    assertEquals(body.external_amount_cents, 1_800_000);
    assertEquals(sentBrokerAmountMinor, 1_800_000);
    const saved = upsertedPaymentBody as Record<string, unknown> | null;
    assertEquals(saved?.gross_amount, 3_800_000);
    assertEquals(saved?.wallet_credit_cents, 2_000_000);
    assertEquals(saved?.external_amount_cents, 1_800_000);
    assertEquals(saved?.wallet_reservation_id, "res-mixed-edge-1");
  } finally {
    Deno.env.delete("GUEST_TOKEN_SECRET");
    globalThis.fetch = previousFetch;
  }
});

Deno.test("mixed wallet quote helper handles exact-full, total-1c minimum cap, and cross-currency rejection", async () => {
  const { computeMixedPaymentQuote } = await import("../_shared/mixed-wallet-quote.ts");

  const mixed = computeMixedPaymentQuote({
    totalAmountCents: 3_800_000,
    availableCreditCents: 2_000_000,
    currency: "ARS",
    walletCurrency: "ARS",
  });
  assertEquals(mixed.ok, true);
  if (mixed.ok) {
    assertEquals(mixed.mode, "mixed");
    assertEquals(mixed.walletAppliedCents, 2_000_000);
    assertEquals(mixed.externalAmountCents, 1_800_000);
  }

  const edgeOneCent = computeMixedPaymentQuote({
    totalAmountCents: 3_800_000,
    availableCreditCents: 3_799_999,
    currency: "ARS",
    walletCurrency: "ARS",
  });
  assertEquals(edgeOneCent.ok, true);
  if (edgeOneCent.ok) {
    assertEquals(edgeOneCent.mode, "mixed");
    assertEquals(edgeOneCent.walletAppliedCents, 3_799_900);
    assertEquals(edgeOneCent.externalAmountCents, 100);
    assertEquals(edgeOneCent.remainingWalletCents, 99);
  }

  const crossCurrency = computeMixedPaymentQuote({
    totalAmountCents: 7_900,
    availableCreditCents: 2_000_000,
    currency: "BRL",
    walletCurrency: "ARS",
  });
  assertEquals(crossCurrency.ok, false);
  if (!crossCurrency.ok) {
    assertEquals(crossCurrency.error, "billing_currency_conflict");
  }
});
