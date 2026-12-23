'use client'

import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Timer,
} from 'lucide-react'
import { psychiatryPhaseOrder } from '@/lib/patients/data/psychiatry-intake-steps'
import { STEP_TO_SEGMENT } from '@/lib/patients/usecases/psychiatry-intake-flow.usecase'
import { usePsychiatryIntakeFlow } from '@/hooks/patients/usePsychiatryIntakeFlow'
import { AnamnesisField as FieldRenderer } from '@/components/patients/anamnesis/AnamnesisField'
import { VoiceAnamnesis } from '@/components/patients/anamnesis/VoiceAnamnesis'
import { ClinicalFieldWrapper } from '@/components/patients/intake/ClinicalFieldWrapper'
import { PsychiatryCompletedView } from '@/components/patients/intake/PsychiatryCompletedView'
import { SafetyGuidance } from '@/components/patients/intake/SafetyGuidance'
import { PermissionError, PortalPermission } from '@/components/patients/PortalPermission'
import { usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy'
import { needsImmediateGuidance, patientTriage } from '@/lib/patients/clinical-state/safety-guidance'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import type { AnamnesisField, AnamnesisFieldValue } from '@/lib/patients/types/anamnesis'
import type { SegmentKey } from '@/lib/patients/clinical-state/types'

type PsychiatryCopy = ReturnType<typeof getClientI18n>['dict']['patientPortal']['psychiatry']

export interface PsychiatryIntakePageProps {
  locale?: Locale
}

const fadeSlide = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
  transition: { duration: 0.35, ease: [0.16, 1, 0.3, 1] as [number, number, number, number] },
}

const META_VOICE_PATTERN = /(te( estoy)? escuchando|que( mas)? (preguntas|tengo que contestar|falta)|ya (fue|lo|te) contest(e|ada)|repite|no entiendo|hola|buenas|estou te ouvindo|quais perguntas|o que falta|ja respondi|repete|nao entendi|ola|oi)/i

function localizePsychiatryField(field: AnamnesisField, fieldText: Record<string, string>): AnamnesisField {
  const translate = (value?: string) => (value ? fieldText[value] ?? value : value)
  return {
    ...field,
    label: fieldText[field.label] ?? field.label,
    placeholder: translate(field.placeholder),
    tooltip: translate(field.tooltip),
    options: field.options?.map((option) => ({
      ...option,
      label: fieldText[option.label] ?? option.label,
    })),
  }
}

function normalizeVoiceClinicalText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (text.length < 8) return null
  if (META_VOICE_PATTERN.test(text)) return null
  return text
}

function resolveVoiceStepValue(params: {
  fieldId: string
  extractedFields?: Record<string, unknown>
  patientLines: string
  chiefComplaint?: string | null
  currentValue?: unknown
}): string | null {
  const fromFieldExtraction = normalizeVoiceClinicalText(params.extractedFields?.[params.fieldId])
  if (fromFieldExtraction) return fromFieldExtraction

  const fromPatientTranscript = normalizeVoiceClinicalText(params.patientLines)
  if (fromPatientTranscript) return fromPatientTranscript

  const fromSummary = normalizeVoiceClinicalText(params.chiefComplaint)
  if (fromSummary) return fromSummary

  return normalizeVoiceClinicalText(params.currentValue)
}

