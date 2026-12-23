'use client';

import { patientSpecialty } from '@/i18n/patient-catalog';
import { Video, Stethoscope } from 'lucide-react';
import { useReproductiveHealthSpecialists } from '@/hooks/patients/useReproductiveHealthSpecialists';
import { getClientI18n, resolveClientLocale, type Locale } from '@/i18n/index';

interface DoctorsTabProps {
  onRequestCall: () => void;
  locale?: Locale;
  jurisdiction?: 'AR' | 'BR';
}

export function DoctorsTab({ onRequestCall, locale, jurisdiction = 'AR' }: DoctorsTabProps) {
  const effectiveLocale = resolveClientLocale(locale);
  const { dict } = getClientI18n(effectiveLocale);
  const copy = dict.patientPortal.reproductive.doctors;
  const { specialists, isLoading, error } = useReproductiveHealthSpecialists({
    locale: effectiveLocale,
    availableOnly: false,
  });

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h2 className="heading-2 mb-2 text-neutral-900">{copy.title}</h2>
        <p className="text-body mb-4 text-neutral-700">
          {jurisdiction === 'BR' ? copy.subtitleBr : copy.subtitleAr}
        </p>
        <button
          type="button"
          onClick={onRequestCall}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0EA5E9] px-4 py-3 font-semibold text-[#050505] transition hover:bg-[#38BDF8]"
        >
          <Video className="h-5 w-5" />
          {copy.startCall}
        </button>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-neutral-900">{copy.availableTitle}</h3>
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-[#0EA5E9]" />
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {copy.loadError}
          </div>
        ) : specialists.length === 0 ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-6 text-center text-sm text-neutral-600">
            <Stethoscope className="mx-auto mb-2 h-8 w-8 text-[#0EA5E9]" />
            {copy.empty}
          </div>
        ) : (
          specialists.map((doctor) => {
            const isAvailable = doctor.availability_status === 'available';
            const displayName = [doctor.first_name, doctor.last_name].filter(Boolean).join(' ') || copy.unnamed;
            return (
              <div key={doctor.id} className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex flex-1 items-start gap-3">
                    <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-full border border-sky-200 bg-sky-50">
                      <Stethoscope className="h-6 w-6 text-[#0EA5E9]" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-semibold text-neutral-900">{displayName}</h4>
                      <p className="mb-2 text-sm text-neutral-600">{patientSpecialty(doctor.specialty, effectiveLocale) || copy.noSpecialty}</p>
                      <div className="flex items-center gap-3 text-xs text-neutral-500">
                        {doctor.rating != null && doctor.rating > 0 && (
                          <>
                            <span>&#11088; {doctor.rating.toFixed(1)}</span>
                            <span>&bull;</span>
                          </>
                        )}
                        <span>{doctor.total_consultations ?? 0} {copy.consultationsLabel}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col gap-2">
                    {isAvailable ? (
                      <>
                        <span className="flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-neutral-900">
                          <span className="h-2 w-2 rounded-full bg-[#0EA5E9]" />
                          {copy.availableBadge}
                        </span>
                        <button
                          type="button"
                          onClick={onRequestCall}
                          className="flex items-center gap-1 rounded-full bg-[#0EA5E9] px-3 py-1 text-xs font-semibold text-[#050505] transition hover:bg-[#38BDF8]"
                        >
                          <Video className="h-3 w-3" />
                          {copy.callBtn}
                        </button>
                      </>
                    ) : (
                      <span className="rounded-full border border-neutral-200 bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-600">
                        {copy.unavailableBadge}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="rounded-xl border border-sky-200 bg-sky-50 p-6">
        <h3 className="mb-4 text-lg font-bold text-neutral-900">{copy.questionsTitle}</h3>
        <ul className="space-y-2 text-sm text-neutral-800">
          {copy.questions.map((question, index) => (
            <li key={index}>&bull; {question}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
