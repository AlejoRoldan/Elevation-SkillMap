// ES-424: demostración de EJEMPLO FIJO de la portada v7 (ES-408 §5). Lógica pura: cuatro pasos y una decisión; nada se envía ni se guarda.
export type Step = 0 | 1 | 2 | 3
export type Decision = 'yes' | 'no' | null
export type Demo = { step: Step; decision: Decision }
export type Action = { type: 'go'; step: Step } | { type: 'decide'; decision: 'yes' | 'no' } | { type: 'next' } | { type: 'prev' } | { type: 'restart' }

export const START: Demo = { step: 0, decision: null }
const clamp = (n: number) => Math.min(3, Math.max(0, n)) as Step

export function demoReducer(state: Demo, action: Action): Demo {
  if (action.type === 'restart') return START
  if (action.type === 'decide') return { ...state, decision: action.decision }
  if (action.type === 'prev') return { ...state, step: clamp(state.step - 1) }
  // «Tú decides» (paso 3) sin haber elegido no tiene qué mostrar: se queda en la sugerencia.
  const target = action.type === 'next' ? clamp(state.step + 1) : action.step
  return { ...state, step: target === 2 && !state.decision ? 1 : target }
}

/** Solo «Sí» levanta el mapa, y solo desde que se ve el resultado. */
export const rises = ({ step, decision }: Demo) => decision === 'yes' && step >= 2

/** «Siguiente» queda desactivado en la sugerencia hasta elegir. */
export const nextBlocked = ({ step, decision }: Demo) => step === 1 && !decision

/** La frase que se resalta es la que el texto de la sugerencia cita entre comillas; así ES y EN salen del catálogo. */
export function quotedPhrase(hint: string): string {
  return /[«“"]([^»”"]+)[»”"]/.exec(hint)?.[1] ?? ''
}

export function splitAround(text: string, phrase: string): [string, string, string] {
  const at = phrase ? text.indexOf(phrase) : -1
  return at === -1 ? [text, '', ''] : [text.slice(0, at), phrase, text.slice(at + phrase.length)]
}
