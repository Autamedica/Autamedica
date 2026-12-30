import { z } from 'zod'

const OptionalText = (max: number) => z.string().trim().max(max).optional()
const OptionalNullableText = (max: number) => z.string().trim().max(max).nullable().optional()

export const DoctorClinicalPrescriptionStatusSchema = z.enum([
  'activa',
  'completada',
  'cancelada',
  'pausada',
])

export const ExternalPrescriptionPatientSchema = z.object({
  name: z.string().trim().min(1, 'external_patient.name is required').max(200),
  dni: OptionalText(30),
  cuil: OptionalText(30),
  cpf: OptionalText(20),
  cns: OptionalText(30),
  // Required by the backend for unregistered patients. No inferred default.
  care_country: z.enum(['AR', 'BR']).optional(),
  care_country_confirmed: z.literal(true).optional(),
  address: OptionalText(300),
  email: OptionalText(200),
  phone: OptionalText(80),
  birth_date: z.string().optional(),
  gender: OptionalText(40),
}).refine((value) => Boolean(value.dni || value.cuil || value.cpf), {
  message: 'external_patient.dni, external_patient.cuil or external_patient.cpf is required',
})

export const BrazilPrescriptionModelSchema = z.enum([
  'simples',
  'controle_especial',
  'antimicrobiano',
  'notificacao_a',
  'notificacao_b',
])

export const PrescriptionVademecumRefSchema = z.object({
  catalog_item_id: z.string().trim().max(120).nullable().optional(),
  country: z.enum(['AR', 'BR']),
  catalog_version: z.string().trim().min(1).max(40),
  catalog_source: z.string().trim().min(1).max(200),
  effective_date: z.string().trim().min(1).max(40),
  active_ingredient: z.string().trim().min(1).max(200),
  presentation: z.string().trim().max(200).nullable().optional(),
  commercial_name: z.string().trim().max(200).nullable().optional(),
  laboratory: z.string().trim().max(200).nullable().optional(),
  farmalink_cod_producto: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/)
    .refine((value) => !/^0+$/.test(value), 'invalid_farmalink_cod_producto')
    .nullable()
    .optional(),
  sale_condition: z
    .enum(['otc', 'rx_simple', 'rx_archived', 'controlled_psychotropic', 'controlled_special'])
    .nullable()
    .optional(),
  atc_code: z.string().trim().max(20).nullable().optional(),
  display_text: z.string().trim().min(1).max(300),
  free_text_exception: z.boolean(),
})

const DoctorPrescriptionCreateBaseSchema = z.object({
  patient_id: z.string().trim().min(1, 'patient_id is required').optional(),
  external_patient: ExternalPrescriptionPatientSchema.optional(),
  supersedes_prescription_id: z.string().uuid().optional(),
  idempotency_key: z.string().trim().min(8).max(128).optional(),
  country_code: z.enum(['AR', 'BR', 'UY', 'CL', 'MX']).default('AR').optional(),
  prescription_model_br: BrazilPrescriptionModelSchema.optional(),
  medication_name: z.string().trim().min(1, 'medication_name is required').max(200),
  principio_ativo: OptionalText(200),
  registro_anvisa: OptionalText(50),
  dosage: OptionalText(200),
  frequency: OptionalText(200),
  duration: OptionalText(200),
  instructions: OptionalText(4000),
  status: DoctorClinicalPrescriptionStatusSchema.optional(),
  prescribed_date: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().nullable().optional(),
  notes: OptionalNullableText(2000),
  side_effects_warning: OptionalNullableText(2000),
  diagnosis: OptionalNullableText(500),
  care_guide_tips: OptionalNullableText(4000),
  care_guide_forgotten: OptionalNullableText(4000),
  care_guide_warnings: OptionalNullableText(4000),
  care_guide_lifestyle: OptionalNullableText(4000),
  vademecum_ref: PrescriptionVademecumRefSchema.nullable().optional(),
})

export const DoctorPrescriptionCreateSchema = DoctorPrescriptionCreateBaseSchema
  .refine((value) => Boolean(value.patient_id || value.external_patient), {
    message: 'patient_id or external_patient is required',
  })

const DoctorPrescriptionUpdateStatusSchema = z
  .enum(['activa', 'completada', 'cancelada', 'pausada', 'cancelled'])
  .transform((value) => (value === 'cancelled' ? 'cancelada' : value))

export const DoctorPrescriptionUpdateSchema = DoctorPrescriptionCreateBaseSchema
  .omit({ patient_id: true, external_patient: true, status: true, supersedes_prescription_id: true, country_code: true })
  .extend({
    status: DoctorPrescriptionUpdateStatusSchema.optional(),
    cancellation_reason: OptionalNullableText(1000),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'at least one field is required',
  })
