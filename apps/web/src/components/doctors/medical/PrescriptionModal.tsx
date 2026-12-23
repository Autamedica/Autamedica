"use client";

import { useEffect, useState } from "react";
import type { JSX } from "react";
import { X, Save, Clock, Pill } from "lucide-react";
import { useMedicalHistoryStore } from "@/lib/doctors/stores/medicalHistoryStore";
import { usePrescriptions } from "@/hooks/doctors/usePrescriptions";
import { requiresStrictPrescriptionValidation } from "@/lib/prescriptions/strict-validation";
import { resolveClientLocale, type Locale } from "@/i18n/index";
import { DrugSelectorBuilder } from "./DrugSelectorBuilder";
import {
  buildVademecumReference,
  type DrugChipItem,
  type VademecumCountry,
} from "./drug-selector-fuzzy";

interface PrescriptionModalProps {
  patientName: string;
  patientId: string;
  locale?: Locale;
  doctorCareCountry?: VademecumCountry;
  onClose: () => void;
}

const COPY = {
  es: {
    title: "Prescripción",
    closeAria: "Cerrar",
    diagnosisLabel: "Diagnóstico",
    diagnosisPlaceholder: "Diagnóstico",
    suggestAction: "Sugerir",
    suggestionsHeading: "Sugerencias:",
    strictValidationNotice: "Validación reforzada: diagnóstico y dosis son obligatorios.",
    generalInstructionsLabel: "Indicaciones generales",
    generalInstructionsPlaceholder: "Reposo, hidratación, dieta...",
    generalInstructionsPrefix: "Indicaciones generales: ",
    cancel: "Cancelar",
    saving: "Guardando...",
    save: "Guardar",
    defaultFrequency: "Cada 8 horas",
    defaultDuration: "7 días",
    errorMissingDrug: "Agregá al menos un medicamento.",
    errorStrictRequired: "Validación reforzada: diagnóstico y dosis son obligatorios.",
    errorFallback: "No se pudo guardar la prescripción.",
    dateLocale: "es-AR",
  },
  pt: {
    title: "Prescrição",
    closeAria: "Fechar",
    diagnosisLabel: "Diagnóstico",
    diagnosisPlaceholder: "Diagnóstico",
    suggestAction: "Sugerir",
    suggestionsHeading: "Sugestões:",
    strictValidationNotice: "Validação reforçada: diagnóstico e dose são obrigatórios.",
    generalInstructionsLabel: "Orientações gerais",
    generalInstructionsPlaceholder: "Repouso, hidratação, alimentação...",
    generalInstructionsPrefix: "Orientações gerais: ",
    cancel: "Cancelar",
    saving: "Salvando...",
    save: "Salvar",
    defaultFrequency: "A cada 8 horas",
    defaultDuration: "7 dias",
    errorMissingDrug: "Adicione pelo menos um medicamento.",
    errorStrictRequired: "Validação reforçada: diagnóstico e dose são obrigatórios.",
    errorFallback: "Não foi possível salvar a prescrição.",
    dateLocale: "pt-BR",
  },
} as const;

