// ES-446: cierre con paisaje y pie aprobado. Uso (servidor o build con VITE_ENABLE_LANDING_V7/PROFESSIONALS/TRUST_FAQ=true):
//   BASE=http://127.0.0.1:4173 SHOTS=carpeta PLAYWRIGHT_MODULE=<ruta> node scripts/es446-check.cjs
// Mide: el lienzo del cierre no existe hasta acercarse; dibuja en pantalla y se detiene fuera de ella, con la pestaña oculta, en pausa y con movimiento reducido;
// el pie aprobado (frase y tres enlaces, pegado al cierre) en la portada y en las páginas legales, ES/EN, Día/Noche. El contraste y los desbordes los mide es443-check.cjs.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const SHOTS = process.env.SHOTS || ''
let fails = 0, checks = 0
const ok = (cond, name) => { checks++; if (!cond) { console.log(`FALLA ${name}`); fails++ } }
const NOTICE = { es: 'No es terapia, diagnóstico ni atención de urgencias.', en: 'It is not therapy, diagnosis or emergency care.' }

async function open(browser, { width, height, lang = 'es', scheme = 'light', motion = 'no-preference', path = '/' }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: motion })
  const page = await context.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((l) => {
    localStorage.setItem('elv_lang', l)
    const fill = CanvasRenderingContext2D.prototype.fillRect
    CanvasRenderingContext2D.prototype.fillRect = function (...a) { this.canvas.__draws = (this.canvas.__draws || 0) + 1; return fill.apply(this, a) }
  }, lang)
  await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
  await page.goto(BASE + path)
  return { context, page, errors }
}
const draws = (page) => page.evaluate(() => document.querySelector('.v7-final canvas')?.__draws ?? 0)
const moving = async (page) => { const a = await draws(page); await page.waitForTimeout(700); return (await draws(page)) - a }
const toEnd = (page) => page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, document.documentElement.scrollHeight) })
const toTop = (page) => page.evaluate(() => scrollTo(0, 0))

;(async () => {
  const browser = await chromium.launch()
  if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true })
  for (const [width, height] of [[1920, 960], [390, 844]]) {
    const tag = `${width}x${height}`
    const { context, page, errors } = await open(browser, { width, height })
    await page.waitForSelector('.v7-final'); await page.waitForTimeout(1500)
    ok(!(await page.$('.v7-final canvas')), `${tag} al cargar no hay segundo lienzo (se crea al acercarse)`)
    await toEnd(page); await page.waitForSelector('.v7-final canvas'); await page.waitForTimeout(1200)
    ok((await moving(page)) > 0, `${tag} en pantalla el paisaje se mueve`)
    await toTop(page); await page.waitForTimeout(500)
    ok((await moving(page)) === 0, `${tag} fuera de pantalla no dibuja`)
    await toEnd(page); await page.waitForTimeout(500)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) }); await page.waitForTimeout(300)
    ok((await moving(page)) === 0, `${tag} con la pestaña oculta no dibuja`)
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')) }); await page.waitForTimeout(300)
    ok((await moving(page)) > 0, `${tag} al volver a la pestaña sigue`)
    await page.evaluate(() => document.querySelector('.v7-herobar .v7-chip').click()); await toEnd(page); await page.waitForTimeout(600)
    ok((await moving(page)) === 0, `${tag} «Pausar animación» detiene también el cierre`)
    ok(errors.length === 0, `${tag} errores: ${errors.join(' / ')}`)
    await context.close()
    const still = await open(browser, { width, height, motion: 'reduce' })
    await still.page.waitForSelector('.v7-final'); await toEnd(still.page); await still.page.waitForSelector('.v7-final canvas'); await still.page.waitForTimeout(1200)
    ok((await draws(still.page)) > 0 && (await moving(still.page)) === 0, `${tag} movimiento reducido: imagen fija`)
    await still.context.close()
  }
  for (const path of ['/', '/privacidad', '/terminos', '/manifiesto']) for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const [width, height] of [[1920, 960], [390, 844]]) {
    const tag = `${path} ${lang} ${scheme} ${width}`
    const { context, page, errors } = await open(browser, { width, height, lang, scheme, path })
    await page.waitForSelector('.v7-ft'); await page.waitForTimeout(900); await toEnd(page); await page.waitForTimeout(path === '/' ? 5000 : 400)
    const m = await page.evaluate(() => {
      const foot = document.querySelector('.v7-ft'), final = document.querySelector('.v7-final')
      return { text: foot.querySelector('span').textContent, links: [...foot.querySelectorAll('a')].map((a) => [a.getAttribute('href'), a.getBoundingClientRect().height]), old: document.querySelectorAll('.cg-footer, .v7-legal, .lgv7-foot').length,
        gap: final ? Math.round(foot.getBoundingClientRect().top - final.getBoundingClientRect().bottom) : 0, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }
    })
    ok(m.text === NOTICE[lang], `${tag} frase del pie (${m.text})`)
    ok(m.links.map((l) => l[0]).join() === '/manifiesto,/privacidad,/terminos', `${tag} enlaces en el orden aprobado (${m.links.map((l) => l[0]).join()})`)
    ok(m.links.every((l) => l[1] >= 44), `${tag} enlaces de 44 px`)
    ok(m.old === 0, `${tag} no queda el pie anterior (${m.old})`)
    ok(m.gap === 0, `${tag} el pie va pegado al cierre (${m.gap})`)
    ok(m.over <= 0, `${tag} sin desplazamiento horizontal (${m.over})`)
    ok(errors.length === 0, `${tag} errores: ${errors.join(' / ')}`)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${(path.slice(1) || 'portada')}_${lang}_${scheme}_${width}.png` })
    await context.close()
  }
  await browser.close()
  console.log(`${checks} comprobaciones, ${fails} fallos`)
  process.exit(fails ? 1 : 0)
})()
