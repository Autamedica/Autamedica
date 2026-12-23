"use client";

import { useEffect, useState } from "react";
import { AppointmentsPanel } from "@/components/doctors/appointments/AppointmentsPanel";
import { AvailabilityEditor } from "@/components/doctors/appointments/AvailabilityEditor";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";

export function DoctorsAppointmentsPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const copy = getI18n(locale).dict.doctorPortal.pages.appointments;

  return (
    <DoctorsPortalFrame
      title={copy.title}
      description={copy.description}
      activeSection="appointments"
      hideDefaultHeader
      hideRightSidebar
      locale={locale}
    >
      <div className="space-y-6">
        <AvailabilityEditor locale={locale} />
        <AppointmentsPanel locale={locale} />
      </div>
    </DoctorsPortalFrame>
  );
}
