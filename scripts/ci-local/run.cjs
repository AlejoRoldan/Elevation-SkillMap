#!/usr/bin/env node
// ES-416 · CI local: ejecuta los jobs de .github/workflows/ci.yml sobre un SHA fusionado con main, en un worktree limpio, con Postgres
// desechable en loopback. No publica estados en GitHub ni toca la protección de ramas. Uso y límites: docs/CI-LOCAL.md.
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { buildPlan, usePort, verdict, PlanError, STATUS } = require('./plan.cjs');
const caseCheck = require('./case-check.cjs');
const { renderSummary } = require('./summary.cjs');

const WINDOWS = process.platform === 'win32';
const STEP_TIMEOUT_MIN = 40;
const slash = (p) => p.replaceAll('\\', '/');

function parseArgs(argv) {
  const out = { head: 'HEAD', pr: null, base: 'origin/main', fetch: true, jobs: null, keep: false, list: false, out: null, nodeDir: process.env.CI_LOCAL_NODE_DIR || null };
  for (const arg of argv) {
    const [flag, ...rest] = arg.split('='); const value = rest.join('=');
    if (flag === '--head' && value) out.head = value;
    else if (flag === '--pr' && /^[0-9]{1,7}$/.test(value)) out.pr = Number(value);
    else if (flag === '--base' && value) out.base = value;
    else if (flag === '--jobs' && value) out.jobs = value.split(',').map((v) => v.trim()).filter(Boolean);
    else if (flag === '--out' && value) out.out = path.resolve(value);
    else if (flag === '--node-dir' && value) out.nodeDir = path.resolve(value);
    else if (arg === '--no-fetch') out.fetch = false;
    else if (arg === '--keep') out.keep = true;
    else if (arg === '--list') out.list = true;
    else throw new Error(`Opción desconocida: ${arg}. Ver docs/CI-LOCAL.md.`);
  }
  if (out.pr && argv.some((a) => a.startsWith('--head='))) throw new Error('Usa --pr o --head, no los dos.');
  return out;
}

const capture = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024, ...options });
  return { code: result.status, out: `${result.stdout || ''}${result.stderr || ''}`.trim(), stdout: (result.stdout || '').trim() };
};
const git = (cwd, ...args) => {
  const result = capture('git', args, { cwd });
  if (result.code !== 0) throw new Error(`git ${args.join(' ')} falló: ${result.out}`);
  return result.stdout;
};

// Solo las variables que el sistema necesita: ni claves, ni DATABASE_URL, ni nada del entorno de quien lanza el comando.
const SYSTEM_VARS = ['SystemRoot', 'SystemDrive', 'windir', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'ProgramFiles', 'ProgramFiles(x86)', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'USERNAME', 'LANG'];
function cleanEnv(source, extra) {
  const env = {};
  for (const name of SYSTEM_VARS) { const key = Object.keys(source).find((k) => k.toLowerCase() === name.toLowerCase()); if (key) env[name] = source[key]; }
  return { ...env, ...extra };
}

function findBash() {
  if (process.env.CI_LOCAL_BASH) return process.env.CI_LOCAL_BASH;
  if (!WINDOWS) return 'bash';
  const found = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find((p) => fs.existsSync(p));
  if (!found) throw new Error('No se encontró Git Bash (define CI_LOCAL_BASH).');
  return found;
}

function stepPath(nodeDir) {
  if (!WINDOWS) return `${nodeDir}:/usr/local/bin:/usr/bin:/bin`;
  const gitRoot = path.dirname(path.dirname(findBash()));
  const root = process.env.SystemRoot || 'C:\\Windows';
  const gitCmd = path.join(gitRoot, 'cmd');
  return [nodeDir, path.join(gitRoot, 'usr', 'bin'), path.join(gitRoot, 'bin'), gitCmd, path.join(root, 'System32'), root, path.join(root, 'System32', 'WindowsPowerShell', 'v1.0')].join(';');
}

