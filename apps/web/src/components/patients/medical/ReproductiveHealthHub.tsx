'use client';

import { useEffect, useState } from 'react';
import {
  Heart,
  Shield,
  ShieldCheck,
  FileText,
  AlertCircle,
  Phone,
  Video,
  Clock,
  Info,
  ChevronRight,
  Stethoscope,
} from 'lucide-react';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';
import { normalizeCareCountry } from '@/i18n/patient-localization';
import { usePatientSession } from '@/hooks/patients/usePatientSession';
import { usePortalPrivacy } from '@/hooks/patients/usePortalPrivacy';
import { PermissionError, PortalPermission } from '@/components/patients/PortalPermission';
import { getCareResources, phoneHref } from '@/lib/patients/data/care-resources';
import { PATIENT_CANONICAL_ROUTES } from '@/lib/patients/navigation';
import { OverviewTab } from './reproductive-health/OverviewTab';
import { RightsTab } from './reproductive-health/RightsTab';
import { ProceduresTab } from './reproductive-health/ProceduresTab';
import { DoctorsTab } from './reproductive-health/DoctorsTab';
import { SupportTab } from './reproductive-health/SupportTab';

interface ReproductiveHealthHubProps {
  onRequestConsultation?: () => void;
  className?: string;
  locale?: Locale;
}

type TabId = 'overview' | 'rights' | 'procedures' | 'doctors' | 'support';

