import { describe, expect, it } from 'vitest';
import {
  FarmalinkMappingError,
  buildFarmalinkAltaRecetaRequest,
  buildFarmalinkBajaRecetaRequest,
  buildFarmalinkConsultaRecetaRequest,
  buildFarmalinkParticularAltaRecetaRequest,
  normalizeFarmalinkLicenseType,
  normalizeFarmalinkProvince,
  normalizeFarmalinkSex,
} from './farmalink.mapper';

const baseInput = {
  organization: {
    id: '182',
    type: 'NMD',
    ipOrigin: '8.8.8.8',
    browserInfo: 'AutaMedica Homologacion',
    issuerPointId: 10000, // Legacy input must never be serialized to Farmalink.
  },
  validity: {
    from: '2026-05-18T12:00:00.000Z',
    to: '2026-06-17',
  },
  prescriptionType: '01',
  diagnosisText: 'Cefalea',
  affiliate: {
    fullName: 'Maria Gonzalez',
    sex: 'female',
    birthDate: '1990-06-14',
    cuil: '27-30123456-8',
    documentNumber: '30.123.456',
    credential: {
      codEntidad: 7110,
      pan: '20123456786',
      plan: 'NO POSEE',
    },
  },
  prescriber: {
    fullName: 'Dr. Eduardo Marques',
    sex: 'male',
    birthDate: '1980-01-01',
    documentNumber: '22333444',
    address: 'Av. Santa Fe 1500, CABA',
    refeps: '54122333444',
    license: {
      tipo: 'MN',
      provincia: 'C',
      numero: '123456',
      especialidad: 'Clinica Medica',
    },
  },
  items: [
    {
      quantity: 1,
      productCode: '123',
      drugCode: '1',
      genericText: 'AMOXICILINA 500 MG COMPRIMIDOS',
      generic: true,
      brandRecommended: false,
    },
  ],
};

