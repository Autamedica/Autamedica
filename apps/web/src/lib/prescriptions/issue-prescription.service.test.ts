import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import { FarmalinkClient } from './farmalink.client';
import {
  buildFarmalinkAltaRecetaRequest,
  buildFarmalinkParticularAltaRecetaRequest,
} from './farmalink.mapper';
import { __testables } from './issue-prescription.service';

const doctor = {
  id: 'doctor-1',
  license_number: '123456',
  specialty: 'Clinica Medica',
  refeps_id: '54122333444',
  enrollment_entity: 'MN',
  enrollment_jurisdiction: 'C',
  professional_address: 'Av. Santa Fe 1500, CABA',
};

const patient = {
  dni: '30123456',
  cuil: '27-30123456-8',
  address: 'Av. Corrientes 1234, CABA',
  birth_date: '1990-06-14',
  gender: 'female',
  insurance_info: null,
};

const item = {
  farmalink: { codProducto: '123', codDroga: '1' },
  generic_name: 'AMOXICILINA',
  commercial_name: 'Amoxidal',
  dosage: '500 MG',
  presentation: 'Comprimidos',
  quantity: 1,
  instructions: 'Tomar segun indicacion medica',
};

describe('issuePrescription Farmalink wiring', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  it('builds a homologation AltaReceta payload from runtime env and prescription data', () => {
    primeRuntimeEnv({
      FARMALINK_ORG_ID: '182',
      FARMALINK_IP_ORIGIN: '8.8.8.8',
      FARMALINK_PUNTO_EMISOR_ID: '10000',
      FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
      FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
      FARMALINK_HOMOLOGATION_PLAN: 'NO POSEE',
      FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
    });

    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'Cefalea' },
      doctor,
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-05-18T12:00:00.000Z',
      expiresAt: '2026-06-17T12:00:00.000Z',
    });
    const request = buildFarmalinkAltaRecetaRequest(mapInput);

    expect(request.altaRecetaElectRq.infoCabeceraRq).toEqual({
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      ipOrigen: '8.8.8.8',
      infoBrowser: 'AutaMedica',
    });
    expect(Object.prototype.hasOwnProperty.call(request.altaRecetaElectRq, 'puntoEmisor')).toBe(false);
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 7110,
      pan: '20123456786',
      plan: 'NO POSEE',
    });
    expect(request.altaRecetaElectRq.recElectronica.detalleRecElectronica.item[0])
      .toMatchObject({
        codProducto: '00123',
        codDroga: '00001',
        textoGenerico: 'AMOXICILINA 500 MG Comprimidos',
      });
  });

  it('maps a legacy single item and credential without overriding the server organization', () => {
    primeRuntimeEnv({
      FARMALINK_ORG_ID: '182',
      FARMALINK_IP_ORIGIN: '8.8.8.8',
      FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
      FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
      FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
    });

    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: {
        diagnosis: 'Control',
        farmalink: {
          // An old client-provided organization must not override the vendor-assigned ID.
          organization: { id: '100' },
          credential: { codEntidad: 7110, pan: '87654321', plan: 'TEST' },
          item: { productCode: '999', drugCode: '888', genericText: 'IBUPROFENO 400 MG' },
        },
      },
      doctor,
      doctorName: 'Dr. Eduardo Marques',
      item: { ...item, farmalink: undefined, generic_name: 'IBUPROFENO', dosage: '400 MG' },
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-05-18T12:00:00.000Z',
      expiresAt: '2026-06-17T12:00:00.000Z',
    });
    const request = buildFarmalinkAltaRecetaRequest(mapInput);

    expect(request.altaRecetaElectRq.infoCabeceraRq.idOrganizacion).toBe('182');
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial.pan).toBe('87654321');
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial.plan).toBe('TEST');
    expect(request.altaRecetaElectRq.recElectronica.detalleRecElectronica.item[0])
      .toMatchObject({
        codProducto: '00999',
        codDroga: '00888',
        textoGenerico: 'IBUPROFENO 400 MG',
      });
  });

  it('falls back to doctor DB identity columns when FARMALINK_PRESCRIBER_* env vars are unset', () => {
    primeRuntimeEnv({
      FARMALINK_ORG_ID: '182',
      FARMALINK_IP_ORIGIN: '8.8.8.8',
      FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
      FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
    });

    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'Hipertension esencial' },
      doctor: {
        ...doctor,
        dni: '22333444',
        official_cuil: '20-22333444-5',
        official_birth_date: '1979-03-15',
        official_gender: 'male',
      },
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-05-18T12:00:00.000Z',
      expiresAt: '2026-06-17T12:00:00.000Z',
    });

    expect(mapInput.prescriber).toMatchObject({
      documentNumber: '22333444',
      cuil: '20-22333444-5',
      birthDate: '1979-03-15',
      sex: 'male',
    });
  });

  it('never leaks Brazil Memed onboarding columns (memed_birth_date) into the AR Farmalink mapper', () => {
    primeRuntimeEnv({
      FARMALINK_ORG_ID: '182',
      FARMALINK_IP_ORIGIN: '8.8.8.8',
      FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
      FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
    });

    const doctorWithLeakedMemedField = {
      ...doctor,
      dni: '22333444',
      official_birth_date: null,
      memed_birth_date: '1994-10-09',
    };
    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'Hipertension esencial' },
      doctor: doctorWithLeakedMemedField as typeof doctor,
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-05-18T12:00:00.000Z',
      expiresAt: '2026-06-17T12:00:00.000Z',
    });

    expect(mapInput.prescriber.birthDate).toBe('');
    const serviceSource = readFileSync(
      resolve(__dirname, './issue-prescription.service.ts'),
      'utf-8',
    );
    expect(serviceSource).not.toContain('memed_birth_date');
  });

  it('resolves particular sin cobertura credentials from runtimeEnv and normalizes CABA jurisdiction', () => {
    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'Control particular' },
      doctor: {
        ...doctor,
        license_type: 'MN',
        enrollment_entity: 'Ministerio de Salud',
        enrollment_jurisdiction: 'CABA',
        dni: '22333444',
        official_birth_date: '1980-01-01',
      },
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient: {
        ...patient,
        insurance_info: { provider: 'Particular', plan: 'Sin cobertura' },
      },
      patientName: 'Maria Gonzalez',
      now: '2026-12-28T12:00:00.000Z',
      expiresAt: '2027-01-27T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PARTICULAR_COD_ENTIDAD: '9901',
        FARMALINK_PARTICULAR_PAN: '99001234567',
        FARMALINK_PARTICULAR_PLAN: 'No Posee',
      },
    });

    expect(mapInput.affiliate.coverageMode).toBe('particular');
    const request = buildFarmalinkParticularAltaRecetaRequest(mapInput);
    expect(Object.prototype.hasOwnProperty.call(request.altaRecetaElectRq, 'puntoEmisor')).toBe(false);
    expect(request.altaRecetaElectRq.infoCabeceraRq.idOrganizacion).toBe('182');
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 9901,
      pan: '99001234567',
      plan: 'No Posee',
    });
    expect(request.altaRecetaElectRq.recElectronica.medico.matricula).toMatchObject({
      tipo: 'MN',
      provincia: 'C',
      numero: 123456,
    });
  });

  it('does not inherit homologation codEntidad/PAN on production host and fails closed before RPC or fetch', async () => {
    const rpc = vi.fn();
    const altaReceta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({ altaReceta } as unknown as FarmalinkClient);

    const result = await __testables.registerFarmalinkIfEnabled({
      enabled: true,
      supabase: { rpc } as unknown as SupabaseClient,
      prescriptionId: 'rx-particular-prod-guard',
      actorUserId: 'user-1',
      clinicalData: { diagnosis: 'Control particular' },
      doctor: {
        ...doctor,
        license_type: 'MN',
        enrollment_jurisdiction: 'CABA',
        dni: '22333444',
        official_birth_date: '1980-01-01',
      },
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-12-28T12:00:00.000Z',
      expiresAt: '2027-01-27T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
        FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        missingFields: ['affiliate.credential.codEntidad', 'affiliate.credential.pan'],
      },
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(altaReceta).not.toHaveBeenCalled();
  });

  it('does not borrow particular credentials for an obra social patient lacking entity/PAN', () => {
    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'Control obra social' },
      doctor: {
        ...doctor,
        license_type: 'MN',
        enrollment_jurisdiction: 'CABA',
        dni: '22333444',
        official_birth_date: '1980-01-01',
      },
      doctorName: 'Dr. Eduardo Marques',
      item,
      patient: {
        ...patient,
        insurance_info: { provider: 'OSDE', plan: '210' },
      },
      patientName: 'Maria Gonzalez',
      now: '2026-12-28T12:00:00.000Z',
      expiresAt: '2027-01-27T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PARTICULAR_COD_ENTIDAD: '9901',
        FARMALINK_PARTICULAR_PAN: '99001234567',
      },
    });

    expect(mapInput.affiliate.coverageMode).toBe('obra_social');
    expect(mapInput.affiliate.credential).toEqual({
      codEntidad: Number.NaN,
      pan: '',
      plan: '210',
    });
    expect(() => buildFarmalinkAltaRecetaRequest(mapInput)).toThrow(
      'FARMALINK_PARTICULAR_COD_ENTIDAD',
    );
  });
});