export default function PsychiatryIntakePage({ locale: propLocale }: PsychiatryIntakePageProps = {}) {
  const activeLocale = resolveClientLocale(propLocale)
  const copy = getClientI18n(activeLocale).dict.patientPortal.psychiatry
  const flow = usePsychiatryIntakeFlow(activeLocale)
  const privacy = usePortalPrivacy(activeLocale)

  if (flow.authRequired) return null

  if (flow.sessionLoading || flow.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <motion.div className="text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <motion.div
            className="mx-auto size-16 rounded-full border border-sky-200 bg-sky-50 flex items-center justify-center mb-6"
            animate={{ scale: [1, 1.1, 1] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          >
            <Stethoscope className="size-8 text-[#0EA5E9]" />
          </motion.div>
          <p className="text-neutral-600">{copy.loading}</p>
        </motion.div>
      </div>
    )
  }

  if (flow.intake?.locked) {
    return (
      <div className="min-h-screen bg-white">
        <section className="border-b border-sky-200 bg-white px-6 lg:px-12 pt-12 pb-12">
          <div className="max-w-7xl mx-auto">
            <motion.div
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-sky-200 bg-sky-50 text-neutral-900 rounded-full text-xs font-medium mb-5"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <Lock className="size-3.5 text-[#0EA5E9]" />
              {copy.lockedBadge}
            </motion.div>
            <motion.h1
              className="text-3xl lg:text-5xl text-neutral-900 font-semibold mb-4 leading-tight"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              {copy.lockedTitle}
            </motion.h1>
            <motion.p
              className="text-lg text-neutral-600 max-w-lg"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.2 }}
            >
              {copy.lockedDesc}
            </motion.p>
          </div>
        </section>
        <div className="max-w-3xl mx-auto px-6 lg:px-12 pt-6 pb-24 space-y-6">
          <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white">
            <SafetyGuidance urgent={false} locale={activeLocale} country={flow.patient?.careCountry} />
          </div>
          <motion.div className="rounded-2xl border border-sky-200 bg-white p-8 shadow-sm" {...fadeSlide}>
            <p className="text-neutral-700 mb-6">{copy.lockedNote}</p>
            <a href="/patients/dashboard" className="inline-flex items-center gap-2 px-6 py-3 border border-sky-200 text-neutral-900 rounded-full font-medium hover:border-[#0EA5E9] hover:bg-sky-50 transition-all">
              <ArrowLeft className="size-4" /> {copy.backHome}
            </a>
          </motion.div>
        </div>
      </div>
    )
  }

  const isContinuity = flow.formData?.consulta_actual?.tipo_atencion === 'continuidad'
  const localizedTriage = flow.clinicalState?.triage ? patientTriage(flow.clinicalState.triage, activeLocale) : null
  const urgentGuidance =
    flow.clinicalState?.triage?.priority === 'urgent' ||
    needsImmediateGuidance(flow.currentStepData as Record<string, unknown>) ||
    Object.values(flow.formData ?? {}).some((sec) =>
      sec && typeof sec === 'object' ? needsImmediateGuidance(sec as Record<string, unknown>) : false,
    )

  return (
    <div className="min-h-screen bg-white">
      {/* Hero Header */}
      <section className="border-b border-sky-200 bg-white px-6 lg:px-12 pt-12 pb-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
          <div>
            <motion.div
              className="inline-flex items-center gap-2 px-3 py-1.5 border border-sky-200 bg-sky-50 text-neutral-900 rounded-full text-xs font-medium mb-5"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <Stethoscope className="size-3.5 text-[#0EA5E9]" />
              {isContinuity ? copy.continuityBadge : copy.evaluationBadge}
            </motion.div>
            <motion.h1
              className="text-3xl lg:text-5xl text-neutral-900 font-semibold mb-2 leading-tight"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.1 }}
            >
              {isContinuity ? copy.continuityTitle : copy.evaluationTitle}
            </motion.h1>
          </div>
          <motion.div
            className="shrink-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-medium text-neutral-900">
              <Timer className="size-4 text-[#0EA5E9]" />
              {Math.max(1, flow.currentPhase.steps.length - flow.stepIndex)} {copy.stepsRemaining}
            </div>
          </motion.div>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-6 lg:px-12 pt-6 pb-24">
        <motion.div
          className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <SafetyGuidance urgent={urgentGuidance} locale={activeLocale} country={flow.patient?.careCountry} />

          <div className="border-b border-sky-100 bg-white px-5 py-3 text-sm">
            <details>
              <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">
                {activeLocale === 'pt' ? 'Permissões de acesso clínico e voz' : 'Permisos de acceso clínico y voz'}
              </summary>
              <div className="mt-3 space-y-2">
                <PortalPermission scope="mental" privacy={privacy} locale={activeLocale} />
                <PortalPermission scope="voice" privacy={privacy} locale={activeLocale} />
                <PermissionError privacy={privacy} locale={activeLocale} />
              </div>
            </details>
          </div>

          {/* Clinical Triage Alert */}
          {localizedTriage && (localizedTriage.priority === 'urgent' || localizedTriage.priority === 'priority') && (
            <TriageAlert triage={localizedTriage} copy={copy} />
          )}

          {/* Wizard Form */}
          {!flow.isCompletedView && flow.currentStep && (
            <AnimatePresence mode="wait">
              <motion.div key={`${flow.currentPhaseId}-${flow.stepIndex}`} className="mx-auto max-w-2xl px-4 py-8 sm:px-6" {...fadeSlide}>
                <section className="space-y-6">
                  <StepProgressBar stepIndex={flow.stepIndex} steps={flow.currentPhase.steps} stepStatuses={flow.stepStatuses} copy={copy} />

                  {'field' in (flow.currentStep as object) ? (
                    <SingleFieldStep flow={flow} isContinuity={isContinuity} locale={activeLocale} copy={copy} privacy={privacy} />
                  ) : (
                    <MultiFieldStep flow={flow} locale={activeLocale} copy={copy} />
                  )}

                  <UrgencyBanner riskOfInterruption={localizedTriage?.riskOfInterruption} copy={copy} />

                  {flow.saveError && (
                    <motion.div className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
                      {flow.saveError}
                    </motion.div>
                  )}

                  <div className="mt-8 flex flex-col gap-3 border-t border-sky-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <button type="button" onClick={flow.handlePrev} disabled={flow.phaseIndex === 0 && flow.stepIndex === 0}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 border border-sky-200 text-neutral-900 rounded-full font-medium hover:border-[#0EA5E9] hover:bg-sky-50 transition-all disabled:cursor-not-allowed disabled:opacity-40">
                      <ArrowLeft className="h-4 w-4" />
                      {copy.prevBtn}
                    </button>
                    <button type="button" onClick={() => { void flow.handleNext() }} disabled={flow.saving}
                      className="inline-flex items-center justify-center gap-2 px-8 py-3 bg-[#0EA5E9] text-[#050505] rounded-full font-semibold hover:bg-[#38BDF8] transition-all disabled:cursor-not-allowed disabled:opacity-60">
                      {flow.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                      {flow.phaseIndex === psychiatryPhaseOrder.length - 2 && flow.stepIndex === flow.currentPhase.steps.length - 1
                        ? copy.finishBtn
                        : copy.continueBtn}
                    </button>
                  </div>
                </section>
              </motion.div>
            </AnimatePresence>
          )}

          {/* Completed View */}
          {flow.isCompletedView && (
            <PsychiatryCompletedView
              triagePriority={localizedTriage?.priority ?? 'routine'}
              triageReasons={localizedTriage?.reasons ?? []}
              downloadingPdf={flow.downloadingPdf}
              saving={flow.saving}
              onDownloadPdf={() => { void flow.handleDownloadPdf() }}
              onRedo={() => { void flow.handleRedo() }}
              locale={activeLocale}
            />
          )}

          {/* Error */}
          {flow.error && flow.error !== 'unauthorized' && (
            <div className="border-t border-red-100 bg-red-50/80 px-6 py-4 text-sm font-medium text-red-600 sm:px-8">
              {flow.error}
            </div>
          )}
        </motion.div>
      </div>
    </div>
  )
}

