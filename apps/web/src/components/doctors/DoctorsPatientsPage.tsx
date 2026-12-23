"use client";

import { PatientsPanel } from "@/components/doctors/patients/PatientsPanel";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import type { Locale } from "@/i18n/index";
import { useCallback } from "react";

export function DoctorsPatientsPage({ locale }: { locale?: Locale } = {}) {
  const isPt = locale === "pt";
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
      title={isPt ? "Pacientes vinculados" : "Pacientes asignados"}
      description={
        isPt
          ? "Explore seus pacientes com vínculo de cuidado, acesse prontuários e inicie ações clínicas."
          : "Explora la base clínica, abre expedientes y arranca acciones médicas desde el mismo workspace."
      }
      activeSection="patients"
      locale={locale}
    >
      <PatientsPanel locale={locale} onSelectPatient={handleSelectPatient} />
    </DoctorsPortalFrame>
  );
}
