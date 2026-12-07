// ES-444: páginas legales con el estilo v7 (diseño aprobado el 6-dic-2026, ES-408 / PR #481). Contratos del código; el navegador (axe, desbordes, CLS, contraste en píxeles, 8 tamaños × ES/EN × día/noche) lo mide scripts/es444-barrido.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { LEGAL } from '../src/legal/legalCopy.ts'
import { buildModel, bodyOf, countByKind, kindOf, termItems } from '../src/legal/legalDoc.ts'
import { legalUiCopy } from '../src/legal/legalUiCopy.ts'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const strip = text => text.replace(/\[\[[^\]]+\]\]/g, '').replace(/\*\*/g, '')
const flatTokens = tokens => tokens.filter(t => t.type !== 'todo').map(t => t.text).join('')
const sourceTexts = content => [content.updated, ...content.sections.flatMap(s => [...(s.paragraphs ?? []), ...(s.bullets ?? []), ...(s.numbered ?? [])])].filter(Boolean)

test('ES-444: el tipo de hueco sale del prefijo (ES y EN de producción) y el dato es lo que sigue a los dos puntos', () => {
  assert.equal(kindOf('POR COMPLETAR: fecha'), 'c'); assert.equal(kindOf('TO BE COMPLETED: date'), 'c'); assert.equal(kindOf('POR COMPLETAR'), 'c')
  assert.equal(kindOf('VERIFICAR: confirmar con Alejo'), 'v'); assert.equal(kindOf('TO VERIFY: x'), 'v')
  assert.equal(kindOf('POR REVISAR LEGAL: x'), 'l'); assert.equal(kindOf('FOR LEGAL REVIEW: x'), 'l')
  assert.equal(bodyOf('POR COMPLETAR: razón social'), 'razón social'); assert.equal(bodyOf('POR COMPLETAR'), '')
})

test('ES-444: el texto legal vigente va TAL CUAL: solo se quitan los corchetes del hueco (y el punto final del título de cada término); ninguna palabra cambia ni se pierde', () => {
  const norm = text => text.replace(/s+/g, ' ').trim()
  for (const lang of ['es', 'en']) for (const doc of ['privacy', 'terms']) {
    const content = LEGAL[lang][doc], model = buildModel(doc, content)
    const shown = model.sections.flatMap(s => [...(s.heading ? [s.heading + '.'] : []), ...s.blocks.flatMap(b => b.type === 'p' ? [flatTokens(b.tokens)] : b.items.map(flatTokens))])
    // el mismo recorrido sobre el texto de origen: fecha, y por sección viñetas, numeradas y párrafos; en términos, «Título. cuerpo» de cada elemento
    const expected = [...(content.updated ? [content.updated] : []), ...content.sections.flatMap(s => doc === 'terms' && termItems(s) ? s.numbered : [...(s.heading ? [s.heading + '.'] : []), ...(s.bullets ?? []), ...(s.numbered ?? []), ...(s.paragraphs ?? [])])]
    const flat = shown
    if (doc === 'terms') {
      const items = termItems(content.sections[0]); assert.equal(items.length, 9, lang + ' términos: nueve secciones'); assert.equal(model.toc.length, 9)
      assert.deepEqual(model.toc.map(t => t.heading), items.map(i => i.heading)); items.forEach(i => assert.ok(!i.heading.endsWith('.')))
      assert.equal(norm(flat.join(' ')), norm(expected.map(strip).join(' ')))
    } else assert.equal(norm(flat.join(' ')), norm(expected.map(strip).join(' ')), lang + ' privacidad')
  }
})

