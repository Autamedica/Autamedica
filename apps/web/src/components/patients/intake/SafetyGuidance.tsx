import { useEffect, useRef } from 'react'
import { Phone, ShieldCheck } from 'lucide-react'
import type { Locale } from '@/i18n'
import { getCareResources, phoneHref } from '@/lib/patients/data/care-resources'

interface Props {
  urgent: boolean
  locale: Locale
  country?: string | null
}

export function SafetyGuidance({ urgent, locale, country }: Props) {
  const panel = useRef<HTMLDetailsElement>(null)
  const pt = locale === 'pt'
  const resources = getCareResources(country)
  useEffect(() => {
    if (urgent && panel.current) {
      panel.current.open = true
      panel.current.scrollIntoView({ block: 'nearest' })
    }
  }, [urgent])

  return (
    <section className="space-y-3 border-b border-sky-200 bg-white px-5 py-4 text-sm leading-6 text-neutral-800">
      <p className="flex items-start gap-2">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#0EA5E9]" aria-hidden="true" />
        <span>
          {pt
            ? 'Suas respostas são privadas. Só você e a equipe autorizada podem acessá-las. A avaliação orienta o atendimento e não determina um diagnóstico.'
            : 'Tus respuestas son privadas. Solo vos y el equipo autorizado pueden consultarlas. La evaluación orienta la atención y no determina un diagnóstico.'}
          {' '}<a className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700" href="/patients/profile#privacy">{pt ? 'Gerenciar permissões' : 'Gestionar permisos'}</a>
        </span>
      </p>
      <details ref={panel} open={urgent} className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <summary className="cursor-pointer font-semibold text-neutral-900">
          {pt ? 'Preciso de ajuda agora' : 'Necesito ayuda ahora'}
        </summary>
        <div role={urgent ? 'alert' : undefined} className="mt-2 space-y-3">
          <p>{pt
            ? 'Agradecemos por contar o que está acontecendo. Você merece apoio. Se houver perigo imediato ou se você puder se machucar, ligue para a emergência local ou vá ao pronto-socorro mais próximo agora. Se puder, peça a alguém de confiança que fique com você.'
            : 'Gracias por contar lo que te pasa. Merecés apoyo. Si hay peligro inmediato o podés hacerte daño, llamá a emergencias de tu zona o andá a la guardia más cercana ahora. Si podés, pedile a alguien de confianza que se quede con vos.'}</p>
          <p className="font-semibold">{pt
            ? 'Este formulário não é acompanhado em tempo real. Não espere uma resposta aqui.'
            : 'Este formulario no se supervisa en tiempo real. No esperes una respuesta acá.'}</p>
          {resources ? (
            <>
              <p>{pt ? 'Se você está em' : 'Si estás en'} {resources.country}</p>
              <div className="flex flex-wrap gap-3">
                <a className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#0EA5E9] px-4 font-semibold text-[#050505] hover:bg-[#38BDF8]" href={phoneHref(resources.emergency)}>
                  <Phone className="size-4" />{pt ? 'Emergência' : 'Emergencias'} · {resources.emergency}
                </a>
                <a className="inline-flex min-h-11 items-center gap-2 rounded-full border border-sky-200 bg-white px-4 font-semibold text-neutral-900 hover:bg-sky-50" href={phoneHref(resources.support)}>
                  {pt ? 'Apoio emocional' : 'Apoyo emocional'} · {resources.support}
                </a>
              </div>
              <p className="text-xs">
                <a className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2" href={resources.emergencySource} rel="noreferrer" target="_blank">{pt ? 'Serviço de emergência' : 'Servicio de emergencias'}</a>
                {' · '}<a className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2" href={resources.supportSource} rel="noreferrer" target="_blank">{pt ? 'Serviço de apoio' : 'Servicio de apoyo'}</a>
              </p>
            </>
          ) : (
            <p>{pt
              ? 'Sem país confirmado. Procure o serviço de emergência do lugar onde você está.'
              : 'Sin país confirmado. Buscá el servicio de emergencias del lugar donde estás.'}</p>
          )}
        </div>
      </details>
    </section>
  )
}
