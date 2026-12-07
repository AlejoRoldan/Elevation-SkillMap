// ES-443: barrido de la portada v7 con el diseño aprobado el 6-dic-2026. Uso:
//   BASE=http://127.0.0.1:4173 SHOTS=carpeta PLAYWRIGHT_MODULE=<ruta> node scripts/es443-check.cjs   (build o servidor con VITE_ENABLE_LANDING_V7/PROFESSIONALS/TRUST_FAQ=true)
// Alto completo (1920×1200 … 390×844, 1920×800, 1366×640 y 320×700), ES/EN, Día/Noche, letra normal y grande (la del navegador a 24 px, por CDP: Page.setFontSizes).
// Mide: desborde, barra de navegación en una fila, texto del héroe sin tapar el sol ni la barra de abajo, botón y enlace en la primera pantalla (móvil), etiquetas iguales,
// contraste sobre los píxeles reales (se oculta el texto y se fotografía lo que queda detrás), «Hoy» pareja, aviso del recorrido bajo las tarjetas, pie alineado y sin «·» suelto.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const SHOTS = process.env.SHOTS || ''
const ONLY = process.env.ONLY || '' // p. ej. ONLY=390 para un solo ancho
let fails = 0, checks = 0
const ok = (cond, name) => { checks++; if (!cond) { console.log(`FALLA ${name}`); fails++ } }
const SIZES = [[1920, 1200], [1920, 960], [1920, 800], [1440, 900], [1366, 768], [1366, 640], [1280, 800], [1024, 768], [768, 1024], [390, 844], [320, 700]]
// selector, contraste mínimo (3 = texto grande, 4,5 = normal)
const TEXTS = [['.v7-hero__text .v7-eyebrow', 4.5], ['.v7-hero__text h1', 3], ['.v7-hero__text h1 em', 3], ['.v7-hero__text .v7-sentence', 4.5], ['.v7-hero__text .v7-link', 4.5], ['.v7-hero__text .v7-btn', 4.5],
  ['.v7-hero .v7-facts li', 4.5], ['.v7-key li', 4.5], ['.v7-chip', 4.5], ['.v7-caption', 4.5], ['.v7-final__pro a', 4.5], ['.v7-final__adults', 4.5],
  ['.v7-final h2', 3], ['.v7-final__wrap > p:not([class])', 4.5], ['.v7-final .v7-btn', 4.5], ['.v7-ft span', 4.5], ['.v7-ft a', 4.5]] // ES-446: cierre sobre el paisaje y pie

async function contrast(page) {
  // Se recorre la página por pantallas (sin captura de página completa: ésta cambia la letra del navegador y los tamaños). En cada una se oculta el texto y se
  // fotografía lo que queda detrás de cada línea; la barra pegajosa del marco se salta (solo se miden las líneas con 110 px libres arriba, o en la primera pantalla).
  const sel = TEXTS.map(([s]) => s)
  // los colores se leen ANTES de ocultar el texto (con el texto transparente todos saldrían «transparente»)
  await page.evaluate((list) => list.forEach((s) => document.querySelectorAll(s).forEach((e) => { e.dataset.c443 = getComputedStyle(e).color; e.querySelectorAll('*').forEach((d) => { d.dataset.c443 = getComputedStyle(d).color }) })), sel)
  const hide = await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }\n' + TEXTS.map(([s]) => `${s}, ${s} * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; }`).join('\n') + '\n.v7-eyebrow__sep { opacity: 0 !important }' })
  const { H, total } = await page.evaluate(() => ({ H: innerHeight, total: document.documentElement.scrollHeight }))
  const worst = {}
  for (let y = 0; y < total; y += Math.floor(H * 0.6)) {
    await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(160)
    const lines = await page.evaluate(([list, first]) => list.flatMap((s, idx) => [...document.querySelectorAll(s)].flatMap((e) => {
      const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); const out = []
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim()) continue
        const c = n.parentElement.dataset.c443 || e.dataset.c443
        const range = document.createRange(); range.selectNodeContents(n)
        for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1 && r.bottom <= innerHeight && r.top >= (first ? 0 : 110)) out.push({ idx, x: r.left, y: r.top, w: r.width, h: r.height, color: c })
      }
      return out
    })), [sel, await page.evaluate(() => scrollY === 0)])
    if (!lines.length) continue
    const shot = (await page.screenshot()).toString('base64')
    const res = await page.evaluate(async ([png, list]) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode()
      const k = img.width / innerWidth
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height
      const g = canvas.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
      const lum = (r, gr, b) => 0.2126 * f(r) + 0.7152 * f(gr) + 0.0722 * f(b)
      const out = {}
      for (const l of list) {
        const x = Math.max(0, Math.floor(l.x * k)), y = Math.max(0, Math.floor(l.y * k)), w = Math.floor(Math.min(l.w * k, img.width - x)), h = Math.floor(Math.min(l.h * k, img.height - y))
        if (w < 1 || h < 1) continue
        const [cr, cg, cb, ca = 1] = l.color.match(/[\d.]+/g).map(Number), d = g.getImageData(x, y, w, h).data, ratios = []
        for (let i = 0; i < d.length; i += 4) { const back = lum(d[i], d[i + 1], d[i + 2]), text = lum(cr * ca + d[i] * (1 - ca), cg * ca + d[i + 1] * (1 - ca), cb * ca + d[i + 2] * (1 - ca)); ratios.push((Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05)) }
        ratios.sort((a, b) => a - b)
        out[l.idx] = Math.min(out[l.idx] ?? 99, ratios[Math.floor(ratios.length * 0.02)]) // percentil 2: ignora píxeles sueltos de borde
      }
      return out
    }, [shot, lines])
    for (const [i, v] of Object.entries(res)) worst[i] = Math.min(worst[i] ?? 99, v)
  }
  await hide.evaluate((n) => n.remove()); await page.evaluate(() => scrollTo(0, 0))
  return Object.entries(worst).map(([i, v]) => [Number(i), Math.round(v * 100) / 100])
}

