'use client';

import { useEffect, useState } from 'react';
import {
  Heart,
  Shield,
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

  const { patient, loading } = usePatientSession();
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
    <div className={`w-full p-6 ${className}`}>
      {/* Header */}
      <div className="bg-gradient-to-br from-[var(--au-surface)] to-white border-2 border-[var(--au-border)] rounded-2xl p-6 shadow-lg mb-6">
        <div className="flex items-start gap-4">
          <div className="flex-shrink-0">
            <div className="w-14 h-14 bg-rose-50 rounded-full flex items-center justify-center">
              <Heart className="h-7 w-7 text-rose-600" />
            </div>
          </div>
          <div className="flex-1">
            <h1 className="heading-1 mb-2">{countryCopy.title}</h1>
            <p className="text-body leading-relaxed mb-3">
              {countryCopy.subtitle}
            </p>
            <div className="bg-am-primary-50 border border-am-primary-200 rounded-lg p-3 mb-4">
              <h3 className="heading-3 text-am-primary-900 mb-2 flex items-center gap-2">
                <Info className="h-4 w-4" />
                {countryCopy.serviceTitle}
              </h3>
              <ul className="text-sm text-am-primary-800 space-y-1">
                {countryCopy.serviceBullets.map((bullet, idx) => (
                  <li key={idx}>&bull; {bullet}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleEmergencyCall}
                className="flex items-center gap-2 bg-stone-800 hover:bg-stone-900 text-white px-4 py-2 rounded-lg font-semibold text-sm transition shadow-md"
              >
                <Video className="h-4 w-4" />
                {countryCopy.primaryCta}
              </button>
              <a
                href={countryCopy.hotlineHref}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg font-semibold text-sm transition shadow-md"
              >
                <Phone className="h-4 w-4" />
                {countryCopy.hotlineLabel}
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Urgent alert */}
      <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4 mb-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-semibold text-red-900 mb-1">{copy.urgentTitle}</h3>
            <p className="text-red-800 text-sm mb-2">
              {copy.urgentDesc}
            </p>
            <button
              type="button"
              onClick={handleEmergencyCall}
              className="text-red-700 hover:text-red-900 text-sm font-semibold flex items-center gap-1 underline"
            >
              {copy.urgentAction} <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Tab navigation */}
      <div className="border-b border-[var(--au-border)]">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-sm whitespace-nowrap transition ${
                  activeTab === tab.id
                    ? 'bg-stone-800 text-white border border-stone-800'
                    : 'text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)] hover:bg-[var(--au-surface)]'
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
      <div className="space-y-6 mt-6">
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
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-am-primary-500/30 rounded-2xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-bold text-[var(--au-text-primary)]">{copy.connectingTitle}</h3>
              <button
                type="button"
                onClick={() => setShowUrgentContact(false)}
                aria-label={copy.closeModal}
                className="text-[var(--au-text-secondary)] hover:text-[var(--au-text-primary)]"
              >
                &#10005;
              </button>
            </div>
            <div className="space-y-4">
              <div className="flex items-center gap-3 text-[var(--au-text-secondary)]">
                <Clock className="h-5 w-5" />
                <span>{copy.connectingStatus}</span>
              </div>
              <p className="text-[var(--au-text-secondary)] text-sm">
                {copy.connectingBody}
              </p>
              <a
                href={PATIENT_CANONICAL_ROUTES.requestCare}
                className="w-full inline-flex items-center justify-center gap-2 bg-stone-800 hover:bg-stone-900 text-white px-4 py-2.5 rounded-lg font-semibold text-sm transition"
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
