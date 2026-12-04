// backend/server.js
require('dotenv').config();
require('./config/jwt'); // Fail before database initialization or opening a port.
const express = require('express');
const cors    = require('cors');
const path    = require('path');
const helmet  = require('helmet');

const { connectDB, sequelize } = require('./database');
const setupAssociations        = require('./associations');
const syncOptions              = require('./utils/syncOptions');
const { syncDisabled, syncDisabledWarning } = syncOptions;
const { mountFrontend }        = require('./utils/frontendStatic');

const {
  verificarToken,
  verificarAdmin,
  verificarSuperAdmin,
  verificarEditorManifiesto,
  verificarTerapeuta,
} = require('./middlewares/auth');

const app = express();
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      // Existing React styles and Google Fonts; scripts remain same-origin only.
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https://images.unsplash.com'],
      connectSrc: ["'self'"],
      frameSrc: ["'self'", 'https://*.daily.co'],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  xFrameOptions: { action: 'deny' },
  referrerPolicy: { policy: 'no-referrer' },
}));

// Detrás de un proxy (Railway) define TRUST_PROXY_HOPS=1; por defecto no se confía en X-Forwarded-For (evita falsear la IP del rate limit)
app.set('trust proxy', parseInt(process.env.TRUST_PROXY_HOPS, 10) || false);

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  optionsSuccessStatus: 200,
}));
app.use(express.json());
// ES-14: parser failures must not echo submitted personal context or log its body.
app.use('/api/user/context', (error, req, res, next) => {
  if (['entity.parse.failed', 'entity.too.large'].includes(error.type)) {
    return res.status(error.status === 413 ? 413 : 400).json({ error: 'invalid_request' });
  }
  next(error);
});
// Malformed JSON is rejected without Express logging the submitted private body.
app.use((error, req, res, next) => {
  if (!['entity.parse.failed', 'entity.too.large'].includes(error.type)) return next(error);
  res.set('Cache-Control', 'no-store');
  res.status(error.type === 'entity.too.large' ? 413 : 400).json({
    code: 'invalid_input', error: 'Datos inválidos. / Invalid data.',
  });
});

// Salud para el healthcheck de Railway (sin base de datos ni auth)
// commit: SHA corto del despliegue (lo inyecta Railway); permite comprobar qué versión corre tras un despliegue o una reversión
app.get('/api/health', (req, res) => {
  const commit = (process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 7);
  res.json(commit ? { status: 'ok', commit } : { status: 'ok' });
});

// ── Base de datos ─────────────────────────────────────────────────────────────
connectDB().then(() => {
  setupAssociations(sequelize);
  const syncWarning = syncDisabledWarning();
  if (syncWarning) console.warn('⚠️ ' + syncWarning);
  if (syncDisabled()) {
    // ES-115 (ES-59, fase 2): el esquema lo gestionan solo las migraciones (se aplican antes del despliegue).
    console.log('ℹ️ DB_SYNC_DISABLED=true: no se llama a sync(); el esquema lo gestionan las migraciones.');
    return;
  }
  // `alter` solo con DB_SYNC_ALTER=true; por defecto solo crea las tablas que falten (migraciones: ES-59)
  sequelize.sync(syncOptions())
    .then(() => console.log('✅ Tablas sincronizadas en PostgreSQL.'))
    .catch(err => console.error('❌ Error sincronizando tablas:', err));
});

// ES-137: ninguna respuesta de la API con datos de la persona se guarda en caché de navegador ni de proxy compartido.
// Quedan fuera solo estas lecturas públicas, por ruta exacta (QA-137-01: GET /pricing/all y /manifest/manifest exigen sesión y sí llevan no-store); las rutas pueden fijar su propio valor.
const PUBLIC_CACHEABLE = /^\/(landing-content|plans|pricing|manifest\/active|legal\/(?:current|[a-z_]+))\/?$/; // ES-336: documentos legales publicados (lectura pública)
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' && PUBLIC_CACHEABLE.test(req.path)) return next();
  res.set('Cache-Control', 'no-store');
  res.vary('Authorization');
  next();
});

