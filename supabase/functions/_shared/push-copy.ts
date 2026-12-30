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
    pharmacy_dispatch_queue_invite: { type: "pharmacy_dispatch_queue_invite", title: "Paciente esperando en guardia", body: "Hay una consulta financiada esperando atención. Ingresá a la cola para tomarla.", priority: "high", ttl: "180s", dataOnly: false },
    event_appointment_cancelled: { type: "APPOINTMENT_CANCELLED", title: "Turno cancelado", body: "Un turno fue cancelado. Consultá los detalles en AutaMedica.", priority: "normal", dataOnly: false },
    appointment_cancelled: { type: "APPOINTMENT_CANCELLED", title: "Turno cancelado", body: "Un turno fue cancelado. Consultá los detalles en AutaMedica.", priority: "normal", dataOnly: false },
    event_appointment_scheduled: { type: "APPOINTMENT_NEW", title: "Nuevo turno", body: "Tenés una actualización de agenda en AutaMedica.", priority: "normal", dataOnly: false },
    event_appointment_payment_confirmed: { type: "APPOINTMENT_NEW", title: "Turno pagado y confirmado", body: "Tenés una consulta pagada confirmada. Abrí el turno en AutaMedica.", priority: "high", dataOnly: false },
    appointment_new: { type: "APPOINTMENT_NEW", title: "Nuevo turno", body: "Tenés una actualización de agenda en AutaMedica.", priority: "normal", dataOnly: false },
    appointment_reminder: { type: "APPOINTMENT_REMINDER", title: "Recordatorio de consulta", body: "Tenés una consulta próxima. Revisá el horario en AutaMedica.", priority: "normal", dataOnly: false },
    doctor_appointment_reminder_2h: { type: "APPOINTMENT_REMINDER", title: "Turno confirmado en 2 horas", body: "Tenés una consulta pagada en 2 horas. Abrí tu agenda en AutaMedica.", priority: "high", dataOnly: false },
    doctor_appointment_reminder_15m: { type: "APPOINTMENT_REMINDER", title: "Turno confirmado en 15 minutos", body: "Tu consulta comienza en 15 minutos. Abrí el turno en AutaMedica.", priority: "high", dataOnly: false },
    doctor_patient_waiting_room: { type: "PATIENT_CONNECTED", title: "Paciente esperando en sala", body: "Tu paciente ya ingresó a la sala de videoconsulta. Abrí el turno ahora.", priority: "high", ttl: "120s", dataOnly: true },
    t_plus_5_realert: { type: "PATIENT_CONNECTED", title: "Paciente aguardando en sala", body: "Tu paciente sigue esperando en la sala de videoconsulta. Ingresá desde AutaMedica.", priority: "high", ttl: "120s", dataOnly: true },
    doctor_agenda_reconfirm_warning: { type: "GENERAL", title: "Reconfirmá tu agenda", body: "Reconfirmá tu disponibilidad en AutaMedica para mantener activa tu agenda.", priority: "normal", dataOnly: false },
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
    type: "GENERAL",
    title: "AutaMedica",
    body: "Tenés una actualización disponible.",
    priority: "normal" as const,
    dataOnly: false,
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
  ].find((value) =>
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 256 &&
    !/[\r\n]/.test(value)
  );

  return {
    event_type: copy.eventType,
    title: copy.title,
    body: copy.body,
    ...(entityId ? { entity_id: entityId } : {}),
  };
}
