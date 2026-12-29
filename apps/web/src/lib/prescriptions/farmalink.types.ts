export type FarmalinkSex = 'M' | 'F' | 'X';
export type FarmalinkDocumentType = 'DN' | 'LC' | 'LE' | 'CI' | 'PA';
export type FarmalinkBooleanFlag = 'S' | 'N';
export type FarmalinkTreatmentType = 'N' | 'P';
export type FarmalinkCoverageMode = 'particular' | 'obra_social';
export type FarmalinkParticularPlan = 'NO POSEE' | 'No Posee';

export interface FarmalinkInfoCabeceraRq {
  idOrganizacion: string;
  tipoOrganizacion: string;
  ipOrigen?: string;
  infoBrowser?: string;
}

export interface FarmalinkCredentialRq {
  codEntidad: number;
  pan: string;
  plan: string;
}

export interface FarmalinkPersonDocument {
  tipoDocumento: FarmalinkDocumentType;
  numeroDocumento?: number;
  numeroPasaporte?: string;
}

export interface FarmalinkAfiliadoRq extends FarmalinkPersonDocument {
  nombre: string;
  apellido: string;
  sexo: FarmalinkSex;
  fechaNacimiento: string;
  cuil?: number;
  mail?: string;
  datosOfuscado: FarmalinkBooleanFlag;
  credencial: FarmalinkCredentialRq;
}

export interface FarmalinkMatriculaRq {
  tipo: string;
  provincia: string;
  numero: string | number;
  especialidad?: string | {
    clasificador?: number;
    codigo?: string;
    textoLibre?: string;
  };
}

export interface FarmalinkMedicoRq extends FarmalinkPersonDocument {
  nombre: string;
  apellido: string;
  sexo: FarmalinkSex;
  fechaNacimiento: string;
  cuil?: number;
  mail?: string;
  domicilioAtencion: string;
  codigoReFeps?: number;
  matricula: FarmalinkMatriculaRq;
}

export interface FarmalinkDiagnosticoRq {
  clasificador?: number;
  codigo?: string;
  textoLibre?: string;
}

export interface FarmalinkItemRq {
  cantidad: number;
  codProducto: string;
  codDroga: string;
  textoGenerico: string;
  generico?: FarmalinkBooleanFlag;
  recomendacionMedica?: FarmalinkBooleanFlag;
  diagnostico?: FarmalinkDiagnosticoRq;
}

export interface FarmalinkAltaRecetaRequest {
  altaRecetaElectRq: {
    infoCabeceraRq: Required<Pick<FarmalinkInfoCabeceraRq, 'idOrganizacion' | 'tipoOrganizacion' | 'ipOrigen'>>
      & Pick<FarmalinkInfoCabeceraRq, 'infoBrowser'>;
    recElectronica: {
      tipoReceta?: string;
      fechaVigenciaDesde: string;
      fechaVigenciaHasta: string;
      tipoTratamiento: FarmalinkTreatmentType;
      diagnostico?: FarmalinkDiagnosticoRq;
      afiliado: FarmalinkAfiliadoRq;
      medico: FarmalinkMedicoRq;
      detalleRecElectronica: {
        item: FarmalinkItemRq[];
      };
    };
  };
}

export interface FarmalinkRecetaReferenceRequest {
  infoCabeceraRq: Pick<FarmalinkInfoCabeceraRq, 'idOrganizacion' | 'tipoOrganizacion'>;
  recElectronica: {
    afiliado: {
      codEntidad: number;
      pan: string;
    };
    receta: {
      nroRecElectronica: string;
    };
  };
}

export interface FarmalinkConsultaRecetaRequest {
  consultaRecetaElectRq: FarmalinkRecetaReferenceRequest;
}

export interface FarmalinkBajaRecetaRequest {
  bajaRecetaElectRq: FarmalinkRecetaReferenceRequest;
}

export interface FarmalinkRespuesta {
  codigo?: string;
  descripcion?: string;
  datosAdicionales?: string;
  referencia?: string;
}

export interface FarmalinkAltaRecetaResponse {
  altaRecetaElectRs?: {
    respuesta?: FarmalinkRespuesta;
    recElectronica?: {
      nroRecElectronica?: string;
      cuir?: string;
    };
  };
}

