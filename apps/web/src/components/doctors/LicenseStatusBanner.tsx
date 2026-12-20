"use client";

import { useEffect, useState } from "react";
import { useCurrentDoctor } from "@/hooks/doctors/useRealDoctors";
import { useAuthenticatedUser } from "@/hooks/doctors/useAuthenticatedUser";
import { ShieldAlert } from "lucide-react";
import { motion } from "framer-motion";
import type { DoctorWithProfile } from "@autamedica/types";
import { resolveClientLocale, type Locale } from "@/i18n/index";

type LicenseValidationStatus = "pending" | "valid" | "pending_review" | "rejected" | "exempt";

type DoctorProfileWithLicense = {
  sssValidationStatus?: LicenseValidationStatus | null;
  matriculaNacional?: string | null;
};

export function LicenseStatusBanner({
  doctor: providedDoctor,
  locale: propLocale,
}: {
  doctor?: DoctorWithProfile | null;
  locale?: Locale;
}) {
  const [locale, setLocale] = useState<Locale>(propLocale ?? "es");
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const isPt = locale === "pt";

  const { user } = useAuthenticatedUser();
  const { doctor: fetchedDoctor, loading } = useCurrentDoctor(providedDoctor ? undefined : user?.id);
  const doctor = providedDoctor ?? fetchedDoctor;

  if (!providedDoctor && loading) {
    return null;
  }

  const profile = doctor?.profile as DoctorProfileWithLicense | undefined;

  const sssStatus = profile?.sssValidationStatus ?? "pending";
  const isValid = sssStatus === "valid";
  const isExempt = sssStatus === "exempt";
  const isRejected = sssStatus === "rejected";
  const needsReview = sssStatus === "pending_review";

  if (isValid || isExempt) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative mb-8 overflow-hidden rounded-xl border border-amber-200 bg-amber-50 p-5"
    >
      <div className="flex items-start gap-4">
        <div className="mt-1 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-amber-100">
          <ShieldAlert className="h-5 w-5 text-amber-600" />
        </div>
        <div className="flex-1">
          <h3 className="mb-1 text-base font-semibold tracking-tight text-amber-900">
            {isRejected
              ? (isPt ? "Registro profissional não aprovado" : "Matrícula no aprobada")
              : needsReview
                ? (isPt ? "Registro profissional em revisão" : "Matrícula en revisión")
                : (isPt ? "Validação de registro pendente" : "Validación de matrícula pendiente")}
          </h3>
            <p className="mb-4 text-sm leading-relaxed text-amber-800/80">
              {isRejected
                ? (isPt ? "Não foi possível aprovar o registro informado. Revise seus dados no perfil profissional." : "No pudimos aprobar la matrícula cargada. Revisala desde tu perfil profesional.")
                : needsReview
                  ? (isPt ? "Não foi possível validar automaticamente. A equipe fará a revisão com sua documentação profissional." : "No pudimos validarla automáticamente. El equipo la va a revisar con tu documentación profesional.")
                  : (isPt ? "Valide seu registro profissional para habilitar credenciais clínicas e receitas eletrônicas." : "Validá tu matrícula para habilitar credenciales clínicas y recetas electrónicas.")}
            </p>
          <div className="flex gap-3">
            <a href="/doctors/perfil#license-verification" className="inline-flex items-center justify-center rounded-full bg-amber-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-700">
              {isRejected || needsReview
                ? (isPt ? "Revisar dados" : "Revisar datos")
                : (isPt ? "Validar registro agora" : "Validar matrícula ahora")}
            </a>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
