"use client";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { ProfileForm } from "@/components/doctors/ProfileForm";
import { PublicProfileEditor } from "@/components/doctors/PublicProfileEditor";
import type { Locale } from "@/i18n/index";

function ProfileSectionError({ pt = false }: { pt?: boolean }) {
  return (
    <div
      role="alert"
      data-testid="profile-section-error"
      className="mx-auto mt-6 w-full max-w-lg rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
    >
      <p className="font-medium">
        {pt
          ? "Não foi possível exibir esta seção do perfil."
          : "No pudimos mostrar esta sección del perfil."}
      </p>
      <p className="mt-1">
        {pt
          ? "Já registramos o erro. Tente novamente para recarregar."
          : "Ya registramos el error. Reintentá para volver a cargarla."}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-3 inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7]"
      >
        {pt ? "Tentar novamente" : "Reintentar"}
      </button>
    </div>
  );
}

export function DoctorsProfilePage({ pt = false }: { pt?: boolean }) {
  const locale: Locale = pt ? "pt" : "es";

  return (
    <DoctorsPortalFrame
      title={pt ? "Configuração profissional" : "Configuración profesional"}
      description={
        pt
          ? "Complete e atualize seu perfil médico para habilitar agenda, verificação profissional e acesso clínico completo."
          : "Completa y actualiza tu perfil médico para habilitar agenda, verificación profesional y acceso clínico completo."
      }
      activeSection="profile"
      locale={locale}
    >
      <a
        href="/auth/2fa?returnTo=/doctors/perfil"
        className="inline-flex rounded-full border border-sky-200 bg-white px-5 py-3 font-semibold text-[#0284C7] hover:bg-sky-50"
      >
        {pt ? "Verificação em duas etapas" : "Verificación en dos pasos"}
      </a>
      <ErrorBoundary fallback={<ProfileSectionError pt={pt} />}>
        <ProfileForm locale={locale} />
      </ErrorBoundary>
      <ErrorBoundary fallback={<ProfileSectionError pt={pt} />}>
        <PublicProfileEditor locale={locale} />
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
