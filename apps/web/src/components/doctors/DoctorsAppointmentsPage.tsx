"use client";

import { AppointmentsPanel } from "@/components/doctors/appointments/AppointmentsPanel";
import { AvailabilityEditor } from "@/components/doctors/appointments/AvailabilityEditor";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import type { Locale } from "@/i18n/index";

export function DoctorsAppointmentsPage({ locale }: { locale?: Locale } = {}) {
  const isPt = locale === "pt";
  return (
    <DoctorsPortalFrame
      title={isPt ? "Agenda médica" : "Agenda médica"}
      description={
        isPt
          ? "Gerencie consultas, teleconsultas e disponibilidade em um único ambiente."
          : "Gestiona citas, teleconsultas y disponibilidad desde un entorno unificado para doctores."
      }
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
