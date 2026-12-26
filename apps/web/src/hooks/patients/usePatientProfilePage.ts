'use client';

import { patientErrorMessage } from '@/i18n/patient-errors';
import { computeAgeFromIso, normalizeGender } from '@/lib/patients/lib/demographics';
import { ApiError, fetchApi } from '@/lib/api-client';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import { formatPlural } from '@/i18n/formatters';
import {
  isValidIanaTimeZone,
  type CareCountryCode,
} from '@/i18n/patient-localization';
import {
  getCareCountrySwitchErrorCopy,
  getCareCountrySwitchSuccessMessage,
  isCareCountrySwitchBlockReason,
  parseCareCountrySwitchError,
  resolveCareCountryMarketLocale,
  type CareCountrySwitchBlockReason,
} from '@/lib/patients/care-country-switch';
import {
  computeAppointmentCounters,
  selectNextUpcomingAppointment,
} from '@/lib/patients/services/patient-counters';
import {
  buildFormState,
  buildMissingFields,
  buildPayload,
  buildProfileCompletion,
  computeBmi,
  EMPTY_FORM,
  extractAnamnesisBirthDate,
  formatSectionName,
  getGenderLabel,
  toNullableNumber,
} from '@/lib/patients/services/profile-form';
import type {
  MissingProfileField,
  PatientProfileFormState,
} from '@/lib/patients/services/profile-form';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAnamnesis } from './useAnamnesis';
import { useAppointments } from './useAppointments';
import { useMedicalHistory } from './useMedicalHistory';
import { usePatientScreenings } from './usePatientScreenings';
import { usePatientReports } from './usePatientReports';
import type { UsePatientSessionResult } from './usePatientSession';
import { usePatientProfile } from './useProfile';

export type { PatientProfileFormState, MissingProfileField };

export interface UsePatientProfilePageReturn {
  form: PatientProfileFormState;
  setField: <K extends keyof PatientProfileFormState>(
    field: K,
    value: PatientProfileFormState[K],
  ) => void;
  resetForm: () => void;
  lookupOfficialIdentity: () => Promise<boolean>;
  saveProfile: () => Promise<boolean>;
  changeCareCountry: (
    nextCountry: CareCountryCode,
    options?: { cancelPendingPaymentDispatch?: boolean },
  ) => Promise<boolean>;
  cancelPendingDispatchAndSwitch: () => Promise<boolean>;
  isSaving: boolean;
  isLookingUpIdentity: boolean;
  isChangingCareCountry: boolean;
  secondaryError: string | null;
  identityLookupError: string | null;
  identityLookupSuccess: string | null;
  careCountryError: string | null;
  careCountryBlockReason: CareCountrySwitchBlockReason | null;
  careCountryCancelActionLabel: string | null;
  careCountrySuccess: string | null;
  saveError: string | null;
  saveSuccess: boolean;
  displayName: string;
  profileCompletion: number;
  age: number | null;
  bmi: number | null;
  genderLabel: string;
  lastUpdatedAt: string | null;
  missingFields: MissingProfileField[];
  anamnesisCompletion: number;
  pendingAnamnesisSections: string[];
  medicalSummary: ReturnType<typeof useMedicalHistory>['summary'];
  medicalHistoryLoading: boolean;
  appointmentsLoading: boolean;
  upcomingAppointment: {
    id: string;
    doctorName: string;
    specialty: string | null;
    scheduledAt: string;
    status: string;
    doctorTimeZone: string | null;
  } | null;
  appointmentsCount: number;
  completedConsultations: number;
  reportsLoading: boolean;
  reportsCount: number;
  certificatesCount: number;
  prescriptionsCount: number;
  ordersCount: number;
  aiGeneratedReportsCount: number;
  latestReport: {
    id: string;
    title: string;
    doctorName: string | null;
    dateRecorded: string | null;
    type: string;
  } | null;
  screeningsStats: ReturnType<typeof usePatientScreenings>['stats'];
  screeningsHighlights: string[];
}

