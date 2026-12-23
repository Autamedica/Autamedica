import { describe, expect, it } from 'vitest';
import {
  ALL_CLINICAL_EXCLUSION_REASONS,
  buildDocumentOperationalAlerts,
  classifyDocumentStateBucket,
  detectQaSignal,
  evaluateArchiveVisibility,
  evaluateCertificateVisibility,
  evaluateMedicalOrderVisibility,
  evaluateMemedDocumentVisibility,
  evaluatePrescriptionVisibility,
  filterAndSummarizeClinicalDocuments,
  type CertificateSourceRow,
  type IntegrationObservabilityCard,
} from './clinical-document-visibility';

const NOW_MS = Date.parse('2026-12-23T12:00:00.000Z');
const RECENT_ISO = '2026-12-23T11:30:00.000Z';
const STALE_ISO = '2026-12-23T06:00:00.000Z';
const VALID_HASH = 'a'.repeat(64);

function makeCert(overrides: Partial<CertificateSourceRow>): CertificateSourceRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    doctor_id: 'doc-1',
    patient_id: 'pat-1',
    cuir: 'CUIR-CERT-1',
    status: 'draft',
    certificate_type: 'reposo_laboral',
    country_code: 'AR',
    signed_pdf_url: null,
    signature_verified_at: null,
    signature_hash: null,
    signature_method: null,
    revoked_at: null,
    created_at: RECENT_ISO,
    ...overrides,
  };
}

