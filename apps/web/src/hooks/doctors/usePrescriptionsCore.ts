/**
 * Hook: Prescriptions Core — typed with @autamedica/prescriptions models.
 * Consumes the SAME endpoints as usePrescriptions but returns IssuedPrescription[].
 */
import { issueFetch } from '@/lib/mfa/issue-client'
import { useState, useEffect, useCallback } from 'react';
import { logger } from '@autamedica/shared';
import { ApiError } from '@/lib/api-client';
import type { IssuedPrescription } from '@autamedica/prescriptions';
import type { Prescription } from '@/lib/doctors/types/medical';
import { mapLegacyToCore } from '@/lib/doctors/types/prescription-core.dto';

interface PrescriptionCoreFilters {
  status?: string;
  medicationName?: string;
  activeOnly?: boolean;
}

export interface IssuanceResult {
  id?: string;
  status?: 'active';
  cuir: string;
  qrContent: string;
  signedPdfUrl: string | null;
  issuedAt: string;
  expiresAt: string;
  vendorName?: string;
  vendorId?: string;
  signatureMethod?: 'ac_external' | 'electronic_simple' | 'electronic_verified';
  farmalinkDispatchStatus?:
    | 'farmalink_confirmed'
    | 'farmalink_credentials_pending'
    | 'farmalink_unavailable_local_issued'
    | 'not_applicable';
  farmalinkDispatchNote?: string;
}

