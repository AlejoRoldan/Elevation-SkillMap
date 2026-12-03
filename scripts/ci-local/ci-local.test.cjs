// ES-416 · El CI local no puede desfasarse en silencio de .github/workflows/ci.yml, ni marcar verde lo que no corrió.
// Uso (desde la raíz, con backend/node_modules instalado por el lector de YAML):  node --test scripts/ci-local/ci-local.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawnSync } = require('node:child_process');
const { createRequire } = require('node:module');
const { buildPlan, usePort, verdict, fingerprint, PlanError, OVERRIDES, STATUS } = require('./plan.cjs');
const { parseArgs, cleanEnv, renderReport } = require('./run.cjs');

const root = path.join(__dirname, '..', '..');
// El lector de YAML sale de backend/node_modules o, si no están instalados, de las herramientas que el propio comando instala fuera del repositorio.
function loadYaml() {
  const tools = path.join(require('node:os').tmpdir(), 'ci-local-tools');
  const places = [path.join(root, 'backend'), ...(fs.existsSync(tools) ? fs.readdirSync(tools).map((d) => path.join(tools, d)) : [])];
  for (const place of places) { try { return createRequire(path.join(place, 'package.json'))('js-yaml'); } catch { /* se prueba el siguiente */ } }
  throw new Error('Falta js-yaml: ejecuta antes `node scripts/ci-local/run.cjs --list` o `npm ci` en backend/.');
}
const yaml = loadYaml();
const load = () => yaml.load(fs.readFileSync(path.join(root, '.github', 'workflows', 'ci.yml'), 'utf8'));
const plan = () => buildPlan(load());
const job = (name) => plan().find((j) => j.name === name);
const changed = (mutate) => { const workflow = load(); mutate(workflow); return () => buildPlan(workflow); };

test('ES-416: el ci.yml del repositorio se entiende completo y tiene los seis jobs', () => {
  assert.deepEqual(plan().map((j) => j.name).sort(), ['a11y-guard', 'backend', 'data-rights-postgres', 'evaluation', 'frontend', 'perf']);
});

test('ES-416: cada `run` de ci.yml se ejecuta con su texto exacto, salvo los adaptados que se declaran con motivo', () => {
  const workflow = load(); let verbatim = 0; const adapted = [];
  for (const planned of plan()) {
    const original = workflow.jobs[planned.name].steps;
    assert.equal(planned.steps.length, original.length, `${planned.name}: no se pierde ningún paso`);
    planned.steps.forEach((step, i) => {
      if (step.kind === 'run') { assert.equal(step.run, original[i].run); verbatim += 1; }
      if (step.kind === 'adapted') { adapted.push(step.name); assert.ok(step.reason.length > 40); assert.equal(step.original, original[i].run); }
    });
  }
  assert.ok(verbatim > 90, `pasos literales: ${verbatim}`);
  assert.deepEqual(adapted, Object.keys(OVERRIDES));
});

test('ES-416: continue-on-error, if: always(), servicios y tiempo máximo salen de ci.yml', () => {
  assert.equal(job('perf').continueOnError, true);
  assert.deepEqual(plan().filter((j) => j.continueOnError).map((j) => j.name), ['perf']);
  assert.equal(job('frontend').steps.find((s) => s.run?.trim() === 'npm run lint').continueOnError, true);
  assert.equal(job('perf').steps.filter((s) => s.always).length, 1);
  assert.deepEqual(job('backend').service, { major: 17, user: 'elevation', database: 'elevation_ci' });
  assert.deepEqual(job('data-rights-postgres').service, { major: 17, user: 'postgres', database: null });
  assert.equal(job('evaluation').service, null);
  assert.equal(job('a11y-guard').timeoutMinutes, 15);
});

