// backend/utils/consent.js
// Consentimiento por propósito y revocación (ES-19, RF-02). La autorización se verifica AL ACCEDER, no al guardar.

const { Transaction } = require('sequelize');
const { sequelize } = require('../database');
const Consent = require('../Consent');
const ConsentEvent = require('../ConsentEvent');
const { deletionPending } = require('./deletionGuard');

// Lista cerrada de propósitos. `required`: no se puede revocar desde la API (solo con la eliminación de la cuenta, ES-23).
const PURPOSES = Object.freeze({
  necessary: { required: true },            // operación necesaria
  professional_bridge: { required: false }, // transferencia de exploración a carrera
  facilitator_sharing: { required: false }, // compartir con el facilitador
  research: { required: false },            // investigación (opcional)
  notifications: { required: false },       // notificaciones (opcional)
  // ES-96 (ES93-A3): compartir con SU terapeuta lo que la persona registra (ánimo, valoraciones, correo, notas de la ficha). Va ligado a un
  // terapeuta concreto por el alcance `therapist-<id>`: si cambia el terapeuta, el nuevo no hereda la autorización.
  therapist_sharing: { required: false },
  resume_ai_reading: { required: false },   // ES-109: leer mi hoja de vida con IA (retirarla borra mis hojas de vida)
  // ES-121: analizar con IA una fuente propia para proponer insights. Separados entre sí y de professional_bridge: analizar NO es compartir.
  insights_chat: { required: false },
  insights_diary: { required: false },
  insights_resume: { required: false },
  evidence_ai: { required: false }, // PIL-03: analizar exclusivamente la evidencia manual que la persona elija.
  // ES-175 (HU-P24): autorizar a UN revisor a ver material que la persona marcó y a que su revisión pueda ser objetada. Ligado al revisor por el alcance `reviewer-<id>`; separado de facilitator_sharing.
  professional_review: { required: false },
  // ES-173 (HU-P22): guardar MI opinión sobre el piloto (catálogo cerrado, sin texto libre). Separado de `research`: opinar no autoriza otros usos. Retirar la respuesta la BORRA; revocar el permiso no la borra pero impide enviar y sacarla en agregados.
  pilot_feedback: { required: false },
});
const SCOPES = Object.freeze(['default']); // ES-25 amplía el alcance por campos del puente
const THERAPIST_SCOPE = /^therapist-[1-9][0-9]{0,9}$/; // ES-96: el alcance de therapist_sharing es el terapeuta al que se autoriza
const therapistScope = (therapistId) => `therapist-${Number(therapistId)}`;
const REVIEWER_SCOPE = /^reviewer-[1-9][0-9]{0,9}$/; // ES-175: el alcance de professional_review es el revisor al que se autoriza
const reviewerScope = (reviewerId) => `reviewer-${Number(reviewerId)}`;
const isValidScope = (purpose, scope) => (purpose === 'therapist_sharing' ? THERAPIST_SCOPE.test(String(scope)) : purpose === 'professional_review' ? REVIEWER_SCOPE.test(String(scope)) : SCOPES.includes(scope));
const DEFAULT_SCOPE = 'default';
const STATUSES = Object.freeze(['granted', 'revoked']);
// Versión de política exigida por propósito: un «granted» con versión anterior deja de valer (hay que volver a consentir).
const REQUIRED_VERSION = Object.freeze({
  necessary: 1, professional_bridge: 1, facilitator_sharing: 1, research: 1, notifications: 1, therapist_sharing: 1, resume_ai_reading: 1, insights_chat: 1, insights_diary: 1, insights_resume: 1, evidence_ai: 1, professional_review: 1, pilot_feedback: 1,
});

class ConsentRequiredError extends Error {
  constructor(purpose) {
    super('Consentimiento requerido. / Consent required.');
    this.code = 'consent_required';
    this.purpose = purpose;
  }
}

const isPurpose = (value) => typeof value === 'string' && Object.hasOwn(PURPOSES, value);
const isEffective = (row, purpose) => Boolean(row) && row.status === 'granted' && row.version >= REQUIRED_VERSION[purpose];
const keyOf = (userId, purpose, scope) => ({ UserId: userId, purpose, scope });
const validOwner = (userId) => Number.isSafeInteger(Number(userId)) && Number(userId) > 0;

// Lectura simple (sin bloqueo): para decisiones que no abren una operación de varios pasos.
async function hasConsent(userId, purpose, scope = DEFAULT_SCOPE) {
  if (!validOwner(userId) || !isPurpose(purpose)) return false;
  if (await deletionPending(userId)) return false;
  const row = await Consent.findOne({ where: keyOf(Number(userId), purpose, scope) });
  return isEffective(row, purpose);
}

// ES-233: comprueba un permiso ADICIONAL dentro de una transacción ya abierta y con bloqueo compartido: una retirada concurrente espera a que la transacción termine,
// y ninguna operación que empiece después ve el permiso vigente. No lanza: devuelve si el permiso está vigente.
async function isGrantedIn(userId, purpose, transaction, scope = DEFAULT_SCOPE) {
  if (!validOwner(userId) || !isPurpose(purpose)) return false;
  if (await deletionPending(userId, transaction)) return false;
  const row = await Consent.findOne({ where: keyOf(Number(userId), purpose, scope), transaction, lock: Transaction.LOCK.SHARE });
  return isEffective(row, purpose);
}

