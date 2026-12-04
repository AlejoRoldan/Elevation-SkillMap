// ES-409: declaración de 18 años o más en /login?mode=register y /accept-invitation. Chromium, API simulada, DATOS SINTÉTICOS (el servidor real lo prueba backend/test/integration/es-409-postgres.cjs).
// Uso: BASE=http://127.0.0.1:PUERTO PLAYWRIGHT_MODULE=<playwright> AXE_PATH=<axe.min.js> node scripts/es409-check.cjs
const assert = require('node:assert/strict'); const fs = require('node:fs')
;(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE); const base = process.env.BASE; const browser = await chromium.launch(); const axeSource = fs.readFileSync(process.env.AXE_PATH, 'utf8')
  const T = { es: { label: 'Declaro que tengo 18 años o más.', help: 'ni pedimos tu fecha de nacimiento', err: 'Para crear tu cuenta debes declarar que tienes 18 años o más.', changed: 'La declaración de edad cambió.' },
    en: { label: 'I declare that I am 18 or older.', help: 'ask for your date of birth', err: 'To create your account you need to declare that you are 18 or older.', changed: 'The age declaration changed.' } }
  const SCREENS = [['registro', '/login?mode=register', 'access', '**/api/register'], ['invitacion', '/accept-invitation#token=' + 'a'.repeat(43), 'invite', '**/api/invitations/accept']]
  const results = []; const fails = []
  const axe = async page => { await page.addScriptTag({ content: axeSource }); return page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }, rules: { 'target-size': { enabled: true } } })).violations.map(v => v.id + ' ' + v.nodes.length)) }
  const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  for (const [screen, path, prefix, api] of SCREENS) for (const lang of ['es', 'en']) for (const w of [320, 390, 1360]) for (const scheme of ['light', 'dark']) { if (process.env.ONLY && !`${screen} ${lang} ${w}px ${scheme}`.includes(process.env.ONLY)) continue
    const tag = `${screen} ${lang} ${w}px ${scheme}`; const c = T[lang]; const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, colorScheme: scheme }); const page = await ctx.newPage(); const posts = []; let reply = { status: 201, json: {} }
    try {
      await page.addInitScript(l => localStorage.setItem('elv_lang', l), lang)
      await page.route('**/api/**', r => r.fulfill({ json: [] })); await page.route(api, r => { posts.push(r.request().postDataJSON()); return r.fulfill(reply) })
      await page.goto(base + path, { waitUntil: 'networkidle' }); const adult = page.locator('#access-adult'); const terms = page.locator('#access-terms'); await adult.waitFor()
      assert.equal(await adult.isChecked(), false, 'sin premarcar'); assert.equal(await terms.isChecked(), false)
      assert.equal(await page.locator('label[for="access-adult"]').innerText(), c.label); assert.ok((await page.locator('#access-adult-help').innerText()).includes(c.help))
      assert.ok(await page.evaluate(() => !!(document.getElementById('access-adult').compareDocumentPosition(document.getElementById('access-terms')) & Node.DOCUMENT_POSITION_FOLLOWING)), 'la edad va antes que los términos')
      assert.equal(await page.locator('input[type="date"]').count(), 0, 'sin fecha de nacimiento')
      assert.deepEqual(await axe(page), [], 'axe inicial'); assert.ok(await fits(page), 'sin desborde')
      const fill = async () => { await page.locator(`#${prefix}-name`).fill('Persona Sintética'); if (prefix === 'access') await page.locator('#access-email').fill('persona@example.invalid'); await page.locator(`#${prefix}-password`).fill('Clave-Sintetica-2026!') }
      await fill(); await terms.check(); await page.locator('form button[type="submit"]').click(); await page.getByText(c.err).waitFor()
      assert.equal(posts.length, 0, 'sin la declaración no se envía'); assert.equal(await page.evaluate(() => document.activeElement.id), 'access-adult', 'foco en la casilla de edad')
      assert.equal(await adult.getAttribute('aria-invalid'), 'true'); assert.equal(await adult.getAttribute('aria-describedby'), 'access-adult-help access-adult-error')
      assert.equal(await terms.isChecked(), true, 'la otra casilla se conserva'); assert.deepEqual(await axe(page), [], 'axe con error'); assert.ok(await fits(page), 'sin desborde con error')
      await page.keyboard.press('Space'); assert.equal(await adult.isChecked(), true, 'Espacio marca'); assert.equal(await page.getByText(c.err).count(), 0, 'marcar limpia el error')
      assert.equal(await terms.isChecked(), true); await page.keyboard.press('Space'); assert.equal(await adult.isChecked(), false); await page.locator('label[for="access-adult"]').click(); assert.equal(await adult.isChecked(), true, 'clic en la etiqueta')
      await terms.uncheck(); assert.equal(await adult.isChecked(), true, 'son independientes'); await terms.check()
      for (const code of ['adult_required', 'adult_not_declared', 'adult_version_invalid']) {
        reply = { status: 400, json: { code, error: 'x' } }; await page.locator('form button[type="submit"]').click(); await page.getByText(c.err).waitFor(); await page.waitForFunction(() => document.activeElement?.id === 'access-adult')
        await adult.uncheck(); await adult.check()
      }
      reply = { status: 400, json: { code: 'adult_version_mismatch', error: 'x' } }; await page.locator('form button[type="submit"]').click(); await page.getByRole('alert').filter({ hasText: c.changed }).waitFor(); assert.equal(await page.locator(`#${prefix}-name`).inputValue(), 'Persona Sintética', 'lo escrito se conserva')
      reply = { status: 201, json: {} }; const sentBefore = posts.length; await page.locator('form button[type="submit"]').click(); await page.waitForTimeout(500)
      assert.equal(posts.length, sentBefore + 1); const sent = posts.at(-1); assert.equal(sent.declaredAdult, true); assert.equal(sent.adultDeclarationVersion, '2026-11-v1'); assert.ok(!Object.keys(sent).some(k => /birth|nacimiento|age$/i.test(k)))
      if (screen === 'registro') { await page.locator('.ac-secondary button').click(); await adult.waitFor(); assert.equal(await adult.isChecked(), false, 'al volver a crear cuenta está sin marcar') }
      results.push('PASS ' + tag)
    } catch (e) { fails.push(tag); results.push('FAIL ' + tag + ' → ' + (e.stack.match(/es409-check\.cjs:\d+/) || [''])[0] + ' ' + e.message.split('\n')[0]) }
    await ctx.close()
  }
  console.log(results.filter(r => r.startsWith('FAIL')).join('\n')); console.log(`${results.length - fails.length}/${results.length} OK`); await browser.close(); if (fails.length && !process.env.EXPECT_FAIL) process.exitCode = 1
})()
