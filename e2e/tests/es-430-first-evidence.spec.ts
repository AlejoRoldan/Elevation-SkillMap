import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('ES-430 · una cuenta nueva encuentra y guarda su primera evidencia desde el panel', async ({ page, baseURL }, info) => {
  const local = baseURL && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(baseURL).hostname)
  test.skip(!local, 'Requiere una base local desechable para registrar una cuenta sintética')
  const lang = info.project.name === 'movil' ? 'en' : 'es'
  const text = lang === 'es'
    ? { action: 'Nueva evidencia', title: 'Título', situation: 'Situación', save: 'Guardar borrador', saved: 'Borrador guardado', list: 'Mis evidencias' }
    : { action: 'New evidence', title: 'Title', situation: 'Situation', save: 'Save draft', saved: 'Draft saved', list: 'My evidence' }
  const login = { email: `es-430-${randomUUID()}@example.com`, password: `Prueba!${randomUUID()}A2` }
  const signup = await page.request.post('/api/register', {
    data: { ...login, name: 'Participante de prueba', acceptedTerms: true, termsVersion: '2026-11-v2', declaredAdult: true, adultDeclarationVersion: '2026-11-v1' },
  })
  expect(signup.status()).toBe(201)

  await page.addInitScript(language => localStorage.setItem('elv_lang', language), lang)
  await page.goto('/login')
  await page.locator('input[type=email]').fill(login.email)
  await page.locator('input[type=password]').fill(login.password)
  await page.locator('button[type=submit]').click()
  await page.waitForURL('**/app/onboarding')
  await page.locator('input[name=entry][value=professional]').check()
  await page.locator('#preferredLanguage').selectOption(lang)
  await page.locator('form button[type=submit]').click()
  await page.getByRole('button', { name: lang === 'es' ? 'Volver al inicio' : 'Back to dashboard', exact: true }).click()
  await page.waitForURL('**/app/dashboard')

  const start = page.getByRole('main').getByRole('link', { name: text.action, exact: true })
  await expect(start).toBeInViewport({ ratio: 1 })
  await expect(start).toHaveAttribute('href', '/app/evidence/new')
  await start.press('Enter')
  await page.waitForURL('**/app/evidence/new')
  await expect(page.getByRole('heading', { name: text.action, exact: true })).toBeVisible()
  const title = lang === 'es' ? 'Coordiné una entrega' : 'I coordinated a delivery'
  await page.getByRole('textbox', { name: new RegExp('^' + text.title) }).fill(title)
  await page.getByRole('textbox', { name: new RegExp('^' + text.situation) }).fill('Situación ficticia / Fictional situation')
  const saved = page.waitForResponse(response => response.url().endsWith('/api/evidence') && response.request().method() === 'POST')
  await page.getByRole('button', { name: text.save, exact: true }).click()
  expect((await saved).status()).toBe(201)
  await expect(page.getByRole('heading', { name: text.saved, exact: true })).toBeFocused()

  await page.goto('/app/evidence')
  await page.reload()
  await expect(page.getByRole('heading', { name: text.list, exact: true })).toBeVisible()
  await expect(page.getByText(title, { exact: true })).toBeVisible()
})
