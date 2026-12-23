"use client";

import { useEffect, useState } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { ProfileForm } from "@/components/doctors/ProfileForm";
import { PublicProfileEditor } from "@/components/doctors/PublicProfileEditor";
import { getI18n, resolveClientLocale, type Locale } from "@/i18n/index";

function ProfileSectionError({ locale }: { locale: Locale }) {
  const copy = getI18n(locale).dict.doctorPortal.pages.profile;
  return (
    <div
      role="alert"
      data-testid="profile-section-error"
      className="mx-auto mt-6 w-full max-w-lg rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
    >
      <p className="font-medium">{copy.sectionErrorTitle}</p>
      <p className="mt-1">{copy.sectionErrorBody}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-3 inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7]"
      >
        {copy.retry}
      </button>
    </div>
  );
}

export function DoctorsProfilePage({
  pt = false,
  locale: propLocale,
}: {
  pt?: boolean;
  locale?: Locale;
} = {}) {
  const initialLocale: Locale | undefined = propLocale ?? (pt ? "pt" : undefined);
  const [locale, setLocale] = useState<Locale>(() => resolveClientLocale(initialLocale));
  useEffect(() => {
    setLocale(resolveClientLocale(initialLocale));
  }, [initialLocale]);
  const copy = getI18n(locale).dict.doctorPortal.pages.profile;

  return (
    <DoctorsPortalFrame
      title={copy.title}
      description={copy.description}
      activeSection="profile"
      locale={locale}
    >
      <a
        href="/auth/2fa?returnTo=/doctors/perfil"
        className="inline-flex rounded-full border border-sky-200 bg-white px-5 py-3 font-semibold text-[#0284C7] hover:bg-sky-50"
      >
        {copy.twoFactorCta}
      </a>
      <ErrorBoundary fallback={<ProfileSectionError locale={locale} />}>
        <ProfileForm locale={locale} />
      </ErrorBoundary>
      <ErrorBoundary fallback={<ProfileSectionError locale={locale} />}>
        <PublicProfileEditor locale={locale} />
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