// Ejecuta fn(transaction) con el consentimiento comprobado DENTRO de la transacción y con bloqueo compartido:
// una revocación concurrente espera a que termine la operación y ninguna operación nueva ve un consentimiento revocado (ADR-003).
async function withConsent(userId, purpose, fn, scope = DEFAULT_SCOPE) {
  if (!validOwner(userId) || !isPurpose(purpose)) throw new ConsentRequiredError(purpose);
  const transaction = await sequelize.transaction();
  let finished = false;
  try {
    const row = await Consent.findOne({
      where: keyOf(Number(userId), purpose, scope), transaction, lock: Transaction.LOCK.SHARE,
    });
    if (!isEffective(row, purpose) || await deletionPending(userId, transaction)) throw new ConsentRequiredError(purpose);
    const result = await fn(transaction);
    await transaction.commit();
    finished = true;
    return result;
  } catch (error) {
    if (!finished) await transaction.rollback().catch(() => {});
    throw error;
  }
}

// Registra una decisión. Idempotente: repetir el mismo estado con la versión vigente no crea un evento nuevo.
async function setConsent(userId, purpose, status, scope = DEFAULT_SCOPE) {
  for (let attempt = 1; ; attempt++) {
    const transaction = await sequelize.transaction();
    let finished = false;
    try {
      if (await deletionPending(userId, transaction)) throw new ConsentRequiredError(purpose);
      const where = keyOf(userId, purpose, scope);
      const current = await Consent.findOne({ where, transaction, lock: Transaction.LOCK.UPDATE });
      const version = REQUIRED_VERSION[purpose];
      if (current && current.status === status && current.version === version) {
        await transaction.commit();
        finished = true;
        return { row: current, changed: false };
      }
      const decidedAt = new Date();
      let row = current;
      if (current) await current.update({ status, version, decidedAt }, { transaction });
      else row = await Consent.create({ ...where, status, version, decidedAt }, { transaction });
      await ConsentEvent.create({ ...where, status, version, decidedAt }, { transaction });
      // ES-25: revocar el puente revoca, en la misma transacción, la versión de contexto que depende de él.
      if (purpose === 'professional_bridge' && status === 'revoked') await require('./careerContext').revokeForConsent(userId, transaction);
      // ES-27: revocar el puente deja de vigente, en la misma transacción, la evidencia confirmada que sale del chat.
      if (purpose === 'professional_bridge' && status === 'revoked') await require('./evidence').revokeForConsent(userId, transaction);
      // ES-109: retirar la lectura con IA borra de verdad todas las hojas de vida (y marca «para revisión» lo derivado), en la misma transacción.
      if (purpose === 'resume_ai_reading' && status === 'revoked') await require('./resumes').revokeForConsent(userId, transaction);
      // ES-229: retirar la lectura con IA de una fuente (chat, diario u hoja de vida) marca «para revisión» lo derivado de ella, en la misma transacción.
      if (status === 'revoked' && String(purpose).startsWith('insights_')) await require('./careerContext').markSourceRevoked(userId, purpose, transaction);
      // ES-296: lo mismo para la EVIDENCIA (ES-27) confirmada con origen del chat: retirar insights_chat la marca «para revisión» y deja de viajar al motor hasta que la persona la reconfirme.
      if (status === 'revoked' && String(purpose).startsWith('insights_')) await require('./evidence').markSourceRevoked(userId, purpose, transaction);
      if (purpose === 'evidence_ai' && status === 'revoked') await require('./evidenceCapabilities').revoke(userId, transaction);
      // ES-88: revocar el puente invalida, en la misma transacción, los jobs de análisis de IA y las candidatas de la persona (worker de ES-84).
      if (purpose === 'professional_bridge' && status === 'revoked') await require('./aiJobs').invalidateForUser(userId, 'consent_revoked', transaction);
      await transaction.commit();
      finished = true;
      return { row, changed: true };
    } catch (error) {
      if (!finished) await transaction.rollback().catch(() => {});
      // Dos primeras decisiones simultáneas: la otra gana el INSERT; se reintenta una vez sobre la fila ya creada.
      if (error && error.name === 'SequelizeUniqueConstraintError' && attempt === 1) continue;
      throw error;
    }
  }
}

// ES-175 (E262-4): concede un permiso DENTRO de la transacción del llamador (la autorización a un revisor y su ReviewShare van juntos o no van). Mismo registro que setConsent
// (fila + evento), sin ganchos porque solo se usa para `professional_review`. Puede lanzar SequelizeUniqueConstraintError si dos primeras decisiones coinciden: el llamador reintenta.
async function grantIn(userId, purpose, scope, transaction) {
  if (await deletionPending(userId, transaction)) throw new ConsentRequiredError(purpose);
  const where = keyOf(userId, purpose, scope);
  const version = REQUIRED_VERSION[purpose];
  const current = await Consent.findOne({ where, transaction, lock: Transaction.LOCK.UPDATE });
  if (current && current.status === 'granted' && current.version === version) return current;
  const decidedAt = new Date();
  let row = current;
  if (current) await current.update({ status: 'granted', version, decidedAt }, { transaction });
  else row = await Consent.create({ ...where, status: 'granted', version, decidedAt }, { transaction });
  await ConsentEvent.create({ ...where, status: 'granted', version, decidedAt }, { transaction });
  return row;
}

