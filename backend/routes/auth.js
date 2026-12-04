// backend/routes/auth.js
// POST /api/register
// POST /api/login
// Sin middleware — rutas públicas

const express   = require('express');
const router    = express.Router();
const bcrypt    = require('bcryptjs');
const { issueToken, currentSessionVersion } = require('../utils/sessions');
const rateLimit = require('express-rate-limit');
const { loginRateMax, registerRateMax } = require('../utils/loginRateLimit');
const { createHashGate, ServerBusyError } = require('../utils/hashGate');
const User      = require('../User');
const { deletionPending } = require('../utils/deletionGuard');
const { validateBody, nonempty } = require('../middlewares/validateBody');
const { isValidEmail, MAX_EMAIL } = require('../utils/emailGuard'); // ES-252/ES-259
const { passwordProblems, policy } = require('../utils/registrationPassword');
const terms = require('../utils/terms'); // ES-301
const adult = require('../utils/adult'); // ES-409
const { normalizeEmail, findUserByEmail } = require('../utils/emailNormalize'); // ES-306
const { isValidName } = require('../utils/invisibleText'); // ES-352

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ES-220: respuestas del login que no distinguen si el correo tiene cuenta (ver el bloque de /login).
const loginAttempts = require('../utils/loginAttempts');
const DECOY_HASH = bcrypt.hashSync('es220-señuelo-que-nunca-coincide', 10); // mismo costo (10) que los hashes reales: tiempo equivalente
const INVALID_CREDENTIALS = { error: 'Credenciales incorrectas.' };
// ES-220 (QA-220-01): el conteo de intentos fallidos de una cuenta real es ATÓMICO en la base. Con leer-sumar-escribir, cinco intentos simultáneos leían todos
// loginAttempts = 0 y ninguno bloqueaba, mientras el contador en memoria de un correo sin cuenta (síncrono) sí bloqueaba: otra vez un oráculo de existencia.
// Un solo UPDATE … RETURNING suma y decide el bloqueo con la fila bloqueada; el 3.er, 4.º y 5.º intento en paralelo reciben 423, igual que un correo inexistente.
// Semántica idéntica a la anterior (umbral 3, 15 min, la cuenta no se desbloquea hasta un acierto): el bloqueo solo se fija si no había uno vigente.
async function failRealAttempt(real) {
  const sequelize = User.sequelize;
  if (sequelize?.getDialect?.() === 'postgres') {
    const table = sequelize.getQueryInterface().queryGenerator.quoteTable(User.getTableName());
    const [rows] = await sequelize.query(
      `UPDATE ${table} SET "loginAttempts" = COALESCE("loginAttempts", 0) + 1,
         "lockedUntil" = CASE WHEN COALESCE("loginAttempts", 0) + 1 >= :max AND ("lockedUntil" IS NULL OR "lockedUntil" <= NOW()) THEN :until ELSE "lockedUntil" END
       WHERE "id" = :id RETURNING "loginAttempts", "lockedUntil"`,
      { replacements: { max: loginAttempts.MAX_ATTEMPTS, until: new Date(Date.now() + loginAttempts.LOCK_MS), id: real.id } },
    );
    const row = rows[0];
    if (!row) return { locked: false, until: null };
    const until = row.lockedUntil ? new Date(row.lockedUntil) : null;
    return row.loginAttempts >= loginAttempts.MAX_ATTEMPTS && until && until.getTime() > Date.now() ? { locked: true, until } : { locked: false, until: null };
  }
  // Sin Postgres (almacén simulado de las pruebas): leer-sumar-escribir como antes.
  const attemptsNow = (real.loginAttempts || 0) + 1;
  if (attemptsNow >= loginAttempts.MAX_ATTEMPTS) {
    const until = new Date(Date.now() + loginAttempts.LOCK_MS);
    await real.update({ loginAttempts: attemptsNow, lockedUntil: until });
    return { locked: true, until };
  }
  await real.update({ loginAttempts: attemptsNow });
  return { locked: false, until: null };
}
const lockedBody = (until) => {
  const minutes = Math.max(1, Math.ceil((until.getTime() - Date.now()) / 60000));
  return { error: `Cuenta bloqueada. Inténtalo de nuevo en ${minutes} minuto${minutes > 1 ? 's' : ''}.`, locked: true };
};

