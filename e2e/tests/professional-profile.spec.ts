import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { credentialsFor } from '../lib/target'

const copy = {
  es: {
    open: 'Mi perfil profesional', editSummary: 'Editar resumen', summary: 'Tu resumen', saveSummary: 'Guardar resumen',
    add: 'Añadir capacidad', text: '¿Cómo describes esta capacidad?', source: 'Evidencia para esta capacidad',
    saveClaim: 'Guardar capacidad', saved: 'Perfil guardado.', proof: 'Ver evidencia', openEvidence: 'Abrir evidencia',
    review: 'Requiere revisión', reviewWhy: 'Ver por qué', stale: 'Esta evidencia ya no respalda la capacidad.',
    refresh: 'Consultar lo guardado', conflict: 'Hay una versión más reciente del perfil. Conservamos lo que escribiste.',
    remove: 'Quitar', confirmRemove: 'Quitar del perfil',
    editClaim: 'Editar',
  },
  en: {
    open: 'My professional profile', editSummary: 'Edit summary', summary: 'Your summary', saveSummary: 'Save summary',
    add: 'Add a skill', text: 'How would you describe this skill?', source: 'Evidence for this skill',
    saveClaim: 'Save skill', saved: 'Profile saved.', proof: 'View evidence', openEvidence: 'Open evidence',
    review: 'Needs review', reviewWhy: 'See why', stale: 'This evidence no longer backs the skill.',
    refresh: 'Check the saved version', conflict: 'A newer version of your profile is available. Your changes are still here.',
    remove: 'Remove', confirmRemove: 'Remove from profile',
    editClaim: 'Edit',
  },
}