test('ES-444: cada hueco conserva su dato y se cuenta por tipo (privacidad 11 = 8 · 2 · 1; términos 3), en ES y EN', () => {
  for (const lang of ['es', 'en']) {
    const p = buildModel('privacy', LEGAL[lang].privacy), t = buildModel('terms', LEGAL[lang].terms)
    assert.deepEqual(countByKind(p.pending), { c: 8, v: 2, l: 1 }, `${lang} privacidad`); assert.equal(p.pending.length, 11)
    assert.equal(t.pending.length, 3, `${lang} términos`)
    assert.deepEqual(p.pending.map(x => x.id), Array.from({ length: 11 }, (_, i) => `p${i + 1}`))
    const raw = [...JSON.stringify(LEGAL[lang].privacy).matchAll(/\[\[([^\]]+)\]\]/g)].map(m => bodyOf(m[1]))
    assert.deepEqual(p.pending.map(x => x.body), raw)
  }
})

test('ES-444: sin marcadores (texto completo) no hay pendientes ni resumen; sin títulos, no hay índice', () => {
  const done = { ...LEGAL.es.privacy, updated: 'Última actualización: 1 de enero', sections: LEGAL.es.privacy.sections.map(s => ({ ...s, paragraphs: s.paragraphs?.map(p => p.replace(/\[\[[^\]]+\]\]/g, 'dato')), bullets: s.bullets?.map(p => p.replace(/\[\[[^\]]+\]\]/g, 'dato')) })) }
  const model = buildModel('privacy', done); assert.equal(model.pending.length, 0); assert.ok(model.toc.length >= 9)
  assert.equal(buildModel('privacy', { ...done, sections: [{ paragraphs: ['Solo texto.'] }], updated: undefined }).toc.length, 0)
})

test('ES-444: los textos nuevos de la interfaz están en ES y EN con las mismas claves, registrados en el catálogo, y la página no lleva texto fijo', () => {
  assert.deepEqual(Object.keys(legalUiCopy.es).sort(), Object.keys(legalUiCopy.en).sort())
  for (const lang of ['es', 'en']) for (const [key, value] of Object.entries(legalUiCopy[lang])) assert.ok(value.trim(), `${lang}.${key}`)
  assert.match(read('../src/i18n/es.ts'), /prefixed\('legalui\.', legalUiCopy\.es\)/); assert.match(read('../src/i18n/en.ts'), /prefixed\('legalui\.', legalUiCopy\.en\)/)
  const used = new Set([...(read('../src/legal/LegalPage.tsx') + read('../src/legal/LegalFooter.tsx') + read('../src/pages/ManifestoPage.tsx')).matchAll(/legalui\.([A-Za-z]+)/g)].map(m => m[1]))
  for (const key of used) assert.ok(key in legalUiCopy.es, `legalui.${key} existe`)
  for (const key of ['toc', 'pending', 'kindC', 'kindV', 'kindL', 'dawnAlt']) assert.ok(used.has(key), `se usa legalui.${key}`)
  const page = read('../src/legal/LegalPage.tsx')
  for (const fixed of ['En esta página', 'On this page', 'Por completar', 'To complete', 'Pendientes en']) assert.ok(!page.includes(fixed), `«${fixed}» no está fijo en la página`)
  assert.match(legalUiCopy.es.dawnAlt, /antes del amanecer/); assert.match(legalUiCopy.en.dawnAlt, /before dawn/)
})

test('ES-444: la cabecera lleva «Crear cuenta» e «Iniciar sesión» y las páginas legales añaden «Términos de uso» (ES/EN); el pie nombra los tres textos', () => {
  const frames = read('../src/shell/frames.tsx'), copy = read('../src/shell/copy.ts')
  assert.match(frames, /termsLink/); assert.match(frames, /to="\/login\?mode=register">\{c\.signUp\}/); assert.match(read('../src/shell/nav.ts'), /label: 'signIn'/)
  assert.match(copy, /terms: 'Términos de uso'/); assert.match(copy, /terms: 'Terms of use'/)
  for (const file of ['../src/legal/LegalPage.tsx', '../src/pages/ManifestoPage.tsx']) assert.match(read(file), /<PublicFrame migrated mobileMenu termsLink footer=\{<LegalFooter \/>\}>/)
  const foot = read('../src/components/portada-v7/FooterV7.tsx') // ES-446: mismo pie que la portada
  assert.match(read('../src/legal/LegalFooter.tsx'), /<FooterV7 /)
  for (const route of ['/privacidad', '/terminos', '/manifiesto']) assert.ok(foot.includes(`to="${route}"`), route)
  assert.match(legalUiCopy.es.footerTerms, /^Términos de uso$/); assert.match(legalUiCopy.en.footerTerms, /^Terms of use$/)
})

