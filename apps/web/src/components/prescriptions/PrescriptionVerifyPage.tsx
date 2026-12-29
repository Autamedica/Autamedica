'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchApi } from '@/lib/api-client';
import { logger } from '@autamedica/shared';

interface VerifyResult {
  valid: boolean;
  reason?: string;
  documentType?: 'prescription' | 'certificate' | 'medical_order';
  medicalOrder?: {
    cuir: string;
    status: string;
    studyType: string;
    practicesCount: number;
    prescriberName: string;
    prescriberLicense: string;
    patientName: string;
    issuedAt: string;
    signatureMethod?: string;
    signatureLabel?: string;
    pdfUrl: string | null;
    qrContent: string | null;
  } | null;
  prescription: {
    countryCode: 'AR' | 'BR';
    integrity: 'verified';
    signatureMethod: 'electronic_verified' | 'ac_external';
    prescriberLicense: string;
    vendorName?: 'autamedica_renapdis' | 'farmalink';
    verificationState?: 'vigente';
  } | null;
  certificate?: {
    cuir: string;
    status: string;
    countryCode?: string;
    certificateType: string;
    signatureLabel?: string;
    signatureMethod?: string;
    verificationStatus?: string;
    revokedAt?: string | null;
    daysOfRest?: number;
    restHours?: number;
    startDate?: string | null;
    endDate?: string | null;
    timezone?: string | null;
    prescriberName?: string;
    prescriberLicense?: string;
    patientName?: string;
    issuedAt: string;
    pdfUrl: string | null;
    qrContent?: string | null;
  } | null;
}

const CERT_TYPE_LABELS_ES: Record<string, string> = {
  reposo_laboral: 'Certificado de Reposo Laboral',
  reposo_escolar: 'Certificado de Reposo Escolar',
  aptitud_fisica: 'Certificado de Aptitud Física',
  constancia_atencion: 'Constancia de Atención Médica',
  tratamiento: 'Certificado de Tratamiento Prolongado',
  otro: 'Certificado Médico',
};

const CERT_TYPE_LABELS_PT: Record<string, string> = {
  reposo_laboral: 'Atestado de Afastamento Laboral',
  reposo_escolar: 'Atestado de Afastamento Escolar',
  aptitud_fisica: 'Atestado de Aptidão Física',
  constancia_atencion: 'Declaração de Comparecimento',
  tratamiento: 'Atestado de Tratamento Médico',
  otro: 'Atestado Médico',
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  draft: { label: 'Borrador', color: 'bg-gray-100 text-gray-700' },
  active: { label: 'Activa / Vigente', color: 'bg-sky-100 text-sky-700' },
  signed: { label: 'Firmado / Válido', color: 'bg-sky-100 text-sky-700' },
  sent: { label: 'Emitida', color: 'bg-sky-100 text-sky-700' },
  dispensed_partial: { label: 'Parcialmente dispensada', color: 'bg-amber-100 text-amber-700' },
  dispensed_total: { label: 'Dispensada', color: 'bg-sky-100 text-sky-700' },
  cancelled: { label: 'Anulado', color: 'bg-red-100 text-red-700' },
  superseded: { label: 'Sustituido', color: 'bg-amber-100 text-amber-800' },
  expired: { label: 'Expirado', color: 'bg-gray-200 text-gray-500' },
};

function getLegalFooter(countryCode?: string): string {
  if (countryCode === 'BR') {
    return 'Verificado por AutaMedica · Resolução CFM nº 2.299/2021 & Lei 14.510/2022 (Brasil)';
  }
  if (countryCode === 'UY') {
    return 'Verificado por AutaMedica · Ley nº 18.600 & Decreto 242/017 MSP (Uruguay)';
  }
  return 'Verificado por AutaMedica · Ley 27.553 & Decreto 63/2024 (Argentina)';
}