describe('Farmalink mapper', () => {
  it('normalizes AutaMedica prescription data into AltaRecetaElectRq', () => {
    const request = buildFarmalinkAltaRecetaRequest(baseInput);
    expect(Object.prototype.hasOwnProperty.call(request.altaRecetaElectRq, 'puntoEmisor')).toBe(false);

    expect(request).toEqual({
      altaRecetaElectRq: {
        infoCabeceraRq: {
          idOrganizacion: '182',
          tipoOrganizacion: 'NMD',
          ipOrigen: '8.8.8.8',
          infoBrowser: 'AutaMedica Homologacion',
        },
        recElectronica: {
          tipoReceta: '01',
          fechaVigenciaDesde: '2026-05-18',
          fechaVigenciaHasta: '2026-06-17',
          tipoTratamiento: 'N',
          diagnostico: { textoLibre: 'Cefalea' },
          afiliado: {
            nombre: 'Maria',
            apellido: 'Gonzalez',
            sexo: 'F',
            fechaNacimiento: '1990-06-14',
            cuil: 27301234568,
            tipoDocumento: 'DN',
            numeroDocumento: 30123456,
            datosOfuscado: 'N',
            credencial: {
              codEntidad: 7110,
              pan: '20123456786',
              plan: 'NO POSEE',
            },
          },
          medico: {
            nombre: 'Eduardo',
            apellido: 'Marques',
            sexo: 'M',
            fechaNacimiento: '1980-01-01',
            tipoDocumento: 'DN',
            numeroDocumento: 22333444,
            domicilioAtencion: 'Av. Santa Fe 1500, CABA',
            codigoReFeps: 54122333444,
            matricula: {
              tipo: 'MN',
              provincia: 'C',
              numero: 123456,
              especialidad: {
                textoLibre: 'Clinica Medica',
              },
            },
          },
          detalleRecElectronica: {
            item: [
              {
                cantidad: 1,
                codProducto: '00123',
                codDroga: '00001',
                textoGenerico: 'AMOXICILINA 500 MG COMPRIMIDOS',
                generico: 'S',
                recomendacionMedica: 'N',
              },
            ],
          },
        },
      },
    });
  });

  it('rejects the obsolete organization 100 before sending a request', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      organization: { ...baseInput.organization, id: '100' },
    })).toThrow(FarmalinkMappingError);
  });

  it('maps the two required generic S and brand N scenarios without a point emitter', () => {
    const generic = buildFarmalinkAltaRecetaRequest(baseInput).altaRecetaElectRq;
    const brand = buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      items: [{ ...baseInput.items[0], generic: false, brandRecommended: true }],
    }).altaRecetaElectRq;
    expect(generic.recElectronica.detalleRecElectronica.item[0]).toMatchObject({
      generico: 'S', recomendacionMedica: 'N',
    });
    expect(brand.recElectronica.detalleRecElectronica.item[0]).toMatchObject({
      generico: 'N', recomendacionMedica: 'S',
    });
    expect(Object.prototype.hasOwnProperty.call(generic, 'puntoEmisor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(brand, 'puntoEmisor')).toBe(false);
  });

  it('builds consulta and baja requests with the same Farmalink recipe reference shape', () => {
    const reference = {
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      codEntidad: 7110,
      pan: '20123456786',
      nroRecElectronica: '9600000002762',
    };

    expect(buildFarmalinkConsultaRecetaRequest(reference)).toEqual({
      consultaRecetaElectRq: {
        infoCabeceraRq: {
          idOrganizacion: '182',
          tipoOrganizacion: 'NMD',
        },
        recElectronica: {
          afiliado: {
            codEntidad: 7110,
            pan: '20123456786',
          },
          receta: {
            nroRecElectronica: '9600000002762',
          },
        },
      },
    });
    expect(buildFarmalinkBajaRecetaRequest(reference).bajaRecetaElectRq)
      .toEqual(buildFarmalinkConsultaRecetaRequest(reference).consultaRecetaElectRq);
  });

  it.each(['', '   ', 'ABC-123', '9'.repeat(33)])(
    'rejects invalid consulta/baja recipe number %s before calling Farmalink',
    (nroRecElectronica) => {
      const reference = {
        idOrganizacion: '182',
        tipoOrganizacion: 'NMD',
        codEntidad: 7110,
        pan: '20123456786',
        nroRecElectronica,
      };
      expect(() => buildFarmalinkConsultaRecetaRequest(reference)).toThrow(FarmalinkMappingError);
      expect(() => buildFarmalinkBajaRecetaRequest(reference)).toThrow(FarmalinkMappingError);
    },
  );

  it.each([0, -1, 1.5, Number.NaN])(
    'rejects invalid consulta/baja entity code %s before calling Farmalink',
    (codEntidad) => {
      const reference = {
        idOrganizacion: '182',
        tipoOrganizacion: 'NMD',
        codEntidad,
        pan: '20123456786',
        nroRecElectronica: '9600000002762',
      };
      expect(() => buildFarmalinkConsultaRecetaRequest(reference)).toThrow(FarmalinkMappingError);
      expect(() => buildFarmalinkBajaRecetaRequest(reference)).toThrow(FarmalinkMappingError);
    },
  );

  it('normalizes sex values to Farmalink codes', () => {
    expect(normalizeFarmalinkSex('Masculino')).toBe('M');
    expect(normalizeFarmalinkSex('mujer')).toBe('F');
    expect(normalizeFarmalinkSex('prefer_not_to_say')).toBe('X');
  });

  it('throws a field-scoped error when a required value is missing', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      prescriber: {
        ...baseInput.prescriber,
        address: '',
      },
    })).toThrow(FarmalinkMappingError);
  });

  it('throws when the Farmalink entity code is missing', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      affiliate: {
        ...baseInput.affiliate,
        credential: {
          ...baseInput.affiliate.credential,
          codEntidad: Number.NaN,
        },
      },
    })).toThrow(FarmalinkMappingError);
  });
  it('rejects a missing prescriber specialty before contacting Farmalink', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      prescriber: {
        ...baseInput.prescriber,
        license: {
          tipo: 'MN',
          provincia: 'C',
          numero: '123456',
        },
      },
    })).toThrow(FarmalinkMappingError);
  });

  it('rejects an empty prescriber specialty before contacting Farmalink', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      prescriber: {
        ...baseInput.prescriber,
        license: {
          ...baseInput.prescriber.license,
          especialidad: '   ',
        },
      },
    })).toThrow(FarmalinkMappingError);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid quantity %s', (quantity) => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput, items:[{...baseInput.items[0],quantity}],
    })).toThrow(FarmalinkMappingError);
  });

  it.each(['2026-02-30','2026-13-01'])('rejects impossible date %s', (from) => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,validity:{...baseInput.validity,from},
    })).toThrow(FarmalinkMappingError);
  });

  it('rejects expiration before the issue date', () => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,validity:{from:'2026-06-17',to:'2026-05-18'},
    })).toThrow(FarmalinkMappingError);
  });

  it.each(['ABC123','9007199254740993','0','-123'])('rejects an invalid patient identifier %s', (documentNumber) => {
    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,affiliate:{...baseInput.affiliate,documentNumber},
    })).toThrow(FarmalinkMappingError);
  });

  it('builds a particular sin cobertura AltaReceta payload with idOrganizacion 182 and NO POSEE without puntoEmisor', () => {
    const request = buildFarmalinkParticularAltaRecetaRequest(
      {
        validity: baseInput.validity,
        prescriptionType: baseInput.prescriptionType,
        diagnosisText: baseInput.diagnosisText,
        affiliate: {
          fullName: baseInput.affiliate.fullName,
          sex: baseInput.affiliate.sex,
          birthDate: baseInput.affiliate.birthDate,
          cuil: baseInput.affiliate.cuil,
          documentNumber: baseInput.affiliate.documentNumber,
        },
        prescriber: baseInput.prescriber,
        items: baseInput.items,
      },
      {
        organizationId: '182',
        organizationType: 'NMD',
        ipOrigin: '198.51.100.10',
        browserInfo: 'AutaMedica',
        codEntidad: 9901,
        pan: '99001234567',
        plan: 'NO POSEE',
      },
    );

    expect(Object.prototype.hasOwnProperty.call(request.altaRecetaElectRq, 'puntoEmisor')).toBe(false);
    expect(request.altaRecetaElectRq.infoCabeceraRq).toEqual({
      idOrganizacion: '182',
      tipoOrganizacion: 'NMD',
      ipOrigen: '198.51.100.10',
      infoBrowser: 'AutaMedica',
    });
    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial).toEqual({
      codEntidad: 9901,
      pan: '99001234567',
      plan: 'NO POSEE',
    });
  });

  it('preserves contract plan "No Posee" verbatim in particular sin cobertura mode', () => {
    const request = buildFarmalinkParticularAltaRecetaRequest(
      {
        validity: baseInput.validity,
        affiliate: {
          fullName: baseInput.affiliate.fullName,
          sex: baseInput.affiliate.sex,
          birthDate: baseInput.affiliate.birthDate,
          documentNumber: baseInput.affiliate.documentNumber,
          credential: { codEntidad: 9901, pan: '99001234567', plan: 'No Posee' },
        },
        prescriber: baseInput.prescriber,
        items: baseInput.items,
      },
      {
        organizationId: '182',
        organizationType: 'NMD',
        ipOrigin: '198.51.100.10',
        browserInfo: 'AutaMedica',
      },
    );

    expect(request.altaRecetaElectRq.recElectronica.afiliado.credencial.plan).toBe('No Posee');
  });

  it('rejects a non-contract plan when mapping a particular sin cobertura prescription', () => {
    let caught: unknown;
    try {
      buildFarmalinkParticularAltaRecetaRequest(
        {
          validity: baseInput.validity,
          affiliate: {
            fullName: baseInput.affiliate.fullName,
            sex: baseInput.affiliate.sex,
            birthDate: baseInput.affiliate.birthDate,
            documentNumber: baseInput.affiliate.documentNumber,
            credential: { codEntidad: 9901, pan: '99001234567', plan: 'OSDE 210' },
          },
          prescriber: baseInput.prescriber,
          items: baseInput.items,
        },
        {
          organizationId: '182',
          organizationType: 'NMD',
          ipOrigin: '198.51.100.10',
        },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(FarmalinkMappingError);
    expect((caught as FarmalinkMappingError).field).toBe('affiliate.credential.plan');
    expect((caught as FarmalinkMappingError).message).toContain('NO POSEE');
  });

  it('fails closed with explicit config guidance when particular codEntidad and pan are missing', () => {
    let caught: unknown;
    try {
      buildFarmalinkParticularAltaRecetaRequest(
        {
          validity: baseInput.validity,
          affiliate: {
            fullName: baseInput.affiliate.fullName,
            sex: baseInput.affiliate.sex,
            birthDate: baseInput.affiliate.birthDate,
            documentNumber: baseInput.affiliate.documentNumber,
          },
          prescriber: baseInput.prescriber,
          items: baseInput.items,
        },
        {
          organizationId: '182',
          organizationType: 'NMD',
          ipOrigin: '198.51.100.10',
          plan: 'NO POSEE',
        },
      );
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(FarmalinkMappingError);
    const mappingError = caught as FarmalinkMappingError;
    expect(mappingError.missingFields).toEqual([
      'affiliate.credential.codEntidad',
      'affiliate.credential.pan',
    ]);
    expect(mappingError.message).toContain('FARMALINK_PARTICULAR_COD_ENTIDAD');
    expect(mappingError.message).toContain('FARMALINK_PARTICULAR_PAN');
  });

  it('rejects zero catalog codes and aggregates multiple missing fields cleanly', () => {
    let caught: unknown;
    try {
      buildFarmalinkAltaRecetaRequest({
        ...baseInput,
        affiliate: {
          ...baseInput.affiliate,
          birthDate: '',
        },
        prescriber: {
          ...baseInput.prescriber,
          address: '',
        },
        items: [
          {
            quantity: 1,
            productCode: '00000',
            drugCode: '0',
            genericText: 'AMOXICILINA 500 MG',
          },
        ],
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(FarmalinkMappingError);
    const mappingError = caught as FarmalinkMappingError;
    expect(mappingError.missingFields).toEqual(
      expect.arrayContaining([
        'affiliate.birthDate',
        'prescriber.address',
        'items.0.productCode',
        'items.0.drugCode',
      ]),
    );
  });

  it('normalizes Argentine license types and provinces and rejects invalid values', () => {
    expect(normalizeFarmalinkLicenseType('Matricula Nacional')).toBe('MN');
    expect(normalizeFarmalinkLicenseType('mp')).toBe('MP');
    expect(normalizeFarmalinkLicenseType('CRM')).toBeUndefined();
    expect(normalizeFarmalinkLicenseType('Ministerio de Salud')).toBeUndefined();

    expect(normalizeFarmalinkProvince('CABA')).toBe('C');
    expect(normalizeFarmalinkProvince('Ciudad Autónoma de Buenos Aires')).toBe('C');
    expect(normalizeFarmalinkProvince('Buenos Aires')).toBe('B');
    expect(normalizeFarmalinkProvince('Córdoba')).toBe('X');
    expect(normalizeFarmalinkProvince('Santa Fe')).toBe('S');
    expect(normalizeFarmalinkProvince('Tucumán')).toBe('T');
    expect(normalizeFarmalinkProvince('AR-M')).toBe('M');
    expect(normalizeFarmalinkProvince('SP')).toBeUndefined();

    const mapped = buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      prescriber: {
        ...baseInput.prescriber,
        license: {
          tipo: 'Matricula Nacional',
          provincia: 'Ciudad Autónoma de Buenos Aires',
          numero: '123456',
          especialidad: 'Clinica Medica',
        },
      },
    });
    expect(mapped.altaRecetaElectRq.recElectronica.medico.matricula).toMatchObject({
      tipo: 'MN',
      provincia: 'C',
    });

    expect(() => buildFarmalinkAltaRecetaRequest({
      ...baseInput,
      prescriber: {
        ...baseInput.prescriber,
        license: {
          ...baseInput.prescriber.license,
          tipo: 'CRM',
          provincia: 'SP',
        },
      },
    })).toThrow(FarmalinkMappingError);
  });

  it('reports exact field names for invalid optional CUIL or REFEPS identifiers', () => {
    let cuilErr: unknown;
    try {
      buildFarmalinkAltaRecetaRequest({
        ...baseInput,
        affiliate: { ...baseInput.affiliate, cuil: 'INVALID-CUIL' },
      });
    } catch (error) {
      cuilErr = error;
    }
    expect(cuilErr).toBeInstanceOf(FarmalinkMappingError);
    expect((cuilErr as FarmalinkMappingError).field).toBe('affiliate.cuil');

    let refepsErr: unknown;
    try {
      buildFarmalinkAltaRecetaRequest({
        ...baseInput,
        prescriber: { ...baseInput.prescriber, refeps: 'BAD' },
      });
    } catch (error) {
      refepsErr = error;
    }
    expect(refepsErr).toBeInstanceOf(FarmalinkMappingError);
    expect((refepsErr as FarmalinkMappingError).field).toBe('prescriber.refeps');
  });

});

