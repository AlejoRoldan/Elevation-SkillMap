// ES-419: marco, estilos y bandera de la portada v7. El navegador lo mide scripts/es419-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
// ES-423: el héroe pasó a su propio archivo y hoja; las aserciones miran ambos
const page = read('../src/pages/LandingPage.tsx'), v7 = read('../src/components/portada-v7/LandingV7.tsx') + read('../src/components/portada-v7/HeroV7.tsx'), css = read('../src/components/portada-v7/landing-v7.css') + read('../src/components/portada-v7/hero-v7.css')

test('ES-419: la v7 solo existe con VITE_ENABLE_LANDING_V7 exactamente «true»; sin ella se dibuja la portada de siempre; el Dockerfile la declara sin valor', () => {
  assert.match(page, /const LandingV7 = import\.meta\.env\.VITE_ENABLE_LANDING_V7 === 'true' \? lazy\(\(\) => import\('\.\.\/components\/portada-v7\/LandingV7'\)\) : null/)
  assert.match(page, /if \(LandingV7\) return/); assert.ok(page.includes('<Hero text={text} />') && page.includes('<LandingTail '))
  const docker = read('../../Dockerfile')
  assert.match(docker, /ARG VITE_ENABLE_LANDING_V7\r?\nENV VITE_ENABLE_LANDING_V7=\$VITE_ENABLE_LANDING_V7/)
})

test('ES-419: todo selector de la hoja queda limitado a la portada (.v7 o el marco que la contiene); no toca tokens globales', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*\{[^}]*\}/g, '' /* ES-423: las fuentes de respaldo no son reglas con selector */).replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean)
  for (const selector of rules.flatMap(s => s.split(/,(?![^(]*\))/)).map(s => s.trim())) assert.match(selector, /^(\.v7\b|\.v7-|\.cg\.cg-frame:has\((\.v7|:is\(\.v7, \.lgv7\))\))/, selector) // ES-444: el marco que contiene la portada (.v7) o una página legal (.lgv7)
})

test('ES-419: huecos para la escena y las secciones, anclas enlazadas, banderas de profesionales y confianza, un solo h1 y solo textos del catálogo', () => {
  for (const slot of ['heroe', 'escena', 'como-funciona', 'demostracion', 'privacidad', 'disponible', 'profesionales', 'preguntas', 'cierre']) assert.ok(v7.includes(`data-slot="${slot}"`), slot)
  assert.match(v7, /className="v7-viz" data-slot="escena"/); assert.match(v7, /<AmanecerScene /) // ES-423: el hueco ya tiene la escena; el lienzo sigue oculto a lectores (AmanecerScene)
  assert.ok(v7.includes('id="como-funciona"') && v7.includes('id="privacidad"'))
  assert.match(v7, /professionals && <div data-slot="profesionales"/); assert.match(v7, /trust && <div data-slot="preguntas"/)
  assert.equal((v7.match(/<h1/g) ?? []).length, 1); assert.doesNotMatch(v7, /<canvas|lang === /)
})

test('ES-419: el menú móvil reutiliza el cajón del marco en modo invitado (sin nombre ni «Cerrar sesión») y solo cuando la pantalla lo pide', () => {
  const frames = read('../src/shell/frames.tsx'), drawer = read('../src/shell/NavDrawer.tsx')
  assert.match(v7, /<PublicFrame migrated mobileMenu footer={<FooterV7 /); assert.match(frames, /drawer=\{mobileMenu \? \{[^\n]*guest: true \} : undefined\}/)
  assert.match(drawer, /\{!guest && <p className="cg-drawer__who">/); assert.match(drawer, /\{!guest && <div className="cg-drawer__foot">/)
})
