/**
 * Modal para crear o editar una prescripción desde el portal del doctor.
 * Consume addPrescription / updatePrescription del hook usePrescriptions.
 */
"use client";

import { useEffect, useState } from "react";
import { X, Pill, Save, Loader2, ClipboardCheck, BookmarkPlus, Trash2 } from "lucide-react";
import { ApiError } from "@/lib/api-client";
import { requiresStrictPrescriptionValidation } from "@/lib/prescriptions/strict-validation";
import { validateEventualPatientDetails } from "@/lib/prescriptions/eventual-patient";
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
  issuePrescription?: (id: UUID) => Promise<void | { cuir: string; signedPdfUrl: string | null }>;
  submitLabel?: string;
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
  countryConfirmEventual: (countryName: string) => string;
  consentDeclaration: string;
  addressLabel: string;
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
  errors: {
    medicationRequired: string;
    strictValidationRequired: string;
    patientRequired: (externalLabel: string) => string;
    confirmCountryEventual: string;
    confirmCountryExternal: string;
    nameRequired: string;
    docRequired: string;
    addressRequired: string;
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
    countryConfirmEventual: (c) => `Confirmo que el paciente declaró atención en ${c}.`,
    consentDeclaration:
      "Declaro que el paciente fue informado y dio su consentimiento para registrar su identidad clínica y emitir y entregar recetas digitales.",
    addressLabel: "Domicilio",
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
    deliveryTitle: "Receta emitida. Compartila con el paciente.",
    deliveryOpen: "Abrir / descargar receta",
    deliveryWhatsapp: "Enviar por WhatsApp",
    deliveryEmail: "Enviar por email",
    deliveryCopy: "Copiar enlace",
    deliveryShareText: (url) => `Tu receta digital de AutaMedica: ${url}`,
    deliveryEmailSubject: "Tu receta digital de AutaMedica",
    deliveryHint: "Enlace accesible sin cuenta.",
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
    errors: {
      medicationRequired: "El nombre del medicamento es requerido",
      strictValidationRequired: "Validación reforzada: diagnóstico y dosis son obligatorios.",
      patientRequired: (ext) => `Seleccioná un paciente o elegí ${ext}.`,
      confirmCountryEventual: "Confirmá el país de atención declarado por el paciente.",
      confirmCountryExternal: "Confirmá el país de atención antes de guardar.",
      nameRequired: "El nombre del paciente es requerido",
      docRequired: "Informá DNI o CUIL del paciente",
      addressRequired: "El domicilio del paciente es requerido",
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
    countryConfirmEventual: (c) => `Confirmo que o paciente declarou atendimento em ${c}.`,
    consentDeclaration:
      "Declaro que o paciente foi informado e consentiu com o registro clínico e a emissão e entrega de receitas digitais.",
    addressLabel: "Endereço",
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
    deliveryTitle: "Receita emitida. Compartilhe com o paciente.",
    deliveryOpen: "Abrir / baixar receita",
    deliveryWhatsapp: "Enviar por WhatsApp",
    deliveryEmail: "Enviar por e-mail",
    deliveryCopy: "Copiar link",
    deliveryShareText: (url) => `Sua receita digital da AutaMedica: ${url}`,
    deliveryEmailSubject: "Sua receita digital da AutaMedica",
    deliveryHint: "Link acessível sem conta.",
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
    errors: {
      medicationRequired: "O nome do medicamento é obrigatório",
      strictValidationRequired: "Validação reforçada: diagnóstico e dose são obrigatórios.",
      patientRequired: (ext) => `Selecione um paciente ou escolha ${ext}.`,
      confirmCountryEventual: "Confirme o país de atendimento declarado pelo paciente.",
      confirmCountryExternal: "Confirme o país de atendimento antes de salvar.",
      nameRequired: "O nome do paciente é obrigatório",
      docRequired: "Informe o CPF ou documento do paciente",
      addressRequired: "O endereço do paciente é obrigatório",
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
    missing_patient_address: "Falta el domicilio del paciente.",
    no_medication: "Agregá al menos un medicamento antes de emitir.",
    already_issued: "Esta receta ya fue emitida.",
    prescription_country_required: "Definí el país de atención antes de emitir.",
    doctor_country_mismatch: "Matrícula o país no coinciden con la jurisdicción de la receta.",
    patient_country_required_or_mismatched: "Confirmá el país clínico del paciente antes de emitir.",
    br_requires_memed_provider: "En Brasil, emití desde el receituário digital con firma ICP-Brasil.",
    ar_production_homologation_required: "Emisión AR oficial deshabilitada hasta homologación. El borrador queda guardado.",
    digital_signature_required: "No hay certificado digital disponible para firmar esta receta.",
    digital_signature_failed: "Falló la firma digital. La receta no se considera emitida.",
    farmalink_registration_required: "Farmalink no confirmó registro de producción. Queda en borrador.",
    farmalink_missing_config: "Falta configuración de Farmalink.",
    farmalink_mapping_failed: "No pudimos preparar los datos para Farmalink.",
    farmalink_registration_failed: "Farmalink no registró la receta.",
    farmalink_rejected: "Farmalink rechazó la receta.",
    farmalink_pending_reconciliation: "Farmalink puede haber recibido la receta. No reemitas hasta verificar con soporte.",
    farmalink_idempotency_unavailable: "Control de duplicados no disponible. No se enviará a Farmalink.",
    pdf_generation_failed: "Receta guardada, pero falló la generación del PDF.",
    update_failed: "Receta generada, pero no se marcó como emitida.",
    idempotency_key_payload_mismatch: "Hubo cambios desde el intento anterior. Reintentá guardar.",
    audit_log_failed: "No se registró la auditoría legal. La receta quedó en borrador; reintentá.",
    internal_error:
      phase === "issue"
        ? "Receta guardada, pero falló la emisión. Reintentá desde recetas."
        : "No pudimos guardar la receta.",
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
    missing_patient_address: "Falta o endereço do paciente.",
    no_medication: "Adicione ao menos um medicamento antes de emitir.",
    already_issued: "Esta receita já foi emitida.",
    prescription_country_required: "Defina o país de atendimento antes de emitir.",
    doctor_country_mismatch: "Registro ou país divergem da jurisdição da receita.",
    patient_country_required_or_mismatched: "Confirme o país clínico do paciente antes de emitir.",
    br_requires_memed_provider: "No Brasil, emita pelo receituário digital com assinatura ICP-Brasil.",
    ar_production_homologation_required: "Emissão oficial AR desativada até homologação. Rascunho salvo.",
    digital_signature_required: "Sem certificado digital disponível para assinar.",
    digital_signature_failed: "Falha na assinatura digital. Receita não emitida.",
    farmalink_registration_required: "Farmalink não confirmou registro em produção. Ficou em rascunho.",
    farmalink_missing_config: "Falta configuração da Farmalink.",
    farmalink_mapping_failed: "Falha ao preparar dados para Farmalink.",
    farmalink_registration_failed: "Farmalink não registrou a receita.",
    farmalink_rejected: "Farmalink rejeitou a receita.",
    farmalink_pending_reconciliation: "Farmalink pode ter recebido a receita. Não reemita sem verificar.",
    farmalink_idempotency_unavailable: "Controle de duplicidade indisponível. Envio bloqueado.",
    pdf_generation_failed: "Receita salva, mas falhou ao gerar PDF.",
    update_failed: "Receita gerada, mas não marcada como emitida.",
    idempotency_key_payload_mismatch: "Houve alterações desde a tentativa anterior. Salve novamente.",
    audit_log_failed: "Falha na auditoria legal. Ficou em rascunho; tente novamente.",
    internal_error:
      phase === "issue"
        ? "Receita salva, mas falhou a emissão. Tente novamente."
        : "Não foi possível salvar a receita.",
  };

  const messages = isPt ? messagesPt : messagesEs;
  return messages[error.code ?? ""] ?? messages[error.message] ?? error.message;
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
  const [drugItems, setDrugItems] = useState<DrugChipItem[]>([
    {
      id: "primary-drug",
      name: initialMedName,
      dosage: initialDosage,
      frequency: initialFrequency,
      duration: initialDuration,
      instructions: initialInstructions,
    },
  ]);
  const [deliveryUrl, setDeliveryUrl] = useState<string | null>(null);
  const [deliveryContact, setDeliveryContact] = useState("");
  const [saving, setSaving] = useState(false);
  const createKey = () =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `rx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const [idempotencyKey, setIdempotencyKey] = useState(createKey);
  const [savedDraftId, setSavedDraftId] = useState<UUID | null>(
    (editingPrescription?.id as UUID | undefined) ?? null,
  );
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
  const [error, setError] = useState<string | null>(null);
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
    setForm((current) => ({ ...current, patient_document: formatted }));
  };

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBrEventualMemedHandoff && !form.medication_name.trim()) {
      setError(copy.errors.medicationRequired);
      return;
    }
    if (!isBrEventualMemedHandoff && requiresStrictValidation && (!form.diagnosis.trim() || !form.dosage.trim())) {
      setError(copy.errors.strictValidationRequired);
      return;
    }
    if (!activePatientId && quickPatientMode !== "external") {
      setError(copy.errors.patientRequired(allowEventualPatientCreation ? copy.tabNew : copy.tabExternal));
      return;
    }
    if (!activePatientId && quickPatientMode === "external") {
      if (allowEventualPatientCreation) {
        if (!doctorCareCountry || !patientCountryConfirmed) {
          setError(copy.errors.confirmCountryEventual);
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
        if (!form.patient_address.trim()) {
          setError(copy.errors.addressRequired);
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
            careCountryConfirmed: patientCountryConfirmed,
            consentAccepted: patientConsentDeclared,
          }),
        });
        const json = (await response.json().catch(() => null)) as ApiEnvelope<{ patientId: UUID; reused: boolean }> | null;
        if (!response.ok || !json?.success || !json.data?.patientId) {
          throw new Error(json?.error?.message ?? copy.errors.eventualCreateFailed);
        }
        patientIdForPrescription = json.data.patientId;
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

    const handlePostIssueDelivery = (issuance: void | { cuir: string; signedPdfUrl: string | null }) => {
      if (allowEventualPatientCreation && quickPatientMode === "external" && issuance) {
        const artifact = issuance.signedPdfUrl
          || (issuance.cuir ? `/verify/${encodeURIComponent(issuance.cuir)}` : null);
        if (artifact) {
          setDeliveryUrl(new URL(artifact, window.location.origin).toString());
          setDeliveryContact(form.patient_contact.trim());
          keepDeliveryPanelOpen = true;
        }
      }
    };

    let phase: "save" | "issue" = "save";
    try {
      const targetDraftId = isEditing && editingPrescription
        ? (editingPrescription.id as UUID)
        : savedDraftId;

      if (targetDraftId) {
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
      const baseMsg = prescriptionErrorMessage(err, phase, isPt);
      if (phase === "issue") {
        onSaved();
        setError(`${copy.errors.draftSavedRetryPrefix}${baseMsg}`);
      } else {
        setError(baseMsg);
      }
    } finally {
      setSaving(false);
    }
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
          {patientId && patientIdentity && (
            <div className={`rounded-xl border p-3 text-xs ${patientIdentity.identityStatus === 'verified_renaper' ? 'border-sky-200 bg-sky-50 text-slate-900' : 'border-slate-200 bg-slate-50 text-slate-700'}`}>
              <p className="font-semibold text-[#0284C7]">
                {patientIdentity.identityStatus === 'verified_renaper'
                  ? copy.identityVerifiedTitle
                  : copy.identityDeclaredTitle}
              </p>
              <p className="mt-1">
                {patientIdentity.fullName || copy.nameMissing} · DNI {patientIdentity.dni || '—'} · CUIL {patientIdentity.cuil || '—'}
              </p>
              <p>
                {copy.birthLabel}: {patientIdentity.birthDate || '—'} · {copy.genderLabel}: {patientIdentity.gender || '—'} · {copy.coverageLabel}: {patientIdentity.pucoCoverageName || copy.coverageMissing}
              </p>
            </div>
          )}

          {(!patientId || allowEventualPatientCreation) && !isEditing && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-labelledby="prescription-patient-title">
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
                            {doctorCareCountry === "BR" ? "CPF" : "DNI"} <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={form.patient_document}
                            onChange={handlePatientDocumentChange}
                            placeholder={doctorCareCountry === "BR" ? "000.000.000-00" : "Documento"}
                            autoComplete="off"
                            required
                            aria-invalid={normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid}
                            className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
                          />
                          {doctorCareCountry === "BR" && normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid && (
                            <p className="mt-1 text-[11px] text-red-600">{copy.cpfInvalidError}</p>
                          )}
                          {doctorCareCountry === "AR" && normalizedPatientDocument.length > 0 && !eventualPatientDocumentValid && (
                            <p className="mt-1 text-[11px] text-red-600">{copy.dniInvalidError}</p>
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
                      <div className={doctorCareCountry === "BR" ? "grid grid-cols-1 gap-3 sm:grid-cols-2" : "grid grid-cols-1 gap-3"}>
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
                        {doctorCareCountry === "BR" && (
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
                        )}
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
                          {copy.addressLabel} <span className="text-red-500">*</span>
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
              <DrugSelectorBuilder
                items={drugItems}
                onChange={handleDrugItemsChange}
                contraindications={platformPatients.find((patient) => patient.id === activePatientId)?.allergies}
                loadingHistory={Boolean(activePatientId && availablePatientsLoading)}
                locale={uiLocale}
                country={catalogCountry}
                allowMultiple
              />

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
                  {copy.diagnosisLabel}
                </label>
                <input
                  type="text"
                  value={form.diagnosis}
                  onChange={set("diagnosis")}
                  placeholder={copy.diagnosisPlaceholder}
                  className={inputClass}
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

          {deliveryUrl && (
            <section className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4" aria-live="polite">
              <p className="text-sm font-semibold text-slate-900">{copy.deliveryTitle}</p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={deliveryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 items-center justify-center rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7]"
                >
                  {copy.deliveryOpen}
                </a>
                {deliveryContact && !deliveryContact.includes("@") && deliveryContact.replace(/\D/g, "").length >= 6 && (
                  <a
                    href={`https://wa.me/${deliveryContact.replace(/\D/g, "")}?text=${encodeURIComponent(copy.deliveryShareText(deliveryUrl))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                  >
                    {copy.deliveryWhatsapp}
                  </a>
                )}
                {deliveryContact.includes("@") && (
                  <a
                    href={`mailto:${encodeURIComponent(deliveryContact)}?subject=${encodeURIComponent(copy.deliveryEmailSubject)}&body=${encodeURIComponent(copy.deliveryShareText(deliveryUrl))}`}
                    className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                  >
                    {copy.deliveryEmail}
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(deliveryUrl).catch(() => {
                      setError(copy.copyLinkError);
                    });
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs font-semibold text-[#0284C7] hover:bg-sky-100"
                >
                  {copy.deliveryCopy}
                </button>
              </div>
              <p className="text-[11px] text-slate-700">{copy.deliveryHint}</p>
            </section>
          )}

          {/* Patient Confirmation & Error */}
          {!isEditing && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-semibold">{copy.recipientPrefix}</span>
              {chosenPatient
                ? `${getSelectablePatientDisplayName(chosenPatient)}${getSelectablePatientSecondaryLabel(chosenPatient) ? ` · ${getSelectablePatientSecondaryLabel(chosenPatient)}` : ""}`
                : quickPatientMode === "external" && form.patient_name.trim()
                  ? `${form.patient_name.trim()}${form.patient_document.trim() ? ` · ${form.patient_document.trim()}` : ""}`
                  : copy.noPatientSelectedYet}
            </div>
          )}
          {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {copy.cancelLabel}
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(deliveryUrl)}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#0284C7] disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving
                ? copy.savingLabel
                : isBrEventualMemedHandoff
                  ? copy.submitBrHandoff
                  : submitLabel ?? (isEditing ? copy.submitEdit : copy.submitNew)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
