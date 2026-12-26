import { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Database } from '@autamedica/types';
import { DoctorCredentialReview } from './DoctorCredentialReview';
import { AdminTimestamp } from './AdminTimestamp';
import { createLicenseVerificationLock } from '@/lib/admin/license-verification-lock';
import { ApiError, fetchApi } from '@/lib/api-client';
import { getDoctorCountry, type DoctorCountry } from '@/lib/admin/doctor-country';
import { getClientI18n, type Locale } from '@/i18n/index';
import { getCountrySelectOptions } from '@/lib/identity/country-identity';
import {
  formatCountryDisplay,
  type AuditHistoryEntry,
  type BaseCountrySource,
  type DoctorHabilitationEntry,
  type QaScopeFilter,
  type SanitationSummary,
} from '@/lib/admin/country-qa-governance';
import { useAdminPreferences } from '@/hooks/admin/useAdminPreferences';
import {
  buildAdminRecordDeepLink,
  formatAdminDateTime,
  syncAdminUrlParams,
} from '@/lib/admin/operator-context';

type Profile = {
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  role: string;
  sss_validation_status: 'valid' | 'pending_review' | 'rejected' | 'exempt' | null;
  sss_last_checked_at: string | null;
  especialidad_registrada: string | null;
  matricula_nacional: string | null;
};

type DoctorLicense = {
  id: string;
  license_number: string;
  license_type: string;
  province: string | null;
  uf_brazil: string | null;
  status: 'active' | 'inactive' | 'suspended';
  cfm_validation_status: 'valid' | 'pending' | 'suspended' | 'cassado' | 'exempt' | null;
  cfm_last_checked_at: string | null;
  cfm_evidence_url: string | null;
  cfm_review_notes: string | null;
  cfm_reviewed_by: string | null;
  cfm_reviewed_at: string | null;
};

type Monitoring = Database['public']['Functions']['admin_license_verification_monitoring']['Returns'][number];

type Doctor = {
  id: string;
  user_id: string;
  specialty: string;
  subspecialty: string | null;
  license_number: string;
  care_country: string | null;
  license_type: string | null;
  uf_brazil: string | null;
  years_experience: number;
  consultation_fee: number;
  refeps_id: string | null;
  enrollment_entity: string | null;
  enrollment_jurisdiction: string | null;
  professional_address: string | null;
  payout_cbu: string | null;
  payout_alias: string | null;
  signature_image_url: string | null;
  stamp_image_url: string | null;
  bio: string | null;
  languages: string[] | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  profile: Profile;
  doctor_licenses?: DoctorLicense[];
  refeps_blocked?: boolean;
  license_evidence?: Monitoring['evidence_status'] | null;
  license_source?: Monitoring['source'];
  license_checked_at?: string | null;
  license_recorded_at?: string | null;
  license_next_check_at?: string | null;
  license_valid_until?: string | null;
  license_credential_changed?: boolean;
  license_missing_fields?: string[];
  license_recheck_status?: Monitoring['recheck_status'];
  can_issue_prescription?: boolean;
  last_check_error_at?: string | null;
  has_availability?: boolean;
  has_active_plan?: boolean;
  base_country?: string | null;
  base_country_source?: BaseCountrySource;
  preferred_locale?: 'es' | 'pt' | null;
  currency?: 'ARS' | 'BRL' | null;
  timezone?: string | null;
  is_qa?: boolean;
  qa_source?: 'db_flag' | 'signal' | 'none';
  qa_signal?: string | null;
  qa_reason?: string | null;
  qa_marked_at?: string | null;
  qa_expires_at?: string | null;
  qa_expired?: boolean;
  sanitation_status?: 'ok' | 'missing_country' | 'qa_account' | 'qa_expired';
  habilitations?: DoctorHabilitationEntry[];
  audit_history?: AuditHistoryEntry[];
};

type DoctorsMetaResponse = {
  items: Doctor[];
  qaScope: QaScopeFilter;
  qaIncluded: boolean;
  qaExcludedCount: number;
  sanitation: SanitationSummary;
  actorRole: string | null;
  canMutateCountryQa: boolean;
};

function hasOfficialEvidence(doctor: Doctor): boolean {
  return doctor.license_evidence === 'verified' && doctor.license_source === 'national_refeps_api'
    && Boolean(doctor.license_valid_until)
    && Date.parse(doctor.license_valid_until ?? '') > Date.now();
}

function prescriptionBadge(doctor: Doctor) {
  if (getDoctorCountry(doctor) === 'AR') {
    if (doctor.license_evidence !== 'legacy_transition' && !hasOfficialEvidence(doctor)) return null;
    if (doctor.can_issue_prescription) return 'ready';
    return doctor.license_missing_fields?.some(field => field === 'signature' || field === 'stamp')
      ? 'missing' : null;
  }
  return doctor.signature_image_url && doctor.stamp_image_url ? 'ready' : 'missing';
}

const fieldLabels: Record<string, string> = {
  license_type: 'tipo de matrícula', license_number: 'número de matrícula',
  jurisdiction: 'jurisdicción', refeps_id: 'ID ReFePS', checked_at: 'fecha de revisión sin constancia',
  professional_address: 'dirección profesional', signature: 'firma', stamp: 'sello',
};

function LegacyReviewDetails({
  doctor,
  locale,
  timeZone,
}: {
  doctor: Doctor;
  locale: Locale;
  timeZone: string;
}) {
  if (doctor.license_evidence !== 'legacy_transition') return null;
  const fields = doctor.license_missing_fields?.map(field => fieldLabels[field] ?? field);
  const formatDate = (date: string) => formatAdminDateTime(date, { locale, timeZone });
  return (
    <div className="mt-1 space-y-0.5 text-xs text-slate-600">
      {doctor.license_recorded_at && <div>Registro manual previo incorporado el {formatDate(doctor.license_recorded_at)}</div>}
      {doctor.license_checked_at && <div>Revisión manual del {formatDate(doctor.license_checked_at)}</div>}
      {doctor.license_valid_until && <div>Objetivo mensual · {formatDate(doctor.license_valid_until)}</div>}
      {doctor.license_next_check_at && <div>Próxima consulta · {formatDate(doctor.license_next_check_at)}</div>}
      {fields && fields.length > 0 && <div>Datos a completar · {fields.join(', ')}</div>}
      {doctor.license_credential_changed && <div>La ficha cambió. Corresponde volver a consultar.</div>}
      <div className="text-amber-800">El aviso de recheck es administrativo y no bloquea la emisión.</div>
    </div>
  );
}

function evidenceLabel(doctor: Doctor, locale: Locale, timeZone: string): string {
  if (doctor.refeps_blocked) return locale === 'pt' ? 'Licença irregular' : 'Matrícula irregular';
  if (doctor.license_evidence === 'legacy_transition') {
    const recheck = doctor.license_recheck_status === 'overdue' ? 'vencido'
      : doctor.license_recheck_status === 'scheduled' ? 'programado' : 'debido';
    return `Validación manual previa · recheck mensual ${recheck}`;
  }
  if (doctor.license_evidence === 'changed') return locale === 'pt' ? 'Credencial alterada' : 'Cambió la credencial';
  if (doctor.license_evidence === 'expired' || doctor.license_evidence === 'verified') {
    const parsed = doctor.license_valid_until ? Date.parse(doctor.license_valid_until) : NaN;
    const date = Number.isFinite(parsed) ? formatAdminDateTime(parsed, { locale, timeZone }) : null;
    return hasOfficialEvidence(doctor)
      ? `${locale === 'pt' ? 'Vigente até' : 'Vigente hasta'} ${date}`
      : date ? `${locale === 'pt' ? 'Verificação vencida' : 'Verificación vencida'} · ${date}` : (locale === 'pt' ? 'Verificação vencida' : 'Verificación vencida');
  }
  return locale === 'pt' ? 'Sem verificação oficial vigente' : 'Sin verificación oficial vigente';
}

function hasCfmReviewEvidence(license: DoctorLicense): boolean {
  return license.cfm_validation_status === 'valid'
    && Boolean(license.cfm_evidence_url)
    && Boolean(license.cfm_reviewed_by && license.cfm_reviewed_at && license.cfm_last_checked_at)
    && (license.cfm_review_notes?.trim().length ?? 0) >= 10;
}

type DeleteDoctorResponse = {
  success: true;
  mode: 'soft' | 'hard';
  message: string;
};


type DoctorCountryListProps = {
  country: DoctorCountry;
  doctors: Doctor[];
  selectedDoctorId: string | null;
  onSelect: (doctor: Doctor) => void;
  locale: Locale;
  timeZone: string;
};

