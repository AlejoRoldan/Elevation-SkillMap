// Real Express app, HTTP and JWTs; persistence/crypto/provider boundaries are mocked.
// Never load .env files, connect to a database or call external providers in this suite.
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ADMIN_EMAILS = '';

function replaceModule(relativePath, exports) {
  const id = require.resolve(path.resolve(__dirname, '..', relativePath));
  require.cache[id] = { id, filename: id, loaded: true, exports };
}

const models = {};
for (const name of ['RouteConstraintsVersion', 'RouteChoice', 'RouteReviewRequest', 'CareerExperiment', 'CareerExperimentVersion', 'CareerPlanVersion', 'CareerExperimentReview', 'CareerReminder']) {
  models[name] = {};
  replaceModule(name + '.js', models[name]);
}
for (const name of [
  'User', 'ParticipantContext', 'ProfessionalProfile', 'ParticipantResume', 'message', 'MoodLog', 'SessionRating', 'ClinicalNote',
  'WellnessRecommendation', 'Exercise', 'ExerciseAudit', 'AdminAuditEntry', 'TherapistPersonOrdinal', 'TherapistOrdinalCounter', 'LegalRelease', 'LegalDocumentVersion', 'TherapistProfile', 'MatchingRequest', 'MatchingOption',
  'TherapySession', 'SessionNote', 'EthicManifest', 'PricingPlan',
  'PlanRequest', 'TherapistValidation', 'ProfessionalApplication', 'ProfessionalApplicationFile', 'LandingContent', 'RevokedToken', 'AuthRevocation', 'PasswordReset', 'Consent', 'ConsentEvent', 'ChatTurn', 'DiaryEntry', 'DerivedInvalidation', 'AiBudgetCounter', 'AiUsage', 'ExportRequest', 'DeletionRequest', 'CareerContextVersion', 'BridgeTransfer', 'Evidence', 'EvidenceVersion', 'SkillCatalog', 'SkillDefinition', 'SkillAssessment', 'RouteCatalog', 'RouteCatalogItem', 'AiJob', 'SkillCandidate', 'ContactEntry', 'ContactEntryAudit', 'PromptRule', 'Invitation', 'ReviewShare', 'ReviewerInvite', 'ProfessionalReview', 'PilotFeedback', 'ReviewObjection', 'ReviewResponse',
]) {
  models[name] = {};
  replaceModule(name + '.js', models[name]);
}

// ES-18: sesiones sin revocar por defecto; las pruebas de sesión sobrescriben estos dobles.
models.RevokedToken.findByPk = async () => null;
// ES-186 B: auditoría de administración; por defecto se acepta y se descarta (las pruebas de auditoría la sobrescriben).
models.AdminAuditEntry.create = async (values) => values;
// ES-186 C: el DELETE de cuentas que no son personas cuenta filas en los almacenes de personalData.CORE y desvincula la invitación aceptada; por defecto no hay nada.
for (const m of Object.values(models)) if (typeof m === "object" && !m.count) m.count = async () => 0;
models.Invitation.update = models.Invitation.update || (async () => [0]);
// ES-177: ordinal «Persona n» estable por profesional (doble en memoria: el número depende del orden de aparición).
{ const ordinals = []; models.TherapistPersonOrdinal.findAll = async ({ where }) => ordinals.filter(o => o.therapistId === where.therapistId && [].concat(where.personId).includes(o.personId));
  models.TherapistPersonOrdinal.max = async (field, { where }) => Math.max(0, ...ordinals.filter(o => o.therapistId === where.therapistId).map(o => o.ordinal));
  models.TherapistPersonOrdinal.create = async (values) => { ordinals.push({ ...values }); return values; }; }
models.RevokedToken.upsert = async () => {};
models.RevokedToken.destroy = async () => 0;
models.AuthRevocation.findByPk = async () => null;
models.AuthRevocation.upsert = async () => {};
models.AuthRevocation.advanceCut = async () => {}; // QA-419-3: el corte solo avanza (GREATEST en la base)
models.DeletionRequest.findOne = async () => null;
models.DeletionRequest.findAll = async () => []; // ES-101: el terapeuta consulta las eliminaciones aceptadas
models.User.findAll = async () => []; // ES-101: por defecto nadie está inactivo; las pruebas que listan usuarios lo sobrescriben

