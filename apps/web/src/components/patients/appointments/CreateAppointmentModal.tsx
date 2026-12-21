'use client';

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
import type { CreateAppointmentModalProps, DoctorOption, SlotData } from './appointment-modal.types';
import {
  APPOINTMENT_TYPES,
  formatDayShort,
  formatTime,
  getDaysInRange,
  getWeekRange,
  toLocalYmd,
} from './appointment-booking-utils';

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
    if (!selectedSlot || !selectedDoctorId) return;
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
      setSubmitError(
        error instanceof Error && error.message
          ? error.message
          : isPt
            ? 'Não foi possível salvar o horário. Tente novamente.'
            : 'No pudimos guardar el turno. Intentá nuevamente.',
      );
    } finally {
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 backdrop-blur-xs sm:items-center sm:p-4"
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
        className="flex max-h-[95dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-sky-100 bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-sky-100 bg-white px-5 py-4">
          <div>
            <h2 id="modal-title" className="text-lg font-bold text-[#050505]">
              {isRescheduleMode
                ? isPt
                  ? 'Reagendar consulta'
                  : 'Reprogramar cita'
                : isPt
                  ? 'Nova consulta'
                  : 'Nueva cita'}
            </h2>
            {selectedDoctorName && (
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                {isPt ? `com ${selectedDoctorName}` : `con ${selectedDoctorName}`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar' : 'Cerrar'}
            disabled={loading}
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-600 transition-colors hover:bg-sky-50 hover:text-[#0369A1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Timezone context strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-100 bg-[#F8FBFF] px-5 py-2.5 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Globe className="h-3.5 w-3.5 text-[#0369A1]" aria-hidden="true" />
            {isPt ? `Fuso horário exibido: ${timeZoneTag}` : `Huso horario mostrado: ${timeZoneTag}`}
          </span>
          <a
            href="/patients/profile#regional-preferences"
            className="font-semibold text-[#0369A1] underline decoration-sky-300 underline-offset-2 hover:text-[#075985]"
          >
            {isPt ? 'Alterar' : 'Cambiar'}
          </a>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
          <div className="space-y-6 p-5">
            {/* Doctor selection (locked during reschedule) */}
            {isRescheduleMode ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0369A1]">
                  {isPt ? 'Profissional da consulta' : 'Profesional del turno'}
                </p>
                <p className="mt-1 text-sm font-semibold text-[#050505]">
                  {selectedDoctorName || (isPt ? 'Profissional atribuído' : 'Profesional asignado')}
                </p>
                {rescheduleAppointment?.start_time && (
                  <p className="mt-1 text-xs text-slate-700">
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
                  <span className="text-sm font-semibold text-slate-800">
                    {isPt ? 'Profissional' : 'Profesional'}
                  </span>
                  {!doctorsLoading && doctors.length > 0 && (
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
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
                  <div className="flex items-center gap-2 py-3 text-sm text-slate-600">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-sky-200 border-t-[#0369A1]" />
                    {isPt ? 'Carregando profissionais...' : 'Cargando profesionales...'}
                  </div>
                ) : doctors.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-8 text-center">
                    <UserRound className="mx-auto mb-2 h-8 w-8 text-sky-400" />
                    <p className="text-sm text-slate-600">
                      {isPt
                        ? 'Nenhum profissional disponível encontrado.'
                        : 'No se encontraron profesionales disponibles.'}
                    </p>
                  </div>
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
                          className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-1 ${
                            isDisabled
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600'
                              : isSelected
                                ? 'border-[#0369A1] bg-sky-50/80 shadow-xs'
                                : 'border-sky-100 bg-white hover:border-sky-300 hover:bg-sky-50/40'
                          }`}
                        >
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full ${
                              isDisabled
                                ? 'bg-slate-200 text-slate-600'
                                : isSelected
                                  ? 'bg-[#0369A1] text-white'
                                  : 'bg-sky-100 text-[#0369A1]'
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
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-[#050505]">
                              {doc.label}
                              {!isPending && !isDemo && (
                                <svg
                                  className="inline-block h-4 w-4 shrink-0 align-middle text-[#0369A1]"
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
                                  className="inline-block h-4 w-4 shrink-0 align-middle text-[#0284C7]"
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
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                              {doc.specialty && (
                                <p className="flex items-center gap-1">
                                  <Stethoscope className="h-3 w-3 text-[#0369A1]" />
                                  {doc.specialty}
                                </p>
                              )}
                              <p className="font-semibold text-[#050505]">{priceLabel}</p>
                              {isPending && (
                                <span className="rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                                  {isPt
                                    ? 'Indisponível (Registro pendente)'
                                    : 'Inhabilitado (Matrícula pendiente)'}
                                </span>
                              )}
                              {isDemo && (
                                <span className="rounded-full border border-slate-300 bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                  {isPt
                                    ? 'Indisponível (Conta de teste)'
                                    : 'Inhabilitado (Cuenta de prueba)'}
                                </span>
                              )}
                              {!isPending && !isDemo && doc.has_availability === false && (
                                <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                  {isPt ? 'Sem horários disponíveis' : 'Sin horarios disponibles'}
                                </span>
                              )}
                              {!isPending && !isDemo && doc.is_vademecum_validator && (
                                <span
                                  className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]"
                                  title={
                                    isPt
                                      ? 'Médico ativo na validação por pares do vademécum clínico'
                                      : 'Médico activo en validación por pares del vademécum clínico'
                                  }
                                >
                                  {isPt ? 'Validador do Vademécum' : 'Validador del Vademécum'}
                                </span>
                              )}
                            </div>
                            {!isPending && !isDemo && (doc.license_pills?.length ?? 0) > 0 && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {doc.license_pills?.map((pill, idx) => (
                                  <span
                                    key={`${pill.country}-${pill.label}-${idx}`}
                                    className="inline-flex items-center gap-1 rounded border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#075985]"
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
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          {isSelected && !isDisabled && (
                            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0369A1] text-white">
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
                  <p className="text-sm font-semibold text-slate-800">
                    {isPt ? 'Escolha a data e o horário' : 'Elegí fecha y horario'}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={goToPreviousWeek}
                      disabled={to <= todayKey}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-white text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:cursor-not-allowed disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
                      aria-label={isPt ? 'Semana anterior' : 'Semana anterior'}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-[128px] text-center text-xs font-semibold text-slate-700">
                      {weekLabel}
                    </span>
                    <button
                      type="button"
                      onClick={goToNextWeek}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-white text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
                      aria-label={isPt ? 'Próxima semana' : 'Semana siguiente'}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {slotsLoading ? (
                  <div className="flex items-center justify-center py-10 text-sm text-slate-600">
                    <div className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-sky-200 border-t-[#0369A1]" />
                    {isPt ? 'Carregando horários...' : 'Cargando horarios...'}
                  </div>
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
                            }`}
                            onKeyDown={(event) => handleDayKeyDown(event, idx)}
                            onClick={() => {
                              setSelectedDay(day);
                              setSelectedSlot(null);
                            }}
                            className={`flex min-h-[68px] flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-2 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 ${
                              isActive
                                ? 'border-[#0369A1] bg-[#0369A1] text-white shadow-sm'
                                : isUnavailable
                                  ? 'cursor-not-allowed border-dashed border-slate-400 bg-slate-100 text-slate-600'
                                  : today
                                    ? 'border-2 border-[#0369A1] bg-sky-50 text-[#0369A1] hover:bg-sky-100'
                                    : 'border-sky-200 bg-white text-slate-800 hover:border-[#0369A1] hover:bg-sky-50'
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
                                  isActive ? 'text-sky-100' : 'text-[#0369A1]'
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
                                  isActive ? 'text-sky-100' : 'text-[#0369A1]'
                                }`}
                              >
                                {daySlots.length}
                              </span>
                            )}
                          </button>
                        );
                      })}
                      </div>
                    </div>

                    {/* Time slots for selected day */}
                    {selectedDay && activeDaySlots.length > 0 && (
                      <div className="mt-3">
                        <p className="mb-2 text-xs font-semibold text-slate-700">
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
                                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 ${
                                  isSelected
                                    ? 'border-[#0369A1] bg-[#0369A1] text-white shadow-sm'
                                    : 'border-sky-200 bg-sky-50/70 text-[#075985] hover:border-[#0369A1] hover:bg-sky-100'
                                }`}
                              >
                                {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                {formatTime(slot.start_time, intlLocale, activeTimeZone)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedDay && activeDaySlots.length === 0 && (
                      <p className="mt-4 text-center text-sm text-slate-600">
                        {isPt ? 'Sem horários disponíveis neste dia.' : 'Sin horarios disponibles este día.'}
                      </p>
                    )}

                    {!selectedDay && (
                      <p className="mt-4 text-center text-sm text-slate-600">
                        {isPt
                          ? 'Selecione um dia disponível para ver os horários.'
                          : 'Seleccioná un día disponible para ver horarios.'}
                      </p>
                    )}
                  </>
                )}

                {/* Selected summary */}
                {selectedSlot && selectedSlotSchedule && (
                  <div className="mt-4 flex items-start gap-3 rounded-xl border border-sky-300 bg-sky-50 p-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0369A1] text-white">
                      <Check className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[#050505] capitalize">
                        {selectedSlotSchedule.relativeDay.label
                          ? `${selectedSlotSchedule.relativeDay.label}, ${selectedSlotSchedule.dateLabel}`
                          : selectedSlotSchedule.dateLabel}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-medium text-[#075985]">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {selectedSlotSchedule.timeLabel} · {selectedSlot.duration_minutes} min
                        </span>
                        <span>({selectedSlotSchedule.timeZoneLabel})</span>
                        {selectedSlot.location ? ` · ${selectedSlot.location}` : ''}
                      </p>
                      {selectedSlotSchedule.doctorTimeLabel && (
                        <p className="mt-1 text-xs text-slate-700">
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
                  <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-[#F8FBFF] p-3.5 text-xs text-slate-700">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0369A1]" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-[#050505]">
                        {isPt
                          ? 'Política de reagendamento e cancelamento'
                          : 'Política de reprogramación y cancelación'}
                      </p>
                      <p className="mt-0.5 leading-relaxed">{selectedSlotPolicy.summaryText}</p>
                      <p className="mt-0.5 text-slate-600">{selectedSlotPolicy.consequenceText}</p>
                    </div>
                  </div>
                )}

                {/* Payment summary (create mode only) */}
                {!isRescheduleMode && selectedSlot && selectedDoctor && (
                  <div className="mt-3 overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-xs">
                    <div className="flex items-start gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0369A1] ring-1 ring-sky-200">
                        <CreditCard className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#0369A1]">
                              {isPt ? 'Pagamento seguro' : 'Pago seguro'}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-[#050505]">
                              Consulta AutaMedica
                            </p>
                          </div>
                          <p className="rounded-full bg-[#0369A1] px-3 py-1 text-sm font-bold text-white">
                            {formatMoneyFromCents(
                              selectedDoctor.consultation_fee,
                              selectedDoctorCurrency,
                              locale,
                            )}
                          </p>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">
                          {isPt
                            ? 'Você confirma a consulta ao concluir o pagamento. A revisão de encerramento já está incluída.'
                            : 'Confirmás el turno al completar el pago. La revisión de cierre ya está incluida.'}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-medium text-slate-700">
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[#075985]">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#0369A1]" />
                            {isPt ? 'Revisão de encerramento incluída' : 'Revisión de cierre incluida'}
                          </span>
                          <span className="rounded-full border border-sky-200 bg-[#F8FBFF] px-2.5 py-1">
                            {isPt
                              ? 'Cartão, saldo em conta ou meios disponíveis'
                              : 'Tarjeta, dinero en cuenta o medios disponibles'}
                          </span>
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
                  <p className="mb-2 text-sm font-semibold text-slate-800">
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
                          className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border-2 p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] ${
                            isSelected
                              ? 'border-[#0369A1] bg-sky-50'
                              : 'border-sky-100 bg-white hover:border-sky-300'
                          }`}
                        >
                          <TIcon
                            className={`h-4 w-4 shrink-0 ${
                              isSelected ? 'text-[#0369A1]' : 'text-slate-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#050505]">
                              {isPt ? t.labelPt : t.label}
                            </p>
                            <p className="truncate text-[11px] text-slate-600">
                              {isPt ? t.descPt : t.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="appointment-reason"
                    className="mb-2 block text-sm font-semibold text-slate-800"
                  >
                    {isPt ? 'Motivo' : 'Motivo'}
                  </label>
                  <input
                    id="appointment-reason"
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder={
                      isPt
                        ? 'Ex: Consulta geral, dor de cabeça...'
                        : 'Ej: Consulta general, dolor de cabeza...'
                    }
                    className="w-full rounded-xl border-2 border-sky-200 px-4 py-2.5 text-sm text-[#050505] placeholder:text-slate-500 transition-colors focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="appointment-notes"
                    className="mb-2 block text-sm font-semibold text-slate-800"
                  >
                    <MessageSquare className="mr-1 inline h-3.5 w-3.5 text-[#0369A1]" />
                    {isPt ? 'Observações' : 'Notas'}{' '}
                    <span className="font-normal text-slate-600">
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
                    className="w-full resize-none rounded-xl border-2 border-sky-200 px-4 py-2.5 text-sm text-[#050505] placeholder:text-slate-500 transition-colors focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20"
                  />
                </div>
              </>
            )}

            {submitError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800"
              >
                {submitError}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 flex gap-3 border-t border-sky-100 bg-white p-5">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 min-h-[44px] rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !selectedSlot || !selectedDoctorId}
              className="flex-1 min-h-[44px] rounded-full bg-[#0369A1] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
            >
              {loading
                ? isRescheduleMode
                  ? isPt
                    ? 'Salvando novo horário...'
                    : 'Guardando nuevo horario...'
                  : isPt
                    ? 'Abrindo pagamento...'
                    : 'Abriendo checkout...'
                : isRescheduleMode
                  ? isPt
                    ? 'Confirmar novo horário'
                    : 'Confirmar nuevo horario'
                  : isPt
                    ? 'Continuar para pagamento'
                    : 'Continuar al pago'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
