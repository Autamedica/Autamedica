'use client'

import { patientSpecialty } from '@/i18n/patient-catalog'
import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import { useChat } from '@/hooks/doctors/useChat'
import { Send, Loader2, User, Stethoscope, MessageSquare, X, Minus } from 'lucide-react'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { chatRepo, type AssignedChatDoctor } from '@/lib/doctors/lib/repos/chat'
import { motion, AnimatePresence } from 'framer-motion'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatLocalDate, formatPlural } from '@/i18n/formatters'
import { getClientBrowserTimeZone, resolvePatientLocalization } from '@/i18n/patient-localization'
import { countUnreadDoctorMessages } from '@/lib/patients/services/patient-counters'

function getChatReadStorageKey(sessionId: string): string {
  return `autamedica:patient-chat-read:${sessionId}`
}

export function PatientDoctorChat({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  const [browserTimeZone, setBrowserTimeZone] = useState<string | null>(null)
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
    setBrowserTimeZone(getClientBrowserTimeZone())
  }, [propLocale])
  const isPt = locale === 'pt'
  const { patient } = usePatientSession()
  const [isOpen, setIsOpen] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const [input, setInput] = useState('')
  const [assignedDoctor, setAssignedDoctor] = useState<AssignedChatDoctor | null>(null)
  const [doctorLoading, setDoctorLoading] = useState(false)
  const [doctorError, setDoctorError] = useState<string | null>(null)
  const [lastReadAtMs, setLastReadAtMs] = useState<number>(0)
  const doctorId = assignedDoctor?.doctorId ?? ''

  const localization = useMemo(
    () =>
      resolvePatientLocalization({
        locale,
        careCountry: patient?.careCountry ?? null,
        patientTimeZone: patient?.timezone ?? null,
        browserTimeZone,
      }),
    [locale, patient?.careCountry, patient?.timezone, browserTimeZone],
  )

  const { messages, loading, sending, error, sendMessage, sessionId } = useChat({
    patientId: patient?.id || "",
    doctorId: doctorId,
    caseId: "general_followup",
    role: 'patient'
  })

  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!sessionId || typeof window === 'undefined') {
      setLastReadAtMs(0)
      return
    }
    try {
      const stored = window.localStorage.getItem(getChatReadStorageKey(sessionId))
      const parsed = stored ? Number(stored) : 0
      setLastReadAtMs(Number.isFinite(parsed) && parsed > 0 ? parsed : 0)
    } catch {
      setLastReadAtMs(0)
    }
  }, [sessionId])

  const markConversationRead = useCallback(() => {
    let latestMs = Date.now()
    for (const msg of messages) {
      const parsed = Date.parse(msg.createdAt)
      if (Number.isFinite(parsed) && parsed > latestMs) {
        latestMs = parsed
      }
    }
    setLastReadAtMs((prev) => Math.max(prev, latestMs))
    if (sessionId && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(getChatReadStorageKey(sessionId), String(latestMs))
      } catch {
        // Ignore blocked storage
      }
    }
  }, [messages, sessionId])

  useEffect(() => {
    if (!patient?.id) return

    let cancelled = false
    setDoctorLoading(true)
    setDoctorError(null)
    setAssignedDoctor(null)

    chatRepo.getAssignedDoctor(patient.id)
      .then((doctor) => {
        if (!cancelled) setAssignedDoctor(doctor)
      })
      .catch(() => {
        if (!cancelled) {
          setDoctorError(
            isPt ? 'Não encontramos seu médico responsável.' : 'No pudimos encontrar tu médico asignado.',
          )
        }
      })
      .finally(() => {
        if (!cancelled) setDoctorLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [patient?.id, isPt])

  useEffect(() => {
    if (isOpen && !isMinimized) {
      scrollRef.current?.scrollIntoView({ behavior: 'smooth' })
      markConversationRead()
    }
  }, [messages, isOpen, isMinimized, markConversationRead])

  const unreadCount = useMemo(
    () => countUnreadDoctorMessages(messages, lastReadAtMs),
    [messages, lastReadAtMs],
  )

  const floatingButtonAriaLabel = useMemo(() => {
    const base = isPt ? 'Abrir chat com seu médico' : 'Abrir chat con tu médico'
    if (unreadCount <= 0) return base
    const suffix = formatPlural(
      locale,
      unreadCount,
      isPt
        ? { one: '{n} mensagem não lida', other: '{n} mensagens não lidas' }
        : { one: '{n} mensaje sin leer', other: '{n} mensajes sin leer' },
    )
    return `${base} (${suffix})`
  }, [isPt, locale, unreadCount])

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!input.trim() || sending || !doctorId) return
    const text = input
    setInput('')
    try {
      await sendMessage(text)
      markConversationRead()
    } catch {
      setInput(text)
    }
  }

  if (!patient) return null

  return (
    <>
      {/* Floating Button */}
      <motion.button
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        onClick={() => {
          setIsOpen(true)
          setIsMinimized(false)
          markConversationRead()
        }}
        aria-label={floatingButtonAriaLabel}
        className={`fixed bottom-24 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] shadow-xl transition-colors motion-reduce:transition-none hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-2 sm:right-6 ${isOpen ? 'hidden' : 'flex'}`}
      >
        <MessageSquare className="h-6 w-6" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-[var(--au-icon-danger,#e5002b)] px-1 text-[10px] font-bold tabular-nums text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </motion.button>

      {/* Chat Window */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            className={`fixed inset-x-3 bottom-20 z-50 flex max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-2xl transition-all motion-reduce:transition-none sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-96 ${isMinimized ? 'h-14' : 'h-[min(520px,calc(100vh-7rem))]'}`}
          >
            {/* Header */}
            <div
              className="flex cursor-pointer items-center justify-between border-b border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] px-4 py-3 text-[var(--au-text-primary)]"
              onClick={() => isMinimized && setIsMinimized(false)}
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]">
                  <Stethoscope className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[var(--au-text-primary)]">{assignedDoctor?.label ?? (isPt ? 'Seu médico' : 'Tu médico')}</p>
                  <p className="text-[10px] font-medium text-[var(--au-text-muted)]">{patientSpecialty(assignedDoctor?.specialty, locale) || (isPt ? 'Consulta direta' : 'Consulta directa')}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={isPt ? 'Minimizar chat' : 'Minimizar chat'}
                  onClick={(e) => { e.stopPropagation(); setIsMinimized(!isMinimized) }}
                  className="rounded-lg p-1.5 text-[var(--au-text-secondary)] transition-colors hover:bg-[var(--au-sky-tint,#e0f2fe)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={isPt ? 'Fechar chat' : 'Cerrar chat'}
                  onClick={(e) => { e.stopPropagation(); setIsOpen(false) }}
                  className="rounded-lg p-1.5 text-[var(--au-text-secondary)] transition-colors hover:bg-[var(--au-sky-tint,#e0f2fe)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {!isMinimized && (
              <>
                {/* Messages */}
                <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--au-surface)] p-4">
                  {doctorLoading || loading ? (
                    <div className="flex h-full items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                    </div>
                  ) : doctorError || !assignedDoctor ? (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                      <p className="text-sm font-bold text-[var(--au-text-primary)]">{isPt ? 'Nenhum médico atribuído' : 'No hay médico asignado'}</p>
                      <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                        {isPt
                          ? 'Quando houver um profissional ativo na sua equipe de cuidado, este canal será habilitado automaticamente.'
                          : 'Cuando tengas un profesional activo en tu equipo de atención, este canal se habilita automáticamente.'}
                      </p>
                    </div>
                  ) : error ? (
                    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                      <p className="text-sm font-bold text-[var(--au-danger-text)]">{error}</p>
                      <p className="mt-1 text-xs text-[var(--au-text-muted)]">{isPt ? 'Tente novamente em alguns segundos.' : 'Intentá nuevamente en unos segundos.'}</p>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="mt-10 space-y-4 p-6 text-center">
                      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)]">
                        <MessageSquare className="h-8 w-8 text-[var(--au-icon-rx,#0ea5e9)]" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[var(--au-text-primary)]">{isPt ? 'Tem alguma dúvida?' : '¿Tenés alguna duda?'}</p>
                        <p className="mt-1 text-xs text-[var(--au-text-muted)]">
                          {isPt
                            ? `Escreva para ${assignedDoctor.label}. Responderá assim que possível.`
                            : `Escribile a ${assignedDoctor.label}. Te responderá lo antes posible.`}
                        </p>
                      </div>
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div key={msg.id} className={`flex ${msg.role === 'patient' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`flex max-w-[85%] gap-2 ${msg.role === 'patient' ? 'flex-row-reverse' : ''}`}>
                          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                            msg.role === 'patient'
                              ? 'bg-[var(--au-sky-tint,#e0f2fe)] text-[var(--au-text-primary)]'
                              : 'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-sky-subtle,#f0f9ff)] text-[var(--au-icon-rx,#0ea5e9)]'
                          }`}>
                            {msg.role === 'patient' ? <User className="h-3.5 w-3.5" aria-hidden="true" /> : <Stethoscope className="h-3.5 w-3.5" aria-hidden="true" />}
                          </div>
                          <div className={`rounded-2xl px-3 py-2 text-sm ${
                            msg.role === 'patient'
                              ? 'bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)]'
                              : 'border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] text-[var(--au-text-primary)] shadow-sm'
                          }`}>
                            <p>{msg.rawText}</p>
                            <p className={`mt-1 text-right text-[10px] tabular-nums ${
                              msg.role === 'patient'
                                ? 'text-[var(--au-brand-on-primary,#050505)]'
                                : 'text-[var(--au-text-muted)]'
                            }`}>
                              {formatLocalDate(
                                locale,
                                msg.createdAt,
                                { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
                                localization.timeZone,
                              )}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={scrollRef} />
                </div>

                {/* Input */}
                <form onSubmit={handleSend} className="border-t border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] p-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder={isPt ? 'Escreva sua mensagem...' : 'Escribe tu consulta...'}
                      className="flex-1 rounded-full border border-[var(--au-border-interactive)] bg-[var(--au-surface)] px-4 py-2 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] transition-all focus:border-[var(--au-focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--au-focus-ring)]/25"
                    />
                    <button
                      type="submit"
                      disabled={!input.trim() || sending || !doctorId}
                      aria-label={isPt ? 'Enviar mensagem' : 'Enviar mensaje'}
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-on-primary,#050505)] transition-colors hover:bg-[var(--au-brand-primary-pressed,#0284c7)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] disabled:opacity-50"
                    >
                      {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    </button>
                  </div>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