// ES-221: el registro también tiene límite por IP (contra el barrido de correos). El conteo incluye los 400 de «ya registrado»: son justo la sonda.
// ES-221 (E305-1): a lo sumo 2 hashes de registro a la vez (cola acotada de 20; la 23.ª simultánea recibe 503 server_busy): 30 registros simultáneos ya no dejan sin respuesta al resto del servidor.
const hashGate = createHashGate();
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: registerRateMax(), // por IP y hora: 30 (REGISTER_RATE_LIMIT_MAX solo se respeta fuera de producción, ver utils/loginRateLimit.js). El piloto (6 personas tras una misma red) queda muy por debajo.
  message: { error: 'Demasiados intentos. Inténtalo de nuevo más tarde. / Too many attempts. Try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: loginRateMax(), // por IP y minuto: 10 (LOGIN_RATE_LIMIT_MAX solo se respeta fuera de producción, ver utils/loginRateLimit.js)
  message: { error: 'Demasiados intentos. Inténtalo de nuevo en un minuto.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ES-324 (E305-2): el nombre del registro tiene tope (100 caracteres, el mismo de las invitaciones; la columna es varchar(255)) y no admite caracteres de control (NUL, saltos de línea…).
// Se cuenta en caracteres (puntos de código), no en bytes ni unidades UTF-16: acentos, ñ y emoji cuentan 1. NO se rechaza el formato Unicode (el ZWNJ de nombres persas es legítimo).
// ES-352: la regla vive en utils/invisibleText.js (tabla de decisión por campo): además de los controles se rechazan ZWSP, marcas y controles de dirección, U+2028/2029, BOM y «tags»;
// se PERMITEN ZWNJ/ZWJ y los selectores de variación (persa, emoji compuestos, escrituras índicas); exige al menos una letra, marca o número.
const validName = (name) => isValidName(name);

// POST /api/register
router.post('/register', registerLimiter, validateBody({ name: nonempty, email: nonempty, password: nonempty }), async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!validName(name)) return res.status(400).json({ code: 'invalid_name', error: 'Nombre inválido. / Invalid name.' }); // ES-324: antes un nombre largo daba 500
    // ES-252/ES-259: forma y longitud (≤ 254) del correo y sin caracteres de control/formato; antes de consultar la base (no enumera cuentas).
    // Los espacios a los lados siguen tolerándose (contrato de QA-57-03); el largo total, con ellos, también cabe en 254 para no desbordar la columna.
    if (email.length > MAX_EMAIL || !isValidEmail(email.replace(/^ +| +$/g, ''))) return res.status(400).json({ code: 'invalid_email', error: 'Correo inválido. / Invalid email.' });

    const missing = passwordProblems(password);
    if (missing.length) {
      return res.status(400).json({ code: 'password_policy', missing, error: `${policy.message.es} / ${policy.message.en}` });
    }

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Nombre, correo y contraseña son requeridos.' });
    }

    // ES-301: la aceptación del aviso/términos se valida ANTES de consultar la base (no revela si el correo existe) y la versión vigente es la del servidor.
    let accepted;
    try { accepted = terms.validate(req.body); }
    catch (error) {
      if (error instanceof terms.TermsError) return res.status(error.status).json({ code: error.code, error: error.message, ...(error.currentVersion ? { currentVersion: error.currentVersion } : {}) });
      throw error;
    }

    // ES-409: la declaración de 18 años o más se valida junto a la aceptación (antes de consultar la base o gastar el enlace); versión y fecha, del servidor.
    let adultDeclaration;
    try { adultDeclaration = adult.validate(req.body); }
    catch (error) {
      if (error instanceof adult.AdultError) return res.status(error.status).json({ code: error.code, error: error.message, ...(error.currentVersion ? { currentVersion: error.currentVersion } : {}) });
      throw error;
    }

    // ES-221: el hash se calcula SIEMPRE, antes de consultar el correo: «ya registrado» y «nuevo» cuestan lo mismo (antes el duplicado se saltaba bcrypt y respondía más rápido).
    const hashedPassword = await hashGate.run(() => bcrypt.hash(password, 10));

    // Verificar si el email ya existe en la BD
    // ES-306: el correo se compara sin importar mayúsculas ni espacios a los lados; «Ana@x.co» con «ana@x.co» ya registrado = duplicado.
    const existing = await findUserByEmail(User, email);

    // ES-221: una cuenta inactiva responde IGUAL que una activa (400, mismo cuerpo): el registro público no revela que existió una cuenta desactivada ni es prueba de propiedad.
    // «ya registrado» sigue siendo distinguible de «nuevo» (compromiso de UX hasta que haya correo de verificación, ES-12; decisión del 12-nov, opción A).
    if (existing) return res.status(400).json({ error: 'El correo ya está registrado.' });

    await User.create({ name: name.trim(), email: normalizeEmail(email), password: hashedPassword, role: 'user', ...(accepted ? { termsVersion: accepted.termsVersion, acceptedAt: accepted.acceptedAt } : {}), ...(adultDeclaration || {}) });
    res.status(201).json({ message: 'Usuario creado exitosamente. ¡Bienvenido a Elevation!' });

  } catch (error) {
    if (error instanceof ServerBusyError) return res.status(503).json({ code: error.code, error: error.message });
    // ES-301: dos registros simultáneos del mismo correo: gana uno; el otro choca con el índice único y es el MISMO caso que «ya registrado» (antes un 500).
    if (error && error.name === 'SequelizeUniqueConstraintError') return res.status(400).json({ error: 'El correo ya está registrado.' });
    console.error('Error en register.');
    res.status(500).json({ error: 'Error en el servidor al registrar.' });
  }
});

