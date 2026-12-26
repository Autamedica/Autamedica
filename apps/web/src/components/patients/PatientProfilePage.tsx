'use client';

import { patientSpecialty } from '@/i18n/patient-catalog';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { usePatientProfilePage } from '@/hooks/patients/usePatientProfilePage';
import { usePatientSession } from '@/hooks/patients/usePatientSession';
import type { UsePatientSessionResult } from '@/hooks/patients/usePatientSession';
import {
  Activity,
  AlertCircle,
  BadgeCheck,
  Camera,
  Clock,
  Droplets,
  Globe,
  Hash,
  HeartPulse,
  Loader2,
  Mail,
  Phone,
  RefreshCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  UserCircle2,
} from 'lucide-react';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { savePatientLocale } from '@/lib/auth/service';
import { Field, SelectField } from '@/components/shared/FormFields';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import { formatLocalDate, formatPlural } from '@/i18n/formatters';
import {
  formatAppointmentSchedule,
  getClientBrowserTimeZone,
  getTimeZoneDisplayTag,
  PATIENT_TIMEZONE_OPTIONS,
  resolvePatientLocalization,
  type CareCountryCode,
} from '@/i18n/patient-localization';
import { PatientPrivacy } from './PatientPrivacy';
import { PatientPaymentsHistorySection } from './PatientPaymentsHistorySection';
import { maskOfficialAddress } from '@/lib/patients/services/renaper-display-privacy';
import { getCountryLabel, getCountrySelectOptions } from '@/lib/identity/country-identity';
import {
  getCareCountryCurrencyNotice,
  resolveCareCountryMarketLocale,
} from '@/lib/patients/care-country-switch';
import { MetricCard } from '@/components/shared/MetricCard';
import { CrossModuleCard } from '@/components/shared/CrossModuleCard';
import {
  BadgeAM,
  ButtonAM,
  CardAM,
  MotionProvider,
  StateFeedback,
} from '@/components/ui';
import {
  getBloodTypeOptions,
  getCompletionTone,
  getGenderOptions,
} from './profile-constants';

