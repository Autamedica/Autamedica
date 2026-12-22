'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Mic, Loader2, ArrowLeft, CheckCircle2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { sanitizeForTTS, segmentForTTS } from '@/lib/patients/utils/tts-sanitizer'
import { logger } from '@autamedica/shared'
import type { ExtractionGuidance } from '@/lib/patients/services/anamnesis-guidance.service'
import type { VoiceContextSnapshot } from '@/hooks/patients/useClinicalState'
import { resolveClientLocale, type Locale } from '@/i18n/index'

export interface VoiceLedgerContext {
  patientId: string
  caseId: string
  workflowType: string
  segment?: string
}

interface VoiceAnamnesisProps {
  onDataExtracted: (data: {
    chiefComplaint: string
    transcript: TranscriptEntry[]
    detectedSections: string[]
    extractedFields?: Record<string, string>
  }) => void
  onSwitchToText: () => void
  existingSections?: string[]
  guidance?: ExtractionGuidance | null
  checkpoint?: 'partial' | 'final'
  forceRelay?: boolean
  transientData?: Record<string, unknown>
  contextSnapshot?: VoiceContextSnapshot | null
  ledgerContext?: VoiceLedgerContext
  locale?: Locale
}

interface TranscriptEntry {
  role: 'user' | 'assistant'
  text: string
  timestamp: number
}

type VoiceState = 'idle' | 'connecting' | 'live' | 'listening' | 'processing' | 'speaking' | 'completed'

// SpeechRecognition types in src/types/speech-recognition.d.ts

type ConnectionMode = 'live' | 'relay'
type CheckpointMode = 'partial' | 'final'

interface RelayResponse {
  text: string
  history: Array<{ role: 'user' | 'model'; text: string }>
  isComplete: boolean
  turnCount: number
  modelTurnCount: number
  extractedFields?: Record<string, string>
}

interface LiveSessionConfig {
  mode: 'general' | 'guided_checkpoint'
  checkpoint?: CheckpointMode
  patient: {
    name: string | null
    age: number | null
    completedSections: string[]
    sectionData?: Record<string, Record<string, unknown>>
    clinicalSnapshot?: string
  }
  guidanceQuestions: string[]
  coverageGaps: string[]
  coverageSummary?: string
  maxModelTurns: number
}

interface LiveTokenResponse {
  ephemeralToken?: string
  wsUrl?: string
  sessionId?: string
  model: string
  sessionConfig: LiveSessionConfig
}

const TOTAL_BLOCKS = 8
const LIVE_COMPLETION_TAG = '[CHECKPOINT_COMPLETO]'
const PLAYBACK_GUARD_MS = 350

function getTranscriptionText(transcription: unknown): string | null {
  if (!transcription) return null
  if (typeof transcription === 'string') {
    const text = transcription.trim()
    return text || null
  }
  if (typeof transcription === 'object' && 'text' in transcription) {
    const maybeText = (transcription as { text?: unknown }).text
    const text = typeof maybeText === 'string' ? maybeText.trim() : String(maybeText ?? '').trim()
    if (!text) return null
    if ('finished' in transcription && (transcription as { finished?: boolean }).finished === false) {
      return null
    }
    return text
  }
  return null
}

function summarizeSectionData(sectionData?: Record<string, Record<string, unknown>>): string {
  if (!sectionData || Object.keys(sectionData).length === 0) return ''
  const lines: string[] = []
  for (const [section, data] of Object.entries(sectionData)) {
    const entries = Object.entries(data)
      .filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false)
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    if (entries.length > 0) {
      lines.push(`[${section}] ${entries.join('; ')}`)
    }
  }
  return lines.join('\n')
}

function buildPatientContextSupplement(
  patient: LiveSessionConfig['patient'],
  fallbackSummary?: string,
): string {
  const parts: string[] = []
  const snapshot = patient.clinicalSnapshot?.trim() || fallbackSummary?.trim()
  const rawSectionData = summarizeSectionData(patient.sectionData)

  if (snapshot) {
    parts.push('Resumen clínico disponible:')
    parts.push(snapshot)
  }

  if (rawSectionData) {
    parts.push('Datos adicionales del formulario:')
    parts.push(rawSectionData)
    parts.push('No repitas datos ya resueltos arriba. Si algo ya está documentado, sólo confirmalo si cambió o si necesitás refinación clínica.')
  }

  return parts.join('\n')
}

function buildGuidedCheckpointInstruction(config: LiveSessionConfig, isPt: boolean): string {
  const name = config.patient.name ?? 'paciente'
  const age = config.patient.age ? (isPt ? `, ${config.patient.age} anos` : `, ${config.patient.age} años`) : ''
  const completed = config.patient.completedSections.join(', ') || (isPt ? 'nenhuma' : 'ninguna')
  const existingData = buildPatientContextSupplement(config.patient)
  const gaps = config.coverageGaps.length > 0
    ? `\n\n${isPt ? 'Áreas com informação insuficiente' : 'Áreas con información insuficiente'}:\n- ${config.coverageGaps.join('\n- ')}`
    : ''
  const questions = config.guidanceQuestions.length > 0
    ? `\n\n${isPt ? 'Perguntas específicas para explorar' : 'Preguntas específicas a explorar'}:\n- ${config.guidanceQuestions.join('\n- ')}`
    : ''
  const summary = config.coverageSummary
    ? `\n\n${isPt ? 'Resumo da análise prévia' : 'Resumen del análisis previo'}: ${config.coverageSummary}`
    : ''

  if (isPt) {
    return `Você é um médico residente da AutaMedica conduzindo um refinamento semiológico por voz.

Paciente: ${name}${age}.
Seções já concluídas: ${completed}.
${existingData ? `\nContexto clínico disponível:\n${existingData}` : ''}
${summary}${gaps}${questions}

INSTRUÇÕES:
- NÃO repita perguntas que já foram respondidas nos dados do formulário.
- Seu objetivo é REFINAR semiologicamente: aprofundar sintomas relatados e explorar características (localização, irradiação, intensidade, duração, fatores agravantes/atenuantes, temporalidade).
- Faça UMA pergunta por turno, máximo ${config.maxModelTurns} perguntas.
- Português do Brasil natural e acolhedor (você).
- Seja breve e direto — isto é voz, não texto.`
  }

  return `Sos un médico residente de AutaMedica realizando una refinación semiológica por voz.

Paciente: ${name}${age}.
Secciones ya completadas: ${completed}.
${existingData ? `\nContexto clínico disponible:\n${existingData}` : ''}
${summary}${gaps}${questions}

INSTRUCCIONES:
- NO repitas preguntas que ya fueron respondidas en los datos del formulario.
- Tu objetivo es REFINAR semiológicamente: profundizar en síntomas reportados, explorar características (localización, irradiación, intensidad, duración, factores agravantes/atenuantes, temporalidad).
- Si el paciente reportó un síntoma, preguntá detalles clínicos: ¿desde cuándo? ¿cómo es el dolor? ¿qué lo mejora o empeora? ¿se asocia con algo?
- Hacé UNA pregunta por turno, máximo ${config.maxModelTurns} preguntas.
- Español argentino informal (vos, tuteo).
- Sé breve y directo — esto es voz, no texto.`
}

