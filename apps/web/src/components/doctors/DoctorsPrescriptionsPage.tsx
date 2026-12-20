"use client";

import { issueFetch } from '@/lib/mfa/issue-client'
import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Plus,
  Search,
  Pill,
  Clock,
  Printer,
  Eye,
  User,
  Loader2,
  X,
  AlertCircle,
  CheckCircle2,
  FileText,
  ClipboardList,
  AlertTriangle,
  Download,
  Shield,
  FileCheck,
  ExternalLink,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { useAuthenticatedUser } from "@/hooks/doctors/useAuthenticatedUser";
import { useCurrentDoctor } from "@/hooks/doctors/useRealDoctors";
import {
  getDoctorPortalLocale,
  resolveDoctorCareCountry,
  type DoctorJurisdictionLike,
} from "@/lib/doctors/lib/doctor-jurisdiction";
import {
  resolvePrescriptionDisplayData,
  type PrescriptionDisplayData,
} from "@/lib/doctors/services/prescription-patient-display";
import { PrescriptionCreateModal } from "@/components/doctors/medical/PrescriptionCreateModal";
import {
  CertificateCreateModal,
  type CreatedCertificate,
} from "@/components/doctors/medical/CertificateCreateModal";
import {
  formatCertificateErrorMessage,
  getCertificateStatusLabel,
  getCertificateTypeLabel,
} from "@/lib/doctors/services/certificate-catalog";
import { MemedPrescriptionWidget } from "@/components/doctors/medical/MemedPrescriptionWidget";
import { BrazilEnablementPanel } from "@/components/doctors/medical/BrazilEnablementPanel";
import { useRealPatients } from "@/hooks/doctors/useRealPatients";
import { usePrescriptionsCore } from "@/hooks/doctors/usePrescriptionsCore";
import {
  getSelectablePatientDisplayName,
  getSelectablePatientSecondaryLabel,
  matchesSelectablePatientSearch,
  mergePrescriptionPatients,
  type EventualPatientRecord,
  type SelectablePrescriptionPatient,
} from "@/lib/prescriptions/eventual-patient-picker";
import type { IssuedPrescription } from "@autamedica/prescriptions";
import type { UUID } from "@/types/medical";

// ─── Helpers ──────────────────────────────────────────────────────────────────

interface StatusConfig {
  label: string;
  color: string;
  icon: typeof CheckCircle2;
}

const STATUS_CONFIG: Record<string, StatusConfig> = {
  draft: {
    label: "Borrador",
    color: "text-amber-600 border-amber-200 bg-amber-50",
    icon: FileText,
  },
  active: { label: "Activa", color: "text-emerald-600 border-emerald-200 bg-emerald-50", icon: CheckCircle2 },
  sent: { label: "Emitida", color: "text-am-primary-600 border-am-primary-200 bg-am-primary-50", icon: CheckCircle2 },
  pending_dispensation: {
    label: "Pendiente",
    color: "text-purple-600 border-purple-200 bg-purple-50",
    icon: Clock,
  },
  assigned: {
    label: "Asignada",
    color: "text-am-primary-600 border-am-primary-200 bg-am-primary-50",
    icon: CheckCircle2,
  },
  dispensed_partial: {
    label: "Parcial",
    color: "text-orange-600 border-orange-200 bg-orange-50",
    icon: AlertTriangle,
  },
  dispensed_total: {
    label: "Dispensada",
    color: "text-green-600 border-green-200 bg-green-50",
    icon: CheckCircle2,
  },
  cancelled: { label: "Cancelada", color: "text-red-600 border-red-200 bg-red-50", icon: X },
  expired: { label: "Vencida", color: "text-gray-500 border-gray-200 bg-gray-50", icon: Clock },
};

type TabType = "all" | "draft" | "active" | "dispensed" | "cancelled";

interface PrescriptionDraftForm {
  patient_id?: UUID;
  idempotency_key?: string;
  medication_name: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  instructions?: string;
  diagnosis?: string | null;
  notes?: string | null;
  status?: string;
  start_date?: string;
  end_date?: string | null;
  external_patient?: {
    name: string;
    dni?: string;
    cuil?: string;
    address?: string;
    email?: string;
    phone?: string;
    birth_date?: string;
    gender?: string;
  };
}

type PrescriptionDisplayDataLocal = PrescriptionDisplayData;

function mapCoreToDisplay(rx: IssuedPrescription): PrescriptionDisplayDataLocal {
  return resolvePrescriptionDisplayData(rx);
}

