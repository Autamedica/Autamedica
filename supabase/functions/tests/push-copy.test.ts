import { assertEquals } from "jsr:@std/assert";
import { buildSafePushData, resolveSafePushCopy } from "../_shared/push-copy.ts";

Deno.test("dispatch offer is high priority, data-only and expires after 30 seconds", () => {
  const copy = resolveSafePushCopy({
    type: "pharmacy_dispatch_incoming",
    offer_id: "offer-1",
    request_id: "request-1",
  });
  assertEquals(copy.type, "pharmacy_dispatch_incoming");
  assertEquals(copy.priority, "high");
  assertEquals(copy.ttl, "30s");
  assertEquals(copy.dataOnly, true);
  const data = buildSafePushData({ offer_id: "offer-1", request_id: "request-1" }, copy);
  assertEquals(data.entity_id, "offer-1");
  assertEquals("offer_id" in data, false);
  assertEquals("request_id" in data, false);
});

Deno.test("dispatch queue invite is high priority, non-clinical and strips patient fields", () => {
  const copy = resolveSafePushCopy({
    event_type: "pharmacy_dispatch_queue_invite",
    entity_id: "req-funded-1",
  });
  assertEquals(copy.type, "pharmacy_dispatch_queue_invite");
  assertEquals(copy.priority, "high");
  assertEquals(copy.ttl, "180s");
  assertEquals(copy.dataOnly, false);
  const data = buildSafePushData({
    event_type: "pharmacy_dispatch_queue_invite",
    entity_id: "req-funded-1",
    patient_name: "Paciente Privado",
    symptom_summary: "Fiebre alta",
  }, copy);
  assertEquals(data.event_type, "pharmacy_dispatch_queue_invite");
  assertEquals(data.entity_id, "req-funded-1");
  assertEquals("patient_name" in data, false);
  assertEquals("symptom_summary" in data, false);
});

Deno.test("incoming call is high priority, data-only and expires after 45 seconds", () => {
  const copy = resolveSafePushCopy({ event_type: "event_call_started" });
  assertEquals(copy.type, "CALL_STARTED");
  assertEquals(copy.priority, "high");
  assertEquals(copy.ttl, "45s");
  assertEquals(copy.dataOnly, true);
});

Deno.test("FCM contains only generic copy, event_type and one opaque entity id", () => {
  const copy = resolveSafePushCopy({ event_type: "event_call_started" });
  const data = buildSafePushData({
    event_type: "event_call_started",
    entity_id: "appointment-or-call-id",
    call_id: "call-1",
    room_id: "room-1",
    doctor_name: "Dr. Example",
    doctor_avatar_url: "https://example.test/avatar.png",
    patient_name: "Patient Example",
    patient_dni: "12345678",
    symptom_summary: "Sensitive clinical detail",
    tier: "specialist",
    deep_link: "/private/clinical",
  }, copy);

  assertEquals(data.event_type, "event_call_started");
  assertEquals(data.entity_id, "appointment-or-call-id");
  assertEquals(data.title, "Consulta entrante");
  assertEquals(data.body, "Tu médico inició la videollamada.");
  assertEquals(Object.keys(data).sort(), ["body", "entity_id", "event_type", "title"]);
  assertEquals("type" in data, false);
  assertEquals("call_id" in data, false);
  assertEquals("room_id" in data, false);
  assertEquals("doctor_name" in data, false);
  assertEquals("doctor_avatar_url" in data, false);
  assertEquals("patient_name" in data, false);
  assertEquals("patient_dni" in data, false);
  assertEquals("symptom_summary" in data, false);
  assertEquals("tier" in data, false);
  assertEquals("deep_link" in data, false);
});

Deno.test("doctor paid-appointment, T-pre, and T-room push copies are high priority and strip clinical/patient PII (#1429)", () => {
  const cases = [
    { event: "event_appointment_payment_confirmed", expectedType: "APPOINTMENT_NEW", dataOnly: false },
    { event: "doctor_appointment_reminder_2h", expectedType: "APPOINTMENT_REMINDER", dataOnly: false },
    { event: "doctor_appointment_reminder_15m", expectedType: "APPOINTMENT_REMINDER", dataOnly: false },
    { event: "doctor_patient_waiting_room", expectedType: "PATIENT_CONNECTED", dataOnly: true },
  ];

  for (const item of cases) {
    const copy = resolveSafePushCopy({ event_type: item.event });
    assertEquals(copy.type, item.expectedType);
    assertEquals(copy.priority, "high");
    assertEquals(copy.dataOnly, item.dataOnly);

    const data = buildSafePushData({
      event_type: item.event,
      appointment_id: "00000000-0000-4000-8000-000000000123",
      patient_name: "Nombre Privado",
      diagnosis: "Dato Clinico Sensible",
    }, copy);

    assertEquals(data.entity_id, "00000000-0000-4000-8000-000000000123");
    assertEquals("patient_name" in data, false);
    assertEquals("diagnosis" in data, false);
  }
});
