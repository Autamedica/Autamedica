import { randomUUID } from 'node:crypto'
import type { CountryCode } from './config'

export type ActorRole = 'patient' | 'doctor' | 'pharmacy' | 'admin'
export type ActorChannel = 'android' | 'web' | 'api'

export interface SyntheticIdentity {
  readonly id: string
  readonly role: ActorRole
  readonly channel: ActorChannel
  readonly country: CountryCode
  readonly email: string
  readonly fullName: string
  readonly phone: string
  readonly dni?: string
  readonly genderCode?: 'F' | 'M' | 'X'
  readonly cpf?: string
  readonly licenseType?: 'MN' | 'MP' | 'CRM'
  readonly licenseNumber?: string
  readonly ufBrazil?: string
  readonly pharmacyCode?: string
  readonly synthetic: boolean
  readonly canaryTagged: boolean
}

/**
 * Computes a mathematically valid Brazilian CPF (Mod-11 check digits)
 * from a 9-digit deterministic seed. Guarantees synthetic CPFs pass
 * AutaMedica's server-side validCpf() checks without ever using real PII.
 */
export function generateValidSyntheticCpf(seedNumber: number): string {
  const baseNum = Math.abs(Math.floor(seedNumber)) % 899_999_999 + 100_000_000
  const baseStr = String(baseNum).padStart(9, '0')
  const digits = baseStr.split('').map((d) => Number(d))

  // Avoid trivial repeated digits like 111111111
  if (digits.every((d) => d === digits[0])) {
    digits[8] = ((digits[8] ?? 0) + 1) % 10
  }

  let sum1 = 0
  for (let i = 0; i < 9; i += 1) {
    sum1 += (digits[i] ?? 0) * (10 - i)
  }
  const rem1 = sum1 % 11
  const d1 = rem1 < 2 ? 0 : 11 - rem1
  digits.push(d1)

  let sum2 = 0
  for (let i = 0; i < 10; i += 1) {
    sum2 += (digits[i] ?? 0) * (11 - i)
  }
  const rem2 = sum2 % 11
  const d2 = rem2 < 2 ? 0 : 11 - rem2
  digits.push(d2)

  return digits.join('')
}

/**
 * Verifies CPF Mod-11 check digits and rejects all-equal sequences.
 */
export function isValidCpf(rawCpf: string): boolean {
  const cpf = rawCpf.replace(/\D/g, '')
  if (cpf.length !== 11) return false
  if (/^(\d)\1{10}$/.test(cpf)) return false

  const digits = cpf.split('').map((c) => Number(c))
  let sum1 = 0
  for (let i = 0; i < 9; i += 1) {
    sum1 += (digits[i] ?? 0) * (10 - i)
  }
  const d1 = sum1 % 11 < 2 ? 0 : 11 - (sum1 % 11)
  if (digits[9] !== d1) return false

  let sum2 = 0
  for (let i = 0; i < 10; i += 1) {
    sum2 += (digits[i] ?? 0) * (11 - i)
  }
  const d2 = sum2 % 11 < 2 ? 0 : 11 - (sum2 % 11)
  return digits[10] === d2
}

/**
 * Generates a deterministic synthetic Argentine DNI (8 digits in non-colliding
 * test range 90_000_000 - 99_999_999).
 */
export function generateSyntheticDni(seedNumber: number): string {
  const offset = Math.abs(Math.floor(seedNumber)) % 9_000_000
  return String(90_000_000 + offset)
}

