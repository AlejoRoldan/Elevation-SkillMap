// ES-424: «Qué es Elevation, en 20 segundos» y «Lo que Elevation no es» de la portada v7 (ES-408). Solo textos del catálogo `landing.*`.
import './que-hacemos.css'

const Icon = ({ d, circle }: { d: string; circle?: boolean }) => (
  <svg className="v7-gl__ic" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" focusable="false">{circle && <circle cx="16" cy="11" r="5" />}<path d={d} /></svg>
)

export default function QueHacemos({ text }: { text: (key: string) => string }) {
  const p = (key: string) => text(`landing.portada.${key}`)
  return (
    <section className="v7-que" aria-labelledby="v7-que-title">
      <p className="v7-tag">{p('nav.what')}</p>
      <h2 id="v7-que-title">{p('glance.title')}</h2>
      <div className="v7-glance">
        <div className="v7-gl"><Icon d="M5 27l3-9L22 4l6 6-14 14zM19 7l6 6M5 27l9-3" /><h3>{p('glance.do.t')}</h3><p>{p('glance.do.b')}</p></div>
        {/* La frase de mayores de 18 llega con ES-409; hasta entonces no se publica (ES-422). */}
        <div className="v7-gl"><Icon circle d="M5 28c1-6 5-9 11-9s10 3 11 9" /><h3>{p('glance.who.t')}</h3><p>{p('audience.a1')}</p></div>
        <div className="v7-gl"><Icon d="M3 24c5-12 9 3 14-7s8-4 12-8M3 29h26" /><h3>{p('glance.get.t')}</h3><p>{p('glance.get.b')}</p></div>
      </div>
      <div className="v7-notis">
        <div className="v7-not"><h3>{p('not.title')}</h3><ul>{['1', '2', '3', '4'].map((n) => <li key={n}>{p(`not.${n}`)}</li>)}</ul></div>
        <div className="v7-risk"><h3>{text('landing.trust.5.title')}</h3><p>{text('landing.trust.5.body')}</p></div>
      </div>
    </section>
  )
}
