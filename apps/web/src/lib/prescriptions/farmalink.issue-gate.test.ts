import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import { FarmalinkClient, FarmalinkHttpError } from './farmalink.client';
import { claimFarmalinkIssue, recordFarmalinkIssue } from './farmalink.issue-gate';
import { __testables, issuePrescription } from './issue-prescription.service';
import * as pipeline from '../doctors/services/clinical-pdf-pipeline';
import * as integrity from './prescription-integrity';
import { rctaService } from './rcta.service';
import * as pdfService from './pdf-prescription.service';

const RX = 'bdbfd64b-4280-41b6-bb8c-630b09a0b9a5';
const USER = 'cac6f6b3-dc8a-4f4f-8833-45207e063f65';
const ATTEMPT = '55bb9df3-e203-42a7-bef4-8a0f9cfb53e2';
const CANONICAL_CUIR = '02680042020102000000000000000000000010101';
const HASH = 'a'.repeat(64);

const clinical = {
  enabled: true,
  supabase: {} as SupabaseClient,
  prescriptionId: RX,
  actorUserId: USER,
  clinicalData: { diagnosis: 'Control' },
  doctor: {
    id: 'a50aac2f-6090-428f-8377-b9613d5105bb',
    license_number: '123456',
    specialty: 'Clinica Medica',
    refeps_id: '54122333444',
    enrollment_entity: 'MN',
    enrollment_jurisdiction: 'C',
    professional_address: 'CABA',
  },
  doctorName: 'Dr. Medico Prueba',
  item: {
    generic_name: 'AMOXICILINA', quantity: 1, dosage: '500 MG',
    farmalink: { codProducto: '00123', codDroga: '00001' },
  },
  patient: {
    dni: '30123456', cuil: '27301234560', birth_date: '1990-01-01', gender: 'female',
    insurance_info: { farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' } },
  },
  patientName: 'Paciente Prueba',
  now: '2026-11-03T09:00:00.000Z',
  expiresAt: '2026-11-12T09:00:00.000Z',
};

function db(responses: Array<{data: unknown; error: unknown} | Error>) {
  const rpc = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) rpc.mockRejectedValueOnce(response);
    else rpc.mockResolvedValueOnce(response);
  }
  return { rpc } as unknown as SupabaseClient;
}

function setup() {
  primeRuntimeEnv({
    FARMALINK_ENABLED: 'true',
    FARMALINK_OAUTH_USERNAME: 'fake-user',
    FARMALINK_OAUTH_PASSWORD: 'fake-pass',
    FARMALINK_BASIC_USER: 'fake-client',
    FARMALINK_BASIC_PASSWORD: 'fake-pass',
    FARMALINK_ORG_ID: '182',
    FARMALINK_IP_ORIGIN: '8.8.8.8',
    FARMALINK_BASE_URL: 'https://synthetic.invalid',
    FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '12345678',
    FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
  });
}

