'use strict';

const { Transaction } = require('sequelize');
const Evidence = require('../Evidence');
const EvidenceVersion = require('../EvidenceVersion');
const ConsentEvent = require('../ConsentEvent');
const consent = require('./consent');
const catalog = require('./skillCatalog');
const { encriptarV2, desencriptar } = require('./crypto');
const { fenceUntrusted, normalizeText, redactSecrets, stripInvisible } = require('./promptSafety');
const { detectRisk } = require('./safety');
const { containsContact } = require('./resumeSanitizer');
const { ProposalError, invalidOutput, askForJson, outputIsClean, numbersOf } = require('./aiProposals');
const proposalToken = require('./proposalToken');

const PURPOSE = 'evidence_ai';
const MAX_PROPOSALS = 5;
const MAX_ACCEPTED = 20;
const LANGUAGES = { es: 'Spanish', en: 'English' };
const isObjectWithKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value)
  && Object.keys(value).every(key => keys.includes(key));
const invalid = () => new ProposalError(400, 'invalid_input', 'Datos inválidos.', 'Invalid data.');
const stale = () => new ProposalError(409, 'evidence_capabilities_stale', 'La evidencia o la autorización cambió. Vuelve a cargar.', 'The evidence or permission changed. Reload and try again.');
const permission = () => new ProposalError(403, 'consent_required', 'Autoriza el análisis de la evidencia con IA.', 'Allow AI to analyze the evidence.', { purpose: PURPOSE });

function localeOf(locale = 'es') {
  if (typeof locale !== 'string' || !Object.hasOwn(LANGUAGES, locale)) throw invalid();
  return locale;
}

const validVersion = version => Number.isSafeInteger(version) && version >= 1;
const validQuote = quote => typeof quote === 'string' && quote.trim() === quote && quote.length >= 3 && quote.length <= 200;
const validRationale = text => typeof text === 'string' && text.length <= 400 && normalizeText(text).length > 0;
const eligible = row => row?.status === 'confirmed' && row.authoring === 'person' && !row.hasChatOrigin && !row.origins?.length;

function withGrant(userId, work) {
  return consent.withConsent(userId, PURPOSE, work).catch(error => {
    if (error instanceof consent.ConsentRequiredError) throw permission();
    throw error;
  });
}

async function grantId(userId, transaction) {
  const [event] = await ConsentEvent.findAll({
    where: { UserId: userId, purpose: PURPOSE, scope: consent.DEFAULT_SCOPE },
    attributes: ['id', 'status'], order: [['id', 'DESC']], limit: 1, transaction,
  });
  if (event?.status !== 'granted') throw permission();
  return event.id;
}

async function source(userId, id, version, transaction, lock = false) {
  const evidence = await Evidence.findOne({
    where: { id, UserId: userId, deletedAt: null }, transaction,
    ...(lock ? { lock: Transaction.LOCK.UPDATE } : {}),
  });
  if (!evidence) throw new ProposalError(404, 'evidence_not_found', 'Evidencia no encontrada.', 'Evidence not found.');
  if (version !== undefined && evidence.currentVersion !== version) throw stale();
  const row = await EvidenceVersion.findOne({
    where: { EvidenceId: id, UserId: userId, version: evidence.currentVersion }, transaction,
  });
  if (!eligible(row)) {
    throw new ProposalError(422, 'manual_evidence_required', 'Elige una evidencia manual confirmada.', 'Choose confirmed evidence you wrote yourself.');
  }
  return row;
}

// Solo hechos profesionales de la versión elegida. Se omiten metas, muestras, enlaces y datos de contacto o secretos detectados.
function excerpts(row) {
  const data = JSON.parse(desencriptar(row.payload));
  return [data.situation, data.responsibility?.text, ...(data.actions ?? []).map(action => action.text),
    data.delivered?.text, data.observedEffect?.known ? data.observedEffect.claim.text : null]
    .filter(value => typeof value === 'string' && value.trim() && value === stripInvisible(value)
      && value === redactSecrets(value) && !containsContact(value) && !detectRisk(value).level);
}