// ES-96: retira, dentro de la transacción del llamador, la autorización de compartir con UN terapeuta (desvincularse o ser reasignada). No crea nada si
// la persona nunca autorizó. Los errores se propagan: la desvinculación y el retiro ocurren juntos o no ocurren.
async function revokeTherapistSharing(userId, therapistId, transaction) {
  const where = keyOf(userId, 'therapist_sharing', therapistScope(therapistId));
  const row = await Consent.findOne({ where, transaction, lock: Transaction.LOCK.UPDATE });
  if (!row || row.status === 'revoked') return false;
  const decidedAt = new Date();
  await row.update({ status: 'revoked', decidedAt }, { transaction });
  await ConsentEvent.create({ ...where, status: 'revoked', version: row.version, decidedAt }, { transaction });
  return true;
}

// ES-23 only: the necessary purpose may be revoked when deleting the account.
// Uses the caller's transaction; exclusive row locks wait for in-flight withConsent consumers.
async function revokeForDeletion(userId, transaction) {
  const rows = await Consent.findAll({ where: { UserId: userId }, transaction, lock: Transaction.LOCK.UPDATE });
  for (const row of rows) {
    if (row.status === 'revoked') continue;
    const decidedAt = new Date();
    await row.update({ status: 'revoked', decidedAt }, { transaction });
    await ConsentEvent.create({
      UserId: userId, purpose: row.purpose, scope: row.scope, status: 'revoked', version: row.version, decidedAt,
    }, { transaction });
  }
}

// Estado por propósito para la persona (sin contenido privado).
async function listConsents(userId, { therapistId = null } = {}) {
  const rows = await Consent.findAll({ where: { UserId: userId, scope: DEFAULT_SCOPE } });
  const byPurpose = new Map(rows.map((row) => [row.purpose, row]));
  // ES-96: therapist_sharing se lee con el alcance del terapeuta actual; sin terapeuta no hay a quién autorizar (applicable: false).
  const therapistRow = therapistId ? await Consent.findOne({ where: keyOf(userId, 'therapist_sharing', therapistScope(therapistId)) }) : null;
  // ES-175: `professional_review` es por revisor (alcance reviewer-<id>) y se gestiona desde /api/me/review-shares; no es un interruptor global de esta lista.
  return Object.keys(PURPOSES).filter((purpose) => purpose !== 'professional_review').map((purpose) => {
    const sharing = purpose === 'therapist_sharing';
    const row = sharing ? therapistRow : byPurpose.get(purpose);
    let status = 'undecided';
    if (row) status = row.status === 'granted' && !isEffective(row, purpose) ? 'outdated' : row.status;
    return {
      purpose,
      required: PURPOSES[purpose].required,
      scope: sharing && therapistId ? therapistScope(therapistId) : DEFAULT_SCOPE,
      ...(sharing ? { applicable: Boolean(therapistId) } : {}),
      status,
      version: row ? row.version : null,
      requiredVersion: REQUIRED_VERSION[purpose],
      decidedAt: row ? row.decidedAt : null,
    };
  });
}

async function listHistory(userId, limit = 100) {
  const events = await ConsentEvent.findAll({ where: { UserId: userId }, order: [['id', 'DESC']], limit });
  return events.map((e) => ({
    purpose: e.purpose, scope: e.scope, status: e.status, version: e.version, decidedAt: e.decidedAt,
  }));
}

// Middleware para rutas donde alguien accede a datos de OTRA persona: ownerOf(req) devuelve el titular de los datos.
// Cierra en falla: si no se puede comprobar, 503; sin consentimiento vigente, 403.
const requireConsent = (purpose, ownerOf, scope = DEFAULT_SCOPE) => async (req, res, next) => {
  let allowed;
  try {
    allowed = await hasConsent(ownerOf(req), purpose, scope);
  } catch (error) {
    console.error('No se pudo verificar el consentimiento.');
    return res.status(503).json({ error: 'No se pudo verificar el consentimiento. Intenta de nuevo.' });
  }
  if (!allowed) {
    return res.status(403).json({ error: 'Consentimiento requerido. / Consent required.', code: 'consent_required', purpose });
  }
  next();
};

module.exports = {
  PURPOSES, SCOPES, STATUSES, DEFAULT_SCOPE, REQUIRED_VERSION, THERAPIST_SCOPE, therapistScope, REVIEWER_SCOPE, reviewerScope, isValidScope,
  ConsentRequiredError, isPurpose, isEffective,
  hasConsent, isGrantedIn, withConsent, setConsent, grantIn, listConsents, listHistory, requireConsent,
  revokeForDeletion, revokeTherapistSharing,
};