/* ── Presentational sub-components (same file, no logic) ── */

function TriageAlert({ triage, copy }: { triage: { priority: string; mandate?: string; suggestedAction?: string; reasons: string[] }; copy: PsychiatryCopy }) {
  const isUrgent = triage.priority === 'urgent'
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
      className={`border-b px-6 py-4 sm:px-8 ${isUrgent ? 'bg-red-50 border-red-200' : 'bg-sky-50 border-sky-200'}`}>
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 rounded-full p-1.5 ${isUrgent ? 'bg-red-100' : 'border border-sky-200 bg-white'}`}>
          <Sparkles className={`h-4 w-4 ${isUrgent ? 'text-red-600' : 'text-[#0EA5E9]'}`} />
        </div>
        <div>
          <h4 className={`text-sm font-bold uppercase tracking-wider ${isUrgent ? 'text-red-700' : 'text-neutral-900'}`}>
            {triage.mandate || copy.triageDefaultTitle}
          </h4>
          <p className="mt-1 text-sm text-neutral-700">{triage.suggestedAction}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {triage.reasons.map((reason, idx) => (
              <span key={idx} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isUrgent ? 'bg-red-100/50 text-red-700' : 'border border-sky-200 bg-white text-neutral-900'}`}>
                {reason}
              </span>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function StepProgressBar({ stepIndex, steps, stepStatuses, copy }: { stepIndex: number; steps: readonly unknown[]; stepStatuses: string[]; copy: PsychiatryCopy }) {
  return (
    <div className="flex items-center justify-between px-1">
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-neutral-600">
        {copy.stepOfPrefix} {stepIndex + 1} {copy.stepOfJoin} {steps.length}
      </p>
      <div className="flex gap-1.5">
        {steps.map((_: unknown, i: number) => {
          const status = stepStatuses[i]
          const dotColor = i === stepIndex ? 'bg-[#0EA5E9] w-5'
            : status === 'locked' ? 'bg-[#0284C7] w-2'
            : status === 'conflict' ? 'bg-red-500 w-2.5'
            : status === 'confirm' ? 'bg-sky-400 w-2'
            : i < stepIndex ? 'bg-sky-300 w-1.5'
            : 'bg-sky-100 w-1.5'
          return <div key={i} className={`h-1.5 rounded-full transition-all duration-300 ${dotColor}`} />
        })}
      </div>
    </div>
  )
}

