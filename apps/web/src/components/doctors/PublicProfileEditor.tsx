'use client'

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { CheckCircle2, ExternalLink, Loader2, Save, X } from 'lucide-react'
import type { Locale } from '@/i18n/index'
import { buildCleanDoctorProfileHref } from '@/lib/doctors/public-profile-view'
import {
  DOCTOR_SOCIAL_NETWORKS,
  DOCTOR_SOCIAL_NETWORK_LABELS,
  formatSocialUrlErrorMessage,
  validateAndNormalizeDoctorSocialUrl,
  validateDoctorSocialLinksInput,
  type DoctorSocialLinks,
  type DoctorSocialNetwork,
  type SocialUrlValidationErrorCode,
} from '@/lib/doctors/public-social-links'
import { mapDoctorApiError } from '@/lib/doctors/services/doctor-link-state'

type PublicProfileEditorData = {
  id: string
  first_name?: string | null
  last_name?: string | null
  avatar_url?: string | null
  // Generated from the saved credential; null until the license data is complete.
  care_country: 'AR' | 'BR' | null
  uf_brazil?: string | null
  enrollment_jurisdiction?: string | null
  licenses?: Array<{ license_type?: string | null; license_number?: string | null }>
  vademecum_validations_count?: number
  bio?: string | null
  years_experience?: number | null
  education?: unknown
  certifications?: unknown
  clinical_focus_areas?: unknown
  professional_experience?: unknown
  academic_activity?: unknown
  public_profile_enabled: boolean
  public_profile_slug?: string | null
  public_profile_accepts_consultations?: boolean | null
  public_profile_headline?: string | null
  public_profile_published_at?: string | null
  public_profile_updated_at?: string | null
  social_links?: Partial<DoctorSocialLinks> | null
  social_links_public_consent?: boolean | null
}

type EditorForm = {
  public_profile_headline: string
  bio: string
  years_experience: string
  education: string
  certifications: string
  clinical_focus_areas: string
  professional_experience: string
  academic_activity: string
  public_profile_enabled: boolean
  public_profile_accepts_consultations: boolean
  social_facebook: string
  social_linkedin: string
  social_instagram: string
  social_links_public_consent: boolean
}

const SOCIAL_FORM_FIELD_MAP: Record<
  DoctorSocialNetwork,
  'social_facebook' | 'social_linkedin' | 'social_instagram'
> = {
  facebook: 'social_facebook',
  linkedin: 'social_linkedin',
  instagram: 'social_instagram',
}

function isDoctorSocialNetwork(value: unknown): value is DoctorSocialNetwork {
  return value === 'facebook' || value === 'linkedin' || value === 'instagram'
}

function isSocialErrorCode(value: unknown): value is SocialUrlValidationErrorCode {
  return (
    value === 'invalid_url_format'
    || value === 'https_required'
    || value === 'domain_mismatch'
    || value === 'invalid_profile_path'
    || value === 'url_too_long'
  )
}

function entriesToText(value: unknown): string {
  const entries = Array.isArray(value) ? value : value && typeof value === 'object' ? [value] : []
  return entries.flatMap((item) => {
    if (typeof item === 'string') return item.trim() ? [item.trim()] : []
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const record = item as Record<string, unknown>
      const title = [record.title, record.name, record.degree, record.program, record.position, record.description]
        .find((entry) => typeof entry === 'string' && entry.trim())
      const institution = [record.institution, record.university, record.organization, record.hospital]
        .find((entry) => typeof entry === 'string' && entry.trim())
      const period = [record.period, record.year, record.date]
        .find((entry) => typeof entry === 'string' && entry.trim())
      const text = [title, institution, period].filter((entry) => typeof entry === 'string').join(' — ')
      return text ? [text] : []
    }
    return []
  }).join('\n')
}

function toLines(value: string): string[] {
  return value.split('\n').map((entry) => entry.trim()).filter(Boolean)
}

