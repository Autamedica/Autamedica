'use client';

import { patientSpecialty } from '@/i18n/patient-catalog';
import { patientErrorMessage } from '@/i18n/patient-errors';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { logger } from '@autamedica/shared';
import { fetchApi } from '@/lib/api-client';
import {
  X,
  ChevronLeft,
  ChevronRight,
  UserRound,
  Stethoscope,
  MessageSquare,
  Check,
  CreditCard,
  ShieldCheck,
  Globe,
  Clock,
  Info,
} from 'lucide-react';
import type { AppointmentType } from '@/lib/patients/types/appointment';
import { useModalAccessibility } from '@/hooks/patients/useModalAccessibility';
import { formatMoneyFromCents } from '@/lib/payments/money';
import { resolveClientLocale, type Locale } from '@/i18n/index';
import { formatPlural } from '@/i18n/formatters';
import {
  DEFAULT_FALLBACK_TIMEZONE,
  formatAppointmentSchedule,
  getAppointmentPolicySummary,
  getDateKeyInTimeZone,
  getTimeZoneDisplayTag,
  isValidIanaTimeZone,
} from '@/i18n/patient-localization';
import { classifyAppointmentBucket } from '@/lib/patients/services/patient-counters';
import type { CreateAppointmentModalProps, DoctorOption, SlotData } from './appointment-modal.types';
import {
  APPOINTMENT_TYPES,
  formatDayShort,
  formatTime,
  getDaysInRange,
  getWeekRange,
  toLocalYmd,
} from './appointment-booking-utils';
import {
  BadgeAM,
  ButtonAM,
  InputAM,
  MotionFeedbackContainer,
  StateFeedback,
} from '@/components/ui';

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const utc = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + deltaDays, 12, 0, 0));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function CreateAppointmentModal({
  isOpen,
  onClose,
  onSubmit,
  onReschedule,
  rescheduleAppointment = null,
  initialDoctorId,
  patientTimeZone,
  patientCurrency = null,
  locale: propLocale,
  existingAppointments = [],
}: CreateAppointmentModalProps) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es');
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);

  const isPt = locale === 'pt';
  const intlLocale = isPt ? 'pt-BR' : 'es-AR';
  const activeTimeZone =
    patientTimeZone && isValidIanaTimeZone(patientTimeZone)
      ? patientTimeZone
      : DEFAULT_FALLBACK_TIMEZONE;
  const isRescheduleMode = Boolean(rescheduleAppointment);

  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [slots, setSlots] = useState<SlotData[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [weekBase, setWeekBase] = useState(() => new Date());
  const [selectedSlot, setSelectedSlot] = useState<SlotData | null>(null);
  const [appointmentType, setAppointmentType] = useState<AppointmentType>('telemedicine');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const dayButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const slotButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { modalRef } = useModalAccessibility({ isOpen, onClose });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setDoctorsLoading(true);
    fetchApi<DoctorOption[]>('/api/patients/doctors')
      .then((data) => {
        if (cancelled) return;
        setDoctors(data ?? []);
      })
      .catch((err) => logger.error('[CreateAppointmentModal] Error:', err))
      .finally(() => {
        if (!cancelled) setDoctorsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const { from, to } = useMemo(
    () => getWeekRange(weekBase, activeTimeZone),
    [weekBase, activeTimeZone],
  );

  const fetchSlots = useCallback(async () => {
    if (!selectedDoctorId) {
      setSlots([]);
      return;
    }
    setSlotsLoading(true);
    try {
      // Pad by +-1 day so slots crossing UTC midnight still appear on the patient's calendar day.
      const paddedFrom = shiftYmd(from, -1);
      const paddedTo = shiftYmd(to, 1);
      const data = await fetchApi<{ slots: SlotData[] }>(
        `/api/patients/doctors/${selectedDoctorId}/slots?from=${paddedFrom}&to=${paddedTo}`,
      );
      setSlots(data?.slots ?? []);
    } catch (err) {
      logger.error('[CreateAppointmentModal] Slots error:', err);
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [selectedDoctorId, from, to]);

  useEffect(() => {
    if (isOpen) {
      void fetchSlots();
    }
  }, [isOpen, fetchSlots]);

  const todayKey = useMemo(() => toLocalYmd(new Date(), activeTimeZone), [activeTimeZone]);

  const goToPreviousWeek = () => {
    const prev = new Date(weekBase.getTime() - 7 * 86_400_000);
    const prevRange = getWeekRange(prev, activeTimeZone);
    if (prevRange.to >= todayKey) {
      setWeekBase(prev);
      setSelectedSlot(null);
      setSelectedDay(null);
    }
  };

  const goToNextWeek = () => {
    const next = new Date(weekBase.getTime() + 7 * 86_400_000);
    setWeekBase(next);
    setSelectedSlot(null);
    setSelectedDay(null);
  };

  useEffect(() => {
    if (!isOpen) {
      setSelectedDoctorId('');
      setSelectedSlot(null);
      setSelectedDay(null);
      setSlots([]);
      setAppointmentType('telemedicine');
      setReason('');
      setNotes('');
      setSubmitError(null);
      setWeekBase(new Date());
    } else if (rescheduleAppointment?.doctor_id) {
      setSelectedDoctorId(rescheduleAppointment.doctor_id);
      setAppointmentType(rescheduleAppointment.type ?? 'telemedicine');
      setReason(rescheduleAppointment.reason ?? '');
      setNotes(rescheduleAppointment.notes ?? '');
      setSubmitError(null);
    } else if (initialDoctorId) {
      setSelectedDoctorId(initialDoctorId);
      setSubmitError(null);
    }
  }, [isOpen, initialDoctorId, rescheduleAppointment]);

  useEffect(() => {
    setSelectedSlot(null);
    setSelectedDay(null);
  }, [selectedDoctorId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || !selectedSlot || !selectedDoctorId) return;
    submitting.current = true;
    setLoading(true);
    setSubmitError(null);
    try {
      if (isRescheduleMode && rescheduleAppointment && onReschedule) {
        await onReschedule(rescheduleAppointment.id, {
          start_time: selectedSlot.start_time,
          duration_minutes: selectedSlot.duration_minutes,
        });
      } else {
        await onSubmit({
          doctor_id: selectedDoctorId,
          start_time: selectedSlot.start_time,
          duration_minutes: selectedSlot.duration_minutes,
          type: appointmentType,
          reason,
          notes,
        });
      }
    } catch (error) {
      logger.error('[CreateAppointmentModal] Submit error:', error);
      setSubmitError(patientErrorMessage(error, locale, isPt
        ? 'Não foi possível salvar o horário. Tente novamente.'
        : 'No pudimos guardar el turno. Intentá nuevamente.',
      ));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const days = useMemo(() => getDaysInRange(from, to), [from, to]);

  const slotsByDay = useMemo(() => {
    const grouped = new Map<string, SlotData[]>();
    for (const day of days) grouped.set(day, []);
    for (const slot of slots) {
      const patientDayKey = getDateKeyInTimeZone(slot.start_time, activeTimeZone);
      const existing = grouped.get(patientDayKey);
      if (existing) existing.push(slot);
    }
    return grouped;
  }, [days, slots, activeTimeZone]);

  const isToday = (dateStr: string) => dateStr === todayKey;
  const isPastDate = (dateStr: string) => dateStr < todayKey;
  const selectedDoctor = doctors.find((d) => d.id === selectedDoctorId);

  const selectedDoctorName = selectedDoctor?.label
    ?? (rescheduleAppointment?.doctor
      ? `Dr. ${rescheduleAppointment.doctor.first_name ?? ''} ${rescheduleAppointment.doctor.last_name ?? ''}`.trim()
      : '');
  const selectedDoctorTimeZone =
    selectedDoctor?.timezone ?? rescheduleAppointment?.doctor?.timezone ?? null;
  const selectedDoctorCurrency =
    selectedDoctor?.currency
    ?? rescheduleAppointment?.doctor?.currency
    ?? patientCurrency;

  const sortedDoctors = useMemo(() => {
    return [...doctors].sort((a, b) => {
      const isAPending = a.license_number?.startsWith('PENDING') || a.license_number === 'PENDING';
      const isADemo = a.license_number?.includes('DEMO');
      const isANoAvailability = a.has_availability === false;

      const isBPending = b.license_number?.startsWith('PENDING') || b.license_number === 'PENDING';
      const isBDemo = b.license_number?.includes('DEMO');
      const isBNoAvailability = b.has_availability === false;

      const groupA = isAPending || isADemo ? 2 : isANoAvailability ? 1 : 0;
      const groupB = isBPending || isBDemo ? 2 : isBNoAvailability ? 1 : 0;

      if (groupA !== groupB) {
        return groupA - groupB;
      }

      if (groupA === 0) {
        const isAEduardo =
          a.license_number === 'MP006402' || a.id === '080fb7ae-92b4-44d4-8941-a6db65004b9f';
        const isBEduardo =
          b.license_number === 'MP006402' || b.id === '080fb7ae-92b4-44d4-8941-a6db65004b9f';
        if (isAEduardo && !isBEduardo) return 1;
        if (!isAEduardo && isBEduardo) return -1;
      }

      const scoreA = a.overall_score ?? 0;
      const scoreB = b.overall_score ?? 0;
      if (scoreB !== scoreA) {
        return scoreB - scoreA;
      }

      return a.label.localeCompare(b.label, intlLocale);
    });
  }, [doctors, intlLocale]);

  const activeDaySlots = useMemo(() => {
    if (!selectedDay) return [];
    const nowMs = Date.now();
    return (slotsByDay.get(selectedDay) ?? []).filter(
      (s) => s.is_available && Date.parse(s.start_time) > nowMs,
    );
  }, [selectedDay, slotsByDay]);

  const unavailableDaySlots = useMemo(() => {
    if (!selectedDay) return [];
    const nowMs = Date.now();
    return (slotsByDay.get(selectedDay) ?? []).filter(
      (s) => !s.is_available || Date.parse(s.start_time) <= nowMs,
    );
  }, [selectedDay, slotsByDay]);

  const appointmentDaysSet = useMemo(() => {
    const keys = new Set<string>();
    for (const apt of existingAppointments) {
      const bucket = classifyAppointmentBucket(apt);
      if (bucket === 'upcoming' || bucket === 'live') {
        const key = getDateKeyInTimeZone(apt.start_time, activeTimeZone);
        if (key) keys.add(key);
      }
    }
    return keys;
  }, [existingAppointments, activeTimeZone]);

  const firstAvailableDay = useMemo(() => {
    const nowMs = Date.now();
    return (
      days.find(
        (day) =>
          day >= todayKey &&
          (slotsByDay.get(day) ?? []).some(
            (slot) => slot.is_available && Date.parse(slot.start_time) > nowMs,
          ),
      ) ?? null
    );
  }, [days, slotsByDay, todayKey]);

  useEffect(() => {
    if (!selectedDoctorId) return;

    const nowMs = Date.now();
    const selectedDayStillHasSlots = selectedDay
      ? (slotsByDay.get(selectedDay) ?? []).some(
          (slot) => slot.is_available && Date.parse(slot.start_time) > nowMs,
        )
      : false;
    const isSelectedDayPast = selectedDay ? selectedDay < todayKey : false;

    if ((!selectedDayStillHasSlots || isSelectedDayPast) && firstAvailableDay) {
      setSelectedDay(firstAvailableDay);
      setSelectedSlot(null);
    }

    if (!firstAvailableDay) {
      setSelectedDay(null);
      setSelectedSlot(null);
    }
  }, [firstAvailableDay, selectedDay, selectedDoctorId, slotsByDay, todayKey]);

  const weekLabel = useMemo(() => {
    const [fy, fm, fd] = from.split('-').map(Number);
    const [ty, tm, td] = to.split('-').map(Number);
    const fmt = new Intl.DateTimeFormat(intlLocale, {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    });
    const fromDate = new Date(Date.UTC(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1, 12, 0, 0));
    const toDate = new Date(Date.UTC(ty ?? 1970, (tm ?? 1) - 1, td ?? 1, 12, 0, 0));
    return `${fmt.format(fromDate)} — ${fmt.format(toDate)}`;
  }, [from, to, intlLocale]);

  const selectedSlotSchedule = useMemo(() => {
    if (!selectedSlot) return null;
    return formatAppointmentSchedule(selectedSlot.start_time, {
      locale,
      timeZone: activeTimeZone,
      doctorTimeZone: selectedDoctorTimeZone,
    });
  }, [selectedSlot, locale, activeTimeZone, selectedDoctorTimeZone]);

  const selectedSlotPolicy = useMemo(() => {
    if (!selectedSlot) return null;
    return getAppointmentPolicySummary(selectedSlot.start_time, {
      locale,
      timeZone: activeTimeZone,
    });
  }, [selectedSlot, locale, activeTimeZone]);

  const timeZoneTag = useMemo(
    () => getTimeZoneDisplayTag(new Date(), activeTimeZone),
    [activeTimeZone],
  );

  const handleDayKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const enabledIndices = days
      .map((day, idx) => {
        const hasSlots = (slotsByDay.get(day) ?? []).some(
          (slot) => slot.is_available && Date.parse(slot.start_time) > Date.now(),
        );
        return !isPastDate(day) && hasSlots ? idx : -1;
      })
      .filter((idx) => idx >= 0);

    if (enabledIndices.length === 0) return;

    let targetIndex: number | null = null;
    const pos = enabledIndices.indexOf(currentIndex);

    if (event.key === 'ArrowRight') {
      targetIndex = enabledIndices[(pos + 1) % enabledIndices.length] ?? null;
    } else if (event.key === 'ArrowLeft') {
      targetIndex =
        enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length] ?? null;
    } else if (event.key === 'Home') {
      targetIndex = enabledIndices[0] ?? null;
    } else if (event.key === 'End') {
      targetIndex = enabledIndices[enabledIndices.length - 1] ?? null;
    }

    if (targetIndex !== null) {
      event.preventDefault();
      const targetDay = days[targetIndex];
      if (targetDay) {
        setSelectedDay(targetDay);
        setSelectedSlot(null);
        dayButtonRefs.current[targetIndex]?.focus();
      }
    }
  };

  const handleSlotKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (activeDaySlots.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % activeDaySlots.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + activeDaySlots.length) % activeDaySlots.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = activeDaySlots.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextSlot = activeDaySlots[nextIndex];
      if (nextSlot) {
        setSelectedSlot(nextSlot);
        slotButtonRefs.current[nextIndex]?.focus();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-xs sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className="flex max-h-[95dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] px-5 py-4">
          <div>
            <h2 id="modal-title" className="text-lg font-bold text-[var(--au-text-primary)]">
              {isRescheduleMode
                ? isPt
                  ? 'Reagendar consulta'
                  : 'Reprogramar cita'
                : isPt
                  ? 'Nova consulta'
                  : 'Nueva cita'}
            </h2>
            {selectedDoctorName && (
              <p className="mt-0.5 text-xs font-medium text-[var(--au-text-muted)]">
                {isPt ? `com ${selectedDoctorName}` : `con ${selectedDoctorName}`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar' : 'Cerrar'}
            disabled={loading}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Timezone context strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] px-5 py-2.5 text-xs text-[var(--au-text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Globe className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
            {isPt ? `Fuso horário exibido: ${timeZoneTag}` : `Huso horario mostrado: ${timeZoneTag}`}
          </span>
          <a
            href="/patients/profile#regional-preferences"
            className="font-semibold text-[var(--au-text-primary)] underline decoration-[var(--au-brand-primary,#0ea5e9)] decoration-2 underline-offset-2 hover:text-[var(--au-text-secondary)]"
          >
            {isPt ? 'Alterar' : 'Cambiar'}
          </a>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
          <div className="space-y-6 p-5">
            {/* Doctor selection (locked during reschedule) */}
            {isRescheduleMode ? (
              <div className="rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">
                  {isPt ? 'Profissional da consulta' : 'Profesional del turno'}
                </p>
                <p className="mt-1 text-sm font-semibold text-[var(--au-text-primary)]">
                  {selectedDoctorName || (isPt ? 'Profissional atribuído' : 'Profesional asignado')}
                </p>
                {rescheduleAppointment?.start_time && (
                  <p className="mt-1 text-xs text-[var(--au-text-secondary)]">
                    {isPt ? 'Horário atual: ' : 'Horario actual: '}
                    {formatAppointmentSchedule(rescheduleAppointment.start_time, {
                      locale,
                      timeZone: activeTimeZone,
                      doctorTimeZone: selectedDoctorTimeZone,
                    }).fullLabel}
                  </p>
                )}
              </div>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--au-text-primary)]">
                    {isPt ? 'Profissional' : 'Profesional'}
                  </span>
                  {!doctorsLoading && doctors.length > 0 && (
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--au-text-muted)]">
                      {formatPlural(
                        locale,
                        doctors.length,
                        isPt
                          ? { one: '{n} disponível', other: '{n} disponíveis' }
                          : { one: '{n} disponible', other: '{n} disponibles' },
                      )}
                    </span>
                  )}
                </div>
                {doctorsLoading ? (
                  <StateFeedback
                    kind="loading"
                    locale={locale}
                    compact
                    title={isPt ? 'Carregando profissionais...' : 'Cargando profesionales...'}
                  />
                ) : doctors.length === 0 ? (
                  <StateFeedback
                    kind="empty"
                    locale={locale}
                    compact
                    title={
                      isPt
                        ? 'Nenhum profissional disponível encontrado.'
                        : 'No se encontraron profesionales disponibles.'
                    }
                  />
                ) : (
                  <div className="max-h-[42dvh] space-y-2 overflow-y-auto pr-1">
                    {sortedDoctors.map((doc) => {
                      const isSelected = selectedDoctorId === doc.id;
                      const isPending =
                        doc.license_number?.startsWith('PENDING') || doc.license_number === 'PENDING';
                      const isDemo = doc.license_number?.includes('DEMO');
                      const isNoAvailability = doc.has_availability === false;
                      const isDisabled = isPending || isDemo || isNoAvailability;
                      const docCurrency = doc.currency ?? patientCurrency;
                      const priceLabel = formatMoneyFromCents(
                        doc.consultation_fee,
                        docCurrency,
                        locale,
                      );

                      return (
                        <button
                          key={doc.id}
                          type="button"
                          disabled={isDisabled}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedDoctorId(doc.id)}
                          className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-1 ${
                            isDisabled
                              ? 'cursor-not-allowed border-[var(--au-disabled-border)] bg-[var(--au-disabled-surface)] text-[var(--au-disabled-text)]'
                              : isSelected
                                ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] shadow-xs'
                                : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-surface)]'
                          }`}
                        >
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full ${
                              isDisabled
                                ? 'bg-slate-200 text-[var(--au-disabled-text)]'
                                : isSelected
                                  ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]'
                                  : 'bg-[var(--au-sky-tint,#e0f2fe)] text-[var(--au-icon-rx,#0ea5e9)]'
                            }`}
                          >
                            {doc.avatar_url ? (
                              <img
                                src={doc.avatar_url}
                                alt={doc.label}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <UserRound className="h-5 w-5" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--au-text-primary)]">
                              {doc.label}
                              {!isPending && !isDemo && (
                                <svg
                                  className="inline-block h-4 w-4 shrink-0 align-middle text-[var(--au-icon-rx,#0ea5e9)]"
                                  viewBox="0 0 24 24"
                                  fill="currentColor"
                                >
                                  <title>
                                    {isPt ? 'Profissional verificado' : 'Profesional verificado'}
                                  </title>
                                  <path d="M23 12l-2.44-2.78.34-3.68-3.61-.82-1.89-3.18L12 3 8.6 1.54 6.71 4.72l-3.61.81.34 3.68L1 12l2.44 2.78-.34 3.69 3.61.82 1.89 3.18L12 21l3.4 1.46 1.89-3.18 3.61-.82-.34-3.68L23 12zm-13 5l-4-4 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                                </svg>
                              )}
                              {!isPending && !isDemo && doc.has_prescription_digital && (
                                <svg
                                  className="inline-block h-4 w-4 shrink-0 align-middle text-[var(--au-icon-orders,#6d28d9)]"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <title>
                                    {isPt
                                      ? 'Habilitado para emitir receitas digitais com assinatura e carimbo digital'
                                      : 'Habilitado para emitir recetas digitales con firma y sello digital'}
                                  </title>
                                  <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                                  <polyline points="14 2 14 8 20 8" />
                                  <line x1="16" y1="13" x2="8" y2="13" />
                                  <line x1="16" y1="17" x2="8" y2="17" />
                                  <line x1="10" y1="9" x2="8" y2="9" />
                                </svg>
                              )}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--au-text-muted)]">
                              {doc.specialty && (
                                <p className="flex items-center gap-1">
                                  <Stethoscope className="h-3 w-3 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                                  {patientSpecialty(doc.specialty, locale)}
                                </p>
                              )}
                              <p className="font-semibold tabular-nums text-[var(--au-text-primary)]">{priceLabel}</p>
                              {isPending && (
                                <BadgeAM variant="danger" size="sm">
                                  {isPt
                                    ? 'Indisponível (Registro pendente)'
                                    : 'Inhabilitado (Matrícula pendiente)'}
                                </BadgeAM>
                              )}
                              {isDemo && (
                                <BadgeAM variant="default" size="sm">
                                  {isPt
                                    ? 'Indisponível (Conta de teste)'
                                    : 'Inhabilitado (Cuenta de prueba)'}
                                </BadgeAM>
                              )}
                              {!isPending && !isDemo && doc.has_availability === false && (
                                <BadgeAM variant="default" size="sm">
                                  {isPt ? 'Sem horários disponíveis' : 'Sin horarios disponibles'}
                                </BadgeAM>
                              )}
                              {!isPending && !isDemo && doc.is_vademecum_validator && (
                                <BadgeAM
                                  variant="primary"
                                  size="sm"
                                  title={
                                    isPt
                                      ? 'Médico ativo na validação por pares do vademécum clínico'
                                      : 'Médico activo en validación por pares del vademécum clínico'
                                  }
                                >
                                  {isPt ? 'Validador do Vademécum' : 'Validador del Vademécum'}
                                </BadgeAM>
                              )}
                            </div>
                            {!isPending && !isDemo && (doc.license_pills?.length ?? 0) > 0 && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {doc.license_pills?.map((pill, idx) => (
                                  <BadgeAM
                                    key={`${pill.country}-${pill.label}-${idx}`}
                                    variant="primary"
                                    size="sm"
                                    title={`${
                                      isPt
                                        ? 'Habilitado para emitir receitas em'
                                        : 'Habilitado para emitir recetas en'
                                    } ${
                                      pill.country === 'BR'
                                        ? 'Brasil (CRM)'
                                        : pill.country === 'UY'
                                          ? isPt
                                            ? 'Uruguai (MSP)'
                                            : 'Uruguay (MSP)'
                                          : 'Argentina (MN/MP)'
                                    }`}
                                  >
                                    {pill.label}
                                  </BadgeAM>
                                ))}
                              </div>
                            )}
                          </div>
                          {isSelected && !isDisabled && (
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]">
                              <Check className="h-3.5 w-3.5" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Week calendar */}
            {selectedDoctorId && (
              <div>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--au-text-primary)]">
                    {isPt ? 'Escolha a data e o horário' : 'Elegí fecha y horario'}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={goToPreviousWeek}
                      disabled={to <= todayKey}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:cursor-not-allowed disabled:border-[var(--au-disabled-border)] disabled:bg-[var(--au-disabled-surface)] disabled:text-[var(--au-disabled-text)]"
                      aria-label={isPt ? 'Semana anterior' : 'Semana anterior'}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[128px] text-center text-xs font-semibold text-[var(--au-text-secondary)]">
                      {weekLabel}
                    </span>
                    <button
                      type="button"
                      onClick={goToNextWeek}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] transition-colors motion-reduce:transition-none hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                      aria-label={isPt ? 'Próxima semana' : 'Semana siguiente'}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {slotsLoading ? (
                  <StateFeedback
                    kind="loading"
                    locale={locale}
                    compact
                    title={isPt ? 'Carregando horários...' : 'Cargando horarios...'}
                  />
                ) : (
                  <>
                    {/* Day pills: AA contrast + explicit states beyond color + keyboard arrow nav + 200% zoom scroll safety */}
                    <div className="overflow-x-auto pb-2">
                      <div
                        role="group"
                        aria-label={isPt ? 'Dias da semana' : 'Días de la semana'}
                        className="grid min-w-[320px] grid-cols-7 gap-1.5"
                      >
                      {days.map((day, idx) => {
                        const { weekday, day: dayNum } = formatDayShort(day, intlLocale);
                        const daySlots = (slotsByDay.get(day) ?? []).filter(
                          (s) => s.is_available && Date.parse(s.start_time) > Date.now(),
                        );
                        const past = isPastDate(day);
                        const hasSlots = daySlots.length > 0;
                        const isUnavailable = past || !hasSlots;
                        const isActive = selectedDay === day;
                        const today = isToday(day);
                        const hasBookedAppointment = appointmentDaysSet.has(day);

                        return (
                          <button
                            key={day}
                            ref={(el) => {
                              dayButtonRefs.current[idx] = el;
                            }}
                            type="button"
                            disabled={isUnavailable}
                            aria-pressed={isActive}
                            aria-current={today ? 'date' : undefined}
                            aria-label={`${weekday} ${dayNum}${today ? (isPt ? ' (Hoje)' : ' (Hoy)') : ''}, ${
                              isUnavailable
                                ? isPt
                                  ? 'Indisponível'
                                  : 'No disponible'
                                : formatPlural(
                                    locale,
                                    daySlots.length,
                                    isPt
                                      ? { one: '{n} horário disponível', other: '{n} horários disponíveis' }
                                      : { one: '{n} horario disponible', other: '{n} horarios disponibles' },
                                  )
                            }${
                              hasBookedAppointment
                                ? isPt
                                  ? ', você já tem consulta neste dia'
                                  : ', ya tenés turno agendado este día'
                                : ''
                            }`}
                            onKeyDown={(event) => handleDayKeyDown(event, idx)}
                            onClick={() => {
                              setSelectedDay(day);
                              setSelectedSlot(null);
                            }}
                            className={`flex min-h-[68px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-2 text-center transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                              isActive
                                ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                                : isUnavailable
                                  ? 'cursor-not-allowed border-dashed border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] text-[var(--au-disabled-text)]'
                                  : today
                                    ? 'border-2 border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)] hover:bg-[var(--au-sky-tint,#e0f2fe)]'
                                    : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-subtle,#f0f9ff)]'
                            }`}
                          >
                            <span className="text-[11px] font-semibold uppercase tracking-wide">
                              {weekday}
                            </span>
                            <span
                              className={`text-base font-bold leading-none ${
                                isUnavailable ? 'line-through' : ''
                              }`}
                            >
                              {dayNum}
                            </span>
                            {today ? (
                              <span
                                className={`mt-0.5 text-[10px] font-bold uppercase ${
                                  isActive
                                    ? 'text-[var(--au-brand-on-primary,#050505)]'
                                    : 'text-[var(--au-text-primary)]'
                                }`}
                              >
                                {isPt ? 'Hoje' : 'Hoy'}
                              </span>
                            ) : isUnavailable ? (
                              <span className="mt-0.5 text-[10px] font-medium" aria-hidden="true">
                                —
                              </span>
                            ) : (
                              <span
                                className={`mt-0.5 text-[10px] font-semibold ${
                                  isActive
                                    ? 'text-[var(--au-brand-on-primary,#050505)]'
                                    : 'text-[var(--au-text-secondary)]'
                                }`}
                              >
                                {daySlots.length}
                              </span>
                            )}
                            {hasBookedAppointment && (
                              <span
                                className={`mt-0.5 inline-flex items-center gap-1 text-[9px] font-bold ${
                                  isActive
                                    ? 'text-[var(--au-brand-on-primary,#050505)]'
                                    : 'text-[var(--au-text-primary)]'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    isActive
                                      ? 'bg-[var(--au-brand-on-primary,#050505)]'
                                      : 'bg-[var(--au-brand-primary,#0ea5e9)]'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>{isPt ? 'Consulta' : 'Turno'}</span>
                              </span>
                            )}
                          </button>
                        );
                      })}
                      </div>
                    </div>

                    {/* Time slots for selected day */}
                    {selectedDay && (activeDaySlots.length > 0 || unavailableDaySlots.length > 0) && (
                      <div className="mt-3">
                        <p className="mb-2 text-xs font-semibold text-[var(--au-text-secondary)]">
                          {formatPlural(
                            locale,
                            activeDaySlots.length,
                            isPt
                              ? { one: '{n} horário disponível', other: '{n} horários disponíveis' }
                              : { one: '{n} horario disponible', other: '{n} horarios disponibles' },
                          )}
                        </p>
                        <div
                          role="group"
                          aria-label={isPt ? 'Horários disponíveis' : 'Horarios disponibles'}
                          className="flex flex-wrap gap-2"
                        >
                          {activeDaySlots.map((slot, slotIdx) => {
                            const isSelected = selectedSlot?.start_time === slot.start_time;
                            return (
                              <button
                                key={slot.start_time}
                                ref={(el) => {
                                  slotButtonRefs.current[slotIdx] = el;
                                }}
                                type="button"
                                aria-pressed={isSelected}
                                onKeyDown={(event) => handleSlotKeyDown(event, slotIdx)}
                                onClick={() => setSelectedSlot(slot)}
                                className={`au-press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                                  isSelected
                                    ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-sm'
                                    : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-text-primary)] hover:border-[var(--au-brand-primary,#0ea5e9)] hover:bg-[var(--au-sky-tint,#e0f2fe)]'
                                }`}
                              >
                                {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                {formatTime(slot.start_time, intlLocale, activeTimeZone)}
                              </button>
                            );
                          })}
                          {unavailableDaySlots.map((slot) => (
                            <button
                              key={`unavailable-${slot.start_time}`}
                              type="button"
                              disabled
                              className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-1.5 rounded-xl border border-dashed border-[var(--au-border-strong)] bg-[var(--au-disabled-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--au-disabled-text)] line-through"
                            >
                              {formatTime(slot.start_time, intlLocale, activeTimeZone)}
                              <span className="sr-only">
                                {isPt ? ' (Indisponível)' : ' (No disponible)'}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {selectedDay && activeDaySlots.length === 0 && (
                      <p className="mt-4 text-center text-sm text-[var(--au-text-muted)]">
                        {isPt ? 'Sem horários disponíveis neste dia.' : 'Sin horarios disponibles este día.'}
                      </p>
                    )}

                    {!selectedDay && (
                      <p className="mt-4 text-center text-sm text-[var(--au-text-muted)]">
                        {isPt
                          ? 'Selecione um dia disponível para ver os horários.'
                          : 'Seleccioná un día disponible para ver horarios.'}
                      </p>
                    )}
                  </>
                )}

                {/* Selected summary */}
                {selectedSlot && selectedSlotSchedule && (
                  <div className="mt-4 flex items-start gap-3 rounded-xl border border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)] p-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]">
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold capitalize text-[var(--au-text-primary)]">
                        {selectedSlotSchedule.relativeDay.label
                          ? `${selectedSlotSchedule.relativeDay.label}, ${selectedSlotSchedule.dateLabel}`
                          : selectedSlotSchedule.dateLabel}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-medium text-[var(--au-text-secondary)]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                          {selectedSlotSchedule.timeLabel} · {selectedSlot.duration_minutes} min
                        </span>
                        <span>({selectedSlotSchedule.timeZoneLabel})</span>
                        {selectedSlot.location ? ` · ${selectedSlot.location}` : ''}
                      </p>
                      {selectedSlotSchedule.doctorTimeLabel && (
                        <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                          {isPt
                            ? `Horário do médico: ${selectedSlotSchedule.doctorTimeLabel}${selectedSlotSchedule.doctorTimeZoneLabel ? ` (${selectedSlotSchedule.doctorTimeZoneLabel})` : ''}`
                            : `Horario del médico: ${selectedSlotSchedule.doctorTimeLabel}${selectedSlotSchedule.doctorTimeZoneLabel ? ` (${selectedSlotSchedule.doctorTimeZoneLabel})` : ''}`}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Policy summary (reschedule & cancellation window) */}
                {selectedSlotPolicy && (
                  <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] p-3.5 text-xs text-[var(--au-text-secondary)]">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-[var(--au-text-primary)]">
                        {isPt
                          ? 'Política de reagendamento e cancelamento'
                          : 'Política de reprogramación y cancelación'}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{selectedSlotPolicy.summaryText}</p>
                      <p className="mt-0.5 text-[var(--au-text-muted)]">{selectedSlotPolicy.consequenceText}</p>
                    </div>
                  </div>
                )}

                {/* Payment summary (create mode only) */}
                {!isRescheduleMode && selectedSlot && selectedDoctor && (
                  <div className="mt-3 overflow-hidden rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-[var(--au-elevation-card)]">
                    <div className="flex items-start gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)] ring-1 ring-[var(--au-sky-border,#bae6fd)]">
                        <CreditCard className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--au-text-muted)]">
                              {isPt ? 'Pagamento seguro' : 'Pago seguro'}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-[var(--au-text-primary)]">
                              Consulta AutaMedica
                            </p>
                          </div>
                          <p className="rounded-full bg-[var(--au-brand-primary,#0ea5e9)] px-3 py-1 text-sm font-bold tabular-nums text-[var(--au-brand-on-primary,#050505)]">
                            {formatMoneyFromCents(
                              selectedDoctor.consultation_fee,
                              selectedDoctorCurrency,
                              locale,
                            )}
                          </p>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[var(--au-text-secondary)]">
                          {isPt
                            ? 'Você confirma a consulta ao concluir o pagamento. A revisão de encerramento já está incluída.'
                            : 'Confirmás el turno al completar el pago. La revisión de cierre ya está incluida.'}
                        </p>
                        <div className="mt-2.5 space-y-1 rounded-xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-surface)] px-3 py-2 text-xs">
                          <div className="flex items-center justify-between gap-2 text-[var(--au-text-secondary)]">
                            <span>{isPt ? 'Valor da consulta' : 'Valor de la consulta'}</span>
                            <span className="font-semibold tabular-nums text-[var(--au-text-primary)]">
                              {formatMoneyFromCents(
                                selectedDoctor.consultation_fee,
                                selectedDoctorCurrency,
                                locale,
                              )}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[var(--au-text-secondary)]">
                            <span>{isPt ? 'Revisão de encerramento' : 'Revisión de cierre'}</span>
                            <span className="font-semibold text-[var(--au-text-primary)]">
                              {isPt ? 'Incluída' : 'Incluida'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2 border-t border-[var(--au-sky-border,#bae6fd)] pt-1 font-bold text-[var(--au-text-primary)]">
                            <span>{isPt ? 'Total a pagar' : 'Total a pagar'}</span>
                            <span className="tabular-nums">
                              {formatMoneyFromCents(
                                selectedDoctor.consultation_fee,
                                selectedDoctorCurrency,
                                locale,
                              )}
                            </span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs font-medium text-[var(--au-text-secondary)]">
                          {isPt
                            ? 'Mesmo valor e moeda na cobrança, sem conversão automática.'
                            : 'Mismo valor y moneda en el cobro, sin conversión automática.'}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium text-[var(--au-text-secondary)]">
                          <BadgeAM variant="success" size="sm">
                            <ShieldCheck className="h-3.5 w-3.5 text-[var(--au-icon-success,#00a846)]" aria-hidden="true" />
                            {isPt ? 'Revisão de encerramento incluída' : 'Revisión de cierre incluida'}
                          </BadgeAM>
                          <BadgeAM variant="primary" size="sm">
                            {isPt
                              ? 'Cartão, saldo em conta ou meios disponíveis'
                              : 'Tarjeta, dinero en cuenta o medios disponibles'}
                          </BadgeAM>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Type + Reason (create mode, after slot selected) */}
            {!isRescheduleMode && selectedSlot && (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold text-[var(--au-text-primary)]">
                    {isPt ? 'Tipo de consulta' : 'Tipo de consulta'}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {APPOINTMENT_TYPES.map((t) => {
                      const isSelected = appointmentType === t.value;
                      const TIcon = t.icon;
                      return (
                        <button
                          key={t.value}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setAppointmentType(t.value)}
                          className={`flex min-h-[48px] items-center gap-2.5 rounded-xl border-2 p-3 text-left transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] ${
                            isSelected
                              ? 'border-[var(--au-brand-primary,#0ea5e9)] bg-[var(--au-sky-subtle,#f0f9ff)]'
                              : 'border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] hover:border-[var(--au-brand-primary,#0ea5e9)]'
                          }`}
                        >
                          <TIcon
                            className={`h-4 w-4 shrink-0 ${
                              isSelected ? 'text-[var(--au-icon-rx,#0ea5e9)]' : 'text-[var(--au-text-muted)]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--au-text-primary)]">
                              {isPt ? t.labelPt : t.label}
                            </p>
                            <p className="truncate text-[11px] text-[var(--au-text-muted)]">
                              {isPt ? t.descPt : t.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <InputAM
                  id="appointment-reason"
                  type="text"
                  locale={locale}
                  label={isPt ? 'Motivo' : 'Motivo'}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    isPt
                      ? 'Ex: Consulta geral, dor de cabeça...'
                      : 'Ej: Consulta general, dolor de cabeza...'
                  }
                />

                <div>
                  <label
                    htmlFor="appointment-notes"
                    className="mb-1.5 block text-sm font-medium text-[var(--au-text-primary)]"
                  >
                    <MessageSquare className="mr-1 inline h-3.5 w-3.5 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    {isPt ? 'Observações' : 'Notas'}{' '}
                    <span className="font-normal text-[var(--au-text-muted)]">
                      ({isPt ? 'opcional' : 'opcional'})
                    </span>
                  </label>
                  <textarea
                    id="appointment-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    placeholder={
                      isPt
                        ? 'Informações adicionais para o médico...'
                        : 'Información adicional para el médico...'
                    }
                    className="w-full resize-none rounded-xl border border-[var(--au-border-interactive)] bg-[var(--au-bg)] px-3.5 py-2.5 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-colors motion-reduce:transition-none focus:border-[var(--au-focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--au-focus-ring)]/25"
                  />
                </div>
              </>
            )}

            {submitError && (
              <MotionFeedbackContainer
                role="alert"
                ariaLive="assertive"
                className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-3 text-sm font-medium text-[var(--au-danger-text)]"
              >
                {submitError}
              </MotionFeedbackContainer>
            )}
          </div>

          {/* Footer — Figma Elevation/StickyBar */}
          <div className="sticky bottom-0 grid grid-cols-2 gap-3 border-t border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-5 shadow-[var(--au-elevation-sticky)]">
            <ButtonAM
              type="button"
              variant="secondary"
              fullWidth
              onClick={onClose}
              disabled={loading}
            >
              Cancelar
            </ButtonAM>
            <ButtonAM
              type="submit"
              variant="primary"
              fullWidth
              locale={locale}
              loading={loading}
              loadingLabel={
                isRescheduleMode
                  ? isPt
                    ? 'Salvando novo horário...'
                    : 'Guardando nuevo horario...'
                  : isPt
                    ? 'Abrindo pagamento...'
                    : 'Abriendo checkout...'
              }
              disabled={loading || !selectedSlot || !selectedDoctorId}
              className="rounded-full"
            >
              {isRescheduleMode
                ? isPt
                  ? 'Confirmar novo horário'
                  : 'Confirmar nuevo horario'
                : isPt
                  ? 'Continuar para pagamento'
                  : 'Continuar al pago'}
            </ButtonAM>
          </div>
        </form>
      </div>
    </div>
  );
}
