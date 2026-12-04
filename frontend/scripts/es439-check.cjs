// ES-439: ancho completo del héroe y el cierre de la portada v7. Uso: BASE=... SHOTS=carpeta node scripts/es439-check.cjs (build con VITE_ENABLE_LANDING_V7=true).
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://127.0.0.1:4173'
let fails = 0
const ok = (cond, name) => { console.log(`${cond ? 'OK ' : 'FALLA '} ${name}`); if (!cond) fails++ }
;(async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] })
  for (const lang of ['es', 'en']) for (const scheme of ['light', 'dark']) for (const [width, height] of [[320, 700], [390, 1000], [768, 1000], [901, 700], [901, 600], [1024, 768], [1100, 800], [1199, 800], [1200, 800], [1440, 1000], [1920, 1000], [2560, 1000]]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, reducedMotion: 'reduce' })
    await page.addInitScript(l => localStorage.setItem('elv_lang', l), lang)
    await page.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }))
    await page.goto(BASE + '/'); await page.waitForSelector('.v7-final'); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500)
    const m = await page.evaluate(() => {
      const box = s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) } }
      return { vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, hero: box('.v7-hero'), final: box('.v7-final'), head: box('.cg-header'), h1: box('#v7-title'), eyebrow: box('.v7-eyebrow'), bar: box('.v7-herobar'), sec: box('#como-funciona'), journey: box('#recorrido'), fh: box('.v7-final h2') }
    })
    const tag = `${lang} ${scheme} ${width}x${height}`
    // QA-497-01 y rótulos en móvil: ningún rótulo visible pisa el texto, la barra de niveles ni a otro rótulo, ni se sale de la escena.
    const clash = await page.evaluate(() => {
      const r = e => e.getBoundingClientRect()
      const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      const labels = [...document.querySelectorAll('.v7-lbl')].filter(e => getComputedStyle(e).opacity !== '0')
      const words = [...document.querySelectorAll('.v7-hero__text :is(h1, h1 em, p, a, li), .v7-gauge, .v7-herobar')]
      const scene = r(document.querySelector('.v7-viz'))
      const stacked = innerWidth <= 900
      const out = []
      labels.forEach((l, i) => {
        const a = r(l)
        if (words.some(w => hit(a, r(w)) && !(w.matches('.v7-herobar') && !stacked && innerHeight < 900))) out.push(l.textContent + ' pisa')
        if (labels.slice(i + 1).some(o => hit(a, r(o)))) out.push(l.textContent + ' pisa otro rótulo')
        if (a.left < scene.left || a.right > scene.right || a.top < scene.top || a.bottom > scene.bottom) out.push(l.textContent + ' fuera')
      })
      return { n: labels.length, out }
    })
    ok(clash.n === 3 && clash.out.length === 0, `${tag} rótulos legibles (${clash.n}) ${clash.out.join('; ')}`)
    ok(m.sw <= m.vw, `${tag} sin desplazamiento horizontal`)
    if (width > 900) {
      const gutter = Math.min(80, Math.max(16, width * 0.0417)), col = Math.max(gutter, (m.vw - 1760) / 2) // ES-442
      ok(m.hero.l === 0 && m.hero.r === m.vw && m.final.l === 0 && m.final.r === m.vw, `${tag} héroe y cierre de borde a borde (${m.hero.l}-${m.hero.r}/${m.vw})`)
      ok([m.eyebrow.l, m.bar.l, m.sec.l, m.fh.l].every(l => Math.abs(l - col) <= 1.5) && Math.abs(m.bar.r - (m.vw - col)) <= 1.5, `${tag} contenido en la columna (${col}: ${m.eyebrow.l},${m.bar.l},${m.sec.l},${m.fh.l})`)
      ok(Math.abs(m.journey.l - col) <= 1.5 && Math.abs(m.journey.w - (m.vw - 2 * col)) <= 2, `${tag} recorrido en la misma medida (${m.journey.l}, ${m.journey.w}/${m.vw})`)
      ok(m.eyebrow.t > m.head.b, `${tag} la cabecera no tapa el texto (${m.head.b} < ${m.eyebrow.t})`)
    } else { const g = Math.min(80, Math.max(16, width * 0.0417)); ok(Math.abs(m.hero.l - g) <= 1.5 && Math.abs(m.hero.r - (m.vw - g)) <= 1.5, `${tag} héroe con el margen común (${m.hero.l})`) }
    if (process.env.SHOTS && [320, 390, 901, 1024, 1440, 1920].includes(width) && (lang === 'es' || width === 1440)) await page.screenshot({ path: `${process.env.SHOTS}/v7-${lang}-${scheme}-${width}x${height}.png` })
    await page.close()
  }
  await browser.close()
  console.log(fails ? `${fails} fallas` : 'todo OK'); process.exit(fails ? 1 : 0)
})()
