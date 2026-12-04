// ES-409: declaración de 18 años o más en registro e invitación (textos aprobados en ES-409). El navegador la comprueba scripts/es409-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fieldErrors, firstInvalid } from '../src/access/fieldErrors.ts'
import { invitationFailure } from '../src/access/invitation.ts'
import { accessEs, accessEn } from '../src/access/accessCopy.ts'
import { ADULT_VERSION } from '../src/legal/version.ts'

const read = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8')
const card = read('../src/access/AccessCard.tsx'), login = read('../src/pages/LoginPage.tsx'), invite = read('../src/access/AcceptInvitationPage.tsx')

test('ES-409: la versión del frontend es la misma que la del servidor', () => {
  assert.equal(ADULT_VERSION, /const ADULT = Object\.freeze\(\{ version: '([^']+)', required: true \}\)/.exec(read('../../backend/utils/adult.js'))?.[1])
})

test('ES-409: solo true cuenta; en registro e invitación se exige y el login no la pide; el foco va antes a la edad que a los términos', () => {
  const full = { name: 'Ana', email: 'a@b.co', password: 'x', terms: true }
  for (const mode of ['register', 'invite']) {
    for (const adult of [undefined, false, 'true', 1]) assert.equal(fieldErrors({ ...full, adult }, mode).adult, 'adult', `${mode} ${String(adult)}`)
    assert.deepEqual(fieldErrors({ ...full, adult: true }, mode), {})
    assert.equal(firstInvalid(fieldErrors({ ...full, terms: false }, mode)), 'adult')
    assert.equal(firstInvalid(fieldErrors({ ...full, password: '' }, mode)), 'password')
  }
  assert.equal(fieldErrors({ name: '', email: 'a@b.co', password: 'x' }, 'login').adult, undefined)
})

test('ES-409: textos ES y EN aprobados; no piden fecha de nacimiento ni afirman verificación', () => {
  assert.equal(accessEs['access.adult_label'], 'Declaro que tengo 18 años o más.'); assert.equal(accessEn['access.adult_label'], 'I declare that I am 18 or older.')
  assert.equal(accessEs['access.adult_help'], 'El piloto es solo para mayores de 18 años. Es tu declaración: no verificamos tu identidad ni pedimos tu fecha de nacimiento.')
  assert.equal(accessEn['access.adult_help'], 'The pilot is only for people 18 or older. This is your own declaration: we do not verify your identity or ask for your date of birth.')
  assert.equal(accessEs['access.err_adult'], 'Para crear tu cuenta debes declarar que tienes 18 años o más.'); assert.equal(accessEn['access.err_adult'], 'To create your account you need to declare that you are 18 or older.')
  assert.equal(accessEs['access.adult_changed'], 'La declaración de edad cambió. Recarga la página y vuelve a marcarla.'); assert.equal(accessEn['access.adult_changed'], 'The age declaration changed. Reload the page and tick it again.')
})

test('ES-409: casilla propia, sin premarcar, antes de la de términos, con la ayuda enlazada; las dos pantallas envían la declaración y la versión', () => {
  assert.match(card, /<input id="access-adult" ref=\{inputRef\} type="checkbox" checked=\{checked\}/)
  assert.match(card, /aria-describedby=\{error \? 'access-adult-help access-adult-error' : 'access-adult-help'\}/)
  for (const [name, page] of [['registro', login], ['invitación', invite]]) {
    assert.ok(page.indexOf('<AdultCheck ') > 0 && page.indexOf('<AdultCheck ') < page.indexOf('<TermsCheck '), name)
    // QA409-2: la casilla se dibuja de verdad (no detrás de `false &&` ni de una condición ajena) y comparte condición con la de términos
    const lineOf = token => page.split(String.fromCharCode(10)).find(line => line.includes(token)) ?? ''
    const adultLine = lineOf('<AdultCheck '), termsLine = lineOf('<TermsCheck ')
    assert.doesNotMatch(adultLine, /(false|null|undefined|0)\s*&&/,`${name}: la casilla no puede quedar desactivada`)
    assert.equal(adultLine.includes('isRegistering &&'), termsLine.includes('isRegistering &&'), `${name}: misma condición que la casilla de términos`)
    assert.ok(adultLine.includes('checked={adult}'), `${name}: enlazada al estado`); assert.ok(adultLine.includes('inputRef={adultInput}'), `${name}: enlazada al foco`)
    assert.match(page, /useState\(false\)\n\s*const \[terms/, `${name}: sin premarcar`)
    assert.match(page, /declaredAdult: true, adultDeclarationVersion: ADULT_VERSION/, name)
    assert.doesNotMatch(page, /type="date"|birth/i, name)
  }
  assert.match(login, /setAdult\(false\); setTerms\(false\)/) // al cambiar entre «Entrar» y «Crear cuenta» se desmarca
})

test('ES-409: cada 400 del servidor sobre la declaración tiene su respuesta en la invitación', () => {
  for (const code of ['adult_required', 'adult_not_declared', 'adult_version_invalid']) assert.equal(invitationFailure(400, code), 'adult', code)
  assert.equal(invitationFailure(400, 'adult_version_mismatch'), 'adult_changed')
  assert.equal(invitationFailure(400, 'terms_required'), 'terms')
})
