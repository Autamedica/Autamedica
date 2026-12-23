import type {
  AppointmentWithDoctor,
  CreateAppointmentInput,
} from '@/lib/patients/types/appointment'
import type { Locale } from '@/i18n/index'
import type { BillingCurrencyCode, CareCountryCode } from '@/i18n/patient-localization'

export interface DoctorLicensePill {
  country: 'AR' | 'BR' | 'UY'
  label: string
  jurisdiction?: string | null
}

export interface DoctorOption {
  id: string
  specialty: string | null
  consultation_fee: number | null
  care_country?: CareCountryCode
  currency?: BillingCurrencyCode
  timezone?: string
  first_name: string | null
  last_name: string | null
  has_availability?: boolean
  active_plan?: string | null
  label: string
  license_number?: string | null
  avatar_url?: string | null
  overall_score?: number
  rank_position?: number | null
  vademecum_validations_count?: number
  vademecum_visibility_boost?: number
  is_vademecum_validator?: boolean
  has_prescription_digital?: boolean
  license_pills?: DoctorLicensePill[]
}

export interface SlotData {
  doctor_id: string
  date: string
  start_time: string
  end_time: string
  duration_minutes: number
  location: string | null
  is_available: boolean
}

export interface CreateAppointmentModalProps {
  isOpen: boolean
  onClose: () => void
  onSubmit: (data: CreateAppointmentInput) => Promise<void>
  onReschedule?: (
    appointmentId: string,
    data: { start_time: string; duration_minutes: number },
  ) => Promise<void>
  rescheduleAppointment?: AppointmentWithDoctor | null
  initialDoctorId?: string
  patientTimeZone?: string
  patientCurrency?: BillingCurrencyCode | null
  locale?: Locale
  existingAppointments?: AppointmentWithDoctor[]
}
