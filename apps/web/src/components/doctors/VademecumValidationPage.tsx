"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Loader2,
  Search,
  ShieldAlert,
} from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { DoctorsPortalFrame } from "@/components/doctors/DoctorsPortalFrame";
import { VademecumInteractionDrawer } from "@/components/doctors/VademecumInteractionDrawer";
import { ApiError, fetchApi } from "@/lib/api-client";
import type { VademecumValidatorMetricsData } from "@/lib/doctors/lib/vademecum-boost";
import type {
  VademecumCoverageSummary,
  VademecumQueueItem,
  VademecumQueueResponse,
} from "@/lib/doctors/services/vademecum-validation.service";

interface QueueApiData {
  queue: VademecumQueueResponse;
  coverage: VademecumCoverageSummary;
}

interface MetricsApiData {
  available: boolean;
  metrics: VademecumValidatorMetricsData | null;
}

const PAGE_SIZE = 25;

function severityBadge(tier: string): { label: string; className: string } {
  if (tier === "contraindicated") {
    return { label: "Contraindicada", className: "border-red-200 bg-red-50 text-red-700" };
  }
  if (tier === "major_action_required") {
    return { label: "Mayor", className: "border-amber-200 bg-amber-50 text-amber-800" };
  }
  if (tier === "moderate_monitor") {
    return { label: "Moderada", className: "border-sky-200 bg-sky-50 text-[#0284C7]" };
  }
  return { label: "Menor", className: "border-slate-200 bg-slate-100 text-slate-700" };
}

function targetDisplay(item: VademecumQueueItem): string {
  if (item.target_type === "family") {
    return `${item.target_family_name_es ?? item.target_family_id ?? "Familia"} (familia)`;
  }
  return item.target_drug_name_es ?? item.target_drug_id ?? "Fármaco";
}

function SectionFallback() {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
    >
      No pudimos mostrar el módulo de validación del vademécum. Reintentá en unos instantes.
    </div>
  );
}

