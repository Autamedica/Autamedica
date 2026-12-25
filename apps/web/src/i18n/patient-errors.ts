import { getI18n, type Locale } from './index';

/** API messages include machine codes, validation text and provider errors.
 * Only display recognized reasons in the portal's language. Keep the original
 * error for logging, never as the UI fallback. */
export function patientErrorMessage(error: unknown, locale: Locale, fallback: string): string {
  const copy = getI18n(locale).dict.patientPortal.errors;
  const status = error && typeof error === 'object' && 'status' in error ? error.status : null;
  const reason = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (status === 401) return copy.sessionExpired;
  if (status === 429) return copy.limited;
  switch (reason) {
    case 'Saldo insuficiente de AUTA Créditos para este resgate':
      return copy.insufficientBalance;
    case 'O serviço solicitado não está disponível no catálogo':
      return copy.itemUnavailable;
    case 'care_country_required':
    case 'care_country_mismatch_or_unset':
      return copy.careCountry;
    case 'appointment_not_cancellable':
      return locale === 'pt'
        ? 'Esta consulta não pode mais ser cancelada porque já foi concluída, está em andamento ou não está ativa.'
        : 'Este turno ya no se puede cancelar porque ya finalizó, está en curso o no está activo.';
    case 'appointment_already_started':
      return locale === 'pt'
        ? 'Esta consulta já começou ou já passou, por isso não pode ser cancelada.'
        : 'Este turno ya comenzó o ya pasó, por eso no se puede cancelar.';
    case 'appointment_cancellation_forbidden':
      return locale === 'pt'
        ? 'Você não tem permissão para cancelar esta consulta.'
        : 'No tenés permiso para cancelar este turno.';
    case 'appointment_not_found':
    case 'Appointment not found':
      return copy.appointmentMissing;
    case 'appointment_doctor_missing':
    case 'Doctor not found or inactive':
      return copy.doctorMissing;
    case 'Este profesional aún no configuró su disponibilidad. No se pueden agendar turnos.':
      return copy.noAvailability;
    case 'start_time is invalid':
      return copy.invalidTime;
    case 'No se puede programar una cita en el pasado':
      return copy.pastTime;
    case 'El doctor ya tiene una cita en ese horario':
      return copy.occupiedTime;
    case 'global_pix_mp_payments_disabled':
    case 'argentina_appointment_broker_unavailable':
      return copy.paymentUnavailable;
    case 'doctor_consultation_fee_missing':
      return copy.feeMissing;
    case 'payment_offer_amount_mismatch':
    case 'payment_offer_currency_mismatch':
      return copy.offerChanged;
    case 'billing_currency_unresolved':
    case 'billing_currency_conflict':
    case 'billing_currency_unsupported':
      return copy.billingCurrency;
    case 'Only completed appointments can be reviewed':
      return copy.reviewIncomplete;
    case 'Appointment has no assigned doctor':
      return copy.reviewNoDoctor;
    case 'No se encontró anamnesis para este paciente':
      return copy.noAnamnesis;
    case 'No se encontró una extracción para esta anamnesis':
      return copy.noExtraction;
    case 'La extracción no contiene datos normalizados':
      return copy.missingData;
  }
  const days = /^Reviews can only be submitted between (\d+) and (\d+) days after the appointment$/.exec(reason);
  if (days) return copy.reviewWindow.replace('{min}', days[1]).replace('{max}', days[2]);
  return fallback;
}
