// ES-443: diseño aprobado el 6-dic-2026 para la portada v7 (héroe, «Hoy», recorrido, cierre y pie). El navegador lo mide scripts/es443-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const dir = '../src/components/portada-v7/'
const hero = read(`${dir}HeroV7.tsx`), heroCss = read(`${dir}hero-v7.css`), anchos = read(`${dir}anchos-v7.css`), journey = read(`${dir}Journey.tsx`), journeyCss = read(`${dir}Journey.css`)
const engine = read('../src/components/amanecer/engine.ts'), frame = read('../src/shell/Frame.tsx'), narrow = read('../src/shell/narrowHeader.ts')

test('ES-443: héroe sin medidor, sin rótulos sobre el dibujo ni chips de etapa; un botón + enlace; etiquetas iguales', () => {
  assert.doesNotMatch(hero, /v7-gauge|v7-tick|v7-lbl|v7-marks|choose\(|replay/)
  assert.doesNotMatch(heroCss + anchos, /v7-gauge|v7-lbl|v7-marks|v7-tick/)
  assert.equal((hero.match(/className="v7-btn/g) ?? []).length, 1)
  assert.match(hero, /<Link className="v7-btn" to="\/login\?mode=register">\{p\('cta_create'\)\}<\/Link>\s*<a className="v7-link" href="#ejemplo"/)
  assert.match(heroCss, /\.v7-facts li \{[^}]*font: 500 \.875rem/) // una sola regla para todas las etiquetas
})

test('ES-443: velo solo detrás del texto, sin borde ni franja; leyenda y «Pausar animación» en la barra de abajo, fuera del dibujo', () => {
  assert.match(heroCss, /\.v7-hero__text::before \{[^}]*radial-gradient\(closest-side/)
  assert.doesNotMatch(heroCss + anchos, /linear-gradient\(90deg, var\(--v7-veil\)/)
  assert.doesNotMatch(heroCss.match(/\.v7-hero__text::before \{[^}]*\}/)[0], /border/)
  assert.ok(hero.indexOf('v7-herobar') > hero.indexOf('<AmanecerScene ') && hero.includes('aria-hidden="true">\n            <li>') || hero.includes('<ul className="v7-key" aria-hidden="true">'))
})

test('ES-443: el primer plano (lomas con pinos y sendero) está en el motor, en una capa en caché, solo cuando el CSS lo pide (--fg)', () => {
  assert.match(engine, /function paintForeground/); assert.match(engine, /function drawForeground/)
  assert.match(engine, /getPropertyValue\('--fg'\)\.trim\(\) === '1'/)
  assert.match(heroCss, /@media \(min-width: 901px\) \{[\s\S]*--fg: 1/)
  assert.match(engine, /layerKey !== key/) // se rehace solo si cambian tamaño, tema o luz
})

test('ES-443: «Hoy» en 2 columnas con filas del mismo alto; recorrido con el aviso siempre bajo las tarjetas y «En preparación» sobre el título', () => {
  assert.doesNotMatch(anchos, /repeat\(4, minmax/); assert.match(anchos, /\.v7-today \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); grid-auto-rows: 1fr/)
  assert.doesNotMatch(journey, /\{n === 5 && !wide/); assert.doesNotMatch(journey, /\{wide && <p className="v7-stop__unavail"/)
  assert.ok(journey.indexOf('</ol>') < journey.indexOf('v7-stop__unavail'))
  assert.ok(journey.indexOf("v7-badge v7-badge--soon") < journey.indexOf('<h3 id={`v7-journey-s${n}`}>'))
  assert.match(journeyCss, /v7-stop__limit \{[^}]*color: var\(--v7-ink\)/)
})

test('ES-443: letra grande: la barra de navegación pública pasa al menú compacto sin cambiar nada con letra normal', () => {
  assert.match(narrow, /LARGE_TEXT_HEADER_QUERY = '\(max-width: 56\.26em\), \(min-width: 1024\.5px\) and \(max-width: 64em\)'/)
  assert.match(frame, /useLargeTextHeader\(!!drawer\?\.guest\)/)
  // con 16 px: 56,26 em = 900,2 px (lo de siempre) y 64 em = 1024 px < 1024,5 px (rango vacío)
  assert.ok(56.26 * 16 < 901 && 64 * 16 < 1024.5)
})
