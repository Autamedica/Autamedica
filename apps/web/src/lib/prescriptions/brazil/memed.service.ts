import { logger } from '@autamedica/shared';

export interface MemedConfig {
  apiKey: string;
  secretKey: string;
  apiUrl: string;
  scriptUrl: string;
}

export interface MemedDoctorData {
  externalId: string;
  nome: string;
  sobrenome: string;
  cpf: string;
  crm: string;
  uf: string;
  email?: string;
  telefone?: string;
  sexo?: 'M' | 'F';
  dataNascimento?: string; // dd/mm/YYYY
}

export interface MemedTokenResponse {
  token: string;
  /** Numeric provider doctor key required by Memed's print-options API. */
  providerDoctorId?: string;
  doctor: {
    nome: string;
    crm: string;
    uf: string;
  };
}

/** Known Memed ICP-Brasil signature providers, extensible via runtime configuration. */
export const DEFAULT_MEMED_SIGNATURE_PROVIDERS = [
  'certisign', 'evaltec', 'lacuna', 'soluti', 'dinamo', 'vidaas', 'safeid',
] as const;

export function resolveMemedAllowedSignatureProviders(configured?: string): string[] {
  const additional = (configured ?? '')
    .split(',')
    .map((provider) => provider.trim().toLowerCase())
    .filter((provider) => /^[a-z][a-z0-9_-]{1,31}$/.test(provider));
  return Array.from(new Set<string>([...DEFAULT_MEMED_SIGNATURE_PROVIDERS, ...additional]));
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function boundedJsonValue(value: unknown, maxChars: number): unknown | undefined {
  try {
    const encoded = JSON.stringify(value);
    if (encoded === undefined || encoded.length > maxChars) return undefined;
    return JSON.parse(encoded) as unknown;
  } catch {
    return undefined;
  }
}

export interface MemedAtestadoDocument {
  tipo: 'custom';
  custom_categoria: 'atestado';
  nome?: string;
  descricao?: string;
  texto?: string;
  posologia?: string;
  sanitized_posology?: string;
  additionalData?: { mentions?: unknown };
}

export interface MemedExamOrderItem {
  id?: string;
  nome?: string;
  descricao?: string;
  indicacoes?: string;
  sanitized_indicacoes?: string;
  codigo_tuss?: string;
  codigo_sus?: string;
}

/** Detect a structured free-text medical certificate returned by Memed. */
export function isMemedAtestadoDocument(value: unknown): boolean {
  const item = asRecord(value);
  const tipo = typeof item.tipo === 'string'
    ? item.tipo
    : typeof item.type === 'string' ? item.type : '';
  return tipo.toLowerCase() === 'custom'
    && typeof item.custom_categoria === 'string'
    && item.custom_categoria.trim().toLowerCase() === 'atestado';
}

/** Memed returns structured atestados in the medicamentos collection. */
export function extractMemedAtestadoDocuments(prescription: unknown): MemedAtestadoDocument[] {
  const root = asRecord(prescription);
  const nested = asRecord(root.prescricao);
  const source = Array.isArray(nested.medicamentos)
    ? nested.medicamentos
    : Array.isArray(root.medicamentos) ? root.medicamentos : [];
  return source.filter(isMemedAtestadoDocument).map((value) => {
    const item = asRecord(value);
    const additionalData = asRecord(item.additionalData ?? item.additional_data);
    const mentions = boundedJsonValue(additionalData.mentions, 8_000);
    return {
      tipo: 'custom',
      custom_categoria: 'atestado',
      ...(typeof item.nome === 'string' ? { nome: item.nome.slice(0, 200) } : {}),
      ...(typeof item.descricao === 'string' ? { descricao: item.descricao.slice(0, 500) } : {}),
      ...(typeof item.texto === 'string' ? { texto: item.texto.slice(0, 4000) } : {}),
      ...(typeof item.posologia === 'string' ? { posologia: item.posologia.slice(0, 4000) } : {}),
      ...(typeof item.sanitized_posology === 'string' ? { sanitized_posology: item.sanitized_posology.slice(0, 4000) } : {}),
      ...(mentions !== undefined ? { additionalData: { mentions } } : {}),
    };
  });
}

/** Extract structured exam items and retain Memed's documented indicacoes field. */
export function extractMemedExamOrderItems(prescription: unknown): MemedExamOrderItem[] {
  const root = asRecord(prescription);
  const nested = asRecord(root.prescricao);
  const source = [nested.exames, root.exames, nested.medicamentos, root.medicamentos, nested.documents, root.documents]
    .find((value) => Array.isArray(value) && value.length > 0) as unknown[] | undefined;
  return (source ?? []).filter((value) => {
    const item = asRecord(value);
    const classification = [item.tipo, item.type, item.categoria, item.category, item.custom_categoria]
      .filter((part): part is string => typeof part === 'string')
      .join(' ').toLowerCase();
    return /exame|exam|tuss|sus/.test(classification)
      || typeof item.codigo_tuss === 'string'
      || typeof item.codigo_sus === 'string';
  }).map((value) => {
    const item = asRecord(value);
    return {
      ...(typeof item.id === 'string' || typeof item.id === 'number' ? { id: String(item.id).slice(0, 100) } : {}),
      ...(typeof item.nome === 'string' ? { nome: item.nome.slice(0, 240) } : {}),
      ...(typeof item.descricao === 'string' ? { descricao: item.descricao.slice(0, 500) } : {}),
      ...(typeof item.indicacoes === 'string' ? { indicacoes: item.indicacoes.slice(0, 4000) } : {}),
      ...(typeof item.sanitized_indicacoes === 'string' ? { sanitized_indicacoes: item.sanitized_indicacoes.slice(0, 4000) } : {}),
      ...(typeof item.codigo_tuss === 'string' ? { codigo_tuss: item.codigo_tuss.slice(0, 40) } : {}),
      ...(typeof item.codigo_sus === 'string' ? { codigo_sus: item.codigo_sus.slice(0, 40) } : {}),
    };
  });
}

function assertMemedDoctorMatch(attrs: Record<string, unknown>, doctor: MemedDoctorData): void {
  // A lookup by CPF can return another account's access token. Never accept
  // that token until Memed's identity matches the authenticated CFM doctor.
  const digits = (value: unknown): string => String(value ?? '').replace(/\D/g, '');
  const cpf = digits(attrs.cpf);
  if (attrs.external_id !== undefined && attrs.external_id !== doctor.externalId) {
    throw new Error('memed_provider_doctor_identity_mismatch');
  }
  // Memed homologation GET returns the professional registry in attrs.board.
  // Other provider responses can expose attrs.crm / attrs.uf instead.
  // If both representations exist, ALL values must match; never trust one
  // representation to conceal a mismatch in the other.
  const board = attrs.board !== null && typeof attrs.board === 'object'
    && !Array.isArray(attrs.board) ? attrs.board as Record<string, unknown> : null;
  const present = (value: unknown): boolean =>
    value !== undefined && value !== null && String(value).trim() !== '';
  const crmValues = [attrs.crm, board?.board_number].filter(present);
  const ufValues = [attrs.uf, board?.board_state].filter(present);
  const boardCode = board?.board_code;
  if (
    cpf !== digits(doctor.cpf) ||
    crmValues.length === 0 ||
    !crmValues.every(value => digits(value) === digits(doctor.crm)) ||
    ufValues.length === 0 ||
    !ufValues.every(value => String(value).trim().toUpperCase() === doctor.uf.toUpperCase()) ||
    (present(boardCode) && String(boardCode).trim().toUpperCase() !== 'CRM')
  ) {
    throw new Error('memed_provider_doctor_identity_mismatch');
  }
}

export class MemedService {
  private config: MemedConfig;

  constructor(env?: Record<string, string | undefined>) {
    const apiKey = env?.MEMED_API_KEY ?? '';
    const secretKey = env?.MEMED_SECRET_KEY ?? '';
    const apiUrl = env?.MEMED_API_URL || 'https://api.memed.com.br/v1';
    const scriptUrl = env?.MEMED_SCRIPT_URL || 'https://partners.memed.com.br/integration.js';
    const allowedPair = (apiUrl === 'https://api.memed.com.br/v1'
      && scriptUrl === 'https://partners.memed.com.br/integration.js')
      || (apiUrl === 'https://integrations.api.memed.com.br/v1'
      && scriptUrl === 'https://integrations.memed.com.br/modulos/plataforma.sinapse-prescricao/build/sinapse-prescricao.min.js');
    if (!allowedPair) throw new Error('memed_environment_configuration_invalid');

    this.config = {
      apiKey,
      secretKey,
      apiUrl,
      scriptUrl,
    };
  }

  private ensureCredentials(): void {
    if (!this.config.apiKey || !this.config.secretKey) {
      throw new Error('Missing Memed API key or Secret key in runtime environment (MEMED_API_KEY / MEMED_SECRET_KEY)');
    }
  }

  private buildUrl(path: string): string {
    this.ensureCredentials();
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const separator = cleanPath.includes('?') ? '&' : '?';
    return `${this.config.apiUrl}${cleanPath}${separator}api-key=${encodeURIComponent(this.config.apiKey)}&secret-key=${encodeURIComponent(this.config.secretKey)}`;
  }

  private async request(url: string, options: RequestInit): Promise<Response> {
    try {
      // Cloudflare Workers (workerd) does not support redirect: 'error' or browser-only referrerPolicy.
      // Use redirect: 'manual' and explicitly reject 3xx redirects so credentials are never forwarded.
      const response = await fetch(url, {
        ...options,
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (response.status >= 300 && response.status < 400) {
        throw new Error('memed_provider_redirect_rejected');
      }
      return response;
    } catch {
      // Native fetch errors can include credential-bearing URLs. Never rethrow them.
      throw new Error('memed_provider_transport_failed');
    }
  }


  private async doctorAttributes(response: Response): Promise<Record<string, unknown> & { token: string; providerDoctorId?: string }> {
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // JSON parser errors may contain fragments of a sensitive provider response.
      throw new Error('memed_provider_response_invalid');
    }
    const object = (value: unknown): Record<string, unknown> | null =>
      value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value as Record<string, unknown> : null;
    const data = object(object(body)?.data);
    const attrs = object(data?.attributes);
    if (!attrs) throw new Error('memed_provider_response_invalid');
    if (typeof attrs.token !== 'string' || !attrs.token.trim()) {
      throw new Error('memed_token_missing_in_response');
    }
    const providerDoctorId = [data?.id, attrs.id].find((value) =>
      (typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
      || (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)),
    );
    return {
      ...attrs,
      token: attrs.token,
      ...(providerDoctorId !== undefined ? { providerDoctorId: String(providerDoctorId) } : {}),
    };
  }

  /**
   * Obtiene o registra el médico en Memed para retornar su data-token
   */
  async getOrCreateDoctorToken(doctor: MemedDoctorData): Promise<MemedTokenResponse> {
    this.ensureCredentials();
    const identifier = doctor.cpf || doctor.externalId || `${doctor.crm}${doctor.uf}`;

    // 1. Intentar consultar si el usuario ya existe en Memed
    try {
      const getUrl = this.buildUrl(`/sinapse-prescricao/usuarios/${encodeURIComponent(identifier)}`);
      const getRes = await this.request(getUrl, {
        method: 'GET',
        headers: {
          'Accept': 'application/vnd.api+json',
          'Content-Type': 'application/json',
        },
      });

      if (getRes.ok) {
        const attrs = await this.doctorAttributes(getRes);
        assertMemedDoctorMatch(attrs, doctor);
        return {
          token: attrs.token,
          ...(attrs.providerDoctorId ? { providerDoctorId: attrs.providerDoctorId } : {}),
          doctor: {
            nome: `${typeof attrs.nome === 'string' ? attrs.nome : ''} ${typeof attrs.sobrenome === 'string' ? attrs.sobrenome : ''}`.trim(),
            crm: doctor.crm,
            uf: doctor.uf,
          },
        };
      }
      if (getRes.status !== 404) {
        throw new Error(`memed_doctor_lookup_failed:${getRes.status}`);
      }
    } catch (err) {
      // Never register a new doctor after authentication or upstream/network errors.
      logger.warn('[MemedService] Doctor lookup failed; registration blocked', {
        message: err instanceof Error ? err.message : 'unknown',
      });
      throw err;
    }

    // Registration requires the real date of birth. Never invent medical identity fields.
    if (!doctor.dataNascimento || !/^\d{2}\/\d{2}\/\d{4}$/.test(doctor.dataNascimento)) {
      throw new Error('memed_doctor_birth_date_required');
    }
    if (!/^\d{11}$/.test(doctor.cpf.replace(/\D/g, ''))) {
      throw new Error('memed_doctor_cpf_required');
    }

    // 2. Si no existe, crearlo
    const postUrl = this.buildUrl('/sinapse-prescricao/usuarios');
    const payload = {
      data: {
        type: 'usuarios',
        attributes: {
          external_id: doctor.externalId,
          nome: doctor.nome,
          sobrenome: doctor.sobrenome || doctor.nome,
          cpf: doctor.cpf.replace(/\D/g, ''),
          board: {
            board_code: 'CRM',
            board_number: doctor.crm.replace(/\D/g, ''),
            board_state: doctor.uf.toUpperCase(),
          },
          email: doctor.email,
          telefone: doctor.telefone ? doctor.telefone.replace(/\D/g, '') : undefined,
          ...(doctor.sexo ? { sexo: doctor.sexo } : {}),
          ...(doctor.dataNascimento ? { data_nascimento: doctor.dataNascimento } : {}),
        },
      },
    };

    const postRes = await this.request(postUrl, {
      method: 'POST',
      headers: {
        'Accept': 'application/vnd.api+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!postRes.ok) {
      // Do not log or return upstream response bodies: they may contain medical PII.
      logger.error('[MemedService] Doctor registration failed', { status: postRes.status });
      throw new Error(`memed_registration_failed:${postRes.status}`);
    }

    const createdAttrs = await this.doctorAttributes(postRes);
    assertMemedDoctorMatch(createdAttrs, doctor);

    return {
      token: createdAttrs.token,
      ...(createdAttrs.providerDoctorId ? { providerDoctorId: createdAttrs.providerDoctorId } : {}),
      doctor: {
        nome: `${typeof createdAttrs.nome === 'string' ? createdAttrs.nome : ''} ${typeof createdAttrs.sobrenome === 'string' ? createdAttrs.sobrenome : ''}`.trim(),
        crm: doctor.crm,
        uf: doctor.uf,
      },
    };
  }

  /**
   * Apply AutaMedica's approved logo and print identity to the prescriber's
   * Memed prescription template. Memed documents this endpoint for prescription
   * printing; it does not promise the same template for atestados/exam orders.
   */
  async configurePrescriptionPrintBranding(
    providerDoctorId: string,
    doctorToken: string,
    appUrl: string,
  ): Promise<void> {
    if (!/^[1-9]\d{0,15}$/.test(providerDoctorId) || !Number.isSafeInteger(Number(providerDoctorId))) {
      throw new Error('memed_invalid_provider_doctor_id');
    }
    if (!doctorToken) throw new Error('memed_missing_doctor_token');
    const base = new URL(appUrl);
    if (base.protocol !== 'https:') throw new Error('memed_branding_origin_invalid');
    const logoUrl = new URL('/logo.png', base).toString();
    const url = `${this.config.apiUrl.replace(/\/$/, '')}/opcoes-receituario?token=${encodeURIComponent(doctorToken)}`;
    const response = await this.request(url, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.api+json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        data: {
          type: 'configuracoes-prescricao',
          attributes: {
            medicos_id: Number(providerDoctorId),
            indice: 1,
            ativo: true,
            titulo: 'AutaMedica',
            titulo_cor: '#0284C7',
            subtitulo: 'Atendimento digital em saúde',
            mostrar_cabecalho_rodape_simples: 1,
            mostrar_cabecalho_rodape_especial: 1,
            logo_nome: 'AutaMedica',
            logo_src: logoUrl,
            width_logo: 240,
            height_logo: 72,
          },
        },
      }),
    });
    if (!response.ok) throw new Error(`memed_print_branding_failed:${response.status}`);
  }

  /**
   * Server-side verification of an issued prescription. The event from the browser
   * is never sufficient evidence of a valid prescription.
   */
  async getIssuedPrescription(id: string, doctorToken: string): Promise<Record<string, unknown>> {
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error('memed_invalid_prescription_id');
    if (!doctorToken) throw new Error('memed_missing_doctor_token');
    // Memed's structured-prescription endpoint requires the doctor's Bearer token.
    // Never append the doctor token or partner keys to a loggable URL.
    const apiBase = this.config.apiUrl.endsWith('/') ? this.config.apiUrl.slice(0, -1) : this.config.apiUrl;
    const url = `${apiBase}/prescricoes/${encodeURIComponent(id)}?structuredDocuments=true`;
    const response = await this.request(url, {
      headers: {
        Accept: 'application/vnd.api+json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${doctorToken}`,
      },
    });
    if (!response.ok) {
      throw new Error(`memed_prescription_verification_failed:${response.status}`);
    }
    return await response.json() as Record<string, unknown>;
  }

  /** Retrieves the fixed patient-facing digital prescription link and unlock code. */
  async getDigitalPrescriptionLink(id: string, doctorToken: string): Promise<Record<string, unknown>> {
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error('memed_invalid_prescription_id');
    if (!doctorToken) throw new Error('memed_missing_doctor_token');
    const url = `${this.config.apiUrl.replace(/\/$/, '')}/prescricoes/${encodeURIComponent(id)}/get-digital-prescription-link?token=${encodeURIComponent(doctorToken)}`;
    const response = await this.request(url, {
      method: 'GET',
      headers: { Accept: 'application/vnd.api+json', 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw new Error(`memed_digital_link_failed:${response.status}`);
    try {
      return await response.json() as Record<string, unknown>;
    } catch {
      throw new Error('memed_provider_response_invalid');
    }
  }

  /** Retrieves the provider URL for the full prescription PDF; signature status remains independently verified. */
  async getFullPrescriptionPdfUrl(id: string, doctorToken: string): Promise<Record<string, unknown>> {
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(id)) throw new Error('memed_invalid_prescription_id');
    if (!doctorToken) throw new Error('memed_missing_doctor_token');
    const url = `${this.config.apiUrl.replace(/\/$/, '')}/prescricoes/${encodeURIComponent(id)}/url-document/full?token=${encodeURIComponent(doctorToken)}`;
    const response = await this.request(url, {
      method: 'GET',
      headers: { Accept: 'application/vnd.api+json', 'Content-Type': 'application/json' },
    });
    if (!response.ok) throw new Error(`memed_pdf_url_failed:${response.status}`);
    try {
      return await response.json() as Record<string, unknown>;
    } catch {
      throw new Error('memed_provider_response_invalid');
    }
  }

  /** Backward-compatible alias for integrations using the descriptive method name. */
  async getFullPrescriptionDocumentUrl(id: string, doctorToken: string): Promise<Record<string, unknown>> {
    return this.getFullPrescriptionPdfUrl(id, doctorToken);
  }

  getScriptUrl(): string {
    return this.config.scriptUrl;
  }
}

export const memedService = new MemedService();

