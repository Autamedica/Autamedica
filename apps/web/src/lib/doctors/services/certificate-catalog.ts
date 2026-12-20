export type CertificateCountryCode = 'AR' | 'BR';

export type CertificateTypeId =
  | 'reposo_laboral'
  | 'reposo_escolar'
  | 'aptitud_fisica'
  | 'constancia_atencion'
  | 'tratamiento'
  | 'otro';

export interface CertificateTypeOption {
  id: CertificateTypeId;
  label: string;
  desc: string;
  requiresRestDaysOrHours?: boolean;
  requiresDiagnosisWhenRest?: boolean;
}

export const DEFAULT_CERTIFICATE_TIMEZONE: Record<CertificateCountryCode, string> = {
  AR: 'America/Argentina/Buenos_Aires',
  BR: 'America/Sao_Paulo',
};

export const CERTIFICATE_TIMEZONE_OPTIONS: Record<
  CertificateCountryCode,
  ReadonlyArray<{ value: string; label: string }>
> = {
  AR: [
    { value: 'America/Argentina/Buenos_Aires', label: 'Argentina (ART, UTC-3)' },
    { value: 'America/Argentina/Cordoba', label: 'Córdoba (ART, UTC-3)' },
    { value: 'America/Argentina/Mendoza', label: 'Mendoza (ART, UTC-3)' },
  ],
  BR: [
    { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo (BRT, UTC-3)' },
    { value: 'America/Manaus', label: 'Manaus (AMT, UTC-4)' },
    { value: 'America/Cuiaba', label: 'Cuiabá (AMT, UTC-4)' },
    { value: 'America/Rio_Branco', label: 'Rio Branco (ACT, UTC-5)' },
    { value: 'America/Noronha', label: 'Fernando de Noronha (FNT, UTC-2)' },
  ],
};

export const CERTIFICATE_TYPES_BY_COUNTRY: Record<
  CertificateCountryCode,
  ReadonlyArray<CertificateTypeOption>
> = {
  AR: [
    {
      id: 'reposo_laboral',
      label: 'Reposo laboral',
      desc: 'Licencia médica por indicación clínica para empleador',
      requiresDiagnosisWhenRest: true,
    },
    {
      id: 'reposo_escolar',
      label: 'Reposo escolar',
      desc: 'Justificación de inasistencia educativa',
      requiresDiagnosisWhenRest: true,
    },
    {
      id: 'aptitud_fisica',
      label: 'Aptitud física',
      desc: 'Constancia de aptitud para actividad física o escolar',
    },
    {
      id: 'constancia_atencion',
      label: 'Constancia de atención',
      desc: 'Acredita día y atención en teleconsulta',
    },
    {
      id: 'tratamiento',
      label: 'Tratamiento médico',
      desc: 'Certificación de indicación terapéutica vigente',
    },
    {
      id: 'otro',
      label: 'Otro certificado',
      desc: 'Certificado médico general derivado de la consulta',
    },
  ],
  BR: [
    {
      id: 'reposo_laboral',
      label: 'Afastamento laboral',
      desc: 'Atestado médico de afastamento para empregador',
      requiresDiagnosisWhenRest: true,
    },
    {
      id: 'reposo_escolar',
      label: 'Afastamento escolar',
      desc: 'Justificativa médica de ausência escolar',
      requiresDiagnosisWhenRest: true,
    },
    {
      id: 'aptitud_fisica',
      label: 'Aptidão física',
      desc: 'Atestado de aptidão para atividade física ou escolar',
    },
    {
      id: 'constancia_atencion',
      label: 'Declaração de comparecimento',
      desc: 'Comprova atendimento em teleconsulta na data indicada',
    },
    {
      id: 'tratamiento',
      label: 'Tratamento médico',
      desc: 'Atestado de acompanhamento ou conduta terapêutica',
    },
    {
      id: 'otro',
      label: 'Outro atestado',
      desc: 'Atestado médico geral vinculado à consulta',
    },
  ],
};

export interface CountryLegalGuidance {
  title: string;
  body: string;
  signatureLabel: string;
  requiresExternalProvider: boolean;
}

export function getCertificateLegalGuidance(
  countryCode: CertificateCountryCode,
): CountryLegalGuidance {
  if (countryCode === 'BR') {
    return {
      title: 'Regra legal para Brasil (CFM 2.381/2024 · LGPD)',
      body: 'O diagnóstico narrativo não aparece no documento entregue ao empregador. O CID-10 é opcional e só pode ser incluído com pedido e concordância expressa do paciente. Para validade perante empregadores, a emissão final do atestado exige assinatura qualificada ICP-Brasil pelo módulo integrado.',
      signatureLabel: 'Assinatura qualificada ICP-Brasil (conforme tipo do documento)',
      requiresExternalProvider: true,
    };
  }
  return {
    title: 'Emisión directa en Argentina (firma electrónica atribuible)',
    body: 'Los certificados derivados de la teleconsulta se emiten directamente con tu firma gráfica, sello profesional y confirmación con llave de acceso, sin requerir Farmalink ni firma digital remota PAdES personal. El diagnóstico nunca se expone en el código QR público.',
    signatureLabel: 'Firma electrónica atribuible con firma y sello profesional',
    requiresExternalProvider: false,
  };
}

export function getCertificateTypeLabel(
  certificateType: string,
  countryCode?: string | null,
): string {
  const country: CertificateCountryCode = countryCode === 'BR' ? 'BR' : 'AR';
  const match = CERTIFICATE_TYPES_BY_COUNTRY[country].find((t) => t.id === certificateType);
  if (match) return match.label;
  return country === 'BR' ? 'Atestado médico' : 'Certificado médico';
}

export function getCertificateStatusLabel(
  status: string,
  countryCode?: string | null,
  signatureMethod?: string | null,
): string {
  const isBr = countryCode === 'BR';
  switch (status) {
    case 'draft':
      return isBr ? 'Rascunho (não visível ao paciente)' : 'Borrador (no visible para el paciente)';
    case 'signed':
      if (signatureMethod === 'electronic_verified') {
        return isBr
          ? 'Emitido · Assinatura eletrônica verificada'
          : 'Emitido · Firma electrónica verificada';
      }
      if (signatureMethod === 'ac_external') {
        return isBr
          ? 'Emitido · Assinatura digital verificada'
          : 'Emitido · Firma digital verificada';
      }
      return isBr
        ? 'Registrado (sem evidência de assinatura)'
        : 'Registrado (sin evidencia de firma)';
    case 'cancelled':
      return isBr ? 'Anulado' : 'Anulado';
    case 'superseded':
      return isBr ? 'Substituído' : 'Sustituido';
    case 'expired':
      return isBr ? 'Expirado' : 'Vencido';
    default:
      return status;
  }
}

export function formatCertificateErrorMessage(
  raw: string,
  countryCode?: string | null,
  correlationId?: string | null,
): string {
  const isBr = countryCode === 'BR';
  const mapEs: Record<string, string> = {
    certificate_signature_and_stamp_required:
      'Debés cargar tu firma hológrafa y sello profesional en Perfil Médico antes de emitir certificados.',
    certificate_doctor_not_validated:
      'Tu perfil profesional aún no tiene habilitación clínica (SSS/matrícula validada) para emitir certificados.',
    certificate_identity_incomplete:
      'Falta completar datos obligatorios de matrícula profesional o identidad del paciente (DNI).',
    certificate_asset_unavailable:
      'No pudimos validar las imágenes de firma o sello guardadas en tu Perfil Médico. Subilas nuevamente.',
    certificate_demo_refeps_not_allowed:
      'Tu perfil médico registra un REFEPS DEMO. Actualizá tu matrícula/REFEPS real para emitir certificados.',
    certificate_argentina_only:
      'La emisión electrónica directa está habilitada para profesionales de Argentina (MN/MP). En Brasil se utiliza firma qualificada ICP-Brasil.',
    certificate_period_invalid:
      'El período de reposo (fecha de inicio, días u horas) no es válido.',
    certificate_period_or_diagnosis_invalid:
      'Indicá un diagnóstico clínico y revisá que las fechas de reposo coincidan correctamente.',
    certificate_pdf_storage_failed:
      'No pudimos guardar el PDF del certificado en almacenamiento seguro. Reintentá en unos instantes.',
    certificate_changed_or_issuance_failed:
      'El borrador o perfil cambió durante la emisión. Revisá el certificado nuevamente antes de confirmar.',
    certificate_changed_review_again:
      'Los datos cambiaron desde la vista previa. Actualizando revisión para confirmar nuevamente.',
    certificate_patient_access_denied:
      'No tenés un vínculo clínico autorizado para emitir certificados a este paciente.',
    forbidden_patient_access:
      'No tenés un vínculo clínico activo con este paciente.',
    certificate_doctor_country_mismatch:
      'El país del certificado no coincide con la jurisdicción registrada en tu perfil médico.',
    doctor_credentials_required:
      'Tu perfil profesional todavía no cumple los requisitos para emitir certificados. Revisá matrícula, especialidad, firma y sello.',
    revocation_reason_invalid:
      'Ingresá un motivo claro (entre 5 y 500 caracteres) para anular o sustituir el certificado.',
    certificate_revocation_migration_pending:
      'La anulación con registro de motivo aún requiere aplicar la migración de base de datos pendiente.',
    idempotency_key_payload_mismatch:
      'Ya existe un borrador creado con esa misma solicitud pero con datos diferentes. Revisá la lista antes de reintentar.',
    medical_certificates_post_failed:
      'No se pudo guardar el borrador del certificado. Tus datos siguen en pantalla para reintentar.',
    certificate_review_failed:
      'No se pudo cargar la revisión del certificado. Reintentá en unos instantes.',
  };
  const mapPt: Record<string, string> = {
    certificate_signature_and_stamp_required:
      'Carregue sua assinatura e carimbo profissional no Perfil Médico antes de emitir atestados.',
    certificate_doctor_not_validated:
      'Seu perfil profissional ainda não possui habilitação clínica validada para emitir atestados.',
    certificate_identity_incomplete:
      'Faltam dados obrigatórios de registro profissional ou identidade do paciente (CPF).',
    certificate_asset_unavailable:
      'Não foi possível validar as imagens de assinatura ou carimbo salvas no Perfil Médico.',
    certificate_argentina_only:
      'A emissão eletrônica direta se aplica apenas a médicos da Argentina (MN/MP). No Brasil, utilize o fluxo qualificado ICP-Brasil.',
    certificate_period_invalid:
      'O período de afastamento (data de início, dias ou horas) não é válido.',
    certificate_period_or_diagnosis_invalid:
      'Informe o diagnóstico clínico e confira se as datas de afastamento estão coerentes.',
    certificate_pdf_storage_failed:
      'Não foi possível salvar o PDF do atestado no armazenamento seguro. Tente novamente.',
    certificate_changed_or_issuance_failed:
      'O rascunho ou perfil foi alterado durante a emissão. Revise o atestado antes de confirmar novamente.',
    certificate_changed_review_again:
      'Os dados mudaram desde a pré-visualização. Atualizando revisão para confirmar novamente.',
    certificate_patient_access_denied:
      'Você não possui vínculo clínico autorizado para emitir atestados para este paciente.',
    forbidden_patient_access:
      'Você não possui vínculo clínico ativo com este paciente.',
    certificate_doctor_country_mismatch:
      'O país do atestado não coincide com a jurisdição registrada no seu perfil médico.',
    doctor_credentials_required:
      'Seu perfil profissional ainda não cumpre os requisitos para emitir atestados. Verifique CRM/UF, especialidade e CPF.',
    revocation_reason_invalid:
      'Informe um motivo claro (entre 5 e 500 caracteres) para anular ou substituir o atestado.',
    certificate_revocation_migration_pending:
      'A anulação com registro de motivo ainda aguarda a aplicação da migração de banco pendente.',
    idempotency_key_payload_mismatch:
      'Já existe um rascunho criado com esta mesma solicitação, mas com dados diferentes. Verifique a lista antes de tentar novamente.',
    medical_certificates_post_failed:
      'Não foi possível salvar o rascunho do atestado. Seus dados continuam na tela para tentar novamente.',
    certificate_review_failed:
      'Não foi possível carregar a revisão do atestado. Tente novamente em instantes.',
  };

  const base =
    (isBr ? mapPt[raw] : mapEs[raw]) ??
    raw ??
    (isBr ? 'Erro ao processar o atestado médico.' : 'Error al procesar el certificado médico.');
  const suffix = correlationId ? ` (Ref: ${correlationId})` : '';
  return `${base}${suffix}`;
}

/**
 * Generates an unpredictable public verification code with 64 bits of CSPRNG entropy.
 * Preserves the `{AR|BR}-CERT-{TIMESTAMP}-{HEX}` format used by QR links and validators.
 */
export function generateCertificateVerificationCode(
  countryCode: CertificateCountryCode,
): string {
  const timestampHex = Date.now().toString(16).toUpperCase();
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const randomHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${countryCode}-CERT-${timestampHex}-${randomHex}`;
}

export function createCorrelationId(): string {
  return crypto.randomUUID().slice(0, 8).toUpperCase();
}
