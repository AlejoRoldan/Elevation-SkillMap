// ES-442: una sola medida, «Tú decides» y animaciones. Uso: BASE=... SHOTS=carpeta node scripts/es442-check.cjs (build con las banderas v7, profesionales y preguntas).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
let fails = 0, scenes = 0
const ok = (cond, name) => { if (!cond) { console.log(`FALLA ${name}`); fails++ } }
// Contraste real del texto del héroe: se oculta el texto, se fotografía lo que queda detrás de cada línea y se toma el peor píxel contra el color de la letra.
async function contrast(page) {
  const lines = await page.evaluate(() => [...document.querySelectorAll('.v7-hero__text :is(.v7-eyebrow, h1, h1 em, .v7-sentence)')].flatMap((e) => {
    const color = getComputedStyle(e).color
    return [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).flatMap((n) => {
      const range = document.createRange(); range.selectNodeContents(n)
      return [...range.getClientRects()].map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height, color }))
    })
  }))
  const hide = await page.addStyleTag({ content: '.v7-hero__text :is(.v7-eyebrow, h1, h1 em, .v7-sentence) { color: transparent !important; }' })
  const shot = (await page.screenshot()).toString('base64')
  await hide.evaluate((n) => n.remove())
  return page.evaluate(async ([png, list]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode()
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height
    const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
    const lum = (r, gr, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(gr) + 0.0722 * f(b) }
    let worst = 21
    for (const l of list) {
      const w = Math.floor(Math.min(l.w, img.width - l.x)), h = Math.floor(Math.min(l.h, img.height - l.y))
      if (w < 1 || h < 1 || l.y < 0) continue
      const text = lum(...l.color.match(/\d+/g).slice(0, 3).map(Number)), d = g.getImageData(Math.floor(l.x), Math.floor(l.y), w, h).data
      for (let i = 0; i < d.length; i += 4) { const back = lum(d[i], d[i + 1], d[i + 2]); worst = Math.min(worst, (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05)) }
    }
    return { worst: Math.round(worst * 100) / 100, lines: list.length }
  }, [shot, lines])
}
const SIZES = [[1920, 1200], [1920, 960], [1440, 900], [1366, 768], [1280, 800], [1024, 768], [768, 1024], [390, 844]]
;(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  for (const lang of ['es', 'en']) for (const [width, height] of SIZES) for (const motion of ['no-preference', 'reduce']) {
    if (motion === 'reduce' && lang === 'en') continue
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: motion, colorScheme: motion === 'reduce' ? 'dark' : 'light' })
    await page.addInitScript((l) => {
      localStorage.setItem('elv_lang', l)
      // cuenta los dibujos de cada lienzo para saber si el mapa sigue redibujando
      const fill = CanvasRenderingContext2D.prototype.fillRect
      CanvasRenderingContext2D.prototype.fillRect = function (...a) { this.canvas.__draws = (this.canvas.__draws || 0) + 1; return fill.apply(this, a) }
    }, lang)
    const errors = []; page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-demo'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600)
    const tag = `${lang} ${width}x${height} ${motion}`
    const m = await page.evaluate(() => {
      const doc = document.documentElement
      const edges = {}
      for (const [k, s] of Object.entries({ barra: '.cg-header', heroe: '.v7-herobar', que: '#como-funciona', demo: '#ejemplo', recorrido: '#recorrido', privacidad: '#privacidad', hoy: '[data-slot="disponible"]', cierre: '.v7-final h2', pie: '.cg-footer' })) {
        const e = document.querySelector(s); if (!e) continue
        const r = e.getBoundingClientRect(); edges[k] = [Math.round(r.left), Math.round(r.right)]
      }
      const cols = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).gridTemplateColumns.split(' ').length : 0 }
      return { vw: doc.clientWidth, over: doc.scrollWidth - doc.clientWidth, edges, root: getComputedStyle(doc).fontSize, ladder: cols('.v7-ladder'), today: cols('.v7-today'), hero: Math.round(document.querySelector('.v7-hero').getBoundingClientRect().height), small: [...document.querySelectorAll('.v7 button, .cg-header button, .cg-header a')].filter((b) => { const r = b.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5) }).map((b) => b.textContent.trim().slice(0, 20)) }
    })
    const gutter = Math.min(80, Math.max(16, width * 0.0417)), col = Math.max(gutter, (m.vw - 1760) / 2)
    ok(m.over <= 0, `${tag} sin desplazamiento horizontal (${m.over})`)
    for (const [k, [l, r]] of Object.entries(m.edges)) {
      if (k === 'heroe' && width <= 900) { ok(Math.abs(l - col) <= 2, `${tag} ${k} borde ${l}≠${col.toFixed(0)}`); continue }
      if (k === 'cierre') { ok(Math.abs(l - col) <= 2, `${tag} cierre borde ${l}≠${col.toFixed(0)}`); continue }
      ok(Math.abs(l - col) <= 2 && Math.abs(r - (m.vw - col)) <= 2, `${tag} ${k} ${l}-${r} (esperado ${col.toFixed(0)}-${(m.vw - col).toFixed(0)})`)
    }
    ok(m.ladder === (width > 1100 ? 5 : width > 600 ? 2 : 1), `${tag} columnas del recorrido ${m.ladder}`)
    ok(m.today === (width >= 1366 ? 4 : width >= 700 ? 2 : 1), `${tag} columnas de hoy ${m.today}`)
    ok(m.small.length === 0, `${tag} áreas < 44 px: ${m.small}`)
    // línea del recorrido
    const clip = () => page.evaluate(() => { const s = document.querySelector('.v7-profile svg'); return getComputedStyle(s).clipPath })
    if (width > 1100) {
      const before = await clip(); await page.locator('.v7-profile').scrollIntoViewIfNeeded(); await page.waitForTimeout(2200); const after = await clip()
      if (motion === 'reduce') ok(before === 'none' && after === 'none', `${tag} línea completa sin animación (${before})`)
      else ok(before !== after && !after.includes('100%'), `${tag} línea se dibuja (${before} → ${after})`)
    }
    // demostración
    const demo = page.locator('.v7-demo'), step = (n) => demo.locator('.v7-step').nth(n), next = demo.locator('[data-focus="next"]')
    await demo.scrollIntoViewIfNeeded(); await page.waitForTimeout(800)
    await step(1).click(); ok(await demo.locator('[data-focus="yes"]').count() === 0 && !(await next.isDisabled()), `${tag} paso 2 solo sugiere`)
    await step(2).click(); ok(await demo.locator('[data-focus="yes"]').count() === 1 && await next.isDisabled(), `${tag} paso 3 abre, con Sí/No y «Siguiente» bloqueado`)
    await page.locator('.v7-map').scrollIntoViewIfNeeded()
    const pixels = () => page.evaluate(() => { const c = document.querySelector('.v7-map canvas'); return { n: c.__draws || 0, img: c.toDataURL() } })
    await page.waitForTimeout(500); const flat = await pixels()
    await demo.locator('[data-focus="yes"]').click(); await page.waitForTimeout(300); const mid = await pixels()
    await page.waitForTimeout(4500); const end = await pixels(); await page.waitForTimeout(800); const later = await pixels()
    ok(end.img !== flat.img, `${tag} «Sí» cambia el mapa`)
    if (motion === 'reduce') ok(mid.img === end.img, `${tag} sin animación: estado final directo`)
    else ok(mid.img !== end.img && mid.img !== flat.img, `${tag} la montaña sube de forma progresiva`)
    ok(later.n === end.n, `${tag} deja de redibujar (${end.n} → ${later.n})`)
    ok(await demo.locator('.v7-res').count() === 1 && !(await next.isDisabled()), `${tag} resultado y «Siguiente» activo`)
    if (process.env.SHOTS && motion === 'no-preference') {
      await demo.screenshot({ path: `${process.env.SHOTS}/demo-${lang}-${width}x${height}.png` })
      await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300)
      await page.screenshot({ path: `${process.env.SHOTS}/inicio-${lang}-${width}x${height}.png` })
      await page.screenshot({ path: `${process.env.SHOTS}/pagina-${lang}-${width}x${height}.png`, fullPage: true })
    }
    ok(errors.length === 0, `${tag} errores: ${errors}`)
    if (lang === 'es' && motion === 'no-preference') console.log(`${width}x${height}: letra ${m.root}, héroe ${m.hero}, medida ${Math.round(m.vw - 2 * col)}`)
    scenes++; await page.close()
  }
  // QA499-1 y ES-440: barrido de alturas 600–1200 (cada 20 px): la barra de controles no toca la escena ni los rótulos, y estos no pisan texto, barra de niveles, cabecera ni entre sí.
  for (const lang of ['es', 'en']) for (const width of [901, 1024, 1280, 1366, 1536, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 600 }, reducedMotion: 'reduce' })
    await page.addInitScript((l) => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-final'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400)
    const failed = []
    let lowest = 21
    for (let height = 600; height <= 1200; height += 20) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(80)
      const bad = await page.evaluate(() => {
        const r = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
        const viz = r(document.querySelector('.v7-viz')), bar = r(document.querySelector('.v7-herobar'))
        const labels = [...document.querySelectorAll('.v7-lbl')].filter((l) => getComputedStyle(l).opacity !== '0')
        const others = [...document.querySelectorAll('.v7-herobar, .v7-gauge, .v7-gauge b, .cg-header, .v7-hero__text :is(h1, h1 em, p, a, li)')]
        const out = []
        if (labels.length !== 3) out.push('rótulos ' + labels.length)
        if (viz.bottom > bar.top + 0.5) out.push('la barra pisa la escena')
        labels.forEach((l, i) => {
          const a = r(l)
          if (a.bottom > viz.bottom + 0.5 || a.top < viz.top || a.left < viz.left || a.right > viz.right) out.push(l.textContent + ' fuera')
          for (const o of others) if (hit(a, r(o))) out.push(l.textContent + ' pisa ' + (o.className || o.tagName))
          if (labels.slice(i + 1).some((o) => hit(a, r(o)))) out.push(l.textContent + ' pisa otro rótulo')
        })
        for (const t of document.querySelectorAll('.v7-hero__text :is(h1, p, a, li)')) if (hit(r(t), bar)) out.push('la barra pisa el texto')
        const head = r(document.querySelector('.cg-header')), level = r(document.querySelector('.v7-gauge b'))
        if (scrollY === 0 && hit(head, level)) out.push('cabecera pisa el nivel')
        return [...new Set(out)]
      })
      const k = await contrast(page); lowest = Math.min(lowest, k.worst)
      if (k.worst < 4.5 || k.lines < 4) bad.push(`contraste ${k.worst} (${k.lines} líneas)`)
      if (bad.length) failed.push(`${height}: ${bad.join(', ')}`)
      scenes++
    }
    ok(failed.length === 0, `${lang} ${width} barrido de alturas: ${failed.slice(0, 4).join(' | ')} (${failed.length})`)
    console.log(`contraste mínimo ${lang} ${width} claro: ${lowest}`)
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
    for (const height of [600, 650, 720, 800, 960, 1200]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(200)
      const k = await contrast(page); ok(k.worst >= 4.5, `${lang} ${width}x${height} oscuro: contraste ${k.worst}`); scenes++
    }
    await page.close()
  }
  // QA499-2: con letra base del navegador de 24 px no hay desplazamiento horizontal en escritorio.
  for (const lang of ['es', 'en']) for (const [width, height] of [[1024, 768], [1366, 768], [1920, 960]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const cdp = await page.context().newCDPSession(page); await cdp.send('Page.enable'); await cdp.send('Page.setFontSizes', { fontSizes: { standard: 24 } })
    await page.addInitScript((l) => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-final'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500)
    const m = await page.evaluate(() => ({ root: parseFloat(getComputedStyle(document.documentElement).fontSize), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
    ok(m.root >= 24 && m.over <= 0, `${lang} letra 24 ${width}: raíz ${m.root}, sobra ${m.over}`)
    scenes++; await page.close()
  }
  await browser.close()
  console.log(`${scenes} escenas; ${fails ? `${fails} fallas` : 'todo OK'}`); process.exit(fails ? 1 : 0)
})()