export function createSyntheticPatient(options: {
  readonly scenarioId: string
  readonly country: CountryCode
  readonly channel: Extract<ActorChannel, 'android' | 'web'>
  readonly index?: number
  readonly canaryEmail?: string
}): SyntheticIdentity {
  const index = options.index ?? 1
  const slug = options.scenarioId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const seed = hashSeed(`${options.scenarioId}-patient-${index}`)
  const isCanary = Boolean(options.canaryEmail)
  const email = options.canaryEmail
    ? options.canaryEmail.toLowerCase()
    : `sim.patient.${slug}.${index}@simulator.autamedica.local`

  if (options.country === 'BR') {
    return {
      id: randomUUID(),
      role: 'patient',
      channel: options.channel,
      country: 'BR',
      email,
      fullName: `Paciente Sintético BR #${index}`,
      phone: `+5511999${String(100_000 + (seed % 899_999))}`,
      cpf: generateValidSyntheticCpf(seed),
      synthetic: !isCanary,
      canaryTagged: isCanary,
    }
  }

  return {
    id: randomUUID(),
    role: 'patient',
    channel: options.channel,
    country: 'AR',
    email,
    fullName: `Paciente Sintético AR #${index}`,
    phone: `+5491155${String(100_000 + (seed % 899_999))}`,
    dni: generateSyntheticDni(seed),
    genderCode: index % 2 === 0 ? 'F' : 'M',
    synthetic: !isCanary,
    canaryTagged: isCanary,
  }
}

export function createSyntheticDoctor(options: {
  readonly scenarioId: string
  readonly country: CountryCode
  readonly channel: Extract<ActorChannel, 'android' | 'web'>
  readonly index?: number
  readonly canaryEmail?: string
}): SyntheticIdentity {
  const index = options.index ?? 1
  const slug = options.scenarioId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const seed = hashSeed(`${options.scenarioId}-doctor-${index}`)
  const isCanary = Boolean(options.canaryEmail)
  const email = options.canaryEmail
    ? options.canaryEmail.toLowerCase()
    : `sim.doctor.${slug}.${index}@simulator.autamedica.local`

  if (options.country === 'BR') {
    return {
      id: randomUUID(),
      role: 'doctor',
      channel: options.channel,
      country: 'BR',
      email,
      fullName: `Dr. Sintético BR #${index}`,
      phone: `+5511988${String(100_000 + (seed % 899_999))}`,
      cpf: generateValidSyntheticCpf(seed + 77),
      licenseType: 'CRM',
      licenseNumber: String(100_000 + (seed % 899_999)),
      ufBrazil: 'SP',
      synthetic: !isCanary,
      canaryTagged: isCanary,
    }
  }

  return {
    id: randomUUID(),
    role: 'doctor',
    channel: options.channel,
    country: 'AR',
    email,
    fullName: `Dr. Sintético AR #${index}`,
    phone: `+5491144${String(100_000 + (seed % 899_999))}`,
    dni: generateSyntheticDni(seed + 77),
    licenseType: 'MN',
    licenseNumber: String(100_000 + (seed % 899_999)),
    synthetic: !isCanary,
    canaryTagged: isCanary,
  }
}

export function createSyntheticPharmacy(options: {
  readonly scenarioId: string
  readonly country: CountryCode
  readonly canaryEmail?: string
}): SyntheticIdentity {
  const slug = options.scenarioId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const isCanary = Boolean(options.canaryEmail)
  return {
    id: randomUUID(),
    role: 'pharmacy',
    channel: 'api',
    country: options.country,
    email: options.canaryEmail
      ? options.canaryEmail.toLowerCase()
      : `sim.pharmacy.${slug}@simulator.autamedica.local`,
    fullName:
      options.country === 'BR' ? 'Farmácia Express Piloto BR' : 'Farmacia Express Piloto AR',
    phone: options.country === 'BR' ? '+551133330001' : '+541144440001',
    pharmacyCode: options.country === 'BR' ? 'FARM-BR-SIM-01' : 'FARM-AR-SIM-01',
    synthetic: !isCanary,
    canaryTagged: isCanary,
  }
}

export function createSyntheticAdmin(options: {
  readonly scenarioId: string
  readonly country: CountryCode
  readonly canaryEmail?: string
}): SyntheticIdentity {
  const slug = options.scenarioId.toLowerCase().replace(/[^a-z0-9]/g, '')
  const isCanary = Boolean(options.canaryEmail)
  return {
    id: randomUUID(),
    role: 'admin',
    channel: 'web',
    country: options.country,
    email: options.canaryEmail
      ? options.canaryEmail.toLowerCase()
      : `sim.admin.${slug}@simulator.autamedica.local`,
    fullName: 'Operador Clínico Simulador',
    phone: '+541155550000',
    synthetic: !isCanary,
    canaryTagged: isCanary,
  }
}

function hashSeed(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash)
}
