'use client';

import { patientSpecialty } from '@/i18n/patient-catalog';
import { useEffect, useState } from 'react';
import type { AppointmentWithDoctor } from '@/lib/patients/types/appointment';
import {
  buildPatientTelemedicineEntryUrl,
  isTelemedicineAppointment,
} from '@/lib/patients/lib/telemedicine-entry';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  Info,
  MapPin,
  Receipt,
  ShieldCheck,
  Star,
  Stethoscope,
  Video,
  XCircle,
} from 'lucide-react';
import { formatMoneyFromCents } from '@/lib/payments/money';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import {
  DEFAULT_FALLBACK_TIMEZONE,
  formatAppointmentSchedule,
  getAppointmentPolicySummary,
  getAppointmentStatusMeta,
  getAppointmentTypeLabel,
  isValidIanaTimeZone,
  type AppointmentStatusMeta,
  type BillingCurrencyCode,
} from '@/i18n/patient-localization';
import {
  getEffectiveAppointmentStatus,
  isAppointmentPastDue,
} from '@/lib/patients/services/patient-counters';
import { BadgeAM, ButtonAM, CardAM, MotionFeedbackContainer } from '@/components/ui';

interface AppointmentsTableProps {
  appointments: AppointmentWithDoctor[];
  locale?: string;
  timeZone?: string;
  patientCurrency?: BillingCurrencyCode | null;
  reviewedAppointmentIds?: Set<string>;
  onReviewClick?: (appointment: AppointmentWithDoctor) => void;
  onJoinTelemedicine?: (appointment: AppointmentWithDoctor) => void;
  onPayAppointment?: (appointment: AppointmentWithDoctor) => void;
  onRescheduleAppointment?: (appointment: AppointmentWithDoctor) => void;
  onCancelAppointment?: (appointment: AppointmentWithDoctor) => void;
  payingAppointmentId?: string | null;
  joiningAppointmentId?: string | null;
  cancellingAppointmentId?: string | null;
  walletSummary?: {
    balance: {
      available_credit_cents: number;
      locked_credit_cents: number;
      total_credit_cents: number;
      currency: string | null;
    };
  } | null;
}

const typeConfig: Record<
  string,
  { label: { es: string; pt: string }; icon: typeof Stethoscope; color: string }
> = {
  consultation: {
    label: { es: 'Consulta', pt: 'Consulta' },
    icon: Stethoscope,
    color: 'text-[var(--au-icon-rx,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]',
  },
  follow_up: {
    label: { es: 'Seguimiento', pt: 'Acompanhamento' },
    icon: ArrowRight,
    color: 'text-[var(--au-icon-success,#00a846)] bg-[var(--au-success-surface)] border border-[var(--au-success-border)]',
  },
  emergency: {
    label: { es: 'Emergencia', pt: 'Emergência' },
    icon: Clock,
    color: 'text-[var(--au-icon-danger,#e5002b)] bg-[var(--au-danger-surface)] border border-[var(--au-danger-border)]',
  },
  telemedicine: {
    label: { es: 'Telemedicina', pt: 'Telemedicina' },
    icon: Video,
    color: 'text-[var(--au-icon-rx,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] border border-[var(--au-sky-border,#bae6fd)]',
  },
  lab_test: {
    label: { es: 'Laboratorio', pt: 'Laboratório' },
    icon: Stethoscope,
    color: 'text-[var(--au-icon-orders,#6d28d9)] bg-[#f5f3ff] border border-[#ddd6fe]',
  },
};

function renderStatusIcon(iconName: AppointmentStatusMeta['iconName']) {
  const className = 'h-3.5 w-3.5 shrink-0';
  switch (iconName) {
    case 'credit-card':
      return <CreditCard className={className} aria-hidden="true" />;
    case 'calendar':
      return <Calendar className={className} aria-hidden="true" />;
    case 'check-circle':
      return <CheckCircle2 className={className} aria-hidden="true" />;
    case 'video':
      return <Video className={className} aria-hidden="true" />;
    case 'check':
      return <Check className={className} aria-hidden="true" />;
    case 'x-circle':
      return <XCircle className={className} aria-hidden="true" />;
    case 'alert-circle':
      return <AlertCircle className={className} aria-hidden="true" />;
    default:
      return <Clock className={className} aria-hidden="true" />;
  }
}