// Herramientas propias del comando (lector de YAML, binarios de Postgres y cliente pg), fuera del repositorio, con las versiones del backend.
function ensureTools(backendPackage, nodeDir, log) {
  const platform = `@embedded-postgres/${WINDOWS ? 'windows' : process.platform}-${process.arch}`;
  const wanted = { [platform]: backendPackage.devDependencies['embedded-postgres'], 'js-yaml': backendPackage.devDependencies['js-yaml'], pg: backendPackage.dependencies.pg };
  const dir = path.join(os.tmpdir(), 'ci-local-tools', Object.values(wanted).join('_').replace(/[^0-9A-Za-z._-]/g, ''));
  const marker = path.join(dir, '.listo');
  if (!fs.existsSync(marker)) {
    log(`Instalando las herramientas del comando en ${dir}…`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ci-local-tools', private: true, dependencies: wanted }));
    const npmCli = path.join(nodeDir, WINDOWS ? 'node_modules/npm/bin/npm-cli.js' : '../lib/node_modules/npm/bin/npm-cli.js');
    const result = capture(path.join(nodeDir, WINDOWS ? 'node.exe' : 'node'), [npmCli, 'install', '--no-audit', '--no-fund'], { cwd: dir, env: cleanEnv(process.env, { PATH: stepPath(nodeDir) }), timeout: 600000 });
    if (result.code !== 0) throw new Error(`No se pudieron instalar las herramientas: ${result.out.slice(-1500)}`);
    fs.writeFileSync(marker, 'ok');
  }
  const load = createRequire(path.join(dir, 'package.json'));
  return { yaml: load('js-yaml'), pg: load('pg'), pgBin: path.join(dir, 'node_modules', platform, 'native', 'bin') };
}

const freePort = () => new Promise((resolve, reject) => { const server = net.createServer(); server.once('error', reject); server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); }); });
const portBusy = (port) => new Promise((resolve) => { const socket = net.connect({ port, host: '127.0.0.1' }); socket.once('connect', () => { socket.destroy(); resolve(true); }); socket.once('error', () => resolve(false)); });

// Un clúster NUEVO por job, igual que el servicio de CI: se crea, se usa y se borra.
async function startPostgres(tools, service, dir) {
  const exe = (name) => path.join(tools.pgBin, WINDOWS ? `${name}.exe` : name);
  const version = capture(exe('postgres'), ['--version']).out;
  if (Number(/(\d+)\.\d+/.exec(version)?.[1]) !== service.major) throw new Error(`Se necesita Postgres ${service.major} y hay «${version}».`);
  const data = path.join(dir, 'data'); fs.mkdirSync(dir, { recursive: true });
  const base = ['-D', data, '-U', service.user, '-A', 'trust', '-E', 'UTF8', '--no-sync'];
  let locale = 'ICU en-US (la imagen de CI usa en_US.utf8)';
  let init = capture(exe('initdb'), [...base, '--locale=C', '--locale-provider=icu', '--icu-locale=en-US'], { timeout: 180000 });
  if (init.code !== 0) { fs.rmSync(data, { recursive: true, force: true }); locale = 'C (la imagen de CI usa en_US.utf8)'; init = capture(exe('initdb'), [...base, '--locale=C'], { timeout: 180000 }); }
  if (init.code !== 0) throw new Error(`initdb falló: ${init.out.slice(-800)}`);
  const port = await freePort();
  const logFile = path.join(dir, 'postgres.log');
  const options = `-p ${port} -c listen_addresses=127.0.0.1 -c timezone=UTC -c lc_messages=C -c max_connections=100 -c shared_buffers=64MB${WINDOWS ? '' : ` -c unix_socket_directories=${dir}`}`;
  // stdio ignorado: si el servidor heredara una tubería, el proceso que espera no terminaría nunca.
  const start = spawnSync(exe('pg_ctl'), ['-D', data, '-o', options, '-l', logFile, '-w', 'start'], { stdio: 'ignore', windowsHide: true, timeout: 120000 });
  if (start.status !== 0) throw new Error(`Postgres no arrancó; ver ${logFile}`);
  const stop = () => spawnSync(exe('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop'], { stdio: 'ignore', windowsHide: true, timeout: 60000 });
  try {
    if (service.database) {
      const client = new tools.pg.Client({ host: '127.0.0.1', port, user: service.user, database: 'postgres' });
      await client.connect();
      await client.query(`CREATE DATABASE "${service.database.replaceAll('"', '')}"`);
      await client.end();
    }
  } catch (error) { stop(); throw error; }
  return { port, version, locale, stop };
}