describe('Farmalink branded PDF contract', () => {
  it('blocks brand mode N if there is no real commercial name to display', () => {
    expect(() => __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'TEST' },
      doctor,
      doctorName: 'Dr. Test Prescriber',
      item: { ...item, commercial_name: undefined, farmalink: { generic: false } },
      patient,
      patientName: 'Test Patient',
      now: '2026-11-03T12:00:00.000Z',
      expiresAt: '2026-11-19T12:00:00.000Z',
    })).toThrow('items.0.commercialName');
  });

  it('preserves explicitly selected generic S even when a brand is available', () => {
    const mapped = __testables.buildFarmalinkPrescriptionMapInput({
      clinicalData: { diagnosis: 'TEST' },
      doctor,
      doctorName: 'Dr. Test Prescriber',
      item: { ...item, farmalink: { ...item.farmalink, generic: true } },
      patient,
      patientName: 'Test Patient',
      now: '2026-11-03T12:00:00.000Z',
      expiresAt: '2026-11-19T12:00:00.000Z',
    });
    expect(mapped.items[0]?.generic).toBe(true);
  });
});

describe('Farmalink AR presentation lookup', () => {
  const ref = {
    catalog_country: 'AR',
    catalog_item_id: 'farmalink:00246',
    catalog_version: '2026.12-AR',
    farmalink_cod_producto: '00246',
    generic_name: 'FIXTURE',
    dosage: '500 MG',
    presentation: 'Comprimidos',
  };
  const dbRow = {
    cod_producto: '00246',
    cod_droga: '07804',
    principio_activo: 'FIXTURE',
    marca: null as string | null,
    presentacion: 'Comprimidos',
    laboratorio: 'LAB FIXTURE',
    estado_match: 'matched',
    fuente: 'farmalink_ar_master',
    catalog_version: '2026.12-AR',
  };

  function createPresentationDb(
    rows: Array<typeof dbRow>,
    options: { error?: { message: string } | null } = {},
  ): SupabaseClient {
    return {
      from(table: string) {
        if (table !== 'farmalink_ar_presentations') {
          throw new Error(`Unexpected table ${table}`);
        }
        const filters: Array<{ column: string; value: unknown }> = [];
        const query = {
          select() {
            return query;
          },
          eq(column: string, value: unknown) {
            filters.push({ column, value });
            return query;
          },
          limit(max: number) {
            const matched = rows
              .filter((entry) =>
                filters.every((filter) => entry[filter.column as keyof typeof dbRow] === filter.value),
              )
              .slice(0, max);
            return Promise.resolve({
              data: options.error ? null : matched,
              error: options.error ?? null,
            });
          },
          async maybeSingle() {
            if (options.error) return { data: null, error: options.error };
            const matched = rows.filter((entry) =>
              filters.every((filter) => entry[filter.column as keyof typeof dbRow] === filter.value),
            );
            return { data: matched[0] ?? null, error: null };
          },
        };
        return query;
      },
    } as unknown as SupabaseClient;
  }

  it('resolves exact codProducto and codDroga from private farmalink_ar_presentations preserving leading zeroes', async () => {
    const supabase = createPresentationDb([dbRow]);
    await expect(__testables.resolveFarmalinkArCodes(supabase, ref, undefined)).resolves.toEqual({
      productCode: '00246',
      drugCode: '07804',
    });
  });

  it('resolves an explicit codProducto without codDroga via the server Supabase client', async () => {
    const supabase = createPresentationDb([dbRow]);
    await expect(
      __testables.resolveFarmalinkArCodes(supabase, { generic_name: 'FIXTURE' }, { codProducto: '246' }),
    ).resolves.toEqual({
      productCode: '00246',
      drugCode: '07804',
    });
  });

  it('resolves an AR catalog selection without explicit codProducto only when a single exact row exists', async () => {
    const supabase = createPresentationDb([dbRow]);
    const catalogOnlyItem = {
      catalog_country: 'AR',
      catalog_item_id: 'DRG-FIXTURE',
      catalog_version: '2026.12-AR',
      generic_name: 'FIXTURE',
      dosage: '500 MG',
      presentation: 'Comprimidos',
    };
    await expect(__testables.resolveFarmalinkArCodes(supabase, catalogOnlyItem, undefined)).resolves.toEqual({
      productCode: '00246',
      drugCode: '07804',
    });
  });

  it('fails closed when private table is empty or DB query fails without inferring from ATC, AlfaBeta, brands or env defaults', async () => {
    primeRuntimeEnv({
      FARMALINK_DEFAULT_PRODUCT_CODE: '56800',
      FARMALINK_DEFAULT_DRUG_CODE: '01033',
    });
    const emptyDb = createPresentationDb([]);
    const errorDb = createPresentationDb([dbRow], { error: { message: 'permission denied' } });
    const arCatalogItem = {
      ...ref,
      generic_name: 'AMOXICILINA',
      commercial_name: 'Amoxidal',
      atc_code: 'J01CA04',
      alfabeta_code: '12345',
      brand_name: 'Amoxidal',
    };
    const nonCodeMetadata = {
      atcCode: 'J01CA04',
      alfabetaCode: '12345',
      brandName: 'Amoxidal',
      commercialName: 'Amoxidal',
    };
    const arCatalogItemWithMetadata = {
      ...arCatalogItem,
      farmalink: nonCodeMetadata,
    };
    try {
      await expect(
        __testables.resolveFarmalinkArCodes(emptyDb, arCatalogItem, nonCodeMetadata),
      ).rejects.toThrow('items.0.farmalinkCodes');
      await expect(
        __testables.resolveFarmalinkArCodes(errorDb, ref, undefined),
      ).rejects.toThrow('items.0.farmalinkCodes');
      expect(() =>
        __testables.buildFarmalinkPrescriptionMapInput({
          clinicalData: { diagnosis: 'Control' },
          doctor,
          doctorName: 'Dr. Test Prescriber',
          item: arCatalogItemWithMetadata,
          patient,
          patientName: 'Test Patient',
          now: '2026-12-29T12:00:00.000Z',
          expiresAt: '2027-01-28T12:00:00.000Z',
        }),
      ).toThrow('items.0.farmalinkCodes');
    } finally {
      resetRuntimeEnvCache();
    }
  });

  it.each([
    { catalog_country: 'BR' },
    { catalog_version: 'v2' },
    { free_text_exception: true },
    { generic_name: 'Other' },
    { presentation: 'Other' },
    { commercial_name: 'Other' },
  ])('does not infer Farmalink codes for mismatched or free-text item %o', async (change) => {
    const supabase = createPresentationDb([dbRow]);
    await expect(
      __testables.resolveFarmalinkArCodes(supabase, { ...ref, ...change }, undefined),
    ).rejects.toThrow();
  });

  it('rejects ambiguous matches, null catalog_item_id without codProducto, and partial pairs', async () => {
    const ambiguousDb = createPresentationDb([
      dbRow,
      { ...dbRow, cod_producto: '00247', cod_droga: '07805' },
    ]);
    const catalogOnlyItem = {
      catalog_country: 'AR',
      catalog_item_id: 'DRG-FIXTURE',
      catalog_version: '2026.12-AR',
      generic_name: 'FIXTURE',
      presentation: 'Comprimidos',
    };
    await expect(
      __testables.resolveFarmalinkArCodes(ambiguousDb, catalogOnlyItem, undefined),
    ).rejects.toThrow('items.0.farmalinkCodes');
    await expect(
      __testables.resolveFarmalinkArCodes(
        createPresentationDb([dbRow]),
        { ...catalogOnlyItem, catalog_item_id: null },
        undefined,
      ),
    ).rejects.toThrow('items.0.farmalinkCodes');
    await expect(
      __testables.resolveFarmalinkArCodes(createPresentationDb([dbRow]), {}, { codDroga: '1' }),
    ).rejects.toThrow('items.0.farmalinkCodes');
    await expect(
      __testables.resolveFarmalinkArCodes(createPresentationDb([]), ref, item.farmalink),
    ).rejects.toThrow('items.0.farmalinkCodes');
  });

  it('blocks registerFarmalinkIfEnabled with farmalink_codes_missing before RPC or fetch when no private table match exists', async () => {
    const rpc = vi.fn();
    const altaReceta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({ altaReceta } as unknown as FarmalinkClient);
    const supabase = {
      rpc,
      from: createPresentationDb([]).from,
    } as unknown as SupabaseClient;

    const result = await __testables.registerFarmalinkIfEnabled({
      enabled: true,
      supabase,
      prescriptionId: 'rx-ar-missing-row',
      actorUserId: 'user-1',
      clinicalData: { diagnosis: 'Control' },
      doctor: {
        ...doctor,
        license_type: 'MN',
        enrollment_jurisdiction: 'CABA',
        dni: '22333444',
        official_birth_date: '1980-01-01',
      },
      doctorName: 'Dr. Eduardo Marques',
      item: ref,
      patient,
      patientName: 'Maria Gonzalez',
      now: '2026-12-30T12:00:00.000Z',
      expiresAt: '2027-01-29T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PARTICULAR_COD_ENTIDAD: '9901',
        FARMALINK_PARTICULAR_PAN: '99001234567',
      },
    });

    expect(result).toEqual({ ok: false, error: { code: 'farmalink_codes_missing' } });
    expect(rpc).not.toHaveBeenCalled();
    expect(altaReceta).not.toHaveBeenCalled();
  });

  it('distinguishes local-only AR issuance from unrelated jurisdictions', () => {
    expect(__testables.resolveFarmalinkDispatchState('AR', undefined)).toEqual({
      status: 'farmalink_disabled_local_issued', note: expect.stringContaining('no se envió'),
    });
    expect(__testables.resolveFarmalinkDispatchState('BR', undefined)).toEqual({ status: 'not_applicable' });
  });
});