export function AppointmentsTable({
  appointments,
  locale: propLocale,
  timeZone,
  patientCurrency = null,
  reviewedAppointmentIds,
  onReviewClick,
  onJoinTelemedicine,
  onPayAppointment,
  onRescheduleAppointment,
  onCancelAppointment,
  payingAppointmentId,
  joiningAppointmentId,
  cancellingAppointmentId,
  walletSummary,
}: AppointmentsTableProps) {
  const initialLocale: Locale = propLocale === 'pt' ? 'pt' : 'es';
  const [resolvedLocale, setResolvedLocale] = useState<Locale>(initialLocale);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  useEffect(() => {
    setResolvedLocale(
      resolveClientLocale(propLocale === 'pt' || propLocale === 'es' ? propLocale : undefined),
    );
  }, [propLocale]);

  const isPt = resolvedLocale === 'pt';
  const activeTimeZone =
    timeZone && isValidIanaTimeZone(timeZone) ? timeZone : DEFAULT_FALLBACK_TIMEZONE;

  return (
    <div className="space-y-4">
      {appointments.map((appointment) => {
        const rawStatusKey = appointment.status ?? 'scheduled';
        const isPastDue = isAppointmentPastDue(appointment);
        const statusKey = getEffectiveAppointmentStatus(appointment);
        const statusMeta = getAppointmentStatusMeta(statusKey, resolvedLocale);
        const typeKey = appointment.type ?? 'consultation';
        const type = typeConfig[typeKey] ?? typeConfig.consultation;
        const TypeIcon = type.icon;
        const doctorName = appointment.doctor
          ? `Dr. ${appointment.doctor.first_name ?? ''} ${appointment.doctor.last_name ?? ''}`.trim()
          : null;
        const isActive =
          !isPastDue &&
          (rawStatusKey === 'scheduled' ||
            rawStatusKey === 'confirmed' ||
            rawStatusKey === 'in_progress');
        const canReschedule =
          !isPastDue && (rawStatusKey === 'scheduled' || rawStatusKey === 'confirmed');
        const canCancel =
          !isPastDue &&
          (rawStatusKey === 'payment_pending' ||
            rawStatusKey === 'scheduled' ||
            rawStatusKey === 'confirmed');
        const isTelemedicine = isTelemedicineAppointment(appointment);
        const entryUrl = buildPatientTelemedicineEntryUrl(appointment.id);
        const isJoining = joiningAppointmentId === appointment.id;
        const isPaying = payingAppointmentId === appointment.id;
        const isCancelling = cancellingAppointmentId === appointment.id;

        const schedule = formatAppointmentSchedule(appointment.start_time, {
          locale: resolvedLocale,
          timeZone: activeTimeZone,
          endIso: appointment.end_time,
          doctorTimeZone: appointment.doctor?.timezone ?? null,
        });

        const policySummary = canCancel
          ? getAppointmentPolicySummary(appointment.start_time, {
              locale: resolvedLocale,
              timeZone: activeTimeZone,
            })
          : null;

        // Paid appointments keep their exact original payment currency & amount;
        // unpaid appointments use the doctor's authoritative market currency.
        const paidRecord =
          appointment.payment?.status === 'approved' ? appointment.payment : null;
        const refundedRecord =
          appointment.payment?.status === 'refunded' ? appointment.payment : null;
        const displayCurrency =
          paidRecord?.currency ??
          appointment.payment?.currency ??
          appointment.doctor?.currency ??
          patientCurrency;
        const displayAmountCents =
          paidRecord?.amount_cents ??
          appointment.payment?.amount_cents ??
          appointment.doctor?.consultation_fee ??
          null;
        const formattedPrice =
          displayAmountCents != null
            ? formatMoneyFromCents(displayAmountCents, displayCurrency, resolvedLocale)
            : null;

        return (
          <CardAM
            key={appointment.id}
            variant={isActive || (!isPastDue && rawStatusKey === 'payment_pending') ? 'default' : 'outlined'}
            padding="none"
            className={`group transition-all duration-200 motion-reduce:transition-none ${
              isActive || (!isPastDue && rawStatusKey === 'payment_pending')
                ? 'hover:border-[var(--au-brand-primary,#0ea5e9)] hover:shadow-md'
                : 'bg-[var(--au-surface)]'
            }`}
          >
            <article className="p-5">
              {/* Top row: type + doctor + accessible status badge */}
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${type.color}`}
                  >
                    <TypeIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[var(--au-text-primary)]">
                      {getAppointmentTypeLabel(typeKey, resolvedLocale)}
                    </h3>
                    {doctorName && (
                      <p className="text-sm text-[var(--au-text-muted)]">
                        {doctorName}
                        {appointment.doctor?.specialty ? ` · ${patientSpecialty(appointment.doctor.specialty, resolvedLocale)}` : ''}
                      </p>
                    )}
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusMeta.badgeClass}`}
                >
                  {renderStatusIcon(statusMeta.iconName)}
                  <span>{statusMeta.label}</span>
                </span>
              </div>

              {/* Date/time, timezone, modality & price row */}
              <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--au-text-secondary)]">
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--au-text-primary)]">
                  <Calendar className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                  <span className="capitalize">
                    {schedule.relativeDay.label
                      ? `${schedule.relativeDay.label}, ${schedule.dateLabel}`
                      : schedule.dateLabel}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                  <span>
                    {schedule.endTimeLabel
                      ? `${schedule.timeLabel} — ${schedule.endTimeLabel}`
                      : schedule.timeLabel}
                  </span>
                </span>
                {schedule.showTimeZone && (
                  <BadgeAM variant="primary" size="md">
                    <Globe className="h-3 w-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    <span>{schedule.timeZoneLabel}</span>
                  </BadgeAM>
                )}
                {schedule.doctorTimeLabel && (
                  <span className="text-xs text-[var(--au-text-muted)]">
                    ({isPt ? 'Médico:' : 'Médico:'} {schedule.doctorTimeLabel}
                    {schedule.doctorTimeZoneLabel ? ` · ${schedule.doctorTimeZoneLabel}` : ''})
                  </span>
                )}
                {appointment.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    {typeof appointment.location === 'string'
                      ? appointment.location
                      : String(appointment.location)}
                  </span>
                )}
                {isTelemedicine && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--au-text-primary)]">
                    <Video className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    Videoconsulta
                  </span>
                )}
                {formattedPrice && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--au-text-primary)]">
                    {paidRecord ? (
                      <>
                        <Receipt className="h-3.5 w-3.5 text-[var(--au-icon-success,#00a846)]" aria-hidden="true" />
                        <span>
                          {isPt ? 'Pago:' : 'Pagado:'} {formattedPrice}
                        </span>
                      </>
                    ) : refundedRecord ? (
                      <>
                        <Receipt className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                        <span>
                          {isPt ? 'Reembolsado:' : 'Reintegrado:'} {formattedPrice}
                        </span>
                      </>
                    ) : (
                      formattedPrice
                    )}
                  </span>
                )}
              </div>

              {/* Reschedule / cancellation policy deadline for active appointments */}
              {policySummary && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] px-3.5 py-2.5 text-xs text-[var(--au-text-secondary)]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                  <p className="leading-relaxed">
                    <span className="font-semibold text-[var(--au-text-primary)]">
                      {policySummary.summaryText}
                    </span>{' '}
                    <span>{policySummary.consequenceText}</span>
                  </p>
                </div>
              )}

              {/* Notes */}
              {appointment.notes && (
                <div className="mb-4 rounded-xl border border-[var(--au-border-strong)] bg-[var(--au-surface)] px-4 py-3">
                  <p className="text-sm text-[var(--au-text-secondary)]">
                    {typeof appointment.notes === 'string'
                      ? appointment.notes
                      : String(appointment.notes)}
                  </p>
                </div>
              )}

              {/* Payment pending banner */}
              {!isPastDue &&
                rawStatusKey === 'payment_pending' &&
                onPayAppointment &&
                (() => {
                  const fee = displayAmountCents ?? 0;
                  const walletCurrency = walletSummary?.balance.currency?.trim().toUpperCase() ?? null;
                  const currencyMatches =
                    Boolean(walletCurrency) &&
                    Boolean(displayCurrency) &&
                    walletCurrency === displayCurrency?.toUpperCase();
                  const availableCredit = walletSummary?.balance.available_credit_cents ?? 0;
                  const canPayWithWallet = currencyMatches && availableCredit >= fee && fee > 0;

                  if (canPayWithWallet) {
                    return (
                      <div className="mb-4 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-3">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--au-bg)] text-[var(--au-icon-success,#00a846)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                            </div>
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--au-text-secondary)]">
                                {isPt
                                  ? 'Pagamento com Saldo AutaMedica'
                                  : 'Pago con Saldo AutaMedica'}
                              </p>
                              <p className="mt-1 text-base font-bold text-[var(--au-text-primary)]">
                                {formatMoneyFromCents(fee, displayCurrency, resolvedLocale)}
                              </p>
                              <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--au-text-secondary)]">
                                {isPt
                                  ? 'Você tem saldo AutaMedica suficiente para confirmar esta consulta imediatamente.'
                                  : 'Disponés de saldo AutaMedica suficiente para confirmar esta consulta de forma inmediata.'}
                              </p>
                            </div>
                          </div>
                          <ButtonAM
                            type="button"
                            variant="primary"
                            size="md"
                            locale={resolvedLocale}
                            onClick={() => onPayAppointment(appointment)}
                            loading={isPaying}
                            loadingLabel={isPt ? 'Confirmando...' : 'Confirmando...'}
                            disabled={isPaying}
                            icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                            className="rounded-full"
                          >
                            {isPt ? 'Confirmar com saldo' : 'Confirmar con saldo'}
                          </ButtonAM>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="mb-4 rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--au-bg)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                            <CreditCard className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--au-text-secondary)]">
                              {isPt ? 'Pagamento pendente' : 'Falta confirmar el pago'}
                            </p>
                            <p className="mt-1 text-base font-bold text-[var(--au-text-primary)]">
                              {formattedPrice ??
                                (isPt ? 'Valor a confirmar' : 'Valor a confirmar')}
                            </p>
                            <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--au-text-secondary)]">
                              {isPt
                                ? 'Conclua o pagamento para confirmar a consulta. A revisão de encerramento já está incluída.'
                                : 'Completá el pago para confirmar el turno. La revisión de cierre ya está incluida.'}
                            </p>
                          </div>
                        </div>
                        <ButtonAM
                          type="button"
                          variant="primary"
                          size="md"
                          locale={resolvedLocale}
                          onClick={() => onPayAppointment(appointment)}
                          loading={isPaying}
                          loadingLabel={isPt ? 'Abrindo pagamento...' : 'Abriendo pago...'}
                          disabled={isPaying}
                          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                          className="rounded-full"
                        >
                          {isPt ? 'Pagar consulta' : 'Pagar consulta'}
                        </ButtonAM>
                      </div>
                    </div>
                  );
                })()}

              {/* Inline cancellation confirmation */}
              {confirmCancelId === appointment.id && onCancelAppointment && (
                <MotionFeedbackContainer
                  role="alert"
                  ariaLive="assertive"
                  className="mb-4 rounded-2xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-4"
                >
                  <div
                    role="alertdialog"
                    aria-label={isPt ? 'Confirmar cancelamento' : 'Confirmar cancelación'}
                  >
                    <p className="text-sm font-semibold text-[var(--au-danger-text)]">
                      {isPt
                        ? 'Deseja cancelar esta consulta?'
                        : '¿Querés cancelar este turno?'}
                    </p>
                    {policySummary && (
                      <p className="mt-1 text-xs leading-relaxed text-[var(--au-text-secondary)]">
                        {policySummary.summaryText} {policySummary.consequenceText}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <ButtonAM
                        type="button"
                        variant="danger"
                        size="sm"
                        locale={resolvedLocale}
                        loading={isCancelling}
                        disabled={isCancelling}
                        onClick={() => {
                          onCancelAppointment(appointment);
                          setConfirmCancelId(null);
                        }}
                        icon={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                        className="rounded-full"
                      >
                        {isPt ? 'Confirmar cancelamento' : 'Confirmar cancelación'}
                      </ButtonAM>
                      <ButtonAM
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isCancelling}
                        onClick={() => setConfirmCancelId(null)}
                        className="rounded-full"
                      >
                        {isPt ? 'Manter consulta' : 'Mantener turno'}
                      </ButtonAM>
                    </div>
                  </div>
                </MotionFeedbackContainer>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {isTelemedicine && isActive && onJoinTelemedicine && (
                  <ButtonAM
                    type="button"
                    variant="primary"
                    size="md"
                    locale={resolvedLocale}
                    onClick={() => onJoinTelemedicine(appointment)}
                    loading={isJoining}
                    loadingLabel={isPt ? 'Abrindo sala...' : 'Abriendo sala...'}
                    disabled={isJoining}
                    icon={<Video className="h-4 w-4" aria-hidden="true" />}
                    className="rounded-full"
                  >
                    {isPt ? 'Entrar na videochamada' : 'Entrar a la videollamada'}
                  </ButtonAM>
                )}
                {isTelemedicine && isActive && !onJoinTelemedicine && (
                  <a
                    href={entryUrl}
                    className="au-press inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-4 py-2 text-sm font-semibold text-[var(--au-brand-on-primary,#050505)] shadow-sm transition-colors motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2"
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                    {isPt ? 'Entrar na videochamada' : 'Entrar a la videollamada'}
                  </a>
                )}

                {canReschedule && onRescheduleAppointment && (
                  <ButtonAM
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => onRescheduleAppointment(appointment)}
                    icon={<CalendarClock className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />}
                  >
                    {isPt ? 'Reagendar' : 'Reprogramar'}
                  </ButtonAM>
                )}

                {canCancel && onCancelAppointment && confirmCancelId !== appointment.id && (
                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={() => setConfirmCancelId(appointment.id)}
                    className="au-press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-bg)] px-4 py-2 text-sm font-semibold text-[var(--au-danger-text)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-danger-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-danger-text)] focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    {isPt ? 'Cancelar' : 'Cancelar'}
                  </button>
                )}

                {appointment.status === 'completed' &&
                  onReviewClick &&
                  !reviewedAppointmentIds?.has(appointment.id) &&
                  (() => {
                    const daysSince = Math.floor(
                      (Date.now() - new Date(appointment.start_time).getTime()) /
                        (1000 * 60 * 60 * 24),
                    );
                    return daysSince >= 1 && daysSince <= 30;
                  })() && (
                    <ButtonAM
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => onReviewClick(appointment)}
                      icon={<Star className="h-4 w-4 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />}
                    >
                      {isPt ? 'Avaliar' : 'Evaluar'}
                    </ButtonAM>
                  )}

                {appointment.status === 'completed' &&
                  reviewedAppointmentIds?.has(appointment.id) && (
                    <BadgeAM variant="primary" size="md">
                      <Star className="h-3.5 w-3.5 fill-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-primary,#0ea5e9)]" aria-hidden="true" />
                      {isPt ? 'Avaliado' : 'Evaluado'}
                    </BadgeAM>
                  )}
              </div>
            </article>
          </CardAM>
        );
      })}
    </div>
  );
}
