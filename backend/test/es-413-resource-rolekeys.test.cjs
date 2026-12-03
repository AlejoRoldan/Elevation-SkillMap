// ES-413 · Un recurso sin roleKeys: no se puede publicar y, si ya estaba publicado, el cálculo de rutas no falla. Sin base de datos.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const databasePath = require.resolve('../database');
require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: { sequelize: { define: () => ({}) } } };
const { missingFor, normalizeItem } = require('../utils/routeCatalog');
const { calculateRoutes } = require('../utils/routeEngine');
const { fixture } = require('./es-32-fixture.cjs');
const seed = require('../seeds/routeCatalogSynthetic.cjs').build('2026-11-27');

test('ES-413: publicar exige al menos una ruta en cada recurso (ausente o lista vacía); la semilla completa sigue completa', () => {
  const { roleKeys, ...orphan } = seed.resources.rec_analisis;
  for (const value of [orphan, { ...orphan, roleKeys: [] }]) assert.deepEqual(missingFor('resources', normalizeItem('resources', value)), ['roleKeys']);
  for (const item of Object.values(seed.resources)) assert.deepEqual(missingFor('resources', normalizeItem('resources', item)), []);
});

test('ES-413: el cálculo de rutas tolera recursos ya publicados sin roleKeys y no los ofrece', () => {
  const { catalog, map, constraints } = fixture();
  const resource = (resourceKey, extra) => ({ resourceKey, linkedSkillKey: 'analysis', ...extra });
  catalog.resources = [resource('sin_lista', {}), resource('lista_nula', { roleKeys: null }), resource('lista_vacia', { roleKeys: [] }), resource('con_ruta', { roleKeys: ['finance'] })];
  catalog.offers = [];
  const result = calculateRoutes({ catalog, map: { ...map, skills: [] }, constraints });
  assert.ok(result.routes.length > 0);
  assert.deepEqual(result.routes.flatMap(r => r.resources.map(x => `${r.roleKey}:${x.resourceKey}`)), result.routes.some(r => r.roleKey === 'finance') ? ['finance:con_ruta'] : []);
  assert.ok(result.routes.some(r => r.roleKey === 'finance'), 'el caso con recurso válido debe estar cubierto');
});