// ── Rutas públicas ────────────────────────────────────────────────────────────
app.use('/api',                 require('./routes/auth'));
app.use('/api',                 require('./routes/passwordReset'));         // ES-132 — recuperación de contraseña
app.use('/api/contact-entries',  require('./routes/contactEntries').publicRouter); // ES-193 — datos de contacto y ayuda (sin sesión)
app.use('/api/admin/contact-entries', verificarAdmin, require('./routes/contactEntries').adminRouter); // ES-193 — administración lee; superadmin edita
app.use('/api/admin/exercises', verificarAdmin, require('./routes/exercises').adminRouter); // ES-194 — ejercicios: solo superadmin (dentro del router)
app.use('/api/exercises', verificarToken, require('./routes/exercises').readRouter); // ES-194 — la persona lee SOLO los publicados
app.use('/api/invitations',      require('./routes/invitations').publicRouter); // ES-192 — la persona invitada elige su contraseña (sin sesión)
app.use('/api/admin/invitations', verificarAdmin, require('./routes/invitations').adminRouter); // ES-192 — invitar por enlace (administración)
app.use('/api/landing-content', require('./routes/landingContent'));
app.use('/api/legal',           require('./routes/legal'));                  // ES-336 (F1) — documentos legales publicados (lectura pública; sin editor aún)
app.use('/api/professional-applications', require('./routes/professionalApplications').publicRouter); // ES-95 — solicitud pública de profesionales
app.use('/api/pricing',         require('./routes/pricing'));
app.use('/api/plans',           require('./routes/plans'));           // HU-077 — lista pública de planes

// Manifest active version — consumed internally by chat.js (no auth required)
app.use('/api/manifest',        require('./routes/board'));

// ── Rutas usuario ─────────────────────────────────────────────────────────────
// Before blanket /api authentication: deletion retries have a narrowly scoped session policy.
app.use('/api', require('./routes/dataRights'));
app.use('/api',                 verificarToken, require('./routes/chat'));
app.use('/api',                 verificarToken, require('./routes/session'));        // ES-18 — logout y logout-all
app.use('/api/consents',        verificarToken, require('./routes/consents'));       // ES-19 — consentimiento por propósito
app.use('/api/career-context',  verificarToken, require('./routes/careerContext'));  // ES-25 — puente profesional
app.use('/api/skill-map',       verificarToken, require('./routes/skillMap'));       // ES-29 — Skill Map
app.use('/api/skill-analysis',  verificarToken, require('./routes/skillAnalysis'));  // ES-89 — análisis de IA del contexto profesional (worker)
app.use('/api/evidence',        verificarToken, require('./routes/evidence'));       // ES-27 — evidencia profesional
app.use('/api/me',              verificarToken, require('./routes/professionalReviews')); // ES-175 — revisiones recibidas, objeción y autorización (la persona)
app.use('/api/me',              verificarToken, require('./routes/pilotFeedback').person); // ES-173 — «Mi opinión» del piloto (la persona: leer, guardar, retirar)
app.use('/api/reviewer',        verificarTerapeuta, require('./routes/reviewer'));        // ES-175 — lado mínimo del revisor (rol therapist)
app.use('/api/insights',        verificarToken, require('./routes/insights'));       // ES-121 — insights de El Puente (propuestas de la IA)
app.use('/api/route-catalog',    verificarToken, require('./routes/routeCatalog'));   // ES-31 — catálogo de rutas (lectura)
app.use('/api/routes',          verificarToken, require('./routes/routes'));         // ES-32 — rutas de la propia persona
app.use('/api/experiments',      verificarToken, require('./routes/careerPlan').experiments); // ES-33 — recursos propios
app.use('/api/career-plan',      verificarToken, require('./routes/careerPlan').plans);
app.use('/api/diary',           verificarToken, require('./routes/diary'));          // ES-20 — diario privado
app.use('/api/ai/usage',         verificarToken, require('./routes/aiUsage').owner);   // ES-22 — presupuesto de IA de la persona
app.use('/api/superadmin/ai-usage', verificarSuperAdmin, require('./routes/aiUsage').admin); // ES-22 — resumen agregado
app.use('/api/superadmin/audit', verificarSuperAdmin, require('./routes/adminAudit')); // ES-186 B — auditoría de acciones de administración (solo lectura)
app.use('/api/mood',            verificarToken, require('./routes/mood'));
app.use('/api',                 verificarToken, require('./routes/ratings'));
app.use('/api/recommendations', verificarToken, require('./routes/recommendations'));
app.use('/api/user/context',   verificarToken, require('./routes/participantContext')); // ES-14 — owner-only context
app.use('/api/user/professional-profile', verificarToken, require('./routes/professionalProfile')); // PIL-04 — perfil privado
app.use('/api/user/resumes',   verificarToken, require('./routes/resumes'));            // ES-109 — hoja de vida (PDF): análisis con IA e histórico cifrado
app.use('/api/user/resume-skills', verificarToken, require('./routes/resumeSkills'));      // ES-110 — habilidades de la hoja de vida → Mis evidencias
app.use('/api/user',            verificarToken, require('./routes/progress'));
app.use('/api/user/plan',       verificarToken, require('./routes/plans'));          // HU-077 — plan del usuario
app.use('/api/plan-requests',   verificarToken, require('./routes/planRequests'));   // HU-077 — solicitudes usuario
app.use('/api/matching',        verificarToken, require('./routes/matching'));
app.use('/api/sessions',        verificarToken, require('./routes/sessions'));
app.use('/api/therapist/validation', verificarToken, require('./routes/validation'));
app.use('/api/therapist',       verificarTerapeuta, require('./routes/therapistRoutes'));

