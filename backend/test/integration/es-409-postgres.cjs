// ES-409 · Declaración de 18 años o más: sin ella el SERVIDOR rechaza el registro y la invitación; con ella guarda versión y fecha propias.
// HTTP REAL contra el server.js real y PostgreSQL REAL (migraciones reales). 0 IA, sin correo real, datos SINTÉTICOS.
//   ES409_TEST_DATABASE_URL=postgres://elevation:elevation_local@127.0.0.1:54391/postgres node --test test/integration/es-409-postgres.cjs
// @pg-env ES409_TEST_DATABASE_URL=postgres://elevation:elevation_local@127.0.0.1:54391/postgres
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
process.env.INVITATION_ACCEPT_LIMIT = '100000'; // los límites reales no aplican a una ráfaga sintética desde 127.0.0.1
process.env.REGISTER_RATE_LIMIT_MAX = '100000';
const { startRealApi } = require('../support/realApi.cjs');
const { makeSeeder } = require('../support/seedRow.cjs');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

test('ES-409 PostgreSQL + HTTP: registro e invitación exigen la declaración de 18 años o más', { timeout: 600000 }, async (t) => {
  const { q, http, mkUser } = await startRealApi(t, { envVar: 'ES409_TEST_DATABASE_URL', prefix: 'es409' });
  const terms = require('../../utils/terms'); const adult = require('../../utils/adult');
  const seed = makeSeeder(q);
  const PASSWORD = 'Sintetica-Clave-2026!'; const VERSION = adult.current().version;
  const ACCEPT = { acceptedTerms: true, termsVersion: terms.current().version }; const DECLARE = { declaredAdult: true, adultDeclarationVersion: VERSION };
  const sup = await mkUser('superadmin');
  let seq = 0; const mail = () => `es409-${(seq += 1)}-${crypto.randomBytes(3).toString('hex')}@example.invalid`;
  const user = async (email) => (await q('SELECT id, active, role, "termsVersion", "adultDeclarationVersion", "adultDeclaredAt" FROM "Users" WHERE email=$1', [email]))[0];
  const total = async () => Number((await q('SELECT count(*) n FROM "Users"'))[0].n);
  const invite = async () => {
    const token = crypto.randomBytes(32).toString('base64url'); const email = mail();
    await seed('Invitations', { email, role: 'user', invitedBy: sup.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600000), usedAt: null, locale: 'es', requestId: null });
    return { token, email };
  };
  const register = (email, patch = {}) => http(null, 'POST', '/api/register', { name: 'Persona Sintética', email, password: PASSWORD, ...ACCEPT, ...patch });
  const accept = (token, patch = {}) => http(null, 'POST', '/api/invitations/accept', { token, name: 'Persona Invitada', password: PASSWORD, ...ACCEPT, ...patch });
  const link = async (email) => (await q('SELECT "usedAt" FROM "Invitations" WHERE email=$1', [email]))[0];
  const BAD = [['sin declaración', {}, 'adult_required'], ['false', { declaredAdult: false, adultDeclarationVersion: VERSION }, 'adult_not_declared'], ['texto "true"', { declaredAdult: 'true', adultDeclarationVersion: VERSION }, 'adult_not_declared'],
    ['1', { declaredAdult: 1, adultDeclarationVersion: VERSION }, 'adult_not_declared'], ['solo versión', { adultDeclarationVersion: VERSION }, 'adult_not_declared'], ['sin versión', { declaredAdult: true }, 'adult_version_invalid'],
    ['versión lista', { declaredAdult: true, adultDeclarationVersion: [VERSION] }, 'adult_version_invalid'], ['versión vieja', { declaredAdult: true, adultDeclarationVersion: '2026-10-v0' }, 'adult_version_mismatch']];

  await t.test('columnas: la migración deja las dos columnas, anulables; las cuentas anteriores quedan en NULL; no hay columna de fecha de nacimiento', async () => {
    const cols = await q("SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name='Users'");
    for (const name of ['adultDeclarationVersion', 'adultDeclaredAt']) assert.equal(cols.find((c) => c.column_name === name)?.is_nullable, 'YES', name);
    assert.ok(!cols.some((c) => /birth|nacimiento/i.test(c.column_name)));
    const row = (await q('SELECT "adultDeclarationVersion" v, "adultDeclaredAt" d FROM "Users" WHERE id=$1', [sup.id]))[0];
    assert.deepEqual([row.v, row.d], [null, null]);
    await require('../../migrations/20261127010000-es409-adult-declaration.cjs').up({ sequelize: require('../../database').sequelize }); // idempotente
  });

  await t.test('registro sin la declaración o con una inválida: 400 estable, sin cuenta (aunque acepte los términos)', async () => {
    const email = mail(); const before = await total();
    for (const [label, patch, code] of BAD) {
      const out = await register(email, patch);
      assert.equal(out.status, 400, label); assert.equal(out.body.code, code, label);
      if (code === 'adult_required' || code === 'adult_version_mismatch') assert.equal(out.body.currentVersion, VERSION, label);
    }
    assert.equal(await total(), before); assert.equal(await user(email), undefined);
  });

  await t.test('registro con la declaración: versión vigente y fecha del servidor; el cliente no las fija', async () => {
    const email = mail();
    const out = await register(email, { ...DECLARE, adultDeclaredAt: '2000-01-01T00:00:00Z', birthDate: '2015-01-01' });
    assert.equal(out.status, 201, JSON.stringify(out.body));
    const saved = await user(email);
    assert.equal(saved.adultDeclarationVersion, VERSION); assert.ok(saved.adultDeclaredAt instanceof Date && Math.abs(Date.now() - saved.adultDeclaredAt.getTime()) < 60000);
  });

  await t.test('registro sin declaración: no revela si el correo ya existe', async () => {
    const email = mail(); assert.equal((await register(email, DECLARE)).status, 201);
    const repeated = await register(email); const fresh = await register(mail());
    assert.deepEqual([repeated.status, repeated.body], [fresh.status, fresh.body]);
  });

  await t.test('invitación sin la declaración o con una inválida: 400, sin cuenta y el enlace NO se gasta; luego el mismo enlace funciona', async () => {
    const { token, email } = await invite(); const before = await total();
    for (const [label, patch, code] of BAD) {
      const out = await accept(token, patch);
      assert.equal(out.status, 400, label); assert.equal(out.body.code, code, label);
      assert.equal((await link(email)).usedAt, null, `${label}: el enlace no se gastó`);
    }
    assert.equal(await total(), before);
    const ok = await accept(token, DECLARE); assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const saved = await user(email); assert.equal(saved.adultDeclarationVersion, VERSION); assert.ok(saved.adultDeclaredAt instanceof Date);
  });

  await t.test('exportación y purga (ES-23, QA409-1): la declaración se exporta con la cuenta y la purga deja versión y fecha en NULL', async () => {
    const email = mail(); assert.equal((await register(email, DECLARE)).status, 201);
    const { personalData } = require('../../utils/personalData'); const User = require('../../User'); const { requestDeletion } = require('../../utils/dataRights'); const { processDeletion } = require('../../utils/deletionProcessor');
    const mine = await user(email);
    const data = await personalData(await User.findByPk(mine.id), 'es'); assert.equal(data.profile.adultDeclarationVersion, VERSION); assert.ok(data.profile.adultDeclaredAt, 'la fecha se exporta');
    await requestDeletion(mine.id); const request = (await q('SELECT id FROM "DeletionRequests" WHERE "UserId"=$1', [mine.id]))[0].id; await processDeletion(request, { quiescent: true });
    const purged = (await q('SELECT "adultDeclarationVersion" v, "adultDeclaredAt" d, active FROM "Users" WHERE id=$1', [mine.id]))[0];
    assert.equal(purged.v, null); assert.equal(purged.d, null); assert.equal(purged.active, false);
  });

  await t.test('cuentas anteriores sin declaración (NULL) no se bloquean: entran como antes y la exportación muestra el campo vacío (D2)', async () => {
    const old = await mkUser('user');
    assert.equal((await http(old, 'GET', '/api/session')).status, 200);
    const { personalData } = require('../../utils/personalData'); const User = require('../../User');
    const data = await personalData(await User.findByPk(old.id), 'es'); assert.equal(data.profile.adultDeclarationVersion, null); assert.equal(data.profile.adultDeclaredAt, null);
  });
});