function formatDateTime(dateStr: string, locale: string): string {
  return new Date(dateStr).toLocaleString(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusBadge(status: string | undefined) {
  const s = status ?? "draft";
  const config = STATUS_CONFIG[s] ?? STATUS_CONFIG.draft;
  const IconComponent = config.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${config.color}`}
    >
      <IconComponent className="h-3 w-3" />
      {config.label}
    </span>
  );
}

function getPatientDisplayName(patient: SelectablePrescriptionPatient): string {
  return getSelectablePatientDisplayName(patient);
}

function getPatientSecondaryLabel(patient: SelectablePrescriptionPatient): string {
  return getSelectablePatientSecondaryLabel(patient);
}

function matchesPatientSearch(patient: SelectablePrescriptionPatient, query: string): boolean {
  return matchesSelectablePatientSearch(patient, query);
}

function getSignedPdfUrl(rx: IssuedPrescription): string | undefined {
  const direct = (rx as unknown as Record<string, unknown>).signed_pdf_url;
  if (typeof direct === "string" && direct.trim().length > 0) return direct;
  const fromArtifacts = rx.artifacts?.signedPdfUrl;
  if (typeof fromArtifacts === "string" && fromArtifacts.trim().length > 0) return fromArtifacts;
  return undefined;
}

function getPrescriptionViewUrl(rx: IssuedPrescription): string | undefined {
  const signedPdfUrl = getSignedPdfUrl(rx);
  if (signedPdfUrl) return signedPdfUrl;

  const cuir = getCuir(rx);
  return cuir ? `/verify/${encodeURIComponent(cuir)}` : undefined;
}

function printPrescriptionArtifact(rx: IssuedPrescription): boolean {
  const url = getPrescriptionViewUrl(rx);
  if (!url) return false;

  const popup = window.open(url, "_blank", "noopener,noreferrer");
  if (!popup) return false;

  popup.addEventListener(
    "load",
    () => {
      popup.focus();
      popup.print();
    },
    { once: true },
  );

  return true;
}

type CertificateItem = CreatedCertificate & {
  source?: "internal" | "memed";
  memed_id?: string | null;
  memed_unlock_code?: string | null;
  provider_reported_signed?: boolean;
  signature_verified?: boolean;
  patientName?: string;
  patientDni?: string;
  signed_pdf_url?: string | null;
  rest_hours?: number;
};

// ─── Component ────────────────────────────────────────────────────────────────

export function DoctorsPrescriptionsPage() {
  const { user } = useAuthenticatedUser();
  const { doctor } = useCurrentDoctor(user?.id);
  const doctorCountry = resolveDoctorCareCountry(doctor as DoctorJurisdictionLike | null);
  const isBrazilDoctor = doctorCountry === "BR";
  const dateLocale = getDoctorPortalLocale(doctor as DoctorJurisdictionLike | null);

  // Patient selection (platform + doctor eventual patients)
  const { patients, loading: patientsLoading } = useRealPatients();
  const [eventualPatients, setEventualPatients] = useState<EventualPatientRecord[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [patientSearch, setPatientSearch] = useState("");
  const [createModalInitialMode, setCreateModalInitialMode] = useState<"registered" | "external">("registered");

  const fetchEventualPatients = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/doctors/patients/eventual", {
        credentials: "include",
        signal,
      });
      if (!response.ok) return;
      const body = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: EventualPatientRecord[];
      } | null;
      if (!signal?.aborted && body?.success === true && Array.isArray(body.data)) {
        setEventualPatients(body.data);
      }
    } catch {
      // Non-fatal: platform patients remain selectable if eventual fetch fails
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const controller = new AbortController();
    void fetchEventualPatients(controller.signal);
    return () => controller.abort();
  }, [user?.id, fetchEventualPatients]);

  const allPatients = useMemo(
    () => mergePrescriptionPatients(patients, eventualPatients),
    [patients, eventualPatients],
  );

  const filteredPatients = useMemo(() => {
    if (!patientSearch.trim()) return allPatients;
    const q = patientSearch.trim().toLowerCase();
    return allPatients.filter((p) => matchesPatientSearch(p, q));
  }, [allPatients, patientSearch]);

  // Prescriptions for selected patient
  const {
    prescriptions,
    loading: rxLoading,
    error: rxError,
    refresh,
    createDraft,
    updatePrescription,
    issuePrescription,
  } = usePrescriptionsCore(selectedPatientId);

  // UI state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showMemedWidget, setShowMemedWidget] = useState(false);
  const [eventualPatientContact, setEventualPatientContact] = useState("");
  const [memedDelivery, setMemedDelivery] = useState<{
    url: string; contact: string; accessCode?: string;
  } | null>(null);
  const [editingPrescription, setEditingPrescription] = useState<IssuedPrescription | null>(null);
  const [showDetailPanel, setShowDetailPanel] = useState(false);
  const [selectedPrescription, setSelectedPrescription] = useState<IssuedPrescription | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>("all");
  const [search, setSearch] = useState("");
  const [docMode, setDocMode] = useState<"prescriptions" | "certificates">("prescriptions");

  const [countryContextReady, setCountryContextReady] = useState(false);
  const [requestedQuickAction, setRequestedQuickAction] = useState<
    "prescriptions" | "certificates" | null
  >(null);
  const [renewFromId, setRenewFromId] = useState<string | null>(null);
  const [renewalPrefill, setRenewalPrefill] = useState<{
    medicationName?: string;
    dosage?: string;
    frequency?: string;
    duration?: string;
    diagnosis?: string;
    instructions?: string;
  } | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramPatientId = params.get("patientId")?.trim();
    if (paramPatientId) {
      setSelectedPatientId(paramPatientId);
    }
    const paramRenewFrom = params.get("renewFrom")?.trim();
    if (paramRenewFrom) {
      setRenewFromId(paramRenewFrom);
      setDocMode("prescriptions");
      return;
    }
    const mode = params.get("mode");
    if (params.get("document") === "certificate") {
      setDocMode("certificates");
      setRequestedQuickAction("certificates");
      return;
    }
    if (mode === "prescriptions" || mode === "certificates") {
      setDocMode(mode);
      if (params.get("new") === "1") setRequestedQuickAction(mode);
    } else if (params.get("new") === "1" && paramPatientId) {
      setRequestedQuickAction("prescriptions");
    }
  }, []);

  const [certificateCountry, setCertificateCountry] = useState<"AR" | "BR" | null>(null);
  const [externalProviderEnabled, setExternalProviderEnabled] = useState(false);

  useEffect(() => {
    if (!renewFromId || !countryContextReady || prescriptions.length === 0) return;
    const source = prescriptions.find((rx) => rx.id === renewFromId);
    if (!source) return;
    if (certificateCountry === "BR" && externalProviderEnabled) {
      if (selectedPatientId) {
        setShowMemedWidget(true);
      } else {
        setCreateModalInitialMode("external");
        setShowCreateModal(true);
      }
      setRenewFromId(null);
      return;
    }
    if (certificateCountry !== "AR") {
      setRenewFromId(null);
      return;
    }
    const clinical = ((source as unknown as Record<string, unknown>).clinical_data ?? {}) as Record<
      string,
      unknown
    >;
    const items = Array.isArray(clinical.items)
      ? (clinical.items as Array<Record<string, unknown>>)
      : [];
    const first = items[0] ?? {};
    const firstNonEmpty = (...values: unknown[]): string => {
      for (const value of values) {
        if (typeof value === "string" && value.trim()) return value.trim();
      }
      return "";
    };
    setRenewalPrefill({
      medicationName: firstNonEmpty(
        first.generic_name,
        first.commercial_name,
        clinical.medication_name,
      ),
      dosage: firstNonEmpty(first.dosage, clinical.dosage),
      frequency: firstNonEmpty(first.frequency, clinical.frequency),
      duration: firstNonEmpty(first.duration, clinical.duration),
      diagnosis: firstNonEmpty(clinical.diagnosis),
      instructions: firstNonEmpty(first.instructions, clinical.notes),
    });
    setCreateModalInitialMode("registered");
    setShowCreateModal(true);
    setRenewFromId(null);
  }, [renewFromId, prescriptions, countryContextReady, certificateCountry, externalProviderEnabled, selectedPatientId]);

  useEffect(() => {
    if (!requestedQuickAction || !countryContextReady) return;
    if (requestedQuickAction === "prescriptions") {
      if (certificateCountry === "BR" && externalProviderEnabled) {
        if (selectedPatientId) {
          setShowMemedWidget(true);
        } else {
          setCreateModalInitialMode("external");
          setShowCreateModal(true);
        }
      } else if (certificateCountry === "AR") {
        setCreateModalInitialMode("registered");
        setShowCreateModal(true);
      }
      setRequestedQuickAction(null);
      return;
    }
    setShowCertificateModal(true);
    setRequestedQuickAction(null);
  }, [requestedQuickAction, countryContextReady, certificateCountry, externalProviderEnabled, selectedPatientId]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/doctors/certificates?context=country", {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("certificate_country_lookup_failed");
        const body: { data?: { countryCode?: string; externalProviderEnabled?: boolean } } =
          await response.json();
        if (!controller.signal.aborted) {
          setCertificateCountry(
            body.data?.countryCode === "BR" ? "BR" : body.data?.countryCode === "AR" ? "AR" : null,
          );
          setExternalProviderEnabled(body.data?.externalProviderEnabled === true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCertificateCountry(null);
          setExternalProviderEnabled(false);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCountryContextReady(true);
      });
    return () => controller.abort();
  }, []);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);
  const [firmarAvailable, setFirmarAvailable] = useState(false);
  const [firmarBusyId, setFirmarBusyId] = useState<string | null>(null);
  const [firmarError, setFirmarError] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CertificateItem | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [pendingSupersede, setPendingSupersede] = useState<{
    certificateId: string;
    reason: string;
  } | null>(null);

  const handleRevokeCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget || revokeBusy) return;
    const isBr = certificateCountry === "BR" || doctorCountry === "BR";
    const trimmed = revokeReason.trim();
    if (trimmed.length < 5) {
      setRevokeError(
        isBr
          ? "Informe um motivo com pelo menos 5 caracteres."
          : "Ingresá un motivo de al menos 5 caracteres.",
      );
      return;
    }
    setRevokeBusy(true);
    setRevokeError(null);
    try {
      const response = await fetch(
        `/api/doctors/certificates/${encodeURIComponent(revokeTarget.id)}/revoke`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            reason: trimmed,
            targetStatus: "cancelled",
          }),
        },
      );
      const json = (await response.json().catch(() => null)) as {
        success?: boolean;
        error?: { message?: string; details?: { correlationId?: string } };
      } | null;
      if (!response.ok || json?.success !== true) {
        throw new Error(
          formatCertificateErrorMessage(
            String(json?.error?.message || "certificate_revoke_failed"),
            isBr ? "BR" : "AR",
            json?.error?.details?.correlationId ?? null,
          ),
        );
      }
      setRevokeTarget(null);
      setRevokeReason("");
      await fetchCertificates();
    } catch (err) {
      setRevokeError(
        err instanceof Error
          ? err.message
          : isBr
            ? "Não foi possível anular o atestado."
            : "No se pudo anular el certificado.",
      );
    } finally {
      setRevokeBusy(false);
    }
  };

  const fetchCertificates = useCallback(async () => {
    if (!selectedPatientId) {
      setCertificates([]);
      return;
    }
    setCertLoading(true);
    setCertError(null);
    try {
      const res = await fetch(
        `/api/doctors/certificates?patientId=${encodeURIComponent(selectedPatientId)}`,
        {
          credentials: "include",
        },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setCertificates(json.data);
      }
    } catch {
      setCertError(
        certificateCountry === "BR" || doctorCountry === "BR"
          ? "Não foi possível carregar os atestados médicos."
          : "No se pudieron cargar los certificados médicos.",
      );
    } finally {
      setCertLoading(false);
    }
  }, [selectedPatientId, certificateCountry, doctorCountry]);

  useEffect(() => {
    if (selectedPatientId) {
      void fetchCertificates();
    } else {
      setCertificates([]);
    }
  }, [selectedPatientId, fetchCertificates]);

  // FirmAR is hidden until the server reports BOTH release gates enabled.
  useEffect(() => {
    const draft =
      docMode === "certificates" ? certificates.find((cert) => cert.status === "draft") : undefined;
    if (!draft) {
      setFirmarAvailable(false);
      return;
    }
    const controller = new AbortController();
    setFirmarAvailable(false);
    void fetch(`/api/doctors/certificates/${encodeURIComponent(draft.id)}/firmar`, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const json: { success?: boolean; data?: { integrationEnabled?: boolean } } =
          await res.json();
        if (!controller.signal.aborted)
          setFirmarAvailable(json.success === true && json.data?.integrationEnabled === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFirmarAvailable(false);
      });
    return () => controller.abort();
  }, [certificates, docMode]);

  const startFirmarSignature = async (certificateId: string): Promise<void> => {
    if (!firmarAvailable || firmarBusyId) return;
    setFirmarBusyId(certificateId);
    setFirmarError(null);
    try {
      const response = await issueFetch(
        `/api/doctors/certificates/${encodeURIComponent(certificateId)}/firmar`,
        {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        },
      );
      if (!response.ok) throw new Error("No se pudo iniciar la firma digital.");
      const json: { success?: boolean; data?: { status?: string; authorizationUrl?: string } } =
        await response.json();
      if (json.success !== true || json.data?.status !== "awaiting_doctor_authorization") {
        throw new Error("La solicitud no fue autorizada.");
      }
      const url = new URL(json.data.authorizationUrl ?? "");
      if (
        url.protocol !== "https:" ||
        !["firmar.gob.ar", "tst.firmar.gob.ar"].includes(url.hostname)
      ) {
        throw new Error("Destino de firma no autorizado.");
      }
      window.location.assign(url.href);
    } catch (error) {
      setFirmarError(error instanceof Error ? error.message : "Error al iniciar la firma");
    } finally {
      setFirmarBusyId(null);
    }
  };

  const selectedPatient = useMemo(
    () => allPatients.find((p) => p.id === selectedPatientId),
    [allPatients, selectedPatientId],
  );

  // ─── Derived data ────────────────────────────────────────────────────────

  const stats = useMemo(() => {
    const total = prescriptions.length;
    const drafts = prescriptions.filter((rx) => !isCuirPresent(rx)).length;
    const active = prescriptions.filter((rx) => isActive(rx)).length;
    const dispensed = prescriptions.filter((rx) => isDispensed(rx)).length;
    const expired = prescriptions.filter((rx) => isCancelledOrExpired(rx)).length;
    return { total, drafts, active, dispensed, expired };
  }, [prescriptions]);

  const filteredPrescriptions = useMemo(() => {
    let list = prescriptions;

    if (activeTab === "draft") list = list.filter((rx) => !isCuirPresent(rx));
    else if (activeTab === "active") list = list.filter((rx) => isActive(rx));
    else if (activeTab === "dispensed") list = list.filter((rx) => isDispensed(rx));
    else if (activeTab === "cancelled") list = list.filter((rx) => isCancelledOrExpired(rx));

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter((rx) => {
        const { medicationName, diagnosis, patientName, patientDocument } = mapCoreToDisplay(rx);
        const cuir = getCuir(rx);
        return (
          medicationName.toLowerCase().includes(q) ||
          diagnosis.toLowerCase().includes(q) ||
          (patientName ?? "").toLowerCase().includes(q) ||
          (patientDocument ?? "").toLowerCase().includes(q) ||
          cuir?.toLowerCase().includes(q)
        );
      });
    }

    return list;
  }, [prescriptions, activeTab, search]);

  const viewPrescription = (rx: IssuedPrescription): void => {
    const url = getPrescriptionViewUrl(rx);
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    setSelectedPrescription(rx);
    setShowDetailPanel(true);
  };

  const inspectPrescription = (rx: IssuedPrescription): void => {
    setSelectedPrescription(rx);
    setShowDetailPanel(true);
  };

  const printPrescription = (rx: IssuedPrescription): void => {
    if (!printPrescriptionArtifact(rx)) {
      inspectPrescription(rx);
    }
  };

  const handleSaved = (): void => {
    refresh();
    setEditingPrescription(null);
  };

  const handleEventualPatientCreated = (patientId: UUID, contact: string): void => {
    setSelectedPatientId(patientId);
    setEventualPatientContact(contact);
    setMemedDelivery(null);
    setShowCreateModal(false);
    setCreateModalInitialMode("registered");
    setEditingPrescription(null);
    setShowMemedWidget(true);
    void fetchEventualPatients();
  };

  const handleCreateDraft = async (
    p: PrescriptionDraftForm,
  ): Promise<{ id: string; patient_id: string | null }> => {
    const created = await createDraft({
      patient_id: p.patient_id ?? selectedPatientId ?? undefined,
      idempotency_key: p.idempotency_key,
      external_patient: p.external_patient,
      medication_name: p.medication_name,
      dosage: p.dosage,
      frequency: p.frequency,
      duration: p.duration,
      instructions: p.instructions,
      diagnosis: p.diagnosis,
      notes: p.notes,
      status: p.status,
      start_date: p.start_date,
      end_date: p.end_date,
    });
    if (created.patient_id && created.patient_id !== selectedPatientId) {
      setSelectedPatientId(created.patient_id);
    }
    return { id: created.id, patient_id: created.patient_id, ...p };
  };

  const effectiveCountry =
    certificateCountry ?? (doctorCountry === "AR" || doctorCountry === "BR" ? doctorCountry : null);
  const useBrMemedPrimary = effectiveCountry === "BR" && externalProviderEnabled;

  const openPrimaryPrescriptionAction = (): void => {
    setEditingPrescription(null);
    if (effectiveCountry === "BR") {
      if (!externalProviderEnabled) {
        return;
      }
      if (selectedPatientId) {
        setShowMemedWidget(true);
      } else {
        setCreateModalInitialMode("external");
        setShowCreateModal(true);
      }
      return;
    }
    setCreateModalInitialMode("registered");
    setShowCreateModal(true);
  };

  return (
    <DoctorsPortalFrame
      title="Recetas Médicas"
      description="Gestión completa de recetas y prescripciones médicas"
      activeSection="prescriptions"
      hideDefaultHeader
      hideRightSidebar
    >
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* ── Header ── */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-neutral-900">Recetas Médicas</h1>
            <p className="mt-1 text-sm text-neutral-500">
              {selectedPatientId
                ? "Administrá las prescripciones del paciente seleccionado"
                : "Creá una receta para un paciente de la plataforma o cargá sus datos manualmente"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {useBrMemedPrimary && (
              <button
                type="button"
                onClick={openPrimaryPrescriptionAction}
                title={
                  selectedPatientId
                    ? "Emitir receita digital oficial"
                    : "Cadastrar ou selecionar paciente BR"
                }
                className="inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-am-primary-700 active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" />
                Receita digital
              </button>
            )}
            {effectiveCountry === "AR" && (
              <button
                type="button"
                onClick={openPrimaryPrescriptionAction}
                className="inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-am-primary-700 active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" />
                {externalProviderEnabled ? "Receta AR (Farmalink)" : "Receta AR interna"}
              </button>
            )}
            {effectiveCountry === "BR" && !externalProviderEnabled && (
              <span
                role="status"
                className="inline-flex items-center rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900"
              >
                Emissão oficial BR indisponível no momento.
              </span>
            )}
            {!effectiveCountry && (
              <span
                role="status"
                className="rounded-lg border border-amber-300 px-3 py-2 text-sm text-amber-900"
              >
                Verificá la matrícula y el país del médico antes de emitir.
              </span>
            )}
            <button
              onClick={() => setShowCertificateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-am-primary-700 active:scale-[0.97]"
            >
              <FileText className="h-4 w-4" />
              {certificateCountry === "BR" || doctorCountry === "BR" ? "Preparar atestado" : "Preparar certificado"}
            </button>
          </div>
        </motion.div>

        {doctorCountry === "BR" && <BrazilEnablementPanel />}

        {/* ── Patient Selector ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 rounded-xl border border-neutral-200 bg-white p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-neutral-500 uppercase tracking-wider">
              Seleccionar paciente
            </label>
            {certificateCountry === "BR" && externalProviderEnabled && (
              <button
                type="button"
                onClick={() => {
                  setSelectedPatientId(null);
                  setEditingPrescription(null);
                  setCreateModalInitialMode("external");
                  setShowCreateModal(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-am-primary-200 bg-am-primary-50 px-3 py-1.5 text-xs font-semibold text-am-primary-700 transition hover:bg-am-primary-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {isBrazilDoctor ? "Novo paciente BR" : "Nuevo paciente BR"}
              </button>
            )}
          </div>
          {patientsLoading && allPatients.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              {isBrazilDoctor ? "Carregando pacientes..." : "Cargando pacientes..."}
            </div>
          ) : (
            <>
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder={
                    isBrazilDoctor
                      ? "Buscar por nome, sobrenome ou CPF..."
                      : "Buscar por nombre, apellido o DNI..."
                  }
                  className="w-full rounded-lg border border-neutral-200 bg-white py-2 pl-10 pr-4 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                />
              </div>
              <div className="flex flex-wrap gap-2 max-h-44 overflow-y-auto">
                {filteredPatients.slice(0, 50).map((p) => {
                  const name = getPatientDisplayName(p);
                  const secondaryLabel = getPatientSecondaryLabel(p);
                  const isSelected = selectedPatientId === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => {
                        if (isSelected) {
                          setSelectedPatientId(null);
                          setEventualPatientContact("");
                        } else {
                          setSelectedPatientId(p.id);
                          setEventualPatientContact(
                            p.contact ?? p.profile?.phone ?? p.profile?.email ?? "",
                          );
                        }
                      }}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-all ${
                        isSelected
                          ? "border-neutral-900 bg-am-primary-600 text-white"
                          : "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50"
                      }`}
                    >
                      <User className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[220px] truncate">{name}</span>
                      <span className="text-[10px] opacity-70">{secondaryLabel}</span>
                      {p.isEventual && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {p.documentType === "CPF" ? "BR" : "Eventual"}
                        </span>
                      )}
                    </button>
                  );
                })}
                {filteredPatients.length === 0 && (
                  <p className="text-sm text-neutral-400">No se encontraron pacientes.</p>
                )}
              </div>
            </>
          )}
        </motion.div>

        {/* ── Content when no patient selected ── */}
        {!selectedPatientId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-20 text-center"
          >
            <User className="mb-4 h-12 w-12 text-neutral-300" />
            <p className="text-lg font-medium text-neutral-600">Seleccioná un paciente</p>
            <p className="mt-1 text-sm text-neutral-400">
              Elegí un paciente para ver su historial o creá una receta cargando sus datos
              manualmente.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 justify-center">
              {(effectiveCountry === "AR" || useBrMemedPrimary) && (
                <button
                  type="button"
                  onClick={openPrimaryPrescriptionAction}
                  className="inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-am-primary-700"
                >
                  <Plus className="h-4 w-4" />
                  {useBrMemedPrimary ? "Receita digital" : "Nueva receta"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCertificateModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50"
              >
                <FileText className="h-4 w-4" />
                {certificateCountry === "BR" || doctorCountry === "BR" ? "Preparar atestado" : "Preparar certificado"}
              </button>
            </div>
          </motion.div>
        )}

        {/* ── Document Mode Selector when patient selected ── */}
        {selectedPatientId && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDocMode("prescriptions")}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                    docMode === "prescriptions"
                      ? "bg-am-primary-600 text-white shadow-sm"
                      : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                  }`}
                >
                  <Pill className="h-4 w-4" />
                  Recetas Médicas
                  <span
                    className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                      docMode === "prescriptions"
                        ? "bg-white/20 text-white"
                        : "bg-neutral-200 text-neutral-700"
                    }`}
                  >
                    {stats.total}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setDocMode("certificates")}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                    docMode === "certificates"
                      ? "bg-am-primary-700 text-white shadow-sm"
                      : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  {certificateCountry === "BR" || doctorCountry === "BR" ? "Atestados Médicos" : "Certificados Médicos"}
                  <span
                    className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                      docMode === "certificates"
                        ? "bg-white/20 text-white"
                        : "bg-neutral-200 text-neutral-700"
                    }`}
                  >
                    {certificates.length}
                  </span>
                </button>
              </div>

              {docMode === "certificates" && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/doctors/documentos/archivar"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
                  >
                    <FileCheck className="h-3.5 w-3.5" />
                    Archivar PDF externo
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowCertificateModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-am-primary-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-am-primary-700 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {certificateCountry === "BR" || doctorCountry === "BR" ? "Preparar atestado" : "Preparar certificado"}
                  </button>
                </div>
              )}
          </div>
        )}

            {(selectedPatientId ? docMode === "prescriptions" : (rxLoading || Boolean(rxError) || prescriptions.length > 0)) && (
              <>
                {!selectedPatientId && (
                  <div className="mt-6 mb-4 flex items-center justify-between">
                    <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
                      {isBrazilDoctor ? "Receitas recentes dos seus pacientes" : "Recetas recientes de tus pacientes"}
                    </h2>
                  </div>
                )}
                {/* Stats */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 }}
                  className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5"
                >
                  {(
                    [
                      {
                        label: "Total",
                        value: stats.total,
                        icon: ClipboardList,
                        color: "text-neutral-900 bg-neutral-100",
                      },
                      {
                        label: "Borradores",
                        value: stats.drafts,
                        icon: FileText,
                        color: "text-amber-600 bg-amber-100",
                      },
                      {
                        label: "Activas",
                        value: stats.active,
                        icon: CheckCircle2,
                        color: "text-am-primary-600 bg-am-primary-100",
                      },
                      {
                        label: "Dispensadas",
                        value: stats.dispensed,
                        icon: Pill,
                        color: "text-green-600 bg-green-100",
                      },
                      {
                        label: "Vencidas/Canc.",
                        value: stats.expired,
                        icon: AlertCircle,
                        color: "text-gray-500 bg-gray-100",
                      },
                    ] as const
                  ).map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl border border-neutral-200 bg-white p-4 transition-shadow hover:shadow-sm"
                    >
                      <div className="mb-2 flex items-center gap-2">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-lg ${stat.color}`}
                        >
                          <stat.icon className="h-3.5 w-3.5" />
                        </div>
                        <span className="text-[11px] font-medium uppercase tracking-wider text-neutral-500">
                          {stat.label}
                        </span>
                      </div>
                      <p className="text-2xl font-light tracking-tight text-neutral-900">
                        {stat.value}
                      </p>
                    </div>
                  ))}
                </motion.div>

                {/* Tabs & Search */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 }}
                  className="mb-6 space-y-4"
                >
                  <div className="flex flex-wrap gap-1 rounded-xl bg-neutral-100 p-1">
                    {(
                      [
                        { key: "all" as TabType, label: "Todas" },
                        { key: "draft" as TabType, label: "Borradores" },
                        { key: "active" as TabType, label: "Activas" },
                        { key: "dispensed" as TabType, label: "Dispensadas" },
                        { key: "cancelled" as TabType, label: "Vencidas/Canceladas" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        onClick={() => setActiveTab(tab.key)}
                        className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                          activeTab === tab.key
                            ? "bg-white text-neutral-900 shadow-sm"
                            : "text-neutral-500 hover:text-neutral-700"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar por medicamento, diagnóstico o CUIR..."
                      className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-10 pr-4 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-400"
                    />
                  </div>
                </motion.div>

                {/* Loading */}
                {rxLoading && (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
                  </div>
                )}

                {/* Error */}
                {rxError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {rxError}
                  </div>
                )}

                {/* Prescriptions List */}
                {!rxLoading && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.15 }}
                    className="space-y-3"
                  >
                    {filteredPrescriptions.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-16 text-center">
                        <ClipboardList className="mb-4 h-12 w-12 text-neutral-300" />
                        <p className="text-lg font-medium text-neutral-600">
                          No se encontraron recetas
                        </p>
                        <p className="mt-1 text-sm text-neutral-400">
                          {search
                            ? "Intentá con otros términos de búsqueda"
                            : "Creá la primera receta para este paciente"}
                        </p>
                        {!search && (
                          <button
                            type="button"
                            onClick={openPrimaryPrescriptionAction}
                            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-am-primary-700"
                          >
                            <Plus className="h-4 w-4" />
                            {useBrMemedPrimary ? "Receita digital" : "Nueva receta"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <AnimatePresence>
                        {filteredPrescriptions.map((rx, index) => {
                          const { medicationName, dosage, diagnosis, patientName, patientDocument } = mapCoreToDisplay(rx);
                          const rxPatientId = String(rx.patient?.patientId ?? "");
                          const matchedPatient = rxPatientId
                            ? allPatients.find((p) => p.id === rxPatientId)
                            : undefined;
                          const displayPatientName =
                            patientName ??
                            (matchedPatient ? getPatientDisplayName(matchedPatient) : null);
                          const displayPatientDocument =
                            patientDocument ??
                            (matchedPatient ? getPatientSecondaryLabel(matchedPatient) : null);
                          const cuir = getCuir(rx);
                          const status = getStatusField(rx);
                          const createdAt = getCreatedAt(rx);
                          const viewUrl = getPrescriptionViewUrl(rx);
                          const canRecoverDraft = status === "draft" && !cuir && effectiveCountry === "AR";
                          return (
                            <motion.div
                              key={getId(rx)}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: index * 0.03 }}
                              className="group rounded-xl border border-neutral-200 bg-white p-4 transition-all hover:border-neutral-300 hover:shadow-sm sm:p-5"
                            >
                              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                                <div className="flex-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-2 mb-2">
                                    <h3 className="text-base font-semibold text-neutral-900 truncate">
                                      {medicationName}
                                    </h3>
                                    {getStatusBadge(status)}
                                    {displayPatientName ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (rxPatientId) setSelectedPatientId(rxPatientId);
                                        }}
                                        className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100"
                                      >
                                        <User className="h-3 w-3" />
                                        {displayPatientName}
                                        {displayPatientDocument ? ` · ${displayPatientDocument}` : ""}
                                      </button>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                                        Paciente sin identificar
                                      </span>
                                    )}
                                  </div>
                                  {dosage && (
                                    <p className="text-sm text-neutral-500">
                                      <Pill className="inline h-3.5 w-3.5 mr-1" />
                                      {dosage}
                                    </p>
                                  )}
                                  {diagnosis && (
                                    <p className="mt-1 text-sm text-neutral-700">
                                      <span className="font-medium">Dx:</span> {diagnosis}
                                    </p>
                                  )}
                                  <div className="mt-2 flex items-center gap-2 text-[11px] text-neutral-400">
                                    <Clock className="h-3 w-3" />
                                    <span>{formatDateTime(createdAt, dateLocale)}</span>
                                    {cuir && (
                                      <span className="font-mono text-[10px] text-am-primary-500">
                                        {cuir}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {canRecoverDraft && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (rxPatientId) setSelectedPatientId(rxPatientId);
                                        setEditingPrescription(rx);
                                        setCreateModalInitialMode("registered");
                                        setShowCreateModal(true);
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-sky-700 shadow-sm"
                                    >
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Editar y emitir
                                    </button>
                                  )}
                                  {viewUrl && (
                                    <a
                                      href={viewUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-am-primary-600 px-3 py-2 text-xs font-medium text-white transition hover:bg-am-primary-700 shadow-sm"
                                      title="Descargar o ver PDF oficial"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                      Descargar PDF
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => viewPrescription(rx)}
                                    disabled={!viewUrl}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 hover:border-neutral-300"
                                    title={
                                      viewUrl
                                        ? "Abrir receta digital"
                                        : "La receta todavia no tiene PDF/verificador"
                                    }
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    Ver
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => printPrescription(rx)}
                                    disabled={!viewUrl}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 hover:border-neutral-300 disabled:cursor-not-allowed disabled:opacity-40"
                                    title={
                                      viewUrl
                                        ? "Abrir receta para imprimir"
                                        : "La receta todavia no tiene PDF/verificador"
                                    }
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                    Imprimir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => inspectPrescription(rx)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 hover:border-neutral-300"
                                  >
                                    <FileText className="h-3.5 w-3.5" />
                                    Detalle
                                  </button>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                      </AnimatePresence>
                    )}
                  </motion.div>
                )}
              </>
            )}

            {selectedPatientId && docMode === "certificates" && (
              <div className="space-y-4">
                {certLoading && (
                  <div className="flex items-center justify-center py-16">
                    <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
                  </div>
                )}

                {certError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {certError}
                  </div>
                )}

                {!certLoading && certificates.length === 0 && (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50 px-6 py-16 text-center">
                    <FileCheck className="mb-4 h-12 w-12 text-neutral-300" />
                    <p className="text-lg font-medium text-neutral-600">
                      {certificateCountry === "BR" || doctorCountry === "BR" ? "No hay atestados emitidos" : "No hay certificados emitidos"}
                    </p>
                    <p className="mt-1 text-sm text-neutral-400">
                      Emití reposos laborales, escolares o certificados de aptitud física para este
                      paciente.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowCertificateModal(true)}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-am-primary-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-am-primary-700 shadow-sm"
                    >
                      <Plus className="h-4 w-4" />
                      {certificateCountry === "BR" || doctorCountry === "BR" ? "Preparar atestado" : "Preparar certificado"}
                    </button>
                  </div>
                )}

                {firmarError && (
                  <div
                    role="alert"
                    className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                  >
                    {firmarError}
                  </div>
                )}
                {!certLoading && certificates.length > 0 && (
                  <div className="space-y-3">
                    {certificates.map((cert) => {
                      const isMemedAtestado = cert.source === "memed";
                      const certUrl = isMemedAtestado
                        ? cert.signed_pdf_url || undefined
                        : cert.status === "draft" || cert.status === "signed"
                          ? `/api/doctors/certificates/${encodeURIComponent(cert.id)}/pdf`
                          : undefined;
                      const isBrCert = certificateCountry === "BR" || doctorCountry === "BR";
                      const typeLabel = isMemedAtestado
                        ? "Atestado digital · ICP-Brasil"
                        : getCertificateTypeLabel(
                            cert.certificate_type,
                            cert.country_code ?? (isBrCert ? "BR" : "AR"),
                          );
                      const statusLabel = isMemedAtestado
                        ? cert.status === 'patient_delivery_enabled'
                          ? "Assinado e disponível para entrega"
                          : cert.status === 'provider_signed'
                            ? "Assinatura confirmada; entrega pendente"
                            : "Registrado; assinatura e entrega pendentes"
                        : getCertificateStatusLabel(
                            cert.status,
                            cert.country_code ?? (isBrCert ? "BR" : "AR"),
                            cert.signature_method ?? null,
                          );
                      const isRevokedOrSuperseded =
                        cert.status === "cancelled" ||
                        cert.status === "superseded" ||
                        Boolean(cert.revoked_at);
                      return (
                        <div
                          key={cert.id}
                          className="rounded-xl border border-neutral-200 bg-white p-4 transition-all hover:border-neutral-300 hover:shadow-sm sm:p-5"
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-am-primary-50 px-3 py-1 text-xs font-semibold text-am-primary-700 border border-am-primary-200">
                                  <FileCheck className="h-3 w-3" />
                                  {typeLabel}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                                    isRevokedOrSuperseded
                                      ? "bg-red-50 text-red-700 border-red-200"
                                      : cert.status === "draft"
                                        ? "bg-amber-50 text-amber-800 border-amber-200"
                                        : "bg-sky-50 text-sky-700 border-sky-200"
                                  }`}
                                >
                                  {isRevokedOrSuperseded ? (
                                    <AlertCircle className="h-3 w-3" />
                                  ) : (
                                    <CheckCircle2 className="h-3 w-3" />
                                  )}
                                  {statusLabel}
                                </span>
                              </div>

                              <h3 className="text-base font-semibold text-neutral-900">
                                {isMemedAtestado
                                  ? "Atestado médico digital"
                                  : Number(cert.rest_hours ?? 0) > 0
                                    ? `${cert.rest_hours} horas de dispensa médica`
                                    : cert.days_of_rest > 0
                                      ? `${cert.days_of_rest} ${cert.days_of_rest === 1 ? "día" : "días"} de reposo médico`
                                      : "Constancia de atención / Sin reposo"}
                              </h3>

                              <p className="mt-1 text-sm text-neutral-600">
                                {isBrCert ? "Referência:" : "Referencia:"}{" "}
                                <span className="font-medium text-neutral-800">
                                  {cert.start_date}
                                </span>
                                {!isMemedAtestado &&
                                  (Number(cert.rest_hours ?? 0) > 0
                                    ? " · Período expresado en horas"
                                    : cert.end_date
                                      ? ` hasta ${cert.end_date}`
                                      : "")}
                              </p>

                              {cert.hide_diagnosis ? (
                                <p className="mt-1 text-xs font-semibold text-am-primary-700 flex items-center gap-1.5">
                                  <Shield className="h-3.5 w-3.5" />
                                  {isBrCert
                                    ? "Sigilo médico preservado (CFM / LGPD)"
                                    : "Reservado por Secreto Médico (Ley 26.529 / Dec. 63/2024)"}
                                </p>
                              ) : cert.diagnosis ? (
                                <p className="mt-1 text-sm text-neutral-700">
                                  <span className="font-medium">Diagnóstico:</span> {cert.diagnosis}
                                </p>
                              ) : null}

                              {cert.observations && (
                                <p className="mt-1 text-xs text-neutral-500 italic">
                                  Obs: {cert.observations}
                                </p>
                              )}

                              {isMemedAtestado && cert.memed_unlock_code && (
                                <p className="mt-1 text-xs text-neutral-700">
                                  Código de desbloqueio:{" "}
                                  <span className="font-mono font-semibold text-neutral-900">
                                    {cert.memed_unlock_code}
                                  </span>
                                </p>
                              )}

                              <div className="mt-2 flex items-center gap-2 text-[11px] text-neutral-400">
                                <Clock className="h-3 w-3" />
                                <span>{formatDateTime(cert.created_at, dateLocale)}</span>
                                {!isMemedAtestado && cert.status === "signed" && cert.cuir && (
                                  <span className="font-mono text-[10px] text-am-primary-600 font-semibold bg-am-primary-50 px-2 py-0.5 rounded border border-am-primary-100">
                                    {`Ref.: ${cert.cuir}`}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {!isMemedAtestado && firmarAvailable && cert.status === "draft" && (
                                <button
                                  type="button"
                                  onClick={() => void startFirmarSignature(cert.id)}
                                  disabled={firmarBusyId !== null}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-am-primary-700 px-3 py-2 text-xs font-medium text-white hover:bg-am-primary-800 disabled:opacity-50"
                                  title="El médico debe autorizar personalmente cada firma mediante FirmAR"
                                >
                                  <FileCheck className="h-3.5 w-3.5" />
                                  {firmarBusyId === cert.id ? "Iniciando..." : "Firmar con FirmAR"}
                                </button>
                              )}
                              {certUrl && (
                                <a
                                  href={certUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-am-primary-700 px-3 py-2 text-xs font-medium text-white transition hover:bg-am-primary-800 shadow-sm"
                                  title={
                                    isMemedAtestado
                                      ? "Abrir documento digital emitido"
                                      : cert.status === "draft"
                                        ? "Descargar PDF privado sin firma"
                                        : "Descargar PDF firmado verificado"
                                  }
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  {isMemedAtestado
                                    ? "Abrir PDF do atestado"
                                    : cert.status === "draft"
                                      ? isBrCert
                                        ? "Baixar rascunho"
                                        : "Descargar borrador"
                                      : "Descargar PDF"}
                                </a>
                              )}
                              {!isMemedAtestado && cert.cuir && (
                                <a
                                  href={`/verify/${encodeURIComponent(cert.cuir)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 hover:border-neutral-300"
                                  title="Consultar el estado del certificado por QR"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  Verificador QR
                                </a>
                              )}
                              {!isMemedAtestado &&
                                !isRevokedOrSuperseded &&
                                (cert.status === "signed" || cert.status === "draft") && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRevokeTarget(cert);
                                        setRevokeReason("");
                                        setRevokeError(null);
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-50"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                      {isBrCert ? "Anular" : "Anular"}
                                    </button>
                                    {cert.status === "signed" && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPendingSupersede({
                                            certificateId: cert.id,
                                            reason: isBrCert
                                              ? "Substituído por novo atestado emitido após revisão clínica."
                                              : "Sustituido por nuevo certificado emitido tras revisión clínica.",
                                          });
                                          setShowCertificateModal(true);
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800 transition hover:bg-sky-100"
                                      >
                                        <FileText className="h-3.5 w-3.5" />
                                        {isBrCert ? "Substituir" : "Sustituir"}
                                      </button>
                                    )}
                                  </>
                                )}
                            </div>
                          </div>
                          {isRevokedOrSuperseded && cert.revocation_reason && (
                            <p className="mt-2 rounded-lg bg-red-50 px-3 py-1.5 text-xs text-red-700 border border-red-100">
                              <strong>{isBrCert ? "Motivo:" : "Motivo:"}</strong>{" "}
                              {cert.revocation_reason}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

      </div>

      {/* ── PrescriptionCreateModal ── */}
      {showCreateModal &&
        (effectiveCountry === "AR" ||
          (effectiveCountry === "BR" &&
            externalProviderEnabled &&
            createModalInitialMode === "external")) && (
        <PrescriptionCreateModal
          allowEventualPatientCreation
          initialQuickPatientMode={createModalInitialMode}
          eventualPatients={eventualPatients}
          patientId={(selectedPatientId ?? undefined) as UUID | undefined}
          onPatientSelected={setSelectedPatientId}
          onEventualPatientCreated={effectiveCountry === "BR" && externalProviderEnabled
            ? handleEventualPatientCreated : undefined}
          doctorCareCountry={effectiveCountry ?? undefined}
          onClose={() => {
            setShowCreateModal(false);
            setCreateModalInitialMode("registered");
          }}
          onSaved={() => {
            handleSaved();
            void fetchEventualPatients();
          }}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          addPrescription={handleCreateDraft as any}
          updatePrescription={async (id: UUID, updates: Record<string, unknown>) => {
            await updatePrescription(id as string, updates);
          }}
          issuePrescription={
            certificateCountry === "AR"
              ? async (id: UUID) => {
                  return await issuePrescription(id as string);
                }
              : undefined
          }
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          editingPrescription={editingPrescription as any}
          renewalPrefill={renewalPrefill}
          submitLabel={
            editingPrescription
              ? "Guardar cambios"
              : renewalPrefill
                ? "Renovar y emitir receta"
                : "Crear y emitir receta"
          }
        />
      )}

      {/* ── CertificateCreateModal ── */}
      {showCertificateModal && certificateCountry && (
        <CertificateCreateModal
          patientId={selectedPatientId ?? undefined}
          countryCode={certificateCountry}
          patientName={selectedPatient ? getPatientDisplayName(selectedPatient) : undefined}
          patientDni={selectedPatient?.dni ?? undefined}
          onClose={() => {
            setShowCertificateModal(false);
            setPendingSupersede(null);
          }}
          onCreated={(created) => {
            if (pendingSupersede && created.id !== pendingSupersede.certificateId) {
              const target = pendingSupersede;
              setPendingSupersede(null);
              void fetch(
                `/api/doctors/certificates/${encodeURIComponent(target.certificateId)}/revoke`,
                {
                  method: "POST",
                  credentials: "include",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    reason: target.reason,
                    targetStatus: "superseded",
                    supersededById: created.id,
                  }),
                },
              ).finally(() => {
                void fetchCertificates();
              });
            } else if (created.patient_id === selectedPatientId) {
              void fetchCertificates();
            } else {
              setSelectedPatientId(created.patient_id);
            }
            setDocMode("certificates");
          }}
          onMemedIssued={() => {
            void fetchCertificates();
          }}
        />
      )}

      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRevokeCertificate}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-neutral-200 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  {certificateCountry === "BR" || doctorCountry === "BR"
                    ? "Anular atestado médico"
                    : "Anular certificado médico"}
                </h3>
                <p className="mt-1 text-xs text-neutral-500">
                  {certificateCountry === "BR" || doctorCountry === "BR"
                    ? "O documento deixará de valer na verificação pública e ficará marcado como anulado."
                    : "El documento dejará de ser válido en la verificación pública y quedará marcado como anulado."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label
                htmlFor="revoke-reason"
                className="block text-xs font-semibold text-neutral-700 mb-1"
              >
                {certificateCountry === "BR" || doctorCountry === "BR"
                  ? "Motivo obrigatório da anulação"
                  : "Motivo obligatorio de anulación"}
              </label>
              <textarea
                id="revoke-reason"
                rows={3}
                required
                minLength={5}
                maxLength={500}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder={
                  certificateCountry === "BR" || doctorCountry === "BR"
                    ? "Ex.: Erro nas datas de afastamento; novo atestado será emitido."
                    : "Ej.: Error en las fechas de reposo; se emitirá un nuevo certificado."
                }
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-sky-500 focus:outline-none"
              />
            </div>
            {revokeError && (
              <p role="alert" className="text-xs text-red-700 bg-red-50 rounded-lg p-2.5 border border-red-200">
                {revokeError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-xl border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={revokeBusy}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {revokeBusy
                  ? certificateCountry === "BR" || doctorCountry === "BR"
                    ? "Anulando..."
                    : "Anulando..."
                  : certificateCountry === "BR" || doctorCountry === "BR"
                    ? "Confirmar anulação"
                    : "Confirmar anulación"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showCertificateModal && !certificateCountry && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900"
        >
          {doctorCountry === "BR"
            ? "Não foi possível determinar a jurisdição do médico. Verifique o CRM/UF antes de criar o atestado."
            : "No fue posible determinar la jurisdicción del médico. Verificá la matrícula y el país antes de crear el certificado."}
          <button
            type="button"
            onClick={() => setShowCertificateModal(false)}
            className="ml-3 underline"
          >
            {doctorCountry === "BR" ? "Fechar" : "Cerrar"}
          </button>
        </div>
      )}

      {/* ── Detail panel ── */}
      <AnimatePresence>
        {showDetailPanel && selectedPrescription && (
          <PrescriptionDetailPanel
            prescription={selectedPrescription}
            locale={dateLocale}
            onClose={() => {
              setShowDetailPanel(false);
              setSelectedPrescription(null);
            }}
          />
        )}
      </AnimatePresence>

      {/* ── Memed Widget ── */}
      {memedDelivery && (
        <section className="fixed bottom-4 left-4 right-4 z-[60] mx-auto max-w-2xl rounded-xl border border-sky-200 bg-white p-4 shadow-xl" aria-live="polite">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-sky-900">Receita digital registrada. Compartilhe o documento com o paciente.</p>
              {memedDelivery.accessCode && <p className="mt-1 text-xs text-am-surface-600">Código de acesso: <strong>{memedDelivery.accessCode}</strong></p>}
            </div>
            <button type="button" onClick={() => setMemedDelivery(null)} className="rounded px-2 py-1 text-xs text-am-surface-500 hover:bg-am-surface-100">Fechar</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={memedDelivery.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700">Abrir / baixar receita</a>
            {memedDelivery.contact && !memedDelivery.contact.includes("@") && (
              <a href={`https://wa.me/${memedDelivery.contact.replace(/\D/g, "")}?text=${encodeURIComponent(`Sua receita digital da AutaMedica: ${memedDelivery.url}${memedDelivery.accessCode ? `\nCódigo de acesso: ${memedDelivery.accessCode}` : ""}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50">Enviar por WhatsApp</a>
            )}
            {memedDelivery.contact.includes("@") && (
              <a href={`mailto:${encodeURIComponent(memedDelivery.contact)}?subject=${encodeURIComponent("Sua receita digital da AutaMedica")}&body=${encodeURIComponent(`Sua receita digital: ${memedDelivery.url}${memedDelivery.accessCode ? `\nCódigo de acesso: ${memedDelivery.accessCode}` : ""}`)}`} className="inline-flex min-h-10 items-center rounded-lg border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50">Enviar por e-mail</a>
            )}
            <button type="button" onClick={() => {
              void navigator.clipboard.writeText(memedDelivery.url).catch(() => undefined);
            }} className="inline-flex min-h-10 items-center rounded-lg border border-sky-300 px-3 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50">Copiar link</button>
          </div>
        </section>
      )}

      {showMemedWidget &&
        certificateCountry === "BR" &&
        externalProviderEnabled &&
        selectedPatientId && (
          <MemedPrescriptionWidget
            patientId={selectedPatientId}
            onPrescriptionSaved={async (prescriptionId) => {
              const response = await issueFetch("/api/doctors/prescriptions/memed-event", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "issued",
                  patientId: selectedPatientId,
                  prescriptionId,
                }),
              });
              const envelope = await response.json().catch(() => null) as {
                success?: boolean;
                data?: {
                  digitalLinkUrl?: string | null;
                  fullDocumentUrl?: string | null;
                  digitalUnlockCode?: string | null;
                };
              } | null;
              if (!response.ok || envelope?.success !== true) {
                throw new Error(
                  doctorCountry === "BR"
                    ? "Falha ao registrar receita digital."
                    : "No se pudo registrar la receta digital.",
                );
              }
              const url = envelope.data?.fullDocumentUrl || envelope.data?.digitalLinkUrl;
              if (url) {
                setMemedDelivery({
                  url,
                  contact: eventualPatientContact,
                  accessCode: envelope.data?.digitalUnlockCode || undefined,
                });
              }
              refresh();
              void fetchCertificates();
            }}
            onPrescriptionDeleted={async (prescriptionId) => {
              const response = await fetch("/api/doctors/prescriptions/memed-event", {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "deleted",
                  patientId: selectedPatientId,
                  prescriptionId,
                }),
              });
              if (!response.ok) {
                throw new Error(
                  doctorCountry === "BR"
                    ? "Falha ao sincronizar exclusão da receita."
                    : "No se pudo sincronizar la eliminación de la receta.",
                );
              }
              refresh();
              void fetchCertificates();
            }}
            onClose={() => setShowMemedWidget(false)}
          />
        )}
    </DoctorsPortalFrame>
  );
}

