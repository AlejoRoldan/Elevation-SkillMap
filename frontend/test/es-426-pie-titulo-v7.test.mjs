// ES-426: enlaces legales en el pie de la v7 y título de la pestaña. El navegador lo mide scripts/es426-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const box = read('../src/components/portada-v7/LandingV7.tsx')
const catalog = [...JSON.parse(read('../../shared/landing-content.json')), ...JSON.parse(read('../../shared/landing-content-v7.json'))]
const byKey = Object.fromEntries(catalog.map(e => [e.key, e]))

test('ES-426: el pie enlaza privacidad, términos y manifiesto, con textos ES/EN y rutas que existen', () => {
  const app = read('../src/App.tsx')
  for (const [route, key] of [['/privacidad', 'landing.trust.policy'], ['/terminos', 'landing.portada.footer.terms'], ['/manifiesto', 'landing.portada.footer.manifest']]) {
    assert.ok(read('../src/components/portada-v7/FooterV7.tsx').includes(`<Link to="${route}">{text('${key}')}</Link>`), route) // ES-446: el pie es un componente
    assert.ok(app.includes(`path="${route}"`), `ruta ${route}`)
    assert.ok(byKey[key].es && byKey[key].en, key)
  }
})

test('ES-426: título de la pestaña ES/EN; el estático de index.html es el español', () => {
  const title = byKey['landing.portada.page_title']
  assert.equal(title.es, 'Elevation — Reconoce tu camino'); assert.equal(title.en, 'Elevation — Recognise your path')
  assert.ok(read('../index.html').includes(`<title>${title.es}</title>`))
  assert.match(box, /document\.title = title/)
})