// ES-22: presupuesto de IA holgado por defecto y contadores en memoria; las pruebas de presupuesto lo sobrescriben.
process.env.AI_BUDGET_TOKENS_PER_USER = '1000000000';
process.env.AI_BUDGET_TOKENS_COHORT = '1000000000';
process.env.AI_BUDGET_PERIOD = 'month';
const defaultCounters = new Map();
models.AiBudgetCounter.findOne = async ({ where }) => defaultCounters.get(`${where.UserId}|${where.periodKey}`) ?? null;
models.AiBudgetCounter.create = async values => {
  const row = { ...values, async update(updates) { Object.assign(this, updates); return this; } };
  defaultCounters.set(`${values.UserId}|${values.periodKey}`, row);
  return row;
};
models.AiUsage.create = async values => ({ ...values, async update(updates) { Object.assign(this, updates); return this; } });
models.AiUsage.findAll = async () => [];
models.AiJob.update = async () => [0]; // ES-88: los ganchos de revocación y borrado invalidan jobs y candidatas (sin filas en los dobles)
models.SkillCandidate.update = async () => [0];
models.AiJob.findAll = async () => [];
models.CareerContextVersion.findAll = async () => []; // ES-25: el gancho de revocación de consent.js consulta las versiones activas
models.ProfessionalApplication.findAll = async () => []; models.ProfessionalApplication.findOne = async () => null; // ES-293: la purga minimiza la solicitud de profesional; por defecto no hay ninguna
models.EvidenceVersion.findAll = async () => []; // ES-27: el gancho de revocación de consent.js consulta las evidencias confirmadas
models.Evidence.findAll = async () => []; // ES-110: al borrar una hoja de vida se buscan los borradores derivados; sin base real no hay ninguno
// ES-169 (PR 2a): las opciones del emparejamiento salen de la base; por defecto, la semilla aprobada por Alejo (las pruebas de opciones la sobrescriben).
models.MatchingOption.findAll = async () => [['topic', 'anxiety', 'Estrés y carga', 'Stress and workload'], ['topic', 'relationships', 'Relaciones', 'Relationships'], ['topic', 'self-knowledge', 'Autoconocimiento', 'Self-knowledge'], ['topic', 'habits', 'Hábitos', 'Habits'], ['topic', 'other', 'Otro', 'Other'],
  ['style', 'reflective', 'Reflexivo', 'Reflective'], ['style', 'structured', 'Estructurado', 'Structured'], ['style', 'spiritual', 'Espiritual', 'Spiritual'], ['style', 'practical', 'Práctico', 'Practical'],
  ['language', 'es', 'Español', 'Spanish'], ['language', 'en', 'Inglés', 'English'], ['language', 'both', 'Ambos', 'Both']].map(([kind, key, label_es, label_en], i) => ({ id: i + 1, kind, key, label_es, label_en, position: i, active: true }));

const unexpected = async () => { throw new Error('Unexpected mocked provider call'); };
const transaction = { commit: async () => {}, rollback: async () => {} };
const database = {
  connectDB: async () => {},
  sequelize: { sync: async () => {}, transaction: async () => transaction, getDialect: () => 'mock' },
};
// ES-268: el TTL efectivo es el REAL de utils/storage (sin efectos al cargarlo); subir y firmar siguen siendo dobles que fallan si nadie los reemplaza.
const storage = { uploadFile: unexpected, getSignedUrl: unexpected, signedUrlTtlSeconds: require("../utils/storage").signedUrlTtlSeconds };
const anthropic = { messages: { create: unexpected } };
const promptVault = {
  PromptVault: {}, getActivePrompt: unexpected,
  proposePrompt: unexpected, approvePrompt: unexpected,
  rejectPrompt: unexpected, rollbackPrompt: unexpected, decryptPrompt: unexpected, // ES-191
};

replaceModule('database.js', database);
replaceModule('associations.js', () => {});
const realCrypto = require('../utils/crypto'); // ES-107: el cifrado de bytes es el real (lo que se prueba es el formato binario)
replaceModule('utils/crypto.js', { encriptar: value => value, encriptarV2: value => value, desencriptar: value => value, encriptarBuffer: realCrypto.encriptarBuffer, desencriptarBuffer: realCrypto.desencriptarBuffer, CABECERA_BINARIA: realCrypto.CABECERA_BINARIA });
replaceModule('utils/storage.js', storage);
replaceModule('utils/anthropic.js', anthropic);
replaceModule('promptVault.js', promptVault);
const dotenvId = require.resolve('dotenv');
require.cache[dotenvId] = { id: dotenvId, filename: dotenvId, loaded: true, exports: { config() {} } };

function record(values) {
  return Object.assign({}, values, {
    async update(updates) { Object.assign(this, updates); return this; },
    async save() { return this; },
    toJSON() { return { ...this }; },
  });
}

async function startApp(t) {
  // Import the production mounts, not a test reconstruction of the router tree.
  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  // ES-383: sin tiempo de espera de conexiones ociosas. Con la maquina cargada el cliente (fetch) reutiliza un socket que el servidor ya cerro a los 5 s y falla con ECONNRESET; el cierre final (closeAllConnections) limpia.
  server.keepAliveTimeout = 0;
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  return async function request(method, url, { role, id = 101, body, headers = {} } = {}) {
    if (role) headers = { ...headers, Authorization: 'Bearer ' + jwt.sign(
      { id, role, name: 'Synthetic actor' }, process.env.JWT_SECRET, { expiresIn: '1m', jwtid: randomBytes(8).toString('hex') },
    ) };
    const options = { method, headers };
    if (body !== undefined) {
      if (body instanceof FormData) options.body = body;
      else {
        options.headers = { ...headers, 'Content-Type': 'application/json' };
        options.body = JSON.stringify(body);
      }
    }
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, options);
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
  };
}

// ES-96: la persona autorizó compartir su seguimiento con CUALQUIER terapeuta (therapist_sharing, alcance therapist-<id>). Para pruebas de otras
// historias que ejercen las rutas del terapeuta; las pruebas de consentimiento (es-96, es-78) definen sus propios consentimientos.
function grantTherapistSharing() {
  const { Op } = require('sequelize');
  const granted = (UserId, scope) => ({ UserId, purpose: 'therapist_sharing', scope, status: 'granted', version: 1 });
  models.Consent.findOne = async ({ where }) => (where.purpose === 'therapist_sharing' && /^therapist-\d+$/.test(where.scope) ? granted(where.UserId, where.scope) : null);
  models.Consent.findAll = async ({ where }) => (where.purpose === 'therapist_sharing' ? [].concat(where.UserId?.[Op.in] ?? []).map((id) => granted(id, where.scope)) : []);
}

module.exports = { models, database, transaction, storage, anthropic, promptVault, record, startApp, grantTherapistSharing };