function VademecumValidationContent() {
  const [data, setData] = useState<QueueApiData | null>(null);
  const [metricsData, setMetricsData] = useState<VademecumValidatorMetricsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [verificationBlocked, setVerificationBlocked] = useState(false);

  const [severity, setSeverity] = useState("");
  const [targetType, setTargetType] = useState("");
  const [onlyUnvalidated, setOnlyUnvalidated] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedInteractionId, setSelectedInteractionId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    setVerificationBlocked(false);

    const params = new URLSearchParams();
    if (severity) params.set("severity", severity);
    if (targetType) params.set("targetType", targetType);
    if (onlyUnvalidated) params.set("onlyUnvalidated", "true");
    if (search) params.set("search", search);
    params.set("limit", String(PAGE_SIZE));
    params.set("offset", String(offset));

    try {
      const response = await fetchApi<QueueApiData>(`/api/doctors/vademecum/queue?${params.toString()}`);
      setData(response);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && err.message === "doctor_verification_required") {
        setVerificationBlocked(true);
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("No se pudo cargar la cola de validación.");
      }
    } finally {
      setLoading(false);
    }
  }, [offset, onlyUnvalidated, search, severity, targetType]);

  const fetchMetrics = useCallback(async () => {
    try {
      const response = await fetchApi<MetricsApiData>("/api/doctors/vademecum/metrics");
      if (response.available && response.metrics) {
        setMetricsData(response.metrics);
      }
    } catch {
      // Non-blocking observability panel; validation queue remains usable.
    }
  }, []);

  useEffect(() => {
    void fetchQueue();
    void fetchMetrics();
  }, [fetchMetrics, fetchQueue]);

  if (verificationBlocked) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          <div>
            <h2 className="text-base font-semibold">Matrícula verificada requerida</h2>
            <p className="mt-1 text-sm text-amber-800">
              Para validar interacciones del vademécum entre pares necesitás contar con matrícula activa y verificada (MN/MP validada en SISA o CRM validado en CFM).
            </p>
            <a
              href="/doctors/perfil"
              className="mt-4 inline-flex items-center rounded-full bg-[#0EA5E9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0284C7]"
            >
              Revisar mi perfil y matrícula
            </a>
          </div>
        </div>
      </div>
    );
  }

  const coverage = data?.coverage;
  const queue = data?.queue;
  const coveragePct = (coverage?.total_published_interactions ?? 0) > 0
    ? Math.round(((coverage?.validated_interactions_count ?? 0) / (coverage?.total_published_interactions ?? 1)) * 100)
    : 0;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Interacciones validadas</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? `${coverage.validated_interactions_count} / ${coverage.total_published_interactions}` : "—"}
          </p>
          <p className="mt-1 text-xs text-[#0284C7]">{coverage ? `${coveragePct}% de cobertura publicada` : ""}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Validadores activos</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? coverage.active_validators_count : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Modelo Wikipedia sin aprobador central</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Con matiz o desacuerdo</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? coverage.interactions_with_disagreement_count : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">El desacuerdo permanece visible</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Destacados por interacción</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {coverage ? `Top ${coverage.featured_validators_limit}` : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Validación abierta sin cupo para consenso</p>
        </div>
      </div>

      {metricsData ? (
        <div className="rounded-2xl border border-sky-200 bg-sky-50/60 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <h2 className="text-sm font-semibold text-slate-900">
                Reconocimiento interno y guardia (regla pública)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">
                La presencia viva (guardia activa + heartbeat ≤ 120s) siempre manda: validar nunca asigna ofertas a médicos ausentes y el boost está explícitamente topeado (+{metricsData.policy.visibility_boost_max_points} pts en ranking interno / +{(metricsData.policy.dispatch_boost_cap * 100).toFixed(0)}% en fila de guardia) para no deformar la distribución. Las validaciones revertidas o marcadas por abuso aportan 0.
              </p>
            </div>
            {metricsData.my_metrics ? (
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  metricsData.my_metrics.has_live_dispatch_presence
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {metricsData.my_metrics.has_live_dispatch_presence
                  ? "Presencia viva activa"
                  : "Sin presencia viva en guardia"}
              </span>
            ) : null}
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {metricsData.my_metrics ? (
              <>
                <div className="rounded-xl border border-white bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Mi boost visibilidad</p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    +{metricsData.my_metrics.visibility_boost.toFixed(2)} / +{metricsData.policy.visibility_boost_max_points}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {metricsData.my_metrics.active_validations_count} activas · {metricsData.my_metrics.critical_validations_count} críticas
                  </p>
                </div>
                <div className="rounded-xl border border-white bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-500">Mi boost guardia</p>
                  <p className="mt-0.5 text-lg font-bold text-slate-900">
                    +{(metricsData.my_metrics.dispatch_boost * 100).toFixed(1)}% / +{(metricsData.policy.dispatch_boost_cap * 100).toFixed(0)}%
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Tiempo medio: {metricsData.my_metrics.avg_review_duration_ms !== null
                      ? `${(metricsData.my_metrics.avg_review_duration_ms / 1000).toFixed(1)} s`
                      : "—"}
                  </p>
                </div>
              </>
            ) : null}
            <div className="rounded-xl border border-white bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Consenso denso (≥ 3)</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {metricsData.telemetry.dense_consensus_interactions_count}
              </p>
              <p className="text-[11px] text-slate-500">
                Promedio global: {metricsData.telemetry.avg_review_duration_ms !== null
                  ? `${(metricsData.telemetry.avg_review_duration_ms / 1000).toFixed(1)} s`
                  : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-white bg-white p-3">
              <p className="text-[11px] font-medium text-slate-500">Señales de control</p>
              <p className="mt-0.5 text-lg font-bold text-slate-900">
                {metricsData.telemetry.open_abuse_signals_count} abuso · {metricsData.telemetry.peer_reverted_count} rev.
              </p>
              <p className="text-[11px] text-slate-500">
                {metricsData.telemetry.peer_disputed_events_count} disputas registradas
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar fármaco, familia o ID (ej.: etanol, warfarina)..."
              className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none focus:ring-2 focus:ring-sky-200"
            />
          </div>
          <select
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setOffset(0);
            }}
            aria-label="Filtrar por severidad"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          >
            <option value="">Todas las severidades</option>
            <option value="contraindicated">Contraindicadas</option>
            <option value="major_action_required">Mayores</option>
            <option value="moderate_monitor">Moderadas</option>
            <option value="minor">Menores</option>
          </select>
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setOffset(0);
            }}
            aria-label="Filtrar por tipo"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0EA5E9] focus:outline-none"
          >
            <option value="">Fármaco y familia</option>
            <option value="drug">Fármaco ↔ Fármaco</option>
            <option value="family">Fármaco ↔ Familia</option>
          </select>
        </div>
        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={onlyUnvalidated}
            onChange={(e) => {
              setOnlyUnvalidated(e.target.checked);
              setOffset(0);
            }}
            className="h-4 w-4 rounded border-slate-300 text-[#0EA5E9] focus:ring-[#0EA5E9]"
          />
          Mostrar solo interacciones sin mi validación
        </label>
      </div>

      {error ? (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="space-y-3">
        {loading && !data ? (
          <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#0EA5E9]" />
            Cargando interacciones publicadas…
          </div>
        ) : null}

        {queue?.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            <BookOpen className="mx-auto mb-2 h-6 w-6 text-slate-400" />
            No se encontraron interacciones publicadas con estos filtros.
          </div>
        ) : null}

        {queue?.items.map((item) => {
          const badge = severityBadge(item.severity_tier);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedInteractionId(item.id)}
              className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-[#0EA5E9]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="text-xs font-medium text-slate-500">{item.id}</span>
                    {item.my_validation ? (
                      <span className="inline-flex items-center rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-[#0284C7]">
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        Validada por vos
                      </span>
                    ) : null}
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-900">
                    {item.drug_a_name_es} + {targetDisplay(item)}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{item.clinical_consequence}</p>
                </div>
                <div className="shrink-0 text-right text-xs text-slate-500">
                  <p className="font-semibold text-slate-800">{item.total_validations} validaciones</p>
                  <p className="mt-0.5">
                    {item.featured_slots_remaining} cupos destacados libres
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {item.source_chapter_id} · {item.source_pages} · Goodman & Gilman 14e
                </span>
                <span>
                  Correcta: {item.correct_count} · Matiz: {item.correct_with_nuance_count} · Incorrecta: {item.incorrect_count}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {(queue?.total ?? 0) > PAGE_SIZE ? (
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          <span>
            Mostrando {offset + 1}–{Math.min(offset + PAGE_SIZE, queue?.total ?? 0)} de {queue?.total ?? 0}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0 || loading}
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={offset + PAGE_SIZE >= (queue?.total ?? 0) || loading}
              onClick={() => setOffset(offset + PAGE_SIZE)}
              className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              Siguiente
            </button>
          </div>
        </div>
      ) : null}

      <VademecumInteractionDrawer
        interactionId={selectedInteractionId}
        onClose={() => setSelectedInteractionId(null)}
        onUpdated={() => {
          void fetchQueue();
          void fetchMetrics();
        }}
      />
    </div>
  );
}

export function VademecumValidationPage() {
  return (
    <DoctorsPortalFrame
      title="Vademécum clínico"
      description="Validación abierta entre pares verificados sobre interacciones publicadas (fuente Goodman & Gilman 14e)."
      activeSection="vademecum"
    >
      <ErrorBoundary fallback={<SectionFallback />}>
        <VademecumValidationContent />
      </ErrorBoundary>
    </DoctorsPortalFrame>
  );
}
