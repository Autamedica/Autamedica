import type { Locale } from '@/i18n'
import type { ClinicalCaseState } from './types'

const safetyAnswers = new Set([
  'ideas_autolesion', 'self_harm', 'dolor_pecho', 'chest_pain', 'crisis_panico',
  'panic_episodes', 'sintomas_alarma_continuidad', 'palpitaciones',
])

function normalized(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

/** A prompt to offer help only. Never infer a diagnosis, write a symptom, or
 * notify a third party based on a phrase. Help is also accessible without a match. */
export function needsImmediateGuidance(values: Record<string, unknown>): boolean {
  return Object.entries(values).some(([field, value]) => {
    if (safetyAnswers.has(field) && (value === true || value === 1 ||
      (typeof value === 'string' && /^(true|1|si|sim|yes)$/.test(normalized(value.trim()))))) return true
    if (field === 'tipo_atencion' && value === 'revision_urgente') return true
    if (Array.isArray(value)) return value.some(item => needsImmediateGuidance({ [field]: item }))
    if (typeof value !== 'string') return false
    const text = normalized(value).replace(/[^\p{L}\p{N}]+/gu, ' ')
    return /\b(suicid\w*|autoles\w*|auto ?agress?\w*|automutil\w*|matarme|me matar|quitarme la vida|tirar (a )?minha vida|hacerme dano|fazer mal a mim|me (ferir|machucar|cortar)|quero morrer|quiero morir\w*|nao quero (mais )?viver|no quiero (seguir )?vivi\w*|acabar (con mi|com a minha) vida|no puedo respirar|nao consigo respirar|dolor (en el |de )?pecho|dor no peito)\b/.test(text)
  })
}

type Triage = NonNullable<ClinicalCaseState['triage']>

// Keep the canonical clinical state unchanged. Only translate the patient view.
const ptTriage: Record<string, string> = {
  'RESOLVER CONTINUIDAD TERAPÉUTICA': 'Continuidade do tratamento',
  'Resolver continuidad y reconciliación farmacológica hoy. No permitir espera pasiva.': 'Fale hoje com a equipe de saúde para revisar seus medicamentos e a continuidade do tratamento.',
  'Continuidad de estimulantes con riesgo de interrupción o incertidumbre técnica': 'Possível interrupção do tratamento ou informações a confirmar.',
  'Seguimiento de tratamiento crónico con estimulantes': 'Acompanhamento do tratamento com estimulantes.',
  'Insomnio crónico con impacto funcional severo': 'Dificuldade persistente para dormir com impacto importante no dia a dia.',
  'EVALUACIÓN DE PAUTA Y RED FLAGS': 'Revisão do tratamento e dos sinais de alerta',
  'Evaluar pauta actual, higiene del sueño y necesidad de ajuste terapéutico.': 'Converse com a equipe sobre seu tratamento e seus hábitos de sono.',
  'Gestión de insomnio incidental/moderado': 'Acompanhamento da dificuldade para dormir.',
  'Deterioro funcional significativo por privación de sueño': 'Impacto importante da falta de sono nas atividades diárias.',
  'REVISIÓN PRIORITARIA DE SEGURIDAD': 'Avaliação prioritária de segurança',
  'Presencia de marcadores de alarma de seguridad (Autolesión o Cardio-Psiquiátrica)': 'Você indicou um sinal de alerta que merece atenção imediata.',
  'EVALUACIÓN MÉDICA URGENTE': 'Avaliação médica urgente',
  'CONTACTO INMEDIATO: El paciente reporta síntomas de seguridad o físicos de alarma.': 'Procure atendimento presencial imediato diante de sinais de alerta.',
  'ALERTA DE CONTINUIDAD': 'Atenção à continuidade do tratamento',
}

export function patientTriage(triage: Triage, locale: Locale) {
  if (locale === 'es') return triage
  const prefix = 'IMPORTANTE: Prohibido el abandono terapéutico pasivo por riesgo de depresión reactiva (NHS). '
  const action = triage.suggestedAction ?? ''
  const suggestion = ptTriage[action.replace(prefix, '')] ?? 'Converse com a equipe de saúde sobre suas respostas.'
  return {
    ...triage,
    mandate: ptTriage[triage.mandate ?? ''] ?? 'Avaliação clínica prioritária',
    suggestedAction: action.startsWith(prefix) ? 'Peça apoio para evitar uma interrupção do tratamento. ' + suggestion : suggestion,
    reasons: triage.reasons.map(reason => ptTriage[reason] ?? 'Sinal que merece uma avaliação profissional.'),
  }
}
