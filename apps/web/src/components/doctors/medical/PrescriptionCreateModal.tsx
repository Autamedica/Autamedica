/**
 * Modal para crear o editar una prescripción desde el portal del doctor.
 * Consume addPrescription / updatePrescription del hook usePrescriptions.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import {
  X,
  Pill,
  Save,
  Loader2,
  ClipboardCheck,
  BookmarkPlus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { requiresStrictPrescriptionValidation } from "@/lib/prescriptions/strict-validation";
import { validateEventualPatientDetails } from "@/lib/prescriptions/eventual-patient";
import {
  resolveInlineIdentityFieldsFromError,
  validateInlineIdentityFieldValue,
  type InlineIdentityFieldDescriptor,
} from "@/lib/prescriptions/inline-identity-fields";
import {
  getSelectablePatientDisplayName,
  getSelectablePatientSecondaryLabel,
  matchesSelectablePatientSearch,
  mergePrescriptionPatients,
  type EventualPatientRecord,
} from "@/lib/prescriptions/eventual-patient-picker";
import { validCpf } from "@/lib/prescriptions/brazil/cpf";
import { useRealPatients } from "@/hooks/doctors/useRealPatients";
import type { Prescription, UUID } from "@/types/medical";
import { DrugSelectorBuilder } from "./DrugSelectorBuilder";
import {
  buildVademecumReference,
  type DrugChipItem,
} from "./drug-selector-fuzzy";
import { resolveClientLocale, type Locale } from "@/i18n/index";

interface PrescriptionRenewalPrefill {
  medicationName?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  diagnosis?: string;
  instructions?: string;
}

interface PrescriptionCreateModalProps {
  patientId?: UUID;
  doctorCareCountry?: 'AR' | 'BR';
  locale?: Locale;
  patientIdentity?: { identityStatus: 'verified_renaper' | 'unverified' | 'mismatch'; fullName?: string | null; dni?: string | null; cuil?: string | null; birthDate?: string | null; gender?: string | null; pucoCoverageName?: string | null };
  allowEventualPatientCreation?: boolean;
  initialQuickPatientMode?: "registered" | "external";
  eventualPatients?: EventualPatientRecord[];
  onEventualPatientCreated?: (patientId: UUID, contact: string) => void;
  onPatientSelected?: (patientId: UUID | null) => void;
  onClose: () => void;
  onSaved: () => void;
  addPrescription: (
    p: Omit<Prescription, "id" | "created_at" | "updated_at" | "patient_id"> & {
      patient_id?: UUID;
      idempotency_key?: string;
      external_patient?: ExternalPatientForm;
    },
  ) => Promise<Prescription>;
  updatePrescription: (id: UUID, updates: Partial<Prescription>) => Promise<void>;
  editingPrescription?: (Prescription | {
    id: string;
    patient?: { patientId?: string; fullName?: string; dni?: string };
    items?: Array<{ genericName?: string; dosage?: string; presentation?: string; instructions?: string }>;
    diagnosisCie10?: string;
    notes?: string;
    cuir?: string;
    issuedAt?: string;
    expiresAt?: string;
    status?: string;
  }) | null;
  renewalPrefill?: PrescriptionRenewalPrefill | null;
  issuePrescription?: (id: UUID) => Promise<
    void | {
      cuir: string;
      signedPdfUrl: string | null;
      vendorName?: string;
      farmalinkDispatchStatus?: string;
      farmalinkDispatchNote?: string;
    }
  >;
  submitLabel?: string;
}

interface IssuedConfirmationState {
  cuir: string;
  pdfUrl: string | null;
  verifyUrl: string | null;
  vendorName?: string;
  farmalinkDispatchStatus?: string;
  farmalinkDispatchNote?: string;
  contact: string;
}

interface ActionablePrescriptionError {
  message: string;
  action?:
    | { kind: "link"; label: string; href: string }
    | { kind: "focus"; label: string; target: "patient" | "medication" | "diagnosis" }
    | { kind: "retry"; label: string };
  inlineFields?: InlineIdentityFieldDescriptor[];
  allowRetry?: boolean;
  blockResubmission?: boolean;
}

interface ExternalPatientForm {
  name: string;
  dni?: string;
  cuil?: string;
  cpf?: string;
  care_country?: 'AR' | 'BR';
  care_country_confirmed?: true;
  address?: string;
  email?: string;
  phone?: string;
  birth_date?: string;
  gender?: string;
}

interface PrescriptionTemplate {
  id: string;
  name: string;
  medication_name: string;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  instructions: string | null;
  diagnosis: string | null;
  notes: string | null;
  side_effects_warning: string | null;
  care_guide_tips: string | null;
  care_guide_forgotten: string | null;
  care_guide_warnings: string | null;
  care_guide_lifestyle: string | null;
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { message?: string };
}

interface CareGuideResponse {
  consejosToma?: string;
  queHacerAnteOlvidos?: string;
  efectosEsperados?: string;
  recomendacionesClinicas?: string;
}

interface EventualRenaperPreviewData {
  matched: boolean;
  fallbackToManual: boolean;
  identityStatus: "verified_renaper" | "pending" | "unverified" | "mismatch";
  source?: string;
  checkedAt?: string;
  officialFullName?: string;
  maskedDni?: string;
  sex?: "F" | "M" | "X";
  gender?: "female" | "male" | "other";
  birthDate?: string | null;
  maskedCuil?: string | null;
  hasCuil?: boolean;
  maskedAddress?: string | null;
  hasAddress?: boolean;
  coverageName?: string | null;
  photoAvailable?: boolean;
  reason?: string;
}

interface ModalCopy {
  headerEdit: string;
  headerNew: string;
  subtitleEditFallback: string;
  subtitleNew: string;
  identityVerifiedTitle: string;
  identityDeclaredTitle: string;
  nameMissing: string;
  coverageMissing: string;
  birthLabel: string;
  genderLabel: string;
  coverageLabel: string;
  whoIsRxTitle: string;
  whoIsRxSubtitle: string;
  tabRegistered: string;
  tabNew: string;
  tabExternal: string;
  selectedPatientBadge: string;
  patientFromRoster: string;
  changeLabel: string;
  patientSearchPlaceholder: string;
  patientSearchAria: string;
  loadingPatients: string;
  selectAction: string;
  noRosterMatches: string;
  fullNameLabel: string;
  fullNamePlaceholder: string;
  cpfInvalidError: string;
  dniInvalidError: string;
  contactOptionalLabel: string;
  contactLabel: string;
  contactPlaceholder: string;
  birthDateLabel: string;
  genderSelectLabel: string;
  genderOptionEmpty: string;
  genderMale: string;
  genderFemale: string;
  genderOther: string;
  countryConfirmEventual: (countryName: string) => string;
  consentDeclaration: string;
  addressLabel: string;
  addressOptionalLabel: string;
  addressPlaceholder: string;
  countryConfirmExternal: (countryName: string) => string;
  brHandoffNote: string;
  templateLabel: string;
  templateLoading: string;
  templateSelect: string;
  templateEmpty: string;
  templateSaveTitle: string;
  templateDeleteTitle: string;
  templateCount: (count: number) => string;
  medicationLabel: string;
  medicationPlaceholder: string;
  strictValidationBanner: string;
  dosageLabel: string;
  dosagePlaceholder: string;
  frequencyLabel: string;
  frequencyPlaceholder: string;
  durationLabel: string;
  durationPlaceholder: string;
  statusLabel: string;
  statusOptions: { activa: string; pausada: string; completada: string; cancelada: string };
  startDateLabel: string;
  endDateLabel: string;
  instructionsLabel: string;
  instructionsPlaceholder: string;
  diagnosisLabel: string;
  diagnosisPlaceholder: string;
  careGuideTitle: string;
  generatingLabel: string;
  generateLabel: string;
  careTipsLabel: string;
  careTipsPlaceholder: string;
  careForgottenLabel: string;
  careForgottenPlaceholder: string;
  careWarningsLabel: string;
  careWarningsPlaceholder: string;
  careLifestyleLabel: string;
  careLifestylePlaceholder: string;
  notesLabel: string;
  notesPlaceholder: string;
  alertsLabel: string;
  alertsPlaceholder: string;
  deliveryTitle: string;
  deliveryOpen: string;
  deliveryVerifyQr: string;
  deliveryCopyCuir: string;
  deliveryCuirCopied: string;
  deliveryStatusIssued: string;
  deliveryFarmalinkLocalNote: string;
  deliveryFarmalinkConfirmedNote: string;
  deliveryDoneLabel: string;
  deliveryWhatsapp: string;
  deliveryEmail: string;
  deliveryCopy: string;
  deliveryShareText: (url: string) => string;
  deliveryEmailSubject: string;
  deliveryHint: string;
  recipientPrefix: string;
  noPatientSelectedYet: string;
  cancelLabel: string;
  savingLabel: string;
  submitBrHandoff: string;
  submitEdit: string;
  submitNew: string;
  saveTemplatePrompt: string;
  deleteTemplateConfirm: (name: string) => string;
  copyLinkError: string;
  errorActions: {
    openProfileSignature: string;
    reviewPatient: string;
    focusMedication: string;
    focusDiagnosis: string;
    retryIssue: string;
    inlineIdentityTitle: string;
    inlineIdentitySaveAndContinue: string;
    inlineIdentitySaving: string;
    inlineIdentitySaveFailed: string;
    inlineIdentityPatientRequired: string;
  };
  renaperEventual: {
    lookupHint: string;
    lookupButton: string;
    lookupLoading: string;
    verifiedBadge: string;
    unverifiedBadge: string;
    confirmPrompt: string;
    confirmCheckedLabel: string;
    switchManualAction: string;
    retryLookupAction: string;
    maskedAddressLabel: string;
    maskedAddressUnavailable: string;
    maskedCuilLabel: string;
    fallbackNotFound: string;
    fallbackUnavailable: string;
    fallbackMismatch: string;
    fallbackRateLimited: string;
    confirmRequiredError: string;
    contactSeparateLabel: string;
  };
  errors: {
    medicationRequired: string;
    dosageRequired: string;
    frequencyRequired: string;
    diagnosisRequired: string;
    strictValidationRequired: string;
    patientRequired: (externalLabel: string) => string;
    confirmCountryEventual: string;
    confirmCountryExternal: string;
    nameRequired: string;
    docRequired: string;
    eventualCreateFailed: string;
    templateMedicationRequired: string;
    templateLimit: string;
    templateSaveFailed: string;
    templateDeleteFailed: string;
    guideMedicationRequired: string;
    issueCreatedFailed: string;
    draftSavedRetryPrefix: string;
    saveFallback: string;
    eventualValidation: Record<string, string>;
    eventualSubmit: Record<string, string>;
  };
}

const MODAL_COPY: Record<"es" | "pt", ModalCopy> = {
  es: {
    headerEdit: "Editar prescripción",
    headerNew: "Nueva prescripción",
    subtitleEditFallback: "Borrador de prescripción",
    subtitleNew: "Completá los datos del medicamento",
    identityVerifiedTitle: "Filiación contrastada con RENAPER / PUCO",
    identityDeclaredTitle: "Datos declarados",
    nameMissing: "Nombre no informado",
    coverageMissing: "No informada",
    birthLabel: "Nacimiento",
    genderLabel: "Sexo",
    coverageLabel: "Cobertura",
    whoIsRxTitle: "¿Para quién es la receta?",
    whoIsRxSubtitle: "Elegí un paciente o cargá uno sin cuenta",
    tabRegistered: "Paciente del padrón",
    tabNew: "Nuevo paciente",
    tabExternal: "Paciente sin cuenta",
    selectedPatientBadge: "Paciente seleccionado",
    patientFromRoster: "Paciente de tu padrón asistencial",
    changeLabel: "Cambiar",
    patientSearchPlaceholder: "Buscar paciente por nombre o DNI",
    patientSearchAria: "Buscar paciente del padrón",
    loadingPatients: "Cargando padrón…",
    selectAction: "Seleccionar",
    noRosterMatches: "Sin coincidencias en tu padrón. Podés registrarlo sin cuenta.",
    fullNameLabel: "Nombre completo",
    fullNamePlaceholder: "Nombre y apellido",
    cpfInvalidError: "El CPF debe tener 11 dígitos válidos.",
    dniInvalidError: "El DNI debe tener 7 u 8 dígitos.",
    contactOptionalLabel: "Contacto (opcional)",
    contactLabel: "Contacto",
    contactPlaceholder: "Email o WhatsApp",
    birthDateLabel: "Fecha de nacimiento",
    genderSelectLabel: "Sexo",
    genderOptionEmpty: "Seleccionar",
    genderMale: "Masculino",
    genderFemale: "Femenino",
    genderOther: "Otro / No binario",
    countryConfirmEventual: (c) => `Confirmo que el paciente declaró atención en ${c}.`,
    consentDeclaration:
      "Declaro que el paciente fue informado y dio su consentimiento para registrar su identidad clínica y emitir y entregar recetas digitales.",
    addressLabel: "Domicilio",
    addressOptionalLabel: "Domicilio (opcional)",
    addressPlaceholder: "Calle, número, localidad",
    countryConfirmExternal: (c) =>
      `Confirmo que el paciente declaró atención médica en ${c}. Define el proveedor de recetas.`,
    brHandoffNote:
      "Al confirmar registro y consentimiento LGPD, se abrirá el receituário digital oficial.",
    templateLabel: "Plantilla",
    templateLoading: "Cargando plantillas...",
    templateSelect: "Seleccionar plantilla",
    templateEmpty: "Sin plantillas guardadas",
    templateSaveTitle: "Guardar como plantilla",
    templateDeleteTitle: "Eliminar plantilla",
    templateCount: (count) => `${count}/12 plantillas guardadas.`,
    medicationLabel: "Medicamento",
    medicationPlaceholder: "Ej: Amoxicilina 500mg",
    strictValidationBanner: "Validación reforzada: diagnóstico y dosis son obligatorios.",
    dosageLabel: "Dosis",
    dosagePlaceholder: "Ej: 500mg",
    frequencyLabel: "Frecuencia",
    frequencyPlaceholder: "Ej: cada 8 horas",
    durationLabel: "Duración",
    durationPlaceholder: "Ej: 7 días",
    statusLabel: "Estado",
    statusOptions: {
      activa: "Activa",
      pausada: "Pausada",
      completada: "Completada",
      cancelada: "Cancelada",
    },
    startDateLabel: "Fecha inicio",
    endDateLabel: "Fecha fin (opcional)",
    instructionsLabel: "Instrucciones",
    instructionsPlaceholder: "Ej: Tomar con alimentos",
    diagnosisLabel: "Diagnóstico",
    diagnosisPlaceholder: "Ej: TDAH, infección respiratoria alta",
    careGuideTitle: "Indicaciones para el paciente",
    generatingLabel: "Generando...",
    generateLabel: "Generar",
    careTipsLabel: "Administración",
    careTipsPlaceholder: "Toma, horarios e interacciones relevantes.",
    careForgottenLabel: "Omisión de dosis",
    careForgottenPlaceholder: "Qué hacer si omite una toma.",
    careWarningsLabel: "Alertas clínicas",
    careWarningsPlaceholder: "Efectos esperados y signos de alarma.",
    careLifestyleLabel: "Cuidados asociados",
    careLifestylePlaceholder: "Medidas de autocuidado.",
    notesLabel: "Notas adicionales",
    notesPlaceholder: "Observaciones para el paciente...",
    alertsLabel: "Alertas clínicas",
    alertsPlaceholder: "Efectos esperados o signos de alarma.",
    deliveryTitle: "Receta emitida y archivada",
    deliveryOpen: "Abrir / descargar PDF",
    deliveryVerifyQr: "Verificar QR",
    deliveryCopyCuir: "Copiar CUIR",
    deliveryCuirCopied: "CUIR copiado",
    deliveryStatusIssued: "Emitida · Activa",
    deliveryFarmalinkLocalNote:
      "Emitida en AutaMedica (ReNaPDiS 0268) sin confirmación de Farmalink.",
    deliveryFarmalinkConfirmedNote:
      "Registrada en red Farmalink con PDF firmado y CUIR verificable.",
    deliveryDoneLabel: "Listo, volver a recetas",
    deliveryWhatsapp: "Enviar por WhatsApp",
    deliveryEmail: "Enviar por email",
    deliveryCopy: "Copiar enlace",
    deliveryShareText: (url) => `Tu receta digital de AutaMedica: ${url}`,
    deliveryEmailSubject: "Tu receta digital de AutaMedica",
    deliveryHint: "Visible ahora para médico y paciente con su estado real.",
    recipientPrefix: "Paciente destinatario: ",
    noPatientSelectedYet: "Sin paciente seleccionado todavía",
    cancelLabel: "Cancelar",
    savingLabel: "Guardando...",
    submitBrHandoff: "Registrar paciente y abrir receituário",
    submitEdit: "Actualizar",
    submitNew: "Guardar receta",
    saveTemplatePrompt: "Nombre de la plantilla",
    deleteTemplateConfirm: (name) => `¿Eliminar plantilla "${name}"?`,
    copyLinkError: "No se pudo copiar el enlace. Abrí la receta y copiá la dirección.",
    errorActions: {
      openProfileSignature: "Ir a Firma y Perfil",
      reviewPatient: "Revisar paciente",
      focusMedication: "Completar fármaco",
      focusDiagnosis: "Completar diagnóstico",
      retryIssue: "Reintentar emisión",
      inlineIdentityTitle: "Completá este dato y seguí emitiendo sin perder tu receta",
      inlineIdentitySaveAndContinue: "Guardar y seguir emitiendo",
      inlineIdentitySaving: "Guardando y emitiendo...",
      inlineIdentitySaveFailed: "No pudimos guardar el dato en el perfil. Revisá el valor e intentá nuevamente.",
      inlineIdentityPatientRequired: "Seleccioná primero al paciente para guardar este dato.",
    },
    renaperEventual: {
      lookupHint: "Ingresá DNI y sexo registral para consultar identidad oficial en RENAPER antes de elegir el fármaco.",
      lookupButton: "Consultar RENAPER",
      lookupLoading: "Consultando identidad oficial en RENAPER…",
      verifiedBadge: "Identidad verificada · RENAPER",
      unverifiedBadge: "Identidad no verificada · Carga manual",
      confirmPrompt: "Confirmo que el nombre oficial y el domicilio enmascarado corresponden al paciente.",
      confirmCheckedLabel: "Paciente confirmado",
      switchManualAction: "Cargar manualmente",
      retryLookupAction: "Reintentar RENAPER",
      maskedAddressLabel: "Domicilio enmascarado",
      maskedAddressUnavailable: "No informado por RENAPER (no bloquea la emisión)",
      maskedCuilLabel: "CUIL",
      fallbackNotFound: "RENAPER no encontró coincidencias para ese DNI y sexo. Podés cargar el paciente manualmente y continuar emitiendo.",
      fallbackUnavailable: "RENAPER no está disponible en este momento. Cargá los datos manualmente; el domicilio es opcional y no bloquea la emisión.",
      fallbackMismatch: "El documento devuelto no coincide con el DNI ingresado. Verificá los datos o completalos manualmente.",
      fallbackRateLimited: "Se alcanzó el límite temporal de consultas RENAPER. Podés cargar el paciente manualmente sin perder la receta.",
      confirmRequiredError: "Confirmá la identidad oficial del paciente (o pasá a carga manual) antes de continuar.",
      contactSeparateLabel: "Email o WhatsApp de entrega (contacto separado, opcional)",
    },
    errors: {
      medicationRequired: "Falta el medicamento. Seleccioná o ingresá un fármaco antes de continuar.",
      dosageRequired: "Falta la dosis del medicamento. Completala en el bloque de fármaco antes de emitir.",
      frequencyRequired: "Falta la frecuencia de administración. Completala en el bloque de fármaco antes de emitir.",
      diagnosisRequired: "Falta el diagnóstico clínico. Completalo antes de emitir la receta.",
      strictValidationRequired: "Validación reforzada: diagnóstico y dosis son obligatorios.",
      patientRequired: (ext) => `Seleccioná un paciente o elegí ${ext}.`,
      confirmCountryEventual: "Confirmá el país de atención declarado por el paciente.",
      confirmCountryExternal: "Confirmá el país de atención antes de guardar.",
      nameRequired: "El nombre del paciente es requerido",
      docRequired: "Informá DNI o CUIL del paciente",
      eventualCreateFailed: "No se pudo registrar el paciente eventual.",
      templateMedicationRequired: "Completá el medicamento antes de guardar la plantilla.",
      templateLimit: "Máximo 12 plantillas guardadas.",
      templateSaveFailed: "No se pudo guardar la plantilla.",
      templateDeleteFailed: "No se pudo eliminar la plantilla.",
      guideMedicationRequired: "Completá el medicamento antes de generar indicaciones.",
      issueCreatedFailed: "No se pudo emitir la receta recién creada.",
      draftSavedRetryPrefix: "Borrador guardado (sin emitir). Podés corregir y reintentar: ",
      saveFallback: "Error al guardar la prescripción",
      eventualValidation: {
        eventual_patient_name_invalid: "Ingresá nombre y apellido completos.",
        eventual_patient_cpf_invalid: "El CPF no es válido. Revisá los 11 dígitos.",
        eventual_patient_dni_invalid: "Ingresá un DNI argentino válido (7 u 8 dígitos).",
        eventual_patient_birth_date_invalid: "Ingresá una fecha de nacimiento válida.",
        eventual_patient_gender_required: "Seleccioná el sexo del paciente.",
        eventual_patient_contact_invalid: "Ingresá un email o teléfono válido.",
        eventual_patient_consent_required: "Registrá el consentimiento informado.",
      },
      eventualSubmit: {
        eventual_patient_cpf_invalid: "El CPF no es válido.",
        eventual_patient_dni_invalid: "El DNI no es válido.",
        eventual_patient_birth_date_invalid: "Fecha de nacimiento inválida.",
        eventual_patient_gender_required: "Seleccioná el sexo del paciente.",
        eventual_patient_consent_required: "Registrá el consentimiento informado.",
        external_patient_care_country_confirmation_required:
          "Confirmá el país de atención declarado por el paciente.",
      },
    },
  },
  pt: {
    headerEdit: "Editar prescrição",
    headerNew: "Nova prescrição",
    subtitleEditFallback: "Rascunho de prescrição",
    subtitleNew: "Preencha os dados do medicamento",
    identityVerifiedTitle: "Identificação verificada em RENAPER / PUCO",
    identityDeclaredTitle: "Dados declarados",
    nameMissing: "Nome não informado",
    coverageMissing: "Não informada",
    birthLabel: "Nascimento",
    genderLabel: "Sexo",
    coverageLabel: "Cobertura",
    whoIsRxTitle: "Para quem é a receita?",
    whoIsRxSubtitle: "Escolha um paciente ou cadastre sem conta",
    tabRegistered: "Paciente cadastrado",
    tabNew: "Novo paciente",
    tabExternal: "Paciente sem conta",
    selectedPatientBadge: "Paciente selecionado",
    patientFromRoster: "Paciente do seu cadastro",
    changeLabel: "Trocar",
    patientSearchPlaceholder: "Buscar paciente por nome ou CPF",
    patientSearchAria: "Buscar paciente",
    loadingPatients: "Carregando pacientes…",
    selectAction: "Selecionar",
    noRosterMatches: "Sem correspondências. Você pode cadastrar sem conta.",
    fullNameLabel: "Nome completo",
    fullNamePlaceholder: "Nome e sobrenome",
    cpfInvalidError: "O CPF deve ter 11 dígitos válidos.",
    dniInvalidError: "O DNI deve ter 7 ou 8 dígitos.",
    contactOptionalLabel: "Contato (opcional)",
    contactLabel: "Contato",
    contactPlaceholder: "E-mail ou WhatsApp",
    birthDateLabel: "Data de nascimento",
    genderSelectLabel: "Sexo",
    genderOptionEmpty: "Selecionar",
    genderMale: "Masculino",
    genderFemale: "Feminino",
    genderOther: "Outro",
    countryConfirmEventual: (c) => `Confirmo que o paciente declarou atendimento em ${c}.`,
    consentDeclaration:
      "Declaro que o paciente foi informado e consentiu com o registro clínico e a emissão e entrega de receitas digitais.",
    addressLabel: "Endereço",
    addressOptionalLabel: "Endereço (opcional)",
    addressPlaceholder: "Rua, número, cidade",
    countryConfirmExternal: (c) =>
      `Confirmo que o paciente declarou atendimento em ${c}. Define o provedor de receitas.`,
    brHandoffNote:
      "Ao confirmar cadastro e consentimento LGPD, o receituário digital oficial será aberto.",
    templateLabel: "Modelo",
    templateLoading: "Carregando modelos...",
    templateSelect: "Selecionar modelo",
    templateEmpty: "Sem modelos salvos",
    templateSaveTitle: "Salvar como modelo",
    templateDeleteTitle: "Excluir modelo",
    templateCount: (count) => `${count}/12 modelos salvos.`,
    medicationLabel: "Medicamento",
    medicationPlaceholder: "Ex.: Amoxicilina 500mg",
    strictValidationBanner: "Validação reforçada: diagnóstico e dose são obrigatórios.",
    dosageLabel: "Dose",
    dosagePlaceholder: "Ex.: 500mg",
    frequencyLabel: "Frequência",
    frequencyPlaceholder: "Ex.: a cada 8 horas",
    durationLabel: "Duração",
    durationPlaceholder: "Ex.: 7 dias",
    statusLabel: "Status",
    statusOptions: {
      activa: "Ativa",
      pausada: "Pausada",
      completada: "Concluída",
      cancelada: "Cancelada",
    },
    startDateLabel: "Data início",
    endDateLabel: "Data fim (opcional)",
    instructionsLabel: "Instruções",
    instructionsPlaceholder: "Ex.: Tomar com alimentos",
    diagnosisLabel: "Diagnóstico",
    diagnosisPlaceholder: "Ex.: TDAH, infecção respiratória",
    careGuideTitle: "Orientações ao paciente",
    generatingLabel: "Gerando...",
    generateLabel: "Gerar",
    careTipsLabel: "Administração",
    careTipsPlaceholder: "Horários e interações relevantes.",
    careForgottenLabel: "Esquecimento de dose",
    careForgottenPlaceholder: "Conduta se esquecer uma dose.",
    careWarningsLabel: "Alertas clínicos",
    careWarningsPlaceholder: "Efeitos esperados e sinais de alarme.",
    careLifestyleLabel: "Cuidados associados",
    careLifestylePlaceholder: "Medidas de autocuidado.",
    notesLabel: "Notas adicionais",
    notesPlaceholder: "Observações para o paciente...",
    alertsLabel: "Alertas clínicos",
    alertsPlaceholder: "Efeitos esperados ou sinais de alarme.",
    deliveryTitle: "Receita emitida e arquivada",
    deliveryOpen: "Abrir / baixar PDF",
    deliveryVerifyQr: "Verificar QR",
    deliveryCopyCuir: "Copiar código",
    deliveryCuirCopied: "Código copiado",
    deliveryStatusIssued: "Emitida · Ativa",
    deliveryFarmalinkLocalNote:
      "Emitida na AutaMedica (ReNaPDiS 0268) sem confirmação da Farmalink.",
    deliveryFarmalinkConfirmedNote:
      "Registrada na rede Farmalink com PDF assinado e código verificável.",
    deliveryDoneLabel: "Concluir e voltar às receitas",
    deliveryWhatsapp: "Enviar por WhatsApp",
    deliveryEmail: "Enviar por e-mail",
    deliveryCopy: "Copiar link",
    deliveryShareText: (url) => `Sua receita digital da AutaMedica: ${url}`,
    deliveryEmailSubject: "Sua receita digital da AutaMedica",
    deliveryHint: "Visível agora para médico e paciente com status real.",
    recipientPrefix: "Paciente selecionado: ",
    noPatientSelectedYet: "Nenhum paciente selecionado ainda",
    cancelLabel: "Cancelar",
    savingLabel: "Salvando...",
    submitBrHandoff: "Cadastrar paciente e abrir receituário",
    submitEdit: "Atualizar",
    submitNew: "Salvar receita",
    saveTemplatePrompt: "Nome do modelo",
    deleteTemplateConfirm: (name) => `Excluir modelo "${name}"?`,
    copyLinkError: "Não foi possível copiar o link. Abra a receita e copie o endereço.",
    errorActions: {
      openProfileSignature: "Ir para Assinatura e Perfil",
      reviewPatient: "Revisar paciente",
      focusMedication: "Preencher medicamento",
      focusDiagnosis: "Preencher diagnóstico",
      retryIssue: "Tentar emitir novamente",
      inlineIdentityTitle: "Preencha este dado e continue emitindo sem perder a receita",
      inlineIdentitySaveAndContinue: "Salvar e continuar emitindo",
      inlineIdentitySaving: "Salvando e emitindo...",
      inlineIdentitySaveFailed: "Não foi possível salvar o dado no perfil. Revise o valor e tente novamente.",
      inlineIdentityPatientRequired: "Selecione o paciente primeiro para salvar este dado.",
    },
    renaperEventual: {
      lookupHint: "Informe DNI e sexo registral para consultar a identidade oficial antes de escolher o medicamento.",
      lookupButton: "Consultar RENAPER",
      lookupLoading: "Consultando identidade oficial no RENAPER…",
      verifiedBadge: "Identidade verificada · RENAPER",
      unverifiedBadge: "Identidade não verificada · Cadastro manual",
      confirmPrompt: "Confirmo que o nome oficial e o endereço mascarado correspondem ao paciente.",
      confirmCheckedLabel: "Paciente confirmado",
      switchManualAction: "Preencher manualmente",
      retryLookupAction: "Tentar RENAPER novamente",
      maskedAddressLabel: "Endereço mascarado",
      maskedAddressUnavailable: "Não informado pelo RENAPER (não bloqueia a emissão)",
      maskedCuilLabel: "CUIL",
      fallbackNotFound: "O RENAPER não encontrou correspondência para esse DNI e sexo. Preencha manualmente e continue emitindo.",
      fallbackUnavailable: "O RENAPER não está disponível no momento. Preencha os dados manualmente; o endereço é opcional.",
      fallbackMismatch: "O documento retornado não confere com o DNI informado. Revise ou preencha manualmente.",
      fallbackRateLimited: "Limite temporário de consultas atingido. Você pode cadastrar o paciente manualmente.",
      confirmRequiredError: "Confirme a identidade oficial do paciente (ou use o preenchimento manual) antes de continuar.",
      contactSeparateLabel: "E-mail ou WhatsApp para envio (contato separado, opcional)",
    },
    errors: {
      medicationRequired: "Falta o medicamento. Selecione ou informe um fármaco antes de continuar.",
      dosageRequired: "Falta a dose do medicamento. Preencha no bloco de medicamento antes de emitir.",
      frequencyRequired: "Falta a frequência de uso. Preencha no bloco de medicamento antes de emitir.",
      diagnosisRequired: "Falta o diagnóstico clínico. Preencha antes de emitir a receita.",
      strictValidationRequired: "Validação reforçada: diagnóstico e dose são obrigatórios.",
      patientRequired: (ext) => `Selecione um paciente ou escolha ${ext}.`,
      confirmCountryEventual: "Confirme o país de atendimento declarado pelo paciente.",
      confirmCountryExternal: "Confirme o país de atendimento antes de salvar.",
      nameRequired: "O nome do paciente é obrigatório",
      docRequired: "Informe o CPF ou documento do paciente",
      eventualCreateFailed: "Não foi possível cadastrar o paciente eventual.",
      templateMedicationRequired: "Preencha o medicamento antes de salvar o modelo.",
      templateLimit: "Máximo de 12 modelos salvos.",
      templateSaveFailed: "Não foi possível salvar o modelo.",
      templateDeleteFailed: "Não foi possível excluir o modelo.",
      guideMedicationRequired: "Preencha o medicamento antes de gerar orientações.",
      issueCreatedFailed: "Não foi possível emitir a receita recém-criada.",
      draftSavedRetryPrefix: "Rascunho salvo (não emitido). Corrija e tente novamente: ",
      saveFallback: "Erro ao salvar a prescrição",
      eventualValidation: {
        eventual_patient_name_invalid: "Informe nome e sobrenome completos.",
        eventual_patient_cpf_invalid: "CPF inválido. Revise os 11 dígitos.",
        eventual_patient_dni_invalid: "Informe um DNI válido (7 ou 8 dígitos).",
        eventual_patient_birth_date_invalid: "Informe uma data de nascimento válida.",
        eventual_patient_gender_required: "Selecione o sexo do paciente.",
        eventual_patient_contact_invalid: "Informe um e-mail ou telefone válido.",
        eventual_patient_consent_required: "Registre o consentimento informado.",
      },
      eventualSubmit: {
        eventual_patient_cpf_invalid: "CPF inválido.",
        eventual_patient_dni_invalid: "DNI inválido.",
        eventual_patient_birth_date_invalid: "Data de nascimento inválida.",
        eventual_patient_gender_required: "Selecione o sexo do paciente.",
        eventual_patient_consent_required: "Registre o consentimento informado.",
        external_patient_care_country_confirmation_required:
          "Confirme o país de atendimento declarado pelo paciente.",
      },
    },
  },
};

const TODAY = new Date().toISOString().split("T")[0];

function buildDefaultPatientInstructions(
  form: {
    medication_name: string;
    dosage: string;
    frequency: string;
    duration: string;
    instructions: string;
    diagnosis: string;
  },
  isPt: boolean,
) {
  if (isPt) {
    const medication = form.medication_name.trim() || "o medicamento indicado";
    const frequency = /^\d+$/.test(form.frequency.trim())
      ? `a cada ${form.frequency.trim()} horas`
      : form.frequency.trim();
    const duration = form.duration.trim() ? `por ${form.duration.trim()}` : "";
    const dose = [form.dosage.trim(), frequency, duration].filter(Boolean).join(", ");
    const diagnosis = form.diagnosis.trim();

    return {
      care_guide_tips: `Tomar ${medication}${dose ? ` (${dose})` : ""} conforme orientação médica. ${form.instructions.trim()}`.trim(),
      care_guide_forgotten:
        "Se esquecer uma dose, não duplique. Siga o esquema indicado ou consulte o médico.",
      care_guide_warnings:
        "Procure atendimento em caso de reação alérgica, falta de ar ou sintomas intensos.",
      care_guide_lifestyle: diagnosis
        ? `Manter os cuidados indicados para ${diagnosis}.`
        : "Manter os cuidados indicados pelo profissional.",
    };
  }

  const medication = form.medication_name.trim() || "el medicamento indicado";
  const frequency = /^\d+$/.test(form.frequency.trim())
    ? `cada ${form.frequency.trim()} horas`
    : form.frequency.trim();
  const duration = form.duration.trim() ? `durante ${form.duration.trim()}` : "";
  const dose = [form.dosage.trim(), frequency, duration].filter(Boolean).join(", ");
  const diagnosis = form.diagnosis.trim();

  return {
    care_guide_tips: `Tomar ${medication}${dose ? ` (${dose})` : ""} según la indicación médica. ${form.instructions.trim()}`.trim(),
    care_guide_forgotten:
      "Si omite una toma, no duplique la dosis. Continúe con el esquema indicado o consulte si tiene dudas.",
    care_guide_warnings:
      "Consultar ante reacciones alérgicas, dificultad para respirar, síntomas intensos o cualquier reacción inesperada.",
    care_guide_lifestyle: diagnosis
      ? `Mantener las pautas de cuidado indicadas para ${diagnosis}.`
      : "Mantener las pautas de cuidado indicadas por el profesional.",
  };
}

function prescriptionErrorMessage(
  error: unknown,
  phase: "save" | "issue",
  isPt: boolean,
): string {
  if (!(error instanceof ApiError)) {
    return error instanceof Error ? error.message : MODAL_COPY[isPt ? "pt" : "es"].errors.saveFallback;
  }

  const messagesEs: Record<string, string> = {
    doctor_profile_required: "Tu perfil médico no está completo para emitir recetas.",
    forbidden_patient_access: "No tenés acceso al paciente seleccionado.",
    missing_license_number: "Falta tu matrícula profesional en el perfil.",
    missing_refeps_id: "Falta tu identificador REFEPS en el perfil.",
    invalid_demo_refeps: "Tu perfil registra un REFEPS DEMO. Actualizalo para emitir recetas.",
    missing_professional_address: "Falta tu domicilio profesional en el perfil.",
    missing_doctor_signature: "Cargá tu firma en Perfil Médico antes de emitir.",
    missing_doctor_stamp: "Cargá tu sello en Perfil Médico antes de emitir.",
    doctor_signature_asset_unavailable: "No pudimos validar tu firma. Subila de nuevo en Perfil Médico.",
    doctor_stamp_asset_unavailable: "No pudimos validar tu sello. Subilo de nuevo en Perfil Médico.",
    prescriber_validation_required: "Tu validación profesional aún no permite emitir recetas.",
    prescription_country_mismatch: "Médico, paciente y receta deben corresponder al mismo país.",
    prescription_doctor_country_required: "El perfil médico no tiene país de matrícula válido.",
    external_patient_care_country_confirmation_required: "Confirmá el país de atención del paciente sin cuenta.",
    external_patient_country_mismatch_or_unset: "El documento corresponde a otro país o requiere confirmación del titular.",
    external_patient_registered_account_required: "El documento pertenece a una cuenta existente. Seleccionalo del padrón.",
    external_patient_cpf_required: "Para Brasil es obligatorio un CPF válido.",
    missing_patient_identification: "Falta DNI o CUIL del paciente.",
    no_medication: "Agregá al menos un medicamento antes de emitir.",
    already_issued: "Esta receta ya fue emitida.",
    prescription_country_required: "Definí el país de atención antes de emitir.",
    doctor_country_mismatch: "Matrícula o país no coinciden con la jurisdicción de la receta.",
    patient_country_required_or_mismatched: "Confirmá el país clínico del paciente antes de emitir.",
    br_requires_memed_provider: "En Brasil, emití desde el receituário digital con firma ICP-Brasil.",
    ar_production_homologation_required: "Emisión AR oficial deshabilitada hasta homologación. El borrador queda guardado.",
    digital_signature_required: "No hay certificado digital disponible para firmar esta receta.",
    digital_signature_failed: "Falló la firma digital. La receta no se considera emitida.",
    farmalink_registration_required: "Farmalink no confirmó el registro. Verificá el estado con soporte.",
    farmalink_missing_config: "Falta completar la configuración de Farmalink. Contactá a soporte.",
    farmalink_codes_missing: "Faltan códigos válidos de Farmalink (codProducto y codDroga) para esta presentación de Argentina. Revisá la presentación o consultá a soporte.",
    farmalink_mapping_failed: "No pudimos preparar los datos para Farmalink.",
    farmalink_registration_failed: "Farmalink no registró la receta.",
    farmalink_rejected: "Farmalink rechazó la receta. Consultá a soporte antes de volver a emitirla.",
    farmalink_pending_reconciliation: "Farmalink puede haber recibido la receta. No reemitas hasta verificar con soporte.",
    farmalink_idempotency_unavailable: "No se pudo verificar si ya existe un alta en Farmalink. No reemitas hasta verificar con soporte.",
    pdf_generation_failed: "Receta guardada, pero falló la generación del PDF.",
    update_failed: "Receta generada, pero no se marcó como emitida.",
    idempotency_key_payload_mismatch: "Hubo cambios desde el intento anterior. Reintentá guardar.",
    audit_log_failed: "No se registró la auditoría legal. La receta quedó en borrador; reintentá.",
    internal_error:
      phase === "issue"
        ? "Receta guardada, pero falló la emisión. Reintentá desde recetas."
        : "No pudimos guardar la receta.",
    OFFICIAL_LICENSE_VERIFICATION_REQUIRED:
      "No se pudo confirmar una verificación oficial vigente de tu matrícula en ReFePS. Revisá tu perfil médico o solicitá verificación a administración.",
  };

  const messagesPt: Record<string, string> = {
    doctor_profile_required: "Seu perfil médico não está completo para emitir receitas.",
    forbidden_patient_access: "Você não tem acesso ao paciente selecionado.",
    missing_license_number: "Falta seu registro profissional no perfil.",
    missing_refeps_id: "Falta seu identificador REFEPS no perfil.",
    invalid_demo_refeps: "Seu perfil registra um REFEPS DEMO. Atualize para emitir.",
    missing_professional_address: "Falta seu endereço profissional no perfil.",
    missing_doctor_signature: "Envie sua assinatura no Perfil Médico antes de emitir.",
    missing_doctor_stamp: "Envie seu carimbo no Perfil Médico antes de emitir.",
    doctor_signature_asset_unavailable: "Assinatura indisponível. Envie novamente no Perfil Médico.",
    doctor_stamp_asset_unavailable: "Carimbo indisponível. Envie novamente no Perfil Médico.",
    prescriber_validation_required: "Sua validação profissional ainda não permite emitir receitas.",
    prescription_country_mismatch: "Médico, paciente e receita devem ser do mesmo país.",
    prescription_doctor_country_required: "O perfil médico não tem país de registro válido.",
    external_patient_care_country_confirmation_required: "Confirme o país de atendimento do paciente.",
    external_patient_country_mismatch_or_unset: "Documento de outro país ou pendente de confirmação pelo titular.",
    external_patient_registered_account_required: "Documento pertence a uma conta existente. Selecione no cadastro.",
    external_patient_cpf_required: "Para o Brasil é obrigatório informar CPF válido.",
    missing_patient_identification: "Falta documento do paciente.",
    no_medication: "Adicione ao menos um medicamento antes de emitir.",
    already_issued: "Esta receita já foi emitida.",
    prescription_country_required: "Defina o país de atendimento antes de emitir.",
    doctor_country_mismatch: "Registro ou país divergem da jurisdição da receita.",
    patient_country_required_or_mismatched: "Confirme o país clínico do paciente antes de emitir.",
    br_requires_memed_provider: "No Brasil, emita pelo receituário digital com assinatura ICP-Brasil.",
    ar_production_homologation_required: "Emissão oficial AR desativada até homologação. Rascunho salvo.",
    digital_signature_required: "Sem certificado digital disponível para assinar.",
    digital_signature_failed: "Falha na assinatura digital. Receita não emitida.",
    farmalink_registration_required: "A Farmalink não confirmou o registro. Confira a situação com o suporte.",
    farmalink_missing_config: "Falta configurar a Farmalink. Entre em contato com o suporte.",
    farmalink_codes_missing: "Faltam códigos válidos da Farmalink (codProducto e codDroga) para esta apresentação da Argentina. Confira a apresentação ou consulte o suporte.",
    farmalink_mapping_failed: "Falha ao preparar dados para Farmalink.",
    farmalink_registration_failed: "Farmalink não registrou a receita.",
    farmalink_rejected: "Farmalink rejeitou a receita. Consulte o suporte antes de emitir novamente.",
    farmalink_pending_reconciliation: "Farmalink pode ter recebido a receita. Não reemita sem verificar.",
    farmalink_idempotency_unavailable: "Não foi possível verificar se já existe registro na Farmalink. Não reemita sem verificar.",
    pdf_generation_failed: "Receita salva, mas falhou ao gerar PDF.",
    update_failed: "Receita gerada, mas não marcada como emitida.",
    idempotency_key_payload_mismatch: "Houve alterações desde a tentativa anterior. Salve novamente.",
    audit_log_failed: "Falha na auditoria legal. Ficou em rascunho; tente novamente.",
    internal_error:
      phase === "issue"
        ? "Receita salva, mas falhou a emissão. Tente novamente."
        : "Não foi possível salvar a receita.",
    OFFICIAL_LICENSE_VERIFICATION_REQUIRED:
      "Não foi possível confirmar uma verificação oficial vigente do seu registro profissional. Revise seu perfil médico.",
  };

  const messages = isPt ? messagesPt : messagesEs;
  const detailErrorCode =
    typeof error.details?.errorCode === "string" ? error.details.errorCode : undefined;
  const resolvedCode = detailErrorCode ?? error.code ?? "";
  const missingList = Array.isArray(error.details?.missingFields)
    ? error.details.missingFields.filter((item): item is string => typeof item === "string")
    : Array.isArray(error.details?.missing)
      ? error.details.missing.filter((item): item is string => typeof item === "string")
      : [];
  const detailText =
    typeof error.details?.detail === "string"
      ? error.details.detail
      : missingList.length > 0
        ? missingList.join(", ")
        : undefined;
  const base = messages[resolvedCode] ?? messages[error.message] ?? error.message;
  if (
    (resolvedCode === "farmalink_mapping_failed" ||
      resolvedCode === "farmalink_missing_config" ||
      resolvedCode === "farmalink_rejected") &&
    detailText
  ) {
    return base.includes(detailText) ? base : `${base} (${detailText})`;
  }
  return base;
}

function resolveActionablePrescriptionError(
  error: unknown,
  phase: "save" | "issue",
  isPt: boolean,
  copy: ModalCopy,
): ActionablePrescriptionError {
  const baseMsg = prescriptionErrorMessage(error, phase, isPt);
  const fullMessage =
    phase === "issue" ? `${copy.errors.draftSavedRetryPrefix}${baseMsg}` : baseMsg;

  if (!(error instanceof ApiError)) {
    return {
      message: fullMessage,
      action: phase === "issue" ? { kind: "retry", label: copy.errorActions.retryIssue } : undefined,
      allowRetry: phase === "issue",
    };
  }

  const detailErrorCode =
    typeof error.details?.errorCode === "string" ? error.details.errorCode : undefined;
  const code = String(detailErrorCode ?? error.code ?? error.message ?? "").trim();
  const inlineFields = resolveInlineIdentityFieldsFromError(code, error.details);
  if (inlineFields.length > 0) {
    return {
      message: fullMessage,
      inlineFields,
      allowRetry: false,
    };
  }

  if (
    [
      "missing_doctor_signature",
      "missing_doctor_stamp",
      "doctor_signature_asset_unavailable",
      "doctor_stamp_asset_unavailable",
      "missing_license_number",
      "OFFICIAL_LICENSE_VERIFICATION_REQUIRED",
      "prescriber_validation_required",
      "doctor_profile_required",
      "doctor_country_mismatch",
      "prescription_doctor_country_required",
      "digital_signature_required",
      "digital_signature_failed",
    ].includes(code)
  ) {
    return {
      message: fullMessage,
      action: { kind: "link", label: copy.errorActions.openProfileSignature, href: "/doctors/profile" },
      allowRetry: phase === "issue",
    };
  }

  if (
    [
      "patient_country_required_or_mismatched",
      "patient_identity_consent_required",
      "forbidden_patient_access",
      "external_patient_care_country_confirmation_required",
      "external_patient_country_mismatch_or_unset",
      "external_patient_registered_account_required",
      "external_patient_cpf_required",
    ].includes(code)
  ) {
    return {
      message: fullMessage,
      action: { kind: "focus", label: copy.errorActions.reviewPatient, target: "patient" },
      allowRetry: false,
    };
  }

  if (code === "no_medication" || code === "farmalink_codes_missing") {
    return {
      message: fullMessage,
      action: { kind: "focus", label: copy.errorActions.focusMedication, target: "medication" },
      allowRetry: false,
    };
  }

  if (
    code === "farmalink_pending_reconciliation" ||
    code === "farmalink_idempotency_unavailable" ||
    code === "farmalink_rejected" ||
    code === "farmalink_registration_failed" ||
    code === "farmalink_registration_required"
  ) {
    return {
      message: baseMsg,
      blockResubmission: true,
      allowRetry: false,
    };
  }

  return {
    message: fullMessage,
    action: phase === "issue" ? { kind: "retry", label: copy.errorActions.retryIssue } : undefined,
    allowRetry: phase === "issue",
  };
}

function unwrapCareGuideResponse(payload: unknown): CareGuideResponse | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const data = record.success === true && record.data && typeof record.data === "object"
    ? record.data
    : payload;

  if (!data || typeof data !== "object") return null;
  return data as CareGuideResponse;
}

export function PrescriptionCreateModal({
  patientId,
  doctorCareCountry,
  locale: propLocale,
  patientIdentity,
  allowEventualPatientCreation = false,
  initialQuickPatientMode = "registered",
  eventualPatients = [],
  onEventualPatientCreated,
  onPatientSelected,
  onClose,
  onSaved,
  addPrescription,
  updatePrescription,
  editingPrescription,
  renewalPrefill,
  issuePrescription,
  submitLabel,
}: PrescriptionCreateModalProps) {
  const [uiLocale, setUiLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setUiLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const isPt = uiLocale === "pt";
  const copy = MODAL_COPY[isPt ? "pt" : "es"];
  const catalogCountry: "AR" | "BR" = doctorCareCountry === "BR" ? "BR" : "AR";
  const countryLabel = doctorCareCountry === "BR" ? "Brasil" : "Argentina";
  const isEditing = !!editingPrescription;
  const { patients: platformPatients, loading: availablePatientsLoading } = useRealPatients();
  const availablePatients = mergePrescriptionPatients(platformPatients, eventualPatients);
  const [selectedPatientId, setSelectedPatientId] = useState<UUID | null>(
    initialQuickPatientMode === "external" && !isEditing ? null : (patientId ?? null),
  );
  const [patientSearch, setPatientSearch] = useState("");
  const [quickPatientMode, setQuickPatientMode] = useState<"registered" | "external">(
    isEditing ? "registered" : initialQuickPatientMode,
  );
  const activePatientId = quickPatientMode === "registered"
    ? patientId ?? selectedPatientId ?? undefined
    : undefined;
  const isBrEventualMemedHandoff = Boolean(
    allowEventualPatientCreation &&
      !isEditing &&
      !activePatientId &&
      quickPatientMode === "external" &&
      doctorCareCountry === "BR" &&
      onEventualPatientCreated,
  );
  const filteredQuickPatients = availablePatients
    .filter((patient) => matchesSelectablePatientSearch(patient, patientSearch))
    .slice(0, 12);
  const chosenPatient = availablePatients.find((patient) => patient.id === activePatientId);

  useEffect(() => {
    if (patientId) {
      setSelectedPatientId(patientId);
      setQuickPatientMode("registered");
    }
  }, [patientId]);

  const editingRec = editingPrescription as unknown as Record<string, unknown> | null | undefined;
  const editingItems = Array.isArray(editingRec?.items)
    ? (editingRec?.items as Array<Record<string, unknown>>)
    : [];
  const initialMedName =
    (typeof editingRec?.medication_name === "string" ? editingRec.medication_name : undefined) ??
    (typeof editingItems[0]?.genericName === "string" ? String(editingItems[0].genericName) : undefined) ??
    renewalPrefill?.medicationName ??
    "";
  const initialDosage =
    (typeof editingRec?.dosage === "string" ? editingRec.dosage : undefined) ??
    (typeof editingItems[0]?.dosage === "string" ? String(editingItems[0].dosage) : undefined) ??
    renewalPrefill?.dosage ??
    "";
  const initialFrequency =
    (typeof editingRec?.frequency === "string" ? editingRec.frequency : undefined) ??
    (typeof editingItems[0]?.presentation === "string" ? String(editingItems[0].presentation) : undefined) ??
    renewalPrefill?.frequency ??
    "";
  const initialDuration =
    (typeof editingRec?.duration === "string" ? editingRec.duration : undefined) ??
    renewalPrefill?.duration ??
    "";
  const initialInstructions =
    (typeof editingRec?.instructions === "string" ? editingRec.instructions : undefined) ??
    (typeof editingItems[0]?.instructions === "string" ? String(editingItems[0].instructions) : undefined) ??
    renewalPrefill?.instructions ??
    "";
  const initialDiagnosis =
    (typeof editingRec?.diagnosis === "string" ? editingRec.diagnosis : undefined) ??
    (typeof editingRec?.diagnosisCie10 === "string" ? editingRec.diagnosisCie10 : undefined) ??
    renewalPrefill?.diagnosis ??
    "";
  const initialStatus =
    typeof editingRec?.status === "string" &&
    ["activa", "completada", "cancelada", "pausada"].includes(editingRec.status)
      ? (editingRec.status as Prescription["status"])
      : ("activa" as Prescription["status"]);

  const [form, setForm] = useState({
    patient_name: "",
    patient_document: "",
    patient_address: "",
    patient_contact: "",
    patient_birth_date: "",
    patient_gender: "",
    medication_name: initialMedName,
    dosage: initialDosage,
    frequency: initialFrequency,
    duration: initialDuration,
    instructions: initialInstructions,
    diagnosis: initialDiagnosis,
    notes: editingPrescription?.notes ?? "",
    side_effects_warning: (typeof editingRec?.side_effects_warning === "string" ? editingRec.side_effects_warning : ""),
    status: initialStatus,
    start_date: typeof editingRec?.start_date === "string"
      ? editingRec.start_date.split("T")[0]
      : TODAY,
    end_date: typeof editingRec?.end_date === "string" ? editingRec.end_date.split("T")[0] : "",
    care_guide_tips: (typeof editingRec?.care_guide_tips === "string" ? editingRec.care_guide_tips : ""),
    care_guide_forgotten: (typeof editingRec?.care_guide_forgotten === "string" ? editingRec.care_guide_forgotten : ""),
    care_guide_warnings: (typeof editingRec?.care_guide_warnings === "string" ? editingRec.care_guide_warnings : ""),
    care_guide_lifestyle: (typeof editingRec?.care_guide_lifestyle === "string" ? editingRec.care_guide_lifestyle : ""),
  });

  useEffect(() => {
    if (patientIdentity?.identityStatus !== 'verified_renaper') return;
    setForm(current => ({
      ...current,
      patient_name: patientIdentity.fullName || current.patient_name,
      patient_document: patientIdentity.dni || current.patient_document,
      patient_birth_date: patientIdentity.birthDate || current.patient_birth_date,
      patient_gender: patientIdentity.gender || current.patient_gender,
    }));
  }, [patientIdentity]);

  const [patientCountryConfirmed, setPatientCountryConfirmed] = useState(false);
  const [patientConsentDeclared, setPatientConsentDeclared] = useState(false);
  const [renaperLookupStatus, setRenaperLookupStatus] = useState<
    "idle" | "loading" | "matched" | "fallback" | "error"
  >("idle");
  const [renaperPreview, setRenaperPreview] = useState<EventualRenaperPreviewData | null>(null);
  const [renaperConfirmed, setRenaperConfirmed] = useState(false);
  const [renaperManualOverride, setRenaperManualOverride] = useState(false);
  const [renaperLookupError, setRenaperLookupError] = useState<string | null>(null);
  const lastRenaperLookupKeyRef = useRef<string>("");
  const renaperAbortRef = useRef<AbortController | null>(null);
  const editingVademecumRef =
    editingPrescription && "vademecum_ref" in editingPrescription
      ? (editingPrescription.vademecum_ref ?? null)
      : null;
  const [drugItems, setDrugItems] = useState<DrugChipItem[]>([
    {
      id: "primary-drug",
      name: initialMedName,
      dosage: initialDosage,
      frequency: initialFrequency,
      duration: initialDuration,
      instructions: initialInstructions,
      ...(editingVademecumRef
        ? {
            catalogItemId: editingVademecumRef.catalog_item_id ?? undefined,
            catalogCountry: editingVademecumRef.country,
            catalogVersion: editingVademecumRef.catalog_version,
            saleCondition: editingVademecumRef.sale_condition ?? undefined,
            presentation: editingVademecumRef.presentation ?? undefined,
            commercialName: editingVademecumRef.commercial_name ?? undefined,
            laboratory: editingVademecumRef.laboratory ?? undefined,
            farmalinkCodProducto: editingVademecumRef.farmalink_cod_producto ?? undefined,
            atcCode: editingVademecumRef.atc_code ?? undefined,
            isCustomEntry: editingVademecumRef.free_text_exception,
          }
        : {}),
    },
  ]);
  const [issuedConfirmation, setIssuedConfirmation] = useState<IssuedConfirmationState | null>(null);
  const [cuirCopied, setCuirCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const patientSectionRef = useRef<HTMLElement | null>(null);
  const medicationSectionRef = useRef<HTMLDivElement | null>(null);
  const diagnosisInputRef = useRef<HTMLInputElement | null>(null);
  const [diagnosisFieldError, setDiagnosisFieldError] = useState(false);
  const createKey = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `rx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const [idempotencyKey, setIdempotencyKey] = useState(createKey);
  const [savedDraftId, setSavedDraftId] = useState<UUID | null>(
    (editingPrescription?.id as UUID | undefined) ?? null,
  );
  const initialDraftPatientId: UUID | null =
    (typeof editingRec?.patient_id === "string" ? (editingRec.patient_id as UUID) : null) ??
    (editingPrescription &&
      "patient" in editingPrescription &&
      typeof editingPrescription.patient?.patientId === "string"
        ? (editingPrescription.patient.patientId as UUID)
        : null) ??
    patientId ??
    null;
  const [savedDraftPatientId, setSavedDraftPatientId] = useState<UUID | null>(initialDraftPatientId);
  const [inlineIdentityValues, setInlineIdentityValues] = useState<Record<string, string>>({});
  const [inlineIdentityError, setInlineIdentityError] = useState<string | null>(null);
  const [savingInlineIdentity, setSavingInlineIdentity] = useState(false);
  const refreshIdempotencyKeyIfUnsaved = () => {
    if (!isEditing && !savedDraftId) {
      setIdempotencyKey(createKey());
    }
  };
  const [generatingGuide, setGeneratingGuide] = useState(false);
  const [templates, setTemplates] = useState<PrescriptionTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [showGuideSection, setShowGuideSection] = useState(
    isEditing &&
      Boolean(
        (typeof editingRec?.care_guide_tips === "string" && editingRec.care_guide_tips) ||
          (typeof editingRec?.care_guide_forgotten === "string" && editingRec.care_guide_forgotten) ||
          (typeof editingRec?.care_guide_warnings === "string" && editingRec.care_guide_warnings) ||
          (typeof editingRec?.care_guide_lifestyle === "string" && editingRec.care_guide_lifestyle),
      ),
  );
  const [actionableError, setActionableError] = useState<ActionablePrescriptionError | null>(null);
  const setError = (
    message: string | null,
    action?: ActionablePrescriptionError["action"],
    allowRetry?: boolean,
  ) => {
    if (!message) {
      setActionableError(null);
      return;
    }
    setActionableError({ message, action, allowRetry });
  };
  const focusErrorTarget = (target: "patient" | "medication" | "diagnosis") => {
    if (target === "patient") {
      patientSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (target === "medication") {
      medicationSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (target === "diagnosis") {
      diagnosisInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      diagnosisInputRef.current?.focus();
    }
  };
  const requiresStrictValidation = requiresStrictPrescriptionValidation(form.medication_name);
  const normalizedPatientDocument = form.patient_document.replace(/\D/g, "");
  const eventualPatientDocumentValid = doctorCareCountry === "BR"
    ? validCpf(normalizedPatientDocument)
    : /^\d{7,8}$/.test(normalizedPatientDocument);
  const externalPatientDni = doctorCareCountry === 'BR' ? ''
    : normalizedPatientDocument.length === 11 ? '' : normalizedPatientDocument || form.patient_document.trim();
  const externalPatientCuil = doctorCareCountry === 'AR' && normalizedPatientDocument.length === 11
    ? normalizedPatientDocument : '';
  const externalPatientCpf = doctorCareCountry === 'BR' ? normalizedPatientDocument : '';
  const normalizedPatientContact = form.patient_contact.trim();
  const externalPatientEmail = normalizedPatientContact.includes("@")
    ? normalizedPatientContact
    : undefined;
  const externalPatientPhone =
    normalizedPatientContact && !normalizedPatientContact.includes("@")
      ? normalizedPatientContact
      : undefined;

  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      refreshIdempotencyKeyIfUnsaved();
      if (key === "diagnosis") setDiagnosisFieldError(false);
      setForm((prev) => ({ ...prev, [key]: e.target.value }));
    };

  const handleDrugItemsChange = (nextItems: DrugChipItem[]) => {
    refreshIdempotencyKeyIfUnsaved();
    setDrugItems(nextItems);
    const named = nextItems.filter((item) => item.name.trim().length > 0);
    const primary = named[0] ?? nextItems[0];
    const combinedMedicationName =
      named.length > 1
        ? named.map((item) => item.name.trim()).join(" + ")
        : (primary?.name ?? "");
    const combinedInstructions =
      named.length > 1
        ? named
            .map((item) =>
              [item.name.trim(), item.dosage.trim(), item.frequency.trim(), item.duration.trim(), item.instructions.trim()]
                .filter(Boolean)
                .join(" · "),
            )
            .join("\n")
        : (primary?.instructions ?? "");
    setForm((prev) => ({
      ...prev,
      medication_name: combinedMedicationName,
      dosage: primary?.dosage ?? "",
      frequency: primary?.frequency ?? "",
      duration: primary?.duration ?? "",
      instructions: combinedInstructions,
    }));
  };

  const handlePatientDocumentChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const digits = event.target.value.replace(/\D/g, '').slice(0, doctorCareCountry === 'BR' ? 11 : 8);
    const formatted = doctorCareCountry === 'BR'
      ? digits.replace(/^(\d{3})(\d)/, '$1.$2')
        .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
        .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
      : digits;
    if (doctorCareCountry === 'AR') {
      setRenaperConfirmed(false);
      setRenaperPreview(null);
      setRenaperLookupStatus("idle");
      setRenaperManualOverride(false);
      setRenaperLookupError(null);
      lastRenaperLookupKeyRef.current = "";
    }
    setForm((current) => ({ ...current, patient_document: formatted }));
  };

  const runEventualRenaperLookup = async (dniDigits: string, genderValue: string) => {
    if (doctorCareCountry !== "AR" || !/^\d{7,8}$/.test(dniDigits) || !genderValue) return;
    renaperAbortRef.current?.abort();
    const controller = new AbortController();
    renaperAbortRef.current = controller;

    setRenaperLookupStatus("loading");
    setRenaperLookupError(null);
    setRenaperConfirmed(false);
    setRenaperManualOverride(false);

    try {
      const response = await fetch("/api/doctors/patients/eventual/renaper-lookup", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dni: dniDigits, gender: genderValue }),
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (response.status === 429) {
        setRenaperPreview({
          matched: false,
          fallbackToManual: true,
          identityStatus: "unverified",
          reason: "rate_limited",
        });
        setRenaperLookupStatus("fallback");
        setRenaperLookupError(copy.renaperEventual.fallbackRateLimited);
        return;
      }

      const json = (await response.json().catch(() => null)) as ApiEnvelope<EventualRenaperPreviewData> | null;
      if (!response.ok || !json?.success || !json.data) {
        setRenaperPreview({
          matched: false,
          fallbackToManual: true,
          identityStatus: "unverified",
          reason: "service_unavailable",
        });
        setRenaperLookupStatus("fallback");
        setRenaperLookupError(copy.renaperEventual.fallbackUnavailable);
        return;
      }

      const data = json.data;
      setRenaperPreview(data);

      if (data.matched && data.officialFullName) {
        setRenaperLookupStatus("matched");
        setForm((current) => ({
          ...current,
          patient_name: data.officialFullName || current.patient_name,
          patient_birth_date: data.birthDate || current.patient_birth_date,
          patient_gender: data.gender || current.patient_gender,
        }));
      } else {
        setRenaperLookupStatus("fallback");
        setRenaperLookupError(
          data.reason === "document_mismatch"
            ? copy.renaperEventual.fallbackMismatch
            : data.reason === "not_found"
              ? copy.renaperEventual.fallbackNotFound
              : copy.renaperEventual.fallbackUnavailable,
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setRenaperPreview({
        matched: false,
        fallbackToManual: true,
        identityStatus: "unverified",
        reason: "service_unavailable",
      });
      setRenaperLookupStatus("fallback");
      setRenaperLookupError(copy.renaperEventual.fallbackUnavailable);
    }
  };

  useEffect(() => {
    const isArEventualMode =
      allowEventualPatientCreation &&
      !isEditing &&
      quickPatientMode === "external" &&
      doctorCareCountry === "AR";
    if (!isArEventualMode) return;
    if (!/^\d{7,8}$/.test(normalizedPatientDocument) || !form.patient_gender) return;

    const lookupKey = `${normalizedPatientDocument}:${form.patient_gender}`;
    if (lastRenaperLookupKeyRef.current === lookupKey) return;

    const timer = window.setTimeout(() => {
      lastRenaperLookupKeyRef.current = lookupKey;
      void runEventualRenaperLookup(normalizedPatientDocument, form.patient_gender);
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allowEventualPatientCreation,
    isEditing,
    quickPatientMode,
    doctorCareCountry,
    normalizedPatientDocument,
    form.patient_gender,
  ]);

  useEffect(() => {
    return () => {
      renaperAbortRef.current?.abort();
    };
  }, []);

  const loadTemplates = async () => {
    setTemplatesLoading(true);
    try {
      const response = await fetch("/api/doctors/prescription-templates", {
        credentials: "include",
      });
      if (!response.ok) return;

      const json = (await response.json()) as ApiEnvelope<PrescriptionTemplate[]>;
      if (json.success && Array.isArray(json.data)) {
        setTemplates(json.data);
      }
    } finally {
      setTemplatesLoading(false);
    }
  };

  useEffect(() => {
    void loadTemplates();
  }, []);

  const applyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const template = templates.find((item) => item.id === templateId);
    if (!template) return;

    setDrugItems([
      {
        id: `template-${template.id}`,
        name: template.medication_name,
        dosage: template.dosage ?? "",
        frequency: template.frequency ?? "",
        duration: template.duration ?? "",
        instructions: template.instructions ?? "",
      },
    ]);
    setForm((prev) => ({
      ...prev,
      medication_name: template.medication_name,
      dosage: template.dosage ?? "",
      frequency: template.frequency ?? "",
      duration: template.duration ?? "",
      instructions: template.instructions ?? "",
      diagnosis: template.diagnosis ?? "",
      notes: template.notes ?? "",
      side_effects_warning: template.side_effects_warning ?? "",
      care_guide_tips: template.care_guide_tips ?? "",
      care_guide_forgotten: template.care_guide_forgotten ?? "",
      care_guide_warnings: template.care_guide_warnings ?? "",
      care_guide_lifestyle: template.care_guide_lifestyle ?? "",
    }));
    setShowGuideSection(
      Boolean(
        template.care_guide_tips ||
          template.care_guide_forgotten ||
          template.care_guide_warnings ||
          template.care_guide_lifestyle,
      ),
    );
  };

  const handleSaveTemplate = async () => {
    if (!form.medication_name.trim()) {
      setError(copy.errors.templateMedicationRequired);
      return;
    }
    if (templates.length >= 12) {
      setError(copy.errors.templateLimit);
      return;
    }

    const name = window.prompt(copy.saveTemplatePrompt, form.medication_name.trim());
    if (!name?.trim()) return;

    setSavingTemplate(true);
    setError(null);
    try {
      const response = await fetch("/api/doctors/prescription-templates", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          medication_name: form.medication_name,
          dosage: form.dosage,
          frequency: form.frequency,
          duration: form.duration,
          instructions: form.instructions,
          diagnosis: form.diagnosis,
          notes: form.notes,
          side_effects_warning: form.side_effects_warning,
          care_guide_tips: form.care_guide_tips,
          care_guide_forgotten: form.care_guide_forgotten,
          care_guide_warnings: form.care_guide_warnings,
          care_guide_lifestyle: form.care_guide_lifestyle,
        }),
      });

      const json = (await response.json().catch(() => null)) as ApiEnvelope<PrescriptionTemplate> | null;
      if (!response.ok || !json?.success || !json.data) {
        const message = json?.error?.message ?? copy.errors.templateSaveFailed;
        throw new Error(message);
      }

      setTemplates((prev) => [json.data as PrescriptionTemplate, ...prev]);
      setSelectedTemplateId(json.data.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.errors.templateSaveFailed);
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async () => {
    if (!selectedTemplateId) return;
    const template = templates.find((item) => item.id === selectedTemplateId);
    if (!template) return;
    if (!window.confirm(copy.deleteTemplateConfirm(template.name))) return;

    const response = await fetch(`/api/doctors/prescription-templates/${selectedTemplateId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!response.ok) {
      setError(copy.errors.templateDeleteFailed);
      return;
    }

    setTemplates((prev) => prev.filter((item) => item.id !== selectedTemplateId));
    setSelectedTemplateId("");
  };

  const handleSuggestCareGuide = async () => {
    if (!form.medication_name.trim()) {
      setError(copy.errors.guideMedicationRequired);
      return;
    }

    setGeneratingGuide(true);
    setError(null);
    try {
      const response = await fetch("/api/doctors/prescriptions/suggest-care-guide", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicationName: form.medication_name,
          dosage: form.dosage,
          frequency: form.frequency,
          duration: form.duration,
          instructions: form.instructions,
          diagnosis: form.diagnosis,
          patientName: form.patient_name || undefined,
        }),
      });

      if (!response.ok) throw new Error("suggestion_unavailable");

      const data = unwrapCareGuideResponse(await response.json());
      if (!data) throw new Error("invalid_suggestion_response");

      setForm((prev) => ({
        ...prev,
        care_guide_tips: data.consejosToma ?? "",
        care_guide_forgotten: data.queHacerAnteOlvidos ?? "",
        care_guide_warnings: data.efectosEsperados ?? "",
        care_guide_lifestyle: data.recomendacionesClinicas ?? "",
      }));
      setShowGuideSection(true);
    } catch {
      setForm((prev) => ({
        ...prev,
        ...buildDefaultPatientInstructions(form, isPt),
      }));
      setShowGuideSection(true);
    } finally {
      setGeneratingGuide(false);
    }
  };

  const submitPrescription = async () => {
    if (actionableError?.blockResubmission) return;
    setDiagnosisFieldError(false);
    if (!isBrEventualMemedHandoff && !form.medication_name.trim()) {
      setError(copy.errors.medicationRequired, {
        kind: "focus",
        label: copy.errorActions.focusMedication,
        target: "medication",
      });
      focusErrorTarget("medication");
      return;
    }
    if (!isBrEventualMemedHandoff && issuePrescription && !form.dosage.trim()) {
      setError(copy.errors.dosageRequired, {
        kind: "focus",
        label: copy.errorActions.focusMedication,
        target: "medication",
      });
      focusErrorTarget("medication");
      return;
    }
    if (!isBrEventualMemedHandoff && issuePrescription && !form.frequency.trim()) {
      setError(copy.errors.frequencyRequired, {
        kind: "focus",
        label: copy.errorActions.focusMedication,
        target: "medication",
      });
      focusErrorTarget("medication");
      return;
    }
    if (!isBrEventualMemedHandoff && issuePrescription && !form.diagnosis.trim()) {
      setDiagnosisFieldError(true);
      setError(copy.errors.diagnosisRequired, {
        kind: "focus",
        label: copy.errorActions.focusDiagnosis,
        target: "diagnosis",
      });
      focusErrorTarget("diagnosis");
      return;
    }
    if (!isBrEventualMemedHandoff && requiresStrictValidation && (!form.diagnosis.trim() || !form.dosage.trim())) {
      setDiagnosisFieldError(!form.diagnosis.trim());
      setError(copy.errors.strictValidationRequired, {
        kind: "focus",
        label: !form.diagnosis.trim() ? copy.errorActions.focusDiagnosis : copy.errorActions.focusMedication,
        target: !form.diagnosis.trim() ? "diagnosis" : "medication",
      });
      focusErrorTarget(!form.diagnosis.trim() ? "diagnosis" : "medication");
      return;
    }
    if (!activePatientId && quickPatientMode !== "external") {
      setError(copy.errors.patientRequired(allowEventualPatientCreation ? copy.tabNew : copy.tabExternal), {
        kind: "focus",
        label: copy.errorActions.reviewPatient,
        target: "patient",
      });
      focusErrorTarget("patient");
      return;
    }
    if (!activePatientId && quickPatientMode === "external") {
      if (allowEventualPatientCreation) {
        if (!doctorCareCountry || !patientCountryConfirmed) {
          setError(copy.errors.confirmCountryEventual);
          return;
        }
        if (
          doctorCareCountry === "AR" &&
          renaperLookupStatus === "matched" &&
          !renaperManualOverride &&
          !renaperConfirmed
        ) {
          setError(copy.renaperEventual.confirmRequiredError, {
            kind: "focus",
            label: copy.errorActions.reviewPatient,
            target: "patient",
          });
          focusErrorTarget("patient");
          return;
        }
        const eventualPatientError = validateEventualPatientDetails({
          fullName: form.patient_name,
          documentNumber: form.patient_document,
          birthDate: form.patient_birth_date,
          gender: form.patient_gender,
          contact: form.patient_contact,
          consentAccepted: patientConsentDeclared,
        }, doctorCareCountry);
        if (eventualPatientError) {
          setError(copy.errors.eventualValidation[eventualPatientError] ?? copy.errors.saveFallback);
          return;
        }
      } else {
        if (!doctorCareCountry || !patientCountryConfirmed) {
          setError(copy.errors.confirmCountryExternal);
          return;
        }
        if (!form.patient_name.trim()) {
          setError(copy.errors.nameRequired);
          return;
        }
        if (!form.patient_document.trim()) {
          setError(copy.errors.docRequired);
          return;
        }
      }
    }

    let keepDeliveryPanelOpen = false;
    let patientIdForPrescription = activePatientId;
    if (allowEventualPatientCreation && !isEditing && !patientIdForPrescription && quickPatientMode === "external") {
      setSaving(true);
      setError(null);
      try {
        const useManualFallback =
          doctorCareCountry === "AR" &&
          (renaperManualOverride || renaperLookupStatus === "fallback" || renaperLookupStatus === "error");
        const response = await fetch("/api/doctors/patients/eventual", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: form.patient_name.trim(),
            documentNumber: form.patient_document,
            birthDate: form.patient_birth_date,
            gender: form.patient_gender || undefined,
            contact: form.patient_contact.trim() || undefined,
            address: useManualFallback ? form.patient_address.trim() || undefined : undefined,
            manualFallback: useManualFallback || undefined,
            careCountryConfirmed: patientCountryConfirmed,
            consentAccepted: patientConsentDeclared,
          }),
        });
        const json = (await response.json().catch(() => null)) as ApiEnvelope<{ patientId: UUID; reused: boolean }> | null;
        if (!response.ok || !json?.success || !json.data?.patientId) {
          throw new Error(json?.error?.message ?? copy.errors.eventualCreateFailed);
        }
        patientIdForPrescription = json.data.patientId;
        setSavedDraftPatientId(json.data.patientId);
        setSelectedPatientId(json.data.patientId);
        setQuickPatientMode("registered");
        onPatientSelected?.(json.data.patientId);
        if (doctorCareCountry === "BR" && onEventualPatientCreated) {
          onEventualPatientCreated(json.data.patientId, form.patient_contact.trim());
          onSaved();
          onClose();
          return;
        }
      } catch (eventualPatientError) {
        const code = eventualPatientError instanceof Error ? eventualPatientError.message : "";
        setError(copy.errors.eventualSubmit[code] ?? (code || copy.errors.eventualCreateFailed));
        setSaving(false);
        return;
      }
    }

    setSaving(true);
    setError(null);

    const primaryDrugItem = drugItems.find((item) => item.name.trim().length > 0) ?? drugItems[0];
    const vademecumRef = buildVademecumReference(primaryDrugItem, catalogCountry) ?? null;

    const basePayload: Omit<Prescription, "id" | "created_at" | "updated_at" | "patient_id"> = {
      doctor_id: "" as UUID,
      medical_record_id: null,
      medication_name: form.medication_name.trim(),
      dosage: form.dosage.trim(),
      frequency: form.frequency.trim(),
      duration: form.duration.trim(),
      instructions: form.instructions.trim(),
      diagnosis: form.diagnosis.trim() || null,
      notes: form.notes.trim() || null,
      side_effects_warning: form.side_effects_warning.trim() || null,
      status: form.status,
      prescribed_date: form.start_date
        ? new Date(form.start_date).toISOString()
        : new Date().toISOString(),
      start_date: form.start_date
        ? new Date(form.start_date).toISOString()
        : new Date().toISOString(),
      end_date: form.end_date ? new Date(form.end_date).toISOString() : null,
      care_guide_tips: form.care_guide_tips.trim() || null,
      care_guide_forgotten: form.care_guide_forgotten.trim() || null,
      care_guide_warnings: form.care_guide_warnings.trim() || null,
      care_guide_lifestyle: form.care_guide_lifestyle.trim() || null,
      vademecum_ref: vademecumRef,
    };
    const payload: Omit<Prescription, "id" | "created_at" | "updated_at" | "patient_id"> & {
      patient_id?: UUID;
      idempotency_key?: string;
      external_patient?: ExternalPatientForm;
    } = patientIdForPrescription
      ? { ...basePayload, patient_id: patientIdForPrescription, idempotency_key: idempotencyKey }
      : {
          ...basePayload,
          idempotency_key: idempotencyKey,
          external_patient: {
            name: form.patient_name.trim(),
            dni: externalPatientDni || undefined,
            cuil: externalPatientCuil || undefined,
            cpf: externalPatientCpf || undefined,
            care_country: doctorCareCountry,
            care_country_confirmed: patientCountryConfirmed ? true : undefined,
            address: form.patient_address.trim() || undefined,
            email: externalPatientEmail,
            phone: externalPatientPhone,
            birth_date: form.patient_birth_date || undefined,
            gender: form.patient_gender || undefined,
          },
        };

    const handlePostIssueDelivery = (
      issuance:
        | void
        | {
            cuir: string;
            signedPdfUrl: string | null;
            vendorName?: string;
            farmalinkDispatchStatus?: string;
            farmalinkDispatchNote?: string;
          },
    ) => {
      if (issuance && (issuance.cuir || issuance.signedPdfUrl)) {
        const pdfUrl = issuance.signedPdfUrl
          ? new URL(issuance.signedPdfUrl, window.location.origin).toString()
          : null;
        const verifyUrl = issuance.cuir
          ? new URL(`/verify/${encodeURIComponent(issuance.cuir)}`, window.location.origin).toString()
          : null;
        setIssuedConfirmation({
          cuir: issuance.cuir,
          pdfUrl,
          verifyUrl,
          vendorName: issuance.vendorName,
          farmalinkDispatchStatus: issuance.farmalinkDispatchStatus,
          farmalinkDispatchNote: issuance.farmalinkDispatchNote,
          contact: form.patient_contact.trim(),
        });
        keepDeliveryPanelOpen = true;
      }
    };

    let phase: "save" | "issue" = "save";
    try {
      const targetDraftId = isEditing && editingPrescription
        ? (editingPrescription.id as UUID)
        : savedDraftId;

      if (targetDraftId) {
        if (patientIdForPrescription) {
          setSavedDraftPatientId(patientIdForPrescription);
        }
        await updatePrescription(targetDraftId, payload);
        const alreadyHasCuir = Boolean((editingPrescription as { cuir?: string } | null)?.cuir);
        if (issuePrescription && !alreadyHasCuir) {
          phase = "issue";
          const issuance = await issuePrescription(targetDraftId);
          handlePostIssueDelivery(issuance);
        }
      } else {
        const created = await addPrescription(payload);
        const createdId = created?.id as UUID | undefined;
        if (createdId) {
          setSavedDraftId(createdId);
        }
        if (created?.patient_id) {
          setSavedDraftPatientId(created.patient_id);
        } else if (patientIdForPrescription) {
          setSavedDraftPatientId(patientIdForPrescription);
        }
        if (issuePrescription) {
          if (!createdId) {
            throw new Error(copy.errors.issueCreatedFailed);
          }
          phase = "issue";
          const issuance = await issuePrescription(createdId);
          handlePostIssueDelivery(issuance);
        }
      }
      onSaved();
      if (!keepDeliveryPanelOpen) onClose();
    } catch (err) {
      if (phase === "issue") {
        onSaved();
      }
      const resolvedError = resolveActionablePrescriptionError(err, phase, isPt, copy);
      setActionableError(resolvedError);
      setInlineIdentityError(null);
      if (resolvedError.inlineFields?.length) {
        setInlineIdentityValues((prev) => {
          const next: Record<string, string> = {};
          for (const field of resolvedError.inlineFields ?? []) {
            next[field.key] = prev[field.key] ?? "";
          }
          return next;
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInlineIdentityAndContinue = async () => {
    const inlineFields = actionableError?.inlineFields ?? [];
    if (inlineFields.length === 0 || savingInlineIdentity || saving) return;

    const patientFields: Record<string, string> = {};
    const doctorFields: Record<string, string> = {};

    for (const descriptor of inlineFields) {
      const value = inlineIdentityValues[descriptor.key] ?? "";
      const validation = validateInlineIdentityFieldValue(descriptor, value, isPt);
      if (validation.ok === false) {
        setInlineIdentityError(validation.error);
        return;
      }
      if (descriptor.target === "patient") {
        patientFields[descriptor.field] = validation.normalized;
      } else {
        doctorFields[descriptor.field] = validation.normalized;
      }
    }

    const targetPatientId = savedDraftPatientId ?? activePatientId ?? null;
    if (Object.keys(patientFields).length > 0 && !targetPatientId) {
      setInlineIdentityError(copy.errorActions.inlineIdentityPatientRequired);
      return;
    }

    setSavingInlineIdentity(true);
    setInlineIdentityError(null);

    try {
      if (Object.keys(patientFields).length > 0 && targetPatientId) {
        const res = await fetch("/api/doctors/prescriptions/complete-identity", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target: "patient",
            patientId: targetPatientId,
            fields: patientFields,
          }),
        });
        const json = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null;
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message ?? copy.errorActions.inlineIdentitySaveFailed);
        }
      }

      if (Object.keys(doctorFields).length > 0) {
        const res = await fetch("/api/doctors/prescriptions/complete-identity", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target: "doctor",
            fields: doctorFields,
          }),
        });
        const json = (await res.json().catch(() => null)) as ApiEnvelope<unknown> | null;
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message ?? copy.errorActions.inlineIdentitySaveFailed);
        }
      }

      setInlineIdentityValues({});
      setActionableError(null);
      setSavingInlineIdentity(false);
      await submitPrescription();
    } catch (err) {
      setInlineIdentityError(
        err instanceof Error && err.message ? err.message : copy.errorActions.inlineIdentitySaveFailed,
      );
      setSavingInlineIdentity(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitPrescription();
  };

  const inputClass =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="sticky top-0 flex items-center justify-between rounded-t-3xl border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50">
              <Pill className="h-5 w-5 text-[#0284C7]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isEditing ? copy.headerEdit : copy.headerNew}
              </h2>
              <p className="text-xs text-slate-500">
                {isEditing ? (initialMedName || copy.subtitleEditFallback) : copy.subtitleNew}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {patientId && patientIdentity && (() => {
            const cuilDigits = (patientIdentity.cuil ?? '').replace(/\D/g, '');
            const displayCuil = cuilDigits.length === 11
              ? `${cuilDigits.slice(0, 2)}-******-${cuilDigits.slice(-1)}`
              : (patientIdentity.cuil || '—');
            const dniDigits = (patientIdentity.dni ?? '').replace(/\D/g, '');
            const displayDni = dniDigits.length >= 7
              ? `${'*'.repeat(dniDigits.length - 3)}${dniDigits.slice(-3)}`
              : (patientIdentity.dni || '—');
            return (
              <div className={`rounded-xl border p-3.5 text-xs ${patientIdentity.identityStatus === 'verified_renaper' ? 'border-sky-200 bg-sky-50 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
                <p className="font-semibold text-[#0284C7]">
                  {patientIdentity.identityStatus === 'verified_renaper'
                    ? copy.identityVerifiedTitle
                    : copy.identityDeclaredTitle}
                </p>
                <p className="mt-1 text-base font-extrabold text-slate-900">
                  {patientIdentity.fullName || copy.nameMissing}
                </p>
                <p className="mt-0.5 text-slate-700">
                  DNI {displayDni} · CUIL {displayCuil}
                </p>
                <p className="text-slate-600">
                  {copy.birthLabel}: {patientIdentity.birthDate || '—'} · {copy.genderLabel}: {patientIdentity.gender || '—'} · {copy.coverageLabel}: {patientIdentity.pucoCoverageName || copy.coverageMissing}
                </p>
              </div>
            );
          })()}

          {(!patientId || allowEventualPatientCreation) && !isEditing && (
            <section
              ref={patientSectionRef}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              aria-labelledby="prescription-patient-title"
            >
              <div className="mb-3">
                <h3 id="prescription-patient-title" className="text-sm font-bold text-slate-900">
                  {copy.whoIsRxTitle}
                </h3>
                <p className="mt-1 text-xs text-slate-500">{copy.whoIsRxSubtitle}</p>
              </div>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { refreshIdempotencyKeyIfUnsaved(); setQuickPatientMode("registered"); setError(null); }}
                  aria-pressed={quickPatientMode === "registered"}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition ${quickPatientMode === "registered" ? "border-[#0EA5E9] bg-[#0EA5E9] text-white" : "border-slate-200 bg-white text-slate-700 hover:border-sky-200"}`}
                >
                  {copy.tabRegistered}
                </button>
                <button
                  type="button"
                  onClick={() => { refreshIdempotencyKeyIfUnsaved(); setQuickPatientMode("external"); setSelectedPatientId(null); onPatientSelected?.(null); setError(null); }}
                  aria-pressed={quickPatientMode === "external"}
                  className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition ${quickPatientMode === "external" ? "border-[#0EA5E9] bg-[#0EA5E9] text-white" : "border-slate-200 bg-white text-slate-700 hover:border-sky-200"}`}
                >
                  {allowEventualPatientCreation ? copy.tabNew : copy.tabExternal}
                </button>
              </div>

              {quickPatientMode === "registered" && (
                <div className="space-y-3">
                  {activePatientId && chosenPatient ? (
                    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-[#0284C7]">
                          {copy.selectedPatientBadge}
                        </p>
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {getSelectablePatientDisplayName(chosenPatient)}
                        </p>
                        <p className="text-xs text-slate-600">
                          {chosenPatient.dni ? getSelectablePatientSecondaryLabel(chosenPatient) : copy.patientFromRoster}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setSelectedPatientId(null); onPatientSelected?.(null); }}
                        className="min-h-10 shrink-0 rounded-lg border border-sky-200 bg-white px-3 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                      >
                        {copy.changeLabel}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <input
                          type="search"
                          value={patientSearch}
                          onChange={(event) => setPatientSearch(event.target.value)}
                          placeholder={copy.patientSearchPlaceholder}
                          aria-label={copy.patientSearchAria}
                          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                        />
                      </div>
                      {availablePatientsLoading && availablePatients.length === 0 ? (
                        <div className="flex items-center gap-2 py-3 text-xs text-slate-500">
                          <Loader2 className="h-4 w-4 animate-spin text-[#0EA5E9]" />
                          {copy.loadingPatients}
                        </div>
                      ) : filteredQuickPatients.length > 0 ? (
                        <div className="max-h-44 space-y-1 overflow-y-auto overscroll-contain pr-1">
                          {filteredQuickPatients.map((patient) => {
                            const name = getSelectablePatientDisplayName(patient);
                            return (
                              <button
                                key={patient.id}
                                type="button"
                                onClick={() => { setSelectedPatientId(patient.id as UUID); onPatientSelected?.(patient.id as UUID); setError(null); }}
                                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-transparent bg-white px-3 py-2 text-left transition hover:border-sky-200 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200"
                              >
                                <span className="min-w-0 truncate text-sm font-medium text-slate-900">{name}</span>
                                <span className="shrink-0 text-[11px] text-slate-500">
                                  {patient.dni ? getSelectablePatientSecondaryLabel(patient) : copy.selectAction}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="rounded-lg bg-white px-3 py-3 text-xs text-slate-500">
                          {copy.noRosterMatches}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}

              {quickPatientMode === "external" && (
                allowEventualPatientCreation ? (
                  doctorCareCountry === "AR" ? (
                    <>
                      <div className="space-y-3">
                        <p className="text-xs leading-relaxed text-slate-600">
                          {copy.renaperEventual.lookupHint}
                        </p>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              DNI <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={form.patient_document}
                              onChange={handlePatientDocumentChange}
                              placeholder="Ej: 30123456"
                              autoComplete="off"
                              required
                              aria-invalid={normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid}
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                            {normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid && (
                              <p className="mt-1 text-[11px] text-red-600">{copy.dniInvalidError}</p>
                            )}
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              {copy.genderSelectLabel} <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={form.patient_gender}
                              onChange={(event) => {
                                setRenaperConfirmed(false);
                                setRenaperPreview(null);
                                setRenaperLookupStatus("idle");
                                setRenaperManualOverride(false);
                                setRenaperLookupError(null);
                                lastRenaperLookupKeyRef.current = "";
                                set("patient_gender")(event);
                              }}
                              required
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            >
                              <option value="">{copy.genderOptionEmpty}</option>
                              <option value="female">{copy.genderFemale}</option>
                              <option value="male">{copy.genderMale}</option>
                              <option value="other">{copy.genderOther}</option>
                            </select>
                          </div>
                        </div>

                        {eventualPatientDocumentValid && form.patient_gender && renaperLookupStatus !== "loading" && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                lastRenaperLookupKeyRef.current = `${normalizedPatientDocument}:${form.patient_gender}`;
                                void runEventualRenaperLookup(normalizedPatientDocument, form.patient_gender);
                              }}
                              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7] transition hover:bg-sky-50"
                            >
                              <Search className="h-3.5 w-3.5" />
                              {renaperLookupStatus === "idle"
                                ? copy.renaperEventual.lookupButton
                                : copy.renaperEventual.retryLookupAction}
                            </button>
                            {!renaperManualOverride && renaperLookupStatus === "matched" && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenaperManualOverride(true);
                                  setRenaperConfirmed(false);
                                }}
                                className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                              >
                                {copy.renaperEventual.switchManualAction}
                              </button>
                            )}
                          </div>
                        )}

                        {renaperLookupStatus === "loading" && (
                          <div
                            className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs font-medium text-[#0284C7]"
                            aria-live="polite"
                          >
                            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                            <span>{copy.renaperEventual.lookupLoading}</span>
                          </div>
                        )}

                        {renaperLookupStatus === "matched" && renaperPreview?.matched && !renaperManualOverride && (
                          <div
                            className="space-y-3 rounded-xl border-2 border-sky-300 bg-sky-50/80 p-4"
                            aria-live="polite"
                            data-testid="renaper-eventual-confirmation-card"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0284C7]">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                {copy.renaperEventual.verifiedBadge}
                              </span>
                              {renaperConfirmed && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {copy.renaperEventual.confirmCheckedLabel}
                                </span>
                              )}
                            </div>

                            <div>
                              <p
                                className="text-lg font-extrabold tracking-tight text-slate-900"
                                data-testid="renaper-official-full-name"
                              >
                                {renaperPreview.officialFullName}
                              </p>
                              <p className="mt-1 text-xs font-medium text-slate-700">
                                DNI {renaperPreview.maskedDni || "—"} · {copy.genderLabel}: {renaperPreview.sex || "—"}
                                {renaperPreview.birthDate ? ` · ${copy.birthLabel}: ${renaperPreview.birthDate}` : ""}
                                {renaperPreview.maskedCuil
                                  ? ` · ${copy.renaperEventual.maskedCuilLabel}: ${renaperPreview.maskedCuil}`
                                  : ""}
                              </p>
                              <p
                                className="mt-1 text-xs text-slate-700"
                                data-testid="renaper-masked-address"
                              >
                                <span className="font-semibold">{copy.renaperEventual.maskedAddressLabel}:</span>{" "}
                                {renaperPreview.maskedAddress || copy.renaperEventual.maskedAddressUnavailable}
                              </p>
                              {renaperPreview.coverageName && (
                                <p className="mt-0.5 text-xs text-slate-600">
                                  <span className="font-semibold">{copy.coverageLabel}:</span>{" "}
                                  {renaperPreview.coverageName}
                                </p>
                              )}
                            </div>

                            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-sky-200 bg-white p-3 text-xs font-semibold leading-relaxed text-slate-900">
                              <input
                                type="checkbox"
                                checked={renaperConfirmed}
                                onChange={(event) => {
                                  setRenaperConfirmed(event.target.checked);
                                  if (event.target.checked) setError(null);
                                }}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                              />
                              <span>{copy.renaperEventual.confirmPrompt}</span>
                            </label>
                          </div>
                        )}

                        {(renaperManualOverride || renaperLookupStatus === "fallback" || renaperLookupStatus === "error") && (
                          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                              <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                              <span>{copy.renaperEventual.unverifiedBadge}</span>
                            </div>
                            {renaperLookupError && (
                              <p className="text-xs leading-relaxed text-amber-900">{renaperLookupError}</p>
                            )}
                            <div>
                              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                                {copy.fullNameLabel} <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="text"
                                value={form.patient_name}
                                onChange={set("patient_name")}
                                placeholder={copy.fullNamePlaceholder}
                                autoComplete="name"
                                required
                                maxLength={200}
                                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                              />
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div>
                                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                                  {copy.birthDateLabel} <span className="text-red-500">*</span>
                                </label>
                                <input
                                  type="date"
                                  value={form.patient_birth_date}
                                  onChange={set("patient_birth_date")}
                                  max={TODAY}
                                  min="1900-01-01"
                                  required
                                  className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                                />
                              </div>
                              <div>
                                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                                  {copy.addressOptionalLabel}
                                </label>
                                <input
                                  type="text"
                                  value={form.patient_address}
                                  onChange={set("patient_address")}
                                  placeholder={copy.addressPlaceholder}
                                  autoComplete="street-address"
                                  maxLength={300}
                                  className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {renaperLookupStatus === "matched" && !renaperManualOverride && !form.patient_birth_date && (
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              {copy.birthDateLabel} <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={form.patient_birth_date}
                              onChange={set("patient_birth_date")}
                              max={TODAY}
                              min="1900-01-01"
                              required
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                          </div>
                        )}

                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {copy.renaperEventual.contactSeparateLabel}
                          </label>
                          <input
                            type="text"
                            value={form.patient_contact}
                            onChange={set("patient_contact")}
                            placeholder={copy.contactPlaceholder}
                            autoComplete="off"
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                          />
                        </div>
                      </div>
                      <label className="mt-3 flex min-h-11 items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                        <input
                          type="checkbox"
                          checked={patientCountryConfirmed}
                          onChange={(event) => setPatientCountryConfirmed(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                          required
                        />
                        <span>{copy.countryConfirmEventual(countryLabel)}</span>
                      </label>
                      <label className="mt-2 flex min-h-11 items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-slate-900">
                        <input
                          type="checkbox"
                          checked={patientConsentDeclared}
                          onChange={(event) => setPatientConsentDeclared(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                          required
                        />
                        <span>{copy.consentDeclaration}</span>
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="space-y-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {copy.fullNameLabel} <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            value={form.patient_name}
                            onChange={set("patient_name")}
                            placeholder={copy.fullNamePlaceholder}
                            autoComplete="name"
                            required
                            maxLength={200}
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                          />
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              CPF <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={form.patient_document}
                              onChange={handlePatientDocumentChange}
                              placeholder="000.000.000-00"
                              autoComplete="off"
                              required
                              aria-invalid={normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid}
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                            {normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid && (
                              <p className="mt-1 text-[11px] text-red-600">{copy.cpfInvalidError}</p>
                            )}
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              {copy.contactOptionalLabel}
                            </label>
                            <input
                              type="text"
                              value={form.patient_contact}
                              onChange={set("patient_contact")}
                              placeholder={copy.contactPlaceholder}
                              autoComplete="off"
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              {copy.birthDateLabel} <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={form.patient_birth_date}
                              onChange={set("patient_birth_date")}
                              max={TODAY}
                              min="1900-01-01"
                              required
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                              {copy.genderSelectLabel} <span className="text-red-500">*</span>
                            </label>
                            <select
                              value={form.patient_gender}
                              onChange={set("patient_gender")}
                              required
                              className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            >
                              <option value="">{copy.genderOptionEmpty}</option>
                              <option value="male">{copy.genderMale}</option>
                              <option value="female">{copy.genderFemale}</option>
                            </select>
                          </div>
                        </div>
                      </div>
                      <label className="mt-3 flex min-h-11 items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                        <input
                          type="checkbox"
                          checked={patientCountryConfirmed}
                          onChange={(event) => setPatientCountryConfirmed(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                          required
                        />
                        <span>{copy.countryConfirmEventual(countryLabel)}</span>
                      </label>
                      <label className="mt-2 flex min-h-11 items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs leading-relaxed text-slate-900">
                        <input
                          type="checkbox"
                          checked={patientConsentDeclared}
                          onChange={(event) => setPatientConsentDeclared(event.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                          required
                        />
                        <span>{copy.consentDeclaration}</span>
                      </label>
                    </>
                  )
                ) : (
                  <>
                    <div className="space-y-3">
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          {copy.fullNameLabel} <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={form.patient_name}
                          onChange={set("patient_name")}
                          placeholder={copy.fullNamePlaceholder}
                          autoComplete="name"
                          className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {doctorCareCountry === "BR" ? "CPF" : "DNI o CUIL"} <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={form.patient_document}
                            onChange={set("patient_document")}
                            placeholder={doctorCareCountry === "BR" ? "CPF (11 dígitos)" : "Documento"}
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                          />
                        </div>
                        <div>
                          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                            {copy.contactLabel}
                          </label>
                          <input
                            type="text"
                            value={form.patient_contact}
                            onChange={set("patient_contact")}
                            placeholder={copy.contactPlaceholder}
                            autoComplete="email"
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                          {copy.addressOptionalLabel}
                        </label>
                        <input
                          type="text"
                          value={form.patient_address}
                          onChange={set("patient_address")}
                          placeholder={copy.addressPlaceholder}
                          autoComplete="street-address"
                          className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                        />
                      </div>
                    </div>
                    <label className="mt-3 flex min-h-11 items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700">
                      <input
                        type="checkbox"
                        checked={patientCountryConfirmed}
                        onChange={(event) => setPatientCountryConfirmed(event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-[#0EA5E9]"
                        required
                      />
                      <span>{copy.countryConfirmExternal(countryLabel)}</span>
                    </label>
                  </>
                )
              )}
            </section>
          )}

          {isBrEventualMemedHandoff ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs leading-relaxed text-slate-900">
              {copy.brHandoffNote}
            </div>
          ) : (
            <>
              {!isEditing && (
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        {copy.templateLabel}
                      </label>
                      <select
                        value={selectedTemplateId}
                        onChange={(event) => applyTemplate(event.target.value)}
                        disabled={templatesLoading || templates.length === 0}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100 disabled:bg-slate-50 disabled:text-slate-400"
                      >
                        <option value="">
                          {templatesLoading
                            ? copy.templateLoading
                            : templates.length > 0
                              ? copy.templateSelect
                              : copy.templateEmpty}
                        </option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveTemplate}
                      disabled={savingTemplate || templates.length >= 12 || !form.medication_name.trim()}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-sky-50 hover:text-[#0284C7] disabled:cursor-not-allowed disabled:opacity-40"
                      title={copy.templateSaveTitle}
                    >
                      {savingTemplate ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#0EA5E9]" />
                      ) : (
                        <BookmarkPlus className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteTemplate}
                      disabled={!selectedTemplateId}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                      title={copy.templateDeleteTitle}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">
                    {copy.templateCount(templates.length)}
                  </p>
                </div>
              )}

              {/* Selector de fármacos + constructor posológico */}
              <div ref={medicationSectionRef}>
                <DrugSelectorBuilder
                  items={drugItems}
                  onChange={handleDrugItemsChange}
                  contraindications={platformPatients.find((patient) => patient.id === activePatientId)?.allergies}
                  loadingHistory={Boolean(activePatientId && availablePatientsLoading)}
                  locale={uiLocale}
                  country={catalogCountry}
                  allowMultiple
                />
              </div>

              {requiresStrictValidation && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-slate-900">
                  {copy.strictValidationBanner}
                </div>
              )}

              {/* Estado + Fechas */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {copy.statusLabel}
                  </label>
                  <select
                    value={form.status}
                    onChange={set("status")}
                    className={inputClass}
                  >
                    <option value="activa">{copy.statusOptions.activa}</option>
                    <option value="pausada">{copy.statusOptions.pausada}</option>
                    <option value="completada">{copy.statusOptions.completada}</option>
                    <option value="cancelada">{copy.statusOptions.cancelada}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {copy.startDateLabel}
                  </label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={set("start_date")}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    {copy.endDateLabel}
                  </label>
                  <input
                    type="date"
                    value={form.end_date}
                    onChange={set("end_date")}
                    min={form.start_date}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {copy.diagnosisLabel}{issuePrescription ? <span className="text-red-500"> *</span> : null}
                </label>
                <input
                  ref={diagnosisInputRef}
                  type="text"
                  value={form.diagnosis}
                  onChange={set("diagnosis")}
                  placeholder={copy.diagnosisPlaceholder}
                  aria-invalid={diagnosisFieldError}
                  className={
                    diagnosisFieldError
                      ? `${inputClass} border-red-400 focus:border-red-500 focus:ring-red-100`
                      : inputClass
                  }
                />
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="h-4 w-4 text-[#0284C7]" />
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      {copy.careGuideTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSuggestCareGuide}
                    disabled={generatingGuide || !form.medication_name.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0284C7] disabled:opacity-50"
                  >
                    {generatingGuide && <Loader2 className="h-3 w-3 animate-spin" />}
                    {generatingGuide ? copy.generatingLabel : copy.generateLabel}
                  </button>
                </div>

                {showGuideSection && (
                  <div className="space-y-3 border-t border-slate-200 pt-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        {copy.careTipsLabel}
                      </label>
                      <textarea
                        value={form.care_guide_tips}
                        onChange={set("care_guide_tips")}
                        placeholder={copy.careTipsPlaceholder}
                        rows={3}
                        className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        {copy.careForgottenLabel}
                      </label>
                      <textarea
                        value={form.care_guide_forgotten}
                        onChange={set("care_guide_forgotten")}
                        placeholder={copy.careForgottenPlaceholder}
                        rows={2}
                        className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        {copy.careWarningsLabel}
                      </label>
                      <textarea
                        value={form.care_guide_warnings}
                        onChange={set("care_guide_warnings")}
                        placeholder={copy.careWarningsPlaceholder}
                        rows={3}
                        className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                        {copy.careLifestyleLabel}
                      </label>
                      <textarea
                        value={form.care_guide_lifestyle}
                        onChange={set("care_guide_lifestyle")}
                        placeholder={copy.careLifestylePlaceholder}
                        rows={3}
                        className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Notas */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {copy.notesLabel}
                </label>
                <textarea
                  value={form.notes}
                  onChange={set("notes")}
                  placeholder={copy.notesPlaceholder}
                  rows={2}
                  className={`${inputClass} resize-none`}
                />
              </div>

              {/* Alertas clínicas */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  {copy.alertsLabel}
                </label>
                <textarea
                  value={form.side_effects_warning}
                  onChange={set("side_effects_warning")}
                  placeholder={copy.alertsPlaceholder}
                  rows={2}
                  className={`${inputClass} resize-none`}
                />
              </div>
            </>
          )}

          {issuedConfirmation && (() => {
            const shareUrl = issuedConfirmation.pdfUrl ?? issuedConfirmation.verifyUrl;
            const dispatchNote =
              issuedConfirmation.farmalinkDispatchNote ??
              (issuedConfirmation.farmalinkDispatchStatus === "farmalink_confirmed" ||
              issuedConfirmation.vendorName === "farmalink"
                ? copy.deliveryFarmalinkConfirmedNote
                : copy.deliveryFarmalinkLocalNote);
            return (
              <section className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4" aria-live="polite">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0284C7]" />
                    <div>
                      <p className="text-sm font-bold text-slate-900">{copy.deliveryTitle}</p>
                      <span className="mt-0.5 inline-flex rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#0284C7]">
                        {copy.deliveryStatusIssued}
                      </span>
                    </div>
                  </div>
                </div>

                {issuedConfirmation.cuir && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">CUIR</p>
                      <p className="break-all font-mono text-xs font-semibold text-[#0284C7]">
                        {issuedConfirmation.cuir}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(issuedConfirmation.cuir).then(() => {
                          setCuirCopied(true);
                          window.setTimeout(() => setCuirCopied(false), 2000);
                        }).catch(() => undefined);
                      }}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {cuirCopied ? copy.deliveryCuirCopied : copy.deliveryCopyCuir}
                    </button>
                  </div>
                )}

                <p className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700">
                  {dispatchNote}
                </p>

                <div className="flex flex-wrap gap-2">
                  {issuedConfirmation.pdfUrl && (
                    <a
                      href={issuedConfirmation.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {copy.deliveryOpen}
                    </a>
                  )}
                  {issuedConfirmation.verifyUrl && (
                    <a
                      href={issuedConfirmation.verifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {copy.deliveryVerifyQr}
                    </a>
                  )}
                  {shareUrl &&
                    issuedConfirmation.contact &&
                    !issuedConfirmation.contact.includes("@") &&
                    issuedConfirmation.contact.replace(/\D/g, "").length >= 6 && (
                      <a
                        href={`https://wa.me/${issuedConfirmation.contact.replace(/\D/g, "")}?text=${encodeURIComponent(copy.deliveryShareText(shareUrl))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                      >
                        {copy.deliveryWhatsapp}
                      </a>
                    )}
                  {shareUrl && issuedConfirmation.contact.includes("@") && (
                    <a
                      href={`mailto:${encodeURIComponent(issuedConfirmation.contact)}?subject=${encodeURIComponent(copy.deliveryEmailSubject)}&body=${encodeURIComponent(copy.deliveryShareText(shareUrl))}`}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                    >
                      {copy.deliveryEmail}
                    </a>
                  )}
                  {shareUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(shareUrl).catch(() => {
                          setError(copy.copyLinkError);
                        });
                      }}
                      className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                    >
                      {copy.deliveryCopy}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-600">{copy.deliveryHint}</p>
              </section>
            );
          })()}

          {/* Patient Confirmation & Error */}
          {!isEditing && !issuedConfirmation && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">{copy.recipientPrefix}</span>
              {chosenPatient
                ? `${getSelectablePatientDisplayName(chosenPatient)}${getSelectablePatientSecondaryLabel(chosenPatient) ? ` · ${getSelectablePatientSecondaryLabel(chosenPatient)}` : ""}`
                : quickPatientMode === "external" && form.patient_name.trim()
                  ? `${form.patient_name.trim()}${form.patient_document.trim() ? ` · ${form.patient_document.trim()}` : ""}`
                  : copy.noPatientSelectedYet}
            </div>
          )}
          {actionableError && (
            <div
              role="alert"
              className="space-y-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <p className="leading-relaxed">{actionableError.message}</p>
              </div>
              {actionableError.inlineFields && actionableError.inlineFields.length > 0 && (
                <div className="space-y-2.5 rounded-lg border border-sky-200 bg-white p-3 text-slate-800">
                  <p className="text-xs font-semibold text-slate-900">
                    {copy.errorActions.inlineIdentityTitle}
                  </p>
                  <div className="space-y-2.5">
                    {actionableError.inlineFields.map((field) => {
                      const fieldLabel = isPt ? field.labelPt : field.labelEs;
                      const fieldPlaceholder = isPt ? field.placeholderPt : field.placeholderEs;
                      const fieldHint = isPt ? field.hintPt : field.hintEs;
                      const fieldValue = inlineIdentityValues[field.key] ?? "";
                      const fieldId = `inline-identity-${field.key.replace(".", "-")}`;
                      return (
                        <div key={field.key}>
                          <label
                            htmlFor={fieldId}
                            className="mb-1 block text-xs font-semibold text-slate-700"
                          >
                            {fieldLabel} <span className="text-red-500">*</span>
                          </label>
                          {field.inputType === "select" && field.options ? (
                            <select
                              id={fieldId}
                              value={fieldValue}
                              onChange={(event) => {
                                setInlineIdentityError(null);
                                setInlineIdentityValues((prev) => ({
                                  ...prev,
                                  [field.key]: event.target.value,
                                }));
                              }}
                              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            >
                              <option value="">{fieldPlaceholder}</option>
                              {field.options.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {isPt ? opt.labelPt : opt.labelEs}
                                </option>
                              ))}
                            </select>
                          ) : field.inputType === "date" ? (
                            <input
                              id={fieldId}
                              type="date"
                              value={fieldValue}
                              max={TODAY}
                              min="1900-01-01"
                              onChange={(event) => {
                                setInlineIdentityError(null);
                                setInlineIdentityValues((prev) => ({
                                  ...prev,
                                  [field.key]: event.target.value,
                                }));
                              }}
                              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                          ) : (
                            <input
                              id={fieldId}
                              type="text"
                              inputMode={field.inputType === "numeric" ? "numeric" : undefined}
                              value={fieldValue}
                              placeholder={fieldPlaceholder}
                              onChange={(event) => {
                                setInlineIdentityError(null);
                                setInlineIdentityValues((prev) => ({
                                  ...prev,
                                  [field.key]: event.target.value,
                                }));
                              }}
                              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                            />
                          )}
                          {fieldHint && (
                            <p className="mt-1 text-[11px] text-slate-500">{fieldHint}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {inlineIdentityError && (
                    <p className="text-[11px] font-medium text-red-600">{inlineIdentityError}</p>
                  )}
                  <button
                    type="button"
                    disabled={savingInlineIdentity || saving}
                    onClick={() => void handleSaveInlineIdentityAndContinue()}
                    className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#0284C7] disabled:opacity-60"
                  >
                    {savingInlineIdentity ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    {savingInlineIdentity
                      ? copy.errorActions.inlineIdentitySaving
                      : copy.errorActions.inlineIdentitySaveAndContinue}
                  </button>
                </div>
              )}
              {(actionableError.action || actionableError.allowRetry) && (
                <div className="flex flex-wrap gap-2 pl-6">
                  {actionableError.action?.kind === "link" && (
                    <a
                      href={actionableError.action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {actionableError.action.label}
                    </a>
                  )}
                  {actionableError.action?.kind === "focus" && (() => {
                    const focusAction = actionableError.action;
                    return (
                      <button
                        type="button"
                        onClick={() => focusErrorTarget(focusAction.target)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                      >
                        {focusAction.label}
                      </button>
                    );
                  })()}
                  {(actionableError.action?.kind === "retry" || actionableError.allowRetry) && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void submitPrescription()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7] hover:bg-sky-50 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {copy.errorActions.retryIssue}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            {issuedConfirmation ? (
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#0284C7]"
              >
                {copy.deliveryDoneLabel}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copy.cancelLabel}
                </button>
                <button
                  type="submit"
                  disabled={saving || actionableError?.blockResubmission}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#0284C7] disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {saving
                    ? copy.savingLabel
                    : isBrEventualMemedHandoff
                      ? copy.submitBrHandoff
                      : submitLabel ?? (isEditing ? copy.submitEdit : copy.submitNew)}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
