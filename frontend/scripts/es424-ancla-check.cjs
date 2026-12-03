// V7-1 (QA-5, ES-424): «Cómo funciona» (cabecera y menú móvil) desplaza a la sección y le da el foco, también al repetir; la carga directa de /#como-funciona sigue igual.
// Chromium, API simulada, sin backend. Sirve para la portada actual (bandera apagada) y para la v7 (VITE_ENABLE_LANDING_V7=true).
// Uso: npm run build && npx vite preview --host 127.0.0.1 --port 4424 --strictPort ; PLAYWRIGHT_MODULE=<playwright> BASE=http://127.0.0.1:4424 node scripts/es424-ancla-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4424'
const T = { es: { how: 'Cómo funciona', menu: /men[uú]/i }, en: { how: 'How it works', menu: /menu/i } }
let total = 0, failed = 0
// La sección queda arriba (bajo la cabecera) y no en su sitio original.
const state = (page) => page.evaluate(() => { const el = document.getElementById('como-funciona'); return { y: Math.round(window.scrollY), top: el ? Math.round(el.getBoundingClientRect().top) : null, focus: document.activeElement === el, hash: location.hash } })
const arrived = (s) => s.y > 100 && s.top !== null && s.top >= -4 && s.top <= 200
async function press(page, x, width) {
  const header = page.locator('header .cg-nav').getByRole('link', { name: x.how })
  if (await header.count() && await header.first().isVisible()) await header.first().click()
  else { await page.getByRole('button', { name: x.menu }).first().click(); await page.locator('dialog').getByRole('link', { name: x.how }).click() }
  await page.waitForTimeout(900)
}
async function scene(browser, lang, width, motion) {
  const x = T[lang], out = []; const want = (label, ok, s) => out.push([label, Boolean(ok), s])
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: motion })
  await ctx.addInitScript((l) => localStorage.setItem('elv_lang', l), lang)
  const page = await ctx.newPage(); await page.route('**/api/**', (r) => r.fulfill({ json: {} }))
  await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.locator('#como-funciona').waitFor({ state: 'attached' }); await page.waitForTimeout(400)
  await press(page, x, width); let s = await state(page)
  want('primer clic: desplaza y enfoca', arrived(s) && s.focus && s.hash === '#como-funciona', s)
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200)
  await press(page, x, width); s = await state(page)
  want('repetir el mismo enlace: vuelve a desplazar y enfoca', arrived(s) && s.focus, s)
  await page.goto('about:blank'); await page.goto(BASE + '/#como-funciona', { waitUntil: 'networkidle' }); await page.waitForTimeout(900); s = await state(page)
  want('carga directa de /#como-funciona: desplaza (sin mover el foco)', arrived(s) && !s.focus, s)
  await ctx.close()
  for (const [label, ok, detail] of out) { total += 1; if (!ok) { failed += 1; console.log(`FALLA ${lang} ${width} ${motion}: ${label} ${JSON.stringify(detail)}`) } }
}
;(async () => {
  const browser = await chromium.launch()
  for (const lang of ['es', 'en']) for (const width of [1440, 390]) for (const motion of ['reduce', 'no-preference']) {
    try { await scene(browser, lang, width, motion) } catch (error) { total += 1; failed += 1; console.log(`FALLA ${lang} ${width} ${motion}: ${String(error.message).split('\n')[0]}`) }
  }
  await browser.close(); console.log(`${total - failed}/${total} comprobaciones OK`); process.exit(failed ? 1 : 0)
})()
