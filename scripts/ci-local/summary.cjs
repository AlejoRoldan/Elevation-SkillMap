// ES-416 · Resumen para pegar en un PR: sin rutas del equipo, sin nombre de usuario, sin correos reales, sin cadenas con credenciales y sin
// finales de registro. Parte del mismo resultado que el informe completo (que se queda en el equipo).
const os = require('node:os');
const { STATUS } = require('./plan.cjs');

const SECRET_PATTERNS = [
  /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /(?<=\b[a-z][a-z0-9+.-]{1,20}:\/\/)[^\s/@'"]+:[^\s/@'"]+(?=@)/gi, // usuario:clave en una URL
];
// Clave = valor o "clave": "valor" donde el nombre contiene secret/token/password/key…; el \b de antes no contaba «_» y dejaba pasar JWT_SECRET=…
const KEY_VALUE = /([A-Za-z0-9_.-]*(?:secret|token|pass(?:w(?:or)?d)?|pwd|api[_-]?key|private[_-]?key|[_-]key|encryption|credential|authorization|auth)[A-Za-z0-9_.-]*["']?\s*[=:]\s*["']?)(?!«omitido»)([^\s"'&,;}\]]{4,})/gi;
const BEARER = /\b(Bearer|Basic|Token)\s+(?!«)[A-Za-z0-9._~+/=-]{8,}/gi;
const PEM = /-----BEGIN [A-Z0-9 ]*(?:PRIVATE KEY|CERTIFICATE|PGP [A-Z ]*BLOCK)-----[\s\S]*?(?:-----END [A-Z0-9 ]*-----|$)/g;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Una ruta puede aparecer con \, /, \\ (JSON) o en forma de Git Bash (/c/Users/…): todas valen.
function pathPattern(value) {
  const parts = String(value).split(/[\\/]+/).filter(Boolean);
  if (!parts.length) return null;
  const drive = /^([A-Za-z]):$/.exec(parts[0]);
  const head = drive ? `(?:${drive[1]}:|/${drive[1]})` : `/?${escapeRegex(parts[0])}`;
  return new RegExp([head, ...parts.slice(1).map(escapeRegex)].join('[\\\\/]+'), 'gi');
}

