"use client";

import { issueFetch } from '@/lib/mfa/issue-client';
import { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  FileText,
  Clock,
  Shield,
  EyeOff,
  CheckCircle2,
  Copy,
  AlertCircle,
  Loader2,
  Search,
  User,
  ExternalLink,
  Download,
} from "lucide-react";
import { useRealPatients } from "@/hooks/doctors/useRealPatients";
import { MemedPrescriptionWidget } from "@/components/doctors/medical/MemedPrescriptionWidget";
import {
  buildCertificateCreatePayload,
  shouldShowWebBrMemedAction,
  syncWebBrCertificateMemedEvent,
  type WebBrCertificateMemedConfirmation,
} from "@/lib/doctors/services/certificate-memed-handoff";
import {
  CERTIFICATE_TIMEZONE_OPTIONS,
  CERTIFICATE_TYPES_BY_COUNTRY,
  DEFAULT_CERTIFICATE_TIMEZONE,
  formatCertificateErrorMessage,
  getCertificateLegalGuidance,
  getCertificateTypeLabel,
} from "@/lib/doctors/services/certificate-catalog";

interface CertificateCreateModalProps {
  patientId?: string;
  patientName?: string;
  patientDni?: string;
  appointmentId?: string;
  dispatchRequestId?: string;
  countryCode?: "AR" | "BR";
  onClose: () => void;
  onCreated?: (certificate: CreatedCertificate) => void;
  onMemedIssued?: (confirmation: WebBrCertificateMemedConfirmation) => void;
}

export interface CreatedCertificate {
  id: string;
  patient_id: string;
  cuir: string | null;
  status: string;
  certificate_type: string;
  days_of_rest: number;
  rest_hours?: number | null;
  start_date: string;
  end_date?: string | null;
  timezone?: string | null;
  diagnosis?: string | null;
  country_code?: string;
  cid10_code?: string | null;
  cid_requested_by_patient?: boolean;
  hide_diagnosis: boolean;
  observations?: string | null;
  treatment?: string | null;
  qr_code_content?: string;
  signature_method?: string | null;
  revoked_at?: string | null;
  revocation_reason?: string | null;
  superseded_by_id?: string | null;
  created_at: string;
}

const QUICK_REST_CHIPS_ES = [
  { label: "24 hs (1 día)", days: 1 },
  { label: "48 hs (2 días)", days: 2 },
  { label: "72 hs (3 días)", days: 3 },
  { label: "5 días", days: 5 },
  { label: "7 días", days: 7 },
  { label: "14 días", days: 14 },
  { label: "30 días", days: 30 },
  { label: "Sin reposo", days: 0 },
];

const QUICK_REST_CHIPS_PT = [
  { label: "1 dia", days: 1 },
  { label: "2 dias", days: 2 },
  { label: "3 dias", days: 3 },
  { label: "5 dias", days: 5 },
  { label: "7 dias", days: 7 },
  { label: "14 dias", days: 14 },
  { label: "30 dias", days: 30 },
  { label: "Sem afastamento", days: 0 },
];

const FREQUENT_DIAGNOSES = [
  "Cuadro de gastroenteritis aguda febril",
  "Infección respiratoria de vías aéreas superiores (Rinofaringitis)",
  "Lumbalgia aguda con contractura paravertebral",
  "Bronquitis aguda con compromiso ventilatorio leve",
  "Cefalea tensional / migrañosa severa",
  "Examen clínico y cardiovascular dentro de parámetros normales (Apto físico)",
  "Traumatismo articular leve con indicación de reposo",
];

function getTodayString(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below.
  }
  return new Date().toISOString().split("T")[0];
}

function calculateEndDate(startDateStr: string, days: number): string | null {
  if (days <= 0) return null;
  const start = new Date(`${startDateStr}T12:00:00Z`);
  if (Number.isNaN(start.getTime())) return null;
  start.setUTCDate(start.getUTCDate() + (days - 1));
  return start.toISOString().split("T")[0];
}

