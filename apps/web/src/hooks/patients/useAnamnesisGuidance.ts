/**
 * Hook: useAnamnesisGuidance — manages AI extraction checkpoints during anamnesis.
 * Capa 2 — Estado + API calls, sin lógica de negocio.
 */
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { patientErrorMessage } from '@/i18n/patient-errors'
import { useState, useCallback, useRef } from 'react'
import { ApiError, fetchApi } from '@/lib/api-client'
import {
  transformGuidance,
  hasActionableGuidance,
  type ExtractionGuidance,
} from '@/lib/patients/services/anamnesis-guidance.service'
import type { ExtractionServiceResult } from '@/lib/patients/services/anamnesis-extraction.service'
import { logger } from '@autamedica/shared'

export interface ClarificationTurn {
  question: string
  answer: string
  timestamp: string
}

interface UseAnamnesisGuidanceReturn {
  guidance: ExtractionGuidance | null
  clarificationTurns: ClarificationTurn[]
  isExtracting: boolean
  extractionError: string | null
  authRequired: boolean
  triggerExtraction: (checkpoint: 'partial' | 'final', modifiedSections?: string[]) => Promise<ExtractionGuidance | null>
  addClarification: (question: string, answer: string) => void
  dismissGuidance: () => void
}

export function useAnamnesisGuidance(localeProp?: Locale): UseAnamnesisGuidanceReturn {
  const locale = resolveClientLocale(localeProp)
  const copy = getClientI18n(locale).dict.patientPortal.errors
  const [guidance, setGuidance] = useState<ExtractionGuidance | null>(null)
  const [clarificationTurns, setClarificationTurns] = useState<ClarificationTurn[]>([])
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractionError, setExtractionError] = useState<string | null>(null)
  const [authRequired, setAuthRequired] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const triggerExtraction = useCallback(async (
    checkpoint: 'partial' | 'final',
    modifiedSections?: string[],
  ): Promise<ExtractionGuidance | null> => {
    // Cancel any in-flight extraction
    abortRef.current?.abort()
    abortRef.current = new AbortController()

    setIsExtracting(true)
    setExtractionError(null)
    setAuthRequired(false)

    try {
      const result = await fetchApi<ExtractionServiceResult>(
        '/api/patients/anamnesis/extract',
        {
          method: 'POST',
          body: {
            checkpoint,
            clarificationTurns: clarificationTurns.map(t => ({
              question: t.question,
              answer: t.answer,
            })),
            ...(modifiedSections && { modifiedSections }),
          },
          signal: abortRef.current.signal,
        },
      )

      // Guard against malformed or empty extraction results
      if (!result?.guidance) {
        logger.warn('[useAnamnesisGuidance] Extraction returned no guidance data')
        setGuidance(null)
        return null
      }

      const transformed = transformGuidance(result, locale)

      if (hasActionableGuidance(transformed)) {
        setGuidance(transformed)
        return transformed
      }

      // No actionable questions — clear guidance
      setGuidance(null)
      return null
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthRequired(true)
        setExtractionError('unauthorized')
        setGuidance(null)
        return null
      }

      // Non-blocking for partial checkpoint — patient can continue
      if (checkpoint === 'partial') {
        logger.warn('[useAnamnesisGuidance] Partial extraction failed, continuing', err)
        setGuidance(null)
        return null
      }

      // Final checkpoint: retry once before giving up
      logger.warn('[useAnamnesisGuidance] Final extraction failed, retrying once', err)
      try {
        await new Promise(r => setTimeout(r, 2000))
        const retryResult = await fetchApi<ExtractionServiceResult>(
          '/api/patients/anamnesis/extract',
          {
            method: 'POST',
            body: {
              checkpoint,
              clarificationTurns: clarificationTurns.map(t => ({
                question: t.question,
                answer: t.answer,
              })),
              ...(modifiedSections && { modifiedSections }),
            },
          },
        )
        if (retryResult?.guidance) {
          const transformed = transformGuidance(retryResult, locale)
          if (hasActionableGuidance(transformed)) {
            setGuidance(transformed)
            return transformed
          }
        }
        setGuidance(null)
        return null
      } catch (retryErr) {
        logger.error('[useAnamnesisGuidance] Final extraction retry also failed', retryErr)
        setExtractionError(patientErrorMessage(retryErr, locale, copy.guidance))
        setGuidance(null)
        return null
      }
    } finally {
      setIsExtracting(false)
    }
  }, [clarificationTurns, copy, locale])

  const addClarification = useCallback((question: string, answer: string) => {
    setClarificationTurns(prev => [
      ...prev,
      { question, answer, timestamp: new Date().toISOString() },
    ])
  }, [])

  const dismissGuidance = useCallback(() => {
    setGuidance(null)
  }, [])

  return {
    guidance,
    clarificationTurns,
    isExtracting,
    extractionError,
    authRequired,
    triggerExtraction,
    addClarification,
    dismissGuidance,
  }
}
