// ES-422 · Portada v7 (A): textos nuevos en el catálogo, con nombre `landing.portada.*`. La portada actual no usa ninguno todavía.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { models, startApp } = require('./support.cjs');
const { catalog } = require('../content/landingDefaults');

const by = new Map(catalog.map((entry) => [entry.key, entry]));
// Una muestra de cada bloque de la v7 (héroe, resumen, demostración, recorrido, privacidad, disponible hoy, profesional, preguntas, pie).
const SAMPLE = ['page_title', 'nav.what', 'hero.sentence', 'hero.stage0', 'hero.level', 'glance.title', 'demo.step', 'demo.s3.yes', 'journey.title', 'journey.s5.g', 'routes.unavailable', 'privacy.ai_permission', 'today.reminders', 'pro.title', 'faq.a1', 'faq.a2', 'footer.manifest'].map((k) => `landing.portada.${k}`);
const added = catalog.slice(catalog.findIndex((entry) => entry.key === 'landing.portada.page_title'));

test('ES-422: los textos nuevos están en ES y EN, sin claves repetidas ni prefijos de iteración, dentro de los límites del servidor', () => {
  assert.equal(new Set(catalog.map((e) => e.key)).size, catalog.length);
  for (const key of SAMPLE) assert.ok(by.has(key), key);
  assert.equal(added.length, 137); // ES-441: +12 (resumen, límite y ver más/menos del recorrido); ES-443: +1 (frase de mayores de 18)
  for (const { key, es, en } of added) {
    assert.match(key, /^landing\.portada\./);
    assert.doesNotMatch(key, /\.v[0-9]\b|portada\.portada|landing\.portada\.landing/, key);
    assert.ok(key.length <= 255, key);
    for (const text of [es, en]) { assert.ok(typeof text === 'string' && text.trim() === text && text.length > 0 && text.length <= 5000, key); assert.doesNotMatch(text, /%/, key); }
    assert.deepEqual(es.match(/\{\w+\}/g), en.match(/\{\w+\}/g), `${key}: mismos marcadores en los dos idiomas`);
  }
});

test('ES-422/ES-443: la frase de mayores de 18 es la única que menciona 18, en ES y EN (texto del diseño aprobado el 6-dic)', () => {
  assert.equal(by.get('landing.portada.adults').es, 'El piloto es solo para mayores de 18 años.');
  assert.equal(by.get('landing.portada.adults').en, 'The pilot is only for people 18 or older.');
  for (const { key, es, en } of added) if (key !== 'landing.portada.adults') assert.doesNotMatch(`${es} ${en}`, /18/, key);
});

test('ES-422: la portada actual no cambia — las respuestas vigentes de preguntas frecuentes conservan su texto', () => {
  assert.match(by.get('landing.faq.a1').es, /^El asistente de IA no: /);
  assert.match(by.get('landing.faq.a2').es, /^El profesional no lee tu chat con IA ni tu diario\. Con tu permiso/);
  assert.notEqual(by.get('landing.portada.faq.a1').es, by.get('landing.faq.a1').es);
  assert.notEqual(by.get('landing.portada.faq.a2').es, by.get('landing.faq.a2').es);
});

test('ES-422: el servidor publica los textos nuevos y solo superadministración los edita (persistencia simulada)', async (t) => {
  const rows = new Map();
  models.LandingContent.findAll = async ({ where }) => [...rows.values()].filter((row) => row.lang === where.lang);
  models.LandingContent.upsert = async (row) => { rows.set(`${row.key}:${row.lang}`, row); };
  const request = await startApp(t);
  for (const lang of ['es', 'en']) {
    const read = await request('GET', `/api/landing-content?lang=${lang}`);
    assert.equal(read.status, 200);
    for (const { key, [lang]: text } of added) assert.equal(read.body[key], text, key);
  }
  const body = { key: 'landing.portada.hero.sentence', lang: 'es', value: 'Cambio editorial sintético' };
  assert.equal((await request('PUT', '/api/landing-content', { role: 'admin', body })).status, 403);
  assert.equal((await request('PUT', '/api/landing-content', { role: 'superadmin', body })).status, 200);
  assert.equal((await request('GET', '/api/landing-content?lang=es')).body[body.key], body.value);
  assert.equal((await request('PUT', '/api/landing-content', { role: 'superadmin', body: { ...body, key: 'landing.portada.no_existe' } })).status, 400, 'una clave fuera del catálogo no se acepta');
});

test('ES-422 (QA492-3): los textos de la v7 van en su propio archivo y la entrada del frontend no los importa', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..', '..');
  const base = require('../../shared/landing-content.json');
  const v7 = require('../../shared/landing-content-v7.json');
  assert.equal(v7.length, 137);
  assert.deepEqual(base.filter((e) => v7.some((n) => n.key === e.key)), []);
  assert.equal(base.length + v7.length, catalog.length);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'frontend/src/content/landingContent.ts'), 'utf8'), /landing-content-v7/);
});
