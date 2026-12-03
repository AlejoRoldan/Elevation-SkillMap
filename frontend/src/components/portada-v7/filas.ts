// ES-425: filas de «Disponible hoy» y de preguntas (aparte de los componentes por la recarga en caliente).
export const TODAY_ROWS: ReadonlyArray<{ key: string; ready: boolean; note?: string }> = [
  { key: 'chat', ready: true }, { key: 'journal', ready: true }, { key: 'evidence', ready: true }, { key: 'resume', ready: true }, { key: 'map', ready: true }, { key: 'compass', ready: true },
  { key: 'data', ready: true, note: 'data_note' }, { key: 'routes', ready: false }, { key: 'exercises', ready: false, note: 'exercises_note' }, { key: 'reminders', ready: false },
]
export const FAQ_ROWS: ReadonlyArray<readonly [question: string, answer: string]> = [
  ['landing.faq.q1', 'landing.portada.faq.a1'],
  ['landing.portada.faq.q_need', 'landing.portada.faq.a_need'],
  ['landing.faq.q2', 'landing.portada.faq.a2'],
  ['landing.faq.q5', 'landing.faq.a5'],
  ['landing.faq.q6', 'landing.faq.a6'],
  ['landing.faq.q9', 'landing.faq.a9'],
  ['landing.faq.q10', 'landing.faq.a10'],
]