function DoctorCountryList({ country, doctors, selectedDoctorId, onSelect, locale, timeZone }: DoctorCountryListProps) {
  const { dict } = getClientI18n(locale);
  const qaCopy = dict.admin.countryQa;
  const heading = country === 'AR'
    ? '🇦🇷 Médicos argentinos'
    : country === 'BR'
      ? '🇧🇷 Médicos brasileños'
      : '🌎 Médicos sin país identificado';
  const subtitle = country === 'AR'
    ? 'Matrículas MN / MP · SISA / REFEPS'
    : country === 'BR'
      ? 'Matrículas CRM · revisión CFM'
      : 'Revisar país y jurisdicción de matrícula';
  const validationHeading = country === 'BR' ? 'CFM' : country === 'AR' ? 'SISA' : 'Validación';

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white" aria-label={heading}>
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <h4 className="font-semibold text-slate-900">{heading}</h4>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
        <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700" aria-label={doctors.length + ' médicos'}>
          {doctors.length}
        </span>
      </header>

      {doctors.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-500">
          No hay médicos que coincidan con los filtros actuales.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-[690px] divide-y divide-slate-100 text-sm">
            <thead className="bg-white text-xs font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Médico</th>
                <th className="px-4 py-3 text-left">Especialidad</th>
                <th className="px-4 py-3 text-left">Matrícula</th>
                <th className="px-4 py-3 text-left">{validationHeading}</th>
                <th className="px-4 py-3 text-center">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {doctors.map((doctor) => {
                const profile = doctor.profile || {} as Profile;
                const selected = selectedDoctorId === doctor.id;
                const badge = prescriptionBadge(doctor);
                const evidence = evidenceLabel(doctor, locale, timeZone);
                const crmLicense = (doctor.doctor_licenses ?? []).find((license) => license.license_type === 'CRM');
                let validationLabel = 'Sin verificar';
                let validationClass = 'border-slate-200 bg-slate-50 text-slate-600';

                if (country === 'BR') {
                  if (crmLicense && hasCfmReviewEvidence(crmLicense)) {
                    validationLabel = 'CFM validado';
                    validationClass = 'border-emerald-200 bg-emerald-50 text-emerald-700';
                  } else if (crmLicense?.cfm_validation_status === 'valid') {
                    validationLabel = 'Falta evidencia';
                    validationClass = 'border-amber-200 bg-amber-50 text-amber-700';
                  } else if (crmLicense?.cfm_validation_status === 'suspended' || crmLicense?.cfm_validation_status === 'cassado') {
                    validationLabel = 'Suspendido';
                    validationClass = 'border-red-200 bg-red-50 text-red-700';
                  } else if (crmLicense?.cfm_validation_status === 'exempt') {
                    validationLabel = 'Exceptuado';
                  } else {
                    validationLabel = 'Pendiente';
                    validationClass = 'border-amber-200 bg-amber-50 text-amber-700';
                  }
                } else if (country === 'AR') {
                  const sisaStatus = profile.sss_validation_status;
                  if (doctor.refeps_blocked) {
                    validationLabel = 'Emisión bloqueada';
                    validationClass = 'border-amber-200 bg-amber-50 text-amber-800';
                  } else if (doctor.license_evidence === 'legacy_transition' && sisaStatus === 'valid') {
                    validationLabel = evidence;
                    validationClass = 'border-amber-200 bg-amber-50 text-amber-800';
                  } else if (sisaStatus === 'valid') {
                    validationLabel = hasOfficialEvidence(doctor) ? 'Verificado' : 'Solo validación interna';
                    validationClass = hasOfficialEvidence(doctor)
                      ? 'border-sky-200 bg-sky-50 text-sky-700' : 'border-amber-200 bg-amber-50 text-amber-800';
                  } else if (sisaStatus === 'pending_review') {
                    validationLabel = 'En revisión';
                    validationClass = 'border-amber-200 bg-amber-50 text-amber-700';
                  } else if (sisaStatus === 'rejected') {
                    validationLabel = 'Rechazado';
                    validationClass = 'border-red-200 bg-red-50 text-red-700';
                  } else if (sisaStatus === 'exempt') {
                    validationLabel = 'Exceptuado';
                  }
                } else {
                  validationLabel = 'País pendiente';
                }

                const jurisdiction = country === 'BR'
                  ? crmLicense?.uf_brazil || doctor.uf_brazil || crmLicense?.province || '-'
                  : doctor.enrollment_jurisdiction || '-';

                return (
                  <tr
                    key={doctor.id}
                    className={'cursor-pointer transition hover:bg-slate-50/80 ' + (selected ? 'bg-sky-50/70' : '')}
                    onClick={() => onSelect(doctor)}
                    aria-selected={selected}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                          {profile.avatar_url ? (
                            <img src={profile.avatar_url} alt={profile.first_name + ' avatar'} className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-xs font-bold text-slate-500">{profile.first_name?.[0]}{profile.last_name?.[0]}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                            {profile.first_name} {profile.last_name}
                            {country === 'AR' && hasOfficialEvidence(doctor) && (profile.sss_validation_status === 'valid' || profile.sss_validation_status === 'exempt') && doctor.has_availability && (
                              <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700" title="Validación SISA/REFEPS y agenda activa">✓ SISA</span>
                            )}
                            {badge === null ? null : badge === 'ready' ? (
                              <span className="rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700" title="Firma y sello digital cargados">✓ Receta</span>
                            ) : (
                              <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700" title="Falta firma y/o sello digital">⚠ Sin firma</span>
                            )}
                            {doctor.has_active_plan && (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700" title="Médico con plan premium activo">★ Destacado</span>
                            )}
                            {doctor.is_qa ? (
                              <span className="rounded-md border border-sky-300 bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900" title={doctor.qa_reason || doctor.qa_signal || ''}>
                                {doctor.qa_expired ? qaCopy.badgeQaExpired : qaCopy.badgeQa}
                              </span>
                            ) : (
                              <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                {qaCopy.badgeReal}
                              </span>
                            )}
                            {doctor.sanitation_status === 'missing_country' && (
                              <span className="rounded-md border border-sky-300 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                                {qaCopy.badgeMissingCountry}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{profile.email}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <span>{qaCopy.filterCountryLabel}: <strong>{doctor.base_country ?? '—'}</strong></span>
                            <span>{qaCopy.filterLocaleLabel}: <strong className="uppercase">{doctor.preferred_locale ?? qaCopy.filterLocaleUnset}</strong></span>
                            {doctor.currency && <span>{doctor.currency}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{doctor.specialty}</div>
                      {doctor.subspecialty && <div className="text-xs text-slate-500">{doctor.subspecialty}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-800">{doctor.license_number || '-'}</div>
                      <div className="text-xs text-slate-500">{jurisdiction}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={'inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ' + validationClass}>
                        {validationLabel}
                      </span>
                      {country === 'AR' && (
                        <div className="mt-1 text-xs text-slate-600">
                          {validationLabel !== evidence && <div>{evidence}</div>}
                          <LegacyReviewDetails doctor={doctor} locale={locale} timeZone={timeZone} />
                          {doctor.last_check_error_at && (
                            <div className="text-amber-800">
                              {locale === 'pt' ? 'Última falha' : 'Último fallo'} ·{' '}
                              <AdminTimestamp value={doctor.last_check_error_at} recordCountry={country} initialLocale={locale} />
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={'inline-flex h-2 w-2 rounded-full ' + (doctor.active ? 'bg-emerald-500' : 'bg-slate-300')} />
                      <span className="ml-1.5 text-xs font-medium text-slate-600">{doctor.active ? 'Activo' : 'Inactivo'}</span>
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => onSelect(doctor)}
                        aria-label={'Abrir ficha de ' + (profile.first_name || 'médico')}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-sky-500 hover:text-sky-700"
                      >
                        Ver ficha
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export interface DoctorDashboardFilters {
  searchQuery: string;
  sisaFilter: string;
  statusFilter: string;
  qaScope: QaScopeFilter;
  countryFilter: string;
}

export function parseDoctorDashboardUrlFilters(
  search: string | URLSearchParams | null | undefined,
): DoctorDashboardFilters {
  const params =
    search instanceof URLSearchParams
      ? search
      : new URLSearchParams(typeof search === 'string' ? search : '');
  const rawQaScope = params.get('qaScope');
  return {
    searchQuery: params.get('q') ?? '',
    sisaFilter: params.get('sisa') ?? 'all',
    statusFilter: params.get('status') ?? 'all',
    qaScope: rawQaScope === 'all' || rawQaScope === 'qa_only' ? rawQaScope : 'real_only',
    countryFilter: params.get('country') ?? 'all',
  };
}

export interface DoctorAdminDashboardProps {
  initialLocale?: Locale;
  initialFilters?: Partial<DoctorDashboardFilters>;
}

export function DoctorAdminDashboard({
  initialLocale,
  initialFilters,
}: DoctorAdminDashboardProps = {}) {
  const { locale, timeZone, dict, isPt } = useAdminPreferences({ initialLocale });
  const licenseVerificationLock = useRef(createLicenseVerificationLock());
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [sanitation, setSanitation] = useState<SanitationSummary | null>(null);
  const [qaExcludedCount, setQaExcludedCount] = useState(0);
  const [canMutateCountryQa, setCanMutateCountryQa] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Search & Filter state (deterministic on SSR & initial hydration; URL synced post-hydration when omitted)
  const [searchQuery, setSearchQuery] = useState<string>(() => initialFilters?.searchQuery ?? '');
  const [sisaFilter, setSisaFilter] = useState<string>(() => initialFilters?.sisaFilter ?? 'all');
  const [statusFilter, setStatusFilter] = useState<string>(() => initialFilters?.statusFilter ?? 'all');
  const [qaScope, setQaScope] = useState<QaScopeFilter>(() => {
    const raw = initialFilters?.qaScope;
    return raw === 'all' || raw === 'qa_only' ? raw : 'real_only';
  });
  const [countryFilter, setCountryFilter] = useState<string>(() => initialFilters?.countryFilter ?? 'all');
  const [localeFilter, setLocaleFilter] = useState<string>('all');
  const [hasHydratedUrl, setHasHydratedUrl] = useState<boolean>(() => Boolean(initialFilters));

  const qaCopy = dict.admin.countryQa;
  const isoOptions = useMemo(() => getCountrySelectOptions(locale), [locale]);

  const sourceLabel = (source: BaseCountrySource | undefined): string => {
    if (source === 'declared') return qaCopy.sourceDeclared;
    if (source === 'document') return qaCopy.sourceDocument;
    if (source === 'admin') return qaCopy.sourceAdmin;
    if (source === 'legacy_inferred') return qaCopy.sourceLegacyInferred;
    return qaCopy.sourceUnknown;
  };

  // Modal / Side-over state
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isVerifyingSisa, setIsVerifyingSisa] = useState(false);
  const [cfmEvidenceFiles, setCfmEvidenceFiles] = useState<Record<string, File | null>>({});
  const [cfmReviewNotes, setCfmReviewNotes] = useState<Record<string, string>>({});
  const [reviewingCfmLicenseId, setReviewingCfmLicenseId] = useState<string | null>(null);

  // Form states for New / Edit doctor
  const [editForm, setEditForm] = useState<Partial<Doctor & Profile & {
    firstName: string;
    lastName: string;
    phone: string | null;
    role: string;
    matriculaNacional: string;
    especialidadRegistrada: string;
    sssValidationStatus: string;
    baseCountry: string;
    careCountry: string;
    preferredLocale: string;
    isQa: boolean;
    qaExpiresAt: string;
    changeReason: string;
    confirmImpact: boolean;
  }>>({});
  const [newForm, setNewForm] = useState({
    email: '',
    firstName: '',
    lastName: '',
    phone: '',
    specialty: '',
    subspecialty: '',
    licenseNumber: '',
    yearsExperience: '0',
    consultationFee: '0',
    enrollmentEntity: '',
    enrollmentJurisdiction: '',
    professionalAddress: '',
    payoutCbu: '',
    payoutAlias: '',
    bio: '',
    languages: '',
    sssValidationStatus: 'pending_review',
    matriculaNacional: '',
    especialidadRegistrada: '',
    active: true,
    baseCountry: 'AR',
    careCountry: 'AR',
    preferredLocale: 'es',
    isQa: false,
    qaReason: '',
    qaExpiresAt: '',
    confirmImpact: false,
  });

  // Load doctors on init and when QA scope changes
  const fetchDoctors = useCallback(async (refreshId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('qaScope', qaScope);
      params.set('withMeta', '1');
      const data = await fetchApi<DoctorsMetaResponse | Doctor[]>(`/api/admin/doctors?${params.toString()}`);
      let items: Doctor[];
      if (Array.isArray(data)) {
        items = data;
      } else if (data && Array.isArray(data.items)) {
        items = data.items;
        setSanitation(data.sanitation);
        setQaExcludedCount(data.qaExcludedCount);
        setCanMutateCountryQa(data.canMutateCountryQa);
      } else {
        throw new Error('La respuesta del servidor no tiene el formato esperado.');
      }
      setDoctors(items);
      const urlRecordId = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('record') : null;
      const targetId = refreshId ?? urlRecordId;
      if (targetId) setSelectedDoctor(items.find((doctor) => doctor.id === targetId) ?? null);
    } catch (err) {
      if (refreshId) {
        setDoctors((prev) => prev.map((doctor) => doctor.id === refreshId
          ? { ...doctor, license_evidence: null, license_valid_until: null } : doctor));
        setSelectedDoctor(null);
      }
      setError(
        err instanceof ApiError && err.status === 401
          ? 'No autorizado. Debes ser administrador para acceder.'
          : err instanceof Error
            ? err.message
            : 'Error inesperado al conectar con el servidor.'
      );
    } finally {
      setLoading(false);
    }
  }, [qaScope]);

  useEffect(() => {
    if (hasHydratedUrl) return;
    const urlFilters = parseDoctorDashboardUrlFilters(window.location.search);
    setSearchQuery(urlFilters.searchQuery);
    setSisaFilter(urlFilters.sisaFilter);
    setStatusFilter(urlFilters.statusFilter);
    setQaScope(urlFilters.qaScope);
    setCountryFilter(urlFilters.countryFilter);
    setHasHydratedUrl(true);
  }, [hasHydratedUrl]);

  useEffect(() => {
    if (!hasHydratedUrl) return;
    void fetchDoctors();
  }, [fetchDoctors, hasHydratedUrl]);

  const handleExportDoctorsCsv = () => {
    const params = new URLSearchParams();
    params.set('qaScope', qaScope);
    if (countryFilter !== 'all') params.set('country', countryFilter);
    if (localeFilter !== 'all') params.set('locale', localeFilter);
    params.set('format', 'csv');
    window.open(`/api/admin/doctors?${params.toString()}`, '_blank', 'noopener');
  };

  useEffect(() => {
    if (!hasHydratedUrl) return;
    syncAdminUrlParams(
      {
        q: searchQuery.trim() || null,
        sisa: sisaFilter === 'all' ? null : sisaFilter,
        status: statusFilter === 'all' ? null : statusFilter,
        record: selectedDoctor?.id ?? null,
        tz: timeZone,
      },
      { replace: true },
    );
  }, [hasHydratedUrl, searchQuery, sisaFilter, statusFilter, selectedDoctor?.id, timeZone]);

  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const urlFilters = parseDoctorDashboardUrlFilters(params);
      setSearchQuery(urlFilters.searchQuery);
      setSisaFilter(urlFilters.sisaFilter);
      setStatusFilter(urlFilters.statusFilter);
      setQaScope(urlFilters.qaScope);
      setCountryFilter(urlFilters.countryFilter);
      const rec = params.get('record');
      setSelectedDoctor(rec ? doctors.find((d) => d.id === rec) ?? null : null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [doctors]);

  // Filtered doctors list
  const filteredDoctors = useMemo(() => {
    if (!Array.isArray(doctors)) return [];
    return doctors.filter((doc) => {
      const p = doc.profile || {} as Profile;
      const fullName = `${p.first_name || ''} ${p.last_name || ''}`.toLowerCase();
      const email = (p.email || '').toLowerCase();
      const spec = (doc.specialty || '').toLowerCase();
      const lic = (doc.license_number || '').toLowerCase();
      const query = searchQuery.toLowerCase();

      // Search matches
      const matchesSearch =
        fullName.includes(query) ||
        email.includes(query) ||
        spec.includes(query) ||
        lic.includes(query);

      // SISA matches
      const matchesSisa =
        sisaFilter === 'all' ||
        (sisaFilter === 'failed' && Boolean(doc.last_check_error_at)) ||
        (sisaFilter === 'legacy' && doc.license_evidence === 'legacy_transition') ||
        (sisaFilter === 'stale' && getDoctorCountry(doc) === 'AR'
          && doc.license_evidence !== 'legacy_transition' && !hasOfficialEvidence(doc)) ||
        (doc.refeps_blocked ? sisaFilter === 'blocked'
          : (sisaFilter === 'null' && p.sss_validation_status === null) || p.sss_validation_status === sisaFilter);

      // Status matches
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && doc.active) ||
        (statusFilter === 'inactive' && !doc.active) ||
        (statusFilter === 'missing_country' && doc.sanitation_status === 'missing_country');

      // Country matches
      const doctorCountry = getDoctorCountry(doc);
      const matchesCountry =
        countryFilter === 'all' ||
        doctorCountry === countryFilter ||
        doc.base_country === countryFilter;

      // Locale matches
      const matchesLocale =
        localeFilter === 'all' ||
        (localeFilter === 'unset' ? !doc.preferred_locale : doc.preferred_locale === localeFilter);

      return matchesSearch && matchesSisa && matchesStatus && matchesCountry && matchesLocale;
    });
  }, [doctors, searchQuery, sisaFilter, statusFilter, countryFilter, localeFilter]);

  const countryGroups = useMemo(() => ({
    AR: filteredDoctors.filter((doctor) => getDoctorCountry(doctor) === 'AR'),
    BR: filteredDoctors.filter((doctor) => getDoctorCountry(doctor) === 'BR'),
    UNKNOWN: filteredDoctors.filter((doctor) => getDoctorCountry(doctor) === 'UNKNOWN'),
  }), [filteredDoctors]);

  // Statistics calculated in real-time matching the active filtered list
  const stats = useMemo(() => {
    const source = filteredDoctors;
    const total = source.length;
    const active = source.filter((d) => d.active).length;
    const argentineDoctors = source.filter((doctor) => getDoctorCountry(doctor) === 'AR');
    const pendingSisa = argentineDoctors.filter((doctor) => !doctor.refeps_blocked && doctor.profile?.sss_validation_status === 'pending_review').length;
    const validSisa = argentineDoctors.filter((doctor) => hasOfficialEvidence(doctor) && doctor.profile?.sss_validation_status === 'valid').length;
    return { total, active, pendingSisa, validSisa };
  }, [filteredDoctors]);

  // Open Edit Side-Over
  function handleEditClick(doctor: Doctor) {
    if (licenseVerificationLock.current.isRunning() || isSaving) return;
    setSelectedDoctor(doctor);
    const p = doctor.profile || {} as Profile;
    setEditForm({
      ...doctor,
      firstName: p.first_name,
      lastName: p.last_name,
      phone: p.phone,
      role: p.role,
      sssValidationStatus: p.sss_validation_status || 'pending_review',
      matriculaNacional: p.matricula_nacional || '',
      especialidadRegistrada: p.especialidad_registrada || '',
      baseCountry: doctor.base_country || '',
      careCountry: doctor.care_country || '',
      preferredLocale: doctor.preferred_locale || '',
      isQa: Boolean(doctor.is_qa),
      qaExpiresAt: doctor.qa_expires_at ? doctor.qa_expires_at.slice(0, 10) : '',
      changeReason: '',
      confirmImpact: false,
    });
    setSuccessMessage(null);
  }

  // Handle Edit Input Change
  function handleEditChange(key: string, value: string | number | boolean | null) {
    if (licenseVerificationLock.current.isRunning()) return;
    setEditForm((prev) => ({ ...prev, [key]: value }));
  }

  const editCountryOrQaChanged = Boolean(
    selectedDoctor &&
      ((editForm.baseCountry ?? '') !== (selectedDoctor.base_country ?? '') ||
        (editForm.careCountry ?? '') !== (selectedDoctor.care_country ?? '') ||
        Boolean(editForm.isQa) !== Boolean(selectedDoctor.is_qa)),
  );

  // Submit Edit Doctor
  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoctor || licenseVerificationLock.current.isRunning()) return;

    if (
      editCountryOrQaChanged &&
      ((editForm.changeReason ?? '').trim().length < 8 || !editForm.confirmImpact)
    ) {
      setError(qaCopy.reasonRequiredError);
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await fetchApi<Doctor>(`/api/admin/doctors/${selectedDoctor.id}`, {
        method: 'PUT',
        body: {
          ...editForm,
          baseCountry: editForm.baseCountry || null,
          careCountry: editForm.careCountry || null,
          preferredLocale: editForm.preferredLocale || null,
          isQa: Boolean(editForm.isQa),
          qaExpiresAt:
            editForm.isQa && editForm.qaExpiresAt
              ? new Date(`${editForm.qaExpiresAt}T23:59:59Z`).toISOString()
              : null,
          changeReason: editForm.changeReason?.trim() || undefined,
        },
      });

      setSuccessMessage('Información médica actualizada con éxito.');

      await fetchDoctors(selectedDoctor.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar los cambios.');
    } finally {
      setIsSaving(false);
    }
  }

  // Perform live verification against national SISA/REFEPS registry
  async function handleVerifyLiveLicense(persist: boolean = true) {
    if (!selectedDoctor || isSaving || !licenseVerificationLock.current.start()) return;

    setIsVerifyingSisa(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const data = await fetchApi<{
        doctorId: string;
        userId: string;
        matricula: string;
        fullName: string;
        isValid: boolean;
        status: 'valid' | 'rejected' | 'pending_review';
        checkedAt: string;
        source: string;
        practitionerId?: string;
        registeredSpecialty?: string | null;
        province?: string;
      }>('/api/admin/doctors/license-verify-live', {
        method: 'POST',
        body: {
          doctorId: selectedDoctor.id,
          matricula: editForm.license_number ?? selectedDoctor.license_number,
          jurisdiction: editForm.enrollment_jurisdiction ?? selectedDoctor.enrollment_jurisdiction ?? undefined,
          persist,
        },
      });

      setSuccessMessage(
        persist
          ? data.status === 'valid' ? 'Verificación oficial guardada.' : 'Resultado guardado. Revisá la habilitación antes de emitir.'
          : `Consulta SISA completada: ${
              data.isValid ? 'Matrícula activa en REFEPS' : 'Matrícula no encontrada o suspendida'
            }. Se cargaron los datos en el formulario (debes Guardar la Ficha).`
      );

      // Update local form state (always needed for both flows to hydrate inputs)
      setEditForm((prev) => ({
        ...prev,
        sssValidationStatus: data.status,
        matriculaNacional: data.matricula,
        license_number: data.matricula,
        refeps_id: data.practitionerId ?? prev.refeps_id,
        enrollment_jurisdiction: data.province ?? prev.enrollment_jurisdiction,
        especialidadRegistrada: data.registeredSpecialty ?? prev.especialidadRegistrada,
      }));

      if (persist) await fetchDoctors(selectedDoctor.id);
    } catch (err) {
      if (persist) await fetchDoctors(selectedDoctor.id);
      setError(err instanceof Error ? err.message : 'Fallo en la verificación live contra SISA.');
    } finally {
      licenseVerificationLock.current.finish();
      setIsVerifyingSisa(false);
    }
  }

  async function handleCfmManualReview(license: DoctorLicense, status: 'valid' | 'pending') {
    if (!selectedDoctor || reviewingCfmLicenseId) return;

    const evidence = cfmEvidenceFiles[license.id] ?? null;
    const notes = (cfmReviewNotes[license.id] ?? '').trim();
    if (notes.length < 10) {
      setError('Escribe una nota de revisión de al menos 10 caracteres.');
      return;
    }
    if (status === 'valid' && !evidence) {
      setError('Adjunta el comprobante oficial o la documentación comprobada para aprobar.');
      return;
    }

    setReviewingCfmLicenseId(license.id);
    setError(null);
    setSuccessMessage(null);

    try {
      const formData = new FormData();
      formData.append('licenseId', license.id);
      formData.append('status', status);
      formData.append('reviewNotes', notes);
      if (evidence) formData.append('evidence', evidence);

      const response = await fetch('/api/admin/doctors/cfm-review', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || !payload?.data?.license) {
        const message = payload?.error?.message ?? payload?.error ?? `No se pudo guardar la revisión (HTTP ${response.status}).`;
        throw new Error(typeof message === 'string' ? message : JSON.stringify(message));
      }

      const updatedLicense = payload.data.license as DoctorLicense;
      const updateDoctor = (doctor: Doctor): Doctor => ({
        ...doctor,
        doctor_licenses: (doctor.doctor_licenses ?? []).map((item) =>
          item.id === updatedLicense.id ? updatedLicense : item,
        ),
      });
      setDoctors((prev) => prev.map((doctor) => doctor.id === selectedDoctor.id ? updateDoctor(doctor) : doctor));
      setSelectedDoctor((prev) => prev ? updateDoctor(prev) : null);
      setCfmEvidenceFiles((prev) => ({ ...prev, [license.id]: null }));
      setCfmReviewNotes((prev) => ({ ...prev, [license.id]: '' }));
      setSuccessMessage(status === 'valid'
        ? 'Matrícula CRM aprobada con evidencia y revisión registrada.'
        : 'Matrícula CRM quedó pendiente; no habilita el despacho clínico.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la revisión manual CFM.');
    } finally {
      setReviewingCfmLicenseId(null);
    }
  }

  // Handle Soft / Hard Delete
  async function handleDeleteDoctor(mode: 'soft' | 'hard') {
    if (!selectedDoctor || licenseVerificationLock.current.isRunning()) return;

    const confirmMsg =
      mode === 'hard'
        ? '¿Estás absolutamente seguro de eliminar permanentemente a este médico de la base de datos? Esta acción intentará un borrado físico y demotará su cuenta.'
        : '¿Confirmas que deseas desactivar a este médico? No podrá atender llamadas ni aparecer en las búsquedas, pero se conservará su historial clínico.';

    if (!window.confirm(confirmMsg)) return;

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const data = await fetchApi<DeleteDoctorResponse>(`/api/admin/doctors/${selectedDoctor.id}?mode=${mode}`, {
        method: 'DELETE',
      });

      setSuccessMessage(data.message);

      if (mode === 'hard' && data.mode === 'hard') {
        // Remove from list entirely if physically deleted
        setDoctors((prev) => prev.filter((d) => d.id !== selectedDoctor.id));
        setSelectedDoctor(null);
      } else {
        // Update to inactive in local list
        setDoctors((prev) =>
          prev.map((d) =>
            d.id === selectedDoctor.id ? { ...d, active: false, profile: { ...d.profile, role: data.mode === 'hard' ? 'patient' : d.profile.role } } : d
          )
        );
        // Refresh sidebar
        setSelectedDoctor((prev) => prev ? { ...prev, active: false } : null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al dar de baja el médico.');
    } finally {
      setIsSaving(false);
    }
  }

  // Handle New Input Change
  function handleNewChange(key: string, value: string | number | boolean | null) {
    setNewForm((prev) => ({ ...prev, [key]: value }));
  }

  // Submit Register New Doctor
  async function handleNewSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!newForm.email) {
      alert('El email es obligatorio');
      return;
    }
    if (newForm.isQa && (newForm.qaReason.trim().length < 8 || !newForm.confirmImpact)) {
      setError(qaCopy.reasonRequiredError);
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await fetchApi<Doctor>('/api/admin/doctors', {
        method: 'POST',
        body: {
          ...newForm,
          qaExpiresAt:
            newForm.isQa && newForm.qaExpiresAt
              ? new Date(`${newForm.qaExpiresAt}T23:59:59Z`).toISOString()
              : undefined,
        },
      });

      setIsNewModalOpen(false);
      await fetchDoctors();

      // Reset Form
      setNewForm({
        email: '',
        firstName: '',
        lastName: '',
        phone: '',
        specialty: '',
        subspecialty: '',
        licenseNumber: '',
        yearsExperience: '0',
        consultationFee: '0',
        enrollmentEntity: '',
        enrollmentJurisdiction: '',
        professionalAddress: '',
        payoutCbu: '',
        payoutAlias: '',
        bio: '',
        languages: '',
        sssValidationStatus: 'pending_review',
        matriculaNacional: '',
        especialidadRegistrada: '',
        active: true,
        baseCountry: 'AR',
        careCountry: 'AR',
        preferredLocale: locale,
        isQa: false,
        qaReason: '',
        qaExpiresAt: '',
        confirmImpact: false,
      });

      alert('Médico registrado y dado de alta con éxito.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al registrar el médico.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 📊 KPI Cards Section */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Médicos Registrados</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-slate-900">{stats.total}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Total</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Cuentas médicas activas (no implica habilitación)</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-slate-900">{stats.active}</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
              {stats.total > 0 ? `${Math.round((stats.active / stats.total) * 100)}%` : '0%'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Validación SISA Pendiente · Argentina</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-amber-600">{stats.pendingSisa}</span>
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Revisión</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Validación SISA vigente · Argentina</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-3xl font-bold tracking-tight text-emerald-600">{stats.validSisa}</span>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">Validación AR</span>
          </div>
        </div>
      </section>

      {qaScope !== 'real_only' && (
        <div role="status" className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          <p className="font-semibold text-sky-900">{qaCopy.qaIncludedBannerTitle}</p>
          <p className="mt-0.5 text-xs text-sky-800">{qaCopy.qaIncludedBannerBody}</p>
        </div>
      )}

      {/* Sanitation & Scope Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-200 bg-white px-4 py-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 font-semibold text-sky-800">
            {qaCopy.scopeDeclarationLabel}: {qaScope === 'real_only' ? qaCopy.qaScopeRealOnly : qaScope === 'qa_only' ? qaCopy.qaScopeQaOnly : qaCopy.qaScopeAll}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
            {qaCopy.realTotalSummary}: {sanitation?.realTotal ?? doctors.filter((d) => !d.is_qa).length}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
            {qaCopy.qaExcludedSummary}: {qaExcludedCount}
          </span>
          <button
            type="button"
            onClick={() => { setQaScope('real_only'); setCountryFilter('UNKNOWN'); setStatusFilter('missing_country'); }}
            className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 font-semibold text-sky-900 hover:bg-sky-100"
          >
            {qaCopy.missingCountrySummary}: {sanitation?.realMissingCountry ?? 0}
          </button>
        </div>
        <button
          type="button"
          onClick={handleExportDoctorsCsv}
          className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 transition hover:bg-sky-100"
        >
          {qaCopy.exportCsvButton}
        </button>
      </section>

      {/* 🔍 Search & Filters Bar */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="flex-1 max-w-md">
          <label htmlFor="search" className="sr-only">Buscar médico</label>
          <div className="relative">
            <input
              id="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nombre, especialidad, matrícula o email..."
              className="w-full h-10 rounded-lg border border-slate-300 pl-10 pr-4 text-sm placeholder-slate-400 outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            />
            <span className="absolute left-3 top-2.5 text-slate-400">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="sisa-filter" className="text-xs font-bold uppercase text-slate-500">SISA</label>
            <select
              id="sisa-filter"
              value={sisaFilter}
              onChange={(e) => setSisaFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            >
              <option value="all">Todos los estados</option>
              <option value="blocked">Bloqueados por ReFePS</option>
              <option value="legacy">Validación manual previa</option>
              <option value="stale">Sin evidencia vigente</option>
              <option value="failed">Con fallos de consulta</option>
              <option value="valid">Validación interna</option>
              <option value="pending_review">Pendientes (Pending Review)</option>
              <option value="rejected">Rechazados (Rejected)</option>
              <option value="exempt">Exceptuados (Exempt)</option>
              <option value="null">Sin verificar</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="doctor-qa-scope" className="text-xs font-bold uppercase text-slate-500">{qaCopy.qaScopeLabel}</label>
            <select
              id="doctor-qa-scope"
              value={qaScope}
              onChange={(e) => setQaScope(e.target.value as QaScopeFilter)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            >
              <option value="real_only">{qaCopy.qaScopeRealOnly}</option>
              <option value="all">{qaCopy.qaScopeAll}</option>
              <option value="qa_only">{qaCopy.qaScopeQaOnly}</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="doctor-country-filter" className="text-xs font-bold uppercase text-slate-500">{qaCopy.filterCountryLabel}</label>
            <select
              id="doctor-country-filter"
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            >
              <option value="all">{qaCopy.filterCountryAll}</option>
              <option value="AR">{dict.admin.countries.AR} (AR)</option>
              <option value="BR">{dict.admin.countries.BR} (BR)</option>
              <option value="UNKNOWN">{qaCopy.filterCountryUnknown}</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="doctor-locale-filter" className="text-xs font-bold uppercase text-slate-500">{qaCopy.filterLocaleLabel}</label>
            <select
              id="doctor-locale-filter"
              value={localeFilter}
              onChange={(e) => setLocaleFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            >
              <option value="all">{qaCopy.filterLocaleAll}</option>
              <option value="es">{qaCopy.filterLocaleEs}</option>
              <option value="pt">{qaCopy.filterLocalePt}</option>
              <option value="unset">{qaCopy.filterLocaleUnset}</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="status-filter" className="text-xs font-bold uppercase text-slate-500">Estado</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-sm outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500"
            >
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
              <option value="missing_country">{qaCopy.filterStatusMissingCountry}</option>
            </select>
          </div>

          <button
            onClick={() => setIsNewModalOpen(true)}
            className="inline-flex h-10 items-center justify-center rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white shadow transition hover:bg-sky-700 hover:shadow-md"
          >
            Registrar Médico
          </button>
        </div>
      </section>

      {doctors.some(doctor => doctor.refeps_blocked) && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-white p-4">
          <ShieldAlert aria-hidden="true" className="h-6 w-6 text-amber-500" />
          <p className="flex-1 text-sm font-semibold text-sky-800">ReFePS bloqueó la emisión por matrícula irregular.</p>
          <button type="button" className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
            onClick={() => { setSearchQuery(''); setStatusFilter('all'); setSisaFilter('blocked'); }}>
            Revisar matrículas
          </button>
        </div>
      )}

      {/* ⚠️ Messages */}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 shadow-sm">
          <div className="flex">
            <svg className="mr-3 h-5 w-5 text-red-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{error}</span>
          </div>
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800 shadow-sm">
          <div className="flex">
            <svg className="mr-3 h-5 w-5 text-emerald-600 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span>{successMessage}</span>
          </div>
        </div>
      )}

      {/* 📋 Doctors List & Detail Slide-Over Layout */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Country-separated doctor directories */}
        <section className={'lg:col-span-2 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 shadow-sm ' + (selectedDoctor ? 'hidden lg:block' : '')}>
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
            <div>
              <h3 className="font-semibold text-slate-900">Directorio médico por país</h3>
              <p className="mt-0.5 text-xs text-slate-500">Argentina y Brasil se administran en listas independientes.</p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
              {filteredDoctors.length} en vista
            </span>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-300 border-t-sky-600"></div>
              <p className="mt-4 text-sm font-medium">Cargando base médica en tiempo real...</p>
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="py-20 text-center text-slate-500">
              <h4 className="text-lg font-medium text-slate-900">Ningún médico coincide</h4>
              <p className="mt-2 text-sm text-slate-500">Prueba ajustando los filtros de búsqueda o el estado de validación.</p>
            </div>
          ) : (
            <div className="grid gap-4 p-4 xl:grid-cols-2">
              <DoctorCountryList
                country="AR"
                doctors={countryGroups.AR}
                selectedDoctorId={selectedDoctor?.id ?? null}
                onSelect={handleEditClick}
                locale={locale}
                timeZone={timeZone}
              />
              <DoctorCountryList
                country="BR"
                doctors={countryGroups.BR}
                selectedDoctorId={selectedDoctor?.id ?? null}
                onSelect={handleEditClick}
                locale={locale}
                timeZone={timeZone}
              />
              {countryGroups.UNKNOWN.length > 0 && (
                <div className="xl:col-span-2">
                  <DoctorCountryList
                    country="UNKNOWN"
                    doctors={countryGroups.UNKNOWN}
                    selectedDoctorId={selectedDoctor?.id ?? null}
                    onSelect={handleEditClick}
                    locale={locale}
                    timeZone={timeZone}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* Selected Doctor detail edit panel (Side-Over styled) */}
        {selectedDoctor && (
          <section className="lg:col-span-1 rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col overflow-hidden max-h-[85vh] sticky top-8">
            <div className="border-b border-slate-200 px-5 py-4 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-semibold text-slate-800">Control Médico / Ficha</h3>
              <button
                disabled={isVerifyingSisa || isSaving}
                onClick={() => {
                  if (!licenseVerificationLock.current.isRunning()) setSelectedDoctor(null);
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
                <div className="h-16 w-16 overflow-hidden rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center">
                  {selectedDoctor.profile?.avatar_url ? (
                    <img src={selectedDoctor.profile.avatar_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-xl font-bold text-slate-500">
                      {selectedDoctor.profile?.first_name?.[0]}{selectedDoctor.profile?.last_name?.[0]}
                    </span>
                  )}
                </div>
                <div>
                  <h4 className="text-lg font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                    Dr/a. {selectedDoctor.profile?.first_name} {selectedDoctor.profile?.last_name}
                    {hasOfficialEvidence(selectedDoctor) && (selectedDoctor.profile?.sss_validation_status === 'valid' || selectedDoctor.profile?.sss_validation_status === 'exempt') && selectedDoctor.has_availability && (
                      <svg className="h-4.5 w-4.5 text-emerald-600 shrink-0 inline-block align-middle" viewBox="0 0 24 24" fill="currentColor">
                        <title>Profesional verificado en SISA/REFEPS y con agenda activa</title>
                        <path d="M23 12l-2.44-2.78.34-3.68-3.61-.82-1.89-3.18L12 3 8.6 1.54 6.71 4.72l-3.61.81.34 3.68L1 12l2.44 2.78-.34 3.69 3.61.82 1.89 3.18L12 21l3.4 1.46 1.89-3.18 3.61-.82-.34-3.68L23 12zm-13 5l-4-4 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                      </svg>
                    )}
                    {selectedDoctor.has_active_plan && (
                      <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/10" title="Médico con plan premium activo">
                        ★ Destacado
                      </span>
                    )}
                    {prescriptionBadge(selectedDoctor) === null ? null : prescriptionBadge(selectedDoctor) === 'ready' ? (
                      <span className="inline-flex items-center rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-semibold text-sky-700 ring-1 ring-inset ring-sky-600/10" title="Firma y Sello digital cargados correctamente para emitir recetas">
                        ✓ Receta Digital
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-rose-50 px-1.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/10" title="Falta subir firma y/o sello digital para habilitar emisión de recetas">
                        ⚠ Sin Firma/Sello
                      </span>
                    )}
                  </h4>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    ID: {selectedDoctor.id.slice(0, 8)} | Rol: {selectedDoctor.profile?.role}
                  </p>
                  <p className="text-xs text-slate-400">
                    {isPt ? 'Criado em ' : 'Creado el '}
                    <AdminTimestamp
                      value={selectedDoctor.created_at}
                      mode="date"
                      recordCountry={getDoctorCountry(selectedDoctor)}
                      initialLocale={locale}
                    />
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const link = buildAdminRecordDeepLink('/admin/doctors', selectedDoctor.id, {
                        currentSearch: typeof window !== 'undefined' ? window.location.search : '',
                        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
                      });
                      void navigator.clipboard?.writeText(link);
                      setCopiedLink(true);
                      window.setTimeout(() => setCopiedLink(false), 2000);
                    }}
                    className="mt-1 inline-flex items-center rounded border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-50"
                  >
                    {copiedLink ? dict.admin.preferencesBar.linkCopied : dict.admin.doctorsModule.copyDeepLink}
                  </button>
                </div>
              </div>

              <DoctorCredentialReview
                key={selectedDoctor.id}
                doctorId={selectedDoctor.id}
                doctorCountry={getDoctorCountry(selectedDoctor)}
                initialLocale={locale}
              />

              {getDoctorCountry(selectedDoctor) === 'BR' && (
              <section className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-4">
                <div>
                  <h5 className="text-sm font-bold text-slate-900">Revisión manual de matrículas brasileñas (CFM)</h5>
                  <p className="mt-1 text-xs text-slate-600">
                    El atendiente consulta el registro oficial o comprueba la documentación y adjunta el comprobante antes de aprobar.
                  </p>
                </div>
                {(selectedDoctor.doctor_licenses ?? []).filter((license) => license.license_type === 'CRM').length === 0 ? (
                  <p className="rounded-lg bg-white p-3 text-xs text-slate-600">
                    Este profesional todavía no tiene una matrícula CRM cargada para revisar.
                  </p>
                ) : (
                  (selectedDoctor.doctor_licenses ?? [])
                    .filter((license) => license.license_type === 'CRM')
                    .map((license) => (
                      <div key={license.id} className="rounded-lg border border-slate-200 bg-white p-3 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-slate-900">CRM {license.license_number} · {license.uf_brazil ?? license.province ?? 'UF não informada'}</p>
                            <p className="text-xs text-slate-500">
                              {hasCfmReviewEvidence(license) ? 'Aprobada con evidencia' : license.cfm_validation_status === 'valid' ? 'Aprobación previa sin evidencia; requiere revisión' : license.cfm_validation_status === 'suspended' ? 'Suspendida' : license.cfm_validation_status === 'cassado' ? 'Cancelada' : 'Pendiente de revisión'}
                              {license.cfm_reviewed_at ? (
                                <>
                                  {' · '}
                                  {isPt ? 'revisada em ' : 'revisada '}
                                  <AdminTimestamp value={license.cfm_reviewed_at} recordCountry="BR" initialLocale={locale} />
                                </>
                              ) : ''}
                            </p>
                          </div>
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${hasCfmReviewEvidence(license) ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                            {hasCfmReviewEvidence(license) ? 'CFM validado' : license.cfm_validation_status === 'valid' ? 'Falta evidencia' : 'CFM pendiente'}
                          </span>
                        </div>

                        {license.cfm_evidence_url ? (
                          <a href={license.cfm_evidence_url} target="_blank" rel="noreferrer" className="inline-flex text-xs font-semibold text-sky-700 underline">
                            Ver comprobante guardado
                          </a>
                        ) : (
                          <p className="text-xs text-slate-500">No hay comprobante de revisión adjunto.</p>
                        )}
                        {license.cfm_review_notes && (
                          <p className="rounded-md bg-slate-50 p-2 text-xs text-slate-600">{license.cfm_review_notes}</p>
                        )}

                        <div>
                          <label htmlFor={`cfm-evidence-${license.id}`} className="block text-xs font-semibold text-slate-700">
                            Comprobante oficial o documento revisado (PDF, JPG o PNG; máximo 10 MB)
                          </label>
                          <input
                            id={`cfm-evidence-${license.id}`}
                            type="file"
                            accept="application/pdf,image/jpeg,image/png"
                            onChange={(event) => setCfmEvidenceFiles((prev) => ({ ...prev, [license.id]: event.target.files?.[0] ?? null }))}
                            className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700"
                          />
                        </div>
                        <div>
                          <label htmlFor={`cfm-notes-${license.id}`} className="block text-xs font-semibold text-slate-700">
                            Nota del atendiente (fuente consultada, fecha y resultado)
                          </label>
                          <textarea
                            id={`cfm-notes-${license.id}`}
                            value={cfmReviewNotes[license.id] ?? ''}
                            onChange={(event) => setCfmReviewNotes((prev) => ({ ...prev, [license.id]: event.target.value }))}
                            rows={2}
                            maxLength={2000}
                            placeholder="Ej.: consulta pública CFM, CRM y UF coinciden con el documento presentado..."
                            className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs text-slate-700 outline-none focus:border-sky-500"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={reviewingCfmLicenseId !== null}
                            onClick={() => void handleCfmManualReview(license, 'valid')}
                            className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {reviewingCfmLicenseId === license.id ? 'Guardando...' : 'Aprobar con evidencia'}
                          </button>
                          <button
                            type="button"
                            disabled={reviewingCfmLicenseId !== null}
                            onClick={() => void handleCfmManualReview(license, 'pending')}
                            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Mantener pendiente
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </section>
              )}

              <form onSubmit={handleEditSubmit} className="space-y-5 text-slate-700">
                {/* 🧑 Info Personal */}
                <fieldset disabled={isVerifyingSisa} className="space-y-3">
                  <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">Información Personal</legend>
                  
                  <div>
                    <label htmlFor="edit-firstName" className="block text-xs font-semibold text-slate-600">Nombre</label>
                    <input
                      id="edit-firstName"
                      type="text"
                      value={editForm.firstName || ''}
                      onChange={(e) => handleEditChange('firstName', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-lastName" className="block text-xs font-semibold text-slate-600">Apellido</label>
                    <input
                      id="edit-lastName"
                      type="text"
                      value={editForm.lastName || ''}
                      onChange={(e) => handleEditChange('lastName', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-phone" className="block text-xs font-semibold text-slate-600">Teléfono</label>
                    <input
                      id="edit-phone"
                      type="text"
                      value={editForm.phone || ''}
                      onChange={(e) => handleEditChange('phone', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-role" className="block text-xs font-semibold text-slate-600">Rol de Sistema</label>
                    <select
                      id="edit-role"
                      value={editForm.role || 'doctor'}
                      onChange={(e) => handleEditChange('role', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    >
                      <option value="doctor">Médico (Doctor)</option>
                      <option value="admin">Administrador</option>
                      <option value="patient">Paciente (Patient)</option>
                    </select>
                  </div>
                </fieldset>

                {/* 🩺 Especialidad & Experiencia */}
                <fieldset disabled={isVerifyingSisa} className="space-y-3 pt-2 border-t border-slate-100">
                  <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">Especialidad & Clínica</legend>
                  
                  <div>
                    <label htmlFor="edit-specialty" className="block text-xs font-semibold text-slate-600">Especialidad Primaria</label>
                    <input
                      id="edit-specialty"
                      type="text"
                      value={editForm.specialty || ''}
                      onChange={(e) => handleEditChange('specialty', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-subspecialty" className="block text-xs font-semibold text-slate-600">Subespecialidad / Foco</label>
                    <input
                      id="edit-subspecialty"
                      type="text"
                      value={editForm.subspecialty || ''}
                      onChange={(e) => handleEditChange('subspecialty', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="edit-experience" className="block text-xs font-semibold text-slate-600">Años de Exp.</label>
                      <input
                        id="edit-experience"
                        type="number"
                        value={editForm.years_experience || 0}
                        onChange={(e) => handleEditChange('years_experience', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="edit-fee" className="block text-xs font-semibold text-slate-600">Honorario ($)</label>
                      <input
                        id="edit-fee"
                        type="number"
                        value={editForm.consultation_fee || 0}
                        onChange={(e) => handleEditChange('consultation_fee', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-bio" className="block text-xs font-semibold text-slate-600">Biografía Profesional</label>
                    <textarea
                      id="edit-bio"
                      value={editForm.bio || ''}
                      onChange={(e) => handleEditChange('bio', e.target.value)}
                      rows={3}
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-sky-500 outline-none resize-none"
                    />
                  </div>
                </fieldset>

{getDoctorCountry(selectedDoctor) === 'AR' && (
                <fieldset disabled={isVerifyingSisa} className="space-y-3 pt-2 border-t border-slate-100">
                  <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">Validación SISA / REFEPS</legend>
                  <p className="text-sm text-sky-800">{evidenceLabel(selectedDoctor, locale, timeZone)}</p>
                  <LegacyReviewDetails doctor={selectedDoctor} locale={locale} timeZone={timeZone} />
                  
                  <div>
                    <label htmlFor="edit-sisaStatus" className="block text-xs font-semibold text-slate-600">Estado de Validación</label>
                    <select
                      id="edit-sisaStatus"
                      value={editForm.sssValidationStatus || 'pending_review'}
                      onChange={(e) => handleEditChange('sssValidationStatus', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    >
                      <option value="pending_review">En Revisión (Pending Review)</option>
                      <option value="valid">Validación interna (Valid)</option>
                      <option value="rejected">Rechazado (Rejected)</option>
                      <option value="exempt">Exceptuado (Exempt)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isVerifyingSisa || isSaving || !editForm.license_number}
                      onClick={() => handleVerifyLiveLicense(false)}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {isVerifyingSisa ? 'Consultando...' : 'Solo Verificar'}
                    </button>
                    <button
                      type="button"
                      disabled={isVerifyingSisa || isSaving || !editForm.license_number}
                      onClick={() => handleVerifyLiveLicense(true)}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-sky-300 bg-sky-50 px-3 text-xs font-semibold text-sky-700 shadow-sm transition hover:bg-sky-100 disabled:opacity-50"
                    >
                      {isVerifyingSisa ? 'Verificando...' : 'Verificar y Autoguardar'}
                    </button>
                  </div>

                  <div>
                    <label htmlFor="edit-nationalLicense" className="block text-xs font-semibold text-slate-600">Matrícula Nacional Oficial</label>
                    <input
                      id="edit-nationalLicense"
                      type="text"
                      value={editForm.matriculaNacional || ''}
                      onChange={(e) => handleEditChange('matriculaNacional', e.target.value)}
                      placeholder="Ingrese matrícula validada"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-registeredSpecialty" className="block text-xs font-semibold text-slate-600">Especialidad Registrada en REDES</label>
                    <input
                      id="edit-registeredSpecialty"
                      type="text"
                      value={editForm.especialidadRegistrada || ''}
                      onChange={(e) => handleEditChange('especialidadRegistrada', e.target.value)}
                      placeholder="Ingrese especialidad del sistema nacional"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </fieldset>
                )}

                {/* 💼 Matrícula & Domicilio */}
                <fieldset disabled={isVerifyingSisa} className="space-y-3 pt-2 border-t border-slate-100">
                  <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">Matrícula Provincial & Domicilio</legend>
                  
                  <div>
                    <label htmlFor="edit-license" className="block text-xs font-semibold text-slate-600">Número de Matrícula Provincial</label>
                    <input
                      id="edit-license"
                      type="text"
                      value={editForm.license_number || ''}
                      onChange={(e) => handleEditChange('license_number', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-entity" className="block text-xs font-semibold text-slate-600">Entidad Emisora de Matrícula</label>
                    <input
                      id="edit-entity"
                      type="text"
                      value={editForm.enrollment_entity || ''}
                      onChange={(e) => handleEditChange('enrollment_entity', e.target.value)}
                      placeholder="Ej: Colegio Médico"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-jurisdiction" className="block text-xs font-semibold text-slate-600">Jurisdicción de Matrícula</label>
                    <input
                      id="edit-jurisdiction"
                      type="text"
                      value={editForm.enrollment_jurisdiction || ''}
                      onChange={(e) => handleEditChange('enrollment_jurisdiction', e.target.value)}
                      placeholder="Ej: Buenos Aires, CABA"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-address" className="block text-xs font-semibold text-slate-600">Dirección Profesional / Consultorio</label>
                    <input
                      id="edit-address"
                      type="text"
                      value={editForm.professional_address || ''}
                      onChange={(e) => handleEditChange('professional_address', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </fieldset>

                {/* 💳 Datos de Cobros */}
                <fieldset disabled={isVerifyingSisa} className="space-y-3 pt-2 border-t border-slate-100">
                  <legend className="text-xs font-bold uppercase tracking-wider text-slate-500">Datos Financieros (Payouts)</legend>
                  
                  <div>
                    <label htmlFor="edit-cbu" className="block text-xs font-semibold text-slate-600">CBU / CVU Bancario</label>
                    <input
                      id="edit-cbu"
                      type="text"
                      value={editForm.payout_cbu || ''}
                      onChange={(e) => handleEditChange('payout_cbu', e.target.value)}
                      maxLength={22}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none font-mono"
                    />
                  </div>

                  <div>
                    <label htmlFor="edit-alias" className="block text-xs font-semibold text-slate-600">Alias de Cuenta</label>
                    <input
                      id="edit-alias"
                      type="text"
                      value={editForm.payout_alias || ''}
                      onChange={(e) => handleEditChange('payout_alias', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none font-mono"
                    />
                  </div>
                </fieldset>

                {/* 🌍 País base, Habilitaciones, Idioma y QA */}
                <fieldset disabled={isVerifyingSisa} className="space-y-3 pt-2 border-t border-sky-100">
                  <legend className="text-xs font-bold uppercase tracking-wider text-sky-700">
                    {qaCopy.baseCountryLabel} & {qaCopy.qaScopeLabel}
                  </legend>
                  <p className="text-[11px] text-slate-500">{qaCopy.dimensionsNote}</p>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1">
                    <div>
                      <strong>{qaCopy.colBaseCountry}:</strong>{' '}
                      {formatCountryDisplay(selectedDoctor.base_country, locale)} · {sourceLabel(selectedDoctor.base_country_source)}
                    </div>
                    <div>
                      <strong>{qaCopy.colLocale}:</strong>{' '}
                      {(selectedDoctor.preferred_locale ?? qaCopy.filterLocaleUnset).toUpperCase()} · {selectedDoctor.currency ?? '—'} · {selectedDoctor.timezone ?? '—'}
                    </div>
                  </div>

                  {/* Structured Habilitations (distinct from base country) */}
                  <div className="rounded-lg border border-sky-100 bg-sky-50/40 p-2.5 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                      {qaCopy.habilitationsHeading}
                    </p>
                    {(selectedDoctor.habilitations ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">{qaCopy.habilitationsEmpty}</p>
                    ) : (
                      <ul className="space-y-1 text-xs">
                        {(selectedDoctor.habilitations ?? []).map((hab, idx) => (
                          <li key={`${hab.country}-${hab.licenseNumber}-${idx}`} className="flex flex-wrap items-center justify-between gap-1 rounded border border-sky-100 bg-white px-2 py-1">
                            <span className="font-semibold text-slate-800">
                              {hab.country} · {hab.licenseType} {hab.licenseNumber}
                              {hab.jurisdiction ? ` (${hab.jurisdiction})` : ''}
                            </span>
                            <span className="text-[10px] font-medium text-slate-500">
                              {hab.status} · {hab.validationStatus ?? '—'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {!canMutateCountryQa && (
                    <p className="text-[11px] text-slate-500">{qaCopy.roleRestrictedHint}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="edit-baseCountry" className="block text-xs font-semibold text-slate-600">{qaCopy.baseCountryLabel}</label>
                      <select
                        id="edit-baseCountry"
                        disabled={!canMutateCountryQa}
                        value={editForm.baseCountry || ''}
                        onChange={(e) => handleEditChange('baseCountry', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none disabled:opacity-60"
                      >
                        {isoOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="edit-careCountry" className="block text-xs font-semibold text-slate-600">{qaCopy.careCountryLabel}</label>
                      <select
                        id="edit-careCountry"
                        disabled={!canMutateCountryQa}
                        value={editForm.careCountry || ''}
                        onChange={(e) => handleEditChange('careCountry', e.target.value)}
                        className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none disabled:opacity-60"
                      >
                        <option value="">{qaCopy.filterCountryUnknown}</option>
                        <option value="AR">{dict.admin.countries.AR} (AR · ARS)</option>
                        <option value="BR">{dict.admin.countries.BR} (BR · BRL)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-preferredLocale" className="block text-xs font-semibold text-slate-600">{qaCopy.preferredLocaleLabel}</label>
                    <select
                      id="edit-preferredLocale"
                      value={editForm.preferredLocale || ''}
                      onChange={(e) => handleEditChange('preferredLocale', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none"
                    >
                      <option value="">{qaCopy.filterLocaleUnset}</option>
                      <option value="es">{qaCopy.filterLocaleEs}</option>
                      <option value="pt">{qaCopy.filterLocalePt}</option>
                    </select>
                  </div>

                  <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50/50 p-2.5">
                    <label className="flex items-center gap-2 text-xs font-bold text-sky-950">
                      <input
                        type="checkbox"
                        disabled={!canMutateCountryQa}
                        checked={Boolean(editForm.isQa)}
                        onChange={(e) => handleEditChange('isQa', e.target.checked)}
                        className="h-4 w-4 rounded border-sky-300 text-sky-600"
                      />
                      {qaCopy.qaToggleLabel}
                    </label>
                    {editForm.isQa && (
                      <div>
                        <label htmlFor="edit-qaExpiresAt" className="block text-[11px] font-semibold text-sky-900">{qaCopy.qaExpiresAtLabel}</label>
                        <input
                          id="edit-qaExpiresAt"
                          type="date"
                          disabled={!canMutateCountryQa}
                          value={editForm.qaExpiresAt || ''}
                          onChange={(e) => handleEditChange('qaExpiresAt', e.target.value)}
                          className="mt-1 w-full h-8 rounded-lg border border-sky-200 bg-white px-2 text-xs"
                        />
                      </div>
                    )}
                  </div>

                  {editCountryOrQaChanged && (
                    <div className="space-y-2 rounded-lg border border-sky-300 bg-sky-50 p-2.5">
                      <div>
                        <label htmlFor="edit-changeReason" className="block text-xs font-bold text-sky-950">{qaCopy.changeReasonLabel} *</label>
                        <textarea
                          id="edit-changeReason"
                          rows={2}
                          required
                          minLength={8}
                          value={editForm.changeReason || ''}
                          onChange={(e) => handleEditChange('changeReason', e.target.value)}
                          placeholder={qaCopy.changeReasonPlaceholder}
                          className="mt-1 w-full rounded-lg border border-sky-300 bg-white p-2 text-xs text-slate-900"
                        />
                      </div>
                      <label className="flex items-start gap-2 text-[11px] text-sky-950">
                        <input
                          type="checkbox"
                          required
                          checked={Boolean(editForm.confirmImpact)}
                          onChange={(e) => handleEditChange('confirmImpact', e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-sky-300 text-sky-600"
                        />
                        <span>{qaCopy.impactConfirmLabel}</span>
                      </label>
                    </div>
                  )}

                  {/* Audit History */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700">{qaCopy.auditHistoryHeading}</p>
                    {(selectedDoctor.audit_history ?? []).length === 0 ? (
                      <p className="text-xs text-slate-500">{qaCopy.auditHistoryEmpty}</p>
                    ) : (
                      <ul className="space-y-1 text-xs">
                        {(selectedDoctor.audit_history ?? []).map((entry) => (
                          <li key={entry.id} className="rounded border border-slate-200 bg-white px-2 py-1">
                            <div className="font-semibold text-slate-800">{entry.summary}</div>
                            {entry.reason && <div className="text-[11px] text-slate-600">{entry.reason}</div>}
                            <div className="text-[10px] text-slate-400">
                              <AdminTimestamp
                                value={entry.createdAt}
                                recordCountry={selectedDoctor.care_country}
                                initialLocale={locale}
                              />
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </fieldset>

                {/* ⚙️ Estado de Cuenta */}
                <fieldset disabled={isVerifyingSisa} className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="block text-sm font-semibold text-slate-800">Cuenta Médica Activa</span>
                    <span className="text-xs text-slate-500">Determina si puede operar en la plataforma.</span>
                  </div>
                  <label htmlFor="edit-active" className="relative inline-flex items-center cursor-pointer">
                    <input
                      id="edit-active"
                      type="checkbox"
                      checked={!!editForm.active}
                      onChange={(e) => handleEditChange('active', e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-sky-600"></div>
                  </label>
                </fieldset>

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={isSaving || isVerifyingSisa}
                  className="w-full h-10 inline-flex items-center justify-center rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
                >
                  {isSaving ? 'Guardando cambios...' : 'Guardar Ficha Médica'}
                </button>
              </form>

              {/* 🛑 Delete Actions Section */}
              <div className="pt-5 border-t border-red-100 space-y-3">
                <h5 className="text-xs font-bold uppercase tracking-wider text-red-600">Acciones de Baja e Integridad</h5>
                
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={isSaving || isVerifyingSisa || !selectedDoctor.active}
                    onClick={() => void handleDeleteDoctor('soft')}
                    className="h-9 inline-flex items-center justify-center rounded-lg border border-red-300 bg-white px-3 text-xs font-semibold text-red-700 shadow-sm transition hover:bg-red-50 disabled:opacity-50"
                  >
                    Desactivar Médico
                  </button>

                  <button
                    type="button"
                    disabled={isSaving || isVerifyingSisa}
                    onClick={() => void handleDeleteDoctor('hard')}
                    className="h-9 inline-flex items-center justify-center rounded-lg bg-red-600 px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
                  >
                    Eliminar Físico
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 leading-normal">
                  La desactivación (Soft Delete) es segura e instantánea. La eliminación física (Hard Delete) intentará eliminar de raíz el registro y degradará el perfil del usuario.
                </p>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* ➕ Modal: Register New Doctor */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-xl shadow-xl border border-slate-200 flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <header className="border-b border-slate-200 px-6 py-4 flex items-center justify-between bg-slate-50/50">
              <h3 className="font-semibold text-slate-800 text-lg">Registrar y Dar de Alta un Médico</h3>
              <button
                onClick={() => setIsNewModalOpen(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </header>

            <form onSubmit={handleNewSubmit} className="flex-1 overflow-y-auto p-6 space-y-6 text-slate-700">
              {/* 🧑 Personal & Auth creation */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">Usuario y Cuenta</h4>
                
                <div>
                  <label htmlFor="new-email" className="block text-xs font-semibold text-slate-600">Email de Acceso *</label>
                  <input
                    id="new-email"
                    type="email"
                    required
                    value={newForm.email}
                    onChange={(e) => handleNewChange('email', e.target.value)}
                    placeholder="doctor@autamedica.com"
                    className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                  />
                  <p className="mt-1 text-[10px] text-slate-400 leading-normal">
                    Si el email no está registrado, se creará un usuario de Supabase Auth automáticamente con contraseña temporal.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-firstName" className="block text-xs font-semibold text-slate-600">Nombre</label>
                    <input
                      id="new-firstName"
                      type="text"
                      value={newForm.firstName}
                      onChange={(e) => handleNewChange('firstName', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-lastName" className="block text-xs font-semibold text-slate-600">Apellido</label>
                    <input
                      id="new-lastName"
                      type="text"
                      value={newForm.lastName}
                      onChange={(e) => handleNewChange('lastName', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="new-phone" className="block text-xs font-semibold text-slate-600">Teléfono</label>
                  <input
                    id="new-phone"
                    type="text"
                    value={newForm.phone}
                    onChange={(e) => handleNewChange('phone', e.target.value)}
                    className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
              </div>

              {/* 🩺 Speciality & clinical info */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">Especialidad & Matrícula</h4>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-specialty" className="block text-xs font-semibold text-slate-600">Especialidad Primaria</label>
                    <input
                      id="new-specialty"
                      type="text"
                      value={newForm.specialty}
                      onChange={(e) => handleNewChange('specialty', e.target.value)}
                      placeholder="Ej: Cardiología"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-subspecialty" className="block text-xs font-semibold text-slate-600">Subespecialidad / Foco</label>
                    <input
                      id="new-subspecialty"
                      type="text"
                      value={newForm.subspecialty}
                      onChange={(e) => handleNewChange('subspecialty', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="new-license" className="block text-xs font-semibold text-slate-600">Nº Matrícula Provincial</label>
                    <input
                      id="new-license"
                      type="text"
                      value={newForm.licenseNumber}
                      onChange={(e) => handleNewChange('licenseNumber', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-experience" className="block text-xs font-semibold text-slate-600">Años Experiencia</label>
                    <input
                      id="new-experience"
                      type="number"
                      value={newForm.yearsExperience}
                      onChange={(e) => handleNewChange('yearsExperience', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-fee" className="block text-xs font-semibold text-slate-600">Honorario Consulta ($)</label>
                    <input
                      id="new-fee"
                      type="number"
                      value={newForm.consultationFee}
                      onChange={(e) => handleNewChange('consultationFee', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-entity" className="block text-xs font-semibold text-slate-600">Entidad de Matrícula</label>
                    <input
                      id="new-entity"
                      type="text"
                      value={newForm.enrollmentEntity}
                      onChange={(e) => handleNewChange('enrollmentEntity', e.target.value)}
                      placeholder="Ej: Colegio de Médicos"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-jurisdiction" className="block text-xs font-semibold text-slate-600">Jurisdicción</label>
                    <input
                      id="new-jurisdiction"
                      type="text"
                      value={newForm.enrollmentJurisdiction}
                      onChange={(e) => handleNewChange('enrollmentJurisdiction', e.target.value)}
                      placeholder="Ej: CABA"
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="new-address" className="block text-xs font-semibold text-slate-600">Domicilio Profesional</label>
                  <input
                    id="new-address"
                    type="text"
                    value={newForm.professionalAddress}
                    onChange={(e) => handleNewChange('professionalAddress', e.target.value)}
                    className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                  />
                </div>
              </div>

              {/* 🛡️ SISA Info */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">Validación SISA / Nacional</h4>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-sisaStatus" className="block text-xs font-semibold text-slate-600">Validación Inicial</label>
                    <select
                      id="new-sisaStatus"
                      value={newForm.sssValidationStatus}
                      onChange={(e) => handleNewChange('sssValidationStatus', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    >
                      <option value="pending_review">En Revisión (Pending)</option>
                      <option value="valid">Validado (Valid)</option>
                      <option value="exempt">Exceptuado (Exempt)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-nationalLicense" className="block text-xs font-semibold text-slate-600">Matrícula Nacional</label>
                    <input
                      id="new-nationalLicense"
                      type="text"
                      value={newForm.matriculaNacional}
                      onChange={(e) => handleNewChange('matriculaNacional', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 🌍 Base Country, Locale & QA Scope */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-sky-700 border-b border-sky-100 pb-1">
                  {qaCopy.baseCountryLabel} & {qaCopy.qaScopeLabel}
                </h4>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="new-baseCountry" className="block text-xs font-semibold text-slate-600">{qaCopy.baseCountryLabel} *</label>
                    <select
                      id="new-baseCountry"
                      required
                      value={newForm.baseCountry}
                      onChange={(e) => handleNewChange('baseCountry', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none"
                    >
                      {isoOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-careCountry" className="block text-xs font-semibold text-slate-600">{qaCopy.careCountryLabel}</label>
                    <select
                      id="new-careCountry"
                      value={newForm.careCountry}
                      onChange={(e) => handleNewChange('careCountry', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none"
                    >
                      <option value="">{qaCopy.filterCountryUnknown}</option>
                      <option value="AR">{dict.admin.countries.AR} (AR · ARS)</option>
                      <option value="BR">{dict.admin.countries.BR} (BR · BRL)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-preferredLocale" className="block text-xs font-semibold text-slate-600">{qaCopy.preferredLocaleLabel}</label>
                    <select
                      id="new-preferredLocale"
                      value={newForm.preferredLocale}
                      onChange={(e) => handleNewChange('preferredLocale', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-2 text-xs focus:border-sky-500 outline-none"
                    >
                      <option value="es">{qaCopy.filterLocaleEs}</option>
                      <option value="pt">{qaCopy.filterLocalePt}</option>
                    </select>
                  </div>
                </div>

                {canMutateCountryQa && (
                  <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50/50 p-3">
                    <label className="flex items-center gap-2 text-xs font-bold text-sky-950">
                      <input
                        type="checkbox"
                        checked={newForm.isQa}
                        onChange={(e) => handleNewChange('isQa', e.target.checked)}
                        className="h-4 w-4 rounded border-sky-300 text-sky-600"
                      />
                      {qaCopy.qaToggleLabel}
                    </label>
                    {newForm.isQa && (
                      <div className="space-y-2">
                        <div>
                          <label htmlFor="new-qaExpiresAt" className="block text-xs font-semibold text-sky-900">{qaCopy.qaExpiresAtLabel}</label>
                          <input
                            id="new-qaExpiresAt"
                            type="date"
                            value={newForm.qaExpiresAt}
                            onChange={(e) => handleNewChange('qaExpiresAt', e.target.value)}
                            className="mt-1 w-full h-9 rounded-lg border border-sky-200 bg-white px-3 text-xs"
                          />
                        </div>
                        <div>
                          <label htmlFor="new-qaReason" className="block text-xs font-bold text-sky-950">{qaCopy.changeReasonLabel} *</label>
                          <input
                            id="new-qaReason"
                            type="text"
                            required
                            minLength={8}
                            value={newForm.qaReason}
                            onChange={(e) => handleNewChange('qaReason', e.target.value)}
                            placeholder={qaCopy.changeReasonPlaceholder}
                            className="mt-1 w-full h-9 rounded-lg border border-sky-300 bg-white px-3 text-xs"
                          />
                        </div>
                        <label className="flex items-start gap-2 text-xs text-sky-950">
                          <input
                            type="checkbox"
                            required
                            checked={newForm.confirmImpact}
                            onChange={(e) => handleNewChange('confirmImpact', e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-sky-300 text-sky-600"
                          />
                          <span>{qaCopy.impactConfirmLabel}</span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 💳 Banking details & active state */}
              <div className="space-y-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1">Cobros (Payouts)</h4>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-cbu" className="block text-xs font-semibold text-slate-600">CBU / CVU</label>
                    <input
                      id="new-cbu"
                      type="text"
                      value={newForm.payoutCbu}
                      onChange={(e) => handleNewChange('payoutCbu', e.target.value)}
                      maxLength={22}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-alias" className="block text-xs font-semibold text-slate-600">Alias de Cuenta</label>
                    <input
                      id="new-alias"
                      type="text"
                      value={newForm.payoutAlias}
                      onChange={(e) => handleNewChange('payoutAlias', e.target.value)}
                      className="mt-1 w-full h-9 rounded-lg border border-slate-300 px-3 text-sm focus:border-sky-500 outline-none font-mono"
                    />
                  </div>
                </div>
              </div>

              <footer className="border-t border-slate-200 pt-4 flex items-center justify-end gap-3 bg-white">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="h-10 rounded-lg bg-sky-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-sky-700 disabled:opacity-50"
                >
                  {isSaving ? 'Registrando...' : 'Dar de Alta Médico'}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
