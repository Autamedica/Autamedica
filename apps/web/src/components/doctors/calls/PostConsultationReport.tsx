'use client';

import { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from '@autamedica/auth/react';
import { logger } from '@autamedica/shared';
import { fetchApi, ApiError } from '@/lib/api-client';
import type { SOAPReport } from '@autamedica/types';
import type { UUID } from '@/types/medical';
import { PrescriptionCreateModal } from '@/components/doctors/medical/PrescriptionCreateModal';
import { MemedPrescriptionWidget } from '@/components/doctors/medical/MemedPrescriptionWidget';
import { prescriptionService } from '@/lib/doctors/services/prescription.service';
import {
  clearConsultationNotesDraft,
  readConsultationNotesDraft,
} from '@/lib/doctors/calls/consultation-notes-draft';

interface PostConsultationReportProps {
  roomId: string;
}

interface ReportData {
  recordId: string;
  patientId: string;
  report: SOAPReport;
  chiefComplaint: string | null;
  differentialDiagnosis: string[];
  followUpRecommendations: string[];
  confidence: number;
  provider: string;
  activeClinicalIncidents: ActiveClinicalIncident[];
}

interface ActiveClinicalIncident {
  id: string;
  conditionDisplay: string;
  setting: string;
  severity: string;
  status: string;
  slaDeadline: string;
}

interface ClinicalClosureEvidence {
  painScaleVas: string;
  oxygenSaturationPct: string;
  glasgowComaScale: string;
  ecgStElevationMm: string;
  peakEcgStElevationMm: string;
  hasThunderclapOnset: boolean;
  hasNewFocalDeficits: boolean;
  hasMeningism: boolean;
  isImmunodeficient: boolean;
  resolutionNotes: string;
  overrideReason: string;
}

export default function PostConsultationReport({ roomId }: PostConsultationReportProps) {
  return (
    <AuthProvider onAuthStateChange={() => {}}>
      <ReportContent roomId={roomId} />
    </AuthProvider>
  );
}

function ReportContent({ roomId }: { roomId: string }) {
  const { loading: authLoading } = useAuth();
  const [doctorNotes, setDoctorNotes] = useState('');
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [editedReport, setEditedReport] = useState<SOAPReport | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showPrescriptionModal, setShowPrescriptionModal] = useState(false);
  const [showMemedWidget, setShowMemedWidget] = useState(false);
  const [doctorCountry, setDoctorCountry] = useState<'AR' | 'BR' | null>(null);
  const [externalProviderEnabled, setExternalProviderEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/doctors/certificates?context=country', {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return;
        const body = (await response.json()) as {
          data?: { countryCode?: string; externalProviderEnabled?: boolean };
        };
        if (!controller.signal.aborted) {
          setDoctorCountry(
            body.data?.countryCode === 'BR'
              ? 'BR'
              : body.data?.countryCode === 'AR'
                ? 'AR'
                : null,
          );
          setExternalProviderEnabled(body.data?.externalProviderEnabled === true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDoctorCountry(null);
          setExternalProviderEnabled(false);
        }
      });
    return () => controller.abort();
  }, []);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string>('');
  const [closureEvidence, setClosureEvidence] = useState<ClinicalClosureEvidence>({
    painScaleVas: '',
    oxygenSaturationPct: '',
    glasgowComaScale: '',
    ecgStElevationMm: '',
    peakEcgStElevationMm: '',
    hasThunderclapOnset: false,
    hasNewFocalDeficits: false,
    hasMeningism: false,
    isImmunodeficient: false,
    resolutionNotes: '',
    overrideReason: '',
  });
  const [closingIncident, setClosingIncident] = useState(false);
  const [closedIncidentIds, setClosedIncidentIds] = useState<string[]>([]);
  const [closureMessage, setClosureMessage] = useState<string | null>(null);

  const generateReport = useCallback(async () => {
    setGenerating(true);
    setError(null);

    try {
      const data = await fetchApi<ReportData>(`/api/doctors/consultations/${roomId}/report`, {
        body: { doctorNotes: doctorNotes || null },
      });
      setReportData(data);
      setEditedReport(data.report);
      setSelectedIncidentId(data.activeClinicalIncidents[0]?.id ?? '');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError('Sesión expirada');
      } else if (err instanceof ApiError && err.message.includes('report_requires_registered_patient')) {
        setError('Para generar un reporte clínico SOAP, la sala debe estar vinculada a un paciente registrado. Guardá las notas manualmente o creá/vinculá el paciente antes de generar el informe.');
      } else {
        logger.error('[PostConsultationReport] Generate error', err);
        setError('No pudimos generar el reporte por un error interno. Reintentá en unos segundos; si persiste, las notas quedan disponibles para guardarlas manualmente.');
      }
    } finally {
      setGenerating(false);
    }
  }, [roomId, doctorNotes]);

  const saveReportAndRedirect = useCallback(async () => {
    if (!editedReport || !reportData) return;
    setSaving(true);

    try {
      await fetchApi(`/api/doctors/consultations/${roomId}/report`, {
        method: 'PATCH',
        body: {
          recordId: reportData.recordId,
          report: editedReport,
          doctorNotes,
        },
      });

      await fetchApi('/api/doctors/on-duty/complete', {
        method: 'POST',
        body: { roomId },
      });
      clearConsultationNotesDraft(roomId);
      setSaved(true);
    } catch (err) {
      logger.error('[PostConsultationReport] Save error', err);
      setError('Error al guardar el reporte');
    } finally {
      setSaving(false);
    }
  }, [editedReport, reportData, roomId, doctorNotes]);

  const updateField = useCallback((field: keyof SOAPReport, value: string) => {
    setEditedReport(prev => prev ? { ...prev, [field]: value } : null);
  }, []);

  const closeSelectedIncident = useCallback(async () => {
    if (!selectedIncidentId) return;
    setClosingIncident(true);
    setClosureMessage(null);

    const numericEvidence = {
      ...(closureEvidence.painScaleVas ? { painScaleVas: Number(closureEvidence.painScaleVas) } : {}),
      ...(closureEvidence.oxygenSaturationPct ? { oxygenSaturationPct: Number(closureEvidence.oxygenSaturationPct) } : {}),
      ...(closureEvidence.glasgowComaScale ? { glasgowComaScale: Number(closureEvidence.glasgowComaScale) } : {}),
      ...(closureEvidence.ecgStElevationMm ? { ecgStElevationMm: Number(closureEvidence.ecgStElevationMm) } : {}),
      ...(closureEvidence.peakEcgStElevationMm ? { peakEcgStElevationMm: Number(closureEvidence.peakEcgStElevationMm) } : {}),
    };

    try {
      await fetchApi('/api/doctors/clinical-safety-close-incident', {
        method: 'POST',
        body: {
          incidentId: selectedIncidentId,
          evidence: {
            ...numericEvidence,
            hasThunderclapOnset: closureEvidence.hasThunderclapOnset,
            hasNewFocalDeficits: closureEvidence.hasNewFocalDeficits,
            hasMeningism: closureEvidence.hasMeningism,
            isImmunodeficient: closureEvidence.isImmunodeficient,
          },
          resolutionNotes: closureEvidence.resolutionNotes || undefined,
          overrideReason: closureEvidence.overrideReason || undefined,
        },
      });

      setClosedIncidentIds((current) => [...new Set([...current, selectedIncidentId])]);
      setClosureMessage('Incidente clínico resuelto con control CEEDS.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setClosureMessage('CEEDS bloqueó el cierre: falta evidencia o corresponde escalar el incidente.');
      } else {
        logger.error('[PostConsultationReport] Clinical incident close error', err);
        setClosureMessage('No se pudo resolver el incidente clínico.');
      }
    } finally {
      setClosingIncident(false);
    }
  }, [closureEvidence, selectedIncidentId]);

  useEffect(() => {
    const draft = readConsultationNotesDraft(roomId);
    if (!draft?.notes) return;
    setDoctorNotes(current => current || draft.notes);
  }, [roomId]);

  // Warn before navigating away with unsaved edits
  useEffect(() => {
    if (!editedReport || saved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [editedReport, saved]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-am-surface-50 flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-am-surface-300 border-t-am-doctor-600 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-am-surface-50 text-am-surface-800">
      {/* Header */}
      <header className="border-b border-am-surface-200 bg-white shadow-am-sm sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold text-am-surface-900">Reporte de consulta</h1>
            <p className="text-xs text-am-surface-400 mt-0.5">Sala {roomId}</p>
          </div>
          <div className="flex items-center gap-3">
            {saved ? (
              <span className="flex items-center gap-2 text-sm text-am-doctor-600">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                Guardado
              </span>
            ) : (
              <a
                href="/doctors/dashboard"
                className="text-sm text-am-surface-500 hover:text-am-surface-700 transition-colors"
              >
                Omitir
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8 space-y-8">
        {/* Doctor Notes */}
        {!reportData && (
          <section>
            <label className="block text-sm font-medium text-am-surface-700 mb-2">
              Notas del doctor (opcional)
            </label>
            <textarea
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              placeholder="Impresiones diagnósticas, indicaciones adicionales, observaciones..."
              className="w-full h-32 bg-white border border-am-surface-200 rounded-xl shadow-am-sm px-4 py-3 text-sm text-am-surface-800 placeholder:text-am-surface-400 focus:outline-none focus:ring-1 focus:ring-am-doctor-500 focus:border-am-doctor-500 resize-none"
            />
            <p className="text-xs text-am-surface-400 mt-1.5">
              Estas notas se integrarán con la transcripción y anamnesis para generar el reporte SOAP.
            </p>
          </section>
        )}

        {/* Generate Button */}
        {!reportData && (
          <button
            onClick={generateReport}
            disabled={generating}
            className="w-full py-3 rounded-xl shadow-am-sm text-sm font-medium transition-colors flex items-center justify-center gap-2 bg-am-primary-600 hover:bg-am-primary-700 text-white disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? (
              <>
                <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Generando reporte con IA...
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                </svg>
                Generar reporte SOAP
              </>
            )}
          </button>
        )}

        {/* Error */}
        {error && (
          <div className="rounded-xl shadow-am-sm bg-red-50 border border-red-200 p-4">
            <p className="text-sm text-red-700">{error}</p>
          </div>
        )}

        {/* Report */}
        {editedReport && reportData && (
          <>
            {/* Chief Complaint */}
            {reportData.chiefComplaint && (
              <div className="rounded-xl shadow-am-sm bg-white border border-am-surface-200 p-4">
                <h3 className="text-xs font-semibold text-am-surface-500 uppercase tracking-wider mb-1">
                  Motivo de consulta
                </h3>
                <p className="text-sm text-am-surface-900">{reportData.chiefComplaint}</p>
              </div>
            )}

            {/* SOAP Sections */}
            <div className="space-y-6">
              <SOAPSection
                label="S — Subjetivo"
                description="Motivo de consulta, relato del paciente, síntomas referidos"
                value={editedReport.subjective}
                onChange={(v) => updateField('subjective', v)}
              />
              <SOAPSection
                label="O — Objetivo"
                description="Hallazgos del examen, signos vitales, estudios complementarios"
                value={editedReport.objective}
                onChange={(v) => updateField('objective', v)}
              />
              <SOAPSection
                label="A — Evaluación"
                description="Impresión clínica, diagnósticos diferenciales"
                value={editedReport.assessment}
                onChange={(v) => updateField('assessment', v)}
              />
              <SOAPSection
                label="P — Plan"
                description="Tratamiento, estudios, derivaciones, seguimiento"
                value={editedReport.plan}
                onChange={(v) => updateField('plan', v)}
              />
            </div>

            {/* Differential Diagnosis */}
            {reportData.differentialDiagnosis.length > 0 && (
              <div className="rounded-xl shadow-am-sm bg-white border border-am-surface-200 p-4">
                <h3 className="text-xs font-semibold text-am-surface-500 uppercase tracking-wider mb-2">
                  Diagnósticos diferenciales
                </h3>
                <ul className="space-y-1">
                  {reportData.differentialDiagnosis.map((dx, i) => (
                    <li key={i} className="text-sm text-am-surface-700 flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 rounded-full bg-am-surface-400 shrink-0" />
                      {dx}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Follow-up */}
            {reportData.followUpRecommendations.length > 0 && (
              <div className="rounded-xl shadow-am-sm bg-white border border-am-surface-200 p-4">
                <h3 className="text-xs font-semibold text-am-surface-500 uppercase tracking-wider mb-2">
                  Seguimiento
                </h3>
                <ul className="space-y-1">
                  {reportData.followUpRecommendations.map((rec, i) => (
                    <li key={i} className="text-sm text-am-surface-700 flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 rounded-full bg-am-doctor-600 shrink-0" />
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Metadata */}
            <div className="flex items-center justify-between text-xs text-am-surface-400 pt-2 border-t border-am-surface-200">
              <span>
                Generado por IA ({reportData.provider}) · Confianza: {reportData.confidence}%
              </span>
              <span>Revisado por el doctor antes de guardar</span>
            </div>

            {/* Save / Post-save actions */}
            {saved ? (
              <div className="space-y-4 pt-4">
                <div className="rounded-xl bg-am-doctor-50 border border-am-doctor-200 p-4 flex items-center gap-3">
                  <svg className="w-5 h-5 text-am-doctor-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                  <p className="text-sm text-am-doctor-800 font-medium">Reporte guardado exitosamente</p>
                </div>

                {reportData.activeClinicalIncidents.length > 0 && (
                  <div className="rounded-xl bg-white border border-am-surface-200 shadow-am-sm p-4 space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-am-surface-900">Cierre clínico CEEDS</h3>
                      <p className="text-xs text-am-surface-500 mt-1">
                        Incidentes activos del paciente requieren evidencia clínica antes de resolver.
                      </p>
                    </div>

                    <select
                      value={selectedIncidentId}
                      onChange={(event) => setSelectedIncidentId(event.target.value)}
                      className="w-full h-10 rounded-lg border border-am-surface-200 bg-white px-3 text-sm text-am-surface-800"
                    >
                      {reportData.activeClinicalIncidents.map((incident) => (
                        <option
                          key={incident.id}
                          value={incident.id}
                          disabled={closedIncidentIds.includes(incident.id)}
                        >
                          {incident.conditionDisplay} · {incident.setting} · {incident.severity}
                        </option>
                      ))}
                    </select>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        value={closureEvidence.painScaleVas}
                        onChange={(event) => setClosureEvidence((current) => ({ ...current, painScaleVas: event.target.value }))}
                        type="number"
                        min="0"
                        max="10"
                        placeholder="VAS 0-10"
                        className="h-10 rounded-lg border border-am-surface-200 px-3 text-sm"
                      />
                      <input
                        value={closureEvidence.oxygenSaturationPct}
                        onChange={(event) => setClosureEvidence((current) => ({ ...current, oxygenSaturationPct: event.target.value }))}
                        type="number"
                        min="0"
                        max="100"
                        placeholder="SpO2 %"
                        className="h-10 rounded-lg border border-am-surface-200 px-3 text-sm"
                      />
                      <input
                        value={closureEvidence.glasgowComaScale}
                        onChange={(event) => setClosureEvidence((current) => ({ ...current, glasgowComaScale: event.target.value }))}
                        type="number"
                        min="3"
                        max="15"
                        placeholder="Glasgow"
                        className="h-10 rounded-lg border border-am-surface-200 px-3 text-sm"
                      />
                      <input
                        value={closureEvidence.ecgStElevationMm}
                        onChange={(event) => setClosureEvidence((current) => ({ ...current, ecgStElevationMm: event.target.value }))}
                        type="number"
                        min="0"
                        step="0.1"
                        placeholder="ST actual mm"
                        className="h-10 rounded-lg border border-am-surface-200 px-3 text-sm"
                      />
                      <input
                        value={closureEvidence.peakEcgStElevationMm}
                        onChange={(event) => setClosureEvidence((current) => ({ ...current, peakEcgStElevationMm: event.target.value }))}
                        type="number"
                        min="0"
                        step="0.1"
                        placeholder="ST pico mm"
                        className="h-10 rounded-lg border border-am-surface-200 px-3 text-sm"
                      />
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {[
                        ['hasThunderclapOnset', 'Inicio thunderclap'],
                        ['hasNewFocalDeficits', 'Déficit focal nuevo'],
                        ['hasMeningism', 'Meningismo'],
                        ['isImmunodeficient', 'Inmunodeficiencia'],
                      ].map(([key, label]) => (
                        <label key={key} className="flex items-center gap-2 text-sm text-am-surface-700">
                          <input
                            type="checkbox"
                            checked={Boolean(closureEvidence[key as keyof ClinicalClosureEvidence])}
                            onChange={(event) => setClosureEvidence((current) => ({
                              ...current,
                              [key]: event.target.checked,
                            }))}
                            className="h-4 w-4 rounded border-am-surface-300"
                          />
                          {label}
                        </label>
                      ))}
                    </div>

                    <textarea
                      value={closureEvidence.resolutionNotes}
                      onChange={(event) => setClosureEvidence((current) => ({ ...current, resolutionNotes: event.target.value }))}
                      placeholder="Notas de resolución"
                      rows={2}
                      className="w-full rounded-lg border border-am-surface-200 px-3 py-2 text-sm resize-y"
                    />

                    <textarea
                      value={closureEvidence.overrideReason}
                      onChange={(event) => setClosureEvidence((current) => ({ ...current, overrideReason: event.target.value }))}
                      placeholder="Justificación médica si corresponde superar el bloqueo"
                      rows={2}
                      className="w-full rounded-lg border border-am-surface-200 px-3 py-2 text-sm resize-y"
                    />

                    {closureMessage && (
                      <p className="text-sm text-am-surface-700">{closureMessage}</p>
                    )}

                    <button
                      onClick={closeSelectedIncident}
                      disabled={closingIncident || !selectedIncidentId || closedIncidentIds.includes(selectedIncidentId)}
                      className="w-full py-3 rounded-xl shadow-am-sm text-sm font-medium text-white bg-am-surface-900 hover:bg-am-surface-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {closingIncident ? 'Evaluando CEEDS...' : 'Resolver incidente'}
                    </button>
                  </div>
                )}

                <div className="flex gap-3">
                  <a
                    href="/doctors/dashboard"
                    className="flex-1 py-3 rounded-xl shadow-am-sm text-sm font-medium text-center text-am-surface-500 bg-white border border-am-surface-200 hover:bg-am-surface-100 transition-colors"
                  >
                    Ir a agenda
                  </a>
                  <button
                    onClick={() => {
                      if (doctorCountry === 'BR') {
                        if (externalProviderEnabled) {
                          setShowMemedWidget(true);
                        } else if (reportData?.patientId) {
                          window.location.href = `/doctors/prescriptions?patientId=${encodeURIComponent(reportData.patientId)}`;
                        }
                        return;
                      }
                      setShowPrescriptionModal(true);
                    }}
                    className="flex-1 py-3 rounded-xl shadow-am-sm text-sm font-medium text-white bg-am-doctor-600 hover:bg-am-doctor-700 transition-colors flex items-center justify-center gap-2"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    {doctorCountry === 'BR' ? 'Emitir receita' : 'Emitir receta'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-3 pt-4">
                <a
                  href="/doctors/dashboard"
                  className="flex-1 py-3 rounded-xl shadow-am-sm text-sm font-medium text-center text-am-surface-500 bg-white border border-am-surface-200 hover:bg-am-surface-100 transition-colors"
                >
                  Descartar
                </a>
                <button
                  onClick={saveReportAndRedirect}
                  disabled={saving}
                  className="flex-1 py-3 rounded-xl shadow-am-sm text-sm font-medium text-white bg-am-primary-600 hover:bg-am-primary-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                >
                  {saving ? (
                    <div className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    'Guardar reporte'
                  )}
                </button>
              </div>
            )}
          </>
        )}

        {/* Memed Widget (Brazil official digital prescription) */}
        {showMemedWidget && doctorCountry === 'BR' && externalProviderEnabled && reportData?.patientId && (
          <MemedPrescriptionWidget
            patientId={reportData.patientId}
            onPrescriptionSaved={async (prescriptionId) => {
              await fetchApi('/api/doctors/prescriptions/memed-event', {
                method: 'POST',
                body: {
                  action: 'issued',
                  patientId: reportData.patientId,
                  prescriptionId,
                },
              });
            }}
            onPrescriptionDeleted={async (prescriptionId) => {
              await fetchApi('/api/doctors/prescriptions/memed-event', {
                method: 'POST',
                body: {
                  action: 'deleted',
                  patientId: reportData.patientId,
                  prescriptionId,
                },
              });
            }}
            onClose={() => setShowMemedWidget(false)}
          />
        )}

        {/* Prescription Modal (Argentina) */}
        {showPrescriptionModal && doctorCountry !== 'BR' && reportData?.patientId && (
          <PrescriptionCreateModal
            patientId={reportData.patientId as UUID}
            doctorCareCountry={doctorCountry ?? undefined}
            onClose={() => setShowPrescriptionModal(false)}
            onSaved={() => {
              setShowPrescriptionModal(false);
              window.location.href = '/doctors/dashboard';
            }}
            addPrescription={(p) => prescriptionService.create(reportData.patientId, {
              ...p,
              patient_id: reportData.patientId as UUID,
            })}
            issuePrescription={async (id) => {
              await prescriptionService.issue(id);
            }}
            updatePrescription={async () => {}}
            submitLabel="Emitir receta"
          />
        )}
      </main>
    </div>
  );
}

function SOAPSection({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between mb-1.5">
        <h3 className="text-sm font-semibold text-am-surface-900">{label}</h3>
        <span className="text-[10px] text-am-surface-400">{description}</span>
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        className="w-full bg-white border border-am-surface-200 rounded-xl shadow-am-sm px-4 py-3 text-sm text-am-surface-800 focus:outline-none focus:ring-1 focus:ring-am-doctor-500 focus:border-am-doctor-500 resize-y leading-relaxed"
      />
    </div>
  );
}