function AuthenticatedPatientProfilePage({
  session,
  locale: localeProp,
}: {
  session: Pick<
    UsePatientSessionResult,
    'user' | 'profile' | 'patient' | 'error' | 'refresh'
  >;
  locale?: Locale;
}) {
  const effectiveLocale = resolveClientLocale(localeProp);
  const isPortuguese = effectiveLocale === 'pt';
  const {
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
    saveError,
    saveSuccess,
    displayName,
    profileCompletion,
    age,
    bmi,
    genderLabel,
    lastUpdatedAt,
    missingFields,
    anamnesisCompletion,
    pendingAnamnesisSections,
    medicalSummary,
    medicalHistoryLoading,
    appointmentsLoading,
    upcomingAppointment,
    appointmentsCount,
    completedConsultations,
    reportsLoading,
    reportsCount,
    certificatesCount,
    aiGeneratedReportsCount,
    latestReport,
    screeningsStats,
    screeningsHighlights,
  } = usePatientProfilePage(session, effectiveLocale);
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null);
  useEffect(() => {
    setBrowserTimeZone(getClientBrowserTimeZone());
  }, []);
  const localization = resolvePatientLocalization({
    locale: effectiveLocale,
    careCountry: session.patient?.careCountry ?? null,
    patientTimeZone: form.timezone || session.patient?.timezone || null,
    browserTimeZone,
  });
  const activeTimeZone = localization.timeZone;
  const timeZoneTag = getTimeZoneDisplayTag(new Date(), activeTimeZone);
  const hasCustomTimeZoneOption =
    activeTimeZone.length > 0 &&
    !PATIENT_TIMEZONE_OPTIONS.some((option) => option.value === activeTimeZone);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedAvatarUrl, setUploadedAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarUrl = uploadedAvatarUrl ?? session.profile?.avatarUrl ?? null;
  const avatarInitials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'P';

  const handleAvatarUpload = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarError(null);

    if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) {
      setAvatarError(
        isPortuguese
          ? 'Formato não suportado. Use PNG, WebP ou JPEG.'
          : 'Formato no compatible. Usá PNG, WebP o JPEG.',
      );
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError(
        isPortuguese
          ? 'A foto não pode ultrapassar 2 MB.'
          : 'La foto no puede superar los 2 MB.',
      );
      return;
    }

    setUploadingAvatar(true);
    try {
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') resolve(reader.result);
          else reject(new Error('invalid_image_read'));
        };
        reader.onerror = () => reject(new Error('invalid_image_read'));
        reader.readAsDataURL(file);
      });
      const result = await fetchApi<{ avatarUrl: string }>('/api/patients/profile/photo', {
        body: { image },
      });
      setUploadedAvatarUrl(result.avatarUrl);
      await session.refresh().catch(() => null);
    } catch {
      setAvatarError(
        isPortuguese
          ? 'Não foi possível atualizar sua foto de perfil.'
          : 'No pudimos actualizar tu foto de perfil.',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };
  const formatPatientDate = (value: string | Date | null | undefined) => {
    if (!value) return isPortuguese ? 'Sem data' : 'Sin fecha';
    const parsed = new Date(value);
    return Number.isFinite(parsed.getTime())
      ? formatLocalDate(
          effectiveLocale,
          parsed,
          { day: '2-digit', month: 'short', year: 'numeric' },
          activeTimeZone,
        )
      : (isPortuguese ? 'Sem data' : 'Sin fecha');
  };
  const upcomingSchedule = upcomingAppointment
    ? formatAppointmentSchedule(upcomingAppointment.scheduledAt, {
        locale: effectiveLocale,
        timeZone: activeTimeZone,
        doctorTimeZone: upcomingAppointment.doctorTimeZone,
      })
    : null;
  const activeAppointmentsSummary = formatPlural(
    effectiveLocale,
    appointmentsCount,
    isPortuguese
      ? { zero: 'Nenhuma consulta ativa', one: '{n} consulta ativa', other: '{n} consultas ativas' }
      : { zero: 'Sin turnos activos', one: '{n} turno activo', other: '{n} turnos activos' },
  );
  const completedAppointmentsSummary = formatPlural(
    effectiveLocale,
    completedConsultations,
    isPortuguese
      ? { zero: 'nenhuma concluída', one: '{n} concluída', other: '{n} concluídas' }
      : { zero: 'ninguna realizada', one: '{n} realizada', other: '{n} realizadas' },
  );
  const reportsTotalSummary = formatPlural(
    effectiveLocale,
    reportsCount,
    isPortuguese
      ? { one: '{n} relatório', other: '{n} relatórios' }
      : { one: '{n} informe', other: '{n} informes' },
  );
  const aiReportsSummary = formatPlural(
    effectiveLocale,
    aiGeneratedReportsCount,
    isPortuguese
      ? { one: '{n} gerado com IA', other: '{n} gerados com IA' }
      : { one: '{n} generado con IA', other: '{n} generados con IA' },
  );
  const hasOfficialIdentity = form.identityStatus === 'verified_renaper'
    && form.officialFullName.trim().length > 0
    && form.officialCuil.replace(/\D/g, '').length === 11;
  const officialIdentityRows = [
    { label: isPortuguese ? 'Nome legal RENAPER' : 'Nombre legal RENAPER', value: hasOfficialIdentity ? form.officialFullName : '' },
    { label: isPortuguese ? 'DNI declarado' : 'DNI declarado', value: form.dni ? `***${form.dni.replace(/\D/g, '').slice(-3)}` : '' },
    { label: isPortuguese ? 'CUIL oficial' : 'CUIL oficial', value: hasOfficialIdentity ? form.officialCuil : '' },
    { label: isPortuguese ? 'Data de nascimento' : 'Fecha de nacimiento', value: hasOfficialIdentity ? form.officialBirthDate : '' },
    { label: isPortuguese ? 'Sexo registral' : 'Sexo registral', value: hasOfficialIdentity ? form.officialGender : '' },
    {
      label: isPortuguese ? 'Cobertura PUCO' : 'Cobertura PUCO',
      value: hasOfficialIdentity
        ? form.pucoCoverageName || (isPortuguese ? 'Sem cobertura informada' : 'Sin cobertura informada')
        : '',
    },
    { label: isPortuguese ? 'Endereço declarado (oculto)' : 'Domicilio declarado (oculto)', value: maskOfficialAddress(form.address) },
  ];

  return (
    <MotionProvider>
      <main className="min-h-screen bg-[var(--au-surface)] text-[var(--au-text-primary)]">
        {/* Hero */}
        <section className="border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-6 pb-12 pt-10 lg:px-12">
          <div className="mx-auto max-w-7xl">
            <BadgeAM variant="primary" className="mb-5">
              <Sparkles className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" />
              {isPortuguese ? 'Perfil unificado' : 'Perfil unificado'}
            </BadgeAM>
            <div className="flex flex-wrap items-center gap-5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  aria-label={isPortuguese ? 'Alterar foto de perfil' : 'Cambiar foto de perfil'}
                  className="group relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] text-2xl font-bold text-[var(--au-text-primary)] shadow-sm transition hover:border-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:cursor-not-allowed"
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={displayName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{avatarInitials}</span>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                    {uploadingAvatar ? (
                      <Loader2 className="h-5 w-5 animate-spin text-white" />
                    ) : (
                      <Camera className="h-5 w-5 text-white" />
                    )}
                  </span>
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </div>
              <div>
                <h1 className="mb-2 text-4xl font-semibold leading-tight tracking-tight text-[var(--au-text-primary)] lg:text-5xl">
                  {displayName}
                </h1>
                <p className="text-base text-[var(--au-text-muted)]">
                  {isPortuguese ? 'Última atualização: ' : 'Última actualización: '}
                  {formatPatientDate(lastUpdatedAt as string | Date | null)}
                </p>
                {avatarError ? (
                  <p className="mt-2 text-sm font-medium text-[var(--au-danger-text)]">{avatarError}</p>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-6xl space-y-6 px-6 pb-10 pt-6 lg:px-12">
          <CardAM variant="elevated" padding="none" className="overflow-hidden">
            <div className="grid gap-6 px-6 py-7 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)] lg:px-8">
              <div>
                <h2 className="mb-3 text-2xl font-bold text-[var(--au-text-primary)]">
                  {isPortuguese ? 'Informações pessoais' : 'Información personal'}
                </h2>

                <div className="mt-4 flex flex-wrap gap-3">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-medium text-[var(--au-text-secondary)]">
                    <Mail className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" />
                    {form.email || (isPortuguese ? 'Sem e-mail' : 'Sin email')}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-medium text-[var(--au-text-secondary)]">
                    <Activity className="h-4 w-4 text-[var(--au-icon-success,#00a846)]" />
                    {age !== null ? `${age} ${isPortuguese ? 'anos' : 'años'}` : (isPortuguese ? 'Idade pendente' : 'Edad pendiente')}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-medium text-[var(--au-text-secondary)]">
                    <UserCircle2 className="h-4 w-4 text-[var(--au-icon-orders,#6d28d9)]" />
                    {genderLabel}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-medium text-[var(--au-text-secondary)]">
                    <Droplets className="h-4 w-4 text-[var(--au-icon-cardio,#e60039)]" />
                    {form.bloodType || (isPortuguese ? 'Grupo sanguíneo pendente' : 'Grupo sanguíneo pendiente')}
                  </span>
                  <span className="inline-flex items-center gap-2 rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-2 text-sm font-medium text-[var(--au-text-secondary)]">
                    <HeartPulse className="h-4 w-4 text-[var(--au-icon-cardio,#e60039)]" />
                    {bmi !== null ? `IMC ${bmi}` : (isPortuguese ? 'IMC pendente' : 'IMC pendiente')}
                  </span>
                </div>

                <div className="mt-6 grid gap-3 md:grid-cols-2">
                  <div className="rounded-[1.5rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--au-text-muted)]">
                      {isPortuguese ? 'Agenda' : 'Agenda'}
                    </p>
                    <p className="mt-3 text-lg font-semibold text-[var(--au-text-primary)]">
                      {appointmentsLoading
                        ? (isPortuguese ? 'Sincronizando agenda...' : 'Sincronizando agenda...')
                        : upcomingAppointment && upcomingSchedule
                          ? `${upcomingAppointment.doctorName} · ${upcomingSchedule.relativeDay.label ? `${upcomingSchedule.relativeDay.label}, ` : ''}${upcomingSchedule.dateLabel} ${upcomingSchedule.timeLabel}`
                          : (isPortuguese ? 'Sem próximas consultas' : 'Sin citas próximas')}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-[var(--au-text-secondary)]">
                      {appointmentsLoading
                        ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                        : upcomingAppointment?.specialty
                          ? `${patientSpecialty(upcomingAppointment.specialty, effectiveLocale)}. ${activeAppointmentsSummary} · ${completedAppointmentsSummary}.`
                          : `${activeAppointmentsSummary} · ${completedAppointmentsSummary}.`}
                    </p>
                  </div>

                  <div className="rounded-[1.5rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--au-text-muted)]">
                      {isPortuguese ? 'Relatórios' : 'Informes'}
                    </p>
                    <p className="mt-3 text-lg font-semibold text-[var(--au-text-primary)]">
                      {reportsLoading
                        ? (isPortuguese ? 'Carregando relatórios...' : 'Sincronizando informes...')
                        : latestReport
                          ? latestReport.title
                          : (isPortuguese ? 'Ainda não há relatórios clínicos' : 'Sin informes clínicos todavía')}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-[var(--au-text-secondary)]">
                      {reportsLoading
                        ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                        : reportsCount > 0
                          ? (isPortuguese
                            ? `${reportsTotalSummary}, ${aiReportsSummary}. Último: ${formatPatientDate(latestReport?.dateRecorded ?? null)}.`
                            : `${reportsTotalSummary}, ${aiReportsSummary}. Último: ${formatPatientDate(latestReport?.dateRecorded ?? null)}.`)
                          : (isPortuguese ? 'Nenhum relatório carregado.' : 'Sin informes cargados.')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[1.75rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--au-text-muted)]">
                      {isPortuguese ? 'Integridade do perfil' : 'Integridad del perfil'}
                    </p>
                    <p className={`mt-2 text-4xl font-semibold ${getCompletionTone(profileCompletion)}`}>
                      {profileCompletion}%
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-4 py-3 text-right">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                      {isPortuguese ? 'Pendentes' : 'Pendientes'}
                    </p>
                    <p className="mt-1 text-lg font-semibold text-[var(--au-text-primary)]">{missingFields.length}</p>
                  </div>
                </div>

                <div className="mt-6 h-3 overflow-hidden rounded-full bg-[var(--au-sky-tint,#e0f2fe)]">
                  <div
                    className="h-full rounded-full bg-[var(--au-brand-primary,#0ea5e9)] transition-[width] duration-500"
                    style={{ width: `${profileCompletion}%` }}
                  />
                </div>

                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between text-sm text-[var(--au-text-secondary)]">
                    <span>{isPortuguese ? 'Anamnese' : 'Anamnesis'}</span>
                    <span className="font-semibold text-[var(--au-text-primary)]">{anamnesisCompletion}%</span>
                  </div>
                  <div className="flex items-center justify-between text-sm text-[var(--au-text-secondary)]">
                    <span>{isPortuguese ? 'Condições ativas' : 'Condiciones activas'}</span>
                    <span className="font-semibold text-[var(--au-text-primary)]">
                      {medicalSummary?.active_conditions_count ?? 0}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm text-[var(--au-text-secondary)]">
                    <span>{isPortuguese ? 'Controles preventivos em dia' : 'Controles preventivos al día'}</span>
                    <span className="font-semibold text-[var(--au-text-primary)]">{screeningsStats.upToDate}</span>
                  </div>
                </div>
              </div>
            </div>
          </CardAM>

          {session.error ? (
            <StateFeedback
              kind="error"
              locale={effectiveLocale}
              compact
              description={session.error}
            />
          ) : null}

          {secondaryError && secondaryError !== session.error ? (
            <div className="flex items-start gap-3 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-5 py-4 text-[var(--au-text-primary)]">
              <Stethoscope className="mt-0.5 h-5 w-5 shrink-0 text-[var(--au-icon-rx,#0ea5e9)]" />
              <p className="text-sm leading-6">
                {isPortuguese ? 'Alguns dados clínicos ainda não foram carregados.' : 'Algunos datos clínicos todavía no cargaron.'}
              </p>
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(340px,1fr)]">
            <section id="profile-contact" className="space-y-6">
              <CardAM variant="default" padding="lg" className="rounded-[2rem]">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-heading text-3xl text-[var(--au-text-primary)]">Perfil</h2>
                  </div>
                </div>

                <div className="mt-6 space-y-8">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                      {isPortuguese ? 'Identidade e contato' : 'Identidad y contacto'}
                    </h3>
                    {session.patient?.careCountry === 'AR' ? (
                      <>
                    <div className="mt-4 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <p className="text-sm font-semibold text-[var(--au-text-primary)]">{isPortuguese ? 'Identidade oficial' : 'Identidad oficial'}</p>
                        <ButtonAM
                          variant="primary"
                          size="sm"
                          onClick={lookupOfficialIdentity}
                          disabled={isLookingUpIdentity || !form.dni.trim() || !form.gender}
                          loading={isLookingUpIdentity}
                          loadingLabel="Consultando..."
                          locale={effectiveLocale}
                          icon={<BadgeCheck className="h-4 w-4" />}
                          className="rounded-full"
                        >
                          {isPortuguese ? 'Completar' : 'Completar'}
                        </ButtonAM>
                      </div>
                      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(220px,0.75fr)]">
                        <Field
                          label="DNI"
                          value={form.dni}
                          onChange={(event) => setField('dni', event.target.value)}
                          placeholder={isPortuguese ? "Número do documento" : "Número de documento"}
                          icon={<Hash className="h-4 w-4" />}
                          disabled={!!session.patient?.dni}
                        />
                        <SelectField
                          label={isPortuguese ? "Sexo" : "Sexo"}
                          value={form.gender}
                          onChange={(event) => setField('gender', event.target.value as typeof form.gender)}
                          icon={<UserCircle2 className="h-4 w-4" />}
                          disabled={!!session.patient?.gender}
                        >
                          {getGenderOptions(isPortuguese ? 'pt' : 'es').map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </SelectField>
                      </div>
                      {identityLookupSuccess ? (
                        <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-[var(--au-success-text)]">
                          <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-success,#00a846)]" />
                          {identityLookupSuccess}
                        </p>
                      ) : null}
                      {identityLookupError ? (
                        <p className="mt-3 flex items-start gap-2 text-sm leading-6 text-[var(--au-danger-text)]">
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-danger,#e5002b)]" />
                          {identityLookupError}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-[var(--au-text-primary)]">{isPortuguese ? 'Resultado' : 'Resultado'}</p>
                        </div>
                        <BadgeAM variant={hasOfficialIdentity ? 'success' : 'default'} dot>
                          {hasOfficialIdentity ? (
                            <BadgeCheck className="h-3.5 w-3.5 text-[var(--au-icon-success,#00a846)]" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 text-[var(--au-text-muted)]" />
                          )}
                          {hasOfficialIdentity ? (isPortuguese ? 'Dados oficiais consultados' : 'Datos oficiales consultados') : (isPortuguese ? 'Consulta pendente' : 'Pendiente de consulta')}
                        </BadgeAM>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {officialIdentityRows.map((row) => (
                          <div key={row.label} className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-3">
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--au-text-muted)]">
                              {row.label}
                            </p>
                            <p className="mt-2 min-h-5 text-sm font-semibold text-[var(--au-text-primary)]">
                              {row.value || (isPortuguese ? 'Pendente' : 'Pendiente')}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                      </>
                    ) : null}

                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <Field
                      label={isPortuguese ? "E-mail de acesso" : "Email de acceso"}
                      value={form.email}
                      disabled
                      icon={<Mail className="h-4 w-4" />}
                    />
                    <Field
                      label={isPortuguese ? "Telefone" : "Teléfono"}
                      value={form.phone}
                      onChange={(event) => setField('phone', event.target.value)}
                      placeholder={isPortuguese ? "+55 51 99999-9999" : "+54 11 5555 5555"}
                      icon={<Phone className="h-4 w-4" />}
                    />
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <SelectField
                      label={isPortuguese ? "Nacionalidade" : "Nacionalidad"}
                      value={form.nationalityCountryCode}
                      onChange={(event) => setField('nationalityCountryCode', event.target.value)}
                      icon={<UserCircle2 className="h-4 w-4" />}
                    >
                      {getCountrySelectOptions(isPortuguese ? 'pt' : 'es').map((option) => (
                        <option key={`nat-${option.value || 'empty'}`} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label={isPortuguese ? "País de residência" : "País de residencia"}
                      value={form.residenceCountryCode}
                      onChange={(event) => setField('residenceCountryCode', event.target.value)}
                      icon={<UserCircle2 className="h-4 w-4" />}
                    >
                      {getCountrySelectOptions(isPortuguese ? 'pt' : 'es').map((option) => (
                        <option key={`res-${option.value || 'empty'}`} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {isPortuguese
                      ? `País de atendimento ativo: ${session.patient?.careCountry ? `${getCountryLabel(session.patient.careCountry, 'pt')} (${session.patient.careCountry})` : 'Não definido'}. Regras clínicas e receitas seguem o país de atendimento, independente da nacionalidade.`
                      : `País de atención activo: ${session.patient?.careCountry ? `${getCountryLabel(session.patient.careCountry, 'es')} (${session.patient.careCountry})` : 'Sin definir'}. Las reglas clínicas y recetas siguen el país de atención, independientemente de la nacionalidad.`}
                  </p>
                </div>

                <div
                  id="regional-preferences"
                  className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-[var(--au-text-primary)]">
                        <Globe className="h-4 w-4 text-[var(--au-brand-primary,#0ea5e9)]" />
                        {isPortuguese
                          ? 'Idioma, país, moeda e fuso horário'
                          : 'Idioma, país, moneda y huso horario'}
                      </h3>
                      <p className="mt-1.5 text-sm text-[var(--au-text-secondary)]">
                        {isPortuguese
                          ? 'Suas datas, horários da agenda, notificações e moeda de cobrança seguem estas preferências.'
                          : 'Tus fechas, horarios de agenda, notificaciones y moneda de cobro siguen estas preferencias.'}
                      </p>
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">
                        {isPortuguese ? 'Idioma do portal' : 'Idioma del portal'}
                      </span>
                      <LanguageSwitcher currentLocale={effectiveLocale} onSave={savePatientLocale} />
                    </div>
                  </div>

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--au-text-secondary)]">
                        {isPortuguese
                          ? 'País de atendimento e moeda'
                          : 'País de atención y moneda'}
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label={isPortuguese ? 'País de atendimento' : 'País de atención'}>
                        {(['AR', 'BR'] as CareCountryCode[]).map((countryCode) => {
                          const selected = session.patient?.careCountry === countryCode;
                          const label = countryCode === 'BR' ? 'Brasil · BRL (R$)' : 'Argentina · ARS ($)';
                          return (
                            <button
                              key={countryCode}
                              type="button"
                              disabled={isChangingCareCountry}
                              aria-pressed={selected}
                              onClick={() => {
                                void changeCareCountry(countryCode);
                              }}
                              className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60 ${
                                selected
                                  ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                                  : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-xs text-[var(--au-text-secondary)]">
                        {isPortuguese
                          ? `Moeda de cobrança ativa: ${localization.currency ?? 'Não definida'}. `
                          : `Moneda de cobro activa: ${localization.currency ?? 'Sin definir'}. `}
                        {getCareCountryCurrencyNotice(
                          session.patient?.careCountry ?? null,
                          resolveCareCountryMarketLocale(
                            session.patient?.careCountry ?? null,
                            isPortuguese ? 'pt' : 'es',
                          ),
                        )}
                      </p>
                      {careCountrySuccess ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs font-medium text-[var(--au-text-primary)]">
                          <BadgeCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--au-success-text,#15803d)]" />
                          <span>{careCountrySuccess}</span>
                        </p>
                      ) : null}
                      {careCountryError ? (
                        <div className="mt-2 rounded-xl border border-[var(--au-danger-border,#fecaca)] bg-[var(--au-danger-surface,#fef2f2)] p-3 text-xs text-[var(--au-danger-text,#b91c1c)]">
                          <p className="flex items-start gap-1.5 font-medium">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{careCountryError}</span>
                          </p>
                          {careCountryBlockReason === 'dispatch_pending_payment' &&
                          careCountryCancelActionLabel ? (
                            <div className="mt-2.5 flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={isChangingCareCountry}
                                onClick={() => {
                                  void cancelPendingDispatchAndSwitch();
                                }}
                                className="inline-flex min-h-[36px] items-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-3.5 py-1.5 text-xs font-semibold text-[var(--au-brand-on-primary,#050505)] transition-colors hover:bg-[var(--au-brand-primary-hover,#0284c7)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60"
                              >
                                {careCountryCancelActionLabel}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <SelectField
                        label={isPortuguese ? 'Fuso horário da agenda' : 'Huso horario de la agenda'}
                        value={form.timezone || activeTimeZone}
                        onChange={(event) => setField('timezone', event.target.value)}
                        icon={<Clock className="h-4 w-4" />}
                      >
                        {hasCustomTimeZoneOption ? (
                          <option value={activeTimeZone}>{activeTimeZone}</option>
                        ) : null}
                        {PATIENT_TIMEZONE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {isPortuguese ? option.labelPt : option.labelEs}
                          </option>
                        ))}
                      </SelectField>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--au-text-secondary)]">
                        <span>
                          {isPortuguese ? `Ativo: ${timeZoneTag}` : `Activo: ${timeZoneTag}`}
                        </span>
                        {browserTimeZone && browserTimeZone !== (form.timezone || activeTimeZone) ? (
                          <button
                            type="button"
                            onClick={() => setField('timezone', browserTimeZone)}
                            className="font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2 hover:text-[var(--au-brand-primary-pressed,#0284c7)]"
                          >
                            {isPortuguese
                              ? `Usar fuso do dispositivo (${browserTimeZone})`
                              : `Usar huso del dispositivo (${browserTimeZone})`}
                          </button>
                        ) : null}
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--au-text-muted)]">
                        {isPortuguese
                          ? 'Salve as alterações abaixo para gravar o novo fuso horário na sua conta.'
                          : 'Guardá los cambios abajo para persistir el nuevo huso horario en tu cuenta.'}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                    {isPortuguese ? 'Dados clínicos básicos' : 'Datos clínicos base'}
                  </h3>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <SelectField
                      label={isPortuguese ? "Grupo sanguíneo" : "Grupo sanguíneo"}
                      value={form.bloodType}
                      onChange={(event) => setField('bloodType', event.target.value as typeof form.bloodType)}
                      icon={<Droplets className="h-4 w-4" />}
                    >
                      {getBloodTypeOptions(isPortuguese ? 'pt' : 'es').map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </SelectField>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label={isPortuguese ? "Altura (cm)" : "Altura (cm)"}
                        value={form.heightCm}
                        onChange={(event) => setField('heightCm', event.target.value)}
                        placeholder="170"
                      />
                      <Field
                        label={isPortuguese ? "Peso (kg)" : "Peso (kg)"}
                        value={form.weightKg}
                        onChange={(event) => setField('weightKg', event.target.value)}
                        placeholder="72.5"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                    {isPortuguese ? 'Contato de emergência' : 'Contacto de emergencia'}
                  </h3>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <Field
                      label={isPortuguese ? "Nome" : "Nombre"}
                      value={form.emergencyContactName}
                      onChange={(event) => setField('emergencyContactName', event.target.value)}
                      placeholder={isPortuguese ? "Pessoa de confiança" : "Persona de confianza"}
                    />
                    <Field
                      label={isPortuguese ? "Vínculo" : "Relación"}
                      value={form.emergencyContactRelationship}
                      onChange={(event) => setField('emergencyContactRelationship', event.target.value)}
                      placeholder={isPortuguese ? "Irmã, pai, companheiro(a)..." : "Hermana, padre, pareja..."}
                    />
                    <Field
                      label={isPortuguese ? "Telefone" : "Teléfono"}
                      value={form.emergencyContactPhone}
                      onChange={(event) => setField('emergencyContactPhone', event.target.value)}
                      placeholder={isPortuguese ? "+55 51 99999-9999" : "+54 11 5555 5555"}
                      icon={<ShieldAlert className="h-4 w-4" />}
                    />
                    <Field
                      label={isPortuguese ? "E-mail" : "Email"}
                      value={form.emergencyContactEmail}
                      onChange={(event) => setField('emergencyContactEmail', event.target.value)}
                      placeholder={isPortuguese ? "contato@exemplo.com" : "contacto@ejemplo.com"}
                      icon={<Mail className="h-4 w-4" />}
                    />
                  </div>
                </div>
              </div>

              {saveError ? (
                <div className="mt-6 flex items-start gap-3 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] px-4 py-3 text-sm text-[var(--au-danger-text)]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-danger,#e5002b)]" />
                  <span>{saveError}</span>
                </div>
              ) : null}

              {saveSuccess ? (
                <div className="mt-6 flex items-start gap-3 rounded-2xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)] px-4 py-3 text-sm text-[var(--au-success-text)]">
                  <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-success,#00a846)]" />
                  <span>{isPortuguese ? 'Perfil atualizado. Estes dados já estão disponíveis em todo o portal.' : 'Perfil actualizado. Estos datos ya quedan disponibles para el resto del portal.'}</span>
                </div>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--au-border)] pt-6">
                <div />
                <div className="flex flex-wrap gap-3">
                  <ButtonAM
                    variant="secondary"
                    size="md"
                    onClick={resetForm}
                    icon={<RefreshCcw className="h-4 w-4" />}
                    className="rounded-full"
                  >
                    {isPortuguese ? 'Redefinir' : 'Restablecer'}
                  </ButtonAM>
                  <ButtonAM
                    variant="primary"
                    size="md"
                    onClick={() => {
                      void saveProfile();
                    }}
                    disabled={isSaving}
                    loading={isSaving}
                    loadingLabel={isPortuguese ? 'Salvando...' : 'Guardando...'}
                    locale={effectiveLocale}
                    icon={<Save className="h-4 w-4" />}
                    className="rounded-full"
                  >
                    {isPortuguese ? 'Salvar alterações' : 'Guardar cambios'}
                  </ButtonAM>
                </div>
              </div>
              </CardAM>

            <PatientPaymentsHistorySection locale={effectiveLocale} />

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                icon={<Activity className="h-5 w-5" />}
                accent="text-[var(--au-icon-success,#00a846)]"
                label={isPortuguese ? "Idade clínica" : "Edad clínica"}
                value={age !== null ? `${age} ${isPortuguese ? 'anos' : 'años'}` : (isPortuguese ? 'Pendente' : 'Pendiente')}
              />
              <MetricCard
                icon={<HeartPulse className="h-5 w-5" />}
                accent="text-[var(--au-icon-cardio,#e60039)]"
                label="IMC"
                value={bmi !== null ? String(bmi) : (isPortuguese ? 'Pendente' : 'Pendiente')}
              />
              <MetricCard
                icon={<Droplets className="h-5 w-5" />}
                accent="text-[var(--au-icon-cardio,#e60039)]"
                label={isPortuguese ? "Grupo sanguíneo" : "Grupo sanguíneo"}
                value={form.bloodType || (isPortuguese ? 'Pendente' : 'Pendiente')}
              />
              <MetricCard
                icon={<ShieldAlert className="h-5 w-5" />}
                accent="text-[var(--au-icon-orders,#6d28d9)]"
                label={isPortuguese ? "Contato de emergência" : "Contacto de emergencia"}
                value={form.emergencyContactPhone || (isPortuguese ? 'Pendente' : 'Pendiente')}
              />
            </div>
          </section>

          <aside className="space-y-6">
            <PatientPrivacy locale={effectiveLocale} />
            <CrossModuleCard
              title={isPortuguese ? "Anamnese" : "Anamnesis"}
              description={isPortuguese ? "Histórico inicial." : "Historia inicial."}
              href="/patients/anamnesis"
              actionLabel={isPortuguese ? 'Ir ao módulo' : 'Ir al módulo'}
              stats={[
                { label: isPortuguese ? 'Progresso' : 'Progreso', value: `${anamnesisCompletion}%` },
                {
                  label: isPortuguese ? 'Pendentes' : 'Pendientes',
                  value:
                    pendingAnamnesisSections.length > 0
                      ? pendingAnamnesisSections.slice(0, 2).join(' · ')
                      : (isPortuguese ? 'Sem pendências' : 'Sin pendientes'),
                },
                {
                  label: isPortuguese ? 'Estado' : 'Estado',
                  value: anamnesisCompletion >= 100 ? (isPortuguese ? 'Completa' : 'Completa') : (isPortuguese ? 'Em andamento' : 'En curso'),
                },
              ]}
            />

            <CrossModuleCard
              title={isPortuguese ? "Histórico" : "Historial"}
              description={isPortuguese ? "Resumo." : "Resumen."}
              href="/patients/medical-history"
              actionLabel={isPortuguese ? 'Ir ao módulo' : 'Ir al módulo'}
              stats={[
                {
                  label: isPortuguese ? 'Condições' : 'Condiciones',
                  value: medicalHistoryLoading
                    ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                    : String(medicalSummary?.active_conditions_count ?? 0),
                },
                {
                  label: isPortuguese ? 'Medicamentos' : 'Medicamentos',
                  value: medicalHistoryLoading
                    ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                    : String(medicalSummary?.active_medications_count ?? 0),
                },
                {
                  label: isPortuguese ? 'Alergias' : 'Alergias',
                  value: medicalHistoryLoading
                    ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                    : String(medicalSummary?.known_allergies_count ?? 0),
                },
              ]}
            />

            <CrossModuleCard
              title={isPortuguese ? "Agenda" : "Agenda"}
              description={isPortuguese ? "Consultas." : "Turnos."}
              href="/patients/appointments"
              actionLabel={isPortuguese ? 'Ir ao módulo' : 'Ir al módulo'}
              stats={[
                {
                  label: isPortuguese ? 'Próxima' : 'Próxima',
                  value: appointmentsLoading
                    ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                    : upcomingAppointment && upcomingSchedule
                      ? `${upcomingSchedule.dateLabel} · ${upcomingSchedule.timeLabel} (${upcomingSchedule.timeZoneLabel})`
                      : upcomingAppointment
                        ? formatPatientDate(upcomingAppointment.scheduledAt)
                        : (isPortuguese ? 'Sem agenda' : 'Sin agenda'),
                },
                {
                  label: isPortuguese ? 'Ativas' : 'Activas',
                  value: appointmentsLoading ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...') : String(appointmentsCount),
                },
                {
                  label: isPortuguese ? 'Realizadas' : 'Realizadas',
                  value: appointmentsLoading ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...') : String(completedConsultations),
                },
              ]}
            />

            <CrossModuleCard
              title={isPortuguese ? "Relatórios" : "Informes"}
              description={isPortuguese ? "Documentos." : "Documentos."}
              href="/patients/reports"
              actionLabel={isPortuguese ? 'Ir ao módulo' : 'Ir al módulo'}
              stats={[
                {
                  label: isPortuguese ? 'Relatórios' : 'Informes',
                  value: reportsLoading ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...') : String(reportsCount),
                },
                {
                  label: isPortuguese ? 'Atestados' : 'Certificados',
                  value: medicalHistoryLoading ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...') : String(certificatesCount),
                },
                {
                  label: isPortuguese ? 'Último' : 'Último',
                  value: reportsLoading
                    ? (isPortuguese ? 'Sincronizando...' : 'Sincronizando...')
                    : latestReport
                      ? formatPatientDate(latestReport.dateRecorded)
                      : (isPortuguese ? 'Sem dados' : 'Sin datos'),
                },
              ]}
            />

            <CrossModuleCard
              title={isPortuguese ? "Prevenção" : "Prevención"}
              description={isPortuguese ? "Controles." : "Controles."}
              actionLabel={isPortuguese ? 'Ir ao módulo' : 'Ir al módulo'}
              stats={[
                { label: isPortuguese ? 'Em dia' : 'Al día', value: String(screeningsStats.upToDate) },
                { label: isPortuguese ? 'A agendar' : 'Por coordinar', value: String(screeningsStats.dueSoon) },
                { label: isPortuguese ? 'Atrasados' : 'Atrasados', value: String(screeningsStats.overdue) },
              ]}
            />

            <CardAM variant="default" padding="md" className="rounded-[2rem] p-6">
              <h2 className="font-heading text-2xl text-[var(--au-text-primary)]">{isPortuguese ? 'Falta completar' : 'Falta completar'}</h2>
              {missingFields.length > 0 ? (
                <div className="mt-5 space-y-3">
                  {missingFields.map((field) => (
                    <div
                      key={field.id}
                      className="rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-4 py-3"
                    >
                      <p className="text-sm font-semibold text-[var(--au-text-primary)]">{field.label}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-[var(--au-success-border)] bg-[var(--au-success-surface)] px-4 py-4 text-sm text-[var(--au-success-text)]">
                  <div className="flex items-start gap-3">
                    <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-success,#00a846)]" />
                    <p>{isPortuguese ? 'Perfil completo.' : 'Perfil completo.'}</p>
                  </div>
                </div>
              )}
            </CardAM>

            <CardAM variant="default" padding="md" className="rounded-[2rem] p-6">
              <h2 className="font-heading text-2xl text-[var(--au-text-primary)]">{isPortuguese ? 'Visão integrada' : 'Lectura transversal'}</h2>
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                    {isPortuguese ? 'Rastreamentos' : 'Screenings'}
                  </p>
                  <div className="mt-2 space-y-2">
                    {screeningsHighlights.map((item) => (
                      <p key={item} className="text-sm text-[var(--au-text-secondary)]">
                        {item}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                    {isPortuguese ? 'Condições crônicas' : 'Condiciones crónicas'}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[var(--au-text-secondary)]">
                    {medicalSummary?.chronic_conditions?.length
                      ? medicalSummary.chronic_conditions.slice(0, 3).join(' · ')
                      : (isPortuguese ? 'Sem condições ativas.' : 'Sin condiciones activas.')}
                  </p>
                </div>

                <div className="rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--au-text-muted)]">
                    {isPortuguese ? 'Medicação atual' : 'Medicación actual'}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[var(--au-text-secondary)]">
                    {medicalSummary?.current_medications?.length
                      ? medicalSummary.current_medications.slice(0, 3).join(' · ')
                      : (isPortuguese ? 'Sem medicação ativa.' : 'Sin medicación activa.')}
                  </p>
                </div>
              </div>
            </CardAM>
          </aside>
        </div>
      </div>
      </main>
    </MotionProvider>
  );
}

export default function PatientProfilePage({ locale }: { locale?: Locale }) {
  const session = usePatientSession();
  const effectiveLocale = resolveClientLocale(locale);
  const isPortuguese = effectiveLocale === 'pt';

  if (session.loading) {
    return (
      <MotionProvider>
        <main className="min-h-screen bg-[var(--au-surface)] px-5 py-8 text-[var(--au-text-primary)]">
          <div className="mx-auto max-w-6xl space-y-4">
            <div className="h-6 w-40 animate-pulse rounded-full bg-[var(--au-sky-subtle,#f0f9ff)]" />
            <div className="h-64 animate-pulse rounded-[2rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)]" />
            <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]">
              <div className="h-[560px] animate-pulse rounded-[2rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)]" />
              <div className="h-[560px] animate-pulse rounded-[2rem] border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)]" />
            </div>
          </div>
        </main>
      </MotionProvider>
    );
  }

  if (!session.user) {
    return (
      <MotionProvider>
        <main className="min-h-screen bg-[var(--au-surface)] px-5 py-8 text-[var(--au-text-primary)]">
          <CardAM variant="elevated" padding="lg" className="mx-auto max-w-2xl rounded-[2rem] text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)]">
              <UserCircle2 className="h-8 w-8" />
            </div>
            <h1 className="font-heading mt-5 text-4xl text-[var(--au-text-primary)]">{isPortuguese ? 'Seu perfil clínico' : 'Tu perfil clínico'}</h1>
            <p className="mt-4 text-base leading-7 text-[var(--au-text-secondary)]">
              {isPortuguese
                ? 'Faça login para visualizar e atualizar os dados usados na agenda, anamnese, histórico e recomendações preventivas.'
                : 'Iniciá sesión para ver y actualizar los datos que AutaMedica reutiliza en agenda, anamnesis, historial y recomendaciones preventivas.'}
            </p>
            <div className="mt-6 flex justify-center">
              <a
                href="/auth/login?role=patient"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-6 py-3 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-colors hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 active:scale-[0.98]"
              >
                {isPortuguese ? 'Entrar' : 'Iniciar sesión'}
              </a>
            </div>
          </CardAM>
        </main>
      </MotionProvider>
    );
  }

  return <AuthenticatedPatientProfilePage session={session} locale={effectiveLocale} />;
}
