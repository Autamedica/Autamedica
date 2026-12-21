'use client'

import { useEffect, useState } from 'react'
import { X, Star, Send } from 'lucide-react'
import { useModalAccessibility } from '@/hooks/patients/useModalAccessibility'
import type { AppointmentWithDoctor } from '@/lib/patients/types/appointment'
import { resolveClientLocale, type Locale } from '@/i18n/index'
import { formatPlural } from '@/i18n/formatters'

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
      <span className="text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-rose-700" aria-hidden="true">*</span>}
      </span>
      <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            onMouseEnter={() => setHover(star)}
            className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-1"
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
              className={`h-6 w-6 transition-colors ${
                star <= (hover || value)
                  ? 'fill-[#0EA5E9] text-[#0369A1]'
                  : 'fill-none text-slate-400'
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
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
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-sky-100 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-sky-100 p-6">
          <h2 id="review-modal-title" className="text-xl font-bold text-[#050505]">
            {isPt ? 'Avaliar consulta' : 'Evaluar consulta'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isPt ? 'Fechar janela' : 'Cerrar modal'}
            className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-sky-50 hover:text-[#0369A1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1]"
            disabled={submitting}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-8 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-sky-100">
              <Star className="h-6 w-6 fill-[#0EA5E9] text-[#0369A1]" />
            </div>
            <p className="text-lg font-semibold text-[#050505]">
              {isPt ? 'Avaliação enviada' : 'Evaluación enviada'}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {isPt ? 'Obrigado pelo seu feedback' : 'Gracias por tu feedback'}
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-6">
            <p className="text-sm text-slate-600">
              {isPt ? `Avalie sua consulta com ${doctorName}` : `Evaluá tu consulta con ${doctorName}`}
            </p>

            <div className="divide-y divide-sky-100">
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
              <label htmlFor="review-comment" className="mb-1 block text-sm font-medium text-slate-700">
                {isPt ? 'Comentário (opcional)' : 'Comentario (opcional)'}
              </label>
              <textarea
                id="review-comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder={isPt ? 'Compartilhe sua experiência...' : 'Comparte tu experiencia...'}
                className="w-full resize-none rounded-xl border border-sky-200 px-4 py-2.5 text-sm text-[#050505] placeholder:text-slate-500 focus:border-[#0369A1] focus:outline-none focus:ring-2 focus:ring-[#0369A1]/20"
              />
              <p className="text-right text-xs text-slate-500">{comment.length}/1000</p>
            </div>

            <label htmlFor="review-anonymous" className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                id="review-anonymous"
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="rounded border-sky-300 text-[#0369A1] focus:ring-[#0369A1]"
              />
              {isPt ? 'Enviar anonimamente' : 'Enviar de forma anónima'}
            </label>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {error}
              </p>
            )}

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="flex-1 rounded-xl border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0369A1] transition-colors hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] disabled:border-slate-300 disabled:bg-slate-100 disabled:text-slate-600"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || !ratings.overall_rating}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-[#0369A1] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#075985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0369A1] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600"
              >
                {submitting ? (
                  <>
                    <div className="h-4 w-4 animate-spin rounded-full border-b-2 border-white" />
                    {isPt ? 'Enviando...' : 'Enviando...'}
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {isPt ? 'Enviar avaliação' : 'Enviar evaluación'}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
