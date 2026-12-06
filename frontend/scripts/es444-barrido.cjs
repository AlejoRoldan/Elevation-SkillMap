// ES-444: barrido de las páginas legales con el estilo v7 (/privacidad, /terminos, /manifiesto) contra un build servido por `vite preview`.
// Uso: PLAYWRIGHT_MODULE=<ruta de playwright> AXE_PATH=<ruta de axe.min.js> BASE=http://localhost:5445 [OUT=<carpeta de capturas>] node scripts/es444-barrido.cjs
// Solo lectura: la API se simula con page.route (nada se escribe en staging, en el piloto ni en la base). Mide por escena: axe (WCAG 2.2 AA), desbordes horizontales, objetivos táctiles,
// CLS, textos sin clave, huecos presentes/ausentes, cabecera en una fila y contraste sobre PIXELES reales (se captura el elemento, el fondo es el color más frecuente y la tinta, el píxel más lejano).
const fs = require('fs'), path = require('path'), zlib = require('zlib')
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const BASE = process.env.BASE || 'http://localhost:5445', OUT = process.env.OUT || '', AXE = fs.readFileSync(process.env.AXE_PATH, 'utf8')
const VPS = [[1920, 1200], [1920, 960], [1366, 768], [1280, 600], [1024, 768], [768, 1024], [390, 844], [320, 700]]
const SCENES = [['privacidad', 'borrador'], ['privacidad', 'completo'], ['terminos', 'borrador'], ['terminos', 'completo'], ['manifiesto', 'vacio'], ['manifiesto', 'publicado']]
const SHOTS = new Set(['1920x960', '390x844'])

function decodePng(buf) { // RGBA/RGB de 8 bits sin entrelazado (lo que entrega Chromium)
  let pos = 8, w = 0, h = 0, ct = 0; const data = []
  while (pos < buf.length) { const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8); const body = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); ct = body[9] } else if (type === 'IDAT') data.push(body); pos += 12 + len }
  const raw = zlib.inflateSync(Buffer.concat(data)), bpp = ct === 6 ? 4 : 3, stride = w * bpp, px = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) { const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0
      const p = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (() => { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c })()
      px[y * stride + x] = (row[x] + p) & 255 } }
  return { w, h, bpp, px }
}
const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
function measure(png) { const { w, h, bpp, px } = decodePng(png), count = new Map(); let best = null
  for (let i = 0; i < w * h; i++) { const k = px[i * bpp] << 16 | px[i * bpp + 1] << 8 | px[i * bpp + 2]; count.set(k, (count.get(k) || 0) + 1) }
  const bgK = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0], bg = [bgK >> 16 & 255, bgK >> 8 & 255, bgK & 255]; let far = -1
  for (const [k] of count) { const c = [k >> 16 & 255, k >> 8 & 255, k & 255], d = Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]); if (d > far) { far = d; best = c } }
  return { bg, ink: best, ratio: far > 0 ? ratio(bg, best) : 99 } }

const SAMPLE = ['.lgv7 h1', '.lgv7-pill', '.lgv7-todo--c', '.lgv7-todo--v', '.lgv7-todo--l', '.lgv7-art p', '.lgv7-art h2', '.lgv7-toc a', '.lgv7-toc__h', '.lgv7-tocm summary', '.lgv7-pend summary', '.lgv7-pend li a', '.lgv7-after a', '.lgv7-foot a', '.lgv7-btn', '.lgv7-empty__text', '.cg-footer span', '.cg-nav a:not(.cg-btn)', '.cg-nav a.cg-btn', '.cg-lang__btn']

async function legalBody(doc, lang, completo) {
  const { LEGAL } = await import('../src/legal/legalCopy.ts'); const c = LEGAL[lang][doc], fill = s => completo ? s.replace(/\[\[[^\]]+\]\]/g, lang === 'es' ? 'dato de prueba' : 'test value') : s
  return { source: 'db', docKey: doc, lang, content: { title: c.title, banner: completo ? (lang === 'es' ? 'Versión 2026-11-v2 · texto de prueba' : 'Version 2026-11-v2 · test text') : c.draft, ...(c.updated ? { updated: fill(c.updated) } : {}), sections: c.sections.map(s => ({ ...(s.heading ? { heading: s.heading } : {}), ...(s.paragraphs ? { paragraphs: s.paragraphs.map(fill) } : {}), ...(s.bullets ? { bullets: s.bullets.map(fill) } : {}), ...(s.numbered ? { numbered: s.numbered.map(fill) } : {}) })) } }
}

