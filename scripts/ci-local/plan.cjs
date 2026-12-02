// ES-416 · Convierte .github/workflows/ci.yml en un plan ejecutable en local. Función pura (sin red ni disco).
// Los pasos NO se copian aquí: se ejecuta el texto de cada `run` tal como está en el archivo. Todo lo que este módulo no sabe reproducir
// (una clave nueva, otra acción, otro servicio, una expresión ${{ }}) lanza PlanError: el comando se detiene en vez de saltárselo.
const { createHash } = require('node:crypto');

class PlanError extends Error {}
const fail = (message) => { throw new PlanError(`ci.yml: ${message}. Actualiza scripts/ci-local antes de usar el resultado.`); };
const onlyKeys = (object, allowed, where) => { for (const key of Object.keys(object || {})) if (!allowed.includes(key)) fail(`${where} usa «${key}», que el CI local no sabe reproducir`); };
const fingerprint = (step) => createHash('sha256').update(JSON.stringify([step.run, step.env || null])).digest('hex').slice(0, 16);

// Pasos que en Windows no pueden ser iguales. Cada uno queda atado a la huella del texto original: si ci.yml cambia ese paso, esto deja de valer.
const OVERRIDES = {
  'Instalar Chromium y dependencias del sistema': {
    fingerprint: '1e5fb83d213fc881',
    run: 'cd "$RUNNER_TEMP/guard"\nnpx playwright install chromium\n',
    reason: 'No se instalan las dependencias del sistema (`--with-deps` / `install-deps` son paquetes de Linux); solo se instala Chromium. La rama que depende de la caché de GitHub tampoco existe en local.',
  },
};

// Acciones `uses` conocidas y qué hace el CI local en su lugar.
const ACTIONS = {
  'actions/checkout@v4': { allowedWith: [], note: 'checkout limpio: worktree nuevo del árbol fusionado' },
  'actions/setup-node@v4': { allowedWith: ['node-version', 'cache', 'cache-dependency-path'], note: 'se usa el Node indicado y se comprueba su versión mayor; sin caché de GitHub' },
  'actions/cache@v4': { allowedWith: ['path', 'key'], note: 'NO APLICA: la caché de GitHub no existe en local', skipped: true },
};

// Pasos que necesitan el registro de paquetes: corren sin el bloqueo de red de los procesos Node.
const NEEDS_REGISTRY = /(^|[\s;&|])npm (ci|install|audit|init)\b|audit-gate\.cjs|playwright install/;

