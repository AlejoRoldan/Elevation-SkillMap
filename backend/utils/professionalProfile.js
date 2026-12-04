const { Transaction } = require('sequelize');
const Profile = require('../ProfessionalProfile');
const User = require('../User');
const { ownTransaction } = require('./skillMap').shared;
const { deletionPending } = require('./deletionGuard');
const { encriptarV2, desencriptar } = require('./crypto');
const { normalizeText } = require('./promptSafety');
const { profileSources } = require('./evidenceCapabilities');
const { KEY_RE } = require('./skillCatalog');

const maxClaims = 20;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validId = value => Number.isInteger(value) && value > 0 && value <= 2147483647;
const exact = (value, keys) => !!value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const empty = { version: 0, summary: '', claims: [] };
const key = ({ evidenceId, version, skillKey }) => `${evidenceId}:${version}:${skillKey}`;

class ProfileError extends Error {
  constructor(status, code, es, en) {
    super(`${es} / ${en}`);
    this.status = status;
    this.code = code;
  }
}
const bad = () => new ProfileError(400, 'invalid_input', 'Revisa los datos del perfil.', 'Check the profile details.');
const unavailable = () => new ProfileError(403, 'profile_forbidden', 'Tu perfil no está disponible.', 'Your profile is not available.');
const sourceUnavailable = () => new ProfileError(422, 'profile_source_unavailable', 'Elige una evidencia vigente para esta capacidad.', 'Choose current evidence for this skill.');
const conflict = () => new ProfileError(409, 'profile_conflict', 'Tu perfil cambió. Consulta la versión guardada.', 'Your profile changed. Check the saved version.');

function parseWrite(body) {
  if (!exact(body, ['expectedVersion', 'summary', 'claims']) || !Number.isInteger(body.expectedVersion)
    || body.expectedVersion < 0 || body.expectedVersion >= 2147483647 || typeof body.summary !== 'string'
    || body.summary.length > 500 || !Array.isArray(body.claims) || body.claims.length > maxClaims) throw bad();
  const ids = new Set();
  const claims = body.claims.map(claim => {
    if (!exact(claim, ['id', 'text', 'source']) || typeof claim.id !== 'string' || !uuid.test(claim.id)
      || ids.has(claim.id) || typeof claim.text !== 'string' || claim.text.length > 400
      || !normalizeText(claim.text) || !exact(claim.source, ['evidenceId', 'version', 'skillKey'])
      || !validId(claim.source.evidenceId) || !validId(claim.source.version)
      || typeof claim.source.skillKey !== 'string' || !KEY_RE.test(claim.source.skillKey)) throw bad();
    ids.add(claim.id);
    return { id: claim.id, text: normalizeText(claim.text), source: claim.source };
  });
  return { expectedVersion: body.expectedVersion, summary: normalizeText(body.summary), claims };
}

async function owner(userId, transaction, write) {
  const row = await User.findOne({
    where: { id: userId, active: true, role: 'user' }, attributes: ['id'], transaction,
    lock: write ? Transaction.LOCK.UPDATE : Transaction.LOCK.SHARE,
  });
  if (!row || await deletionPending(userId, transaction)) throw unavailable();
}

const dataOf = row => row ? { ...JSON.parse(desencriptar(row.content)), version: row.version } : empty;

function present(profile, epoch, sources) {
  const current = new Map(sources.map(source => [key(source), source]));
  return {
    version: profile.version, summary: profile.summary, sources,
    claims: profile.claims.map(({ id, text, source, epoch: linkedAt }) => ({
      id, text, source, evidence: linkedAt === epoch ? current.get(key(source)) ?? null : null,
    })),
  };
}

function read(userId) {
  return ownTransaction(async transaction => {
    await owner(userId, transaction, false);
    const row = await Profile.findOne({ where: { UserId: userId }, transaction });
    const { epoch, sources } = await profileSources(userId, transaction);
    return present(dataOf(row), epoch, sources);
  });
}

function save(userId, body) {
  const input = parseWrite(body);
  return ownTransaction(async transaction => {
    await owner(userId, transaction, true);
    let row = await Profile.findOne({ where: { UserId: userId }, transaction });
    const current = dataOf(row);
    if (current.version !== input.expectedVersion) throw conflict();
    const { epoch, sources } = await profileSources(userId, transaction, true);
    const live = new Set(sources.map(key));
    const previous = new Map(current.claims.map(claim => [claim.id, claim]));
    const claims = input.claims.map(claim => {
      const prior = previous.get(claim.id);
      const sameSource = prior && key(prior.source) === key(claim.source);
      if (sameSource && prior.text === claim.text) return prior;
      if (!live.has(key(claim.source)) || (sameSource && prior.epoch !== epoch)) throw sourceUnavailable();
      return { ...claim, epoch };
    });
    const content = { summary: input.summary, claims };
    if (input.summary === current.summary && JSON.stringify(claims) === JSON.stringify(current.claims)) return present(current, epoch, sources);
    const values = { version: current.version + 1, content: encriptarV2(JSON.stringify(content)) };
    if (row) await row.update(values, { transaction });
    else row = await Profile.create({ UserId: userId, ...values }, { transaction });
    return present({ ...content, version: row.version }, epoch, sources);
  });
}

module.exports = { ProfileError, read, save };