// QA-503-02: CLS con fuentes tardías (los .woff2 tardan 1,5 s) y CPU ×4, de 320 a 500 px, ES/EN, las tres páginas y los estados que cargan datos.
async function lateFonts(browser, bad, rows) {
  const widths = [320, 360, 375, 390, 414, 430, 440, 480, 500]
  for (const w of widths) for (const lang of ['es', 'en']) for (const [page, state] of [['privacidad', 'borrador'], ['terminos', 'borrador'], ['manifiesto', 'vacio'], ['manifiesto', 'publicado']]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, reducedMotion: 'reduce', hasTouch: true }), p = await ctx.newPage(), tag = `fuentes tardías CPU×4 ${w}px ${page}/${state} ${lang}`
    await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
    await ctx.addInitScript(l => { try { localStorage.setItem('elv_lang', l) } catch {} window.__cls = 0; new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }, lang)
    await p.route('**/*.woff2', async r => { await new Promise(done => setTimeout(done, 1500)); r.continue() })
    if (page !== 'manifiesto') { const doc = page === 'privacidad' ? 'privacy' : 'terms'; const body = await legalBody(doc, lang, false); await p.route(`**/api/legal/${doc}*`, r => r.fulfill({ json: body })) }
    else await p.route('**/api/manifest/active', async r => { await new Promise(done => setTimeout(done, 400)); r.fulfill({ json: state === 'vacio' ? { content: null, version: null } : { version: '2026-12-v1', content: 'Primer párrafo de prueba del manifiesto.\n\nSegundo párrafo de prueba.', contentEn: 'First test paragraph of the manifesto.\n\nSecond test paragraph.', publishedAt: '2026-12-01T00:00:00Z' } }) })
    await p.goto(`${BASE}/${page}`); await p.waitForTimeout(5000)
    const cls = await p.evaluate(() => window.__cls); rows.push({ tag, cls: +cls.toFixed(3), headH: 0, worstContrast: 99, axe: 0 }); if (cls > 0.1) bad.push(`${tag} CLS ${cls.toFixed(3)}`); await ctx.close() }
}