export type FarmalinkConsultaEstado =
  | 'vigente'
  | 'dispensada_parcial'
  | 'dispensada'
  | 'anulada'
  | 'vencida'
  | 'rechazada'
  | 'no_encontrada'
  | 'desconocido';

export interface FarmalinkConsultaDrogaRs {
  codigo?: string;
  nombre?: string;
}

export interface FarmalinkConsultaProductoItemRs {
  nroItem?: number | string;
  codBarras?: string;
  codTroquel?: string;
  codProducto?: string;
  nombre?: string;
  importeUnitario?: number | string;
  recomendacionMedica?: FarmalinkBooleanFlag | string;
  generico?: FarmalinkBooleanFlag | string;
  cantidad?: number;
  codDroga?: string;
  textoGenerico?: string;
}

export interface FarmalinkConsultaReferenciaRxRs {
  nroLinea?: number | string;
  cantidad?: number;
  estado?: string;
  droga?: FarmalinkConsultaDrogaRs;
  items?: {
    item?: FarmalinkConsultaProductoItemRs | FarmalinkConsultaProductoItemRs[];
  };
}

export interface FarmalinkConsultaRecetaMetadataRs {
  nroRecElectronica?: string;
  cuir?: string;
  estado?: string;
  anulada?: boolean;
  dispensada?: boolean;
  vencida?: boolean;
  fechaEmision?: string;
  fechaVigenciaDesde?: string;
  fechaVigenciaHasta?: string;
}

export interface FarmalinkConsultaRecetaBodyRs {
  infoCabeceraRs?: Record<string, unknown>;
  respuesta?: FarmalinkRespuesta;
  tipoTratamiento?: FarmalinkTreatmentType | string;
  estado?: string;
  afiliado?: Partial<FarmalinkAfiliadoRq> & {
    codEntidad?: number;
    pan?: string;
    plan?: string;
  };
  receta?: FarmalinkConsultaRecetaMetadataRs;
  medico?: Partial<FarmalinkMedicoRq>;
  recElectronica?: {
    nroRecElectronica?: string;
    cuir?: string;
    estado?: string;
    anulada?: boolean;
    dispensada?: boolean;
    vencida?: boolean;
    fechaEmision?: string;
    fechaVigenciaDesde?: string;
    fechaVigenciaHasta?: string;
    tipoTratamiento?: FarmalinkTreatmentType | string;
    afiliado?: Partial<FarmalinkAfiliadoRq> & {
      codEntidad?: number;
      pan?: string;
      plan?: string;
    };
    medico?: Partial<FarmalinkMedicoRq>;
    receta?: FarmalinkConsultaRecetaMetadataRs;
    detalleRecElectronica?: {
      referenciaRx?: FarmalinkConsultaReferenciaRxRs | FarmalinkConsultaReferenciaRxRs[];
      item?: FarmalinkConsultaProductoItemRs | FarmalinkConsultaProductoItemRs[];
    };
  };
}

export interface FarmalinkConsultaRecetaResponse {
  consultaRecetaElectRs?: FarmalinkConsultaRecetaBodyRs;
  error?: {
    codigo?: string;
    descripcion?: string;
    errorInterno?: {
      codigo?: string;
      descripcion?: string;
    };
  };
}

export interface FarmalinkConsultaItemSummary {
  lineNumber?: number;
  quantity?: number;
  drugCode?: string;
  drugName?: string;
  productCode?: string;
  productName?: string;
  brandRecommended?: boolean;
}

export interface FarmalinkConsultaResult {
  found: boolean;
  ok: boolean;
  state: FarmalinkConsultaEstado;
  rawState?: string;
  responseCode?: string;
  responseDescription?: string;
  reference?: string;
  nroRecElectronica?: string;
  cuir?: string;
  validFrom?: string;
  validTo?: string;
  items: FarmalinkConsultaItemSummary[];
  raw: FarmalinkConsultaRecetaResponse;
}

export interface FarmalinkTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  id?: string;
}