function sanitize(text, { paths = {}, user = os.userInfo().username } = {}) {
  let out = String(text);
  const known = Object.entries({ TMP: os.tmpdir(), HOME: os.homedir(), ...paths }).filter(([, v]) => v).sort((a, b) => String(b[1]).length - String(a[1]).length);
  for (const [label, value] of known) { const pattern = pathPattern(value); if (pattern) out = out.replace(pattern, `«${label}»`); }
  // Cualquier otra carpeta personal, aunque no sea de quien lanza el comando.
  out = out.replace(/(?:file:\/\/\/)?(?:[A-Za-z]:|\/[a-z])[\\/]+Users[\\/]+[^\\/'"`)|\n]{1,40}/gi, '«HOME»').replace(/\/(home|Users)\/[^/\s'"`)|]+/g, '«HOME»');
  out = out.replace(PEM, '«omitido»').replace(BEARER, '$1 «omitido»');
  for (const pattern of SECRET_PATTERNS) out = out.replace(pattern, '«omitido»');
  out = out.replace(KEY_VALUE, '$1«omitido»');
  // Nombre del equipo (también en rutas UNC) y carpetas de usuario con espacios («Users\Ana Pérez\…»).
  for (const host of new Set([os.hostname(), process.env.COMPUTERNAME].filter((h) => h && h.length >= 3))) out = out.replace(new RegExp(escapeRegex(host), 'gi'), '«equipo»');
  out = out.replace(/(Users[\\/]+)[^\\/'"`)|\n]{1,40}/gi, '$1«usuario»');
  out = out.replace(/\b[A-Za-z0-9._%+-]+@(?!example\.|[A-Za-z0-9.-]*\.(invalid|test|example|localhost)\b)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+\b/g, '«correo»');
  if (user && user.length >= 4) out = out.replace(new RegExp(`\\b${escapeRegex(user)}\\b`, 'gi'), '«usuario»');
  return out;
}

const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
const short = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function renderSummary(meta, results, final, sanitizeOptions) {
  const lines = [`### CI local (ES-416): **${final.code}**`, '',
    ...(final.review?.length ? ['**REVISIÓN HUMANA — no usar como verde:**', ...final.review.map((r) => `- ${r}`), ...(meta.reviewDiff ? ['', '```diff', short(meta.reviewDiff, 4000), '```'] : []), ''] : []),
    '> Equivalente local de `ci.yml` mientras GitHub Actions no arranca. **No es el CI de GitHub.** Vale solo para este head y este `main`.', '',
    '| | |', '|---|---|', `| Head | \`${meta.head}\` |`, `| main | \`${meta.base}\` |`, `| Árbol fusionado | \`${meta.tree}\` (${meta.merge}) |`,
    `| Entorno | ${meta.os} · Node ${meta.node} · npm ${meta.npm} · ${meta.postgres || 'sin Postgres'} |`, `| Fecha (UTC) | ${meta.started} → ${meta.finished} |`, ''];
  if (final.missing.length) lines.push(`⚠️ **Jobs de ci.yml NO ejecutados:** ${final.missing.join(', ')}.`, '');
  const count = (job, ...statuses) => job.steps.filter((s) => statuses.includes(s.status)).length;
  lines.push('| Job | Resultado | OK | Adaptados OK | Fallidos | Omitidos | No reproducibles |', '|---|---|---|---|---|---|---|');
  for (const job of results) lines.push(`| ${job.name}${job.extra ? ' (adicional, no está en ci.yml)' : ''} | ${job.failed ? (job.continueOnError ? 'FALLÓ (no bloquea)' : '**FALLÓ**') : 'OK en lo ejecutado'} | ${count(job, STATUS.ok)} | ${count(job, STATUS.adaptedOk)} | ${count(job, STATUS.fail, STATUS.failIgnored, STATUS.adaptedFail)} | ${count(job, STATUS.omitted)} | ${count(job, STATUS.notApplicable)} |`);
  const failed = results.flatMap((job) => job.steps.filter((s) => [STATUS.fail, STATUS.failIgnored, STATUS.adaptedFail].includes(s.status)).map((s) => ({ job, s })));
  if (failed.length) {
    lines.push('', '**Fallos**');
    for (const { job, s } of failed) {
      lines.push('', `- \`${job.name}\` paso ${s.index} «${s.title}» — ${s.status}, código ${s.exit ?? '—'}${s.note ? ` (${s.note})` : ''}`);
      const names = (s.detail || '').split('\n').filter((l) => /^\s*(✖|not ok)|^ℹ (tests|pass|fail) |^# (tests|pass|fail) /.test(l));
      if (names.length) lines.push('  ```', ...[...new Set(names)].slice(0, 15).map((l) => `  ${short(l.trim(), 220)}`), '  ```');
    }
  }
  const blocked = results.flatMap((job) => job.steps.filter((s) => s.blockedHosts?.length).map((s) => `\`${job.name}\` paso ${s.index}: ${s.blockedHosts.join(', ')}`));
  if (blocked.length) lines.push('', '**Conexiones bloqueadas por el CI local:**', ...blocked.map((b) => `- ${b}`));
  lines.push('', '**No reproducible o distinto de GitHub**', ...meta.differences.map((d) => `- ${d}`));
  for (const job of results) for (const s of job.steps) if ([STATUS.notApplicable, STATUS.adaptedOk, STATUS.adaptedFail].includes(s.status)) lines.push(`- \`${job.name}\` paso ${s.index} «${s.title}»: ${s.status} — ${s.note}`);
  lines.push('', '<details><summary>Resultado por paso (comando y código de salida)</summary>', '');
  for (const job of results) {
    lines.push(`**${job.name}**${job.extra ? ' (adicional)' : ''}`, '', '| # | Paso | Comando | Código | s | Estado |', '|---|---|---|---|---|---|');
    for (const s of job.steps) lines.push(`| ${s.index} | ${cell(short(s.title, 90))} | \`${cell(short(s.command.split('\n')[0], 70))}\` | ${s.exit ?? '—'} | ${s.seconds || '—'} | ${s.status} |`);
    lines.push('');
  }
  lines.push('</details>', '');
  return sanitize(lines.join('\n'), sanitizeOptions);
}

module.exports = { sanitize, renderSummary, SECRET_PATTERNS };