export function PublicProfileEditor({ locale: propLocale }: { locale?: Locale } = {}) {
  const [profile, setProfile] = useState<PublicProfileEditorData | null>(null)
  const [form, setForm] = useState<EditorForm>({
    public_profile_headline: '',
    bio: '',
    years_experience: '',
    education: '',
    certifications: '',
    clinical_focus_areas: '',
    professional_experience: '',
    academic_activity: '',
    public_profile_enabled: false,
    public_profile_accepts_consultations: true,
    social_facebook: '',
    social_linkedin: '',
    social_instagram: '',
    social_links_public_consent: false,
  })
  const [socialErrors, setSocialErrors] = useState<Partial<Record<DoctorSocialNetwork, string>>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorRef, setErrorRef] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [isPortuguese, setIsPortuguese] = useState(propLocale === 'pt')
  const uiLocale: Locale = isPortuguese ? 'pt' : 'es'

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    setErrorRef(null)
    try {
      const response = await fetch('/api/doctors/public-profile', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      })
      const payload = await response.json()
      if (!response.ok || !payload?.data) {
        const rawCode =
          typeof payload?.error === 'string'
            ? payload.error
            : payload?.error?.message || 'profile_load_failed'
        const correlationId =
          typeof payload?.correlationId === 'string'
            ? payload.correlationId
            : typeof payload?.error?.details?.correlationId === 'string'
              ? payload.error.details.correlationId
              : undefined
        const mapped = mapDoctorApiError(
          { message: rawCode, details: correlationId ? { correlationId } : undefined },
          uiLocale,
        )
        setErrorRef(mapped.correlationId ?? null)
        throw new Error(mapped.message)
      }
      const data = payload.data as PublicProfileEditorData
      setProfile(data)
      setForm({
        public_profile_headline: data.public_profile_headline ?? '',
        bio: data.bio ?? '',
        years_experience: data.years_experience == null ? '' : String(data.years_experience),
        education: entriesToText(data.education),
        certifications: entriesToText(data.certifications),
        clinical_focus_areas: entriesToText(data.clinical_focus_areas),
        professional_experience: entriesToText(data.professional_experience),
        academic_activity: entriesToText(data.academic_activity),
        public_profile_enabled: Boolean(data.public_profile_enabled),
        public_profile_accepts_consultations: data.public_profile_accepts_consultations !== false,
        social_facebook: data.social_links?.facebook ?? '',
        social_linkedin: data.social_links?.linkedin ?? '',
        social_instagram: data.social_links?.instagram ?? '',
        social_links_public_consent: data.social_links_public_consent === true,
      })
      setSocialErrors({})
    } catch (cause) {
      const mapped = mapDoctorApiError(cause, uiLocale)
      setError(mapped.message)
    } finally {
      setLoading(false)
    }
  }, [uiLocale])

  useEffect(() => {
    if (propLocale) {
      setIsPortuguese(propLocale === 'pt')
    } else {
      setIsPortuguese(document.documentElement.lang.toLowerCase().startsWith('pt'))
    }
    void load()
  }, [load, propLocale])

  const previewPath = useMemo(() => {
    if (profile?.care_country !== 'AR' && profile?.care_country !== 'BR') return ''
    return buildCleanDoctorProfileHref({
      care_country: profile.care_country,
      public_profile_slug: profile.public_profile_slug,
      first_name: profile.first_name,
      last_name: profile.last_name,
    })
  }, [profile])

  const formattedLicenses = useMemo(() => {
    if (!profile?.care_country || !Array.isArray(profile.licenses)) return []
    return profile.licenses.flatMap((entry) => {
      const type = typeof entry?.license_type === 'string' ? entry.license_type.trim().toUpperCase() : ''
      const number = typeof entry?.license_number === 'string' ? entry.license_number.trim() : ''
      if (!type || !number) return []
      if (profile.care_country === 'BR' && type === 'CRM') {
        const uf = typeof profile.uf_brazil === 'string' ? profile.uf_brazil.trim().toUpperCase() : ''
        return [uf ? `CRM/${uf} ${number}` : `CRM ${number}`]
      }
      return [`${type} ${number}`]
    })
  }, [profile])

  const jurisdictionLabel = useMemo(() => {
    if (!profile?.care_country) return ''
    if (profile.care_country === 'BR') {
      const uf = typeof profile.uf_brazil === 'string' ? profile.uf_brazil.trim().toUpperCase() : ''
      return uf ? `${uf}, Brasil` : 'Brasil'
    }
    const jur = typeof profile.enrollment_jurisdiction === 'string'
      ? profile.enrollment_jurisdiction.trim()
      : ''
    return jur ? `${jur}, Argentina` : 'Argentina'
  }, [profile])

  function handleSocialChange(network: DoctorSocialNetwork, value: string) {
    const fieldKey = SOCIAL_FORM_FIELD_MAP[network]
    setForm((current) => ({ ...current, [fieldKey]: value }))
    setSocialErrors((current) => {
      if (!current[network]) return current
      const next = { ...current }
      delete next[network]
      return next
    })
    setSaved(false)
  }

  function handleSocialBlur(network: DoctorSocialNetwork, currentValue: string) {
    const fieldKey = SOCIAL_FORM_FIELD_MAP[network]
    if (!currentValue.trim()) {
      setForm((current) => ({ ...current, [fieldKey]: '' }))
      setSocialErrors((current) => {
        if (!current[network]) return current
        const next = { ...current }
        delete next[network]
        return next
      })
      return
    }

    const result = validateAndNormalizeDoctorSocialUrl(network, currentValue)
    if (result.ok) {
      setForm((current) => ({ ...current, [fieldKey]: result.url ?? '' }))
      setSocialErrors((current) => {
        if (!current[network]) return current
        const next = { ...current }
        delete next[network]
        return next
      })
    } else {
      setSocialErrors((current) => ({
        ...current,
        [network]: formatSocialUrlErrorMessage(network, result.code, isPortuguese),
      }))
    }
  }

  function handleSocialClear(network: DoctorSocialNetwork) {
    const fieldKey = SOCIAL_FORM_FIELD_MAP[network]
    setForm((current) => ({ ...current, [fieldKey]: '' }))
    setSocialErrors((current) => {
      if (!current[network]) return current
      const next = { ...current }
      delete next[network]
      return next
    })
    setSaved(false)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!profile) return

    const socialValidation = validateDoctorSocialLinksInput({
      facebook: form.social_facebook,
      linkedin: form.social_linkedin,
      instagram: form.social_instagram,
    })

    if (!socialValidation.ok) {
      const nextFieldErrors: Partial<Record<DoctorSocialNetwork, string>> = {}
      for (const network of DOCTOR_SOCIAL_NETWORKS) {
        const code = socialValidation.errors[network]
        if (code) {
          nextFieldErrors[network] = formatSocialUrlErrorMessage(network, code, isPortuguese)
        }
      }
      setSocialErrors(nextFieldErrors)
      setError(
        formatSocialUrlErrorMessage(
          socialValidation.firstError.network,
          socialValidation.firstError.code,
          isPortuguese,
        ),
      )
      setSaved(false)
      return
    }

    const normalizedLinks: DoctorSocialLinks = {
      facebook: socialValidation.links.facebook ?? null,
      linkedin: socialValidation.links.linkedin ?? null,
      instagram: socialValidation.links.instagram ?? null,
    }

    setForm((current) => ({
      ...current,
      social_facebook: normalizedLinks.facebook ?? '',
      social_linkedin: normalizedLinks.linkedin ?? '',
      social_instagram: normalizedLinks.instagram ?? '',
    }))
    setSocialErrors({})

    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const response = await fetch('/api/doctors/public-profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          public_profile_headline: form.public_profile_headline,
          bio: form.bio,
          years_experience: form.years_experience === '' ? null : Number(form.years_experience),
          education: toLines(form.education),
          certifications: toLines(form.certifications),
          clinical_focus_areas: toLines(form.clinical_focus_areas),
          professional_experience: toLines(form.professional_experience),
          academic_activity: toLines(form.academic_activity),
          public_profile_enabled: form.public_profile_enabled,
          public_profile_accepts_consultations: form.public_profile_accepts_consultations,
          social_links: normalizedLinks,
          social_links_public_consent: form.social_links_public_consent,
        }),
      })
      const payload = await response.json()
      if (!response.ok) {
        if (isDoctorSocialNetwork(payload?.network) && isSocialErrorCode(payload?.code)) {
          const localizedMessage = formatSocialUrlErrorMessage(
            payload.network,
            payload.code,
            isPortuguese,
          )
          setSocialErrors({ [payload.network]: localizedMessage })
          throw new Error(localizedMessage)
        }
        throw new Error(
          typeof payload?.message === 'string' && payload.message.trim()
            ? payload.message
            : copy.error,
        )
      }

      const savedData = payload?.data as Partial<PublicProfileEditorData> | undefined
      setProfile((current) => (current ? { ...current, ...savedData } : current))
      if (savedData?.social_links) {
        setForm((current) => ({
          ...current,
          social_facebook: savedData.social_links?.facebook ?? '',
          social_linkedin: savedData.social_links?.linkedin ?? '',
          social_instagram: savedData.social_links?.instagram ?? '',
          social_links_public_consent:
            typeof savedData.social_links_public_consent === 'boolean'
              ? savedData.social_links_public_consent
              : current.social_links_public_consent,
        }))
      }
      setSaved(true)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : copy.error)
    } finally {
      setSaving(false)
    }
  }

  const copy = {
    title: isPortuguese ? 'Perfil profissional público' : 'Perfil profesional público',
    description: isPortuguese
      ? 'Apresente sua prática e trajetória com informações profissionais que você escolhe compartilhar.'
      : 'Presentá tu práctica y trayectoria con información profesional que elegís compartir.',
    loading: isPortuguese ? 'Carregando perfil…' : 'Cargando perfil…',
    headline: isPortuguese ? 'Titular profissional / Cargo editorial' : 'Titular profesional / Cargo editorial',
    headlinePlaceholder: isPortuguese
      ? 'Ex.: Fundador & Diretor Médico · AutaMedica'
      : 'Ej.: Fundador & Director Médico · AutaMedica',
    bio: isPortuguese ? 'Apresentação clínica' : 'Presentación clínica',
    years: isPortuguese ? 'Anos de exercício' : 'Años de ejercicio',
    education: isPortuguese ? 'Formação acadêmica' : 'Formación académica',
    certifications: isPortuguese ? 'Residência e pós-graduação' : 'Residencia y posgrados',
    focus: isPortuguese ? 'Áreas de atuação' : 'Áreas de atención',
    experience: isPortuguese ? 'Trajetória profissional' : 'Trayectoria profesional',
    academic: isPortuguese ? 'Atividade acadêmica e reconhecimentos' : 'Actividad académica y reconocimientos',
    hint: isPortuguese
      ? 'Um item por linha. Seções sem conteúdo não aparecem na página pública.'
      : 'Un dato por línea. Las secciones sin contenido no aparecen en la página pública.',
    publish: isPortuguese ? 'Publicar meu perfil' : 'Publicar mi perfil',
    acceptsConsultations: isPortuguese
      ? 'Exibir botão "Iniciar atendimento" (aceitar solicitações de consulta no perfil público)'
      : 'Mostrar botón "Solicitar consulta" (aceptar solicitudes de consulta en el perfil público)',
    acceptsConsultationsHint: isPortuguese
      ? 'Se desmarcado, o perfil funciona como credencial institucional verificada sem botões de agendamento.'
      : 'Si se desmarca, el perfil funciona como credencial institucional verificada sin botones de reserva.',
    retry: isPortuguese ? 'Tentar novamente' : 'Reintentar',
    save: isPortuguese ? 'Salvar alterações' : 'Guardar cambios',
    saving: isPortuguese ? 'Salvando…' : 'Guardando…',
    saved: isPortuguese ? 'Alterações salvas.' : 'Cambios guardados.',
    preview: isPortuguese ? 'Abrir meu perfil público' : 'Abrir mi perfil público',
    unavailable: isPortuguese ? 'Não foi possível carregar o perfil.' : 'No se pudo cargar el perfil.',
    error: isPortuguese ? 'Não foi possível salvar as alterações.' : 'No se pudieron guardar los cambios.',
    socialTitle: isPortuguese ? 'Redes sociais profissionais (opcional)' : 'Redes sociales profesionales (opcional)',
    socialHelp: isPortuguese
      ? 'Informe o endereço completo com https:// do seu perfil no Facebook, LinkedIn ou Instagram. Somente os links válidos e autorizados por você aparecem na página pública.'
      : 'Ingresá la dirección completa con https:// de tu perfil en Facebook, LinkedIn o Instagram. Solo los enlaces válidos y autorizados por vos se muestran en tu página pública.',
    socialConsentLabel: isPortuguese
      ? 'Autorizo exibir meus links de Facebook, LinkedIn e Instagram no meu perfil público e nos dados estruturados (sameAs).'
      : 'Autorizo mostrar mis enlaces de Facebook, LinkedIn e Instagram en mi perfil público y en los datos estructurados (sameAs).',
    socialConsentHint: isPortuguese
      ? 'Sem esta autorização explícita, os links podem ficar salvos aqui, mas não serão publicados.'
      : 'Sin esta autorización explícita, los enlaces pueden quedar guardados aquí pero no se publicarán.',
    clearLink: isPortuguese ? 'Limpar' : 'Borrar',
  }

  const socialFields: Array<{
    network: DoctorSocialNetwork
    label: string
    placeholder: string
    hint: string
  }> = [
    {
      network: 'facebook',
      label: DOCTOR_SOCIAL_NETWORK_LABELS.facebook,
      placeholder: isPortuguese ? 'https://www.facebook.com/seu-perfil' : 'https://www.facebook.com/tu-perfil',
      hint: isPortuguese ? 'Domínio oficial facebook.com ou fb.com.' : 'Dominio oficial facebook.com o fb.com.',
    },
    {
      network: 'linkedin',
      label: DOCTOR_SOCIAL_NETWORK_LABELS.linkedin,
      placeholder: isPortuguese ? 'https://www.linkedin.com/in/seu-perfil' : 'https://www.linkedin.com/in/tu-perfil',
      hint: isPortuguese ? 'Perfil pessoal em linkedin.com/in/…' : 'Perfil personal en linkedin.com/in/…',
    },
    {
      network: 'instagram',
      label: DOCTOR_SOCIAL_NETWORK_LABELS.instagram,
      placeholder: isPortuguese ? 'https://www.instagram.com/seu.usuario' : 'https://www.instagram.com/tu.usuario',
      hint: isPortuguese ? 'Perfil público em instagram.com/usuario.' : 'Perfil público en instagram.com/usuario.',
    },
  ]

  const fields = [
    {
      key: 'bio' as const,
      label: copy.bio,
      rows: 5,
      placeholder: isPortuguese ? 'Conte brevemente sobre sua prática clínica' : 'Contá brevemente cómo es tu práctica clínica',
    },
    {
      key: 'education' as const,
      label: copy.education,
      rows: 3,
      placeholder: isPortuguese ? 'Uma formação por linha: título — instituição — ano' : 'Una formación por línea: título — institución — año',
    },
    {
      key: 'certifications' as const,
      label: copy.certifications,
      rows: 3,
      placeholder: isPortuguese ? 'Uma residência ou pós-graduação por linha' : 'Una residencia o posgrado por línea',
    },
    {
      key: 'clinical_focus_areas' as const,
      label: copy.focus,
      rows: 3,
      placeholder: isPortuguese ? 'Ex.: cardiologia preventiva\nHipertensão arterial' : 'Ej.: Cardiología preventiva\nHipertensión arterial',
    },
    {
      key: 'professional_experience' as const,
      label: copy.experience,
      rows: 4,
      placeholder: isPortuguese ? 'Uma instituição ou função por linha' : 'Una institución o función por línea',
    },
    {
      key: 'academic_activity' as const,
      label: copy.academic,
      rows: 4,
      placeholder: isPortuguese ? 'Uma publicação, atividade docente ou reconhecimento por linha' : 'Una publicación, actividad docente o reconocimiento por línea',
    },
  ]

  return (
    <section className="mt-8 rounded-2xl border border-am-surface-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-am-surface-500">
          {copy.title}
        </p>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-am-surface-900">
          {copy.description}
        </h2>
        {loading ? (
          <div className="mt-6 flex items-center gap-2 py-5 text-sm text-am-surface-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {copy.loading}
          </div>
        ) : !profile ? (
          <div role="alert" data-testid="public-profile-load-error" className="mt-5 space-y-3">
            <p className="text-sm text-am-surface-600">{error || copy.unavailable}</p>
            {errorRef && (
              <p className="font-mono text-xs text-am-surface-500">
                {isPortuguese ? 'Ref. suporte:' : 'Ref. soporte:'} {errorRef.slice(0, 8)}
              </p>
            )}
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0284C7]"
            >
              {copy.retry}
            </button>
          </div>
        ) : (
          <form onSubmit={save} className="mt-6 space-y-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-sm text-am-surface-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-am-surface-900">
                    {isPortuguese ? 'Registro verificado e Vademécum' : 'Matrícula verificada y Vademécum'}
                  </p>
                  <p className="mt-1 text-xs text-am-surface-600">
                    {formattedLicenses.length > 0 ? formattedLicenses.join(' · ') : (isPortuguese ? 'Registro pendente de validação' : 'Matrícula pendiente de verificación')}
                    {jurisdictionLabel ? ` · ${jurisdictionLabel}` : ''}
                  </p>
                </div>
                <a
                  href="/doctors/vademecum"
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
                >
                  {isPortuguese ? 'Validar interações' : 'Validar interacciones'}
                </a>
              </div>
              <p className="mt-2 text-xs text-am-surface-600">
                {isPortuguese
                  ? `Interações validadas ativas: ${profile.vademecum_validations_count ?? 0}. Ao publicar seu perfil, suas validações aparecem com link para cada interação pública.`
                  : `Interacciones validadas activas: ${profile.vademecum_validations_count ?? 0}. Al publicar tu perfil, tus validaciones aparecen enlazadas a cada página pública de interacción.`}
              </p>
            </div>

            <p className="text-sm leading-6 text-am-surface-600">{copy.hint}</p>

            <label className="block border-t border-am-surface-200 py-4 text-sm font-semibold text-am-surface-800">
              {copy.headline}
              <input
                type="text"
                maxLength={160}
                value={form.public_profile_headline}
                onChange={(event) => setForm((current) => ({ ...current, public_profile_headline: event.target.value }))}
                placeholder={copy.headlinePlaceholder}
                className="mt-2 block w-full rounded-xl border border-am-surface-300 bg-white px-3.5 py-2.5 text-sm font-normal text-am-surface-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>

            <label className="block border-t border-am-surface-200 py-4 text-sm font-semibold text-am-surface-800">
              {copy.years}
              <input
                type="number"
                min={0}
                max={70}
                step={1}
                value={form.years_experience}
                onChange={(event) => setForm((current) => ({ ...current, years_experience: event.target.value }))}
                className="mt-2 block w-32 rounded-xl border border-am-surface-300 bg-white px-3.5 py-2.5 text-sm font-normal text-am-surface-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </label>

            {fields.map((field) => (
              <details key={field.key} className="group border-t border-am-surface-200 py-4">
                <summary className="cursor-pointer list-none text-sm font-semibold text-am-surface-800 marker:hidden">
                  {field.label}
                  <span className="float-right text-am-surface-400 group-open:rotate-180">⌄</span>
                </summary>
                <textarea
                  value={form[field.key]}
                  onChange={(event) => setForm((current) => ({ ...current, [field.key]: event.target.value }))}
                  rows={field.rows}
                  maxLength={field.key === 'clinical_focus_areas' ? 2400 : field.key === 'bio' ? 2000 : 7200}
                  placeholder={field.placeholder}
                  className="mt-3 w-full rounded-xl border border-am-surface-300 bg-white px-3.5 py-3 text-sm text-am-surface-900 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                />
              </details>
            ))}

            <div className="space-y-4 border-t border-am-surface-200 pt-5">
              <div>
                <h3 className="text-sm font-semibold text-am-surface-900">{copy.socialTitle}</h3>
                <p className="mt-1 text-xs leading-5 text-am-surface-600">{copy.socialHelp}</p>
              </div>

              <div className="space-y-3">
                {socialFields.map((item) => {
                  const fieldKey = SOCIAL_FORM_FIELD_MAP[item.network]
                  const value = form[fieldKey]
                  const fieldError = socialErrors[item.network]
                  const inputId = `social-${item.network}`
                  const errorId = `social-${item.network}-error`
                  const hintId = `social-${item.network}-hint`
                  return (
                    <div key={item.network}>
                      <label htmlFor={inputId} className="block text-sm font-semibold text-am-surface-800">
                        {item.label}
                      </label>
                      <div className="mt-1.5 flex items-center gap-2">
                        <input
                          id={inputId}
                          name={`social_${item.network}`}
                          type="text"
                          inputMode="url"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          maxLength={240}
                          value={value}
                          onChange={(event) => handleSocialChange(item.network, event.target.value)}
                          onBlur={(event) => handleSocialBlur(item.network, event.currentTarget.value)}
                          placeholder={item.placeholder}
                          aria-invalid={Boolean(fieldError)}
                          aria-describedby={fieldError ? `${hintId} ${errorId}` : hintId}
                          className={`block w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm font-normal text-am-surface-900 outline-none focus:ring-2 ${
                            fieldError
                              ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
                              : 'border-am-surface-300 focus:border-sky-500 focus:ring-sky-100'
                          }`}
                        />
                        {value.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSocialClear(item.network)}
                            aria-label={
                              isPortuguese
                                ? `Limpar link de ${item.label}`
                                : `Borrar enlace de ${item.label}`
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-am-surface-300 bg-white px-3 py-2.5 text-xs font-semibold text-am-surface-700 transition hover:border-sky-400 hover:bg-sky-50 hover:text-[#0284C7]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{copy.clearLink}</span>
                          </button>
                        )}
                      </div>
                      <p id={hintId} className="mt-1 text-xs text-am-surface-500">
                        {item.hint}
                      </p>
                      {fieldError && (
                        <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-red-700">
                          {fieldError}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>

              <label
                htmlFor="social-links-public-consent"
                className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 text-sm leading-6 text-am-surface-700"
              >
                <input
                  id="social-links-public-consent"
                  type="checkbox"
                  checked={form.social_links_public_consent}
                  onChange={(event) => {
                    setForm((current) => ({
                      ...current,
                      social_links_public_consent: event.target.checked,
                    }))
                    setSaved(false)
                  }}
                  className="mt-1 h-4 w-4 rounded border-am-surface-300 accent-sky-600"
                />
                <span>
                  <span className="block font-medium text-am-surface-900">{copy.socialConsentLabel}</span>
                  <span className="block text-xs text-am-surface-600">{copy.socialConsentHint}</span>
                </span>
              </label>
            </div>

            <div className="space-y-3 border-t border-am-surface-200 pt-4">
              <label className="flex items-start gap-3 text-sm leading-6 text-am-surface-700">
                <input
                  type="checkbox"
                  checked={form.public_profile_enabled}
                  onChange={(event) => setForm((current) => ({ ...current, public_profile_enabled: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-am-surface-300 accent-sky-600"
                />
                <span>{copy.publish}</span>
              </label>

              <label className="flex items-start gap-3 text-sm leading-6 text-am-surface-700">
                <input
                  type="checkbox"
                  checked={form.public_profile_accepts_consultations}
                  onChange={(event) => setForm((current) => ({ ...current, public_profile_accepts_consultations: event.target.checked }))}
                  className="mt-1 h-4 w-4 rounded border-am-surface-300 accent-sky-600"
                />
                <span>
                  <span className="block">{copy.acceptsConsultations}</span>
                  <span className="block text-xs text-am-surface-500">{copy.acceptsConsultationsHint}</span>
                </span>
              </label>
            </div>

            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {saved && <p role="status" className="flex items-center gap-2 text-sm text-sky-700"><CheckCircle2 className="h-4 w-4" />{copy.saved}</p>}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {saving ? copy.saving : copy.save}
              </button>
              {profile.public_profile_enabled && previewPath && (
                <a href={previewPath} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:text-sky-800">
                  {copy.preview}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
