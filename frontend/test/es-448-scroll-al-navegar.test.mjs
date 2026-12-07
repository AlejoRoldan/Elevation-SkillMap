// ES-448: al navegar entre páginas públicas se empieza arriba; «atrás» y las anclas no se tocan. La prueba en navegador es scripts/es448-check.cjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PUBLIC_PATHS, scrollStep } from '../src/shell/scrollPolicy.ts'

const step = (type, from, to, hash = '') => scrollStep({ type, from, to, hash })

test('ES-448: un enlace a otra página pública abre arriba y lleva el foco al contenido', () => {
  for (const to of PUBLIC_PATHS) assert.deepEqual(step('PUSH', '/otra', to), { top: true, focus: true }, to)
  assert.deepEqual(step('REPLACE', '/pricing', '/'), { top: true, focus: true })
  assert.deepEqual(step('PUSH', '/', '/privacidad/'), { top: true, focus: true })
})

test('ES-448: «atrás» y «adelante» conservan la posición del navegador', () => {
  assert.deepEqual(step('POP', '/privacidad', '/'), { top: false, focus: false })
})

test('ES-448: las anclas llegan a su sección', () => {
  assert.deepEqual(step('PUSH', '/', '/', '#como-funciona'), { top: false, focus: false })
  assert.deepEqual(step('PUSH', '/privacidad', '/', '#como-funciona'), { top: true, focus: false }, 'se parte de arriba y el foco lo pone useScrollToHash')
})

test('ES-448: el enlace a la misma página sube; la aplicación privada no cambia', () => {
  assert.deepEqual(step('PUSH', '/privacidad', '/privacidad'), { top: true, focus: false })
  assert.deepEqual(step('REPLACE', '/manifiesto', '/manifiesto'), { top: true, focus: false }, 'react-router reemplaza al repetir la página actual')
  assert.deepEqual(step('PUSH', '/login', '/app/chat'), { top: false, focus: false })
})

test('QA-505-01: un REPLACE que solo cambia los parámetros no sube; un enlace PUSH entre ellos sí', () => {
  const login = (type, fromSearch, search) => scrollStep({ type, from: '/login', to: '/login', hash: '', fromSearch, search })
  assert.deepEqual(login('REPLACE', '?mode=register', ''), { top: false, focus: false })
  assert.deepEqual(login('REPLACE', '', '?mode=register'), { top: false, focus: false })
  assert.deepEqual(login('PUSH', '?mode=register', ''), { top: true, focus: false })
  assert.deepEqual(login('REPLACE', '?mode=register', '?mode=register'), { top: true, focus: false })
})

test('ES-448: la regla está montada una sola vez en la aplicación', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
  assert.equal(app.split('<PublicScroll />').length, 2)
})
