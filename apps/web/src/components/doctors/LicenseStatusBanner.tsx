"use client";

import { useEffect, useState } from "react";
import { useCurrentDoctor } from "@/hooks/doctors/useRealDoctors";
import { useAuthenticatedUser } from "@/hooks/doctors/useAuthenticatedUser";
import { motion } from "framer-motion";
import type { DoctorWithProfile } from "@autamedica/types";
import { resolveClientLocale, type Locale } from "@/i18n/index";
import {
  deriveDoctorVerificationViewModel,
  type DoctorVerificationInput,
} from "@/lib/doctors/services/doctor-link-state";
import { DoctorLinkStatusCard } from "@/components/ui/DoctorLinkStatusCard";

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

  const { user, loading: authLoading } = useAuthenticatedUser();
  const { doctor: fetchedDoctor, loading } = useCurrentDoctor(providedDoctor ? undefined : user?.id);
  const doctor = providedDoctor ?? fetchedDoctor;

  if (!providedDoctor && (loading || authLoading || !user)) {
    return null;
  }

  const viewModel = deriveDoctorVerificationViewModel(
    doctor as DoctorVerificationInput | null,
    locale,
  );

  if (viewModel.isVerified) {
    return null;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative mb-8"
    >
      <DoctorLinkStatusCard viewModel={viewModel} locale={locale} compact />
    </motion.div>
  );
}
