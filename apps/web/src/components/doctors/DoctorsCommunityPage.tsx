"use client";

import { useEffect, useState } from "react";
import { DoctorCommunityPage } from "@/components/doctors/DoctorCommunityPage";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";

export function DoctorsCommunityPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const copy = getI18n(locale).dict.doctorPortal.pages.community;

  return (
    <DoctorsPortalFrame
      title={copy.title}
      description={copy.description}
      activeSection="community"
      locale={locale}
    >
      <DoctorCommunityPage embedded />
    </DoctorsPortalFrame>
  );
}
