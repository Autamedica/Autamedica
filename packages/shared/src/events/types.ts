import type { DoctorId, PatientId, PrescriptionId } from '@autamedica/types'

/**
 * Domain Events — Contratos de eventos del dominio AutaMedica
 *
 * Cada key es un evento con su payload tipado.
 * Los use cases emiten eventos; services/handlers se suscriben.
 *
 * Convención de nombres: "entidad.acción_pasada"
 */

export type DomainEvents = {
  // Appointments
  'appointment.scheduled': {
    appointmentId: string
    doctorId: string
    patientId: string | null
    startTime: string
    actorUserId?: string | null
  }
  'appointment.rescheduled': {
    appointmentId: string
    doctorId: string
    patientId: string | null
    previousStartTime?: string | null
    newStartTime: string
    rescheduledBy: 'doctor' | 'patient' | 'system'
    actorUserId?: string | null
  }
  'appointment.confirmed': {
    appointmentId: string
    doctorId: string
    patientId: string | null
    startTime?: string | null
    actorUserId?: string | null
  }
  'appointment.completed': {
    appointmentId: string
    doctorId: string
    patientId: string
    actorUserId?: string | null
  }
  'appointment.cancelled': {
    appointmentId: string
    cancelledBy: 'doctor' | 'patient' | 'system'
    actorUserId?: string | null
    reason?: string
  }
  'appointment.followup_48h': {
    appointmentId?: string
    callId?: string
    doctorId: string
    patientId: string
    patientName: string
    doctorName: string
    patientPhone: string
    scheduledFor: string
    message: string
    lang: 'es' | 'pt-br'
  }

  // Anamnesis
  'anamnesis.started': {
    anamnesisId: string
    patientId: string
  }
  'anamnesis.section_completed': {
    anamnesisId: string
    patientId: string
    section: string
  }
  'anamnesis.completed': {
    anamnesisId: string
    patientId: string
    actorUserId?: string | null
  }

  // Teleconsulta
  'call.started': {
    callId: string
    roomId: string
    doctorId: string
    patientId: string
    actorUserId?: string | null
  }
  'call.ended': {
    callId: string
    roomId: string
    durationSeconds: number
  }

  // Prescripciones
  'prescription.issued': {
    prescriptionId: PrescriptionId
    patientId: PatientId
    doctorId: DoctorId
  }

  // Informes médicos
  'consultation.report_generated': {
    consultationId: string
    doctorId: string
    patientId: string
    reportUrl?: string
    actorUserId?: string | null
  }

  // Seguridad Clínica
  'clinical.safety_rule_evaluated': {
    incidentId: string
    patientId: string
    doctorId: string
    recommendation: 'allow_closure' | 'block_closure' | 'escalate'
    isValid: boolean
    reason?: string
    executionId?: string
    overrideId?: string
    outboxId?: string
  }

}

export type DomainEventName = keyof DomainEvents
export type DomainEventPayload<K extends DomainEventName> = DomainEvents[K]