// Mata SOLO los procesos cuya línea de órdenes contiene el nombre único de esta corrida (servidores que un paso dejó en segundo plano).
function killLeftovers(stamp) {
  if (!WINDOWS) { spawnSync('pkill', ['-9', '-f', stamp]); return; }
  spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${stamp}*' -and $_.ProcessId -ne ${process.pid} -and $_.ProcessId -ne $PID -and $_.Name -ne 'powershell.exe' -and $_.CommandLine -notlike '*run.cjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true, timeout: 60000 });
}
const killTree = (pid) => (WINDOWS ? spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }) : spawnSync('kill', ['-9', String(pid)]));

function runScript(bash, script, { cwd, env, logFile, timeoutMs }) {
  return new Promise((resolve) => {
    const fd = fs.openSync(logFile, 'w');
    const started = Date.now();
    const child = spawn(bash, ['-e', slash(script)], { cwd, env, stdio: ['ignore', fd, fd], windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; killTree(child.pid); }, timeoutMs);
    const done = (code, extra) => { clearTimeout(timer); fs.closeSync(fd); resolve({ code, timedOut, seconds: Math.round((Date.now() - started) / 1000), ...extra }); };
    child.once('error', (error) => done(-1, { error: error.message }));
    child.once('exit', (code) => done(code === null ? -1 : code));
  });
}

