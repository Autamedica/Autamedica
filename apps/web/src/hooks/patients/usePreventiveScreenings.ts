'use client';

import { fetchApi, ApiError } from '@/lib/api-client';
import { getClientI18n, resolveClientLocale } from '@/i18n/index';
import type {
  PatientScreeningWithDetails,
  ScreeningRecommendation,
  ScreeningStatusType
} from '@autamedica/types';
import { useCallback, useEffect, useState } from 'react';

interface UsePreventiveScreeningsOptions {
  patientId?: string;
  status?: ScreeningStatusType[];
  categoryFilter?: string;
  includeCompleted?: boolean;
}

export interface CompleteScreeningDetails {
  completedDate?: string;
  notes?: string;
  resultSummary?: string;
}

interface UsePreventiveScreeningsResult {
  myScreenings: PatientScreeningWithDetails[];
  recommendations: ScreeningRecommendation[];
  isLoading: boolean;
  isLoadingRecommendations: boolean;
  error: string | null;
  scheduleScreening: (screeningId: string, scheduledDate: Date) => Promise<{ success: boolean; error?: string }>;
  markAsCompleted: (
    patientScreeningId: string,
    resultSummaryOrDetails?: string | CompleteScreeningDetails,
  ) => Promise<{ success: boolean; error?: string }>;
  recordCatalogCompleted: (
    screeningId: string,
    details?: CompleteScreeningDetails,
  ) => Promise<{ success: boolean; error?: string }>;
  markNotApplicable: (
    target: { patientScreeningId?: string; screeningId?: string; reason: string },
  ) => Promise<{ success: boolean; error?: string }>;
  cancelScreening: (patientScreeningId: string) => Promise<{ success: boolean; error?: string }>;
  refetch: () => Promise<void>;
}

interface ScreeningsApiResponse {
  screenings: PatientScreeningWithDetails[];
  recommendations: ScreeningRecommendation[];
}

export function usePreventiveScreenings(
  options: UsePreventiveScreeningsOptions = {}
): UsePreventiveScreeningsResult {
  const [myScreenings, setMyScreenings] = useState<PatientScreeningWithDetails[]>([]);
  const [recommendations, setRecommendations] = useState<ScreeningRecommendation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchScreenings = useCallback(async () => {
    if (!options.patientId) {
      setMyScreenings([]);
      setRecommendations([]);
      setIsLoading(false);
      setIsLoadingRecommendations(false);
      return;
    }

    try {
      setIsLoading(true);
      setIsLoadingRecommendations(true);
      setError(null);

      const params = new URLSearchParams();
      if (options.status && options.status.length > 0) {
        params.set('status', options.status.join(','));
      }
      if (options.categoryFilter) {
        params.set('category', options.categoryFilter);
      }
      if (options.includeCompleted) {
        params.set('includeCompleted', 'true');
      }

      const query = params.toString();
      const url = `/api/patients/screenings${query ? `?${query}` : ''}`;
      const data = await fetchApi<ScreeningsApiResponse>(url);

      setMyScreenings(data.screenings);
      setRecommendations(data.recommendations);
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.loadError;
      setError(message);
    } finally {
      setIsLoading(false);
      setIsLoadingRecommendations(false);
    }
  }, [options.patientId, options.status, options.categoryFilter, options.includeCompleted]);

  const scheduleScreening = useCallback(async (
    screeningId: string,
    scheduledDate: Date
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await fetchApi('/api/patients/screenings', {
        method: 'POST',
        body: { action: 'schedule', screeningId, scheduledDate: scheduledDate.toISOString() },
      });
      await fetchScreenings();
      return { success: true };
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.scheduleError;
      return { success: false, error: message };
    }
  }, [fetchScreenings]);

  const markAsCompleted = useCallback(async (
    patientScreeningId: string,
    resultSummaryOrDetails?: string | CompleteScreeningDetails,
  ): Promise<{ success: boolean; error?: string }> => {
    const details: CompleteScreeningDetails =
      typeof resultSummaryOrDetails === 'string'
        ? { resultSummary: resultSummaryOrDetails }
        : (resultSummaryOrDetails ?? {});
    try {
      await fetchApi(`/api/patients/screenings/${patientScreeningId}`, {
        method: 'PATCH',
        body: {
          action: 'complete',
          completedDate: details.completedDate,
          notes: details.notes,
          resultSummary: details.resultSummary,
        },
      });
      await fetchScreenings();
      return { success: true };
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.completeError;
      return { success: false, error: message };
    }
  }, [fetchScreenings]);

  const recordCatalogCompleted = useCallback(async (
    screeningId: string,
    details?: CompleteScreeningDetails,
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await fetchApi('/api/patients/screenings', {
        method: 'POST',
        body: {
          action: 'complete',
          screeningId,
          completedDate: details?.completedDate,
          notes: details?.notes,
          resultSummary: details?.resultSummary,
        },
      });
      await fetchScreenings();
      return { success: true };
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.completeError;
      return { success: false, error: message };
    }
  }, [fetchScreenings]);

  const markNotApplicable = useCallback(async (
    target: { patientScreeningId?: string; screeningId?: string; reason: string },
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      if (target.patientScreeningId) {
        await fetchApi(`/api/patients/screenings/${target.patientScreeningId}`, {
          method: 'PATCH',
          body: { action: 'not_applicable', reason: target.reason },
        });
      } else if (target.screeningId) {
        await fetchApi('/api/patients/screenings', {
          method: 'POST',
          body: { action: 'not_applicable', screeningId: target.screeningId, reason: target.reason },
        });
      }
      await fetchScreenings();
      return { success: true };
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.cancelError;
      return { success: false, error: message };
    }
  }, [fetchScreenings]);

  const cancelScreening = useCallback(async (
    patientScreeningId: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      await fetchApi(`/api/patients/screenings/${patientScreeningId}`, {
        method: 'PATCH',
        body: { action: 'cancel' },
      });
      await fetchScreenings();
      return { success: true };
    } catch (err) {
      const copy = getClientI18n(resolveClientLocale()).dict.patientPortal.preventive;
      const message = err instanceof ApiError ? err.message : copy.cancelError;
      return { success: false, error: message };
    }
  }, [fetchScreenings]);

  const refetch = useCallback(async () => {
    await fetchScreenings();
  }, [fetchScreenings]);

  useEffect(() => {
    fetchScreenings();
  }, [fetchScreenings]);

  return {
    myScreenings,
    recommendations,
    isLoading,
    isLoadingRecommendations,
    error,
    scheduleScreening,
    markAsCompleted,
    recordCatalogCompleted,
    markNotApplicable,
    cancelScreening,
    refetch,
  };
}
