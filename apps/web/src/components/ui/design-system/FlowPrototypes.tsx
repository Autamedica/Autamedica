'use client';

import { useState } from 'react';
import type { FormEvent, JSX, KeyboardEvent } from 'react';
import {
  Building2,
  Calendar,
  FileText,
  Mic,
  MicOff,
  PhoneOff,
  Pill,
  Stethoscope,
  User,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import { getI18n, type Locale } from '@/i18n/index';
import {
  formatLocalCurrency,
  formatLocalDate,
  formatPlural,
} from '@/i18n/formatters';
import { BadgeAM } from '../BadgeAM';
import { ButtonAM } from '../ButtonAM';
import { InputAM } from '../InputAM';
import { StateFeedback } from '../StateFeedback';
import { MotionStatePanel } from '../motion/MotionPrimitives';

export type PrototypeFlowId = 'auth' | 'patient' | 'doctor' | 'videocall';
type RoleKey = 'patient' | 'doctor' | 'pharmacist' | 'company_admin';

const FLOW_ORDER: readonly PrototypeFlowId[] = [
  'auth',
  'patient',
  'doctor',
  'videocall',
];

const SLOTS = ['10:30', '11:15', '15:00', '17:30'] as const;

export interface FlowPrototypesProps {
  locale: Locale;
  initialFlow?: PrototypeFlowId;
}

export function FlowPrototypes({
  locale,
  initialFlow = 'auth',
}: FlowPrototypesProps): JSX.Element {
  const { dict } = getI18n(locale);
  const ds = dict.ui.designSystem;
  const proto = ds.prototypes;

  const [activeFlow, setActiveFlow] = useState<PrototypeFlowId>(initialFlow);

  // Flow A — Auth & Role access state
  const [selectedRole, setSelectedRole] = useState<RoleKey>('patient');
  const [authEmail, setAuthEmail] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitted, setAuthSubmitted] = useState(false);

  // Flow B — Patient booking state
  const [consultationCount, setConsultationCount] = useState(1);
  const [selectedSlot, setSelectedSlot] = useState<string>(SLOTS[0]);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);

  // Flow C — Doctor guard & quick prescription state
  const [medication, setMedication] = useState('');
  const [dosage, setDosage] = useState('');
  const [rxError, setRxError] = useState<string | null>(null);
  const [rxIssued, setRxIssued] = useState(false);

  // Flow D — Video call dark surface state
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [callOffline, setCallOffline] = useState(false);
  const [callEnded, setCallEnded] = useState(false);

  const handleFlowTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % FLOW_ORDER.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + FLOW_ORDER.length) % FLOW_ORDER.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = FLOW_ORDER.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      const nextFlow = FLOW_ORDER[nextIndex];
      setActiveFlow(nextFlow);
      document.getElementById(`ds-proto-tab-${nextFlow}`)?.focus();
    }
  };

  const handleAuthSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = authEmail.trim();
    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!emailValid) {
      setAuthError(proto.authEmailError);
      setAuthSubmitted(false);
      return;
    }
    setAuthError(null);
    setAuthSubmitted(true);
  };

  const handleRxSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (medication.trim().length < 3 || dosage.trim().length < 4) {
      setRxError(proto.doctorValidationError);
      setRxIssued(false);
      return;
    }
    setRxError(null);
    setRxIssued(true);
  };

  const roleItems: Array<{ key: RoleKey; icon: JSX.Element }> = [
    { key: 'patient', icon: <User className="h-4 w-4" aria-hidden="true" /> },
    { key: 'doctor', icon: <Stethoscope className="h-4 w-4" aria-hidden="true" /> },
    { key: 'pharmacist', icon: <Pill className="h-4 w-4" aria-hidden="true" /> },
    { key: 'company_admin', icon: <Building2 className="h-4 w-4" aria-hidden="true" /> },
  ];

  const consultationCountLabel = formatPlural(locale, consultationCount, {
    zero: proto.patientCountZero,
    one: proto.patientCountOne,
    other: proto.patientCountOther,
  });

  const formattedFee = formatLocalCurrency(locale, locale === 'pt' ? 79 : 25000);
  const formattedDate = formatLocalDate(locale, '2026-12-19T14:00:00Z');

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label={ds.sections.prototypesTitle}
        className="flex flex-wrap gap-2"
      >
        {FLOW_ORDER.map((flowId, index) => {
          const isSelected = activeFlow === flowId;
          return (
            <button
              key={flowId}
              id={`ds-proto-tab-${flowId}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`ds-proto-panel-${flowId}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveFlow(flowId)}
              onKeyDown={(event) => handleFlowTabKeyDown(event, index)}
              className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                isSelected
                  ? 'border-[var(--au-accent-text)] bg-[var(--au-accent-text)] text-white'
                  : 'border-[var(--au-border-strong)] bg-[var(--au-bg)] text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)]'
              }`}
            >
              {ds.prototypeTabs[flowId]}
            </button>
          );
        })}
      </div>

      {/* Flow A: Auth & Role Access */}
      {activeFlow === 'auth' && (
        <MotionStatePanel
          stateKey="auth"
          id="ds-proto-panel-auth"
          role="tabpanel"
          ariaLabelledBy="ds-proto-tab-auth"
          className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-5 sm:p-6"
        >
          <div className="mb-4">
            <h3 className="text-lg font-bold text-[var(--au-text-primary)]">
              {proto.authTitle}
            </h3>
            <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
              {proto.authSubtitle}
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label={dict.auth.chooseProfile}
            className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            {roleItems.map(({ key, icon }) => {
              const roleCopy = dict.roles[key];
              const isSelected = selectedRole === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    setSelectedRole(key);
                    setAuthSubmitted(false);
                  }}
                  className={`flex min-h-[56px] items-start gap-3 rounded-xl border p-3.5 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                    isSelected
                      ? 'border-[var(--au-accent-text)] bg-[var(--au-info-surface)]'
                      : 'border-[var(--au-border-strong)] bg-[var(--au-surface)] hover:bg-[var(--au-surface-hover)]'
                  }`}
                >
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--au-bg)] text-[var(--au-info-text)] border border-[var(--au-border)]">
                    {icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[var(--au-text-primary)]">
                      {roleCopy.label}
                    </span>
                    <span className="block text-xs text-[var(--au-text-secondary)]">
                      {roleCopy.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleAuthSubmit} noValidate className="space-y-4">
            <InputAM
              locale={locale}
              type="email"
              required
              label={dict.ui.forms.emailLabel}
              placeholder={dict.ui.forms.emailPlaceholder}
              hint={dict.ui.forms.emailHint}
              value={authEmail}
              error={authError ?? undefined}
              success={authSubmitted ? proto.authSuccess : undefined}
              onChange={(event) => {
                setAuthEmail(event.target.value);
                if (authError) setAuthError(null);
              }}
            />

            <div className="flex flex-wrap items-center gap-3">
              <ButtonAM type="submit" locale={locale}>
                {proto.authContinue} · {dict.roles[selectedRole].shortLabel}
              </ButtonAM>
              {authSubmitted && (
                <BadgeAM variant="success" dot>
                  {dict.roles[selectedRole].title}
                </BadgeAM>
              )}
            </div>
          </form>
        </MotionStatePanel>
      )}

      {/* Flow B: Patient Booking */}
      {activeFlow === 'patient' && (
        <MotionStatePanel
          stateKey="patient"
          id="ds-proto-panel-patient"
          role="tabpanel"
          ariaLabelledBy="ds-proto-tab-patient"
          className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-5 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-[var(--au-text-primary)]">
                {proto.patientTitle}
              </h3>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {proto.patientSubtitle}
              </p>
            </div>
            <BadgeAM variant="primary" dot>
              {consultationCountLabel}
            </BadgeAM>
          </div>

          <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                {proto.patientSpecialtyLabel}
              </p>
              <p className="mt-1 text-base font-bold text-[var(--au-text-primary)]">
                {dict.landing.doctorDirectory.doctors[0].specialty}
              </p>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--au-text-secondary)]">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{formattedDate}</span>
              </p>
            </div>
            <div className="rounded-xl border border-[var(--au-border)] bg-[var(--au-surface)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-muted)]">
                {proto.patientFeeLabel}
              </p>
              <p className="mt-1 text-xl font-bold text-[var(--au-text-primary)]">
                {formattedFee}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <ButtonAM
                  size="sm"
                  variant="secondary"
                  locale={locale}
                  onClick={() =>
                    setConsultationCount((prev) => Math.max(0, prev - 1))
                  }
                >
                  −1
                </ButtonAM>
                <ButtonAM
                  size="sm"
                  variant="secondary"
                  locale={locale}
                  onClick={() => setConsultationCount((prev) => prev + 1)}
                >
                  +1
                </ButtonAM>
              </div>
            </div>
          </div>

          <fieldset className="mb-5">
            <legend className="mb-2 text-sm font-semibold text-[var(--au-text-primary)]">
              {proto.patientSlotLabel}
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SLOTS.map((slot) => {
                const isSelected = selectedSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedSlot(slot);
                      setBookingConfirmed(false);
                    }}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'border-[var(--au-accent-text)] bg-[var(--au-accent-text)] text-white'
                        : 'border-[var(--au-border-strong)] bg-[var(--au-surface)] text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)]'
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {bookingConfirmed ? (
            <StateFeedback
              kind="success"
              locale={locale}
              compact
              title={dict.ui.states.successTitle}
              description={`${proto.patientConfirmed} (${formattedDate} · ${selectedSlot})`}
              action={{
                label: dict.ui.forms.reset,
                onClick: () => setBookingConfirmed(false),
              }}
            />
          ) : (
            <ButtonAM
              locale={locale}
              onClick={() => {
                setBookingConfirmed(true);
                setConsultationCount((prev) => prev + 1);
              }}
            >
              {proto.patientConfirmCta} ({selectedSlot})
            </ButtonAM>
          )}
        </MotionStatePanel>
      )}

      {/* Flow C: Doctor Guard & Prescription */}
      {activeFlow === 'doctor' && (
        <MotionStatePanel
          stateKey="doctor"
          id="ds-proto-panel-doctor"
          role="tabpanel"
          ariaLabelledBy="ds-proto-tab-doctor"
          className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-5 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[var(--au-text-primary)]">
                {proto.doctorTitle}
              </h3>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {proto.doctorSubtitle}
              </p>
            </div>
            <BadgeAM variant="primary" dot>
              {dict.roles.doctor.title}
            </BadgeAM>
          </div>

          <form onSubmit={handleRxSubmit} noValidate className="space-y-4">
            <InputAM
              locale={locale}
              required
              label={proto.doctorMedicationLabel}
              placeholder={proto.doctorMedicationPlaceholder}
              value={medication}
              error={rxError && medication.trim().length < 3 ? rxError : undefined}
              onChange={(event) => {
                setMedication(event.target.value);
                if (rxError) setRxError(null);
              }}
            />

            <InputAM
              locale={locale}
              required
              label={proto.doctorDosageLabel}
              placeholder={proto.doctorDosagePlaceholder}
              value={dosage}
              error={rxError && dosage.trim().length < 4 ? rxError : undefined}
              onChange={(event) => {
                setDosage(event.target.value);
                if (rxError) setRxError(null);
              }}
            />

            <div className="flex flex-wrap items-center gap-3">
              <ButtonAM
                type="submit"
                locale={locale}
                icon={<FileText className="h-4 w-4" />}
              >
                {proto.doctorIssueCta}
              </ButtonAM>
              <ButtonAM
                type="button"
                variant="secondary"
                locale={locale}
                onClick={() => {
                  setMedication('');
                  setDosage('');
                  setRxError(null);
                  setRxIssued(false);
                }}
              >
                {dict.ui.forms.reset}
              </ButtonAM>
            </div>
          </form>

          {rxIssued && (
            <div className="mt-4">
              <StateFeedback
                kind="success"
                locale={locale}
                compact
                title={dict.ui.states.successTitle}
                description={proto.doctorIssuedSuccess}
              />
            </div>
          )}
        </MotionStatePanel>
      )}

      {/* Flow D: Telemedicine Clinical Dark Surface */}
      {activeFlow === 'videocall' && (
        <MotionStatePanel
          stateKey="videocall"
          id="ds-proto-panel-videocall"
          role="tabpanel"
          ariaLabelledBy="ds-proto-tab-videocall"
          theme="dark"
          className="rounded-2xl border border-[var(--au-border-strong)] bg-[var(--au-bg)] p-5 text-[var(--au-text-primary)] sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold text-[var(--au-text-primary)]">
                {proto.videoTitle}
              </h3>
              <p className="mt-1 text-sm text-[var(--au-text-secondary)]">
                {proto.videoSubtitle}
              </p>
            </div>
            <ButtonAM
              size="sm"
              variant="secondary"
              locale={locale}
              icon={<WifiOff className="h-4 w-4" />}
              onClick={() => setCallOffline((prev) => !prev)}
            >
              {proto.videoToggleOffline}
            </ButtonAM>
          </div>

          {callOffline && (
            <div className="mb-4">
              <StateFeedback
                kind="offline"
                locale={locale}
                compact
                action={{
                  label: dict.ui.states.retry,
                  onClick: () => setCallOffline(false),
                }}
              />
            </div>
          )}

          {callEnded ? (
            <StateFeedback
              kind="success"
              locale={locale}
              compact
              title={dict.ui.states.successTitle}
              description={proto.videoEndedNotice}
              action={{
                label: proto.videoRestart,
                onClick: () => setCallEnded(false),
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-between gap-6 rounded-2xl border border-[var(--au-border)] bg-[var(--au-surface)] p-6">
              <div className="flex items-center gap-3 self-start">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--au-text-secondary)]">
                  {dict.common.secureConnection}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  aria-pressed={micMuted}
                  onClick={() => setMicMuted((prev) => !prev)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--au-border-interactive)] bg-[var(--au-bg)] px-4 text-sm font-semibold text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  {micMuted ? (
                    <MicOff className="h-4 w-4 text-red-400" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  )}
                  <span>{micMuted ? proto.videoMicOff : proto.videoMicOn}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={camOff}
                  onClick={() => setCamOff((prev) => !prev)}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-[var(--au-border-interactive)] bg-[var(--au-bg)] px-4 text-sm font-semibold text-[var(--au-text-primary)] hover:bg-[var(--au-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  {camOff ? (
                    <VideoOff className="h-4 w-4 text-red-400" aria-hidden="true" />
                  ) : (
                    <Video className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  )}
                  <span>{camOff ? proto.videoCamOff : proto.videoCamOn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCallEnded(true)}
                  className="inline-flex min-h-[56px] items-center gap-2 rounded-full bg-red-600 px-6 text-sm font-bold text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  <PhoneOff className="h-5 w-5" aria-hidden="true" />
                  <span>{proto.videoEndCall}</span>
                </button>
              </div>
            </div>
          )}
        </MotionStatePanel>
      )}
    </div>
  );
}
