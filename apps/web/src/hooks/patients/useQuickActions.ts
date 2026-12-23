'use client';

import { useState } from 'react';
import { getClientI18n, resolveClientLocale } from '@/i18n/index';
import { useSupabase } from '@autamedica/auth/react';
import { quickActionsService } from '@/lib/patients/services/quick-actions.service';
import { logger } from '@autamedica/shared';

function quickActionErrors() {
  return getClientI18n(resolveClientLocale()).dict.patientPortal.errors;
}

export function useVitalSigns() {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const recordBloodPressure = async (systolic: number, diastolic: number, notes?: string) => {
    const errors = quickActionErrors();
    if (!supabase) return { success: false, error: errors.sessionRequired } as const;
    try {
      setLoading(true);
      setError(null);

      await quickActionsService.logVitalSign(supabase, {
        systolic,
        diastolic,
        notes,
      });
      return { success: true } as const;
    } catch (err) {
      const message = errors.quickBloodPressure;
      logger.error('[useVitalSigns]', err);
      setError(message);
      return { success: false, error: message } as const;
    } finally {
      setLoading(false);
    }
  };

  return { recordBloodPressure, loading, error };
}

export function useMedicationLog() {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmMedication = async (
    medicationName: string,
    dosage: string,
    notes?: string,
    status: 'taken' | 'skipped' | 'late' = 'taken',
  ) => {
    const errors = quickActionErrors();
    if (!supabase) return { success: false, error: errors.sessionRequired } as const;
    try {
      setLoading(true);
      setError(null);

      await quickActionsService.logMedication(supabase, {
        medicationName,
        dosage,
        notes,
        status,
      });
      return { success: true } as const;
    } catch (err) {
      const message = errors.quickMedication;
      logger.error('[useMedicationLog]', err);
      setError(message);
      return { success: false, error: message } as const;
    } finally {
      setLoading(false);
    }
  };

  return { confirmMedication, loading, error };
}

export function useSymptomReport() {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reportSymptom = async (data: {
    symptomName: string;
    severity: number;
    description?: string;
    duration?: string;
    frequency?: string;
    triggers?: string;
    isUrgent?: boolean;
    bodyLocation?: string;
  }) => {
    const errors = quickActionErrors();
    if (!supabase) return { success: false, error: errors.sessionRequired } as const;
    try {
      setLoading(true);
      setError(null);

      await quickActionsService.reportSymptom(supabase, {
        symptomName: data.symptomName,
        severity: data.severity,
        description: data.description,
        duration: data.duration,
        frequency: data.frequency,
        triggers: data.triggers,
        isUrgent: data.isUrgent,
        bodyLocation: data.bodyLocation,
      });
      return { success: true } as const;
    } catch (err) {
      const message = errors.quickSymptom;
      logger.error('[useSymptomReport]', err);
      setError(message);
      return { success: false, error: message } as const;
    } finally {
      setLoading(false);
    }
  };

  return { reportSymptom, loading, error };
}

export function useLabResults() {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadLabResult = async (data: {
    testType: string;
    testDate: string;
    laboratoryName?: string;
    fileUrl?: string;
    fileType?: string;
    notes?: string;
  }) => {
    const errors = quickActionErrors();
    if (!supabase) return { success: false, error: errors.sessionRequired } as const;
    try {
      setLoading(true);
      setError(null);

      await quickActionsService.uploadLabResult(supabase, {
        testType: data.testType,
        testDate: data.testDate,
        laboratoryName: data.laboratoryName,
        fileUrl: data.fileUrl,
        fileType: data.fileType,
        notes: data.notes,
      });
      return { success: true } as const;
    } catch (err) {
      const message = errors.quickLabResult;
      logger.error('[useLabResults]', err);
      setError(message);
      return { success: false, error: message } as const;
    } finally {
      setLoading(false);
    }
  };

  return { uploadLabResult, loading, error };
}

export function useCommunityPost() {
  const supabase = useSupabase();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createPost = async (data: {
    groupId: string;
    title: string;
    content: string;
    isAnonymous?: boolean;
    tags?: string[];
  }) => {
    const errors = quickActionErrors();
    if (!supabase) return { success: false, error: errors.sessionRequired } as const;
    try {
      setLoading(true);
      setError(null);

      await quickActionsService.createCommunityPost(supabase, {
        groupId: data.groupId,
        title: data.title,
        content: data.content,
        isAnonymous: data.isAnonymous,
        tags: data.tags,
      });
      return { success: true } as const;
    } catch (err) {
      const message = errors.quickCommunityPost;
      logger.error('[useCommunityPost]', err);
      setError(message);
      return { success: false, error: message } as const;
    } finally {
      setLoading(false);
    }
  };

  return { createPost, loading, error };
}
