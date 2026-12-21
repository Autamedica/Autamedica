import {
  DEFAULT_FALLBACK_TIMEZONE,
  getDateKeyInTimeZone,
  getIsoOffsetForTimeZone,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'

const APP_TIME_ZONE = DEFAULT_FALLBACK_TIMEZONE

export function localDateTimeInputToIso(
  date: string,
  time: string,
  timeZone: string = APP_TIME_ZONE,
): string {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)

  if (
    !Number.isInteger(year)
    || !Number.isInteger(month)
    || !Number.isInteger(day)
    || !Number.isInteger(hour)
    || !Number.isInteger(minute)
  ) {
    throw new Error('invalid_local_datetime')
  }

  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : APP_TIME_ZONE
  const yyyy = String(year).padStart(4, '0')
  const mm = String(month).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  const hh = String(hour).padStart(2, '0')
  const min = String(minute).padStart(2, '0')

  // Resolve the IANA offset on the exact target date (handles DST transitions accurately).
  const probeUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))
  const firstOffset = getIsoOffsetForTimeZone(probeUtc, safeTz)
  const firstCandidate = new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:00${firstOffset}`)
  const refinedOffset = getIsoOffsetForTimeZone(firstCandidate, safeTz)
  return new Date(`${yyyy}-${mm}-${dd}T${hh}:${min}:00${refinedOffset}`).toISOString()
}

export function localDateInput(
  date = new Date(),
  timeZone: string = APP_TIME_ZONE,
): string {
  const safeTz = isValidIanaTimeZone(timeZone) ? timeZone : APP_TIME_ZONE
  return getDateKeyInTimeZone(date, safeTz)
}

export function isPastAppointmentStart(value: string, now = new Date()): boolean {
  const parsed = new Date(value)
  const timestamp = parsed.getTime()
  return Number.isFinite(timestamp) && timestamp <= now.getTime()
}
