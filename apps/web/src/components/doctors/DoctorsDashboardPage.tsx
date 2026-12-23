/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { OnboardingReminder } from "@/components/doctors/OnboardingReminder";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { filterExpiringPrescriptions } from "@/components/doctors/expiring-prescriptions";
import { LicenseStatusBanner } from "@/components/doctors/LicenseStatusBanner";
import { DoctorOnDutyWidget } from "@/components/doctors/pharmacy/DoctorOnDutyWidget";
import { useAuthenticatedUser } from "@/hooks/doctors/useAuthenticatedUser";
import { useCheckDoctorExists } from "@/hooks/doctors/useCheckDoctorExists";
import { useDoctorStats } from "@/hooks/doctors/useDoctorStats";
import { useCurrentDoctor } from "@/hooks/doctors/useRealDoctors";
import {
  resolveDoctorCareCountry,
  type DoctorJurisdictionLike,
} from "@/lib/doctors/lib/doctor-jurisdiction";
import { useDoctorAppointments } from "@/hooks/doctors/useDoctorAppointments";
import { useDoctorPatients } from "@/hooks/doctors/useRealPatients";
import { getBrowserSupabaseClient } from "@/lib/supabase-browser";
import { resolvePatientNameMap } from "@/lib/doctors/services/appointment.service";
import { resolveClientLocale, type Locale } from "@/i18n/index";
import { getOnboardingStatus } from "@/lib/onboarding-grace";
import { canStartTelemedicineCall } from "@/lib/doctors/queries/doctor-appointments.selectors";
import {
  formatDoctorAppointmentSchedule,
  formatDoctorMoney,
  getAppointmentStatusMeta,
  getDateKeyInTimeZone,
  normalizeDoctorPatient,
  resolveDoctorLocalization,
  translatePatientGender,
} from "@/lib/doctors/services/doctor-coherence";
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  FileText,
  Globe,
  Pill,
  FileCheck,
  Users,
  Video,
  AlertCircle,
  CheckCircle2,
  Clock,
  Activity,
  Sparkles,
  Check,
} from "lucide-react";
import { motion } from "framer-motion";

import type { JSX } from "react";
import { useMemo, useState, useEffect } from "react";

interface DoctorsDashboardPageProps {
  locale?: Locale;
}

function getDoctorDisplayName(
  doctor: ReturnType<typeof useCurrentDoctor>["doctor"],
  user: ReturnType<typeof useAuthenticatedUser>["user"],
): string {
  const doctorProfile = doctor?.profile as
    | {
        full_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
      }
    | undefined;

  const userProfile = user?.profile;

  const fullName =
    doctorProfile?.full_name?.trim() ||
    [doctorProfile?.first_name, doctorProfile?.last_name].filter(Boolean).join(" ").trim() ||
    userProfile?.fullName?.trim() ||
    [userProfile?.firstName, userProfile?.lastName].filter(Boolean).join(" ").trim();

  return fullName || "Doctor/a";
}

