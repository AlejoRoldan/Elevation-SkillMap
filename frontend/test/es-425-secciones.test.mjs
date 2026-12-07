// ES-425 · Secciones F de la portada v7: se renderiza el TSX de producción con el resolvedor real de textos (una clave inexistente lanza).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('../src/', import.meta.url))
const read = (file) => readFileSync(resolve(root, file), 'utf8')
const catalog = ['landing-content.json', 'landing-content-v7.json'].flatMap((f) => JSON.parse(readFileSync(new URL(`../../shared/${f}`, import.meta.url), 'utf8')))
const byKey = Object.fromEntries(catalog.map((e) => [e.key, e]))
let lang = 'es'
const cache = new Map()
function load(file) {
  if (file.endsWith('.css')) return {}
  if (file.endsWith('.json')) return { __esModule: true, default: JSON.parse(readFileSync(file, 'utf8')) }
  if (cache.has(file)) return cache.get(file)
  const exports = {}; cache.set(file, exports)
  const code = ts.transpileModule(readFileSync(file, 'utf8').replaceAll('import.meta.env', '({})').replace(/ with \{ type: 'json' \}/g, ''), { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'exports', code)((id) => {
    if (!id.startsWith('.')) return require(id)
    const base = resolve(dirname(file), id)
    const path = [base, `${base}.ts`, `${base}.tsx`].find((c) => existsSync(c) && statSync(c).isFile())
    return load(path ?? base)
  }, exports)
  return exports
}
const DIR = 'components/portada-v7/'
// El mismo `text` que arma el contenedor: resolvedor real de la v7, sin textos guardados.
const { landingV7Text } = load(resolve(root, 'content/landingV7Content.ts'))
const section = (name, props) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(load(resolve(root, `${DIR}${name}.tsx`))[name], { text: (key) => landingV7Text(key, lang), optional: () => '', ...props })))
const NAMES = ['Journey', 'Privacy', 'Today', 'Professional', 'Faq', 'Closing']
const escape = (t) => renderToStaticMarkup(createElement('i', null, t)).slice(3, -4)
const says = (html, key) => assert.ok(html.includes(escape(byKey[key][lang])), `${key} (${lang})`)

test('ES-425: las seis secciones se dibujan en ES y EN con claves que existen, sin la frase de 18+ ni porcentajes', () => {
  for (lang of ['es', 'en']) for (const name of NAMES) {
    const html = section(name, { professionals: true })
    assert.match(html, /<h2 id="v7-[a-z]+">[^<]+<\/h2>/, name)
    assert.doesNotMatch(html.replace(/style="[^"]*"/g, '').replace(/<svg[\s\S]*?<\/svg>/g, ''), /\b18\b|\d\s?%/, name)
  }
})

test('ES-425: recorrido y «Disponible hoy» dicen que las rutas están en preparación; privacidad enlaza el aviso y dice que está pendiente', () => {
  for (lang of ['es', 'en']) {
    const journey = section('Journey'); says(journey, 'landing.portada.routes.unavailable'); says(journey, 'landing.status.soon')
    assert.equal(journey.match(/<li/g).length, 5)
    const today = section('Today'); const { TODAY_ROWS } = load(resolve(root, `${DIR}filas.ts`))
    assert.equal(TODAY_ROWS.find((r) => r.key === 'routes').ready, false)
    assert.equal(today.split(`>${escape(byKey['landing.status.available'][lang])}<`).length - 1, TODAY_ROWS.filter((r) => r.ready).length)
    const privacy = section('Privacy'); says(privacy, 'landing.portada.privacy.pending'); assert.match(privacy, /href="\/privacidad"/); assert.match(privacy, /<details/)
  }
})

test('ES-425: preguntas usan las respuestas v7 de a1 y a2; el cierre solo ofrece el acceso profesional con la bandera', () => {
  lang = 'es'
  const faq = section('Faq'); says(faq, 'landing.portada.faq.a1'); says(faq, 'landing.portada.faq.a2')
  assert.ok(!faq.includes(escape(byKey['landing.faq.a1'].es)))
  const open = section('Closing', { professionals: true }), closed = section('Closing', { professionals: false })
  assert.match(open, /href="\/profesionales"/); assert.doesNotMatch(closed, /profesionales/)
  // ES-443: «¿Eres profesional…?» es un enlace discreto (no un botón) y la frase de 18+ solo sale si la clave existe
  assert.match(open, /class="v7-final__pro"><a href="\/profesionales"/); assert.doesNotMatch(open, /v7-final__adults/)
  assert.match(section('Closing', { professionals: false, optional: () => 'FRASE-DE-PRUEBA' }), /<p class="v7-final__adults">FRASE-DE-PRUEBA<\/p>/)
  for (const html of [open, closed]) { assert.match(html, /href="\/login\?mode=register"/); assert.match(html, /href="\/login"/) }
})

test('ES-425: el contenedor monta cada sección en su hueco y respeta las banderas; nada de texto fuera del catálogo; solo la v7 las importa', () => {
  const box = read(`${DIR}LandingV7.tsx`)
  assert.match(box, /\n\s*<div id="privacidad"[^\n]*<Privacy text=\{text\} \/>/) // ES-426: la privacidad no depende de ninguna bandera
  assert.match(box, /\{professionals && <div data-slot="profesionales"><Professional text=\{text\} \/>/)
  assert.match(box, /\{trust && <div data-slot="preguntas"><Faq text=\{text\} \/>/)
  for (const tag of ['<Journey text={text} />', '<Today text={text} />', '<Closing text={text} optional={optional} professionals={professionals} paused={paused} />']) assert.ok(box.includes(tag), tag)
  for (const name of NAMES) assert.doesNotMatch(read(`${DIR}${name}.tsx`), />\s*[A-Za-zÁÉÍÓÚáéíóú][^<>{}=()]{3,}<\//, `${name}: sin texto escrito en el JSX`)
  assert.doesNotMatch(read('pages/LandingPage.tsx'), /Journey|Privacy|landingV7Content|landing-content-v7/)
})
