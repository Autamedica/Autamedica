import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  createSyntheticDoctor,
  createSyntheticPatient,
  generateSyntheticDni,
  generateValidSyntheticCpf,
  isValidCpf,
} from '../fixtures/synthetic-identities'

describe('Synthetic Clinical Identities & k6 Safety Guard', () => {
  it('generates mathematically valid Mod-11 Brazilian CPFs and rejects invalid ones', () => {
    for (let seed = 1; seed <= 100; seed += 1) {
      const cpf = generateValidSyntheticCpf(seed * 7919)
      expect(cpf).toMatch(/^\d{11}$/)
      expect(isValidCpf(cpf)).toBe(true)
    }

    expect(isValidCpf('11111111111')).toBe(false)
    expect(isValidCpf('00000000000')).toBe(false)
    expect(isValidCpf('12345678900')).toBe(false)
    expect(isValidCpf('12345')).toBe(false)
  })

  it('creates isolated AR and BR synthetic personas with non-colliding test documents', () => {
    const arPatient = createSyntheticPatient({
      scenarioId: 'SIM-2026-000123',
      country: 'AR',
      channel: 'android',
    })
    expect(arPatient.dni).toMatch(/^9\d{7}$/)
    expect(arPatient.cpf).toBeUndefined()
    expect(arPatient.genderCode).toBeDefined()

    const brPatient = createSyntheticPatient({
      scenarioId: 'SIM-2026-000123',
      country: 'BR',
      channel: 'android',
    })
    expect(brPatient.cpf).toBeDefined()
    expect(isValidCpf(brPatient.cpf ?? '')).toBe(true)
    expect(brPatient.dni).toBeUndefined()

    const brDoctor = createSyntheticDoctor({
      scenarioId: 'SIM-2026-000123',
      country: 'BR',
      channel: 'web',
    })
    expect(brDoctor.licenseType).toBe('CRM')
    expect(brDoctor.ufBrazil).toBe('SP')

    const arDni = generateSyntheticDni(42)
    expect(arDni.length).toBe(8)
  })

  it('embeds fail-closed production refusal inside the k6 concurrency script', () => {
    const k6Path = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../scenarios/concurrency/k6-clinical-load.js',
    )
    const content = readFileSync(k6Path, 'utf8')
    expect(content).toContain('FORBIDDEN_PROD_PATTERNS')
    expect(content).toContain('autamedica\\.com')
    expect(content).toContain('qxjjrpksmwwrmubhvjew')
    expect(content).toContain('HARD-BLOCKED against production')
  })
})
