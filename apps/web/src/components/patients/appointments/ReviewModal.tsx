'use client'

import { useEffect, useState } from 'react'
import { X, Star, Send } from 'lucide-react'
import { useModalAccessibility } from '@/hooks/patients/useModalAccessibility'
import type { AppointmentWithDoctor } from '@/lib/patients/types/appointment'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatPlural } from '@/i18n/formatters'
import { ButtonAM, MotionFeedbackContainer, StateFeedback } from '@/components/ui'

interface ReviewModalProps {
  isOpen: boolean
  onClose: () => void
  appointment: AppointmentWithDoctor
  onSubmit: (data: {
    appointment_id: string
    overall_rating: number
    punctuality_rating?: number
    communication_rating?: number
    professionalism_rating?: number
    clinical_quality_rating?: number
    comment?: string
    is_anonymous?: boolean
  }) => Promise<boolean>
  submitting: boolean
  error: string | null
  locale?: Locale
}

interface RatingCategory {
  key: string
  label: { es: string; pt: string }
  required: boolean
}

const CATEGORIES: RatingCategory[] = [
  { key: 'overall_rating', label: { es: 'Experiencia general', pt: 'Experiência geral' }, required: true },
  { key: 'punctuality_rating', label: { es: 'Puntualidad', pt: 'Pontualidade' }, required: false },
  { key: 'communication_rating', label: { es: 'Comunicación', pt: 'Comunicação' }, required: false },
  { key: 'professionalism_rating', label: { es: 'Profesionalismo', pt: 'Profissionalismo' }, required: false },
  { key: 'clinical_quality_rating', label: { es: 'Calidad clínica', pt: 'Qualidade clínica' }, required: false },
]

