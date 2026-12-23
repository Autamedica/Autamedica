'use client';

import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import { patientErrorMessage } from '@/i18n/patient-errors';
import { fetchApi } from '@/lib/api-client';
import { logger } from '@autamedica/shared';
import type {
  ReproductiveHealthSpecialistWithProfile,
  ReproductiveHealthSpecialtyType,
  SpecialistAvailabilityStatus
} from '@autamedica/types';
import { useCallback, useEffect, useState } from 'react';

interface UseSpecialistsOptions {
  locale?: Locale;
  specialty?: ReproductiveHealthSpecialtyType;
  availableOnly?: boolean;
  certifiedOnly?: boolean;
}

interface UseSpecialistsResult {
  specialists: ReproductiveHealthSpecialistWithProfile[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

export function useReproductiveHealthSpecialists(
  options: UseSpecialistsOptions = {}
): UseSpecialistsResult {
  const locale = resolveClientLocale(options.locale);
  const errors = getClientI18n(locale).dict.patientPortal.errors;
  const [specialists, setSpecialists] = useState<ReproductiveHealthSpecialistWithProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSpecialists = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);

      const params = new URLSearchParams();
      if (options.specialty) params.set('specialty', options.specialty);
      if (options.availableOnly) params.set('availableOnly', 'true');
      if (options.certifiedOnly) params.set('certifiedOnly', 'true');

      const query = params.toString();
      const url = `/api/patients/reproductive-health/specialists${query ? `?${query}` : ''}`;
      const data = await fetchApi<ReproductiveHealthSpecialistWithProfile[]>(url);

      setSpecialists(data);
    } catch (err) {
      logger.error('[useReproductiveHealthSpecialists] fetch failed:', err);
      const message = patientErrorMessage(err, locale, errors.specialistsLoad);
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [errors.specialistsLoad, locale, options.specialty, options.availableOnly, options.certifiedOnly]);

  useEffect(() => {
    fetchSpecialists();
  }, [fetchSpecialists]);

  return {
    specialists,
    isLoading,
    error,
    refetch: fetchSpecialists,
  };
}

export function useSpecialistById(specialistId: string | null, localeProp?: Locale) {
  const locale = resolveClientLocale(localeProp);
  const errors = getClientI18n(locale).dict.patientPortal.errors;
  const [specialist, setSpecialist] = useState<ReproductiveHealthSpecialistWithProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!specialistId) {
      setSpecialist(null);
      setIsLoading(false);
      return;
    }

    const fetchSpecialist = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const data = await fetchApi<ReproductiveHealthSpecialistWithProfile>(
          `/api/patients/reproductive-health/specialists/${specialistId}`
        );
        setSpecialist(data);
      } catch (err) {
        logger.error('[useSpecialistById] fetch failed:', err);
        const message = patientErrorMessage(err, locale, errors.specialistLoad);
        setError(message);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSpecialist();
  }, [errors.specialistLoad, locale, specialistId]);

  return { specialist, isLoading, error };
}

export function useUpdateSpecialistAvailability(localeProp?: Locale) {
  const locale = resolveClientLocale(localeProp);
  const errors = getClientI18n(locale).dict.patientPortal.errors;
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateAvailability = useCallback(async (
    specialistId: string,
    status: SpecialistAvailabilityStatus
  ) => {
    try {
      setIsUpdating(true);
      setError(null);

      await fetchApi(`/api/patients/reproductive-health/specialists/${specialistId}`, {
        method: 'PATCH',
        body: { status },
      });

      return { success: true };
    } catch (err) {
      logger.error('[useUpdateSpecialistAvailability] update failed:', err);
      const message = patientErrorMessage(err, locale, errors.availabilityUpdate);
      setError(message);
      return { success: false, error: message };
    } finally {
      setIsUpdating(false);
    }
  }, [errors.availabilityUpdate, locale]);

  return {
    updateAvailability,
    isUpdating,
    error,
  };
}
