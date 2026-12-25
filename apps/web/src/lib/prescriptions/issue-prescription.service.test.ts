import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import { buildFarmalinkAltaRecetaRequest } from './farmalink.mapper';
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
  generic_name: 'AMOXICILINA',
  commercial_name: 'Amoxidal',
  dosage: '500 MG',
  presentation: 'Comprimidos',
  quantity: 1,
  instructions: 'Tomar segun indicacion medica',
};

describe('issuePrescription Farmalink wiring', () => {
  afterEach(() => {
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
      FARMALINK_DEFAULT_PRODUCT_CODE: '123',
      FARMALINK_DEFAULT_DRUG_CODE: '1',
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

  it('lets clinical Farmalink metadata override generic env defaults', () => {
    primeRuntimeEnv({
      FARMALINK_ORG_ID: '182',
      FARMALINK_IP_ORIGIN: '8.8.8.8',
      FARMALINK_HOMOLOGATION_COD_ENTIDAD: '7110',
      FARMALINK_HOMOLOGATION_CREDENCIAL: '20123456786',
      FARMALINK_PRESCRIBER_BIRTH_DATE: '1980-01-01',
      FARMALINK_PRESCRIBER_DOCUMENT_NUMBER: '22333444',
      FARMALINK_DEFAULT_PRODUCT_CODE: '123',
      FARMALINK_DEFAULT_DRUG_CODE: '1',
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
      item,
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
      FARMALINK_DEFAULT_PRODUCT_CODE: '123',
      FARMALINK_DEFAULT_DRUG_CODE: '1',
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
      FARMALINK_DEFAULT_PRODUCT_CODE: '123',
      FARMALINK_DEFAULT_DRUG_CODE: '1',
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
      item: { ...item, farmalink: { generic: true } },
      patient,
      patientName: 'Test Patient',
      now: '2026-11-03T12:00:00.000Z',
      expiresAt: '2026-11-19T12:00:00.000Z',
    });
    expect(mapped.items[0]?.generic).toBe(true);
  });
});

describe('prescription jurisdiction routing', () => {
  it('keeps Farmalink registration exclusive to Argentina when enabled and permits fallback when off', () => {
    expect(__testables.shouldRegisterFarmalink('AR')).toBe(true);
    expect(__testables.shouldRegisterFarmalink('AR', false)).toBe(false);
    expect(__testables.shouldRegisterFarmalink('BR')).toBe(false);
    expect(__testables.farmalinkRegistrationRequired('BR', undefined)).toBe(false);
    expect(__testables.farmalinkRegistrationRequired('AR', undefined)).toBe(false);
    expect(__testables.farmalinkRegistrationRequired('AR', {
      vendorName: 'farmalink',
      vendorId: '12345',
      affiliateCuil: '27-30123456-8',
      affiliateCredential: { pan: '20123456786', plan: 'NO POSEE', codEntidad: 7110 },
      externalPrescription: undefined,
      genericMode: 'S',
      result: {} as never,
    })).toBe(false);
  });

  it('reports honest Farmalink dispatch status without faking confirmation when production credentials are pending', () => {
    const pendingDisabled = __testables.resolveFarmalinkDispatchState({
      country: 'AR',
      farmalinkEnabled: false,
      externalRegistration: undefined,
      runtimeEnv: {},
    });
    expect(pendingDisabled.status).toBe('farmalink_credentials_pending');
    expect(pendingDisabled.note).toContain('ReNaPDiS 0268');
    expect(pendingDisabled.note).toContain('credenciales de producción');

    const pendingMissingCreds = __testables.resolveFarmalinkDispatchState({
      country: 'AR',
      farmalinkEnabled: true,
      externalRegistration: undefined,
      fallbackReason: 'farmalink_missing_config',
      runtimeEnv: { FARMALINK_ENABLED: 'true' },
    });
    expect(pendingMissingCreds.status).toBe('farmalink_credentials_pending');

    const confirmed = __testables.resolveFarmalinkDispatchState({
      country: 'AR',
      farmalinkEnabled: true,
      externalRegistration: {
        vendorName: 'farmalink',
        vendorId: '12345',
        affiliateCuil: '27301234568',
        affiliateCredential: { pan: '20123456786', plan: 'NO POSEE', codEntidad: 7110 },
        externalPrescription: undefined,
        genericMode: 'S',
        result: {} as never,
      },
      runtimeEnv: {},
    });
    expect(confirmed).toEqual({ status: 'farmalink_confirmed' });

    const brazil = __testables.resolveFarmalinkDispatchState({
      country: 'BR',
      farmalinkEnabled: false,
      externalRegistration: undefined,
      runtimeEnv: {},
    });
    expect(brazil).toEqual({ status: 'not_applicable' });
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