function StarSelector({
  value,
  onChange,
  label,
  required,
  locale,
}: {
  value: number
  onChange: (v: number) => void
  label: string
  required: boolean
  locale: Locale
}) {
  const [hover, setHover] = useState(0)
  const isPt = locale === 'pt'

  return (
    <div className="flex items-center justify-between py-2.5" role="group" aria-label={label}>
      <span className="text-sm font-medium text-[var(--au-text-secondary)]">
        {label}
        {required && <span className="ml-1 text-[var(--au-danger-text)]" aria-hidden="true">*</span>}
      </span>
      <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            onMouseEnter={() => setHover(star)}
            className="rounded-md p-1 transition-transform motion-reduce:transition-none hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)] focus-visible:ring-offset-1"
            aria-label={formatPlural(
              locale,
              star,
              isPt
                ? { one: '{n} estrela', other: '{n} estrelas' }
                : { one: '{n} estrella', other: '{n} estrellas' },
            )}
            aria-pressed={value === star}
          >
            <Star
              className={`h-6 w-6 transition-colors motion-reduce:transition-none ${
                star <= (hover || value)
                  ? 'fill-[var(--au-brand-primary,#0ea5e9)] text-[var(--au-brand-primary,#0ea5e9)]'
                  : 'fill-none text-[var(--au-border-interactive)]'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

export function ReviewModal({
  isOpen,
  onClose,
  appointment,
  onSubmit,
  submitting,
  error,
  locale: propLocale,
}: ReviewModalProps) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale))
  }, [propLocale])
  const isPt = locale === 'pt'

  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [comment, setComment] = useState('')
  const [isAnonymous, setIsAnonymous] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  const { modalRef } = useModalAccessibility({ isOpen, onClose })

  const fallbackDoctor = isPt ? 'o médico' : 'el médico'
  const doctorName = appointment.doctor
    ? `${appointment.doctor.first_name ?? ''} ${appointment.doctor.last_name ?? ''}`.trim() || fallbackDoctor
    : fallbackDoctor

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ratings.overall_rating) return

    const success = await onSubmit({
      appointment_id: appointment.id,
      overall_rating: ratings.overall_rating,
      punctuality_rating: ratings.punctuality_rating,
      communication_rating: ratings.communication_rating,
      professionalism_rating: ratings.professionalism_rating,
      clinical_quality_rating: ratings.clinical_quality_rating,
      comment: comment.trim() || undefined,
      is_anonymous: isAnonymous,
    })

    if (success) {
      setSubmitted(true)
      setTimeout(() => {
        onClose()
        setSubmitted(false)
        setRatings({})
        setComment('')
        setIsAnonymous(false)
      }, 1500)
    }
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-modal-title"
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--au-sky-border,#bae6fd)] bg-[var(--au-bg)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--au-sky-border,#bae6fd)] p-6">
          <h2 id="review-modal-title" className="text-xl font-bold text-[var(--au-text-primary)]">
            {isPt ? 'Avaliar consulta' : 'Evaluar consulta'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar janela' : 'Cerrar modal'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[var(--au-text-muted)] transition-colors hover:bg-[var(--au-sky-subtle,#f0f9ff)] hover:text-[var(--au-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--au-focus-ring)]"
            disabled={submitting}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6">
            <StateFeedback
              kind="success"
              locale={locale}
              compact
              title={isPt ? 'Avaliação enviada' : 'Evaluación enviada'}
              description={isPt ? 'Obrigado pelo seu feedback' : 'Gracias por tu feedback'}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            <p className="text-sm text-[var(--au-text-muted)]">
              {isPt ? `Avalie sua consulta com ${doctorName}` : `Evaluá tu consulta con ${doctorName}`}
            </p>

            <div className="divide-y divide-[var(--au-sky-border,#bae6fd)]/60">
              {CATEGORIES.map((cat) => (
                <StarSelector
                  key={cat.key}
                  value={ratings[cat.key] ?? 0}
                  onChange={(v) => setRatings((prev) => ({ ...prev, [cat.key]: v }))}
                  label={cat.label[locale]}
                  required={cat.required}
                  locale={locale}
                />
              ))}
            </div>

            <div>
              <label htmlFor="review-comment" className="mb-1.5 block text-sm font-medium text-[var(--au-text-primary)]">
                {isPt ? 'Comentário (opcional)' : 'Comentario (opcional)'}
              </label>
              <textarea
                id="review-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder={isPt ? 'Compartilhe sua experiência...' : 'Comparte tu experiencia...'}
                className="w-full resize-none rounded-xl border border-[var(--au-border-interactive)] bg-[var(--au-bg)] px-4 py-2.5 text-sm text-[var(--au-text-primary)] placeholder:text-[var(--au-text-muted)] focus:border-[var(--au-focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--au-focus-ring)]/25"
              />
              <p className="mt-1 text-right text-xs text-[var(--au-text-muted)]">{comment.length}/1000</p>
            </div>

            <label htmlFor="review-anonymous" className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[var(--au-text-secondary)]">
              <input
                id="review-anonymous"
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--au-border-interactive)] accent-[var(--au-brand-primary,#0ea5e9)] focus:ring-[var(--au-focus-ring)]"
              />
              {isPt ? 'Enviar anonimamente' : 'Enviar de forma anónima'}
            </label>

            {error && (
              <MotionFeedbackContainer
                role="alert"
                ariaLive="assertive"
                className="rounded-xl border border-[var(--au-danger-border)] bg-[var(--au-danger-surface)] p-3 text-sm font-medium text-[var(--au-danger-text)]"
              >
                {error}
              </MotionFeedbackContainer>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <ButtonAM
                type="button"
                variant="secondary"
                fullWidth
                onClick={onClose}
                disabled={submitting}
              >
                Cancelar
              </ButtonAM>
              <ButtonAM
                type="submit"
                variant="primary"
                fullWidth
                locale={locale}
                loading={submitting}
                loadingLabel={isPt ? 'Enviando...' : 'Enviando...'}
                disabled={submitting || !ratings.overall_rating}
                icon={<Send className="h-4 w-4" aria-hidden="true" />}
              >
                {isPt ? 'Enviar avaliação' : 'Enviar evaluación'}
              </ButtonAM>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