async function openPage(browser, { width, height, large, scheme, lang, motion }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: motion })
  const page = await context.newPage()
  if (large) { const cdp = await context.newCDPSession(page); await cdp.send('Page.enable'); await cdp.send('Page.setFontSizes', { fontSizes: { standard: 24, fixed: 20 } }) }
  await page.addInitScript((l) => { localStorage.setItem('elv_lang', l) }, lang)
  await page.route('**/api/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
  return { context, page }
}

;(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  const fs = SHOTS ? require('fs') : null
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })
  for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const large of [false, true]) for (const [width, height] of SIZES) {
    if (ONLY && String(width) !== ONLY) continue
    const tag = `${lang} ${scheme} ${large ? 'letra-grande' : 'letra-normal'} ${width}x${height}`
    const { context, page } = await openPage(browser, { width, height, large, scheme, lang, motion: 'no-preference' })
    const errors = []; page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-demo'); await page.evaluate(() => { document.fonts.ready; document.activeElement?.blur?.() }); await page.waitForTimeout(5200)
    const m = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height, w: b.width } }
      const doc = document.documentElement
      const facts = [...document.querySelectorAll('.v7-hero .v7-facts li')].map((e) => { const c = getComputedStyle(e); return [c.fontSize, c.fontWeight, c.backgroundColor, c.paddingLeft, c.borderTopWidth].join('|') })
      const hero = r('.v7-hero'), header = r('.cg-header'), text = r('.v7-hero__text'), bar = r('.v7-herobar'), btn = r('.v7-hero .v7-btn'), link = r('.v7-hero .v7-link'), lastFact = r('.v7-hero .v7-facts li:last-child')
      const legalLinks = [...document.querySelectorAll('.v7-ft a')].map((e) => e.getBoundingClientRect())
      const foot = document.querySelector('.v7-ft span'), footLeft = foot ? foot.getBoundingClientRect().left : null
      const today = [...document.querySelectorAll('.v7-today li')].map((e) => Math.round(e.getBoundingClientRect().height))
      const ladder = r('.v7-ladder'), unavail = r('.v7-stop__unavail'), pro = r('.v7-final__pro'), cards = [...document.querySelectorAll('.v7-stop')].map((e) => e.getBoundingClientRect().bottom)
      const sun = (() => { const c = document.querySelector('.v7-viz canvas'); if (!c) return null; const b = c.getBoundingClientRect(); return { x: b.left + 0.52 * b.width, r: b.height * 0.042 } })()
      return { vw: doc.clientWidth, over: doc.scrollWidth - doc.clientWidth, facts, hero, header, text, bar, btn, link, lastFact, legalLinks: legalLinks.map((b) => ({ l: b.left, t: b.top, b: b.bottom, r: b.right })), footLeft, today, ladder, unavail, pro, cards,
        sun, gauge: !!document.querySelector('.v7-gauge, .v7-lbl, .v7-marks'), chips: document.querySelectorAll('.v7-herobar .v7-chip').length, buttons: document.querySelectorAll('.v7-hero__text .v7-btn').length, compact: document.querySelector('.cg-header')?.hasAttribute('data-compact'),
        root: getComputedStyle(doc).fontSize, dot: /·/.test(document.querySelector('.v7-ft')?.textContent ?? ''), eyebrowSep: getComputedStyle(document.querySelector('.v7-eyebrow__sep') ?? document.body).display, canvasOk: !!document.querySelector('.v7-viz canvas') }
    })
    ok(m.over <= 0, `${tag} sin desplazamiento horizontal (${m.over})`)
    ok(m.pro && m.pro.w > 0, `${tag} el enlace «¿Eres profesional…?» del cierre está presente (build con VITE_ENABLE_LANDING_PROFESSIONALS=true)`)
    ok(!m.gauge && m.chips === 1 && m.buttons === 1, `${tag} héroe sin medidor/rótulos, un botón y solo «Pausar» en la barra (${m.gauge} ${m.chips} ${m.buttons})`)
    ok(m.facts.length === 3 && new Set(m.facts).size === 1, `${tag} tres etiquetas iguales, la tercera la frase de 18+ (${[...new Set(m.facts)].join(' ; ')})`)
    ok(errors.length === 0, `${tag} errores de página: ${errors.join(' / ')}`)
    ok(m.canvasOk, `${tag} lienzo presente`)
    if (width > 900) {
      // barra: una sola fila (alto de una píldora) o menú compacto; el texto no pisa el sol ni la barra de abajo
      ok(m.header.h < 100 || m.compact, `${tag} barra de navegación en una fila (${Math.round(m.header.h)} px)`)
      ok(m.text.b <= m.bar.t + 1, `${tag} texto del héroe termina antes de la barra de abajo (${Math.round(m.text.b)} > ${Math.round(m.bar.t)})`)
      ok(m.text.t >= m.header.b - 2, `${tag} el héroe empieza bajo la barra de navegación (${Math.round(m.text.t)} < ${Math.round(m.header.b)})`)
      const textRight = Math.max(m.text.r, m.btn.r, m.link.r)
      ok(m.sun && textRight <= m.sun.x - m.sun.r, `${tag} el texto no tapa el sol (texto hasta ${Math.round(textRight)}, sol desde ${m.sun && Math.round(m.sun.x - m.sun.r)})`)
      ok(m.eyebrowSep !== 'none', `${tag} el « · » del antetítulo se ve en escritorio`)
    } else {
      if (!(large && width < 360)) ok(m.btn.b <= height && m.link.b <= height, `${tag} botón y enlace en la primera pantalla (botón hasta ${Math.round(m.btn.b)}, enlace hasta ${Math.round(m.link.b)} de ${height})`)
      ok(m.eyebrowSep === 'none', `${tag} sin «·» suelto en el antetítulo móvil`)
    }
    // «Hoy»: dos columnas desde 700 px (en em, con letra grande bajan antes) y filas del mismo alto por fila; aviso del piloto debajo
    const maxRow = Math.max(...m.today), minRow = Math.min(...m.today)
    if (width >= 700 && !large) ok(maxRow - minRow <= 1, `${tag} «Hoy» con filas del mismo alto (${minRow}…${maxRow})`)
    // recorrido: el aviso del catálogo va siempre bajo la última tarjeta, a todo el ancho de la lista
    ok(m.unavail && m.unavail.t >= Math.max(...m.cards) - 1, `${tag} aviso del catálogo bajo las tarjetas (${m.unavail && Math.round(m.unavail.t)} < ${Math.round(Math.max(...m.cards))})`)
    // pie: enlaces alineados con la frase del pie; en móvil, uno por línea y sin «·»
    ok(m.legalLinks.length === 3, `${tag} el pie tiene los tres enlaces`)
    if (width <= 700) ok(Math.abs(m.legalLinks[0].l - m.footLeft) <= 2, `${tag} enlaces del pie alineados con la frase (${m.legalLinks[0]?.l} vs ${m.footLeft})`)
    else ok(m.legalLinks[0].l > m.footLeft + 100 || (Math.abs(m.legalLinks[0].l - m.footLeft) <= 2 && m.legalLinks.every((b) => Math.abs(b.t - m.legalLinks[0].t) <= 1)), `${tag} enlaces del pie a la derecha de la frase, o juntos en la línea de abajo si no caben (${m.legalLinks[0]?.l} vs ${m.footLeft})`)
    if (width <= 700) ok(m.legalLinks.every((b, i, a) => i === 0 || b.t >= a[i - 1].b - 1), `${tag} pie: un enlace por línea`)
    ok(!m.dot, `${tag} sin «·» en el pie`)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${tag.replace(/ /g, "_")}_heroe.png` })
    // contraste sobre píxeles reales (héroe, leyenda, recorrido y cierre)
    const result = await contrast(page)
    for (const [idx, v] of result) ok(v >= TEXTS[idx][1], `${tag} contraste ${TEXTS[idx][0]} = ${v} (mín ${TEXTS[idx][1]})`)
    if (SHOTS) { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200); await page.screenshot({ path: `${SHOTS}/${tag.replace(/ /g, '_')}_heroe.png` }) }
    await context.close()
  }
  // movimiento reducido: imagen fija, sin bucle de dibujo
  for (const [width, height] of [[1920, 960], [390, 844]]) {
    const { context, page } = await openPage(browser, { width, height, large: false, scheme: 'light', lang: 'es', motion: 'reduce' })
    await page.addInitScript(() => { const fill = CanvasRenderingContext2D.prototype.fillRect; CanvasRenderingContext2D.prototype.fillRect = function (...a) { this.canvas.__draws = (this.canvas.__draws || 0) + 1; return fill.apply(this, a) } })
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-demo'); await page.waitForTimeout(1500)
    const a = await page.evaluate(() => document.querySelector('.v7-viz canvas').__draws ?? 0); await page.waitForTimeout(1500)
    const b = await page.evaluate(() => document.querySelector('.v7-viz canvas').__draws ?? 0)
    ok(a > 0 && a === b, `movimiento reducido ${width}x${height}: imagen fija (${a} → ${b} dibujos)`)
    await context.close()
  }
  await browser.close()
  console.log(`${checks} comprobaciones, ${fails} fallos`)
  process.exit(fails ? 1 : 0)
})()
