import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('ES-431 · retomar un borrador y confirmar su versión', async ({ page, baseURL }, info) => {
  const local = baseURL && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)
  test.skip(!local, 'Requiere una base local desechable para registrar una cuenta sintética')
  const lang = info.project.name === 'movil' ? 'en' : 'es'
  const text = lang === 'es' ? {
    back: 'Volver al inicio', save: 'Guardar borrador', saved: 'Borrador guardado',
    resume: 'Retomar borrador', list: 'Volver a mis evidencias', retry: 'Reintentar',
    review: 'Revisar para confirmar', confirm: 'Confirmar evidencia', confirmed: 'Evidencia confirmada',
    detail: 'Ver detalle e historial', invalid: 'Revisa los campos indicados.',
  } : {
    back: 'Back to dashboard', save: 'Save draft', saved: 'Draft saved',
    resume: 'Resume draft', list: 'Back to my evidence', retry: 'Retry',
    review: 'Review before confirming', confirm: 'Confirm evidence', confirmed: 'Evidence confirmed',
    detail: 'View details and history', invalid: 'Check the highlighted fields.',
  }
  const email = `es-431-${randomUUID()}@example.com`
  const password = `Prueba!${randomUUID()}A2`
  const signup = await page.request.post('/api/register', {
    data: { email, password, name: 'Participante de prueba', acceptedTerms: true, termsVersion: '2026-11-v2', declaredAdult: true, adultDeclarationVersion: '2026-11-v1' },
  })
  expect(signup.status()).toBe(201)
  await page.addInitScript(language => localStorage.setItem('elv_lang', language), lang)
  await page.goto('/login')
  await page.locator('input[type=email]').fill(email)
  await page.locator('input[type=password]').fill(password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/app/onboarding')
  await page.locator('input[name=entry][value=professional]').check()
  await page.locator('#preferredLanguage').selectOption(lang)
  await page.locator('form button[type=submit]').click()
  await page.getByRole('button', { name: text.back, exact: true }).click()
  await page.waitForURL('**/app/dashboard')
  await page.goto('/app/evidence/new')

  const title = 'Entrega del equipo / Team delivery'
  const situation = 'Preparamos una entrega ficticia / We prepared a fictional delivery'
  await page.locator('#title').fill(title)
  await page.locator('#situation').fill(situation)
  const save = page.getByRole('button', { name: text.save, exact: true })
  await expect(save).toHaveAccessibleDescription(/Mis evidencias|My evidence/)
  await page.route('**/api/evidence', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await save.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByText(situation, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: text.retry, exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: text.saved, exact: true })).toBeFocused()

  await page.locator('.pg-card').getByRole('link', { name: text.list, exact: true }).press('Enter')
  await page.waitForURL('**/app/evidence')
  await page.reload()
  const draft = page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(draft).toHaveCount(1)
  await draft.getByRole('link', { name: `${text.resume}: ${title}`, exact: true }).press('Enter')
  await expect(page.locator('#situation')).toHaveValue(situation)

  const review = page.getByRole('button', { name: text.review, exact: true })
  await review.press('Enter')
  await expect(page.getByRole('alert')).toContainText(text.invalid)
  await expect(page.locator('#situation')).toHaveValue(situation)
  await page.locator('#responsibility').fill('Coordiné al equipo / I coordinated the team')
  await page.locator('#actions-0').fill('Preparé el plan / I prepared the plan')
  await page.locator('#delivered').fill('Un plan de entrega / A delivery plan')
  await page.locator('input[name=effect][value=unknown]').check()
  await review.press('Enter')
  await expect(page.getByRole('heading', { name: text.review, exact: true })).toBeFocused()
  const confirm = page.getByRole('button', { name: text.confirm, exact: true })
  await expect(confirm).toBeDisabled()
  await expect(confirm).toHaveAccessibleDescription(/como confirmada|as confirmed/)
  await page.getByRole('checkbox').check()
  await confirm.press('Enter')
  await expect(page.getByRole('heading', { name: text.confirmed, exact: true })).toBeFocused()
  await page.getByRole('link', { name: text.detail, exact: true }).press('Enter')
  await expect(page).toHaveURL(/\/app\/evidence\/\d+$/)
  await page.reload()
  const current = page.getByRole('article').filter({ has: page.getByRole('heading', { name: lang === 'es' ? 'Versión vigente' : 'Current version' }) })
  await expect(current).toContainText(lang === 'es' ? 'Confirmada' : 'Confirmed')
  await expect(current.getByText(situation, { exact: true })).toBeVisible()
})