function resample(buf: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return buf
  const ratio = from / to
  const len = Math.round(buf.length / ratio)
  const out = new Float32Array(len)
  for (let i = 0; i < len; i++) out[i] = buf[Math.round(i * ratio)]
  return out
}

function float32ToBase64Pcm16(f32: Float32Array): string {
  const i16 = new Int16Array(f32.length)
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]))
    i16[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  const bytes = new Uint8Array(i16.buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function base64ToFloat32(b64: string): Float32Array {
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const i16 = new Int16Array(bytes.buffer)
  const f32 = new Float32Array(i16.length)
  for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 0x8000
  return f32
}

export function VoiceAnamnesis({
  onDataExtracted,
  onSwitchToText,
  guidance,
  checkpoint,
  forceRelay = false,
  transientData,
  contextSnapshot,
  ledgerContext,
  locale,
}: VoiceAnamnesisProps) {
  const effectiveLocale = resolveClientLocale(locale)
  const isPt = effectiveLocale === 'pt'
  const speechLang = isPt ? 'pt-BR' : 'es-AR'
  const [state, setState] = useState<VoiceState>('idle')
  const [mode, setMode] = useState<ConnectionMode | null>(null)
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([])
  const [relayHistory, setRelayHistory] = useState<Array<{ role: 'user' | 'model'; text: string }>>([])
  const [currentInput, setCurrentInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const [modelTurns, setModelTurns] = useState(0)
  const [relayOpeningTurnCount, setRelayOpeningTurnCount] = useState(0)
  const [extractedFields, setExtractedFields] = useState<Record<string, string> | null>(null)
  const [summaryText, setSummaryText] = useState('')
  const extractedFieldsRef = useRef<Record<string, string> | null>(null)
  const summaryTextRef = useRef('')
  useEffect(() => { extractedFieldsRef.current = extractedFields }, [extractedFields])
  useEffect(() => { summaryTextRef.current = summaryText }, [summaryText])
    const [vadThreshold, setVadThreshold] = useState(0.015)
    const triggerHaptic = (pattern: number | number[]) => {
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        try {
          navigator.vibrate(pattern);
        } catch {
          // Ignore browser/device haptic restrictions.
        }
      }
    };

  const vadActiveRef = useRef(false)
  const lastAudioTimeRef = useRef<number>(0)
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set())
  const audioQueueTimeRef = useRef<number>(0)
  const playbackGuardUntilRef = useRef<number>(0)

  const guidanceQuestions = useRef<string[]>([])
  const coverageGaps = useRef<string[]>([])
  const coverageSummary = guidance?.coverageSummary
  const isGuidedCheckpoint = Boolean(
    checkpoint && (guidance?.questions?.length || guidance?.gaps?.length),
  )

  useEffect(() => {
    guidanceQuestions.current = guidance?.questions.map((question) => question.text) ?? []
    coverageGaps.current = guidance?.gaps ?? []
  }, [guidance])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const transcriptRef = useRef<TranscriptEntry[]>([])
  const chatEndRef = useRef<HTMLDivElement>(null)
  const currentInputRef = useRef('')
  const ttsSessionRef = useRef(0)
  const ttsTimeoutRef = useRef<number | null>(null)
  const autoStartAttemptedRef = useRef(false)
  const startSTTRef = useRef<() => void>(() => {})
  const startRelayModeRef = useRef<() => Promise<void>>(async () => {})
  const finishRef = useRef<() => void>(() => {})
  const finishGuardRef = useRef(false)
  const stateRef = useRef<VoiceState>('idle')
  const ledgerSessionIdRef = useRef<string | null>(null)

  useEffect(() => { transcriptRef.current = transcript }, [transcript])
  useEffect(() => { currentInputRef.current = currentInput }, [currentInput])
  useEffect(() => { stateRef.current = state }, [state])
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [transcript])
  const clearTTSTimeout = useCallback(() => {
    if (ttsTimeoutRef.current !== null) {
      window.clearTimeout(ttsTimeoutRef.current)
      ttsTimeoutRef.current = null
    }
  }, [])

  const stopTTS = useCallback(() => {
    ttsSessionRef.current += 1
    clearTTSTimeout()
    window.speechSynthesis?.cancel()
  }, [clearTTSTimeout])

  const stopAllAudio = useCallback(() => {
    activeSourcesRef.current.forEach(src => {
      try { src.stop() } catch { /* ignore */ }
    })
    activeSourcesRef.current.clear()
    audioQueueTimeRef.current = 0
  }, [])

  const cleanup = useCallback(() => {
    recognitionRef.current?.abort()
    mediaStreamRef.current?.getTracks().forEach((t: MediaStreamTrack) => t.stop())
    stopAllAudio()
    audioCtxRef.current?.close().catch(() => {})
    wsRef.current?.close()
    stopTTS()
    wsRef.current = null; audioCtxRef.current = null; mediaStreamRef.current = null

    // Close ledger session
    if (ledgerContext && ledgerSessionIdRef.current) {
      const finalStatus = stateRef.current === 'completed' ? 'closed' : 'failed'
      fetchApi('/api/patients/conversation-sessions/close', {
        method: 'POST',
        body: {
          sessionId: ledgerSessionIdRef.current,
          status: finalStatus
        }
      }).catch(err => logger.warn('[VoiceLedger] Failed to close session', err))
      ledgerSessionIdRef.current = null
    }
  }, [stopTTS, stopAllAudio, ledgerContext])

  useEffect(() => { return () => cleanup() }, [cleanup])

  const addEntry = useCallback((role: 'user' | 'assistant', text: unknown) => {
    let resolvedText = '';
    if (typeof text === 'string') {
      resolvedText = text;
    } else if (text && typeof text === 'object' && 'text' in text) {
      resolvedText = String(text.text);
    } else {
      resolvedText = String(text);
    }
    setTranscript(prev => [...prev, { role, text: resolvedText, timestamp: Date.now() }])

    // Log to conversation ledger
    if (ledgerContext && ledgerSessionIdRef.current) {
      fetchApi('/api/patients/conversation-events', {
        method: 'POST',
        body: {
          sessionId: ledgerSessionIdRef.current,
          caseId: ledgerContext.caseId,
          patientId: ledgerContext.patientId,
          role,
          channel: 'voice',
          event_type: 'transcript_turn',
          rawText: resolvedText,
          segment: ledgerContext.segment || null,
          prompt_snapshot_text: guidance?.coverageSummary || contextSnapshot?.summaryText || null,
          planner_output: guidance ? {
            questions: guidance.questions,
            gaps: guidance.gaps,
            alerts: guidance.alerts
          } : null,
          metadata: {
            checkpoint,
            transientData: !!transientData
          }
        }
      }).catch(err => logger.warn('[VoiceLedger] Failed to log event', err))
    }
  }, [ledgerContext, guidance, contextSnapshot, checkpoint, transientData])

  const playAudio = useCallback((data: Float32Array) => {
    const ctx = audioCtxRef.current
    if (!ctx) return
    const buf = ctx.createBuffer(1, data.length, 24000)
    buf.getChannelData(0).set(data)
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.connect(ctx.destination)
    
    // Queue sequentially to avoid overlapping
    const currentTime = ctx.currentTime
    if (audioQueueTimeRef.current < currentTime) {
      audioQueueTimeRef.current = currentTime
    }
    src.start(audioQueueTimeRef.current)
    audioQueueTimeRef.current += buf.duration

    activeSourcesRef.current.add(src)
    src.onended = () => {
      activeSourcesRef.current.delete(src)
      if (activeSourcesRef.current.size === 0) {
        playbackGuardUntilRef.current = Date.now() + PLAYBACK_GUARD_MS
      }
    }
  }, [])

  // ══════════════════════════════════════════════
  // START — Try Gemini Live first, fallback to relay
  // ══════════════════════════════════════════════
  const start = useCallback(async () => {
    finishGuardRef.current = false
    setState('connecting')
    setError(null)

    // Optional: Start Conversation Ledger session
    if (ledgerContext) {
      try {
        const res = await fetchApi<{ session: { id: string } }>('/api/patients/conversation-sessions/start', {
          method: 'POST',
          body: {
            patientId: ledgerContext.patientId,
            caseId: ledgerContext.caseId,
            workflowType: ledgerContext.workflowType,
            channel: 'voice'
          }
        })
        ledgerSessionIdRef.current = res.session.id
        logger.info('[VoiceLedger] Started ledger session', { id: res.session.id })
      } catch (err) {
        logger.warn('[VoiceLedger] Failed to start session', err)
      }
    }

    // Bypass Autoplay Policy: Initialize AudioContext synchronously attached to the user gesture
    let ctx = audioCtxRef.current
    if (!ctx || ctx.state === 'closed') {
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctx = new AudioContextCtor({ sampleRate: 16000 })
      audioCtxRef.current = ctx
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }

    if (forceRelay) {
      await startRelayModeRef.current()
      return
    }

    // Step 1: Request mic BEFORE connecting WebSocket
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      mediaStreamRef.current = stream
    } catch {
      logger.warn('[Voice] Mic denied, falling back to relay')
      await startRelayModeRef.current()
      return
    }

    // Step 2: Get token/URL
    try {
      // Read guidance directly from prop (not refs) to avoid stale data race
      const questionsForToken = guidance?.questions?.map((q) => q.text) ?? guidanceQuestions.current
      const gapsForToken = guidance?.gaps ?? coverageGaps.current
      const summaryForToken = contextSnapshot?.summaryText ?? guidance?.coverageSummary ?? coverageSummary

      const tokenData = await fetchApi<LiveTokenResponse>(
        '/api/patients/anamnesis/live-token',
        {
          method: 'POST',
          body: {
            caseId: ledgerContext?.caseId,
            checkpoint,
            guidanceQuestions: questionsForToken,
            coverageGaps: gapsForToken,
            coverageSummary: summaryForToken,
            transientData,
          },
        },
      )

      // ── Ephemeral token path: SDK handles WebSocket lifecycle ──
      if (tokenData?.ephemeralToken) {
        logger.info('[Voice] Ephemeral token received, connecting via SDK', {
          model: tokenData.model,
          mode: tokenData.sessionConfig.mode,
          tokenPrefix: tokenData.ephemeralToken.slice(0, 15) + '...',
        })

        const { GoogleGenAI, Modality, ActivityHandling, TurnCoverage } = await import('@google/genai')
        const ai = new GoogleGenAI({
          apiKey: tokenData.ephemeralToken,
          httpOptions: { apiVersion: 'v1alpha' },
        })

        const config = tokenData.sessionConfig
        const patientContext = buildPatientContextSupplement(
          config.patient,
          contextSnapshot?.summaryText,
        )
        const systemText = config.mode === 'guided_checkpoint'
          ? buildGuidedCheckpointInstruction(config, isPt)
          : isPt
            ? `Você é um médico residente da AutaMedica fazendo uma anamnese por voz. Paciente: ${config.patient.name ?? 'sem nome'}. ${patientContext} Siga 8 blocos: motivo, doença atual, antecedentes, medicações, alergias, hábitos, revisão por sistemas, encerramento. UMA pergunta por turno. Português do Brasil natural.`
            : `Sos un médico residente de AutaMedica haciendo una anamnesis por voz. Paciente: ${config.patient.name ?? 'sin nombre'}. ${patientContext} Seguí 8 bloques: motivo, enfermedad actual, antecedentes, medicación, alergias, hábitos, revisión por sistemas, cierre. UNA pregunta por turno. Español argentino informal.`

        const session = await ai.live.connect({
          model: tokenData.model,
          config: {
            responseModalities: [Modality.AUDIO],
            systemInstruction: { parts: [{ text: systemText }] },
            inputAudioTranscription: {},
            realtimeInputConfig: {
              // We endpoint client-side, so Gemini expects explicit activityStart/activityEnd.
              automaticActivityDetection: { disabled: true },
              activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
              turnCoverage: TurnCoverage.TURN_INCLUDES_ONLY_ACTIVITY,
            },
          },
          callbacks: {
            onopen() {
              logger.info('[Voice] SDK Live session opened')
            },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            onmessage(msg: any) {
              if (msg.serverContent?.modelTurn?.parts) {
                triggerHaptic([20, 50, 20]);
                setModelTurns((prev) => prev + 1)
                const parts = msg.serverContent?.modelTurn?.parts ?? []
                for (const part of parts) {
                  if (part.functionCall?.name === 'complete_checkpoint') {
                    const summary = part.functionCall.args?.summary ?? (isPt ? 'Esclarecimento registrado.' : 'Aclaración registrada.')
                    
                    // Log function call to ledger
                    if (ledgerContext && ledgerSessionIdRef.current) {
                      fetchApi('/api/patients/conversation-events', {
                        method: 'POST',
                        body: {
                          sessionId: ledgerSessionIdRef.current,
                          caseId: ledgerContext.caseId,
                          patientId: ledgerContext.patientId,
                          role: 'assistant',
                          channel: 'voice',
                          event_type: 'function_call',
                          rawText: `complete_checkpoint: ${summary}`,
                          segment: ledgerContext.segment || null,
                          metadata: { functionName: 'complete_checkpoint', args: part.functionCall.args }
                        }
                      }).catch(() => {})
                    }

                    completeSession(summary)
                    return
                  }
                  if (part.inlineData?.data) playAudio(base64ToFloat32(part.inlineData.data))
                  if (part.text) {
                    const normalizedText = part.text.replace(LIVE_COMPLETION_TAG, '').trim()
                    if (normalizedText) addEntry('assistant', normalizedText)
                    if (part.text.includes(LIVE_COMPLETION_TAG)) {
                      completeSession(normalizedText)
                      return
                    }
                  }
                }
              }
              const transcriptText = getTranscriptionText(msg.serverContent?.inputTranscription)
              if (transcriptText) {
                addEntry('user', transcriptText)
              }
            },
            onerror(err: unknown) {
              const errDetail = err instanceof Error
                ? { message: err.message, name: err.name, stack: err.stack?.split('\n').slice(0, 3).join(' | ') }
                : err
              logger.error('[Voice] SDK Live session error', errDetail)
              
              // Log error to ledger
              if (ledgerContext && ledgerSessionIdRef.current) {
                fetchApi('/api/patients/conversation-events', {
                  method: 'POST',
                  body: {
                    sessionId: ledgerSessionIdRef.current,
                    caseId: ledgerContext.caseId,
                    patientId: ledgerContext.patientId,
                    role: 'system',
                    channel: 'voice',
                    event_type: 'error',
                    rawText: String(err),
                    metadata: { error: errDetail }
                  }
                }).catch(() => {})
              }

              setError(isPt ? 'A sessão de voz foi interrompida.' : 'La sesión de voz se interrumpió.')
              cleanup()
              setState('idle')
              setMode(null)
              setStarted(false)
            },
            onclose(ev: unknown) {
              const closeEv = ev as { code?: number; reason?: string } | undefined
              logger.warn('[Voice] SDK Live session closed', {
                code: closeEv?.code,
                reason: closeEv?.reason,
                wasCompleted: stateRef.current === 'completed',
              })
              if (stateRef.current !== 'completed') {
                setMode(null)
                setStarted(false)
                setState('idle')
              }
            },
          },
        })

        // Store session for sending audio
        ;(wsRef as unknown as { current: unknown }).current = session

        // Step 4: Audio pipeline with SDK
        const ctx = new AudioContext({ sampleRate: 16000 })
        audioCtxRef.current = ctx
        const source = ctx.createMediaStreamSource(stream)

        await ctx.audioWorklet.addModule('/vad-processor.js')
        const vadNode = new AudioWorkletNode(ctx, 'vad-processor')

        vadNode.port.onmessage = (event: MessageEvent<{ rms: number; buffer: Float32Array }>) => {
          const { rms, buffer: inputData } = event.data
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const liveSession = wsRef.current as any
          const isAssistantPlaying = activeSourcesRef.current.size > 0
          const isPlaybackCoolingDown = Date.now() < playbackGuardUntilRef.current
          if (isAssistantPlaying || isPlaybackCoolingDown) {
            vadActiveRef.current = false
            return
          }
          const isSpeaking = rms > vadThreshold

          if (isSpeaking) {
            lastAudioTimeRef.current = Date.now()
            if (!vadActiveRef.current) {
              vadActiveRef.current = true; triggerHaptic(10);
              stopAllAudio()
              if (liveSession?.sendRealtimeInput) {
                liveSession.sendRealtimeInput({ activityStart: {} })
              }
            }
          } else if (vadActiveRef.current && Date.now() - lastAudioTimeRef.current > 800) {
            // User stopped speaking — close the manual VAD turn so Gemini can respond.
            vadActiveRef.current = false
            if (liveSession?.sendRealtimeInput) {
              liveSession.sendRealtimeInput({ activityEnd: {} })
            }
          }

          if ((isSpeaking || vadActiveRef.current) && liveSession?.sendRealtimeInput) {
            const resampled = resample(inputData, ctx.sampleRate, 16000)
            liveSession.sendRealtimeInput({ audio: { data: float32ToBase64Pcm16(resampled), mimeType: 'audio/pcm;rate=16000' } })
          }
        }

        source.connect(vadNode)
        vadNode.connect(ctx.destination)

        // Gemini Live (constrained) does not accept clientContent — only realtimeInput audio.
        // The model will speak first after hearing the patient's mic input.
        // We add a UI prompt so the patient knows to start talking.
        addEntry(
          'assistant',
          isPt
            ? 'Olá, sou o assistente da AutaMedica. Conte-me, como posso ajudar você?'
            : 'Hola, soy el asistente de AutaMedica. Contame, ¿en qué puedo ayudarte?',
        )

        setMode('live')
        setStarted(true)
        setState('live')
        logger.info('[Voice] SDK Gemini Live connected — ephemeral token')
        return
      }

      // ── Legacy worker proxy path (fallback if no ephemeral token) ──
      if (!tokenData?.wsUrl) throw new Error('No wsUrl and no ephemeralToken')

      // Step 3: Connect WebSocket
      const ws = new WebSocket(tokenData.wsUrl)
      wsRef.current = ws

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => { ws.close(); reject(new Error('timeout')) }, 8000)

        ws.onopen = () => {
          ws.send(JSON.stringify({ type: 'session_config', data: tokenData.sessionConfig }))
        }
        ws.onmessage = async (event) => {
          try {
            let textData = event.data;
            if (textData instanceof Blob) {
              textData = await textData.text();
            } else if (textData instanceof ArrayBuffer) {
              textData = new TextDecoder().decode(textData);
            }
            const msg = JSON.parse(textData)
            if (msg.type === 'connected') { clearTimeout(timeout); resolve(); return }
            if (msg.type === 'error') { clearTimeout(timeout); reject(new Error(msg.data || 'WS error')); return }
          } catch { /* ignore parse errors during setup */ }
        }
        ws.onerror = () => { clearTimeout(timeout); reject(new Error('WS error')) }
      })

      // Step 4: WS connected — setup audio pipeline
      // `ctx` was already synchronously created/resumed at the top of this function
      if (!ctx) throw new Error('AudioContext not initialized')
      const audioCtx = ctx
      const source = audioCtx.createMediaStreamSource(stream)
      
      await audioCtx.audioWorklet.addModule('/vad-processor.js')
      const vadNode = new AudioWorkletNode(audioCtx, 'vad-processor')

      vadNode.port.onmessage = (event: MessageEvent<{ rms: number; buffer: Float32Array }>) => {
        const { rms, buffer: inputData } = event.data

        // ── Anti-feedback: suppress VAD while Gemini audio is playing ──
        // Without this, the mic picks up speaker output → VAD fires →
        // sends Gemini's own voice back → Gemini interprets as barge-in → stops talking.
        const isGeminiPlaying = activeSourcesRef.current.size > 0
        const isPlaybackCoolingDown = Date.now() < playbackGuardUntilRef.current
        if (isGeminiPlaying || isPlaybackCoolingDown) {
          // Don't process mic input while assistant is speaking.
          // User must wait for Gemini to finish, or the barge-in threshold
          // needs to be much higher (handled below).
          vadActiveRef.current = false
          return
        }

        const isSpeaking = rms > vadThreshold

        if (isSpeaking) {
          lastAudioTimeRef.current = Date.now()
          if (!vadActiveRef.current) {
            vadActiveRef.current = true; triggerHaptic(10);
            stopAllAudio()
          }
        } else if (vadActiveRef.current && Date.now() - lastAudioTimeRef.current > 1000) {
          vadActiveRef.current = false
        }

        if (wsRef.current?.readyState === WebSocket.OPEN && (isSpeaking || vadActiveRef.current)) {
          const resampled = resample(inputData, audioCtx.sampleRate, 16000)
          wsRef.current.send(JSON.stringify({
            realtimeInput: {
              audio: {
                mimeType: 'audio/pcm;rate=16000',
                data: float32ToBase64Pcm16(resampled)
              }
            },
          }))
        }
      }
      
      // ── AGGRESSIVE audio processing chain ──
      // ONLY human speech (300Hz–3kHz) passes. Everything else gets crushed.

      // 1. Steep high-pass 300Hz — kills ALL low-frequency noise
      //    Fans, AC, traffic, footsteps, room resonance = gone
      const highpass = audioCtx.createBiquadFilter()
      highpass.type = 'highpass'
      highpass.frequency.value = 300
      highpass.Q.value = 1.0

      // 2. Second high-pass 300Hz (cascaded = steeper slope, -24dB/oct)
      const highpass2 = audioCtx.createBiquadFilter()
      highpass2.type = 'highpass'
      highpass2.frequency.value = 300
      highpass2.Q.value = 0.7

      // 3. Steep low-pass 3kHz — kills clicks, hiss, keyboard, mouse
      const lowpass = audioCtx.createBiquadFilter()
      lowpass.type = 'lowpass'
      lowpass.frequency.value = 3000
      lowpass.Q.value = 1.0

      // 4. Second low-pass 3kHz (cascaded = -24dB/oct)
      const lowpass2 = audioCtx.createBiquadFilter()
      lowpass2.type = 'lowpass'
      lowpass2.frequency.value = 3000
      lowpass2.Q.value = 0.7

      // 5. EQ: Narrow voice boost at 1kHz (+6dB, Q=2)
      //    Makes speech stand out clearly above any residual noise
      const voiceBoost = audioCtx.createBiquadFilter()
      voiceBoost.type = 'peaking'
      voiceBoost.frequency.value = 1000
      voiceBoost.Q.value = 2.0
      voiceBoost.gain.value = 6

      // 6. EQ: Notch at 2.5kHz (-8dB) — where keyboard clicks live
      const clickNotch = audioCtx.createBiquadFilter()
      clickNotch.type = 'peaking'
      clickNotch.frequency.value = 2500
      clickNotch.Q.value = 3.0
      clickNotch.gain.value = -8

      // 7. Hard compressor — ratio 12:1 acts as a limiter
      //    Crushes sudden noises (cough, door, object falling)
      const compressor = audioCtx.createDynamicsCompressor()
      compressor.threshold.value = -20
      compressor.knee.value = 5
      compressor.ratio.value = 12
      compressor.attack.value = 0.001
      compressor.release.value = 0.1

      // 8. Noise gate via gain — silence anything below threshold
      //    The VAD already gates, but this pre-gates the signal
      const gateGain = audioCtx.createGain()
      gateGain.gain.value = 2.5

      // Chain: source → 2x highpass → 2x lowpass → voice boost → click notch → compressor → gate/gain → VAD
      source.connect(highpass)
      highpass.connect(highpass2)
      highpass2.connect(lowpass)
      lowpass.connect(lowpass2)
      lowpass2.connect(voiceBoost)
      voiceBoost.connect(clickNotch)
      clickNotch.connect(compressor)
      compressor.connect(gateGain)
      gateGain.connect(vadNode)
      vadNode.connect(audioCtx.destination)

      // Step 5: Handle Gemini Live responses
      ws.onmessage = async (event) => {
        try {
          // Gemini may send ArrayBuffer/Blob via Cloudflare DO relay — decode to string
          let raw: string
          if (typeof event.data === 'string') {
            raw = event.data
          } else if (event.data instanceof Blob) {
            raw = await event.data.text()
          } else if (event.data instanceof ArrayBuffer) {
            raw = new TextDecoder().decode(event.data)
          } else {
            logger.warn('[Voice] Unknown WS message type', typeof event.data)
            return
          }

          const msg = JSON.parse(raw) as {
            type?: string
            data?: unknown
            serverContent?: {
              modelTurn?: { parts?: Array<{ inlineData?: { data?: string }; text?: string; functionCall?: { name: string; args?: unknown } }> }
              inputTranscription?: string
            }
          }

          if (msg.type === 'error') {
            logger.warn('[Voice] Live session error', msg.data)
            setError(
              isPt
                ? 'A sessão de voz foi interrompida. Você pode mudar para texto.'
                : 'La sesión de voz se interrumpió. Podés pasar a texto.',
            )
            stateRef.current = 'idle'
            cleanup()
            setMode(null)
            setStarted(false)
            setState('idle')
            return
          }
          if (msg.type === 'session-end') { finishRef.current(); return }

          if (msg.serverContent?.modelTurn?.parts) {
                triggerHaptic([20, 50, 20]);
            setModelTurns((prev) => prev + 1)
            for (const part of msg.serverContent.modelTurn.parts) {
              if (part.functionCall?.name === 'complete_checkpoint') {
                const args = part.functionCall.args as Record<string, string> | undefined
                const summary = args?.summary ?? (isPt ? 'Esclarecimento registrado.' : 'Aclaración registrada.')
                completeSession(summary)
                return
              }
              if (part.inlineData?.data) playAudio(base64ToFloat32(part.inlineData.data))
              if (part.text) {
                const normalizedText = part.text.replace(LIVE_COMPLETION_TAG, '').trim()
                if (normalizedText) {
                  addEntry('assistant', normalizedText)
                }
                if (part.text.includes(LIVE_COMPLETION_TAG)) {
                  completeSession(normalizedText)
                  return
                }
              }
            }
          }
          if (msg.serverContent?.inputTranscription) {
            addEntry('user', msg.serverContent.inputTranscription)
          }
        } catch { /* ignore */ }
      }
      ws.onclose = () => {
        if (stateRef.current !== 'completed') {
          setMode(null)
          setStarted(false)
          setState('idle')
        }
      }

      setMode('live')
      setStarted(true)
      setState('live')
      logger.info('[Voice] Gemini Live connected — real-time audio active')

      // Nudge: send a realtimeInput.text to trigger Gemini's first response.
      // The system instruction tells Gemini to greet the patient and ask the first question.
      // After this, the mic audio stream takes over via VAD → realtimeInput.audio.
      ws.send(JSON.stringify({
        realtimeInput: { text: isPt ? 'Olá, estou pronto para a anamnese.' : 'Hola, estoy listo para la anamnesis.' },
      }))
      logger.info('[Voice] Sent initial text nudge to trigger Gemini first turn')
    } catch (err) {
      // Capture detailed error info — SDK errors can be opaque
      const errorDetail = {
        message: err instanceof Error ? err.message : String(err),
        name: err instanceof Error ? err.name : typeof err,
        stack: err instanceof Error ? err.stack?.split('\n').slice(0, 4).join(' | ') : undefined,
        raw: JSON.stringify(err, Object.getOwnPropertyNames(err instanceof Error ? err : {})),
        cause: (err as { cause?: unknown })?.cause,
        status: (err as { status?: number })?.status,
        statusText: (err as { statusText?: string })?.statusText,
      }
      logger.error('[Voice] Live mode failed — detailed error:', errorDetail)
      logger.warn('[Voice] Falling back to relay mode')
      // Stop mic tracks — relay will use STT instead
      stream.getTracks().forEach(t => t.stop())
      mediaStreamRef.current = null
      wsRef.current = null
      await startRelayModeRef.current()
    }
  }, [
    checkpoint,
    cleanup,
    coverageSummary,
    forceRelay,
    playAudio,
    stopAllAudio,
    vadThreshold,
    ledgerContext,
    isPt,
  ])

  useEffect(() => {
    if (!isGuidedCheckpoint || started || autoStartAttemptedRef.current) return
    autoStartAttemptedRef.current = true
    void start()
  }, [isGuidedCheckpoint, started, start])

  // ── TTS (relay mode only) ──
  const speakTTS = useCallback((text: string, autoListen = true) => {
    if (!('speechSynthesis' in window)) {
      if (autoListen) startSTTRef.current()
      else setState('idle')
      return
    }

    const segments = segmentForTTS(text)
    if (segments.length === 0) {
      if (autoListen) startSTTRef.current()
      else setState('idle')
      return
    }

    stopTTS()
    setState('speaking')
    const synthesis = window.speechSynthesis
    const sessionId = ttsSessionRef.current
    const queue = [...segments]

    const finishSpeech = () => {
      clearTTSTimeout()
      if (autoListen) startSTTRef.current()
      else setState('idle')
    }

    const speakNext = () => {
      if (ttsSessionRef.current !== sessionId) return

      const nextSegment = queue.shift()
      if (!nextSegment) {
        finishSpeech()
        return
      }

      const utterance = new SpeechSynthesisUtterance(nextSegment)
      utterance.lang = speechLang
      utterance.rate = 1.0
      utterance.onstart = () => {
        clearTTSTimeout()
        const watchdogMs = Math.max(6_000, Math.min(18_000, sanitizeForTTS(nextSegment).length * 90))
        ttsTimeoutRef.current = window.setTimeout(() => {
          if (ttsSessionRef.current !== sessionId) return
          logger.warn('[Voice] TTS watchdog fired; falling back to next step', { nextSegment })
          synthesis.cancel()
          finishSpeech()
        }, watchdogMs)
      }
      utterance.onend = () => {
        clearTTSTimeout()
        window.setTimeout(speakNext, 60)
      }
      utterance.onerror = () => {
        logger.warn('[Voice] TTS utterance failed', { nextSegment })
        finishSpeech()
      }

      synthesis.speak(utterance)
      synthesis.resume()
    }

    speakNext()
  }, [clearTTSTimeout, speechLang, stopTTS])

  // ══════════════════════════════════════════════
  // RELAY MODE (fallback)
  // ══════════════════════════════════════════════
  const startRelayMode = useCallback(async () => {
    setState('processing')
    try {
      // Read guidance directly from prop to avoid stale ref race
      const questionsForRelay = guidance?.questions?.map((q) => q.text) ?? guidanceQuestions.current
      const gapsForRelay = guidance?.gaps ?? coverageGaps.current
      const summaryForRelay = contextSnapshot?.summaryText ?? guidance?.coverageSummary ?? coverageSummary
      logger.info('[Voice] startRelayMode — guidance context', {
        hasGuidanceProp: !!guidance,
        questionsFromProp: guidance?.questions?.length ?? 0,
        questionsFromRef: guidanceQuestions.current.length,
        questionsForRelay: questionsForRelay.length,
        gapsForRelay: gapsForRelay.length,
        checkpoint,
      })

      const result = await fetchApi<RelayResponse>(
        '/api/patients/anamnesis/live-relay',
        {
          method: 'POST',
          body: {
            text: '',
            patientContext: true,
            caseId: ledgerContext?.caseId,
            checkpoint,
            guidanceQuestions: questionsForRelay,
            coverageGaps: gapsForRelay,
            coverageSummary: summaryForRelay,
            transientData,
          },
        },
      )
      if (!result?.text) throw new Error('No response')
      setMode('relay')
      setStarted(true)
      setRelayOpeningTurnCount(1)
      setModelTurns(result.modelTurnCount ?? 1)
      setRelayHistory(result.history ?? [])
      addEntry('assistant', result.text)
      speakTTS(result.text, true)
    } catch (err) {
      logger.error('[Voice] Relay start failed', err)
      setError(isPt ? 'Não foi possível conectar com o assistente' : 'No se pudo conectar con el asistente')
      setState('idle')
    }
  }, [addEntry, checkpoint, coverageSummary, guidance, speakTTS, isPt])

  useEffect(() => {
    startRelayModeRef.current = startRelayMode
  }, [startRelayMode])

  const completeSession = useCallback((summary?: string | null, fields?: Record<string, string> | null) => {
    if (typeof summary === 'string') {
      summaryTextRef.current = summary
      setSummaryText(summary)
    }
    if (fields) {
      extractedFieldsRef.current = fields
      setExtractedFields(fields)
    }

    stateRef.current = 'completed'
    if (isGuidedCheckpoint) {
      finishRef.current()
      return
    }

    setState('completed')
  }, [isGuidedCheckpoint])

  // ── Send to relay ──
  const sendRelayMessage = useCallback(async (text: string) => {
    if (!text.trim()) return
    recognitionRef.current?.stop()
    recognitionRef.current = null
    stopTTS()

    addEntry('user', text.trim())
    setCurrentInput('')
    setState('processing')

    try {
      const result = await fetchApi<RelayResponse>(
        '/api/patients/anamnesis/live-relay',
        {
          method: 'POST',
          body: {
            text: text.trim(),
            history: relayHistory,
            checkpoint,
            openingPromptSent: relayOpeningTurnCount > 0,
            guidanceQuestions: guidanceQuestions.current,
            coverageGaps: coverageGaps.current,
            coverageSummary,
          },
        },
      )
      if (!result?.text) throw new Error('No response')

      setRelayHistory(result.history)
      setModelTurns(result.modelTurnCount)
      addEntry('assistant', result.text)

      if (result.isComplete) {
        if (!isGuidedCheckpoint) {
          speakTTS(result.text, false)
        }
        completeSession(result.text, result.extractedFields ?? null)
        return
      }
      speakTTS(result.text, true)
    } catch {
      setError(isPt ? 'Não foi possível enviar. Tente novamente.' : 'No se pudo enviar. Intentá de nuevo.')
      setState('idle')
    }
  }, [addEntry, checkpoint, completeSession, coverageSummary, isGuidedCheckpoint, relayHistory, relayOpeningTurnCount, speakTTS, stopTTS, isPt])

  // ── STT (relay mode only) — auto-sends when patient stops ──
  const startSTT = useCallback(() => {
    const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!SR) { setState('idle'); return }

    const r = new SR()
    r.lang = speechLang
    r.continuous = false
    r.interimResults = true
    recognitionRef.current = r

    let finalText = ''
    r.onresult = (e: SpeechRecognitionEvent) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript
        else interim = e.results[i][0].transcript
      }
      setCurrentInput(finalText || interim)
      currentInputRef.current = finalText || interim
    }
    r.onerror = (e: SpeechRecognitionErrorEvent) => {
      if (e.error !== 'aborted' && e.error !== 'no-speech') logger.warn('[Voice] STT error', e.error)
      setState('idle')
    }
    r.onend = () => {
      const input = (finalText || currentInputRef.current).trim()
      if (input) sendRelayMessage(input)
      else setState('idle')
    }
    r.start()
    setState('listening')
  }, [sendRelayMessage, speechLang])

  useEffect(() => {
    startSTTRef.current = startSTT
  }, [startSTT])

  // ── Finish ──
  const finish = useCallback(() => {
    if (finishGuardRef.current) return
    finishGuardRef.current = true
    stateRef.current = 'completed'
    cleanup()
    const entries = transcriptRef.current
    
    // Try to use the model's explicit summary function call output.
    // If empty, fallback to the transcript but filter out obvious meta-conversational / UI friction text.
    const metaFrictionPattern = /^(hola|buenas|te escucho|qué me falta|qué preguntas|ya te contesté|ya fue contestada|sí|claro|no sé|repite|repitelo)/i
    const validClinicalTranscript = entries
      .filter(e => e.role === 'user' && !metaFrictionPattern.test(e.text))
      .map(e => e.text)
      .join(' ')
      .trim()

    onDataExtracted({
      chiefComplaint: summaryTextRef.current || validClinicalTranscript || (entries.find(e => e.role === 'user')?.text ?? ''),
      transcript: entries,
      detectedSections: [],
      extractedFields: extractedFieldsRef.current ?? undefined,
    })
  }, [cleanup, onDataExtracted])

  useEffect(() => {
    finishRef.current = finish
  }, [finish])

  const earlyExit = useCallback(() => { cleanup(); onSwitchToText() }, [cleanup, onSwitchToText])

  const isLive = mode === 'live'
  const expectedModelTurns = isGuidedCheckpoint ? 4 : TOTAL_BLOCKS
  const progress = Math.min(Math.round((modelTurns / expectedModelTurns) * 100), 100)

  // Derived orb states for voice UI
  const [orbBotSpeaking, setOrbBotSpeaking] = useState(false)
  const [orbUserSpeaking, setOrbUserSpeaking] = useState(false)

  useEffect(() => {
    if (!isLive) return
    const interval = window.setInterval(() => {
      setOrbBotSpeaking(activeSourcesRef.current.size > 0)
      setOrbUserSpeaking(vadActiveRef.current)
    }, 100)
    return () => window.clearInterval(interval)
  }, [isLive])


  // ══════════ COMPLETED ══════════
  if (state === 'completed') {
    return (
      <div className="mx-auto w-full max-w-lg space-y-6 px-4 sm:px-0">
        <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-4 sm:p-6 text-center">
          <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-sky-100">
            <CheckCircle2 className="h-8 w-8 text-sky-600" />
          </div>
          <h3 className="text-lg font-bold text-stone-900 mb-2">
            {isPt ? 'Anamnese concluída' : 'Anamnesis completada'}
          </h3>
          <p className="text-sm text-stone-500 mb-4">
            {isPt ? 'Suas respostas foram registradas.' : 'Tus respuestas fueron registradas.'}
          </p>
          {summaryText && (
            <div className="rounded-xl border border-stone-200 bg-white p-4 text-left text-sm text-stone-700 mb-4">{summaryText}</div>
          )}
          <button onClick={finish} className="w-full rounded-xl bg-sky-600 px-6 py-3 text-sm font-semibold text-white hover:bg-sky-700">
            {isPt ? 'Salvar e voltar' : 'Guardar y volver'}
          </button>
        </div>
      </div>
    )
  }

  // ══════════ PRE-START ══════════
  if (!started) {
    const showRetry = isGuidedCheckpoint && state !== 'connecting'
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 px-4 sm:px-0">
        <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-white p-4 sm:p-6 text-center">
          <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-sky-100">
            {state === 'connecting'
              ? <Loader2 className="h-8 w-8 animate-spin text-sky-600" />
              : <Mic className="h-8 w-8 text-sky-600" />}
          </div>
          <h3 className="text-lg font-bold text-stone-900 mb-2">
            {isGuidedCheckpoint
              ? (isPt ? 'Preparando voz' : 'Preparando voz')
              : (isPt ? 'Anamnese por voz' : 'Anamnesis por voz')}
          </h3>
            <p className="text-sm text-stone-500 mb-5">
              {isGuidedCheckpoint
                ? (isPt ? 'Responda por voz às perguntas restantes.' : 'Respondé por voz las preguntas que faltan.')
                : (isPt ? 'Fale naturalmente e avance passo a passo.' : 'Hablá naturalmente y avanzá paso a paso.')}
            </p>
          {isGuidedCheckpoint ? (
            <div className="space-y-3">
              <p className="text-xs text-stone-400">
                {state === 'connecting'
                  ? (isPt ? 'Ativando microfone e conexão...' : 'Activando micrófono y conexión...')
                  : (isPt ? 'Se algo falhar, você pode tentar novamente.' : 'Si algo falla, podés volver a intentarlo.')}
              </p>
              {showRetry && (
                <button
                  onClick={() => { triggerHaptic(10); start(); }}
                  className="mx-auto flex items-center gap-2 rounded-full bg-sky-600 px-6 py-3 text-sm font-semibold text-white shadow-lg hover:bg-sky-700 disabled:opacity-50"
                >
                  <Mic className="h-4 w-4" />
                  {isPt ? 'Tentar novamente' : 'Reintentar'}
                </button>
              )}
            </div>
          ) : (
            <button onClick={() => { triggerHaptic(10); start(); }} disabled={state === 'connecting'} className="mx-auto flex items-center gap-2 rounded-full bg-sky-600 px-8 py-4 text-base font-semibold text-white shadow-lg hover:bg-sky-700 disabled:opacity-50">
              {state === 'connecting' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
              Iniciar
            </button>
          )}
        </div>
        {error && <p className="text-xs text-red-500 text-center">{error}</p>}
        <button onClick={onSwitchToText} className="w-full text-center text-sm text-stone-400 underline hover:text-stone-600">
          <ArrowLeft className="inline h-3 w-3 mr-1" />{isPt ? 'Voltar' : 'Volver'}
        </button>
      </div>
    )
  }

  // ══════════ LIVE MODE — Figma Make editorial design ══════════
  if (isLive) {
    const orbIsSpeaking = orbBotSpeaking || orbUserSpeaking
    const lastEntry = transcript.length > 0 ? transcript[transcript.length - 1] : null

    return (
      <div className="flex min-h-[calc(100vh-64px)] flex-col bg-gradient-to-br from-neutral-50 via-white to-sky-50">
        {/* Header - Minimal */}
        <header className="px-6 py-5">
          <div className="mx-auto flex max-w-4xl items-center justify-between">
            <div className="flex items-center gap-3">
              <span className={`h-2 w-2 rounded-full ${orbBotSpeaking ? 'bg-sky-500' : orbUserSpeaking ? 'bg-neutral-900' : 'bg-neutral-300'}`} />
              <span className="text-sm text-neutral-500">
                {orbBotSpeaking
                  ? (isPt ? 'Assistente falando...' : 'Asistente hablando...')
                  : orbUserSpeaking
                    ? (isPt ? 'Ouvindo...' : 'Escuchando...')
                    : (isPt ? 'Aguardando resposta...' : 'Esperando respuesta...')}
              </span>
            </div>
            <div className="text-xs text-neutral-400">
              {Math.min(modelTurns, expectedModelTurns)} / {expectedModelTurns}
            </div>
          </div>
        </header>

        {/* Main Voice Interface */}
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-40">
          {/* Voice Orb */}
          <div className="relative mb-14">
            {/* Outer pulse rings — only when speaking */}
            <AnimatePresence>
              {orbIsSpeaking && (
                <>
                  <motion.div
                    className={`absolute rounded-full ${orbBotSpeaking ? 'bg-sky-500/15' : 'bg-neutral-900/15'}`}
                    style={{ width: 280, height: 280, left: -60, top: -60 }}
                    initial={{ scale: 1, opacity: 0.5 }}
                    animate={{ scale: 1.6, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 2, repeat: Infinity }}
                  />
                  <motion.div
                    className={`absolute rounded-full ${orbBotSpeaking ? 'bg-sky-500/10' : 'bg-neutral-900/10'}`}
                    style={{ width: 280, height: 280, left: -60, top: -60 }}
                    initial={{ scale: 1, opacity: 0.3 }}
                    animate={{ scale: 1.4, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 2, repeat: Infinity, delay: 0.5 }}
                  />
                </>
              )}
            </AnimatePresence>

            {/* Main Orb */}
            <motion.div
              className={`flex h-40 w-40 items-center justify-center rounded-full ${
                orbBotSpeaking
                  ? 'bg-gradient-to-br from-sky-400 to-sky-600 shadow-2xl shadow-sky-500/30'
                  : orbUserSpeaking
                  ? 'bg-gradient-to-br from-neutral-800 to-neutral-900 shadow-2xl shadow-neutral-900/30'
                  : 'bg-gradient-to-br from-neutral-100 to-neutral-200 shadow-lg'
              }`}
              animate={{
                scale: orbIsSpeaking ? [1, 1.04, 1] : 1,
              }}
              transition={{
                duration: 1.5,
                repeat: orbIsSpeaking ? Infinity : 0,
              }}
            >
              {/* Waveform bars when speaking */}
              {orbIsSpeaking ? (
                <div className="flex items-center justify-center gap-1">
                  {[...Array(5)].map((_, i) => (
                    <motion.div
                      key={i}
                      className="w-1 rounded-full bg-white"
                      animate={{ height: [20, 40, 20] }}
                      transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.1 }}
                    />
                  ))}
                </div>
              ) : (
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring' }}
                >
                  <Mic className="h-16 w-16 text-neutral-400" strokeWidth={1} />
                </motion.div>
              )}
            </motion.div>

            {/* Pulsing ring when idle/listening */}
            {!orbIsSpeaking && (
              <motion.div
                className="absolute rounded-full border-2 border-neutral-200"
                style={{ width: 176, height: 176, left: -18, top: -18 }}
                animate={{ scale: [1, 1.08, 1], opacity: [0.4, 0, 0.4] }}
                transition={{ duration: 2.5, repeat: Infinity }}
              />
            )}
          </div>

          {/* Current Transcript — large editorial text */}
          <motion.div
            className="mx-auto mb-10 max-w-2xl text-center"
            key={lastEntry?.text ?? 'init'}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <p className={`text-xl leading-relaxed sm:text-2xl lg:text-3xl ${
              orbBotSpeaking ? 'text-sky-900' :
              orbUserSpeaking ? 'text-neutral-900' :
              'text-neutral-400'
            }`}>
              {lastEntry?.text ?? (isPt ? 'Iniciando conversa...' : 'Iniciando conversación...')}
            </p>
          </motion.div>

          {/* VAD sensitivity — compact */}
          <div className="mx-auto w-full max-w-xs space-y-1">
            <div className="flex justify-between text-[11px] text-neutral-400">
              <span>{isPt ? 'Sensibilidade' : 'Sensibilidad'}</span>
              <span>{Math.round(vadThreshold * 1000)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="0.1"
              step="0.001"
              value={vadThreshold}
              onChange={(e) => setVadThreshold(parseFloat(e.target.value))}
              className="w-full accent-sky-500"
            />
          </div>
        </div>

        {/* Bottom: transcript history + actions */}
        <div className="fixed bottom-0 left-0 right-0 border-t border-neutral-100 bg-white/80 backdrop-blur-xl">
          <div className="mx-auto max-w-4xl px-6 py-4">
            <div
              ref={chatEndRef}
              className="mb-3 max-h-28 space-y-1.5 overflow-y-auto"
            >
              {transcript.slice(-4).map((entry, i) => (
                <div key={i} className="text-sm">
                  <span className={`font-medium ${
                    entry.role === 'assistant' ? 'text-sky-600' : 'text-neutral-900'
                  }`}>
                    {entry.role === 'assistant' ? (isPt ? 'Assistente' : 'Asistente') : (isPt ? 'Você' : 'Vos')}:
                  </span>
                  <span className="ml-2 text-neutral-500">{entry.text}</span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-center gap-3">
              {isGuidedCheckpoint && transcript.length > 0 && (
                <button
                  onClick={() => {
                    completeSession(
                      transcript
                        .filter((entry) => entry.role === 'assistant')
                        .slice(-1)[0]?.text ?? (isPt ? 'Esclarecimento registrado.' : 'Aclaración registrada.'),
                    )
                  }}
                  className="rounded-full bg-neutral-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800"
                >
                  {isPt ? 'Salvar e voltar' : 'Guardar y volver'}
                </button>
              )}
              <button onClick={earlyExit} className="text-xs text-neutral-400 hover:text-neutral-600">
                {isPt ? 'Sair' : 'Salir'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ══════════ RELAY MODE (fallback) ══════════
  return (
    <div className="mx-auto w-full max-w-lg space-y-3 sm:space-y-4 px-4 sm:px-0">
      {/* Progress */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs text-stone-400">
          <span>
            {isPt ? 'Pergunta' : 'Pregunta'} {Math.min(modelTurns, expectedModelTurns)} de ~{expectedModelTurns}
          </span>
          <span>{progress}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-stone-100">
          <div className="h-1.5 rounded-full bg-sky-500 transition-all duration-500" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Chat */}
      <div className="space-y-3 max-h-[40vh] sm:max-h-72 overflow-y-auto rounded-xl border border-stone-200 bg-white p-3 sm:p-4">
        {transcript.map((entry, i) => (
          <div key={i} className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
              entry.role === 'user' ? 'bg-sky-500 text-white' : 'bg-stone-100 text-stone-800'
            }`}>{entry.text}</div>
          </div>
        ))}
        {state === 'processing' && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-stone-100 px-4 py-2.5"><Loader2 className="h-4 w-4 animate-spin text-stone-400" /></div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {currentInput && (
        <div className="rounded-xl border border-sky-100 bg-sky-50/50 p-3">
          <p className="text-sm text-sky-700 italic">{currentInput}</p>
        </div>
      )}

      {/* Status indicator */}
      <div className="flex flex-col items-center gap-2 py-2">
        <div className={`h-14 w-14 rounded-full flex items-center justify-center transition-all ${
          state === 'listening' ? 'bg-red-500 animate-pulse shadow-lg shadow-red-200'
          : state === 'speaking' ? 'bg-sky-400 animate-pulse'
          : 'bg-stone-200'
        }`}>
          <Mic className="h-7 w-7 text-white" />
        </div>
        <p className="text-xs text-stone-400">
          {state === 'listening' && (isPt ? 'Ouvindo...' : 'Escuchando...')}
          {state === 'processing' && (isPt ? 'Processando...' : 'Procesando...')}
          {state === 'speaking' && (isPt ? 'Respondendo...' : 'Respondiendo...')}
          {state === 'idle' && (isPt ? 'Aguardando...' : 'Esperando...')}
        </p>
      </div>

      <div className="flex justify-center">
        <button onClick={earlyExit} className="text-xs text-stone-400 hover:text-stone-600">
          {isPt ? 'Sair' : 'Salir'}
        </button>
      </div>

      {error && <p className="text-xs text-red-500 text-center">{error}</p>}
    </div>
  )
}