interface UsePrescriptionsCoreResult {
  prescriptions: IssuedPrescription[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createDraft: (data: Record<string, unknown>) => Promise<Prescription>;
  updatePrescription: (id: string, updates: Record<string, unknown>) => Promise<void>;
  issuePrescription: (id: string) => Promise<IssuanceResult>;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { message: string };
}

const PRESCRIPTIONS_CHANGED_EVENT = 'medical-prescriptions:changed';

function buildQueryString(patientId: string | null, filters?: PrescriptionCoreFilters): string {
  const params = new URLSearchParams();
  if (patientId) params.set('patientId', patientId);
  if (filters?.status) params.set('status', filters.status);
  if (filters?.medicationName) params.set('medicationName', filters.medicationName);
  if (filters?.activeOnly) params.set('activeOnly', 'true');
  return params.toString();
}

async function parseApiError(res: Response, fallback: string): Promise<ApiError> {
  const text = await res.text().catch(() => '');
  if (text) {
    try {
      const parsed = JSON.parse(text) as {
        code?: string;
        verificationUrl?: string;
        error?: { code?: string; message?: string; details?: unknown } | string;
        message?: string;
      };
      const topCode = typeof parsed?.code === 'string' ? parsed.code : undefined;
      const verificationUrl =
        typeof parsed?.verificationUrl === 'string' ? parsed.verificationUrl : undefined;

      if (parsed?.error && typeof parsed.error === 'object') {
        const rawDetails = parsed.error.details;
        let structuredDetails: Record<string, unknown> | undefined;
        if (rawDetails && typeof rawDetails === 'object' && !Array.isArray(rawDetails)) {
          structuredDetails = { ...(rawDetails as Record<string, unknown>) };
        } else if (typeof rawDetails === 'string' && rawDetails.trim()) {
          structuredDetails = { detail: rawDetails.trim() };
        }
        if (verificationUrl) {
          structuredDetails = { ...(structuredDetails ?? {}), verificationUrl };
        }
        const nestedErrorCode =
          typeof structuredDetails?.errorCode === 'string'
            ? structuredDetails.errorCode
            : undefined;
        const resolvedCode = nestedErrorCode ?? topCode ?? parsed.error.code;
        return new ApiError(
          parsed.error.message ?? fallback,
          res.status,
          resolvedCode,
          structuredDetails,
        );
      }
      if (typeof parsed?.error === 'string') {
        return new ApiError(
          parsed.error,
          res.status,
          topCode,
          verificationUrl ? { verificationUrl } : undefined,
        );
      }
      if (typeof parsed?.message === 'string') {
        return new ApiError(
          parsed.message,
          res.status,
          topCode,
          verificationUrl ? { verificationUrl } : undefined,
        );
      }
    } catch {
      return new ApiError(text, res.status);
    }
  }
  return new ApiError(fallback, res.status);
}

function mapResponseToCore(legacyList: Prescription[]): IssuedPrescription[] {
  return legacyList.map(mapLegacyToCore);
}

export function usePrescriptionsCore(
  patientId: string | null,
  filters?: PrescriptionCoreFilters,
): UsePrescriptionsCoreResult {
  const [prescriptions, setPrescriptions] = useState<IssuedPrescription[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);

  useEffect(() => setIsClient(true), []);

  const filterStatus = filters?.status;
  const filterMedication = filters?.medicationName;
  const filterActive = filters?.activeOnly;

  const fetchPrescriptions = useCallback(async (): Promise<void> => {
    if (!isClient) {
      setPrescriptions([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const stableFilters: PrescriptionCoreFilters = {
        status: filterStatus,
        medicationName: filterMedication,
        activeOnly: filterActive,
      };
      const qs = buildQueryString(patientId, stableFilters);
      const url = qs ? `/api/doctors/prescriptions?${qs}` : '/api/doctors/prescriptions';
      const res = await fetch(url, {
        credentials: 'include',
      });

      if (!res.ok) {
        throw await parseApiError(res, `HTTP ${res.status}`);
      }

      const json = (await res.json()) as ApiEnvelope<Prescription[]>;
      if (!json.success || !json.data) {
        throw new ApiError(json.error?.message ?? 'Failed to fetch prescriptions', res.status);
      }

      setPrescriptions(mapResponseToCore(json.data));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Error desconocido';
      setError(`Error al cargar prescripciones: ${message}`);
      logger.error('[usePrescriptionsCore] fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [patientId, filterStatus, filterMedication, filterActive, isClient]);

  const createDraft = useCallback(async (data: Record<string, unknown>): Promise<Prescription> => {
    const idempotencyKey =
      typeof data.idempotency_key === 'string' && data.idempotency_key.trim().length > 0
        ? data.idempotency_key.trim()
        : undefined;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }

    const res = await fetch('/api/doctors/prescriptions', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      throw await parseApiError(res, 'Failed to create prescription');
    }

    const json = (await res.json()) as ApiEnvelope<Prescription>;
    if (!json.success || !json.data) {
      throw new ApiError(json.error?.message ?? 'Failed to create prescription', res.status);
    }

    window.dispatchEvent(new Event(PRESCRIPTIONS_CHANGED_EVENT));
    return json.data;
  }, []);

  const updatePrescription = useCallback(async (id: string, updates: Record<string, unknown>): Promise<void> => {
    const res = await fetch(`/api/doctors/prescriptions/${id}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });

    if (!res.ok) {
      throw await parseApiError(res, 'Failed to update prescription');
    }

    const json = (await res.json()) as ApiEnvelope<unknown>;
    if (!json.success) {
      throw new ApiError(json.error?.message ?? 'Failed to update prescription', res.status);
    }

    window.dispatchEvent(new Event(PRESCRIPTIONS_CHANGED_EVENT));
  }, []);

  const issuePrescription = useCallback(async (id: string): Promise<IssuanceResult> => {
    const res = await issueFetch(`/api/doctors/prescriptions/${id}/issue`, {
      method: 'POST',
      credentials: 'include',
    });

    if (!res.ok) {
      throw await parseApiError(res, 'Failed to issue prescription');
    }

    const json = (await res.json()) as ApiEnvelope<IssuanceResult>;
    if (!json.success || !json.data) {
      throw new ApiError(json.error?.message ?? 'Failed to issue prescription', res.status);
    }

    window.dispatchEvent(new Event(PRESCRIPTIONS_CHANGED_EVENT));
    return json.data;
  }, []);

  useEffect(() => {
    void fetchPrescriptions();
  }, [fetchPrescriptions]);

  useEffect(() => {
    const handleChanged = (): void => {
      void fetchPrescriptions();
    };

    window.addEventListener(PRESCRIPTIONS_CHANGED_EVENT, handleChanged);
    return () => {
      window.removeEventListener(PRESCRIPTIONS_CHANGED_EVENT, handleChanged);
    };
  }, [fetchPrescriptions]);

  return {
    prescriptions,
    loading,
    error,
    refresh: fetchPrescriptions,
    createDraft,
    updatePrescription,
    issuePrescription,
  };
}