describe('issuePrescription prescriber validation gate', () => {
  it('allows nationally validated and explicitly exempt prescribers', () => {
    expect(__testables.canIssueWithPrescriberValidationStatus('valid')).toBe(true);
    expect(__testables.canIssueWithPrescriberValidationStatus('exempt')).toBe(true);
  });

  it('blocks issuance while the prescriber validation is unresolved', () => {
    expect(__testables.canIssueWithPrescriberValidationStatus('pending')).toBe(false);
    expect(__testables.canIssueWithPrescriberValidationStatus('pending_review')).toBe(false);
    expect(__testables.canIssueWithPrescriberValidationStatus('rejected')).toBe(false);
    expect(__testables.canIssueWithPrescriberValidationStatus(null)).toBe(false);
  });
});

describe('doctor-scoped private patient identity resolution', () => {
  it('supplies a private Brazilian CPF and demographics to the issuance engine', () => {
    const resolved = __testables.resolvePrivatePatientIdentityFields({
      cpf: null,
      dni: null,
      birth_date: null,
      gender: null,
    }, {
      full_name: 'Synthetic Eventual Patient',
      document_type: 'CPF',
      document_number: '52998224725',
      birth_date: '1990-04-12',
      gender: 'female',
      consent_at: '2026-11-20T00:00:00.000Z',
      consent_scope: 'prescription_issuance_and_delivery',
    });
    expect(resolved).toEqual({
      cpf: '52998224725',
      dni: null,
      birth_date: '1990-04-12',
      gender: 'female',
    });
  });

  it('supplies a private Argentine DNI without changing unrelated chart fields', () => {
    const resolved = __testables.resolvePrivatePatientIdentityFields({
      cpf: null,
      dni: null,
      birth_date: null,
      gender: null,
    }, {
      full_name: 'Synthetic Eventual Patient',
      document_type: 'DNI',
      document_number: '30123456',
      birth_date: '1990-04-12',
      gender: 'female',
      consent_at: '2026-11-20T00:00:00.000Z',
      consent_scope: 'prescription_issuance_and_delivery',
    });
    expect(resolved).toEqual({
      cpf: null,
      dni: '30123456',
      birth_date: '1990-04-12',
      gender: 'female',
    });
  });

  it('preserves the existing registered-patient fields when no doctor-scoped identity exists', () => {
    expect(__testables.resolvePrivatePatientIdentityFields({
      cpf: '52998224725',
      dni: '30123456',
      birth_date: '1987-01-02',
      gender: 'male',
    }, null)).toEqual({
      cpf: '52998224725',
      dni: '30123456',
      birth_date: '1987-01-02',
      gender: 'male',
    });
  });
});
