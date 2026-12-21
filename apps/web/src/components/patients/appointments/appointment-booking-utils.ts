import { ArrowRight, Clock, MapPin, Video, type LucideIcon } from 'lucide-react'
import type { AppointmentType } from '@/lib/patients/types/appointment'
import {
  getDateKeyInTimeZone,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization'

function parseYmdUtcNoon(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0))
}

function formatUtcNoonYmd(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function toLocalYmd(date: Date, timeZone?: string): string {
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    return getDateKeyInTimeZone(date, timeZone)
  }
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getWeekRange(baseDate: Date, timeZone?: string): { from: string; to: string } {
  const baseKey = toLocalYmd(baseDate, timeZone)
  const anchor = parseYmdUtcNoon(baseKey)
  const day = anchor.getUTCDay()
  const diffToMonday = day === 0 ? -6 : 1 - day
  const monday = new Date(anchor.getTime() + diffToMonday * 86_400_000)
  const sunday = new Date(monday.getTime() + 6 * 86_400_000)
  return {
    from: formatUtcNoonYmd(monday),
    to: formatUtcNoonYmd(sunday),
  }
}

export function formatDayShort(
  dateStr: string,
  intlLocale = 'es-AR',
): { weekday: string; day: string } {
  const d = parseYmdUtcNoon(dateStr)
  return {
    weekday: new Intl.DateTimeFormat(intlLocale, {
      weekday: 'short',
      timeZone: 'UTC',
    })
      .format(d)
      .replace('.', ''),
    day: new Intl.DateTimeFormat(intlLocale, {
      day: 'numeric',
      timeZone: 'UTC',
    }).format(d),
  }
}

export function formatTime(
  isoString: string,
  intlLocale = 'es-AR',
  timeZone?: string,
): string {
  const options: Intl.DateTimeFormatOptions = {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }
  if (timeZone && isValidIanaTimeZone(timeZone)) {
    options.timeZone = timeZone
  }
  return new Intl.DateTimeFormat(intlLocale, options).format(new Date(isoString))
}

export function getDaysInRange(from: string, to: string): string[] {
  const days: string[] = []
  const current = parseYmdUtcNoon(from)
  const end = parseYmdUtcNoon(to)
  while (current.getTime() <= end.getTime()) {
    days.push(formatUtcNoonYmd(current))
    current.setUTCDate(current.getUTCDate() + 1)
  }
  return days
}

export const APPOINTMENT_TYPES: {
  value: AppointmentType
  label: string
  labelPt: string
  icon: LucideIcon
  desc: string
  descPt: string
}[] = [
  { value: 'telemedicine', label: 'Telemedicina', labelPt: 'Telemedicina', icon: Video, desc: 'Consulta por videollamada', descPt: 'Consulta por videochamada' },
  { value: 'consultation', label: 'Presencial', labelPt: 'Presencial', icon: MapPin, desc: 'Consulta en consultorio', descPt: 'Consulta no consultório' },
  { value: 'follow_up', label: 'Control de continuidad', labelPt: 'Retorno de continuidade', icon: ArrowRight, desc: 'Revisión y renovación', descPt: 'Revisão e renovação' },
  { value: 'emergency', label: 'Urgencia', labelPt: 'Urgência', icon: Clock, desc: 'Atención prioritaria', descPt: 'Atendimento prioritário' },
]