// ── Rutas admin ───────────────────────────────────────────────────────────────
app.use('/api/admin/skill-catalog', verificarAdmin, require('./routes/skillCatalog')); // ES-29 — catálogo de habilidades (backoffice)
app.use('/api/admin/route-catalog', verificarAdmin, require('./routes/routeCatalogAdmin')); // ES-31 — catálogo de rutas (backoffice)
app.use('/api/admin/usuarios',      verificarAdmin, require('./routes/adminUsers'));
app.use('/api/admin/professional-applications', verificarAdmin, require('./routes/professionalApplications').adminRouter); // ES-95 — solicitudes (backoffice)
app.use('/api/admin/pilot-metrics', verificarAdmin, require('./routes/pilotFeedback').admin); // ES-173 — agregados de la opinión (≥ 5 personas; nunca individuales)
app.use('/api/admin/metrics',       verificarAdmin, require('./routes/adminMetrics'));
app.use('/api/admin/matching',      verificarAdmin, require('./routes/matching'));
app.use('/api/admin/pricing',       verificarAdmin, require('./routes/pricing'));
app.use('/api/admin/plan-requests', verificarAdmin, require('./routes/planRequests')); // HU-077 — solicitudes admin

// adminPrompts maneja tanto rutas /admin como /superadmin internamente
const adminPromptsRouter = require('./routes/adminPrompts');
app.use('/api/admin',      verificarAdmin,      adminPromptsRouter);
app.use('/api/superadmin', verificarSuperAdmin, adminPromptsRouter);

// ── Rutas board (Ethics Board) ────────────────────────────────────────────────
app.use('/api/board',      verificarEditorManifiesto, require('./routes/board')); // ES-207: edición del manifiesto = admin + superadmin
app.use('/api/junta',      verificarSuperAdmin, require('./routes/validation'));

// QA-SMK-01: una ruta /api/* que ninguna ruta atendió responde 404 JSON. Sin esto, con sesión caía en el comodín de la SPA y devolvía el
// HTML de index.html con 200, que un cliente de la API (o una prueba de humo) toma por una respuesta válida.
app.use('/api', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(404).json({ code: 'not_found', error: 'Ruta no encontrada. / Route not found.' });
});
// ES-280: errores de /api sin tratamiento propio (p. ej. un porcentaje mal formado en la URL): JSON fijo, sin traza ni texto interno.
app.use('/api', require('./middlewares/apiErrors').apiErrors);

// ── Frontend estático ─────────────────────────────────────────────────────────
mountFrontend(app, path.join(__dirname, '../frontend/dist'));

// ── Servidor ──────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 8080;
// En Vercel (api/index.js) la app se exporta sin escuchar; el puerto solo se abre con `node server.js`.
if (require.main === module) {
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Elevation está en el aire en el puerto ${PORT}`);
  });

  server.keepAliveTimeout = 65000;
  server.headersTimeout   = 66000;
}

module.exports = app;