test('ES-416: cualquier novedad de ci.yml que no se sabe reproducir detiene el comando en vez de saltarse', () => {
  const cases = [
    (w) => { w.jobs.nuevo = { 'runs-on': 'macos-latest', steps: [{ run: 'true' }] }; },
    (w) => { w.jobs.backend.strategy = { matrix: { node: [22, 24] } }; },
    (w) => { w.jobs.backend.needs = 'frontend'; },
    (w) => { w.jobs.backend.env = { NODE_ENV: 'test' }; },
    (w) => { w.env = { X: '1' }; },
    (w) => { w.jobs.backend.steps.push({ uses: 'docker/setup-buildx-action@v3' }); },
    (w) => { w.jobs.backend.steps.push({ run: 'true', shell: 'pwsh' }); },
    (w) => { w.jobs.backend.steps.push({ run: 'true', 'working-directory': 'frontend' }); },
    (w) => { w.jobs.backend.steps.push({ run: 'true', if: "github.ref == 'refs/heads/main'" }); },
    (w) => { w.jobs.backend.steps.push({ run: 'echo ${{ secrets.TOKEN }}' }); },
    (w) => { w.jobs.backend.steps.push({ run: 'true', env: { TOKEN: '${{ secrets.TOKEN }}' } }); },
    (w) => { w.jobs.backend.steps.push({ run: 'true', 'timeout-minutes': 5 }); },
    (w) => { w.jobs.backend.services.redis = { image: 'redis:7' }; },
    (w) => { w.jobs.backend.services.postgres.image = 'postgres:latest'; },
    (w) => { w.jobs.backend.services.postgres.env.POSTGRES_INITDB_ARGS = '--x'; },
    (w) => { w.jobs.backend.services.postgres.ports = ['6000:5432']; },
    (w) => { w.jobs['a11y-guard'].steps.find((s) => s.name === 'Instalar Chromium y dependencias del sistema').run += 'echo nuevo\n'; },
  ];
  cases.forEach((mutate, i) => assert.throws(changed(mutate), PlanError, `caso ${i}`));
});

test('ES-416: un paso o job nuevo con forma conocida entra solo en el plan', () => {
  const workflow = load(); workflow.jobs.backend.steps.push({ name: 'Nuevo', run: 'node nuevo.cjs', env: { A: 1 } });
  const step = buildPlan(workflow).find((j) => j.name === 'backend').steps.at(-1);
  assert.deepEqual([step.kind, step.run, step.env.A, step.needsRegistry], ['run', 'node nuevo.cjs', '1', false]);
});

test('ES-416: solo los pasos de instalación y auditoría corren sin bloqueo de red', () => {
  const open = plan().flatMap((j) => j.steps.filter((s) => s.needsRegistry).map((s) => (s.name || s.run).trim().split('\n')[0]));
  for (const text of open) assert.match(text, /^npm (ci|audit)|Auditar dependencias|Instalar (Playwright|Chromium)/, text);
  assert.ok(job('backend').steps.find((s) => s.run?.trim() === 'npm test').needsRegistry === false);
});

test('ES-416: el puerto de Postgres se sustituye y no queda ninguna dirección en 5432', () => {
  assert.equal(usePort('postgres://u:p@127.0.0.1:5432/db', 6000), 'postgres://u:p@127.0.0.1:6000/db');
  assert.throws(() => usePort('postgres://u@localhost:5432/db', 6000), PlanError);
  for (const planned of plan().filter((j) => j.service)) for (const step of planned.steps.filter((s) => s.kind === 'run')) {
    usePort(step.run, 6000); for (const value of Object.values(step.env)) assert.doesNotMatch(usePort(value, 6000), /:5432/);
  }
});

test('ES-416: veredicto — parcial nunca es verde; un job que bloquea en rojo es rojo; perf en rojo no bloquea', () => {
  const planned = plan().map((j) => j.name);
  const all = (failed = []) => plan().map((j) => ({ name: j.name, continueOnError: j.continueOnError, failed: failed.includes(j.name) }));
  assert.equal(verdict(all(), planned).code, 'VERDE EN LO REPRODUCIBLE');
  assert.equal(verdict(all(['perf']), planned).exit, 0);
  for (const name of planned.filter((n) => n !== 'perf')) assert.equal(verdict(all([name]), planned).code, 'ROJO', name);
  assert.deepEqual([verdict(all().slice(0, 5), planned).code, verdict(all().slice(0, 5), planned).exit], ['PARCIAL', 3]);
  assert.equal(verdict([], planned).code, 'PARCIAL');
});