test('ES-444: estructura de lectura — columna de 44 rem, índice fijo desde 1100 px y desplegable debajo, huecos que no dependen solo del color, sin animaciones nuevas', () => {
  const css = read('../src/legal/legal-v7.css'), page = read('../src/legal/LegalPage.tsx')
  assert.match(css, /grid-template-columns: 15rem minmax\(0, 44rem\)/); assert.match(css, /position: sticky; top: 6rem/)
  assert.match(css, /@media \(max-width: 1099px\) \{ \.lgv7-doc \{ grid-template-columns: minmax\(0, 44rem\); \} \.lgv7-toc \{ display: none; \} \.lgv7-tocm \{ display: block; \}/)
  assert.match(css, /\.lgv7-todo--v \{ border-color/); assert.match(css, /\.lgv7-todo--l \{ border-style: solid/); assert.match(css, /text-transform: uppercase/)
  assert.ok(!/transition|animation|@keyframes/.test(css), 'sin movimiento propio (la escena respeta prefers-reduced-motion por su cuenta)')
  assert.match(page, /<details className="lgv7-pend">/); assert.match(page, /<details className="lgv7-tocm"/); assert.match(page, /aria-current=\{/)
  assert.match(page, /content="noindex"|meta\.content = 'noindex'/); assert.match(page, /contentHasMarkers\(content\) \|\| hasMarkers\(doc/)
  assert.match(css, /outline: 3px solid var\(--v7-ind2\)/)
})

test('ES-444: el manifiesto sin publicar usa la escena de la portada sin sol ni sendero (antes del amanecer) con su texto vigente; con sesión de junta se conserva su marco', () => {
  const page = read('../src/pages/ManifestoPage.tsx')
  assert.match(page, /<AmanecerScene plain stage=\{0\} paused status=\{t\('legalui\.dawnAlt'\)\} \/>/)
  assert.match(page, /manifest_public_empty/); assert.match(page, /<BoardFrame>/)
  assert.equal((page.match(/<h1 /g) ?? []).length, 1)
})

// QA-503-04: ninguna palabra se pierde, tampoco las de dentro de los huecos (solo se quita el prefijo que la etiqueta ya dice: «VERIFICAR con Infra:» conserva «con Infra»)
const words = text => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
const PREFIX_WORDS = /\[\[(POR COMPLETAR|TO BE COMPLETED|VERIFICAR|TO VERIFY|VERIFY|POR REVISAR LEGAL|FOR LEGAL REVIEW)\s*:?\s*/gi
test('ES-444 (QA-503-04): se pintan todas las palabras del texto vigente, huecos incluidos; de cada hueco solo falta el prefijo que dice su etiqueta', () => {
  for (const lang of ['es', 'en']) for (const doc of ['privacy', 'terms']) {
    const content = LEGAL[lang][doc], model = buildModel(doc, content)
    const shown = model.sections.flatMap(s => [s.heading ?? '', ...s.blocks.flatMap(b => (b.type === 'p' ? [b.tokens] : b.items).map(tokens => tokens.map(t => t.type === 'todo' ? t.body : t.text).join('')))]).join(' ')
    const source = sourceTexts(content).join(' ').replace(PREFIX_WORDS, '[[').replace(/\[\[|\]\]|\*\*/g, ' ')
    const missing = words(source).filter((w, i, all) => all.indexOf(w) === i && !words(shown).includes(w))
    assert.deepEqual(missing, [], `${lang}/${doc}`)
  }
  const infra = buildModel('privacy', LEGAL.es.privacy).pending.find(p => p.kind === 'v' && p.body.includes('Infra'))
  assert.match(infra.body, /^con Infra: nombres/); assert.match(buildModel('privacy', LEGAL.en.privacy).pending.find(p => p.body.includes('Infra')).body, /^with Infra: names/)
  assert.equal(bodyOf('VERIFICAR: confirmar con Alejo'), 'confirmar con Alejo')
})

test('ES-444 (QA-503-03): la sección activa del índice se recalcula al subir y al volver arriba no queda ninguna', async () => {
  const { activeAt } = await import('../src/legal/useSectionNav.ts')
  const ids = ['s1', 's2', 's3', 's4', 's5', 's6']
  assert.equal(activeAt([400, 900, 1400, 1900, 2400, 2900], ids, 800), null, 'arriba del todo: ninguna')
  assert.equal(activeAt([-3000, -2500, -2000, -1500, -1000, 50], ids, 800), 's6', 'abajo: la sexta')
  assert.equal(activeAt([100, 600, 1100, 1600, 2100, 2600], ids, 800), 's1', 'al subir: vuelve la primera')
  assert.equal(activeAt([300, 800, 1300, 1800, 2300, 2800], ids, 800), null, 'de nuevo arriba: ninguna')
  const hook = read('../src/legal/useSectionNav.ts'); assert.match(hook, /addEventListener\('scroll'/); assert.doesNotMatch(hook, /IntersectionObserver/)
})

test('ES-444 (QA-503-02, sustituye a es-354/375/380): las fuentes de las páginas legales son font-display: optional con los mismos archivos que styles/fonts.css, con reserva local y ancho de lectura en rem', () => {
  const css = read('../src/legal/legal-v7.css'), faces = [...css.matchAll(/@font-face \{([^}]+)\}/g)].map(m => m[1]), fonts = read('../src/styles/fonts.css')
  assert.equal(faces.length, 3)
  for (const face of faces) { assert.match(face, /font-display: optional/); assert.doesNotMatch(face, /font-display: (swap|auto|block)/) }
  for (const file of css.match(/(?:@fontsource-variable\/inter\/files\/|\.\.\/assets\/fonts\/)[a-z0-9-]+\.woff2/g)) assert.ok(fonts.includes(file), `${file} ya lo usa styles/fonts.css (no se descarga un archivo más)`)
  assert.match(css, /--v7-font-display: 'Playfair Legal', 'V7 Playfair Fallback'/); assert.match(css, /--v7-font-body: 'Inter Legal', 'V7 Inter Fallback'/); assert.match(css, /--v7-font-voice: 'Noto Serif Legal', 'V7 Voice Fallback'/)
  const v7 = read('../src/components/portada-v7/landing-v7.css'); for (const fb of ['V7 Inter Fallback', 'V7 Playfair Fallback', 'V7 Voice Fallback']) assert.ok(v7.includes(`@font-face { font-family: '${fb}'; src: local(`), fb)
  assert.match(css, /grid-template-columns: 15rem minmax\(0, 44rem\)/); assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\d\s?ch\b/, 'el ancho no usa ch (depende de la fuente)')
})

test('ES-444 (QA-503-01/05): el manifiesto no pinta ninguna disposición mientras carga, y la barra puede pasar a dos filas pero no salirse', () => {
  const page = read('../src/pages/ManifestoPage.tsx'), css = read('../src/legal/legal-v7.css')
  assert.match(page, /state\.status === 'loading'\) return <PublicFrame[^\n]*data-loading/); assert.match(css, /\.lgv7\[data-loading\]/); assert.match(css, /\.cg-footer \{ visibility: hidden; \}/)
  assert.match(css, /\.cg-header \{[^}]*flex-wrap: wrap/); assert.doesNotMatch(css, /\.cg-header \{[^}]*flex-wrap: nowrap/)
})