export function PrescriptionVerifyPage({ cuir }: { cuir: string }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerifyResult | null>(null);

  const verify = useCallback(async () => {
    try {
      const data = await fetchApi<VerifyResult>(`/api/verify/${encodeURIComponent(cuir)}`);
      setResult(data);
    } catch (err) {
      logger.error('[PrescriptionVerify] Error', err);
      setResult({ valid: false, prescription: null, certificate: null });
    } finally {
      setLoading(false);
    }
  }, [cuir]);

  useEffect(() => { void verify(); }, [verify]);

  const brazil = cuir.startsWith('BR-AUTA-');
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-sky-50 flex items-center justify-center">
        <div className="text-center">
          <div className="h-10 w-10 border-2 border-slate-200 border-t-sky-500 rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm text-slate-500">{brazil ? 'Verificando o documento…' : 'Verificando el documento…'}</p>
        </div>
      </div>
    );
  }

  const rx = result?.prescription;
  const verifiedPrescription = result?.documentType === 'prescription'
    && rx?.integrity === 'verified' && rx.prescriberLicense
    && (rx.signatureMethod === 'electronic_verified' || rx.signatureMethod === 'ac_external');
  if (!result?.valid || (!verifiedPrescription && !result.certificate && !result.medicalOrder)) {
    const isRevokedCert =
      result?.reason === 'certificate_revoked' ||
      result?.reason === 'certificate_superseded' ||
      result?.certificate?.status === 'cancelled' ||
      result?.certificate?.status === 'superseded';
    const isBrCert =
      brazil ||
      cuir.toUpperCase().startsWith('BR-CERT-') ||
      result?.certificate?.countryCode === 'BR';
    if (isRevokedCert) {
      const isSuperseded =
        result?.reason === 'certificate_superseded' || result?.certificate?.status === 'superseded';
      const typeMap = isBrCert ? CERT_TYPE_LABELS_PT : CERT_TYPE_LABELS_ES;
      return (
        <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-red-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-red-200 p-8 text-center space-y-4">
            <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto">
              <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {isSuperseded
                ? isBrCert
                  ? 'Atestado substituído (sem validade)'
                  : 'Certificado sustituido (sin validez)'
                : isBrCert
                  ? 'Atestado anulado (sem validade)'
                  : 'Certificado anulado (sin validez)'}
            </h1>
            <p className="text-xs text-slate-500">
              Código: <code className="bg-slate-100 px-2 py-0.5 rounded font-mono">{cuir}</code>
            </p>
            {result?.certificate?.certificateType && (
              <p className="text-sm font-medium text-slate-700">
                {typeMap[result.certificate.certificateType] ?? result.certificate.certificateType}
              </p>
            )}
            <p className="text-sm text-slate-600">
              {isSuperseded
                ? isBrCert
                  ? 'Este documento foi substituído por uma nova emissão e não deve ser aceito como válido.'
                  : 'Este certificado fue sustituido por una nueva emisión y no debe aceptarse como válido.'
                : isBrCert
                  ? 'Este documento foi anulado pelo profissional emissor e não possui mais validade.'
                  : 'Este certificado fue anulado por el profesional emisor y ya no tiene validez.'}
            </p>
            {result?.certificate?.revokedAt && (
              <p className="text-xs text-slate-500">
                {isBrCert ? 'Data da anulação:' : 'Fecha de anulación:'}{' '}
                {new Date(result.certificate.revokedAt).toLocaleDateString(
                  isBrCert ? 'pt-BR' : 'es-AR',
                  { day: 'numeric', month: 'long', year: 'numeric' },
                )}
              </p>
            )}
            <p className="text-[11px] text-slate-400">
              {isBrCert
                ? 'Dados clínicos e motivo permanecem reservados por sigilo médico.'
                : 'Los datos clínicos y el motivo permanecen reservados por secreto médico.'}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-red-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-red-100 p-8 text-center">
          <div className="w-16 h-16 bg-red-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">{
            result?.reason === 'certificate_not_verified' ? 'Certificado no verificado'
              : result?.reason === 'medical_order_not_verified' ? 'Orden médica no verificada'
              : brazil || isBrCert ? 'Não foi possível verificar o documento' : 'No se pudo verificar el documento'
          }</h1>
          <p className="text-sm text-slate-500 mb-1">Código: <code className="bg-slate-100 px-2 py-0.5 rounded text-xs">{cuir}</code></p>
          <p className="text-sm text-slate-500">{
            result?.reason === 'certificate_not_verified'
              ? 'Este documento está pendiente de firma verificable o no puede presentarse como certificado válido.'
              : result?.reason === 'medical_order_not_verified' || result?.reason === 'medical_order_pdf_integrity_mismatch'
              ? 'La orden médica no pudo verificarse o aún no posee firma verificable.'
              : brazil || isBrCert ? 'Confira o código ou consulte o profissional que emitiu o documento.'
              : 'Revisá el código o consultá al profesional que emitió el documento.'
          }</p>
          <a href="/" className="mt-6 inline-block text-sm text-sky-600 hover:text-sky-700 font-medium">{brazil || isBrCert ? 'Voltar ao início' : 'Ir al inicio'}</a>
        </div>
      </div>
    );
  }

  // Render Medical Order
  if (result.medicalOrder) {
    const order = result.medicalOrder;
    const statusDisplay = STATUS_LABELS[order.status] ?? STATUS_LABELS.signed;
    const studyLabels: Record<string, string> = {
      laboratory: 'Laboratorio / Bioquímica',
      imaging: 'Imágenes / Diagnóstico por Imágenes',
      cardiology: 'Prácticas Cardiológicas',
      other: 'Estudios Complementarios',
    };
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-sky-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white rounded-3xl shadow-xl border border-sky-100 overflow-hidden">
          <div className="bg-[#0284C7] px-8 py-6 text-white">
            <div className="flex items-center gap-3 mb-3">
              <svg className="w-6 h-6 text-sky-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              <h1 className="text-lg font-bold">Orden Médica Verificada</h1>
            </div>
            <p className="text-sm text-sky-100">CUIR: <span className="font-mono text-white">{order.cuir}</span></p>
          </div>
          <div className="px-8 py-6 space-y-5">
            <div className="flex items-center gap-3">
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${statusDisplay.color}`}>
                {statusDisplay.label}
              </span>
              <span className="text-xs text-slate-400">
                Emitida {new Date(order.issuedAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}
              </span>
            </div>
            <div className="bg-sky-50 rounded-xl p-4">
              <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider mb-1">Tipo de Solicitud</p>
              <p className="text-base font-bold text-slate-900">{studyLabels[order.studyType] ?? order.studyType}</p>
              <p className="text-sm text-slate-600 mt-1">{order.practicesCount} práctica(s) solicitada(s)</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Paciente</p>
              <p className="text-sm font-semibold text-slate-900">{order.patientName}</p>
            </div>
            {order.signatureLabel && <p className="text-xs text-slate-500">{order.signatureLabel}</p>}
            <div className="border-t border-slate-100 pt-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Profesional Solicitante</p>
              <p className="text-sm font-semibold text-slate-900">{order.prescriberName}</p>
              <p className="text-xs text-slate-500">{order.prescriberLicense}</p>
            </div>
          </div>
          <div className="px-8 py-4 bg-slate-50 border-t border-slate-100">
            <p className="text-[10px] text-slate-400 text-center">{getLegalFooter('AR')}</p>
          </div>
        </div>
      </div>
    );
  }

  // Render Certificate (minimal public authenticity confirmation — NO diagnosis or patient PII)
  if (result.certificate) {
    const cert = result.certificate;
    const isBr = cert.countryCode === 'BR';
    const typeMap = isBr ? CERT_TYPE_LABELS_PT : CERT_TYPE_LABELS_ES;
    const statusDisplay = cert.signatureMethod === 'electronic_verified'
      ? {
          label: isBr ? 'Emitido com assinatura eletrônica' : 'Emitido con firma electrónica',
          color: 'bg-sky-100 text-sky-800',
        }
      : STATUS_LABELS[cert.status] ?? STATUS_LABELS.signed;
    const certTitle = typeMap[cert.certificateType] ?? (isBr ? 'Atestado Médico' : 'Certificado Médico');
    const restDays = Number(cert.daysOfRest ?? 0);
    const restHours = Number(cert.restHours ?? 0);

    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-sky-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white rounded-3xl shadow-xl border border-sky-100 overflow-hidden">
          <div className="bg-[#0284C7] px-8 py-6 text-white">
            <div className="flex items-center gap-3 mb-2">
              <svg className="w-6 h-6 text-sky-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              <h1 className="text-lg font-bold">
                {isBr ? 'Atestado Médico Autêntico' : 'Certificado Médico Verificado'}
              </h1>
            </div>
            <p className="text-sm text-sky-100">
              {isBr ? 'Código:' : 'Código:'}{' '}
              <span className="font-mono text-white">{cert.cuir}</span>
            </p>
          </div>

          <div className="px-8 py-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${statusDisplay.color}`}>
                {statusDisplay.label}
              </span>
              <span className="text-xs text-slate-500">
                {isBr ? 'Emitido em' : 'Emitido el'}{' '}
                {new Date(cert.issuedAt).toLocaleDateString(isBr ? 'pt-BR' : 'es-AR', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
            </div>

            <div className="bg-sky-50 rounded-xl p-4 space-y-1">
              <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">
                {isBr ? 'Tipo de documento' : 'Tipo de documento'}
              </p>
              <p className="text-base font-bold text-slate-900">{certTitle}</p>
              {restHours > 0 ? (
                <p className="text-sm text-slate-700 font-medium">
                  {restHours} {isBr ? 'hora(s) de afastamento' : 'hora(s) de reposo'}
                  {cert.startDate ? ` · ${cert.startDate}` : ''}
                </p>
              ) : restDays > 0 ? (
                <p className="text-sm text-slate-700 font-medium">
                  {restDays}{' '}
                  {isBr
                    ? restDays === 1 ? 'dia de afastamento' : 'dias de afastamento'
                    : restDays === 1 ? 'día de reposo' : 'días de reposo'}
                  {cert.startDate
                    ? ` (${cert.startDate}${cert.endDate ? ` → ${cert.endDate}` : ''})`
                    : ''}
                </p>
              ) : cert.startDate ? (
                <p className="text-sm text-slate-700 font-medium">
                  {isBr ? 'Data:' : 'Fecha:'} {cert.startDate}
                </p>
              ) : null}
              {cert.timezone && (
                <p className="text-[11px] text-slate-500">
                  {isBr ? 'Fuso horário:' : 'Huso horario:'} {cert.timezone}
                </p>
              )}
            </div>

            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                {isBr ? 'Paciente' : 'Paciente'}
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {cert.patientName || (isBr ? 'Dados reservados' : 'Datos reservados')}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {isBr
                  ? 'Por sigilo médico e LGPD, o diagnóstico e a identificação do paciente não são exibidos na verificação pública.'
                  : 'Por secreto médico, el diagnóstico y la identidad del paciente no se muestran en la verificación pública.'}
              </p>
            </div>

            <div className="border-t border-slate-100 pt-4">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                {isBr ? 'Profissional emissor' : 'Profesional emisor'}
              </p>
              <p className="text-sm font-semibold text-slate-900">{cert.prescriberName}</p>
              <p className="text-xs text-slate-600">{cert.prescriberLicense}</p>
            </div>

            <div className="pt-2">
              <a
                href={`/verify/documentos/${encodeURIComponent(cert.cuir)}`}
                className="inline-flex w-full items-center justify-center rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 transition"
              >
                {isBr
                  ? 'Conferir integridade do arquivo PDF (SHA-256)'
                  : 'Comprobar integridad del archivo PDF (SHA-256)'}
              </a>
            </div>
          </div>

          <div className="px-8 py-4 bg-slate-50 border-t border-slate-100 space-y-1">
            <p className="text-[10px] text-slate-500 text-center">
              {cert.signatureLabel || (isBr ? 'Registro verificado em AutaMedica' : 'Registro de emisión verificado en AutaMedica')}
            </p>
            <p className="text-[10px] text-slate-400 text-center">
              {getLegalFooter(cert.countryCode)}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!rx) return null;
  const isBr = rx.countryCode === 'BR';
  const digital = rx.signatureMethod === 'ac_external';
  const isFarmalink = rx.vendorName === 'farmalink';
  return (
    <main lang={isBr ? 'pt-BR' : 'es-AR'} className="min-h-screen flex items-center justify-center bg-sky-50 p-6">
      <section className="w-full max-w-md rounded-3xl border border-sky-100 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3 text-sky-700">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-10 w-10 fill-sky-100 stroke-sky-600" strokeWidth="1.7">
            <path d="M12 2 3 6v5c0 5 4 9 9 11 5-2 9-6 9-11V6L12 2Z" />
            <path d="m8 12 3 3 5-6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h1 className="text-xl font-bold">{isBr ? 'Emissão verificada' : 'Emisión verificada'}</h1>
        </div>
        {isFarmalink && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800">
              {rx.verificationState === 'vigente' ? 'Vigente' : 'Activa'}
            </span>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
              Farmalink confirmado
            </span>
          </div>
        )}
        <p className="mt-5 leading-relaxed text-slate-700">
          {isBr
            ? digital ? 'Assinatura digital do PDF verificada.' : 'Assinatura eletrônica confirmada pelo profissional.'
            : digital ? 'Firma digital del PDF verificada.' : 'Firma electrónica confirmada por el profesional.'}
        </p>
        <p className="mt-4 break-all rounded-xl bg-sky-50 p-4 text-sm text-sky-800">
          {isBr ? 'Registro profissional' : 'Matrícula profesional'} · {rx.prescriberLicense}
        </p>
        <p className="mt-4 text-xs text-slate-600">
          {isFarmalink
            ? 'Registro electrónico confirmado en Farmalink; la verificación de integridad del PDF corresponde a AutaMedica.'
            : isBr ? 'A verificação da AutaMedica não comprova registro nacional.'
            : 'La verificación de AutaMedica no acredita registro nacional.'}
        </p>
      </section>
    </main>
  );
}
