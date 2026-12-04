// ES-409 · Lógica pura de la declaración de 18 años o más (utils/adult.js), exportación y purga. HTTP y PostgreSQL reales: test/integration/es-409-postgres.cjs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const adult = require('../utils/adult');

const VERSION = adult.ADULT.version;
const code = (body) => { try { adult.validate(body); return null; } catch (error) { assert.ok(error instanceof adult.AdultError, String(error)); assert.equal(error.status, 400); return error.code; } };

test('ES-409: la constante vigente es obligatoria y no se puede cambiar en caliente', () => {
  assert.deepEqual({ ...adult.ADULT }, { version: '2026-11-v1', required: true });
  assert.ok(Object.isFrozen(adult.ADULT));
});

test('ES-409: cada forma inválida de la declaración da su código estable', () => {
  const cases = [
    [{}, 'adult_required'], [{ declaredAdult: false, adultDeclarationVersion: VERSION }, 'adult_not_declared'], [{ declaredAdult: 'true', adultDeclarationVersion: VERSION }, 'adult_not_declared'],
    [{ declaredAdult: 1, adultDeclarationVersion: VERSION }, 'adult_not_declared'], [{ declaredAdult: null, adultDeclarationVersion: VERSION }, 'adult_not_declared'], [{ adultDeclarationVersion: VERSION }, 'adult_not_declared'],
    [{ declaredAdult: true }, 'adult_version_invalid'], [{ declaredAdult: true, adultDeclarationVersion: 5 }, 'adult_version_invalid'], [{ declaredAdult: true, adultDeclarationVersion: [VERSION] }, 'adult_version_invalid'],
    [{ declaredAdult: true, adultDeclarationVersion: '' }, 'adult_version_invalid'], [{ declaredAdult: true, adultDeclarationVersion: 'x'.repeat(33) }, 'adult_version_invalid'],
    [{ declaredAdult: true, adultDeclarationVersion: '2026-10-v0' }, 'adult_version_mismatch'],
  ];
  for (const [body, expected] of cases) assert.equal(code(body), expected, JSON.stringify(body));
});

test('ES-409: declaración válida → versión de la constante y fecha del servidor; nada más pasa del cuerpo (ni fecha de nacimiento)', () => {
  const before = Date.now();
  const out = adult.validate({ declaredAdult: true, adultDeclarationVersion: VERSION, adultDeclaredAt: '2000-01-01', birthDate: '2015-01-01', role: 'admin' });
  assert.deepEqual(Object.keys(out).sort(), ['adultDeclarationVersion', 'adultDeclaredAt']);
  assert.equal(out.adultDeclarationVersion, VERSION);
  assert.ok(out.adultDeclaredAt instanceof Date && out.adultDeclaredAt.getTime() >= before && out.adultDeclaredAt.getTime() <= Date.now());
});

test('ES-409: los errores son bilingües e informan la versión vigente cuando ayuda', () => {
  for (const [body, informs] of [[{}, true], [{ declaredAdult: true, adultDeclarationVersion: 'otra' }, true], [{ declaredAdult: false }, false]]) {
    try { adult.validate(body); assert.fail('debía rechazar'); } catch (error) { assert.match(error.message, / \/ /); assert.equal(error.currentVersion, informs ? VERSION : undefined); }
  }
});

test('ES-409: no se guarda ni se pide fecha de nacimiento; la declaración entra en la exportación y la purga la deja en NULL', () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  for (const file of ['User.js', 'utils/adult.js', 'routes/auth.js', 'routes/invitations.js', 'migrations/20261127010000-es409-adult-declaration.cjs']) assert.doesNotMatch(read(file), /birthDate|birth_date|fechaNacimiento|dateOfBirth/i, file);
  assert.match(read('utils/personalData.js'), /'adultDeclarationVersion', 'adultDeclaredAt'/);
  assert.match(read('utils/deletionProcessor.js'), /adultDeclarationVersion: null, adultDeclaredAt: null/);
});

test('ES-409 (QA409-3): sin versión vigente, enviar una declaración da adult_not_available; sin declaración y sin versión no se exige nada', () => {
  const original = adult.current;
  try {
    for (const config of [{ version: null, required: false }, { version: '', required: true }]) {
      adult.current = () => config;
      assert.equal(code({ declaredAdult: true, adultDeclarationVersion: VERSION }), 'adult_not_available', JSON.stringify(config));
      assert.equal(adult.validate({}), null, 'sin declaración y sin versión vigente no se exige');
    }
  } finally { adult.current = original; }
});