export function ReproductiveHealthHub({
  onRequestConsultation,
  className = '',
  locale: propLocale,
}: ReproductiveHealthHubProps) {
  const [activeLocale, setActiveLocale] = useState<Locale>(propLocale ?? 'es');
  useEffect(() => {
    setActiveLocale(resolveClientLocale(propLocale));
  }, [propLocale]);

  const isPt = activeLocale === 'pt';
  const { patient, loading } = usePatientSession();
  const privacy = usePortalPrivacy(activeLocale);
  const jurisdiction = normalizeCareCountry(patient?.careCountry);

  const { dict } = getClientI18n(activeLocale);
  const copy = dict.patientPortal.reproductive;

  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [showUrgentContact, setShowUrgentContact] = useState(false);

  if (!jurisdiction) {
    const messages = dict.patientPortal.errors;
    return (
      <p className="p-6" role="status">
        {loading ? messages.loadingCountry : (
          <a href={PATIENT_CANONICAL_ROUTES.profile}>{messages.careCountry}</a>
        )}
      </p>
    );
  }
  const countryCopy = jurisdiction === 'BR' ? copy.br : copy.ar;
  const countryResources = getCareResources(jurisdiction);

  const tabs: { id: TabId; label: string; icon: typeof Info }[] = [
    { id: 'overview', label: copy.tabs.overview, icon: Info },
    { id: 'rights', label: copy.tabs.rights, icon: Shield },
    { id: 'procedures', label: copy.tabs.procedures, icon: FileText },
    { id: 'doctors', label: copy.tabs.doctors, icon: Stethoscope },
    { id: 'support', label: copy.tabs.support, icon: Heart },
  ];

  const handleEmergencyCall = () => {
    setShowUrgentContact(true);
    if (onRequestConsultation) {
      onRequestConsultation();
    }
  };

  return (
    <div className={`w-full bg-white p-6 ${className}`}>
      {/* Header */}
      <div className="mb-6 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="flex-shrink-0">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-sky-200 bg-sky-50">
              <Heart className="h-7 w-7 text-[#0EA5E9]" />
            </div>
          </div>
          <div className="flex-1">
            <h1 className="heading-1 mb-2 text-neutral-900">{countryCopy.title}</h1>
            <p className="text-body mb-3 leading-relaxed text-neutral-700">
              {countryCopy.subtitle}
            </p>
            <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-3.5">
              <h3 className="heading-3 mb-2 flex items-center gap-2 text-neutral-900">
                <Info className="h-4 w-4 text-[#0EA5E9]" />
                {countryCopy.serviceTitle}
              </h3>
              <ul className="space-y-1 text-sm text-neutral-800">
                {countryCopy.serviceBullets.map((bullet, idx) => (
                  <li key={idx}>&bull; {bullet}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleEmergencyCall}
                className="flex items-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2.5 text-sm font-semibold text-[#050505] shadow-sm transition hover:bg-[#38BDF8]"
              >
                <Video className="h-4 w-4" />
                {countryCopy.primaryCta}
              </button>
              <a
                href={countryResources ? phoneHref(countryResources.reproductive) : countryCopy.hotlineHref}
                className="flex items-center gap-2 rounded-full border border-sky-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-900 shadow-sm transition hover:border-[#0EA5E9] hover:bg-sky-50"
              >
                <Phone className="h-4 w-4 text-[#0EA5E9]" />
                {countryCopy.hotlineLabel}
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Reinforced Privacy, Granular Consent & Clinical Scope */}
      <section className="mb-6 space-y-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-5 text-sm text-neutral-800">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" aria-hidden="true" />
          <p className="leading-6">
            {isPt
              ? 'Proteção reforçada de dados sensíveis: informações de ciclo, contracepção, fertilidade, gestação e histórico reprodutivo são privadas por padrão e nunca são exibidas na comunidade, perfil público, notificações com prévia ou analytics.'
              : 'Protección reforzada de datos sensibles: información de ciclo, anticoncepción, fertilidad, gestación e historial reproductivo es privada por defecto y nunca se expone en comunidad, perfil público, notificaciones con vista previa ni analytics.'}
            {' '}
            <a
              href="/patients/profile#privacy"
              className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2 hover:text-neutral-700"
            >
              {isPt ? 'Gerenciar permissões' : 'Gestionar permisos'}
            </a>
          </p>
        </div>

        <div className="rounded-xl border border-sky-100 bg-white p-3.5 text-xs leading-5 text-neutral-700 space-y-1.5">
          <p>
            <strong>{isPt ? 'Estimativas e limites:' : 'Estimaciones y límites:'}</strong>{' '}
            {isPt
              ? 'Qualquer referência ou cálculo de ciclo, janela fértil ou idade gestacional é uma estimativa com margem de variação — nunca constitui garantia contraceptiva nem diagnóstico clínico.'
              : 'Cualquier referencia o cálculo de ciclo, ventana fértil o edad gestacional es una estimación con margen de variación — nunca constituye garantía anticonceptiva ni diagnóstico clínico.'}
          </p>
          <p>
            <strong>{isPt ? 'Jurisdição e escopo:' : 'Jurisdicción y alcance:'}</strong>{' '}
            {jurisdiction === 'BR'
              ? isPt
                ? 'Conteúdo adaptado à legislação brasileira (Brasil). A AutaMedica oferece orientação médica, teleconsulta e encaminhamento à rede local; procedimentos presenciais e serviços restritos por lei não são realizados pela plataforma.'
                : 'Contenido adaptado a la legislación de Brasil. AutaMedica ofrece orientación médica, teleconsulta y derivación a la red local; procedimientos presenciales y servicios restringidos por ley no se realizan desde la plataforma.'
              : isPt
                ? 'Conteúdo adaptado à legislação argentina (Argentina, Ley 27.610). A AutaMedica oferece orientação médica, teleconsulta e encaminhamento com profissionais habilitados no país; procedimentos presenciais ocorrem na rede assistencial.'
                : 'Contenido adaptado a la legislación argentina (Argentina, Ley 27.610). AutaMedica ofrece orientación médica, teleconsulta y derivación con profesionales habilitados en el país; los procedimientos presenciales se realizan en la red asistencial.'}
          </p>
          <p>
            <strong>{isPt ? 'Revisão clínica/editorial:' : 'Revisión clínica/editorial:'}</strong>{' '}
            {countryResources?.checkedAt ?? '2026-12-23'} ·{' '}
            {isPt ? 'Equipe Editorial Clínica AutaMedica' : 'Equipo Editorial Clínico AutaMedica'}
            {countryResources && (
              <>
                {' · '}
                <a
                  href={countryResources.reproductiveSource}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-neutral-900 underline decoration-[#0EA5E9] decoration-2 underline-offset-2"
                >
                  {isPt ? 'Fonte oficial do país' : 'Fuente oficial del país'}
                </a>
              </>
            )}
          </p>
        </div>

        <details className="rounded-xl border border-sky-200 bg-white p-3.5">
          <summary className="cursor-pointer font-semibold text-neutral-900 hover:text-neutral-700">
            {isPt
              ? 'Consentimento de compartilhamento com profissional (padrão privado)'
              : 'Consentimiento de compartición con profesional (privado por defecto)'}
          </summary>
          <div className="mt-3 space-y-2">
            <PortalPermission scope="reproductive" privacy={privacy} locale={activeLocale} />
            <PermissionError privacy={privacy} locale={activeLocale} />
          </div>
        </details>
      </section>

      {/* Urgent alert */}
      <div className="mb-6 rounded-xl border-2 border-red-200 bg-red-50 p-4">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-600" />
          <div className="flex-1">
            <h3 className="mb-1 font-semibold text-red-900">{copy.urgentTitle}</h3>
            <p className="mb-2 text-sm text-red-800">
              {copy.urgentDesc}
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleEmergencyCall}
                className="flex items-center gap-1 text-sm font-semibold text-red-700 underline hover:text-red-900"
              >
                {copy.urgentAction} <ChevronRight className="h-4 w-4" />
              </button>
              {countryResources && (
                <a
                  href={phoneHref(countryResources.emergency)}
                  className="text-sm font-semibold text-red-800 underline hover:text-red-950"
                >
                  {isPt ? 'Emergência' : 'Emergencias'} · {countryResources.emergency} ({countryResources.country})
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-sky-100">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
                  activeTab === tab.id
                    ? 'border border-[#0EA5E9] bg-[#0EA5E9] text-[#050505]'
                    : 'border border-sky-200 bg-white text-neutral-700 hover:border-[#0EA5E9] hover:bg-sky-50 hover:text-neutral-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab content */}
      <div className="mt-6 space-y-6">
        {activeTab === 'overview' && <OverviewTab locale={activeLocale} jurisdiction={jurisdiction} />}
        {activeTab === 'rights' && <RightsTab locale={activeLocale} jurisdiction={jurisdiction} />}
        {activeTab === 'procedures' && (
          <ProceduresTab
            locale={activeLocale}
            jurisdiction={jurisdiction}
            onRequestCall={handleEmergencyCall}
          />
        )}
        {activeTab === 'doctors' && (
          <DoctorsTab
            locale={activeLocale}
            jurisdiction={jurisdiction}
            onRequestCall={handleEmergencyCall}
          />
        )}
        {activeTab === 'support' && (
          <SupportTab
            locale={activeLocale}
            jurisdiction={jurisdiction}
            onRequestSupport={handleEmergencyCall}
          />
        )}
      </div>

      {/* Urgent contact modal */}
      {showUrgentContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-sky-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-xl font-bold text-neutral-900">{copy.connectingTitle}</h3>
              <button
                type="button"
                onClick={() => setShowUrgentContact(false)}
                aria-label={copy.closeModal}
                className="text-neutral-500 hover:text-neutral-900"
              >
                &#10005;
              </button>
            </div>
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-neutral-700">
                <Clock className="h-5 w-5 text-[#0EA5E9]" />
                <span>{copy.connectingStatus}</span>
              </div>
              <p className="text-sm text-neutral-600">
                {copy.connectingBody}
              </p>
              <a
                href={PATIENT_CANONICAL_ROUTES.immediateCare}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-2.5 text-sm font-semibold text-[#050505] transition hover:bg-[#38BDF8]"
              >
                <Video className="h-4 w-4" />
                {copy.goToTelemedicine}
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
