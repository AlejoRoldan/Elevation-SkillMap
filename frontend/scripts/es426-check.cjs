// ES-426: pie legal, título y área táctil de la portada v7 en Chromium. Uso: BASE=http://127.0.0.1:PUERTO node scripts/es426-check.cjs (con las tres banderas o solo la de la v7, como en el piloto).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
let fails = 0
const ok = (cond, name) => { console.log(`${cond ? 'OK ' : 'FALLA '} ${name}`); if (!cond) fails++ }
;(async () => {
  const browser = await chromium.launch()
  for (const lang of ['es', 'en']) for (const width of [1440, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    await page.addInitScript(l => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/')
    await page.waitForSelector('.v7-ft a')
    const tag = `${lang} ${width}`
    ok(await page.title() === (lang === 'es' ? 'Elevation — Reconoce tu camino' : 'Elevation — Recognise your path'), `${tag} título`)
    const links = await page.$$eval('.v7-ft a, .v7-notice a, .v7-final p a', els => els.map(a => ({ href: a.getAttribute('href'), text: a.textContent, h: a.getBoundingClientRect().height })))
    ok(['/privacidad', '/terminos', '/manifiesto'].every(h => links.some(l => l.href === h)) && links.every(l => l.text && !l.text.startsWith('landing.')), `${tag} enlaces ${links.map(l => l.text).join(' | ')}`)
    ok(links.length >= 4 && links.every(l => l.h >= 44), `${tag} alturas ${links.map(l => Math.round(l.h)).join(',')}`)
    ok(await page.isVisible('#privacidad h2') && await page.$$eval('#privacidad', e => e.length) === 1, `${tag} privacidad en palabras simples visible, ancla única`)
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tag} sin desborde`)
    if (process.env.AXE_PATH) {
      await page.addScriptTag({ path: process.env.AXE_PATH })
      const v = await page.evaluate(async () => (await window.axe.run('.v7-ft')).violations.map(x => x.id))
      ok(v.length === 0, `${tag} axe pie ${v.join(',')}`)
    }
    await page.click('.v7-ft a[href="/terminos"]')
    await page.waitForURL('**/terminos'); await page.waitForFunction(() => !/Reconoce|Recognise/.test(document.title), null, { timeout: 15000 }).catch(() => {}) // la página legal carga aparte: se espera al título, no un tiempo fijo
    ok(!(await page.title()).includes(lang === 'es' ? 'Reconoce' : 'Recognise'), `${tag} al salir cambia el título: ${await page.title()}`)
    await page.close()
  }
  await browser.close()
  console.log(fails ? `${fails} fallas` : 'todo OK'); process.exit(fails ? 1 : 0)
})()