// POST /api/login
router.post('/login', loginLimiter, validateBody({ email: nonempty, password: nonempty }), async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await findUserByEmail(User, email); // ES-306: sin importar mayúsculas

    // ES-220: tres casos con la MISMA respuesta hacia fuera, para que el login no sea un oráculo de qué correos tienen cuenta:
    //  - correo inexistente  → se compara contra un hash señuelo (mismo costo de bcrypt) y se cuentan intentos en memoria con el umbral de una cuenta real;
    //  - cuenta inactiva     → se trata como inexistente mientras la contraseña no sea correcta (sin 403 «inactiva» antes de comprobarla);
    //  - cuenta bloqueada    → 423 con el mismo cuerpo que un correo inexistente bloqueado (que se bloquea igual tras 3 intentos).
    // Quien ya tiene la contraseña correcta de una cuenta inactiva sí recibe el aviso de cuenta inactiva (no aprende nada que no sepa).
    const real = user && user.active !== false ? user : null;
    const lockedUntilDate = real
      ? (real.lockedUntil && new Date() < new Date(real.lockedUntil) ? new Date(real.lockedUntil) : null)
      : loginAttempts.lockedUntil(email);
    if (lockedUntilDate) return res.status(423).json(lockedBody(lockedUntilDate));

    const validPassword = await bcrypt.compare(password, user ? user.password : DECOY_HASH);

    if (!user || !validPassword) {
      if (real) {
        const failure = await failRealAttempt(real);
        if (failure.locked) return res.status(423).json(lockedBody(failure.until));
      } else {
        const failure = loginAttempts.recordFailure(email);
        if (failure.locked) return res.status(423).json(lockedBody(failure.until));
      }
      await delay(200);
      return res.status(401).json(INVALID_CREDENTIALS);
    }

    // Contraseña correcta de una cuenta inactiva: una cuenta inactiva no inicia sesión ni se recupera por el registro público.
    if (!real) {
      return res.status(403).json({
        error: 'Cuenta inactiva. Contacta con soporte. / Inactive account. Contact support.',
        deactivated: true,
      });
    }

    await real.update({ loginAttempts: 0, lockedUntil: null });

    // A permanent tombstone also denies new sessions after administrative reactivation.
    if (await deletionPending(user.id)) return res.status(403).json({
      code: 'deletion_pending', error: 'La cuenta tiene una solicitud de eliminación. / The account has a deletion request.',
    });
    const token = issueToken(user, await currentSessionVersion(user.id)); // ES-366: la versión de sesión se lee de la base justo antes de firmar

    res.json({
      message: 'Inicio de sesión exitoso',
      token,
      name: user.name,
      role: user.role,
      onboardingCompleted: user.onboardingCompleted ?? false,
    });

  } catch (error) {
    console.error('Error en login.');
    res.status(500).json({ error: 'Error en el servidor.' });
  }
});

module.exports = router;