// ─── Helper functions ──────────────────────────────────────────────────────

function isCuirPresent(rx: IssuedPrescription): boolean {
  return Boolean((rx as unknown as Record<string, unknown>).cuir);
}

function isActive(rx: IssuedPrescription): boolean {
  const status = getStatusField(rx);
  return isCuirPresent(rx) && !["dispensed_total", "cancelled", "expired"].includes(status);
}

function isDispensed(rx: IssuedPrescription): boolean {
  const status = getStatusField(rx);
  return status === "dispensed_total" || status === "dispensed_partial";
}

function isCancelledOrExpired(rx: IssuedPrescription): boolean {
  const status = getStatusField(rx);
  return status === "cancelled" || status === "expired";
}

function getStatusField(rx: IssuedPrescription): string {
  return String((rx as unknown as Record<string, unknown>).status ?? "draft");
}

function getCuir(rx: IssuedPrescription): string | undefined {
  const cuir = (rx as unknown as Record<string, unknown>).cuir;
  return typeof cuir === "string" ? cuir : undefined;
}

function getCreatedAt(rx: IssuedPrescription): string {
  const raw = rx as unknown as Record<string, unknown>;
  return String(rx.issuedAt || raw.created_at || new Date().toISOString());
}

function getId(rx: IssuedPrescription): string {
  return String((rx as unknown as Record<string, unknown>).id ?? "");
}