export function usePatientProfilePage(
  session: Pick<
    UsePatientSessionResult,
    'user' | 'profile' | 'patient' | 'error' | 'refresh'
  >,
  localeProp?: Locale,
): UsePatientProfilePageReturn {
  const { user, profile, patient, error, refresh } = session;
  const effectiveLocale = resolveClientLocale(localeProp);
  const isPortuguese = effectiveLocale === 'pt';
  const {
    isSaving,
    error: mutationError,
    success,
    updateProfile,
    resetStatus,
  } = usePatientProfile(user?.id ?? null, effectiveLocale);
  const medicalHistory = useMedicalHistory(patient?.id, effectiveLocale);
  const anamnesis = useAnamnesis(effectiveLocale);
  const appointments = useAppointments(effectiveLocale);
  const reports = usePatientReports(effectiveLocale);
  const patientAge = computeAgeFromIso(patient?.birthDate ?? null);
  const normalizedGender = normalizeGender(patient?.gender ?? null);
  const screenings = usePatientScreenings(patientAge ?? 52, normalizedGender ?? 'male');
  const accountFullName =
    user?.user_metadata && typeof user.user_metadata === 'object'
      ? typeof user.user_metadata['full_name'] === 'string'
        ? user.user_metadata['full_name']
        : null
      : null;
  const anamnesisBirthDate = useMemo(
    () => extractAnamnesisBirthDate(anamnesis.sections),
    [anamnesis.sections],
  );

  const [form, setForm] = useState<PatientProfileFormState>(EMPTY_FORM);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [identityLookupError, setIdentityLookupError] = useState<string | null>(null);
  const [identityLookupSuccess, setIdentityLookupSuccess] = useState<string | null>(null);
  const [isLookingUpIdentity, setIsLookingUpIdentity] = useState(false);
  const [careCountryError, setCareCountryError] = useState<string | null>(null);
  const [careCountryBlockReason, setCareCountryBlockReason] =
    useState<CareCountrySwitchBlockReason | null>(null);
  const [careCountryCancelActionLabel, setCareCountryCancelActionLabel] =
    useState<string | null>(null);
  const [pendingTargetCountry, setPendingTargetCountry] =
    useState<CareCountryCode | null>(null);
  const [careCountrySuccess, setCareCountrySuccess] = useState<string | null>(null);
  const [isChangingCareCountry, setIsChangingCareCountry] = useState(false);

  useEffect(() => {
    setForm(
      buildFormState({
        email: user?.email ?? profile?.email ?? null,
        accountFullName,
        anamnesisBirthDate,
        profile,
        patient,
      }),
    );
    setSaveError(null);
    setIdentityLookupError(null);
    setIdentityLookupSuccess(null);
  }, [accountFullName, anamnesisBirthDate, patient, profile, user?.email]);

  const setField = useCallback<UsePatientProfilePageReturn['setField']>((field, value) => {
    resetStatus();
    setIdentityLookupError(null);
    setIdentityLookupSuccess(null);
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }, [resetStatus]);

  const resetForm = useCallback(() => {
    setForm(
      buildFormState({
        email: user?.email ?? profile?.email ?? null,
        accountFullName,
        anamnesisBirthDate,
        profile,
        patient,
      }),
    );
    setSaveError(null);
    setIdentityLookupError(null);
    setIdentityLookupSuccess(null);
    resetStatus();
  }, [accountFullName, anamnesisBirthDate, patient, profile, resetStatus, user?.email]);

    const lookupOfficialIdentity = useCallback(async (): Promise<boolean> => {
      // Hide/deny RENAPER outside explicit Argentine care context.
      if (patient?.careCountry !== 'AR') {
        setIdentityLookupError(
          isPortuguese
            ? 'RENAPER está disponível apenas para pacientes do circuito argentino.'
            : 'RENAPER está disponible únicamente para pacientes del circuito argentino.',
        );
        return false;
      }
      const dni = form.dni.replace(/\D/g, '');
    if (!dni) {
      setIdentityLookupError(
        isPortuguese
          ? 'Informe seu DNI para concluir a verificação.'
          : 'Ingresá tu DNI para completar la verificación.',
      );
      return false;
    }

    const sexId = form.gender === 'female' ? 1 : form.gender === 'male' ? 2 : form.gender === 'other' ? 3 : null;
    if (!sexId) {
      setIdentityLookupError(
        isPortuguese
          ? 'Selecione seu sexo para concluir a verificação.'
          : 'Seleccioná tu sexo para completar la verificación.',
      );
      return false;
    }

    try {
      setIsLookingUpIdentity(true);
      setIdentityLookupError(null);
      setIdentityLookupSuccess(null);

      const data = await fetchApi<{
        hasPaid: boolean;
        form: Partial<PatientProfileFormState>;
        coverage: {
          rnos: string | null;
          name: string | null;
          source: string | null;
          checkedAt: string | null;
        } | null;
      }>('/api/patients/identity/renaper', {
        method: 'POST',
        body: { dni, sexId },
      });

      if (data.hasPaid) {
        setForm((current) => ({
          ...current,
          dni: data.form.dni || current.dni,
          firstName: data.form.firstName || current.firstName,
          lastName: data.form.lastName || current.lastName,
          birthDate: data.form.birthDate || current.birthDate,
          gender: data.form.gender || current.gender,
          cuil: data.form.cuil || current.cuil,
          address: data.form.address || current.address,
          }));
          setIdentityLookupSuccess(
            data.coverage?.name
              ? (isPortuguese
                  ? `Consulta oficial concluída. Cobertura informada: ${data.coverage.name}.`
                  : `Consulta oficial completada. Cobertura informada: ${data.coverage.name}.`)
              : (isPortuguese
                  ? 'Consulta oficial concluída; não comprova titularidade do DNI.'
                  : 'Consulta oficial completada; no prueba titularidad del DNI.'),
          );
        } else {
        setForm((current) => ({
          ...current,
          dni: data.form.dni || current.dni,
          gender: data.form.gender || current.gender,
          }));
          setIdentityLookupSuccess(
            isPortuguese
              ? 'Consulta oficial registrada; não comprova que quem usa a conta é titular do DNI.'
              : 'Consulta oficial registrada; no acredita que quien usa la cuenta sea titular del DNI.',
          );
        }

      await refresh();
      return true;
      } catch (error) {
        setIdentityLookupError(patientErrorMessage(error, effectiveLocale, isPortuguese
          ? 'Não foi possível concluir a verificação neste momento.'
          : 'No pudimos completar la verificación en este momento.',
        ));
        return false;
      } finally {
        setIsLookingUpIdentity(false);
      }
    }, [form.dni, form.gender, effectiveLocale, isPortuguese, patient?.careCountry, refresh]);

  const saveProfile = useCallback(async (): Promise<boolean> => {
    if (!user) {
      setSaveError(
        isPortuguese
          ? 'Faça login para editar seu perfil.'
          : 'Necesitás iniciar sesión para editar tu perfil.',
      );
      return false;
    }

    if (form.phone.trim() && form.phone.trim().length < 6) {
      setSaveError(
        isPortuguese
          ? 'O telefone deve ter pelo menos 6 caracteres.'
          : 'El teléfono debe tener al menos 6 caracteres.',
      );
      return false;
    }

    const dniDigits = form.dni.replace(/\D/g, '');
    if (form.dni.trim() && (dniDigits.length < 6 || dniDigits.length > 12)) {
      setSaveError(
        isPortuguese
          ? 'O DNI deve ter entre 6 e 12 números.'
          : 'El DNI debe tener entre 6 y 12 números.',
      );
      return false;
    }

    if (form.emergencyContactEmail.trim()) {
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailPattern.test(form.emergencyContactEmail.trim())) {
        setSaveError(
          isPortuguese
            ? 'O e-mail do contato de emergência não é válido.'
            : 'El email del contacto de emergencia no es válido.',
        );
        return false;
      }
    }

    const heightCm = toNullableNumber(form.heightCm);
    const weightKg = toNullableNumber(form.weightKg);

    if (form.heightCm.trim() && heightCm === null) {
      setSaveError(
        isPortuguese
          ? 'A altura deve ser um número válido.'
          : 'La altura debe ser un número válido.',
      );
      return false;
    }

    if (form.weightKg.trim() && weightKg === null) {
      setSaveError(
        isPortuguese
          ? 'O peso deve ser um número válido.'
          : 'El peso debe ser un número válido.',
      );
      return false;
    }

    if (heightCm !== null && (!Number.isInteger(heightCm) || heightCm <= 0)) {
      setSaveError(
        isPortuguese
          ? 'A altura deve ser um número inteiro positivo em centímetros.'
          : 'La altura debe ser un entero positivo en centímetros.',
      );
      return false;
    }

    if (weightKg !== null && weightKg <= 0) {
      setSaveError(
        isPortuguese
          ? 'O peso deve ser um número positivo.'
          : 'El peso debe ser un número positivo.',
      );
      return false;
    }

    if (form.timezone.trim() && !isValidIanaTimeZone(form.timezone.trim())) {
      setSaveError(
        isPortuguese
          ? 'Selecione um fuso horário IANA válido.'
          : 'Seleccioná un huso horario IANA válido.',
      );
      return false;
    }

    setSaveError(null);

    const result = await updateProfile(buildPayload(form));
    if (!result) {
      return false;
    }

    await refresh();
    return true;
  }, [form, isPortuguese, refresh, updateProfile, user]);

  const changeCareCountry = useCallback(
    async (
      nextCountry: CareCountryCode,
      options?: { cancelPendingPaymentDispatch?: boolean },
    ): Promise<boolean> => {
      const marketLocale = resolveCareCountryMarketLocale(
        patient?.careCountry ?? null,
        isPortuguese ? 'pt' : 'es',
      );
      const isMarketPt = marketLocale === 'pt';

      if (!user) {
        setCareCountryBlockReason(null);
        setCareCountryCancelActionLabel(null);
        setPendingTargetCountry(null);
        setCareCountryError(
          isMarketPt
            ? 'Faça login para alterar seu país de atendimento.'
            : 'Iniciá sesión para cambiar tu país de atención.',
        );
        return false;
      }

      const previousCountry = patient?.careCountry ?? null;
      if (previousCountry === nextCountry) {
        return true;
      }

      try {
        setIsChangingCareCountry(true);
        setCareCountryError(null);
        setCareCountryBlockReason(null);
        setCareCountryCancelActionLabel(null);
        setCareCountrySuccess(null);

        const result = await fetchApi<{
          care_country: CareCountryCode;
          currency: 'ARS' | 'BRL';
          timezone?: string;
        }>('/api/patients/care-country', {
          method: 'POST',
          body: {
            care_country: nextCountry,
            ...(options?.cancelPendingPaymentDispatch
              ? { cancel_pending_payment_dispatch: true }
              : {}),
          },
        });

        await refresh();
        setPendingTargetCountry(null);

        setCareCountrySuccess(
          getCareCountrySwitchSuccessMessage(
            previousCountry,
            result.care_country,
            resolveCareCountryMarketLocale(
              result.care_country,
              isPortuguese ? 'pt' : 'es',
            ),
          ),
        );
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          const detailReason = err.details?.['reason'];
          const reason = isCareCountrySwitchBlockReason(detailReason)
            ? detailReason
            : parseCareCountrySwitchError(err.message);
          const copy = getCareCountrySwitchErrorCopy(reason, marketLocale);
          setCareCountryBlockReason(reason);
          setCareCountryCancelActionLabel(copy.cancelActionLabel);
          setPendingTargetCountry(copy.canCancelPendingDispatch ? nextCountry : null);
          setCareCountryError(`${copy.title}. ${copy.message}`);
        } else if (err instanceof ApiError && err.status === 429) {
          setCareCountryBlockReason(null);
          setCareCountryCancelActionLabel(null);
          setPendingTargetCountry(null);
          setCareCountryError(
            isMarketPt
              ? 'Você fez muitas tentativas seguidas. Aguarde cerca de um minuto antes de alterar o país de atendimento novamente.'
              : 'Hiciste demasiados intentos seguidos. Esperá alrededor de un minuto antes de volver a cambiar el país de atención.',
          );
        } else {
          const copy = getCareCountrySwitchErrorCopy('unknown', marketLocale);
          setCareCountryBlockReason('unknown');
          setCareCountryCancelActionLabel(null);
          setPendingTargetCountry(null);
          setCareCountryError(`${copy.title}. ${copy.message}`);
        }
        return false;
      } finally {
        setIsChangingCareCountry(false);
      }
    },
    [isPortuguese, patient?.careCountry, refresh, user],
  );

  const cancelPendingDispatchAndSwitch = useCallback(async (): Promise<boolean> => {
    if (!pendingTargetCountry) {
      return false;
    }
    return changeCareCountry(pendingTargetCountry, {
      cancelPendingPaymentDispatch: true,
    });
  }, [changeCareCountry, pendingTargetCountry]);

  const displayName = useMemo(() => {
    const fullName = [form.firstName, form.lastName]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(' ');

    if (fullName) return fullName;
    if (user?.user_metadata && typeof user.user_metadata === 'object') {
      const fullNameFromMetadata =
        typeof user.user_metadata['full_name'] === 'string'
          ? user.user_metadata['full_name']
          : null;
      if (fullNameFromMetadata) {
        return fullNameFromMetadata;
      }
    }

    return user?.email?.split('@')[0] ?? 'Paciente';
  }, [form.firstName, form.lastName, user?.email, user?.user_metadata]);

  const profileCompletion = useMemo(() => buildProfileCompletion(form), [form]);
  const missingFields = useMemo(
    () => buildMissingFields(form, effectiveLocale),
    [form, effectiveLocale],
  );
  const shortSections = getClientI18n(effectiveLocale).dict.patientPortal.anamnesis.shortSections as Record<string, string>;
  const bmi = useMemo(() => computeBmi(form.heightCm, form.weightKg), [form.heightCm, form.weightKg]);
  const genderLabel = useMemo(
    () => getGenderLabel(form.gender, effectiveLocale),
    [form.gender, effectiveLocale],
  );
  const anamnesisCompletion = anamnesis.progress?.completionPercentage ?? 0;
  const pendingAnamnesisSections = anamnesis.progress?.pendingSections ?? [];
  const appointmentCounters = useMemo(
    () => computeAppointmentCounters(appointments.appointments),
    [appointments.appointments],
  );
  const upcomingAppointment = useMemo(() => {
    const next = selectNextUpcomingAppointment(appointments.appointments);
    if (!next) {
      return null;
    }

    const fallbackDoctorName = isPortuguese ? 'Seu médico' : 'Tu médico';
    const doctorFullName = [next.doctor?.first_name, next.doctor?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();

    return {
      id: next.id,
      doctorName: next.doctor
        ? `Dr. ${doctorFullName || fallbackDoctorName}`
        : next.status === 'in_progress'
          ? (isPortuguese ? 'Consulta em andamento' : 'Consulta en curso')
          : (isPortuguese ? 'Consulta agendada' : 'Consulta programada'),
      specialty: next.doctor?.specialty ?? null,
      scheduledAt: next.start_time,
      status: next.status,
      doctorTimeZone: next.doctor?.timezone ?? null,
    };
  }, [appointments.appointments, isPortuguese]);
  const appointmentsCount = appointmentCounters.active;
  const completedConsultations = appointmentCounters.completed;
  const latestReport = useMemo(() => {
    if (reports.reports.length === 0) {
      return null;
    }

    return [...reports.reports].sort((left, right) => {
      const leftDate = left.dateRecorded ? new Date(left.dateRecorded).getTime() : 0;
      const rightDate = right.dateRecorded ? new Date(right.dateRecorded).getTime() : 0;
      return rightDate - leftDate;
    })[0] ?? null;
  }, [reports.reports]);
  const aiGeneratedReportsCount = useMemo(
    () => reports.reports.filter((report) => report.aiGenerated).length,
    [reports.reports],
  );
  const screeningsStats = useMemo(
    () => ({
      ...screenings.stats,
      completionRate: Number.isFinite(screenings.stats.completionRate)
        ? screenings.stats.completionRate
        : 0,
    }),
    [screenings.stats],
  );
  const screeningsHighlights = useMemo(() => {
    const highlights: string[] = [];

    if (screeningsStats.overdue > 0) {
      highlights.push(
        formatPlural(
          effectiveLocale,
          screeningsStats.overdue,
          isPortuguese
            ? { one: '{n} rastreamento atrasado', other: '{n} rastreamentos atrasados' }
            : { one: '{n} screening atrasado', other: '{n} screenings atrasados' },
        ),
      );
    }

    if (screeningsStats.dueSoon > 0) {
      highlights.push(
        formatPlural(
          effectiveLocale,
          screeningsStats.dueSoon,
          isPortuguese
            ? { one: '{n} controle a agendar', other: '{n} controles a agendar' }
            : { one: '{n} control por coordinar', other: '{n} controles por coordinar' },
        ),
      );
    }

    if (screeningsStats.upToDate > 0) {
      highlights.push(
        formatPlural(
          effectiveLocale,
          screeningsStats.upToDate,
          isPortuguese
            ? { one: '{n} controle em dia', other: '{n} controles em dia' }
            : { one: '{n} control al día', other: '{n} controles al día' },
        ),
      );
    }

    return highlights.length > 0
      ? highlights
      : [
          isPortuguese
            ? 'Sem recomendações preventivas ativas ainda'
            : 'Sin recomendaciones preventivas activas todavía',
        ];
  }, [
    effectiveLocale,
    isPortuguese,
    screeningsStats.dueSoon,
    screeningsStats.overdue,
    screeningsStats.upToDate,
  ]);

  const secondaryError =
    error ||
    (anamnesis.error && anamnesis.error !== 'unauthorized' ? anamnesis.error : null) ||
    medicalHistory.error ||
    appointments.error ||
    reports.error;

  return {
    form,
    setField,
    resetForm,
    lookupOfficialIdentity,
    saveProfile,
    changeCareCountry,
    cancelPendingDispatchAndSwitch,
    isSaving,
    isLookingUpIdentity,
    isChangingCareCountry,
    secondaryError,
    identityLookupError,
    identityLookupSuccess,
    careCountryError,
    careCountryBlockReason,
    careCountryCancelActionLabel,
    careCountrySuccess,
    saveError: saveError ?? mutationError,
    saveSuccess: success,
    displayName,
    profileCompletion,
    age: computeAgeFromIso(form.birthDate),
    bmi,
    genderLabel,
    lastUpdatedAt: patient?.updatedAt ?? profile?.updatedAt ?? null,
    missingFields,
    anamnesisCompletion,
    pendingAnamnesisSections: pendingAnamnesisSections.map(
      (sectionId) => shortSections[sectionId] ?? formatSectionName(sectionId),
    ),
    medicalSummary: medicalHistory.summary,
    medicalHistoryLoading: medicalHistory.loading,
    appointmentsLoading: appointments.loading,
    upcomingAppointment,
    appointmentsCount,
    completedConsultations,
    reportsLoading: reports.loading,
    reportsCount: reports.reports.length,
    certificatesCount: medicalHistory.certificates.length,
    prescriptionsCount: medicalHistory.prescriptions.length,
    ordersCount: medicalHistory.orders.length,
    aiGeneratedReportsCount,
    latestReport,
    screeningsStats,
    screeningsHighlights,
  };
}
