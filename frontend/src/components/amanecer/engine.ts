// ES-418 · Motor de dibujo en canvas 2D (sin dependencias). Port de landing-v7/scene.js: mismo dibujo y mismas curvas de animación.
// No dibuja con la pestaña oculta ni fuera de pantalla; en pausa o con movimiento reducido pinta una imagen y se detiene.
import { NEXT_STEP_KEY, STAGES, YOU, far, meadow, mid, noise, ridge, trailKeys, type Point, type Stage } from './geometry'

export const COLOR_KEYS = ['top0', 'top1', 'mid0', 'mid1', 'hor0', 'hor1', 'far0', 'far1', 'mid_r0', 'mid_r1', 'mass0', 'mass1', 'massB0', 'massB1', 'mead0', 'mead1', 'meadB0', 'meadB1', 'tree0', 'tree1', 'glow', 'sun', 'cloud', 'lit', 'rim', 'snow', 'reachA', 'reachB', 'ring', 'trail', 'mark', 'markRing', 'flag', 'flagPole', 'stars'] as const
export type Colors = Record<(typeof COLOR_KEYS)[number], string>
export const cssVariable = (key: string) => '--sc-' + key.replace(/_/g, '-').replace(/[A-Z]/g, (m) => '-' + m.toLowerCase())