function SingleFieldStep({ flow, isContinuity, locale, copy, privacy }: {
  flow: ReturnType<typeof usePsychiatryIntakeFlow>
  isContinuity: boolean
  locale: Locale
  copy: PsychiatryCopy
  privacy: ReturnType<typeof usePortalPrivacy>
}) {
  const currentStep = flow.currentStep as { id: string; field: AnamnesisField; subtitle: string }
  const localizedField = localizePsychiatryField(currentStep.field, copy.fieldText)
  const localizedStep = {
    ...currentStep,
    field: localizedField,
    subtitle: copy.fieldText[currentStep.subtitle] ?? currentStep.subtitle,
  }
  const segment = STEP_TO_SEGMENT[currentStep.id] as SegmentKey | undefined
  const voicePermitted = privacy.allowed('voice')

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-sky-200 bg-sky-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-neutral-700">
            {isContinuity ? copy.continuityPromptBadge : copy.firstVisitPromptBadge}
          </p>
          <p className="mt-2 text-[15px] font-medium leading-relaxed text-neutral-900">
            {isContinuity ? copy.continuityPromptBody : localizedField.label}
          </p>
        </div>
        <button type="button" onClick={() => flow.setVoiceMode(!flow.voiceMode)}
          className={`inline-flex min-w-[160px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all active:scale-[0.97] ${
            flow.voiceMode ? 'border border-sky-200 bg-white text-neutral-900 shadow-sm hover:bg-sky-50' : 'bg-[#0EA5E9] text-[#050505] shadow-sm hover:bg-[#38BDF8]'
          }`}>
          {flow.voiceMode ? copy.writeManual : flow.currentVoiceContext?.knownFacts.length ? copy.continueVoice : copy.answerVoice}
        </button>
      </div>

        {flow.currentVoiceContext && (
          <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-neutral-700">{copy.readyContextTitle}</p>
            <p className="mt-2 text-sm text-neutral-800">
              {copy.readyContextBody}
            </p>
          </div>
        )}

      <div className="rounded-2xl border border-sky-100 bg-white p-5">
        {flow.voiceMode ? (
          voicePermitted ? (
            <VoiceStepContent flow={flow} currentStep={localizedStep} segment={segment} locale={locale} />
          ) : (
            <div className="space-y-3">
              <PortalPermission scope="voice" privacy={privacy} locale={locale} />
              <PermissionError privacy={privacy} locale={locale} />
              <button
                type="button"
                onClick={() => flow.setVoiceMode(false)}
                className="rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 hover:border-[#0EA5E9] hover:bg-sky-50"
              >
                {copy.writeManual}
              </button>
            </div>
          )
        ) : (
          <ClinicalFieldWrapper
            canonicalField={flow.getCanonicalField(currentStep.field.id, currentStep.id)}
            formValue={flow.currentStepData[currentStep.field.id] as AnamnesisFieldValue}
            label={localizedField.label}
            locale={locale}
            onConfirm={(value) => { flow.updateField(currentStep.field.id, value); flow.confirmField(currentStep.field.id, currentStep.id, value) }}
            onResolve={(value) => { flow.updateField(currentStep.field.id, value); flow.confirmField(currentStep.field.id, currentStep.id, value) }}
          >
            <FieldRenderer field={localizedField} value={flow.currentStepData[currentStep.field.id] as AnamnesisFieldValue} onChange={(value) => flow.updateField(currentStep.field.id, value)} locale={locale} />
          </ClinicalFieldWrapper>
        )}
      </div>
    </div>
  )
}

