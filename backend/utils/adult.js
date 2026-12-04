// ES-409 · Declaración de mayoría de edad (el piloto es solo para mayores de 18 años) en el registro y al aceptar una invitación.
// Es una DECLARACIÓN de la persona: no se verifica la identidad y no se pide fecha de nacimiento (minimización de datos).
// Como en ES-301, la versión vigente sale de ESTA constante y la fecha la pone el SERVIDOR; el cliente solo declara qué versión vio.
// DEBE ser igual a frontend/src/legal/version.ts cuando exista la casilla. Un cambio de fondo del texto de la declaración sube la versión en AMBOS lados.
const ADULT = Object.freeze({ version: '2026-11-v1', required: true });

class AdultError extends Error {
  constructor(code, es, en, extra = {}) { super(`${es} / ${en}`); this.status = 400; this.code = code; Object.assign(this, extra); }
}

const VERSION_SHAPE = /^[A-Za-z0-9._-]{1,32}$/;
const current = () => ADULT; // las pruebas lo sustituyen; el código de la aplicación lo llama SIEMPRE a través del módulo
const MISSING_ES = 'Para crear tu cuenta debes declarar que tienes 18 años o más.';
const MISSING_EN = 'To create your account you need to declare that you are 18 or older.';

// Devuelve null (sin declaración que guardar) o { adultDeclarationVersion, adultDeclaredAt }. Lo que el cliente mande como fecha se ignora.
function validate(body) {
  const config = module.exports.current();
  const hasDeclaration = Object.hasOwn(body, 'declaredAdult') || Object.hasOwn(body, 'adultDeclarationVersion');
  const enforced = config.required === true && typeof config.version === 'string' && config.version !== '';
  if (!hasDeclaration) {
    if (enforced) throw new AdultError('adult_required', MISSING_ES, MISSING_EN, { currentVersion: config.version });
    return null;
  }
  if (body.declaredAdult !== true) throw new AdultError('adult_not_declared', MISSING_ES, MISSING_EN);
  if (typeof body.adultDeclarationVersion !== 'string' || !VERSION_SHAPE.test(body.adultDeclarationVersion)) throw new AdultError('adult_version_invalid', 'Falta la versión de la declaración de edad o es inválida.', 'The age declaration version is missing or invalid.');
  if (typeof config.version !== 'string' || config.version === '') throw new AdultError('adult_not_available', 'Aún no hay una declaración de edad vigente.', 'There is no current age declaration yet.');
  if (body.adultDeclarationVersion !== config.version) throw new AdultError('adult_version_mismatch', 'La declaración de edad cambió. Recarga la página y vuelve a marcarla.', 'The age declaration changed. Reload the page and tick it again.', { currentVersion: config.version });
  return { adultDeclarationVersion: config.version, adultDeclaredAt: new Date() };
}

module.exports = { ADULT, AdultError, validate, current };
