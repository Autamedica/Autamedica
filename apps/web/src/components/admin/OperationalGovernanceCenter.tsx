import { useCallback, useEffect, useState } from 'react';
import { type Locale } from '../../i18n/index';
import { useAdminPreferences } from '../../hooks/admin/useAdminPreferences';
import { AdminDocumentsPanel } from './AdminDocumentsPanel';
import { AdminTimestamp } from './AdminTimestamp';
import { AdminConfirmDialog } from './AdminConfirmDialog';
import { syncAdminUrlParams } from '../../lib/admin/operator-context';
import { buildAdminContextHeaders } from '../../lib/admin/admin-fetch';

type Scope = {
  scope_key: string;
  operational_status: string;
  clinical_status: string;
  financial_status: string;
  commercial_status: string;
  updated_at: string;
  reason: string | null;
};
type License = {
  id: string;
  license_number: string;
  license_type: string;
  province?: string | null;
  uf_brazil?: string | null;
  status: string;
  cfm_validation_status?: string | null;
  cfm_evidence_path?: string | null;
};
type Doctor = {
  id: string;
  user_id: string;
  display_name: string;
  email: string | null;
  care_country: string | null;
  active: boolean;
  fcm_token_active: boolean;
  on_duty: boolean;
  last_heartbeat_at: string | null;
  is_online: boolean;
  presence_last_seen_at: string | null;
  licenses: License[];
};
type CertificateOverviewItem = {
  id: string;
  country_code: string | null;
  status: string;
  pdf_available: boolean;
  signature_verified: boolean;
  patient_visible?: boolean;
};
type Overview = {
  scopes: Scope[];
  doctors: Doctor[];
  online_doctors_count: number;
  online_doctors_by_country: Array<{ care_country: string; online_count: number }>;
  consents: any[];
  consent_summary: {
    br_active: number;
    ar_active: number;
    br_total: number;
    ar_total: number;
    versions: Record<string, number>;
  };
  certificates: CertificateOverviewItem[];
  clinical_events: any[];
  dispatches: any[];
  earnings: any[];
  generated_at: string;
};
type Payment = {
  id: string;
  request_id: string;
  amount_minor: number;
  currency: string;
  status: string;
  provider_payment_id: string | null;
  metadata?: Record<string, any> | null;
  assigned_doctor_id: string | null;
  created_at: string;
};
type Pricing = {
  country_code: 'BR' | 'AR';
  currency: 'BRL' | 'ARS';
  consultation_price_minor: number;
  doctor_fee_minor: number;
  partner_commission_minor: number;
  require_payment_before_dispatch: boolean;
  updated_at: string;
  change_reason: string;
};
type PricingDraft = {
  consultation_price_minor: number;
  doctor_fee_minor: number;
  partner_commission_minor: number;
  require_payment_before_dispatch: boolean;
};
type Draft = { reason: string; file: File | null };

const DOMAINS = [
  'operational_status',
  'clinical_status',
  'financial_status',
  'commercial_status',
] as const;
const LABELS: Record<string, string> = {
  operational_status: 'Infraestructura',
  clinical_status: 'Atención clínica',
  financial_status: 'Finanzas',
  commercial_status: 'Comercial',
};
const OPTIONS: Record<string, string[]> = {
  operational_status: ['healthy', 'degraded', 'outage', 'maintenance'],
  clinical_status: ['ready', 'degraded', 'pending_issuance', 'unavailable'],
  financial_status: ['ready', 'degraded', 'pending_reconciliation', 'unavailable'],
  commercial_status: ['enabled', 'limited', 'paused', 'disabled'],
};
const TAB_SLUGS = [
  'identity',
  'documents',
  'consent',
  'ledger',
  'operations',
  'commercial',
] as const;

function readInitialGovernanceTab(): number {
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('tab')?.toLowerCase();
  if (!raw) return 0;
  const idx = TAB_SLUGS.indexOf(raw as (typeof TAB_SLUGS)[number]);
  if (idx >= 0) return idx;
  const numeric = Number(raw);
  return Number.isInteger(numeric) && numeric >= 0 && numeric < TAB_SLUGS.length ? numeric : 0;
}

export interface OperationalGovernanceCenterProps {
  initialLocale?: Locale;
}

