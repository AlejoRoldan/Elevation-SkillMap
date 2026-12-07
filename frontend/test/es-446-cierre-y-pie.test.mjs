// ES-446: cierre con el paisaje animado del amanecer y pie aprobado. La medición en navegador real la hace scripts/es446-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const closing = read('../src/components/portada-v7/Closing.tsx'), engine = read('../src/components/amanecer/engine.ts'), box = read('../src/components/portada-v7/LandingV7.tsx')

test('ES-446: el cierre monta el paisaje (aves, parte baja, sendero y bandera) solo cerca de la pantalla y respeta la pausa de la portada', () => {
  assert.match(closing, /\{near && <AmanecerScene stage=\{2\} paused=\{paused\} status="" low birds speed=\{5\} from=\{0\.25\} reach=\{0\.16\} \/>\}/)
  assert.match(closing, /className="v7-final__scene" aria-hidden="true"/)
  assert.match(box, /<Closing [^\n]*paused=\{paused\} \/>/); assert.match(box, /<HeroV7 [^\n]*paused=\{paused\}/)
})

test('ES-446: el motor no dibuja en bucle fuera de pantalla, con la pestaña oculta ni con movimiento reducido (mismas guardas que el héroe)', () => {
  assert.match(engine, /const canRun = \(\) => visible && !hidden/)
  assert.match(engine, /IntersectionObserver/); assert.match(engine, /visibilitychange/)
  assert.match(engine, /if \(paused \|\| reduced\) \{ if \(raf\) cancelAnimationFrame\(raf\); raf = 0; pointerTarget = 0; settle\(\); draw\(\); return \}/)
  assert.match(engine, /if \(options\.low\) \{ sy = parseFloat\(style\.getPropertyValue\('--low'\)\) \|\| 0\.55; oy = H \* \(1 - sy\) \}/)
})

test('ES-446: el pie es uno solo (portada y legales), con la frase y los tres enlaces desde el catálogo', () => {
  const foot = read('../src/components/portada-v7/FooterV7.tsx')
  for (const key of ['landing.portada.not.1', 'landing.portada.footer.manifest', 'landing.trust.policy', 'landing.portada.footer.terms']) assert.ok(foot.includes(`text('${key}')`), key)
  assert.doesNotMatch(foot, />\s*[A-Za-zÁÉÍÓÚáéíóú][^<>{}=()]{3,}<\//)
  for (const file of ['../src/legal/LegalPage.tsx', '../src/pages/ManifestoPage.tsx']) assert.match(read(file), /footer=\{<LegalFooter \/>\}/)
  assert.doesNotMatch(box, /v7-legal/)
  assert.match(read('../src/shell/Frame.tsx'), /\{footer === true \? <SiteFooter \/> : footer \|\| null\}/)
})
