// ES-418 · Geometría y etapas de la escena «amanecer» (portada v7). Puro: lo comparten el lienzo y, más adelante, los rótulos HTML (ES-408 §5).
// Fracciones del lienzo. Port de landing-v7/scene.js; las cifras no se cambian aquí sin cambiar el diseño.

export type Point = [number, number]
export type Stage = 0 | 1 | 2

const PEAKS: ReadonlyArray<readonly [number, number, number]> = [[0.80, 0.29, 1.0], [0.55, 0.50, 0.9], [0.97, 0.40, 1.2], [0.40, 0.75, 0.7]]
export const noise = (x: number, s: number) => Math.sin(x * 19 + s) * 0.5 + Math.sin(x * 37 + s * 2.3) * 0.3 + Math.sin(x * 71 + s * 4.1) * 0.2
export function ridge(x: number) {
  let y = 9
  for (const [px, py, slope] of PEAKS) y = Math.min(y, py + Math.pow(Math.abs(x - px), 0.94) * slope)
  return y + noise(x, 3) * 0.011 + Math.abs(noise(x * 2.1, 8)) * 0.008
}
export const far = (x: number) => 0.60 + 0.045 * noise(x, 1) + 0.05 * Math.sin(x * 3.2 + 0.5)
export const mid = (x: number) => 0.70 + 0.04 * noise(x, 2) + 0.045 * Math.sin(x * 4.1 + 2)
export const meadow = (x: number) => 0.81 + 0.02 * Math.sin(x * 5 + 1) + 0.01 * Math.sin(x * 13)

// Sendero: puntos clave (x, y deseada); la y se fuerza dentro de la montaña. El índice 3 es «tu siguiente paso».
const KEYS: ReadonlyArray<Point> = [[0.70, 0], [0.62, 0.745], [0.71, 0.70], [0.60, 0.64], [0.70, 0.57], [0.64, 0.50], [0.75, 0.43], [0.71, 0.39], [0.80, 0.33]]
export const NEXT_STEP_KEY = 3
export const trailKeys = (): Point[] => KEYS.map(([x, y], i) => (i === 0 ? [x, meadow(x)] : [x, Math.max(y, ridge(x) + 0.03)]))

export const YOU: Point = trailKeys()[0]
export const NEXT_STEP: Point = trailKeys()[NEXT_STEP_KEY]

// Etapas: luz, alcance, sendero (0 ninguno, 1 hasta la bandera, 2 hasta la cumbre), bandera y nivel de EJEMPLO (no es dato de nadie).
export const STAGES = [
  { light: 0, reach: 0.05, trail: 0, flag: 0, level: 0 },
  { light: 0.62, reach: 0.15, trail: 1, flag: 1, level: 1 },
  { light: 1, reach: 0.27, trail: 2, flag: 1, level: 3 },
] as const
export const AUTOPLAY_MS = [900, 3400] as const
