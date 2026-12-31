import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isCanonicalCuir } from '@autamedica/prescriptions';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import { FarmalinkClient } from './farmalink.client';
import {
  FARMALINK_DEFAULT_IP_ORIGIN,
  buildFarmalinkAltaRecetaRequest,
  buildFarmalinkParticularAltaRecetaRequest,
} from './farmalink.mapper';
import { __testables, issuePrescription } from './issue-prescription.service';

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

  it('resolves particular sin cobertura credentials in production with codEntidad 7110, derived per-patient PAN, org 182 and default ipOrigin without FARMALINK_PARTICULAR_PAN', () => {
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
        FARMALINK_PARTICULAR_COD_ENTIDAD: '7110',
        FARMALINK_PARTICULAR_PLAN: 'No Posee',
      },
    });

    expect(mapInput.affiliate.coverageMode).toBe('particular');
    const request = buildFarmalinkParticularAltaRecetaRequest(mapInput);
    expect(Object.prototype.hasOwnProperty.call(request.altaRecetaElectRq, 'puntoEmisor')).toBe(false);
    expect(request.altaRecetaElectRq.infoCabeceraRq).toEqual({
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      ipOrigen: FARMALINK_DEFAULT_IP_ORIGIN,
      infoBrowser: 'AutaMedica',
    });
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 7110,
      pan: '27301234568',
      plan: 'No Posee',
    });
    expect(request.altaRecetaElectRq.recElectronica.afiliado.cuil).toBe(27301234568);
    expect(request.altaRecetaElectRq.recElectronica.medico.matricula).toMatchObject({
      tipo: 'MN',
      provincia: 'C',
      numero: 123456,
    });
  });

  it('prioritizes explicit patient credential over derived PAN in particular production mode', () => {
    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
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
      patient: {
        ...patient,
        insurance_info: { provider: 'Particular', credentialNumber: '20999888777' },
      },
      patientName: 'Maria Gonzalez',
      now: '2026-12-31T12:00:00.000Z',
      expiresAt: '2027-01-30T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_PARTICULAR_COD_ENTIDAD: '7110',
      },
    });

    const request = buildFarmalinkParticularAltaRecetaRequest(mapInput);
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 7110,
      pan: '20999888777',
      plan: 'NO POSEE',
    });
    expect(request.altaRecetaElectRq.recElectronica.afiliado.cuil).toBe(27301234568);
  });

  it('allows codEntidad 7110 from homologation env in production while deriving per-patient PAN instead of sharing homologation credential', () => {
    const mapInput = __testables.buildFarmalinkPrescriptionMapInput({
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
      patient: {
        ...patient,
        dni: '30123456',
        gender: 'male',
        cuil: '20-30123456-3',
      },
      patientName: 'Juan Gonzalez',
      now: '2026-12-31T12:00:00.000Z',
      expiresAt: '2027-01-30T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
        FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
      },
    });

    const request = buildFarmalinkParticularAltaRecetaRequest(mapInput);
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 7110,
      pan: '20301234563',
      plan: 'NO POSEE',
    });
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial.pan).not.toBe('20123456786');
  });

  it('fails closed before RPC or fetch with actionable patient error when particular patient lacks credential and valid sex', async () => {
    const rpc = vi.fn();
    const altaReceta = vi.fn();
    vi.spyOn(FarmalinkClient, 'fromEnv').mockReturnValue({ altaReceta } as unknown as FarmalinkClient);

    const result = await __testables.registerFarmalinkIfEnabled({
      enabled: true,
      supabase: { rpc } as unknown as SupabaseClient,
      prescriptionId: 'rx-particular-missing-sex',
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
      patient: {
        ...patient,
        gender: null,
      },
      patientName: 'Maria Gonzalez',
      now: '2026-12-31T12:00:00.000Z',
      expiresAt: '2027-01-30T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
        FARMALINK_PARTICULAR_COD_ENTIDAD: '7110',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        missingFields: ['affiliate.credential.pan'],
      },
    });
    if (!('error' in result)) {
      throw new Error('Expected Farmalink mapping failure');
    }
    const mappingError = result.error;
    if (!('message' in mappingError)) {
      throw new Error(`Expected farmalink_mapping_failed with message, got ${mappingError.code}`);
    }
    expect(mappingError.message).toContain('sexo registral (M o F)');
    expect(mappingError.message).toContain('credencial explícita');
    expect(mappingError.message).not.toContain('FARMALINK_PARTICULAR_PAN');
    expect(rpc).not.toHaveBeenCalled();
    expect(altaReceta).not.toHaveBeenCalled();
  });

  it('fails closed before RPC or fetch when no particular codEntidad is configured in production', async () => {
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
      now: '2026-12-31T12:00:00.000Z',
      expiresAt: '2027-01-30T12:00:00.000Z',
      runtimeEnv: {
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://servicios.farmalink.com.ar',
      },
    });

    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'farmalink_mapping_failed',
        missingFields: ['affiliate.credential.codEntidad'],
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