test('ES-416: el entorno de los pasos es una lista blanca — no pasan claves ni DATABASE_URL de quien lanza el comando', () => {
  const env = cleanEnv({ ANTHROPIC_API_KEY: 'k', DATABASE_URL: 'postgres://x', SMTP_PASS: 'p', GITHUB_TOKEN: 't', JWT_SECRET: 's', NODE_OPTIONS: '--x', SystemRoot: 'C:\\Windows', Path: 'ajeno' }, { CI: 'true' });
  assert.deepEqual(Object.keys(env).sort(), ['CI', 'SystemRoot']);
});

test('ES-416: opciones desconocidas se rechazan', () => {
  assert.equal(parseArgs(['--head=abc', '--jobs=a, b', '--no-fetch']).jobs.join(), 'a,b');
  assert.throws(() => parseArgs(['--saltar-pruebas']), /Opción desconocida/);
});

test('ES-416: el informe nunca presenta como OK un paso omitido o no reproducible, y lista lo no reproducible', () => {
  const meta = { head: 'h', base: 'b', tree: 't', merge: 'm', started: 's', finished: 'f', os: 'o', node: 'n', npm: 'p', postgres: null, bash: 'x', planned: ['uno', 'dos'] };
  const results = [{ name: 'uno', continueOnError: false, failed: true, steps: [
    { index: 1, title: 'falla', command: 'a|b', exit: 1, seconds: 2, status: STATUS.fail, tail: 'registro', detail: '✖ algo' },
    { index: 2, title: 'siguiente', command: 'c', exit: null, seconds: 0, status: STATUS.omitted },
    { index: 3, title: 'cache', command: 'uses: actions/cache@v4', exit: null, seconds: 0, status: STATUS.notApplicable, note: 'no existe en local' },
  ] }];
  const report = renderReport(meta, results, verdict(results, meta.planned));
  assert.match(report, /^# CI local — ROJO/);
  assert.match(report, /\| 2 \| siguiente \|.*\| OMITIDO \(no se ejecutó\) \|/);
  assert.match(report, /\| uno \| FALLÓ \| 0 \| 0 \| 1 \| 1 \| 1 \|/);
  assert.match(report, /Jobs NO ejecutados:\*\* dos/);
  assert.match(report, /paso 3 «cache»: \*\*NO REPRODUCIBLE\*\* — no existe en local/);
  assert.match(report, /a\\\|b/);
});

test('ES-416: el bloqueo de red corta lo que no es la propia máquina y deja pasar loopback', async () => {
  const guard = path.join(__dirname, 'net-guard.cjs').replaceAll('\\', '/');
  const server = net.createServer((socket) => socket.end()); await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const probe = `const net=require('node:net');const tls=require('node:tls');
    const go=(make)=>new Promise((r)=>{const s=make();s.once('connect',()=>{s.destroy();r('conecta')});s.once('error',(e)=>r(e.code||e.message))});
    (async()=>{const out=[];
      out.push(await go(()=>net.connect(${server.address().port},'127.0.0.1')));
      out.push(await go(()=>net.connect({host:'localhost',port:${server.address().port}})));
      out.push(await go(()=>net.connect(443,'203.0.113.7')));
      out.push(await go(()=>tls.connect({host:'api.anthropic.com',port:443})));
      try{await fetch('https://staging.example.com/');out.push('fetch conecta')}catch(e){out.push('fetch '+(e.cause?.code||e.message))}
      console.log(JSON.stringify(out));process.exit(0)})();`;
  const child = await new Promise((resolve) => {
    const { spawn } = require('node:child_process');
    const p = spawn(process.execPath, ['--require', guard, '-e', probe]); let text = ''; p.stdout.on('data', (d) => { text += d; }); p.on('exit', () => resolve(text));
  });
  server.close();
  const [ip, local, external, ai, fetched] = JSON.parse(child);
  assert.equal(ip, 'conecta'); assert.ok(['conecta', 'ECONNREFUSED'].includes(local), local);
  assert.deepEqual([external, ai, fetched], ['ENETUNREACH', 'ENETUNREACH', 'fetch ENETUNREACH']);
});

test('ES-416: el huella de un paso cambia con su texto o sus variables', () => {
  assert.notEqual(fingerprint({ run: 'a' }), fingerprint({ run: 'a ' }));
  assert.notEqual(fingerprint({ run: 'a', env: { X: '1' } }), fingerprint({ run: 'a' }));
  assert.equal(spawnSync(process.execPath, ['--check', path.join(__dirname, 'run.cjs')]).status, 0);
});

const { check, checkRepository, collisions } = require('./case-check.cjs');
const runCase = (files) => check(Object.keys(files), (f) => files[f]);

test('ES-416 (adicional): un require o import con las mayúsculas cambiadas se detecta, en backend y frontend y en cualquier forma', () => {
  const files = { 'backend/utils/routeCatalog.js': '', 'frontend/src/shell/PersonLayout.tsx': '', 'frontend/src/shell/index.ts': '', 'frontend/src/a.css': '' };
  const bad = [
    ['backend/routes/x.js', "const c = require('../utils/RouteCatalog');"],
    ['backend/routes/x.js', 'const c = require("../Utils/routeCatalog.js");'],
    ['backend/routes/x.js', "require.resolve('../utils/routecatalog')"],
    ['frontend/src/b.tsx', "import { PersonLayout } from './shell/personLayout'"],
    ['frontend/src/b.tsx', "export * from './Shell'"],
    ['frontend/src/b.tsx', "const P = lazy(() => import('./shell/Personlayout'))"],
    ['frontend/src/b.tsx', "import './A.css'"],
    ['frontend/src/b.css', "@import './A.css';"],
  ];
  for (const [file, code] of bad) {
    const result = runCase({ ...files, [file]: code });
    assert.equal(result.ok, false, code);
    assert.equal(result.mismatches.length, 1, `${code}: ${JSON.stringify(result)}`);
    assert.equal(result.mismatches[0].line, 1);
  }
  const good = runCase({
    ...files, 'backend/routes/x.js': "require('../utils/routeCatalog')",
    'frontend/src/b.tsx': ["import x from './shell'", "import { P } from './shell/PersonLayout'", "import y from './shell/index.js'", "import './a.css?inline'"].join('\n'),
  });
  assert.deepEqual([good.ok, good.checked], [true, 5], JSON.stringify(good));
});

test('ES-416 (adicional): una importación real sin archivo versionado falla; en un texto solo falla si difiere en mayúsculas', () => {
  assert.equal(runCase({ 'backend/a.js': "require('./noexiste')" }).ok, false);
  const quoted = 'assert.ok(src.includes("from \'./sessionEnter\'"))';
  const commented = "const x = 1 // require('./otro')";
  const text = { 'backend/b.js': '', 'frontend/test/t.test.mjs': [quoted, commented].join('\n') };
  assert.deepEqual([runCase(text).ok, runCase(text).mentions], [true, 2], JSON.stringify(runCase(text)));
  assert.equal(runCase({ ...text, 'backend/c.js': 'assert.ok(src.includes("require(\'./B\')"))' }).mismatches.length, 1);
});

test('ES-416 (adicional): dos rutas versionadas que solo difieren en mayúsculas, sean archivos o carpetas', () => {
  assert.deepEqual(collisions(['docs/Guia.md', 'docs/guia.md']), [['docs/Guia.md', 'docs/guia.md']]);
  assert.deepEqual(collisions(['backend/Utils/a.js', 'backend/utils/b.js']), [['backend/Utils', 'backend/utils']]);
  assert.deepEqual(collisions(['backend/utils/a.js', 'backend/utils/b.js', 'User.js', 'users.js']), []);
  assert.equal(runCase({ 'backend/a.js': "require('./b')", 'backend/b.js': '', 'backend/B.js': '' }).ok, false);
});

test('ES-416 (adicional): detecta el caso en un repositorio git real, y el repositorio actual pasa', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ci-local-case-'));
  try {
    const git = (...args) => assert.equal(spawnSync('git', args, { cwd: dir }).status, 0, args.join(' '));
    fs.mkdirSync(path.join(dir, 'backend'));
    fs.writeFileSync(path.join(dir, 'backend', 'RouteCatalog.js'), 'module.exports = 1;\n');
    fs.writeFileSync(path.join(dir, 'backend', 'main.js'), "require('./routeCatalog');\n");
    git('init', '--quiet'); git('add', '.');
    const result = checkRepository(dir);
    assert.deepEqual([result.ok, result.mismatches.map((m) => m.actual)], [false, ['backend/RouteCatalog.js']]);
    const cli = spawnSync(process.execPath, [path.join(__dirname, 'case-check.cjs'), dir], { encoding: 'utf8' });
    assert.equal(cli.status, 1); assert.match(cli.stdout, /MAYÚSCULAS · backend\/main\.js:1/);
    git('rm', '-r', '--cached', '--quiet', 'backend');
    assert.equal(checkRepository(dir).ok, false, 'sin nada que revisar no es verde');
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
  const current = checkRepository(root);
  assert.equal(current.ok, true, JSON.stringify([current.mismatches, current.unresolved, current.collisions]));
  assert.ok(current.checked > 3000);
});

test('ES-416 (adicional): el informe la marca como ajena a ci.yml y su fallo deja el resultado en rojo', () => {
  const planned = ['uno'];
  const results = [{ name: 'adicional-mayusculas', extra: true, continueOnError: false, failed: true, steps: [{ index: 1, title: 't', command: 'c', exit: 1, seconds: 1, status: STATUS.fail }] }, { name: 'uno', continueOnError: false, failed: false, steps: [] }];
  const final = verdict(results, planned);
  assert.deepEqual([final.code, final.blockingFailures], ['ROJO', ['adicional-mayusculas']]);
  const report = renderReport({ head: 'h', base: 'b', tree: 't', merge: 'm', started: 's', finished: 'f', os: 'o', node: 'n', npm: 'p', bash: 'x', planned }, results, final);
  assert.match(report, /adicional-mayusculas \(ADICIONAL, no está en ci\.yml\) \| FALLÓ/);
  assert.match(report, /Jobs de ci\.yml ejecutados \| uno \|/);
  assert.equal(verdict([{ ...results[0], failed: false }], planned).code, 'PARCIAL', 'la comprobación adicional no cuenta como job de ci.yml');
});

const { sanitize, renderSummary } = require('./summary.cjs');

// Valores inventados, armados por partes: el repositorio no debe contener nada con forma de secreto, ni siquiera de prueba.
const FAKE = {
  anthropic: ['sk', 'ant', 'abcdefghij0123456789'].join('-'),
  github: ['ghp', 'abcdefghijklmnopqrstuvwxyz012345'].join('_'),
  databaseUrl: ['postgres:', '', 'admin:clave-secreta@db.example.org', 'x'].join('/'),
};
const pemLine = (edge, kind) => `${'-'.repeat(5)}${edge} ${kind}${'-'.repeat(5)}`;

test('ES-416: el resumen para el PR no lleva rutas del equipo, usuario, correos reales ni secretos', () => {
  const options = { paths: { REPO: 'D:\\trabajo\\repo privado' }, user: 'fulanita' };
  const home = require('node:os').homedir();
  const dirty = [
    home + '\\x\\a.js', home.replaceAll('\\', '/') + '/b.js', 'C:\\Users\\otra.persona\\c', '/c/Users/otra/d', 'file:///C:/Users/otra/e', JSON.stringify('C:\\Users\\Otra\\f'), '/home/runner2/g', '/Users/mac/h',
    'D:/trabajo/repo privado/backend', '/d/trabajo/repo privado', require('node:os').tmpdir() + '\\ci-local-1', 'usuario fulanita', 'persona.real@empresa.com.co',
    FAKE.anthropic, FAKE.github, FAKE.databaseUrl, 'SMTP password=SuperClave123', 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0ABC.c2lnbmF0dXJlMTIz',
  ].join('\n');
  const clean = sanitize(dirty, options);
  for (const leak of ['otra', 'Otra', 'runner2', '/Users/mac', 'repo privado', 'fulanita', 'empresa.com', 'sk-ant', 'ghp_', 'clave-secreta', 'SuperClave', 'eyJhbGci']) assert.ok(!clean.includes(leak), leak + ' → ' + clean);
  if (home.split(/[\\/]/).at(-1).length >= 4) assert.ok(!clean.toLowerCase().includes(home.toLowerCase().replaceAll('\\', '/')), clean);
  assert.equal(sanitize('ana@example.invalid b@x.test commit 3cf9ab6e 127.0.0.1:5000', options), 'ana@example.invalid b@x.test commit 3cf9ab6e 127.0.0.1:5000');
});

test('ES-416: el resumen lleva SHAs, estado por paso y comando, pero no los finales de registro', () => {
  const meta = { head: 'a'.repeat(40), base: 'b'.repeat(40), tree: 'c'.repeat(40), merge: 'm', started: 's', finished: 'f', os: 'o', node: 'n', npm: 'p', planned: ['uno'], differences: ['distinto'] };
  const results = [{ name: 'uno', continueOnError: false, failed: true, steps: [{ index: 3, title: 'pruebas', command: 'npm test', exit: 1, seconds: 4, status: STATUS.fail, tail: 'FINAL-DEL-REGISTRO', log: 'C:\\Users\\x\\r.log', detail: '✖ ES-1: algo\nℹ fail 1' }] }];
  const text = renderSummary(meta, results, verdict(results, meta.planned), { paths: {}, user: 'nadie-de-prueba' });
  for (const expected of ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40), 'npm test', '✖ ES-1: algo', 'código 1', 'distinto', '**ROJO**']) assert.ok(text.includes(expected), expected);
  assert.doesNotMatch(text, /FINAL-DEL-REGISTRO|r\.log|Users/);
});