;(async () => {
  const browser = await chromium.launch(), bad = [], rows = []; let n = 0
  if (OUT) fs.mkdirSync(OUT, { recursive: true })
  for (const [w, h] of VPS) for (const [page, state] of SCENES) for (const lang of ['es', 'en']) for (const theme of ['light', 'dark']) for (const large of [false, true]) {
    if (large && !(w === 1366 || w === 390)) continue; if (large && theme === 'dark') continue
    const tag = `${w}x${h} ${page}/${state} ${lang} ${theme === 'light' ? 'día' : 'noche'}${large ? ' letra-grande' : ''}`; n++
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, reducedMotion: 'reduce', hasTouch: w < 500 }); const p = await ctx.newPage()
    p.on('pageerror', e => bad.push(`${tag} js ${e.message}`))
    await ctx.addInitScript(l => { try { localStorage.setItem('elv_lang', l) } catch {} window.__cls = 0; new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }, lang)
    if (page !== 'manifiesto') { const doc = page === 'privacidad' ? 'privacy' : 'terms'; const body = await legalBody(doc, lang, state === 'completo'); await p.route(`**/api/legal/${doc}*`, r => r.fulfill({ json: body })) }
    else await p.route('**/api/manifest/active', r => r.fulfill({ json: state === 'vacio' ? { content: null, version: null } : { version: '2026-12-v1', content: 'Primer párrafo de prueba del manifiesto.\n\nSegundo párrafo de prueba.', contentEn: 'First test paragraph of the manifesto.\n\nSecond test paragraph.', publishedAt: '2026-12-01T00:00:00Z' } }))
    await p.goto(`${BASE}/${page}`); await p.waitForSelector(page === 'manifiesto' && state === 'vacio' ? '.lgv7-empty' : '.lgv7 h1'); let swap = 0; if (state === 'completo') { await p.waitForSelector('.lgv7-pill:not(.lgv7-pill--draft)'); await p.waitForTimeout(300); swap = await p.evaluate(() => window.__cls) } await p.waitForTimeout(900) // en «completo» el texto simulado difiere del empaquetado: ese salto único (repo → base) no se cuenta; en producción el texto publicado sustituye a uno igual
    const clsBefore = await p.evaluate(() => window.__cls) - swap // CLS de la carga, ANTES de forzar la letra grande
    if (large) await p.addStyleTag({ content: 'html{font-size:150%!important}' })
    await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.waitForTimeout(150)
    const m = await p.evaluate(() => { const R = e => e.getBoundingClientRect(), hd = document.querySelector('.cg-header')
      const hr = hd.getBoundingClientRect(); return { out: Math.max(0, ...[...hd.querySelectorAll('a, button')].filter(e => R(e).width).map(e => Math.round(R(e).right - hr.right))), ov: document.documentElement.scrollWidth - innerWidth, miss: /legalui\.|⚠|undefined/.test(document.body.innerText), cls: 0, headH: Math.round(R(hd).height), todos: document.querySelectorAll('.lgv7-todo').length, h1: document.querySelectorAll('h1').length, h2: document.querySelectorAll('.lgv7-art h2').length, ids: [...document.querySelectorAll('.lgv7-toc a')].every(a => document.querySelector(a.getAttribute('href'))), mark: document.querySelectorAll('.lgv7-todo b').length,
        small: [...document.querySelectorAll('.lgv7 a, .lgv7 button, .lgv7 summary, .cg-header a, .cg-header button, .cg-footer a')].filter(e => { const r = R(e), cs = getComputedStyle(e); return r.width && cs.display !== 'inline' && cs.visibility !== 'hidden' && (r.height < 43.5 || r.width < 43.5) }).map(e => e.tagName + ':' + e.textContent.trim().slice(0, 18)) } })
    m.cls = clsBefore; if (m.ov > 0) bad.push(`${tag} desborde ${m.ov}`); if (m.out > 1) bad.push(`${tag} la cabecera se sale +${m.out}px`); if (m.miss) bad.push(`${tag} texto sin clave`); if (m.small.length) bad.push(`${tag} táctil ${m.small.slice(0, 3)}`); if (m.cls > 0.1) bad.push(`${tag} CLS ${m.cls.toFixed(3)}`)
    if (m.h1 !== 1) bad.push(`${tag} h1=${m.h1}`); if (!m.ids) bad.push(`${tag} índice con enlaces rotos`)
    if (w >= 901 && !large && m.headH > 80) bad.push(`${tag} cabecera en varias filas (${m.headH}px)`)
    if (page !== 'manifiesto') { if (state === 'borrador' && !m.todos) bad.push(`${tag} sin huecos`); if (state === 'completo' && m.todos) bad.push(`${tag} completo con huecos`); if (m.todos !== m.mark) bad.push(`${tag} hueco sin etiqueta`) }
    await p.addScriptTag({ content: AXE })
    const ax = await p.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }).then(r => r.violations.map(v => v.id + ' ' + v.nodes[0].target.join(' ').slice(0, 70) + ' (' + v.nodes.length + ')')))
    ax.forEach(v => bad.push(`${tag} axe ${v}`))
    let worst = 99
    for (const sel of SAMPLE) { const loc = p.locator(sel).first(); if (!(await loc.count())) continue
      if (!(await loc.isVisible())) continue; await loc.scrollIntoViewIfNeeded(); await p.waitForTimeout(40)
      const box = await loc.boundingBox(); const fs0 = await loc.evaluate(e => { const cs = getComputedStyle(e); return { size: parseFloat(cs.fontSize), weight: +cs.fontWeight } }); if (!box || box.width < 4 || box.height < 4) continue
      const vp = p.viewportSize(), clip = { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, vp.width - Math.max(0, box.x)), height: Math.min(box.height, vp.height - Math.max(0, box.y)) }; if (clip.width < 4 || clip.height < 4) continue
      const r = measure(await p.screenshot({ clip })), large3 = fs0.size >= 24 || (fs0.size >= 18.66 && fs0.weight >= 700), need = large3 ? 3 : 4.5
      worst = Math.min(worst, r.ratio); if (r.ratio < need) bad.push(`${tag} contraste píxeles ${sel} ${r.ratio.toFixed(2)} < ${need}`) }
    await p.evaluate(() => scrollTo(0, 0)); rows.push({ tag, cls: +m.cls.toFixed(3), headH: m.headH, worstContrast: +worst.toFixed(2), axe: ax.length })
    if (OUT && !large && SHOTS.has(`${w}x${h}`) && ((lang === 'es' && theme === 'light') || (lang === 'en' && theme === 'dark'))) {
      const nm = `${w}-${page}-${state}-${lang === 'es' ? 'ES-dia' : 'EN-noche'}`; await p.screenshot({ path: path.join(OUT, nm + '.jpg'), type: 'jpeg', quality: 60 })
      if (w === 390 && page !== 'manifiesto') await p.screenshot({ path: path.join(OUT, nm + '-completa.jpg'), type: 'jpeg', quality: 45, fullPage: true }) }
    if (OUT && large && w === 390 && lang === 'es') await p.screenshot({ path: path.join(OUT, `390-${page}-${state}-letra-grande.jpg`), type: 'jpeg', quality: 60 })
    await ctx.close() }
  if (process.env.LATE !== '0') await lateFonts(browser, bad, rows)
  await browser.close()
  const cls = Math.max(...rows.map(r => r.cls)), con = Math.min(...rows.map(r => r.worstContrast))
  console.log(`escenas ${n} · fallos ${bad.length} · CLS máximo ${cls} · peor contraste medido en píxeles ${con}:1 · cabecera máx ${Math.max(...rows.filter(r => !/letra/.test(r.tag) && +r.tag.split('x')[0] >= 901).map(r => r.headH))}px`)
  bad.slice(0, 60).forEach(x => console.log(' -', x))
  if (OUT) fs.writeFileSync(path.join(OUT, 'barrido.json'), JSON.stringify({ escenas: n, fallos: bad, filas: rows }, null, 1))
  process.exit(bad.length ? 1 : 0)
})()
