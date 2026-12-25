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
  resolveDoctorCareCountry,
  type DoctorJurisdictionLike,
} from "@/lib/doctors/lib/doctor-jurisdiction";
import { resolveClientLocale, type Locale } from "@/i18n/index";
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
import {
  classifyDocumentStateBucket,
  evaluateCertificateVisibility,
} from "@/lib/documents/clinical-document-visibility";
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

// ─── Types & Copy ─────────────────────────────────────────────────────────────

interface StatusStyle {
  color: string;
  icon: typeof CheckCircle2;
}

const STATUS_STYLES: Record<string, StatusStyle> = {
  draft: { color: "text-slate-700 border-slate-300 bg-white", icon: FileText },
  active: { color: "text-[#0284C7] border-sky-200 bg-sky-50", icon: CheckCircle2 },
  sent: { color: "text-[#0284C7] border-sky-200 bg-sky-50", icon: CheckCircle2 },
  pending_dispensation: { color: "text-slate-700 border-slate-200 bg-slate-50", icon: Clock },
  assigned: { color: "text-[#0284C7] border-sky-200 bg-sky-50", icon: CheckCircle2 },
  dispensed_partial: { color: "text-[#0284C7] border-sky-200 bg-white", icon: AlertTriangle },
  dispensed_total: { color: "text-[#0284C7] border-sky-200 bg-sky-100", icon: CheckCircle2 },
  cancelled: { color: "text-red-700 border-red-200 bg-red-50", icon: X },
  expired: { color: "text-slate-500 border-slate-200 bg-slate-50", icon: Clock },
};

interface PrescriptionsUiCopy {
  portalTitle: string;
  portalDescription: string;
  heading: string;
  subtitleSelected: string;
  subtitleEmpty: string;
  newRxBr: string;
  newRxBrTitleSelected: string;
  newRxBrTitleEmpty: string;
  newRxArFarmalink: string;
  newRxArInternal: string;
  newRxGeneric: string;
  brUnavailable: string;
  verifyCountry: string;
  prepareCert: string;
  selectPatientLabel: string;
  newPatientBr: string;
  loadingPatients: string;
  patientSearchPlaceholder: string;
  noPatientsFound: string;
  noPatientTitle: string;
  noPatientSubtitle: string;
  docModePrescriptions: string;
  docModeCertificates: string;
  archiveExternalPdf: string;
  recentHeading: string;
  recentCertHeading: string;
  stats: { total: string; drafts: string; active: string; dispensed: string; expired: string };
  certStats: { total: string; visible: string; drafts: string; revoked: string };
  certTabs: { all: string; visible: string; draft: string; revoked: string };
  certSearchPlaceholder: string;
  certPatientVisible: string;
  certPatientHiddenPrefix: string;
  certExclusionReasons: Record<string, string>;
  tabs: { all: string; draft: string; active: string; dispensed: string; cancelled: string };
  rxSearchPlaceholder: string;
  emptyRxTitle: string;
  emptyRxSearchHint: string;
  emptyRxCreateHint: string;
  unidentifiedPatient: string;
  editAndIssue: string;
  downloadPdf: string;
  downloadPdfTitle: string;
  view: string;
  viewTitleReady: string;
  viewTitleMissing: string;
  print: string;
  printTitleReady: string;
  printTitleMissing: string;
  detail: string;
  certLoadError: string;
  emptyCertTitle: string;
  emptyCertSubtitle: string;
  memedAtestadoLabel: string;
  memedAtestadoTitle: string;
  memedStatusReady: string;
  memedStatusSignedPendingDelivery: string;
  memedStatusPending: string;
  certStatusSignedUnverified: string;
  certStatusDraft: string;
  certDaysLabel: (days: number) => string;
  certHoursLabel: (hours: number) => string;
  certNoRestLabel: string;
  certReferencePrefix: string;
  certHoursPeriodNote: string;
  certUntilPrefix: string;
  certSecretLabel: string;
  certDiagnosisPrefix: string;
  certObsPrefix: string;
  certUnlockCodePrefix: string;
  certFirmarStarting: string;
  certFirmarAction: string;
  certFirmarTitle: string;
  certOpenMemedPdf: string;
  certDownloadDraft: string;
  certDownloadPdf: string;
  certDownloadTitleMemed: string;
  certDownloadTitleDraft: string;
  certDownloadTitleSigned: string;
  certVerifyQr: string;
  certVerifyQrTitle: string;
  certStartFirmarError: string;
  certUnauthorizedError: string;
  certInvalidTargetError: string;
  certGenericFirmarError: string;
  certJurisdictionError: string;
  closeLabel: string;
  submitSaveChanges: string;
  submitRenewIssue: string;
  submitCreateIssue: string;
  memedDeliveryTitle: string;
  memedAccessCodePrefix: string;
  memedOpenDownload: string;
  memedSendWhatsapp: string;
  memedSendEmail: string;
  memedCopyLink: string;
  memedShareSubject: string;
  memedShareBody: (url: string, accessCode?: string) => string;
  memedRegisterError: string;
  memedDeleteError: string;
  detailPanel: {
    patient: string;
    cuir: string;
    status: string;
    dispatch: string;
    diagnosis: string;
    notes: string;
    createdAt: string;
    downloadOfficialPdf: string;
    verifyQr: string;
  };
  dispatchBadges: {
    farmalinkConfirmed: string;
    renapdisPendingFarmalink: string;
    renapdisPendingFarmalinkDetail: string;
    memedBr: string;
  };
  dxPrefix: string;
  statusLabels: Record<string, string>;
  certTypes: Record<string, string>;
}