export function PrescriptionModal({
  patientName,
  patientId,
  locale: propLocale,
  doctorCareCountry = "AR",
  onClose,
}: PrescriptionModalProps): JSX.Element {
  const [uiLocale, setUiLocale] = useState<Locale>(() => resolveClientLocale(propLocale));
  useEffect(() => {
    setUiLocale(resolveClientLocale(propLocale));
  }, [propLocale]);
  const copy = COPY[uiLocale];

  const { suggestPrescriptions } = useMedicalHistoryStore();
  const { addPrescription } = usePrescriptions(patientId as never);
  const [medications, setMedications] = useState<DrugChipItem[]>([
    {
      id: crypto.randomUUID(),
      name: "",
      dosage: "",
      frequency: copy.defaultFrequency,
      duration: copy.defaultDuration,
      instructions: "",
    },
  ]);
  const [diagnosis, setDiagnosis] = useState("");
  const [generalInstructions, setGeneralInstructions] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const requiresStrictValidation = medications.some((med) =>
    requiresStrictPrescriptionValidation(med.name),
  );

  const handleGetSuggestions = async () => {
    if (!diagnosis) return;

    setShowSuggestions(true);
    const suggestions = await suggestPrescriptions(diagnosis);
    setAiSuggestions(suggestions);
  };

  const savePrescription = async () => {
    const normalizedMedications = medications.filter((med) => med.name.trim());

    if (normalizedMedications.length === 0) {
      setSaveError(copy.errorMissingDrug);
      return;
    }

    if (requiresStrictValidation) {
      const missingDiagnosis = !diagnosis.trim();
      const missingDosage = normalizedMedications.some((med) => !med.dosage.trim());
      if (missingDiagnosis || missingDosage) {
        setSaveError(copy.errorStrictRequired);
        return;
      }
    }

    setSaving(true);
    setSaveError(null);

    try {
      const primaryMedication = normalizedMedications[0] ?? {
        id: "primary",
        name: "",
        dosage: "",
        frequency: "",
        duration: "",
        instructions: "",
      };
      const combinedMedicationName =
        normalizedMedications.length > 1
          ? normalizedMedications.map((med) => med.name.trim()).join(" + ")
          : primaryMedication.name;
      const extraMedsSummary =
        normalizedMedications.length > 1
          ? normalizedMedications
              .map((med) =>
                [med.name.trim(), med.dosage.trim(), med.frequency.trim(), med.duration.trim(), med.instructions.trim()]
                  .filter(Boolean)
                  .join(" · "),
              )
              .join("\n")
          : primaryMedication.instructions.trim();
      const now = new Date().toISOString();
      const vademecumRef = buildVademecumReference(primaryMedication, doctorCareCountry) ?? null;

      await addPrescription({
        patient_id: patientId as never,
        doctor_id: "" as never,
        medical_record_id: null,
        medication_name: combinedMedicationName,
        dosage: primaryMedication.dosage,
        frequency: primaryMedication.frequency,
        duration: primaryMedication.duration,
        instructions: [
          extraMedsSummary,
          generalInstructions.trim()
            ? `${copy.generalInstructionsPrefix}${generalInstructions.trim()}`
            : "",
        ]
          .filter(Boolean)
          .join("\n"),
        diagnosis: diagnosis.trim() || null,
        status: "activa",
        prescribed_date: now,
        start_date: now,
        end_date: null,
        notes: generalInstructions.trim() || null,
        side_effects_warning: null,
        vademecum_ref: vademecumRef,
      });

      onClose();
    } catch (error) {
      const message = error instanceof Error ? error.message : copy.errorFallback;
      setSaveError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50">
              <Pill className="h-5 w-5 text-[#0EA5E9]" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{copy.title}</h2>
              <p className="text-xs text-slate-500">{patientName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeAria}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Content */}
        <div className="space-y-4 p-4">
          {saveError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {saveError}
            </div>
          )}

          {/* Diagnóstico */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600">{copy.diagnosisLabel}</label>
            <div className="flex gap-2">
              <input
                value={diagnosis}
                onChange={(e) => setDiagnosis(e.target.value)}
                placeholder={copy.diagnosisPlaceholder}
                className="flex-1 rounded-xl border border-slate-200 bg-white p-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
              />
              <button
                type="button"
                onClick={handleGetSuggestions}
                className="rounded-xl bg-sky-50 px-3 py-2 text-xs font-semibold text-[#0284C7] transition hover:bg-sky-100"
              >
                {copy.suggestAction}
              </button>
            </div>
          </div>

          {/* Sugerencias clínicas */}
          {showSuggestions && aiSuggestions.length > 0 && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
              <p className="text-xs font-semibold text-[#0284C7] mb-2">
                {copy.suggestionsHeading}
              </p>
              <div className="space-y-1">
                {aiSuggestions.map((suggestion, idx) => (
                  <p key={idx} className="text-xs text-slate-700">
                    • {suggestion}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Selector de fármacos + constructor posológico */}
          <DrugSelectorBuilder
            items={medications}
            onChange={setMedications}
            locale={uiLocale}
            country={doctorCareCountry}
            allowMultiple
          />

          {requiresStrictValidation && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-slate-900">
              {copy.strictValidationNotice}
            </div>
          )}

          {/* Instrucciones generales */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-600">
              {copy.generalInstructionsLabel}
            </label>
            <textarea
              value={generalInstructions}
              onChange={(e) => setGeneralInstructions(e.target.value)}
              placeholder={copy.generalInstructionsPlaceholder}
              className="min-h-[80px] w-full resize-none rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
          </div>

          {/* Timestamp */}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="h-3 w-3" />
            <span>{new Date().toLocaleString(copy.dateLocale)}</span>
          </div>
        </div>

        {/* Footer */}
        <footer className="sticky bottom-0 z-10 flex items-center justify-end gap-3 border-t border-slate-200 bg-white p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
          >
            {copy.cancel}
          </button>
          <button
            type="button"
            onClick={savePrescription}
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {saving ? copy.saving : copy.save}
          </button>
        </footer>
      </div>
    </div>
  );
}