describe('issue #1530 patient address policy & Farmalink issuance without patient address', () => {
  const SYNTHETIC_PNG_BYTES = new Uint8Array(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAHgAAAAeCAIAAABoq03CAAAC4klEQVR4nO2Yz0syQRjHxzdB9FIXzfQf6Ba4BC0ruutuewk6BNUtIgi6FB36A7qFCN28aOwShHiQwkuoRWBkduqYgbc2guygF7OG8umwtLy4uhL0Tsk7n9PM+J3nGT7sD1YbACDKv+fPTx/gf4GKJgQVTQgqmhBUNCGoaEJ0ET0yMtKxoqoqwzAsyzIMs7+/ry8mk8lAIBAOh2dmZjRNM8J7e3sOh+Px8bFXNYTQ0dERz/M8z9vtdn2QyWRcLhf/ye7uLkLo+vpalmVBEKanpzVN67rrGxyQAUwMDw//Pc3lchzH1et1AKjX6xzHnZycFAoFQRCen58B4Pj4OBKJGPnZ2dmtrS1FUbpWs+hlTk5MTGiaBgCZTGZhYcEi+fvpL1oUxcvLS2NaKpUkSZJluVwuG4urq6sYYwBoNpuiKN7e3s7NzXWtZtHLnBwbG6tWqwCAMT4/P7dI/n76i/b5fK1Wy5i2Wi2fz+f3+19eXsx7Dw8PY7EYAAQCgdfXV3M1i17mpKqqXq93ZWXl7OzM4oQDwZdfhgBgs9ne39+7/prNZg8ODqamph4eHorF4pcqY4yNZ3S5XEYILS8v39zcBIPBzc3N7e3trx71d2F233G9SJJUKpWM6cXFhSzLoVDo6upKX2m320tLSwDw9vbGsqy+mMvlNjY2zNUsenUka7Wa0bdWq42OjvZKDgT9RefzeY7jGo0GfL4MT09P0+m0JEn60yOVSi0uLgJAsVhcW1vTdzWbzfHxcXM1i14dyaenJ7/ff3d3BwCVSmVycrJXciCwm69xjHEwGNTHHMdFo9H7+3tBEBwOB8Z4fX1dFEWEULVaZRjG7XZ7PJ54PI4QymazkUhE3+hyuTweT6VSMVfrdW/pjw59zLLszs5OIpGYn593Op1DQ0OKonzbXfwT2ID+TUoE+mVICCqaEFQ0IahoQlDRhKCiCUFFE4KKJgQVTQgqmhBUNCGoaEJQ0YSgognxAe6iy0k3B59dAAAAAElFTkSuQmCC',
      'base64',
    ),
  );
  const RX_ID = 'bdbfd64b-4280-41b6-bb8c-630b09a01530';
  const DOCTOR_USER_ID = 'cac6f6b3-dc8a-4f4f-8833-45207e061530';
  const PATIENT_USER_ID = 'fa99f6b3-dc8a-4f4f-8833-45207e061530';
  const DOCTOR_ID = 'a50aac2f-6090-428f-8377-b9613d511530';
  const PATIENT_ID = 'd9320a7d-2f02-4cc7-b73e-8d0a4d091530';
  const ATTEMPT_ID = '55bb9df3-e203-42a7-bef4-8a0f9cfb1530';

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetRuntimeEnvCache();
  });

  function buildIssuanceHarness(options: {
    patientRow: Record<string, unknown>;
    doctorOverrides?: Record<string, unknown>;
    clinicalDataOverrides?: Record<string, unknown>;
    privateIdentity?: Record<string, unknown> | null;
    dispatchRow?: Record<string, unknown> | null;
    farmalinkEnabled?: boolean;
  }) {
    const farmalinkEnabled = options.farmalinkEnabled ?? true;
    if (farmalinkEnabled) {
      primeRuntimeEnv({
        FARMALINK_ENABLED: 'true',
        FARMALINK_BASE_URL: 'https://synthetic.invalid',
        FARMALINK_OAUTH_USERNAME: 'synthetic-oid-user',
        FARMALINK_OAUTH_PASSWORD: 'synthetic-oid-password',
        FARMALINK_BASIC_USER: 'synthetic-oauth-client',
        FARMALINK_BASIC_PASSWORD: 'synthetic-oauth-secret',
        FARMALINK_ORG_ID: '182',
        FARMALINK_IP_ORIGIN: '198.51.100.10',
        FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
        FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      });
    } else {
      primeRuntimeEnv({ FARMALINK_ENABLED: 'false' });
    }

    let farmalinkAltaCalls = 0;
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.endsWith('/api/oauth/token/generate')) {
        return Response.json({ access_token: 'synthetic-token', expires_in: 3600 });
      }
      if (url.endsWith('/api/recetaElect/v3/altaReceta')) {
        farmalinkAltaCalls += 1;
        return Response.json({
          altaRecetaElectRs: {
            respuesta: { codigo: '00', descripcion: 'OK' },
            recElectronica: {
              nroRecElectronica: '9600000421530',
            },
          },
        });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    let uploadedPdf = new Uint8Array();
    const clinicalData = {
      diagnosis: 'Faringitis aguda sintetica',
      items: [
        {
          generic_name: 'AMOXICILINA',
          dosage: '500 MG',
          presentation: 'Comprimidos',
          quantity: 1,
          instructions: 'Tomar 1 cada 8 horas',
          farmalink: { codProducto: '00123', codDroga: '00001', generic: true },
        },
      ],
      ...options.clinicalDataOverrides,
    };

    const rows: Record<string, unknown> = {
      doctors: {
        id: DOCTOR_ID,
        care_country: 'AR',
        license_type: 'MN',
        license_number: '123456',
        specialty: 'Clinica Medica',
        refeps_id: '54122333444',
        enrollment_entity: 'MN',
        enrollment_jurisdiction: 'C',
        professional_address: 'Consultorio Ficticio 456, CABA',
        signature_image_url: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/signature.png`,
        stamp_image_url: `${DOCTOR_USER_ID}/signatures/${DOCTOR_ID}/stamp.png`,
        dni: '22333444',
        official_cuil: '20-22333444-5',
        official_birth_date: '1980-01-01',
        official_gender: 'male',
        ...options.doctorOverrides,
      },
      prescriptions: {
        id: RX_ID,
        doctor_id: DOCTOR_ID,
        patient_id: PATIENT_ID,
        status: 'draft',
        cuir: null,
        country_code: 'AR',
        clinical_data: clinicalData,
      },
      patients: options.patientRow,
      patient_private_identities: options.privateIdentity ?? null,
      pharmacy_dispatch_requests: options.dispatchRow ?? null,
    };

    const from = (table: string) => {
      const filters: Record<string, unknown> = {};
      const resolveRow = async () => {
        if (table === 'profiles') {
          if (filters.user_id === PATIENT_USER_ID) {
            return { data: { first_name: 'Maria', last_name: 'Gonzalez' }, error: null };
          }
          return {
            data: { first_name: 'Eduardo', last_name: 'Sintetico', sss_validation_status: 'valid' },
            error: null,
          };
        }
        return { data: rows[table] ?? null, error: null };
      };
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => {
          filters[col] = val;
          return q;
        },
        not: () => q,
        order: () => q,
        limit: () => q,
        single: resolveRow,
        maybeSingle: resolveRow,
      };
      return q;
    };

    const storage = {
      from: vi.fn((bucket: string) => {
        if (bucket === 'medical-documents') {
          return {
            download: vi.fn(async () => ({
              data: new Blob([SYNTHETIC_PNG_BYTES.buffer]),
              error: null,
            })),
          };
        }
        return {
          upload: vi.fn(async (_path: string, bytes: Uint8Array) => {
            uploadedPdf = Uint8Array.from(bytes);
            return { error: null };
          }),
          download: vi.fn(async () => ({
            data: new Blob([uploadedPdf.buffer]),
            error: null,
          })),
        };
      }),
    };

    const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
      if (name === 'license_evidence_status') return { data: 'verified', error: null };
      if (name === 'claim_renaper_identity_lookup') return { data: 0, error: null };
      if (name === 'claim_farmalink_issue') {
        return { data: { claimed: true, attempt_id: ATTEMPT_ID, state: 'reserved' }, error: null };
      }
      if (name === 'record_farmalink_issue') return { data: true, error: null };
      if (name === 'finalize_prescription_pdf') {
        const artifact = args.p_artifact as { path: string };
        return { data: artifact.path, error: null };
      }
      throw new Error(`unexpected_rpc:${name}`);
    });

    return {
      db: { from, rpc, storage } as unknown as SupabaseClient,
      getUploadedPdfText: () => Buffer.from(uploadedPdf).toString('latin1'),
      getFarmalinkAltaCalls: () => farmalinkAltaCalls,
    };
  }

  it('resolves patient address truthfully without failing when absent', () => {
    expect(
      __testables.resolvePatientAddressForPrescription({
        patientAddress: 'Av. Corrientes 1234, CABA',
        hasPrivateIdentity: false,
      }),
    ).toBe('Av. Corrientes 1234, CABA');
    expect(
      __testables.resolvePatientAddressForPrescription({
        patientAddress: null,
        hasPrivateIdentity: true,
      }),
    ).toBe('No declarado');
    expect(
      __testables.resolvePatientAddressForPrescription({
        patientAddress: null,
        hasPrivateIdentity: false,
        dispatch: { id: 'disp-1', pharmacy_id: 'farm-42', patient_phone: '+5491155550000' },
      }),
    ).toBe('Atención en mostrador de farmacia (identificador farm-42)');
    expect(
      __testables.resolvePatientAddressForPrescription({
        patientAddress: null,
        externalPatientAddress: '   ',
        hasPrivateIdentity: false,
        dispatch: null,
      }),
    ).toBeUndefined();
  });

  it('emits an AR Farmalink prescription with CUIR for a registered account patient without address and omits Domicilio on PDF', async () => {
    const harness = buildIssuanceHarness({
      patientRow: {
        user_id: PATIENT_USER_ID,
        care_country: 'AR',
        dni: '30123456',
        cuil: '27-30123456-8',
        address: null,
        birth_date: '1990-06-14',
        gender: 'female',
        identity_status: 'verified_renaper',
        official_full_name: 'Maria Gonzalez',
        official_cuil: '27301234568',
        official_birth_date: '1990-06-14',
        official_gender: 'F',
        puco_coverage_name: null,
        insurance_info: {
          farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' },
        },
      },
    });

    const result = await issuePrescription(harness.db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'true',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Expected issuance ok, got ${'error' in result ? result.error.code : 'unknown'}`);
    expect(harness.getFarmalinkAltaCalls()).toBe(1);
    expect(isCanonicalCuir(result.data.cuir, { requiredPlatformId: '0268' })).toBe(true);
    expect(result.data.vendorName).toBe('farmalink');
    expect(result.data.vendorId).toBe('9600000421530');
    expect(result.data.farmalinkDispatchStatus).toBe('farmalink_confirmed');

    const pdfText = harness.getUploadedPdfText();
    expect(pdfText).not.toContain('Domicilio:');
    expect(pdfText).toContain('Consultorio Ficticio 456, CABA');
  });

  it('emits an AR Farmalink prescription for a privateIdentity eventual patient without address and shows No declarado', async () => {
    const harness = buildIssuanceHarness({
      patientRow: {
        user_id: null,
        care_country: 'AR',
        dni: null,
        cuil: '27301234568',
        address: null,
        birth_date: null,
        gender: null,
        identity_status: 'verified_renaper',
        official_full_name: 'Maria Eventual',
        official_cuil: '27301234568',
        official_birth_date: '1990-06-14',
        official_gender: 'F',
        insurance_info: {
          farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' },
        },
      },
      privateIdentity: {
        full_name: 'Maria Eventual',
        document_type: 'DNI',
        document_number: '30123456',
        birth_date: '1990-06-14',
        gender: 'female',
        consent_at: '2026-12-30T20:00:00.000Z',
        consent_scope: 'prescription_issuance_and_delivery',
      },
    });

    const result = await issuePrescription(harness.db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'true',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Expected issuance ok, got ${'error' in result ? result.error.code : 'unknown'}`);
    expect(harness.getFarmalinkAltaCalls()).toBe(1);
    expect(harness.getUploadedPdfText()).toContain('Domicilio: No declarado');
  });

  it('emits an AR Farmalink prescription for a pharmacy dispatch guest without address using counter care location', async () => {
    const harness = buildIssuanceHarness({
      patientRow: {
        user_id: null,
        care_country: 'AR',
        dni: '30123456',
        cuil: '27301234568',
        address: null,
        birth_date: '1990-06-14',
        gender: 'female',
        identity_status: 'verified_renaper',
        official_full_name: 'Paciente Mostrador',
        official_cuil: '27301234568',
        official_birth_date: '1990-06-14',
        official_gender: 'F',
        insurance_info: {
          farmalink: { codEntidad: 7110, pan: '20123456786', plan: 'NO POSEE' },
        },
      },
      dispatchRow: {
        id: 'disp-1530',
        pharmacy_id: 'farmacia-centro-01',
        kiosk_id: null,
        patient_dni: '30123456',
        patient_phone: '+5491155551530',
        patient_gender_code: 'F',
        identity_status: 'verified_renaper',
        official_full_name: 'Paciente Mostrador',
        official_cuil: '27301234568',
        official_birth_date: '1990-06-14',
        official_gender: 'F',
      },
    });

    const result = await issuePrescription(harness.db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'true',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Expected issuance ok, got ${'error' in result ? result.error.code : 'unknown'}`);
    expect(harness.getFarmalinkAltaCalls()).toBe(1);
    const pdfText = harness.getUploadedPdfText();
    expect(pdfText).toContain('Atención en mostrador de farmacia');
    expect(pdfText).toContain('farmacia-centro-01');
  });

  it('emits an AR local prescription for an external patient without address and omits Domicilio on PDF', async () => {
    const harness = buildIssuanceHarness({
      farmalinkEnabled: false,
      patientRow: {
        user_id: null,
        care_country: 'AR',
        dni: '30123456',
        cuil: null,
        address: null,
        birth_date: '1990-06-14',
        gender: 'female',
        identity_status: 'unverified',
        insurance_info: null,
      },
      clinicalDataOverrides: {
        external_patient: {
          name: 'Paciente Externo Sin Domicilio',
          dni: '30123456',
          birth_date: '1990-06-14',
          gender: 'female',
        },
      },
    });

    const result = await issuePrescription(harness.db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'false',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(`Expected issuance ok, got ${'error' in result ? result.error.code : 'unknown'}`);
    expect(isCanonicalCuir(result.data.cuir, { requiredPlatformId: '0268' })).toBe(true);
    const pdfText = harness.getUploadedPdfText();
    expect(pdfText).not.toContain('Domicilio:');
    expect(pdfText).toContain('Paciente Externo Sin Domicilio');
  });

  it('still blocks issuance when the doctor professional_address is missing', async () => {
    const harness = buildIssuanceHarness({
      doctorOverrides: { professional_address: '   ' },
      patientRow: {
        user_id: PATIENT_USER_ID,
        care_country: 'AR',
        dni: '30123456',
        address: null,
      },
    });

    const result = await issuePrescription(harness.db, RX_ID, DOCTOR_USER_ID, {
      PUBLIC_SUPABASE_URL: 'https://synthetic.invalid',
      FARMALINK_ENABLED: 'true',
    });

    expect(result).toEqual({ ok: false, error: { code: 'missing_professional_address' } });
    expect(harness.getFarmalinkAltaCalls()).toBe(0);
  });
});
