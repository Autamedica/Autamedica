import type { APIRoute } from 'astro'
import type { Json } from '@autamedica/types'
import { logger } from '@autamedica/shared'
import { resolvePatientContext } from '@/lib/patients/api/patient-context'
import { createAstroAdminClient } from '@/lib/supabase'
import { resolveServerEnv } from '@/lib/patients/server/ai-provider'
import type { PreconsultationSummary } from '@/lib/patients/types/pre-consultation'

interface TurnHistoryItem {
  question: string
  answer: string
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>
    }
  }>
}

function json(data: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export const POST: APIRoute = async ({ request, locals }) => {
  const context = await resolvePatientContext(request, locals)
  if (!context) return json({ success: false, error: 'unauthorized' }, 401)

  try {
    const raw = await request.json().catch(() => ({}))
    let { preconsultationId } = raw as { preconsultationId?: string }
    const { turnIndex = 0, transcript = '', history = [] } = raw as {
      preconsultationId?: string
      turnIndex: number
      transcript: string
      history: TurnHistoryItem[]
    }

    if (!transcript.trim()) {
      return json({ success: false, error: 'missing_transcript' }, 400)
    }

    const admin = createAstroAdminClient(locals.runtime?.env)
    const geminiKey = resolveServerEnv('GEMINI_API_KEY')

    if (!geminiKey) {
      logger.warn('[pre-consultation/turn] GEMINI_API_KEY not configured. Falling back to rule-based parser.')
    }

    const isPt = locals.locale === 'pt'
    const currentHistory = [...history, { question: getQuestionForIndex(turnIndex, isPt), answer: transcript }]
    const isLastTurn = turnIndex >= 2 || detectCriticalRedFlags(transcript)

    let nextQuestion = ''
    let status = 'in_progress'
    let summary: PreconsultationSummary | null = null

    if (isLastTurn) {
      status = 'completed'
      summary = await generateArgenteSummary(geminiKey, currentHistory)

      try {
        const payload = {
          status: 'completed',
          clinical_state: { history: currentHistory } as unknown as Json,
          extraction_summary: summary as unknown as Json,
          updated_at: new Date().toISOString(),
        }

        if (preconsultationId?.trim()) {
          const { error: updateError } = await admin
            .from('appointment_preconsultations')
            .update(payload)
            .eq('id', preconsultationId)
          if (updateError) throw updateError
        } else {
          const { data: created, error: insertError } = await admin
            .from('appointment_preconsultations')
            .insert({
              patient_id: context.userId,
              appointment_id: null,
              ...payload,
            })
            .select('id')
            .single()

          if (insertError) throw insertError
          preconsultationId = created.id
        }
      } catch (err) {
        logger.error('[pre-consultation/turn] Failed to save completed preconsultation', err)
      }
    } else {
      nextQuestion = await getNextSemiologicalQuestion(geminiKey, currentHistory, isPt)
    }

    return json({
      success: true,
      data: {
        preconsultationId: preconsultationId ?? 'draft-session',
        status,
        nextQuestion: status === 'completed' ? '' : nextQuestion,
        summary
      }
    })

  } catch (err) {
    logger.error('[pre-consultation/turn] Turn processing failed', err)
    return json({ success: false, error: err instanceof Error ? err.message : 'turn_failed' }, 500)
  }
}

// ─── Auxiliares Semiológicos y Consultas a Gemini ─────────────────────

function getQuestionForIndex(index: number, isPt: boolean): string {
  const questions = isPt ? [
    'Qual é o principal motivo da sua consulta hoje?',
    'Quando esse sintoma começou e como evoluiu?',
    'Algo alivia ou piora o sintoma? Você sente algum outro desconforto associado?',
  ] : [
    '¿Cuál es el motivo principal de tu consulta hoy?',
    '¿Cuándo comenzó este síntoma y cómo evolucionó?',
    '¿Hay algo que alivie o empeore el síntoma, o tenés algún otro malestar asociado?'
  ]
  return questions[index] ?? (isPt ? 'Quer acrescentar algum outro detalhe?' : '¿Querés agregar algún otro detalle?')
}

function detectCriticalRedFlags(text: string): boolean {
  const normalized = text.toLowerCase()
  const criticalTerms = [
    'pecho', 'opresion', 'brazo izquierdo', 'mandibula', 'falta de aire', 'aire',
    'desmayo', 'sincope', 'perdida de conocimiento', 'sangre', 'vomito sangre',
    'melena', 'rigidez nuca', 'nuca', 'focal', 'paralisis'
  ]
  return criticalTerms.some(term => normalized.includes(term))
}

async function fetchGemini(apiKey: string, prompt: string, generationConfig: Record<string, unknown>): Promise<GeminiGenerateResponse> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 10000)

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig,
      }),
    })

    return await response.json() as GeminiGenerateResponse
  } finally {
    clearTimeout(timeoutId)
  }
}

