// ES-424: «Qué hacemos» y demostración de la portada v7 en Chromium. Sin backend (la portada usa sus textos de respaldo); nada de entornos remotos.
// Uso: VITE_ENABLE_LANDING_V7=true npm run build && npx vite preview --host 127.0.0.1 --port 4424 --strictPort
//      PLAYWRIGHT_MODULE=<playwright> AXE_PATH=<axe.min.js> BASE=http://127.0.0.1:4424 node scripts/es424-check.cjs
const fs = require('fs')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const axeSource = fs.readFileSync(process.env.AXE_PATH, 'utf8'), BASE = process.env.BASE || 'http://127.0.0.1:4424'
const T = { es: { yes: 'Sí, la respalda', no: 'No estoy de acuerdo', next: 'Siguiente', restart: 'Volver a empezar', alt0: 'todo el terreno está plano', alt1: 'se levanta' }, en: { yes: 'Yes, it supports it', no: 'I disagree', next: 'Next', restart: 'Start over', alt0: 'all the ground is flat', alt1: 'rises' } }
let total = 0, failed = 0
async function scene(browser, lang, width, scheme) {
  const x = T[lang], out = []; const want = (label, ok) => out.push([label, Boolean(ok)])
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' })
  await ctx.addInitScript((l) => { localStorage.setItem('elv_lang', l) }, lang)
  const page = await ctx.newPage(), errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  const demo = page.locator('.v7-demo'); await demo.waitFor(); await demo.scrollIntoViewIfNeeded(); await page.waitForTimeout(700)
  const storage = () => page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie]))
  const before = await storage(), sent = []
  page.on('request', (r) => { if (!/\.(js|css|woff2?|png|svg|jpg|webp)(\?|$)/.test(r.url()) || r.method() !== 'GET') sent.push(`${r.method()} ${r.url().replace(BASE, '')}`) })
  const next = demo.getByRole('button', { name: x.next, exact: true })
  want('mapa plano al empezar', (await demo.locator('.sc-status').innerText()).includes(x.alt0))
  await next.focus(); await page.keyboard.press('Enter')
  want('en la sugerencia «Siguiente» está desactivado y lo explica', await next.isDisabled() && (await next.getAttribute('aria-describedby')) === 'v7-demo-choose')
  want('la frase está resaltada', await demo.locator('mark').count() === 1)
  await demo.getByRole('button', { name: x.yes }).focus(); await page.keyboard.press('Enter')
  want('«Sí» queda marcado y con el foco', await page.evaluate(() => document.activeElement?.getAttribute('aria-pressed') === 'true'))
  await next.focus(); await page.keyboard.press('Enter')
  want('con «Sí» el mapa se levanta', (await demo.locator('.sc-status').innerText()).includes(x.alt1) && await demo.locator('.v7-map--rise').count() === 1)
  want('el foco sigue en «Siguiente»', await page.evaluate((n) => document.activeElement?.textContent?.trim() === n, x.next))
  await page.keyboard.press('Enter')
  want('en el último paso el foco pasa a «Volver a empezar»', await page.evaluate((n) => document.activeElement?.textContent?.trim() === n, x.restart))
  await page.keyboard.press('Enter'); await next.focus(); await page.keyboard.press('Enter')
  await demo.getByRole('button', { name: x.no }).click(); await next.click()
  want('con «No» el mapa sigue plano', (await demo.locator('.sc-status').innerText()).includes(x.alt0) && await demo.locator('.v7-map--rise').count() === 0)
  await demo.locator('.v7-step').nth(1).click(); await page.waitForTimeout(300)
  want('sin peticiones durante la demostración', sent.length === 0 || (console.log(sent), false))
  want('nada guardado en el navegador', (await storage()) === before)
  const steps = await page.evaluate(() => [...document.querySelectorAll('.v7-step')].map((b) => { const r = b.getBoundingClientRect(), n = b.querySelector('.v7-step__n').getBoundingClientRect(), d = b.querySelector('.v7-step__d'); return { inside: n.left >= r.left - 0.5 && n.right <= r.right + 0.5, offset: Math.abs((n.left + n.right) / 2 - (r.left + r.right) / 2), desc: getComputedStyle(d).display !== 'none', current: b.getAttribute('aria-current') === 'step' } }))
  if (width <= 1100) want('pasos apilados: número centrado y sin descripción', steps.every((s) => s.inside && s.offset <= 1 && !s.desc))
  else want('en ancho, solo el paso activo muestra su descripción', steps.every((s) => s.inside && s.desc === s.current))
  const measure = await page.evaluate(() => {
    const doc = document.documentElement, small = [], wide = []
    for (const el of document.querySelectorAll('.v7-que button, .v7-demo button')) { const r = el.getBoundingClientRect(); if (r.width && (r.height < 44 || r.width < 44)) small.push(el.textContent.trim().slice(0, 20) + ' ' + Math.round(r.height)) }
    for (const el of document.querySelectorAll('.v7-que *, .v7-demo *')) { const r = el.getBoundingClientRect(); if (r.width && !el.closest('.v7-map, .sc-status') && (r.right > doc.clientWidth + 1 || r.left < -1)) wide.push(el.className || el.tagName) }
    return { overflow: doc.scrollWidth - doc.clientWidth, small, wide: wide.slice(0, 4), h1: document.querySelectorAll('h1').length, map: document.querySelector('.v7-map canvas')?.getBoundingClientRect().height || 0 }
  })
  want('sin desborde horizontal', measure.overflow <= 1 && measure.wide.length === 0 || (console.log('desborde', measure.overflow, measure.wide), false))
  want('controles ≥ 44 px', measure.small.length === 0 || (console.log('pequeños', measure.small), false))
  want('un solo h1 y el lienzo del mapa tiene alto', measure.h1 === 1 && measure.map > 80)
  await page.addScriptTag({ content: axeSource })
  const violations = await page.evaluate(() => axe.run({ include: [['.v7-que'], ['.v7-demo']] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then((r) => r.violations.map((v) => `${v.id}:${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(',')}`)))
  want('axe A/AA = 0', violations.length === 0 || (console.log(violations), false))
  want('sin errores de página', errors.length === 0 || (console.log(errors), false))
  if (process.env.SHOTS) { await demo.locator('.v7-step').nth(0).click(); await page.locator('.v7-que').screenshot({ path: `${process.env.SHOTS}/que-${lang}-${width}-${scheme}.png` }); await demo.screenshot({ path: `${process.env.SHOTS}/demo-${lang}-${width}-${scheme}.png` }); await next.click(); await demo.getByRole('button', { name: x.yes }).click(); await next.click(); await page.waitForTimeout(300); await demo.screenshot({ path: `${process.env.SHOTS}/si-${lang}-${width}-${scheme}.png` }) }
  await ctx.close()
  const bad = out.filter(([, ok]) => !ok).map(([l]) => l)
  total += out.length; failed += bad.length
  console.log(`${bad.length ? 'FALLA' : 'OK   '} ${lang} ${width} ${scheme}${bad.length ? ': ' + bad.join('; ') : ` (${out.length})`}`)
}
;(async () => {
  const browser = await chromium.launch()
  for (const lang of (process.env.LANGS || 'es,en').split(',')) for (const width of (process.env.WIDTHS || '1440,1024,768,390,320').split(',').map(Number)) for (const scheme of ['light', 'dark']) {
    try { await scene(browser, lang, width, scheme) } catch (error) { total += 1; failed += 1; console.log(`FALLA ${lang} ${width} ${scheme}: ${String(error.message).split('\n')[0]}`) }
  }
  await browser.close(); console.log(`${total - failed}/${total} comprobaciones OK`); process.exit(failed ? 1 : 0)
})()
