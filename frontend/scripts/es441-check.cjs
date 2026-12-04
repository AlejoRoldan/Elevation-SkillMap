// ES-441: tarjetas de «El recorrido» con panel desplegable. Uso: BASE=... SHOTS=carpeta node scripts/es441-check.cjs (build con VITE_ENABLE_LANDING_V7=true).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const fs = require('fs')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
let fails = 0
const ok = (cond, name) => { if (!cond) { console.log(`FALLA ${name}`); fails++ } }
;(async () => {
  const browser = await chromium.launch()
  let scenes = 0
  for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const width of [390, 768, 1099, 1100, 1280, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' })
    await page.addInitScript(l => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('#recorrido .v7-stop'); await page.evaluate(() => document.fonts.ready)
    const tag = `${lang} ${scheme} ${width}`
    const sec = page.locator('#recorrido')
    const shot = async name => { if (process.env.SHOTS && [390, 1280, 1920].includes(width) && (lang === 'es' || width === 1280)) await sec.screenshot({ path: `${process.env.SHOTS}/recorrido-${lang}-${scheme}-${width}${name}.png` }) }
    const state = () => page.evaluate(() => {
      const s = document.querySelector('#recorrido'), vis = e => !!e.offsetParent
      return { over: document.documentElement.scrollWidth - document.documentElement.clientWidth, h: Math.round(s.getBoundingClientRect().height), w: Math.round(s.getBoundingClientRect().width),
        buttons: [...s.querySelectorAll('.v7-stop__more')].map(b => ({ h: b.getBoundingClientRect().height, exp: b.getAttribute('aria-expanded'), target: !!document.getElementById(b.getAttribute('aria-controls')) })),
        open: [...s.querySelectorAll('.v7-detail')].filter(vis).map(d => d.id), unavail: [...s.querySelectorAll('.v7-stop__unavail')].filter(vis).length, limits: [...s.querySelectorAll('.v7-stop__limit')].filter(vis).length,
        header: getComputedStyle(document.querySelector('.cg-header')).backgroundColor }
    })
    const closed = await state(); await shot('')
    ok(closed.over <= 0, `${tag} sin desplazamiento horizontal`)
    ok(closed.buttons.length === 5 && closed.buttons.every(b => b.h >= 44 && b.exp === 'false' && b.target), `${tag} cinco botones de 44 px, cerrados, con destino`)
    ok(closed.open.length === 0 && closed.limits === 5 && closed.unavail === 1, `${tag} cerrado: límites y aviso a la vista (${closed.limits}/${closed.unavail})`)
    ok(!/rgba|\/ 0\./.test(closed.header), `${tag} cabecera opaca (${closed.header})`)
    const button = sec.locator('.v7-stop__more').nth(1)
    await button.focus(); await page.keyboard.press('Enter')
    const opened = await state(); await shot('-abierta')
    ok(opened.open.join() === 'v7-journey-d2' && opened.buttons[1].exp === 'true' && opened.over <= 0, `${tag} Enter abre solo el paso 2 (${opened.open})`)
    ok(await button.evaluate(b => b === document.activeElement), `${tag} el foco se queda en el botón`)
    await sec.locator('.v7-stop__more').nth(4).click()
    ok((await state()).open.join() === 'v7-journey-d5', `${tag} abrir otro cierra el anterior`)
    await sec.locator('.v7-stop__more').nth(4).click()
    ok((await state()).open.length === 0, `${tag} se cierra`)
    if (process.env.AXE_PATH) {
      await button.click(); await page.addScriptTag({ content: fs.readFileSync(process.env.AXE_PATH, 'utf8') })
      const v = await page.evaluate(async () => (await window.axe.run('#recorrido')).violations.map(x => x.id))
      ok(v.length === 0, `${tag} axe ${v}`)
    }
    if (lang === 'es' && scheme === 'light') console.log(`alto ${width}: cerrada ${closed.h}, abierta ${opened.h}, ancho ${closed.w}`)
    scenes++; await page.close()
  }
  // QA-498-01: en portátiles el panel abierto queda a la vista, sin quedar bajo la cabecera y sin mover el foco.
  for (const motion of ['reduce', 'no-preference']) for (const [width, height] of [[1366, 768], [1280, 720], [1536, 730], [390, 700]]) for (const step of [0, 4]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: motion })
    await page.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('#recorrido .v7-stop'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500)
    const button = page.locator('#recorrido .v7-stop__more').nth(step)
    await button.evaluate((b, wide) => (wide ? document.querySelector('#recorrido') : b).scrollIntoView({ block: wide ? 'start' : 'end', behavior: 'instant' }), width >= 1100)
    await button.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(900)
    const m = await page.evaluate(() => {
      const d = [...document.querySelectorAll('#recorrido .v7-detail')].find(e => !e.hidden).getBoundingClientRect()
      const h = document.querySelector('.cg-header'), sticky = getComputedStyle(h).position === 'sticky'
      return { t: d.top, b: d.bottom, top: sticky ? h.getBoundingClientRect().bottom : 0, vh: innerHeight, focus: document.activeElement.className }
    })
    ok(m.t >= m.top - 1 && m.b <= m.vh + 1 && m.focus === 'v7-stop__more', `${motion} ${width}x${height} paso ${step + 1}: panel a la vista (${Math.round(m.t)}-${Math.round(m.b)}, cabecera ${Math.round(m.top)}, alto ${m.vh}, foco ${m.focus})`)
    scenes++; await page.close()
  }
  await browser.close()
  console.log(`${scenes} escenas; ${fails ? `${fails} fallas` : 'todo OK'}`); process.exit(fails ? 1 : 0)
})()
