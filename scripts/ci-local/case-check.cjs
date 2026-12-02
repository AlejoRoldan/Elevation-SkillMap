#!/usr/bin/env node
// ES-416 · Comprobación ADICIONAL (no está en ci.yml): en Windows el sistema de archivos no distingue mayúsculas y en Linux sí.
//  1. Cada require/import RELATIVO de backend/ y frontend/ debe coincidir exactamente, mayúsculas incluidas, con una ruta de `git ls-files`.
//  2. No puede haber dos rutas versionadas (archivos o carpetas) que solo difieran en mayúsculas.
// Sin dependencias. No ejecuta el código que revisa. Uso: node scripts/ci-local/case-check.cjs [carpeta del repositorio]
// Límite: no ve rutas construidas en tiempo de ejecución (se cuentan aparte) ni lecturas de archivos con path.join/fs.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const SCOPE = /^(backend|frontend)\//;
const SOURCE = /\.(c|m)?(j|t)sx?$|\.css$/;
const EXTENSIONS = ['', '.js', '.cjs', '.mjs', '.json', '.ts', '.tsx', '.jsx', '.d.ts'];
const INDEXES = ['index.js', 'index.cjs', 'index.mjs', 'index.json', 'index.ts', 'index.tsx', 'index.jsx'];

const CODE_PATTERNS = [
  /\brequire(?:\.resolve)?\s*\(\s*(['"`])(\.{1,2}(?:\/[^'"`\n]*)?)\1\s*[),]/g,
  /\bfrom\s*(['"])(\.{1,2}(?:\/[^'"\n]*)?)\1/g,
  /\bimport\s*\(\s*(['"`])(\.{1,2}(?:\/[^'"`\n]*)?)\1\s*[),]/g,
  /\bimport\s+(['"])(\.{1,2}(?:\/[^'"\n]*)?)\1/g,
];
const CSS_PATTERNS = [/@import\s+(?:url\(\s*)?(['"])(\.{1,2}\/[^'"\n]+)\1/g];
const DYNAMIC = /\b(?:require(?:\.resolve)?|import)\s*\(\s*(?:(['"])\.{1,2}\/?[^'"\n]*\1\s*\+|`\.{1,2}\/[^`\n]*\$\{)/g;

// ¿La posición cae dentro de una cadena o tras «//» en su misma línea? (heurística de una línea). Sirve para no exigir archivo a un texto que
// solo MENCIONA una importación (pruebas que comparan código fuente). Una diferencia de mayúsculas se informa igual aunque esté en un texto.
function inText(text, index) {
  let quote = null;
  for (let i = text.lastIndexOf('\n', index) + 1; i < index; i++) {
    const ch = text[i];
    if (quote) { if (ch === '\\') i += 1; else if (ch === quote) quote = null; }
    else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
    else if (ch === '/' && text[i + 1] === '/') return true;
  }
  return quote !== null;
}

// Especificadores relativos de un archivo, con su línea. Se saltan las líneas que son solo comentario.
function specifiers(file, text) {
  const out = []; let dynamic = 0;
  const comment = (index) => /^\s*(\/\/|\*|\/\*)/.test(text.slice(text.lastIndexOf('\n', index) + 1, index + 1));
  const lineOf = (index) => text.slice(0, index).split('\n').length;
  const css = file.endsWith('.css');
  for (const pattern of css ? CSS_PATTERNS : CODE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      if (match[2].includes('${') || comment(match.index)) continue;
      out.push({ spec: match[2], line: lineOf(match.index), text: inText(text, match.index) });
    }
  }
  if (!css) for (const match of text.matchAll(DYNAMIC)) if (!comment(match.index)) dynamic += 1;
  return { specifiers: out, dynamic };
}

// Rutas que podría significar un especificador, en el orden en que importan aquí (cualquiera exacta vale).
function candidates(file, spec) {
  const clean = spec.split(/[?#]/)[0];
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(file), clean)).replace(/\/$/, '');
  const root = base === '.' ? '' : `${base}/`;
  const list = [...EXTENSIONS.map((ext) => base + ext), ...INDEXES.map((name) => root + name)];
  const js = /\.(c|m)?jsx?$/.exec(base); // TypeScript permite importar «./x.js» cuando el archivo es x.ts
  if (js) for (const ext of ['.ts', '.tsx']) list.push(base.slice(0, -js[0].length) + ext);
  return list;
}

function collisions(tracked) {
  const seen = new Map(); const found = new Map();
  for (const file of tracked) {
    const parts = file.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join('/'); const lower = prefix.toLowerCase();
      if (!seen.has(lower)) seen.set(lower, prefix);
      else if (seen.get(lower) !== prefix) found.set(`${seen.get(lower)}\u0000${prefix}`, [seen.get(lower), prefix]);
    }
  }
  return [...found.values()];
}

// Pura: recibe la lista de archivos versionados y cómo leer cada uno.
function check(tracked, read, { allowUnresolved = [] } = {}) {
  const exact = new Set(tracked);
  const byLower = new Map(tracked.map((f) => [f.toLowerCase(), f]));
  const mismatches = []; const unresolved = []; let checked = 0; let dynamic = 0; let files = 0; let mentions = 0;
  for (const file of tracked.filter((f) => SCOPE.test(f) && SOURCE.test(f))) {
    const found = specifiers(file, read(file));
    files += 1; dynamic += found.dynamic;
    for (const { spec, line, text } of found.specifiers) {
      checked += 1;
      const options = candidates(file, spec);
      if (options.some((o) => exact.has(o))) continue;
      const other = options.map((o) => byLower.get(o.toLowerCase())).find(Boolean);
      if (other) mismatches.push({ file, line, spec, actual: other });
      else if (text) mentions += 1;
      else if (!allowUnresolved.some((a) => a.file === file && a.spec === spec)) unresolved.push({ file, line, spec });
    }
  }
  const duplicated = collisions(tracked);
  return { ok: !mismatches.length && !unresolved.length && !duplicated.length, files, checked, dynamic, mentions, mismatches, unresolved, collisions: duplicated };
}

// Importaciones relativas que a propósito no apuntan a un archivo versionado. Cada una exige motivo.
const ALLOW_UNRESOLVED = [];

function checkRepository(dir) {
  const listed = spawnSync('git', ['ls-files', '-z'], { cwd: dir, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, windowsHide: true });
  if (listed.status !== 0) throw new Error(`git ls-files falló en ${dir}: ${listed.stderr}`);
  const tracked = listed.stdout.split('\0').filter(Boolean);
  const result = check(tracked, (f) => fs.readFileSync(path.join(dir, f), 'utf8'), { allowUnresolved: ALLOW_UNRESOLVED });
  // Si no se revisó nada, algo va mal (carpeta equivocada): no puede contar como verde.
  if (!result.checked) result.ok = false;
  return result;
}

function describe(result) {
  return [
    `${result.checked} importaciones relativas en ${result.files} archivos de backend/ y frontend/; ${result.dynamic} rutas construidas en ejecución (no comprobables); ${result.mentions} menciones dentro de textos sin archivo (a esas solo se les exige no diferir en mayúsculas).`,
    ...result.mismatches.map((m) => `MAYÚSCULAS · ${m.file}:${m.line}: «${m.spec}» no coincide con «${m.actual}»`),
    ...result.unresolved.map((m) => `SIN ARCHIVO VERSIONADO · ${m.file}:${m.line}: «${m.spec}»`),
    ...result.collisions.map(([a, b]) => `RUTAS QUE SOLO DIFIEREN EN MAYÚSCULAS · «${a}» y «${b}»`),
    result.ok ? 'Resultado: OK' : 'Resultado: FALLÓ',
  ].join('\n');
}

if (require.main === module) {
  const result = checkRepository(path.resolve(process.argv[2] || '.'));
  console.log(describe(result));
  process.exitCode = result.ok ? 0 : 1;
}

module.exports = { specifiers, candidates, collisions, check, checkRepository, describe, ALLOW_UNRESOLVED };
