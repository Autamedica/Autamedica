import { expect, test, type Page } from '@playwright/test'

/**
 * Browser-level contract with a mocked API. No real doctor, patient, clinic,
 * clinical data, prescription provider, Supabase write, or videoconference.
 */
async function waitForPharmacyHydration(page: Page): Promise<void> {
  // Wait for the actual PharmacyExpressConsultation React island to hydrate.
  await page.waitForFunction(() => [...document.querySelectorAll('astro-island')].some(
    (island) => (
      island.getAttribute('component-export') === 'PharmacyExpressConsultation' ||
      island.getAttribute('component-url')?.includes('PharmacyExpressConsultation')
    ) && !island.hasAttribute('ssr'),
  ), null, { timeout: 15000 })
}

test.describe('Pharmacy intake AR/BR clinical country', () => {
  const cases = [
    { country: 'AR', countryLabel: 'Argentina', currency: 'ARS', nameLabel: 'Nombre y apellido', reasonOption: 'Dolor / malestar', submitLabel: 'Continuar',
      document: '38123456', phone: '+5491122223333', docField: 'patientDni', absentField: 'patientCpf' },
    { country: 'BR', countryLabel: 'Brasil', currency: 'BRL', nameLabel: 'Nome completo', reasonOption: 'Dor / mal-estar', submitLabel: 'Iniciar consulta',
      document: '11144477735', phone: '+5551999998888', docField: 'patientCpf', absentField: 'patientDni' },
  ] as const

  for (const c of cases) {
    test(`submits ${c.docField} with the currency of ${c.country} and reaches waiting state`, async ({ page }) => {
      let receivedBody: Record<string, unknown> | null = null
      await page.route('**/api/pharmacy/dispatch/request', async (route) => {
        receivedBody = route.request().postDataJSON() as Record<string, unknown>
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data: {
              request: { id: '11111111-1111-4111-8111-111111111111', status: 'searching',
                care_country: c.country, cloudflare_room_id: 'cf-room-synthetic-ci' },
              cloudflare_room_id: 'cf-room-synthetic-ci',
              accessToken: 'synthetic-not-real-guest-token',
            },
          }),
        })
      })
      await page.route('**/api/pharmacy/dispatch/11111111-1111-4111-8111-111111111111**', async route => {
        await route.fulfill({
          status: 200, contentType: 'application/json',
          body: JSON.stringify({
            success: true, data: { request: { status: 'searching',
              care_country: c.country, cloudflare_room_id: 'cf-room-synthetic-ci' }, doctor: null },
          }),
        })
      })

      await page.route('**/rest/v1/rpc/get_country_on_duty_capacity', async (route) => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: '1' })
      })
      await page.goto('/farmacia/solicitar')
      await waitForPharmacyHydration(page)
      await expect(page.getByRole('heading', { name: /Consulta médica/ })).toBeVisible()
      await page.getByText(c.countryLabel, { exact: true }).click()
      await expect(page.getByRole('radio', { name: c.countryLabel })).toBeChecked()
      await page.getByRole('textbox', { name: 'DNI / CPF', exact: true }).fill(c.document)
      if (c.country === 'AR') await page.getByLabel('Sexo según DNI').selectOption('F')
      await page.getByLabel(c.nameLabel).fill('PACIENTE SINTETICO TEST')
      await page.getByLabel('WhatsApp').fill(c.phone)
      await page.getByRole('button', { name: c.reasonOption }).click()
      if (c.country === 'BR') await page.getByRole('checkbox').check()
      await page.getByRole('button', { name: c.submitLabel }).click()
      await expect.poll(() => receivedBody !== null, { timeout: 10000 }).toBe(true)
      // The mocked API must be reached before any waiting-state assertion.
      await expect(page.getByText('Buscando médico')).toBeVisible({ timeout: 10000 })

      expect(receivedBody).not.toBeNull()
      const body = receivedBody as Record<string, unknown> | null
      expect(body?.careCountry).toBe(c.country)
      expect(body?.currency).toBe(c.currency)
      expect(body?.[c.docField]).toBe(c.document)
      expect(body?.[c.absentField]).toBeUndefined()
      expect(body?.patientName).toBe('PACIENTE SINTETICO TEST')
      expect(body?.patientPhone).toBe(c.phone)
      expect(body?.symptomSummary).toBe(c.reasonOption)
    })
  }

  test('preserves a physical QR source from the landing URL into the dispatch request', async ({ page }) => {
    let receivedBody: Record<string, unknown> | null = null
    await page.route('**/rest/v1/rpc/get_country_on_duty_capacity', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '1' })
    })
    await page.route('**/api/pharmacy/dispatch/request', async (route) => {
      receivedBody = route.request().postDataJSON() as Record<string, unknown>
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            request: { id: '22222222-2222-4222-8222-222222222222', status: 'searching',
              care_country: 'BR', cloudflare_room_id: 'cf-room-qr-source-ci' },
            cloudflare_room_id: 'cf-room-qr-source-ci',
            accessToken: 'synthetic-qr-source-token',
          },
        }),
      })
    })
    await page.route('**/api/pharmacy/dispatch/22222222-2222-4222-8222-222222222222**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: { request: { status: 'searching', care_country: 'BR', cloudflare_room_id: 'cf-room-qr-source-ci' }, doctor: null },
        }),
      })
    })

    await page.goto('/farmacia/solicitar?careCountry=BR&qr=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
    await waitForPharmacyHydration(page)
    await page.getByRole('textbox', { name: 'DNI / CPF', exact: true }).fill('38123456')
    await page.getByLabel('Nome completo').fill('PACIENTE SINTETICO TEST')
    await page.getByLabel('WhatsApp').fill('+5551999998888')
    await page.getByRole('button', { name: 'Dor / mal-estar' }).click()
    await page.getByRole('checkbox').check()
    await page.getByRole('button', { name: 'Iniciar consulta' }).click()
    await expect.poll(() => receivedBody !== null, { timeout: 10000 }).toBe(true)

    expect(receivedBody).toMatchObject({
      careCountry: 'BR',
      currency: 'BRL',
      patientDni: '38123456',
      lgpdConsent: true,
      telemedicineConsent: true,
      qrToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    })
    expect(receivedBody).not.toHaveProperty('patientCpf')
    expect(receivedBody).not.toHaveProperty('patientGenderCode')
  })

  test('Jordan QR defaults to Brazil, Portuguese and BRL even with a Spanish browser', async ({ page }) => {
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'es-AR,es;q=0.9' })
    await page.goto('/farmacia/solicitar?ref=JORDAN')
    await waitForPharmacyHydration(page)

    await expect(page.getByRole('heading', { name: 'Consulta médica de plantão', exact: true })).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)
    await expect(page.getByText(/\bBRL\b/)).toBeVisible()
    await expect(page.getByRole('checkbox', { name: /LGPD/ })).toBeVisible()
    await page.getByRole('textbox', { name: 'DNI / CPF', exact: true }).fill('38123456')
    await expect(page.getByLabel('Sexo según DNI')).toHaveCount(0)
  })

  test('explicit Argentine QR keeps Spanish and ARS for both DNI and CPF despite Jordan attribution', async ({ page }) => {
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'pt-BR,pt;q=0.9' })
    await page.goto('/farmacia/solicitar?ref=JORDAN&careCountry=AR')
    await waitForPharmacyHydration(page)

    await expect(page.getByRole('heading', { name: 'Consulta médica', exact: true })).toBeVisible()
    await expect(page.getByRole('radio')).toHaveCount(0)
    const document = page.getByRole('textbox', { name: 'DNI / CPF', exact: true })
    await document.fill('38123456')
    await expect(page.getByLabel('Sexo según DNI (opcional)')).toBeVisible()
    await document.fill('11144477735')
    await expect(page.getByLabel('Sexo según DNI')).toHaveCount(0)
    await expect(page.getByRole('checkbox', { name: /LGPD/ })).toHaveCount(0)
    await expect(page.getByText(/\bARS\b/)).toBeVisible()
  })

  test('does not display a national document field until clinical country is selected', async ({ page }) => {
    let postCount = 0
    await page.route('**/api/pharmacy/dispatch/request', async (route) => {
      postCount++
      await route.abort()
    })
    await page.goto('/farmacia/solicitar')
    await waitForPharmacyHydration(page)
    await expect(page.getByRole('heading', { name: /Consulta médica/ })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'DNI' })).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'CPF' })).toHaveCount(0)
    await page.getByLabel('Nombre y apellido').fill('PACIENTE SINTETICO TEST')
    await page.getByLabel('WhatsApp').fill('+5491122223333')
    await page.getByRole('button', { name: 'Dolor / malestar' }).click()
    await expect(page.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    await expect(page.getByRole('textbox', { name: 'DNI' })).toHaveCount(0)
    await expect(page.getByRole('textbox', { name: 'CPF' })).toHaveCount(0)
    await expect(page.getByText('Buscando médico')).toHaveCount(0)
    expect(postCount).toBe(0)
  })
})
