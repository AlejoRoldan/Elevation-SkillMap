// ES-444: modelo de presentación de los textos legales (estilo v7). Solo cambia CÓMO se pintan los huecos y la estructura (secciones con h2, índice, pendientes);
// el texto legal sale tal cual de legalCopy.ts / de la base (ES-336) y no se reescribe. Sin React: se puede probar con node --test.
import type { LegalContent, LegalDoc, LegalSection } from './legalCopy.ts'

export type TodoKind = 'c' | 'v' | 'l'
export type Token =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'todo'; id: string; kind: TodoKind; body: string }
export type Block =
  | { type: 'p'; tokens: Token[] }
  | { type: 'ul'; items: Token[][] }
  | { type: 'ol'; items: Token[][] }
export type DocSection = { id: string | null; heading: string | null; blocks: Block[] }
export type Pending = { id: string; kind: TodoKind; body: string }
export type LegalModel = { title: string; draft: string; sections: DocSection[]; toc: { id: string; heading: string }[]; pending: Pending[] }

const TOKEN = /(\[\[[^\]]+\]\]|\*\*[^*]+\*\*)/g

/** Tipo de hueco por el prefijo del marcador (ES y EN de producción). Sin prefijo conocido se trata como «por completar». */
export function kindOf(raw: string): TodoKind {
  const upper = raw.trim().toUpperCase()
  if (/^(VERIFICAR|TO VERIFY|VERIFY)/.test(upper)) return 'v'
  if (/^(POR REVISAR LEGAL|FOR LEGAL REVIEW|LEGAL REVIEW)/.test(upper)) return 'l'
  return 'c'
}

const PREFIX = /^(POR COMPLETAR|TO BE COMPLETED|VERIFICAR|TO VERIFY|VERIFY|POR REVISAR LEGAL|FOR LEGAL REVIEW|LEGAL REVIEW)/i

/** Lo que dice el marcador además de su tipo: se quita SOLO el prefijo que la etiqueta ya dice (y los dos puntos que lo siguen); cualquier otra palabra se conserva (QA-503-04: «VERIFICAR con Infra: …»). */
export function bodyOf(raw: string): string {
  return raw.trim().replace(PREFIX, '').replace(/^\s*:\s*/, '').trim()
}

/** `[[x]]` → hueco; `**x**` → negrita. Los huecos se numeran con el contador compartido del documento (p1, p2…). */
export function tokenize(text: string, pending: Pending[]): Token[] {
  return text.split(TOKEN).filter(Boolean).map((part): Token => {
    if (part.startsWith('[[')) {
      const raw = part.slice(2, -2)
      const todo: Pending = { id: `p${pending.length + 1}`, kind: kindOf(raw), body: bodyOf(raw) }
      pending.push(todo)
      return { type: 'todo', ...todo }
    }
    if (part.startsWith('**')) return { type: 'strong', text: part.slice(2, -2) }
    return { type: 'text', text: part }
  })
}

/** Términos: una lista numerada cuyos elementos empiezan con **Título.** se presenta como secciones (h2 = título sin el punto final; el resto, su párrafo). */
const TERM_ITEM = /^\*\*([^*]+?)\*\*\s*([\s\S]*)$/
export const termItems = (section: LegalSection): { heading: string; body: string }[] | null => {
  if (!section.numbered || section.heading || section.paragraphs || section.bullets) return null
  const parsed = section.numbered.map(item => TERM_ITEM.exec(item))
  if (parsed.some(match => !match)) return null
  return parsed.map(match => ({ heading: match![1].replace(/\.$/, ''), body: match![2] }))
}

export function buildModel(doc: LegalDoc, content: LegalContent): LegalModel {
  const pending: Pending[] = []
  const sections: DocSection[] = []
  const toc: { id: string; heading: string }[] = []
  const open = (heading: string | null): DocSection => {
    const id = heading ? `s${toc.length + 1}` : null
    if (heading && id) toc.push({ id, heading })
    const section: DocSection = { id, heading, blocks: [] }
    sections.push(section)
    return section
  }
  let current = open(null)
  if (content.updated) current.blocks.push({ type: 'p', tokens: tokenize(content.updated, pending) })
  for (const source of content.sections) {
    const asTerms = doc === 'terms' ? termItems(source) : null
    if (asTerms) {
      for (const term of asTerms) { current = open(term.heading); current.blocks.push({ type: 'p', tokens: tokenize(term.body, pending) }) }
      continue
    }
    if (source.heading) current = open(source.heading) // una sección sin título sigue a la anterior (como en el texto vigente)
    if (source.bullets) current.blocks.push({ type: 'ul', items: source.bullets.map(item => tokenize(item, pending)) })
    if (source.numbered) current.blocks.push({ type: 'ol', items: source.numbered.map(item => tokenize(item, pending)) })
    for (const paragraph of source.paragraphs ?? []) current.blocks.push({ type: 'p', tokens: tokenize(paragraph, pending) })
  }
  return { title: content.title, draft: content.draft, sections: sections.filter(s => s.blocks.length || s.heading), toc, pending }
}

export const countByKind = (pending: Pending[]): Record<TodoKind, number> => pending.reduce((acc, item) => { acc[item.kind]++; return acc }, { c: 0, v: 0, l: 0 })
