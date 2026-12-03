// ES-418 · Escena «amanecer»: se ejecuta el TS de producción con un lienzo y un DOM simulados.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
const moduleUrl = (file, replace = []) => {
  let source = read(file)
  for (const [a, b] of replace) source = source.replace(a, b)
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64')
}
const DIR = '../src/components/amanecer/'
const geometryUrl = moduleUrl(`${DIR}geometry.ts`)
const geometry = await import(geometryUrl)
const engine = await import(moduleUrl(`${DIR}engine.ts`, [["from './geometry'", `from '${geometryUrl}'`]]))
const fakeReact = 'data:text/javascript,export const useCallback=(f)=>f;export const useEffect=()=>{};export const useState=(v)=>[v,()=>{}]'
const hooks = await import(moduleUrl(`${DIR}hooks.ts`, [["from 'react'", `from '${fakeReact}'`], ["from './geometry'", `from '${geometryUrl}'`]]))

function world({ hidden = false } = {}) {
  const calls = { draws: 0, observers: [], listeners: new Map(), removed: [] }
  const frames = new Map(); let id = 0
  const gradient = { addColorStop() {} }
  const context = new Proxy({}, { get: (_, key) => (key === 'createLinearGradient' || key === 'createRadialGradient' ? () => gradient : key === 'fillRect' ? (x, y) => { if (x === 0 && y === 0) calls.draws += 1 } : () => {}), set: () => true })
  const listen = (target) => ({ addEventListener: (type, fn) => calls.listeners.set(`${target}:${type}`, fn), removeEventListener: (type) => calls.removed.push(`${target}:${type}`) })
  class Observer { constructor(callback) { this.callback = callback; this.disconnected = false; calls.observers.push(this) } observe() {} disconnect() { this.disconnected = true } }
  const document = { hidden, documentElement: {}, ...listen('document') }
  Object.assign(globalThis, {
    document,
    window: { devicePixelRatio: 3, IntersectionObserver: Observer, ResizeObserver: Observer, MutationObserver: Observer, matchMedia: () => ({ matches: false, ...listen('media') }) },
    IntersectionObserver: Observer, ResizeObserver: Observer, MutationObserver: Observer,
    getComputedStyle: () => ({ getPropertyValue: (name) => (name === '--sy' ? '.83' : name === '--sc-stars' ? '0' : '#102030') }),
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id },
    cancelAnimationFrame: (n) => frames.delete(n),
  })
  const canvas = { width: 0, height: 0, getContext: () => context, getBoundingClientRect: () => ({ width: 800, height: 500, left: 0 }), ...listen('canvas') }
  let now = 1000
  const run = (n = 1, step = 40) => { for (let i = 0; i < n; i++) { const pending = [...frames.entries()]; frames.clear(); now += step; for (const [, fn] of pending) fn(now) } }
  const [io] = [() => calls.observers[0]]
  return { canvas, calls, frames, run, document, io }
}
const start = (w, options = {}) => engine.createScene(w.canvas, { stage: 0, paused: false, reducedMotion: false, ...options })

test('ES-418: etapas del diseño (luz, alcance, sendero y nivel de ejemplo) y tiempos del recorrido', () => {
  assert.deepEqual(geometry.STAGES.map((s) => [s.light, s.reach, s.trail, s.level]), [[0, 0.05, 0, 0], [0.62, 0.15, 1, 1], [1, 0.27, 2, 3]])
  assert.deepEqual([...geometry.AUTOPLAY_MS], [900, 3400])
  for (const [x, y] of geometry.trailKeys().slice(1)) assert.ok(y >= geometry.ridge(x) + 0.0299, 'el sendero va dentro de la montaña')
})

test('ES-418: en marcha dibuja en bucle; en pausa pinta una vez y se detiene; al reanudar vuelve', () => {
  const w = world(); const scene = start(w)
  w.run(5)
  assert.ok(scene.stats().frames >= 5 && scene.stats().scheduled)
  scene.setPaused(true)
  const paused = scene.stats().frames
  assert.equal(scene.stats().scheduled, false); w.run(10)
  assert.equal(scene.stats().frames, paused, 'en pausa no dibuja')
  scene.setPaused(false); w.run(3)
  assert.ok(scene.stats().frames > paused)
  assert.equal(w.canvas.width, 1200, 'la resolución se limita a 1,5×')
})