export function OperationalGovernanceCenter({
  initialLocale,
}: OperationalGovernanceCenterProps = {}) {
  const {
    locale,
    timeZone,
    dict,
    isPt,
    formatCurrencyMinor,
    translateStatus,
    translateError,
  } = useAdminPreferences({ initialLocale });
  const [tab, setTab] = useState<number>(() => readInitialGovernanceTab());
  const [overview, setOverview] = useState<Overview | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [pricing, setPricing] = useState<Pricing[]>([]);
  const [pricingDrafts, setPricingDrafts] = useState<Partial<Record<'BR' | 'AR', PricingDraft>>>({});
  const [memed, setMemed] = useState<any>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pilotCpf, setPilotCpf] = useState('');
  const [pilotCrm, setPilotCrm] = useState('006402');
  const [pilotUf, setPilotUf] = useState('RS');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmState, setConfirmState] = useState<null | {
    title: string;
    recordLabel: string;
    recordId?: string | null;
    country?: string | null;
    impact: string;
    minReasonLength: number;
    destructive?: boolean;
    onExecute: (reason: string) => Promise<void>;
  }>(null);

  const tabs = dict.admin.governance.tabs;
  const domainLabels: Record<string, string> = dict.admin.governanceDomains;
  const money = (minor: number, currency: string) => formatCurrencyMinor(minor ?? 0, currency);

  useEffect(() => {
    syncAdminUrlParams({ tab: TAB_SLUGS[tab] ?? 'identity', tz: timeZone }, { replace: true });
  }, [tab, timeZone]);

  useEffect(() => {
    const onPopState = () => setTab(readInitialGovernanceTab());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const load = useCallback(async () => {
    try {
      const [o, p, c, m, pr] = await Promise.all([
        fetch('/api/admin/governance/overview', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/finance/pharmacy-payments', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/finance/pharmacy-payments?view=commissions', {
          cache: 'no-store',
        }).then((r) => r.json()),
        fetch('/api/admin/integrations/memed-health', { cache: 'no-store' }).then((r) => r.json()),
        fetch('/api/admin/governance/pharmacy-pricing', { cache: 'no-store' }).then((r) =>
          r.json(),
        ),
      ]);
      if (!o.success) throw new Error(o.error ?? 'governance_overview_unavailable');
      setOverview(o.data);
      if (p.success) setPayments(p.data ?? []);
      if (c.success) setCommissions(c.data ?? []);
      if (pr.success) {
        setPricing(pr.data ?? []);
        setPricingDrafts((current) => {
          const next = { ...current };
          for (const row of (pr.data ?? []) as Pricing[]) {
            if (!next[row.country_code]) {
              next[row.country_code] = {
                consultation_price_minor: row.consultation_price_minor,
                doctor_fee_minor: row.doctor_fee_minor,
                partner_commission_minor: row.partner_commission_minor,
                require_payment_before_dispatch: row.require_payment_before_dispatch,
              };
            }
          }
          return next;
        });
      }
      setMemed(m.data ?? null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar gobernanza');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const count = (fn: (c: CertificateOverviewItem) => boolean) =>
    overview?.certificates.filter(fn).length ?? 0;
  const doctorName = (id: string | null) =>
    id ? overview?.doctors.find((d) => d.id === id)?.display_name ?? id : 'Sin asignar';

  const updateDomain = async (scope_key: string, domain: string, status: string) => {
    setConfirmState({
      title: dict.admin.governanceDomains.scopeConfirmTitle,
      recordLabel: `${scope_key} · ${domainLabels[domain] ?? domain} → ${translateStatus(status)}`,
      recordId: scope_key,
      country: scope_key === 'BR' || scope_key === 'AR' ? scope_key : null,
      impact: dict.admin.governanceDomains.scopeConfirmImpact,
      minReasonLength: 8,
      destructive: status === 'disabled' || status === 'outage' || status === 'paused',
      onExecute: async (reason) => {
        setBusy(true);
        try {
          const r = await fetch('/api/admin/governance/status', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...buildAdminContextHeaders({ locale, timeZone }),
            },
            body: JSON.stringify({ scope_key, domain, status, reason }),
          });
          const j = await r.json();
          if (!r.ok || !j.success) throw new Error(j.error ?? 'governance_status_update_failed');
          setNotice(`${scope_key} · ${domainLabels[domain] ?? domain} ${isPt ? 'atualizado' : 'actualizado'}`);
          await load();
        } catch (e) {
          setError(translateError(e));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const savePilotCpf = async () => {
    if (!/^\d{11}$/.test(pilotCpf)) {
      setError('Ingresá el CPF real del médico con 11 dígitos.');
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/admin/integrations/memed-pilot-identity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cpf: pilotCpf, crm: pilotCrm, uf: pilotUf }),
      });
      const j = await r.json();
      if (!r.ok || !j.success) {
        throw new Error(j.error?.message ?? j.error ?? 'memed_private_identity_persistence_failed');
      }
      setPilotCpf('');
      setNotice('CPF del médico guardado en el registro privado de Memed.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la identidad Memed');
    } finally {
      setBusy(false);
    }
  };

  const review = async (license: License) => {
    const d = drafts[license.id];
    if (!d?.file || d.reason.trim().length < 10) {
      setError('Adjuntá evidencia CFM y un motivo de al menos 10 caracteres.');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set('licenseId', license.id);
      form.set('status', 'valid');
      form.set('reviewNotes', d.reason.trim());
      form.set('evidence', d.file);
      const r = await fetch('/api/admin/doctors/cfm-review', { method: 'POST', body: form });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.error ?? 'cfm_review_failed');
      setNotice('Revisión CFM registrada con evidencia y auditoría.');
      setDrafts((x) => ({ ...x, [license.id]: { reason: '', file: null } }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error CFM');
    } finally {
      setBusy(false);
    }
  };

  const manualOverride = async (payment: Payment) => {
    setConfirmState({
      title: dict.admin.finance.manualOverrideTitle,
      recordLabel: `${money(payment.amount_minor, payment.currency)} · ${payment.request_id.slice(0, 8)}`,
      recordId: payment.id,
      country: payment.currency === 'BRL' ? 'BR' : payment.currency === 'ARS' ? 'AR' : null,
      impact: isPt
        ? 'Informe no campo abaixo o motivo e a referência externa verificável separados por " | " (ex.: Comprovante PIX conferido | E2E-PIX-12345). Valores acima do limite exigem dupla aprovação na Fila de Autorizações.'
        : 'Ingresá abajo el motivo y la referencia externa verificable separados por " | " (ej.: Comprobante PIX verificado | E2E-PIX-12345). Importes sobre el límite requieren doble aprobación en la Fila de Autorizaciones.',
      minReasonLength: 16,
      destructive: true,
      onExecute: async (combinedInput) => {
        const parts = combinedInput.split('|').map((s) => s.trim())
        const reason = parts[0] ?? ''
        const evidence_reference = parts[1] ?? ''
        if (reason.length < 10 || evidence_reference.length < 4) {
          setError(
            isPt
              ? 'Formato obrigatório: "<motivo mín. 10 chars> | <referência externa mín. 4 chars>".'
              : 'Formato obligatorio: "<motivo mín. 10 chars> | <referencia externa mín. 4 chars>".',
          )
          return
        }
        setBusy(true)
        try {
          const r = await fetch('/api/admin/finance/pharmacy-payments', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...buildAdminContextHeaders({ locale, timeZone }),
            },
            body: JSON.stringify({
              action: 'manual_approve',
              payment_id: payment.id,
              reason,
              evidence_reference,
              reason_category: 'operational_exception',
            }),
          })
          const j = await r.json()
          if (!r.ok || !j.success) throw new Error(j.error ?? 'manual_override_failed')
          setNotice(
            j?.data?.dualApprovalRequired
              ? isPt
                ? 'Dupla aprovação criada na Fila de Autorizações para outro administrador validar.'
                : 'Doble aprobación creada en la Fila de Autorizaciones para que otro administrador valide.'
              : isPt
                ? 'Exceção financeira auditada e registrada no livro razão.'
                : 'Excepción financiera auditada y registrada en el libro mayor.',
          )
          await load()
        } catch (e) {
          setError(translateError(e))
        } finally {
          setBusy(false)
        }
      },
    })
  };

  const purge = async () => {
    const reason =
      window.prompt('Motivo obligatorio de purga (mínimo 8 caracteres):')?.trim() ?? '';
    if (reason.length < 8) return;
    if (
      !window.confirm(
        'Solo se vencerán solicitudes searching con timeout vencido, sin médico asignado y sin llamada. Continuar?',
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/admin/governance/purge-orphans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const j = await r.json();
      if (!r.ok || !j.success) throw new Error(j.error ?? 'dispatch_purge_failed');
      setNotice('Solicitudes purgadas: ' + (j.data?.purged_count ?? 0));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de cola');
    } finally {
      setBusy(false);
    }
  };

  const savePricing = async (country: 'BR' | 'AR') => {
    const draft = pricingDrafts[country];
    const current = pricing.find((row) => row.country_code === country);
    if (!draft || !current) return;
    setConfirmState({
      title: dict.admin.governanceDomains.pricingConfirmTitle,
      recordLabel: `${country} · ${money(draft.consultation_price_minor, current.currency)}`,
      recordId: country,
      country,
      impact: dict.admin.governanceDomains.pricingConfirmImpact,
      minReasonLength: 8,
      onExecute: async (reason) => {
        setBusy(true);
        try {
          const r = await fetch('/api/admin/governance/pharmacy-pricing', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...buildAdminContextHeaders({ locale, timeZone, country }),
            },
            body: JSON.stringify({
              country_code: country,
              currency: current.currency,
              ...draft,
              change_reason: reason,
            }),
          });
          const j = await r.json();
          if (!r.ok || !j.success) throw new Error(j.error ?? 'pharmacy_pricing_update_failed');
          setNotice(isPt ? `Tarifa ${country} atualizada e auditada.` : `Tarifa ${country} actualizada y auditada.`);
          setPricingDrafts((x) => ({
            ...x,
            [country]: {
              consultation_price_minor: j.data.consultation_price_minor,
              doctor_fee_minor: j.data.doctor_fee_minor,
              partner_commission_minor: j.data.partner_commission_minor,
              require_payment_before_dispatch: j.data.require_payment_before_dispatch,
            },
          }));
          await load();
        } catch (e) {
          setError(translateError(e));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const renderPricingEditor = () => (
    <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
      <div className="mb-3">
        <h3 className="font-semibold text-slate-900">Tarifario operativo por país</h3>
        <p className="text-xs text-slate-600">
          Importes administrados en moneda local. Cada guardado registra actor, fecha y motivo en
          auditoría; el checkout y el matcher consumen el mismo tarifario.
        </p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {pricing.map((row) => {
          const draft = pricingDrafts[row.country_code] ?? {
            consultation_price_minor: row.consultation_price_minor,
            doctor_fee_minor: row.doctor_fee_minor,
            partner_commission_minor: row.partner_commission_minor,
            require_payment_before_dispatch: row.require_payment_before_dispatch,
          };
          const major = (minor: number) => (minor / 100).toFixed(2);
          const update = (key: keyof PricingDraft, value: number | boolean) =>
            setPricingDrafts((x) => ({ ...x, [row.country_code]: { ...draft, [key]: value } }));
          return (
            <article key={row.country_code} className="rounded-lg border bg-white p-3">
              <div className="flex items-center justify-between">
                <h4 className="font-semibold">
                  {row.country_code === 'BR' ? 'Brasil' : 'Argentina'} · {row.currency}
                </h4>
                <span className="text-xs text-slate-500">
                  {isPt ? 'Atualizado' : 'Actualizado'}{' '}
                  <AdminTimestamp value={row.updated_at} recordCountry={row.country_code} initialLocale={locale} />
                </span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-medium text-slate-600">
                  Consulta
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    disabled={busy}
                    value={major(draft.consultation_price_minor)}
                    onChange={(e) =>
                      update('consultation_price_minor', Math.round(Number(e.target.value) * 100))
                    }
                    className="mt-1 min-h-10 w-full rounded border px-2 text-sm text-slate-900"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Honorario médico
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    disabled={busy}
                    value={major(draft.doctor_fee_minor)}
                    onChange={(e) =>
                      update('doctor_fee_minor', Math.round(Number(e.target.value) * 100))
                    }
                    className="mt-1 min-h-10 w-full rounded border px-2 text-sm text-slate-900"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Comisión canal
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={busy}
                    value={major(draft.partner_commission_minor)}
                    onChange={(e) =>
                      update('partner_commission_minor', Math.round(Number(e.target.value) * 100))
                    }
                    className="mt-1 min-h-10 w-full rounded border px-2 text-sm text-slate-900"
                  />
                </label>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={draft.require_payment_before_dispatch}
                  disabled={busy}
                  onChange={(e) => update('require_payment_before_dispatch', e.target.checked)}
                />
                Exigir pago confirmado antes del despacho
              </label>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  {money(draft.consultation_price_minor, row.currency)} · médico{' '}
                  {money(draft.doctor_fee_minor, row.currency)} · canal{' '}
                  {money(draft.partner_commission_minor, row.currency)}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void savePricing(row.country_code)}
                  className="min-h-10 rounded-lg bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
                >
                  Guardar tarifa {row.country_code}
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Motivo registrado: {row.change_reason}
              </p>
            </article>
          );
        })}
      </div>
      {!pricing.length && (
        <p className="text-sm text-[#0284C7]">No se pudo cargar una tarifa activa por país.</p>
      )}
    </div>
  );

  const scopes = overview?.scopes ?? [];
  const visibleCerts = count((c) => Boolean(c.patient_visible ?? (c.signature_verified && c.pdf_available && c.status === 'signed')));
  const totalCerts = overview?.certificates.length ?? 0;
  const pendingCerts = count(
    (c) => !(c.patient_visible ?? (c.signature_verified && c.pdf_available && c.status === 'signed')),
  );

  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <header className="rounded-xl border bg-white p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-sky-700">
          Autamedica · Control central
        </p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-950">{dict.admin.governance.heading}</h1>
        <p className="mt-2 text-sm text-slate-600">
          Cuatro estados independientes por país y canal. Una incidencia clínica no apaga el canal
          comercial ni el ledger.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-8">
          {[
            ['Médicos online', overview?.online_doctors_count ?? 0],
            [
              'Online BR',
              overview?.online_doctors_by_country.find((x) => x.care_country === 'BR')
                ?.online_count ?? 0,
            ],
            [
              'Online AR',
              overview?.online_doctors_by_country.find((x) => x.care_country === 'AR')
                ?.online_count ?? 0,
            ],
            ['Médicos guardia', overview?.doctors.filter((d) => d.on_duty).length ?? 0],
            ['FCM registrado', overview?.doctors.filter((d) => d.fcm_token_active).length ?? 0],
            [
              'Despachos searching',
              overview?.dispatches.filter((d) => d.status === 'searching').length ?? 0,
            ],
            [
              locale === 'pt' ? 'Atestados visíveis' : 'Certificados visibles',
              `${visibleCerts}/${totalCerts}`,
            ],
            [
              locale === 'pt' ? 'Atestados pendentes' : 'Certificados pendientes',
              pendingCerts,
            ],
          ].map(([n, v]) => (
            <div key={String(n)} className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{n}</p>
              <p className="text-xl font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Actualización cada 15 segundos ·{' '}
          {overview?.generated_at
            ? <AdminTimestamp value={overview.generated_at} mode="time" initialLocale={locale} />
            : 'Cargando'}
        </p>
      </header>

      <nav className="flex gap-2 overflow-x-auto border-b pb-2" aria-label="Seis módulos de gobernanza">
        {tabs.map((name, i) => (
          <button
            key={name}
            type="button"
            onClick={() => setTab(i)}
            aria-current={tab === i ? 'page' : undefined}
            className={
              'shrink-0 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0ea5e9] ' +
              (tab === i
                ? 'bg-[#0ea5e9] text-white'
                : 'bg-white text-slate-700 hover:bg-sky-50')
            }
          >
            {i + 1}. {name}
          </button>
        ))}
      </nav>

      {error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-[#0284C7]">
          {notice}
        </p>
      )}

      {tab === 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Identidad y habilitación profesional</h2>
          <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
            <h3 className="font-semibold text-slate-900">
              Identidad privada del piloto Memed · Brasil
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Ingresá el CPF real del médico piloto y confirmá CRM numérico + UF. El CPF se guarda
              en memed_doctor_identities; CRM y UF se normalizan en doctors y en la matrícula CFM ya
              verificada.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <input
                type="text"
                inputMode="numeric"
                autoComplete="off"
                maxLength={11}
                pattern="[0-9]{11}"
                value={pilotCpf}
                disabled={busy}
                onChange={(e) => setPilotCpf(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="CPF real · 11 dígitos"
                className="min-h-11 rounded-lg border bg-white px-3 text-sm"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={pilotCrm}
                disabled={busy}
                onChange={(e) => setPilotCrm(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder="CRM numérico"
                className="min-h-11 rounded-lg border bg-white px-3 text-sm"
              />
              <select
                value={pilotUf}
                disabled={busy}
                onChange={(e) => setPilotUf(e.target.value)}
                className="min-h-11 rounded-lg border bg-white px-3 text-sm"
              >
                {[
                  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
                  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
                  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
                ].map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || pilotCpf.length !== 11 || pilotCrm.length === 0 || pilotUf.length !== 2}
                onClick={() => void savePilotCpf()}
                className="min-h-11 rounded-lg bg-[#0EA5E9] px-4 text-sm font-semibold text-white hover:bg-[#0284C7] disabled:opacity-50"
              >
                Guardar identidad Memed
              </button>
            </div>
          </div>

          {(overview?.doctors ?? []).map((d) => (
            <article key={d.id} className="rounded-xl border bg-white p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <h3 className="font-semibold">{d.display_name}</h3>
                  <p className="text-xs text-slate-500">
                    {d.email ?? d.user_id} · {d.care_country ?? 'País sin clasificar'}
                  </p>
                </div>
                <span className="text-xs">{d.active ? 'Activo' : 'Inactivo'}</span>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {d.licenses.map((l) => (
                  <div key={l.id} className="rounded-lg bg-slate-50 p-3">
                    <p className="text-sm font-semibold">
                      {l.license_type} · {l.license_number}
                    </p>
                    <p className="text-xs text-slate-600">
                      {l.cfm_validation_status ?? l.status} ·{' '}
                      {l.uf_brazil ?? l.province ?? 'Jurisdicción sin informar'}
                    </p>
                    {l.cfm_evidence_path && (
                      <p className="text-xs font-medium text-[#0284C7]">
                        Evidencia documental registrada
                      </p>
                    )}
                    {l.license_type === 'CRM' && (
                      <div className="mt-2 space-y-2">
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png"
                          disabled={busy}
                          onChange={(e) =>
                            setDrafts((x) => ({
                              ...x,
                              [l.id]: {
                                reason: x[l.id]?.reason ?? '',
                                file: e.target.files?.[0] ?? null,
                              },
                            }))
                          }
                          className="block w-full text-xs"
                        />
                        <textarea
                          rows={2}
                          placeholder="Motivo y fuente de validación CFM"
                          value={drafts[l.id]?.reason ?? ''}
                          disabled={busy}
                          onChange={(e) =>
                            setDrafts((x) => ({
                              ...x,
                              [l.id]: {
                                reason: e.target.value,
                                file: x[l.id]?.file ?? null,
                              },
                            }))
                          }
                          className="w-full rounded border p-2 text-sm"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void review(l)}
                          className="rounded bg-[#0EA5E9] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0284C7]"
                        >
                          Aprobar con evidencia CFM
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {!d.licenses.length && (
                <p className="mt-2 text-xs text-slate-600">
                  Sin matrícula registrada para revisión.
                </p>
              )}
            </article>
          ))}
        </section>
      )}

      {tab === 1 && (
        <AdminDocumentsPanel
          locale={locale}
          memedHealth={memed}
          brClinicalStatus={overview?.scopes.find((s) => s.scope_key === 'BR')?.clinical_status ?? null}
          arClinicalStatus={overview?.scopes.find((s) => s.scope_key === 'AR')?.clinical_status ?? null}
          consentSummary={overview?.consent_summary ?? null}
        />
      )}

      {tab === 2 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Consentimiento y privacidad · solo lectura</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              ['BR LGPD activo', overview?.consent_summary.br_active],
              ['Pacientes BR', overview?.consent_summary.br_total],
              ['AR consentimiento', overview?.consent_summary.ar_active],
              ['Pacientes AR', overview?.consent_summary.ar_total],
            ].map(([n, v]) => (
              <div key={String(n)} className="rounded-lg border bg-white p-4">
                <p className="text-xs text-slate-500">{n}</p>
                <p className="text-2xl font-semibold">{v ?? 0}</p>
              </div>
            ))}
          </div>
          <div className="rounded-xl border bg-white p-4">
            <h3 className="font-semibold">Versiones aceptadas</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(overview?.consent_summary.versions ?? {}).map(([v, n]) => (
                <span key={v} className="rounded-full bg-slate-100 px-3 py-1 text-xs">
                  {v}: {n}
                </span>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Paciente</th>
                  <th className="p-3">País</th>
                  <th className="p-3">Tipo</th>
                  <th className="p-3">Versión</th>
                  <th className="p-3">Aceptado</th>
                  <th className="p-3">Vigencia</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.consents ?? []).map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="p-3 font-mono">…{c.patient_reference}</td>
                    <td className="p-3">{c.country_code ?? '—'}</td>
                    <td className="p-3">{c.consent_type}</td>
                    <td className="p-3">{c.template_version}</td>
                    <td className="p-3">
                      <AdminTimestamp value={c.signed_at} recordCountry={c.country_code} initialLocale={locale} />
                    </td>
                    <td className="p-3">
                      {c.revoked_at
                        ? dict.admin.statuses.revoked
                        : c.expires_at ? (
                          <AdminTimestamp value={c.expires_at} mode="date" recordCountry={c.country_code} initialLocale={locale} />
                        ) : (isPt ? 'Vigente sem vencimento' : 'Vigente sin vencimiento')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            No existe acción para aceptar, revocar ni modificar consentimientos en nombre del
            paciente.
          </p>
        </section>
      )}

      {tab === 3 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Liquidaciones y comisiones · ledger</h2>
          {renderPricingEditor()}
          <div className="grid gap-3 sm:grid-cols-2">
            {pricing.map((row) => (
              <div key={row.country_code} className="rounded-lg border bg-white p-4">
                <p className="text-xs text-slate-500">
                  {row.country_code === 'BR' ? 'Brasil' : 'Argentina'} · tarifa activa
                </p>
                <p className="text-2xl font-semibold">
                  {money(row.consultation_price_minor, row.currency)}
                </p>
                <p className="text-xs text-slate-600">
                  Médico {money(row.doctor_fee_minor, row.currency)} · Canal{' '}
                  {money(row.partner_commission_minor, row.currency)}
                </p>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Cobro</th>
                  <th className="p-3">Monto</th>
                  <th className="p-3">Médico</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Excepción</th>
                  <th className="p-3">Acción</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{p.request_id.slice(0, 8)}</td>
                    <td className="p-3">{money(p.amount_minor, p.currency)}</td>
                    <td className="p-3">{doctorName(p.assigned_doctor_id)}</td>
                    <td className="p-3">{p.status}</td>
                    <td className="p-3">
                      {String(p.provider_payment_id ?? '').startsWith('MANUAL_OVERRIDE_') ||
                      p.metadata?.manual_override_by
                        ? 'MANUAL_OVERRIDE'
                        : '—'}
                    </td>
                    <td className="p-3">
                      {['pending', 'pending_payment'].includes(p.status) ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void manualOverride(p)}
                          className="rounded border px-2 py-1 text-xs font-semibold"
                        >
                          Excepción auditada
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
                {!payments.length && (
                  <tr>
                    <td colSpan={6} className="p-3 text-slate-500">
                      Sin pagos.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Comisión</th>
                  <th className="p-3">Canal</th>
                  <th className="p-3">Importe</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Referencia</th>
                </tr>
              </thead>
              <tbody>
                {commissions.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{c.id.slice(0, 8)}</td>
                    <td className="p-3">{c.partner_name}</td>
                    <td className="p-3">{money(c.amount_minor, c.currency)}</td>
                    <td className="p-3">{c.status}</td>
                    <td className="p-3">{c.payment_reference ?? '—'}</td>
                  </tr>
                ))}
                {!commissions.length && (
                  <tr>
                    <td colSpan={5} className="p-3 text-slate-500">
                      Sin comisiones.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Honorario médico</th>
                  <th className="p-3">Médico</th>
                  <th className="p-3">Neto</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Pagado</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.earnings ?? []).map((e) => (
                  <tr key={e.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{e.id.slice(0, 8)}</td>
                    <td className="p-3">{doctorName(e.doctor_id)}</td>
                    <td className="p-3">{money(e.net_amount, e.currency)}</td>
                    <td className="p-3">{e.status}</td>
                    <td className="p-3">
                      <AdminTimestamp value={e.paid_at} recordCountry={e.currency === 'BRL' ? 'BR' : e.currency === 'ARS' ? 'AR' : null} initialLocale={locale} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            MANUAL_OVERRIDE es una referencia interna y exige referencia externa verificable. No se
            genera comprobante.
          </p>
        </section>
      )}

      {tab === 4 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">Operación y disponibilidad</h2>
              <p className="text-sm text-slate-500">
                Presencia autenticada, guardia clínica, heartbeat de guardia y despachos son
                señales independientes.
              </p>
            </div>
            <button
              disabled={busy}
              onClick={() => void purge()}
              className="rounded bg-[#0EA5E9] px-3 py-2 text-sm font-semibold text-white hover:bg-[#0284C7]"
            >
              Purgar solicitudes huérfanas
            </button>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Médico</th>
                  <th className="p-3">FCM</th>
                  <th className="p-3">Presencia</th>
                  <th className="p-3">Último ping online</th>
                  <th className="p-3">Guardia</th>
                  <th className="p-3">Heartbeat guardia</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.doctors ?? []).map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="p-3">{d.display_name}</td>
                    <td className="p-3">
                      {d.fcm_token_active ? 'Registrado' : 'No registrado'}
                    </td>
                    <td className="p-3">{d.is_online ? 'Online' : 'Offline'}</td>
                    <td className="p-3">
                      <AdminTimestamp value={d.presence_last_seen_at} recordCountry={d.care_country} emptyLabel={isPt ? 'Sem sinal' : 'Sin señal'} initialLocale={locale} />
                    </td>
                    <td className="p-3">{d.on_duty ? dict.admin.statuses.on_duty : dict.admin.statuses.off_duty}</td>
                    <td className="p-3">
                      <AdminTimestamp value={d.last_heartbeat_at} recordCountry={d.care_country} emptyLabel={isPt ? 'Sem sinal' : 'Sin señal'} initialLocale={locale} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase">
                <tr>
                  <th className="p-3">Solicitud</th>
                  <th className="p-3">País</th>
                  <th className="p-3">Estado</th>
                  <th className="p-3">Timeout</th>
                  <th className="p-3">Médico</th>
                </tr>
              </thead>
              <tbody>
                {(overview?.dispatches ?? []).map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{d.id.slice(0, 8)}</td>
                    <td className="p-3">{d.care_country ?? '—'}</td>
                    <td className="p-3">{d.status}</td>
                    <td className="p-3">
                      <AdminTimestamp value={d.search_timeout_at} recordCountry={d.care_country} initialLocale={locale} />
                    </td>
                    <td className="p-3">{doctorName(d.assigned_doctor_id)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">
            Solo purga solicitudes searching con timeout vencido, sin médico asignado y sin
            call_id. Cada ejecución exige motivo y queda auditada.
          </p>
        </section>
      )}

      {tab === 5 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Habilitación comercial por país y canal</h2>
          <p className="text-sm text-slate-600">
            Cada cambio actualiza exclusivamente la dimensión elegida. Brasil/Memed,
            Argentina/Farmalink-RCTA, Jordan y Express son ámbitos separados.
          </p>
          {renderPricingEditor()}
          {['GLOBAL', 'BR', 'AR', 'JORDAN', 'EXPRESS'].map((key) => {
            const s = scopes.find((x) => x.scope_key === key);
            return (
              <article key={key} className="rounded-xl border bg-white p-4">
                <div className="flex justify-between gap-2">
                  <h3 className="font-semibold">{key}</h3>
                  <span className="text-xs text-slate-500">
                    <AdminTimestamp value={s?.updated_at} emptyLabel={isPt ? 'Sem alterações' : 'Sin cambios'} initialLocale={locale} />
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {DOMAINS.map((domain) => (
                    <label key={domain} className="space-y-1">
                      <span className="block text-xs font-semibold text-slate-600">
                        {domainLabels[domain] ?? LABELS[domain]}
                      </span>
                      <select
                        value={s?.[domain] ?? ''}
                        disabled={busy || !s}
                        onChange={(e) => void updateDomain(key, domain, e.target.value)}
                        className="w-full rounded border bg-white px-2 py-2 text-sm"
                      >
                        {OPTIONS[domain].map((v) => (
                          <option key={v} value={v}>
                            {translateStatus(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
                {s?.reason && <p className="mt-2 text-xs text-slate-500">{isPt ? 'Motivo:' : 'Motivo:'} {s.reason}</p>}
              </article>
            );
          })}
        </section>
      )}
      <AdminConfirmDialog
        open={confirmState !== null}
        title={confirmState?.title ?? ''}
        recordLabel={confirmState?.recordLabel ?? ''}
        recordId={confirmState?.recordId ?? null}
        country={confirmState?.country ?? null}
        impact={confirmState?.impact ?? ''}
        requireReason={true}
        minReasonLength={confirmState?.minReasonLength ?? 8}
        destructive={confirmState?.destructive}
        busy={busy}
        initialLocale={locale}
        onCancel={() => !busy && setConfirmState(null)}
        onConfirm={async (reason) => {
          if (!confirmState) return;
          const target = confirmState;
          setConfirmState(null);
          await target.onExecute(reason);
        }}
      />
    </main>
  );
}
