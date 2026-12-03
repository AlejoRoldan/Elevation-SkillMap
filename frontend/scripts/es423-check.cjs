// ES-423: héroe v7 con la escena. Chromium, API simulada, bandera VITE_ENABLE_LANDING_V7=true. Uso: BASE=… PLAYWRIGHT_MODULE=… AXE_PATH=… [SHOTS=carpeta] node scripts/es423-check.cjs
const assert = require('node:assert/strict'); const fs = require('node:fs')
;(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE); const browser = await chromium.launch(); const axeSource = fs.readFileSync(process.env.AXE_PATH, 'utf8')
  const results = []; const fails = []
  const run = async (tag, opts, fn) => {
    const ctx = await browser.newContext({ viewport: { width: opts.w, height: 800 }, colorScheme: opts.scheme || 'light', reducedMotion: opts.reduced ? 'reduce' : 'no-preference' }); const page = await ctx.newPage()
    try {
      await page.addInitScript(l => localStorage.setItem('elv_lang', l), opts.lang || 'es'); await page.route('**/api/**', r => r.fulfill({ json: {} }))
      if (opts.noEngine) await page.route(/\/assets\/engine-[^/]*\.js$/, r => r.abort())
      await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) })
      await page.goto(process.env.BASE + '/'); await page.locator('.v7-hero h1').waitFor(); await fn(page); results.push('PASS ' + tag)
    } catch (e) { fails.push(tag); results.push('FAIL ' + tag + ' → ' + e.message.split('\n').slice(0, 3).join(' ')) }
    await ctx.close()
  }
  const axe = async page => { await page.addScriptTag({ content: axeSource }); return page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => v.id + ' ' + v.nodes.map(n => n.target.join(' ')).slice(0, 3).join(','))) }
  for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const w of [1440, 1024, 390, 320]) await run(`${lang} ${scheme} ${w}`, { lang, scheme, w }, async page => {
    await page.waitForTimeout(4200)
    assert.equal(await page.locator('.v7-chip[aria-pressed="true"]').count(), 1); assert.equal(await page.locator('.v7-chip').nth(2).getAttribute('aria-pressed'), 'true', 'el recorrido llega a la tercera etapa')
    assert.match(await page.locator('.v7-hero .sc-status').innerText(), /3/)
    assert.deepEqual(await axe(page), [], 'axe'); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sin desborde')
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.v7-hero button, .v7-hero a')].filter(e => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44 }).map(e => e.textContent)), [], '≥ 44 px')
    const clipped = await page.evaluate(() => [...document.querySelectorAll('.v7-lbl[data-on="true"], .v7-lbl--here')].filter(e => { const r = e.getBoundingClientRect(); const b = document.querySelector('.v7-viz').getBoundingClientRect(); return r.left < b.left - 1 || r.right > b.right + 1 }).map(e => e.textContent)); assert.deepEqual(clipped, [], 'rótulos dentro de la escena')
    assert.ok(await page.evaluate(() => window.__cls) <= 0.1, 'CLS')
    await page.locator('.v7-chip').nth(0).focus(); await page.keyboard.press('Enter'); assert.equal(await page.locator('.v7-chip').nth(0).getAttribute('aria-pressed'), 'true')
    if (process.env.SHOTS && lang === 'es' && (w === 1440 || w === 390)) { await page.locator('.v7-chip').nth(2).click(); await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOTS}/hero-${w}-${scheme}.png` }) }
  })
  await run('pausa detiene el dibujo', { w: 1440 }, async page => {
    await page.waitForTimeout(1500); await page.getByRole('button', { name: 'Pausar animación' }).click(); await page.waitForTimeout(400)
    const shot = () => page.evaluate(() => document.querySelector('.v7-hero .sc-canvas').toDataURL()); const a = await shot(); await page.waitForTimeout(900); assert.equal(await shot(), a, 'lienzo quieto'); await page.getByRole('button', { name: 'Reanudar animación' }).waitFor()
  })
  await run('movimiento reducido: etapa final y quieto', { w: 1440, reduced: true }, async page => {
    await page.waitForTimeout(1500); assert.equal(await page.locator('.v7-chip').nth(2).getAttribute('aria-pressed'), 'true')
    const shot = () => page.evaluate(() => document.querySelector('.v7-hero .sc-canvas').toDataURL()); const a = await shot(); await page.waitForTimeout(900); assert.equal(await shot(), a)
  })
  await run('motor que no carga: queda el fondo, el texto y los controles', { w: 1440, noEngine: true }, async page => {
    await page.waitForTimeout(2000); assert.ok(await page.locator('.v7-viz__fallback').isVisible()); assert.match(await page.locator('.v7-viz__fallback').evaluate(e => getComputedStyle(e).backgroundImage), /gradient/)
    assert.deepEqual(await axe(page), []); await page.locator('.v7-chip').nth(1).click(); assert.equal(await page.locator('.v7-chip').nth(1).getAttribute('aria-pressed'), 'true')
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/hero-sin-motor.png` })
  })
  console.log(results.filter(r => r.startsWith('FAIL')).join('\n')); console.log(`${results.length - fails.length}/${results.length} OK`); await browser.close(); if (fails.length) process.exitCode = 1
})()