describe('clinical-document-visibility domain evaluators & 0/9 reconciliation', () => {
  it('explains a 0/9 certificate ratio and flips cleanly to 1/10 once a verified PDF is emitted', () => {
    const nineUnvisibleCerts = [
      // 5 drafts
      makeCert({ id: 'd1', cuir: 'C-D1', status: 'draft' }),
      makeCert({ id: 'd2', cuir: 'C-D2', status: 'draft' }),
      makeCert({ id: 'd3', cuir: 'C-D3', status: 'draft' }),
      makeCert({ id: 'd4', cuir: 'C-D4', status: 'draft' }),
      makeCert({ id: 'd5', cuir: 'C-D5', status: 'draft' }),
      // 2 legacy signed rows missing verified cryptographic evidence
      makeCert({
        id: 'u1',
        cuir: 'C-U1',
        status: 'signed',
        signature_method: null,
        signature_hash: null,
        signature_verified_at: null,
      }),
      makeCert({
        id: 'u2',
        cuir: 'C-U2',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: null,
      }),
      // 1 signed & verified without generated PDF path
      makeCert({
        id: 'p1',
        cuir: 'C-P1',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: RECENT_ISO,
        signed_pdf_url: null,
      }),
      // 1 revoked record
      makeCert({
        id: 'r1',
        cuir: 'C-R1',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: RECENT_ISO,
        signed_pdf_url: `certificates/electronic/r1/${VALID_HASH}.pdf`,
        revoked_at: RECENT_ISO,
      }),
    ].map((row) => evaluateCertificateVisibility(row));

    const before = filterAndSummarizeClinicalDocuments(
      nineUnvisibleCerts,
      { kind: 'all', country: 'all', state: 'all', days: 'all', qaScope: 'real_only' },
      NOW_MS,
    );

    expect(before.metrics.ratioLabel).toBe('0/9');
    expect(before.metrics.patientVisible).toBe(0);
    expect(before.metrics.total).toBe(9);
    expect(before.metrics.drafts).toBe(5);
    expect(before.metrics.pendingPipeline).toBe(3);
    expect(before.metrics.revoked).toBe(1);
    expect(before.metrics.byReason.draft_not_issued).toBe(5);
    expect(before.metrics.byReason.signature_unverified).toBe(2);
    expect(before.metrics.byReason.pdf_missing).toBe(1);
    expect(before.metrics.byReason.revoked_or_superseded).toBe(1);

    const emittedVerified = evaluateCertificateVisibility(
      makeCert({
        id: 'v1',
        cuir: 'CUIR-OK-1',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: RECENT_ISO,
        signed_pdf_url: `certificates/electronic/v1/${VALID_HASH}.pdf`,
      }),
    );

    expect(emittedVerified.steps).toEqual({
      emitted: true,
      signed: true,
      pdfGenerated: true,
      visibleToPatient: true,
      qrVerifiable: true,
    });
    expect(emittedVerified.exclusionReason).toBeNull();
    expect(emittedVerified.previewUrl).toBe('/api/admin/documents/certificate/v1/pdf');

    const after = filterAndSummarizeClinicalDocuments(
      [...nineUnvisibleCerts, emittedVerified],
      { kind: 'all', country: 'all', state: 'all', days: 'all', qaScope: 'real_only' },
      NOW_MS,
    );

    expect(after.metrics.ratioLabel).toBe('1/10');
    expect(after.metrics.patientVisible).toBe(1);
    expect(after.metrics.qrVerifiable).toBe(1);
  });

  it('evaluates prescriptions, Memed BR atestados, medical orders, and archives uniformly', () => {
    const visibleRx = evaluatePrescriptionVisibility({
      id: 'rx-1',
      doctor_id: 'doc-1',
      patient_id: 'pat-1',
      cuir: 'CUIR-RX-1',
      status: 'active',
      country_code: 'AR',
      vendor_name: null,
      vendor_id: null,
      signed_pdf_url: '/api/doctors/prescriptions/rx-1/pdf',
      pdf_storage_path: 'rx-1.pdf',
      pdf_sha256: VALID_HASH,
      signature_method: 'electronic_verified',
      blocked_reason: null,
      qr_code_content: 'https://autamedica.com/verify/CUIR-RX-1',
      pdf_issued_at: RECENT_ISO,
      created_at: RECENT_ISO,
    });
    expect(visibleRx.steps.visibleToPatient).toBe(true);
    expect(visibleRx.previewUrl).toBe('/api/admin/documents/prescription/rx-1/pdf');

    const pendingFarmalinkDraft = evaluatePrescriptionVisibility(
      {
        id: 'rx-2',
        doctor_id: 'doc-1',
        patient_id: 'pat-1',
        cuir: null,
        status: 'draft',
        country_code: 'AR',
        vendor_name: 'farmalink',
        vendor_id: null,
        signed_pdf_url: null,
        pdf_storage_path: null,
        pdf_sha256: null,
        signature_method: null,
        blocked_reason: null,
        qr_code_content: null,
        pdf_issued_at: null,
        created_at: RECENT_ISO,
      },
      { farmalinkAttemptState: 'reserved' },
    );
    expect(pendingFarmalinkDraft.exclusionReason).toBe('provider_pending_reconciliation');

    const pendingMemedAtestado = evaluateMemedDocumentVisibility({
      id: 'memed-row-1',
      doctor_id: 'doc-br',
      patient_id: 'pat-br',
      memed_id: 'MEMED-1',
      status: 'recorded_pending_signature_and_delivery',
      provider_data: { has_atestado: true, provider_reported_signed: false },
      digital_link_data: null,
      created_at: RECENT_ISO,
    });
    expect(pendingMemedAtestado.kind).toBe('certificate');
    expect(pendingMemedAtestado.exclusionReason).toBe('provider_pending_signature');

    const deliverableMemedAtestado = evaluateMemedDocumentVisibility({
      id: 'memed-row-2',
      doctor_id: 'doc-br',
      patient_id: 'pat-br',
      memed_id: 'MEMED-2',
      status: 'patient_delivery_enabled',
      provider_data: {
        has_atestado: true,
        provider_reported_signed: true,
        patient_delivery_eligible: true,
        cuir: 'BR-AT-2',
      },
      digital_link_data: {
        pdf_url: 'https://memed.com.br/doc/2.pdf',
        qr_code_content: 'https://memed.com.br/verify/2',
      },
      created_at: RECENT_ISO,
    });
    expect(deliverableMemedAtestado.steps.visibleToPatient).toBe(true);
    expect(deliverableMemedAtestado.steps.qrVerifiable).toBe(true);

    const signedOrder = evaluateMedicalOrderVisibility({
      id: 'ord-1',
      doctor_id: 'doc-1',
      patient_id: 'pat-1',
      cuir: 'CUIR-ORD-1',
      status: 'signed',
      study_type: 'laboratorio',
      signed_pdf_url: 'medical-orders/ord-1.pdf',
      pdf_storage_path: 'medical-orders/ord-1.pdf',
      pdf_sha256: VALID_HASH,
      signature_method: 'electronic_verified',
      signature_verified_at: RECENT_ISO,
      qr_code_content: 'https://autamedica.com/verify/CUIR-ORD-1',
      created_at: RECENT_ISO,
      country_code: 'AR',
    });
    expect(signedOrder.steps.visibleToPatient).toBe(true);
    expect(signedOrder.previewUrl).toBe('/api/admin/documents/medical_order/ord-1/pdf');

    const unlinkedArchive = evaluateArchiveVisibility(
      {
        id: 'arc-1',
        reference: 'ARC-1',
        doctor_id: 'doc-1',
        status: 'registered',
        document_date: '2026-12-20',
        registered_at: RECENT_ISO,
        pdf_sha256: VALID_HASH,
        signature_type: 'scanned_signature',
        issuer_snapshot: { jurisdiction: 'BR' },
      },
      false,
    );
    expect(unlinkedArchive.country).toBe('BR');
    expect(unlinkedArchive.exclusionReason).toBe('patient_link_missing');
  });

  it('separates QA traffic cleanly and keeps 1:1 bucket conservation under all filters', () => {
    expect(detectQaSignal({ email: 'doctor+qa@autamedica.com' })).toEqual({
      isQa: true,
      signal: 'qa_email',
    });
    expect(detectQaSignal({ refepsId: 'REFEPS-DEMO-01' })).toEqual({
      isQa: true,
      signal: 'demo_refeps',
    });
    expect(detectQaSignal({ cuir: 'CUIR-AR-2026-0091' })).toEqual({
      isQa: false,
      signal: null,
    });

    const realVisible = evaluateCertificateVisibility(
      makeCert({
        id: 'real-1',
        cuir: 'CUIR-REAL-1',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: RECENT_ISO,
        signed_pdf_url: `certificates/electronic/real-1/${VALID_HASH}.pdf`,
      }),
    );
    const qaDraft = evaluateCertificateVisibility(
      makeCert({
        id: 'qa-1',
        cuir: 'DEMO-CERT-1',
        status: 'draft',
      }),
      { isQa: true, qaSignal: 'demo_cuir' },
    );

    const docs = [realVisible, qaDraft];

    const realOnly = filterAndSummarizeClinicalDocuments(
      docs,
      { kind: 'all', country: 'all', state: 'all', days: 30, qaScope: 'real_only' },
      NOW_MS,
    );
    expect(realOnly.items).toHaveLength(1);
    expect(realOnly.metrics.ratioLabel).toBe('1/1');
    expect(realOnly.metrics.qaExcludedCount).toBe(1);

    const allDocs = filterAndSummarizeClinicalDocuments(
      docs,
      { kind: 'all', country: 'all', state: 'all', days: 30, qaScope: 'all', search: 'DEMO' },
      NOW_MS,
    );
    expect(allDocs.items).toHaveLength(1);
    expect(allDocs.items[0].id).toBe('qa-1');

    for (const scope of ['real_only', 'all', 'qa_only'] as const) {
      const res = filterAndSummarizeClinicalDocuments(
        docs,
        { kind: 'all', country: 'all', state: 'all', days: 'all', qaScope: scope },
        NOW_MS,
      );
      const { patientVisible, pendingPipeline, drafts, revoked, total } = res.metrics;
      expect(patientVisible + pendingPipeline + drafts + revoked).toBe(total);
      const reasonTotal = ALL_CLINICAL_EXCLUSION_REASONS.reduce(
        (sum, r) => sum + res.metrics.byReason[r],
        0,
      );
      expect(reasonTotal).toBe(pendingPipeline + drafts + revoked);
      for (const item of res.items) {
        expect(['visible', 'pending', 'draft', 'revoked']).toContain(
          classifyDocumentStateBucket(item),
        );
      }
    }
  });

  it('builds honest operational alerts without promising AR Farmalink emission or flagging QA docs', () => {
    const integrations: IntegrationObservabilityCard[] = [
      {
        provider: 'memed',
        country: 'BR',
        environment: 'homologation',
        health: 'degraded',
        credentialsConfigured: true,
        featureEnabled: true,
        effectiveActive: true,
        inCriticalDeliveryPath: true,
        arIssuancePromised: false,
        pendingQueueCount: 1,
        lastSuccessAt: null,
        lastErrorAt: STALE_ISO,
        lastErrorCode: 'MEMED_TIMEOUT',
        clinicalStatus: 'ready',
        ownerRole: 'platform_admin',
      },
      {
        provider: 'farmalink',
        country: 'AR',
        environment: 'not_configured',
        health: 'not_configured',
        credentialsConfigured: false,
        featureEnabled: false,
        effectiveActive: false,
        inCriticalDeliveryPath: false,
        arIssuancePromised: false,
        pendingQueueCount: 2,
        lastSuccessAt: null,
        lastErrorAt: null,
        lastErrorCode: null,
        clinicalStatus: 'ready',
        ownerRole: 'platform_admin',
      },
    ];

    const staleRealNoPdf = evaluateCertificateVisibility(
      makeCert({
        id: 'real-stale-nopdf',
        cuir: 'CUIR-STALE-1',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: STALE_ISO,
        signed_pdf_url: null,
        created_at: STALE_ISO,
      }),
    );

    const staleQaNoPdf = evaluateCertificateVisibility(
      makeCert({
        id: 'qa-stale-nopdf',
        cuir: 'DEMO-STALE-2',
        status: 'signed',
        signature_method: 'electronic_verified',
        signature_hash: VALID_HASH,
        signature_verified_at: STALE_ISO,
        signed_pdf_url: null,
        created_at: STALE_ISO,
      }),
      { isQa: true, qaSignal: 'demo_cuir' },
    );

    const alerts = buildDocumentOperationalAlerts({
      documents: [staleRealNoPdf, staleQaNoPdf],
      integrations,
      nowMs: NOW_MS,
      staleHours: 2,
    });

    const byCode = new Map(alerts.map((a) => [a.code, a]));
    expect(byCode.get('integration_unreachable')).toMatchObject({
      severity: 'critical',
      provider: 'memed',
    });
    expect(byCode.get('integration_unconfigured')).toMatchObject({
      severity: 'info',
      provider: 'farmalink',
    });
    expect(byCode.get('farmalink_queue_pending')).toMatchObject({
      severity: 'warning',
      count: 2,
    });
    expect(byCode.get('issued_without_pdf')).toMatchObject({
      severity: 'warning',
      count: 1,
    });
  });
});