async function getNextSemiologicalQuestion(apiKey: string | undefined, history: TurnHistoryItem[], isPt: boolean): Promise<string> {
  if (!apiKey) {
    // Fallback si no hay API Key de Gemini
    return isPt
      ? 'Pode descrever melhor a intensidade e se o sintoma se estende a outra parte do corpo?'
      : '¿Podrías describirme con más detalle cómo es la intensidad y si se extiende hacia otra parte del cuerpo?'
  }

  try {
    const formattedHistory = history.map(h => `P: ${h.question}\nR: ${h.answer}`).join('\n\n')
    const prompt = `
    Rol: Residente de medicina (R4) especializado en semiología médica (Argente-Álvarez).
    
    Teniendo en cuenta el siguiente diálogo preconsulta con el paciente:
    ${formattedHistory}
    
    Tu objetivo es formular la siguiente pregunta médica de manera muy humana, corta y directa en ${isPt ? 'portugués de Brasil' : 'español rioplatense/latinoamericano'} para recolectar datos clave que le falten al médico para armar el ALICIADO (Aparición, Localización, Intensidad, Carácter, Irradiación, Atenuantes/Agravantes).
    
    Reglas:
    - Escribí SOLO la pregunta que le vas a hacer al paciente (máximo 15 palabras).
    - No uses saludos ni explicaciones. Directo a la pregunta.
    - Ejemplo: ${isPt
      ? '"A dor se estende para as costas ou para o braço?" o "Quando exatamente começou esse desconforto?"'
      : '"¿El dolor se extiende hacia la espalda o el brazo?" o "¿Cuándo empezó exactamente este malestar?"'}.
    `

    const data = await fetchGemini(apiKey, prompt, { temperature: 0.3 })
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
    return text || (isPt
      ? 'Pode me contar um pouco mais sobre a intensidade dessa dor?'
      : '¿Podrías contarme un poco más sobre la intensidad de este dolor?')
  } catch (err) {
    logger.error('[pre-consultation/turn] Gemini next question request failed', err)
    return isPt ? 'Pode me dizer o que alivia ou piora esse desconforto?' : '¿Podrías decirme qué alivia o empeora este malestar?'
  }
}

function isValidSummary(value: unknown): value is PreconsultationSummary {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.clinicalNarrative === 'string' &&
    Array.isArray(candidate.safetyFlags) &&
    candidate.safetyFlags.every((item) => typeof item === 'string') &&
    Array.isArray(candidate.redFlags) &&
    candidate.redFlags.every((item) => typeof item === 'string') &&
    Array.isArray(candidate.clinicianQuestions) &&
    candidate.clinicianQuestions.every((item) => typeof item === 'string') &&
    typeof candidate.requiresCertificate === 'boolean' &&
    typeof candidate.requiresPrescriptionRenewal === 'boolean'
  )
}