// ─── Detail Panel Sub-component ────────────────────────────────────────────

function PrescriptionDetailPanel({
  prescription,
  locale,
  onClose,
}: {
  prescription: IssuedPrescription;
  locale: string;
  onClose: () => void;
}) {
  const detail = mapCoreToDisplay(prescription);
  const cuir = getCuir(prescription);
  const status = getStatusField(prescription);
  const createdAt = getCreatedAt(prescription);
  const signedPdfUrl =
    ((prescription as unknown as Record<string, unknown>).signed_pdf_url as string | undefined) ||
    prescription.artifacts?.signedPdfUrl ||
    (cuir ? `/verify/${encodeURIComponent(cuir)}` : undefined);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, y: 50, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 50, scale: 0.95 }}
        className="relative z-10 w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-4 rounded-t-2xl">
          <div>
            <h2 className="text-lg font-semibold text-neutral-900">{detail.medicationName}</h2>
            <p className="text-xs text-neutral-500">{detail.dosage}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100 transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-6 py-5 space-y-4">
          {detail.patientName && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase text-sky-700">Paciente</p>
              <p className="text-sm font-medium text-sky-950">
                {detail.patientName}
                {detail.patientDocument ? ` · ${detail.patientDocument}` : ""}
              </p>
            </div>
          )}
          {cuir && (
            <div className="rounded-lg bg-am-primary-50 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase text-am-primary-500">CUIR</p>
              <p className="text-sm font-mono text-am-primary-700">{cuir}</p>
            </div>
          )}
          <div className="rounded-lg bg-neutral-50 px-4 py-3">
            <p className="text-[10px] font-semibold uppercase text-neutral-500">Estado</p>
            <div className="mt-1">{getStatusBadge(status)}</div>
          </div>
          {detail.diagnosis && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-neutral-500">Diagnóstico</p>
              <p className="text-sm text-neutral-900">{detail.diagnosis}</p>
            </div>
          )}
          {detail.notes && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-neutral-500">Notas</p>
              <p className="text-sm text-neutral-700">{detail.notes}</p>
            </div>
          )}
          {createdAt && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-neutral-500">Creada</p>
              <p className="text-sm text-neutral-600">{formatDateTime(createdAt, locale)}</p>
            </div>
          )}
          {signedPdfUrl && (
            <a
              href={signedPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-am-primary-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-am-primary-700 transition shadow-sm"
            >
              <Download className="h-4 w-4" />
              Descargar PDF oficial
            </a>
          )}
        </div>
      </motion.div>
    </div>
  );
}