export interface FarmalinkClientConfig {
  /** Base URL del switch Farmalink (prod: https://servicios.farmalink.com.ar; TEST: https://test-servicios.farmalink.com.ar). */
  baseUrl: string;
  /** Path del endpoint de token OAuth (default: /api/oauth/token/generate). */
  tokenPath: string;
  /** Path base de Receta Electronica v3 (default: /api/recetaElect/v3). */
  recetaBasePath: string;
  /**
   * Usuario OID entregado por Farmalink Seguridad (`FARMALINK_OAUTH_USERNAME`).
   * Se envia en el header HTTP `username`. NO cargar aqui el OAuth Client.
   */
  oauthUsername: string;
  /**
   * Password del usuario OID (`FARMALINK_OAUTH_PASSWORD`).
   * Se envia en el header HTTP `password`. NO cargar aqui el secret del OAuth Client.
   */
  oauthPassword: string;
  /**
   * Identificador del OAuth Client entregado por Farmalink Seguridad (`FARMALINK_BASIC_USER`).
   * Se envia en `Authorization: Basic base64(basicUser:basicPassword)`. NO cargar aqui el usuario OID.
   */
  basicUser: string;
  /**
   * Secret/password del OAuth Client (`FARMALINK_BASIC_PASSWORD`).
   * Se envia en `Authorization: Basic base64(basicUser:basicPassword)`. NO cargar aqui la clave OID.
   */
  basicPassword: string;
  /** Scope OAuth enviado en el header HTTP `scope` (`FARMALINK_SCOPE`, default: Switch.RecetaElectRest). */
  scope: string;
  /** Grant type OAuth enviado en el header HTTP `grant_type` (`FARMALINK_GRANT_TYPE`, default: PASSWORD). */
  grantType?: string;
  fetch?: typeof fetch;
}

export interface FarmalinkOAuthTokenRequest {
  url: string;
  init: {
    method: 'POST';
    headers: {
      Authorization: string;
      grant_type: string;
      username: string;
      password: string;
      scope: string;
      Accept: 'application/json';
    };
    body: '';
  };
}

export interface FarmalinkResolvedConfig extends Partial<FarmalinkClientConfig> {
  enabled: boolean;
  missing: string[];
}

export interface FarmalinkParticularConfig {
  organizationId?: string;
  organizationType: string;
  ipOrigin?: string;
  browserInfo: string;
  codEntidad?: number;
  pan?: string;
  plan: string;
  isProductionEndpoint: boolean;
  missing: string[];
}

export interface FarmalinkAltaResult {
  approved: boolean;
  responseCode?: string;
  responseDescription?: string;
  responseAdditionalData?: string;
  reference?: string;
  nroRecElectronica?: string;
  cuir?: string;
  raw: FarmalinkAltaRecetaResponse;
}

export interface FarmalinkPrescriptionMapInput {
  organization: {
    id: string;
    type: string;
    ipOrigin: string;
    browserInfo?: string;
    /** @deprecated Ignored. Farmalink explicitly instructed AutaMedica to omit puntoEmisor. */
    issuerPointId?: number;
  };
  validity: {
    from: string;
    to: string;
  };
  treatmentType?: FarmalinkTreatmentType;
  prescriptionType?: string;
  diagnosisText?: string;
  affiliate: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    sex?: string;
    birthDate: string;
    cuil?: string;
    email?: string;
    documentType?: FarmalinkDocumentType;
    documentNumber?: string;
    passportNumber?: string;
    dataObfuscated?: boolean;
    coverageMode?: FarmalinkCoverageMode;
    credential: FarmalinkCredentialRq;
  };
  prescriber: {
    firstName?: string;
    lastName?: string;
    fullName?: string;
    sex?: string;
    birthDate: string;
    cuil?: string;
    email?: string;
    documentType?: FarmalinkDocumentType;
    documentNumber: string;
    address: string;
    refeps?: string;
    license: FarmalinkMatriculaRq;
  };
  items: Array<{
    quantity: number;
    productCode: string;
    drugCode: string;
    genericText: string;
    generic?: boolean;
    brandRecommended?: boolean;
    diagnosisText?: string;
  }>;
}

export interface FarmalinkParticularAltaInput
  extends Omit<FarmalinkPrescriptionMapInput, 'organization' | 'affiliate'> {
  organization?: Partial<FarmalinkPrescriptionMapInput['organization']>;
  affiliate: Omit<FarmalinkPrescriptionMapInput['affiliate'], 'credential' | 'coverageMode'> & {
    coverageMode?: FarmalinkCoverageMode;
    credential?: Partial<FarmalinkCredentialRq>;
  };
}