function formatRestPeriod(days: number, hours?: number | null, isBr = false): string {
  const h = Number(hours ?? 0);
  if (h > 0) return isBr ? `${h} hora(s)` : `${h} hora(s)`;
  if (days <= 0) return isBr ? "Sem afastamento" : "Sin reposo";
  return isBr
    ? `${days} ${days === 1 ? "dia" : "dias"}`
    : `${days} ${days === 1 ? "día" : "días"}`;
}

export function CertificateCreateModal({
  patientId: initialPatientId,
  patientName: initialPatientName,
  patientDni: initialPatientDni,
  appointmentId,
  dispatchRequestId,
  countryCode = "AR",
  onClose,
  onCreated,
  onMemedIssued,
}: CertificateCreateModalProps) {
  const isBr = countryCode === "BR";
  const legalGuidance = getCertificateLegalGuidance(countryCode);
  const certificateTypes = CERTIFICATE_TYPES_BY_COUNTRY[countryCode];
  const timezoneOptions = CERTIFICATE_TIMEZONE_OPTIONS[countryCode];
  const quickChips = isBr ? QUICK_REST_CHIPS_PT : QUICK_REST_CHIPS_ES;

  const { patients, loading: loadingPatients } = useRealPatients();

  const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId ?? "");
  const [patientSearch, setPatientSearch] = useState("");
  const [certType, setCertType] = useState("reposo_laboral");
  const [daysOfRest, setDaysOfRest] = useState(2);
  const [timezone, setTimezone] = useState<string>(DEFAULT_CERTIFICATE_TIMEZONE[countryCode]);
  const [startDate, setStartDate] = useState(() =>
    getTodayString(DEFAULT_CERTIFICATE_TIMEZONE[countryCode]),
  );
  const [diagnosis, setDiagnosis] = useState("");
  const [treatment, setTreatment] = useState("");
  const [hideDiagnosis, setHideDiagnosis] = useState(isBr);
  const [cid10Code, setCid10Code] = useState("");
  const [cidPatientRequested, setCidPatientRequested] = useState(false);
  const [observations, setObservations] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successCert, setSuccessCert] = useState<CreatedCertificate | null>(null);
  const [copiedCuir, setCopiedCuir] = useState(false);
  const [review, setReview] = useState<{
    snapshotHash: string;
    confirmation: string;
    certificate: CreatedCertificate;
    patientName: string;
    jurisdiction?: string;
    doctorLicense?: string;
  } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reviewRevision, setReviewRevision] = useState(0);
  const [showMemedWidget, setShowMemedWidget] = useState(false);
  const [memedConfirmation, setMemedConfirmation] =
    useState<WebBrCertificateMemedConfirmation | null>(null);

  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  const submitInFlightRef = useRef(false);
  const issueInFlightRef = useRef(false);
  const onCreatedRef = useRef(onCreated);
  onCreatedRef.current = onCreated;

  const successCertId = successCert?.id;
  const successCertStatus = successCert?.status;

  useEffect(() => {
    if (!successCertId || successCertStatus !== 'draft' || countryCode === 'BR') return;
    let active = true;
    void fetch(`/api/doctors/certificates/${successCertId}/issue`, { cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || !result.success) {
          const ref = result.error?.details?.correlationId ?? null;
          throw new Error(
            formatCertificateErrorMessage(
              String(result.error?.message || "certificate_review_failed"),
              countryCode,
              ref,
            ),
          );
        }
        if (active && result.data.status === 'signed') {
          setSuccessCert(result.data.certificate);
          onCreatedRef.current?.(result.data.certificate);
        }
        if (active && result.data.status === 'draft') {
          setReview(result.data);
          setConfirmed(false);
        }
      })
      .catch((error) => {
        if (active) setErrorMsg(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, [successCertId, successCertStatus, reviewRevision, countryCode]);

  const handleIssue = async () => {
    if (!successCert || !review || !confirmed || submitting || issueInFlightRef.current) return;
    issueInFlightRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const response = await issueFetch(`/api/doctors/certificates/${successCert.id}/issue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmed: true, snapshotHash: review.snapshotHash }),
      });
      const result = await response.json();
      if (result?.code === 'MFA_REQUIRED') window.dispatchEvent(new Event('autamedica:mfa'));
      if (!response.ok || !result.success) {
        const ref = result.error?.details?.correlationId ?? null;
        throw new Error(
          formatCertificateErrorMessage(
            String(result.error?.message || "No se pudo emitir el certificado"),
            countryCode,
            ref,
          ),
        );
      }
      setSuccessCert(result.data);
      onCreatedRef.current?.(result.data);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? formatCertificateErrorMessage(error.message, countryCode)
          : isBr
            ? "Não foi possível emitir o atestado."
            : "No se pudo emitir el certificado.",
      );
      setConfirmed(false);
      setReview(null);
      setReviewRevision((value) => value + 1);
    } finally {
      issueInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const filteredPatients = useMemo(() => {
    if (!patientSearch.trim()) return patients.slice(0, 10);
    const query = patientSearch.toLowerCase().trim();
    return patients.filter((p) => {
      const name = `${p.profile?.first_name ?? ""} ${p.profile?.last_name ?? ""}`.toLowerCase();
      const dni = p.dni ? String(p.dni).toLowerCase() : "";
      return name.includes(query) || dni.includes(query);
    });
  }, [patients, patientSearch]);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId),
    [patients, selectedPatientId],
  );

  const resolvedPatientName =
    initialPatientName ??
    (selectedPatient
      ? `${selectedPatient.profile?.first_name ?? ""} ${selectedPatient.profile?.last_name ?? ""}`.trim()
      : "");
  const resolvedPatientDni = initialPatientDni ?? selectedPatient?.dni ?? "";

  const calculatedEndDate = useMemo(
    () => calculateEndDate(startDate, daysOfRest),
    [startDate, daysOfRest],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submitInFlightRef.current) return;

    if (!selectedPatientId) {
      setErrorMsg(
        isBr
          ? "Selecione um paciente para salvar o rascunho."
          : "Seleccioná un paciente para guardar el borrador.",
      );
      return;
    }

    if (daysOfRest > 0 && !diagnosis.trim()) {
      setErrorMsg(
        isBr
          ? "Informe o diagnóstico clínico para um atestado de afastamento."
          : "Ingresá el diagnóstico clínico para un certificado de reposo.",
      );
      return;
    }

    if (isBr && cid10Code.trim() && !cidPatientRequested) {
      setErrorMsg(
        "O CID-10 só pode constar do atestado mediante solicitação e concordância expressa do paciente.",
      );
      return;
    }

    submitInFlightRef.current = true;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const payload = {
        ...buildCertificateCreatePayload({
          patientId: selectedPatientId,
          appointmentId,
          dispatchRequestId,
          certificateType: certType,
          daysOfRest,
          startDate,
          endDate: calculatedEndDate,
          diagnosis,
          treatment,
          hideDiagnosis,
          cid10Code,
          cidPatientRequested,
          observations,
          countryCode,
        }),
        timezone,
        idempotency_key: idempotencyKeyRef.current,
      };

      const res = await fetch("/api/doctors/certificates", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || json.success === false) {
        const ref = json.error?.details?.correlationId ?? null;
        throw new Error(
          formatCertificateErrorMessage(
            String(
              json.error?.message ||
                json.error ||
                (isBr ? "medical_certificates_post_failed" : "medical_certificates_post_failed"),
            ),
            countryCode,
            ref,
          ),
        );
      }

      const cert = json.data ?? json;
      setSuccessCert(cert);
      onCreatedRef.current?.(cert);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? formatCertificateErrorMessage(err.message, countryCode)
          : isBr
            ? "Erro inesperado ao salvar o rascunho do atestado."
            : "Error inesperado al guardar el borrador del certificado.",
      );
    } finally {
      submitInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const copyToClipboard = async (text: string | null | undefined) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCuir(true);
      setTimeout(() => setCopiedCuir(false), 2500);
    } catch {
      // Ignore clipboard failures in restricted webviews.
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/90 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 border border-sky-500/30">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">
                {isBr ? "Atestado médico (Brasil)" : "Certificado médico (Argentina)"}
              </h2>
              <p className="text-xs text-slate-400">{legalGuidance.signatureLabel}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            aria-label={isBr ? "Fechar" : "Cerrar"}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {successCert ? (
            <div className="py-4 flex flex-col items-center text-center space-y-5">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-sky-500/20 text-sky-400 border border-sky-500/30">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-white">
                  {successCert.status === "signed"
                    ? isBr
                      ? "Atestado emitido"
                      : "Certificado emitido"
                    : isBr
                      ? "Rascunho do atestado salvo"
                      : "Revisar y confirmar certificado"}
                </h3>
                <p className="text-sm text-slate-300 mt-1 max-w-md">
                  {successCert.status === "signed"
                    ? isBr
                      ? "Emitido com sucesso. O paciente já pode consultar e baixar este atestado no portal."
                      : "Emitido con tu firma electrónica y sello. El paciente ya puede consultar y descargar este certificado en su portal."
                    : isBr
                      ? "Este rascunho ainda NÃO está assinado e não fica visível ao paciente até a confirmação oficial."
                      : "Revisá paciente, tipo, período y jurisdicción antes de confirmar personalmente la aplicación de tu firma y sello."}
                </p>
              </div>

              {/* Verification Code Box */}
              {successCert.cuir && (
                <div className="w-full rounded-xl border border-sky-500/30 bg-sky-950/30 p-4 text-left">
                  <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                    {isBr ? "Código de verificação AutaMedica" : "Código de verificación AutaMedica"}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-sm sm:text-base font-bold text-white tracking-wide break-all">
                      {successCert.cuir}
                    </span>
                    <button
                      onClick={() => void copyToClipboard(successCert.cuir)}
                      type="button"
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-sky-600/30 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-600/50 transition-colors"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedCuir ? (isBr ? "Copiado" : "Copiado") : isBr ? "Copiar" : "Copiar"}
                    </button>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="w-full flex items-center gap-2 rounded-xl bg-rose-950/50 border border-rose-800/50 p-3.5 text-left text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {shouldShowWebBrMemedAction(successCert, countryCode) && (
                <div className="w-full space-y-3 rounded-xl border border-sky-500/30 bg-slate-950/60 p-4 text-left">
                  <div className="flex flex-col gap-2">
                    <a
                      href={`/api/doctors/certificates/${successCert.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-medium text-sky-300 underline hover:text-sky-200"
                    >
                      Visualizar rascunho com marca d&apos;água
                    </a>
                    {memedConfirmation && (
                      <div
                        role="status"
                        className="rounded-lg border border-sky-500/40 bg-sky-950/40 p-3 space-y-2 text-xs text-slate-200"
                      >
                        <p className="font-semibold text-sky-200">
                          {memedConfirmation.confirmed
                            ? 'Atestado assinado e disponível para entrega ao paciente.'
                            : !memedConfirmation.atestadoDetected
                              ? 'A emissão foi registrada, mas o retorno não contém um atestado estruturado.'
                              : memedConfirmation.providerReportedSigned && !memedConfirmation.pdfAvailable
                                ? 'Assinatura informada. O PDF completo ainda não está disponível para entrega.'
                                : memedConfirmation.providerReportedSigned
                                  ? 'Assinatura confirmada; a entrega ao paciente está pendente.'
                                  : 'Documento registrado. Aguardando confirmação de assinatura e disponibilidade para entrega.'}
                        </p>
                        <p className="text-slate-300">
                          O rascunho interno permanece separado como referência de revisão.
                        </p>
                        {memedConfirmation.confirmed && memedConfirmation.deliveryUrl && (
                          <a
                            href={memedConfirmation.deliveryUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block font-semibold text-sky-300 underline"
                          >
                            Abrir documento emitido
                          </a>
                        )}
                      </div>
                    )}
                    {!memedConfirmation?.confirmed && (
                      <>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {memedConfirmation
                            ? 'Retome a emissão no portal digital e conclua o atestado. O estado continuará pendente até a assinatura e o PDF completo estarem disponíveis.'
                            : 'Para emitir o atestado oficial com assinatura qualificada ICP-Brasil (CFM), conclua a emissão pelo módulo digital integrado. Este rascunho permanece como rascunho até a confirmação oficial.'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMsg(null);
                            setShowMemedWidget(true);
                          }}
                          className="w-full rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white hover:bg-sky-500 transition-colors"
                        >
                          {memedConfirmation ? 'Continuar emissão digital' : 'Assinar e emitir digitalmente'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {successCert.status === 'draft' && countryCode !== 'BR' && (
                <button
                  type="button"
                  disabled={submitting}
                  className="text-xs text-sky-300 underline hover:text-sky-200"
                  onClick={() => {
                    setConfirmed(false);
                    setReview(null);
                    setReviewRevision((value) => value + 1);
                  }}
                >
                  Actualizar revisión
                </button>
              )}

              {review && successCert.status === 'draft' && countryCode !== 'BR' && (
                <div className="w-full space-y-4 rounded-xl border border-slate-700 bg-slate-950/60 p-4 text-left text-sm">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-sky-500/30 bg-sky-950/30 p-3">
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        Paciente
                      </span>
                      <span className="font-semibold text-white">{review.patientName}</span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        Tipo de certificado
                      </span>
                      <span className="font-semibold text-white">
                        {getCertificateTypeLabel(review.certificate.certificate_type, countryCode)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        Período / Huso
                      </span>
                      <span className="font-semibold text-white">
                        {review.certificate.start_date}
                        {review.certificate.end_date ? ` → ${review.certificate.end_date}` : ""} (
                        {formatRestPeriod(
                          review.certificate.days_of_rest,
                          review.certificate.rest_hours,
                          false,
                        )}
                        )
                      </span>
                      <span className="block text-[11px] text-slate-300">
                        {review.certificate.timezone || DEFAULT_CERTIFICATE_TIMEZONE[countryCode]}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        Jurisdicción / Matrícula
                      </span>
                      <span className="font-semibold text-white">
                        {review.jurisdiction || countryCode}
                        {review.doctorLicense ? ` · ${review.doctorLicense}` : ""}
                      </span>
                    </div>
                  </div>
                  <p>
                    <strong className="text-slate-300">Diagnóstico:</strong>{" "}
                    {review.certificate.diagnosis || "Sin diagnóstico"}
                  </p>
                  <p>
                    <strong className="text-slate-300">Incluir diagnóstico en PDF:</strong>{" "}
                    {review.certificate.hide_diagnosis ? "No (reservado)" : "Sí"}
                  </p>
                  {review.certificate.treatment && (
                    <p>
                      <strong className="text-slate-300">Tratamiento:</strong>{" "}
                      {review.certificate.treatment}
                    </p>
                  )}
                  {review.certificate.observations && (
                    <p>
                      <strong className="text-slate-300">Observaciones:</strong>{" "}
                      {review.certificate.observations}
                    </p>
                  )}
                  <a
                    href={`/api/doctors/certificates/${successCert.id}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sky-300 underline hover:text-sky-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Revisar PDF del borrador
                  </a>
                  <label className="flex items-start gap-3 rounded-lg border border-slate-700 bg-slate-900/70 p-3">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={submitting}
                      onChange={(event) => setConfirmed(event.target.checked)}
                      className="mt-1 h-4 w-4 accent-sky-500"
                    />
                    <span className="text-xs leading-relaxed text-slate-200">
                      {review.confirmation}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleIssue()}
                    disabled={!confirmed || submitting}
                    className="w-full rounded-xl bg-sky-600 p-3 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 transition-colors"
                  >
                    {submitting ? 'Emitiendo…' : 'Confirmar firma electrónica y emitir'}
                  </button>
                </div>
              )}

              {successCert.status === 'signed' && (
                <div className="w-full space-y-3 rounded-xl border border-sky-500/30 bg-sky-950/25 p-4">
                  <p className="text-xs font-medium text-sky-200">
                    {isBr
                      ? "O documento emitido inclui assinatura, carimbo, identificação profissional e QR de verificação pública sem diagnóstico."
                      : "El PDF emitido incluye tu firma gráfica, sello, matrícula y QR de verificación pública sin exponer el diagnóstico."}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <a
                      href={`/api/doctors/certificates/${successCert.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      {isBr ? "Baixar PDF emitido" : "Descargar certificado PDF"}
                    </a>
                    {successCert.cuir && (
                      <a
                        href={`/verify/${encodeURIComponent(successCert.cuir)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-800 transition-colors"
                      >
                        <ExternalLink className="h-4 w-4" />
                        {isBr ? "Verificar QR" : "Verificar QR"}
                      </a>
                    )}
                  </div>
                </div>
              )}

              <div className="flex gap-3 w-full pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full rounded-xl bg-slate-800 border border-slate-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 transition-colors"
                >
                  {isBr ? "Concluir" : "Listo"}
                </button>
              </div>
            </div>
          ) : (
            <form id="certificate-form" onSubmit={handleSubmit} className="space-y-5">
              {/* Pre-fill legal guidance banner */}
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-3.5 text-xs text-sky-100 leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <Shield className="h-4 w-4 shrink-0 text-sky-400 mt-0.5" />
                  <div>
                    <p className="font-semibold text-sky-200">{legalGuidance.title}</p>
                    <p className="mt-0.5 text-slate-300">{legalGuidance.body}</p>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl bg-rose-950/50 border border-rose-800/50 p-3.5 text-xs text-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Patient Selector */}
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  {isBr ? "Paciente destinatário" : "Paciente destinatario"}
                </label>
                {initialPatientId ? (
                  <div className="flex items-center justify-between rounded-xl border border-sky-500/40 bg-sky-950/20 px-4 py-3 text-sm">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-500/20 text-sky-300">
                        <User className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-semibold text-white">
                          {resolvedPatientName || (isBr ? "Paciente selecionado" : "Paciente asignado")}
                        </div>
                        {resolvedPatientDni && (
                          <div className="text-xs text-slate-300">
                            {isBr ? "CPF" : "DNI"}: {resolvedPatientDni}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-sky-200">
                      {isBr ? "Vinculado à consulta" : "Paciente de la consulta"}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        placeholder={
                          isBr
                            ? "Buscar paciente por nome ou CPF..."
                            : "Buscar paciente por nombre o DNI..."
                        }
                        value={patientSearch}
                        onChange={(e) => setPatientSearch(e.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2 pl-9 pr-3 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    {selectedPatientId && (
                      <div className="flex items-center justify-between rounded-lg border border-sky-500/40 bg-sky-950/25 px-3 py-2 text-xs text-sky-100">
                        <span>
                          <strong>{isBr ? "Selecionado:" : "Seleccionado:"}</strong>{" "}
                          {resolvedPatientName || selectedPatientId}
                          {resolvedPatientDni
                            ? ` · ${isBr ? "CPF" : "DNI"} ${resolvedPatientDni}`
                            : ""}
                        </span>
                        <span className="text-sky-300 font-semibold">✓</span>
                      </div>
                    )}
                    {loadingPatients ? (
                      <div className="flex items-center justify-center p-3 text-xs text-slate-400">
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        {isBr ? "Carregando pacientes..." : "Cargando pacientes..."}
                      </div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/40 p-1 space-y-1">
                        {filteredPatients.map((p) => {
                          const isSelected = selectedPatientId === p.id;
                          const name =
                            `${p.profile?.first_name ?? ""} ${p.profile?.last_name ?? ""}`.trim() ||
                            (isBr ? "Sem nome" : "Sin nombre");
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => setSelectedPatientId(p.id)}
                              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                                isSelected
                                  ? "bg-sky-600/20 border border-sky-500/40 text-sky-200"
                                  : "hover:bg-slate-800/80 text-slate-300"
                              }`}
                            >
                              <span className="font-medium text-white">{name}</span>
                              <span className="text-slate-400">
                                {p.dni ? `${isBr ? "CPF" : "DNI"}: ${p.dni}` : ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Certificate Type */}
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  {isBr ? "Tipo de atestado" : "Tipo de certificado"}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {certificateTypes.map((t) => {
                    const isSelected = certType === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setCertType(t.id)}
                        className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                          isSelected
                            ? "border-sky-500 bg-sky-500/15 text-white shadow-sm"
                            : "border-slate-800 bg-slate-800/40 hover:bg-slate-800 text-slate-300"
                        }`}
                      >
                        <span
                          className={`text-xs font-bold ${isSelected ? "text-sky-300" : "text-white"}`}
                        >
                          {t.label}
                        </span>
                        <span className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">
                          {t.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Days of Rest, Dates & Timezone */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <Clock className="h-4 w-4 text-sky-400" />
                    {isBr ? "Período de afastamento indicado" : "Período de reposo indicado"}
                  </div>
                  <span className="text-xs font-bold text-sky-300 bg-sky-500/15 px-2.5 py-0.5 rounded-full border border-sky-500/30">
                    {formatRestPeriod(daysOfRest, 0, isBr)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {quickChips.map((chip) => {
                    const isSelected = daysOfRest === chip.days;
                    return (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => setDaysOfRest(chip.days)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                          isSelected
                            ? "bg-sky-600 text-white font-bold"
                            : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      {isBr ? "Data de início" : "Fecha de inicio"}
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      {isBr ? "Término estimado" : "Fecha final (inclusive)"}
                    </label>
                    <div className="flex items-center h-[38px] rounded-xl border border-slate-800 bg-slate-900/60 px-3 text-xs text-slate-300">
                      {calculatedEndDate ? (
                        <span className="font-semibold text-sky-300">{calculatedEndDate}</span>
                      ) : (
                        <span className="text-slate-500">
                          {isBr ? "Imediato" : "Sin reposo"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-400 mb-1">
                      {isBr ? "Fuso horário" : "Huso horario"}
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                    >
                      {timezoneOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Diagnosis */}
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  {isBr ? "Diagnóstico clínico / quadro" : "Diagnóstico clínico / cuadro"}
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    isBr
                      ? "Ex.: Quadro infeccioso respiratório agudo com indicação de afastamento..."
                      : "Ej.: Cuadro infeccioso respiratorio agudo con indicación de reposo..."
                  }
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
                {!hideDiagnosis && !isBr && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FREQUENT_DIAGNOSES.map((diag) => (
                      <button
                        key={diag}
                        type="button"
                        onClick={() => setDiagnosis(diag)}
                        className="rounded-lg bg-slate-800/80 hover:bg-slate-700 px-2 py-0.5 text-[11px] text-slate-300 transition-colors line-clamp-1 max-w-[280px] text-left"
                      >
                        {diag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!isBr && (
                <div className="flex items-start justify-between rounded-xl border border-slate-800 bg-slate-950/40 p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400 mt-0.5">
                      <EyeOff className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Preservar secreto médico</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        El diagnóstico nunca se publica en el QR. Activá esta opción para omitirlo también del PDF clínico entregado a terceros.
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={hideDiagnosis}
                    onChange={(e) => setHideDiagnosis(e.target.checked)}
                    className="mt-1 h-5 w-5 rounded border-slate-700 bg-slate-800 accent-sky-500"
                  />
                </div>
              )}

              {isBr && (
                <div className="rounded-xl border border-sky-700/50 bg-sky-950/30 p-4 space-y-3">
                  <label className="block text-xs font-semibold text-sky-200">
                    CID-10 (opcional, a pedido do paciente)
                  </label>
                  <input
                    type="text"
                    value={cid10Code}
                    onChange={(e) => {
                      setCid10Code(e.target.value.toUpperCase());
                      setCidPatientRequested(false);
                    }}
                    placeholder="Ex.: J06.9"
                    maxLength={8}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                  />
                  <label className="flex items-start gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={cidPatientRequested}
                      disabled={!cid10Code.trim()}
                      onChange={(e) => setCidPatientRequested(e.target.checked)}
                      className="mt-1 accent-sky-500"
                    />
                    <span>
                      Confirmo que o(a) paciente ou representante legal solicitou e concordou expressamente com a inclusão deste CID-10, após esclarecimento sobre privacidade, e que registrei essa manifestação na ficha clínica.
                    </span>
                  </label>
                  <p className="text-[11px] text-slate-400">
                    CFM 2.381/2024, art. 5º, §§ 3º e 4º. A exigência do empregador, isoladamente, não autoriza a divulgação.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  {isBr ? "Conduta / tratamento indicado (opcional)" : "Tratamiento indicado (opcional)"}
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    isBr
                      ? "Conduta terapêutica indicada pelo profissional..."
                      : "Conducta terapéutica indicada por el profesional..."
                  }
                  value={treatment}
                  onChange={(e) => setTreatment(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  {isBr
                    ? "Observações e recomendações gerais (opcional)"
                    : "Observaciones e indicaciones generales (opcional)"}
                </label>
                <textarea
                  rows={2}
                  placeholder={
                    isBr
                      ? "Ex.: Manter hidratação abundante, controle de temperatura..."
                      : "Ej.: Mantener hidratación abundante, control de temperatura..."
                  }
                  value={observations}
                  onChange={(e) => setObservations(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        {!successCert && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-800 bg-slate-900/90 px-6 py-4">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Shield className="h-4 w-4 text-sky-400 shrink-0" />
              <span>
                {isBr
                  ? 'Salvar rascunho; assinatura qualificada obrigatória'
                  : 'Primero revisar; luego confirmar firma electrónica y sello'}
              </span>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800 transition-colors"
              >
                {isBr ? "Cancelar" : "Cancelar"}
              </button>
              <button
                type="submit"
                form="certificate-form"
                disabled={submitting || !selectedPatientId}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-5 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {isBr ? "Salvando..." : "Guardando..."}
                  </>
                ) : isBr ? (
                  "Salvar e revisar"
                ) : (
                  "Guardar y revisar"
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {showMemedWidget && successCert && countryCode === "BR" && (
        <MemedPrescriptionWidget
          patientId={successCert.patient_id}
          certificateId={successCert.id}
          requestId={dispatchRequestId}
          onPrescriptionSaved={async (prescriptionId) => {
            const confirmation = await syncWebBrCertificateMemedEvent(issueFetch, {
              action: "issued",
              patientId: successCert.patient_id,
              prescriptionId,
              certificateId: successCert.id,
              dispatchRequestId,
            });
            setMemedConfirmation(confirmation);
            setShowMemedWidget(false);
            if (confirmation.confirmed) onMemedIssued?.(confirmation);
          }}
          onPrescriptionDeleted={async (prescriptionId) => {
            await syncWebBrCertificateMemedEvent(fetch, {
              action: "deleted",
              patientId: successCert.patient_id,
              prescriptionId,
              certificateId: successCert.id,
              dispatchRequestId,
            });
            setMemedConfirmation(null);
          }}
          onClose={() => setShowMemedWidget(false)}
          onFallbackToNativePrescription={() => setShowMemedWidget(false)}
        />
      )}
    </div>
  );
}