function VoiceStepContent({ flow, currentStep, segment, locale }: {
  flow: ReturnType<typeof usePsychiatryIntakeFlow>
  currentStep: { id: string; field: AnamnesisField; subtitle: string }
  segment: SegmentKey | undefined
  locale: Locale
}) {
  const planned = segment ? flow.getPlannedQuestions(segment) : null
  const clinicalQuestions = planned?.questions
    ?.filter(q => q.intent !== 'do_not_ask')
    ?.map(q => ({ id: q.id, text: q.prompt, rationale: q.reason, inputType: 'text' as const, targetSection: currentStep.id, priority: q.intent === 'resolve_conflict' ? 'critical' as const : 'high' as const })) ?? []

  const questions = clinicalQuestions.length > 0
    ? clinicalQuestions
    : [{ id: currentStep.id, text: `${currentStep.field.label} (${currentStep.subtitle})`, rationale: 'Psychiatry conversational extraction', inputType: 'text' as const, targetSection: currentStep.id, priority: 'high' as const }]

  return (
    <VoiceAnamnesis
      guidance={{ questions, gaps: planned?.blockedBecauseConflict ?? [], coverageSummary: flow.getPromptSnapshot() || '', alerts: [], coverage: planned?.skippedBecauseKnown ?? [], hasCritical: (planned?.blockedBecauseConflict?.length ?? 0) > 0 }}
      contextSnapshot={flow.currentVoiceContext}
      transientData={flow.currentStepData}
      checkpoint="partial"
      locale={locale}
      onDataExtracted={(data) => {
        const patientLines = data.transcript.filter(e => e.role === 'user').map(e => e.text).join(' ').trim()

        if (segment) {
          flow.mergeVoiceData((data.extractedFields ?? {}) as Record<string, unknown>, patientLines, segment)
        }

        const resolvedValue = resolveVoiceStepValue({
          fieldId: currentStep.field.id,
          extractedFields: data.extractedFields,
          patientLines,
          chiefComplaint: data.chiefComplaint,
          currentValue: flow.currentStepData[currentStep.field.id],
        })

        if (resolvedValue) {
          flow.updateField(currentStep.field.id, resolvedValue)
        }
        flow.setVoiceMode(false)
      }}
      ledgerContext={{ patientId: flow.patient?.id ?? '', caseId: flow.intake?.id ?? '', workflowType: flow.formData?.consulta_actual?.tipo_atencion === 'continuidad' ? 'psychiatry_continuity' : 'psychiatry_first_visit', segment }}
      onSwitchToText={() => flow.setVoiceMode(false)}
    />
  )
}

function MultiFieldStep({ flow, locale, copy }: { flow: ReturnType<typeof usePsychiatryIntakeFlow>; locale: Locale; copy: PsychiatryCopy }) {
  const currentStep = flow.currentStep as { id: string }
  return (
    <div className="space-y-5">
      {flow.visibleFields.map((rawField) => {
        const field = localizePsychiatryField(rawField, copy.fieldText)
        return (
          <div key={field.id} className="rounded-2xl border border-slate-100 p-5 transition-all hover:border-sky-100 hover:shadow-sm">
            <div className="mb-3.5">
              <p className="text-sm font-semibold text-slate-800">{field.label}</p>
              {field.tooltip && <p className="mt-1 text-xs text-slate-400">{field.tooltip}</p>}
            </div>
            <ClinicalFieldWrapper
              canonicalField={flow.getCanonicalField(field.id, currentStep.id)}
              formValue={flow.currentStepData[field.id] as AnamnesisFieldValue}
              label={field.label}
              locale={locale}
              onConfirm={(value) => { flow.updateField(field.id, value); flow.confirmField(field.id, currentStep.id, value) }}
              onResolve={(value) => { flow.updateField(field.id, value); flow.confirmField(field.id, currentStep.id, value) }}
            >
              <FieldRenderer field={field} value={flow.currentStepData[field.id] as AnamnesisFieldValue} onChange={(value) => flow.updateField(field.id, value)} locale={locale} />
            </ClinicalFieldWrapper>
          </div>
        )
      })}
    </div>
  )
}

function UrgencyBanner({ riskOfInterruption, copy }: { riskOfInterruption?: string | null; copy: PsychiatryCopy }) {
  if (riskOfInterruption === 'high') {
    return (
      <motion.div className="mt-5 flex items-start gap-3 rounded-xl border-2 border-red-200 bg-red-50 px-5 py-4" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3 }}>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100">
          <ShieldCheck className="h-4 w-4 text-red-600" />
        </div>
        <div>
          <p className="text-sm font-semibold text-red-800">{copy.urgencyHighTitle}</p>
          <p className="mt-1 text-xs leading-relaxed text-red-700/80">
            {copy.urgencyHighBody}
          </p>
        </div>
      </motion.div>
    )
  }
  if (riskOfInterruption === 'medium') {
    return (
      <motion.div className="mt-5 flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-5 py-4" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-200 bg-white">
          <ShieldCheck className="h-4 w-4 text-[#0EA5E9]" />
        </div>
        <div>
          <p className="text-sm font-semibold text-neutral-900">{copy.urgencyMediumTitle}</p>
          <p className="mt-1 text-xs leading-relaxed text-neutral-700">
            {copy.urgencyMediumBody}
          </p>
        </div>
      </motion.div>
    )
  }
  return null
}
