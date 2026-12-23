import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { patientErrorMessage } from '@/i18n/patient-errors'
import type {
  MedicalHistorySummary,
  MedicalHistoryTimeline,
  PatientPrescription,
} from '@/lib/patients/types/medical-history'
import { fetchApi } from '@/lib/api-client'
import { buildMedicalHistorySummary, buildMedicalHistoryTimeline } from '@/lib/patients/services/medical-history.frontend'
import { buildPatientPrescriptions } from '@/lib/patients/services/prescription-read-model'
import { logger } from '@autamedica/shared'
import { useCallback, useEffect, useState } from 'react'

interface MedicalHistoryApiResponse {
  prescriptions?: unknown[]
  certificates?: unknown[]
  orders?: unknown[]
  summary: {
    medications: unknown[]
    conditions: unknown[]
    allergies: unknown[]
  }
  timeline: unknown[]
  anamnesis: unknown[]
}

export function useMedicalHistory(patientId?: string, localeProp?: Locale) {
  const locale = resolveClientLocale(localeProp)
  const copy = getClientI18n(locale).dict.patientPortal.errors
  const [summary, setSummary] = useState<MedicalHistorySummary | null>(null)
  const [timeline, setTimeline] = useState<MedicalHistoryTimeline | null>(null)
  const [prescriptions, setPrescriptions] = useState<PatientPrescription[]>([])
  const [certificates, setCertificates] = useState<Array<Record<string, unknown>>>([])
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const applyMedicalHistoryResponse = useCallback((data: MedicalHistoryApiResponse) => {
    const allRecords = [
      ...(data.summary.medications ?? []),
      ...(data.summary.conditions ?? []),
      ...(data.summary.allergies ?? []),
    ] as Parameters<typeof buildMedicalHistorySummary>[1]

    const timelineRecords = (data.timeline ?? []) as Parameters<typeof buildMedicalHistoryTimeline>[1]

    const effectivePatientId = (patientId ?? '') as import('@autamedica/types').PatientId
    setSummary(buildMedicalHistorySummary(effectivePatientId, allRecords))
    setTimeline(buildMedicalHistoryTimeline(effectivePatientId, timelineRecords))

    const rawPrescriptions = (data.prescriptions ?? data.summary.medications ?? []) as Parameters<
      typeof buildPatientPrescriptions
    >[0]
    setPrescriptions(buildPatientPrescriptions(rawPrescriptions))
    setCertificates((data.certificates ?? []) as Array<Record<string, unknown>>)
    setOrders((data.orders ?? []) as Array<Record<string, unknown>>)
  }, [patientId])

  const fetchMedicalHistory = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const data = await fetchApi<MedicalHistoryApiResponse>('/api/patients/medical-history')
      applyMedicalHistoryResponse(data)
    } catch (err) {
      logger.error('Error fetching medical history:', err)
      setError(patientErrorMessage(err, locale, copy.history))
    } finally {
      setLoading(false)
    }
  }, [applyMedicalHistoryResponse, copy, locale])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        setLoading(true)
        setError(null)

        const data = await fetchApi<MedicalHistoryApiResponse>('/api/patients/medical-history')
        if (cancelled) return

        applyMedicalHistoryResponse(data)
      } catch (err) {
        if (cancelled) return
        logger.error('Error fetching medical history:', err)
        setError(patientErrorMessage(err, locale, copy.history))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => { cancelled = true }
  }, [applyMedicalHistoryResponse, copy, locale])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchMedicalHistory()
      }
    }

    window.addEventListener('focus', refreshWhenVisible)
    window.addEventListener('pageshow', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)

    return () => {
      window.removeEventListener('focus', refreshWhenVisible)
      window.removeEventListener('pageshow', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [fetchMedicalHistory])

  const addCondition = async (condition: { condition: string; icd10_code?: string; notes?: string }) => {
    try {
      await fetchApi('/api/patients/medical-history/conditions', {
        body: { name: condition.condition, notes: condition.notes },
      })
      await fetchMedicalHistory()
    } catch (err) {
      logger.error('Error adding condition:', err)
      setError(patientErrorMessage(err, locale, copy.addCondition))
    }
  }

  const addMedication = async (medication: {
    medication_name: string
    dosage?: string
    frequency?: string
    route?: string
    reason?: string
    end_date?: string | null
  }) => {
    try {
      await fetchApi('/api/patients/medical-history/medications', {
        body: {
          name: medication.medication_name,
          dosage: medication.dosage,
          frequency: medication.frequency,
          notes: medication.reason,
        },
      })
      await fetchMedicalHistory()
    } catch (err) {
      logger.error('Error adding medication:', err)
      setError(patientErrorMessage(err, locale, copy.addMedication))
    }
  }

  const addAllergy = async (allergy: {
    allergen: string
    type?: string
    severity?: string
    reaction?: string
    notes?: string
  }) => {
    try {
      await fetchApi('/api/patients/medical-history/allergies', {
        body: {
          name: allergy.allergen,
          severity: allergy.severity,
          reaction: allergy.reaction,
          notes: allergy.notes,
        },
      })
      await fetchMedicalHistory()
    } catch (err) {
      logger.error('Error adding allergy:', err)
      setError(patientErrorMessage(err, locale, copy.addAllergy))
    }
  }

  return {
    summary,
    timeline,
    prescriptions,
    certificates,
    orders,
    loading,
    error,
    refresh: fetchMedicalHistory,
    addCondition,
    addMedication,
    addAllergy,
  }
}
