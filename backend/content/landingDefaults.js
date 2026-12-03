// ES-422: los textos de la portada v7 viven aparte para que el frontend no los cargue al arrancar; el servidor publica los dos archivos juntos.
const catalog = [...require('../../shared/landing-content.json'), ...require('../../shared/landing-content-v7.json')];

const defaults = Object.fromEntries(['es', 'en'].map(lang => [
  lang, Object.fromEntries(catalog.map(entry => [entry.key, entry[lang]])),
]));

module.exports = { catalog, defaults };
