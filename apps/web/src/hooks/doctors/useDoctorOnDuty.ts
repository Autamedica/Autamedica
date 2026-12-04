"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { ApiError, fetchApi } from "@/lib/api-client";
import { getBrowserSupabaseClient } from "@/lib/supabase-browser";
import type {
  ClaimConsultationResult,
  DoctorOnDutyStatus,
  OnDemandQueueItem,
} from "@/lib/pharmacy/types";

export type DutyBlockedReason = "pending_approval" | "not_authorized" | "country_required";

export interface MappedDutyError {
  message: string;
  blockedReason: DutyBlockedReason | null;
}

export function mapDoctorOnDutyError(
  err: unknown,
  careCountry: "AR" | "BR" | null,
  fallback: { br: string; ar: string },
): MappedDutyError {
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const normalized = raw.trim().toLowerCase();

  if (normalized.includes("doctor_pending_clinical_approval")) {
    return {
      blockedReason: "pending_approval",
      message:
        careCountry === "BR"
          ? "Seu cadastro profissional ainda está em verificação. Assim que for aprovado, você poderá ativar o plantão."
          : "Tu matrícula profesional todavía está en verificación. Cuando sea aprobada, vas a poder activar la guardia.",
    };
  }

  if (normalized.includes("doctor_duty_change_not_authorized")) {
    return {
      blockedReason: "not_authorized",
      message:
        careCountry === "BR"
          ? "Sua conta ainda não está habilitada para ativar o plantão de farmácia."
          : "Tu cuenta todavía no está habilitada para activar la guardia de farmacia.",
    };
  }

  if (normalized.includes("care_country_credential_required")) {
    return {
      blockedReason: "country_required",
      message:
        careCountry === "BR"
          ? "Complete seu país de atuação e CRM no perfil antes de ativar o plantão."
          : "Completá tu país de ejercicio y matrícula en tu perfil antes de activar la guardia.",
    };
  }

  // Never leak raw snake_case backend error codes to clinicians.
  const looksLikeRawCode = /^[a-z0-9_]+$/.test(normalized);
  const message =
    raw && !looksLikeRawCode ? raw : careCountry === "BR" ? fallback.br : fallback.ar;

  return {
    blockedReason: null,
    message,
  };
}

interface UseDoctorOnDutyReturn {
  onDuty: boolean;
  careCountry: "AR" | "BR" | null;
  since: string | null;
  loading: boolean;
  toggling: boolean;
  canToggleDuty: boolean;
  dutyBlockedReason: DutyBlockedReason | null;
  claimingId: string | null;
  decliningId: string | null;
  queue: OnDemandQueueItem[];
  queueCount: number;
  error: string | null;
  toggleDuty: (targetState?: boolean) => Promise<boolean>;
  claimPatient: (requestId: string) => Promise<ClaimConsultationResult | null>;
  declinePatient: (requestId: string) => Promise<boolean>;
  refreshQueue: () => Promise<void>;
}

