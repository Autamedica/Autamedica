"use client";

import { useCallback, useEffect, useState } from "react";
import { PatientsPanel } from "@/components/doctors/patients/PatientsPanel";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";

export function DoctorsPatientsPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const copy = getI18n(locale).dict.doctorPortal.pages.patients;
  const handleSelectPatient = useCallback(
    (patientId: string, tab?: "patient-info" | "medical-history") => {
      const nextTab = tab ?? "patient-info";
      window.location.href =
        "/doctors/patients/" + encodeURIComponent(patientId) + "?tab=" + nextTab;
    },
    [],
  );

  return (
    <DoctorsPortalFrame
      title={copy.title}
      description={copy.description}
      activeSection="patients"
      locale={locale}
    >
      <PatientsPanel locale={locale} onSelectPatient={handleSelectPatient} />
    </DoctorsPortalFrame>
  );
}