const binding = (id, version, event, skillKey, quote) => [id, version, event, skillKey, quote];
const decisionsOf = row => row.capabilityDecisions ? JSON.parse(desencriptar(row.capabilityDecisions)) : [];
const present = ({ skillKey, labels, quote, rationale }, locale) => ({ skillKey, label: labels[locale], quote, rationale });

async function publishedCatalog(transaction) {
  const published = await catalog.getPublished(transaction);
  if (!published?.skills.size) throw new ProposalError(503, 'catalog_unavailable', 'El catálogo aún no está disponible.', 'The catalog is not available yet.');
  return published;
}

function proposalsFrom(output, skills, texts) {
  if (!Array.isArray(output) || output.length > MAX_PROPOSALS) throw invalidOutput();
  const sourceNumbers = numbersOf(texts.join('\n'));
  const unique = new Map();
  for (const item of output) {
    if (!isObjectWithKeys(item, ['skillKey', 'quote', 'rationale']) || !skills.has(item.skillKey) || unique.has(item.skillKey)
      || !validQuote(item.quote) || !texts.some(text => text.includes(item.quote)) || !validRationale(item.rationale)) continue;
    const rationale = normalizeText(item.rationale);
    if (containsContact(rationale) || rationale !== redactSecrets(rationale) || !outputIsClean([rationale], texts.join('\n'))
      || [...numbersOf(rationale)].some(number => !sourceNumbers.has(number))) continue;
    unique.set(item.skillKey, { ...item, rationale });
  }
  return [...unique.values()];
}

async function list(userId, id, rawLocale) {
  const locale = localeOf(rawLocale);
  const row = await source(userId, id);
  try {
    return await withGrant(userId, async transaction => {
      const latest = await source(userId, id, row.version, transaction, true);
      return { version: latest.version, consent: true, accepted: decisionsOf(latest).map(item => present(item, locale)) };
    });
  } catch (error) {
    if (error.code === 'consent_required') return { version: row.version, consent: false, accepted: [] };
    throw error;
  }
}

async function propose(userId, id, body) {
  if (!isObjectWithKeys(body, ['version', 'locale']) || !validVersion(body.version)) throw invalid();
  const { version } = body;
  const locale = localeOf(body.locale);
  await source(userId, id, version); // Verificar titular incluso si falta consentimiento.
  const initial = await withGrant(userId, async transaction => {
    const event = await grantId(userId, transaction);
    const row = await source(userId, id, version, transaction);
    return { event, texts: excerpts(row), accepted: new Set(decisionsOf(row).map(item => item.skillKey)) };
  });
  if (!initial.texts.length) return { version, proposals: [] };

  const { skills } = await publishedCatalog();
  const options = [...skills.values()].filter(skill => !initial.accepted.has(skill.skillKey))
    .map(skill => ({ skillKey: skill.skillKey, label: skill.labels[locale] }));
  if (!options.length) return { version, proposals: [] };

  const { block } = fenceUntrusted('excerpts from the selected evidence', JSON.stringify(initial.texts));
  const prompt = `Suggest up to ${MAX_PROPOSALS} professional capabilities using ONLY this catalog: ${JSON.stringify(options)}.
For each suggestion, give a short verbatim quote from one excerpt and explain in ${LANGUAGES[locale]} how it supports the capability.
Never invent facts, numbers, levels, certifications or performance ratings. Return [] if there is insufficient evidence.
Return only a JSON array of objects with skillKey, quote (up to 200 characters) and rationale (up to 400 characters).
${block}`;
  const output = await askForJson({
    userId, kind: 'evidence_capability', prompt, maxTokens: 1400,
    // El presupuesto ya se reservó. Este bloqueo se mantiene solo durante la llamada acotada al proveedor.
    runProvider: send => withGrant(userId, async transaction => {
      if (await grantId(userId, transaction) !== initial.event) throw stale();
      await source(userId, id, version, transaction);
      return send();
    }),
  });

  const selectedSkills = new Map(options.map(option => [option.skillKey, option.label]));
  return withGrant(userId, async transaction => {
    if (await grantId(userId, transaction) !== initial.event) throw stale();
    const row = await source(userId, id, version, transaction, true);
    const accepted = new Set(decisionsOf(row).map(item => item.skillKey));
    const proposals = proposalsFrom(output, selectedSkills, initial.texts)
      .filter(item => !accepted.has(item.skillKey))
      .map(item => ({
        ...item, label: selectedSkills.get(item.skillKey),
        token: proposalToken.sign(PURPOSE, userId, binding(id, version, initial.event, item.skillKey, item.quote)).token,
      }));
    return { version, proposals };
  });
}