test('ES-418: con movimiento reducido hay una imagen fija, sin bucle, y cambiar de etapa repinta una sola vez', () => {
  const w = world(); const scene = start(w, { reducedMotion: true })
  const before = scene.stats().frames
  assert.equal(scene.stats().scheduled, false); assert.ok(before >= 1); assert.equal(w.frames.size, 0)
  scene.setStage(2)
  assert.equal(scene.stats().frames, before + 1); assert.equal(w.frames.size, 0)
})

test('ES-418: con la pestaña oculta o fuera de pantalla no dibuja ni programa cuadros', () => {
  const w = world({ hidden: true }); const scene = start(w)
  w.run(5); scene.setStage(2)
  assert.deepEqual([scene.stats().frames, scene.stats().scheduled, w.frames.size], [0, false, 0])
  w.document.hidden = false; w.calls.listeners.get('document:visibilitychange')(); w.run(3)
  assert.ok(scene.stats().frames > 0)
  w.io().callback([{ isIntersecting: false }])
  const outside = scene.stats().frames; w.run(5); scene.setStage(1, true); scene.refreshColors()
  assert.deepEqual([scene.stats().frames, w.frames.size], [outside, 0], 'fuera de pantalla')
  w.io().callback([{ isIntersecting: true }]); w.run(2)
  assert.ok(scene.stats().frames > outside)
})

test('ES-418: destroy cancela el bucle, desconecta los observadores y quita los oyentes', () => {
  const w = world(); const scene = start(w); w.run(2); scene.destroy()
  assert.equal(w.frames.size, 0); assert.equal(scene.stats().scheduled, false)
  assert.ok(w.calls.observers.length === 3 && w.calls.observers.every((o) => o.disconnected))
  for (const key of ['document:visibilitychange', 'canvas:pointermove', 'canvas:pointerleave', 'media:change']) assert.ok(w.calls.removed.includes(key), key)
  assert.equal(engine.createScene({ getContext: () => null }, { stage: 0, paused: false, reducedMotion: false }), null)
})

test('ES-418: recorrido automático una sola vez (0, 0,9 s, 3,4 s); en pausa o sin movimiento va directo al final', () => {
  const seen = []; const scheduled = []
  const timers = { set: (fn, ms) => { scheduled.push({ fn, ms }); return ms }, clear: (id) => seen.push(`clear ${id}`) }
  const cancel = hooks.runAutoplay((s) => seen.push(s), { still: false }, timers)
  assert.deepEqual(scheduled.map((t) => t.ms), [900, 3400]); scheduled.forEach((t) => t.fn())
  assert.deepEqual(seen, [0, 1, 2]); cancel(); assert.deepEqual(seen.slice(3), ['clear 900', 'clear 3400'])
  const still = []; hooks.runAutoplay((s) => still.push(s), { still: true }, timers)
  assert.deepEqual(still, [2]); assert.equal(scheduled.length, 2)
})

test('ES-418: el componente oculta el lienzo, dice el estado en texto sin textos propios, carga el motor aparte y NO está montado en la portada', () => {
  const component = read(`${DIR}AmanecerScene.tsx`)
  assert.match(component, /<canvas [^>]*aria-hidden="true"/)
  assert.match(component, /<p className="sc-status" role="status">\{status\}<\/p>/)
  assert.match(component, /useAfterFirstPaint\(\)/); assert.match(component, /import\('\.\/engine'\)/)
  assert.doesNotMatch(component, /^import \{[^}]*createScene[^}]*\} from '\.\/engine'/m, 'el motor no entra en el bloque inicial')
  assert.doesNotMatch(component.replace(/\{status\}/g, ''), />\s*[A-Za-zÁÉÍÓÚáéíóú][^<>{}]*<\//, 'sin texto escrito en el JSX')
  for (const page of ['../src/pages/LandingPage.tsx', '../src/components/portada/Portada.tsx', '../src/components/portada/PortadaBody.tsx']) assert.doesNotMatch(read(page), /amanecer|AmanecerScene/)
  for (const source of [component, read(`${DIR}engine.ts`), read(`${DIR}hooks.ts`)]) assert.doesNotMatch(source, /fetch\(|localStorage|sessionStorage|\d+\s?%['"`<]/)
  const css = read(`${DIR}scene.css`)
  for (const key of engine.COLOR_KEYS) assert.equal(css.split(`${engine.cssVariable(key)}:`).length - 1, 3, `${key}: claro, oscuro del sistema y oscuro elegido`)
})
