'use client';

import { useState, useCallback, useEffect } from 'react';
import { logger } from '@autamedica/shared';
import { fetchApi } from '@/lib/api-client';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import { patientErrorMessage } from '@/i18n/patient-errors';
import type {
  AppointmentWithDoctor,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from '@/lib/patients/types/appointment';

interface ExpectedPaymentOffer {
  expectedAmountCents?: number | null;
  expectedCurrency?: string | null;
  // Issue #1570: set only after the patient explicitly confirmed the final
  // amount/funding-source review; without it the server never debits wallet.
  confirmWalletDebit?: boolean;
}

export interface CancelAppointmentResult {
  ok: boolean;
  walletRestoredCents: number | null;
  walletRestitutionStatus: string | null;
  currency: string | null;
}

interface UseAppointmentsResult {
  appointments: AppointmentWithDoctor[];
  loading: boolean;
  error: string | null;
  createAppointment: (data: CreateAppointmentInput) => Promise<AppointmentWithDoctor | null>;
  createAppointmentPayment: (
    id: string,
    expectedOffer?: ExpectedPaymentOffer,
  ) => Promise<{
    appointmentPaymentId: string;
    checkoutUrl: string | null;
    preferenceId: string | null;
    amount: number;
    totalAmountCents?: number;
    walletAppliedCents?: number;
    externalAmountCents?: number;
    walletReservationId?: string | null;
    currency: string;
    paymentSource: 'mercadopago' | 'patient_wallet' | 'mixed_wallet_mercadopago';
    status: 'checkout_required' | 'covered_by_credit' | 'confirmation_required';
    walletLedgerId?: string | null;
    remainingCreditCents?: number | null;
    walletAvailableCents?: number | null;
    walletBalanceAfterCents?: number | null;
  } | null>;
  updateAppointment: (id: string, data: UpdateAppointmentInput) => Promise<AppointmentWithDoctor | null>;
  cancelAppointment: (id: string) => Promise<CancelAppointmentResult>;
  refreshAppointments: () => Promise<void>;
}

export function useAppointments(localeProp?: Locale): UseAppointmentsResult {
  const locale = resolveClientLocale(localeProp);
  const [appointments, setAppointments] = useState<AppointmentWithDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshAppointments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchApi<AppointmentWithDoctor[]>('/api/patients/appointments');
      setAppointments(data || []);
    } catch (err) {
      setError(patientErrorMessage(err, locale,
        locale === 'pt' ? 'Não foi possível carregar as consultas' : 'Error al cargar las citas',
      ));
      logger.error('[useAppointments] Error:', err);
    } finally {
      setLoading(false);
    }
  }, [locale]);

  const createAppointment = useCallback(async (
    data: CreateAppointmentInput
  ): Promise<AppointmentWithDoctor | null> => {
    setLoading(true);
    setError(null);
    try {
      const created = await fetchApi<AppointmentWithDoctor>('/api/patients/appointments', { body: data });
      setAppointments(prev => [created, ...prev]);
      return created;
    } catch (err) {
      setError(patientErrorMessage(err, locale,
        locale === 'pt' ? 'Não foi possível agendar a consulta' : 'Error al crear la cita',
      ));
      logger.error('[useAppointments] Create error:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [locale]);

  const createAppointmentPayment = useCallback(async (
    id: string,
    expectedOffer?: ExpectedPaymentOffer,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const bodyPayload: Record<string, unknown> = {};
      if (
        typeof expectedOffer?.expectedAmountCents === 'number' &&
        Number.isFinite(expectedOffer.expectedAmountCents) &&
        expectedOffer.expectedAmountCents > 0
      ) {
        bodyPayload.expectedAmountCents = Math.round(expectedOffer.expectedAmountCents);
      }
      if (
        typeof expectedOffer?.expectedCurrency === 'string' &&
        expectedOffer.expectedCurrency.trim().length > 0
      ) {
        bodyPayload.expectedCurrency = expectedOffer.expectedCurrency.trim().toUpperCase();
      }
      if (expectedOffer?.confirmWalletDebit === true) {
        bodyPayload.confirmWalletDebit = true;
      }
      const hasBody = Object.keys(bodyPayload).length > 0;

      return await fetchApi<{
        appointmentPaymentId: string;
        checkoutUrl: string | null;
        preferenceId: string | null;
        amount: number;
        totalAmountCents?: number;
        walletAppliedCents?: number;
        externalAmountCents?: number;
        walletReservationId?: string | null;
        currency: string;
        paymentSource: 'mercadopago' | 'patient_wallet' | 'mixed_wallet_mercadopago';
        status: 'checkout_required' | 'covered_by_credit' | 'confirmation_required';
        walletLedgerId?: string | null;
        remainingCreditCents?: number | null;
        walletAvailableCents?: number | null;
        walletBalanceAfterCents?: number | null;
      }>(`/api/patients/appointments/${id}/payment`, {
        method: 'POST',
        ...(hasBody ? { body: bodyPayload } : {}),
      });
    } catch (err) {
      setError(patientErrorMessage(err, locale,
        locale === 'pt' ? 'Não foi possível iniciar o pagamento' : 'Error al iniciar el pago',
      ));
      logger.error('[useAppointments] Payment error:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [locale]);

  const updateAppointment = useCallback(async (
    id: string,
    data: UpdateAppointmentInput
  ): Promise<AppointmentWithDoctor | null> => {
    setLoading(true);
    setError(null);
    try {
      const updated = await fetchApi<AppointmentWithDoctor>(`/api/patients/appointments/${id}`, {
        method: 'PATCH',
        body: data,
      });
      setAppointments(prev => prev.map(apt => (apt.id === id ? updated : apt)));
      return updated;
    } catch (err) {
      setError(patientErrorMessage(err, locale,
        locale === 'pt' ? 'Não foi possível atualizar a consulta' : 'Error al actualizar la cita',
      ));
      logger.error('[useAppointments] Update error:', err);
      return null;
    } finally {
      setLoading(false);
    }
  }, [locale]);

  const cancelAppointment = useCallback(async (id: string): Promise<CancelAppointmentResult> => {
    setLoading(true);
    setError(null);
    try {
      const cancelled = await fetchApi<{
        walletRestitution?: {
          status?: string | null;
          restoredCents?: number | null;
          currency?: string | null;
        } | null;
      }>(`/api/patients/appointments/${id}`, { method: 'DELETE' });
      setAppointments(prev =>
        prev.map(apt => apt.id === id ? { ...apt, status: 'cancelled' as const } : apt)
      );
      return {
        ok: true,
        walletRestoredCents:
          typeof cancelled?.walletRestitution?.restoredCents === 'number'
            ? cancelled.walletRestitution.restoredCents
            : null,
        walletRestitutionStatus: cancelled?.walletRestitution?.status ?? null,
        currency: cancelled?.walletRestitution?.currency ?? null,
      };
    } catch (err) {
      setError(patientErrorMessage(err, locale,
        locale === 'pt' ? 'Não foi possível cancelar a consulta' : 'Error al cancelar la cita',
      ));
      logger.error('[useAppointments] Cancel error:', err);
      return {
        ok: false,
        walletRestoredCents: null,
        walletRestitutionStatus: null,
        currency: null,
      };
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    refreshAppointments();
  }, [refreshAppointments]);

  return {
    appointments,
    loading,
    error,
    createAppointment,
    createAppointmentPayment,
    updateAppointment,
    cancelAppointment,
    refreshAppointments,
  };
}
