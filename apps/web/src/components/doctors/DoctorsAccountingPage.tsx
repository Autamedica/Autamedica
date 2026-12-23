"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthenticatedUser } from "@/hooks/doctors/useAuthenticatedUser";
import { useCurrentDoctor } from "@/hooks/doctors/useRealDoctors";
import { fetchApi } from "@/lib/api-client";
import { DoctorsPortalFrame } from "./DoctorsPortalFrame";
import { resolveClientLocale, type Locale } from "@/i18n/index";
import { Card, Button, Badge } from "@autamedica/ui";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  DollarSign,
  Download,
  FileText,
  Info,
  Loader2,
  PiggyBank,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  Scale,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type {
  DoctorFiscalProfile,
  IncomeRecord,
  ExpenseRecord,
  TaxObligation,
  FiscalSummary,
  TaxRegime,
  MonotributoCategory,
  IncomeSource,
  ExpenseCategory,
} from "@/lib/doctors/types/accounting.types";
import { MONOTRIBUTO_CATEGORIES_2026 } from "@/lib/doctors/types/accounting.types";
import { mapDoctorApiError } from "@/lib/doctors/services/doctor-link-state";
import {
  buildDoctorEarningsCsv,
  evaluateDoctorPayoutReadiness,
  formatDoctorHumanError,
  formatDoctorMoney,
  getDoctorEarningStatusMeta,
  reconcileDoctorEarningsLedger,
  resolveDoctorLocalization,
  type CurrencyLedgerReconciliation,
  type DoctorEarningLedgerRow,
  type DoctorPayoutReadiness,
} from "@/lib/doctors/services/doctor-coherence";

interface EarningsSummaryResponse {
  BRL: Partial<CurrencyLedgerReconciliation> & {
    pending: number;
    paid: number;
    cancelled: number;
    refunded: number;
    accrued: number;
  };
  ARS: Partial<CurrencyLedgerReconciliation> & {
    pending: number;
    paid: number;
    cancelled: number;
    refunded: number;
    accrued: number;
  };
  completedDispatchCount: number;
  completedAppointmentCount?: number;
  totalCount: number;
  historyTruncated: boolean;
}

interface DashboardData {
  profile: DoctorFiscalProfile | null;
  income: IncomeRecord[];
  expenses: ExpenseRecord[];
  obligations: TaxObligation[];
  summary: FiscalSummary | null;
}

interface RegimeComparison {
  monotributo: { category: MonotributoCategory | null; annualCost: number; feasible: boolean };
  responsableInscripto: {
    iva: number;
    ganancias: number;
    iibb: number;
    autonomos: number;
    annualCost: number;
  };
  recommendation: TaxRegime;
  savings: number;
}

interface OverviewData {
  totalIncome: number;
  totalExpenses: number;
  netResult: number;
  totalObligationsPaid: number;
  totalObligationsPending: number;
  overdueCount: number;
  regimeComparison: RegimeComparison;
}

function formatCurrency(cents: number, locale: Locale = "es"): string {
  return formatDoctorMoney(cents, "ARS", locale);
}

