import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { credentialsFor } from '../lib/target'

const copy = {
  es: {
    permission: 'Autorizar análisis con Claude', generate: 'Sugerir capacidades', edit: /Editar explicación/,
    accept: 'Aceptar', reject: 'Rechazar', revoke: 'Retirar permiso', revokeConfirm: 'Retirar permiso y borrar',
    accepted: 'Capacidades aceptadas', proposal: 'Sugerencia de IA',
    failure: 'No pudimos generar sugerencias. Puedes volver a intentarlo.',
  },
  en: {
    permission: 'Allow analysis with Claude', generate: 'Suggest skills', edit: /Edit explanation/,
    accept: 'Accept', reject: 'Reject', revoke: 'Withdraw permission', revokeConfirm: 'Withdraw permission and delete',
    accepted: 'Accepted skills', proposal: 'AI suggestion',
    failure: 'We could not generate suggestions. You can try again.',
  },
}

test('PIL-03 · autorizar, citar, editar, aceptar, rechazar y retirar el permiso', async ({ page, baseURL }, info) => {
  const local = baseURL && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)
  test.skip(!local || process.env.E2E_PILOT_CAPABILITIES_STUB !== 'true', 'Requiere una app local con el proveedor de IA simulado')
  const mobile = info.project.name === 'movil'
  const lang = mobile ? 'en' : 'es'
  const c = copy[lang]
  const mobileEmail = process.env.E2E_PILOT_MOBILE_EMAIL
  const mobilePassword = process.env.E2E_PILOT_MOBILE_PASSWORD
  const credentials = mobile ? (mobileEmail && mobilePassword ? { email: mobileEmail, password: mobilePassword } : null) : credentialsFor('USER')
  test.skip(!credentials, 'Configura cuentas sintéticas separadas en E2E_USER_* y E2E_PILOT_MOBILE_*')

  await page.addInitScript(language => localStorage.setItem('elv_lang', language), lang)
  await page.goto('/login')
  await page.locator('input[type=email]').fill(credentials!.email)
  await page.locator('input[type=password]').fill(credentials!.password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/app/**')
  const token = await page.evaluate(() => localStorage.getItem('elevation_token'))
  expect(token).toBeTruthy()
  const headers = { Authorization: `Bearer ${token}` }
  const quote = 'Coordiné la entrega de cajas'
  const otherQuote = 'Preparé una lista de turnos'
  const revised = 'Coordiné la entrega de cajas para el equipo.'
  const consentPath = '/api/consents/evidence_ai'
  const created = await page.request.post('/api/evidence', {
    headers,
    data: {
      requestId: randomUUID(),
      status: 'confirmed',
      payload: {
        title: 'Evidencia sintética de capacidades', situation: 'Organizamos un punto de recogida.',
        responsibility: { text: quote }, actions: [{ text: otherQuote }],
        delivered: { text: 'Una lista revisada.' }, observedEffect: { known: false },
      },
    },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const detail = `/app/evidence/${id}`
  const api = `/api/evidence/${id}/capabilities`
  let generations = 0
  page.on('request', request => { if (new URL(request.url()).pathname === api + '/proposals') generations++ })

  try {
    expect((await page.request.put(consentPath, { headers, data: { status: 'revoked' } })).status()).toBe(200)
    await page.goto(detail)
    const allow = page.getByRole('button', { name: c.permission })
    const generate = page.getByRole('button', { name: c.generate })
    await expect(allow).toBeVisible()
    await expect(generate).toHaveCount(0)
    await allow.click()
    await expect(generate).toBeEnabled()
    expect(generations).toBe(0)
    await page.route('**/capabilities/proposals', route => route.abort(), { times: 1 })
    await generate.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText(c.failure, { exact: true })).toBeVisible()
    await generate.click()

    const first = page.getByRole('article').filter({ has: page.getByText(quote, { exact: true }) }).filter({ hasText: c.proposal })
    const other = page.getByRole('article').filter({ has: page.getByText(otherQuote, { exact: true }) }).filter({ hasText: c.proposal })
    await expect(first).toBeVisible()
    await expect(other).toBeVisible()
    await first.getByRole('textbox', { name: c.edit }).fill(revised)
    await first.getByRole('button', { name: c.accept, exact: true }).click()
    await expect(page.getByRole('heading', { name: c.accepted })).toBeVisible()
    await other.getByRole('button', { name: c.reject, exact: true }).click()
    await expect(other).toHaveCount(0)
    expect(generations).toBe(2)

    await page.reload()
    await expect(page.getByText(revised, { exact: true })).toBeVisible()
    const persisted = await (await page.request.get(api, { headers })).json()
    expect(persisted.accepted.map((item: { quote: string }) => item.quote)).toEqual([quote])
    if (mobile) {
      expect((await page.request.delete(`/api/evidence/${id}`, { headers })).status()).toBe(200)
      await page.goto('/app/evidence')
      await expect(page.getByText('You have no saved evidence yet.', { exact: true })).toBeVisible()
    }
    const revoke = page.getByRole('button', { name: c.revoke, exact: true })
    await expect(revoke).toBeVisible()
    await revoke.click()
    await page.getByRole('dialog').getByRole('button', { name: c.revokeConfirm, exact: true }).click()
    await expect(page.getByText(revised, { exact: true })).toHaveCount(0)
    if (mobile) {
      await expect(page.getByText('Permission withdrawn.', { exact: true })).toBeVisible()
      const consent = await (await page.request.get('/api/consents', { headers })).json()
      expect(consent.consents.find((item: { purpose: string }) => item.purpose === 'evidence_ai').status).toBe('revoked')
    } else {
      await expect(allow).toBeVisible()
      const after = await (await page.request.get(api, { headers })).json()
      expect(after).toMatchObject({ consent: false, accepted: [] })
    }
  } finally {
    await page.request.put(consentPath, { headers, data: { status: 'revoked' } })
    await page.request.delete(`/api/evidence/${id}`, { headers })
  }
})