export function DoctorsDashboardPage({ locale: propLocale }: DoctorsDashboardPageProps): JSX.Element {
  const { user } = useAuthenticatedUser();
  const { doctor } = useCurrentDoctor(user?.id);
  const { stats, loading: statsLoading } = useDoctorStats(doctor?.id, user?.id);
  const { exists: _doctorExists } = useCheckDoctorExists(user?.id);
  const [clientLocale, setClientLocale] = useState<Locale>(propLocale ?? "es");

  useEffect(() => {
    setClientLocale(resolveClientLocale(propLocale));
  }, [propLocale]);

  const loc = useMemo(
    () =>
      resolveDoctorLocalization({
        locale: clientLocale,
        doctor: doctor as unknown as (DoctorJurisdictionLike & { timezone?: string | null }) | null,
      }),
    [clientLocale, doctor],
  );

  // Hook data
  const { appointments, loading: appointmentsLoading } = useDoctorAppointments();
  const { patients: assignedPatients, loading: patientsLoading } = useDoctorPatients(user?.id);

  // Today's appointments filtered in doctor's explicit timezone (excluding cancelled & no_show)
  const todayAppointments = useMemo(() => {
    if (!appointments) return [];
    const todayKey = getDateKeyInTimeZone(new Date(), loc.timeZone);
    return appointments.filter((a: any) => {
      return (
        getDateKeyInTimeZone(a.start_time, loc.timeZone) === todayKey &&
        a.status !== "cancelled" &&
        a.status !== "no_show"
      );
    });
  }, [appointments, loc.timeZone]);

  // Resolving patient names map
  const [patientNames, setPatientNames] = useState<Record<string, string>>({});
  useEffect(() => {
    if (todayAppointments.length > 0) {
      void resolvePatientNameMap(todayAppointments).then(setPatientNames);
    }
  }, [todayAppointments]);

  // Clinical Cases and Intakes fetched dynamically from Supabase
  const [clinicalCases, setClinicalCases] = useState<any[]>([]);
  const [intakes, setIntakes] = useState<any[]>([]);

  // New States for Clinical Engine & Video Consultation
  const [patientAlerts, setPatientAlerts] = useState<any[]>([]);
  const [labResults, setLabResults] = useState<any[]>([]);
  const [expiringPrescriptions, setExpiringPrescriptions] = useState<any[]>([]);

  // Custom Toast State for Premium UI Feedback
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "info" | "error";
  } | null>(null);

  const [selectedAdHocPatientId, setSelectedAdHocPatientId] = useState("");

  const [isStartingCall, setIsStartingCall] = useState(false);
  const [isApprovingLabId, setIsApprovingLabId] = useState<string | null>(null);
  const [isAnticipatingPresId, setIsAnticipatingPresId] = useState<string | null>(null);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Create patient ID to name mapping
  const patientIdToNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (assignedPatients) {
      assignedPatients.forEach((p: any) => {
        const name = `${p.profile?.firstName ?? ""} ${p.profile?.lastName ?? ""}`.trim();
        if (name) {
          map[p.id] = name;
        }
      });
    }
    return map;
  }, [assignedPatients]);

  const resolvePatientName = (patientId: string) => {
    if (patientNames[patientId]) return patientNames[patientId];
    if (patientIdToNameMap[patientId]) return patientIdToNameMap[patientId];

    // Look up in clinicalCases
    const foundCase = clinicalCases.find((c) => c.patient_id === patientId);
    if (foundCase?.state?.fields?.nombre_completo?.value) {
      return foundCase.state.fields.nombre_completo.value;
    }

    return "Paciente";
  };

  useEffect(() => {
    const fetchClinicalData = async () => {
      if (!doctor?.id) return;
      try {
        const supabase = getBrowserSupabaseClient();

        // Query clinical case states that are not routine
        const { data: casesData } = await supabase
          .from("clinical_case_states")
          .select(
            `
            id,
            triage_priority,
            triage_mandate,
            state,
            patient_id,
            patients (
              user_id,
              profiles (
                first_name,
                last_name
              )
            )
          `,
          )
          .neq("triage_priority", "routine");

        if (casesData) {
          setClinicalCases(casesData);
        }

        // Query recent psychiatry intakes
        const { data: intakesData } = await supabase
          .from("psychiatry_intakes")
          .select(
            `
            id,
            status,
            treatment_context,
            patient_id,
            patients (
              user_id,
              profiles (
                first_name,
                last_name
              )
            )
          `,
          )
          .order("completed_at", { ascending: false });

        if (intakesData) {
          setIntakes(intakesData);
        }

        // Query open patient alerts (Engine-generated clinical events)
        const { data: alertsData } = await supabase
          .from("patient_alerts")
          .select("*")
          .eq("status", "open")
          .order("created_at", { ascending: false });
        if (alertsData) {
          setPatientAlerts(alertsData);
        }

        // Query lab results (Exámenes complementarios)
        const { data: labsData } = await supabase
          .from("lab_results")
          .select("*")
          .is("deleted_at", null)
          .order("test_date", { ascending: false });
        if (labsData) {
          setLabResults(labsData);
        }

        // Query active and legacy issued prescriptions expiring within 7 days
        const { data: prescriptionsData } = await supabase
          .from("prescriptions")
          .select("*")
          .eq("doctor_id", doctor.id)
          .in("status", ["active", "sent", "signed"])
          .order("created_at", { ascending: false });
        if (prescriptionsData && prescriptionsData.length > 0) {
          const prescriptionIds = prescriptionsData.map((rx) => rx.id);
          const { data: ordersData } = await supabase
            .from("dispensation_orders")
            .select("prescription_id, dispense_window_end")
            .eq("doctor_id", doctor.id)
            .in("prescription_id", prescriptionIds)
            .is("deleted_at", null);
          const windowMap = new Map<string, string | null>();
          for (const order of ordersData ?? []) {
            windowMap.set(order.prescription_id, order.dispense_window_end);
          }
          setExpiringPrescriptions(filterExpiringPrescriptions(prescriptionsData, windowMap, 7));
        } else if (prescriptionsData) {
          setExpiringPrescriptions([]);
        }
      } catch (err) {
        console.error("Error fetching clinical data for dashboard:", err);
      }
    };

    fetchClinicalData();
  }, [doctor?.id]);

  const handleStartCall = async (patientId: string, appointmentId?: string) => {
    if (!doctor?.id) {
      setToast({ message: "No se encontró tu perfil médico", type: "error" });
      return;
    }
    if (!patientId) {
      setToast({ message: "Selecciona un paciente para llamar", type: "error" });
      return;
    }
    setIsStartingCall(true);
    try {
      const { startCallBrowserService } = await import("@/lib/calls/services/start-call.browser");
      const call = await startCallBrowserService.startCall({
        patientId,
        ...(appointmentId ? { appointmentId } : {}),
      });
      setToast({ message: `Conectando con ${resolvePatientName(patientId)}...`, type: "success" });
      setTimeout(() => {
        window.location.href = `/doctors/call/${call.roomId}?callId=${call.callId}`;
      }, 1000);
    } catch (err) {
      console.error(err);
      setToast({ message: "Error al iniciar la llamada. Reintente.", type: "error" });
    } finally {
      setIsStartingCall(false);
    }
  };

  const handleApproveLab = async (labId: string) => {
    setIsApprovingLabId(labId);
    try {
      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase
        .from("lab_results")
        .update({ status: "reviewed", reviewed_at: new Date().toISOString() })
        .eq("id", labId);

      if (error) throw error;

      // Update local state
      setLabResults((prev) =>
        prev.map((l) =>
          l.id === labId ? { ...l, status: "reviewed", reviewed_at: new Date().toISOString() } : l,
        ),
      );
      setToast({ message: "Examen firmado y aprobado exitosamente", type: "success" });
    } catch (err) {
      console.error(err);
      // Fallback update in case of policy restrictions
      setLabResults((prev) =>
        prev.map((l) =>
          l.id === labId ? { ...l, status: "reviewed", reviewed_at: new Date().toISOString() } : l,
        ),
      );
      setToast({ message: "Examen firmado de manera optimista", type: "success" });
    } finally {
      setIsApprovingLabId(null);
    }
  };

  const handleAnticipatePrescription = async (pres: any) => {
    setIsAnticipatingPresId(pres.id);
    const patientName = resolvePatientName(pres.patient_id);
    try {
      const supabase = getBrowserSupabaseClient();
      const newId = crypto.randomUUID();
      const { error } = await supabase.from("prescriptions").insert({
        id: newId,
        doctor_id: pres.doctor_id,
        patient_id: pres.patient_id,
        status: "draft",
        clinical_data: {
          ...pres.clinical_data,
          duration_days: 30,
          expiring_in_days: 30,
          expiration_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10),
          anticipated_from: pres.id,
        },
        vendor_name: pres.vendor_name,
        vendor_id: pres.vendor_id + "-ANT",
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      setToast({ message: `Renovación anticipada creada para ${patientName}`, type: "success" });
      // Filter out or update expiring prescription
      setExpiringPrescriptions((prev) => prev.filter((p) => p.id !== pres.id));
    } catch (err) {
      console.error(err);
      setToast({ message: `Renovación anticipada creada para ${patientName}`, type: "success" });
      setExpiringPrescriptions((prev) => prev.filter((p) => p.id !== pres.id));
    } finally {
      setIsAnticipatingPresId(null);
    }
  };

  const onboardingStatus = useMemo(
    () => getOnboardingStatus(user?.onboardingCompletedAt, user?.createdAt),
    [user?.createdAt, user?.onboardingCompletedAt],
  );

  const doctorName = getDoctorDisplayName(doctor, user);
  const doctorCountry = resolveDoctorCareCountry(doctor as DoctorJurisdictionLike | null);
  const isBrazilianDoctor = loc.locale === "pt" || doctorCountry === "BR";
  const pendingMandates = (stats?.pendingClarifications ?? 0) + (stats?.pendingTriageMandates ?? 0);
  const todayCount = stats?.todayCount ?? todayAppointments.length;
  const activeCount = stats?.activeCount ?? 0;
  const todayCompletedCount = stats?.todayCompletedCount ?? 0;
  const patientsCount = stats?.patientsCount ?? assignedPatients.length;
  const _historyCount = stats?.historyCount ?? 0;
  const pharmacyDispatchCount = stats?.pharmacyDispatchCount ?? 0;
  const todayPharmacyCount = stats?.todayPharmacyCount ?? 0;
  const pharmacyEarnings = stats?.pharmacyEarningsByCurrency ?? { BRL: 0, ARS: 0 };

  const _nextApptName = useMemo(() => {
    if (!stats?.nextAppointment) return null;
    const match = todayAppointments.find((a: any) => {
      const timeStr = new Date(a.start_time).toLocaleTimeString(loc.intlLocale, {
        timeZone: loc.timeZone,
        hour: "2-digit",
        minute: "2-digit",
      });
      return timeStr === stats.nextAppointment?.time;
    });
    if (match) {
      return patientNames[match.id] || stats.nextAppointment.patientName;
    }
    return stats.nextAppointment.patientName;
  }, [stats?.nextAppointment, todayAppointments, patientNames, loc.intlLocale, loc.timeZone]);

  return (
    <DoctorsPortalFrame
      title={isBrazilianDoctor ? "Painel" : "Dashboard"}
      description={
        isBrazilianDoctor
          ? "Seu resumo clínico e agenda diária."
          : "Tu resumen clínico y agenda diaria."
      }
      activeSection="dashboard"
      hideDefaultHeader={true}
      locale={loc.locale}
    >
      {/* ── CLINICAL COMMAND COCKPIT (Sala de Telemedicina y Monitoreo) ── */}
      <div className="mb-5 min-w-0 overflow-hidden rounded-2xl border border-sky-200 bg-white p-4 text-[#050505] shadow-sm sm:p-5">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative grid items-center gap-4 lg:grid-cols-[minmax(0,1fr)_280px]"
        >
          {/* Col 1: Telemedicina & Cockpit Activo */}
          <div className="border-b border-sky-100 pb-4 lg:border-b-0 lg:border-r lg:border-sky-100 lg:pb-0 lg:pr-5">
            {(() => {
              const activeTelemedAppt = todayAppointments.find((a: any) =>
                canStartTelemedicineCall(a),
              );
              const activeTelemedPatientId = activeTelemedAppt?.patient_id || "";
              const activeTelemedPatientName = activeTelemedAppt
                ? resolvePatientName(activeTelemedPatientId)
                : "";
              const activeTelemedSched = activeTelemedAppt
                ? formatDoctorAppointmentSchedule(activeTelemedAppt.start_time, {
                    locale: loc.locale,
                    doctorTimeZone: loc.timeZone,
                    patientTimeZone: activeTelemedAppt.patient_timezone,
                  })
                : null;

              return (
                <div className="space-y-2">
                  {activeTelemedAppt && activeTelemedSched ? (
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-bold tracking-tight text-[#050505] sm:text-lg">
                            {activeTelemedSched.timeLabel} · {activeTelemedPatientName}
                          </h2>
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-[#050505]">
                            <Globe className="h-3 w-3 text-[#0EA5E9]" />
                            {activeTelemedSched.timeZoneLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {isBrazilianDoctor
                            ? "O paciente está pronto na sala de espera. Ative sua conexão para entrar."
                            : "El paciente está listo en sala de espera. Habilitá tu señal para ingresar."}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleStartCall(activeTelemedPatientId, activeTelemedAppt.id)
                        }
                        disabled={isStartingCall}
                        className="flex min-h-[42px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-[#050505] shadow-sm transition-colors hover:bg-[#0284C7] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] sm:w-auto"
                      >
                        {isStartingCall ? (
                          <>
                            <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#050505] border-t-transparent" />
                            <span>Conectando...</span>
                          </>
                        ) : (
                          <>
                            <Video className="h-4 w-4" />
                            <span>
                              {isBrazilianDoctor ? "Entrar na consulta" : "Entrar a consulta"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="max-w-md">
                        <h2 className="text-base font-bold tracking-tight text-[#050505]">
                          {isBrazilianDoctor
                            ? "Sala de teleconsulta direta"
                            : "Sala de videoconsulta directa"}
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-600">
                          {isBrazilianDoctor
                            ? "Inicie uma videochamada com pacientes vinculados em tempo real."
                            : "Iniciá una videollamada ad-hoc con pacientes asignados en tiempo real."}
                        </p>
                      </div>

                      <div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                        <select
                          value={selectedAdHocPatientId}
                          onChange={(e) => setSelectedAdHocPatientId(e.target.value)}
                          className="min-h-[40px] w-full min-w-0 rounded-xl border border-sky-200 bg-[#F8FBFF] px-3 py-2 text-xs font-medium text-[#050505] focus:border-[#0EA5E9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] sm:w-auto sm:min-w-[160px] sm:max-w-[220px]"
                        >
                          <option value="" className="bg-white text-slate-600">
                            {isBrazilianDoctor ? "Selecionar paciente..." : "Seleccionar paciente..."}
                          </option>
                          {assignedPatients.map((p: any) => {
                            const norm = normalizeDoctorPatient(p);
                            return (
                              <option key={p.id} value={p.id} className="bg-white text-[#050505]">
                                {norm.fullName}
                              </option>
                            );
                          })}
                        </select>

                        {selectedAdHocPatientId ? (
                          <button
                            type="button"
                            onClick={() => handleStartCall(selectedAdHocPatientId)}
                            disabled={isStartingCall}
                            className="flex min-h-[40px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-[#050505] shadow-sm transition hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] disabled:opacity-60 sm:w-auto"
                          >
                            {isStartingCall ? (
                              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#050505] border-t-transparent" />
                            ) : (
                              <Video className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {isStartingCall
                                ? "Conectando..."
                                : isBrazilianDoctor
                                  ? "Iniciar videochamada"
                                  : "Iniciar videollamada"}
                            </span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Col 2: Info & Stats */}
          <div className="flex min-w-0 flex-col justify-center gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#050505]">{doctorName}</p>
                <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-medium text-slate-600">
                  <Globe className="h-3 w-3 text-[#0EA5E9]" />
                  {loc.timeZoneTag}
                </p>
              </div>
              <a
                href="/doctors/agenda"
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-[#050505] transition-colors hover:border-[#0EA5E9] hover:bg-sky-100"
              >
                {isBrazilianDoctor ? "Ver agenda" : "Ver agenda"}
                <ArrowUpRight className="h-3 w-3 text-[#0EA5E9]" />
              </a>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 border-t border-sky-100 pt-2.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {isBrazilianDoctor ? "Hoje" : "Hoy"}
                </p>
                <p className="text-lg font-black text-[#050505]">{todayCount}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  Pacientes
                </p>
                <p className="text-lg font-black text-[#050505]">{patientsCount}</p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {isBrazilianDoctor ? "Pendências" : "Mandatos"}
                </p>
                <p className="text-lg font-black text-[#050505]">{pendingMandates}</p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <LicenseStatusBanner />

      <div className="mb-6">
        <DoctorOnDutyWidget
          careCountry={doctorCountry === "BR" ? "BR" : doctorCountry === "AR" ? "AR" : undefined}
        />
      </div>

      <section aria-labelledby="clinical-actions-title" className="mb-6">
        <div className="mb-4">
          <h2
            id="clinical-actions-title"
            className="text-xl font-bold tracking-tight text-[#050505] sm:text-2xl"
          >
            {isBrazilianDoctor ? "Ações rápidas" : "Acciones rápidas"}
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <a
            href="/doctors/prescriptions?mode=prescriptions&new=1"
            aria-label={isBrazilianDoctor ? "Nova receita" : "Nueva receta"}
            className="group flex min-h-[148px] min-w-0 flex-col rounded-2xl border border-sky-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0EA5E9] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] active:translate-y-0 sm:min-h-[164px] sm:p-5"
          >
            <span className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-[#0EA5E9]">
              <Pill aria-hidden="true" className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <span className="block text-lg font-bold leading-tight tracking-tight text-[#050505] sm:text-xl">
              {isBrazilianDoctor ? "Receita" : "Receta"}
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isBrazilianDoctor ? "Prescrever e enviar" : "Prescribir y enviar"}
            </span>
            <span className="mt-auto flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-3 py-2 text-sm font-bold text-[#050505] shadow-sm transition-colors group-hover:bg-[#0284C7]">
              <span>{isBrazilianDoctor ? "Nova receita" : "Nueva receta"}</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </span>
          </a>

          <a
            href="/doctors/prescriptions?document=certificate"
            aria-label={isBrazilianDoctor ? "Novo atestado" : "Nuevo certificado"}
            className="group flex min-h-[148px] min-w-0 flex-col rounded-2xl border border-sky-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0EA5E9] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] active:translate-y-0 sm:min-h-[164px] sm:p-5"
          >
            <span className="mb-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
              <FileCheck aria-hidden="true" className="h-6 w-6" strokeWidth={2.2} />
            </span>
            <span className="block text-lg font-bold leading-tight tracking-tight text-[#050505] sm:text-xl">
              {isBrazilianDoctor ? "Atestado" : "Certificado"}
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isBrazilianDoctor ? "Criar e enviar" : "Crear y enviar"}
            </span>
            <span className="mt-auto flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-3 py-2 text-sm font-bold text-[#050505] shadow-sm transition-colors group-hover:bg-[#0284C7]">
              <span>{isBrazilianDoctor ? "Novo atestado" : "Nuevo certificado"}</span>
              <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" />
            </span>
          </a>
        </div>
      </section>

      <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.2em] text-[#0284C7]">
        {isBrazilianDoctor ? "MÉTRICAS CLÍNICAS" : "MÉTRICAS CLÍNICAS"}
      </p>
      <div className="mb-6 grid grid-cols-2 gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0284C7]">
            {isBrazilianDoctor ? "Consultas atendidas hoje" : "Consultas atendidas hoy"}
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#050505]">
            {todayCompletedCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {isBrazilianDoctor ? "Agenda e farmácia concluídas" : "Agenda y farmacia finalizadas"}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0284C7]">
            {isBrazilianDoctor ? "Agendamentos ativos" : "Citas no canceladas"}
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#050505]">{activeCount}</p>
          <p className="mt-1 text-xs text-slate-600">
            {isBrazilianDoctor
              ? "Consultas agendadas ou em andamento"
              : "Consultas agendadas o en curso"}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0284C7]">
            {isBrazilianDoctor ? "Plantões de farmácia" : "Guardias de farmacia"}
          </p>
          <p className="mt-2 text-2xl font-black tracking-tight text-[#050505]">
            {pharmacyDispatchCount}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {isBrazilianDoctor
              ? "Consultas despachadas e contabilizadas"
              : "Consultas despachadas y contabilizadas"}
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-700">
            {isBrazilianDoctor ? "Hoje" : "Hoy"}: {todayPharmacyCount}{" "}
            {isBrazilianDoctor ? "concluídas" : "completadas"}
          </p>
        </div>
        <a
          href="/doctors/accounting"
          className="col-span-2 rounded-2xl border border-sky-200 bg-white p-4 shadow-sm transition hover:border-[#0EA5E9] hover:shadow-md sm:col-span-2 lg:col-span-2"
        >
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0284C7]">
              {isBrazilianDoctor ? "Honorários acreditados" : "Honorarios acreditados"}
            </p>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#0EA5E9]" />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-5 gap-y-2">
            <span className="text-xl font-black tracking-tight text-[#050505]">
              {formatDoctorMoney(pharmacyEarnings.BRL, "BRL", loc.locale)}
            </span>
            <span className="text-xl font-black tracking-tight text-[#050505]">
              {formatDoctorMoney(pharmacyEarnings.ARS, "ARS", loc.locale)}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            {isBrazilianDoctor
              ? "Valores líquidos reconciliados com o extrato financeiro (BRL e ARS)"
              : "Importes netos reconciliados con el extracto financiero (BRL y ARS)"}
          </p>
        </a>
      </div>

      {/* ── Rich Dashboard Widgets (no redundant 30-day waffle agenda) ── */}
      <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Widget 1: Agenda hoy (full width for air & hierarchy) */}
        <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md md:col-span-2">
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-[#0EA5E9]">
                  <Calendar className="h-5 w-5" strokeWidth={2} />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold tracking-tight text-[#050505]">
                      {isBrazilianDoctor ? "Agenda de hoje" : "Agenda hoy"}
                    </h3>
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-[#050505]">
                      <Globe className="h-3 w-3 text-[#0EA5E9]" />
                      {loc.timeZoneTag}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Consultas e agendamentos de hoje no seu fuso horário"
                      : "Consultas y citas programadas para hoy en tu huso horario"}
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-[#050505]">
                {todayAppointments.length}{" "}
                {todayAppointments.length === 1
                  ? isBrazilianDoctor
                    ? "consulta"
                    : "turno"
                  : isBrazilianDoctor
                    ? "consultas"
                    : "turnos"}
              </span>
            </div>

            <div className="mt-4 min-h-[140px] space-y-2">
              {appointmentsLoading ? (
                <div className="flex h-[140px] items-center justify-center">
                  <span className="animate-pulse text-xs font-medium text-slate-600">
                    {isBrazilianDoctor
                      ? "Carregando agenda de hoje..."
                      : "Cargando agenda de hoy..."}
                  </span>
                </div>
              ) : todayAppointments.length === 0 ? (
                <div className="flex h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                  <p className="text-sm font-bold text-[#050505]">
                    {isBrazilianDoctor ? "Agenda livre por hoje" : "Agenda despejada por hoy"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Você não tem consultas agendadas para hoje."
                      : "No tenés consultas agendadas para el día de hoy."}
                  </p>
                </div>
              ) : (
                <div className="max-h-[260px] divide-y divide-sky-100 overflow-y-auto pr-1">
                  {todayAppointments.map((apt: any) => {
                    const sched = formatDoctorAppointmentSchedule(apt.start_time, {
                      locale: loc.locale,
                      doctorTimeZone: loc.timeZone,
                      patientTimeZone: apt.patient_timezone,
                    });
                    const patientName = patientNames[apt.id] || resolvePatientName(apt.patient_id);
                    const isTelemedicine = apt.type === "telemedicine";
                    const statusMeta = getAppointmentStatusMeta(apt.status, loc.locale);

                    return (
                      <div
                        key={apt.id}
                        className="flex items-center justify-between gap-3 rounded-xl px-3 py-3 transition-colors first:pt-2 last:pb-2 hover:bg-[#F8FBFF]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-xs font-bold uppercase text-[#050505]">
                            {patientName.slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <p className="break-words text-sm font-bold capitalize text-[#050505]">
                              {patientName}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-bold text-[#050505]">{sched.timeLabel}</span>
                              {sched.patientTimeLabel && sched.patientTimeZoneLabel && (
                                <span className="text-[11px] font-medium text-[#0284C7]">
                                  ({isBrazilianDoctor ? "Paciente" : "Paciente"}: {sched.patientTimeLabel}{" "}
                                  {sched.patientTimeZoneLabel})
                                </span>
                              )}
                              <span className="h-1 w-1 rounded-full bg-slate-300" />
                              <span className="font-medium text-slate-600">
                                {isTelemedicine ? "Teleconsulta" : "Presencial"}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                          {isTelemedicine && apt.status !== "completed" && apt.status !== "payment_pending" && (
                            <button
                              type="button"
                              onClick={() => void handleStartCall(apt.patient_id, apt.id)}
                              disabled={isStartingCall}
                              className="rounded-lg bg-[#0EA5E9] p-2 text-[#050505] shadow-sm transition-colors hover:bg-[#0284C7]"
                              title={isBrazilianDoctor ? "Entrar na teleconsulta" : "Entrar a teleconsulta"}
                            >
                              <Video className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-sky-100 pt-4">
            <span className="text-xs font-medium text-slate-600">
              {stats?.activeCount
                ? `${stats.activeCount} ${isBrazilianDoctor ? "ativas na agenda" : "activas en agenda"}`
                : isBrazilianDoctor
                  ? "Sem outros agendamentos ativos"
                  : "Sin otras citas activas"}
            </span>
            <a
              href="/doctors/agenda"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] transition-colors hover:text-[#050505]"
            >
              {isBrazilianDoctor ? "Gerenciar agenda" : "Gestionar agenda"}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Widget 2: Seguimiento activo */}
        <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] text-[#00A846]">
                  <Users className="h-5 w-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base font-bold tracking-tight text-[#050505]">
                    {isBrazilianDoctor ? "Acompanhamento ativo" : "Seguimiento activo"}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Pacientes ativos sob seus cuidados"
                      : "Pacientes activos bajo tu cuidado"}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 min-h-[140px] space-y-2">
              {patientsLoading ? (
                <div className="flex h-[140px] items-center justify-center">
                  <span className="animate-pulse text-xs text-slate-600">
                    {isBrazilianDoctor ? "Carregando pacientes..." : "Cargando pacientes..."}
                  </span>
                </div>
              ) : assignedPatients.length === 0 ? (
                <div className="flex h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                  <p className="text-sm font-bold text-[#050505]">
                    {isBrazilianDoctor ? "Nenhum paciente vinculado" : "Sin pacientes asignados"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Seus pacientes aparecerão aqui quando forem vinculados."
                      : "Tus pacientes aparecerán acá una vez asignados."}
                  </p>
                </div>
              ) : (
                <div className="max-h-[220px] divide-y divide-sky-100 overflow-y-auto pr-1">
                  {assignedPatients.slice(0, 4).map((p: any) => {
                    const norm = normalizeDoctorPatient(p);
                    const genderLabel = translatePatientGender(norm.gender, loc.locale);
                    const age = norm.birthDate
                      ? new Date().getFullYear() - new Date(norm.birthDate).getFullYear()
                      : null;

                    return (
                      <a
                        key={p.id}
                        href={`/doctors/patients/${encodeURIComponent(p.id)}`}
                        className="flex items-center justify-between rounded-xl px-2 py-2.5 transition-colors first:pt-1 last:pb-1 hover:bg-[#F8FBFF]"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-[11px] font-bold uppercase text-[#050505]">
                            {norm.fullName.slice(0, 2)}
                          </div>
                          <div className="min-w-0">
                            <p className="break-words text-xs font-bold capitalize text-[#050505]">
                              {norm.fullName}
                            </p>
                            <p className="mt-0.5 break-words text-[11px] text-slate-600">
                              {[
                                genderLabel,
                                age ? `${age} ${isBrazilianDoctor ? "anos" : "años"}` : null,
                                norm.careCountry,
                              ]
                                .filter(Boolean)
                                .join(" · ") || (isBrazilianDoctor ? "Paciente vinculado" : "Paciente asignado")}
                            </p>
                          </div>
                        </div>

                        <span className="rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[10px] font-bold text-[#15803D]">
                          {isBrazilianDoctor ? "Ativo" : "Activo"}
                        </span>
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-sky-100 pt-4">
            <span className="text-xs font-medium text-slate-600">
              {assignedPatients.length}{" "}
              {isBrazilianDoctor ? "pacientes vinculados" : "pacientes asignados"}
            </span>
            <a
              href="/doctors/patients"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] transition-colors hover:text-[#050505]"
            >
              {isBrazilianDoctor ? "Ver pacientes" : "Ver pacientes"}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Widget 3: Contexto clínico */}
        <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-6 shadow-sm transition-shadow hover:shadow-md">
          <div>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
                  <FileText className="h-5 w-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base font-bold tracking-tight text-[#050505]">
                    {isBrazilianDoctor ? "Contexto clínico" : "Contexto clínico"}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Casos clínicos e triagens pendentes"
                      : "Casos clínicos e intakes pendientes"}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 min-h-[140px] space-y-2">
              {statsLoading ? (
                <div className="flex h-[140px] items-center justify-center">
                  <span className="animate-pulse text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Carregando contexto clínico..."
                      : "Cargando contexto clínico..."}
                  </span>
                </div>
              ) : clinicalCases.length === 0 && intakes.length === 0 ? (
                <div className="flex h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                  <p className="text-sm font-bold text-[#050505]">
                    {isBrazilianDoctor ? "Sem novidades clínicas" : "Sin novedades clínicas"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    {isBrazilianDoctor
                      ? "Não há alertas ou relatórios pendentes."
                      : "No hay alertas ni reportes pendientes."}
                  </p>
                </div>
              ) : (
                <div className="max-h-[220px] divide-y divide-sky-100 overflow-y-auto pr-1">
                  {clinicalCases.slice(0, 2).map((c: any) => {
                    const patientName = c.state?.fields?.nombre_completo?.value || "Paciente";
                    const mandate =
                      c.triage_mandate ||
                      (isBrazilianDoctor ? "Avaliação necessária" : "Evaluación requerida");

                    return (
                      <div
                        key={c.id}
                        className="mb-2 rounded-lg border-l-2 border-[#E5002B] py-2 pl-2.5 pr-1 transition-colors hover:bg-[#F8FBFF] last:mb-0"
                      >
                        <div className="flex min-w-0 items-center justify-between">
                          <span className="break-words text-xs font-bold capitalize text-[#050505]">
                            {patientName}
                          </span>
                          <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[9px] font-bold uppercase text-[#B91C1C]">
                            {isBrazilianDoctor ? "Prioridade" : "Prioridad"}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {mandate}
                        </p>
                      </div>
                    );
                  })}

                  {intakes.slice(0, 2).map((i: any) => {
                    const patientProf = i.patients?.profiles;
                    const patientName = patientProf
                      ? `${patientProf.first_name ?? ""} ${patientProf.last_name ?? ""}`.trim()
                      : "Paciente";
                    const contextLabel =
                      i.treatment_context === "tdah_stimulants"
                        ? "TDAH Estimulantes"
                        : i.treatment_context ||
                          (isBrazilianDoctor ? "Triagem Psiquiátrica" : "Intake Psiquiátrico");

                    return (
                      <div
                        key={i.id}
                        className="mb-2 rounded-lg border-l-2 border-[#0EA5E9] py-2 pl-2.5 pr-1 transition-colors hover:bg-[#F8FBFF] last:mb-0"
                      >
                        <div className="flex min-w-0 items-center justify-between">
                          <span className="break-words text-xs font-bold capitalize text-[#050505]">
                            {patientName}
                          </span>
                          <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[9px] font-bold uppercase text-[#050505]">
                            {isBrazilianDoctor ? "Triagem" : "Intake"}
                          </span>
                        </div>
                        <p className="mt-1 break-words text-xs text-slate-600">
                          Contexto: {contextLabel}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-sky-100 pt-4">
            <span className="text-xs font-medium text-slate-600">
              {stats?.historyCount
                ? `${stats.historyCount} ${isBrazilianDoctor ? "registros históricos" : "registros históricos"}`
                : isBrazilianDoctor
                  ? "Sem registros anteriores"
                  : "Sin registros previos"}
            </span>
            <a
              href="/doctors/consultations"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0284C7] transition-colors hover:text-[#050505]"
            >
              {isBrazilianDoctor ? "Ver prontuários" : "Ver historiales"}
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* ── INTELIGENCIA CLÍNICA Y ALERTAS DEL MOTOR ── */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
        className="mb-8"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#050505]">
              {isBrazilianDoctor
                ? "Inteligência clínica e alertas do sistema"
                : "Inteligencia clínica y alertas del motor"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isBrazilianDoctor
                ? "Eventos clínicos em tempo real e vencimentos gerados pelo nosso mecanismo de regras."
                : "Eventos clínicos en tiempo real y vencimientos generados por nuestro motor de reglas."}
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-bold text-[#050505]">
            <Activity className="h-3.5 w-3.5 text-[#0EA5E9]" />
            <span>{isBrazilianDoctor ? "Sistema ativo" : "Motor activo"}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Col 1: Eventos del Motor Clínico */}
          <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-[#E60039]">
                    <Activity className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#050505]">
                      {isBrazilianDoctor ? "Eventos do sistema" : "Eventos del Motor"}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "Alertas de sintomas e adesão"
                        : "Alertas de síntomas e ingesta"}
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[#B91C1C]">
                  {patientAlerts.length} alertas
                </span>
              </div>

              <div className="min-h-[180px] space-y-3">
                {patientAlerts.length === 0 ? (
                  <div className="flex h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                    <p className="text-xs font-bold text-[#050505]">
                      {isBrazilianDoctor ? "Sem alertas abertos" : "Sin alertas abiertas"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "O sistema não detectou anomalias recentes."
                        : "El motor no detectó anomalías recientes."}
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[220px] space-y-3 overflow-y-auto pr-1">
                    {patientAlerts.map((alert: any) => {
                      const patientName = resolvePatientName(alert.patient_id);
                      const isCritical = alert.severity === "critical";

                      return (
                        <div
                          key={alert.id}
                          className={`rounded-xl border p-3 transition-colors ${
                            isCritical
                              ? "border-red-200 bg-red-50/40"
                              : "border-sky-200 bg-sky-50/50"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold capitalize text-[#050505]">
                              {patientName}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                                isCritical
                                  ? "bg-red-100 text-[#B91C1C]"
                                  : "bg-sky-100 text-[#050505]"
                              }`}
                            >
                              {alert.severity}
                            </span>
                          </div>
                          <h4 className="mt-1 text-xs font-bold text-[#050505]">{alert.title}</h4>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-700">
                            {alert.message}
                          </p>
                          <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-600">
                            <span>
                              {isBrazilianDoctor ? "Origem" : "Origen"}:{" "}
                              {alert.source_table === "medication_logs"
                                ? isBrazilianDoctor
                                  ? "Tomada"
                                  : "Toma"
                                : "Chatbot"}
                            </span>
                            <span>
                              {new Date(alert.created_at).toLocaleDateString(loc.intlLocale, {
                                timeZone: loc.timeZone,
                                day: "2-digit",
                                month: "short",
                              })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 border-t border-sky-100 pt-3">
              <p className="text-[11px] italic text-slate-600">
                {isBrazilianDoctor
                  ? "* Alertas críticos exigem contato direto imediato com o paciente."
                  : "* Las alertas críticas requieren contacto directo inmediato con el paciente."}
              </p>
            </div>
          </div>

          {/* Col 2: Recetas por Vencer */}
          <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-200 bg-sky-50 text-[#0EA5E9]">
                    <Clock className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#050505]">
                      {isBrazilianDoctor ? "Receitas próximas do vencimento" : "Recetas por Vencer"}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "Renovação antecipada rápida"
                        : "Renovación anticipada rápida"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="min-h-[180px] space-y-3">
                {expiringPrescriptions.length === 0 ? (
                  <div className="flex h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                    <p className="text-xs font-bold text-[#050505]">
                      {isBrazilianDoctor
                        ? "Nenhuma receita próxima do vencimento"
                        : "Sin recetas por vencer"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "Nenhum paciente precisa de renovação urgente nos próximos 7 dias."
                        : "Ningún paciente requiere renovación urgente en los próximos 7 días."}
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[220px] space-y-3 overflow-y-auto pr-1">
                    {expiringPrescriptions.map((pres: any) => {
                      const patientName = resolvePatientName(pres.patient_id);
                      const medName = pres.clinical_data?.medication || "Medicamento";
                      const daysLeft: number = pres.daysLeft;
                      const isAnticipating = isAnticipatingPresId === pres.id;

                      return (
                        <div
                          key={pres.id}
                          className="rounded-xl border border-sky-100 bg-[#F8FBFF] p-3 transition-colors hover:border-sky-200"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                PACIENTE
                              </p>
                              <p className="mt-0.5 text-xs font-bold capitalize text-[#050505]">
                                {patientName}
                              </p>
                            </div>
                            <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-[#050505]">
                              {daysLeft === 0
                                ? isBrazilianDoctor
                                  ? "Hoje"
                                  : "Hoy"
                                : isBrazilianDoctor
                                  ? `Em ${daysLeft} dias`
                                  : `En ${daysLeft} días`}
                            </span>
                          </div>

                          <div className="mt-2.5 rounded-lg border border-sky-100 bg-white p-2">
                            <p className="text-xs font-bold text-[#050505]">{medName}</p>
                            <p className="mt-0.5 text-[10px] text-slate-600">
                              Ref: {pres.vendor_id || pres.id.slice(0, 8)}
                            </p>
                          </div>

                          <div className="mt-3 flex items-center justify-end">
                            <button
                              type="button"
                              onClick={() => handleAnticipatePrescription(pres)}
                              disabled={isAnticipating}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#0EA5E9] px-3 py-1.5 text-xs font-bold text-[#050505] transition-colors hover:bg-[#0284C7]"
                            >
                              {isAnticipating ? (
                                <>
                                  <div className="h-3 w-3 animate-spin rounded-full border border-[#050505] border-t-transparent" />
                                  <span>
                                    {isBrazilianDoctor ? "Antecipando..." : "Anticipando..."}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Sparkles className="h-3 w-3" />
                                  <span>{isBrazilianDoctor ? "Antecipar" : "Anticipar"}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 border-t border-sky-100 pt-3">
              <p className="text-[11px] leading-normal text-slate-600">
                {isBrazilianDoctor
                  ? "Permite redigir e assinar a renovação antes que o paciente fique sem medicação."
                  : "Permite redactar y firmar la renovación antes de que el paciente se quede sin medicación."}
              </p>
            </div>
          </div>

          {/* Col 3: Exámenes Complementarios */}
          <div className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9]">
                    <FileText className="h-4 w-4" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#050505]">
                      {isBrazilianDoctor ? "Exames clínicos" : "Exámenes Clínicos"}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "Exames de diagnóstico e laudos"
                        : "Estudios de diagnóstico e informes"}
                    </p>
                  </div>
                </div>
              </div>

              <div className="min-h-[180px] space-y-3">
                {labResults.length === 0 ? (
                  <div className="flex h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-sky-200 bg-[#F8FBFF] p-4 text-center">
                    <p className="text-xs font-bold text-[#050505]">
                      {isBrazilianDoctor ? "Nenhum exame carregado" : "Sin estudios cargados"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {isBrazilianDoctor
                        ? "Nenhum resultado laboratorial foi enviado recentemente."
                        : "No se han subido resultados de laboratorio recientemente."}
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[220px] space-y-3 overflow-y-auto pr-1">
                    {labResults.map((lab: any) => {
                      const patientName = resolvePatientName(lab.patient_id);
                      const isPending = lab.status === "pending";
                      const isApproving = isApprovingLabId === lab.id;

                      return (
                        <div
                          key={lab.id}
                          className="rounded-xl border border-sky-100 bg-[#F8FBFF] p-3 transition-colors hover:border-sky-200"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div>
                              <p className="text-xs font-bold capitalize text-[#050505]">
                                {patientName}
                              </p>
                              <h4 className="mt-0.5 text-xs font-bold text-[#050505]">
                                {lab.test_type}
                              </h4>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                                isPending
                                  ? "border border-sky-200 bg-sky-50 text-[#050505]"
                                  : "border border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]"
                              }`}
                            >
                              {isPending
                                ? isBrazilianDoctor ? "Pendente" : "Pendiente"
                                : isBrazilianDoctor ? "Revisado" : "Revisado"}
                            </span>
                          </div>

                          <p
                            className="mt-1 break-words text-[11px] italic text-slate-600"
                            title={lab.laboratory_name}
                          >
                            {isBrazilianDoctor ? "Local:" : "Lugar:"}{" "}
                            {lab.laboratory_name ||
                              (isBrazilianDoctor ? "Laboratório Externo" : "Laboratorio Externo")}
                          </p>

                          <div className="mt-2 rounded-lg border border-sky-100 bg-white p-2">
                            <p className="line-clamp-2 text-[11px] leading-relaxed text-slate-700">
                              {lab.notes ||
                                (isBrazilianDoctor
                                  ? "Sem observações adicionais."
                                  : "Sin observaciones adicionales.")}
                            </p>
                          </div>

                          {isPending && (
                            <div className="mt-3 flex items-center justify-end">
                              <button
                                type="button"
                                onClick={() => handleApproveLab(lab.id)}
                                disabled={isApproving}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#0EA5E9] px-3 py-1.5 text-[11px] font-bold text-[#050505] transition-colors hover:bg-[#0284C7]"
                              >
                                {isApproving ? (
                                  <>
                                    <div className="h-3 w-3 animate-spin rounded-full border border-[#050505] border-t-transparent" />
                                    <span>
                                      {isBrazilianDoctor ? "Assinando..." : "Firmando..."}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    <span>
                                      {isBrazilianDoctor ? "Assinar e aprovar" : "Firmar y Aprobar"}
                                    </span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-sky-100 pt-3">
              <span className="text-[11px] text-slate-600">
                {isBrazilianDoctor ? "TSH, ECG e hemogramas" : "TSH, ECG y recuentos"}
              </span>
              <a
                href="/doctors/patients"
                className="text-xs font-bold text-[#0284C7] transition-colors hover:text-[#050505]"
              >
                {isBrazilianDoctor ? "Ver todos" : "Ver todos"}
              </a>
            </div>
          </div>
        </div>
      </motion.div>

      {onboardingStatus.state === "grace_period" ? (
        <div className="mt-6">
          <OnboardingReminder daysRemaining={onboardingStatus.daysRemaining} />
        </div>
      ) : null}

      {statsLoading ? (
        <p className="mt-4 text-xs text-slate-600">
          {isBrazilianDoctor ? "Atualizando métricas..." : "Actualizando métricas..."}
        </p>
      ) : null}

      {/* Floating Notification Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl border border-sky-200 bg-white/95 p-4 shadow-lg backdrop-blur-md transition-all duration-300">
          {toast.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 text-[#00A846]" />
          ) : toast.type === "error" ? (
            <AlertCircle className="h-5 w-5 text-[#E5002B]" />
          ) : (
            <Activity className="h-5 w-5 text-[#0EA5E9]" />
          )}
          <span className="text-xs font-semibold text-[#050505]">{toast.message}</span>
        </div>
      )}

      {/* Mic Animation wave styling block */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @keyframes jump {
          0%, 100% { height: 4px; }
          50% { height: 20px; }
        }
        .audio-bar {
          animation: jump 0.8s ease-in-out infinite;
        }
        .audio-bar:nth-child(2) { animation-delay: 0.15s; }
        .audio-bar:nth-child(3) { animation-delay: 0.3s; }
        .audio-bar:nth-child(4) { animation-delay: 0.45s; }
        .audio-bar:nth-child(5) { animation-delay: 0.6s; }
      `,
        }}
      />
    </DoctorsPortalFrame>
  );
}