const tail = (file, lines = 60) => { try { return fs.readFileSync(file, 'utf8').split(/\r?\n/).slice(-lines).join('\n'); } catch { return ''; } };
// Líneas que explican un fallo de node:test, para no depender solo del final del registro.
const failures = (file) => { try { return [...new Set(fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => /^\s*(✖|not ok)|^ℹ (tests|pass|fail|cancelled|skipped) |^# (tests|pass|fail) /.test(l)))].slice(0, 80).join('\n'); } catch { return ''; } };

// QA-488-01: se compara contra la BASE (main), no solo contra el árbol del PR. Devuelve los motivos por los que el resultado no puede ser verde.
function reviewReasons({ repo, base, source, mergedText, plan, tools, scriptsDir }) {
  const reasons = []; let diff = '';
  const baseText = capture('git', ['show', `${base}:.github/workflows/ci.yml`], { cwd: repo });
  if (baseText.code !== 0) { reasons.push('No se pudo leer el ci.yml de main: no hay con qué comparar.'); return { reasons, baseJobs: [], diff }; }
  const baseJobs = Object.keys(tools.yaml.load(baseText.stdout) .jobs || {});
  const planned = new Set(plan.map((j) => j.name));
  const removed = baseJobs.filter((name) => !planned.has(name));
  if (removed.length) reasons.push(`El PR quita jobs de ci.yml que main exige: ${removed.join(', ')}. No se ejecutan.`);
  if (baseText.stdout.trim() !== mergedText.trim()) {
    reasons.push('ci.yml del árbol fusionado es distinto del de main: quien se juzga puede haber cambiado su propio juez. Léase el diff.');
    diff = capture('git', ['diff', '--no-color', base, 'HEAD', '--', '.github/workflows/ci.yml'], { cwd: source }).stdout.split('\n').slice(0, 150).join('\n');
  }
  const changedTool = capture('git', ['diff', '--name-only', base, 'HEAD', '--', 'scripts/ci-local'], { cwd: source }).stdout;
  if (changedTool) reasons.push(`El PR modifica scripts/ci-local (${changedTool.split('\n').length} archivo(s)): el comando que lo juzga puede ser el del propio PR.`);
  const inBase = capture('git', ['ls-tree', '-r', '--name-only', base, 'scripts/ci-local'], { cwd: repo }).stdout.split('\n').filter(Boolean);
  if (!inBase.length) reasons.push('main todavía no tiene scripts/ci-local: este comando viene de una rama, no de main.');
  else {
    const differs = [...new Set([...inBase.map((f) => path.basename(f)), ...fs.readdirSync(scriptsDir).filter((f) => /\.cjs$/.test(f))])].filter((name) => {
      const here = path.join(scriptsDir, name); const wanted = capture('git', ['rev-parse', `${base}:scripts/ci-local/${name}`], { cwd: repo });
      return !fs.existsSync(here) || wanted.code !== 0 || capture('git', ['hash-object', here], { cwd: repo }).stdout !== wanted.stdout;
    });
    if (differs.length) reasons.push(`El comando que se está ejecutando difiere del de main (${differs.join(', ')}): lánzalo desde una copia limpia de main.`);
  }
  return { reasons, baseJobs, diff };
}

// Comprobación propia del CI local, que NO está en ci.yml: cubre la diferencia de mayúsculas entre Windows y Linux. Corre siempre y bloquea.
const EXTRA_JOB = 'adicional-mayusculas';
function runCaseCheck(source) {
  const started = Date.now();
  let output; let ok = false;
  try { const result = caseCheck.checkRepository(source); ok = result.ok; output = caseCheck.describe(result); } catch (error) { output = error.message; }
  const step = { index: 1, title: 'require/import relativos y rutas versionadas: mayúsculas exactas', command: 'node scripts/ci-local/case-check.cjs', exit: ok ? 0 : 1, seconds: Math.round((Date.now() - started) / 1000), status: ok ? STATUS.ok : STATUS.fail, note: 'ADICIONAL: no está en ci.yml' };
  if (!ok) step.tail = output.split('\n').slice(0, 80).join('\n');
  return { name: EXTRA_JOB, extra: true, continueOnError: false, failed: !ok, steps: [step], postgres: null, summary: output };
}

async function runJob(job, context) {
  const { bash, nodeDir, source, work, logs, tools, log, stamp } = context;
  const result = { name: job.name, continueOnError: job.continueOnError, steps: [], failed: false, postgres: null };
  if (!job.steps.some((s) => s.kind !== 'uses')) { // un job sin ningún paso `run` no prueba nada: no puede salir OK
    result.failed = true; result.error = 'El job no tiene ningún paso run: no ejecuta nada y no puede darse por bueno.';
    result.steps = job.steps.map((s) => ({ index: s.index, title: s.name || s.uses, command: `uses: ${s.uses}`, exit: null, seconds: 0, status: STATUS.omitted, note: 'sin pasos run' }));
    return result;
  }
  const runnerTemp = path.join(work, `rt-${job.name}`); fs.mkdirSync(runnerTemp, { recursive: true });
  const summaryFile = path.join(runnerTemp, 'step-summary.md'); fs.writeFileSync(summaryFile, '');
  const deadline = job.timeoutMinutes ? Date.now() + job.timeoutMinutes * 60000 : null;
  let database = null; let blocked = false;
  try {
    if (job.service) {
      database = await startPostgres(tools, job.service, path.join(work, `pg-${job.name}`));
      result.postgres = { version: database.version, locale: database.locale, port: database.port };
    }
    for (const step of job.steps) {
      const title = step.name || step.uses || step.run.trim().split('\n')[0];
      const entry = { index: step.index, title, command: step.kind === 'uses' ? `uses: ${step.uses}` : step.run.trim(), exit: null, seconds: 0, status: null, note: null };
      result.steps.push(entry);
      if (blocked && !step.always) { entry.status = STATUS.omitted; entry.note = 'un paso anterior del job falló'; continue; }
      if (step.kind === 'uses') {
        if (step.uses.startsWith('actions/setup-node')) {
          const have = capture(path.join(nodeDir, WINDOWS ? 'node.exe' : 'node'), ['-v']).stdout;
          if (Number(/^v(\d+)/.exec(have)?.[1]) !== Number(step.with['node-version'])) { entry.status = STATUS.fail; entry.note = `ci.yml pide Node ${step.with['node-version']} y hay ${have}`; blocked = true; result.failed = true; continue; }
          entry.note = `${step.note} (${have})`;
        } else entry.note = step.note;
        entry.status = step.skipped ? STATUS.notApplicable : STATUS.replaced;
        continue;
      }
      const port = database?.port;
      const text = database ? usePort(step.run, port) : step.run;
      const stepEnv = Object.fromEntries(Object.entries(step.env).map(([k, v]) => [k, database ? usePort(v, port) : v]));
      const script = path.join(runnerTemp, `step-${step.index}.sh`);
      fs.writeFileSync(script, `${text.replace(/\r\n/g, '\n')}\n`);
      const logFile = path.join(logs, `${job.name}-${String(step.index).padStart(2, '0')}.log`);
      const netLog = path.join(logs, `${job.name}-${String(step.index).padStart(2, '0')}.red-bloqueada.log`);
      const guard = step.needsRegistry ? {} : { NODE_OPTIONS: `--require "${slash(path.join(__dirname, 'net-guard.cjs'))}"`, CI_LOCAL_NET_LOG: netLog };
      const env = cleanEnv(process.env, { PATH: stepPath(nodeDir), CI: 'true', TZ: 'UTC', RUNNER_TEMP: slash(runnerTemp), GITHUB_STEP_SUMMARY: slash(summaryFile), GITHUB_WORKSPACE: slash(source), ...guard, ...stepEnv });
      const remaining = deadline ? Math.max(deadline - Date.now(), 1000) : Infinity;
      log(`  [${job.name}] paso ${step.index}: ${title}`);
      const run = await runScript(bash, script, { cwd: path.join(source, job.workdir), env, logFile, timeoutMs: Math.min(STEP_TIMEOUT_MIN * 60000, remaining) });
      entry.exit = run.code; entry.seconds = run.seconds; entry.log = logFile;
      entry.networkGuard = !step.needsRegistry;
      if (fs.existsSync(netLog)) entry.blockedHosts = [...new Set(fs.readFileSync(netLog, 'utf8').split('\n').filter(Boolean))];
      const ok = run.code === 0 && !run.timedOut;
      if (step.kind === 'adapted') { entry.status = ok ? STATUS.adaptedOk : STATUS.adaptedFail; entry.note = step.reason; }
      else entry.status = ok ? STATUS.ok : step.continueOnError ? STATUS.failIgnored : STATUS.fail;
      if (run.timedOut) entry.note = 'superó el tiempo máximo y se detuvo';
      if (!ok) { entry.detail = failures(logFile); entry.tail = tail(logFile, 40); if (!step.continueOnError) { blocked = true; result.failed = true; } }
      log(`    → ${entry.status} (código ${run.code}, ${run.seconds} s)`);
    }
  } catch (error) {
    result.failed = true; result.error = error.message;
    for (const step of job.steps.slice(result.steps.length)) result.steps.push({ index: step.index, title: step.name || step.uses || step.run.trim().split('\n')[0], command: step.uses ? `uses: ${step.uses}` : step.run.trim(), exit: null, seconds: 0, status: STATUS.omitted, note: 'el job no pudo continuar' });
    for (const entry of result.steps) if (!entry.status) { entry.status = STATUS.fail; entry.note = error.message; }
  } finally {
    killLeftovers(stamp);
    if (database) database.stop();
    result.summary = fs.readFileSync(summaryFile, 'utf8').trim();
  }
  return result;
}

const DIFFERENCES = [
  'Sistema operativo: Windows (u otro local) en vez de `ubuntu-latest`: sistema de archivos sin distinguir mayúsculas, otras librerías y señales de proceso. La comprobación adicional de mayúsculas cubre los require/import relativos de backend/ y frontend/ y las rutas versionadas; no cubre rutas construidas en ejecución ni lecturas con path.join/fs.',
  'Postgres: binarios embebidos de la misma versión mayor, no la imagen `postgres:17`; autenticación `trust` también donde CI usa contraseña; configuración regional y memoria propias.',
  'Dependencias del sistema de Chromium (`--with-deps` / `install-deps`): no se instalan.',
  '`actions/cache`, el token y los `permissions:` de GitHub, y las anotaciones `::warning::` (quedan como texto en el registro).',
  'El bloqueo de red cubre las conexiones TCP/TLS de los procesos Node en los pasos de prueba; Chromium, Postgres y DNS no quedan aislados, y los pasos de instalación y auditoría usan el registro de paquetes.',
];

function renderReport(meta, results, final) {
  const lines = [`# CI local — ${final.code}`, '',
    '> Equivalente local de `.github/workflows/ci.yml`. **No es el CI de GitHub** y no publica ningún estado.', '',
    '| | |', '|---|---|',
    `| Head probado | \`${meta.head}\` |`, `| Base (main) | \`${meta.base}\` |`, `| Árbol fusionado | \`${meta.tree}\` (${meta.merge}) |`,
    `| Fecha | ${meta.started} → ${meta.finished} |`, `| Sistema | ${meta.os} |`, `| Node / npm | ${meta.node} / ${meta.npm} |`, `| Postgres | ${meta.postgres || 'no se usó'} |`, `| Bash | ${meta.bash} |`,
    `| Jobs de ci.yml | ${meta.planned.join(', ')} |`, `| Jobs de ci.yml ejecutados | ${results.filter((j) => !j.extra).map((j) => j.name).join(', ') || 'ninguno'} |`,
    `| Comprobaciones adicionales (no están en ci.yml) | ${results.filter((j) => j.extra).map((j) => `${j.name}: ${j.failed ? 'FALLÓ' : 'OK'}`).join(', ') || 'ninguna'} |`, ''];
  if (final.missing.length) lines.push(`**Jobs NO ejecutados:** ${final.missing.join(', ')}. Esta corrida no sirve como CI completo.`, '');
  if (final.review?.length) lines.push('## REVISIÓN HUMANA: este resultado no vale como verde', '', ...final.review.map((r) => `- ${r}`), '', ...(meta.reviewDiff ? ['```diff', meta.reviewDiff, '```', ''] : []));
  if (final.blockingFailures.length) lines.push(`**Jobs que bloquean y fallaron:** ${final.blockingFailures.join(', ')}.`, '');
  lines.push('## Resumen por job', '', '| Job | Resultado | Pasos OK | Con adaptación | Fallidos | Omitidos | No reproducibles |', '|---|---|---|---|---|---|---|');
  const count = (job, ...statuses) => job.steps.filter((s) => statuses.includes(s.status)).length;
  for (const job of results) lines.push(`| ${job.name}${job.extra ? ' (ADICIONAL, no está en ci.yml)' : ''} | ${job.failed ? (job.continueOnError ? 'FALLÓ (el job no bloquea, como en ci.yml)' : 'FALLÓ') : 'OK en lo ejecutado'} | ${count(job, STATUS.ok)} | ${count(job, STATUS.adaptedOk)} | ${count(job, STATUS.fail, STATUS.failIgnored, STATUS.adaptedFail)} | ${count(job, STATUS.omitted)} | ${count(job, STATUS.notApplicable)} |`);
  lines.push('', '## Qué NO se reproduce igual que en GitHub', '', ...DIFFERENCES.map((d) => `- ${d}`));
  for (const job of results) for (const s of job.steps) if (s.status === STATUS.notApplicable || s.status === STATUS.adaptedOk || s.status === STATUS.adaptedFail) lines.push(`- \`${job.name}\` paso ${s.index} «${s.title}»: **${s.status}** — ${s.note}`);
  const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ⏎ ');
  for (const job of results) {
    lines.push('', `## ${job.name}${job.continueOnError ? ' (continue-on-error)' : ''}${job.extra ? ' — ADICIONAL, no está en ci.yml' : ''}`, '');
    if (job.postgres) lines.push(`Postgres nuevo en 127.0.0.1:${job.postgres.port} (${job.postgres.version}; configuración regional ${job.postgres.locale}).`, '');
    if (job.error) lines.push(`**Error del job:** ${job.error}`, '');
    lines.push('| # | Paso | Comando | Código | Duración | Estado |', '|---|---|---|---|---|---|');
    for (const s of job.steps) lines.push(`| ${s.index} | ${cell(s.title)} | \`${cell(s.command.length > 160 ? `${s.command.slice(0, 157)}…` : s.command)}\` | ${s.exit ?? '—'} | ${s.seconds ? `${s.seconds} s` : '—'} | ${s.status} |`);
    for (const s of job.steps.filter((x) => x.blockedHosts?.length)) lines.push('', `Paso ${s.index}: conexiones bloqueadas por el CI local: ${s.blockedHosts.join(', ')}.`);
    for (const s of job.steps.filter((x) => x.tail !== undefined)) lines.push('', `### Fallo en el paso ${s.index} — ${s.title}`, '', `Registro completo: \`${s.log}\``, ...(s.detail ? ['', '```', s.detail, '```'] : []), '', 'Final del registro:', '', '```', s.tail, '```');
    if (job.summary) lines.push('', '### Resumen del job (GITHUB_STEP_SUMMARY)', '', job.summary);
  }
  return `${lines.join('\n')}\n`;
}

async function main(argv) {
  const options = parseArgs(argv);
  const log = (line) => console.log(line);
  const repo = git(process.cwd(), 'rev-parse', '--show-toplevel');
  const nodeDir = options.nodeDir || path.dirname(process.execPath);
  const stamp = `ci-local-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${process.pid}`;
  const work = path.join(os.tmpdir(), stamp);
  const out = options.out || path.join(os.tmpdir(), 'ci-local-informes', stamp);
  if (options.fetch) git(repo, 'fetch', '--quiet', 'origin', 'main');
  // Con --pr se prueba el head ACTUAL del PR (refs/pull/<n>/head). Con --head=<sha> que no esté en local se intenta traer de origin.
  let wanted = options.head;
  if (options.pr) { git(repo, 'fetch', '--quiet', 'origin', `pull/${options.pr}/head`); wanted = git(repo, 'rev-parse', 'FETCH_HEAD'); }
  else if (/^[0-9a-f]{40}$/i.test(wanted) && capture('git', ['cat-file', '-e', `${wanted}^{commit}`], { cwd: repo }).code !== 0) git(repo, 'fetch', '--quiet', 'origin', wanted);
  const head = git(repo, 'rev-parse', '--verify', `${wanted}^{commit}`);
  const base = git(repo, 'rev-parse', '--verify', `${options.base}^{commit}`);
  const source = path.join(work, 'src');
  const logs = path.join(out, 'registros');
  fs.mkdirSync(logs, { recursive: true });
  const started = new Date().toISOString();
  let cleaned = false;
  const cleanup = () => {
    if (cleaned || options.keep) return;
    cleaned = true;
    killLeftovers(stamp);
    if (capture('git', ['worktree', 'remove', '--force', source], { cwd: repo }).code !== 0) {
      try { fs.rmSync(source, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (error) { log(`No se pudo borrar ${source}: ${error.message}`); }
      capture('git', ['worktree', 'remove', '--force', source], { cwd: repo });
    }
    try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (error) { log(`No se pudo borrar ${work}: ${error.message}`); }
  };
  try {
    fs.mkdirSync(work, { recursive: true });
    git(repo, 'worktree', 'add', '--quiet', '--detach', source, base);
    const merged = capture('git', ['-c', 'user.name=ci-local', '-c', 'user.email=ci-local@localhost', '-c', 'core.hooksPath=/dev/null', 'merge', '--no-ff', '--no-edit', head], { cwd: source });
    if (merged.code !== 0) {
      fs.writeFileSync(path.join(out, 'informe.md'), `# CI local — BLOQUEADO\n\nNo se pudo fusionar \`${head}\` con \`${base}\`:\n\n\`\`\`\n${merged.out}\n\`\`\`\n`);
      log(`BLOQUEADO: conflicto al fusionar. Informe: ${path.join(out, 'informe.md')}`);
      return 1;
    }
    const mergeKind = /already up to date/i.test(merged.out) ? 'el head ya está contenido en main: se prueba main' : 'fusión local, no publicada';
    const tree = git(source, 'rev-parse', 'HEAD^{tree}');
    const backendPackage = JSON.parse(fs.readFileSync(path.join(source, 'backend', 'package.json'), 'utf8'));
    const tools = ensureTools(backendPackage, nodeDir, log);
    const mergedText = fs.readFileSync(path.join(source, '.github', 'workflows', 'ci.yml'), 'utf8');
    const plan = buildPlan(tools.yaml.load(mergedText));
    const review = reviewReasons({ repo, base, source, mergedText, plan, tools, scriptsDir: __dirname });
    const planned = [...new Set([...review.baseJobs, ...plan.map((j) => j.name)])];
    const unknown = (options.jobs || []).filter((name) => !planned.includes(name));
    if (unknown.length) throw new Error(`Jobs que no están en ci.yml: ${unknown.join(', ')}. Hay: ${planned.join(', ')}.`);
    const selected = options.jobs ? plan.filter((j) => options.jobs.includes(j.name)) : plan;
    if (options.list) { for (const job of plan) { log(`${job.name}${job.continueOnError ? ' (continue-on-error)' : ''}: ${job.steps.length} pasos`); for (const s of job.steps) log(`  ${s.index}. [${s.kind}] ${s.name || s.uses || s.run.trim().split('\n')[0]}`); } return 0; }
    const bash = findBash();
    const results = [runCaseCheck(source)];
    log(`Comprobación adicional de mayúsculas: ${results[0].failed ? 'FALLÓ' : 'OK'}`);
    let meta = null;
    const nodeExe = path.join(nodeDir, WINDOWS ? 'node.exe' : 'node');
    const versions = {
      node: capture(nodeExe, ['-v']).stdout,
      npm: capture(bash, ['-c', 'npm -v'], { env: cleanEnv(process.env, { PATH: stepPath(nodeDir) }) }).stdout,
      bash: capture(bash, ['--version']).stdout.split('\n')[0],
    };
    const write = (finished) => {
      const final = verdict(results, planned, review.reasons);
      meta = { head, base, tree, merge: mergeKind, started, finished, os: `${os.version()} ${os.release()} ${process.arch}`, ...versions, review: review.reasons, reviewDiff: review.diff, postgres: results.map((j) => j.postgres?.version).find(Boolean), planned };
      fs.writeFileSync(path.join(out, 'informe.md'), renderReport(meta, results, final));
      fs.writeFileSync(path.join(out, 'resumen-pr.md'), renderSummary({ ...meta, differences: DIFFERENCES }, results, final, { paths: { REPO: repo, TRABAJO: work, INFORME: out } }));
      fs.writeFileSync(path.join(out, 'informe.json'), JSON.stringify({ meta, verdict: final, jobs: results }, null, 2));
      return final;
    };
    for (const job of selected) { // un job a la vez: la memoria de la máquina es limitada
      log(`Job ${job.name} (${new Date().toISOString()})`);
      results.push(await runJob(job, { bash, nodeDir, source, work, logs, tools, log, stamp }));
      write('(en curso)');
      // Se libera el disco de las dependencias antes del siguiente job; cada job hace su propia instalación, como en CI.
      for (const dir of [path.join(source, 'frontend', 'node_modules'), path.join(source, 'backend', 'node_modules'), path.join(source, 'frontend', 'dist')]) {
        try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch (error) { log(`No se pudo borrar ${dir}: ${error.message}`); }
      }
    }
    const changed = git(source, 'status', '--porcelain');
    if (changed) log(`Aviso: la corrida dejó cambios en el checkout:\n${changed}`);
    const final = write(new Date().toISOString());
    log(`\nResultado: ${final.code}\nInforme: ${path.join(out, 'informe.md')}\nResumen para pegar en el PR: ${path.join(out, 'resumen-pr.md')}`);
    return final.exit;
  } finally {
    cleanup();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }).catch((error) => {
    console.error(error instanceof PlanError ? error.message : `ci-local: ${error.stack || error.message}`);
    process.exitCode = 2;
  });
}

module.exports = { parseArgs, cleanEnv, renderReport, reviewReasons, SYSTEM_VARS, DIFFERENCES };
