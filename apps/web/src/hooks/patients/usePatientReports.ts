/**
 * Hook: usePatientReports — fetches and manages patient medical reports.
 *
 * Architecture: Capa 2 (Hook/Controller) — manages state, delegates to services.
 */
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { patientErrorMessage } from '@/i18n/patient-errors'
import { useState, useEffect, useCallback } from 'react'
import { fetchApi } from '@/lib/api-client'
import { logger } from '@autamedica/shared'
import { patientReportsService } from '@/lib/patients/services/patient-reports.service'

export interface PatientReport {
  id: string
  title: string
  type: string
  dateRecorded: string | null
  doctorName: string | null
  hasSoap: boolean
  aiGenerated: boolean
}

interface UsePatientReportsReturn {
  reports: PatientReport[]
  loading: boolean
  error: string | null
  downloadPdf: (reportId: string) => Promise<void>
  downloading: string | null
  refresh: () => Promise<void>
}

export function usePatientReports(localeProp?: Locale): UsePatientReportsReturn {
  const locale = resolveClientLocale(localeProp)
  const copy = getClientI18n(locale).dict.patientPortal.errors
  const [reports, setReports] = useState<PatientReport[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)

  const fetchReports = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const result = await fetchApi<PatientReport[]>('/api/patients/reports')
      setReports(result ?? [])
    } catch (err) {
      logger.error('[usePatientReports] fetch failed', err)
      setError(patientErrorMessage(err, locale, copy.reports))
    } finally {
      setLoading(false)
    }
  }, [copy, locale])

  useEffect(() => {
    fetchReports()
  }, [fetchReports])

  const downloadPdf = useCallback(async (reportId: string) => {
    try {
      setDownloading(reportId)
      await patientReportsService.downloadPdf(reportId)
    } catch (err) {
      logger.error('[usePatientReports] PDF download failed', err)
      setError(patientErrorMessage(err, locale, copy.download))
    } finally {
      setDownloading(null)
    }
  }, [copy, locale])

  return {
    reports,
    loading,
    error,
    downloadPdf,
    downloading,
    refresh: fetchReports,
  }
}