test('ES-416: --pr y --head son excluyentes y --pr exige un número', () => {
  assert.equal(parseArgs(['--pr=484']).pr, 484);
  assert.throws(() => parseArgs(['--pr=484', '--head=abc']), /no los dos/);
  assert.throws(() => parseArgs(['--pr=abc']), /Opción desconocida/);
});

test('QA-488-01: ci.yml o scripts/ci-local distintos de main, o jobs quitados, dejan REVISIÓN HUMANA (exit 4), nunca verde', () => {
  const planned = ['uno', 'dos'];
  const ok = planned.map((name) => ({ name, continueOnError: false, failed: false, steps: [] }));
  assert.deepEqual([verdict(ok, planned, []).code, verdict(ok, planned, []).exit], ['VERDE EN LO REPRODUCIBLE', 0]);
  for (const reasons of [['ci.yml cambió'], ['quita un job'], ['scripts/ci-local cambió']]) assert.deepEqual([verdict(ok, planned, reasons).code, verdict(ok, planned, reasons).exit], ['REVISIÓN HUMANA', 4]);
  assert.equal(verdict([{ ...ok[0], failed: true }, ok[1]], planned, ['x']).code, 'ROJO', 'un fallo real sigue siendo rojo');
  assert.equal(verdict(ok.slice(0, 1), planned, []).code, 'PARCIAL');
  const { renderReport } = require('./run.cjs');
  const text = renderReport({ head: 'h', base: 'b', tree: 't', merge: 'm', started: 's', finished: 'f', os: 'o', node: 'n', npm: 'p', bash: 'x', planned, review: ['ci.yml cambió'], reviewDiff: '-job: beta' }, ok, verdict(ok, planned, ['ci.yml cambió']));
  assert.match(text, /REVISIÓN HUMANA: este resultado no vale como verde/); assert.match(text, /-job: beta/);
  const summary = renderSummary({ head: 'h', base: 'b', tree: 't', merge: 'm', started: 's', finished: 'f', os: 'o', node: 'n', npm: 'p', planned, differences: [], review: ['ci.yml cambió'], reviewDiff: '-job: beta' }, ok, verdict(ok, planned, ['ci.yml cambió']), { paths: {} });
  assert.match(summary, /REVISIÓN HUMANA — no usar como verde/); assert.match(summary, /-job: beta/);
});

