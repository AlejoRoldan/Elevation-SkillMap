// ES-424: «Qué hacemos» y demostración de ejemplo fijo de la portada v7. El navegador lo mide scripts/es424-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { demoReducer, nextBlocked, quotedPhrase, rises, splitAround, START } from '../src/components/portada-v7/demoLogic.ts'
import { landingV7Text } from '../src/content/landingV7Content.ts'

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
// Las claves nuevas están en el JSON de la v7 (ES-422); las compartidas, en el de siempre. Se resuelven con la MISMA función que usan las secciones.
const catalog = new Map([...JSON.parse(read('../../shared/landing-content.json')), ...JSON.parse(read('../../shared/landing-content-v7.json'))].map((e) => [e.key, e]))
const files = ['QueHacemos.tsx', 'Demostracion.tsx', 'demoLogic.ts'].map((f) => [f, read(`../src/components/portada-v7/${f}`)])
const run = (...actions) => actions.reduce(demoReducer, START)

test('ES-442: «Tú decides» abre siempre; la sugerencia solo sugiere y «Siguiente» se bloquea en el paso 3 hasta elegir', () => {
  assert.deepEqual(run({ type: 'next' }), { step: 1, decision: null })
  assert.equal(nextBlocked(run({ type: 'next' })), false)
  assert.deepEqual(run({ type: 'next' }, { type: 'next' }), { step: 2, decision: null })
  assert.deepEqual(run({ type: 'go', step: 2 }), { step: 2, decision: null })
  assert.equal(nextBlocked(run({ type: 'go', step: 2 })), true)
  assert.deepEqual(run({ type: 'go', step: 2 }, { type: 'next' }), { step: 2, decision: null })
  assert.deepEqual(run({ type: 'prev' }), START)
})

test('ES-442: «Sí» amanece en el paso 3; «No» deja el mapa nublado; volver a empezar olvida la decisión', () => {
  const yes = run({ type: 'go', step: 2 }, { type: 'decide', decision: 'yes' })
  assert.equal(rises(yes), true)
  assert.equal(nextBlocked(yes), false)
  assert.equal(rises(run({ type: 'go', step: 2 }, { type: 'decide', decision: 'yes' }, { type: 'next' })), true, 'se queda en el paso 4')
  const no = run({ type: 'go', step: 2 }, { type: 'decide', decision: 'no' }, { type: 'next' })
  assert.equal(no.step, 3); assert.equal(rises(no), false)
  assert.deepEqual(demoReducer(no, { type: 'restart' }), START)
})

test('ES-424: la frase resaltada sale del texto de la sugerencia y está literal en la escena, en ES y EN', () => {
  for (const lang of ['es', 'en']) {
    const phrase = quotedPhrase(catalog.get('landing.portada.hint_body')[lang])
    assert.ok(phrase.length > 5, lang)
    const [before, mark, after] = splitAround(catalog.get('landing.portada.try_value')[lang], phrase)
    assert.equal(mark, phrase, lang); assert.equal(before + mark + after, catalog.get('landing.portada.try_value')[lang])
  }
  assert.deepEqual(splitAround('texto', ''), ['texto', '', '']); assert.deepEqual(splitAround('texto', 'otra'), ['texto', '', ''])
})

test('ES-424: sin red ni guardado; solo textos del catálogo (todas las claves existen en ES y EN); sin porcentajes ni la frase de 18+', () => {
  for (const [name, code] of files) assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|axios|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie|\/api\/|lang ===/, name)
  const source = files.map(([, c]) => c).join('\n')
  const keys = [...source.matchAll(/\bp\('([a-z0-9_.]+)'\)/g)].map((m) => `landing.portada.${m[1]}`)
  for (const m of source.matchAll(/text\('(landing\.[a-z0-9_.]+)'\)/g)) keys.push(m[1])
  for (const n of [1, 2, 3, 4]) keys.push(`landing.portada.not.${n}`, `landing.portada.demo.s${n}.t`)
  for (const n of [1, 2, 4]) keys.push(`landing.portada.demo.s${n}.b`)
  for (const k of ['demo.s3.yes', 'demo.s3.no', 'demo.alt0', 'demo.alt1', 'demo.cap.coord', 'demo.cap.plan', 'demo.cap.listen', 'demo.cap.present']) keys.push(`landing.portada.${k}`)
  assert.ok(keys.length > 35, String(keys.length))
  for (const key of keys) {
    const entry = catalog.get(key)
    assert.ok(entry && entry.es && entry.en, key)
    assert.doesNotMatch(`${entry.es} ${entry.en}`, /%|\b18\b/, key)
  }
  assert.doesNotMatch(source, /p\('adults'\)/)
  // `landingText` no conoce las claves v7 (lanzaría): cada clave debe resolverse con landingV7Text en los dos idiomas, y un texto del CMS la sustituye.
  for (const key of keys) for (const lang of ['es', 'en']) {
    assert.equal(landingV7Text(key, lang), catalog.get(key)[lang], `${key} ${lang}`)
    assert.equal(landingV7Text(key, lang, { [key]: 'Editado' }), 'Editado', key)
  }
  // El contenedor (ES-423) resuelve con landingV7Text y los textos del CMS, y los huecos reciben ese mismo `text`: las secciones no piden nada por su cuenta.
  assert.ok(read('../src/components/portada-v7/LandingV7.tsx').includes('const text = (key: string) => landingV7Text(key, lang, values)'))
  for (const name of ['QueHacemos.tsx', 'Demostracion.tsx']) { const code = read(`../src/components/portada-v7/${name}`); assert.ok(code.includes('({ text }: { text: (key: string) => string })') && !/useV7Text|useLandingContent/.test(code), name) }
})

test('ES-424: cada sección en su archivo y CSS limitado a .v7; en el contenedor solo se montan sus huecos; el mapa es la escena sin sendero que solo dibuja al cambiar', () => {
  for (const sheet of ['que-hacemos.css', 'demostracion.css']) {
    const css = read(`../src/components/portada-v7/${sheet}`)
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean)
    for (const s of selectors.flatMap((x) => x.split(',')).map((x) => x.trim())) assert.match(s, /^\.v7 /, `${sheet}: ${s}`)
  }
  const container = read('../src/components/portada-v7/LandingV7.tsx')
  assert.ok(container.includes('data-slot="como-funciona" tabIndex={-1}><QueHacemos text={text} />'))
  assert.ok(container.includes('data-slot="demostracion" tabIndex={-1}><Demostracion text={text} />'))
  assert.match(files[1][1], /<AmanecerScene plain rise paused=\{false\} stage=\{risen \? 1 : 0\}/)
})

test('V7-1: el salto al ancla se repite al navegar (no solo al montar) y enfoca la sección salvo en la carga; vale para la portada actual y la v7', () => {
  const hook = read('../src/components/portada/useScrollToHash.ts')
  assert.ok(hook.includes('const { hash, key } = useLocation()'))
  assert.ok(hook.includes('}, [hash, key])'), 'depende del ancla y de la navegación, no solo del montaje')
  assert.ok(hook.includes("if (key !== 'default') target?.focus({ preventScroll: true })"))
  for (const user of ['../src/components/portada/PortadaBody.tsx', '../src/components/landing/LandingTail.tsx', '../src/components/portada-v7/LandingV7.tsx']) assert.ok(read(user).includes('useScrollToHash()'), user)
})