const DPR_CAP = 1.5
type Rgba = [number, number, number, number]
const cache = new Map<string, Rgba>()
export function rgba(input: string): Rgba {
  const known = cache.get(input)
  if (known) return known
  const s = input.trim()
  let out: Rgba = [0, 0, 0, 1]
  let m: RegExpExecArray | null
  if ((m = /^#([0-9a-f]{6})$/i.exec(s))) out = [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1]
  else if ((m = /^#([0-9a-f]{3})$/i.exec(s))) out = [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16), 1]
  else if ((m = /rgba?\(([^)]+)\)/.exec(s))) { const a = m[1].split(',').map(parseFloat); out = [a[0], a[1], a[2], a.length > 3 ? a[3] : 1] }
  cache.set(input, out)
  return out
}
function mix(a: string, b: string, t: number, opacity = 1) { const A = rgba(a), B = rgba(b); return `rgba(${Math.round(A[0] + (B[0] - A[0]) * t)},${Math.round(A[1] + (B[1] - A[1]) * t)},${Math.round(A[2] + (B[2] - A[2]) * t)},${((A[3] + (B[3] - A[3]) * t) * opacity).toFixed(3)})` }
function fade(c: string, k: number) { const A = rgba(c); return `rgba(${A[0]},${A[1]},${A[2]},${(A[3] * k).toFixed(3)})` }
const ease = (current: number, target: number, dt: number, k: number) => current + (target - current) * (1 - Math.exp(-dt * k))

export type Scene = {
  setStage: (stage: Stage, instant?: boolean) => void
  setPaused: (paused: boolean) => void
  setReducedMotion: (reduced: boolean) => void
  refreshColors: () => void
  destroy: () => void
  stats: () => { frames: number; scheduled: boolean }
}

export type SceneOptions = {
  stage: Stage; paused: boolean; reducedMotion: boolean; plain?: boolean; rise?: boolean
  /** ES-443: primer plano (dos lomas con pinos y el tramo del sendero que llega a «Tú estás aquí»). Solo se dibuja cuando el CSS pone `--fg: 1` (escritorio). */
  foreground?: boolean
  /** ES-443: y (en la ventana) del borde de arriba de lo que se superpone a la escena; la montaña se baja lo justo para que el primer plano quede por encima. */
  clearance?: () => number | null
  /** ES-446 (cierre): el paisaje ocupa solo la parte baja del lienzo (CSS `--low`), con aves; `speed` acelera nubes y aves; `from` es la luz inicial y `reach` sustituye el alcance de la etapa. */
  low?: boolean; birds?: boolean; speed?: number; from?: number; reach?: number
}

export function createScene(canvas: HTMLCanvasElement, options: SceneOptions): Scene | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  let paused = options.paused
  let reduced = options.reducedMotion
  let visible = true
  let hidden = document.hidden
  let frames = 0, raf = 0, last = 0, lastDraw = 0, time = 0, need = false
  let W = 0, H = 0, dpr = 1, sy = 1, oy = 0 // oy: desplazamiento vertical del paisaje (ES-446)
  let light = 0, lightTarget = 0, reach = 0, reachTarget = 0, trailAmount = 0, trailTarget = 0, flag = 0, flagTarget = 0, pointer = 0, pointerTarget = 0
  let dense: Point[] = []
  let lengths: number[] = []
  let toNextStep = 0, total = 0
  let colors: Colors | null = null
  let foreground = false, colorsVersion = 0, layer: HTMLCanvasElement | null = null, layerKey = ''

  // Los colores salen de las variables CSS (claro u oscuro). Se leen una vez y al cambiar el tema, no en cada cuadro.
  const readColors = () => {
    const style = getComputedStyle(canvas)
    colors = Object.fromEntries(COLOR_KEYS.map((k) => [k, style.getPropertyValue(cssVariable(k)).trim()])) as Colors
    colorsVersion++
  }

  function buildTrail() {
    const k = trailKeys().map(([x, y]): Point => [x * W, oy + y * H * sy])
    const out: Point[] = []
    for (let i = 0; i < k.length - 1; i++) {
      const p0 = k[Math.max(0, i - 1)], p1 = k[i], p2 = k[i + 1], p3 = k[Math.min(k.length - 1, i + 2)]
      for (let j = 0; j < 12; j++) {
        const u = j / 12
        const at = (n: 0 | 1) => 0.5 * ((2 * p1[n]) + (-p0[n] + p2[n]) * u + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * u * u + (-p0[n] + 3 * p1[n] - 3 * p2[n] + p3[n]) * u * u * u)
        out.push([at(0), at(1)])
      }
    }
    out.push(k[k.length - 1])
    lengths = [0]; total = 0
    for (let i = 1; i < out.length; i++) { total += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); lengths.push(total) }
    dense = out
    toNextStep = lengths[NEXT_STEP_KEY * 12]
  }

  function ridgePath(fn: (x: number) => number, offset: number, n: number) {
    ctx!.beginPath(); ctx!.moveTo(-20, H / sy + 4)
    for (let i = 0; i <= n; i++) ctx!.lineTo(i / n * W + offset, fn(i / n) * H)
    ctx!.lineTo(W + 20, H / sy + 4); ctx!.closePath()
  }

  // ES-443: primer plano. Dos lomas con pinos grandes y el tramo del sendero que baja hasta «Tú estás aquí» (decorativo, sin datos).
  // Se pinta en una capa aparte que se rehace solo si cambian el tamaño, el tema o la luz (no en cada cuadro).
  function paintForeground(g2: CanvasRenderingContext2D, c: Colors, p: number, d: number) {
    const base = meadow(0.5) * sy, room = 1 - base
    const loma = (k: number, amp: number, ph: number) => (x: number) => base + room * k + amp * Math.sin(x * 4.2 + ph) + amp * 0.5 * Math.sin(x * 11 + ph * 2)
    const layers: ReadonlyArray<readonly [(x: number) => number, number, number, number]> = [[loma(0.30, 0.018, 1.2), 0.35, 38, 0.045], [loma(0.66, 0.024, 3.9), 0.75, 27, 0.075]]
    layers.forEach(([f, depth, count, size], n) => {
      g2.beginPath(); g2.moveTo(-10, H + 4)
      for (let i = 0; i <= 90; i++) g2.lineTo(i / 90 * W, f(i / 90) * H)
      g2.lineTo(W + 10, H + 4); g2.closePath()
      const g = g2.createLinearGradient(0, H * (base + room * 0.2), 0, H); g.addColorStop(0, mix(c.mead0, c.mead1, p)); g.addColorStop(1, mix(c.meadB0, c.meadB1, p)); g2.fillStyle = g; g2.fill()
      g2.fillStyle = mix(c.tree0, c.tree1, p, 0.55 + 0.45 * depth)
      for (let i = 0; i < count; i++) {
        const x = (i + 0.5 + 0.42 * Math.sin(i * 7.3 + n * 2)) / count
        if (x > 0.55 && x < 0.80) continue // el sendero y su luz quedan libres
        const th = size * (0.6 + 0.5 * (Math.sin(i * 12.9 + n) * 0.5 + 0.5)) * H, tx = x * W, ty = f(x) * H + 6 * d
        g2.beginPath(); g2.moveTo(tx, ty - th); g2.lineTo(tx + th * 0.17, ty - th * 0.55); g2.lineTo(tx + th * 0.08, ty - th * 0.55); g2.lineTo(tx + th * 0.28, ty); g2.lineTo(tx - th * 0.28, ty); g2.lineTo(tx - th * 0.08, ty - th * 0.55); g2.lineTo(tx - th * 0.17, ty - th * 0.55); g2.closePath(); g2.fill()
      }
    })
    const ax = YOU[0] * W, ay = YOU[1] * H * sy, sx0 = W * 0.60, sy0 = H * (base + room * 0.5)
    g2.save(); g2.lineCap = 'round'; g2.beginPath(); g2.moveTo(sx0, sy0); g2.bezierCurveTo(W * 0.70, H * (base + room * 0.42), W * 0.62, H * (base + room * 0.22), ax, ay)
    const soft = g2.createLinearGradient(0, sy0, 0, ay); soft.addColorStop(0, fade(c.trail, 0)); soft.addColorStop(0.6, fade(c.trail, 0.28)); g2.strokeStyle = soft; g2.lineWidth = 15 * d; g2.stroke()
    g2.setLineDash([0.5 * d, 12 * d])
    const dots = g2.createLinearGradient(0, sy0, 0, ay); dots.addColorStop(0, fade(c.trail, 0)); dots.addColorStop(0.6, fade(c.trail, 1)); g2.strokeStyle = dots; g2.lineWidth = 4.5 * d; g2.stroke(); g2.restore()
  }
  function drawForeground(g2: CanvasRenderingContext2D, c: Colors, p: number, d: number) {
    const key = [W, H, sy.toFixed(3), Math.round(p * 60), colorsVersion].join(':')
    if (!layer || layerKey !== key) {
      layer = layer ?? document.createElement('canvas'); layer.width = W; layer.height = H
      const g = layer.getContext('2d'); if (!g) return
      g.clearRect(0, 0, W, H); paintForeground(g, c, p, d); layerKey = key
    }
    g2.drawImage(layer, 0, 0)
  }

  function draw() {
    if (!W || !colors) return
    const c = colors, p = light, d = dpr, nx = pointer, t = time, g2 = ctx!
    const still = reduced || paused || options.rise
    let g: CanvasGradient, x: number, y: number
    // cielo
    g = g2.createLinearGradient(0, 0, 0, H * 0.86); g.addColorStop(0, mix(c.top0, c.top1, p)); g.addColorStop(0.55, mix(c.mid0, c.mid1, p)); g.addColorStop(1, mix(c.hor0, c.hor1, p)); g2.fillStyle = g; g2.fillRect(0, 0, W, H)
    const stars = parseFloat(c.stars) || 0
    if (stars > 0.01) {
      g2.fillStyle = '#fff'
      for (let i = 0; i < 70; i++) { x = (Math.sin(i * 91.7) * 0.5 + 0.5) * W; y = (Math.sin(i * 53.3 + 1) * 0.5 + 0.5) * H * 0.5; g2.globalAlpha = stars * (1 - p * 0.9) * (0.35 + 0.65 * (Math.sin(i * 7 + t * 0.8) * 0.5 + 0.5)); g2.fillRect(x, y, (1 + i % 2) * d, (1 + i % 2) * d) }
      g2.globalAlpha = 1
    }
    // sol: sale por detrás de las montañas con la luz
    const sunX = (0.52 + nx * 0.008) * W, sunY = oy + (0.80 - 0.50 * p) * H * (oy ? sy : 1), glowR = H * (0.22 + 0.30 * p)
    g = g2.createRadialGradient(sunX, sunY, 0, sunX, sunY, glowR); g.addColorStop(0, fade(c.glow, 0.85 * p)); g.addColorStop(0.35, fade(c.glow, 0.38 * p)); g.addColorStop(1, fade(c.glow, 0)); g2.fillStyle = g; g2.fillRect(0, 0, W, H)
    if (p > 0.02) { g2.fillStyle = fade(c.sun, Math.min(1, p * 1.4)); g2.beginPath(); g2.arc(sunX, sunY, H * 0.042, 0, 7); g2.fill() }
    // nubes a la deriva
    for (let i = 0; i < 3; i++) {
      const cx = ((i * 0.37 + 0.1 + t * (0.004 + i * 0.0015) * (options.speed ?? 1)) % 1.5 - 0.25 + nx * 0.012) * W, cy = (0.16 + i * 0.1) * H, cw = (0.16 + i * 0.04) * W
      g = g2.createRadialGradient(cx, cy, 0, cx, cy, cw); g.addColorStop(0, fade(c.cloud, 0.55 * (0.45 + 0.55 * p))); g.addColorStop(1, fade(c.cloud, 0))
      g2.save(); g2.translate(0, cy); g2.scale(1, 0.22); g2.translate(0, -cy); g2.fillStyle = g; g2.beginPath(); g2.arc(cx, cy, cw, 0, 7); g2.fill(); g2.restore()
    }
    if (options.birds) {
      g2.save(); g2.strokeStyle = c.markRing; g2.globalAlpha = 0.75; g2.lineWidth = 2 * d; g2.lineCap = 'round'
      for (let i = 0; i < 5; i++) {
        const bx = (((t * 0.055 + i * 0.045 + (i % 2) * 0.02) % 1.3) - 0.12) * W, by = (oy ? oy + 0.045 * H : 0.2 * H) + (i % 3) * 14 * d + Math.sin(t * 1.3 + i) * 6 * d, bw = (9 + (i % 3) * 2) * d, flap = Math.sin(t * 7 + i * 1.7) * bw * 0.45
        g2.beginPath(); g2.moveTo(bx - bw, by - flap); g2.quadraticCurveTo(bx - bw * 0.4, by - bw * 0.35, bx, by); g2.quadraticCurveTo(bx + bw * 0.4, by - bw * 0.35, bx + bw, by - flap); g2.stroke()
      }
      g2.restore()
    }
    // cordilleras lejanas (niebla hacia el horizonte)
    const horizon = mix(c.hor0, c.hor1, p)
    g2.save(); g2.translate(0, oy); g2.scale(1, sy)
    ridgePath(far, nx * W * 0.018, 90); g = g2.createLinearGradient(0, H * 0.5, 0, H * 0.84); g.addColorStop(0, mix(c.far0, c.far1, p)); g.addColorStop(1, horizon); g2.fillStyle = g; g2.fill()
    ridgePath(mid, nx * W * 0.03, 100); g = g2.createLinearGradient(0, H * 0.6, 0, H * 0.86); g.addColorStop(0, mix(c.mid_r0, c.mid_r1, p)); g.addColorStop(1, horizon); g2.fillStyle = g; g2.fill()
    // la montaña (ES-442: con `rise` crece desde la base a medida que entra la luz)
    const grow = options.rise ? 0.42 + 0.58 * Math.min(1, p / STAGES[1].light) : 1
    g2.save(); g2.translate(0, H * 0.86); g2.scale(1, grow); g2.translate(0, -H * 0.86)
    ridgePath(ridge, 0, 160); g2.save(); g2.clip()
    g = g2.createLinearGradient(0, H * 0.25, 0, H * 0.85); g.addColorStop(0, mix(c.mass0, c.mass1, p)); g.addColorStop(1, mix(c.massB0, c.massB1, p)); g2.fillStyle = g; g2.fillRect(0, 0, W, H)
    g = g2.createLinearGradient(sunX, 0, sunX + W * 0.42, 0); g.addColorStop(0, fade(c.lit, 0.85 * p)); g.addColorStop(1, fade(c.lit, 0)); g2.fillStyle = g; g2.fillRect(0, 0, W, H)
    g2.fillStyle = fade(c.snow, 0.88 * p); g2.beginPath(); g2.moveTo(0, 0)
    for (let i = 0; i <= 120; i++) g2.lineTo(i / 120 * W, (0.355 + 0.022 * noise(i / 120, 5) + Math.abs(noise(i / 120 * 3, 2)) * 0.01) * H)
    g2.lineTo(W, 0); g2.closePath(); g2.fill()
    g2.restore()
    g2.beginPath()
    for (let i = 0; i <= 160; i++) { if (i) g2.lineTo(i / 160 * W, ridge(i / 160) * H); else g2.moveTo(0, ridge(0) * H) }
    g = g2.createLinearGradient(sunX, 0, sunX + W * 0.5, 0); g.addColorStop(0, fade(c.rim, 0.95 * p)); g.addColorStop(1, fade(c.rim, 0)); g2.strokeStyle = g; g2.lineWidth = 2.2 * d; g2.lineJoin = 'round'; g2.stroke()
    g2.restore()
    // prado y pinos
    ridgePath(meadow, 0, 90); g = g2.createLinearGradient(0, H * 0.78, 0, H); g.addColorStop(0, mix(c.mead0, c.mead1, p)); g.addColorStop(1, mix(c.meadB0, c.meadB1, p)); g2.fillStyle = g; g2.fill()
    g2.fillStyle = mix(c.tree0, c.tree1, p)
    for (let i = 0; i < 46; i++) {
      x = i * 0.0231 + 0.013 * Math.sin(i * 3.1)
      if (x > 1 || Math.abs(x - YOU[0]) < 0.075) continue
      const th = (0.026 + 0.024 * (Math.sin(i * 12.9) * 0.5 + 0.5)) * H, tx = x * W, ty = meadow(x) * H + 3 * d
      g2.beginPath(); g2.moveTo(tx, ty - th); g2.lineTo(tx + th * 0.26, ty); g2.lineTo(tx - th * 0.26, ty); g2.closePath(); g2.fill()
    }
    g2.restore()
    if (foreground) drawForeground(g2, c, p, d)
    // tu luz: lo que ya puedes respaldar
    if (reach > 0.003) {
      const rx = YOU[0] * W, ry = oy + YOU[1] * H * sy + 10 * d, a = reach * H * 1.55, b = a * 0.26
      g2.save(); g2.translate(rx, ry); g2.scale(1, b / a); g = g2.createRadialGradient(0, 0, 0, 0, 0, a); g.addColorStop(0, c.reachA); g.addColorStop(1, c.reachB); g2.fillStyle = g; g2.beginPath(); g2.arc(0, 0, a, 0, 7); g2.fill(); g2.restore()
      g2.setLineDash([7 * d, 8 * d]); g2.lineDashOffset = -t * 16 * d; g2.strokeStyle = c.ring; g2.lineWidth = 2 * d; g2.beginPath(); g2.ellipse(rx, ry, a, b, 0, 0, 7); g2.stroke(); g2.setLineDash([])
    }
    // sendero
    if (trailAmount > 0.01 && dense.length) {
      const cut = trailAmount <= 1 ? trailAmount * toNextStep : toNextStep + (Math.min(2, trailAmount) - 1) * (total - toNextStep)
      g2.save(); g2.lineCap = 'round'; g2.lineJoin = 'round'; g2.beginPath(); g2.moveTo(dense[0][0], dense[0][1])
      for (let i = 1; i < dense.length; i++) {
        if (lengths[i] <= cut) { g2.lineTo(dense[i][0], dense[i][1]); continue }
        const s = (cut - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
        g2.lineTo(dense[i - 1][0] + (dense[i][0] - dense[i - 1][0]) * s, dense[i - 1][1] + (dense[i][1] - dense[i - 1][1]) * s)
        break
      }
      g2.strokeStyle = fade(c.trail, 0.30); g2.lineWidth = 9 * d; g2.stroke()
      g2.setLineDash([0.5 * d, 9 * d]); g2.lineDashOffset = -t * 22 * d; g2.strokeStyle = c.trail; g2.lineWidth = 3.6 * d; g2.stroke(); g2.restore()
    }
    // tú estás aquí
    if (!options.plain) { const mx = YOU[0] * W, my = oy + YOU[1] * H * sy, pulse = still ? 0.5 : (t * 0.7) % 1
    g2.fillStyle = c.mark; g2.globalAlpha = 0.4 * (1 - pulse); g2.beginPath(); g2.arc(mx, my, (10 + pulse * 28) * d, 0, 7); g2.fill(); g2.globalAlpha = 1
    g2.beginPath(); g2.arc(mx, my, 9 * d, 0, 7); g2.fillStyle = c.mark; g2.fill(); g2.lineWidth = 3.5 * d; g2.strokeStyle = c.markRing; g2.stroke() }
    // bandera: tu siguiente paso
    if (flag > 0.02 && dense.length) {
      const [fx, fy] = dense[NEXT_STEP_KEY * 12], fh = 50 * d * flag, wave = still ? 0 : Math.sin(t * 3.2) * 3 * d
      g2.globalAlpha = flag; g2.strokeStyle = c.flagPole; g2.lineWidth = 2.6 * d; g2.beginPath(); g2.moveTo(fx, fy); g2.lineTo(fx, fy - fh); g2.stroke()
      g2.fillStyle = c.flag; g2.beginPath(); g2.moveTo(fx, fy - fh); g2.quadraticCurveTo(fx + 14 * d + wave, fy - fh + 2 * d, fx + 30 * d + wave, fy - fh + 11 * d); g2.quadraticCurveTo(fx + 14 * d - wave, fy - fh + 14 * d, fx, fy - fh + 22 * d); g2.closePath(); g2.fill(); g2.globalAlpha = 1
    }
    frames++
  }

  const canRun = () => visible && !hidden
  const settle = () => { light = lightTarget; reach = reachTarget; trailAmount = trailTarget; flag = flagTarget; pointer = pointerTarget }
  const schedule = () => { if (!raf && canRun()) raf = requestAnimationFrame(tick) }

  function tick(now: number) {
    raf = 0
    if (!canRun()) return
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now
    if (!paused && !reduced && !options.rise) time += dt
    let moving = false
    const step = (current: number, target: number, k: number, snap: number) => { let v = ease(current, target, dt, k); if (Math.abs(v - target) < snap) v = target; if (v !== current) moving = true; return v }
    light = step(light, lightTarget, 1.5, 0.002); reach = step(reach, reachTarget, 1.5, 0.001); trailAmount = step(trailAmount, trailTarget, 0.9, 0.004); flag = step(flag, flagTarget, 2.4, 0.01); pointer = step(pointer, pointerTarget, 4, 0.002)
    // sin transiciones en curso basta con ~30 cuadros por segundo
    if (!moving && !need && now - lastDraw < 32) { schedule(); return }
    lastDraw = now; draw()
    if (need) { moving = true; need = false }
    if ((!paused && !reduced && !options.rise) || moving) schedule()
  }

  // En pausa o con movimiento reducido no hay bucle: se pinta una vez el estado final. Oculto o fuera de pantalla no se pinta nada.
  const refresh = () => {
    if (!canRun()) return
    if (paused || reduced) { if (raf) cancelAnimationFrame(raf); raf = 0; pointerTarget = 0; settle(); draw(); return }
    need = true
    if (!raf) { last = 0; schedule() }
  }

  const resize = () => {
    const box = canvas.getBoundingClientRect()
    if (!box.width || !box.height) return
    dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP)
    canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr)
    W = canvas.width; H = canvas.height
    const style = getComputedStyle(canvas)
    sy = parseFloat(style.getPropertyValue('--sy')) || 1
    oy = 0
    if (options.low) { sy = parseFloat(style.getPropertyValue('--low')) || 0.55; oy = H * (1 - sy) }
    foreground = !!options.foreground && style.getPropertyValue('--fg').trim() === '1'
    // ES-443: con primer plano, la montaña baja lo justo para que las lomas queden por encima de la barra de abajo.
    const top = foreground ? options.clearance?.() ?? null : null
    if (top !== null) { const fit = (top - box.top - 0.13 * box.height) / (meadow(0.7) * box.height); if (fit > 0.5 && fit < sy) sy = fit }
    buildTrail()
    if (canRun()) draw() // cambiar el tamaño borra el lienzo
    refresh()
  }

  const setTargets = (stage: Stage) => { const s = STAGES[stage]; lightTarget = s.light; reachTarget = options.plain ? 0 : options.reach ?? s.reach; trailTarget = options.plain ? 0 : s.trail; flagTarget = options.plain ? 0 : s.flag } // ES-424: `plain` = solo terreno y luz
  const onVisibility = () => { hidden = document.hidden; if (hidden) { cancelAnimationFrame(raf); raf = 0 } else refresh() }
  const onMove = (event: PointerEvent) => { if (reduced || paused || options.rise) return; const box = canvas.getBoundingClientRect(); pointerTarget = (event.clientX - box.left) / box.width - 0.5; refresh() }
  const onLeave = () => { pointerTarget = 0; refresh() }
  const refreshColors = () => { readColors(); if (canRun()) draw(); refresh() }

  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('pointermove', onMove); canvas.addEventListener('pointerleave', onLeave)
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) refresh(); else { cancelAnimationFrame(raf); raf = 0 } }) : null
  io?.observe(canvas)
  const ro = 'ResizeObserver' in window ? new ResizeObserver(resize) : null
  ro?.observe(canvas)
  const theme = 'MutationObserver' in window ? new MutationObserver(refreshColors) : null
  theme?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  const scheme = window.matchMedia('(prefers-color-scheme: dark)')
  scheme.addEventListener('change', refreshColors)

  readColors(); setTargets(options.stage)
  light = options.from ?? light
  if (paused || reduced) settle()
  resize()

  return {
    setStage(stage, instant = false) { setTargets(stage); if (instant) { settle(); if (canRun()) draw() } refresh() },
    setPaused(value) { paused = value; refresh() },
    setReducedMotion(value) { reduced = value; refresh() },
    refreshColors,
    destroy() {
      cancelAnimationFrame(raf); raf = 0; visible = false
      io?.disconnect(); ro?.disconnect(); theme?.disconnect(); scheme.removeEventListener('change', refreshColors)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('pointermove', onMove); canvas.removeEventListener('pointerleave', onLeave)
    },
    stats: () => ({ frames, scheduled: raf !== 0 }),
  }
}