test('PIL-04 · editar el perfil privado, consultar una cita y revisar una fuente que pierde vigencia', async ({ page, baseURL }, info) => {
  const local = baseURL && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)
  test.skip(!local || process.env.E2E_PILOT_CAPABILITIES_STUB !== 'true', 'Requiere servidor local con Claude simulado')
  const mobile = info.project.name === 'movil'
  const lang = mobile ? 'en' : 'es'
  const c = copy[lang]
  const email = process.env.E2E_PILOT_MOBILE_EMAIL
  const password = process.env.E2E_PILOT_MOBILE_PASSWORD
  const credentials = mobile ? (email && password ? { email, password } : null) : credentialsFor('USER')
  test.skip(!credentials, 'Configura cuentas sintéticas independientes para escritorio y móvil')

  await page.addInitScript(language => localStorage.setItem('elv_lang', language), lang)
  await page.goto('/login')
  await page.locator('input[type=email]').fill(credentials!.email)
  await page.locator('input[type=password]').fill(credentials!.password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/app/**')
  const token = await page.evaluate(() => localStorage.getItem('elevation_token'))
  expect(token).toBeTruthy()
  const headers = { Authorization: `Bearer ${token}` }
  const profilePath = '/api/user/professional-profile'
  const consentPath = '/api/consents/evidence_ai'
  const getProfile = async () => {
    const response = await page.request.get(profilePath, { headers })
    expect(response.status()).toBe(200)
    return response.json()
  }
  const quote = 'Coordiné la entrega de cajas'
  const title = 'Entrega atrasada de prueba'
  const text = mobile ? 'I coordinated a delayed delivery.' : 'Coordiné una entrega que iba con retraso.'
  const nextSummary = mobile ? 'I help my team coordinate deliveries.' : 'Ayudo a mi equipo a coordinar entregas.'
  const revised = mobile ? 'I coordinate distribution tasks.' : 'Coordino tareas de distribución.'
  const payload = {
    title, situation: 'Organizamos un punto de entrega.', responsibility: { text: quote },
    actions: [{ text: 'Preparé una lista de turnos' }], delivered: { text: 'Una lista revisada.' },
    observedEffect: { known: false },
  }
  const created = await page.request.post('/api/evidence', { headers, data: { requestId: randomUUID(), status: 'confirmed', payload } })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  const evidencePath = `/api/evidence/${id}`

  async function acceptSource() {
    expect((await page.request.put(consentPath, { headers, data: { status: 'granted' } })).status()).toBe(200)
    const proposed = await page.request.post(evidencePath + '/capabilities/proposals', { headers, data: { version: 1, locale: lang } })
    expect(proposed.status()).toBe(200)
    const { skillKey, token: proposalToken, quote: excerpt, rationale } = (await proposed.json()).proposals[0]
    expect((await page.request.post(evidencePath + '/capabilities/accept', {
      headers, data: { version: 1, skillKey, token: proposalToken, quote: excerpt, rationale },
    })).status()).toBe(200)
    return skillKey
  }

  try {
    const initial = await getProfile()
    expect(initial).toMatchObject({ summary: '', claims: [] })
    const skillKey = await acceptSource()
    await page.goto('/app/evidence')
    const entry = page.getByRole('link', { name: c.open })
    await expect(entry).toBeVisible()
    await entry.click()
    await expect(page.getByRole('heading', { name: c.open, exact: true })).toBeVisible()
    const edit = page.getByRole('button', { name: c.editSummary })
    const summary = page.getByRole('textbox', { name: c.summary })
    const saveSummary = page.getByRole('button', { name: c.saveSummary })
    await edit.click()
    await summary.fill(nextSummary)
    const latest = await getProfile()
    expect((await page.request.put(profilePath, {
      headers, data: { expectedVersion: latest.version, summary: 'Concurrent synthetic summary', claims: [] },
    })).status()).toBe(200)
    await saveSummary.click()
    await expect(page.getByText(c.conflict, { exact: true })).toBeVisible()
    await expect(summary).toHaveValue(nextSummary)
    await expect(saveSummary).toBeDisabled()
    await page.getByRole('button', { name: c.refresh }).click()
    await expect(page.getByText('Concurrent synthetic summary', { exact: true })).toBeVisible()
    await saveSummary.click()
    await expect(page.getByText(c.saved, { exact: true })).toBeVisible()

    await page.getByRole('button', { name: c.add, exact: true }).click()
    await page.getByRole('textbox', { name: c.text }).fill(text)
    await page.getByRole('combobox', { name: c.source }).selectOption(`${id}:1:${skillKey}`)
    await page.getByRole('button', { name: c.saveClaim }).click()
    await expect(page.getByText(text, { exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByText(nextSummary, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: c.proof }).click()
    await expect(page.getByText(quote, { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: c.openEvidence })).toHaveAttribute('href', `/app/evidence/${id}`)

    if (mobile) {
      expect((await page.request.put(consentPath, { headers, data: { status: 'revoked' } })).status()).toBe(200)
      await acceptSource()
    } else {
      expect((await page.request.put(evidencePath, {
        headers, data: { requestId: randomUUID(), baseVersion: 1, status: 'draft', payload },
      })).status()).toBe(201)
    }
    await page.reload()
    await expect(page.getByText(c.review, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: c.reviewWhy }).click()
    await expect(page.getByText(c.stale, { exact: false })).toBeVisible()
    await expect(page.getByText(quote, { exact: true })).toHaveCount(0)
    await edit.click()
    await summary.fill(revised)
    await saveSummary.click()
    await expect(page.getByText(revised, { exact: true })).toBeVisible()
    await expect(page.getByText(text, { exact: true })).toBeVisible()
    if (mobile) {
      await page.getByRole('button', { name: `${c.editClaim} · ${text}`, exact: true }).click()
      await page.getByRole('combobox', { name: c.source }).selectOption(`${id}:1:${skillKey}`)
      await page.getByRole('button', { name: c.saveClaim }).click()
      await expect(page.getByText(c.review, { exact: true })).toHaveCount(0)
      await expect(page.getByText(quote, { exact: true })).toBeVisible()
    }
    await page.getByRole('button', { name: `${c.remove} · ${text}`, exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: c.confirmRemove }).click()
    await expect(page.getByText(text, { exact: true })).toHaveCount(0)
    expect((await page.request.get(evidencePath, { headers })).status()).toBe(200)
  } finally {
    const response = await page.request.get(profilePath, { headers })
    if (response.ok()) {
      const current = await response.json()
      await page.request.put(profilePath, { headers, data: { expectedVersion: current.version, summary: '', claims: [] } })
    }
    await page.request.delete(evidencePath, { headers })
    await page.request.put(consentPath, { headers, data: { status: 'revoked' } })
  }
})
