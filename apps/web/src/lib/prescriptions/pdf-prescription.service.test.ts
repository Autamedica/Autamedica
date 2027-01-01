import { writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { primeRuntimeEnv, resetRuntimeEnvCache } from '@/lib/runtime-env';
import { generatePrescriptionPdf } from './pdf-prescription.service';
import { rctaService } from './rcta.service';

describe('generatePrescriptionPdf', () => {
  afterEach(() => {
    resetRuntimeEnvCache();
    vi.restoreAllMocks();
  });

  it('renders a visible barcode block tied to the CUIR', async () => {
    primeRuntimeEnv({ RENAPDIS_RL_NUMBER: 'RL-2026-47574120-APN-SSVEIYES#MS' });
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValueOnce({
      cuir: '02680042020102000000000000000000000010101',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_test',
      timestamp: '2026-05-11T12:00:00.000Z',
    });

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-test',
      diagnosis: 'Cefalea tensional',
      issuedAt: '2026-05-11',
      medication: {
        genericName: 'Paracetamol',
        commercialName: 'Tafirol',
        dosage: '500mg',
        instructions: 'Tomar 1 comprimido cada 8 horas',
        presentation: 'Comprimidos',
        quantity: 16,
      },
      patient: {
        address: 'Av. Corrientes 1234, CABA',
        cuil: '27301234568',
        dateOfBirth: '1990-06-14',
        dni: '30123456',
        insurancePlan: 'OSDE 210',
        name: 'Maria Gonzalez',
        sex: 'Femenino',
      },
      prescriber: {
        license: 'MN-123456',
        licenseEntity: 'Ministerio de Salud',
        licenseJurisdiction: 'MN',
        name: 'Dr. Eduardo Marques da Rosa',
        professionalAddress: 'Av. Santa Fe 1500, CABA',
        refeps: 'REF-78901',
        specialty: 'Clinica Medica',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

    expect(artifacts.cuir).toBe('02680042020102000000000000000000000010101');
    expect(artifacts.qrContent).toBe('https://www.autamedica.com/verify/02680042020102000000000000000000000010101');
    expect(pdfText).toContain('CÓDIGO DE BARRAS');
    expect(pdfText).toContain('EMISOR DE LA RECETA');
    expect(pdfText).toContain('Dr. Eduardo Marques da Rosa');
    expect(pdfText).toContain('Matrícula: MN-123456 \\(MN\\)');
    expect(pdfText).toContain('SELLO PROFESIONAL');
    expect(pdfText).not.toContain('Este documento ha sido firmado');
    expect(pdfText).toContain('500mg');
    expect(pdfText).toContain('Comprimidos');
    expect(pdfText).toContain('Emitida: 11/05/2026  |  Vence: 10/06/2026');
    // Deterministic issuedAt fixture; Paracetamol uses the standard 30-day validity period.
    expect(pdfText).toContain('Identificador verificable de receta electrónica');
    expect(pdfText).toContain(
      'Esta receta fue creada por un emisor inscripto y validado en el Registro de Recetarios Electrónicos',
    );
    expect(pdfText).toContain('RL-2026-47574120-APN-SSVEIYES#MS');
    expect(pdfText).not.toMatch(/no sustituci[oó]n/i);
    expect(pdfText).toContain('02680042020102000000000000000000000010101');
  });

  it('reads RENAPDIS legajo from the Cloudflare runtime env cache', async () => {
    primeRuntimeEnv({ RENAPDIS_RL_NUMBER: 'RL-RUNTIME-RENAPDIS-123' });
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValueOnce({
      cuir: '02680042020102000000000000000000000010102',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_test',
      timestamp: '2026-05-11T12:00:00.000Z',
    });

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-renapdis',
      diagnosis: 'Control',
      issuedAt: '2026-05-11',
      medication: {
        genericName: 'Ibuprofeno',
        commercialName: 'Actron',
        dosage: '400mg',
        instructions: 'Tomar segun indicacion medica',
        presentation: 'Comprimidos',
        quantity: 10,
      },
      patient: {
        address: 'Av. Corrientes 1234, CABA',
        cuil: '27301234568',
        dateOfBirth: '1990-06-14',
        dni: '30123456',
        name: 'Maria Gonzalez',
        sex: 'Femenino',
      },
      prescriber: {
        license: 'MN-123456',
        licenseEntity: 'Ministerio de Salud',
        licenseJurisdiction: 'MN',
        name: 'Dr. Eduardo Marques da Rosa',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

    expect(pdfText).toContain('RL-RUNTIME-RENAPDIS-123');
  });

  it('can regenerate an already issued prescription without registering a new CUIR', async () => {
    const registerSpy = vi.spyOn(rctaService, 'registerPrescription');

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-existing',
      diagnosis: 'Control',
      issuedAt: '2026-05-11',
      existingCuir: '02680042020102000000000000000000000010103',
      medication: {
        genericName: 'Metilfenidato',
        dosage: '10mg',
        instructions: 'Tomar segun indicacion medica',
        presentation: 'Comprimidos',
        quantity: 30,
      },
      patient: {
        address: 'Av. Corrientes 1234, CABA',
        dni: '30123456',
        name: 'Maria Gonzalez',
      },
      prescriber: {
        license: 'MN-123456',
        name: 'Dr. Eduardo Marques da Rosa',
        professionalAddress: 'Av. Santa Fe 1500, CABA',
        refeps: 'REF-78901',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

    expect(registerSpy).not.toHaveBeenCalled();
    expect(artifacts.cuir).toBe('02680042020102000000000000000000000010103');
    expect(artifacts.qrContent).toBe('https://www.autamedica.com/verify/02680042020102000000000000000000000010103');
    expect(pdfText).toContain('CÓDIGO DE BARRAS');
    expect(pdfText).toContain('02680042020102000000000000000000000010103');
  });

  it('renders the Farmalink prescription number in the barcode when supplied', async () => {
    const registerSpy = vi.spyOn(rctaService, 'registerPrescription').mockResolvedValueOnce({
      cuir: '02680042020102000000000000000000000010104',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_test',
      timestamp: '2026-05-18T12:00:00.000Z',
    });

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-farmalink',
      diagnosis: 'Control',
      issuedAt: '2026-05-18',
      externalPrescription: {
        provider: 'farmalink',
        number: '9600000002762',
        displayLabel: 'RECETA FARMALINK',
        legend: 'Número de receta para validación online en farmacia',
      },
      medication: {
        genericName: 'Amoxicilina',
        dosage: '500mg',
        instructions: 'Tomar segun indicacion medica',
        presentation: 'Comprimidos',
        quantity: 16,
      },
      patient: {
        address: 'Av. Corrientes 1234, CABA',
        dni: '30123456',
        name: 'Maria Gonzalez',
      },
      prescriber: {
        license: 'MN-123456',
        name: 'Dr. Eduardo Marques da Rosa',
        professionalAddress: 'Av. Santa Fe 1500, CABA',
        refeps: 'REF-78901',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');

    expect(registerSpy).toHaveBeenCalledOnce();
    expect(artifacts.cuir).toBe('02680042020102000000000000000000000010104');
    expect(pdfText).toContain('CUIR: 02680042020102000000000000000000000010104');
    expect(pdfText).toContain('RECETA FARMALINK: 9600000002762');
    writeFileSync('/tmp/autamedica-farmalink-barcode.pdf', new Uint8Array(artifacts.pdfBuffer));
    expect(pdfText).toContain('Número de receta para validación online en farmacia');
  });

  it('generates pdf correctly for female and empathetic aesthetic templates', async () => {
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValue({
      cuir: '02680042020102000000000000000000000010105',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_test',
      timestamp: '2026-05-22T12:00:00.000Z',
    });

    const commonInput = {
      prescriptionId: 'rx-template-test',
      diagnosis: 'Control',
      issuedAt: '2026-05-22',
      medication: {
        genericName: 'Amoxicilina',
        dosage: '500mg',
        instructions: 'Tomar segun indicacion medica',
        presentation: 'Comprimidos',
        quantity: 16,
      },
      patient: {
        dni: '30123456',
        name: 'Maria Gonzalez',
      },
      prescriber: {
        license: 'MN-123456',
        name: 'Dr. Eduardo Marques da Rosa',
      },
    };

    const artifactsFemale = await generatePrescriptionPdf({
      ...commonInput,
      template: 'female',
    });

    const artifactsEmpathetic = await generatePrescriptionPdf({
      ...commonInput,
      template: 'empathetic',
    });

    expect(artifactsFemale.cuir).toBe('02680042020102000000000000000000000010105');
    expect(artifactsEmpathetic.cuir).toBe('02680042020102000000000000000000000010105');

    const pdfTextFemale = Buffer.from(artifactsFemale.pdfBuffer).toString('latin1');
    const pdfTextEmpathetic = Buffer.from(artifactsEmpathetic.pdfBuffer).toString('latin1');

    expect(pdfTextFemale).toContain('RECETA MÉDICA ELECTRÓNICA');
    expect(pdfTextEmpathetic).toContain('RECETA MÉDICA ELECTRÓNICA');
  });
  it('renders both actual AutaMedica PDFs for previously approved TEST numbers without issuing/registering again', async () => {
    const rctaSpy = vi.spyOn(rctaService, 'registerPrescription');
    for (const scenario of [
      { mode: 'S' as const, number: '9600000421228', commercialName: undefined, filename: 'generica' },
      { mode: 'N' as const, number: '9600000421242', commercialName: 'ESFUMEL blanqueadora cr.x 20 g', filename: 'marca' },
    ]) {
      const artifacts = await generatePrescriptionPdf({
        prescriptionId: `farmalink-homologation-${scenario.mode}-${scenario.number}`,
        homologationTest: true,
        homologationMode: scenario.mode,
        externalPrescription: {
          provider: 'farmalink',
          number: scenario.number,
          barcodeTitle: 'RECETA FARMALINK',
          displayLabel: 'RECETA FARMALINK',
          legend: 'Número de receta para validación en farmacia',
        },
        issuedAt: '2026-11-03',
        expiresAt: '2026-11-19',
        patient: {
          name: 'Demo Demo', dni: '12345678', cuil: '27123456780',
          dateOfBirth: '2025-01-01', sex: 'Masculino',
          insurancePlan: 'NO POSEE',
          affiliateCredential: '20123456786',
          insuranceEntityCode: 7110,
        },
        prescriber: {
          name: 'Demo Demo',
          license: 'MN 11111', licenseJurisdiction: 'MN',
          specialty: 'Medico clinico',
          professionalAddress: 'Consultorio particular CALLE 11 Nro 2300',
        },
        diagnosis: 'I20.9',
        medication: {
          genericName: 'GLICOLICOAC.ASOC.',
          commercialName: scenario.commercialName,
          dosage: '',
          presentation: 'Crema x 20 g',
          quantity: 1,
          instructions: '',
        },
      });
      expect(artifacts.cuir).toBe('');
      expect(artifacts.qrContent).toBe('');
      const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
      expect(pdfText).toContain('GLICOLICOAC.ASOC.');
      expect(pdfText).toContain(scenario.number);
      expect(pdfText).toContain('Nro. afiliado / Credencial: 20123456786');
      expect(pdfText).toContain('Entidad: 7110');
      expect(pdfText).toContain('Plan: NO POSEE');
      expect(pdfText).toContain('DNI: 12345678');
      expect(pdfText).toContain('Fecha de Nacimiento: 01/01/2025');
      expect(pdfText).toContain('Cantidad: 1 unidades');
      expect(pdfText).toContain('Matrícula: MN 11111');
      expect(pdfText).toContain('Domicilio profesional: Consultorio particular CALLE 11 Nro 2300');
      expect(pdfText).not.toContain('CUIL: 27123456780');
      expect(pdfText).toContain('PAN / CREDENCIAL');
      expect(pdfText).toContain('PAN: 20123456786');
      expect(pdfText).not.toContain('CUIL PACIENTE');
      expect(pdfText).toContain(`RECETA FARMALINK: ${scenario.number}`);
      expect(Buffer.from(artifacts.pdfBuffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

      expect(pdfText).toContain('RL-2026-47574120-APN-SSVEIYES#MS');
      expect(pdfText).toContain('Esta prescripción tiene validez de documento público electrónico según Ley 27.553.');
      expect(pdfText).not.toContain('MODALIDAD GENERICO=');
      expect(pdfText).not.toContain('Sugerido:');
      expect(pdfText).toContain('Emitida: 03/11/2026  |  Vence: 19/11/2026');
      expect(pdfText).toContain('CUIR: -');
      expect(pdfText).toContain('EMISOR DE LA RECETA');
      expect(pdfText).toContain('Demo Demo');
      expect(pdfText).toContain('Matrícula: MN 11111 \\(MN\\)');
      expect(pdfText).toContain('SELLO PROFESIONAL');
      expect(pdfText).not.toMatch(/TEST|DEMO|NO ASIGNADO|NO APTA|SIN FIRMA/);
      expect(pdfText).not.toContain('PREDNISOLONA');
      expect(pdfText).not.toContain('Validador RCTA');
      if (scenario.mode === 'S') expect(pdfText).not.toContain('ESFUMEL');
      else expect(pdfText).toContain('ESFUMEL');
      writeFileSync(`/tmp/farmalink-autamedica-${scenario.filename}-test.pdf`,
        new Uint8Array(artifacts.pdfBuffer));
    }
    expect(rctaSpy).not.toHaveBeenCalled();
  });

  it('preserves a supplied CUIR and QR in Farmalink homologation without registering a new one', async () => {
    const existingCuir = '02680042020102000000000000000000000010106';
    const registerSpy = vi.spyOn(rctaService, 'registerPrescription');
    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'farmalink-homologation-existing-cuir',
      homologationTest: true,
      homologationMode: 'S',
      existingCuir,
      externalPrescription: {
        provider: 'farmalink',
        number: '9600000421228',
        displayLabel: 'RECETA FARMALINK',
        legend: 'Número de receta para validación en farmacia',
      },
      issuedAt: '2026-11-03',
      diagnosis: 'I20.9',
      medication: {
        genericName: 'GLICOLICOAC.ASOC.',
        dosage: '',
        instructions: '',
        presentation: 'Crema x 20 g',
        quantity: 1,
      },
      patient: {
        name: 'Demo Demo',
        dni: '12345678',
        cuil: '27123456780',
        affiliateCredential: '20123456786',
        insuranceEntityCode: 7110,
        insurancePlan: 'NO POSEE',
      },
      prescriber: {
        name: 'Demo Demo',
        license: 'MN 11111',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
    expect(registerSpy).not.toHaveBeenCalled();
    expect(artifacts.cuir).toBe(existingCuir);
    expect(artifacts.qrContent).toBe(`https://www.autamedica.com/verify/${existingCuir}`);
    expect(pdfText).toContain(`CUIR: ${existingCuir}`);
    expect(pdfText).toContain('EMISOR DE LA RECETA');
    expect(pdfText).toContain('Demo Demo');
    expect(pdfText).toContain('SELLO PROFESIONAL');
    expect(pdfText).not.toContain('Sin registro RCTA ni QR verificado');
  });

  it('omits the patient Domicilio line without inventing an address when address is missing or blank, while preserving doctor professionalAddress', async () => {
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValue({
      cuir: '02680042020102000000000000000000000015301',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_1530',
      timestamp: '2026-12-30T22:00:00.000Z',
    });

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-no-patient-address',
      diagnosis: 'Faringitis',
      issuedAt: '2026-12-30',
      medication: {
        genericName: 'Amoxicilina',
        dosage: '500mg',
        instructions: 'Tomar 1 cada 8 horas',
        presentation: 'Comprimidos',
        quantity: 16,
      },
      patient: {
        name: 'Maria Gonzalez',
        dni: '30123456',
        address: '   ',
      },
      prescriber: {
        license: 'MN-123456',
        name: 'Dr. Eduardo Marques',
        professionalAddress: 'Av. Santa Fe 1500, CABA',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
    expect(pdfText).not.toContain('Domicilio:');
    expect(pdfText).toContain('Av. Santa Fe 1500, CABA');
  });

  it('renders Domicilio: No declarado truthfully when supplied for eventual patients without inventing a street', async () => {
    vi.spyOn(rctaService, 'registerPrescription').mockResolvedValue({
      cuir: '02680042020102000000000000000000000015302',
      evidenceHash: 'test-evidence-hash',
      registrationId: 'rcta_idx_1530_2',
      timestamp: '2026-12-30T22:00:00.000Z',
    });

    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-no-declarado-address',
      diagnosis: 'Control',
      issuedAt: '2026-12-30',
      medication: {
        genericName: 'Paracetamol',
        dosage: '500mg',
        instructions: 'Tomar 1 cada 8 horas',
        presentation: 'Comprimidos',
        quantity: 10,
      },
      patient: {
        name: 'Maria Eventual',
        dni: '30123456',
        address: 'No declarado',
      },
      prescriber: {
        license: 'MN-123456',
        name: 'Dr. Eduardo Marques',
        professionalAddress: 'Av. Santa Fe 1500, CABA',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
    expect(pdfText).toContain('Domicilio: No declarado');
  });

  it('accepts and prints an anonymized Farmalink-returned CUIR in offline reconstruction without format rejection', async () => {
    const farmalinkCuir = '0182-2026-00009600000421228';
    const registerSpy = vi.spyOn(rctaService, 'registerPrescription');
    const artifacts = await generatePrescriptionPdf({
      prescriptionId: 'rx-farmalink-offline-cuir',
      homologationTest: true,
      homologationMode: 'S',
      externalPrescription: {
        provider: 'farmalink',
        number: '9600000421228',
        cuir: farmalinkCuir,
        displayLabel: 'RECETA FARMALINK',
        legend: 'Número de receta para validación en farmacia',
      },
      issuedAt: '2026-12-31',
      diagnosis: 'Faringitis aguda sintetica',
      medication: {
        genericName: 'AMOXICILINA',
        dosage: '500mg',
        instructions: 'Tomar 1 cada 8 horas',
        presentation: 'Comprimidos',
        quantity: 1,
      },
      patient: {
        name: 'Paciente Sintetico',
        dni: '30123456',
        affiliateCredential: '20123456786',
        insuranceEntityCode: 7110,
        insurancePlan: 'NO POSEE',
      },
      prescriber: {
        name: 'Dr. Medico Sintetico',
        license: 'MN 123456',
      },
    });

    const pdfText = Buffer.from(artifacts.pdfBuffer).toString('latin1');
    expect(registerSpy).not.toHaveBeenCalled();
    expect(artifacts.farmalinkCuir).toBe(farmalinkCuir);
    // Offline reconstruction has no internal CUIR: the QR only ever encodes AutaMedica's verify URL,
    // never the external Farmalink CUIR.
    expect(artifacts.qrContent).toBe('');
    expect(pdfText).toContain(`CUIR Farmalink: ${farmalinkCuir}`);
    expect(pdfText).toContain('RECETA FARMALINK: 9600000421228');
    expect(pdfText).toContain('PAN: 20123456786');
    expect(pdfText).not.toContain('CUIR: -');
  });

  it('rejects a malformed Farmalink CUIR with an explicit error and never returns an incomplete PDF', async () => {
    await expect(
      generatePrescriptionPdf({
        prescriptionId: 'rx-farmalink-bad-cuir',
        existingCuir: '02680042020102000000000000000000000015401',
        externalPrescription: {
          provider: 'farmalink',
          number: '9600000421228',
          cuir: 'CUIR INVALIDO CON ESPACIOS',
        },
        issuedAt: '2026-12-31',
        diagnosis: 'Control',
        medication: {
          genericName: 'AMOXICILINA',
          dosage: '500mg',
          instructions: 'Tomar 1 cada 8 horas',
          presentation: 'Comprimidos',
          quantity: 1,
        },
        patient: { name: 'Paciente Sintetico', dni: '30123456' },
        prescriber: { name: 'Dr. Medico Sintetico', license: 'MN 123456' },
      }),
    ).rejects.toThrow('farmalink_cuir_format_invalid:invalid_characters');
  });

});

