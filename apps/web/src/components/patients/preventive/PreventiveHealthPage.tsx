'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePatientSession } from '@/hooks/patients/usePatientSession'
import { usePreventiveScreenings, type CompleteScreeningDetails } from '@/hooks/patients/usePreventiveScreenings'
import { usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy'
import { PermissionError, PortalPermission } from '@/components/patients/PortalPermission'
import { PreventiveScreenings, type PreventiveScreeningView } from './PreventiveScreenings'
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index'
import { normalizeCareCountry } from '@/i18n/patient-localization'
import { BookOpen, Shield, ShieldCheck } from 'lucide-react'

const GUIDELINE_META = {
  AR: {
    es: {
      scope: 'Argentina · Ministerio de Salud de la Nación / INC',
      reviewedAt: '2026-12-23',
      owner: 'Equipo Editorial Clínico AutaMedica',
    },
    pt: {
      scope: 'Argentina · Ministério da Saúde da Nação / INC',
      reviewedAt: '2026-12-23',
      owner: 'Equipe Editorial Clínica AutaMedica',
    },
  },
  BR: {
    es: {
      scope: 'Brasil · Ministério da Saúde / INCA / Cadernos de Atenção Básica',
      reviewedAt: '2026-12-23',
      owner: 'Equipo Editorial Clínico AutaMedica',
    },
    pt: {
      scope: 'Brasil · Ministério da Saúde / INCA / Cadernos de Atenção Básica',
      reviewedAt: '2026-12-23',
      owner: 'Equipe Editorial Clínica AutaMedica',
    },
  },
} as const

function mapScreeningStatus(status: string): PreventiveScreeningView['status'] {
  if (status === 'completed') return 'up_to_date'
  if (status === 'scheduled') return 'due_soon'
  if (status === 'not_applicable') return 'not_applicable'
  return 'overdue'
}

export default function PreventiveHealthPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es')
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale))
  }, [propLocale])

  const isPt = activeLocale === 'pt'
  const { dict } = getClientI18n(activeLocale)
  const copy = dict.patientPortal.preventive

  const { patient } = usePatientSession()
  const privacy = usePortalPrivacy(activeLocale)
  const {
    myScreenings,
    recommendations,
    isLoading,
    error,
    markAsCompleted,
    recordCatalogCompleted,
    markNotApplicable,
    cancelScreening,
  } = usePreventiveScreenings({
    locale: activeLocale,
    patientId: patient?.id,
  })

  const careCountry = normalizeCareCountry(patient?.careCountry) ?? (isPt ? 'BR' : 'AR')
  const guideline = GUIDELINE_META[careCountry][activeLocale]

  const allScreeningViews = useMemo<PreventiveScreeningView[]>(
    () =>
      myScreenings.map((s) => ({
        id: s.id,
        screeningId: s.screening_id,
        isRecommendation: false,
        title: s.screening?.name ?? copy.fallbackTitle,
        description: s.screening?.description ?? '',
        recommended_frequency: s.screening?.recommended_frequency ?? '',
        status: mapScreeningStatus(s.status),
        priority: s.screening?.is_mandatory ? ('high' as const) : ('medium' as const),
        last_done_date: s.completed_date ?? undefined,
        next_due_date: s.next_due_date ?? s.scheduled_date ?? null,
        notes: s.notes ?? null,
        result_summary: s.result_summary ?? null,
        guideline_source: guideline.scope,
      })),
    [myScreenings, copy.fallbackTitle, guideline.scope],
  )

  const activeViews = useMemo(
    () => allScreeningViews.filter((item) => item.status !== 'not_applicable'),
    [allScreeningViews],
  )

  const dismissedViews = useMemo(
    () => allScreeningViews.filter((item) => item.status === 'not_applicable'),
    [allScreeningViews],
  )

  const recommendationViews = useMemo<PreventiveScreeningView[]>(
    () =>
      recommendations.map((r) => ({
        id: r.screening.id,
        screeningId: r.screening.id,
        isRecommendation: true,
        title: r.screening.name,
        description: r.screening.description,
        recommended_frequency: r.screening.recommended_frequency,
        status: 'due_soon' as const,
        priority: r.urgency,
        next_due_date: r.next_due_date ?? null,
        guideline_source: guideline.scope,
      })),
    [recommendations, guideline.scope],
  )

  const counters = useMemo(() => {
    const pending =
      activeViews.filter((s) => s.status === 'overdue').length + recommendationViews.length
    const scheduled = activeViews.filter((s) => s.status === 'due_soon').length
    const completed = activeViews.filter((s) => s.status === 'up_to_date').length
    const dismissed = dismissedViews.length
    return { pending, scheduled, completed, dismissed }
  }, [activeViews, recommendationViews, dismissedViews])

  async function handleRecordCompleted(
    screening: PreventiveScreeningView,
    details: CompleteScreeningDetails,
  ) {
    if (screening.isRecommendation && screening.screeningId) {
      return recordCatalogCompleted(screening.screeningId, details)
    }
    return markAsCompleted(screening.id, details)
  }

  async function handleMarkNotApplicable(screening: PreventiveScreeningView, reason: string) {
    if (screening.isRecommendation && screening.screeningId) {
      return markNotApplicable({ screeningId: screening.screeningId, reason })
    }
    return markNotApplicable({ patientScreeningId: screening.id, reason })
  }

  async function handleReactivate(screening: PreventiveScreeningView) {
    return cancelScreening(screening.id)
  }

  return (
    <div className="min-h-screen bg-white pb-20 pt-4 md:pt-10">
      <div className="mx-auto max-w-5xl px-6">
        {/* Header Minimalista */}
        <header className="mb-8 flex flex-col gap-4 border-b border-sky-100 pb-6 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-200 bg-sky-50">
                <Shield className="h-4 w-4 text-[#0EA5E9]" />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">
                {copy.title}
              </h1>
            </div>
            <p className="mt-2 max-w-xl text-sm font-medium text-neutral-600">
              {copy.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-neutral-900">
              {isPt ? 'Pendentes:' : 'Pendientes:'} {counters.pending}
            </span>
            <span className="rounded-full border border-sky-200 bg-white px-3 py-1 text-neutral-800">
              {isPt ? 'Agendados:' : 'Agendados:'} {counters.scheduled}
            </span>
            <span className="rounded-full border border-sky-200 bg-white px-3 py-1 text-neutral-800">
              {isPt ? 'Realizados:' : 'Realizados:'} {counters.completed}
            </span>
            {counters.dismissed > 0 && (
              <span className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-neutral-600">
                {isPt ? 'Não aplicáveis:' : 'No aplicables:'} {counters.dismissed}
              </span>
            )}
          </div>
        </header>

        {/* Privacy, reminders opt-in/out & guideline metadata */}
        <section className="mb-8 space-y-4 rounded-2xl border border-sky-200 bg-sky-50/50 p-5 text-sm text-neutral-800">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" aria-hidden="true" />
            <p className="leading-6">
              {isPt
                ? 'Estes registros preventivos são privados: apenas você (e profissionais autorizados durante o atendimento) pode visualizá-los. Nunca são exibidos na comunidade ou em perfil público.'
                : 'Estos registros preventivos son privados: solo vos (y profesionales autorizados durante la atención) pueden consultarlos. Nunca aparecen en comunidad ni en un perfil público.'}
              {' '}
              <a
                href="/patients/profile#privacy"
                className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700"
              >
                {isPt ? 'Gerenciar privacidade' : 'Gestionar privacidad'}
              </a>
            </p>
          </div>

          <div className="rounded-xl border border-sky-100 bg-white p-3.5 text-xs leading-5 text-neutral-700 space-y-1">
            <p className="flex items-center gap-1.5 font-semibold text-neutral-900">
              <BookOpen className="h-3.5 w-3.5 text-[#0EA5E9]" aria-hidden="true" />
              {isPt ? 'Escopo das recomendações preventivas' : 'Alcance de las recomendaciones preventivas'}
            </p>
            <p>
              <strong>{isPt ? 'Diretriz e país:' : 'Guía y país:'}</strong> {guideline.scope}
              {' · '}
              <strong>{isPt ? 'Revisão editorial:' : 'Revisión editorial:'}</strong> {guideline.reviewedAt}
              {' · '}
              <strong>{isPt ? 'Responsável:' : 'Responsable:'}</strong> {guideline.owner}
            </p>
            <p>
              {isPt
                ? 'As sugestões abaixo são recomendações gerais por faixa etária e perfil. Elas não substituem uma ordem médica individual; confirme a indicação e a periodicidade com seu médico.'
                : 'Las sugerencias de esta sección son recomendaciones generales por edad y perfil. No reemplazan una orden médica individual; confirmá indicación y periodicidad con tu médico.'}
            </p>
          </div>

          <PortalPermission scope="prevention" privacy={privacy} locale={activeLocale} />
          <PermissionError privacy={privacy} locale={activeLocale} />
        </section>

        <main>
          {isLoading && (
            <div className="flex flex-col items-center justify-center py-20">
              <div className="h-5 w-5 animate-spin rounded-full border-2 border-sky-200 border-t-[#0EA5E9]" />
              <span className="mt-4 text-xs font-semibold uppercase tracking-widest text-neutral-500">{copy.loading}</span>
            </div>
          )}

          {error && !isLoading && (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
              <p className="text-sm font-semibold text-red-800">{error}</p>
            </div>
          )}

          {!isLoading && !error && allScreeningViews.length === 0 && recommendationViews.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-sky-200 py-24 text-center">
              <div className="mb-6 rounded-2xl bg-sky-50 p-4">
                <Shield className="h-8 w-8 text-[#0EA5E9]" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900">{copy.emptyTitle}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm text-neutral-600">
                {copy.emptyDesc}
              </p>
            </div>
          )}

          {!isLoading && !error && (allScreeningViews.length > 0 || recommendationViews.length > 0) && (
            <div className="space-y-12">
              {activeViews.length > 0 && (
                <section>
                  <div className="mb-6 flex items-center gap-4">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-600">
                      {copy.activeSection}
                    </h2>
                    <div className="h-px flex-1 bg-sky-100" />
                  </div>
                  <PreventiveScreenings
                    screenings={activeViews}
                    locale={activeLocale}
                    onRecordCompleted={handleRecordCompleted}
                    onMarkNotApplicable={handleMarkNotApplicable}
                    onReactivate={handleReactivate}
                  />
                </section>
              )}

              {recommendationViews.length > 0 && (
                <section>
                  <div className="mb-6 flex items-center gap-4">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-600">
                      {copy.suggestionsSection}
                    </h2>
                    <div className="h-px flex-1 bg-sky-100" />
                  </div>
                  <PreventiveScreenings
                    locale={activeLocale}
                    screenings={recommendationViews}
                    onRecordCompleted={handleRecordCompleted}
                    onMarkNotApplicable={handleMarkNotApplicable}
                  />
                </section>
              )}

              {dismissedViews.length > 0 && (
                <section>
                  <div className="mb-6 flex items-center gap-4">
                    <h2 className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-500">
                      {isPt ? 'Dispensados / não aplicáveis' : 'Exceptuados / no aplicables'}
                    </h2>
                    <div className="h-px flex-1 bg-neutral-100" />
                  </div>
                  <PreventiveScreenings
                    locale={activeLocale}
                    screenings={dismissedViews}
                    onReactivate={handleReactivate}
                  />
                </section>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
