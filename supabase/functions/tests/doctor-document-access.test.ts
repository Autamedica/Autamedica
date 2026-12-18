import { assertEquals } from "jsr:@std/assert";
import { handler as prescription } from "../issue-prescription/index.ts";
import { handler as order } from "../issue-medical-order/index.ts";

for (const [kind, handler] of [["prescription", prescription], ["medical_order", order]] as const) {
  for (const denied of [false, null]) {
    Deno.test(`${kind} - ${denied === false ? "denial" : "RPC error"} stops a service write before reading a patient`, async () => {
      Deno.env.set("SUPABASE_URL", "https://dummy.supabase.co");
      Deno.env.set("SUPABASE_ANON_KEY", "dummy_anon");
      Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "dummy_service_role");
      const originalFetch = globalThis.fetch;
      const attempted: string[] = [];
      let checked: unknown;
      globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/auth/v1/user")) return Response.json({ id: "actor" });
        if (url.includes("/rest/v1/profiles")) {
          return Response.json({ role: "doctor", active: true, sss_validation_status: "valid" });
        }
        if (url.includes("/rest/v1/doctors")) {
          return Response.json({
            id: "doctor", user_id: "actor", active: true, license_type: "MN",
            license_number: "synthetic", care_country: "AR", refeps_id: "synthetic",
          });
        }
        if (url.includes("/rest/v1/rpc/can_issue_doctor_document")) {
          checked = JSON.parse(String(init?.body ?? "{}"));
          return denied === false ? Response.json(false) : Response.json({ code: "42501" }, { status: 403 });
        }
        attempted.push(url);
        return Response.json(null, { status: 403 });
      };
      try {
        const response = await handler(new Request("https://synthetic.invalid/issue", {
          method: "POST",
          headers: { "Authorization": "Bearer synthetic", "Content-Type": "application/json" },
          body: JSON.stringify({
            patientId: "123e4567-e89b-42d3-a456-426614174000", countryCode: "AR", diagnosis: "synthetic",
            studyType: "laboratory", practices: [{ name: "fixture" }], items: [{ generic_name: "fixture" }],
          }),
        }));
        assertEquals(response.status, 403);
        assertEquals((await response.json()).code, "DOCTOR_CREDENTIALS_REQUIRED");
        assertEquals(checked, { p_kind: kind, p_doctor_id: "doctor" });
        assertEquals(attempted, []);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }
}
