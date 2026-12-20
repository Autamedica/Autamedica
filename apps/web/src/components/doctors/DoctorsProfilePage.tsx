"use client";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { ProfileForm } from "@/components/doctors/ProfileForm";
import { PublicProfileEditor } from "@/components/doctors/PublicProfileEditor";

function ProfileSectionError() {
  return (
    <div
      role="alert"
      data-testid="profile-section-error"
      className="mx-auto mt-6 w-full max-w-lg rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
    >
      <p className="font-medium">No pudimos mostrar esta sección del perfil.</p>
      <p className="mt-1">Ya registramos el error. Reintentá para volver a cargarla.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-3 inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7]"
      >
        Reintentar
      </button>
    </div>
  );
}

export function DoctorsProfilePage({ pt = false }: { pt?: boolean }) {
  return (
    <DoctorsPortalFrame
      title="Configuración profesional"
      description="Completa y actualiza tu perfil médico para habilitar agenda, verificación profesional y acceso clínico completo."
      activeSection="profile"
    >
      <a href="/auth/2fa?returnTo=/doctors/perfil" className="inline-flex rounded-full border border-sky-200 bg-white px-5 py-3 font-semibold text-sky-700 hover:bg-sky-50">
        {pt ? "Verificação em duas etapas" : "Verificación en dos pasos"}
      </a>
      <ErrorBoundary fallback={<ProfileSectionError />}>
        <ProfileForm />
      </ErrorBoundary>
      <ErrorBoundary fallback={<ProfileSectionError />}>
        <PublicProfileEditor />
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