async function accept(userId, id, body, rawLocale) {
  if (!isObjectWithKeys(body, ['version', 'skillKey', 'quote', 'token', 'rationale']) || !validVersion(body.version)
    || typeof body.skillKey !== 'string' || !catalog.KEY_RE.test(body.skillKey) || !validQuote(body.quote)
    || typeof body.token !== 'string' || body.token.length > 100 || !validRationale(body.rationale)) throw invalid();
  const locale = localeOf(rawLocale);
  const { version, skillKey, quote, token } = body;
  const rationale = normalizeText(body.rationale);
  await source(userId, id, version);
  return withGrant(userId, async transaction => {
    const event = await grantId(userId, transaction);
    const verdict = proposalToken.check(PURPOSE, userId, token, binding(id, version, event, skillKey, quote));
    if (verdict !== 'ok') throw stale();
    const row = await source(userId, id, version, transaction, true);
    const accepted = decisionsOf(row);
    const prior = accepted.find(item => item.skillKey === skillKey);
    if (prior) {
      if (prior.quote !== quote || prior.rationale !== rationale) throw stale();
      return { version, accepted: accepted.map(item => present(item, locale)) };
    }
    const { skills } = await publishedCatalog(transaction);
    const skill = skills.get(skillKey);
    if (!skill || !excerpts(row).some(text => text.includes(quote))) throw stale();
    if (accepted.length >= MAX_ACCEPTED) throw new ProposalError(422, 'capability_limit', 'Alcanzaste el límite de capacidades de esta evidencia.', 'You reached the capability limit for this evidence.');
    accepted.push({ skillKey, labels: skill.labels, quote, rationale });
    await row.update({ capabilityDecisions: encriptarV2(JSON.stringify(accepted)) }, { transaction });
    return { version, accepted: accepted.map(item => present(item, locale)) };
  });
}

async function revoke(userId, transaction) {
  const rows = await EvidenceVersion.findAll({ where: { UserId: userId }, attributes: ['id', 'capabilityDecisions'], transaction });
  for (const row of rows) {
    if (row.capabilityDecisions) await row.update({ capabilityDecisions: null }, { transaction });
  }
}

// El perfil nunca guarda citas ni etiquetas copiadas. Resuelve solo decisiones vigentes de la persona.
async function profileSources(userId, transaction, lock = false) {
  if (!await consent.isGrantedIn(userId, PURPOSE, transaction)) return { epoch: null, sources: [] };
  const epoch = await grantId(userId, transaction);
  const rows = (await EvidenceVersion.findAll({ where: { UserId: userId, status: 'confirmed' }, transaction }))
    .filter(row => row.capabilityDecisions && eligible(row));
  if (!rows.length) return { epoch, sources: [] };
  const live = await Evidence.findAll({
    where: { UserId: userId, deletedAt: null, id: [...new Set(rows.map(row => row.EvidenceId))] },
    attributes: ['id', 'currentVersion'], order: [['id', 'ASC']], transaction,
    ...(lock ? { lock: Transaction.LOCK.SHARE } : {}),
  });
  const versions = new Map(live.map(evidence => [evidence.id, evidence.currentVersion]));
  const sources = rows.filter(row => versions.get(row.EvidenceId) === row.version).flatMap(row => {
    const title = JSON.parse(desencriptar(row.payload)).title;
    return decisionsOf(row).map(item => ({
      evidenceId: row.EvidenceId, version: row.version, skillKey: item.skillKey,
      title, labels: item.labels, quote: item.quote,
    }));
  });
  return { epoch, sources };
}

module.exports = { list, propose, accept, revoke, profileSources };