function MonthSelector({
  year,
  month,
  onChange,
}: {
  year: number;
  month: number;
  onChange: (y: number, m: number) => void;
}) {
  const months = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
  ];
  return (
    <div className="flex items-center gap-2">
      <select
        value={month}
        onChange={(e) => onChange(year, parseInt(e.target.value, 10))}
        className="rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-sm font-semibold text-[#050505] focus:border-[#0EA5E9] focus:outline-none"
      >
        {months.map((m, i) => (
          <option key={i} value={i + 1}>
            {m}
          </option>
        ))}
      </select>
      <select
        value={year}
        onChange={(e) => onChange(parseInt(e.target.value, 10), month)}
        className="rounded-xl border border-sky-200 bg-white px-3 py-1.5 text-sm font-semibold text-[#050505] focus:border-[#0EA5E9] focus:outline-none"
      >
        {[2024, 2025, 2026, 2027].map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

type ActiveView = "dashboard" | "income" | "expenses" | "compare" | "setup";

type DoctorJurisdictionFields = {
  care_country?: string | null;
  careCountry?: string | null;
  license_type?: string | null;
  licenseType?: string | null;
  uf_brazil?: string | null;
  ufBrazil?: string | null;
  license_number?: string | null;
  licenseNumber?: string | null;
  timezone?: string | null;
  payoutCbu?: string | null;
  payout_cbu?: string | null;
  payoutAlias?: string | null;
  payout_alias?: string | null;
};

export function resolveIsBrazilDoctor(
  doctor: DoctorJurisdictionFields | null | undefined,
): boolean {
  if (!doctor) return false;
  const careCountry = String(doctor.care_country ?? doctor.careCountry ?? "")
    .trim()
    .toUpperCase();
  if (careCountry === "BR") return true;
  if (careCountry !== "") return false;

  const licenseType = String(doctor.license_type ?? doctor.licenseType ?? "")
    .trim()
    .toUpperCase();
  const ufBrazil = String(doctor.uf_brazil ?? doctor.ufBrazil ?? "")
    .trim()
    .toUpperCase();
  const licenseNumber = String(doctor.license_number ?? doctor.licenseNumber ?? "")
    .trim()
    .toUpperCase();

  return (
    licenseType === "CRM" ||
    ufBrazil !== "" ||
    /\bCRM[-\s/]*[A-Z]{2}\b/.test(licenseNumber)
  );
}

export function DoctorsAccountingPage({ locale: _locale }: { locale?: string }) {
  const { user, loading: userLoading } = useAuthenticatedUser();
  const { doctor, loading: doctorLoading } = useCurrentDoctor(user?.id);
  const doctorWithCountry = doctor as (NonNullable<typeof doctor> & DoctorJurisdictionFields) | null;
  const isBrazilDoctor = resolveIsBrazilDoctor(doctorWithCountry);
  const isDoctorCountryResolved = !userLoading && !doctorLoading && doctor !== null;
  const showArgentinaFiscalTools = isDoctorCountryResolved && !isBrazilDoctor;
  const normalizedPropLocale: Locale | undefined = _locale
    ? _locale.toLowerCase().startsWith("pt")
      ? "pt"
      : "es"
    : undefined;
  const [uiLocale, setUiLocale] = useState<Locale>(() =>
    resolveClientLocale(normalizedPropLocale),
  );
  useEffect(() => {
    setUiLocale(resolveClientLocale(normalizedPropLocale));
  }, [normalizedPropLocale]);
  const isPortuguese = uiLocale === "pt";

  const loc = useMemo(
    () =>
      resolveDoctorLocalization({
        locale: uiLocale,
        doctor: doctorWithCountry,
      }),
    [uiLocale, doctorWithCountry],
  );

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [view, setView] = useState<ActiveView>("dashboard");
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [earnings, setEarnings] = useState<DoctorEarningLedgerRow[]>([]);
  const [earningsSummary, setEarningsSummary] = useState<EarningsSummaryResponse | null>(null);
  const [payoutReadiness, setPayoutReadiness] = useState<DoctorPayoutReadiness | null>(null);
  const [earningsLoading, setEarningsLoading] = useState(true);
  const [earningsError, setEarningsError] = useState<{
    message: string;
    correlationId: string;
    ctaLabel?: string;
    ctaHref?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Setup form state (Argentina AFIP only)
  const [setupRegime, setSetupRegime] = useState<TaxRegime>("monotributo");
  const [setupCuit, setSetupCuit] = useState("");
  const [setupCategory, setSetupCategory] = useState<MonotributoCategory>("A");
  const [setupInvoiceType, setSetupInvoiceType] = useState("C");

  // Income form state
  const [incomeSource, setIncomeSource] = useState<IncomeSource>("consulta_particular");
  const [incomeAmount, setIncomeAmount] = useState("");
  const [incomeDescription, setIncomeDescription] = useState("");

  // Expense form state
  const [expenseCategory, setExpenseCategory] = useState<ExpenseCategory>("insumos");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseSupplier, setExpenseSupplier] = useState("");

  const fetchDashboard = useCallback(async (y: number, m: number) => {
    setLoading(true);
    setError(null);
    try {
      const [dashData, overviewData] = await Promise.all([
        fetchApi<DashboardData>(`/api/doctors/accounting/dashboard?year=${y}&month=${m}`),
        fetchApi<OverviewData>(`/api/doctors/accounting/overview?year=${y}`),
      ]);
      setDashboard(dashData);
      setOverview(overviewData);
    } catch {
      setError("Error al cargar datos contables");
    } finally {
      setLoading(false);
    }
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    try {
      await fetchApi("/api/doctors/accounting/profile", {
        method: "PUT",
        body: {
          taxRegime: setupRegime,
          cuit: setupCuit.replace(/\D/g, ""),
          monotributoCategory: setupRegime === "monotributo" ? setupCategory : null,
          invoiceType: setupInvoiceType,
        },
      });
      setView("dashboard");
      void fetchDashboard(year, month);
    } catch {
      setError("Error al guardar perfil fiscal");
    } finally {
      setSaving(false);
    }
  };

  const saveIncome = async () => {
    if (!incomeAmount || !incomeDescription) return;
    setSaving(true);
    try {
      await fetchApi("/api/doctors/accounting/income", {
        method: "POST",
        body: {
          source: incomeSource,
          grossAmount: Math.round(parseFloat(incomeAmount) * 100),
          description: incomeDescription,
          periodYear: year,
          periodMonth: month,
        },
      });
      setIncomeAmount("");
      setIncomeDescription("");
      setView("dashboard");
      void fetchDashboard(year, month);
    } catch {
      setError("Error al registrar ingreso");
    } finally {
      setSaving(false);
    }
  };

  const saveExpense = async () => {
    if (!expenseAmount || !expenseDescription) return;
    setSaving(true);
    try {
      await fetchApi("/api/doctors/accounting/expenses", {
        method: "POST",
        body: {
          category: expenseCategory,
          amount: Math.round(parseFloat(expenseAmount) * 100),
          description: expenseDescription,
          supplierName: expenseSupplier || null,
          periodYear: year,
          periodMonth: month,
        },
      });
      setExpenseAmount("");
      setExpenseDescription("");
      setExpenseSupplier("");
      setView("dashboard");
      void fetchDashboard(year, month);
    } catch {
      setError("Error al registrar gasto");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!user?.id || !showArgentinaFiscalTools) {
      setLoading(false);
      return;
    }
    void fetchDashboard(year, month);
  }, [user?.id, showArgentinaFiscalTools, year, month, fetchDashboard]);

  const fetchEarnings = useCallback(async () => {
    if (!user?.id) return;
    setEarningsLoading(true);
    setEarningsError(null);
    try {
      const result = await fetchApi<{
        earnings: DoctorEarningLedgerRow[];
        summary: Pick<EarningsSummaryResponse, "BRL" | "ARS">;
        completedDispatchCount: number;
        completedAppointmentCount?: number;
        totalCount: number;
        historyTruncated: boolean;
        payoutReadiness?: DoctorPayoutReadiness;
      }>("/api/doctors/accounting/earnings");
      setEarnings(result.earnings ?? []);
      setEarningsSummary({
        BRL: result.summary.BRL,
        ARS: result.summary.ARS,
        completedDispatchCount: result.completedDispatchCount,
        completedAppointmentCount: result.completedAppointmentCount,
        totalCount: result.totalCount,
        historyTruncated: result.historyTruncated,
      });
      setPayoutReadiness(result.payoutReadiness ?? null);
    } catch (err) {
      const mapped = mapDoctorApiError(
        err,
        uiLocale,
        isPortuguese
          ? "Não foi possível carregar os honorários"
          : "No se pudieron cargar los honorarios",
      );
      const formatted = formatDoctorHumanError(err, uiLocale, mapped.correlationId);
      setEarningsError(
        mapped.isLinkOrVerificationBlock
          ? {
              message: mapped.message,
              correlationId: mapped.correlationId
                ? mapped.correlationId.slice(0, 8)
                : formatted.correlationId,
              ctaLabel: mapped.ctaLabel,
              ctaHref: mapped.ctaHref,
            }
          : formatted,
      );
    } finally {
      setEarningsLoading(false);
    }
  }, [user?.id, uiLocale, isPortuguese]);

  useEffect(() => {
    void fetchEarnings();
  }, [fetchEarnings]);

  const reconciledFallback = useMemo(
    () => reconcileDoctorEarningsLedger(earnings),
    [earnings],
  );

  const effectivePayoutReadiness = useMemo(() => {
    if (payoutReadiness) return payoutReadiness;
    if (!doctorWithCountry) return null;
    return evaluateDoctorPayoutReadiness(doctorWithCountry, uiLocale);
  }, [payoutReadiness, doctorWithCountry, uiLocale]);

  const handleExportCsv = () => {
    if (earnings.length === 0) return;
    const csv = buildDoctorEarningsCsv(earnings, uiLocale, loc.timeZone);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = isPortuguese
      ? `extrato-honorarios-autamedica-${stamp}.csv`
      : `extracto-honorarios-autamedica-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePeriodChange = (y: number, m: number) => {
    setYear(y);
    setMonth(m);
  };

  const profile = dashboard?.profile;
  const summary = dashboard?.summary;

  // ── SETUP VIEW (AR only) ──
  if (showArgentinaFiscalTools && view === "setup") {
    return (
      <DoctorsPortalFrame
        activeSection="accounting"
        title="Configurar perfil fiscal"
        description="Configurá tu régimen tributario para empezar a registrar ingresos y gastos."
        locale={uiLocale}
      >
        <div className="mx-auto max-w-lg space-y-6 p-4 md:p-6">
          <button
            type="button"
            onClick={() => setView("dashboard")}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 transition-colors hover:text-[#050505]"
          >
            <ArrowLeft className="size-3.5" /> Volver
          </button>

          <div className="space-y-5 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm">
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Régimen tributario
              </label>
              <div className="grid grid-cols-2 gap-3">
                {(["monotributo", "responsable_inscripto"] as const).map((regime) => (
                  <button
                    key={regime}
                    type="button"
                    onClick={() => setSetupRegime(regime)}
                    className={`rounded-xl border-2 p-4 text-left transition-all ${
                      setupRegime === regime
                        ? "border-[#0EA5E9] bg-sky-50 text-[#050505]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
                    }`}
                  >
                    <p className="text-sm font-bold">
                      {regime === "monotributo" ? "Monotributo" : "Responsable Inscripto"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      {regime === "monotributo" ? "Régimen simplificado" : "IVA + Ganancias + IIBB"}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                CUIT
              </label>
              <input
                type="text"
                value={setupCuit}
                onChange={(e) => setSetupCuit(e.target.value)}
                placeholder="XX-XXXXXXXX-X"
                maxLength={13}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            {setupRegime === "monotributo" && (
              <div>
                <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                  Categoría
                </label>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {MONOTRIBUTO_CATEGORIES_2026.map((info) => (
                    <button
                      key={info.category}
                      type="button"
                      onClick={() => setSetupCategory(info.category)}
                      className={`rounded-xl border-2 px-3 py-2 text-center transition-all ${
                        setupCategory === info.category
                          ? "border-[#0EA5E9] bg-[#0EA5E9] text-[#050505]"
                          : "border-slate-200 bg-white text-[#050505] hover:border-sky-300"
                      }`}
                    >
                      <p className="text-sm font-bold">{info.category}</p>
                      <p className="text-[10px] font-medium opacity-80">
                        ${Math.round(info.monthlyFee / 100).toLocaleString("es-AR")}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Tipo de factura
              </label>
              <select
                value={setupInvoiceType}
                onChange={(e) => setSetupInvoiceType(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              >
                {setupRegime === "monotributo" ? (
                  <option value="C">Factura C</option>
                ) : (
                  <>
                    <option value="A">Factura A</option>
                    <option value="B">Factura B</option>
                    <option value="M">Factura M</option>
                  </>
                )}
              </select>
            </div>

            {error && <p className="text-sm font-medium text-[#B91C1C]">{error}</p>}

            <button
              type="button"
              onClick={() => void saveProfile()}
              disabled={saving || !setupCuit.replace(/\D/g, "")}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0EA5E9] py-3.5 text-sm font-bold text-[#050505] transition-colors hover:bg-[#0284C7] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" strokeWidth={2} />
              )}
              Guardar perfil fiscal
            </button>
          </div>
        </div>
      </DoctorsPortalFrame>
    );
  }

  // ── INCOME VIEW (AR only) ──
  if (showArgentinaFiscalTools && view === "income") {
    const SOURCE_LABELS: Record<IncomeSource, string> = {
      consulta_particular: "Consulta particular",
      obra_social: "Obra social",
      prepaga: "Prepaga",
      clinica: "Clínica/Sanatorio",
      otro: "Otro ingreso",
    };

    return (
      <DoctorsPortalFrame
        activeSection="accounting"
        title="Registrar ingreso"
        description="Agregá un nuevo ingreso a tu contabilidad mensual."
        locale={uiLocale}
      >
        <div className="mx-auto max-w-lg space-y-6 p-4 md:p-6">
          <button
            type="button"
            onClick={() => setView("dashboard")}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 transition-colors hover:text-[#050505]"
          >
            <ArrowLeft className="size-3.5" /> Volver
          </button>

          <div className="space-y-5 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm">
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Origen del ingreso
              </label>
              <div className="space-y-2">
                {(Object.entries(SOURCE_LABELS) as [IncomeSource, string][]).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIncomeSource(key)}
                    className={`w-full rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold transition-all ${
                      incomeSource === key
                        ? "border-[#0EA5E9] bg-sky-50 text-[#050505]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Monto bruto (ARS)
              </label>
              <input
                type="number"
                value={incomeAmount}
                onChange={(e) => setIncomeAmount(e.target.value)}
                placeholder="Ej: 25000"
                min="0"
                step="0.01"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Descripción
              </label>
              <input
                type="text"
                value={incomeDescription}
                onChange={(e) => setIncomeDescription(e.target.value)}
                placeholder="Ej: Consulta paciente García"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            {error && <p className="text-sm font-medium text-[#B91C1C]">{error}</p>}

            <button
              type="button"
              onClick={() => void saveIncome()}
              disabled={saving || !incomeAmount || !incomeDescription}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0EA5E9] py-3.5 text-sm font-bold text-[#050505] transition-colors hover:bg-[#0284C7] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" strokeWidth={2} />
              )}
              Registrar ingreso
            </button>
          </div>
        </div>
      </DoctorsPortalFrame>
    );
  }

  // ── EXPENSES VIEW (AR only) ──
  if (showArgentinaFiscalTools && view === "expenses") {
    const EXPENSE_LABELS: Record<ExpenseCategory, string> = {
      alquiler: "Alquiler consultorio",
      insumos: "Insumos médicos",
      equipamiento: "Equipamiento",
      formacion: "Formación / Congresos",
      seguros: "Seguros",
      transporte: "Transporte",
      servicios: "Servicios (luz, internet)",
      honorarios_contador: "Honorarios contador",
      otro: "Otro gasto",
    };

    return (
      <DoctorsPortalFrame
        activeSection="accounting"
        title="Registrar gasto"
        description="Agregá un gasto deducible a tu contabilidad."
        locale={uiLocale}
      >
        <div className="mx-auto max-w-lg space-y-6 p-4 md:p-6">
          <button
            type="button"
            onClick={() => setView("dashboard")}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 transition-colors hover:text-[#050505]"
          >
            <ArrowLeft className="size-3.5" /> Volver
          </button>

          <div className="space-y-5 rounded-2xl border border-sky-200 bg-white p-6 shadow-sm">
            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Categoría
              </label>
              <select
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value as ExpenseCategory)}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              >
                {(Object.entries(EXPENSE_LABELS) as [ExpenseCategory, string][]).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Monto (ARS)
              </label>
              <input
                type="number"
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                placeholder="Ej: 15000"
                min="0"
                step="0.01"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Descripción
              </label>
              <input
                type="text"
                value={expenseDescription}
                onChange={(e) => setExpenseDescription(e.target.value)}
                placeholder="Ej: Compra de guantes descartables"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-slate-600">
                Proveedor (opcional)
              </label>
              <input
                type="text"
                value={expenseSupplier}
                onChange={(e) => setExpenseSupplier(e.target.value)}
                placeholder="Ej: Droguería del Centro"
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-[#050505] transition-colors focus:border-[#0EA5E9] focus:outline-none"
              />
            </div>

            {error && <p className="text-sm font-medium text-[#B91C1C]">{error}</p>}

            <button
              type="button"
              onClick={() => void saveExpense()}
              disabled={saving || !expenseAmount || !expenseDescription}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0EA5E9] py-3.5 text-sm font-bold text-[#050505] transition-colors hover:bg-[#0284C7] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" strokeWidth={2} />
              )}
              Registrar gasto
            </button>
          </div>
        </div>
      </DoctorsPortalFrame>
    );
  }

  const activeCurrencies = (["BRL", "ARS"] as const).filter(
    (currency) =>
      earnings.some((earning) => earning.currency === currency) ||
      (earningsSummary?.[currency]?.accrued ?? 0) > 0 ||
      (earningsSummary?.[currency]?.cancelled ?? 0) > 0 ||
      (earningsSummary?.[currency]?.refunded ?? 0) > 0,
  );

  // ── DASHBOARD VIEW ──
  return (
    <DoctorsPortalFrame
      activeSection="accounting"
      title={isPortuguese ? "Contabilidade" : "Contabilidad"}
      description={
        isBrazilDoctor
          ? "Honorários e repasses médicos"
          : showArgentinaFiscalTools
            ? "Gestión fiscal para médicos"
            : isPortuguese
              ? "Honorários e repasses médicos"
              : "Honorarios y liquidaciones"
      }
      locale={uiLocale}
    >
      <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#050505]">
              {isPortuguese ? "Contabilidade" : "Contabilidad"}
            </h1>
            <p className="text-sm text-slate-600">
              {isBrazilDoctor ? (
                "Honorários e repasses · Brasil"
              ) : showArgentinaFiscalTools ? (
                <>
                  Gestión fiscal —{" "}
                  {profile?.taxRegime === "responsable_inscripto"
                    ? "Responsable Inscripto"
                    : "Monotributo"}
                  {profile?.monotributoCategory && ` (Cat. ${profile.monotributoCategory})`}
                </>
              ) : isPortuguese ? (
                "Honorários e repasses médicos"
              ) : (
                "Honorarios y liquidaciones"
              )}
            </p>
          </div>
          {showArgentinaFiscalTools && (
            <div className="flex items-center gap-3">
              <MonthSelector year={year} month={month} onChange={handlePeriodChange} />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void fetchDashboard(year, month)}
                icon={<RefreshCw className="h-4 w-4" />}
              >
                Actualizar
              </Button>
            </div>
          )}
        </div>

        {/* Payout configuration readiness notice (country-specific, non-blocking) */}
        {effectivePayoutReadiness && !effectivePayoutReadiness.ready && effectivePayoutReadiness.message && (
          <div className="flex flex-col gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#0EA5E9]" />
              <div>
                <p className="text-sm font-bold text-[#050505]">
                  {isPortuguese ? "Dados de repasse incompletos" : "Datos de cobro incompletos"}
                </p>
                <p className="mt-0.5 text-xs text-slate-700">{effectivePayoutReadiness.message}</p>
              </div>
            </div>
            <a
              href="/doctors/perfil"
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-xl bg-[#0EA5E9] px-4 py-2 text-xs font-bold text-[#050505] transition hover:bg-[#0284C7]"
            >
              {isPortuguese ? "Configurar no perfil" : "Completar en mi perfil"}
            </a>
          </div>
        )}

        {/* Setup prompt if no profile (Argentina AFIP fiscal profile only) */}
        {showArgentinaFiscalTools && !loading && !profile && (
          <Card variant="outlined" padding="lg" className="border-sky-200 bg-sky-50 text-center">
            <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-[#0EA5E9]" />
            <h2 className="text-lg font-bold text-[#050505]">Perfil fiscal no configurado</h2>
            <p className="mt-1 text-sm text-slate-700">
              Configurá tu régimen (Monotributo o Responsable Inscripto), CUIT y categoría para
              empezar.
            </p>
            <Button
              variant="primary"
              className="mt-4 bg-[#0EA5E9] font-bold text-[#050505] hover:bg-[#0284C7]"
              onClick={() => setView("setup")}
            >
              Configurar ahora
            </Button>
          </Card>
        )}

        {showArgentinaFiscalTools && loading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Card key={i} variant="elevated" padding="md">
                <div className="animate-pulse space-y-3">
                  <div className="h-4 w-20 rounded bg-slate-200" />
                  <div className="h-8 w-32 rounded bg-slate-100" />
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Reconciled Earnings Ledger */}
        <section className="rounded-2xl border border-sky-200 border-t-4 border-t-[#0EA5E9] bg-white p-5 shadow-sm md:p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#050505]">
                {isPortuguese ? "Honorários e repasses" : "Honorarios y liquidaciones"}
              </h2>
              <p className="text-xs text-slate-600">
                {isPortuguese
                  ? "Extrato reconciliado por moeda ISO, com discriminação de bruto, taxa e líquido."
                  : "Extracto reconciliado por moneda ISO, con discriminación de bruto, comisión y neto."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {earnings.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-1.5 text-xs font-bold text-[#050505] transition hover:border-[#0EA5E9] hover:bg-sky-100"
                >
                  <Download className="h-3.5 w-3.5 text-[#0EA5E9]" />
                  {isPortuguese ? "Exportar extrato CSV" : "Exportar extracto CSV"}
                </button>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void fetchEarnings()}
                icon={<RefreshCw className="h-4 w-4" />}
              >
                {isPortuguese ? "Atualizar" : "Actualizar"}
              </Button>
            </div>
          </div>

          {earningsLoading ? (
            <p className="py-6 text-center text-sm text-slate-600">
              {isPortuguese ? "Carregando repasses..." : "Cargando liquidaciones..."}
            </p>
          ) : earningsError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-[#B91C1C]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5002B]" />
              <div>
                <p className="font-semibold">{earningsError.message}</p>
                <p className="mt-0.5 text-xs opacity-80">Ref: {earningsError.correlationId}</p>
                {earningsError.ctaHref && earningsError.ctaLabel && (
                  <a
                    href={earningsError.ctaHref}
                    className="mt-2 inline-flex text-xs font-semibold text-[#0284C7] underline hover:text-[#0EA5E9]"
                  >
                    {earningsError.ctaLabel}
                  </a>
                )}
              </div>
            </div>
          ) : earnings.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-600">
              {isPortuguese
                ? "Ainda não há honorários registrados."
                : "Todavía no hay honorarios registrados."}
            </p>
          ) : (
            <>
              <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {activeCurrencies.map((currency) => {
                  const totals = earningsSummary?.[currency] ?? reconciledFallback.byCurrency[currency];
                  const fallback = reconciledFallback.byCurrency[currency];
                  const grossTotal = totals?.grossTotal ?? fallback.grossTotal;
                  const platformFeeTotal = totals?.platformFeeTotal ?? fallback.platformFeeTotal;
                  const pending = totals?.pending ?? fallback.pending;
                  const paid = totals?.paid ?? fallback.paid;
                  const refunded = totals?.refunded ?? fallback.refunded;
                  const accrued = totals?.accrued ?? pending + paid;
                  const label = currency === "BRL" ? "Brasil · BRL" : "Argentina · ARS";

                  return (
                    <div
                      key={currency}
                      className="rounded-2xl border border-sky-200 bg-[#F8FBFF] p-4"
                    >
                      <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                        {label}
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {isPortuguese ? "Pendente" : "Pendiente"}
                          </p>
                          <p className="mt-1 text-base font-bold text-[#050505]">
                            {formatDoctorMoney(pending, currency, uiLocale)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {isPortuguese ? "Pago" : "Pagado"}
                          </p>
                          <p className="mt-1 text-base font-bold text-[#15803D]">
                            {formatDoctorMoney(paid, currency, uiLocale)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {isPortuguese ? "Bruto" : "Bruto"}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-slate-700">
                            {formatDoctorMoney(grossTotal, currency, uiLocale)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                            {isPortuguese ? "Taxa plataforma" : "Comisión plataforma"}
                          </p>
                          <p className="mt-1 text-xs font-semibold text-slate-700">
                            {formatDoctorMoney(platformFeeTotal, currency, uiLocale)}
                          </p>
                        </div>
                      </div>
                      {refunded > 0 && (
                        <p className="mt-2 text-xs font-semibold text-[#B91C1C]">
                          {isPortuguese ? "Estornado:" : "Reintegrado:"}{" "}
                          {formatDoctorMoney(refunded, currency, uiLocale)}
                        </p>
                      )}
                      <div className="mt-3 border-t border-sky-200 pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                          {isPortuguese
                            ? "Total líquido acreditado"
                            : "Total neto acreditado"}
                        </p>
                        <p className="mt-1 text-lg font-black text-[#050505]">
                          {formatDoctorMoney(accrued, currency, uiLocale)}
                        </p>
                      </div>
                    </div>
                  );
                })}

                <div className="rounded-2xl border border-sky-200 bg-white p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">
                    {isPortuguese ? "Atendimentos contabilizados" : "Atenciones contabilizadas"}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                        {isPortuguese ? "Consultas" : "Consultas"}
                      </p>
                      <p className="mt-1 text-2xl font-black text-[#050505]">
                        {earningsSummary?.completedAppointmentCount ??
                          reconciledFallback.completedAppointmentCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                        {isPortuguese ? "Plantões" : "Guardias"}
                      </p>
                      <p className="mt-1 text-2xl font-black text-[#050505]">
                        {earningsSummary?.completedDispatchCount ??
                          reconciledFallback.completedDispatchCount}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-slate-600">
                    {isPortuguese
                      ? "Repasses liquidados em até 5 dias úteis após a consulta concluída."
                      : "Liquidaciones acreditadas dentro de 5 días hábiles tras finalizar la consulta."}
                  </p>
                </div>
              </div>

              <p className="mb-2.5 text-xs text-slate-600">
                {isPortuguese
                  ? `Mostrando os ${earnings.length} lançamentos mais recentes de ${earningsSummary?.totalCount ?? earnings.length} registros (fuso ${loc.timeZoneTag}).`
                  : `Mostrando los ${earnings.length} movimientos más recientes de ${earningsSummary?.totalCount ?? earnings.length} registros (huso ${loc.timeZoneTag}).`}
                {earningsSummary?.historyTruncated
                  ? isPortuguese
                    ? " Resumo limitado a 50.000 movimentos."
                    : " Resumen limitado a 50.000 movimientos."
                  : ""}
              </p>

              <div className="overflow-x-auto rounded-2xl border border-sky-200">
                <table className="w-full min-w-[740px] text-left text-sm">
                  <thead className="bg-[#F8FBFF] text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-3.5 py-3">{isPortuguese ? "Data" : "Fecha"}</th>
                      <th className="px-3.5 py-3">{isPortuguese ? "Origem" : "Origen"}</th>
                      <th className="px-3.5 py-3">{isPortuguese ? "Status" : "Estado"}</th>
                      <th className="px-3.5 py-3 text-right">{isPortuguese ? "Bruto" : "Bruto"}</th>
                      <th className="px-3.5 py-3 text-right">
                        {isPortuguese ? "Taxa" : "Comisión"}
                      </th>
                      <th className="px-3.5 py-3 text-right">
                        {isPortuguese ? "Líquido" : "Neto"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-100">
                    {earnings.map((earning) => {
                      const statusMeta = getDoctorEarningStatusMeta(earning, uiLocale);
                      const gross = Math.round(Number(earning.gross_amount) || 0);
                      const net = Math.round(Number(earning.net_amount) || 0);
                      const fee =
                        earning.platform_fee_amount != null
                          ? Math.round(Number(earning.platform_fee_amount) || 0)
                          : Math.max(0, gross - net);
                      const formattedDate = new Date(earning.created_at).toLocaleDateString(
                        loc.intlLocale,
                        {
                          timeZone: loc.timeZone,
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        },
                      );

                      return (
                        <tr key={earning.id} className="hover:bg-[#F8FBFF]/60">
                          <td className="whitespace-nowrap px-3.5 py-3 text-xs font-medium text-slate-700">
                            {formattedDate}
                          </td>
                          <td className="px-3.5 py-3">
                            <p className="text-xs font-bold text-[#050505]">
                              {earning.dispatch_request_id
                                ? isPortuguese
                                  ? "Plantão de farmácia"
                                  : "Consulta de farmacia"
                                : isPortuguese
                                  ? "Consulta médica"
                                  : "Consulta médica"}
                            </p>
                            <p className="text-[11px] text-slate-600">{statusMeta.explanation}</p>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                            >
                              {statusMeta.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right text-xs font-medium text-slate-700">
                            {formatDoctorMoney(gross, earning.currency, uiLocale)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right text-xs text-slate-600">
                            {formatDoctorMoney(fee, earning.currency, uiLocale)}
                          </td>
                          <td className="whitespace-nowrap px-3.5 py-3 text-right text-xs font-bold text-[#050505]">
                            {formatDoctorMoney(net, earning.currency, uiLocale)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* Stats cards (Argentina AFIP fiscal profile only) */}
        {showArgentinaFiscalTools && !loading && profile && (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Card variant="elevated" padding="md">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0FDF4]">
                    <TrendingUp className="h-5 w-5 text-[#00A846]" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-600">Ingresos del mes</p>
                    <p className="text-lg font-bold text-[#050505]">
                      {formatCurrency(summary?.totalIncome ?? 0, uiLocale)}
                    </p>
                  </div>
                </div>
              </Card>

              <Card variant="elevated" padding="md">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50">
                    <TrendingDown className="h-5 w-5 text-[#E5002B]" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-600">Gastos del mes</p>
                    <p className="text-lg font-bold text-[#050505]">
                      {formatCurrency(summary?.totalExpenses ?? 0, uiLocale)}
                    </p>
                  </div>
                </div>
              </Card>

              <Card variant="elevated" padding="md">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50">
                    <DollarSign className="h-5 w-5 text-[#0EA5E9]" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-600">Resultado neto</p>
                    <p
                      className={`text-lg font-bold ${
                        (summary?.netResult ?? 0) >= 0 ? "text-[#15803D]" : "text-[#B91C1C]"
                      }`}
                    >
                      {formatCurrency(summary?.netResult ?? 0, uiLocale)}
                    </p>
                  </div>
                </div>
              </Card>

              <Card variant="elevated" padding="md">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F5F3FF]">
                    <Receipt className="h-5 w-5 text-[#6D28D9]" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-600">Obligaciones pendientes</p>
                    <p className="text-lg font-bold text-[#050505]">
                      {formatCurrency(overview?.totalObligationsPending ?? 0, uiLocale)}
                    </p>
                    {(overview?.overdueCount ?? 0) > 0 && (
                      <Badge variant="danger" size="xs" dot pulse>
                        {overview?.overdueCount ?? 0} vencidas
                      </Badge>
                    )}
                  </div>
                </div>
              </Card>
            </div>

            {/* Recategorization alert */}
            {summary?.recategorizationNeeded && (
              <Card variant="outlined" padding="sm" className="border-sky-300 bg-sky-50">
                <div className="flex items-center gap-3">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-[#0EA5E9]" />
                  <div>
                    <p className="text-sm font-bold text-[#050505]">Recategorización necesaria</p>
                    <p className="text-xs text-slate-700">
                      Tu facturación acumulada ({formatCurrency(summary.accumulatedAnnualIncome, uiLocale)}
                      ) sugiere categoría{" "}
                      <strong>{summary.monotributoCategorySuggested}</strong> en lugar de{" "}
                      <strong>{profile.monotributoCategory}</strong>. Próximo vencimiento: enero o
                      julio.
                    </p>
                  </div>
                </div>
              </Card>
            )}

            {/* Two columns: Income + Expenses */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card variant="elevated" padding="sm">
                <div className="flex items-center justify-between border-b border-sky-100 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ArrowUpRight className="h-4 w-4 text-[#00A846]" />
                    <h3 className="text-sm font-bold text-[#050505]">Ingresos</h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Plus className="h-3.5 w-3.5" />}
                    onClick={() => setView("income")}
                  >
                    Agregar
                  </Button>
                </div>
                <div className="divide-y divide-sky-100">
                  {(dashboard?.income ?? []).length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-slate-500">
                      Sin ingresos registrados este mes
                    </p>
                  ) : (
                    (dashboard?.income ?? []).slice(0, 5).map((inc) => (
                      <div key={inc.id} className="flex items-center justify-between px-4 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#050505]">
                            {inc.sourceName ?? inc.source}
                          </p>
                          <p className="text-xs text-slate-600">{inc.description}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-[#15803D]">
                          {formatCurrency(inc.grossAmount, uiLocale)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card variant="elevated" padding="sm">
                <div className="flex items-center justify-between border-b border-sky-100 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ArrowDownRight className="h-4 w-4 text-[#E5002B]" />
                    <h3 className="text-sm font-bold text-[#050505]">Gastos</h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Plus className="h-3.5 w-3.5" />}
                    onClick={() => setView("expenses")}
                  >
                    Agregar
                  </Button>
                </div>
                <div className="divide-y divide-sky-100">
                  {(dashboard?.expenses ?? []).length === 0 ? (
                    <p className="px-4 py-6 text-center text-sm text-slate-500">
                      Sin gastos registrados este mes
                    </p>
                  ) : (
                    (dashboard?.expenses ?? []).slice(0, 5).map((exp) => (
                      <div key={exp.id} className="flex items-center justify-between px-4 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#050505]">
                            {exp.description}
                          </p>
                          <p className="text-xs text-slate-600">{exp.category}</p>
                        </div>
                        <span className="shrink-0 text-sm font-bold text-[#B91C1C]">
                          -{formatCurrency(exp.amount, uiLocale)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>

            {/* Regime comparison card */}
            {overview?.regimeComparison && (
              <Card variant="elevated" padding="md">
                <div className="mb-4 flex items-center gap-2">
                  <Scale className="h-5 w-5 text-[#0EA5E9]" />
                  <h3 className="text-sm font-bold text-[#050505]">
                    Comparador: Monotributo vs Responsable Inscripto
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div
                    className={`rounded-xl border p-4 ${
                      overview.regimeComparison.recommendation === "monotributo"
                        ? "border-[#BBF7D0] bg-[#F0FDF4]"
                        : "border-sky-200"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="font-bold text-[#050505]">Monotributo</h4>
                      {overview.regimeComparison.recommendation === "monotributo" && (
                        <Badge variant="success" size="xs">
                          Recomendado
                        </Badge>
                      )}
                    </div>
                    {overview.regimeComparison.monotributo.feasible ? (
                      <>
                        <p className="text-xs text-slate-600">
                          Categoría sugerida:{" "}
                          <strong>{overview.regimeComparison.monotributo.category}</strong>
                        </p>
                        <p className="mt-1 text-lg font-bold text-[#050505]">
                          {formatCurrency(overview.regimeComparison.monotributo.annualCost, uiLocale)}
                          <span className="text-xs font-normal text-slate-600">/año</span>
                        </p>
                      </>
                    ) : (
                      <p className="text-sm text-[#B91C1C]">
                        No elegible — ingresos exceden tope
                      </p>
                    )}
                  </div>

                  <div
                    className={`rounded-xl border p-4 ${
                      overview.regimeComparison.recommendation === "responsable_inscripto"
                        ? "border-[#BBF7D0] bg-[#F0FDF4]"
                        : "border-sky-200"
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="font-bold text-[#050505]">Resp. Inscripto</h4>
                      {overview.regimeComparison.recommendation === "responsable_inscripto" && (
                        <Badge variant="success" size="xs">
                          Recomendado
                        </Badge>
                      )}
                    </div>
                    <p className="text-lg font-bold text-[#050505]">
                      {formatCurrency(
                        overview.regimeComparison.responsableInscripto.annualCost,
                        uiLocale,
                      )}
                      <span className="text-xs font-normal text-slate-600">/año</span>
                    </p>
                    <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                      <p>IVA: {formatCurrency(overview.regimeComparison.responsableInscripto.iva, uiLocale)}</p>
                      <p>
                        Ganancias:{" "}
                        {formatCurrency(overview.regimeComparison.responsableInscripto.ganancias, uiLocale)}
                      </p>
                      <p>
                        IIBB: {formatCurrency(overview.regimeComparison.responsableInscripto.iibb, uiLocale)}
                      </p>
                      <p>
                        Autónomos:{" "}
                        {formatCurrency(overview.regimeComparison.responsableInscripto.autonomos, uiLocale)}
                      </p>
                    </div>
                  </div>
                </div>
                {overview.regimeComparison.savings > 0 && (
                  <p className="mt-3 text-center text-sm text-slate-700">
                    <PiggyBank className="mr-1 inline h-4 w-4 text-[#00A846]" />
                    Ahorro estimado con{" "}
                    {overview.regimeComparison.recommendation === "monotributo"
                      ? "Monotributo"
                      : "Resp. Inscripto"}
                    :{" "}
                    <strong className="text-[#15803D]">
                      {formatCurrency(overview.regimeComparison.savings, uiLocale)}/año
                    </strong>
                  </p>
                )}
              </Card>
            )}

            {/* Obligations list */}
            {(dashboard?.obligations ?? []).length > 0 && (
              <Card variant="elevated" padding="sm">
                <div className="flex items-center gap-2 border-b border-sky-100 px-4 py-3">
                  <FileText className="h-4 w-4 text-[#0EA5E9]" />
                  <h3 className="text-sm font-bold text-[#050505]">
                    Obligaciones fiscales del mes
                  </h3>
                </div>
                <div className="divide-y divide-sky-100">
                  {(dashboard?.obligations ?? []).map((obl) => (
                    <div key={obl.id} className="flex items-center justify-between px-4 py-2.5">
                      <div>
                        <p className="text-sm font-semibold text-[#050505]">
                          {obl.obligationType.replace(/_/g, " ")}
                        </p>
                        <p className="text-xs text-slate-600">Vence: {obl.dueDate}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#050505]">
                          {formatCurrency(obl.amount, uiLocale)}
                        </span>
                        <Badge
                          variant={
                            obl.status === "paid"
                              ? "success"
                              : obl.status === "overdue"
                                ? "danger"
                                : "warning"
                          }
                          size="xs"
                        >
                          {obl.status === "paid"
                            ? "Pagado"
                            : obl.status === "overdue"
                              ? "Vencido"
                              : "Pendiente"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </>
        )}

        {error && (
          <Card variant="outlined" padding="sm" className="border-red-200 bg-red-50">
            <p className="text-sm font-medium text-[#B91C1C]">{error}</p>
          </Card>
        )}
      </div>
    </DoctorsPortalFrame>
  );
}