async function generateArgenteSummary(apiKey: string | undefined, history: TurnHistoryItem[]): Promise<PreconsultationSummary> {
  const fallbackSummary: PreconsultationSummary = {
    clinicalNarrative: history.map(h => h.answer).join(' '),
    safetyFlags: [],
    redFlags: [],
    clinicianQuestions: ['¿Cuándo comenzó exactamente el dolor?', '¿Existen antecedentes cardíacos familiares?'],
    requiresCertificate: false,
    requiresPrescriptionRenewal: false
  }

  if (!apiKey) return fallbackSummary

  try {
    const formattedHistory = history.map(h => `Pregunta: ${h.question}\nRespuesta: ${h.answer}`).join('\n\n')
    const prompt = `
    Rol: Residente avanzado R4 de medicina interna realizando una extracción semiológica y administrativa de preconsulta para el médico clínico de guardia.
    Misión: Sintetizar el relato del paciente en un formato estructurado de semiología senior basada en Argente-Álvarez, y clasificar de forma precisa las intenciones o necesidades administrativas del paciente.
    
    Diálogo con el paciente:
    ${formattedHistory}
    
    Analizá el diálogo del paciente y prestá especial atención si solicita:
    1. Un atestado médico / certificado médico (ej. justificativo escolar, laboral, aptitud física, certificado de reposo).
    2. La renovación de una receta médica / prescripción recurrente o prolongación de tratamiento.

    Generá una respuesta en formato JSON estricto que cumpla exactamente con esta estructura:
    {
      "clinicalNarrative": "Frase marco de 2 a 3 líneas en español con el ALICIADO semiológico detallado de forma profesional.",
      "safetyFlags": ["Alertas críticas si las hay, por ejemplo alergias o automedicación severa. Si no hay, devolver array vacío."],
      "redFlags": ["Signos de alarma detectados en base a la evidencia. Si no hay, devolver array vacío."],
      "clinicianQuestions": ["2 preguntas clave y dirigidas de razonamiento clínico para que el médico le haga al paciente en la consulta."],
      "requiresCertificate": true_o_false,
      "requiresPrescriptionRenewal": true_o_false,
      "administrativeNotes": "Detalles administrativos adicionales si solicita atestado/recetas (ej: 'Solicita certificado de aptitud física' o 'Desea renovar receta de levotiroxina 100mcg'). Si no hay detalles, omitir o devolver string vacío."
    }
    `

    const data = await fetchGemini(apiKey, prompt, { responseMimeType: 'application/json', temperature: 0.1 })
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
    if (rawText) {
      const parsed = JSON.parse(rawText)
      if (isValidSummary(parsed)) return parsed
      
      // Intentar una corrección parcial si faltan campos pero es un objeto válido
      if (typeof parsed === 'object' && parsed !== null) {
        const structuralFix: PreconsultationSummary = {
          clinicalNarrative: typeof parsed.clinicalNarrative === 'string' ? parsed.clinicalNarrative : fallbackSummary.clinicalNarrative,
          safetyFlags: Array.isArray(parsed.safetyFlags) ? parsed.safetyFlags : [],
          redFlags: Array.isArray(parsed.redFlags) ? parsed.redFlags : [],
          clinicianQuestions: Array.isArray(parsed.clinicianQuestions) ? parsed.clinicianQuestions : fallbackSummary.clinicianQuestions,
          requiresCertificate: typeof parsed.requiresCertificate === 'boolean' ? parsed.requiresCertificate : false,
          requiresPrescriptionRenewal: typeof parsed.requiresPrescriptionRenewal === 'boolean' ? parsed.requiresPrescriptionRenewal : false,
          administrativeNotes: typeof parsed.administrativeNotes === 'string' ? parsed.administrativeNotes : ''
        }
        return structuralFix
      }

      logger.warn('[pre-consultation/turn] Gemini summary missing expected fields, using fallback', {
        rawText,
      })
    }
    return fallbackSummary
  } catch (err) {
    logger.error('[pre-consultation/turn] Gemini summary extraction failed', err)
    return fallbackSummary
  }
}
