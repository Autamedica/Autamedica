'use client';

import { useCallback, useState } from 'react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import { patientErrorMessage } from '@/i18n/patient-errors';
import { logger } from '@autamedica/shared';
import { fetchApi } from '@/lib/api-client';
import type { ProfileUpdateInput, Profile } from '@/lib/patients/lib/zod/profiles';
import type { PatientProfileUpdateInput, Patient } from '@/lib/patients/lib/zod/patients';

export interface PatientProfileUpdateResult {
  profile: Profile | null;
  patient: Patient | null;
}

export interface UsePatientProfileReturn {
  isSaving: boolean;
  error: string | null;
  success: boolean;
  updateProfile: (input: {
    profile?: ProfileUpdateInput;
    patient?: PatientProfileUpdateInput;
  }) => Promise<PatientProfileUpdateResult | null>;
  resetStatus: () => void;
}

export function usePatientProfile(userId: string | null, localeProp?: Locale): UsePatientProfileReturn {
  const locale = resolveClientLocale(localeProp);
  const errors = getClientI18n(locale).dict.patientPortal.errors;
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const updateProfile = useCallback<UsePatientProfileReturn['updateProfile']>(
    async ({ profile, patient }) => {
      if (!userId) {
        setError(errors.sessionExpired);
        return null;
      }

      try {
        setIsSaving(true);
        setError(null);
        setSuccess(false);

        if (typeof window === 'undefined') {
          setError(errors.browserOnly);
          return null;
        }

        const data = await fetchApi<PatientProfileUpdateResult>('/api/patients/profile', {
          method: 'PATCH',
          body: { profile, patient },
        });
        setSuccess(true);
        return { profile: data?.profile ?? null, patient: data?.patient ?? null };
      } catch (updateError) {
        logger.error('[usePatientProfile] update failed', updateError);
        setError(patientErrorMessage(updateError, locale, errors.profileSave));
        return null;
      } finally {
        setIsSaving(false);
      }
    },
    [errors.browserOnly, errors.profileSave, errors.sessionExpired, locale, userId],
  );

  const resetStatus = useCallback(() => {
    setError(null);
    setSuccess(false);
  }, []);

  return {
    isSaving,
    error,
    success,
    updateProfile,
    resetStatus,
  };
}