export function useDoctorOnDuty(preferredCareCountry?: "AR" | "BR"): UseDoctorOnDutyReturn {
  const [onDuty, setOnDuty] = useState<boolean>(false);
  const [careCountry, setCareCountry] = useState<"AR" | "BR" | null>(preferredCareCountry ?? null);
  const [since, setSince] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [toggling, setToggling] = useState<boolean>(false);
  const [dutyBlockedReason, setDutyBlockedReason] = useState<DutyBlockedReason | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [queue, setQueue] = useState<OnDemandQueueItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const prevQueueLengthRef = useRef<number>(0);

  useEffect(() => {
    if (preferredCareCountry) setCareCountry(preferredCareCountry);
  }, [preferredCareCountry]);

  // Fetch duty status
  const fetchStatus = useCallback(async () => {
    try {
      setError(null);
      const data = await fetchApi<DoctorOnDutyStatus>("/api/doctors/on-duty/toggle");
      setOnDuty(data.onDuty);
      setSince(data.since);
    } catch {
      // If unauthorized or not doctor, handle gracefully
      setOnDuty(false);
    } finally {
      setLoading(false);
    }
  }, []);

  // Use the protected endpoint first. On a genuine network failure only,
  // the authenticated SECURITY DEFINER RPC provides the same doctor/country/
  // approval/heartbeat/assigned-offer gates without exposing table reads.
  const fetchQueue = useCallback(async () => {
    try {
      let items: OnDemandQueueItem[];
      let resolvedCountry: "AR" | "BR" | null = null;

      try {
        const dataRes = await fetchApi<{
          queue: OnDemandQueueItem[];
          count: number;
          careCountry?: "AR" | "BR";
        }>("/api/doctors/on-duty/queue");
        items = dataRes.queue || [];
        resolvedCountry =
          dataRes.careCountry === "BR" || dataRes.careCountry === "AR" ? dataRes.careCountry : null;
      } catch (requestError) {
        // HTTP authorization/business errors must never be bypassed by fallback.
        if (requestError instanceof ApiError || !(requestError instanceof TypeError)) {
          throw requestError;
        }

        const client = getBrowserSupabaseClient() as unknown as {
          rpc: (
            functionName: string,
          ) => Promise<{ data: unknown; error: { message: string } | null }>;
        };
        const { data, error: fallbackError } = await client.rpc("get_my_pending_dispatch_offers");
        if (fallbackError) throw fallbackError;

        const rows = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
        const now = Date.now();
        items = rows
          .map((row) => {
            const careCountry =
              row.care_country === "BR" || row.care_country === "AR" ? row.care_country : null;
            const createdAt =
              typeof row.created_at === "string" ? row.created_at : new Date(now).toISOString();
            const expiresAt =
              typeof row.offer_expires_at === "string" ? row.offer_expires_at : null;
            const createdTime = new Date(createdAt).getTime();
            return {
              id: String(row.id ?? ""),
              offerId: typeof row.offer_id === "string" ? row.offer_id : null,
              expiresAt,
              pharmacyId: null,
              pharmacyName:
                careCountry === "BR"
                  ? "Farmácia / Quiosque On-Demand"
                  : "Farmacia / Kiosco On-Demand",
              patientDni: String(
                careCountry === "BR" ? (row.patient_cpf ?? "") : (row.patient_dni ?? ""),
              ),
              patientName: String(row.patient_name || "Paciente Kiosco"),
              patientPhone: String(row.patient_phone ?? ""),
              reason: String(row.symptom_summary || row.tier_requested || "Motivo não informado"),
              status: String(row.status ?? "searching") as OnDemandQueueItem["status"],
              createdAt,
              minutesWaiting: Number.isFinite(createdTime)
                ? Math.floor(Math.max(0, now - createdTime) / 60000)
                : 0,
            };
          })
          .filter((item) => Boolean(item.id && item.offerId));
        const firstCountry = rows.find(
          (row) => row.care_country === "BR" || row.care_country === "AR",
        )?.care_country;
        resolvedCountry = firstCountry === "BR" || firstCountry === "AR" ? firstCountry : null;
      }

      if (resolvedCountry) setCareCountry(resolvedCountry);
      setQueue(items);

      // Audio notification if new patients arrived in queue and doctor is on duty.
      if (onDuty && items.length > prevQueueLengthRef.current && typeof window !== "undefined") {
        try {
          const ctx = new (
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          )();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(587.33, ctx.currentTime);
          osc.frequency.setValueAtTime(880.0, ctx.currentTime + 0.1);
          gain.gain.setValueAtTime(0.15, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.3);
        } catch {
          // Audio autoplay might be blocked.
        }
      }
      prevQueueLengthRef.current = items.length;
      setDutyBlockedReason(null);
      setError(null);
    } catch (requestError) {
      const mapped = mapDoctorOnDutyError(requestError, careCountry, {
        br: "Não foi possível atualizar o radar de plantão",
        ar: "No se pudo actualizar el radar de guardia",
      });
      if (mapped.blockedReason) {
        setDutyBlockedReason(mapped.blockedReason);
        setOnDuty(false);
      }
      setError(mapped.message);
    }
  }, [onDuty, careCountry]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  // Poll queue every 5 seconds when onDuty is active
  useEffect(() => {
    if (!onDuty) {
      void fetchQueue();
      setQueue([]);
      prevQueueLengthRef.current = 0;
      return;
    }

    void fetchQueue();
    const interval = setInterval(() => {
      void fetchQueue();
    }, 5000);

    return () => clearInterval(interval);
  }, [onDuty, fetchQueue]);

  // Duty heartbeat is owned by DoctorsPortalFrame so it remains active
  // after navigating away from the dashboard's queue widget.

  const declinePatient = useCallback(
    async (requestId: string): Promise<boolean> => {
      const item = queue.find((candidate) => candidate.id === requestId);
      if (!item?.offerId) {
        setError(
          careCountry === "BR"
            ? "Nenhuma oferta ativa encontrada para recusar"
            : "No se encontró una oferta activa para rechazar",
        );
        return false;
      }
      try {
        setDecliningId(requestId);
        setError(null);
        await fetchApi("/api/pharmacy/dispatch/decline", {
          method: "POST",
          body: { offerId: item.offerId },
        });
        setQueue((current) => current.filter((candidate) => candidate.id !== requestId));
        void fetchQueue();
        return true;
      } catch (err) {
        const mapped = mapDoctorOnDutyError(err, careCountry, {
          br: "Não foi possível recusar a oferta",
          ar: "No se pudo rechazar la oferta",
        });
        if (mapped.blockedReason) setDutyBlockedReason(mapped.blockedReason);
        setError(mapped.message);
        return false;
      } finally {
        setDecliningId(null);
      }
    },
    [queue, fetchQueue, careCountry],
  );

  // Toggle onDuty status
  const toggleDuty = useCallback(
    async (targetState?: boolean): Promise<boolean> => {
      const nextState = targetState !== undefined ? targetState : !onDuty;
      try {
        setToggling(true);
        setError(null);
        const updated = await fetchApi<DoctorOnDutyStatus>("/api/doctors/on-duty/toggle", {
          method: "POST",
          body: { onDuty: nextState },
        });
        setOnDuty(updated.onDuty);
        setSince(updated.since);
        setDutyBlockedReason(null);
        if (updated.onDuty) {
          void fetchQueue();
        } else {
          setQueue([]);
        }
        return updated.onDuty;
      } catch (err: unknown) {
        const mapped = mapDoctorOnDutyError(err, careCountry, {
          br: "Erro ao alterar o estado do plantão",
          ar: "Error al cambiar estado de guardia",
        });
        if (mapped.blockedReason) setDutyBlockedReason(mapped.blockedReason);
        setError(mapped.message);
        return onDuty;
      } finally {
        setToggling(false);
      }
    },
    [onDuty, fetchQueue, careCountry],
  );

  // Reclamar consulta Gen 2 llamando a POST /api/pharmacy/dispatch/claim (claim_pharmacy_request_tier)
  const claimPatient = useCallback(
    async (requestId: string): Promise<ClaimConsultationResult | null> => {
      try {
        setClaimingId(requestId);
        setError(null);
        const result = await fetchApi<{
          success: boolean;
          code?: string;
          message?: string;
          request_id?: string;
          cloudflare_room_id?: string;
          patient_dni?: string;
          patient_phone?: string;
          tier_requested?: string;
        }>("/api/pharmacy/dispatch/claim", {
          method: "POST",
          body: { requestId },
        });

        if (!result.success || !result.cloudflare_room_id) {
          throw new Error(
            result.message ||
              (careCountry === "BR"
                ? "A consulta não está mais disponível"
                : "La consulta ya no está disponible"),
          );
        }

        // Remover elemento reclamado de la cola local inmediatamente
        setQueue((prev) => prev.filter((item) => item.id !== requestId));

        const roomId = result.cloudflare_room_id;
        const doctorRoomUrl = `/doctors/call/${encodeURIComponent(roomId)}`;

        return {
          requestId: result.request_id || requestId,
          callId: result.request_id || requestId,
          roomId,
          guestInviteId: "",
          doctorRoomUrl,
          patientJoinUrl: "",
          patient: {
            dni: result.patient_dni || "",
            name: "Paciente",
            phone: result.patient_phone || "",
            reason: result.tier_requested || "Consulta General",
            pharmacyName: "Farmacia / Kiosco On-Demand",
          },
        };
      } catch (err: unknown) {
        const mapped = mapDoctorOnDutyError(err, careCountry, {
          br: "Erro ao atender paciente",
          ar: "Error al atender paciente",
        });
        if (mapped.blockedReason) setDutyBlockedReason(mapped.blockedReason);
        setError(mapped.message);
        return null;
      } finally {
        setClaimingId(null);
      }
    },
    [careCountry],
  );

  return {
    onDuty,
    careCountry,
    since,
    loading,
    toggling,
    canToggleDuty: dutyBlockedReason === null,
    dutyBlockedReason,
    claimingId,
    decliningId,
    queue,
    queueCount: queue.length,
    error,
    toggleDuty,
    claimPatient,
    declinePatient,
    refreshQueue: fetchQueue,
  };
}