function planStep(raw, index, jobName) {
  const where = `el paso ${index + 1} del job ${jobName}`;
  onlyKeys(raw, ['uses', 'with', 'run', 'name', 'env', 'continue-on-error', 'if', 'id'], where);
  if (raw.if !== undefined && String(raw.if).trim() !== 'always()') fail(`${where} tiene una condición «${raw.if}»`);
  if (raw['continue-on-error'] !== undefined && typeof raw['continue-on-error'] !== 'boolean') fail(`${where} tiene continue-on-error no booleano`);
  const base = { index: index + 1, name: raw.name || null, continueOnError: raw['continue-on-error'] === true, always: raw.if !== undefined };
  if (raw.uses !== undefined) {
    const action = ACTIONS[raw.uses] || fail(`${where} usa la acción «${raw.uses}»`);
    onlyKeys(raw.with, action.allowedWith, where);
    return { ...base, kind: 'uses', uses: raw.uses, with: raw.with || {}, note: action.note, skipped: action.skipped === true };
  }
  if (typeof raw.run !== 'string') fail(`${where} no tiene ni run ni uses`);
  const override = raw.name && Object.hasOwn(OVERRIDES, raw.name) ? OVERRIDES[raw.name] : null;
  if (override) {
    if (fingerprint(raw) !== override.fingerprint) fail(`el paso «${raw.name}» cambió (huella ${fingerprint(raw)}) y tiene una adaptación para Windows`);
    return { ...base, kind: 'adapted', run: override.run, original: raw.run, env: {}, reason: override.reason, needsRegistry: true };
  }
  const env = Object.fromEntries(Object.entries(raw.env || {}).map(([key, value]) => [key, String(value)]));
  if (/\$\{\{/.test(raw.run) || Object.values(env).some((value) => /\$\{\{/.test(value))) fail(`${where} usa una expresión \${{ }}`);
  return { ...base, kind: 'run', run: raw.run, env, needsRegistry: NEEDS_REGISTRY.test(raw.run) };
}

function planService(services, jobName) {
  if (!services) return null;
  onlyKeys(services, ['postgres'], `services del job ${jobName}`);
  const pg = services.postgres;
  onlyKeys(pg, ['image', 'env', 'ports', 'options'], `el servicio postgres del job ${jobName}`);
  const match = /^postgres:(\d+)$/.exec(pg.image || '') || fail(`el job ${jobName} usa la imagen «${pg.image}»`);
  onlyKeys(pg.env, ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB', 'POSTGRES_HOST_AUTH_METHOD'], `las variables de postgres del job ${jobName}`);
  if (JSON.stringify(pg.ports) !== JSON.stringify(['5432:5432']) && JSON.stringify(pg.ports) !== JSON.stringify([5432 + ':5432'])) fail(`el job ${jobName} publica puertos ${JSON.stringify(pg.ports)}`);
  return { major: Number(match[1]), user: pg.env?.POSTGRES_USER || 'postgres', database: pg.env?.POSTGRES_DB || null };
}

function buildPlan(workflow) {
  onlyKeys(workflow, ['name', 'on', 'permissions', 'jobs', true], 'la raíz');
  if (!workflow.jobs || !Object.keys(workflow.jobs).length) fail('no tiene jobs');
  return Object.entries(workflow.jobs).map(([name, job]) => {
    onlyKeys(job, ['runs-on', 'defaults', 'steps', 'services', 'continue-on-error', 'permissions', 'timeout-minutes'], `el job ${name}`);
    if (job['runs-on'] !== 'ubuntu-latest') fail(`el job ${name} corre en «${job['runs-on']}»`);
    onlyKeys(job.defaults, ['run'], `defaults del job ${name}`);
    onlyKeys(job.defaults?.run, ['working-directory'], `defaults.run del job ${name}`);
    if (!Array.isArray(job.steps) || !job.steps.length) fail(`el job ${name} no tiene pasos`);
    return {
      name,
      continueOnError: job['continue-on-error'] === true,
      timeoutMinutes: job['timeout-minutes'] || null,
      workdir: job.defaults?.run?.['working-directory'] || '.',
      service: planService(job.services, name),
      steps: job.steps.map((step, index) => planStep(step, index, name)),
    };
  });
}

// El puerto 5432 del servicio de CI se cambia por el del clúster desechable local. Nada más se reescribe.
function usePort(text, port) {
  const out = text.replaceAll('127.0.0.1:5432', `127.0.0.1:${port}`);
  if (/(localhost|127\.0\.0\.1)[:/]5432\b/.test(out)) fail('hay una dirección de Postgres en 5432 que el CI local no sabe cambiar');
  return out;
}

const STATUS = Object.freeze({
  ok: 'OK', fail: 'FALLÓ', failIgnored: 'FALLÓ (no bloquea)', omitted: 'OMITIDO (no se ejecutó)', notApplicable: 'NO REPRODUCIBLE', replaced: 'SUSTITUIDO', adaptedOk: 'OK con ADAPTACIÓN', adaptedFail: 'FALLÓ (paso adaptado)',
});

// Veredicto global. Solo es verde si corrieron TODOS los jobs y ningún job que bloquea falló. Una corrida parcial nunca es verde.
function verdict(results, planned, review = []) {
  const ran = new Set(results.map((job) => job.name));
  const missing = planned.filter((name) => !ran.has(name));
  const blockingFailures = results.filter((job) => job.failed && !job.continueOnError).map((job) => job.name);
  if (blockingFailures.length) return { code: 'ROJO', exit: 1, missing, blockingFailures };
  // ci.yml o el propio comando cambiaron respecto de main: quien juzga no puede ser juzgado por el mismo PR. Se decide a mano.
  if (review.length) return { code: 'REVISIÓN HUMANA', exit: 4, missing, blockingFailures, review };
  if (missing.length) return { code: 'PARCIAL', exit: 3, missing, blockingFailures, review };
  return { code: 'VERDE EN LO REPRODUCIBLE', exit: 0, missing, blockingFailures, review };
}

module.exports = { buildPlan, usePort, verdict, fingerprint, PlanError, OVERRIDES, ACTIONS, NEEDS_REGISTRY, STATUS };
