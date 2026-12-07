// ES-448: desplazamiento y foco al navegar entre páginas públicas, en Chromium. La API se simula (no se escribe nada).
// Uso: PLAYWRIGHT_MODULE=<ruta de playwright> BASE=http://127.0.0.1:PUERTO node scripts/es448-check.cjs (build o dev con VITE_ENABLE_LANDING_V7=true).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
let fails = 0, checks = 0
const ok = (cond, name) => { checks++; if (!cond) { console.log(`FALLA ${name}`); fails++ } }

;(async () => {
  const browser = await chromium.launch()
  // hallazgos de QA en #505 (SOLO=qa corre únicamente esto)
  for (const [width, height] of [[375, 667], [320, 568]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    await page.addInitScript(() => localStorage.setItem('elv_lang', 'es'))
    await page.route('**/api/**', (r) => r.fulfill({ status: r.request().method() === 'POST' ? 201 : 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/login?mode=register'); await page.waitForSelector('form input[type="password"]')
    for (const input of await page.locator('form input:not([type="checkbox"])').all()) {
      const type = await input.getAttribute('type')
      await input.fill(type === 'email' ? 'sintetico@example.test' : type === 'password' ? 'Clave-sintetica-123' : 'Persona Sintética')
    }
    for (const box of await page.locator('form input[type="checkbox"]').all()) await box.check()
    await page.locator('form [type="submit"]').click()
    await page.waitForURL((u) => !u.search.includes('mode=register')); await page.waitForTimeout(900)
    const seen = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return { tag: document.activeElement.tagName, text: document.activeElement.textContent.trim().slice(0, 40), visible: Math.round(Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)), h: Math.round(r.height) } })
    ok(seen.tag !== 'BODY' && seen.visible >= Math.min(seen.h, 40), `QA-505-01 ${width}x${height}: el aviso de registro sigue a la vista (${JSON.stringify(seen)})`)
    await page.goto(BASE + '/privacidad'); await page.waitForSelector('.lgv7 h1')
    await page.locator('.cg-brand').click(); await page.waitForSelector('#main .v7-demo'); await page.waitForTimeout(600)
    ok(await page.evaluate(() => document.activeElement?.id === 'main' && scrollY === 0), `QA-505-02 ${width}x${height}: primera llegada a «/», arriba y con el foco en el contenido`)
    await page.close()
  }
  for (const [width, height] of process.env.SOLO === 'qa' ? [] : [[1366, 768], [390, 844]]) for (const lang of ['es', 'en']) for (const keyboard of [false, true]) {
    const tag = `${width} ${lang} ${keyboard ? 'teclado' : 'ratón'}`
    const page = await browser.newPage({ viewport: { width, height } })
    await page.addInitScript((l) => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    const y = () => page.evaluate(() => Math.round(scrollY))
    const bottom = async () => { await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })); await page.waitForTimeout(500); return y() }
    const follow = async (href) => {
      const link = page.locator(`a[href="${href}"]:visible`).last()
      if (keyboard) { await link.focus(); await page.keyboard.press('Enter') } else await link.click()
      await page.waitForURL((u) => u.pathname === href); await page.waitForTimeout(900)
    }
    const arrived = async (name) => {
      ok(await y() === 0, `${tag} ${name}: abre arriba (y=${await y()})`)
      const f = await page.evaluate(() => ({ id: document.activeElement?.id, outline: getComputedStyle(document.activeElement).outlineStyle }))
      ok(f.id === 'main' && f.outline === 'none', `${tag} ${name}: foco en el contenido, sin aro alrededor (${f.id || 'body'}, ${f.outline})`)
    }
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-demo'); await page.waitForTimeout(1200)
    const home = await bottom()
    await follow('/privacidad'); await page.waitForSelector('.lgv7 h1'); await arrived('portada → privacidad')

    await page.goBack(); await page.waitForSelector('.v7-demo'); await page.waitForTimeout(1200)
    ok(Math.abs(await y() - home) <= 2, `${tag} «atrás» conserva la posición de la portada (${await y()} vs ${home})`)
    await page.goForward(); await page.waitForSelector('.lgv7 h1'); await page.waitForTimeout(600)

    const legal = await bottom()
    await follow('/terminos'); await arrived('privacidad → términos')
    await page.goBack(); await page.waitForTimeout(900)
    ok(Math.abs(await y() - legal) <= 2, `${tag} «atrás» conserva la posición de privacidad (${await y()} vs ${legal})`)
    await bottom(); await follow('/manifiesto'); await arrived('privacidad → manifiesto')
    await bottom(); await follow('/manifiesto'); ok(await y() === 0, `${tag} el enlace a la misma página sube (y=${await y()})`)

    // ancla desde otra página: llega a la sección de la portada
    await page.goto(BASE + '/terminos'); await page.waitForSelector('.lgv7 h1')
    await bottom()
    const menu = page.locator('.cg-menubtn:visible')
    if (await menu.count()) { await menu.click(); await page.waitForTimeout(300) }
    const anchor = page.locator('a[href^="/#"]:visible').first()
    if (await anchor.count()) {
      const id = (await anchor.getAttribute('href')).slice(2)
      await anchor.click(); await page.waitForSelector(`#${id}`); await page.waitForTimeout(1500)
      const top = await page.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id)
      ok(top > -5 && top < 200 && await y() > 0, `${tag} enlace con ancla /#${id} llega a su sección (borde ${top}, y=${await y()})`)
    } else console.log(`AVISO ${tag}: sin enlace con ancla visible`)
    await page.close()
  }
  await browser.close()
  console.log(`${checks} comprobaciones, ${fails} fallos`); process.exit(fails ? 1 : 0)
})()