describe('Farmalink once-only persistent issue guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  it('fails closed when the DB RPC is not available', async () => {
    const supabase = db([new Error('Missing RPC')]);
    expect(await claimFarmalinkIssue(supabase, RX, HASH, USER))
      .toMatchObject({ok:false, reason:'database_failure'});
  });

  it('rejects an existing/unknown attempt without transmitting alta again', async () => {
    setup();
    const supabase = db([{data:{claimed:false,attempt_id:ATTEMPT,state:'unknown'},error:null}]);
    const alta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);

    const result = await __testables.registerFarmalinkIfEnabled({...clinical,supabase});
    expect(result).toMatchObject({ok:false,error:{code:'farmalink_pending_reconciliation'}});
    expect(alta).not.toHaveBeenCalled();
    expect((supabase as unknown as {rpc:ReturnType<typeof vi.fn>}).rpc).toHaveBeenCalledTimes(1);
  });

  it('never contacts Farmalink when the RPC fails', async () => {
    setup();
    const supabase = db([{data:null,error:{message:'permission denied'}}]);
    const alta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    const result = await __testables.registerFarmalinkIfEnabled({...clinical,supabase});
    expect(result).toMatchObject({ok:false,error:{code:'farmalink_idempotency_unavailable'}});
    expect(alta).not.toHaveBeenCalled();
  });

  it('persists a confirmed number BEFORE completing the issue', async () => {
    setup();
    const supabase = db([
      {data:{claimed:true,attempt_id:ATTEMPT,state:'reserved'},error:null},
      {data:true,error:null},
    ]);
    const alta = vi.fn().mockResolvedValue({
      approved:true,nroRecElectronica:'9600000002991',
      responseCode:'00',raw:{},
    });
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);

    const result = await __testables.registerFarmalinkIfEnabled({...clinical,supabase});
    expect(result).toMatchObject({ok:true,registration:{vendorId:'9600000002991'}});
    const rpc = (supabase as unknown as {rpc:ReturnType<typeof vi.fn>}).rpc;
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[0][0]).toBe('claim_farmalink_issue');
    expect(rpc.mock.calls[1]).toEqual(['record_farmalink_issue',expect.objectContaining({
      p_state:'confirmed',p_vendor_id:'9600000002991',p_actor_user_id:USER,
    })]);
    expect(alta).toHaveBeenCalledOnce();
  });

  it('marks a timeout as unknown and does NOT automatically retry', async () => {
    setup();
    const supabase = db([
      {data:{claimed:true,attempt_id:ATTEMPT,state:'reserved'},error:null},
      {data:true,error:null},
    ]);
    const alta = vi.fn().mockRejectedValueOnce(Object.assign(new Error('timeout'), {name:'TimeoutError'}));
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    const result = await __testables.registerFarmalinkIfEnabled({...clinical,supabase});
    expect(result).toMatchObject({ok:false,error:{code:'farmalink_pending_reconciliation'}});
    expect(alta).toHaveBeenCalledTimes(1);
    const rpc = (supabase as unknown as {rpc:ReturnType<typeof vi.fn>}).rpc;
    expect(rpc.mock.calls[1]).toEqual(['record_farmalink_issue',expect.objectContaining({
      p_state:'unknown',p_vendor_id:null,
    })]);
  });

  it('keeps the claim blocked even if a vendor rejection is explicit', async () => {
    setup();
    const supabase = db([
      {data:{claimed:true,attempt_id:ATTEMPT,state:'reserved'},error:null},
      {data:true,error:null},
    ]);
    const alta = vi.fn().mockResolvedValue({
      approved:false,responseCode:'55',raw:{},
    });
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    const result = await __testables.registerFarmalinkIfEnabled({...clinical,supabase});
    expect(result).toMatchObject({ok:false,error:{code:'farmalink_rejected',responseCode:'55'}});
    expect((supabase as unknown as {rpc:ReturnType<typeof vi.fn>}).rpc.mock.calls[1][1])
      .toMatchObject({p_state:'rejected'});
    expect(alta).toHaveBeenCalledOnce();
  });

  it('does not accept a fake claim lacking the required UUID', async () => {
    const supabase = db([{data:{claimed:true,attempt_id:'invalid',state:'reserved'},error:null}]);
    expect(await claimFarmalinkIssue(supabase,RX,HASH,USER))
      .toMatchObject({ok:false,reason:'unexpected_result'});
  });

  it('fails closed if recording the outcome is rejected by the database', async () => {
    const supabase = db([{data:false,error:null}]);
    expect(await recordFarmalinkIssue(supabase,RX,ATTEMPT,USER,'confirmed','9600000002991','00'))
      .toBe(false);
  });
  it('rejects an inconsistent successful claim in a terminal state', async () => {
    const supabase = db([{data:{claimed:true,attempt_id:ATTEMPT,state:'confirmed'},error:null}]);
    expect(await claimFarmalinkIssue(supabase,RX,HASH,USER))
      .toMatchObject({ok:false,reason:'unexpected_result'});
  });

  it('keeps HTTP 504 unknown and blocks a subsequent invocation', async () => {
    setup();
    const supabase = db([
      {data:{claimed:true,attempt_id:ATTEMPT,state:'reserved'},error:null},
      {data:true,error:null},
      {data:{claimed:false,attempt_id:ATTEMPT,state:'unknown'},error:null},
    ]);
    const alta = vi.fn().mockRejectedValueOnce(new FarmalinkHttpError(504, null));
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    for (let i=0; i<2; i++) {
      expect(await __testables.registerFarmalinkIfEnabled({...clinical,supabase}))
        .toMatchObject({ok:false,error:{code:'farmalink_pending_reconciliation'}});
    }
    expect(alta).toHaveBeenCalledOnce();
    expect((supabase as unknown as {rpc:ReturnType<typeof vi.fn>}).rpc.mock.calls[1][1])
      .toMatchObject({p_state:'unknown'});
  });

  it('does not issue again after remote approval even when result persistence fails', async () => {
    setup();
    const supabase = db([
      {data:{claimed:true,attempt_id:ATTEMPT,state:'reserved'},error:null},
      new Error('database connection lost'),
      {data:{claimed:false,attempt_id:ATTEMPT,state:'reserved'},error:null},
    ]);
    const alta = vi.fn().mockResolvedValue({approved:true,nroRecElectronica:'9600000002991',responseCode:'00',raw:{}});
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    for (let i=0; i<2; i++) {
      expect(await __testables.registerFarmalinkIfEnabled({...clinical,supabase}))
        .toMatchObject({ok:false,error:{code:'farmalink_pending_reconciliation'}});
    }
    expect(alta).toHaveBeenCalledOnce();
  });

  it.each([
    {external_patient:{name:'Other Person',dni:'40000000'}},
    {items:[clinical.item,clinical.item]},
  ])('refuses unverified proxy patients or multiple medications without an alta', async (extra) => {
    setup();
    const supabase = db([]);
    const alta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({altaReceta:alta} as unknown as FarmalinkClient);
    expect(await __testables.registerFarmalinkIfEnabled({
      ...clinical,supabase,clinicalData:{...clinical.clinicalData,...extra},
    })).toMatchObject({ok:false,error:{code:'farmalink_mapping_failed'}});
    expect(alta).not.toHaveBeenCalled();
  });

  it('fails closed before Farmalink, PDF generation or upload when AR doctor lacks signature visual asset', async () => {
    setup();
    const supabase = db([]);
    const upload = vi.fn();
    Object.assign(supabase, {
      from: vi.fn((table: string) => {
        const rows: Record<string, unknown> = {
          doctors: { ...clinical.doctor, license_type: 'MN', care_country: 'AR' },
          prescriptions: {
            id: RX, doctor_id: clinical.doctor.id, patient_id: 'test-patient',
            status: 'draft', cuir: null, country_code: 'AR',
            clinical_data: { diagnosis: 'Control', items: [clinical.item] },
          },
          profiles: { sss_validation_status: 'valid' },
          patients: {
            ...clinical.patient, care_country: 'AR', user_id: 'test-patient-user',
            address: 'Fixture CABA',
          },
        };
        const chain = {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          not: vi.fn().mockReturnThis(),
          limit: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({ data: rows[table], error: null }),
          maybeSingle: vi.fn().mockResolvedValue({ data: rows[table], error: null }),
        };
        return chain;
      }),
      storage: { from: vi.fn().mockReturnValue({ upload }) },
    });
    const pdf = vi.spyOn(pdfService, 'generatePrescriptionPdf');
    const alta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv')
      .mockReturnValue({ altaReceta: alta } as unknown as FarmalinkClient);

    for (let i = 0; i < 2; i++) {
      expect(await issuePrescription(supabase, RX, USER))
        .toMatchObject({ ok: false, error: { code: 'missing_doctor_signature' } });
    }
    expect(alta).not.toHaveBeenCalled();
    expect(pdf).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect((supabase as unknown as {rpc: ReturnType<typeof vi.fn>}).rpc)
      .not.toHaveBeenCalled();
  });


  it.each(['00', undefined])('retains an ambiguous successful/missing functional code %s as unknown', async (responseCode) => {
    setup();
    const supabase = db([
      { data: { claimed: true, attempt_id: ATTEMPT, state: 'reserved' }, error: null },
      { data: true, error: null },
    ]);
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({
      altaReceta: vi.fn().mockResolvedValue({ approved: false, responseCode, raw: {} }),
    } as unknown as FarmalinkClient);
    expect(await __testables.registerFarmalinkIfEnabled({ ...clinical, supabase })).toMatchObject({
      ok: false,
      error: { code: 'farmalink_pending_reconciliation' },
    });
    expect((supabase as unknown as { rpc: ReturnType<typeof vi.fn> }).rpc.mock.calls[1][1]).toMatchObject({
      p_state: 'unknown',
    });
  });

  it.each(['PGRST205', '42P01'])('fails closed when flag is disabled and reservations cannot be inspected (%s)', async (code) => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { code } }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    expect(await __testables.registerFarmalinkIfEnabled({ ...clinical, supabase, enabled: false })).toMatchObject({
      ok: false,
      error: { code: 'farmalink_idempotency_unavailable' },
    });
  });

  it('does not replace a pending Farmalink attempt with internal issuance after disabling the flag', async () => {
    const supabase = {
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            maybeSingle: vi.fn().mockResolvedValue({ data: { prescription_id: RX }, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    expect(await __testables.registerFarmalinkIfEnabled({ ...clinical, supabase, enabled: false })).toMatchObject({
      ok: false,
      error: { code: 'farmalink_pending_reconciliation' },
    });
  });
});

describe('AR issuance never substitutes a local PDF for a failed Farmalink alta', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  function fixture(item: Record<string, unknown> = clinical.item) {
    setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(pipeline, 'loadDoctorVisualAssets').mockResolvedValue({});
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValue({
      cuir: CANONICAL_CUIR, registrationId: `AR-RCTA-${CANONICAL_CUIR}`, timestamp: clinical.now, evidenceHash: HASH,
    });
    const pdf = vi.spyOn(pdfService, 'generatePrescriptionPdf').mockResolvedValue({
      cuir: CANONICAL_CUIR,
      pdfBuffer: new Uint8Array(),
      pdfFilename: 'fixture.pdf',
      qrDataUrl: '',
      qrContent: `https://www.autamedica.com/verify/${CANONICAL_CUIR}`,
    });
    const finalize = vi.spyOn(integrity, 'finalizePrescriptionPdf').mockResolvedValue('committed');
    const rows: Record<string, unknown> = {
      doctors: { ...clinical.doctor, license_type: 'MN', care_country: 'AR' },
      prescriptions: {
        id: RX, doctor_id: clinical.doctor.id, patient_id: 'patient', status: 'draft',
        country_code: 'AR', clinical_data: { ...clinical.clinicalData, items: [item] },
      },
      profiles: { first_name: 'Medico', last_name: 'Prueba', sss_validation_status: 'valid' },
      patients: {
        ...clinical.patient, care_country: 'AR', address: 'Fixture',
        identity_status: 'verified_renaper', official_full_name: clinical.patientName,
      },
    };
    const from = (table: string) => {
      const single = async () => ({ data: rows[table] ?? null, error: null });
      const q = {
        select: () => q, eq: () => q, not: () => q, order: () => q, limit: () => q,
        single, maybeSingle: single,
      };
      return q;
    };
    const rpc = vi.fn(async (name: string, _args: unknown) => {
      if (name === 'license_evidence_status') return { data: 'verified', error: null };
      if (name === 'claim_farmalink_issue') {
        return { data: { claimed: true, attempt_id: ATTEMPT, state: 'reserved' }, error: null };
      }
      if (name === 'record_farmalink_issue') return { data: true, error: null };
      throw new Error('unexpected RPC');
    });
    const supabase = { from, rpc, storage: {} } as unknown as SupabaseClient;
    const issue = (flag?: string) => issuePrescription(supabase, RX, USER, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid', FARMALINK_ENABLED: flag,
    });
    return { issue, rpc, fetchMock, pdf, finalize };
  }

  it.each(['true', '1', ' YES ', 'sí', undefined])('surfaces missing configuration with flag %s', async flag => {
    const { issue, rpc, fetchMock, pdf, finalize } = fixture();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockImplementation(() => { throw new Error('missing'); });
    expect(await issue(flag)).toEqual({ ok: false, error: { code: 'farmalink_missing_config' } });
    expect(rpc).toHaveBeenCalledTimes(1); // license evidence only
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it('requires registration even if the client unexpectedly resolves to null', async () => {
    const { issue, pdf, finalize } = fixture();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue(null);
    expect(await issue('true')).toEqual({ ok: false, error: { code: 'farmalink_registration_required' } });
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it.each([undefined, { codProducto: '00123' }, { codProducto: '1-23', codDroga: '1' },
    { codProducto: '00123', codDroga: '00000' }])('rejects missing or invalid item codes %o before the claim', async farmalink => {
    const { issue, rpc, fetchMock, pdf, finalize } = fixture({ ...clinical.item, farmalink });
    primeRuntimeEnv({ FARMALINK_DEFAULT_PRODUCT_CODE: '123', FARMALINK_DEFAULT_DRUG_CODE: '1' });
    expect(await issue('true')).toEqual({ ok: false, error: { code: 'farmalink_codes_missing' } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it('fails closed with farmalink_codes_missing for AR catalog items even with ATC, AlfaBeta, brand, legacy metadata or global defaults', async () => {
    const { issue, rpc, fetchMock, pdf, finalize } = fixture({
      ...clinical.item,
      catalog_country: 'AR',
      catalog_item_id: 'DRG-AMOXICILINA',
      catalog_version: 'v1',
      generic_name: 'AMOXICILINA',
      dosage: '500 MG',
      presentation: 'Comprimidos',
      commercial_name: 'Amoxidal',
      atc_code: 'J01CA04',
      alfabeta_code: '12345',
      brand_name: 'Amoxidal',
      farmalink: { codProducto: '00123', codDroga: '00001' },
    });
    primeRuntimeEnv({ FARMALINK_DEFAULT_PRODUCT_CODE: '56800', FARMALINK_DEFAULT_DRUG_CODE: '01033' });
    expect(await issue('true')).toEqual({ ok: false, error: { code: 'farmalink_codes_missing' } });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it('propagates a non-code mapping failure without issuing locally', async () => {
    const { issue, fetchMock, pdf, finalize } = fixture({ ...clinical.item, quantity: 0 });
    expect(await issue('true')).toMatchObject({
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        details: expect.stringContaining('items.0.quantity'),
        missingFields: ['items.0.quantity'],
      },
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it.each([
    ['52', 'farmalink_rejected', 'rejected'],
    ['00', 'farmalink_pending_reconciliation', 'unknown'],
  ])('keeps %s without a receipt out of the PDF and commit paths', async (codigo, code, state) => {
    const { issue, rpc, fetchMock, pdf, finalize } = fixture();
    fetchMock.mockResolvedValueOnce(Response.json({ access_token: 'fixture' }))
      .mockResolvedValueOnce(Response.json({ altaRecetaElectRs: { respuesta: { codigo } } }));
    expect(await issue('true')).toMatchObject({ ok: false, error: { code } });
    expect(rpc).toHaveBeenCalledWith('record_farmalink_issue', expect.objectContaining({ p_state: state }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(pdf).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it('only finalizes a confirmed alta with the persisted Farmalink receipt and conserved CUIR 0268', async () => {
    const { issue, fetchMock, finalize } = fixture();
    fetchMock.mockResolvedValueOnce(Response.json({ access_token: 'fixture' }))
      .mockResolvedValueOnce(Response.json({
        altaRecetaElectRs: {
          respuesta: { codigo: '00' },
          recElectronica: {
            nroRecElectronica: '12345',
            cuir: '99990000020102000000000000000000000099999',
          },
        },
      }));
    const vendor = { vendorName: 'farmalink', vendorId: '12345' };
    expect(await issue('true')).toMatchObject({
      ok: true,
      data: {
        ...vendor,
        cuir: CANONICAL_CUIR,
        qrContent: `https://www.autamedica.com/verify/${CANONICAL_CUIR}`,
        farmalinkDispatchStatus: 'farmalink_confirmed',
      },
    });
    expect(finalize).toHaveBeenCalledWith(expect.anything(), expect.anything(),
      expect.objectContaining({ ...vendor, cuir: CANONICAL_CUIR, attemptId: ATTEMPT }));
  });

  it('allows explicitly local issuance when disabled without contacting Farmalink', async () => {
    const { issue, fetchMock } = fixture({ generic_name: 'Fixture' });
    expect(await issue('false')).toMatchObject({
      ok: true, data: { vendorName: 'autamedica_renapdis', farmalinkDispatchStatus: 'farmalink_disabled_local_issued' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
