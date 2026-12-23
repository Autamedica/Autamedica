/**
 * Service frontend: Transforms raw extraction guidance into UI-friendly format.
 * Capa 3 — Funciones puras, sin estado, sin fetch.
 */

import type { Locale } from '@/i18n/index'
import type {
  NextQuestion,
  QualityAlert,
  ExtractionServiceResult,
} from './anamnesis-extraction.service'

export interface GuidanceQuestion {
  id: string
  text: string
  rationale: string
  inputType: 'text' | 'select'
  targetSection: string
  priority: 'critical' | 'high' | 'medium'
}

export interface ExtractionGuidance {
  questions: GuidanceQuestion[]
  alerts: string[]
  coverageSummary: string
  coverage: string[]
  gaps: string[]
  hasCritical: boolean
}

const MAX_QUESTIONS_PER_CHECKPOINT = 3

const SECTION_LABELS: Record<string, string> = {
  motivo_consulta: 'Motivo de consulta',
  enfermedad_actual: 'Enfermedad actual',
  antecedentes_personales: 'Antecedentes personales',
  antecedentes_familiares: 'Antecedentes familiares',
  revision_sistemas: 'Revisión por sistemas',
  integridad: 'Datos generales',
}

const SECTION_LABELS_PT: Record<string, string> = {
  motivo_consulta: 'Motivo da consulta',
  enfermedad_actual: 'Doença atual',
  antecedentes_personales: 'Antecedentes pessoais',
  antecedentes_familiares: 'Antecedentes familiares',
  revision_sistemas: 'Revisão por sistemas',
  integridad: 'Dados gerais',
}

function questionToGuidance(q: NextQuestion, index: number): GuidanceQuestion {
  return {
    id: `q-${index}-${q.targetSection}`,
    text: q.question,
    rationale: q.rationale,
    inputType: q.questionType === 'closed' ? 'select' : 'text',
    targetSection: q.targetSection,
    priority: q.priority,
  }
}

function alertToMessage(alert: QualityAlert): string {
  if (alert.severity === 'high') {
    return `⚠️ ${alert.message}`
  }
  return alert.message
}

function buildCoverageSummary(
  adequate: string[],
  weak: string[],
  locale: Locale,
): string {
  const total = adequate.length + weak.length
  if (total === 0) return ''

  const covered = adequate.length
  if (weak.length === 0) {
    return locale === 'pt'
      ? `Seu histórico de saúde cobre as ${covered} áreas principais. Excelente.`
      : `Tu historia clínica cubre las ${covered} áreas principales. Excelente.`
  }

  const weakLabels = weak.join(', ')
  return locale === 'pt'
    ? `Seu histórico cobre ${covered} de ${total} áreas. Faltam dados em ${weakLabels}.`
    : `Tu historia cubre ${covered} de ${total} áreas. Faltan datos en: ${weakLabels}.`
}

/**
 * Transforms raw extraction result into UI-friendly guidance.
 * Filters by priority, limits to MAX_QUESTIONS_PER_CHECKPOINT, formats text.
 */
export function transformGuidance(
  result: ExtractionServiceResult,
  locale: Locale = 'es',
): ExtractionGuidance {
  const { guidance } = result

  // Filter and sort: critical first, then high, then medium
  const priorityOrder = { critical: 0, high: 1, medium: 2 }
  const sorted = [...guidance.nextQuestions]
    .sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority])

  // For partial checkpoint: all priorities (patient needs to see them)
  // Critical/high sort to top naturally via priorityOrder
  const filtered = sorted

  const questions = filtered
    .slice(0, MAX_QUESTIONS_PER_CHECKPOINT)
    .map(questionToGuidance)

  const alerts = guidance.qualityAlerts
    .filter(a => a.severity !== 'low')
    .map(alertToMessage)

  const labels = locale === 'pt' ? SECTION_LABELS_PT : SECTION_LABELS
  const adequateLabels = guidance.coverage.adequate.map(s => labels[s] ?? s)
  const weakLabels = guidance.coverage.weak.map(s => labels[s] ?? s)
  const coverageSummary = buildCoverageSummary(adequateLabels, weakLabels, locale)

  return {
    questions,
    alerts,
    coverageSummary,
    coverage: adequateLabels,
    gaps: weakLabels,
    hasCritical: result.hasCriticalQuestions,
  }
}

/**
 * Determines if guidance has actionable content worth showing.
 * Coverage alone (no questions, no gaps) is not actionable — the patient
 * doesn't need to see an overlay just to learn which sections are adequate.
 */
export function hasActionableGuidance(guidance: ExtractionGuidance): boolean {
  return guidance.questions.length > 0 || guidance.gaps.length > 0
}
