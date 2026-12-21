'use client';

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
  Loader2,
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
  isValidIanaTimeZone,
  type AppointmentStatusMeta,
  type BillingCurrencyCode,
} from '@/i18n/patient-localization';
import {
  getEffectiveAppointmentStatus,
  isAppointmentPastDue,
} from '@/lib/patients/services/patient-counters';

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
    color: 'text-[#0369A1] bg-sky-50 border border-sky-200',
  },
  follow_up: {
    label: { es: 'Seguimiento', pt: 'Acompanhamento' },
    icon: ArrowRight,
    color: 'text-[#0369A1] bg-sky-50 border border-sky-200',
  },
  emergency: {
    label: { es: 'Emergencia', pt: 'Emergência' },
    icon: Clock,
    color: 'text-rose-700 bg-rose-50 border border-rose-200',
  },
  telemedicine: {
    label: { es: 'Telemedicina', pt: 'Telemedicina' },
    icon: Video,
    color: 'text-[#0369A1] bg-sky-50 border border-sky-200',
  },
  lab_test: {
    label: { es: 'Laboratorio', pt: 'Laboratório' },
    icon: Stethoscope,
    color: 'text-[#075985] bg-sky-50 border border-sky-200',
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
          <article
            key={appointment.id}
            className={`group rounded-2xl border bg-white transition-all duration-200 ${
              isActive || rawStatusKey === 'payment_pending'
                ? 'border-sky-200 shadow-xs hover:border-sky-300 hover:shadow-md'
                : 'border-slate-200 bg-slate-50/40'
            }`}
          >
            <div className="p-5">
              {/* Top row: type + doctor + accessible status badge */}
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${type.color}`}
                  >
                    <TypeIcon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#050505]">
                      {type.label[resolvedLocale]}
                    </h3>
                    {doctorName && (
                      <p className="text-sm text-slate-600">
                        {doctorName}
                        {appointment.doctor?.specialty ? ` · ${appointment.doctor.specialty}` : ''}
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
              <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-700">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#050505]">
                  <Calendar className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
                  <span className="capitalize">
                    {schedule.relativeDay.label
                      ? `${schedule.relativeDay.label}, ${schedule.dateLabel}`
                      : schedule.dateLabel}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Clock className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
                  <span>
                    {schedule.endTimeLabel
                      ? `${schedule.timeLabel} — ${schedule.endTimeLabel}`
                      : schedule.timeLabel}
                  </span>
                </span>
                {schedule.showTimeZone && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-[#075985]">
                    <Globe className="h-3 w-3" aria-hidden="true" />
                    <span>{schedule.timeZoneLabel}</span>
                  </span>
                )}
                {schedule.doctorTimeLabel && (
                  <span className="text-xs text-slate-600">
                    ({isPt ? 'Médico:' : 'Médico:'} {schedule.doctorTimeLabel}
                    {schedule.doctorTimeZoneLabel ? ` · ${schedule.doctorTimeZoneLabel}` : ''})
                  </span>
                )}
                {appointment.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-[#0369A1]" aria-hidden="true" />
                    {typeof appointment.location === 'string'
                      ? appointment.location
                      : String(appointment.location)}
                  </span>
                )}
                {isTelemedicine && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#0369A1]">
                    <Video className="h-4 w-4" aria-hidden="true" />
                    Videoconsulta
                  </span>
                )}
                {formattedPrice && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#050505]">
                    {paidRecord ? (
                      <>
                        <Receipt className="h-3.5 w-3.5 text-[#0369A1]" aria-hidden="true" />
                        <span>
                          {isPt ? 'Pago:' : 'Pagado:'} {formattedPrice}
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
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-sky-100 bg-[#F8FBFF] px-3.5 py-2.5 text-xs text-slate-700">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0369A1]" aria-hidden="true" />
                  <p className="leading-relaxed">
                    <span className="font-semibold text-[#050505]">
                      {policySummary.summaryText}
                    </span>{' '}
                    <span>{policySummary.consequenceText}</span>
                  </p>
                </div>
              )}

              {/* Notes */}
              {appointment.notes && (
                <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm text-slate-700">
                    {typeof appointment.notes === 'string'
                      ? appointment.notes
                      : String(appointment.notes)}
                  </p>
                </div>
              )}

              {/* Payment pending banner */}
              {appointment.status === 'payment_pending' &&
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
                      <div className="mb-4 rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-3">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#0369A1] ring-1 ring-sky-200">
                              <ShieldCheck className="h-5 w-5" />
                            </div>
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0369A1]">
                                {isPt
                                  ? 'Pagamento com Saldo AutaMedica'
                                  : 'Pago con Saldo AutaMedica'}
                              </p>
                              <p className="mt-1 text-base font-bold text-[#050505]">
                                {formatMoneyFromCents(fee, displayCurrency, resolvedLocale)}
                              </p>
                              <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-700">
                                {isPt
                                  ? 'Você tem saldo AutaMedica suficiente para confirmar esta consulta imediatamente.'
                                  : 'Disponés de saldo AutaMedica suficiente para confirmar esta consulta de forma inmediata.'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onPayAppointment(appointment)}
                            disabled={isPaying}
                            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-wait disabled:bg-slate-200 disabled:text-slate-600"
                          >
                            {isPaying ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ShieldCheck className="h-4 w-4" />
                            )}
                            {isPaying
                              ? isPt
                                ? 'Confirmando...'
                                : 'Confirmando...'
                              : isPt
                                ? 'Confirmar com saldo'
                                : 'Confirmar con saldo'}
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="mb-4 rounded-2xl border border-sky-200 bg-[#F8FBFF] p-4">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#0369A1] ring-1 ring-sky-200">
                            <CreditCard className="h-5 w-5" />
                          </div>
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0369A1]">
                              {isPt ? 'Pagamento pendente' : 'Falta confirmar el pago'}
                            </p>
                            <p className="mt-1 text-base font-bold text-[#050505]">
                              {formattedPrice ??
                                (isPt ? 'Valor a confirmar' : 'Valor a confirmar')}
                            </p>
                            <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-700">
                              {isPt
                                ? 'Conclua o pagamento para confirmar a consulta. A revisão de encerramento já está incluída.'
                                : 'Completá el pago para confirmar el turno. La revisión de cierre ya está incluida.'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPayAppointment(appointment)}
                          disabled={isPaying}
                          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#0369A1] px-5 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-wait disabled:bg-slate-200 disabled:text-slate-600"
                        >
                          {isPaying ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-4 w-4" />
                          )}
                          {isPaying
                            ? isPt
                              ? 'Abrindo pagamento...'
                              : 'Abriendo pago...'
                            : isPt
                              ? 'Pagar consulta'
                              : 'Pagar consulta'}
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {/* Inline cancellation confirmation */}
              {confirmCancelId === appointment.id && onCancelAppointment && (
                <div
                  role="alertdialog"
                  aria-label={isPt ? 'Confirmar cancelamento' : 'Confirmar cancelación'}
                  className="mb-4 rounded-2xl border border-rose-300 bg-rose-50 p-4"
                >
                  <p className="text-sm font-semibold text-rose-900">
                    {isPt
                      ? 'Deseja cancelar esta consulta?'
                      : '¿Querés cancelar este turno?'}
                  </p>
                  {policySummary && (
                    <p className="mt-1 text-xs leading-relaxed text-rose-800">
                      {policySummary.summaryText} {policySummary.consequenceText}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={() => {
                        onCancelAppointment(appointment);
                        setConfirmCancelId(null);
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-rose-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2 disabled:opacity-60"
                    >
                      {isCancelling ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      {isPt ? 'Confirmar cancelamento' : 'Confirmar cancelación'}
                    </button>
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={() => setConfirmCancelId(null)}
                      className="inline-flex min-h-[40px] items-center rounded-full border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
                    >
                      {isPt ? 'Manter consulta' : 'Mantener turno'}
                    </button>
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2">
                {isTelemedicine && isActive && onJoinTelemedicine && (
                  <button
                    type="button"
                    onClick={() => onJoinTelemedicine(appointment)}
                    disabled={isJoining}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-wait disabled:bg-slate-200 disabled:text-slate-600"
                  >
                    {isJoining ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Video className="h-4 w-4" />
                    )}
                    {isJoining
                      ? isPt
                        ? 'Abrindo sala...'
                        : 'Abriendo sala...'
                      : isPt
                        ? 'Entrar na videochamada'
                        : 'Entrar a la videollamada'}
                  </button>
                )}
                {isTelemedicine && isActive && !onJoinTelemedicine && (
                  <a
                    href={entryUrl}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0369A1] px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98]"
                  >
                    <Video className="h-4 w-4" />
                    {isPt ? 'Entrar na videochamada' : 'Entrar a la videollamada'}
                  </a>
                )}

                {canReschedule && onRescheduleAppointment && (
                  <button
                    type="button"
                    onClick={() => onRescheduleAppointment(appointment)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-sky-300 bg-white px-4 py-2 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98]"
                  >
                    <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    {isPt ? 'Reagendar' : 'Reprogramar'}
                  </button>
                )}

                {canCancel && onCancelAppointment && confirmCancelId !== appointment.id && (
                  <button
                    type="button"
                    disabled={isCancelling}
                    onClick={() => setConfirmCancelId(appointment.id)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-60"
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
                    <button
                      type="button"
                      onClick={() => onReviewClick(appointment)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-4 py-2 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98]"
                    >
                      <Star className="h-4 w-4" />
                      {isPt ? 'Avaliar' : 'Evaluar'}
                    </button>
                  )}

                {appointment.status === 'completed' &&
                  reviewedAppointmentIds?.has(appointment.id) && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0369A1]">
                      <Star className="h-3.5 w-3.5 fill-[#0EA5E9] text-[#0369A1]" />
                      {isPt ? 'Avaliado' : 'Evaluado'}
                    </span>
                  )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