test('QA-488-01: un job sin ningún paso run no puede salir OK', () => {
  const workflow = load(); workflow.jobs.vacio = { 'runs-on': 'ubuntu-latest', steps: [{ uses: 'actions/checkout@v4' }] };
  const planned = buildPlan(workflow).find((j) => j.name === 'vacio');
  assert.equal(planned.steps.some((s) => s.kind !== 'uses'), false);
  const source = fs.readFileSync(path.join(__dirname, 'run.cjs'), 'utf8');
  assert.match(source, /if \(!job\.steps\.some\(\(s\) => s\.kind !== 'uses'\)\)[\s\S]{0,200}result\.failed = true/);
});

test('QA-488-02: el resumen no deja pasar variables *_SECRET, JSON con password, Bearer, bloques PEM ni el nombre del equipo', () => {
  const host = require('node:os').hostname();
  const cases = {
    'JWT_SECRET=0123456789abcdef0123456789abcdef': '0123456789abcdef', 'DATA_ENCRYPTION_KEY=abcdef0123456789abcdef0123456789': 'abcdef0123456789',
    'NPM_TOKEN=npm_abcdefghijklmnop': 'npm_abcdefgh', 'SMTP_PASS_WORD: hunter22222': 'hunter22222', 'db_password = "p4ssw0rd-largo"': 'p4ssw0rd', 'SUPABASE_SERVICE_ROLE_KEY=eyxxxxxxxxxxxxxxxx': 'eyxxxxxxxxxxxx',
    '{"password":"clave-en-json","user":"a"}': 'clave-en-json', "{ 'api_key': 'abcd1234efgh' }": 'abcd1234efgh', 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz': 'abcdefghijklmnop', 'authorization: Basic dXNlcjpwYXNzd29yZA==': 'dXNlcjpwYXNz',
    [[pemLine('BEGIN', 'PRIVATE KEY'), 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC', pemLine('END', 'PRIVATE KEY')].join('\n')]: 'MIIEvQIBADANBg', [[pemLine('BEGIN', 'RSA PRIVATE KEY'), 'MIIEowIBAAKCAQEA'].join('\n')]: 'MIIEowIBAAKC',
    ['\\\\' + host + '\\recurso\\x']: host, ['servidor ' + host + ' falló']: host, 'C:\\Users\\Ana Pérez\\Documents\\x': 'Ana', 'C:\\Users\\Juan Carlos Gómez\\x': 'Gómez',
  };
  for (const [dirty, leak] of Object.entries(cases)) assert.ok(!sanitize(dirty, { paths: {}, user: 'zzzzzz' }).includes(leak), `${leak} ← ${sanitize(dirty, { paths: {}, user: 'zzzzzz' })}`);
  const keep = 'ES-12: token válido (JWT) no caduca; fallan 3 pruebas en 127.0.0.1:5000, commit 3cf9ab6e, auth.test.cjs';
  assert.equal(sanitize(keep, { paths: {}, user: 'zzzzzz' }), keep);
});

test('QA-488-01: reviewReasons compara contra la BASE en un repositorio git real (job quitado, ci.yml distinto, scripts/ci-local distinto, sin paso run)', () => {
  const { reviewReasons } = require('./run.cjs');
  const os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-local-base-'));
  const scripts = path.join(dir, 'tool'); fs.mkdirSync(scripts);
  const git = (...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, `${args.join(' ')}: ${r.stderr}`); return r.stdout.trim(); };
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
  const workflow = (jobs) => `name: CI\non: [push]\njobs:\n${jobs.map((j) => `  ${j}:\n    runs-on: ubuntu-latest\n    steps:\n      - run: node -v\n`).join('')}`;
  const tools = { yaml };
  git('init', '--quiet'); write('.github/workflows/ci.yml', workflow(['alfa', 'beta'])); write('scripts/ci-local/a.cjs', '1;\n'); fs.writeFileSync(path.join(scripts, 'a.cjs'), '1;\n');
  git('add', '.'); git('commit', '--quiet', '-m', 'base'); const base = git('rev-parse', 'HEAD');
  const review = () => { const text = fs.readFileSync(path.join(dir, '.github/workflows/ci.yml'), 'utf8'); return reviewReasons({ repo: dir, base, source: dir, mergedText: text, plan: buildPlan(yaml.load(text)), tools, scriptsDir: scripts }); };
  const commit = (message) => { git('add', '.'); git('commit', '--quiet', '-m', message); };

  assert.deepEqual(review().reasons, []); // idéntico a la base: nada que revisar
  assert.deepEqual(review().baseJobs, ['alfa', 'beta']);
  write('.github/workflows/ci.yml', workflow(['alfa'])); commit('quita beta');
  let found = review(); assert.ok(found.reasons.some((r) => /quita jobs.*beta/.test(r)), found.reasons.join('|')); assert.match(found.diff, /-  beta:/);
  write('.github/workflows/ci.yml', workflow(['alfa', 'beta']).replace('node -v', 'node -v # distinto')); commit('cambia texto');
  found = review(); assert.deepEqual(found.reasons.map((r) => r.slice(0, 22)), ['ci.yml del árbol fusio']); assert.match(found.diff, /\+.*distinto/);
  write('.github/workflows/ci.yml', workflow(['alfa', 'beta'])); commit('vuelve');
  assert.deepEqual(review().reasons, []);
  write('scripts/ci-local/a.cjs', '2;\n'); commit('cambia la herramienta');
  assert.ok(review().reasons.some((r) => /modifica scripts\/ci-local/.test(r)));
  assert.ok(!review().reasons.some((r) => /difiere del de main/.test(r)), 'la copia que se ejecuta sigue siendo la de main: solo el PR la cambia');
  fs.writeFileSync(path.join(scripts, 'a.cjs'), '2;\n');
  assert.ok(review().reasons.some((r) => /difiere del de main \(a\.cjs\)/.test(r)), 'la copia que se ejecuta ya no es la de main');
  fs.writeFileSync(path.join(scripts, 'extra.cjs'), '3;\n');
  assert.ok(review().reasons.some((r) => /difiere del de main \(.*extra\.cjs/.test(r)), 'un archivo de más también cuenta');
  git('rm', '-r', '--quiet', 'scripts'); commit('quita la herramienta');
  const nobase = git('rev-parse', 'HEAD'); write('x.txt', '1'); commit('otro');
  const text = fs.readFileSync(path.join(dir, '.github/workflows/ci.yml'), 'utf8');
  assert.ok(reviewReasons({ repo: dir, base: nobase, source: dir, mergedText: text, plan: buildPlan(yaml.load(text)), tools, scriptsDir: scripts }).reasons.some((r) => /todavía no tiene scripts\/ci-local/.test(r)));
  assert.ok(reviewReasons({ repo: dir, base: '0'.repeat(40), source: dir, mergedText: text, plan: [], tools, scriptsDir: scripts }).reasons.some((r) => /No se pudo leer el ci\.yml de main/.test(r)));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
