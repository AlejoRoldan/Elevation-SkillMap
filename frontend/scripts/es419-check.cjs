// ES-419: portada v7 (bandera encendida) y portada de siempre (bandera apagada, igual que main). Chromium, API simulada, datos sintéticos.
// Uso: ON=http://127.0.0.1:A OFF=http://127.0.0.1:B MAIN=http://127.0.0.1:C PLAYWRIGHT_MODULE=… AXE_PATH=… node scripts/es419-check.cjs
const assert = require('node:assert/strict'); const fs = require('node:fs')
;(async () => {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE); const browser = await chromium.launch(); const axeSource = fs.readFileSync(process.env.AXE_PATH, 'utf8')
  const results = []; const fails = []
  const open = async (base, lang, scheme, width) => {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme, reducedMotion: 'reduce' }); const page = await ctx.newPage()
    await page.addInitScript(l => localStorage.setItem('elv_lang', l), lang); await page.route('**/api/**', r => r.fulfill({ json: {} }))
    await page.goto(base + '/', { waitUntil: 'load' }); await page.locator('h1').waitFor(); await page.waitForTimeout(600); return { ctx, page }
  }
  const axe = async page => { await page.addScriptTag({ content: axeSource }); return page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => v.id + ' ' + v.nodes.length)) }
  const run = async (tag, fn) => { try { await fn(); results.push('PASS ' + tag) } catch (e) { fails.push(tag); results.push('FAIL ' + tag + ' → ' + e.message.split('\n').slice(0, 3).join(' ')) } }
  if (!process.env.SOLO_AB) for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const w of [1440, 1024, 390, 320]) await run(`v7 ${lang} ${scheme} ${w}px`, async () => {
    const { ctx, page } = await open(process.env.ON, lang, scheme, w)
    try {
      assert.equal(await page.locator('.v7').count(), 1); assert.equal(await page.locator('h1').count(), 1); assert.equal(await page.locator('main').count(), 1)
      assert.deepEqual(await axe(page), [], 'axe')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sin desborde')
      const small = await page.evaluate(() => [...document.querySelectorAll('header a, header button, .v7 a')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 44 || r.width < 44) }).map(e => e.textContent.trim().slice(0, 30)))
      assert.deepEqual(small, [], 'objetivos ≥ 44 px')
      const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.cg-frame')).backgroundColor); assert.equal(bg, scheme === 'dark' ? 'rgb(9, 12, 38)' : 'rgb(245, 246, 252)', 'paleta v7')
      const menu = page.locator('.cg-menubtn')
      if (w <= 900) {
        assert.equal(await menu.getAttribute('aria-expanded'), 'false'); await menu.focus(); await page.keyboard.press('Enter'); await page.locator('dialog.cg-drawer[open]').waitFor(); assert.equal(await menu.getAttribute('aria-expanded'), 'true')
        assert.equal(await page.locator('.cg-drawer__foot, .cg-drawer__who').count(), 0, 'sin nombre ni cerrar sesión'); assert.equal(await page.locator('.cg-drawer__list a').count(), 5); assert.deepEqual(await axe(page), [], 'axe menú')
        await page.keyboard.press('Escape'); await page.locator('dialog.cg-drawer[open]').waitFor({ state: 'detached' }).catch(() => {}); assert.equal(await page.locator('dialog.cg-drawer[open]').count(), 0); assert.ok(await menu.evaluate(e => e === document.activeElement), 'foco de vuelta')
        await menu.click(); await page.locator('.cg-drawer__list a[href="/#como-funciona"]').click(); await page.waitForTimeout(300); assert.equal(await page.locator('dialog.cg-drawer[open]').count(), 0, 'elegir cierra')
        await menu.click(); await page.setViewportSize({ width: 1100, height: 800 }); await page.waitForTimeout(300); assert.equal(await page.locator('dialog.cg-drawer[open]').count(), 0, 'ensanchar cierra')
      } else {
        assert.equal(await menu.count(), 0); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className.includes('cg-brand')), true, 'teclado: salto y marca')
      }
    } finally { await ctx.close() }
  })
  for (const lang of ['es', 'en']) for (const w of [1440, 390]) await run(`apagada = main ${lang} ${w}px`, async () => {
    const snap = async base => { const { ctx, page } = await open(base, lang, 'light', w); await page.locator('.cg-footer').waitFor(); await page.waitForTimeout(900)
      const out = await page.evaluate(() => ({ v7: document.querySelectorAll('.v7').length, text: document.body.innerText, h: document.documentElement.scrollHeight, bg: getComputedStyle(document.querySelector('.cg-frame')).backgroundColor, menu: document.querySelectorAll('.cg-menubtn').length })); await ctx.close(); return out }
    assert.deepEqual(await snap(process.env.OFF), await snap(process.env.MAIN))
  })
  console.log(results.filter(r => r.startsWith('FAIL')).join('\n')); console.log(`${results.length - fails.length}/${results.length} OK`); await browser.close(); if (fails.length) process.exitCode = 1
})()
