// ES-423: héroe de la portada v7. El navegador lo mide scripts/es423-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const hero = read('../src/components/portada-v7/HeroV7.tsx'), box = read('../src/components/portada-v7/LandingV7.tsx'), css = read('../src/components/portada-v7/hero-v7.css')
const catalog = read('../../shared/landing-content.json') + read('../../shared/landing-content-v7.json')

test('ES-423: el contenedor monta el héroe y el héroe monta la escena con etapa, pausa, movimiento reducido y estado en texto', () => {
  assert.match(box, /<HeroV7 text=\{text\} optional=\{optional\} paused=\{paused\} onTogglePause=/)
  assert.match(box, /const text = \(key: string\) => landingV7Text\(key, lang, values\)/) // ES-422: sin esto las claves de la v7 saldrían como su nombre
  assert.match(hero, /<AmanecerScene stage=\{stage\} paused=\{paused\} reducedMotion=\{reducedMotion\} foreground clearance=\{clearance\} status=/)
  assert.match(hero, /useSceneAutoplay\(\{ paused, reducedMotion \}\)/)
})

test('ES-423: todas las claves existen en el catálogo ES/EN; la frase de 18+ solo sale si su clave existe (no se inventa); sin textos por idioma', () => {
  const keys = [...hero.matchAll(/\bp\('([^']+)'\)/g)].map(m => m[1]).concat([...hero.matchAll(/\bh\('([^']+)'\)/g)].map(m => `hero.${m[1]}`), ['hero.stage0', 'hero.stage1', 'hero.stage2', 'hero.hint_touch', 'hero.hint_mouse', 'hero.play', 'hero.level', 'hero.level0'])
  assert.ok(keys.length > 12)
  for (const key of keys) assert.ok(catalog.includes(`"landing.portada.${key}"`), key)
  assert.doesNotMatch(hero, /lang === /)
  assert.ok(hero.includes("optional('landing.portada.adults')")) // ES-443: opcional por si un entorno antiguo no la trae
  assert.ok(catalog.includes('"landing.portada.adults"')) // ES-443: la frase de 18+ ya está en el catálogo (diseño aprobado el 6-dic)
})

test('ES-423: fondo en CSS por debajo del lienzo si el motor no carga; el motor sigue fuera del bloque del héroe', () => {
  assert.ok(hero.indexOf('v7-viz__fallback') < hero.indexOf('<AmanecerScene '))
  assert.match(css, /\.v7-viz__fallback \{[^}]*linear-gradient/)
  assert.doesNotMatch(hero, /amanecer\/engine/)
})