const PRESCRIPTIONS_UI_COPY: Record<"es" | "pt", PrescriptionsUiCopy> = {
  es: {
    portalTitle: "Recetas Médicas",
    portalDescription: "Gestión de recetas y certificados",
    heading: "Recetas Médicas",
    subtitleSelected: "Prescripciones del paciente seleccionado",
    subtitleEmpty: "Elegí un paciente o cargá sus datos",
    newRxBr: "Receita digital",
    newRxBrTitleSelected: "Emitir receta digital oficial",
    newRxBrTitleEmpty: "Registrar o seleccionar paciente BR",
    newRxArFarmalink: "Receta AR (Farmalink)",
    newRxArInternal: "Receta AR interna",
    newRxGeneric: "Nueva receta",
    brUnavailable: "Emisión oficial BR no disponible ahora.",
    verifyCountry: "Verificá matrícula y país antes de emitir.",
    prepareCert: "Preparar certificado",
    selectPatientLabel: "Seleccionar paciente",
    newPatientBr: "Nuevo paciente BR",
    loadingPatients: "Cargando pacientes...",
    patientSearchPlaceholder: "Buscar por nombre, apellido o DNI...",
    noPatientsFound: "Sin pacientes encontrados.",
    noPatientTitle: "Seleccioná un paciente",
    noPatientSubtitle: "Elegí un paciente o creá una receta cargando sus datos.",
    docModePrescriptions: "Recetas",
    docModeCertificates: "Certificados",
    archiveExternalPdf: "Archivar PDF externo",
    recentHeading: "Recetas recientes",
    recentCertHeading: "Certificados recientes",
    stats: {
      total: "Total",
      drafts: "Borradores",
      active: "Activas",
      dispensed: "Dispensadas",
      expired: "Venc./Canc.",
    },
    certStats: {
      total: "Total",
      visible: "Visibles p/ paciente",
      drafts: "Borradores / Pend.",
      revoked: "Anul. / Sustituidos",
    },
    certTabs: {
      all: "Todos",
      visible: "Visibles para paciente",
      draft: "Borradores / Pendientes",
      revoked: "Anulados / Vencidos",
    },
    certSearchPlaceholder: "Buscar por tipo, paciente, diagnóstico o código...",
    certPatientVisible: "Visible para el paciente",
    certPatientHiddenPrefix: "No visible para el paciente:",
    certExclusionReasons: {
      draft_not_issued: "borrador sin emitir",
      signature_unverified: "firma electrónica pendiente",
      pdf_missing: "PDF firmado pendiente",
      provider_pending_signature: "pendiente de firma en Memed",
      provider_pending_delivery: "pendiente de entrega al paciente",
      revoked_or_superseded: "anulado o sustituido",
      expired: "vencido",
    },
    tabs: {
      all: "Todas",
      draft: "Borradores",
      active: "Activas",
      dispensed: "Dispensadas",
      cancelled: "Venc./Canceladas",
    },
    rxSearchPlaceholder: "Buscar por medicamento, diagnóstico o CUIR...",
    emptyRxTitle: "Sin recetas",
    emptyRxSearchHint: "Probá otros términos.",
    emptyRxCreateHint: "Creá la primera receta para este paciente.",
    unidentifiedPatient: "Paciente sin identificar",
    editAndIssue: "Editar y emitir",
    downloadPdf: "Descargar PDF",
    downloadPdfTitle: "Descargar PDF oficial",
    view: "Ver",
    viewTitleReady: "Abrir receta digital",
    viewTitleMissing: "Sin PDF o verificador",
    print: "Imprimir",
    printTitleReady: "Abrir para imprimir",
    printTitleMissing: "Sin PDF o verificador",
    detail: "Detalle",
    certLoadError: "No se pudieron cargar los certificados médicos.",
    emptyCertTitle: "Sin certificados emitidos",
    emptyCertSubtitle: "Emití reposos o certificados para este paciente.",
    memedAtestadoLabel: "Atestado digital · ICP-Brasil",
    memedAtestadoTitle: "Atestado médico digital",
    memedStatusReady: "Firmado y listo para entrega",
    memedStatusSignedPendingDelivery: "Firmado; entrega pendiente",
    memedStatusPending: "Registrado; firma pendiente",
    certStatusSignedUnverified: "Registrado (firma sin comprobar)",
    certStatusDraft: "Borrador sin firma",
    certDaysLabel: (days) => `${days} ${days === 1 ? "día" : "días"} de reposo médico`,
    certHoursLabel: (hours) => `${hours} horas de reposo médico`,
    certNoRestLabel: "Constancia de atención / Sin reposo",
    certReferencePrefix: "Referencia:",
    certHoursPeriodNote: " · Período en horas",
    certUntilPrefix: " hasta ",
    certSecretLabel: "Reservado por Secreto Médico (Ley 26.529 / Dec. 63/2024)",
    certDiagnosisPrefix: "Diagnóstico:",
    certObsPrefix: "Obs:",
    certUnlockCodePrefix: "Código de desbloqueo:",
    certFirmarStarting: "Iniciando...",
    certFirmarAction: "Firmar con FirmAR",
    certFirmarTitle: "Autorizá cada firma con FirmAR",
    certOpenMemedPdf: "Abrir PDF",
    certDownloadDraft: "Descargar borrador",
    certDownloadPdf: "Descargar PDF",
    certDownloadTitleMemed: "Abrir documento emitido",
    certDownloadTitleDraft: "Descargar borrador privado",
    certDownloadTitleSigned: "Descargar PDF firmado",
    certVerifyQr: "Verificador QR",
    certVerifyQrTitle: "Consultar certificado por QR",
    certStartFirmarError: "No se pudo iniciar la firma digital.",
    certUnauthorizedError: "La solicitud no fue autorizada.",
    certInvalidTargetError: "Destino de firma no autorizado.",
    certGenericFirmarError: "Error al iniciar la firma",
    certJurisdictionError:
      "No se pudo determinar la jurisdicción del médico. Verificá matrícula y país antes de crear el certificado.",
    closeLabel: "Cerrar",
    submitSaveChanges: "Guardar cambios",
    submitRenewIssue: "Renovar y emitir receta",
    submitCreateIssue: "Crear y emitir receta",
    memedDeliveryTitle: "Receta digital registrada. Compartí el documento con el paciente.",
    memedAccessCodePrefix: "Código de acceso:",
    memedOpenDownload: "Abrir / descargar receta",
    memedSendWhatsapp: "Enviar por WhatsApp",
    memedSendEmail: "Enviar por email",
    memedCopyLink: "Copiar enlace",
    memedShareSubject: "Tu receta digital de AutaMedica",
    memedShareBody: (url, accessCode) =>
      `Tu receta digital de AutaMedica: ${url}${accessCode ? `\nCódigo de acceso: ${accessCode}` : ""}`,
    memedRegisterError: "No se pudo registrar la receta digital.",
    memedDeleteError: "No se pudo sincronizar la eliminación de la receta.",
    detailPanel: {
      patient: "Paciente",
      cuir: "CUIR",
      status: "Estado",
      dispatch: "Repositorio y despacho",
      diagnosis: "Diagnóstico",
      notes: "Notas",
      createdAt: "Creada",
      downloadOfficialPdf: "Descargar PDF oficial",
      verifyQr: "Verificar QR",
    },
    dispatchBadges: {
      farmalinkConfirmed: "Farmalink confirmado",
      renapdisPendingFarmalink: "ReNaPDiS 0268 · Farmalink prod pendiente",
      renapdisPendingFarmalinkDetail:
        "Receta emitida en AutaMedica (ReNaPDiS 0268) con PDF firmado y CUIR verificable. El envío a Farmalink producción queda pendiente porque las credenciales de producción de Farmalink todavía no fueron entregadas.",
      memedBr: "Memed BR",
    },
    dxPrefix: "Dx:",
    statusLabels: {
      draft: "Borrador",
      active: "Activa",
      sent: "Emitida",
      pending_dispensation: "Pendiente",
      assigned: "Asignada",
      dispensed_partial: "Parcial",
      dispensed_total: "Dispensada",
      cancelled: "Cancelada",
      expired: "Vencida",
    },
    certTypes: {
      reposo_laboral: "Reposo Laboral",
      reposo_escolar: "Reposo Escolar",
      aptitud_fisica: "Aptitud Física",
      constancia_atencion: "Constancia de Atención",
      tratamiento: "Tratamiento Prolongado",
      otro: "Certificado Médico",
    },
  },
  pt: {
    portalTitle: "Receitas Médicas",
    portalDescription: "Gestão de receitas e atestados",
    heading: "Receitas Médicas",
    subtitleSelected: "Prescrições do paciente selecionado",
    subtitleEmpty: "Selecione um paciente ou cadastre seus dados",
    newRxBr: "Receita digital",
    newRxBrTitleSelected: "Emitir receita digital oficial",
    newRxBrTitleEmpty: "Cadastrar ou selecionar paciente BR",
    newRxArFarmalink: "Receita AR (Farmalink)",
    newRxArInternal: "Receita AR interna",
    newRxGeneric: "Nova receita",
    brUnavailable: "Emissão oficial BR indisponível no momento.",
    verifyCountry: "Verifique registro e país antes de emitir.",
    prepareCert: "Preparar atestado",
    selectPatientLabel: "Selecionar paciente",
    newPatientBr: "Novo paciente BR",
    loadingPatients: "Carregando pacientes...",
    patientSearchPlaceholder: "Buscar por nome, sobrenome ou CPF...",
    noPatientsFound: "Nenhum paciente encontrado.",
    noPatientTitle: "Selecione um paciente",
    noPatientSubtitle: "Escolha um paciente ou crie uma receita cadastrando os dados.",
    docModePrescriptions: "Receitas",
    docModeCertificates: "Atestados",
    archiveExternalPdf: "Arquivar PDF externo",
    recentHeading: "Receitas recentes",
    recentCertHeading: "Atestados recentes",
    stats: {
      total: "Total",
      drafts: "Rascunhos",
      active: "Ativas",
      dispensed: "Dispensadas",
      expired: "Venc./Canc.",
    },
    certStats: {
      total: "Total",
      visible: "Visíveis p/ paciente",
      drafts: "Rascunhos / Pend.",
      revoked: "Anul. / Substituídos",
    },
    certTabs: {
      all: "Todos",
      visible: "Visíveis para o paciente",
      draft: "Rascunhos / Pendentes",
      revoked: "Anulados / Vencidos",
    },
    certSearchPlaceholder: "Buscar por tipo, paciente, diagnóstico ou código...",
    certPatientVisible: "Visível para o paciente",
    certPatientHiddenPrefix: "Não visível para o paciente:",
    certExclusionReasons: {
      draft_not_issued: "rascunho não emitido",
      signature_unverified: "assinatura pendente",
      pdf_missing: "PDF assinado pendente",
      provider_pending_signature: "aguardando assinatura na Memed",
      provider_pending_delivery: "aguardando entrega ao paciente",
      revoked_or_superseded: "anulado ou substituído",
      expired: "vencido",
    },
    tabs: {
      all: "Todas",
      draft: "Rascunhos",
      active: "Ativas",
      dispensed: "Dispensadas",
      cancelled: "Venc./Canceladas",
    },
    rxSearchPlaceholder: "Buscar por medicamento, diagnóstico ou CUIR...",
    emptyRxTitle: "Sem receitas",
    emptyRxSearchHint: "Tente outros termos.",
    emptyRxCreateHint: "Crie a primeira receita para este paciente.",
    unidentifiedPatient: "Paciente sem identificação",
    editAndIssue: "Editar e emitir",
    downloadPdf: "Baixar PDF",
    downloadPdfTitle: "Baixar PDF oficial",
    view: "Ver",
    viewTitleReady: "Abrir receita digital",
    viewTitleMissing: "Sem PDF ou verificador",
    print: "Imprimir",
    printTitleReady: "Abrir para imprimir",
    printTitleMissing: "Sem PDF ou verificador",
    detail: "Detalhe",
    certLoadError: "Não foi possível carregar os atestados médicos.",
    emptyCertTitle: "Sem atestados emitidos",
    emptyCertSubtitle: "Emita afastamentos ou atestados para este paciente.",
    memedAtestadoLabel: "Atestado digital · ICP-Brasil",
    memedAtestadoTitle: "Atestado médico digital",
    memedStatusReady: "Assinado e disponível para entrega",
    memedStatusSignedPendingDelivery: "Assinatura confirmada; entrega pendente",
    memedStatusPending: "Registrado; assinatura pendente",
    certStatusSignedUnverified: "Registrado (assinatura não verificada)",
    certStatusDraft: "Rascunho sem assinatura",
    certDaysLabel: (days) => `${days} ${days === 1 ? "dia" : "dias"} de afastamento médico`,
    certHoursLabel: (hours) => `${hours} horas de dispensa médica`,
    certNoRestLabel: "Declaração de atendimento / Sem afastamento",
    certReferencePrefix: "Referência:",
    certHoursPeriodNote: " · Período em horas",
    certUntilPrefix: " até ",
    certSecretLabel: "Sigilo médico preservado (CFM / LGPD)",
    certDiagnosisPrefix: "Diagnóstico:",
    certObsPrefix: "Obs:",
    certUnlockCodePrefix: "Código de desbloqueio:",
    certFirmarStarting: "Iniciando...",
    certFirmarAction: "Assinar com FirmAR",
    certFirmarTitle: "Autorize cada assinatura no FirmAR",
    certOpenMemedPdf: "Abrir PDF",
    certDownloadDraft: "Baixar rascunho",
    certDownloadPdf: "Baixar PDF",
    certDownloadTitleMemed: "Abrir documento emitido",
    certDownloadTitleDraft: "Baixar rascunho privado",
    certDownloadTitleSigned: "Baixar PDF assinado",
    certVerifyQr: "Verificador QR",
    certVerifyQrTitle: "Consultar atestado por QR",
    certStartFirmarError: "Não foi possível iniciar a assinatura digital.",
    certUnauthorizedError: "A solicitação não foi autorizada.",
    certInvalidTargetError: "Destino de assinatura não autorizado.",
    certGenericFirmarError: "Erro ao iniciar a assinatura",
    certJurisdictionError:
      "Não foi possível determinar a jurisdição do médico. Verifique o CRM/UF antes de criar o atestado.",
    closeLabel: "Fechar",
    submitSaveChanges: "Salvar alterações",
    submitRenewIssue: "Renovar e emitir receita",
    submitCreateIssue: "Criar e emitir receita",
    memedDeliveryTitle: "Receita digital registrada. Compartilhe com o paciente.",
    memedAccessCodePrefix: "Código de acesso:",
    memedOpenDownload: "Abrir / baixar receita",
    memedSendWhatsapp: "Enviar por WhatsApp",
    memedSendEmail: "Enviar por e-mail",
    memedCopyLink: "Copiar link",
    memedShareSubject: "Sua receita digital da AutaMedica",
    memedShareBody: (url, accessCode) =>
      `Sua receita digital da AutaMedica: ${url}${accessCode ? `\nCódigo de acesso: ${accessCode}` : ""}`,
    memedRegisterError: "Falha ao registrar receita digital.",
    memedDeleteError: "Falha ao sincronizar exclusão da receita.",
    detailPanel: {
      patient: "Paciente",
      cuir: "CUIR",
      status: "Status",
      dispatch: "Repositório e envio",
      diagnosis: "Diagnóstico",
      notes: "Notas",
      createdAt: "Criada",
      downloadOfficialPdf: "Baixar PDF oficial",
      verifyQr: "Verificar QR",
    },
    dispatchBadges: {
      farmalinkConfirmed: "Farmalink confirmado",
      renapdisPendingFarmalink: "ReNaPDiS 0268 · Farmalink prod pendente",
      renapdisPendingFarmalinkDetail:
        "Receita emitida na AutaMedica (ReNaPDiS 0268) com PDF assinado e código verificável. O envio à rede Farmalink produção permanece pendente porque as credenciais de produção ainda não foram entregues.",
      memedBr: "Memed BR",
    },
    dxPrefix: "Dx:",
    statusLabels: {
      draft: "Rascunho",
      active: "Ativa",
      sent: "Emitida",
      pending_dispensation: "Pendente",
      assigned: "Atribuída",
      dispensed_partial: "Parcial",
      dispensed_total: "Dispensada",
      cancelled: "Cancelada",
      expired: "Vencida",
    },
    certTypes: {
      reposo_laboral: "Afastamento Laboral",
      reposo_escolar: "Atestado Escolar",
      aptitud_fisica: "Aptidão Física",
      constancia_atencion: "Declaração de Atendimento",
      tratamiento: "Tratamento Prolongado",
      otro: "Atestado Médico",
    },
  },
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

function getStatusBadge(status: string | undefined, statusLabels: Record<string, string>) {
  const s = status ?? "draft";
  const style = STATUS_STYLES[s] ?? STATUS_STYLES.draft;
  const label = statusLabels[s] ?? statusLabels.draft;
  const IconComponent = style.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.color}`}
    >
      <IconComponent className="h-3 w-3" />
      {label}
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
  signature_hash?: string | null;
  signature_verified_at?: string | null;
  doctor_id?: string | null;
  patientName?: string;
  patientDni?: string;
  signed_pdf_url?: string | null;
  rest_hours?: number;
};

type CertFilterTab = "all" | "visible" | "draft" | "revoked";

function assessDoctorCertificate(cert: CertificateItem): {
  visible: boolean;
  bucket: Exclude<CertFilterTab, "all">;
  exclusionReason: string | null;
} {
  if (cert.source === "memed") {
    const visible = cert.status === "patient_delivery_enabled";
    const exclusionReason = visible
      ? null
      : cert.status === "provider_signed"
        ? "provider_pending_delivery"
        : "provider_pending_signature";
    return {
      visible,
      bucket: visible ? "visible" : "draft",
      exclusionReason,
    };
  }

  const evaluated = evaluateCertificateVisibility({
    id: cert.id,
    doctor_id: cert.doctor_id ?? "",
    patient_id: cert.patient_id,
    cuir: cert.cuir,
    status: cert.status,
    certificate_type: cert.certificate_type,
    country_code: cert.country_code ?? null,
    signed_pdf_url: cert.signed_pdf_url ?? null,
    signature_verified_at: cert.signature_verified_at ?? null,
    signature_hash: cert.signature_hash ?? null,
    signature_method: cert.signature_method ?? null,
    revoked_at: cert.revoked_at ?? null,
    created_at: cert.created_at,
  });
  const stateBucket = classifyDocumentStateBucket(evaluated);
  const bucket: Exclude<CertFilterTab, "all"> =
    stateBucket === "visible"
      ? "visible"
      : stateBucket === "revoked"
        ? "revoked"
        : "draft";
  return {
    visible: evaluated.steps.visibleToPatient,
    bucket,
    exclusionReason: evaluated.exclusionReason,
  };
}

// ─── Component ────────────────────────────────────────────────────────────────

export function DoctorsPrescriptionsPage({ locale: propLocale }: { locale?: Locale } = {}) {
  const [uiLocale, setUiLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setUiLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const { user } = useAuthenticatedUser();
  const { doctor } = useCurrentDoctor(user?.id);
  const doctorCountry = resolveDoctorCareCountry(doctor as DoctorJurisdictionLike | null);
  const dateLocale = uiLocale === "pt" ? "pt-BR" : "es-AR";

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

  const isPt = uiLocale === "pt";
  const copy = PRESCRIPTIONS_UI_COPY[isPt ? "pt" : "es"];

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
  const [certFilterTab, setCertFilterTab] = useState<CertFilterTab>("all");
  const [certSearch, setCertSearch] = useState("");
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
    setCertLoading(true);
    setCertError(null);
    try {
      const endpoint = selectedPatientId
        ? `/api/doctors/certificates?patientId=${encodeURIComponent(selectedPatientId)}`
        : "/api/doctors/certificates";
      const res = await fetch(endpoint, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setCertificates(json.data);
      } else {
        setCertificates([]);
      }
    } catch {
      setCertError(copy.certLoadError);
    } finally {
      setCertLoading(false);
    }
  }, [selectedPatientId, copy.certLoadError]);

  useEffect(() => {
    void fetchCertificates();
  }, [fetchCertificates]);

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
      if (!response.ok) throw new Error(copy.certStartFirmarError);
      const json: { success?: boolean; data?: { status?: string; authorizationUrl?: string } } =
        await response.json();
      if (json.success !== true || json.data?.status !== "awaiting_doctor_authorization") {
        throw new Error(copy.certUnauthorizedError);
      }
      const url = new URL(json.data.authorizationUrl ?? "");
      if (
        url.protocol !== "https:" ||
        !["firmar.gob.ar", "tst.firmar.gob.ar"].includes(url.hostname)
      ) {
        throw new Error(copy.certInvalidTargetError);
      }
      window.location.assign(url.href);
    } catch (error) {
      setFirmarError(error instanceof Error ? error.message : copy.certGenericFirmarError);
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

  const certStats = useMemo(() => {
    let visible = 0;
    let drafts = 0;
    let revoked = 0;
    for (const cert of certificates) {
      const assessed = assessDoctorCertificate(cert);
      if (assessed.bucket === "visible") visible += 1;
      else if (assessed.bucket === "revoked") revoked += 1;
      else drafts += 1;
    }
    return {
      total: certificates.length,
      visible,
      drafts,
      revoked,
    };
  }, [certificates]);

  const filteredCertificates = useMemo(() => {
    const q = certSearch.trim().toLowerCase();
    return certificates.filter((cert) => {
      const assessed = assessDoctorCertificate(cert);
      if (certFilterTab !== "all" && assessed.bucket !== certFilterTab) return false;
      if (!q) return true;
      const haystack = [
        cert.certificate_type,
        cert.patientName ?? "",
        cert.patientDni ?? "",
        cert.cuir ?? "",
        cert.diagnosis ?? "",
        cert.observations ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [certificates, certFilterTab, certSearch]);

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
      title={copy.portalTitle}
      description={copy.portalDescription}
      activeSection="prescriptions"
      locale={uiLocale}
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
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{copy.heading}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {selectedPatientId ? copy.subtitleSelected : copy.subtitleEmpty}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {useBrMemedPrimary && (
              <button
                type="button"
                onClick={openPrimaryPrescriptionAction}
                title={selectedPatientId ? copy.newRxBrTitleSelected : copy.newRxBrTitleEmpty}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0284C7] active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" />
                {copy.newRxBr}
              </button>
            )}
            {effectiveCountry === "AR" && (
              <button
                type="button"
                onClick={openPrimaryPrescriptionAction}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0284C7] active:scale-[0.97]"
              >
                <Plus className="h-4 w-4" />
                {externalProviderEnabled ? copy.newRxArFarmalink : copy.newRxArInternal}
              </button>
            )}
            {effectiveCountry === "BR" && !externalProviderEnabled && (
              <span
                role="status"
                className="inline-flex items-center rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-slate-900"
              >
                {copy.brUnavailable}
              </span>
            )}
            {!effectiveCountry && (
              <span
                role="status"
                className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-slate-900"
              >
                {copy.verifyCountry}
              </span>
            )}
            <button
              onClick={() => setShowCertificateModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#0284C7] active:scale-[0.97]"
            >
              <FileText className="h-4 w-4" />
              {copy.prepareCert}
            </button>
          </div>
        </motion.div>

        {doctorCountry === "BR" && <BrazilEnablementPanel />}

        {/* ── Patient Selector ── */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 rounded-xl border border-slate-200 bg-white p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              {copy.selectPatientLabel}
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-sky-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {copy.newPatientBr}
              </button>
            )}
          </div>
          {patientsLoading && allPatients.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#0EA5E9]" />
              {copy.loadingPatients}
            </div>
          ) : (
            <>
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder={copy.patientSearchPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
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
                          ? "border-[#0EA5E9] bg-[#0EA5E9] text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:border-sky-200 hover:bg-sky-50"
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
                              : "border border-sky-200 bg-sky-50 text-[#0284C7]"
                          }`}
                        >
                          {p.documentType === "CPF" ? "BR" : "Eventual"}
                        </span>
                      )}
                    </button>
                  );
                })}
                {filteredPatients.length === 0 && (
                  <p className="text-sm text-slate-400">{copy.noPatientsFound}</p>
                )}
              </div>
            </>
          )}
        </motion.div>

        {/* ── Document Mode Selector (always accessible for both prescriptions and certificates) ── */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDocMode("prescriptions")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                docMode === "prescriptions"
                  ? "bg-[#0EA5E9] text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <Pill className="h-4 w-4" />
              {copy.docModePrescriptions}
              <span
                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                  docMode === "prescriptions"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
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
                  ? "bg-[#0EA5E9] text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <FileText className="h-4 w-4" />
              {copy.docModeCertificates}
              <span
                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                  docMode === "certificates"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {certStats.total}
              </span>
            </button>
          </div>

          {docMode === "certificates" && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/doctors/documentos/archivar"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <FileCheck className="h-3.5 w-3.5" />
                {copy.archiveExternalPdf}
                <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => setShowCertificateModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0284C7]"
              >
                <Plus className="h-3.5 w-3.5" />
                {copy.prepareCert}
              </button>
            </div>
          )}
        </div>

        {/* ── Content when no patient selected (prescriptions overview prompt) ── */}
        {!selectedPatientId && docMode === "prescriptions" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-20 text-center"
          >
            <User className="mb-4 h-12 w-12 text-slate-300" />
            <p className="text-lg font-medium text-slate-700">{copy.noPatientTitle}</p>
            <p className="mt-1 text-sm text-slate-500">{copy.noPatientSubtitle}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {(effectiveCountry === "AR" || useBrMemedPrimary) && (
                <button
                  type="button"
                  onClick={openPrimaryPrescriptionAction}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#0284C7]"
                >
                  <Plus className="h-4 w-4" />
                  {useBrMemedPrimary ? copy.newRxBr : copy.newRxGeneric}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCertificateModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <FileText className="h-4 w-4" />
                {copy.prepareCert}
              </button>
            </div>
          </motion.div>
        )}

        {(selectedPatientId ? docMode === "prescriptions" : docMode === "prescriptions" && (rxLoading || Boolean(rxError) || prescriptions.length > 0)) && (
          <>
            {!selectedPatientId && (
              <div className="mt-6 mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  {copy.recentHeading}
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
                    label: copy.stats.total,
                    value: stats.total,
                    icon: ClipboardList,
                    color: "text-slate-900 bg-slate-100",
                  },
                  {
                    label: copy.stats.drafts,
                    value: stats.drafts,
                    icon: FileText,
                    color: "text-slate-700 bg-slate-100",
                  },
                  {
                    label: copy.stats.active,
                    value: stats.active,
                    icon: CheckCircle2,
                    color: "text-[#0284C7] bg-sky-100",
                  },
                  {
                    label: copy.stats.dispensed,
                    value: stats.dispensed,
                    icon: Pill,
                    color: "text-[#0284C7] bg-sky-50",
                  },
                  {
                    label: copy.stats.expired,
                    value: stats.expired,
                    icon: AlertCircle,
                    color: "text-slate-500 bg-slate-100",
                  },
                ] as const
              ).map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-sm"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-lg ${stat.color}`}
                    >
                      <stat.icon className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                      {stat.label}
                    </span>
                  </div>
                  <p className="text-2xl font-light tracking-tight text-slate-900">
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
              <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { key: "all" as TabType, label: copy.tabs.all },
                    { key: "draft" as TabType, label: copy.tabs.draft },
                    { key: "active" as TabType, label: copy.tabs.active },
                    { key: "dispensed" as TabType, label: copy.tabs.dispensed },
                    { key: "cancelled" as TabType, label: copy.tabs.cancelled },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                      activeTab === tab.key
                        ? "bg-white text-[#0284C7] shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={copy.rxSearchPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                />
              </div>
            </motion.div>

            {/* Loading */}
            {rxLoading && (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0EA5E9]" />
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
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                    <ClipboardList className="mb-4 h-12 w-12 text-slate-300" />
                    <p className="text-lg font-medium text-slate-700">{copy.emptyRxTitle}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      {search ? copy.emptyRxSearchHint : copy.emptyRxCreateHint}
                    </p>
                    {!search && (
                      <button
                        type="button"
                        onClick={openPrimaryPrescriptionAction}
                        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white transition hover:bg-[#0284C7]"
                      >
                        <Plus className="h-4 w-4" />
                        {useBrMemedPrimary ? copy.newRxBr : copy.newRxGeneric}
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
                          className="group rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-sky-200 hover:shadow-sm sm:p-5"
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <div className="mb-2 flex flex-wrap items-center gap-2">
                                <h3 className="truncate text-base font-semibold text-slate-900">
                                  {medicationName}
                                </h3>
                                {getStatusBadge(status, copy.statusLabels)}
                                {cuir && status !== "draft" && getDispatchBadge(rx.vendorName, copy)}
                                {displayPatientName ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (rxPatientId) setSelectedPatientId(rxPatientId);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#0284C7] hover:bg-sky-100"
                                  >
                                    <User className="h-3 w-3" />
                                    {displayPatientName}
                                    {displayPatientDocument ? ` · ${displayPatientDocument}` : ""}
                                  </button>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                                    {copy.unidentifiedPatient}
                                  </span>
                                )}
                              </div>
                              {dosage && (
                                <p className="text-sm text-slate-500">
                                  <Pill className="mr-1 inline h-3.5 w-3.5" />
                                  {dosage}
                                </p>
                              )}
                              {diagnosis && (
                                <p className="mt-1 text-sm text-slate-700">
                                  <span className="font-medium">{copy.dxPrefix}</span> {diagnosis}
                                </p>
                              )}
                              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                                <Clock className="h-3 w-3" />
                                <span>{formatDateTime(createdAt, dateLocale)}</span>
                                {cuir && (
                                  <span className="font-mono text-[10px] text-[#0284C7]">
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
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#0284C7]"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {copy.editAndIssue}
                                </button>
                              )}
                              {viewUrl && (
                                <a
                                  href={viewUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#0284C7]"
                                  title={copy.downloadPdfTitle}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                  {copy.downloadPdf}
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => viewPrescription(rx)}
                                disabled={!viewUrl}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                                title={viewUrl ? copy.viewTitleReady : copy.viewTitleMissing}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                {copy.view}
                              </button>
                              <button
                                type="button"
                                onClick={() => printPrescription(rx)}
                                disabled={!viewUrl}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                                title={viewUrl ? copy.printTitleReady : copy.printTitleMissing}
                              >
                                <Printer className="h-3.5 w-3.5" />
                                {copy.print}
                              </button>
                              <button
                                type="button"
                                onClick={() => inspectPrescription(rx)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {copy.detail}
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

        {docMode === "certificates" && (
          <div className="space-y-4">
            {!selectedPatientId && (
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  {copy.recentCertHeading}
                </h2>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { label: copy.certStats.total, value: certStats.total, tone: "text-slate-900" },
                  { label: copy.certStats.visible, value: certStats.visible, tone: "text-[#0284C7]" },
                  { label: copy.certStats.drafts, value: certStats.drafts, tone: "text-slate-700" },
                  { label: copy.certStats.revoked, value: certStats.revoked, tone: "text-red-700" },
                ] as const
              ).map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    {item.label}
                  </span>
                  <p className={`mt-1 text-2xl font-light tracking-tight ${item.tone}`}>
                    {item.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { key: "all" as CertFilterTab, label: copy.certTabs.all },
                    { key: "visible" as CertFilterTab, label: copy.certTabs.visible },
                    { key: "draft" as CertFilterTab, label: copy.certTabs.draft },
                    { key: "revoked" as CertFilterTab, label: copy.certTabs.revoked },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCertFilterTab(tab.key)}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition-all ${
                      certFilterTab === tab.key
                        ? "bg-white text-[#0284C7] shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={certSearch}
                  onChange={(e) => setCertSearch(e.target.value)}
                  placeholder={copy.certSearchPlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                />
              </div>
            </div>

            {certLoading && (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#0EA5E9]" />
              </div>
            )}

            {certError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                {certError}
              </div>
            )}

            {!certLoading && filteredCertificates.length === 0 && (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
                <FileCheck className="mb-4 h-12 w-12 text-slate-300" />
                <p className="text-lg font-medium text-slate-700">{copy.emptyCertTitle}</p>
                <p className="mt-1 text-sm text-slate-500">{copy.emptyCertSubtitle}</p>
                <button
                  type="button"
                  onClick={() => setShowCertificateModal(true)}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#0284C7]"
                >
                  <Plus className="h-4 w-4" />
                  {copy.prepareCert}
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
            {!certLoading && filteredCertificates.length > 0 && (
              <div className="space-y-3">
                {filteredCertificates.map((cert) => {
                  const isMemedAtestado = cert.source === "memed";
                  const certUrl = isMemedAtestado
                    ? cert.signed_pdf_url || undefined
                    : cert.status === "draft" || cert.status === "signed"
                      ? `/api/doctors/certificates/${encodeURIComponent(cert.id)}/pdf`
                      : undefined;
                  const isBrCert = certificateCountry === "BR" || doctorCountry === "BR";
                  const typeLabel = isMemedAtestado
                    ? copy.memedAtestadoLabel
                    : getCertificateTypeLabel(
                        cert.certificate_type,
                        cert.country_code ?? (isBrCert ? "BR" : "AR"),
                      );
                  const statusLabel = isMemedAtestado
                    ? cert.status === "patient_delivery_enabled"
                      ? copy.memedStatusReady
                      : cert.status === "provider_signed"
                        ? copy.memedStatusSignedPendingDelivery
                        : copy.memedStatusPending
                    : getCertificateStatusLabel(
                        cert.status,
                        cert.country_code ?? (isBrCert ? "BR" : "AR"),
                        cert.signature_method ?? null,
                      );
                  const isRevokedOrSuperseded =
                    cert.status === "cancelled" ||
                    cert.status === "superseded" ||
                    Boolean(cert.revoked_at);
                  const visibility = assessDoctorCertificate(cert);
                  const visibilityReasonLabel = visibility.exclusionReason
                    ? copy.certExclusionReasons[visibility.exclusionReason] ?? visibility.exclusionReason
                    : "";
                  return (
                    <div
                      key={cert.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-sky-200 hover:shadow-sm sm:p-5"
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-[#0284C7]">
                              <FileCheck className="h-3 w-3" />
                              {typeLabel}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                isRevokedOrSuperseded
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : cert.status === "draft"
                                    ? "border-slate-300 bg-slate-50 text-slate-700"
                                    : "border-sky-200 bg-white text-[#0284C7]"
                              }`}
                            >
                              {isRevokedOrSuperseded ? (
                                <AlertCircle className="h-3 w-3" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                              {statusLabel}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                visibility.visible
                                  ? "border-sky-200 bg-sky-50 text-[#0284C7]"
                                  : "border-slate-200 bg-slate-50 text-slate-700"
                              }`}
                            >
                              {visibility.visible
                                ? copy.certPatientVisible
                                : `${copy.certPatientHiddenPrefix} ${visibilityReasonLabel}`}
                            </span>
                            {cert.patientName && (
                              <button
                                type="button"
                                onClick={() => setSelectedPatientId(cert.patient_id)}
                                className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#0284C7] hover:bg-sky-100"
                              >
                                <User className="h-3 w-3" />
                                {cert.patientName}
                                {cert.patientDni ? ` · ${cert.patientDni}` : ""}
                              </button>
                            )}
                          </div>

                          <h3 className="text-base font-semibold text-slate-900">
                            {isMemedAtestado
                              ? copy.memedAtestadoTitle
                              : Number(cert.rest_hours ?? 0) > 0
                                ? copy.certHoursLabel(Number(cert.rest_hours))
                                : cert.days_of_rest > 0
                                  ? copy.certDaysLabel(cert.days_of_rest)
                                  : copy.certNoRestLabel}
                          </h3>

                          <p className="mt-1 text-sm text-slate-600">
                            {copy.certReferencePrefix}{" "}
                            <span className="font-medium text-slate-900">
                              {cert.start_date}
                            </span>
                            {!isMemedAtestado &&
                              (Number(cert.rest_hours ?? 0) > 0
                                ? copy.certHoursPeriodNote
                                : cert.end_date
                                  ? `${copy.certUntilPrefix}${cert.end_date}`
                                  : "")}
                          </p>

                          {cert.hide_diagnosis ? (
                            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#0284C7]">
                              <Shield className="h-3.5 w-3.5" />
                              {copy.certSecretLabel}
                            </p>
                          ) : cert.diagnosis ? (
                            <p className="mt-1 text-sm text-slate-700">
                              <span className="font-medium">{copy.certDiagnosisPrefix}</span>{" "}
                              {cert.diagnosis}
                            </p>
                          ) : null}

                          {cert.observations && (
                            <p className="mt-1 text-xs italic text-slate-500">
                              {copy.certObsPrefix} {cert.observations}
                            </p>
                          )}

                          {isMemedAtestado && cert.memed_unlock_code && (
                            <p className="mt-1 text-xs text-slate-700">
                              {copy.certUnlockCodePrefix}{" "}
                              <span className="font-mono font-semibold text-slate-900">
                                {cert.memed_unlock_code}
                              </span>
                            </p>
                          )}

                          <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                            <Clock className="h-3 w-3" />
                            <span>{formatDateTime(cert.created_at, dateLocale)}</span>
                            {!isMemedAtestado && cert.status === "signed" && cert.cuir && (
                              <span className="rounded border border-sky-200 bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0284C7]">
                                {`Ref.: ${cert.cuir}`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {!isMemedAtestado &&
                            !isRevokedOrSuperseded &&
                            firmarAvailable &&
                            cert.status === "draft" && (
                            <button
                              type="button"
                              onClick={() => void startFirmarSignature(cert.id)}
                              disabled={firmarBusyId !== null}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-medium text-white hover:bg-[#0284C7] disabled:opacity-50"
                              title={copy.certFirmarTitle}
                            >
                              <FileCheck className="h-3.5 w-3.5" />
                              {firmarBusyId === cert.id ? copy.certFirmarStarting : copy.certFirmarAction}
                            </button>
                          )}
                          {certUrl && (
                            <a
                              href={certUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-[#0284C7]"
                              title={
                                isMemedAtestado
                                  ? copy.certDownloadTitleMemed
                                  : cert.status === "draft"
                                    ? copy.certDownloadTitleDraft
                                    : copy.certDownloadTitleSigned
                              }
                            >
                              <Download className="h-3.5 w-3.5" />
                              {isMemedAtestado
                                ? copy.certOpenMemedPdf
                                : cert.status === "draft"
                                  ? copy.certDownloadDraft
                                  : copy.certDownloadPdf}
                            </a>
                          )}
                          {!isMemedAtestado && cert.cuir && (
                            <a
                              href={`/verify/${encodeURIComponent(cert.cuir)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
                              title={copy.certVerifyQrTitle}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              {copy.certVerifyQr}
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
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-[#0284C7] transition hover:bg-sky-100"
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
                        <p className="mt-2 rounded-lg border border-red-100 bg-red-50 px-3 py-1.5 text-xs text-red-700">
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
          locale={uiLocale}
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
              ? copy.submitSaveChanges
              : renewalPrefill
                ? copy.submitRenewIssue
                : copy.submitCreateIssue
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
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {certificateCountry === "BR" || doctorCountry === "BR"
                    ? "Anular atestado médico"
                    : "Anular certificado médico"}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {certificateCountry === "BR" || doctorCountry === "BR"
                    ? "O documento deixará de valer na verificação pública e ficará marcado como anulado."
                    : "El documento dejará de ser válido en la verificación pública y quedará marcado como anulado."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label
                htmlFor="revoke-reason"
                className="mb-1 block text-xs font-semibold text-slate-700"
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
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>
            {revokeError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                {revokeError}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevokeTarget(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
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
          className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-slate-900"
        >
          {copy.certJurisdictionError}
          <button
            type="button"
            onClick={() => setShowCertificateModal(false)}
            className="ml-3 font-semibold text-[#0284C7] underline"
          >
            {copy.closeLabel}
          </button>
        </div>
      )}

      {/* ── Detail panel ── */}
      <AnimatePresence>
        {showDetailPanel && selectedPrescription && (
          <PrescriptionDetailPanel
            prescription={selectedPrescription}
            locale={dateLocale}
            copy={copy}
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
              <p className="text-sm font-semibold text-slate-900">{copy.memedDeliveryTitle}</p>
              {memedDelivery.accessCode && (
                <p className="mt-1 text-xs text-slate-600">
                  {copy.memedAccessCodePrefix} <strong>{memedDelivery.accessCode}</strong>
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMemedDelivery(null)}
              className="rounded px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
            >
              {copy.closeLabel}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={memedDelivery.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7]"
            >
              {copy.memedOpenDownload}
            </a>
            {memedDelivery.contact && !memedDelivery.contact.includes("@") && (
              <a
                href={`https://wa.me/${memedDelivery.contact.replace(/\D/g, "")}?text=${encodeURIComponent(copy.memedShareBody(memedDelivery.url, memedDelivery.accessCode))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 items-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
              >
                {copy.memedSendWhatsapp}
              </a>
            )}
            {memedDelivery.contact.includes("@") && (
              <a
                href={`mailto:${encodeURIComponent(memedDelivery.contact)}?subject=${encodeURIComponent(copy.memedShareSubject)}&body=${encodeURIComponent(copy.memedShareBody(memedDelivery.url, memedDelivery.accessCode))}`}
                className="inline-flex min-h-10 items-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
              >
                {copy.memedSendEmail}
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(memedDelivery.url).catch(() => undefined);
              }}
              className="inline-flex min-h-10 items-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-50"
            >
              {copy.memedCopyLink}
            </button>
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
                code?: string;
                data?: {
                  digitalLinkUrl?: string | null;
                  fullDocumentUrl?: string | null;
                  digitalUnlockCode?: string | null;
                };
                error?: { code?: string; message?: string } | string;
              } | null;
              if (!response.ok || envelope?.success !== true) {
                const errObj =
                  envelope?.error && typeof envelope.error === "object" ? envelope.error : null;
                const errCode = errObj?.code ?? envelope?.code ?? "";
                const errMsg =
                  errObj?.message ??
                  (typeof envelope?.error === "string" ? envelope.error : "");
                if (errCode === "MFA_REQUIRED") {
                  throw new Error(
                    uiLocale === "pt"
                      ? "Confirme sua chave de acesso (2FA) em /auth/2fa e tente novamente."
                      : "Confirmá tu llave de acceso (2FA) en /auth/2fa y reintentá.",
                  );
                }
                throw new Error(errMsg || copy.memedRegisterError);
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
                throw new Error(copy.memedDeleteError);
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

function getDispatchBadge(vendorName: string | undefined, copy: PrescriptionsUiCopy) {
  const normalized = (vendorName ?? "").toLowerCase();
  if (normalized === "farmalink") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#0284C7]">
        {copy.dispatchBadges.farmalinkConfirmed}
      </span>
    );
  }
  if (normalized === "autamedica_renapdis") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700">
        {copy.dispatchBadges.renapdisPendingFarmalink}
      </span>
    );
  }
  if (normalized === "memed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-[#0284C7]">
        {copy.dispatchBadges.memedBr}
      </span>
    );
  }
  return null;
}

function getId(rx: IssuedPrescription): string {
  return String((rx as unknown as Record<string, unknown>).id ?? "");
}

// ─── Detail Panel Sub-component ────────────────────────────────────────────

function PrescriptionDetailPanel({
  prescription,
  locale,
  copy,
  onClose,
}: {
  prescription: IssuedPrescription;
  locale: string;
  copy: PrescriptionsUiCopy;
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
        className="relative z-10 max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{detail.medicationName}</h2>
            <p className="text-xs text-slate-500">{detail.dosage}</p>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-4 px-6 py-5">
          {detail.patientName && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase text-[#0284C7]">
                {copy.detailPanel.patient}
              </p>
              <p className="text-sm font-medium text-slate-900">
                {detail.patientName}
                {detail.patientDocument ? ` · ${detail.patientDocument}` : ""}
              </p>
            </div>
          )}
          {cuir && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3">
              <p className="text-[10px] font-semibold uppercase text-[#0284C7]">
                {copy.detailPanel.cuir}
              </p>
              <p className="font-mono text-sm text-[#0284C7]">{cuir}</p>
            </div>
          )}
          <div className="rounded-lg bg-slate-50 px-4 py-3">
            <p className="text-[10px] font-semibold uppercase text-slate-500">
              {copy.detailPanel.status}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {getStatusBadge(status, copy.statusLabels)}
              {cuir && status !== "draft" && getDispatchBadge(prescription.vendorName, copy)}
            </div>
            {prescription.vendorName === "autamedica_renapdis" && status !== "draft" && (
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {copy.dispatchBadges.renapdisPendingFarmalinkDetail}
              </p>
            )}
          </div>
          {detail.diagnosis && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                {copy.detailPanel.diagnosis}
              </p>
              <p className="text-sm text-slate-900">{detail.diagnosis}</p>
            </div>
          )}
          {detail.notes && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                {copy.detailPanel.notes}
              </p>
              <p className="text-sm text-slate-700">{detail.notes}</p>
            </div>
          )}
          {createdAt && (
            <div>
              <p className="text-[10px] font-semibold uppercase text-slate-500">
                {copy.detailPanel.createdAt}
              </p>
              <p className="text-sm text-slate-600">{formatDateTime(createdAt, locale)}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {signedPdfUrl && (
              <a
                href={signedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#0284C7]"
              >
                <Download className="h-4 w-4" />
                {copy.detailPanel.downloadOfficialPdf}
              </a>
            )}
            {cuir && (
              <a
                href={`/verify/${encodeURIComponent(cuir)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-sm font-medium text-[#0284C7] transition hover:bg-sky-100"
              >
                <ExternalLink className="h-4 w-4" />
                {copy.detailPanel.verifyQr}
              </a>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
